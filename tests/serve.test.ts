/**
 * Tests for scripts/serve.ts
 * They start the real server in a process of its own. Nothing here needs a database, so its address leads nowhere.
 */

import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { request, type IncomingMessage } from "node:http";
import { connect } from "node:net";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SECURITY_HEADERS } from "@/lib/headers";

let server: ChildProcess;
let port: number;

beforeAll(async () => {
    server = spawn(process.execPath, ["scripts/serve.ts", "-p", "0", "-H", "127.0.0.1"], {
        env: { ...process.env, DATABASE_URL: "postgresql://nobody@127.0.0.1:1/nothing" },
        stdio: ["ignore", "pipe", "inherit"],
    });
    const [line] = (await once(server.stdout!, "data")) as [Buffer];
    port = Number(/^http:\/\/localhost:(\d+)\n$/.exec(line.toString())![1]);
});

afterAll(() => void server.kill());

/** Sends the path exactly as it is. fetch() would resolve the dots first. */
async function send(method: string, path: string, body = "", headers = {}) {
    const sent = request({ host: "127.0.0.1", port, method, path, headers }).end(body);
    const [response] = (await once(sent, "response")) as [IncomingMessage];
    return { status: response.statusCode, headers: response.headers, body: Buffer.concat(await response.toArray()) };
}

/** Sends bytes that are no proper request, and gives the first line of the answer. */
async function sendRaw(text: string) {
    const socket = connect(port, "127.0.0.1");
    socket.write(text);
    const [answer] = (await once(socket, "data")) as [Buffer];
    socket.destroy();
    return answer.toString().split("\r\n")[0];
}

