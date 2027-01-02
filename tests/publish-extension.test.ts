import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:fs/promises", () => ({
  readFile: async (path: string) => (path.endsWith(".json") ? '{"version":"2.0.0"}' : "zip"),
}));
vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));

const published = (crxVersion: string) => ({
  body: { publishedItemRevisionStatus: { distributionChannels: [{ crxVersion }] } },
});

/** Runs the script against a store that gives these answers, and returns the calls it made. */
async function run(answers: Record<string, { status?: number; body: unknown }[]>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const method = url.split(":").at(-1)!;
    calls.push(method);
    const { status = 200, body } = answers[method]!.shift()!;
    return new Response(JSON.stringify(body), { status });
  });
  vi.resetModules();
  await import("../scripts/publish-extension.mjs");
  return calls;
}

describe("publish-extension", () => {
  beforeEach(() => void vi.spyOn(console, "log").mockImplementation(() => {}));

  it("uploads a new version, then sends it to review", async () => {
    const calls = await run({
      fetchStatus: [published("1.0.0")],
      upload: [{ body: { uploadState: "SUCCEEDED" } }],
      publish: [{ body: { state: "PENDING_REVIEW" } }],
    });
    expect(calls).toEqual(["fetchStatus", "upload", "publish"]);
  });

  it("does nothing when the store already has the version", async () => {
    expect(await run({ fetchStatus: [published("2.0.0")] })).toEqual(["fetchStatus"]);
  });

  it("waits for a slow upload before it publishes", async () => {
    const calls = await run({
      fetchStatus: [
        published("1.0.0"),
        { body: { lastAsyncUploadState: "IN_PROGRESS" } },
        { body: { lastAsyncUploadState: "SUCCEEDED" } },
      ],
      upload: [{ body: { uploadState: "IN_PROGRESS" } }],
      publish: [{ body: { state: "PENDING_REVIEW" } }],
    });
    expect(calls).toEqual(["fetchStatus", "upload", "fetchStatus", "fetchStatus", "publish"]);
  });

  it("publishes nothing when the upload is not ready after a minute", async () => {
    const waiting = Array.from({ length: 30 }, () => ({ body: { lastAsyncUploadState: "IN_PROGRESS" } }));
    const answers = { fetchStatus: [published("1.0.0"), ...waiting], upload: [{ body: { uploadState: "IN_PROGRESS" } }] };
    await expect(run(answers)).rejects.toThrow("The upload ended as IN_PROGRESS.");
  });

  it("stops after a failed upload", async () => {
    const answers = {
      fetchStatus: [published("1.0.0")],
      upload: [{ body: { uploadState: "FAILED" } }],
    };
    await expect(run(answers)).rejects.toThrow("The upload ended as FAILED.");
  });

  it("shows the reason when the store refuses a call", async () => {
    const answers = {
      fetchStatus: [published("1.0.0")],
      upload: [{ status: 400, body: { error: "The version is too low" } }],
    };
    await expect(run(answers)).rejects.toThrow("The version is too low");
  });

  it("runs no code of a package in the job that may sign in to the store", () => {
    const jobs = readFileSync(".github/workflows/publish-extension.yml", "utf8").split(/^ {2}(?=\w+:$)/m);
    const publishing = jobs.filter((job) => job.includes("id-token: write"));
    expect(publishing).toHaveLength(1);
    expect(publishing[0]).not.toMatch(/\b(npm|npx)\b|artifact/);
  });
});
