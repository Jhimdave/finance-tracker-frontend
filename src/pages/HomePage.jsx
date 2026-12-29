import { useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import StatCard from "../ui/StatCard.jsx";
import TransactionList from "../components/TransactionList.jsx";
import { dashboardActivity } from "../utils/dashboard.js";
import { formatDate, formatMoney, getCalendarCells, getManilaDateKey, groupAmountsByCurrency,
  isOrdinaryIncome, isTransfer, isBorrowedFunds, isLentFunds, isDebtPayment, toDateKey } from "../utils/finance.js";

function indicator(row) {
  if (isOrdinaryIncome(row)) return "Income";
  if (isTransfer(row) || isBorrowedFunds(row) || isLentFunds(row) || isDebtPayment(row)) return "Other";
  return "Expense";
}

export default function HomePage({ accounts, transactions, incomeAccount, planning, selectedDate,
  onSelectDate, onAddTransaction, onNavigate, onEdit, onDelete }) {
  const today = getManilaDateKey();
  const [monthKey, setMonth] = useState(today.slice(0, 7));
  const [year, month] = monthKey.split("-").map(Number);
  const title = new Date(year, month - 1, 1).toLocaleDateString("en", { month: "long", year: "numeric" });
  const { days, expenses, income } = useMemo(() => dashboardActivity(transactions, incomeAccount?.id, today),
    [transactions, incomeAccount, today]);
  const totals = groupAmountsByCurrency(expenses, accounts);
  const previous = useRef(null);
  const back = useRef(null);
  function move(offset) {
    const date = new Date(year, month - 1 + offset, 1);
    setMonth(toDateKey(date.getFullYear(), date.getMonth(), 1).slice(0, 7));
  }
  function showDay(date, button) {
    previous.current = { button, scroll: window.scrollY };
    onSelectDate(date);
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      back.current?.focus({ preventScroll: true });
    });
  }
  function returnHome() {
    onSelectDate("");
    requestAnimationFrame(() => {
      previous.current?.button.focus({ preventScroll: true });
      window.scrollTo(0, previous.current?.scroll || 0);
    });
  }
  const actions = <div className="day-entry-actions">
    <button className="day-entry-expense" onClick={() => onAddTransaction(false, selectedDate || today)} type="button"><ArrowUpRight size={17} /> Add expense</button>
    <button className="day-entry-income" onClick={() => onAddTransaction(true, selectedDate || today)} type="button"><ArrowDownLeft size={17} /> Add income</button>
  </div>;
  const entries = days.get(selectedDate) || [];
  return <>
    <div hidden={Boolean(selectedDate)}>
      <main className="page-content home-content dashboard-panel">
        <div className="day-entry-bar"><strong>Today</strong>{actions}</div>
        <section className="stats-grid home-stats" aria-label="Financial summary">
          <StatCard icon={ArrowUpRight} label="Today's Expenses" tone="red" note={formatDate(today)}
            value={totals.length ? <span className="multi-currency-value">{totals.map(row =>
              <span key={row.currency}>{formatMoney(row.amount, row.currency)}</span>)}</span>
              : formatMoney(0, accounts[0]?.currency)} />
          <StatCard icon={ArrowDownLeft} label="Month's Budget" tone="green"
            note={<button className="text-link" type="button" onClick={() => onNavigate("wallet")}>
              {incomeAccount ? incomeAccount.account_name + " · Change" : "Add a wallet account"}</button>}
            value={incomeAccount ? formatMoney(income, incomeAccount.currency) : "—"} />
        </section>
        <section className="panel payment-calendar activity-calendar" aria-label="Transaction calendar">
          <div className="pc-bar">
            <h2>Transactions</h2>
            <div className="pc-controls">
              <button type="button" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft size={18} /></button>
              <strong aria-live="polite">{title}</strong>
              <button type="button" aria-label="Next month" onClick={() => move(1)}><ChevronRight size={18} /></button>
              <button type="button" onClick={() => setMonth(today.slice(0, 7))}>Today</button>
            </div>
          </div>
          <div className="pc-key"><span><i /> Expense</span><span><i className="settled" /> Income</span><span><i className="other" /> Other activity</span></div>
          <div className="pc-month">
            {["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(day => <small key={day}>{day}</small>)}
            {getCalendarCells(year, month - 1).map((day, index) => {
              if (!day) return <span key={index} />;
              const date = toDateKey(year, month - 1, day);
              const rows = days.get(date) || [];
              const flags = new Set(rows.map(indicator));
              return <button key={date} type="button" aria-current={date === today ? "date" : undefined}
                aria-label={[formatDate(date), rows.length + " transactions", ...flags].join(", ")}
                onClick={event => showDay(date, event.currentTarget)}>
                {day}<span>{flags.has("Expense") && <i />}{flags.has("Income") && <i className="settled" />}
                  {flags.has("Other") && <i className="other" />}</span>
              </button>;
            })}
          </div>
        </section>
        {planning}
        
        <article className="panel transactions-panel">
          <div className="panel-heading"><h2>Recent transactions</h2>
            <button className="text-link" type="button" onClick={() => onNavigate("transactions")}>History →</button></div>
          <TransactionList accounts={accounts} transactions={transactions} limit={8} groupByDay emptyMessage="No activity yet" />
        </article>
      </main>
    </div>
    {selectedDate && <main className="page-content dashboard-panel day-history">
      <button className="text-link" type="button" ref={back} onClick={returnHome}><ArrowLeft size={18} /> Back to calendar</button>
      <div className="day-entry-bar"><h2>{formatDate(selectedDate)}</h2>{actions}</div>
      <article className="panel transactions-panel">
        <div className="panel-heading"><h2>Transactions ({entries.length})</h2></div>
        <TransactionList accounts={accounts} transactions={entries} groupByDay onEdit={onEdit} onDelete={onDelete}
          emptyMessage="No transactions on this date." />
      </article>
    </main>}
  </>;
}