describe("the server for every other host", () => {
    it.each(["/site.css", "/site.js", "/icon.svg", "/", "/privacy"])("should send %s compressed to a browser that can read it", async (path) => {
        const plain = await send("GET", path);
        const { status, headers, body } = await send("GET", path, "", { "accept-encoding": "gzip, deflate, br" });
        expect([status, headers["content-encoding"], headers["content-length"], headers["content-type"]]).toEqual([200, "gzip", String(body.length), plain.headers["content-type"]]);
        expect(gunzipSync(body).equals(plain.body)).toBe(true);
        expect([plain.headers.vary, headers.vary]).toEqual(["Accept-Encoding", "Accept-Encoding"]); // for a network in front
        expect(plain.headers["content-encoding"]).toBeUndefined();

        const head = await send("HEAD", path, "", { "accept-encoding": "GZIP" });
        expect([head.status, head.headers["content-encoding"], head.body.length]).toEqual([200, "gzip", 0]);
        expect((await send("GET", path, "", { "accept-encoding": "br, gzip;Q=0" })).headers["content-encoding"]).toBeUndefined();
    });

    it("should leave pictures, parts of a file and the API as they are", async () => {
        const headers = { "accept-encoding": "gzip" };
        for (const [path, more] of [["/favicon.ico", {}], ["/fonts/anybody.woff2", {}], ["/site.css", { range: "bytes=0-9" }], ["/api/v1/keys", {}]] as const) {
            expect((await send("GET", path, "", { ...headers, ...more })).headers["content-encoding"], path).toBeUndefined();
        }
    });

    it.each([
        ["/site.css", "text/css; charset=utf-8", "public, max-age=3600"],
        ["/site.js?v=2", "text/javascript; charset=utf-8", "public, max-age=3600"],
        ["/icon.svg", "image/svg+xml", "public, max-age=3600"],
        ["/js/header.js", "text/javascript; charset=utf-8", "public, max-age=3600"],
        ["/fonts/anybody.woff2", "font/woff2", "public, max-age=31536000, immutable"],
    ])("should send the file %s", async (path, type, cache) => {
        const file = readFileSync(`public${path.split("?")[0]}`);
        const { status, headers, body } = await send("GET", path);
        expect([status, headers["content-type"], headers["cache-control"]]).toEqual([200, type, cache]);
        expect(body.equals(file)).toBe(true);

        const head = await send("HEAD", path);
        expect([head.status, head.headers["content-length"], head.body.length]).toEqual([200, String(file.length), 0]);
    });

    it("should let browsers keep the same files for a year as Vercel does", async () => {
        const { headers } = JSON.parse(readFileSync("vercel.json", "utf8")) as { headers: { source: string; headers: { value: string }[] }[] };
        const { source } = headers.find((entry) => entry.headers[0]!.value.endsWith("immutable"))!;
        const paths = readdirSync("public", { recursive: true, encoding: "utf8" }).filter((name) => name.includes(".")).map((name) => `/${name.replaceAll("\\", "/")}`);
        const kept = await Promise.all(paths.map(async (path) => (await send("HEAD", path)).headers["cache-control"]?.endsWith("immutable")));
        expect(paths.filter((_, i) => kept[i])).toEqual(paths.filter((path) => new RegExp(`^${source}$`).test(path)));
    });

    it.each([
        ["bytes=0-9", 0, 9],
        ["bytes=100-", 100, Infinity],
        ["bytes=5-99999999999", 5, Infinity],
    ])("should send the part %s of a file", async (range, from, to) => {
        const file = readFileSync("public/icon.svg");
        const last = Math.min(to, file.length - 1);
        const { status, headers, body } = await send("GET", "/icon.svg", "", { range });
        expect([status, headers["content-range"]]).toEqual([206, `bytes ${from}-${last}/${file.length}`]);
        expect(body.equals(file.subarray(from, last + 1))).toBe(true);
    });

    it.each([
        ["GET", "bytes=-5"],
        ["GET", "bytes=9-5"],
        ["GET", "bytes=99999999999-"],
        ["GET", "bytes=0-1,3-4"],
        ["HEAD", "bytes=0-9"],
    ])("should send the whole file for %s with %s", async (method, range) => {
        const { status, headers } = await send(method, "/icon.svg", "", { range });
        expect([status, headers["content-range"]]).toEqual([200, undefined]);
        expect(headers["content-length"]).toBe(String(readFileSync("public/icon.svg").length));
    });

    it.each(["/../package.json", "/%2e%2e/package.json", "/..%2f..%2fpackage.json", "/..\\package.json", "/fonts", "/SITE.CSS"])(
        "should not send a file for %s",
        async (path) => {
            const { status, body } = await send("GET", path);
            expect(status).toBe(404);
            expect(body.toString()).toContain("No such link");
        }
    );

    it("should send the pages", async () => {
        const { status, headers, body } = await send("GET", "/");
        expect([status, headers["content-type"]]).toEqual([200, "text/html; charset=utf-8"]);
        expect(body.toString()).toMatch(/^<!doctype html>[\s\S]*<\/html>\n$/);
    });

    it("should hand the body and the headers to the API", async () => {
        const { status, headers, body } = await send("POST", "/api/v1/shorten", "{}", { authorization: "Bearer sk_short" });
        expect([status, headers["access-control-allow-origin"]]).toEqual([401, "*"]);
        expect(JSON.parse(body.toString())).toEqual({ error: "Invalid API key format" });
    });

    it.each([["GET", "/site.css"], ["GET", "/"], ["GET", "/nope"], ["DELETE", "/site.css"], ["TRACE", "/"]])(
        "should protect the answer to %s %s",
        async (method, path) => {
            const { status, headers } = await send(method, path);
            expect(status).toBeLessThan(500);
            for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(headers[name.toLowerCase()]).toBe(value);
            expect(headers).not.toHaveProperty("x-powered-by");
        }
    );

    it("should go on after a broken request, a broken upload and requests that do not wait for an answer", async () => {
        expect(await sendRaw("BREW / HTTP/1.1\r\n\r\n")).toBe("HTTP/1.1 400 Bad Request");
        expect(await sendRaw("GET *:99999 HTTP/1.1\r\nHost: x\r\n\r\n")).toBe("HTTP/1.1 400 Bad Request");

        const upload = connect(port, "127.0.0.1");
        upload.write("POST /api/v1/shorten HTTP/1.1\r\nHost: x\r\nContent-Length: 1000\r\n\r\n{");
        setTimeout(() => upload.destroy(), 50);
        await once(upload, "close");

        const impatient = connect(port, "127.0.0.1");
        impatient.write("GET / HTTP/1.1\r\nHost: x\r\n\r\n".repeat(1000));
        impatient.on("error", () => {}).resume();
        await once(impatient, "close");

        expect((await send("GET", "/privacy")).status).toBe(200);
    });
});
