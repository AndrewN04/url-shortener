/**
 * Brings the tables of the database up to date, and saves the API key that the settings of a host hold.
 */

import { MAIN_KEY } from "../lib/auth.ts";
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

    // A new key here ends every main key before it. One that was the main key already changes nothing:
    // the extension can have put another one in its place since then
    const hash = hashApiKey(apiKey);
    await db.begin(async (transaction) => {
        await transaction.unsafe(START);
        const [key] = await transaction`SELECT note, revoked_at FROM api_keys WHERE key_hash = ${hash}`;
        if (key?.revoked_at) {
            console.log("The key in API_KEY was replaced or revoked, and stays revoked. Every other key works as before.");
            return;
        }
        if (key?.note !== MAIN_KEY) {
            await transaction`UPDATE api_keys SET revoked_at = NOW() WHERE note = ${MAIN_KEY} AND revoked_at IS NULL`;
            await (key
                ? transaction`UPDATE api_keys SET note = ${MAIN_KEY} WHERE key_hash = ${hash}`
                : transaction`INSERT INTO api_keys (key_hash, note) VALUES (${hash}, ${MAIN_KEY})`);
        }
        console.log("✓ The key in API_KEY works");
    });
}
