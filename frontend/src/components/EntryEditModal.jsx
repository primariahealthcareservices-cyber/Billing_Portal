// frontend/src/components/EntryEditModal.jsx
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { X } from "lucide-react";
import api from "../api/axios.js";

const overlayStyle = {
  position: "fixed", inset: 0, background: "rgba(17, 24, 39, 0.55)", zIndex: 1000,
  display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
};
const panelStyle = { width: "100%", maxWidth: 720, maxHeight: "90vh", overflowY: "auto", margin: 0 };
const gridStyle = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 };

export default function EntryEditModal({ target, onClose, onSaved }) {
  const { source, id, department } = target;
  const url = `/admin/entries/${source}/${id}`;

  const [fields, setFields] = useState([]);
  const [values, setValues] = useState({});
  const [initial, setInitial] = useState({});
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get(url, { params: { department } })
      .then((res) => {
        if (cancelled) return;
        const list = res.data.fields || [];
        const start = Object.fromEntries(list.map((f) => [f.name, f.value ?? ""]));
        setFields(list);
        setValues(start);
        setInitial(start);
        setNote(res.data.note || "");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(err.response?.data?.message || "Failed to load the entry.");
        onClose();
      });
    return () => { cancelled = true; };
  }, [url, department]);

  const setValue = (name, value) => setValues((prev) => ({ ...prev, [name]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    // Send only what was changed, so untouched columns are never overwritten.
    const changes = {};
    fields.forEach((f) => {
      if (String(values[f.name]) !== String(initial[f.name])) changes[f.name] = values[f.name];
    });
    if (!Object.keys(changes).length) { onClose(); return; }

    setSaving(true);
    setErrors([]);
    try {
      await api.put(url, { changes }, { params: { department } });
      toast.success("Entry updated.");
      onSaved();
    } catch (err) {
      const data = err.response?.data;
      setErrors(data?.errors || [data?.message || "Failed to update the entry."]);
    } finally {
      setSaving(false);
    }
  };

  const renderInput = (f) => {
    const common = {
      id: `edit-${f.name}`,
      className: "form-control",
      value: values[f.name] ?? "",
      required: f.required,
      onChange: (e) => setValue(f.name, e.target.value),
    };
    if (f.type === "select") {
      return (
        <select {...common}>
          {!f.required && <option value="">—</option>}
          {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    }
    if (f.type === "boolean") {
      return (
        <input id={`edit-${f.name}`} type="checkbox" checked={!!values[f.name]}
          onChange={(e) => setValue(f.name, e.target.checked)} />
      );
    }
    if (f.type === "textarea") return <textarea {...common} rows={3} />;
    if (f.type === "number") return <input {...common} type="number" step="any" />;
    if (f.type === "date") return <input {...common} type="date" />;
    return <input {...common} type="text" />;
  };

  return (
    <div style={overlayStyle}>
      <div className="card" style={panelStyle} role="dialog" aria-modal="true" aria-label="Edit entry">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <p className="section-title" style={{ margin: 0 }}>Edit Entry</p>
          <button type="button" className="btn-icon" onClick={onClose} title="Close"><X size={18} /></button>
        </div>

        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : (
          <form onSubmit={handleSubmit}>
            {note && <p style={{ fontSize: 13, color: "#92400e", marginTop: 0 }}>{note}</p>}
            <div style={gridStyle}>
              {fields.map((f) => (
                <div key={f.name} className="form-group"
                  style={{ marginBottom: 0, gridColumn: f.type === "textarea" ? "1 / -1" : undefined }}>
                  <label className="form-label" htmlFor={`edit-${f.name}`}>{f.label}</label>
                  {renderInput(f)}
                </div>
              ))}
            </div>

            {errors.length > 0 && (
              <div role="alert" style={{ color: "#b91c1c", fontSize: 13, marginTop: 12 }}>
                {errors.map((m) => <div key={m}>{m}</div>)}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}