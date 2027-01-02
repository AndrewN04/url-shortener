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

/** The time ruler: one part of the same width before each choice. styles.css draws eight marks in it, 9px apart. */
export const RULER = PRESETS.map(({ label, seconds, isDefault = false }, i) => {
  return { label, seconds, isDefault, from: PRESETS[i - 1]?.seconds ?? 0, width: 72 };
});

/** The choice whose mark is nearest to a place on the ruler. "No end" is at its right edge. */
export function nearestChoice(x, fullWidth) {
  let end = 0;
  const marks = [...RULER.map(({ seconds, width }) => ({ value: seconds, at: (end += width) })), { value: NEVER, at: fullWidth }];
  return marks.reduce((best, mark) => (Math.abs(mark.at - x) < Math.abs(best.at - x) ? mark : best)).value;
}

/** The click at the end of a drag must not choose the label under the pointer. An arrow key sends a click too, with detail 0. */
export const isEndOfDrag = (isDragged, { detail }) => isDragged && detail > 0;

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

/** When a new link ends, by the clock of this computer: one that is ahead would call the new link ended. */
export const endOf = (expiresAt, ttl, askedAt) => (expiresAt && ttl !== NEVER ? new Date(askedAt + ttl * 1000).toISOString() : expiresAt);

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
  if (!text.trim()) return { problem: "Enter the address you want to shorten." };
  const url = parseTyped(text);
  if (!url) return { problem: "This address isn't complete. Enter one like https://example.com/page." };
  if (!isWebAddress(url.href)) return { problem: "The address has to start with https:// or http://." };
  if (url.href.length > 8000) return { problem: "This address is too long. The limit is 8,000 characters." };
  return { url: url.href };
}

/** The address of a page without a user name and a password: the address bar hides them, and everybody can open a short link. */
export const withoutLogin = (address) => address.replace(/^(https?:\/\/)[^/?#]*@/i, "$1");

/** A short link without "https://". */
export const linkText = (shortUrl) => shortUrl.replace(/^https?:\/\//i, "");

/** Reads the address of a server and keeps its origin. Gives `server`, or the `problem` in words. */
export function checkServer(text) {
  if (!text.trim()) return { problem: "Enter the address of your server, for example https://go.example.com." };
  const url = parseTyped(text);
  if (url?.hostname === "vercel.com") return { problem: "This is Vercel, not your server. In your project there, copy the address beside Domains." };
  const isLocal = url?.protocol === "http:" && url.hostname === "localhost" && url.port !== "";
  if (url?.protocol === "https:" || isLocal) return { server: url.origin };
  return { problem: "The address has to start with https://, or with http://localhost and a port." };
}

export const hostOf = (server) => new URL(server).host;

/**
 * The saved settings. Version 1 saved only a key, which belongs to the default server.
 * @param {{ account?: { server: string, apiKey: string }, apiKey?: string }} stored
 */
export function readSettings({ account, apiKey }) {
  return account ?? { server: DEFAULT_SERVER, apiKey: apiKey || "" };
}

/** If two settings name the same server and the same key. */
export const isSame = (one, other) => one?.server === other?.server && one?.apiKey === other?.apiKey;

const isKey = (text) => /^sk_[0-9a-f]{64}$/.test(text);

/** A server and its key as one text, for the settings of another computer. A person can read it too. */
export const sharedText = ({ server, apiKey }) => `Server: ${server}\nAPI key: ${apiKey}`;

/** Reads that text when somebody pastes it. Any other text gives null. */
export function readShared(text) {
  const [, server, apiKey] = /^(?:Server:\s*)?(https?:\/\/\S+)\s+(?:API key:\s*)?(sk_[0-9a-f]{64})$/i.exec(text.trim()) ?? [];
  return apiKey ? { server, apiKey } : null;
}

/**
 * What "Save" may store: `settings`, or the `field` with a `problem`.
 * A key belongs to one server, so the saved key goes to another address only when somebody says that it `isSameServer`.
 * @param {{ server: string, apiKey: string, isSameServer?: boolean }} typed
 * @param {{ server: string, apiKey: string }} saved
 */
export function checkSettings(typed, saved) {
  const { server, problem } = checkServer(typed.server);
  if (problem) return { field: "server", problem };

  const apiKey = typed.apiKey.trim();
  if (server !== saved.server && apiKey && apiKey === saved.apiKey && !typed.isSameServer) {
    const text = `This is the key for ${hostOf(saved.server)}. Enter the key for ${hostOf(server)}, or click Keep my key.`;
    return { field: "apiKey", problem: text };
  }
  if (!apiKey) return { field: "apiKey", problem: `Enter the key for ${hostOf(server)}.` };
  if (!isKey(apiKey)) {
    return { field: "apiKey", problem: "This key isn't complete. A key is sk_ and 64 more characters, only 0-9 and a-f." };
  }
  return { settings: { server, apiKey } };
}

// --- A server of one's own: the extension makes its key, so nobody has to copy one ---

const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** 256 random bits, as 64 characters from 0-9 and a-f. */
export const newSecret = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export const newKey = () => `sk_${newSecret()}`;

const bytes = (text) => new TextEncoder().encode(text);

/** What a host gets as API_KEY in place of the key. Nobody can find the key from it, or make links with it. */
export async function checkCode(apiKey) {
  const hash = await crypto.subtle.digest("SHA-256", bytes(apiKey));
  return `sha256:${hex(new Uint8Array(hash))}`;
}

/** What only a server with the check code of this key can answer to this nonce (lib/crypto.ts). It holds for one host. */
export async function proofOf(apiKey, nonce, host) {
  const secret = (await checkCode(apiKey)).replace("sha256:", "");
  const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes(`${nonce} ${host}`))));
}

