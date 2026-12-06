CREATE TYPE "DeveloperSupportStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');
CREATE TABLE "DeveloperSupport" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "amount" INTEGER NOT NULL CHECK ("amount" > 0 AND "amount" <= 100000),
  "transactionId" TEXT NOT NULL,
  "status" "DeveloperSupportStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DeveloperSupport_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DeveloperSupport_transactionId_key" ON "DeveloperSupport"("transactionId");
CREATE INDEX "DeveloperSupport_createdAt_id_idx" ON "DeveloperSupport"("createdAt", "id");
