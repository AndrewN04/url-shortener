// Every page works without this file.
const still = matchMedia("(prefers-reduced-motion: reduce)");

// "Let go": the whole page runs back into the case, like the blade of a tape measure.
const letGo = document.querySelector(".let-go");
if (letGo) {
  // A CSS inch is 96 pixels. The page gets longer and shorter: with a turned phone, with zoom, with an opened text.
  new ResizeObserver(([{ contentRect }]) => {
    letGo.previousElementSibling.textContent = `You have pulled out ${Math.round(contentRect.height / 96)} inches of tape.`;
  }).observe(document.querySelector(".tape"));

  letGo.addEventListener("click", (event) => {
    if (still.matches) return; // the browser jumps to the top
    event.preventDefault();
    const from = scrollY;
    const start = performance.now();
    requestAnimationFrame(function pull(now) {
      const done = Math.min(1, (now - start) / 420);
      scrollTo({ top: from * (1 - done ** 3), behavior: "instant" });
      if (done < 1) return requestAnimationFrame(pull);
      document.querySelector("main").animate({ translate: ["0", "0 -4px", "0"] }, { duration: 120, easing: "ease-out" });
      document.querySelector(".brand").focus({ preventScroll: true });
    });
  });
}

// The demo plays while it is on the screen, unless somebody paused it or asked their system for less motion.
const video = document.querySelector(".demo video");
if (video) {
  const demo = video.parentElement;
  const play = document.querySelector(".play");
  const seconds = document.querySelector(".seconds");
  let wanted = !still.matches;
  let visible = false;

  play.hidden = seconds.hidden = false;
  video.tabIndex = -1; // Firefox would stop there with the Tab key, but the button does the work
  demo.classList.toggle("waiting", !wanted); // the button stands on the picture, so that everybody sees that it is a film

  const update = () => {
    const should = wanted && visible;
    if (should && video.paused) video.play().catch(({ name }) => {
      if (name === "AbortError") return; // somebody scrolled away before it began
      wanted = false; // this browser starts no film by itself, for example an iPhone that saves power
      demo.classList.add("waiting");
      update();
    });
    if (!should) video.pause();
    if (wanted || video.currentTime) demo.classList.remove("waiting");
    play.textContent = wanted ? "Pause" : demo.classList.contains("waiting") ? "Play the demo" : "Play";
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }, { threshold: 0.3 }).observe(video);

  for (const element of [play, video]) {
    element.addEventListener("click", () => {
      wanted = !wanted;
      visible = true;
      update();
    });
  }
  seconds.addEventListener("input", () => {
    video.preload = "auto";
    video.currentTime = seconds.value;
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

// "Make a key": the key for somebody's own copy. It is made here and sent nowhere, the security policy allows no request.
const makeKey = document.querySelector(".make-key");
makeKey?.addEventListener("click", () => {
  const output = makeKey.nextElementSibling;
  // Only one for each visit, so the key in Vercel and the key in the extension are the same.
  output.textContent ||= `sk_${Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  navigator.clipboard.writeText(output.textContent).then(
    () => (makeKey.textContent = "Copied. Copy it again"),
    () => {
      makeKey.textContent = "Copy the key";
      getSelection().selectAllChildren(output);
    }
  );
});
