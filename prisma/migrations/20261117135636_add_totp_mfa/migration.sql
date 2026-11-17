/*
  Warnings:

  - You are about to drop the column `toptPendingSecret` on the `User` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "User" DROP COLUMN "toptPendingSecret",
ADD COLUMN     "totpPendingSecret" TEXT;
