/**
 * The commands of .github/workflows/update.yml, which bring a copy to the newest version
 * Two folders stand in for the repositories on GitHub.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const workflow = readFileSync(".github/workflows/update.yml", "utf8");
const commands = workflow.split("- run: |\n")[1]!;
const folder = mkdtempSync(join(tmpdir(), "update-"));
afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 3 }));

const at = (name: string) => join(folder, name);
const settings = {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: at("none"),
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `url.${pathToFileURL(at("original")).href}.insteadOf`,
    GIT_CONFIG_VALUE_0: "https://github.com/AndrewN04/url-shortener.git",
};
const git = (name: string, ...args: string[]) =>
    execFileSync("git", args, { cwd: at(name), encoding: "utf8", env: { ...process.env, ...settings, GITHUB_ACTOR: "octocat", GITHUB_ACTOR_ID: "583231" }, stdio: "pipe" });

/** A repository with these files in one commit. */
function repository(name: string, files: Record<string, string>) {
    mkdirSync(at(name));
    git(name, "init", "--quiet", "--initial-branch=main");
    for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(at(`${name}/${path}`)), { recursive: true });
        writeFileSync(at(`${name}/${path}`), text);
    }
    git(name, "add", ".");
    git(name, "-c", "user.name=Somebody", "-c", "user.email=somebody@example.com", "commit", "--quiet", "--message", name);
}

const filesOf = (name: string) =>
    Object.fromEntries(git(name, "ls-tree", "-r", "--name-only", "main").trim().split("\n").map((path) => [path, git(name, "show", `main:${path}`)]));

describe("the update of a copy", { timeout: 30_000 }, () => {
    it("takes every file from the original but the workflows, and keeps the history", () => {
        repository("original", { "server.ts": "new", "app/added.ts": "new", ".github/workflows/checks.yml": "new", ".github/workflows/added.yml": "new" });
        repository("before", { "server.ts": "old", "app/removed.ts": "old", ".github/workflows/checks.yml": "old", ".github/workflows/update.yml": "old" });
        git("", "clone", "--quiet", "--bare", "before", "copy");
        git("", "clone", "--quiet", "copy", "runner");
        writeFileSync(at("commands.sh"), `set -e\n${commands}`);
        git("runner", "-c", "alias.run=!sh ../commands.sh", "run"); // the shell of Git, which Windows has too

        expect(filesOf("copy")).toEqual({ "server.ts": "new", "app/added.ts": "new", ".github/workflows/checks.yml": "old", ".github/workflows/update.yml": "old" });
        expect(git("copy", "log", "--format=%s by %an <%ae>", "main").trim().split("\n")).toEqual([
            "Update by octocat <583231+octocat@users.noreply.github.com>",
            "before by Somebody <somebody@example.com>",
        ]);
    });

    it("never runs in the original itself", () => {
        expect(workflow).toContain("if: github.repository != 'AndrewN04/url-shortener'");
        expect(workflow).toMatch(/^on: workflow_dispatch$/m);
    });
});
