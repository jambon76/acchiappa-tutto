import test from 'node:test';
import assert from 'node:assert/strict';
import { creaCoppia, creaDispositivo, tocca } from './ambiente.mjs';

test('lobby: A crea, B entra col codice di 4 cifre', () => {
  const c = creaCoppia();
  const codice = c.collega();
  assert.match(codice, /^\d{4}$/);
  assert.equal(c.dA().fase, 'lobby');
  assert.equal(c.dB().fase, 'lobby');
  assert.equal(c.dA().ruolo, 'host');
  assert.equal(c.dB().ruolo, 'ospite');
});

import * as L from '../logica.js';
import * as D from '../logica-due.js';
import { creaReteMemoria, ERRORI } from '../rete.js';
import { layoutDue } from '../schermate-due.js';
import { TEMPO_ERRORE } from '../due.js';
import { DT } from './ambiente.mjs';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const centroDi = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// Mano che insegue l'oggetto buono piu' basso (Acchiappa): pointerdown una volta, poi pointermove.
function creaBot(env) {
  let giu = false;
  return () => {
    const d = env.api.due, sd = d.stato;
    if (sd.fase !== 'partita' || !d.partita) return;
    if (!giu) { env.canvas.emetti('pointerdown', { pointerId: 2, clientX: env.W / 2, clientY: 600 }); giu = true; }
    let best = null;
    for (const o of d.partita.oggetti) if (o.buono && (!best || o.y > best.y)) best = o;
    if (best) env.canvas.emetti('pointermove', { pointerId: 2, clientX: best.x * env.H / L.ALTEZZA, clientY: 600 });
  };
}

function giocaAcchiappa(c, opz = {}) {
  c.collega();
  c.avviaGioco('acchiappa', opz);
  const bA = creaBot(c.A), bB = creaBot(c.B);
  let passi = 0;
  while (!(c.dA().fase === 'fine' && c.dB().fase === 'fine') && passi++ < 60 * 110) { bA(); bB(); c.passo(); }
  return passi;
}

test('lobby: scelte propagate, l\'ospite non sceglie il gioco', () => {
  const c = creaCoppia();
  c.collega();
  assert.equal(c.dA().mia.pers, 'a');
  assert.equal(c.dB().mia.pers, 'b');
  assert.throws(() => tocca(c.B, 'd_acchiappa'), /bottone mancante/);
  assert.throws(() => tocca(c.B, 'd_corsa'), /bottone mancante/);
  tocca(c.A, 'd_corsa'); c.passi(3);
  assert.equal(c.dB().gioco, 'corsa');
  tocca(c.B, 'd_sfida'); tocca(c.B, 'd_pa'); c.passi(3);
  assert.equal(c.dA().altra.liv, 'sfida');
  assert.equal(c.dA().altra.pers, 'a');
  tocca(c.A, 'd_pb'); c.passi(3);
  assert.equal(c.dB().altra.pers, 'b'); // lo stesso personaggio e' ammesso
  assert.equal(c.dB().mia.pers, 'a');
});

test('codice stanza sempre di 4 cifre, anche con zeri davanti', () => {
  assert.equal(D.codiceStanza(() => 0), '0000');
  assert.equal(D.codiceStanza(() => 0.00419), '0041');
  assert.equal(D.codiceStanza(() => 0.99999999), '9999');
  assert.equal(D.codiceStanza(() => 1), '9999');
  for (let i = 0; i < 500; i++) assert.match(D.codiceStanza(Math.random), /^\d{4}$/);
  assert.equal(D.codiceValido('0042'), true);
  assert.equal(D.codiceValido('42'), false);
  assert.equal(D.codiceValido('12345'), false);
  assert.equal(D.codiceValido('12a4'), false);
  assert.equal(D.idStanza('0042'), 'acchiappa-tutto-0042');
});

