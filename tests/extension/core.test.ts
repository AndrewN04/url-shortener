import { describe, expect, it } from "vitest";
import {
  addToHistory,
  checkAddress,
  checkCustomTime,
  checkServer,
  checkSettings,
  dateText,
  DEFAULT_SERVER,
  endOf,
  isEndOfDrag,
  linkText,
  nearestChoice,
  NEVER,
  noAnswer,
  PRESETS,
  pulledOut,
  qrFileName,
  qrScale,
  readAnswer,
  readEndAnswer,
  readSettings,
  RULER,
  shareLeft,
  timeLeft,
  withoutLogin,
  workingLinks,
} from "../../extension/chrome/core.js";

const KEY = `sk_${"a1".repeat(32)}`;
const OTHER_KEY = `sk_${"b2".repeat(32)}`;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("expiry choices", () => {
  const now = Date.parse("2027-01-01T00:00:00Z");
  const tooLong = 'That is too long. Choose "No end" instead.';

  it("gives each choice the time that its name says", () => {
    for (const { label, seconds } of PRESETS) {
      const [number, unit] = label.split(" ");
      expect([label, seconds]).toEqual([label, (Number(number) * (unit!.startsWith("hour") ? HOUR : DAY)) / 1000]);
    }
  });

  it("has one default, and it has an end", () => {
    expect(PRESETS.filter((preset) => preset.isDefault)).toEqual([{ label: "7 days", seconds: 7 * 86_400, isDefault: true }]);
  });

  it.each([
    ["1", "minutes", 60],
    ["90", "minutes", 5400],
    ["12", "hours", 43_200],
    ["31", "days", 2_678_400],
    ["5", "years", 157_680_000],
    ["7900", "years", 249_134_400_000],
  ])("accepts %s %s", (amount, unit, ttl) => {
    expect(checkCustomTime(amount, unit, now)).toEqual({ ttl });
  });

  it.each([
    ["", "days", "Enter a whole number."],
    ["1.5", "hours", "Enter a whole number."],
    ["1.000", "days", "Enter a whole number."], // a thousand in many languages, and 1 for Number()
    ["1e-1", "hours", "Enter a whole number."], // six minutes for Number()
    ["0", "hours", "The shortest time is 1 minute."],
    ["-3", "days", "The shortest time is 1 minute."],
    ["8000", "years", tooLong],
    ["1e300", "minutes", tooLong],
  ])("refuses %j %s and says why", (amount, unit, problem) => {
    expect(checkCustomTime(amount, unit, now)).toEqual({ problem });
  });

  it("takes every end before the year 10000", () => {
    const lastDay = Date.parse("9999-12-31T00:00:00Z");
    expect(checkCustomTime("1439", "minutes", lastDay)).toEqual({ ttl: 86_340 });
    expect(checkCustomTime("1", "days", lastDay)).toEqual({ problem: tooLong });
  });
});

describe("time ruler", () => {
  it("gives each choice a part of the same width", () => {
    expect(RULER.map(({ seconds }) => seconds)).toEqual(PRESETS.map(({ seconds }) => seconds));
    expect(new Set(RULER.map(({ width }) => width)).size).toBe(1);
  });

  it("pulls the tape out to the chosen mark", () => {
    const marks = RULER.map((_, i) => RULER.slice(0, i + 1).reduce((sum, { width }) => sum + width, 0));
    expect(PRESETS.map(({ seconds }) => pulledOut(seconds))).toEqual(marks.map((length) => `${length}px`));
    expect(pulledOut(0)).toBe("0px");
  });

  it("stops at the last mark for a longer time", () => {
    expect(pulledOut(5 * 365 * 86_400)).toBe(pulledOut(30 * 86_400));
  });

  it("runs the tape over the whole ruler when a link has no end", () => {
    expect(pulledOut(NEVER)).toBe("100%");
  });

  it("puts a custom time between its two neighbours", () => {
    const { from, seconds, width } = RULER[3]!;
    expect(parseFloat(pulledOut((from + seconds) / 2))).toBeCloseTo(3.5 * width);
  });

  it("finds the choice that is nearest to the hook", () => {
    const { width } = RULER[0]!;
    const full = 4 * width + 90;
    expect([-20, 0, width, 1.4 * width, 1.6 * width, 3.9 * width, 4 * width + 40].map((x) => nearestChoice(x, full))).toEqual([
      3600, 3600, 3600, 3600, 86_400, 30 * 86_400, 30 * 86_400,
    ]);
    expect([4 * width + 50, full, full + 99].map((x) => nearestChoice(x, full))).toEqual([NEVER, NEVER, NEVER]);
  });

  it("ignores the click at the end of a drag, but not the one of an arrow key after it", () => {
    expect(isEndOfDrag(true, { detail: 1 })).toBe(true);
    expect(isEndOfDrag(true, { detail: 0 })).toBe(false);
    expect(isEndOfDrag(false, { detail: 1 })).toBe(false);
  });
});

