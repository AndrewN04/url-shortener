// The tape measure of the demo film as a real object, drawn with WebGL 2. Lengths are centimetres: x to the right, y away from the visitor, z up.
// x = 0 is the mouth of the case, where the blade comes out. The page is z = 0.
//   const scene = await open(canvas);   null when the browser cannot draw it
//   scene.draw({ camera: {…}, light: "page", parts: {…}, reel: {…}, blade: {…}, dial: {…} });
import { DATA, NAMED, SIZES } from "./parts.js";

const CH = 0.5; // one character
const BLADE = { y: -1.42, low: 0.5, high: 4.3 * CH, hollow: 0.17, thick: 0.028, under: 0.74 }; // the blade goes on under the hook
const MIDDLE = BLADE.low + BLADE.high / 2;
const REEL = { at: [-2.35, 0.785, 3.5], empty: 1.05, full: 2.62, winding: 0.085 };
const LEFT = -5.85; // the left side of the case
/** The middle of each part: it turns around this point. */
const CENTER = { front: [-2.35, -0.8, 3.5], back: [-2.35, 1.2, 3.5], reel: REEL.at, dial: [-2.35, -1.8, 4.98], button: [-1.42, 0, 6.9], blade: [0, BLADE.y, MIDDLE], hook: [0, 0, 0] };

// --- Vectors and matrices, by columns as in WebGL ---
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a) => scale(a, 1 / (Math.hypot(...a) || 1));
const frame = (x, y, z, at = [0, 0, 0]) => [...x, 0, ...y, 0, ...z, 0, ...at, 1];
const shift = (at) => frame([1, 0, 0], [0, 1, 0], [0, 0, 1], at);
const times = (a, b) => b.map((_, i) => { const c = i & 12, r = i & 3; return a[r] * b[c] + a[r + 4] * b[c + 1] + a[r + 8] * b[c + 2] + a[r + 12] * b[c + 3]; });
const apply = (m, p, w = 1) => [0, 1, 2].map((r) => m[r] * p[0] + m[r + 4] * p[1] + m[r + 8] * p[2] + m[r + 12] * w);
/** Turns around x, then y, then z, in degrees. */
function turned([a = 0, b = 0, c = 0] = []) {
  const [x, y, z] = [a, b, c].map((d) => (d * Math.PI) / 180);
  const [A, B, C, a1, b1, c1] = [Math.cos(x), Math.cos(y), Math.cos(z), Math.sin(x), Math.sin(y), Math.sin(z)];
  return frame([B * C, B * c1, -b1], [a1 * b1 * C - A * c1, a1 * b1 * c1 + A * C, a1 * B], [A * b1 * C + a1 * c1, A * b1 * c1 - a1 * C, A * B]);
}
/** A place and a turn around the point `pivot`. */
const placed = ({ at = [0, 0, 0], turn } = {}, pivot) => times(shift(add(at, pivot)), times(turned(turn), shift(scale(pivot, -1))));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const soft = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// --- Light ---
// A soft box is a rectangle. What it gives to a surface is the sum over its four sides, and a glossy surface is a matte one that looks at a
// bent rectangle (Heitz and others, "Real-Time Polygonal-Light Shading with Linearly Transformed Cosines", 2016).
const LIGHT = `#version 300 es
precision highp float; precision highp int;
uniform vec3 lamps[21];                          // seven lights: the middle, a half side, the other half side
uniform sampler2D boxes;                         // how a glossy surface bends what it sees, and how much comes back
vec3 side(vec3 a, vec3 b) { return cross(a, b) * (0.3218 * inversesqrt(1.0001 + dot(a, b)) - 0.0701); }
vec3 around(vec3 m, vec3 h, vec3 g) {
  vec3 a = normalize(m - h - g), b = normalize(m + h - g), c = normalize(m + h + g), d = normalize(m - h + g);
  return side(a, b) + side(b, c) + side(c, d) + side(d, a);
}
/** What is below the horizon gives nothing. */
float full(vec3 f, float z) { float l = length(f); return max(0.0, (l * l + z) / (l + 1.0)); }
/** From 14 degrees to straight on the bend loses its side. */
vec4 bend(float c, float row) { return textureLod(boxes, vec2(clamp(c, 0.03125, 0.96875) * 0.5, (row + 0.5) / 5.0), 0.0) * vec4(1.0, vec2(min(1.0, sqrt(1.0 - c * c) / 0.248)), 1.0); }
vec3 bent(vec4 b, vec3 p) { return vec3(b.x * p.x + b.y * p.z, p.y, b.z * p.x + b.w * p.z); }
/** Turns into the space of a surface: its normal shows up, and the eye stands over the first axis. */
mat3 upright(vec3 n, vec3 v) { vec3 x = normalize(v - n * dot(v, n) + 1e-5); return transpose(mat3(x, cross(n, x), n)); }
float gloss(int i, vec3 p, mat3 up, vec4 b) { vec3 f = around(bent(b, up * (lamps[i * 3] - p)), bent(b, up * lamps[i * 3 + 1]), bent(b, up * lamps[i * 3 + 2])); return full(f, f.z); }`;

const VERTEX = `${LIGHT}
layout(location = 0) in vec3 place;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec4 more;
layout(location = 3) in vec4 shut;               // what the corner sees of the light from above, the front, the left and the right, in the closed object
layout(location = 4) in vec4 shut2;              // … of the sky and of the page, and what the blade leaves of it
layout(location = 5) in vec4 free;               // the same for the part alone
layout(location = 6) in vec4 free2;
uniform mat4 camera, model;
uniform vec4 look[4];                            // which baked directions stand for each light
uniform vec2 state;                              // how far the part is from its neighbours, and where the blade ends
out vec3 P, N, O, F[5]; out vec4 M, S; out vec2 R;
void main() {
  vec4 w = model * vec4(place, 1.0);
  P = w.xyz; N = mat3(model) * normal; O = place; M = more;
  gl_Position = camera * w;
  float behind = mix(1.0, shut2.z * shut2.z, smoothstep(0.35, -0.35, state.y - place.x));
  vec4 v = mix(shut * behind, free, state.x);
  R = mix(shut2.xy * behind, free2.xy, state.x);
  for (int i = 0; i < 4; i++) S[i] = dot(look[i], v) + (1.0 - dot(look[i], vec4(1.0))) * R.x;
  // where the light comes from and how much of it: this changes slowly, so it is enough to know it in the corners
  for (int i = 0; i < 5; i++) F[i] = around(lamps[i * 3] - P, lamps[i * 3 + 1], lamps[i * 3 + 2]);
}`;

