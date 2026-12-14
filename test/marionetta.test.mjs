// Marionetta (gambe che corrono), sprite veri, schermata di fine e Home a piu' misure.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { avvia } from '../gioco.js';
import { creaRng } from '../logica.js';
import { FIANCHI, poseCorsa, frequenzaCorsa, AMPIEZZA_CORSA, POSA_ARIA, disposizioneFine, decorazioniHome } from '../corsa.js';
import { leggiPNG } from '../strumenti/zoom.mjs';

const radice = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = { a: 'personaggio-a', b: 'personaggio-b', cattivo: 'cattivo' };
const png = {};
for (const k of Object.keys(FILE)) png[k] = leggiPNG(path.join(radice, 'img', FILE[k] + '.png'));
const alpha = (im, x, y) => im.px[(y * im.w + x) * 4 + 3];

// ---------- posa ----------
test('posa: gambe in controfase, ampiezza nei limiti, a ogni fase e velocita', () => {
  for (const velocita of [235, 300, 480]) {
    for (let f = 0; f < 6.3; f += 0.1) {
      const p = poseCorsa(f, { velocita });
      assert.ok(Math.abs(p.angSx + p.angDx) < 1e-12, 'controfase');
      assert.ok(Math.abs(p.angSx) <= AMPIEZZA_CORSA.max + 1e-9, 'ampiezza massima');
      assert.ok(p.rimbalzo >= 0 && p.rimbalzo <= 0.03, 'rimbalzo piccolo e verso l\'alto');
    }
    const picco = Math.max(...Array.from({ length: 64 }, (_, i) => Math.abs(poseCorsa(i * 0.1, { velocita }).angSx)));
    assert.ok(picco >= 0.34 && picco <= 0.5, 'tra 20 e 29 gradi circa: ' + picco);
  }
  assert.ok(poseCorsa(Math.PI / 2, { velocita: 480 }).angSx < poseCorsa(Math.PI / 2, { velocita: 235 }).angSx, 'a velocita maggiore escursione maggiore');
});
test('posa: in aria le gambe sono raccolte (posa di salto), ferme rispetto alla fase', () => {
  const a = poseCorsa(0.3, { aria: true, vy: 0 }), b = poseCorsa(2.9, { aria: true, vy: 0 });
  assert.deepEqual(a, b);
  assert.ok(a.angSx < 0 && a.angDx > 0, 'una davanti e una dietro');
  assert.ok(Math.abs(a.angSx) <= 0.65 && Math.abs(a.angDx) <= 0.65);
  assert.equal(a.rimbalzo, 0);
  const su = poseCorsa(0, { aria: true, vy: 900 }), giu = poseCorsa(0, { aria: true, vy: -900 });
  assert.ok(Math.abs(su.angSx - giu.angSx) < 0.2, 'poco movimento con la velocita verticale');
  assert.ok(Math.abs(POSA_ARIA.davanti) <= 0.65);
});
test('posa: la frequenza dei passi cresce con la velocita', () => {
  let prec = 0;
  for (const v of [100, 235, 300, 400, 480]) { const f = frequenzaCorsa(v); assert.ok(f >= prec, 'monotona'); prec = f; }
  assert.ok(frequenzaCorsa(480) > frequenzaCorsa(235));
  assert.ok(frequenzaCorsa(0) > 0 && frequenzaCorsa(1e6) < 30, 'sempre finita e limitata');
});
test('posa: disegno specchiato (dir -1) inverte gli angoli', () => {
  const n = poseCorsa(1.1, { velocita: 300, dir: 1 }), s = poseCorsa(1.1, { velocita: 300, dir: -1 });
  assert.ok(Math.abs(n.angSx + s.angSx) < 1e-12 && Math.abs(n.angDx + s.angDx) < 1e-12 && Math.abs(n.inclina + s.inclina) < 1e-12);
});

