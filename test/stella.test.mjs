// "1, 2, 3 stella": regole pure + prove di fumo (solo e in due, con DOM e canvas finti).
import test from 'node:test';
import assert from 'node:assert/strict';
import { creaRng } from '../logica.js';
import * as S from '../logica-stella.js';
import { creaDispositivo, creaCoppia, tocca, DT } from './ambiente.mjs';

const H = 1 / 120;
function avanza(st, sec) { const ev = []; let t = 0; while (t < sec && !st.finita) { ev.push(...S.aggiornaStella(st, H)); t += H; } return ev; }
function fino(st, cond, max = 60) { let t = 0; while (!cond(st) && t < max && !st.finita) { S.aggiornaStella(st, H); t += H; } return cond(st); }
const nuovo = (livello, seme = 1, versus) => S.creaStatoStella({ livello, rng: creaRng(seme), versus });

test('i giri casuali stanno dentro i limiti del livello', () => {
  for (const livello of ['facile', 'sfida']) {
    const cfg = S.MODALITA_STELLA[livello];
    const c = S.creaCopione(cfg, creaRng(5), 300);
    for (const g of c) {
      assert.ok(g.avviso >= cfg.avviso[0] && g.avviso <= cfg.avviso[1], livello + ' avviso ' + g.avviso);
      assert.ok(g.guarda >= cfg.guarda[0] && g.guarda <= cfg.guarda[1], livello + ' guarda ' + g.guarda);
    }
    // anche giocando davvero: durata di ogni fase misurata
    const st = nuovo(livello, 9);
    let ultima = 'spalle', t0 = 0;
    for (let i = 0; i < 60 * 120 && !st.finita; i++) {
      S.aggiornaStella(st, H);
      if (st.fase !== ultima) {
        const d = st.t - t0;
        const lim = ultima === 'spalle' ? cfg.avviso : cfg.guarda;
        assert.ok(d >= lim[0] - 0.02 && d <= lim[1] + 0.02, `${livello} ${ultima} ${d}`);
        ultima = st.fase; t0 = st.t;
      }
    }
  }
});

test('Facile da piu preavviso di Sfida', () => {
  assert.ok(S.MODALITA_STELLA.facile.avviso[0] > S.MODALITA_STELLA.sfida.avviso[0]);
  assert.ok(S.MODALITA_STELLA.facile.avviso[1] > S.MODALITA_STELLA.sfida.avviso[1]);
});

test('chi si muove mentre lui guarda (oltre il margine) torna indietro della quantita del livello', () => {
  for (const livello of ['facile', 'sfida']) {
    const cfg = S.MODALITA_STELLA[livello];
    const st = nuovo(livello, 3);
    assert.ok(fino(st, (s) => { S.impostaTieni(s, s.fase === 'spalle'); return s.fase === 'spalle' && s.p > 0.5; }), 'cammina (solo di spalle) fino a meta');
    S.impostaTieni(st, false);
    assert.ok(fino(st, (s) => s.fase === 'guarda'), 'si gira');
    const p0 = st.p, c0 = st.catture;
    S.impostaTieni(st, true);
    const ev = [];
    let t = 0;
    while (!ev.some((e) => e.tipo === 'preso') && t < 5) { ev.push(...S.aggiornaStella(st, H)); t += H; }
    const e = ev.find((x) => x.tipo === 'preso');
    assert.ok(e, livello + ': viene presa');
    assert.ok(Math.abs(e.da - p0) < cfg.velocita * 3 * cfg.margine + 1e-6, 'da vicino a dove stava');
    assert.ok(Math.abs((e.da - e.a) - Math.min(cfg.passo, e.da)) < 1e-9, livello + ' passo indietro ' + (e.da - e.a));
    S.impostaTieni(st, false);
    S.aggiornaStella(st, S.T_SCIVOLATA + 0.05);
    assert.ok(Math.abs(st.p - e.a) < 1e-6, 'a fine scivolata sta indietro');
    assert.equal(st.catture, c0 + 1);
  }
});

test('margine di reazione: muoversi subito dopo il giro non basta per essere vista, dopo il margine si', () => {
  const st = nuovo('facile', 4);
  S.impostaTieni(st, true);
  fino(st, (s) => s.fase === 'guarda'); // la mano era gia giu: nel margine continua senza penalita
  assert.ok(st.faseT <= S.MODALITA_STELLA.facile.margine + 0.02);
  assert.equal(st.catture, 0, 'nel margine nessuna cattura');
  assert.ok(!S.cattivoVede(st));
  fino(st, (s) => s.catture > 0, 3);
  assert.equal(st.catture, 1, 'finito il margine viene vista');
  // con Sfida il margine e minore
  assert.ok(S.MODALITA_STELLA.sfida.margine < S.MODALITA_STELLA.facile.margine);
});

