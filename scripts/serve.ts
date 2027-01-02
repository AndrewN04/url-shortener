/**
 * Runs the site with Node.js alone: on your PC, in a container or on a server of your own.
 * Vercel and the other hosts that know server.ts do not need this file.
 * Run with: npm run dev, or npm start. Both take a port and a host: npm run dev -- -p 3006 -H 127.0.0.1
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { Readable } from "node:stream";
import { parseArgs } from "node:util";
import { SECURITY_HEADERS } from "../lib/headers.ts";
import server from "../server.ts";

const TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
};

// Read once at the start, so no address can lead to a file outside of public/
const files = new Map(
  readdirSync("public", { recursive: true, encoding: "utf8" })
    .filter((name) => statSync(`public/${name}`).isFile())
    .map((name) => [`/${name.replaceAll("\\", "/")}`, readFileSync(`public/${name}`)])
);

async function respond(incoming: IncomingMessage, outgoing: ServerResponse) {
  // No browser and no proxy sends its next request before the answer. Unread answers would fill the memory
  if (!outgoing.socket) return void incoming.socket.destroy();

  // No address on this site, like "GET *". It gets no line in the log, or a stranger could fill the disk with them
  if (!incoming.url?.startsWith("/")) return void outgoing.writeHead(400).end();

  outgoing.setHeaders(new Headers(SECURITY_HEADERS));
  try {
    const { method = "GET", headers } = incoming;
    const url = new URL(`http://localhost${incoming.url}`);
    const isRead = method === "GET" || method === "HEAD";

    const file = isRead && files.get(url.pathname);
    if (file) {
      // Browsers ask for a part of a film when somebody jumps to a later second, and Safari before it plays at all
      const [, from, to] = (method === "GET" && /^bytes=(\d+)-(\d*)$/.exec(headers.range ?? "")) || [];
      const start = Number(from), last = Math.min(Number(to || Infinity), file.length - 1);
      const isPart = start <= last; // without a range, start is NaN
      // The bytes themselves and no copy: visitors that read slowly would fill the memory with copies
      const bytes = isPart ? file.subarray(start, last + 1) : file;
      outgoing.writeHead(isPart ? 206 : 200, {
        "Content-Type": TYPES[extname(url.pathname)] ?? "application/octet-stream",
        "Content-Length": bytes.length,
        "Accept-Ranges": "bytes",
        ...(isPart && { "Content-Range": `bytes ${start}-${last}/${file.length}` }),
        "Cache-Control": /^\/(fonts|demo|header)\//.test(url.pathname) ? "public, max-age=31536000, immutable" : "public, max-age=3600",
      }).end(bytes);
      return;
    }
    if (method === "TRACE") return void outgoing.writeHead(405).end(); // a Request cannot have this method

    const response = await server.fetch(new Request(url, {
      method,
      headers: headers as Record<string, string>,
      ...(!isRead && { body: Readable.toWeb(incoming), duplex: "half" }),
    }));
    outgoing.statusCode = response.status;
    outgoing.setHeaders(response.headers);
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500).end();
  }
}

const http = createServer((incoming, outgoing) => void respond(incoming, outgoing));
const { port = process.env["PORT"] ?? "3000", hostname = process.env["HOST"] } = parseArgs({
  options: { port: { type: "string", short: "p" }, hostname: { type: "string", short: "H" } },
}).values;
http.listen(Number(port), hostname, () => {
  console.log(`http://localhost:${(http.address() as AddressInfo).port}`);
});
// In a container nobody else ends the process. Requests that run get five seconds
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    http.close(() => process.exit());
    setTimeout(() => http.closeAllConnections(), 5_000);
  });
}
