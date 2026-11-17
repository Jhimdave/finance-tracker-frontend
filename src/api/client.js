const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL || "/api";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request(path, { token, method = "GET", body, signal } = {}) {
  const headers = new Headers();
  let requestBody = body;

  if (token) headers.set("Authorization", `Bearer ${token}`);

  if (body instanceof URLSearchParams) {
    headers.set("Content-Type", "application/x-www-form-urlencoded");
  } else if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    requestBody = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: requestBody,
    signal,
    credentials: "same-origin",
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

export function login(email, password) {
  return request("/auth/login", {
    method: "POST",
    body: new URLSearchParams({ username: email, password }),
  });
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

export function createTransaction(token, transaction) {
  return request("/transactions/", { token, method: "POST", body: transaction });
}

export function createTransfer(token, transfer) {
  return request("/transfers/", { token, method: "POST", body: transfer });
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
