const MANILA = "Asia/Manila";

function manilaParts(date) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: MANILA, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date).filter(({ type }) => type !== "literal").map(({ type, value }) => [type, value]));
}

export function getManilaDateKey(value = new Date()) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = manilaParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function manilaDateTimeInput(value = new Date(), dateOverride = "") {
  if (
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
) {
  return value;
}
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = manilaParts(date);
  const dateKey = dateOverride || `${parts.year}-${parts.month}-${parts.day}`;
  return `${dateKey}T${parts.hour}:${parts.minute}`;
}

export function manilaDateTimeToIso(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("Choose a valid date and time.");
  const [, year, month, day, hour, minute] = match;
  const localAsUtc = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  const projected = manilaParts(new Date(localAsUtc));
  const projectedAsUtc = Date.UTC(
    Number(projected.year), Number(projected.month) - 1, Number(projected.day),
    Number(projected.hour), Number(projected.minute),
  );
  return new Date(localAsUtc - (projectedAsUtc - localAsUtc)).toISOString();
}

export function formatMoney(value, currency = "PHP") {
  const amount = Number(value);
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const code = String(currency || "PHP").toUpperCase();

  const formattedAmount = safeAmount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (!/^[A-Z]{3}$/.test(code)) return `${code} ${formattedAmount}`;

  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: code,
    }).format(safeAmount);
  } catch (error) {
    if (error instanceof RangeError) return `${code} ${formattedAmount}`;
    throw error;
  }
}

export function formatDate(dateValue) {
  if (!dateValue) return "Date unavailable";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateValue)
    ? new Date(`${dateValue}T00:00:00+08:00`)
    : new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", year: "numeric", timeZone: MANILA,
  }).format(date);
}

export function formatDateTime(dateValue) {
  if (!dateValue) return "Date unavailable";
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: MANILA,
  }).format(date);
}

export function formatTime(dateValue) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric", minute: "2-digit", timeZone: MANILA,
  }).format(date);
}

export function isTransfer(transaction) {
  return transaction.category?.trim().toLowerCase() === "transfer";
}

export function isBorrowedFunds(transaction) {
  return transaction.category?.trim().toLowerCase() === "borrowed funds" && Boolean(transaction.is_income);
}

export function isLentFunds(transaction) {
  return transaction?.category?.trim().toLowerCase() === "lent funds" && !transaction.is_income;
}

export function isDebtPayment(transaction) {
  return transaction?.category?.trim().toLowerCase() === "debt payment" && !transaction.is_income;
}

export function isOrdinaryIncome(transaction) {
  return Boolean(transaction.is_income) && !isTransfer(transaction) && !isBorrowedFunds(transaction);
}

export function getCurrentMonthTransactions(transactions) {
  const currentMonth = getManilaDateKey().slice(0, 7);
  return transactions.filter((transaction) => getManilaDateKey(transaction.date).startsWith(currentMonth));
}

export function groupAmountsByCurrency(transactions, accounts) {
  const currencies = new Map();
  const accountCurrencies = new Map(accounts.map((account) => [account.id, account.currency || "PHP"]));

  for (const transaction of transactions) {
    const currency = accountCurrencies.get(transaction.account_id) || "PHP";
    const amount = Number(transaction.amount);
    if (!Number.isFinite(amount)) continue;
    currencies.set(currency, (currencies.get(currency) || 0) + amount);
  }

  return [...currencies.entries()].map(([currency, amount]) => ({ currency, amount }));
}

export function groupExpensesByCategory(transactions, accounts) {
  const accountCurrencies = new Map(accounts.map((account) => [account.id, account.currency || "PHP"]));
  const groups = new Map();

  for (const transaction of transactions) {
    if (transaction.is_income || isTransfer(transaction) || isLentFunds(transaction) || isDebtPayment(transaction)) continue;

    const currency = accountCurrencies.get(transaction.account_id) || "PHP";
    const category = transaction.category?.trim() || "Uncategorized";
    const key = `${currency}:${category}`;
    const group = groups.get(key) || { currency, category, amount: 0, count: 0 };
    const amount = Number(transaction.amount);

    if (Number.isFinite(amount)) {
      group.amount += amount;
      group.count += 1;
      groups.set(key, group);
    }
  }

  return [...groups.values()].sort((first, second) => second.amount - first.amount);
}

