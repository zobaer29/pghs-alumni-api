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

const {
  SignaturePostsController,
} = require("../dist/events/signature-posts.controller");

test("signature announcements stay in their category and sanitize published HTML", async () => {
  let createData;
  let listQuery;
  const controller = new SignaturePostsController({
    signaturePost: {
      create: async ({ data }) => {
        createData = data;
        return data;
      },
      findMany: async (query) => {
        if (query.distinct) return [{ tournamentYear: 2025 }];
        listQuery = query;
        return [
          { id: "1", description: "<p>Welcome</p><script>alert(1)</script>" },
          { id: "2", description: "Next" },
        ];
      },
    },
  });
  await controller.create(
    { category: "iftar" },
    {
      title: "Iftar news",
      description: "<p>Join us</p><script>alert(1)</script>",
    },
    "admin-id",
  );
  assert.equal(createData.category, "iftar");
  assert.equal(createData.createdById, "admin-id");
  assert.equal(createData.description.includes("script"), false);
  const result = await controller.list(
    { category: "reunion" },
    { page: "2", limit: "1" },
  );
  assert.deepEqual(listQuery.where, { category: "reunion" });
  assert.equal(listQuery.skip, 1);
  assert.equal(result.posts.length, 1);
  assert.equal(result.hasMore, true);
  assert.deepEqual(result.years, [2025]);
  assert.equal(result.posts[0].description.includes("script"), false);
});

test("signature edits and deletions cannot target posts in another category", async () => {
  const conditions = [];
  const controller = new SignaturePostsController({
    signaturePost: {
      updateMany: async (query) => {
        conditions.push(query.where);
        return { count: 0 };
      },
      deleteMany: async (query) => {
        conditions.push(query.where);
        return { count: 0 };
      },
    },
  });
  const params = { category: "reunion", id: "iftar-post-id" };
  await assert.rejects(
    controller.update(params, { title: "Changed", description: "Text" }),
    /Post not found/,
  );
  await assert.rejects(controller.remove(params), /Post not found/);
  assert.deepEqual(conditions, [params, params]);
});

test("signature writes require admin guards while announcements are public", () => {
  require("reflect-metadata");
  const { GUARDS_METADATA } = require("@nestjs/common/constants");
  for (const method of ["create", "update", "remove"]) {
    const handler = SignaturePostsController.prototype[method];
    assert.deepEqual(Reflect.getMetadata("roles", handler), ["ADMIN"]);
    assert.equal(Reflect.getMetadata(GUARDS_METADATA, handler).length, 2);
  }
  assert.equal(
    Reflect.getMetadata(
      GUARDS_METADATA,
      SignaturePostsController.prototype.list,
    ),
    undefined,
  );
});

test("tournament archive validates nested photos, years, and image URLs", async () => {
  const { plainToInstance } = require("class-transformer");
  const { validate } = require("class-validator");
  const Dto = Reflect.getMetadata(
    "design:paramtypes",
    SignaturePostsController.prototype,
    "create",
  )[1];
  const valid = {
    title: "2025 final",
    description: "A night to remember",
    tournamentYear: 2025,
    photos: [
      {
        url: "https://example.com/team.jpg",
        kind: "winner",
        batchYear: 2018,
        caption: "Champions",
      },
    ],
  };
  assert.equal((await validate(plainToInstance(Dto, valid))).length, 0);
  assert.equal(
    (
      await validate(
        plainToInstance(Dto, {
          ...valid,
          photos: [{ ...valid.photos[0], kind: "organizer", batchYear: 2015 }],
        }),
      )
    ).length,
    0,
  );
  for (const url of [
    "http://localhost:3000/img/optimized/flag-1280.webp",
    "http://127.0.0.1:3000/photo.webp",
    "https://example.com/photo.jpg",
  ]) {
    assert.equal(
      (
        await validate(
          plainToInstance(Dto, {
            ...valid,
            coverUrl: url,
            photos: [{ ...valid.photos[0], url }],
          }),
        )
      ).length,
      0,
      `Should accept ${url}`,
    );
  }
  for (const url of [
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "file:///tmp/photo.jpg",
    "ftp://example.com/photo.jpg",
    "not a url",
  ]) {
    assert.ok(
      (await validate(plainToInstance(Dto, { ...valid, coverUrl: url })))
        .length > 0,
    );
    assert.ok(
      (
        await validate(
          plainToInstance(Dto, {
            ...valid,
            photos: [{ ...valid.photos[0], url }],
          }),
        )
      ).length > 0,
    );
  }
  for (const patch of [
    { tournamentYear: 0 },
    { tournamentYear: 2025.5 },
    { photos: [{ ...valid.photos[0], url: "javascript:alert(1)" }] },
    { photos: [{ ...valid.photos[0], kind: "unknown" }] },
    { photos: [{ ...valid.photos[0], batchYear: 9999 }] },
    { photos: Array(41).fill(valid.photos[0]) },
  ])
    assert.ok(
      (await validate(plainToInstance(Dto, { ...valid, ...patch }))).length > 0,
    );
});

