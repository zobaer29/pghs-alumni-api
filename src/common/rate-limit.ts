import { Request, Response, NextFunction } from "express";
import { createHmac } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";

interface Bucket {
  count: number;
  reset: number;
}

export function writeRateLimit(prisma?: PrismaService) {
  const buckets = new Map<string, Bucket>();
  let nextCleanup = 0;
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
    const now = Date.now();
    const category = req.path.startsWith("/api/auth")
      ? "auth"
      : req.path.startsWith("/api/guest-messages") ||
          req.path.startsWith("/api/developer-support")
        ? "guest"
        : req.path.startsWith("/api/upload")
          ? "upload"
          : "write";
    const maximum = category === "write" ? 60 : 10;
    const key = createHmac(
      "sha256",
      process.env.JWT_SECRET || "development-only",
    )
      .update(`${req.ip}:${category}`)
      .digest("hex");
    let bucket: Bucket;
    try {
      if (prisma) {
        // One atomic counter shared by every API replica; no raw IP addresses are stored.
        const [row] = await prisma.$queryRaw<
          Array<{ count: number; resetAt: Date }>
        >`
          INSERT INTO "ApiRateLimit" ("key", "count", "resetAt")
          VALUES (${key}, 1, NOW() + INTERVAL '1 minute')
          ON CONFLICT ("key") DO UPDATE SET
            "count" = CASE WHEN "ApiRateLimit"."resetAt" <= NOW() THEN 1 ELSE LEAST("ApiRateLimit"."count" + 1, 1000000) END,
            "resetAt" = CASE WHEN "ApiRateLimit"."resetAt" <= NOW() THEN NOW() + INTERVAL '1 minute' ELSE "ApiRateLimit"."resetAt" END
          RETURNING "count", "resetAt"`;
        bucket = { count: row.count, reset: row.resetAt.getTime() };
      } else {
        if (now >= nextCleanup) {
          for (const [entry, value] of buckets)
            if (value.reset <= now) buckets.delete(entry);
          nextCleanup = now + 60000;
        }
        const existing = buckets.get(key);
        bucket = existing as Bucket;
        if (!bucket || bucket.reset <= now) {
          if (!bucket && buckets.size >= 10000)
            return res
              .status(503)
              .json({ message: "Server busy. Try again shortly." });
          bucket = { count: 0, reset: now + 60000 };
          buckets.set(key, bucket);
        }
        bucket.count++;
      }
    } catch {
      return res
        .status(503)
        .json({ message: "Request protection temporarily unavailable." });
    }
    if (bucket.count > maximum) {
      res.setHeader(
        "Retry-After",
        Math.max(1, Math.ceil((bucket.reset - now) / 1000)),
      );
      return res
        .status(429)
        .json({ message: "Too many requests. Try again shortly." });
    }
    next();
  };
}
