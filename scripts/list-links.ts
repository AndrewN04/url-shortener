/**
 * List the 50 newest active links
 * Run with: npm run admin:list-links
 */

import { getDb } from "../lib/db.ts";
import { fail } from "./fail.ts";

async function listLinks() {
    const sql = getDb();
    const result = await sql`
        SELECT seq_id, code, url, expires_at, created_at
        FROM links
        WHERE revoked_at IS NULL
          AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY seq_id DESC
        LIMIT 50
    `;

    if (result.length === 0) {
        console.log("No active links found.");
        return;
    }

    console.log(`Found ${result.length} active link(s), 50 at most:\n`);

    for (const row of result) {
        console.log(`[${row.seq_id}] ${row.code}`);
        console.log(`   URL: ${row.url}`);
        console.log(`   Created: ${row.created_at}`);
        console.log(`   Ends: ${row.expires_at ?? "never"}`);
        console.log();
    }
}

listLinks().catch(fail);
