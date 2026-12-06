import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private maintenance?: NodeJS.Timeout;
  private cleaning = false;

  async onModuleInit() {
    await this.$connect();
    this.maintenance = setInterval(() => {
      void this.cleanup();
    }, 60000);
    this.maintenance.unref();
  }

  private async cleanup() {
    if (this.cleaning) return;
    this.cleaning = true;
    try {
      await this
        .$executeRaw`DELETE FROM "Session" WHERE "id" IN (SELECT "id" FROM "Session" WHERE "expiresAt" < NOW() ORDER BY "expiresAt" LIMIT 1000)`;
      await this
        .$executeRaw`DELETE FROM "ApiRateLimit" WHERE "key" IN (SELECT "key" FROM "ApiRateLimit" WHERE "resetAt" < NOW() ORDER BY "resetAt" LIMIT 1000)`;
    } catch {
      new Logger("Database").warn(
        "Expired-record cleanup failed; it will retry.",
      );
    } finally {
      this.cleaning = false;
    }
  }

  async onModuleDestroy() {
    clearInterval(this.maintenance);
    await this.$disconnect();
  }
}
