import { CHROME_STORE_URL, REPO_URL, contactUrl, htmlPage, isOriginal, measured, tape } from "../lib/html.ts";

const LONG =
  "https://www.example.com/workshop/hand-tools/measuring/how-to-read-a-tape-measure?utm_source=newsletter&utm_campaign=new-year&ref=friend#sixteenths";
const SHORT = "go.a04.dev/hT7mK2pQx9Rb";

// Browsers keep the files of the demo for a year, so a new film needs new names
const DEMO_SECONDS = 24;
const DEMO_STEPS = [
  "A long address is printed on a tape measure. It has 146 characters.",
  "Somebody right-clicks the page, picks “Shorten this page”, keeps the 7 days and presses “Shorten link”.",
  "The tape snaps back to the short link, with 23 characters.",
  "The link goes into a message, and a tap on it opens the page.",
  "Seven days pass. Each day, the tape goes back a little.",
  "Now the link opens a page that says: This link has ended.",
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

export function homePage(): Response {
  return isOriginal() ? original() : copy();
}

/** go.a04.dev: shows the product. */
function original() {
  return htmlPage({
    title: "go.a04.dev: short links, not for long",
    description: "Turn any page into a short link, and choose when it stops working.",
    main: `
<h1><span class="wide">Not</span> for <span class="snap">long.</span></h1>
<div class="intro">
<p>Turn any page into a short link, and choose when it stops working.</p>
<p class="actions"><a class="button filled" href="#own">Set up your own</a> <a class="button" href="${CHROME_STORE_URL}">Get the extension</a></p>
</div>

<figure class="demo" id="demo">
<video muted loop playsinline preload="none" aria-label="Demo without sound: a long address becomes a short link. The steps are described below.">
<source src="/demo/wide.mp4" type='video/mp4; codecs="avc1.64002A"' media="(min-width: 62.5em)">
<source src="/demo/wide.webm" type='video/webm; codecs="vp09.00.40.08"' media="(min-width: 62.5em)">
<source src="/demo/tall.mp4" type='video/mp4; codecs="avc1.64002A"'>
<source src="/demo/tall.webm" type='video/webm; codecs="vp09.00.41.08"'>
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
    rest: `<section class="stage">
<div class="pin">
<h2>How long is it?</h2>
${measured(LONG, { hidden: true })}
<p class="count"><b>${LONG.length}</b> <span>characters. <span>That almost fills a text message.</span></span></p>
${measured(SHORT)}
<p class="count"><b>${SHORT.length}</b> <span>characters. Nobody can guess the last 12.</span></p>
</div>
</section>
${tape(`<section>
<h2>How long does it last?</h2>
<div class="month" aria-hidden="true">${"<i></i>".repeat(30)}</div>
<ul class="times">
<li><b>1 hour</b></li>
<li><b>1 day</b></li>
<li><b>7 days</b> <span>by default</span></li>
<li><b>30 days</b></li>
<li><b>No end</b></li>
</ul>
<p class="count">Or any other time, from one minute up.</p>
<dl class="life">
<div><dt>Until the end</dt><dd>The link goes straight to the page. No cookies, no click count.</dd></div>
<div><dt>After the end</dt><dd>The link says that it has ended, and never leads anywhere else.</dd></div>
</dl>
</section>

<section id="own">
<h2>Set up your own.</h2>
<p class="lead">Only I can make links here. You need your own server, which is free for personal use.</p>
<ol class="steps">
<li>
<h3>Make a key</h3>
<p>It's your password for making links. This page doesn't save or send it, so keep it for steps 2 and 4.</p>
<button class="button filled make-key" type="button">Make a key</button>
<output class="case key"></output>
<noscript><p>Without JavaScript, make it in a terminal: <code>echo "sk_$(openssl rand -hex 32)"</code></p></noscript>
</li>
<li>
<h3>Create your server</h3>
<p>Sign in with GitHub, add the free database and paste your key.</p>
<a class="button" href="${DEPLOY_URL}" target="_blank" rel="noopener">Deploy to Vercel</a>
</li>
<li>
<h3>Add your domain</h3>
<p>Only if you want one. In your project at Vercel, open Settings, then Domains.</p>
</li>
<li>
<h3>Make a link</h3>
<p>Get the extension, and enter your address and your key. Then right-click any page.</p>
<p>Firefox, or no version 2 in the store yet? <a href="${REPO_URL}/tree/main/extension#install">Load it from GitHub</a>.</p>
<a class="button" href="${CHROME_STORE_URL}">Get the extension</a>
</li>
</ol>
<div class="own">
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
</section>`, { up: true })}`,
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
