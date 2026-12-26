import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { deflateSync } from "node:zlib";

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

const original = "https://raw.githubusercontent.com/SnakeWard/Falling-Icarus/a12160469ea1f1f28ae665a2eaa3c07e89060d9b";
const audio = [
  "cathedral-of-the-maw.mp3", "death-last-bell.mp3", "death-last-transmission.mp3",
  "death-seraph-fall.mp3", "death-space-between.mp3", "fifth-seal-dreadnought.mp3",
  "seraph-formation-echo-harmonics.mp3", "seraph-formation-gravity-choir.mp3",
  "seraph-formation-iron-orbit.mp3", "seraph-formation-the-voice-below.mp3",
  "seraph-repose-changing-of-the-guard.mp3", "seventh-seal-omega.mp3",
];
const fontFiles = ["inter-400.ttf", "inter-600.ttf", "inter-700.ttf", "inter-800.ttf", "orbitron-500.ttf", "orbitron-700.ttf", "orbitron-800.ttf", "orbitron-900.ttf"];
let fonts = [];
if (!(await Promise.all(fontFiles.map(file => exists(`public/fonts/${file}`)))).every(Boolean)) {
  const response = await fetch("https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&family=Orbitron:wght@500;700;800;900&display=swap");
  if (!response.ok) throw new Error(`Unable to fetch font definitions: ${response.status}`);
  const fontCss = await response.text();
  fonts = [...fontCss.matchAll(/font-family: '([^']+)'[\s\S]*?font-weight: (\d+);[\s\S]*?url\(([^)]+)\)/g)]
    .map(match => [`public/fonts/${match[1].toLowerCase()}-${match[2]}.ttf`, match[3]]);
}

const downloads = [
  ["src/game/original.html", `${original}/falling-icarus.html`],
  ["worker.mjs", `${original}/worker.mjs`],
  ["wrangler.jsonc", `${original}/wrangler.jsonc`],
  ...audio.map(file => [`public/${file}`, `${original}/${file}`]),
  ...fonts,
  ["public/fonts/inter-OFL.txt", "https://raw.githubusercontent.com/google/fonts/main/ofl/inter/OFL.txt"],
  ["public/fonts/orbitron-OFL.txt", "https://raw.githubusercontent.com/google/fonts/main/ofl/orbitron/OFL.txt"],
];
for (const [path, url] of downloads) {
  if (await exists(path)) { console.log(`Kept ${path}`); continue; }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to fetch ${url}: ${response.status}`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.from(await response.arrayBuffer()));
  console.log(`Fetched ${path}`);
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}
function inside(x, y, points) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}
function icon(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const wing = [[.5,.13],[.59,.48],[.84,.32],[.72,.72],[.5,.86],[.28,.72],[.16,.32],[.41,.48]].map(([x,y])=>[x*size,y*size]);
  const inner = [[.5,.25],[.55,.54],[.5,.76],[.45,.54]].map(([x,y])=>[x*size,y*size]);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1); raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const nx = x / size, ny = y / size, d = Math.hypot(nx - .5, ny - .5);
      let color = d < .34 ? [24,37,74] : d < .43 ? [17,26,53] : [4,7,18];
      if (inside(x, y, wing)) color = [246,185,59];
      if (inside(x, y, inner)) color = [255,240,181];
      if (d < .045) color = [103,232,249];
      color.forEach((value, channel) => raw[row + 1 + x * 4 + channel] = value);
      raw[row + 4 + x * 4] = 255;
    }
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4);
  header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
for (const size of [192, 512]) {
  const path = `public/icon-${size}.png`;
  if (!(await exists(path))) await writeFile(path, icon(size));
}
console.log("PWA icons ready");
