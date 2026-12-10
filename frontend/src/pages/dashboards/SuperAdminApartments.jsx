// frontend/src/pages/dashboards/SuperAdminApartments.jsx
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Search, Eye, Building2, Users, IndianRupee, Briefcase } from "lucide-react";
import api from "../../api/axios.js";
import Navbar from "../../components/Navbar.jsx";

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value || 0);

// ✅ FIX: Use a static list of departments for the filter dropdown
const DEPT_FILTER_OPTIONS = ["Care Dx", "MedTech", "PCM", "Pharmacy", "IT Services"];

export default function SuperAdminApartments({ onBack }) {
  const [apartments, setApartments] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [deptFilter, setDeptFilter] = useState("");

  const [selectedApartment, setSelectedApartment] = useState(null);

  const fetchApartments = async () => {
    setLoading(true);
    try {
      const params = {};
      if (deptFilter) params.department = deptFilter;
      const res = await api.get("/admin/apartments", { params });
      setApartments(res.data.apartments || []);
      setSummary(res.data.summary || null);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load apartments.");
      setApartments([]);
      setSummary(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApartments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deptFilter]);

  const filteredApartments = apartments.filter((a) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      (a.organization_name || "").toLowerCase().includes(term) ||
      (a.organization_type || "").toLowerCase().includes(term) ||
      (a.department_type || "").toLowerCase().includes(term) ||
      (a.address || "").toLowerCase().includes(term) ||
      (a.city || "").toLowerCase().includes(term) ||
      (a.transaction_owner || "").toLowerCase().includes(term) ||
      (a.primaria_account_manager || "").toLowerCase().includes(term)
    );
  });

  return (
    <div className="page">
      <Navbar title="Apartments Management" roleColor="#7c3aed" />

      <main className="page-main">
        <div style={{ display: "flex", alignItems: "center", marginBottom: 16 }}>
          <button onClick={onBack} className="btn btn-secondary" style={{ marginRight: 16 }}>
            ← Back to Dashboard
          </button>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: "#1f2937" }}>
            All Registered Organizations
          </h2>
        </div>

        {/* Summary Cards */}
        {summary && (
          <div className="stat-grid" style={{ marginBottom: 24 }}>
            <div className="card stat-card">
              <div className="stat-icon stat-icon--capital"><Building2 size={22} /></div>
              <div>
                <p className="stat-label">Total Apartments</p>
                <p className="stat-value">{summary.total_apartments}</p>
                <p className="stat-sub">All departments</p>
              </div>
            </div>
            <div className="card stat-card">
              <div className="stat-icon stat-icon--income"><Users size={22} /></div>
              <div>
                <p className="stat-label">Total Registered Patients</p>
                <p className="stat-value">{summary.total_patients}</p>
                <p className="stat-sub">All apartments</p>
              </div>
            </div>
            <div className="card stat-card">
              <div className="stat-icon stat-icon--profit"><IndianRupee size={22} /></div>
              <div>
                <p className="stat-label">Total Patient Amount</p>
                <p className="stat-value">{formatCurrency(summary.total_amount)}</p>
                <p className="stat-sub">Across all apartments</p>
              </div>
            </div>
            <div className="card stat-card">
              <div className="stat-icon stat-icon--team"><Briefcase size={22} /></div>
              <div>
                <p className="stat-label">Departments Covered</p>
                <p className="stat-value">{summary.departments_covered}</p>
                <p className="stat-sub">Participating departments</p>
              </div>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="card" style={{ display: "flex", gap: 12, marginBottom: 16, alignItems: "center" }}>
          <div style={{ flex: 1, position: "relative" }}>
            <Search
              size={16}
              style={{
                position: "absolute",
                left: 12,
                top: "50%",
                transform: "translateY(-50%)",
                color: "#9ca3af",
              }}
            />
            <input
              type="text"
              placeholder="Search by organization, department, address, manager, owner..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="form-control"
              style={{ paddingLeft: 36 }}
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="form-control"
            style={{ maxWidth: 200 }}
          >
            <option value="">All Departments</option>
            {DEPT_FILTER_OPTIONS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        {/* Table */}
        {loading ? (
          <div className="card empty-state">Loading apartments...</div>
        ) : filteredApartments.length === 0 ? (
          <div className="card empty-state">No apartments found.</div>
        ) : (
          <div className="card table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>S.No</th>
                  <th>Department</th>
                  <th>Organization Name</th>
                  <th>Type</th>
                  <th>Address</th>
                  <th>Primaria Account Manager</th>
                  <th>Transaction Owner</th>
                  <th>Patients</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredApartments.map((apt, idx) => (
                  <tr key={apt.id}>
                    <td>{idx + 1}</td>
                    <td style={{ fontWeight: 600 }}>{apt.department_type || "—"}</td>
                    <td>{apt.organization_name}</td>
                    <td>{apt.organization_type || "—"}</td>
                    <td>
                      {[apt.address, apt.city, apt.state].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td>{apt.transaction_owner || "—"}</td>
                    <td>{apt.primaria_account_manager || "—"}</td>
                    <td>{apt.patient_count}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setSelectedApartment(apt)}
                        style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                      >
                        <Eye size={14} /> View Patients
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Patient Details Modal */}
      {selectedApartment && (
        <div className="modal-overlay" style={{ zIndex: 100 }}>
          <div className="modal" style={{ maxWidth: 900 }}>
            <div className="modal-header">
              <h2>
                Patients in{" "}
                <span style={{ color: "#7c3aed" }}>{selectedApartment.organization_name}</span>
              </h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setSelectedApartment(null)}
              >
                ✕
              </button>
            </div>

            <div className="modal-body">
              <p style={{ marginBottom: 16, color: "#6b7280" }}>
                Department: <strong>{selectedApartment.department_type || "—"}</strong>{" "}
                | Primaria Account Manager:{" "}
                <strong>{selectedApartment.transaction_owner || "—"}</strong>{" "}
                | Transaction Owner:{" "}
                <strong>{selectedApartment.primaria_account_manager || "—"}</strong>
              </p>

              {selectedApartment.patients.length === 0 ? (
                <div className="empty-state">
                  No patients registered under this organization yet.
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>S.No</th>
                        <th>Client/Patient Name</th>
                        <th>Department</th>
                        <th>Employee Name</th>
                        <th className="text-right">Amount</th>
                        <th>Registration Date</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedApartment.patients.map((p, idx) => (
                        <tr key={p.id}>
                          <td>{idx + 1}</td>
                          <td style={{ fontWeight: 600 }}>{p.name}</td>
                          <td>{p.department}</td>
                          <td>{p.employee_name || "—"}</td>
                          <td className="text-right">{formatCurrency(p.amount)}</td>
                          <td>{p.registration_date || "—"}</td>
                          <td>
                            <span className="badge badge-income">{p.status}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedApartment(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}