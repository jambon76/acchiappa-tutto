// Regole PURE della modalita' "Scappa!" (corsa laterale): nessun DOM, nessun Math.random diretto.
// Tutto e' deterministico dato un RNG (vedi creaRng in logica.js).
//
// Coordinate: il mondo e' alto ALTEZZA (1000) unita' come in logica.js. La corsa e' misurata lungo
// una PISTA: "distanza" e' quanto e' scorsa la pista; ostacoli, lanci e premi hanno una posizione s
// sulla pista. La protagonista sta ferma a x = PG_X * w; sullo schermo un oggetto sta a
// x = pg.x + (s - distanza). Cosi' ridimensionare o ruotare cambia solo w, non le regole.
//
// REGOLA DI EQUITA': l'unico comando e' il salto. Ostacoli e lanci stanno in UN'UNICA lista di
// pericoli ordinata per posizione, e fra due pericoli consecutivi c'e' sempre almeno dMin(),
// calcolata dalla fisica del salto singolo. Quindi basta sempre il salto singolo (il doppio
// salto e' solo un margine in piu').
import { limita } from './logica.js';

// ---------- fisica (unita' del mondo, secondi) ----------
export const TERRA_Y = 860; // y del terreno (i piedi) nel mondo da 1000
export const G = 2600;
export const V_SALTO = 1100;
export const V_DOPPIO = 950;
export const T_ARIA = (2 * V_SALTO) / G; // durata del salto singolo
export const APICE = (V_SALTO * V_SALTO) / (2 * G); // altezza massima del salto singolo
export const PG_X = 0.35; // posizione orizzontale della protagonista (frazione di w)
export const PG_L = 44; // larghezza hitbox (il disegno e' piu' grande)
export const PG_A = 130; // altezza hitbox
export const PG_DISEGNO = 210; // altezza del disegno
export const PASSO_MAX = 1 / 120; // passo massimo di integrazione

// ---------- tempi ----------
export const T_AVVIO = 0.3; // il tocco che avvia la corsa non deve contare come salto
export const T_INVULN = 1.0;
export const T_SMORFIA = 0.9;
export const T_AVVISO = 0.5; // il cattivo carica prima di lanciare
export const T_VOLO = 0.9; // durata del volo dell'oggetto lanciato
export const T_REAZIONE = 0.25; // margine di reazione fra due pericoli
export const FINESTRA_MIN = 0.2; // finestra di salto minima per superare un pericolo (s)

// ---------- misure ----------
export const UNITA_METRO = 50;
export const STELLE_FESTA = 10;
export const VITE_MAX = 3;
export const R_PREMIO = 42;
export const ORIZZONTE = 2200; // quanto avanti (unita' di pista) si generano i pericoli

// Ostacoli a terra: w e h sono la hitbox (il disegno e' un po' piu' grande).
export const OSTACOLI = {
  sasso: { w: 64, h: 44 },
  cespuglio: { w: 72, h: 56 },
  tronchetto: { w: 52, h: 62 },
  pozzanghera: { w: 76, h: 14 },
};
export const TIPI_OSTACOLO = Object.keys(OSTACOLI);
// Il cattivo lancia SOLO cose cattive. aimMax = di quanto puo' cadere "davanti" a lei.
export const LANCIO = { w: 80, h: 50, tipi: ['fulmine', 'fango'], aimMax: 30 };

