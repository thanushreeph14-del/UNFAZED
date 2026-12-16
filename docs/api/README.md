# API route reference

API routes are mounted below `/api`; the server also provides a root `GET /` health response. This index is based on the current Express route modules; authentication, request validation, and feature requirements remain defined in route middleware and controllers.

## Health and authentication

| Method | Path | Access / purpose |
|---|---|---|
| GET | `/` | Server root health response |
| GET | `/api/health` | API health response |
| POST | `/api/auth/register` | Therapist registration |
| POST | `/api/auth/login` | Therapist login |
| POST | `/api/auth/forgot-password` | Therapist reset request |
| POST | `/api/auth/reset-password` | Therapist reset submission |
| POST | `/api/auth/csrf` | Therapist CSRF/session bootstrap |
| POST | `/api/auth/refresh` | Therapist session refresh |
| POST | `/api/auth/logout` | Therapist logout |
| POST | `/api/auth/logout-all` | Revoke therapist sessions |
| POST | `/api/client-auth/register` | Invitation-based client registration |
| POST | `/api/client-auth/login` | Client login |
| POST | `/api/client-auth/forgot-password` | Client reset request |
| POST | `/api/client-auth/reset-password` | Client reset submission |
| POST | `/api/client-auth/csrf` | Client CSRF/session bootstrap |
| POST | `/api/client-auth/refresh` | Client session refresh |
| POST | `/api/client-auth/logout` | Client logout |
| POST | `/api/client-auth/logout-all` | Revoke client sessions |

## Profiles, discovery, enquiries, and onboarding

| Method | Path | Access / purpose |
|---|---|---|
| GET | `/api/therapists/me` | Authenticated therapist profile |
| PUT | `/api/therapists/me` | Update therapist profile |
| GET | `/api/therapists/public` | Public therapist directory |
| GET | `/api/therapists/public/:slug` | Public therapist profile |
| POST | `/api/enquiries/:slug` | Public enquiry to a therapist |
| GET | `/api/enquiries/my-enquiries` | Therapist enquiry list |
| PATCH | `/api/enquiries/:id/status` | Update enquiry status |
| POST | `/api/client-invitations` | Therapist creates client invitation |
| GET | `/api/client-invitations/verify/:token` | Verify invitation |
| GET | `/api/clients` | Therapist's clients |
| POST | `/api/clients` | Add client |
| PUT | `/api/clients/:id` | Update client |
| DELETE | `/api/clients/:id` | Remove client |
| GET | `/api/client-intake/:clientId` | Therapist reads client intake |
| PUT | `/api/client-intake/:clientId` | Save client intake |
| GET | `/api/therapist-consent/:clientId` | Therapist reads client consent |
| GET | `/api/client-portal/consent` | Client reads consent information |
| POST | `/api/client-portal/consent/accept` | Client accepts consent |
| POST | `/api/client-portal/consent/withdraw` | Client withdraws consent |
| GET | `/api/email/google/oauth/start` | Start configured Gmail OAuth |
| GET | `/api/email/google/oauth/callback` | Complete configured Gmail OAuth |

## Scheduling and clinical documentation

| Method | Path | Access / purpose |
|---|---|---|
| GET | `/api/availability` | Therapist reads availability |
| PUT | `/api/availability` | Therapist updates availability |
| GET | `/api/appointments` | Therapist appointment list |
| POST | `/api/appointments` | Create appointment |
| PATCH | `/api/appointments/:id/status` | Update appointment status |
| PUT | `/api/appointments/:id` | Reschedule appointment |
| POST | `/api/session-notes` | Create clinical note |
| GET | `/api/session-notes/client/:clientId` | Therapist lists notes for client |
| GET | `/api/session-notes/:noteId` | Read note |
| PUT | `/api/session-notes/:noteId` | Update note |
| PATCH | `/api/session-notes/:noteId/share` | Explicitly share note |
| DELETE | `/api/session-notes/:noteId` | Delete note |

## Client portal, packages, and payments

