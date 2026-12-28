# backend/routes/superadmin.py
import io
from datetime import datetime, date
from decimal import Decimal, InvalidOperation
from flask import Blueprint, request, jsonify, send_file, current_app
from sqlalchemy import func, or_, and_, not_, exists
from sqlalchemy import types as sqltypes
from flask_jwt_extended import get_jwt_identity

from models import (
    db, User, FinanceEntry, CaredxLabEntry, CaredxExpense,
    OrganizationAssignment,
    Organization,
    SalesEnterpriseKPI, MedTechLedger, EvergladesLedger,
    ROLES, VALID_DEPARTMENTS, ENTRY_TYPES, DEPARTMENT_CONFIG,
    SALARY_CATEGORY, dept_label,
)
from utils import role_required
from excel_utils import (
    parse_finance_entries_workbook, build_finance_entries_workbook,
    parse_lab_entries_workbook, build_lab_entries_workbook,
)
from .table_columns import _match_table_columns

superadmin_bp = Blueprint("superadmin", __name__, url_prefix="/api/admin")

SALARY_CAT = SALARY_CATEGORY
CORPUS_CAT = "Corpus Fund"

POSTED_CATS = [SALARY_CAT, CORPUS_CAT]

LEDGER_MODELS = {
    "MedTech": MedTechLedger,
    "Everglades": EvergladesLedger,
}


def _parse_date(value, default=None):
    if not value:
        return default
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    s = str(value).strip()
    if not s:
        return default
    if "T" in s:
        s = s.split("T", 1)[0]
    elif " " in s:
        s = s.split(" ", 1)[0]
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return default


def _parse_quarter_year(quarter, year):
    if not year:
        return None, None
    year = int(year)
    if quarter is None or quarter == "":
        start = datetime(year, 1, 1).date()
        end = datetime(year, 12, 31).date()
    else:
        quarter = int(quarter)
        if quarter == 1:
            start = datetime(year, 1, 1).date(); end = datetime(year, 3, 31).date()
        elif quarter == 2:
            start = datetime(year, 4, 1).date(); end = datetime(year, 6, 30).date()
        elif quarter == 3:
            start = datetime(year, 7, 1).date(); end = datetime(year, 9, 30).date()
        elif quarter == 4:
            start = datetime(year, 10, 1).date(); end = datetime(year, 12, 31).date()
        else:
            return None, None
    return start, end


def _posted_for_other_dept_clause():
    return and_(
        FinanceEntry.department == "Corporate",
        FinanceEntry.category.isnot(None),
        FinanceEntry.category.in_(POSTED_CATS),
        FinanceEntry.exec_department.isnot(None),
        FinanceEntry.exec_department != "",
        FinanceEntry.exec_department != "Corporate",
    )


def _dept_scope_filter(dept):
    if dept == "Corporate":
        return and_(
            FinanceEntry.department == "Corporate",
            not_(_posted_for_other_dept_clause()),
        )
    return or_(
        FinanceEntry.department == dept,
        and_(
            FinanceEntry.department == "Corporate",
            FinanceEntry.exec_department == dept,
            FinanceEntry.category.in_(POSTED_CATS),
        ),
    )


def _entry_dict(e):
    d = e.to_dict()
    if e.category == SALARY_CAT:
        d["_isSalary"] = True
    if e.category == CORPUS_CAT:
        d["_isCorpus"] = True
    return d


def _account_name_search_clauses(model, like):
    """OR-clauses that match Account name for `model`:
         • model.manual_apartment_name (free-text fallback the user typed), OR
         • model.apartment_id → OrganizationAssignment → Organization.organization_name, OR
         • model.apartment_id → OrganizationAssignment.primaria_account_manager
    """
    clauses = []
    if hasattr(model, "manual_apartment_name"):
        clauses.append(model.manual_apartment_name.ilike(like))
    if hasattr(model, "apartment_id"):
        clauses.append(
            exists().where(and_(
                OrganizationAssignment.id == model.apartment_id,
                or_(
                    OrganizationAssignment.organization.has(
                        Organization.organization_name.ilike(like)
                    ),
                    OrganizationAssignment.primaria_account_manager.ilike(like),
                ),
            ))
        )
    return clauses


def _finance_search_clauses(like):
    clauses = [
        FinanceEntry.remarks.ilike(like),
        FinanceEntry.generated_by.ilike(like),
        FinanceEntry.client_name.ilike(like),
        FinanceEntry.patient_name.ilike(like),
        FinanceEntry.patient_place.ilike(like),
        FinanceEntry.gst_number.ilike(like),
        FinanceEntry.category.ilike(like),
        FinanceEntry.employee_name.ilike(like),
    ]
    clauses.extend(_account_name_search_clauses(FinanceEntry, like))
    return clauses


def _lab_search_clauses(like):
    clauses = [
        CaredxLabEntry.patient_name.ilike(like),
        CaredxLabEntry.test_name.ilike(like),
        CaredxLabEntry.employee_name.ilike(like),
        CaredxLabEntry.referral_by.ilike(like),
    ]
    clauses.extend(_account_name_search_clauses(CaredxLabEntry, like))
    return clauses


def _caredx_expense_search_clauses(like):
    clauses = [
        CaredxExpense.category.ilike(like),
        CaredxExpense.remarks.ilike(like),
    ]
    if hasattr(CaredxExpense, "employee_name"):
        clauses.append(CaredxExpense.employee_name.ilike(like))
    clauses.extend(_account_name_search_clauses(CaredxExpense, like))
    return clauses


@superadmin_bp.route("/roles", methods=["GET"])
@role_required("SuperAdmin")
def roles():
    return jsonify({"roles": ROLES}), 200


@superadmin_bp.route("/users", methods=["GET"])
@role_required("SuperAdmin")
def list_users():
    users = User.query.order_by(User.created_at.desc()).all()
    return jsonify({"users": [u.to_dict() for u in users]}), 200


@superadmin_bp.route("/users", methods=["POST"])
@role_required("SuperAdmin")
def create_user():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    role = data.get("role")
    department = data.get("department", role)

    errors = []
    if not name: errors.append("Name is required.")
    if not email: errors.append("Email is required.")
    if len(password) < 6: errors.append("Password must be at least 6 characters.")
    if role not in ROLES: errors.append(f"Role must be one of: {', '.join(ROLES)}.")
    if email and User.query.filter_by(email=email).first():
        errors.append("A user with this email already exists.")

    if errors:
        return jsonify({"message": "Validation failed.", "errors": errors}), 400

    user = User(name=name, email=email, role=role, department=department)
    user.set_password(password)
    db.session.add(user)
    db.session.commit()
    return jsonify({"message": "User created.", "user": user.to_dict()}), 201


