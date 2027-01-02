/**
 * The headers of every answer. On Vercel the files in public/ never reach server.ts,
 * so vercel.json has the same list for them.
 */
export const SECURITY_HEADERS = {
  // The pages are plain HTML with styles and scripts only from this site (lib/html.ts),
  // so nothing else has to be allowed.
  "Content-Security-Policy": [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self'",
    "media-src 'self'",
    "font-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

export const FORM_HOST = "https://api.web3forms.com";
/**
 * The contact page sends its form there. No other page may send anything to another site.
 * Without JavaScript, the browser then goes on to a page of web3forms.com, and Chrome asks this policy for that too.
 */
export const FORM_POLICY = {
  "Content-Security-Policy": SECURITY_HEADERS["Content-Security-Policy"].replace(
    "form-action 'none'",
    `form-action ${FORM_HOST} https://web3forms.com; connect-src ${FORM_HOST}`
  ),
};

/** The home page may read its own film, for the browsers that cannot show it in the page by themselves (public/js/film.js). */
export const FILM_POLICY = {
  "Content-Security-Policy": `${SECURITY_HEADERS["Content-Security-Policy"]}; connect-src 'self'`,
};

// The extension calls the API from its own origin. A request needs an API key or gets no secret, and
// there are no cookies, so a website that calls the API can do no more than any other client.
export const API_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Expose-Headers": "Retry-After, X-RateLimit-Remaining, X-RateLimit-Reset",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store", // an answer can hold a key
};
