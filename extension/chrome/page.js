// What the popup and the settings page share: their elements, the tape, and the requests to the server.
import { hostOf, noAnswer } from "./core.js";

export const api = globalThis.browser ?? chrome;
export const LANGUAGE = new Intl.DateTimeFormat().resolvedOptions().locale;
const TIMEOUT_MS = 30_000;

export const $ = (id) => document.getElementById(id);

/** Creates an element. A text always goes in as text, never as HTML. */
export function create(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

export function createHidden(tag, properties, ...children) {
  const element = create(tag, properties, ...children);
  element.setAttribute("aria-hidden", "true");
  return element;
}

/** A text printed on tape: one tick for each character, and the number at every tenth. */
function print(text) {
  const numbers = Array.from({ length: Math.floor(text.length / 10) }, (_, i) =>
    createHidden("i", { textContent: 10 * (i + 1), style: `--at: ${10 * (i + 1)}` })
  );
  return create("span", { className: "print", style: `--count: ${text.length}` }, create("span", { textContent: text }), ...numbers);
}

/** Pulls out a tape with these texts on it, and gives the strip back. */
export function pullTape(...texts) {
  const strip = create("span", { className: "strip" }, ...texts.map(print), createHidden("span", { className: "hook" }));
  $("tape").className = "tape";
  $("tape").hidden = false;
  $("tape").replaceChildren(strip);
  return strip;
}

export const copyText = (text) =>
  navigator.clipboard.writeText(text).then(
    () => true,
    () => false
  );

/** Sends a request to the API of the server with its key, and gives what `read` makes of the answer, or the `problem`. */
export async function ask({ server, apiKey }, path, body, read) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${server}/api/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${apiKey}`, ...(body && { "Content-Type": "application/json" }) },
      body: body && JSON.stringify(body),
      redirect: "error", // the key is for this server only
      signal: stop.signal,
    });
    return await read(response, hostOf(server));
  } catch {
    return { problem: noAnswer(hostOf(server), { online: navigator.onLine, timedOut: stop.signal.aborted }) };
  } finally {
    clearTimeout(timer);
  }
}
