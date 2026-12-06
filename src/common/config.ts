export function validateEnvironment(env: Record<string, unknown>) {
  const production = env.NODE_ENV === "production";
  if (
    !env.DATABASE_URL ||
    !/^postgres(?:ql)?:\/\//.test(String(env.DATABASE_URL))
  )
    throw new Error("DATABASE_URL must be a PostgreSQL URL.");
  if (
    typeof env.JWT_SECRET !== "string" ||
    env.JWT_SECRET.length < 32 ||
    env.JWT_SECRET.includes("replace_with")
  )
    throw new Error(
      "JWT_SECRET must be a random secret of at least 32 characters.",
    );
  const origins = String(
    env.CLIENT_URL || (production ? "" : "http://localhost:3000"),
  )
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (!origins.length)
    throw new Error("CLIENT_URL must contain the frontend origins.");
  for (const origin of origins) {
    const url = new URL(origin);
    if (
      url.origin !== origin ||
      (production
        ? url.protocol !== "https:"
        : !["http:", "https:"].includes(url.protocol))
    )
      throw new Error(
        "CLIENT_URL entries must be exact HTTP(S) origins; production requires HTTPS.",
      );
  }
  const port = Number(env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT must be between 1 and 65535.");
  const trustProxy = String(env.TRUST_PROXY || "0");
  if (!/^\d+$/.test(trustProxy) || Number(trustProxy) > 10)
    throw new Error("TRUST_PROXY must be an explicit hop count from 0 to 10.");
  return {
    ...env,
    PORT: port,
    CLIENT_URL: origins.join(","),
    TRUST_PROXY: Number(trustProxy),
  };
}
