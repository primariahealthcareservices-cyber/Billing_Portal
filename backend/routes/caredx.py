# backend/routes/caredx.py
from datetime import datetime, date
from io import BytesIO

from flask import Blueprint, request, jsonify, send_file
from flask_jwt_extended import get_jwt_identity
from sqlalchemy import or_

from models import (
    db, FinanceEntry, ENTRY_TYPES, DEPARTMENT_CONFIG, SALARY_CATEGORY,
    OrganizationAssignment, User, Organization, CaredxLabEntry,
    CaredxExpense, PAYMENT_TYPES,
)
from utils import role_required
from excel_utils import (
    parse_lab_entries_workbook,
    build_lab_entries_workbook,
)

caredx_bp = Blueprint(
    "caredx",
    __name__,
    url_prefix="/api/caredx",
)

CONFIG = DEPARTMENT_CONFIG["Caredx"]

CAPITAL_CATEGORIES = (
    "Equity Infusion",
    "Partner Contribution",
    "Asset Capitalization",
    "Reserve Fund Transfer",
    "Other Capital",
)

CORPUS_FUND_LABEL = "Corpus Fund"


def _parse_date(value, default=None):
    if not value:
        return default
    if isinstance(value, date):
        return value
    try:
        return datetime.strptime(str(value), "%Y-%m-%d").date()
    except (ValueError, TypeError):
        return default


def _get_valid_user_id():
    try:
        identity = get_jwt_identity()
        if identity is None:
            return None
        user_id = int(identity)
        user = db.session.get(User, user_id)
        if user is None:
            return None
        return user.id
    except (TypeError, ValueError):
        return None


def _extract_apartment(data, errors):
    apartment_id_raw = data.get("apartment_id")
    manual_apartment_name = (data.get("manual_apartment_name") or "").strip() or None
    apartment_id = None

    if apartment_id_raw not in (None, "", "Others", "null", "None"):
        try:
            apartment_id = int(apartment_id_raw)
            # ✅ Query OrganizationAssignment, not Organization
            apt_assignment = OrganizationAssignment.query.filter_by(id=apartment_id).first()
            if not apt_assignment:
                errors.append("Selected organization not found.")
            else:
                manual_apartment_name = None
        except (TypeError, ValueError):
            errors.append("Invalid organization selected.")
    else:
        if not manual_apartment_name:
            errors.append(
                "Organization / Location Name is required when 'Others' is selected."
            )

    return apartment_id, manual_apartment_name


def _apply_date_filters(query, date_column):
    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))

    quarter = request.args.get("quarter")
    year = request.args.get("year")

    if quarter and quarter != "All" and year:
        try:
            year = int(year)
            if quarter == "Q1":
                start_date = start_date or date(year, 1, 1)
                end_date = end_date or date(year, 3, 31)
            elif quarter == "Q2":
                start_date = start_date or date(year, 4, 1)
                end_date = end_date or date(year, 6, 30)
            elif quarter == "Q3":
                start_date = start_date or date(year, 7, 1)
                end_date = end_date or date(year, 9, 30)
            elif quarter == "Q4":
                start_date = start_date or date(year, 10, 1)
                end_date = end_date or date(year, 12, 31)
        except (ValueError, TypeError):
            pass

    if start_date:
        query = query.filter(date_column >= start_date)
    if end_date:
        query = query.filter(date_column <= end_date)
    return query


@caredx_bp.route("/options", methods=["GET"])
@role_required("Caredx")
def options():
    return jsonify({
        "department": "Caredx",
        "entry_types": ENTRY_TYPES,
        "categories": CONFIG["categories"],
        "revenue_types": CONFIG["revenue_types"],
        "show_generated_by": CONFIG["show_generated_by"],
        "show_revenue_type": CONFIG["show_revenue_type"],
        "show_patient_fields": CONFIG["show_patient_fields"],
        "show_client_name": CONFIG["show_client_name"],
        "show_gst_number": CONFIG["show_gst_number"],
        "gst_required_categories": CONFIG["gst_required_categories"],
        "show_items": CONFIG["show_items"],
        "show_invoice": CONFIG["show_invoice"],
    }), 200


