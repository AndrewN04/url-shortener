// The reel in the dark and the tape that comes off it, drawn with WebGL 2. stage.js says where the camera stands and how much tape is out.
// Lengths are in characters: x to the right, y up, z to the viewer. The graphics card makes all shapes itself, so there is no model to load.
const ROW = 34; // characters in one layer of the print
const SHARP = 64; // pixels for each of them
const TALL = 4.3; // the height of the tape

const HEAD = `#version 300 es
precision highp float;
uniform vec4 set[4];
#define EYE set[0].xyz
#define POWER set[0].w   // of the lamp
#define LENS set[1]
#define OUT set[2].x     // characters that have come off the reel
#define R set[2].y       // the radius of the reel
#define SPUN set[2].z    // how far it has turned
#define SWING set[2].w
#define BLUR set[3].x    // characters that go by in one picture
#define SHORT set[3].y   // 1: the short link stands at the beginning of the tape. 2: and nothing behind it
#define LAMP vec3(60, set[3].z, 0)
#define HUB set[3].w     // its radius
#define MIDDLE (TOP - U * R)
const float TURN = 6.2831853, ROW = ${ROW}.0, TALL = ${TALL};
const float PITCH = 0.95, THICK = 0.63;    // from one turn of the tape to the next, and what the tape takes of it
const float YAW = 0.52;                    // the reel looks a little to the right
const vec3 TOP = vec3(24, 0, -55);         // here the tape leaves it
const vec3 U = vec3(0, 1, 0), E = vec3(cos(YAW), 0, -sin(YAW)), A = vec3(sin(YAW), 0, cos(YAW)); // up, right and out of its face
`;

const VERTEX = `${HEAD}
out vec3 at, N, B;
out vec2 q;
flat out vec3 X, Y;                        // the lamp is a long soft box: half its width, half its height
void put(vec3 p) {
  vec3 l = normalize(LAMP - vec3(14, -10, -55));
  X = normalize(cross(U, l));
  Y = cross(l, X) * 30.0;
  X *= 6.0;
  float d = EYE.z - p.z;
  at = p;
  gl_Position = vec4(LENS.xy * (p.xy - EYE.xy) - LENS.zw * d, (401.0 * d - 800.0) / 399.0, d);
}
/** The tape at s characters from the top of the reel: its place, the way along, across and out of it. Below 0 it is wound up. */
void tape(float s, out vec3 p, out vec3 t, out vec3 up, out vec3 n) {
  float a = -s / R;
  if (s < 0.0) {
    n = U * cos(a) + E * sin(a);
    up = -A;
    t = cross(n, up);
    p = MIDDLE + n * (R - PITCH * a / TURN);
    return;
  }
  // straight, then a bend to the left, then straight again
  const float FROM = 14.0, TO = 60.0, END = 0.25, K = (END - YAW) / (TO - FROM);
  a = YAW + K * clamp(s - FROM, 0.0, TO - FROM);
  p = TOP - E * min(s, FROM) + vec3(sin(YAW) - sin(a), 0, cos(YAW) - cos(a)) / K + vec3(-cos(END), 0, sin(END)) * max(s - TO, 0.0);
  p.y += SWING * smoothstep(4.0, 34.0, s);
  t = vec3(-cos(a), 0, sin(a));
  a = smoothstep(0.0, 13.0, s) * TURN / 4.0; // it turns on its side, so its print looks at the viewer
  up = cross(t, U) * cos(a) + U * sin(a);
  n = cross(up, t);
}`;

