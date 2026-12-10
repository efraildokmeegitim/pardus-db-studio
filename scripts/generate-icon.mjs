import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const WIDTH = 512;
const HEIGHT = 512;

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

// Raw RGBA scanlines (filter byte 0 per row)
const raw = Buffer.alloc((WIDTH * 4 + 1) * HEIGHT);

for (let y = 0; y < HEIGHT; y += 1) {
  const rowOffset = y * (WIDTH * 4 + 1);
  raw[rowOffset] = 0;
  for (let x = 0; x < WIDTH; x += 1) {
    const px = rowOffset + 1 + x * 4;
    // Slate #0E1116 arka plan + Teal #14B8A6 çerçeve ve silindirik DB halkaları
    let r = 14;
    let g = 17;
    let b = 22;
    const a = 255;

    const inOuterFrame =
      x >= 24 && x <= 488 && y >= 24 && y <= 488 &&
      (x < 34 || x > 478 || y < 34 || y > 478);

    const dx = (x - 256) / 130;
    const dyTop = (y - 156) / 42;
    const dyMid = (y - 256) / 42;
    const dyBot = (y - 356) / 42;

    const onTopRing = Math.abs(dx * dx + dyTop * dyTop - 1) < 0.24;
    const onMidArc = dx * dx + dyMid * dyMid <= 1.12 && dyMid >= 0 && Math.abs(dx * dx + dyMid * dyMid - 1) < 0.26;
    const onBotArc = dx * dx + dyBot * dyBot <= 1.12 && dyBot >= 0 && Math.abs(dx * dx + dyBot * dyBot - 1) < 0.26;
    const onWalls =
      y >= 156 &&
      y <= 356 &&
      (Math.abs(x - 126) <= 8 || Math.abs(x - 386) <= 8);

    if (inOuterFrame || onTopRing || onMidArc || onWalls) {
      r = 20;
      g = 184;
      b = 166;
    } else if (onBotArc) {
      r = 56;
      g = 189;
      b = 248;
    }

    raw[px] = r;
    raw[px + 1] = g;
    raw[px + 2] = b;
    raw[px + 3] = a;
  }
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(WIDTH, 0);
ihdr.writeUInt32BE(HEIGHT, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(raw, { level: 6 });
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const png = Buffer.concat([
  signature,
  makeChunk('IHDR', ihdr),
  makeChunk('IDAT', idat),
  makeChunk('IEND', Buffer.alloc(0)),
]);

const outPath = path.resolve(process.cwd(), 'build', 'icon.png');
fs.writeFileSync(outPath, png);
console.log(`Generated ${outPath} (${png.length} bytes)`);
