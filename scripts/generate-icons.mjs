import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crcBuf = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, t, data, crc]);
}

function pointInTri(px, py, ax, ay, bx, by, cx, cy) {
  const v0x = cx - ax,
    v0y = cy - ay;
  const v1x = bx - ax,
    v1y = by - ay;
  const v2x = px - ax,
    v2y = py - ay;
  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;
  const inv = 1 / (dot00 * dot11 - dot01 * dot01);
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Normalized coordinates in [0, 1] for a crisp cut hexagonal amethyst crystal
const V = {
  top: [0.5, 0.12],
  ul: [0.22, 0.34],
  ur: [0.78, 0.34],
  ll: [0.22, 0.66],
  lr: [0.78, 0.66],
  bot: [0.5, 0.88],
  // Inner crown table vertices
  it: [0.5, 0.28],
  il: [0.35, 0.42],
  ir: [0.65, 0.42],
  ibl: [0.37, 0.6],
  ibr: [0.63, 0.6],
  ib: [0.5, 0.72],
};

const FACETS = [
  // Outer bevel facets (bright lavender top-left -> vivid amethyst -> deep royal purple bottom-right)
  { pts: [V.top, V.ul, V.it], color: [236, 200, 255] },
  { pts: [V.top, V.it, V.ur], color: [204, 134, 252] },
  { pts: [V.ul, V.il, V.it], color: [222, 168, 255] },
  { pts: [V.ur, V.it, V.ir], color: [168, 85, 247] },
  { pts: [V.ul, V.ll, V.il], color: [176, 98, 250] },
  { pts: [V.ll, V.ibl, V.il], color: [147, 51, 234] },
  { pts: [V.ur, V.ir, V.lr], color: [126, 34, 206] },
  { pts: [V.lr, V.ir, V.ibr], color: [107, 33, 168] },
  { pts: [V.ll, V.bot, V.ibl], color: [109, 40, 217] },
  { pts: [V.ibl, V.bot, V.ib], color: [91, 33, 182] },
  { pts: [V.lr, V.ibr, V.bot], color: [68, 20, 128] },
  { pts: [V.ibr, V.ib, V.bot], color: [76, 29, 149] },
  // Center crystalline table (luminous amethyst core)
  { pts: [V.it, V.il, V.ir], color: [216, 150, 255] },
  { pts: [V.il, V.ibl, V.ir], color: [184, 96, 252] },
  { pts: [V.ir, V.ibl, V.ibr], color: [152, 62, 238] },
  { pts: [V.ibl, V.ib, V.ibr], color: [126, 38, 214] },
];

const EDGES = [
  [V.top, V.ul],
  [V.ul, V.ll],
  [V.ll, V.bot],
  [V.bot, V.lr],
  [V.lr, V.ur],
  [V.ur, V.top],
  [V.it, V.il],
  [V.il, V.ibl],
  [V.ibl, V.ib],
  [V.ib, V.ibr],
  [V.ibr, V.ir],
  [V.ir, V.it],
  [V.top, V.it],
  [V.ul, V.il],
  [V.ur, V.ir],
  [V.ll, V.ibl],
  [V.lr, V.ibr],
  [V.bot, V.ib],
];

function renderAmethystIcon(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const pad = size * 0.055;
  const rad = size * 0.22;
  const samples = 4; // 4x4 supersampling for razor-sharp crystal edges

  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const qx = Math.abs(x + 0.5 - cx) - (cx - pad - rad);
      const qy = Math.abs(y + 0.5 - cy) - (cy - pad - rad);
      const distSq =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
        Math.min(Math.max(qx, qy), 0) -
        rad;
      const alphaBg = Math.max(0, Math.min(1, 0.5 - distSq));

      let rr = 0,
        gg = 0,
        bb = 0,
        aa = 0;
      if (alphaBg > 0) {
        let sumR = 0,
          sumG = 0,
          sumB = 0;

        for (let sy = 0; sy < samples; sy++) {
          for (let sx = 0; sx < samples; sx++) {
            const nx = (x + (sx + 0.5) / samples) / size;
            const ny = (y + (sy + 0.5) / samples) / size;

            // Deep obsidian-plum background with soft central amethyst glow
            const t = (nx + ny) * 0.5;
            let sr = 14 + t * 14;
            let sg = 9 + t * 9;
            let sb = 26 + t * 24;

            const distC = Math.hypot(nx - 0.5, ny - 0.5);
            const aura = Math.max(0, 1 - distC / 0.46) ** 2 * 0.42;
            sr += 168 * aura;
            sg += 85 * aura;
            sb += 247 * aura;

            // Check amethyst crystal facets
            let inside = false;
            for (const f of FACETS) {
              const [[ax, ay], [bx, by], [cxp, cyp]] = f.pts;
              if (pointInTri(nx, ny, ax, ay, bx, by, cxp, cyp)) {
                sr = f.color[0];
                sg = f.color[1];
                sb = f.color[2];
                inside = true;
                break;
              }
            }

            // Crisp luminous crystalline facet highlight edges
            if (inside) {
              let minD = 1;
              for (const [p1, p2] of EDGES) {
                const d = distToSegment(nx, ny, p1[0], p1[1], p2[0], p2[1]);
                if (d < minD) minD = d;
              }
              const edgeW = Math.max(0.008, 1.15 / size);
              if (minD < edgeW) {
                const eMix = (1 - minD / edgeW) * 0.48;
                sr = sr * (1 - eMix) + 250 * eMix;
                sg = sg * (1 - eMix) + 232 * eMix;
                sb = sb * (1 - eMix) + 255 * eMix;
              }
            }

            // Tiny bright crystal glint near top-left crown vertex
            const gDist = Math.hypot(nx - 0.35, ny - 0.34);
            if (gDist < 0.055) {
              const gMix = Math.max(0, 1 - gDist / 0.055) ** 2 * 0.85;
              sr = sr * (1 - gMix) + 255 * gMix;
              sg = sg * (1 - gMix) + 245 * gMix;
              sb = sb * (1 - gMix) + 255 * gMix;
            }

            sumR += Math.min(255, sr);
            sumG += Math.min(255, sg);
            sumB += Math.min(255, sb);
          }
        }

        const n = samples * samples;
        rr = Math.round(sumR / n);
        gg = Math.round(sumG / n);
        bb = Math.round(sumB / n);
        aa = alphaBg;
      }

      const p = row + 1 + x * 4;
      raw[p] = rr;
      raw[p + 1] = gg;
      raw[p + 2] = bb;
      raw[p + 3] = Math.round(aa * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", zlib.deflateSync(raw)),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeIco(pngBuffers, sizes) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngBuffers.length, 4);
  const entries = [];
  let offset = 6 + 16 * pngBuffers.length;
  for (let i = 0; i < pngBuffers.length; i++) {
    const e = Buffer.alloc(16);
    const s = sizes[i] >= 256 ? 0 : sizes[i];
    e[0] = s;
    e[1] = s;
    e[2] = 0;
    e[3] = 0;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(pngBuffers[i].length, 8);
    e.writeUInt32LE(offset, 12);
    offset += pngBuffers[i].length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...pngBuffers]);
}

const outDir = path.resolve("src-tauri/icons");
fs.mkdirSync(outDir, { recursive: true });
const p32 = renderAmethystIcon(32);
const p128 = renderAmethystIcon(128);
const p256 = renderAmethystIcon(256);

fs.writeFileSync(path.join(outDir, "32x32.png"), p32);
fs.writeFileSync(path.join(outDir, "128x128.png"), p128);
fs.writeFileSync(path.join(outDir, "128x128@2x.png"), p256);
fs.writeFileSync(path.join(outDir, "icon.png"), p256);
fs.writeFileSync(
  path.join(outDir, "icon.ico"),
  makeIco([p32, p128, p256], [32, 128, 256])
);
console.log("Generated faceted amethyst crystal icons in", outDir);
