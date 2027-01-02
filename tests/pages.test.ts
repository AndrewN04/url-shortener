/**
 * Tests for the HTML pages
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contactPage } from "@/app/contact";
import { homePage } from "@/app/home";
import { privacyPage } from "@/app/privacy";
import { REPO_URL } from "@/lib/html";
import { linkProblemPage } from "@/lib/link-page";

/** The text of a page as a reader sees it. */
const textOf = async (page: Response) =>
  (await page.text()).replace(/^[\s\S]*<main>|<\/main>[\s\S]*$/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

const pages = {
  home: homePage,
  privacy: privacyPage,
  contact: contactPage,
  unknownAddress: () => linkProblemPage("missing"),
  missing: () => linkProblemPage("missing", { code: "hT7mK2p" }),
  expired: () => linkProblemPage("expired", { ended: new Date() }),
  unavailable: () => linkProblemPage("unavailable"),
};

/** A copy on this domain, with a key for the contact form or without one. */
const runOn = (host: string | undefined, formKey?: string) => {
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", host);
  vi.stubEnv("WEB3FORMS_ACCESS_KEY", formKey);
};
afterEach(() => void vi.unstubAllEnvs());

describe.each(["go.a04.dev", "links.example.com", undefined])("every page on %s", (host) => {
  beforeEach(() => runOn(host, "key-of-the-form"));

  it.each(Object.entries(pages))("%s should need nothing that the security policy blocks", async (_, get) => {
    const html = await get().text();
    expect(html).not.toMatch(/<style|\sstyle=|\son\w+=|javascript:|<script(?![^>]*\ssrc="\/)/i);
    expect(html).not.toMatch(/\ssrc="(?!\/)|<link[^>]*href="(?!\/)/i);
  });

  it.each(Object.entries(pages))("%s should name only files that exist", async (_, get) => {
    const names = /\s(?:src|srcset|href|content)="(?:https:\/\/go\.a04\.dev)?(\/[^"#?]*\.\w+)"/g;
    const files = [...(await get().text()).matchAll(names)].map(([, file]) => file);
    expect(files).toContain("/site.css");
    expect(files.filter((file) => !existsSync(`public${file}`))).toEqual([]);
  });

  it.each(Object.entries(pages))("%s should name the author only on the author's own site", async (_, get) => {
    const html = (await get().text()).replaceAll(REPO_URL, "");
    if (host === "go.a04.dev") expect(html).toContain('<a class="maker" href="https://a04.dev">a04.dev</a>');
    else expect(html).not.toMatch(/andrew|a04|linkedin/i);
    if (host) expect(html).toContain(`</span>${host}</a>`);
  });

  it("should say in the privacy policy of go.a04.dev who is responsible, and on no other site", async () => {
    expect((await privacyPage().text()).includes("I am Andrew Nguyen")).toBe(host === "go.a04.dev");
  });

  it.each(Object.entries(pages))("%s should have every link in its header, and mark the page that is open", async (name, get) => {
    const [header] = /<header[\s\S]*<\/header>/.exec(await get().text())!;
    const links = [...header.matchAll(/<li><a href="[^"]+"( aria-current="page")?>([^<]+)</g)];
    const names = host === "go.a04.dev" ? ["GitHub", "Extension", "Privacy", "Contact"] : ["GitHub", "Privacy"];
    expect(links.map(([, , text]) => text)).toEqual(names);
    expect(links.filter(([, current]) => current).map(([, , text]) => text)).toEqual(names.filter((text) => text.toLowerCase() === name));
  });

  it.each(Object.entries(pages))("%s should have the logo on the red button, as a link to the home page, and no switch", async (_, get) => {
    const html = await get().text();
    expect(html).toMatch(/<a class="brand[^"]*" href="\/"><span class="release"><img src="\/icon.svg" alt=""/);
    expect(html).not.toContain('role="switch"');
  });

  it.each(Object.entries(pages))("%s should load the 3D scripts only when it shows something in 3D", async (name, get) => {
    const scripts = [...(await get().text()).matchAll(/<script[^>]* src="([^"]+)"/g)].map(([, file]) => file);
    const shown = name === "home" && host === "go.a04.dev" ? ["/js/stage.js", "/js/times.js", "/js/own.js"] : [];
    expect(scripts).toEqual(["/site.js", "/js/header.js", ...shown]);
  });
});

it("the style sheet and the scripts should name only files that exist", () => {
  const files = readdirSync("public/js").map((name) => `public/js/${name}`);
  const names = /url\((\/[^)]+)\)|(?:from |import\()"([^"]+)"/g;
  const named = ["public/site.css", "public/site.js", ...files].flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(names)].map(([, picture, script]) => (script ? `public/js/${script}` : `public${picture}`))
  );
  expect(named).toEqual(expect.arrayContaining(["public/own/grain.webp", "public/js/./3d.js"]));
  expect(named.filter((file) => !existsSync(file))).toEqual([]);
});