@superadmin_bp.route("/users/<int:user_id>", methods=["PUT"])
@role_required("SuperAdmin")
def update_user(user_id):
    user = User.query.get(user_id)
    if not user:
        return jsonify({"message": "User not found."}), 404
    data = request.get_json(silent=True) or {}
    if "name" in data and data["name"].strip(): user.name = data["name"].strip()
    if "role" in data and data["role"] in ROLES: user.role = data["role"]
    if "department" in data: user.department = data["department"]
    if "is_active" in data: user.is_active = bool(data["is_active"])
    if "password" in data and data["password"]:
        if len(data["password"]) < 6:
            return jsonify({"message": "Password must be at least 6 characters."}), 400
        user.set_password(data["password"])
    db.session.commit()
    return jsonify({"message": "User updated.", "user": user.to_dict()}), 200


@superadmin_bp.route("/users/<int:user_id>", methods=["DELETE"])
@role_required("SuperAdmin")
def delete_user(user_id):
    user = User.query.get(user_id)
    if not user:
        return jsonify({"message": "User not found."}), 404
    db.session.delete(user)
    db.session.commit()
    return jsonify({"message": "User deleted."}), 200


@superadmin_bp.route("/team-stats", methods=["GET"])
@role_required("SuperAdmin")
def team_stats():
    total_members = User.query.count()
    rows = db.session.query(User.role, func.count(User.id)).group_by(User.role).all()
    by_role = [{"role": r, "count": c} for r, c in rows]
    return jsonify({"total_members": total_members, "by_role": by_role}), 200


# ✅ UPDATED: /overview now accepts `search` (Account name / Account manager / etc.)
@superadmin_bp.route("/overview", methods=["GET"])
@role_required("SuperAdmin")
def overview():
    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    search = (request.args.get("search") or "").strip()
    search_like = f"%{search}%" if search else None

    total_members = User.query.count()
    active_members = User.query.filter_by(is_active=True).count()

    def sum_for(department, entry_type, start_date, end_date):
        query = db.session.query(func.coalesce(func.sum(FinanceEntry.amount), 0)).filter(
            FinanceEntry.entry_type == entry_type
        )
        if department is not None:
            query = query.filter(_dept_scope_filter(department))
        if start_date: query = query.filter(FinanceEntry.entry_date >= start_date)
        if end_date: query = query.filter(FinanceEntry.entry_date <= end_date)
        if search_like:
            query = query.filter(or_(*_finance_search_clauses(search_like)))
        return float(query.scalar())

    def sum_capital(start_date, end_date, department=None):
        query = db.session.query(func.coalesce(func.sum(FinanceEntry.amount), 0)).filter(
            FinanceEntry.entry_type == "Capital",
        )
        if department is not None:
            query = query.filter(FinanceEntry.department == department)
        if start_date: query = query.filter(FinanceEntry.entry_date >= start_date)
        if end_date: query = query.filter(FinanceEntry.entry_date <= end_date)
        if search_like:
            query = query.filter(or_(*_finance_search_clauses(search_like)))
        return float(query.scalar())

    def caredx_income(start_date, end_date):
        query = db.session.query(func.coalesce(func.sum(CaredxLabEntry.total_amount_paid), 0))
        if start_date: query = query.filter(CaredxLabEntry.entry_date >= start_date)
        if end_date: query = query.filter(CaredxLabEntry.entry_date <= end_date)
        if search_like:
            query = query.filter(or_(*_lab_search_clauses(search_like)))
        return float(query.scalar())

    def caredx_expenses(start_date, end_date):
        exp_query = db.session.query(func.coalesce(func.sum(CaredxExpense.amount), 0))
        if start_date: exp_query = exp_query.filter(CaredxExpense.expense_date >= start_date)
        if end_date: exp_query = exp_query.filter(CaredxExpense.expense_date <= end_date)
        if search_like:
            exp_query = exp_query.filter(or_(*_caredx_expense_search_clauses(search_like)))
        exp_total = float(exp_query.scalar())

        ref_query = db.session.query(func.coalesce(func.sum(CaredxLabEntry.referral_amount), 0))
        if start_date: ref_query = ref_query.filter(CaredxLabEntry.entry_date >= start_date)
        if end_date: ref_query = ref_query.filter(CaredxLabEntry.entry_date <= end_date)
        if search_like:
            ref_query = ref_query.filter(or_(*_lab_search_clauses(search_like)))
        ref_total = float(ref_query.scalar())

        other_labs_query = db.session.query(func.coalesce(func.sum(CaredxLabEntry.paid_to_other_labs), 0))
        if start_date: other_labs_query = other_labs_query.filter(CaredxLabEntry.entry_date >= start_date)
        if end_date: other_labs_query = other_labs_query.filter(CaredxLabEntry.entry_date <= end_date)
        if search_like:
            other_labs_query = other_labs_query.filter(or_(*_lab_search_clauses(search_like)))
        other_labs_total = float(other_labs_query.scalar())

        salary_query = db.session.query(func.coalesce(func.sum(FinanceEntry.amount), 0)).filter(
            FinanceEntry.category.in_(POSTED_CATS),
            or_(
                FinanceEntry.department == "Caredx",
                (FinanceEntry.department == "Corporate") & (FinanceEntry.exec_department == "Caredx")
            )
        )
        if start_date: salary_query = salary_query.filter(FinanceEntry.entry_date >= start_date)
        if end_date: salary_query = salary_query.filter(FinanceEntry.entry_date <= end_date)
        if search_like:
            salary_query = salary_query.filter(or_(*_finance_search_clauses(search_like)))

        return exp_total + ref_total + other_labs_total + float(salary_query.scalar())

    def ledger_expenses(model, start_date, end_date):
        q = db.session.query(func.coalesce(func.sum(model.total_amount), 0))
        if start_date: q = q.filter(model.entry_date >= start_date)
        if end_date: q = q.filter(model.entry_date <= end_date)
        if search_like:
            ledger_clauses = []
            if hasattr(model, "customer_name"):
                ledger_clauses.append(model.customer_name.ilike(search_like))
            if hasattr(model, "remarks"):
                ledger_clauses.append(model.remarks.ilike(search_like))
            if ledger_clauses:
                q = q.filter(or_(*ledger_clauses))
        return float(q.scalar())

    by_department = []
    for dept in VALID_DEPARTMENTS:
        if dept == "SalesEnterprise":
            continue

        if dept == "Caredx":
            income = caredx_income(start_date, end_date)
            expenses = caredx_expenses(start_date, end_date)
        elif dept in LEDGER_MODELS:
            fin_exp = sum_for(dept, "Expenses", start_date, end_date)
            expenses = fin_exp + ledger_expenses(LEDGER_MODELS[dept], start_date, end_date)
            income = sum_for(dept, "Income", start_date, end_date)
        else:
            income = sum_for(dept, "Income", start_date, end_date)
            expenses = sum_for(dept, "Expenses", start_date, end_date)

        capital = sum_capital(start_date, end_date, department=dept)

        by_department.append({
            "department": dept,
            "income": income,
            "expenses": expenses,
            "capital": capital,
            "profit": income - expenses,
        })

    total_income = sum(d["income"] for d in by_department)
    total_expenses = sum(d["expenses"] for d in by_department)
    total_capital = sum(d["capital"] for d in by_department)
    total_funds = sum_for(None, "Funds", start_date, end_date)

    return jsonify({
        "total_members": total_members,
        "active_members": active_members,
        "total_income": total_income,
        "total_expenses": total_expenses,
        "total_capital": total_capital,
        "total_funds": total_funds,
        "total_profit": total_income - total_expenses,
        "by_department": by_department,
    }), 200


