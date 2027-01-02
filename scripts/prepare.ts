/**
 * Brings the tables of the database up to date, and saves the API key that the settings of a host hold.
 * They can have its check code instead, sha256: and the SHA-256 of the key, so that the settings never hold the key itself.
 */

import { MAIN_KEY } from "../lib/auth.ts";
import { connect } from "../lib/db.ts";
import { hashesOf } from "../lib/crypto.ts";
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
    const [hash, plainHash = hash] = apiKey.startsWith("sha256:") ? [apiKey.slice(7)] : hashesOf(apiKey);
    await db.begin(async (transaction) => {
        await transaction.unsafe(START);
        const keys = await transaction`SELECT key_id, note, revoked_at FROM api_keys WHERE key_hash IN (${hash}, ${plainHash})`;
        if (keys.some((key) => key.revoked_at)) {
            console.log("The key in API_KEY was replaced or revoked, and stays revoked. Every other key works as before.");
            return;
        }
        if (!keys.some((key) => key.note === MAIN_KEY)) {
            // Waits for keys that are being made right now: the next query would not see them, and the one of a thief would stay
            await transaction.unsafe("LOCK TABLE api_keys IN SHARE ROW EXCLUSIVE MODE");
            await transaction`UPDATE api_keys SET revoked_at = NOW() WHERE note = ${MAIN_KEY} AND revoked_at IS NULL`;
            await (keys[0]
                ? transaction`UPDATE api_keys SET note = ${MAIN_KEY} WHERE key_id = ${keys[0].key_id}`
                : transaction`INSERT INTO api_keys (key_hash, note) VALUES (${hash}, ${MAIN_KEY})`);
        }
        console.log("✓ The key in API_KEY works");
    });
}
