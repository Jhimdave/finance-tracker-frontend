import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { formatDate, getCalendarCells, getManilaDateKey, isBorrowedFunds, toDateKey } from "../utils/finance.js";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dateKey = (date) => toDateKey(date.getFullYear(), date.getMonth(), date.getDate());

export default function DatePicker({ label = "Date", value, onChange, transactions = [], compact = false, placeholder }) {
  const id = useId();
  const dialog = useRef(null);
  const today = dateKey(new Date());
  const selected = value || today;
  const [month, setMonth] = useState(() => new Date(`${selected}T00:00:00`));
  const [open, setOpen] = useState(false);
  const [focusDate, setFocusDate] = useState("");
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(month);
  const activity = new Map();
  transactions.forEach((item) => {
    const key = getManilaDateKey(item.date);
    const flags = activity.get(key) || new Set();
    flags.add(item.category?.trim().toLowerCase() === "transfer" ? "transfer" : isBorrowedFunds(item) ? "borrowed" : item.is_income ? "income" : "expense");
    activity.set(key, flags);
  });

  useEffect(() => {
    if (open && focusDate) dialog.current?.querySelector(`[data-date="${focusDate}"]`)?.focus();
  }, [open, focusDate, month]);

  function show() {
    setMonth(new Date(`${selected}T00:00:00`));
    setFocusDate(selected);
    setOpen(true);
    dialog.current.showModal();
  }

  function choose(date) {
    onChange(date);
    dialog.current.close();
  }

  function moveDay(event, current) {
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const next = new Date(`${current}T00:00:00`);
    next.setDate(next.getDate() + offsets[event.key]);
    setMonth(new Date(next.getFullYear(), next.getMonth(), 1));
    setFocusDate(dateKey(next));
  }

  return (
    <div className={`field date-picker${compact ? " is-compact" : ""}`}>
      {!compact && <span id={`${id}-label`}>{label}</span>}
      <button aria-label={`${label}: ${value ? formatDate(selected) : "choose a date"}`} aria-expanded={open} aria-haspopup="dialog" className="date-picker-trigger" onClick={show} type="button">
        <CalendarDays aria-hidden="true" size={18} /><span>{!value && placeholder ? placeholder : formatDate(selected)}</span>
      </button>
      <dialog aria-labelledby={`${id}-title`} className="date-picker-dialog" ref={dialog} onClose={() => setOpen(false)} onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }} onClick={(event) => {
        if (event.target === event.currentTarget) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.current.close();
        }
      }}>
        <header className="date-picker-header"><div><span className="section-eyebrow">{label}</span><h2 id={`${id}-title`}>Choose a day</h2></div><button aria-label="Close calendar" className="icon-button" onClick={() => dialog.current.close()} type="button"><X size={19} /></button></header>
        <div className="date-picker-month">
          <button aria-label="Previous month" className="icon-button" onClick={() => setMonth(new Date(year, monthIndex - 1, 1))} type="button"><ChevronLeft size={18} /></button>
          <div className="date-picker-month-selects">
            <select aria-label="Month" onChange={(event) => setMonth(new Date(year, Number(event.target.value), 1))} value={monthIndex}>
              {Array.from({ length: 12 }, (_, index) => <option key={index} value={index}>{new Intl.DateTimeFormat(undefined, { month: "long" }).format(new Date(2026, index, 1))}</option>)}
            </select>
            <select aria-label="Year" onChange={(event) => setMonth(new Date(Number(event.target.value), monthIndex, 1))} value={year}>
              {Array.from({ length: Math.max(new Date().getFullYear() + 5, year) - Math.min(new Date().getFullYear() - 30, year) + 1 }, (_, index) => Math.min(new Date().getFullYear() - 30, year) + index).map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
          <button aria-label="Next month" className="icon-button" onClick={() => setMonth(new Date(year, monthIndex + 1, 1))} type="button"><ChevronRight size={18} /></button>
        </div>
        <div aria-label={monthLabel} className="date-picker-days" role="group">
          {weekdays.map((day) => <span aria-hidden="true" className="date-picker-weekday" key={day}>{day}</span>)}
          {getCalendarCells(year, monthIndex).map((day, index) => {
            if (!day) return <span aria-hidden="true" key={`empty-${index}`} />;
            const date = toDateKey(year, monthIndex, day);
            const flags = activity.get(date);
            return <button aria-current={date === today ? "date" : undefined} aria-label={`${formatDate(date)}${flags ? `, ${[...flags].join(" and ")} recorded` : ""}`} aria-pressed={date === selected} className="date-picker-day" data-date={date} key={date} onClick={() => choose(date)} onKeyDown={(event) => moveDay(event, date)} type="button"><span>{day}</span><span aria-hidden="true" className="date-activity-dots">{flags && [...flags].map((type) => <i className={`date-dot-${type}`} key={type} />)}</span></button>;
          })}
        </div>
        {transactions.length > 0 && <div className="date-picker-legend"><span><i className="date-dot-expense" /> Expense</span><span><i className="date-dot-income" /> Income</span><span><i className="date-dot-transfer" /> Transfer</span>{[...activity.values()].some((flags) => flags.has("borrowed")) && <span><i className="date-dot-borrowed" /> Borrowed</span>}</div>}
        <footer className="date-picker-footer"><span>Select a day to continue</span><button onClick={() => choose(today)} type="button">Go to today</button></footer>
      </dialog>
    </div>
  );
}
