import { useEffect, useState } from "react";
import { financeRequest, getFinanceCollection } from "../api/client.js";
import { cents, decimal } from "../utils/ledgerCache.js";
import { formatMoney, formatDate, getManilaDateKey, toDateKey } from "../utils/finance.js";

export default function DashboardPlan({ session, spendingVersion, onPlan, onWarnings }) {
  const [budgets, setBudgets] = useState(null);
  const [payments, setPayments] = useState(null);
  const [issues, setIssues] = useState({});
  const [retry, setRetry] = useState(0);
  const now = new Date();
  const [year, month, dayOfMonth] = getManilaDateKey(now).split("-").map(Number);
  const todayDate = new Date(Date.UTC(year, month - 1, dayOfMonth));
  const day = (todayDate.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(year, month - 1, dayOfMonth - day));
  const week = toDateKey(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate());
  const today = getManilaDateKey(now);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function loadBudgets() {
      const rows = await getFinanceCollection(session, "/budgets", signal);
      return Promise.all(rows.filter((row) => row.period === "weekly" && row.starts_on === week && !row.category)
        .map(({ id }) => financeRequest(session, `/budgets/${id}/summary`, { signal })));
    }
    function load(key, request, update) {
      request.then((result) => {
        if (!signal.aborted && session.active) {
          update(result);
          setIssues((current) => ({ ...current, [key]: false }));
        }
      }).catch(() => {
        if (!signal.aborted && session.active) setIssues((current) => ({ ...current, [key]: true }));
      });
    }
    load("budget", loadBudgets(), (rows) => {
      setBudgets(rows);
      onWarnings(rows.filter((row) => cents(row.spent) * 100n >= cents(row.spending_limit) * 80n)
        .map((row) => ({ id: row.id, currency: row.currency, over: cents(row.overspent) > 0n })));
    });
    load("upcoming", financeRequest(session, `/dashboard/upcoming-payments?as_of=${today}`, { signal }), setPayments);
    return () => controller.abort();
  }, [session, week, today, spendingVersion, retry, onWarnings]);

  const upcoming = payments ? [
    ...payments.scheduled.map((row) => ({ ...row, area: "schedule", outstanding: decimal(cents(row.amount) - cents(row.paid_amount)) })),
    ...payments.debts.map((row) => ({ ...row, area: "debts", name: row.creditor_name, outstanding: row.minimum_payment })),
  ].sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.due_on.localeCompare(b.due_on)).slice(0, 4) : [];

  return <section className="home-plan-grid" aria-label="Budget and payments">
    <article id="home-weekly-budget" className="panel home-plan-panel">
      <div className="home-panel-title"><h2>Weekly budget</h2></div>
      {issues.budget ? <p>Budget data unavailable. <button className="text-link" type="button" onClick={() => setRetry((n) => n + 1)}>Retry</button></p>
        : budgets === null ? <p role="status">Loading weekly budget?</p>
        : !budgets.length ? <p>No overall weekly budget.</p>
        : budgets.map((row) => {
          const limit = cents(row.spending_limit);
          const spent = cents(row.spent);
          const percent = limit > 0n ? spent * 100n / limit : 0n;
          return <div key={row.id} className="home-budget">
            <div><strong>{formatMoney(cents(row.overspent) ? row.overspent : row.remaining, row.currency)}</strong>
              <span>{cents(row.overspent) ? "Over budget" : "Remaining"}</span></div>
            <progress aria-label={`Weekly ${row.currency} budget spent`} max={100} value={Number(percent > 100n ? 100n : percent)} />
            <small>{formatMoney(row.spent, row.currency)} of {formatMoney(row.spending_limit, row.currency)} ? {String(percent)}% ? {7 - day} days left</small>
          </div>;
        })}
    </article>
    <article className="panel home-plan-panel">
      <div className="home-panel-title"><h2>Upcoming payments</h2><button className="text-link" type="button" onClick={() => onPlan("schedule")}>Schedule</button></div>
      {issues.upcoming ? <p>Payment data unavailable. <button className="text-link" type="button" onClick={() => setRetry((n) => n + 1)}>Retry</button></p>
        : payments === null ? <p role="status">Loading payments?</p>
        : !upcoming.length ? <p>No upcoming or overdue payments.</p>
        : <ul className="home-payment-list">{upcoming.map((row) => <li key={`${row.area}-${row.id}`}>
          <button type="button" onClick={() => onPlan(row.area, row.id)}>
            <span><strong>{row.name}</strong><small>{formatDate(row.due_on)}{row.overdue ? " ? Overdue" : row.status === "partially_paid" ? " ? Partially paid" : " ? Due"}</small></span>
            <strong>{formatMoney(row.outstanding, row.currency)}</strong>
          </button>
        </li>)}</ul>}
    </article>
  </section>;
}