test("tournament archive filters editions in the database and preserves labeled batch photos", async () => {
  let stored;
  let query;
  const photo = {
    url: "https://example.com/team.jpg",
    kind: "runner-up",
    batchYear: 2016,
    caption: "Finalists",
  };
  const controller = new SignaturePostsController({
    signaturePost: {
      create: async ({ data }) => {
        stored = data;
        return data;
      },
      findMany: async (value) => {
        if (value.distinct) return [{ tournamentYear: 2025 }];
        query = value;
        return [];
      },
    },
  });
  await controller.create(
    { category: "night-tournament" },
    {
      title: "Final",
      description: "Congratulations",
      tournamentYear: 2025,
      photos: [photo],
    },
    "admin",
  );
  assert.equal(stored.tournamentYear, 2025);
  assert.deepEqual(stored.photos, [photo]);
  await controller.list({ category: "night-tournament" }, { year: 2025 });
  assert.deepEqual(query.where, {
    category: "night-tournament",
    tournamentYear: 2025,
  });
  assert.equal(query.orderBy[0].tournamentYear.sort, "desc");
});

const { PostsService } = require("../dist/posts/posts.service");

test("only admins publish directly, including when alumni membership is verified", async () => {
  for (const role of ["ALUMNI", "ADMIN"]) {
    let saved;
    const service = new PostsService({
      user: {
        findUnique: async () => ({
          id: "author",
          role,
          profile: { verifiedAlumni: true },
        }),
      },
      post: {
        create: async ({ data }) => {
          saved = data;
          return { ...data, author: { id: "author", role, profile: {} } };
        },
      },
    });
    const result = await service.createPost(
      { content: "A community update" },
      "author",
    );
    assert.equal(saved.status, role === "ADMIN" ? "APPROVED" : "PENDING");
    assert.equal(result.autoApproved, role === "ADMIN");
  }
});

test("only a post's author may edit; member edits require fresh review", async () => {
  let saved;
  const service = new PostsService({
    post: {
      findUnique: async () => ({
        id: "post",
        authorId: "owner",
        status: "APPROVED",
        reviewedById: "reviewer",
        reviewNote: "Approved",
        author: { profile: { verifiedAlumni: true } },
      }),
      update: async ({ data }) => {
        saved = data;
        return { ...data, author: { id: "owner", profile: {} } };
      },
    },
  });
  for (const role of ["ALUMNI", "ADMIN"]) {
    await assert.rejects(
      service.updatePost(
        "post",
        { content: "Someone else's edit" },
        "other",
        role,
      ),
      { status: 403 },
    );
    assert.equal(saved, undefined);
  }
  await service.updatePost(
    "post",
    { content: "Owner edit" },
    "owner",
    "ALUMNI",
  );
  assert.equal(saved.status, "PENDING");
  assert.equal(saved.reviewedById, null);
  assert.equal(saved.reviewNote, null);
  await service.updatePost(
    "post",
    { content: "Admin's own post" },
    "owner",
    "ADMIN",
  );
  assert.equal(saved.status, "APPROVED");
});

