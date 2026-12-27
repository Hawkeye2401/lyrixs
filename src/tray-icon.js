const zlib = require('zlib');

// Pure-JS PNG encoder to generate crisp icons without external assets
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function createLogoPngBuffer(size = 32) {
  const width = size;
  const height = size;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  const r = size * 0.24;
  const bars = [
    { y0: 0.27, y1: 0.37, x0: 0.22, x1: 0.78, color: [242, 244, 249, 255] },
    { y0: 0.45, y1: 0.55, x0: 0.22, x1: 0.64, color: [185, 190, 204, 255] },
    { y0: 0.63, y1: 0.73, x0: 0.22, x1: 0.73, color: [224, 227, 236, 255] },
  ];

  function roundedRectDist(px, py, x0, y0, x1, y1, rad) {
    const cx = Math.max(x0 + rad, Math.min(px, x1 - rad));
    const cy = Math.max(y0 + rad, Math.min(py, y1 - rad));
    return Math.hypot(px - cx, py - cy) - rad;
  }

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 4;
      const d = roundedRectDist(x + 0.5, y + 0.5, 1, 1, width - 1, height - 1, r);
      if (d > 0.7) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }
      const bgAlpha = Math.max(0, Math.min(1, 0.7 - d));
      let cr = 18;
      let cg = 16;
      let cb = 22;
      let ca = bgAlpha;

      // Subtle top border glow
      if (d > -1.3) {
        cr = 55;
        cg = 44;
        cb = 58;
      }

      for (const b of bars) {
        const bx0 = b.x0 * width;
        const bx1 = b.x1 * width;
        const by0 = b.y0 * height;
        const by1 = b.y1 * height;
        const br = (by1 - by0) * 0.5;
        const bd = roundedRectDist(x + 0.5, y + 0.5, bx0, by0, bx1, by1, br);
        if (bd < 0.7) {
          const ba = Math.max(0, Math.min(1, 0.7 - bd));
          cr = Math.round(cr * (1 - ba) + b.color[0] * ba);
          cg = Math.round(cg * (1 - ba) + b.color[1] * ba);
          cb = Math.round(cb * (1 - ba) + b.color[2] * ba);
          ca = Math.max(ca, ba);
        }
      }

      raw[idx] = cr;
      raw[idx + 1] = cg;
      raw[idx + 2] = cb;
      raw[idx + 3] = Math.round(ca * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

module.exports = { createLogoPngBuffer };
