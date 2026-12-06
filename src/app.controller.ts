import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";

import { PrismaService } from "./prisma/prisma.service";

@Controller()
export class AppController {
  constructor(private prisma: PrismaService) {}
  @Get()
  getAppInfo() {
    return {
      title: "Pirojpur Govt High School Alumni Association API",
      status: "Online",
      version: "1.0.0",
      frontendUrl: process.env.CLIENT_URL ?? "",
      documentation: {
        auth: "/api/auth (register, login, logout, me)",
        users: "/api/users (directory, status approval, role update)",
        posts: "/api/posts (feed, create post, moderation queue, review)",
        upload: "/api/upload (imgbb image upload)",
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Get("live")
  getLiveness() {
    return { status: "ok" };
  }

  @Get("health")
  async getHealth() {
    try {
      await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET LOCAL statement_timeout = '2000ms'`;
          await tx.$queryRaw`SELECT 1 FROM "Session" LIMIT 0`;
          await tx.$queryRaw`SELECT 1 FROM "ApiRateLimit" LIMIT 0`;
          await tx.$queryRaw`SELECT 1 FROM "EventRegistration" LIMIT 0`;
        },
        { maxWait: 2000, timeout: 3000 },
      );
    } catch {
      throw new ServiceUnavailableException("Database unavailable.");
    }
    return { status: "ok", timestamp: new Date().toISOString() };
  }
}