@caredx_bp.route("/entries", methods=["POST"])
@role_required("Caredx")
def create_entry():
    data = request.get_json(silent=True) if request.is_json else request.form
    entry_type = data.get("entry_type")
    
    if not entry_type: 
        return jsonify({"message": "entry_type is required."}), 400

    errors = []
    apartment_id, manual_apartment_name = _extract_apartment(data, errors)
    
    if entry_type == "Capital":
        capital_category = (data.get("capital_category") or data.get("fund_category") or "").strip()
        client_name = (data.get("client_name") or "").strip()
        purpose = (data.get("purpose") or "").strip()
        remarks = (data.get("remarks") or "").strip()
        entry_date = _parse_date(data.get("entry_date"), default=date.today())
        amount_raw = data.get("amount")
        
        if capital_category not in CAPITAL_CATEGORIES: errors.append("Invalid capital category.")
        if not client_name: errors.append("Name is required.")
        if not purpose: errors.append("Purpose is required.")
        try:
            amount = float(amount_raw)
            if amount <= 0: errors.append("Amount must be > 0.")
        except (TypeError, ValueError):
            errors.append("Amount must be a number.")
            amount = 0
            
        if errors: 
            return jsonify({"message": "Validation failed.", "errors": errors}), 400

        entry = FinanceEntry(
            department="Caredx", entry_type="Capital", category=capital_category,
            sub_category="Capital", fund_category=capital_category, client_name=client_name,
            amount=amount, purpose=purpose, remarks=remarks, entry_date=entry_date,
            created_by_id=_get_valid_user_id(), apartment_id=apartment_id,
            manual_apartment_name=manual_apartment_name,
        )
        db.session.add(entry)
        db.session.commit()
        return jsonify({"message": "Capital entry created.", "entry": entry.to_dict()}), 201

    # General logic for Income / Expenses
    category = data.get("category")
    generated_by = (data.get("generated_by") or "").strip()
    revenue_type = data.get("revenue_type")
    client_name = (data.get("client_name") or "").strip() or None
    amount = data.get("amount")
    remarks = (data.get("remarks") or "").strip()
    entry_date = _parse_date(data.get("entry_date"), default=date.today())
    employee_name = (data.get("employee_name") or "").strip() or None
    purpose = (data.get("purpose") or "").strip() or None
    vehicle_type = (data.get("vehicle_type") or "").strip() or None
    
    if category == SALARY_CATEGORY: errors.append("Salaries must be entered by Corporate Management only.")
    if entry_type not in ENTRY_TYPES: errors.append("Invalid entry_type.")
    
    try:
        amount = float(amount)
        if amount <= 0: errors.append("amount must be > 0.")
    except (TypeError, ValueError):
        errors.append("amount must be a number.")
        amount = 0
        
    if entry_type == "Expenses" and category != SALARY_CATEGORY and not remarks:
        errors.append("Remarks are required.")

    if errors: 
        return jsonify({"message": "Validation failed.", "errors": errors}), 400

    entry = FinanceEntry(
        department="Caredx", entry_type=entry_type, category=category,
        generated_by=generated_by, revenue_type=revenue_type, client_name=client_name,
        amount=amount, remarks=remarks, entry_date=entry_date,
        created_by_id=_get_valid_user_id(), employee_name=employee_name,
        purpose=purpose, vehicle_type=vehicle_type, apartment_id=apartment_id,
        manual_apartment_name=manual_apartment_name,
    )
    db.session.add(entry)
    db.session.commit()
    return jsonify({"message": "Entry created.", "entry": entry.to_dict()}), 201


