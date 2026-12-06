ALTER TABLE "SignaturePost" ADD COLUMN "tournamentYear" INTEGER;
ALTER TABLE "SignaturePost" ADD COLUMN "photos" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "SignaturePost" ADD CONSTRAINT "SignaturePost_tournamentYear_check" CHECK ("tournamentYear" IS NULL OR "tournamentYear" BETWEEN 1950 AND 2100);
