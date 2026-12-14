from flask import request
from models import SALARY_CATEGORY

SALARY_CAT = SALARY_CATEGORY
POSTED_CATS = [SALARY_CAT, "Corpus Fund"]

# Paste above "def _describe_fields" in backend/routes/superadmin.py.
# These follow the table layouts in FinanceTable.jsx and the dashboard.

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


def _table_columns(source, row):
    """(field, label) pairs for the table the row was opened from."""
    # The edit modal already sends the selected department.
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
                 ("client_name", "Client Name"), ("amount", "Total Paid")]
                + pay + (_SALARY if salary else []) + _ACCOUNT + _REFERRAL + comments)

    # Account Manager shows "generated_by" when there is no employee name.
    manager = "employee_name"
    if not row.employee_name and row.generated_by:
        manager = "generated_by"

    columns = [("entry_date", "Date"), ("entry_type", "Type")]
    if dept != "adminstrationfunctionalunit":
        columns.append(("client_name", "Client Name"))
    columns += [("category", "Category"), (manager, "Account Manager"),
                ("amount", "Amount")] + pay
    if dept != "adminstrationfunctionalunit" and row.category in POSTED_CATS:
        columns.append(("exec_department", "Exec Dept"))
    if salary:
        columns += _SALARY
    return columns + comments


def _match_table_columns(source, row, fields):
    """Limit the form to the table's columns. Ledger forms are left as they are."""
    if source == "ledger":
        return fields

    by_name = {f["name"].split(".")[-1]: f for f in fields}
    result = []
    for name, label in _table_columns(source, row):
        # Show the typed account name only if this row actually uses one.
        if name == "manual_apartment_name" and not row.manual_apartment_name:
            continue
        if name in by_name:
            result.append({**by_name[name], "label": label})
    return result