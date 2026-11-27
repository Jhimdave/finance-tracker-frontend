const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function send(path, { token, method = "GET", body, signal, sessionRequest = false, sessionId, paymentKey } = {}) {
  const headers = new Headers();
  let requestBody = body;

  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (sessionRequest) headers.set("X-Session-Request", "1");
  if (sessionId !== undefined) headers.set("X-Session-ID", String(sessionId));
  if (paymentKey) headers.set("Idempotency-Key", paymentKey);

  if (body instanceof URLSearchParams) {
    headers.set("Content-Type", "application/x-www-form-urlencoded");
  } else if (body !== undefined && !(body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
    requestBody = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: requestBody,
    signal,
    credentials: sessionRequest ? "include" : "same-origin",
  });
  // DELETE endpoints may return 204 or an empty success body.
  const responseText = await response.text();
  let payload = null;
  if (responseText.trim()) {
    try {
      payload = JSON.parse(responseText);
    } catch {
      if (response.ok) throw new ApiError("The API returned an invalid response.", response.status);
      payload = { detail: "The request could not be completed." };
    }
  }

  if (!response.ok) {
    const detail = payload?.detail;
    const message = Array.isArray(detail)
      ? detail.map((issue) => issue.msg).join(". ")
      : detail || payload?.message || "The request could not be completed.";
    throw new ApiError(message, response.status);
  }

  return payload;
}

function isUnauthorized(error) {
  return error instanceof ApiError && error.status === 401;
}

function expiredSession() {
  return new ApiError("Your session has expired. Please sign in again.", 401);
}

export function createSession(payload, onExpired) {
  if (!payload?.access_token || !Number.isInteger(payload.session_id)) {
    throw new Error("The API returned an invalid session.");
  }
  return { id: payload.session_id, accessToken: payload.access_token, active: true, onExpired };
}

function withSessionCookie(action) {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(`ledgerly-session:${API_BASE_URL}`, action) : action();
}

function refreshSession() {
  return withSessionCookie(() => send("/auth/refresh", { method: "POST", sessionRequest: true }));
}

let restoreRequest;

export function restoreSession() {
  if (!restoreRequest) {
    restoreRequest = refreshSession().finally(() => { restoreRequest = undefined; });
  }
  return restoreRequest;
}

async function request(path, { token, ...options } = {}) {
  if (!token || typeof token === "string") return send(path, { ...options, token });

  const session = token;
  if (!session.active) throw expiredSession();
  const sentToken = session.accessToken;
  try {
    return await send(path, { ...options, token: sentToken });
  } catch (error) {
    if (!isUnauthorized(error) || options.signal?.aborted || !session.active || session.signingOut) throw error;
  }

  try {
    if (session.accessToken === sentToken) {
      if (!session.refreshRequest) {
        session.refreshRequest = refreshSession().then((payload) => {
          if (!session.active || payload?.session_id !== session.id) throw expiredSession();
          if (!payload.access_token) throw new Error("The API returned an invalid session.");
          session.accessToken = payload.access_token;
        }).finally(() => { session.refreshRequest = undefined; });
      }
      await session.refreshRequest;
    }
    if (!session.active) throw expiredSession();
    options.signal?.throwIfAborted();
    return await send(path, { ...options, token: session.accessToken });
  } catch (error) {
    if (isUnauthorized(error) && session.active) {
      session.active = false;
      session.onExpired();
    }
    throw error;
  }
}

export async function signOut(session) {
  session.signingOut = true;
  try {
    await session.refreshRequest?.catch(() => {});
    await withSessionCookie(() => send("/auth/logout", {
      method: "POST", sessionRequest: true, sessionId: session.id,
    }));
    session.active = false;
  } finally {
    session.signingOut = false;
  }
}

export function login(email, password) {
  return withSessionCookie(() => send("/auth/login", {
    method: "POST",
    body: new URLSearchParams({ username: email, password }),
    sessionRequest: true,
  }));
}

export function register(fullName, email, password) {
  return request("/users/", { method: "POST", body: { full_name: fullName, email, password } });
}

export function getCurrentUser(token, signal) {
  return request("/auth/me", { token, signal });
}

export function getAccounts(token, signal) {
  return request("/accounts/", { token, signal });
}

export function getTransactions(token, signal) {
  return request("/transactions/", { token, signal });
}

export function getTransfers(token, signal) {
  return request("/transfers/", { token, signal });
}

export function createTransaction(token, transaction) {
  return request("/transactions/", { token, method: "POST", body: transaction });
}

export function createTransfer(token, transfer) {
  return request("/transfers/", { token, method: "POST", body: transfer });
}

export function updateTransfer(token, transactionId, transfer) {
  return request(`/transfers/${transactionId}`, { token, method: "PATCH", body: transfer });
}

export function updateTransaction(token, transactionId, transaction) {
  return request(`/transactions/${transactionId}`, { token, method: "PATCH", body: transaction });
}

export function deleteTransaction(token, transactionId) {
  return request(`/transactions/by-id/${transactionId}`, { token, method: "DELETE" });
}

export function createAccount(token, account) {
  return request("/accounts/", { token, method: "POST", body: account });
}

export function updateAccount(token, accountId, account) {
  return request(`/accounts/${accountId}`, { token, method: "PATCH", body: account });
}

export function deleteAccount(token, accountId) {
  return request(`/accounts/${accountId}`, { token, method: "DELETE" });
}

export function financeRequest(token, path, options) {
  return request(path, { token, ...options });
}

export async function getFinanceCollection(token, path, signal) {
  const rows = [];
  let afterId = 0;
  while (true) {
    const page = await financeRequest(token, `${path}?after_id=${afterId}&limit=100`, { signal });
    rows.push(...page);
    if (page.length < 100) return rows;
    const lastId = page.at(-1).id;
    if (lastId <= afterId) throw new Error("The API returned an invalid page.");
    afterId = lastId;
  }
}