test('Acchiappa in due: 90 s, nessuna eccezione, punteggi uguali sui due dispositivi', () => {
  const c = creaCoppia();
  const passi = giocaAcchiappa(c);
  assert.equal(c.dA().fase, 'fine');
  assert.equal(c.dB().fase, 'fine');
  const sec = passi * DT / 1000;
  assert.ok(sec > 90 && sec < 100, 'durata ' + sec);
  const [a0, a1] = c.dA().punti, [b0, b1] = c.dB().punti;
  assert.equal(a0, b1); assert.equal(a1, b0);
  assert.ok(a0 + a1 > 10, 'punti totali ' + (a0 + a1));
  const host = c.A.api.due.partita;
  assert.equal(host.pg.punti, a0); assert.equal(host.avv.punti, a1);
  const atteso = (x, y) => (x > y ? 'vinto' : x < y ? 'perso' : 'pareggio');
  assert.equal(c.dA().risultato, atteso(a0, a1));
  assert.equal(c.dB().risultato, atteso(b0, b1));
  const opposto = { vinto: 'perso', perso: 'vinto', pareggio: 'pareggio' };
  assert.equal(c.dB().risultato, opposto[c.dA().risultato]);
});

test('un oggetto toccato da entrambi conta una volta sola (e alterna con l\'id)', () => {
  const rng = L.creaRng(3);
  const vincitori = [];
  for (let k = 0; k < 4; k++) {
    const st = L.creaStato({ modalita: 'due', w: 560, avv: true });
    L.adattaDimensioni(st, 20, 90);
    st.pg.x = st.avv.x = st.pg.mira = st.avv.mira = 280;
    st.cattivo.timerLancio = 999;
    const o = L.creaOggetto(st, rng, { tipo: L.TIPI_BUONI[0], x: 280, y: st.pg.y + st.pg.h * 0.2 });
    L.aggiorna(st, 0.016, rng);
    assert.equal(st.pg.punti + st.avv.punti, 1, 'presa doppia con id ' + o.id);
    assert.equal(st.oggetti.filter((x) => x.id === o.id).length, 0);
    vincitori.push(st.pg.punti ? 0 : 1);
  }
  // l'id parte da 1 in ogni stato nuovo: il risultato dipende solo dalla parita' dell'id
  assert.deepEqual([...new Set(vincitori)].length, 1);
});

test('Facile allarga la presa del 40%, Sfida no; stordimento 0.4 s contro 1 s', () => {
  const c = creaCoppia();
  c.collega();
  c.avviaGioco('acchiappa', { livA: 'facile', livB: 'sfida' });
  c.fino(() => c.dA().fase === 'partita', 600);
  const st = c.A.api.due.partita;
  assert.equal(st.pg.area, D.AREA_FACILE);
  assert.equal(st.avv.area, 1);
  assert.equal(D.AREA_FACILE, 1.4);
  const rF = L.rettangoloGiocatore(st, st.pg), rS = L.rettangoloGiocatore(st, { ...st.pg, area: 1 });
  assert.ok(Math.abs(rF.w / rS.w - 1.4) < 1e-9);
  assert.equal(L.STORDIMENTO.facile, 0.4);
  assert.equal(L.STORDIMENTO.sfida, 1);
  assert.ok(L.STORDIMENTO.facile < L.STORDIMENTO.sfida);
});

test('Acchiappa: al termine, rivincita parte con tutto azzerato', () => {
  const c = creaCoppia();
  giocaAcchiappa(c);
  tocca(c.A, 'd_rivincita');
  c.passi(5);
  assert.equal(c.dA().fase, 'fine'); // aspetta l'altro
  assert.equal(c.dA().rivMia, true);
  tocca(c.B, 'd_rivincita');
  c.passi(5);
  assert.equal(c.dA().fase, 'conto');
  assert.equal(c.dB().fase, 'conto');
  assert.deepEqual(c.dA().punti, [0, 0]);
  assert.equal(c.dB().restante, 90);
  assert.equal(c.dA().gioco, 'acchiappa');
  c.fino(() => c.dA().fase === 'partita' && c.dB().fase === 'partita', 600);
  assert.equal(c.dA().fase, 'partita');
});