const PAINT = `${HEAD}
in vec3 at, N, B;
in vec2 q;
flat in vec3 X, Y;
out vec4 color;
const vec3 YELLOW = vec3(1.0, 0.645, 0.0103), INK = vec3(0.007, 0.0063, 0.0037), RED = vec3(0.479, 0.0116, 0.0018);
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
/** What a surface sees of the lamp in the direction r. A rough one sees it larger and softer. */
float mirror(vec3 r, float rough) {
  vec3 z = cross(X, Y);
  float t = dot(LAMP - at, z) / dot(r, z);
  vec3 h = at + r * t - LAMP;
  vec2 k = 1.0 - smoothstep(1.0 - rough, 1.0 + rough, abs(vec2(dot(h, X) / dot(X, X), dot(h, Y) / dot(Y, Y))));
  return t > 0.0 ? k.x * k.y : 0.0;
}
float glow(vec3 n) { return max(dot(n, normalize(LAMP - at)) * 0.9 + 0.1, 0.0); }
/** What lies deep in the case gets less light. */
float night(float least) { return POWER * mix(least, 1.0, smoothstep(-88.0, -44.0, at.z)); }
/** sRGB, with a grain against bands in the dark */
void show(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  color = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1);
}
/** The round edge of the tape. m: from -1 to 1 through its thickness, o: out of the reel, a: out of the edge, way: the place on the tape, in turns */
vec3 rim(float m, vec3 o, vec3 a, vec3 V, float way) {
  float wear = 0.5 * noise(vec2(way * 60.0, 0.5)) + 0.5 * noise(vec2(way * 13.0, 9.5));
  vec3 n = normalize(a * sqrt(max(1.0 - m * m * 0.97, 0.03)) - o * m);
  float d = glow(n);
  vec3 c = YELLOW * vec3(0.92, 0.9, 1.2) * (0.042 + 0.62 * d * d) * (0.55 + 0.9 * wear);
  c += vec3(1.0, 0.8, 0.34) * mirror(reflect(-V, n), 3.5) * (0.35 + 1.1 * wear);
  return c * (1.0 - 0.8 * smoothstep(0.1, 1.0, m)) * night(0.5); // each turn lies in the shadow of the one around it
}`;

// 90 rows of the tape lie on the reel, 120 are free. In each row: two points of its lower edge, then five of its face
const TAPE = [`${VERTEX}
void main() {
  int k = gl_VertexID >> 1;
  float i = float(gl_InstanceID + (gl_VertexID & 1) - 90);
  float s = i < 0.0 ? i / 90.0 * TURN * R : min(i * (0.4 + i * 0.005), OUT + 1.5);
  float v = float(k - 2) / 4.0, y = max(v, 0.0) * 2.0 - 1.0;
  vec3 p, t, up, n;
  tape(s, p, t, up, n);
  p += up * y * TALL / 2.0 + n * y * y * 0.34 * smoothstep(0.0, 9.0, s);
  if (k == 0 && gl_InstanceID > 89) p -= n * mix(THICK, 0.05, smoothstep(0.0, 12.0, s));
  N = k < 2 ? -up : n;
  B = k < 2 ? n : up;
  q = vec2(OUT - s, k < 2 ? float(k) - 2.0 : v);
  put(p);
}`, `${PAINT}
uniform highp sampler2DArray print;
void main() {
  float u = q.x, v = q.y;                  // the place on the tape: the character, and from the lower side to the upper one
  vec2 dx = vec2(dFdx(u) / ROW, -dFdx(v)), dy = vec2(dFdy(u) / ROW, -dFdy(v)), ink = vec2(0);
  vec3 V = normalize(EYE - at), n = normalize(N), paint = YELLOW * 0.5;
  if (v < -0.5) {
    show(rim(-v * 2.0 - 3.0, normalize(B), n, V, (SPUN - (OUT - u) / R) / TURN));
    return;
  }
  bool front = dot(n, V) > 0.0;
  n = normalize(n - normalize(B) * (v - 0.5) * 0.62 * smoothstep(0.0, 9.0, OUT - u)); // the blade is hollow
  if (front) {
    float many = BLUR > 0.0 ? 5.0 : 1.0;
    dx.x += sign(dx.x) * BLUR / many / ROW;
    for (float i = 0.0; i < many; i++) {
      float x = u + BLUR * ((i + 0.5) / many - 0.5), layer = floor(x / ROW), part = x / ROW - layer;
      if (x < 0.0 || layer > 4.0) continue;
      float strong = layer > 0.0 ? min(2.0 - SHORT, 1.0) : 1.0;
      if (layer == 0.0 && SHORT > 0.5) layer = 5.0;
      ink += textureGrad(print, vec3(part, 1.0 - v, layer), dx, dy).rg * strong / many;
    }
    paint = mix(mix(YELLOW, INK, ink.r), RED, ink.g);
  } else n = -n;
  float c = 1.0 - max(dot(n, V), 0.0);
  float shade = 1.0 - 0.75 * smoothstep(0.80, 0.985, (u - OUT) / (TURN * R)); // what lies under the free tape
  show((paint * (0.14 + 1.15 * glow(n)) + (0.038 + 0.55 * c * c * c * c * c) * mirror(reflect(-V, n), 0.95)) * night(0.16) * shade);
}`];

