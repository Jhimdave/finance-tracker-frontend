import { useEffect, useState } from "react";
import { financeRequest } from "../api/client.js";
import { cents, decimal } from "../utils/ledgerCache.js";
import { formatMoney, formatDate, getManilaDateKey } from "../utils/finance.js";

export default function DashboardPlan({ session, spendingVersion, onPlan }) {
  const [payments, setPayments] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const today = getManilaDateKey();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    financeRequest(session, "/dashboard/upcoming-payments?as_of=" + today, { signal })
      .then(result => {
        if (!signal.aborted && session.active) setPayments(result);
      })
      .catch(() => {
        if (!signal.aborted && session.active) setFailed(true);
      });
    return () => controller.abort();
  }, [session, today, spendingVersion, retry]);

  const upcoming = payments ? [
    ...payments.scheduled.map((row) => ({ ...row, area: "schedule", outstanding: decimal(cents(row.amount) - cents(row.paid_amount)) })),
    ...payments.debts.map((row) => ({ ...row, area: "debts", name: row.creditor_name, outstanding: row.minimum_payment })),
  ].sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.due_on.localeCompare(b.due_on)).slice(0, 4) : [];

  return <article className="panel home-plan-panel">
      <div className="home-panel-title"><h2>Upcoming payments</h2><button className="text-link" type="button" onClick={() => onPlan("schedule")}>Schedule</button></div>
      {failed ? <p>Payment data unavailable. <button className="text-link" type="button" onClick={() => setRetry((n) => n + 1)}>Retry</button></p>
        : payments === null ? <p role="status">Loading payments…</p>
        : !upcoming.length ? <p>No upcoming or overdue payments.</p>
        : <ul className="home-payment-list">{upcoming.map((row) => <li key={`${row.area}-${row.id}`}>
          <button type="button" onClick={() => onPlan(row.area, row.id)}>
            <span><strong>{row.name}</strong><small>{formatDate(row.due_on)}{row.overdue ? " · Overdue" : row.status === "partially_paid" ? " · Partially paid" : " · Due"}</small></span>
            <strong>{formatMoney(row.outstanding, row.currency)}</strong>
          </button>
        </li>)}</ul>}
    </article>;
}
