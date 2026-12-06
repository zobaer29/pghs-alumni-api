# Alumni API

NestJS/PostgreSQL API. Use Node.js 24.15 or newer. Copy `.env.example` to `.env`, configure PostgreSQL and a random JWT secret, then run `npm ci`, `npm run prisma:generate`, `npm run prisma:deploy`, and `npm run dev`.

`npm test` builds and runs security regression tests. `npm run test:integration` additionally requires a disposable local PostgreSQL database named `alumni_test` through `TEST_DATABASE_URL`; apply migrations to that test database first. `npm run format:check` verifies source formatting.

Production runs `node dist/main.js` after `npm run build`. Run migrations as a separate deployment step before starting the new API. `Dockerfile` provides migration and runtime targets. Create the first administrator explicitly with `npm run admin:bootstrap` and the `BOOTSTRAP_ADMIN_EMAIL`/`BOOTSTRAP_ADMIN_PASSWORD` environment variables; the command refuses to run after an approved super administrator exists.

Sessions use HttpOnly cookies and database revocation. Every write requires `X-Alumni-Request: 1` and browser origins must match `CLIENT_URL`. Set `NODE_ENV=production`, provide HTTPS origins, set the verified proxy hop count through `TRUST_PROXY`, and budget Prisma connections across replicas. Production rate limits are shared through PostgreSQL. `/live` is liveness; `/health` is database/schema readiness.

The parent workspace README contains the full deployment and operations guide. This app also has its own GitHub Actions workflow.

Developer coffee support uses `POST /api/developer-support` with `name`, integer `amount` (BDT), and `transactionId`. Transaction IDs are normalized and unique; submissions remain pending until manually verified against the developer's bKash account (01993192365). Super admins can list and review records in the Developer Coffee tab; every review is audited. Apply the `20261206130000_developer_support` migration with `npm run prisma:deploy` before deploying this feature. This is a manual Send Money flow, with no automatic payment verification.


### Super administrator access

Apply the role migration with `npm run prisma:deploy` and regenerate the client with
`npm run prisma:generate`. Restart the API afterwards.

`SUPER_ADMIN` inherits all `ADMIN` permissions. Only super administrators can
assign or remove `ADMIN` access and view/review developer contributions, including
the totals by verification status. Normal admins cannot change the status of or
delete administrator accounts. Super administrator accounts cannot be demoted,
suspended, or deleted through these endpoints. Role and contribution changes are
audit logged; existing sessions use the current database role on every request.

To create the first super administrator, set `BOOTSTRAP_ADMIN_EMAIL`,
`BOOTSTRAP_ADMIN_PASSWORD` (12+ characters, at most 72 UTF-8 bytes), and optionally
`BOOTSTRAP_ADMIN_NAME` / `BOOTSTRAP_ADMIN_BATCH`, then run `npm run admin:bootstrap`.
This can upgrade an existing account with that email and resets its password to
the supplied password. It refuses to run once an approved super administrator exists.
Existing admins stay normal admins after migration; no account is automatically promoted.

In the admin panel, the super administrator can use **Admin access** to search
members and make/remove admins, and **Developer Coffee** to see verified totals,
pending amounts and individual payment records. Rejecting a pending contribution
deletes it; verifying keeps it as read-only history. Verified records cannot be
rejected or reset to pending. Review actions remain audit logged.