export const MODALITA_CORSA = {
  facile: {
    id: 'facile',
    vite: null, // mai game over
    passo: 30, // secondi per livello
    maxLivello: 4,
    velocita: { base: 235, crescita: 0.015, tetto: 255 },
    extraMin: [1.0, 1.0], // spazio in piu' fra i pericoli (fattore su dMin): inizio, fine
    extraMax: [2.2, 2.2],
    probLancio: [0.12, 0.12],
    probPremi: 0.8,
    gapStart: 0.75, gapMin: 0.15, gapMax: 0.9, colpoGap: 0.3, recupero: 0.05,
    cuoreOgni: [1500, 2400],
  },
  sfida: {
    id: 'sfida',
    vite: 3,
    passo: 12,
    maxLivello: 12,
    velocita: { base: 300, crescita: 0.065, tetto: 480 },
    extraMin: [0.3, 0.0],
    extraMax: [1.0, 0.25],
    probLancio: [0.2, 0.4],
    probPremi: 0.6,
    gapStart: 0.9, gapBase: 0.12, gapVita: 0.28, colpoGap: 0.3, recupero: 0.05,
    cuoreOgni: [2400, 3800],
  },
  // "Scappa in due": la PISTA e' uguale per entrambi (stesso seed, vedi st.versus), qui ci sono solo i
  // valori che la determinano. Niente vite, nessuna eliminazione. Il livello scelto da ciascuno non
  // cambia la pista ma solo l'handicap personale (vedi HANDICAP_CORSA in logica-due.js).
  due: {
    id: 'due',
    vite: null,
    passo: 30,
    maxLivello: 3,
    velocita: { base: 270, crescita: 0.04, tetto: 310 },
    extraMin: [0.6, 0.3],
    extraMax: [1.6, 0.8],
    probLancio: [0.12, 0.25],
    probPremi: 0.7,
    gapStart: 0.75, gapMin: 0.15, gapMax: 0.9, colpoGap: 0.3, recupero: 0.05,
    cuoreOgni: [1500, 2400],
    puntiStella: 10,
  },
};

const lerp = (a, b, k) => a + (b - a) * k;

// ---------- fisica del salto e distanze di equita' ----------
// Per quanto tempo i piedi restano sopra un'altezza h durante un salto singolo.
export function tempoSopra(h) {
  if (h >= APICE) return 0;
  return 2 * Math.sqrt((2 * (APICE - h)) / G);
}
// Quanto tempo di scelta ha chi salta per superare un ostacolo largo wo, alto h, a velocita' v.
// (tempo sopra l'altezza) - (tempo in cui le hitbox si sovrappongono).
export function finestraSalto(h, wo, v) {
  return tempoSopra(h) - (PG_L + wo) / v;
}
// Distanza minima fra i centri di due pericoli consecutivi, alla velocita' v di arrivo.
export function dMin(v, woA, woB) {
  return v * (T_ARIA + T_REAZIONE) + PG_L + (woA + woB) / 2;
}

// Curva di difficolta' in funzione del tempo di gioco (secondi).
export function difficoltaCorsa(cfg, t) {
  const c = typeof cfg === 'string' ? MODALITA_CORSA[cfg] : cfg;
  const livello = Math.min(Math.floor(Math.max(0, t) / c.passo), c.maxLivello);
  const k = c.maxLivello ? livello / c.maxLivello : 0;
  return {
    livello,
    velocita: Math.min(c.velocita.base * (1 + c.velocita.crescita * livello), c.velocita.tetto),
    extraMin: lerp(c.extraMin[0], c.extraMin[1], k),
    extraMax: lerp(c.extraMax[0], c.extraMax[1], k),
    probLancio: lerp(c.probLancio[0], c.probLancio[1], k),
  };
}

// Tempo (s) con cui la pista raggiunge la posizione s, in un modello che NON dipende da chi corre.
// Serve a generare la stessa pista su due dispositivi diversi (stessi seed => stessi pericoli).
export function tempoPista(cfg, s) {
  const h = 0.1;
  let t = 0, v = cfg.velocita.base, d = 0;
  while (d < s && t < 3600) {
    const dif = difficoltaCorsa(cfg, t);
    v += limita(dif.velocita - v, -100 * h, 100 * h);
    d += v * h;
    t += h;
  }
  return t;
}

// ---------- stato ----------
// opz.versus = { penalita, invuln, colpoGap }: modalita' "In due" (nessuna eliminazione, pista indipendente dal giocatore).
export function creaStatoCorsa(opz = {}) {
  const cfg = MODALITA_CORSA[opz.livello || 'facile'];
  const w = opz.w || 562;
  const st = {
    cfg,
    w,
    t: 0,
    distanza: 0,
    velocita: cfg.velocita.base,
    pg: { x: PG_X * w, y: 0, vy: 0, aria: false, doppio: false },
    vite: cfg.vite,
    gap: cfg.gapStart, // 0 = il cattivo la prende, 1 = lontanissimo
    invuln: 0,
    smorfia: 0,
    pericoli: [],
    premi: [],
    stelle: 0,
    colpi: 0,
    metri: 0,
    punteggio: 0,
    finita: false,
    ultimo: null, // ultimo pericolo generato: { s, w }
    sPrimo: 800, // posizione del primo pericolo
    cuoreS: 1200,
    nextId: 1,
    versus: opz.versus || null,
    pen: 0, // metri persi per i colpi (solo versus)
  };
  return st;
}

