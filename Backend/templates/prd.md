## 1. Problem Statement
**Purpose:** Defines the user or business problem worth solving, independent of any solution.
**What to discuss:**
    • Who has the problem and how it shows up today.
    • The solution to the problem, from the user's perspective.


2. Target Users
**Purpose:** Makes clear whose needs win when trade-offs arise. 
**What to discuss:**
    • Primary and secondary personas or segments.
    • Their context, constraints and current workarounds.
    • A list of user stories. Each user story
should be in the format of: `As an <actor>, I want a <feature>, so that <benefit>`

[Persona | need | current workaround]


3. Goals & Success Metrics
**Purpose:** Defines what success means, so the launch can be evaluated objectively.
**What to discuss:**
    • Business and user goals.
    • Metric, baseline, target and time frame for each.
    • Guardrail metrics that must not get worse.
[Goal | metric | baseline → target | by when]


4. Scope & Non-Goals
**Purpose:** Locks the boundary of the release.
**What to discuss:**
    • What is in this release.
    • What is explicitly out, and whether it's "never" or "later".
In scope:
[ ]
Out of scope:
[ ]


5. User Stories 
**Purpose:** Describes behaviour from the user's point of view.
**What to discuss:**
    • "As a [user], I want [feature] so that [outcome]."
    • Key journeys end to end, including unhappy paths (errors, empty states, cancellations).
[Story list or journey descriptions]


6. Functional Requirements
**Purpose:** The testable list of what the product must do. It is the main input to the design spec.
**What to discuss:**
    • Give each requirement an ID (FR-1, FR-2…) so the design spec can reference it.
    • Priority: must / should / could.
    • Acceptance criteria for each (Given / When / Then works well).
    • Describe behaviour, not implementation.
[ID | requirement | priority | acceptance criteria]


7. Non-functional Expectations
**Purpose:** Product-level quality expectations, which engineering turns into numbers.
**What to discuss:**
    • Responsiveness, availability, scale expectations, supported platforms.
    • Security, privacy, compliance and accessibility needs.
    • Can be qualitative here ("checkout feels instant"); the design spec quantifies it.
[Expectation | why it matters to users]


8. UX & Design
**Purpose:** Links the experience the requirements describe.
**What to discuss:**
    • Wireframes or mockups and user flows.
    • Content, empty and error states.
[Links to designs / flows]


9. Assumptions, Dependencies & Constraints
**Purpose:** Surfaces what the plan relies on.
**What to discuss:**
    • Assumptions about users or the market that still need validation.
    • Dependencies on other teams, vendors, legal or partners.
    • Fixed constraints: deadline, budget, regulation.
[Item | type | owner]


10. Risks & Open Questions
**Purpose:** Makes product uncertainty visible early.
**What to discuss:**
    • Adoption, business and operational risks with mitigations.
    • Open questions with an owner and a date.
[Risk/question | owner | status]


11. Release Plan
**Purpose:** How the feature reaches users and how launch is measured.
**What to discuss:**
    • Phases (Pre-Alpha, Alpha, Beta, GA) and who gets what when.
    • Launch criteria and go/no-go owner.
    • Support, docs and communication needs.
[Phase | audience | criteria | date]
