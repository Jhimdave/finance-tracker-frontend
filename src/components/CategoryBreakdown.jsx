import { ArrowUpRight, Tags } from "lucide-react";
import { formatMoney } from "../utils/finance.js";
import { getCategoryIcon } from "../utils/categoryIcons.js";

export default function CategoryBreakdown({ groups, onViewAll }) {
  const currencies = [...new Set(groups.map((group) => group.currency))];

  if (!groups.length) {
    return <div className="empty-state compact-empty"><span className="empty-icon"><Tags size={20} /></span><strong>No spending categories yet</strong><span>Expense categories show up when transactions are available.</span></div>;
  }

  return (
    <div className="category-list">
      {currencies.map((currency) => {
        const currencyGroups = groups.filter((group) => group.currency === currency).slice(0, 4);
        const maxAmount = Math.max(...currencyGroups.map((group) => group.amount), 1);
        return (
          <div className="category-currency-group" key={currency}>
            {currencies.length > 1 && <span className="currency-heading">{currency}</span>}
            {currencyGroups.map((group) => {
              const CategoryIcon = getCategoryIcon(group.category);
              return (
                <div className="category-item" key={`${currency}-${group.category}`}>
                  <div className="category-item-top">
                    <span className="category-name"><span className="category-icon"><CategoryIcon size={13} /></span>{group.category}</span>
                    <strong>{formatMoney(group.amount, currency)}</strong>
                  </div>
                  <div className="category-meter"><span style={{ width: `${Math.max((group.amount / maxAmount) * 100, 4)}%` }} /></div>
                  <span className="category-count">{group.count} {group.count === 1 ? "transaction" : "transactions"}</span>
                </div>
              );
            })}
          </div>
        );
      })}
      {onViewAll && <button className="text-link" onClick={onViewAll} type="button">View all categories <ArrowUpRight size={15} /></button>}
    </div>
  );
}
