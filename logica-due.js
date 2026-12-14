// "In due": funzioni pure (niente rete, niente disegno), cosi' si provano senza dispositivi.
export { HANDICAP_STELLA, punteggioStella } from './logica-stella.js';

export const VERSIONE_PROTOCOLLO = 2; // 2: aggiunto il gioco 'stella' (messaggio stella)
export const DURATA_PARTITA = 90;      // secondi di partita
export const CONTO_ALLA_ROVESCIA = 3;  // 3-2-1
export const TIMEOUT_CONNESSIONE = 15; // secondi
export const TIMEOUT_BACKGROUND = 20;  // secondi: oltre, la partita finisce con un avviso
export const PREFISSO_STANZA = 'acchiappa-tutto-';
export const AREA_FACILE = 1.4;        // handicap Acchiappa: presa +40% in larghezza

export const LIVELLI = ['facile', 'sfida'];
export const PERSONAGGI = ['a', 'b'];
export const GIOCHI = ['acchiappa', 'corsa', 'stella'];

// Handicap Scappa in due. Il livello regola solo il proprio runner, la pista e' la stessa per tutti.
//   penalita: metri tolti al punteggio per ogni colpo; invuln: secondi di invulnerabilita' dopo un colpo;
//   colpoGap: quanto il cattivo si avvicina a ogni colpo (0-1).
export const HANDICAP_CORSA = {
  facile: { penalita: 2, invuln: 1.8, colpoGap: 0.2 },
  sfida: { penalita: 6, invuln: 1.0, colpoGap: 0.3 },
};
export const PUNTI_PER_STELLA = 10;

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const lim = (v, a, b) => (v < a ? a : v > b ? b : v);

// Codice stanza: sempre 4 cifre (anche con zeri davanti).
export function codiceStanza(rng = Math.random) {
  const n = Math.min(9999, Math.floor(rng() * 10000));
  return String(n).padStart(4, '0');
}
export const idStanza = (codice) => PREFISSO_STANZA + codice;
export const codiceValido = (c) => typeof c === 'string' && /^\d{4}$/.test(c);

// Seme per la pista di Scappa (intero positivo a 31 bit).
export function nuovoSeme(rng = Math.random) {
  return 1 + Math.floor(rng() * 0x7ffffffe);
}

// Punteggio di Scappa in due: metri + stelle x 10 - penalita' dei colpi, mai sotto zero.
export function punteggioCorsa({ metri = 0, stelle = 0, pen = 0 } = {}) {
  return Math.max(0, Math.floor(metri) + Math.floor(stelle) * PUNTI_PER_STELLA - Math.floor(pen));
}

// Vincitore: 0 = chi ospita, 1 = chi entra, -1 = pareggio.
export function vincitore(p0, p1) {
  return p0 > p1 ? 0 : p1 > p0 ? 1 : -1;
}

