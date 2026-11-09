# MonCabinet — Project Analysis and Design

## 1. Project overview

**MonCabinet** is a SaaS management platform for independent medical practices and small clinics in Tunisia. It brings patient records, appointment booking, scheduling, invoicing, reminders, and administrative assistance into one application.

The product is inspired by the clinic-management model of `viggo.vet`, adapted for human healthcare practices such as general practitioners, dentists, physiotherapists, dermatologists, and other specialists.

### Objectives

- Centralize clinic information in one database.
- Reduce work currently done with paper, spreadsheets, notebooks, and WhatsApp.
- Give staff a reliable view of appointments and practitioner availability.
- Simplify administrative and financial follow-up.
- Improve patient communication through multichannel reminders.
- Use AI as an administrative assistant, never as a replacement for medical judgment.
- Provide a responsive web application that can be installed as a PWA and adapted to the Tunisian context.


## 2. Problem statement and identified needs

### Main problem

Many independent practices and small clinics still use paper records, several spreadsheets, phone calls, and WhatsApp to manage patients, appointments, and payments. This fragmentation causes duplicate data, scheduling errors, missed reminders, slow access to history, and limited visibility into revenue.

### Consequences

- Reception staff enter the same information multiple times.
- Time slots can be double-booked or forgotten.
- Patient records are difficult to find and share safely.
- Patients miss appointments because reminders are not automated.
- Invoices and payments are tracked manually.
- Practitioners lose time on administrative work.
- Medical data is exposed to loss and unauthorized-access risks.

### Functional needs

1. Create and quickly search patient records.
2. Organize practitioner availability and appointments.
3. Allow online appointment requests and confirmations.
4. Record consultations and preserve their history.
5. Create proformas and invoices and record payments.
6. Send WhatsApp/SMS reminders and track delivery failures.
7. Give every user only the permissions they need.
8. Help staff find information and prepare notes with AI assistance.
9. Provide operational and financial dashboards.

### Non-functional needs

- **Security:** hashed passwords, protected session cookies, role-based access, audit logging, and backups.
- **Privacy:** data minimization, access traceability, and clear separation between administrative and medical data.
- **Availability:** no silent data loss during booking, payment, or message delivery.
- **Usability:** a French interface that is responsive and fast to use at reception.
- **Localization:** Tunisian time zone, local formats, TND currency, and Tunisian payment methods.
- **Scalability:** a multi-clinic architecture that supports multiple practitioners and locations.

## 3. Scope and actors

### Actors

| Actor | Main responsibilities |
|---|---|
| Clinic administrator | Configures the clinic, users, services, and settings |
| Doctor / practitioner | Manages their schedule, authorized records, and consultation notes |
| Secretary / receptionist | Manages patients, appointments, confirmations, invoices, and payments |
| Patient | Views permitted information and requests or cancels appointments |
| Notification service | Sends WhatsApp or SMS reminders |
| Payment service | Confirms transactions and their status |
| AI assistant | Helps with search and administrative writing under human approval |

### Initial exclusions

- Autonomous diagnosis or medical recommendations.
- Automatic prescriptions.
- Replacing a regulated medical record system without legal validation.
- Complex hospital management such as beds, operating rooms, or a full laboratory system.

## 4. Functional design

### Proposed modules

1. **Authentication and organization** — accounts, clinic, roles, permissions, and sessions.
2. **Patients** — identity, contact details, relevant history, emergency contacts, and timeline.
3. **Scheduling** — availability, leave, consultation types, appointments, and conflicts.
4. **Consultations** — reason, observations, clinical notes, documents, and follow-up.
5. **Billing** — tariffs, invoices, proformas, line items, payments, and receipts.
6. **Notifications** — templates, consent, reminders, confirmations, and delivery logs.
7. **AI assistant** — search, summaries, and drafting with mandatory human validation.
8. **Dashboards** — activity, appointments, payments, outstanding balances, and indicators.

## 5. Use-case diagram

The following is written in **PlantUML syntax**, which can be imported or rendered with a PlantUML extension for StarUML. The `actor` declarations produce the standard UML human stick-figure symbols. The `<<include>>` relationships show mandatory behavior reused by another use case.

### Rendered diagram

![MonCabinet use-case diagram](./docs/diagrams/MonCabinet_Use_Cases.svg)

### PlantUML source

