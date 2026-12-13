import test from 'node:test';
import assert from 'node:assert/strict';
import {
  creaRng, creaStato, creaOggetto, aggiorna, collisione, difficolta, moltiplicatore,
  aggiornaRecord, rettangoloGiocatore, impostaMira, MODALITA, TIPI_BUONI, TIPI_CATTIVI,
  PRESE_FUGA, ridimensiona,
} from '../logica.js';

// Mette un oggetto esattamente sopra il personaggio, cosi' viene preso al prossimo passo.
function lanciaSuPersonaggio(st, rng, tipo) {
  const r = rettangoloGiocatore(st);
  const o = creaOggetto(st, rng, { tipo, x: r.x + r.w / 2, y: r.y + r.h / 2 });
  o.amp = 0; o.fase = 0;
  return o;
}

test('collisione: cerchio dentro, fuori e indulgenza', () => {
  const r = { x: 100, y: 100, w: 100, h: 100 };
  assert.equal(collisione({ x: 150, y: 150, r: 10 }, r), true);
  assert.equal(collisione({ x: 100 - 30, y: 150, r: 20 }, r), false);
  assert.equal(collisione({ x: 100 - 15, y: 150, r: 20 }, r), true);
  // il fattore rimpicciolisce il cerchio, il margine allarga il rettangolo
  assert.equal(collisione({ x: 100 - 15, y: 150, r: 20 }, r, { fattore: 0.5 }), false);
  assert.equal(collisione({ x: 100 - 30, y: 150, r: 20 }, r, { margine: 15 }), true);
  // angolo: distanza diagonale
  assert.equal(collisione({ x: 90, y: 90, r: 15 }, r), true);
  assert.equal(collisione({ x: 80, y: 80, r: 15 }, r), false);
});

test('RNG deterministico: stesso seme, stessa sequenza e stessa partita', () => {
  const a = creaRng(42), b = creaRng(42), c = creaRng(43);
  const sa = Array.from({ length: 10 }, a), sb = Array.from({ length: 10 }, b), sc = Array.from({ length: 10 }, c);
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  sa.forEach((v) => assert.ok(v >= 0 && v < 1));
  const gioca = (seme) => {
    const rng = creaRng(seme);
    const st = creaStato({ modalita: 'sfida', w: 460 });
    for (let i = 0; i < 1200; i++) aggiorna(st, 1 / 60, rng);
    return JSON.stringify([st.punteggio, st.vite, st.prese, st.oggetti.map((o) => [o.tipo, Math.round(o.x), Math.round(o.y)])]);
  };
  assert.equal(gioca(7), gioca(7));
});

test('il cattivo lancia oggetti buoni e cattivi dei tipi previsti', () => {
  const rng = creaRng(3);
  const st = creaStato({ modalita: 'sfida', w: 460 });
  const visti = new Set();
  let lanci = 0;
  for (let i = 0; i < 60 * 120; i++) {
    for (const e of aggiorna(st, 1 / 60, rng)) if (e.tipo === 'lancio') { lanci++; visti.add(e.ogg.tipo); }
    if (st.finita) break;
  }
  assert.ok(lanci > 10);
  for (const t of visti) assert.ok(TIPI_BUONI.includes(t) || TIPI_CATTIVI.includes(t));
});

test('Facile: mai game over, nemmeno prendendo 100 oggetti cattivi', () => {
  const rng = creaRng(1);
  const st = creaStato({ modalita: 'facile', w: 460 });
  for (let i = 0; i < 100; i++) {
    lanciaSuPersonaggio(st, rng, i % 2 ? 'fulmine' : 'fango');
    aggiorna(st, 1 / 60, rng);
  }
  assert.equal(st.cattiviPresi, 100);
  assert.equal(st.finita, false);
  assert.equal(st.vite, null);
  assert.equal(st.punteggio, 0);
});

test('Facile: festa ogni 10 prese e fuga del cattivo a 30', () => {
  const rng = creaRng(1);
  const st = creaStato({ modalita: 'facile', w: 460 });
  const tipi = [];
  for (let i = 0; i < 30; i++) {
    lanciaSuPersonaggio(st, rng, 'stella');
    for (const e of aggiorna(st, 1 / 60, rng)) tipi.push(e.tipo);
  }
  assert.equal(tipi.filter((t) => t === 'festa').length, 2); // a 10 e a 20
  assert.equal(tipi.filter((t) => t === 'fuga').length, 1);  // a 30
  assert.equal(st.prese, PRESE_FUGA);
  assert.equal(st.cattivo.stato, 'scappa');
  // dopo un po' esce, rientra e il gioco riparte con il contatore che continua
  let rientrato = false;
  for (let i = 0; i < 60 * 12 && !rientrato; i++) {
    for (const e of aggiorna(st, 1 / 60, rng)) if (e.tipo === 'rientro') rientrato = true;
  }
  assert.ok(rientrato);
  assert.equal(st.cattivo.stato, 'cammina');
  assert.equal(st.prese, 30);
});

