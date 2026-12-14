// Regole PURE di "1, 2, 3 stella": nessun DOM, nessun Math.random diretto.
// Tutto e' deterministico dato un RNG (vedi creaRng in logica.js).
//
// Il cattivo sta in fondo, di spalle, e conta "1... 2... 3...": poi si GIRA ("stella!") e guarda per un
// po', poi torna di spalle. Chi tiene il dito giu' cammina verso di lui; se si muove mentre lui guarda
// (passato il margine di reazione) viene riportata indietro. Vince chi lo tocca per primo.
//
// La pista e' normalizzata: p va da 0 (partenza) a 1 (contatto) e le velocita' sono in "pista al secondo",
// quindi la gara dura uguale su iPad, iPhone, in verticale o in orizzontale.
//
// Il copione del cattivo (quando conta, quando si gira, per quanto guarda) dipende SOLO dal seme e dal
// tempo di gioco, mai da chi gioca: due dispositivi con lo stesso seme vedono gli stessi giri.
import { creaRng, limita } from './logica.js';

export const PASSO_MAX = 1 / 120; // passo massimo di integrazione
export const T_SCIVOLATA = 0.8; // durata dell'animazione "riportata indietro" (s)
export const CONTI = 3; // "1, 2, 3": poi "stella"

// intervalli [min, max] in secondi; velocita in pista/secondo; margine = tempo dopo il giro in cui si puo'
// ancora essere in movimento; passo = quanta pista si perde se ti vede muovere (frazione della pista).
export const MODALITA_STELLA = {
  facile: {
    id: 'facile',
    avviso: [3.0, 5.0], // di spalle (conta 1-2-3): tanto tempo, si capisce bene quando arriva "stella"
    guarda: [1.0, 1.8],
    velocita: 0.075, // ~13 s di cammino continuo
    margine: 0.45, // resta il tempo di fermarsi dopo che si e' girato
    passo: 0.12, // piccolo passo indietro
  },
  sfida: {
    id: 'sfida',
    avviso: [1.4, 3.0],
    guarda: [1.0, 2.2],
    velocita: 0.085,
    margine: 0.12,
    passo: 0.6, // quasi tutto il cammino
  },
  // "Stella in due": il copione e' uguale per entrambi (stesso seme). Il livello scelto da ciascuno
  // cambia solo margine e passo (vedi HANDICAP_STELLA).
  due: {
    id: 'due',
    avviso: [2.0, 4.0],
    guarda: [1.0, 2.0],
    velocita: 0.08,
    margine: 0.3,
    passo: 0.3,
  },
};
export const HANDICAP_STELLA = {
  facile: { margine: MODALITA_STELLA.facile.margine, passo: MODALITA_STELLA.facile.passo },
  sfida: { margine: MODALITA_STELLA.sfida.margine, passo: MODALITA_STELLA.sfida.passo },
};

const tra = (rng, [a, b]) => a + (b - a) * rng();

// Elenco dei giri del copione (per le prove): [{ avviso, guarda }]. Stesso seme, stesso elenco.
export function creaCopione(cfg, rng, n) {
  const c = typeof cfg === 'string' ? MODALITA_STELLA[cfg] : cfg;
  const out = [];
  for (let i = 0; i < n; i++) out.push({ avviso: tra(rng, c.avviso), guarda: tra(rng, c.guarda) });
  return out;
}

// opz: { livello: 'facile'|'sfida', rng, versus: { margine, passo } }
// Con versus la durata dei giri e' quella comune ('due') e solo margine/passo sono personali.
export function creaStatoStella(opz = {}) {
  const livello = opz.livello || 'facile';
  const cfg = opz.versus ? MODALITA_STELLA.due : MODALITA_STELLA[livello];
  const rng = opz.rng || creaRng(opz.seme || 1);
  const margine = opz.versus ? opz.versus.margine : cfg.margine;
  const passo = opz.versus ? opz.versus.passo : cfg.passo;
  const st = {
    cfg, livello, rng, versus: !!opz.versus, margine, passo,
    t: 0, p: 0, tieni: false,
    fase: 'spalle', faseT: 0, durata: tra(rng, cfg.avviso), giro: 0, conta: 0,
    preso: 0, da: 0, a: 0, bloccato: false, catture: 0, muove: false,
    arrivato: false, tempoArrivo: null, finita: false,
    eventi: [],
  };
  st.conta = 1;
  st.eventi.push({ tipo: 'conta', n: 1 });
  return st;
}

