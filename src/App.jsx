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
  getTransfers,
  restoreSession,
  signOut,
  updateAccount,
  updateTransaction,
  updateTransfer,
} from "./api/client.js";
import AccountDialog from "./components/AccountDialog.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import ConfirmDialog from "./ui/ConfirmDialog.jsx";
import FinancePage from "./pages/FinancePage.jsx";
import { applyLedgerChange, upsert } from "./utils/ledgerCache.js";
import DashboardPlan from "./components/DashboardPlan.jsx";
import NotificationBell from "./components/NotificationBell.jsx";
import HomePage from "./pages/HomePage.jsx";
import HistoryPage from "./pages/HistoryPage.jsx";
import QuickAddActions from "./components/QuickAddActions.jsx";
import Sidebar from "./components/Sidebar.jsx";
import TopBar from "./components/TopBar.jsx";
import TransactionDialog from "./components/TransactionDialog.jsx";
import WalletPage from "./pages/WalletPage.jsx";
import { getManilaDateKey, getRecentDateKeys, isBorrowedFunds, isDebtPayment, isLentFunds, isTransfer, sortTransactions } from "./utils/finance.js";

export default function App() {
  const [session, setSession] = useState(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [slowRestore, setSlowRestore] = useState(false);
  const [restoreError, setRestoreError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [user, setUser] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [activePage, setActivePage] = useState("dashboard");
  const [activityRequested, setActivityRequested] = useState(false);
  const [planActivity, setPlanActivity] = useState(null);
  const [planTarget, setPlanTarget] = useState(null);
  const [planVersion, setPlanVersion] = useState(0);
  const [spendingVersion, setSpendingVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [incomeAccountId, setIncomeAccountId] = useState("");
  const [homeDate, setHomeDate] = useState("");
  const [hiddenBalances, setHiddenBalances] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [pendingDeletes, setPendingDeletes] = useState([]);
  const pendingDeleteTimers = useRef(new Map());
  const pendingDeleteIds = useRef(new Set());
  const pendingDeleteSnapshots = useRef(new Map());
  const sessionVersion = useRef(0);
  const mutationQueue = useRef(Promise.resolve());
  const cachedTransactionIds = useRef(new Set());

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
    setSlowRestore(false);
    const slowTimer = setTimeout(() => setSlowRestore(true), 8000);

    restoreSession().then((payload) => {
      if (!cancelled) onAuthenticated(payload);
    }).catch((requestError) => {
      if (!cancelled && !(requestError instanceof ApiError && requestError.status === 401)) {
        setRestoreError(requestError.message || "Could not restore your session.");
      }
    }).finally(() => {
      if (!cancelled) setRestoringSession(false);
    });

    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
    };
  }, [restoringSession]);

  useEffect(() => {
    if (!session) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setLoadFailed(false);
    setError("");

    Promise.all([
      getCurrentUser(session, controller.signal),
      getAccounts(session, controller.signal),
      getTransactions(session, controller.signal),
      getTransfers(session, controller.signal),
    ]).then(([profile, accountData, transactionData, transferData]) => {
      if (controller.signal.aborted || !session.active) return;
      if (!Array.isArray(accountData) || !Array.isArray(transactionData) || !Array.isArray(transferData)) {
        throw new Error("The API returned data in an unexpected format.");
      }
      setUser(profile);
      try {
        setIncomeAccountId(localStorage.getItem("ledgerly.monthlyIncome." + profile.id) || "");
      } catch {
        setIncomeAccountId("");
      }
      setAccounts(accountData);
      setTransfers(transferData);
      cachedTransactionIds.current = new Set(transactionData.map(({ id }) => id));
      setTransactions(sortTransactions(transactionData.filter((transaction) => !pendingDeleteIds.current.has(transaction.id))));
    }).catch((requestError) => {
      if (controller.signal.aborted || !session.active) return;
      setLoadFailed(true);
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
      const dateKey = getManilaDateKey(transaction.date);
      if (selectedDate ? dateKey !== selectedDate : !recentDates.has(dateKey)) return false;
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
    return <div className="loading-state" role="status">
      <span className="loading-spinner" />
      {signingOut ? "Signing out\u2026" : slowRestore
        ? "Still connecting to Ledgerly. This may take a moment."
        : "Restoring your session\u2026"}
    </div>;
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
    setLoading(true);
    setSession(createSession(payload, clearSession));
  }

  function clearSession() {
    sessionVersion.current += 1;
    setSession(null);
    setUser(null);
    setAccounts([]);
    setTransactions([]);
    setTransfers([]);
    cachedTransactionIds.current.clear();
    setSearch("");
    setSelectedDate("");
    setHomeDate("");
    setHiddenBalances(new Set());
    pendingDeleteTimers.current.forEach((timer) => clearTimeout(timer));
    pendingDeleteTimers.current.clear();
    pendingDeleteIds.current.clear();
    pendingDeleteSnapshots.current.clear();
    mutationQueue.current = Promise.resolve();
    setLoading(false);
    setLoadFailed(false);
    setPendingDeletes([]);
    setActivePage("dashboard");
    setPlanTarget(null);
    setActivityRequested(false);
    setPlanActivity(null);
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
    if (transaction?.managed || isDebtPayment(transaction || {})) return;
    const contextDate = activePage === "dashboard" ? homeDate : activePage === "transactions" ? selectedDate : "";
    const transfer = transaction && isTransfer(transaction)
      ? transfers.find((item) => item.transaction_id === transaction.id)
      : null;
    setDialog({ type: "transaction", transaction, transfer, initialIsIncome, initialIsTransfer, initialDate: initialDate || contextDate || undefined });
  }

  function openAccountDialog(account = null, initialCurrency = "PHP") {
    setDialog({ type: "account", account, initialCurrency });
  }

  function notifySaved(message) {
    setDialog(null);
    setNotice(message);
  }

  function runMutation(request, apply) {
    const version = sessionVersion.current;
    const operation = mutationQueue.current.catch(() => {}).then(async () => {
      if (!session.active || version !== sessionVersion.current) return;
      const result = await request();
      if (!session.active || version !== sessionVersion.current) return;
      apply(result);
      return result;
    });
    mutationQueue.current = operation;
    return operation;
  }

  function cacheLedgerChange(before, after, transfer, previousTransfer) {
    if (!before && cachedTransactionIds.current.has(after.id)) return;
    if (after) cachedTransactionIds.current.add(after.id);
    else cachedTransactionIds.current.delete(before.id);
    setSpendingVersion((version) => version + 1);
    setAccounts((current) => applyLedgerChange(current, before, after, transfer, previousTransfer));
    setTransactions((current) => sortTransactions(after
      ? upsert(current, after)
      : current.filter((item) => item.id !== before.id)));
  }

  function saveTransaction(payload, transactionId) {
    const before = transactions.find((item) => item.id === transactionId);
    return runMutation(
      () => transactionId ? updateTransaction(session, transactionId, payload) : createTransaction(session, payload),
      (saved) => {
        cacheLedgerChange(before, saved);
        if (before && ((isBorrowedFunds(before) && before.account_id !== saved.account_id) || isLentFunds(before))) {
          setPlanVersion((version) => version + 1);
        }
        notifySaved(transactionId ? "Transaction updated." : "Transaction added.");
      },
    );
  }

  function saveTransfer(payload, transactionId) {
    const before = transactionId ? transactions.find((item) => item.id === transactionId) : null;
    const beforeTransfer = transactionId ? transfers.find((item) => item.transaction_id === transactionId) : null;
    return runMutation(
      () => transactionId ? updateTransfer(session, transactionId, payload) : createTransfer(session, payload),
      (result) => {
        const saved = result.destination_transaction;
        const nextTransfer = {
          transaction_id: saved.id,
          source_account_id: result.source_account_id ?? payload.account_id,
          destination_account_id: result.destination_account_id ?? payload.destination_account_id,
          destination_amount: result.destination_amount,
          memo: result.memo ?? payload.description,
        };
        setTransfers((current) => [
          ...current.filter((item) => item.transaction_id !== saved.id),
          nextTransfer,
        ]);
        cacheLedgerChange(before, saved, nextTransfer, beforeTransfer);
        notifySaved(transactionId ? "Transfer updated." : "Transfer completed.");
      },
    );
  }

  function queueTransactionDelete(transaction) {
    if (!session.active || isTransfer(transaction) || transaction.managed || isLentFunds(transaction)
      || isDebtPayment(transaction) || pendingDeleteIds.current.has(transaction.id)) return;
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
      runMutation(() => deleteTransaction(session, transaction.id), () => {
        pendingDeleteIds.current.delete(transaction.id);
        pendingDeleteSnapshots.current.delete(transaction.id);
        setPendingDeletes((current) => current.filter((item) => item.transaction.id !== transaction.id));
        cacheLedgerChange(transaction, null);
        setNotice("Transaction deleted.");
      }).catch((deleteError) => {
        if (requestVersion !== sessionVersion.current) return;
        pendingDeleteIds.current.delete(transaction.id);
        pendingDeleteSnapshots.current.delete(transaction.id);
        setPendingDeletes((current) => current.filter((item) => item.transaction.id !== transaction.id));
        setTransactions((current) => sortTransactions(upsert(current, transaction)));
        setError(deleteError.message || "Could not delete this transaction.");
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

  function saveAccount(payload, accountId) {
    return runMutation(
      () => accountId ? updateAccount(session, accountId, payload) : createAccount(session, payload),
      (saved) => {
        if (accountId && accounts.find((item) => item.id === accountId)?.currency !== saved.currency) {
          setPlanVersion((version) => version + 1);
          setSpendingVersion((version) => version + 1);
        }
        setAccounts((current) => upsert(current, saved).sort((first, second) => first.id - second.id));
        if (!accountId) setHiddenBalances((current) => new Set([...current, saved.id]));
        notifySaved(accountId ? "Account updated." : "Account created.");
      },
    );
  }

  async function removeAccount(account) {
    if (transactionCounts[account.id] > 0) throw new Error("Remove the account's transactions before deleting it.");
    return runMutation(() => deleteAccount(session, account.id), () => {
      setAccounts((current) => current.filter((item) => item.id !== account.id));
      notifySaved("Account deleted.");
    });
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

  const incomeAccount = accounts.find(account => String(account.id) === incomeAccountId) || accounts[0];

  function saveIncomeAccount(id) {
    try {
      localStorage.setItem("ledgerly.monthlyIncome." + user.id, id);
      setIncomeAccountId(id);
      return true;
    } catch {
      return false;
    }
  }

  function navigate(page, date = "") {
    setHomeDate("");
    if (page === "transactions") {
      setSelectedDate(date);
      setSearch("");
    }
    if (page === "wallet" && activePage !== page) setHiddenBalances(new Set(accounts.map(({ id }) => id)));
    if (page === "finance" && activePage !== page) window.scrollTo(0, 0);
    setActivePage(page);
  }

  function openPlanSection(section, recordId) {
    setPlanTarget({ section, recordId });
    navigate("finance");
  }

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={navigate} />
      <div className="main-column">
        <TopBar
          activePage={activePage}
          onLogout={logout}
          notificationBell={<NotificationBell session={session} transactions={transactions} accounts={accounts} planData={planActivity}
            onOpen={() => setActivityRequested(true)}
            onPlan={openPlanSection} onHistory={(date) => navigate("transactions", date)} />}
          onSearch={setSearch}
          search={search}
          user={user}
        />
        {error && (
          <div className="error-banner" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
            {loadFailed && <button className="text-link" disabled={loading} onClick={() => setRetryCount((count) => count + 1)} type="button"><RefreshCw size={14} /> Retry</button>}
          </div>
        )}
        {notice && (
          <div className="success-banner" role="status">
            <span>{notice}</span>
            <button aria-label="Dismiss notification" className="icon-button" onClick={() => setNotice("")} type="button"><X size={15} /></button>
          </div>
        )}
        <div hidden={activePage !== "finance"}>
          {!loading && !loadFailed && (
            <FinancePage accounts={accounts} cacheLedgerChange={cacheLedgerChange} runMutation={runMutation}
              session={session} transactions={[...transactions, ...pendingDeletes.map(({ transaction }) => transaction)]}
              visible={activePage === "finance"} planTarget={planTarget} planVersion={planVersion} activityRequested={activityRequested}
              onActivityData={setPlanActivity} onPlanChange={setSpendingVersion} onPlanNavigate={openPlanSection}
              onHistory={(date) => navigate("transactions", date)} />
          )}
        </div>
        {!loading && !loadFailed && <div hidden={activePage !== "dashboard"}>
          <HomePage incomeAccount={incomeAccount} onEdit={openTransactionDialog} onDelete={queueTransactionDelete} accounts={accounts} onNavigate={navigate} transactions={transactions}
            selectedDate={homeDate} onSelectDate={setHomeDate}
            onAddTransaction={(isIncome, date) => openTransactionDialog(null, isIncome, false, date)}
            planning={<DashboardPlan session={session} spendingVersion={spendingVersion}
              onPlan={openPlanSection} />} />
        </div>}
        {loading && !accounts.length && !transactions.length ? (
          <div className="loading-state" role="status"><span className="loading-spinner" /> Loading your finances...</div>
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
        ) : activePage === "wallet" ? (
          <WalletPage incomeAccount={incomeAccount} onSaveIncome={saveIncomeAccount}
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
        ) : null}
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
          onTransfer={(payload) => saveTransfer(payload, dialog.transaction?.id)}
          transaction={dialog.transaction}
          transfer={dialog.transfer}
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
      {!loading && !loadFailed && <QuickAddActions
        onAddAccount={() => openAccountDialog()}
        onAddExpense={() => openTransactionDialog(null, false)}
        onAddIncome={() => openTransactionDialog(null, true)}
        onAddTransfer={() => openTransactionDialog(null, false, true)}
        onPlanAction={(action) => setPlanTarget({ action })}
      />}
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
