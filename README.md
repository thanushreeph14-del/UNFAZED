# UNFAZED
### Therapist Practice Management & Client Wellness Platform

**A Full-Stack Web Application | React · Node.js · Express · MongoDB**

UNFAZED is a full-stack therapist practice-management and client wellness platform designed to bring essential therapy practice operations into one secure, role-based application.

The platform provides dedicated portals for therapists and clients, supporting appointment scheduling, client management, clinical documentation, communication, therapy packages, payment processing, subscriptions, and practice analytics.

The application has been deployed with publicly accessible frontend and backend services, and the therapist and client portals have been opened and checked on the deployed application.

---

## Table of Contents

1. Project Overview
2. Problem Statement
3. Project Objectives
4. Key Features
5. Technology Stack
6. System Architecture
7. Application Modules
8. User Workflows
9. Security Implementation
10. Payment Integration
11. Database Design
12. Deployment
13. Installation and Local Setup
14. Environment Configuration
15. Testing and Verification
16. Project Limitations
17. Future Enhancements
18. Conclusion

---

## 1. Project Overview

UNFAZED is designed to simplify the administrative and operational activities involved in managing a therapy practice.

Traditionally, therapists may use separate applications for managing appointments, maintaining client records, recording session notes, communicating with clients, handling payments, and reviewing financial information.

UNFAZED brings these workflows together through two dedicated portals:

- **Therapist Portal:** Provides tools for managing the therapy practice, clients, appointments, clinical notes, packages, payments, subscriptions, and analytics.
- **Client Portal:** Allows registered clients to access appointments, complete intake and consent forms, view therapist-shared notes, communicate with their therapist, and purchase therapy packages.

The application follows a role-based architecture with a React frontend, Node.js and Express backend, and MongoDB database.

## 2. Problem Statement

Managing a therapy practice involves multiple activities, including client onboarding, appointment scheduling, clinical documentation, communication, payment tracking, and financial reporting.

When these activities are handled through disconnected systems, it becomes difficult to maintain consistent records and coordinate routine workflows.

UNFAZED addresses this problem by providing a centralized platform that connects therapist operations with client self-service functionality.

## 3. Project Objectives

- Develop separate and secure portals for therapists and clients.
- Simplify therapist-led client onboarding through invitation-based registration.
- Provide appointment scheduling and availability management.
- Support structured clinical documentation.
- Enable secure therapist-client communication.
- Integrate online therapy package payments.
- Support recurring therapist subscription plans.
- Generate invoices and maintain financial records.
- Provide practice analytics and notification management.
- Implement role-based authorization and secure authentication.

## 4. Key Features

### Therapist Portal

- Therapist registration, login, and profile management.
- Dashboard with practice statistics.
- Client management and client profiles.
- Enquiry management.
- Appointment scheduling and availability management.
- Clinical session notes using General, SOAP, and DAP formats.
- Private and therapist-shared clinical notes.
- Therapy package creation and management.
- Client package purchase history.
- Invoice generation and invoice history.
- Razorpay subscription management.
- Financial analytics.
- Messaging and notifications.

### Client Portal

- Invitation-based client registration.
- Secure client login and authentication.
- Client dashboard.
- Appointment viewing.
- Intake form submission.
- Consent management.
- Access to notes explicitly shared by the therapist.
- Therapist-client messaging.
- Therapy package browsing and purchasing.
- Package purchase history.
- Notifications.

### Security and Authentication

- Separate therapist and client authentication.
- JWT-based access and refresh sessions.
- HTTP-only role-specific authentication cookies.
- Protected frontend routes.
- Backend role-based authorization.
- CSRF and origin protections.
- Rate limiting for sensitive endpoints.
- Server-side request validation.
- Secure payment signature verification.

### Payment and Financial Management

- Razorpay integration for client package purchases.
- Recurring Razorpay subscriptions for therapists.
- Payment verification.
- Refund tracking.
- Invoice generation.
- Package purchase reporting.
- Subscription entitlement management.

---

## 5. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, React Router 7 |
| Build Tool | Vite 8 |
| Styling | CSS |
| Charts | Recharts |
| Icons | Lucide React |
| Backend | Node.js, Express 5 |
| Database | MongoDB |
| ODM | Mongoose 9 |
| Authentication | JWT, HTTP-only Cookies |
| Real-time Communication | Socket.IO |
| Payment Gateway | Razorpay |
| Email Integration | Gmail API OAuth, Resend, SMTP |
| Testing | Node.js Test Runner |
| Code Quality | Oxlint |
| Deployment | Vercel (Frontend), Render (Backend) |

## 6. System Architecture

UNFAZED follows a client-server architecture.

The frontend communicates with the backend through REST APIs. The backend handles authentication, authorization, business logic, database operations, and external integrations.

### Architecture Flow

```text
             USERS
               |
       -------------------
       |                 |
  THERAPIST           CLIENT
    PORTAL             PORTAL
       |                 |
       -------------------
               |
        REACT FRONTEND
          (VITE)
               |
          REST API
               |
       NODE.JS + EXPRESS
               |
     -----------------------
     |          |          |
 Authentication Services  API
     |          |          |
     -----------------------
               |
          MONGODB
               |
       ----------------
       |       |      |
    Razorpay Email Socket.IO
```