const NAME_LETTERS = "23456789bcdfghjkmnpqrstvwxz"; // none that look alike, and no vowels, so no words

/** The same setup at another address. The server can still come up at an earlier one, so none gets lost. */
export const movedTo = (setup, server) => ({ ...setup, server, earlier: [setup.server, ...(setup.earlier ?? [])] });

/**
 * A server that does not exist yet. Nobody else has its name, so its address at Vercel is known already.
 * GitHub takes each name only once, so another try after the setup `before` gets a new one. The key stays the same.
 */
export function newServer(before) {
  const letters = Array.from(crypto.getRandomValues(new Uint32Array(6)), (number) => NAME_LETTERS[number % NAME_LETTERS.length]);
  const name = `links-${letters.join("")}`;
  const server = `https://${name}.vercel.app`;
  return before ? { ...movedTo(before, server), name } : { name, server, apiKey: newKey() };
}

/**
 * A server that exists and gets a new key. It keeps the key of the setup `before` when it can have that check code already:
 * when it is the same server, or the new one at another address. Two servers that exist never share a key.
 */
export const oldServer = (server, before) => ({ server, apiKey: before?.name || before?.server === server ? before.apiKey : newKey() });

/** The page at Vercel that makes this server, with everything filled in. The button of the website (app/home.ts) asks for the same. */
export async function deployUrl({ name, apiKey }) {
  return `https://vercel.com/new/clone?${new URLSearchParams({
    "repository-url": "https://github.com/AndrewN04/url-shortener",
    "project-name": name,
    "repository-name": name,
    stores: JSON.stringify([{ type: "integration", integrationSlug: "neon", productSlug: "neon", protocol: "storage" }]),
    env: "API_KEY",
    envDefaults: JSON.stringify({ API_KEY: await checkCode(apiKey) }),
    envDescription: "The extension has filled this in. Leave it as it is.",
  })}`;
}

/**
 * What the setup says while the server does not know the key yet.
 * @param {{ server: string, apiKey: string, name?: string }} setup  only a new server has a name
 * @param {{ text?: string, status?: number, at?: string, isUnknown?: boolean }} problem  with `at` when no answer came,
 *   and `isUnknown` when the server does not have the check code
 * @param {boolean} isOnline
 */
export function waitingText({ server, name }, { text, status, at, isUnknown }, isOnline) {
  if (at && !isOnline) return { text: "You're offline. The setup goes on when you have internet again.", isProblem: true };
  const isExpected = name ? at : isUnknown;
  if (isExpected) return { text: `Waiting for ${name ? "your server" : hostOf(server)}…`, isProblem: false };
  if (isUnknown) {
    return { text: "Your server has another key. At Vercel, save the check code as API_KEY, then deploy again.", isProblem: true };
  }
  if (name && status >= 500) {
    return { text: `Your server has a problem (status ${status}). At Vercel, check the database and API_KEY, then deploy again.`, isProblem: true };
  }
  return { text, isProblem: true };
}

/** The JSON of an answer, or null when it is something else. */
const jsonOf = (response) =>
  response.json().catch((error) => {
    if (error.name !== "SyntaxError") throw error; // the answer stopped in the middle
    return null;
  });

const errorOf = (data) => (typeof data?.error === "string" ? data.error : "");

const brokenText = (host, status) => `${host} has a problem right now (status ${status}). Try again in a minute.`;

/**
 * Reads the answer to a request for a link. Gives the `link`, or a `problem`:
 * `at` is the control that it belongs to ("address", "expiry" or "request"), `text` is the message,
 * `settings` is true when the settings can solve it, and `wait` is the number of seconds to wait.
 */
