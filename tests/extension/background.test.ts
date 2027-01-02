import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = readFileSync("extension/chrome/background.js", "utf8");
const PAGE = "https://example.com/page";
const LINK = "https://example.com/link?a=b&c=d";

/** Starts the background script in a browser that has only the parts the script uses, and that has saved this already. */
function start(openPopup?: () => Promise<void>, saved: object = {}) {
  const listeners: Record<string, (...args: unknown[]) => unknown> = {};
  const event = (name: string) => ({ addListener: (listener: () => void) => void (listeners[name] = listener) });
  const contextMenus = { removeAll: vi.fn(async () => {}), create: vi.fn(), onClicked: event("click") };
  const windows = { create: vi.fn() };
  const openOptionsPage = vi.fn(async () => {});
  const chrome = {
    action: { openPopup },
    runtime: { onInstalled: event("install"), onMessage: event("message"), openOptionsPage },
    storage: { sync: { get: async () => saved } },
    contextMenus,
    windows,
  };
  runInNewContext(source, { chrome, Date, encodeURIComponent });

  return {
    menus: contextMenus,
    windows,
    openOptionsPage,
    install: (reason = "install") => listeners.install!({ reason }),
    click: (info: object) => listeners.click!({ pageUrl: PAGE, ...info }),
    /** What the popup gets when it asks for an address. */
    ask: () => {
      let answer: unknown;
      listeners.message!("clicked-address", {}, (value: unknown) => void (answer = value));
      return answer;
    },
  };
}

describe("after the install", () => {
  const apiKey = `sk_${"a".repeat(64)}`;

  it("opens the setup, because nothing works without a server", async () => {
    const browser = start();
    await browser.install();
    expect(browser.openOptionsPage).toHaveBeenCalledOnce();
  });

  it.each([
    ["the extension or the browser was updated", "update", {}],
    ["sync has brought a server and its key", "install", { account: { server: "https://links.example.com", apiKey } }],
    ["sync has brought the key of version 1", "install", { apiKey }],
  ])("opens nothing when %s", async (_, reason, saved) => {
    const browser = start(undefined, saved);
    await browser.install(reason);
    expect(browser.openOptionsPage).not.toHaveBeenCalled();
    expect(browser.menus.create).toHaveBeenCalledTimes(2);
  });
});

describe("right-click menu", () => {
  beforeEach(() => void vi.useFakeTimers());

  it("offers one item for pages and one for links, on the web only", async () => {
    const browser = start(async () => {});
    await browser.install();
    const web = ["https://*/*", "http://*/*"];
    expect(browser.menus.removeAll).toHaveBeenCalledBefore(browser.menus.create);
    expect(browser.menus.create.mock.calls.map(([item]) => item)).toEqual([
      { id: "page", title: "Shorten this page", contexts: ["page"], documentUrlPatterns: web },
      { id: "link", title: "Shorten this link", contexts: ["link"], targetUrlPatterns: web },
    ]);
  });

  it("gives the popup the address of the page", async () => {
    const browser = start(async () => {});
    await browser.click({ menuItemId: "page" });
    vi.advanceTimersByTime(9_000); // a slow computer
    expect(browser.ask()).toBe(PAGE);
  });

  it("gives the popup the address of the link, not of the tab", async () => {
    const browser = start(async () => {});
    await browser.click({ menuItemId: "link", linkUrl: LINK });
    expect(browser.ask()).toBe(LINK);
    expect(browser.windows.create).not.toHaveBeenCalled();
  });

  it("opens the popup inside the click, as Firefox demands", () => {
    const openPopup = vi.fn(async () => {});
    void start(openPopup).click({ menuItemId: "page" });
    expect(openPopup).toHaveBeenCalled();
  });

  it("hands an address over only once", async () => {
    const browser = start(async () => {});
    expect(browser.ask()).toBeNull();
    await browser.click({ menuItemId: "page" });
    browser.ask();
    expect(browser.ask()).toBeNull();
  });

  it("forgets an address that no popup asked for", async () => {
    const browser = start(async () => {});
    await browser.click({ menuItemId: "page" });
    vi.advanceTimersByTime(10_000);
    expect(browser.ask()).toBeNull();
  });

  it.each([
    ["the browser refuses", async () => Promise.reject(new Error("no toolbar"))],
    ["the browser is too old", undefined],
  ])("opens a small window when %s", async (_why, openPopup) => {
    const browser = start(openPopup);
    await browser.click({ menuItemId: "link", linkUrl: LINK });
    const { url, type } = browser.windows.create.mock.calls[0]![0];
    expect(type).toBe("popup");
    expect(new URL(url, "https://extension.test").searchParams.get("address")).toBe(LINK);
    expect(browser.ask()).toBeNull();
  });
});
