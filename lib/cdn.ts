/**
 * Lets the network of the host answer repeated clicks. Such a click starts no function and asks
 * no database, so the free plans last and the database can sleep.
 */

const DAY = 24 * 60 * 60; // seconds

/** The part of Vercel's own package @vercel/functions that this needs, without its 25 packages */
type Vercel = { get?(): { purge?: { dangerouslyDeleteByTag(tag: string): Promise<void> } } | undefined };

/** Makes the network of Vercel forget every answer with this tag. Every other host keeps none, so there it does nothing. */
export async function clear(tag: string): Promise<void> {
    const vercel = (globalThis as { [name: symbol]: Vercel | undefined })[Symbol.for("@vercel/request-context")];
    await vercel?.get?.()?.purge?.dangerouslyDeleteByTag(tag);
}

/**
 * The headers for an answer that stays true for the given number of seconds, kept for a day at most
 * A browser asks every time, so clearing the tag ends a revoked link for everybody at once.
 */
export function keep(seconds = DAY, tag?: string): Record<string, string> {
    return {
        "Cache-Control": "public, max-age=0, must-revalidate",
        "Vercel-CDN-Cache-Control": `max-age=${Math.min(DAY, Math.floor(seconds))}`,
        ...(tag && { "Vercel-Cache-Tag": tag }),
    };
}
