import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, createSession, deleteAccount, deleteTransaction, financeRequest, getAccounts, restoreSession, signOut } from "./client.js";
import { applyLedgerChange, cents } from "../utils/ledgerCache.js";
import { ledgerTotals } from "../utils/planMetrics.js";
import { getBalanceValidation } from "../utils/transactionValidation.js";

test("cache applies exact cents for creates, edits, moves, deletes and transfers", () => {
  const accounts = [{ id: 1, balance: "100.02" }, { id: 2, balance: "12.03" }];
  const expense = { id: 1, account_id: 1, is_income: false, amount: "0.10" };
  const moved = { ...expense, account_id: 2, is_income: true, amount: "0.25" };
  const created = applyLedgerChange(accounts, null, expense);
  assert.deepEqual(created.map(({ balance }) => balance), ["99.92", "12.03"]);
  const edited = applyLedgerChange(created, expense, moved);
  assert.deepEqual(edited.map(({ balance }) => balance), ["100.02", "12.28"]);
  assert.deepEqual(applyLedgerChange(edited, moved, null), accounts);
  const transfer = { account_id: 1, is_income: true, amount: "1.23" };
  const original = { destination_account_id: 2 };
  const transferred = applyLedgerChange(accounts, null, transfer, original);
  assert.deepEqual(transferred.map(({ balance }) => balance), ["98.79", "13.26"]);
  const editedTransfer = { account_id: 2, is_income: true, amount: "2.50" };
  assert.deepEqual(applyLedgerChange(transferred, transfer, editedTransfer, { destination_account_id: 1 }, original).map(({ balance }) => balance), ["102.52", "9.53"]);
  assert.equal(getBalanceValidation({
    account: { id: 1, balance: "98.79" },
    transaction: transfer,
    amount: "100.02",
    isIncome: false,
    isTransfer: true,
    transferDestinationId: 2,
  }).exceedsBalance, false);
  assert.equal(getBalanceValidation({
    account: { id: 1, balance: "98.79" },
    transaction: transfer,
    amount: "100.03",
    isIncome: false,
    isTransfer: true,
    transferDestinationId: 2,
  }).exceedsBalance, true);
  assert.equal(cents("1.2E-1"), 12n);
});

test("cross-currency edits reverse the original credit before swapping accounts", () => {
  const accounts = [{ id: 1, balance: "100.00" }, { id: 2, balance: "20.00" }];
  const sent = { account_id: 1, amount: "10.00" };
  const transfer = { destination_account_id: 2, destination_amount: "319.25" };
  const created = applyLedgerChange(accounts, null, sent, transfer);
  assert.deepEqual(created.map((a) => a.balance), ["90.00", "339.25"]);
  assert.equal(getBalanceValidation({
    account: created[1], transaction: sent, amount: "20.01", isTransfer: true,
    transferDestinationId: 2, transferDestinationAmount: transfer.destination_amount,
  }).exceedsBalance, true);
  const edited = applyLedgerChange(created, sent, { account_id: 2, amount: "16.00" },
    { destination_account_id: 1, destination_amount: "0.50" }, transfer);
  assert.deepEqual(edited.map((a) => a.balance), ["100.50", "4.00"]);
});

test("plan totals keep debt payments separate from account expenses", () => {
  const totals = ledgerTotals([
    { id: 1, account_id: 1, is_income: true, category: "Transfer", amount: "150.00" },
    { id: 3, account_id: 1, is_income: false, category: "Food", amount: "1.01", date: "2027-01-31T12:00:00Z" },
    { id: 4, account_id: 1, is_income: false, category: "Lent Funds", amount: "50.00", date: "2027-01-31T12:00:00Z" },
  ], [{ id: 1, currency: "PHP" }], [
    { debt_id: 9, paid_on: "2027-01-31T12:00:00Z", principal_paid: "5.50", interest_paid: "4.75", fees_paid: "0.25" },
  ], [{ id: 9, currency: "PHP" }], (row) => row.date.startsWith("2027-01-31")).get("PHP");
  assert.equal(totals.income, 0n);
  assert.equal(totals.expenses, 101n);
  assert.equal(totals.spending, 101n);
  assert.equal(totals.principal, 550n);
  assert.equal(totals.interest, 475n);
  assert.equal(totals.fees, 25n);
});

