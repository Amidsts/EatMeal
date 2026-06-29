import { ApiError, NetworkError } from "@/lib/errors";
import { BASE_URL } from "../lib/config";
import { tokenStore } from "@/lib/tokenStore";

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
};

async function doFetch(endpoint: string, options: RequestOptions, token: string | null): Promise<Response> {
  const { method = "GET", body, headers = {} } = options;

  const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

  try {
    return await fetch(`${BASE_URL}${endpoint}`, {
      method,
      headers: { "Content-Type": "application/json", ...authHeader, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new NetworkError();
  }
}

async function refreshAccessToken(): Promise<string> {
  // Send the expired token — backend accepts it via validateJwtToken(true)
  const expiredToken = tokenStore.get();
  const res = await doFetch("/auth/refresh-token", { method: "POST" }, expiredToken);

  if (!res.ok) {
    throw new Error("Session expired");
  }

  const data = await res.json();
  return data.accessToken as string;
}

function logout() {
  tokenStore.clear();
  sessionStorage.removeItem("pendingEmail");
  window.location.href = "/signin";
}

export async function apiClient<T>(
  endpoint: string,
  options: RequestOptions = {},
): Promise<T> {
  const response = await doFetch(endpoint, options, tokenStore.get());

  // Token expired — attempt a silent refresh then retry once
  if (response.status === 401) {
    try {
      const newToken = await refreshAccessToken();
      tokenStore.set(newToken);

      const retried = await doFetch(endpoint, options, newToken);

      if (!retried.ok) {
        const payload = await retried.json().catch(() => ({}));
        throw new ApiError(retried.status, payload?.message ?? "Request failed", payload?.code);
      }

      return retried.json() as Promise<T>;
    } catch {
      logout();
      throw new ApiError(401, "Session expired. Please log in again.");
    }
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new ApiError(response.status, payload?.message ?? "Request failed", payload?.code);
  }

  return response.json() as Promise<T>;
}
