# Authentication & Session Lifecycle

| | |
| --- | --- |
| Status | Built; drift and gaps in §2 |
| PRD | `product-requirement-documents/01-identity-and-access.md` |
| Code | `controllers/auth`, `controllers/otp`, `controllers/users` (`completeUserProfile`), `middlewares/{validateJwtToken,requireAuth,requireCompleteProfile}`, `models/{auth,session,refreshToken}` |

### 1. Summary

A client proves identity once (email OTP or Google ID token), completes its profile once, and receives a 15-minute stateless access JWT plus a 30-day opaque refresh token in an httpOnly cookie. All three entry points converge on one session-issuance function. Every authenticated request re-checks session liveness in Postgres by the `sessionId` embedded in the JWT, so revocation is effective immediately even though the JWT itself can't be revoked. Refresh rotates the token in place on the same session. Trade-off accepted: one DB read per request in exchange for immediate revocation, and no passwords at all.

#### 1.2 Goals & Non-Goals

**Goals**
- Password-free sign-in via email OTP or Google; one shared session path.
- Refresh tokens never stored in plaintext and never readable by JS.
- Logout/expiry rejected on the very next request.
- Rotation that detects reuse of a superseded refresh token and kills the session lineage.

**Non-goals**
- Apple sign-in (stubbed, commented out).
- Passwords, change/forgot password (superseded — `requirements.md` items no longer apply).
- MFA, role application/approval, "log out everywhere" (PRD 1 planned items; separate specs).
- Profile field editing beyond completion.

### 2. Background

**What exists today**

Entry points:
- **Email + OTP.** `POST /v1/auth/email/signup {email}` creates `users` + `auth` rows if absent and generates a 6-digit OTP. `POST /v1/auth/email/login {email}` does the same for an existing user only (404-style "Account does not exist" otherwise — currently a `RouteError` with default status). `POST /v1/otp/auth/verify {email, code}` consumes the OTP; if the profile is complete it issues a session, otherwise returns `{ isOtpVerified: true, user }`. `POST /v1/otp/resend {email}`.
- **Google.** `POST /v1/auth/google/callback {googleToken}` verifies the ID token server-side, creates the user if new; returns `{ user }` (incomplete) or a session (complete). No OTP step.
- **Profile completion.** `POST /v1/users/complete-profile {userId, lat, lng, firstName, lastName, loginOption, phoneNumber, countryCode}` sets `is_complete = true`, stores location, and issues the first session. A repeat call for a complete profile short-circuits to a login.

All converge on `completedUserLoginResponse(user, loginOption)` → `prepareLoginToken`.

**Current state vs design (verified 2026-10-20)**

| # | Issue | Evidence | Severity |
| --- | --- | --- | --- |
| A1 | **OTP is never emailed.** `sendOtpEmail` calls are commented out in `emailSignUp`, `emailLogin`, `resendOtp`. | `controllers/auth/index.ts`, `controllers/otp/index.ts` | Blocker |
| A2 | **OTP code logged in plaintext** (`logger.info("otp sent to email", { email, otp })`). | `controllers/auth/index.ts` | High (credential in logs) |
| A3 | **Profile completion trusts `userId` from the body**, no proof the caller verified that email. Anyone with a user id can complete (take over) an incomplete account. | `routes/v1/users` mounts `complete-profile` before `requireAuth` | High |
| A4 | No rate limit / attempt cap on OTP send or verify; 6-digit code brute-forceable within the 1 h TTL. | — | High |
| A5 | Refresh rotation `UPDATE … WHERE id` is not conditional on `current_token = :oldHash`; two concurrent refreshes both succeed and one returned token is silently dead. | `refreshToken()` | Medium |
| A6 | `previous_token` is written but never queried, so reuse of a rotated token is indistinguishable from garbage and does not revoke the lineage. | `refreshToken()` | Medium |
| A7 | `revokeSession` issues two non-transactional updates. Either flag alone denies access, so low severity. | `controllers/auth/util_auth.ts` | Low |
| A8 | Google verification failure surfaces as a masked 500. | `configs/googleAuthLibrary` | Low |
| A9 | No UNIQUE on `users.email`; concurrent signups can create duplicates. | `databaseModels.md` | Medium |

### 3. Requirements & Constraints

**Functional:** PRD 1 — IAM-FR-1…14, 18.

**Non-functional**

