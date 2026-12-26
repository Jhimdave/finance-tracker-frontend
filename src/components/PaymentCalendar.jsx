import { useMemo, useState } from "react";
import DialogShell from "../ui/DialogShell.jsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatDate, formatMoney, getCalendarCells, toDateKey } from "../utils/finance.js";
import { cents, decimal } from "../utils/ledgerCache.js";
import { paymentDays } from "../utils/paymentCalendar.js";

export default function PaymentCalendar({ data, today, error, busy, onPay, onEdit, onSkip }) {
  const [selected, select] = useState(today);
  const [open, setOpen] = useState(false);
  const days = useMemo(() => paymentDays(data), [data]);
  const year = Number(selected.slice(0, 4));
  const month = Number(selected.slice(5, 7)) - 1;
  const title = new Date(year, month, 1).toLocaleDateString("en", { month: "long", year: "numeric" });
  function move(offset) {
    const date = new Date(year, month + offset, 1);
    select(toDateKey(date.getFullYear(), date.getMonth(), 1));
  }
  const items = days.get(selected) || [];
  return <section className="panel payment-calendar" aria-label="Payment calendar">
    <div className="pc-bar">
      <h2>Payment calendar</h2>
      <div className="pc-controls">
        <button type="button" onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <strong aria-live="polite">{title}</strong>
        <button type="button" onClick={() => move(1)} aria-label="Next month"><ChevronRight size={18} /></button>
        <button type="button" onClick={() => select(today)}>Today</button>
      </div>
    </div>
      <div className="pc-key"><span><i /> Unpaid or overdue</span><span><i className="settled" /> Fully paid</span></div>
      <div className="pc-month">
        {["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(label => <small key={label}>{label}</small>)}
        {getCalendarCells(year, month).map((day, index) => {
          if (!day) return <span key={"pad" + index} />;
          const date = toDateKey(year, month, day);
          const rows = days.get(date) || [];
          const paid = rows.filter(row => row.paid).length;
          const unpaid = rows.length - paid;
          return <button key={date} type="button" aria-pressed={date === selected}
            aria-current={date === today ? "date" : undefined} onClick={() => { select(date); setOpen(true); }}
            aria-label={formatDate(date) + ", " + unpaid + " unpaid, " + paid + " paid"}>
            {day}<span>{unpaid > 0 && <i />}{paid > 0 && <i className="settled" />}</span>
          </button>;
        })}
      </div>
      {open && <DialogShell title={formatDate(selected)} description="Scheduled repayments"
        className="pc-dialog" dismissible={!busy} onClose={() => setOpen(false)}>
        <div className="pc-details" aria-live="polite">
        {error && <p role="alert">{error}</p>}
        {!items.length && <p>No repayments scheduled for this day.</p>}
        {items.map(item => {
          const { kind, record, paid, remaining, amount } = item;
          const partial = kind === "debt" ? cents(record.remaining_principal) < cents(record.original_principal)
            : remaining < cents(amount);
          return <div className="pc-row" key={kind + record.id}>
            <div><strong>{item.name}</strong><small>{item.description}</small></div>
            <div><strong>{formatMoney(amount, record.currency)}</strong>
              <small className={paid ? "settled" : "outstanding"}>
                {paid ? "Fully paid" : [selected < today && "Overdue", partial ? "Partially paid" : "Unpaid"].filter(Boolean).join(" ? ")}
              </small>
              {!paid && remaining !== cents(amount) && <small>{formatMoney(decimal(remaining), record.currency)} remaining</small>}
            </div>
            {!paid && <div className="pc-actions">
              {kind === "debt" && <button type="button" onClick={() => { setOpen(false); onEdit(record); }}>Edit debt</button>}
              {kind === "schedule" && !cents(record.paid_amount) && <button type="button" disabled={busy} onClick={() => onSkip(record)}>Skip payment</button>}
              <button type="button" disabled={busy} onClick={() => {
                if (kind !== "loan") setOpen(false);
                onPay(item);
              }}>
              {kind === "loan" ? "Mark paid" : "Record payment"}
              </button>
            </div>}
            {!paid && kind === "loan" && <small>Marking paid updates history only. Your account balance stays unchanged.</small>}
          </div>;
        })}
        </div>
      </DialogShell>}
  </section>;
}
