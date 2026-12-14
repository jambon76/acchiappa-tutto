// Regole di gioco PURE: nessun DOM, nessun Math.random diretto.
// Tutto e' deterministico dato un RNG (vedi creaRng).
// Mondo: altezza fissa ALTEZZA unita', larghezza = ALTEZZA * proporzioni schermo.

export const ALTEZZA = 1000;
export const TIPI_BUONI = ['stella', 'cuore', 'fragola', 'caramella'];
export const TIPI_CATTIVI = ['fulmine', 'fango'];
export const PRESE_FESTA = 10;
export const PRESE_FUGA = 30;
export const RAGGIO_OGGETTO = 52;
export const DURATA_CARICA = 0.6; // secondi di "schiacciamento" prima del lancio

export const MODALITA = {
  facile: {
    id: 'facile',
    vite: null, // mai game over
    cattiviTolgonoVite: false,
    comboAttiva: false,
    passo: null,
    maxLivello: 0,
    base: { velocita: 230, intervallo: 1.9, probCattivi: 0.15 },
    crescita: { velocita: 0, intervallo: 1, probCattivi: 0 },
    tetto: { velocita: 230, intervalloMin: 1.9, probCattivi: 0.15 },
  },
  sfida: {
    id: 'sfida',
    vite: 3,
    cattiviTolgonoVite: true,
    comboAttiva: true,
    passo: 15, // secondi per livello
    maxLivello: 12,
    base: { velocita: 300, intervallo: 1.5, probCattivi: 0.25 },
    crescita: { velocita: 0.09, intervallo: 0.93, probCattivi: 0.015 },
    tetto: { velocita: 560, intervalloMin: 0.6, probCattivi: 0.4 },
  },
  // "In due": uno contro l'altro nello stesso campo, niente vite; il ritmo cresce piano in 90 secondi.
  due: {
    id: 'due',
    vite: null,
    cattiviTolgonoVite: false,
    comboAttiva: false,
    passo: 20,
    maxLivello: 4,
    base: { velocita: 260, intervallo: 1.2, probCattivi: 0.2 },
    crescita: { velocita: 0.06, intervallo: 0.92, probCattivi: 0.01 },
    tetto: { velocita: 330, intervalloMin: 0.8, probCattivi: 0.25 },
  },
};