| Concern | Target |
| --- | --- |
| OTP delivery | Email sent within 10 s of request, p95 |
| OTP | 6 digits, single-use, TTL `otpTtlSeconds` (default 3600 s — proposed reduce to 600 s), max 5 verify attempts per code, max 5 sends per email per hour |
| Access token | JWT, TTL 15 min (`jwtAccessTokenTtlInMinutes`), issuer `eatMeal`, audience `web-users` |
| Session | Hard 30-day lifetime from login (`refreshTokenTtlDays`), no sliding renewal |
| Request auth overhead | One indexed PK lookup on `sessions`, < 5 ms p95 |
| Secrets at rest | Only sha256 of refresh tokens; no passwords exist |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  C[Client] -->|email| A[auth controller]
  A -->|code, TTL| R[(Redis otp:<email>)]
  A -->|send| M[Mailgun]
  C -->|email + code| O[otp controller] --> R
  C -->|googleToken| A --> G[Google]
  O & A -->|complete profile?| U[users controller]
  O & A & U --> S[prepareLoginToken]
  S --> PG[(sessions + refresh_tokens)]
  C -->|Bearer JWT| V[validateJwtToken] --> PG
```

| Component | Responsibility |
| --- | --- |
| `controllers/otp` | Generate, store (Redis, TTL), verify-and-delete OTPs |
| `controllers/auth` | Entry points, `prepareLoginToken`, `refreshToken`, `logout` |
| `controllers/users.completeUserProfile` | One-time profile + location, first session |
| `validateJwtToken` | Verify JWT, load session by `sessionId`, attach `req.userId/role/sessionId`; pass through if no token |
| `requireAuth` | Require identity and `is_complete` |
| `requireCompleteProfile` | Stricter variant returning an actionable 400 (wallet, orders) |

All synchronous; no queue involvement.

#### 5.2 Data model

```
auth            id, user_id, last_login_option GOOGLE|APPLE|EMAIL (nullable)
refresh_tokens  id, current_token varchar(64) UNIQUE, previous_token varchar(64) UNIQUE NULL, revoked bool
sessions        id, user_id, is_active bool, refresh_token_id UNIQUE → refresh_tokens.id, expires_at timestamptz
Redis           otp:<email> → code, TTL otpTtlSeconds
Redis (proposed) otp-attempts:<email> → counter, TTL = code TTL; otp-sends:<email> → counter, TTL 1 h
```

- One `sessions` + one `refresh_tokens` row per login; rotation mutates the token row in place.
- Access JWT payload `{ userId, role, sessionId }`, not persisted.
- The opaque refresh token is 32 random bytes base64url; only its sha256 hex is stored.
- **Proposed:** `UNIQUE(lower(email))` on `users`, `UNIQUE(user_id)` on `auth`.

#### 5.3 Interfaces / API

| Method + path | Auth | Request | Success | Errors |
| --- | --- | --- | --- | --- |
| `POST /v1/auth/email/signup` | none | `{email}` | 200 | 400 validation, 429 (proposed) |
| `POST /v1/auth/email/login` | none | `{email}` | 200 | 404 account does not exist (proposed status), 429 |
| `POST /v1/auth/google/callback` | none | `{googleToken}` | 200 `{user}` or session | 401 invalid Google token (proposed) |
| `POST /v1/otp/resend` | none | `{email}` | 200 `{message}` | 429 |
| `POST /v1/otp/auth/verify` | none | `{email, code}` | 200 `{isOtpVerified, user}` or session | 400 invalid/expired, 429 too many attempts |
| `POST /v1/users/complete-profile` | **proposed: profile-completion token** | `{lat, lng, firstName, lastName, loginOption, phoneNumber, countryCode}` | 200 session | 401, 400 |
| `GET /v1/auth/refresh-token` | refresh cookie | — | 200 `{accessToken, user?}` + new cookie | 401 |
| `POST /v1/auth/logout` | refresh cookie | — | 200, cookie cleared | never errors |
| `GET /v1/users/me` | JWT + complete | — | 200 user | 401 |

"Session" response = `{ accessToken, user, lastLoginOption }` in body; refresh token set as cookie (`httpOnly`, `sameSite=strict`, `secure` outside development) by `applySessionResponse`.

**Fix for A3 (proposed):** OTP verify and Google callback for an incomplete profile return a short-lived (10 min) signed `profileCompletionToken` `{ userId, purpose: "complete-profile" }`. `complete-profile` requires it and takes `userId` from it, never from the body.

#### 5.4 Key flows

**Session issuance**

```mermaid
sequenceDiagram
  participant E as Entry point
  participant S as prepareLoginToken
  participant DB as Postgres
  E->>S: user, loginOption
  S->>S: opaque token + sha256
  S->>DB: BEGIN; INSERT refresh_tokens; INSERT sessions(expires_at = now + 30d); COMMIT
  S->>S: sign JWT {userId, role, sessionId}, 15m
  S->>DB: UPDATE auth SET last_login_option
  S-->>E: accessToken, refreshToken, user
  E-->>E: applySessionResponse: cookie + body