### Backend Architecture

The backend follows a modular structure:

- **Routes:** Define API endpoints and middleware.
- **Controllers:** Handle incoming requests and responses.
- **Services:** Implement business logic and integrations.
- **Models:** Define MongoDB collections and relationships.
- **Middleware:** Handle authentication, authorization, security, and rate limiting.
- **Config:** Manage application and external-service configuration.
- **Scripts:** Provide testing and maintenance utilities.

### Frontend Architecture

The frontend uses React and React Router.

Major architectural components include:

- Context-based authentication management.
- Role-specific protected routes.
- Lazy-loaded application pages.
- Centralized API service configuration.
- Reusable UI components.
- Separate therapist and client workflows.

---

## 7. Application Modules

| Module | Description |
|---|---|
| Authentication | Therapist and client registration, login, and session management |
| Dashboard | Practice and client overview |
| Client Management | Client profiles and records |
| Enquiries | Public enquiry handling |
| Appointments | Scheduling, availability, and appointment management |
| Clinical Notes | General, SOAP, and DAP documentation |
| Intake and Consent | Client information and consent workflows |
| Packages | Therapy package configuration and purchasing |
| Payments | Razorpay payment processing |
| Subscriptions | Therapist subscription plans |
| Invoices | Invoice creation and history |
| Analytics | Practice and financial reporting |
| Messaging | Therapist-client communication |
| Notifications | In-app notifications and delivery management |

## 8. User Workflows

### Therapist Workflow

1. Register or log in to the therapist portal.
2. Access the therapist dashboard.
3. Manage therapist profile and practice information.
4. Review client enquiries.
5. Invite clients to the platform.
6. Manage client records.
7. Configure availability and appointments.
8. Record clinical session notes.
9. Create therapy packages.
10. Review payments, invoices, and analytics.
11. Manage subscription plans and notifications.

### Client Workflow

1. Receive an invitation from a therapist.
2. Complete invitation-linked registration.
3. Log in to the client portal.
4. View appointments.
5. Complete intake and consent information.
6. Access notes shared by the therapist.
7. Communicate with the therapist.
8. Browse available therapy packages.
9. Purchase packages through Razorpay.
10. Review package purchase information and notifications.

Client registration is invitation-based. UNFAZED does not provide unrestricted public client account creation.

---

## 9. Security Implementation

Security is an important part of the UNFAZED architecture because the application handles sensitive therapy-related information.

Implemented security mechanisms include:

- Role-specific authentication and authorization.
- JWT-based access and refresh sessions.
- HTTP-only authentication cookies.
- CSRF and origin validation.
- Protected frontend routes.
- Backend ownership checks.
- Password reset workflows.
- Rate limiting for sensitive operations.
- Razorpay signature verification.
- Server-side validation.
- Private and shared clinical note visibility.

Private therapist notes are not exposed through the client notes API. Only explicitly shared notes are accessible to clients.

**Security note:** The application requires an independent privacy, security, data-retention, and regulatory compliance review before being used for real clinical operations.

---

## 10. Payment Integration

UNFAZED implements two separate Razorpay payment workflows.

### A. Client Therapy Package Payments

1. Therapist creates a therapy package.
2. Client selects a package.
3. Backend creates or reuses a Razorpay order.
4. Client completes the payment through Razorpay Checkout.
5. Backend verifies the payment signature and provider details.
6. Successful purchases are recorded.
7. An invoice is generated.
8. Refund events update purchase refund records.

### B. Therapist Subscription Payments

Therapists can choose from three subscription tiers:

| Plan | Pricing | Capacity |
|---|---:|---|
| Free | Free | 5 active clients |
| Professional | ₹499/month | 50 active clients |
| Premium | ₹999/month | Unlimited |

Professional and Premium plans use recurring Razorpay subscriptions.

Subscription status and feature entitlements are validated by the backend.

**Important:** Client package purchases and therapist subscriptions are independent payment workflows. The application does not implement marketplace split payments, therapist bank settlements, or payout management.

Razorpay has been exercised in Test Mode. Live payment processing requires separate production configuration and verification.

---

## 11. Database Design

UNFAZED uses MongoDB with Mongoose for database management.

Core database models include:

| Model | Purpose |
|---|---|
| Therapist | Therapist account and profile |
| Client | Therapist-linked client records |
| ClientAccount | Client authentication |
| ClientInvitation | Invitation-based onboarding |
| Appointment | Appointment records |
| Availability | Therapist availability |
| SessionNote | Clinical documentation |
| ClientIntake | Client intake information |
| Consent Records | Client consent information |
| Package | Therapy package configuration |
| ClientPackagePurchase | Client package purchases |
| Invoice | Payment invoice records |
| Subscription | Therapist subscription records |
| Enquiry | Public enquiries |
| Message | Therapist-client messages |
| Notification | Application notifications |
| AuthSession | Refresh-session management |

MongoDB transactions are used for appointment scheduling operations. A transaction-capable MongoDB replica set or sharded deployment is required.

