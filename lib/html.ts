/**
 * Every page of the site is plain HTML with one style sheet (public/site.css) and small scripts
 * (public/site.js and public/js/). Each page works without the scripts. Nothing else runs in the
 * browser, so the strict Content-Security-Policy in lib/headers.ts needs one exception, for the
 * contact form.
 */
import { keep } from "./cdn.ts";

export const REPO_URL = "https://github.com/AndrewN04/url-shortener";
export const CHROME_STORE_URL =
  "https://chromewebstore.google.com/detail/url-shortener-goa04dev/ojghfmbjkmgabjencgeoganicpiehpgh";
export const LINKEDIN_URL = "https://www.linkedin.com/in/adn2004/";

/** The domain of this copy. Only Vercel tells it. */
const host = () => process.env["VERCEL_PROJECT_PRODUCTION_URL"];
/** The author's own copy. On every other one, no page may speak in the author's name. */
export const isOriginal = () => host() === "go.a04.dev";

/**
 * The key of the contact form at web3forms.com, only on the author's own copy. Every visitor can read it in the page.
 * It stands in the settings, so that no copy of this code sends its messages to the author.
 */
export const formKey = () => (isOriginal() ? process.env["WEB3FORMS_ACCESS_KEY"]?.trim() : undefined);
/** Where somebody reaches the author */
export const contactUrl = () => (formKey() ? "/contact" : LINKEDIN_URL);

/** A piece of tape. Its hook is at the lower end, or at the upper one. */
export const tape = (print: string, { up = false } = {}) => `<div class="tape${up ? " up" : ""}">
<div class="print">
${print}
</div>
</div>`;

/** An address printed on the tape: one tick for each character, a number at every tenth. */
export function measured(address: string, { ticks = address.length, hidden = false } = {}): string {
  const tens = "<i></i>".repeat(Math.floor(ticks / 10));
  const code = address.padEnd(ticks).replaceAll("&", "&amp;");
  return `<div class="measured"${hidden ? ' aria-hidden="true"' : ""}><code>${code}</code><span class="tens" aria-hidden="true">${tens}</span></div>`;
}

interface Page {
  title: string;
  description: string;
  /** Trusted HTML for the tape that comes out of the header. Never put text from a request in here. */
  main: string;
  /** What comes after this tape. It ends with a second tape, which goes into the footer. */
  rest?: string;
  /** The address of the page, when the header has a link to it. */
  path?: string;
  status?: number;
  /** Without them, the network of the host keeps the page. */
  headers?: Record<string, string>;
}

export function htmlPage({ title, description, main, rest = "", path, status = 200, headers = keep() }: Page): Response {
  const original = isOriginal();
  const name = host() ?? "Short links";
  const link = (address: string, name: string) =>
    `<li><a href="${address}"${address === path ? ' aria-current="page"' : ""}>${name}</a></li>`;
  const links = [
    link(REPO_URL, "GitHub"),
    ...(original ? [link(CHROME_STORE_URL, "Extension")] : []),
    link("/privacy", "Privacy"),
    ...(formKey() ? [link("/contact", "Contact")] : []),
  ].join("\n");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#ffd21a">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
${original ? '<meta property="og:image" content="https://go.a04.dev/og.png">\n<meta name="twitter:card" content="summary_large_image">\n' : ""}<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/anybody.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">
<script src="/site.js" defer></script>
<script src="/js/header.js"></script>
</head>
<body>
<header>
<a class="brand${name.length > 12 ? " long" : ""}" href="/"><img src="/icon.svg" alt="" width="30" height="30"><span>${name}</span></a>
<a class="release" href="#top" aria-label="Back to the top" title="Back to the top">
<picture><source srcset="/header/phone.webp" media="(max-width: 28rem)"><img src="/header/wide.webp" alt=""></picture>
<img src="/header/button.webp" alt="" width="37" height="16">
</a>
<nav aria-label="Site">
<div class="blade">
<ul>
${links}
</ul>
<img src="/header/hook.webp" alt="" width="18" height="50">
<div class="more" aria-hidden="true">${"<i></i>".repeat(16)}</div>
</div>
</nav>
</header>
<main>
${tape(main)}
${rest}
</main>
<footer class="case${rest ? " mouth" : ""}">
<ul>
${links}
</ul>
<p>${original ? '<a class="maker" href="https://a04.dev">a04.dev</a>' : `This site runs <a href="${REPO_URL}">url-shortener</a>.`}</p>
</footer>
</body>
</html>
`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...headers } });
}
