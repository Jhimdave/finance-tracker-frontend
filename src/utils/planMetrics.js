import { cents } from "./ledgerCache.js";
import { isBorrowedFunds, isDebtPayment, isLentFunds } from "./finance.js";

export function requiresPayment(debt) {
  return debt.status !== "archived"
    && (cents(debt.remaining_principal) > 0n || cents(debt.accrued_interest) > 0n);
}

export function ledgerTotals(rows, accounts, payments, debts = [], matches = () => true) {
  const accountsById = new Map(accounts.map((account) => [account.id, account]));
  const debtsById = new Map(debts.map((debt) => [debt.id, debt]));
  const totals = new Map();
  for (const transaction of rows) {
    const account = accountsById.get(transaction.account_id);
    if (!account || transaction.category === "Transfer" || !matches(transaction, account)) continue;
    const total = totals.get(account.currency) ?? {
      income: 0n, expenses: 0n, spending: 0n, principal: 0n, interest: 0n, fees: 0n,
    };
    const amount = cents(transaction.amount);
    if (transaction.is_income && !isBorrowedFunds(transaction)) total.income += amount;
    else if (!isLentFunds(transaction) && !isDebtPayment(transaction)) {
      total.expenses += amount;
      total.spending += amount;
    }
    totals.set(account.currency, total);
  }
  for (const payment of payments) {
    const debt = debtsById.get(payment.debt_id);
    if (!debt || !matches({ date: payment.paid_on }, { currency: debt.currency })) continue;
    const total = totals.get(debt.currency) ?? {
      income: 0n, expenses: 0n, spending: 0n, principal: 0n, interest: 0n, fees: 0n,
    };
    total.principal += cents(payment.principal_paid);
    total.interest += cents(payment.interest_paid);
    total.fees += cents(payment.fees_paid);
    totals.set(debt.currency, total);
  }
  return totals;
}

export function budgetEnd(budget) {
  const end = new Date(budget.starts_on + "T00:00:00Z");
  if (budget.period === "weekly") end.setUTCDate(end.getUTCDate() + 7);
  else end.setUTCMonth(end.getUTCMonth() + 1);
  return end.toISOString().slice(0, 10);
}