describe("the demo", () => {
  /** Runs the script of the home page. The demo is not on the screen yet. */
  function open({ refuses = false } = {}) {
    const element = <T extends object>(properties: T) => Object.assign(new EventTarget(), properties);
    const classes = new Set<string>();
    const demo = { classList: { add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name), contains: (name: string) => classes.has(name) } };
    const video = element({
      parentElement: demo,
      paused: true,
      currentTime: 0,
      pause: () => void (video.paused = true),
      play: async () => {
        if (refuses) throw new DOMException("", "NotAllowedError");
        video.paused = false;
      },
    });
    const [play, seconds, group] = [element({ hidden: true, textContent: "" }), element({ hidden: true, value: 0 }), { hidden: true }];
    const parts = ["0", "22"].map((value) => element({ value, parentElement: group, current: false, setAttribute(_: string, on: boolean) { this.current = on; } }));
    let see: (entries: object[]) => void;
    runInNewContext(readFileSync("public/site.js", "utf8"), {
      IntersectionObserver: class {
        constructor(seen: typeof see) { see = seen; }
        observe() {}
      },
      matchMedia: () => element({}),
      document: {
        querySelector: (name: string) => ({ ".demo video": video, ".play": play, ".seconds": seconds })[name] ?? null,
        querySelectorAll: () => parts,
      },
    });
    return {
      controls: { "the button": play, "the film": video, "the first part": parts[0]!, "the second part": parts[1]!, "the slider": seconds },
      hidden: () => [play, seconds, group].map(({ hidden }) => hidden),
      scroll: (isIntersecting: boolean) => see([{ isIntersecting }]),
      allow: () => (refuses = false),
      /** The film goes on to this second by itself. */
      run: (second: number) => {
        video.currentTime = second;
        video.dispatchEvent(new Event("timeupdate"));
      },
      now: () => ({ film: video.paused ? "waits" : "plays", button: play.textContent, at: video.currentTime }),
      current: () => parts.map(({ current }) => current),
      isWaiting: () => classes.has("waiting"),
      second: () => seconds.value,
    };
  }
  const click = (control: EventTarget) => control.dispatchEvent(new Event("click"));
  const PLAYS = { film: "plays", button: "Pause", at: 0 };
  const WAITS = { film: "waits", button: "Play", at: 0 };

  it("should play while it is on the screen", () => {
    const { scroll, now, hidden } = open();
    expect([now().film, ...hidden()]).toEqual(["waits", false, false, false]);
    scroll(true);
    expect(now()).toEqual(PLAYS);
    scroll(false);
    expect(now().film).toBe("waits");
    scroll(true);
    expect(now()).toEqual(PLAYS);
  });

  it.each(["the button", "the film"] as const)("should wait after a click on %s, until the next click", (name) => {
    const { controls, scroll, now } = open();
    scroll(true);
    click(controls[name]);
    expect(now()).toEqual(WAITS);
    scroll(false);
    scroll(true);
    expect(now()).toEqual(WAITS);
    click(controls[name]);
    expect(now()).toEqual(PLAYS);
  });

  it("should ask for a click in a browser that starts no film by itself", async () => {
    const { controls, scroll, now, isWaiting, allow } = open({ refuses: true });
    scroll(true);
    await vi.waitFor(() => expect(now()).toEqual({ ...WAITS, button: "Play the demo" }));
    expect(isWaiting()).toBe(true);
    allow();
    click(controls["the button"]);
    expect(now()).toEqual(PLAYS);
    expect(isWaiting()).toBe(false);
  });

  it("should play a part from its start, also when somebody has paused the film", () => {
    const { controls, scroll, now } = open();
    scroll(true);
    click(controls["the button"]);
    click(controls["the second part"]);
    expect(now()).toEqual({ ...PLAYS, at: "22" });
    click(controls["the first part"]);
    expect(now()).toEqual({ ...PLAYS, at: "0" });
  });

  it("should say which part plays, and move the slider with the film", () => {
    const { run, current, second } = open();
    for (const [at, ...parts] of [[0, true, false], [21.9, true, false], [22, false, true], [39.9, false, true]] as const) {
      run(at);
      expect([second(), ...current()]).toEqual([at, ...parts]);
    }
  });

  it("should go to another second without starting a film that waits", () => {
    const { controls, scroll, now } = open();
    scroll(true);
    click(controls["the button"]);
    controls["the slider"].value = 30;
    controls["the slider"].dispatchEvent(new Event("input"));
    expect(now()).toEqual({ ...WAITS, at: 30 });
  });
});

