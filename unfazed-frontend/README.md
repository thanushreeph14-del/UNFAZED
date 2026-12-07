# UNFAZED

**Therapist Practice Management Platform**

UNFAZED is a full-stack web application built to manage therapy practices through a centralized digital platform. It provides separate interfaces for therapists and clients, supporting client management, appointment scheduling, clinical documentation, therapy packages, payments and practice analytics.

## Overview

Managing a therapy practice involves multiple activities, including maintaining client records, scheduling appointments, documenting sessions and tracking payments.

UNFAZED brings these workflows together in one application.

The platform includes two role-based portals:

- **Therapist Portal** – Manage clients, appointments, clinical records, enquiries, therapy packages and practice operations.
- **Client Portal** – Access appointments, complete intake and consent forms, purchase therapy packages and communicate with the therapist.

## Features

### Authentication & Security
- Therapist and client authentication
- Protected application routes
- Role-based authorization
- Password hashing
- Secure session management
- Refresh-token rotation
- Request validation and rate limiting

### Therapist Management
- Therapist profile and public profile management
- Client registration and invitations
- Client enquiry management
- Client intake and consent records
- Appointment scheduling and status management
- Clinical notes with General, SOAP and DAP templates
- Client messaging and notifications

### Client Portal
- Client dashboard
- Appointment management
- Intake and consent forms
- Therapy package browsing and purchasing
- Payment history and invoices
- Shared clinical notes
- Notifications and messaging

### Payments & Finance
- Razorpay payment integration
- Payment order creation and verification
- Therapy package purchases
- Invoice generation
- Refund management
- Financial summaries

### Practice Management
- Subscription plan management
- Active-client capacity tracking
- Feature-based access control
- Practice analytics
- Appointment reminders
- Email and WhatsApp integration points

## Technology Stack

| Category | Technology |
|---|---|
| Frontend | React, Vite |
| Programming Language | JavaScript |
| Styling | CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB |
| ODM | Mongoose |
| Authentication