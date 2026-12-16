# Feature and verification matrix

This document separates implemented source behavior from external configuration and live-provider verification.

| Capability | Status | Notes |
|---|---|---|
| Therapist/client portals and protected routing | Implemented | Separate role sessions and route guards |
| Therapist registration and password recovery | Implemented | Email delivery depends on configured backend provider |
| Invitation-based client registration | Implemented | Client registration is linked to a verified therapist invitation |
| Therapist discovery and enquiries | Implemented | Public profile/directory and enquiry route modules exist |
| Availability and appointment management | Implemented | Transaction support requires replica-set or sharded MongoDB |
| General, SOAP, and DAP clinical notes | Implemented | Private by default; client access is for explicitly shared notes |
| Messaging and notifications | Implemented | Role-separated routes; provider delivery depends on configuration |
| Package purchase, payment verification, invoice, and refund records | Implemented | One-time Razorpay order/payment flow; provider credentials required |
| Therapist Free/Professional/Premium entitlements | Implemented | Feature gates and usage are calculated by backend subscription services |
| Razorpay recurring subscription and reconciliation | Implemented | Provider-backed validation and signed webhook synchronization are implemented |
| Razorpay Test Mode | Exercised by project tests | Automated/mocked tests are not proof of a real checkout or deployed account state |
| Email and WhatsApp delivery | Configuration-dependent | Requires provider credentials, valid sender/template setup, and provider availability |
| Redis-backed rate limiting | Configuration-dependent | Production configuration requires Redis; development can use memory limits |
| Marketplace split payments or therapist bank settlements | Not implemented | Package payment records and analytics do not represent provider payouts |
| Live production payment verification | Not established by automated tests | Must be separately checked in the deployed provider account and environment |

## Documentation and implementation sources

The root README links to the API route index, architecture notes, and test guide. Detailed behavior remains authoritative in the backend route modules, controllers, services, Mongoose models, frontend route declarations, and npm scripts.
