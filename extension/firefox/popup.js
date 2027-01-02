import {
  addToHistory,
  checkAddress,
  checkCustomTime,
  dateText,
  hostOf,
  isWebAddress,
  linkText,
  nearestChoice,
  NEVER,
  pulledOut,
  qrFileName,
  qrScale,
  QUIET_ZONE,
  readAnswer,
  readEndAnswer,
  readSettings,
  RULER,
  shareLeft,
  timeLeft,
  UNITS,
  waitingText,
  withoutLogin,
  workingLinks,
} from "./core.js";
import { $, api, ask, askFirst, copyText, create, createHidden, finishSetup, LANGUAGE, pullTape } from "./page.js";

const SLOW_MS = 4000;
/** The address in the small window that stands in for the popup. In the popup itself it is null. */
const given = new URLSearchParams(location.search).get("address");

/** A date in the language of the browser. A screen reader has to know which language that is. */
const dateElement = (date, length) =>
  create("time", { dateTime: date.toISOString(), lang: LANGUAGE, textContent: dateText(date, new Date(), length) });

/** A text that breaks after a dot or a slash when it does not fit. */
const breakable = (text) => text.split(/(?<=[./])/).flatMap((part) => [part, create("wbr")]);

/** Says a change to a screen reader. Everyone else sees it on the page. */
let silence;
function announce(text, { urgent = false } = {}) {
  const say = (status, alert) => {
    $("status").textContent = status;
    $("alert").textContent = alert;
  };
  say(urgent ? "" : text, urgent ? text : "");
  clearTimeout(silence);
  silence = setTimeout(say, 5000, "", "");
}

const loadSettings = async () => readSettings(await api.storage.sync.get(["account", "apiKey"]));

// --- Views ---

function showView(name) {
  for (const view of ["new", "history"]) {
    $(`${view}-view`).hidden = view !== name;
    $(`show-${view}`).setAttribute("aria-current", String(view === name));
  }
  if (name === "history") void showHistory();
}

function showSettings({ server, apiKey }) {
  $("host").replaceChildren(...breakable(hostOf(server)));
  $("host").title = hostOf(server);
  $("no-key").hidden = Boolean(apiKey);
  $("form").hidden = !apiKey;
}

/** Somebody can open the popup while the setup waits for its server. If the server is ready, the setup ends here. */
async function continueSetup(apiKey) {
  const { setup } = await api.storage.local.get("setup");
  if (!setup || (apiKey && setup.name)) return; // a new server must not replace the one that has a key already
  $("first").textContent = "Checking your server…";
  $("to-setup").textContent = "Open the setup";
  const { problem } = await finishSetup(); // the listener below shows the form when this saves a key
  if (problem) $("first").textContent = waitingText(setup, problem, navigator.onLine).text;
}

/** Switches between the question (an address and a time) and the finished link. */
function showStage(name) {
  const isDone = name === "done";
  for (const id of ["address-label", "address", "length", "ask"]) $(id).hidden = isDone;
  for (const id of ["result-title", "result"]) $(id).hidden = !isDone;
}

// --- Messages beside the controls ---

const FIELDS = { address: $("address"), expiry: $("amount") };

function showProblem(at, text = "") {
  const message = $(`${at}-problem`);
  message.hidden = !text;
  message.textContent = text;
  FIELDS[at].setAttribute("aria-invalid", String(Boolean(text)));
}

let waitUntil = 0;

function showRequestProblem({ text = "", wait = 0, settings = false } = {}) {
  waitUntil = wait ? Date.now() + wait * 1000 : 0;
  $("request-text").textContent = text;
  $("request-problem").hidden = !text;
  $("request-problem").querySelector("button").hidden = !settings;
  showWait();
  $("request-problem").scrollIntoView({ block: "nearest" }); // at 200 % the popup is lower than its page
}

function showWait() {
  const seconds = Math.ceil((waitUntil - Date.now()) / 1000);
  const text = seconds > 0 ? `Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.` : "You can try again now.";
  $("wait").textContent = waitUntil ? text : "";
}

function clearProblems() {
  showProblem("address");
  showProblem("expiry");
  showRequestProblem();
}

// --- The address and its length ---

function showLength() {
  const count = $("address").value.trim().length;
  $("length").replaceChildren(
    create("b", { textContent: count.toLocaleString("en-US") }),
    count === 1 ? " character" : " characters"
  );
}

// --- The time ruler ---

