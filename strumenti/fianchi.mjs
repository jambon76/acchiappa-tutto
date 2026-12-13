// Analizza l'alpha dei PNG dei personaggi e trova, per ognuno, la riga dei fianchi (dove la sagoma
// si divide in due gambe) e la x di separazione. Uso: node strumenti/fianchi.mjs   (stampa la tabella per corsa.js)
import { leggiPNG } from './zoom.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SOGLIA = 128;
// tratti opachi di una riga: [[x0,x1],...]
export function tratti(im, y) {
  const r = []; let s = -1;
  for (let x = 0; x < im.w; x++) {
    const o = im.px[(y * im.w + x) * 4 + 3] >= SOGLIA;
    if (o && s < 0) s = x;
    if (!o && s >= 0) { r.push([s, x - 1]); s = -1; }
  }
  if (s >= 0) r.push([s, im.w - 1]);
  return r;
}
// righe (dal basso) in cui compaiono due tratti grossi (>=12 px) col vuoto in mezzo; restituisce {fianchi, split, gamba sx/dx}
export function analizza(im) {
  const cand = (y) => { const t = tratti(im, y).filter((q) => q[1] - q[0] >= 12); return t.length >= 2 ? t : null; };
  // dal basso verso l'alto finche' le due gambe restano separate: la riga piu' alta con due tratti consecutivi = cavallo
  let y = im.h - 1; while (y > 0 && !cand(y)) y--;
  const fondo = y; let top = fondo;
  while (top > 0 && cand(top - 1)) top--;
  // x di taglio: centro del vuoto, mediana lungo le righe da top+6 a fondo-4 (poi verificata: dev'essere trasparente su tutte)
  const centri = [];
  for (let yy = top + 6; yy <= fondo - 4; yy++) { const t = cand(yy); if (!t) continue; const a = t[0][1], b = t[t.length - 1][0]; centri.push((a + b) / 2); }
  centri.sort((p, q) => p - q);
  const split = Math.round(centri[centri.length >> 1]);
  return { fianchi: top, split, fondo };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'img');
  for (const n of ['personaggio-a', 'personaggio-b', 'cattivo']) {
    const im = leggiPNG(path.join(dir, n + '.png'));
    console.log(n, im.w + 'x' + im.h, JSON.stringify(analizza(im)));
  }
}
