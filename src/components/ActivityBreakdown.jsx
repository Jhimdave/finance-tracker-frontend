import { useState } from "react";
import { ReceiptText } from "lucide-react";
import { formatMoney, groupActivityByCategory } from "../utils/finance.js";
import { getCategoryIcon } from "../utils/categoryIcons.js";

const labels = {
  expense: "Expense", income: "Income", borrowed: "Borrowed funds", "debt-payment": "Debt payment",
  "transfer-in": "Transfer in", "transfer-out": "Transfer out",
};
const filters = [
  ["all", "All"], ["expense", "Expenses"], ["income", "Income"], ["borrowed", "Borrowed"],
  ["debt-payment", "Debt payments"], ["transfer", "Transfers"],
];

export default function ActivityBreakdown({ transactions, accounts }) {
  const [filter, setFilter] = useState("all");
  const groups = groupActivityByCategory(transactions, accounts).filter((group) => filter === "all" || (filter === "transfer" ? group.type.startsWith("transfer") : group.type === filter));
  const maxByCurrency = new Map();
  groups.forEach((group) => maxByCurrency.set(group.currency, Math.max(maxByCurrency.get(group.currency) || 0, group.amount)));

  return (
    <>
      <div aria-label="Breakdown transaction type" className="breakdown-filters" role="group">
        {filters.map(([key, label]) => <button aria-pressed={filter === key} key={key} onClick={() => setFilter(key)} type="button">{label}</button>)}
      </div>
      {groups.length ? (
        <div className="activity-breakdown-list">
          {groups.map((group) => {
            const Icon = getCategoryIcon(group.category);
            return (
              <div className={`activity-breakdown-item activity-${group.type}`} key={group.key}>
                <span aria-hidden="true" className="activity-breakdown-icon"><Icon size={17} /></span>
                <div className="activity-breakdown-details">
                  <div className="activity-breakdown-top"><strong>{group.category}</strong><strong>{formatMoney(group.amount, group.currency)}</strong></div>
                  <div className="activity-breakdown-meta"><span>{labels[group.type]} · {group.count} {group.count === 1 ? "entry" : "entries"}</span><span>{group.currency}</span></div>
                  <div aria-hidden="true" className="activity-breakdown-meter"><span style={{ width: `${Math.max(group.amount / maxByCurrency.get(group.currency) * 100, 2)}%` }} /></div>
                </div>
              </div>
            );
          })}
        </div>
      ) : <div className="empty-state compact-empty"><ReceiptText size={22} /><strong>No {filter === "all" ? "activity" : filter === "expense" ? "expenses" : filter === "borrowed" ? "borrowed funds" : filter} in this period</strong></div>}
      <p className="breakdown-note">Transfers, borrowed funds and debt payments are shown separately from ordinary spending.</p>
    </>
  );
}
