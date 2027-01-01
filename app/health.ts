import { getDb } from "../lib/db.ts";

/** GET /health - Does the database answer? */
export async function health(): Promise<Response> {
    try {
        await getDb()`SELECT 1`;
        return Response.json({ status: "healthy" });
    } catch {
        return Response.json({ status: "unhealthy" }, { status: 503 });
    }
}
