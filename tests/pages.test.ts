/**
 * Tests for the HTML pages
 */

import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  unknownAddress: () => linkProblemPage("missing"),
  missing: () => linkProblemPage("missing", { code: "hT7mK2p" }),
  expired: () => linkProblemPage("expired", { ended: new Date() }),
  unavailable: () => linkProblemPage("unavailable"),
};

describe.each(["go.a04.dev", "links.example.com", undefined])("every page on %s", (host) => {
  beforeEach(() => void vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", host));
  afterEach(() => void vi.unstubAllEnvs());

  it.each(Object.entries(pages))("%s should need nothing that the security policy blocks", async (_, get) => {
    const html = await get().text();
    expect(html).not.toMatch(/<style|\sstyle=|\son\w+=|javascript:|<script(?![^>]*\ssrc="\/)/i);
    expect(html).not.toMatch(/\ssrc="(?!\/)|<link[^>]*href="(?!\/)/i);
  });

  it.each(Object.entries(pages))("%s should name only files that exist", async (_, get) => {
    const names = /\s(?:src|href|content)="(?:https:\/\/go\.a04\.dev)?(\/[^"#?]*\.\w+)"|url\((\/[^)]+)\)/g;
    const text = (await get().text()) + readFileSync("public/site.css", "utf8");
    const missing = [...text.matchAll(names)].map(([, html, css]) => html ?? css).filter((file) => !existsSync(`public${file}`));
    expect(missing).toEqual([]);
  });

  it.each(Object.entries(pages))("%s should name the author only on the author's own site", async (_, get) => {
    const html = (await get().text()).replaceAll(REPO_URL, "");
    if (host === "go.a04.dev") expect(html).toContain("Andrew Nguyen");
    else expect(html).not.toMatch(/andrew|a04|linkedin/i);
    if (host) expect(html).toContain(`>${host}</a>`);
  });
});

describe("the home page of go.a04.dev", () => {
  beforeEach(() => void vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "go.a04.dev"));
  afterEach(() => void vi.unstubAllEnvs());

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
    ["h", "1 character after the slash. A link from here has 12, so the end is missing."],
    ["hT7mK2p", "7 characters after the slash. A link from here has 12, so the end is missing."],
    ["hT7mK2pQx9Rb", "12 characters after the slash. The length is right, but one of them is wrong."],
    ["hT7mK2pQx9Rb123", "15 characters after the slash. A link from here has 12, so there is something extra at the end."],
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
