// frontend/src/components/FinanceTable.jsx
import React, { useEffect, useState } from "react";
import { Eye, Pencil, Trash2 } from "lucide-react";
import RemarkCell, { remarkCellStyle } from "./RemarkCell.jsx";
import api from "../api/axios.js";

const SALARY_CAT = "Salaries Expenses";
const REFERRAL_CAT = "Referrals Expenses";

const LAB_LAYOUT_DEPTS = ["caredx"];
const FULL_LAYOUT_DEPTS = ["medtech", "it", "itsales", "pcm", "everglades", "dental"];

const formatCurrency = (value) => {
  const n = Number(value || 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", maximumFractionDigits: 0,
  }).format(n);
};

export const isSalaryEntry = (entry) => {
  if (!entry) return false;
  if (entry._isSalary || entry.is_salary || entry.isSalary) return true;
  const cat = (entry.category || "").toString().toLowerCase();
  return cat.includes("salar") || cat.includes("payroll");
};

export const isCorpusEntry = (entry) => {
  if (!entry) return false;
  if (entry._isCorpus) return true;
  const cat = (entry.category || "").toString().toLowerCase();
  return cat.includes("corpus");
};

export const getClientName = (entry) => {
  if (!entry) return "—";
  if (entry.client_name) return entry.client_name;
  if (entry.extra_data?.client_name) return entry.extra_data.client_name;
  if (entry.category === REFERRAL_CAT && entry.employee_name) return entry.employee_name;
  if (entry.employee_name) return entry.employee_name;
  if (entry.manual_apartment_name) return entry.manual_apartment_name;
  return "—";
};

export const getReferralName = (entry) => {
  if (!entry) return "—";
  const ex = entry.extra_data || {};
  const name = entry.referral_by || ex.referral_by || entry.referral_name || ex.referral_name || "";
  return (name || "").toString().trim() || "—";
};

// Any of these values means "no organization" → render as "Individual".
// Matches the canonicalised value EntryEditModal sends on save ("")
// plus any legacy values still in the DB from earlier bugs.
const INDIVIDUAL_ALIASES = new Set([
  "", "others", "others/individual", "individual", "—", "-",
]);

const isIndividualAlias = (v) => {
  if (v === null || v === undefined) return true;
  return INDIVIDUAL_ALIASES.has(String(v).trim().toLowerCase());
};

// Account name resolver: returns "Individual" when there is no
// organization, and normalises legacy "Others" values to "Individual"
// so the dashboard matches the edit modal.
export const getAccountName = (entry, accountNames = {}) => {
  if (!entry) return "Individual";

  const direct = [
    entry.apartment_name,
    entry.manual_apartment_name,
    entry.organization_name,
  ];
  for (const c of direct) {
    if (c && !isIndividualAlias(c)) return c;
  }

  if (entry.apartment_id != null) {
    const mapped = accountNames[entry.apartment_id];
    if (mapped && !isIndividualAlias(mapped)) return mapped;
  }

  return "Individual";
};

export const getReferralAmount = (entry) => {
  if (!entry) return null;
  const ex = entry.extra_data || {};
  const v = entry.referral_amount ?? ex.referral_amount;
  return v == null ? null : Number(v);
};

export const getReferralPaymentType = (entry) => {
  if (!entry) return null;
  const ex = entry.extra_data || {};
  return entry.referral_payment_type || ex.referral_payment_type || null;
};

const paymentBadgeStyle = {
  padding: "2px 8px", borderRadius: "12px", fontSize: "12px",
  fontWeight: 600, display: "inline-block",
};

const renderPaymentBadge = (pt) => {
  if (!pt) return "—";
  const palettes = {
    UPI: { backgroundColor: "#e0e7ff", color: "#3730a3" },
    Cash: { backgroundColor: "#dcfce7", color: "#166534" },
    Card: { backgroundColor: "#fee2e2", color: "#991b1b" },
    Cheque: { backgroundColor: "#fef3c7", color: "#92400e" },
    NEFT: { backgroundColor: "#dbeafe", color: "#1e40af" },
    Bank: { backgroundColor: "#ede9fe", color: "#5b21b6" },
  };
  return (
    <span style={{ ...paymentBadgeStyle, ...(palettes[pt] || { backgroundColor: "#f3f4f6", color: "#374151" }) }}>
      {pt}
    </span>
  );
};