export function ridimensiona(st, nuovaW) {
  st.w = nuovaW;
  st.pg.x = PG_X * nuovaW;
}

export function gapMassimo(st) {
  const c = st.cfg;
  if (st.versus) return c.gapMax;
  return c.vite ? c.gapBase + c.gapVita * st.vite : c.gapMax;
}

// ---------- input ----------
// Un tocco = un salto; un secondo tocco in aria = doppio salto (uno solo, si ricarica atterrando).
export function salta(st) {
  if (st.finita || st.t < T_AVVIO) return [];
  const p = st.pg;
  if (!p.aria) {
    p.aria = true; p.vy = V_SALTO; p.doppio = false;
    return [{ tipo: 'salto' }];
  }
  if (!p.doppio) {
    p.doppio = true; p.vy = V_DOPPIO;
    return [{ tipo: 'doppio' }];
  }
  return [];
}

// ---------- generazione di ostacoli, lanci e premi ----------
function ostacoloCasuale(rng) {
  return TIPI_OSTACOLO[Math.floor(rng() * TIPI_OSTACOLO.length) % TIPI_OSTACOLO.length];
}
function aggiungiPremio(st, tipo, s, y) {
  st.premi.push({ id: st.nextId++, tipo, s, y, r: R_PREMIO, presa: false });
}

export function genera(st, rng) {
  const cfg = st.cfg;
  while ((st.ultimo ? st.ultimo.s : st.sPrimo) < st.distanza + ORIZZONTE) {
    const sPrec = st.ultimo ? st.ultimo.s : null;
    const base = sPrec == null ? st.sPrimo : sPrec;
    const vs = !!st.versus; // in versus la pista non guarda il giocatore: solo seed e posizione
    const stimaT = vs ? tempoPista(cfg, base) : st.t + Math.max(0, base - st.distanza) / Math.max(st.velocita, 1);
    const dif = difficoltaCorsa(cfg, stimaT);
    const vArr = vs ? dif.velocita : Math.max(dif.velocita, st.velocita);

    let lancio = rng() < dif.probLancio;
    const tipoOst = ostacoloCasuale(rng);
    const wNuovo = lancio ? LANCIO.w : OSTACOLI[tipoOst].w;
    const extra = lerp(dif.extraMin, dif.extraMax, rng());
    const s = sPrec == null ? st.sPrimo : sPrec + dMin(vArr, st.ultimo.w, wNuovo) * (1 + extra);
    const aim = rng() * LANCIO.aimMax;
    // Un lancio ha bisogno del tempo per avvisare e volare prima di cadere.
    if (lancio && s - aim - (vs ? 0 : st.distanza) < vArr * (T_AVVISO + T_VOLO) + 60) lancio = false;

    let pericolo;
    if (lancio) {
      pericolo = {
        id: st.nextId++, kind: 'lancio', tipo: LANCIO.tipi[Math.floor(rng() * LANCIO.tipi.length) % LANCIO.tipi.length],
        s, w: LANCIO.w, h: LANCIO.h, aim, fase: 'dormiente', tLancio: 0, tTerra: 0, colpito: false,
      };
    } else {
      const o = OSTACOLI[tipoOst];
      pericolo = { id: st.nextId++, kind: 'ostacolo', tipo: tipoOst, s, w: o.w, h: o.h, colpito: false };
    }
    const wNuovoReale = pericolo.w;

    // Premi: una fila di stelle a terra nel tratto libero, un arco di stelle sopra l'ostacolo, ogni tanto un cuore.
    if (sPrec != null) {
      const da = sPrec + st.ultimo.w / 2 + 90;
      const a = s - wNuovoReale / 2 - 90;
      if (rng() < cfg.probPremi) {
        const n = 3 + Math.floor(rng() * 3);
        const largo = (n - 1) * 85;
        if (a - da >= largo) {
          const x0 = da + rng() * (a - da - largo);
          for (let i = 0; i < n; i++) aggiungiPremio(st, 'stella', x0 + i * 85, 55);
        }
      }
      if (st.cuoreS <= s && a > da) {
        aggiungiPremio(st, 'cuore', (da + a) / 2, 110);
        st.cuoreS = s + lerp(cfg.cuoreOgni[0], cfg.cuoreOgni[1], rng());
      }
    }
    if (pericolo.kind === 'ostacolo' && rng() < 0.5) {
      aggiungiPremio(st, 'stella', s - 100, 205);
      aggiungiPremio(st, 'stella', s, 245);
      aggiungiPremio(st, 'stella', s + 100, 205);
    }
    st.pericoli.push(pericolo);
    st.ultimo = { s, w: wNuovoReale };
  }
}

