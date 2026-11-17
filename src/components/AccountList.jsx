import { Eye, EyeOff, Landmark, Pencil, Trash2 } from "lucide-react";
import { formatMoney } from "../utils/finance.js";

export default function AccountList({ accounts, transactionCounts, onEdit, onDelete, onCreate, hiddenBalances = new Set(), onToggleBalance, cards = false, listRef }) {
  if (!accounts.length) {
    return <div className="empty-state compact-empty"><span className="empty-icon"><Landmark size={20} /></span><strong>No accounts yet</strong><span>Create an account to start tracking balances.</span>{onCreate && <button className="text-link" onClick={onCreate} type="button">Create account</button>}</div>;
  }

  return (
    <div aria-label={cards ? "Wallet accounts, scroll horizontally" : undefined} className={`account-list${cards ? " account-card-track" : ""}`} ref={listRef} role={cards ? "region" : undefined} style={cards ? { "--account-columns": Math.min(accounts.length, 3) } : undefined} tabIndex={cards ? 0 : undefined}>
      {accounts.map((account, index) => (
        <article className={`account-row${cards ? ` account-card account-tone-${index % 4}` : ""}`} key={account.id}>
          {cards && onToggleBalance && <button
            aria-label={`${hiddenBalances.has(account.id) ? "Show" : "Hide"} balance for ${account.account_name}`}
            aria-pressed={hiddenBalances.has(account.id)}
            className="card-balance-toggle"
            onClick={() => onToggleBalance(account.id)}
            type="button"
          >
            <span aria-hidden="true" className="account-card-watermark">{hiddenBalances.has(account.id) ? <EyeOff size={184} strokeWidth={1} /> : <Eye size={184} strokeWidth={1} />}</span>
          </button>}
          <span className={`account-icon account-tone-${index % 4}`}><Landmark size={17} /></span>
          <span className="account-details"><strong>{account.account_name}</strong><span>{account.currency || "PHP"} account</span></span>
          <span className="account-balance-group">
            <strong aria-label={hiddenBalances.has(account.id) ? "Balance hidden" : undefined} className="account-balance">{hiddenBalances.has(account.id) ? "••••••" : formatMoney(account.balance, account.currency)}</strong>
            {!cards && onToggleBalance && <button aria-label={`${hiddenBalances.has(account.id) ? "Show" : "Hide"} balance for ${account.account_name}`} aria-pressed={hiddenBalances.has(account.id)} className="icon-button balance-visibility" onClick={() => onToggleBalance(account.id)} type="button">{hiddenBalances.has(account.id) ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
          </span>
          <span className="account-actions">
            {onEdit && <button aria-label={`Edit ${account.account_name}`} className="icon-button row-action" onClick={() => onEdit(account)} title="Edit account" type="button"><Pencil size={14} /></button>}
            {onDelete && <button aria-label={`Delete ${account.account_name}`} className="icon-button row-action delete-action" disabled={transactionCounts?.[account.id] > 0} onClick={() => onDelete(account)} title={transactionCounts?.[account.id] > 0 ? "Remove account transactions before deleting this account" : "Delete account"} type="button"><Trash2 size={14} /></button>}
          </span>
        </article>
      ))}
    </div>
  );
}
