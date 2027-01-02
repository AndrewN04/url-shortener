/**
 * Prepares the database of a copy that has API_KEY in the settings of its host, so nobody needs a terminal.
 * Vercel runs it before each deploy (vercel.json), every other host before it starts the site (npm start).
 */

import { fail } from "./fail.ts";
import { prepare } from "./prepare.ts";

async function setup() {
    const key = process.env["API_KEY"]?.trim();

    if (!key) {
        console.log("No API_KEY in the settings: the database stays as it is.");
        return;
    }
    if (process.env["VERCEL_ENV"] === "preview") {
        console.log("A preview can share its database with the live site: the database stays as it is.");
        return;
    }
    if (!/^(sk_|sha256:)[0-9a-f]{64}$/.test(key)) {
        throw new Error(
            "API_KEY has to be sk_ (a key) or sha256: (a check code), and then 64 characters from 0-9 and a-f. " +
            "Copy the check code from the extension, or make a key at https://go.a04.dev/#own."
        );
    }

    await prepare(key);
}

setup().catch(fail);