export async function readAnswer(response, host) {
  const { status } = response;
  const data = await jsonOf(response);
  const error = errorOf(data);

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
    return { problem: { at: "request", text: `${host} didn't accept your key: ${error}. Save a working key in the settings.`, settings: true } };
  }
  if ((status === 400 || status === 413) && error) {
    const isTime = /\bttl\b/i.test(error);
    return { problem: { at: isTime ? "expiry" : "address", text: `${host} didn't accept this ${isTime ? "time" : "address"}: ${error}.` } };
  }
  if (status >= 500) {
    return { problem: { at: "request", text: brokenText(host, status) } };
  }
  const text = `${host} doesn't look like a link shortener (status ${status}). Check the server address in the settings.`;
  return { problem: { at: "request", text, settings: true } };
}

/** Reads the answer to a request that ends a link. Gives a `problem` with its `text` when the link may still work. */
export async function readEndAnswer(response, host) {
  const { status } = response;
  if (status === 204) return {};
  const error = errorOf(await jsonOf(response));
  let text = `${host} can't end links yet. Update your server first.`;
  if (error) text = `${host} didn't accept this: ${error}.`;
  if (error && status === 401) text += " Save a working key in the settings.";
  if (error && status === 403) text = "Another key made this link. End it with that key, or with the main key.";
  if (status >= 500) text = brokenText(host, status);
  return { problem: { text } };
}

/**
 * Reads the answer to a request about the keys. Gives its `data` only when that is what the page `wanted`:
 * "keys" is the list, "key" is a new one with its `id`, "nothing" comes after a key was revoked, and "proofs" before a key goes out.
 * Or a `problem` with its `text` and the `status` of the answer, and `isEnded` when the key was revoked.
 * @returns {Promise<{ data?: any, problem?: { text: string, status?: number, isEnded?: boolean } }>}
 */
export async function readKeyAnswer(response, host, wanted) {
  const { status } = response;
  const data = status === 204 ? {} : await jsonOf(response);
  const fits = {
    keys: Array.isArray(data?.keys) && data.keys.every(Boolean),
    key: isKey(data?.key),
    nothing: status === 204,
    proofs: Array.isArray(data?.proofs),
  };
  if (response.ok && fits[wanted]) return { data };

  const error = errorOf(data);
  const problem = (text) => ({ problem: { text, status } });
  if (status === 403 && error) return problem("This key can make links. Only the main key can manage keys.");
  if (status === 429) return problem("Too many new keys. Try again in a minute.");
  if (status >= 500) return problem(brokenText(host, status));
  if (status === 401 && error) {
    const text = `${host} didn't accept this key: ${error}. Enter a working key.`;
    return { problem: { text, status, ...(error.includes("revoked") && { isEnded: true }) } };
  }
  if (status === 404 && wanted === "proofs") return problem(`${host} doesn't know check codes. Check the address, or update the server first.`);
  if (error) return problem(`${host} didn't accept this: ${error}.`);
  return problem(`${host} can't show its keys here (status ${status}). Check the server address, or update the server.`);
}

const MAYBE_LEFT = "The new key may work anyway. If you see it in the list, revoke it.";

/**
 * Asks the server for a new key: { name }, or { main: true }. Without a clear answer, it can have made one that nobody has.
 * @param {Function} ask  sends a request about the keys: (settings, path, body, wanted)
 */
export async function makeKey(settings, what, ask) {
  const { data, problem } = await ask(settings, "keys", what, "key");
  const isRefused = problem?.status < 500;
  return problem && !isRefused ? { problem: { text: `${problem.text} ${MAYBE_LEFT}` } } : { data, problem };
}

/**
 * Puts a new main key in the place of the one in the settings. The browser saves the new one before the old one ends,
 * so the saved key works, whatever gets lost on the way.
 * @param {{ server: string, apiKey: string }} settings
 * @param {string} id  of the key in the settings
 * @param {Function} ask  as for makeKey
 * @param {Function} save  saves settings, and tells if the browser could
 * @returns {Promise<{ key?: string, problem?: { text: string } }>}
 */
export async function replaceKey(settings, id, ask, save) {
  const { data: made, problem } = await makeKey(settings, { main: true }, ask);
  if (!made) return { problem };

  const next = { ...settings, apiKey: made.key };
  if (!(await save(next))) {
    const left = await ask(settings, "keys/revoke", { id: made.id }, "nothing"); // nobody has it, so it should not work
    return { problem: { text: `Your browser couldn't save the new key, so you keep the old one. ${left.problem ? MAYBE_LEFT : ""}`.trim() } };
  }
  const old = await ask(next, "keys/revoke", { id }, "nothing");
  const text = `The old key may still work. ${old.problem?.text} If you see the old key in the list, revoke it.`;
  return { key: next.apiKey, problem: old.problem && { text } };
}

/** The problem when no answer came, or one that the browser keeps back, such as an error page of the host. */
export function noAnswer(host, { online, timedOut = false }) {
  if (!online) return { at: "request", text: "You're offline. Connect to the internet and try again." };
  if (timedOut) return { at: "request", text: `${host} took too long to answer. Try again.` };
  const text = `Can't reach ${host}. Check your connection and the server address, or try again in a minute.`;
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
