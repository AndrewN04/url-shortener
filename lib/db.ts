import postgres from "postgres";
import { config } from "./config.ts";

/** Runs sql`SELECT ... ${value}` with every value as a parameter, and gives the rows. */
export type Sql = postgres.Sql;

// The type of a value, by its number in Postgres, for sql.typed(code, TEXT). The driver asks the database
// for each type that it does not get, and then the query waits twice as long for the network.
export const INTEGER = 23;
export const TEXT = 25;
export const TIMESTAMPTZ = 1184;
export const UUID = 2950;

const IDLE_SECONDS = 5;

// The client is made once and serves every request of this process
let sql: Sql | null = null;
let usedAt = 0;

export function getDb(): Sql {
    // Some hosts freeze the process between two requests, and its timers with it. Its connections can
    // be dead when it wakes up, and only the clock shows that time has passed.
    // The old client closes its connections by itself, and a request that still has it can go on.
    if (!sql || Date.now() - usedAt > IDLE_SECONDS * 1_000) sql = connect();
    usedAt = Date.now();
    return sql;
}

/** Makes a client. It checks the certificate of the database, unless the address says otherwise. */
export function connect(options?: { query_timeout: number }): Sql {
    const url = URL.parse(config.databaseUrl());
    if (!url || !/^postgres(ql)?:$/.test(url.protocol)) {
        throw new Error(
            "DATABASE_URL is not a valid URL of a Postgres database. It looks like " +
            "postgresql://user:password@host/database, with %23 for a # in the password, %2F for a / and %3F for a ?"
        );
    }

    // These names exist only inside a private network: localhost, a service in Docker, *.internal
    const isPrivate = /^[^.:]*$|\.internal$/.test(url.hostname);
    const sslmode =
        url.searchParams.get("sslmode") ?? url.searchParams.get("ssl") ?? (isPrivate ? "disable" : "verify-full");

    // Services add notes for other drivers here (pgbouncer, supa, schema). This one would hand them to the
    // server, which refuses an unknown setting, and would let the ssl names replace the settings below.
    for (const name of [...url.searchParams.keys()]) {
        if (!["host", "options", "channel_binding"].includes(name)) url.searchParams.delete(name);
    }

    return postgres(url.href, {
        ssl: sslmode !== "disable" && {
            // Some hosts keep a value on one line, with \n in it
            ca: process.env["DATABASE_CA_CERT"]?.replaceAll("\\n", "\n"),
            rejectUnauthorized: sslmode !== "no-verify",
        },
        max: 5, // small databases allow about 20 connections, and a host can run several processes
        idle_timeout: IDLE_SECONDS,
        connect_timeout: 10,
        backoff: 1, // after an outage, try again within a second and not within 20
        query_timeout: 5, // with the time to cancel it, an answer comes before the extension gives up
        // A pooler can give each query to another connection, and some never answer queries that come together
        prepare: false,
        max_pipeline: 1,
        fetch_types: false, // no query of ours has an array
        onnotice: () => {},
        unref_sockets: true, // a script ends when its work is done
        ...options,
    });
}

const ADVICE: [problem: RegExp, advice: string][] = [
    [/self-signed certificate|unable to (verify|get)/, "Put the CA certificate of the database into DATABASE_CA_CERT"],
    [/does not support SSL/, "If the database is in your own private network, add ?sslmode=disable to DATABASE_URL"],
];

/** Describe an error for a log, without the address and the user of the database */
export function describeError(error: unknown): string {
    // Node tries every address of a host, and gives one error for each
    const errors: ({ address?: string } | undefined)[] = error instanceof AggregateError ? error.errors : [error];
    const url = process.env["DATABASE_URL"];
    const { hostname, username } = (url && URL.parse(url)) || {};

    let text = errors.map(String).join(", ");
    for (const secret of [url, ...errors.map((one) => one?.address), hostname, username]) {
        if (secret) text = text.replaceAll(secret, "[database]");
    }
    const advice = ADVICE.find(([problem]) => problem.test(text))?.[1];
    return advice ? `${text}. ${advice} (docs/databases.md)` : text;
}
