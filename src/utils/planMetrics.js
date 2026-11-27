import { cents } from "./ledgerCache.js";

export function ledgerTotals(rows, accounts, payments, matches = () => true) {
  const accountsById = new Map(accounts.map((account) => [account.id, account]));
  const splits = new Map(payments.map((payment) => [payment.transaction_id, payment]));
  const totals = new Map();
  for (const transaction of rows) {
    const account = accountsById.get(transaction.account_id);
    if (!account || transaction.category === "Transfer" || !matches(transaction, account)) continue;
    const total = totals.get(account.currency) ?? {
      income: 0n, expenses: 0n, spending: 0n, principal: 0n, interest: 0n, fees: 0n,
    };
    const amount = cents(transaction.amount);
    const split = splits.get(transaction.id);
    if (transaction.is_income) total.income += amount;
    else {
      total.expenses += amount;
      total.spending += amount - cents(split?.principal_paid);
    }
    total.principal += cents(split?.principal_paid);
    total.interest += cents(split?.interest_paid);
    total.fees += cents(split?.fees_paid);
    totals.set(account.currency, total);
  }
  return totals;
}

export function budgetEnd(budget) {
  const end = new Date(budget.starts_on + "T00:00:00Z");
  if (budget.period === "weekly") end.setUTCDate(end.getUTCDate() + 7);
  else end.setUTCMonth(end.getUTCMonth() + 1);
  return end.toISOString().slice(0, 10);
}
