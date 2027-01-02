/**
 * A database for the tests
 * Vitest loads this file before every test (setupFiles). It takes the place of the driver and sends each
 * query to SQLite in memory. So the routes and the scripts run their own SQL, and nothing leaves this machine.
 * SQLite is not Postgres: this shows what a query does to the rows, not how Postgres plans or locks it.
 */

import { randomUUID } from "node:crypto";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { vi } from "vitest";
import { migrations } from "@/lib/migrations";

vi.mock("postgres", () => ({ default: vi.fn(connect) }));

process.env["DATABASE_URL"] = "postgresql://tester:s3cret@db.example.com/links";

let db: DatabaseSync;
let outage: RegExp | null = null;

/** Every query that arrived since the last reset, in order */
export const queries: string[] = [];

/** Starts again with an empty database, with the tables of lib/migrations.ts unless told otherwise. */
export function resetDatabase({ tables = true } = {}) {
    db = new DatabaseSync(":memory:");
    db.function("gen_random_uuid", () => randomUUID());
    db.function("now", () => new Date().toISOString());
    db.function("pg_advisory_xact_lock", { varargs: true }, () => null);
    if (tables) migrations.forEach((migration) => db.exec(toSqlite(migration.sql)));
    outage = null;
    queries.length = 0;
}

/** From now on, each query that matches fails as if the connection was lost. */
export function breakDatabase(pattern = /./) {
    outage = pattern;
}

export function insert(table: string, row: Record<string, SQLInputValue>) {
    const columns = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${columns.join()}) VALUES (${columns.map((name) => `$${name}`).join()})`).run(row);
}

export function rows(table: string) {
    return db.prepare(`SELECT * FROM ${table}`).all();
}

/** What SQLite writes in another way, and the lock that it does not need: it runs one query at a time */
function toSqlite(sql: string) {
    return sql
        .replace(/LOCK TABLE [^;]+/, "")
        .replace(/DEFAULT (\w+\(\))/g, "DEFAULT ($1)")
        .replace(/ADD COLUMN IF NOT EXISTS (\w+) SERIAL/, "ADD COLUMN $1 INTEGER");
}

/** Gives the rows as the driver does, with each time as a Date. A text without values can hold several queries. */
function run(text: string, values?: SQLInputValue[]) {
    queries.push(text);
    if (outage?.test(text)) throw new Error("write CONNECTION_CLOSED db.example.com:5432");
    if (!values) return db.exec(toSqlite(text));

    const statement = db.prepare(toSqlite(text));
    const found = statement.all(Object.fromEntries(values.map((value, i) => [`$${i + 1}`, value])));
    const times = statement.columns().filter(({ type }) => type === "TIMESTAMPTZ").map(({ name }) => name);
    const read = ([name, value]: [string, unknown]) =>
        [name, value !== null && times.includes(name) ? new Date(value as string) : value];
    return found.map((row) => Object.fromEntries(Object.entries(row).map(read)));
}

/** As with the driver, a query that nobody waits for never runs. */
const later = (work: () => unknown): PromiseLike<unknown> => ({
    // oxlint-disable-next-line unicorn/no-thenable
    then: (done, failed) => Promise.resolve().then(work).then(done as never, failed),
});

/** Stands in for postgres(url, options), with the parts that the app uses */
function connect() {
    const sql = (query: TemplateStringsArray, ...values: SQLInputValue[]) =>
        later(() => run(query.reduce((start, part, i) => `${start}$${i}${part}`), values));

    return Object.assign(sql, {
        typed: (value: unknown) => value,
        unsafe: (text: string) => later(() => run(text)),
        begin: async (work: (transaction: typeof sql) => Promise<void>) => {
            db.exec("BEGIN");
            try {
                await work(sql);
                db.exec("COMMIT");
            } catch (error) {
                db.exec("ROLLBACK");
                throw error;
            }
        },
    });
}
