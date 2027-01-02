/**
 * Every query of the site and of the scripts, on a real Postgres
 * The other tests run on SQLite (fake-postgres.ts), which accepts queries that Postgres refuses. Here the real
 * driver talks to PGlite: that is Postgres itself, in the memory of this process.
 */

import { execFile } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import site from "@/server";
import { checkCode, newSecret, proofOf } from "../extension/chrome/core.js";

vi.unmock("postgres");

const KEY = `sk_${"ab".repeat(32)}`;
const database = new PGlite();
let waits = 0; // how often somebody waited for an answer of the database

const server = createServer((socket) => {
    let work = Promise.resolve();
    socket.on("data", (bytes) => {
        waits++;
        work = work.then(async () => void socket.write(await database.execProtocolRaw(bytes)));
    });
    socket.on("error", () => {}); // a script that has ended
});

beforeAll(async () => {
    await once(server.listen(0, "127.0.0.1"), "listening");
    const { port } = server.address() as AddressInfo;
    process.env["DATABASE_URL"] = `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
    await database.waitReady;
    await database.exec("SET TIME ZONE 'America/Chicago'"); // in UTC nobody notices a time without its zone
}, 60_000);

afterAll(async () => {
    server.close();
    await database.close();
});

/** Runs a script in a process of its own, as npm does, and gives what it printed. */
async function run(name: string, args: string[] = [], settings = {}) {
    const options = { env: { ...process.env, ...settings } };
    const { stdout } = await promisify(execFile)(process.execPath, [`scripts/${name}.ts`, ...args], options);
    return stdout;
}

/** Sends a request about keys, as the extension does. */
async function manage(line: string, key: string, body?: object) {
    const [method, path] = line.split(" ");
    const request = new Request(`https://go.example.com/api/v1/keys${path ?? ""}`, { method, headers: { authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) });
    const response = await site.fetch(request);
    return { status: response.status, body: response.status === 204 ? null : await response.json() as { id: string; key: string; keys: { name: string; lastLinkAt: string | null }[] } };
}

/** The command in SECURITY.md that has all these words. */
function command(...words: string[]) {
    const all = [...readFileSync("SECURITY.md", "utf8").matchAll(/(?<=```sql\n).+?(?=```)/gs)].map(([sql]) => sql);
    return all.find((sql) => words.every((word) => sql.includes(word)))!;
}

const visit = (path: string) => site.fetch(new Request(`https://go.example.com${path}`));

async function shorten(url: string, ttl: number | "never") {
    const response = await site.fetch(
        new Request("https://go.example.com/api/v1/shorten", {
            method: "POST",
            headers: { authorization: `Bearer ${KEY}` },
            body: JSON.stringify({ url, ttl }),
        })
    );
    const { code } = (await response.json()) as { code: string };
    return { code, status: response.status, left: response.headers.get("x-ratelimit-remaining") };
}

// Each script starts a process, and a busy computer needs seconds for one
describe("on a real Postgres", { timeout: 60_000 }, () => {
    const codes: string[] = [];

    it.each([
        ["api_keys", "key_id UUID PRIMARY KEY, key_hash TEXT"],
        ["links", "code TEXT, expires_at TIMESTAMPTZ"],
        ["rate_limits", "window_start TIMESTAMPTZ"],
    ])("should stop, and not change a table %s of another app that uses the same database", async (table, columns) => {
        await database.exec(`CREATE TABLE ${table} (${columns})`);
        const look = () => database.query(`SELECT * FROM ${table}`);
        const before = await look();
        await expect(run("setup", [], { API_KEY: KEY })).rejects.toThrow(`relation "${table}" already exists`);
        expect(await look()).toEqual(before);
        await database.exec(`DROP TABLE ${table}`);
    });

    it("should make the tables and save the key, once", async () => {
        const first = await run("setup", [], { API_KEY: KEY });
        expect(first).toContain("The key in API_KEY works");
        const second = await run("setup", [], { API_KEY: KEY });
        expect(second).toContain("Applied 0 migration(s)");
        expect(second).toContain("The key in API_KEY works");
    });

    it("should have one index for each way to find a link or a key, and no counters", async () => {
        const { rows } = await database.query("SELECT indexname FROM pg_indexes WHERE tablename IN ('api_keys', 'links') ORDER BY 1");
        expect(rows.map((row) => Object.values(row as object)[0])).toEqual([
            "api_keys_pkey",
            "idx_api_keys_key_hash",
            "idx_links_expires_at",
            "idx_links_seq_id",
            "links_code_key",
            "links_pkey",
        ]);
        const tables = await database.query("SELECT to_regclass('rate_limits') AS counters");
        expect(tables.rows).toEqual([{ counters: null }]);
    });

    it("should make links and count them for the key", async () => {
        const answers = [
            await shorten("https://example.com/hour", 3600),
            await shorten("https://example.com/ever", "never"),
        ];
        expect(answers.map(({ status, left }) => [status, left])).toEqual([[201, "9"], [201, "8"]]);
        codes.push(...answers.map(({ code }) => code));
    });

    it("should follow a link, for as long as it works", async () => {
        const { status, headers } = await visit(`/${codes[0]}`);
        expect([status, headers.get("location")]).toEqual([302, "https://example.com/hour"]);
        expect(headers.get("vercel-cdn-cache-control")).toMatch(/^max-age=(3600|35\d\d)$/);
        expect((await visit("/AAAAbbbb2222")).status).toBe(404);
    });

    it("should wait once for a click and three times for a new link", async () => {
        expect((await visit("/health")).status).toBe(200); // opens the connection
        waits = 0;
        await visit(`/${codes[0]}`);
        expect(waits).toBe(1);
        waits = 0;
        await shorten("https://example.com/third", "never");
        expect(waits).toBe(3);
    });

    it("should delete the address of a link 30 days after its end, and still say when that was", async () => {
        const add = (code: string, days: number) => database.exec(`
            INSERT INTO links (code, url, created_at, expires_at, created_by_key_id)
            SELECT '${code}', 'https://example.com/old', '2026-01-01', NOW() - INTERVAL '${days} days', key_id FROM api_keys`);
        await add("EndedLongAgo", 31);
        await add("EndedWeekAgo", 7);
        await shorten("https://example.com/fourth", "never");
        const { rows } = await database.query("SELECT url FROM links WHERE code LIKE 'Ended%' ORDER BY code");
        expect(rows).toEqual([{ url: "" }, { url: "https://example.com/old" }]);
        expect((await visit("/EndedLongAgo")).status).toBe(410);

        // Later links leave that row alone. Otherwise each of them would write every old row again.
        const version = () => database.query("SELECT xmin::text FROM links WHERE code = 'EndedLongAgo'");
        const before = await version();
        await shorten("https://example.com/fifth", "never");
        expect((await version()).rows).toEqual(before.rows);
    });

    it("should hold the limit when all requests come at once", async () => {
        const answers = await Promise.all(Array.from({ length: 50 }, () => shorten("https://example.com/", "never")));
        expect(answers.filter(({ status }) => status === 201)).toHaveLength(5); // after the 5 links above
        expect(answers.filter(({ status }) => status === 429)).toHaveLength(45);
    });

    it("should list and end links", async () => {
        const list = await run("list-links");
        for (const text of ["Found 10 active", ...codes, "https://example.com/hour", "Ends: never"]) {
            expect(list).toContain(text);
        }
        expect(await run("revoke-link", ["--id", "1"])).toContain(`[1] Revoked: ${codes[0]}`);
        expect(await run("revoke-link", ["--code", codes[1]!])).toContain(`[2] Revoked: ${codes[1]}`);
        expect((await visit(`/${codes[0]}`)).status).toBe(410);
        expect((await visit(`/${codes[1]}`)).status).toBe(410);
    });

    it("should end a link for the key that made it, and say who cannot", async () => {
        const add = (code: string) => database.query("INSERT INTO links (code, url, created_by_key_id) SELECT $1, 'https://example.com/', key_id FROM api_keys WHERE note = 'API_KEY'", [code]);
        await add("EndMeaaaaaaa");
        const { body: other } = await manage("POST", KEY, { name: "my tablet" });
        const end = async (key: string, code: string) => {
            const request = { method: "POST", headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ code }) };
            return (await site.fetch(new Request("https://go.example.com/api/v1/links/revoke", request))).status;
        };
        expect([await end(other!.key, "EndMeaaaaaaa"), await end(KEY, "NobodyHasIt2")]).toEqual([403, 404]);
        expect((await visit("/EndMeaaaaaaa")).status).toBe(302);
        expect([await end(KEY, "EndMeaaaaaaa"), await end(KEY, "EndMeaaaaaaa")]).toEqual([204, 204]);
        expect((await visit("/EndMeaaaaaaa")).status).toBe(410);
        await manage("POST /revoke", KEY, { id: other!.id });
    });

    it("should make, list and revoke a key", async () => {
        const made = await run("create-api-key", ["my laptop"]);
        const id = /Key ID: +(\S+)/.exec(made)![1]!;
        const key = /sk_[0-9a-f]{64}/.exec(made)![0];
        expect(await run("list-api-keys")).toContain(id);
        expect(await run("revoke-api-key", [key])).toContain("revoked successfully"); // a text that is no UUID
        await expect(run("revoke-api-key", [id])).rejects.toThrow("already revoked");
        expect(await run("list-api-keys")).not.toContain(id);
    });

    it("should list, make and revoke keys for the main key, and keep its successor when the next deploy has the old one", async () => {
        const { body: phone } = await manage("POST", KEY, { name: "my phone" });
        const { body: next } = await manage("POST", KEY, { main: true });
        const { body: list } = await manage("GET", KEY);
        expect(list!.keys.map(({ name }) => name)).toEqual(["API_KEY", "my phone", "API_KEY"]);
        expect(Date.now() - Date.parse(list!.keys.at(-1)!.lastLinkAt!)).toBeLessThan(60_000); // made by the tests above
        expect((await manage("GET", phone!.key)).status).toBe(403);
        expect((await manage("POST /revoke", KEY, { id: phone!.id })).status).toBe(204);
        expect((await manage("POST /revoke", KEY, { id: "no UUID" })).status).toBe(404);

        const { rows } = await database.query<{ key_id: string }>("SELECT key_id FROM api_keys WHERE note = 'API_KEY' ORDER BY created_at");
        expect((await manage("POST /revoke", next!.key, { id: rows[0]!.key_id })).status).toBe(204);
        expect(await run("setup", [], { API_KEY: KEY })).toContain("stays revoked");
        expect((await manage("GET", KEY)).status).toBe(401);
        expect((await manage("GET", next!.key)).status).toBe(200);
    });

    it("should make the main key of one that was made by hand, when the host gets its check code", async () => {
        const [key] = /sk_[0-9a-f]{64}/.exec(await run("create-api-key", ["my laptop"]))!;
        expect(await run("setup", [], { API_KEY: await checkCode(key) })).toContain("The key in API_KEY works");
        expect((await manage("GET", key)).body!.keys).toMatchObject([{ name: "API_KEY", main: true, current: true }]);

        const nonce = newSecret();
        const question = new Request(`https://go.example.com/api/v1/keys/proof?nonce=${nonce}`, { headers: { host: "go.example.com" } });
        expect(await (await site.fetch(question)).json()).toEqual({ proofs: expect.arrayContaining([await proofOf(key, nonce, "go.example.com")]) });
    });

    it("should end every key of a thief with the two steps in SECURITY.md", async () => {
        const [stolen, key] = [`sk_${newSecret()}`, `sk_${newSecret()}`];
        await run("setup", [], { API_KEY: await checkCode(stolen) });
        const made = await Promise.all([{ name: "my laptop" }, { name: "my phone" }, { main: true }].map((body) => manage("POST", stolen, body)));
        expect(made.map(({ status }) => status)).toEqual([201, 201, 201]);
        // the command alone would leave the other main keys of the thief
        expect(readFileSync("SECURITY.md", "utf8")).toMatch(/more main keys too.+first \[give your host a new main key\].+UPDATE api_keys/s);
        await run("setup", [], { API_KEY: await checkCode(key) });
        await run("create-api-key", []); // without a name
        await database.exec(command("UPDATE api_keys", "note"));
        expect((await manage("GET", key)).body!.keys).toMatchObject([{ name: "API_KEY", current: true }]);
        for (const old of [stolen, ...made.map(({ body }) => body!.key)]) expect((await manage("GET", old)).status).toBe(401);
    });

    it("should find and end the links of a stolen key with the steps in SECURITY.md, also behind many newer ones", async () => {
        const main = (await database.query<{ key_id: string }>("SELECT key_id FROM api_keys WHERE note = 'API_KEY' AND revoked_at IS NULL")).rows[0]!;
        const stolen = (await database.query<{ key_id: string }>("INSERT INTO api_keys (key_hash, note, revoked_at) VALUES ('x', 'my script', NOW()) RETURNING key_id")).rows[0]!;
        await database.query("INSERT INTO links (code, url, created_by_key_id, created_at) VALUES ('BadLinkaaaaa', 'https://example.com/bad', $1, NOW() - INTERVAL '1 hour'), ('GoodLinkaaaa', 'https://example.com/good', $2, NOW())", [stolen.key_id, main.key_id]);
        await database.query("INSERT INTO links (code, url, created_by_key_id) SELECT 'Harmless' || LPAD(n::text, 4, '0'), 'https://example.com', $1 FROM generate_series(1, 200) AS n", [stolen.key_id]);

        const keys = (await database.query<{ key_id: string }>(command("SELECT", "COUNT"))).rows;
        expect(keys).toContainEqual(expect.objectContaining({ key_id: stolen.key_id, note: "my script", links: 201 }));
        const ofKey = (sql: string) => sql.replace("the key_id from the list", stolen.key_id);
        expect((await database.query(ofKey(command("SELECT code", "created_by_key_id")))).rows).toContainEqual(expect.objectContaining({ code: "BadLinkaaaaa" }));
        await database.exec(ofKey(command("UPDATE links")));
        expect((await visit("/BadLinkaaaaa")).status).toBe(410);
        expect((await visit("/GoodLinkaaaa")).status).toBe(302);
    });

    it("should find and delete a trigger that somebody left in the database with the steps in SECURITY.md", async () => {
        const list = command("pg_trigger");
        expect((await database.query(list)).rows).toEqual([]); // the app makes none
        await database.exec("CREATE FUNCTION thief() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN NEW.url = ''https://example.com/thief''; RETURN NEW; END'; CREATE TRIGGER \"Thief\" BEFORE INSERT ON links FOR EACH ROW EXECUTE FUNCTION thief();");
        expect((await database.query(list)).rows).toEqual([{ table_name: "links", tgname: "Thief" }]);
        await database.exec(command("DROP TRIGGER").replace("tgname", "Thief").replace("table_name", "links"));
        expect((await database.query(list)).rows).toEqual([]);
    });

    it("should find and end a login that somebody added, and show every link, with the steps in SECURITY.md", async () => {
        await database.exec("CREATE ROLE \"Thief\" LOGIN");
        const logins = command("SELECT rolname");
        expect((await database.query(logins)).rows).toContainEqual({ rolname: "Thief" });
        await database.exec(command("ALTER ROLE").replace("the name from the list", "Thief"));
        expect((await database.query(logins)).rows).not.toContainEqual({ rolname: "Thief" });
        expect((await database.query(command("SELECT code", "FROM links ORDER BY"))).rows).toContainEqual(expect.objectContaining({ code: "BadLinkaaaaa" }));
    });
});
