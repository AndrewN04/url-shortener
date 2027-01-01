/**
 * Authentication helpers for API routes
 */

import { config } from "./config.ts";
import { hashApiKey } from "./crypto.ts";
import { TEXT, TIMESTAMPTZ, type Sql } from "./db.ts";

type AuthResult =
    | { authenticated: true; keyId: string; recentLinks: Date[] }
    | { authenticated: false; error: string };

interface ApiKeyRecord {
    key_id: string;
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
    const tokenHash = hashApiKey(token);
    const windowStart = new Date(Date.now() - config.rateLimitWindowMs).toISOString();

    const result = await sql<ApiKeyRecord[]>`
        SELECT key_id, api_keys.revoked_at, links.created_at AS linked_at
        FROM api_keys
        LEFT JOIN links ON created_by_key_id = key_id AND links.created_at > ${sql.typed(windowStart, TIMESTAMPTZ)}
        WHERE key_hash = ${sql.typed(tokenHash, TEXT)}
        ORDER BY links.created_at DESC
    `;

    const key = result[0];
    if (!key) {
        return {
            authenticated: false,
            error: "Invalid API key",
        };
    }

    // Check if revoked
    if (key.revoked_at) {
        return {
            authenticated: false,
            error: "API key has been revoked",
        };
    }

    return {
        authenticated: true,
        keyId: key.key_id,
        recentLinks: result.flatMap((row) => row.linked_at ?? []),
    };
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
