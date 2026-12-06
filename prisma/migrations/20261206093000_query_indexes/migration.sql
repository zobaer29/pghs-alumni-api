CREATE INDEX "User_status_createdAt_idx" ON "User"("status", "createdAt");
CREATE INDEX "Campaign_isActive_createdAt_idx" ON "Campaign"("isActive", "createdAt");
CREATE INDEX "Post_authorId_createdAt_idx" ON "Post"("authorId", "createdAt");
DROP INDEX IF EXISTS "Post_authorId_idx";