test('Sfida: game over dopo 3 cattivi, non prima', () => {
  const rng = creaRng(5);
  const st = creaStato({ modalita: 'sfida', w: 460 });
  assert.equal(st.vite, 3);
  lanciaSuPersonaggio(st, rng, 'fulmine'); aggiorna(st, 1 / 60, rng);
  assert.equal(st.vite, 2); assert.equal(st.finita, false);
  lanciaSuPersonaggio(st, rng, 'fango'); aggiorna(st, 1 / 60, rng);
  assert.equal(st.vite, 1); assert.equal(st.finita, false);
  lanciaSuPersonaggio(st, rng, 'fulmine');
  const ev = aggiorna(st, 1 / 60, rng);
  assert.equal(st.vite, 0);
  assert.equal(st.finita, true);
  assert.ok(ev.some((e) => e.tipo === 'gameover'));
  // a partita finita non cambia piu' nulla
  const t = st.t;
  aggiorna(st, 1 / 60, rng);
  assert.equal(st.t, t);
});

test('Sfida: perdere un oggetto buono non toglie vite (ma azzera la combo)', () => {
  const rng = creaRng(5);
  const st = creaStato({ modalita: 'sfida', w: 460 });
  st.combo = 4;
  const o = creaOggetto(st, rng, { tipo: 'cuore', x: 20, y: st.h + 200 });
  impostaMira(st, st.w - 30);
  aggiorna(st, 1 / 60, rng);
  assert.equal(st.vite, 3);
  assert.equal(st.mancate, 1);
  assert.equal(st.combo, 0);
  assert.ok(!st.oggetti.includes(o));
});

test('la difficolta cresce col tempo e rispetta il tetto', () => {
  const d0 = difficolta('sfida', 0), d1 = difficolta('sfida', 16), d2 = difficolta('sfida', 60);
  assert.ok(d1.velocita > d0.velocita && d2.velocita > d1.velocita);
  assert.ok(d1.intervallo < d0.intervallo && d2.intervallo < d1.intervallo);
  assert.ok(d2.probCattivi > d0.probCattivi);
  const cfg = MODALITA.sfida;
  for (const t of [200, 1000, 100000]) {
    const d = difficolta('sfida', t);
    assert.ok(d.velocita <= cfg.tetto.velocita + 1e-9);
    assert.ok(d.intervallo >= cfg.tetto.intervalloMin - 1e-9);
    assert.ok(d.probCattivi <= cfg.tetto.probCattivi + 1e-9);
  }
  assert.equal(difficolta('sfida', 100000).livello, cfg.maxLivello);
  // Facile: costante e lenta
  assert.deepEqual(difficolta('facile', 0), difficolta('facile', 999));
  assert.ok(difficolta('facile', 0).velocita < difficolta('sfida', 0).velocita);
  assert.equal(difficolta('facile', 0).probCattivi, 0.15);
});

test('combo e punteggio: il moltiplicatore sale e un cattivo azzera la combo', () => {
  assert.equal(moltiplicatore(0), 1);
  assert.equal(moltiplicatore(4), 1);
  assert.equal(moltiplicatore(5), 2);
  assert.equal(moltiplicatore(10), 3);
  assert.equal(moltiplicatore(500), 5);
  const rng = creaRng(9);
  const st = creaStato({ modalita: 'sfida', w: 460 });
  let somma = 0;
  for (let i = 1; i <= 12; i++) {
    lanciaSuPersonaggio(st, rng, 'fragola');
    aggiorna(st, 1 / 60, rng);
    somma += moltiplicatore(i);
  }
  assert.equal(st.punteggio, somma);
  assert.equal(st.combo, 12);
  assert.equal(st.comboMax, 12);
  lanciaSuPersonaggio(st, rng, 'fango');
  aggiorna(st, 1 / 60, rng);
  assert.equal(st.combo, 0);
  assert.equal(st.comboMax, 12);
  assert.equal(st.punteggio, somma);
});

test('record aggiornato solo se superato', () => {
  assert.deepEqual(aggiornaRecord(0, 5), { record: 5, nuovo: true });
  assert.deepEqual(aggiornaRecord(10, 5), { record: 10, nuovo: false });
  assert.deepEqual(aggiornaRecord(10, 10), { record: 10, nuovo: false });
  assert.deepEqual(aggiornaRecord(10, 11), { record: 11, nuovo: true });
  assert.deepEqual(aggiornaRecord(null, 0), { record: 0, nuovo: false });
  assert.deepEqual(aggiornaRecord(NaN, 3), { record: 3, nuovo: true });
});

test('ridimensiona mantiene tutto dentro lo schermo', () => {
  const rng = creaRng(2);
  const st = creaStato({ modalita: 'facile', w: 900 });
  creaOggetto(st, rng, { tipo: 'stella', x: 850 });
  impostaMira(st, 880);
  for (let i = 0; i < 120; i++) aggiorna(st, 1 / 60, rng);
  ridimensiona(st, 460);
  assert.ok(st.pg.x <= 460 && st.pg.mira <= 460);
  assert.ok(st.cattivo.x <= 460);
  for (const o of st.oggetti) assert.ok(o.x0 <= 460);
});
