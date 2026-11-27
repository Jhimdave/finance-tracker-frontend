import { useRef } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import AccountList from "../components/AccountList.jsx";
import TransactionList from "../components/TransactionList.jsx";
import { isBorrowedFunds, isOrdinaryIncome } from "../utils/finance.js";

export default function WalletPage({ accounts, transactions, transactionCounts, hiddenBalances, onToggleBalance, onCreateAccount, onEditAccount, onDeleteAccount, onEditTransaction, onDeleteTransaction }) {
  const income = transactions.filter(isOrdinaryIncome);
  const borrowedFunds = transactions.filter(isBorrowedFunds);
  const accountTrack = useRef(null);
  function scrollAccounts(direction) {
    const track = accountTrack.current;
    if (track) track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return (
    <main className="page-content wallet-content">
      <section className="panel wallet-accounts-panel">
        <div className="panel-heading">
          <div><h2>Your accounts</h2><p>Swipe to explore. Tap a balance or its card to hide or show it.</p></div>
          <div className="wallet-heading-actions">
            {accounts.length > 1 && <div className="wallet-scroll-controls"><button aria-label="Previous accounts" className="icon-button" onClick={() => scrollAccounts(-1)} type="button"><ChevronLeft size={18} /></button><button aria-label="Next accounts" className="icon-button" onClick={() => scrollAccounts(1)} type="button"><ChevronRight size={18} /></button></div>}
            <button className="text-link" onClick={onCreateAccount} type="button"><Plus size={15} /> Add account</button>
          </div>
        </div>
        <AccountList accounts={accounts} transactionCounts={transactionCounts} hiddenBalances={hiddenBalances} onToggleBalance={onToggleBalance} onCreate={onCreateAccount} onEdit={onEditAccount} onDelete={onDeleteAccount} cards listRef={accountTrack} />
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Recent income</h2><p>Your latest income across all accounts</p></div></div>
        <TransactionList accounts={accounts} transactions={income} limit={10} groupByDay onEdit={onEditTransaction} onDelete={onDeleteTransaction} emptyMessage="No income recorded yet" />
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Recent borrowed funds</h2><p>Amount edits change account balance, not debt principal</p></div></div>
        <TransactionList accounts={accounts} transactions={borrowedFunds} limit={10} groupByDay onEdit={onEditTransaction} onDelete={onDeleteTransaction} emptyMessage="No borrowed funds recorded yet" />
      </section>
    </main>
  );
}
