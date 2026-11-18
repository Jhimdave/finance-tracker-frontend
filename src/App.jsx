import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, RefreshCw, X } from "lucide-react";
import {
  ApiError,
  createAccount,
  createSession,
  createTransaction,
  createTransfer,
  deleteAccount,
  deleteTransaction,
  getAccounts,
  getCurrentUser,
  getTransactions,
  restoreSession,
  signOut,
  updateAccount,
  updateTransaction,
} from "./api/client.js";
import AccountDialog from "./components/AccountDialog.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import ConfirmDialog from "./ui/ConfirmDialog.jsx";
import HomePage from "./pages/HomePage.jsx";
import HistoryPage from "./pages/HistoryPage.jsx";
import QuickAddActions from "./components/QuickAddActions.jsx";
import Sidebar from "./components/Sidebar.jsx";
import TopBar from "./components/TopBar.jsx";
import TransactionDialog from "./components/TransactionDialog.jsx";
import WalletPage from "./pages/WalletPage.jsx";
import { getRecentDateKeys, isTransfer, sortTransactions } from "./utils/finance.js";

export default function App() {
  const [session, setSession] = useState(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [restoreError, setRestoreError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [user, setUser] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [activePage, setActivePage] = useState("dashboard");
  const [search, setSearch] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [homeDate, setHomeDate] = useState("");
  const [hiddenBalances, setHiddenBalances] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [pendingDeletes, setPendingDeletes] = useState([]);
  const pendingDeleteTimers = useRef(new Map());
  const pendingDeleteIds = useRef(new Set());
  const pendingDeleteSnapshots = useRef(new Map());
  const sessionVersion = useRef(0);
  const deleteQueue = useRef(Promise.resolve());

  useEffect(() => {
  if (activePage === "wallet") {
    setHiddenBalances(new Set(accounts.map((account) => account.id)));
  }
}, [activePage, accounts]);

  useEffect(() => () => {
    sessionVersion.current += 1;
    pendingDeleteTimers.current.forEach((timer) => clearTimeout(timer));
    pendingDeleteTimers.current.clear();
    pendingDeleteIds.current.clear();
    pendingDeleteSnapshots.current.clear();
  }, []);

  useEffect(() => {
    if (!restoringSession) return undefined;
    let cancelled = false;

    restoreSession().then((payload) => {
      if (!cancelled) onAuthenticated(payload);
    }).catch((requestError) => {
      if (!cancelled && !(requestError instanceof ApiError && requestError.status === 401)) {
        setRestoreError(requestError.message || "Could not restore your session.");
      }
    }).finally(() => {
      if (!cancelled) setRestoringSession(false);
    });

    return () => { cancelled = true; };
  }, [restoringSession]);

  useEffect(() => {
    if (!session) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError("");

    Promise.all([
      getCurrentUser(session, controller.signal),
      getAccounts(session, controller.signal),
      getTransactions(session, controller.signal),
    ]).then(([profile, accountData, transactionData]) => {
      if (controller.signal.aborted || !session.active) return;
      if (!Array.isArray(accountData) || !Array.isArray(transactionData)) {
        throw new Error("The API returned data in an unexpected format.");
      }
      setUser(profile);
      setAccounts(accountData);
      setTransactions(sortTransactions(transactionData.filter((transaction) => !pendingDeleteIds.current.has(transaction.id))));
    }).catch((requestError) => {
      if (controller.signal.aborted || !session.active) return;
      setError(requestError.message || "Could not load your finance data.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });

    return () => controller.abort();
  }, [session, retryCount]);

  const transactionCounts = useMemo(() => [...transactions, ...pendingDeletes.map((item) => item.transaction)].reduce((counts, transaction) => {
    counts[transaction.account_id] = (counts[transaction.account_id] || 0) + 1;
    return counts;
  }, {}), [pendingDeletes, transactions]);

  const visibleTransactions = useMemo(() => {
    const query = search.trim().toLowerCase();
    const recentDates = selectedDate ? null : new Set(getRecentDateKeys(new Date(), 49));
    return transactions.filter((transaction) => {
      if (selectedDate ? transaction.date !== selectedDate : !recentDates.has(transaction.date)) return false;
      if (!query) return true;
      const account = accounts.find((item) => item.id === transaction.account_id);
      return [
        transaction.category,
        transaction.description,
        account?.account_name,
        transaction.date,
      ].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [accounts, search, selectedDate, transactions]);

  if (restoringSession || signingOut) {
    return <div className="loading-state" role="status"><span className="loading-spinner" />{signingOut ? "Signing out…" : "Restoring your session…"}</div>;
  }
  if (restoreError) {
    return (
      <div className="error-banner" role="alert">
        <AlertCircle size={18} />
        <span>{restoreError}</span>
        <button className="text-link" onClick={() => { setRestoreError(""); setRestoringSession(true); }} type="button"><RefreshCw size={14} /> Retry</button>
      </div>
    );
  }
  if (!session) return <AuthPage onAuthenticated={onAuthenticated} />;

  function onAuthenticated(payload) {
    setSession(createSession(payload, clearSession));
  }

  function clearSession() {
    sessionVersion.current += 1;
    setSession(null);
    setUser(null);
    setAccounts([]);
    setTransactions([]);
    setSearch("");
    setSelectedDate("");
    setHomeDate("");
    setHiddenBalances(new Set());
    pendingDeleteTimers.current.forEach((timer) => clearTimeout(timer));
    pendingDeleteTimers.current.clear();
    pendingDeleteIds.current.clear();
    pendingDeleteSnapshots.current.clear();
    deleteQueue.current = Promise.resolve();
    setPendingDeletes([]);
    setActivePage("dashboard");
    setDialog(null);
    setError("");
    setNotice("");
  }

  async function logout() {
    setSigningOut(true);
    try {
      await signOut(session);
      clearSession();
    } catch {
      setError("Could not sign out. Try signing out again.");
    } finally {
      setSigningOut(false);
    }
  }

  function openTransactionDialog(transaction = null, initialIsIncome = false, initialIsTransfer = false, initialDate) {
    const contextDate = activePage === "dashboard" ? homeDate : activePage === "transactions" ? selectedDate : "";
    setDialog({ type: "transaction", transaction, initialIsIncome, initialIsTransfer, initialDate: initialDate || contextDate || undefined });
  }

  function openAccountDialog(account = null, initialCurrency = "PHP") {
    setDialog({ type: "account", account, initialCurrency });
  }

  function notifySaved(message) {
    if (!session.active) return;
    setDialog(null);
    setNotice(message);
    setRetryCount((count) => count + 1);
  }

  async function saveTransaction(payload, transactionId) {
    if (transactionId) {
      await updateTransaction(session, transactionId, payload);
      notifySaved("Transaction updated.");
    } else {
      await createTransaction(session, payload);
      notifySaved("Transaction added.");
    }
  }

  async function saveTransfer(payload) {
    await createTransfer(session, payload);
    notifySaved("Transfer completed.");
  }

  function queueTransactionDelete(transaction) {
    if (!session.active || isTransfer(transaction) || pendingDeleteIds.current.has(transaction.id)) return;
    const requestVersion = sessionVersion.current;

    pendingDeleteIds.current.add(transaction.id);
    pendingDeleteSnapshots.current.set(transaction.id, transaction);
    setTransactions((current) => current.filter((item) => item.id !== transaction.id));
    setPendingDeletes((current) => [...current, { transaction, committing: false }]);

    const timer = setTimeout(() => {
      if (requestVersion !== sessionVersion.current) return;
      pendingDeleteTimers.current.delete(transaction.id);
      setPendingDeletes((current) => current.map((item) => (
        item.transaction.id === transaction.id ? { ...item, committing: true } : item
      )));
      deleteQueue.current = deleteQueue.current.catch(() => {}).then(async () => {
        if (requestVersion !== sessionVersion.current) return;
        try {
          await deleteTransaction(session, transaction.id);
          if (requestVersion !== sessionVersion.current) return;
          pendingDeleteIds.current.delete(transaction.id);
          pendingDeleteSnapshots.current.delete(transaction.id);
          setPendingDeletes((current) => current.filter((item) => item.transaction.id !== transaction.id));
          setNotice("Transaction deleted.");
          setRetryCount((count) => count + 1);
        } catch (deleteError) {
          if (requestVersion !== sessionVersion.current) return;
          pendingDeleteIds.current.delete(transaction.id);
          pendingDeleteSnapshots.current.delete(transaction.id);
          setPendingDeletes((current) => current.filter((item) => item.transaction.id !== transaction.id));
          setTransactions((current) => sortTransactions(current.some((item) => item.id === transaction.id) ? current : [...current, transaction]));
          setError(deleteError.message || "Could not delete this transaction.");
        }
      });
    }, 5000);
    pendingDeleteTimers.current.set(transaction.id, timer);
  }

  function undoTransactionDelete(transactionId) {
    const timer = pendingDeleteTimers.current.get(transactionId);
    if (!timer) return;

    clearTimeout(timer);
    pendingDeleteTimers.current.delete(transactionId);
    pendingDeleteIds.current.delete(transactionId);
    const transaction = pendingDeleteSnapshots.current.get(transactionId);
    pendingDeleteSnapshots.current.delete(transactionId);
    if (!transaction) return;
    setPendingDeletes((current) => current.filter((item) => item.transaction.id !== transactionId));
    setTransactions((current) => sortTransactions(current.some((item) => item.id === transactionId) ? current : [...current, transaction]));
  }

  async function saveAccount(payload, accountId) {
    if (accountId) {
      await updateAccount(session, accountId, payload);
      notifySaved("Account updated.");
    } else {
      await createAccount(session, payload);
      notifySaved("Account created.");
    }
  }

  async function removeAccount(account) {
    if (transactionCounts[account.id] > 0) throw new Error("Remove the account's transactions before deleting it.");
    const requestVersion = sessionVersion.current;
    await deleteAccount(session, account.id);
    if (requestVersion !== sessionVersion.current) return;
    setAccounts((current) => current.filter((item) => item.id !== account.id));
    notifySaved("Account deleted.");
  }

  function selectHistoryDate(date) {
    setSelectedDate(date);
    setSearch("");
  }

  function handleDialogSaveAccount(payload) {
    return saveAccount(payload, dialog.account?.id);
  }

  function toggleBalance(accountId) {
    setHiddenBalances((current) => {
      const next = new Set(current);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  }

  function navigate(page, date = "") {
    if (page === "transactions") {
      setSelectedDate(date);
      setSearch("");
    }
    setActivePage(page);
  }

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={navigate} />
      <div className="main-column">
        <TopBar
          activePage={activePage}
          onLogout={logout}
          onSearch={setSearch}
          search={search}
          user={user}
        />
        {error && (
          <div className="error-banner" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
            <button className="text-link" disabled={loading} onClick={() => setRetryCount((count) => count + 1)} type="button"><RefreshCw size={14} /> Retry</button>
          </div>
        )}
        {notice && (
          <div className="success-banner" role="status">
            <span>{notice}</span>
            <button aria-label="Dismiss notification" className="icon-button" onClick={() => setNotice("")} type="button"><X size={15} /></button>
          </div>
        )}
        {loading && !accounts.length && !transactions.length ? (
          <div className="loading-state" role="status"><span className="loading-spinner" /> Loading your finances...</div>
        ) : activePage === "dashboard" ? (
          <HomePage
            accounts={accounts}
            onCreateAccount={() => openAccountDialog()}
            onDeleteAccount={(account) => setDialog({ type: "delete-account", account })}
            onEditAccount={(account) => openAccountDialog(account)}
            onNavigate={navigate}
            transactionCounts={transactionCounts}
            transactions={transactions}
            selectedDate={homeDate}
            onSelectDate={setHomeDate}
            onAddTransaction={(isIncome, date) => openTransactionDialog(null, isIncome, false, date)}
          />
        ) : activePage === "transactions" ? (
          <HistoryPage
            accounts={accounts}
            allTransactions={transactions}
            onClearDate={() => setSelectedDate("")}
            onDeleteTransaction={queueTransactionDelete}
            onEditTransaction={openTransactionDialog}
            onSelectDate={selectHistoryDate}
            selectedDate={selectedDate}
            transactions={visibleTransactions}
          />
        ) : (
          <WalletPage
            accounts={accounts}
            transactions={transactions}
            transactionCounts={transactionCounts}
            hiddenBalances={hiddenBalances}
            onToggleBalance={toggleBalance}
            onCreateAccount={() => openAccountDialog()}
            onEditAccount={(account) => openAccountDialog(account)}
            onDeleteAccount={(account) => setDialog({ type: "delete-account", account })}
            onEditTransaction={openTransactionDialog}
            onDeleteTransaction={queueTransactionDelete}
          />
        )}
      </div>

      {dialog?.type === "transaction" && (
        <TransactionDialog
          accounts={accounts}
          initialIsIncome={dialog.initialIsIncome}
          initialIsTransfer={dialog.initialIsTransfer}
          initialDate={dialog.initialDate}
          onClose={() => setDialog(null)}
          onCreateAccount={() => openAccountDialog()}
          onSave={(payload) => saveTransaction(payload, dialog.transaction?.id)}
          onTransfer={saveTransfer}
          transaction={dialog.transaction}
        />
      )}
      {dialog?.type === "account" && (
        <AccountDialog
          account={dialog.account}
          hasTransactions={Boolean(transactionCounts[dialog.account?.id])}
          initialCurrency={dialog.initialCurrency}
          onClose={() => setDialog(null)}
          onSave={handleDialogSaveAccount}
        />
      )}
      {dialog?.type === "delete-account" && (
        <ConfirmDialog
          confirmLabel="Delete account"
          description={`Delete “${dialog.account.account_name}”? Accounts with transaction history cannot be deleted.`}
          onClose={() => setDialog(null)}
          onConfirm={() => removeAccount(dialog.account)}
          title="Delete account"
        />
      )}
      <QuickAddActions
        onAddAccount={() => openAccountDialog()}
        onAddExpense={() => openTransactionDialog(null, false)}
        onAddIncome={() => openTransactionDialog(null, true)}
        onAddTransfer={() => openTransactionDialog(null, false, true)}
      />
      {pendingDeletes.length > 0 && (
        <div aria-live="polite" className="undo-stack">
          {pendingDeletes.map(({ transaction, committing }) => (
            <div className="undo-banner" key={transaction.id} role="status">
              <span>{committing ? "Deleting transaction…" : "Transaction removed"}</span>
              <button disabled={committing} onClick={() => undoTransactionDelete(transaction.id)} type="button">Undo</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
