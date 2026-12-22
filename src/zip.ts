// Zip files, read and written with node:zlib alone: a submission is read in a workflow that can write to the
// repository, so no package is trusted with it. Reading is strict: anything odd is refused, not worked around.

import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

export const MAX_ZIP = 6_000_000;
const MAX_UNPACKED = 12_000_000;
const MAX_FILES = 120;

/** The files of a zip by path; throws with what's wrong, in words for the person who sent it. */
export function unzip(zip: Buffer): Map<string, Buffer> {
  if (zip.length > MAX_ZIP) throw new Error(`The .zip is over ${MAX_ZIP / 1e6} MB.`);
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0 || end + 22 > zip.length) throw new Error("That isn't a .zip file.");
  const count = zip.readUInt16LE(end + 10);
  if (count > MAX_FILES) throw new Error(`The .zip has more than ${MAX_FILES} files.`);
  const files = new Map<string, Buffer>();
  let at = zip.readUInt32LE(end + 16);
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) throw new Error("The .zip is damaged.");
    const flags = zip.readUInt16LE(at + 8);
    const method = zip.readUInt16LE(at + 10);
    const crc = zip.readUInt32LE(at + 16);
    const packed = zip.readUInt32LE(at + 20);
    const size = zip.readUInt32LE(at + 24);
    const nameLength = zip.readUInt16LE(at + 28);
    const unixMode = zip.readUInt32LE(at + 38) >>> 16;
    const local = zip.readUInt32LE(at + 42);
    const path = zip.toString("utf8", at + 46, at + 46 + nameLength);
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    if (path.endsWith("/")) continue;
    if (!safePath(path)) throw new Error(`A file's name isn't allowed: ${JSON.stringify(path.slice(0, 80))}`);
    if ((unixMode & 0o170000) === 0o120000) throw new Error(`${path} is a link, not a file.`);
    if (flags & 1) throw new Error("The .zip has a password.");
    if (files.has(path)) throw new Error(`${path} is in the .zip twice.`);
    total += size;
    if (total > MAX_UNPACKED) throw new Error(`The files are over ${MAX_UNPACKED / 1e6} MB unpacked.`);
    if (local + 30 > zip.length || zip.readUInt32LE(local) !== 0x04034b50)
      throw new Error("The .zip is damaged.");
    const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(from, from + packed);
    let data: Buffer;
    try {
      // (one byte over what it says it holds is enough to see that it lied)
      if (method === 0) data = Buffer.from(raw);
      else if (method === 8) data = inflateRawSync(raw, { maxOutputLength: size + 1 });
      else throw new Error("method");
    } catch {
      throw new Error(`${path} can't be unpacked.`);
    }
    if (data.length !== size || crc32(data) !== crc) throw new Error(`${path} is damaged.`);
    files.set(path, data);
  }
  return files;
}

/** A path with nothing odd in it: plain letters, no "..", nothing hidden, so it's the same file everywhere. */
export function safePath(path: string): boolean {
  return (
    path.length <= 150 &&
    path
      .split("/")
      .every((p) => /^[\p{L}\p{N}_][\p{L}\p{N}_ .()+-]*$/u.test(p) && !p.endsWith(".") && !p.endsWith(" "))
  );
}

/** A zip of these files, the same bytes for the same files (no dates). */
export function zip(files: Map<string, Buffer>): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let at = 0;
  for (const [path, data] of files) {
    const name = Buffer.from(path);
    const packed = deflateRawSync(data);
    // From "version needed" to the name's length, the same in both headers. 0x800: the name is UTF-8.
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x800, 2);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0x21, 8); // 1 January 1980, the first date a zip can hold
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), common, name, packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    directory.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, name]));
    parts.push(local);
    at += local.length;
  }
  const list = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.size, 8);
  end.writeUInt16LE(files.size, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}