const FRAGMENT = `${LIGHT}
in vec3 P, N, O, F[5]; in vec4 M, S; in vec2 R;
uniform vec3 eye, middle; uniform int kind; uniform float show, flip; uniform vec2 state;
uniform mat3 seen; uniform sampler2D sphere;     // the four soft boxes in a glossy surface, for all directions as the eye sees them
uniform vec4 boxed, rest;                        // how bright on this material: the four soft boxes; the page, the blade, the card for steel, the sky
uniform vec4 print;                              // cm in a unit, number of units, is it an address, every how many units stands a number
uniform vec2 roll;                               // radius of the tape, thickness of a winding
uniform sampler2D letters, face, mark, grain; uniform highp usampler2D text;
out vec4 color;
const vec3 INK = vec3(0.0075, 0.0065, 0.0037), RED = vec3(0.4793, 0.0116, 0.0018), TAPE = vec3(1.0, 0.6654, 0.0137), PAPER = vec3(1.0, 0.6445, 0.0103);

vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
/** Exact up to 0.92, then softly into white, as in the film. */
vec3 tone(vec3 c) { return mix(c, 1.0 - 0.08 * exp(-(c - 0.92) / 0.08), step(0.92, c)); }

/** A letter of the picture with the print. p is the place in its cell (0 to 1), d how p changes to the right and down on the screen. */
float ink(vec2 cell, vec2 box, vec2 p, vec2 dx, vec2 dy) {
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 0.0;
  vec2 size = vec2(textureSize(letters, 0)), px = dx * box, py = dy * box;
  float a = textureGrad(letters, (cell * 8.0 + p * box) / size, px / size, py / size).r, fine = max(length(px), length(py));
  return clamp((a - 0.5) * clamp(1.1 / fine, 1.0, 12.0) + 0.5, 0.0, 1.0);      // larger than it was drawn: the edge stays sharp
}
float line(float d, float half_, float w) { return clamp((half_ - abs(d)) / w + 0.5, 0.0, 1.0) * min(1.0, 2.0 * half_ / w + 0.35); }

vec3 tape() {
  float every = print.x / 0.5, u = M.x, down = (1.0 - M.y) * 4.3, x = u * every;       // x and down count characters
  vec2 dx = vec2(dFdx(x), dFdx(down)), dy = vec2(dFdy(x), dFdy(down));
  float wx = length(vec2(dx.x, dy.x)) + 1e-4, wy = length(vec2(dx.y, dy.y)) + 1e-4, k = floor(u + 0.5), t = ceil(u / print.w) * print.w;
  bool word = print.z > 0.5, ten = mod(k, word ? 10.0 : 7.0) < 0.5, five = word && mod(k, 5.0) < 0.5;
  float tall = word ? (ten ? 1.7 : five ? 0.84 : 0.46) : (ten ? 1.9 : 1.1);
  vec3 c = TAPE;
  if (k > 0.5 && k < print.y + 0.5) c = mix(c, INK, line((u - k) * every, ten ? 0.0425 : 0.03, wx) * clamp((tall - down) / wy + 0.5, 0.0, 1.0));
  vec2 turn = vec2(flip, 1.0);
  if (word && u > 0.0 && u < print.y) {
    vec2 p = vec2((fract(u) - 0.5) * flip + 0.5, (down - 2.0) / 1.9);
    c = mix(c, INK, ink(vec2(texelFetch(text, ivec2(int(u), 0), 0).xy), vec2(96.0, 182.4), p, dx * turn / vec2(1.0, 1.9), dy * turn / vec2(1.0, 1.9)));
  }
  if (t > 0.5 && t < print.y + 0.5) {
    vec2 box = word ? vec2(3.0, 1.5) : vec2(2.5, 2.2917), p = vec2(((u - t) * every / box.x + 0.5) * flip + 0.5, (down - (word ? 0.35 : 1.55)) / box.y);
    c = mix(c, word || mod(t, 7.0) < 0.5 ? RED : INK, ink(vec2(texelFetch(text, ivec2(int(t) - 1, 0), 0).zw), box * (word ? 96.0 : 48.0), p, dx * turn / box, dy * turn / box));
  }
  return c;
}
vec2 rough(vec2 p) { return texture(grain, p).rg - 0.5; }

void main() {
  vec3 n = normalize(N), v = normalize(eye - P), base;
  float row = 3.0, near = 1.0; bool metal = false;
  if (kind == 0) {                               // soft black plastic, with the grain of the mould and the icon of the product
    base = vec3(0.00518, 0.00478, 0.00439);
    vec2 q = (O.xz - vec2(-4.80, 3.64)) / 0.86 * vec2(flip, 1.0) + 0.5;
    if (O.y < -1.5 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { vec4 m = texture(mark, vec2(q.x, 1.0 - q.y)); base = mix(base, m.rgb / max(m.a, 0.01), m.a); }
    vec3 w = pow(abs(normalize(cross(dFdx(O), dFdy(O)))), vec3(4.0)); w /= w.x + w.y + w.z;
    vec2 a = rough(O.yz) * w.x, b = rough(O.xz) * w.y, c = rough(O.xy) * w.z;
    vec3 bump = vec3(b.x + c.x, a.x + c.y, a.y + b.y);
    n = normalize(n - (bump - n * dot(bump, n)) * 0.202);
    float wide = max(0.034, fwidth(O.y));         // the line where the two halves meet
    near = mix(1.0, smoothstep(0.3, 1.0, abs(O.y - 0.35) / wide), 0.034 / wide * 0.5 * (1.0 - state.x));
  } else if (kind == 1) {                        // the blade
    if (dot(n, v) < 0.0) n = -n;
    base = TAPE * 0.55;
    if (M.w > 0.5) {
      base = tape();
      vec2 q = abs(vec2(M.x * print.x + 0.53, M.y * 2.15 - 1.04)) - vec2(0.22, 0.63);   // the plate of the hook lies close on it
      near = mix(0.45, 1.0, smoothstep(0.18, 0.36, length(max(q, 0.0))));
    }
  } else if (kind == 2) {                        // the dial
    base = vec3(0.939, 0.939, 0.895);
    vec2 q = (O.xz - vec2(-2.35, 4.98)) / 3.32 * vec2(flip, 1.0) + 0.5;
    if (O.y < -1.8) base = mix(base, INK, texture(face, vec2(q.x, 1.0 - q.y)).r);
  } else if (kind == 3) base = vec3(0.5647, 0.0176, 0.0030);
  else if (kind == 4 || kind == 6) {             // brushed steel, and the rivets
    base = vec3(0.6514, 0.6724, 0.6867); metal = true; row = 1.0;
    if (kind == 4) { vec2 a = rough(vec2(O.x + O.y, O.z * 0.02) * 1.3) + rough(vec2(O.x + O.y, O.z * 0.03) * 3.1); n = normalize(n + a.x * vec3(0.04, 0.02, 0.0)); row = 2.0 + a.y * 2.2; }
  } else {                                       // the side of the tape on the reel: the edge of each winding, and the dark spring
    vec2 q = O.xz - vec2(-2.35, 3.5); float r = length(q), w = (roll.x - r) / roll.y - atan(q.y, q.x) / 6.2831853, e = fract(w) * 2.0 - 1.0;
    float fine = clamp(1.2 - fwidth(r) / roll.y * 1.4, 0.0, 1.0), uneven = fract(sin(floor(w) * 12.9898) * 43758.5453) - 0.5;
    metal = r < 1.0; base = metal ? vec3(0.05) : TAPE * 0.42; if (metal) row = 2.0;
    near = mix(0.5, (1.0 - 0.94 * smoothstep(0.35, 0.8, abs(e))) * (0.9 + 0.5 * uneven), fine);
    n = normalize(n + vec3(q.x, 0.0, q.y) / r * e * 0.5 * fine);
  }
  float c = clamp(dot(n, v), 0.02, 0.9999), page = rest.x * R.y, blade = rest.y * smoothstep(-1.3, -1.6, O.y);
  vec4 back = textureLod(boxes, vec2(clamp(c, 0.03125, 0.96875) * 0.5 + 0.5, (row + 0.5) / 5.0), 0.0), by = bend(c, row), four = boxed * S;
  mat3 up = upright(n, v);
  vec3 sky = vec3(rest.w * R.x), shine = sky;
  vec3 dull = sky * (0.5 + 0.5 * n.z) + dot(four, vec4(full(F[0], dot(F[0], n)), full(F[1], dot(F[1], n)), full(F[2], dot(F[2], n)), full(F[3], dot(F[3], n)))) + PAPER * page * full(F[4], dot(F[4], n));
  if (row == 3.0 && kind != 1) {
    // the boxes are about 50 away, so a point beside the middle sees them a little shifted. At a flat angle the real normal decides
    vec3 h = normalize(reflect(-v, n) + (P - middle) / 50.0 + seen[2] + 0.3 * n) * seen;
    shine += dot(four, textureLod(sphere, h.xy / sqrt(1.0 + h.z) * 0.5 + 0.5, 0.0));
  } else {
    for (int i = 0; i < 4; i++) shine += four[i] * gloss(i, P, up, by);
    if (rest.z > 0.0) shine += rest.z * S.y * gloss(6, P, up, by);
  }
  if (page > 0.002) shine += PAPER * page * gloss(4, P, up, by);
  if (blade > 0.002) shine += TAPE * blade * gloss(5, P, up, by);
  vec3 light = metal ? (base * (back.x - back.z) + back.z) * shine : base * dull * (1.0 - back.y) + back.y * (kind == 3 ? 0.62 : kind == 1 ? 0.5 : 1.0) * shine;
  color = vec4(srgb(tone(light * near)) * show, show);
}`;

