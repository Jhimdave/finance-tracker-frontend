import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ReceiptText, TrendingUp } from "lucide-react";
import AccountList from "../components/AccountList.jsx";
import DatePicker from "../ui/DatePicker.jsx";
import PeriodFilter, { periodDescriptions } from "../ui/PeriodFilter.jsx";
import StatCard from "../ui/StatCard.jsx";
import TransactionList from "../components/TransactionList.jsx";
import { filterTransactionsByPeriod, formatDate, formatMoney, groupAmountsByCurrency, isTransfer, toDateKey } from "../utils/finance.js";

function CurrencySummary({ values }) {
  if (!values.length) return "—";
  if (values.length === 1) return formatMoney(values[0].amount, values[0].currency);
  return <span className="multi-currency-value">{values.map(({ currency, amount }) => <span key={currency}>{formatMoney(amount, currency)}</span>)}</span>;
}

export default function HomePage({ accounts, transactions, transactionCounts, onNavigate, onCreateAccount, onEditAccount, onDeleteAccount, selectedDate = "", onSelectDate, onAddTransaction }) {
  const now = new Date();
  const today = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const [period, setPeriod] = useState(() => selectedDate && selectedDate !== today ? "day" : "today");
  const [revealedBalances, setRevealedBalances] = useState(new Set());
  const hiddenBalances = new Set(accounts.filter((account) => !revealedBalances.has(account.id)).map((account) => account.id));
  function toggleBalance(accountId) {
    setRevealedBalances((current) => {
      const next = new Set(current);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  }
  const entryDate = selectedDate || today;
  const viewingDay = period === "day" && selectedDate;
  const activity = viewingDay ? transactions.filter((item) => item.date === selectedDate) : filterTransactionsByPeriod(transactions, period);
  const income = groupAmountsByCurrency(activity.filter((item) => item.is_income && !isTransfer(item)), accounts);
  const expenses = groupAmountsByCurrency(activity.filter((item) => !item.is_income && !isTransfer(item)), accounts);
  const currencies = [...new Set(accounts.map((account) => account.currency || "PHP"))];
  const fillEmpty = (values) => values.length ? values : currencies.map((currency) => ({ currency, amount: 0 }));
  const net = [...new Set([...income, ...expenses].map((item) => item.currency))].map((currency) => ({
    currency,
    amount: (income.find((item) => item.currency === currency)?.amount || 0) - (expenses.find((item) => item.currency === currency)?.amount || 0),
  }));
  const periodLabel = viewingDay ? formatDate(selectedDate) : periodDescriptions[period];
  const todayLabel = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date(`${viewingDay ? selectedDate : today}T00:00:00`));
  function changePeriod(next) {
    setPeriod(next);
    onSelectDate?.("");
  }

  return (
    <main className="page-content home-content">
      <div className="home-toolbar">
        <div><span className="section-eyebrow">YOUR DAILY OVERVIEW</span><h2>{todayLabel}</h2></div>
        <div className="home-date-controls">
          <DatePicker compact label="View a day" value={entryDate} transactions={transactions} onChange={(date) => { onSelectDate?.(date); setPeriod(date === today ? "today" : "day"); }} />
          <PeriodFilter value={period} onChange={changePeriod} />
        </div>
      </div>
      <div className="day-entry-bar">
        <div><strong>{entryDate === today ? "Add to today" : `Add to ${formatDate(entryDate)}`}</strong><span>{entryDate === today ? "Record something as it happens." : "Catch up on this day. The date is filled in for you."}</span></div>
        <div className="day-entry-actions"><button className="day-entry-expense" onClick={() => onAddTransaction?.(false, entryDate)} type="button"><ArrowUpRight size={17} /> Add expense</button><button className="day-entry-income" onClick={() => onAddTransaction?.(true, entryDate)} type="button"><ArrowDownLeft size={17} /> Add income</button></div>
      </div>
      <section className="stats-grid home-stats" aria-label={`${periodLabel} financial summary`}>
        <StatCard icon={ArrowUpRight} label={period === "today" ? "Today's expenses" : "Expenses"} note={periodLabel} tone="red" value={<CurrencySummary values={fillEmpty(expenses)} />} />
        <StatCard icon={ArrowDownLeft} label={period === "today" ? "Today's income" : "Income"} note={periodLabel} tone="green" value={<CurrencySummary values={fillEmpty(income)} />} />
        <StatCard icon={TrendingUp} label="Net cash flow" note="Income minus expenses" tone="blue" value={<CurrencySummary values={fillEmpty(net)} />} />
        <StatCard icon={ReceiptText} label="Activity" note={`${periodLabel} · includes transfer entries`} tone="neutral" value={activity.length} />
      </section>
      <section className="content-grid home-grid">
        <article className="panel transactions-panel">
          <div className="panel-heading">
            <div><h2>{periodLabel} activity</h2><p>Income, expenses and transfers, organized by day</p></div>
            <button className="text-link" onClick={() => onNavigate("transactions", viewingDay ? selectedDate : "")} type="button">History →</button>
          </div>
          <TransactionList accounts={accounts} limit={8} transactions={activity} groupByDay emptyMessage={`No activity ${viewingDay ? "on this day" : period === "today" ? "today" : "in this period"}`} />
          {activity.length > 8 && <button className="panel-footer-link" onClick={() => onNavigate("transactions", viewingDay ? selectedDate : "")} type="button">Showing the latest 8 entries · Open history →</button>}
        </article>
        <article className="panel home-wallet-panel">
          <div className="panel-heading">
            <div><h2>Your wallet</h2><p>Balances stay hidden until you choose to view them.</p></div>
            <button className="text-link" onClick={() => onNavigate("wallet")} type="button">Open wallet →</button>
          </div>
          <AccountList accounts={accounts} onCreate={onCreateAccount} onDelete={onDeleteAccount} onEdit={onEditAccount} transactionCounts={transactionCounts} hiddenBalances={hiddenBalances} onToggleBalance={toggleBalance} />
        </article>
      </section>
    </main>
  );
}
