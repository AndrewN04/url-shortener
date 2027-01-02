import {
  checkCode,
  checkServer,
  checkSettings,
  DEFAULT_SERVER,
  deployUrl,
  hostOf,
  isSame,
  makeKey,
  movedTo,
  newServer,
  oldServer,
  readSettings,
  readShared,
  replaceKey,
  sharedText,
  waitingText,
} from "./core.js";
import { $, api, askAboutKeys, askForProof, copyText, create, finishSetup, LANGUAGE, pullTape, saveAccount, saveSetup } from "./page.js";

const KEY_LENGTH = 67; // "sk_" and 64 characters
const TOO_EARLY = "Your keys are changing. Try again in a moment.";
const ASK_AGAIN_MS = 10_000;
const ASK_UNSEEN_MS = 30 * 60_000; // somebody is at Vercel meanwhile, in another tab
const HELP_MS = 5 * 60_000; // a deploy that failed looks the same as one that takes long

let saved = readSettings({});
let setup; // the server that the browser waits for, and its key
let part; // "start", "waiting", "ready", or "form" for the settings
let cleared = null; // what Undo brings back
let isSameServer = false; // the typed address is a new one of the saved server, so the key may go there
let isRefused = false; // the server did not accept the saved key
let isBusy = false; // a change of the keys is on its way, so nothing else may change

// --- The parts of the page ---

/** Shows one part and the questions for it. */
function show(next) {
  part = next;
  const isSetup = part === "start" || part === "waiting";
  for (const id of ["start", "waiting", "ready", "form"]) $(id).hidden = id !== part;
  $("keys").hidden = part !== "form" || !saved.apiKey;
  const now = isSetup ? "setup" : part === "ready" ? "ready" : saved.apiKey ? "key" : "no-key";
  for (const question of document.querySelectorAll("[data-for]")) question.hidden = question.dataset.for !== now;
  $("domain").hidden ||= !saved.server.endsWith(".vercel.app");

  const title = part === "ready" ? "Ready" : isSetup || !saved.apiKey ? "Setup" : "Settings";
  document.title = `${title}: link shortener`; // somebody who is at Vercel sees it change
  $("title").textContent = part === "ready" ? "Ready." : title;

  $(part === "waiting" ? "waiting-actions" : "form-actions").append($("back"));
  $("back").hidden = part !== "waiting" && Boolean(saved.apiKey);
  if (part === "waiting") void showSetup();
  void askServer();
  if (part === "ready") pullTape($("ready-tape"), hostOf(saved.server));
}

/** Goes to another part. The focus goes along, because the control that had it is gone. */
function go(next) {
  show(next);
  const first = { start: "start-title", waiting: setup?.name ? "new-title" : "old-title", ready: "ready-title", form: "server" };
  $(first[next]).focus();
}

const load = async () => {
  const [account, local] = await Promise.all([api.storage.sync.get(["account", "apiKey"]), api.storage.local.get("setup")]);
  return [readSettings(account), local.setup];
};

/** Follows what the popup, another tab or another device saves while this page is open. */
async function refresh() {
  const waited = setup;
  const [account, next] = await load();
  const isNew = !isSame(account, saved);
  if (!isNew && isSame(next, setup)) return;
  setup = next;
  if (isNew) {
    saved = account;
    cleared = null;
    fill();
    showState();
    void openKeys();
  }

  const isSetup = part === "start" || part === "waiting";
  let to = part;
  if (isNew && saved.apiKey === waited?.apiKey) to = "ready"; // also when the server came up at an earlier address
  else if (isNew && (saved.apiKey || !isSetup)) to = "form";
  else if (isSetup) to = setup ? "waiting" : saved.apiKey ? "form" : "start";
  if (to !== part) go(to);
  else if (isNew || part === "waiting") show(to);
}

// --- Setup: a server of one's own, or a new key for one that exists ---

/** Waits for another server from now on. Gives the problem when the browser can't save it. */
async function waitFor(next) {
  const before = setup;
  setup = next; // before the browser reports the change, so that refresh() knows it
  const unsaved = await saveSetup(next);
  if (unsaved) setup = before;
  return unsaved;
}

let isOpening = false;