// ---------- avanzamento ----------
// Tempo, velocita' e distanza (senza regole): usato anche per simulare solo il percorso.
function avanza(st, h) {
  st.t += h;
  const dif = difficoltaCorsa(st.cfg, st.t);
  const acc = 100 * h;
  st.velocita += limita(dif.velocita - st.velocita, -acc, acc);
  st.distanza += st.velocita * h;
}

function colpisci(st, ev, dx, y, causa) {
  if (st.invuln > 0 || st.finita) return;
  const c = st.cfg;
  st.colpi++;
  if (st.versus) {
    // In due nessuno viene eliminato: il colpo costa qualche metro, avvicina il cattivo e da' un po' di invulnerabilita'.
    st.pen += st.versus.penalita;
    st.invuln = st.versus.invuln;
    st.smorfia = T_SMORFIA;
    st.gap = Math.max(c.gapMin, st.gap - (st.versus.colpoGap ?? c.colpoGap));
    ev.push({ tipo: 'colpo', dx, y, causa, finita: false });
    return;
  }
  st.invuln = T_INVULN;
  st.smorfia = T_SMORFIA;
  if (c.vite) {
    st.vite--;
    if (st.vite <= 0) {
      st.vite = 0; st.gap = 0; st.finita = true;
      ev.push({ tipo: 'colpo', dx, y, causa, finita: true });
      ev.push({ tipo: 'gameover' });
      return;
    }
    st.gap = Math.max(0.05, Math.min(st.gap, gapMassimo(st)) - 0.04);
  } else {
    st.gap = Math.max(c.gapMin, st.gap - c.colpoGap);
  }
  ev.push({ tipo: 'colpo', dx, y, causa, finita: false });
}