```

Multiple concurrent sessions per user are allowed (one per device); no cap.

**Request authentication:** no token → `next()` (route decides). JWT invalid/expired → 401. Missing `userId`/`sessionId` → 401. Session not found / user mismatch / inactive → 401. `expires_at <= now` → revoke, 401. Else attach identity. `requireAuth` then re-fetches the user and requires `is_complete`.

**Refresh (proposed final form, fixes A5/A6)**

```mermaid
sequenceDiagram
  participant C as Client
  participant A as refreshToken()
  participant DB as Postgres
  C->>A: cookie token T
  A->>DB: find refresh_tokens by current_token = h(T)
  alt not found
    A->>DB: find by previous_token = h(T)
    alt found (reuse of rotated token)
      A->>DB: revokeSession(lineage) in one tx
      A-->>C: 401 + critical log "refresh token reuse"
    else
      A-->>C: 401
    end
  end
  A->>A: revoked / session inactive / expired / user missing → revoke, 401
  A->>DB: UPDATE … SET previous_token = current_token, current_token = h(T') WHERE id AND current_token = h(T)
  alt affected = 0
    A-->>C: 401 (lost race; client retries once with its newest cookie)
  end
  A-->>C: new JWT (same sessionId), cookie T'
```

Session `expires_at` is never extended.

**Logout:** hash cookie → find token → find session → revoke both (proposed: one transaction) → clear cookie unconditionally → 200. Only the presenting session is revoked.

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Mailgun down | Send error | Users can't get codes | Return 503 "try again"; do not store an OTP that wasn't sent (or keep and allow resend) |
| Redis down | Connection error | No OTP issue/verify | 503; existing sessions unaffected (Postgres) |
| OTP brute force | Attempt counter | Account takeover | 5 attempts then code invalidated; send limit per email and IP |
| Two tabs refresh at once | `affected = 0` on conditional rotation | One tab gets 401 | Client retries once after reading the newest cookie; web client serialises refresh (`web/docs/refresh-token-handling.md`) |
| Stolen refresh token used after rotation | `previous_token` match | Attacker or victim locked out | Revoke lineage; user signs in again |
| Expired session never touched | — | Stale `is_active = true` rows | Harmless (expiry checked every time); optional cosmetic sweep |
| Lost cookie | — | Must sign in again | By design |
| Google verify throws | Exception | 500 | Map to 401 with message |

### 6. Modules & test plan

| Module | Interface | Tests |
| --- | --- | --- |
| OTP service (`controllers/otp`) | `createOtp(email)`, `verifyAuthOtp(email, code)` | Single use; expiry; attempt cap; send cap (Redis in-memory/test container) |
| Token utils (`util_auth`) | `generateRefreshToken`, `hashToken`, `generateAccessToken` | Hash stability; JWT claims/issuer/audience/TTL |
| `refreshToken()` | `(token) → {accessToken, newRefreshToken}` | Rotation; old token rejected; reuse revokes lineage; concurrent refresh → exactly one wins; expired session revoked |
| `validateJwtToken` | middleware | See `sysDesign.md` §6 |
| Profile completion | `completeUserProfile` | Requires completion token (A3 fix); repeat call is login, not overwrite |

### 7. Open questions

1. OTP TTL: keep 1 h or reduce to 10 min?
2. Completion-token approach for A3 vs. issuing a limited session at OTP verify.
3. Session cap per user / "log out all devices" — needed for beta?
4. Additive roles vs single `users.role` (`00-index.md`).

### Pre-requisites

- Mailgun credentials; Google OAuth client id; Redis.
- Migration: unique indexes on `users.email`, `auth.user_id`.
