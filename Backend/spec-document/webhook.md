# Webhook Ingestion (Paystack)

| | |
| --- | --- |
| Status | Built (Variant A: dual write); defects in §2 |
| PRD | `product-requirement-documents/06-wallet-and-funding.md` (WAL-FR-6, 7, 12) |
| Code | `routes/v1/paystack` (`POST /v1/webhook/paystack/callback`), `controllers/paystack/index.ts` (`verifyPaystackSignature`, `queueWebhookEvent`, `processWebhookEvent`), `workers/paystack.ts`, `workers/queues/paystackQueue.ts`, `models/webhookEvent` |
| Consumers | `wallet_funding.md` (charge events); future: transfers for `disbursement.md` |

### 1. Summary

The webhook handler never does business work. It (1) verifies Paystack's HMAC-SHA512 signature over the raw request bytes, (2) durably inserts the event into `webhook_events` with `INSERT … ON CONFLICT (event_id) DO NOTHING`, (3) enqueues a BullMQ job, and (4) returns 200 — "ack fast, process async". The worker treats the event as a "something changed, go look" signal and re-fetches the object from Paystack's API before acting. A sweep re-enqueues events stored but never processed. Trade-off accepted: dual write (Postgres + Redis) on the hot path for low latency, with a sweep to close the gap, instead of a transactional outbox relay.

#### 1.2 Goals & Non-Goals

**Goals**
- Reject forged requests before any write.
- Never lose an acknowledged event; never process one twice.
- Ack within the provider's deadline (p95 < 1 s).
- Be correct under duplicate and out-of-order delivery.

**Non-goals**
- Business handling of each event type (owned by consumer specs).
- Webhooks from other providers (same pattern applies when added).
- Replay UI for ops.

### 2. Background

**Principles** (from the original note):
- Verify the signature against raw bytes first; bad signature → 401, no DB write.
- Durability before the ack: if we ack and then crash before persisting, the provider never resends.
- Delivery is at least once: dedupe with a unique constraint on the provider event id + `ON CONFLICT DO NOTHING`, and still return 2xx for duplicates.
- Don't trust ordering (or payload): refetch the object from the provider API.
- Variant A (dual write + reconciliation sweep) vs Variant B (transactional outbox + relay). EatMeal uses A for webhooks; the delivery system already uses B (`outbox` table) for its own events.

**Current state vs design (verified 2026-10-20)**

| # | Issue | Evidence | Severity |
| --- | --- | --- | --- |
| W1 | **Worker dispatches on `payload.type`**, but the stored payload is Paystack's body `{event, data}`; `undefined.split` throws for every event. Should use `payload.event`. | `processWebhookEvent` | Critical (confirm against a real Paystack body) |
| W2 | **Stuck-event sweep is commented out** (`sweepStuckPaystackWebhookEvents`); `getStuckEvents` exists but nothing schedules it. Dual-write gap is open. | `controllers/paystack/index.ts` | High |
| W3 | **No retries configured** on the queue (`attempts` unset → 1 attempt). A transient failure (Paystack verify down, lock held) is permanent. | `paystackQueue.ts` | High |
| W4 | Event id = `data.id` (the transaction id), so two event types for one transaction (`charge.success` then a later `refund.processed` with the same `data.id`) collide and the second is dropped. | `queueWebhookEvent` | Medium |
| W5 | Signature compared with `!==` (not constant-time); missing `rawBody`/header would throw a 500 rather than 401. | `verifyPaystackSignature` | Low |
| W6 | Unknown event types are marked processed silently (fine) but not logged with type. | `processWebhookEvent` | Low |
| W7 | Body limit 10 MB — Paystack bodies are small; lower to 1 MB. | route | Low |

### 3. Requirements & Constraints

**Functional:** WAL-FR-6, 7, 12.

**Non-functional**