def _get_ledger_dept_entries(dept):
    Ledger = LEDGER_MODELS[dept]

    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    search = (request.args.get("search") or "").strip()
    category = (request.args.get("category") or "").strip()
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 30, type=int)
    if page < 1: page = 1
    if per_page < 1: per_page = 1
    if per_page > 1000: per_page = 1000

    wants_posted = (category == "") or (category in POSTED_CATS)

    base_query = FinanceEntry.query.filter(
        FinanceEntry.department == dept,
        or_(FinanceEntry.category != "Ledger", FinanceEntry.category.is_(None)),
    )
    if wants_posted:
        base_query = base_query.filter(
            or_(FinanceEntry.category != SALARY_CAT, FinanceEntry.category.is_(None))
        )
    if start_date: base_query = base_query.filter(FinanceEntry.entry_date >= start_date)
    if end_date: base_query = base_query.filter(FinanceEntry.entry_date <= end_date)
    if category: base_query = base_query.filter(FinanceEntry.category == category)
    if search:
        like = f"%{search}%"
        base_query = base_query.filter(or_(*_finance_search_clauses(like)))
    finance_entries = base_query.order_by(
        FinanceEntry.entry_date.desc(), FinanceEntry.id.desc()
    ).all()

    posted_entries = []
    if wants_posted:
        posted_query = FinanceEntry.query.filter(
            FinanceEntry.department == "Corporate",
            FinanceEntry.exec_department == dept,
            FinanceEntry.category.in_(POSTED_CATS),
        )
        if category:
            posted_query = posted_query.filter(FinanceEntry.category == category)
        if start_date: posted_query = posted_query.filter(FinanceEntry.entry_date >= start_date)
        if end_date: posted_query = posted_query.filter(FinanceEntry.entry_date <= end_date)
        if search:
            like = f"%{search}%"
            posted_query = posted_query.filter(or_(*_finance_search_clauses(like)))
        posted_entries = posted_query.order_by(
            FinanceEntry.entry_date.desc(), FinanceEntry.id.desc()
        ).all()

    merged_finance = list(finance_entries) + list(posted_entries)
    merged_finance.sort(key=lambda e: (e.entry_date, e.id), reverse=True)

    include_ledger = (category == "") or (category == "Ledger")
    ledger_entries = []
    if include_ledger:
        ledger_query = Ledger.query
        if start_date: ledger_query = ledger_query.filter(Ledger.entry_date >= start_date)
        if end_date: ledger_query = ledger_query.filter(Ledger.entry_date <= end_date)
        if search:
            like = f"%{search}%"
            ledger_query = ledger_query.filter(
                or_(Ledger.customer_name.ilike(like), Ledger.remarks.ilike(like))
            )
        ledger_entries = ledger_query.order_by(
            Ledger.entry_date.desc(), Ledger.id.desc()
        ).all()

    combined = []
    for fe in merged_finance:
        d = _entry_dict(fe)
        d["_type"] = "finance"
        combined.append(d)
    for le in ledger_entries:
        combined.append({
            "id": le.id, "department": dept, "entry_type": "Expenses",
            "category": "Ledger", "amount": float(le.total_amount or 0),
            "entry_date": le.entry_date.isoformat(), "remarks": le.remarks,
            "customer_name": le.customer_name, "paid": float(le.paid or 0),
            "balance": float(le.balance or 0), "_type": "ledger",
            "payment_type": le.payment_type,
            "created_at": le.created_at.isoformat() if le.created_at else None,
            "apartment_id": None,
            "manual_apartment_name": None,
        })

    combined.sort(key=lambda x: (x["entry_date"], x["id"]), reverse=True)
    total = len(combined)
    total_pages = (total + per_page - 1) // per_page if total > 0 else 0
    start_idx = (page - 1) * per_page
    end_idx = min(start_idx + per_page, total)

    return jsonify({
        "entries": combined[start_idx:end_idx],
        "pagination": {"page": page, "per_page": per_page, "total": total, "pages": total_pages},
    }), 200