function buildRuler() {
  const pulled = createHidden("div", { className: "pulled" });
  const add = ({ value, label, className = "", style = "", isDefault = false }) => {
    const input = create("input", { type: "radio", name: "expiry", value, defaultChecked: isDefault });
    $("ruler").append(create("label", { className: `mark ${className}`, style }, input, create("span", { textContent: label })));
    const printed = create("span", { className: `mark ${className}`, style }, create("span", { textContent: label }));
    printed.dataset.value = value;
    pulled.append(printed);
  };
  for (const { label, seconds, isDefault, width } of RULER) {
    add({ value: seconds, label, isDefault, style: `width: ${width}px` });
  }
  add({ value: NEVER, label: "No end", className: "no-end" });
  pulled.append(create("span", { className: "hook" }));
  $("ruler").append(pulled);
  for (const unit of Object.keys(UNITS)) $("unit").append(new Option(unit, unit, unit === "days", unit === "days"));
}

/** The hook follows the pointer, and snaps to the nearest choice when it is let go. A click on a label still chooses that one. */
function makeSlider(ruler) {
  let startX = null;
  let isDragged = false;
  ruler.onpointerdown = ({ button, clientX }) => {
    startX = button === 0 ? clientX : null;
    isDragged = false;
  };
  ruler.onpointermove = ({ pointerId, clientX }) => {
    if (startX === null || (!isDragged && Math.abs(clientX - startX) < 4)) return;
    isDragged = true;
    ruler.setPointerCapture(pointerId);
    ruler.classList.add("dragged");
    const { left, width } = ruler.getBoundingClientRect();
    const x = Math.min(width, Math.max(0, clientX - left));
    const choice = ruler.querySelector(`input[value="${nearestChoice(x, width)}"]`);
    if (!choice.checked) {
      choice.checked = true;
      choice.dispatchEvent(new Event("input", { bubbles: true }));
    }
    ruler.style.setProperty("--pulled", `${x}px`);
  };
  ruler.onpointerup = ruler.onpointercancel = () => {
    startX = null;
    ruler.classList.remove("dragged");
    if (isDragged) showTime();
  };
  // The click at the end of a drag must not choose the label under the pointer. An arrow key sends a click too, with detail 0
  ruler.addEventListener("click", (event) => isDragged && event.detail > 0 && event.preventDefault(), true);
}

/** The chosen time as the server wants it: the `ttl`, or the `problem` with a custom time. */
function chosenTime() {
  const { value } = $("form").elements.expiry;
  if (value === "custom") return checkCustomTime($("amount").value, $("unit").value, Date.now());
  return { ttl: value === NEVER ? NEVER : Number(value) };
}

function showTime() {
  const { value } = $("form").elements.expiry;
  const { ttl, problem } = chosenTime();
  const isEmpty = $("amount").value === "" && !$("amount").validity.badInput;

  $("custom").hidden = value !== "custom";
  showProblem("expiry", isEmpty ? "" : problem);
  if (ttl) $("ruler").style.setProperty("--pulled", pulledOut(ttl));
  for (const mark of $("ruler").querySelectorAll(".pulled .mark")) mark.classList.toggle("chosen", mark.dataset.value === value);
  showEnd();
}

/** Keeps the exact end right while the popup is open. */
function showEnd() {
  const { ttl } = chosenTime();
  const end = new Date(Date.now() + ttl * 1000);
  const text = create("p");
  if (ttl === NEVER) text.append("Works until you turn it off on your server");
  else if (ttl) text.append("Stops working ", dateElement(end));
  if (text.textContent !== $("end").textContent) $("end").replaceChildren(...text.childNodes);
}

// --- The tape with the link ---

/** The long address shoots back into the case until only the short link is left. */
async function snap(address, shortUrl) {
  const text = linkText(shortUrl);
  const width = Math.max(8, Math.min(12, Math.floor(340 / text.length))); // of one character
  const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
  $("tape").style.setProperty("--ch", `${width}px`);
  if (!isStill) {
    const move = { transform: ["none", `translateX(${-width * address.length}px)`] };
    await pullTape($("tape"), address, text).animate(move, { duration: 260, easing: "cubic-bezier(0.55, 0, 0.9, 0.35)" }).finished;
  }
  const strip = pullTape($("tape"), text);
  strip.dataset.link = shortUrl;
  strip.parentElement.classList.add("done");
  if (!isStill) strip.animate({ transform: ["none", "translateX(-4px)", "none"] }, 120);
}

// --- Making a link ---

let isBusy = false;

