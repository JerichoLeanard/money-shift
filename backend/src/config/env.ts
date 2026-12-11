const KNOWN_INSECURE_SECRETS = new Set([
  "dev_only_replace_with_32_char_random_secret_key",
  "changeme",
  "secret",
  "jwt_secret",
]);

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function parseCorsOrigins(raw: string | undefined, nodeEnv: string): string[] {
  const fallback = nodeEnv === "production" ? "" : "http://localhost:5173";
  const value = (raw ?? fallback).trim();
  if (!value) {
    if (nodeEnv === "production") {
      throw new Error(
        "CORS_ORIGINS must be explicitly configured in production",
      );
    }
    return [];
  }
  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (nodeEnv === "production" && origins.includes("*")) {
    throw new Error("CORS_ORIGINS cannot contain wildcard '*' in production");
  }
  return origins;
}

function validateJwtSecret(secret: string, nodeEnv: string): string {
  if (nodeEnv === "production") {
    if (secret.length < 32) {
      throw new Error(
        "JWT_SECRET must be at least 32 characters in production",
      );
    }
    if (KNOWN_INSECURE_SECRETS.has(secret)) {
      throw new Error(
        "JWT_SECRET cannot use a default/placeholder secret in production",
      );
    }
  }
  return secret;
}

const nodeEnv = process.env.NODE_ENV ?? "development";

export const env = {
  nodeEnv,
  port: Number(process.env.PORT ?? process.env.BACKEND_PORT ?? 4000),
  databaseUrl: requireEnv("DATABASE_URL"),
  jwtSecret: validateJwtSecret(requireEnv("JWT_SECRET"), nodeEnv),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGINS, nodeEnv),
  trustProxy: Number(
    process.env.TRUST_PROXY ?? (nodeEnv === "production" ? 1 : 0),
  ),
  aiProvider: (process.env.AI_PROVIDER ?? "").trim().toLowerCase(),
  aiApiKey: (process.env.AI_API_KEY ?? "").trim(),
  aiModel: (process.env.AI_MODEL ?? "").trim(),
};
