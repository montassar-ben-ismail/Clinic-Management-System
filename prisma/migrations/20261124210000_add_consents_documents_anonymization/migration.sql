-- Anonymisation d'un patient
ALTER TABLE "Patient" ADD COLUMN "anonymizedAt" TIMESTAMP(3);

-- Consentements de communication (historique en ajout seul)
CREATE TYPE "ConsentChannel" AS ENUM ('EMAIL', 'SMS', 'PHONE', 'POST');
CREATE TYPE "ConsentMethod" AS ENUM ('ORAL', 'WRITTEN', 'ELECTRONIC');

CREATE TABLE "ConsentRecord" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "channel" "ConsentChannel" NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "method" "ConsentMethod" NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" TEXT,

    CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ConsentRecord_patientId_channel_recordedAt_idx" ON "ConsentRecord"("patientId", "channel", "recordedAt");
CREATE INDEX "ConsentRecord_clinicId_idx" ON "ConsentRecord"("clinicId");

ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Documents et résultats (contenu chiffré)
CREATE TYPE "DocumentCategory" AS ENUM ('ADMINISTRATIVE', 'MEDICAL');

CREATE TABLE "PatientDocument" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "category" "DocumentCategory" NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PatientDocument_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PatientDocument_patientId_createdAt_idx" ON "PatientDocument"("patientId", "createdAt");
CREATE INDEX "PatientDocument_clinicId_idx" ON "PatientDocument"("clinicId");

ALTER TABLE "PatientDocument" ADD CONSTRAINT "PatientDocument_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
