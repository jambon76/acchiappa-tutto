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
      // misure vere dei PNG (cattivo 411x632, personaggi ~400x632)
      this.naturalWidth = /cattivo/.test(v) ? 411 : 409; this.naturalHeight = 632;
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

// ---------- Scappa! ----------
function vaiAllaCorsa(env, livello, pointer = true) {
  tocca(env, 'scappa', pointer);
  assert.equal(env.api.stato().schermata, 'scelta');
  tocca(env, 'pa', pointer);
  assert.equal(env.api.stato().schermata, 'livello');
  tocca(env, livello === 'facile' ? 'corsaFacile' : 'corsaSfida', pointer);
  assert.equal(env.api.stato().schermata, 'partita');
  assert.equal(env.api.stato().gioco, 'corsa');
}

function corsaTocco(env, x, y, id = 5) {
  env.canvas.emetti('pointerdown', { pointerId: id, clientX: x, clientY: y });
  env.canvas.emetti('pointerup', { pointerId: id, clientX: x, clientY: y });
}

// Tocchi casuali (deterministici) per `secondi`; si ferma se la schermata cambia.
function corsaCasuale(env, secondi, seme, prob = 0.06) {
  const r = creaRng(seme);
  const n = Math.round(secondi * 60);
  let rigiocate = 0;
  for (let i = 0; i < n; i++) {
    if (env.api.stato().schermata === 'fine') { tocca(env, 'rigioca'); rigiocate++; continue; } // riparte e continua fino ai secondi richiesti
    if (r() < prob) corsaTocco(env, 300 + r() * 300, 500 + r() * 400);
    env.frame();
  }
}

test('Home: tre bottoni grandi, dentro lo schermo e senza sovrapposizioni', () => {
  for (const [larghezza, altezza] of [[375, 667], [667, 375], [1024, 768], [820, 1180], [768, 1024]]) {
    const env = sessione({ larghezza, altezza });
    const l = env.api.bottoni();
    const nomi = ['facile', 'sfida', 'scappa', 'audio'];
    for (const n of nomi) {
      const r = l[n];
      assert.ok(r, `${n} mancante a ${larghezza}x${altezza}`);
      assert.ok(r.w >= 64 && r.h >= 64, `${n} troppo piccolo a ${larghezza}x${altezza}`);
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= larghezza && r.y + r.h <= altezza, `${n} fuori schermo a ${larghezza}x${altezza}`);
    }
    for (let i = 0; i < nomi.length; i++) {
      for (let j = i + 1; j < nomi.length; j++) {
        const a = l[nomi[i]], b = l[nomi[j]];
        const sovrapposti = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        assert.equal(sovrapposti, false, `${nomi[i]} e ${nomi[j]} si sovrappongono a ${larghezza}x${altezza}`);
      }
    }
  }
});

test('Scappa: il tocco che avvia la corsa non e un salto', () => {
  const env = sessione({});
  vaiAllaCorsa(env, 'facile');
  const c0 = env.api.stato().corsa;
  assert.equal(c0.pg.aria, false);
  // secondo tocco subito dopo, nello stesso punto del bottone appena premuto
  const b = { x: 410, y: 700 };
  corsaTocco(env, b.x, b.y);
  env.frame();
  const c1 = env.api.stato().corsa;
  assert.ok(c1.t < 0.3, 'siamo ancora nei 300 ms iniziali');
  assert.equal(c1.pg.aria, false, 'nessun salto nei primi 300 ms');
  assert.equal(c1.pg.y, 0);
  for (let i = 0; i < 30; i++) env.frame(); // > 300 ms
  corsaTocco(env, b.x, b.y);
  env.frame();
  assert.equal(env.api.stato().corsa.pg.aria, true, 'dopo 300 ms il tocco fa saltare');
});

test('Scappa Facile: 2 minuti di tocchi casuali, nessuna eccezione, non finisce mai', () => {
  const env = sessione({});
  vaiAllaCorsa(env, 'facile');
  corsaCasuale(env, 120, 21);
  const s = env.api.stato();
  assert.equal(s.schermata, 'partita', 'Facile non arriva alla schermata finale');
  assert.equal(s.corsa.finita, false);
  assert.equal(s.corsa.vite, null);
  assert.ok(s.corsa.gap > 0, 'il cattivo non la prende');
  assert.ok(s.corsa.metri > 100, 'ha percorso strada: ' + s.corsa.metri);
  tocca(env, 'casa');
  assert.equal(env.api.stato().schermata, 'home');
  assert.equal(env.api.stato().corsa, null);
});

test('Scappa Facile: anche senza mai saltare non finisce', () => {
  const env = sessione({});
  vaiAllaCorsa(env, 'facile');
  for (let i = 0; i < 120 * 60; i++) env.frame();
  const s = env.api.stato();
  assert.equal(s.schermata, 'partita');
  assert.equal(s.corsa.finita, false);
  assert.ok(s.corsa.colpi > 0, 'qualche inciampo c\'e stato');
});