export default function FinanceTable({
  entries = [], onView, onEdit, onDelete,
  showEmployeeName = true, showClientName = true,
  currentDepartment, administrationView = false, showMargin = false,
}) {
  const deptKey = String(currentDepartment || "").toLowerCase().replace(/\s/g, "");
  const isLabLayout = LAB_LAYOUT_DEPTS.includes(deptKey);
  const isFullLayout = FULL_LAYOUT_DEPTS.includes(deptKey);
  const showPatientTest = deptKey === "caredx";
  const typeBeforeClient = isFullLayout;

  const [accountNames, setAccountNames] = useState({});
  useEffect(() => {
    if (!isLabLayout && !isFullLayout) return;
    let cancelled = false;
    api.get("/apartments").then((res) => {
      if (cancelled) return;
      const list = res.data.apartments || [];
      setAccountNames(Object.fromEntries(list.map((a) => [a.id, a.organization_name])));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [isLabLayout, isFullLayout]);

  if (!entries.length) {
    return <div className="card empty-state">No entries found.</div>;
  }

  const hasSalary = isFullLayout || entries.some(isSalaryEntry);
  const showClient = isFullLayout || showClientName;

  const isAdministrationView =
    administrationView || currentDepartment === "Adminstrationfunctionalunit";

  const renderHeader = () => {
    if (isLabLayout) {
      return (
        <tr>
          <th>Date</th>
          {!showPatientTest && <th>Type</th>}
          {!showPatientTest && <th>Client Name</th>}
          {showPatientTest && <th>Patient Name</th>}
          {showPatientTest && <th>Test</th>}
          <th className="text-right">Total Paid</th>
          <th>Payment Type</th>
          <th>Account Name</th>
          <th>Account Manager</th>
          <th>Ref Name</th>
          <th className="text-right">Ref Fees Paid</th>
          {showMargin && <th className="text-right">Margin</th>}
          <th>Ref Fees Type</th>
          <th style={{ minWidth: remarkCellStyle.minWidth }}>Comments</th>
          <th className="text-right">Actions</th>
        </tr>
      );
    }

    if (isAdministrationView) {
      return (
        <tr>
          <th>Date</th>
          <th>Type</th>
          <th>Category</th>
          <th>Account Manager</th>
          <th className="text-right">Amount</th>
          <th>Payment Type</th>
          <th>Ref Name</th>
          <th>Comments</th>
          <th className="text-right">Actions</th>
        </tr>
      );
    }

    if (hasSalary) {
      return (
        <tr>
          <th>Date</th>
          {typeBeforeClient && <th>Type</th>}
          {showClient && <th>Client Name</th>}
          {!typeBeforeClient && <th>Type</th>}
          <th>Category</th>
          <th>Account Name</th>
          <th>Account Manager</th>
          <th className="text-right">Amount</th>
          <th>Payment Type</th>
          <th>Ref Name</th>
          <th className="text-right">Ref Fees Paid</th>
          {showMargin && <th className="text-right">Margin</th>}
          <th>Ref Fees Type</th>
          <th className="text-right">Salary</th>
          <th className="text-right">Allowance</th>
          <th>Comments</th>
          <th className="text-right">Actions</th>
        </tr>
      );
    }

    return (
      <tr>
        <th>Date</th>
        {showClientName && <th>Client Name</th>}
        <th>Type</th>
        <th>Category</th>
        {showEmployeeName && <th>Account Manager</th>}
        <th className="text-right">Amount</th>
        <th>Payment Type</th>
        <th>Comments</th>
        <th className="text-right">Actions</th>
      </tr>
    );
  };

  const renderRow = (entry, idx) => {
    const salary = isSalaryEntry(entry);

    const dateVal = entry.entry_date || entry.expense_date || "";
    const typeVal = entry.entry_type || (salary ? "Expenses" : "");
    const categoryVal = salary ? SALARY_CAT : entry.category || "—";
    const empName = entry.employee_name || entry.generated_by || "—";
    const clientVal = getClientName(entry);
    const referralNameVal = getReferralName(entry);
    const referralAmountVal = getReferralAmount(entry);
    const referralPaymentTypeVal = getReferralPaymentType(entry);
    const salaryAmt = salary ? entry.salary_amount : null;
    const allowanceAmt = salary ? entry.allowance_amount : null;
    const accountNameVal = getAccountName(entry, accountNames);

    // Margin = Amount - Ref Fees Paid. Salary and Corpus Fund rows have no margin.
    const marginCell = (amount, refFees) => showMargin && (
      <td className="text-right" style={{ fontWeight: 600 }}>
        {salary || isCorpusEntry(entry)
          ? "—"
          : formatCurrency(Number(amount || 0) - Number(refFees || 0))}
      </td>
    );

    const actionsCell = (
      <td className="text-right" style={{ whiteSpace: "nowrap" }}>
        {onView && (
          <button type="button" className="btn-icon" onClick={() => onView(entry)} title="View">
            <Eye size={15} />
          </button>
        )}
        {onEdit && (
          <button type="button" className="btn-icon" onClick={() => onEdit(entry)} title="Edit">
            <Pencil size={15} />
          </button>
        )}
        {onDelete && (
          <button type="button" className="btn-icon btn-icon--danger" onClick={() => onDelete(entry)} title="Delete">
            <Trash2 size={15} />
          </button>
        )}
        {!onView && !onEdit && !onDelete && <span style={{ opacity: 0.4 }}>—</span>}
      </td>
    );

    if (isLabLayout) {
      const ex = entry.extra_data || {};
      const testName = entry.test_name || ex.test_name || "—";
      const referralBy = entry.referral_by || ex.referral_by || "—";
      const referralAmount = entry.referral_amount != null ? entry.referral_amount : ex.referral_amount;
      const referralPaymentType = entry.referral_payment_type || ex.referral_payment_type;

      return (
        <tr key={`${entry.id ?? "row"}-${idx}`}>
          <td style={{ whiteSpace: "nowrap" }}>{dateVal}</td>
          {!showPatientTest && <td>{entry.entry_type || ""}</td>}
          {!showPatientTest && (
            <td>{entry.client_name || ex.client_name || entry.customer_name || "—"}</td>
          )}
          {showPatientTest && (
            <td>
              {entry.patient_name ||
                (entry.entry_type === "Income" ? entry.client_name : "") ||
                entry.customer_name || "—"}
            </td>
          )}
          {showPatientTest && <td>{testName}</td>}
          <td className="text-right" style={{ fontWeight: 600 }}>
            {formatCurrency(entry.amount ?? entry.total_amount_paid ?? entry.total_amount)}
          </td>
          <td>{renderPaymentBadge(entry.payment_type)}</td>
          <td>{accountNameVal}</td>
          <td>{entry.employee_name || "—"}</td>
          <td>{referralBy}</td>
          <td className="text-right">
            {referralAmount != null ? formatCurrency(referralAmount) : "—"}
          </td>
          {marginCell(entry.amount ?? entry.total_amount_paid ?? entry.total_amount, referralAmount)}
          <td>{renderPaymentBadge(referralPaymentType)}</td>
          <td style={remarkCellStyle}>
            <RemarkCell text={entry.remarks || entry.expense_details || ""} />
          </td>
          {actionsCell}
        </tr>
      );
    }

    if (isAdministrationView) {
      return (
        <tr key={entry.id ?? `row-${idx}`}>
          <td style={{ whiteSpace: "nowrap" }}>{dateVal}</td>
          <td>{typeVal}</td>
          <td>{categoryVal}</td>
          <td>{empName}</td>
          <td className="text-right" style={{ fontWeight: 600 }}>
            {formatCurrency(entry.amount)}
          </td>
          <td>{renderPaymentBadge(entry.payment_type)}</td>
          <td>{referralNameVal}</td>
          <td style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              title={entry.remarks || ""}>
            {entry.remarks || "—"}
          </td>
          {actionsCell}
        </tr>
      );
    }

    if (hasSalary) {
      return (
        <tr key={entry.id ?? `row-${idx}`}>
          <td style={{ whiteSpace: "nowrap" }}>{dateVal}</td>
          {typeBeforeClient && <td>{typeVal}</td>}
          {showClient && <td>{clientVal}</td>}
          {!typeBeforeClient && <td>{typeVal}</td>}
          <td>{categoryVal}</td>
          <td>{accountNameVal}</td>
          <td>{empName}</td>
          <td className="text-right" style={{ fontWeight: 600 }}>
            {formatCurrency(entry.amount)}
          </td>
          <td>{renderPaymentBadge(entry.payment_type)}</td>
          <td>{referralNameVal}</td>
          <td className="text-right">
            {referralAmountVal != null ? formatCurrency(referralAmountVal) : "—"}
          </td>
          {marginCell(entry.amount, referralAmountVal)}
          <td>{renderPaymentBadge(referralPaymentTypeVal)}</td>
          <td className="text-right">
            {salary && salaryAmt != null ? formatCurrency(salaryAmt) : "—"}
          </td>
          <td className="text-right">
            {salary && allowanceAmt != null ? formatCurrency(allowanceAmt) : "—"}
          </td>
          <td style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              title={entry.remarks || ""}>
            {entry.remarks || "—"}
          </td>
          {actionsCell}
        </tr>
      );
    }

    return (
      <tr key={entry.id ?? `row-${idx}`}>
        <td style={{ whiteSpace: "nowrap" }}>{dateVal}</td>
        {showClientName && <td>{clientVal}</td>}
        <td>{typeVal}</td>
        <td>{categoryVal}</td>
        {showEmployeeName && <td>{empName}</td>}
        <td className="text-right" style={{ fontWeight: 600 }}>
          {formatCurrency(entry.amount)}
        </td>
        <td>{renderPaymentBadge(entry.payment_type)}</td>
        <td style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            title={entry.remarks || ""}>
          {entry.remarks || "—"}
        </td>
        {actionsCell}
      </tr>
    );
  };

  return (
    <div className="card table-wrap">
      <table className="data-table">
        <thead>{renderHeader()}</thead>
        <tbody>{entries.map(renderRow)}</tbody>
      </table>
    </div>
  );
}