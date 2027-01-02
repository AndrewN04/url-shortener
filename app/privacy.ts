/**
 * The privacy policy of go.a04.dev and of the browser extension. The Chrome Web Store links to it,
 * and addons.mozilla.org has a copy of its text.
 * When the code stores, sends or deletes something else than before, change this page with it.
 */
import { config } from "../lib/config.ts";
import { LINKEDIN_URL, REPO_URL, formKey, htmlPage, isOriginal } from "../lib/html.ts";

export function privacyPage(): Response {
  return isOriginal() ? original() : copy();
}

/** What the software keeps, on every copy. */
const kept = ({ deleted, log }: { deleted: string; log: string }) => `<section>
<h2>How long it is kept</h2>
<dl class="kept">
<div><dt>Not at all</dt><dd><strong>Who opens a link.</strong> The server does not count or save the visit, and it saves no IP address. Only the log of the host, below, shows it.</dd></div>
${log}
<div><dt>${config.keepAddressDays} days after its end</dt><dd><strong>The full address behind a link.</strong> After these ${config.keepAddressDays} days, the next new link deletes it. A link that still works keeps its address.</dd></div>
<div><dt>${deleted}</dt><dd><strong>The rest of each link:</strong> its code and number, its dates and the key that made it. With that, the page of a dead link can say when it ended.</dd></div>
<div><dt>${deleted}</dt><dd><strong>Every API key,</strong> as a fingerprint (a SHA-256 hash) with its name and its dates. The key itself is never saved in the database.</dd></div>
</dl>
</section>`;

function original() {
  const hasForm = Boolean(formKey());
  return htmlPage({
    path: "/privacy",
    title: "Privacy policy of go.a04.dev",
    description: "What go.a04.dev and its browser extension keep, why, and for how long.",
    main: `
<h1 class="privacy">Privacy <span class="snap">policy</span></h1>
<div class="intro"><p>go.a04.dev has no accounts, no cookies, no ads and no analytics. This page says what the website and its extension do keep, why, and for how long.</p></div>

${kept({
  deleted: "Until I delete it",
  log: `<div><dt>Vercel decides</dt><dd><strong>The log of the host.</strong> Vercel runs this site, so it sees every request: the IP address with its city and country, the browser, the time and the address that was opened. I can read this log for a day at most, and I use it only to find faults and abuse. Vercel also uses it for its own purposes, and names no number of days. Its firewall can count the requests of an IP address for a few minutes and refuse them when there are too many.</dd></div>${
    hasForm
      ? `
<div><dt>About 3 months</dt><dd><strong>What you send with the <a href="/contact">contact form</a>:</strong> your message, and your email address if you give one. A service named Web3Forms brings both to my mailbox and keeps a copy for about 3 months. In my mailbox they stay until I delete them. I use them only to answer you and to fix what you tell me about.</dd></div>`
      : ""
  }`,
})}

<section class="text">
<h2>The browser extension</h2>
<p>It reads the address of a page or a link only when you open the extension there or pick it in the right-click menu. It reads nothing else on the page, and not your history.</p>
<p>“Shorten link” sends that address, the time that you chose and your API key to the server in the settings: go.a04.dev, or your own. This server also gets your key when you open the settings, or save or change a key there. For a new key, it gets the name that you choose. “End link” sends it the code of the link and your key. Like every website, it sees your IP address and the name and version of your browser.</p>
<p>“Create my server” makes a key and opens a page of Vercel, the company that runs your new server. This page gets a name for the server, the check code of the key and, like every website, your IP address. It does not get the key, and nobody can find the key from the check code. “I have no key” makes a key in the same way, for a server that you have already. Then you give the check code to your host yourself.</p>
<p>Until your server is ready, the extension asks it every few seconds, at each address that you used for it. Your key goes there only after the server has shown that it has the check code. “Keep my key” asks a new address for the same proof first. Vercel runs your server, so it can see everything that your server gets. Neon keeps its database. Both do it under their own terms, and I see nothing of it. On its free plan, Vercel may use your project to train AI until you choose Opt-Out there, under Team Settings, Data Preferences.</p>
<p>The extension sends nothing to anybody else, and it does not run in private windows.</p>
<p>It saves three things in your browser: your key, the address of your server and a list of your last 50 links. During the setup, it also saves the new key, the name of the server and each address that it asks. A link that has ended leaves the list the next time you open the list or make a link. With sync on, the maker of your browser, such as Google or Mozilla, copies the first two to your other devices, but only after the setup. To delete all three, remove the extension. The links themselves stay on the server.</p>
<p>The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.</p>
</section>

<section class="text">
<h2>Who else sees it</h2>
<p>Two companies in the United States see this data. Neon, a part of Databricks, keeps the database for me (<a href="https://www.databricks.com/legal/privacynotice">its privacy notice</a>). It can bring back what I delete there, but only for a short time. Vercel runs the site and uses its log for its own purposes too (<a href="https://vercel.com/legal/privacy-notice">its privacy notice</a>).</p>
${
  hasForm
    ? `<p>The contact form goes from your browser to Web3Forms, a company in India (<a href="https://web3forms.com/privacy">its privacy notice</a>). With your message it can save your IP address, your browser, the time and the page that you came from. To find spam, it can show your IP address and your email address to CleanTalk and Akismet. The company that runs my mailbox keeps the message for me too.</p>\n`
    : ""
}<p>I sell nothing and share nothing for advertising. I would give data to somebody else only if the law forces me to.</p>
</section>

<section class="text">
<h2>What you can ask for</h2>
<p>Ask me what I have about you, or ask me to correct or delete it. A long address can contain a name. If it is yours, ask me to delete the link. I am Andrew Nguyen, the only person behind this site, and you reach me ${hasForm ? 'with the <a href="/contact">contact form</a> or ' : ""}<a href="${LINKEDIN_URL}">on LinkedIn</a>.</p>
<p>Where the GDPR of the European Union or the United Kingdom applies, my legal basis is legitimate interest: without this data the site cannot send people to the right place, I cannot stop abuse, and I cannot answer you. You can then also object to this use, or ask me to limit it. You can complain to me, or to the data protection authority where you live.</p>
<p>The site is not made for children under 13.</p>
</section>

<section class="text">
<h2>Other copies, and changes</h2>
<p>Anybody can run a copy of this site. I cannot see those copies, so ask whoever runs them.</p>
<p>I last changed this page on January 2, 2027. The <a href="${REPO_URL}/commits/main/app">earlier versions</a> are public.</p>
</section>
`,
  });
}

/** Facts about the software. Who runs the copy, and where, only its owner can say: see docs/hosting.md. */
function copy() {
  return htmlPage({
    path: "/privacy",
    title: "Privacy",
    description: "What this link shortener keeps, and for how long.",
    main: `
<h1 class="privacy">Privacy <span class="snap">facts</span></h1>
<div class="intro"><p>This site has no accounts, no cookies, no ads and no analytics. This page says what its software does keep, and for how long.</p></div>

${kept({
  deleted: "Until the owner deletes it",
  log: `<div><dt>Ask the owner</dt><dd><strong>The log of the host.</strong> Whoever runs the server can see every request: the IP address, the browser, the time and the address that was opened. A hosting company usually keeps a log of them, and decides for how long.</dd></div>`,
})}

<section class="text">
<h2>Whom to ask</h2>
<p>The owner of this site decides what happens with this data. Ask them what they have about you, or ask them to correct or delete it.</p>
<p>The site runs <a href="${REPO_URL}">url-shortener</a>, and everybody can read its code. The people who write that code do not run this site, and they cannot see anything that it keeps.</p>
</section>
`,
  });
}
