#!/usr/bin/env node
// Scontorno dei disegni a mano fotografati -> sprite PNG RGBA con bordo adesivo e ombra.
// Uso: node strumenti/scontorna.mjs [nome ...]      (DEBUG=1 salva anche le maschere in anteprime/)
// Zero dipendenze: solo Node 22.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeJPEG, readOrientation, applyOrientation } from './jpeg.mjs';
import { savePNG, resizeArea, rgbToRgba } from './png.mjs';
import { rimuoviRighe } from './righe.mjs';
import { chiudi, sfondoDaBordo, componenti, poligono, normalizzaCarta, adesivo } from './sagoma.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ============================================================================
// TABELLA DI CONFIGURAZIONE
// Coordinate in pixel della foto GIA' RUOTATA (EXIF applicato), 1932 x 2576.
//  crop      [x0,y0,x1,y1]  ritaglio: esclude titolo, margini del quaderno e tavolo
//  chiusura  raggio (px, risoluzione piena) della chiusura morfologica del tratto
//  inchiostro { lum, sat }  e' "tratto" un pixel con luminanza < lum oppure saturazione > sat
//  riempi    poligoni [[x,y],...] (coordinate RELATIVE AL RITAGLIO, cioe' foto meno x0,y0 del crop) forzati a PRIMO PIANO prima del riempimento (chiudono i varchi)
//  taglia    poligoni (coord. ritaglio) in cui il TRATTO viene cancellato prima di tutto (resti del titolo)
//  togli     poligoni (coord. ritaglio) in cui la CARTA (non il tratto) viene forzata a sfondo dopo il riempimento
//  testa     riquadro (frazioni dello sprite finale) usato per l'icona
// ============================================================================
const SOGGETTI = {
  'personaggio-a': {
    crop: [360, 240, 1745, 2430], chiusura: 18, inchiostro: { lum: 175, sat: 38 },
    riempi: [
      // manica e fianco sinistro: il contorno a matita ha larghi varchi tra le righe bianche
      [[600, 795], [520, 880], [480, 940], [440, 995], [395, 1055], [360, 1085], [305, 1140], [265, 1180], [190, 1205], [185, 1262],
       [330, 1288], [360, 1278], [430, 1238], [495, 1218], [548, 1170], [552, 1245], [535, 1280], [518, 1350], [502, 1400], [488, 1462],
       [700, 1462], [700, 800]],
      // fianco destro del busto: le righe finiscono senza contorno
      [[800, 1030], [940, 1030], [935, 1120], [925, 1250], [922, 1320], [925, 1450], [800, 1460]],
      // viso: il contorno sinistro a matita e' sottilissimo e interrotto
      [[345, 195], [340, 350], [355, 450], [380, 535], [412, 595], [442, 648], [474, 698], [514, 742], [566, 782], [606, 815],
       [900, 850], [1100, 800], [1150, 600], [1150, 250], [700, 190]],
    ],
    taglia: [
      // riga a matita (fondo del foglio) che unisce i due piedi: via il tratto, cosi' il vuoto fra le gambe resta aperto fino ai piedi
      [[585, 2015], [800, 2015], [800, 2200], [585, 2200]],
    ],
    togli: [
      // carta racchiusa tra viso/spalla e la ciocca destra (a sfondo, come lo spazio a sinistra)
      [[1175, 330], [1212, 330], [1212, 1120], [1196, 1112], [1161, 1056], [1122, 999], [1080, 929], [1035, 845], [1050, 820], [1110, 780], [1170, 600]],
      // carta fra le gambe (a sfondo, cosi' le gambe si possono muovere nella corsa): dal cavallo ai piedi, appena dentro i bordi interni delle gambe
      [[610, 1822], [822, 1822], [822, 1900], [812, 2000], [802, 2090], [800, 2230], [530, 2230], [540, 2090], [560, 2000], [582, 1900]],
    ], testa: [0.05, 0.0, 0.95, 0.42],
  },
  'personaggio-b': {
    crop: [320, 205, 1690, 2510], chiusura: 5, inchiostro: { lum: 165, sat: 60 },
    taglia: [[[150, 0], [375, 0], [375, 90], [150, 90]],
      // carta rosata in basso a destra della mano (cast della foto, scambiato per tratto)
      [[1100, 1665], [1130, 1645], [1165, 1630], [1195, 1585], [1235, 1535], [1250, 1495], [1300, 1445], [1335, 1435], [1400, 1435], [1400, 1850], [1100, 1850]]],
    riempi: [],
    togli: [[[1080, 640], [1100, 640], [1100, 995], [1030, 998], [930, 805], [960, 770]]], //carta tra viso, treccia e braccio
     testa: [0.05, 0.0, 0.95, 0.42],
  },
  'cattivo': {
    crop: [160, 225, 1640, 2460], chiusura: 6, inchiostro: { lum: 165, sat: 60 },
    taglia: [[[1030, 0], [1400, 0], [1400, 188], [1030, 188]], [[988, 138], [1030, 138], [1030, 168], [988, 168]]], // righe del quaderno in alto a destra
    riempi: [], togli: [], testa: [0.05, 0.0, 0.95, 0.42],
  },
};
const ALTEZZA = 600;               // altezza del personaggio (senza bordo adesivo)
const CARTA = [255, 253, 248];     // #fffdf8
const AZZURRO = [191, 227, 245];   // cielo pastello per le icone
// ============================================================================

