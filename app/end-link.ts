/**
 * POST /api/v1/links/revoke - Ends a link. The main key can end every link, every other key only its own.
 *
 *   { "code": "hT7mK2pQx9Rb" }
 *   (not DELETE, for the reason in app/keys.ts)
 */

import { authenticateRequest, errorResponse, MAIN_KEY, readJson, unauthorizedResponse } from "../lib/auth.ts";
import { clear } from "../lib/cdn.ts";
import { isShortCode } from "../lib/crypto.ts";
import { describeError, getDb, TEXT, UUID } from "../lib/db.ts";

export async function endLink(request: Request): Promise<Response> {
  try {
    const sql = getDb();
    const key = await authenticateRequest(request, sql);
    if (!key.authenticated) return unauthorizedResponse(key.error);

    const body = await readJson<{ code?: unknown }>(request);
    if (body instanceof Response) return body;
    const code = body?.code;
    if (!code || typeof code !== "string") return errorResponse("Missing required field: code");

    // As with a key, the same request can come twice, and its sender can hold it back until the key is revoked (app/keys.ts)
    const [ended] = !isShortCode(code) ? [] : await sql`
      UPDATE links SET revoked_at = COALESCE(revoked_at, NOW())
      WHERE code = ${sql.typed(code, TEXT)}
        AND EXISTS (
          SELECT 1 FROM api_keys
          WHERE key_id = ${sql.typed(key.keyId, UUID)} AND revoked_at IS NULL
            AND (key_id = created_by_key_id OR note = ${sql.typed(MAIN_KEY, TEXT)})
        )
      RETURNING code
    `;
    if (!ended) return key.isMain ? errorResponse("No link has this code", 404) : errorResponse("This key made no link with this code", 403);

    await clear(code);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Ending a link failed:", describeError(error));
    return errorResponse("Internal server error", 500);
  }
}
