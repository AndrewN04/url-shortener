import { checkServer, checkSettings, hostOf, makeKey, readKeyAnswer, readSettings, readShared, replaceKey, sharedText } from "./core.js";
import { $, api, ask, copyText, create, LANGUAGE, pullTape } from "./page.js";

const KEY_LENGTH = 67; // "sk_" and 64 characters
const TOO_EARLY = "Your keys are changing. Try again in a moment.";

let saved = readSettings({});
let cleared = null; // what Undo brings back
let isBusy = false; // a change of the keys is on its way, so nothing else may change

function fill() {
  $("server").value = saved.server;
  $("apiKey").value = saved.apiKey;
  $("host").textContent = hostOf(saved.server);
  showLength();
}

function showLength() {
  const count = document.createElement("b");
  count.textContent = $("apiKey").value.trim().length;
  $("length").replaceChildren(count, ` of ${KEY_LENGTH} characters`);
}

/** Says what is saved, after the news about it. */
function showState(news = "") {
  const { server, apiKey } = saved;
  const key = apiKey
    ? `Your key for ${hostOf(server)} is saved. It ends in ${apiKey.slice(-4)}.`
    : `No key for ${hostOf(server)} is saved.`;
  $("state").textContent = `${news} ${key}`.trim();
  $("clear").hidden = !apiKey;
  $("undo").hidden = !cleared;
}

function showProblem(field, text = "") {
  $(`${field}-problem`).textContent = text;
  $(`${field}-problem`).hidden = !text;
  $(field).setAttribute("aria-invalid", String(Boolean(text)));
}

/** Saves the server and its key together, and tells if the browser could: a key belongs to one server. */
async function save(settings, news, undo = null) {
  const before = saved;
  saved = settings; // before the browser reports the change, so that the listener below knows it
  try {
    await api.storage.sync.set({ account: settings }); // one item: sync merges each item by itself
    await api.storage.sync.remove("apiKey"); // where version 1 kept it
  } catch (error) {
    saved = before;
    $("state").textContent = `Your browser couldn't save this: ${error.message}`;
    return false;
  }
  cleared = undo;
  fill();
  showState(news);
  return true;
}

$("form").onsubmit = async (event) => {
  event.preventDefault();
  if (isBusy) return showState(TOO_EARLY);
  const typed = { server: $("server").value, apiKey: $("apiKey").value };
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

// Another server needs its own key, so the saved one leaves the field. It comes back with its server.
$("server").onchange = () => {
  const { server } = checkServer($("server").value);
  if (!server) return;
  const key = $("apiKey");
  if (server !== saved.server && key.value === saved.apiKey) key.value = "";
  if (server === saved.server && !key.value) key.value = saved.apiKey;
  $("host").textContent = hostOf(server);
  showLength();
};

$("server").oninput = () => showProblem("server");
$("apiKey").oninput = () => {
  showProblem("apiKey");
  showLength();
};

// "Copy server and key" gives both in one text, so one paste fills both fields.
$("form").onpaste = (event) => {
  const both = readShared(event.clipboardData.getData("text"));
  if (!both) return;
  event.preventDefault();
  $("server").value = both.server;
  $("apiKey").value = both.apiKey;
  $("server").onchange();
  $("server").oninput();
  $("apiKey").oninput();
  showState("Both fields are filled in. Click Save.");
};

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

const askAboutKeys = (settings, path, body, wanted) =>
  ask(settings, path, body, (response, host) => readKeyAnswer(response, host, wanted));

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
  $("keys").hidden = !saved.apiKey;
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
    const text = `This is your new main key.${isHere ? " This browser has it already." : ""} Copy it for your password manager and your other devices.`;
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
  pullTape(made.apiKey);
  $("copy").onclick = () => copy(made.apiKey, "Key copied.");
  $("copy-both").onclick = () => copy(sharedText(made), "Copied. Now paste it into the settings on the other computer.");
  showNews("copied");
  $("made").hidden = false;
  $("copy").focus();
}

$("inches").append(...Array.from({ length: 40 }, () => document.createElement("li")));
$("version").textContent = api.runtime.getManifest().version;
const load = async () => readSettings(await api.storage.sync.get(["account", "apiKey"]));
saved = await load();
fill();
showState();
void openKeys();

// Another tab or another device can save other settings while this page is open.
api.storage.onChanged.addListener(async (_changes, area) => {
  const now = area === "sync" ? await load() : saved;
  if (now.server === saved.server && now.apiKey === saved.apiKey) return;
  saved = now;
  cleared = null;
  fill();
  showState();
  void openKeys();
});
