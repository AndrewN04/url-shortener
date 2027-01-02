import { keep } from "../lib/cdn.ts";
import { FILM_POLICY } from "../lib/headers.ts";
import { CHROME_STORE_URL, FIREFOX_STORE_URL, REPO_URL, contactUrl, htmlPage, isOriginal, measured, tape } from "../lib/html.ts";

const LONG =
  "https://www.example.com/workshop/hand-tools/measuring/how-to-read-a-tape-measure?utm_source=newsletter&utm_campaign=new-year&ref=friend#sixteenths";
const SHORT = "go.a04.dev/hT7mK2pQx9Rb";

// Browsers keep the files of the demo for a year, so a new film needs new names
const DEMO_SECONDS = 40;
const DEMO_STEPS = [
  "A long address is printed on a tape measure. It has 146 characters.",
  "Somebody right-clicks the page, picks “Shorten this page”, keeps the 7 days and presses “Shorten link”.",
  "The tape snaps back to the short link, with 23 characters.",
  "The link goes into a message, and a tap on it opens the page.",
  "Seven days pass. Each day, the tape goes back a little.",
  "Now the link opens a page that says: This link has ended.",
  "Somebody adds the extension, and its setup opens by itself.",
  "A click on “Create my server” opens Vercel.",
  "Five steps take a few minutes: sign in with GitHub, click Create, add a free database, click Deploy, come back.",
  "The extension connects to the new server, and the setup says: Ready.",
  "The tape snaps back to the address of the server, with 23 characters too.",
];

// Copies this repository, makes a Neon database, and asks for one value. The build of the copy does the rest (scripts/setup.ts).
const DEPLOY_URL = `https://vercel.com/new/clone?${new URLSearchParams({
  "repository-url": REPO_URL,
  "project-name": "short-links",
  "repository-name": "short-links",
  stores: JSON.stringify([{ type: "integration", integrationSlug: "neon", productSlug: "neon", protocol: "storage" }]),
  env: "API_KEY",
  envDescription: "Paste your key here. To make one, open the link and click Make a key.",
  envLink: "https://go.a04.dev/#own",
})}`.replaceAll("&", "&amp;");

/** The numbers of the parts in "Set up your own.": the button and the blade belong to step 4. */
const NUMBERS = "<i>1</i><i>2</i><i>3</i><i>4</i><i>4</i>";
/** The picture of one step in a narrow window. */
const PART = `<div class="part" aria-hidden="true"><canvas></canvas>${NUMBERS}</div>`;

/** The button that opens the list of stores. It works without the script, which only closes it again (public/site.js). */
const GET = `<details class="get">
<summary class="button">Get the extension <svg viewBox="0 0 12 8" aria-hidden="true"><path d="m1 1.5 5 5 5-5"/></svg></summary>
<div class="case stores">
<a href="${CHROME_STORE_URL}"><img src="/stores/chrome.svg" alt="" width="24" height="24" loading="lazy">Chrome</a>
<a href="${FIREFOX_STORE_URL}"><img src="/stores/firefox.svg" alt="" width="24" height="24" loading="lazy">Firefox</a>
</div>
</details>`;

export function homePage(): Response {
  return isOriginal() ? original() : copy();
}

