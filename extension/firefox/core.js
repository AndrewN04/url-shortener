// Rules and texts that the popup, the settings page and the tests share.
// Nothing here touches the page, the network or the browser.

/** Used until someone saves another server. */
export const DEFAULT_SERVER = "https://go.a04.dev";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const YEAR = 365 * DAY;

/** The expiry choices. "No end" and "Custom" always come after them. */
export const PRESETS = [
  { label: "1 hour", seconds: HOUR },
  { label: "1 day", seconds: DAY },
  { label: "7 days", seconds: 7 * DAY, isDefault: true },
  { label: "30 days", seconds: 30 * DAY },
];

/** What the server gets for a link without an end. In its answer, `expiresAt` is null then. */
export const NEVER = "never";

/** The units of a custom time, in seconds. */
export const UNITS = { minutes: MINUTE, hours: HOUR, days: DAY, years: YEAR };
const LAST_END = Date.UTC(10_000, 0, 1); // dates on servers have four digits for the year

/** The time ruler: one part before each choice. A tick is ten minutes, an hour or a day. */
export const RULER = PRESETS.map(({ label, seconds, isDefault = false }, i) => {
  const from = PRESETS[i - 1]?.seconds ?? 0;
  const unit = seconds <= HOUR ? 10 * MINUTE : seconds <= DAY ? HOUR : DAY;
  const ticks = (seconds - from) / unit;
  const step = Math.round(272 / PRESETS.length / ticks); // whole pixels keep the ticks sharp
  return { label, seconds, isDefault, from, ticks, step, width: ticks * step };
});

/** How far the tape of the time ruler is pulled out for a time in seconds, or for NEVER: a length in CSS. */
export function pulledOut(ttl) {
  if (ttl === NEVER) return "100%";
  const length = RULER.reduce((sum, { from, seconds, width }) => {
    return sum + width * Math.min(1, Math.max(0, (ttl - from) / (seconds - from)));
  }, 0);
  return `${length}px`;
}

/** Reads a custom time that starts now. Gives the `ttl` in seconds, or the `problem` in words. */
export function checkCustomTime(amount, unit, now) {
  const number = amount.trim() === "" || amount.includes(".") ? NaN : Number(amount);
  if (!Number.isInteger(number)) return { problem: "Enter a whole number." };

  const ttl = number * UNITS[unit];
  if (ttl < MINUTE) return { problem: "The shortest time is 1 minute." };
  if (now + ttl * 1000 >= LAST_END) return { problem: 'That is too long. Choose "No end" instead.' };
  return { ttl };
}

/**
 * "Friday, January 8 at 3:20 PM", or "Fri, Jan 8, 3:20 PM", as the browser's language writes it.
 * A date in another year than now also gets its year.
 * @param {Date} date
 * @param {Date} now
 * @param {"long" | "short"} [length]
 * @param {string} [locale]
 * @param {string} [timeZone]
 */
