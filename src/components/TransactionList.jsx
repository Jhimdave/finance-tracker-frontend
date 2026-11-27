import { useRef } from "react";
import { Pencil, ReceiptText, Trash2 } from "lucide-react";
import { formatDate, formatDateTime, formatMoney, formatTime, getManilaDateKey, getTransactionDayLabel, isBorrowedFunds, isDebtPayment, isLentFunds, isTransfer } from "../utils/finance.js";
import { getCategoryIcon } from "../utils/categoryIcons.js";

function TransactionRows({ transactions, accounts, limit, onEdit, onDelete }) {
  const accountNames = new Map(accounts.map((account) => [account.id, account.account_name]));
  const shown = limit ? transactions.slice(0, limit) : transactions;
  const showActions = Boolean(onEdit || onDelete);

  return (
    <div className="transaction-table-wrap">
      <table className="transaction-table">
        <thead><tr><th>TRANSACTION</th><th>ACCOUNT</th><th>DATE</th><th className="amount-heading">AMOUNT</th>{showActions && <th><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody>
          {shown.map((transaction) => {
            const transfer = isTransfer(transaction);
            const borrowed = isBorrowedFunds(transaction);
            const debtPayment = isDebtPayment(transaction);
            const lent = isLentFunds(transaction);
            const income = Boolean(transaction.is_income) && !transfer;
            const managed = Boolean(transaction.managed);
            const editable = !transfer && !managed && !debtPayment;
            const deletable = !transfer && !managed && !lent && !debtPayment;
            const account = accounts.find((item) => item.id === transaction.account_id);
            const title = transaction.description?.trim() || transaction.category || "Transaction";
            const CategoryIcon = getCategoryIcon(transaction.category);
            return (
              <tr key={transaction.id}>
                <td>
                  <div className="transaction-title-cell">
                    <span className={`transaction-type-icon ${transfer ? "transfer" : borrowed ? "borrowed" : lent ? "lent" : income ? "income" : "expense"}`}><CategoryIcon size={16} /></span>
                    <span className="transaction-title-text"><strong>{title}</strong><span>{transaction.category || "Uncategorized"}</span></span>
                  </div>
                </td>
                <td className="muted-cell">{accountNames.get(transaction.account_id) || "Account"}</td>
                <td className="muted-cell"><time dateTime={transaction.date}>{formatDateTime(transaction.date)}</time></td>
                <td className={`transaction-amount ${transfer ? "transfer" : borrowed ? "borrowed" : income ? "positive" : ""}`}>{transfer ? formatMoney(transaction.amount, account?.currency) : `${income ? "+" : "−"}${formatMoney(transaction.amount, account?.currency)}`}</td>
                {showActions && <td className="row-actions">
                  {editable && onEdit && <button aria-label={`Edit ${title}`} className="icon-button row-action" onClick={() => onEdit(transaction)} title="Edit transaction" type="button"><Pencil size={15} /></button>}
                  {deletable && onDelete && <button aria-label={`Delete ${title}`} className="icon-button row-action delete-action" onClick={() => onDelete(transaction)} title="Delete transaction" type="button"><Trash2 size={15} /></button>}
                </td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {!shown.length && <div className="empty-state"><span className="empty-icon"><ReceiptText size={22} /></span><strong>No transactions found</strong><span>When transactions are available, they’ll appear here.</span></div>}
    </div>
  );
}

function HistoryTransaction({ transaction, account, onEdit, onDelete }) {
  const touchStart = useRef(null);
  const transfer = isTransfer(transaction);
  const borrowed = isBorrowedFunds(transaction);
  const debtPayment = isDebtPayment(transaction);
  const lent = isLentFunds(transaction);
  const income = Boolean(transaction.is_income) && !transfer;
  const managed = Boolean(transaction.managed);
  const editable = !transfer && !managed && !debtPayment;
  const deletable = !transfer && !managed && !lent && !debtPayment;
  const title = transaction.description?.trim() || transaction.category || "Transaction";
  const CategoryIcon = getCategoryIcon(transaction.category);

  function handleTouchStart(event) {
    const touch = event.touches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(event) {
    if (!touchStart.current) return;
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - touchStart.current.x;
    const deltaY = touch.clientY - touchStart.current.y;
    touchStart.current = null;
    if (!transfer && !lent && !debtPayment && !transaction.managed && onDelete && deltaX < -70 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25) onDelete(transaction);
  }

  return (
    <article className="history-transaction-row" onTouchCancel={() => { touchStart.current = null; }} onTouchEnd={handleTouchEnd} onTouchStart={handleTouchStart}>
      <span className={`transaction-type-icon ${transfer ? "transfer" : borrowed ? "borrowed" : lent ? "lent" : income ? "income" : "expense"}`}><CategoryIcon size={16} /></span>
      <div className="history-transaction-main">
        <strong>{title}</strong>
        <span>{transfer ? "Transfer" : borrowed ? "Borrowed funds" : lent ? "Money lent" : income ? "Income" : "Expense"} · {transaction.category || "Uncategorized"} · {account?.account_name || "Account"} · {formatTime(transaction.date)}</span>
      </div>
      <div className="history-transaction-end">
        <strong className={`transaction-amount ${transfer ? "transfer" : borrowed ? "borrowed" : income ? "positive" : ""}`}>{transfer ? formatMoney(transaction.amount, account?.currency) : `${income ? "+" : "−"}${formatMoney(transaction.amount, account?.currency)}`}</strong>
        {(onEdit || onDelete) && <div className="history-row-actions">
          {editable && onEdit && <button aria-label={`Edit ${title}`} className="icon-button row-action" onClick={() => onEdit(transaction)} title="Edit transaction" type="button"><Pencil size={15} /></button>}
          {deletable && onDelete && <button aria-label={`Delete ${title}`} className="icon-button row-action delete-action" onClick={() => onDelete(transaction)} title="Delete transaction" type="button"><Trash2 size={15} /></button>}
        </div>}
      </div>
    </article>
  );
}

function GroupedHistory({ transactions, accounts, onEdit, onDelete, emptyMessage }) {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const groups = new Map();
  for (const transaction of transactions) {
    const dateKey = getManilaDateKey(transaction.date);
    const group = groups.get(dateKey) || [];
    group.push(transaction);
    groups.set(dateKey, group);
  }

  return (
    <div className="history-transaction-groups">
      {[...groups.entries()].map(([date, records]) => (
        <section className="history-day-group" key={date}>
          <h3 className="history-day-heading"><span>{getTransactionDayLabel(date)}</span><time dateTime={date}>{formatDate(date)}</time></h3>
          <div className="history-day-transactions">
            {records.map((transaction) => (
              <HistoryTransaction
                account={accountById.get(transaction.account_id)}
                key={transaction.id}
                onDelete={onDelete}
                onEdit={onEdit}
                transaction={transaction}
              />
            ))}
          </div>
        </section>
      ))}
      {!transactions.length && <div className="empty-state"><span className="empty-icon"><ReceiptText size={22} /></span><strong>{emptyMessage || "No transactions found"}</strong><span>When transactions are available, they’ll appear here.</span></div>}
    </div>
  );
}

export default function TransactionList({ transactions, accounts, limit, onEdit, onDelete, groupByDay = false, emptyMessage }) {
  if (groupByDay) return <GroupedHistory accounts={accounts} emptyMessage={emptyMessage} onDelete={onDelete} onEdit={onEdit} transactions={limit ? transactions.slice(0, limit) : transactions} />;
  return <TransactionRows accounts={accounts} limit={limit} onDelete={onDelete} onEdit={onEdit} transactions={transactions} />;
}