/** The four soft boxes in a surface like the plastic, seen from the eye: one point of this picture for each way that the surface can stand. */
const SPHERE = `${LIGHT}
in vec2 T; uniform vec3 middle; uniform mat3 seen; out vec4 c;
void main() {
  vec2 p = T * 2.0 - 1.0; p /= max(1.0, length(p));
  float z = 1.0 - dot(p, p);
  vec3 n = seen * vec3(p * sqrt(1.0 + z), z);
  mat3 up = upright(n, seen[2]); vec4 b = bend(clamp(z, 0.02, 0.9999), 3.0);
  c = vec4(gloss(0, middle, up, b), gloss(1, middle, up, b), gloss(2, middle, up, b), gloss(3, middle, up, b));
}`;

// --- The shadow on the page: 64 points of the light from above, each with its own small picture of the shadow, then the mean of them ---
const CAST = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place;
uniform mat4 model; uniform vec4 area; uniform vec3 lamp;
out vec2 T;
void main() {
  int i = gl_InstanceID;
  vec2 s = (vec2(float(i & 7), float(i >> 3)) + 0.5) / 8.0 - 0.5;
  s.x += (mod(float(i >> 3), 2.0) - 0.5) / 16.0; s.y += (mod(float(i & 7), 2.0) - 0.5) / 16.0;
  vec3 w = (model * vec4(place, 1.0)).xyz, l = lamp + vec3(s * vec2(64.0, 36.0), 0.0);
  vec2 q = l.xy + (w.xy - l.xy) * l.z / (l.z - clamp(w.z, 0.0, 30.0));
  T = (q - area.xy) / area.zw;
  gl_Position = vec4((vec2(float(i & 7), float(i >> 3)) + T) / 4.0 - 1.0, 0.0, 1.0);
}`;
const CAST_ONE = `#version 300 es
precision mediump float; in highp vec2 T; out vec4 c;
void main() { if (T.x < 0.0 || T.y < 0.0 || T.x > 1.0 || T.y > 1.0) discard; c = vec4(1.0); }`;
const WHOLE = `#version 300 es
out highp vec2 T; void main() { T = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(T * 2.0 - 1.0, 0.0, 1.0); }`;
const MEAN = `#version 300 es
precision highp float; in vec2 T; uniform sampler2D tiles; out vec4 c;
void main() {
  float s = 0.0, all = 0.0;
  for (int i = 0; i < 64; i++) {
    vec2 k = vec2(float(i & 7), float(i >> 3)), p = ((k + 0.5) / 8.0 - 0.5) * vec2(64.0, 36.0);
    float w = 1.0 / pow(1600.0 + dot(p, p), 2.0);
    s += w * texture(tiles, (k + clamp(T, 0.008, 0.992)) / 8.0).r; all += w;
  }
  c = vec4(s / all);
}`;
const GROUND = `#version 300 es
precision highp float;
in vec3 P; uniform sampler2D mean; uniform vec4 area; uniform float show; uniform vec2 screen; out vec4 color;
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec2 t = (P.xy - area.xy) / area.zw, e = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.88, t), b = smoothstep(0.0, 0.1 * screen.y, min(gl_FragCoord.xy, screen - gl_FragCoord.xy));
  float s = texture(mean, t).r * e.x * e.y * b.x * b.y * show;
  // the yellow of the page in this shadow, as colour and cover that give it when they lie on #ffd21a. It has almost no blue, so blue does not count for the cover
  vec3 page = vec3(1.0, 0.8235, 0.1020), now = srgb(vec3(1.0, 0.6445, 0.0103) * (1.0 - s * vec3(0.90, 0.92, 0.95)));
  float a = 1.0 - min(now.r / page.r, now.g / page.g);
  color = vec4(max(now - page * (1.0 - a), 0.0), a) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * step(0.004, a);
}`;
const PLAIN = `#version 300 es
precision highp float; layout(location = 0) in vec3 place; uniform mat4 camera; out vec3 P;
void main() { P = place; gl_Position = camera * vec4(place, 1.0); }`;

// --- The studio of the film. Each light: middle, where to, size ---
const box = (at, to, [w, h]) => {
  const z = unit(add(at, to, -1)), x = unit(cross([0, 0, 1], z));
  return { at, x: scale(x, w / 2), y: scale(cross(z, x), h / 2), way: unit(add(at, [-2.35, 0, 3.5], -1)) };
};
const TOP = [-3, 6, 40];
const PAGE = [box(TOP, [-3, -1, 2], [64, 36]), box([-20, -62, 46], [-4, 0, 2], [64, 40]), box([-58, -16, 12], [-6, -1, 3], [16, 44]), box([40, 2, 24], [0, 0, 4], [12, 40]), box([-34, -60, 2], [-12, -1, 2], [34, 26])];
const DARK = [box([-26, -44, 30], [-4, 0, 3], [30, 40]), box([30, 26, 30], [0, 0, 3], [14, 40]), box([-50, 10, 6], [-4, 0, 3], [10, 40])];
/** How bright each light is on each material: from above, front, left, right; the page, the blade, a card only for steel, the sky. Measured in pictures of the film. */
const POWER = [
  [2.07, 6.98, 2.45, 2.1, 0.54, 0.2, 0, 0.054], [1.3, 6.4, 2.7, 1.95, 0.48, 0, 0, 0.134], [0.93, 4.65, 3.1, 2, 0.49, 0, 0, 0.33], [2.4, 5.5, 3, 1.05, 0.13, 0, 0, 0.14],
  [4.9, 6.2, 0.74, 0.3, 0.68, 0, 1.07, 0.066], [2, 6, 2.7, 2, 0.5, 0, 0, 0.1], [4.1, 9, 3.8, 2.2, 0.6, 0, 1.2, 0.05],
];
const NIGHT = [9, 9, 7, 0, 0, 0, 0, 0.004];

// --- The shapes ---
/** Lets the browser do its own work in between, so that no step blocks the page for long. */
const pause = (time) => new Promise((ok) => setTimeout(ok, time));

async function readShapes() {
  const text = atob(DATA), packed = new Uint8Array(text.length);
  for (let i = 0; i < packed.length; i++) packed[i] = text.charCodeAt(i);
  const bytes = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  let from = 0;
  const take = (n) => bytes.subarray(from, (from += n));
  const words = (n) => { const a = new Uint16Array(n), low = take(n), high = take(n); for (let i = 0; i < n; i++) a[i] = low[i] | (high[i] << 8); return a; };
  const changes = (n) => { const a = new Int16Array(words(n)); for (let i = 0; i < n; i++) a[i] = ((a[i] & 65535) >> 1) ^ -(a[i] & 1); return a; };
  const [count, triangles] = Object.values(SIZES).reduce(([a, b], [v, t]) => [a + v, b + t], [0, 0]);
  const on = take(triangles), named = words(NAMED), change = changes(count * 18), light = changes(48 * 9 * 6), table = new Int16Array(bytes.slice(from).buffer);

  // Each triangle goes on at a side of an earlier one. Of its new corner only the differences to the corner before are stored.
  const value = new Int16Array((count + 1) * 18), sides = new Uint16Array(triangles * 6 + 6), mesh = { ...vertices(65536), n: count }, parts = {}, corners = [];
  let n = 1, g = 0, t = 0;
  const corner = (near) => {
    const back = named[g++];
    if (back) return n - back;
    for (let k = 0; k < 18; k++) value[n * 18 + k] = value[near * 18 + k] + change[k * count + n - 1];
    return n++;
  };
  for (const [name, [, size]] of Object.entries(SIZES)) {
    const list = [];
    await pause();
    for (let i = 0, m = 0; i < size; i++) {
      const side = on[t++], fresh = side === 255, a = fresh ? corner(n - 1) : sides[m - 2 - side * 2], b = fresh ? corner(n - 1) : sides[m - 1 - side * 2], c = corner(fresh ? n - 1 : b);
      list.push(a - 1, b - 1, c - 1);
      if (fresh) { sides[m++] = b; sides[m++] = a; }
      sides[m++] = c; sides[m++] = b; sides[m++] = a; sides[m++] = c;
    }
    parts[name] = list;
  }
  for (let i = 0, v = 18; i < count; i++, v += 18) {
    if (i % 4000 === 0) await pause();
    let x = value[v + 3] / 511, y = value[v + 4] / 511;
    const z = 1 - Math.abs(x) - Math.abs(y), o = i * SIZE;
    if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
    const long = Math.hypot(x, y, z);
    for (let k = 0; k < 3; k++) mesh.f[o + k] = value[v + k] / 1000;
    mesh.f[o + 3] = x / long; mesh.f[o + 4] = y / long; mesh.f[o + 5] = z / long;
    for (let k = 0; k < 13; k++) mesh.b[o * 4 + 40 + (k < 6 ? k : k < 12 ? k + 2 : 6)] = clamp(4 * (value[v + 5 + k] + (k > 5 && k < 12 ? value[v - 1 + k] : 0)), 0, 255);
  }
  for (const name in parts) {
    await pause();
    const once = rounded(parts[name], mesh);
    await pause();
    const fine = rounded(once, mesh);
    parts[name] = [corners.length, fine.length];
    for (const i of fine) corners.push(i);
  }

  // the light on the blade near the case, and the tables of the soft boxes: the bend at the left, what comes back at the right
  const blade = [0, 1, 2, 3, 4, 5].map((k) => { let sum = 0; return light.slice(k * 432, k * 432 + 432).map((v) => (sum += v)); }), boxes = new Float32Array(32 * 5 * 4);
  for (let i = 0; i < table.length; i++) { const k = i % 7, c = Math.floor(i / 7); boxes[((c >> 4) * 32 + (c & 15) + (k > 3 ? 16 : 0)) * 4 + (k & 3)] = table[i] / 20000; }
  return { f: mesh.f.subarray(0, mesh.n * SIZE), corners: new Uint16Array(corners), parts, boxes, blade, grain: await grainPicture() };
}

/** Splits each edge that should be a curve. The normals in its two corners say how far its middle has to move out (Vlachos, "Curved PN Triangles", 2001). */
function rounded(list, mesh) {
  const middles = new Map(), out = [], { f, b } = mesh;
  const middle = (i, j) => {
    const key = i < j ? i * 65536 + j : j * 65536 + i, p = i * SIZE, q = j * SIZE;
    let m = middles.get(key), u = 0, v = 0;
    if (m !== undefined) return m;
    for (let k = 0; k < 3; k++) { const d = f[q + k] - f[p + k]; u += d * f[p + 3 + k]; v -= d * f[q + 3 + k]; }
    const far = u * v > 0 ? (Math.sign(u) * Math.min(Math.abs(u), Math.abs(v))) / 8 : 0;
    m = -1;
    if (Math.abs(far) > 0.003) {
      const [start, end, n, l] = [p, q, p + 3, q + 3].map((k) => f.subarray(k, k + 3)), way = add(end, start, -1), sum = add(n, l), o = (m = mesh.n++) * SIZE;
      f.set(add(scale(add(start, end), 0.5), sum, -far), o);
      f.set(unit(add(scale(sum, 0.5), unit(add(sum, way, (-2 * dot(way, sum)) / dot(way, way))))), o + 3);
      for (let k = 40; k < 56; k++) b[o * 4 + k] = (b[p * 4 + k] + b[q * 4 + k]) / 2;
    }
    middles.set(key, m);
    return m;
  };
  /** A triangle and the middles of its three sides, -1 for a side that stays. */
  const cut = (a, b, c, x, y, z) => {
    if (x < 0 && y < 0 && z < 0) out.push(a, b, c);
    else if (x >= 0 && y >= 0 && z >= 0) out.push(a, x, z, x, b, y, z, y, c, x, y, z);
    else if (x < 0 || (y < 0 && z >= 0)) cut(b, c, a, y, z, x);
    else if (y < 0) out.push(a, x, c, x, b, c);
    else out.push(x, b, y, a, x, y, a, y, c);
  };
  for (let t = 0; t < list.length; t += 3) { const a = list[t], b = list[t + 1], c = list[t + 2]; cut(a, b, c, middle(a, b), middle(b, c), middle(c, a)); }
  return out;
}

// One corner: place, normal, four more numbers, and 16 bytes of light
const SIZE = 14;
function vertices(n) { const f = new Float32Array(n * SIZE); return { f, b: new Uint8Array(f.buffer) }; }

// --- The blade: a strip along a line, with the hollow cross-section of a real one ---
const ACROSS = 8, ROW = (ACROSS + 1) * 2;
/** stations: { at, t (towards the reel), b (up), n (towards the reader), u (units from the zero), hollow, light (0 to 6 for each corner) } */
function strip(stations, blade) {
  const { f, b: bytes } = vertices(stations.length * ROW), corners = new Uint16Array((stations.length - 1) * (ACROSS + 1) * 12);
  let i = 0, c = 0;
  for (const { at, b, n, u, hollow, x } of stations) {
    for (let back = 0; back < 2; back++) {
      for (let j = 0; j <= ACROSS; j++, i++) {
        const k = (j / ACROSS) * 2 - 1, y = (k * BLADE.high) / 2, deep = BLADE.hollow * hollow * k * k - back * BLADE.thick, slope = (-4 * BLADE.hollow * hollow * k) / BLADE.high;
        const l = (back ? -1 : 1) / Math.hypot(1, slope), o = i * SIZE;
        for (let d = 0; d < 3; d++) { f[o + d] = at[d] + b[d] * y + n[d] * deep; f[o + 3 + d] = (n[d] + b[d] * slope) * l; }
        f[o + 6] = u; f[o + 7] = j / ACROSS; f[o + 9] = 1 - back;
        bytes.fill(255, o * 4 + 40, o * 4 + 56);
        if (x > -9) { // near the case: the light that was baked for this place
          const q = clamp(((x + 9) / 9.4) * 47, 0, 46.999), p = Math.floor(q) + j * 48;
          for (let m = 0; m < 6; m++) bytes[o * 4 + 40 + m] = Math.min(4 * (blade[m][p] + (blade[m][p + 1] - blade[m][p]) * (q % 1)), 255);
        }
      }
    }
  }
  for (let s = 0; s + 1 < stations.length; s++) {
    for (let j = 0; j < ROW; j++) { // the front, the thin edge above, the back, the thin edge below
      const a = s * ROW + j, e = j === ACROSS ? a + ACROSS + 1 : j === ROW - 1 ? a - ACROSS - 1 : a + 1, front = j < ACROSS;
      if (j === ACROSS || j === ROW - 1) { corners.set([a, a + ROW, e, e, a + ROW, e + ROW], c); c += 6; }
      else { corners.set(front ? [a, a + ROW, e, e, a + ROW, e + ROW] : [a, e, a + ROW, e, e + ROW, a + ROW], c); c += 6; }
    }
  }
  return { f, corners };
}

/** The straight blade of the closed case, from its zero to the mouth. */
function straight({ length, size, wave }) {
  const free = Math.max(length + LEFT, 0.1), list = [], ends = [-length - BLADE.under];
  for (let x = wave ? -length : -9; x < 0.4; x += wave || x < -6.6 ? 0.6 : 0.35) if (x > ends[0]) ends.push(x);
  for (const x of [...ends, 0.45]) {
    const k = clamp((-x + LEFT) / free, 0, 1.2);
    list.push({ at: [x, BLADE.y, MIDDLE + wave * k * k], t: [1, 0, 0], b: [0, 0, 1], n: [0, -1, 0], u: (x + length) / size, hollow: 1, x });
  }
  return list;
}

/** A smooth line through points, with the way from its start. */
function curve(points, start) {
  const line = [{ p: points[0], s: 0 }];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]], long = Math.hypot(...add(b, a, -1));
    const ta = i ? unit(add(b, points[i - 1], -1)) : start, tb = unit(add(points[i + 2] ?? b, a, -1)), steps = Math.max(8, Math.ceil(long / 0.5));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t, last = line.at(-1);
      const p = [0, 1, 2].map((j) => (2 * t3 - 3 * t2 + 1) * a[j] + (t3 - 2 * t2 + t) * long * ta[j] + (3 * t2 - 2 * t3) * b[j] + (t3 - t2) * long * tb[j]);
      line.push({ p, s: last.s + Math.hypot(...add(p, last.p, -1)) });
    }
  }
  return line;
}

/** The outer winding of the tape on the reel, and the blade that leaves it along `path`. */
function fromReel({ length, size, path }, radius, model) {
  const c = apply(model, REEL.at), axis = unit(apply(model, [0, 1, 0], 0)), down = axis[2] < -0.01 || (axis[2] <= 0.01 && axis[1] < 0);
  const b = down ? scale(axis, -1) : axis, e1 = unit(cross(Math.abs(b[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], b)), e2 = cross(b, e1);
  const out = (a) => add(scale(e1, Math.cos(a)), e2, Math.sin(a)), list = [], end = length + BLADE.under;
  let leave = 0;
  if (path) {
    const q = add(path[0], c, -1), x = dot(q, e1), y = dot(q, e2);
    leave = Math.atan2(y, x) + Math.acos(clamp(radius / Math.hypot(x, y)));
    const n = out(leave), t = cross(b, n), line = curve([add(c, n, radius), ...path], scale(t, -1)), last = line.at(-1);
    if (last.s < end) line.push({ p: add(last.p, unit(add(last.p, line.at(-2).p, -1)), end - last.s), s: end });
    for (let i = line.length - 1; i >= 0; i--) {
      if (i && line[i - 1].s >= end) continue;
      let { p, s } = line[i];
      const d = i ? unit(add(line[i - 1].p, line[Math.min(i + 1, line.length - 1)].p, -1)) : t, up = unit(add(b, d, -dot(b, d)));
      if (s > end) { p = add(line[i - 1].p, add(p, line[i - 1].p, -1), (end - line[i - 1].s) / (s - line[i - 1].s)); s = end; }
      list.push({ at: p, t: d, b: up, n: cross(d, up), u: (length - s) / size, hollow: soft(0, 3, s) });
    }
  }
  for (let i = path ? 1 : 0, turns = 72; i <= turns; i++) {
    const k = i / turns, r = radius - k * REEL.winding, n = out(leave + k * 2 * Math.PI);
    list.push({ at: add(c, n, r), t: cross(b, n), b, n, u: (length + k * 2 * Math.PI * r) / size, hollow: 0 });
  }
  return list;
}

/** Two flat rings: the sides of the tape on the reel, or the spring inside of it. */
function rings(from, to, half) {
  const n = 72, { f, b } = vertices((n + 1) * 4), corners = [];
  b.fill(255); let i = 0;
  for (const side of [-1, 1]) {
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * 2 * Math.PI, o = i;
      for (const r of [from, to]) f.set([REEL.at[0] + r * Math.cos(a), REEL.at[1] + side * half, REEL.at[2] + r * Math.sin(a), 0, side, 0, 0, 0, 0, 0], i++ * SIZE);
      if (k < n) corners.push(...(side < 0 ? [o, o + 1, o + 2, o + 2, o + 1, o + 3] : [o, o + 2, o + 1, o + 1, o + 2, o + 3]));
    }
  }
  return { f, corners: new Uint16Array(corners) };
}

/** Simple bodies that throw the shadow: an outline in x and z, as deep as from..to. */
function body(points, from, to) {
  const n = points.length, f = new Float32Array(n * 2 * SIZE), corners = [];
  points.forEach(([x, z], i) => { f.set([x, from, z], i * SIZE); f.set([x, to, z], (n + i) * SIZE); });
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; corners.push(i, j, n + i, j, n + j, n + i); if (i > 1) corners.push(0, i - 1, i, n, n + i - 1, n + i); }
  return { f, corners: new Uint16Array(corners) };
}
const round = (x, z, hx, hz, r, n = 24) => Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), e = (v) => Math.sign(v) * Math.abs(v) ** (2 / 2.35); return [x + Math.sign(c) * (hx - r) + e(c) * r, z + Math.sign(s) * (hz - r) + e(s) * r]; });

// --- The print: letters and numbers in one picture, drawn with the fonts of the page ---
const FONTS = { letter: '700 137.14px "Martian Mono"', number: "900 extra-condensed 124.8px Anybody", day: "900 ultra-condensed 100.5px Anybody", dial: "900 semi-condensed 220px Anybody", word: "750 57.3px Archivo" };
function printed({ text, days, size }, mirrored) {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d", { willReadFrequently: true }), units = text ? text.length : days, every = text ? 10 : size < 0.8 ? 7 : 1, side = mirrored ? 0 : 1, high = text ? 232 : 120;
  const cells = new Uint8Array(units * 4), todo = [], seen = new Map();
  let x = 8, y = 8;
  const cell = (key, w, h, font, draw) => {
    if (!seen.has(key)) { if (x + w > 2040) { x = 8; y += high; } seen.set(key, [x / 8, y / 8]); todo.push([x, y, font, draw]); x += Math.ceil((w + 16) / 8) * 8; }
    return seen.get(key);
  };
  /** The baseline of a line of text in a box with this top and height, as CSS sets it. */
  const line = (top, high) => { const m = g.measureText("x"); return top + (high - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent; };
  for (let i = 0; text && i < units; i++) cells.set(cell(text[i], 96, 182, FONTS.letter, (cx, cy) => { g.textAlign = "center"; g.fillText(text[i], cx + 48, cy + line(0.16 * 96, 137.14)); }), i * 4);
  for (let t = every; t <= units; t += every) {
    const [w, h, font, top] = text ? [288, 144, FONTS.number, 8.6] : [120, 110, every > 1 ? FONTS.day : FONTS.day.replace("100.5", 100.5 * Math.min(1, size)), 4]; // short days, smaller numbers
    cells.set(cell(`n${t}`, w, h, font, (cx, cy) => { g.textAlign = side ? "right" : "left"; g.fillText(String(t), cx + side * w + (text ? 19 : 9.5) * (side ? -1 : 1), cy + line(top, parseFloat(font.split(" ").find((v) => v.endsWith("px")))), w - (text ? 38 : 19)); }), (t - 1) * 4 + 2);
  }
  canvas.width = 2048; canvas.height = Math.ceil((y + high) / 256) * 256;
  g.fillStyle = "#000"; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = "#fff";
  for (const [cx, cy, font, draw] of todo) { g.font = font; draw(cx, cy); }
  return { canvas, cells, units, every };
}
function dialFace(g, number, word) {
  g.fillStyle = "#000"; g.fillRect(0, 0, 512, 512); g.fillStyle = "#fff"; g.textAlign = "center";
  const k = 0.512, line = (top, high) => { const m = g.measureText("x"); return top * k + (high * k - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent; };
  g.font = FONTS.dial; g.save(); g.scale(0.96, 1); g.fillText(String(number), 256 / 0.96, line(245.3, 335.4)); g.restore();
  g.font = FONTS.word; g.fillText(word, 256, line(642.7, 112));
}
/** The icon of the product, as on the case of the film. */
function icon() {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  canvas.width = canvas.height = 256; g.scale(2, 2);
  for (const [color, path] of [["#ffd21a", "M48 0H64A32 32 0 0 1 96 32V72H80V32A16 16 0 0 0 64 16H48A32 32 0 0 0 48 80H124V112H48A48 48 0 0 1 0 64V48A48 48 0 0 1 48 0Z"], ["#c9ccce", "M48 24H56V48H72V56H48ZM120 80H128V128H120Z"], ["#15130c", "M48 88H56V112H48ZM72 96H80V112H72ZM96 88H104V112H96Z"]]) { g.fillStyle = color; g.fill(new Path2D(path)); }
  return canvas;
}
/** The grain of the mould, one centimetre of it: the slopes of a noise in three sizes. */
async function grainPicture() {
  const n = 256, high = new Float32Array(n * n), out = new Uint8Array(n * n * 2);
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [cells, weight] of [[34, 0.67], [68, 0.33], [90, 0.27]]) {
    await pause();
    const grid = Float32Array.from({ length: cells * cells }, random), at = (x, y) => grid[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x / n) * cells, v = (y / n) * cells, i = Math.floor(u), j = Math.floor(v), a = soft(0, 1, u - i), b = soft(0, 1, v - j);
      high[y * n + x] += weight * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
    }
  }
  await pause();
  const slope = (a, b) => clamp(128 + 400 * (high[b] - high[a]), 0, 255), m = n - 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    out[(y * n + x) * 2] = slope(y * n + ((x + m) & m), y * n + ((x + 1) & m));
    out[(y * n + x) * 2 + 1] = slope(((y + m) & m) * n + x, ((y + 1) & m) * n + x);
  }
  return out;
}

const SLOTS = { letters: 0, text: 1, face: 2, mark: 3, boxes: 4, grain: 5, tiles: 6, mean: 7, sphere: 8 };
const ZERO = [0, 0, 0];
let stock; // the shapes and the grain: once for all canvases of a page
let turn = Promise.resolve();

/** One canvas after the other, and each at a quiet moment. */
export function open(canvas) {
  const opened = turn.then(() => quiet(canvas)).then(() => start(canvas)).catch((error) => { console.error(error); return null; });
  turn = opened;
  return opened;
}

/** Waits until nobody scrolls, because the first picture can take some frames from the page. But not when the canvas is almost in the window. */
async function quiet(canvas) {
  for (let y; y !== scrollY && canvas.getBoundingClientRect().top > 2 * innerHeight; await pause(250)) y = scrollY;
}

async function start(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
  if (!gl || !globalThis.DecompressionStream) return null;
  stock ??= readShapes();
  const [shapes] = await Promise.all([stock, ...Object.values(FONTS).map((font) => document.fonts.load(font, "0a").catch(() => {}))]); // without a font, the print takes another one
  const plate = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  plate.canvas.width = plate.canvas.height = 512;
  let P, M, X, last, state, place, far;

  function program([vertex, fragment]) {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    return p;
  }
  function places(program) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) + gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join("\n"));
    const at = { program };
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name } = gl.getActiveUniform(program, i); at[name.replace("[0]", "")] = gl.getUniformLocation(program, name); }
    return at;
  }
  function mesh(data) {
    const m = { vao: gl.createVertexArray(), v: gl.createBuffer(), i: gl.createBuffer(), n: 0 };
    gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
    [3, 3, 4, 4, 4, 4, 4].forEach((n, k) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, k < 3 ? gl.FLOAT : gl.UNSIGNED_BYTE, k > 2, SIZE * 4, [0, 12, 24, 40, 44, 48, 52][k]); });
    return data ? fill(m, data, gl.STATIC_DRAW) : m;
  }
  function fill(m, { f, corners }, use = gl.DYNAMIC_DRAW) {
    gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.v);
    gl.bufferData(gl.ARRAY_BUFFER, f, use); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, use); m.n = corners.length;
    return m;
  }
  /** A picture in its own slot. kind: 0 exact, 1 smooth, 2 smooth at each size. */
  function texture(slot, kind, wrap = gl.CLAMP_TO_EDGE) {
    const t = gl.createTexture(), T = gl.TEXTURE_2D, sharp = kind === 2 && gl.getExtension("EXT_texture_filter_anisotropic");
    gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(T, t);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, [gl.NEAREST, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR][kind]); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, kind ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap);
    if (sharp) gl.texParameterf(T, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  function into(slot, small, ...data) { gl.activeTexture(gl.TEXTURE0 + slot); gl.texImage2D(gl.TEXTURE_2D, 0, ...data); if (small) gl.generateMipmap(gl.TEXTURE_2D); }

  /** Everything that lives on the graphics card. Runs again when the card lost it. */
  async function build() {
    state = null;
    const side = gl.getExtension("KHR_parallel_shader_compile"), programs = [[VERTEX, FRAGMENT], [CAST, CAST_ONE], [WHOLE, MEAN], [PLAIN, GROUND], [WHOLE, SPHERE]].map(program);
    while (side && programs.some((p) => !gl.getProgramParameter(p, side.COMPLETION_STATUS_KHR))) await pause(8);
    if (gl.isContextLost()) return;
    P = programs.map(places);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    M = { still: mesh(shapes), blade: mesh(), roll: mesh(), sides: mesh(), spring: mesh(rings(0.47, 0.9, 0.78)), page: mesh(), reel: mesh() };
    const shell = round(-2.35, 3.5, 3.42, 3.46, 1.95);
    const bodies = { front: [shell, -1.9, 0.35], back: [shell, 0.35, 1.9], dial: [round(-2.35, 4.98, 1.62, 1.62, 1.62), -1.88, -1.72], button: [round(-1.42, 6.8, 0.78, 0.4, 0.1), -0.6, 0.6], hook: [round(-0.96, 1.57, 0.06, 1.17, 0.05), -2.2, -1.5] };
    for (const name in bodies) M[`${name} body`] = mesh(body(...bodies[name]));
    const { RGBA, UNSIGNED_BYTE: BYTE } = gl;
    X = [texture(0, 2), texture(1, 0), texture(2, 2), texture(3, 2), texture(4, 1), texture(5, 2, gl.REPEAT), texture(6, 1), texture(7, 1), texture(8, 1)];
    into(3, true, gl.SRGB8_ALPHA8, RGBA, BYTE, icon());
    into(4, false, gl.RGBA16F, 32, 5, 0, RGBA, gl.FLOAT, shapes.boxes);
    into(5, true, gl.RG8, 256, 256, 0, gl.RG, BYTE, shapes.grain);
    into(6, false, gl.R8, 512, 512, 0, gl.RED, BYTE, null); into(7, false, gl.R8, 128, 128, 0, gl.RED, BYTE, null);
    const fine = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    into(8, false, fine ? gl.RGBA16F : gl.RGBA8, 128, 128, 0, RGBA, fine ? gl.FLOAT : BYTE, null);
    X.frames = X.slice(6).map((t) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; });
    gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    state = {};
  }

  function setPrint(blade, mirrored) {
    const key = `${blade.text ?? [blade.days, blade.size < 0.8 || Math.min(1, blade.size)]} ${mirrored}`;
    if (state.print === key) return;
    const { canvas: picture, cells, units, every } = printed(blade, mirrored);
    Object.assign(state, { print: key, units, every });
    into(0, true, gl.R8, gl.RED, gl.UNSIGNED_BYTE, picture);
    into(1, false, gl.RGBA8UI, units, 1, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, cells);
  }
  function setDial({ number = "", word = "" }) {
    const key = `${number} ${word}`;
    if (state.dial === key) return;
    state.dial = key;
    dialFace(plate, number, word);
    into(2, true, gl.R8, gl.RED, gl.UNSIGNED_BYTE, plate.canvas);
  }

  const size = { w: canvas.clientWidth, h: canvas.clientHeight };
  function fit() {
    const k = Math.min(devicePixelRatio, 2, Math.sqrt(8.3e6 / size.w / size.h)), [w, h] = [Math.max(1, Math.round(size.w * k)), Math.max(1, Math.round(size.h * k))];
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  new ResizeObserver(([{ contentRect: r }]) => { if (r.width === size.w && r.height === size.h) return; size.w = r.width; size.h = r.height; if (last) draw(last); }).observe(canvas);

  /** From the world to the picture. */
  function lens({ at = [-9.5, -73.42, 15.5], to = [-2.35, BLADE.y, 3.5], straight: level = false, angle = 20, shift: [sx, sy] = [0, 0], up = [0, 0, 1], scale: zoom, pin } = {}) {
    const way = level ? [0, at[1] - to[1], 0] : add(at, to, -1), far = Math.hypot(...way), z = unit(way), x = unit(cross(up, z)), y = cross(z, x);
    const half = zoom ? size.h / zoom / 2 / far : Math.tan((angle * Math.PI) / 360), wide = size.w / size.h;
    if (pin) [sx, sy] = [pin[0] / size.w - 0.5, pin[1] / size.h - 0.5];
    if (level) { const q = add(to, at, -1); sx -= dot(q, x) / far / half / wide / 2; sy += dot(q, y) / far / half / 2; } // a shift lens: `to` still stands at its place
    const near = Math.max(0.3, far * 0.02), end = far * 6 + 100;
    const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, at), -dot(y, at), -dot(z, at), 1];
    return { eye: at, matrix: times([1 / half / wide, 0, 0, 0, 0, 1 / half, 0, 0, -2 * sx, 2 * sy, (near + end) / (near - end), -1, 0, 0, (2 * near * end) / (near - end), 0], view) };
  }

  function draw(view) {
    last = view;
    if (!size.w || !size.h) return; // hidden: it draws as soon as it gets a size
    const { matrix, eye } = lens(view.camera), flip = view.mirror ? -1 : 1, over = (p) => [p[0] * flip, p[1], p[2]], whole = placed(view.object, over(view.object?.pivot ?? [-2.35, 0, 0]));
    place = { matrix, whole };
    if (!state || far || gl.isContextLost()) return; // lost: build() draws it. Far away: it waits until it is near again
    fit();
    const { light = "page", object = {}, parts = {}, mirror: mirrored = false, shadow = 1 } = view, page = light === "page";
    const reel = { tape: 0.7, turn: 0, ...view.reel }, blade = { length: 0, day: 1, wave: 0, ...view.blade };
    if (!blade.text && !blade.days) blade.text = " ";
    blade.size = blade.text ? CH : blade.day; // centimetres of one character or one day
    setPrint(blade, mirrored); setDial(view.dial ?? {});
    const radius = Math.sqrt(REEL.empty ** 2 + (REEL.full ** 2 - REEL.empty ** 2) * clamp(reel.tape));
    const mirror = [flip, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], model = (name) => times(whole, times(placed(parts[name], over(CENTER[name])), mirror));
    const seen = (name) => clamp(parts[name]?.show ?? 1);
    /** 0: two parts touch as in the closed object. 1: they are far apart, or one of them is not there. */
    const gap = (a, b) => {
      const { at: p = ZERO, turn: t = ZERO } = parts[a] ?? {}, { at: q = ZERO, turn: r = ZERO } = parts[b] ?? {};
      return Math.max(soft(0, 1, Math.hypot(...add(p, q, -1)) / 1.6 + Math.hypot(...add(t, r, -1)) / 30), 1 - seen(b));
    };
    const apart = { front: Math.max(gap("front", "back"), gap("front", "dial")), back: gap("back", "front"), reel: gap("reel", "front"), dial: gap("dial", "front"), button: gap("button", "front"), blade: blade.path ? 1 : gap("blade", "front") };
    apart.hook = Math.max(soft(4.5, 7, blade.length), apart.blade);
    const closed = !blade.path && ["front", "back", "reel", "dial", "button", "blade"].every((name) => !apart[name] && seen(name) === 1);

    // where each part is now
    const held = placed(parts.reel, over(CENTER.reel)), list = blade.path ? fromReel({ ...blade, path: blade.path.map(over) }, radius, times(mirror, times(held, mirror))) : straight(blade);
    fill(M.blade, strip(list, shapes.blade));
    const tip = blade.path ? add(list[0].at, list[0].t, BLADE.under) : [-blade.length, BLADE.y, MIDDLE + blade.wave * clamp((blade.length + LEFT) / Math.max(blade.length + LEFT, 0.1)) ** 2];
    const at = { front: model("front"), back: model("back"), dial: model("dial"), blade: blade.path ? times(whole, mirror) : model("blade") };
    at.button = times(model("button"), shift([0, 0, -0.24 * clamp(parts.button?.down ?? 0)]));
    at.reel = times(model("reel"), times(shift(REEL.at), times(turned([0, reel.turn, 0]), shift(scale(REEL.at, -1)))));
    at.hook = times(at.blade, times(placed(parts.hook, ZERO), times(frame(list[0].t, scale(list[0].n, -1), list[0].b, tip), shift([0, -BLADE.y, -MIDDLE]))));

    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0);
    const use = (k) => { const u = P[k]; gl.useProgram(u.program); for (const [name, slot] of Object.entries(SLOTS)) if (u[name]) gl.uniform1i(u[name], slot); if (u.camera) gl.uniformMatrix4fv(u.camera, false, matrix); return u; };
    if (page && shadow > 0) {
      const key = JSON.stringify([object, parts, blade, mirrored, closed ? 0 : radius]);
      if (key !== state.key) { state.area = cast(); state.key = key; }
    }

    // the lights, with the yellow page under the object and the yellow blade beside the case
    const [ox, oy] = object.at ?? ZERO, long = blade.path ? 0 : Math.min(blade.length, 30), way = (p) => apply(at.blade, p, 0), none = { at: [0, 0, 99], x: ZERO, y: ZERO };
    const lamps = page ? [...PAGE.slice(0, 4), { at: [-5 * flip + ox, -2 + oy, 0], x: [13, 0, 0], y: [0, -6, 0] }, { at: apply(at.blade, [-long / 2, BLADE.y, MIDDLE]), x: way([long / 2, 0, 0]), y: way([0, 0, (-flip * BLADE.high) / 2]) }, PAGE[4]] : [...DARK, none, none, none, none];
    const rays = lamps.flatMap((l) => [...l.at, ...l.x, ...l.y]), middle = apply(whole, over([-2.35, 0, 3.5])), to = unit(add(eye, middle, -1)), beside = unit(cross(Math.abs(to[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], to));
    const lit = (k) => { const u = use(k); gl.uniform3fv(u.lamps, rays); gl.uniform3fv(u.middle, middle); gl.uniformMatrix3fv(u.seen, false, [...beside, ...cross(to, beside), ...to]); return u; };
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, X.frames[2]); gl.viewport(0, 0, 128, 128);
    lit(4); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (page && shadow > 0 && state.area) {
      const u = use(3), [x, y, w, h] = state.area, f = new Float32Array(4 * SIZE);
      [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach((p, i) => f.set([...p, 0], i * SIZE));
      fill(M.page, { f, corners: new Uint16Array([0, 1, 2, 2, 1, 3]) });
      gl.uniform4fv(u.area, state.area); gl.uniform1f(u.show, shadow); gl.uniform2f(u.screen, canvas.width, canvas.height);
      gl.enable(gl.BLEND); gl.depthMask(false); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0); gl.disable(gl.BLEND); gl.depthMask(true);
    }

    const u = lit(0);
    gl.uniform3fv(u.eye, eye); gl.uniform1f(u.flip, flip); gl.uniform4f(u.print, blade.size, state.units, blade.text ? 1 : 0, state.every); gl.uniform2f(u.roll, radius, REEL.winding);
    const one = (name, kind, mesh, [from, n] = [0, mesh.n]) => {
      const show = seen(name), m = at[name];
      if (!show) return;
      const power = page ? POWER[kind] : NIGHT; gl.uniform4fv(u.boxed, power.slice(0, 4)); gl.uniform4fv(u.rest, power.slice(4));
      // the light was baked from four directions of the object: which of them is nearest to each lamp now
      gl.uniform4fv(u.look, lamps.slice(0, 4).flatMap(({ way = [0, 0, 1] }) => {
        const d = [0, 1, 2].map((k) => m[k * 4] * way[0] + m[k * 4 + 1] * way[1] + m[k * 4 + 2] * way[2]), w = PAGE.slice(0, 4).map((l) => Math.max(0, (dot(d, l.way) - 0.3) / 0.7) ** 3), sum = Math.max(1, w[0] + w[1] + w[2] + w[3]);
        return w.map((v) => v / sum);
      }));
      gl.uniformMatrix4fv(u.model, false, m); gl.uniform1i(u.kind, kind); gl.uniform1f(u.show, show); gl.uniform2f(u.state, apart[name], name === "front" && seen("blade") && !blade.path ? -blade.length + 50 * apart.blade : 99);
      gl.bindVertexArray(mesh.vao);
      const go = () => gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, from * 2);
      if (show < 1) { gl.colorMask(false, false, false, false); go(); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.depthFunc(gl.LEQUAL); }
      go();
      if (show < 1) { gl.disable(gl.BLEND); gl.depthFunc(gl.LESS); }
    };
    const s = shapes.parts, half = (name) => [s[name][0], s[name][1] + (closed ? 0 : s[`${name} in`][1])];   // nobody sees the inner side of the closed case
    gl.frontFace(flip < 0 ? gl.CW : gl.CCW); gl.enable(gl.CULL_FACE);
    one("front", 0, M.still, half("front"));
    one("dial", 2, M.still, s.dial);
    one("button", 3, M.still, s.button);
    if (seen("blade")) { one("hook", 4, M.still, s.hook); one("hook", 6, M.still, s.rivets); }
    one("blade", 1, M.blade);
    one("back", 0, M.still, half("back"));
    if (!closed) {
      one("reel", 0, M.still, s.hub);
      one("reel", 5, fill(M.sides, rings(REEL.empty - 0.04, radius, BLADE.high / 2))); one("reel", 5, M.spring);
      if (!blade.path) one("reel", 1, fill(M.roll, strip(fromReel(blade, radius, shift(ZERO)), shapes.blade)));
    }

    /** Draws the shadow on the page for the parts where they are now, and gives the area that it covers. */
    function cast() {
      const all = ["front", "back", "dial", "button", "hook"].filter((name) => seen(name) > 0.5 && (name !== "hook" || seen("blade") > 0.5)).map((name) => [M[`${name} body`], at[name], [-5.8, -2, 0], [1.1, 2, 7]]);
      if (seen("blade") > 0.5) all.push([M.blade, at.blade, list[0].at, [0, BLADE.y, MIDDLE]]);
      if (!closed && seen("reel") > 0.5) all.push([fill(M.reel, body(round(REEL.at[0], REEL.at[2], radius, radius, radius), -0.29, 1.86)), at.reel, [-5, -0.4, 0.9], [0.3, 1.8, 6.1]]);
      if (!all.length) return;
      const spots = all.flatMap(([, m, a, b]) => [apply(m, a), apply(m, b)]), x = spots.map((p) => p[0]), y = spots.map((p) => p[1]), [x0, y0] = [Math.min(...x) - 7, Math.min(...y) - 5], area = [x0, y0, Math.max(...x) + 7 - x0, Math.max(...y) + 5 - y0];
      gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, X.frames[0]); gl.viewport(0, 0, 512, 512); gl.clear(gl.COLOR_BUFFER_BIT);
      const u = use(1); gl.uniform4fv(u.area, area); gl.uniform3fv(u.lamp, TOP);
      for (const [mesh, m] of all) { gl.uniformMatrix4fv(u.model, false, m); gl.bindVertexArray(mesh.vao); gl.drawElementsInstanced(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0, 64); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, X.frames[1]); gl.viewport(0, 0, 128, 128);
      use(2); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      return area;
    }
  }

  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); state = null; });
  canvas.addEventListener("webglcontextrestored", async () => { await build(); if (last) draw(last); });
  // three windows away, the canvas gives its memory back
  new IntersectionObserver(([{ isIntersecting }]) => {
    far = !isIntersecting;
    if (far) canvas.width = canvas.height = 1;
    else if (last) draw(last);
  }, { rootMargin: "300%" }).observe(canvas);
  // another screen, or another zoom: the same size in CSS pixels can need more points
  (function follow() { matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", () => { if (last) draw(last); follow(); }, { once: true }); })();
  await build();
  return {
    draw,
    /** Where a point of the object stands on the canvas after the last draw(), in CSS pixels from its upper left corner. */
    point(p) {
      if (!place) return [0, 0];
      const q = apply(place.whole, p), m = place.matrix, w = m[3] * q[0] + m[7] * q[1] + m[11] * q[2] + m[15], [x, y] = apply(m, q);
      return [(x / w / 2 + 0.5) * size.w, (0.5 - y / w / 2) * size.h];
    },
  };
}