/** Opens Vercel for a new server. Each try gets a new name and keeps the key. A problem comes to the place `at`. */
async function createServer(at) {
  if (isOpening) return; // a second click must not open a second tab
  isOpening = true;
  try {
    const [, before] = await load();
    const next = newServer(before?.name && before);
    const problem = await waitFor(next);
    showNews(at, problem, true);
    if (problem) return;
    go("waiting");
    await api.tabs.create({ url: await deployUrl(next) });
  } finally {
    isOpening = false;
  }
}
$("create").onclick = () => createServer("start-state");
$("open-vercel").onclick = () => createServer("waiting-state");
$("have-server").onclick = () => go("form");
$("to-settings").onclick = () => go("form");

$("no-key").onclick = async () => {
  const { server, problem = "" } = checkServer($("server").value);
  showProblem("server", problem);
  if (problem) {
    $("server").focus();
    return;
  }
  const [, before] = await load();
  const unsaved = await waitFor(oldServer(server, before));
  if (unsaved) $("state").textContent = unsaved;
  else go("waiting");
};

// The setup stays saved, so it can go on later
$("back").onclick = () => {
  if (part === "form" || setup.name) return go("start");
  $("server").value = setup.server;
  $("server").onchange();
  go("form");
};

let helpTimer;

/** Shows how the server gets to know its key: from Vercel when it is new, otherwise from its owner. */
async function showSetup() {
  const { name, server, apiKey } = setup;
  for (const id of ["new-server", "waiting-server", "open-vercel", "help"]) $(id).hidden = !name;
  $("old-server").hidden = Boolean(name);
  $("waiting-server").textContent = hostOf(server);
  // A new server has the check code already, so there it helps only when something went wrong
  $(name ? "changed-text" : "old-text").after($("check"));
  $("copy-code").classList.toggle("filled", !name);
  $("help").open = false;
  clearTimeout(helpTimer);
  helpTimer = setTimeout(() => ($("help").open = true), HELP_MS);
  for (const id of ["waiting-state", "code-copied"]) showNews(id);
  showWaiting({ at: "request", isUnknown: true }, true); // nothing is wrong before the first answer
  const code = await checkCode(apiKey);
  if (apiKey === setup?.apiKey) $("code").textContent = code;
}

function showWaiting(problem, isOnline) {
  const { text, isProblem } = waitingText(setup, problem, isOnline);
  if (text === $("waiting-text").textContent) return; // a screen reader would read it again
  showNews("waiting-text", text, isProblem);
  if (text.includes("check code")) $("help").open = true;
}

let timer;
let asked; // the setup that it asks about now
let lastSeen = Date.now();

/** Asks the server if it knows its key now, and again some time after each answer. */
async function askServer() {
  clearTimeout(timer);
  if (!document.hidden) lastSeen = Date.now();
  // It also asks after "Back". But a new server must not replace the settings that somebody types in meanwhile.
  const isWaiting = setup && (!setup.name || $("form").hidden);
  if (!isWaiting || isSame(asked, setup) || Date.now() - lastSeen > ASK_UNSEEN_MS) return;
  const mine = (asked = setup);
  const { setup: answered, problem } = await finishSetup();
  if (asked !== mine) return; // somebody has entered another address meanwhile, and that one is asked already
  asked = undefined;
  const isAnswer = problem && isSame(answered, setup);
  if (!isAnswer) await refresh(); // the setup is over, or it is another one now
  else if (part === "waiting") showWaiting(problem, navigator.onLine);
  timer = setTimeout(askServer, isAnswer ? ASK_AGAIN_MS : 0);
}
document.addEventListener("visibilitychange", () => {
  lastSeen = Date.now();
  if (!document.hidden) void askServer();
});

$("other").onsubmit = async (event) => {
  event.preventDefault();
  const { server, problem } = checkServer($("other-server").value);
  const text = problem ?? (await waitFor(movedTo(setup, server)));
  showProblem("other-server", text);
  if (text) $("other-server").focus();
  else go("waiting");
};
$("other-server").oninput = () => showProblem("other-server");

$("copy-code").onclick = async () => {
  const isCopied = await copyText($("code").textContent);
  showNews("code-copied", isCopied ? "Check code copied." : "Your browser blocked the copy. Select the check code and copy it.", !isCopied);
};