const DEBUG = !!process.env.DEBUG;
const dirImg = path.join(ROOT, 'img'), dirAnt = path.join(ROOT, 'anteprime');
fs.mkdirSync(dirImg, { recursive: true }); fs.mkdirSync(dirAnt, { recursive: true });

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

function lavora(nome, cfg) {
  const t0 = Date.now();
  const buf = fs.readFileSync(path.join(ROOT, 'sorgenti', nome + '.jpg'));
  let img = decodeJPEG(buf); img = applyOrientation(img, readOrientation(buf));
  rimuoviRighe(img);
  const [cx0, cy0, cx1, cy1] = cfg.crop; const w = cx1 - cx0, h = cy1 - cy0;
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) rgb.set(img.rgb.subarray(((cy0 + y) * img.width + cx0) * 3, ((cy0 + y) * img.width + cx1) * 3), y * w * 3);
  normalizzaCarta(rgb, w, h);
  if (DEBUG) savePNG(path.join(dirAnt, `dbg-${nome}-norm.png`), w, h, rgbToRgba(rgb, w, h));
  // maschera del tratto
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2]; const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (lum(r, g, b) < cfg.inchiostro.lum || mx - mn > cfg.inchiostro.sat) ink[i] = 1; }
  for (const p of cfg.taglia || []) { const t = new Uint8Array(w * h); poligono(t, w, h, p, 1, 0, 0, 1); for (let i = 0; i < w * h; i++) if (t[i]) ink[i] = 0; } // cancella il tratto (titolo, righe residue)
  let m = chiudi(ink, w, h, cfg.chiusura);
  for (const p of cfg.riempi) poligono(m, w, h, p, 1, 0, 0, 1);
  const bg = sfondoDaBordo(m, w, h);
  let fg = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) fg[i] = bg[i] ? 0 : 1;
  for (const p of cfg.togli) { const t = new Uint8Array(w * h); poligono(t, w, h, p, 1, 0, 0, 1); for (let i = 0; i < w * h; i++) if (t[i] && !ink[i]) fg[i] = 0; } // toglie solo carta, mai tratto
  // tieni solo la componente principale (>= 3% della maggiore) per scartare macchie isolate
  const { lab, aree, n } = componenti(fg, w, h); let big = 0; for (let k = 1; k <= n; k++) if (aree[k] > big) big = aree[k];
  for (let i = 0; i < w * h; i++) if (fg[i] && aree[lab[i]] < big * 0.03) fg[i] = 0;
  if (DEBUG) { const d = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) { const c = fg[i] ? (ink[i] ? 0 : 255) : 120; d[i * 3] = d[i * 3 + 1] = d[i * 3 + 2] = c; } savePNG(path.join(dirAnt, `dbg-${nome}-maschera.png`), w, h, rgbToRgba(d, w, h)); }
  // bbox
  let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (fg[y * w + x]) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
  // RGBA a piena risoluzione sul bbox: carta interna -> CARTA, tratto lasciato com'e'
  const full = new Uint8Array(bw * bh * 4);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const si = (by0 + y) * w + bx0 + x; const o = (y * bw + x) * 4;
    if (!fg[si]) continue; let r = rgb[si * 3], g = rgb[si * 3 + 1], b = rgb[si * 3 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b); const l = lum(r, g, b);
    if (!ink[si]) { // carta: spinge verso CARTA in base a quanto e' chiara/neutra
      const k = Math.min(1, Math.max(0, (l - 200) / 40)) * Math.min(1, Math.max(0, (60 - (mx - mn)) / 30));
      r += (CARTA[0] - r) * k; g += (CARTA[1] - g) * k; b += (CARTA[2] - b) * k; }
    full[o] = r; full[o + 1] = g; full[o + 2] = b; full[o + 3] = 255; }
  // ridimensiona (premoltiplicato) a ALTEZZA
  const dh = ALTEZZA, dw = Math.max(1, Math.round(bw * ALTEZZA / bh));
  const pm = new Float32Array(bw * bh * 4); for (let i = 0; i < bw * bh; i++) { const a = full[i * 4 + 3] / 255; pm[i * 4] = full[i * 4] * a; pm[i * 4 + 1] = full[i * 4 + 1] * a; pm[i * 4 + 2] = full[i * 4 + 2] * a; pm[i * 4 + 3] = a * 255; }
  const rs = resizeArea(pm, bw, bh, 4, dw, dh); const spr = new Uint8Array(dw * dh * 4);
  for (let i = 0; i < dw * dh; i++) { const a = rs[i * 4 + 3] / 255; spr[i * 4 + 3] = Math.round(Math.min(255, rs[i * 4 + 3]));
    if (a > 0.003) { spr[i * 4] = Math.min(255, rs[i * 4] / a + 0.5); spr[i * 4 + 1] = Math.min(255, rs[i * 4 + 1] / a + 0.5); spr[i * 4 + 2] = Math.min(255, rs[i * 4 + 2] / a + 0.5); } }
  const ad = adesivo(spr, dw, dh);
  savePNG(path.join(dirImg, nome + '.png'), ad.w, ad.h, ad.rgba);
  let tr = 0, op = 0; const N = ad.w * ad.h; for (let i = 0; i < N; i++) { const a = ad.rgba[i * 4 + 3]; if (a < 10) tr++; else if (a > 245) op++; }
  console.log(`${nome}: ${ad.w}x${ad.h}px  trasparente ${(100 * tr / N).toFixed(1)}%  opaco ${(100 * op / N).toFixed(1)}%  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  return { nome, ...ad, testa: cfg.testa };
}

// ---- composizioni -----------------------------------------------------------
function sopra(dst, dw, dh, src, sw, sh, ox, oy) { // composizione "over" di src RGBA su dst RGBA opaco
  for (let y = 0; y < sh; y++) { const yy = y + oy; if (yy < 0 || yy >= dh) continue; for (let x = 0; x < sw; x++) { const xx = x + ox; if (xx < 0 || xx >= dw) continue; const s = (y * sw + x) * 4, d = (yy * dw + xx) * 4; const a = src[s + 3] / 255; if (!a) continue;
    for (let c = 0; c < 3; c++) dst[d + c] = src[s + c] * a + dst[d + c] * (1 - a); dst[d + 3] = 255; } }
}
function ritaglia(s, fx) { const [a, b, c, d] = fx; const x0 = Math.round(a * s.w), y0 = Math.round(b * s.h), x1 = Math.round(c * s.w), y1 = Math.round(d * s.h); const w = x1 - x0, h = y1 - y0; const o = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) o.set(s.rgba.subarray(((y0 + y) * s.w + x0) * 4, ((y0 + y) * s.w + x1) * 4), y * w * 4); return { w, h, rgba: o }; }
function ridim(s, dw, dh) { const pm = new Float32Array(s.w * s.h * 4); for (let i = 0; i < s.w * s.h; i++) { const a = s.rgba[i * 4 + 3] / 255; pm[i * 4] = s.rgba[i * 4] * a; pm[i * 4 + 1] = s.rgba[i * 4 + 1] * a; pm[i * 4 + 2] = s.rgba[i * 4 + 2] * a; pm[i * 4 + 3] = s.rgba[i * 4 + 3]; }
  const r = resizeArea(pm, s.w, s.h, 4, dw, dh); const o = new Uint8Array(dw * dh * 4); for (let i = 0; i < dw * dh; i++) { const a = r[i * 4 + 3] / 255; o[i * 4 + 3] = Math.min(255, Math.round(r[i * 4 + 3])); if (a > 0.003) for (let c = 0; c < 3; c++) o[i * 4 + c] = Math.min(255, r[i * 4 + c] / a + 0.5); } return { w: dw, h: dh, rgba: o }; }

function icone(a, b) {
  const S = 512; const px = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) { px[i * 4] = AZZURRO[0]; px[i * 4 + 1] = AZZURRO[1]; px[i * 4 + 2] = AZZURRO[2]; px[i * 4 + 3] = 255; }
  [a, b].forEach((sp, k) => { const t = ritaglia(sp, sp.testa); const cellW = S / 2 + 22, cellH = S - 40; const f = Math.min(cellW / t.w, cellH / t.h); const dw = Math.round(t.w * f), dh = Math.round(t.h * f); const r = ridim(t, dw, dh);
    sopra(px, S, S, r.rgba, dw, dh, Math.round(k * S / 2 + (S / 2 - dw) / 2), Math.round((S - dh) / 2)); });
  savePNG(path.join(dirImg, 'icona-512.png'), S, S, px);
  for (const n of [192, 180]) { const r = resizeArea(px, S, S, 4, n, n); savePNG(path.join(dirImg, `icona-${n}.png`), n, n, Uint8Array.from(r, v => Math.max(0, Math.min(255, Math.round(v))))); }
  console.log('icone: icona-180.png icona-192.png icona-512.png');
}

function foglio(sprites) {
  const cw = Math.max(...sprites.map(s => s.w)) + 20, ch = Math.max(...sprites.map(s => s.h)) + 20; const W = cw * sprites.length, H = ch * 2; const px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; let c; if (y < ch) c = ((x >> 4) + (y >> 4)) & 1 ? 170 : 205; else c = -1; if (c >= 0) { px[o] = px[o + 1] = px[o + 2] = c; } else { px[o] = 18; px[o + 1] = 28; px[o + 2] = 78; } px[o + 3] = 255; }
  sprites.forEach((s, k) => { for (let r = 0; r < 2; r++) sopra(px, W, H, s.rgba, s.w, s.h, k * cw + 10, r * ch + 10); });
  savePNG(path.join(dirAnt, 'foglio-prova.png'), W, H, px); console.log(`foglio-prova.png ${W}x${H}`);
}

const chiesti = process.argv.slice(2); const nomi = Object.keys(SOGGETTI).filter(n => !chiesti.length || chiesti.includes(n));
const out = {}; for (const n of nomi) out[n] = lavora(n, SOGGETTI[n]);
if (nomi.length === 3) { icone(out['personaggio-a'], out['personaggio-b']); foglio(nomi.map(n => out[n])); }
