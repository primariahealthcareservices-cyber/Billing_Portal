// frontend/src/components/CaredxExpenseForm.jsx
import React, { useState, useEffect } from "react";
import { X } from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios.js";
import { ACCOUNT_MANAGERS } from "../constants/accountManagers.js";

// Local date, not toISOString(), which gives yesterday before 5:30 AM in India
const today = () => {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
};

const emptyForm = () => ({
  expense_date: today(),
  category: "",
  amount: "",
  remarks: "",
  employee_name: "",
  purpose: "",
  vehicle_type: "",
  apartment_id: "",
  manual_apartment_name: "",
});

const CATEGORIES = [
  "Referrals Expenses",
  "Salaries Expenses",
  "Products Expenses",
  "General Expenses",
  "Camp Expenses",
  "Marketing Expenses",
  "Travel Expenses",
  "Corpus Fund",
  "Revenue Deposits",
];

export default function CaredxExpenseForm({ open, onClose, onSaved, editingExpense }) {
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);

  // Organization state
  const [apartments, setApartments] = useState([]);
  const [apartmentsLoading, setApartmentsLoading] = useState(false);

  useEffect(() => {
    if (!open) return;

    // Fetch apartments/organizations
    setApartmentsLoading(true);
    api.get("/apartments")
      .then((res) => setApartments(res.data.apartments || []))
      .catch(() => toast.error("Failed to load organizations."))
      .finally(() => setApartmentsLoading(false));

    // Populate form
    if (editingExpense) {
      setForm({
        expense_date: editingExpense.expense_date,
        category: editingExpense.category || "",
        amount: editingExpense.amount ?? "",
        remarks: editingExpense.remarks || "",
        employee_name: editingExpense.employee_name || "",
        purpose: editingExpense.purpose || "",
        vehicle_type: editingExpense.vehicle_type || "",
        apartment_id: editingExpense.apartment_id
          ? String(editingExpense.apartment_id)
          : editingExpense.manual_apartment_name
          ? "Others"
          : "",
        manual_apartment_name: editingExpense.manual_apartment_name || "",
      });
    } else {
      setForm(emptyForm());
    }
  }, [editingExpense, open]);

  if (!open) return null;

  const isSalaryCategory = form.category === "Salaries Expenses";
  const isCorpusFund = form.category === "Corpus Fund";
  const isBlockedCategory = isSalaryCategory || isCorpusFund;

  // Keep an older category (e.g. Miscellaneous) selectable while editing
  const categoryChoices =
    editingExpense?.category && !CATEGORIES.includes(editingExpense.category)
      ? [...CATEGORIES, editingExpense.category]
      : CATEGORIES;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === "apartment_id" && value !== "Others") {
        next.manual_apartment_name = "";
      }
      if (name === "apartment_id") {
        const picked = apartments.find((a) => String(a.id) === value);
        next.employee_name = picked?.transaction_owner || "";
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isBlockedCategory) {
      toast.error(
        isCorpusFund
          ? "Corpus Fund must be entered by Corporate Management only."
          : "Salaries must be entered by Corporate Management only."
      );
      return;
    }

    if (!form.category.trim()) {
      toast.error("Please select an expense category.");
      return;
    }

    if (!form.amount || Number(form.amount) <= 0) {
      toast.error("Please enter a valid amount.");
      return;
    }

    if (!form.remarks.trim()) {
      toast.error("Remarks are required.");
      return;
    }

    // Validate Organization
    if (!form.apartment_id) {
      toast.error("Please select an organization.");
      return;
    }
    if (form.apartment_id === "Others" && !form.manual_apartment_name.trim()) {
      toast.error("Please enter the organization / location name.");
      return;
    }

    // Format payload for backend
    const payload = {
      ...form,
      apartment_id: form.apartment_id === "Others" ? null : Number(form.apartment_id),
      manual_apartment_name:
        form.apartment_id === "Others" ? form.manual_apartment_name.trim() : null,
    };

    setSaving(true);
    try {
      if (editingExpense) {
        await api.put(`/caredx/expenses/${editingExpense.id}`, payload);
        toast.success("Expense updated.");
      } else {
        await api.post("/caredx/expenses", payload);
        toast.success("Expense added.");
      }

      // ✅ FIX: await the parent's refetch BEFORE closing the modal.
      // Previously this was a bare `onSaved(); onClose();` — the refetch
      // raced the write and read stale data, so the dashboard never
      // showed the update.
      await onSaved();
      onClose();
    } catch (err) {
      const msg =
        err.response?.data?.errors?.join(" ") ||
        err.response?.data?.message ||
        "Something went wrong.";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <h2>{editingExpense ? "Edit Expense" : "New Expense"}</h2>
          <button onClick={onClose} className="modal-close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          {/* Date & Amount */}
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                Date <span style={{ color: "red" }}>*</span>
              </label>
              <input
                type="date"
                name="expense_date"
                value={form.expense_date}
                onChange={handleChange}
                className="form-control"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">
                Amount (₹) <span style={{ color: "red" }}>*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                name="amount"
                value={form.amount}
                onChange={handleChange}
                placeholder="0.00"
                className="form-control"
                required
              />
            </div>
          </div>

          {/* Category */}
          <div className="form-group">
            <label className="form-label">
              Expenses Category <span style={{ color: "red" }}>*</span>
            </label>
            <select
              name="category"
              value={form.category}
              onChange={handleChange}
              className="form-control"
              required
            >
              <option value="">Select a category</option>
              {categoryChoices.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Organization Dropdown */}
          {!isBlockedCategory && (
            <div className="form-group">
              <label className="form-label">
                Select Organization name <span style={{ color: "red" }}>*</span>
              </label>
              <select
                name="apartment_id"
                value={form.apartment_id}
                onChange={handleChange}
                className="form-control"
                required
                disabled={apartmentsLoading}
              >
                <option value="">Select a saved organization</option>
                {apartments.map((apt) => (
                  <option key={apt.id} value={String(apt.id)}>
                    {apt.organization_name} — {apt.city}
                  </option>
                ))}
                <option value="Others">Others</option>
              </select>
              {form.apartment_id === "Others" && (
                <input
                  type="text"
                  name="manual_apartment_name"
                  value={form.manual_apartment_name}
                  onChange={handleChange}
                  placeholder="Organization / Location Name"
                  className="form-control"
                  style={{ marginTop: 8 }}
                  required
                />
              )}
            </div>
          )}

          {/* Blocked Category Message */}
          {isBlockedCategory && (
            <div
              className="alert alert-info"
              style={{
                background: "#f0f0ff",
                padding: "12px",
                borderRadius: "8px",
                marginBottom: "12px",
              }}
            >
              <strong>
                {isCorpusFund
                  ? "⚠️ Corpus Fund must be entered by Corporate Management only."
                  : "⚠️ Salaries must be entered by Corporate Management only."}
              </strong>
              <p style={{ marginTop: "4px", fontSize: "0.9rem" }}>
                {isCorpusFund
                  ? "Please use the Corporate Management dashboard to add corpus fund records."
                  : "Please use the Corporate Management dashboard to add salary records for CareDx employees."}
              </p>
            </div>
          )}

          {/* Editable fields */}
          {!isBlockedCategory && (
            <>
              <div className="form-group">
                <label className="form-label">
                  Account Manager <span style={{ color: "red" }}>*</span>
                </label>
                <select
                  name="employee_name"
                  value={form.employee_name}
                  onChange={handleChange}
                  className="form-control"
                  required
                >
                  <option value="">Select account manager</option>
                  {(form.employee_name && !ACCOUNT_MANAGERS.includes(form.employee_name)
                    ? [...ACCOUNT_MANAGERS, form.employee_name]
                    : ACCOUNT_MANAGERS
                  ).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">
                  Purpose <span style={{ color: "red" }}>*</span>
                </label>
                <input
                  name="purpose"
                  value={form.purpose}
                  onChange={handleChange}
                  placeholder="Brief purpose of this expense"
                  className="form-control"
                  required
                />
              </div>

              {form.category === "Travel Expenses" && (
                <div className="form-group">
                  <label className="form-label">
                    Transport / Travel Type <span style={{ color: "red" }}>*</span>
                  </label>
                  <input
                    name="vehicle_type"
                    value={form.vehicle_type}
                    onChange={handleChange}
                    placeholder="e.g. Car, Bike, Cab, Bus"
                    className="form-control"
                    required
                  />
                </div>
              )}

              <div className="form-group">
                <label className="form-label">
                  Remarks <span style={{ color: "red" }}>*</span>
                </label>
                <textarea
                  name="remarks"
                  value={form.remarks}
                  onChange={handleChange}
                  rows={3}
                  placeholder="Detailed remarks (required)"
                  className="form-control"
                  required
                />
              </div>
            </>
          )}

          <div className="modal-footer">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary"
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || isBlockedCategory}
              className="btn btn-primary"
            >
              {saving ? "Saving..." : editingExpense ? "Update Expense" : "Save Expense"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}