function giocaCorsa(c, opz = {}, durataMax = 60 * 110) {
  c.collega();
  c.avviaGioco('corsa', opz);
  const traccia = { A: new Map(), B: new Map() };
  let i = 0, nonFinita = true;
  const raccogli = (env, k) => {
    const st = env.api.stato().corsa;
    if (!st) return;
    if (st.finita) nonFinita = false;
    for (const p of st.pericoli) traccia[k].set(p.id, p.tipo + ':' + Math.round(p.s));
  };
  while (!(c.dA().fase === 'fine' && c.dB().fase === 'fine') && i++ < durataMax) {
    if (i % 37 === 0) { c.A.canvas.emetti('pointerdown', { pointerId: 3, clientX: 200, clientY: 500 }); c.A.canvas.emetti('pointerup', { pointerId: 3, clientX: 200, clientY: 500 }); }
    if (i % 53 === 0) { c.B.canvas.emetti('pointerdown', { pointerId: 3, clientX: 200, clientY: 500 }); c.B.canvas.emetti('pointerup', { pointerId: 3, clientX: 200, clientY: 500 }); }
    c.passo();
    if (i % 10 === 0) { raccogli(c.A, 'A'); raccogli(c.B, 'B'); }
  }
  return { passi: i, traccia, nonFinita };
}

test('Scappa in due: stessa pista, nessuna eliminazione, fine a 90 s, vincitore coerente', () => {
  const c = creaCoppia();
  const { passi, traccia, nonFinita } = giocaCorsa(c, { livA: 'facile', livB: 'sfida' });
  assert.equal(c.dA().fase, 'fine');
  assert.equal(c.dB().fase, 'fine');
  const sec = passi * DT / 1000;
  assert.ok(sec > 90 && sec < 100, 'durata ' + sec);
  assert.equal(c.A.api.due.seed, c.B.api.due.seed);
  assert.ok(nonFinita, 'nessuno deve essere eliminato');
  assert.ok(c.dA().finaleT < 1.5, 'l\'host chiude subito, non dopo l\'attesa massima: ' + c.dA().finaleT);
  let comuni = 0;
  for (const [id, v] of traccia.A) if (traccia.B.has(id)) { comuni++; assert.equal(traccia.B.get(id), v, 'pericolo ' + id); }
  assert.ok(comuni > 5, 'pericoli in comune: ' + comuni);
  const [a0, a1] = c.dA().punti, [b0, b1] = c.dB().punti;
  assert.equal(a0, b1); assert.equal(a1, b0);
  assert.ok(a0 > 0 && a1 > 0);
  const atteso = (x, y) => (x > y ? 'vinto' : x < y ? 'perso' : 'pareggio');
  assert.equal(c.dA().risultato, atteso(a0, a1));
  assert.equal(c.dB().risultato, atteso(b0, b1));
});

test('Scappa in due: il livello regola solo penalita e invulnerabilita', () => {
  assert.ok(D.HANDICAP_CORSA.facile.penalita < D.HANDICAP_CORSA.sfida.penalita);
  assert.ok(D.HANDICAP_CORSA.facile.invuln > D.HANDICAP_CORSA.sfida.invuln);
  assert.ok(D.HANDICAP_CORSA.facile.colpoGap < D.HANDICAP_CORSA.sfida.colpoGap);
  assert.equal(D.punteggioCorsa({ metri: 100.9, stelle: 3.2, pen: 4.7 }), 100 + 30 - 4);
  assert.equal(D.punteggioCorsa({ metri: 1, stelle: 0, pen: 50 }), 0);
});

