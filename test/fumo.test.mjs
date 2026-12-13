// Prova di fumo: fa girare avvia() con un ambiente finto (niente browser).
import test from 'node:test';
import assert from 'node:assert/strict';
import { avvia } from '../gioco.js';
import { creaRng } from '../logica.js';

const DT = 1000 / 60;

function creaCtx() {
  const base = {};
  const gradiente = () => ({ addColorStop() {} });
  return new Proxy(base, {
    get(t, p) {
      if (p === 'measureText') return () => ({ width: 10 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return gradiente;
      if (p in t) return t[p];
      return () => undefined;
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}

function fakeCanvas() {
  const ascolti = {};
  return {
    width: 0, height: 0, clientWidth: 820, clientHeight: 1180,
    getContext: () => creaCtx(),
    addEventListener(n, f) { (ascolti[n] = ascolti[n] || []).push(f); },
    setPointerCapture() {},
    emetti(n, ev) { for (const f of ascolti[n] || []) f({ preventDefault() {}, timeStamp: 0, ...ev }); },
  };
}

function creaAmbiente({ immagini = 'ok', pointer = true, larghezza = 820, altezza = 1180 } = {}) {
  const ascoltiWin = {}, ascoltiDoc = {};
  const coda = [];
  const mem = new Map();
  const canvas = fakeCanvas();
  const win = {
    innerWidth: larghezza, innerHeight: altezza, devicePixelRatio: 2,
    addEventListener(n, f) { (ascoltiWin[n] = ascoltiWin[n] || []).push(f); },
    getComputedStyle: () => ({ paddingTop: '20px', paddingRight: '0px', paddingBottom: '20px', paddingLeft: '0px' }),
    setTimeout: () => 0,
  };
  if (pointer) win.PointerEvent = function PointerEvent() {};
  const doc = {
    hidden: false, visibilityState: 'visible',
    createElement: () => ({ width: 0, height: 0, getContext: () => creaCtx() }),
    getElementById: () => ({}),
    addEventListener(n, f) { (ascoltiDoc[n] = ascoltiDoc[n] || []).push(f); },
  };
  class Img {
    set src(v) {
      this._src = v;
      this.naturalWidth = 300; this.naturalHeight = 600;
      queueMicrotask(() => (immagini === 'ok' ? this.onload && this.onload() : this.onerror && this.onerror()));
    }
  }
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  let ts = 0;
  const amb = {
    window: win, document: doc, canvas, Image: Img, storage, rilancia: true, senzaServiceWorker: true,
    navigator: {}, rng: creaRng(7), casuale: creaRng(11),
    requestAnimationFrame: (f) => { coda.push(f); return coda.length; },
  };
  const frame = () => { const c = coda.splice(0); ts += DT; for (const f of c) f(ts); };
  return { amb, canvas, win, doc, frame, ascoltiWin, ascoltiDoc, mem };
}

const centro = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

function tocca(env, id, pointer = true) {
  const api = env.api;
  const b = api.bottoni()[id];
  assert.ok(b, 'bottone mancante: ' + id + ' in ' + api.stato().schermata);
  const { x, y } = centro(b);
  if (pointer) {
    env.canvas.emetti('pointerdown', { pointerId: 1, clientX: x, clientY: y });
    env.frame();
    env.canvas.emetti('pointerup', { pointerId: 1, clientX: x, clientY: y });
  } else {
    env.canvas.emetti('touchstart', { changedTouches: [{ identifier: 1, clientX: x, clientY: y }] });
    env.frame();
    env.canvas.emetti('touchend', { changedTouches: [{ identifier: 1, clientX: x, clientY: y }] });
  }
  env.frame();
}

// Gioca: insegue l'oggetto buono piu' basso; opz.cattivi = se true prende anche i cattivi.
function gioca(env, secondi, { pointer = true, prendiCattivi = false, fermoSePersa = false } = {}) {
  const api = env.api;
  const n = Math.round(secondi * 60);
  let giu = false;
  for (let i = 0; i < n; i++) {
    const st = api.stato();
    if (st.schermata !== 'partita') break;
    const p = st.partita;
    if (p.finita && fermoSePersa) break;
    let tx = null, ymax = -1e9;
    for (const o of p.oggetti) {
      if ((o.buono || prendiCattivi) && o.y > ymax && o.y < p.pg.y + p.pg.h) { ymax = o.y; tx = o.x; }
    }
    if (tx == null) tx = p.w / 2 + Math.sin(i / 40) * p.w * 0.3;
    const scala = 1180 / 1000;
    const cx = tx * scala, cy = 600;
    if (!giu) {
      if (pointer) env.canvas.emetti('pointerdown', { pointerId: 2, clientX: cx, clientY: 900 });
      else env.canvas.emetti('touchstart', { changedTouches: [{ identifier: 2, clientX: cx, clientY: 900 }] });
      giu = true;
    } else if (pointer) env.canvas.emetti('pointermove', { pointerId: 2, clientX: cx, clientY: cy });
    else env.canvas.emetti('touchmove', { changedTouches: [{ identifier: 2, clientX: cx, clientY: cy }] });
    env.frame();
  }
  if (giu) {
    if (pointer) env.canvas.emetti('pointerup', { pointerId: 2, clientX: 0, clientY: 0 });
    else env.canvas.emetti('touchend', { changedTouches: [{ identifier: 2, clientX: 0, clientY: 0 }] });
  }
}

function sessione(opzioni) {
  const env = creaAmbiente(opzioni);
  env.api = avvia(env.amb);
  for (let i = 0; i < 3; i++) env.frame();
  return env;
}

for (const pointer of [true, false]) {
  for (const immagini of ['ok', 'errore']) {
    test(`percorso completo (pointer=${pointer}, immagini=${immagini})`, async () => {
      const env = sessione({ pointer, immagini });
      await Promise.resolve();
      assert.equal(env.api.stato().schermata, 'home');

      // Facile: 2 minuti
      tocca(env, 'facile', pointer);
      assert.equal(env.api.stato().schermata, 'scelta');
      tocca(env, 'pa', pointer);
      assert.equal(env.api.stato().schermata, 'partita');
      gioca(env, 120, { pointer });
      const facile = env.api.stato().partita;
      assert.equal(facile.finita, false, 'Facile non finisce mai');
      assert.ok(facile.punteggio > 0, 'punteggio Facile > 0');
      tocca(env, 'casa', pointer);
      assert.equal(env.api.stato().schermata, 'home');

      // Sfida fino al game over (max 5 minuti)
      tocca(env, 'sfida', pointer);
      tocca(env, 'pb', pointer);
      assert.equal(env.api.stato().modalita, 'sfida');
      gioca(env, 20, { pointer });
      const punti = env.api.stato().partita ? env.api.stato().partita.punteggio : 0;
      assert.ok(punti > 0, 'punteggio Sfida > 0');
      gioca(env, 300, { pointer, prendiCattivi: true });
      for (let i = 0; i < 200 && env.api.stato().schermata === 'partita'; i++) env.frame();
      assert.equal(env.api.stato().schermata, 'fine', 'game over raggiunto');
      assert.ok(env.api.stato().fine.punteggio > 0);

      // Rigioca, poi Casa
      tocca(env, 'rigioca', pointer);
      assert.equal(env.api.stato().schermata, 'partita');
      gioca(env, 5, { pointer });
      env.win && (env.doc.hidden = true);
      for (const f of env.ascoltiDoc.visibilitychange || []) f({});
      assert.equal(env.api.stato().pausa, true, 'auto-pausa');
      tocca(env, 'continua', pointer);
      assert.equal(env.api.stato().pausa, false);
      tocca(env, 'casa', pointer);
      assert.equal(env.api.stato().schermata, 'home');
    });
  }
}

test('record salvato solo se battuto', () => {
  const env = sessione({});
  tocca(env, 'sfida');
  tocca(env, 'pa');
  gioca(env, 300, { prendiCattivi: true });
  for (let i = 0; i < 200 && env.api.stato().schermata === 'partita'; i++) env.frame();
  const r = env.api.stato().record;
  assert.ok(r >= 0);
  assert.equal(env.mem.get('acchiappa-tutto:record') ?? '0', String(r));
});

test('ridimensionamento e rotazione senza errori', () => {
  const env = sessione({});
  tocca(env, 'facile');
  tocca(env, 'pa');
  gioca(env, 2);
  env.win.innerWidth = 1180; env.win.innerHeight = 820;
  for (const f of env.ascoltiWin.resize || []) f({});
  for (let i = 0; i < 60; i++) env.frame();
  tocca(env, 'audio' in env.api.bottoni() ? 'audio' : 'casa');
});

test('audio on/off salvato', () => {
  const env = sessione({});
  tocca(env, 'audio');
  assert.equal(env.mem.get('acchiappa-tutto:audio'), '0');
  assert.equal(env.api.stato().audioAttivo, false);
});
