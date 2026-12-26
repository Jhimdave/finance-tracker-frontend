import { getManilaDateKey, isDebtPayment, isLentFunds, isOrdinaryIncome, isTransfer } from "./finance.js";
import { cents, decimal } from "./ledgerCache.js";

export function dashboardActivity(transactions, accountId, today) {
  const days = new Map();
  const expenses = [];
  let income = 0n;
  for (const row of transactions) {
    const date = getManilaDateKey(row.date);
    if (!date) continue;
    if (!days.has(date)) days.set(date, []);
    days.get(date).push(row);
    if (row.account_id === accountId && date.slice(0, 7) === today.slice(0, 7) && isOrdinaryIncome(row)) {
      income += cents(row.amount);
    }
    if (date === today && !row.is_income && !isTransfer(row) && !isDebtPayment(row) && !isLentFunds(row)) {
      expenses.push(row);
    }
  }
  return { days, expenses, income: decimal(income) };
}
