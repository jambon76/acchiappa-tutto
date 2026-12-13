import test from 'node:test';
import assert from 'node:assert/strict';
import { creaRng } from '../logica.js';
import {
  creaStatoCorsa, aggiorna, salta, generaPercorso, difficoltaCorsa, finestraSalto, dMin,
  OSTACOLI, LANCIO, T_ARIA, T_AVVIO, T_INVULN, T_REAZIONE, FINESTRA_MIN, PG_L, MODALITA_CORSA, VITE_MAX,
} from '../logica-corsa.js';

const DT = 1 / 30;

// Porta il tempo oltre la guardia di avvio senza generare eventi.
function oltreAvvio(st, rng) {
  let t = 0;
  while (t < T_AVVIO + 0.05) { aggiorna(st, DT, rng); t += DT; }
}

// Mette un ostacolo esattamente addosso alla protagonista.
function ostacoloAddosso(st, tipo = 'sasso') {
  const o = OSTACOLI[tipo];
  st.pericoli.push({ id: st.nextId++, kind: 'ostacolo', tipo, s: st.distanza, w: o.w, h: o.h, colpito: false });
}

test('salto: un tocco salta, il secondo in aria fa il doppio salto, il terzo non fa nulla', () => {
  const st = creaStatoCorsa({ livello: 'sfida' });
  const rng = creaRng(1);
  oltreAvvio(st, rng);
  assert.equal(st.pg.aria, false);
  assert.deepEqual(salta(st).map((e) => e.tipo), ['salto']);
  assert.equal(st.pg.aria, true);
  for (let i = 0; i < 3; i++) aggiorna(st, DT, rng);
  const yPrima = st.pg.y;
  assert.ok(yPrima > 0);
  assert.deepEqual(salta(st).map((e) => e.tipo), ['doppio']);
  assert.deepEqual(salta(st), [], 'un solo doppio salto per volta in aria');
  assert.ok(st.pg.vy > 0);
  // atterra
  let guardia = 0;
  while (st.pg.aria && guardia++ < 300) aggiorna(st, DT, rng);
  assert.equal(st.pg.aria, false);
  assert.equal(st.pg.y, 0);
  // atterrando si ricarica
  assert.deepEqual(salta(st).map((e) => e.tipo), ['salto']);
  assert.deepEqual(salta(st).map((e) => e.tipo), ['doppio']);
});

test('salto: il doppio salto sale piu in alto del singolo', () => {
  const rng = creaRng(2);
  const max = (doppio) => {
    const st = creaStatoCorsa({ livello: 'sfida' });
    oltreAvvio(st, rng);
    salta(st);
    let m = 0, d = false;
    for (let i = 0; i < 200 && (st.pg.aria || i === 0); i++) {
      aggiorna(st, 1 / 120, rng);
      m = Math.max(m, st.pg.y);
      if (doppio && !d && st.pg.vy < 0) { d = true; salta(st); }
    }
    return m;
  };
  assert.ok(max(true) > max(false) + 50);
});

test('avvio: nei primi 300 ms il tocco non fa saltare', () => {
  const st = creaStatoCorsa({ livello: 'facile' });
  const rng = creaRng(3);
  aggiorna(st, 0.1, rng);
  assert.ok(st.t < T_AVVIO);
  assert.deepEqual(salta(st), []);
  assert.equal(st.pg.aria, false);
  oltreAvvio(st, rng);
  assert.equal(salta(st).length, 1);
});

test('Facile: non finisce mai, anche con colpi continui', () => {
  const st = creaStatoCorsa({ livello: 'facile' });
  const rng = creaRng(4);
  oltreAvvio(st, rng);
  let colpi = 0, minGap = 1;
  for (let i = 0; i < 30 * 600; i++) {
    // mai un salto, e ogni mezzo secondo un ostacolo addosso
    if (i % 15 === 0) ostacoloAddosso(st);
    const ev = aggiorna(st, DT, rng);
    colpi += ev.filter((e) => e.tipo === 'colpo').length;
    minGap = Math.min(minGap, st.gap);
    assert.equal(st.finita, false);
  }
  assert.ok(colpi >= 100, 'colpi ricevuti: ' + colpi);
  assert.ok(minGap > 0, 'il cattivo non la prende mai, gap minimo ' + minGap);
  assert.ok(minGap >= MODALITA_CORSA.facile.gapMin - 1e-9);
  assert.equal(st.vite, null);
});

