// frontend/src/components/FinanceEntryForm.jsx
import React, { useEffect, useState } from "react";
import { X, Plus, Trash2, FileText } from "lucide-react";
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

let itemKeyCounter = 0;
const nextItemKey = () => {
  itemKeyCounter += 1;
  return `item-${Date.now()}-${itemKeyCounter}`;
};

const emptyItem = () => ({
  _key: nextItemKey(),
  item_name: "",
  quantity: "1",
  unit_price: "",
});

const emptyEmployee = () => ({
  _key: nextItemKey(),
  exec_department: "",
  generated_by: "",
  employee_name: "",
  salary_amount: "",
  allowance_amount: "",
  total: 0,
  remarks: "",
});

const emptyCorpusRow = () => ({
  _key: nextItemKey(),
  exec_department: "",
  amount: "",
  purpose: "",
});

const formatCurrency = (value) => {
  const number = Number(value || 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(number);
};

const apiOrigin = (api.defaults.baseURL || "")
  .replace(/\/api\/?$/, "")
  .replace(/\/$/, "");

const invoiceHref = (entry) => {
  if (!entry?.invoice_url) return null;
  const token = localStorage.getItem("token");
  const tokenParam = token ? `?token=${encodeURIComponent(token)}` : "";
  if (entry.invoice_url.startsWith("http://") || entry.invoice_url.startsWith("https://")) {
    return `${entry.invoice_url}${entry.invoice_url.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;
  }
  return `${apiOrigin}${entry.invoice_url}${tokenParam}`;
};

const Star = () => <span style={{ color: "red" }}>*</span>;

const REQUIRE_ATTACHMENT = false;

const DEPARTMENTS_CONFIG = [
  { label: "Corporate Management", value: "Corporate" },
  { label: "Office Administration", value: "Adminstrationfunctionalunit" },
  { label: "CareDx", value: "Caredx" },
  { label: "IT Development", value: "IT" },
  { label: "IT Sales", value: "IT Sales" },
  { label: "MedTech", value: "MedTech" },
  { label: "PCM", value: "PCM" },
  { label: "Research Development", value: "ResearchDevelopment" },
  { label: "Dental", value: "Dental" },
  { label: "Everglades", value: "Everglades" },
];

const deptLabel = (value) =>
  DEPARTMENTS_CONFIG.find((d) => d.value === value)?.label || value;

const CAPITAL_CATEGORIES = [
  "Capital Equity",
  "Partner Contribution",
  "Asset Capitalization",
  "Reserve Fund Transfer",
  "Other Capital",
];

const DEFAULT_CAPITAL_CATEGORY = CAPITAL_CATEGORIES[0];

const ITEM_CATEGORIES = ["Products Expenses"];

const CORPUS_FUND = "Corpus Fund";

const PAYMENT_TYPES = ["UPI", "Cash", "Card", "Cheque", "NEFT", "Bank", "Others"];

const EVERGLADES_PAYMENT_TYPES = ["UPI", "Cash", "UPI+Cash", "Bank", "NEFT"];

// Departments (lower-case, no spaces) that use the patient / referral entry layout
const LAB_FORM_DEPTS = ["caredx", "pcm", "everglades", "it", "itsales"];

// ✅ NEW: every department that must show the Referral Name / Commission /
// Payment Type fields (optional) in the edit form.
const REFERRAL_FIELD_DEPTS = ["caredx", "pcm", "everglades", "it", "itsales", "medtech", "dental"];

const STANDARD_CATEGORY_FIELDS = {
  "Salaries Expenses": { showEmployeeName: true, showVehicleType: false, labelName: "Employee Name", showPurpose: true },
  "Referrals Expenses": { showEmployeeName: true, showVehicleType: false, labelName: "Employee Name", showPurpose: true },
  "Products Expenses": { showEmployeeName: true, showVehicleType: false, labelName: "Product / Item Name", showPurpose: true },
  "General Expenses": { showEmployeeName: true, showVehicleType: false, labelName: "Employee Name", showPurpose: true },
  "Camp Expenses": { showEmployeeName: true, showVehicleType: false, labelName: "Employee Name", showPurpose: true },
  "Marketing Expenses": { showEmployeeName: true, showVehicleType: false, labelName: "Employee Name", showPurpose: true },
  "Travel Expenses": { showEmployeeName: true, showVehicleType: true, labelName: "Employee Name", labelVehicle: "Travel Type", showPurpose: true },
  "Revenue Deposits": { showEmployeeName: true, showVehicleType: false, labelName: "Employee Name", showPurpose: true },
  "Miscellaneous": { showEmployeeName: true, showVehicleType: false, labelName: "Name / Item", showPurpose: true },
};

export default function FinanceEntryForm({
  open, onClose, onSaved, department, options, editingEntry,
}) {
  const apiBase = String(department || "").toLowerCase().replace(/\s/g, "");

  const isCorporate = department === "Corporate";
  const isMedTech = department === "MedTech";
  const isEverglades = department === "Everglades";
  const isCareDx = apiBase === "caredx";
  const hideOrganization = ["corporate", "adminstrationfunctionalunit"].includes(apiBase);

  const salaryCategoryName = options?.is_salary_category || "Salaries Expenses";
  const ledgerCategoryName = "Ledger";

  const createEmptyForm = () => ({
    entry_type: "Income",
    category: options?.categories?.Income?.[0] || "",
    sub_category: "",
    generated_by: "",
    revenue_type: options?.revenue_types?.[0] || "",
    patient_name: "",
    patient_place: "",
    client_name: "",
    gst_number: "",
    gst_tax_percent: "",
    tax_invoice_number: "",
    amount: "",
    payment_type: "",
    remarks: "",
    entry_date: today(),
    test_name: "",
    referral_by: "",
    referral_amount: "",
    referral_payment_type: "",
    exec_department: "",
    employee_name: "",
    salary_amount: "",
    allowance_amount: "",
    vehicle_type: "",
    team: "",
    purpose: "",
    extra_data: null,
  });

  const [form, setForm] = useState(createEmptyForm());
  const [customPaymentType, setCustomPaymentType] = useState("");
  const [otherCategory, setOtherCategory] = useState("");
  const [items, setItems] = useState([emptyItem()]);
  const [invoiceFile, setInvoiceFile] = useState(null);
  const [removeInvoice, setRemoveInvoice] = useState(false);
  const [saving, setSaving] = useState(false);
  const [employees, setEmployees] = useState([emptyEmployee()]);
  const [corpusRows, setCorpusRows] = useState([emptyCorpusRow()]);

  const [ledgerCustomer, setLedgerCustomer] = useState("");
  const [ledgerNewAmount, setLedgerNewAmount] = useState("");
  const [ledgerPaid, setLedgerPaid] = useState("");
  const [ledgerBalance, setLedgerBalance] = useState(0);
  const [ledgerHistory, setLedgerHistory] = useState([]);
  const [ledgerLoadingHistory, setLedgerLoadingHistory] = useState(false);
  const [ledgerOutstanding, setLedgerOutstanding] = useState(0);
  const [ledgerTotalAmount, setLedgerTotalAmount] = useState(0);

  const [clientSuggestions, setClientSuggestions] = useState([]);

  const [apartments, setApartments] = useState([]);
  const [apartmentsLoading, setApartmentsLoading] = useState(false);
  const [apartmentId, setApartmentId] = useState("");
  const [manualApartmentName, setManualApartmentName] = useState("");

  const isCapital = form.entry_type === "Capital";
  const isLegacyCorpusType = form.entry_type === CORPUS_FUND;
  const isCorpusFundExpense =
    form.entry_type === "Expenses" && form.category === CORPUS_FUND;
  const isCorpusFundType = isLegacyCorpusType || isCorpusFundExpense;

  const isEditingExisting =
    !!(editingEntry && editingEntry.id !== undefined && editingEntry.id !== null);

  const isLedger = (isMedTech || isEverglades) && form.category === ledgerCategoryName;
  const isSalaryCategory = form.category === salaryCategoryName;

  const paymentTypes = isEverglades ? EVERGLADES_PAYMENT_TYPES : PAYMENT_TYPES;

  const requireItemsForCategory = isMedTech && ITEM_CATEGORIES.includes(form.category);

  const isCorpusFundRestricted =
    form.category === CORPUS_FUND && !isCorporate;

  const isLabForm =
    LAB_FORM_DEPTS.includes(apiBase) &&
    !isCapital &&
    !isCorpusFundType &&
    !isCorpusFundRestricted &&
    !isLedger &&
    !isSalaryCategory;

  const showInvoiceField =
    !isCapital &&
    !isCorpusFundType &&
    !isCorpusFundRestricted &&
    !isLedger &&
    !isSalaryCategory &&
    !(isLabForm && isEverglades);

  const showManagerField =
    !isCapital && !isCorpusFundType && !isCorpusFundRestricted &&
    !isLedger && !isSalaryCategory;

  const isEditingSalaryEntry =
    isSalaryCategory && !!(editingEntry && editingEntry.id !== undefined && editingEntry.id !== null);

  const baseCategoryConfig = STANDARD_CATEGORY_FIELDS[form.category] || null;
  let categoryFieldConfig = baseCategoryConfig;

  if (isCorporate && form.category === "Miscellaneous" && baseCategoryConfig) {
    categoryFieldConfig = { ...baseCategoryConfig, showEmployeeName: false };
  }
  if (form.category === "Products Expenses" && !isCareDx && baseCategoryConfig) {
    categoryFieldConfig = { ...baseCategoryConfig, labelName: "Employee Name" };
  }

  const showCategoryFields =
    !isCapital &&
    !isCorpusFundType &&
    !isCorpusFundRestricted &&
    !isLedger &&
    !isSalaryCategory &&
    !isLabForm &&
    categoryFieldConfig;

  const showGstTaxField =
    !isLabForm &&
    !!options?.show_gst_tax &&
    (requireItemsForCategory || !showCategoryFields);
  const showTaxInvoiceField =
    !isLabForm &&
    !!options?.show_tax_invoice_number &&
    (requireItemsForCategory || !showCategoryFields);

  // ✅ NEW: departments that must show the Referral fields in *any* form path.
  const showReferralFields = REFERRAL_FIELD_DEPTS.includes(apiBase);

  const corpusDepartments = (
    options?.corpus_fund_departments ||
    (options?.exec_departments || []).filter((d) => d !== "Corporate")
  );

  const resetApartmentState = (entry) => {
    if (entry) {
      if (entry.apartment_id) {
        setApartmentId(String(entry.apartment_id));
        setManualApartmentName("");
      } else if (entry.manual_apartment_name) {
        setApartmentId("Others");
        setManualApartmentName(entry.manual_apartment_name);
      } else {
        setApartmentId("");
        setManualApartmentName("");
      }
    } else {
      setApartmentId("");
      setManualApartmentName("");
    }
  };

  const apartmentPayload = () => ({
    apartment_id: apartmentId === "Others" ? null : (apartmentId ? Number(apartmentId) : null),
    manual_apartment_name: apartmentId === "Others" ? manualApartmentName.trim() : null,
  });

  const validateApartment = () => {
    if (hideOrganization) return true;
    if (
      isEditingExisting &&
      !apartmentId &&
      !manualApartmentName &&
      editingEntry &&
      (editingEntry.apartment_id || editingEntry.manual_apartment_name)
    ) {
      return true;
    }
    if (!apartmentId) {
      toast.error("Please select an organization.");
      return false;
    }
    if (apartmentId === "Others" && !manualApartmentName.trim()) {
      toast.error("Please enter the organization / location name.");
      return false;
    }
    return true;
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setApartmentsLoading(true);
    api.get("/apartments")
      .then((res) => {
        if (!cancelled) {
          const list = res.data.apartments || [];
          setApartments(list);
          if (editingEntry) resetApartmentState(editingEntry);
        }
      })
      .catch(() => {
        if (!cancelled) toast.error("Failed to load organizations.");
      })
      .finally(() => {
        if (!cancelled) setApartmentsLoading(false);
      });
    return () => { cancelled = true; };
  }, [open, editingEntry]);

  useEffect(() => {
    if (!open) return;
    if (form.category === "Miscellaneous" && form.entry_type === "Income") {
      const fetchClients = async () => {
        try {
          const res = await api.get(`/${apiBase}/clients`);
          setClientSuggestions(res.data.clients || []);
        } catch { /* ignore */ }
      };
      fetchClients();
    }
  }, [form.category, form.entry_type, apiBase, open]);

  useEffect(() => {
    if (!open) return;
    setCorpusRows([emptyCorpusRow()]);

    const populateForm = (entry) => {
      const rawPt = entry.payment_type || "";
      if (isEverglades) {
        setForm((prev) => ({ ...prev, payment_type: rawPt }));
        setCustomPaymentType("");
      } else if (rawPt && !PAYMENT_TYPES.includes(rawPt)) {
        setForm((prev) => ({ ...prev, payment_type: "Others" }));
        setCustomPaymentType(rawPt);
      } else if (rawPt === "Others") {
        setForm((prev) => ({ ...prev, payment_type: "Others" }));
        setCustomPaymentType("");
      } else {
        setForm((prev) => ({ ...prev, payment_type: rawPt }));
        setCustomPaymentType("");
      }

      resetApartmentState(entry);

      if (entry.entry_type === "Capital") {
        setForm({
          entry_type: "Capital",
          category: entry.category || entry.fund_category || DEFAULT_CAPITAL_CATEGORY,
          sub_category: "Capital",
          generated_by: "",
          revenue_type: "",
          patient_name: "", patient_place: "",
          client_name: entry.client_name || "",
          gst_number: "", gst_tax_percent: "", tax_invoice_number: "",
          amount: entry.amount != null ? String(entry.amount) : "",
          payment_type: entry.payment_type || "",
          remarks: entry.remarks || "",
          entry_date: entry.entry_date || today(),
          exec_department: entry.exec_department || "",
          employee_name: "", salary_amount: "", allowance_amount: "",
          vehicle_type: "", team: "",
          purpose: entry.purpose || "",
          test_name: "",
          referral_by: "", referral_amount: "", referral_payment_type: "",
          extra_data: entry.extra_data || null,
        });
        setOtherCategory("");
        setItems([emptyItem()]);
        setEmployees([emptyEmployee()]);
        setInvoiceFile(null);
        setRemoveInvoice(false);
        return;
      }

      if (entry.entry_type === CORPUS_FUND) {
        setForm({
          entry_type: CORPUS_FUND,
          category: CORPUS_FUND,
          sub_category: "",
          generated_by: entry.generated_by || entry.employee_name || "",
          revenue_type: "",
          patient_name: "", patient_place: "",
          client_name: entry.client_name || "",
          gst_number: "", gst_tax_percent: "", tax_invoice_number: "",
          amount: entry.amount != null ? String(entry.amount) : "",
          payment_type: entry.payment_type || "",
          remarks: entry.remarks || "",
          entry_date: entry.entry_date || today(),
          exec_department: entry.exec_department || "",
          employee_name: entry.employee_name || "",
          salary_amount: "", allowance_amount: "",
          vehicle_type: "", team: "",
          purpose: entry.purpose || "",
          test_name: "",
          referral_by: "", referral_amount: "", referral_payment_type: "",
          extra_data: entry.extra_data || null,
        });
        setOtherCategory("");
        setItems([emptyItem()]);
        setEmployees([emptyEmployee()]);
        setInvoiceFile(null);
        setRemoveInvoice(false);
        return;
      }

      // unpack test_name / referral_* from extra_data when not present as columns
      const ex = entry.extra_data || {};
      setForm({
        entry_type: entry.entry_type || "Income",
        category: entry.category || "",
        sub_category: entry.sub_category || "",
        generated_by: entry.generated_by || "",
        revenue_type: entry.revenue_type || options?.revenue_types?.[0] || "",
        patient_name:
          entry.patient_name ||
          (isCareDx && entry.entry_type === "Income"
            ? entry.client_name || ""
            : ""),
        patient_place: entry.patient_place || "",
        client_name:
          entry.client_name ||
          (entry.category === "Referrals Expenses"
            ? (entry.employee_name || "")
            : ""),
        gst_number: entry.gst_number || "",
        gst_tax_percent: entry.gst_tax_percent != null ? String(entry.gst_tax_percent) : "",
        tax_invoice_number: entry.tax_invoice_number || "",
        amount: entry.amount != null ? String(entry.amount) : "",
        payment_type: entry.payment_type || "",
        remarks: entry.remarks || "",
        entry_date: entry.entry_date || today(),
        exec_department: entry.exec_department || "",
        employee_name: entry.employee_name || "",
        salary_amount: entry.salary_amount != null ? String(entry.salary_amount) : "",
        allowance_amount: entry.allowance_amount != null ? String(entry.allowance_amount) : "",
        vehicle_type: entry.vehicle_type || "",
        team: entry.team || "",
        purpose: entry.purpose || "",
        test_name: entry.test_name || ex.test_name || "",
        referral_by: entry.referral_by || ex.referral_by || "",
        referral_amount:
          entry.referral_amount != null
            ? String(entry.referral_amount)
            : (ex.referral_amount != null ? String(ex.referral_amount) : ""),
        referral_payment_type:
          entry.referral_payment_type || ex.referral_payment_type || "",
        extra_data: entry.extra_data || null,
      });
      setOtherCategory("");

      if (Array.isArray(entry.items) && entry.items.length > 0) {
        setItems(entry.items.map((item) => ({
          _key: nextItemKey(),
          item_name: item.item_name || "",
          quantity: String(item.quantity ?? "1"),
          unit_price: String(item.unit_price ?? ""),
        })));
      } else {
        setItems([emptyItem()]);
      }

      if (entry.category === salaryCategoryName) {
        setEmployees([{
          _key: nextItemKey(),
          exec_department: entry.exec_department || "",
          generated_by: entry.generated_by || "",
          employee_name: entry.employee_name || "",
          salary_amount: entry.salary_amount != null ? String(entry.salary_amount) : "",
          allowance_amount: entry.allowance_amount != null ? String(entry.allowance_amount) : "",
          total: (Number(entry.salary_amount) || 0) + (Number(entry.allowance_amount) || 0),
          remarks: entry.remarks || "",
        }]);
      } else {
        setEmployees([emptyEmployee()]);
      }

      if (entry._type === "ledger") {
        setLedgerCustomer(entry.customer_name || "");
        const total = entry.total_amount || 0;
        const paid = entry.paid || 0;
        setLedgerTotalAmount(total);
        setLedgerPaid(String(paid));
        setLedgerBalance(total - paid);
        setLedgerNewAmount("");
      } else {
        setLedgerCustomer("");
        setLedgerNewAmount("");
        setLedgerPaid("");
        setLedgerBalance(0);
        setLedgerHistory([]);
        setLedgerOutstanding(0);
        setLedgerTotalAmount(0);
      }

      setInvoiceFile(null);
      setRemoveInvoice(false);
    };

    if (editingEntry) {
      populateForm(editingEntry);
    } else {
      setForm(createEmptyForm());
      setCustomPaymentType("");
      setOtherCategory("");
      setItems([emptyItem()]);
      setEmployees([emptyEmployee()]);
      setLedgerCustomer("");
      setLedgerNewAmount("");
      setLedgerPaid("");
      setLedgerBalance(0);
      setLedgerHistory([]);
      setLedgerOutstanding(0);
      setLedgerTotalAmount(0);
      setInvoiceFile(null);
      setRemoveInvoice(false);
      resetApartmentState(null);
    }
  }, [editingEntry, open, options, salaryCategoryName]);

  useEffect(() => {
    if (!isLedger || !ledgerCustomer.trim()) {
      setLedgerHistory([]);
      setLedgerOutstanding(0);
      return;
    }
    const fetchHistory = async () => {
      setLedgerLoadingHistory(true);
      try {
        const res = await api.get(`/${apiBase}/ledger/history`, {
          params: { customer: ledgerCustomer.trim() },
        });
        const history = res.data.history || [];
        setLedgerHistory(history);
        if (history.length > 0) {
          const last = history[history.length - 1];
          setLedgerOutstanding(last.balance || 0);
        } else {
          setLedgerOutstanding(0);
        }
      } catch (err) {
        toast.error("Failed to fetch ledger history.");
      } finally {
        setLedgerLoadingHistory(false);
      }
    };
    fetchHistory();
  }, [isLedger, ledgerCustomer, apiBase]);

  useEffect(() => {
    if (isLedger) {
      const isEditingLedger = editingEntry && editingEntry._type === "ledger";
      if (isEditingLedger) {
        const total = ledgerTotalAmount;
        const paid = parseFloat(ledgerPaid) || 0;
        setLedgerBalance(total - paid);
      } else {
        const outstanding = ledgerOutstanding || 0;
        const newAmt = parseFloat(ledgerNewAmount) || 0;
        const paid = parseFloat(ledgerPaid) || 0;
        const total = outstanding + newAmt;
        setLedgerTotalAmount(total);
        setLedgerBalance(total - paid);
      }
    }
  }, [isLedger, ledgerOutstanding, ledgerNewAmount, ledgerPaid, ledgerTotalAmount, editingEntry]);

  if (!open || !options) return null;

  const categoryOptionsForType = form.entry_type === "Capital"
    ? (
        isEditingExisting &&
        form.category &&
        !CAPITAL_CATEGORIES.includes(form.category)
          ? [form.category, ...CAPITAL_CATEGORIES]
          : CAPITAL_CATEGORIES
      )
    : (options?.categories?.[form.entry_type] || []);

  // Keep an existing entry's category selectable even if it is no longer offered
  const categoryChoices =
    isEditingExisting && form.category && !categoryOptionsForType.includes(form.category)
      ? [form.category, ...categoryOptionsForType]
      : categoryOptionsForType;

  const revenueTypes = options?.revenue_types || [];

  const handleTypeChange = (event) => {
    const newType = event.target.value;

    if (newType === "Ledger") {
      setForm((prev) => ({
        ...prev,
        entry_type: "Ledger",
        category: "Ledger",
        sub_category: "Ledger",
      }));
      setOtherCategory("");
      setEmployees([emptyEmployee()]);
      setItems([emptyItem()]);
      setLedgerCustomer("");
      setLedgerNewAmount("");
      setLedgerPaid("");
      setLedgerBalance(0);
      setLedgerHistory([]);
      setLedgerOutstanding(0);
      setLedgerTotalAmount(0);
      setInvoiceFile(null);
      setRemoveInvoice(false);
      return;
    }

    if (newType === "Capital") {
      setForm((prev) => ({
        ...prev,
        entry_type: "Capital",
        category: DEFAULT_CAPITAL_CATEGORY,
        sub_category: "Capital",
        client_name: "",
        amount: "",
        payment_type: "",
        purpose: "",
        remarks: "",
        entry_date: prev.entry_date || today(),
      }));
      setOtherCategory("");
      setEmployees([emptyEmployee()]);
      setItems([emptyItem()]);
      return;
    }

    if (newType === CORPUS_FUND) {
      setForm((prev) => ({
        ...prev,
        entry_type: CORPUS_FUND,
        category: CORPUS_FUND,
        sub_category: "",
        client_name: "",
        amount: "",
        payment_type: "",
        purpose: "",
        remarks: "",
        exec_department: "",
        entry_date: prev.entry_date || today(),
      }));
      setOtherCategory("");
      setEmployees([emptyEmployee()]);
      setItems([emptyItem()]);
      setInvoiceFile(null);
      setRemoveInvoice(false);
      return;
    }

    const firstCategory = options?.categories?.[newType]?.[0] || "";
    setForm((prev) => ({
      ...prev,
      entry_type: newType,
      category: firstCategory,
      sub_category: "",
    }));
    setOtherCategory("");
    if (!isSalaryCategory) setEmployees([emptyEmployee()]);
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleCategoryChange = (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, category: value }));
    if (value !== salaryCategoryName) {
      setEmployees([emptyEmployee()]);
    } else {
      if (employees.length === 0) setEmployees([emptyEmployee()]);
    }
    if (value !== ledgerCategoryName) {
      setLedgerCustomer("");
      setLedgerNewAmount("");
      setLedgerPaid("");
      setLedgerBalance(0);
      setLedgerHistory([]);
      setLedgerOutstanding(0);
      setLedgerTotalAmount(0);
    }
  };

  const handleEmployeeChange = (key, field, value) => {
    setEmployees((prev) =>
      prev.map((emp) => {
        if (emp._key !== key) return emp;
        const updated = { ...emp, [field]: value };
        if (field === "salary_amount" || field === "allowance_amount") {
          const sal = parseFloat(updated.salary_amount) || 0;
          const allow = parseFloat(updated.allowance_amount) || 0;
          updated.total = sal + allow;
        }
        return updated;
      })
    );
  };

  const handleAddEmployee = () => setEmployees((prev) => [...prev, emptyEmployee()]);
  const handleRemoveEmployee = (key) => {
    if (employees.length === 1) {
      toast.error("At least one employee is required.");
      return;
    }
    setEmployees((prev) => prev.filter((emp) => emp._key !== key));
  };

  const handleCorpusRowChange = (key, field, value) => {
    setCorpusRows((prev) =>
      prev.map((row) => (row._key !== key ? row : { ...row, [field]: value }))
    );
  };
  const handleAddCorpusRow = () => setCorpusRows((prev) => [...prev, emptyCorpusRow()]);
  const handleRemoveCorpusRow = (key) => {
    if (corpusRows.length === 1) {
      toast.error("At least one department is required.");
      return;
    }
    setCorpusRows((prev) => prev.filter((row) => row._key !== key));
  };

  const handleItemChange = (key, field, value) => {
    setItems((prev) =>
      prev.map((item) => (item._key !== key ? item : { ...item, [field]: value }))
    );
  };
  const handleAddItem = () => setItems((prev) => [...prev, emptyItem()]);
  const handleRemoveItem = (key) => {
    if (items.length === 1) {
      toast.error("At least one item is required.");
      return;
    }
    setItems((prev) => prev.filter((item) => item._key !== key));
  };

  const salaryTotal = employees.reduce((sum, emp) => sum + (emp.total || 0), 0);
  const corpusTotal = corpusRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const itemsTotal = items.reduce((sum, item) => {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.unit_price) || 0;
    return sum + qty * price;
  }, 0);

  const baseAmount = isSalaryCategory
    ? salaryTotal
    : (requireItemsForCategory ? itemsTotal : (Number(form.amount) || 0));

  const gstTaxPercentValue = Number(form.gst_tax_percent) || 0;
  const gstTaxAmount = options?.show_gst_tax
    ? Number(((baseAmount * gstTaxPercentValue) / 100).toFixed(2))
    : 0;
  const grandTotal = Number((baseAmount + gstTaxAmount).toFixed(2));

  const handleInvoiceChange = (event) => {
    const file = event.target.files?.[0] || null;
    setInvoiceFile(file);
    setRemoveInvoice(false);
  };

  const getFinalPaymentType = () => {
    if (form.payment_type === "Others") {
      return customPaymentType.trim();
    }
    return form.payment_type;
  };

  const attachmentMissing = () =>
    REQUIRE_ATTACHMENT &&
    !invoiceFile &&
    !(editingEntry && editingEntry.invoice_url && !removeInvoice);

  const renderInvoiceField = () => {
    if (!showInvoiceField) return null;
    return (
      <div className="form-group">
        <label className="form-label">
          Upload File {REQUIRE_ATTACHMENT ? <Star /> : "(optional)"}
        </label>
        {editingEntry && editingEntry.invoice_url && !removeInvoice && (
          <div style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 10 }}>
            <a href={invoiceHref(editingEntry)} target="_blank" rel="noreferrer"
               className="btn btn-secondary"
               style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <FileText size={15} /> <span>View current file</span>
            </a>
            <button type="button" className="btn-icon btn-icon--danger"
                    onClick={() => setRemoveInvoice(true)} title="Remove file">
              <Trash2 size={15} />
            </button>
          </div>
        )}
        {removeInvoice && (
          <p className="text-muted" style={{ marginBottom: 8, fontSize: 13 }}>
            Current file will be removed when you save.
          </p>
        )}
        <input type="file"
               accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx,.xls,.xlsx,.csv"
               onChange={handleInvoiceChange} className="form-control" />
        <p className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>
          Accepted: PDF, Word, Excel, CSV, JPG, PNG, GIF, WEBP. Max 10 MB.
        </p>
      </div>
    );
  };

  const renderPaymentTypeField = (required = true) => {
    const list =
      form.payment_type &&
      form.payment_type !== "Others" &&
      !paymentTypes.includes(form.payment_type)
        ? [...paymentTypes, form.payment_type]
        : paymentTypes;
    return (
      <div className="form-group">
        <label className="form-label">
          Payment Type {required && <Star />}
        </label>
        <select name="payment_type" value={form.payment_type || ""}
                onChange={handleChange} className="form-control" required={required}>
          <option value="">Select payment type</option>
          {list.map((pt) => (
            <option key={pt} value={pt}>{pt}</option>
          ))}
        </select>
        {form.payment_type === "Others" && (
          <input type="text" value={customPaymentType}
                 onChange={(e) => setCustomPaymentType(e.target.value)}
                 placeholder="Enter custom payment type"
                 className="form-control" style={{ marginTop: 8 }} required={required} />
        )}
      </div>
    );
  };

  const renderApartmentField = () => {
    if (hideOrganization) {
      if (!showManagerField) return null;
      const managers =
        form.employee_name && !ACCOUNT_MANAGERS.includes(form.employee_name)
          ? [...ACCOUNT_MANAGERS, form.employee_name]
          : ACCOUNT_MANAGERS;

      return (
        <div className="form-group">
          <label className="form-label">Account Manager <Star /></label>
          <select name="employee_name" value={form.employee_name || ""}
                  onChange={handleChange} className="form-control" required>
            <option value="">Select account manager</option>
            {managers.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </div>
      );
    }
    const selectedValue = apartmentId ? String(apartmentId) : "";
    const accountLabel = isLabForm ? "Account Name" : "Select Organization name";
    if (apartmentsLoading) {
      return (
        <div className="form-group">
          <label className="form-label">{accountLabel} <Star /></label>
          <select className="form-control" disabled>
            <option>Loading organization data...</option>
          </select>
        </div>
      );
    }
    const isMissingFromList = selectedValue && selectedValue !== "Others" && !apartments.some(a => String(a.id) === selectedValue);

    return (
      <div className="form-group">
        <label className="form-label">{accountLabel} <Star /></label>
        <select
          value={selectedValue}
          onChange={(e) => {
            setApartmentId(e.target.value);
            if (e.target.value !== "Others") setManualApartmentName("");
            const picked = apartments.find((a) => String(a.id) === e.target.value);
            const manager = picked?.transaction_owner;
            setForm((prev) => ({
              ...prev,
              employee_name: manager && manager !== "—" ? manager : "",
            }));
          }}
          className="form-control"
          required
        >
          <option value="">
            {isLabForm ? "Select apartment / clinic / hospital / community" : "Select a saved organization"}
          </option>
          {isMissingFromList && (
             <option value={selectedValue}>
               Organization ID: {selectedValue} (Not in list)
             </option>
          )}
          {apartments.map((apt) => {
            const orgName = apt.organization_name || "—";
            const city = apt.city || "—";
            const dept = apt.department_type || apt.department || "—";
            const manager = apt.transaction_owner || "—";
            const owner = apt.primaria_account_manager || "—";
            return (
              <option key={apt.id} value={String(apt.id)}>
                {orgName} — {city} (Dept: {dept}, Account Manager: {manager}, Transaction Owner: {owner})
              </option>
            );
          })}
          <option value="Others">{isLabForm ? "Others / Individual" : "Others"}</option>
        </select>
        {apartmentId === "Others" && (
          <input type="text" value={manualApartmentName}
                 onChange={(e) => setManualApartmentName(e.target.value)}
                 placeholder="Organization / Location Name"
                 className="form-control" style={{ marginTop: 8 }} required />
        )}
        {showManagerField && (
          <div style={{ marginTop: 12 }}>
            <label className="form-label">Account Manager <Star /></label>
            <select name="employee_name" value={form.employee_name || ""}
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
        )}
      </div>
    );
  };

  const submitCapitalEntry = async () => {
    const capitalCategory = form.category || DEFAULT_CAPITAL_CATEGORY;
    if (!form.client_name.trim()) { toast.error("Name is required."); return; }
    if (!form.purpose.trim()) { toast.error("Purpose is required."); return; }
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) { toast.error("Enter a valid amount."); return; }
    if (!form.entry_date) { toast.error("Select the entry date."); return; }
    if (!form.payment_type) { toast.error("Select a payment type."); return; }
    if (form.payment_type === "Others" && !customPaymentType.trim()) {
      toast.error("Please enter the custom payment type."); return;
    }
    if (!form.remarks.trim()) { toast.error("Remarks are required."); return; }

    setSaving(true);
    try {
      const body = {
        entry_type: "Capital",
        category: capitalCategory,
        capital_category: capitalCategory,
        fund_category: capitalCategory,
        sub_category: "Capital",
        client_name: form.client_name.trim(),
        amount,
        payment_type: getFinalPaymentType(),
        purpose: form.purpose.trim(),
        remarks: form.remarks.trim(),
        entry_date: form.entry_date,
        ...apartmentPayload(),
      };
      const url = `/${apiBase}/entries`;
      if (editingEntry && editingEntry.id) {
        await api.put(`${url}/${editingEntry.id}`, body);
        toast.success("Capital entry updated.");
      } else {
        await api.post(url, body);
        toast.success("Capital entry added.");
      }
      if (typeof onSaved === "function") await onSaved();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to save Capital entry.");
    } finally { setSaving(false); }
  };

  const submitCorpusFundEntry = async () => {
    if (!form.entry_date) { toast.error("Select the entry date."); return; }
    const url = `/${apiBase}/entries`;

    if (isEditingExisting) {
      if (!form.exec_department) { toast.error("Select a department."); return; }
      if (!form.client_name.trim()) { toast.error("Client name is required."); return; }
      if (!(form.generated_by || "").trim()) { toast.error("Employee name is required."); return; }
      if (!form.purpose.trim()) { toast.error("Purpose is required."); return; }
      const amount = Number(form.amount);
      if (!Number.isFinite(amount) || amount <= 0) { toast.error("Enter a valid amount."); return; }
      if (!form.payment_type) { toast.error("Select a payment type."); return; }
      if (form.payment_type === "Others" && !customPaymentType.trim()) {
        toast.error("Please enter the custom payment type."); return;
      }
      if (!form.remarks.trim()) { toast.error("Remarks are required."); return; }

      setSaving(true);
      try {
        const empNameValue = (form.generated_by || form.employee_name || "").trim();
        const body = {
          entry_type: isCorpusFundExpense ? "Expenses" : CORPUS_FUND,
          category: CORPUS_FUND,
          exec_department: form.exec_department,
          client_name: form.client_name.trim(),
          generated_by: empNameValue,
          employee_name: empNameValue,
          amount,
          payment_type: getFinalPaymentType(),
          purpose: form.purpose.trim(),
          remarks: form.remarks.trim(),
          entry_date: form.entry_date,
          ...apartmentPayload(),
        };
        await api.put(`${url}/${editingEntry.id}`, body);
        toast.success("Corpus Fund entry updated.");
        if (typeof onSaved === "function") await onSaved();
        onClose();
      } catch (error) {
        const errs = error.response?.data?.errors;
        toast.error(
          Array.isArray(errs) ? errs.join(" ")
            : error.response?.data?.message || "Failed to update Corpus Fund entry."
        );
      } finally { setSaving(false); }
      return;
    }

    for (let i = 0; i < corpusRows.length; i += 1) {
      const row = corpusRows[i];
      const n = i + 1;
      if (!row.exec_department) { toast.error(`Row ${n}: select a department.`); return; }
      const amt = Number(row.amount);
      if (!Number.isFinite(amt) || amt <= 0) { toast.error(`Row ${n}: enter a valid amount.`); return; }
      if (!row.purpose.trim()) { toast.error(`Row ${n}: purpose is required.`); return; }
    }
    if (!form.client_name.trim()) { toast.error("Client name is required."); return; }
    if (!(form.generated_by || "").trim()) { toast.error("Employee name is required."); return; }
    if (!form.payment_type) { toast.error("Select a payment type."); return; }
    if (form.payment_type === "Others" && !customPaymentType.trim()) {
      toast.error("Please enter the custom payment type."); return;
    }
    if (!form.remarks.trim()) { toast.error("Remarks are required."); return; }

    setSaving(true);
    try {
      const empNameValue = (form.generated_by || form.employee_name || "").trim();
      const body = {
        entry_type: "Expenses",
        category: CORPUS_FUND,
        entry_date: form.entry_date,
        client_name: form.client_name.trim(),
        generated_by: empNameValue,
        employee_name: empNameValue,
        remarks: form.remarks.trim(),
        payment_type: getFinalPaymentType(),
        ...apartmentPayload(),
        entries: corpusRows.map((row) => ({
          exec_department: row.exec_department,
          amount: Number(row.amount),
          purpose: row.purpose.trim(),
          payment_type: getFinalPaymentType(),
        })),
      };
      const res = await api.post(url, body);
      toast.success(res.data?.message || "Corpus Fund entries added.");
      if (typeof onSaved === "function") await onSaved();
      onClose();
    } catch (error) {
      const errs = error.response?.data?.errors;
      toast.error(
        Array.isArray(errs) ? errs.join(" ")
          : error.response?.data?.message || "Failed to save Corpus Fund entries."
      );
    } finally { setSaving(false); }
  };

  const selectedApartment = apartments.find((a) => String(a.id) === String(apartmentId));
  const cityValue = selectedApartment?.city || form.patient_place || "";

  const submitLabEntry = async () => {
    const isIncome = form.entry_type === "Income" && !isEditingExisting;
    const patient = (form.patient_name || "").trim();
    const test = isCareDx ? (form.test_name || "").trim() : "";
    const manager = (form.employee_name || "").trim();
    const referral = (form.referral_by || "").trim();
    const commission = Number(form.referral_amount) || 0;
    const comments = (form.remarks || "").trim();
    const amount = Number(form.amount);
    const needsTravelType = form.category === "Travel Expenses";

    if (isCareDx && isIncome && !patient) { toast.error("Please enter the patient name."); return; }
    if (isCareDx && isIncome && !test) { toast.error("Please enter the test name."); return; }
    if (!Number.isFinite(amount) || amount <= 0) { toast.error("Please enter a valid total paid."); return; }
    if (!form.payment_type) { toast.error("Please select a payment type."); return; }
    if (form.payment_type === "Others" && !customPaymentType.trim()) {
      toast.error("Please enter the custom payment type."); return;
    }
    if (!isEditingExisting && !cityValue.trim()) { toast.error("Please enter the city / town."); return; }
    if (!manager) { toast.error("Please select the account manager."); return; }

    // ✅ NEW: referral fields are OPTIONAL for every department on this form.
    // Only validate that the commission is a non-negative number if it was typed.
    if (commission < 0) { toast.error("Referral commission cannot be negative."); return; }

    if (needsTravelType && !(form.vehicle_type || "").trim()) {
      toast.error("Please enter the travel type."); return;
    }
    if (options.show_generated_by && !(form.generated_by || "").trim()) {
      toast.error("Please enter Generated By."); return;
    }
    if (options.show_revenue_type && !form.revenue_type) {
      toast.error("Please select the revenue type."); return;
    }
    if (options.show_gst_number && !(form.gst_number || "").trim()) {
      toast.error("Please enter the GST Number."); return;
    }
    if (!comments) { toast.error("Please enter the comments."); return; }
    if (showInvoiceField && attachmentMissing()) { toast.error("Please upload the file."); return; }

    const accountName =
      apartmentId === "Others"
        ? manualApartmentName.trim()
        : selectedApartment?.organization_name || "";

    const extra_data = {
      test_name: form.test_name || null,
      referral_by: referral || null,
      referral_amount: commission,
      referral_payment_type: form.referral_payment_type || null,
    };

    const data = {
      entry_type: form.entry_type,
      category: form.category,
      entry_date: form.entry_date,
      patient_name: patient,
      patient_place: cityValue.trim(),
      client_name: (isCareDx ? patient : (form.client_name || "").trim()) || accountName,
      purpose: test || form.purpose || form.category,
      amount,
      payment_type: getFinalPaymentType(),
      employee_name: manager,
      referral_by: referral || null,
      referral_amount: commission,
      referral_payment_type: form.referral_payment_type || "",
      remarks: comments,
      extra_data: JSON.stringify(extra_data),
    };
    if (isCareDx) data.test_name = test;
    if (needsTravelType) data.vehicle_type = form.vehicle_type.trim();
    if (form.exec_department) data.exec_department = form.exec_department;
    if (options.show_generated_by) data.generated_by = form.generated_by.trim();
    if (options.show_revenue_type) data.revenue_type = form.revenue_type;
    if (options.show_gst_number) data.gst_number = form.gst_number.trim();

    let effectiveApartmentId = apartmentId;
    let effectiveManualName = manualApartmentName;
    if (isEditingExisting && !apartmentId && !manualApartmentName && editingEntry) {
      if (editingEntry.apartment_id) effectiveApartmentId = String(editingEntry.apartment_id);
      else if (editingEntry.manual_apartment_name) {
        effectiveApartmentId = "Others";
        effectiveManualName = editingEntry.manual_apartment_name;
      }
    }
    const apt = {
      apartment_id:
        effectiveApartmentId === "Others"
          ? null
          : effectiveApartmentId ? Number(effectiveApartmentId) : null,
      manual_apartment_name:
        effectiveApartmentId === "Others" ? effectiveManualName.trim() : null,
    };

    setSaving(true);
    try {
      let body = { ...data, ...apt };
      let config = {};
      if (isEverglades || options.show_invoice || invoiceFile || removeInvoice) {
        const fd = new FormData();
        Object.entries(body).forEach(([key, value]) => {
          if (value !== null && value !== undefined) fd.append(key, String(value));
        });
        if (invoiceFile) fd.append("invoice", invoiceFile);
        if (removeInvoice && isEditingExisting) fd.append("remove_invoice", "true");
        body = fd;
        config = { headers: { "Content-Type": "multipart/form-data" } };
      }

      const url = `/${apiBase}/entries`;
      if (isEditingExisting) {
        await api.put(`${url}/${editingEntry.id}`, body, config);
        toast.success("Entry updated successfully.");
      } else {
        await api.post(url, body, config);
        toast.success("Entry added successfully.");
      }
      if (typeof onSaved === "function") await onSaved();
      onClose();
    } catch (error) {
      const errs = error.response?.data?.errors;
      toast.error(
        Array.isArray(errs) ? errs.join(" ")
          : error.response?.data?.message || "Failed to save entry."
      );
    } finally { setSaving(false); }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!validateApartment()) return;

    if (isCapital) return submitCapitalEntry();

    if (isCorpusFundRestricted) {
      toast.error("Corpus Fund must be entered by Corporate Management only.");
      return;
    }

    if (isCorpusFundType) {
      if (!isCorporate) {
        toast.error("Corpus Fund must be entered by Corporate Management only.");
        return;
      }
      return submitCorpusFundEntry();
    }

    if (!form.entry_date) { toast.error("Please select the entry date."); return; }
    if (!form.category) { toast.error("Please select a category."); return; }

    if (isLabForm) return submitLabEntry();

    if (isLedger) {
      if (!ledgerCustomer.trim()) { toast.error("Customer name is required."); return; }
      const isEditingLedger = editingEntry && editingEntry._type === "ledger";
      if (!isEditingLedger && String(ledgerNewAmount).trim() === "") {
        toast.error("New amount is required (enter 0 to record only a payment)."); return;
      }
      let totalAmount;
      if (isEditingLedger) totalAmount = ledgerTotalAmount;
      else {
        const newAmt = parseFloat(ledgerNewAmount) || 0;
        totalAmount = ledgerOutstanding + newAmt;
      }
      if (String(ledgerPaid).trim() === "") {
        toast.error("Paid amount is required (enter 0 if nothing was paid)."); return;
      }
      if (totalAmount <= 0) { toast.error("Total amount must be > 0."); return; }
      const paid = parseFloat(ledgerPaid) || 0;
      if (!form.payment_type) {
        toast.error("Select a payment type."); return;
      }
      if (form.payment_type === "Others" && !customPaymentType.trim()) {
        toast.error("Please enter the custom payment type."); return;
      }
      if (!form.remarks.trim()) { toast.error("Remarks are required."); return; }
      if (attachmentMissing()) { toast.error("Please upload the invoice / attachment."); return; }

      setSaving(true);
      try {
        const useFormData = !!invoiceFile || removeInvoice;
        let body;
        let config = {};
        let effectiveApartmentId = apartmentId;
        let effectiveManualName = manualApartmentName;
        if (isEditingExisting && !apartmentId && !manualApartmentName && editingEntry) {
          if (editingEntry.apartment_id) effectiveApartmentId = String(editingEntry.apartment_id);
          else if (editingEntry.manual_apartment_name) {
            effectiveApartmentId = "Others";
            effectiveManualName = editingEntry.manual_apartment_name;
          }
        }
        const apt = {
          apartment_id:
            effectiveApartmentId === "Others"
              ? null
              : effectiveApartmentId ? Number(effectiveApartmentId) : null,
          manual_apartment_name:
            effectiveApartmentId === "Others" ? effectiveManualName.trim() : null,
        };
        if (useFormData) {
          const fd = new FormData();
          fd.append("entry_type", "Ledger");
          fd.append("category", "Ledger");
          fd.append("customer_name", ledgerCustomer.trim());
          fd.append("entry_date", form.entry_date);
          fd.append("total_amount", String(totalAmount));
          fd.append("paid", String(paid));
          fd.append("payment_type", getFinalPaymentType() || "");
          fd.append("remarks", form.remarks || "");
          if (apt.apartment_id != null) fd.append("apartment_id", String(apt.apartment_id));
          if (apt.manual_apartment_name) fd.append("manual_apartment_name", apt.manual_apartment_name);
          if (invoiceFile) fd.append("invoice", invoiceFile);
          if (removeInvoice) fd.append("remove_invoice", "true");
          body = fd;
          config = { headers: { "Content-Type": "multipart/form-data" } };
        } else {
          body = {
            entry_type: "Ledger",
            category: "Ledger",
            customer_name: ledgerCustomer.trim(),
            entry_date: form.entry_date,
            total_amount: totalAmount,
            paid,
            payment_type: getFinalPaymentType() || null,
            remarks: form.remarks || "",
            ...apt,
          };
        }
        const url = `/${apiBase}/entries`;
        if (editingEntry && editingEntry._type === "ledger") {
          await api.put(`${url}/${editingEntry.id}`, body, config);
          toast.success("Ledger entry updated.");
        } else {
          await api.post(url, body, config);
          toast.success("Ledger entry saved.");
        }
        setInvoiceFile(null);
        setRemoveInvoice(false);
        if (typeof onSaved === "function") await onSaved();
        onClose();
      } catch (err) {
        toast.error(err.response?.data?.message || "Failed to save ledger entry.");
      } finally { setSaving(false); }
      return;
    }

    if (isSalaryCategory && !isCorporate) {
      toast.error("Salaries must be entered by Corporate Management only.");
      return;
    }

    if (isSalaryCategory) {
      let valid = true;
      for (const emp of employees) {
        if (!emp.exec_department) { toast.error("Select a department for all employees."); valid = false; break; }
        if (!emp.employee_name.trim()) { toast.error("Enter employee name."); valid = false; break; }
        if (!(emp.generated_by || "").trim()) {
          toast.error(`Enter "Generated By" for ${emp.employee_name}.`); valid = false; break;
        }
        if (String(emp.salary_amount).trim() === "") {
          toast.error(`Enter Salary for ${emp.employee_name} (0 if none).`); valid = false; break;
        }
        if (String(emp.allowance_amount).trim() === "") {
          toast.error(`Enter TADA for ${emp.employee_name} (0 if none).`); valid = false; break;
        }
        const sal = parseFloat(emp.salary_amount) || 0;
        const allow = parseFloat(emp.allowance_amount) || 0;
        if (sal <= 0 && allow <= 0) {
          toast.error(`For ${emp.employee_name || "employee"}, at least one of Salary or TADA must be > 0.`);
          valid = false; break;
        }
        if (!(emp.remarks || "").trim()) {
          toast.error(`Enter remarks for ${emp.employee_name}.`); valid = false; break;
        }
      }
      if (!valid) return;
      if (!form.payment_type) { toast.error("Select a payment type."); return; }
      if (form.payment_type === "Others" && !customPaymentType.trim()) {
        toast.error("Please enter the custom payment type."); return;
      }
      return submitSalaryEntries();
    }

    if (showCategoryFields) {
      if (categoryFieldConfig.showVehicleType && !form.vehicle_type.trim()) {
        toast.error(`Please enter ${categoryFieldConfig.labelVehicle || "vehicle type"}.`); return;
      }
      if (categoryFieldConfig.showPurpose && !form.purpose.trim()) {
        toast.error("Please enter the purpose."); return;
      }
      if (!form.remarks.trim()) {
        toast.error("Please enter the remarks."); return;
      }
    }

    if (showManagerField && !(form.employee_name || "").trim()) {
      toast.error("Please select the account manager."); return;
    }

    const clientNameRequired =
      options.show_client_name || form.category === "Referrals Expenses";
    if (clientNameRequired && !form.client_name.trim()) {
      toast.error("Please enter the client name."); return;
    }
    if (options.show_gst_number && !form.gst_number.trim()) {
      toast.error("Please enter the GST Number."); return;
    }
    if (options.show_generated_by && !form.generated_by.trim()) {
      toast.error("Please enter the employee name (Generated By)."); return;
    }
    if (options.show_revenue_type && !form.revenue_type) {
      toast.error("Please select the revenue type."); return;
    }

    if (!showCategoryFields) {
      if (options.show_patient_fields && !form.patient_name.trim()) {
        toast.error("Please enter the patient name."); return;
      }
      if (options.show_patient_fields && !form.patient_place.trim()) {
        toast.error("Please enter the patient place."); return;
      }
      if (!form.remarks.trim()) {
        toast.error("Please enter the remarks."); return;
      }
    }

    if (showGstTaxField && String(form.gst_tax_percent).trim() === "") {
      toast.error("Please enter the GST Tax (%)."); return;
    }
    if (showTaxInvoiceField && !form.tax_invoice_number.trim()) {
      toast.error("Please enter the Tax Invoice Number."); return;
    }

    let cleanItems = [];
    if (requireItemsForCategory) {
      for (let i = 0; i < items.length; i += 1) {
        const it = items[i];
        const n = i + 1;
        if (!it.item_name.trim()) { toast.error(`Item ${n}: enter the item name.`); return; }
        const qty = Number(it.quantity);
        if (!Number.isFinite(qty) || qty <= 0) { toast.error(`Item ${n}: enter a valid quantity.`); return; }
        const price = Number(it.unit_price);
        if (String(it.unit_price).trim() === "" || !Number.isFinite(price) || price <= 0) {
          toast.error(`Item ${n}: enter a valid unit price.`); return;
        }
      }
      cleanItems = items.map((item) => ({
        item_name: item.item_name.trim(),
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price),
      }));
    } else {
      const amount = Number(form.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        toast.error("Please enter a valid amount."); return;
      }
    }

    if (!form.payment_type) { toast.error("Please select a payment type."); return; }
    if (form.payment_type === "Others" && !customPaymentType.trim()) {
      toast.error("Please enter the custom payment type."); return;
    }
    if (showInvoiceField && attachmentMissing()) {
      toast.error("Please upload the file."); return;
    }

    submitSingleEntry(cleanItems);
  };

  const submitSingleEntry = async (cleanItems) => {
    setSaving(true);
    try {
      let body;
      let config = {};

      let effectiveApartmentId = apartmentId;
      let effectiveManualName = manualApartmentName;
      if (isEditingExisting && !apartmentId && !manualApartmentName && editingEntry) {
        if (editingEntry.apartment_id) effectiveApartmentId = String(editingEntry.apartment_id);
        else if (editingEntry.manual_apartment_name) {
          effectiveApartmentId = "Others";
          effectiveManualName = editingEntry.manual_apartment_name;
        }
      }
      const apt = {
        apartment_id:
          effectiveApartmentId === "Others"
            ? null
            : effectiveApartmentId ? Number(effectiveApartmentId) : null,
        manual_apartment_name:
          effectiveApartmentId === "Others" ? effectiveManualName.trim() : null,
      };

      let itemsTotalCalc = 0;
      if (cleanItems && cleanItems.length > 0) {
        itemsTotalCalc = cleanItems.reduce(
          (sum, item) => sum + item.quantity * item.unit_price, 0
        );
      }

      const isEditing =
        editingEntry && editingEntry.id !== undefined && editingEntry.id !== null;
      const useFormData = options.show_invoice || !!invoiceFile || removeInvoice;

      // ✅ NEW: pack the referral fields into extra_data so the backend
      // persists them for MedTech, Dental and any other department using
      // this code path. Fields stay optional — blank values are omitted.
      const referralPayload = {};
      if ((form.referral_by || "").trim()) {
        referralPayload.referral_by = form.referral_by.trim();
      }
      if (String(form.referral_amount || "").trim() !== "") {
        referralPayload.referral_amount = Number(form.referral_amount) || 0;
      }
      if ((form.referral_payment_type || "").trim()) {
        referralPayload.referral_payment_type = form.referral_payment_type.trim();
      }
      const extraDataJSON =
        Object.keys(referralPayload).length > 0
          ? JSON.stringify(referralPayload)
          : null;

      if (useFormData) {
        const formData = new FormData();
        Object.keys(form).forEach((key) => {
          if (form[key] !== null && form[key] !== undefined && form[key] !== "") {
            formData.append(key, form[key]);
          }
        });
        formData.set("payment_type", getFinalPaymentType() || "");
        if (apt.apartment_id != null) {
          formData.set("apartment_id", String(apt.apartment_id));
        }
        if (apt.manual_apartment_name) {
          formData.set("manual_apartment_name", apt.manual_apartment_name);
        }
        if (showCategoryFields) {
          formData.set("employee_name", form.employee_name || "");
          formData.set("purpose", form.purpose || "");
          formData.set("vehicle_type", form.vehicle_type || "");
          formData.set("exec_department", form.exec_department || "");
        }
        if (requireItemsForCategory) {
          formData.set("items", JSON.stringify(cleanItems || []));
          formData.set("amount", String(itemsTotalCalc));
        } else {
          formData.delete("amount");
          formData.set("amount", String(parseFloat(form.amount) || 0));
        }
        if (showGstTaxField && form.gst_tax_percent) {
          formData.set("gst_tax_percent", String(parseFloat(form.gst_tax_percent) || 0));
        } else {
          formData.delete("gst_tax_percent");
        }
        if (extraDataJSON) formData.set("extra_data", extraDataJSON);
        if (invoiceFile) formData.append("invoice", invoiceFile);
        if (removeInvoice && isEditing) formData.append("remove_invoice", "true");
        body = formData;
        config = { headers: { "Content-Type": "multipart/form-data" } };
      } else {
        body = { ...form, ...apt };
        body.amount = requireItemsForCategory ? itemsTotalCalc : (parseFloat(form.amount) || 0);
        body.payment_type = getFinalPaymentType() || null;
        if (showCategoryFields) {
          body.employee_name = form.employee_name || null;
          body.purpose = form.purpose || null;
          body.vehicle_type = form.vehicle_type || null;
          body.exec_department = form.exec_department || null;
        }
        body.gst_tax_percent = showGstTaxField && form.gst_tax_percent ? parseFloat(form.gst_tax_percent) : null;
        body.gst_tax_amount = showGstTaxField && form.gst_tax_percent ? gstTaxAmount : null;
        if (!options.show_generated_by) delete body.generated_by;
        if (!options.show_revenue_type) delete body.revenue_type;
        if (!options.show_patient_fields) {
          delete body.patient_name;
          delete body.patient_place;
        }
        if (!options.show_client_name && form.category !== "Referrals Expenses") {
          delete body.client_name;
        }
        if (!options.show_gst_number) delete body.gst_number;
        if (!options.show_tax_invoice_number) delete body.tax_invoice_number;
        if (requireItemsForCategory) {
          body.items = cleanItems || [];
        } else {
          delete body.items;
        }
        if (extraDataJSON) {
          body.extra_data = extraDataJSON;
        }
        // The top-level referral fields aren't persisted by the API; they're
        // only meaningful inside extra_data now.
        delete body.referral_by;
        delete body.referral_amount;
        delete body.referral_payment_type;
        if (removeInvoice && isEditing) body.remove_invoice = "true";
      }

      const url = `/${apiBase}/entries`;
      if (isEditing) {
        await api.put(`${url}/${editingEntry.id}`, body, config);
        toast.success("Entry updated successfully.");
      } else {
        await api.post(url, body, config);
        toast.success("Entry added successfully.");
      }
      setInvoiceFile(null);
      setRemoveInvoice(false);
      if (typeof onSaved === "function") await onSaved();
      onClose();
    } catch (error) {
      const responseData = error.response?.data;
      if (responseData?.errors && Array.isArray(responseData.errors) && responseData.errors.length > 0) {
        console.error("Server Error Details:", responseData.errors[0]);
        toast.error(responseData.errors[0]);
      } else {
        console.error("Server Error Details:", responseData);
        toast.error(responseData?.message || "Something went wrong while saving the entry.");
      }
    } finally { setSaving(false); }
  };

  const submitSalaryEntries = async () => {
    setSaving(true);
    try {
      const isEditing = editingEntry && editingEntry.id !== undefined && editingEntry.id !== null;
      const url = `/${apiBase}/entries`;
      const apt = apartmentPayload();

      if (isEditing) {
        const emp = employees[0] || emptyEmployee();
        const salaryAmount = parseFloat(emp.salary_amount) || 0;
        const allowanceAmount = parseFloat(emp.allowance_amount) || 0;
        const body = {
          entry_type: "Expenses",
          category: salaryCategoryName,
          exec_department: emp.exec_department,
          generated_by: emp.generated_by,
          employee_name: emp.employee_name.trim(),
          salary_amount: salaryAmount,
          allowance_amount: allowanceAmount,
          amount: salaryAmount + allowanceAmount,
          payment_type: getFinalPaymentType() || null,
          remarks: emp.remarks || "",
          entry_date: form.entry_date,
          ...apt,
        };
        await api.put(`${url}/${editingEntry.id}`, body);
        toast.success("Entry updated successfully.");
      } else {
        const payload = {
          ...apt,
          entries: employees.map((emp) => ({
            exec_department: emp.exec_department,
            generated_by: emp.generated_by,
            employee_name: emp.employee_name.trim(),
            salary_amount: parseFloat(emp.salary_amount) || 0,
            allowance_amount: parseFloat(emp.allowance_amount) || 0,
            payment_type: getFinalPaymentType() || null,
            remarks: emp.remarks || "",
            entry_date: form.entry_date,
          })),
        };
        await api.post(url, payload);
        toast.success(`Added ${payload.entries.length} salary entries.`);
      }
      if (typeof onSaved === "function") await onSaved();
      onClose();
    } catch (error) {
      const errors = error.response?.data?.errors;
      const message = Array.isArray(errors)
        ? errors.join(" ")
        : error.response?.data?.message || "Failed to save salary entries.";
      toast.error(message);
    } finally { setSaving(false); }
  };

  const renderCapitalFields = () => (
    <>
      <div className="form-group">
        <label className="form-label">Name <Star /></label>
        <input name="client_name" value={form.client_name || ""} onChange={handleChange}
               placeholder="Enter name of person, organization, or source"
               className="form-control" required />
      </div>
      <div className="form-row">
        <div className="form-group">
          <label className="form-label">Amount (₹) <Star /></label>
          <input type="number" step="0.01" min="0" name="amount" value={form.amount}
                 onChange={handleChange} placeholder="0.00" className="form-control" required />
        </div>
        <div className="form-group">
          <label className="form-label">Date <Star /></label>
          <input type="date" name="entry_date" value={form.entry_date} onChange={handleChange}
                 className="form-control" required />
        </div>
        {renderPaymentTypeField(true)}
      </div>
      <div className="form-group">
        <label className="form-label">Purpose <Star /></label>
        <textarea name="purpose" value={form.purpose || ""} onChange={handleChange} rows={3}
                  placeholder="Reason or purpose" className="form-control" required />
      </div>
      <div className="form-group">
        <label className="form-label">Remarks <Star /></label>
        <textarea name="remarks" value={form.remarks} onChange={handleChange} rows={2}
                  placeholder="Remarks (required)" className="form-control" required />
      </div>
    </>
  );

  const infoBoxStyle = {
    fontSize: 12, color: "#1d4ed8", background: "#eff6ff",
    border: "1px solid #bfdbfe", borderRadius: 6,
    padding: "8px 10px", marginTop: 8,
  };

  const renderCorpusFundFields = () => {
    if (isEditingExisting) {
      const targetLabel = deptLabel(form.exec_department);
      return (
        <>
          <div className="form-group">
            <label className="form-label">Department <Star /></label>
            <select name="exec_department" value={form.exec_department || ""}
                    onChange={handleChange} className="form-control" required>
              <option value="">Select Department</option>
              {corpusDepartments.map((key) => (
                <option key={key} value={key}>{deptLabel(key)}</option>
              ))}
            </select>
            {form.exec_department && (
              <p style={infoBoxStyle}>
                ℹ️ Updating this also updates <b>{targetLabel} → Corpus Fund</b>.
              </p>
            )}
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Client Name <Star /></label>
              <input name="client_name" value={form.client_name || ""} onChange={handleChange}
                     placeholder="Enter the client name" className="form-control" required />
            </div>
            <div className="form-group">
              <label className="form-label">Employee Name <Star /></label>
              <input name="generated_by" value={form.generated_by || ""} onChange={handleChange}
                     placeholder="Enter employee name" className="form-control" required />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Amount (₹) <Star /></label>
              <input type="number" step="0.01" min="0" name="amount" value={form.amount}
                     onChange={handleChange} placeholder="0.00" className="form-control" required />
            </div>
            <div className="form-group">
              <label className="form-label">Date <Star /></label>
              <input type="date" name="entry_date" value={form.entry_date} onChange={handleChange}
                     className="form-control" required />
            </div>
            {renderPaymentTypeField(true)}
          </div>
          <div className="form-group">
            <label className="form-label">Purpose <Star /></label>
            <input name="purpose" value={form.purpose || ""} onChange={handleChange}
                   placeholder="e.g. Corpus allocation for R&D expansion"
                   className="form-control" required />
          </div>
          <div className="form-group">
            <label className="form-label">Remarks <Star /></label>
            <textarea name="remarks" value={form.remarks || ""} onChange={handleChange} rows={2}
                      placeholder="Remarks (required)" className="form-control" required />
          </div>
        </>
      );
    }

    return (
      <>
        <div className="form-group">
          <label className="form-label">Split Corpus Fund by Department</label>
          {corpusRows.map((row, idx) => (
            <div key={row._key}
                 style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 12,
                          marginBottom: 12, position: "relative" }}>
              <div className="form-row">
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">Department <Star /></label>
                  <select value={row.exec_department}
                          onChange={(e) => handleCorpusRowChange(row._key, "exec_department", e.target.value)}
                          className="form-control" required>
                    <option value="">Select Department</option>
                    {corpusDepartments.map((key) => (
                      <option key={key} value={key}>{deptLabel(key)}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">Amount (₹) <Star /></label>
                  <input type="number" step="0.01" min="0" value={row.amount}
                         onChange={(e) => handleCorpusRowChange(row._key, "amount", e.target.value)}
                         placeholder="0.00" className="form-control" required />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Purpose <Star /></label>
                <input value={row.purpose}
                       onChange={(e) => handleCorpusRowChange(row._key, "purpose", e.target.value)}
                       placeholder="e.g. Corpus allocation for R&D expansion"
                       className="form-control" required />
              </div>
              {row.exec_department && (
                <p style={{ ...infoBoxStyle, marginTop: 0 }}>
                  ℹ️ Counted in <b>Corporate → Expenses</b> and posted to{" "}
                  <b>{deptLabel(row.exec_department)} → Corpus Fund</b>.
                </p>
              )}
              {corpusRows.length > 1 && (
                <button type="button" className="btn-icon btn-icon--danger"
                        onClick={() => handleRemoveCorpusRow(row._key)}
                        style={{ position: "absolute", top: 8, right: 8 }}
                        title={`Remove row ${idx + 1}`}>
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
          <button type="button" onClick={handleAddCorpusRow} className="btn btn-secondary"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Plus size={15} /> Add Department
          </button>
          <div style={{ marginTop: 12, textAlign: "right", fontWeight: "bold" }}>
            Total Corpus Fund: {formatCurrency(corpusTotal)}
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Client Name <Star /></label>
            <input name="client_name" value={form.client_name || ""} onChange={handleChange}
                   placeholder="Enter the client name" className="form-control" required />
          </div>
          <div className="form-group">
            <label className="form-label">Employee Name <Star /></label>
            <input name="generated_by" value={form.generated_by || ""} onChange={handleChange}
                   placeholder="Enter employee name" className="form-control" required />
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Date <Star /></label>
            <input type="date" name="entry_date" value={form.entry_date} onChange={handleChange}
                   className="form-control" required />
          </div>
          {renderPaymentTypeField(true)}
        </div>

        <div className="form-group">
          <label className="form-label">Remarks <Star /></label>
          <textarea name="remarks" value={form.remarks || ""} onChange={handleChange} rows={2}
                    placeholder="Remarks (applies to all rows, required)" className="form-control" required />
        </div>
      </>
    );
  };

  // ✅ NEW: shared Referral field block, used by every form path where the
  // department needs optional referral columns. `compact` keeps it inline
  // with the surrounding fields (used by the standard / category layouts).
  const renderReferralFields = () => (
    <>
      <div className="form-row">
        <div className="form-group" style={{ flex: 1 }}>
          <label className="form-label">Referral Name (optional)</label>
          <input name="referral_by" value={form.referral_by || ""} onChange={handleChange}
                 placeholder="Name of referrer" className="form-control" />
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label className="form-label">Referral Commission (₹) (optional)</label>
          <input type="number" step="0.01" min="0" name="referral_amount"
                 value={form.referral_amount || ""} onChange={handleChange}
                 placeholder="0.00" className="form-control" />
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">Referral Payment Type (optional)</label>
        <select name="referral_payment_type" value={form.referral_payment_type || ""}
                onChange={handleChange} className="form-control">
          <option value="">Select payment type</option>
          {paymentTypes.filter((pt) => pt !== "Others").map((pt) => (
            <option key={pt} value={pt}>{pt}</option>
          ))}
        </select>
      </div>
    </>
  );

  const renderLabFields = () => {
    const isIncome = form.entry_type === "Income" && !isEditingExisting;
    const req = isIncome ? <Star /> : "(optional)";
    const cityFromAccount = !!selectedApartment?.city;

    return (
      <>
        <div className="form-group">
          <label className="form-label">Date <Star /></label>
          <input type="date" name="entry_date" value={form.entry_date}
                 onChange={handleChange} className="form-control" required />
        </div>

        {!isCareDx && (
          <div className="form-group">
            <label className="form-label">Client Name <Star /></label>
            <input name="client_name" value={form.client_name || ""} onChange={handleChange}
                   placeholder="Enter client name" className="form-control" required />
          </div>
        )}

        {isCareDx && (
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Patient Name {req}</label>
              <input name="patient_name" value={form.patient_name || ""} onChange={handleChange}
                     placeholder="First and last name, or initial" className="form-control"
                     required={isIncome} />
            </div>
            <div className="form-group">
              <label className="form-label">Test {req}</label>
              <input name="test_name" value={form.test_name || ""} onChange={handleChange}
                     placeholder="e.g. HLA Typing" className="form-control" required={isIncome} />
            </div>
          </div>
        )}

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Total Paid (₹) <Star /></label>
            <input type="number" step="0.01" min="0" name="amount" value={form.amount}
                   onChange={handleChange} placeholder="0.00" className="form-control" required />
          </div>
          {renderPaymentTypeField(true)}
        </div>

        {renderApartmentField()}

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">City / Town {isEditingExisting ? "(optional)" : <Star />}</label>
            <input name="patient_place" value={cityValue} onChange={handleChange}
                   readOnly={cityFromAccount} placeholder="e.g. Guntur"
                   className="form-control" required={!isEditingExisting} />
          </div>
        </div>

        {/* ✅ OPTIONAL: referral fields are no longer required for any dept. */}
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Referral Name (optional)</label>
            <input name="referral_by" value={form.referral_by || ""} onChange={handleChange}
                   placeholder="Name of referrer" className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label">Referral Commission (₹) (optional)</label>
            <input type="number" step="0.01" min="0" name="referral_amount"
                   value={form.referral_amount || ""} onChange={handleChange}
                   placeholder="0.00" className="form-control" />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Referral Payment Type (optional)</label>
          <select name="referral_payment_type" value={form.referral_payment_type || ""}
                  onChange={handleChange} className="form-control">
            <option value="">Select payment type</option>
            {paymentTypes.filter((pt) => pt !== "Others").map((pt) => (
              <option key={pt} value={pt}>{pt}</option>
            ))}
          </select>
        </div>

        {form.category === "Travel Expenses" && (
          <div className="form-group">
            <label className="form-label">Travel Type <Star /></label>
            <input name="vehicle_type" value={form.vehicle_type || ""} onChange={handleChange}
                   placeholder="e.g. Car, Bike, Cab" className="form-control" required />
          </div>
        )}

        {options.show_generated_by && (
          <div className="form-group">
            <label className="form-label">Generated By <Star /></label>
            <input name="generated_by" value={form.generated_by || ""} onChange={handleChange}
                   className="form-control" required />
          </div>
        )}
        {options.show_revenue_type && (
          <div className="form-group">
            <label className="form-label">Revenue Type <Star /></label>
            <select name="revenue_type" value={form.revenue_type}
                    onChange={handleChange} className="form-control" required>
              {revenueTypes.map((rt) => (<option key={rt} value={rt}>{rt}</option>))}
            </select>
          </div>
        )}
        {options.show_gst_number && (
          <div className="form-group">
            <label className="form-label">GST Number <Star /></label>
            <input name="gst_number" value={form.gst_number || ""} onChange={handleChange}
                   placeholder="e.g. 22AAAAA0000A1Z5" className="form-control" required />
          </div>
        )}

        <div className="form-group">
          <label className="form-label">Comments <Star /></label>
          <textarea name="remarks" value={form.remarks || ""} onChange={handleChange} rows={3}
                    placeholder="Comments (required)" className="form-control" required />
        </div>

        {renderInvoiceField()}
      </>
    );
  };

  const renderStandardFields = () => (
    <>
      {options.show_client_name && (
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Client Name <Star /></label>
            <input name="client_name" value={form.client_name} onChange={handleChange}
                   placeholder="Enter the client name" className="form-control" required />
          </div>
          {options.show_gst_number && (
            <div className="form-group">
              <label className="form-label">GST Number <Star /></label>
              <input name="gst_number" value={form.gst_number} onChange={handleChange}
                     placeholder="e.g. 22AAAAA0000A1Z5" className="form-control" required />
            </div>
          )}
        </div>
      )}

      {(options.show_gst_tax || options.show_tax_invoice_number) && (
        <div className="form-row">
          {options.show_gst_tax && (
            <div className="form-group">
              <label className="form-label">GST Tax (%) <Star /></label>
              <input type="number" min="0" max="100" step="0.01" name="gst_tax_percent"
                     value={form.gst_tax_percent} onChange={handleChange}
                     placeholder="e.g. 18" className="form-control" required />
            </div>
          )}
          {options.show_tax_invoice_number && (
            <div className="form-group">
              <label className="form-label">Tax Invoice Number <Star /></label>
              <input name="tax_invoice_number" value={form.tax_invoice_number}
                     onChange={handleChange} placeholder="e.g. INV-2026-0142"
                     className="form-control" required />
            </div>
          )}
        </div>
      )}

      {options.show_patient_fields && (
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Patient Name <Star /></label>
            <input name="patient_name" value={form.patient_name} onChange={handleChange}
                   placeholder="e.g. Ramesh Kumar" className="form-control" required />
          </div>
          <div className="form-group">
            <label className="form-label">Patient Place <Star /></label>
            <input name="patient_place" value={form.patient_place} onChange={handleChange}
                   placeholder="e.g. Guntur" className="form-control" required />
          </div>
        </div>
      )}

      {(options.show_generated_by || options.show_revenue_type) && (
        <div className="form-row">
          {options.show_generated_by && (
            <div className="form-group">
              <label className="form-label">Generated By <Star /></label>
              <input name="generated_by" value={form.generated_by} onChange={handleChange}
                     placeholder="e.g. John Mathew" className="form-control" required />
            </div>
          )}
          {options.show_revenue_type && (
            <div className="form-group">
              <label className="form-label">Revenue Type <Star /></label>
              <select name="revenue_type" value={form.revenue_type}
                      onChange={handleChange} className="form-control" required>
                {revenueTypes.map((rt) => (<option key={rt} value={rt}>{rt}</option>))}
              </select>
            </div>
          )}
        </div>
      )}

      {options.show_gst_number && !options.show_client_name && (
        <div className="form-group">
          <label className="form-label">GST Number <Star /></label>
          <input name="gst_number" value={form.gst_number} onChange={handleChange}
                 placeholder="e.g. 22AAAAA0000A1Z5" className="form-control" required />
        </div>
      )}

      {showReferralFields && renderReferralFields()}

      {renderInvoiceField()}

      <div className="form-group">
        <label className="form-label">Remarks <Star /></label>
        <textarea name="remarks" value={form.remarks} onChange={handleChange} rows={3}
                  placeholder="Notes about this entry (required)" className="form-control" required />
      </div>
    </>
  );

  const renderCategoryFields = () => {
    if (!showCategoryFields) return null;
    const config = categoryFieldConfig;
    const isReferrals = form.category === "Referrals Expenses";

    return (
      <>
        {isReferrals && (
          <div className="form-group">
            <label className="form-label">Client Name <Star /></label>
            <input
              name="client_name"
              value={form.client_name || ""}
              onChange={handleChange}
              placeholder="Enter client name"
              className="form-control"
              required
            />
          </div>
        )}

        {config.showVehicleType && (
          <div className="form-group">
            <label className="form-label">{config.labelVehicle || "Vehicle Type"} <Star /></label>
            <input
              name="vehicle_type"
              value={form.vehicle_type || ""}
              onChange={handleChange}
              placeholder="e.g. Car, Bike, Cab"
              className="form-control"
              required
            />
          </div>
        )}

        <div className="form-row">
          {options.show_client_name && !isReferrals && (
            <div className="form-group">
              <label className="form-label">Client Name <Star /></label>
              <input
                name="client_name"
                value={form.client_name || ""}
                onChange={handleChange}
                placeholder="Enter the client name"
                className="form-control"
                required
              />
            </div>
          )}
          {options.show_gst_number && (
            <div className="form-group">
              <label className="form-label">GST Number <Star /></label>
              <input
                name="gst_number"
                value={form.gst_number || ""}
                onChange={handleChange}
                placeholder="e.g. 22AAAAA0000A1Z5"
                className="form-control"
                required
              />
            </div>
          )}
        </div>

        {options.show_generated_by && (
          <div className="form-group">
            <label className="form-label">Generated By <Star /></label>
            <input
              name="generated_by"
              value={form.generated_by || ""}
              onChange={handleChange}
              placeholder="Enter employee name"
              className="form-control"
              required
            />
          </div>
        )}

        {options.show_revenue_type && (
          <div className="form-group">
            <label className="form-label">Revenue Type <Star /></label>
            <select
              name="revenue_type"
              value={form.revenue_type}
              onChange={handleChange}
              className="form-control"
              required
            >
              {revenueTypes.map((rt) => (
                <option key={rt} value={rt}>{rt}</option>
              ))}
            </select>
          </div>
        )}

        {config.showPurpose && (
          <div className="form-group">
            <label className="form-label">Purpose <Star /></label>
            <input
              name="purpose"
              value={form.purpose || ""}
              onChange={handleChange}
              placeholder="Brief purpose"
              className="form-control"
              required
            />
          </div>
        )}

        {/* ✅ NEW: optional referral fields for MedTech / Dental (and any
            other department using the category-based layout). */}
        {showReferralFields && renderReferralFields()}

        <div className="form-group">
          <label className="form-label">Remarks <Star /></label>
          <textarea
            name="remarks"
            value={form.remarks || ""}
            onChange={handleChange}
            rows={3}
            placeholder="Detailed remarks (required)"
            className="form-control"
            required
          />
        </div>

        {renderInvoiceField()}
      </>
    );
  };

  const renderLedgerFields = () => {
    const isEditingLedger = editingEntry && editingEntry._type === "ledger";

    let enhancedHistory = [];
    let prevBalance = 0;
    for (const entry of ledgerHistory) {
      const total = entry.total_amount || 0;
      const paid = entry.paid || 0;
      const balance = entry.balance || 0;
      const debit = Math.max(0, total - prevBalance);
      const credit = paid;
      let particulars = "—";
      if (debit > 0 && credit > 0) particulars = "Sale & Payment";
      else if (debit > 0) particulars = "Sale";
      else if (credit > 0) particulars = "Payment";
      enhancedHistory.push({ ...entry, debit, credit, particulars });
      prevBalance = balance;
    }

    return (
      <>
        <div className="form-group">
          <label className="form-label">Customer Name <Star /></label>
          <input type="text" value={ledgerCustomer}
                 onChange={(e) => setLedgerCustomer(e.target.value)}
                 placeholder="Enter customer name" className="form-control" required />
        </div>

        {ledgerCustomer.trim() && (
          <div className="form-group">
            <p style={{ fontSize: "0.9rem", color: "#6b7280", marginBottom: 4 }}>
              Outstanding Balance: <strong>{formatCurrency(ledgerOutstanding)}</strong>
            </p>
            {ledgerLoadingHistory ? (
              <p>Loading history...</p>
            ) : ledgerHistory.length > 0 ? (
              <div style={{ maxHeight: "200px", overflowY: "auto",
                            border: "1px solid #e5e7eb", borderRadius: "4px", padding: "8px" }}>
                <table style={{ width: "100%", fontSize: "0.85rem", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid #d1d5db" }}>
                      <th style={{ textAlign: "left", padding: "4px 8px" }}>Date</th>
                      <th style={{ textAlign: "left", padding: "4px 8px" }}>Particulars</th>
                      <th style={{ textAlign: "right", padding: "4px 8px" }}>Debit (₹)</th>
                      <th style={{ textAlign: "right", padding: "4px 8px" }}>Credit (₹)</th>
                      <th style={{ textAlign: "right", padding: "4px 8px" }}>Balance (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enhancedHistory.map((entry) => (
                      <tr key={entry.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                        <td style={{ padding: "4px 8px" }}>{entry.entry_date}</td>
                        <td style={{ padding: "4px 8px" }}>{entry.particulars}</td>
                        <td style={{ textAlign: "right", padding: "4px 8px" }}>{entry.debit > 0 ? formatCurrency(entry.debit) : "—"}</td>
                        <td style={{ textAlign: "right", padding: "4px 8px" }}>{entry.credit > 0 ? formatCurrency(entry.credit) : "—"}</td>
                        <td style={{ textAlign: "right", fontWeight: 600, padding: "4px 8px" }}>{formatCurrency(entry.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={{ fontSize: "0.85rem", color: "#9ca3af" }}>No previous transactions.</p>
            )}
          </div>
        )}

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">
              {isEditingLedger ? "Total Amount (₹)" : "New Amount to Add (₹)"} <Star />
            </label>
            <input type="number" step="0.01" min="0"
                   value={isEditingLedger ? ledgerTotalAmount : ledgerNewAmount}
                   onChange={(e) => {
                     if (isEditingLedger) {
                       const val = parseFloat(e.target.value) || 0;
                       setLedgerTotalAmount(val);
                       const paid = parseFloat(ledgerPaid) || 0;
                       setLedgerBalance(val - paid);
                     } else {
                       setLedgerNewAmount(e.target.value);
                     }
                   }}
                   placeholder="0.00" className="form-control" required />
          </div>
          <div className="form-group">
            <label className="form-label">Paid (₹) <Star /></label>
            <input type="number" step="0.01" min="0" value={ledgerPaid}
                   onChange={(e) => {
                     const paid = parseFloat(e.target.value) || 0;
                     setLedgerPaid(e.target.value);
                     if (isEditingLedger) setLedgerBalance(ledgerTotalAmount - paid);
                     else {
                       const total = ledgerOutstanding + (parseFloat(ledgerNewAmount) || 0);
                       setLedgerBalance(total - paid);
                     }
                   }}
                   placeholder="0.00" className="form-control" required />
          </div>
          {renderPaymentTypeField(true)}
        </div>

        {!isEditingLedger && (
          <div className="form-group">
            <label className="form-label">Total Amount (auto-calculated)</label>
            <input type="text" value={formatCurrency(ledgerTotalAmount)} disabled
                   className="form-control" style={{ backgroundColor: "#f3f4f6" }} />
          </div>
        )}

        <div className="form-group">
          <label className="form-label">Balance (auto-calculated)</label>
          <input type="text" value={formatCurrency(ledgerBalance)} disabled
                 className="form-control" style={{ backgroundColor: "#f3f4f6" }} />
        </div>

        <div className="form-group">
          <label className="form-label">Date <Star /></label>
          <input type="date" name="entry_date" value={form.entry_date}
                 onChange={handleChange} className="form-control" required />
        </div>

        <div className="form-group">
          <label className="form-label">Remarks <Star /></label>
          <textarea name="remarks" value={form.remarks} onChange={handleChange} rows={2}
                    placeholder="Remarks (required)" className="form-control" required />
        </div>

        <div className="form-group">
          <label className="form-label">
            Invoice / Attachment {REQUIRE_ATTACHMENT ? <Star /> : "(optional)"}
          </label>
          {isEditingLedger && editingEntry.invoice_url && !removeInvoice && (
            <div style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 10 }}>
              <a href={invoiceHref(editingEntry)} target="_blank" rel="noreferrer"
                 className="btn btn-secondary"
                 style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <FileText size={15} /> <span>View current invoice</span>
              </a>
              <button type="button" className="btn-icon btn-icon--danger"
                      onClick={() => setRemoveInvoice(true)} title="Remove invoice">
                <Trash2 size={15} />
              </button>
            </div>
          )}
          {removeInvoice && (
            <p className="text-muted" style={{ marginBottom: 8, fontSize: 13 }}>
              Current invoice will be removed when you save.
            </p>
          )}
          <input type="file"
                 accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx,.xls,.xlsx,.csv"
                 onChange={handleInvoiceChange} className="form-control" />
        </div>

        <div style={{ marginTop: 12, background: "#f0f9ff", padding: "8px", borderRadius: "4px" }}>
          <p style={{ fontSize: "0.9rem" }}>
            <strong>Note:</strong> To add new amount, enter the amount in "New Amount to Add".
            To record a payment, set "New Amount" to 0 and enter the paid amount.
            Enter 0 in "Paid" if nothing has been paid yet.
          </p>
        </div>
      </>
    );
  };

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <h2>{editingEntry ? "Edit Finance Entry" : "New Finance Entry"}</h2>
          <button type="button" onClick={onClose} className="modal-close" aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <div className="form-group">
            <label className="form-label">Department</label>
            <input value={department || ""} disabled className="form-control" />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Type <Star /></label>
              <select name="entry_type" value={form.entry_type} onChange={handleTypeChange}
                      className="form-control" required>
                {(options.entry_types || [])
                  .filter((type) => isCorporate || type !== "Capital")
                  .map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
              </select>
            </div>
            {!isLegacyCorpusType && (
              <div className="form-group">
                <label className="form-label">Category <Star /></label>
                {form.entry_type === "Ledger" ? (
                  <input value="Ledger" disabled className="form-control" />
                ) : (
                  <select name="category" value={form.category} onChange={handleCategoryChange}
                          className="form-control" required
                          disabled={isEditingExisting && isCorpusFundExpense && isCorporate}>
                    {categoryChoices.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {!isLabForm && renderApartmentField()}

          {isCorpusFundRestricted && (
            <div className="alert alert-info"
                 style={{ background: "#f0f0ff", padding: "12px", borderRadius: "8px", marginBottom: "12px" }}>
              <strong>⚠️ Corpus Fund must be entered by Corporate Management only.</strong>
              <p style={{ marginTop: "4px", fontSize: "0.9rem" }}>
                Please use the Corporate Management dashboard to add corpus fund records.
              </p>
            </div>
          )}

          {isCapital && renderCapitalFields()}

          {isCorpusFundType && isCorporate && !isCorpusFundRestricted && renderCorpusFundFields()}

          {!isCapital && !isCorpusFundType && !isCorpusFundRestricted && requireItemsForCategory && (
            <div className="form-group">
              <label className="form-label">Items <Star /></label>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {items.map((item) => {
                  const lineTotal = (Number(item.quantity) || 0) * (Number(item.unit_price) || 0);
                  return (
                    <div key={item._key}
                         style={{ display: "grid", gridTemplateColumns: "1fr 90px 120px 100px 32px",
                                  gap: 8, alignItems: "center" }}>
                      <input value={item.item_name}
                             onChange={(e) => handleItemChange(item._key, "item_name", e.target.value)}
                             placeholder="Item name *" className="form-control" required />
                      <input type="number" min="0" step="0.01" value={item.quantity}
                             onChange={(e) => handleItemChange(item._key, "quantity", e.target.value)}
                             placeholder="Qty *" className="form-control" required />
                      <input type="number" min="0" step="0.01" value={item.unit_price}
                             onChange={(e) => handleItemChange(item._key, "unit_price", e.target.value)}
                             placeholder="Unit price *" className="form-control" required />
                      <span style={{ textAlign: "right", fontWeight: 600, fontSize: 13 }}>
                        {formatCurrency(lineTotal)}
                      </span>
                      <button type="button" className="btn-icon btn-icon--danger"
                              onClick={() => handleRemoveItem(item._key)} title="Remove item"
                              disabled={items.length === 1}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
              <button type="button" onClick={handleAddItem} className="btn btn-secondary"
                      style={{ marginTop: 10, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Plus size={15} /> Add New Item
              </button>

              <div className="form-row" style={{ marginTop: 12 }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">Date <Star /></label>
                  <input type="date" name="entry_date" value={form.entry_date}
                         onChange={handleChange} className="form-control" required />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">Payment Type <Star /></label>
                  <select name="payment_type" value={form.payment_type || ""}
                          onChange={handleChange} className="form-control" required>
                    <option value="">Select payment type</option>
                    {paymentTypes.map((pt) => (
                      <option key={pt} value={pt}>{pt}</option>
                    ))}
                  </select>
                  {form.payment_type === "Others" && (
                    <input type="text" value={customPaymentType}
                           onChange={(e) => setCustomPaymentType(e.target.value)}
                           placeholder="Enter custom payment type"
                           className="form-control" style={{ marginTop: 8 }} required />
                  )}
                </div>
                {options.show_gst_tax && (
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">GST Tax (%) <Star /></label>
                    <input type="number" min="0" max="100" step="0.01" name="gst_tax_percent"
                           value={form.gst_tax_percent} onChange={handleChange}
                           placeholder="e.g. 18" className="form-control" required />
                  </div>
                )}
                {options.show_tax_invoice_number && (
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Tax Invoice Number <Star /></label>
                    <input name="tax_invoice_number" value={form.tax_invoice_number}
                           onChange={handleChange} placeholder="e.g. INV-2026-0142"
                           className="form-control" required />
                  </div>
                )}
              </div>

              {options.show_gst_number && (
                <div className="form-group">
                  <label className="form-label">GST Number <Star /></label>
                  <input name="gst_number" value={form.gst_number} onChange={handleChange}
                         placeholder="e.g. 22AAAAA0000A1Z5" className="form-control" required />
                </div>
              )}

              {showReferralFields && renderReferralFields()}

              <div style={{ marginTop: 12, textAlign: "right" }}>
                {options.show_gst_tax ? (
                  <>
                    <div style={{ fontSize: 13, color: "var(--color-ink-500)" }}>Subtotal: {formatCurrency(itemsTotal)}</div>
                    <div style={{ fontSize: 13, color: "var(--color-ink-500)" }}>GST Tax ({gstTaxPercentValue || 0}%): {formatCurrency(gstTaxAmount)}</div>
                    <div style={{ fontWeight: 700, marginTop: 4 }}>Total Amount: {formatCurrency(grandTotal)}</div>
                  </>
                ) : (
                  <div style={{ fontWeight: 600 }}>Total Amount: {formatCurrency(itemsTotal)}</div>
                )}
              </div>

              {renderInvoiceField()}
            </div>
          )}

          {!isCapital &&
           !isCorpusFundType &&
           !isCorpusFundRestricted &&
           !requireItemsForCategory &&
           !isLedger &&
           !isSalaryCategory &&
           !isLabForm && (
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Amount (₹) <Star /></label>
                <input type="number" step="0.01" min="0" name="amount" value={form.amount}
                       onChange={handleChange} placeholder="0.00" className="form-control" required />
              </div>
              <div className="form-group">
                <label className="form-label">Date <Star /></label>
                <input type="date" name="entry_date" value={form.entry_date}
                       onChange={handleChange} className="form-control" required />
              </div>
              {renderPaymentTypeField(true)}
            </div>
          )}

          {!isCapital &&
           !isCorpusFundType &&
           !isCorpusFundRestricted &&
           !requireItemsForCategory &&
           options.show_gst_tax &&
           !isLedger &&
           !isSalaryCategory &&
           !isLabForm && (
            <p className="text-muted" style={{ textAlign: "right", fontSize: 13, marginTop: -8 }}>
              GST Tax ({gstTaxPercentValue || 0}%): {formatCurrency(gstTaxAmount)}
              {" · "}
              <strong style={{ color: "var(--color-ink-800)" }}>Total: {formatCurrency(grandTotal)}</strong>
            </p>
          )}

          {!isCapital && !isCorpusFundType && isSalaryCategory && !isCorporate && (
            <div className="alert alert-info"
                 style={{ background: "#f0f0ff", padding: "12px", borderRadius: "8px", marginBottom: "12px" }}>
              <strong>⚠️ Salary must be entered by Corporate Management only.</strong>
            </div>
          )}

          {!isCapital && !isCorpusFundType && !isCorpusFundRestricted && isSalaryCategory && isCorporate && (
            <div className="form-group">
              <label className="form-label">Employees <Star /></label>
              {employees.map((emp) => (
                <div key={emp._key}
                     style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 12,
                              marginBottom: 12, position: "relative" }}>
                  <div className="form-row">
                    <div className="form-group" style={{ flex: 1 }}>
                      <label className="form-label">Department <Star /></label>
                      <select value={emp.exec_department}
                              onChange={(e) => handleEmployeeChange(emp._key, "exec_department", e.target.value)}
                              className="form-control" required>
                        <option value="">Select Department</option>
                        {(options.exec_departments || []).map((deptKey) => (
                          <option key={deptKey} value={deptKey}>{deptLabel(deptKey)}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group" style={{ flex: 1 }}>
                      <label className="form-label">Employee Name <Star /></label>
                      <input value={emp.employee_name}
                             onChange={(e) => handleEmployeeChange(emp._key, "employee_name", e.target.value)}
                             placeholder="Employee name" className="form-control" required />
                    </div>
                    <div className="form-group" style={{ flex: 1 }}>
                      <label className="form-label">Generated By <Star /></label>
                      <input value={emp.generated_by || ""}
                             onChange={(e) => handleEmployeeChange(emp._key, "generated_by", e.target.value)}
                             placeholder="Generated By" className="form-control" required />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group" style={{ flex: 1 }}>
                      <label className="form-label">Salary (₹) <Star /></label>
                      <input type="number" min="0" step="0.01" value={emp.salary_amount}
                             onChange={(e) => handleEmployeeChange(emp._key, "salary_amount", e.target.value)}
                             placeholder="0.00" className="form-control" required />
                    </div>
                    <div className="form-group" style={{ flex: 1 }}>
                      <label className="form-label">TADA (₹) <Star /></label>
                      <input type="number" min="0" step="0.01" value={emp.allowance_amount}
                             onChange={(e) => handleEmployeeChange(emp._key, "allowance_amount", e.target.value)}
                             placeholder="0.00" className="form-control" required />
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="form-group" style={{ flex: 1 }}>
                      <label className="form-label">Total (Salary + TADA)</label>
                      <input value={formatCurrency(emp.total)} disabled className="form-control"
                             style={{ backgroundColor: "#f3f4f6" }} />
                    </div>
                    <div className="form-group" style={{ flex: 1 }}>
                      <label className="form-label">Remarks <Star /></label>
                      <input value={emp.remarks || ""}
                             onChange={(e) => handleEmployeeChange(emp._key, "remarks", e.target.value)}
                             placeholder="Remarks (required)" className="form-control" required />
                    </div>
                  </div>
                  {!isEditingSalaryEntry && (
                    <button type="button" className="btn-icon btn-icon--danger"
                            onClick={() => handleRemoveEmployee(emp._key)}
                            style={{ position: "absolute", top: 8, right: 8 }} title="Remove employee">
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
              {!isEditingSalaryEntry && (
                <button type="button" onClick={handleAddEmployee} className="btn btn-secondary"
                        style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Plus size={15} /> Add Employee
                </button>
              )}

              <div className="form-row" style={{ marginTop: 12 }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">Date <Star /></label>
                  <input type="date" name="entry_date" value={form.entry_date}
                         onChange={handleChange} className="form-control" required />
                </div>
                {renderPaymentTypeField(true)}
              </div>
              <div style={{ marginTop: 12, textAlign: "right", fontWeight: "bold" }}>
                Total Salary Expense: {formatCurrency(salaryTotal)}
              </div>
            </div>
          )}

          {!isCapital && !isCorpusFundType && !isCorpusFundRestricted && isLedger && renderLedgerFields()}

          {!isCapital &&
           !isCorpusFundType &&
           !isCorpusFundRestricted &&
           !isSalaryCategory &&
           !isLedger && (
            isLabForm
              ? renderLabFields()
              : showCategoryFields ? renderCategoryFields() : renderStandardFields()
          )}

          <div className="modal-footer">
            <button type="button" onClick={onClose} className="btn btn-secondary" disabled={saving}>
              Cancel
            </button>
            <button type="submit"
                    disabled={saving || (isSalaryCategory && !isCorporate) || isCorpusFundRestricted}
                    className="btn btn-primary">
              {saving ? "Saving..." : editingEntry ? "Update Entry" : "Save Entry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}