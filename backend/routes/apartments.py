# backend/routes/apartments.py
import hashlib
from datetime import datetime
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import get_jwt_identity, jwt_required
from sqlalchemy import or_, func
from sqlalchemy.exc import IntegrityError
from models import db, Organization, OrganizationAssignment, User, FinanceEntry, CaredxLabEntry, CaredxExpense

apartments_bp = Blueprint("apartments", __name__, url_prefix="/api/apartments")

REQUIRED_MASTER = ("organization_type", "organization_name", "address", "city", "state", "phone_number")
# transaction_owner stays required (this is the "Primaria Account Manager" field in the UI)
# primaria_account_manager is now OPTIONAL (this is the "Transaction Owner" field in the UI)
REQUIRED_ASSIGNMENT = ("department_type", "transaction_owner")


def _validate(data, fields):
    errors = []
    for f in fields:
        if not (data.get(f) or "").strip():
            errors.append(f"{f.replace('_', ' ').title()} is required.")
    return errors


def _same_text(column, value):
    """Case-insensitive exact match (no % or _ wildcards, unlike ilike)."""
    return func.lower(func.trim(column)) == value.strip().lower()


def _database_rejected(exc):
    db.session.rollback()
    current_app.logger.exception("Organization save rejected by the database")
    reason = str(exc.orig)
    return jsonify({"message": f"The database rejected this record: {reason}"}), 409


def _get_user_department(user_id):
    user = User.query.get(user_id)
    return user.department if user else None


def _safe_serialize(assignment):
    """Safely extract data from both OrganizationAssignment and Organization."""
    org = assignment.organization
    return {
        "id": assignment.id,
        "organization_id": assignment.organization_id,
        "organization_name": org.organization_name if org else "—",
        "organization_type": org.organization_type if org else "—",
        "address": org.address if org else "—",
        "city": org.city if org else "—",
        "state": org.state if org else "—",
        "phone_number": org.phone_number if org else "—",
        "department": assignment.department,
        "department_type": assignment.department_type or "—",
        "primaria_account_manager": assignment.primaria_account_manager or "—",
        "transaction_owner": assignment.transaction_owner or "—",
        "created_at": assignment.created_at.isoformat() if assignment.created_at else None,
    }


@apartments_bp.route("", methods=["GET"])
@jwt_required()
def list_apartments():
    dept = request.args.get("department")
    query = OrganizationAssignment.query
    if dept:
        query = query.filter(OrganizationAssignment.department.ilike(dept))
    rows = query.order_by(OrganizationAssignment.created_at.desc()).all()
    return jsonify({"apartments": [_safe_serialize(a) for a in rows]}), 200


@apartments_bp.route("/suggestions", methods=["GET"])
@jwt_required()
def suggest_organizations():
    query = request.args.get("q", "").strip()
    if not query or len(query) < 2:
        return jsonify({"suggestions": []}), 200

    results = Organization.query.filter(Organization.organization_name.ilike(f"%{query}%")).limit(5).all()
    suggestions = []
    for org in results:
        last_assignment = (
            OrganizationAssignment.query
            .filter_by(organization_id=org.id)
            .order_by(OrganizationAssignment.created_at.desc())
            .first()
        )
        suggestions.append({
            "id": org.id,
            "organization_name": org.organization_name,
            "address": org.address,
            "city": org.city,
            "state": org.state,
            "phone_number": org.phone_number,
            "organization_type": org.organization_type,
            "department_type": getattr(last_assignment, "department_type", "") if last_assignment else "",
            "transaction_owner": getattr(last_assignment, "transaction_owner", "") if last_assignment else "",
        })
    return jsonify({"suggestions": suggestions}), 200


