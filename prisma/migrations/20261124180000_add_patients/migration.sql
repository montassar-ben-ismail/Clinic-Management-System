-- Module patients : dossier administratif, rattaché à un cabinet.
CREATE TYPE "Sex" AS ENUM ('FEMALE', 'MALE', 'OTHER');

CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "birthDate" DATE,
    "sex" "Sex",
    "email" TEXT,
    "phone" TEXT,
    "phoneKey" TEXT,
    "address" TEXT,
    "postalCode" TEXT,
    "city" TEXT,
    "emergencyContactName" TEXT,
    "emergencyContactPhone" TEXT,
    "emergencyContactRelation" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Patient_clinicId_lastName_idx" ON "Patient"("clinicId", "lastName");
CREATE INDEX "Patient_clinicId_email_idx" ON "Patient"("clinicId", "email");
CREATE INDEX "Patient_clinicId_phoneKey_idx" ON "Patient"("clinicId", "phoneKey");

ALTER TABLE "Patient" ADD CONSTRAINT "Patient_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
