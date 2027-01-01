/**
 * List API Keys Script
 * Run with: npm run admin:list-keys
 */

import { getDb } from "../lib/db.ts";
import { fail } from "./fail.ts";

async function listApiKeys() {
    console.log("Listing API keys...\n");

    const sql = getDb();
    const result = await sql`
        SELECT key_id, created_at, note
        FROM api_keys
        WHERE revoked_at IS NULL
        ORDER BY created_at DESC
    `;

    if (result.length === 0) {
        console.log("No active API keys found.");
        console.log('\nCreate one with: npm run admin:create-key -- "note"');
        return;
    }

    console.log(`Found ${result.length} active API key(s):\n`);
    console.log("─".repeat(80));

    for (const key of result) {
        console.log(`ACTIVE  ${key.key_id}`);
        console.log(`        Created: ${key.created_at}`);
        if (key.note) {
            console.log(`        Note:    ${key.note}`);
        }
        console.log("─".repeat(80));
    }
}

listApiKeys().catch(fail);
