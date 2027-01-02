/**
 * Helpers for API routes: the key of a request, its body and its errors
 */

import { config } from "./config.ts";
import { hashesOf } from "./crypto.ts";
import { TEXT, TIMESTAMPTZ, type Sql } from "./db.ts";

/** The note of a main key, which can manage all keys. scripts/prepare.ts gives it to the key in API_KEY. */
export const MAIN_KEY = "API_KEY";

type AuthResult =
    | { authenticated: true; keyId: string; isMain: boolean; recentLinks: Date[] }
    | { authenticated: false; error: string };

interface ApiKeyRecord {
    key_id: string;
    note: string | null;
    revoked_at: Date | null;
    linked_at: Date | null;
}

/**
 * Extract Bearer token from Authorization header
 */
function extractBearerToken(request: Request): string | null {
    const authHeader = request.headers.get("authorization");
    if (!authHeader) return null;

    const parts = authHeader.split(" ");
    if (parts.length !== 2 || parts[0]?.toLowerCase() !== "bearer") {
        return null;
    }

    return parts[1] ?? null;
}

/**
 * Authenticate a request using Bearer token
 * Returns the key_id if valid, and when the key made the links of the last minute, newest first. Or an error
 */
export async function authenticateRequest(
    request: Request,
    sql: Sql
): Promise<AuthResult> {
    const token = extractBearerToken(request);

    if (!token) {
        return {
            authenticated: false,
            error: "Missing Authorization header",
        };
    }

    // Validate token format
    if (!token.startsWith("sk_") || token.length !== 67) {
        return {
            authenticated: false,
            error: "Invalid API key format",
        };
    }

    // Hash the token and look it up, with one row for each recent link, and one row when there is none
    // shortcut: this and the INSERT in app/shorten.ts read the whole table of links, add an index on
    // links(created_at) above 50,000 links
    const [hash, plainHash] = hashesOf(token);
    const windowStart = new Date(Date.now() - config.rateLimitWindowMs).toISOString();

    const result = await sql<ApiKeyRecord[]>`
        SELECT key_id, note, api_keys.revoked_at, links.created_at AS linked_at
        FROM api_keys
        LEFT JOIN links ON created_by_key_id = key_id AND links.created_at > ${sql.typed(windowStart, TIMESTAMPTZ)}
        WHERE key_hash IN (${sql.typed(hash, TEXT)}, ${sql.typed(plainHash, TEXT)})
        ORDER BY links.created_at DESC
    `;

    // With API_KEY_PEPPER, a key can be there twice: under its own hash, and under the one of its check code
    const key = result.find(({ note }) => note === MAIN_KEY) ?? result[0];
    if (!key) {
        return {
            authenticated: false,
            error: "Invalid API key",
        };
    }

    // Check if revoked
    if (result.some((row) => row.revoked_at)) {
        return {
            authenticated: false,
            error: "API key has been revoked",
        };
    }

    return {
        authenticated: true,
        keyId: key.key_id,
        isMain: key.note === MAIN_KEY,
        recentLinks: result.flatMap((row) => row.linked_at ?? []),
    };
}

/** The body as JSON, or the answer that refuses it */
export async function readJson<T>(request: Request): Promise<T | null | Response> {
    const chunks: Uint8Array[] = [];
    let size = 0;

    // Reads to the end even when it is too large: stopping early can close the connection before the answer
    for await (const chunk of request.body ?? []) {
        size += chunk.length;
        if (size <= config.maxBodyBytes) chunks.push(chunk);
    }
    if (size > config.maxBodyBytes) return errorResponse("Request body too large", 413);

    try {
        return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
    } catch {
        return errorResponse("Invalid JSON body");
    }
}

/**
 * Create a JSON error response
 */
export function errorResponse(
    message: string,
    status: number = 400
): Response {
    return Response.json({ error: message }, { status });
}

/**
 * Create a 401 Unauthorized response
 */
export function unauthorizedResponse(message: string): Response {
    return Response.json(
        { error: message },
        {
            status: 401,
            headers: {
                "WWW-Authenticate": 'Bearer realm="api"',
            },
        }
    );
}