// --- Settings: the server and its key ---

function fill() {
  const isFirst = !saved.apiKey && saved.server === DEFAULT_SERVER; // nobody but its owner has a key for that one
  $("server").value = isFirst ? "" : saved.server;
  $("apiKey").value = saved.apiKey;
  $("host").textContent = isFirst ? "your server" : hostOf(saved.server);
  isSameServer = false;
  isRefused = false;
  showLength();
  showQuestion();
}

function showLength() {
  const count = document.createElement("b");
  count.textContent = $("apiKey").value.trim().length;
  $("length").replaceChildren(count, ` of ${KEY_LENGTH} characters`);
}

/** Says what is saved, after the news about it. */
function showState(news = "") {
  const { server, apiKey } = saved;
  const key = apiKey && `Your key for ${hostOf(server)} is saved. It ends in ${apiKey.slice(-4)}.`;
  $("state").textContent = `${news} ${key}`.trim();
  $("clear").hidden = !apiKey;
  $("undo").hidden = !cleared;
  showNoKey();
}

/** A new key helps when none is saved, or when the server did not accept the saved one. */
function showNoKey() {
  $("lost-key").hidden = Boolean(saved.apiKey) && !isRefused;
}

/** When the saved key could go to the typed address too, only a person knows if that is the same server. */
function showQuestion() {
  const { server } = checkServer($("server").value);
  const isOther = saved.apiKey && server && server !== saved.server;
  $("new-address").hidden = !isOther || isSameServer || !["", saved.apiKey].includes($("apiKey").value.trim());
}

function showProblem(field, text = "") {
  $(`${field}-problem`).textContent = text;
  $(`${field}-problem`).hidden = !text;
  $(field).setAttribute("aria-invalid", String(Boolean(text)));
}

/** Saves the server and its key together, and tells if the browser could: a key belongs to one server. */
async function save(settings, news, undo = null) {
  const before = saved;
  saved = settings; // before the browser reports the change, so that refresh() knows it
  const problem = await saveAccount(settings);
  if (problem) {
    saved = before;
    $("state").textContent = problem;
    return false;
  }
  setup = undefined; // saveAccount has ended it
  cleared = undo;
  fill();
  showState(news);
  show("form");
  return true;
}

$("form").onsubmit = async (event) => {
  event.preventDefault();
  if (isBusy) return showState(TOO_EARLY);
  const typed = { server: $("server").value, apiKey: $("apiKey").value, isSameServer };
  const { settings, field, problem } = checkSettings(typed, saved);
  for (const name of ["server", "apiKey"]) showProblem(name, name === field ? problem : "");
  if (problem) {
    showState();
    $(field).focus();
    return;
  }
  await save(settings, "Saved.");
  void openKeys();
};

// Another server needs its own key, so the saved one leaves the field. It comes back with its server, or with "Keep my key".
$("server").onchange = () => {
  const { server } = checkServer($("server").value);
  if (!server) return;
  const key = $("apiKey");
  if (server !== saved.server && !isSameServer && key.value === saved.apiKey) key.value = "";
  if (server === saved.server && !key.value) key.value = saved.apiKey;
  $("host").textContent = hostOf(server);
  showLength();
  showQuestion();
};

$("server").oninput = () => {
  isSameServer = false;
  showProblem("server");
  showQuestion();
};
$("apiKey").oninput = () => {
  showProblem("apiKey");
  showLength();
  showQuestion();
};

// The server at the new address shows first that it knows the main key, so a typing mistake gives the key to nobody.
// A server before version 2.1 cannot do that, and there is no proof for the other keys. Then the person decides with "Save".
$("keep-key").onclick = async () => {
  if (isBusy) return showState(TOO_EARLY);
  for (const name of ["server", "apiKey"]) showProblem(name);
  const before = saved;
  const { server } = checkServer($("server").value);
  const moved = { server, apiKey: before.apiKey };
  $("state").textContent = `Asking ${hostOf(server)}…`;
  const problem = await askForProof(moved);
  if (saved !== before) return; // something else was saved meanwhile
  if (checkServer($("server").value).server !== server) return showState();
  if (!problem) {
    await save(moved, "Saved.");
    void openKeys();
  } else {
    const isSilent = problem.at || problem.status >= 500;
    if (!isSilent) {
      isSameServer = true;
      $("apiKey").value = saved.apiKey;
      $("server").onchange();
    }
    showState();
    showProblem("server", isSilent ? problem.text : `${hostOf(server)} may not be your server. Check the address, then click Save.`);
  }
  $("server").focus();
};

