# backend/routes/table_columns.py
from flask import request
from models import SALARY_CATEGORY

SALARY_CAT = SALARY_CATEGORY
POSTED_CATS = [SALARY_CAT, "Corpus Fund"]

_ACCOUNT = [
    ("apartment_id", "Account Name"),
    ("manual_apartment_name", "Account Name (manual)"),
    ("employee_name", "Account Manager"),
]
_REFERRAL = [
    ("referral_by", "Referral Name"),
    ("referral_amount", "Referral Commission"),
    ("referral_payment_type", "Referral Payment Type"),
]
_SALARY = [("salary_amount", "Salary"), ("allowance_amount", "Allowance")]

# Departments whose edit modal must expose Account Name + Referral Name and
# support the "Others/Individual" flow (needs manual_apartment_name visible).
ACCOUNT_NAME_DEPTS = ("it", "itsales", "medtech", "dental")

PLACEHOLDER_LABELS = {"—", "-", "", None}


def _table_columns(source, row):
    """(field, label) pairs for the table the row was opened from."""
    dept = (request.args.get("department") or "").lower().replace(" ", "")
    salary = source == "finance" and row.category == SALARY_CAT
    pay = [("payment_type", "Payment Type")]
    comments = [("remarks", "Comments")]

    if source == "lab":
        return ([("entry_date", "Date"), ("patient_name", "Patient Name"),
                 ("test_name", "Test"), ("total_amount_paid", "Total Paid")]
                + pay + _ACCOUNT + _REFERRAL + [("expense_details", "Comments")])

    if source == "expense":  # CareDx expenses
        return ([("expense_date", "Date"), ("amount", "Total Paid")] + _ACCOUNT
                + [("referral_amount", "Referral Commission")] + comments)

    if dept == "caredx":
        if salary:
            return ([("entry_date", "Date"), ("entry_type", "Type"), ("category", "Category"),
                     ("employee_name", "Account Manager"), ("amount", "Amount")]
                    + pay + _SALARY + [("remarks", "Purpose / Comments")])
        return ([("entry_date", "Date"), ("patient_name", "Patient Name"),
                 ("test_name", "Test"), ("amount", "Total Paid")]
                + pay + _ACCOUNT + _REFERRAL + comments)

    if dept in ("everglades", "pcm"):
        return ([("entry_date", "Date"), ("entry_type", "Type"),
                 ("client_name", "Client Name"), ("category", "Category"),
                 ("amount", "Total Paid")]
                + pay + (_SALARY if salary else []) + _ACCOUNT + _REFERRAL + comments)

    # Default branch — IT, IT Sales, MedTech, Dental, Corporate, Admin, …
    manager = "employee_name"
    if not row.employee_name and row.generated_by:
        manager = "generated_by"

    columns = [("entry_date", "Date"), ("entry_type", "Type")]
    if dept != "adminstrationfunctionalunit":
        columns.append(("client_name", "Client Name"))

    if dept in ACCOUNT_NAME_DEPTS:
        columns.append(("apartment_id", "Account Name"))
        # ✅ NEW: manual name must be visible so the user can fill it when
        # they pick "Others/Individual".
        columns.append(("manual_apartment_name", "Others / Individual Name"))

    columns += [("category", "Category"), (manager, "Account Manager"),
                ("amount", "Amount")] + pay

    if dept in ACCOUNT_NAME_DEPTS:
        columns.append(("referral_by", "Referral Name"))

    if dept != "adminstrationfunctionalunit" and row.category in POSTED_CATS:
        columns.append(("exec_department", "Exec Dept"))
    if salary:
        columns += _SALARY
    return columns + comments


def _dedupe_options(options):
    """Remove duplicate options from a select field's option list."""
    if not options:
        return options
    seen = set()
    result = []
    for opt in options:
        key = opt.get("value") if isinstance(opt, dict) else opt
        if key in seen:
            continue
        seen.add(key)
        result.append(opt)
    return result


def _clean_apartment_options(options):
    """Rename '—' labels to 'Others/Individual' and dedupe by value.

    The backend's ``_describe_fields`` emits both a blank option
    (``{"value": "", "label": "—"}``) and can emit real-org entries whose
    ``organization_name`` is null (also rendered as ``"—"``). We rewrite
    all such labels so the modal never shows a bare dash in the Account
    Name dropdown.
    """
    if not options:
        return options

    result = []
    seen = set()
    has_others = False

    for opt in options:
        if isinstance(opt, dict):
            v = opt.get("value")
            l = opt.get("label")
        else:
            v = opt
            l = opt

        if v in seen:
            continue
        seen.add(v)

        label_str = str(l or "").strip()
        if label_str in PLACEHOLDER_LABELS:
            new_label = "Others/Individual"
            has_others = True
        else:
            new_label = l

        if isinstance(opt, dict):
            result.append({**opt, "label": new_label})
        else:
            result.append({"value": opt, "label": new_label})

    # Ensure the user can always pick "Others/Individual".
    if not has_others:
        result.append({"value": "Others", "label": "Others/Individual"})

    return result


def _match_table_columns(source, row, fields):
    """Limit the form to the table's columns. Ledger forms are left as they are."""
    if source == "ledger":
        return fields

    dept = (request.args.get("department") or "").lower().replace(" ", "")
    by_name = {f["name"].split(".")[-1]: f for f in fields}
    result = []
    seen_fields = set()

    for name, label in _table_columns(source, row):
        if name in seen_fields:
            continue
        seen_fields.add(name)

        # Show manual_apartment_name if:
        # 1. the row already has one, OR
        # 2. the department supports the "Others/Individual" flow.
        if (
            name == "manual_apartment_name"
            and not row.manual_apartment_name
            and dept not in ACCOUNT_NAME_DEPTS
        ):
            continue

        if name in by_name:
            field = dict(by_name[name])
            field["label"] = label

            if field.get("type") == "select" and field.get("options"):
                field["options"] = _dedupe_options(field["options"])
                if name == "apartment_id":
                    field["options"] = _clean_apartment_options(field["options"])

            result.append(field)

    return result