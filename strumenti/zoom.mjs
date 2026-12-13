// Debug: ritaglia e ingrandisce una zona di un PNG RGBA 8 bit con griglia numerata.
// Uso: node strumenti/zoom.mjs in.png x0 y0 larg alt scala passo out.png
import fs from 'node:fs'; import zlib from 'node:zlib';
import { savePNG } from './png.mjs'; import { disegnaGriglia } from './griglia.mjs';
export function leggiPNG(file) {
  const b = fs.readFileSync(file); let p = 8, w, h, idat = [];
  while (p < b.length) { const l = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8); if (t === 'IHDR') { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12); } if (t === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + l)); p += 12 + l; }
  const raw = zlib.inflateSync(Buffer.concat(idat)); const px = new Uint8Array(w * h * 4); const st = w * 4 + 1;
  for (let y = 0; y < h; y++) { const f = raw[y * st]; for (let x = 0; x < w * 4; x++) { const v = raw[y * st + 1 + x]; const a = x >= 4 ? px[y * w * 4 + x - 4] : 0, u = y ? px[(y - 1) * w * 4 + x] : 0, c = (x >= 4 && y) ? px[(y - 1) * w * 4 + x - 4] : 0; let r = v;
    if (f === 1) r = v + a; else if (f === 2) r = v + u; else if (f === 3) r = v + ((a + u) >> 1); else if (f === 4) { const pp = a + u - c, pa = Math.abs(pp - a), pb = Math.abs(pp - u), pc = Math.abs(pp - c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? u : c); } px[y * w * 4 + x] = r & 255; } }
  return { w, h, px };
}
if (process.argv[1] && process.argv[1].endsWith('zoom.mjs')) {
  const [, , inp, x0, y0, cw, ch, sc, passo, out] = process.argv; const X0 = +x0, Y0 = +y0, W = +cw, H = +ch, S = +sc; const im = leggiPNG(inp);
  const ow = Math.round(W * S), oh = Math.round(H * S); const o = new Uint8Array(ow * oh * 4);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) { const sx = Math.min(im.w - 1, Math.floor(X0 + x / S)), sy = Math.min(im.h - 1, Math.floor(Y0 + y / S)); const i = (sy * im.w + sx) * 4, j = (y * ow + x) * 4; const al = im.px[i + 3] / 255; const ck = ((x >> 4) + (y >> 4)) & 1 ? 150 : 200; o[j] = im.px[i] * al + ck * (1 - al); o[j + 1] = im.px[i + 1] * al + ck * (1 - al); o[j + 2] = im.px[i + 2] * al + ck * (1 - al); o[j + 3] = 255; }
  disegnaGriglia(o, ow, oh, X0, Y0, S, +passo); savePNG(out, ow, oh, o);
}
