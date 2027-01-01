// Copies the shared files of the extension from chrome/ to firefox/, then packs each folder:
// extension/url-shortener-chrome.zip and extension/url-shortener-firefox.zip.
// Run with: npm run pack:extension
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

const SKIPPED = /^\.|\.(zip|md)$|^Thumbs\.db$/i;

/** A zip archive of everything in a folder, without hidden files, archives and readmes. */
export function packFolder(folder) {
  const files = [];
  const directory = [];
  let offset = 0;

  for (const path of readdirSync(folder, { recursive: true }).sort()) {
    const name = path.replaceAll("\\", "/");
    if (name.split("/").some((part) => SKIPPED.test(part)) || statSync(join(folder, path)).isDirectory()) continue;

    const data = readFileSync(join(folder, path));
    const packed = deflateRawSync(data, { level: 9 });
    const nameBytes = Buffer.from(name);

    // These fields are the same in the entry and in the directory of the archive.
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0); // needs version 2.0 to unpack
    fields.writeUInt16LE(0x0800, 2); // names are UTF-8
    fields.writeUInt16LE(8, 4); // deflate
    fields.writeUInt16LE(0x21, 8); // 1980-01-01, the first date that a zip can hold
    fields.writeUInt32LE(crc32(data), 10);
    fields.writeUInt32LE(packed.length, 14);
    fields.writeUInt32LE(data.length, 18);
    fields.writeUInt16LE(nameBytes.length, 22);

    const entry = Buffer.concat([Buffer.from("PK\x03\x04"), fields, nameBytes, packed]);
    const record = Buffer.alloc(14); // comment, disk and attributes stay 0
    record.writeUInt32LE(offset, 10);
    directory.push(Buffer.from("PK\x01\x02\x14\x00"), fields, record, nameBytes);
    files.push(entry);
    offset += entry.length;
  }

  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(size, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...files, ...directory, Buffer.from("PK\x05\x06"), end]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const extension = fileURLToPath(new URL("../extension/", import.meta.url));
  const [chrome, firefox] = ["chrome", "firefox"].map((browser) => join(extension, browser));

  // Only manifest.json belongs to the Firefox folder. Everything else in it is a copy.
  for (const name of readdirSync(firefox)) {
    if (name !== "manifest.json") rmSync(join(firefox, name), { recursive: true });
  }
  cpSync(chrome, firefox, { recursive: true, filter: (path) => basename(path) !== "manifest.json" });

  for (const folder of [chrome, firefox]) {
    const file = join(extension, `url-shortener-${basename(folder)}.zip`);
    const archive = packFolder(folder);
    writeFileSync(file, archive);
    console.log(`${file} (${Math.round(archive.length / 1024)} kB)`);
  }
}