test('Scappa Sfida: 2 minuti di tocchi casuali senza eccezioni, record separato', () => {
  const env = sessione({});
  env.mem.set('acchiappa-tutto:record', '77');
  vaiAllaCorsa(env, 'sfida');
  corsaCasuale(env, 120, 33);
  assert.ok(['partita', 'fine'].includes(env.api.stato().schermata));
  assert.equal(env.mem.get('acchiappa-tutto:record'), '77', 'il record di Acchiappa tutto non cambia');
});

test('Scappa Sfida: senza saltare finisce, salva il record a parte, rigioca e casa', () => {
  const env = sessione({});
  env.mem.set('acchiappa-tutto:record', '77');
  vaiAllaCorsa(env, 'sfida');
  for (let i = 0; i < 300 * 60 && env.api.stato().schermata === 'partita'; i++) env.frame();
  const s = env.api.stato();
  assert.equal(s.schermata, 'fine', 'game over raggiunto');
  assert.equal(s.gioco, 'corsa');
  assert.ok(s.fine.punteggio > 0, 'metri > 0');
  assert.equal(s.fine.nuovo, true);
  assert.equal(env.mem.get('acchiappa-tutto:record-scappa'), String(s.fine.punteggio));
  assert.equal(env.mem.get('acchiappa-tutto:record'), '77', 'chiave "record" intatta');
  tocca(env, 'rigioca');
  assert.equal(env.api.stato().schermata, 'partita');
  assert.equal(env.api.stato().gioco, 'corsa');
  assert.equal(env.api.stato().corsa.vite, 3);
  tocca(env, 'casa');
  assert.equal(env.api.stato().schermata, 'home');
  // Acchiappa tutto funziona ancora dopo la corsa
  tocca(env, 'facile');
  tocca(env, 'pb');
  assert.equal(env.api.stato().schermata, 'partita');
  assert.equal(env.api.stato().gioco, 'acchiappa');
  assert.ok(env.api.stato().partita);
});

test('Scappa: auto-pausa in background e ripresa', () => {
  const env = sessione({});
  vaiAllaCorsa(env, 'facile');
  for (let i = 0; i < 30; i++) env.frame();
  env.doc.hidden = true;
  for (const f of env.ascoltiDoc.visibilitychange || []) f({});
  assert.equal(env.api.stato().pausa, true);
  const m = env.api.stato().corsa.metri, d = env.api.stato().corsa.distanza;
  for (let i = 0; i < 60; i++) env.frame();
  assert.equal(env.api.stato().corsa.distanza, d, 'in pausa il mondo e fermo');
  void m;
  tocca(env, 'continua');
  assert.equal(env.api.stato().pausa, false);
});

test('Scappa: verticale, orizzontale e rotazione a meta corsa senza errori', () => {
  for (const [w, h] of [[375, 667], [667, 375], [1024, 768]]) {
    const env = sessione({ larghezza: w, altezza: h });
    vaiAllaCorsa(env, 'sfida');
    corsaCasuale(env, 20, 9);
    env.win.innerWidth = h; env.win.innerHeight = w;
    for (const f of env.ascoltiWin.resize || []) f({});
    corsaCasuale(env, 20, 10);
    const c = env.api.stato().corsa;
    if (c) assert.ok(Math.abs(c.pg.x - 0.35 * c.w) < 1e-6, 'protagonista al 35% della larghezza');
  }
});

test('Scappa senza immagini e con touch (niente PointerEvent)', () => {
  const env = sessione({ immagini: 'errore', pointer: false });
  vaiAllaCorsa(env, 'facile', false);
  for (let i = 0; i < 600; i++) {
    if (i % 40 === 0) {
      env.canvas.emetti('touchstart', { changedTouches: [{ identifier: 3, clientX: 400, clientY: 700 }] });
      env.canvas.emetti('touchend', { changedTouches: [{ identifier: 3, clientX: 400, clientY: 700 }] });
    }
    env.frame();
  }
  assert.equal(env.api.stato().schermata, 'partita');
});

test('Scappa: con le misure vere dei PNG il cattivo si vede avvicinarsi anche in verticale', () => {
  for (const [w, h] of [[390, 844], [375, 667], [667, 375], [1024, 768]]) {
    const env = sessione({ larghezza: w, altezza: h });
    vaiAllaCorsa(env, 'sfida');
    const a = env.api.stato();
    const vicino = a.posCattivo(0), lontano = a.posCattivo(1);
    const px = a.corsa.pg.x;
    assert.ok(vicino.x < px, `vicino dietro di lei a ${w}x${h}`);
    assert.ok(vicino.x - lontano.x >= vicino.cw * 0.45, `corsa visibile a ${w}x${h}: ${vicino.x - lontano.x}`);
    assert.ok(lontano.x + vicino.cw / 2 > 0, `non esce del tutto a ${w}x${h}`);
    assert.ok(a.posCattivo(0.5).x < vicino.x && a.posCattivo(0.5).x > lontano.x);
  }
});
