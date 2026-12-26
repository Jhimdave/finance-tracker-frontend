export function cents(value) {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(value ?? "0"));
  if (!match) throw new Error("Invalid decimal amount.");
  const [, sign, whole, fraction = "", exponent = "0"] = match;
  const digits = BigInt((whole + fraction) || "0");
  if (digits === 0n) return 0n;
  const shift = Number(exponent) - fraction.length + 2;
  if (shift < -((whole + fraction).length)) return 0n;
  if (shift > 12) throw new Error("Amount exceeds the supported range.");
  const scaled = shift >= 0 ? digits * 10n ** BigInt(shift) : digits / 10n ** BigInt(-shift);
  return sign === "-" ? -scaled : scaled;
}

export function decimal(value) {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

export function upsert(rows, row) {
  return [...rows.filter((item) => item.id !== row.id), row];
}

export function applyLedgerChange(accounts, before, after, transfer, previousTransfer) {
  const changes = new Map();
  function add(accountId, amount) {
    changes.set(accountId, (changes.get(accountId) ?? 0n) + amount);
  }
  function effect(transaction) {
    return cents(transaction.amount) * (transaction.is_income ? 1n : -1n);
  }
  if (before && previousTransfer) {
    add(before.account_id, cents(before.amount));
    add(previousTransfer.destination_account_id, -cents(previousTransfer.destination_amount ?? before.amount));
  } else if (before) {
    add(before.account_id, -effect(before));
  }
  if (after && transfer) {
    add(after.account_id, -cents(after.amount));
    add(transfer.destination_account_id, cents(transfer.destination_amount ?? after.amount));
  } else if (after) {
    add(after.account_id, effect(after));
  }
  return accounts.map((account) => changes.has(account.id)
    ? { ...account, balance: decimal(cents(account.balance) + changes.get(account.id)) }
    : account);
}
