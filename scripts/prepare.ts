/**
 * Brings the tables of the database up to date, and saves the API key that the settings of a host hold.
 */

import { connect } from "../lib/db.ts";
import { hashApiKey } from "../lib/crypto.ts";
import { migrations } from "../lib/migrations.ts";

// Migration 1 makes this table too, but the list of versions is read before it runs.
// The number of the lock has no meaning: a second run that starts meanwhile waits for the same one.
const START = `
    SELECT pg_advisory_xact_lock(20270101);
    CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
`;

export async function prepare(apiKey?: string) {
    const db = connect({ query_timeout: 0 }); // a migration can be slow, or wait for another run
    let applied = 0;
    for (const { version, name, sql } of migrations) {
        // All of it or nothing, so a migration that fails can run again
        await db.begin(async (transaction) => {
            await transaction.unsafe(START);
            const rows = await transaction`SELECT 1 FROM schema_migrations WHERE version = ${version}`;

            if (rows.length > 0) {
                console.log(`✓ Migration ${version} (${name}) already applied`);
                return;
            }

            console.log(`→ Applying migration ${version}: ${name}...`);
            await transaction.unsafe(sql);
            await transaction`INSERT INTO schema_migrations (version, name) VALUES (${version}, ${name})`;
            applied++;
        });
    }
    console.log(`\n✓ Migration complete. Applied ${applied} migration(s).`);

    if (!apiKey) return;

    // Of all keys that came from these settings, only the one that stands there now works
    const hash = hashApiKey(apiKey);
    await db.begin(async (transaction) => {
        await transaction.unsafe(START);
        await transaction`
            UPDATE api_keys SET revoked_at = NOW()
            WHERE note = 'API_KEY' AND key_hash <> ${hash} AND revoked_at IS NULL
        `;
        const [key] = await transaction`SELECT revoked_at FROM api_keys WHERE key_hash = ${hash}`;
        if (!key) await transaction`INSERT INTO api_keys (key_hash, note) VALUES (${hash}, 'API_KEY')`;
        console.log(
            key?.revoked_at
                ? "The key in API_KEY was revoked, and stays revoked. Put a new one there."
                : "✓ The key in API_KEY works"
        );
    });
}
