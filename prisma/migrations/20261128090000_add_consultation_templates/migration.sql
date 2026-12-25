-- Modèles de compte rendu par spécialité (structure uniquement, aucune donnée de patient).
CREATE TABLE "ConsultationTemplate" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "specialty" TEXT,
    "observations" TEXT NOT NULL DEFAULT '',
    "followUp" TEXT NOT NULL DEFAULT '',
    "services" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "customFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsultationTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ConsultationTemplate_clinicId_idx" ON "ConsultationTemplate"("clinicId");

ALTER TABLE "ConsultationTemplate" ADD CONSTRAINT "ConsultationTemplate_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
