# backend/routes/everglades.py
import json
from datetime import datetime, date
from flask import Blueprint, request, jsonify
from flask_jwt_extended import get_jwt_identity

from models import (
    db,
    FinanceEntry,
    ENTRY_TYPES,
    DEPARTMENT_CONFIG,
    SALARY_CATEGORY,
    OrganizationAssignment,
    EvergladesLedger,
)
from utils import role_required
from file_utils import save_invoice_file, delete_invoice_file

DEPARTMENT = "Everglades"
CONFIG = DEPARTMENT_CONFIG[DEPARTMENT]

CAPITAL_CATEGORIES = (
    "Equity Infusion",
    "Capital Equity",
    "Partner Contribution",
    "Asset Capitalization",
    "Reserve Fund Transfer",
    "Other Capital",
)

EVERGLADES_PAYMENT_TYPES = ("UPI", "Cash", "UPI+Cash", "Bank", "NEFT")

everglades_bp = Blueprint("everglades", __name__, url_prefix="/api/everglades")

EVERGLADES_ITEM_CATEGORIES = []


# ==================== HELPERS ====================
def _parse_date(value, default=None):
    if not value:
        return default
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        return default


def _apply_date_filters(query):
    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    if start_date:
        query = query.filter(FinanceEntry.entry_date >= start_date)
    if end_date:
        query = query.filter(FinanceEntry.entry_date <= end_date)
    return query


def _extract_apartment(data, errors):
    apartment_id_raw = data.get("apartment_id")
    manual_apartment_name = (data.get("manual_apartment_name") or "").strip() or None
    apartment_id = None

    if apartment_id_raw not in (None, "", "Others", "null", "None"):
        try:
            apartment_id = int(apartment_id_raw)
            apt = OrganizationAssignment.query.filter_by(id=apartment_id).first()
            if not apt:
                errors.append("Selected organization not found.")
            else:
                manual_apartment_name = None
        except (TypeError, ValueError):
            errors.append("Invalid organization selected.")
    else:
        if not manual_apartment_name:
            errors.append("Organization / Location Name is required when 'Others' is selected.")

    return apartment_id, manual_apartment_name


def _safe_float(value, default=0.0):
    if value is None:
        return default
    s = str(value).strip()
    if s == "":
        return default
    try:
        return float(s)
    except (TypeError, ValueError):
        return default


def _parse_extra_data(raw):
    if raw is None or raw == "":
        return None
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                return parsed
        except (TypeError, ValueError):
            return None
    return None


def _merge_extra_data(existing, incoming):
    base = dict(existing) if isinstance(existing, dict) else {}
    for k, v in (incoming or {}).items():
        base[k] = v
    return base if base else None


def _validate_items(items_data):
    clean_items = []
    errors = []
    items_total = 0.0
    if not isinstance(items_data, list):
        items_data = []
    for idx, item in enumerate(items_data, start=1):
        item_name = (item.get("item_name") or "").strip()
        try:
            quantity = float(item.get("quantity"))
        except (TypeError, ValueError):
            quantity = None
        try:
            unit_price = float(item.get("unit_price"))
        except (TypeError, ValueError):
            unit_price = None
        if not item_name:
            errors.append(f"Item {idx}: item name is required.")
            continue
        if quantity is None or quantity <= 0:
            errors.append(f"Item {idx} ({item_name}): quantity must be greater than 0.")
            continue
        if unit_price is None or unit_price < 0:
            errors.append(f"Item {idx} ({item_name}): unit price must be a valid number.")
            continue
        line_amount = round(quantity * unit_price, 2)
        items_total = round(items_total + line_amount, 2)
        clean_items.append({
            "item_name": item_name,
            "quantity": quantity,
            "unit_price": unit_price,
            "amount": line_amount,
        })
    if not clean_items and not errors:
        errors.append("Add at least one item.")
    return clean_items, items_total, errors


