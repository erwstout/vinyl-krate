/**
 * Central configuration, read once from the environment. Fails fast and loud
 * when something required is missing so a misconfigured container does not boot
 * into a half-working state.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optional(name: string, fallback: string): string {
  const value = process.env[name];
  return value && value.length > 0 ? value : fallback;
}

export const env = {
  port: Number.parseInt(optional("PORT", "8080"), 10),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),

  admin: {
    username: optional("ADMIN_USERNAME", "admin"),
    password: process.env.ADMIN_PASSWORD ?? "",
  },

  discogs: {
    token: process.env.DISCOGS_TOKEN ?? "",
    userAgent: optional(
      "DISCOGS_USER_AGENT",
      "vinyl-krate/0.1 +https://github.com/erwstout/vinyl-krate",
    ),
  },

  imageCacheDir: optional("IMAGE_CACHE_DIR", "/data/images"),

  isProduction: process.env.NODE_ENV === "production",
} as const;
