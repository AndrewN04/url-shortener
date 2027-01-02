/**
 * What the settings page does with keys, against the code of the real server
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeKey, noAnswer, readKeyAnswer, readShared, replaceKey, sharedText } from "../../extension/chrome/core.js";
import { hashApiKey } from "@/lib/crypto";
import server from "@/server";
import { insert, resetDatabase, rows } from "../fake-postgres";

const KEY = `sk_${"a".repeat(64)}`;
const HOST = "links.example.com";
const MAYBE = "The new key may work anyway. If you see it in the list, revoke it.";

describe("putting a new main key in the place of the old one", () => {
  let saved = { server: `https://${HOST}`, apiKey: KEY };
  let lost = { request: "", answer: "" };
  let canSave = true;
  let odd: Response | undefined;

  /** Sends a request as the extension does. One of them can get lost, or its answer. */
  async function ask({ server: origin, apiKey }: typeof saved, path: string, body: object | undefined, wanted: string): ReturnType<typeof readKeyAnswer> {
    const nothing = { problem: noAnswer(HOST, { online: true }) };
    if (path === lost.request) return nothing;
    const init = { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${apiKey}` }, body: body && JSON.stringify(body) };
    const response = odd ?? await server.fetch(new Request(`${origin}/api/v1/${path}`, init));
    return path === lost.answer ? nothing : await readKeyAnswer(response, HOST, wanted);
  }
  const save = async (settings: typeof saved) => {
    if (canSave) saved = settings;
    return canSave;
  };
  const works = async (apiKey: string) => Boolean((await ask({ ...saved, apiKey }, "keys", undefined, "keys")).data);

  beforeEach(() => {
    saved = { server: `https://${HOST}`, apiKey: KEY };
    lost = { request: "", answer: "" };
    canSave = true;
    odd = undefined;
    resetDatabase();
    insert("api_keys", { key_id: "old", key_hash: hashApiKey(KEY), note: "API_KEY" });
  });
  afterEach(() => void vi.restoreAllMocks());

  it("saves the new one, and then ends the old one", async () => {
    const { key, problem } = await replaceKey(saved, "old", ask, save);
    expect(problem).toBeUndefined();
    expect(saved).toEqual({ server: `https://${HOST}`, apiKey: key });
    expect([await works(key!), await works(KEY)]).toEqual([true, false]);
  });

  it.each([["the request", { request: "keys", answer: "" }], ["the answer", { request: "", answer: "keys" }]])(
    "keeps the old one when %s for a new key gets lost",
    async (_, loss) => {
      lost = loss;
      const { key, problem } = await replaceKey(saved, "old", ask, save);
      expect([key, problem?.text]).toEqual([undefined, expect.stringMatching(/^Can't reach links\.example\.com/)]);
      expect(problem?.text).toContain(MAYBE);
      lost = { request: "", answer: "" };
      expect([saved.apiKey, await works(KEY)]).toEqual([KEY, true]);
    }
  );

  it.each([["nothing", new Response(null, { status: 204 })], ["a list", Response.json({ keys: [] })], ["half a key", Response.json({ id: "2", key: "sk_123" }, { status: 201 })]])(
    "keeps the old one when the answer to the request for a new key is %s",
    async (_, answer) => {
      odd = answer;
      const { key, problem } = await replaceKey(saved, "old", ask, save);
      expect([key, problem?.text]).toEqual([undefined, expect.stringContaining(HOST)]);
      expect(saved).toEqual({ server: `https://${HOST}`, apiKey: KEY });
    }
  );

  it("keeps the old one, and ends the new one, when the browser cannot save it", async () => {
    canSave = false;
    const { key, problem } = await replaceKey(saved, "old", ask, save);
    expect([key, problem?.text]).toEqual([undefined, expect.stringContaining("keep the old one")]);
    expect([saved.apiKey, await works(KEY)]).toEqual([KEY, true]);
    expect(rows("api_keys").map((row) => row["revoked_at"] === null)).toEqual([true, false]);
    expect(problem?.text).not.toContain(MAYBE);
  });

  it("says that a new one may be left when the browser cannot save it and the server does not end it", async () => {
    canSave = false;
    lost = { request: "keys/revoke", answer: "" };
    const { problem } = await replaceKey(saved, "old", ask, save);
    expect(problem?.text).toMatch(/keep the old one/);
    expect(problem?.text).toContain(MAYBE);
    expect(rows("api_keys").map((row) => row["revoked_at"] === null)).toEqual([true, true]);
  });

  it("uses the new one, and warns about the old one when that could not be revoked", async () => {
    lost = { request: "keys/revoke", answer: "" };
    const { key, problem } = await replaceKey(saved, "old", ask, save);
    expect(saved.apiKey).toBe(key);
    expect(problem?.text).toMatch(/^The old key may still work\. Can't reach .* revoke it\.$/);
    expect([await works(key!), await works(KEY)]).toEqual([true, true]);
  });
});

describe("asking for a new key", () => {
  const make = (ask: () => ReturnType<typeof readKeyAnswer>) => makeKey({ server: `https://${HOST}`, apiKey: KEY }, { name: "my laptop" }, ask);

  it("gives the key", async () => {
    const data = { id: "2", key: KEY };
    expect(await make(async () => ({ data }))).toEqual({ data });
  });

  it.each([
    ["no answer comes", async () => ({ problem: noAnswer(HOST, { online: true, timedOut: true }) }), true],
    ["the connection is gone", async () => ({ problem: noAnswer(HOST, { online: false }) }), true],
    ["a server in between gives up", () => readKeyAnswer(new Response("<!doctype html>", { status: 504 }), HOST, "key"), true],
    ["the server breaks", () => readKeyAnswer(Response.json({ error: "Internal server error" }, { status: 500 }), HOST, "key"), true],
    ["the server refuses", () => readKeyAnswer(Response.json({ error: "Rate limit exceeded" }, { status: 429 }), HOST, "key"), false],
  ])("tells if the server can have made it all the same when %s", async (_, ask, maybe) => {
    expect((await make(ask)).problem?.text.includes(MAYBE)).toBe(maybe);
  });
});

describe("an answer about the keys", () => {
  const read = (body: unknown, init?: ResponseInit, wanted = "keys") => readKeyAnswer(Response.json(body, init), HOST, wanted);
  const list = { keys: [{ id: "1", name: "phone", main: false, current: false, createdAt: "2027-01-01T00:00:00.000Z", lastLinkAt: null }] };
  const made = { id: "2", key: KEY };

  it("is a list, a new key, or nothing when a key was revoked", async () => {
    expect(await read(list)).toEqual({ data: list });
    expect(await read(made, { status: 201 }, "key")).toEqual({ data: made });
    expect(await readKeyAnswer(new Response(null, { status: 204 }), HOST, "nothing")).toEqual({ data: {} });
  });

  it.each([["a new key", "keys", made], ["a list", "key", list], ["a list", "nothing", list], ["a list with a hole", "keys", { keys: [null] }]])(
    "is a problem when %s comes in place of %s",
    async (_, wanted, body) => {
      const { data, problem } = await read(body, {}, wanted);
      expect([data, problem?.text]).toEqual([undefined, expect.stringContaining("(status 200)")]);
    }
  );

  it("tells a key that can only make links from one that does not work", async () => {
    expect(await read({ error: "Only the main key can manage keys" }, { status: 403 })).toEqual({ problem: { status: 403, text: expect.stringContaining("This key can make links") } });
    expect((await read({ error: "API key has been revoked" }, { status: 401 })).problem?.text).toBe(`${HOST} didn't accept this key: API key has been revoked. Enter a working key.`);
  });

  it.each([
    [400, "Name must have 1 to 60 characters", "accept this: Name must have 1 to 60 characters."],
    [404, "No key has this ID", "accept this: No key has this ID."],
    [429, "Rate limit exceeded", "Too many new keys"],
    [500, "Internal server error", "(status 500)"],
  ])("explains a status %i", async (status, error, text) => {
    expect((await read({ error }, { status })).problem?.text).toContain(text);
  });

  it.each([
    ["the 404 page of a server without this", new Response("<!doctype html>", { status: 404 })],
    ["a 405 of a server without this", new Response(null, { status: 405 })],
    ["a page of another site", new Response("<!doctype html>", { status: 200 })],
    ["JSON of another site", Response.json({ keys: "none", key: "sk_short" })],
  ])("asks for a newer server after %s", async (_, response) => {
    expect((await readKeyAnswer(response, HOST, "keys")).problem?.text).toMatch(/^links\.example\.com can't show its keys.*update the server/);
  });
});

describe("a server and its key for another computer", () => {
  const both = { server: `https://${HOST}`, apiKey: KEY };

  it("is one text that fills both fields there", () => {
    expect(readShared(sharedText(both))).toEqual(both);
  });

  it.each([
    ["line ends of Windows", `Server: https://${HOST}\r\nAPI key: ${KEY}\r\n`],
    ["one line, as some programs paste it", ` Server: https://${HOST} API key: ${KEY}`],
    ["no labels", `https://${HOST}\n${KEY}`],
  ])("survives %s", (_, text) => {
    expect(readShared(text)).toEqual(both);
  });

  it.each(["", KEY, `https://${HOST}`, `https://${HOST} sk_123`, `${sharedText(both)} and more`, `${KEY} https://${HOST}`, `║  API KEY:    ${KEY}`, `Bearer ${KEY}`, `API_KEY=${KEY}`, `key: ${KEY}`])("leaves every other paste alone: %j", (text) => {
    expect(readShared(text)).toBeNull();
  });
});
