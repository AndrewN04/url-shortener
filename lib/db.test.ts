import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connect, describeError } from "@/lib/db";

// Only these tests use the real driver. It makes no connection before the first query.
const { default: driver } = await vi.importActual<{ default: typeof postgres }>("postgres");

const URL = "postgresql://owner:s3cret@db.example.com/links";

beforeEach(() => {
    vi.stubEnv("DATABASE_URL", URL);
});

afterEach(() => {
    vi.unstubAllEnvs();
});

describe("connect", () => {
    /** What the driver makes of the address and our settings */
    const settings = (url = URL) => {
        vi.stubEnv("DATABASE_URL", url);
        connect();
        return driver(...(vi.mocked(postgres).mock.lastCall as Parameters<typeof driver>)).options;
    };

    it("should keep every part of the address", () => {
        expect(settings("postgres://owner.ref:p%23%2F@db.example.com:6543/links?sslmode=require")).toMatchObject({
            user: "owner.ref",
            pass: "p#/",
            host: ["db.example.com"],
            port: [6543],
            database: "links",
        });
    });

    it.each([
        URL,
        `${URL}?sslmode=require&channel_binding=require`,
        `${URL}?sslmode=prefer`,
        `${URL}?sslmode=verify-full&sslrootcert=system`,
        `${URL}?sslmode=`,
        "postgresql://owner@127.0.0.1/links",
        "postgresql://owner@[2001:db8::1]/links",
        "postgresql://owner@localhost/links?sslmode=require",
        "postgresql://owner@localhost/links?ssl=true&sslnegotiation=direct",
    ])("should check the certificate with %s", (url) => {
        expect(settings(url).ssl).toEqual({ rejectUnauthorized: true });
    });

    it.each([
        "postgresql://owner@localhost/links",
        "postgresql://owner@db:5432/links",
        "postgresql://owner@postgres.railway.internal/links",
        "postgresql://owner@localhost/links?host=/cloudsql/project:region:name",
        `${URL}?sslmode=disable`,
    ])("should not use TLS with %s", (url) => {
        expect(settings(url).ssl).toBe(false);
    });

    it("should accept every certificate only when the address says so", () => {
        expect(settings(`${URL}?sslmode=no-verify`).ssl).toEqual({ rejectUnauthorized: false });
    });

    it.each(["first line\nlast line", "first line\\nlast line"])("should trust the CA in DATABASE_CA_CERT: %j", (value) => {
        vi.stubEnv("DATABASE_CA_CERT", value);
        expect(settings(`${URL}?ssl=true&sslmode=verify-full&sslrootcert=/ca.crt`).ssl).toEqual({
            ca: "first line\nlast line",
            rejectUnauthorized: true,
        });
    });

    it("should leave out what the database does not know", () => {
        const { connection, max } = settings(`${URL}?pgbouncer=true&supa=base-pooler.x&max=1&options=-c%20a%3Db`);
        expect(connection).toEqual({ application_name: "postgres.js", options: "-c a=b" });
        expect(max).toBe(5);
    });

    it("should send one query at a time, without prepared statements, as a pooler needs it", () => {
        expect(settings()).toMatchObject({
            prepare: false, max_pipeline: 1, fetch_types: false, connect_timeout: 10, query_timeout: 5, idle_timeout: 5,
        });
    });

    it("should try again within a second after an outage, and keep no script running", () => {
        expect(settings()).toMatchObject({ backoff: 1, unref_sockets: true }); // without them: up to 20 seconds, and 5 seconds
    });

    it("should find the socket of the database", () => {
        expect(settings("postgresql://owner@localhost/links?host=/cloudsql/project:region:name").path)
            .toBe("/cloudsql/project:region:name/.s.PGSQL.5432");
    });

    it.each([
        `psql ${URL}`,
        `"${URL}"`,
        "postgresql://owner:p#ss@db.example.com/links",
        "postgresql://owner:p/ss@db.example.com/links",
        "https://owner.example.com",
        "db.example.com",
    ])("should refuse %s, without showing it", (url) => {
        expect(() => settings(url)).toThrow("DATABASE_URL is not a valid URL of a Postgres database");
        expect(() => settings(url)).not.toThrow(/owner|example/);
    });
});

describe("getDb", () => {
    it("should keep its client, but not after a pause in which the process may have slept", async () => {
        vi.resetModules();
        const { getDb } = await import("@/lib/db");
        vi.useFakeTimers({ toFake: ["Date"] });

        const first = getDb();
        vi.setSystemTime(Date.now() + 5_000);
        expect(getDb()).toBe(first);
        vi.setSystemTime(Date.now() + 5_001);
        expect(getDb()).not.toBe(first);

        vi.useRealTimers();
    });
});

describe("describeError", () => {
    const at = (address: string, message: string) => Object.assign(new Error(message), { address });
    const refused = (address: string) => at(address, `connect ECONNREFUSED ${address}:5432`);

    // The texts of Postgres, of the driver and of Node.js
    it.each([
        ["the whole address", new Error(`cannot read ${URL}`), "Error: cannot read [database]"],
        ["the host", new Error("write CONNECT_TIMEOUT db.example.com:5432"), "Error: write CONNECT_TIMEOUT [database]:5432"],
        ["the IP address", refused("192.0.2.7"), "Error: connect ECONNREFUSED [database]:5432"],
        [
            "both IP addresses",
            new AggregateError([refused("2001:db8::7"), refused("192.0.2.7")]),
            "Error: connect ECONNREFUSED [database]:5432, Error: connect ECONNREFUSED [database]:5432",
        ],
        [
            "the whole path of a socket, although it contains the name of the user",
            at("/cloudsql/owner/.s.PGSQL.5432", "connect ENOENT /cloudsql/owner/.s.PGSQL.5432"),
            "Error: connect ENOENT [database]",
        ],
        [
            "the user",
            new Error('password authentication failed for user "owner"'),
            'Error: password authentication failed for user "[database]"',
        ],
        [
            "the host when the certificate is for another one",
            new Error("Hostname/IP does not match certificate's altnames: Host: db.example.com. is not in the cert's altnames: DNS:other"),
            "Error: Hostname/IP does not match certificate's altnames: Host: [database]. is not in the cert's altnames: DNS:other",
        ],
    ])("should leave out %s", (_, error, expected) => {
        expect(describeError(error)).toBe(expected);
    });

    it.each([
        ["self-signed certificate in certificate chain", "DATABASE_CA_CERT"],
        ["self-signed certificate", "DATABASE_CA_CERT"],
        ["unable to verify the first certificate", "DATABASE_CA_CERT"],
        ["unable to get local issuer certificate", "DATABASE_CA_CERT"],
        ["The server does not support SSL connections", "add ?sslmode=disable"],
    ])("should say what to do about: %s", (message, advice) => {
        expect(describeError(new Error(message))).toMatch(`Error: ${message}. `);
        expect(describeError(new Error(message))).toContain(advice);
    });

    it.each([undefined, "psql"])("should keep the whole text when DATABASE_URL is %s", (url) => {
        vi.stubEnv("DATABASE_URL", url);
        expect(describeError("Missing DATABASE_URL")).toBe("Missing DATABASE_URL");
        expect(describeError(undefined)).toBe("undefined");
    });
});
