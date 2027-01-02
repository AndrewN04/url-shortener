/**
 * Tests for POST /api/v1/shorten
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shorten } from "@/app/shorten";
import { generateShortCode, hashApiKey } from "@/lib/crypto";
import { breakDatabase, insert, resetDatabase, rows } from "./fake-postgres";

vi.mock("@/lib/crypto", { spy: true });

const NOW = "2027-01-01T12:00:30.500Z";
const KEY = `sk_${"a".repeat(64)}`;
const OTHER_KEY = `sk_${"b".repeat(64)}`;
const REVOKED_KEY = `sk_${"c".repeat(64)}`;
const UNKNOWN_KEY = `sk_${"d".repeat(64)}`;
const url = "https://example.com/page";
const OTHER_HEADERS = { "x-forwarded-host": "evil.example", forwarded: "host=evil.example;proto=http" };

interface Sender {
    at?: string;
    key?: string;
    headers?: Record<string, string>;
}

/** Sends a request. A string or a stream goes out as it is, anything else as JSON. */
function send(body: unknown, { at = "https://go.example.com", key = KEY, headers }: Sender = {}) {
    const raw = typeof body === "string" || body instanceof ReadableStream;
    return shorten(
        new Request(`${at}/api/v1/shorten`, {
            method: "POST",
            headers: {
                host: "go.example.com",
                ...(key && { authorization: `Bearer ${key}` }),
                ...headers,
            },
            body: raw ? body : JSON.stringify(body),
            duplex: "half",
        })
    );
}

const answerOf = async (response: Response) => ({
    status: response.status,
    body: (await response.json()) as { shortUrl: string; code: string; expiresAt: string | null },
});
const refusal = (status: number, error: string) => ({ status, body: { error } });

