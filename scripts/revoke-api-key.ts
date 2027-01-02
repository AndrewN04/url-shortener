/**
 * Revoke API Key Script
 * Run with: npm run admin:revoke-key -- <key_id>
 * The key itself works in place of its ID: a key that has leaked shows no ID.
 */

import { hashesOf } from "../lib/crypto.ts";
import { getDb } from "../lib/db.ts";
import { fail } from "./fail.ts";

async function revokeApiKey() {
    const given = process.argv[2];

    if (!given) {
        throw new Error(
            "Missing key ID. Run: npm run admin:revoke-key -- <key_id>\n" +
            "'npm run admin:list-keys' shows the IDs."
        );
    }

    // No message repeats what was given, because that can be the key itself
    const [hash, plainHash] = hashesOf(given);

    const sql = getDb();
    const result = await sql`
        UPDATE api_keys
        SET revoked_at = NOW()
        WHERE (CAST(key_id AS TEXT) = ${given} OR key_hash IN (${hash}, ${plainHash}))
          AND revoked_at IS NULL
        RETURNING key_id, note, revoked_at
    `;

    if (result.length === 0) {
        const existing = await sql`
            SELECT 1 FROM api_keys WHERE CAST(key_id AS TEXT) = ${given} OR key_hash IN (${hash}, ${plainHash})
        `;
        throw new Error(existing.length > 0 ? "Key was already revoked." : "Key not found.");
    }

    const { key_id, note, revoked_at } = result[0]!;

    console.log("API key revoked successfully.");
    console.log(`  Key ID:     ${key_id}`);
    console.log(`  Note:       ${note ?? "(none)"}`);
    console.log(`  Revoked at: ${revoked_at}`);
}

revokeApiKey().catch(fail);
