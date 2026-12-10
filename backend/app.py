# billingportal/backend/app.py
import sys
import traceback
from flask import Flask, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager

from config import Config
from models import (
    db,
    ensure_schema_columns,
    migrate_all_categories,
    ensure_entry_type_is_varchar,
    ensure_user_role_is_varchar,
)


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)          # ← SQLALCHEMY_BINDS applied here

    app.config["REDIS_CLIENT"] = Config.get_redis()

    db.init_app(app)                        # ← MUST be after from_object()

    # ── Data migrations (inside app context) ────────────────────────
    with app.app_context():
        ensure_schema_columns()
        ensure_entry_type_is_varchar()
        ensure_user_role_is_varchar()
        migrate_all_categories()

    JWTManager(app)

    # ── CORS ────────────────────────────────────────────────────────
    # NOTE: Use wildcard (*) for origins in development to avoid 
    # preflight issues if you switch ports (5173 vs 5174). 
    CORS(app, resources={
        r"/api/*": {
            "origins": "*", 
            "supports_credentials": True,
            "allow_headers": ["Content-Type", "Authorization", "X-Service-Token"],
            "expose_headers": ["Content-Disposition"],
            "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        }
    })

    # ── Blueprints ──────────────────────────────────────────────────
    from routes.auth           import auth_bp
    from routes.it             import it_bp
    from routes.pcm            import pcm_bp
    from routes.medtech        import medtech_bp
    from routes.caredx         import caredx_bp
    from routes.superadmin     import superadmin_bp
    from routes.files          import files_bp
    from routes.corporate      import corporate_bp
    from routes.adminfunctionalunit import adminfunctionalunit_bp
    from routes.researchdevelopment import researchdevelopment_bp
    from routes.itsales        import itsales_bp
    from routes.salesenterprise import salesenterprise_bp
    from routes.dental         import dental_bp
    from routes.everglades     import everglades_bp
    from routes.copperbook     import cb_bp
    from routes.notifications  import notifications_bp
    from routes.todo           import todo_admin_bp
    
    # NEW: Import the apartments blueprint
    from routes.apartments     import apartments_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(it_bp)
    app.register_blueprint(pcm_bp)
    app.register_blueprint(medtech_bp)
    app.register_blueprint(caredx_bp)
    app.register_blueprint(superadmin_bp)
    app.register_blueprint(files_bp)
    app.register_blueprint(corporate_bp)
    app.register_blueprint(adminfunctionalunit_bp)
    app.register_blueprint(researchdevelopment_bp)
    app.register_blueprint(itsales_bp)
    app.register_blueprint(salesenterprise_bp)
    app.register_blueprint(dental_bp)
    app.register_blueprint(everglades_bp)
    app.register_blueprint(cb_bp)
    app.register_blueprint(notifications_bp)
    app.register_blueprint(todo_admin_bp, url_prefix="/api/admin/todo")
    
    # NEW: Register the apartments blueprint
    app.register_blueprint(apartments_bp)

    # ── Ensure billing-side tables exist (default bind only) ────────
    with app.app_context():
        from models import Notification          # noqa: F401
        from models_copperbook import (          # noqa: F401
            CopperBookRequest, CopperBookAssignee, CopperBookAttachment,
        )
        db.create_all()

    # ── Health + global error handler ───────────────────────────────
    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({"status": "ok"}), 200

    @app.errorhandler(Exception)
    def handle_exception(e):
        print("🔴 Unhandled Exception:", file=sys.stderr)
        traceback.print_exc()
        return jsonify({
            "message": "Internal server error",
            "error": str(e) if app.debug else None
        }), 500

    return app


app = create_app()

if __name__ == "__main__":
    app.run(debug=True, port=5001)