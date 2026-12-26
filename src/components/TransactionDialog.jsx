import { useState } from "react";
import { Check } from "lucide-react";
import { getCategoryIcon } from "../utils/categoryIcons.js";
import { formatMoney, isBorrowedFunds, isLentFunds, isTransfer as isTransferTransaction } from "../utils/finance.js";
import { getBalanceValidation } from "../utils/transactionValidation.js";
import DialogShell from "../ui/DialogShell.jsx";
import AccountSelect from "../ui/AccountSelect.jsx";
import { manilaDateTimeInput, manilaDateTimeToIso } from "../utils/finance.js";

const EXPENSE_CATEGORIES = ["Food", "Transportation", "Housing", "Utilities", "Healthcare", "Entertainment", "Shopping", "Education", "Travel", "Other"];
const INCOME_CATEGORIES = ["Salary", "Freelance", "Business", "Investment", "Gift", "Other"];

const CATEGORY_COLORS = {
  Food: "#f0b47b",
  Transportation: "#85b8f5",
  Housing: "#c4a1ee",
  Utilities: "#e2cd7d",
  Healthcare: "#ee99ac",
  Entertainment: "#b5a3f5",
  Shopping: "#e7a1d2",
  Education: "#82c9c5",
  Travel: "#8cc5e8",
  Salary: "#89d3ad",
  Freelance: "#85b8f5",
  Business: "#c4a1ee",
  Investment: "#82c9c5",
  Gift: "#e7a1d2",
};

