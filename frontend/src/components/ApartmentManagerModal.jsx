import React, { useEffect, useState } from "react";
import {
  X, Plus, Pencil, Trash2, AlertCircle, ChevronLeft,
  Search, Building2, Users, FileText,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios.js";

const ORG_TYPES = [
  "Apartment", "Community", "Hospital", "Clinic", "Pharmacy",
  "Diagnostic Lab", "Individual Doctor", "RMP", "Other",
];
const DEPT_TYPES = ["Care Dx", "MedTech", "PCM", "Pharmacy", "IT Services"];
const EMPLOYEES = [
  "Kishore", "Kumar", "Manideep", "Injumam khan", "Subba lakshmi",
  "Jnanesh", "Afreed", "Gayathri", "Harsha", "Chandu", "Nagur valli",
  "Mahesh", "Aryan bunny",
];

const emptyForm = () => ({
  organization_type: "",
  organization_name: "",
  address: "",
  city: "",
  state: "",
  phone_number: "",
  primaria_account_manager: "",
  department_type: "",
  transaction_owner: "",
});

const Star = () => <span style={{ color: "red" }}>*</span>;

const th = {
  padding: "8px 10px",
  borderBottom: "1px solid #e5e7eb",
  fontWeight: 600,
  fontSize: 12,
  color: "#374151",
  whiteSpace: "nowrap",
};
const td = { padding: "8px 10px", verticalAlign: "top" };
const cardStyle = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: 16,
  border: "1px solid #e5e7eb",
  borderRadius: 8,
  background: "#fff",
  cursor: "pointer",
  textAlign: "left",
  width: "100%",
};

