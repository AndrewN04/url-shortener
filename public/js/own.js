// "Set up your own.": the tape measure comes together while the visitor reads, one part for each step.
// The scrolling turns the object and brings each part close to its place. The last bit is a fall with a time of its own,
// because one notch of a wheel would stop it halfway.
import { clamp, mix, places, pose } from "./pose.js";

const own = document.querySelector("#own"), steps = own.querySelectorAll(".steps > li");
const bench = own.querySelector(".bench"), [still, canvas, ...numbers] = bench.children;

// --- What moves by itself, from where it is to 0 or 1 ---
const fall = (t) => t ** 2.4; // slow, then faster until it hits
const lift = (t) => 1 - (1 - t) ** 3;
const pull = (t) => t ** 3 * (t * (t * 6 - 15) + 10); // a hand pulls the blade
// The back, the reel, the front, the button, the hook, and then the blade: the step, and the milliseconds of the fall and of the pause before it
const movers = [[1, 260, 0], [2, 200, 90], [3, 230, 90], [4, 190, 90], [4, 170, 40], [6, 1000, 0]].map(([step, long, pause]) => ({ step, long, pause }));
const blade = movers[5], SHAKE = 600; // milliseconds until the object rests after a hit

/** One thing after the other: a part falls only when the one before it is home, and leaves only when the one after it is gone. */
function move(p, now) {
  movers.forEach((m, i) => {
    const goal = +(p >= m.step), before = movers[i - 1];
    if (goal === m.goal || (goal ? before && (before.now < 1 || now < before.since + before.time + m.pause) : movers[i + 1]?.now)) return;
    Object.assign(m, { goal, from: m.now, since: now, time: goal ? m.long : 260, curve: m !== blade ? (goal ? fall : lift) : goal ? pull : fall }); // the blade snaps back
  });
  for (const m of movers) m.now = mix(m.from, m.goal, m.curve(clamp((now - m.since) / m.time)));
  return movers.some((m) => now < m.since + m.time + SHAKE);
}
/** How the parts at home answer. What hits them from the front pushes them back, and they fall back onto their foot. */
function answer(now) {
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
/** From 0 to 6, as in pose.js, at this place of the page. */
function progress(y) {
  const build = bench.parentElement, size = bench.offsetHeight, { top, marginBottom } = getComputedStyle(bench);
  const above = getComputedStyle(build).display === "grid" ? 0 : size; // on a phone the object stands above the steps, and not beside them
  const reaches = (element, share, edge = "top") => element.getBoundingClientRect()[edge] + scrollY - above - (innerHeight - above) * share; // when it comes to this height of the window
  const first = reaches(steps[0], 0.27), four = reaches(steps[2], 0.42, "bottom"); // the last step stands still at the end, so it has no place of its own
  const leaves = build.getBoundingClientRect().bottom + scrollY - size - parseFloat(marginBottom) - parseFloat(top), turned = (four + leaves) / 2; // halfway to where the object leaves with the page
  const marks = [first - 225, first, reaches(steps[1], 0.42), reaches(steps[2], 0.42), four, turned, turned + 20], i = marks.findIndex((mark) => y < mark);
  return i < 0 ? 6 : i && i - 1 + (y - marks[i - 1]) / (marks[i] - marks[i - 1]);
}
/** Where the object may stand on the canvas: at the steps in the place of the still picture, and at the end with its blade across the page, as far as there is room for it below the words. */
function areas() {
  const { offsetLeft: x, offsetTop: y } = still, { clientWidth: w, clientHeight: h } = canvas, { paddingLeft, paddingRight, top } = getComputedStyle(bench);
  const step = steps[3], { offsetTop, offsetHeight } = step.lastElementChild, words = parseFloat(getComputedStyle(step).top) - parseFloat(top) + offsetTop + offsetHeight; // where they end while the step stands still
  const right = w - parseFloat(paddingRight), foot = h - Math.max(28, h * 0.06), longest = (foot - words - 16) / 0.19; // the hook is 0.19 times as high as the object with its blade is long
  return { area: [x, y, x + still.offsetWidth, y + still.offsetHeight], last: [Math.min(x, Math.max(parseFloat(paddingLeft), right - longest)), h * 0.1, right, foot] };
}

// --- Drawing, only when something has changed ---
let scene, y, last, frame, visible = false;
function draw(now) {
  if (Math.abs(scrollY - y) > innerHeight) settle(); // a jump, for example with the End key
  y += (scrollY - y) * (1 - Math.exp(-Math.min(now - last, 50) / 60)); // follows the page in about 0.2 s, because the page can jump with each notch of a wheel
  if (Math.abs(scrollY - y) < 0.5) y = scrollY;
  last = now;
  const p = progress(y), moving = move(p, now), home = movers.map((m) => m.now), button = movers[3];
  const press = blade.now && !blade.goal ? 1 : home[3] === 1 ? Math.exp((button.since + button.time - now) / 70) : 0; // down when it lands, and while the blade snaps back
  scene.draw(pose({ p, home, shake: answer(now), press, ...areas() }));
  places(p, home).forEach((place, i) => {
    const [x, y] = scene.point(place);
    Object.assign(numbers[i].style, { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`, opacity: clamp(1 - home[i] * 3) });
  });
  frame = visible && (moving || y !== scrollY) ? requestAnimationFrame(draw) : 0;
}
function wake() {
  if (!scene || !visible || frame || !canvas.clientWidth) return; // on paper the picture stands there, and the canvas has no size
  last = performance.now();
  frame = requestAnimationFrame(draw);
}
/** Everything as it is at this place of the page, without a motion: for somebody who comes from below, or after a reload. */
function settle() {
  const p = progress((y = scrollY));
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
}).observe(bench);
async function start() {
  const { open } = await import("./3d.js");
  if (!(scene = await open(canvas))) return; // no WebGL 2: the picture stays
  settle();
  draw((last = performance.now()));
  bench.classList.add("live");
}
const near = new IntersectionObserver(([{ isIntersecting }]) => {
  if (!isIntersecting) return;
  near.disconnect();
  void start();
}, { rootMargin: "200%" });
if (canvas.clientWidth) near.observe(bench); // an old browser does not know the rules for it, and keeps the picture too
addEventListener("scroll", wake, { passive: true });
new ResizeObserver(wake).observe(own);

// --- The light on the last line: 0 when the footer comes into the window, 1 at the end of the page ---
const maker = document.querySelector(".maker"), footer = maker.closest("footer");
addEventListener("scroll", () => {
  const left = document.documentElement.scrollHeight - innerHeight - scrollY;
  maker.style.setProperty("--light", clamp(1 - left / footer.offsetHeight).toFixed(3));
}, { passive: true });