@everglades_bp.route("/options", methods=["GET"])
@role_required("Everglades")
def options():
    return jsonify({
        "department": DEPARTMENT,
        "entry_types": ["Income", "Expenses", "Capital", "Ledger"],
        "categories": CONFIG["categories"],
        "revenue_types": CONFIG["revenue_types"],
        "show_generated_by": CONFIG["show_generated_by"],
        "show_revenue_type": CONFIG["show_revenue_type"],
        "show_client_name": CONFIG["show_client_name"],
        "show_gst_number": CONFIG["show_gst_number"],
        "gst_required_categories": CONFIG["gst_required_categories"],
        "show_items": CONFIG["show_items"],
        "show_invoice": CONFIG["show_invoice"],
        "show_gst_tax": CONFIG["show_gst_tax"],
        "show_tax_invoice_number": CONFIG["show_tax_invoice_number"],
        "is_salary_category": SALARY_CATEGORY,
        "is_ledger_category": "Ledger",
        "capital_categories": list(CAPITAL_CATEGORIES),
        "payment_types": list(EVERGLADES_PAYMENT_TYPES),
    }), 200


@everglades_bp.route("/clients", methods=["GET"])
@role_required("Everglades")
def get_clients():
    clients = db.session.query(FinanceEntry.client_name) \
        .filter(FinanceEntry.department == DEPARTMENT, FinanceEntry.client_name.isnot(None)) \
        .distinct().all()
    client_list = sorted([c[0] for c in clients if c[0]])
    return jsonify({"clients": client_list}), 200


