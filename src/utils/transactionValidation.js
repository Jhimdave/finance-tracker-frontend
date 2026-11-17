export function getBalanceValidation({ account, transaction, amount, isIncome, isTransfer }) {
  // Compare whole cents to avoid decimal rounding errors at the balance limit.
  const cents = (value) => Math.round(Number(value) * 100);
  let available = cents(account?.balance ?? 0);
  const originalAmount = cents(transaction?.amount ?? 0);
  const sameAccount = transaction && String(transaction.account_id) === String(account?.id);
  const amountCents = cents(amount);

  // The current balance already includes the original transaction.
  if (sameAccount) available += transaction.is_income ? -originalAmount : originalAmount;

  const unchanged = sameAccount && !isTransfer
    && transaction.is_income === isIncome && originalAmount === amountCents;
  const limited = isTransfer || !isIncome;

  return {
    available: available / 100,
    exceedsBalance: Boolean(account) && limited && !unchanged && amountCents > available,
  };
}