test('Facile: dopo un colpo il cattivo si riallontana col tempo', () => {
  const st = creaStatoCorsa({ livello: 'facile' });
  const rng = creaRng(5);
  oltreAvvio(st, rng);
  const prima = st.gap;
  ostacoloAddosso(st);
  aggiorna(st, DT, rng);
  const dopo = st.gap;
  assert.ok(dopo < prima);
  assert.ok(st.smorfia > 0);
  for (let i = 0; i < 30 * 10; i++) aggiorna(st, DT, rng);
  assert.ok(st.gap > dopo);
});

test('Sfida: finisce esattamente al terzo colpo, con invulnerabilita fra uno e l altro', () => {
  const st = creaStatoCorsa({ livello: 'sfida' });
  const rng = creaRng(6);
  oltreAvvio(st, rng);
  assert.equal(st.vite, 3);
  const colpi = [];
  let t = st.t;
  // primo colpo
  ostacoloAddosso(st);
  let ev = aggiorna(st, DT, rng);
  assert.equal(ev.filter((e) => e.tipo === 'colpo').length, 1);
  assert.equal(st.vite, 2);
  assert.ok(st.invuln > 0);
  colpi.push(st.t);
  // un altro ostacolo subito dopo, durante l'invulnerabilita': non conta
  ostacoloAddosso(st);
  ev = aggiorna(st, DT, rng);
  assert.equal(ev.filter((e) => e.tipo === 'colpo').length, 0);
  assert.equal(st.vite, 2);
  assert.equal(st.finita, false);
  // passato 1 s torna vulnerabile
  let guardia = 0;
  while (st.invuln > 0 && guardia++ < 100) aggiorna(st, DT, rng);
  assert.ok(st.t - colpi[0] >= T_INVULN - 1e-6);
  ostacoloAddosso(st);
  ev = aggiorna(st, DT, rng);
  assert.equal(ev.filter((e) => e.tipo === 'colpo').length, 1);
  assert.equal(st.vite, 1);
  assert.equal(st.finita, false);
  guardia = 0;
  while (st.invuln > 0 && guardia++ < 100) aggiorna(st, DT, rng);
  ostacoloAddosso(st);
  ev = aggiorna(st, DT, rng);
  assert.equal(st.vite, 0);
  assert.equal(st.finita, true);
  assert.equal(st.gap, 0, 'il cattivo l ha presa');
  assert.ok(ev.some((e) => e.tipo === 'gameover'));
  assert.equal(st.colpi, 3);
  // a partita finita non succede piu nulla
  assert.deepEqual(aggiorna(st, DT, rng), []);
  assert.deepEqual(salta(st), []);
});

test('Sfida: senza saltare mai la partita finisce al terzo colpo dei pericoli veri', () => {
  const st = creaStatoCorsa({ livello: 'sfida' });
  const rng = creaRng(7);
  st.cuoreS = Infinity; // niente cuori: altrimenti una vita tornerebbe
  const tempiColpo = [];
  for (let i = 0; i < 30 * 300 && !st.finita; i++) {
    const ev = aggiorna(st, DT, rng);
    for (const e of ev) if (e.tipo === 'colpo') tempiColpo.push(st.t);
  }
  assert.equal(st.finita, true);
  assert.equal(st.colpi, 3);
  assert.equal(tempiColpo.length, 3);
  for (let i = 1; i < 3; i++) assert.ok(tempiColpo[i] - tempiColpo[i - 1] >= T_INVULN - 1e-6);
});

