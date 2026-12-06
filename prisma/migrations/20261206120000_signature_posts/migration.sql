CREATE TABLE "SignaturePost" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "coverUrl" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SignaturePost_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SignaturePost_category_check" CHECK ("category" IN ('night-tournament', 'reunion', 'iftar'))
);
CREATE INDEX "SignaturePost_category_createdAt_id_idx" ON "SignaturePost"("category", "createdAt", "id");
ALTER TABLE "SignaturePost" ADD CONSTRAINT "SignaturePost_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
