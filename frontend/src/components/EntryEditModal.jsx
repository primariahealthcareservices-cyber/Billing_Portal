// frontend/src/components/EntryEditModal.jsx
import React, { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { X } from "lucide-react";
import api from "../api/axios.js";

const overlayStyle = {
  position: "fixed", inset: 0, background: "rgba(17, 24, 39, 0.55)", zIndex: 1000,
  display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
};
const panelStyle = { width: "100%", maxWidth: 720, maxHeight: "90vh", overflowY: "auto", margin: 0 };
const gridStyle = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 };

const PLACEHOLDER_LABELS = new Set(["—", "-", "", null, undefined]);

/* Every value/label that means "no specific apartment" — collapsed to
   the canonical empty value "". "Others", "Others/Individual",
   "Individual", placeholder dashes, empty string, null/undefined. */
const INDIVIDUAL_VALUES = new Set([
  "", "others", "others/individual", "individual", "—", "-",
]);

function isIndividualValue(v) {
  if (v === null || v === undefined) return true;
  return INDIVIDUAL_VALUES.has(String(v).trim().toLowerCase());
}

/* Dedupe fields by name AND dedupe each select's options. */
function sanitizeFields(list) {
  const seenFields = new Set();
  const result = [];
  for (const f of list) {
    if (seenFields.has(f.name)) continue;
    seenFields.add(f.name);

    if (f.type === "select" && Array.isArray(f.options)) {
      const seenOpts = new Set();
      result.push({
        ...f,
        options: f.options.filter((o) => {
          const key = typeof o === "object" && o !== null ? o.value : o;
          if (seenOpts.has(key)) return false;
          seenOpts.add(key);
          return true;
        }),
      });
    } else {
      result.push(f);
    }
  }
  return result;
}

/* Collapse all "Individual" aliases to a single {value:"", label:"Individual"}.
   Every other option is kept as-is (deduped by value). */
function prepareApartmentOptions(options) {
  if (!Array.isArray(options)) return [{ value: "", label: "Individual" }];

  const result = [];
  const seen = new Set();
  let hasIndividual = false;

  for (const o of options) {
    const v = typeof o === "object" && o !== null ? o.value : o;
    const l = typeof o === "object" && o !== null ? o.label : o;

    if (isIndividualValue(v) || isIndividualValue(l)) {
      if (!hasIndividual) {
        hasIndividual = true;
        result.push({ value: "", label: "Individual" });
      }
      continue;
    }

    const key = String(v);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ value: v, label: l });
  }

  if (!hasIndividual) result.unshift({ value: "", label: "Individual" });
  return result;
}

/* When initialising `values` from the backend, canonicalise the
   apartment_id so the <select> matches an option even when the
   stored value is a legacy "Others" / "Others/Individual" / null. */
function canonicaliseInitial(list, start) {
  const apt = list.find((f) => f.name === "apartment_id");
  if (apt && isIndividualValue(start.apartment_id)) start.apartment_id = "";
  return start;
}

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
        const raw = res.data.fields || [];
        const list = sanitizeFields(raw);
        const start = canonicaliseInitial(
          list,
          Object.fromEntries(list.map((f) => [f.name, f.value ?? ""])),
        );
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

  const cleanFields = useMemo(() => sanitizeFields(fields), [fields]);

  const setValue = (name, value) => setValues((prev) => ({ ...prev, [name]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const changes = {};
    cleanFields.forEach((f) => {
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
      const isApartment = f.name === "apartment_id";
      const opts = isApartment
        ? prepareApartmentOptions(f.options || [])
        : (f.options || []);
      const hasEmptyOpt = opts.some((o) => {
        const v = typeof o === "object" && o !== null ? o.value : o;
        return v === "" || v == null;
      });
      const emptyLabel = isApartment ? "Individual" : "—";

      // Required apartment fields must not offer the Individual choice.
      const displayOpts = f.required && isApartment
        ? opts.filter((o) => {
            const v = typeof o === "object" && o !== null ? o.value : o;
            return v !== "" && v != null;
          })
        : opts;

      return (
        <select {...common}>
          {!f.required && !hasEmptyOpt && (
            <option value="">{emptyLabel}</option>
          )}
          {displayOpts.map((o) => {
            const v = typeof o === "object" && o !== null ? o.value : o;
            const l = typeof o === "object" && o !== null ? o.label : o;
            return (
              <option key={String(v ?? "")} value={v ?? ""}>
                {l ?? ""}
              </option>
            );
          })}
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
              {cleanFields.map((f) => (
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