test('pareggio: Acchiappa con il campo sempre vuoto finisce 0 a 0 su entrambi', () => {
  const c = creaCoppia();
  c.collega();
  c.avviaGioco('acchiappa');
  let i = 0;
  while (!(c.dA().fase === 'fine' && c.dB().fase === 'fine') && i++ < 60 * 110) {
    const st = c.A.api.due.partita;
    if (st) st.oggetti.length = 0; // nessun oggetto: nessuno segna
    c.passo();
  }
  assert.deepEqual(c.dA().punti, [0, 0]);
  assert.deepEqual(c.dB().punti, [0, 0]);
  assert.equal(c.dA().risultato, 'pareggio');
  assert.equal(c.dB().risultato, 'pareggio');
  assert.equal(D.vincitore(5, 5), -1);
  assert.equal(D.vincitore(6, 5), 0);
  assert.equal(D.vincitore(5, 6), 1);
});

test('pareggio forzato dal messaggio di esito', () => {
  const c = creaCoppia();
  c.collega();
  c.avviaGioco('corsa');
  c.fino(() => c.dB().fase === 'partita', 600);
  // l'host dichiara un 40-40
  c.A.api.due.stato.finale = true;
  c.dA().finaleT = 0;
  const hostCanale = [...c.rete.stanze.values()][0].canale;
  hostCanale.invia({ t: 'esito', punti: [40, 40] });
  c.passi(3);
  assert.equal(c.dB().fase, 'fine');
  assert.equal(c.dB().risultato, 'pareggio');
  assert.deepEqual(c.dB().punti, [40, 40]);
  // l'host, che non ha mandato lui l'esito, resta in partita fino al proprio verdetto: nessuna eccezione
  assert.ok(['partita', 'fine'].includes(c.dA().fase));
});

test('canale chiuso: icona di errore, poi si torna alla home senza eccezioni', () => {
  const c = creaCoppia();
  c.collega();
  c.avviaGioco('acchiappa');
  c.fino(() => c.dA().fase === 'partita', 600);
  const stanza = [...c.rete.stanze.values()][0];
  stanza.canale.chiudi(); // cade il collegamento
  c.passi(3);
  assert.equal(c.dA().fase, 'errore');
  assert.equal(c.dA().errore, 'persa');
  assert.equal(c.dB().fase, 'errore');
  assert.equal(c.A.api.stato().schermata, 'due');
  c.passi(Math.ceil((TEMPO_ERRORE + 0.5) * 60));
  assert.equal(c.A.api.stato().schermata, 'home');
  assert.equal(c.B.api.stato().schermata, 'home');
});

test('canale chiuso durante la lobby', () => {
  const c = creaCoppia();
  c.collega();
  [...c.rete.stanze.values()][0].canale.chiudi();
  c.passi(3);
  assert.equal(c.dA().errore, 'persa');
  assert.equal(c.dB().errore, 'persa');
});

test('chi esce dal tastierino non riceve errori e la stanza dell\'host resta in attesa', () => {
  const c = creaCoppia();
  tocca(c.A, 'due'); tocca(c.A, 'd_crea');
  tocca(c.B, 'due'); tocca(c.B, 'd_entra');
  tocca(c.B, 'casa');
  c.passi(5);
  assert.equal(c.B.api.stato().schermata, 'home');
  assert.equal(c.dA().fase, 'attesa');
});

test('codice inesistente: errore "non trovata" e ritorno alla home', () => {
  const c = creaCoppia();
  tocca(c.B, 'due'); tocca(c.B, 'd_entra');
  for (const ch of '4321') tocca(c.B, 'd_c' + ch);
  tocca(c.B, 'd_ok');
  c.passi(3);
  assert.equal(c.dB().fase, 'errore');
  assert.equal(c.dB().errore, ERRORI.NON_TROVATA);
  c.passi(Math.ceil((TEMPO_ERRORE + 0.5) * 60));
  assert.equal(c.B.api.stato().schermata, 'home');
});