// ---------- tabella dei fianchi ----------
for (const k of Object.keys(FILE)) {
  test(`tabella fianchi (${k}): dentro l'immagine e coerente col PNG vero`, () => {
    const T = FIANCHI[k], im = png[k];
    assert.equal(T.w, im.w); assert.equal(T.h, im.h);
    assert.ok(T.fianchi > T.h * 0.5 && T.fianchi < T.h * 0.95, 'fianchi nella meta bassa');
    assert.ok(0 < T.pivSx && T.pivSx < T.split && T.split < T.pivDx && T.pivDx < T.w, 'perni e taglio ordinati dentro la larghezza');
    // i perni stanno sul corpo (alpha opaca) alla riga dei fianchi + qualche pixel
    assert.ok(alpha(im, T.pivSx, T.fianchi + 14) > 200 && alpha(im, T.pivDx, T.fianchi + 14) > 200, 'perni sulle gambe');
  });
  // vuoto fra le gambe: il taglio non deve attraversare pixel opachi (altrimenti la marionetta strappa il disegno)
  if (k === 'a' || k === 'cattivo') test(`sprite vero (${k}): trasparente fra le gambe`, () => {
    const T = FIANCHI[k], im = png[k];
    let tot = 0, trasp = 0;
    for (let y = T.fianchi + 8; y < T.h - 10; y++) {
      tot++; if (alpha(im, T.split, y) < 10) trasp++;
    }
    assert.equal(trasp, tot, `colonna di taglio x=${T.split}: ${tot - trasp} righe non trasparenti`);
    // e un po di vuoto attorno al taglio a meta gamba (il cattivo ha una fessura stretta, con un filo di ombra ai lati)
    const y = Math.round((T.fianchi + T.h) / 2);
    for (let x = T.split - 2; x <= T.split + 2; x++) assert.ok(alpha(im, x, y) < 10, `x=${x} y=${y}`);
  });
}

// ---------- fine corsa e Home ----------
test('fine corsa: riga record + stelle dentro lo schermo e senza sovrapposizioni (375, 390, 1024)', () => {
  const larghezza = (str, dim) => str.length * dim * 0.7; // stima larga
  for (const W of [320, 375, 390, 1024]) {
    const pw = Math.min(W * 0.9, 560), max = pw - 48;
    for (const [record, stelle] of [[12345, 9999], [99999, 12], [5, 1234], [null, 8888], [4321, null], [123456, 123456]]) {
      const d = disposizioneFine({ W, max, record, stelle, larghezza });
      let fine = -1;
      assert.ok(d.x0 >= (W - pw) / 2 && d.x1 <= (W + pw) / 2, `W=${W} gruppo ${d.x0}..${d.x1} fuori dal pannello`);
      for (const v of d.voci) {
        const a = v.icona.cx - v.icona.s / 2, b = v.testo.x + v.testo.w;
        assert.ok(a >= 0 && b <= W, 'fuori schermo');
        assert.ok(a >= fine - 1e-9, 'sovrapposizione');
        assert.ok(v.icona.cx + v.icona.s / 2 <= v.testo.x + 1e-9, 'icona sopra il testo');
        fine = b;
      }
    }
  }
});