// RNG deterministico (mulberry32)
export function creaRng(seme = 1) {
  let a = seme >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function limita(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

// Curva di difficolta' in funzione del tempo di gioco (secondi).
export function difficolta(modalita, t) {
  const cfg = typeof modalita === 'string' ? MODALITA[modalita] : modalita;
  const livello = cfg.passo ? Math.min(Math.floor(Math.max(0, t) / cfg.passo), cfg.maxLivello) : 0;
  const velocita = Math.min(cfg.base.velocita * (1 + cfg.crescita.velocita * livello), cfg.tetto.velocita);
  const intervallo = Math.max(cfg.base.intervallo * Math.pow(cfg.crescita.intervallo, livello), cfg.tetto.intervalloMin);
  const probCattivi = Math.min(cfg.base.probCattivi + cfg.crescita.probCattivi * livello, cfg.tetto.probCattivi);
  return { livello, velocita, intervallo, probCattivi };
}

export function moltiplicatore(combo) {
  return Math.min(1 + Math.floor(combo / 5), 5);
}

// Collisione cerchio / rettangolo, indulgente: fattore < 1 rimpicciolisce il cerchio,
// margine > 0 allarga il rettangolo.
export function collisione(c, r, opz = {}) {
  const fattore = opz.fattore == null ? 1 : opz.fattore;
  const m = opz.margine || 0;
  const rx = r.x - m, ry = r.y - m, rw = r.w + 2 * m, rh = r.h + 2 * m;
  const px = limita(c.x, rx, rx + rw);
  const py = limita(c.y, ry, ry + rh);
  const dx = c.x - px, dy = c.y - py;
  const rr = c.r * fattore;
  return dx * dx + dy * dy <= rr * rr;
}

export function aggiornaRecord(record, punteggio) {
  const vecchio = Number.isFinite(record) && record > 0 ? record : 0;
  if (punteggio > vecchio) return { record: punteggio, nuovo: true };
  return { record: vecchio, nuovo: false };
}

// p.area (solo "In due") allarga la zona di presa in larghezza: 1 = normale, 1.4 = +40% (handicap del livello Facile).
export function rettangoloGiocatore(st, p = st.pg) {
  const k = p.area || 1;
  return { x: p.x - p.w * 0.42 * k, y: p.y + p.h * 0.05, w: p.w * 0.84 * k, h: p.h * 0.6 };
}

export function creaStato(opz = {}) {
  const cfg = MODALITA[opz.modalita || 'facile'];
  const w = opz.w || 560;
  const st = {
    modalita: cfg.id,
    cfg,
    w,
    h: ALTEZZA,
    t: 0,
    pg: { x: w / 2, mira: w / 2, aspect: opz.aspectPg || 0.55, w: 0, h: 0, y: 0, vx: 0, tilt: 0 },
    cattivo: {
      x: w / 2, y: 0, baseY: 0, aspect: opz.aspectCattivo || 0.55, w: 0, h: 0,
      stato: 'cammina', tx: w / 2, vel: 160, fase: 0, vy: 0, vx: 0, rot: 0,
      timerLancio: 1.2, timerStato: 0, carica: 0, pausa: 0,
    },
    oggetti: [],
    prossimoId: 1,
    punteggio: 0,
    vite: cfg.vite,
    combo: 0,
    comboMax: 0,
    prese: 0,
    cattiviPresi: 0,
    mancate: 0,
    finita: false,
    eventi: [],
  };
  if (opz.avv) { // "In due": secondo giocatore nello stesso campo (pg = chi ospita, avv = chi entra)
    st.avv = { x: w * 0.75, mira: w * 0.75, aspect: opz.aspectAvv || st.pg.aspect, w: 0, h: 0, y: 0, vx: 0, tilt: 0 };
    st.pg.x = w * 0.25; st.pg.mira = w * 0.25;
    for (const p of [st.pg, st.avv]) { p.stordito = 0; p.area = 1; p.punti = 0; }
  }
  adattaDimensioni(st, opz.margineBasso, opz.margineAlto);
  return st;
}

export function adattaDimensioni(st, margineBasso = 20, margineAlto = 90) {
  const p = st.pg;
  p.h = st.h * 0.25;
  p.w = p.h * p.aspect;
  if (p.w > st.w * 0.36) { p.w = st.w * 0.36; p.h = p.w / p.aspect; }
  p.y = st.h - p.h - margineBasso;
  const c = st.cattivo;
  c.h = st.h * 0.18;
  c.w = c.h * c.aspect;
  if (c.w > st.w * 0.3) { c.w = st.w * 0.3; c.h = c.w / c.aspect; }
  c.baseY = margineAlto;
  if (c.stato === 'cammina' || c.stato === 'carica') c.y = c.baseY;
  p.x = limita(p.x, p.w * 0.3, st.w - p.w * 0.3);
  p.mira = limita(p.mira, p.w * 0.3, st.w - p.w * 0.3);
  const a = st.avv;
  if (a) {
    a.h = p.h; a.w = a.h * a.aspect;
    if (a.w > st.w * 0.36) { a.w = st.w * 0.36; a.h = a.w / a.aspect; }
    a.y = st.h - a.h - margineBasso;
    a.x = limita(a.x, a.w * 0.3, st.w - a.w * 0.3);
    a.mira = limita(a.mira, a.w * 0.3, st.w - a.w * 0.3);
  }
  c.x = limita(c.x, c.w / 2, st.w - c.w / 2);
  c.tx = limita(c.tx, c.w / 2, st.w - c.w / 2);
}

export function impostaProporzioni(st, aspectPg, aspectCattivo, margineBasso, margineAlto) {
  if (aspectPg > 0) st.pg.aspect = aspectPg;
  if (aspectCattivo > 0) st.cattivo.aspect = aspectCattivo;
  adattaDimensioni(st, margineBasso, margineAlto);
}

// Cambio di larghezza (rotazione schermo): riscala le posizioni orizzontali.
export function ridimensiona(st, nuovaW, margineBasso, margineAlto) {
  const k = nuovaW / st.w;
  st.w = nuovaW;
  st.pg.x *= k; st.pg.mira *= k;
  if (st.avv) { st.avv.x *= k; st.avv.mira *= k; }
  st.cattivo.x *= k; st.cattivo.tx *= k;
  for (const o of st.oggetti) { o.x *= k; o.x0 *= k; }
  adattaDimensioni(st, margineBasso, margineAlto);
}

export function impostaMira(st, x) {
  const p = st.pg;
  p.mira = limita(x, p.w * 0.3, st.w - p.w * 0.3);
}

// Seconda mira ("In due"): la posizione arriva dal dito dell'altro dispositivo.
export function impostaMiraAvv(st, x) {
  const p = st.avv;
  if (p) p.mira = limita(x, p.w * 0.3, st.w - p.w * 0.3);
}

// Un giocatore insegue la sua mira. Se e' stordito (solo "In due") sta fermo.
export function muoviP(p, dt) {
  if (p.stordito > 0) {
    p.stordito = Math.max(0, p.stordito - dt);
    p.vx = 0;
    p.tilt += (0 - p.tilt) * (1 - Math.exp(-dt * 10));
    return;
  }
  const nuovo = p.x + (p.mira - p.x) * (1 - Math.exp(-dt * 12));
  const vx = dt > 0 ? (nuovo - p.x) / dt : 0;
  p.x = nuovo;
  p.vx = vx;
  const tiltBersaglio = limita(vx / 2400, -0.22, 0.22);
  p.tilt += (tiltBersaglio - p.tilt) * (1 - Math.exp(-dt * 10));
}

function muoviGiocatore(st, dt) {
  if (st.avv) { muoviP(st.pg, dt); muoviP(st.avv, dt); return; }
  const p = st.pg;
  const nuovo = p.x + (p.mira - p.x) * (1 - Math.exp(-dt * 12));
  const vx = dt > 0 ? (nuovo - p.x) / dt : 0;
  p.x = nuovo;
  p.vx = vx;
  const tiltBersaglio = limita(vx / 2400, -0.22, 0.22);
  p.tilt += (tiltBersaglio - p.tilt) * (1 - Math.exp(-dt * 10));
}

export function creaOggetto(st, rng, opz = {}) {
  const d = difficolta(st.cfg, st.t);
  const cattivo = opz.tipo ? TIPI_CATTIVI.includes(opz.tipo) : rng() < d.probCattivi;
  const tipo = opz.tipo || (cattivo
    ? TIPI_CATTIVI[Math.floor(rng() * TIPI_CATTIVI.length)]
    : TIPI_BUONI[Math.floor(rng() * TIPI_BUONI.length)]);
  const amp = 8 + rng() * 20;
  const r = RAGGIO_OGGETTO;
  const x0 = limita(opz.x == null ? st.cattivo.x : opz.x, r + amp, st.w - r - amp);
  const o = {
    id: st.prossimoId++,
    tipo,
    buono: !cattivo,
    r,
    x: x0, x0,
    y: opz.y == null ? st.cattivo.y + st.cattivo.h * 0.75 : opz.y,
    vy: d.velocita * (0.9 + rng() * 0.2),
    rot: (rng() - 0.5) * 0.6,
    vrot: (rng() - 0.5) * 2.4,
    amp,
    freq: 2 + rng() * 2,
    fase: rng() * 6.28,
    t: 0,
  };
  st.oggetti.push(o);
  return o;
}

function scegliBersaglio(st, rng) {
  const c = st.cattivo;
  c.tx = c.w / 2 + rng() * (st.w - c.w);
  c.vel = 110 + rng() * 170;
  c.pausa = rng() < 0.3 ? 0.15 + rng() * 0.4 : 0;
}

function aggiornaCattivo(st, dt, rng) {
  const c = st.cattivo;
  const d = difficolta(st.cfg, st.t);
  c.fase += dt;
  switch (c.stato) {
    case 'cammina': {
      c.y = c.baseY + Math.sin(c.fase * 7) * 4;
      if (c.pausa > 0) {
        c.pausa -= dt;
      } else {
        const dir = Math.sign(c.tx - c.x);
        const v = c.vel * (1 + 0.4 * Math.sin(c.fase * 3));
        c.x += dir * Math.min(Math.abs(c.tx - c.x), v * dt);
        if (Math.abs(c.tx - c.x) < 4) scegliBersaglio(st, rng);
        else if (rng() < dt * 0.25) scegliBersaglio(st, rng); // cambio idea
      }
      c.timerLancio -= dt;
      if (c.timerLancio <= 0) {
        c.stato = 'carica';
        c.timerStato = DURATA_CARICA;
        c.carica = 0;
      }
      break;
    }
    case 'carica': {
      c.timerStato -= dt;
      c.carica = limita(1 - c.timerStato / DURATA_CARICA, 0, 1);
      if (c.timerStato <= 0) {
        const o = creaOggetto(st, rng, { x: c.x + (rng() - 0.5) * c.w * 0.3 });
        st.eventi.push({ tipo: 'lancio', ogg: o, x: o.x, y: o.y });
        c.stato = 'cammina';
        c.carica = 0;
        c.timerLancio = d.intervallo * (0.7 + 0.6 * rng());
        scegliBersaglio(st, rng);
      }
      break;
    }
    case 'scappa': {
      c.vy -= 1100 * dt;
      c.y += c.vy * dt;
      c.x += c.vx * dt;
      c.rot += dt * 7;
      if (c.y < -c.h * 1.6) {
        c.stato = 'fuori';
        c.timerStato = 1.6;
        c.rot = 0;
      }
      break;
    }
    case 'fuori': {
      c.timerStato -= dt;
      if (c.timerStato <= 0) {
        c.stato = 'rientra';
        c.y = -c.h * 1.6;
        c.x = c.w / 2 + rng() * (st.w - c.w);
        c.tx = c.x;
        c.rot = 0;
      }
      break;
    }
    case 'rientra': {
      c.y += 520 * dt;
      if (c.y >= c.baseY) {
        c.y = c.baseY;
        c.stato = 'cammina';
        c.timerLancio = 1.5;
        scegliBersaglio(st, rng);
        st.eventi.push({ tipo: 'rientro' });
      }
      break;
    }
  }
}

export function faiScappare(st, rng) {
  const c = st.cattivo;
  c.stato = 'scappa';
  c.carica = 0;
  c.vy = -180;
  c.vx = (rng() < 0.5 ? -1 : 1) * (80 + rng() * 120);
  c.rot = 0;
}

// Applica la presa di un oggetto da parte del personaggio.
export function prendi(st, o, rng = Math.random) {
  if (o.buono) {
    st.prese++;
    st.combo++;
    if (st.combo > st.comboMax) st.comboMax = st.combo;
    const punti = st.cfg.comboAttiva ? moltiplicatore(st.combo) : 1;
    st.punteggio += punti;
    st.eventi.push({ tipo: 'presa', ogg: o, punti, combo: st.combo, x: o.x, y: o.y });
    if (st.cfg.id === 'facile') {
      if (st.prese % PRESE_FUGA === 0) {
        faiScappare(st, rng);
        st.eventi.push({ tipo: 'fuga' });
      } else if (st.prese % PRESE_FESTA === 0) {
        st.eventi.push({ tipo: 'festa', prese: st.prese });
      }
    }
  } else {
    st.cattiviPresi++;
    st.combo = 0;
    if (st.cfg.cattiviTolgonoVite && st.vite != null) {
      st.vite--;
      if (st.vite <= 0) {
        st.vite = 0;
        st.finita = true;
      }
    }
    st.eventi.push({ tipo: 'cattivo', ogg: o, x: o.x, y: o.y, vite: st.vite });
    if (st.finita) st.eventi.push({ tipo: 'gameover' });
  }
}

// Stordimento (secondi) per chi prende una cosa cattiva in "In due": Sfida 1 s, Facile 0,4 s. Nessuno perde punti.
export const STORDIMENTO = { sfida: 1, facile: 0.4 };

// "In due": applica la presa di un oggetto a uno dei due giocatori (p = st.pg o st.avv).
// Una cosa buona vale +1 al giocatore; una cattiva lo stordisce.
export function prendiDue(st, o, p, indice) {
  if (o.buono) {
    p.punti++;
    st.eventi.push({ tipo: 'presa', ogg: o, chi: indice, x: o.x, y: o.y });
  } else {
    p.stordito = STORDIMENTO[p.livello] ?? STORDIMENTO.sfida;
    st.eventi.push({ tipo: 'cattivo', ogg: o, chi: indice, x: o.x, y: o.y });
  }
}

// Un oggetto, due possibili prenditori: se toccano insieme vince chi ha l'indice che
// alterna con l'id dell'oggetto, cosi' nessuno e' favorito e l'oggetto conta una volta sola.
function prenditoreDue(st, o) {
  const giocatori = [st.pg, st.avv];
  const ordine = o.id % 2 === 0 ? [0, 1] : [1, 0];
  for (const i of ordine) {
    const p = giocatori[i];
    if (p.stordito > 0 && !o.buono) continue; // gia' stordito: la cosa cattiva lo manca
    const r = rettangoloGiocatore(st, p);
    if (collisione(o, r, o.buono ? { fattore: 1, margine: 12 } : { fattore: 0.8, margine: 0 })) return i;
  }
  return -1;
}

// Un passo di simulazione. Ritorna gli eventi accaduti (e li svuota).
export function aggiorna(st, dt, rng) {
  if (st.finita) return [];
  dt = Math.min(Math.max(dt, 0), 0.1);
  st.t += dt;
  muoviGiocatore(st, dt);
  aggiornaCattivo(st, dt, rng);

  const rect = rettangoloGiocatore(st);
  const tenuti = [];
  for (const o of st.oggetti) {
    o.t += dt;
    o.y += o.vy * dt;
    o.rot += o.vrot * dt;
    o.x = o.x0 + Math.sin(o.fase + o.t * o.freq) * o.amp;
    if (st.avv) {
      const i = prenditoreDue(st, o);
      if (i >= 0) { prendiDue(st, o, i === 0 ? st.pg : st.avv, i); continue; }
    } else if (!st.finita && collisione(o, rect, o.buono ? { fattore: 1, margine: 12 } : { fattore: 0.8, margine: 0 })) {
      prendi(st, o, rng);
      continue;
    }
    if (o.y - o.r > st.h) {
      if (st.avv) continue;
      if (o.buono) {
        st.mancate++;
        if (st.cfg.comboAttiva) st.combo = 0; // perdere un buono azzera la combo, NON toglie vite
        st.eventi.push({ tipo: 'persa', x: o.x });
      }
      continue;
    }
    tenuti.push(o);
  }
  st.oggetti = tenuti;
  const ev = st.eventi;
  st.eventi = [];
  return ev;
}
