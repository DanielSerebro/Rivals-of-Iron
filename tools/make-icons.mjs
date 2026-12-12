// Placeholder app icons (a heater shield, gules with an iron cross, on a dark ground) until
// tools/store-art.mjs cuts the real ones from key art. Writes icons/icon-{32,180,192,256,512}.png.
//   node tools/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'icons');

const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// shield in unit coords (0..1): flat top, straight sides to 0.55, then curves to a point at the bottom
function inShield(x, y, inset) {
  const top = 0.12 + inset, bot = 0.9 - inset * 1.4, left = 0.18 + inset, right = 0.82 - inset;
  if (y < top || y > bot) return false;
  const mid = 0.5, halfW = (right - left) / 2;
  if (y < 0.52) return x >= left && x <= right;
  const t = (y - 0.52) / (bot - 0.52);               // 0..1 down the curved part
  const hw = halfW * Math.sqrt(Math.max(0, 1 - t * t));
  return Math.abs(x - mid) <= hw;
}
function colourAt(x, y) {
  const ground = [26, 21, 18, 255];
  if (!inShield(x, y, 0)) return ground;
  if (!inShield(x, y, 0.035)) return [201, 162, 74, 255];        // gilt rim
  const cross = Math.abs(x - 0.5) < 0.06 || Math.abs(y - 0.45) < 0.06;
  if (cross) return [120, 124, 132, 255];                          // iron
  return [150, 28, 34, 255];                                       // gules
}
function render(size) {
  const ss = 4, buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const acc = [0, 0, 0, 0];
    for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
      const c = colourAt((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size);
      for (let k = 0; k < 4; k++) acc[k] += c[k];
    }
    for (let k = 0; k < 4; k++) buf[(py * size + px) * 4 + k] = Math.round(acc[k] / (ss * ss));
  }
  return png(size, size, buf);
}
fs.mkdirSync(OUT, { recursive: true });
for (const s of [32, 180, 192, 256, 512]) fs.writeFileSync(path.join(OUT, `icon-${s}.png`), render(s));
console.log('icons written to icons/');
