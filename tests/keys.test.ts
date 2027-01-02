/**
 * Tests for /api/v1/keys, where the main key looks after all keys
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashApiKey, hashesOf } from "@/lib/crypto";
import server from "@/server";
import { breakDatabase, insert, queries, resetDatabase, rows } from "./fake-postgres";

const NOW = "2027-01-01T12:00:30.500Z";
const MAIN = `sk_${"a".repeat(64)}`;
const PHONE = `sk_${"b".repeat(64)}`;
const REVOKED = `sk_${"c".repeat(64)}`;
const UNKNOWN = `sk_${"d".repeat(64)}`;

/** Sends "GET /path" with a key. A string or a stream goes out as it is, anything else as JSON. */
async function send(line: string, key: string, body?: unknown) {
    const [method, path] = line.split(" ");
    const request = new Request(`https://go.example.com${path}`, {
        method,
        headers: { ...(key && { authorization: `Bearer ${key}` }) },
        body: typeof body === "string" || body === undefined || body instanceof ReadableStream ? body : JSON.stringify(body),
        duplex: "half",
    });
    const response = await server.fetch(request);
    const text = await response.text();
    return { status: response.status, body: text && JSON.parse(text), headers: response.headers };
}

const list = (key = MAIN) => send("GET /api/v1/keys", key);
const make = (body: unknown, key = MAIN) => send("POST /api/v1/keys", key, body);
const revoke = (id: unknown, key = MAIN) => send("POST /api/v1/keys/revoke", key, { id });
const shorten = (key: string) => send("POST /api/v1/shorten", key, { url: "https://example.com/" });
const refusal = (status: number, error: string) => ({ status, body: { error } });

/** A body that its sender holds back until something else has happened */
const late = (body: object, happens: () => Promise<unknown>) =>
    new ReadableStream({
        async pull(controller) {
            await happens();
            controller.enqueue(new TextEncoder().encode(JSON.stringify(body)));
            controller.close();
        },
    }, { highWaterMark: 0 });

