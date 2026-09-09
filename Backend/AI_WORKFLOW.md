# Working with AI in this codebase

This describes how AI (Claude Code or any similar tool) should be used on the Backend, based on how the `spec document/` → implementation → review pattern already used for `orders`/`wallet`/`payment` actually played out, and on how senior engineers report using these tools in practice (sources at the bottom).

The short version, converged on across the industry by 2026: **spec → plan → implement → verify → review → commit**, ad-hoc prompting ("vibe coding") without that structure produces code that reads well, passes a glance, and hides real bugs in concurrency, edge cases, and state transitions — exactly the kind of bugs this codebase can't afford in `controllers/orders` and `controllers/paystack`.

## 1. Spec before code, for anything non-trivial

`spec document/*.md` (`order_payment.md`, `wallet_funding.md`, `disbursement.md`, etc.) already is this repo's spec layer — each one is a short engineering contract: scope, data model, the numbered flow, authorization, idempotency, concurrency control, failure/reconciliation, the status machine. This is not incidental documentation; it's the artifact that should exist *before* asking AI (or anyone) to implement a new money-moving or stateful flow.

**Rule of thumb:** if a change is a bug fix or a small addition inside an existing flow, skip straight to implementing. If it introduces a new flow, a new status machine, or touches wallets/ledger/payments, write or update the relevant `spec document/*.md` first — changing a spec costs a paragraph; changing shipped code that got the concurrency model wrong costs an incident.

## 2. `CLAUDE.md` is the persistent context, keep it accurate

`CLAUDE.md` in this directory is what every AI session starts from. It encodes the conventions that were extracted *from this codebase* (entity shape, conditional-update pattern, error-message object, transaction boundaries) rather than generic advice — that's deliberate. When a convention changes (e.g. a new domain gets its own `errors` keys, a new queue is added), update `CLAUDE.md` in the same change, not as an afterthought. A stale `CLAUDE.md` is worse than none — it actively steers the next session into the wrong pattern.

## 3. Implement in small, reviewable steps — not one giant generation

The `payOrder`/`settlePayment` flow in this repo was built exactly this way over a long back-and-forth: entity → controller happy path → idempotency guard → concurrency guard (redlock + conditional update) → error-message centralization → transaction-boundary fix → logging. Each step was a change small enough to `tsc --noEmit` and eyeball in full. That's the pattern to repeat: don't ask for "the whole payments feature" in one shot. Ask for one layer, check it, then the next.

Concretely, after every AI-authored change to a controller, model, or route in this repo:
```bash
npx tsc --noEmit -p Backend/tsconfig.json
```
This is the cheapest, fastest ground-truth check available and should run after every edit, not just at the end.

## 4. Risk-tier the review — this is the part senior engineers actually gate on

Research on how this plays out in practice (see sources) converges on one point: **AI code review is a filter, not a replacement, and the filter's strictness should scale with blast radius.** The specific finding that matters here: AI-generated code produces materially more issues than human-written code, concentrated exactly in *concurrency, edge cases, and state transitions* — which is most of what `controllers/orders` and `controllers/paystack` are.

Apply two tiers in this repo:

- **Low-risk** (a new read-only route, a validation tweak, a log line): a normal review pass is enough — read the diff, run `tsc`, done.
- **High-risk** (anything touching `wallets`, `ledger`, `journals`, `payments`, `wallet_funding`, or a webhook handler): require an explicit, separate adversarial review pass *after* the implementation is "done" — not folded into the same pass that wrote the code. This repo already has the mechanism: the `/code-review` skill, or explicitly asking "review this flow as a senior fintech engineer" the way `payOrder` was reviewed in this session. That review caught a real correctness bug (settlement updates moved outside the transaction, breaking atomicity) that a same-pass review would likely have missed, because the same context that wrote the bug was reviewing it.

The reason this two-pass split matters: a model reviewing its own just-written code inherits the same blind spots it had while writing it. A fresh review pass — ideally after a pause, a different framing ("as a senior fintech engineer, does this meet production money-movement standards"), or a different tool/agent entirely — catches what the generation pass won't.

## 5. Human sign-off stays non-negotiable for a specific list

For this codebase, that list is: anything under `controllers/orders` or `controllers/paystack` that touches money (`payOrder`, `creditWalletFunding`, disbursement when it's built), anything in `models/wallet`, `models/ledger`, `models/journal`, `models/payment`, and any change to `configs/redlock` or transaction boundaries. AI can draft, refactor, and even find bugs in this code — but the merge decision on these paths is a human's, informed by the AI review, not delegated to it.

## 6. How to actually run this loop day to day

1. New flow → check/write the `spec document/*.md` first.
2. Implement one layer at a time; `tsc --noEmit` after each.
3. Once the flow is functionally complete, ask for a dedicated adversarial review scoped to the flow (not "review my last few edits" — name the function/flow explicitly, ask for money-movement/concurrency/security scrutiny specifically if it's high-risk).
4. Fix what the review surfaces, in the same small-step style.
5. Update `CLAUDE.md` if a new convention was established.
6. Human reviews the diff before merge — for the high-risk list in §5, this is mandatory regardless of how clean the AI review came back.

---

Sources: [Spec-Driven Development (SDD): The Definitive 2026 Guide](https://www.thebcms.com/blog/spec-driven-development/) · [Claude Code: Best Practices for Developers](https://community.sap.com/t5/artificial-intelligence-blogs-posts/claude-code-best-practices-for-developers/ba-p/14394164) · [LLM Coding Workflow Best Practices 2026: A Senior Developer's Playbook](https://baeseokjae.github.io/posts/llm-coding-workflow-best-practices-2026/) · [Scaling Code Reviews: Adapting to a Surge in AI-Generated Code](https://engineering.salesforce.com/scaling-code-reviews-adapting-to-a-surge-in-ai-generated-code/) · [AI Code Quality: The Hidden Cost Senior Engineers Pay](https://www.faros.ai/blog/ai-code-quality-senior-engineer-review-burden) · [Orchestrating AI Code Review at scale — Cloudflare Blog](https://blog.cloudflare.com/ai-code-review/)
