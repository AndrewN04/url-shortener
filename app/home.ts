import { CHROME_STORE_URL, REPO_URL, contactUrl, htmlPage, isOriginal, measured, tape } from "../lib/html.ts";

const LONG =
  "https://www.example.com/workshop/hand-tools/measuring/how-to-read-a-tape-measure?utm_source=newsletter&utm_campaign=new-year&ref=friend#sixteenths";
const SHORT = "go.a04.dev/hT7mK2pQx9Rb";

// Browsers keep the files of the demo for a year, so a new film needs new names
const DEMO_SECONDS = 24;
const DEMO_STEPS = [
  "A tape measure is pulled out. The address on its tape has 146 characters.",
  "Somebody right-clicks the page with this address, picks “Shorten this page”, keeps the 7 days and presses “Shorten link”.",
  "The tape snaps back. What is left is the short link, with 23 characters.",
  "The link goes into a message. A tap on it opens the page.",
  "Seven days pass, and the tape goes back into the case a little more with each of them.",
  "After that, the same link opens a page that says: This link has ended. Then the tape is pulled out again, and the demo starts over.",
];

// Copies this repository, makes a Neon database, and asks for one value. The build of the copy does the rest (scripts/setup.ts).
const DEPLOY_URL = `https://vercel.com/new/clone?${new URLSearchParams({
  "repository-url": REPO_URL,
  "project-name": "short-links",
  "repository-name": "short-links",
  stores: JSON.stringify([{ type: "integration", integrationSlug: "neon", productSlug: "neon", protocol: "storage" }]),
  env: "API_KEY",
  envDescription: "The key that lets you make links. Open the link, click Make a key, and paste it here.",
  envLink: "https://go.a04.dev/#own",
})}`.replaceAll("&", "&amp;");

export function homePage(): Response {
  return isOriginal() ? original() : copy();
}

/** go.a04.dev: shows the product. */
function original() {
  return htmlPage({
    title: "go.a04.dev: short links, not for long",
    description: `A self-hosted link shortener. It turns a long address into one with ${SHORT.length} characters that stops working by itself.`,
    main: `
<h1><span class="wide">Not</span> for <span class="snap">long.</span></h1>
<div class="intro">
<p>This is my own link shortener. It turns a long address into one with ${SHORT.length} characters that works for a week and then stops, unless I choose another time or no end.</p>
<p class="actions"><a class="button filled" href="#own">Run your own copy</a> <a class="button" href="${CHROME_STORE_URL}">Get the extension</a></p>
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

<p class="note"><strong>Did somebody send you a go.a04.dev link?</strong> Only I can make them. If yours has stopped working, ask for a new one. If it leads somewhere bad, <a href="${contactUrl()}">tell me</a>.</p>
`,
    rest: `<section class="stage">
<div class="pin">
<h2>How long is it?</h2>
${measured(LONG, { hidden: true })}
<p class="count"><b>${LONG.length}</b> <span>characters. <span>Too long for this page, and for most messages.</span></span></p>
${measured(SHORT)}
<p class="count"><b>${SHORT.length}</b> <span>characters. The last 12 are random, so nobody can guess the next link.</span></p>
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
<p class="count">These are the choices in the extension. Any other time works too, from one minute up.</p>
<dl class="life">
<div><dt>Until the end</dt><dd>Whoever opens the link goes straight to the address. No page in between, no cookie, no click count.</dd></div>
<div><dt>After the end</dt><dd>The link shows a page that says it has ended (status <code>410</code>). It never leads anywhere else.</dd></div>
</dl>
</section>

<section id="own">
<h2>Run your own copy.</h2>
<p class="lead">This one is mine, so only I can make links here. The code is public, and with Vercel a copy of your own needs no terminal. For personal, non-commercial use it then costs nothing but your domain.</p>
<ol class="steps">
<li>
<h3>Make a key</h3>
<p>The key is the password of your copy: only somebody who has it can make links there. It does not work on go.a04.dev. This button makes a random one in your browser, and this page neither saves nor sends it. Vercel asks for it in step 2.</p>
<button class="button filled make-key" type="button">Make a key</button>
<output class="case key"></output>
<noscript><p>Without JavaScript, make it in a terminal: <code>echo "sk_$(openssl rand -hex 32)"</code></p></noscript>
</li>
<li>
<h3>Deploy it</h3>
<p>Vercel copies the code to your GitHub account, makes a new database for you and asks for the key. Choose the free plan for the database. This page stays open.</p>
<a class="button" href="${DEPLOY_URL}" target="_blank" rel="noopener">Deploy to Vercel</a>
</li>
<li>
<h3>Add your domain</h3>
<p>In your new project, open Settings, then Domains. Vercel shows the record to add where you bought the domain.</p>
</li>
<li>
<h3>Make a link</h3>
<p>Save your address and the key in the settings of the extension. Then right-click any page. For Firefox, <a href="${REPO_URL}/tree/main/extension#firefox">load the extension from GitHub</a>.</p>
<a class="button" href="${CHROME_STORE_URL}">Get the extension</a>
</li>
</ol>
<div class="own">
<div>
<h3>Not on Vercel?</h3>
<p>It also runs on Netlify, on any other host with Node.js or Docker, and on a server of your own.</p>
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
<p>Make one in step 1 and put it into <code>API_KEY</code> in the settings of your copy, in place of the old one. Deploy again, then save it in the extension. The old key stops working, and your links stay.</p>
<p class="actions"><a class="button" href="${REPO_URL}/blob/main/docs/hosting.md#change-the-key">Read how to change the key</a></p>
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
<p>This is a private link shortener. Its owner turns long addresses into short ones, and chooses when each of them stops working.</p>
<p class="actions"><a class="button" href="${REPO_URL}/blob/main/docs/hosting.md">Run your own copy</a></p>
</div>
<p class="note"><strong>Did somebody send you a link from here?</strong> Only the owner of this site can make them. If yours has stopped working, ask the person who sent it for a new one.</p>
`,
  });
}
