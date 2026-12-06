require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");
const prisma = new PrismaClient();

async function main() {
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || "";
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length < 12 ||
    Buffer.byteLength(password) > 72
  ) {
    throw new Error(
      "Supply BOOTSTRAP_ADMIN_EMAIL and a BOOTSTRAP_ADMIN_PASSWORD of 12+ characters and at most 72 UTF-8 bytes.",
    );
  }
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.$transaction(
    async (tx) => {
      if (await tx.user.count({ where: { role: "ADMIN", status: "APPROVED" } }))
        throw new Error(
          "An approved administrator already exists. Use the administrator account to manage access.",
        );
      const profile = {
        fullName: process.env.BOOTSTRAP_ADMIN_NAME || "Alumni Administrator",
        batchYear: Number(process.env.BOOTSTRAP_ADMIN_BATCH || 2000),
        verifiedAlumni: true,
        skills: [],
      };
      if (
        !Number.isInteger(profile.batchYear) ||
        profile.batchYear < 1950 ||
        profile.batchYear > 2100
      )
        throw new Error("Invalid administrator batch year.");
      const user = await tx.user.upsert({
        where: { email },
        create: {
          email,
          passwordHash,
          role: "ADMIN",
          status: "APPROVED",
          emailVerified: true,
          profile: { create: profile },
        },
        update: {
          passwordHash,
          role: "ADMIN",
          status: "APPROVED",
          emailVerified: true,
          profile: {
            upsert: { create: profile, update: { verifiedAlumni: true } },
          },
        },
      });
      await tx.actorAuditLog.create({
        data: {
          actorId: user.id,
          action: "FIRST_ADMIN_BOOTSTRAP",
          targetType: "User",
          targetId: user.id,
        },
      });
    },
    { isolationLevel: "Serializable" },
  );
  console.log("First administrator is ready.");
}
main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
