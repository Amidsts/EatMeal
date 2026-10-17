# Authentication & Session Lifecycle

## 1. Scope

Authentication is how a client proves "I am this user" and gets back a short-lived access token + a long-lived refresh session, and session management is how that pair stays valid, rotates, and gets revoked. Three sign-in entry points converge on the same session issuance step; everything downstream of "user is identified" (profile completion, access-token verification on every request, logout, refresh rotation) is shared, one code path, regardless of how the user signed in.

**Out of scope here**: profile completion's business fields (location, name, phone — see `completeUserProfile` in `controllers/users`) beyond the point where it hands back into this flow; Apple sign-in (stubbed/commented out in `controllers/auth/index.ts`, not implemented).

## 2. Entry points

Three ways to start a session, all converging on OTP verification or a direct completed-login response:

**a. Email + OTP**
`POST /v1/auth/email/signup {email}` — creates the `UserEntity` (if none exists) + its `AuthEntity` row, then sends a 6-digit OTP.
`POST /v1/auth/email/login {email}` — same OTP send, but 404s (`"Account does not exist"`) if no user exists yet; does not create one.
Both land the user at the same place: `POST /v1/otp/auth/verify {email, code}` consumes the OTP and, if the user's profile `isComplete`, issues tokens via `completedUserLoginResponse`; if not complete, returns just `{ isOtpVerified: true, user }` so the client can route to profile completion.

