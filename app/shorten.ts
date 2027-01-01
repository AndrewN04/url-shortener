/**
 * POST /api/v1/shorten - Create a shortened URL
 *
 * Request:
 *   Authorization: Bearer sk_...
 *   Content-Type: application/json
 *   { "url": "https://example.com", "ttl": 86400 }   ("ttl": "never" for a link without an end)
 *
 * Response:
 *   { "shortUrl": "https://go.a04.dev/abc123", "code": "abc123", "expiresAt": "2026-01-14T..." }
 */

import { describeError, getDb, INTEGER, TEXT, TIMESTAMPTZ, UUID, type Sql } from "../lib/db.ts";
import { config } from "../lib/config.ts";
import { generateShortCode } from "../lib/crypto.ts";
import { validateUrl } from "../lib/url-validation.ts";
import {
  authenticateRequest,
  errorResponse,
  unauthorizedResponse,
} from "../lib/auth.ts";

interface ShortenRequest {
  url?: unknown;
  ttl?: unknown; // seconds, or "never"
}

export async function shorten(request: Request): Promise<Response> {
  try {
    return await createLink(request);
  } catch (error) {
    console.error("Shortening failed:", describeError(error));
    return errorResponse("Internal server error", 500);
  }
}

async function createLink(request: Request): Promise<Response> {
  const sql = getDb();

  // --- Authentication and Rate Limiting ---
  let key = await checkKey(request, sql);
  if (key instanceof Response) return key;

  // --- Parse Request Body ---
  const text = await readBody(request);
  if (text === null) {
    return errorResponse("Request body too large", 413);
  }

  let body: ShortenRequest | null;
  try {
    body = JSON.parse(text);
  } catch {
    return errorResponse("Invalid JSON body");
  }

  const { url, ttl = config.defaultTtlSeconds } = body ?? {};

  if (!url || typeof url !== "string") {
    return errorResponse("Missing required field: url");
  }

  // --- Validate TTL ---
  let expiresAt: string | null = null;
  if (ttl !== "never") {
    if (typeof ttl !== "number" || !Number.isInteger(ttl)) {
      return errorResponse('TTL must be an integer or "never"');
    }
    if (ttl < config.minTtlSeconds) {
      return errorResponse(`TTL must be at least ${config.minTtlSeconds} seconds`);
    }
    const end = new Date(Date.now() + ttl * 1000);
    if (!(end.getTime() < Date.UTC(10_000, 0))) { // a later year has another format
      return errorResponse('TTL is too long, use "never" for a link without an end');
    }
    expiresAt = end.toISOString();
  }

  // --- Validate URL ---
  const target = validateUrl(url);
  if (!target.valid) {
    return errorResponse(target.error);
  }

  // --- Store Link ---
  for (let i = 0; i < config.maxCodeRetries; i++) {
    const code = generateShortCode();
    if (await storeLink(sql, code, target.normalizedUrl, expiresAt, key.keyId)) {
      await deleteOldAddresses(sql);
      const shortUrl = new URL(`/${code}`, request.url);
      shortUrl.host = request.headers.get("host") ?? "";
      // A proxy in front of the server takes care of https, and only this header says so
      if (request.headers.get("x-forwarded-proto")?.startsWith("https")) shortUrl.protocol = "https:";

      return Response.json(
        { shortUrl, code, expiresAt },
        {
          status: 201,
          headers: { "X-RateLimit-Remaining": key.remaining.toString() },
        }
      );
    }

    // The code is taken, or requests at the same moment have used up the limit
    key = await checkKey(request, sql);
    if (key instanceof Response) return key;
  }
  return errorResponse("Failed to generate unique code", 500);
}

/** Gives the key and how many links it has left after this one, or the answer that refuses the request */
async function checkKey(
  request: Request,
  sql: Sql
): Promise<{ keyId: string; remaining: number } | Response> {
  const auth = await authenticateRequest(request, sql);
  if (!auth.authenticated) {
    return unauthorizedResponse(auth.error);
  }

  const last = auth.recentLinks[config.rateLimitMaxLinks - 1];
  if (last) {
    const resetAt = new Date(last.getTime() + config.rateLimitWindowMs);
    const wait = Math.ceil((resetAt.getTime() - Date.now()) / 1000);
    return Response.json(
      { error: "Rate limit exceeded" },
      {
        status: 429,
        headers: {
          "Retry-After": Math.max(1, wait).toString(),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": resetAt.toISOString(),
        },
      }
    );
  }
  return { keyId: auth.keyId, remaining: config.rateLimitMaxLinks - auth.recentLinks.length - 1 };
}

/** Returns the body as text, or null when it is too large */
async function readBody(request: Request): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;

  // Reads to the end even when it is too large: stopping early can close the connection before the answer
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size <= config.maxBodyBytes) chunks.push(chunk);
  }

  return size <= config.maxBodyBytes
    ? new TextDecoder().decode(Buffer.concat(chunks))
    : null;
}

/**
 * Stores the link, and tells if it did. It does not when the code is taken or the key has reached its limit.
 * It counts the links again: requests that come at once all count before the first of them stores its link.
 */
async function storeLink(
  sql: Sql,
  code: string,
  url: string,
  expiresAt: string | null,
  keyId: string
): Promise<boolean> {
  const windowStart = new Date(Date.now() - config.rateLimitWindowMs).toISOString();

  // shortcut: queries that run at the same moment do not count each other, and each process can run 5 (`max` in
  // lib/db.ts), lock the row of the key in a transaction if somebody uses that
  const stored = await sql`
    INSERT INTO links (code, url, expires_at, created_by_key_id)
    SELECT
      ${sql.typed(code, TEXT)},
      ${sql.typed(url, TEXT)},
      ${sql.typed(expiresAt, TIMESTAMPTZ)},
      ${sql.typed(keyId, UUID)}
    WHERE (
      SELECT COUNT(*) FROM links
      WHERE created_by_key_id = ${sql.typed(keyId, UUID)} AND created_at > ${sql.typed(windowStart, TIMESTAMPTZ)}
    ) < CAST(${sql.typed(config.rateLimitMaxLinks, INTEGER)} AS INTEGER)
    ON CONFLICT (code) DO NOTHING
    RETURNING code
  `;
  return stored.length > 0;
}

/**
 * Deletes the address of each link that ended more than 30 days ago. The rest of its row stays, so that its page can
 * still say when it ended. Nothing runs in the background, so each new link does this on every host.
 */
async function deleteOldAddresses(sql: Sql): Promise<void> {
  // A preview can share its database with the live site, which may still run a version that deletes nothing
  if (process.env["VERCEL_ENV"] === "preview") return;

  const limit = new Date(Date.now() - config.keepAddressDays * 24 * 60 * 60 * 1000).toISOString();
  try {
    // Not more at once than a small database can do in its five seconds (lib/db.ts). The next link deletes the rest.
    await sql`
      UPDATE links SET url = ''
      WHERE id IN (
        SELECT id FROM links
        WHERE url <> ''
          AND (expires_at < ${sql.typed(limit, TIMESTAMPTZ)} OR revoked_at < ${sql.typed(limit, TIMESTAMPTZ)})
        LIMIT 10000
      )
    `;
  } catch (error) {
    // The new link is stored, so it gets its answer, and the next one tries this again
    console.error("Deleting old addresses failed:", describeError(error));
  }
}
