// The visitor pulls the blade of a tape measure. Everything comes from one number, `length`: how many days are out.
const HOUR = 1 / 24;
const WEEK = 7;
const LAST = 30; // the last day of the scale, before "No end"

const section = document.querySelector(".last");
const [canvas, when, hint, grip, press, hold, slider, times, life, over, status] =
  ["canvas", ".when", ".hint", ".grip", ".press", ".hold", "input", ".times", ".life", ".over", ".unseen"].map((name) => section.querySelector(name));
const sides = [...life.children]; // until the end, after the end
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));

let near = false; // less than two windows away
let scene;
let size; // where the scale and the texts stand, in CSS pixels
let length = HOUR;
let height = 1; // of the eye: 1 when the object comes into the window, 0 when it leaves
let mine = false; // the visitor has taken the blade. Before that, the scrolling pulls it
let black = 0; // 1 when the black below the scale is at its place. The scrolling pulls it there
let hand; // { x, before } while somebody holds the blade
let run; // { from, to, start, time, down, bump, wave } while it moves by itself

/** Back to the style sheet, where the blade is at 7 days. */
function plain() {
  for (const part of [over, life, ...sides]) part.removeAttribute("style");
}

function measure() {
  plain();
  life.style.minHeight = `${life.offsetHeight}px`; // the texts have the most lines here, so the page below never moves
  const [left, right] = sides.map((side) => side.offsetLeft);
  const [narrow, other] = sides.map((side) => side.offsetWidth);
  // The font goes evenly from 50 to 100 % and from 100 to 150 %
  const widths = sides.map((side) => [0, 0.5, 1].map((wide) => {
    side.style.cssText = `--wide: ${wide}; --large: 1`;
    return side.firstElementChild.offsetWidth;
  }));
  const [page, scale, blade] = [canvas, times, hold].map((part) => part.getBoundingClientRect());
  const [mouth, zero, day, gap] = [blade.left - page.left, scale.left - page.left, scale.width / LAST, (right - left - narrow) / 2];
  const least = right - gap;
  const most = Math.max(least, page.width - Math.max(other, widths[1][0]) - 2 * gap);
  size = { mouth, zero, day, gap, left, least, most, widths, width: page.width, cm: page.height / 9.3, out: (page.width - mouth) / day };
  if (length > LAST + 0.5) length = size.out;
}

/** Full hours, then full days, then no end. */
function timeOf(length) {
  const hours = Math.max(1, Math.round(length * 24));
  const days = length > LAST + 0.5 ? Infinity : hours < 24 ? hours / 24 : Math.round(length);
  const [number, word] = days === Infinity ? ["No", "end"] : days < 1 ? [hours, "hour"] : [days, "day"];
  return { days, number, word: number > 1 ? `${word}s` : word };
}

const formats = [{ weekday: "long" }, { month: "long", day: "numeric" }, { hour: "numeric", minute: "2-digit" }]
  .map((options) => new Intl.DateTimeFormat("en", options));
/** When a link made now ends, on the visitor's clock. At most in 30 days, so without a year. */
function endOf(days) {
  if (days === Infinity) return ["Works until", "its maker", "ends it."];
  const end = Date.now() + Math.round(days * 86_400_000);
  const [weekday, date, clock] = formats.map((format) => format.format(end).replace("\u202f", "\u00a0"));
  return ["Stops working", `${weekday},`, date, `at ${clock}.`];
}

let said;
function say({ days }) {
  const [start, ...parts] = endOf(days);
  if (parts.join() === said) return;
  said = parts.join();
  const large = document.createElement("b");
  for (const part of parts) large.append(Object.assign(document.createElement("span"), { textContent: part }), " ");
  when.replaceChildren(`${start} `, large);
}

let told;
/** For the keyboard and screen readers, which get the goal while the blade still runs. */
function tell({ days, number, word }) {
  if (days === told) return;
  told = days;
  slider.value = Math.min(LAST + 1, Math.round(days)); // 0 is the hours
  slider.ariaValueText = `${number} ${word}. ${endOf(days).join(" ")}`;
  for (const button of times.querySelectorAll("button")) button.ariaPressed = Number(button.value) === days;
}

/** A heading fills its side with wider letters, then with larger ones. */
function fill(side, room, [narrow, middle, wide]) {
  const x = room < middle ? (room - narrow) / (middle - narrow) : 1 + (room - middle) / (wide - middle);
  side.style.cssText = `width: ${room}px; --wide: ${clamp(x / 2)}; --large: ${Math.max(1, room / wide)}`;
}

function show() {
  const { mouth, zero, day, gap, left, least, most, widths, width, cm, out } = size;
  const time = timeOf(length);
  const end = zero + length * day + (run?.bump ?? 0);
  scene.draw({
    mirror: true,
    camera: { straight: true, at: [4 + 10 * clamp(length / LAST), -62, 7 + 15 * height], to: [0, -1.42, 0], scale: cm, pin: [mouth, 8.1 * cm] },
    blade: { days: LAST, day: day / cm, length: (end - zero) / cm, wave: run?.wave ?? 0 },
    parts: { button: { down: run?.down ?? 0 } },
    dial: time,
  });
  say(time);
  if (!run) tell(time);
  const middle = clamp(end, least, most);
  const gone = (width - middle) * clamp((length - LAST) / (out - LAST)); // with the hook, "After the end" leaves the page
  fill(sides[0], middle + gone - gap - left, widths[0]);
  fill(sides[1], width - middle - 2 * gap, widths[1]);
  if (!mine) black = length / WEEK;
  over.style.cssText = `--x: ${end}px; --y: ${zero + (middle - zero) * black + gone}px`;
  grip.style.transform = `translateX(${Math.min(end + 26, width - 26)}px)`; // without an end it stays at the edge of the page
  hold.style.width = `${end - mouth + 52}px`;
}

