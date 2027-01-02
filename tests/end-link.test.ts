/**
 * Tests for POST /api/v1/links/revoke, which ends a link
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashApiKey } from "@/lib/crypto";
import server from "@/server";
import { breakDatabase, insert, queries, resetDatabase, rows } from "./fake-postgres";

const NOW = "2027-01-01T12:00:30.500Z";
const MAIN = `sk_${"a".repeat(64)}`;
const PHONE = `sk_${"b".repeat(64)}`;
const REVOKED = `sk_${"c".repeat(64)}`;
const UNKNOWN = `sk_${"d".repeat(64)}`;
const OF_MAIN = "hT7mK2pQx9Rb";
const OF_PHONE = "pH7nK2pQx9Rb";
const OF_REVOKED = "rV7nK2pQx9Rb";

async function end(body: unknown, key = MAIN) {
    const response = await server.fetch(
        new Request("https://go.example.com/api/v1/links/revoke", {
            method: "POST",
            headers: { ...(key && { authorization: `Bearer ${key}` }) },
            body: typeof body === "string" || body instanceof ReadableStream ? body : JSON.stringify(body),
            duplex: "half",
        })
    );
    const text = await response.text();
    return { status: response.status, body: text && JSON.parse(text), headers: response.headers };
}

const visit = async (code: string) => (await server.fetch(new Request(`https://go.example.com/${code}`))).status;
const refusal = (status: number, error: string) => ({ status, body: { error } });
const ended = () => rows("links").filter((link) => link["revoked_at"] !== null).map((link) => link["code"]);

describe("ending a link", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
        resetDatabase();
        for (const [key_id, key, note, code] of [["main", MAIN, "API_KEY", OF_MAIN], ["phone", PHONE, "my phone", OF_PHONE], ["old", REVOKED, null, OF_REVOKED]] as const) {
            insert("api_keys", { key_id, key_hash: hashApiKey(key), note, revoked_at: key === REVOKED ? NOW : null });
            insert("links", { code, url: "https://example.com/", created_by_key_id: key_id });
        }
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it("should stop it at once, and no other link", async () => {
        const { status, body, headers } = await end({ code: OF_MAIN });
        expect([status, body, headers.get("cache-control")]).toEqual([204, "", "no-store"]);
        expect(await visit(OF_MAIN)).toBe(410);
        expect(ended()).toEqual([OF_MAIN]);
    });

    it("should be possible for every link with the main key, also for one of a key that was revoked", async () => {
        expect((await end({ code: OF_PHONE })).status).toBe(204);
        expect((await end({ code: OF_REVOKED })).status).toBe(204);
        expect(ended()).toEqual([OF_PHONE, OF_REVOKED]);
    });

    it("should be possible only for its own links with every other key", async () => {
        expect((await end({ code: OF_PHONE }, PHONE)).status).toBe(204);
        for (const code of [OF_MAIN, OF_REVOKED, "nT7nK2pQx9Rb"]) {
            expect(await end({ code }, PHONE)).toMatchObject(refusal(403, "This key made no link with this code"));
        }
        expect(ended()).toEqual([OF_PHONE]);
    });

    it("should count as done when the same request comes twice, and keep the first date", async () => {
        await end({ code: OF_MAIN });
        const before = rows("links");
        vi.advanceTimersByTime(5_000);
        expect((await end({ code: OF_MAIN })).status).toBe(204);
        expect(rows("links")).toEqual(before);
    });

    it.each(["nT7nK2pQx9Rb", "' OR 1=1 --", "hT7mK2pQx9Rb ", "hT7mK2pQx9R\u0000"])("should find no link with the code %j", async (code) => {
        expect(await end({ code })).toMatchObject(refusal(404, "No link has this code"));
        expect(ended()).toEqual([]);
    });

    it.each([{}, { code: "" }, { code: 5 }, { code: [OF_MAIN] }, { id: 1 }, null])("should need a code, and %j has none", async (body) => {
        expect(await end(body)).toMatchObject(refusal(400, "Missing required field: code"));
        expect(ended()).toEqual([]);
    });

    it.each([
        ["no key", "", "Missing Authorization header"],
        ["an unknown key", UNKNOWN, "Invalid API key"],
        ["a revoked key", REVOKED, "API key has been revoked"],
    ])("should be refused with %s", async (_, key, error) => {
        expect(await end({ code: OF_REVOKED }, key)).toMatchObject(refusal(401, error));
        expect(ended()).toEqual([]);
    });

    it("should be refused when the key is revoked while its request is on the way", async () => {
        const held = new ReadableStream({
            async pull(controller) {
                const request = { method: "POST", headers: { authorization: `Bearer ${MAIN}` }, body: JSON.stringify({ id: "phone" }) };
                await server.fetch(new Request("https://go.example.com/api/v1/keys/revoke", request));
                controller.enqueue(new TextEncoder().encode(JSON.stringify({ code: OF_PHONE })));
                controller.close();
            },
        }, { highWaterMark: 0 });
        expect((await end(held, PHONE)).status).toBe(403);
        expect(ended()).toEqual([]);
    });

    it("should read the body as for a new link", async () => {
        expect(await end("{")).toMatchObject(refusal(400, "Invalid JSON body"));
        expect(await end("{".padEnd(10_241))).toMatchObject(refusal(413, "Request body too large"));
    });

    it("should answer 500 when the database fails, and say why only in the log", async () => {
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        breakDatabase(/UPDATE/);
        expect(await end({ code: OF_MAIN })).toMatchObject(refusal(500, "Internal server error"));
        expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("CONNECTION_CLOSED"));
    });

    describe("on Vercel", () => {
        const clear = vi.fn<(tag: string) => Promise<void>>();

        beforeEach(() => {
            clear.mockReset().mockResolvedValue();
            vi.stubGlobal(Symbol.for("@vercel/request-context") as never, { get: () => ({ purge: { dangerouslyDeleteByTag: clear } }) });
        });

        it("should also clear what its network keeps for this link, after the database knows of the end", async () => {
            clear.mockImplementation(async () => expect(ended()).toEqual([OF_MAIN]));
            expect((await end({ code: OF_MAIN })).status).toBe(204);
            expect(clear.mock.calls).toEqual([[OF_MAIN]]);
        });

        it("should clear nothing for a link that stays", async () => {
            await end({ code: OF_MAIN }, PHONE);
            await end({ code: "nT7nK2pQx9Rb" });
            expect(clear).not.toHaveBeenCalled();
        });

        it("should not say that it is done when the network still sends people there, and finish with the next try", async () => {
            vi.spyOn(console, "error").mockImplementation(() => {});
            clear.mockRejectedValueOnce(new Error("no answer"));
            expect((await end({ code: OF_MAIN })).status).toBe(500);
            expect((await end({ code: OF_MAIN })).status).toBe(204);
            expect(clear).toHaveBeenCalledTimes(2);
        });
    });

    it("should name its method to a request with another one, and ask no database", async () => {
        const response = await server.fetch(new Request("https://go.example.com/api/v1/links/revoke"));
        expect([response.status, response.headers.get("allow")]).toEqual([405, "POST, OPTIONS"]);
        expect(queries).toEqual([]);
    });
});
