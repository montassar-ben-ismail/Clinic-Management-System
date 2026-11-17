-- AlterTable
ALTER TABLE "User" ALTER COLUMN "recoveryCodeHash" SET DEFAULT ARRAY[]::TEXT[];
