# backend/fix_db.py
from app import app, db
from sqlalchemy import text

with app.app_context():
    with db.engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE organization ADD COLUMN department_type VARCHAR(100);"))
            conn.execute(text("ALTER TABLE organization ADD COLUMN primaria_account_manager VARCHAR(100);"))
            conn.execute(text("ALTER TABLE organization ADD COLUMN transaction_owner VARCHAR(100);"))
            conn.commit()
            print("✅ Columns added successfully.")
        except Exception as e:
            print("⚠️ Error (columns might already exist):", e)