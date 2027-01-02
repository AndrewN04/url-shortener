/**
 * /api/v1/keys - The main key looks after all keys. Every other key can only make links and end its own.
 *
 *   GET  /api/v1/keys
 *     { "keys": [{ "id": "...", "name": "my phone", "main": false, "current": false, "createdAt": "...", "lastLinkAt": null }] }
 *   POST /api/v1/keys          { "name": "my phone" }, or { "main": true } for one that takes the place of the main key
 *     { "id": "...", "key": "sk_..." }   (the only time that anybody sees the key)
 *   POST /api/v1/keys/revoke   { "id": "..." }
 *     (not DELETE: a browser sends one without a Content-Length, and vercel.json refuses that)
 *   GET  /api/v1/keys/proof?nonce=...   (without a key)
 *     { "proofs": ["..."] }
 */

import { describeError, getDb, INTEGER, TEXT, TIMESTAMPTZ, UUID, type Sql } from "../lib/db.ts";
import { config } from "../lib/config.ts";
import { generateApiKey, hashApiKey, proofOf } from "../lib/crypto.ts";
import { authenticateRequest, errorResponse, MAIN_KEY, readJson, unauthorizedResponse } from "../lib/auth.ts";

interface KeyRecord {
  key_id: string;
  note: string | null;
  created_at: Date;
  linked_at: Date | null;
}

/**
 * Does the work for the main key, and refuses every other request.
 * A sender can hold the body back until this key was revoked, so each write asks again if the key works.
 */
async function asMainKey(request: Request, work: (sql: Sql, keyId: string) => Promise<Response>): Promise<Response> {
  try {
    const sql = getDb();
    const key = await authenticateRequest(request, sql);
    if (!key.authenticated) return unauthorizedResponse(key.error);
    if (!key.isMain) return errorResponse("Only the main key can manage keys", 403);
    return await work(sql, key.keyId);
  } catch (error) {
    console.error("Managing the keys failed:", describeError(error));
    return errorResponse("Internal server error", 500);
  }
}

export const listKeys = (request: Request) =>
  asMainKey(request, async (sql, keyId) => {
    const found = await sql<KeyRecord[]>`
      SELECT key_id, note, api_keys.created_at, MAX(links.created_at) AS linked_at
      FROM api_keys
      LEFT JOIN links ON created_by_key_id = key_id
      WHERE api_keys.revoked_at IS NULL
      GROUP BY key_id
      ORDER BY api_keys.created_at DESC
    `;
    const keys = found.map(({ key_id, note, created_at, linked_at }) => ({
      id: key_id,
      name: note,
      main: note === MAIN_KEY,
      current: key_id === keyId,
      createdAt: created_at,
      lastLinkAt: linked_at,
    }));
    return Response.json({ keys });
  });

/**
 * While a new server is not there yet, a stranger can take its address. So the setup of the extension asks for this before
 * it sends its key: only a server that has the check code of the key can answer. Keys that work come first, then those that
 * ended last, and not all of them: whoever steals a main key can make many, and anybody can ask for this.
 */
export async function proveKey(request: Request): Promise<Response> {
  const nonce = new URL(request.url).searchParams.get("nonce") ?? "";
  if (!/^[0-9a-f]{64}$/.test(nonce)) return errorResponse("nonce must have 64 characters from 0-9 and a-f");
  try {
    const sql = getDb();
    const keys = await sql<{ key_hash: string }[]>`
      SELECT key_hash FROM api_keys
      WHERE note = ${sql.typed(MAIN_KEY, TEXT)}
      ORDER BY revoked_at DESC NULLS FIRST, created_at DESC
      LIMIT CAST(${sql.typed(config.maxProofs, INTEGER)} AS INTEGER)
    `;
    const host = request.headers.get("host") ?? "";
    return Response.json({ proofs: keys.map(({ key_hash }) => proofOf(key_hash, nonce, host)) });
  } catch (error) {
    console.error("Proving the key failed:", describeError(error));
    return errorResponse("Internal server error", 500);
  }
}

export const createKey = (request: Request) =>
  asMainKey(request, async (sql, keyId) => {
    const body = await readJson<{ name?: unknown; main?: unknown }>(request);
    if (body instanceof Response) return body;

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const isName = name !== MAIN_KEY && name.length <= config.maxKeyNameLength && /^\P{Cc}+$/u.test(name);
    const isMain = body?.main === true;
    if (!isMain && !isName) {
      return errorResponse(`Name must have 1 to ${config.maxKeyNameLength} characters, and "${MAIN_KEY}" is taken`);
    }

    // Main keys count by themselves, so a full list never keeps anybody from replacing a stolen one
    const working = await sql<{ note: string | null }[]>`SELECT note FROM api_keys WHERE revoked_at IS NULL`;
    if (working.filter(({ note }) => (note === MAIN_KEY) === isMain).length >= config.maxKeys) {
      return errorResponse(`The server already has ${config.maxKeys} ${isMain ? "main keys" : "keys"}, so revoke one first`, 409);
    }

    const key = generateApiKey();
    const windowStart = new Date(Date.now() - config.rateLimitWindowMs).toISOString();
    const [made] = await sql<{ key_id: string }[]>`
      INSERT INTO api_keys (key_hash, note)
      SELECT ${sql.typed(hashApiKey(key), TEXT)}, ${sql.typed(isMain ? MAIN_KEY : name, TEXT)}
      WHERE (
        SELECT COUNT(*) FROM api_keys WHERE created_at > ${sql.typed(windowStart, TIMESTAMPTZ)}
      ) < CAST(${sql.typed(config.rateLimitMaxKeys, INTEGER)} AS INTEGER)
        AND EXISTS (SELECT 1 FROM api_keys WHERE key_id = ${sql.typed(keyId, UUID)} AND revoked_at IS NULL)
      RETURNING key_id
    `;
    if (!made) {
      const headers = { "Retry-After": `${config.rateLimitWindowMs / 1000}` };
      return Response.json({ error: "Rate limit exceeded" }, { status: 429, headers });
    }
    return Response.json({ id: made.key_id, key }, { status: 201 });
  });

export const revokeKey = (request: Request) =>
  asMainKey(request, async (sql, keyId) => {
    const body = await readJson<{ id?: unknown }>(request);
    if (body instanceof Response) return body;

    const id = body?.id;
    if (!id || typeof id !== "string") return errorResponse("Missing required field: id");
    if (id === keyId) return errorResponse("A key cannot revoke itself"); // then no key could manage the others

    // A browser sends a request again by itself when the connection breaks, so the second one is fine too
    const revoked = await sql`
      UPDATE api_keys SET revoked_at = COALESCE(revoked_at, NOW())
      WHERE CAST(key_id AS TEXT) = ${sql.typed(id, TEXT)}
        AND EXISTS (SELECT 1 FROM api_keys WHERE key_id = ${sql.typed(keyId, UUID)} AND revoked_at IS NULL)
      RETURNING key_id
    `;
    return revoked.length > 0 ? new Response(null, { status: 204 }) : errorResponse("No key has this ID", 404);
  });
