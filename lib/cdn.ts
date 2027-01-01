/**
 * Lets the network of the host answer repeated clicks. Such a click starts no function and asks
 * no database, so the free plans last and the database can sleep.
 */

const DAY = 24 * 60 * 60; // seconds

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