test('vince chi tocca il cattivo: arrivo, tempo e fine', () => {
  const st = nuovo('facile', 6);
  const ev = [];
  let t = 0;
  while (!st.finita && t < 120) {
    S.impostaTieni(st, st.fase === 'spalle'); // furba: cammina solo di spalle
    ev.push(...S.aggiornaStella(st, H)); t += H;
  }
  assert.ok(st.arrivato && st.finita && st.p === 1);
  const arrivo = ev.find((e) => e.tipo === 'arrivo');
  assert.ok(arrivo && Math.abs(arrivo.t - st.tempoArrivo) < 1e-9);
  assert.ok(st.tempoArrivo >= 1 / S.MODALITA_STELLA.facile.velocita - 0.01, 'non prima del cammino minimo');
  assert.equal(st.catture, 0);
});

test('Facile e piu permissivo di Sfida: stessa partita sbadata, Facile perde meno strada', () => {
  const gioca = (livello) => {
    const st = nuovo(livello, 11);
    S.impostaTieni(st, true); // tiene sempre premuto
    avanza(st, 20);
    return st;
  };
  const f = gioca('facile'), s = gioca('sfida');
  assert.ok(f.p > s.p, `facile ${f.p} sfida ${s.p}`);
  assert.ok(S.MODALITA_STELLA.facile.passo < S.MODALITA_STELLA.sfida.passo);
  assert.ok(S.HANDICAP_STELLA.facile.margine > S.HANDICAP_STELLA.sfida.margine);
});

test('determinismo con il seme: stessi giri, stessi eventi, anche con passi di durata diversa', () => {
  const traccia = (dt) => {
    const st = nuovo('sfida', 21);
    const out = [];
    let t = 0;
    while (t < 40) { for (const e of S.aggiornaStella(st, dt)) if (e.tipo === 'stella' || e.tipo === 'conta') out.push({ k: e.tipo + (e.n || ''), t: st.t }); t += dt; }
    return out;
  };
  assert.deepEqual(traccia(1 / 60), traccia(1 / 60));
  const x = traccia(1 / 60), y = traccia(1 / 30);
  assert.equal(x.length, y.length);
  x.forEach((e, i) => { assert.equal(e.k, y[i].k); assert.ok(Math.abs(e.t - y[i].t) < 0.06, 'tempo ' + e.t + ' ' + y[i].t); });
  const a = S.creaCopione('facile', creaRng(1), 20), b = S.creaCopione('facile', creaRng(2), 20);
  assert.notDeepEqual(a, b);
  assert.deepEqual(S.creaCopione('facile', creaRng(1), 20), a);
});

test('il copione non dipende da chi gioca (stesso seme, livelli personali diversi)', () => {
  const giri = (versus) => {
    const st = nuovo('facile', 33, versus);
    S.impostaTieni(st, false);
    const out = [];
    let t = 0;
    while (t < 30 && !st.finita) { for (const e of S.aggiornaStella(st, H)) if (e.tipo === 'stella') out.push(Math.round(st.t * 100)); t += H; }
    return out.join(',');
  };
  assert.equal(giri(S.HANDICAP_STELLA.facile), giri(S.HANDICAP_STELLA.sfida));
});

test('punteggio in rete: chi arriva prima vale di piu, chi arriva batte chi non arriva', () => {
  const a = S.punteggioStella({ arrivato: true, tempo: 14.2 }), b = S.punteggioStella({ arrivato: true, tempo: 15.0 });
  const c = S.punteggioStella({ p: 0.99 });
  assert.ok(a > b && b > c);
  assert.ok(S.haArrivato(a) && !S.haArrivato(c));
  assert.ok(Math.abs(S.tempoDaPunteggio(a) - 14.2) < 0.011);
  assert.equal(S.tempoDaPunteggio(c), null);
  assert.equal(S.punteggioStella({ arrivato: true, tempo: 14.2 }), S.punteggioStella({ arrivato: true, tempo: 14.2 }));
});

test('record: vale il tempo piu basso', () => {
  assert.deepEqual(S.aggiornaRecordTempo(0, 20), { record: 20, nuovo: true });
  assert.deepEqual(S.aggiornaRecordTempo(20, 18), { record: 18, nuovo: true });
  assert.deepEqual(S.aggiornaRecordTempo(18, 25), { record: 18, nuovo: false });
});

