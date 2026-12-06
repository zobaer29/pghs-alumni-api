# Alumni API

NestJS/PostgreSQL API. Use Node.js 24.15 or newer. Copy `.env.example` to `.env`, configure PostgreSQL and a random JWT secret, then run `npm ci`, `npm run prisma:generate`, `npm run prisma:deploy`, and `npm run dev`.

`npm test` builds and runs security regression tests. `npm run test:integration` additionally requires a disposable local PostgreSQL database named `alumni_test` through `TEST_DATABASE_URL`; apply migrations to that test database first. `npm run format:check` verifies source formatting.

Production runs `node dist/main.js` after `npm run build`. Run migrations as a separate deployment step before starting the new API. `Dockerfile` provides migration and runtime targets. Create the first administrator explicitly with `npm run admin:bootstrap` and the `BOOTSTRAP_ADMIN_EMAIL`/`BOOTSTRAP_ADMIN_PASSWORD` environment variables; the command refuses to run after an approved administrator exists.

Sessions use HttpOnly cookies and database revocation. Every write requires `X-Alumni-Request: 1` and browser origins must match `CLIENT_URL`. Set `NODE_ENV=production`, provide HTTPS origins, set the verified proxy hop count through `TRUST_PROXY`, and budget Prisma connections across replicas. Production rate limits are shared through PostgreSQL. `/live` is liveness; `/health` is database/schema readiness.

The parent workspace README contains the full deployment and operations guide. This app also has its own GitHub Actions workflow.