| Concern | Target |
| --- | --- |
| Ack latency | p95 < 1 s (one insert + one enqueue) |
| Durability | Event persisted before 200 |
| Dedup | Unique `(event_id)`, proposed `event_id = <event>:<data.id>` |
| Processing retries | 8 attempts, exponential backoff from 5 s (≈ 20 min total) |
| Dual-write gap | Unprocessed events older than 5 min re-enqueued by a sweep every 5 min |
| Retention | `webhook_events` kept 1 year (audit) |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  PS[Paystack] -->|POST raw body + x-paystack-signature| R[webhook route]
  R -->|HMAC SHA512 constant-time| V{valid?}
  V -->|no| X[401]
  V -->|yes| DB[(webhook_events - ON CONFLICT DO NOTHING)]
  DB -->|new row| Q[PaystackWebhookEvents queue - jobId = row id]
  R -->|200| PS
  Q --> WK[worker: processWebhookEvent]
  WK -->|route by event prefix| H[charge handler / transfer handler]
  SW[sweep every 5 min] -->|processed_at IS NULL AND created_at < now-5m| Q
```

#### 5.2 Data model

```
webhook_events
  id uuid, event_id varchar UNIQUE, event_type varchar, payload jsonb, processed_at timestamptz NULL, created_at
  PROPOSED: event_id = `${event}:${data.id}`; partial INDEX (created_at) WHERE processed_at IS NULL
```

`processed_at` is set only after the handler succeeds.

#### 5.3 Interfaces / API

| Method + path | Auth | Request | Response |
| --- | --- | --- | --- |
| `POST /v1/webhook/paystack/callback` | HMAC `x-paystack-signature` | Paystack JSON `{event, data}` | 200 stored or duplicate; 401 bad/missing signature; 500 only if the insert fails (provider will retry) |

Internal job contract: `queue "PaystackWebhookEvents", name "webhookEvent", data { webhookEventId }, jobId = webhookEventId` (dedupes sweep re-enqueues).

Handler routing (proposed): `charge.success`, `charge.failed` → funding processor; `transfer.success|failed|reversed` → payout processor (future); anything else → log type, mark processed.

#### 5.4 Key flows

```mermaid
sequenceDiagram
  participant PS as Paystack
  participant R as Route
  participant DB as Postgres
  participant Q as Redis queue
  participant W as Worker
  PS->>R: POST event
  R->>R: verify HMAC(raw body)
  R->>DB: INSERT webhook_events ON CONFLICT DO NOTHING
  alt inserted
    R->>Q: add job (jobId = row id)
  end
  R-->>PS: 200
  W->>DB: load row (skip if processed_at set)
  W->>W: route by payload.event
  W->>W: handler (refetches from Paystack)
  W->>DB: processed_at = now()
```

Failure path: handler throws → job retried with backoff → after final attempt, job kept in failed set (1,000 most recent) and `critical:` log; row stays unprocessed and the sweep will try again later.

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Forged request | Signature mismatch | — | 401, no write |
| Duplicate delivery | Unique conflict | — | 200, no enqueue |
| Insert ok, enqueue fails (Redis blip) | Row unprocessed | Delayed processing | Sweep re-enqueues |
| Worker crash mid-handler | Job stalled | — | BullMQ stalled-job recovery + idempotent handlers |
| Out-of-order events | — | — | Handlers refetch current state from Paystack |
| DB down at ingestion | Insert error | 500 | Paystack retries delivery |
| Poison event (always throws) | Repeated failures | Retries exhausted | Failed set + critical alert; manual investigation |

### 6. Modules & test plan

| Module | Tests |
| --- | --- |
| `verifyPaystackSignature` | Valid, invalid, missing header, missing raw body; constant-time compare (unit) |
| `queueWebhookEvent` | New → enqueued; duplicate → not enqueued; event id composition (integration) |
| `processWebhookEvent` router | Routes by `event`; unknown type marked processed; already processed skipped (unit with fake handlers) |
| Sweep | Re-enqueues only old unprocessed rows; jobId dedupe (integration) |

### 7. Open questions

1. Move to Variant B (outbox relay) for webhooks too, to remove the dual write entirely?
2. Paystack IP allow-listing in addition to HMAC?