def _get_ledger_dept_summary(dept):
    Ledger = LEDGER_MODELS[dept]

    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    category = (request.args.get("category") or "").strip()
    search = (request.args.get("search") or "").strip()
    like = f"%{search}%" if search else None

    wants_posted = (category == "") or (category in POSTED_CATS)

    base_query = FinanceEntry.query.filter(
        FinanceEntry.department == dept,
        or_(FinanceEntry.category != "Ledger", FinanceEntry.category.is_(None)),
    )
    if wants_posted:
        base_query = base_query.filter(
            or_(FinanceEntry.category != SALARY_CAT, FinanceEntry.category.is_(None))
        )
    if start_date: base_query = base_query.filter(FinanceEntry.entry_date >= start_date)
    if end_date: base_query = base_query.filter(FinanceEntry.entry_date <= end_date)
    if category: base_query = base_query.filter(FinanceEntry.category == category)
    if like: base_query = base_query.filter(or_(*_finance_search_clauses(like)))
    finance_entries = base_query.all()

    posted_entries = []
    if wants_posted:
        posted_query = FinanceEntry.query.filter(
            FinanceEntry.department == "Corporate",
            FinanceEntry.exec_department == dept,
            FinanceEntry.category.in_(POSTED_CATS),
        )
        if category:
            posted_query = posted_query.filter(FinanceEntry.category == category)
        if start_date: posted_query = posted_query.filter(FinanceEntry.entry_date >= start_date)
        if end_date: posted_query = posted_query.filter(FinanceEntry.entry_date <= end_date)
        if like: posted_query = posted_query.filter(or_(*_finance_search_clauses(like)))
        posted_entries = posted_query.all()

    include_ledger = (category == "") or (category == "Ledger")
    ledger_entries = []
    if include_ledger:
        ledger_query = Ledger.query
        if start_date: ledger_query = ledger_query.filter(Ledger.entry_date >= start_date)
        if end_date: ledger_query = ledger_query.filter(Ledger.entry_date <= end_date)
        if like:
            ledger_query = ledger_query.filter(
                or_(Ledger.customer_name.ilike(like), Ledger.remarks.ilike(like))
            )
        ledger_entries = ledger_query.all()

    all_items = []
    for fe in list(finance_entries) + list(posted_entries):
        all_items.append({
            "entry_date": fe.entry_date, "entry_type": fe.entry_type,
            "category": fe.category, "amount": float(fe.amount),
        })
    for le in ledger_entries:
        all_items.append({
            "entry_date": le.entry_date, "entry_type": "Expenses",
            "category": "Ledger", "amount": float(le.total_amount or 0),
        })

    return jsonify(_summarize_items(dept, all_items)), 200


def _summarize_items(dept, all_items, extra=None):
    total_income = sum(i["amount"] for i in all_items if i["entry_type"] == "Income")
    total_expenses = sum(i["amount"] for i in all_items if i["entry_type"] == "Expenses")
    total_capital = sum(i["amount"] for i in all_items if i["entry_type"] == "Capital")
    total_funds = sum(i["amount"] for i in all_items if i["entry_type"] == "Funds")

    by_date = {}
    for item in all_items:
        key = item["entry_date"].isoformat()
        by_date.setdefault(key, {"date": key, "income": 0, "expenses": 0, "capital": 0, "funds": 0})
        et = item["entry_type"]
        if et == "Income": by_date[key]["income"] += item["amount"]
        elif et == "Expenses": by_date[key]["expenses"] += item["amount"]
        elif et == "Capital": by_date[key]["capital"] += item["amount"]
        elif et == "Funds": by_date[key]["funds"] += item["amount"]
    trend = sorted(by_date.values(), key=lambda x: x["date"])

    by_category = {}
    for item in all_items:
        cat = item["category"] or "Uncategorized"
        by_category.setdefault(cat, {"category": cat, "amount": 0})
        by_category[cat]["amount"] += item["amount"]

    payload = {
        "department": dept,
        "total_income": total_income,
        "total_expenses": total_expenses,
        "total_capital": total_capital,
        "total_funds": total_funds,
        "profit": total_income - total_expenses,
        "entry_count": len(all_items),
        "trend": trend,
        "category_breakdown": list(by_category.values()),
    }
    if extra:
        payload.update(extra)
    return payload


@superadmin_bp.route("/departments/<department>/options", methods=["GET"])
@role_required("SuperAdmin")
def department_options(department):
    if department not in VALID_DEPARTMENTS:
        return jsonify({"message": "Unknown department."}), 404

    config = DEPARTMENT_CONFIG[department]
    response = {
        "department": department, "entry_types": ENTRY_TYPES,
        "categories": config["categories"], "revenue_types": config["revenue_types"],
        "show_generated_by": config["show_generated_by"],
        "show_revenue_type": config["show_revenue_type"],
        "show_patient_fields": config["show_patient_fields"],
        "show_client_name": config["show_client_name"],
        "show_gst_number": config["show_gst_number"],
        "gst_required_categories": config["gst_required_categories"],
        "show_items": config["show_items"], "show_invoice": config["show_invoice"],
    }
    if department == "Caredx":
        response["uses_lab_entries"] = True

    return jsonify(response), 200


def _lab_entry_dicts(entries):
    """Lab entries with the account (organization) name and city attached."""
    ids = {e.apartment_id for e in entries if e.apartment_id}
    assignments = {}
    if ids:
        rows = OrganizationAssignment.query.filter(OrganizationAssignment.id.in_(ids)).all()
        assignments = {a.id: a for a in rows}

    result = []
    for e in entries:
        d = e.to_dict()
        assignment = assignments.get(e.apartment_id)
        org = assignment.organization if assignment else None
        d["apartment_name"] = org.organization_name if org else e.manual_apartment_name
        d["city"] = org.city if org else None
        result.append(d)
    return result