test("payment retry preserves idempotency key and receipt upload leaves multipart encoding to fetch", async (context) => {
  const session = createSession({ access_token: "old", session_id: 12 }, () => assert.fail("Unexpected sign out"));
  const tokens = [];
  context.mock.method(globalThis, "fetch", async (url, { headers, body }) => {
    if (url.endsWith("/auth/refresh")) return Response.json({ access_token: "new", session_id: 12 });
    if (url.endsWith("/attachments")) {
      assert.equal(headers.get("content-type"), null);
      assert.equal(body.get("file").name, "receipt.png");
      return Response.json({ id: 8 });
    }
    assert.equal(headers.get("Idempotency-Key"), "payment-12");
    tokens.push(headers.get("Authorization"));
    return tokens.length === 1 ? new Response(null, { status: 401 }) : Response.json({ id: 7 });
  });
  assert.deepEqual(await financeRequest(session, "/debts/2/payments",
    { method: "POST", body: { principal_paid: "0.01" }, paymentKey: "payment-12" }), { id: 7 });
  assert.deepEqual(tokens, ["Bearer old", "Bearer new"]);
  const upload = new FormData();
  upload.append("file", new Blob(["image"]), "receipt.png");
  assert.deepEqual(await financeRequest(session, "/debts/2/payments/7/attachments",
    { method: "POST", body: upload }), { id: 8 });
});

for (const [label, remove, path] of [
  ["transaction", deleteTransaction, "/api/transactions/by-id/12"],
  ["account", deleteAccount, "/api/accounts/12"],
]) {
  test(`${label} deletion accepts an empty 204 response`, async (context) => {
    const requests = [];
    context.mock.method(globalThis, "fetch", async (url, options) => {
      requests.push({ url, options });
      return new Response(null, { status: 204 });
    });
    assert.equal(await remove("test-token", 12), null);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, path);
    assert.equal(requests[0].options.method, "DELETE");
    assert.equal(requests[0].options.headers.get("Authorization"), "Bearer test-token");
  });

  test(`${label} deletion accepts a JSON success response`, async (context) => {
    context.mock.method(globalThis, "fetch", async () => Response.json({ message: "Deleted" }));
    assert.deepEqual(await remove("test-token", 12), { message: "Deleted" });
  });

  test(`${label} deletion reports server failures`, async (context) => {
    context.mock.method(globalThis, "fetch", async () => Response.json({ detail: "Cannot delete this item" }, { status: 400 }));
    await assert.rejects(remove("test-token", 12), (error) => error instanceof ApiError && error.status === 400 && error.message === "Cannot delete this item");
  });
}

test("an empty 200 delete response succeeds", async (context) => {
  context.mock.method(globalThis, "fetch", async () => new Response("", { status: 200 }));
  assert.equal(await deleteAccount("test-token", 12), null);
});

test("non-JSON server failures remain API errors", async (context) => {
  context.mock.method(globalThis, "fetch", async () => new Response("<html>Unavailable</html>", { status: 503 }));
  await assert.rejects(deleteTransaction("test-token", 12), (error) => error instanceof ApiError && error.status === 503);
});

test("normal JSON reads still work", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json([{ id: 12 }]));
  assert.deepEqual(await getAccounts("test-token"), [{ id: 12 }]);
});

test("malformed success responses do not count as successful deletes", async (context) => {
  context.mock.method(globalThis, "fetch", async () => new Response("broken JSON", { status: 200 }));
  await assert.rejects(deleteTransaction("test-token", 12), (error) => error instanceof ApiError && error.message === "The API returned an invalid response.");
});

test("concurrent requests share a refresh and retry with the new access token", async (context) => {
  const session = createSession({ access_token: "old-token", session_id: 1 }, () => assert.fail("Session expired"));
  let refreshes = 0;
  const sentTokens = [];
  context.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "/api/auth/refresh") {
      refreshes += 1;
      assert.equal(options.credentials, "include");
      assert.equal(options.headers.get("X-Session-Request"), "1");
      return Response.json({ access_token: "new-token", session_id: 1 });
    }
    const authorization = options.headers.get("Authorization");
    sentTokens.push(authorization);
    return authorization === "Bearer old-token" ? new Response(null, { status: 401 }) : Response.json([]);
  });

  assert.deepEqual(await Promise.all([getAccounts(session), getAccounts(session)]), [[], []]);
  assert.deepEqual(await getAccounts(session), []);
  assert.equal(refreshes, 1);
  assert.deepEqual(sentTokens, ["Bearer old-token", "Bearer old-token", "Bearer new-token", "Bearer new-token", "Bearer new-token"]);
});