function setBusy(value) {
  isBusy = value;
  $("submit").textContent = isBusy ? "Shortening… keep this open" : "Shorten link";
  $("submit").setAttribute("aria-disabled", String(isBusy));
  $("slow").hidden = true;
}

async function shorten() {
  if (isBusy) return;
  clearProblems();

  const address = checkAddress($("address").value);
  const time = chosenTime();
  if (address.problem) showProblem("address", address.problem);
  if (time.problem) showProblem("expiry", time.problem);
  if (address.problem || time.problem) {
    FIELDS[address.problem ? "address" : "expiry"].focus();
    return;
  }

  const length = $("address").value.trim().length;
  const start = address.url.slice(0, 60); // more than this never fits into the popup
  setBusy(true);
  pullTape($("tape"), start).setAttribute("aria-hidden", "true");
  announce("Shortening the link. Keep this open.");
  const slow = setTimeout(() => {
    $("slow").hidden = false;
    announce($("slow").textContent);
  }, SLOW_MS);
  const askedAt = Date.now();
  const { link, problem } = await ask(await loadSettings(), "shorten", { url: address.url, ttl: time.ttl }, readAnswer);
  clearTimeout(slow);

  if (problem) {
    setBusy(false);
    $("tape").hidden = true;
    if (problem.at === "request") showRequestProblem(problem);
    else showProblem(problem.at, problem.text);
    if (problem.at === "address") $("address").focus();
    announce(`${problem.text} ${$("wait").textContent}`, { urgent: true });
    return;
  }

  // The end by the clock of this computer: one that is ahead would call the new link ended
  const expiresAt = link.expiresAt && time.ttl !== NEVER ? new Date(askedAt + time.ttl * 1000).toISOString() : link.expiresAt;
  const made = { ...link, expiresAt, originalUrl: address.url, createdAt: new Date(askedAt).toISOString() };
  const isCopied = copyText(made.shortUrl);
  void remember(made);
  await snap(start, made.shortUrl);
  showResult(made, length, await isCopied);
  setBusy(false); // last, so that a second press never makes a second link
}

/** Shows the finished link: how long it is, how long it lasts, and its QR code. */
function showResult(link, before, isCopied) {
  const after = linkText(link.shortUrl).length; // as on the tape, without "https://"
  const title = isCopied ? "Short link copied" : "Short link made";
  const end = link.expiresAt && new Date(link.expiresAt);
  const number = (count, other) =>
    create("b", { className: count > other ? "wide" : "", textContent: count.toLocaleString("en-US") });

  $("result-title").textContent = title;
  const compared = ["From ", number(before, after), " to ", number(after, before), " characters"];
  const alone = [number(after, before), " characters. The address was short already."];
  $("lengths").replaceChildren(...(link.shortUrl.length < before ? compared : alone));
  const endParts = end ? ["Stops working ", dateElement(end, "short")] : ["Works until you end it"];
  $("life").replaceChildren(timeLeftOf(link, create("span", {}, ...endParts)));
  $("copy-problem").hidden = isCopied;
  $("code").replaceChildren(...codeOf(link.originalUrl));
  $("copy").textContent = isCopied ? "Copy again" : "Copy";
  $("copy").onclick = () => copyWith($("copy"), link.shortUrl);
  showStage("done");
  $("copy").focus();
  $("result-title").scrollIntoView({ block: "nearest" });
  const life = end ? `Stops working ${dateText(end, new Date())}` : "It has no end";
  announce(`${title}: ${linkText(link.shortUrl)}. ${life}. ${isCopied ? "" : $("copy-problem").textContent}`);
}

function startAgain() {
  $("tape").hidden = true;
  $("form").reset(); // also the time: "No end" counts for one link only
  showLength();
  showTime();
  showStage("asking");
  $("address").focus();
}

// --- Copying ---

async function copyWith(button, shortUrl) {
  const isCopied = await copyText(shortUrl);
  button.textContent = isCopied ? "Copied" : "Not copied";
  announce(isCopied ? "Copied" : "Your browser blocked the copy. Select the link and copy it.");
  clearTimeout(button.timer);
  button.timer = setTimeout(() => (button.textContent = isCopied && button.id === "copy" ? "Copy again" : "Copy"), 2000);
  if (button.id === "copy") $("copy-problem").hidden = isCopied;
}