function passo(st, h, ev) {
  avanza(st, h);
  const p = st.pg;
  // salto
  if (p.aria) {
    p.vy -= G * h;
    p.y += p.vy * h;
    if (p.y <= 0 && p.vy < 0) {
      p.y = 0; p.vy = 0; p.aria = false; p.doppio = false;
      ev.push({ tipo: 'atterra' });
    }
  }
  if (st.invuln > 0) st.invuln = Math.max(0, st.invuln - h);
  if (st.smorfia > 0) st.smorfia = Math.max(0, st.smorfia - h);
  // il cattivo torna a distanziarsi col tempo
  const gmax = gapMassimo(st);
  if (st.gap < gmax) st.gap = Math.min(gmax, st.gap + st.cfg.recupero * h);

  for (const pe of st.pericoli) {
    const dx = pe.s - st.distanza;
    if (pe.kind === 'ostacolo') {
      if (!pe.colpito && Math.abs(dx) < (PG_L + pe.w) / 2 && p.y < pe.h) {
        pe.colpito = true; // ogni ostacolo puo' colpire una volta sola
        colpisci(st, ev, dx, 0, 'ostacolo');
      }
    } else {
      if (pe.fase === 'dormiente') {
        const tta = (pe.s - pe.aim - st.distanza) / st.velocita;
        if (tta <= T_VOLO + T_AVVISO) {
          pe.fase = 'avviso';
          pe.tLancio = st.t + Math.max(0, tta - T_VOLO);
          pe.tTerra = pe.tLancio + T_VOLO;
          ev.push({ tipo: 'avviso', oggetto: pe.tipo });
        }
      }
      if (pe.fase === 'avviso' && st.t >= pe.tLancio) {
        pe.fase = 'volo';
        ev.push({ tipo: 'lancio', oggetto: pe.tipo });
      }
      if (pe.fase === 'volo' && st.t >= pe.tTerra) {
        pe.fase = 'fatto';
        pe.colpito = true;
        // l'oggetto scompare nel momento in cui cade: conta solo se lei e' bassa proprio li'
        const dentro = Math.abs(dx) < (PG_L + pe.w) / 2 && p.y < pe.h;
        ev.push({ tipo: 'cade', oggetto: pe.tipo, dx, colpito: dentro && st.invuln <= 0 });
        if (dentro) colpisci(st, ev, dx, 0, 'lancio');
      }
    }
    if (st.finita) return;
  }

  // premi: cerchio contro un rettangolo generoso attorno a lei
  for (const pr of st.premi) {
    if (pr.presa) continue;
    const ddx = Math.max(Math.abs(pr.s - st.distanza) - 30, 0);
    const cy = pr.y, basso = p.y, alto = p.y + 150;
    const ddy = cy < basso ? basso - cy : cy > alto ? cy - alto : 0;
    if (ddx * ddx + ddy * ddy < pr.r * pr.r) {
      pr.presa = true;
      const dx = pr.s - st.distanza;
      if (pr.tipo === 'stella') {
        st.stelle++;
        ev.push({ tipo: 'stella', dx, y: pr.y, n: st.stelle });
        if (st.stelle % STELLE_FESTA === 0) ev.push({ tipo: 'festa' });
      } else {
        st.gap = Math.min(gapMassimo(st) + (st.cfg.vite ? 0 : 0), st.gap + 0.3);
        if (st.cfg.vite && st.vite < VITE_MAX) {
          st.vite++;
          st.gap = Math.min(gapMassimo(st), st.gap + 0.1);
        }
        ev.push({ tipo: 'cuore', dx, y: pr.y, vite: st.vite });
      }
    }
  }
  st.metri = Math.floor(st.distanza / UNITA_METRO);
  st.punteggio = st.versus
    ? Math.max(0, st.metri + st.stelle * st.cfg.puntiStella - Math.floor(st.pen))
    : st.metri;
}

function pulisci(st) {
  const d = st.distanza;
  if (st.pericoli.length && st.pericoli[0].s < d - 400) st.pericoli = st.pericoli.filter((e) => e.s > d - 400);
  if (st.premi.length && st.premi[0].s < d - 300) st.premi = st.premi.filter((e) => e.s > d - 300);
}

// Un passo di gioco. Ritorna gli eventi accaduti.
export function aggiorna(st, dt, rng) {
  const eventi = [];
  if (st.finita) return eventi;
  genera(st, rng);
  const n = Math.max(1, Math.ceil(dt / PASSO_MAX));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    passo(st, h, eventi);
    if (st.finita) break;
  }
  pulisci(st);
  return eventi;
}

// Solo il percorso (senza protagonista): per controllare l'equita' su molti seed.
// Ritorna i pericoli con il tempo e la velocita' d'arrivo.
export function generaPercorso(livello, rng, secondi, dt = 1 / 10) {
  const st = creaStatoCorsa({ livello });
  const visti = new Set();
  let pendenti = [];
  const out = [];
  const n = Math.ceil(secondi / dt);
  for (let i = 0; i < n; i++) {
    genera(st, rng);
    for (const pe of st.pericoli) {
      if (!visti.has(pe.id)) { visti.add(pe.id); pendenti.push(pe); }
    }
    avanza(st, dt);
    if (pendenti.length) {
      const resto = [];
      for (const pe of pendenti) {
        if (st.distanza >= pe.s - (pe.aim || 0)) { pe.tArrivo = st.t; pe.vArrivo = st.velocita; out.push(pe); }
        else resto.push(pe);
      }
      pendenti = resto;
    }
    pulisci(st);
  }
  return out;
}
