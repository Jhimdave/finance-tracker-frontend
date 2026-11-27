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