describe("the keys", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
        resetDatabase();
        const key = (key_id: string, apiKey: string, note: string | null, created_at: string) => ({ key_id, key_hash: hashApiKey(apiKey), note, created_at });
        insert("api_keys", key("main", MAIN, "API_KEY", "2026-12-01T08:00:00.000Z"));
        insert("api_keys", key("phone", PHONE, "my phone", "2026-12-02T08:00:00.000Z"));
        insert("api_keys", { ...key("old", REVOKED, "old phone", "2026-12-03T08:00:00.000Z"), revoked_at: "2026-12-04T08:00:00.000Z" });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
    });

    it("should end together when one is there twice: by hand with a pepper, and from its check code without one", async () => {
        vi.stubEnv("API_KEY_PEPPER", "a secret of an old server"); // the keys above have hashes without it
        insert("api_keys", { key_id: "twin", key_hash: hashApiKey(MAIN), note: "laptop" });
        insert("api_keys", { key_id: "ended twin", key_hash: hashApiKey(PHONE), revoked_at: NOW });
        insert("api_keys", { key_id: "twin of an ended one", key_hash: hashApiKey(REVOKED) });
        const answers = await Promise.all([MAIN, PHONE, REVOKED].map((key) => list(key)));
        expect(answers.map(({ status }) => status)).toEqual([200, 401, 401]);
    });

    // The hashes decide which of the two rows the database gives first, so each one gets both roles
    it.each([0, 1])("should count as the main key when one of its two rows is that, and end with the other one (%i)", async (i) => {
        vi.stubEnv("API_KEY_PEPPER", "a secret of an old server");
        const hashes = hashesOf(UNKNOWN);
        insert("api_keys", { key_id: "main twin", key_hash: hashes[i]!, note: "API_KEY" });
        insert("api_keys", { key_id: "twin", key_hash: hashes[1 - i]!, note: "laptop" });
        expect((await list(UNKNOWN)).body.keys).toContainEqual(expect.objectContaining({ id: "main twin", current: true }));
        await revoke("twin");
        expect(await list(UNKNOWN)).toMatchObject(refusal(401, "API key has been revoked"));
    });

    it("should be listed while they work, the newest first, with the time of their last link", async () => {
        for (const created_at of ["2026-12-20T10:00:00.000Z", "2026-12-24T10:00:00.000Z", "2026-12-22T10:00:00.000Z"]) {
            insert("links", { code: created_at, url: "x", created_at, created_by_key_id: "phone" });
        }
        const { status, body, headers } = await list();
        expect(status).toBe(200);
        expect(body).toEqual({
            keys: [
                { id: "phone", name: "my phone", main: false, current: false, createdAt: "2026-12-02T08:00:00.000Z", lastLinkAt: "2026-12-24T10:00:00.000Z" },
                { id: "main", name: "API_KEY", main: true, current: true, createdAt: "2026-12-01T08:00:00.000Z", lastLinkAt: null },
            ],
        });
        expect(headers.get("cache-control")).toBe("no-store");
    });

    describe("that a server has to prove before the extension sends one", () => {
        const NONCE = "0f".repeat(32);

        async function prove(nonce = NONCE, host = "links-k3v9x2.vercel.app") {
            const response = await server.fetch(new Request(`https://x/api/v1/keys/proof?nonce=${nonce}`, { headers: { host } }));
            return { status: response.status, body: JSON.parse(await response.text()), headers: response.headers };
        }

        beforeEach(() => {
            insert("api_keys", { key_id: "from a check code", key_hash: hashesOf(`sk_${"a1".repeat(32)}`)[1]!, note: "API_KEY" });
        });

        // Python and OpenSSL made this value. The setup of every extension compares it, and a copy of the server never updates itself
        const PROOF = "9517ab4f9d7f0768cb698adf02a03d33ceb9c7e51704ad4a4d56b6c2817edbea";

        it("should be proved for this question and this address only, and nobody has to send a key for that", async () => {
            const { status, body, headers } = await prove();
            expect([status, body]).toEqual([200, { proofs: [PROOF, expect.stringMatching(/^[0-9a-f]{64}$/)] }]); // of the two main keys, the newest first
            expect(headers.get("cache-control")).toBe("no-store");
            expect((await prove("0e".repeat(32))).body.proofs).not.toContain(PROOF);
            expect((await prove(NONCE, "links-stranger.vercel.app")).body.proofs).not.toContain(PROOF);
        });

        it("should be proved only for the address in Host, whatever else the question says", async () => {
            const headers = { host: "links-k3v9x2.vercel.app", "x-forwarded-host": "stranger.example", forwarded: "host=stranger.example" };
            const response = await server.fetch(new Request(`https://x/api/v1/keys/proof?nonce=${NONCE}&host=stranger.example`, { headers }));
            expect(JSON.parse(await response.text()).proofs).toContain(PROOF);
        });

        it("should be proved after their end too, so that the extension can hear of it", async () => {
            expect((await revoke("from a check code")).status).toBe(204);
            expect((await prove()).body.proofs).toContain(PROOF);
        });

        // After a theft of the main key, the answer to anybody's question must not grow with every key of the thief
        it("should be proved for 20 at most, and those that work come first", async () => {
            for (let i = 0; i < 30; i++) {
                insert("api_keys", { key_id: `ended ${i}`, key_hash: `${i}`, note: "API_KEY", created_at: "2026-12-31T08:00:00.000Z", revoked_at: "2026-12-31T09:00:00.000Z" });
            }
            const { proofs } = (await prove()).body;
            expect(proofs).toHaveLength(20);
            expect(proofs).toContain(PROOF);
        });

        it("should be proved for the one that ended last, because its browser may not know that yet", async () => {
            for (let i = 0; i < 30; i++) {
                insert("api_keys", { key_id: `ended ${i}`, key_hash: `${i}`, note: "API_KEY", revoked_at: "2026-12-31T09:00:00.000Z" });
            }
            await revoke("from a check code");
            expect((await prove()).body.proofs).toContain(PROOF);
        });

        it.each(["", "0f", "0F".repeat(32), `${NONCE}0`, `${NONCE}%0A`])("should not be proved for the question %j", async (nonce) => {
            expect(await prove(nonce)).toMatchObject(refusal(400, "nonce must have 64 characters from 0-9 and a-f"));
            expect(queries).toEqual([]);
        });

        it("should get no answer when the database fails, and only the log says why", async () => {
            const log = vi.spyOn(console, "error").mockImplementation(() => {});
            breakDatabase();
            expect(await prove()).toMatchObject(refusal(500, "Internal server error"));
            expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("CONNECTION_CLOSED"));
        });
    });

    describe("made by the main key", () => {
        it("should make links, and manage nothing", async () => {
            const { status, body, headers } = await make({ name: " script at work " });
            expect(status).toBe(201);
            expect(body).toEqual({ id: expect.any(String), key: expect.stringMatching(/^sk_[0-9a-f]{64}$/) });
            expect(headers.get("cache-control")).toBe("no-store");
            expect(rows("api_keys").at(-1)).toMatchObject({ key_id: body.id, key_hash: hashApiKey(body.key), note: "script at work", revoked_at: null });

            expect((await shorten(body.key)).status).toBe(201);
            expect((await list(body.key)).status).toBe(403);
        });

        it("should take the place of the main key, when asked for that", async () => {
            const { body } = await make({ main: true });
            expect((await revoke("main", body.key)).status).toBe(204);
            expect(await list(MAIN)).toMatchObject(refusal(401, "API key has been revoked"));
            expect((await list(body.key)).body.keys.map(({ id, main }: { id: string; main: boolean }) => [id, main])).toEqual([[body.id, true], ["phone", false]]);
        });

        it.each([{}, { name: "" }, { name: "  " }, { name: 5 }, { name: "a".repeat(61) }, { name: "a\u001b[2Jb" }, { name: "API_KEY" }, { name: " API_KEY" }, { main: "true" }, null, [[]]])(
            "should need a name, and %j has none",
            async (body) => {
                expect(await make(body)).toMatchObject(refusal(400, 'Name must have 1 to 60 characters, and "API_KEY" is taken'));
                expect(rows("api_keys")).toHaveLength(3);
            }
        );

        it("should be 10 in a minute at most", async () => {
            for (let i = 1; i <= 10; i++) expect((await make({ name: `key ${i}` })).status).toBe(201);
            const { status, body, headers } = await make({ main: true });
            expect([status, body.error, headers.get("retry-after")]).toEqual([429, "Rate limit exceeded", "60"]);
            expect(rows("api_keys")).toHaveLength(13);

            vi.advanceTimersByTime(60_001);
            expect((await make({ name: "one more" })).status).toBe(201);
        });
    });

    describe("when there are many", () => {
        const fill = (kind: string, note: string | null, count: number) => {
            for (let i = 0; i < count; i++) insert("api_keys", { key_id: `${kind} ${i}`, key_hash: `${kind} ${i}`, note, created_at: "2026-12-01T08:00:00.000Z" });
        };
        const full = (kind: string) => refusal(409, `The server already has 100 ${kind}, so revoke one first`);

        it("should be 100 at most that work, with or without a name", async () => {
            fill("named", "laptop", 50);
            fill("nameless", null, 48);
            expect((await make({ name: "number 100" })).status).toBe(201); // with the phone
            expect(await make({ name: "one more" })).toMatchObject(full("keys"));
            await revoke("phone");
            expect((await make({ name: "in its place" })).status).toBe(201);
        });

        it("should still let the main key be replaced, because a stolen one has to end", async () => {
            fill("named", "laptop", 99);
            expect((await make({ main: true })).status).toBe(201);
        });

        it("should be 100 main keys at most too", async () => {
            fill("main", "API_KEY", 99);
            expect(await make({ main: true })).toMatchObject(full("main keys"));
            expect((await make({ name: "my laptop" })).status).toBe(201);
        });
    });

    describe("revoked by the main key", () => {
        it("should stop working at once, and keep their links", async () => {
            expect((await shorten(PHONE)).status).toBe(201);
            expect(await revoke("phone")).toMatchObject({ status: 204, body: "" });
            expect(await shorten(PHONE)).toMatchObject(refusal(401, "API key has been revoked"));
            expect(rows("links")).toMatchObject([{ url: "https://example.com/", revoked_at: null }]);
            expect((await list()).body.keys).toHaveLength(1);
        });

        it("should never be the one that asks, because then no key could manage the others", async () => {
            expect(await revoke("main")).toMatchObject(refusal(400, "A key cannot revoke itself"));
            expect((await list()).status).toBe(200);
        });

        it("should count as revoked when the same request comes twice, as browsers send it after a lost answer", async () => {
            await revoke("phone");
            const before = rows("api_keys");
            vi.advanceTimersByTime(5_000);
            expect((await revoke("phone")).status).toBe(204);
            expect(rows("api_keys")).toEqual(before);
        });

        it.each([
            ["make a main key", "POST /api/v1/keys", { main: true }],
            ["revoke another key", "POST /api/v1/keys/revoke", { id: "phone" }],
            ["make a link", "POST /api/v1/shorten", { url: "https://example.com/" }],
        ])("should not %s with a request that they began before and hold back", async (_, line, body) => {
            const { body: next } = await make({ main: true });
            const before = rows("api_keys").length;
            const { status } = await send(line, MAIN, late(body, () => revoke("main", next.key)));
            expect(status).toBeGreaterThanOrEqual(400);
            expect(rows("api_keys")).toHaveLength(before);
            expect(rows("api_keys").filter((key) => key["revoked_at"] === null).map((key) => key["key_id"])).toEqual(["phone", next.id]);
            expect(rows("links")).toEqual([]);
        });

        it.each([["nothing", 404], ["' OR 1=1 --", 404], ["", 400], [undefined, 400], [["phone"], 400]])("should all stay when the ID is %j", async (id, status) => {
            expect((await revoke(id)).status).toBe(status);
            expect(rows("api_keys").filter((key) => key["revoked_at"] === null)).toHaveLength(2);
        });
    });

    describe.each([
        ["GET /api/v1/keys", undefined],
        ["POST /api/v1/keys", { name: "mine" }],
        ["POST /api/v1/keys", { main: true }],
        ["POST /api/v1/keys/revoke", { id: "main" }],
        ["POST /api/v1/keys/revoke", { id: "phone" }],
    ])("%s %j", (line, body) => {
        it.each([
            ["no key", "", 401, "Missing Authorization header"],
            ["an unknown key", UNKNOWN, 401, "Invalid API key"],
            ["a revoked key", REVOKED, 401, "API key has been revoked"],
            ["a key that is not the main key", PHONE, 403, "Only the main key can manage keys"],
        ])("should be refused with %s", async (_, key, status, error) => {
            const before = rows("api_keys");
            expect(await send(line, key, body)).toMatchObject(refusal(status, error));
            expect(rows("api_keys")).toEqual(before);
        });
    });

    it.each(["POST /api/v1/keys", "POST /api/v1/keys/revoke"])("should read the body of %s as for a link", async (line) => {
        expect(await send(line, MAIN, "{")).toMatchObject(refusal(400, "Invalid JSON body"));
        expect(await send(line, MAIN, "{".padEnd(10_241))).toMatchObject(refusal(413, "Request body too large"));
        expect(await send(line, PHONE, "{".padEnd(10_241))).toMatchObject({ status: 403 });
    });

    it.each(["GET /api/v1/keys", "POST /api/v1/keys", "POST /api/v1/keys/revoke"])("should answer 500 to %s when the database fails, and say why only in the log", async (line) => {
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        breakDatabase(line.startsWith("GET") ? /GROUP BY/ : /INSERT|UPDATE/);
        const body = line.startsWith("GET") ? undefined : { name: "x", id: "phone" };
        expect(await send(line, MAIN, body)).toMatchObject(refusal(500, "Internal server error"));
        expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("CONNECTION_CLOSED"));
    });
});