describe("POST /api/v1/shorten", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
        resetDatabase();
        insert("api_keys", { key_id: "key-1", key_hash: hashApiKey(KEY) });
        insert("api_keys", { key_id: "key-2", key_hash: hashApiKey(OTHER_KEY) });
        insert("api_keys", { key_id: "key-3", key_hash: hashApiKey(REVOKED_KEY), revoked_at: NOW });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
        vi.resetAllMocks();
    });

    it("should store the link and answer with its address", async () => {
        const response = await send({ url: "https://example.com/a b", ttl: 3600 });

        expect(response.headers.get("x-ratelimit-remaining")).toBe("9");
        const { status, body } = await answerOf(response);
        expect(status).toBe(201);
        expect(body).toEqual({
            shortUrl: `https://go.example.com/${body.code}`,
            code: expect.stringMatching(/^[a-zA-Z0-9]{12}$/),
            expiresAt: "2027-01-01T13:00:30.500Z",
        });
        expect(rows("links")).toMatchObject([
            {
                code: body.code,
                url: "https://example.com/a%20b",
                expires_at: "2027-01-01T13:00:30.500Z",
                revoked_at: null,
                created_by_key_id: "key-1",
            },
        ]);
    });

    it.each([
        ["on your PC", "http://localhost", { host: "localhost:3000" }, "http://localhost:3000"],
        ["behind a proxy with https", "http://localhost", { "x-forwarded-proto": "https" }, "https://go.example.com"],
        ["behind two of them", "http://localhost", { "x-forwarded-proto": "https, http" }, "https://go.example.com"],
        ["behind a proxy without https", "http://localhost", { "x-forwarded-proto": "http" }, "http://go.example.com"],
        ["without a Host header", "https://links.example.com", { host: "" }, "https://links.example.com"],
        ["whatever other headers say", "https://go.example.com", OTHER_HEADERS, "https://go.example.com"],
    ])("should give an address that works %s", async (_, at, headers, start) => {
        const { body } = await answerOf(await send({ url }, { at, headers }));
        expect(body.shortUrl).toBe(`${start}/${body.code}`);
    });

    describe("lifetime", () => {
        const LAST = (Date.parse("9999-12-31T23:59:59.500Z") - Date.parse(NOW)) / 1000;

        it.each([
            [undefined, "2027-01-08T12:00:30.500Z"],
            [60, "2027-01-01T12:01:30.500Z"],
            [157_680_000, "2031-12-31T12:00:30.500Z"],
            [LAST, "9999-12-31T23:59:59.500Z"],
        ])("should go with the ttl %j until %s", async (ttl, end) => {
            const { body } = await answerOf(await send({ url, ttl }));
            expect(body.expiresAt).toBe(end);
            expect(rows("links")).toMatchObject([{ expires_at: end }]);
        });

        it("should have no end with the ttl \"never\"", async () => {
            const { status, body } = await answerOf(await send({ url, ttl: "never" }));
            expect([status, body.expiresAt]).toEqual([201, null]);
            expect(rows("links")).toMatchObject([{ code: body.code, expires_at: null }]);
        });

        it.each([LAST + 1, Number.MAX_VALUE])("should be refused when it goes past the year 9999: %j", async (ttl) => {
            expect(await answerOf(await send({ url, ttl }))).toEqual(
                refusal(400, 'TTL is too long, use "never" for a link without an end')
            );
        });
    });

    describe("a request that is not valid", () => {
        it.each([
            [undefined, "Invalid JSON body"],
            ["", "Invalid JSON body"],
            ["{", "Invalid JSON body"],
            ["null", "Missing required field: url"],
            ["[]", "Missing required field: url"],
            [`[{"url":"${url}"}]`, "Missing required field: url"],
            ["5", "Missing required field: url"],
            ['"text"', "Missing required field: url"],
            ["true", "Missing required field: url"],
            ["{}", "Missing required field: url"],
            ['{"url":""}', "Missing required field: url"],
            ['{"url":5}', "Missing required field: url"],
            [`{"url":"${url}","ttl":"3600"}`, 'TTL must be an integer or "never"'],
            [`{"url":"${url}","ttl":"Never"}`, 'TTL must be an integer or "never"'],
            [`{"url":"${url}","ttl":90.5}`, 'TTL must be an integer or "never"'],
            [`{"url":"${url}","ttl":1e999}`, 'TTL must be an integer or "never"'],
            [`{"url":"${url}","ttl":null}`, 'TTL must be an integer or "never"'],
            [`{"url":"${url}","ttl":0}`, "TTL must be at least 60 seconds"],
            [`{"url":"${url}","ttl":59}`, "TTL must be at least 60 seconds"],
            [`{"url":"${url}","ttl":-60}`, "TTL must be at least 60 seconds"],
            ['{"url":"ftp://example.com/"}', "Only http and https URLs are allowed"],
        ])("should get a 400 for %s", async (body, error) => {
            expect(await answerOf(await send(body))).toEqual(refusal(400, error));
            expect(rows("links")).toEqual([]);
        });
    });

    describe("size of the body", () => {
        const padded = (bytes: number) => JSON.stringify({ url }).padEnd(bytes);

        it("should be at most 10,240 bytes", async () => {
            expect((await send(padded(10_240))).status).toBe(201);
            expect(await answerOf(await send(padded(10_241)))).toEqual(refusal(413, "Request body too large"));
            expect(rows("links")).toHaveLength(1);
        });

        it.each([
            ["a Content-Length that is too low", "{".padEnd(10_241), { "content-length": "20" }],
            ["letters of two bytes", JSON.stringify({ url, note: "é".repeat(5_200) }), undefined],
            ["many small pieces", new Blob(Array(11).fill("{".padEnd(1024))).stream(), undefined],
        ])("should be counted with %s", async (_, body, headers) => {
            expect((await send(body, { headers })).status).toBe(413);
        });

        it("should allow a byte order mark, which some tools write in front of JSON", async () => {
            expect((await send(`\uFEFF${JSON.stringify({ url })}`)).status).toBe(201);
        });
    });

    describe("without a valid key", () => {
        it.each([
            ["no key", "", "Missing Authorization header"],
            ["a key of another form", "sk_short", "Invalid API key format"],
            ["a key without sk_", "a".repeat(67), "Invalid API key format"],
            ["a key that does not exist", UNKNOWN_KEY, "Invalid API key"],
            ["a revoked key", REVOKED_KEY, "API key has been revoked"],
        ])("should get a 401 for %s", async (_, key, error) => {
            const response = await send({ url }, { key });

            expect(response.headers.get("www-authenticate")).toBe('Bearer realm="api"');
            expect(await answerOf(response)).toEqual(refusal(401, error));
            expect(rows("links")).toEqual([]);
        });
    });

    it("should make no link when the key gets revoked while the body is on its way", async () => {
        const body = new ReadableStream({
            pull(stream) { // the server asks for the body only after it has checked the key
                resetDatabase();
                insert("api_keys", { key_id: "key-1", key_hash: hashApiKey(KEY), revoked_at: NOW });
                stream.enqueue(new TextEncoder().encode(JSON.stringify({ url })));
                stream.close();
            },
        }, { highWaterMark: 0 });
        expect(await answerOf(await send(body))).toEqual(refusal(401, "API key has been revoked"));
        expect(rows("links")).toEqual([]);
    });

    it("should read Bearer in any case, and no other scheme", async () => {
        const withScheme = (scheme: string) => send({ url }, { headers: { authorization: `${scheme} ${KEY}` } });
        expect((await withScheme("bearer")).status).toBe(201);
        expect((await withScheme("Basic")).status).toBe(401);
        expect((await send({ url }, { headers: { authorization: `Bearer ${KEY} ${KEY}` } })).status).toBe(401);
    });

    describe("rate limit", () => {
        it("should refuse the 11th link of a key in a minute", async () => {
            for (const left of [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]) {
                const response = await send({ url });
                expect([response.status, response.headers.get("x-ratelimit-remaining")]).toEqual([201, `${left}`]);
                vi.advanceTimersByTime(2_000);
            }

            const response = await send({ url });

            expect(Object.fromEntries(response.headers)).toMatchObject({
                "retry-after": "40",
                "x-ratelimit-remaining": "0",
                "x-ratelimit-reset": "2027-01-01T12:01:30.500Z", // the first link is a minute old
            });
            expect(await answerOf(response)).toEqual(refusal(429, "Rate limit exceeded"));
            expect(rows("links")).toHaveLength(10);
            expect((await send({ url }, { key: OTHER_KEY })).status).toBe(201);

            vi.advanceTimersByTime(40_000);
            expect((await send({ url })).status).toBe(201);
            expect((await send({ url })).status).toBe(429);
        });

        it("should wait for the 10th newest link when more were made at the same moment", async () => {
            for (let second = 11; second <= 22; second++) {
                const created_at = `2027-01-01T12:00:${second}.000Z`;
                insert("links", { code: `link ${second}`, url, created_at, created_by_key_id: "key-1" });
            }
            const { status, headers } = await send({ url });
            expect([status, headers.get("x-ratelimit-reset")]).toEqual([429, "2027-01-01T12:01:13.000Z"]);
        });

        it("should hold when all requests come at once", async () => {
            const answers = await Promise.all(Array.from({ length: 50 }, () => send({ url })));
            expect(answers.filter(({ status }) => status === 201)).toHaveLength(10);
            expect(rows("links")).toHaveLength(10);

            const refused = answers.filter(({ status }) => status !== 201);
            expect(refused.map(({ status, headers }) => [status, headers.get("retry-after")])).toEqual(
                Array(40).fill([429, "60"])
            );
        });

        it("should count links, and not requests that failed", async () => {
            for (let i = 1; i <= 10; i++) expect((await send("{")).status).toBe(400);
            expect((await send({ url })).headers.get("x-ratelimit-remaining")).toBe("9");
        });
    });

    it("should check the key, then the limit, then the size, then the content", async () => {
        const wrong = "{".padEnd(10_241);
        expect((await send(wrong, { key: UNKNOWN_KEY })).status).toBe(401);
        expect((await send(wrong)).status).toBe(413);
        for (let i = 1; i <= 10; i++) await send({ url });
        expect((await send(wrong)).status).toBe(429);
    });

    describe("a code that is taken", () => {
        const taken = { code: "TAKENcode234", url: "https://example.com/first" };

        beforeEach(() => insert("links", { ...taken, created_by_key_id: "key-2" }));

        it("should be left alone, and another one is used", async () => {
            vi.mocked(generateShortCode).mockReturnValueOnce(taken.code).mockReturnValueOnce("FREEcode2345");
            const { status, body } = await answerOf(await send({ url }));
            expect([status, body.shortUrl]).toEqual([201, "https://go.example.com/FREEcode2345"]);
            expect(rows("links")).toMatchObject([taken, { code: "FREEcode2345", url }]);
        });

        it("should end in a 500 after 5 tries", async () => {
            vi.mocked(generateShortCode).mockReturnValue(taken.code);
            expect(await answerOf(await send({ url }))).toEqual(refusal(500, "Failed to generate unique code"));
            expect(generateShortCode).toHaveBeenCalledTimes(5);
            expect(rows("links")).toMatchObject([taken]);
        });
    });

    describe("a link that ended 30 days ago", () => {
        const OLD = "2026-12-02T12:00:30.499Z"; // a millisecond longer ago
        const NOT_YET = "2026-12-02T12:00:30.500Z";
        const LATER = "2027-06-01T00:00:00.000Z";

        it.each([
            ["goes when it expired", { expires_at: OLD }, ""],
            ["goes when it was revoked", { expires_at: LATER, revoked_at: OLD }, ""],
            ["goes when it was revoked and had no end", { revoked_at: OLD }, ""],
            ["goes when it was revoked a while after its end", { expires_at: OLD, revoked_at: NOT_YET }, ""],
            ["stays for 30 days after its end", { expires_at: NOT_YET }, url],
            ["stays for 30 days after it was revoked", { expires_at: LATER, revoked_at: NOT_YET }, url],
            ["stays while the link works", { expires_at: LATER }, url],
            ["stays when the link has no end", {}, url],
        ])("should lose its address with the next new link, which %s", async (_, times, left) => {
            const row = { code: "OLDcode23456", created_by_key_id: "key-2", ...times };
            insert("links", { ...row, url });
            expect((await send("{}")).status).toBe(400);
            expect(rows("links")).toMatchObject([{ url }]);

            expect((await send({ url })).status).toBe(201);
            expect(rows("links")).toMatchObject([{ ...row, url: left }, { url }]);
        });

        it("should keep its address in a preview, which can share its database with the live site", async () => {
            vi.stubEnv("VERCEL_ENV", "preview");
            insert("links", { code: "OLDcode23456", url, created_by_key_id: "key-2", expires_at: OLD });
            expect((await send({ url })).status).toBe(201);
            expect(rows("links")).toMatchObject([{ url }, { url }]);
        });

        it("should lose its address with a later link when there are too many at once", async () => {
            for (let i = 0; i < 10_001; i++) insert("links", { code: `OLD${i}`, url, created_by_key_id: "key-2", expires_at: OLD });
            const left = () => rows("links").filter((row) => row["expires_at"] === OLD && row["url"]).length;
            await send({ url });
            expect(left()).toBe(1);
            await send({ url });
            expect(left()).toBe(0);
        });

        it("should not stop a new link when its address cannot be deleted", async () => {
            const log = vi.spyOn(console, "error").mockImplementation(() => {});
            insert("links", { code: "OLDcode23456", url, created_by_key_id: "key-2", expires_at: OLD });
            breakDatabase(/UPDATE links/);
            expect((await send({ url })).status).toBe(201);
            expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("CONNECTION_CLOSED"));
            expect(rows("links")).toHaveLength(2);
        });
    });

    it.each([/api_keys/, /INTO links/])("should answer 500 when the query for %s fails", async (query) => {
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        breakDatabase(query);
        expect(await answerOf(await send({ url }))).toEqual(refusal(500, "Internal server error"));
        expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("CONNECTION_CLOSED"));
        expect(rows("links")).toEqual([]);
    });
});
