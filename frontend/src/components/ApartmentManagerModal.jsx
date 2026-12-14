import React, { useEffect, useRef, useState } from "react";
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
  "Jnanesh", "Afreed", "Gayathri", "Harsha", "Chandu", "Nagur vali",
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

const norm = (v) => String(v ?? "").trim().toLowerCase();

// One physical place = same name + address + city, however many owners it has.
const siteKey = (o) => [o.organization_name, o.address, o.city].map(norm).join("|");

const uniqueSites = (list) => {
  const seen = new Set();
  return list.filter((item) => {
    const key = siteKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// "Caredx" / "care dx" -> "Care Dx", so the saved value selects in the dropdown.
const matchOption = (options, value) => {
  const key = (v) => norm(v).replace(/[\s_-]/g, "");
  return options.find((o) => key(o) === key(value)) || value || "";
};

// Keep a saved value selectable even if it is not in the fixed list.
const withOption = (options, value) =>
  value && !options.includes(value) ? [...options, value] : options;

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

  // views: 'menu' | 'organizations' | 'owners' | 'form'
  const [view, setView] = useState("menu");
  const [returnView, setReturnView] = useState("organizations");
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // ✅ State for custom Transaction Owner
  const [customTransactionOwner, setCustomTransactionOwner] = useState("");

  // Search boxes
  const [orgSearch, setOrgSearch] = useState("");
  const [ownerSearch, setOwnerSearch] = useState("");

  // Ignores suggestion responses that arrive after a newer keystroke
  const suggestRequest = useRef(0);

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
    setOrgSearch("");
    setOwnerSearch("");
    setPatientsOrg(null);
    setCustomTransactionOwner("");
    fetchApartments();
  }, [open, currentUserDepartment]);

  if (!open) return null;

  /* ---------------- suggestions ---------------- */

  const hideSuggestions = () => {
    suggestRequest.current += 1;
    setSuggestions([]);
    setShowSuggestions(false);
  };

  const handleNameChange = async (e) => {
    const val = e.target.value;
    setForm((prev) => ({ ...prev, organization_name: val }));
    // No suggestions while editing: picking one would overwrite the record.
    if (editingId || val.trim().length < 2) {
      hideSuggestions();
      return;
    }
    const request = ++suggestRequest.current;
    try {
      const res = await api.get(`/apartments/suggestions`, { params: { q: val.trim() } });
      if (request !== suggestRequest.current) return;
      setSuggestions(uniqueSites(res.data.suggestions || []));
      setShowSuggestions(true);
    } catch {
      if (request === suggestRequest.current) setSuggestions([]);
    }
  };

  // Fill every saved detail EXCEPT the Transaction Owner.
  const selectSuggestion = (suggestion) => {
    // The suggestions API may not send every field, so fill gaps from the saved records.
    const saved = apartments.find(
      (a) =>
        norm(a.organization_name) === norm(suggestion.organization_name) &&
        (!suggestion.address || norm(a.address) === norm(suggestion.address)) &&
        (!suggestion.city || norm(a.city) === norm(suggestion.city))
    );
    const pick = (field) => suggestion[field] || saved?.[field] || "";

    setForm({
      ...emptyForm(),
      organization_type: pick("organization_type"),
      organization_name: suggestion.organization_name,
      address: pick("address"),
      city: pick("city"),
      state: pick("state"),
      phone_number: pick("phone_number"),
      department_type: matchOption(DEPT_TYPES, pick("department_type") || pick("department")),
      // Shown as "Primaria Account Manager" (stays the same)
      transaction_owner: pick("transaction_owner"),
      // Shown as "Transaction Owner" (chosen fresh every time)
      primaria_account_manager: "",
    });
    setCustomTransactionOwner("");
    hideSuggestions();
  };

  const onChange = (e) => setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  /* ---------------- navigation ---------------- */

  const startAdd = () => {
    setReturnView(view === "form" ? "organizations" : view);
    setEditingId(null);
    setForm(emptyForm());
    hideSuggestions();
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
      department_type: matchOption(DEPT_TYPES, apt.department_type),
      transaction_owner: apt.transaction_owner || "",
    });

    setCustomTransactionOwner(isCustom ? apt.primaria_account_manager : "");
    hideSuggestions();
    setView("form");
  };

  const cancelForm = () => {
    setEditingId(null);
    setForm(emptyForm());
    hideSuggestions();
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
      } else {
        const res = await api.post("/apartments", payload);
        toast.success(res.data?.message || "Details saved successfully!");
        setOrgSearch(""); // so the new record is not hidden by an old search
      }
      cancelForm();
      // Show the list exactly as the database now has it.
      setView(editingId ? returnView || "organizations" : "organizations");
      await fetchApartments();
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

  // "Transaction Owner" is stored in primaria_account_manager
  const ownerNames = [
    ...new Set(apartments.map((a) => a.primaria_account_manager).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));

  const ownerRows = apartments.filter(
    (a) =>
      a.primaria_account_manager &&
      norm(a.primaria_account_manager).includes(norm(ownerSearch))
  );

  const orgRows = apartments.filter((a) =>
    [
      a.organization_name, a.organization_type, a.address, a.city, a.state,
      a.phone_number, a.transaction_owner, a.primaria_account_manager, a.department,
    ].some((value) => norm(value).includes(norm(orgSearch)))
  );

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
            : view === "owners"
            ? "Transaction Owners"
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
        onClick={() => setView("owners")}
        style={cardStyle}
      >
        <Users size={26} color="#4f46e5" />
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>
            Transaction Owners
          </div>
          <div style={{ fontSize: 12, color: "#6b7280", marginTop: 2 }}>
            Search records by transaction owner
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

  const renderSearch = ({ label, placeholder, value, onSearch, names }) => (
    <div style={{ marginBottom: 14, maxWidth: 360 }}>
      <label className="form-label">{label}</label>
      <div style={{ position: "relative" }}>
        <Search
          size={14}
          style={{ position: "absolute", left: 8, top: 10, color: "#9ca3af" }}
        />
        <input
          value={value}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={placeholder}
          className="form-control"
          style={{ paddingLeft: 26 }}
          list={names ? "owner-names" : undefined}
          autoComplete="off"
        />
        {names && (
          <datalist id="owner-names">
            {names.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        )}
      </div>
    </div>
  );

  const renderResults = (rows, emptyText) =>
    rows.length === 0 ? (
      <p className="text-muted">{emptyText}</p>
    ) : (
      <>
        <p style={{ fontSize: 12, color: "#6b7280", marginBottom: 8 }}>
          {rows.length} record{rows.length === 1 ? "" : "s"}. Click any row to view its
          registered patients.
        </p>
        {renderTable(rows)}
      </>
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
        {renderSearch({
          label: "Search Organizations",
          placeholder: "Name, city, phone, manager, owner…",
          value: orgSearch,
          onSearch: setOrgSearch,
        })}
        {renderResults(orgRows, "No organizations match your search.")}
      </>
    );
  };

  const renderOwners = () => {
    if (loading) return <p>Loading…</p>;
    return (
      <>
        {renderSearch({
          label: "Search Transaction Owner",
          placeholder: "Type a name…",
          value: ownerSearch,
          onSearch: setOwnerSearch,
          names: ownerNames,
        })}
        {renderResults(
          ownerRows,
          ownerSearch
            ? "No records for that transaction owner."
            : "No records have a transaction owner yet."
        )}
      </>
    );
  };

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
            {withOption(ORG_TYPES, form.organization_type).map((o) => (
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
            onBlur={() => setShowSuggestions(false)}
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
                  // mousedown fires before the input's blur closes the list
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectSuggestion(s);
                  }}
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
            {withOption(EMPLOYEES, form.transaction_owner).map((m) => (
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
            {withOption(DEPT_TYPES, form.department_type).map((d) => (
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

  const wide = view === "organizations" || view === "owners" || !!patientsOrg;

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
            : view === "owners"
            ? renderOwners()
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