import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, deleteAccount, deleteTransaction, getAccounts } from "./client.js";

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
