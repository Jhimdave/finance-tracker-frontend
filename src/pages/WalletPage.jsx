import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Plus, SlidersHorizontal } from "lucide-react";
import DialogShell from "../ui/DialogShell.jsx";
import AccountList from "../components/AccountList.jsx";
import TransactionList from "../components/TransactionList.jsx";
import { isBorrowedFunds, isOrdinaryIncome } from "../utils/finance.js";

const cardKey = (id) => `ledgerly.wallet.card.${id}`;
const temporaryLayout = new Map();

function readCard({ id }) {
  let position = temporaryLayout.get(id);
  try {
    position ??= Number(localStorage.getItem(cardKey(id)));
  } catch {
    // Browser storage may be disabled.
  }
  // A negative position keeps a hidden card's place for when it returns.
  return { id, hidden: position < 0, rank: Math.abs(position) || Infinity };
}

export default function WalletPage({ incomeAccount, onSaveIncome, accounts, transactions, transactionCounts, hiddenBalances, onToggleBalance, onCreateAccount, onEditAccount, onDeleteAccount, onEditTransaction, onDeleteTransaction }) {
  const income = transactions.filter(isOrdinaryIncome);
  const borrowedFunds = transactions.filter(isBorrowedFunds);
  const [preferenceMessage, setPreferenceMessage] = useState("");
  const accountTrack = useRef(null);
  const [layout, setLayout] = useState(() => accounts.map(readCard));
  const [draft, setDraft] = useState(null);
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const preferences = new Map(layout.map((card) => [card.id, card]));
  const cards = accounts.map(({ id }) => preferences.get(id) ?? readCard({ id }))
    .sort((a, b) => a.rank - b.rank);
  const visible = cards.filter((card) => !card.hidden).map(({ id }) => byId.get(id));

  function moveCard(index, offset) {
    const next = [...draft];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    setDraft(next);
  }

  function saveLayout() {
    setLayout(draft.map(({ id, hidden }, index) => {
      const rank = index + 1;
      const position = hidden ? -rank : rank;
      try {
        localStorage.setItem(cardKey(id), String(position));
        temporaryLayout.delete(id);
      } catch {
        temporaryLayout.set(id, position);
      }
      return { id, hidden, rank };
    }));
    setDraft(null);
    if (accountTrack.current) accountTrack.current.scrollLeft = 0;
  }
  function scrollAccounts(direction) {
    const track = accountTrack.current;
    if (track) track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return (
    <main className="page-content wallet-content">
      <section className="panel wallet-accounts-panel">
        <div className="panel-heading">
          <div><h2>Your accounts</h2><p>Tap a card to hide or show its balance.</p></div>
          <div className="wallet-heading-actions">
            {visible.length > 1 && <div className="wallet-scroll-controls"><button aria-label="Previous accounts" className="icon-button" onClick={() => scrollAccounts(-1)} type="button"><ChevronLeft size={18} /></button><button aria-label="Next accounts" className="icon-button" onClick={() => scrollAccounts(1)} type="button"><ChevronRight size={18} /></button></div>}
            {accounts.length > 0 && <button className="text-link" onClick={() => setDraft(cards)} type="button"><SlidersHorizontal size={15} /> Manage cards</button>}
            <button className="text-link" onClick={onCreateAccount} type="button"><Plus size={15} /> Add account</button>
          </div>
        </div>
        {accounts.length > 0 && !visible.length ? (
          <div className="empty-state compact-empty"><strong>All cards are hidden</strong><span>Use Manage cards to show them again.</span></div>
        ) : (
          <AccountList accounts={visible} transactionCounts={transactionCounts} hiddenBalances={hiddenBalances} onToggleBalance={onToggleBalance} onCreate={onCreateAccount} onEdit={onEditAccount} onDelete={onDeleteAccount} cards listRef={accountTrack} />
        )}
        {accounts.length > 0 && <div className="income-preference">
          <label htmlFor="income-account">Monthly income account
            <small aria-live="polite">{preferenceMessage || "Used on the Dashboard in this browser."}</small>
          </label>
          <select id="income-account" value={incomeAccount?.id ?? ""} onChange={event =>
            setPreferenceMessage(onSaveIncome(event.target.value) ? "Saved in this browser." : "Could not save. Check browser storage.")}>
            {accounts.map(account => <option key={account.id} value={account.id}>{account.account_name} · {account.currency}</option>)}
          </select>
        </div>}
        {draft && (
          <DialogShell title="Manage cards" description="Move cards up to show them first. Hiding a card only changes this browser’s Wallet view." onClose={() => setDraft(null)}>
            <div className="dialog-form">
              <ol className="wallet-card-settings">
                {draft.map(({ id, hidden }, index) => {
                  const account = byId.get(id);
                  if (!account) return null;
                  const name = account.account_name;
                  return (
                    <li key={id}>
                      <span className="account-details"><strong>{name}</strong><span>{account.currency} · {hidden ? "Hidden" : "Visible"}</span></span>
                      <button type="button" className="icon-button" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => moveCard(index, -1)}><ArrowUp size={17} /></button>
                      <button type="button" className="icon-button" aria-label={`Move ${name} down`} disabled={index === draft.length - 1} onClick={() => moveCard(index, 1)}><ArrowDown size={17} /></button>
                      <button type="button" className="text-link" aria-label={`${hidden ? "Show" : "Hide"} ${name} card`}
                        onClick={() => setDraft(draft.map((card) => card.id === id ? { ...card, hidden: !hidden } : card))}>
                        {hidden ? "Show" : "Hide"}
                      </button>
                    </li>
                  );
                })}
              </ol>
              <div className="dialog-actions"><button type="button" className="button button-primary" onClick={saveLayout}>Save layout</button></div>
            </div>
          </DialogShell>
        )}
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
