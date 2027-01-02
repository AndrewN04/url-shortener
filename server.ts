/**
 * Every address of the site. A host like Vercel calls `fetch` for each request, and with Node.js alone
 * scripts/serve.ts does it. Only the files in public/ never get here.
 */
import { contactPage } from "./app/contact.ts";
import { health } from "./app/health.ts";
import { homePage } from "./app/home.ts";
import { endLink } from "./app/end-link.ts";
import { createKey, listKeys, proveKey, revokeKey } from "./app/keys.ts";
import { followLink } from "./app/link.ts";
import { privacyPage } from "./app/privacy.ts";
import { shorten } from "./app/shorten.ts";
import { API_HEADERS, SECURITY_HEADERS } from "./lib/headers.ts";
import { linkProblemPage } from "./lib/link-page.ts";

/** The methods of each address that takes more than a GET */
const API: Record<string, string> = {
  "/api/v1/shorten": "POST, OPTIONS",
  "/api/v1/links/revoke": "POST, OPTIONS",
  "/api/v1/keys": "GET, HEAD, POST, OPTIONS",
  "/api/v1/keys/revoke": "POST, OPTIONS",
};

function answer(request: Request, path: string): Response | Promise<Response> {
  const method = request.method === "HEAD" ? "GET" : request.method; // the host leaves the body out

  switch (`${method} ${path}`) {
    case "GET /":
      return homePage();
    case "GET /privacy":
      return privacyPage();
    case "GET /contact":
      return contactPage();
    case "GET /health":
      return health();
    case "POST /api/v1/shorten":
      return shorten(request);
    case "POST /api/v1/links/revoke":
      return endLink(request);
    case "GET /api/v1/keys":
      return listKeys(request);
    case "POST /api/v1/keys":
      return createKey(request);
    case "POST /api/v1/keys/revoke":
      return revokeKey(request);
    case "GET /api/v1/keys/proof":
      return proveKey(request);
  }

  const methods = API[path];
  if (method === "GET" && !methods) {
    const code = path.slice(1);
    return code.includes("/") ? linkProblemPage("missing") : followLink(decode(code));
  }
  return new Response(null, {
    status: method === "OPTIONS" ? 204 : 405,
    headers: { Allow: methods ?? "GET, HEAD, OPTIONS" },
  });
}

/** A part of an address as the visitor sees it. A broken one, like %zz, stays as it is. */
function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    let response: Response;
    try {
      response = await answer(request, pathname.replace(/\/$/, "") || "/"); // a slash at the end changes nothing
    } catch (error) {
      console.error(error);
      response = new Response(null, { status: 500 });
    }
    const headers = { ...SECURITY_HEADERS, ...(pathname.startsWith("/api/") && API_HEADERS) };
    for (const [name, value] of Object.entries(headers)) {
      if (!response.headers.has(name)) response.headers.set(name, value); // the contact page has a policy of its own
    }
    return response;
  },
};