const DT = 1000 / 60;
function ambiente(larghezza, altezza) { // come in fumo.test.mjs, in piccolo
  const ctx = new Proxy({}, { get: (t, p) => (p === 'measureText' ? () => ({ width: 10 }) : p === 'createLinearGradient' || p === 'createRadialGradient' ? () => ({ addColorStop() {} }) : p in t ? t[p] : () => undefined), set: (t, p, v) => { t[p] = v; return true; } });
  const asc = {};
  const canvas = { width: 0, height: 0, clientWidth: larghezza, clientHeight: altezza, getContext: () => ctx, addEventListener(n, f) { (asc[n] = asc[n] || []).push(f); }, setPointerCapture() {}, emetti(n, ev) { for (const f of asc[n] || []) f({ preventDefault() {}, timeStamp: 0, ...ev }); } };
  const win = { innerWidth: larghezza, innerHeight: altezza, devicePixelRatio: 2, addEventListener() {}, getComputedStyle: () => ({ paddingTop: '20px', paddingRight: '0px', paddingBottom: '20px', paddingLeft: '0px' }), setTimeout: () => 0, PointerEvent: function PointerEvent() {} };
  const doc = { hidden: false, visibilityState: 'visible', createElement: () => ({ width: 0, height: 0, getContext: () => ctx }), getElementById: () => ({}), addEventListener() {} };
  class Img { set src(v) { this.naturalWidth = /cattivo/.test(v) ? 411 : 409; this.naturalHeight = 632; queueMicrotask(() => this.onload && this.onload()); } }
  const coda = []; let ts = 0;
  const amb = { window: win, document: doc, canvas, Image: Img, storage: { getItem: () => null, setItem() {} }, rilancia: true, senzaServiceWorker: true, navigator: {}, rng: creaRng(7), casuale: creaRng(11), requestAnimationFrame: (f) => { coda.push(f); return coda.length; } };
  const frame = () => { const c = coda.splice(0); ts += DT; for (const f of c) f(ts); };
  const api = avvia(amb);
  for (let i = 0; i < 3; i++) frame();
  const tocca = (id) => { const b = api.bottoni()[id]; const x = b.x + b.w / 2, y = b.y + b.h / 2; canvas.emetti('pointerdown', { pointerId: 1, clientX: x, clientY: y }); frame(); canvas.emetti('pointerup', { pointerId: 1, clientX: x, clientY: y }); frame(); };
  return { api, frame, tocca };
}
const si = (a, b, m = 0) => a.x < b.x + b.w + m && a.x + a.w > b.x - m && a.y < b.y + b.h + m && a.y + a.h > b.y - m;

for (const [W, H] of [[375, 667], [390, 844], [1024, 768]]) {
  test(`Home ${W}x${H}: sprite decorativi dentro lo schermo e senza coprire i bottoni`, () => {
    const env = ambiente(W, H);
    assert.equal(env.api.stato().schermata, 'home');
    const bt = env.api.bottoni(), bottoni = [bt.facile, bt.sfida, bt.scappa, bt.stella, bt.due, bt.audio];
    const dec = env.api.decorazioniHome();
    assert.ok(dec.length >= 1, 'almeno un personaggio decorativo si vede');
    for (const d of dec) {
      const r = { x: d.x - d.w / 2, y: d.fondo - d.h, w: d.w, h: d.h };
      assert.ok(r.x >= 0 && r.x + r.w <= W && r.y >= 0 && r.y + r.h <= H, `${d.nome} fuori schermo`);
      for (const b of bottoni) assert.ok(!si(r, b), `${d.nome} copre un bottone (${JSON.stringify(r)} vs ${JSON.stringify(b)})`);
    }
  });
}
test('Home 375x667: la funzione pura rimpicciolisce invece di coprire Scappa', () => {
  const l = ambiente(375, 667).api.bottoni();
  const grande = decorazioniHome({ W: 375, H: 667, ins: { t: 20, r: 0, b: 20, l: 0 }, bottoni: [], prop: () => 0.65 });
  const vero = decorazioniHome({ W: 375, H: 667, ins: { t: 20, r: 0, b: 20, l: 0 }, bottoni: [l.facile, l.sfida, l.scappa, l.stella, l.due], prop: () => 0.65 });
  assert.ok(vero.length === 0 || vero[0].h < grande[0].h, 'piu piccolo (o omesso) quando i bottoni occupano il posto');
});

test('Scappa Sfida a 375x667: la schermata di fine sta dentro lo schermo', () => {
  const env = ambiente(375, 667);
  env.tocca('scappa'); env.tocca('pa'); env.tocca('corsaSfida');
  for (let i = 0; i < 300 * 60 && env.api.stato().schermata === 'partita'; i++) env.frame();
  const s = env.api.stato();
  assert.equal(s.schermata, 'fine');
  env.frame();
  const d = env.api.disposizioneFine();
  assert.ok(d.x0 >= 0 && d.x1 <= 375);
  const l = env.api.bottoni();
  for (const b of [l.rigioca, l.casaFine]) assert.ok(b.x >= 0 && b.x + b.w <= 375 && b.y + b.h <= 667);
});