// The page shows links without "https://". Whoever copies one by hand still gets all of it.
document.addEventListener("copy", (event) => {
  const { link } = event.target.closest?.("[data-link]")?.dataset ?? {};
  if (!link) return;
  event.clipboardData.setData("text/plain", link);
  event.preventDefault();
});

// --- QR codes ---

/** Draws the code of an address. Gives false when no code can hold that much. */
function drawCode(canvas, url, paper, ink, scaleFor) {
  // Long addresses get less error correction: that makes the modules larger and easier to scan.
  const code = qrcode(0, url.length > 300 ? "L" : "M");
  try {
    code.addData(url);
    code.make();
  } catch {
    return false;
  }
  const modules = code.getModuleCount();
  const scale = scaleFor(modules);
  canvas.width = canvas.height = (modules + 2 * QUIET_ZONE) * scale;
  const pen = canvas.getContext("2d");
  pen.fillStyle = paper;
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = ink;
  for (let row = 0; row < modules; row++) {
    for (let column = 0; column < modules; column++) {
      if (code.isDark(row, column)) {
        pen.fillRect((column + QUIET_ZONE) * scale, (row + QUIET_ZONE) * scale, scale, scale);
      }
    }
  }
  return true;
}

/** The QR code of an address, what it holds, and the download. */
function codeOf(url) {
  const ratio = window.devicePixelRatio;
  const canvas = create("canvas");
  // A code with many modules gets more room, up to the width of the popup.
  const isDrawn = drawCode(canvas, url, "#f4f0e2", "#15130c", (modules) =>
    Math.max(qrScale(modules, 148 * ratio), Math.min(Math.round(3 * ratio), qrScale(modules, 348 * ratio)))
  );
  if (!isDrawn) return [create("p", { className: "hint", textContent: "This address is too long for a QR code." })];

  canvas.style.width = `${canvas.width / ratio}px`;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `QR code for ${new URL(url).hostname}`);
  const download = create("button", { type: "button", className: "button", textContent: "Download", onclick: () => downloadCode(url) });
  const words = create("p", { textContent: "Holds the original address, not the short link." });
  return [canvas, create("div", {}, create("b", { textContent: "QR code" }), words, download)];
}

function downloadCode(url) {
  const canvas = create("canvas");
  drawCode(canvas, url, "#fff", "#000", (modules) => qrScale(modules, 1024));
  create("a", { href: canvas.toDataURL("image/png"), download: qrFileName(url) }).click();
}

// --- History ---

/** Changes the saved history and gives it back. One change waits for the other, so that no link gets lost. */
const changeHistory = (change) =>
  navigator.locks.request("history", async () => {
    const linkHistory = change((await api.storage.local.get("linkHistory")).linkHistory ?? []);
    await api.storage.local.set({ linkHistory });
    return linkHistory;
  });

async function remember(link) {
  await changeHistory((history) => addToHistory(history, link, Date.now()));
  if (!$("history-view").hidden) void showHistory();
}

/** How long a link still works: a length of tape, and the same in words. */
function timeLeftOf(link, ...more) {
  const bar = createHidden("span", { className: "bar" });
  const words = create("b");
  const element = create("p", { className: "life" }, bar, words, " ", ...more);
  element.update = () => {
    const now = Date.now();
    bar.style.setProperty("--share", shareLeft(link, now));
    words.textContent = timeLeft(link, now);
  };
  element.update();
  return element;
}

function historyItem(link, i) {
  const name = linkText(link.shortUrl);
  const copy = create("button", { type: "button", textContent: "Copy" });
  copy.setAttribute("aria-label", `Copy ${name}`);
  copy.onclick = () => copyWith(copy, link.shortUrl);

  const code = create("div", { className: "code", id: `code-${i}`, hidden: true });
  const show = create("button", { type: "button", textContent: "QR code" });
  show.setAttribute("aria-label", `QR code for ${name}`);
  show.setAttribute("aria-controls", code.id);
  show.setAttribute("aria-expanded", "false");
  show.onclick = () => {
    code.hidden = !code.hidden;
    show.setAttribute("aria-expanded", String(!code.hidden));
    if (!code.firstChild) code.append(...codeOf(checkAddress(link.originalUrl).url ?? link.originalUrl));
  };

  const end = create("button", { type: "button", textContent: "End" });
  end.setAttribute("aria-label", `End ${name}`);
  const text = "This link stops working right away. You can't bring it back.";
  const sure = askFirst(end, { id: `sure-${i}`, text, word: "End link", change: (go) => endLink(item, go) });
  sure.append(create("p", { className: "problem", hidden: true }));

  const item = create(
    "li",
    {},
    create("div", { className: "link-row" }, create("span", { className: "link" }, ...breakable(name)), copy, show),
    create("p", { className: "original", textContent: link.originalUrl, title: link.originalUrl }),
    timeLeftOf(link, end),
    sure,
    code
  );
  item.querySelector(".link").dataset.link = link.shortUrl;
  item.link = link;
  return item;
}

