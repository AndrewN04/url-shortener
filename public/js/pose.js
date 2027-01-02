// What the object looks like at each moment of the way through the steps, p:
// 0 all parts apart, 1 to 4 that part is home, 5 turned to the front, 6 the blade may come out.
const LINK = "go.example.com/hT7mK2pQx9Rb", LONG = LINK.length / 2 + 0.175; // centimetres of blade: half of one for each character
const AXIS = -2.35, FAR = 72; // the middle of the case, where the object turns, and the way from there to the camera

// In centimetres: the middle of each part, half of its size, its number seen from there, and then how far from home it floats at each step
const PARTS = {
  back: [[AXIS, 1.2, 3.5], [3.5, 0.83, 3.5], [0, 0, -5], [0, 3.6, 3.2], [0, 0.6, 1.9]],
  reel: [[AXIS, 0.72, 3.5], [2.62, 1.08, 2.62], [0, 0, -3.9], [0, -2.3, 1.9], [0, -2.9, 0.9], [0, -2.2, 0]],
  front: [[AXIS, -0.8, 3.5], [3.5, 1.2, 3.5], [0, 0, -5.1], [0, -8, 0.4], [0, -8, 0.3], [0, -6.2, 0.2], [0, -2.4, 0]],
  button: [[-1.42, 0, 6.9], [0.88, 0.7, 0.45], [-2.48, 0, 0], [0, -3.6, 4.6], [0, -2.6, 4], [0, -1.2, 3.6], [0, 0, 3.2], [0, 0, 1.5]],
  blade: [[-1.3, -1.42, 1.575], [1.75, 0.55, 1.3], [0.5, 0, -2.275], [-1.6, -11, 0], [-2, -10.5, 0], [-3, -8.4, 0], [-5, -3, 0], [-4.6, 0, 0]],
};
const parts = Object.entries(PARTS);

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => (a.map ? a.map((v, i) => mix(v, b[i], t)) : a + (b - a) * t);
const add = (a, b, times = 1) => a.map((v, i) => v + b[i] * times);
/** The value at p, from a list with one value for each step. */
const at = (p, ...list) => {
  const i = Math.min(p | 0, list.length - 1), t = p % 1;
  return mix(list[i], list[i + 1] ?? list[i], t * t * (3 - 2 * t));
};
const end = (p) => at(p, 0, 0, 0, 0, 0, 1);

/** The middle of a part, as long as it is not home. */
const float = ([middle, , , ...way], p, home) => add(middle, at(p, ...way), 1 - home);
/** Where the number of each part stands. */
export const places = (p, home) => parts.map(([, part], i) => add(float(part, p, home[i]), part[2]));

/** A camera that looks straight ahead and holds all parts in `area`, a part of the canvas: [left, top, right, bottom]. */
function hold(p, area, yaw, height) {
  const turn = (yaw * Math.PI) / 180, eye = mix(-3, -9.5, end(p)), from = [1e9, 1e9], to = [-1e9, -1e9];
  const reach = (place, size) => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) {
      const [x, y, z] = add(place, [a * size[0], b * size[1], c * size[2]]), u = x - AXIS, near = FAR / (FAR + u * Math.sin(turn) + y * Math.cos(turn));
      [(AXIS + u * Math.cos(turn) - y * Math.sin(turn) - eye) * near, (height - z) * near].forEach((v, i) => { from[i] = Math.min(from[i], v); to[i] = Math.max(to[i], v); });
    }
  };
  // It follows the scrolling alone. When a part falls, the camera stays calm and comes closer after that.
  parts.forEach(([, part], i) => {
    const gone = at(clamp((p - Math.min(i + 1, 4)) * 1.6), 0, 1), middle = float(part, p, gone);
    reach(middle, part[1]);
    reach(add(middle, part[2], 1 - gone), [0.5 * (1 - gone), 0, 0.75 * (1 - gone)]);
  });
  reach([mix(-0.5, -LONG / 2 - 0.5, end(p)), -1.5, 1.6], [mix(0.5, LONG / 2 + 0.5, end(p)), 0.2, 1.2]);
  const scale = Math.min((area[2] - area[0]) / (to[0] - from[0]), (area[3] - area[1]) / (to[1] - from[1]));
  // in the middle of its area, and at the end in its lower right corner
  const pin = [0, 1].map((i) => mix((area[i] + area[i + 2] - scale * (from[i] + to[i])) / 2, area[i + 2] - scale * to[i], end(p)));
  return { straight: true, at: [eye, -FAR, height], to: [eye, 0, height], scale, pin };
}

/**
 * The view for the 3D script. home: how far each part is home, 0 to 1, and as the last one how far the blade is out. shake: how the parts at home
 * answer a hit, in centimetres and degrees. area and last: where the object may stand on the canvas, at the steps and at the end.
 */
export function pose({ p, home, shake, press, area, last }) {
  const yaw = at(p, -50, -47, -43, -39, -31, 0), out = home[5], days = Math.max(1, Math.round(7 * out)), view = {};
  parts.forEach(([name, part], i) => {
    // all that is home tips as one piece around the edge that it stands on
    const tip = (shake.tip * home[i] * Math.PI) / 180, [, y, z] = add(part[0], [0, -2, 0]);
    const lean = [0, y * (Math.cos(tip) - 1) - z * Math.sin(tip), y * Math.sin(tip) + z * (Math.cos(tip) - 1)];
    view[name] = { at: add(add(add(float(part, p, home[i]), part[0], -1), shake.at, home[i]), lean), turn: [shake.tip * home[i], 0, 0] };
  });
  view.dial = view.front;
  view.button.down = press;
  view.blade.turn = [0, 0, 34 * (1 - home[4])]; // turned to the visitor, so that it can be seen what it is
  return {
    camera: hold(p, mix(area, last, end(p)), yaw, at(p, 30, 29, 28, 27, 26, 15.5)),
    object: { turn: [0, shake.roll, yaw], pivot: [AXIS, 0, 0] },
    shadow: 0.35 * home[0] + 0.2 * home[1] + 0.45 * home[2],
    parts: view,
    reel: { tape: 0.92, turn: at(p, -30, -5, 20) },
    blade: { length: mix(1.06 * (1 - home[4]), LONG, out), text: LINK },
    dial: out ? { number: days, word: days > 1 ? "days" : "day" } : home[2] === 1 ? { number: "go.", word: "example.com" } : {},
  };
}