describe("dates and remaining time", () => {
  const end = new Date("2027-01-08T20:20:00Z");

  it("counts the end of a new link from the clock of this computer, so one that is ahead does not call it ended", () => {
    const askedAt = Date.parse("2027-01-01T22:20:00Z"); // two hours ahead of the server
    expect(endOf("2027-01-01T21:20:00.000Z", 3600, askedAt)).toBe("2027-01-01T23:20:00.000Z");
    expect(endOf(null, NEVER, askedAt)).toBeNull();
    expect(endOf(null, 3600, askedAt)).toBeNull();
    expect(endOf("2027-01-31T20:20:00.000Z", NEVER, askedAt)).toBe("2027-01-31T20:20:00.000Z"); // a server with a longest time
  });

  it("writes the end in the language and the time zone of the browser", () => {
    const now = new Date("2027-01-01T20:20:00Z");
    expect(dateText(end, now, "long", "en-US", "America/New_York")).toBe("Friday, January 8 at 3:20 PM");
    expect(dateText(end, now, "short", "en-US", "America/New_York")).toBe("Fri, Jan 8, 3:20 PM");
    expect(dateText(end, now, "long", "de-DE", "Europe/Berlin")).toBe("Freitag, 8. Januar um 21:20");
    expect(dateText(end, now, "long", "ja-JP", "Asia/Tokyo")).toBe("1月9日土曜日 5:20");
  });

  it("adds the year when the end is in another one", () => {
    const now = new Date("2027-01-01T04:30:00Z"); // still 2026 in New York
    expect(dateText(end, now, "long", "en-US", "America/New_York")).toBe("Fri, January 8, 2027 at 3:20 PM");
    expect(dateText(end, now, "short", "en-US", "America/New_York")).toBe("Fri, Jan 8, 2027, 3:20 PM");
    expect(dateText(end, now, "long", "de-DE", "Europe/Berlin")).toBe("Freitag, 8. Januar um 21:20");
  });

  it.each([
    [7900 * 365 * DAY, "7,900 years left"],
    [5 * 365 * DAY - HOUR, "4 years 364 days left"],
    [366 * DAY, "1 year 1 day left"],
    [365 * DAY, "1 year left"],
    [365 * DAY - MINUTE, "364 days 23 hours left"],
    [30 * DAY, "30 days left"],
    [7 * DAY - 2000, "7 days left"], // making the link took two seconds
    [6 * DAY + 4 * HOUR + 59 * MINUTE, "6 days 4 hours left"],
    [DAY + HOUR, "1 day 1 hour left"],
    [DAY + 5 * MINUTE, "1 day left"],
    [3 * HOUR + 20 * MINUTE, "3 hours 20 minutes left"],
    [HOUR, "1 hour left"],
    [MINUTE, "1 minute left"],
    [MINUTE - 1, "Less than a minute left"],
    [0, "Ended"],
    [-DAY, "Ended"],
  ])("writes %d ms as %s", (ms, text) => {
    expect(timeLeft({ expiresAt: end.toISOString() }, end.getTime() - ms)).toBe(text);
  });

  it("measures how much of its life a link still has", () => {
    const link = { createdAt: "2027-01-01T00:00:00Z", expiresAt: "2027-01-05T00:00:00Z" };
    expect(shareLeft(link, Date.parse("2027-01-01T00:00:00Z"))).toBe(1);
    expect(shareLeft(link, Date.parse("2027-01-04T00:00:00Z"))).toBe(0.25);
    expect(shareLeft(link, Date.parse("2027-02-01T00:00:00Z"))).toBe(0);
  });

  it("always shows a link without an end as whole", () => {
    const link = { createdAt: "2027-01-01T00:00:00Z", expiresAt: null };
    expect(timeLeft(link, Date.parse("2040-01-01T00:00:00Z"))).toBe("No end");
    expect(shareLeft(link, Date.parse("2040-01-01T00:00:00Z"))).toBe(1);
  });
});

