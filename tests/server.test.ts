/**
 * Tests for server.ts: where each address leads, and the headers of every answer
 */

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { homePage } from "@/app/home";
import { config } from "@/lib/config";
import { SECURITY_HEADERS } from "@/lib/headers";
import server from "@/server";
import { breakDatabase, insert, resetDatabase } from "./fake-postgres";

vi.mock("@/app/home", { spy: true });

const TARGET = "https://example.com/path?q=1";

/** Sends "GET /path" and gives the answer. */
const send = (line: string) => {
    const [method, path] = line.split(" ");
    return server.fetch(new Request(`https://go.example.com${path}`, { method }));
};

beforeEach(() => {
    resetDatabase();
    insert("api_keys", { key_id: "key-1", key_hash: "hash" });
    insert("links", { code: "hT7mK2pQx9Rb", url: TARGET, created_by_key_id: "key-1" });
    insert("links", { code: "EndedLink234", url: TARGET, created_by_key_id: "key-1", expires_at: "2026-01-01T00:00:00.000Z" });
});

describe("an address", () => {
    it.each([
        ["GET /", 200, "<title>Short links</title>"],
        ["GET /privacy", 200, "<title>Privacy</title>"],
        ["GET /privacy/", 200, "<title>Privacy</title>"],
        ["GET /privacy?from=store", 200, "<title>Privacy</title>"],
        ["GET /contact", 404, "<b>7</b> characters after the slash"],
        ["GET /health", 200, '{"status":"healthy"}'],
        ["GET /EndedLink234", 410, "This link has ended"],
        ["GET /nope", 404, "<b>4</b> characters after the slash"],
        ["GET /robots.txt", 404, "No such link"],
        ["GET /a/b", 404, "No such link"],
        ["GET /api", 404, "No such link"],
        ["GET //evil.com/x", 404, "No such link"],
        ["GET /%zz", 404, "<b>3</b> characters after the slash"],
        ["GET /hT7mK2pQx9Rb%E2%80%9D", 404, "<b>13</b> characters after the slash"],
        ["POST /api/v1/shorten", 401, "Missing Authorization header"],
        ["POST /api/v1/shorten/", 401, "Missing Authorization header"],
        ["GET /api/v1/keys", 401, "Missing Authorization header"],
        ["POST /api/v1/keys", 401, "Missing Authorization header"],
        ["POST /api/v1/keys/revoke", 401, "Missing Authorization header"],
        ["GET /api/v1/nothing", 404, "No such link"],
    ])("should lead to the right place with %s", async (line, status, text) => {
        const response = await send(line);
        expect(response.status).toBe(status);
        expect(await response.text()).toContain(text);
        expect(response.headers.has("location")).toBe(false);
    });

    it.each(["GET /hT7mK2pQx9Rb", "GET /hT7mK2pQx9Rb/", "GET /hT7mK2pQx9Rb?utm=x", "GET /%68T7mK2pQx9Rb", "HEAD /hT7mK2pQx9Rb"])(
        "should lead to the target of the link with %s",
        async (line) => {
            const response = await send(line);
            expect(response.status).toBe(302);
            expect(response.headers.get("location")).toBe(TARGET);
        }
    );

    it.each([
        ["POST /", 405, "GET, HEAD, OPTIONS"],
        ["DELETE /hT7mK2pQx9Rb", 405, "GET, HEAD, OPTIONS"],
        ["OPTIONS /privacy", 204, "GET, HEAD, OPTIONS"],
        ["GET /api/v1/shorten", 405, "POST, OPTIONS"],
        ["HEAD /api/v1/shorten", 405, "POST, OPTIONS"],
        ["PUT /api/v1/shorten", 405, "POST, OPTIONS"],
        ["OPTIONS /api/v1/shorten", 204, "POST, OPTIONS"],
        ["DELETE /api/v1/keys", 405, "GET, HEAD, POST, OPTIONS"],
        ["OPTIONS /api/v1/keys", 204, "GET, HEAD, POST, OPTIONS"],
        ["GET /api/v1/keys/revoke", 405, "POST, OPTIONS"],
    ])("should say which methods it has with %s", async (line, status, allow) => {
        const response = await send(line);
        expect([response.status, response.headers.get("allow"), await response.text()]).toEqual([status, allow, ""]);
    });

    it("should be answered at once when it has 16,000 slashes", async () => {
        const start = performance.now();
        expect((await send(`GET ${"/".repeat(16_000)}x`)).status).toBe(404);
        expect(performance.now() - start).toBeLessThan(200);
    });
});