test("a request from a stale tab is never retried under another session", async (context) => {
  const onExpired = context.mock.fn();
  const session = createSession({ access_token: "old-token", session_id: 1 }, onExpired);
  const fetch = context.mock.method(globalThis, "fetch", async (url) => (
    url === "/api/auth/refresh"
      ? Response.json({ access_token: "other-token", session_id: 2 })
      : new Response(null, { status: 401 })
  ));

  await assert.rejects(deleteAccount(session, 12), { status: 401 });
  assert.equal(onExpired.mock.callCount(), 1);
  assert.equal(fetch.mock.callCount(), 2);
});

test("startup shares one restore request and logout deactivates the session", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "/api/auth/refresh") return Response.json({ access_token: "restored-token", session_id: 4 });
    assert.equal(url, "/api/auth/logout");
    assert.equal(options.credentials, "include");
    assert.equal(options.headers.get("X-Session-ID"), "4");
    return new Response(null, { status: 204 });
  });

  const [restored] = await Promise.all([restoreSession(), restoreSession()]);
  const session = createSession(restored, () => assert.fail("Session expired"));
  await signOut(session);
  await assert.rejects(getAccounts(session), { status: 401 });
  assert.equal(fetch.mock.callCount(), 2);
});

test("a stalled refresh times out, retries once and releases the startup request", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  if (globalThis.navigator?.locks) {
    context.mock.method(navigator.locks, "request", (_, options, perform) => perform());
  }
  const fetch = context.mock.method(globalThis, "fetch", (_, { signal }) =>
    new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
  const failed = assert.rejects(restoreSession(), { status: 408 });
  context.mock.timers.tick(20000);
  await new Promise(setImmediate);
  context.mock.timers.tick(1000);
  await new Promise(setImmediate);
  context.mock.timers.tick(20000);
  await failed;
  assert.equal(fetch.mock.callCount(), 2);
  fetch.mock.mockImplementation(async () => Response.json({ session_id: 1, access_token: "valid" }));
  assert.equal((await restoreSession()).session_id, 1);
});

test("missing refresh cookies return to login without retries", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  await assert.rejects(restoreSession(), { status: 401 });
  assert.equal(fetch.mock.callCount(), 1);
});

test("a resource rejection after successful refresh does not expire the session", async (context) => {
  const session = createSession({ access_token: "old", session_id: 1 }, () => assert.fail("Session expired"));
  const fetch = context.mock.method(globalThis, "fetch", async (url) => url.endsWith("/auth/refresh")
    ? Response.json({ access_token: "new", session_id: 1 }) : new Response(null, { status: 401 }));
  await assert.rejects(getAccounts(session), { status: 401 });
  assert.equal(session.active, true);
  assert.equal(fetch.mock.callCount(), 3);
});

test("invalid refresh credentials expire concurrent requests once", async (context) => {
  const expired = context.mock.fn();
  const session = createSession({ access_token: "expired", session_id: 1 }, expired);
  const fetch = context.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  await Promise.all([getAccounts(session), getAccounts(session)].map((pending) =>
    assert.rejects(pending, { status: 401 })));
  assert.equal(expired.mock.callCount(), 1);
  assert.equal(fetch.mock.callCount(), 3);
});

test("a late 401 does not repeat a refresh even if the JWT string is unchanged", async (context) => {
  const payload = { access_token: "same-second", session_id: 1 };
  const session = createSession(payload, () => assert.fail("Session expired"));
  let release;
  let reads = 0;
  let refreshes = 0;
  context.mock.method(globalThis, "fetch", async (url) => {
    if (url.endsWith("/auth/refresh")) {
      refreshes += 1;
      return Response.json(payload);
    }
    reads += 1;
    if (reads === 1) await new Promise((resolve) => { release = resolve; });
    else if (reads > 2) return Response.json([]);
    return new Response(null, { status: 401 });
  });
  const late = getAccounts(session);
  await getAccounts(session);
  release();
  await late;
  assert.equal(refreshes, 1);
});
