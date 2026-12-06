const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  !/^postgresql:\/\/[^/]+@(127\.0\.0\.1|localhost):\d+\/alumni_test(?:\?|$)/.test(
    url,
  )
) {
  throw new Error(
    "Set TEST_DATABASE_URL to an isolated local database named alumni_test. Never use the application database.",
  );
}
process.env.DATABASE_URL = url;
process.env.NODE_ENV = "production";
process.env.JWT_SECRET = "integration-only-secret-with-at-least-32-characters";
process.env.CLIENT_URL = "https://alumni.test";
process.env.TRUST_PROXY = "0";
const { NestFactory } = require("@nestjs/core");
const { AppModule } = require("../dist/app.module");
const { configureApp } = require("../dist/app.setup");
const { PrismaService } = require("../dist/prisma/prisma.service");
const { AuthService } = require("../dist/auth/auth.service");
const { UsersService } = require("../dist/users/users.service");
const { writeRateLimit } = require("../dist/common/rate-limit");

test("production HTTP and database flows", async (t) => {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    logger: false,
  });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  const prisma = app.get(PrismaService);
  const auth = app.get(AuthService);
  const suffix = randomUUID().slice(0, 8);
  const password = "test-only-password-123";
  const request = (method, path, body, cookie, extra = {}) =>
    fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Alumni-Request": "1",
        Origin: "https://alumni.test",
        ...(cookie ? { Cookie: cookie } : {}),
        ...extra,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  let admin, member, cookie, adminCookie, eventId;
  try {
    admin = (
      await auth.register({
        email: `admin-${suffix}@example.test`,
        password,
        fullName: "Test Admin",
        batchYear: 2000,
      })
    ).user;
    member = (
      await auth.register({
        email: `member-${suffix}@example.test`,
        password,
        fullName: "Test Member",
        batchYear: 2001,
        phone: "0123456",
      })
    ).user;
    await prisma.user.update({
      where: { id: admin.id },
      data: { role: "ADMIN", status: "APPROVED" },
    });
    await prisma.user.update({
      where: { id: member.id },
      data: { status: "APPROVED", email: member.email.toUpperCase() },
    });

    await t.test(
      "health, security headers and exact-origin CSRF protection",
      async () => {
        const health = await request("GET", "/health");
        assert.equal(health.status, 200);
        assert.equal(health.headers.get("x-content-type-options"), "nosniff");
        assert.ok(health.headers.get("x-request-id"));
        assert.equal(
          (
            await request("POST", "/api/auth/login", {}, null, {
              Origin: "https://untrusted.test",
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await fetch(base + "/api/auth/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: "{}",
            })
          ).status,
          403,
        );
      },
    );

    await t.test(
      "login stores only a secure HttpOnly cookie and restores current user",
      async () => {
        const response = await request("POST", "/api/auth/login", {
          email: member.email.toUpperCase(),
          password,
        });
        assert.equal(response.status, 201);
        const setCookie = response.headers.get("set-cookie");
        assert.match(setCookie, /__Host-alumni-session=/);
        assert.match(setCookie, /HttpOnly/);
        assert.match(setCookie, /Secure/);
        const data = await response.json();
        assert.equal(data.token, undefined);
        cookie = setCookie.split(";")[0];
        assert.equal(
          (await request("GET", "/api/auth/me", undefined, cookie)).status,
          200,
        );
        const adminLogin = await request("POST", "/api/auth/login", {
          email: admin.email,
          password,
        });
        adminCookie = adminLogin.headers.get("set-cookie").split(";")[0];
      },
    );

    await t.test(
      "server enforces hidden contacts and validates profile booleans",
      async () => {
        const directory = await (
          await request("GET", "/api/users", undefined, cookie)
        ).json();
        const user = directory.users.find((item) => item.id === member.id);
        assert.equal(user.email, undefined);
        assert.equal(user.profile.phone, null);
        const search = await (
          await request(
            "GET",
            `/api/users?search=${encodeURIComponent(member.email)}`,
            undefined,
            cookie,
          )
        ).json();
        assert.equal(search.pagination.total, 0);
        assert.equal(
          (
            await request(
              "PUT",
              "/api/users/me/profile",
              { hidePhone: "false" },
              cookie,
            )
          ).status,
          400,
        );
        assert.equal(
          (
            await request(
              "PUT",
              "/api/users/me/profile",
              { role: "ADMIN" },
              cookie,
            )
          ).status,
          400,
        );
        assert.equal(
          (
            await request(
              "PUT",
              "/api/users/me/profile",
              { hideEmail: false, hidePhone: false },
              cookie,
            )
          ).status,
          200,
        );
        const visible = await (
          await request("GET", "/api/users", undefined, cookie)
        ).json();
        assert.equal(
          visible.users.find((item) => item.id === member.id).profile.phone,
          "0123456",
        );
      },
    );

    await t.test(
      "pagination and enums are validated and large pages capped",
      async () => {
        for (const path of [
          "/api/users?page=0",
          "/api/users?status=BOGUS",
          "/api/events?limit=1.5",
          "/api/campaigns?page=1e2",
          "/api/posts?scope=invalid",
        ]) {
          assert.equal(
            (await request("GET", path, undefined, cookie)).status,
            400,
            path,
          );
        }
        const data = await (
          await request("GET", "/api/users?limit=5000", undefined, cookie)
        ).json();
        assert.equal(data.pagination.limit, 100);
      },
    );

    await t.test(
      "validated event writes sanitize HTML and list summaries exclude descriptions",
      async () => {
        const payload = {
          title: "Test Event",
          description:
            '<p>Welcome<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:evil()">link</a></p>',
          startsAt: "2027-01-01T12:00:00.000Z",
        };
        assert.equal(
          (
            await request(
              "POST",
              "/api/events",
              { ...payload, createdById: "attacker" },
              adminCookie,
            )
          ).status,
          400,
        );
        assert.equal(
          (
            await request(
              "POST",
              "/api/events",
              { ...payload, endsAt: "2026-01-01T12:00:00.000Z" },
              adminCookie,
            )
          ).status,
          400,
        );
        const created = await request(
          "POST",
          "/api/events",
          payload,
          adminCookie,
        );
        assert.equal(created.status, 201);
        const event = await created.json();
        eventId = event.id;
        assert.ok(!/script|onerror|javascript:|<img/i.test(event.description));
        const list = await (await request("GET", "/api/events?limit=1")).json();
        assert.equal(list.length, 1);
        assert.equal(list[0].description, undefined);
        assert.match(
          (await request("GET", "/api/events")).headers.get("cache-control"),
          /public/,
        );
        assert.equal((await request("GET", "/api/events/missing")).status, 404);
      },
    );

    await t.test(
      "event registrations persist and duplicate RSVPs remain idempotent",
      async () => {
        const path = `/api/events/${eventId}/rsvp`;
        assert.equal((await request("POST", path, {}, cookie)).status, 201);
        assert.equal((await request("POST", path, {}, cookie)).status, 201);
        assert.equal(
          await prisma.eventRegistration.count({
            where: { eventId, userId: member.id },
          }),
          1,
        );
        assert.equal(
          (await (await request("GET", path, undefined, cookie)).json())
            .registered,
          true,
        );
        assert.equal(
          (await request("DELETE", path, undefined, cookie)).status,
          200,
        );
        assert.equal(
          (await (await request("GET", path, undefined, cookie)).json())
            .registered,
          false,
        );
      },
    );

    await t.test(
      "the last approved administrator cannot be demoted, suspended or deleted",
      async () => {
        const users = app.get(UsersService);
        await assert.rejects(
          users.updateUserRole(admin.id, { role: "MEMBER" }, admin.id),
          /administrator must remain/,
        );
        await assert.rejects(
          users.updateUserStatus(admin.id, { status: "SUSPENDED" }, admin.id),
          /administrator must remain/,
        );
        await assert.rejects(
          users.deleteUser(admin.id, admin.id),
          /administrator must remain/,
        );
        assert.equal(
          (await prisma.user.findUnique({ where: { id: admin.id } })).role,
          "ADMIN",
        );
      },
    );

    await t.test("deleting an actor preserves the audit record", async () => {
      const actor = await prisma.user.create({
        data: {
          email: `transient-${suffix}@example.test`,
          passwordHash: "test-only",
        },
      });
      const log = await prisma.actorAuditLog.create({
        data: {
          actorId: actor.id,
          action: "TEST_ACTION",
          targetType: "User",
          targetId: actor.id,
        },
      });
      await prisma.user.delete({ where: { id: actor.id } });
      assert.equal(
        (await prisma.actorAuditLog.findUnique({ where: { id: log.id } }))
          .actorId,
        null,
      );
    });

    await t.test(
      "failed audit insert rolls back the moderation mutation",
      async () => {
        await assert.rejects(
          app
            .get(UsersService)
            .updateUserStatus(
              member.id,
              { status: "SUSPENDED" },
              "missing-actor",
            ),
        );
        assert.equal(
          (await prisma.user.findUnique({ where: { id: member.id } })).status,
          "APPROVED",
        );
      },
    );

    await t.test(
      "role changes and suspension take effect on existing sessions",
      async () => {
        await prisma.user.update({
          where: { id: admin.id },
          data: { role: "MEMBER" },
        });
        assert.equal(
          (
            await request(
              "POST",
              "/api/events",
              {
                title: "Blocked Event",
                description: "<p>x</p>",
                startsAt: "2027-01-01T00:00:00Z",
              },
              adminCookie,
            )
          ).status,
          403,
        );
        await prisma.user.update({
          where: { id: member.id },
          data: { status: "SUSPENDED" },
        });
        assert.equal(
          (await request("GET", "/api/auth/me", undefined, cookie)).status,
          401,
        );
        await prisma.user.update({
          where: { id: member.id },
          data: { status: "APPROVED" },
        });
      },
    );

    await t.test(
      "logout revokes the stored session, including replayed cookies",
      async () => {
        assert.equal(
          (await request("POST", "/api/auth/logout", {}, cookie)).status,
          201,
        );
        assert.equal(
          (await request("GET", "/api/auth/me", undefined, cookie)).status,
          401,
        );
      },
    );

    await t.test(
      "database rate limits are atomic across two application instances",
      async () => {
        const middleware = [writeRateLimit(prisma), writeRateLimit(prisma)];
        const statuses = [];
        await Promise.all(
          Array.from({ length: 12 }, async (_, index) => {
            let status = 200;
            const response = {
              status(value) {
                status = value;
                return this;
              },
              json() {},
              setHeader() {},
            };
            await middleware[index % 2](
              {
                method: "POST",
                path: "/api/auth/login",
                ip: `integration-${suffix}`,
              },
              response,
              () => {},
            );
            statuses.push(status);
          }),
        );
        assert.equal(statuses.filter((status) => status === 429).length, 2);
        assert.equal(statuses.filter((status) => status === 200).length, 10);
      },
    );
  } finally {
    if (admin || member)
      await prisma.user.deleteMany({
        where: { id: { in: [admin?.id, member?.id].filter(Boolean) } },
      });
    await prisma.event.deleteMany({
      where: { createdById: admin?.id || "none" },
    });
    await prisma.apiRateLimit.deleteMany();
    await app.close();
  }
});
