// frontend/src/components/CaredxLabEntryForm.jsx
import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios.js";
import { ACCOUNT_MANAGERS } from "../constants/accountManagers.js";

const today = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};



const NUMERIC_FIELDS = [
  "total_amount_paid",
  "cash",
  "online",
  "paid_to_other_labs",
  "salaries_expense",
  "referral_amount",
  "referral_cash",
  "referral_online",
  "sales",
];

const PAYMENT_TYPE_OPTIONS = [
  { value: "", label: "—" },
  { value: "Cash", label: "Cash" },
  { value: "UPI", label: "UPI (Online)" },
  { value: "Cash + UPI", label: "Cash + UPI" },
  { value: "Card", label: "Card" },
  { value: "Cheque", label: "Cheque" },
  { value: "NEFT", label: "NEFT" },
];

const showsCash = (pt) => pt === "Cash" || pt === "Cash + UPI";
const showsOnline = (pt) => pt === "UPI" || pt === "Cash + UPI";

const createEmptyForm = () => ({
  entry_date: today(),
  patient_name: "",
  test_name: "",
  employee_name: "",
  total_amount_paid: "",
  cash: "",
  online: "",
  paid_to_other_labs: "",
  salaries_expense: "",
  expense_details: "",
  referral_by: "",
  referral_amount: "",
  referral_cash: "",
  referral_online: "",
  sales: "",
  payment_type: "",
  referral_payment_type: "",
});