// Valida e normalizza un messaggio in arrivo. Ritorna null se e' malformato o sconosciuto.
export function validaMessaggio(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') return null;
  switch (m.t) {
    case 'ciao':
      return num(m.v) ? { t: 'ciao', v: m.v } : null;
    case 'scelta': {
      if (!PERSONAGGI.includes(m.pers) || !LIVELLI.includes(m.liv)) return null;
      return { t: 'scelta', pers: m.pers, liv: m.liv, pronto: m.pronto === true };
    }
    case 'gioco':
      return GIOCHI.includes(m.g) ? { t: 'gioco', g: m.g } : null;
    case 'via': {
      if (!GIOCHI.includes(m.g) || !num(m.seed)) return null;
      return { t: 'via', g: m.g, seed: Math.floor(m.seed), w: num(m.w) ? lim(m.w, 200, 4000) : 560,
        durata: num(m.durata) ? lim(m.durata, 5, 600) : DURATA_PARTITA };
    }
    case 'tempo':
      return num(m.r) ? { t: 'tempo', r: lim(m.r, 0, 600) } : null;
    case 'dito':
      return num(m.x) ? { t: 'dito', x: lim(m.x, 0, 1) } : null;
    case 'stato': {
      if (!num(m.n) || !Array.isArray(m.og)) return null;
      const og = [];
      for (const o of m.og.slice(0, 80)) {
        if (!Array.isArray(o) || o.length < 7 || !o.slice(0, 7).every((v, i) => (i === 2 ? typeof v === 'boolean' || num(v) : num(v)))) continue;
        og.push([o[0], o[1], !!o[2], o[3], o[4], o[5], o[6]]);
      }
      const a = Array.isArray(m.a) ? m.a : [];
      const c = Array.isArray(m.c) ? m.c : [];
      if (a.length < 2 || !a.every(num)) return null;
      return { t: 'stato', n: m.n, r: num(m.r) ? lim(m.r, 0, 600) : 0, og,
        a: a.slice(0, 4), p: [num(m.p?.[0]) ? m.p[0] : 0, num(m.p?.[1]) ? m.p[1] : 0],
        s: [num(m.s?.[0]) ? m.s[0] : 0, num(m.s?.[1]) ? m.s[1] : 0],
        c: c.length >= 3 && c.every(num) ? c.slice(0, 5) : null,
        ev: Array.isArray(m.ev) ? m.ev.filter((e) => Array.isArray(e) && num(e[0]) && num(e[1]) && num(e[2])).slice(0, 20) : [] };
    }
    case 'corsa': {
      if (![m.metri, m.stelle, m.y, m.pen].every(num)) return null;
      return { t: 'corsa', metri: Math.max(0, m.metri), stelle: Math.max(0, m.stelle), y: m.y,
        pen: Math.max(0, m.pen), colpi: num(m.colpi) ? Math.max(0, m.colpi) : 0, inv: num(m.inv) ? m.inv : 0, aria: m.aria === true };
    }
    case 'stella': { // 1, 2, 3 stella: p = strada fatta (0-1), s = tempo di gioco, m = cammina, c = e' stata vista
      if (!num(m.p) || !num(m.s)) return null;
      return { t: 'stella', p: lim(m.p, 0, 1), tg: Math.max(0, m.s), m: m.m === true, c: m.c === true };
    }
    case 'fine':
      return num(m.punti) ? { t: 'fine', punti: Math.max(0, Math.floor(m.punti)) } : null;
    case 'esito': {
      if (!Array.isArray(m.punti) || m.punti.length !== 2 || !m.punti.every(num)) return null;
      const punti = m.punti.map((v) => Math.max(0, Math.floor(v)));
      return { t: 'esito', punti, v: vincitore(punti[0], punti[1]) }; // il verdetto e' ricalcolato dai punti, mai preso alla cieca
    }
    case 'addio': // motivo facoltativo: l'altro lato mostra lo stesso avviso (es. 'pausa')
      return m.m === 'pausa' ? { t: 'addio', m: 'pausa' } : { t: 'addio' };
    case 'pausa': case 'riprendi': case 'rivincita':
      return { t: m.t };
    default:
      return null;
  }
}

// Ospite: avvicina gli oggetti ricevuti ai valori dell'host senza scatti.
// Ogni oggetto ha i campi x,y (visualizzati) e bx,by (bersaglio dell'ultimo messaggio).
export function interpolaOspite(oggetti, dt) {
  const k = 1 - Math.exp(-dt * 15);
  for (const o of oggetti) {
    o.by += o.vy * dt; // il bersaglio continua a scendere fra un messaggio e l'altro
    o.x += (o.bx - o.x) * k;
    o.y += (o.by - o.y) * k;
    o.rot += o.vrot * dt;
    o.t += dt;
  }
}

// Costruisce o aggiorna la lista degli oggetti mirror dell'ospite partendo dall'elenco ricevuto.
export function applicaOggetti(vecchi, og, w, raggio = 52) {
  const perId = new Map(vecchi.map((o) => [o.id, o]));
  return og.map(([id, tipo, buono, xn, y, vy, rot]) => {
    const prec = perId.get(id);
    const bx = xn * w;
    if (prec) { prec.bx = bx; prec.by = y; prec.vy = vy; return prec; }
    return { id, tipo, buono: !!buono, r: raggio, x: bx, y, bx, by: y, vy, rot, vrot: 0, fase: id % 7, freq: 3, t: 0 };
  });
}

// Presenta lo stato di Acchiappa dell'host nel formato da mandare (x in 0..1).
export function impacchettaStato(st, n, restante) {
  return {
    t: 'stato', n, r: Math.round(restante * 10) / 10,
    og: st.oggetti.map((o) => [o.id, o.tipo, o.buono ? 1 : 0, +(o.x / st.w).toFixed(4), Math.round(o.y), Math.round(o.vy), +o.rot.toFixed(2)]),
    a: [+(st.pg.x / st.w).toFixed(4), +(st.avv.x / st.w).toFixed(4), +(st.pg.stordito).toFixed(2), +(st.avv.stordito).toFixed(2)],
    p: [st.pg.punti, st.avv.punti],
    s: [st.pg.stordito > 0 ? 1 : 0, st.avv.stordito > 0 ? 1 : 0],
    c: [+(st.cattivo.x / st.w).toFixed(4), Math.round(st.cattivo.y), st.cattivo.carica ? +st.cattivo.carica.toFixed(2) : 0],
    ev: [],
  };
}
