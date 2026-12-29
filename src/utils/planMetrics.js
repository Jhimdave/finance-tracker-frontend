import { cents } from "./ledgerCache.js";
import { isBorrowedFunds, isDebtPayment, isLentFunds } from "./finance.js";

export function isSettled(record) {
  return cents(record.remaining_principal) === 0n && cents(record.accrued_interest) === 0n;
}

export function requiresPayment(debt) {
  return debt.status !== "archived" && !isSettled(debt);
}

export function activityRecords(data, filter) {
  if (filter === "Borrowed") return { ...data, loans: [] };
  if (filter === "Lent") return { ...data, debts: [] };
  if (filter === "Paid") return { ...data, debts: data.debts.filter(isSettled), loans: data.loans.filter(isSettled) };
  return data;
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

export function summaryRows({ accounts, debts, loans, paymentsDue, monthTotals, paymentState }) {
  const rows = new Map();
  function rowFor(currency) {
    if (!rows.has(currency)) {
      const month = monthTotals.get(currency);
      rows.set(currency, { currency, outstanding: 0n, owed: 0n, due: 0n,
        principal: month?.principal ?? 0n, interest: month?.interest ?? 0n });
    }
    return rows.get(currency);
  }

  for (const account of accounts) rowFor(account.currency);
  for (const debt of debts) {
    const row = rowFor(debt.currency);
    row.outstanding += cents(debt.remaining_principal);
    if (paymentState[debt.id]?.loading || paymentState[debt.id]?.error) {
      row.principal = null;
      row.interest = null;
    }
  }
  for (const loan of loans) rowFor(loan.currency).owed += cents(loan.remaining_principal);
  for (const payment of paymentsDue) {
    if (payment.section !== "loans") rowFor(payment.currency).due += payment.outstanding;
  }
  return [...rows.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

export function budgetEnd(budget) {
  const end = new Date(budget.starts_on + "T00:00:00Z");
  if (budget.period === "weekly") end.setUTCDate(end.getUTCDate() + 7);
  else end.setUTCMonth(end.getUTCMonth() + 1);
  return end.toISOString().slice(0, 10);
}

export function upcomingRecords({ debts, loans, rules }, scheduled) {
  const payable = new Map(debts.filter(requiresPayment).map((debt) => [debt.id, debt]));
  const linked = new Map(rules.map((rule) => [rule.id, rule.debt_id]));
  const recurring = new Set(rules.filter((rule) => rule.enabled).map((rule) => rule.debt_id));
  const rows = [];
  for (const row of scheduled) {
    const debtId = linked.get(row.rule_id) ?? row.debt_id;
    const outstanding = cents(row.amount) - cents(row.paid_amount);
    if (outstanding > 0n && (debtId == null || payable.has(debtId))) {
      rows.push({ ...row, debt_id: debtId, section: "schedule", outstanding });
    }
  }
  for (const debt of payable.values()) {
    if (!debt.next_due_date || recurring.has(debt.id)) continue;
    const balance = cents(debt.remaining_principal) + cents(debt.accrued_interest);
    const minimum = cents(debt.minimum_payment);
    rows.push({ ...debt, section: "debts", name: debt.creditor_name, due_on: debt.next_due_date,
      outstanding: minimum > 0n && minimum < balance ? minimum : balance });
  }
  for (const loan of loans) {
    if (!loan.due_on || !requiresPayment(loan)) continue;
    rows.push({ ...loan, section: "loans", name: loan.borrower_name, outstanding: cents(loan.remaining_principal) });
  }
  return rows.sort((a, b) => a.due_on.localeCompare(b.due_on));
}