| Method | Path | Access / purpose |
|---|---|---|
| GET | `/api/client-portal/profile` | Client profile |
| GET | `/api/client-portal/appointments` | Client appointments |
| GET | `/api/client-portal/intake` | Client's own intake |
| GET | `/api/client-portal/packages` | Packages available to client |
| GET | `/api/client-portal/notes` | Notes explicitly shared with client |
| POST | `/api/client-portal/package-purchases` | Start a package purchase request |
| GET | `/api/client-portal/package-purchases` | Client package-purchase history |
| POST | `/api/packages` | Therapist creates package |
| GET | `/api/packages` | Therapist lists packages |
| PUT | `/api/packages/:packageId` | Therapist updates package |
| DELETE | `/api/packages/:packageId` | Therapist deletes package |
| POST | `/api/razorpay/create-order` | Create/reuse client package payment order |
| POST | `/api/razorpay/verify-payment` | Verify client order payment |
| GET | `/api/client-package-purchases` | Client purchase history |
| GET | `/api/client-package-purchases/therapist-history` | Therapist package-purchase history |
| GET | `/api/client-package-purchases/therapist-analytics` | Therapist package financial analytics |
| GET | `/api/invoices` | Therapist invoices |
| POST | `/api/invoices/recover/:purchaseId` | Recover eligible missing invoice |
| GET | `/api/invoices/:invoiceId/download` | Download invoice PDF |
| GET | `/api/invoices/:invoiceId` | Read invoice |

## Subscriptions, analytics, messaging, and notifications

| Method | Path | Access / purpose |
|---|---|---|
| GET | `/api/subscription` | Current therapist subscription |
| GET | `/api/subscription/tiers` | Available tier definitions |
| GET | `/api/subscription/usage` | Subscription usage |
| GET | `/api/subscription/features` | Entitlements/features |
| GET | `/api/subscription/financial-summary` | Feature-gated financial summary |
| POST | `/api/subscription/razorpay/create` | Create/reuse recurring subscription |
| POST | `/api/subscription/razorpay/verify` | Verify Checkout subscription payment |
| POST | `/api/subscription/razorpay/reconcile` | Provider-backed reconciliation |
| POST | `/api/subscription/cancel` | Cancel/request cancellation |
| POST | `/api/subscription/test-tier` | Guarded test-only tier change |
| GET | `/api/analytics/dashboard` | Therapist dashboard analytics |
| GET | `/api/messages/therapist/conversations` | Therapist conversations |
| GET / POST | `/api/messages/therapist/:clientId` | Read or send therapist/client messages |
| PATCH | `/api/messages/therapist/:clientId/read` | Mark therapist conversation read |
| GET | `/api/messages/client/conversations` | Client conversations |
| GET / POST | `/api/messages/client` | Read or send client messages |
| PATCH | `/api/messages/client/read` | Mark client conversation read |
| GET | `/api/notifications/therapist` and `/api/notifications/client` | Role-specific notification list |
| GET | `/api/notifications/therapist/unread-count` and `/api/notifications/client/unread-count` | Unread count |
| PATCH | `/api/notifications/therapist/read-all` and `/api/notifications/client/read-all` | Mark all read |
| PATCH | `/api/notifications/therapist/:notificationId/read` and `/api/notifications/client/:notificationId/read` | Mark one read |
| DELETE | `/api/notifications/therapist/:notificationId` and `/api/notifications/client/:notificationId` | Delete one notification |
| GET / PUT | `/api/notifications/therapist/settings` | Therapist notification settings |
| GET | `/api/notifications/therapist/delivery-history` | Therapist delivery history |

The notification route groups are mounted at `/api/notifications/therapist` and `/api/notifications/client`; each has its own role-specific middleware.

## Razorpay webhook

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/razorpay/webhook` | Verify raw-body signature and process supported payment, refund, and subscription events |

The webhook secret is configured only in the backend. Do not use frontend-supplied state as a substitute for provider verification. Client package payments and therapist subscriptions use separate verification and record flows.
