/**
 * Rules that hold for every input, tried with many invented ones
 * The other tests name single cases. These build addresses, answers and requests out of parts that have caused trouble,
 * always the same ones (SEED), so that a failure comes back.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashApiKey } from "@/lib/crypto";
import { connect } from "@/lib/db";
import { validateUrl } from "@/lib/url-validation";
import server from "@/server";
import {
    checkAddress, checkCustomTime, checkServer, readAnswer, readKeyAnswer, readShared, sharedText, timeLeft, UNITS, withoutLogin,
} from "../extension/chrome/core.js";
import { insert, resetDatabase, rows } from "./fake-postgres";

const SEED = 20270101;
const KEY = `sk_${"ab".repeat(32)}`;

/** Random numbers from a seed (mulberry32) */
function dice(seed: number) {
    const next = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]!;
    const some = (from: readonly string[], most: number) => Array.from({ length: Math.floor(next() * (most + 1)) }, () => pick(from)).join("");
    return { next, pick, some };
}

const PIECES = [
    "a", "Z", "9", ".", "/", "//", "\\", ":", "@", "?", "#", "&", "=", "%", "%00", "%2F", "%zz", "%E0%A4", " ", "\t", "\n", "\r\n", "\0", "+", "-", "_", "~",
    "[::1]", "127.0.0.1", "0x7f.1", "xn--", "ü", "例え", "😀", "\u202e", "\ud800", "\ufeff", "'", '"', "<b>", "$&", "..", "/../", "user:pa@ss@", "a".repeat(300),
];
const SCHEMES = ["https://", "http://", "HTTPS://", "https:", "https:\\\\", "//", "", "ftp://", "javascript:", "data:", "file:///", " https://", "blob:https://"];
const HOSTS = ["example.com", "EXAMPLE.com", "例え.テスト", "localhost:3000", "192.168.1.10", "user:secret@example.com", "a@b@example.com", ""];
const VALUES = [null, true, false, 0, -1, 60, 1e21, "", "never", "https://go.a04.dev/abc", "javascript:alert(1)", "2027-01-08T12:00:00.000Z", "gone", [], {}, [null], KEY];

const roll = dice(SEED);
const address = () => roll.pick(SCHEMES) + roll.pick(HOSTS) + roll.some(PIECES, 6);
const many = <T>(count: number, make: () => T) => Array.from({ length: count }, make);

describe("every address", () => {
    const all = many(5000, address);

    it("should be refused, or become one that stays the same and fits into a header as it is", () => {
        const taken = all.map((text) => validateUrl(text)).filter((result) => result.valid);
        expect(taken.length).toBeGreaterThan(1000);
        for (const { normalizedUrl } of taken) {
            expect(normalizedUrl).toMatch(/^https?:\/\/[!-~]+$/);
            expect(validateUrl(normalizedUrl)).toEqual({ valid: true, normalizedUrl });
            expect(new Headers({ location: normalizedUrl }).get("location")).toBe(normalizedUrl);
        }
    });

    it("that the extension takes should be taken by the server too, without a change", () => {
        const taken = all.flatMap((text) => checkAddress(text).url ?? []);
        expect(taken.length).toBeGreaterThan(1000);
        for (const url of taken) expect(validateUrl(url)).toEqual({ valid: true, normalizedUrl: url });
    });

    it("of a page should lose its user name and its password, and nothing else", () => {
        const pages = all.flatMap((text) => URL.parse(text) ?? []).filter(({ protocol }) => /^https?:$/.test(protocol));
        expect(pages.filter(({ username }) => username).length).toBeGreaterThan(100);
        for (const page of pages) {
            const wanted = new URL(page);
            wanted.username = wanted.password = "";
            expect(withoutLogin(page.href)).toBe(wanted.href);
        }
    });

    it("of a server should be an origin with https, or this computer", () => {
        for (const { server: origin, problem } of all.map(checkServer)) {
            if (problem) continue;
            expect(new URL(origin!).origin).toBe(origin);
            expect(origin).toMatch(/^https:\/\/|^http:\/\/localhost:\d+$/);
        }
    });
});

it("a server and its key should come back from the text that is copied", () => {
    for (const { server: origin } of many(500, () => checkServer(address()))) {
        if (origin) expect(readShared(sharedText({ server: origin, apiKey: KEY }))).toEqual({ server: origin, apiKey: KEY });
    }
});