@apartments_bp.route("", methods=["POST"])
@jwt_required()
def create_apartment():
    user_id = int(get_jwt_identity())
    data = request.get_json(silent=True) or {}

    errors = _validate(data, REQUIRED_MASTER + REQUIRED_ASSIGNMENT)
    if errors:
        return jsonify({"message": "Validation failed.", "errors": errors}), 400

    user_dept = _get_user_department(user_id)

    # Reuse an organization only if it is the same place: name, address and city.
    org = Organization.query.filter(
        _same_text(Organization.organization_name, data["organization_name"]),
        _same_text(Organization.address, data["address"]),
        _same_text(Organization.city, data["city"]),
    ).first()
    if not org:
        org = Organization(
            organization_type=data["organization_type"].strip(),
            organization_name=data["organization_name"].strip(),
            address=data["address"].strip(),
            city=data["city"].strip(),
            state=data["state"].strip(),
            phone_number=data["phone_number"].strip(),
        )
        db.session.add(org)
        try:
            db.session.flush()
        except IntegrityError as exc:
            return _database_rejected(exc)

    assignment = OrganizationAssignment(
        organization_id=org.id,
        department=user_dept,
        department_type=data["department_type"].strip(),
        transaction_owner=data["transaction_owner"].strip(),
        # Transaction Owner (UI) → primaria_account_manager is now OPTIONAL
        primaria_account_manager=(data.get("primaria_account_manager") or "").strip() or None,
        user_id=user_id,
    )
    db.session.add(assignment)
    try:
        db.session.commit()
    except IntegrityError as exc:
        return _database_rejected(exc)

    return jsonify({
        "message": "Organization assignment saved!",
        "apartment": _safe_serialize(assignment),
    }), 201


@apartments_bp.route("/<int:apt_id>", methods=["PUT"])
@jwt_required()
def update_apartment(apt_id):
    user_id = int(get_jwt_identity())
    assignment = OrganizationAssignment.query.get(apt_id)

    if not assignment:
        return jsonify({"message": "Assignment not found."}), 404
    if assignment.department != _get_user_department(user_id):
        return jsonify({"message": "Permission denied."}), 403

    data = request.get_json(silent=True) or {}
    errors = _validate(data, REQUIRED_ASSIGNMENT)
    if errors:
        return jsonify({"message": "Validation failed.", "errors": errors}), 400

    assignment.department_type = data["department_type"].strip()
    assignment.transaction_owner = data["transaction_owner"].strip()

    # Transaction Owner (UI) → primaria_account_manager is OPTIONAL.
    # Only update if the client sent the key; "" or null clears it.
    if "primaria_account_manager" in data:
        assignment.primaria_account_manager = (
            (data.get("primaria_account_manager") or "").strip() or None
        )

    org = assignment.organization
    if org:
        if "address" in data:
            org.address = (data.get("address") or "").strip()
        if "city" in data:
            org.city = (data.get("city") or "").strip()
        if "state" in data:
            org.state = (data.get("state") or "").strip()
        if "phone_number" in data:
            org.phone_number = (data.get("phone_number") or "").strip()

    db.session.commit()
    return jsonify({
        "message": "Assignment updated.",
        "apartment": _safe_serialize(assignment),
    }), 200


@apartments_bp.route("/<int:apt_id>", methods=["DELETE"])
@jwt_required()
def delete_apartment(apt_id):
    user_id = int(get_jwt_identity())
    assignment = OrganizationAssignment.query.get(apt_id)

    if not assignment:
        return jsonify({"message": "Assignment not found."}), 404
    if assignment.department != _get_user_department(user_id):
        return jsonify({"message": "Permission denied."}), 403

    FinanceEntry.query.filter_by(apartment_id=apt_id).update(
        {"apartment_id": None}, synchronize_session=False
    )
    CaredxLabEntry.query.filter_by(apartment_id=apt_id).update(
        {"apartment_id": None}, synchronize_session=False
    )
    CaredxExpense.query.filter_by(apartment_id=apt_id).update(
        {"apartment_id": None}, synchronize_session=False
    )

    db.session.delete(assignment)
    db.session.commit()
    return jsonify({"message": "Assignment deleted."}), 200