def _lab_entry_from_payload(data, existing=None):
    errors = []
    entry_date = _parse_date(data.get("entry_date"))
    patient_name = (data.get("patient_name") or "").strip()
    test_name = (data.get("test_name") or "").strip()

    if not entry_date:
        errors.append("date is required (YYYY-MM-DD).")
    if not patient_name:
        errors.append("Name of the Patient is required.")
    if not test_name:
        errors.append("Name of the Test is required.")

    numeric_fields = [
        "total_amount_paid", "cash", "online", "paid_to_other_labs",
        "rmp", "salaries_expense", "referral_amount", "referral_cash",
        "referral_online", "sales",
    ]

    parsed_numbers = {}
    for field in numeric_fields:
        raw = data.get(field, 0)
        try:
            value = float(raw) if raw not in (None, "") else 0.0
            if value < 0:
                errors.append(f"{field} cannot be negative.")
            parsed_numbers[field] = value
        except (TypeError, ValueError):
            errors.append(f"{field} must be a number.")
            parsed_numbers[field] = 0.0

    def _normalize_ptype(raw_value, field_name):
        raw = (raw_value or "").strip()
        if not raw:
            return None
        for allowed in PAYMENT_TYPES:
            if raw.lower() == allowed.lower():
                return allowed
        errors.append(
            f"{field_name} must be one of: " + ", ".join(PAYMENT_TYPES) + "."
        )
        return None

    raw_main_pt = data.get("payment_type")
    if raw_main_pt is None and existing is not None:
        raw_main_pt = getattr(existing, "payment_type", None)

    raw_ref_pt = data.get("referral_payment_type")
    if raw_ref_pt is None and existing is not None:
        raw_ref_pt = getattr(existing, "referral_payment_type", None)

    payment_type = _normalize_ptype(raw_main_pt, "payment_type")
    referral_payment_type = _normalize_ptype(raw_ref_pt, "referral_payment_type")

    apartment_id, manual_apartment_name = _extract_apartment(data, errors)

    kwargs = {
        "entry_date": entry_date,
        "patient_name": patient_name,
        "test_name": test_name,
        "employee_name": (data.get("employee_name") or "").strip() or None,
        "expense_details": (data.get("expense_details") or "").strip() or None,
        "referral_by": (data.get("referral_by") or "").strip() or None,
        "payment_type": payment_type,
        "referral_payment_type": referral_payment_type,
        **parsed_numbers,
        "apartment_id": apartment_id,
        "manual_apartment_name": manual_apartment_name,
    }
    return kwargs, errors


@caredx_bp.route("/lab-entries", methods=["GET", "POST"])
@role_required("Caredx")
def lab_entries():
    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        kwargs, errors = _lab_entry_from_payload(data)

        if errors:
            return jsonify({"message": "Validation failed.", "errors": errors}), 400

        entry = CaredxLabEntry(created_by_id=_get_valid_user_id(), **kwargs)

        try:
            db.session.add(entry)
            db.session.commit()
        except Exception as exc:
            db.session.rollback()
            print("Caredx lab entry create error:", exc)
            return jsonify({"message": "Failed to create lab entry."}), 500

        return jsonify({"message": "Lab entry created.", "entry": entry.to_dict()}), 201

    query = _apply_date_filters(CaredxLabEntry.query, CaredxLabEntry.entry_date)

    payment_type_filter = (request.args.get("payment_type") or "").strip()
    if payment_type_filter and payment_type_filter in PAYMENT_TYPES:
        query = query.filter(CaredxLabEntry.payment_type == payment_type_filter)

    search = (request.args.get("search") or "").strip()
    if search:
        like = f"%{search}%"
        query = query.filter(
            (CaredxLabEntry.patient_name.ilike(like))
            | (CaredxLabEntry.test_name.ilike(like))
            | (CaredxLabEntry.employee_name.ilike(like))
            | (CaredxLabEntry.payment_type.ilike(like))
            | (CaredxLabEntry.referral_payment_type.ilike(like))
        )

    query = query.order_by(
        CaredxLabEntry.entry_date.desc(),
        CaredxLabEntry.id.desc(),
    )
    return jsonify({
        "entries": [entry.to_dict() for entry in query.all()]
    }), 200


@caredx_bp.route("/lab-entries/<int:entry_id>", methods=["PUT"])
@role_required("Caredx")
def update_lab_entry(entry_id):
    entry = db.session.get(CaredxLabEntry, entry_id)
    if not entry:
        return jsonify({"message": "Lab entry not found."}), 404

    data = request.get_json(silent=True) or {}
    merged = entry.to_dict()
    merged.update(data)

    kwargs, errors = _lab_entry_from_payload(merged, existing=entry)
    if errors:
        return jsonify({"message": "Validation failed.", "errors": errors}), 400

    try:
        for key, value in kwargs.items():
            setattr(entry, key, value)
        db.session.commit()
    except Exception as exc:
        db.session.rollback()
        print("Caredx lab entry update error:", exc)
        return jsonify({"message": "Failed to update lab entry."}), 500

    return jsonify({"message": "Lab entry updated.", "entry": entry.to_dict()}), 200


@caredx_bp.route("/lab-entries/<int:entry_id>", methods=["DELETE"])
@role_required("Caredx")
def delete_lab_entry(entry_id):
    entry = db.session.get(CaredxLabEntry, entry_id)
    if not entry:
        return jsonify({"message": "Lab entry not found."}), 404

    try:
        db.session.delete(entry)
        db.session.commit()
    except Exception as exc:
        db.session.rollback()
        print("Caredx lab entry delete error:", exc)
        return jsonify({"message": "Failed to delete lab entry."}), 500

    return jsonify({"message": "Lab entry deleted."}), 200


