/** The page that a visitor sees when a short link leads nowhere. */
import { config } from "./config.ts";
import { htmlPage, measured } from "./html.ts";

type LinkProblem = "missing" | "expired" | "unavailable";

interface Detail {
  /** What stood after the slash. */
  code?: string;
  /** When the link stopped working. */
  ended?: Date;
}

const ABOUT = `<p class="about">This is a link shortener. <a href="/">See how it works</a>.</p>`;

/** The date and the time in UTC. site.js turns it into the time of the visitor. */
function moment(time: Date): string {
  const words = time.toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });
  return `<time datetime="${time.toISOString()}">${words} UTC</time>`;
}

/** Measures the code, because most links that do not exist were not copied completely. */
function wrongCode(code: string): string {
  const { codeLength } = config;
  const difference = code.length - codeLength;
  const hint =
    difference < 0
      ? ` of ${codeLength} characters. The end is missing.`
      : difference > 0
        ? ` characters after the slash. That is ${difference} too many.`
        : " characters, but one of them is wrong. Capital letters count.";
  // Show only what can be a part of a link, never a text of the visitor's own.
  const shown = /^[a-zA-Z0-9]+$/.test(code) && difference <= 0 ? measured(code, { ticks: codeLength }) : "";
  return `${shown}<p class="count"><b>${code.length}</b>${hint}</p>`;
}

export function linkProblemPage(problem: LinkProblem, { code, ended }: Detail = {}): Response {
  if (problem === "expired") {
    return htmlPage({
      status: 410,
      title: "This link has ended",
      description: "This short link has stopped working.",
      main: `<h1 class="ended"><span class="wide">This link</span> has <span class="snap">ended.</span></h1>
<div class="intro"><p>${ended ? `It stopped working on ${moment(ended)}. ` : ""}Do you still need it? Ask the person who sent it for a new one.</p></div>
${ABOUT}`,
    });
  }

  if (problem === "unavailable") {
    return htmlPage({
      status: 503,
      headers: { "Retry-After": "60" },
      title: "Try again in a minute",
      description: "This short link could not be looked up.",
      main: `<h1 class="later"><span class="wide">Not right</span> <span class="snap">now.</span></h1>
<div class="intro"><p>The link may be fine. Wait a minute, then try again.</p>
<p class="actions"><a class="button filled" href="">Try again</a></p></div>
${ABOUT}`,
    });
  }

  return htmlPage({
    status: 404,
    title: "No such link",
    description: "This address does not lead anywhere.",
    main: `<h1 class="missing"><span class="wide">No such</span> <span class="snap">link.</span></h1>
<div class="intro"><p>Copy the whole link again, or ask the person who sent it.</p></div>
${code ? wrongCode(code) : ""}
${ABOUT}`,
  });
}