/** Ends a link on the server. It leaves the list only when the server has confirmed that. */
async function endLink(item, go) {
  const { shortUrl } = item.link;
  const problem = item.querySelector(".problem");
  const word = go.textContent;
  if (go.ariaDisabled) return;
  go.ariaDisabled = "true"; // and not `disabled`, which would take the focus away
  go.textContent = "Ending…";
  problem.hidden = true;
  const answer = await ask(await loadSettings(), "links/revoke", { code: shortUrl.split("/").pop() }, readEndAnswer);
  go.ariaDisabled = null;
  go.textContent = word;
  if (answer.problem) {
    problem.textContent = answer.problem.text;
    problem.hidden = false;
    announce(problem.textContent, { urgent: true });
    return;
  }
  await changeHistory((history) => history.filter((link) => link.shortUrl !== shortUrl));
  drop(item);
  announce(`${linkText(shortUrl)} has ended`);
}

/** Takes a link that has ended out of the list. */
function drop(item) {
  if (item.contains(document.activeElement)) $("show-history").focus();
  item.remove();
  $("empty").hidden = $("links").childElementCount > 0;
}

async function showHistory() {
  const links = await changeHistory((history) => workingLinks(history, Date.now()));
  $("links").replaceChildren(...links.map(historyItem));
  $("empty").hidden = links.length > 0;
}

function dropExpired() {
  for (const item of [...$("links").children]) {
    if (workingLinks([item.link], Date.now()).length === 0) drop(item);
  }
}

// --- Start ---

document.body.classList.toggle("window", given !== null);
buildRuler();
makeSlider($("ruler"));
showTime();
showLength();

$("show-new").onclick = () => {
  showView("new");
  if (!$("result").hidden) startAgain();
};
$("show-history").onclick = () => showView("history");
for (const button of document.querySelectorAll(".open-settings")) {
  button.onclick = async () => {
    await api.runtime.openOptionsPage();
    if (given === null) window.close(); // Firefox leaves the popup open on top of the settings
  };
}

$("form").onsubmit = (event) => {
  event.preventDefault();
  void shorten();
};
// The first click selects the whole address, so that a paste replaces it. The next one puts the cursor into it.
let isUntouched = true;
$("address").onmousedown = (event) => {
  if (!isUntouched) return;
  event.preventDefault(); // or the browser puts the cursor there, after every event of this click
  startTyping();
  isUntouched = false;
};
$("address").onblur = () => (isUntouched = true);
$("address").oninput = () => {
  isUntouched = false;
  showLength();
  showProblem("address");
};
$("ask").oninput = () => {
  showTime();
  announce($("end").textContent || $("expiry-problem").textContent);
};
$("again").onclick = startAgain;

setInterval(() => {
  showEnd();
  showWait();
  dropExpired();
  for (const element of document.querySelectorAll(".life")) element.update();
}, 1000);

// The setup can end while the popup is open, and somebody can save another key.
api.storage.onChanged.addListener(async (_changes, area) => {
  if (area !== "sync") return;
  const isFirst = $("form").hidden;
  showSettings(await loadSettings());
  if (isFirst && !$("form").hidden) startTyping();
});

const [settings, clicked, [tab]] = await Promise.all([
  loadSettings(),
  api.runtime.sendMessage("clicked-address").catch(() => null),
  api.tabs.query({ active: true, currentWindow: true }),
]);
showSettings(settings);

// From the right-click menu, from the small window that stands in for the popup, or from the tab.
const address = clicked ?? given ?? tab?.url ?? "";
if (isWebAddress(address)) $("address").value = withoutLogin(address);
showLength();

function startTyping() {
  // Backwards and before the focus: a browser scrolls to the end of the selection when the field gets the focus.
  // The start of an address says where it goes.
  $("address").setSelectionRange(0, $("address").value.length, "backward");
  $("address").focus();
}
startTyping();
void continueSetup(settings.apiKey);
// Firefox loads the popup before it shows it, and can lose the focus on the way.
addEventListener("focus", () => document.activeElement === document.body && startTyping(), { once: true });
