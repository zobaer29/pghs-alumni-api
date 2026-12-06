const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pagination } = require("../dist/common/pagination");
const { publicUser } = require("../dist/common/privacy");
const { JwtAuthGuard } = require("../dist/auth/guards/jwt-auth.guard");
const { UploadService } = require("../dist/upload/upload.service");
const { writeRateLimit } = require("../dist/common/rate-limit");
const sharp = require("sharp");

test("pagination rejects malformed and unsafe values and caps page sizes", () => {
  for (const value of [
    0,
    -1,
    1.5,
    "",
    "NaN",
    "Infinity",
    "1e2",
    "9007199254740993",
  ]) {
    assert.throws(() => pagination(value, 10));
    assert.throws(() => pagination(1, value));
  }
  assert.deepEqual(pagination("2", "500"), {
    pageNum: 2,
    limitNum: 100,
    skip: 100,
  });
  assert.throws(() => pagination(2147483647, 100));
});

test("private contacts are removed without mutating stored profiles", () => {
  const user = {
    email: "hidden@example.com",
    profile: {
      hideEmail: true,
      hidePhone: true,
      phone: "123",
      fullName: "Member",
    },
  };
  assert.equal(
    JSON.stringify(publicUser(user)).includes("hidden@example.com"),
    false,
  );
  assert.equal(publicUser(user).profile.phone, null);
  assert.equal(user.profile.phone, "123");
  assert.equal(
    publicUser({ email: "hidden@example.com", profile: null }).email,
    undefined,
  );
  assert.equal(
    publicUser({
      email: "public@example.com",
      profile: { hideEmail: false, hidePhone: false, phone: "123" },
    }).email,
    "public@example.com",
  );
});

test("guard refreshes account state and rejects invalid sessions", async () => {
  const request = { cookies: { "alumni-session": "signed-cookie" } };
  const context = { switchToHttp: () => ({ getRequest: () => request }) };
  const jwt = {
    verifyAsync: async () => ({ userId: "u1", sessionId: "s1", role: "ADMIN" }),
  };
  const valid = {
    userId: "u1",
    expiresAt: new Date(Date.now() + 10000),
    user: { id: "u1", role: "MEMBER", status: "PENDING" },
  };
  const guard = new JwtAuthGuard(jwt, {
    session: { findUnique: async () => valid },
  });
  assert.equal(await guard.canActivate(context), true);
  assert.equal(request.user.role, "MEMBER");
  assert.equal(request.user.status, "PENDING");
  for (const session of [
    null,
    { ...valid, userId: "other-user" },
    { ...valid, expiresAt: new Date(0) },
    { ...valid, user: { ...valid.user, status: "SUSPENDED" } },
    { ...valid, user: { ...valid.user, status: "REJECTED" } },
  ]) {
    await assert.rejects(
      new JwtAuthGuard(jwt, {
        session: { findUnique: async () => session },
      }).canActivate(context),
    );
  }
});

test("guard rejects legacy bearer tokens and propagates database outages", async () => {
  const jwt = { verifyAsync: async () => ({ userId: "u1", sessionId: "s1" }) };
  const guard = new JwtAuthGuard(jwt, {
    session: {
      findUnique: async () => {
        throw new Error("database unavailable");
      },
    },
  });
  await assert.rejects(
    guard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({ headers: { authorization: "Bearer old-token" } }),
      }),
    }),
  );
  await assert.rejects(
    guard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({ cookies: { "alumni-session": "valid" } }),
      }),
    }),
    /database unavailable/,
  );
});

test("write limits protect auth requests and leave reads available", async () => {
  const middleware = writeRateLimit();
  let status,
    nextCount = 0;
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json() {},
    setHeader() {},
  };
  for (let i = 0; i < 11; i++)
    await middleware(
      { method: "POST", path: "/api/auth/login", ip: "127.0.0.1" },
      res,
      () => nextCount++,
    );
  assert.equal(status, 429);
  assert.equal(nextCount, 10);
  await middleware(
    { method: "GET", path: "/api/events", ip: "127.0.0.1" },
    res,
    () => nextCount++,
  );
  assert.equal(nextCount, 11);
});

test("uploads reject URLs, SVG and forged image bytes", async () => {
  const service = new UploadService();
  for (const image of [
    "https://example.com/image.jpg",
    "data:image/svg+xml;base64,PHN2Zz4=",
    Buffer.from("not an image").toString("base64"),
  ]) {
    await assert.rejects(service.uploadImage(image));
  }
});

test("upload decoding strips metadata, re-encodes WebP and releases admission on failure", async () => {
  process.env.IMGBB_API_KEY = "test-only";
  const image = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  const originalFetch = global.fetch;
  const service = new UploadService();
  let payload;
  global.fetch = async (_, options) => {
    payload = Buffer.from(
      new URLSearchParams(options.body).get("image"),
      "base64",
    );
    assert.ok(options.signal);
    return {
      ok: true,
      json: async () => ({
        success: true,
        data: { url: "https://example.com/image.webp" },
      }),
    };
  };
  try {
    assert.equal(
      (await service.uploadImage(image.toString("base64"))).url,
      "https://example.com/image.webp",
    );
    assert.equal((await sharp(payload).metadata()).format, "webp");
    global.fetch = async () => {
      throw new Error("upstream failure");
    };
    await assert.rejects(service.uploadImage(image.toString("base64")));
    assert.equal(service.active, 0);
  } finally {
    global.fetch = originalFetch;
  }
});

test("login keeps the signed token, database session, and cookie valid for seven days", async () => {
  const { AuthService } = require("../dist/auth/auth.service");
  const { AuthController } = require("../dist/auth/auth.controller");
  const { JwtService } = require("@nestjs/jwt");
  const { SESSION_TTL_SECONDS } = require("../dist/auth/session-cookie");
  const bcrypt = require("bcryptjs");
  const user = {
    id: "member",
    email: "member@example.com",
    status: "APPROVED",
    role: "MEMBER",
    passwordHash: await bcrypt.hash("valid-password", 4),
    profile: null,
  };
  let stored;
  let cookie;
  const jwt = new JwtService({
    secret: "test-only-secret-that-is-long-enough",
    signOptions: { expiresIn: SESSION_TTL_SECONDS },
  });
  const service = new AuthService(
    {
      user: { findUnique: async () => user },
      session: {
        create: async ({ data }) => {
          stored = data;
        },
      },
    },
    jwt,
  );
  const controller = new AuthController(service);
  const before = Date.now();
  const response = await controller.login(
    { email: user.email, password: "valid-password" },
    {
      cookie: (name, token, options) => {
        cookie = { name, token, options };
      },
      setHeader() {},
    },
  );
  const payload = await jwt.verifyAsync(cookie.token);
  assert.equal(payload.exp - payload.iat, 7 * 24 * 60 * 60);
  assert.equal(cookie.options.maxAge, 7 * 24 * 60 * 60 * 1000);
  assert.equal(cookie.options.httpOnly, true);
  assert.equal(stored.id, payload.sessionId);
  assert.equal(stored.userId, payload.userId);
  assert.ok(stored.expiresAt.getTime() >= before + cookie.options.maxAge);
  assert.ok(stored.expiresAt.getTime() <= Date.now() + cookie.options.maxAge);
  assert.equal(response.user.id, user.id);
  assert.equal(response.token, undefined);
});
