// frontend/src/pages/dashboards/SuperAdminApartments.jsx
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Search, Building2, Briefcase } from "lucide-react";
import api from "../../api/axios.js";
import Navbar from "../../components/Navbar.jsx";

const DEPT_FILTER_OPTIONS = ["Care Dx", "MedTech", "PCM", "Pharmacy", "IT Services"];
const PER_PAGE = 20;
const FIRST_YEAR = 2024;

export default function SuperAdminApartments({ onBack }) {
  const [apartments, setApartments] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [page, setPage] = useState(1);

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

  // FIRST_YEAR up to next year, plus any other year found in the data
  const lastYear = new Date().getFullYear() + 1;
  const yearOptions = [...new Set([
    ...Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i),
    ...apartments.map((a) => a.year).filter(Boolean),
  ])].sort((a, b) => a - b);

  const filteredApartments = apartments.filter((a) => {
    if (yearFilter && String(a.year) !== yearFilter) return false;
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

  const totalPages = Math.max(1, Math.ceil(filteredApartments.length / PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const firstIndex = (currentPage - 1) * PER_PAGE;
  const pageRows = filteredApartments.slice(firstIndex, firstIndex + PER_PAGE);

  // Up to 5 page buttons around the current page
  const windowStart = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  const pageNumbers = Array.from(
    { length: Math.min(5, totalPages) },
    (_, i) => windowStart + i
  );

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

        {/* Summary Cards (Fixed Grid layout) */}
        {summary && (
          <div 
            className="stat-grid" 
            style={{ 
              display: "grid", 
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))", 
              gap: "24px", 
              marginBottom: 24,
              maxWidth: "800px" 
            }}
          >
            <div className="card stat-card">
              <div className="stat-icon stat-icon--capital"><Building2 size={22} /></div>
              <div>
                <p className="stat-label">Total Apartments</p>
                <p className="stat-value">{summary.total_apartments}</p>
                <p className="stat-sub">All departments</p>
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
        <div className="card" style={{ display: "flex", gap: 12, marginBottom: 8, alignItems: "center" }}>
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
              placeholder="Search by account name, department, address, manager, owner..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
              className="form-control"
              style={{ paddingLeft: 36 }}
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => { setDeptFilter(e.target.value); setPage(1); }}
            className="form-control"
            style={{ maxWidth: 200 }}
          >
            <option value="">All Departments</option>
            {DEPT_FILTER_OPTIONS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            value={yearFilter}
            onChange={(e) => { setYearFilter(e.target.value); setPage(1); }}
            className="form-control"
            style={{ maxWidth: 140 }}
            aria-label="Filter by year"
          >
            <option value="">All Years</option>
            {yearOptions.map((y) => (
              <option key={y} value={String(y)}>{y}</option>
            ))}
          </select>
        </div>

        {/* ✅ COUNT DISPLAY */}
        {!loading && (
          <div style={{ marginBottom: 16, fontSize: 13, color: "#6b7280", paddingLeft: 4 }}>
            Showing <strong>{filteredApartments.length ? `${firstIndex + 1}–${firstIndex + pageRows.length}` : 0}</strong> of <strong>{filteredApartments.length}</strong> organization{filteredApartments.length !== 1 ? "s" : ""}
            {searchTerm && ` (filtered by "${searchTerm}")`}
            {yearFilter && ` in ${yearFilter}`}
          </div>
        )}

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
                  <th>Account Name</th>
                  <th>Type</th>
                  <th>Year</th>
                  <th>Address</th>
                  <th>Primaria Account Manager</th>
                  <th>Transaction Owner</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((apt, idx) => (
                  <tr key={apt.id}>
                    <td>{firstIndex + idx + 1}</td>
                    <td style={{ fontWeight: 600 }}>{apt.department_type || "—"}</td>
                    <td>{apt.organization_name}</td>
                    <td>{apt.organization_type || "—"}</td>
                    <td>{apt.year || "—"}</td>
                    <td>
                      {[apt.address, apt.city, apt.state].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td>{apt.transaction_owner || "—"}</td>
                    <td>{apt.primaria_account_manager || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && totalPages > 1 && (
          <div
            className="pagination"
            style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 16, flexWrap: "wrap" }}
          >
            <button type="button" className="btn btn-secondary"
              onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1}>
              Previous
            </button>
            {pageNumbers.map((p) => (
              <button type="button" key={p}
                className={`btn ${p === currentPage ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setPage(p)}>
                {p}
              </button>
            ))}
            <button type="button" className="btn btn-secondary"
              onClick={() => setPage(currentPage + 1)} disabled={currentPage === totalPages}>
              Next
            </button>
            <span style={{ fontSize: 13, color: "#6b7280" }}>
              Page {currentPage} of {totalPages}
            </span>
          </div>
        )}
      </main>
    </div>
  );
}