test("post deletion permits the author and admins, but rejects other members", async () => {
  let deleted = 0;
  const service = new PostsService({
    post: {
      findUnique: async () => ({ id: "post", authorId: "owner" }),
      delete: async () => {
        deleted++;
      },
    },
  });
  await assert.rejects(service.deletePost("post", "other", "ALUMNI"), {
    status: 403,
  });
  assert.equal(deleted, 0);
  await service.deletePost("post", "owner", "ALUMNI");
  await service.deletePost("post", "admin", "ADMIN");
  assert.equal(deleted, 2);
});

test("coffee submissions validate amounts and normalize transaction IDs", async () => {
  const { plainToInstance } = require("class-transformer");
  const { validate } = require("class-validator");
  const {
    CreateDeveloperSupportDto,
  } = require("../dist/developer-support/developer-support.module");
  const valid = {
    name: " Supporter ",
    amount: 100,
    transactionId: " abc123def4 ",
  };
  const dto = plainToInstance(CreateDeveloperSupportDto, valid);
  assert.equal(dto.name, "Supporter");
  assert.equal(dto.transactionId, "ABC123DEF4");
  assert.equal((await validate(dto)).length, 0);
  for (const patch of [
    { amount: 0 },
    { amount: -1 },
    { amount: 1.5 },
    { amount: 100001 },
    { amount: "100" },
    { transactionId: "invalid" },
    { name: " " },
  ]) {
    assert.ok(
      (
        await validate(
          plainToInstance(CreateDeveloperSupportDto, { ...valid, ...patch }),
        )
      ).length > 0,
    );
  }
});

test("coffee review writes its audit record in the same transaction", async () => {
  const {
    DeveloperSupportController,
  } = require("../dist/developer-support/developer-support.module");
  const calls = [];
  const tx = {
    developerSupport: {
      update: async (args) => {
        calls.push(args);
        return { id: "support1", status: args.data.status };
      },
    },
    actorAuditLog: {
      create: async (args) => {
        calls.push(args);
      },
    },
  };
  const controller = new DeveloperSupportController({
    $transaction: async (callback) => callback(tx),
  });
  assert.equal(
    (await controller.review("support1", { status: "VERIFIED" }, "admin1"))
      .status,
    "VERIFIED",
  );
  assert.equal(calls[1].data.actorId, "admin1");
  assert.equal(calls[1].data.action, "DEVELOPER_SUPPORT_VERIFIED");
  assert.equal(calls[1].data.targetId, "support1");
});

test("coffee records and review endpoints require super administrator access", () => {
  const { GUARDS_METADATA } = require("@nestjs/common/constants");
  const {
    DeveloperSupportController,
  } = require("../dist/developer-support/developer-support.module");
  for (const method of ["findAll", "review"]) {
    const handler = DeveloperSupportController.prototype[method];
    assert.deepEqual(Reflect.getMetadata("roles", handler), ["SUPER_ADMIN"]);
    assert.deepEqual(
      Reflect.getMetadata(GUARDS_METADATA, handler).map((guard) => guard.name),
      ["JwtAuthGuard", "RolesGuard"],
    );
  }
});

test("super admin inherits admin access while financial and role controls reject normal admins", () => {
  const { RolesGuard } = require("../dist/auth/guards/roles.guard");
  for (const required of ["ADMIN", "SUPER_ADMIN"]) {
    const guard = new RolesGuard({ getAllAndOverride: () => [required] });
    const context = (role, status = "APPROVED") => ({
      getHandler() {},
      getClass() {},
      switchToHttp: () => ({ getRequest: () => ({ user: { role, status } }) }),
    });
    assert.equal(guard.canActivate(context("SUPER_ADMIN")), true);
    assert.throws(() => guard.canActivate(context("MEMBER")));
    assert.throws(() => guard.canActivate(context("SUPER_ADMIN", "SUSPENDED")));
    if (required === "SUPER_ADMIN")
      assert.throws(() => guard.canActivate(context("ADMIN")));
    else assert.equal(guard.canActivate(context("ADMIN")), true);
  }
  const { UsersController } = require("../dist/users/users.controller");
  assert.deepEqual(
    Reflect.getMetadata("roles", UsersController.prototype.updateUserRole),
    ["SUPER_ADMIN"],
  );
});