```plantuml
@startuml MonCabinet_Use_Cases
left to right direction
skinparam packageStyle rectangle

actor "Clinic Administrator" as Admin
actor "Practitioner" as Doctor
actor "Secretary" as Secretary
actor "Patient" as Patient
actor "AI Assistant" as AI
actor "WhatsApp / SMS Service" as Notify
actor "Payment Service" as Payment

rectangle "MonCabinet Clinic Management System" {
    usecase "Configure clinic" as UC_Settings
    usecase "Manage users and roles" as UC_Users
    usecase "Manage patient records" as UC_Patients
    usecase "Manage schedule and appointments" as UC_Agenda
    usecase "Book appointment" as UC_Book
    usecase "Check availability" as UC_Availability
    usecase "Manage consultations" as UC_Consultation
    usecase "Manage billing and payments" as UC_Billing
    usecase "Record payment" as UC_Payment
    usecase "Manage reminders and notifications" as UC_Messages
    usecase "View dashboards" as UC_Reports
    usecase "Request administrative assistance" as UC_AIAssist
    usecase "Review patient information" as UC_Review
}

note bottom of Admin
  Authenticated / logged in
end note
note bottom of Doctor
  Authenticated / logged in
end note
note bottom of Secretary
  Authenticated / logged in
end note
note bottom of Patient
  Authenticated / logged in
end note
note bottom of AI
  Authenticated / logged in
end note
note bottom of Notify
  Authenticated / logged in
end note
note bottom of Payment
  Authenticated / logged in
end note

Admin --> UC_Settings
Admin --> UC_Users
Admin --> UC_Reports
Doctor --> UC_Patients
Doctor --> UC_Agenda
Doctor --> UC_Consultation
Doctor --> UC_AIAssist
Secretary --> UC_Patients
Secretary --> UC_Agenda
Secretary --> UC_Billing
Secretary --> UC_Messages
Secretary --> UC_Reports
Patient -[norank]left-> UC_Book
Patient -[norank]left-> UC_Patients
AI -[norank]left-> UC_AIAssist
Notify -[norank]left-> UC_Messages
Payment -[norank]left-> UC_Payment

UC_Book .> UC_Availability : <<include>>
UC_Book .> UC_Patients : <<include>>
UC_Agenda .> UC_Availability : <<include>>
UC_Billing .> UC_Payment : <<include>>
UC_AIAssist .> UC_Review : <<include>>
UC_AIAssist .> UC_Consultation : <<include>>

Admin -[hidden]right-> Doctor
Doctor -[hidden]right-> Secretary
UC_Messages -[hidden]right- Patient
UC_Settings -[hidden]down-> Patient
Patient -[hidden]right-> AI
AI -[hidden]right-> Notify
Notify -[hidden]right-> Payment
@enduml
```

### Important business rules

- An appointment cannot be confirmed on an occupied time slot.
- A patient can have multiple appointments and consultations.
- A consultation belongs to one practitioner and one patient.
- An invoice can contain multiple services and partial payments.
- A notification stores its channel, status, and delivery date.
- AI never publishes a medical note or decision directly; the user validates the result.

## 6. Domain class diagram

The following diagram represents the target domain model. The `User` model already exists in the repository; the other entities will be introduced incrementally.

### Rendered diagram

![MonCabinet class diagram](./docs/diagrams/MonCabinet_Class_Diagram.svg)

### PlantUML source

```plantuml
@startuml MonCabinet_Class_Diagram
hide circle
skinparam classAttributeIconSize 0

package "Organization and access" {
    class Organization {
        +id: String
        +name: String
        +taxId: String
        +timezone: String
        +currency: String
    }

    class User {
        +id: String
        +email: String
        +name: String
        +passwordHash: String
    }

    class Membership {
        +role: String
        +status: String
    }
}

package "Patient care" {
    class Patient {
        +id: String
        +fullName: String
        +birthDate: Date
        +phone: String
        +email: String
        +address: String
    }

    class Practitioner {
        +id: String
        +specialty: String
        +licenseNumber: String
    }

    class Appointment {
        +id: String
        +startsAt: DateTime
        +endsAt: DateTime
        +status: String
        +reason: String
    }

    class Consultation {
        +id: String
        +summary: String
        +privateNotes: String
        +createdAt: DateTime
    }
}

package "Billing and communication" {
    class Invoice {
        +id: String
        +number: String
        +status: String
        +total: Decimal
    }

    class InvoiceLine {
        +label: String
        +quantity: Decimal
        +unitPrice: Decimal
    }

    class Payment {
        +id: String
        +amount: Decimal
        +method: String
        +status: String
    }

    class Notification {
        +channel: String
        +type: String
        +status: String
        +sentAt: DateTime
    }
}

Organization "1" -- "*" Membership
User "1" -- "*" Membership
Organization "1" -- "*" Patient
Organization "1" -- "*" Practitioner
Patient "1" -- "*" Appointment
Practitioner "1" -- "*" Appointment
Appointment "0..1" -- "0..1" Consultation
Patient "1" -- "*" Consultation
Practitioner "1" -- "*" Consultation
Patient "1" -- "*" Invoice
Invoice "1" *-- "*" InvoiceLine
Invoice "1" *-- "*" Payment
Appointment "1" -- "*" Notification
@enduml
```

## 7. Proposed technical architecture

```text
Browser / PWA
        |
Next.js App Router (pages, components, API routes)
        |
Domain services and access control
        |
Prisma ORM
        |
Database (SQLite for development, PostgreSQL recommended for production)
        |
Isolated integrations: WhatsApp/SMS, payments, AI
```

External integrations should be encapsulated in dedicated services. This makes it possible to replace a provider without changing business rules and keeps failure scenarios testable. AI calls must be limited to the data required, logged, and subject to human confirmation.

## 8. Implementation plan

| Phase | Deliverables |
|---|---|
| 1 — Field research | Observe reception staff and practitioners, map paper/spreadsheet workflows, and validate priorities |
| 2 — Operational MVP | Clinic, roles, patients, scheduling, appointments, and authentication |
| 3 — Financial tracking | Services, tariffs, proformas, invoices, payments, and basic reports |
| 4 — Communication | WhatsApp/SMS confirmations and reminders, preferences, and message logs |
| 5 — Assistance | Assisted notes, summaries, natural-language search, and safeguards |
| 6 — Production readiness | PWA, PostgreSQL, backups, audit, monitoring, tests, and deployment |

## 9. Success criteria

- Reception staff can create a patient and book a slot without duplicate data entry.
- Practitioners can find authorized history within seconds.
- No appointment can be confirmed in a conflicting slot.
- Every invoice clearly shows its status and payments.
- Reminders are traceable and delivery errors are visible.
- Permissions prevent unauthorized access to records.
- AI suggestions are clearly identified and approved by a human.