test('il cuore allontana il cattivo e in Sfida puo ridare una vita (max 3)', () => {
  const rng = creaRng(8);
  const aggiungiCuore = (st) => st.premi.push({ id: st.nextId++, tipo: 'cuore', s: st.distanza, y: 0, r: 42, presa: false });

  const sf = creaStatoCorsa({ livello: 'sfida' });
  oltreAvvio(sf, rng);
  sf.vite = 2;
  sf.gap = 0.2;
  aggiungiCuore(sf);
  const ev = aggiorna(sf, DT, rng);
  assert.ok(ev.some((e) => e.tipo === 'cuore'));
  assert.equal(sf.vite, 3);
  assert.ok(sf.gap > 0.2 + 0.25);

  // con le vite gia al massimo non salgono oltre
  aggiungiCuore(sf);
  aggiorna(sf, DT, rng);
  assert.equal(sf.vite, VITE_MAX);

  const fa = creaStatoCorsa({ livello: 'facile' });
  oltreAvvio(fa, rng);
  fa.gap = 0.2;
  aggiungiCuore(fa);
  aggiorna(fa, DT, rng);
  assert.ok(fa.gap > 0.45);
});

test('le stelle si raccolgono e ogni 10 parte la festa', () => {
  const st = creaStatoCorsa({ livello: 'facile' });
  const rng = creaRng(9);
  oltreAvvio(st, rng);
  let feste = 0;
  for (let i = 0; i < 10; i++) {
    st.premi.push({ id: st.nextId++, tipo: 'stella', s: st.distanza, y: 55, r: 42, presa: false });
    feste += aggiorna(st, DT, rng).filter((e) => e.tipo === 'festa').length;
  }
  assert.equal(st.stelle, 10);
  assert.equal(feste, 1);
});

test('difficolta: in Sfida cresce col tempo (velocita, lanci, spazi), in Facile resta quasi ferma', () => {
  const a = difficoltaCorsa('sfida', 0);
  const b = difficoltaCorsa('sfida', 60);
  const c = difficoltaCorsa('sfida', 200);
  assert.ok(b.velocita > a.velocita && c.velocita >= b.velocita);
  assert.ok(b.probLancio > a.probLancio);
  assert.ok(b.extraMin < a.extraMin);
  const f0 = difficoltaCorsa('facile', 0);
  const f1 = difficoltaCorsa('facile', 600);
  assert.ok(f1.velocita - f0.velocita <= 25);
  assert.ok(f1.velocita < a.velocita);
});

test('il metraggio cresce con la corsa e non dipende dalla larghezza dello schermo', () => {
  const rng1 = creaRng(10), rng2 = creaRng(10);
  const s1 = creaStatoCorsa({ livello: 'facile', w: 460 });
  const s2 = creaStatoCorsa({ livello: 'facile', w: 1500 });
  for (let i = 0; i < 300; i++) { aggiorna(s1, DT, rng1); aggiorna(s2, DT, rng2); }
  assert.equal(s1.metri, s2.metri);
  assert.ok(s1.metri > 10);
});

test('equita: ogni tipo di ostacolo si supera col salto singolo alla velocita massima', () => {
  for (const livello of ['facile', 'sfida']) {
    const vmax = MODALITA_CORSA[livello].velocita.tetto;
    for (const [nome, o] of Object.entries(OSTACOLI)) {
      const f = finestraSalto(o.h, o.w, vmax);
      assert.ok(f >= FINESTRA_MIN, `${livello} ${nome}: finestra ${f.toFixed(3)} s`);
    }
  }
});

// Controllo di spaziatura sul percorso generato: minimo calcolato dalla sola fisica (senza i margini di gioco).
test('equita: su 2000 semi la distanza fra pericoli consecutivi basta sempre per un salto singolo', () => {
  for (const livello of ['facile', 'sfida']) {
    let confronti = 0, lanci = 0;
    for (let seme = 1; seme <= 2000; seme++) {
      const rng = creaRng(seme);
      const pericoli = generaPercorso(livello, rng, 180);
      for (let i = 1; i < pericoli.length; i++) {
        const a = pericoli[i - 1], b = pericoli[i];
        const v = Math.max(a.vArrivo, b.vArrivo);
        const posA = a.s - (a.aim || 0), posB = b.s - (b.aim || 0);
        const minimo = v * T_ARIA + PG_L + (a.w + b.w) / 2; // senza margine di reazione
        assert.ok(posB - posA >= minimo, `${livello} seme ${seme}: ${(posB - posA).toFixed(0)} < ${minimo.toFixed(0)}`);
        confronti++;
        if (b.kind === 'lancio') lanci++;
      }
    }
    assert.ok(confronti > 20000, 'confronti ' + confronti);
    assert.ok(lanci > 500, 'lanci ' + lanci);
  }
});