test('tastierino: cancella, massimo 4 cifre, OK solo con 4 cifre', () => {
  const c = creaCoppia();
  tocca(c.B, 'due'); tocca(c.B, 'd_entra');
  tocca(c.B, 'd_c1'); tocca(c.B, 'd_c2'); tocca(c.B, 'd_ok');
  assert.equal(c.dB().fase, 'tastierino'); // ancora 2 cifre
  tocca(c.B, 'd_canc');
  assert.equal(c.dB().cifre, '1');
  for (const ch of '23456') tocca(c.B, 'd_c' + ch);
  assert.equal(c.dB().cifre, '1234');
});

test('timeout di 15 s se nessuno risponde', () => {
  const rete = creaReteMemoria();
  rete.entraStanza = (codice, cb) => { cb.suAperta?.(); return { chiudi() {} }; }; // il broker non risponde mai
  const B = creaDispositivo({ rete, seme: 19 });
  tocca(B, 'due'); tocca(B, 'd_entra');
  for (const ch of '1111') tocca(B, 'd_c' + ch);
  tocca(B, 'd_ok');
  assert.equal(B.api.due.stato.fase, 'collegando');
  for (let i = 0; i < 14 * 60; i++) B.frame();
  assert.equal(B.api.due.stato.fase, 'collegando');
  for (let i = 0; i < 2 * 60; i++) B.frame();
  assert.equal(B.api.due.stato.fase, 'errore');
  assert.equal(B.api.due.stato.errore, 'timeout');
});

test('timeout anche per chi crea la stanza se il broker non conferma', () => {
  const rete = creaReteMemoria();
  rete.apriStanza = (codice, cb) => ({ chiudi() {} }); // il broker non conferma mai
  const A = creaDispositivo({ rete });
  tocca(A, 'due'); tocca(A, 'd_crea');
  for (let i = 0; i < 16 * 60; i++) A.frame();
  assert.equal(A.api.due.stato.errore, 'timeout');
});

test('versione del protocollo diversa: avviso "aggiorna il gioco"', () => {
  const c = creaCoppia();
  c.collega();
  const canaleHost = [...c.rete.stanze.values()][0].canale;
  c.rete.iniettaGrezzo(canaleHost, JSON.stringify({ t: 'ciao', v: D.VERSIONE_PROTOCOLLO + 1 }));
  assert.equal(c.dA().fase, 'errore');
  assert.equal(c.dA().errore, 'versione');
  c.passi(2);
  assert.equal(c.dB().fase, 'errore'); // il canale si chiude: anche l'altro lato lo sa
});

test('il testo dell\'errore di versione chiede di aggiornare il gioco', async () => {
  const { creaSchermateDue } = await import('../schermate-due.js');
  const s = creaSchermateDue({ ctx: new Proxy({}, { get: () => () => ({ width: 1 }), set: () => true }), icone: {}, disegnaSprite() {}, proporzione: () => 1, misure: () => ({}) });
  assert.match(s.testoErrore('versione'), /aggiorna/i);
});

test('messaggi malformati: ignorati, il gioco continua', () => {
  const c = creaCoppia();
  c.collega();
  c.avviaGioco('acchiappa');
  c.fino(() => c.dA().fase === 'partita', 600);
  const canaleHost = [...c.rete.stanze.values()][0].canale;
  const sporchi = ['non json {', '[]', 'null', '42', '"ciao"', '{"t":5}', '{"t":"stato"}', '{"t":"stato","n":"x","r":[],"og":3}',
    '{"t":"dito","x":"a"}', '{"t":"dito","x":1e999}', '{"t":"scelta","pers":"zz","liv":"boh"}', '{"t":"sconosciuto"}',
    '{"t":"esito","punti":"no"}', '{"t":"corsa","metri":null}', '{"t":"via","g":"x"}', '{"__proto__":{"t":"addio"}}'];
  for (const m of sporchi) { c.rete.iniettaGrezzo(canaleHost, m); [...c.rete.stanze.values()][0].canale; }
  c.passi(60);
  assert.equal(c.dA().fase, 'partita');
  assert.equal(c.dB().fase, 'partita');
  assert.equal(D.validaMessaggio({ t: 'dito', x: 'a' }), null);
  assert.equal(D.validaMessaggio('x'), null);
  assert.equal(D.validaMessaggio(null), null);
});