// The face of the reel, a fan around its middle: the turns of the tape, and the hub that lies deeper
const FACE = [`${VERTEX}
void main() {
  float a = float(gl_InstanceID + (gl_VertexID & 1)) / 90.0 * TURN;
  q = gl_VertexID > 1 ? vec2(0) : vec2(sin(a), cos(a)) * (R - PITCH * a / TURN);
  put(MIDDLE + A * TALL / 2.0 + E * q.x + U * q.y);
}`, `${PAINT}
const float DEEP = 1.8;
float box(vec2 p, vec2 size) {
  vec2 k = abs(p) - size + 0.2;
  return length(max(k, 0.0)) + min(max(k.x, k.y), 0.0) - 0.2;
}
/** How far the next edge of the hub is, positive on the plastic. It has three windows, and a cross for its axle. */
float shape(vec2 p) {
  float r = length(p), third = TURN / 3.0, a = abs(mod(atan(p.x, p.y), third) - third * 0.5);
  float window = max(max(r - HUB * 0.84, HUB * 0.47 - r), r * sin(a - 0.72)) - 0.3;
  return min(window, min(box(p, HUB * vec2(0.10, 0.24)), box(p, HUB * vec2(0.24, 0.10))));
}
void main() {
  float r = length(q), a = atan(q.x, q.y), px = length(vec2(dFdx(r), dFdy(r))); // a: from the top, clockwise
  if (a < 0.0 && (a < -0.01 || r < R - PITCH)) a += TURN; // the samples beside the first piece still belong to the outer turn
  vec3 V = normalize(EYE - at), o = (E * q.x + U * q.y) / max(r, 0.001), c = vec3(0.0016);
  if (r > HUB) {
    float k = max((R - r) / PITCH - a / TURN, 0.0), turn = floor(k), f = k - turn, w = px / PITCH, thick = THICK / PITCH;
    float on = max(smoothstep(0.0, w, f), 1.0 - step(1.0, k)) * (1.0 - smoothstep(thick - w, thick, f)) * smoothstep(0.0, 1.5 * px, r - HUB);
    if (k < 1.5) c = mix(vec3(0.01, 0.0092, 0.008) * POWER, c, smoothstep(0.0, 0.25, a)); // where the tape leaves, one looks through
    c = mix(c, rim(clamp(f / thick, 0.0, 1.0) * 2.0 - 1.0, o, A, V, turn + (a + SPUN) / TURN), on);
  } else {
    vec2 go = -vec2(dot(V, E), V.y) / dot(V, A), p = q + go * DEEP;  // where the eye meets the hub
    if (length(p) > HUB) {                                           // it meets the wall around the hub first
      float b = dot(q, go), g = dot(go, go), t = (-b + sqrt(max(b * b - g * (r * r - HUB * HUB), 0.0))) / g;
      vec2 i = (q + go * t) / HUB;
      c = vec3(0.016, 0.0145, 0.012) * (0.14 + 1.5 * glow(-E * i.x - U * i.y)) * (1.0 - 0.6 * t / DEEP);
    } else {
      mat2 spin = mat2(cos(SPUN), -sin(SPUN), sin(SPUN), cos(SPUN));
      p = spin * p;
      vec2 e = vec2(0.04, 0), g = vec2(shape(p + e) - shape(p - e), shape(p + e.yx) - shape(p - e.yx)) / 0.08 * spin;
      float d = shape(p);
      vec3 n = normalize(A - (E * g.x + U * g.y) * 1.3 * (1.0 - smoothstep(0.0, 0.55, d))), m = reflect(-V, n);
      vec3 plastic = vec3(0.0155, 0.0143, 0.0128) * (0.14 + 1.5 * glow(n)) + vec3(1.0, 0.95, 0.85) * (mirror(m, 0.9) * 0.03 + mirror(m, 1.5) * 0.06);
      c += vec3(0.011, 0.0098, 0.0083) * smoothstep(-0.1, 0.1, shape(p + spin * go * 1.1)); // its thickness, seen through a window
      c = mix(c, plastic, smoothstep(-px, px, d));
    }
    c *= night(0.5);
  }
  show(c);
}`];

