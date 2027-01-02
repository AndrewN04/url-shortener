// The red button of the tape measure: the tape and the page snap back to the top. Without this script it is a link to the top.
// This file stands in the head without "defer", so the body waits for the style sheet. Otherwise Chrome opens the next page before it
// has read the rule for the change of pages (@view-transition), and leaves the change out.
addEventListener("click", (event) => {
  if (!event.target.closest(".release")) return;
  event.preventDefault();
  const top = () => scrollTo({ top: 0, behavior: "instant" });
  if (scrollY && document.startViewTransition) document.startViewTransition(top);
  else top();
});

// A browser that ties no motion to scrolling: the script pulls the tape.
if (!CSS.supports("animation-timeline: scroll()")) {
  const pull = () => {
    document.querySelector(".brand").style.setProperty("--up", `min(${scrollY}px, var(--head) - var(--bar))`);
    document.querySelector(".blade").style.setProperty("--out", Math.min(1, scrollY / Math.max(document.documentElement.scrollHeight - innerHeight, 1440)));
  };
  addEventListener("scroll", pull, { passive: true });
  addEventListener("pageshow", pull);
}
