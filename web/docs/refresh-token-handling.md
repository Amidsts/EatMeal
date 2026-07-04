# Refresh Token Handling

## How Axios Interceptors Work

An interceptor is a function that runs **automatically** before every request goes out, or before every response reaches your code — without you having to do anything at the call site.

---

### Request Interceptor

```ts
axiosClient.interceptors.request.use((config) => {
  const token = store.getState().auth.accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
```

**What happens:** Every time any service file calls `apiClient(...)`, Axios assembles a `config` object (url, method, headers, body, etc.) and passes it through this function **before** sending the network request. You modify the config and return it. Axios then uses the modified version to make the actual request.

```
authService.logout()
  → apiClient("/auth/logout", { method: "POST" })
  → axiosClient.request({ url: "/auth/logout", method: "POST" })
  → [request interceptor runs] → adds Authorization header
  → actual HTTP request sent with the token
```

You never call the interceptor manually — Axios calls it for every request automatically.

---

### Response Interceptor

```ts
axiosClient.interceptors.response.use(
  (response) => response,         // success path — do nothing, pass through
  async (error) => { ... }        // error path — runs on any non-2xx response
);
```

It has **two callbacks**: one for success (2xx), one for errors (4xx, 5xx). The error callback is where the 401 refresh logic lives.

```
apiClient("/users/me") → request sent → server returns 401
  → error interceptor runs
  → checks: is it 401 and not already retried?
  → yes → calls GET /auth/refresh-token (cookie goes automatically)
  → gets new accessToken → dispatches setAccessToken to Redux
  → retries the original /users/me request with the new token
  → returns the /users/me response to the original caller
```

The caller (`userService.getProfile()` for example) **never knows** a refresh happened. It just eventually gets the data it asked for.

---

### The Queuing Part

The tricky case is when **multiple requests fail with 401 at the same time** — for example, the Home page fires 3 API calls simultaneously and all get 401.

Without queuing, all 3 would try to refresh at the same time — 3 parallel refresh requests, race conditions, chaos.

With queuing:

```
Request A hits 401 → isRefreshing is false → starts refresh, sets isRefreshing = true
Request B hits 401 → isRefreshing is true → parks itself in refreshQueue
Request C hits 401 → isRefreshing is true → parks itself in refreshQueue

Refresh completes → newToken received
  → flushQueue(newToken) → unparks B and C, both retry with new token
  → isRefreshing = false
```

Only **one** refresh request ever goes out, no matter how many 401s arrive simultaneously.

---

### Why Interceptors Beat Manual Handling

Without interceptors, every service call would need this:

```ts
// Without interceptors — you'd write this everywhere
const token = store.getState().auth.accessToken;
const res = await fetch("/users/me", {
  headers: { Authorization: `Bearer ${token}` }
});
if (res.status === 401) {
  // refresh logic... retry...
}
```

With interceptors, `userService.getProfile()` is just:

```ts
getProfile: () => apiClient<UserProfile>("/users/me", { method: "GET" }),
```

The token attachment, 401 handling, refresh, and retry all happen invisibly in `src/services/client.ts`.

---

### Full Flow Summary

```
User verifies OTP
  → OTP.tsx dispatches setAuth({ accessToken, user })
  → Redux store: { accessToken: "...", user: {...}, isAuthenticated: true }

Any API call (e.g. userService.getProfile())
  → request interceptor attaches Bearer token from Redux
  → request goes out

Token still valid → response comes back normally

Token expired → server returns 401
  → response interceptor catches it
  → if another refresh is already in progress → request queued
  → otherwise → calls GET /auth/refresh-token (HttpOnly cookie sent by browser)
  → new accessToken received → dispatched to Redux
  → queued requests flushed with new token
  → original request retried → succeeds

Refresh token also expired → /auth/refresh-token returns error
  → interceptor dispatches clearAuth()
  → clears sessionStorage
  → redirects to /signin
```
