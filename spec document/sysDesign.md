                 BRAINSTORM
                    ↓
       ┌───────────────────────┐
       │ Excalidraw / tldraw   │
       │                       │
       │ messy ideas           │
       │ arrows                │
       │ questions             │
       │ alternatives          │
       └───────────┬───────────┘
                   ↓
             DESIGN DECISIONS
                   ↓
              Mermaid
                   ↓
             Pseudocode
                   ↓
              Implementation


1. Clarify the requirements (technically called design requirements): Before designing anything, first understand what you're actually building.
2. Estimate the scale( users, QPS, storage ): understand how big it needs to be.

- Number of users
- Requests per second
- Data generated
- Storage requirements
- Traffic
- Read/write ratio

3. Brainstorm the design approach

## HighLevel Designs (API design, database model, each feature flow)
4. Define the APIs: Now you can answer important questions:

- Who can call this endpoint?
- What authentication does it require?
- What happens if the product doesn't exist?
- What happens if stock is insufficient?
- Is the operation idempotent?
- What status codes are returned?
- What happens if the database is unavailable?

The API design starts exposing problems in the system.

5. Design the data model

## Handle System under heavy load and system recovery
