import {
  Activity, Archive, ArchiveRestore, CalendarClock, CalendarDays, ChevronDown, ChevronRight, CircleDollarSign,
  CreditCard, HandCoins, History, Landmark, Pencil, Percent, Plus, RefreshCw, Repeat, Wallet,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ApiError, financeRequest, getFinanceCollection } from "../api/client.js";
import FinanceActivityList from "../components/FinanceActivityList.jsx";
import { buildFinanceActivity } from "../utils/financeActivity.js";
import DialogShell from "../ui/DialogShell.jsx";
import PaymentCalendar from "../components/PaymentCalendar.jsx";
import FinanceForm from "../components/FinanceForm.jsx";
import { formatDate, formatDateTime, formatMoney, getManilaDateKey, manilaDateTimeInput, manilaDateTimeToIso } from "../utils/finance.js";
import { cents, decimal, upsert } from "../utils/ledgerCache.js";
import { activityRecords, isSettled, ledgerTotals, requiresPayment, upcomingRecords } from "../utils/planMetrics.js";

const paths = {
  debts: "/debts/", loans: "/loans-receivable/", rules: "/recurring-rules", occurrences: "/payment-occurrences",
};
const sections = [
  ["calendar", "Calendar"], ["debts", "Debts"], ["loans", "Money Lent"],
  ["upcoming", "Upcoming & Overdue"], ["rules", "Recurring Bills"],
  ["schedule", "Scheduled Payments"], ["activity", "Debt Activity"],
];

function PlanTabs({ active, onSelect }) {
  function navigate(event, index) {
    const count = sections.length;
    const next = {
      ArrowRight: (index + 1) % count, ArrowLeft: (index + count - 1) % count,
      Home: 0, End: count - 1,
    }[event.key];
    if (next == null) return;
    event.preventDefault();
    event.currentTarget.parentElement.children[next].focus({ preventScroll: true });
    onSelect(sections[next][0]);
  }

  return <div className="plan-tabs" role="tablist" aria-label="Plan sections">
    {sections.map(([id, label], index) => (
      <button key={id} id={"plan-tab-" + id} type="button" role="tab"
        aria-controls={"plan-" + id} aria-selected={id === active} tabIndex={id === active ? 0 : -1}
        onKeyDown={(event) => navigate(event, index)}
        onClick={() => onSelect(id)}>{label}</button>
    ))}
  </div>;
}

const PREVIEW_LIMIT = 3;
const text = (name, label, options = {}) => ({ name, label, ...options });
const money = (name, label, value = "", required = true, placeholder = "0.00") => text(name, label, {
  type: "number", min: "0", max: "9999999999.99", step: "0.01", value, required, placeholder,
});
const dateField = (name, label, value = "", required = false) => text(name, label, { type: "date", value, required });
const dateTimeField = (name, label, value = "", required = false) => text(name, label, {
  type: "datetime-local", value: value ? manilaDateTimeInput(value) : "", required,
});
const choice = (name, label, items, value, required = true, options = {}) => text(name, label, {
  options: items.map((item) => Array.isArray(item) ? item : [item, humanize(item)]), value, required, ...options,
});
const humanize = (value) => String(value).replaceAll("_", " ").replace(/^./, (character) => character.toUpperCase());
const amount = (value, currency) => formatMoney(decimal(value), currency);
const maxZero = (value) => value < 0n ? 0n : value;
const percentRepaid = (original, remaining) => {
  const total = cents(original);
  return total > 0n ? Number((maxZero(total - cents(remaining)) * 100n) / total) : 0;
};
const monthLabel = (dateKey) => new Date(`${dateKey}T00:00:00Z`)
  .toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" });

function Details({ rows }) {
  return <dl className="finance-details">{rows.map(([label, value]) => (
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
  ))}</dl>;
}

function Progress({ value, label }) {
  return <div className="plan-progress">
    <progress max="100" value={value} aria-label={label} />
    <small>{value}% repaid</small>
  </div>;
}

function SectionHeader({ id, icon: Icon, title, description, children }) {
  return <div className="plan-header">
    <span className="plan-header-icon"><Icon size={18} aria-hidden="true" /></span>
    <div className="plan-header-text"><h2 id={id}>{title}</h2><p>{description}</p></div>
    {children && <div className="plan-header-actions">{children}</div>}
  </div>;
}

function EmptyState({ icon: Icon, children }) {
  return <div className="plan-empty"><Icon size={20} aria-hidden="true" /><p>{children}</p></div>;
}

function Card({ title, subtitle, children, id, status }) {
  return <article id={id} className="finance-card plan-compact-card">
    <div className="plan-row-heading">
      <div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>
      {status}
    </div>
    {children}
  </article>;
}

