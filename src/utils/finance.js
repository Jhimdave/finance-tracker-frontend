export function formatMoney(value, currency = "PHP") {
  const amount = Number(value);
  const code = String(currency || "PHP").toUpperCase();
  const formattedAmount = Number.isFinite(amount)
    ? amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";

  if (!/^[A-Z]{3}$/.test(code)) return `${code} ${formattedAmount}`;

  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(amount);
  } catch (error) {
    if (error instanceof RangeError) return `${code} ${formattedAmount}`;
    throw error;
  }
}

export function formatDate(dateValue) {
  if (!dateValue) return "Date unavailable";
  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

export function isTransfer(transaction) {
  return transaction.category?.trim().toLowerCase() === "transfer";
}

export function getCurrentMonthTransactions(transactions) {
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return transactions.filter((transaction) => String(transaction.date).startsWith(currentMonth));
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
    if (transaction.is_income || isTransfer(transaction)) continue;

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
  return [...transactions].sort((first, second) => String(second.date).localeCompare(String(first.date)) || Number(second.id) - Number(first.id));
}

export function getRecentDateKeys(now = new Date(), days = 7) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Array.from({ length: days }, (_, offset) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    return toDateKey(date.getFullYear(), date.getMonth(), date.getDate());
  });
}

export function getTransactionDayLabel(dateValue, now = new Date()) {
  const today = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
  if (dateValue === today) return "Today";

  const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dateValue === toDateKey(yesterdayDate.getFullYear(), yesterdayDate.getMonth(), yesterdayDate.getDate())) return "Yesterday";

  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" }).format(date);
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
    if (transaction.is_income || isTransfer(transaction) || accountCurrencies.get(transaction.account_id) !== currency) continue;

    const amount = Number(transaction.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    totals.set(transaction.date, (totals.get(transaction.date) || 0) + amount);
  }

  return totals;
}

export function toDateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function filterTransactionsByPeriod(transactions, period, now = new Date()) {
  if (period === "all") return transactions;
  const today = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const start = period === "week"
    ? getRecentDateKeys(now, 7).at(-1)
    : period === "month" ? toDateKey(now.getFullYear(), now.getMonth(), 1) : today;
  return transactions.filter(({ date }) => date >= start && date <= today);
}

export function groupActivityByCategory(transactions, accounts) {
  const currencies = new Map(accounts.map((account) => [account.id, account.currency || "PHP"]));
  const groups = new Map();
  for (const transaction of transactions) {
    const amount = Number(transaction.amount);
    if (!Number.isFinite(amount)) continue;
    const type = isTransfer(transaction) ? (transaction.is_income ? "transfer-in" : "transfer-out") : transaction.is_income ? "income" : "expense";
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
