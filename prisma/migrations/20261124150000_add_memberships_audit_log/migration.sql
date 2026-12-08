-- Un compte peut appartenir à plusieurs cabinets : le rôle passe de "User" à "Membership".
CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- Reprise des données : chaque utilisateur déjà rattaché à un cabinet
-- devient membre de ce cabinet avec son rôle actuel.
INSERT INTO "Membership" ("id", "role", "userId", "clinicId")
SELECT gen_random_uuid()::text, u."role", u."id", u."clinicId"
FROM "User" u
WHERE u."clinicId" IS NOT NULL;

CREATE UNIQUE INDEX "Membership_userId_clinicId_key" ON "Membership"("userId", "clinicId");
CREATE INDEX "Membership_clinicId_idx" ON "Membership"("clinicId");

ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Les anciennes colonnes ne servent plus.
-- (Un utilisateur sans cabinet n'avait pas de rôle utile : il peut créer son cabinet.)
ALTER TABLE "User" DROP CONSTRAINT "User_clinicId_fkey";
DROP INDEX "User_clinicId_idx";
ALTER TABLE "User" DROP COLUMN "clinicId";
ALTER TABLE "User" DROP COLUMN "role";

-- Journal d'audit (append-only, sans clés étrangères pour survivre aux suppressions)
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "actorEmail" TEXT,
    "clinicId" TEXT,
    "targetType" TEXT,
    "targetId" TEXT,
    "metadata" JSONB,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditLog_clinicId_createdAt_idx" ON "AuditLog"("clinicId", "createdAt");
CREATE INDEX "AuditLog_actorId_idx" ON "AuditLog"("actorId");
