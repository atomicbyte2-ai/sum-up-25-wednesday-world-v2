// SPDX-License-Identifier: MIT
// Entry program: copies the pre-rendered entry.png (beside this file) to the output dir.
// Reads only its own folder (read-only when graded); writes only to MAKEFUN_OUTPUT_DIR (default /output).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "entry.png");
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const dest = join(outDir, "entry.png");

function fail(msg: string): never {
  console.error("main.ts: " + msg);
  process.exit(1);
}

if (!existsSync(src)) fail("entry.png not found beside main.ts at " + src);
const png = readFileSync(src);
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
if (png.length < 33 || !png.subarray(0, 8).equals(SIG)) fail("entry.png is not a PNG file");
const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
if (w !== 1024 || h !== 1024) fail(`entry.png is ${w}x${h}, expected 1024x1024`);
if (png.length > 1024 * 1024) fail(`entry.png is ${png.length} bytes, over the 1 MiB limit`);

try {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(dest, png);
} catch (e) {
  fail(`cannot write ${dest}: ${(e as Error).message}`);
}
console.log(`wrote ${dest} (${w}x${h}, ${png.length} bytes)`);
