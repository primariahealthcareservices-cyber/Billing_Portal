"""Put this file in the frontend folder and run:  python apply_caredx_manager.py"""
import re
import shutil
from pathlib import Path

folder = Path(__file__).resolve().parent / "src" / "components"
lab = folder / "CaredxLabEntryForm.jsx"
expense = folder / "CaredxExpenseForm.jsx"

API_IMPORT = 'import api from "../api/axios.js";'
NEW_IMPORT = API_IMPORT + '\nimport { ACCOUNT_MANAGERS } from "../constants/accountManagers.js";'


def flex(text):
    """Match text even if spacing or line breaks differ."""
    return r"\s*".join(map(re.escape, text.split()))


def change(code, label, pattern, make):
    code, count = re.subn(pattern, make, code, flags=re.S)
    if count != 1:
        raise SystemExit(f"Step '{label}' matched {count} times. Nothing changed.")
    return code


def manager_field(value):
    """Account Manager dropdown that also keeps a saved name not in the list."""
    return f"""<div className="form-group">
            <label className="form-label">
              Account Manager <span style={{{{ color: "red" }}}}>*</span>
            </label>
            <select name="employee_name" value={{{value}}}
                    onChange={{handleChange}} className="form-control" required>
              <option value="">Select account manager</option>
              {{({value} && !ACCOUNT_MANAGERS.includes({value})
                ? [...ACCOUNT_MANAGERS, {value}]
                : ACCOUNT_MANAGERS
              ).map((name) => (
                <option key={{name}} value={{name}}>{{name}}</option>
              ))}}
            </select>
          </div>"""


def update_lab(code):
    code = change(code, "lab list", r"(//[^\n]*\n)?const ACCOUNT_MANAGERS = \[.*?\];", lambda m: "")
    code = change(code, "lab import", re.escape(API_IMPORT), lambda m: NEW_IMPORT)
    code = change(code, "lab edit value",
                  flex('employee_name: ACCOUNT_MANAGERS.includes(editingEntry.employee_name) '
                       '? editingEntry.employee_name : "",'),
                  lambda m: 'employee_name: editingEntry.employee_name || "",')
    code = change(code, "lab old field",
                  r'<div className="form-group">\s*<label className="form-label">\s*'
                  r'Account Manager <span.*?</select>\s*</div>',
                  lambda m: "")
    code = change(code, "lab auto fill",
                  flex('onChange={(e) => { setApartmentId(e.target.value); setManualName(""); }}'),
                  lambda m: """onChange={(e) => {
                setApartmentId(e.target.value);
                setManualName("");
                // transaction_owner holds the Account Manager. "Others" resets it.
                const picked = apartments.find((a) => String(a.id) === e.target.value);
                setForm((prev) => ({ ...prev, employee_name: picked?.transaction_owner || "" }));
              }}""")
    return change(code, "lab new field", r"\{/\*[^\n]*?patient \+ test",
                  lambda m: manager_field("form.employee_name") + "\n\n          " + m.group(0))


def update_expense(code):
    code = change(code, "expense import", re.escape(API_IMPORT), lambda m: NEW_IMPORT)
    code = change(code, "expense auto fill",
                  flex('if (name === "apartment_id" && value !== "Others") '
                       '{ next.manual_apartment_name = ""; }'),
                  lambda m: m.group(0) + """
      if (name === "apartment_id") {
        const picked = apartments.find((a) => String(a.id) === value);
        next.employee_name = picked?.transaction_owner || "";
      }""")
    return change(code, "expense manager field",
                  r'<div className="form-group">\s*<label className="form-label">\s*'
                  r'Employee Name <span.*?/>\s*</div>',
                  lambda m: manager_field("form.employee_name"))


# Work out both files first, so nothing is saved if any step fails.
results = []
for path, update in ((lab, update_lab), (expense, update_expense)):
    if not path.exists():
        raise SystemExit(f"Not found: {path}")
    code = path.read_text(encoding="utf-8")
    if "constants/accountManagers" in code:
        print(f"Already updated: {path.name}")
        continue
    results.append((path, update(code)))

for path, code in results:
    shutil.copy(path, path.with_name(path.name + ".bak"))
    path.write_text(code, encoding="utf-8")
    print(f"Updated: {path.name}")

print("Done. Refresh the browser.")