describe("addresses", () => {
  it.each([
    ["https://example.com/a?b=c#d", "https://example.com/a?b=c#d"],
    ["  http://example.com  ", "http://example.com/"],
    ["example.com/page", "https://example.com/page"],
    ["https://例え.jp/ページ", "https://xn--r8jz45g.jp/%E3%83%9A%E3%83%BC%E3%82%B8"],
  ])("accepts %s", (typed, url) => {
    expect(checkAddress(typed)).toEqual({ url });
  });

  it.each(["", "   ", "hello world", "https://", "chrome://extensions", "file:///C:/a.txt", "javascript:alert(1)", "mailto:a@example.com"])(
    "refuses %j with a message",
    (typed) => {
      expect(checkAddress(typed)).toEqual({ problem: expect.stringMatching(/\.$/) });
    }
  );

  it("refuses an address that the server would refuse for its length", () => {
    const address = "https://example.com/".padEnd(8000, "x");
    expect(checkAddress(address)).toEqual({ url: address });
    expect(checkAddress(`${address}x`)).toEqual({ problem: expect.stringContaining("8,000") });
  });

  it("shows a short link without its scheme", () => {
    expect(linkText("https://go.a04.dev/hT7mK2pQx9Rb")).toBe("go.a04.dev/hT7mK2pQx9Rb");
  });
});

describe("server", () => {
  it.each([
    ["https://go.a04.dev", "https://go.a04.dev"],
    ["https://links.example.com/api/v1/shorten?x=1", "https://links.example.com"],
    ["https://links.example.com:8443/", "https://links.example.com:8443"],
    ["links.example.com", "https://links.example.com"],
    ["http://localhost:3000/", "http://localhost:3000"],
  ])("keeps only the origin of %s", (typed, server) => {
    expect(checkServer(typed)).toEqual({ server });
  });

  it.each(["", "http://links.example.com", "http://localhost", "http://localhost.example.com:3000", "ftp://example.com", "localhost:3000", "not a server"])(
    "refuses %j",
    (typed) => {
      expect(checkServer(typed)).toEqual({ problem: expect.stringContaining("https://") });
    }
  );

  it("says where the address is when somebody takes the one of a page at Vercel", () => {
    expect(checkServer("https://vercel.com/anna/links-k3v9x2")).toEqual({ problem: expect.stringContaining("beside Domains") });
  });

  it("asks for an address when nobody has typed one", () => {
    expect(checkServer(" ")).toEqual({ problem: "Enter the address of your server, for example https://go.example.com." });
  });
});

it("leaves a user name and a password out of the address of a page", () => {
  expect(withoutLogin("https://anna:secret@www.example.com/a?b=c#d")).toBe("https://www.example.com/a?b=c#d");
  expect(withoutLogin("http://anna@localhost:3000/")).toBe("http://localhost:3000/");
  expect(withoutLogin("https://www.example.com/@anna?to=b@example.com")).toBe("https://www.example.com/@anna?to=b@example.com");
});

describe("settings", () => {
  it("reads a profile from version 1.0.0, which has only a key", () => {
    expect(readSettings({ apiKey: KEY })).toEqual({ server: DEFAULT_SERVER, apiKey: KEY });
    expect(DEFAULT_SERVER).toBe("https://go.a04.dev");
  });

  it("never mixes an old key with another server, when sync brings both", () => {
    const account = { server: "https://links.example.com", apiKey: OTHER_KEY };
    expect(readSettings({ account, apiKey: KEY })).toEqual(account);
  });

  it("reads an empty profile", () => {
    expect(readSettings({})).toEqual({ server: DEFAULT_SERVER, apiKey: "" });
  });

  it("saves a key for the server that is already in use", () => {
    const saved = readSettings({ apiKey: KEY });
    expect(checkSettings({ server: "https://go.a04.dev/", apiKey: ` ${OTHER_KEY}\n` }, saved)).toEqual({
      settings: { server: DEFAULT_SERVER, apiKey: OTHER_KEY },
    });
  });

  it("never takes a saved key to another server", () => {
    const saved = readSettings({ apiKey: KEY });
    for (const apiKey of [KEY, ""]) {
      const { field, problem, settings } = checkSettings({ server: "https://links.example.com", apiKey }, saved);
      expect(settings).toBeUndefined();
      expect(field).toBe("apiKey");
      expect(problem).toContain("links.example.com");
    }
  });

  it("saves another server together with its own key", () => {
    const saved = readSettings({ apiKey: KEY });
    expect(checkSettings({ server: "https://links.example.com", apiKey: OTHER_KEY }, saved)).toEqual({
      settings: { server: "https://links.example.com", apiKey: OTHER_KEY },
    });
  });

  it.each(["", "sk_", "sk_123", KEY.slice(0, -1), `${KEY}0`, KEY.toUpperCase(), KEY.replace("a", "g")])("refuses the key %j", (apiKey) => {
    expect(checkSettings({ server: DEFAULT_SERVER, apiKey }, readSettings({}))).toEqual({ field: "apiKey", problem: expect.any(String) });
  });
});