export function impostaTieni(st, giu) { st.tieni = !!giu; }

function passo(st, h) {
  const ev = st.eventi;
  st.t += h; st.faseT += h;
  // 1) il cattivo: copione
  if (st.fase === 'spalle') {
    const n = Math.min(CONTI, 1 + Math.floor((st.faseT / st.durata) * CONTI));
    if (n > st.conta) { st.conta = n; ev.push({ tipo: 'conta', n }); }
    if (st.faseT >= st.durata) {
      st.fase = 'guarda'; st.faseT = 0; st.durata = tra(st.rng, st.cfg.guarda); st.conta = 0; st.giro++;
      ev.push({ tipo: 'stella' });
    }
  } else if (st.faseT >= st.durata) {
    st.fase = 'spalle'; st.faseT = 0; st.durata = tra(st.rng, st.cfg.avviso); st.conta = 1;
    ev.push({ tipo: 'conta', n: 1 });
  }
  // 2) la protagonista
  st.muove = false;
  if (st.preso > 0) { // scivola indietro: non puo' muoversi
    st.preso = Math.max(0, st.preso - h);
    const k = st.preso / T_SCIVOLATA;
    st.p = st.a + (st.da - st.a) * k * k;
  }
  if (st.bloccato && st.fase === 'spalle' && st.preso <= 0) st.bloccato = false; // si riparte quando lui e' di spalle
  if (st.arrivato) return;
  const cammina = st.tieni && !st.bloccato && st.preso <= 0;
  if (!cammina) return;
  // il controllo viene PRIMA del passo: chi si muove oltre il margine mentre lui guarda e' vista
  if (st.fase === 'guarda' && st.faseT > st.margine) {
    st.da = st.p; st.a = Math.max(0, st.p - st.passo); st.preso = T_SCIVOLATA; st.bloccato = true; st.catture++;
    ev.push({ tipo: 'preso', da: st.da, a: st.a });
    return;
  }
  st.muove = true;
  st.p += st.cfg.velocita * h;
  if (st.p >= 1) {
    st.p = 1; st.arrivato = true; st.tempoArrivo = st.t; st.finita = true; st.muove = false;
    ev.push({ tipo: 'arrivo', t: st.t });
  }
}

// Avanza di dt secondi (a passi fissi). Ritorna gli eventi accaduti (e svuota st.eventi).
export function aggiornaStella(st, dt) {
  let resto = Math.max(0, dt);
  while (resto > 1e-9 && !st.finita) {
    const h = Math.min(resto, PASSO_MAX);
    passo(st, h);
    resto -= h;
  }
  const out = st.eventi; st.eventi = [];
  return out;
}

// Vero se in questo momento il cattivo vede chi si muove (giro fatto e margine scaduto).
export function cattivoVede(st) { return st.fase === 'guarda' && st.faseT > st.margine; }

// ---------- record e punteggio ----------
// Migliore = tempo piu' basso. record null/0 = nessun record.
export function aggiornaRecordTempo(record, tempo) {
  const vecchio = Number.isFinite(record) && record > 0 ? record : null;
  if (vecchio == null || tempo < vecchio) return { record: tempo, nuovo: true };
  return { record: vecchio, nuovo: false };
}

// Punteggio intero per la rete ("In due"): chi arriva sta in una fascia alta (meno tempo = piu' punti),
// chi non arriva in una bassa (piu' strada fatta = piu' punti). Cosi' fine/esito (interi, "piu' alto vince")
// funzionano come per gli altri giochi.
export const BASE_ARRIVO = 10000;
export const TEMPO_BASE = 100; // s: oltre la durata massima della partita
export function punteggioStella({ arrivato = false, tempo = 0, p = 0 } = {}) {
  if (arrivato) return BASE_ARRIVO + Math.max(1, Math.round((TEMPO_BASE - tempo) * 100));
  return Math.floor(limita(p, 0, 1) * 1000);
}
export const haArrivato = (punti) => punti >= BASE_ARRIVO;
export function tempoDaPunteggio(punti) { return haArrivato(punti) ? TEMPO_BASE - (punti - BASE_ARRIVO) / 100 : null; }
export function progressoDaPunteggio(punti) { return haArrivato(punti) ? 1 : limita(punti / 1000, 0, 1); }