// "Copy server and key" gives both in one text, so one paste fills both fields. On a new computer the page still shows its start.
document.addEventListener("paste", (event) => {
  const both = readShared(event.clipboardData.getData("text"));
  if (!both) return;
  event.preventDefault();
  if ($("form").hidden) go("form");
  $("server").value = both.server;
  $("apiKey").value = both.apiKey;
  $("server").onchange();
  $("server").oninput();
  $("apiKey").oninput();
  showState("Both fields are filled in. Click Save.");
});

$("show").onclick = () => {
  const isHidden = $("apiKey").type === "password";
  $("apiKey").type = isHidden ? "text" : "password";
  $("show").textContent = isHidden ? "Hide" : "Show";
  $("show").setAttribute("aria-label", `${isHidden ? "Hide" : "Show"} the API key`);
};

// Nobody can read a key again after it was made, so a wrong click must not lose it.
$("clear").onclick = async () => {
  if (isBusy) return showState(TOO_EARLY);
  const typed = $("server").value;
  await save({ server: saved.server, apiKey: "" }, "The key is cleared.", saved);
  void openKeys();
  $("server").value = typed; // the next key can be for another server
  $("server").onchange();
  $("undo").focus();
};
$("undo").onclick = async () => {
  if (isBusy) return showState(TOO_EARLY);
  await save(cleared, "The key is back.");
  void openKeys();
  $("clear").focus();
};

// --- Keys: the main key manages all of them ---

function showNews(id, text = "", isProblem = false) {
  $(id).textContent = text;
  $(id).classList.toggle("problem", isProblem);
}

let listed = null; // the settings whose keys are on the page

function showList(keys, settings) {
  listed = settings;
  $("manage").hidden = !settings;
  $("key-list").replaceChildren(...keys.sort((a, b) => b.current - a.current || b.main - a.main).map(keyItem));
}

/** Starts with the keys of the saved settings. */
async function openKeys() {
  const host = hostOf(saved.server);
  showList([], null);
  // A new key that nobody has copied yet stays, also when another tab saves something for the same server
  if (host !== $("keys-host").textContent) $("made").hidden = true;
  $("keys-host").textContent = host;
  if (!saved.apiKey) return;
  showNews("keys-state", "Loading the keys…");
  await refreshKeys();
}

/** Shows the keys as they are now, below the news about the last change. Without an answer the list stays, for another try. */
async function refreshKeys(news = "", isProblem = false) {
  const settings = saved;
  const { data, problem } = await askAboutKeys(settings, "keys", undefined, "keys");
  if (settings !== saved) return; // other settings came meanwhile
  isRefused = problem?.status === 401;
  showNoKey();
  if (data) {
    showList(data.keys, settings);
    showNews("keys-state", news, isProblem);
    return;
  }
  if (listed !== settings) showList([], null);
  const isFine = problem.status === 403; // the key works, but only for links
  showNews("keys-state", news.includes(problem.text) ? news : `${news} ${problem.text}`.trim(), !isFine);
}

