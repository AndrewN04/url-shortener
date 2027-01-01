// Uploads the packed Chrome extension to the Chrome Web Store and sends it to review.
// Runs in .github/workflows/publish-extension.yml, after scripts/pack-extension.mjs.
// The API: https://developer.chrome.com/docs/webstore/using-api
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const item = `publishers/${process.env.CWS_PUBLISHER_ID}/items/ojghfmbjkmgabjencgeoganicpiehpgh`;

async function call(method, path, body) {
  const response = await fetch(`https://chromewebstore.googleapis.com/${path}`, {
    method,
    body,
    headers: { Authorization: `Bearer ${process.env.CWS_TOKEN}` },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`The store refused ${path.split(":").at(-1)} (${response.status}): ${text}`);
  }
  return JSON.parse(text);
}

const fetchStatus = () => call("GET", `v2/${item}:fetchStatus`);

const { version } = JSON.parse(await readFile("extension/chrome/manifest.json", "utf8"));
const { publishedItemRevisionStatus: live } = await fetchStatus();

if (live?.distributionChannels?.some((channel) => channel.crxVersion === version)) {
  console.log(`Version ${version} is already in the store. Nothing to do.`);
} else {
  const zip = await readFile("extension/url-shortener-chrome.zip");
  let { uploadState } = await call("POST", `upload/v2/${item}:upload`, zip);
  for (let tries = 0; uploadState === "IN_PROGRESS" && tries < 30; tries++) {
    await sleep(2000);
    uploadState = (await fetchStatus()).lastAsyncUploadState;
  }
  if (uploadState !== "SUCCEEDED") throw new Error(`The upload ended as ${uploadState}.`);

  const { state, warningInfo } = await call("POST", `v2/${item}:publish`);
  console.log(`Version ${version} was sent to the store. State: ${state}.`);
  if (warningInfo) console.log("Warnings:", JSON.stringify(warningInfo, null, 2));
}
