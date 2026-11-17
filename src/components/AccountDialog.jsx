import { useState } from "react";
import DialogShell from "../ui/DialogShell.jsx";

export default function AccountDialog({ account, hasTransactions, initialCurrency = "PHP", onSave, onClose }) {
  const [form, setForm] = useState({
    account_name: account?.account_name ?? "",
    currency: account?.currency ?? initialCurrency,
    balance: account?.balance ?? "0.00",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSaving(true);

    try {
      const payload = {
        account_name: form.account_name.trim(),
        currency: form.currency.trim().toUpperCase(),
      };
      if (!account) payload.balance = String(form.balance);
      await onSave(payload);
    } catch (saveError) {
      setError(saveError.message || "Could not save this account.");
    } finally {
      setSaving(false);
    }
  }

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  return (
    <DialogShell
      description={account ? "Change this account's name or currency." : "Add an account to track its balance and activity."}
      onClose={onClose}
      className="account-dialog"
      title={account ? "Edit account" : "New account"}
    >
      <form className="dialog-form account-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Account name</span>
          <input autoComplete="off" className="form-control" maxLength="80" name="account_name" onChange={updateField} placeholder="e.g. Everyday account" required value={form.account_name} />
        </label>
        <div className="form-row">
          <label className="field">
            <span>Currency</span>
            <input className="form-control currency-input" disabled={Boolean(account && hasTransactions)} maxLength="3" name="currency" onChange={updateField} pattern="[A-Za-z]{3}" required title="Enter a three-letter currency code, such as PHP or USD." value={form.currency} />
          </label>
          {!account && (
            <label className="field">
              <span>Starting balance</span>
              <input className="form-control" inputMode="decimal" min="0" name="balance" onChange={updateField} required step="0.01" type="number" value={form.balance} />
            </label>
          )}
        </div>
        {account && hasTransactions && <p className="form-hint">Currency is locked while this account has transactions so history stays accurate.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="button button-primary" disabled={saving} type="submit">{saving ? "Saving..." : account ? "Save changes" : "Create account"}</button>
        </div>
      </form>
    </DialogShell>
  );
}
