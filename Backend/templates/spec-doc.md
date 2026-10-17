### 1. Summary: 
**Purpose:** The whole spec in concise sentence. Many readers stops here
**What to discusss**: What is being built, the core approach, and the main trade-off accepted 

#### 1.2 Goals & Non-Goals
**Purpose:** The yardstick reviewers measure the design against, and the boundary that locks scope.
**What to discuss:**
  • Goals — specific, verifiable outcomes this work must achieve.
  • Non-goals — things that could reasonably be goals but are explicitly excluded ("multi-currency is out of scope"). Not negated goals like "must not crash".


### 2. Background: 
**Purpose:** The facts a reviewer needs to judge the design. Objective background only, with no reference to the proposed solution.
**What to discusss:** 
- what exists today and how it behaves
- The concrete problem, with evidence (incidents, metrics, user pain).
- Why now — what changes if we wait.
- Link the PRD instead of restating product rationale

**NOTE:** skip this section if there is no existing product to reference


### 3. Requirements & Constraints
**Purpose:** Translate the PRD into engineering terms and add constraints the PRD cannot see.
**What to discuss:**
  • Functional — reference PRD requirements; don't copy them.
  • Non-functional — latency, throughput, availability/SLO, consistency model, durability, data retention. Each with a number.


### 5. Proposed Design
**Purpose:** The core of the spec: the solution and the trade-offs inside it. Go from the big picture to detail.

#### 5.1 Architecture overview
**Purpose:** Show where this fits in the wider system before diving in.
**What to discuss:**
    • System-context diagram: components, data stores, external services, trust boundaries.
    • One paragraph per component on its responsibility.
    • Sync vs async boundaries and why.

[Diagram (Mermaid) + component responsibilities]

#### 5.2 Data model
**Purpose:** Data outlives code, so data decisions are the hardest to reverse.
**What to discuss:**
    • Entities, key fields, relationships, ownership (which service is the source of truth).
    • Indexes and access patterns that justify them.
    • Consistency and transaction boundaries; migration of existing data.
[Schema / ERD + access patterns]

#### 5.3 Interfaces / API
**Purpose:** The contract other teams and clients build against.
**What to discuss:**
  • Endpoints or events: request/response shapes, error model, status codes.
  • Idempotency, pagination, versioning, backward compatibility.
  • Auth requirements per endpoint.

[Endpoint table or schema definitions — signatures only]

#### 5.4 Key flows
**Purpose:** Show how components interact for the flows that matter most.
**What to discuss:**
  • Sequence diagram for each critical path (happy path first, then the main failure path).
  • Where state changes, and what is atomic.
[Sequence diagram per critical flow]

#### 5.5 Failure modes & edge cases
**Purpose:** Where senior specs differ most from junior ones: designing for what goes wrong.
**What to discuss:**
  • What happens when each dependency is slow, down, or returns garbage.
  • Retries, timeouts, idempotency keys, dead-letter handling, duplicate and out-of-order events.
  • Concurrency and race conditions; partial failure and recovery.
  • Blast radius: what degrades, what keeps working.
[Table: failure | detection | impact | mitigation]
