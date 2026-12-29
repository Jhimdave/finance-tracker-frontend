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

import { activityRecords, summaryRows, upcomingRecords } from "./planMetrics.js";
import { buildFinanceActivity } from "./financeActivity.js";

test("Plan filters follow balances while retaining both repayment histories", () => {
  const due_on = "2026-06-01";
  const common = { id: 1, currency: "PHP", original_principal: "50" };
  const debt = { ...common, remaining_principal: "0", accrued_interest: "1", next_due_date: due_on };
  const loan = { ...common, remaining_principal: "20", due_on };
  const data = { debts: [debt], loans: [loan], rules: [],
    payments: [{ id: 1, debt_id: 1, principal_paid: "50", total: "50" }],
    loanPayments: [{ id: 1, loan_id: 1, amount: "30" }] };
  const keys = (filter) => buildFinanceActivity({ accounts: [], transactions: [],
    planData: activityRecords(data, filter) }).map(row => row.key).sort();
  assert.deepEqual(keys("Paid"), []);
  assert.deepEqual(upcomingRecords(data, []).map(row => row.outstanding), [100n, 2000n]);
  debt.accrued_interest = "0";
  assert.deepEqual(keys("Paid"), ["debt-1", "payment-1"]);
  data.rules.push({ id: 2, debt_id: 1, enabled: true });
  const schedule = [{ rule_id: 2, due_on, amount: "50" }, { due_on, amount: "10", paid_amount: "10" }];
  assert.deepEqual(upcomingRecords(data, schedule).map(row => row.section), ["loans"]);
  loan.remaining_principal = "0";
  loan.status = "paid";
  assert.deepEqual(upcomingRecords(data, schedule), []);
  assert.deepEqual(keys("Borrowed"), ["debt-1", "payment-1"]);
  assert.deepEqual(keys("Lent"), ["loan-1", "loan-payment-1"]);
  assert.deepEqual(keys("All"), [...keys("Borrowed"), ...keys("Lent")].sort());
  assert.deepEqual(keys("Paid"), keys("All"));
});

test("financial summary keeps balances, payments and missing history separate by currency", () => {
  const plan = {
    accounts: [{ currency: "PHP" }, { currency: "NTD" }, { currency: "PHP" }],
    debts: [
      { id: 1, currency: "NTD", remaining_principal: "5.01" },
      { id: 2, currency: "PHP", remaining_principal: "8.40" },
      { id: 3, currency: "NTD", remaining_principal: "0.09" },
    ],
    loans: [{ currency: "PHP", remaining_principal: "2.15" }],
    paymentsDue: [
      { currency: "NTD", section: "debts", outstanding: 250n },
      { currency: "PHP", section: "loans", outstanding: 215n },
      { currency: "PHP", section: "schedule", outstanding: 10n },
    ],
    monthTotals: new Map([
      ["NTD", { principal: 44n, interest: 5n }],
      ["PHP", { principal: 150n, interest: 20n }],
    ]),
    paymentState: {},
  };
  const totals = summaryRows(plan);
  assert.deepEqual(totals, [
    { currency: "NTD", outstanding: 510n, owed: 0n, due: 250n, principal: 44n, interest: 5n },
    { currency: "PHP", outstanding: 840n, owed: 215n, due: 10n, principal: 150n, interest: 20n },
  ]);
  plan.paymentState[1] = { error: true };
  assert.deepEqual(summaryRows(plan), [{ ...totals[0], principal: null, interest: null }, totals[1]]);
});