def _get_caredx_entries_and_summary(for_summary=False):
    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    search = (request.args.get("search") or "").strip()
    section = request.args.get("section")
    category = (request.args.get("category") or "").strip()

    lab_entries = []
    expenses = []

    if section is None or section == "lab":
        lab_query = CaredxLabEntry.query
        if start_date: lab_query = lab_query.filter(CaredxLabEntry.entry_date >= start_date)
        if end_date: lab_query = lab_query.filter(CaredxLabEntry.entry_date <= end_date)
        if search:
            like = f"%{search}%"
            lab_query = lab_query.filter(or_(*_lab_search_clauses(like)))
        lab_entries = lab_query.order_by(
            CaredxLabEntry.entry_date.desc(), CaredxLabEntry.id.desc()
        ).all()

    if section is None or section == "expenses":
        exp_query = CaredxExpense.query
        if start_date: exp_query = exp_query.filter(CaredxExpense.expense_date >= start_date)
        if end_date: exp_query = exp_query.filter(CaredxExpense.expense_date <= end_date)
        if search:
            like = f"%{search}%"
            exp_query = exp_query.filter(or_(*_caredx_expense_search_clauses(like)))
        if category: exp_query = exp_query.filter(CaredxExpense.category == category)
        caredx_expenses = exp_query.order_by(
            CaredxExpense.expense_date.desc(), CaredxExpense.id.desc()
        ).all()

        salary_items = []
        if category == "" or category in POSTED_CATS:
            salary_query = FinanceEntry.query.filter(
                or_(
                    (FinanceEntry.department == "Caredx")
                    & FinanceEntry.category.in_(POSTED_CATS),
                    (FinanceEntry.department == "Corporate")
                    & (FinanceEntry.exec_department == "Caredx")
                    & FinanceEntry.category.in_(POSTED_CATS),
                )
            )
            if category == SALARY_CAT:
                salary_query = salary_query.filter(FinanceEntry.category == SALARY_CAT)
            elif category == CORPUS_CAT:
                salary_query = salary_query.filter(FinanceEntry.category == CORPUS_CAT)
            if start_date: salary_query = salary_query.filter(FinanceEntry.entry_date >= start_date)
            if end_date: salary_query = salary_query.filter(FinanceEntry.entry_date <= end_date)
            if search:
                like = f"%{search}%"
                salary_query = salary_query.filter(or_(*_finance_search_clauses(like)))
            salary_entries = salary_query.order_by(
                FinanceEntry.entry_date.desc(), FinanceEntry.id.desc()
            ).all()

            for s in salary_entries:
                is_corpus = (s.category == CORPUS_CAT)
                if is_corpus:
                    row_remarks = f"Corpus Fund for {dept_label(s.exec_department or 'Caredx')} - {s.remarks or ''}"
                else:
                    who = s.employee_name or "employee"
                    row_remarks = f"Salary for {who} - {s.remarks or ''}".rstrip(" -")

                apt_name = None
                if s.assignment and s.assignment.organization:
                    apt_name = s.assignment.organization.organization_name
                else:
                    apt_name = s.manual_apartment_name

                salary_items.append({
                    "id": -s.id,
                    "expense_date": s.entry_date.isoformat(),
                    "entry_date": s.entry_date.isoformat(),
                    "category": s.category,
                    "entry_type": s.entry_type,
                    "amount": float(s.amount),
                    "salary_amount": float(s.salary_amount or 0),
                    "allowance_amount": float(s.allowance_amount or 0),
                    "exec_department": s.exec_department,
                    "exec_department_label": dept_label(s.exec_department),
                    "generated_by": s.generated_by,
                    "remarks": row_remarks,
                    "employee_name": s.employee_name,
                    "purpose": s.remarks,
                    "vehicle_type": s.vehicle_type,
                    "payment_type": s.payment_type,
                    "apartment_id": s.apartment_id,
                    "manual_apartment_name": s.manual_apartment_name,
                    "apartment_name": apt_name,
                    "_isSalary": not is_corpus,
                    "_isCorpus": is_corpus,
                })
        all_expenses = [e.to_dict() for e in caredx_expenses] + salary_items
        all_expenses.sort(key=lambda x: x["expense_date"], reverse=True)
        expenses = all_expenses

    if not for_summary:
        return {"lab_entries": _lab_entry_dicts(lab_entries), "expenses": expenses}

    def build_lab_summary(entries):
        total_income = sum(float(e.total_amount_paid) for e in entries)
        total_paid_other = sum(float(e.paid_to_other_labs or 0) for e in entries)
        total_referral = sum(float(e.referral_amount or 0) for e in entries)

        by_date = {}
        for e in entries:
            key = e.entry_date.isoformat()
            by_date.setdefault(key, {"date": key, "income": 0, "expenses": 0})
            by_date[key]["income"] += float(e.total_amount_paid)
            by_date[key]["expenses"] += float(e.referral_amount or 0) + float(e.paid_to_other_labs or 0)

        trend = sorted(by_date.values(), key=lambda x: x["date"])
        by_category = {}
        for e in entries:
            cat = e.test_name or "Uncategorized"
            by_category.setdefault(cat, {"category": cat, "amount": 0})
            by_category[cat]["amount"] += float(e.total_amount_paid)

        return {
            "total_income": total_income,
            "total_paid_to_other_labs": total_paid_other,
            "total_referral": total_referral,
            "entry_count": len(entries),
            "trend": trend,
            "category_breakdown": list(by_category.values()),
        }

    def build_expenses_summary(exp_list):
        total_expenses = sum(float(e["amount"]) for e in exp_list)
        by_date = {}
        for e in exp_list:
            key = e["expense_date"]
            by_date.setdefault(key, {"date": key, "expenses": 0})
            by_date[key]["expenses"] += float(e["amount"])
        trend = sorted(by_date.values(), key=lambda x: x["date"])
        by_category = {}
        for e in exp_list:
            cat = e["category"] or "Uncategorized"
            by_category.setdefault(cat, {"category": cat, "amount": 0})
            by_category[cat]["amount"] += float(e["amount"])
        return {
            "total_expenses": total_expenses, "entry_count": len(exp_list),
            "trend": trend, "category_breakdown": list(by_category.values()),
        }

    if section == "lab":
        lab_summary = build_lab_summary(lab_entries)
        lab_exp = lab_summary["total_referral"] + lab_summary["total_paid_to_other_labs"]
        return {
            "department": "Caredx", "section": "lab",
            "total_income": lab_summary["total_income"],
            "total_expenses": lab_exp,
            "total_paid_to_other_labs": lab_summary["total_paid_to_other_labs"],
            "profit": lab_summary["total_income"] - lab_exp,
            "entry_count": lab_summary["entry_count"],
            "trend": lab_summary["trend"], "category_breakdown": lab_summary["category_breakdown"],
        }

    if section == "expenses":
        exp_summary = build_expenses_summary(expenses)
        return {
            "department": "Caredx", "section": "expenses",
            "total_income": 0, "total_expenses": exp_summary["total_expenses"],
            "total_paid_to_other_labs": 0, "profit": -exp_summary["total_expenses"],
            "entry_count": exp_summary["entry_count"], "trend": exp_summary["trend"],
            "category_breakdown": exp_summary["category_breakdown"],
        }

    lab_summary = build_lab_summary(lab_entries)
    exp_summary = build_expenses_summary(expenses)

    total_income = lab_summary["total_income"]
    total_expenses = exp_summary["total_expenses"] + lab_summary["total_referral"] + lab_summary["total_paid_to_other_labs"]
    total_paid_other = lab_summary["total_paid_to_other_labs"]

    trend_map = {}
    for item in lab_summary["trend"]:
        trend_map[item["date"]] = {"date": item["date"], "income": item["income"], "expenses": item["expenses"]}
    for item in exp_summary["trend"]:
        if item["date"] in trend_map:
            trend_map[item["date"]]["expenses"] += item["expenses"]
        else:
            trend_map[item["date"]] = {"date": item["date"], "income": 0, "expenses": item["expenses"]}
    combined_trend = sorted(trend_map.values(), key=lambda x: x["date"])

    combined_categories = {}
    for item in lab_summary["category_breakdown"]:
        combined_categories[item["category"]] = {"category": item["category"], "amount": item["amount"]}
    for item in exp_summary["category_breakdown"]:
        if item["category"] in combined_categories:
            combined_categories[item["category"]]["amount"] += item["amount"]
        else:
            combined_categories[item["category"]] = {"category": item["category"], "amount": item["amount"]}

    return {
        "department": "Caredx", "total_income": total_income,
        "total_expenses": total_expenses, "total_paid_to_other_labs": total_paid_other,
        "profit": total_income - total_expenses,
        "entry_count": lab_summary["entry_count"] + exp_summary["entry_count"],
        "trend": combined_trend, "category_breakdown": list(combined_categories.values()),
    }


