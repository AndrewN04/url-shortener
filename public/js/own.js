// "Set up your own.": the tape measure comes together while the visitor reads, one part for each step.
// The scrolling turns the object and brings each part close to its place. The last bit is a fall with a time of its own,
// because one notch of a wheel would stop it halfway. In a wide window one object stands beside all steps. In a narrow one each step has its
// own picture with its own canvas: Safari on the iPhone loses a picture now and then when it is copied from one canvas to another.
import { clamp, mix, places, pose } from "./pose.js";

const own = document.querySelector("#own"), build = own.querySelector(".build"), steps = own.querySelectorAll(".steps > li");
const bench = own.querySelector(".bench"), still = bench.querySelector("img"), canvas = bench.querySelector("canvas");

// --- What moves by itself, from where it is to 0 or 1 ---
const fall = (t) => t ** 2.4; // slow, then faster until it hits
const lift = (t) => 1 - (1 - t) ** 3;
const pull = (t) => t ** 3 * (t * (t * 6 - 15) + 10); // a hand pulls the blade
// The back, the reel, the front, the button, the hook, and then the blade: the step, and the milliseconds of the fall and of the pause before it
const makeMovers = () => [[1, 260, 0], [2, 200, 90], [3, 230, 90], [4, 190, 90], [4, 170, 40], [6, 1000, 0]].map(([step, long, pause]) => ({ step, long, pause }));
const BLADE = 5, SHAKE = 600; // the last mover, and the milliseconds until the object rests after a hit

/** One thing after the other: a part falls only when the one before it is home, and leaves only when the one after it is gone. */
function move(movers, p, now) {
  movers.forEach((m, i) => {
    const goal = +(p >= m.step), before = movers[i - 1];
    if (goal === m.goal || (goal ? before && (before.now < 1 || now < before.since + before.time + m.pause) : movers[i + 1]?.now)) return;
    Object.assign(m, { goal, from: m.now, since: now, time: goal ? m.long : 260, curve: i !== BLADE ? (goal ? fall : lift) : goal ? pull : fall }); // the blade snaps back
  });
  for (const m of movers) m.now = mix(m.from, m.goal, m.curve(clamp((now - m.since) / m.time)));
  return movers.some((m) => now < m.since + m.time + SHAKE);
}
/** How the parts at home answer. What hits them from the front pushes them back, and they fall back onto their foot. */
function answer(movers, now) {
  const swing = (i, size, time) => {
    const { goal, since, time: long } = movers[i], t = now - since - long;
    return goal === +(i < 5) && t >= 0 && t < SHAKE ? size * Math.exp(-t / 75) * Math.sin((Math.PI * t) / time) : 0;
  };
  return {
    at: [swing(4, 0.14, 70) + swing(5, 0.26, 110), swing(1, 0.12, 80) + swing(2, 0.2, 90), Math.abs(swing(0, 0.16, 90)) - swing(3, 0.05, 60)],
    tip: swing(0, 1.8, 110) - swing(1, 1.2, 120) - Math.abs(swing(2, 2.2, 130)),
    roll: Math.abs(swing(5, 1.5, 150)),
  };
}

// --- The way through the steps ---
/** From 0 to 6, as in pose.js, at this place of the page, beside the steps. */
function beside(y) {
  const size = bench.offsetHeight, { top, marginBottom } = getComputedStyle(bench);
  const reaches = (element, share, edge = "top") => element.getBoundingClientRect()[edge] + scrollY - innerHeight * share; // when it comes to this height of the window
  const first = reaches(steps[0], 0.27), four = reaches(steps[2], 0.42, "bottom"); // the last step stands still at the end, so it has no place of its own
  const leaves = build.getBoundingClientRect().bottom + scrollY - size - parseFloat(marginBottom) - parseFloat(top), turned = (four + leaves) / 2; // halfway to where the object leaves with the page
  const marks = [first - 225, first, reaches(steps[1], 0.42), reaches(steps[2], 0.42), four, turned, turned + 20], i = marks.findIndex((mark) => y < mark);
  return i < 0 ? 6 : i && i - 1 + (y - marks[i - 1]) / (marks[i] - marks[i - 1]);
}
/** The same for the picture below one step: its part comes home while it comes into the window, and the last one goes on to the end. */
function below(box, i, y) {
  const { top, height } = box.getBoundingClientRect(), way = 1 - (top + scrollY - y + height / 2) / innerHeight; // of its middle: 0 at the lower edge of the window, 1 at the upper one
  const marks = i < 3 ? [0, 0.34] : [0, 0.28, 0.42, 0.5];
  return i + marks.slice(1).reduce((p, mark, j) => p + clamp((way - marks[j]) / (mark - marks[j])), 0);
}
/** Where the object may stand on the canvas: beside the steps in the place of the still picture, and at the end with its blade across the page, as far as there is room for it below the words. */
function areasBeside() {
  const { offsetLeft: x, offsetTop: y } = still, { clientWidth: w, clientHeight: h } = canvas, { paddingLeft, paddingRight, top } = getComputedStyle(bench);
  const step = steps[3], { offsetTop, offsetHeight } = step.querySelector(".button"), words = parseFloat(getComputedStyle(step).top) - parseFloat(top) + offsetTop + offsetHeight; // where they end while the step stands still
  const right = w - parseFloat(paddingRight), foot = h - Math.max(28, h * 0.06), longest = (foot - words - 16) / 0.19; // the hook is 0.19 times as high as the object with its blade is long
  return { area: [x, y, x + still.offsetWidth, y + still.offsetHeight], last: [Math.min(x, Math.max(parseFloat(paddingLeft), right - longest)), h * 0.1, right, foot] };
}

