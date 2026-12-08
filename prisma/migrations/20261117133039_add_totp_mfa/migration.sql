-- AlterTable
ALTER TABLE "User" ADD COLUMN     "recoveryCodeHash" TEXT[],
ADD COLUMN     "toptPendingSecret" TEXT,
ADD COLUMN     "totpSecret" TEXT;
