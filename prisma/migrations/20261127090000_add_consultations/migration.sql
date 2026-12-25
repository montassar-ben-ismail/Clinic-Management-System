-- Consultations : compte rendu médical chiffré, signature, addenda.

CREATE TYPE "ConsultationStatus" AS ENUM ('DRAFT', 'SIGNED');

CREATE TABLE "Consultation" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "authorId" TEXT NOT NULL,
    "status" "ConsultationStatus" NOT NULL DEFAULT 'DRAFT',
    "content" BYTEA NOT NULL,
    "signedAt" TIMESTAMP(3),
    "signature" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Consultation_pkey" PRIMARY KEY ("id"),
    -- cohérence : signé <=> date et signature présentes
    CONSTRAINT "Consultation_signed_check" CHECK (
        ("status" = 'SIGNED' AND "signedAt" IS NOT NULL AND "signature" IS NOT NULL)
        OR ("status" = 'DRAFT' AND "signedAt" IS NULL AND "signature" IS NULL)
    )
);
CREATE UNIQUE INDEX "Consultation_appointmentId_key" ON "Consultation"("appointmentId");
CREATE INDEX "Consultation_patientId_createdAt_idx" ON "Consultation"("patientId", "createdAt");
CREATE INDEX "Consultation_clinicId_authorId_status_idx" ON "Consultation"("clinicId", "authorId", "status");
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ConsultationAddendum" (
    "id" TEXT NOT NULL,
    "consultationId" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsultationAddendum_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ConsultationAddendum_consultationId_createdAt_idx" ON "ConsultationAddendum"("consultationId", "createdAt");
ALTER TABLE "ConsultationAddendum" ADD CONSTRAINT "ConsultationAddendum_consultationId_fkey"
  FOREIGN KEY ("consultationId") REFERENCES "Consultation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────
-- VERROUILLAGE : une consultation SIGNÉE ne peut plus être modifiée ni supprimée,
-- quel que soit le code de l'application (filet de sécurité au niveau de la base).
-- Le passage BROUILLON -> SIGNÉ est autorisé (l'ancienne ligne est encore un brouillon).
-- Conséquence voulue : supprimer un patient ou un cabinet qui possède des consultations
-- signées est refusé ; l'effacement relève d'une procédure dédiée et réfléchie.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION consultation_signed_is_immutable() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'SIGNED' THEN
    RAISE EXCEPTION 'Une consultation signée ne peut être ni modifiée ni supprimée'
      USING ERRCODE = '23000';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Consultation_immutable_when_signed"
  BEFORE UPDATE OR DELETE ON "Consultation"
  FOR EACH ROW EXECUTE FUNCTION consultation_signed_is_immutable();

-- Les addenda sont en ajout seul : jamais modifiés, jamais supprimés.
CREATE OR REPLACE FUNCTION consultation_addendum_is_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Un addendum ne peut être ni modifié ni supprimé' USING ERRCODE = '23000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ConsultationAddendum_append_only"
  BEFORE UPDATE OR DELETE ON "ConsultationAddendum"
  FOR EACH ROW EXECUTE FUNCTION consultation_addendum_is_append_only();