@superadmin_bp.route("/departments/<string:dept>/entries", methods=["GET"])
@role_required("SuperAdmin")
def dept_entries(dept):
    if dept not in VALID_DEPARTMENTS:
        return jsonify({"message": "Unknown department."}), 404

    if dept == "Caredx":
        return jsonify(_get_caredx_entries_and_summary(for_summary=False)), 200
    if dept in LEDGER_MODELS:
        return _get_ledger_dept_entries(dept)

    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    search = (request.args.get("search") or "").strip()
    category = (request.args.get("category") or "").strip()
    revenue_type = (request.args.get("revenue_type") or "").strip()
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 30, type=int)
    if page < 1: page = 1
    if per_page < 1: per_page = 1
    if per_page > 1000: per_page = 1000

    q = FinanceEntry.query.filter(_dept_scope_filter(dept))
    if start_date: q = q.filter(FinanceEntry.entry_date >= start_date)
    if end_date: q = q.filter(FinanceEntry.entry_date <= end_date)
    if category: q = q.filter(FinanceEntry.category == category)
    if revenue_type:
        q = q.filter(
            or_(
                FinanceEntry.revenue_type == revenue_type,
                FinanceEntry.category.in_(POSTED_CATS),
            )
        )
    if search:
        like = f"%{search}%"
        q = q.filter(or_(*_finance_search_clauses(like)))

    total = q.count()
    total_pages = (total + per_page - 1) // per_page if total > 0 else 0
    entries = q.order_by(
        FinanceEntry.entry_date.desc(), FinanceEntry.id.desc()
    ).offset((page - 1) * per_page).limit(per_page).all()

    return jsonify({
        "entries": [_entry_dict(e) for e in entries],
        "pagination": {"page": page, "per_page": per_page, "total": total, "pages": total_pages},
    }), 200


@superadmin_bp.route("/departments/<string:dept>/summary", methods=["GET"])
@role_required("SuperAdmin")
def dept_summary(dept):
    if dept not in VALID_DEPARTMENTS:
        return jsonify({"message": "Unknown department."}), 404

    if dept == "Caredx":
        return jsonify(_get_caredx_entries_and_summary(for_summary=True)), 200
    if dept in LEDGER_MODELS:
        return _get_ledger_dept_summary(dept)

    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    category = (request.args.get("category") or "").strip()
    revenue_type = (request.args.get("revenue_type") or "").strip()

    q = FinanceEntry.query.filter(_dept_scope_filter(dept))
    if start_date: q = q.filter(FinanceEntry.entry_date >= start_date)
    if end_date: q = q.filter(FinanceEntry.entry_date <= end_date)
    if category: q = q.filter(FinanceEntry.category == category)
    if revenue_type:
        q = q.filter(
            or_(
                FinanceEntry.revenue_type == revenue_type,
                FinanceEntry.category.in_(POSTED_CATS),
            )
        )
    search = (request.args.get("search") or "").strip()
    if search:
        q = q.filter(or_(*_finance_search_clauses(f"%{search}%")))
    entries = q.all()

    items = [{
        "entry_date": e.entry_date, "entry_type": e.entry_type,
        "category": e.category, "amount": float(e.amount),
    } for e in entries]

    total_corpus = sum(float(e.amount) for e in entries if e.category == CORPUS_CAT)
    payload = _summarize_items(dept, items, extra={"total_corpus_fund": total_corpus})
    return jsonify(payload), 200


@superadmin_bp.route("/departments/<string:dept>/export", methods=["GET"])
@role_required("SuperAdmin")
def export_dept(dept):
    if dept not in VALID_DEPARTMENTS:
        return jsonify({"message": "Unknown department."}), 404

    start_date = _parse_date(request.args.get("start_date"))
    end_date = _parse_date(request.args.get("end_date"))
    category = (request.args.get("category") or "").strip()
    revenue_type = (request.args.get("revenue_type") or "").strip()

    if dept == "Caredx":
        data = _get_caredx_entries_and_summary(for_summary=False)
        wb = build_lab_entries_workbook(data["lab_entries"], data["expenses"])
    else:
        q = FinanceEntry.query.filter(_dept_scope_filter(dept))
        if start_date: q = q.filter(FinanceEntry.entry_date >= start_date)
        if end_date: q = q.filter(FinanceEntry.entry_date <= end_date)
        if category: q = q.filter(FinanceEntry.category == category)
        if revenue_type:
            q = q.filter(
                or_(
                    FinanceEntry.revenue_type == revenue_type,
                    FinanceEntry.category.in_(POSTED_CATS),
                )
            )
        search = (request.args.get("search") or "").strip()
        if search:
            q = q.filter(or_(*_finance_search_clauses(f"%{search}%")))
        entries = q.order_by(FinanceEntry.entry_date.desc()).all()
        wb = build_finance_entries_workbook([e.to_dict() for e in entries])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return send_file(
        buf,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name=f"{dept}_entries_{start_date or 'all'}_to_{end_date or 'all'}.xlsx",
    )


# ==========================================
# Edit any entry — SuperAdmin (CEO)
# ==========================================
LOCKED_COLUMNS = {"id", "department", "created_at", "updated_at", "created_by", "updated_by"}
PAYMENT_TYPES = ["UPI", "Cash", "Card", "Cheque", "NEFT", "Bank"]
REQUIRED_FIELDS = {"entry_date", "expense_date", "entry_type", "amount", "total_amount", "total_amount_paid"}
LONG_TEXT_FIELDS = {"remarks", "expense_details", "purpose", "address", "description"}
FIELD_ORDER = [
    "entry_date", "expense_date", "entry_type", "category", "revenue_type", "exec_department",
    "client_name", "customer_name", "patient_name", "patient_place", "test_name",
    "salary_amount", "allowance_amount", "amount", "total_amount", "total_amount_paid",
    "paid", "balance", "paid_to_other_labs", "payment_type", "apartment_id",
    "manual_apartment_name", "employee_name", "generated_by",
    "referral_by", "referral_amount", "referral_payment_type",
]
FIELD_LABELS = {
    "apartment_id": "Account Name",
    "manual_apartment_name": "Account Name (manual)",
    "employee_name": "Account Manager",
    "exec_department": "Exec Department",
    "gst_number": "GST Number",
    "referral_by": "Ref Name",
    "referral_amount": "Ref Fees Paid",
    "referral_payment_type": "Ref Fees Type",
}