export function sortTransactions(transactions) {
  return [...transactions].sort((first, second) => (
    new Date(second.date).getTime() - new Date(first.date).getTime() || Number(second.id) - Number(first.id)
  ));
}

export function getRecentDateKeys(now = new Date(), days = 7) {
  const today = getManilaDateKey(now);
  const [year, month, day] = today.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return Array.from({ length: days }, (_, offset) => {
    const current = new Date(date);
    current.setUTCDate(current.getUTCDate() - offset);
    return toDateKey(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate());
  });
}

export function getTransactionDayLabel(dateValue, now = new Date()) {
  const today = getManilaDateKey(now);
  const dateKey = getManilaDateKey(dateValue);

  if (!dateKey) return "Date unavailable";
  if (dateKey === today) return "Today";

  const [year, month, day] = today.split("-").map(Number);
  const yesterdayDate = new Date(Date.UTC(year, month - 1, day - 1));
  const yesterday = toDateKey(
    yesterdayDate.getUTCFullYear(),
    yesterdayDate.getUTCMonth(),
    yesterdayDate.getUTCDate()
  );

  if (dateKey === yesterday) return "Yesterday";

  const date = new Date(`${dateKey}T00:00:00+08:00`);

  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: MANILA,
  }).format(date);
}

export function getCalendarCells(year, month) {
  const firstDayOffset = (new Date(year, month, 1).getDay() + 6) % 7;
  const dayCount = new Date(year, month + 1, 0).getDate();
  return [...Array(firstDayOffset).fill(null), ...Array.from({ length: dayCount }, (_, index) => index + 1)];
}

export function getDailyExpenseTotals(transactions, accounts, currency) {
  const accountCurrencies = new Map(accounts.map((account) => [account.id, account.currency || "PHP"]));
  const totals = new Map();

  for (const transaction of transactions) {
    if (transaction.is_income || isTransfer(transaction) || isLentFunds(transaction) || isDebtPayment(transaction)
      || accountCurrencies.get(transaction.account_id) !== currency) continue;

    const amount = Number(transaction.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const dateKey = getManilaDateKey(transaction.date);
    totals.set(dateKey, (totals.get(dateKey) || 0) + amount);
  }

  return totals;
}

export function toDateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function filterTransactionsByPeriod(transactions, period, now = new Date()) {
  if (period === "all") return transactions;
  const today = getManilaDateKey(now);
  const [year, month] = today.split("-").map(Number);
  const start = period === "week"
    ? getRecentDateKeys(now, 7).at(-1)
    : period === "month" ? toDateKey(year, month - 1, 1) : today;
  return transactions.filter(({ date }) => {
    const dateKey = getManilaDateKey(date);
    return dateKey >= start && dateKey <= today;
  });
}

export function groupActivityByCategory(transactions, accounts) {
  const currencies = new Map(accounts.map((account) => [account.id, account.currency || "PHP"]));
  const groups = new Map();
  for (const transaction of transactions) {
    const amount = Number(transaction.amount);
    if (!Number.isFinite(amount)) continue;
    const type = isTransfer(transaction)
      ? (transaction.is_income ? "transfer-in" : "transfer-out")
      : isBorrowedFunds(transaction) ? "borrowed" : isLentFunds(transaction) ? "lent"
        : isDebtPayment(transaction) ? "debt-payment"
        : transaction.is_income ? "income" : "expense";
    const currency = currencies.get(transaction.account_id) || "PHP";
    const category = transaction.category?.trim() || "Uncategorized";
    const key = JSON.stringify([currency, type, category]);
    const group = groups.get(key) || { key, currency, type, category, amount: 0, count: 0 };
    group.amount += amount;
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.currency.localeCompare(b.currency) || b.amount - a.amount);
}
