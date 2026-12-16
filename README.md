# UNFAZED

**A therapist practice-management and client wellness platform**

UNFAZED is a full-stack web application that brings therapist and client workflows into one role-based platform. Therapists manage profiles, clients, appointments, clinical notes, packages, payments, subscriptions, and practice reporting. Clients use an invitation-linked portal to access appointments, complete intake and consent information, view notes shared with them, communicate with their therapist, and purchase therapy packages.

> **Payment scope:** Client package purchases and therapist subscriptions are separate Razorpay flows. The application does not implement marketplace split payments or therapist bank settlements.

## Contents

- [Project overview](#project-overview)
- [Problem and objectives](#problem-and-objectives)
- [Implemented features](#implemented-features)
- [Technology stack](#technology-stack)
- [System architecture](#system-architecture)
- [Repository structure](#repository-structure)
- [Application architecture](#application-architecture)
- [Portals and workflows](#portals-and-workflows)
- [Security and integrations](#security-and-integrations)
- [Data model](#data-model)
- [Requirements and local setup](#requirements-and-local-setup)
- [Environment configuration](#environment-configuration)
- [API overview](#api-overview)
- [Testing and builds](#testing-and-builds)
- [Limitations and production readiness](#limitations-and-production-readiness)
- [Future enhancements](#future-enhancements)
- [Contributing](#contributing)
- [Conclusion](#conclusion)

## Project overview

UNFAZED addresses the operational fragmentation of a therapy practice by offering therapist and client portals backed by a Node.js API and MongoDB. The frontend is a React single-page application. The backend is an Express API with role-specific authentication, database models, external-service integrations, and scheduled notification work.

The project is intended as a full-stack academic and demonstration application. Features that depend on third-party configuration (email delivery, WhatsApp, Razorpay, Redis) require credentials and services supplied by the operator.

## Problem and objectives

### Problem statement

Therapists often coordinate client records, session scheduling, clinical documentation, communications, package payments, and practice reporting across separate tools. That separation can make routine workflows harder to track and can leave clients without a consistent self-service experience.

### Objectives

- Provide separate, access-controlled experiences for therapists and clients.
- Support therapist-led client onboarding, availability, appointments, and documentation.
- Give clients a place to view relevant practice information and complete assigned intake and consent workflows.
- Track one-time therapy package purchases independently from therapist recurring subscriptions.
- Provide practical analytics and notifications while keeping service credentials server-side.

## Implemented features

| Area | Implemented capability |
|---|---|
| Therapist portal | Profile, clients, enquiries, appointments, availability, notes, packages, invoices, subscription, analytics |
| Client portal | Invitation-linked registration, appointments, intake, consent, shared notes, packages, messaging, notifications |
| Clinical records | General, SOAP, and DAP note templates; notes can be private or explicitly shared |
| Communications | Therapist/client messaging, in-app notifications, configurable email and WhatsApp appointment notifications |
| Payments | Razorpay order payments for client packages; recurring Razorpay subscriptions for therapist plans |
| Financial records | Package purchase history, refund tracking, invoice generation, and therapist financial reporting |
| Access control | Therapist/client authentication, protected routes, server authorization, subscription entitlements |

See the [feature status matrix](docs/project-documentation/feature-matrix.md) for implementation and verification boundaries.

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, React Router 7, Vite 8, CSS, Recharts, Lucide React |
| Backend | Node.js, Express 5, CommonJS JavaScript |
| Data | MongoDB, Mongoose 9 |
| Authentication | JWT-based access and refresh sessions, role-specific HTTP-only cookies, CSRF/origin protections |
| Real-time transport | Socket.IO |
| Payments | Razorpay Node SDK and Checkout |
| Email | Gmail API OAuth, Resend, or SMTP (configured on the backend) |
| Appointment messaging | Optional WhatsApp Business Cloud API templates |
| Tests and lint | Node.js test runner/scripts, Oxlint |

The frontend package requires Node.js `^20.19.0` or `>=22.12.0` as specified by Vite 8. Use Node.js 22.12 or newer for a straightforward local setup.

## System architecture

```mermaid
flowchart LR
    TH[Therapist browser] --> FE[React and Vite frontend]
    CL[Client browser] --> FE
    FE -->|HTTP JSON /api| API[Express API]
    FE <-->|Socket.IO| API
    API --> DB[(MongoDB)]
    API -->|Orders and subscriptions| RP[Razorpay]
    RP -->|Signed webhook events| API
    API -->|Configured provider| MAIL[Email provider]
    API -->|Optional templates| WA[WhatsApp Business API]
    API --> JOBS[Reminder and notification retry jobs]
    JOBS --> DB
```

The frontend uses `VITE_API_BASE_URL` as its API root (default: `/api`). Vite proxies same-origin `/api` requests to `http://localhost:5000`; the server mounts route modules under `/api`, and individual services append only their route paths. See [architecture notes](docs/architecture/overview.md) for request flows and data relationships.

## Repository structure

```text
UNFAZED/
├── README.md
├── .gitattributes
├── .gitignore
├── docs/
│   ├── architecture/
│   │   └── overview.md
│   ├── api/
│   │   └── README.md
│   ├── testing/
│   │   └── README.md
│   └── project-documentation/
│       └── feature-matrix.md
├── unfazed-backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   ├── services/
│   ├── utils/
│   ├── .env.example
│   ├── package.json
│   ├── package-lock.json
│   └── server.js
└── unfazed-frontend/
    ├── public/
    ├── src/
    │   ├── assets/
    │   ├── components/
    │   ├── config/
    │   ├── context/
    │   ├── hooks/
    │   ├── pages/
    │   ├── routing/
    │   └── services/
    ├── .env.example
    ├── package.json
    ├── package-lock.json
    ├── index.html
    └── vite.config.js
```

The backend and frontend have independent manifests and lockfiles; there is no root npm workspace. Install and run each application from its own directory. Generated `node_modules`, build output, and environment files are intentionally excluded from Git.

## Application architecture

### Backend

The backend follows an Express route/controller/service/model organization:

- `routes/` defines HTTP methods, paths, and middleware.
- `controllers/` validates requests, coordinates operations, and formats API responses.
- `services/` contains reusable business and provider-integration logic.
- `models/` defines Mongoose collections and relationships.
- `middleware/` handles authentication, authorization, CSRF/origin checks, rate limits, and feature gates.
- `config/` contains provider clients and subscription tier/feature definitions.
- `scripts/` contains focused test and maintenance scripts.

The server initializes Socket.IO, rate limiters, MongoDB, email-provider checks, and the reminder scheduler during startup. The API mounts include authentication, therapist discovery, client portal, appointments, packages, subscription, analytics, messaging, notifications, invoices, and Razorpay webhook/payment routes.

### Frontend and routing

The Vite application uses React Router and lazy-loaded pages. `AuthContext` restores therapist and client sessions separately, and role-specific route guards protect each portal. API calls are centralized in frontend services and use the configured `/api` base URL.

Representative routes include:

| Portal | Frontend paths |
|---|---|
| Entry and discovery | `/`, `/find-a-therapist`, `/therapist/:therapistId` |
| Therapist access | `/register`, `/login`, `/forgot-password`, `/reset-password` |
| Therapist workspace | `/dashboard`, `/clients`, `/appointments`, `/enquiries`, `/packages`, `/subscription` |
| Therapist records and reporting | `/clients/:id/notes`, `/clients/:id/intake`, `/payment-history`, `/analytics`, `/invoices` |
| Client access | `/client-invitation/:token`, `/client-register/:token`, `/client-login`, `/client-forgot-password`, `/client-reset-password` |
| Client workspace | `/client-dashboard`, `/client-appointments`, `/client-intake`, `/client-consent`, `/client-packages`, `/client-notes`, `/client-messages`, `/client-notifications` |

## Portals and workflows

### Therapist portal

Therapists can maintain their profile and public listing, respond to enquiries, manage clients, configure availability, schedule and update appointments, record notes, configure therapy packages, inspect package payment history and invoices, review financial analytics, manage notifications, and view subscription entitlements.

### Client portal

Clients can sign in to their linked account, view appointments and available packages, submit intake and consent information, see notes the therapist has explicitly shared, exchange messages, review package purchases, and manage notifications. Private therapist notes are not exposed in the client notes endpoint.

### Invitation-based client registration

Therapist-created invitations are verified before client registration. The client registration API is role-specific and rate-limited; it is not an unrestricted public client sign-up flow. Invitation links are delivered through the configured workflow and should be treated as private.

### Availability and appointments

Therapists maintain availability and manage appointment creation, rescheduling, and status changes. Appointment scheduling uses MongoDB transactions to protect against conflicting updates, so the MongoDB deployment must support transactions (a replica set or sharded cluster). Clients can view their appointment information in the client portal.

### Clinical notes

Therapists can create general, SOAP, and DAP notes linked to a client and optionally an appointment. Notes have a private/shared visibility setting; sharing is an explicit action. Access is enforced by backend ownership checks and the client portal only lists shared notes.

### Messaging and notifications

Therapist/client message routes are separated by role. Socket.IO supports real-time transport. Notification APIs provide inbox, unread-count, read, and delete operations; therapists also have notification settings and delivery history. Appointment reminders and retryable notification delivery are configurable backend jobs.

### Therapist analytics and financial reporting

The backend exposes a dashboard analytics endpoint and package-purchase financial reporting. Subscription feature gates determine access to selected analytics and enhanced client-management capabilities. Financial reporting describes application-recorded package transactions; it is not a bank settlement or marketplace payout system.

### Client therapy-package payment workflow

1. A therapist configures a package.
2. A signed-in client requests a purchase through the client portal.
3. The backend creates or reuses a Razorpay **order** using the saved package price.
4. The client completes Razorpay Checkout.
5. The client submits Checkout identifiers and signature to the backend.
6. The backend verifies the order-payment signature and provider payment details before marking the purchase paid and generating an invoice.
7. Refund provider events update the purchase refund history.

This is a one-time package purchase flow. Do not confuse it with recurring therapist billing.

### UNFAZED therapist subscription workflow

Therapists can choose Free, Professional, or Premium. Professional and Premium are monthly Razorpay recurring subscriptions (the tier configuration currently defines ₹499 and ₹999 respectively). The backend validates the configured plan, creates the provider subscription, verifies Checkout using subscription-specific identifiers and the API key secret, and synchronizes subscription events through a signed webhook. An authenticated reconciliation route can fetch and validate an existing provider subscription and its paid invoices before synchronizing local state.

Free and paid tiers affect feature entitlements and active-client capacity. Subscription status is read from the backend; frontend callback data alone does not grant paid access. Razorpay has been exercised in Test Mode by the project, but this documentation does not assert that a live checkout or any particular deployed account has been verified.

### Razorpay integration and webhook verification

The two Razorpay flows use different identifiers and verification steps:

| Flow | Provider object | Verification |
|---|---|---|
| Client package | Razorpay order and payment | Order-payment signature, then provider-side payment/order checks |
| Therapist subscription | Razorpay recurring subscription and payment | Subscription Checkout signature, provider subscription/payment/invoice validation, and signed lifecycle webhooks |

The webhook route is mounted at `/api/razorpay/webhook`. The server retains the raw request body for HMAC verification, uses the configured backend webhook secret, and routes client payment/refund and therapist subscription events separately. Provider keys and webhook secrets belong only in the backend environment. See the [API route reference](docs/api/README.md).

## Security and integrations

- Therapist and client authentication and authorization use separate roles and protected route groups.
- Access and refresh session handling uses JWTs and role-specific cookies; refresh and logout operations require CSRF/origin protections.
- Registration, login, password reset, public enquiries, and invitation verification have rate-limit policies.
- API origin/CORS checks, server-side validation, ownership checks, subscription feature gates, and webhook signature verification are enforced in backend code.
- Successful therapist and client sign-ins send a security notification through the existing email service. Password reset email can use Gmail OAuth, Resend, or SMTP according to backend configuration. Provider credentials and reset-token values must never be placed in frontend variables.
- Optional WhatsApp appointment messages use configured WhatsApp Business Cloud API templates. Email/WhatsApp delivery depends on external provider setup.
- Razorpay API secrets and webhook secrets are server-only. `VITE_RAZORPAY_KEY_ID` is a public Checkout key identifier, not a secret.

UNFAZED handles sensitive therapy and client information. A deployment must undergo its own privacy, security, retention, and legal/compliance review; the project does not claim certification or regulatory compliance.

## Data model

Core Mongoose models include:

| Model | Purpose and key relationships |
|---|---|
| `Therapist` | Therapist profile and account owner for practice records |
| `Client` / `ClientAccount` | Therapist-linked client record and client login account |
| `ClientInvitation` | Invitation linking a therapist to client onboarding |
| `Appointment` / `Availability` | Therapist scheduling and appointment records |
| `SessionNote` | Therapist/client note, optional appointment reference, visibility and template |
| `ClientIntake` / consent records | Client-provided intake and consent state |
| `Package` / `ClientPackagePurchase` | Therapist offering and client purchase snapshot, payment, and refund details |
| `Invoice` | Invoice associated with a client package purchase, therapist, and client |
| `Subscription` | One therapist's tier, status, entitlements, Razorpay references, and billing history |
| `Enquiry` | Public enquiry associated with a therapist |
| `Message` / `Notification` | Role-scoped communication and notification records |
| `AuthSession` | Refresh-session and session-revocation state |

MongoDB transactions are required for appointment scheduling operations. For the complete architecture and flow diagram, see [architecture overview](docs/architecture/overview.md).

## Requirements and local setup

### Requirements

- Node.js 22.12+ (or 20.19+).
- npm, using each application's committed `package-lock.json`.
- MongoDB configured as a replica set (or a sharded cluster) for transaction-dependent appointment operations.
- Optional provider accounts/credentials for email, WhatsApp, and Razorpay features.

### 1. Configure and start the backend

In a terminal:

```powershell
cd unfazed-backend
Copy-Item .env.example .env  # only if you do not already have a local .env
npm ci
npm run dev
```

Keep the existing `.env` if one is already configured; never overwrite it with the example. Set `MONGO_URI` to a local transaction-capable MongoDB deployment. The default example uses port `5000`; `/api/health` is the health endpoint.

### 2. Configure and start the frontend

In a second terminal:

```powershell
cd unfazed-frontend
Copy-Item .env.example .env  # only if you do not already have a local .env
npm ci
npm run dev
```

The Vite development server normally runs on port `5173`. The frontend uses `/api` as a same-origin API base, and Vite proxies API requests to `http://localhost:5000`. Open the URL printed by Vite.

### Test password reset from a phone

Use one temporary ngrok HTTPS tunnel to the Vite frontend:

- Public origin: `https://collected-ivy-recess.ngrok-free.dev`
- Tunnel destination: `http://localhost:5173`

Vite proxies `/api` to the local backend at `http://localhost:5000` and proxies
Socket.IO's `/socket.io` websocket path to the same backend. No backend tunnel
is needed. Set `FRONTEND_URL` to the public frontend origin and include that
origin plus `http://localhost:5173` in `CORS_ALLOWED_ORIGINS`. Set
`VITE_API_BASE_URL=/api` and `VITE_ALLOWED_HOSTS` to the exact tunnel hostname
without scheme or path.

Restart the backend and Vite after changing these values, and keep the tunnel
running until the reset email link is opened and submitted. Reset emails use the
public origin for both therapist and client routes. Localhost remains allowed
for normal local development; private LAN/IP origins are not accepted for
reset-email links.

### MongoDB transaction support

For local development, configure MongoDB as a replica set and initialize that replica set using the MongoDB tools for your installation. A standalone `mongod` does not support the multi-document transactions used by appointment scheduling. Do not point test scripts at a production database.

## Environment configuration

Actual `.env` files are local-only and ignored by Git. Safe templates contain variable names and placeholders, not credentials.

| Application | Variables | Purpose |
|---|---|---|
| Backend core | `NODE_ENV`, `PORT`, `MONGO_URI`, `JWT_SECRET`, `AUTH_ACCESS_TOKEN_TTL_SECONDS`, `AUTH_REFRESH_TOKEN_TTL_DAYS`, `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE`, `AUTH_COOKIE_SAME_SITE` | Runtime, database, and session configuration |
| Backend web/security | `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, `TRUSTED_PROXY_IPS`, `RATE_LIMIT_*`, `RATE_LIMIT_REDIS_*` | Frontend origin, proxy trust, and request limiting |
| Backend Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_PROFESSIONAL_ID`, `RAZORPAY_PLAN_PREMIUM_ID` | Client orders, subscriptions, and webhook verification |
| Backend email | `GOOGLE_OAUTH_*`, `GMAIL_REFRESH_TOKEN`, `RESEND_API_KEY`, `EMAIL_FROM`, `SMTP_*` | Password reset and notification email delivery |
| Backend WhatsApp | `WHATSAPP_*` | Optional appointment templates |
| Backend jobs | `DISABLE_SESSION_REMINDER_SCHEDULER`, `NOTIFICATION_RETRY_*`, `NOTIFICATION_DELIVERY_CLAIM_LEASE_MS` | Reminder and notification retry behavior |
| Backend test-only | `ENABLE_TEST_SUBSCRIPTION_CHANGES`, `SUBSCRIPTION_TEST_KEY` | Guarded test-tier operations; keep disabled outside isolated testing |
| Frontend | `VITE_API_BASE_URL`, `VITE_ALLOWED_HOSTS`, `VITE_RAZORPAY_KEY_ID` | API URL, allowed Vite tunnel hosts, and public Razorpay Checkout key identifier |

The backend example documents additional per-action rate-limit settings and provider setup details. Never copy backend secrets into frontend environment variables or commit a real `.env`.

## API overview

All API paths are mounted below `/api`. The main route groups are:

| Area | Route groups |
|---|---|
| Health and authentication | `/api/health`, `/api/auth`, `/api/client-auth` |
| Therapist profiles and enquiries | `/api/therapists`, `/api/enquiries`, `/api/therapist-consent` |
| Scheduling and clinical records | `/api/availability`, `/api/appointments`, `/api/session-notes` |
| Client access and records | `/api/clients`, `/api/client-intake`, `/api/client-invitations`, `/api/client-portal`, `/api/client-portal/consent` |
| Packages and payments | `/api/packages`, `/api/client-package-purchases`, `/api/razorpay`, `/api/razorpay/webhook`, `/api/invoices` |
| Practice operations | `/api/subscription`, `/api/analytics`, `/api/messages`, `/api/notifications` |
| Email OAuth | `/api/email/google` |

The [API reference](docs/api/README.md) lists implemented methods and route paths by role. It is an index of the current route modules, not a substitute for request validation and response contracts in the code.

## Testing and builds

Run commands from the corresponding application directory:

```powershell
# Backend examples
npm run test:razorpay-payments
npm run test:refund-webhooks
npm run test:security-audit
npm run test:auth-session
npm run test:password-reset

# Frontend
npm run lint
npm run build
```

Backend package scripts also cover clinical notes, subscription entitlements, analytics, messaging, reminders, notification retries, public discovery, appointment concurrency, and rate limits. See [testing documentation](docs/testing/README.md) for the full script list and the caution around integration tests. Razorpay automated tests use test fixtures/mocks; passing them is not proof of a real provider checkout.

The production frontend build is written to `unfazed-frontend/dist/`. No root-level `npm install` or `npm run` command is configured.

## Limitations and production readiness

- Razorpay integrations have been tested in Test Mode; production credentials, live plan configuration, live webhook delivery, and production checkout must be independently validated.
- Payment availability depends on correct backend provider credentials, configured plans, webhook URL/secret, and external provider status.
- Email and WhatsApp delivery are optional integrations and are unavailable until their provider configuration is complete.
- Appointment transactions require MongoDB replica-set or sharded-cluster support.
- Automated tests do not replace end-to-end testing against isolated services or payment-provider environments.
- The project does not implement marketplace split payments, therapist bank settlements, or a payout ledger.
- Before production, configure HTTPS, secure secrets management, database backup/restore, monitoring, log retention/redaction, access review, and privacy/compliance controls appropriate to the deployment.

## Future enhancements

Potential follow-up work, not represented as current functionality:

- Add deployment automation and reproducible local service orchestration.
- Expand accessibility and end-to-end browser coverage.
- Add operational dashboards for provider/webhook delivery and reconciliation.
- Define retention/export workflows and complete an independent privacy/security review.
- Add production settlement/payout functionality only if the product requirements and provider architecture support it.

## Contributing

1. Work within `unfazed-backend/` or `unfazed-frontend/`; each application has its own lockfile.
2. Keep actual environment files, credentials, customer data, and payment identifiers out of commits and documentation.
3. Preserve the separation between package orders and therapist subscriptions.
4. Add focused regression tests for behavior changes and run the relevant application scripts.
5. Review `git status` before staging to avoid including pre-existing unrelated changes.

## Conclusion

UNFAZED combines therapist practice operations, client self-service, clinical documentation, communication, and two distinct payment workflows in one maintainable full-stack application. The source and documentation are organized for independent setup, review, and testing while keeping provider credentials and local configuration outside version control.