test('offline: errore subito, senza aprire nulla', () => {
  const rete = creaReteMemoria();
  const A = creaDispositivo({ rete, online: () => false });
  tocca(A, 'due'); tocca(A, 'd_crea');
  assert.equal(A.api.due.stato.fase, 'errore');
  assert.equal(A.api.due.stato.errore, ERRORI.OFFLINE);
  assert.equal(rete.stanze.size, 0);
});

test('codice gia\' occupato: l\'host ne rigenera un altro', () => {
  const rete = creaReteMemoria();
  const primo = D.codiceStanza(L.creaRng(7)); // il primo codice che A estrarra'
  rete.apriStanza(primo, {});
  const A = creaDispositivo({ rete, seme: 7 });
  tocca(A, 'due'); tocca(A, 'd_crea');
  assert.equal(A.api.due.stato.fase, 'attesa');
  assert.match(A.api.due.stato.codice, /^\d{4}$/);
  assert.notEqual(A.api.due.stato.codice, primo);
  assert.equal(rete.stanze.size, 2);
});

test('pausa: si ferma su entrambi i lati; oltre 20 s finisce con un avviso', () => {
  const c = creaCoppia();
  c.collega();
  c.avviaGioco('acchiappa');
  c.fino(() => c.dA().fase === 'partita', 600);
  c.passi(60);
  c.B.doc.hidden = true;
  for (const f of c.B.ascoltiDoc.visibilitychange) f({});
  c.passi(3);
  assert.equal(c.dB().pausaLocale, true);
  assert.equal(c.dA().pausaRemota, true);
  const r0 = c.dA().restante;
  c.passi(5 * 60);
  assert.equal(c.dA().restante, r0, 'il tempo non deve scorrere in pausa');
  c.passi(16 * 60);
  assert.equal(c.dA().fase, 'errore');
  assert.equal(c.dA().errore, 'pausa');
  assert.equal(c.dB().fase, 'errore');
});

test('pausa breve: si riprende e il tempo riparte', () => {
  const c = creaCoppia();
  c.collega();
  c.avviaGioco('acchiappa');
  c.fino(() => c.dA().fase === 'partita', 600);
  tocca(c.B, 'pausa'); c.passi(3);
  assert.equal(c.dA().pausaRemota, true);
  tocca(c.B, 'continua'); c.passi(3);
  assert.equal(c.dA().pausaRemota, false);
  const r0 = c.dA().restante;
  c.passi(120);
  assert.ok(c.dA().restante < r0 - 1.5);
});

// ---------- layout ----------
const MISURE = [[375, 667], [390, 844], [1024, 768]];
const INS = { l: 0, r: 0, t: 20, b: 20 };
const dentro = (r, W, H) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= W + 0.5 && r.y + r.h <= H + 0.5;