/** In its own picture it has the whole room. */
function areasBelow(canvas) {
  const { clientWidth: w, clientHeight: h } = canvas, side = w * 0.055;
  return { area: [side, h * 0.06, w - side, h * 0.9], last: [side, h * 0.06, w - side, h * 0.88] };
}

// --- The pictures: the one beside all steps, and one below each step ---
const makePicture = (box, progress, areas) => ({ box, progress, areas, canvas: box.querySelector("canvas"), movers: makeMovers(), numbers: box.querySelectorAll("i") });
const wide = [makePicture(bench, beside, areasBeside)];
const narrow = [...steps].map((step, i) => {
  const box = step.querySelector(".part");
  return makePicture(box, (y) => below(box, i, y), areasBelow);
});
const pictures = () => (getComputedStyle(build).display === "grid" ? wide : narrow);

// --- Drawing, only when something has changed ---
let y, last, frame, visible = false;
function draw(now) {
  if (Math.abs(scrollY - y) > innerHeight) settle(); // a jump, for example with the End key
  y += (scrollY - y) * (1 - Math.exp(-Math.min(now - last, 50) / 60)); // follows the page in about 0.2 s, because the page can jump with each notch of a wheel
  if (Math.abs(scrollY - y) < 0.5) y = scrollY;
  last = now;
  let moving = false;
  for (const picture of pictures()) moving = paint(picture, now) || moving;
  frame = visible && (moving || y !== scrollY) ? requestAnimationFrame(draw) : 0;
}
function paint(picture, now) {
  const { box, canvas, movers, numbers, scene } = picture, { top, bottom } = box.getBoundingClientRect();
  if (!scene || !canvas.clientWidth) return false; // on paper the canvas has no size
  if (bottom < 0 || top > innerHeight) { // nobody sees it
    picture.p = undefined;
    return false;
  }
  const p = picture.progress(y);
  if (picture.p === undefined) rest(movers, p);
  const moving = move(movers, p, now);
  if (!moving && picture.p === p && !picture.moved) return false;
  Object.assign(picture, { p, moved: moving });
  const home = movers.map((m) => m.now), button = movers[3], blade = movers[BLADE];
  const press = blade.now && !blade.goal ? 1 : home[3] === 1 ? Math.exp((button.since + button.time - now) / 70) : 0; // down when it lands, and while the blade snaps back
  scene.draw(pose({ p, home, shake: answer(movers, now), press, ...picture.areas(canvas) }));
  places(p, home).forEach((place, i) => {
    const [x, y] = scene.point(place);
    Object.assign(numbers[i].style, { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`, opacity: clamp(1 - home[i] * 3) });
  });
  return moving;
}
function wake() {
  if (!visible || frame) return;
  last = performance.now();
  frame = requestAnimationFrame(draw);
}
/** Everything as it is at this place of the page, without a motion: for somebody who comes from below, or after a reload. */
function settle() {
  y = scrollY;
  for (const picture of [...wide, ...narrow]) picture.p = undefined;
}
function rest(movers, p) {
  for (const m of movers) {
    const now = +(p >= m.step);
    Object.assign(m, { now, from: now, goal: now, since: -1e4, time: 1, curve: fall });
  }
}

new IntersectionObserver(([{ isIntersecting }]) => {
  visible = isIntersecting;
  if (!visible) return;
  settle();
  wake();
}).observe(build);
/** Opens the pictures of this layout, one after the other. */
async function start() {
  const { open } = await import("./3d.js");
  for (const picture of pictures()) {
    if (picture.opened) continue;
    picture.opened = true;
    if (!(picture.scene = await open(picture.canvas))) { // no WebGL 2: the picture of all parts stays
      build.classList.add("flat");
      return;
    }
    picture.box.classList.add("live");
    wake();
  }
}
let begun = false;
const near = new IntersectionObserver(([{ isIntersecting }]) => {
  if (!isIntersecting) return;
  near.disconnect();
  begun = true;
  void start();
}, { rootMargin: "200%" });
if (pictures()[0].canvas.clientWidth) near.observe(build); // an old browser does not know the rules for it, and keeps the picture too
addEventListener("scroll", wake, { passive: true });
new ResizeObserver(() => {
  for (const picture of [...wide, ...narrow]) picture.p = undefined;
  if (begun) void start(); // the window may have the other layout now
  wake();
}).observe(own);

// --- The light on the last line: 0 when the footer comes into the window, 1 at the end of the page ---
const maker = document.querySelector(".maker"), footer = maker.closest("footer");
addEventListener("scroll", () => {
  const left = document.documentElement.scrollHeight - innerHeight - scrollY;
  maker.style.setProperty("--light", clamp(1 - left / footer.offsetHeight).toFixed(3));
}, { passive: true });
