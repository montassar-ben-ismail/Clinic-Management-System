# MonCabinet — Features to Build

This document is the reference list for planned features. The checkboxes represent planning status, not the current implementation status.

## Legend

- **MVP:** required for the first usable release.
- **Phase 2:** priority extension after MVP validation.
- **Phase 3:** improvement or production hardening.

## 1. Authentication, foundations, and access

### MVP

- [x] Implement authentication: registration, login, logout, and current-session verification.
- [x] Create a clinic and its profile (name, address, phone, specialty).
- [x] Invite users to a clinic.
- [x] Manage `ADMIN`, `PRACTITIONER`, and `SECRETARY` roles.
- [x] Define permissions by module.
- [x] Keep sessions secure and support signing out all devices.
- [x] Reset passwords through a secure workflow.

### Phase 2

- [x] Manage multiple clinics or locations for one account.
- [x] Add an audit log for sensitive actions.
- [x] Add two-factor authentication.

## 2. Patients and records

### MVP

- [x] Create, edit, archive, and search for a patient.
- [x] Store identity, contact details, and emergency contact information.
- [x] Detect duplicates using email, phone, and identity information.
- [ ] Display the timeline of appointments, consultations, invoices, and payments. (timeline built; patient-record events, appointments and consultations feed it — invoices and payments plug in when billing exists)
- [x] Add tags and administrative notes.
- [x] Import patients from a controlled CSV file.

### Phase 2

- [x] Manage patient communication consent.
- [x] Attach documents and results with access control.
- [x] Export or anonymize data according to authorized permissions.

## 3. Scheduling and appointments

### MVP

- [x] Display schedules by day, week, and practitioner.
- [x] Configure working hours, breaks, leave, and holidays.
- [x] Define consultation types, duration, and price.
- [x] Create, move, confirm, cancel, and mark appointments as no-show.
- [x] Block overlapping appointments on the server.
- [x] Search for a patient while booking.
- [x] Support `REQUESTED`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, and `NO_SHOW` statuses.

### Phase 2

- [x] Publish a public appointment-booking page.
- [x] Let patients choose a practitioner and consultation type.
- [x] Add a waiting list and propose newly available slots.
- [x] Manage recurring appointments.

## 4. Consultations and follow-up

### MVP

- [x] Open a consultation from an appointment.
- [x] Record the reason, observations, services, and follow-up plan.
- [x] Add vital signs or specialty-specific fields.
- [x] Sign and lock a consultation after validation.
- [x] Display patient history with permission checks.

### Phase 2

- [x] Use specialty-specific note templates.
- [x] Generate a validated printable or PDF document. (print-optimized page; "Save as PDF" via the browser print dialog; signed consultations only)
- [ ] Add prescriptions and referral letters only after legal and business validation. (intentionally NOT implemented: blocked until the legal/business questions are answered)

## 5. Billing and payments

### MVP

- [x] Create a service and tariff catalogue in TND.
- [x] Generate a proforma from a consultation or service. (from an appointment's consultation type, or from catalogue services)
- [x] Convert a proforma into an invoice.
- [x] Add line items, discounts, taxes, and server-side totals.
- [x] Record cash, card, bank transfer, and other enabled payment methods. (records the payment; no card processing, card numbers are rejected)
- [x] Manage partial payments, refunds, and outstanding balances.
- [x] Produce a printable receipt.

### Phase 2

- [ ] Connect a local payment provider after validating its requirements.
- [ ] Reconcile payments and produce an accounting export.
- [ ] Add automated reminders for unpaid invoices.

## 6. Notifications and communication

### MVP

- [ ] Configure patient contact preferences.
- [ ] Send confirmation when an appointment is created or changed.
- [ ] Send a reminder before an appointment.
- [ ] Store the channel, content, status, and provider message ID.
- [ ] Display errors and allow controlled retries.

### Phase 2

- [ ] Integrate the WhatsApp Business API.
- [ ] Add an SMS fallback provider.
- [ ] Manage message templates in French and Arabic.
- [ ] Request and respect patient consent.

## 7. AI assistant

### Phase 2

- [ ] Summarize selected administrative information.
- [ ] Help draft a note from information supplied by the practitioner.
- [ ] Search appointments, patients, or invoices using natural language.
- [ ] Clearly identify generated content.
- [ ] Require human validation before saving or sending anything.
- [ ] Avoid sending unnecessary data to an external provider.

### Restrictions

- [ ] Do not diagnose automatically.
- [ ] Do not prescribe or modify a record without an explicit professional action.
- [ ] Do not present a suggestion as medical fact.

## 8. Dashboards and administration

### MVP

- [x] Display today's appointments and pending tasks.
- [x] Display consultation, no-show, and cancellation counts.
- [x] Display revenue, payments, and outstanding balances for a period.
- [x] Filter indicators by practitioner and period.

### Phase 3

- [ ] Export reports as CSV/PDF.
- [ ] Add occupancy and patient-retention indicators.
- [ ] Add configurable alerts.

## 9. PWA and user experience

### Phase 2

- [ ] Make the main screens responsive on mobile, tablet, and desktop.
- [ ] Make the application installable as a PWA.
- [ ] Show loading states, confirmations, and error messages for every action.
- [ ] Provide a degraded experience when the network is unstable, without confirming an unsaved operation.
- [ ] Standardize the French interface with future Arabic support.

## 10. Security, quality, and operations

### MVP

- [ ] Validate every server-side input with typed schemas.
- [ ] Apply permissions to every route and operation, not only in the interface.
- [ ] Never expose passwords or sensitive data in API responses.
- [ ] Protect cookies and secrets with environment variables.
- [ ] Add unit tests for critical business rules.
- [ ] Add integration tests for authentication, scheduling conflicts, and billing.

### Phase 3

- [ ] Migrate to PostgreSQL for production and define a backup strategy.
- [ ] Encrypt backups and regularly test restoration.
- [ ] Add monitoring, structured logs, and alerts.
- [ ] Verify applicable Tunisian requirements for health-data hosting and processing before production launch.

## 11. Recommended prioritization

| Priority | Features |
|---|---|
| P0 | Authentication, clinic, roles, patients, scheduling, and appointments |
| P1 | Consultations, services, proformas, invoices, and manual payments |
| P2 | WhatsApp/SMS reminders, booking portal, and reports |
| P3 | AI, online payments, multi-clinic support, and advanced features |

## 12. Definition of done

A feature is considered complete when it:

1. has a clear user workflow;
2. validates data on the server;
3. applies the correct permissions;
4. handles errors and duplicates explicitly;
5. stores the information required for auditing;
6. has tests for its critical rules;
7. works on mobile and desktop when it belongs to a primary workflow.