/** go.a04.dev: shows the product. */
function original() {
  return htmlPage({
    headers: { ...keep(), ...FILM_POLICY },
    title: "go.a04.dev: short links, not for long",
    description: "Turn any page into a short link, and choose when it stops working.",
    main: `
<h1><span class="wide">Not</span> for <span class="snap">long.</span></h1>
<div class="intro">
<p>Turn any page into a short link, and choose when it stops working.</p>
<div class="actions"><a class="button filled" href="#own">Set up your own</a> ${GET}</div>
</div>

<link rel="preload" href="/demo/tall-3.webp" as="image" media="not all and (min-width: 62.5em)">
<link rel="preload" href="/demo/wide-3.webp" as="image" media="(min-width: 62.5em)">
<figure class="demo" id="demo">
<video muted loop playsinline preload="none" aria-label="Demo: a long address becomes a short link that ends after 7 days. Then somebody sets up a server of their own.">
<source src="/demo/wide-3.mp4" type='video/mp4; codecs="avc1.64002A"' media="(min-width: 62.5em)">
<source src="/demo/wide-3.webm" type='video/webm; codecs="vp09.00.40.08"' media="(min-width: 62.5em)">
<source src="/demo/tall-3.mp4" type='video/mp4; codecs="avc1.64002A"'>
<source src="/demo/tall-3.webm" type='video/webm; codecs="vp09.00.41.08"'>
</video>
<figcaption>
<button class="button play" type="button" hidden>Play</button>
<input class="seconds" type="range" min="0" max="${DEMO_SECONDS}" value="0" aria-label="Second of the demo" hidden>
<details>
<summary>What happens in the demo</summary>
<ol>
${DEMO_STEPS.map((step) => `<li>${step}</li>`).join("\n")}
</ol>
</details>
</figcaption>
</figure>

<p class="note"><strong>Got a go.a04.dev link?</strong> If it has ended, ask the sender for a new one. If it leads somewhere bad, <a href="${contactUrl()}">tell me</a>.</p>
`,
    rest: `<section class="stage moves">
<h2>How long is it?</h2>
<div class="pin">
${measured(LONG, { hidden: true })}
<p class="count"><b>${LONG.length}</b> <span>characters. <span>That almost fills a text message.</span></span></p>
${measured(SHORT)}
<p class="count"><b>${SHORT.length}</b> <span>characters. Nobody can guess the last 12.</span></p>
</div>
<img src="/stage/reel.webp" alt="" width="704" height="682" loading="lazy">
</section>
${tape(`<section class="last">
<h2 id="last">How long does it last?</h2>
<p class="lead">From one minute to no end.</p>
<div class="measure">
<picture><source media="screen and (max-width: 40rem)" srcset="/times/narrow.webp"><source media="screen and (max-width: 60rem)" srcset="/times/middle.webp"><img src="/times/wide.webp" alt="" width="924" height="782" loading="lazy"></picture>
<canvas aria-hidden="true"></canvas>
<p class="when">Stops working <b>after 7 days.</b></p>
<p class="hint">Drag the tape.</p>
<div class="grip" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="m12 11-5 5 5 5m8-10 5 5-5 5"/></svg></div>
<div class="press"></div>
<div class="hold"><input type="range" min="0" max="31" value="7" autocomplete="off" aria-labelledby="last"></div>
<div class="sides">
<ul class="times">
<li><b>1 hour</b></li>
<li><b>1 day</b></li>
<li><b>7 days</b> <span>by default</span></li>
<li><b>30 days</b></li>
<li><b>No end</b></li>
</ul>
<dl class="life">
<div><dt>Until the end</dt><dd><span>The link goes straight to the page.</span> <span>No cookies, no click count.</span></dd></div>
<div><dt>After the end</dt><dd><span>The link says that it has ended,</span> <span>and never leads anywhere else.</span></dd></div>
</dl>
<div class="over" aria-hidden="true"></div>
</div>
</div>
<p class="unseen" role="status"></p>
</section>

<section id="own">
<div class="build">
<div class="head">
<h2>Set up your own.</h2>
<p class="lead">Only I can make links here. You need your own server, which is free for personal use.</p>
</div>
<div class="bench" aria-hidden="true">
<img src="/own/parts.webp" alt="" width="1200" height="1115" loading="lazy">
<canvas></canvas>
${NUMBERS}
</div>
<ol class="steps">
<li>
<h3>Make a key</h3>
<p>It's your password for making links. This page doesn't save or send it, so keep it for steps 2 and 4.</p>
<button class="button filled make-key" type="button">Make a key</button>
<output class="case key" aria-live="off"></output>
<p class="unseen" role="status"></p>
<noscript><p>Without JavaScript, make it in a terminal: <code>echo "sk_$(openssl rand -hex 32)"</code></p></noscript>
${PART}
</li>
<li>
<h3>Create your server</h3>
<p>Sign in with GitHub, add the free database and paste your key.</p>
<a class="button" href="${DEPLOY_URL}" target="_blank" rel="noopener">Deploy to Vercel</a>
${PART}
</li>
<li>
<h3>Add your domain</h3>
<p>Only if you want one. In your project at Vercel, open Settings, then Domains.</p>
${PART}
</li>
<li>
<h3>Make a link</h3>
<p>Get the extension, and enter your address and your key. Then right-click any page.</p>
<p>Firefox, or no version 2 in the store yet? <a href="${REPO_URL}/tree/main/extension#install">Load it from GitHub</a>.</p>
${GET}
${PART}
</li>
</ol>
</div>
<div class="by-hand">
<div>
<h3>Not on Vercel?</h3>
<p>It also runs on Netlify, and anywhere with Node.js or Docker.</p>
<p class="actions"><a class="button" href="${REPO_URL}/blob/main/docs/hosting.md">Read the setup guide</a></p>
</div>
<ol class="case commands" aria-label="Commands">
<li>git clone ${REPO_URL}</li>
<li>cd url-shortener</li>
<li>npm ci</li>
<li>cp .env.example .env.local # fill it in</li>
<li>npm start</li>
</ol>
<div>
<h3>Need a new key?</h3>
<p>Make it in the settings of the extension. The guide helps if you lost yours.</p>
<p class="actions"><a class="button" href="${REPO_URL}/blob/main/docs/hosting.md#change-the-key">Read the key guide</a></p>
</div>
</div>
</section>`, { up: true })}
<script type="module" src="/js/stage.js"></script>
<script type="module" src="/js/times.js"></script>
<script type="module" src="/js/own.js"></script>`,
  });
}

/** Every other copy: says what the site is, and whom to ask. */
function copy() {
  return htmlPage({
    title: "Short links",
    description: "A private link shortener. Its owner makes the links, and anybody can open them.",
    main: `
<h1><span class="wide">Not</span> for <span class="snap">long.</span></h1>
<div class="intro">
<p>This is a private link shortener. Only its owner can make links here.</p>
<p class="actions"><a class="button" href="${REPO_URL}/blob/main/docs/hosting.md">Set up your own</a></p>
</div>
<p class="note"><strong>Got a link from here?</strong> If it has ended, ask the sender for a new one.</p>
`,
  });
}
