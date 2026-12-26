import assert from "node:assert/strict";
import test from "node:test";
import {
  filterTransactionsByPeriod,
  getDailyExpenseTotals,
  getManilaDateKey,
  groupActivityByCategory,
  isBorrowedFunds,
  isLentFunds,
  isOrdinaryIncome,
  manilaDateTimeInput,
  manilaDateTimeToIso,
} from "./finance.js";

test("Manila timestamps map to the correct local date and datetime input", () => {
  const timestamp = "2027-01-31T16:30:00.000Z";
  assert.equal(getManilaDateKey(timestamp), "2027-02-01");
  assert.equal(manilaDateTimeInput(timestamp), "2027-02-01T00:30");
  assert.equal(manilaDateTimeToIso("2027-02-01T00:30"), timestamp);
});

test("daily expense totals and period filters use Manila calendar days", () => {
  const transactions = [
    { account_id: 1, amount: "12", is_income: false, category: "Food", date: "2027-01-31T16:30:00Z" },
    { account_id: 1, amount: "8", is_income: false, category: "Food", date: "2027-01-31T15:59:00Z" },
    { account_id: 1, amount: "6", is_income: false, category: "Transfer", date: "2027-01-31T16:45:00Z" },
  ];

  assert.deepEqual([...getDailyExpenseTotals(transactions, [{ id: 1, currency: "PHP" }], "PHP")], [
    ["2027-02-01", 12],
    ["2027-01-31", 8],
  ]);
  assert.deepEqual(
    filterTransactionsByPeriod(transactions, "today", new Date("2027-01-31T16:00:00Z")),
    [transactions[0], transactions[2]],
  );
});

test("borrowed funds stay out of ordinary income and have a separate activity type", () => {
  const borrowed = { account_id: 1, amount: "75", is_income: true, category: "Borrowed Funds", date: "2027-01-31T16:30:00Z" };
  const income = { account_id: 1, amount: "25", is_income: true, category: "Salary", date: "2027-01-31T16:30:00Z" };

  assert.equal(isBorrowedFunds(borrowed), true);
  assert.equal(isOrdinaryIncome(borrowed), false);
  assert.equal(isOrdinaryIncome(income), true);
  assert.deepEqual(groupActivityByCategory([borrowed, income], [{ id: 1, currency: "PHP" }]).map(({ type }) => type), [
    "borrowed", "income",
  ]);
});

test("money lent stays out of ordinary expense summaries and has a distinct activity type", () => {
  const lent = { account_id: 1, amount: "75", is_income: false, category: "Lent Funds", date: "2027-01-31T16:30:00Z" };
  const expense = { account_id: 1, amount: "25", is_income: false, category: "Food", date: "2027-01-31T16:30:00Z" };
  const accounts = [{ id: 1, currency: "PHP" }];

  assert.equal(isLentFunds(lent), true);
  assert.equal(isLentFunds(null), false);
  assert.deepEqual([...getDailyExpenseTotals([lent, expense], accounts, "PHP")], [["2027-02-01", 25]]);
  assert.deepEqual(groupActivityByCategory([lent, expense], accounts).map(({ type }) => type), ["lent", "expense"]);
});

import { requiresPayment } from "./planMetrics.js";
import { paymentDays } from "./paymentCalendar.js";

test("payment calendar follows confirmed balances and distinguishes mixed days", () => {
  const date = "2026-03-11";
  const debt = { id: 1, next_due_date: date, remaining_principal: "0", accrued_interest: "1" };
  const plan = { debts: [debt], loans: [{ due_on: date, status: "paid" }], rules: [], occurrences: [] };
  const flags = () => paymentDays(plan).get(date).map(row => row.paid);
  assert.deepEqual(flags(), [false, true]);
  debt.accrued_interest = "0";
  assert.deepEqual(flags(), [true, true]);
  plan.rules.push({ id: 2, debt_id: 1 });
  plan.occurrences.push({ rule_id: 2, due_on: date, amount: "25", paid_amount: "10" },
    { rule_id: 2, due_on: date, status: "skipped" });
  assert.deepEqual(flags(), [false, true]);
  plan.occurrences[0].paid_amount = "25";
  assert.deepEqual(flags(), [true, true]);
});

test("outstanding debts include unpaid interest and leave settled calendar entries intact", () => {
  const date = "2026-04-12";
  const settled = { next_due_date: date, status: "principal_paid", remaining_principal: "0", accrued_interest: "0.00" };
  const interest = { ...settled, accrued_interest: "0.01" };
  const active = { ...settled, status: "active", remaining_principal: "8" };
  const debts = [settled, interest, active, { ...active, status: "archived" }];
  assert.deepEqual(debts.filter(requiresPayment), [interest, active]);
  const days = paymentDays({ debts, loans: [], occurrences: [], rules: [] });
  assert.deepEqual(days.get(date).map(item => item.paid), [true, false, false]);
});

import { dashboardActivity } from "./dashboard.js";

test("dashboard scopes income to one wallet and Manila month while retaining all history", () => {
  const row = { date: "2026-12-31T16:00:00Z", is_income: true, amount: "12.34", account_id: 1 };
  const expense = { ...row, is_income: false, account_id: 2 };
  const transactions = [row, { ...row, account_id: 2 }, { ...row, category: "Borrowed funds" },
    { ...row, category: "Transfer" }, { ...row, date: "2026-12-31T15:59:59Z" },
    expense, { ...expense, category: "Debt payment" }, { ...expense, category: "Lent funds" }];
  const result = dashboardActivity(transactions, 1, "2027-01-01");
  assert.equal(result.income, "12.34");
  assert.deepEqual(result.expenses, [expense]);
  assert.equal(result.days.get("2027-01-01").length, 7);
  assert.equal(result.days.get("2026-12-31").length, 1);
});
