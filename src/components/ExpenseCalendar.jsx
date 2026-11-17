import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { formatMoney, getCalendarCells, getDailyExpenseTotals, toDateKey } from "../utils/finance.js";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function ExpenseCalendar({ accounts, transactions, selectedDate, onSelectDate }) {
  const [month, setMonth] = useState(() => {
    const now = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const currencies = useMemo(() => [...new Set(accounts.map((account) => account.currency || "PHP"))].sort(), [accounts]);
  const [currency, setCurrency] = useState(currencies[0] || "PHP");

  useEffect(() => {
    if (currencies.length && !currencies.includes(currency)) setCurrency(currencies[0]);
  }, [currencies, currency]);

  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const days = getCalendarCells(year, monthIndex);
  const dailyTotals = getDailyExpenseTotals(transactions, accounts, currency);
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(month);
  const today = new Date();
  const todayKey = toDateKey(today.getFullYear(), today.getMonth(), today.getDate());
  const hasExpenses = [...dailyTotals.keys()].some((key) => key.startsWith(toDateKey(year, monthIndex, 1).slice(0, 7)));

  function moveMonth(offset) {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  return (
    <article className="panel expense-calendar">
      <div className="panel-heading calendar-heading">
        <div><h2>Expense calendar</h2><p>Daily expenses by account currency</p></div>
        {currencies.length > 1 && (
          <label className="calendar-currency">
            <span className="sr-only">Calendar currency</span>
            <select aria-label="Calendar currency" onChange={(event) => setCurrency(event.target.value)} value={currency}>
              {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="calendar-toolbar">
        <div className="calendar-month"><CalendarDays size={16} /><strong>{monthLabel}</strong></div>
        <div className="calendar-controls">
          <button aria-label="Previous month" className="icon-button" onClick={() => moveMonth(-1)} type="button"><ChevronLeft size={17} /></button>
          <button aria-label="Next month" className="icon-button" onClick={() => moveMonth(1)} type="button"><ChevronRight size={17} /></button>
        </div>
      </div>
      <div className="calendar-grid" role="grid" aria-label={`${monthLabel} expense calendar`}>
        {weekdays.map((day) => <span className="calendar-weekday" key={day} role="columnheader">{day}</span>)}
        {days.map((day, index) => {
          if (!day) return <span aria-hidden="true" className="calendar-empty" key={`empty-${index}`} />;
          const dateKey = toDateKey(year, monthIndex, day);
          const amount = dailyTotals.get(dateKey);
          const isSelected = selectedDate === dateKey;
          return (
            <button
              aria-current={dateKey === todayKey ? "date" : undefined}
              aria-label={`${dateKey}${amount ? `, ${formatMoney(amount, currency)} in expenses` : ", no recorded expenses"}`}
              className={`calendar-day${amount ? " has-expense" : ""}${dateKey === todayKey ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
              key={dateKey}
              onClick={() => onSelectDate(dateKey)}
              role="gridcell"
              type="button"
            >
              <span className="calendar-day-number">{day}</span>
              {amount ? <span className="calendar-day-amount">{formatMoney(amount, currency)}</span> : <span className="calendar-day-empty">—</span>}
            </button>
          );
        })}
      </div>
      <div className={`calendar-summary${hasExpenses ? "" : " quiet"}`}>
        <span className="calendar-legend-dot" />
        {hasExpenses ? `Showing recorded ${currency} expenses. Select a day to view its history.` : `No ${currency} expenses recorded this month.`}
      </div>
    </article>
  );
}
