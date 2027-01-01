/**
 * Tests for GET /:code
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followLink } from "@/app/link";
import { linkProblemPage } from "@/lib/link-page";
import { breakDatabase, insert, queries, resetDatabase } from "./fake-postgres";

vi.mock("@/lib/link-page", { spy: true });

const NOW = "2027-01-01T12:00:00.000Z";
const URL = "https://example.com/path?q=1#part";

const addLink = (times: { expires_at?: string; revoked_at?: string }) =>
    insert("links", { code: "hT7mK2pQx9Rb", url: URL, created_by_key_id: "key-1", ...times });

describe("GET /:code", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
        resetDatabase();
        insert("api_keys", { key_id: "key-1", key_hash: "hash" });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("should redirect to the stored URL, without letting a browser or a search engine keep it", async () => {
        addLink({ expires_at: "2027-01-01T12:00:00.001Z" });

        const response = await followLink("hT7mK2pQx9Rb");

        expect(response.status).toBe(302);
        expect(response.headers.get("location")).toBe(URL);
        expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
        expect(response.headers.get("x-robots-tag")).toBe("noindex");
    });

    it("should redirect a link that has no end", async () => {
        addLink({});
        expect((await followLink("hT7mK2pQx9Rb")).status).toBe(302);
    });

    it.each([
        ["for a day", { expires_at: "2027-01-08T12:00:00.000Z" }, 86_400],
        ["for a day when it has no end", {}, 86_400],
        ["only until its end", { expires_at: "2027-01-01T12:10:00.999Z" }, 600],
        ["not at all in its last second", { expires_at: "2027-01-01T12:00:00.999Z" }, 0],
    ])("should let Vercel's network keep a redirect %s", async (_, times, seconds) => {
        addLink(times);

        const { headers } = await followLink("hT7mK2pQx9Rb");

        expect(headers.get("vercel-cdn-cache-control")).toBe(`max-age=${seconds}`);
        expect(headers.get("vercel-cache-tag")).toBe("hT7mK2pQx9Rb");
    });

    it.each([
        ["expired", { expires_at: "2027-01-01T11:59:59.999Z" }, "2027-01-01T11:59:59.999Z"],
        ["expires at this moment", { expires_at: NOW }, NOW],
        ["was revoked before its end", { expires_at: "2027-01-02T12:00:00.000Z", revoked_at: NOW }, NOW],
        ["was revoked after its end", { expires_at: "2026-12-31T12:00:00.000Z", revoked_at: NOW }, "2026-12-31T12:00:00.000Z"],
        ["was revoked and had no end", { revoked_at: NOW }, NOW],
        ["was revoked by a clock that runs ahead", { revoked_at: "2027-01-01T12:00:05.000Z" }, "2027-01-01T12:00:05.000Z"],
    ])("should answer 410 with the time it ended when the link %s", async (_, times, ended) => {
        addLink(times);

        const response = await followLink("hT7mK2pQx9Rb");

        expect(response.status).toBe(410);
        expect(response.headers.has("location")).toBe(false);
        expect(linkProblemPage).toHaveBeenLastCalledWith("expired", { ended: new Date(ended) });
    });

    it("should answer 404 with the code when it does not exist", async () => {
        addLink({});
        expect((await followLink("hT7mK2pQx9Rc")).status).toBe(404);
        expect(linkProblemPage).toHaveBeenLastCalledWith("missing", { code: "hT7mK2pQx9Rc" });
    });

    it.each([
        "robots.txt", "a-b", "a b", "'; --", "hT7mK2pQx9R-", "admin", "hT7mK2pQx9R", "hT7mK2pQx9Rbc",
    ])("should answer 404 for %j without a query", async (code) => {
        expect((await followLink(code)).status).toBe(404);
        expect(linkProblemPage).toHaveBeenLastCalledWith("missing", { code });
        expect(queries).toEqual([]);
    });

    describe("when the database fails", () => {
        it("should answer 503 and log why", async () => {
            const log = vi.spyOn(console, "error").mockImplementation(() => {});
            addLink({});
            breakDatabase();

            const response = await followLink("hT7mK2pQx9Rb");

            expect(response.status).toBe(503);
            expect(log.mock.calls.join()).toContain("CONNECTION_CLOSED");
        });

        it("should keep the connection string out of the log", async () => {
            const log = vi.spyOn(console, "error").mockImplementation(() => {});
            // Pasted with the command in front of it, a mistake that the driver quotes in full
            vi.stubEnv("DATABASE_URL", "psql postgresql://tester:s3cret@db.example.com/links");
            vi.resetModules();
            const { followLink } = await import("@/app/link");

            expect((await followLink("hT7mK2pQx9Rb")).status).toBe(503);

            expect(log.mock.calls.join()).toContain("not a valid URL");
            expect(log.mock.calls.join()).not.toMatch(/s3cret|db\.example\.com/);
            vi.unstubAllEnvs();
        });
    });
});
