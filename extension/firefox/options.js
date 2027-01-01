import { checkServer, checkSettings, hostOf, readSettings } from "./core.js";

const api = globalThis.browser ?? chrome;
const KEY_LENGTH = 67; // "sk_" and 64 characters

const $ = (id) => document.getElementById(id);

let saved = readSettings({});
let cleared = null;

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
    ? `A key for ${hostOf(server)} is saved. It ends in ${apiKey.slice(-4)}.`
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

/** Saves the server and its key together: a key belongs to one server. */
async function save(settings, news) {
  const before = saved;
  saved = settings; // before the browser reports the change, so that the listener below knows it
  try {
    await api.storage.sync.set({ account: settings }); // one item: sync merges each item by itself
    await api.storage.sync.remove("apiKey"); // where version 1 kept it
  } catch (error) {
    saved = before;
    $("state").textContent = `The browser could not save this: ${error.message}`;
    return;
  }
  fill();
  showState(news);
}

$("form").onsubmit = async (event) => {
  event.preventDefault();
  const typed = { server: $("server").value, apiKey: $("apiKey").value };
  const { settings, field, problem } = checkSettings(typed, saved);
  for (const name of ["server", "apiKey"]) showProblem(name, name === field ? problem : "");
  if (problem) {
    showState();
    $(field).focus();
    return;
  }
  cleared = null;
  await save(settings, "Saved.");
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

$("show").onclick = () => {
  const isHidden = $("apiKey").type === "password";
  $("apiKey").type = isHidden ? "text" : "password";
  $("show").textContent = isHidden ? "Hide" : "Show";
  $("show").setAttribute("aria-label", `${isHidden ? "Hide" : "Show"} the API key`);
};

// Nobody can read a key again after it was made, so a wrong click must not lose it.
$("clear").onclick = async () => {
  const typed = $("server").value;
  cleared = saved;
  await save({ server: saved.server, apiKey: "" }, "The key is cleared.");
  $("server").value = typed; // the next key can be for another server
  $("server").onchange();
  $("undo").focus();
};
$("undo").onclick = async () => {
  const settings = cleared;
  cleared = null;
  await save(settings, "The key is back.");
  $("clear").focus();
};

$("inches").append(...Array.from({ length: 40 }, () => document.createElement("li")));
$("version").textContent = api.runtime.getManifest().version;
const load = async () => readSettings(await api.storage.sync.get(["account", "apiKey"]));
saved = await load();
fill();
showState();

// Another tab or another device can save other settings while this page is open.
api.storage.onChanged.addListener(async (_changes, area) => {
  const now = area === "sync" ? await load() : saved;
  if (now.server === saved.server && now.apiKey === saved.apiKey) return;
  saved = now;
  cleared = null;
  fill();
  showState();
});
