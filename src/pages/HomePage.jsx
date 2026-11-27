import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, TrendingUp } from "lucide-react";

import DatePicker from "../ui/DatePicker.jsx";
import PeriodFilter, { periodDescriptions } from "../ui/PeriodFilter.jsx";
import StatCard from "../ui/StatCard.jsx";
import TransactionList from "../components/TransactionList.jsx";
import { filterTransactionsByPeriod, formatDate, formatMoney, getManilaDateKey, groupAmountsByCurrency, isDebtPayment, isLentFunds, isOrdinaryIncome, isTransfer } from "../utils/finance.js";

function CurrencySummary({ values }) {
  if (!values.length) return "—";
  if (values.length === 1) return formatMoney(values[0].amount, values[0].currency);
  return <span className="multi-currency-value">{values.map(({ currency, amount }) => <span key={currency}>{formatMoney(amount, currency)}</span>)}</span>;
}

export default function HomePage({ accounts, transactions, onNavigate, planning, selectedDate = "", onSelectDate, onAddTransaction }) {
  const now = new Date();
  const today = getManilaDateKey(now);
  const [period, setPeriod] = useState(() => selectedDate && selectedDate !== today ? "day" : "today");
  const entryDate = selectedDate || today;
  const viewingDay = period === "day" && selectedDate;
  const activity = viewingDay ? transactions.filter((item) => getManilaDateKey(item.date) === selectedDate) : filterTransactionsByPeriod(transactions, period);
  const recent = period === "today" ? transactions : activity;
  const income = groupAmountsByCurrency(activity.filter(isOrdinaryIncome), accounts);
  const expenses = groupAmountsByCurrency(activity.filter((item) => (
    !item.is_income && !isTransfer(item) && !isLentFunds(item) && !isDebtPayment(item)
  )), accounts);
  const currencies = [...new Set(accounts.map((account) => account.currency || "PHP"))];
  const fillEmpty = (values) => values.length ? values : currencies.map((currency) => ({ currency, amount: 0 }));
  const net = [...new Set([...income, ...expenses].map((item) => item.currency))].map((currency) => ({
    currency,
    amount: (income.find((item) => item.currency === currency)?.amount || 0) - (expenses.find((item) => item.currency === currency)?.amount || 0),
  }));
  const periodLabel = viewingDay ? formatDate(selectedDate) : periodDescriptions[period];
  const todayLabel = new Intl.DateTimeFormat(undefined, {
    weekday: "long", month: "long", day: "numeric", timeZone: "Asia/Manila",
  }).format(new Date(`${viewingDay ? selectedDate : today}T00:00:00+08:00`));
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
      </section>
      {planning}
      <section className="home-recent">
        <article className="panel transactions-panel">
          <div className="panel-heading">
            <div><h2>{period === "today" ? "Recent transactions" : periodLabel + " activity"}</h2><p>Income, borrowed funds, money lent, expenses and transfers, organized by day</p></div>
            <button className="text-link" onClick={() => onNavigate("transactions", viewingDay ? selectedDate : "")} type="button">History →</button>
          </div>
          <TransactionList accounts={accounts} limit={8} transactions={recent} groupByDay emptyMessage={`No activity ${viewingDay ? "on this day" : period === "today" ? "yet" : "in this period"}`} />
          {recent.length > 8 && <button className="panel-footer-link" onClick={() => onNavigate("transactions", viewingDay ? selectedDate : "")} type="button">Showing the latest 8 entries · Open history →</button>}
        </article>
      </section>
    </main>
  );
}
