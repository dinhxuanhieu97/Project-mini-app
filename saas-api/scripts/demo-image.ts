/** Sinh ảnh PNG trừu tượng (gradient + hình tròn mờ) cho nội dung shop demo. */
import { crc32, deflateSync } from 'node:zlib';

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

export function demoImage(from: string, to: string, seed: number, size = 480): Buffer {
  const a = hex(from);
  const b = hex(to);
  let s = seed * 2654435761;
  const rnd = () => ((s = (Math.imul(s, 48271) + 12345) >>> 0) / 4294967296);
  const circles = Array.from({ length: 5 }, () => ({ x: rnd() * size, y: rnd() * size, r: size * (0.12 + rnd() * 0.28), light: 0.18 + rnd() * 0.32 }));

  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      let light = 0;
      for (const c of circles) {
        const d = Math.hypot(x - c.x, y - c.y);
        if (d < c.r) light += c.light * Math.min(1, (c.r - d) / (c.r * 0.35));
      }
      light = Math.min(light, 0.75);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      for (let k = 0; k < 3; k++) {
        const base = a[k]! + (b[k]! - a[k]!) * t;
        raw[o + k] = Math.round(base + (255 - base) * light);
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
