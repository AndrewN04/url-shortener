import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { crc32, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { packFolder } from "../../scripts/pack-extension.mjs";

const FOLDERS = ["extension/chrome", "extension/firefox"];

const filesIn = (folder: string) =>
  readdirSync(folder, { recursive: true })
    .map((path) => String(path).replaceAll("\\", "/"))
    .filter((path) => statSync(`${folder}/${path}`).isFile())
    .sort();

const manifestOf = (folder: string) => JSON.parse(readFileSync(`${folder}/manifest.json`, "utf8"));

/** Reads an archive the way a browser does: from the directory at its end. */
function unpack(archive: Buffer) {
  const files: Record<string, Buffer> = {};
  const end = archive.lastIndexOf("PK\x05\x06");
  let at = archive.readUInt32LE(end + 16);
  for (let i = 0; i < archive.readUInt16LE(end + 10); i++) {
    const nameLength = archive.readUInt16LE(at + 28);
    const start = archive.readUInt32LE(at + 42) + 30 + nameLength;
    const packed = archive.subarray(start, start + archive.readUInt32LE(at + 20));
    const data = inflateRawSync(packed);
    expect([crc32(data), data.length]).toEqual([archive.readUInt32LE(at + 16), archive.readUInt32LE(at + 24)]);
    files[archive.toString("utf8", at + 46, at + 46 + nameLength)] = data;
    at += 46 + nameLength;
  }
  return files;
}

describe("the two folders", () => {
  it("hold the same files, apart from the manifest", () => {
    const [chrome, firefox] = FOLDERS.map(filesIn);
    expect(firefox).toEqual(chrome);
    const changed = chrome!.filter((name) => !readFileSync(`extension/chrome/${name}`).equals(readFileSync(`extension/firefox/${name}`)));
    expect(changed, "run: npm run pack:extension").toEqual(["manifest.json"]);
  });

  it("have the same name, version and description", () => {
    const [chrome, firefox] = FOLDERS.map((folder) => {
      const { name, version, description } = manifestOf(folder);
      return { name, version, description };
    });
    expect(firefox).toEqual(chrome);
  });

  // A new permission can switch the extension off until each person agrees to it.
  it.each([
    ["extension/chrome", ["activeTab", "contextMenus", "storage"]],
    ["extension/firefox", ["activeTab", "clipboardWrite", "contextMenus", "storage"]],
  ])("%s asks for no website and for nothing that is not in use", (folder, permissions) => {
    const manifest = manifestOf(folder);
    expect(manifest.permissions).toEqual(permissions);
    expect(Object.keys(manifest).filter((name) => /permissions|matches|content_scripts/.test(name))).toEqual(["permissions"]);
  });

  // What the privacy policy and the stores are told about the extension.
  it.each(FOLDERS)("%s does not run in private windows, because it saves addresses", (folder) => {
    expect(manifestOf(folder).incognito).toBe("not_allowed");
  });

  it("asks for consent beside each button that sends a key for the first time", () => {
    const html = readFileSync("extension/chrome/options.html", "utf8");
    // The store wants to read there what is sent and what for, before the button, and as large as the other texts
    for (const [text, button] of [
      ["start-consent", 'aria-describedby="start-consent">Create my server</button>'],
      ["consent", '<button type="submit" id="save" class="button filled" aria-describedby="consent">Save</button>'],
      ["consent", 'aria-describedby="no-key-text consent">I have no key</button>'],
    ]) {
      const at = html.search(new RegExp(`<p id="${text}" class="consent">To make links, .*the addresses that you shorten, your key and your IP address\\..* the end of each link and the names of your keys\\..* copies your server and key to your other devices\\. .*only if you agree\\.</p>`));
      expect(at, text).toBeGreaterThan(0);
      expect(html.indexOf(button!), button).toBeGreaterThan(at);
    }
    expect(html).toMatch(/Vercel runs the server, and Neon keeps the links/);
  });

  it("holds the QR library exactly as published, with its license", () => {
    const sha256 = createHash("sha256").update(readFileSync("extension/chrome/qrcode.min.js")).digest("hex");
    expect(sha256, "dist/qrcode.js of qrcode-generator 2.0.4").toBe("79ec86f82856005b1c887905cfccfcfbec3821ca61c7fd5a952faa5f778f791c");
    expect(readFileSync("extension/chrome/qrcode.LICENSE.txt", "utf8")).toContain("Copyright (c) 2009 Kazuhiko Arase");
  });

  it.each(FOLDERS)("%s has every file that its manifest names", (folder) => {
    const names = JSON.stringify(manifestOf(folder)).match(/[\w/-]+\.(png|html|js)\b/g);
    expect(filesIn(folder)).toEqual(expect.arrayContaining(names!));
  });
});

describe("packing", () => {
  it.each(FOLDERS)("puts every file of %s into the archive, with the manifest at the top", (folder) => {
    const files = unpack(packFolder(folder));
    expect(Object.keys(files).sort()).toEqual(filesIn(folder));
    expect(files).toHaveProperty(["manifest.json"]);
    for (const [name, data] of Object.entries(files)) expect(data.equals(readFileSync(`${folder}/${name}`)), name).toBe(true);
  });

  it("leaves out archives, readmes and hidden files", () => {
    expect(Object.keys(unpack(packFolder("extension"))).filter((name) => /\.(zip|md)$|(^|\/)\./.test(name))).toEqual([]);
  });
});