@caredx_bp.route("/lab-entries/import", methods=["POST"])
@role_required("Caredx")
def import_lab_entries():
    if "file" not in request.files:
        return jsonify({"message": "No file uploaded. Attach it under the 'file' field."}), 400

    file = request.files["file"]
    if not file.filename:
        return jsonify({"message": "No file selected."}), 400

    filename = file.filename.lower()
    if not filename.endswith((".xlsx", ".xlsm")):
        return jsonify({"message": "Please upload a .xlsx or .xlsm file."}), 400

    try:
        rows, parse_errors = parse_lab_entries_workbook(BytesIO(file.read()))
    except Exception as exc:
        print("Excel parsing error:", exc)
        return jsonify({"message": "Could not read that file. Please upload a valid Excel file."}), 400

    if not rows and parse_errors and "Could not find" in parse_errors[0]:
        return jsonify({"message": parse_errors[0]}), 400

    user_id = _get_valid_user_id()
    imported = 0

    try:
        for row in rows:
            entry = CaredxLabEntry(created_by_id=user_id, **row)
            db.session.add(entry)
            imported += 1
        db.session.commit()
    except Exception as exc:
        db.session.rollback()
        print("Caredx Excel import database error:", exc)
        return jsonify({
            "message": "Import failed while saving records to the database.",
            "error": str(exc),
        }), 500

    return jsonify({
        "message": f"Imported {imported} row(s).",
        "imported": imported,
        "skipped": len(parse_errors),
        "errors": parse_errors[:20],
    }), 200