test('layout lobby, tastierino, fine e menu: tutto dentro lo schermo, bottoni >= 64 px, senza sovrapposizioni', () => {
  for (const [W, H] of MISURE) {
    for (const ruolo of ['host', 'ospite']) {
      for (const fase of ['menu', 'attesa', 'tastierino', 'collegando', 'lobby', 'conto', 'partita', 'fine', 'errore']) {
        const l = layoutDue(fase, { W, H, ins: INS, S: 64, ruolo, pausa: false });
        const ids = Object.keys(l.b);
        for (const id of ids) {
          const r = l.b[id];
          assert.ok(dentro(r, W, H), `${fase}/${ruolo}/${id} fuori da ${W}x${H}: ${JSON.stringify(r)}`);
          assert.ok(r.w >= 64 && r.h >= 64, `${fase}/${id} piccolo ${r.w}x${r.h} a ${W}x${H}`);
        }
        for (const id of Object.keys(l.z)) assert.ok(dentro(l.z[id], W, H), `${fase}/zona ${id} fuori a ${W}x${H}`);
        for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
          const a = l.b[ids[i]], b = l.b[ids[j]];
          const sov = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          assert.ok(!sov, `${fase}/${ruolo}: ${ids[i]} e ${ids[j]} si sovrappongono a ${W}x${H}`);
        }
      }
    }
  }
  const lp = layoutDue('partita', { W: 390, H: 844, ins: INS, S: 64, pausa: true });
  assert.ok(lp.b.continua && lp.b.casaPausa);
});

test('layout reale nel gioco: lobby/tastierino/fine entro lo schermo alle tre misure', () => {
  for (const [W, H] of MISURE) {
    const c = creaCoppia({ lA: W, hA: H, lB: W, hB: H });
    tocca(c.B, 'due'); tocca(c.B, 'd_entra');
    for (const [id, r] of Object.entries(c.B.api.bottoni())) assert.ok(dentro(r, W, H), `tastierino ${id} a ${W}x${H}`);
    assert.ok(['d_c0', 'd_c9', 'd_canc', 'd_ok'].every((k) => c.B.api.bottoni()[k]));
    tocca(c.B, 'casa');
    const codice = c.collega();
    assert.match(codice, /^\d{4}$/);
    for (const env of [c.A, c.B]) for (const [id, r] of Object.entries(env.api.bottoni())) {
      assert.ok(dentro(r, W, H), `lobby ${id} a ${W}x${H}`);
      assert.ok(r.w >= 64 && r.h >= 64, `lobby ${id} piccolo a ${W}x${H}`);
    }
    c.avviaGioco('corsa');
    c.fino(() => c.dA().fase === 'partita', 600);
    [...c.rete.stanze.values()][0].canale.invia({ t: 'esito', punti: [10, 20] });
    c.passi(3);
    assert.equal(c.dB().fase, 'fine');
    for (const env of [c.A, c.B]) for (const [id, r] of Object.entries(env.api.bottoni())) {
      assert.ok(dentro(r, W, H), `fine ${id} a ${W}x${H}`);
      assert.ok(r.w >= 64 && r.h >= 64);
    }
  }
});

test('Home: il quarto bottone "In due" c\'e\' e gli altri tre restano', () => {
  for (const [W, H] of MISURE) {
    const A = creaDispositivo({ larghezza: W, altezza: H });
    const b = A.api.bottoni();
    for (const k of ['facile', 'sfida', 'scappa', 'due']) assert.ok(b[k] && dentro(b[k], W, H), k + ' a ' + W + 'x' + H);
  }
});

// ---------- PeerJS (vendor) ----------
test('vendor/peerjs.min.js esposto come Peer in un contesto vm (senza rete)', () => {
  const codice = readFileSync(new URL('../vendor/peerjs.min.js', import.meta.url), 'utf8');
  const finta = () => ({ addEventListener() {}, removeEventListener() {}, close() {}, send() {}, getContext: () => ({}) });
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, TextEncoder, TextDecoder, Promise,
    navigator: { userAgent: 'prova', platform: 'x' }, location: { protocol: 'https:', hostname: 'localhost', href: 'https://localhost/' },
    document: { createElement: finta, addEventListener() {}, body: {}, head: {} },
    WebSocket: function WebSocket() { throw new Error('rete vietata'); },
    RTCPeerConnection: undefined, fetch: () => Promise.reject(new Error('rete vietata')),
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(codice, sandbox, { timeout: 5000 });
  assert.equal(typeof sandbox.Peer, 'function');
});
