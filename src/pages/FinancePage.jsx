import { CalendarDays, CircleDollarSign, CreditCard, Eye, Pencil, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiError, financeRequest, getFinanceCollection } from "../api/client.js";
import FinanceActivityList from "../components/FinanceActivityList.jsx";
import { buildFinanceActivity } from "../utils/financeActivity.js";
import FinanceForm from "../components/FinanceForm.jsx";
import { formatDate, formatDateTime, formatMoney, getManilaDateKey, manilaDateTimeInput, manilaDateTimeToIso } from "../utils/finance.js";
import { cents, decimal, upsert } from "../utils/ledgerCache.js";
import { ledgerTotals } from "../utils/planMetrics.js";

const paths = {
  debts: "/debts/", rules: "/recurring-rules", occurrences: "/payment-occurrences",
};
const PREVIEW_LIMIT = 3;
const text = (name, label, options = {}) => ({ name, label, ...options });
const money = (name, label, value = "", required = true) => text(name, label, {
  type: "number", min: "0", max: "9999999999.99", step: "0.01", value, required,
});
const dateField = (name, label, value = "", required = false) => text(name, label, { type: "date", value, required });
const dateTimeField = (name, label, value = "", required = false) => text(name, label, {
  type: "datetime-local", value: value ? manilaDateTimeInput(value) : "", required,
});
const choice = (name, label, items, value, required = true) => text(name, label, {
  options: items.map((item) => Array.isArray(item) ? item : [item, humanize(item)]), value, required,
});
const humanize = (value) => String(value).replaceAll("_", " ").replace(/^./, (character) => character.toUpperCase());
const amount = (value, currency) => formatMoney(decimal(value), currency);
const maxZero = (value) => value < 0n ? 0n : value;

function Details({ rows }) {
  return <dl className="finance-details">{rows.map(([label, value]) => (
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
  ))}</dl>;
}

