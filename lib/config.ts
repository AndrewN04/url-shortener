/**
 * Environment configuration with validation
 */

const DAY = 24 * 60 * 60; // seconds

function getEnvVar(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  // Database
  databaseUrl: () => getEnvVar("DATABASE_URL"),

  // Lifetime of a link, without a maximum
  minTtlSeconds: 60,
  defaultTtlSeconds: 7 * DAY,
  keepAddressDays: 30, // after the end of a link, see deleteOldAddresses in app/shorten.ts

  // Code generation
  codeLength: 12,
  maxCodeRetries: 5,

  // Rate limiting
  rateLimitWindowMs: 60 * 1000, // 1 minute
  rateLimitMaxLinks: 10, // per window and API key
  rateLimitMaxKeys: 10, // new ones per window
  maxKeys: 100, // that work, and as many main keys
  maxProofs: 20, // in one answer, see proveKey in app/keys.ts

  // Request limits
  maxKeyNameLength: 60,
  maxUrlLength: 8000, // as it is sent. Every browser and server should support that much (RFC 9110, 4.1)
  maxBodyBytes: 10 * 1024,
} as const;