@everglades_bp.route("/entries", methods=["POST"])
@role_required("Everglades")
def create_entry():
    is_json = request.is_json
    if is_json:
        data = request.get_json() or {}
    else:
        data = request.form

    entry_type = data.get("entry_type")

    # ====================== CAPITAL ENTRY ======================
    if entry_type == "Capital":
        errors = []
        capital_category = (data.get("capital_category") or data.get("fund_category") or data.get("category") or "").strip()
        client_name = (data.get("client_name") or "").strip()
        purpose = (data.get("purpose") or "").strip()
        remarks_val = (data.get("remarks") or "").strip()
        payment_type_val = (data.get("payment_type") or "").strip() or None
        entry_date_val = _parse_date(data.get("entry_date"), default=date.today())
        amount_raw = data.get("amount")

        if capital_category not in CAPITAL_CATEGORIES:
            errors.append("capital_category must be one of: " + ", ".join(CAPITAL_CATEGORIES) + ".")
        if not client_name:
            errors.append("Name is required.")
        if not purpose:
            errors.append("Purpose is required.")
        try:
            amount_val = float(amount_raw)
            if amount_val <= 0:
                errors.append("Amount must be greater than 0.")
        except (TypeError, ValueError):
            amount_val = 0
            errors.append("Amount must be a valid number.")

        apartment_id, manual_apartment_name = _extract_apartment(data, errors)

        if errors:
            return jsonify({"message": "Validation failed.", "errors": errors}), 400

        # ✅ FIX: Correctly placed FinanceEntry constructor
        entry = FinanceEntry(
            department=DEPARTMENT,
            entry_type="Capital",
            category=capital_category,
            sub_category="Capital",
            fund_category=capital_category,
            client_name=client_name,
            payment_type=payment_type_val,
            amount=amount_val,
            purpose=purpose,
            remarks=remarks_val,
            entry_date=entry_date_val,
            created_by_id=int(get_jwt_identity()),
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
        return jsonify({"message": "Capital entry created.", "entry": entry.to_dict()}), 201

    # ---- LEDGER HANDLING ----
    category = data.get("category")
    remarks = data.get("remarks", "") or ""
    entry_date = _parse_date(data.get("entry_date"), default=date.today())

    if entry_type == "Ledger":
        category = "Ledger"
        if not is_json:
            return jsonify({"message": "Ledger entries must be sent as JSON."}), 400

        customer_name = (data.get("customer_name") or "").strip()
        try:
            total_amount = float(data.get("total_amount") or 0)
        except (TypeError, ValueError):
            total_amount = 0
        try:
            paid = float(data.get("paid") or 0)
        except (TypeError, ValueError):
            paid = 0
        balance = total_amount - paid
        payment_type_val = (data.get("payment_type") or "").strip() or None

        if not customer_name:
            return jsonify({"message": "Customer name is required."}), 400
        if total_amount <= 0:
            return jsonify({"message": "Total amount must be greater than 0."}), 400
        
        # ✅ FIX: Removed the stray "if client_name in data:" block
        
        ledger = EvergladesLedger(
            customer_name=customer_name,
            entry_date=entry_date,
            total_amount=total_amount,
            paid=paid,
            balance=balance,
            remarks=remarks,
            payment_type=payment_type_val,
            created_by_id=int(get_jwt_identity()),
        )
        try:
            db.session.add(ledger)
            db.session.commit()
        except Exception as exc:
            db.session.rollback()
            import traceback
            traceback.print_exc()
            return jsonify({"message": "Failed to create Ledger entry.", "error": str(exc)}), 500
        return jsonify({
            "message": "Ledger entry created.",
            "entry": ledger.to_dict(),
        }), 201

    # ---- REGULAR FINANCE ENTRY ----
    if is_json:
        return jsonify({"message": "Non-Ledger entries must be sent as form data."}), 400

    data = request.form
    client_name = (data.get("client_name") or "").strip() or None
    employee_name = (data.get("employee_name") or "").strip() or None
    payment_type = (data.get("payment_type") or "").strip() or None
    remarks = (data.get("remarks") or "").strip()

    errors = []
    if entry_type not in ENTRY_TYPES:
        errors.append("entry_type must be Income, Expenses, or Capital.")
    allowed_categories = CONFIG["categories"].get(entry_type, [])
    if category not in allowed_categories:
        errors.append(f"category must be one of: {', '.join(allowed_categories)}.")
    if entry_type == "Expenses" and category == SALARY_CATEGORY:
        errors.append("Salaries must be entered by Corporate Management only.")
    if not client_name:
        errors.append("Client name is required.")
    if payment_type not in EVERGLADES_PAYMENT_TYPES:
        errors.append("payment_type must be one of: " + ", ".join(EVERGLADES_PAYMENT_TYPES) + ".")
    if not remarks:
        errors.append("Remarks are required.")
    try:
        amount_val = float(data.get("amount"))
        if amount_val <= 0:
            errors.append("Amount must be greater than 0.")
    except (TypeError, ValueError):
        amount_val = 0
        errors.append("Amount must be a valid number.")

    apartment_id, manual_apartment_name = _extract_apartment(data, errors)

    if errors:
        return jsonify({"message": "Validation failed.", "errors": errors}), 400

    extra_payload = _parse_extra_data(data.get("extra_data")) or {}
    for k in ("test_name", "referral_by", "referral_payment_type"):
        if data.get(k) not in (None, ""):
            extra_payload[k] = (data.get(k) or "").strip() or None
    if "referral_amount" in data:
        ra = data.get("referral_amount")
        if ra not in (None, ""):
            try:
                extra_payload["referral_amount"] = float(ra)
            except (TypeError, ValueError):
                extra_payload["referral_amount"] = 0
    extra_data_final = extra_payload if extra_payload else None

    amount_val = round(amount_val, 2)
    entry = FinanceEntry(
        department=DEPARTMENT,
        entry_type=entry_type,
        category=category,
        client_name=client_name,
        employee_name=employee_name,
        payment_type=payment_type,
        amount=amount_val,
        base_amount=amount_val,
        gst_tax_percent=0,
        gst_tax_amount=0,
        remarks=remarks,
        entry_date=entry_date,
        created_by_id=int(get_jwt_identity()),
        apartment_id=apartment_id,
        manual_apartment_name=manual_apartment_name,
        patient_name=(data.get("patient_name") or "").strip() or None,
        patient_place=(data.get("patient_place") or "").strip() or None,
        generated_by=(data.get("generated_by") or "").strip() or None,
        revenue_type=(data.get("revenue_type") or "").strip() or None,
        gst_number=(data.get("gst_number") or "").strip() or None,
        vehicle_type=(data.get("vehicle_type") or "").strip() or None,
        purpose=(data.get("purpose") or "").strip() or None,
        team=(data.get("team") or "").strip() or None,
        extra_data=extra_data_final,
    )
    try:
        db.session.add(entry)
        db.session.commit()
    except Exception as exc:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({"message": "Failed to create entry.", "error": str(exc)}), 500
    return jsonify({"message": "Entry created.", "entry": entry.to_dict()}), 201

# NOTE: The rest of everglades.py (list_entries, update_entry, delete_entry, etc.) 
# remains the same as you pasted, so I'm omitting it here to save space, but ensure 
# the indentation for create_entry is fixed as shown above.