test('equita: in Facile il margine fra pericoli e molto piu largo del minimo', () => {
  const rng = creaRng(11);
  const p = generaPercorso('facile', rng, 200);
  for (let i = 1; i < p.length; i++) {
    const v = p[i].vArrivo;
    assert.ok(p[i].s - p[i - 1].s >= dMin(v, p[i - 1].w, p[i].w) * 1.9);
  }
});

// Bot indipendente: salta solo col salto singolo, centrato sul pericolo. Deve arrivare a zero colpi.
function giocaBot(livello, seme, secondi) {
  const rng = creaRng(seme);
  const st = creaStatoCorsa({ livello });
  const n = Math.ceil(secondi / DT);
  for (let i = 0; i < n && !st.finita; i++) {
    if (!st.pg.aria) {
      const pe = st.pericoli.find((e) => !e.colpito && e.s - (e.aim || 0) - st.distanza > -20);
      if (pe) {
        const dx = pe.s - (pe.aim || 0) - st.distanza;
        if (dx / st.velocita <= T_ARIA / 2) salta(st);
      }
    }
    aggiorna(st, DT, rng);
  }
  return st;
}

test('equita: un giocatore che usa solo il salto singolo non viene mai colpito (200 semi, Facile e Sfida)', () => {
  for (const livello of ['facile', 'sfida']) {
    for (let seme = 1; seme <= 200; seme++) {
      const st = giocaBot(livello, seme, 120);
      assert.equal(st.colpi, 0, `${livello} seme ${seme}: colpi ${st.colpi} a ${st.t.toFixed(1)} s`);
      assert.equal(st.finita, false);
    }
  }
});

test('lanci: avviso, volo e caduta in quest ordine, e conta solo se lei e a terra sul punto', () => {
  const st = creaStatoCorsa({ livello: 'sfida' });
  const rng = creaRng(12);
  oltreAvvio(st, rng);
  st.pericoli = [];
  st.ultimo = { s: st.distanza + 9000, w: 10 };
  st.pericoli.push({
    id: st.nextId++, kind: 'lancio', tipo: 'fulmine', s: st.distanza + st.velocita * 3, w: LANCIO.w, h: LANCIO.h,
    aim: 0, fase: 'dormiente', tLancio: 0, tTerra: 0, colpito: false,
  });
  const ordine = [];
  let colpi = 0;
  for (let i = 0; i < 30 * 5; i++) {
    for (const e of aggiorna(st, DT, rng)) {
      if (['avviso', 'lancio', 'cade'].includes(e.tipo)) ordine.push(e.tipo);
      if (e.tipo === 'colpo') colpi++;
    }
  }
  assert.deepEqual(ordine, ['avviso', 'lancio', 'cade']);
  assert.equal(colpi, 1, 'a terra sul punto: colpita');

  // se salta al momento giusto, non conta
  const st2 = creaStatoCorsa({ livello: 'sfida' });
  const rng2 = creaRng(12);
  oltreAvvio(st2, rng2);
  st2.pericoli = [];
  st2.ultimo = { s: st2.distanza + 9000, w: 10 };
  const s = st2.distanza + st2.velocita * 3;
  st2.pericoli.push({
    id: st2.nextId++, kind: 'lancio', tipo: 'fango', s, w: LANCIO.w, h: LANCIO.h,
    aim: 0, fase: 'dormiente', tLancio: 0, tTerra: 0, colpito: false,
  });
  for (let i = 0; i < 30 * 5; i++) {
    if (!st2.pg.aria && (s - st2.distanza) / st2.velocita <= T_ARIA / 2) salta(st2);
    aggiorna(st2, DT, rng2);
  }
  assert.equal(st2.colpi, 0);
});

test('ridimensionare non cambia le regole: la protagonista resta al 35% della larghezza', async () => {
  const { ridimensiona } = await import('../logica-corsa.js');
  const st = creaStatoCorsa({ livello: 'facile', w: 500 });
  assert.equal(st.pg.x, 175);
  ridimensiona(st, 1000);
  assert.equal(st.pg.x, 350);
});

void T_REAZIONE;
