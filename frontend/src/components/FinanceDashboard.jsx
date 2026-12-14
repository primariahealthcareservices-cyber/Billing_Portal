// frontend/src/components/FinanceDashboard.jsx
import React, { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { RotateCcw, Building2 } from "lucide-react";
import toast from "react-hot-toast";
import Navbar from "./Navbar.jsx";
import FilterBar from "./FilterBar.jsx";
import StatCards from "./StatCards.jsx";
import FinanceCharts from "./FinanceCharts.jsx";
import FinanceTable from "./FinanceTable.jsx";
import FinanceEntryForm from "./FinanceEntryForm.jsx";
import ApartmentManagerModal from "./ApartmentManagerModal";
import api from "../api/axios.js";

const PAGE_SIZE = 25;

const FIXED_COLUMN_DEPTS = ["caredx", "pcm", "everglades", "medtech", "it", "itsales"];

const SALARY_LABEL = "Salary & Payrolls";

const STANDARD_CATEGORIES = [
  SALARY_LABEL,
  "Corpus Fund",
  "Referrals & Deposits",
  "Products & Innovation",
  "General Operations",
  "Camps & Events",
  "Marketing & Promos",
  "Travel & Hospitality",
  "Miscellaneous",
];

const CAPITAL_FILTER = "Capital";

const categoryBtnStyle = {
  padding: "10px 12px",
  borderRadius: 8,
  fontSize: 13,
  minHeight: 40,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
  lineHeight: 1.2,
  whiteSpace: "normal",
  wordBreak: "break-word",
};

const fmtLocalDate = (d) => {
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
};

const firstOfMonth = () => {
  const d = new Date();
  return fmtLocalDate(new Date(d.getFullYear(), d.getMonth(), 1));
};
const todayStr = () => fmtLocalDate(new Date());

const buildPageNumbers = (current, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = [];
  if (current <= 4) {
    for (let i = 1; i <= 5; i++) pages.push(i);
    pages.push("…", total);
  } else if (current >= total - 3) {
    pages.push(1, "…");
    for (let i = total - 4; i <= total; i++) pages.push(i);
  } else {
    pages.push(1, "…", current - 1, current, current + 1, "…", total);
  }
  return pages;
};

export default function FinanceDashboard({ department, title, roleColor, onCopperBook }) {
  const apiBase = department.toLowerCase().replace(/\s/g, "");
  const supportsExcelImportExport = department === "PCM";

  const isCorporate = department === "Corporate" || department === "Corporate Management";
  const isAdministration =
    department === "Office Administration" ||
    department === "Administration" ||
    department === "Adminstrationfunctionalunit";

  const [startDate, setStartDate] = useState(firstOfMonth());
  const [endDate, setEndDate] = useState(todayStr());
  const [searchTerm, setSearchTerm] = useState("");

  const [quarter, setQuarter] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));

  const [typeFilter, setTypeFilter] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(null);

  const isSalaryCategory = selectedCategory === SALARY_LABEL;
  const showClientName = !isCorporate && !isAdministration && !isSalaryCategory;
  const showEmployeeName = isCorporate || isAdministration || isSalaryCategory;

  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);

  const [showApartmentModal, setShowApartmentModal] = useState(false);

  const fileInputRef = useRef(null);

  useEffect(() => {
    const y = parseInt(year, 10);
    if (isNaN(y)) return;

    const q = quarter === "" ? null : parseInt(quarter, 10);
    let start, end;

    if (q === null) {
      start = new Date(y, 0, 1);
      end = new Date(y, 11, 31);
    } else if (q === 1) {
      start = new Date(y, 0, 1); end = new Date(y, 2, 31);
    } else if (q === 2) {
      start = new Date(y, 3, 1); end = new Date(y, 5, 30);
    } else if (q === 3) {
      start = new Date(y, 6, 1); end = new Date(y, 8, 30);
    } else if (q === 4) {
      start = new Date(y, 9, 1); end = new Date(y, 11, 31);
    } else {
      return;
    }

    setStartDate(fmtLocalDate(start));
    setEndDate(fmtLocalDate(end));
  }, [quarter, year]);

  const fetchOptions = useCallback(async () => {
    try {
      const res = await api.get(`/${apiBase}/options`);
      setOptions(res.data);
    } catch {
      toast.error("Failed to load form options.");
    }
  }, [apiBase]);

  // ✅ FIX: add _t cache-buster
  const fetchData = useCallback(async (override) => {
    setLoading(true);
    try {
      const params = {
        start_date: override?.start_date ?? startDate,
        end_date: override?.end_date ?? endDate,
        _t: Date.now(), // ✅ cache-buster
      };
      if (searchTerm) params.search = searchTerm;
      if (typeFilter) params.entry_type = typeFilter;
      if (selectedCategory) params.category = selectedCategory;

      const [entriesRes, summaryRes] = await Promise.all([
        api.get(`/${apiBase}/entries`, { params }),
        api.get(`/${apiBase}/summary`, {
          params: {
            start_date: override?.start_date ?? startDate,
            end_date: override?.end_date ?? endDate,
            _t: Date.now(), // ✅ cache-buster
          },
        }),
      ]);
      setEntries(entriesRes.data.entries);
      setSummary(summaryRes.data);
    } catch (err) {
      toast.error("Failed to load finance data.");
    } finally {
      setLoading(false);
    }
  }, [apiBase, startDate, endDate, searchTerm, typeFilter, selectedCategory]);

  useEffect(() => { fetchOptions(); }, [fetchOptions]);
  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    setCurrentPage(1);
  }, [startDate, endDate, searchTerm, department, typeFilter, selectedCategory]);

  const incomeEntries = useMemo(() => entries.filter(e => e.entry_type === "Income"), [entries]);
  const expenseEntries = useMemo(() => entries.filter(e => e.entry_type === "Expenses"), [entries]);
  const capitalEntries = useMemo(() => entries.filter(e => e.entry_type === "Capital"), [entries]);

  const filteredEntries = useMemo(() => {
    if (typeFilter === "Income") return incomeEntries;
    if (typeFilter === "Expenses") return expenseEntries;
    if (typeFilter === "Capital") return capitalEntries;
    return entries;
  }, [entries, typeFilter, incomeEntries, expenseEntries, capitalEntries]);

  const totalEntries = filteredEntries.length;
  const totalPages = Math.max(1, Math.ceil(totalEntries / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageNumbers = buildPageNumbers(safePage, totalPages);
  const rangeStart = totalEntries === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, totalEntries);

  const paginatedEntries = useMemo(
    () =>
      filteredEntries
        .slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
        .map((e) =>
          e.exec_department
            ? { ...e, exec_department: e.exec_department_label || e.exec_department }
            : e
        ),
    [filteredEntries, safePage]
  );

  const rawEntryFor = (entry) => entries.find((e) => e.id === entry.id) || entry;

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const handleReset = () => {
    setStartDate(firstOfMonth());
    setEndDate(todayStr());
    setSearchTerm("");
    setQuarter("");
    setYear(String(new Date().getFullYear()));
    setTypeFilter("");
    setSelectedCategory(null);
    setCurrentPage(1);
  };

  const handleDelete = async (entry) => {
    if (!window.confirm(`Delete this ${entry.entry_type.toLowerCase()} entry dated ${entry.entry_date}?`)) return;
    try {
      await api.delete(`/${apiBase}/entries/${entry.id}`);
      toast.success("Entry deleted.");
      await fetchData(); // ✅ awaited
    } catch {
      toast.error("Failed to delete entry.");
    }
  };

  const handleExportCsv = () => {
    if (!filteredEntries.length) {
      toast.error("No entries to export.");
      return;
    }

    const headers = [
      "Date", "Type", "Category",
      ...(showEmployeeName ? ["Employee Name"] : []),
      ...(showClientName ? ["Client Name", "Client Place"] : []),
      "Generated By", "Revenue Type", "Payment Type", "Amount",
      "Purpose", "Remarks",
    ];

    const rows = filteredEntries.map((e) => [
      e.entry_date, e.entry_type, e.category,
      ...(showEmployeeName ? [e.employee_name || ""] : []),
      ...(showClientName ? [e.patient_name || "", e.patient_place || ""] : []),
      e.generated_by || "", e.revenue_type || "", e.payment_type || "", e.amount,
      e.purpose || "",
      (e.remarks || "").replace(/,/g, ";"),
    ]);

    const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${department}_Finance_${startDate}_to_${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = async () => {
    try {
      const res = await api.get(`/${apiBase}/export`, {
        params: { start_date: startDate, end_date: endDate },
        responseType: "blob",
      });
      const blob = new Blob([res.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${department}_Finance_${startDate}_to_${endDate}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Failed to export Excel file.");
    }
  };

  const handleExport = () => {
    if (supportsExcelImportExport) handleExportExcel();
    else handleExportCsv();
  };

  const handleImportClick = () => fileInputRef.current?.click();

  const handleImportFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setImporting(true);
    try {
      const res = await api.post(`/${apiBase}/import`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const { imported, errors } = res.data;
      if (imported > 0) toast.success(`Imported ${imported} entr${imported === 1 ? "y" : "ies"}.`);
      if (errors && errors.length) toast.error(`${errors.length} row(s) skipped — check the sheet formatting.`);
      await fetchData(); // ✅ awaited
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to import Excel file.");
    } finally {
      setImporting(false);
    }
  };

  const openNewEntry = () => { setEditingEntry(null); setFormOpen(true); };

  const openEditEntry = (entry) => {
    setEditingEntry(rawEntryFor(entry));
    setFormOpen(true);
  };

  // ✅ FIX: expose an awaited save handler that the form will call
  const handleSaved = async () => {
    await fetchData();
  };

  return (
    <div className="page">
      <Navbar title={title || `${department} Dashboard`} roleColor={roleColor || "#2563eb"} onCopperBook={onCopperBook} />
      <main className="page-main">
        <FilterBar
          startDate={startDate}
          endDate={endDate}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          quarter={quarter}
          year={year}
          onQuarterChange={setQuarter}
          onYearChange={setYear}
          onReset={handleReset}
          onExport={handleExport}
          onImportClick={handleImportClick}
          importing={importing}
          supportsImport={supportsExcelImportExport}
          extraActions={
            <button
              type="button"
              onClick={() => setShowApartmentModal(true)}
              className="btn btn-secondary"
              style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Building2 size={16} /> Add Apartments
            </button>
          }
        />

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xlsm"
          onChange={handleImportFileChange}
          style={{ display: "none" }}
        />

        {loading ? (
          <div className="card empty-state">Loading...</div>
        ) : (
          <>
            {summary && (
              <StatCards
                totalIncome={summary.total_income}
                totalExpenses={summary.total_expenses}
                totalCapital={summary.total_capital}
                profit={summary.profit}
                entryCount={summary.entry_count}
              />
            )}

            {summary && (
              <FinanceCharts
                trend={summary.trend || []}
                categoryBreakdown={summary.category_breakdown || []}
              />
            )}

            <div className="card" style={{ marginBottom: 16 }}>
              <p className="section-title" style={{ marginBottom: 12 }}>Categories</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 10 }}>
                <button
                  type="button"
                  className={`btn ${!selectedCategory && !typeFilter ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => { setSelectedCategory(null); setTypeFilter(""); }}
                  style={categoryBtnStyle}
                >
                  All Categories
                </button>
                {STANDARD_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`btn ${selectedCategory === cat ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setSelectedCategory(cat)}
                    style={categoryBtnStyle}
                  >
                    {cat}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => { setSelectedCategory(null); setTypeFilter(""); }}
                  style={{ ...categoryBtnStyle, gap: 6 }}
                  title="Clear category filter"
                >
                  <RotateCcw size={14} /> Clear
                </button>
              </div>
            </div>

            <div className="section-header">
              <p className="section-title">
                {department} — Transactions
                {typeFilter && ` — ${typeFilter}`}
                {selectedCategory && ` — ${selectedCategory}`}
              </p>
              <button type="button" onClick={openNewEntry} className="btn btn-primary">
                Add Entry
              </button>
            </div>

            {paginatedEntries.length === 0 ? (
              <div className="card empty-state">
                No entries found for the selected period.
              </div>
            ) : (
              <FinanceTable
                entries={paginatedEntries}
                currentDepartment={department}
                administrationView={isAdministration}
                showEmployeeName={showEmployeeName}
                showClientName={showClientName}
                onView={(e) => toast(e.purpose || "—")}
                onEdit={openEditEntry}
                onDelete={handleDelete}
              />
            )}

            {totalPages > 1 && (
              <div className="pagination" style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 16, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ display: "flex", alignItems: "center", marginRight: 8, color: "#6b7280", fontSize: 14 }}>
                  Showing {rangeStart}–{rangeEnd} of {totalEntries} entries
                </span>
                <button className="btn btn-secondary" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={safePage === 1}>Previous</button>
                {pageNumbers.map((p, idx) =>
                  p === "…" ? (
                    <span key={`e-${idx}`} style={{ padding: "0 4px" }}>…</span>
                  ) : (
                    <button
                      key={p}
                      className={`btn ${p === safePage ? "btn-primary" : "btn-secondary"}`}
                      onClick={() => setCurrentPage(p)}
                    >
                      {p}
                    </button>
                  )
                )}
                <button className="btn btn-secondary" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={safePage === totalPages}>Next</button>
              </div>
            )}
          </>
        )}
      </main>

      {/* ✅ FIX: await the save so the refetch always runs after the write */}
      <FinanceEntryForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
        editingEntry={editingEntry}
        department={department}
        options={options}
      />

      <ApartmentManagerModal
        open={showApartmentModal}
        onClose={() => setShowApartmentModal(false)}
        currentUserDepartment={department}
      />
    </div>
  );
}