export default function ApartmentManagerModal({ open, onClose, currentUserDepartment }) {
  const [apartments, setApartments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // views: 'menu' | 'organizations' | 'managers' | 'form'
  const [view, setView] = useState("menu");
  const [returnView, setReturnView] = useState("organizations");
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // ✅ State for custom Transaction Owner
  const [customTransactionOwner, setCustomTransactionOwner] = useState("");

  // Account Manager search
  const [managerSearch, setManagerSearch] = useState("");
  const [showManagerList, setShowManagerList] = useState(false);
  const [selectedManager, setSelectedManager] = useState("");

  // Patients overlay
  const [patientsOrg, setPatientsOrg] = useState(null);
  const [patients, setPatients] = useState([]);
  const [patientsLoading, setPatientsLoading] = useState(false);

  const fetchApartments = async () => {
    setLoading(true);
    try {
      const res = await api.get("/apartments", {
        params: { department: currentUserDepartment },
      });
      setApartments(res.data.apartments || []);
    } catch {
      toast.error("Failed to load data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setView("menu");
    setEditingId(null);
    setForm(emptyForm());
    setSuggestions([]);
    setSelectedManager("");
    setManagerSearch("");
    setPatientsOrg(null);
    setCustomTransactionOwner("");
    fetchApartments();
  }, [open, currentUserDepartment]);

  if (!open) return null;

  /* ---------------- suggestions ---------------- */

  const handleNameChange = async (e) => {
    const val = e.target.value;
    setForm((prev) => ({ ...prev, organization_name: val }));
    if (val.length >= 2) {
      try {
        const res = await api.get(`/apartments/suggestions`, { params: { q: val } });
        setSuggestions(res.data.suggestions || []);
        setShowSuggestions(true);
      } catch {
        setSuggestions([]);
      }
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  };

  const selectSuggestion = (suggestion) => {
    setForm((prev) => ({
      ...prev,
      organization_type: suggestion.organization_type || prev.organization_type,
      organization_name: suggestion.organization_name,
      address: suggestion.address || prev.address,
      city: suggestion.city || prev.city,
      state: suggestion.state || prev.state,
      phone_number: suggestion.phone_number || prev.phone_number,
      // ✅ Auto-fill previously used values
      // transaction_owner = "Primaria Account Manager" (FIXED) → auto-fill
      department_type: suggestion.department_type || prev.department_type,
      transaction_owner: suggestion.transaction_owner || prev.transaction_owner,
      // ✅ Force "Transaction Owner" (VARYING) to be blank
      // primaria_account_manager holds the varying value in the DB
      primaria_account_manager: "",
    }));
    setCustomTransactionOwner(""); // Reset custom owner on new suggestion
    setShowSuggestions(false);
  };

  const onChange = (e) => setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  /* ---------------- navigation ---------------- */

  const startAdd = () => {
    setReturnView(view === "form" ? "organizations" : view);
    setEditingId(null);
    setForm(emptyForm());
    setSuggestions([]);
    setCustomTransactionOwner("");
    setView("form");
  };

  const startEdit = (apt) => {
    setReturnView(view === "form" ? "organizations" : view);
    setEditingId(apt.id);

    // Check if the saved value is a custom one (not in the EMPLOYEES list)
    const isCustom =
      apt.primaria_account_manager &&
      !EMPLOYEES.includes(apt.primaria_account_manager);

    setForm({
      organization_type: apt.organization_type || "",
      organization_name: apt.organization_name || "",
      address: apt.address || "",
      city: apt.city || "",
      state: apt.state || "",
      phone_number: apt.phone_number || "",
      primaria_account_manager: isCustom
        ? "Others"
        : apt.primaria_account_manager || "",
      department_type: apt.department_type || "",
      transaction_owner: apt.transaction_owner || "",
    });

    setCustomTransactionOwner(isCustom ? apt.primaria_account_manager : "");
    setSuggestions([]);
    setView("form");
  };

  const cancelForm = () => {
    setEditingId(null);
    setForm(emptyForm());
    setSuggestions([]);
    setCustomTransactionOwner("");
    setView(returnView || "organizations");
  };

  /* ---------------- save / delete / patients ---------------- */

  const handleSave = async (e) => {
    e.preventDefault();

    // ✅ Transaction Owner (form.primaria_account_manager) removed from required list.
    // Everything else stays mandatory.
    const required = [
      "organization_type",
      "organization_name",
      "address",
      "city",
      "state",
      "phone_number",
      "department_type",
      "transaction_owner", // this is the "Primaria Account Manager" field (stays required)
    ];
    for (const field of required) {
      if (!form[field]?.trim()) {
        return toast.error(`${field.replace(/_/g, " ")} is required.`);
      }
    }

    // ✅ Only enforce custom name if user explicitly chose "Others"
    if (
      form.primaria_account_manager === "Others" &&
      !customTransactionOwner.trim()
    ) {
      return toast.error("Please enter the custom Transaction Owner name.");
    }

    setSaving(true);
    try {
      // ✅ Prepare payload with custom owner if needed
      const payload = { ...form };
      if (payload.primaria_account_manager === "Others") {
        payload.primaria_account_manager = customTransactionOwner.trim();
      }
      // If blank, send null so backend stores NULL instead of ""
      if (!payload.primaria_account_manager) {
        payload.primaria_account_manager = null;
      }

      if (editingId) {
        const res = await api.put(`/apartments/${editingId}`, payload);
        toast.success(res.data?.message || "Updated.");
        setApartments((prev) =>
          prev.map((a) => (a.id === editingId ? res.data.apartment : a))
        );
      } else {
        const res = await api.post("/apartments", payload);
        toast.success(res.data?.message || "Details saved successfully!");
        setApartments((prev) => [res.data.apartment, ...prev]);
      }
      cancelForm();
    } catch (err) {
      const errs = err.response?.data?.errors;
      toast.error(
        Array.isArray(errs)
          ? errs.join(" ")
          : err.response?.data?.message || "Failed to save."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this record?")) return;
    try {
      await api.delete(`/apartments/${id}`);
      toast.success("Deleted.");
      setApartments((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete.");
    }
  };

  const openPatients = async (apt) => {
    setPatientsOrg(apt);
    setPatients([]);
    setPatientsLoading(true);
    try {
      const res = await api.get(`/patients`, {
        params: { organization_id: apt.organization_id || apt.id },
      });
      setPatients(res.data.patients || []);
    } catch {
      setPatients([]);
    } finally {
      setPatientsLoading(false);
    }
  };

  /* ---------------- derived data ---------------- */

  const managerOptions = EMPLOYEES.filter((m) =>
    m.toLowerCase().includes(managerSearch.toLowerCase())
  );
  // "Primaria Account Manager" = FIXED value, stored in transaction_owner
  const managerRows = selectedManager
    ? apartments.filter((a) => a.transaction_owner === selectedManager)
    : [];

  /* ---------------- renderers ---------------- */

  const renderHeader = () => (
    <div className="modal-header">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {patientsOrg ? (
          <button
            type="button"
            onClick={() => setPatientsOrg(null)}
            className="btn-icon"
            title="Back"
          >
            <ChevronLeft size={18} />
          </button>
        ) : view !== "menu" ? (
          <button
            type="button"
            onClick={() => (view === "form" ? cancelForm() : setView("menu"))}
            className="btn-icon"
            title="Back"
          >
            <ChevronLeft size={18} />
          </button>
        ) : null}
        <h2>
          {patientsOrg
            ? `Patients — ${patientsOrg.organization_name}`
            : view === "organizations"
            ? "Registered Organizations"
            : view === "managers"
            ? "Account Managers"
            : view === "form"
            ? editingId
              ? "Edit Record"
              : "Add Record"
            : "Organizations / Apartments"}
        </h2>
      </div>
      <button type="button" onClick={onClose} className="modal-close">
        <X size={20} />
      </button>
    </div>
  );

  const renderMenu = () => (
    <div style={{ display: "grid", gap: 12 }}>
      <button
        type="button"
        onClick={() => setView("organizations")}
        style={cardStyle}
      >
        <Building2 size={26} color="#4f46e5" />
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>
            Registered Organizations
          </div>
          <div style={{ fontSize: 12, color: "#6b7280", marginTop: 2 }}>
            {currentUserDepartment} department-wise organization records
          </div>
        </div>
      </button>
      <button
        type="button"
        onClick={() => setView("managers")}
        style={cardStyle}
      >
        <Users size={26} color="#4f46e5" />
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>
            Account Managers
          </div>
          <div style={{ fontSize: 12, color: "#6b7280", marginTop: 2 }}>
            View organizations assigned to each account manager
          </div>
        </div>
      </button>
      <button
        type="button"
        onClick={startAdd}
        className="btn btn-secondary"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          alignSelf: "flex-start",
        }}
      >
        <Plus size={15} /> Add New Organization
      </button>
    </div>
  );

  const renderTable = (rows) => (
    <div style={{ overflowX: "auto", border: "1px solid #e5e7eb", borderRadius: 8 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ background: "#f9fafb", textAlign: "left" }}>
            <th style={th}>Organization Name</th>
            <th style={th}>Type</th>
            <th style={th}>Address</th>
            <th style={th}>City</th>
            <th style={th}>State</th>
            <th style={th}>Phone</th>
            <th style={th}>Primaria Account Manager</th>
            <th style={th}>Transaction Owner</th>
            <th style={th}>Department</th>
            <th style={th}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={10} style={{ ...td, textAlign: "center", color: "#6b7280" }}>
                No organizations found.
              </td>
            </tr>
          )}
          {rows.map((apt) => (
            <tr
              key={apt.id}
              style={{ borderBottom: "1px solid #f1f5f9", cursor: "pointer" }}
              onClick={() => openPatients(apt)}
              title="Click to view registered patients"
            >
              <td style={td}>
                <strong>{apt.organization_name}</strong>
              </td>
              <td style={td}>{apt.organization_type}</td>
              <td style={td}>{apt.address}</td>
              <td style={td}>{apt.city}</td>
              <td style={td}>{apt.state}</td>
              <td style={td}>{apt.phone_number}</td>
              {/* SWAP: Primaria Account Manager column shows the FIXED value (transaction_owner) */}
              <td style={td}>{apt.transaction_owner}</td>
              {/* SWAP: Transaction Owner column shows the VARYING value (primaria_account_manager) */}
              <td style={td}>{apt.primaria_account_manager}</td>
              <td style={td}>{apt.department || currentUserDepartment}</td>
              <td style={td} onClick={(e) => e.stopPropagation()}>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => startEdit(apt)}
                    title="Edit"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon btn-icon--danger"
                    onClick={() => handleDelete(apt.id)}
                    title="Delete"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderOrganizations = () => {
    if (loading) return <p>Loading…</p>;
    if (apartments.length === 0) {
      return (
        <p className="text-muted">
          No records saved yet for {currentUserDepartment}.
        </p>
      );
    }
    return (
      <>
        <p style={{ fontSize: 12, color: "#6b7280", marginBottom: 8 }}>
          Click any row to view its registered patients.
        </p>
        {renderTable(apartments)}
      </>
    );
  };

  const renderManagers = () => (
    <div>
      <div style={{ position: "relative", marginBottom: 14, maxWidth: 360 }}>
        <label className="form-label">Search Primaria Account Manager</label>
        <div style={{ position: "relative" }}>
          <Search
            size={14}
            style={{ position: "absolute", left: 8, top: 10, color: "#9ca3af" }}
          />
          <input
            value={managerSearch}
            onChange={(e) => {
              setManagerSearch(e.target.value);
              setShowManagerList(true);
            }}
            onFocus={() => setShowManagerList(true)}
            onBlur={() => setTimeout(() => setShowManagerList(false), 150)}
            placeholder="Type a name…"
            className="form-control"
            style={{ paddingLeft: 26 }}
          />
        </div>
        {showManagerList && managerOptions.length > 0 && (
          <div
            style={{
              position: "absolute",
              top: "100%",
              left: 0,
              right: 0,
              background: "#fff",
              border: "1px solid #ccc",
              borderRadius: 4,
              zIndex: 10,
              maxHeight: 180,
              overflowY: "auto",
              boxShadow: "0 4px 6px rgba(0,0,0,0.1)",
            }}
          >
            {managerOptions.map((m) => (
              <div
                key={m}
                onClick={() => {
                  setSelectedManager(m);
                  setManagerSearch(m);
                  setShowManagerList(false);
                }}
                style={{
                  padding: "8px 12px",
                  borderBottom: "1px solid #eee",
                  cursor: "pointer",
                  fontSize: 13,
                }}
              >
                {m}
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedManager ? (
        <>
          <h3 style={{ fontSize: 14, marginBottom: 8, color: "#6b7280" }}>
            Organizations assigned to <strong>{selectedManager}</strong> (
            {managerRows.length})
          </h3>
          {managerRows.length === 0 ? (
            <p className="text-muted">
              No organizations assigned to this manager.
            </p>
          ) : (
            <>
              <p style={{ fontSize: 12, color: "#6b7280", marginBottom: 8 }}>
                Click any row to view its registered patients.
              </p>
              {renderTable(managerRows)}
            </>
          )}
        </>
      ) : (
        <p className="text-muted">
          Select an account manager to view their assigned organizations.
        </p>
      )}
    </div>
  );

  const renderPatients = () => (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          marginBottom: 10,
          fontSize: 13,
          color: "#4b5563",
        }}
      >
        <FileText size={15} />
        <span>
          Showing patients registered under{" "}
          <strong>{patientsOrg.organization_name}</strong>
        </span>
      </div>
      {patientsLoading ? (
        <p>Loading patients…</p>
      ) : patients.length === 0 ? (
        <p className="text-muted">
          No patients registered under this organization yet.
        </p>
      ) : (
        <div style={{ overflowX: "auto", border: "1px solid #e5e7eb", borderRadius: 8 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#f9fafb", textAlign: "left" }}>
                <th style={th}>Name</th>
                <th style={th}>Age / Gender</th>
                <th style={th}>Phone</th>
                <th style={th}>Assigned Doctor</th>
                <th style={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {patients.map((p, i) => (
                <tr key={p.id || i} style={{ borderBottom: "1px solid #f1f5f9" }}>
                  <td style={td}>{p.name || p.patient_name || "—"}</td>
                  <td style={td}>
                    {p.age ?? "—"}
                    {p.gender ? ` / ${p.gender}` : ""}
                  </td>
                  <td style={td}>{p.phone || p.phone_number || "—"}</td>
                  <td style={td}>{p.doctor || p.assigned_doctor || "—"}</td>
                  <td style={td}>{p.status || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const renderForm = () => (
    <form onSubmit={handleSave}>
      <div className="form-row">
        <div className="form-group">
          <label className="form-label">
            Organization Type <Star />
          </label>
          <select
            name="organization_type"
            value={form.organization_type}
            onChange={onChange}
            className="form-control"
            required
          >
            <option value="">Select Type</option>
            {ORG_TYPES.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group" style={{ position: "relative" }}>
          <label className="form-label">
            Organization Name <Star />
          </label>
          <input
            name="organization_name"
            value={form.organization_name}
            onChange={handleNameChange}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
            className="form-control"
            required
            autoComplete="off"
          />
          {showSuggestions && suggestions.length > 0 && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                right: 0,
                background: "#fff",
                border: "1px solid #ccc",
                borderRadius: 4,
                zIndex: 10,
                maxHeight: 150,
                overflowY: "auto",
                boxShadow: "0 4px 6px rgba(0,0,0,0.1)",
              }}
            >
              {suggestions.map((s, i) => (
                <div
                  key={i}
                  onClick={() => selectSuggestion(s)}
                  style={{
                    padding: "8px 12px",
                    borderBottom: "1px solid #eee",
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <AlertCircle size={14} color="#d97706" />
                    <strong>{s.organization_name}</strong>
                  </div>
                  <div style={{ color: "#666", fontSize: 11, marginLeft: 20 }}>
                    {s.address}, {s.city}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="form-group">
        <label className="form-label">
          Address <Star />
        </label>
        <textarea
          name="address"
          value={form.address}
          onChange={onChange}
          rows={2}
          className="form-control"
          required
        />
      </div>

      <div className="form-row">
        <div className="form-group">
          <label className="form-label">
            City <Star />
          </label>
          <input
            name="city"
            value={form.city}
            onChange={onChange}
            className="form-control"
            required
          />
        </div>
        <div className="form-group">
          <label className="form-label">
            State <Star />
          </label>
          <input
            name="state"
            value={form.state}
            onChange={onChange}
            className="form-control"
            required
          />
        </div>
        <div className="form-group">
          <label className="form-label">
            Phone Number <Star />
          </label>
          <input
            name="phone_number"
            value={form.phone_number}
            onChange={onChange}
            className="form-control"
            required
          />
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label className="form-label">
            Primaria Account Manager <Star />
          </label>
          {/* SWAP: Label "Primaria Account Manager" edits form.transaction_owner (FIXED value) — still required */}
          <select
            name="transaction_owner"
            value={form.transaction_owner}
            onChange={onChange}
            className="form-control"
            required
          >
            <option value="">Select Account Manager</option>
            {EMPLOYEES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">
            Department Type <Star />
          </label>
          <select
            name="department_type"
            value={form.department_type}
            onChange={onChange}
            className="form-control"
            required
          >
            <option value="">Select Department</option>
            {DEPT_TYPES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ✅ Transaction Owner is now OPTIONAL — no <Star />, no `required` on <select> */}
      <div className="form-group">
        <label className="form-label">Transaction Owner</label>
        <select
          name="primaria_account_manager"
          value={form.primaria_account_manager}
          onChange={onChange}
          className="form-control"
        >
          <option value="">Select Owner</option>
          {EMPLOYEES.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          <option value="Others">Others</option>
        </select>

        {/* Custom input — required only when "Others" is picked */}
        {form.primaria_account_manager === "Others" && (
          <input
            type="text"
            value={customTransactionOwner}
            onChange={(e) => setCustomTransactionOwner(e.target.value)}
            placeholder="Enter custom Transaction Owner name"
            className="form-control"
            style={{ marginTop: 8 }}
            required
          />
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
        <button
          type="button"
          onClick={cancelForm}
          className="btn btn-secondary"
          disabled={saving}
        >
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving…" : editingId ? "Update Record" : "Save Record"}
        </button>
      </div>
    </form>
  );

  const wide = view === "organizations" || view === "managers" || !!patientsOrg;

  return (
    <div className="modal-overlay">
      <div className="modal" style={{ maxWidth: wide ? 1000 : 650 }}>
        {renderHeader()}
        <div className="modal-body" style={{ maxHeight: "75vh", overflowY: "auto" }}>
          {patientsOrg
            ? renderPatients()
            : view === "menu"
            ? renderMenu()
            : view === "organizations"
            ? renderOrganizations()
            : view === "managers"
            ? renderManagers()
            : renderForm()}
        </div>
        <div className="modal-footer">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}