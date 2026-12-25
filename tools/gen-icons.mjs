import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function roundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

// Crisp vector-drawn digit segments for "2" and "4" inside medallion
function inDigit24(u, v) {
  const stroke = 0.036;
  // Digit "2" around x=[0.29..0.47], y=[0.37..0.63]
  const d2Arc = Math.abs(Math.hypot(u - 0.38, v - 0.445) - 0.072);
  const hit2Top = v <= 0.46 && d2Arc < stroke;
  const hit2Diag = segDist(u, v, 0.445, 0.478, 0.305, 0.625) < stroke;
  const hit2Base = segDist(u, v, 0.305, 0.625, 0.468, 0.625) < stroke;
  // Digit "4" around x=[0.53..0.71], y=[0.37..0.63]
  const hit4Left = segDist(u, v, 0.65, 0.375, 0.525, 0.555) < stroke;
  const hit4Bar = segDist(u, v, 0.525, 0.555, 0.708, 0.555) < stroke;
  const hit4Stem = segDist(u, v, 0.65, 0.375, 0.65, 0.63) < stroke;
  return hit2Top || hit2Diag || hit2Base || hit4Left || hit4Bar || hit4Stem;
}

function renderPNG(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const bg = [0x2c, 0x4e, 0x41];
  const bgDark = [0x1c, 0x35, 0x2c];
  const ivory = [0xfb, 0xf9, 0xf4];
  const cream = [0xe8, 0xe1, 0xd0];
  const gold = [0xd8, 0xaf, 0x4a];
  const goldDark = [0x9e, 0x7a, 0x26];
  const red = [0xb8, 0x32, 0x27];
  const ink = [0x22, 0x20, 0x1d];

  const cards = [
    { cx: 0.25, cy: 0.26, hw: 0.14, hh: 0.17, fill: ivory, kind: 'club' },
    { cx: 0.75, cy: 0.26, hw: 0.14, hh: 0.17, fill: ivory, kind: 'heart' },
    { cx: 0.25, cy: 0.74, hw: 0.14, hh: 0.17, fill: cream, kind: 'diamond' },
    { cx: 0.75, cy: 0.74, hw: 0.14, hh: 0.17, fill: cream, kind: 'spade' }
  ];

  const ss = 2;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let rAcc = 0, gAcc = 0, bAcc = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          const rad = Math.hypot(u - 0.5, v - 0.5);
          const t = Math.min(1, rad / 0.74);
          let col = [
            bg[0] + (bgDark[0] - bg[0]) * t * 0.7,
            bg[1] + (bgDark[1] - bg[1]) * t * 0.7,
            bg[2] + (bgDark[2] - bg[2]) * t * 0.7
          ];

          for (const c of cards) {
            const dSh = roundedRect(u - 0.012, v - 0.016, c.cx, c.cy, c.hw, c.hh, 0.028);
            if (dSh < 0) col = [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55];
            const d = roundedRect(u, v, c.cx, c.cy, c.hw, c.hh, 0.028);
            if (d < 0) {
              col = d > -0.012 ? [0xc2, 0xb8, 0xa2] : c.fill;
              if (c.kind === 'diamond') {
                if (Math.abs(u - c.cx) + Math.abs(v - c.cy) < 0.055) col = red;
              } else if (c.kind === 'heart') {
                const d1 = Math.hypot(u - (c.cx - 0.026), v - (c.cy - 0.02));
                const d2 = Math.hypot(u - (c.cx + 0.026), v - (c.cy - 0.02));
                const tip = v > c.cy - 0.01 && v < c.cy + 0.062 && Math.abs(u - c.cx) < (c.cy + 0.062 - v) * 0.9;
                if (d1 < 0.032 || d2 < 0.032 || tip) col = red;
              } else if (c.kind === 'club') {
                const c1 = Math.hypot(u - c.cx, v - (c.cy - 0.03));
                const c2 = Math.hypot(u - (c.cx - 0.03), v - (c.cy + 0.012));
                const c3 = Math.hypot(u - (c.cx + 0.03), v - (c.cy + 0.012));
                const st = Math.abs(u - c.cx) < 0.016 && v >= c.cy + 0.01 && v < c.cy + 0.062;
                if (c1 < 0.029 || c2 < 0.027 || c3 < 0.027 || st) col = ink;
              } else if (c.kind === 'spade') {
                const dm = Math.abs(u - c.cx) * 1.15 + Math.abs(v - (c.cy - 0.012));
                const st = Math.abs(u - c.cx) < 0.017 && v >= c.cy + 0.01 && v < c.cy + 0.062;
                if (dm < 0.052 || st) col = ink;
              }
            }
          }

          // Center gold medallion with bold "24"
          const dm = Math.hypot(u - 0.5, v - 0.5);
          if (dm < 0.295) {
            if (dm > 0.275) col = goldDark;
            else if (dm > 0.25) col = gold;
            else {
              col = [0x24, 0x3f, 0x34];
              if (inDigit24(u, v)) col = ivory;
            }
          }

          rAcc += col[0]; gAcc += col[1]; bAcc += col[2];
        }
      }
      const off = y * (size * 3 + 1) + 1 + x * 3;
      raw[off] = Math.min(255, Math.round(rAcc / (ss * ss)));
      raw[off + 1] = Math.min(255, Math.round(gAcc / (ss * ss)));
      raw[off + 2] = Math.min(255, Math.round(bAcc / (ss * ss)));
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(size), u32(size), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) writeFileSync(`icons/app-${n}.png`, renderPNG(n));
console.log('Generated twenty-four icons: 180, 192, 512');