**b. Google**
`POST /v1/auth/google/callback {googleToken}` — verifies the Google ID token server-side (`configs/googleAuthLibrary`), creates the user if new, and either returns `{ user }` (incomplete profile, no tokens yet) or a full `completedUserLoginResponse` (complete profile, tokens issued immediately — no OTP step, Google's own verification is the proof of identity).

**c. Profile completion (shared landing point for new users)**
`POST /v1/users/complete-profile {userId, lat, lng, firstName, lastName, loginOption, phoneNumber, countryCode}` — the step every new user (email or Google) passes through exactly once. Sets `isComplete: true` and is the first point tokens are issued for a brand-new account. If called again for an already-complete profile, it short-circuits to `completedUserLoginResponse` instead of re-writing profile fields (treats repeat calls as a login, not a double-edit).

All three converge on **`completedUserLoginResponse(user, loginOption)`** (`controllers/auth/index.ts`), which calls `prepareLoginToken` (§3) and records `lastLoginOption` on the user's `AuthEntity`.

## 3. Data model

Follows this codebase's entity conventions (uuid PK, snake_case columns, `Partial<Entity>` static helpers on `BaseEntity`).

**`auth`** — one row per user, auth-method bookkeeping (not credentials — there are no passwords in this system).

```
- id: uuid
- user_id: varchar
- last_login_option: GOOGLE | APPLE | EMAIL   -- nullable, set on every completed login
- created_at / updated_at: timestamp
```

**`refresh_tokens`** — one row per *token lineage* (rotates in place, never multiplies per login).

```
- id: uuid
- current_token: varchar(64)   -- UNIQUE, sha256 hex of the live opaque token
- previous_token: varchar(64)  -- UNIQUE, nullable, sha256 hex of the token this rotated from
- revoked: boolean             -- default false
- created_at / updated_at: timestamp
```

**`sessions`** — one row per login, 1:1 with a `refresh_tokens` row (`refresh_token_id` UNIQUE).

```
- id: uuid
- user_id: varchar
- is_active: boolean           -- default true
- refresh_token_id: uuid       -- UNIQUE FK → refresh_tokens.id
- expires_at: timestamp with time zone
- created_at / updated_at: timestamp
```

The opaque refresh token the client holds is never stored — only its sha256 hash (`hashToken`/`generateRefreshToken` in `controllers/auth/util_auth.ts`), same principle as not storing passwords in plaintext. `current_token`/`previous_token` both carry unique indexes, which is what makes §6's replay detection possible: a presented token hashes to at most one row, and the previous-generation hash staying queryable (one generation back) is what lets a reused old token be recognized rather than just silently failing to match.

**Access token**: a signed JWT (`jsonwebtoken`), not persisted anywhere — stateless by design. Payload: `{ userId, role, sessionId }`, signed with `jwtAccessTokenSecret`, `expiresIn: jwtAccessTokenTtlInMinutes` (default 15m), `issuer: "eatMeal"`, `audience: JwtTokenAudience.WEB_USERS`. `sessionId` embedded in the JWT is what lets `validateJwtToken` check session liveness on every request without a second DB round trip keyed on the token itself.

No ledger/journal involvement — authentication moves no money.

## 4. Flow

### 4a. Session issuance (`prepareLoginToken`, the single point all entry points funnel through)

```
completedUserLoginResponse(user, loginOption)
   │
   ▼
prepareLoginToken(user)
   │
   ├── 1. generate a fresh opaque refresh token (32 random bytes, base64url) + its sha256 hash
   ├── 2. inside one DB transaction:
   │        a. INSERT refresh_tokens (current_token: hash)
   │        b. INSERT sessions (user_id, refresh_token_id, expires_at = now + refreshTokenTtlDays)
   ├── 3. sign access JWT { userId, role, sessionId }, 15m TTL
   ▼
AuthEntity.updateAuth({ userId }, { lastLoginOption })
   ▼
return { accessToken, refreshToken, user, lastLoginOption }
   │
   ▼ (route handler)
applySessionResponse(res, result) — strips refreshToken from the JSON body,
sets it as an httpOnly, sameSite=strict, secure (non-dev) cookie instead.
accessToken stays in the JSON body — client sends it as `Authorization: Bearer <token>`.
```

Every login creates a **new** `sessions` row (and a new `refresh_tokens` row) — logging in on a second device doesn't invalidate the first; both sessions are independently live until each is individually revoked or expires. There is currently no cap on concurrent sessions per user.

### 4b. Request authentication (every protected route)

```
Client request, Authorization: Bearer <accessToken>
   ▼
validateJwtToken (middleware)
   ├── no token → next() — request proceeds unauthenticated (route-level `requireAuth` decides if that's fatal)
   ├── jwt.verify fails (bad signature / expired) → 401 SESSION_EXPIRED_MESSAGE
   ├── decoded missing userId/sessionId → 401
   ├── SessionEntity.findOneBy({ id: sessionId }):
   │     not found, userId mismatch, or !isActive → 401
   ├── session.expiresAt <= now → revokeSession(session.id), 401
   └── attach req.userId / req.role / req.sessionId → next()
   ▼
requireAuth (route-level, e.g. mounted on all of /v1/users/* past complete-profile)
   └── re-fetches the user, requires user.isComplete → 401 "authorization failed" otherwise
```

`validateJwtToken` is mounted broadly (populates `req.userId` when a valid token is present) while `requireAuth` is applied per-router where authentication is actually mandatory — `routes/v1/users/index.ts` shows the pattern: `complete-profile` is reachable without `requireAuth` (a brand-new, still-incomplete user has no complete profile to check), everything after `router.use(validateJwtToken, requireAuth)` requires it.

**The access token is never revocable on its own** — it's a stateless JWT, valid until its 15-minute TTL regardless of what happens to the session server-side in between, *except* that every verification re-checks `sessions.is_active`/`expires_at` by `sessionId`, so a revoked session is rejected mid-TTL even though the JWT signature itself still checks out. This is why the window between "session revoked" and "stale access token naturally expires" is bounded to the access-token TTL (15m), not the refresh-token TTL (30d) — revocation effectiveness rests on checking the DB, not on the JWT being short-lived.

### 4c. Refresh (rotation)

```
GET /v1/auth/refresh-token, cookie: refreshToken=<opaque>
   ▼
refreshToken(tokenValue)
   ├── 1. hash the presented token, look up refresh_tokens by current_token = hash
   │        not found → 401 (never existed, or already rotated past — see §6)
   ├── 2. revoked → 401
   ├── 3. load the 1:1 session by refresh_token_id
   │        not found / !isActive → 401
   ├── 4. session.expiresAt <= now → revokeSession(...), 401
   ├── 5. load the user → not found → revokeSession(...), 401
   ├── 6. generate a NEW opaque token + hash
   ├── 7. UPDATE refresh_tokens SET previous_token = <old hash>, current_token = <new hash>
   │        WHERE id = refreshToken.id   (conditional on affected === 1, §7)
   ├── 8. sign a new access JWT { userId, role, sessionId } — same sessionId, session itself is untouched
   ▼
applySessionResponse sets the new opaque token as the cookie; accessToken in the body
```

Refresh **rotates the token in place on the same `refresh_tokens`/`sessions` row pair** — it does not create a new session. The session's `expiresAt` (set once, at login) is not extended by refreshing; a session has a hard 30-day lifetime from login regardless of how often its access token is refreshed. There is no "sliding window" renewal in this flow.

### 4d. Logout

```
POST /v1/auth/logout, cookie: refreshToken=<opaque>
   ▼
logout(token) → revokeSessionForRefreshToken(token)
   ├── hash the token, find its refresh_tokens row (no-op if not found — logout is not an error path)
   ├── find the 1:1 session (no-op if not found)
   └── revokeSession(session.id, refreshToken.id):
         UPDATE sessions SET is_active = false WHERE id = :sessionId
         UPDATE refresh_tokens SET revoked = true WHERE id = :refreshTokenId
   ▼
clearRefreshTokenCookie(res) — unconditionally, even if no token was presented
res.sendStatus(200)
```

Logout only ever targets **the session tied to the presented refresh token** — the one on the calling device/client. It does not revoke the user's other concurrent sessions (§4a).

## 5. Authorization

- `email/signup`, `email/login`, `google/callback`, `otp/resend`, `otp/auth/verify`, `refresh-token`, `logout` are all **unauthenticated by design** — they're the mechanisms that *produce* or *consume* authentication, not endpoints behind it.
- `complete-profile` takes a raw `userId` in the body rather than `req.userId` from a verified token, because the caller at that point may not have a token yet (fresh OTP verification only returns one once `isComplete` is already true). This means profile completion is **not validated against caller identity** by `validateJwtToken`/`requireAuth` — anyone who knows a `userId` can complete that profile. This is a real gap, not an intentional trust boundary; flagging it rather than treating it as accepted scope.
- Every other authenticated route pattern is `validateJwtToken` (populate identity from JWT + confirm the session is live) → `requireAuth` (require identity to be present *and* profile complete) → route-specific role/ownership checks (e.g. `NOT_A_COOK`, `ORDER_NOT_OWNED_BY_COOK` elsewhere in the codebase) done in each controller, same layering as every other resource.
- `requireCompleteProfile` is a distinct, stricter middleware used selectively (wallet/bank-account creation) where the controller needs real identity fields (name) to hand to a payment provider — gives a 400 with an actionable message instead of `requireAuth`'s generic 401. Not part of the core auth flow but documented here since it reads `isComplete` from the same field.

## 6. Idempotency & replay handling

1. **OTP verification** (`controllers/otp/index.ts`) — the OTP is deleted from Redis (`deleteItem`) on first successful verification. A replayed `{email, code}` after that fails lookup (`stored` is gone) and 400s with "Invalid or expired OTP" — not literally idempotent (no "return the same result twice"), but safely non-replayable.
2. **Signup when the account already exists** — `emailSignUp` checks `UserEntity.findOneBy({ email })` before creating; a repeat signup call for an existing email just re-sends an OTP rather than erroring or duplicating the user/auth rows. Not race-proof (§7) but idempotent in intent.
3. **Refresh-token rotation and replay detection** — `current_token`/`previous_token` both carry a unique index (§3). A presented opaque token hashes to a determinate hash; `refreshToken()` looks it up only against `current_token`. If an **old, already-rotated** token is presented (client retried a response it never received, or an attacker captured a used token), the lookup against `current_token` fails — the hash now only matches `previous_token`, which `refreshToken()` does not query. The row is effectively a 401 at step 1, same as a token that never existed. **This is a gap worth flagging**: the schema carries `previous_token` specifically to make replay-of-a-superseded-token *detectable* (the hash does exist somewhere, just not where this lookup checks), but the current code never queries it — so a stolen/replayed prior-generation token is indistinguishable from garbage, and the codebase gets no signal to revoke the whole session line on detected reuse (the standard refresh-token-rotation defense). Worth a deliberate decision (wire up the detection, or remove the unused column) rather than leaving it as dead schema.
4. **Logout** — no-ops cleanly on a missing/already-revoked token (§4d) rather than erroring; safe to call twice.

## 7. Concurrency control

- **Refresh rotation's `UPDATE ... WHERE id = refreshToken.id` is checked against `affected`** (`controllers/auth/index.ts`, step 7 in §4c) — if two requests race to refresh the same token simultaneously, only one `UPDATE` can be the one that reads the pre-rotation row state last and wins; TypeORM's `.update()` here is an unconditional-by-id write, so this doesn't fully close the race (see below) but the `affected !== 1` check is the backstop that fires if the row disappears between read and write (e.g. concurrent revoke).
- **Known gap**: steps 1–5 of `refreshToken()` (lookup, validity checks) and step 7 (the rotation `UPDATE`) are not wrapped in a transaction or guarded by a conditional `UPDATE ... WHERE current_token = :oldHash`. Two concurrent refresh calls presenting the *same* valid token both pass steps 1–5 against the same pre-rotation state, then both execute step 7 — the second `UPDATE` overwrites the first's rotation, and the first caller's new token is silently lost (it was returned to that caller but never became the row's live `current_token`). This is the same class of bug the ledger/wallet rules in this codebase guard against with atomic conditional updates; refresh rotation should do `UPDATE refresh_tokens SET previous_token = current_token, current_token = :newHash WHERE id = :id AND current_token = :oldHash` and check `affected === 1`, treating a miss as "lost the race, caller should retry or fail" rather than letting last-write-win silently discard a token.
- **Session revocation** (`revokeSession`) issues two independent `UPDATE`s (session, then refresh token) with no transaction wrapping them — a crash between the two leaves a session inactive but its refresh token not yet marked revoked, or vice versa. Low-severity (both checks are independently enforced in `refreshToken()`/`validateJwtToken()` — either flag alone is enough to deny access) but not atomic.
- No redlock is used anywhere in this flow — unlike wallet/payment code, there's no shared mutable balance being raced on here; the one true race (concurrent refresh of the same token, above) needs a DB-level conditional update, not a distributed lock.

## 8. Failure & reconciliation

- **Expired session, discovered on request** (`validateJwtToken`) or **on refresh** (`refreshToken`) — both paths call `revokeSession` inline the moment an expired session is observed, rather than waiting for a sweep. There is no proactive sweep for sessions that expire while nobody happens to touch them; they simply sit `is_active: true` with a past `expires_at` until the next request or refresh against that session notices and flips it. Since every check already re-validates `expiresAt <= now` regardless of `is_active`, this is harmless for correctness (an expired-but-not-yet-flipped session is still rejected) but means `is_active = true` rows can be stale; a periodic sweep to flip them would be cosmetic/for reporting, not a security requirement.
- **OTP never arrives / expires** — Redis TTL (`otpTtlSeconds`, default 1h) expires the key; `verifyAuthOtp` then just sees `!stored` and 400s. No separate cleanup needed — Redis expiry is the whole mechanism.
- **Google token verification failure** — `verifyGoogleToken` throwing propagates as an unhandled error → masked 500 by the global handler, unless `configs/googleAuthLibrary` itself throws a `RouteError`. Worth checking that config directly if Google login needs client-visible error messages (e.g. "invalid or expired Google token") rather than a generic 500.
- **Lost refresh token** (client loses the cookie, e.g. cleared storage) — no recovery path; the user must log in again via email/OTP or Google. This is intended, not a gap — the refresh token is the only credential; losing it is equivalent to losing a password.
- **No sweep for orphaned `refresh_tokens` rows** — a session and its refresh token are 1:1 and both die together via `revokeSession`, so there's no scenario producing an orphan under normal operation; not flagging this as a gap.

## 9. Status machine

**Session** (`sessions.is_active` × `expires_at`):

```
(created, is_active=true) ──refresh (rotates token, same row, same expiry)──▶ (still active)
(created, is_active=true) ──logout──────────────────────────────────────────▶ is_active=false (terminal)
(created, is_active=true) ──expires_at passed, next touch observes it───────▶ revokeSession → is_active=false (terminal)
```

No transition out of `is_active = false` — once revoked (by logout or observed expiry), a session is terminal; a user who wants back in creates a brand-new session via a fresh login, never a resurrected old one.

**Refresh token** (`refresh_tokens.revoked`, `current_token`/`previous_token`):

```
issued (revoked=false) ──rotate (refresh)──▶ current_token replaced, previous_token = old hash, still revoked=false
issued (revoked=false) ──logout / session expiry observed──▶ revoked=true (terminal)
```

**User profile completeness** (`users.is_complete`, gates whether sign-in returns tokens immediately):

```
false (new user, via signup/google) ──complete-profile──▶ true (terminal — no path back to false)
```

## Pre-requisite

- None — `users`/`auth`/`sessions`/`refresh_tokens` are foundational tables other specs (wallet, order, delivery) assume already exist and are populated for any authenticated caller.
