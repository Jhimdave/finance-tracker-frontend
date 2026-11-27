import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { financeRequest, getFinanceCollection } from "../api/client.js";
import DialogShell from "../ui/DialogShell.jsx";
import FinanceActivityList from "./FinanceActivityList.jsx";
import { buildFinanceActivity } from "../utils/financeActivity.js";

export default function NotificationBell({ session, transactions, warnings, accounts, planData, onOpen, onPlan, onHistory }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(8);
  const unread = rows?.filter((row) => !row.read_at) ?? [];

  async function load() {
    setBusy(true);
    setError("");
    try {
      const result = await getFinanceCollection(session, "/notifications/");
      if (session.active) setRows(result.reverse());
    } catch {
      if (session.active) setError("Payment reminders are unavailable.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { load(); }, [session]);

  async function markRead(items, read = true) {
    setBusy(true);
    setError("");
    try {
      for (const item of items) {
        const updated = await financeRequest(session, `/notifications/${item.id}`, { method: "PATCH", body: { read } });
        if (!session.active) return;
        setRows((current) => current.map((row) => row.id === updated.id ? updated : row));
      }
    } catch {
      setError("Could not mark reminders as read. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const feed = open ? buildFinanceActivity({ accounts, transactions, planData, reminders: rows ?? [], onPlan, onHistory }) : [];

  return <>
    <button className="icon-button notification-bell" aria-label={unread.length ? `Notifications, ${unread.length} unread` : "Notifications"}
      aria-haspopup="dialog" type="button" onClick={() => { onOpen(); setOpen(true); }}>
      <Bell size={19} />{unread.length > 0 && <span aria-hidden="true" />}
    </button>
    {open && <DialogShell title="Notifications" className="notifications-dialog compact-notifications" onClose={() => setOpen(false)}>
      <div className="notifications-content">
        <div className="notification-toolbar">
          <button className="text-link" type="button" disabled={busy} onClick={load}>Check reminders</button>
          {unread.length > 0 && <button className="text-link" type="button" disabled={busy} onClick={() => markRead(unread)}>Mark all as read</button>}
        </div>
        {error && <p role="alert">{error}</p>}
        {!feed.length && <p>{busy ? "Loading activity?" : "No activity yet."}</p>}
        <FinanceActivityList items={feed.slice(0, limit)} onOpenItem={() => setOpen(false)} busy={busy}
          onRead={(reminder) => markRead([reminder], !reminder.read_at)} />
        {feed.length > limit && <button className="text-link" type="button" onClick={() => setLimit(feed.length)}>View full activity</button>}
        {warnings.map((row) => <button key={row.id} className="text-link" type="button" onClick={() => { setOpen(false); onPlan("budgets"); }}>
          Weekly {row.currency} budget {row.over ? "exceeded" : "nearly spent"}
        </button>)}
      </div>
    </DialogShell>}
  </>;
}