test("admin control prevents privilege escalation and protects super admin accounts", async () => {
  const { UsersService } = require("../dist/users/users.service");
  for (const [actorRole, targetRole, newRole, allowed] of [
    ["ADMIN", "MEMBER", "ADMIN", false],
    ["SUPER_ADMIN", "MEMBER", "SUPER_ADMIN", false],
    ["SUPER_ADMIN", "SUPER_ADMIN", "MEMBER", false],
    ["SUPER_ADMIN", "MEMBER", "ADMIN", true],
    ["SUPER_ADMIN", "ADMIN", "MEMBER", true],
  ]) {
    const tx = {
      user: {
        findUnique: async ({ where }) => ({
          id: where.id,
          role: where.id === "actor" ? actorRole : targetRole,
          status: "APPROVED",
        }),
        update: async ({ data }) => ({ id: "target", ...data }),
      },
      actorAuditLog: { create: async () => ({}) },
    };
    const service = new UsersService({
      ...tx,
      $transaction: async (callback) => callback(tx),
    });
    const result = service.updateUserRole("target", { role: newRole }, "actor");
    if (allowed) assert.equal((await result).user.role, newRole);
    else await assert.rejects(result);
  }
  for (const method of ["deleteUser", "updateUserStatus"]) {
    const tx = {
      user: {
        findUnique: async ({ where }) => ({
          id: where.id,
          role: "ADMIN",
          status: "APPROVED",
        }),
      },
    };
    const service = new UsersService({
      ...tx,
      $transaction: async (callback) => callback(tx),
    });
    await assert.rejects(
      method === "deleteUser"
        ? service.deleteUser("target", "actor")
        : service.updateUserStatus("target", { status: "SUSPENDED" }, "actor"),
    );
  }
});

test("rejected contributions are deleted and verified history cannot be reviewed again", async () => {
  const {
    DeveloperSupportController,
    ReviewDeveloperSupportDto,
  } = require("../dist/developer-support/developer-support.module");
  const { validate } = require("class-validator");
  const { plainToInstance } = require("class-transformer");
  assert.ok(
    (
      await validate(
        plainToInstance(ReviewDeveloperSupportDto, { status: "PENDING" }),
      )
    ).length,
  );
  for (const status of ["VERIFIED", "REJECTED"]) {
    let record = { id: "support1", status: "PENDING", amount: 100 };
    const audits = [];
    const match = (where) => {
      assert.deepEqual(where, { id: "support1", status: "PENDING" });
      if (!record || record.status !== where.status)
        throw new Error("Not pending");
    };
    const tx = {
      developerSupport: {
        update: async ({ where, data }) => {
          match(where);
          record = { ...record, ...data };
          return record;
        },
        delete: async ({ where }) => {
          match(where);
          const deleted = record;
          record = null;
          return deleted;
        },
      },
      actorAuditLog: { create: async ({ data }) => audits.push(data) },
    };
    const controller = new DeveloperSupportController({
      $transaction: async (callback) => callback(tx),
    });
    const result = await controller.review("support1", { status }, "super1");
    if (status === "REJECTED") {
      assert.equal(record, null);
      assert.equal(result.deleted, true);
    } else assert.equal(record.status, "VERIFIED");
    assert.equal(audits[0].action, `DEVELOPER_SUPPORT_${status}`);
    await assert.rejects(async () =>
      controller.review("support1", { status: "REJECTED" }, "super1"),
    );
    assert.equal(audits.length, 1);
  }
});
