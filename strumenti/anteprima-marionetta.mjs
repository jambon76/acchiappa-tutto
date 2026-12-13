// Anteprima della marionetta: i 3 personaggi in 3 pose di corsa (gamba sx avanti, centro, gamba sx indietro)
// su scacchiera, ricomponendo i pezzi come fa corsa.js (stessa tabella FIANCHI e stessa poseCorsa).
// Uso: node strumenti/anteprima-marionetta.mjs   ->  anteprime/marionetta.png
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { leggiPNG } from './zoom.mjs';
import { savePNG, resizeArea, rgbToRgba } from './png.mjs';
import { FIANCHI, SOVRAPPOSIZIONE, poseCorsa } from '../corsa.js';

const radice = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOMI = [['a', 'personaggio-a'], ['b', 'personaggio-b'], ['cattivo', 'cattivo']];
const FASI = [Math.PI / 2, 0, -Math.PI / 2]; // sin = 1 (sx avanti), 0 (centro), -1 (sx indietro)
const CW = 480, CH = 700, BASE = 660; // cella e riga del suolo

function campiona(im, x, y) { // bilineare premoltiplicato; ritorna [r,g,b,a] con r,g,b premoltiplicati (0..255)
  if (x < 0 || y < 0 || x > im.w - 1 || y > im.h - 1) return null;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const x1 = Math.min(x0 + 1, im.w - 1), y1 = Math.min(y0 + 1, im.h - 1);
  const out = [0, 0, 0, 0];
  for (const [xx, yy, wgt] of [[x0, y0, (1 - fx) * (1 - fy)], [x1, y0, fx * (1 - fy)], [x0, y1, (1 - fx) * fy], [x1, y1, fx * fy]]) {
    const o = (yy * im.w + xx) * 4, a = im.px[o + 3] / 255;
    out[0] += im.px[o] * a * wgt; out[1] += im.px[o + 1] * a * wgt; out[2] += im.px[o + 2] * a * wgt; out[3] += a * wgt;
  }
  return out;
}

const W = CW * 3, H = CH * 3;
const rgb = new Float32Array(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = ((x >> 4) + (y >> 4)) & 1 ? 205 : 235; const o = (y * W + x) * 3; rgb[o] = rgb[o + 1] = rgb[o + 2] = c; }

NOMI.forEach(([chiave, file], col) => {
  const im = leggiPNG(path.join(radice, 'img', file + '.png'));
  const T = FIANCHI[chiave], ov = SOVRAPPOSIZIONE;
  FASI.forEach((fase, riga) => {
    const pose = poseCorsa(fase, { velocita: 300 });
    const hy = -T.h + T.fianchi, cx = col * CW + CW / 2, by = riga * CH + BASE - pose.rimbalzo * T.h;
    const strati = [ // dal fondo: gamba sx, gamba dx, busto
      { x0: 0, x1: T.split, px: -T.w / 2 + T.pivSx, ang: pose.angSx, y0: T.fianchi - ov, y1: T.h, piv: T.pivSx },
      { x0: T.split, x1: T.w, px: -T.w / 2 + T.pivDx, ang: pose.angDx, y0: T.fianchi - ov, y1: T.h, piv: T.pivDx },
      { x0: 0, x1: T.w, px: -T.w / 2 + T.split, ang: pose.inclina, y0: 0, y1: T.fianchi, piv: T.split },
    ];
    for (const s of strati) {
      const co = Math.cos(s.ang), si = Math.sin(s.ang);
      for (let Y = riga * CH; Y < (riga + 1) * CH; Y++) for (let X = col * CW; X < (col + 1) * CW; X++) {
        const rx = X + 0.5 - cx - s.px, ry = Y + 0.5 - by - hy;
        const u = rx * co + ry * si, v = -rx * si + ry * co; // inverso della rotazione
        const sx = u + s.piv, sy = T.fianchi + v;
        if (sx < s.x0 || sx >= s.x1 || sy < s.y0 || sy >= s.y1) continue;
        const c = campiona(im, sx - 0.5, sy - 0.5); if (!c || c[3] <= 0) continue;
        const o = (Y * W + X) * 3, k = 1 - c[3];
        rgb[o] = c[0] + rgb[o] * k; rgb[o + 1] = c[1] + rgb[o + 1] * k; rgb[o + 2] = c[2] + rgb[o + 2] * k;
      }
    }
  });
});

const dst = new Uint8Array(W * H * 3); for (let i = 0; i < dst.length; i++) dst[i] = Math.round(rgb[i]);
const w2 = W / 2, h2 = H / 2;
const rid = resizeArea(dst, W, H, 3, w2, h2);
fs.mkdirSync(path.join(radice, 'anteprime'), { recursive: true });
savePNG(path.join(radice, 'anteprime', 'marionetta.png'), w2, h2, rgbToRgba(rid, w2, h2));
console.log('anteprime/marionetta.png', w2 + 'x' + h2);
