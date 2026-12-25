// Original procedural brushed-brass sun compass icon (zero external assets).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function mix(c1, c2, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    clampByte(c1[0] + (c2[0] - c1[0]) * k),
    clampByte(c1[1] + (c2[1] - c1[1]) * k),
    clampByte(c1[2] + (c2[2] - c1[2]) * k)
  ];
}

function renderCompass(n) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const cx = n / 2;
  const cy = n / 2;
  const bg = [237, 231, 218];          // warm drafting parchment
  const ivory = [248, 244, 234];       // recessed dial face
  const brassHi = [218, 190, 128];     // brass specular
  const brassMid = [168, 128, 60];     // brushed brass
  const brassDark = [94, 68, 28];      // aged bronze bevel
  const ink = [46, 41, 34];            // engraved slate ink
  const summer = [184, 74, 44];        // terracotta sun arc
  const equinox = [47, 110, 94];       // verdigris arc
  const needle = [184, 74, 44];        // north pointer

  const rOuter = n * 0.415;
  const rInner = n * 0.345;
  const rEdge = n * 0.43;

  for (let y = 0; y < n; y++) {
    const row = y * (n * 3 + 1);
    data[row] = 0;
    for (let x = 0; x < n; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx); // radians
      let col = bg;

      // Soft ground shadow
      const sr = Math.hypot(dx - n * 0.012, dy - n * 0.024);
      if (sr < rEdge * 1.03 && r >= rOuter) {
        const shade = Math.max(0, 1 - (sr / (rEdge * 1.03)));
        col = mix(bg, [120, 108, 92], shade * 0.25);
      }

      if (r <= rOuter && r >= rInner) {
        // Brushed brass ring with angled metallic sheen
        const sheen = 0.5 + 0.5 * Math.cos(ang + 2.2);
        const bevel = (r - rInner) / (rOuter - rInner);
        col = mix(brassDark, brassMid, Math.min(1, bevel * 2.2));
        col = mix(col, brassHi, sheen * 0.65);
        if (bevel > 0.88 || bevel < 0.09) col = mix(col, brassDark, 0.55);
      } else if (r < rInner) {
        // Ivory dial with gentle inset vignette
        const v = Math.pow(r / rInner, 2);
        col = mix(ivory, [224, 216, 198], v * 0.45);

        // Degree ticks along rim
        const deg = ((ang * 180 / Math.PI) + 450) % 360;
        const nearCard = Math.min(deg % 90, 90 - (deg % 90));
        const nearSub = Math.min(deg % 30, 30 - (deg % 30));
        if (r > rInner * 0.8 && nearCard < 2.2) {
          col = mix(col, ink, 0.85);
        } else if (r > rInner * 0.87 && nearSub < 1.5) {
          col = mix(col, ink, 0.55);
        }

        // Crosshair
        if ((Math.abs(dx) < n * 0.004 || Math.abs(dy) < n * 0.004) && r < rInner * 0.72) {
          col = mix(col, ink, 0.22);
        }

        // Solar arc curves (summer & equinox arcs sweeping across dial)
        const arcEquinox = Math.hypot(dx, dy - rInner * 0.62);
        if (Math.abs(arcEquinox - rInner * 0.76) < n * 0.011 && dy < rInner * 0.14 && r < rInner * 0.82) {
          col = equinox;
        }
        const arcSummer = Math.hypot(dx, dy - rInner * 0.92);
        if (Math.abs(arcSummer - rInner * 0.82) < n * 0.012 && dy < -rInner * 0.06 && r < rInner * 0.82) {
          col = summer;
        }

        // Stylized compass diamond needle pointing north
        const nx = dx / (n * 0.055);
        const ny = dy / (rInner * 0.62);
        if (Math.abs(nx) + Math.abs(ny) <= 1) {
          if (dy < 0) col = dx > 0 ? mix(needle, [215, 115, 82], 0.35) : needle;
          else col = dx > 0 ? mix(ink, [96, 88, 76], 0.35) : ink;
        }

        // Brass center pivot pin
        if (r < n * 0.032) {
          col = mix(brassDark, brassHi, 0.5 + 0.5 * Math.cos(ang + 2.2));
        }
      }

      const off = row + 1 + x * 3;
      data[off] = col[0];
      data[off + 1] = col[1];
      data[off + 2] = col[2];
    }
  }

  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  writeFileSync(`icons/app-${n}.png`, renderCompass(n));
}
console.log('Generated brass compass icons: 180, 192, 512');
