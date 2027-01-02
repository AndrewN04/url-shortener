/**
 * Tests for the scripts that the owner runs by hand
 * Each test runs the whole script with its arguments, on the database for the tests.
 */

import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashApiKey, hashesOf } from "@/lib/crypto";
import { checkCode } from "../extension/chrome/core.js";
import { migrations } from "@/lib/migrations";
import server from "@/server";
import { breakDatabase, insert, queries, resetDatabase, rows } from "./fake-postgres";

const PEPPER = "a secret of an old server";
const argv = process.argv;
let output = "";

/** Runs scripts/<name>.ts until it has printed the given text. */
async function run(name: string, args: string[], until: string | RegExp) {
    output = "";
    process.argv = ["node", name, ...args];
    vi.resetModules();
    await import(`../scripts/${name}.ts`);
    await vi.waitFor(() => expect(output).toMatch(until), { interval: 2 });
}

describe("scripts", () => {
    beforeEach(() => {
        resetDatabase();
        for (const method of ["log", "error"] as const) {
            vi.spyOn(console, method).mockImplementation((...words) => {
                output += `${words.join(" ")}\n`;
            });
        }
    });

    afterEach(() => {
        process.argv = argv;
        process.exitCode = undefined;
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
    });

    describe("create-api-key", () => {
        it.each([
            [["--note", "my laptop"], "my laptop"],
            [["my laptop"], "my laptop"],
            [["--note", "my", "laptop"], "my laptop"],
            [["my", "laptop"], "my laptop"],
            [[], null],
        ])("should save the key with the note from %j", async (args, note) => {
            await run("create-api-key", args, "NOT be shown again");
            const key = /sk_[0-9a-f]{64}/.exec(output)![0];
            expect(rows("api_keys")).toMatchObject([{ note, key_hash: hashApiKey(key), revoked_at: null }]);
        });

        it("should make a main key with --main, which can manage the keys", async () => {
            await run("create-api-key", ["--main"], "NOT be shown again");
            const headers = { Authorization: `Bearer ${/sk_[0-9a-f]{64}/.exec(output)![0]}` };
            const answer = await server.fetch(new Request("https://go.a04.dev/api/v1/keys", { headers }));
            expect(await answer.json()).toMatchObject({ keys: [{ main: true, current: true }] });
        });

        it("should make no key for an option that does not exist", async () => {
            await run("create-api-key", ["--name", "my laptop"], "Unknown option '--name'");
            expect(process.exitCode).toBe(1);
            expect(rows("api_keys")).toEqual([]);
        });
    });

    describe("API keys", () => {
        beforeEach(() => {
            insert("api_keys", { key_id: "key-1", key_hash: "hash-1", note: "laptop" });
            insert("api_keys", { key_id: "key-2", key_hash: "hash-2", revoked_at: "2026-12-01T00:00:00.000Z" });
        });

        it("should be listed while they work", async () => {
            await run("list-api-keys", [], "Found 1 active");
            expect(output).toContain("key-1");
            expect(output).not.toContain("key-2");
        });

        it("should be revoked by ID", async () => {
            await run("revoke-api-key", ["key-1"], "revoked successfully");
            expect(rows("api_keys")[0]!.revoked_at).not.toBeNull();
        });

        it.each(["", PEPPER])("should be revoked by the key itself, which a leak shows in place of the ID, when API_KEY_PEPPER is %j", async (pepper) => {
            vi.stubEnv("API_KEY_PEPPER", pepper);
            const leaked = `sk_${"ab".repeat(32)}`;
            insert("api_keys", { key_id: "key-3", key_hash: hashApiKey(leaked), note: "old laptop" });
            await run("revoke-api-key", [leaked], "revoked successfully");
            expect(rows("api_keys").map((key) => key.revoked_at !== null)).toEqual([false, true, true]);
            expect(output).toContain("key-3");
            expect(output).not.toContain(leaked);
            await run("revoke-api-key", [leaked], "already revoked");
            expect(output).not.toContain(leaked);
        });

        it("should be revoked by the key itself when the database has it from its check code", async () => {
            vi.stubEnv("API_KEY_PEPPER", PEPPER);
            const leaked = `sk_${"ab".repeat(32)}`;
            insert("api_keys", { key_id: "key-3", key_hash: (await checkCode(leaked)).slice(7), note: "API_KEY" });
            await run("revoke-api-key", [leaked], "revoked successfully");
            expect(output).toContain("key-3");
            await run("revoke-api-key", [leaked], "already revoked");
        });

        it("should not print a key that the database does not know", async () => {
            const unknown = `sk_${"cd".repeat(32)}`;
            await run("revoke-api-key", [unknown], "not found");
            expect(output).not.toContain(unknown);
        });

        it.each([
            ["key-2", "already revoked"],
            ["key-3", "not found"],
            [undefined, "npm run admin:revoke-key -- <key_id>"],
        ])("should say why %s cannot be revoked", async (id, reason) => {
            await run("revoke-api-key", id ? [id] : [], reason);
            expect(process.exitCode).toBe(1);
        });
    });

    describe("links", () => {
        const REVOKED_AT = "2026-12-01T00:00:00.000Z";
        const revokedIds = () => rows("links").flatMap((link) => (link.revoked_at ? [link.seq_id] : []));

        beforeEach(() => {
            insert("api_keys", { key_id: "key-1", key_hash: "hash-1" });
            for (const seq_id of [1, 5, 10, 12]) {
                insert("links", { seq_id, code: `code${seq_id}`, url: "https://example.com/", created_by_key_id: "key-1" });
            }
        });

        it("should be listed while they work", async () => {
            insert("links", { seq_id: 20, code: "revoked", url: "x", created_by_key_id: "key-1", revoked_at: REVOKED_AT });
            insert("links", { seq_id: 21, code: "expired", url: "x", created_by_key_id: "key-1", expires_at: REVOKED_AT });
            insert("links", { seq_id: 22, code: "week", url: "x", created_by_key_id: "key-1", expires_at: "2099-01-01T00:00:00.000Z" });
            await run("list-links", [], "Found 5 active");
            expect(output).toMatch(/\[22] week[^[]*Ends: [^n][^[]*\[12] code12[^[]*Ends: never/);
            expect(output).not.toMatch(/revoked|expired/);
        });

        it.each([
            [["--id", "5"], [5]],
            [["--id", "1, 5,12"], [1, 5, 12]],
            [["--code", "code10"], [10]],
        ])("should be revoked with %j", async (args, ids) => {
            await run("revoke-link", args, "dangerously-delete");
            expect(revokedIds()).toEqual(ids);
            expect(output).toContain(`--tag ${ids.map((id) => `code${id}`).join()}\n`);
            expect(process.exitCode).toBeUndefined();
        });

        it.each(["12x", "1,99999999999", "5-10", "1,x", "1,,5", "1.5", ""])("should all stay when one ID is wrong, as in --id %j", async (id) => {
            await run("revoke-link", ["--id", id], "is not the ID of a link");
            expect(process.exitCode).toBe(1);
            expect(queries).toEqual([]);
        });

        it.each([[[]], [["--id", "1", "--code", "code5"]]])("should all stay when the arguments are %j", async (args) => {
            await run("revoke-link", args, "Give either --id or --code");
            expect(process.exitCode).toBe(1);
            expect(queries).toEqual([]);
        });

        it("should be revoked also when another one does not exist", async () => {
            await run("revoke-link", ["--id", "99,5"], "--tag code5\n");
            expect(output).toContain("99: not found");
            expect(revokedIds()).toEqual([5]);
            expect(process.exitCode).toBe(1);
        });

        it("should keep the time when they were revoked first", async () => {
            insert("links", { seq_id: 20, code: "revoked", url: "x", created_by_key_id: "key-1", revoked_at: REVOKED_AT });
            await run("revoke-link", ["--code", "revoked"], "--tag revoked\n");
            expect(rows("links").at(-1)!.revoked_at).toBe(REVOKED_AT);
        });

        it("should print no command when none was found", async () => {
            await run("revoke-link", ["--code", "nothing"], "nothing: not found");
            await new Promise(setImmediate);
            expect(output).not.toContain("vercel");
        });
    });

    describe("migrate", () => {
        beforeEach(() => resetDatabase({ tables: false }));

        it("should make the tables once", async () => {
            await run("migrate", [], `Applied ${migrations.length} migration`);
            expect(rows("schema_migrations")).toMatchObject(migrations.map(({ version, name }) => ({ version, name })));
            expect(rows("links")).toEqual([]);

            await run("migrate", [], "Applied 0 migration");
        });

        it("should have no time limit, because a big table takes long", async () => {
            await run("migrate", [], "Applied");
            expect(postgres).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ query_timeout: 0 }));
        });

        it("should stop at once when the database cannot be reached", async () => {
            breakDatabase();
            await run("migrate", [], "CONNECTION_CLOSED");
            expect(process.exitCode).toBe(1);
            expect(queries).toHaveLength(1);
        });

        it("should leave nothing of a migration that fails, and stop there", async () => {
            vi.doMock("@/lib/migrations", () => ({
                migrations: [
                    { version: 1, name: "good", sql: "CREATE TABLE one (id INTEGER);" },
                    { version: 2, name: "bad", sql: "CREATE TABLE two (id INTEGER); CREATE TABLE one (id INTEGER);" },
                    { version: 3, name: "later", sql: "CREATE TABLE three (id INTEGER);" },
                ],
            }));
            await run("migrate", [], "table one already exists");
            vi.doUnmock("@/lib/migrations");

            expect(process.exitCode).toBe(1);
            expect(rows("schema_migrations")).toMatchObject([{ version: 1 }]);
            expect(() => rows("two")).toThrow("no such table");
            expect(() => rows("three")).toThrow("no such table");
        });
    });

    describe("setup, which a host runs before a deploy or a start", () => {
        const KEY = `sk_${"ab".repeat(32)}`;
        const OTHER_KEY = `sk_${"cd".repeat(32)}`;
        const keys = () => rows("api_keys").map((row) => [row.key_hash, row.note, row.revoked_at === null]);

        beforeEach(() => resetDatabase({ tables: false }));

        it.each(["", PEPPER])("should make the tables and save the key, once, when API_KEY_PEPPER is %j", async (pepper) => {
            vi.stubEnv("API_KEY_PEPPER", pepper);
            vi.stubEnv("API_KEY", ` ${KEY}\n`); // pasted with the space around it
            await run("setup", [], "works");
            expect(output).toContain(`Applied ${migrations.length} migration`);
            expect(keys()).toEqual([[hashApiKey(KEY), "API_KEY", true]]);
            expect(output).not.toContain(KEY);

            await run("setup", [], "works");
            expect(output).toContain("Applied 0 migration");
            expect(keys()).toEqual([[hashApiKey(KEY), "API_KEY", true]]);
        });

        it("should take the lock before anything else, because two starts can come at the same moment", async () => {
            vi.stubEnv("API_KEY", KEY);
            await run("setup", [], "works");
            const starts = queries.filter((query) => query.includes("CREATE TABLE IF NOT EXISTS schema_migrations") && !migrations.some(({ sql }) => sql === query));
            expect(starts).toHaveLength(migrations.length + 1); // one for each migration, and one for the key
            for (const start of starts) expect(start).toMatch(/^\s*SELECT pg_advisory_xact_lock\(\d+\);/);
        });

        it("should end the main key before it when the settings get a new one, and no other key", async () => {
            vi.stubEnv("API_KEY", KEY);
            await run("setup", [], "works");
            insert("api_keys", { key_id: "by-hand", key_hash: "hash", note: "laptop" });
            vi.stubEnv("API_KEY", OTHER_KEY);
            await run("setup", [], "works");
            expect(keys()).toEqual([
                [hashApiKey(KEY), "API_KEY", false],
                ["hash", "laptop", true],
                [hashApiKey(OTHER_KEY), "API_KEY", true],
            ]);
        });

        // Without the lock, a main key that a thief made in the same moment survived in 21 of 300 tries on a real Postgres
        it("should wait for keys that are being made before it ends the main keys, and lock nothing when it ends none", async () => {
            const isLock = (query: string) => query.includes("LOCK TABLE api_keys IN SHARE ROW EXCLUSIVE MODE");
            vi.stubEnv("API_KEY", KEY);
            await run("setup", [], "works");
            expect(queries.findIndex(isLock)).toBeGreaterThan(-1);
            expect(queries.findIndex(isLock)).toBeLessThan(queries.findIndex((query) => query.includes("UPDATE api_keys SET revoked_at")));
            queries.length = 0;
            await run("setup", [], "works");
            expect(queries.some(isLock)).toBe(false);
        });

        it("should leave a newer main key alone when the settings still have the one that it replaced", async () => {
            vi.stubEnv("API_KEY", KEY);
            await run("setup", [], "works");
            const post = (path: string, key: string, body: object) => {
                const headers = { authorization: `Bearer ${key}` };
                return server.fetch(new Request(`https://go.example.com/api/v1/keys${path}`, { method: "POST", headers, body: JSON.stringify(body) }));
            };
            const { key } = (await (await post("", KEY, { main: true })).json()) as { key: string };
            await post("/revoke", key, { id: rows("api_keys")[0]!["key_id"] });

            await run("setup", [], "stays revoked");
            expect(keys()).toEqual([
                [hashApiKey(KEY), "API_KEY", false],
                [hashApiKey(key), "API_KEY", true],
            ]);
        });

        it("should leave the main key alone when the settings have a revoked key that was never one", async () => {
            vi.stubEnv("API_KEY", OTHER_KEY);
            await run("setup", [], "works");
            insert("api_keys", { key_id: "by-hand", key_hash: hashApiKey(KEY), note: "laptop", revoked_at: "2026-12-04T08:00:00.000Z" });
            vi.stubEnv("API_KEY", KEY);
            await run("setup", [], "stays revoked");
            expect(keys()).toEqual([
                [hashApiKey(OTHER_KEY), "API_KEY", true],
                [hashApiKey(KEY), "laptop", false],
            ]);
        });

        it("should make the main key of one that was made by hand", async () => {
            vi.stubEnv("API_KEY", OTHER_KEY);
            await run("setup", [], "works");
            insert("api_keys", { key_id: "by-hand", key_hash: hashApiKey(KEY), note: "laptop" });
            vi.stubEnv("API_KEY", KEY);
            await run("setup", [], "works");
            expect(keys()).toEqual([
                [hashApiKey(OTHER_KEY), "API_KEY", false],
                [hashApiKey(KEY), "API_KEY", true],
            ]);
        });

        // The hashes decide which of the two rows the database gives first, so each one gets both roles
        it.each([0, 1])("should change nothing for a key that is there twice, by hand with a pepper and from its check code (%i)", async (i) => {
            vi.stubEnv("API_KEY_PEPPER", PEPPER);
            vi.stubEnv("API_KEY", OTHER_KEY);
            await run("setup", [], "works");
            const hashes = hashesOf(KEY);
            insert("api_keys", { key_id: "main", key_hash: hashes[i]!, note: "API_KEY" });
            insert("api_keys", { key_id: "by-hand", key_hash: hashes[1 - i]!, note: "laptop" });
            vi.stubEnv("API_KEY", KEY);
            let before = rows("api_keys");
            await run("setup", [], "works");
            expect(rows("api_keys")).toEqual(before);

            await run("revoke-api-key", ["by-hand"], "revoked successfully");
            before = rows("api_keys");
            await run("setup", [], "stays revoked");
            expect(rows("api_keys")).toEqual(before);
        });

        describe("with the check code of a key that the extension made", () => {
            const list = async () => {
                const headers = { authorization: `Bearer ${KEY}` };
                const response = await server.fetch(new Request("https://go.example.com/api/v1/keys", { headers }));
                return response.status === 200 ? ((await response.json()) as { keys: object[] }).keys : response.status;
            };

            // go.a04.dev has keys that were made with a pepper, and a check code never has one
            it.each(["", PEPPER])("should make that key the main key when API_KEY_PEPPER is %j", async (pepper) => {
                vi.stubEnv("API_KEY_PEPPER", pepper);
                vi.stubEnv("API_KEY", ` ${await checkCode(KEY)}\n`);
                await run("setup", [], "works");
                expect(await list()).toMatchObject([{ main: true, current: true }]);

                await run("setup", [], "works");
                expect(await list()).toHaveLength(1);
            });

            it("should change nothing when the settings get the key itself later", async () => {
                vi.stubEnv("API_KEY_PEPPER", PEPPER);
                vi.stubEnv("API_KEY", await checkCode(KEY));
                await run("setup", [], "works");
                const before = rows("api_keys");
                vi.stubEnv("API_KEY", KEY);
                await run("setup", [], "works");
                expect(rows("api_keys")).toEqual(before);
            });

            it("should end the main key before it", async () => {
                vi.stubEnv("API_KEY", OTHER_KEY);
                await run("setup", [], "works");
                vi.stubEnv("API_KEY", await checkCode(KEY));
                await run("setup", [], "works");
                expect(keys()).toEqual([
                    [hashApiKey(OTHER_KEY), "API_KEY", false],
                    [hashApiKey(KEY), "API_KEY", true],
                ]);
            });
        });

        it.each([
            ["without a key", {}],
            ["in a preview", { API_KEY: KEY, VERCEL_ENV: "preview" }],
        ])("should not touch the database %s", async (_, settings) => {
            for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
            await run("setup", [], "stays as it is");
            expect(process.exitCode).toBeUndefined();
            expect(queries).toEqual([]);
        });

        it.each(["sk_123", "a password", KEY.toUpperCase(), `${KEY}0`, "sha256:123", KEY.slice(3)])("should stop the deploy for the key %j", async (key) => {
            vi.stubEnv("API_KEY", key);
            await run("setup", [], "API_KEY has to be sk_");
            expect(process.exitCode).toBe(1);
            expect(output).not.toContain(key);
            expect(queries).toEqual([]);
        });

        it("should stop the deploy when the database cannot be reached", async () => {
            vi.stubEnv("API_KEY", KEY);
            breakDatabase();
            await run("setup", [], "CONNECTION_CLOSED");
            expect(process.exitCode).toBe(1);
        });
    });
});