/** One key of the list. Its button asks first, because nobody can take the change back. */
function keyItem({ id, name, main, current, createdAt, lastLinkAt }, i) {
  const title = main ? `Main key (${current ? "this browser" : "not this browser"})` : name || "Without a name";
  const word = current ? "Replace" : "Revoke";
  const text = current
    ? "You get a new main key. The old one stops working right away, and your links stay."
    : "This key stops working right away. Its links stay.";

  const sure = create("div", { id: `sure-${i}`, className: "sure", hidden: true });
  const button = create("button", { type: "button", textContent: word });
  const toggle = () => {
    sure.hidden = !sure.hidden;
    button.setAttribute("aria-expanded", String(!sure.hidden));
    button.focus();
  };
  const go = create("button", { type: "button", className: "button", textContent: `${word} key` });
  button.onclick = toggle;
  go.onclick = () => (current ? replaceMainKey(id) : revokeKey(id, title));
  button.setAttribute("aria-label", `${word} ${title}`);
  button.setAttribute("aria-controls", sure.id);
  button.setAttribute("aria-expanded", "false");
  sure.append(
    create("p", { textContent: text }),
    create("div", { className: "actions" }, go, create("button", { type: "button", className: "button", textContent: "Cancel", onclick: toggle }))
  );

  const lastLink = lastLinkAt ? ["Last link ", day(lastLinkAt), "."] : ["No links yet."];
  // One can be left when an answer got lost, or somebody made it with a stolen key
  const advice = main && !current ? " If you don't know it, revoke it." : "";
  const facts = create("p", {}, "Made ", day(createdAt), ". ", ...lastLink, advice);
  const label = create("div", {}, create("b", { textContent: title }), facts);
  return create("li", {}, create("div", { className: "link-row" }, label, button), sure);
}

/** A day in the language of the browser. A screen reader has to know which language that is. */
const day = (time) =>
  create("time", { dateTime: time, lang: LANGUAGE, textContent: new Date(time).toLocaleDateString(LANGUAGE, { dateStyle: "medium" }) });

/** Makes one change and then shows the keys as they are now. Until then, another click does nothing. */
async function changeKeys(text, change) {
  if (isBusy) return;
  isBusy = true;
  $("made").hidden = true;
  showNews("keys-state", text);
  try {
    const { news, problem } = await change(saved);
    await refreshKeys(problem?.text ?? news, Boolean(problem));
  } finally {
    isBusy = false;
  }
  showState(); // without the word about a click that came too early
  if (document.activeElement === document.body) $("keys-title").focus(); // the button that was clicked is gone
}

const revokeKey = (id, title) =>
  changeKeys(`Revoking “${title}”…`, async (settings) => {
    const { problem } = await askAboutKeys(settings, "keys/revoke", { id }, "nothing");
    return { problem, news: `“${title}” is revoked.` };
  });

const replaceMainKey = (id) =>
  changeKeys("Making a new main key…", async (settings) => {
    const { key, problem } = await replaceKey(settings, id, askAboutKeys, save);
    const isHere = saved.apiKey === key; // another tab can have saved another one meanwhile
    const text = `${isHere ? "This browser has your new main key." : "This is your new main key."} Copy it for your other devices.`;
    if (key) showMade({ ...settings, apiKey: key }, text);
    return { problem };
  });

$("new-key").onsubmit = (event) => {
  event.preventDefault();
  const name = $("name").value.trim();
  showProblem("name", name ? "" : "Enter a name, for example “my laptop”.");
  if (!name) {
    $("name").focus();
    return;
  }
  void changeKeys("Making a key…", async (settings) => {
    const { data, problem } = await makeKey(settings, { name }, askAboutKeys);
    if (!data) return { problem };
    $("name").value = "";
    showMade({ ...settings, apiKey: data.key }, `Copy the key for “${name}” now. You can't see it again later.`);
    return {};
  });
};
$("name").oninput = () => showProblem("name");

/** Shows a new key on tape: { server, apiKey }. */
function showMade(made, text) {
  const copy = async (copied, news) => {
    const isCopied = await copyText(copied);
    showNews("copied", isCopied ? news : "Your browser blocked the copy. Select the key and copy it.", !isCopied);
  };
  $("made-text").textContent = text;
  pullTape($("tape"), made.apiKey);
  $("copy").onclick = () => copy(made.apiKey, "Key copied.");
  $("copy-both").onclick = () => copy(sharedText(made), "Copied. Now open this page on the other computer and paste it there.");
  showNews("copied");
  $("made").hidden = false;
  $("copy").focus();
}

$("inches").append(...Array.from({ length: 40 }, () => document.createElement("li")));
$("version").textContent = api.runtime.getManifest().version;
[saved, setup] = await load();
fill();
showState();
show(saved.apiKey ? "form" : setup ? "waiting" : "start");
void openKeys();

api.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" || changes.setup) void refresh();
});
