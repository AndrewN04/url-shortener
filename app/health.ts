import { describeError, getDb } from "../lib/db.ts";

/** GET /health - Does the database answer? */
export async function health(): Promise<Response> {
    try {
        await getDb()`SELECT 1`;
        return Response.json({ status: "healthy" });
    } catch (error) {
        console.error("Health check failed:", describeError(error)); // docs/hosting.md sends people to this line
        return Response.json({ status: "unhealthy" }, { status: 503 });
    }
}
