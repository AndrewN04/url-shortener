/**
 * GET /:code - Redirect to the original URL
 *
 * Returns:
 *   302 redirect if link is valid
 *   404 if link not found
 *   410 if link expired or revoked
 *   503 if the database fails
 */

import { keep } from "../lib/cdn.ts";
import { config } from "../lib/config.ts";
import { describeError, getDb, TEXT } from "../lib/db.ts";
import { linkProblemPage } from "../lib/link-page.ts";

interface LinkRecord {
    url: string;
    expires_at: Date | null;
    revoked_at: Date | null;
}

export async function followLink(code: string): Promise<Response> {
    // No link has such a code, so a bot that tries /admin does not wake the database
    if (code.length !== config.codeLength || !/^[a-zA-Z0-9]+$/.test(code)) {
        return linkProblemPage("missing", { code });
    }

    // Look up the link
    let link: LinkRecord | undefined;
    try {
        const sql = getDb();
        const result = await sql`
            SELECT url, expires_at, revoked_at
            FROM links
            WHERE code = ${sql.typed(code, TEXT)}
            LIMIT 1
        `;
        link = result[0] as LinkRecord | undefined;
    } catch (error) {
        console.error("Link lookup failed:", describeError(error));
        return linkProblemPage("unavailable");
    }

    if (!link) {
        return linkProblemPage("missing", { code });
    }

    // Whichever came first, because an expired link can still be revoked
    const ended = Math.min(Number(link.revoked_at ?? Infinity), Number(link.expires_at ?? Infinity));
    if (link.revoked_at || ended <= Date.now()) {
        return linkProblemPage("expired", { ended: new Date(ended) });
    }

    // Redirect to the original URL
    return new Response(null, {
        status: 302,
        headers: {
            Location: link.url,
            ...keep((ended - Date.now()) / 1000, code),
            "X-Robots-Tag": "noindex",
        },
    });
}
