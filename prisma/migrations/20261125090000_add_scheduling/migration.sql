-- Agenda : fuseau du cabinet, types de consultation, horaires, congés, rendez-vous.

ALTER TABLE "Clinic" ADD COLUMN "timezone" TEXT NOT NULL DEFAULT 'Europe/Paris';

CREATE TYPE "TimeOffKind" AS ENUM ('LEAVE', 'HOLIDAY');
CREATE TYPE "AppointmentStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- Types de consultation
CREATE TABLE "ConsultationType" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsultationType_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConsultationType_duration_check" CHECK ("durationMinutes" BETWEEN 5 AND 480),
    CONSTRAINT "ConsultationType_price_check" CHECK ("priceCents" >= 0)
);
CREATE INDEX "ConsultationType_clinicId_idx" ON "ConsultationType"("clinicId");

-- Horaires de travail (heures locales, en minutes depuis minuit)
CREATE TABLE "WorkingHours" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "practitionerId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,

    CONSTRAINT "WorkingHours_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WorkingHours_weekday_check" CHECK ("weekday" BETWEEN 1 AND 7),
    CONSTRAINT "WorkingHours_range_check" CHECK ("startMinute" >= 0 AND "endMinute" <= 1440 AND "startMinute" < "endMinute")
);
CREATE INDEX "WorkingHours_practitionerId_weekday_idx" ON "WorkingHours"("practitionerId", "weekday");
CREATE INDEX "WorkingHours_clinicId_idx" ON "WorkingHours"("clinicId");

-- Congés et jours fériés
CREATE TABLE "TimeOff" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "practitionerId" TEXT,
    "kind" "TimeOffKind" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimeOff_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TimeOff_range_check" CHECK ("endsAt" > "startsAt")
);
CREATE INDEX "TimeOff_clinicId_startsAt_idx" ON "TimeOff"("clinicId", "startsAt");
CREATE INDEX "TimeOff_practitionerId_idx" ON "TimeOff"("practitionerId");

-- Rendez-vous
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "practitionerId" TEXT NOT NULL,
    "consultationTypeId" TEXT,
    "typeName" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'CONFIRMED',
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Appointment_range_check" CHECK ("endsAt" > "startsAt")
);
CREATE INDEX "Appointment_clinicId_startsAt_idx" ON "Appointment"("clinicId", "startsAt");
CREATE INDEX "Appointment_practitionerId_startsAt_idx" ON "Appointment"("practitionerId", "startsAt");
CREATE INDEX "Appointment_patientId_startsAt_idx" ON "Appointment"("patientId", "startsAt");

-- Clés étrangères
ALTER TABLE "ConsultationType" ADD CONSTRAINT "ConsultationType_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkingHours" ADD CONSTRAINT "WorkingHours_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkingHours" ADD CONSTRAINT "WorkingHours_practitionerId_fkey"
  FOREIGN KEY ("practitionerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TimeOff" ADD CONSTRAINT "TimeOff_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TimeOff" ADD CONSTRAINT "TimeOff_practitionerId_fkey"
  FOREIGN KEY ("practitionerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_practitionerId_fkey"
  FOREIGN KEY ("practitionerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_consultationTypeId_fkey"
  FOREIGN KEY ("consultationTypeId") REFERENCES "ConsultationType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────
-- ANTI-CHEVAUCHEMENT (garantie au niveau de la base de données)
-- Un même praticien ne peut pas avoir deux rendez-vous actifs
-- (REQUESTED, CONFIRMED, COMPLETED) dont les horaires se recouvrent.
-- Même si deux requêtes arrivent exactement en même temps, la base en
-- refuse une. Les plages sont [début, fin[ : 9h-9h30 puis 9h30-10h est valide.
-- Nécessite l'extension btree_gist (fournie avec PostgreSQL ; sur un service
-- géré, elle doit être activée si le rôle n'a pas le droit de la créer).
-- ─────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_no_practitioner_overlap"
  EXCLUDE USING gist (
    "practitionerId" WITH =,
    tsrange("startsAt", "endsAt", '[)') WITH &&
  ) WHERE ("status" IN ('REQUESTED', 'CONFIRMED', 'COMPLETED'));
