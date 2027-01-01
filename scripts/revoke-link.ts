/**
 * Revoke shortened link(s)
 * Run with: npm run admin:revoke-link -- --id <id1,id2,...>
 *       or: npm run admin:revoke-link -- --code <code>
 */

import { parseArgs } from "node:util";
import { getDb } from "../lib/db.ts";
import { fail } from "./fail.ts";

async function revokeLink() {
    const { id, code } = parseArgs({
        options: { id: { type: "string" }, code: { type: "string" } },
    }).values;

    if ((id === undefined) === (code === undefined)) {
        throw new Error(
            "Give either --id or --code:\n" +
            "  npm run admin:revoke-link -- --id 5\n" +
            "  npm run admin:revoke-link -- --id 1,2,3,5\n" +
            "  npm run admin:revoke-link -- --code abc123"
        );
    }

    const ids = id?.split(",").map((part) => part.trim());
    const wrong = ids?.find((part) => !/^\d{1,9}$/.test(part));
    if (wrong !== undefined) {
        throw new Error(`"${wrong}" is not the ID of a link. Nothing was revoked.`);
    }

    const sql = getDb();
    const revoked: string[] = [];

    for (const target of ids ?? [code!]) {
        const [link] = ids
            ? await sql`SELECT id, seq_id, code, url, revoked_at FROM links WHERE seq_id = ${target}`
            : await sql`SELECT id, seq_id, code, url, revoked_at FROM links WHERE code = ${target}`;

        if (!link) {
            console.error(`✗ ${target}: not found`);
            process.exitCode = 1;
            continue;
        }

        revoked.push(link.code);
        if (link.revoked_at) {
            console.log(`[${link.seq_id}] ${link.code} was already revoked at ${link.revoked_at}`);
        } else {
            await sql`UPDATE links SET revoked_at = NOW() WHERE id = ${link.id}`;
            console.log(`✓ [${link.seq_id}] Revoked: ${link.code} → ${link.url || "its address is already deleted"}`);
        }
    }

    if (revoked.length > 0) {
        console.log("\nOn Vercel, the network can still send people there for up to a day. To stop it now, run:");
        console.log(`  npx vercel cache dangerously-delete --tag ${revoked.join()}`);
    }
}

revokeLink().catch(fail);