describe("the home page of go.a04.dev", () => {
  beforeEach(() => runOn("go.a04.dev"));

  it("should let Vercel copy this repository, make a database and ask for the key", async () => {
    const [, link] = /href="(https:\/\/vercel\.com\/new\/clone[^"]*)"/.exec(await homePage().text())!;
    const { searchParams } = new URL(link!.replaceAll("&amp;", "&"));
    expect(Object.fromEntries(searchParams)).toMatchObject({
      "repository-url": REPO_URL,
      env: "API_KEY",
      envLink: "https://go.a04.dev/#own",
    });
    expect(JSON.parse(searchParams.get("stores")!)).toMatchObject([{ integrationSlug: "neon", productSlug: "neon" }]);
  });
});

describe("the contact form", () => {
  const LINKEDIN = 'href="https://www.linkedin.com/';

  it("should be on go.a04.dev, and every page should lead there", async () => {
    runOn("go.a04.dev", "key-of-the-form");
    const page = contactPage();
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('action="https://api.web3forms.com/submit" method="post"');
    expect(html).toContain('name="access_key" value="key-of-the-form"');

    for (const get of Object.values(pages)) expect((await get().text()).match(/href="\/contact"/g)!.length).toBeGreaterThan(1);
    expect(await homePage().text()).not.toContain(LINKEDIN);
    for (const get of [contactPage, privacyPage]) expect(await textOf(get())).toMatch(/keeps a copy for about 3(&nbsp;| )months\./);
  });

  // The texts get shorter from time to time. These parts have to stay, for the law, the store and the plan of the host.
  it("should not take away what the policy and the home page have to say", async () => {
    runOn("go.a04.dev", "key-of-the-form");
    const policy = await textOf(privacyPage());
    const receivers = ["Vercel runs this site", "Neon, a part of Databricks", "Web3Forms, a company in India", "CleanTalk and Akismet", "The company that runs my mailbox"];
    for (const part of ["the IP address with its city and country", ...receivers, "Limited Use"]) expect(policy).toContain(part);
    expect(await textOf(homePage())).toContain("free for personal use");
    for (const get of Object.values(pages)) expect(await get().text()).toContain('<meta name="robots" content="noindex'); // the site is private
  });

  it("should have the parts that its script and Web3Forms need", async () => {
    runOn("go.a04.dev", "key-of-the-form");
    const html = await contactPage().text();
    const field = (name: string) => new RegExp(`<(?:input|textarea)[^>]* name="${name}"[^>]*>`).exec(html)?.[0];
    expect(html).toMatch(/<form class="[^"]*\bletter\b/);
    expect(field("message")).toMatch(/^<textarea.* maxlength="5000".* required/);
    expect(field("email")).toMatch(/ type="email"(?!.* required)/);
    expect(field("botcheck")).toMatch(/ type="checkbox".* hidden/);
    expect(field("subject")).toContain("go.a04.dev");
    expect(html).toContain('<p class="count" id="count" hidden></p>');
    expect(html).toContain('<output class="count"></output>');
  });

  it.each([
    ["go.a04.dev without a key", "go.a04.dev", undefined],
    ["go.a04.dev with an empty key", "go.a04.dev", " "],
    ["somebody else's copy", "links.example.com", "key-of-the-form"],
    ["a copy that does not know its domain", undefined, "key-of-the-form"],
  ])("should not exist on %s, and no page should speak of it", async (_, host, key) => {
    runOn(host, key);
    expect(contactPage().status).toBe(404);
    for (const get of Object.values(pages)) expect(await get().text()).not.toMatch(/"\/contact"|contact form|web3forms|key-of/i);
    if (host === "go.a04.dev") for (const get of [homePage, privacyPage]) expect(await get().text()).toContain(LINKEDIN);
  });

  const json = (body: unknown, status = 200) => async () => Response.json(body, { status });
  const REFUSED = "That didn't work. Try again, or write to me on LinkedIn.";
  const NO_ANSWER = "No answer came back, so your message may not have arrived. Try again, or write to me on LinkedIn.";

  /** Runs the script of the page, writes "Hello", clicks on Send and gives what the visitor sees then. */
  async function write(fetch: () => Promise<Response>, { email = "", clicks = 1, AbortSignal = { timeout: (time: number): object => ({ time }) } as object } = {}) {
    const place = () => ({
      hidden: true,
      textContent: "",
      replaceChildren(...parts: (string | { textContent: string })[]) {
        this.textContent = parts.map((part) => (typeof part === "string" ? part : part.textContent)).join("");
      },
    });
    const [answer, count] = [place(), place()];
    let type: () => void;
    const elements = {
      message: { value: "", maxLength: 5000, readOnly: false, addEventListener: (_: string, listener: typeof type) => (type = listener) },
      email: { value: email, readOnly: false },
    };
    let submit: (event: object) => void;
    const form = {
      action: "https://api.web3forms.com/submit",
      elements,
      querySelector: (name: string) => (name === "output" ? answer : count),
      addEventListener: (_: string, listener: typeof submit) => (submit = listener),
      reset: () => (elements.message.value = elements.email.value = answer.textContent = ""), // an <output> too
    };
    const preventDefault = vi.fn();
    const request = vi.fn<(url: string, options: { body: Map<string, string> }) => Promise<Response>>(fetch);
    runInNewContext(readFileSync("public/site.js", "utf8"), {
      fetch: request,
      console: { error() {} },
      AbortSignal,
      FormData: class extends Map<string, string> {
        constructor() {
          super(Object.entries(elements).map(([name, { value }]) => [name, value]));
        }
      },
      matchMedia: () => ({ matches: false }),
      document: { createElement: place, querySelector: (name: string) => (name === ".letter" ? form : null) },
    });
    const counts = [count.textContent];
    elements.message.value = "Hello";
    type!();
    counts.push(count.textContent);
    for (let i = 0; i < clicks; i++) submit!({ preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(clicks); // otherwise the browser sends it too
    await vi.waitFor(() => expect([elements.message.readOnly, elements.email.readOnly]).toEqual([false, false]));
    counts.push(count.textContent);
    return { counts: count.hidden ? [] : counts, answer: answer.textContent, left: elements.message.value, requests: request.mock.calls };
  }

  it("should say how long the message is, send it and empty the fields", async () => {
    const { counts, requests, ...after } = await write(json({ success: true }), { email: "friend@example.com" });
    expect(counts).toEqual(["0 of 5,000 characters", "5 of 5,000 characters", "0 of 5,000 characters"]);
    expect(after).toEqual({ answer: "5 characters sent. My answer goes to friend@example.com.", left: "" });
    expect(requests).toMatchObject([
      ["https://api.web3forms.com/submit", { method: "POST", headers: { Accept: "application/json" }, signal: { time: 15_000 } }],
    ]);
    expect(Object.fromEntries(requests[0]![1].body)).toEqual({ message: "Hello", email: "friend@example.com" });
  });

  it("should leave out an empty email address", async () => {
    const { answer, requests } = await write(json({ success: true }));
    expect(answer).toBe("5 characters sent. Thank you.");
    expect(Object.fromEntries(requests[0]![1].body)).toEqual({ message: "Hello" });
  });

  it("should send a message once when somebody clicks twice", async () => {
    expect((await write(json({ success: true }), { clicks: 2 })).requests).toHaveLength(1);
  });

  it("should also send it from a browser that cannot stop waiting, such as Safari 15", async () => {
    expect(await write(json({ success: true }), { AbortSignal: {} })).toMatchObject({ answer: "5 characters sent. Thank you.", left: "" });
  });

  it.each([
    ["it is refused", json({ success: false, message: "Invalid access key" }, 400), REFUSED],
    ["there were too many", json({ success: false }, 429), REFUSED],
    ["the answer says no with a 200", json({ success: false }), REFUSED],
    ["an error page comes back", async () => new Response("<h1>Bad gateway</h1>", { status: 502 }), REFUSED],
    ["the connection breaks", () => Promise.reject(new TypeError("Failed to fetch")), NO_ANSWER],
    ["no answer comes in time", () => Promise.reject(new DOMException("", "TimeoutError")), NO_ANSWER],
  ])("should keep the message when %s", async (_, fetch, words) => {
    expect(await write(fetch)).toMatchObject({ answer: words, left: "Hello" });
  });
});

describe("the page for a link that leads nowhere", () => {
  it("should say when the link ended, in words that stay true while the page is kept", async () => {
    const page = linkProblemPage("expired", { ended: new Date("2026-12-31T21:05:59.999Z") });
    expect(page.status).toBe(410);
    expect(await page.text()).toContain(
      'It stopped working on <time datetime="2026-12-31T21:05:59.999Z">December 31, 2026 at 9:05 PM UTC</time>.'
    );
  });

  it.each([
    [-5, "1 minute too late."],
    [59, "59 minutes too late."],
    [60, "1 hour too late."],
    [1439, "23 hours too late."],
    [1440, "1 day too late."],
    [1234 * 1440, "1,234 days too late."],
  ])("should tell a visitor who comes %d minutes after the end: %s", (minutes, words) => {
    let line = "";
    const time = {
      dateTime: new Date(Date.now() - minutes * 60_000).toISOString(),
      closest: () => ({ after: (added: { text: string }) => (line = added.text) }),
    };
    const createElement = () => ({
      append(number: { textContent: string }, rest: string) {
        Object.assign(this, { text: number.textContent + rest });
      },
    });
    runInNewContext(readFileSync("public/site.js", "utf8"), {
      Date,
      matchMedia: () => ({ matches: false }),
      document: { createElement, querySelector: (name: string) => (name === "time" ? time : null) },
    });
    expect(line).toBe(words);
  });

  it.each([
    ["h", "1 of 12 characters. The end is missing."],
    ["hT7mK2p", "7 of 12 characters. The end is missing."],
    ["hT7mK2pQx9Rb", "12 characters, but one of them is wrong. Capital letters count."],
    ["hT7mK2pQx9Rb123", "15 characters after the slash. That is 3 too many."],
  ])("should measure %s", async (code, words) => {
    const page = linkProblemPage("missing", { code });
    expect(page.status).toBe(404);
    expect(await textOf(page)).toContain(words);
  });

  it.each(["<b>hi</b>", "a%20b", "&lt;", "CallThisNumberNow18005550123"])(
    "should never print %s, which cannot be a part of a link",
    async (code) => {
      expect(await linkProblemPage("missing", { code }).text()).not.toContain(code);
    }
  );

  it("should ask for patience when the database does not answer", () => {
    const page = linkProblemPage("unavailable");
    expect(page.status).toBe(503);
    expect(page.headers.get("retry-after")).toBe("60");
  });

  it("should let Vercel's network keep an answer that stays true, but not a failure", () => {
    const kept = (page: Response) => page.headers.get("vercel-cdn-cache-control");
    expect(kept(linkProblemPage("missing", { code: "abc" }))).toBe("max-age=86400");
    expect(kept(linkProblemPage("expired", { ended: new Date() }))).toBe("max-age=86400");
    expect(kept(linkProblemPage("unavailable"))).toBeNull();
  });
});
