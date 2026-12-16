# UNFAZED architecture overview

## Components

```mermaid
flowchart TB
    subgraph Browser
        T[Therapist portal]
        C[Client portal]
        UI[React application]
        T --> UI
        C --> UI
    end
    UI -->|HTTP JSON using /api| ROUTES[Express route modules]
    UI <-->|Socket.IO| SOCKET[Socket.IO server]
    ROUTES --> MW[Authentication, origin, CSRF, rate-limit and feature middleware]
    MW --> CTRL[Controllers]
    CTRL --> SVC[Services and provider adapters]
    CTRL --> MODELS[Mongoose models]
    SVC --> MODELS
    MODELS --> DB[(MongoDB)]
    SVC --> RZ[Razorpay]
    RZ -->|Signed raw-body webhook| ROUTES
    SVC --> EMAIL[Email providers]
    SVC --> WA[Optional WhatsApp Cloud API]
    JOBS[Reminder and retry jobs] --> MODELS
    JOBS --> EMAIL
    JOBS --> WA
```

The backend and frontend install independently from their own npm manifests and lockfiles. The frontend's API configuration supplies the `/api` base prefix. Backend route modules are mounted beneath that prefix by `server.js`.

## Backend request path

1. An API request reaches an Express route mounted beneath `/api`.
2. Route middleware applies role authentication, origin/CSRF checks, rate limits, and feature checks as appropriate.
3. A controller validates the request and delegates repeatable operations to a service.
4. Mongoose reads or updates records in MongoDB.
5. Provider-backed operations call Razorpay/email/WhatsApp services. Provider callbacks and webhooks are separately validated on the backend.
6. Controllers return JSON responses; real-time communication is also available through Socket.IO.

## Key data relationships

```mermaid
erDiagram
    THERAPIST ||--o{ CLIENT : manages
    THERAPIST ||--o{ CLIENT_INVITATION : issues
    CLIENT ||--o| CLIENT_ACCOUNT : authenticates
    THERAPIST ||--o{ APPOINTMENT : schedules
    CLIENT ||--o{ APPOINTMENT : attends
    THERAPIST ||--o{ AVAILABILITY : defines
    THERAPIST ||--o{ SESSION_NOTE : writes
    CLIENT ||--o{ SESSION_NOTE : relates_to
    APPOINTMENT o|--o{ SESSION_NOTE : may_link
    THERAPIST ||--o{ PACKAGE : offers
    PACKAGE ||--o{ PACKAGE_PURCHASE : purchased_as
    CLIENT ||--o{ PACKAGE_PURCHASE : makes
    THERAPIST ||--o{ PACKAGE_PURCHASE : receives_record
    PACKAGE_PURCHASE ||--o| INVOICE : billed_by
    THERAPIST ||--o| SUBSCRIPTION : has
    THERAPIST ||--o{ MESSAGE : participates
    CLIENT ||--o{ MESSAGE : participates
```

The diagram is a high-level view of Mongoose references, not a complete schema. Subscription entitlement state and payment history are separate from client package purchase records.

## Payment boundaries

### Client package purchase

The client portal purchase creates a package-purchase record and a Razorpay order. The backend verifies the order-payment signature and retrieves provider payment/order details before treating payment as captured. Successful purchases can produce invoices; refund events update refund records. These are one-time package payments.

### Therapist recurring subscription

The subscription flow creates a Razorpay subscription using the configured tier plan. Checkout signature verification uses subscription-specific identifiers and the API key secret. The backend also validates provider state and uses signed webhook events and a provider-backed reconciliation path to synchronize subscription status and billing history.

Neither flow implements marketplace split settlements or automatic therapist bank payouts.

## Operational requirements

- Appointment transactions require a MongoDB replica set or sharded cluster.
- Razorpay webhook signature checks require the exact raw request body and the backend webhook secret.
- Provider API credentials are server-side only. The frontend receives only public configuration such as the Razorpay Checkout key identifier.
- Email, WhatsApp, and Redis-backed rate limiting are configuration-dependent integrations.
- Configure and validate production services independently; local automated tests are not a substitute for production readiness checks.
