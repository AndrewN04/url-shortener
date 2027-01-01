/**
 * Create API Key Script
 * Run with: npm run admin:create-key -- --note "my laptop"
 *       or: npm run admin:create-key -- "my laptop"
 *       or: npm run admin:create-key -- --main   (a main key, which can manage all keys)
 *
 * The generated key is printed ONCE and cannot be recovered.
 */

import { parseArgs } from "node:util";
import { MAIN_KEY } from "../lib/auth.ts";
import { generateApiKey, hashApiKey } from "../lib/crypto.ts";
import { getDb } from "../lib/db.ts";
import { fail } from "./fail.ts";

async function createApiKey() {
    const { values, positionals } = parseArgs({
        options: { note: { type: "string" }, main: { type: "boolean" } },
        allowPositionals: true,
    });
    // A note without quotes arrives as one argument for each word
    const note = values.main ? MAIN_KEY : [values.note, ...positionals].join(" ").trim() || null;

    console.log("Creating new API key...\n");

    const sql = getDb();
    const apiKey = generateApiKey();
    const keyHash = hashApiKey(apiKey);

    const result = await sql`
        INSERT INTO api_keys (key_hash, note)
        VALUES (${keyHash}, ${note})
        RETURNING key_id, created_at
    `;
    const { key_id, created_at } = result[0]!;

    console.log(
        "╔════════════════════════════════════════════════════════════════╗"
    );
    console.log(
        "║  NEW API KEY CREATED - SAVE THIS NOW, IT CANNOT BE RECOVERED!  ║"
    );
    console.log(
        "╠════════════════════════════════════════════════════════════════╣"
    );
    console.log(`║  Key ID:     ${key_id}`);
    console.log(`║  Created:    ${created_at}`);
    if (note) {
        console.log(`║  Note:       ${note}`);
    }
    console.log(
        "╠════════════════════════════════════════════════════════════════╣"
    );
    console.log(`║  API KEY:    ${apiKey}`);
    console.log(
        "╚════════════════════════════════════════════════════════════════╝"
    );
    console.log("\nStore this key securely. It will NOT be shown again.");
}

createApiKey().catch(fail);