export default function CaredxLabEntryForm({ open, onClose, onSaved, editingEntry }) {
  const [form, setForm] = useState(createEmptyForm());
  const [saving, setSaving] = useState(false);
  const [apartments, setApartments] = useState([]);
  const [apartmentId, setApartmentId] = useState(""); // "" | "<id>" | "Others"
  const [manualName, setManualName] = useState("");

  useEffect(() => {
    if (!open) return;
    api.get("/apartments")
      .then((res) => setApartments(res.data.apartments || []))
      .catch(() => toast.error("Failed to load account names."));
  }, [open]);

  useEffect(() => {
    if (!open) return;

    setApartmentId(
      editingEntry?.apartment_id
        ? String(editingEntry.apartment_id)
        : editingEntry?.manual_apartment_name ? "Others" : ""
    );
    setManualName(editingEntry?.manual_apartment_name || "");

    if (editingEntry) {
      setForm({
        entry_date: editingEntry.entry_date || today(),
        patient_name: editingEntry.patient_name || "",
        test_name: editingEntry.test_name || "",
        employee_name: editingEntry.employee_name || "",
        total_amount_paid:
          editingEntry.total_amount_paid != null ? String(editingEntry.total_amount_paid) : "",
        cash: editingEntry.cash != null ? String(editingEntry.cash) : "",
        online: editingEntry.online != null ? String(editingEntry.online) : "",
        paid_to_other_labs:
          editingEntry.paid_to_other_labs != null ? String(editingEntry.paid_to_other_labs) : "",
        salaries_expense:
          editingEntry.salaries_expense != null ? String(editingEntry.salaries_expense) : "",
        expense_details: editingEntry.expense_details || "",
        referral_by: editingEntry.referral_by || "",
        referral_amount:
          editingEntry.referral_amount != null ? String(editingEntry.referral_amount) : "",
        referral_cash:
          editingEntry.referral_cash != null ? String(editingEntry.referral_cash) : "",
        referral_online:
          editingEntry.referral_online != null ? String(editingEntry.referral_online) : "",
        sales: editingEntry.sales != null ? String(editingEntry.sales) : "",
        payment_type: editingEntry.payment_type || "",
        referral_payment_type: editingEntry.referral_payment_type || "",
      });
    } else {
      setForm(createEmptyForm());
    }
  }, [open, editingEntry]);

  if (!open) return null;

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((prev) => {
      const next = { ...prev, [name]: value };

      if (name === "payment_type") {
        if (!showsCash(value)) next.cash = "";
        if (!showsOnline(value)) next.online = "";
      }

      if (name === "referral_payment_type") {
        if (!showsCash(value)) next.referral_cash = "";
        if (!showsOnline(value)) next.referral_online = "";
      }

      return next;
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!form.entry_date) {
      toast.error("Please select the entry date.");
      return;
    }
    if (!form.patient_name.trim()) {
      toast.error("Please enter the patient name.");
      return;
    }
    if (!form.test_name.trim()) {
      toast.error("Please enter the test name.");
      return;
    }
    if (!apartmentId) {
      toast.error("Please select the account name.");
      return;
    }
    if (apartmentId === "Others" && !manualName.trim()) {
      toast.error("Please enter the account name.");
      return;
    }
    if (!form.employee_name) {
      toast.error("Please select the account manager.");
      return;
    }
    if (!form.total_amount_paid || Number(form.total_amount_paid) <= 0) {
      toast.error("Please enter a valid total amount paid.");
      return;
    }
    if (!form.referral_by.trim()) {
      toast.error("Please enter the referral name.");
      return;
    }

    const payload = {
      ...form,
      apartment_id: apartmentId === "Others" ? null : Number(apartmentId),
      manual_apartment_name: apartmentId === "Others" ? manualName.trim() : null,
    };
    NUMERIC_FIELDS.forEach((field) => {
      const value = Number(payload[field]);
      payload[field] = Number.isFinite(value) ? value : 0;
    });

    payload.payment_type = payload.payment_type?.trim() || null;
    payload.referral_payment_type = payload.referral_payment_type?.trim() || null;

    setSaving(true);
    try {
      if (editingEntry) {
        await api.put(`/caredx/lab-entries/${editingEntry.id}`, payload);
        toast.success("Lab entry updated.");
      } else {
        await api.post("/caredx/lab-entries", payload);
        toast.success("Lab entry added.");
      }

      if (typeof onSaved === "function") {
        await onSaved();
      }
      onClose();
    } catch (error) {
      console.error("Caredx lab entry save error:", error);
      const errors = error.response?.data?.errors;
      const message = Array.isArray(errors)
        ? errors.join(" ")
        : error.response?.data?.message || "Something went wrong while saving the lab entry.";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const mainShowsCash = showsCash(form.payment_type);
  const mainShowsOnline = showsOnline(form.payment_type);
  const referralShowsCash = showsCash(form.referral_payment_type);
  const referralShowsOnline = showsOnline(form.referral_payment_type);

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <h2>{editingEntry ? "Edit Lab Entry" : "New Lab Entry"}</h2>
          <button type="button" onClick={onClose} className="modal-close" aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          {/* ── date + account manager ─────────────────────────────────────── */}
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                Date <span style={{ color: "red" }}>*</span>
              </label>
              <input
                type="date"
                name="entry_date"
                value={form.entry_date}
                onChange={handleChange}
                className="form-control"
                required
              />
            </div>
            
          </div>

          {/* ── account name ────────────────────────────────────────── */}
          <div className="form-group">
            <label className="form-label">
              Account Name <span style={{ color: "red" }}>*</span>
            </label>
            <select
              value={apartmentId}
              onChange={(e) => {
                setApartmentId(e.target.value);
                setManualName("");
                // transaction_owner holds the Account Manager. "Others" resets it.
                const picked = apartments.find((a) => String(a.id) === e.target.value);
                setForm((prev) => ({ ...prev, employee_name: picked?.transaction_owner || "" }));
              }}
              className="form-control"
              required
            >
              <option value="">Select apartment / clinic / hospital / community</option>
              {apartmentId && apartmentId !== "Others" &&
                !apartments.some((a) => String(a.id) === apartmentId) && (
                  <option value={apartmentId}>Account ID: {apartmentId}</option>
                )}
              {apartments.map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.organization_name || "—"} — {a.city || "—"}
                </option>
              ))}
              <option value="Others">Others / Individual</option>
            </select>
            {apartmentId === "Others" && (
              <input
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Account name (individual or other)"
                className="form-control"
                style={{ marginTop: 8 }}
                required
              />
            )}
          </div>

          <div className="form-group">
            <label className="form-label">
              Account Manager <span style={{ color: "red" }}>*</span>
            </label>
            <select name="employee_name" value={form.employee_name}
                    onChange={handleChange} className="form-control" required>
              <option value="">Select account manager</option>
              {(form.employee_name && !ACCOUNT_MANAGERS.includes(form.employee_name)
                ? [...ACCOUNT_MANAGERS, form.employee_name]
                : ACCOUNT_MANAGERS
              ).map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>

          {/* ── patient + test ──────────────────────────────────────── */}
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                Patient Name <span style={{ color: "red" }}>*</span>
              </label>
              <input
                name="patient_name"
                value={form.patient_name}
                onChange={handleChange}
                placeholder="e.g. Ramesh Kumar"
                className="form-control"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">
                Test Name <span style={{ color: "red" }}>*</span>
              </label>
              <input
                name="test_name"
                value={form.test_name}
                onChange={handleChange}
                placeholder="e.g. HLA Typing"
                className="form-control"
                required
              />
            </div>
          </div>

          {/* ── Total Amount + Payment Type ─────────────────────────── */}
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                Total Amount Paid (₹) <span style={{ color: "red" }}>*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                name="total_amount_paid"
                value={form.total_amount_paid}
                onChange={handleChange}
                placeholder="0.00"
                className="form-control"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">
                Payment Type <span style={{ color: "red" }}>*</span>
              </label>
              <select
                name="payment_type"
                value={form.payment_type}
                onChange={handleChange}
                className="form-control"
                required
              >
                {PAYMENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value || "none"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* ── Conditional cash/online for main payment ────────────── */}
          {(mainShowsCash || mainShowsOnline) && (
            <div className="form-row">
              {mainShowsCash && (
                <div className="form-group">
                  <label className="form-label">
                    Cash (₹) <span style={{ color: "red" }}>*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="cash"
                    value={form.cash}
                    onChange={handleChange}
                    placeholder="0.00"
                    className="form-control"
                    required
                  />
                </div>
              )}
              {mainShowsOnline && (
                <div className="form-group">
                  <label className="form-label">
                    Online (₹) <span style={{ color: "red" }}>*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="online"
                    value={form.online}
                    onChange={handleChange}
                    placeholder="0.00"
                    className="form-control"
                    required
                  />
                </div>
              )}
            </div>
          )}

          {/* ── Paid to Other Labs (RMP removed) ────────────────────── */}
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                Paid to Other Labs (₹) <span style={{ color: "red" }}>*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                name="paid_to_other_labs"
                value={form.paid_to_other_labs}
                onChange={handleChange}
                placeholder="0.00"
                className="form-control"
                required
              />
            </div>
          </div>

          {/* ── Referral block ──────────────────────────────────────── */}
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                Referral Name <span style={{ color: "red" }}>*</span>
              </label>
              <input
                name="referral_by"
                value={form.referral_by}
                onChange={handleChange}
                placeholder="Name of referrer"
                className="form-control"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">
                Referral Commission (₹) <span style={{ color: "red" }}>*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                name="referral_amount"
                value={form.referral_amount}
                onChange={handleChange}
                placeholder="0.00"
                className="form-control"
                required
              />
            </div>
          </div>

          {/* Referral payment type dropdown */}
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                Referral Payment Type <span style={{ color: "red" }}>*</span>
              </label>
              <select
                name="referral_payment_type"
                value={form.referral_payment_type}
                onChange={handleChange}
                className="form-control"
                required
              >
                {PAYMENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value || "none"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group" />
          </div>

          {/* Conditional cash/online for referral payment */}
          {(referralShowsCash || referralShowsOnline) && (
            <div className="form-row">
              {referralShowsCash && (
                <div className="form-group">
                  <label className="form-label">
                    Referral Cash (₹) <span style={{ color: "red" }}>*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="referral_cash"
                    value={form.referral_cash}
                    onChange={handleChange}
                    placeholder="0.00"
                    className="form-control"
                    required
                  />
                </div>
              )}
              {referralShowsOnline && (
                <div className="form-group">
                  <label className="form-label">
                    Referral Online (₹) <span style={{ color: "red" }}>*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="referral_online"
                    value={form.referral_online}
                    onChange={handleChange}
                    placeholder="0.00"
                    className="form-control"
                    required
                  />
                </div>
              )}
            </div>
          )}

          {/* ── Comments ─────────────────────────────────────────────── */}
          <div className="form-group">
            <label className="form-label">
              Comments <span style={{ color: "red" }}>*</span>
            </label>
            <textarea
              name="expense_details"
              value={form.expense_details}
              onChange={handleChange}
              rows={3}
              placeholder="Comments about this lab entry"
              className="form-control"
              required
            />
          </div>

          <div className="modal-footer">
            <button type="button" onClick={onClose} className="btn btn-secondary" disabled={saving}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? "Saving..." : editingEntry ? "Update Entry" : "Save Entry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}