// ---------- prove di fumo ----------
const premi = (env, id, x = 200, y = 450) => env.canvas.emetti('pointerdown', { pointerId: id, clientX: x, clientY: y });
const alza = (env, id, x = 200, y = 450) => env.canvas.emetti('pointerup', { pointerId: id, clientX: x, clientY: y });

// Mano furba: tiene premuto solo quando lui e di spalle.
function creaMano(env, id) {
  let giu = false;
  return () => {
    const st = env.api.stato().stella;
    if (!st) return;
    const voglio = st.fase === 'spalle' && !st.finita;
    if (voglio && !giu) { premi(env, id); giu = true; } else if (!voglio && giu) { alza(env, id); giu = false; }
  };
}

test('fumo: partita Solo (Facile e Sfida) fino all arrivo, record salvato, zero eccezioni', () => {
  for (const livello of ['facile', 'sfida']) {
    const env = creaDispositivo({ larghezza: 390, altezza: 844, seme: 5 });
    tocca(env, 'stella'); assert.equal(env.api.stato().schermata, 'scelta');
    tocca(env, 'pa'); assert.equal(env.api.stato().schermata, 'livello');
    tocca(env, livello === 'facile' ? 'corsaFacile' : 'corsaSfida');
    assert.equal(env.api.stato().schermata, 'partita');
    const mano = creaMano(env, 1);
    for (let i = 0; i < 60 * 80 && env.api.stato().schermata === 'partita'; i++) { mano(); env.frame(); }
    const s = env.api.stato();
    assert.equal(s.schermata, 'fine');
    assert.ok(s.fine.tempo > 0 && s.fine.nuovo);
    assert.equal(s.recordStella[livello], s.fine.tempo);
    assert.equal(env.mem.get('acchiappa-tutto:record-stella-' + livello), String(s.fine.tempo));
    tocca(env, 'rigioca');
    assert.equal(env.api.stato().schermata, 'partita');
    for (const f of env.ascoltiWin.blur || []) f({});
    for (let i = 0; i < 10; i++) env.frame();
    assert.ok(env.api.stato().pausa, 'blur = pausa');
    tocca(env, 'continua');
    tocca(env, 'casa');
    assert.equal(env.api.stato().schermata, 'home');
  }
});

test('fumo: Solo, chi non muove il dito non arriva; multitouch: due dita, serve alzarle tutte', () => {
  const env = creaDispositivo({ larghezza: 844, altezza: 390, seme: 8 }); // orizzontale
  tocca(env, 'stella'); tocca(env, 'pb'); tocca(env, 'corsaFacile');
  for (let i = 0; i < 120; i++) env.frame();
  assert.equal(env.api.stato().stella.p, 0);
  premi(env, 1, 300, 200); premi(env, 2, 400, 200);
  assert.ok(env.api.stato().stella.tieni);
  alza(env, 1, 300, 200);
  assert.ok(env.api.stato().stella.tieni, 'una dita ancora giu');
  alza(env, 2, 400, 200);
  assert.ok(!env.api.stato().stella.tieni);
});

function giocaDue(c, livA, livB, bot = true) {
  c.collega();
  c.avviaGioco('stella', { livA, livB });
  const mA = creaMano(c.A, 1), mB = creaMano(c.B, 1);
  let i = 0;
  while (!(c.dA().fase === 'fine' && c.dB().fase === 'fine') && i++ < 60 * 130) {
    if (bot) { mA(); mB(); }
    c.passo();
  }
  return i;
}

// Mano con ritardo: comincia a camminare solo dopo `ritardo` passi (bot svantaggiato).
function creaManoRitardata(env, id, ritardo, contatore) {
  const base = creaMano(env, id);
  return () => { if (contatore.n >= ritardo) base(); };
}

function giocaDueDecisiva(livA, livB, ritardoA, ritardoB) {
  const c = creaCoppia();
  c.collega();
  c.avviaGioco('stella', { livA, livB });
  const k = { n: 0 };
  const mA = creaManoRitardata(c.A, 1, ritardoA, k), mB = creaManoRitardata(c.B, 1, ritardoB, k);
  let fineA = null;
  while (!(c.dA().fase === 'fine' && c.dB().fase === 'fine') && k.n < 60 * 130) {
    mA(); mB(); c.passo(); k.n++;
    if (fineA === null && c.dA().fase === 'fine') fineA = k.n;
  }
  return { c, passi: k.n, fineA };
}

