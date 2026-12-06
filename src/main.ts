import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { AppModule } from "./app.module";
import { configureApp } from "./app.setup";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  configureApp(app);
  const server = app.getHttpServer();
  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  await app.listen(
    app.get(ConfigService).get<number>("PORT") || 5000,
    "0.0.0.0",
  );
}

bootstrap().catch(() => {
  console.error(
    "API startup failed. Check environment configuration and database availability.",
  );
  process.exitCode = 1;
});