def _edit_model(source):
    if source == "finance":
        return FinanceEntry
    if source == "lab":
        return CaredxLabEntry
    if source == "expense":
        return CaredxExpense
    if source == "ledger":
        return LEDGER_MODELS.get(request.args.get("department"))
    return None


def _flat_list(value):
    if isinstance(value, dict):
        return [item for group in value.values() for item in _flat_list(group)]
    return list(value or [])


def _field_options(name, source, row):
    """Dropdown choices for a column, or None for a free input."""
    if source == "finance":
        dept = row.department
    elif source == "ledger":
        dept = request.args.get("department")
    else:
        dept = "Caredx"
    config = DEPARTMENT_CONFIG.get(dept, {})

    if name in ("payment_type", "referral_payment_type"):
        choices = PAYMENT_TYPES
    elif name == "entry_type":
        choices = _flat_list(ENTRY_TYPES)
    elif name == "category":
        choices = _flat_list(config.get("categories"))
        if source == "finance" and dept in LEDGER_MODELS:
            choices = [c for c in choices if c != SALARY_CAT]
    elif name == "revenue_type":
        choices = _flat_list(config.get("revenue_types"))
    elif name == "exec_department":
        return [{"value": d, "label": dept_label(d)} for d in VALID_DEPARTMENTS]
    elif name == "apartment_id":
        rows = OrganizationAssignment.query.all()
        options = [
            {"value": a.id, "label": " — ".join(filter(None, [
                a.organization.organization_name,
                getattr(a.organization, "city", None),
                getattr(a, "primaria_account_manager", None),
            ]))}
            for a in rows if a.organization
        ]
        return sorted(options, key=lambda o: (o["label"] or "").lower())
    else:
        return None

    if not choices:
        return None
    current = getattr(row, name, None)
    if current and current not in choices:
        choices = choices + [current]
    return [{"value": c, "label": c} for c in choices]


def _field_type(name, column_type):
    if isinstance(column_type, sqltypes.Boolean):
        return "boolean"
    if isinstance(column_type, (sqltypes.Integer, sqltypes.Numeric)):
        return "number"
    if isinstance(column_type, sqltypes.Date):
        return "date"
    if isinstance(column_type, sqltypes.Text) or name in LONG_TEXT_FIELDS:
        return "textarea"
    return "text"


