import { formatDate, formatDateTime, getManilaDateKey } from "../utils/finance.js";

const dateTime = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila",
});

export default function FinanceActivityList({ items, id, onOpenItem, onRead, busy }) {
  return <ul className="compact-activity" id={id}>{items.map((item) => <li key={item.key}>
    <button className="compact-activity-link" type="button" onClick={() => { onOpenItem?.(); item.go(); }}>
      <span className="compact-activity-description">
        <strong title={item.label}>{item.label}</strong>
        <small className={item.status === "Overdue" ? "activity-overdue" : ""}>
          {item.status}{item.reminder && item.date ? ` · Due ${formatDate(item.date)}` : ""}
        </small>
      </span>
      <span className="compact-activity-meta">
        {item.value && <strong className={item.tone ? `activity-${item.tone}` : undefined}>
          {item.tone === "income" ? "+" : item.tone === "expense" ? "−" : ""}{item.value}
        </strong>}
        <small title={item.date ? formatDate(getManilaDateKey(item.date)) : undefined}>
          {item.timestamp ? dateTime.format(new Date(item.timestamp))
            : item.date ? /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? formatDate(item.date) : formatDateTime(item.date) : ""}
        </small>
      </span>
    </button>
    {item.reminder && onRead && <button className="text-link" type="button" disabled={busy}
      aria-label={item.reminder.read_at ? "Mark reminder unread" : "Mark reminder read"}
      onClick={() => onRead(item.reminder)}>{item.reminder.read_at ? "Read" : "Unread"}</button>}
  </li>)}</ul>;
}
