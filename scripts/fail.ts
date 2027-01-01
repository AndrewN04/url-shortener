import { describeError } from "../lib/db.ts";

/** How each script ends after an error */
export function fail(error: unknown): void {
    console.error(describeError(error));
    process.exitCode = 1;
}