test('In due decisiva: l\'host parte subito, l\'ospite dopo 14 s: vince l\'host, partita chiusa subito dopo il suo arrivo', () => {
  const { c, passi } = giocaDueDecisiva('facile', 'facile', 0, 60 * 14);
  assert.equal(c.dA().risultato, 'vinto');
  assert.equal(c.dB().risultato, 'perso');
  const [a0, a1] = c.dA().punti;
  assert.ok(S.haArrivato(a0), 'l\'host e arrivato');
  assert.ok(a0 > a1);
  assert.equal(c.dB().punti[0], a1);
  // chiusa poco dopo l'arrivo del vincitore: non a 90 s, non dopo i 3 s di attesa
  assert.ok(passi * DT / 1000 < 90 / 2, 'chiusa a ' + (passi * DT / 1000) + ' s');
  assert.ok(c.dA().finaleT < 1.5, 'finaleT ' + c.dA().finaleT);
});

test('In due decisiva: l\'ospite parte subito, l\'host dopo 14 s: vince l\'ospite, con il suo tempo vero', () => {
  const { c, passi } = giocaDueDecisiva('facile', 'facile', 60 * 14, 0);
  assert.equal(c.dA().risultato, 'perso');
  assert.equal(c.dB().risultato, 'vinto');
  const [a0, a1] = c.dA().punti;
  assert.ok(S.haArrivato(a1), 'l\'ospite e arrivato');
  assert.ok(a1 > a0);
  assert.equal(c.dB().punti[0], a1);
  const tempo = S.tempoDaPunteggio(a1);
  // l'arrivo comunicato e il tempo di gioco reale: non puo superare il tempo trascorso e deve stare vicino alla chiusura
  assert.ok(tempo > 0 && tempo <= passi * DT / 1000, 'tempo ' + tempo + ' passi ' + passi * DT / 1000);
  assert.ok(passi * DT / 1000 - tempo < 14, 'chiusura vicina all\'arrivo');
  assert.ok(passi * DT / 1000 < 90 / 2);
  assert.ok(c.dA().finaleT < 1.5, 'finaleT ' + c.dA().finaleT);
});

test('fumo: In due, stesso seme, sincronizzazione e arbitro host, zero eccezioni', () => {
  const c = creaCoppia();
  const passi = giocaDue(c, 'facile', 'sfida');
  assert.equal(c.dA().fase, 'fine'); assert.equal(c.dB().fase, 'fine');
  assert.equal(c.A.api.due.seed, c.B.api.due.seed);
  const [a0, a1] = c.dA().punti, [b0, b1] = c.dB().punti;
  assert.equal(a0, b1); assert.equal(a1, b0);
  assert.ok(S.haArrivato(Math.max(a0, a1)), 'almeno uno arriva');
  const atteso = (x, y) => (x > y ? 'vinto' : x < y ? 'perso' : 'pareggio');
  assert.equal(c.dA().risultato, atteso(a0, a1));
  assert.equal(c.dB().risultato, atteso(b0, b1));
  assert.ok(passi * DT / 1000 < 90);
});

test('fumo: In due, nessuno cammina: arriva al limite dei 90 s e si chiude con pareggio a 0', () => {
  const c = creaCoppia();
  const passi = giocaDue(c, 'facile', 'facile', false);
  assert.equal(c.dA().fase, 'fine'); assert.equal(c.dB().fase, 'fine');
  assert.equal(c.dA().risultato, 'pareggio'); assert.equal(c.dB().risultato, 'pareggio');
  assert.ok(passi * DT / 1000 > 85);
});

test('fumo: In due, l\'ospite si disconnette a meta partita: nessuna eccezione', () => {
  const c = creaCoppia();
  c.collega();
  c.avviaGioco('stella', { livA: 'sfida', livB: 'facile' });
  const mA = creaMano(c.A, 1);
  for (let i = 0; i < 60 * 12; i++) { mA(); c.passo(); }
  tocca(c.B, 'casa');
  for (let i = 0; i < 60 * 2; i++) { mA(); c.passo(); } // l'errore resta a video qualche secondo
  assert.equal(c.dA().fase, 'errore');
  assert.equal(c.dA().errore, 'persa');
  for (let i = 0; i < 60 * 3; i++) { mA(); c.passo(); } // poi si torna alla home da soli
  assert.equal(c.A.api.stato().schermata, 'home');
});
