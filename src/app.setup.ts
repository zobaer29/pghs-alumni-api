import { INestApplication, Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import cookieParser = require("cookie-parser");
import { json, urlencoded, Request, Response, NextFunction } from "express";
import helmet from "helmet";
import { writeRateLimit } from "./common/rate-limit";
import { ApiExceptionFilter } from "./common/exception.filter";
import { PrismaService } from "./prisma/prisma.service";

export function configureApp(app: INestApplication) {
  const config = app.get(ConfigService);
  const production = config.get("NODE_ENV") === "production";
  const origins = String(
    config.get("CLIENT_URL") || "http://localhost:3000",
  ).split(",");
  const server = app.getHttpAdapter().getInstance();
  server.disable("x-powered-by");
  server.set("trust proxy", Number(config.get("TRUST_PROXY") || 0));
  app.enableShutdownHooks();
  app.use(helmet());
  const logger = new Logger("HTTP");
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = performance.now();
    res.once("finish", () => {
      if (req.path === "/health" || req.path === "/live") return;
      logger.log(
        JSON.stringify({
          requestId: res.getHeader("X-Request-Id"),
          method: req.method,
          route: req.route?.path || "unmatched",
          status: res.statusCode,
          durationMs: Math.round(performance.now() - start),
        }),
      );
    });
    next();
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Request-Id", randomUUID());
    res.setHeader("Cache-Control", "no-store");
    if (["POST", "PATCH", "PUT", "DELETE"].includes(req.method)) {
      if (
        req.get("X-Alumni-Request") !== "1" ||
        (req.get("Origin") && !origins.includes(req.get("Origin") || ""))
      ) {
        return res
          .status(403)
          .json({ message: "Request origin could not be verified." });
      }
    }
    next();
  });
  app.enableCors({
    origin: origins,
    credentials: true,
    allowedHeaders: ["Content-Type", "X-Alumni-Request"],
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    maxAge: 600,
  });
  app.use(writeRateLimit(production ? app.get(PrismaService) : undefined));
  let uploads = 0;
  app.use("/api/upload", (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "POST") return next();
    if (uploads >= 4)
      return res
        .status(503)
        .json({ message: "Uploads busy. Try again shortly." });
    uploads++;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        uploads--;
      }
    };
    res.once("finish", release);
    res.once("close", release);
    next();
  });
  app.use("/api/upload", json({ limit: "7mb" }));
  app.use(json({ limit: "256kb" }));
  app.use(urlencoded({ extended: false, limit: "256kb" }));
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
}