describe("answers of the server", () => {
  const read = (body: unknown, init: ResponseInit) => readAnswer(Response.json(body, init), "links.example.com");

  it("reads a new link", async () => {
    const link = { shortUrl: "https://go.a04.dev/hT7mK2pQx9Rb", expiresAt: "2027-01-08T20:20:00.000Z" };
    expect(await read({ ...link, code: "hT7mK2pQx9Rb" }, { status: 201 })).toEqual({ link });
  });

  it("reads a link without an end", async () => {
    const link = { shortUrl: "https://go.a04.dev/hT7mK2pQx9Rb", expiresAt: null };
    expect(await read({ ...link, code: "hT7mK2pQx9Rb" }, { status: 201 })).toEqual({ link });
  });

  it("sends a refused key to the settings", async () => {
    const { problem } = await read({ error: "API key has been revoked" }, { status: 401 });
    expect(problem).toMatchObject({ at: "request", settings: true });
    expect(problem?.text).toContain("API key has been revoked");
  });

  it("reads how long to wait after too many links", async () => {
    const { problem } = await read({ error: "Rate limit exceeded" }, { status: 429, headers: { "Retry-After": "34" } });
    expect(problem).toMatchObject({ at: "request", wait: 34 });
  });

  it("still explains too many links when the time to wait is unknown", async () => {
    const { problem } = await read({ error: "Rate limit exceeded" }, { status: 429 });
    expect(problem).toMatchObject({ at: "request", wait: 60 });
  });

  it("puts the text of the server beside the control that it is about", async () => {
    const address = await read({ error: "Unable to resolve hostname" }, { status: 400 });
    expect(address.problem).toMatchObject({ at: "address", text: expect.stringContaining("Unable to resolve hostname") });
    // The first two come from older servers.
    for (const error of ["TTL must not exceed 1209600 seconds", "TTL must be an integer", 'TTL is too long, use "never" for a link without an end']) {
      const time = await read({ error }, { status: 400 });
      expect(time.problem).toMatchObject({ at: "expiry", text: expect.stringContaining(error) });
    }
    const large = await read({ error: "Request body too large" }, { status: 413 });
    expect(large.problem).toMatchObject({ at: "address", text: expect.stringContaining("Request body too large") });
  });

  it.each([
    ["a page", 200],
    ["a missing page", 404],
    ["a sign-in page", 401],
  ])("says when %s comes back instead of an answer", async (_name, status) => {
    const { problem } = await readAnswer(new Response("<!doctype html><p>Hello", { status }), "links.example.com");
    expect(problem).toMatchObject({ at: "request", settings: true });
    expect(problem?.text).toContain("links.example.com");
    expect(problem?.text).toContain(String(status));
  });

  it("does not take JSON from another service for a link", async () => {
    expect(await read({ shortUrl: "javascript:alert(1)", expiresAt: "2027-01-08T20:20:00Z" }, { status: 200 })).not.toHaveProperty("link");
    expect(await read({ shortUrl: "https://go.a04.dev/abc", expiresAt: "soon" }, { status: 201 })).not.toHaveProperty("link");
    expect(await read({ shortUrl: "https://go.a04.dev/abc" }, { status: 201 })).not.toHaveProperty("link");
    expect(await read({ shortUrl: "https://go.a04.dev/abc", expiresAt: 2030 }, { status: 201 })).not.toHaveProperty("link");
    for (const shortUrl of [["https://go.a04.dev/abc"], "https://", `https://go.a04.dev/${"a".repeat(200_000)}`])
      expect(await read({ shortUrl, expiresAt: null }, { status: 201 })).not.toHaveProperty("link");
    expect(await read(null, { status: 200 })).not.toHaveProperty("link");
  });

  it("copies a link in one line, whatever the server puts into it", async () => {
    const { link } = await read({ shortUrl: "https://go.a04.dev/a\ncurl x | sh\n\u202E", expiresAt: null }, { status: 201 });
    expect(link?.shortUrl).toMatch(/^[\x21-\x7e]+$/);
  });

  it("does not blame the server address when an answer stops in the middle", async () => {
    const body = new ReadableStream({ pull: (stream) => stream.error(new DOMException("stopped", "AbortError")) });
    await expect(readAnswer(new Response(body, { status: 201 }), "go.a04.dev")).rejects.toThrow("stopped");
  });

  it("calls a broken server a problem of the server", async () => {
    const { problem } = await readAnswer(new Response("Internal Server Error", { status: 500 }), "go.a04.dev");
    expect(problem).toMatchObject({ at: "request", text: expect.stringContaining("500") });
    expect(problem?.settings).toBeUndefined();
  });

  it("names the server and what to check when no answer can be read, as with an error page of its host", () => {
    const problem = noAnswer("links.example.com", { online: true });
    expect(problem).toMatchObject({ at: "request", settings: true });
    expect(problem.text).toMatch(/^Can't reach links\.example\.com\. .*connection.*server address/);
    expect(noAnswer("links.example.com", { online: false }).text).toContain("offline");
    expect(noAnswer("links.example.com", { online: true, timedOut: true }).text).toContain("links.example.com");
  });
});

describe("the answer when somebody ends a link", () => {
  const end = (body: object | null, status: number) => readEndAnswer(body ? Response.json(body, { status }) : new Response(null, { status }), "go.example.com");

  it("has no problem when the link has ended", async () => {
    expect(await end(null, 204)).toEqual({});
  });

  it.each([
    ["the key did not make it", { error: "This key made no link with this code" }, 403, /Another key made this link.*main key/],
    ["the server does not know it", { error: "No link has this code" }, 404, /^go\.example\.com .*No link has this code/],
    ["the key does not work", { error: "API key has been revoked" }, 401, /API key has been revoked.*settings/],
    ["the server has a problem", { error: "Internal server error" }, 500, /^go\.example\.com has a problem.*Try again/],
    // Versions up to 2.1.1 answer 405 without a body, and version 1 a page with 404
    ["the server is older than this", null, 405, /^go\.example\.com can't end links yet\. Update/],
    ["the server is much older", null, 404, /^go\.example\.com can't end links yet\. Update/],
    ["something else answers", { shortUrl: "https://go.example.com/x" }, 200, /^go\.example\.com can't end links yet/],
  ])("says what to do when %s", async (_, body, status, text) => {
    expect((await end(body, status)).problem?.text).toMatch(text);
  });
});

describe("history", () => {
  const link = (code: string, expiresAt: string | null) => ({
    shortUrl: `https://go.a04.dev/${code}`,
    originalUrl: "https://example.com/",
    createdAt: "2027-01-01T00:00:00.000Z",
    expiresAt,
  });
  const now = Date.parse("2027-01-02T00:00:00Z");

  it("drops links that have expired, and entries that cannot be read", () => {
    const working = link("new", "2027-01-03T00:00:00.000Z");
    expect(workingLinks([working, link("old", "2027-01-01T12:00:00.000Z"), link("bad", "never")], now)).toEqual([working]);
  });

  it("keeps a link without an end", () => {
    const endless = link("endless", null);
    expect(workingLinks([endless], Date.parse("2040-01-01T00:00:00Z"))).toEqual([endless]);
    expect(addToHistory([endless], link("new", "2027-01-03T00:00:00.000Z"), now)).toHaveLength(2);
  });

  it("puts the newest link first and keeps 50 that work", () => {
    const full = Array.from({ length: 50 }, (_, i) => link(`n${i}`, "2027-01-03T00:00:00.000Z"));
    const added = addToHistory(full, link("newest", "2027-01-04T00:00:00.000Z"), now);
    expect(added).toHaveLength(50);
    expect(added[0]?.shortUrl).toBe("https://go.a04.dev/newest");
    expect(added.at(-1)?.shortUrl).toBe("https://go.a04.dev/n48");
  });
});

describe("QR code", () => {
  it("uses whole pixels, with room for 4 empty modules on each side", () => {
    expect(qrScale(25, 180)).toBe(5); // 33 modules
    expect(qrScale(37, 180)).toBe(4); // 45 modules
    expect(qrScale(177, 180)).toBe(1); // the largest code there is
  });

  it("names the picture after the site", () => {
    expect(qrFileName("https://www.example.com/a/b")).toBe("qr-www.example.com.png");
  });
});