function Card({ title, subtitle, children, id, compact = false }) {
  return <article id={id} className={compact ? "finance-card plan-compact-card" : "finance-card"}><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}{children}</article>;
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
  const handledPlanTarget = useRef(null);

  useEffect(() => { if (visible || activityRequested) setStarted(true); }, [visible, activityRequested]);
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
      setData({ ...next, payments: [] });
      setPaymentLoadIds(ids);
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
    setData((current) => ({ ...current, [key]: upsert(current[key], row).sort((a, b) => a.id - b.id) }));
  }

  function write(path, body, apply, method = "POST", paymentKey) {
    return runMutation(() => financeRequest(session, path, { method, body, paymentKey }), (saved) => {
      apply(saved);
      if (/^\/(debts|payment-occurrences|recurring-rules)(?:\/|$)/.test(path) && !path.includes("/attachments")) {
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

  function openForm(title, fields, submit, amountDisplay) {
    setError("");
    setForm({ id: globalThis.crypto.randomUUID(), title, fields, submit, amountDisplay });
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
    if (!visible || !data || !planTarget || handledPlanTarget.current === planTarget) return;
    handledPlanTarget.current = planTarget;
    if (planTarget.action) {
      if (planTarget.action === "debt") debtForm();
      if (planTarget.action === "rule") ruleForm();
      return;
    }
    const { section, recordId } = planTarget;
    if (section === "debts" && recordId) setSelectedDebt(recordId);
    if (section === "schedule" && recordId) setExpanded((current) => ({ ...current, schedule: true }));
    setScrollTarget(recordId ? `${section}-${recordId}` : `plan-${section}`);
  });

  useEffect(() => {
    if (!visible || !scrollTarget) return;
    document.getElementById(scrollTarget)?.scrollIntoView({ block: "start" });
    setScrollTarget(null);
  }, [visible, scrollTarget]);

  if (!started && !visible) return null;
  if (!data) return (
    <section className="finance-page" aria-label="Finance plan">
      {error ? <p role="alert">{error} <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></p>
        : <p role="status">Loading your financial plan…</p>}
    </section>
  );

  function debtForm(debt) {
    const terms = [
      ...(debt ? [] : [fundingAccount("Account receiving borrowed funds", debt?.currency)]),
      text("creditor_name", "Creditor", { value: debt?.creditor_name, maxLength: 160 }),
      text("annual_interest_rate", "Annual interest rate (%)", { type: "number", min: 0, max: "999.999999", step: "0.000001", value: debt?.annual_interest_rate ?? "0" }),
      choice("interest_method", "Interest method", ["simple", "compound", "fixed"], debt?.interest_method ?? "simple"),
      choice("payment_frequency", "Payment frequency", [["irregular", "Flexible (pay anytime)"], "weekly", "biweekly", "monthly", "quarterly", "yearly"], debt?.payment_frequency ?? "monthly"),
      dateField("next_due_date", "Next due date", debt?.next_due_date ?? ""),
      dateField("maturity_date", "Maturity date", debt?.maturity_date ?? ""),
      money("minimum_payment", "Minimum payment", debt?.minimum_payment ?? "0"),
    ];
    const fields = [...terms, money("original_principal", "Original principal", debt?.original_principal),
      ...(debt ? [] : [money("remaining_principal", "Current principal (optional)", "", false)])];
    openForm(debt ? "Edit debt" : "Add a debt", fields, (values) => {
      const body = { ...values, account_id: Number(values.account_id),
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
        update("debts", savedDebt);
        if (borrowingTransaction) cacheLedgerChange(null, borrowingTransaction);
      }, debt ? "PATCH" : "POST");
    }, { field: "original_principal", label: "Original principal", currency: debt?.currency ?? defaultCurrency });
  }

  function splitFields(payment) {
    return [
      money("principal_paid", "Principal", payment?.principal_paid ?? "0"),
      money("interest_paid", "Interest", payment?.interest_paid ?? "0"),
      money("fees_paid", "Fees", payment?.fees_paid ?? "0"),
    ];
  }

  function cacheDebtPayment(debt, payment) {
    setData((current) => current.payments.some(({ id }) => id === payment.id) ? current : ({
      ...current,
      payments: upsert(current.payments, payment),
      debts: current.debts.map((item) => {
        if (item.id !== debt.id) return item;
        const remaining = maxZero(cents(item.remaining_principal) - cents(payment.principal_paid));
        return { ...item, remaining_principal: decimal(remaining), status: remaining === 0n ? "principal_paid" : item.status };
      }),
    }));
  }

  function cachePaymentTransaction(id, accountId, total, paidOn, category, description) {
    cacheLedgerChange(null, {
      id, account_id: accountId, amount: total, date: paidOn, category, description, is_income: false, managed: true,
    });
  }

  function debtPaymentForm(debt, payment) {
    const path = `/debts/${debt.id}/payments`;
    openForm(payment ? "Edit debt payment" : "Record a debt payment", [
      dateTimeField("paid_on", "Payment date and time (Manila)", payment?.paid_on ?? manilaDateTimeInput(new Date()), true), ...splitFields(payment),
    ], (values, key) => {
      const body = { ...values, paid_on: manilaDateTimeToIso(values.paid_on) };
      if (!payment) return write(path, body, (saved) => {
        cacheDebtPayment(debt, saved);
      }, "POST", key);
      return write(`${path}/${payment.id}`, { ...body, expected_revision: payment.revision ?? 0 }, (saved) => {
        update("debts", saved.debt);
        update("payments", saved.payment);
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
    }, { label: "Total payment", currency: debt.currency, sum: ["principal_paid", "interest_paid", "fees_paid"] });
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
        .map((debt) => [String(debt.id), debt.creditor_name + " ? " + debt.currency]), "", false),
    ], (values) => write(paths.rules, {
      ...values, currency: values.currency.toUpperCase(), debt_id: Number(values.debt_id) || null,
    }, (saved) => update("rules", saved)),
    { field: "amount", label: "Expected payment", currency: defaultCurrency });
  }

  function occurrencePaymentForm(occurrence, rule) {
    const debt = data.debts.find(({ id }) => id === rule.debt_id);
    const remaining = decimal(cents(occurrence.amount) - cents(occurrence.paid_amount));
    openForm("Record a scheduled payment", [
      ...(debt ? [] : [fundingAccount("Funding account", occurrence.currency)]),
      dateTimeField("paid_on", "Payment date and time (Manila)", manilaDateTimeInput(new Date()), true),
      ...(debt ? splitFields() : [money("amount", "Payment amount", remaining)]),
    ], ({ account_id, paid_on: enteredPaidOn, amount: requested, ...split }, key) => {
      const paidOn = manilaDateTimeToIso(enteredPaidOn);
      const total = debt ? decimal(cents(split.principal_paid) + cents(split.interest_paid) + cents(split.fees_paid)) : requested;
      const accountId = debt ? undefined : Number(account_id);
      const base = debt ? { paid_on: paidOn, amount: total }
        : { account_id: accountId, paid_on: paidOn, amount: total };
      const body = debt ? { ...base, debt_split: { paid_on: paidOn, ...split } } : base;
      return write(`/payment-occurrences/${occurrence.id}/payments`, body, (saved) => {
        const paid = cents(occurrence.paid_amount) + cents(saved.amount);
        update("occurrences", { ...occurrence, paid_amount: decimal(paid), status: paid >= cents(occurrence.amount) ? "paid" : "partially_paid" });
        setHistory((current) => ({
          ...current,
          [occurrence.id]: { ...current[occurrence.id], rows: upsert(current[occurrence.id]?.rows || [], saved) },
        }));
        if (debt) cacheDebtPayment(debt, { ...body.debt_split, id: saved.debt_payment_id, debt_id: debt.id,
          created_at: saved.created_at, total: saved.amount });
        else cachePaymentTransaction(saved.transaction_id, accountId, saved.amount, paidOn, rule.category, rule.name);
      }, "POST", key);
    }, debt
      ? { label: "Total payment", currency: occurrence.currency, sum: ["principal_paid", "interest_paid", "fees_paid"] }
      : { field: "amount", label: "Payment amount", currency: occurrence.currency });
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
  const reportCurrencies = [...new Set([...currencies, ...data.debts.map(({ currency }) => currency)])].sort();
  const scheduled = data.occurrences.filter(({ status }) => !["paid", "skipped", "cancelled"].includes(status))
    .sort((a, b) => a.due_on.localeCompare(b.due_on));
  const occurrencesByDate = [...scheduled, ...data.occurrences
    .filter(({ status }) => ["paid", "skipped", "cancelled"].includes(status))
    .sort((a, b) => b.due_on.localeCompare(a.due_on))];
  const standalone = data.debts.filter((debt) => debt.next_due_date && debt.status !== "archived"
    && !data.rules.some((rule) => rule.enabled && rule.debt_id === debt.id));

  const due = [
    ...scheduled.map((row) => ({ ...row, section: "schedule", outstanding: cents(row.amount) - cents(row.paid_amount) })),
    ...standalone.map((row) => ({ ...row, section: "debts", name: row.creditor_name,
      due_on: row.next_due_date, outstanding: cents(row.minimum_payment) })),
  ].sort((a, b) => a.due_on.localeCompare(b.due_on));
  const debtStatus = (row) => {
    if (row.status === "principal_paid") return "paid";
    if (row.status !== "active") return row.status;
    if (row.next_due_date && row.next_due_date < today) return "overdue";
    return cents(row.remaining_principal) < cents(row.original_principal) ? "partially_paid" : "active";
  };
  const activity = visible ? buildFinanceActivity({
    accounts, transactions: [], planData: data, onPlan: onPlanNavigate, onHistory,
  }) : [];
  const historyLoading = Object.values(paymentState).some((status) => status.loading);
  const historyFailed = Object.values(paymentState).some((status) => status.error);
  const badge = (status) => <span className={`plan-status is-${status}`}>{humanize(status)}</span>;
  const recordPayment = (debt) => debt.status !== "archived" && (
    <button className="plan-primary plan-payment-action" type="button"
      onClick={() => debtPaymentForm(debt)}><Wallet size={15} aria-hidden="true" /> Record payment</button>
  );
  const editDebt = (debt) => (
    <button className="icon-button plan-debt-icon" type="button" title="Edit debt"
      aria-label={`Edit debt for ${debt.creditor_name}`} onClick={() => debtForm(debt)}>
      <Pencil size={16} aria-hidden="true" />
    </button>
  );

  return (
    <section className="finance-page plan-workspace" aria-label="Financial plan">
      {error && <p role="alert" className="finance-error">{error}</p>}
      {historyFailed && <div className="plan-history-alert" role="alert">
        <p>Some payment histories are unavailable. Affected totals are hidden.</p>
        <button type="button" disabled={historyLoading} onClick={retryPaymentHistory}>Retry payment history</button>
      </div>}
      {form && <FinanceForm key={form.id} {...form} onClose={() => setForm((current) => current === form ? null : current)} />}
      <section className="plan-summary" aria-labelledby="plan-summary-title">
        <h2 id="plan-summary-title">Financial summary</h2>
        {!reportCurrencies.length && <p className="plan-empty">Add an account or debt to start tracking your plan.</p>}
        {reportCurrencies.map((currency) => {
          const total = monthTotals.get(currency);
          const debts = data.debts.filter((row) => row.currency === currency);
          const outstanding = debts.reduce((sum, row) => sum + cents(row.remaining_principal), 0n);
          const totalsUnavailable = debts.some(({ id }) => paymentState[id]?.error || paymentState[id]?.loading);
          const metrics = [
            ["Outstanding debt", outstanding, "Remaining principal", CreditCard],
            ["Principal paid", totalsUnavailable ? null : total?.principal ?? 0n, "This month", CircleDollarSign],
            ["Interest paid", totalsUnavailable ? null : total?.interest ?? 0n, "This month", CircleDollarSign],
            ["Payments due", due.filter((row) => row.currency === currency)
              .reduce((sum, row) => sum + row.outstanding, 0n), "Scheduled and overdue", Wallet],
          ];
          return <section key={currency} className="plan-currency" aria-label={`${currency} summary`}>
            <h3>{currency}</h3>
            <div className="plan-metrics">{metrics.map(([label, value, caption, Icon]) => (
              <article key={label} className="plan-metric">
                <div><Icon size={16} aria-hidden="true" />{label}</div>
                <strong>{value === null ? "—" : amount(value, currency)}</strong><small>{caption}</small>

              </article>
            ))}</div>
          </section>;
        })}
      </section>
      <section id="plan-debts" className="plan-debt-section" aria-labelledby="plan-debts-title">
        <h2 id="plan-debts-title">Debts</h2>
        {!data.debts.length && <p className="plan-empty">No debts yet. Use + to add a debt.</p>}
        {data.debts.length > 0 && <div className="plan-debt-table">
          <table><thead><tr><th>Creditor</th><th>Original</th><th>Remaining</th><th>Interest</th><th>Next due</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{data.debts.map((debt) => <tr key={debt.id}>
              <th scope="row">{debt.creditor_name}<small className="muted-cell">
                {accounts.find(({ id }) => id === debt.account_id)?.account_name ?? "Account"}
              </small></th>
              <td>{formatMoney(debt.original_principal, debt.currency)}</td>
              <td>{formatMoney(debt.remaining_principal, debt.currency)}</td>
              <td>{Number(debt.annual_interest_rate)}%</td>
              <td>{debt.next_due_date ? formatDate(debt.next_due_date) : "Unscheduled"}</td>
              <td>{badge(debtStatus(debt))}</td>
              <td><div className="plan-debt-row-actions">
                <button className="icon-button plan-debt-icon" type="button" aria-expanded={selectedDebt === debt.id}
                  aria-controls={`debts-${debt.id}`}
                  title={selectedDebt === debt.id ? "Hide details" : "View details"}
                  aria-label={`${selectedDebt === debt.id ? "Hide details" : "View details"} for ${debt.creditor_name}`}
                onClick={() => {
                  setSelectedDebt(selectedDebt === debt.id ? null : debt.id);
                  if (selectedDebt !== debt.id) setScrollTarget(`debts-${debt.id}`);
                }}><Eye size={17} aria-hidden="true" /></button>
                {editDebt(debt)}
                {recordPayment(debt)}</div></td>
            </tr>)}</tbody>
          </table>
        </div>}
        <div className="finance-grid plan-debt-cards">{data.debts.map((debt) => <div key={debt.id}
          className={selectedDebt === debt.id ? "plan-debt-selected" : ""}>
          <article id={`debts-${debt.id}`} className="finance-card plan-debt-card">
          <div className="plan-debt-heading"><h3>{debt.creditor_name}</h3>{badge(debtStatus(debt))}</div>
          <div className="plan-debt-balance">
            <span>Remaining principal</span><strong>{formatMoney(debt.remaining_principal, debt.currency)}</strong>
          </div>
          <Details rows={[
            ["Associated account", accounts.find(({ id }) => id === debt.account_id)?.account_name ?? "Account"],
            ["Original principal", formatMoney(debt.original_principal, debt.currency)],
            ["Minimum payment", formatMoney(debt.minimum_payment, debt.currency)],
            ["Annual interest", `${Number(debt.annual_interest_rate)}%`],
            ["Next due", debt.next_due_date ? formatDate(debt.next_due_date) : "Unscheduled"],
          ]} />
          <div className="finance-actions plan-debt-actions">
            {recordPayment(debt)}
            {editDebt(debt)}
            <button type="button" disabled={busy} onClick={() => action(() => write(`/debts/${debt.id}`, {
              archived: debt.status !== "archived",
            }, (saved) => update("debts", saved), "PATCH"))}>{debt.status === "archived" ? "Restore" : "Archive"}</button>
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
        </article></div>)}</div>
      </section>
      <section id="plan-upcoming" className="plan-section plan-obligations" aria-labelledby="plan-upcoming-title">
        <div className="finance-heading"><h2 id="plan-upcoming-title"><CalendarDays size={18} /> Upcoming and overdue</h2>
          {viewAll("upcoming", "payments", due.length)}</div>
        {!due.length ? <p className="plan-empty">No upcoming or overdue payments.</p>
          : <ul id="plan-list-upcoming" className="plan-due-list">{preview("upcoming", due).map((row) => (
            <li key={`${row.section}-${row.id}`}>
              <button type="button" onClick={() => onPlanNavigate(row.section, row.id)}>
                <span><strong>{row.name}</strong><small>{formatDate(row.due_on)}</small></span>
                <span><strong>{amount(row.outstanding, row.currency)}</strong>
                  {badge(row.due_on < today ? "overdue" : row.status === "partially_paid" ? "partially_paid" : "upcoming")}</span>
              </button>
            </li>
          ))}</ul>}
      </section>
      <div className="plan-section-grid">
      <section id="plan-rules" className="plan-section" aria-labelledby="plan-rules-title">
        <div className="finance-heading"><h2 id="plan-rules-title">Recurring bills</h2>{viewAll("rules", "bills", data.rules.length)}</div>
        {!data.rules.length && <p className="plan-empty">No recurring bills. Use + to schedule a payment.</p>}
        <div id="plan-list-rules" className="plan-line-list">{preview("rules", data.rules).map((rule) => <Card compact key={rule.id} title={rule.name}
          subtitle={`${formatMoney(rule.amount, rule.currency)} ? ${humanize(rule.frequency)} ? ${rule.enabled ? "Active" : "Paused"}`}>
          <div className="finance-actions"><button type="button" disabled={busy}
            onClick={() => action(() => write(`/recurring-rules/${rule.id}`, { enabled: !rule.enabled },
              (saved) => update("rules", saved), "PATCH"))}>{rule.enabled ? "Pause" : "Resume"}</button></div>
        </Card>)}</div>
      </section>
      <section id="plan-schedule" className="plan-section" aria-labelledby="plan-schedule-title">
        <div className="finance-heading"><h2 id="plan-schedule-title">Scheduled payments</h2><div className="finance-actions">
          {viewAll("schedule", "scheduled payments", data.occurrences.length)}
          <button type="button" disabled={busy || Boolean(form)}
          onClick={() => action(async () => {
            const occurrences = await getFinanceCollection(session, paths.occurrences);
            setData((current) => ({ ...current, occurrences }));
          })}>Check schedule</button></div></div>
        {!data.occurrences.length && <p className="plan-empty">No scheduled occurrences yet. They appear after the reminder job runs.</p>}
        <div id="plan-list-schedule" className="plan-line-list">{preview("schedule", occurrencesByDate).map((row) => {
          const rule = data.rules.find(({ id }) => id === row.rule_id);
          const open = !["paid", "skipped", "cancelled"].includes(row.status);
          return <Card compact key={row.id} id={`schedule-${row.id}`} title={row.name} subtitle={`${formatDate(row.due_on)} ? ${humanize(row.status)}${open && row.status !== "overdue" && row.due_on < today ? " ? Overdue" : ""}`}>
            <Details rows={[["Scheduled", formatMoney(row.amount, row.currency)], ["Paid", formatMoney(row.paid_amount, row.currency)]]} />
            <div className="finance-actions">
              {open && rule && <button type="button" disabled={!rule.debt_id && !accountOptions(row.currency).length}
                onClick={() => occurrencePaymentForm(row, rule)}>Record payment</button>}
              {open && cents(row.paid_amount) === 0n && ["skipped", "cancelled"].map((disposition) => (
                <button type="button" key={disposition} disabled={busy} onClick={() => action(() => write(
                  `/payment-occurrences/${row.id}`, { disposition }, (saved) => update("occurrences", saved), "PATCH",
                ))}>{disposition === "skipped" ? "Skip" : "Cancel"}</button>
              ))}
              <button type="button" disabled={busy} onClick={() => toggleHistory(row.id)}>History</button>
            </div>
            {opened === row.id && (history[row.id]?.rows?.length ? history[row.id].rows.map((payment) => (
              <p key={payment.id}>{formatMoney(payment.amount, row.currency)} ? {payment.transaction_id
                ? `Entry #${payment.transaction_id}` : `Debt payment #${payment.debt_payment_id}`}</p>
            )) : <p>{busy ? "Loading history?" : "No payments yet."}</p>)}
          </Card>;
        })}</div>
      </section>
      </div>
      <section id="plan-activity" className="plan-section" aria-labelledby="plan-activity-title">
        <div className="finance-heading"><h2 id="plan-activity-title">Debt activity</h2>
          {viewAll("activity", "activity", activity.length)}</div>
        {activity.length ? <FinanceActivityList id="plan-list-activity" items={preview("activity", activity)} />
          : <p className="plan-empty">Debt records and payments will appear here.</p>}
      </section>
    </section>
  );
}