function scrolled() {
  const { bottom } = canvas.getBoundingClientRect();
  return { days: Math.round(WEEK * clamp((innerHeight - bottom) / (innerHeight * 0.3))) || HOUR, height: clamp(bottom / innerHeight) };
}

let waiting;
let last = 0;
function frame(now) {
  waiting = false;
  const soft = 1 - Math.exp(-Math.min(20, now - last) / 60); // 0.2 s for a jump of the page
  last = now;
  const goal = scrolled();
  height += (goal.height - height) * soft;
  if (mine) black += (1 - black) * soft;
  let rest = Math.abs(goal.height - height) < 0.002 && !(mine && black < 0.999);
  if (run) {
    const { from, to, start, time } = run;
    const t = clamp((now - start) / time);
    const late = Math.max(0, now - start - time);
    const way = to > from ? 1 - (1 - t ** 1.6) ** 3 : t ** 1.8; // by hand or by spring
    length = from + (to - from) * way;
    run.bump = to < from && late < 120 ? Math.min(4, (size.day * (from - to)) / 20) * Math.sin((Math.PI * late) / 120) : 0;
    run.down = from - to > 1 && t < 1 ? 1 : 0;
    run.wave = 0.2 * clamp(Math.abs(to - from) / 15) * clamp(to / 15) * Math.sin(late / 17) * (1 - clamp(late / 400)) ** 2; // the free end shakes
    if (late > 400) run = undefined;
    rest = false;
  } else if (!mine) {
    length += (goal.days - length) * soft;
    if (Math.abs(goal.days - length) * size.day < 0.1) length = goal.days;
    else rest = false;
  }
  show();
  if (!rest) ask();
}
function ask() {
  if (waiting || !near) return;
  waiting = true;
  requestAnimationFrame(frame);
}

/** The blade runs to a time by itself. */
function go(days) {
  mine = hint.hidden = true;
  const to = Math.min(days, size.out);
  run = { from: length, to, start: performance.now(), time: 300 * Math.sqrt(Math.max(12, Math.abs(to - length) * size.day) / 200) };
  tell(timeOf(to));
  ask();
}

/** Like teeth: the blade likes full days, so it fits the number on the dial. */
const teeth = (x) => (x < 1 ? x : Math.round(x) + 2 * (x - Math.round(x)) * Math.abs(x - Math.round(x)));

function start() {
  for (const days of [HOUR, 1, WEEK, LAST, Infinity]) {
    const label = times.querySelector("b"); // the next one
    const button = Object.assign(document.createElement("button"), { type: "button", value: days, textContent: label.textContent });
    button.addEventListener("click", () => {
      go(days);
      status.textContent = endOf(days).join(" ");
    });
    label.replaceWith(button);
  }
  press.addEventListener("click", () => go(HOUR));
  slider.addEventListener("input", () => go(slider.value > LAST ? Infinity : Number(slider.value) || HOUR));

  hold.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button) return;
    event.preventDefault();
    hold.setPointerCapture(event.pointerId);
    slider.focus({ preventScroll: true, focusVisible: false }); // the arrow keys go on from here
    mine = hint.hidden = true;
    run = undefined;
    hand = { x: event.clientX - length * size.day, before: length };
  });
  hold.addEventListener("pointermove", (event) => {
    if (!hand) return;
    length = teeth(clamp((event.clientX - hand.x) / size.day, HOUR, size.out));
    ask();
  });
  const letGo = (length) => {
    if (hand) go(timeOf(length).days);
    hand = undefined;
  };
  hold.addEventListener("pointerup", () => letGo(length));
  hold.addEventListener("pointercancel", () => letGo(hand?.before)); // the finger scrolls the page

  section.classList.add("on");
  ({ days: length, height } = scrolled());
  const fit = () => {
    measure();
    show();
  };
  fit();
  addEventListener("resize", fit);
  addEventListener("scroll", ask, { passive: true });
  setInterval(() => { // the clock goes on
    if (document.activeElement !== slider) told = undefined; // it would be read aloud
    if (near) show();
  }, 10_000);
  addEventListener("beforeprint", () => { // paper has the still picture
    run = undefined;
    length = WEEK;
    show();
    plain();
  });
  addEventListener("afterprint", fit);
}

await new Promise((begin) => {
  new IntersectionObserver(([{ isIntersecting }]) => {
    near = isIntersecting;
    if (near) begin();
  }, { rootMargin: "200%" }).observe(canvas);
  addEventListener("keydown", ({ key }) => key === "Tab" && begin()); // so that Tab finds the controls
});
const engine = await import("./3d.js");
scene = await engine.open(canvas);
if (scene) start();
