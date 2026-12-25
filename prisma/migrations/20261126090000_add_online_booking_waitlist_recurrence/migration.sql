-- Réservation en ligne, liste d'attente, rendez-vous récurrents.

-- Clinic : réservation en ligne (désactivée par défaut)
ALTER TABLE "Clinic" ADD COLUMN "slug" TEXT;
ALTER TABLE "Clinic" ADD COLUMN "publicBookingEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Clinic" ADD COLUMN "bookingMinNoticeHours" INTEGER NOT NULL DEFAULT 24;
ALTER TABLE "Clinic" ADD COLUMN "bookingHorizonDays" INTEGER NOT NULL DEFAULT 60;
CREATE UNIQUE INDEX "Clinic_slug_key" ON "Clinic"("slug");
ALTER TABLE "Clinic" ADD CONSTRAINT "Clinic_booking_check"
  CHECK ("bookingMinNoticeHours" BETWEEN 0 AND 720 AND "bookingHorizonDays" BETWEEN 1 AND 365);

-- Qui apparaît sur la page publique
ALTER TABLE "Membership" ADD COLUMN "acceptsOnlineBooking" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ConsultationType" ADD COLUMN "publicBookable" BOOLEAN NOT NULL DEFAULT false;

-- Séries de rendez-vous
CREATE TYPE "RecurrenceUnit" AS ENUM ('WEEK', 'MONTH');

CREATE TABLE "AppointmentSeries" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "practitionerId" TEXT NOT NULL,
    "consultationTypeId" TEXT NOT NULL,
    "unit" "RecurrenceUnit" NOT NULL,
    "interval" INTEGER NOT NULL,
    "occurrences" INTEGER NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentSeries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AppointmentSeries_interval_check" CHECK ("interval" BETWEEN 1 AND 12 AND "occurrences" BETWEEN 2 AND 52)
);
CREATE INDEX "AppointmentSeries_clinicId_idx" ON "AppointmentSeries"("clinicId");
ALTER TABLE "AppointmentSeries" ADD CONSTRAINT "AppointmentSeries_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Appointment" ADD COLUMN "seriesId" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "bookedOnline" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "Appointment_seriesId_idx" ON "Appointment"("seriesId");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_seriesId_fkey"
  FOREIGN KEY ("seriesId") REFERENCES "AppointmentSeries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Demandes de rendez-vous en attente de confirmation par email (données personnelles, durée de vie courte)
CREATE TABLE "PublicBookingRequest" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "practitionerId" TEXT NOT NULL,
    "consultationTypeId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "birthDate" DATE,
    "emailReminderConsent" BOOLEAN NOT NULL DEFAULT false,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicBookingRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PublicBookingRequest_tokenHash_key" ON "PublicBookingRequest"("tokenHash");
CREATE INDEX "PublicBookingRequest_clinicId_createdAt_idx" ON "PublicBookingRequest"("clinicId", "createdAt");
CREATE INDEX "PublicBookingRequest_email_createdAt_idx" ON "PublicBookingRequest"("email", "createdAt");
ALTER TABLE "PublicBookingRequest" ADD CONSTRAINT "PublicBookingRequest_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Liste d'attente
CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'OFFERED', 'BOOKED', 'CANCELLED');

CREATE TABLE "WaitlistEntry" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "consultationTypeId" TEXT NOT NULL,
    "practitionerId" TEXT,
    "dateFrom" DATE NOT NULL,
    "dateTo" DATE NOT NULL,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
    "notes" TEXT,
    "offeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WaitlistEntry_range_check" CHECK ("dateTo" >= "dateFrom")
);
CREATE INDEX "WaitlistEntry_clinicId_status_idx" ON "WaitlistEntry"("clinicId", "status");
CREATE INDEX "WaitlistEntry_patientId_idx" ON "WaitlistEntry"("patientId");
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