export default function TransactionDialog({ transaction, transfer, accounts, initialIsIncome = false, initialIsTransfer = false, initialDate, onSave, onTransfer, onClose, onCreateAccount }) {
  const borrowedFunds = isBorrowedFunds(transaction || {});
  const lentFunds = isLentFunds(transaction || {});
  const editingTransfer = Boolean(transaction && isTransferTransaction(transaction));
  const initialIncome = transaction?.is_income ?? initialIsIncome;
  const initialAccountId = String(transfer?.source_account_id ?? transaction?.account_id ?? accounts[0]?.id ?? "");
  const transactionCurrency = accounts.find((account) => String(account.id) === initialAccountId)?.currency;
  const accountOptions = transaction && transactionCurrency
    ? accounts.filter((account) => account.currency === transactionCurrency)
    : accounts;
  const initialAccount = accountOptions.find((account) => String(account.id) === initialAccountId);
  const initialDestination = accounts.find((account) => String(account.id) !== initialAccountId && account.currency === initialAccount?.currency)
    ?? accounts.find((account) => String(account.id) !== initialAccountId);
  const [form, setForm] = useState(() => ({
    account_id: initialAccountId,
    destination_account_id: String(transfer?.destination_account_id ?? initialDestination?.id ?? ""),
    amount: transaction?.amount ?? "",
    destination_amount: transfer?.destination_amount ?? (editingTransfer ? transaction.amount : ""),
    category: transaction?.category?.trim() || (initialIncome ? "Salary" : "Food"),
    description: transaction?.description ?? "",
    date: transaction ? manilaDateTimeInput(transaction.date) : manilaDateTimeInput(new Date(), initialDate),
    is_income: initialIncome,
  }));
  const [isTransfer, setIsTransfer] = useState((initialIsTransfer && !transaction) || editingTransfer);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const categoryOptions = form.is_income ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const categories = transaction?.category && !categoryOptions.includes(form.category)
    ? [form.category, ...categoryOptions]
    : categoryOptions;
  const selectedAccount = (editingTransfer ? accounts : accountOptions).find((account) => String(account.id) === form.account_id);
  const destinationAccounts = accounts.filter((account) => String(account.id) !== form.account_id);
  const destination = destinationAccounts.find((account) => String(account.id) === form.destination_account_id);
  const crossCurrency = isTransfer && destination && selectedAccount?.currency !== destination.currency;
  const canTransfer = destinationAccounts.length > 0;
  const selectedType = isTransfer ? "transfer" : form.is_income ? "income" : "expense";
  const { available, exceedsBalance } = getBalanceValidation({
    account: selectedAccount,
    transaction,
    amount: form.amount,
    isIncome: form.is_income,
    isTransfer,
    transferDestinationId: editingTransfer ? transfer?.destination_account_id : undefined,
    transferDestinationAmount: transfer?.destination_amount,
  });
  const balanceMessage = exceedsBalance
    ? `Amount exceeds the available balance of ${formatMoney(available, selectedAccount?.currency)}.`
    : `Available to ${isTransfer ? "transfer" : "spend"}: ${formatMoney(available, selectedAccount?.currency)}`;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSaving(true);

    try {
      if (Number(form.amount) <= 0) throw new Error("Enter an amount greater than zero.");
      if (!selectedAccount) throw new Error("Choose an account.");
      if (exceedsBalance) throw new Error(balanceMessage);
      if (isTransfer) {
        if (!destination) throw new Error("Choose two different accounts.");
        if (crossCurrency && !(Number(form.destination_amount) > 0)) throw new Error("Enter the amount received.");
        await onTransfer({
          account_id: Number(form.account_id),
          destination_account_id: Number(form.destination_account_id),
          ...(crossCurrency && { destination_amount: String(form.destination_amount) }),
          amount: String(form.amount),
          description: `Transfer from ${selectedAccount.account_name} to ${destination.account_name}`.slice(0, 160),
          date: manilaDateTimeToIso(form.date),
        });
      } else {
        await onSave({
          account_id: Number(form.account_id),
          amount: String(form.amount),
          category: form.category.trim(),
          description: form.description.trim(),
          date: manilaDateTimeToIso(form.date),
          is_income: form.is_income,
        });
      }
    } catch (saveError) {
      setError(saveError.message || "Could not save this transaction.");
    } finally {
      setSaving(false);
    }
  }

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      ...(name === "destination_account_id" && current[name] !== value && { destination_amount: "" }),
      [name]: name === "amount" || name === "destination_amount" ? value.replace(/,/g, ".") : value,
    }));
  }

  function selectType(isIncome) {
    setForm((current) => {
      const options = isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      const defaultCategory = isIncome ? "Salary" : "Food";
      return {
        ...current,
        is_income: isIncome,
        category: options.includes(current.category) ? current.category : defaultCategory,
      };
    });
  }

  function selectTransactionType(type) {
    setIsTransfer(type === "transfer");
    if (type !== "transfer") selectType(type === "income");
  }

  function updateSourceAccount(event) {
    const accountId = event.target.value;
    if (accountId === form.account_id) return;

    setForm((current) => ({
      ...current,
      account_id: accountId,
      destination_account_id: current.destination_account_id === accountId ? current.account_id : current.destination_account_id,
      destination_amount: "",
    }));
  }

  return (
    <DialogShell
      description={borrowedFunds
        ? "Amount changes adjust the account balance only. Debt principal will not change."
        : lentFunds ? "Moving this entry also moves its loan. Account changes do not change the loan principal or repayment history."
        : editingTransfer ? "Update the accounts, amount, or date of this transfer."
        : transaction ? "Update the details of this transaction." : isTransfer ? "Move money between your accounts." : "Record income or an expense in an account."}
      onClose={onClose}
      className="transaction-dialog"
      title={borrowedFunds ? "Edit borrowed funds" : lentFunds ? "Edit money lent" : editingTransfer ? "Edit transfer" : transaction ? "Edit transaction" : isTransfer ? "New transfer" : "New transaction"}
    >
      <form className={`dialog-form transaction-form ${isTransfer ? "is-transfer" : form.is_income ? "is-income" : "is-expense"}`} onSubmit={handleSubmit}>
        {!borrowedFunds && !lentFunds && !editingTransfer && <div aria-label="Transaction type" className={`transaction-type-toggle${transaction ? "" : " has-transfer"}`} role="group">
          {(transaction ? ["expense", "income"] : ["expense", "income", "transfer"]).map((type) => (
            <button
              aria-pressed={selectedType === type}
              className={selectedType === type ? "selected" : ""}
              key={type}
              onClick={() => selectTransactionType(type)}
              type="button"
            >
              {type === "transfer" ? "Transfer" : type === "income" ? "Income" : "Expense"}
            </button>
          ))}
        </div>}
        <label className="transaction-amount-field">
          <span>{crossCurrency ? "Amount sent" : "Amount"}</span>
          <div className="transaction-amount-input">
            <span aria-hidden="true">{selectedAccount?.currency || "PHP"}</span>
            <span className="transaction-amount-value" style={{ "--amount-length": Math.max(String(form.amount).length, 4) }}>
              <input aria-describedby={selectedAccount && (isTransfer || !form.is_income) ? "transaction-balance-feedback" : undefined} aria-invalid={exceedsBalance} autoComplete="off" enterKeyHint={isTransfer ? "done" : "next"} inputMode="decimal" name="amount" onChange={updateField} pattern="[0-9]{1,10}([.][0-9]{1,2})?" placeholder="0.00" required spellCheck={false} title="Enter a positive amount with up to 10 digits and 2 decimal places." type="text" value={form.amount} />
            </span>
          </div>
        </label>
        {selectedAccount && (isTransfer || !form.is_income) && (
          <p aria-live="polite" className={`transaction-balance-feedback${exceedsBalance ? " is-error" : ""}`} id="transaction-balance-feedback">{balanceMessage}</p>
        )}
        {isTransfer ? (
          <>
            <div className="form-row transaction-meta-row">
              <AccountSelect label="From" accounts={accounts} name="account_id" onChange={updateSourceAccount} value={form.account_id} />
              <AccountSelect label="To" accounts={destinationAccounts} disabled={!canTransfer} name="destination_account_id" onChange={updateField} value={form.destination_account_id} />
            </div>
            {crossCurrency && (
              <label className="field">
                <span>Amount received ({destination.currency})</span>
                <input className="form-control" autoComplete="off" inputMode="decimal" name="destination_amount"
                  onChange={updateField} pattern="[0-9]{1,10}([.][0-9]{1,2})?" placeholder="0.00" required
                  title="Enter a positive amount with up to two decimal places." value={form.destination_amount} />
                <small className="form-hint">Enter the actual credit after conversion and fees.</small>
              </label>
            )}
            {!canTransfer && (
              <div className="inline-notice" role="status">
                Add another account to transfer funds.
                <button className="text-link" onClick={() => onCreateAccount(selectedAccount?.currency)} type="button">Add account</button>
              </div>
            )}
            <label className="field transaction-date-field"><span>Date and time (Manila)</span><input className="form-control" name="date" onChange={updateField} required type="datetime-local" value={form.date} /></label>
          </>
        ) : (
          <>
            <label className="field transaction-note-field">
              <span>Note</span>
              <input className="form-control" maxLength="150" name="description" onChange={updateField} placeholder="What was this for?" required value={form.description} />
            </label>
            {borrowedFunds ? <p className="form-hint">Moving this entry also moves its debt to the selected account. Amount changes adjust the account balance only.</p>
              : lentFunds ? <p className="form-hint">Moving this entry also moves its loan to the selected account. Amount changes adjust the account balance only.</p>
                : <fieldset className="transaction-category-field">
              <legend>Category</legend>
              <div className="transaction-category-grid">
                {categories.map((category) => {
                  const CategoryIcon = getCategoryIcon(category);
                  const selected = form.category === category;
                  return (
                  <button
                    aria-label={category}
                    aria-pressed={selected}
                    className={selected ? "selected" : ""}
                    key={category}
                    onClick={() => setForm((current) => ({ ...current, category }))}
                    style={{ "--category-color": CATEGORY_COLORS[category] || "#a4acbd" }}
                    type="button"
                  >
                    <span aria-hidden="true" className="transaction-category-icon">
                      <CategoryIcon size={21} strokeWidth={1.7} />
                      {selected && <span className="transaction-category-check"><Check size={10} strokeWidth={3} /></span>}
                    </span>
                    <span className="transaction-category-label">{category === "Transportation" ? "Transport" : category}</span>
                  </button>
                  );
                })}
              </div>
            </fieldset>}
            <div className="form-row transaction-meta-row">
              <AccountSelect label="Account" accounts={accountOptions} name="account_id" onChange={updateSourceAccount} value={form.account_id} />
              <label className="field transaction-date-field"><span>Date and time (Manila)</span><input className="form-control" name="date" onChange={updateField} required type="datetime-local" value={form.date} /></label>
            </div>
          </>
        )}
        {!accounts.length && !isTransfer && (
          <div className="inline-notice" role="status">
            Create an account before recording a transaction.
            <button className="text-link" onClick={() => onCreateAccount()} type="button">Create account</button>
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="button button-primary" disabled={saving || !selectedAccount || exceedsBalance || (isTransfer && !canTransfer)} type="submit">{saving ? "Saving..." : editingTransfer ? "Save changes" : transaction ? "Save changes" : isTransfer ? "Transfer funds" : `Save ${form.is_income ? "income" : "expense"}`}</button>
        </div>
      </form>
    </DialogShell>
  );
}