// The hook: a plate on the tape that bends away at its end, in 40 pieces with four sides
const HOOK = [`${VERTEX}
float corner(float d, float r) {
  d = r - min(d, r);
  return r - sqrt(r * r - d * d);
}
void main() {
  int side = gl_InstanceID & 3;            // front, back, above, below
  float l = float((gl_InstanceID >> 2) + (gl_VertexID >> 1)) / 40.0 * 2.9, e = float(gl_VertexID & 1) * 2.0 - 1.0;
  float a = clamp((l - 1.07) / 0.42, 0.0, TURN / 4.0);
  float wide = 1.68 + 0.7 * smoothstep(1.3, 1.73, l) - corner(l, 0.4) - corner(2.9 - l, 0.3);
  vec2 c = side == 0 ? vec2(e, 1) : side == 1 ? vec2(e, -1) : side == 2 ? vec2(1, e) : vec2(-1, e);
  vec3 p, t, up, n;
  tape(OUT, p, t, up, n);
  vec3 m = n * cos(a) + t * sin(a);
  N = side < 2 ? m * c.y : up * c.x;
  B = up;
  q = vec2(side == 0 ? l + 0.28 : 9.0, c.x * wide);
  p += t * (0.28 + min(l, 1.07) + 0.42 * sin(a)) + n * (0.17 - 0.42 * (1.0 - cos(a)) - max(l - 1.73, 0.0));
  put(p + up * c.x * wide + m * c.y * 0.1);
}`, `${PAINT}
void main() {
  vec3 V = normalize(EYE - at), n = normalize(N), b = normalize(B);
  vec2 d = vec2(q.x - 0.84, abs(q.y) - 0.9) / 0.5;                   // two rivets
  float l = dot(d, d), dome = step(l, 1.0);
  n = normalize(n + dome * 1.5 * (b * d.y * sign(q.y) - cross(n, b) * d.x));
  if (dot(n, V) < 0.0) n = -n;
  vec3 r = reflect(-V, n);
  float brushed = 0.94 + 0.12 * noise(vec2(q.x * 60.0, q.y * 1.5)) * (1.0 - dome), ring = 0.5 + 0.5 * smoothstep(0.0, 0.3, abs(sqrt(l) - 1.05));
  float room = 0.02 + 0.34 * smoothstep(-2.4, 2.4, q.y) + 0.42 * smoothstep(-0.2, 0.9, r.y) + 0.25 * smoothstep(-0.1, 0.9, -r.x) + 0.9 * mirror(r, 0.9) + 0.2 * glow(n);
  show(vec3(0.62, 0.635, 0.645) * room * brushed * ring * night(0.2));
}`];

// The wall of the case behind the reel, with the shadow of the reel
const WALL = [`${VERTEX}
void main() { put(vec3(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 600.0 - 300.0, -75)); }`, `${PAINT}
void main() {
  vec3 l = LAMP - at, h = at + l * dot(MIDDLE - at, A) / dot(l, A) - MIDDLE;
  float fall = 3600.0 / dot(l, l), lit = mix(0.1, 1.0, smoothstep(-8.0, 8.0, length(vec2(dot(h, E), h.y)) - R));
  show(vec3(0.0036, 0.0033, 0.0029) + vec3(0.030, 0.028, 0.0251) * fall * fall * lit * POWER);
}`];

