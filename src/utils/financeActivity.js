import { cents, decimal } from "./ledgerCache.js";
import { formatMoney, getManilaDateKey } from "./finance.js";

export function buildFinanceActivity({ accounts, transactions, planData, reminders = [], onPlan, onHistory }) {
  const currencies = new Map(accounts.map(({ id, currency }) => [id, currency]));
  const debts = new Map((planData?.debts ?? []).map((debt) => [debt.id, debt]));
  const occurrences = new Map((planData?.occurrences ?? []).map((entry) => [entry.id, entry]));
  const payments = planData?.payments ?? [];
  const managed = new Set(payments.map(({ transaction_id }) => transaction_id));
  const completedBy = new Map();
  for (const payment of payments) {
    if (cents(payment.principal_paid) <= 0n) continue;
    const current = completedBy.get(payment.debt_id);
    if (!current || current.id < payment.id) completedBy.set(payment.debt_id, payment);
  }
  return [
    ...reminders.map((row) => {
      const debt = debts.get(row.debt_id);
      const occurrence = occurrences.get(row.occurrence_id);
      return { key: `reminder-${row.id}`, reminder: row, date: row.due_on, timestamp: row.created_at, sort: row.created_at,
        label: debt?.creditor_name ?? occurrence?.name ?? "Payment reminder", status: row.kind === "overdue" ? "Overdue" : "Upcoming",
        value: debt ? formatMoney(debt.minimum_payment, debt.currency) : occurrence
          ? formatMoney(decimal(cents(occurrence.amount) - cents(occurrence.paid_amount)), occurrence.currency) : "",
        go: () => onPlan(row.debt_id ? "debts" : "schedule", row.debt_id ?? row.occurrence_id) };
    }),
    ...Array.from(debts.values()).map((debt) => ({
      key: `debt-${debt.id}`, timestamp: debt.created_at, date: debt.created_at, label: debt.creditor_name, status: "Debt added",
      value: formatMoney(debt.original_principal, debt.currency), go: () => onPlan("debts", debt.id),
    })),
    ...payments.flatMap((payment) => {
      const debt = debts.get(payment.debt_id);
      if (!debt) return [];
      const go = () => onPlan("debts", debt.id);
      const date = payment.paid_on;
      const completed = cents(debt.remaining_principal) === 0n && completedBy.get(debt.id)?.id === payment.id;
      const interestOnly = cents(payment.interest_paid) > 0n && cents(payment.principal_paid) === 0n && cents(payment.fees_paid) === 0n;
      return [
        { key: `payment-${payment.id}`, date, sort: payment.created_at, label: debt.creditor_name, go, tone: "expense",
          status: completed ? "Principal paid off" : interestOnly ? "Interest paid" : "Debt payment",
          value: formatMoney(payment.total, debt.currency) },
        ...(!interestOnly && cents(payment.interest_paid) > 0n ? [{
          key: `interest-${payment.id}`, date, sort: payment.created_at, label: debt.creditor_name, go,
          status: "Interest included", value: formatMoney(payment.interest_paid, debt.currency),
        }] : []),
      ];
    }),
    ...transactions.filter((entry) => !managed.has(entry.id)).map((entry) => ({
      key: `transaction-${entry.id}`, date: entry.date, rank: entry.id, label: entry.description || entry.category,
      status: entry.category, value: formatMoney(entry.amount, currencies.get(entry.account_id)),
      tone: entry.category?.trim().toLowerCase() === "transfer" ? undefined : entry.is_income ? "income" : "expense",
      go: () => onHistory(getManilaDateKey(entry.date)),
    })),
  ].sort((a, b) => String(b.sort || b.date || "").localeCompare(String(a.sort || a.date || "")) || (b.rank ?? 0) - (a.rank ?? 0));
}