---

## 12. Deployment

UNFAZED has been deployed using separate frontend and backend hosting services.

| Component | Hosting Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | MongoDB Atlas |

### Deployment Verification

The following deployment checks have been performed:

- Public frontend deployment is accessible.
- Backend health endpoint responds successfully.
- MongoDB connection is established.
- Therapist portal opens on the deployed application.
- Client portal opens on the deployed application.
- Both application entry points have been checked.

Backend health response:

```json
{
  "success": true,
  "status": "ok",
  "database": "connected"
}
```

The deployment uses environment-based configuration to keep credentials and service secrets outside the frontend source code.

**Deployment URLs:**

- Frontend:unfazed-frontend-three.vercel.app
- Backend:https://unfazed-backend-jexx.onrender.com

---

## 13. Installation and Local Setup

### Prerequisites

- Node.js 22.12 or newer.
- npm.
- MongoDB replica set or transaction-capable MongoDB deployment.
- Git.
- Optional Razorpay, email, and WhatsApp provider credentials.

### Clone the Repository

```bash
git clone https://github.com/thanushreeph14-del/UNFAZED.git
cd UNFAZED
```

### Backend Setup

```bash
cd unfazed-backend
npm ci
```

Create the backend `.env` file using `.env.example` as a reference, then configure the required environment variables.

Start the backend:

```bash
npm run dev
```

Backend default port: `5000`

Health endpoint:

```text
http://localhost:5000/api/health
```

### Frontend Setup

Open another terminal:

```bash
cd unfazed-frontend
npm ci
```

Configure the frontend `.env` file using `.env.example`.

Start the frontend:

```bash
npm run dev
```

Frontend default address:

```text
http://localhost:5173
```

---

## 14. Environment Configuration

Environment variables are separated between frontend and backend applications.

### Backend

Important variables include:

- `NODE_ENV`
- `PORT`
- `MONGO_URI`
- `JWT_SECRET`
- `FRONTEND_URL`
- `CORS_ALLOWED_ORIGINS`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- Email provider credentials
- Rate-limit and notification configuration

### Frontend

- `VITE_API_BASE_URL`
- `VITE_ALLOWED_HOSTS`
- `VITE_RAZORPAY_KEY_ID`

Actual environment files and sensitive credentials must never be committed to Git.

---

## 15. Testing and Verification

The project includes automated tests and build checks for important application modules.

### Backend Test Coverage

- Authentication and session management.
- Password reset workflows.
- Role-based authorization.
- Appointment concurrency.
- Clinical notes.
- Razorpay payment verification.
- Refund webhook handling.
- Subscription entitlements.
- Notification retries.
- Rate limiting.
- Public therapist discovery.
- Messaging and notifications.

Example commands:

```bash
npm run test:razorpay-payments
npm run test:refund-webhooks
npm run test:security-audit
npm run test:auth-session
npm run test:password-reset
```

### Frontend Verification

```bash
npm run lint
npm run build
```

These commands must be run from their respective frontend or backend directories.

Automated tests and local builds do not replace complete production end-to-end testing.

---

## 16. Project Limitations

The following areas require additional configuration, testing, or operational work:

- Live Razorpay credentials and production payment verification.
- Production webhook delivery verification.
- Email delivery configuration.
- Optional WhatsApp Business API configuration.
- Redis-backed shared rate limiting.
- Production monitoring and backup procedures.
- Independent security and privacy compliance review.
- Complete end-to-end testing across deployed devices and browsers.

The platform is developed as an academic and demonstration project. Deployment does not automatically establish production or regulatory compliance.

---

## 17. Future Enhancements

Potential future improvements include:

- Comprehensive end-to-end browser testing.
- Improved frontend performance and navigation responsiveness.
- Deployment automation and CI/CD.
- Advanced monitoring and operational dashboards.
- Improved accessibility.
- Extended reporting and analytics.
- Automated backup and recovery workflows.
- Expanded notification delivery integrations.
- Independent privacy and security assessment.
- Production-ready payment reconciliation and settlement capabilities, if required by future product scope.

---

## 18. Conclusion

UNFAZED brings therapist practice management and client wellness workflows together in a centralized full-stack web application.

By combining separate therapist and client portals, appointment management, clinical documentation, communication, payment processing, subscription management, and financial reporting, the platform demonstrates the practical application of modern full-stack development technologies.

The project integrates React, Node.js, Express, MongoDB, JWT authentication, Socket.IO, and Razorpay to deliver a modular, role-based application.

UNFAZED has been deployed with publicly accessible application services, and both portals have been checked on the deployed environment.

The project represents the development and integration of a complete full-stack application, from frontend interfaces and backend APIs to database management, security mechanisms, and external service integrations.

---

**Project:** UNFAZED  
**Category:** Full-Stack Web Development  
**Frontend:** React + Vite  
**Backend:** Node.js + Express  
**Database:** MongoDB  
**Payment Gateway:** Razorpay  
**Repository:** https://github.com/thanushreeph14-del/UNFAZED

*Developed as a full-stack academic and demonstration project.*
