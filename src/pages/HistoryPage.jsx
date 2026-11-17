import { useRef, useState } from "react";
import { CalendarDays, X } from "lucide-react";
import ActivityBreakdown from "../components/ActivityBreakdown.jsx";
import ExpenseCalendar from "../components/ExpenseCalendar.jsx";
import TransactionList from "../components/TransactionList.jsx";
import { formatDate } from "../utils/finance.js";

export default function HistoryPage({
  accounts,
  allTransactions,
  transactions,
  selectedDate,
  onSelectDate,
  onClearDate,
  onEditTransaction,
  onDeleteTransaction,
}) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const history = useRef(null);

  function selectDay(date) {
    onSelectDate(date);
    setCalendarOpen(false);
    if (window.matchMedia("(max-width: 620px)").matches) {
      requestAnimationFrame(() => history.current?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      }));
    }
  }

  return (
    <main className="page-content history-content">
      <div className="history-toolbar">
        <button aria-controls="history-calendar" aria-expanded={calendarOpen} className="history-calendar-toggle" onClick={() => setCalendarOpen((current) => !current)} type="button"><CalendarDays size={18} />{calendarOpen ? "Hide calendar" : "Show calendar"}</button>
        <span>{selectedDate ? "Showing one selected date" : "Showing the last 7 weeks"}</span>
      </div>
      <div className={`history-calendar-layout${calendarOpen ? "" : " calendar-collapsed"}`}>
        <div hidden={!calendarOpen} id="history-calendar">
          {calendarOpen && <ExpenseCalendar accounts={accounts} transactions={allTransactions} selectedDate={selectedDate} onSelectDate={selectDay} />}
        </div>
      <section className="panel full-panel history-transactions-panel" ref={history}>
        <div className="panel-heading">
          <div>
            <h2 aria-live="polite">{selectedDate ? `History for ${formatDate(selectedDate)}` : "Last 7 weeks"}</h2>
            <p>{transactions.length} {transactions.length === 1 ? "transaction" : "transactions"}{selectedDate ? " on this date" : " across all accounts"}</p>
          </div>
          {selectedDate && <button className="text-link clear-date" onClick={onClearDate} type="button"><X size={14} /> Last 7 weeks</button>}
        </div>
        <TransactionList accounts={accounts} emptyMessage={selectedDate ? "No transactions on this date" : "No transactions in the last 7 weeks"} groupByDay onDelete={onDeleteTransaction} onEdit={onEditTransaction} transactions={transactions} />
      </section>
      </div>
      <article className="panel history-category-panel">
        <div className="panel-heading"><div><h2>Activity breakdown</h2><p>{selectedDate ? formatDate(selectedDate) : "Last 7 weeks"} · all transaction types</p></div></div>
        <ActivityBreakdown accounts={accounts} transactions={transactions} />
      </article>
      {!allTransactions.length && <div className="inline-notice"><CalendarDays size={16} /> Add a transaction to start building your history.</div>}
    </main>
  );
}
