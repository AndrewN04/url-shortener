// What the popup and the settings page share: their elements, the tape, and the requests to the server.
import { hostOf, isSame, newKey, newSecret, noAnswer, proofOf, readKeyAnswer } from "./core.js";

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

/** Pulls out a tape with these texts on it at this place, and gives the strip back. */
export function pullTape(place, ...texts) {
  const strip = create("span", { className: "strip" }, ...texts.map(print), createHidden("span", { className: "hook" }));
  place.className = "tape";
  place.hidden = false;
  place.replaceChildren(strip);
  return strip;
}

/**
 * The question that a button opens in its place on the page, because nobody can take the change back.
 * @param {HTMLButtonElement} button
 * @param {{ id: string, text: string, word: string, change: (go: HTMLButtonElement) => unknown }} question  `word` is what the button for the change says
 */
export function askFirst(button, { id, text, word, change }) {
  const sure = create("div", { id, className: "sure", hidden: true });
  const toggle = () => {
    sure.hidden = !sure.hidden;
    button.setAttribute("aria-expanded", String(!sure.hidden));
    button.focus();
  };
  button.onclick = toggle;
  button.setAttribute("aria-controls", id);
  button.setAttribute("aria-expanded", "false");
  const go = create("button", { type: "button", className: "button", textContent: word });
  go.onclick = () => change(go);
  const cancel = create("button", { type: "button", className: "button", textContent: "Cancel", onclick: toggle });
  sure.append(create("p", { textContent: text }), create("div", { className: "actions" }, go, cancel));
  return sure;
}

export const copyText = (text) =>
  navigator.clipboard.writeText(text).then(
    () => true,
    () => false
  );

/** Sends a request to the API of the server, with the key if there is one. Gives what `read` makes of the answer, or the `problem`. */
export async function ask({ server, apiKey }, path, body, read) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${server}/api/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: { ...(apiKey && { Authorization: `Bearer ${apiKey}` }), ...(body && { "Content-Type": "application/json" }) },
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

export const askAboutKeys = (settings, path, body, wanted) =>
  ask(settings, path, body, (response, host) => readKeyAnswer(response, host, wanted));

/**
 * Asks a server to show that it has the check code of this key, and gives the problem when it does not. Until then the key stays here,
 * because a stranger can have the address: the one of a new server before it is there, or one with a typing mistake.
 */
export async function askForProof({ server, apiKey }) {
  const nonce = newSecret();
  const { data, problem } = await askAboutKeys({ server }, `keys/proof?nonce=${nonce}`, undefined, "proofs");
  if (problem && !problem.isEnded) return problem; // whoever has proved nothing cannot end the key
  return data?.proofs.includes(await proofOf(apiKey, nonce, hostOf(server))) ? undefined : { isUnknown: true };
}

/** Asks a server of the setup for its keys, but only after its proof. */
async function askAfterProof(settings) {
  const problem = await askForProof(settings);
  return problem ? { problem } : askAboutKeys(settings, "keys", undefined, "keys");
}

/** Waits until the browser has saved something. Gives the problem when it can't. */
const saving = (work) =>
  work().then(
    () => "",
    (error) => `Your browser couldn't save this: ${error.message}`
  );

/** Saves the server that the browser waits for, and its key. */
export const saveSetup = (setup) => saving(() => api.storage.local.set({ setup }));

/** Saves a server and its key as one item, because sync merges each item by itself. */
export const saveAccount = (account) =>
  saving(async () => {
    await api.storage.sync.set({ account });
    await api.storage.sync.remove("apiKey"); // where version 1 kept it
    await api.storage.local.remove("setup"); // this is the newer decision, and a cleared key must not come back from there
  });

/**
 * Asks each address of the setup if its server knows the key now. Then the browser saves both, and the setup is over.
 * When another window changes the setup meanwhile, or another device brings its own server and key, the answers do not count.
 * When the server has ended the key, the setup gets a new one, because the old check code can never work again.
 */
export async function finishSetup() {
  const read = async () => ({ ...(await api.storage.local.get("setup")), ...(await api.storage.sync.get("account")) });
  const { setup, account } = await read();
  if (!setup) return {};
  const servers = [setup.server, ...(setup.earlier ?? [])];
  const answers = servers.map((server) => askAfterProof({ server, apiKey: setup.apiKey }));
  const problems = [];
  let found;
  for (const [i, answer] of answers.entries()) {
    const { data, problem } = await answer;
    if (data) {
      found = servers[i];
      break; // an address that never answers takes half a minute, so the earlier ones do not count any more
    }
    problems.push(problem);
  }
  const now = await read();
  if (!isSame(now.setup, setup) || !isSame(now.account, account)) return {};
  if (found) {
    const unsaved = await saveAccount({ server: found, apiKey: setup.apiKey });
    return unsaved ? { setup, problem: { text: unsaved } } : { setup, isDone: true };
  }

  if (problems.some(({ isEnded }) => isEnded)) {
    const next = { ...setup, apiKey: newKey() };
    const unsaved = await saveSetup(next);
    return unsaved ? { setup, problem: { text: unsaved } } : { setup: next, problem: { isUnknown: true } };
  }
  return { setup, problem: problems.find(({ at }) => !at) ?? problems[0] }; // a server that runs says more than silence
}