const pause = () => new Promise(requestAnimationFrame);

/** One layer for each 34 characters, and the last one for the short link. Red channel: black print. Green channel: red print. */
async function print(gl, long, short) {
  const wide = ROW * SHARP, tall = Math.ceil(TALL * SHARP), px = SHARP;
  const canvas = Object.assign(document.createElement("canvas"), { width: wide, height: tall });
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 12, gl.RG8, wide, tall, 6);
  for (let layer = 0; layer < 6; layer++) {
    await pause();
    const [text, first] = layer === 5 ? [short, 0] : [long, layer * ROW];
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, wide, tall);
    for (let k = 0; k <= ROW && first + k <= text.length; k++) {
      const n = first + k, ten = n % 10 === 0, thick = (ten ? 0.085 : 0.06) * px;
      pen.fillStyle = "#f00";
      pen.textAlign = "center";
      pen.font = `700 ${px / 0.7}px "Martian Mono"`;
      if (k < ROW) pen.fillText(text[n] ?? "", (k + 0.5) * px, 3.4 * px);
      if (!n) continue;
      pen.fillRect(k * px - thick / 2, 0, thick, (ten ? 1.7 : n % 5 ? 0.46 : 0.84) * px);
      if (!ten) continue;
      pen.fillStyle = "#0f0";
      pen.textAlign = "right";
      pen.font = `900 extra-condensed ${1.3 * px}px Anybody`;
      pen.fillText(n, (k - 0.2) * px, 1.5 * px);
    }
    await pause();
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, wide, tall, 1, gl.RG, gl.UNSIGNED_BYTE, canvas);
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 16);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/** Gives the function that draws one picture, or nothing when the browser cannot do it. It works in small steps, so the page never waits. */
export async function open(canvas, long, short) {
  const gl = canvas.getContext("webgl2", { alpha: false });
  if (!gl) return;
  const programs = [TAPE, FACE, HOOK, WALL].map((texts) => {
    const program = gl.createProgram();
    texts.forEach((text, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    });
    gl.linkProgram(program);
    return program;
  });
  await print(gl, long, short);
  const ready = gl.getExtension("KHR_parallel_shader_compile"); // without it, the first question to a program waits for the compiler
  while (ready && !programs.every((program) => gl.getProgramParameter(program, ready.COMPLETION_STATUS_KHR))) await pause();
  if (!programs.every((program) => gl.getProgramParameter(program, gl.LINK_STATUS))) return;
  const places = programs.map((program) => gl.getUniformLocation(program, "set"));
  // points of one piece, and how many pieces. The wall comes last, so the card paints no place twice
  const parts = [[gl.TRIANGLE_STRIP, 0, 14, 210], [gl.TRIANGLES, 0, 3, 90], [gl.TRIANGLE_STRIP, 0, 4, 160], [gl.TRIANGLE_STRIP, 0, 4, 1]];
  gl.enable(gl.DEPTH_TEST);

  return ({ eye, lens, x, y, out, R, hub, spun, swing, blur, short, lamp, power }) => {
    const { clientWidth: w, clientHeight: h } = canvas, ratio = Math.min(devicePixelRatio, 2);
    const wide = Math.round(w * ratio), tall = Math.round(h * ratio);
    if (canvas.width !== wide || canvas.height !== tall) {
      Object.assign(canvas, { width: wide, height: tall });
      gl.viewport(0, 0, wide, tall);
    }
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const set = [...eye, power, 2 * lens / w, 2 * lens / h, 1 - 2 * x / w, 2 * y / h - 1, out, R, spun, swing, blur, short, lamp, hub];
    programs.forEach((program, i) => {
      gl.useProgram(program);
      gl.uniform4fv(places[i], set);
      gl.drawArraysInstanced(...parts[i]);
    });
  };
}
