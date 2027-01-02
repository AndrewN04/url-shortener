// The red button of the tape measure: on the home page, the tape and the page snap back to the top. Elsewhere it is a link to the home page.
// This file stands in the head without "defer", so the body waits for the style sheet. Otherwise Chrome opens the next page before it
// has read the rule for the change of pages (@view-transition), and leaves the change out.
addEventListener("click", (event) => {
  if (location.pathname !== "/" || event.ctrlKey || event.metaKey || event.shiftKey || !event.target.closest(".brand")) return;
  event.preventDefault();
  const top = () => scrollTo({ top: 0, behavior: "instant" });
  if (scrollY && document.startViewTransition) document.startViewTransition(top);
  else top();
});

// A browser that ties no motion to scrolling: the script pulls the tape.
if (!CSS.supports("animation-timeline: scroll()")) {
  const pull = () => {
    document.querySelector(".blade").style.setProperty("--out", Math.min(1, scrollY / Math.max(document.documentElement.scrollHeight - innerHeight, 1440)));
  };
  addEventListener("scroll", pull, { passive: true });
  addEventListener("pageshow", pull);
}
