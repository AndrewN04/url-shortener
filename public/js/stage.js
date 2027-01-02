// "How long is it?": a long address comes off its reel and snaps back to a short one. The place of the page moves it, forwards and backwards.
import { open } from "./reel.js";

const stage = document.querySelector(".stage"), question = stage.querySelector("h2"), pin = stage.querySelector(".pin");
const [long, short] = pin.querySelectorAll(".count"), number = long.querySelector("b");
const texts = [...pin.querySelectorAll(".measured code")].map((code) => code.textContent), [LONG, SHORT] = texts.map((text) => text.length);
const moves = matchMedia("screen and (scripting: enabled) and (min-height: 32rem)"); // as in site.css

// What happens where, in windows since the first tape began to go up: the blade starts, the light comes, all of it is out, it snaps back, the next tape comes
const RUN = 0.1, LIGHT = 0.74, OUT = 3.75, SNAP = 3.85, END = 4.6;
const FREE = 9; // characters of bare tape between the last letter and the reel
// The camera: its place (x, y, z), its lens, and how far from the right side of the window it looks. In a phone it stands close to a smaller reel
const WIDE = { size: [1440, 687], R: 28, thin: 2.6, hub: 12, dark: [3, 1, -6, 1130, 720], run: [0, 5, -1, 1130, 720], out: [-5.5, 5.8, 10, 1130, 720], short: [2, 4, -12, 1130, 680] };
const PHONE = { size: [390, 480], R: 18, thin: 1.4, hub: 7.5, dark: [23, 3, -28, 328, 5], run: [22.2, 6.3, -25.9, 328, 5], out: [20.5, 6.8, -22, 328, 15], short: [-0.7, 6, 13.6, 980, 280] };

const clamp = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, k) => a + (b - a) * k;
const mixAll = (a, b, k) => a.map((value, i) => mix(value, b[i], k));
const soft = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const snapped = (x) => 0.72 * x ** 2.55 + 0.28 * x ** 13.75; // --snap of site.css, as a formula

let draw; // paints one picture
let under; // the lower side of the question, in pixels
let at; // the place of the page, in windows. It follows the scrolling a little later
let snap = 0; // 0: the long address, 1: the short one
let near = 0; // the same for the camera, which takes more time
let hit = Infinity; // milliseconds since the tape snapped back
let out = 0; // characters of tape that are off the reel
let last = 0; // the time of the picture before
let asked = false;

function frame(now) {
  asked = false;
  const high = pin.offsetHeight, goal = -stage.getBoundingClientRect().top / high;
  if (goal < 0 || goal > END + 1) { // one of the two tapes covers everything
    at = undefined;
    if (goal < -2 || goal > END + 3) canvas.width = canvas.height = 1; // far away, it gives its memory back
    return;
  }
  const isFree = question.getBoundingClientRect().bottom + 40 < number.getBoundingClientRect().top;
  const step = last ? Math.min(50, now - last) : 16, back = (at ?? goal) >= SNAP, isFirst = at === undefined;
  last = now;
  if (isFirst) [at, snap, near, hit] = [goal, +back, +back, Infinity];
  at += (goal - at) * (1 - Math.exp(-step / 60));
  if (Math.abs(goal - at) * high < 0.3) at = goal;
  if (snap === 1 && back) hit += step;
  else [snap, hit] = [clamp(snap + (back ? step : -step) / 260), back ? 0 : Infinity];
  near += (back - near) * (1 - Math.exp(-step / 180));
  if (Math.abs(back - near) < 0.001) near = +back;

  const run = clamp((at - RUN) / (OUT - RUN)), s = snapped(snap), before = out;
  const bump = hit < 120 ? 0.35 * Math.sin((hit / 120) * Math.PI) : 0, swing = hit < 700 ? 0.8 * Math.exp(-hit / 150) * Math.sin(hit * 0.06) : 0;
  out = mix(run * (LONG + FREE), SHORT + FREE, s) - bump;
  const count = Math.floor(Math.min(out, mix(LONG, SHORT, s))), passed = isFirst ? 0 : Math.abs(out - before);

  number.dataset.now = count;
  pin.classList.toggle("open", isFree); // the question goes by first
  long.classList.toggle("on", snap < 1);
  long.classList.toggle("much", count >= 100);
  short.classList.toggle("on", snap === 1);

  under ??= parseFloat(getComputedStyle(question).top) + question.offsetHeight;
  const w = canvas.clientWidth, set = w < 640 ? PHONE : WIDE, k = Math.min(w / set.size[0], (high - under) / set.size[1]);
  const [x, y, z, lens, side] = mixAll(mixAll(set.dark, mixAll(set.run, set.out, run), soft(at)), set.short, near);
  const light = soft((at - LIGHT) / 0.36), fade = soft(at - END);
  draw({
    eye: [x, y, z], lens: lens * k, x: w - side * k, y: under - 15 * k,
    out, R: set.R - set.thin * out / (LONG + FREE), hub: set.hub, spun: out / (set.R - set.thin / 2), swing,
    blur: passed > 1.5 ? passed * 0.6 : 0,
    short: (out > 140 || snap > 0) + clamp(hit / 300) * (snap === 1), // the beginning of the tape changes while nobody sees it
    lamp: mix(-60, 20, light), power: mix(0.15, 1, light) * (1 - 0.6 * fade),
  });
  if (at !== goal || snap % 1 || near % 1 || hit < 700) ask();
  else last = 0;
}
function ask() {
  if (asked || !draw || !moves.matches) return;
  asked = true;
  requestAnimationFrame(frame);
}

function start() {
  void open(canvas, ...texts).then((made) => {
    draw = made;
    if (!draw) stage.classList.remove("moves");
    ask();
  });
}
const canvas = document.createElement("canvas");
canvas.setAttribute("aria-hidden", "true");
canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); draw = undefined; });
canvas.addEventListener("webglcontextrestored", start);
pin.prepend(canvas);
new IntersectionObserver((entries, observer) => {
  if (!entries.some((entry) => entry.isIntersecting)) return;
  observer.disconnect();
  const fonts = ['700 20px "Martian Mono"', "900 20px Anybody"].map((font) => document.fonts.load(font)); // the print on the tape needs them
  void Promise.allSettled(fonts).then(start);
}, { rootMargin: "25%" }).observe(question);

addEventListener("scroll", ask, { passive: true });
addEventListener("resize", () => { under = undefined; ask(); });
moves.addEventListener("change", ask);
