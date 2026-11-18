import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, createSession, deleteAccount, deleteTransaction, getAccounts, restoreSession, signOut } from "./client.js";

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
