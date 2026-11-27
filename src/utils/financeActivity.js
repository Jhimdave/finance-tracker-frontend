import { cents, decimal } from "./ledgerCache.js";
import { formatMoney, getManilaDateKey, isBorrowedFunds, isDebtPayment, isLentFunds } from "./finance.js";

export function buildFinanceActivity({ accounts, transactions, planData, reminders = [], onPlan, onHistory }) {
  const currencies = new Map(accounts.map(({ id, currency }) => [id, currency]));
  const debts = new Map((planData?.debts ?? []).map((debt) => [debt.id, debt]));
  const loans = new Map((planData?.loans ?? []).map((loan) => [loan.id, loan]));
  const occurrences = new Map((planData?.occurrences ?? []).map((entry) => [entry.id, entry]));
  const payments = planData?.payments ?? [];
  const debtPaymentTransactionIds = new Set(payments.map(({ transaction_id }) => transaction_id).filter(Boolean));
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
    ...Array.from(loans.values()).map((loan) => ({
      key: `loan-${loan.id}`, timestamp: loan.lent_on, date: loan.lent_on, label: loan.borrower_name, status: "Money lent",
      value: formatMoney(loan.original_principal, loan.currency), tone: "lent", go: () => onPlan("loans", loan.id),
    })),
    ...(planData?.loanPayments ?? []).flatMap((payment) => {
      const loan = loans.get(payment.loan_id);
      if (!loan) return [];
      return [{
        key: `loan-payment-${payment.id}`, date: payment.paid_on, sort: payment.created_at,
        label: loan.borrower_name, status: "Repayment recorded", tone: "lent",
        value: formatMoney(payment.amount, loan.currency), go: () => onPlan("loans", loan.id),
      }];
    }),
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
    ...transactions.filter((entry) => !isDebtPayment(entry) || !debtPaymentTransactionIds.has(entry.id)).map((entry) => ({
      key: `transaction-${entry.id}`, date: entry.date, rank: entry.id, label: entry.description || entry.category,
      status: isBorrowedFunds(entry) ? "Borrowed funds" : isLentFunds(entry) ? "Money lent" : entry.category,
      value: formatMoney(entry.amount, currencies.get(entry.account_id)),
      tone: isBorrowedFunds(entry) ? "borrowed" : isLentFunds(entry) ? "lent"
        : entry.category?.trim().toLowerCase() === "transfer" ? undefined : entry.is_income ? "income" : "expense",
      go: () => onHistory(getManilaDateKey(entry.date)),
    })),
  ].sort((a, b) => String(b.sort || b.date || "").localeCompare(String(a.sort || a.date || "")) || (b.rank ?? 0) - (a.rank ?? 0));
}