describe("the headers", () => {
    it.each([
        ["GET /", 200], ["GET /hT7mK2pQx9Rb", 302], ["GET /nope", 404], ["GET /a/b", 404], ["POST /", 405], ["GET /EndedLink234", 410],
        ["OPTIONS /", 204], ["GET /health", 200], ["POST /api/v1/shorten", 401], ["OPTIONS /api/v1/shorten", 204],
    ])("should protect the answer to %s", async (line, status) => {
        const response = await send(line);
        expect(response.status).toBe(status);
        expect(Object.fromEntries(response.headers)).toMatchObject(lowerCase(SECURITY_HEADERS));
        expect(response.headers.has("x-powered-by")).toBe(false);
    });

    it("should let only the contact page send something, and only to the service of its form", async () => {
        vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "go.a04.dev");
        vi.stubEnv("WEB3FORMS_ACCESS_KEY", "key-of-the-form");
        const strict = SECURITY_HEADERS["Content-Security-Policy"];
        const open = "form-action https://api.web3forms.com https://web3forms.com; connect-src https://api.web3forms.com";

        for (const [line, policy] of [
            ["GET /contact", strict.replace("form-action 'none'", open)], ["GET /contact/", strict.replace("form-action 'none'", open)],
            ["GET /", strict], ["GET /privacy", strict], ["GET /nope", strict], ["OPTIONS /contact", strict],
        ] as const) {
            const { headers } = await send(line);
            expect(Object.fromEntries(headers)).toMatchObject(lowerCase({ ...SECURITY_HEADERS, "Content-Security-Policy": policy }));
        }
        vi.unstubAllEnvs();
    });

    it("should protect the answers when something fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        breakDatabase();
        vi.mocked(homePage).mockImplementationOnce(() => { throw new Error("a mistake in the page"); });

        for (const [line, status] of [["GET /hT7mK2pQx9Rb", 503], ["GET /health", 503], ["GET /", 500]] as const) {
            const response = await send(line);
            expect(response.status).toBe(status);
            expect(Object.fromEntries(response.headers)).toMatchObject(lowerCase(SECURITY_HEADERS));
            expect(await response.text()).not.toMatch(/a mistake|CONNECTION_CLOSED/);
        }
        vi.restoreAllMocks();
    });

    it("should let the extension read the answers of the API, and of nothing else", async () => {
        for (const line of ["OPTIONS /api/v1/shorten", "POST /api/v1/shorten", "GET /api/v1/shorten", "OPTIONS /api/v1/keys", "GET /api/v1/keys"]) {
            expect(Object.fromEntries((await send(line)).headers)).toMatchObject({
                "access-control-allow-origin": "*",
                "access-control-allow-headers": "Authorization, Content-Type",
                "access-control-expose-headers": "Retry-After, X-RateLimit-Remaining, X-RateLimit-Reset",
            });
        }
        for (const line of ["GET /", "GET /hT7mK2pQx9Rb", "GET /health", "OPTIONS /"]) {
            expect((await send(line)).headers.has("access-control-allow-origin")).toBe(false);
        }
    });

    it.each(["GET /", "GET /privacy", "GET /nope", "GET /a/b", "GET /EndedLink234"])("should let the network keep %s", async (line) => {
        expect((await send(line)).headers.get("vercel-cdn-cache-control")).toBe("max-age=86400");
    });

    it("should be the same in vercel.json, where the files in public/ get them", () => {
        const [everywhere] = JSON.parse(readFileSync("vercel.json", "utf8")).headers;
        expect(everywhere).toEqual({
            source: "/((?!contact).*)", // the contact page has a policy of its own
            headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })),
        });
    });
});

describe("vercel.json", () => {
    it("should refuse large uploads, which use up the free plan, but leave room for the answer of the API", () => {
        const [tooLarge, unknownLength] = JSON.parse(readFileSync("vercel.json", "utf8")).routes;
        const refused = { src: "/(.*)", mitigate: { action: "deny" } };
        expect(tooLarge).toMatchObject({ ...refused, has: [{ type: "header", key: "content-length" }] });
        expect(tooLarge.has[0].value.gt).toBeGreaterThan(config.maxBodyBytes);
        expect(unknownLength).toMatchObject({
            ...refused, methods: ["POST", "PUT", "PATCH", "DELETE"], missing: [{ type: "header", key: "content-length" }],
        });
    });
});

const lowerCase = (headers: Record<string, string>) =>
    Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
