// Every page works without this file.
// The demo plays while it is on the screen, unless somebody paused it.
const video = document.querySelector(".demo video");
if (video) {
  const play = document.querySelector(".play");
  const seconds = document.querySelector(".seconds");
  let film = video; // or the canvas that takes its place
  let wanted = true;
  let visible = false;

  play.hidden = seconds.hidden = false;
  video.tabIndex = -1; // Firefox would stop there with the Tab key, but the button does the work

  const update = () => {
    const should = wanted && visible;
    if (should && film.paused) film.play().catch(({ name }) => {
      if (name === "AbortError") return; // somebody scrolled away before it began
      wanted = false; // this browser starts no film by itself, for example an iPhone that saves power
      update();
    });
    if (!should) film.pause();
    play.textContent = wanted ? "Pause" : "Play";
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }, { threshold: 0.3 }).observe(video.parentElement); // not the video: js/film.js can hide it

  const press = () => {
    wanted = !wanted;
    visible = true;
    update();
  };
  for (const element of [play, video]) element.addEventListener("click", press);

  // The browsers inside some iPhone apps play a video only in a viewer over the whole screen. There js/film.js draws it into the page.
  let drawing;
  const draw = () => {
    if (drawing || !globalThis.VideoDecoder) return;
    drawing = true;
    const { src } = [...video.querySelectorAll("source")].find(({ type, media }) => type.startsWith("video/mp4") && (!media || matchMedia(media).matches));
    const canvas = document.createElement("canvas");
    import("./js/film.js").then(({ openFilm }) => openFilm(canvas, src, (second) => (seconds.value = second))).then((drawn) => {
      const second = video.currentTime;
      film.pause();
      film = drawn;
      if (second) film.currentTime = second;
      canvas.addEventListener("click", press);
      video.after(canvas);
      video.hidden = true;
      update();
    }, console.error); // then the video stays
  };
  if (/iP(hone|od)/.test(navigator.userAgent) && !navigator.userAgent.includes("Safari/")) draw();
  video.addEventListener("webkitbeginfullscreen", () => { // one that does not say what it is
    draw();
    if (globalThis.VideoDecoder) video.webkitExitFullscreen();
  });
  // The film moves the slider, and a screen reader would read every second to whoever stands on it. So it gets only the second at the start and after a change.
  const say = () => (seconds.ariaValueText = seconds.value);
  seconds.addEventListener("focus", say);
  seconds.addEventListener("blur", () => (seconds.ariaValueText = null));
  seconds.addEventListener("input", () => {
    video.preload = "auto";
    film.currentTime = seconds.value;
    say();
    update();
  });
  video.addEventListener("timeupdate", () => (seconds.value = video.currentTime));
  // The film has another shape on a narrow screen, and a video picks its file only when it loads.
  matchMedia("(min-width: 62.5em)").addEventListener("change", () => {
    video.load();
    update();
  });
}

// The moment when a link ended, in the time zone of the visitor, and how late the visitor is.
const time = document.querySelector("time");
if (time) {
  const ended = new Date(time.dateTime);
  time.textContent = ended.toLocaleString("en", { dateStyle: "long", timeStyle: "short" });
  const minutes = Math.max(1, Math.floor((Date.now() - ended) / 60_000)); // the visitor's clock may be slow
  const [size, unit] = minutes < 60 ? [1, "minute"] : minutes < 1440 ? [60, "hour"] : [1440, "day"];
  const number = document.createElement("b");
  number.textContent = Math.floor(minutes / size).toLocaleString("en");
  const line = document.createElement("p");
  line.className = "count";
  line.append(number, ` ${unit}${number.textContent === "1" ? "" : "s"} too late.`);
  time.closest(".intro").after(line);
}

// The contact form. Without this script the browser sends it by itself, and Web3Forms shows a page of its own after that.
const letter = document.querySelector(".letter");
if (letter) {
  const { message, email } = letter.elements;
  const count = letter.querySelector(".count");
  const answer = letter.querySelector("output");

  /** How long the message is, as a large number like on the home page */
  const length = () => {
    const number = document.createElement("b");
    number.textContent = message.value.length.toLocaleString("en");
    return number;
  };
  const measure = () => count.replaceChildren(length(), ` of ${message.maxLength.toLocaleString("en")} characters`);
  message.addEventListener("input", measure);
  count.hidden = false;
  measure(); // the browser can bring back what somebody wrote before

  const send = async () => {
    message.readOnly = email.readOnly = true;
    answer.textContent = "Sending…";
    let refused = false;
    const body = new FormData(letter);
    if (!email.value) body.delete("email"); // it is the address for the answer, and an empty one could be refused
    try {
      const response = await fetch(letter.action, {
        method: "POST",
        headers: { Accept: "application/json" },
        body,
        signal: AbortSignal.timeout?.(15_000), // an older browser waits for as long as it wants
      });
      refused = !response.ok || (await response.json()).success !== true;
      if (refused) throw new Error(`Web3Forms said no: ${response.status}`);
      const sent = length();
      sent.className = "snap";
      const words = ` character${message.value.length === 1 ? "" : "s"} sent. ${email.value ? `My answer goes to ${email.value}.` : "Thank you."}`;
      letter.reset(); // the answer comes after it, because it empties that too
      measure();
      answer.replaceChildren(sent, words);
    } catch (error) {
      console.error(error);
      answer.textContent = refused
        ? "That didn't work. Try again, or write to me on LinkedIn."
        : "No answer came back, so your message may not have arrived. Try again, or write to me on LinkedIn.";
    }
    message.readOnly = email.readOnly = false;
  };
  letter.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!message.readOnly) void send(); // after a second click it is already on its way
  });
}

// In Firefox, each link to the store of Chrome leads to the one of Firefox. Edge and the others use the store of Chrome.
if (navigator.userAgent.includes("Firefox/")) {
  for (const link of document.querySelectorAll('a[href^="https://chromewebstore.google.com/"]')) link.href = "https://addons.mozilla.org/firefox/addon/url-shortener-goa04dev/";
}

// "Make a key": the key for somebody's own copy. It is made here and sent nowhere.
const makeKey = document.querySelector(".make-key");
makeKey?.addEventListener("click", () => {
  const output = makeKey.nextElementSibling, status = output.nextElementSibling; // a screen reader hears that it is copied, and not the key
  // Only one for each visit, so the key in Vercel and the key in the extension are the same.
  output.textContent ||= `sk_${Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  navigator.clipboard.writeText(output.textContent).then(
    () => {
      makeKey.textContent = "Copied. Copy it again";
      status.textContent = "Key copied.";
    },
    () => {
      makeKey.textContent = "Copy the key";
      status.textContent = "Your browser blocked the copy. The key is selected.";
      getSelection().selectAllChildren(output);
    }
  );
});
