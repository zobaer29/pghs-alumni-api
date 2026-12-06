ALTER TABLE "ActorAuditLog" ALTER COLUMN "actorId" DROP NOT NULL;
ALTER TABLE "ActorAuditLog" DROP CONSTRAINT "ActorAuditLog_actorId_fkey";
ALTER TABLE "ActorAuditLog" ADD CONSTRAINT "ActorAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