describe("the API", () => {
    const empty = () => {
        resetDatabase();
        insert("api_keys", { key_id: "key", key_hash: hashApiKey(KEY), note: "test" });
    };
    beforeEach(() => {
        empty();
        vi.spyOn(console, "error").mockImplementation(() => {});
    });
    const send = (path: string, init?: RequestInit) => server.fetch(new Request(`https://go.example.com${path}`, init));

    it("should never fail because of a body, and store only what it answers with 201", async () => {
        const bodies = many(600, () => {
            const text = JSON.stringify({ url: roll.next() < 0.7 ? address() : roll.pick(VALUES), ...(roll.next() < 0.7 && { ttl: roll.pick(VALUES) }) });
            return roll.next() < 0.2 ? text.slice(0, Math.floor(roll.next() * text.length)) : text;
        });
        const seen = new Set<number>();
        for (const body of bodies) {
            if (rows("links").length === 9) empty(); // at the limit of 10 links, no body is read any more
            const { length } = rows("links");
            const response = await send("/api/v1/shorten", { method: "POST", headers: { authorization: `Bearer ${KEY}` }, body });
            seen.add(response.status);
            expect(rows("links").length - length).toBe(response.status === 201 ? 1 : 0);
        }
        expect([...seen].toSorted((a, b) => a - b)).toEqual([201, 400]);
        expect(console.error).not.toHaveBeenCalled();
    });

    it("should take no header but the one with the key", async () => {
        const words = ["Bearer", "bearer", "Basic", " ", "  ", ",", KEY, KEY.toUpperCase(), KEY.slice(1), `${KEY}0`, "sk_", "null"];
        for (const authorization of many(1000, () => roll.some(words, 4))) {
            const { status } = await send("/api/v1/shorten", { method: "POST", headers: { authorization }, body: "{}" });
            expect([authorization, status]).toEqual([authorization, new RegExp(`^ *bearer ${KEY} *$`, "i").test(authorization) && authorization.includes(KEY) ? 400 : 401]);
        }
    });

    it("should answer every path, and show nothing of it in the page but a code", async () => {
        const pages = new Set<string>();
        for (const path of many(1500, () => `/${roll.some([...PIECES, "api/v1/keys", "<script>", "health"], 5)}`)) {
            const response = await send(path);
            expect([path, response.status < 500]).toEqual([path, true]);
            expect(response.headers.get("x-content-type-options")).toBe("nosniff");
            if (response.status !== 404) continue;
            const page = await response.text();
            expect(/<code>(.*?)<\/code>/s.exec(page)?.[1] ?? "").toMatch(/^[a-zA-Z0-9]* *$/);
            pages.add(page.replace(/<div class="measured">.*?<\/div>/s, "").replace(/<p class="count"><b>\d+<\/b>.*?<\/p>/, ""));
        }
        expect(pages.size).toBe(1);
        expect(console.error).not.toHaveBeenCalled();
    });

    it("should let no network keep a link past its end", async () => {
        for (let i = 0; i < 300; i++) {
            const code = `Kept${String(i).padStart(8, "a")}`, seconds = Math.ceil(10 ** (roll.next() * 9));
            insert("links", { id: code, code, url: "https://example.com/", created_by_key_id: "key", expires_at: new Date(Date.now() + seconds * 1000).toISOString() });
            const kept = Number(/^max-age=(\d+)$/.exec((await send(`/${code}`)).headers.get("vercel-cdn-cache-control")!)![1]);
            expect(kept).toBeLessThanOrEqual(Math.min(seconds, 86_400));
        }
    });
});

describe("the extension", () => {
    it("should turn every number of a custom time into one that the server takes, or say what is wrong", () => {
        const now = Date.UTC(2027, 0, 1);
        const numbers = ["0", "1", "-1", "7", "59", "1e3", "1e400", "1.5", "1.000", "0x10", "", " ", "abc", "99999999999", "7972", "7973", "NaN", "Infinity", "+5", "٣"];
        for (const amount of numbers) for (const unit of Object.keys(UNITS)) {
            const { ttl, problem } = checkCustomTime(amount, unit, now);
            if (problem) { expect(ttl).toBeUndefined(); continue; }
            expect(Number.isInteger(ttl) && ttl! >= 60 && now + ttl! * 1000 < Date.UTC(10_000, 0)).toBe(true);
            expect(timeLeft({ expiresAt: new Date(now + ttl! * 1000).toISOString() }, now)).toMatch(/^[\d,]+ \w+( \d+ \w+)? left$/);
        }
    });

    it("should get a web link or a text for the person out of every answer of a server", async () => {
        const fields = ["shortUrl", "expiresAt", "error", "keys", "key", "id", "proofs", "__proto__"];
        for (let i = 0; i < 3000; i++) {
            const data = roll.next() < 0.2 ? roll.pick(VALUES) : Object.fromEntries(many(3, () => [roll.pick(fields), roll.next() < 0.3 ? address() : roll.pick(VALUES)]));
            const status = roll.pick([200, 201, 302, 400, 401, 403, 404, 413, 429, 500, 503]);
            const answer = () => new Response(roll.next() < 0.1 ? "<html>" : JSON.stringify(data), { status, headers: roll.next() < 0.5 ? { "retry-after": roll.pick(["5", "soon", ""]) } : {} });

            const { link, problem } = await readAnswer(answer(), "go.example.com");
            if (link) expect(link.shortUrl).toMatch(/^https?:\/\/[!-~]+$/);
            else expect(problem!.text).toMatch(/\S/);
            for (const wanted of ["keys", "key", "nothing", "proofs"]) {
                const read = await readKeyAnswer(answer(), "go.example.com", wanted);
                expect(Boolean(read.data) || /\S/.test(read.problem!.text)).toBe(true);
            }
        }
    });
});

it("an address of a database should give a client, or an error that shows nothing of it", () => {
    for (let i = 0; i < 1000; i++) {
        vi.stubEnv("DATABASE_URL", roll.pick(["postgresql://", "postgres://", "psql ", "mysql://", ""]) + `user:S3cret${roll.some(PIECES, 3)}@${roll.pick(["db.example.com", "localhost", "[::1]", ""])}/links${roll.some(["?sslmode=require", "&host=/cloudsql/a", "&x=1", "?"], 2)}`);
        try {
            connect();
        } catch (error) {
            expect(String(error)).toMatch(/DATABASE_URL is not a valid URL|Missing required/);
            expect(String(error)).not.toContain("S3cret");
        }
    }
    vi.unstubAllEnvs();
});
