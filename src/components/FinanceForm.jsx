import FinanceField from "../ui/FinanceField.jsx";
import DialogShell from "../ui/DialogShell.jsx";
import { useEffect, useRef, useState } from "react";
import { cents, decimal } from "../utils/ledgerCache.js";

function paymentTotal(fields, read) {
  return decimal(fields.reduce((sum, field) => {
    try {
      return sum + cents(read(field));
    } catch {
      return sum;
    }
  }, 0n));
}

export default function FinanceForm({ title, fields, onClose, submit, amountDisplay, note, notice, submitDisabled = false, modeToggle }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef({});
  const amountInputRef = useRef(null);
  const amountField = fields.find(({ name }) => name === amountDisplay?.field);
  const [amountText, setAmountText] = useState(amountField?.value ?? "");
  const [currency, setCurrency] = useState(amountDisplay?.currency);
  const [total, setTotal] = useState(() => paymentTotal(
    amountDisplay?.sum ?? [], (name) => fields.find((field) => field.name === name)?.value,
  ));

  useEffect(() => {
    if (!amountField || submitDisabled) return undefined;
    // Focus after DialogShell.showModal() finishes so the blinking cursor starts inside the amount input.
    const frame = requestAnimationFrame(() => {
      const input = amountInputRef.current;
      if (!input || input.disabled) return;
      input.focus({ preventScroll: true });
      if (input.value) {
        const end = input.value.length;
        input.setSelectionRange?.(end, end);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [amountField, submitDisabled]);

  function updateAmount(event) {
    const { name, value } = event.target;
    if (name === "currency") setCurrency(value.toUpperCase());
    const changedField = fields.find((field) => field.name === name);
    if (changedField?.currencies?.[value]) {
      setCurrency(changedField.currencies[value]);
    }
    if (!amountDisplay?.sum?.includes(name)) return;
    const draft = new FormData(event.currentTarget);
    setTotal(paymentTotal(amountDisplay.sum, (field) => draft.get(field)));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const missing = fields.find((field) => field.required !== false && !data[field.name]);
    if (missing) {
      setError(`Choose a value for ${missing.label.toLowerCase()}.`);
      return;
    }
    if (amountField && amountField.required !== false && !(Number(data[amountField.name]) > 0)) {
      setError(`Enter a positive value for ${amountField.label.toLowerCase()}.`);
      amountInputRef.current?.focus();
      return;
    }
    const signature = JSON.stringify(data);
    if (attempt.current.signature !== signature) {
      attempt.current = { signature, key: globalThis.crypto.randomUUID() };
    }
    setBusy(true);
    setError("");
    try {
      await submit(data, attempt.current.key);
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  const amountLength = Math.max(String(amountField ? amountText : total).length, 4);

  return (
    <DialogShell title={title} className="plan-form-dialog" onClose={onClose} dismissible={!busy}>
    <form className="dialog-form finance-form" onSubmit={handleSubmit} onChange={updateAmount}>
      {modeToggle && <div aria-label="Debt action" className="transaction-type-toggle plan-debt-toggle" role="group">
        {modeToggle.options.map(({ value, label }) => <button key={value} type="button"
          className={modeToggle.value === value ? "selected" : ""}
          aria-pressed={modeToggle.value === value} onClick={() => modeToggle.onSelect(value)}>{label}</button>)}
      </div>}
      {amountDisplay && (amountField ? (
        <label className="plan-entry-amount is-editable" htmlFor="plan-entry-amount">
          <span>{amountDisplay.label}</span>
          <div className="transaction-amount-input">
            <span aria-hidden="true">{currency}</span>
            <span className="transaction-amount-value" style={{ "--amount-length": amountLength }}>
              <input
                ref={amountInputRef}
                id="plan-entry-amount"
                name={amountField.name}
                type="text"
                autoComplete="off"
                autoFocus={!submitDisabled}
                enterKeyHint="next"
                inputMode="decimal"
                pattern="[0-9]{1,10}([.][0-9]{1,2})?"
                placeholder="0.00"
                required={amountField.required !== false}
                disabled={busy || submitDisabled}
                spellCheck={false}
                title="Enter a positive amount with up to 10 digits and 2 decimal places."
                value={amountText}
                onChange={(event) => setAmountText(event.target.value.replace(/,/g, "."))}
              />
            </span>
          </div>
        </label>
      ) : (
        <div className="plan-entry-amount">
          <label htmlFor="plan-entry-amount">{amountDisplay.label}</label>
          <div className="transaction-amount-input">
            <span aria-hidden="true">{currency}</span>
            <span className="transaction-amount-value" style={{ "--amount-length": amountLength }}>
              <output id="plan-entry-amount" aria-live="polite">{total}</output>
            </span>
          </div>
        </div>
      ))}
      {note && <p className="form-hint">{note}</p>}
      {notice && <div className="inline-notice" role="status">{notice}</div>}
      <fieldset disabled={busy || submitDisabled}>
        {fields.filter((field) => field !== amountField).map((field) => <FinanceField key={field.name} {...field}
          onAccountChange={(account) => { if (account?.currency) setCurrency(account.currency); }} />)}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="finance-actions">
        <button className="button button-primary" type="submit" disabled={busy || submitDisabled}>{busy ? "Saving…" : "Save"}</button>
        <button className="button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </form>
    </DialogShell>
  );
}
