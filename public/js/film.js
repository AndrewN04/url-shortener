// Plays the film of the demo on a canvas. The browsers inside some iPhone apps play every <video> in a viewer of their own, over the whole
// screen. So this file reads the MP4, lets WebCodecs decode it and draws the pictures itself. It knows only our own films: one track of H.264.

/** What the decoder needs from an MP4: { codec, description, width, height, seconds, samples: [{ start, end, time, key }] }. Times in microseconds. */
export function readFilm(buffer) {
  const data = new DataView(buffer), name = (at) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
  /** The place of a box inside another one, and where it ends. */
  const box = ([from, to], ...path) => {
    for (let at = from; at < to; at += data.getUint32(at)) {
      if (name(at + 4) !== path[0]) continue;
      const found = [at + 8, at + data.getUint32(at)];
      return path.length > 1 ? box(found, ...path.slice(1)) : found;
    }
    throw new Error(`The film has no ${path[0]}`);
  };
  /** The rows of a table. Each has this many numbers. */
  const table = (at, width) => Array.from({ length: data.getUint32(at + 4) }, (_, i) => Array.from({ length: width }, (_, j) => data.getUint32(at + 8 + 4 * (i * width + j))));
  const track = box([0, buffer.byteLength], "moov", "trak"), list = box(track, "mdia", "minf", "stbl"), at = (key) => box(list, key)[0];
  const [head] = box(track, "mdia", "mdhd"), scale = data.getUint32(head + 12); // version 0
  const entry = at("stsd") + 8, [avcc, end] = box([entry + 86, entry + data.getUint32(entry)], "avcC");
  const codec = `avc1.${[1, 2, 3].map((i) => data.getUint8(avcc + i).toString(16).padStart(2, "0")).join("")}`;

  const sizes = Array.from({ length: data.getUint32(at("stsz") + 8) }, (_, i) => data.getUint32(at("stsz") + 12 + 4 * i));
  const waits = table(at("stts"), 2).flatMap(([count, long]) => Array(count).fill(long));
  const shifts = table(at("ctts"), 2).flatMap(([count, shift]) => Array(count).fill(shift | 0));
  const keys = new Set(table(at("stss"), 1).map(([number]) => number - 1));
  const runs = table(at("stsc"), 3), samples = [];
  let time = 0;
  table(at("stco"), 1).forEach(([start], chunk) => {
    const [, count] = runs.findLast(([first]) => first <= chunk + 1);
    for (let i = 0; i < count; i++) {
      const n = samples.length;
      samples.push({ start, end: (start += sizes[n]), time: time + shifts[n], key: keys.has(n) });
      time += waits[n];
    }
  });
  const first = Math.min(...samples.slice(0, 32).map((sample) => sample.time)); // the first picture is at 0, whatever the order of the file
  for (const sample of samples) sample.time = Math.round(((sample.time - first) / scale) * 1e6);
  return { codec, description: new Uint8Array(buffer, avcc, end - avcc), width: data.getUint16(entry + 32), height: data.getUint16(entry + 34), seconds: time / scale, samples };
}

const AHEAD = 30; // pictures on their way at the same time, about 2 MB each. The decoder can keep more than 20 of them to itself

/** Has the same words as a <video>: play(), pause(), paused, currentTime. It tells each new time to `told`. */
export async function openFilm(canvas, address, told) {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`The film did not come: ${answer.status}`);
  const buffer = await answer.arrayBuffer(), { codec, description, width, height, seconds, samples } = readFilm(buffer), long = seconds * 1e6;
  const settings = { codec, description, codedWidth: width, codedHeight: height, colorSpace: { primaries: "bt709", transfer: "iec61966-2-1", matrix: "bt709", fullRange: true } };
  const g = canvas.getContext("2d");
  let paused = true, now = 0, last, asked, broken; // now: microseconds since the start, and it goes on over the end of the film
  let pictures = [], next = 0, round = 0, from = 0, sent = 0, came = 0, ending = false, run = 0;

  const output = (picture) => {
    came++;
    if (picture.timestamp < from) picture.close(); // on the way from the last whole picture to the one that somebody wants
    else pictures.push(picture);
    wake();
  };
  const decoder = new VideoDecoder({ output, error: (error) => { broken = error; console.error(error); } });

  function seek(time) {
    for (const picture of pictures) picture.close();
    run++;
    decoder.reset();
    decoder.configure(settings);
    [pictures, round, sent, came, ending, now, from] = [[], 0, 0, 0, false, time, time - 1e6 / 60];
    next = samples.findLastIndex((sample) => sample.key && sample.time <= time);
  }
  function feed() {
    while (!ending && !broken && pictures.length + sent - came < AHEAD * (pictures.length < 2 ? 2 : 1)) {
      const { start, end, time, key } = samples[next];
      decoder.decode(new EncodedVideoChunk({ type: key ? "key" : "delta", timestamp: time + round * long, data: new Uint8Array(buffer, start, end - start) }));
      sent++;
      if (++next < samples.length) continue;
      ending = true; // the decoder gives its last pictures, and then the film starts again
      const mine = run;
      decoder.flush().then(() => {
        if (mine !== run) return;
        [next, ending] = [0, false];
        round++;
        wake();
      }, () => {}); // somebody went to another second
    }
  }
  function frame(moment) {
    asked = 0;
    if (!paused && pictures.length) now += Math.min(moment - last, 100) * 1000; // without a picture, the clock waits too
    last = moment;
    while (pictures[1]?.timestamp <= now) pictures.shift().close();
    const [picture] = pictures;
    if (pictures.length === 1) now = Math.min(now, picture.timestamp + 5e4); // the decoder is late, so the clock waits for it
    if (picture && !picture.drawn) {
      if (canvas.width !== width) Object.assign(canvas, { width, height });
      g.drawImage(picture, 0, 0, width, height);
      picture.drawn = true;
      told((now % long) / 1e6);
    }
    feed();
    if (!paused) wake();
  }
  function wake() {
    asked ||= requestAnimationFrame(frame);
  }

  seek(0);
  return {
    get paused() { return paused; },
    get currentTime() { return (now % long) / 1e6; },
    set currentTime(second) {
      seek(Math.min(Number(second) * 1e6, long - 2e4));
      wake();
    },
    async play() {
      if (broken) throw broken;
      paused = false;
      last = performance.now();
      wake();
    },
    pause() { paused = true; },
  };
}