export function dateText(date, now, length = "long", locale, timeZone) {
  const yearOf = (day) => day.toLocaleDateString("en-US", { year: "numeric", timeZone });
  const hasYear = yearOf(date) !== yearOf(now);
  return new Intl.DateTimeFormat(locale, {
    weekday: hasYear ? "short" : length, // makes room for the year
    year: hasYear ? "numeric" : undefined,
    month: length,
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

/** How long a link still works, in its two largest units: "4 years 364 days left" or "12 minutes left". */
export function timeLeft({ expiresAt }, now) {
  if (expiresAt === null) return "No end";
  const ms = Date.parse(expiresAt) - now;
  if (ms <= 0) return "Ended";
  if (ms < 60_000) return "Less than a minute left";
  const left = Math.round(ms / 60_000) * MINUTE;
  const parts = [
    [Math.floor(left / YEAR), "year"],
    [Math.floor(left / DAY) % 365, "day"],
    [Math.floor(left / HOUR) % 24, "hour"],
    [(left / MINUTE) % 60, "minute"],
  ];
  const first = parts.findIndex(([count]) => count > 0);
  const words = parts
    .slice(first, first + 2)
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${count.toLocaleString("en-US")} ${unit}${count === 1 ? "" : "s"}`);
  return `${words.join(" ")} left`;
}

/** How much of its life a link still has, from 0 to 1. */
export function shareLeft({ createdAt, expiresAt }, now) {
  if (expiresAt === null) return 1;
  const end = Date.parse(expiresAt);
  return Math.min(1, Math.max(0, (end - now) / (end - Date.parse(createdAt))));
}

export const isWebAddress = (text) => /^https?:\/\//i.test(text);

/** What someone typed, as a URL. Without a scheme it means https. */
function parseTyped(text) {
  const typed = text.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`);
    // Chrome takes spaces in the name of a site, and writes them as %20. No site has such a name.
    return url.hostname.includes("%") ? null : url;
  } catch {
    return null;
  }
}

/** Reads the address to shorten. Gives the complete `url`, or the `problem` in words. */
export function checkAddress(text) {
  if (!text.trim()) return { problem: "Enter the address that you want to shorten." };
  const url = parseTyped(text);
  if (!url) return { problem: "This is not a complete address. Enter one like https://example.com/page." };
  if (!isWebAddress(url.href)) return { problem: "Only addresses that start with https:// or http:// can be shortened." };
  if (url.href.length > 8000) return { problem: "This address is too long. A short link holds at most 8,000 characters." };
  return { url: url.href };
}

/** The address of a page without a user name and a password: the address bar hides them, and everybody can open a short link. */
export const withoutLogin = (address) => address.replace(/^(https?:\/\/)[^/?#]*@/i, "$1");

/** A short link without "https://". */
export const linkText = (shortUrl) => shortUrl.replace(/^https?:\/\//i, "");

/** Reads the address of a server and keeps its origin. Gives `server`, or the `problem` in words. */
export function checkServer(text) {
  const url = parseTyped(text);
  const isLocal = url?.protocol === "http:" && url.hostname === "localhost" && url.port !== "";
  if (url?.protocol === "https:" || isLocal) return { server: url.origin };
  return { problem: "Enter an address that starts with https://, or http://localhost with a port." };
}

export const hostOf = (server) => new URL(server).host;

/**
 * The saved settings. Version 1 saved only a key, which belongs to the default server.
 * @param {{ account?: { server: string, apiKey: string }, apiKey?: string }} stored
 */
export function readSettings({ account, apiKey }) {
  return account ?? { server: DEFAULT_SERVER, apiKey: apiKey || "" };
}

/**
 * What "Save" may store: `settings`, or the `field` with a `problem`.
 * A key belongs to one server, so the saved key never goes to another one.
 */
export function checkSettings(typed, saved) {
  const { server, problem } = checkServer(typed.server);
  if (problem) return { field: "server", problem };

  const apiKey = typed.apiKey.trim();
  if (server !== saved.server && apiKey && apiKey === saved.apiKey) {
    const text = `This key belongs to ${hostOf(saved.server)}. Enter the key of ${hostOf(server)}, or clear the old key first.`;
    return { field: "apiKey", problem: text };
  }
  if (!apiKey) return { field: "apiKey", problem: `Enter the API key of ${hostOf(server)}.` };
  if (!/^sk_[0-9a-f]{64}$/.test(apiKey)) {
    return { field: "apiKey", problem: "This is not a complete API key. A key is sk_ and then 64 characters from 0 to 9 and a to f." };
  }
  return { settings: { server, apiKey } };
}

/**
 * Reads the answer to a request for a link. Gives the `link`, or a `problem`:
 * `at` is the control that it belongs to ("address", "expiry" or "request"), `text` is the message,
 * `settings` is true when the settings can solve it, and `wait` is the number of seconds to wait.
 */
export async function readAnswer(response, host) {
  const { status } = response;
  const data = await response.json().catch((error) => {
    if (error.name !== "SyntaxError") throw error; // the answer stopped in the middle
    return null;
  });
  const error = typeof data?.error === "string" ? data.error : "";

  const { shortUrl: sent, expiresAt } = data ?? {};
  const shortUrl = typeof sent === "string" && sent.length <= 2048 ? parseTyped(sent)?.href : "";
  const hasEnd = typeof expiresAt === "string" && !Number.isNaN(Date.parse(expiresAt));
  if (response.ok && isWebAddress(shortUrl) && (hasEnd || expiresAt === null)) {
    return { link: { shortUrl, expiresAt } };
  }
  if (status === 429) {
    const wait = Number(response.headers.get("Retry-After")) || 60;
    return { problem: { at: "request", text: "You made too many links in one minute.", wait } };
  }
  if (status === 401 && error) {
    return { problem: { at: "request", text: `${host} refused your API key: ${error}. Save a working key in the settings.`, settings: true } };
  }
  if ((status === 400 || status === 413) && error) {
    const isTime = /\bttl\b/i.test(error);
    return { problem: { at: isTime ? "expiry" : "address", text: `${host} refused this ${isTime ? "time" : "address"}: ${error}.` } };
  }
  if (status >= 500) {
    return { problem: { at: "request", text: `${host} has a problem at the moment (status ${status}). Try again in a minute.` } };
  }
  const text = `${host} does not answer like a link shortener (status ${status}): check the server address in the settings.`;
  return { problem: { at: "request", text, settings: true } };
}

/** The problem when no answer came, or one that the browser keeps back, such as an error page of the host. */
export function noAnswer(host, { online, timedOut = false }) {
  if (!online) return { at: "request", text: "You are offline. Connect to the internet, then try again." };
  if (timedOut) return { at: "request", text: `${host} did not answer in time. Try again.` };
  const text = `${host} gave no usable answer: check your connection and the server address in the settings, or try again in a minute.`;
  return { at: "request", text, settings: true };
}

const HISTORY_LIMIT = 50;

/** The links that have not expired. */
export const workingLinks = (history, now) =>
  history.filter(({ expiresAt }) => expiresAt === null || Date.parse(expiresAt) > now);

/** The history with a new link at the top. */
export const addToHistory = (history, link, now) => [link, ...workingLinks(history, now)].slice(0, HISTORY_LIMIT);

/** The empty border that a QR code needs on each side, in modules. */
export const QUIET_ZONE = 4;

/** Whole pixels for one module, so that the code and its border fit into `room` pixels. */
export const qrScale = (modules, room) => Math.max(1, Math.floor(room / (modules + 2 * QUIET_ZONE)));

export const qrFileName = (url) => `qr-${new URL(url).hostname}.png`;
