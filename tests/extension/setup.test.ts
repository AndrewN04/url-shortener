/**
 * The setup of a server of one's own: what Vercel gets, and how the extension finds out that the server knows its key
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { homePage } from "@/app/home";
import { hashesOf } from "@/lib/crypto";
import server from "@/server";
import { checkCode, checkServer, checkSettings, deployUrl, movedTo, newKey, newServer, noAnswer, oldServer, proofOf, waitingText } from "../../extension/chrome/core.js";
import { insert, resetDatabase } from "../fake-postgres";

const KEY = `sk_${"a1".repeat(32)}`;
const OTHER_KEY = `sk_${"b2".repeat(32)}`;
const NEW = { name: "links-k3v9x2", server: "https://links-k3v9x2.vercel.app", apiKey: KEY };
const OLD = { server: "https://links.example.com", apiKey: KEY };

describe("a new server", () => {
    it("has a key that the server takes, and a check code that it can find the key by", async () => {
        const key = newKey();
        expect(key).toMatch(/^sk_[0-9a-f]{64}$/);
        expect(newKey()).not.toBe(key);
        const code = await checkCode(key);
        expect(code).toMatch(/^sha256:[0-9a-f]{64}$/);
        expect(hashesOf(key)).toContain(code.slice(7));
    });

    it("has an address that is known before it exists, without letters that look alike", () => {
        const { name, server: address, apiKey } = newServer();
        expect(name).toMatch(/^links-[2-9bcdfghjkmnpqrstvwxz]{6}$/);
        expect([address, apiKey]).toEqual([`https://${name}.vercel.app`, expect.stringMatching(/^sk_/)]);
        expect(checkServer(address)).toEqual({ server: address });
        expect(newServer().name).not.toBe(name);
    });

    it("gets a new name for another try, because GitHub takes each name only once, and can still come up at an earlier address", () => {
        const second = newServer(NEW);
        expect(second).toEqual({ name: expect.stringMatching(/^links-/), server: `https://${second.name}.vercel.app`, apiKey: KEY, earlier: [NEW.server] });
        expect(second.name).not.toBe(NEW.name);
        expect(newServer(second).earlier).toEqual([second.server, NEW.server]);
    });

    it("can have an address that somebody types, and then the one before it still counts", () => {
        expect(movedTo(NEW, "https://links-k3v9x2-teal-six.vercel.app")).toEqual({ ...NEW, server: "https://links-k3v9x2-teal-six.vercel.app", earlier: [NEW.server] });
    });

    it("comes from the same repository, with the same database and setting, as with the button of the website", async () => {
        vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "go.a04.dev");
        const button = /https:\/\/vercel\.com\/new\/clone\?[^"]+/.exec(await homePage().text())![0].replaceAll("&amp;", "&");
        vi.unstubAllEnvs();
        const ours = new URL(await deployUrl(NEW));
        const theirs = new URL(button);
        expect(ours.origin + ours.pathname).toBe(theirs.origin + theirs.pathname);
        for (const name of ["repository-url", "stores", "env"]) expect(ours.searchParams.get(name), name).toBe(theirs.searchParams.get(name));
        expect([...ours.searchParams.keys()].sort()).toEqual(["env", "envDefaults", "envDescription", "project-name", "repository-name", "repository-url", "stores"]);
    });

    it("gives Vercel its name and the check code, and never the key", async () => {
        const url = await deployUrl(NEW);
        const { searchParams } = new URL(url);
        expect([searchParams.get("project-name"), searchParams.get("repository-name")]).toEqual(["links-k3v9x2", "links-k3v9x2"]);
        expect(JSON.parse(searchParams.get("envDefaults")!)).toEqual({ API_KEY: await checkCode(KEY) });
        expect(decodeURIComponent(url)).not.toContain(KEY.slice(3, 20));
    });

    it("has to show that it has the check code, as tests/keys.test.ts expects it from the server", async () => {
        expect(await proofOf(KEY, "0f".repeat(32), "links-k3v9x2.vercel.app")).toBe("9517ab4f9d7f0768cb698adf02a03d33ceb9c7e51704ad4a4d56b6c2817edbea");
    });
});

describe("a new key for a server that exists", () => {
    it("is the one from the setup before it, when that server can have the check code already", () => {
        expect(oldServer(OLD.server, OLD)).toEqual(OLD);
        expect(oldServer("https://go.example.com", NEW)).toEqual({ server: "https://go.example.com", apiKey: KEY }); // the new server, at another address
    });

    it("is never the one of another server that exists", () => {
        for (const before of [undefined, OLD]) {
            const { server: address, apiKey } = oldServer("https://go.example.com", before);
            expect([address, apiKey]).toEqual(["https://go.example.com", expect.stringMatching(/^sk_[0-9a-f]{64}$/)]);
            expect(apiKey).not.toBe(KEY);
        }
    });
});

describe("what the setup says while the server does not know the key", () => {
    const unknown = { isUnknown: true };
    const ended = { status: 401, text: "links.example.com didn't accept this key: API key has been revoked. Enter a working key." };
    const silence = noAnswer("links-k3v9x2.vercel.app", { online: true });
    const offline = noAnswer("links-k3v9x2.vercel.app", { online: false });

    it.each([
        ["a new server is not there yet", NEW, silence, true, false, /^Waiting for your server…$/],
        ["a server that exists has not got the check code yet", OLD, unknown, true, false, /^Waiting for links\.example\.com…$/],
        ["a new server has another key", NEW, unknown, true, true, /^Your server has another key\..*check code.*API_KEY.*deploy again/],
        ["a new server has no database", NEW, { status: 503, text: "broken" }, true, true, /^Your server has a problem \(status 503\).*database and API_KEY.*deploy again/],
        ["a server that exists cannot be reached", OLD, noAnswer("links.example.com", { online: true }), true, true, /^Can't reach links\.example\.com/],
        ["a server that exists is broken", OLD, { status: 503, text: "links.example.com has a problem right now" }, true, true, /^links\.example\.com has a problem right now$/],
        ["the connection is gone", NEW, offline, false, true, /^You're offline\. The setup goes on/],
        ["the connection is gone, for a server that exists", OLD, offline, false, true, /^You're offline\. The setup goes on/],
        ["an answer came, although the browser believes that it is offline", OLD, unknown, false, false, /^Waiting for links\.example\.com…$/],
        ["the server has the check code, and refuses the key all the same", OLD, ended, true, true, /^links\.example\.com didn't accept this key/],
        ["the browser cannot save it", NEW, { text: "Your browser couldn't save this" }, true, true, /^Your browser couldn't save this$/],
    ])("when %s", (_, setup, problem, isOnline, isProblem, text) => {
        expect(waitingText(setup, problem, isOnline)).toEqual({ text: expect.stringMatching(text), isProblem });
    });
});

describe("a new address of the same server", () => {
    const saved = { server: "https://links-k3v9x2.vercel.app", apiKey: KEY };
    const typed = { server: "go.example.com", apiKey: KEY };

    it("takes the key along only when somebody says that it is the same server", () => {
        expect(checkSettings(typed, saved)).toEqual({ field: "apiKey", problem: expect.stringMatching(/key for links-k3v9x2\.vercel\.app\..*Keep my key/) });
        expect(checkSettings({ ...typed, isSameServer: true }, saved)).toEqual({ settings: { server: "https://go.example.com", apiKey: KEY } });
    });
});

describe("the end of the setup", () => {
    const stores = { local: {} as Record<string, unknown>, sync: {} as Record<string, unknown> };
    let isFull = false;
    let onRequest = () => {};
    let isThere = (_host: string) => true;
    let answer = (_url: string): Response | Promise<Response> | undefined => undefined; // what somebody else says who has the address
    const sent: [string, string | null][] = []; // the host and the key of each request
    const asked: [string, RequestInit][] = []; // the same requests, with everything else
    const area = (name: "local" | "sync") => ({
        get: async (keys: string | string[]) => structuredClone(Object.fromEntries([keys].flat().filter((key) => key in stores[name]).map((key) => [key, stores[name][key]]))),
        set: async (items: object) => {
            if (isFull) throw new Error("QUOTA_BYTES quota exceeded");
            Object.assign(stores[name], items);
        },
        remove: async (key: string) => {
            delete stores[name][key];
        },
    });

    /** The same functions as in the browser. The requests go to the code of the real server. */
    async function load() {
        vi.stubGlobal("browser", { storage: { local: area("local"), sync: area("sync") } });
        vi.stubGlobal("navigator", { onLine: true });
        vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
            const { host } = new URL(url);
            sent.push([host, new Headers(init.headers).get("authorization")]);
            asked.push([url, init]);
            onRequest();
            if (!isThere(host)) return Promise.reject(new TypeError("Failed to fetch")); // no server has this name
            return Promise.resolve(answer(url) ?? ownServer(url, init));
        });
        return await import("../../extension/chrome/page.js");
    }

    /** A browser always sends the host, and a proxy the one of the server behind it. */
    const ownServer = (url: string, init: RequestInit = {}, { host } = new URL(url)) =>
        server.fetch(new Request(url, { ...init, headers: { ...(init.headers as object), host } }));

    beforeEach(() => {
        resetDatabase();
        stores.local = { setup: NEW, linkHistory: [] };
        stores.sync = { apiKey: OTHER_KEY }; // what version 1 saved
        isFull = false;
        onRequest = () => {};
        isThere = () => true;
        answer = () => undefined;
        sent.length = asked.length = 0;
    });
    afterEach(() => void vi.unstubAllGlobals());
    const knowKey = () => insert("api_keys", { key_id: "1", key_hash: hashesOf(KEY)[1]!, note: "API_KEY" });

    it("does nothing without a setup", async () => {
        const { finishSetup } = await load();
        stores.local = {};
        expect(await finishSetup()).toEqual({});
        expect(stores.sync).toEqual({ apiKey: OTHER_KEY });
    });

    it("keeps waiting while the server does not know the key", async () => {
        const { finishSetup } = await load();
        expect(await finishSetup()).toEqual({ setup: NEW, problem: { isUnknown: true } });
        expect([stores.local["setup"], stores.sync]).toEqual([NEW, { apiKey: OTHER_KEY }]);
        expect(sent).toEqual([["links-k3v9x2.vercel.app", null]]);
    });

    it("asks with a new nonce each time, and follows no redirect, because the key is for this server only", async () => {
        const { finishSetup } = await load();
        await finishSetup();
        knowKey();
        await finishSetup();
        const [first, second] = asked.map(([url]) => new URL(url).searchParams.get("nonce"));
        expect([first, second]).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/), expect.stringMatching(/^[0-9a-f]{64}$/)]);
        expect(first).not.toBe(second);
        expect(asked.map(([, init]) => init.redirect)).toEqual(["error", "error", "error"]); // two questions for the proof, and one with the key
    });

    it.each([
        ["says that the key has ended", () => Response.json({ error: "API key has been revoked" }, { status: 401 })],
        ["says yes to everything", () => Response.json({ keys: [], proofs: ["0".repeat(64)] })],
        ["passes each question on to the real server", (url: string) => ownServer(url, {}, { host: "links-second.vercel.app" } as URL)],
    ])("never gives the key to a stranger who has taken the address and %s", async (_, say) => {
        const { finishSetup } = await load();
        knowKey();
        answer = say as typeof answer;
        expect(await finishSetup()).toEqual({ setup: NEW, problem: { isUnknown: true } });
        expect([sent, stores.sync]).toEqual([[["links-k3v9x2.vercel.app", null]], { apiKey: OTHER_KEY }]);
    });

    it("gives the key only to the one address that has proved it", async () => {
        const { finishSetup } = await load();
        knowKey();
        stores.local = { setup: { ...NEW, server: "https://links-second.vercel.app", earlier: [NEW.server] } };
        answer = (url) => (url.includes("links-second") ? undefined : Response.json({ keys: [], proofs: ["0".repeat(64)] }));
        expect(await finishSetup()).toMatchObject({ isDone: true });
        expect(sent.filter(([, key]) => key)).toEqual([["links-second.vercel.app", `Bearer ${KEY}`]]);
    });

    it("makes a new key when the server has ended this one, because the page would show its check code for ever", async () => {
        const { finishSetup } = await load();
        insert("api_keys", { key_id: "1", key_hash: hashesOf(KEY)[1]!, note: "API_KEY", revoked_at: "2027-01-01T12:00:00.000Z" });
        const { setup, problem } = await finishSetup();
        expect([setup, problem]).toEqual([{ ...NEW, apiKey: expect.stringMatching(/^sk_[0-9a-f]{64}$/) }, { isUnknown: true }]);
        expect(setup.apiKey).not.toBe(KEY);
        expect([stores.local["setup"], stores.sync]).toEqual([setup, { apiKey: OTHER_KEY }]);

        stores.local = { setup: NEW };
        isFull = true;
        expect(await finishSetup()).toEqual({ setup: NEW, problem: { text: "Your browser couldn't save this: QUOTA_BYTES quota exceeded" } });
    });

    it("also makes one when a server at an earlier address has ended the key, and forgets no address", async () => {
        const { finishSetup } = await load();
        const setup = { ...NEW, server: "https://links-second.vercel.app", earlier: ["https://links-first.vercel.app", NEW.server] };
        stores.local = { setup };
        insert("api_keys", { key_id: "1", key_hash: hashesOf(KEY)[1]!, note: "API_KEY", revoked_at: "2027-01-01T12:00:00.000Z" });
        isThere = (host) => host === new URL(NEW.server).host;
        const { setup: next } = await finishSetup();
        expect(next).toEqual({ ...setup, apiKey: expect.stringMatching(/^sk_/) });
        expect(next.apiKey).not.toBe(KEY);
    });

    it("keeps its key when the server refuses it for another reason", async () => {
        const { finishSetup } = await load();
        knowKey();
        answer = (url) => (url.endsWith("/api/v1/keys") ? Response.json({ error: "Invalid API key" }, { status: 401 }) : undefined);
        expect(await finishSetup()).toEqual({ setup: NEW, problem: { status: 401, text: expect.stringContaining("Invalid API key") } });
        expect(stores.local["setup"]).toEqual(NEW);
    });

    it.each([[{}], [{ proofs: null }], [[]]])("says what is wrong when somebody else's website answers %j", async (body) => {
        const { finishSetup } = await load();
        answer = () => Response.json(body);
        expect(await finishSetup()).toEqual({ setup: NEW, problem: { status: 200, text: expect.stringContaining("can't show its keys here") } });
    });

    it("also shows at a new address that it is the same server, and gets no key for that", async () => {
        const { askForProof } = await load();
        const settings = { server: "https://go.example.com", apiKey: KEY };
        expect(await askForProof(settings)).toEqual({ isUnknown: true });
        knowKey();
        expect(await askForProof(settings)).toBeUndefined();
        isThere = () => false;
        expect(await askForProof(settings)).toMatchObject({ at: "request", text: expect.stringContaining("Can't reach go.example.com") });
        expect(sent).toEqual(Array(3).fill(["go.example.com", null]));
    });

    it("says when a server is too old for a check code", async () => {
        const { finishSetup } = await load();
        stores.local = { setup: OLD };
        answer = () => new Response("<h1>No such link</h1>", { status: 404 }); // the one of version 2.0
        const { problem } = await finishSetup();
        expect(waitingText(OLD, problem, true)).toEqual({ text: "links.example.com doesn't know check codes. Check the address, or update the server first.", isProblem: true });
        expect(sent).toEqual([["links.example.com", null]]);
    });

    it("saves the server and the key as soon as the server knows it", async () => {
        const { finishSetup } = await load();
        knowKey();
        expect(await finishSetup()).toEqual({ setup: NEW, isDone: true });
        expect(stores.sync).toEqual({ account: { server: NEW.server, apiKey: KEY } });
        expect(stores.local).toEqual({ linkHistory: [] });
    });

    it("also counts when the server comes up at an earlier address", async () => {
        const { finishSetup } = await load();
        const setup = { ...NEW, server: "https://links-second.vercel.app", earlier: ["https://links-first.vercel.app", NEW.server] };
        stores.local = { setup };
        knowKey();
        isThere = (host) => host === new URL(NEW.server).host;
        expect(await finishSetup()).toEqual({ setup, isDone: true });
        expect(stores.sync).toEqual({ account: { server: NEW.server, apiKey: KEY } });
    });

    it.each([
        ["never answers", () => new Promise<Response>(() => {})],
        ["leads to the same server", () => undefined],
    ])("takes the newest address, and does not wait for an earlier one that %s", async (_, say) => {
        const { finishSetup } = await load();
        const setup = { ...NEW, server: "https://go.example.com", earlier: [NEW.server] };
        stores.local = { setup };
        knowKey();
        answer = (url) => (url.startsWith(NEW.server) ? say() : undefined);
        expect(await finishSetup()).toEqual({ setup, isDone: true });
        expect(stores.sync).toEqual({ account: { server: "https://go.example.com", apiKey: KEY } });
    });

    it("tells what is wrong with the one address that answers", async () => {
        const { finishSetup } = await load();
        const setup = { ...NEW, server: "https://links-second.vercel.app", earlier: [NEW.server] };
        stores.local = { setup };
        isThere = (host) => host === new URL(NEW.server).host;
        expect(await finishSetup()).toEqual({ setup, problem: { isUnknown: true } });
        isThere = () => false;
        expect(await finishSetup()).toEqual({ setup, problem: expect.objectContaining({ at: "request", text: expect.stringContaining("links-second.vercel.app") }) });
    });

    it.each([["another one started", { ...NEW, apiKey: OTHER_KEY }], ["the address changed", { ...NEW, server: "https://go.example.com" }], ["another window finished it", undefined]])(
        "does not count an answer when %s meanwhile",
        async (_, setup) => {
            const { finishSetup } = await load();
            knowKey();
            onRequest = () => void (stores.local = setup ? { setup } : {});
            expect(await finishSetup()).toEqual({});
            expect([stores.local["setup"], stores.sync]).toEqual([setup, { apiKey: OTHER_KEY }]);
        }
    );

    it("does not count an answer when another device brings its own server and key meanwhile", async () => {
        const { finishSetup } = await load();
        knowKey();
        const account = { server: OLD.server, apiKey: OTHER_KEY };
        onRequest = () => void (stores.sync = { account });
        expect(await finishSetup()).toEqual({});
        expect(stores.sync).toEqual({ account });
    });

    it("is also when somebody saves a key by hand, or clears it", async () => {
        const { saveAccount } = await load();
        expect(await saveAccount({ server: OLD.server, apiKey: "" })).toBe("");
        expect([stores.local, stores.sync]).toEqual([{ linkHistory: [] }, { account: { server: OLD.server, apiKey: "" } }]);
    });

    it("keeps the setup when the browser cannot save the account", async () => {
        const { finishSetup } = await load();
        knowKey();
        isFull = true;
        expect(await finishSetup()).toEqual({ setup: NEW, problem: { text: "Your browser couldn't save this: QUOTA_BYTES quota exceeded" } });
        expect(stores.local["setup"]).toEqual(NEW);
    });
});