@caredx_bp.route("/lab-entries/export", methods=["GET"])
@role_required("Caredx")
def export_lab_entries():
    query = _apply_date_filters(CaredxLabEntry.query, CaredxLabEntry.entry_date)
    entries = query.order_by(
        CaredxLabEntry.entry_date.asc(),
        CaredxLabEntry.id.asc(),
    ).all()

    try:
        workbook_stream = build_lab_entries_workbook(entries)
    except Exception as exc:
        print("Excel export error:", exc)
        return jsonify({"message": "Failed to create Excel export."}), 500

    start_date = request.args.get("start_date") or "all"
    end_date = request.args.get("end_date") or "time"
    filename = f"Caredx_Lab_Entries_{start_date}_to_{end_date}.xlsx"

    return send_file(
        workbook_stream,
        as_attachment=True,
        download_name=filename,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


# ----------------------------------------------------------------------
# Expenses
# ----------------------------------------------------------------------
@caredx_bp.route("/expenses", methods=["GET", "POST"])
@role_required("Caredx")
def expenses():
    if request.method == "POST":
        data = request.get_json(silent=True) or {}

        expense_date = _parse_date(data.get("expense_date"), default=date.today())
        category = (data.get("category") or "").strip()
        amount = data.get("amount")
        referral_amount = data.get("referral_amount", 0)
        remarks = (data.get("remarks") or "").strip()
        employee_name = (data.get("employee_name") or "").strip() or None
        purpose = (data.get("purpose") or "").strip() or None
        vehicle_type = (data.get("vehicle_type") or "").strip() or None

        errors = []

        if not category:
            errors.append("category is required.")

        if category == SALARY_CATEGORY:
            errors.append("Salaries must be entered by Corporate Management only.")

        try:
            amount = float(amount)
            if amount <= 0:
                errors.append("Expense amount must be greater than 0.")
        except (TypeError, ValueError):
            errors.append("Expense amount must be a number.")
            amount = 0

        try:
            referral_amount = float(referral_amount)
            if referral_amount < 0:
                errors.append("Referral amount cannot be negative.")
        except (TypeError, ValueError):
            errors.append("Referral amount must be a number.")
            referral_amount = 0

        apartment_id, manual_apartment_name = _extract_apartment(data, errors)

        if errors:
            return jsonify({"message": "Validation failed.", "errors": errors}), 400

        expense = CaredxExpense(
            expense_date=expense_date,
            category=category,
            amount=amount,
            referral_amount=referral_amount,
            remarks=remarks,
            employee_name=employee_name,
            purpose=purpose,
            vehicle_type=vehicle_type,
            created_by_id=_get_valid_user_id(),
            apartment_id=apartment_id,
            manual_apartment_name=manual_apartment_name,
        )

        try:
            db.session.add(expense)
            db.session.commit()
        except Exception as exc:
            db.session.rollback()
            print("Caredx expense create error:", exc)
            return jsonify({"message": "Failed to create expense."}), 500

        return jsonify({"message": "Expense added.", "expense": expense.to_dict()}), 201

    query = _apply_date_filters(CaredxExpense.query, CaredxExpense.expense_date)

    search = (request.args.get("search") or "").strip()
    if search:
        like = f"%{search}%"
        query = query.filter(
            (CaredxExpense.category.ilike(like))
            | (CaredxExpense.remarks.ilike(like))
            | (CaredxExpense.employee_name.ilike(like))
            | (CaredxExpense.purpose.ilike(like))
        )

    caredx_expenses = query.order_by(
        CaredxExpense.expense_date.desc(),
        CaredxExpense.id.desc(),
    ).all()

    return jsonify({"expenses": [e.to_dict() for e in caredx_expenses]}), 200


@caredx_bp.route("/expenses/<int:expense_id>", methods=["PUT"])
@role_required("Caredx")
def update_expense(expense_id):
    expense = db.session.get(CaredxExpense, expense_id)
    if not expense:
        return jsonify({"message": "Expense not found."}), 404

    data = request.get_json(silent=True) or {}

    try:
        if "category" in data:
            category = (data.get("category") or "").strip()
            if category:
                if category == SALARY_CATEGORY:
                    return jsonify({"message": "Salaries must be entered by Corporate Management only."}), 400
                expense.category = category

        if "amount" in data:
            amount = float(data.get("amount"))
            if amount <= 0:
                return jsonify({"message": "Expense amount must be greater than 0."}), 400
            expense.amount = amount

        if "referral_amount" in data:
            referral_amount = float(data.get("referral_amount"))
            if referral_amount < 0:
                return jsonify({"message": "Referral amount cannot be negative."}), 400
            expense.referral_amount = referral_amount

        if "remarks" in data:
            expense.remarks = (data.get("remarks") or "").strip()

        if "employee_name" in data:
            expense.employee_name = (data.get("employee_name") or "").strip() or None

        if "purpose" in data:
            expense.purpose = (data.get("purpose") or "").strip() or None

        if "vehicle_type" in data:
            expense.vehicle_type = (data.get("vehicle_type") or "").strip() or None

        if "expense_date" in data:
            parsed_date = _parse_date(data.get("expense_date"))
            if parsed_date:
                expense.expense_date = parsed_date

        if "apartment_id" in data or "manual_apartment_name" in data:
            apt_id, man_name = _extract_apartment(data, [])
            expense.apartment_id = apt_id
            expense.manual_apartment_name = man_name

        db.session.commit()
    except (TypeError, ValueError):
        db.session.rollback()
        return jsonify({"message": "Invalid expense amount."}), 400
    except Exception as exc:
        db.session.rollback()
        print("Caredx expense update error:", exc)
        return jsonify({"message": "Failed to update expense."}), 500

    return jsonify({"message": "Expense updated.", "expense": expense.to_dict()}), 200


@caredx_bp.route("/expenses/<int:expense_id>", methods=["DELETE"])
@role_required("Caredx")
def delete_expense(expense_id):
    expense = db.session.get(CaredxExpense, expense_id)
    if not expense:
        return jsonify({"message": "Expense not found."}), 404

    try:
        db.session.delete(expense)
        db.session.commit()
    except Exception as exc:
        db.session.rollback()
        print("Caredx expense delete error:", exc)
        return jsonify({"message": "Failed to delete expense."}), 500

    return jsonify({"message": "Expense deleted."}), 200


# ----------------------------------------------------------------------
# /salaries
# ----------------------------------------------------------------------
@caredx_bp.route("/salaries", methods=["GET"])
@role_required("Caredx")
def list_salaries():
    query = FinanceEntry.query.filter(
        or_(
            (FinanceEntry.department == "Caredx") &
            FinanceEntry.category.in_([SALARY_CATEGORY, CORPUS_FUND_LABEL]),
            (FinanceEntry.department == "Corporate") &
            (FinanceEntry.exec_department == "Caredx") &
            (FinanceEntry.category == SALARY_CATEGORY),
        )
    )

    query = _apply_date_filters(query, FinanceEntry.entry_date)

    search = (request.args.get("search") or "").strip()
    if search:
        like = f"%{search}%"
        query = query.filter(
            or_(
                FinanceEntry.employee_name.ilike(like),
                FinanceEntry.generated_by.ilike(like),
                FinanceEntry.remarks.ilike(like),
            )
        )

    rows = query.order_by(
        FinanceEntry.entry_date.desc(),
        FinanceEntry.id.desc(),
    ).all()

    salaries = []
    for s in rows:
        is_corpus = (s.category == CORPUS_FUND_LABEL)
        d = s.to_dict()

        d["entry_date"] = s.entry_date.isoformat() if s.entry_date else None
        d["entry_type"] = s.entry_type
        d["category"] = s.category
        d["employee_name"] = s.employee_name
        d["generated_by"] = s.generated_by
        d["amount"] = float(s.amount or 0)
        d["salary_amount"] = float(s.salary_amount or 0)
        d["allowance_amount"] = float(s.allowance_amount or 0)
        d["exec_department"] = s.exec_department or "Caredx"
        d["payment_type"] = s.payment_type
        d["remarks"] = s.remarks
        d["purpose"] = s.remarks
        d["vehicle_type"] = s.vehicle_type
        d["department"] = s.department

        d["_isSalary"] = not is_corpus
        d["_isCorpus"] = is_corpus

        salaries.append(d)

    return jsonify({"salaries": salaries}), 200


# ----------------------------------------------------------------------
# Capital
# ----------------------------------------------------------------------
@caredx_bp.route("/capital/options", methods=["GET"])
@role_required("Caredx")
def capital_options():
    return jsonify({
        "department": "Caredx",
        "capital_categories": list(CAPITAL_CATEGORIES),
    }), 200


@caredx_bp.route("/capital", methods=["GET", "POST"])
@role_required("Caredx")
def capital():
    if request.method == "POST":
        data = request.get_json(silent=True) if request.is_json else request.form
        data = data or {}

        capital_category = (data.get("capital_category") or data.get("fund_category") or "").strip()
        client_name = (data.get("client_name") or "").strip()
        purpose = (data.get("purpose") or "").strip()
        remarks = (data.get("remarks") or "").strip()
        amount_raw = data.get("amount")
        entry_date = _parse_date(data.get("entry_date"), default=date.today())

        errors = []

        if capital_category not in CAPITAL_CATEGORIES:
            errors.append(
                "capital_category must be one of: " + ", ".join(CAPITAL_CATEGORIES) + "."
            )
        if not client_name:
            errors.append("Name is required.")
        if not purpose:
            errors.append("Purpose is required.")

        amount = None
        try:
            amount = float(amount_raw)
            if amount <= 0:
                errors.append("Amount must be greater than 0.")
        except (TypeError, ValueError):
            errors.append("Amount must be a valid number.")

        apartment_id, manual_apartment_name = _extract_apartment(data, errors)

        if errors:
            return jsonify({"message": "Validation failed.", "errors": errors}), 400

        entry = FinanceEntry(
            department="Caredx",
            entry_type="Capital",
            category=capital_category,
            sub_category="Capital",
            fund_category=capital_category,
            client_name=client_name,
            amount=amount,
            purpose=purpose,
            remarks=remarks,
            entry_date=entry_date,
            created_by_id=_get_valid_user_id(),
            apartment_id=apartment_id,
            manual_apartment_name=manual_apartment_name,
        )

        try:
            db.session.add(entry)
            db.session.commit()
        except Exception as exc:
            db.session.rollback()
            import traceback
            traceback.print_exc()
            return jsonify({"message": "Failed to create Capital entry.", "error": str(exc)}), 500

        return jsonify({"message": "Capital entry created.", "capital": entry.to_dict()}), 201

    query = FinanceEntry.query.filter_by(
        department="Caredx",
        entry_type="Capital",
    )

    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    if start_date:
        query = query.filter(FinanceEntry.entry_date >= start_date)
    if end_date:
        query = query.filter(FinanceEntry.entry_date <= end_date)

    search = (request.args.get("search") or "").strip()
    if search:
        like = f"%{search}%"
        query = query.filter(
            or_(
                FinanceEntry.client_name.ilike(like),
                FinanceEntry.purpose.ilike(like),
                FinanceEntry.remarks.ilike(like),
                FinanceEntry.fund_category.ilike(like),
            )
        )

    capital_category = (request.args.get("capital_category") or "").strip()
    if capital_category in CAPITAL_CATEGORIES:
        query = query.filter(FinanceEntry.fund_category == capital_category)

    query = query.order_by(FinanceEntry.entry_date.desc(), FinanceEntry.id.desc())
    return jsonify({"capital": [e.to_dict() for e in query.all()]}), 200


@caredx_bp.route("/capital/<int:capital_id>", methods=["PUT"])
@role_required("Caredx")
def update_capital(capital_id):
    entry = FinanceEntry.query.filter_by(
        id=capital_id,
        department="Caredx",
        entry_type="Capital",
    ).first()

    if not entry:
        return jsonify({"message": "Capital entry not found."}), 404

    data = request.get_json(silent=True) if request.is_json else request.form
    data = data or {}

    capital_category = (
        data.get("capital_category")
        or data.get("fund_category")
        or entry.fund_category
        or ""
    ).strip()
    client_name = (data.get("client_name") or "").strip()
    purpose = (data.get("purpose") or "").strip()
    remarks = (data.get("remarks") or "").strip()
    amount_raw = data.get("amount")

    errors = []

    if capital_category not in CAPITAL_CATEGORIES:
        errors.append(
            "capital_category must be one of: " + ", ".join(CAPITAL_CATEGORIES) + "."
        )
    if not client_name:
        errors.append("Name is required.")
    if not purpose:
        errors.append("Purpose is required.")

    amount = None
    try:
        amount = float(amount_raw)
        if amount <= 0:
            errors.append("Amount must be greater than 0.")
    except (TypeError, ValueError):
        errors.append("Amount must be a valid number.")

    if "apartment_id" in data or "manual_apartment_name" in data:
        apt_id, man_name = _extract_apartment(data, errors)
        if not errors:
            entry.apartment_id = apt_id
            entry.manual_apartment_name = man_name

    if errors:
        return jsonify({"message": "Validation failed.", "errors": errors}), 400

    entry.category = capital_category
    entry.sub_category = "Capital"
    entry.fund_category = capital_category
    entry.client_name = client_name
    entry.amount = amount
    entry.purpose = purpose
    entry.remarks = remarks

    if "entry_date" in data:
        parsed = _parse_date(data["entry_date"])
        if parsed:
            entry.entry_date = parsed

    try:
        db.session.commit()
    except Exception as exc:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({"message": "Failed to update Capital entry.", "error": str(exc)}), 500

    return jsonify({"message": "Capital entry updated.", "capital": entry.to_dict()}), 200


@caredx_bp.route("/capital/<int:capital_id>", methods=["DELETE"])
@role_required("Caredx")
def delete_capital(capital_id):
    entry = FinanceEntry.query.filter_by(
        id=capital_id,
        department="Caredx",
        entry_type="Capital",
    ).first()

    if not entry:
        return jsonify({"message": "Capital entry not found."}), 404

    try:
        db.session.delete(entry)
        db.session.commit()
    except Exception as exc:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({"message": "Failed to delete Capital entry.", "error": str(exc)}), 500

    return jsonify({"message": "Capital entry deleted."}), 200


@caredx_bp.route("/capital/summary", methods=["GET"])
@role_required("Caredx")
def capital_summary():
    query = FinanceEntry.query.filter_by(
        department="Caredx",
        entry_type="Capital",
    )

    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    if start_date:
        query = query.filter(FinanceEntry.entry_date >= start_date)
    if end_date:
        query = query.filter(FinanceEntry.entry_date <= end_date)

    entries = query.all()

    total = sum(float(e.amount or 0) for e in entries)
    by_category = {}
    for e in entries:
        cat = e.fund_category or e.category or "Other Capital"
        by_category.setdefault(cat, 0.0)
        by_category[cat] += float(e.amount or 0)

    return jsonify({
        "department": "Caredx",
        "total_capital": total,
        "by_category": [{"category": k, "amount": v} for k, v in by_category.items()],
        "entry_count": len(entries),
    }), 200


# ----------------------------------------------------------------------
# Summary
# ----------------------------------------------------------------------
@caredx_bp.route("/lab-entries/summary", methods=["GET"])
@role_required("Caredx")
def lab_entries_summary():
    lab_entries = _apply_date_filters(
        CaredxLabEntry.query,
        CaredxLabEntry.entry_date,
    ).all()

    exp_query = _apply_date_filters(CaredxExpense.query, CaredxExpense.expense_date)
    caredx_expenses = exp_query.all()

    salary_query = FinanceEntry.query.filter(
        or_(
            (FinanceEntry.department == "Caredx") &
            FinanceEntry.category.in_([SALARY_CATEGORY, CORPUS_FUND_LABEL]),
            (FinanceEntry.department == "Corporate") &
            (FinanceEntry.exec_department == "Caredx") &
            (FinanceEntry.category == SALARY_CATEGORY),
        )
    )
    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    if start_date:
        salary_query = salary_query.filter(FinanceEntry.entry_date >= start_date)
    if end_date:
        salary_query = salary_query.filter(FinanceEntry.entry_date <= end_date)
    salary_entries = salary_query.all()

    def total(field):
        return sum(float(getattr(entry, field) or 0) for entry in lab_entries)

    total_amount_paid = total("total_amount_paid")
    total_paid_to_other_labs = total("paid_to_other_labs")
    total_referral = total("referral_amount")

    caredx_expense_total = sum(
        float(e.amount or 0) + float(e.referral_amount or 0)
        for e in caredx_expenses
    )

    salary_total = sum(float(s.amount or 0) for s in salary_entries)

    total_expenses = (
        caredx_expense_total
        + salary_total
        + total_paid_to_other_labs
        + total_referral
    )

    profit = total_amount_paid - total_expenses

    by_date = {}

    for entry in lab_entries:
        if not entry.entry_date:
            continue
        key = entry.entry_date.isoformat()
        by_date.setdefault(key, {"date": key, "income": 0, "expenses": 0})
        by_date[key]["income"] += float(entry.total_amount_paid or 0)

    for expense in caredx_expenses:
        if not expense.expense_date:
            continue
        key = expense.expense_date.isoformat()
        by_date.setdefault(key, {"date": key, "income": 0, "expenses": 0})
        by_date[key]["expenses"] += float(expense.amount or 0) + float(expense.referral_amount or 0)

    for salary in salary_entries:
        if not salary.entry_date:
            continue
        key = salary.entry_date.isoformat()
        by_date.setdefault(key, {"date": key, "income": 0, "expenses": 0})
        by_date[key]["expenses"] += float(salary.amount or 0)

    for entry in lab_entries:
        if not entry.entry_date:
            continue
        key = entry.entry_date.isoformat()
        by_date.setdefault(key, {"date": key, "income": 0, "expenses": 0})
        by_date[key]["expenses"] += float(entry.paid_to_other_labs or 0)
        by_date[key]["expenses"] += float(entry.referral_amount or 0)

    trend = sorted(by_date.values(), key=lambda item: item["date"])

    by_category = {}

    for expense in caredx_expenses:
        category = (expense.category or "Uncategorized")
        by_category.setdefault(category, {"category": category, "amount": 0})
        by_category[category]["amount"] += (
            float(expense.amount or 0) + float(expense.referral_amount or 0)
        )

    for s in salary_entries:
        cat_name = s.category or SALARY_CATEGORY
        if float(s.amount or 0) > 0:
            by_category.setdefault(cat_name, {"category": cat_name, "amount": 0})
            by_category[cat_name]["amount"] += float(s.amount or 0)

    if total_paid_to_other_labs > 0:
        by_category.setdefault("Paid to Other Labs", {"category": "Paid to Other Labs", "amount": 0})
        by_category["Paid to Other Labs"]["amount"] += total_paid_to_other_labs

    if total_referral > 0:
        by_category.setdefault("Referral", {"category": "Referral", "amount": 0})
        by_category["Referral"]["amount"] += total_referral

    capital_query = _apply_date_filters(
        FinanceEntry.query.filter_by(department="Caredx", entry_type="Capital"),
        FinanceEntry.entry_date,
    )
    capital_entries = capital_query.all()
    total_capital = sum(float(e.amount or 0) for e in capital_entries)

    payment_type_totals = {}
    for entry in lab_entries:
        pt = getattr(entry, "payment_type", None) or "Unspecified"
        payment_type_totals.setdefault(pt, 0.0)
        payment_type_totals[pt] += float(entry.total_amount_paid or 0)

    payment_type_breakdown = [
        {"payment_type": pt, "amount": amt}
        for pt, amt in payment_type_totals.items()
    ]

    return jsonify({
        "entry_count": len(lab_entries),
        "total_amount_paid": total_amount_paid,
        "total_cash": total("cash"),
        "total_online": total("online"),
        "total_paid_to_other_labs": total_paid_to_other_labs,
        "total_rmp": total("rmp"),
        "total_salaries_expense": total("salaries_expense"),
        "total_referral_amount": total_referral,
        "total_sales": total("sales"),
        "total_expenses": total_expenses,
        "total_capital": total_capital,
        "profit": profit,
        "expense_count": len(caredx_expenses) + len(salary_entries),
        "trend": trend,
        "category_breakdown": list(by_category.values()),
        "payment_type_breakdown": payment_type_breakdown,
    }), 200