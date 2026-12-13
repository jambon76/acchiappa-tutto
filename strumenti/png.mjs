// Encoder PNG RGBA (zlib di Node) + riduzione ad area (box average) + salvataggio anteprime.
import zlib from 'node:zlib';
import fs from 'node:fs';
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
// rgba: Uint8Array w*h*4 (non premoltiplicato)
export function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
export function savePNG(path, w, h, rgba) { fs.writeFileSync(path, encodePNG(w, h, rgba)); }
// Riduzione ad area (box average) di un'immagine con `ch` canali (3 o 4). Per RGBA media premoltiplicata.
export function resizeArea(src, sw, sh, ch, dw, dh) {
  const dst = new Uint8Array(dw * dh * ch);
  const xs = sw / dw, ys = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = y * ys, y1 = (y + 1) * ys;
    for (let x = 0; x < dw; x++) {
      const x0 = x * xs, x1 = (x + 1) * xs;
      const acc = new Float64Array(ch); let wsum = 0;
      for (let yy = Math.floor(y0); yy < Math.min(sh, Math.ceil(y1)); yy++) {
        const wy = Math.min(yy + 1, y1) - Math.max(yy, y0);
        for (let xx = Math.floor(x0); xx < Math.min(sw, Math.ceil(x1)); xx++) {
          const wgt = wy * (Math.min(xx + 1, x1) - Math.max(xx, x0)); const i = (yy * sw + xx) * ch;
          if (ch === 4) { const a = src[i + 3] / 255 * wgt; acc[0] += src[i] * a; acc[1] += src[i + 1] * a; acc[2] += src[i + 2] * a; acc[3] += a; }
          else for (let c = 0; c < ch; c++) acc[c] += src[i + c] * wgt;
          wsum += wgt;
        }
      }
      const o = (y * dw + x) * ch;
      if (ch === 4) { const a = acc[3]; if (a > 0) { dst[o] = acc[0] / a + 0.5; dst[o + 1] = acc[1] / a + 0.5; dst[o + 2] = acc[2] / a + 0.5; } dst[o + 3] = a / wsum * 255 + 0.5; }
      else for (let c = 0; c < ch; c++) dst[o + c] = acc[c] / wsum + 0.5;
    }
  }
  return dst;
}
export function rgbToRgba(rgb, w, h) { const o = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { o[i * 4] = rgb[i * 3]; o[i * 4 + 1] = rgb[i * 3 + 1]; o[i * 4 + 2] = rgb[i * 3 + 2]; o[i * 4 + 3] = 255; } return o; }
export function savePreviewRGB(path, img, maxDim = 900) {
  const s = Math.min(1, maxDim / Math.max(img.width, img.height)); const dw = Math.round(img.width * s), dh = Math.round(img.height * s);
  const r = resizeArea(img.rgb, img.width, img.height, 3, dw, dh); savePNG(path, dw, dh, rgbToRgba(r, dw, dh));
}