def _json_value(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return value


def _editable_columns(model):
    result = {}
    for column in model.__table__.columns:
        name = column.key
        if name in LOCKED_COLUMNS or column.primary_key:
            continue
        if column.foreign_keys and name != "apartment_id":
            continue
        if isinstance(column.type, (sqltypes.JSON, sqltypes.DateTime)):
            continue
        result[name] = column
    return result


def _extra_data(row):
    value = getattr(row, "extra_data", None)
    return value if isinstance(value, dict) else {}


def _describe_fields(source, row):
    columns = _editable_columns(type(row))
    extra = _extra_data(row)
    fields = []

    for name, column in columns.items():
        value = getattr(row, name)
        if value is None and name in extra:
            value = extra[name]
        options = _field_options(name, source, row)
        fields.append({
            "name": name,
            "label": FIELD_LABELS.get(name, name.replace("_", " ").title()),
            "type": "select" if options is not None else _field_type(name, column.type),
            "options": options,
            "required": name in REQUIRED_FIELDS or (
                not column.nullable and column.default is None
                and isinstance(column.type, (sqltypes.Date, sqltypes.Numeric, sqltypes.Integer))
            ),
            "value": _json_value(value),
        })

    if "extra_data" in type(row).__table__.columns.keys():
        keys = [k for k, v in extra.items() if not isinstance(v, (dict, list))]
        if source == "finance" and row.department in ("Everglades", "PCM"):
            keys += ["referral_by", "referral_amount", "referral_payment_type"]
        for key in dict.fromkeys(keys):
            if key in columns or key in LOCKED_COLUMNS or key.endswith("_id"):
                continue
            options = _field_options(key, source, row) if key == "referral_payment_type" else None
            kind = "number" if key.endswith("amount") else "text"
            fields.append({
                "name": f"extra_data.{key}",
                "label": FIELD_LABELS.get(key, key.replace("_", " ").title()),
                "type": "select" if options is not None else kind,
                "options": options,
                "required": False,
                "value": extra.get(key, getattr(row, key, None)),
            })

    def position(field):
        key = field["name"].split(".")[-1]
        return FIELD_ORDER.index(key) if key in FIELD_ORDER else len(FIELD_ORDER)

    return _match_table_columns(source, row, sorted(fields, key=position))


def _coerce(field, raw, column):
    """Convert a submitted value to the column's Python type. Raises ValueError."""
    label = field["label"]
    text = "" if raw is None else str(raw).strip()

    if field["type"] == "boolean":
        return bool(raw)
    if not text:
        if field["required"]:
            raise ValueError(f"{label} is required.")
        if column is not None and not column.nullable:
            if isinstance(column.type, (sqltypes.String, sqltypes.Text)):
                return ""
            raise ValueError(f"{label} cannot be empty.")
        return None
    if field["options"] is not None:
        for option in field["options"]:
            if str(option["value"]) == text:
                return option["value"]
        raise ValueError(f"{label}: '{text}' is not an allowed choice.")

    column_type = column.type if column is not None else None
    if field["type"] == "number":
        try:
            number = Decimal(text)
        except InvalidOperation:
            raise ValueError(f"{label} must be a number.")
        if not number.is_finite() or number < 0:
            raise ValueError(f"{label} must be zero or more.")
        if column_type is None:
            return float(number)
        if isinstance(column_type, sqltypes.Integer):
            if number != number.to_integral_value():
                raise ValueError(f"{label} must be a whole number.")
            return int(number)
        return float(number) if isinstance(column_type, sqltypes.Float) else number
    if field["type"] == "date":
        parsed = _parse_date(text)
        if not parsed:
            raise ValueError(f"{label} is not a valid date.")
        return parsed

    limit = getattr(column_type, "length", None)
    if limit and len(text) > limit:
        raise ValueError(f"{label} is limited to {limit} characters.")
    return text


def _money(value):
    return Decimal(str(value or 0))


def _set_number(row, name, value):
    column = type(row).__table__.columns[name]
    setattr(row, name, float(value) if isinstance(column.type, sqltypes.Float) else value)


def _sync_totals(source, row, changed):
    """Keep stored totals consistent. Returns an error message or None."""
    names = type(row).__table__.columns.keys()

    if source == "ledger" and "balance" in names and {"total_amount", "paid"} & changed:
        _set_number(row, "balance", _money(row.total_amount) - _money(row.paid))

    if source == "finance" and row.category == SALARY_CAT and "salary_amount" in names:
        breakdown = _money(row.salary_amount) + _money(row.allowance_amount)
        if breakdown:
            if {"salary_amount", "allowance_amount"} & changed:
                _set_number(row, "amount", breakdown)
            elif "amount" in changed and _money(row.amount) != breakdown:
                return "For salary entries, change Salary or Allowance. Amount is their total."
    return None


@superadmin_bp.route("/entries/<string:source>/<int:entry_id>", methods=["GET"])
@role_required("SuperAdmin")
def get_entry_for_edit(source, entry_id):
    model = _edit_model(source)
    row = model.query.get(entry_id) if model else None
    if not row:
        return jsonify({"message": "Entry not found."}), 404

    note = None
    if source == "finance" and row.department == "Corporate" and row.exec_department not in (None, "", "Corporate"):
        note = (
            f"Posted by Corporate for {dept_label(row.exec_department)}. "
            "Changes show in both places."
        )
    return jsonify({"fields": _describe_fields(source, row), "note": note}), 200


@superadmin_bp.route("/entries/<string:source>/<int:entry_id>", methods=["PUT"])
@role_required("SuperAdmin")
def update_entry(source, entry_id):
    model = _edit_model(source)
    row = model.query.get(entry_id) if model else None
    if not row:
        return jsonify({"message": "Entry not found."}), 404

    changes = (request.get_json(silent=True) or {}).get("changes")
    if not isinstance(changes, dict) or not changes:
        return jsonify({"message": "No changes supplied."}), 400

    fields = {f["name"]: f for f in _describe_fields(source, row)}
    columns = _editable_columns(model)
    parsed, errors = {}, []
    for name, raw in changes.items():
        if name not in fields:
            errors.append(f"{name} cannot be edited.")
            continue
        try:
            parsed[name] = _coerce(fields[name], raw, columns.get(name))
        except ValueError as exc:
            errors.append(str(exc))
    if errors:
        return jsonify({"message": "Validation failed.", "errors": errors}), 400

    before = {name: fields[name]["value"] for name in parsed}
    extra = dict(_extra_data(row))
    for name, value in parsed.items():
        if name.startswith("extra_data."):
            extra[name.split(".", 1)[1]] = value
        else:
            setattr(row, name, value)
            if name in extra:
                extra[name] = _json_value(value)

    if parsed.get("apartment_id") and "manual_apartment_name" in columns and "manual_apartment_name" not in parsed:
        row.manual_apartment_name = None
    if extra != _extra_data(row):
        row.extra_data = extra

    problem = _sync_totals(source, row, set(parsed))
    if problem:
        db.session.rollback()
        return jsonify({"message": problem, "errors": [problem]}), 400

    db.session.commit()
    current_app.logger.info(
        "Entry edited by user %s: %s #%s before=%s after=%s",
        get_jwt_identity(), source, entry_id, before,
        {name: _json_value(value) for name, value in parsed.items()},
    )
    return jsonify({"message": "Entry updated."}), 200


# ==========================================
# Apartments module — SuperAdmin view
# ==========================================
@superadmin_bp.route("/apartments", methods=["GET"])
@role_required("SuperAdmin")
def list_apartments():
    department = (request.args.get("department") or "").strip()

    query = OrganizationAssignment.query
    if department:
        query = query.filter(
            or_(
                OrganizationAssignment.department_type.ilike(department),
                OrganizationAssignment.department.ilike(department)
            )
        )

    assignments = query.order_by(OrganizationAssignment.created_at.desc()).all()

    total_patients = 0
    total_amount = 0.0
    departments_set = set()
    apartments_payload = []

    for assignment in assignments:
        org = assignment.organization
        if not org:
            continue
        patients = []

        lab_entries = (
            CaredxLabEntry.query
            .filter(CaredxLabEntry.apartment_id == assignment.id)
            .all()
        )
        for le in lab_entries:
            patients.append({
                "id": f"lab-{le.id}",
                "name": le.patient_name or "—",
                "department": assignment.department_type or "—",
                "employee_name": le.employee_name,
                "amount": float(le.total_amount_paid or 0),
                "registration_date": le.entry_date.isoformat() if le.entry_date else None,
                "status": "Registered",
            })

        fin_entries = (
            FinanceEntry.query
            .filter(FinanceEntry.apartment_id == assignment.id)
            .all()
        )
        for fe in fin_entries:
            patients.append({
                "id": f"fin-{fe.id}",
                "name": fe.patient_name or fe.client_name or "—",
                "department": assignment.department_type or "—",
                "employee_name": fe.employee_name or fe.generated_by or "—",
                "amount": float(fe.amount or 0),
                "registration_date": fe.entry_date.isoformat() if fe.entry_date else None,
                "status": "Registered",
            })

        patients.sort(key=lambda x: x["registration_date"] or "", reverse=True)

        patient_count = len(patients)
        patient_amount = sum(p["amount"] for p in patients)
        total_patients += patient_count
        total_amount += patient_amount

        dept_value = assignment.department_type or "Unassigned"
        departments_set.add(dept_value)

        apartments_payload.append({
            "id": assignment.id,
            "organization_name": org.organization_name or "—",
            "organization_type": org.organization_type or "—",
            "address": org.address or "—",
            "city": org.city or "—",
            "state": org.state or "—",
            "phone_number": org.phone_number or "—",
            "primaria_account_manager": assignment.primaria_account_manager or "—",
            "transaction_owner": assignment.transaction_owner or "—",
            "department_type": dept_value,
            "patient_count": patient_count,
            "patient_amount": patient_amount,
            "patients": patients,
        })

    return jsonify({
        "apartments": apartments_payload,
        "summary": {
            "total_apartments": len(apartments_payload),
            "total_patients": total_patients,
            "total_amount": total_amount,
            "departments_covered": len(departments_set),
        },
    }), 200