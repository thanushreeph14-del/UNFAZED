# Testing and build guide

Run commands from the application directory. Backend and frontend dependencies are separate and use their respective lockfiles.

## Backend scripts

The following are the actual scripts declared in `unfazed-backend/package.json`:

| Command | Focus |
|---|---|
| `npm run test:clinical-notes` | Clinical note authorization/security checks |
| `npm run test:subscription` | Subscription entitlement integration test |
| `npm run test:analytics` | Therapist analytics service |
| `npm run test:messaging` | Messaging and notification behavior |
| `npm run test:reminders` | Appointment reminder service |
| `npm run test:auth-session` | Authentication/session token security |
| `npm run test:password-reset` | Password reset behavior |
| `npm run test:refund-webhooks` | Refund and webhook event handling |
| `npm run test:razorpay-payments` | Razorpay payment and subscription regression coverage |
| `npm run test:notification-retries` | Notification retry handling |
| `npm run test:security-audit` | Security regression checks |
| `npm run test:public-discovery` | Public therapist discovery |
| `npm run test:appointment-concurrency` | Appointment concurrency |
| `npm run test:rate-limits` | Rate limit behavior |

The `test:clinical-notes`, `test:messaging`, and `test:subscription` scripts exercise a local API and the configured MongoDB and include cleanup paths for synthetic records. They can create test accounts and records, and API rate limits may affect repeated runs. Inspect each script's target configuration and cleanup behavior and use a disposable database before running them; never run them against production or an important local dataset.

Focused examples:

```powershell
cd unfazed-backend
npm ci
npm run test:razorpay-payments
npm run test:refund-webhooks
npm run test:security-audit
npm run test:auth-session
npm run test:password-reset
```

Backend syntax can be checked without connecting to providers or a database:

```powershell
Get-ChildItem -Recurse -Filter *.js |
  Where-Object { $_.FullName -notmatch '\\node_modules\\' } |
  ForEach-Object { node --check $_.FullName }
```

## Frontend lint and production build

```powershell
cd unfazed-frontend
npm ci
npm run lint
npm run build
```

The production output is generated under `unfazed-frontend/dist/` and is ignored by Git.

## Interpreting results

- Run the smallest relevant backend suite for the changed behavior, then run broader checks when needed.
- Razorpay unit/regression suites use test fixtures or mocks; they do not prove a real Checkout, live subscription, or webhook delivery.
- Provider-backed tests require isolated Test Mode credentials and a disposable database.
- Do not print `.env` contents, payment signatures, API keys, webhook secrets, or customer data in test output.
- Record failures accurately; do not describe a suite as passing unless it was run in the current environment.
