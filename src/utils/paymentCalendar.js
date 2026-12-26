import { cents, decimal } from "./ledgerCache.js";

export function paymentDays({ debts, loans, occurrences, rules }) {
  const days = new Map();
  function add(date, item) {
    if (!date) return;
    if (!days.has(date)) days.set(date, []);
    days.get(date).push(item);
  }
  const byRule = new Map(rules.map(rule => [rule.id, rule]));
  const byDebt = new Map(debts.map(debt => [debt.id, debt]));
  const scheduled = new Set();
  for (const record of occurrences) {
    const rule = byRule.get(record.rule_id);
    if (!rule || (!rule.debt_id && !["loan_installment", "interest"].includes(rule.kind))) continue;
    if (["cancelled", "skipped"].includes(record.status)) continue;
    const debt = byDebt.get(rule.debt_id);
    if (debt?.status === "archived") continue;
    scheduled.add(rule.debt_id + "/" + record.due_on);
    const remaining = cents(record.amount) - cents(record.paid_amount);
    add(record.due_on, { kind: "schedule", record, rule, name: record.name,
      description: debt?.creditor_name || rule.category, amount: record.amount,
      paid: record.status === "paid" || remaining <= 0n, remaining });
  }
  for (const record of debts) {
    const date = record.next_due_date || record.maturity_date;
    if (record.status === "archived" || scheduled.has(record.id + "/" + date)) continue;
    const remaining = cents(record.remaining_principal) + cents(record.accrued_interest);
    const minimum = cents(record.minimum_payment);
    const due = record.next_due_date && minimum > 0n && minimum < remaining ? minimum : remaining;
    add(date, { kind: "debt", record, name: record.creditor_name,
      description: !remaining ? "Debt · Original principal" : due < remaining ? "Debt · Minimum due" : "Debt · Balance due",
      amount: remaining ? decimal(due) : record.original_principal, paid: remaining === 0n, remaining });
  }
  for (const record of loans) {
    add(record.due_on, { kind: "loan", record, name: record.borrower_name,
      description: "Money lent · Repayment", amount: record.original_principal,
      paid: record.status === "paid", remaining: cents(record.remaining_principal) });
  }
  return days;
}
