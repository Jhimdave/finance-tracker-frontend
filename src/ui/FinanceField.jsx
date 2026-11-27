import { useState } from "react";
import AccountSelect from "./AccountSelect.jsx";
import DatePicker from "./DatePicker.jsx";

export default function FinanceField({
  name,
  label,
  options,
  accounts,
  onAccountChange,
  required = true,
  type = "text",
  value = "",
  fullWidth = false,
  currencies: _currencies,
  ...props
}) {
  const [selection, setSelection] = useState(null);
  const selected = selection ?? (value || (accounts?.[0] ? String(accounts[0].id) : ""));
  const widthClass = fullWidth ? "plan-field-full" : undefined;
  if (accounts) return <div className={widthClass}>
    <AccountSelect name={name} label={label} accounts={accounts} value={selected} floating
      onChange={(event) => {
        const next = event.target.value;
        setSelection(next);
        onAccountChange?.(accounts.find(({ id }) => String(id) === next));
      }} />
    <input type="hidden" name={name} value={selected} />
  </div>;
  if (type === "date") return <div className={widthClass}>
    <DatePicker label={label} value={selected} onChange={setSelection} placeholder={required ? "Choose date" : "No date set"} />
    <input type="hidden" name={name} value={selected} />
    {!required && selected && <button className="text-link" type="button" onClick={() => setSelection("")}>Clear {label.toLowerCase()}</button>}
  </div>;
  return <label className={`field${fullWidth ? " plan-field-full" : ""}`}>{label}
    {options ? <select className="form-control" name={name} required={required} defaultValue={value}>
      <option value="">{required ? "Select" : "None"}</option>
      {options.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
    </select> : <input className="form-control" name={name} type={type} required={required} defaultValue={value} {...props} />}
  </label>;
}