async function loadPlanCollection(session, path, signal) {
  try {
    return await getFinanceCollection(session, path, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    const status = error instanceof ApiError ? ` (HTTP ${error.status})` : "";
    const hint = error.status === 404
      ? " Check that the API URL points to the deployed backend with Plan routes."
      : "";
    throw new Error(`Could not load ${path}${status}. ${error.message}${hint}`);
  }
}

export default function FinancePage({ accounts, cacheLedgerChange, runMutation, session, transactions, visible, planTarget, planVersion, onPlanChange, activityRequested, onActivityData, onPlanNavigate, onHistory }) {
  const [started, setStarted] = useState(false);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState(null);
  const [paymentLoadIds, setPaymentLoadIds] = useState([]);
  const [paymentState, setPaymentState] = useState({});
  const [loanPaymentLoadIds, setLoanPaymentLoadIds] = useState([]);
  const [loanPaymentState, setLoanPaymentState] = useState({});
  const [activeTab, setActiveTab] = useState("calendar");
  const [historyLoanId, setHistoryLoanId] = useState(null);
  const [activityFilter, setActivityFilter] = useState("All");
  const [selectedDebt, setSelectedDebt] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [scrollTarget, setScrollTarget] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState({});
  const [opened, setOpened] = useState(null);
  const [receipts, setReceipts] = useState({});
  const [revisions, setRevisions] = useState({});
  const [openRevision, setOpenRevision] = useState(null);
  const [receiptPayment, setReceiptPayment] = useState(null);
  const loanPaymentKeys = useRef(new Map());
  const handledPlanTarget = useRef(null);
  const refreshPayDebtOnLoad = useRef(false);

  useEffect(() => { if (visible || activityRequested || planTarget?.action) setStarted(true); }, [visible, activityRequested, planTarget]);
  useEffect(() => {
    if (!started) return undefined;
    const controller = new AbortController();
    setError("");
    Promise.all(Object.entries(paths).map(async ([key, path]) => (
      [key, await loadPlanCollection(session, path, controller.signal)]
    ))).then((entries) => {
      if (controller.signal.aborted) return;
      const next = Object.fromEntries(entries);
      const ids = next.debts.map(({ id }) => id);
      setPaymentState(Object.fromEntries(ids.map((id) => [id, { loading: true }])));
      setLoanPaymentState(Object.fromEntries(next.loans.map(({ id }) => [id, { loading: true }])));
      setData({ ...next, payments: [], loanPayments: [] });
      setPaymentLoadIds(ids);
      setLoanPaymentLoadIds(next.loans.map(({ id }) => id));
    }).catch((requestError) => {
      if (!controller.signal.aborted) setError(requestError.message);
    });
    return () => controller.abort();
  }, [session, started, retry, planVersion]);

  useEffect(() => {
    if (!paymentLoadIds.length) return undefined;
    const controller = new AbortController();
    for (const id of paymentLoadIds) {
      loadPlanCollection(session, `/debts/${id}/payments`, controller.signal).then((payments) => {
        if (controller.signal.aborted) return;
        setData((current) => {
          const known = new Set(current.payments.map((payment) => payment.id));
          return { ...current, payments: [...current.payments, ...payments.filter((payment) => !known.has(payment.id))] };
        });
        setPaymentState((current) => ({ ...current, [id]: {} }));
      }).catch((requestError) => {
        if (!controller.signal.aborted) {
          setPaymentState((current) => ({ ...current, [id]: { error: requestError.message } }));
        }
      });
    }
    return () => controller.abort();
  }, [session, paymentLoadIds]);

  useEffect(() => {
    if (!loanPaymentLoadIds.length) return undefined;
    const controller = new AbortController();
    for (const id of loanPaymentLoadIds) {
      loadPlanCollection(session, `/loans-receivable/${id}/payments`, controller.signal).then((payments) => {
        if (controller.signal.aborted) return;
        setData((current) => {
          const known = new Set(current.loanPayments.map((payment) => payment.id));
          return {
            ...current,
            loanPayments: [...current.loanPayments, ...payments.filter((payment) => !known.has(payment.id))],
          };
        });
        setLoanPaymentState((current) => ({ ...current, [id]: {} }));
      }).catch((requestError) => {
        if (!controller.signal.aborted) {
          setLoanPaymentState((current) => ({ ...current, [id]: { error: requestError.message } }));
        }
      });
    }
    return () => controller.abort();
  }, [session, loanPaymentLoadIds]);

  useEffect(() => { if (data) onActivityData(data); }, [data, onActivityData]);

  const now = new Date();
  const today = getManilaDateKey(now);
  const monthStart = today.slice(0, 8) + "01";
  const currencies = [...new Set(accounts.map(({ currency }) => currency))];
  const defaultCurrency = currencies[0] || "PHP";
  const currencyField = (value = defaultCurrency) => text("currency", "Currency code", { value, pattern: "[A-Za-z]{3}", maxLength: 3 });
  const accountOptions = (currency) => accounts.filter((account) => !currency || account.currency === currency);
  const fundingAccount = (label, currency, id) => text("account_id", label, { accounts: accountOptions(currency), value: id == null ? undefined : String(id) });

  function update(key, row) {
    setData((current) => current ? { ...current, [key]: upsert(current[key], row).sort((a, b) => a.id - b.id) } : current);
  }

  function write(path, body, apply, method = "POST", paymentKey) {
    return runMutation(() => financeRequest(session, path, { method, body, paymentKey }), (saved) => {
      apply(saved);
      if (/^\/(debts|loans-receivable|payment-occurrences|recurring-rules)(?:\/|$)/.test(path) && !path.includes("/attachments")) {
        onPlanChange((version) => version + 1);
      }
    });
  }

  async function action(operation) {
    setBusy(true);
    setError("");
    try { await operation(); }
    catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  function openForm(title, fields, submit, amountDisplay, options = {}) {
    setError("");
    setForm({ id: globalThis.crypto.randomUUID(), title, fields, submit, amountDisplay, ...options });
  }

  function preview(section, items) {
    return expanded[section] ? items : items.slice(0, PREVIEW_LIMIT);
  }

  function retryPaymentHistory() {
    const failed = Object.keys(paymentState).filter((id) => paymentState[id].error);
    setPaymentState((current) => ({
      ...current,
      ...Object.fromEntries(failed.map((id) => [id, { loading: true }])),
    }));
    setPaymentLoadIds(failed);
  }

  function viewAll(section, label, count) {
    if (count <= PREVIEW_LIMIT) return null;
    return <button className="plan-view-all" type="button" aria-expanded={Boolean(expanded[section])}
      aria-controls={`plan-list-${section}`}
      onClick={() => setExpanded((current) => ({ ...current, [section]: !current[section] }))}>
      {expanded[section] ? "Show less" : `View all ${label} (${count})`}
    </button>;
  }

  useEffect(() => {
    if (!planTarget || handledPlanTarget.current === planTarget) return;
    if (planTarget.action) {
      if (planTarget.action !== "debt" && !data) return;
      handledPlanTarget.current = planTarget;
      if (planTarget.action === "debt") debtForm();
      if (planTarget.action === "loan") loanForm();
      if (planTarget.action === "rule") ruleForm();
      return;
    }
    if (!visible || !data) return;
    handledPlanTarget.current = planTarget;
    const { section, recordId } = planTarget;
    if (section === "loans" && data.loans.some((loan) => loan.id === recordId && isSettled(loan))) {
      setHistoryLoanId(recordId);
      return;
    }
    setActiveTab(section);
    if (section === "debts" && recordId) setSelectedDebt(recordId);
    if (section === "schedule" && recordId) setExpanded((current) => ({ ...current, schedule: true }));
    setScrollTarget(recordId ? `${section}-${recordId}` : `plan-${section}`);
  });

  useEffect(() => {
    if (!visible) return;
    const tab = document.getElementById("plan-tab-" + activeTab);
    if (!tab) return;
    const strip = tab.parentElement;
    strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [visible, activeTab]);

  useEffect(() => {
    if (!visible || !scrollTarget) return;
    document.getElementById(scrollTarget)?.scrollIntoView({ block: "start" });
    setScrollTarget(null);
  }, [visible, scrollTarget]);

  useEffect(() => {
    if (!data || !refreshPayDebtOnLoad.current) return;
    refreshPayDebtOnLoad.current = false;
    debtPaymentForm();
  }, [data]);

  const modal = form
    ? createPortal(<FinanceForm key={form.id} {...form} onClose={() => {
      refreshPayDebtOnLoad.current = false;
      setForm((current) => current === form ? null : current);
    }} />, document.body)
    : null;

  if (!started && !visible) return modal;
  if (!data) return (
    <>
      {modal}
      <section className="finance-page plan-workspace" aria-label="Finance plan">
        {error ? <div className="plan-history-alert" role="alert"><p>{error}</p>
          <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>
          : <div className="plan-loading" role="status">
            <span className="loading-spinner" aria-hidden="true" /> Loading your financial plan…
          </div>}
      </section>
    </>
  );

  function debtForm(debt) {
    refreshPayDebtOnLoad.current = false;
    const terms = [
      ...(debt ? [] : [fundingAccount("Receiving account", debt?.currency)]),
      text("creditor_name", "Creditor", { value: debt?.creditor_name, maxLength: 160, placeholder: "Bank, card, or person" }),
      text("interest_rate", "Interest rate (%)", { type: "number", min: 0, max: "999.999999", step: "0.000001", value: debt?.interest_rate ?? "0", placeholder: "0" }),
      choice("interest_period", "Interest period", [["monthly", "Monthly"], ["annual", "Annual"]], debt?.interest_period ?? "annual"),
      choice("interest_method", "Interest method", ["simple", "compound", "fixed"], debt?.interest_method ?? "simple"),
      choice("payment_frequency", "Payment frequency", [["irregular", "Flexible (pay anytime)"], "weekly", "biweekly", "monthly", "quarterly", "yearly"], debt?.payment_frequency ?? "monthly"),
      dateField("next_due_date", "Next due date", debt?.next_due_date ?? ""),
      dateField("maturity_date", "Maturity date", debt?.maturity_date ?? ""),
      money("minimum_payment", "Minimum payment", debt?.minimum_payment ?? "0"),
    ];
    const fields = [...terms, money("original_principal", "Original principal", debt?.original_principal),
      ...(debt ? [] : [money("remaining_principal", "Current principal (optional)", "", false, "Same as original")])];
    openForm(debt ? "Edit debt" : "Add a debt", fields, (values) => {
      const body = { ...values, account_id: debt?.account_id ?? Number(values.account_id),
        next_due_date: values.next_due_date || null, maturity_date: values.maturity_date || null };
      if (!debt) {
        body.currency = accounts.find(({ id }) => id === body.account_id)?.currency;
        body.remaining_principal = values.remaining_principal || null;
      }
      return write(debt ? `/debts/${debt.id}` : paths.debts, body, (saved) => {
        if (debt) {
          update("debts", saved);
          return;
        }
        const { borrowing_transaction: borrowingTransaction, ...savedDebt } = saved;
        if (!data) setRetry((value) => value + 1);
        update("debts", savedDebt);
        if (borrowingTransaction) cacheLedgerChange(null, borrowingTransaction);
      }, debt ? "PATCH" : "POST");
    }, { field: "original_principal", label: "Original principal", currency: debt?.currency ?? defaultCurrency },
    !debt ? { modeToggle: debtModeToggle("add") } : {});
  }

  function debtModeToggle(value) {
    return {
      value,
      options: [{ value: "add", label: "Add debt" }, { value: "pay", label: "Pay debt" }],
      onSelect: (next) => {
        if (next === "add") debtForm();
        else debtPaymentForm();
      },
    };
  }

  function loanForm() {
    openForm("Lend money", [
      text("borrower_name", "Who are you lending to?", { maxLength: 160 }),
      fundingAccount("Account to lend from", null),
      money("original_principal", "Amount lent"),
      dateTimeField("lent_on", "Date and time lent (Manila)", manilaDateTimeInput(new Date()), true),
      dateField("due_on", "Repayment due date", today, true),
    ], (values) => {
      const accountId = Number(values.account_id);
      return write(paths.loans, {
        ...values,
        account_id: accountId,
        lent_on: manilaDateTimeToIso(values.lent_on),
      }, (saved) => {
        const { disbursement_transaction: transaction, ...loan } = saved;
        update("loans", loan);
        cacheLedgerChange(null, transaction);
      }, "POST");
    }, { field: "original_principal", label: "Amount lent", currency: defaultCurrency });
  }

  function markLoanPaid(loan) {
    const key = loanPaymentKeys.current.get(loan.id) ?? globalThis.crypto.randomUUID();
    loanPaymentKeys.current.set(loan.id, key);
    return action(() => write(`/loans-receivable/${loan.id}/mark-paid`, {}, (saved) => {
      update("loans", saved.loan);
      update("loanPayments", saved.payment);
      loanPaymentKeys.current.delete(loan.id);
    }, "POST", key));
  }

  function splitFields(payment) {
    return [
      money("principal_paid", "Principal", payment?.principal_paid ?? "0"),
      money("interest_paid", "Interest", payment?.interest_paid ?? "0"),
      money("fees_paid", "Fees", payment?.fees_paid ?? "0"),
    ];
  }

  function cacheDebtPayment(debt, payment) {
    setData((current) => {
      const previous = current.payments.find(({ id }) => id === payment.id);
      return {
        ...current,
        payments: upsert(current.payments, payment),
        debts: current.debts.map((item) => {
          if (item.id !== debt.id) return item;
          const remaining = maxZero(
            cents(item.remaining_principal) + cents(previous?.principal_paid) - cents(payment.principal_paid),
          );
          const accrued = maxZero(
            cents(item.accrued_interest) + cents(previous?.interest_paid) - cents(payment.interest_paid),
          );
          return {
            ...item, remaining_principal: decimal(remaining), accrued_interest: decimal(accrued),
            status: remaining === 0n ? "principal_paid" : item.status,
          };
        }),
      };
    });
  }

  function cachePaymentTransaction(id, accountId, total, paidOn, category, description) {
    cacheLedgerChange(null, {
      id, account_id: accountId, amount: total, date: paidOn, category, description, is_income: false, managed: true,
    });
  }

   function debtPaymentForm(debt, payment) {
    const loadingDebts = !data;
    refreshPayDebtOnLoad.current = loadingDebts;
    const activeDebts = (data?.debts ?? []).filter((item) => item.status !== "archived");
    // Only offer debts that still have something to pay
    const payableDebts = activeDebts.filter((item) => (
      cents(item.remaining_principal) > 0n || cents(item.accrued_interest ?? "0") > 0n
    ));
    const automated = !payment || payment.automatic_allocation;
    const noPayableDebts = !loadingDebts && !debt && !payment && !payableDebts.length;
    const fields = [
      ...(!debt ? [choice("debt_id", "Debt to pay", payableDebts.map((item) => [
        String(item.id), `${item.creditor_name} · ${formatMoney(item.remaining_principal, item.currency)} principal`,
      ]), "", true, {
        fullWidth: true,
        currencies: Object.fromEntries(payableDebts.map((item) => [String(item.id), item.currency])),
      })] : []),
      ...(!payment || payment.transaction_id
        ? [fundingAccount("Pay from account", debt?.currency, payment?.account_id ?? debt?.account_id)]
        : []),
      dateTimeField("paid_on", "Payment date and time (Manila)", payment?.paid_on ?? manilaDateTimeInput(new Date()), true),
      ...(automated
        ? [money("payment_amount", "Payment amount", payment?.total ?? "")]
        : splitFields(payment)),
    ];
    openForm(payment ? "Edit debt payment" : "Pay debt", fields, (values, key) => {
      const targetDebt = debt ?? payableDebts.find((item) => item.id === Number(values.debt_id));
      if (!targetDebt) throw new Error("Choose a debt to pay.");
      const accountId = Number(values.account_id ?? payment?.account_id ?? targetDebt.account_id);
      const account = accounts.find((item) => item.id === accountId);
      if (!account || account.currency !== targetDebt.currency) {
        throw new Error("Choose an account with the same currency as this debt.");
      }
      const body = {
        paid_on: manilaDateTimeToIso(values.paid_on),
        account_id: accountId,
        ...(automated
          ? { payment_amount: values.payment_amount }
          : {
            principal_paid: values.principal_paid,
            interest_paid: values.interest_paid,
            fees_paid: values.fees_paid,
          }),
      };
      if (!payment) return write(`/debts/${targetDebt.id}/payments`, body, (saved) => {
        cacheDebtPayment(targetDebt, saved);
        if (saved.transaction) cacheLedgerChange(null, saved.transaction);
      }, "POST", key);
      return write(`/debts/${targetDebt.id}/payments/${payment.id}`, {
        ...body, expected_revision: payment.revision ?? 0,
      }, (saved) => {
        update("debts", saved.debt);
        setData((current) => ({ ...current, payments: upsert(current.payments, saved.payment) }));
        if (payment.transaction && saved.payment.transaction) {
          cacheLedgerChange(payment.transaction, saved.payment.transaction);
        }
        setRevisions((current) => ({ ...current, [payment.id]: undefined }));
        setOpenRevision(null);
        if (saved.occurrence) {
          update("occurrences", saved.occurrence);
          setHistory((current) => {
            const entry = current[saved.occurrence.id];
            if (!entry) return current;
            return { ...current, [saved.occurrence.id]: { ...entry,
              rows: entry.rows.map((row) => row.debt_payment_id === payment.id
                ? { ...row, amount: saved.payment.total } : row),
            } };
          });
        }
      }, "PATCH");
    }, automated
      ? { field: "payment_amount", label: "Payment amount", currency: debt?.currency ?? defaultCurrency }
      : { label: "Total payment", currency: debt?.currency ?? defaultCurrency, sum: ["principal_paid", "interest_paid", "fees_paid"] },
    {
      note: "Payments cover accrued interest first; any remainder reduces principal. Monthly interest accrues while principal remains.",
      ...(loadingDebts ? {
        notice: "Loading your debts…",
        submitDisabled: true,
      } : noPayableDebts ? {
        notice: "No active debts with an outstanding balance to pay. Add a debt first.",
        submitDisabled: true,
      } : {}),
      ...(!payment ? { modeToggle: debtModeToggle("pay") } : {}),
    });
  }

  function showCorrections(payment) {
    if (openRevision === payment.id) { setOpenRevision(null); return; }
    setOpenRevision(payment.id);
    if (!revisions[payment.id]) return action(async () => {
      const rows = await getFinanceCollection(session, `/debts/${payment.debt_id}/payments/${payment.id}/revisions`);
      setRevisions((current) => ({ ...current, [payment.id]: rows }));
    });
  }

  function ruleForm() {
    openForm("Schedule a payment", [
      text("name", "Name", { maxLength: 160 }), currencyField(), money("amount", "Expected payment"),
      text("category", "Expense category", { maxLength: 80 }),
      choice("kind", "Type", ["bill", "subscription", "loan_installment", "interest"], "bill"),
      choice("frequency", "Frequency", ["weekly", "biweekly", "monthly", "quarterly", "yearly"], "monthly"),
      dateField("starts_on", "First due date", today, true),
      choice("debt_id", "Linked debt", data.debts.filter(({ status }) => status !== "archived")
        .map((debt) => [String(debt.id), debt.creditor_name + " · " + debt.currency]), "", false),
    ], (values) => write(paths.rules, {
      ...values, currency: values.currency.toUpperCase(), debt_id: Number(values.debt_id) || null,
    }, (saved) => update("rules", saved)),
    { field: "amount", label: "Expected payment", currency: defaultCurrency });
  }

  function changeDisposition(row, disposition) {
    return action(() => write(
      `/payment-occurrences/${row.id}`, { disposition }, (saved) => update("occurrences", saved), "PATCH",
    ));
  }

  function occurrencePaymentForm(occurrence, rule) {
    const debt = data.debts.find(({ id }) => id === rule.debt_id);
    const remaining = decimal(cents(occurrence.amount) - cents(occurrence.paid_amount));
    openForm("Record a scheduled payment", [
      fundingAccount(debt ? "Pay from account" : "Funding account", occurrence.currency, debt?.account_id),
      dateTimeField("paid_on", "Payment date and time (Manila)", manilaDateTimeInput(new Date()), true),
      money(debt ? "payment_amount" : "amount", "Payment amount", remaining),
    ], ({ account_id, paid_on: enteredPaidOn, amount: requested, payment_amount: debtAmount }, key) => {
      const paidOn = manilaDateTimeToIso(enteredPaidOn);
      const total = debt ? debtAmount : requested;
      const accountId = Number(account_id);
      const base = { account_id: accountId, paid_on: paidOn, amount: total };
      const body = debt ? {
        ...base,
        debt_split: { account_id: accountId, paid_on: paidOn, payment_amount: total },
      } : base;
      return write(`/payment-occurrences/${occurrence.id}/payments`, body, (saved) => {
        const paid = cents(occurrence.paid_amount) + cents(saved.amount);
        update("occurrences", { ...occurrence, paid_amount: decimal(paid), status: paid >= cents(occurrence.amount) ? "paid" : "partially_paid" });
        setHistory((current) => ({
          ...current,
          [occurrence.id]: { ...current[occurrence.id], rows: upsert(current[occurrence.id]?.rows || [], saved) },
        }));
        if (debt && saved.debt_payment) {
          cacheDebtPayment(debt, saved.debt_payment);
          if (saved.debt_payment.transaction) cacheLedgerChange(null, saved.debt_payment.transaction);
        }
        else cachePaymentTransaction(saved.transaction_id, accountId, saved.amount, paidOn, rule.category, rule.name);
      }, "POST", key);
    }, { field: debt ? "payment_amount" : "amount", label: "Payment amount", currency: occurrence.currency },
    debt ? { note: "Payments cover accrued interest first; any remainder reduces principal." } : {});
  }

  async function toggleHistory(id) {
    if (opened === id) { setOpened(null); return; }
    setOpened(id);
    await action(async () => {
      if (!history[id]?.loaded) {
        const rows = await getFinanceCollection(session, `/payment-occurrences/${id}/payments`);
        setHistory((current) => ({ ...current, [id]: { loaded: true, rows } }));
      }
    });
  }

  function receiptPath(payment) { return `/debts/${payment.debt_id}/payments/${payment.id}/attachments`; }

  function openReceipts(payment) {
    if (receiptPayment === payment.id) { setReceiptPayment(null); return; }
    setReceiptPayment(payment.id);
    if (receipts[payment.id]) return;
    return action(async () => {
      const rows = await getFinanceCollection(session, receiptPath(payment));
      setReceipts((current) => ({ ...current, [payment.id]: rows }));
    });
  }

  function uploadReceipt(event, payment) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const body = new FormData(formElement);
    return action(() => write(receiptPath(payment), body, (receipt) => {
      setReceipts((current) => ({ ...current, [payment.id]: upsert(current[payment.id] || [], receipt) }));
      formElement.reset();
    }));
  }

  function downloadReceipt(payment, receipt) {
    return action(async () => {
      const { url } = await financeRequest(session, `${receiptPath(payment)}/${receipt.id}/download`);
      const link = document.createElement("a");
      const target = new URL(url);
      if (!["https:", "http:"].includes(target.protocol)) throw new Error("Invalid receipt download link.");
      link.href = target.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.click();
    });
  }

  const monthTotals = ledgerTotals(transactions, accounts, data.payments, data.debts, (row) => {
    const dateKey = getManilaDateKey(row.date);
    return dateKey >= monthStart && dateKey <= today;
  });
  const reportCurrencies = [...new Set([
    ...currencies, ...data.debts.map(({ currency }) => currency), ...data.loans.map(({ currency }) => currency),
  ])].sort();
  const scheduled = data.occurrences.filter(({ status }) => !["paid", "skipped", "cancelled"].includes(status))
    .sort((a, b) => a.due_on.localeCompare(b.due_on));
  const occurrencesByDate = [...scheduled, ...data.occurrences
    .filter(({ status }) => ["paid", "skipped", "cancelled"].includes(status))
    .sort((a, b) => b.due_on.localeCompare(a.due_on))];
  const paymentsDue = upcomingRecords(data, scheduled);
  const due = paymentsDue.filter((row) => row.section !== "schedule" || row.debt_id != null);
  const openLoans = data.loans.filter(requiresPayment);
  const historyLoan = data.loans.find((loan) => loan.id === historyLoanId);
  function loanHistory(loan, collapsible = false) {
    const state = loanPaymentState[loan.id] ?? {};
    const payments = data.loanPayments.filter((payment) => payment.loan_id === loan.id)
      .sort((a, b) => b.id - a.id);
    const history = <>
      {state.loading && <p role="status">Loading repayment history…</p>}
      {state.error && <p>Repayment history is unavailable. <button className="text-link" type="button"
        onClick={() => setLoanPaymentLoadIds([loan.id])}>Retry</button></p>}
      {!state.loading && !state.error && !payments.length && <p>No repayments recorded yet.</p>}
      {payments.map((payment) => <div className="plan-loan-payment" key={payment.id}>
        <strong>{formatMoney(payment.amount, loan.currency)}</strong>
        <span>{formatDateTime(payment.paid_on)}</span>
      </div>)}
    </>;
    if (!collapsible) return history;
    return <details className="plan-loan-history">
      <summary>Repayment history{payments.length ? " (" + payments.length + ")" : ""}</summary>
      {history}
    </details>;
  }
  const listedDebts = data.debts.filter((debt) => debt.status !== "archived");
  const archivedDebts = data.debts.filter((debt) => debt.status === "archived");
  const debtStatus = (row) => {
    if (cents(row.remaining_principal) === 0n) {
      return cents(row.accrued_interest) > 0n ? "interest_due" : "paid";
    }
    if (row.status !== "active") return row.status;
    if (row.next_due_date && row.next_due_date < today) return "overdue";
    return cents(row.remaining_principal) < cents(row.original_principal) ? "partially_paid" : "active";
  };
  const loanStatus = (loan) => isSettled(loan) ? "paid" : loan.due_on < today ? "overdue" : "active";
  const activity = visible ? buildFinanceActivity({
    accounts, transactions: [], planData: activityRecords(data, activityFilter), onPlan: onPlanNavigate, onHistory,
  }) : [];
  const historyLoading = Object.values(paymentState).some((status) => status.loading);
  const historyFailed = Object.values(paymentState).some((status) => status.error);
  const accountName = (accountId) => accounts.find(({ id }) => id === accountId)?.account_name ?? "Account";
  const badge = (status) => <span className={`plan-status is-${status}`}>{humanize(status)}</span>;
  const editDebt = (debt) => (
    <button className="icon-button plan-debt-icon" type="button" title="Edit debt"
      aria-label={`Edit debt for ${debt.creditor_name}`} onClick={() => debtForm(debt)}>
      <Pencil size={16} aria-hidden="true" />
    </button>
  );

  return (
    <section className="finance-page plan-workspace" aria-label="Financial plan">
      {error && <p role="alert" className="finance-error plan-history-alert">{error}</p>}
      {historyFailed && <div className="plan-history-alert" role="alert">
        <p>Some payment histories are unavailable. Affected totals are hidden.</p>
        <button type="button" disabled={historyLoading} onClick={retryPaymentHistory}>Retry payment history</button>
      </div>}
      {modal}

      <section className="plan-summary" aria-labelledby="plan-summary-title">
        <h2 id="plan-summary-title">Financial summary</h2>
        {!reportCurrencies.length && <EmptyState icon={Wallet}>Add an account or debt to start tracking your plan.</EmptyState>}
        {reportCurrencies.map((currency) => {
          const total = monthTotals.get(currency);
          const debts = data.debts.filter((row) => row.currency === currency);
          const outstanding = debts.reduce((sum, row) => sum + cents(row.remaining_principal), 0n);
          const loans = data.loans.filter((row) => row.currency === currency);
          const owedToYou = loans.reduce((sum, row) => sum + cents(row.remaining_principal), 0n);
          const totalsUnavailable = debts.some(({ id }) => paymentState[id]?.error || paymentState[id]?.loading);
          const metrics = [
            ["Outstanding debt", outstanding, "Remaining principal", CreditCard, "red"],
            ["Owed to you", owedToYou, "Money you lent", HandCoins, "amber"],
            ["Principal paid", totalsUnavailable ? null : total?.principal ?? 0n, "This month", CircleDollarSign, "green"],
            ["Interest paid", totalsUnavailable ? null : total?.interest ?? 0n, "This month", Percent, "blue"],
            ["Payments due", paymentsDue.filter((row) => row.section !== "loans" && row.currency === currency)
              .reduce((sum, row) => sum + row.outstanding, 0n), "Scheduled and overdue", CalendarClock, "red"],
          ];
          return <section key={currency} className="plan-currency" aria-label={`${currency} summary`}>
            <h3>{currency}</h3>
            <div className="plan-metrics">{metrics.map(([label, value, caption, Icon, tone]) => (
              <article key={label} className={`plan-metric tone-${tone}`}>
                <div className="plan-metric-head">
                  <span>{label}</span>
                  <span className="plan-metric-icon"><Icon size={17} aria-hidden="true" /></span>
                </div>
                <strong className="plan-metric-value">{value === null ? "—" : amount(value, currency)}</strong>
                <small className="plan-metric-caption">{caption}</small>
              </article>
            ))}</div>
          </section>;
        })}
      </section>
      {historyLoan && <DialogShell title={historyLoan.borrower_name}
        description={"Paid in full - " + formatMoney(historyLoan.original_principal, historyLoan.currency)}
        onClose={() => setHistoryLoanId(null)}>
        <h3>Repayment history</h3>
        {loanHistory(historyLoan)}
      </DialogShell>}
      <div className="plan-browser">
      <PlanTabs active={activeTab} onSelect={setActiveTab} />
      <div id="plan-calendar" role="tabpanel" aria-labelledby="plan-tab-calendar" hidden={activeTab !== "calendar"}>
      {visible && <PaymentCalendar data={data} today={today} busy={busy} error={error}
        onPay={({ kind, record, rule }) => {
          if (kind === "loan") return markLoanPaid(record);
          if (kind === "schedule") return occurrencePaymentForm(record, rule);
          debtPaymentForm(record);
        }}
        onEdit={debtForm} onSkip={(row) => changeDisposition(row, "skipped")} />}
      </div>
      <section id="plan-debts" role="tabpanel" aria-labelledby="plan-tab-debts" hidden={activeTab !== "debts"} className="plan-section">
        <SectionHeader id="plan-debts-title" icon={CreditCard} title="Debts"
          description="Balances, interest and payment history for what you owe.">
          <button type="button" className="plan-primary" onClick={() => debtForm()}><Plus size={15} /> Add debt</button>
        </SectionHeader>
        {archivedDebts.length > 0 && <details className="plan-loan-history">
          <summary>Archived debts ({archivedDebts.length})</summary>
          {archivedDebts.map((debt) => <div className="finance-actions" key={debt.id}>
            <span>{debt.creditor_name}</span>
            <button type="button" disabled={busy} onClick={() => action(() => write(
              `/debts/${debt.id}`, { archived: false }, (saved) => update("debts", saved), "PATCH",
            ))}><ArchiveRestore size={14} aria-hidden="true" /> Restore</button>
          </div>)}
        </details>}
        {!listedDebts.length && <EmptyState icon={CreditCard}>No unarchived debts.</EmptyState>}
        {listedDebts.length > 0 && <div className="plan-rows">{listedDebts.map((debt) => {
          const open = selectedDebt === debt.id;
          return <article id={`debts-${debt.id}`} className="plan-row" key={debt.id}>
          <div className="plan-row-main">
            <span className="plan-row-icon tone-blue"><CreditCard size={16} aria-hidden="true" /></span>
            <div className="plan-row-text">
              <h3>{debt.creditor_name}</h3>
              <small>{accountName(debt.account_id)} · {Number(debt.interest_rate)}% {debt.interest_period} interest · {debt.next_due_date ? `Next due ${formatDate(debt.next_due_date)}` : "Unscheduled"}</small>
            </div>
            <div className="plan-row-end">
              <strong>{formatMoney(debt.remaining_principal, debt.currency)}</strong>
              <small>principal · {formatMoney(debt.accrued_interest, debt.currency)} interest due</small>
            </div>
          </div>
          <div className="plan-row-actions">
            {badge(debtStatus(debt))}
            {editDebt(debt)}
            <button className="icon-button plan-debt-icon" type="button" aria-expanded={open}
              aria-controls={`debt-details-${debt.id}`}
              title={open ? "Hide details" : "View details"}
              aria-label={`${open ? "Hide details" : "View details"} for ${debt.creditor_name}`}
              onClick={() => setSelectedDebt(open ? null : debt.id)}>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          </div>
          {open && <div id={`debt-details-${debt.id}`} className="plan-row-details">
          <Progress value={percentRepaid(debt.original_principal, debt.remaining_principal)}
            label={`Repayment progress for ${debt.creditor_name}`} />
          <Details rows={[
            ["Original principal", formatMoney(debt.original_principal, debt.currency)],
            ["Interest accrued", formatMoney(debt.accrued_interest, debt.currency)],
            ["Minimum payment", formatMoney(debt.minimum_payment, debt.currency)],
          ]} />
          <div className="finance-actions">
            <button className="plan-ghost" type="button" disabled={busy} onClick={() => action(() => write(`/debts/${debt.id}`, {
              archived: debt.status !== "archived",
            }, (saved) => update("debts", saved), "PATCH"))}>
              {debt.status === "archived"
                ? <><ArchiveRestore size={14} aria-hidden="true" /> Restore</>
                : <><Archive size={14} aria-hidden="true" /> Archive</>}
            </button>
          </div>
          <details className="plan-payment-history"><summary>Payment history</summary>
          {paymentState[debt.id]?.loading && <p role="status">Loading payment history…</p>}
          {paymentState[debt.id]?.error && <p>Payment history is temporarily unavailable.</p>}
          {data.payments.filter((payment) => payment.debt_id === debt.id).sort((a,b) => b.id - a.id).map((payment) => (
            <div className="finance-payment" key={payment.id}>
              <strong>{formatMoney(payment.total, debt.currency)} · {formatDateTime(payment.paid_on)}</strong>
              <Details rows={[["Principal", formatMoney(payment.principal_paid, debt.currency)],
                ["Interest", formatMoney(payment.interest_paid, debt.currency)], ["Fees", formatMoney(payment.fees_paid, debt.currency)]]} />
              <div className="finance-actions">
                <button type="button" onClick={() => debtPaymentForm(debt, payment)}>Edit payment</button>
                <button type="button" disabled={busy} onClick={() => openReceipts(payment)}>Receipts</button>
                {payment.revision > 0 && <button type="button" aria-expanded={openRevision === payment.id}
                  onClick={() => showCorrections(payment)}>Corrections</button>}
              </div>
              {openRevision === payment.id && <ol className="plan-corrections">{(revisions[payment.id] ?? []).map((entry) => {
                const total = (record) => ["principal_paid", "interest_paid", "fees_paid"]
                  .reduce((sum, field) => sum + cents(record[field]), 0n);
                const part = (record) => {
                  return `${amount(total(record), debt.currency)} · ${formatDateTime(record.paid_on)} · ${amount(cents(record.principal_paid), debt.currency)} principal, ${amount(cents(record.interest_paid), debt.currency)} interest, ${amount(cents(record.fees_paid), debt.currency)} fees`;
                };
                return <li key={entry.id}><strong>{new Date(entry.created_at).toLocaleString()}</strong>
                  <span>Previous: {part(entry.previous)}</span><span>Corrected: {part(entry.corrected)}</span></li>;
              })}</ol>}
              {receiptPayment === payment.id && <div className="finance-receipts">
                {(receipts[payment.id] || []).map((receipt) => <button key={receipt.id} type="button" disabled={busy}
                  onClick={() => downloadReceipt(payment, receipt)}>Download receipt #{receipt.id}</button>)}
                <form onSubmit={(event) => uploadReceipt(event, payment)}>
                  <label>Receipt image<input aria-label="Receipt image" type="file" name="file" accept="image/jpeg,image/png,image/webp" required /></label>
                  <button type="submit" disabled={busy}>Upload</button>
                </form>
              </div>}
            </div>
          ))}
          {!paymentState[debt.id]?.loading && !paymentState[debt.id]?.error
            && !data.payments.some((payment) => payment.debt_id === debt.id) && <p>No payments yet.</p>}
          </details>
          </div>}
        </article>;
        })}</div>}
      </section>
      <section id="plan-loans" role="tabpanel" aria-labelledby="plan-tab-loans" hidden={activeTab !== "loans"} className="plan-section">
        <SectionHeader id="plan-loans-title" icon={HandCoins} title="Money lent"
          description="Track who owes you, how much, and when repayment is due.">
          <button className="plan-primary" type="button" disabled={!accounts.length || busy}
            onClick={loanForm}><Plus size={16} aria-hidden="true" /> Lend money</button>
        </SectionHeader>
        {!accounts.length && <EmptyState icon={Landmark}>Add an account before lending money.</EmptyState>}
        {!openLoans.length && accounts.length > 0 && (
          <EmptyState icon={HandCoins}>No outstanding loans. Paid loans are available in Debt Activity.</EmptyState>
        )}
        {openLoans.length > 0 && <div className="plan-rows">
          {openLoans.map((loan) => {
            return <article id={`loans-${loan.id}`} className="plan-row" key={loan.id}>
              <div className="plan-row-main">
                <span className="plan-row-icon tone-amber"><HandCoins size={16} aria-hidden="true" /></span>
                <div className="plan-row-text">
                  <h3>{loan.borrower_name}</h3>
                  <small>{accountName(loan.account_id)} · Lent {formatDateTime(loan.lent_on)} · Due {formatDate(loan.due_on)}</small>
                </div>
                <div className="plan-row-end">
                  <strong>{formatMoney(loan.remaining_principal, loan.currency)}</strong>
                  <small>of {formatMoney(loan.original_principal, loan.currency)}</small>
                </div>
              </div>
              <div className="plan-row-actions">
                {badge(loanStatus(loan))}
              </div>
              {loanHistory(loan, true)}
            </article>;
          })}
        </div>}
      </section>
      
      
      <section id="plan-upcoming" role="tabpanel" aria-labelledby="plan-tab-upcoming" hidden={activeTab !== "upcoming"} className="plan-section plan-obligations">
        <SectionHeader id="plan-upcoming-title" icon={CalendarDays} title="Upcoming and overdue"
          description="Payments due and money owed to you, earliest first.">
          {viewAll("upcoming", "payments", due.length)}
        </SectionHeader>
        {!due.length ? <EmptyState icon={CalendarDays}>No upcoming or overdue payments.</EmptyState>
          : <ul id="plan-list-upcoming" className="plan-due-list">{preview("upcoming", due).map((row) => (
            <li key={`${row.section}-${row.id}`}>
              <button type="button" onClick={() => onPlanNavigate(row.section, row.id)}>
                <span className={`plan-date-tile${row.due_on < today ? " is-overdue" : ""}`} aria-hidden="true">
                  <small>{monthLabel(row.due_on)}</small><strong>{Number(row.due_on.slice(8, 10))}</strong>
                </span>
                <span className="plan-due-name"><strong>{row.name}</strong><small>{row.section === "loans" && "Money lent · "}{formatDate(row.due_on)}</small></span>
                <span className="plan-due-amount"><strong>{amount(row.outstanding, row.currency)}</strong>
                  {badge(row.due_on < today ? "overdue" : row.status === "partially_paid" ? "partially_paid" : "upcoming")}</span>
                <ChevronRight className="plan-due-chevron" size={16} aria-hidden="true" />
              </button>
            </li>
          ))}</ul>}
      </section>

      <section id="plan-rules" role="tabpanel" aria-labelledby="plan-tab-rules" hidden={activeTab !== "rules"} className="plan-section">
        <SectionHeader id="plan-rules-title" icon={Repeat} title="Recurring bills"
          description="Pause or resume repeating payments.">
          {viewAll("rules", "bills", data.rules.length)}
        </SectionHeader>
        {!data.rules.length && <EmptyState icon={Repeat}>No recurring bills. Use + to schedule a payment.</EmptyState>}
        <div id="plan-list-rules" className="plan-line-list">{preview("rules", data.rules).map((rule) => <Card key={rule.id} title={rule.name}
          subtitle={`${formatMoney(rule.amount, rule.currency)} · ${humanize(rule.frequency)}`}
          status={badge(rule.enabled ? "active" : "paused")}>
          <div className="finance-actions"><button type="button" disabled={busy}
            onClick={() => action(() => write(`/recurring-rules/${rule.id}`, { enabled: !rule.enabled },
              (saved) => update("rules", saved), "PATCH"))}>{rule.enabled ? "Pause" : "Resume"}</button></div>
        </Card>)}</div>
      </section>
      <section id="plan-schedule" role="tabpanel" aria-labelledby="plan-tab-schedule" hidden={activeTab !== "schedule"} className="plan-section">
        <SectionHeader id="plan-schedule-title" icon={CalendarClock} title="Scheduled payments"
          description="Record, skip or review each occurrence.">
          {viewAll("schedule", "scheduled payments", data.occurrences.length)}
          <button className="plan-ghost" type="button" disabled={busy || Boolean(form)}
            onClick={() => action(async () => {
              const occurrences = await getFinanceCollection(session, paths.occurrences);
              setData((current) => ({ ...current, occurrences }));
            })}><RefreshCw size={15} aria-hidden="true" /> Check schedule</button>
        </SectionHeader>
        {!data.occurrences.length && <EmptyState icon={CalendarClock}>No scheduled occurrences yet. They appear after the reminder job runs.</EmptyState>}
        <div id="plan-list-schedule" className="plan-line-list">{preview("schedule", occurrencesByDate).map((row) => {
          const rule = data.rules.find(({ id }) => id === row.rule_id);
          const open = !["paid", "skipped", "cancelled"].includes(row.status);
          const overdue = open && row.status !== "overdue" && row.due_on < today;
          return <Card key={row.id} id={`schedule-${row.id}`} title={row.name} subtitle={formatDate(row.due_on)}
            status={<span className="plan-badges">{badge(row.status)}{overdue && badge("overdue")}</span>}>
            <Details rows={[["Scheduled", formatMoney(row.amount, row.currency)], ["Paid", formatMoney(row.paid_amount, row.currency)]]} />
            <div className="finance-actions">
              {open && rule && <button className="plan-primary" type="button" disabled={!rule.debt_id && !accountOptions(row.currency).length}
                onClick={() => occurrencePaymentForm(row, rule)}><Wallet size={15} aria-hidden="true" /> Record payment</button>}
              {open && cents(row.paid_amount) === 0n && ["skipped", "cancelled"].map((disposition) => (
                <button type="button" key={disposition} disabled={busy} onClick={() => changeDisposition(row, disposition)}>{disposition === "skipped" ? "Skip" : "Cancel"}</button>
              ))}
              <button className="plan-ghost" type="button" disabled={busy} aria-expanded={opened === row.id}
                onClick={() => toggleHistory(row.id)}><History size={15} aria-hidden="true" /> History</button>
            </div>
            {opened === row.id && <div className="plan-occurrence-history">
              {history[row.id]?.rows?.length ? history[row.id].rows.map((payment) => (
                <p key={payment.id}>{formatMoney(payment.amount, row.currency)} · {payment.transaction_id
                  ? `Entry #${payment.transaction_id}` : `Debt payment #${payment.debt_payment_id}`}</p>
              )) : <p>{busy ? "Loading history…" : "No payments yet."}</p>}
            </div>}
          </Card>;
        })}</div>
      </section>

      <section id="plan-activity" role="tabpanel" aria-labelledby="plan-tab-activity" hidden={activeTab !== "activity"} className="plan-section">
        <SectionHeader id="plan-activity-title" icon={Activity} title="Debt activity"
          description="Debt records and payments.">
          {viewAll("activity", "activity", activity.length)}
        </SectionHeader>
        <div className="breakdown-filters" role="group" aria-label="Debt activity filters">
          {["All", "Borrowed", "Lent", "Paid"].map((filter) => (
            <button key={filter} type="button" aria-pressed={filter === activityFilter}
              onClick={() => setActivityFilter(filter)}>{filter}</button>
          ))}
        </div>
        {activity.length ? <FinanceActivityList id="plan-list-activity" items={preview("activity", activity)} />
          : <EmptyState icon={Activity}>{activityFilter === "All" ? "Debt records and payments will appear here." : "No matching activity."}</EmptyState>}
      </section>
      </div>
    </section>
  );
}