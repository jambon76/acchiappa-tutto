// Acchiappa tutto: rendering, input, schermate, audio.
// Le regole stanno in logica.js (pure, senza DOM). Qui si usa solo cio' che arriva
// dall'ambiente: avvia({ window, document, canvas, ... }).
import * as L from './logica.js';
import { creaCorsa, disposizioneFine, decorazioniHome } from './corsa.js';
import { creaDue } from './due.js';
import { creaStella } from './stella.js';
import { aggiornaRecordTempo, haArrivato, tempoDaPunteggio } from './logica-stella.js';
import { creaRetePeer } from './rete.js';
import { layoutDue, creaSchermateDue, COLORE_TU, COLORE_ALTRO } from './schermate-due.js';

const PREFISSO = 'acchiappa-tutto:';
const CONTORNO = '#3b2a4d';
const FONT = "'Arial Rounded MT Bold', 'Trebuchet MS', 'Helvetica Neue', Arial, sans-serif";
const SPRITE = {
  a: { src: './img/personaggio-a.png', colore: '#ff8fb1', aspect: 0.55 },
  b: { src: './img/personaggio-b.png', colore: '#7ed0ff', aspect: 0.55 },
  cattivo: { src: './img/cattivo.png', colore: '#9a74e0', aspect: 0.55 },
};
const COLORI_FESTA = ['#ff5c8a', '#ffd23f', '#5ee6c4', '#7ed0ff', '#b48cff', '#ff9a3c'];
const DIM_SPRITE = 256;

const limita = L.limita;

export function avvia(amb) {
  const win = amb.window;
  const doc = amb.document;
  const canvas = amb.canvas;
  const nav = amb.navigator || win.navigator || {};
  const richiediFrame = amb.requestAnimationFrame
    ? (f) => amb.requestAnimationFrame(f)
    : (f) => win.requestAnimationFrame(f);
  const ImmagineCtor = amb.Image || win.Image;
  const rng = amb.rng || L.creaRng((Math.random() * 4294967296) >>> 0);
  const casuale = amb.casuale || Math.random; // solo per effetti visivi
  const ctx = canvas.getContext('2d');

  // ---------- memoria locale ----------
  const storage = amb.storage || (() => { try { return win.localStorage; } catch (e) { return null; } })();
  const leggi = (k) => { try { return storage ? storage.getItem(PREFISSO + k) : null; } catch (e) { return null; } };
  const scrivi = (k, v) => { try { if (storage) storage.setItem(PREFISSO + k, String(v)); } catch (e) { /* niente */ } };

  // ---------- stato generale ----------
  let W = 360, H = 640, dpr = 1;
  let ins = { t: 0, r: 0, b: 0, l: 0 };
  let schermata = 'home'; // home | scelta | livello | partita | fine | due
  let gioco = 'acchiappa'; // acchiappa | corsa (Scappa!) | stella (1, 2, 3 stella)
  let modalita = 'facile';
  let livelloCorsa = 'facile';
  let personaggio = 'a';
  let partita = null;
  let pausa = false;
  let record = parseInt(leggi('record'), 10) || 0;
  const numRec = (k) => { const v = parseFloat(leggi(k)); return Number.isFinite(v) && v > 0 ? v : 0; };
  const recordStella = { facile: numRec('record-stella-facile'), sfida: numRec('record-stella-sfida') }; // secondi, meno = meglio
  let livelloStella = 'facile';
  let ditiStella = new Set(); // id dei puntatori che tengono premuto
  let recordCorsa = parseInt(leggi('record-scappa'), 10) || 0; // chiave separata: acchiappa-tutto:record-scappa
  let fine = null;
  let fineTimer = 0;
  let tempo = 0;
  let ultimoTs = null;
  let particelle = [];
  let trema = 0, rimbalzo = 0, lampo = 0, festaT = 0;
  let sfondo = null;
  const nuvole = Array.from({ length: 6 }, (_, i) => ({
    x: i / 6, y: 0.06 + (i % 3) * 0.09 + i * 0.012, s: 0.8 + (i % 4) * 0.25, v: 0.004 + (i % 3) * 0.003,
  }));

  // ---------- immagini ----------
  const immagini = {};
  for (const nome of Object.keys(SPRITE)) {
    const voce = { stato: 'carica', img: null };
    immagini[nome] = voce;
    try {
      const img = ImmagineCtor ? new ImmagineCtor() : null;
      if (img) {
        voce.img = img;
        img.onload = () => { voce.stato = 'ok'; if (partita) adattaProporzioni(); };
        img.onerror = () => { voce.stato = 'errore'; };
        img.src = SPRITE[nome].src;
      } else {
        voce.stato = 'errore';
      }
    } catch (e) { voce.stato = 'errore'; }
  }
  function proporzione(nome) {
    const v = immagini[nome];
    if (v.stato === 'ok' && v.img) {
      const w = v.img.naturalWidth || v.img.width, h = v.img.naturalHeight || v.img.height;
      if (w > 0 && h > 0) return w / h;
    }
    return SPRITE[nome].aspect;
  }

  // ---------- audio ----------
  try { if (nav && nav.audioSession) nav.audioSession.type = 'playback'; } catch (e) { /* niente */ }
  const audio = (() => {
    let ac = null, master = null;
    let attivo = leggi('audio') !== '0';
    const sblocca = () => {
      try {
        if (!ac) {
          const C = win.AudioContext || win.webkitAudioContext;
          if (!C) return;
          ac = new C();
          master = ac.createGain();
          master.gain.value = 0.55;
          master.connect(ac.destination);
        }
        if (ac.state === 'suspended' || ac.state === 'interrupted') {
          const p = ac.resume();
          if (p && p.catch) p.catch(() => {});
        }
      } catch (e) { ac = null; }
    };
    const nota = (freq, t0, dur, tipo, vol, verso) => {
      if (!attivo || !ac) return;
      try {
        const ora = ac.currentTime + t0;
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = tipo || 'sine';
        o.frequency.setValueAtTime(freq, ora);
        if (verso) o.frequency.exponentialRampToValueAtTime(verso, ora + dur);
        g.gain.setValueAtTime(0.0001, ora);
        g.gain.exponentialRampToValueAtTime(vol || 0.3, ora + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, ora + dur);
        o.connect(g);
        g.connect(master);
        o.start(ora);
        o.stop(ora + dur + 0.05);
      } catch (e) { /* niente */ }
    };
    const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const suoni = {
      click: () => nota(660, 0, 0.08, 'triangle', 0.25),
      presa: (combo) => {
        const i = (combo || 0) % PENTA.length;
        nota(PENTA[i], 0, 0.14, 'triangle', 0.32);
        nota(PENTA[i] * 1.5, 0.07, 0.2, 'sine', 0.22);
      },
      cattivo: () => {
        nota(300, 0, 0.35, 'sawtooth', 0.22, 90);
        nota(180, 0.05, 0.3, 'square', 0.14, 60);
      },
      lancio: () => nota(220, 0, 0.18, 'sine', 0.18, 330),
      salto: (doppio) => (doppio ? nota(520, 0, 0.16, 'triangle', 0.26, 980) : nota(330, 0, 0.14, 'sine', 0.26, 640)),
      festa: () => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => nota(f, i * 0.09, 0.22, 'triangle', 0.3)),
      fuga: () => {
        [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => nota(f, i * 0.09, 0.28, 'triangle', 0.3));
        nota(700, 0.1, 0.9, 'sine', 0.18, 1800);
      },
      rientro: () => nota(500, 0, 0.2, 'sine', 0.15, 250),
      conta: (n) => { const f = [392, 494, 587][((n || 1) - 1) % 3]; nota(f, 0, 0.3, 'triangle', 0.34); nota(f * 2, 0.02, 0.2, 'sine', 0.16); },
      stella: () => { nota(880, 0, 0.14, 'square', 0.22, 1320); [1046.5, 1318.5, 1568].forEach((f, i) => nota(f, 0.08 + i * 0.07, 0.4, 'triangle', 0.3)); },
      preso: () => { nota(420, 0, 0.45, 'sawtooth', 0.22, 110); nota(210, 0.08, 0.4, 'square', 0.12, 80); },
      gameover: () => [523.25, 440, 349.23, 261.63].forEach((f, i) => nota(f, i * 0.18, 0.3, 'triangle', 0.28)),
    };
    return {
      get attivo() { return attivo; },
      sblocca,
      imposta(v) { attivo = !!v; scrivi('audio', attivo ? '1' : '0'); if (attivo) { sblocca(); suoni.click(); } },
      suona(nome, arg) { if (attivo && suoni[nome]) suoni[nome](arg); },
      sospendi() { try { if (ac && ac.suspend) { const p = ac.suspend(); if (p && p.catch) p.catch(() => {}); } } catch (e) { /* niente */ } },
    };
  })();

  // ---------- helper di disegno ----------
  const rrect = (c, x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  };
  const tratto = (c, spessore) => { c.lineWidth = spessore; c.strokeStyle = CONTORNO; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); };
  // Riempie e contorna il path corrente.
  function pennello(c, fill, spessore) { c.fillStyle = fill; c.fill(); tratto(c, spessore); }
  function percorsoStella(c, x, y, R, r, rot) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = rot + (Math.PI / 5) * i - Math.PI / 2;
      const rr = i % 2 ? r : R;
      const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr;
      if (i) c.lineTo(px, py); else c.moveTo(px, py);
    }
    c.closePath();
  }
  function percorsoCuore(c, x, y, s) {
    c.beginPath();
    c.moveTo(x, y + s * 0.9);
    c.bezierCurveTo(x - s * 1.5, y + s * 0.05, x - s * 0.9, y - s * 0.95, x, y - s * 0.35);
    c.bezierCurveTo(x + s * 0.9, y - s * 0.95, x + s * 1.5, y + s * 0.05, x, y + s * 0.9);
    c.closePath();
  }
  function faccia(c, x, y, s, felice) {
    for (const dx of [-0.32, 0.32]) {
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(x + dx * s, y - 0.08 * s, 0.17 * s, 0, 6.2832); c.fill();
      c.fillStyle = CONTORNO;
      c.beginPath(); c.arc(x + dx * s + (felice ? 0 : -dx * 0.12 * s), y - 0.05 * s, 0.085 * s, 0, 6.2832); c.fill();
    }
    c.lineWidth = s * 0.07; c.strokeStyle = CONTORNO; c.lineCap = 'round';
    c.beginPath();
    if (felice) {
      c.arc(x, y + 0.12 * s, 0.26 * s, 0.15 * Math.PI, 0.85 * Math.PI);
    } else {
      c.arc(x, y + 0.52 * s, 0.24 * s, 1.15 * Math.PI, 1.85 * Math.PI);
      c.moveTo(x - 0.55 * s, y - 0.4 * s); c.lineTo(x - 0.15 * s, y - 0.25 * s);
      c.moveTo(x + 0.55 * s, y - 0.4 * s); c.lineTo(x + 0.15 * s, y - 0.25 * s);
    }
    c.stroke();
  }
  function testo(c, str, x, y, dim, colore, allinea) {
    c.font = 'bold ' + Math.round(dim) + 'px ' + FONT;
    c.textAlign = allinea || 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = Math.max(3, dim * 0.16);
    c.strokeStyle = CONTORNO;
    c.strokeText(str, x, y);
    c.fillStyle = colore || '#fff';
    c.fillText(str, x, y);
  }

  // ---------- oggetti pre-renderizzati (stile pastello con contorno scuro) ----------
  const disegniOggetto = {
    stella(c) {
      percorsoStella(c, 0, 2, 46, 21, 0); pennello(c, '#ffd23f', 6);
      percorsoStella(c, -6, -6, 22, 10, 0); c.fillStyle = 'rgba(255,255,255,0.45)'; c.fill();
      faccia(c, 0, 6, 34, true);
    },
    cuore(c) {
      percorsoCuore(c, 0, -2, 40); pennello(c, '#ff5c8a', 6);
      c.beginPath(); c.ellipse(-20, -22, 9, 5, -0.6, 0, 6.2832); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
      faccia(c, 0, 0, 34, true);
    },
    fragola(c) {
      c.beginPath();
      c.moveTo(0, 46); c.bezierCurveTo(-52, 14, -46, -30, -18, -32); c.lineTo(18, -32); c.bezierCurveTo(46, -30, 52, 14, 0, 46);
      c.closePath(); pennello(c, '#ff4d5e', 6);
      c.fillStyle = '#ffe27a';
      for (const [sx, sy] of [[-26, -12], [26, -12], [-30, 10], [30, 10], [-12, 28], [12, 28], [0, -20]]) {
        c.beginPath(); c.ellipse(sx, sy, 2.6, 4, 0, 0, 6.2832); c.fill();
      }
      c.beginPath();
      c.moveTo(0, -30); c.lineTo(-24, -42); c.lineTo(-12, -34); c.lineTo(-10, -50); c.lineTo(0, -38);
      c.lineTo(10, -50); c.lineTo(12, -34); c.lineTo(24, -42); c.closePath();
      pennello(c, '#5bd16a', 5);
      faccia(c, 0, 4, 32, true);
    },
    caramella(c) {
      c.beginPath(); c.moveTo(-26, 0); c.lineTo(-52, -20); c.lineTo(-52, 20); c.closePath(); pennello(c, '#5ee6c4', 5);
      c.beginPath(); c.moveTo(26, 0); c.lineTo(52, -20); c.lineTo(52, 20); c.closePath(); pennello(c, '#5ee6c4', 5);
      c.beginPath(); c.arc(0, 0, 30, 0, 6.2832); pennello(c, '#ff9ff3', 6);
      c.save(); c.beginPath(); c.arc(0, 0, 28, 0, 6.2832); c.clip();
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 7;
      for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 16 - 20, -34); c.lineTo(i * 16 + 20, 34); c.stroke(); }
      c.restore();
      faccia(c, 0, 0, 30, true);
    },
    fulmine(c) {
      c.beginPath();
      c.moveTo(8, -48); c.lineTo(-30, 6); c.lineTo(-4, 6); c.lineTo(-14, 48); c.lineTo(32, -10); c.lineTo(6, -10); c.closePath();
      pennello(c, '#5a3fc0', 6);
      faccia(c, 0, 0, 24, false);
    },
    fango(c) {
      c.beginPath();
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * 6.2832;
        const r = 34 + (i % 2 ? 14 : 0) + Math.sin(a * 3) * 4;
        const px = Math.cos(a) * r, py = Math.sin(a) * r * 0.9;
        if (i) c.lineTo(px, py); else c.moveTo(px, py);
      }
      c.closePath(); pennello(c, '#7a4a2e', 6);
      c.beginPath(); c.ellipse(-14, -16, 9, 5, -0.5, 0, 6.2832); c.fillStyle = 'rgba(255,255,255,0.25)'; c.fill();
      faccia(c, 0, 2, 30, false);
    },
  };
  const spriteOggetti = {};
  function preparaOggetti() {
    for (const tipo of Object.keys(disegniOggetto)) {
      try {
        const off = doc.createElement('canvas');
        off.width = DIM_SPRITE; off.height = DIM_SPRITE;
        const c = off.getContext('2d');
        c.translate(DIM_SPRITE / 2, DIM_SPRITE / 2);
        c.scale(DIM_SPRITE / 124, DIM_SPRITE / 124);
        disegniOggetto[tipo](c);
        spriteOggetti[tipo] = off;
      } catch (e) { spriteOggetti[tipo] = null; }
    }
  }

  // ---------- sfondo: cielo pastello, nuvole, prato ----------
  function pittaSfondo(c, w, h) {
    const cielo = c.createLinearGradient(0, 0, 0, h);
    cielo.addColorStop(0, '#79c9ff');
    cielo.addColorStop(0.65, '#cdeeff');
    cielo.addColorStop(1, '#fff3cf');
    c.fillStyle = cielo; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255, 238, 150, 0.35)'; c.beginPath(); c.arc(w * 0.86, h * 0.16, Math.min(w, h) * 0.17, 0, 6.2832); c.fill();
    c.fillStyle = '#ffe27a'; c.beginPath(); c.arc(w * 0.86, h * 0.16, Math.min(w, h) * 0.1, 0, 6.2832); c.fill();
    const base = h * 0.86;
    c.fillStyle = '#a8e08a';
    c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w + 10; x += 10) c.lineTo(x, base - h * 0.05 - Math.sin(x / w * 5 + 1) * h * 0.025);
    c.lineTo(w, h); c.closePath(); c.fill();
    const prato = c.createLinearGradient(0, h * 0.88, 0, h);
    prato.addColorStop(0, '#7fd45a'); prato.addColorStop(1, '#4fb840');
    c.fillStyle = prato;
    c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w + 10; x += 10) c.lineTo(x, h * 0.9 + Math.sin(x / w * 9) * h * 0.008);
    c.lineTo(w, h); c.closePath(); c.fill();
    const fiori = ['#ff8fb1', '#ffd23f', '#fff', '#b48cff'];
    for (let i = 0; i < 26; i++) {
      const fx = ((i * 0.6180339) % 1) * w;
      const fy = h * (0.93 + ((i * 0.37) % 1) * 0.06);
      const fr = Math.max(3, Math.min(w, h) * 0.008);
      c.fillStyle = fiori[i % 4]; c.beginPath(); c.arc(fx, fy, fr, 0, 6.2832); c.fill();
      c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(fx, fy, fr * 0.4, 0, 6.2832); c.fill();
    }
  }
  function preparaSfondo() {
    try {
      const off = doc.createElement('canvas');
      off.width = Math.max(1, Math.round(W * dpr)); off.height = Math.max(1, Math.round(H * dpr));
      const c = off.getContext('2d');
      c.scale(dpr, dpr);
      pittaSfondo(c, W, H);
      sfondo = off;
    } catch (e) { sfondo = null; }
  }
  function disegnaSfondo() {
    if (sfondo) ctx.drawImage(sfondo, 0, 0, W, H); else pittaSfondo(ctx, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const n of nuvole) {
      const x = ((n.x + tempo * n.v) % 1.3) * (W + 200) - 100;
      const y = n.y * H, s = Math.min(W, H) * 0.06 * n.s;
      ctx.beginPath();
      ctx.arc(x, y, s, 0, 6.2832); ctx.arc(x + s * 1.1, y - s * 0.4, s * 1.2, 0, 6.2832); ctx.arc(x + s * 2.3, y, s * 0.95, 0, 6.2832);
      ctx.fill();
    }
  }

  // ---------- icone (disegnate, niente testo) ----------
  const icone = {
    casa(c, x, y, s) {
      c.beginPath(); c.moveTo(x - s * 0.5, y - s * 0.02); c.lineTo(x, y - s * 0.48); c.lineTo(x + s * 0.5, y - s * 0.02); c.closePath();
      pennello(c, '#ff6b6b', s * 0.07);
      rrect(c, x - s * 0.34, y - s * 0.04, s * 0.68, s * 0.48, s * 0.04); pennello(c, '#fff1c9', s * 0.07);
      rrect(c, x - s * 0.1, y + s * 0.15, s * 0.2, s * 0.29, s * 0.03); pennello(c, '#8a5a3c', s * 0.05);
    },
    pausa(c, x, y, s) {
      for (const dx of [-0.2, 0.2]) { rrect(c, x + dx * s - s * 0.1, y - s * 0.3, s * 0.2, s * 0.6, s * 0.06); pennello(c, '#fff', s * 0.07); }
    },
    play(c, x, y, s) {
      c.beginPath(); c.moveTo(x - s * 0.22, y - s * 0.34); c.lineTo(x + s * 0.34, y); c.lineTo(x - s * 0.22, y + s * 0.34); c.closePath();
      pennello(c, '#fff', s * 0.07);
    },
    audio(c, x, y, s, acceso) {
      c.beginPath(); c.moveTo(x - s * 0.34, y - s * 0.12); c.lineTo(x - s * 0.18, y - s * 0.12); c.lineTo(x + s * 0.02, y - s * 0.32);
      c.lineTo(x + s * 0.02, y + s * 0.32); c.lineTo(x - s * 0.18, y + s * 0.12); c.lineTo(x - s * 0.34, y + s * 0.12); c.closePath();
      pennello(c, '#fff', s * 0.06);
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.07; c.lineCap = 'round';
      if (acceso) {
        c.beginPath(); c.arc(x + s * 0.02, y, s * 0.2, -0.9, 0.9); c.stroke();
        c.beginPath(); c.arc(x + s * 0.02, y, s * 0.36, -0.9, 0.9); c.stroke();
      } else {
        c.strokeStyle = '#ff4d4d'; c.lineWidth = s * 0.1;
        c.beginPath(); c.moveTo(x - s * 0.36, y - s * 0.38); c.lineTo(x + s * 0.4, y + s * 0.38); c.stroke();
      }
    },
    rigioca(c, x, y, s) {
      c.strokeStyle = CONTORNO; c.lineWidth = s * 0.26; c.lineCap = 'round';
      c.beginPath(); c.arc(x, y, s * 0.3, -1.2, 4.0); c.stroke();
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.14;
      c.beginPath(); c.arc(x, y, s * 0.3, -1.2, 4.0); c.stroke();
      c.beginPath(); c.moveTo(x + s * 0.12, y - s * 0.46); c.lineTo(x + s * 0.34, y - s * 0.22); c.lineTo(x + s * 0.02, y - s * 0.16); c.closePath();
      pennello(c, '#fff', s * 0.07);
    },
    arcobaleno(c, x, y, s) {
      const col = ['#ff5c5c', '#ffb23c', '#ffe23c', '#5bd16a', '#4da6ff', '#a56bff'];
      c.lineCap = 'butt';
      for (let i = 0; i < col.length; i++) {
        c.strokeStyle = col[i]; c.lineWidth = s * 0.09;
        c.beginPath(); c.arc(x, y + s * 0.22, s * (0.46 - i * 0.075), Math.PI, 0); c.stroke();
      }
      c.fillStyle = '#fff';
      for (const dx of [-0.46, 0.46]) {
        c.beginPath(); c.arc(x + dx * s, y + s * 0.26, s * 0.12, 0, 6.2832); c.arc(x + dx * s * 0.8, y + s * 0.22, s * 0.14, 0, 6.2832); c.fill();
      }
    },
    stella(c, x, y, s) { percorsoStella(c, x, y, s * 0.46, s * 0.21, 0); pennello(c, '#ffd23f', s * 0.07); },
    cuore(c, x, y, s, pieno) {
      percorsoCuore(c, x, y, s * 0.4);
      pennello(c, pieno ? '#ff5c8a' : 'rgba(255,255,255,0.45)', s * 0.07);
    },
    bandiera(c, x, y, s) {
      c.strokeStyle = CONTORNO; c.lineWidth = s * 0.1; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - s * 0.3, y + s * 0.42); c.lineTo(x - s * 0.3, y - s * 0.42); c.stroke();
      c.beginPath(); c.moveTo(x - s * 0.3, y - s * 0.42); c.lineTo(x + s * 0.36, y - s * 0.22); c.lineTo(x - s * 0.3, y - s * 0.02); c.closePath();
      pennello(c, '#ff5c8a', s * 0.07);
    },
    coppa(c, x, y, s) {
      c.strokeStyle = CONTORNO; c.lineWidth = s * 0.06; c.lineJoin = 'round';
      for (const dx of [-1, 1]) { c.beginPath(); c.arc(x + dx * s * 0.28, y - s * 0.12, s * 0.16, 0, 6.2832); c.stroke(); }
      c.beginPath(); c.moveTo(x - s * 0.3, y - s * 0.38); c.lineTo(x + s * 0.3, y - s * 0.38); c.lineTo(x + s * 0.24, y + s * 0.02);
      c.quadraticCurveTo(x, y + s * 0.26, x - s * 0.24, y + s * 0.02); c.closePath(); pennello(c, '#ffd23f', s * 0.06);
      rrect(c, x - s * 0.05, y + s * 0.12, s * 0.1, s * 0.16, s * 0.02); pennello(c, '#ffb000', s * 0.05);
      rrect(c, x - s * 0.2, y + s * 0.26, s * 0.4, s * 0.12, s * 0.04); pennello(c, '#ffb000', s * 0.05);
    },
  };

  function bottone(c, r, colore, icona, arg) {
    c.save();
    c.translate(r.x, r.y);
    rrect(c, 0, 5, r.w, r.h, Math.min(r.w, r.h) * 0.28); c.fillStyle = 'rgba(0,0,0,0.22)'; c.fill();
    rrect(c, 0, 0, r.w, r.h, Math.min(r.w, r.h) * 0.28); c.fillStyle = colore; c.fill(); tratto(c, Math.max(3, Math.min(r.w, r.h) * 0.045));
    rrect(c, r.w * 0.08, r.h * 0.07, r.w * 0.84, r.h * 0.26, r.h * 0.12); c.fillStyle = 'rgba(255,255,255,0.28)'; c.fill();
    if (icona) icone[icona](c, r.w / 2, r.h / 2, Math.min(r.w, r.h) * 0.62, arg);
    c.restore();
  }

  // ---------- layout (zone di tocco: bottoni sempre >= 64 px) ----------
  const misura = () => limita(Math.min(W, H) * 0.1, 64, 92);

  // ---------- Scappa!: disegno e input in corsa.js, regole in logica-corsa.js ----------
  const corsa = creaCorsa({
    ctx, audio, icone, spriteOggetti, disegnaSprite, rrect, pennello, tratto, percorsoStella, testo, limita, proporzione,
    immagine: (nome) => immagini[nome],
    dim: () => ({ W, H, s: H / L.ALTEZZA, S: misura(), ins }),
    fx: {
      scintille: (x, y, n, col) => scintille(x, y, n, col),
      coriandoli: (x, y, n, larg) => coriandoli(x, y, n, larg),
      rimbalza: () => { rimbalzo = 0.4; },
      festa: () => { festaT = 1.2; },
      scuoti: (forte) => { trema = 0.6; if (forte) lampo = 0.25; },
      trema: () => trema,
      lampo: () => lampo,
      festaT: () => festaT,
      disegnaParticelle: () => disegnaParticelle(),
    },
  });

  // ---------- 1, 2, 3 stella: disegno e ciclo in stella.js, regole in logica-stella.js ----------
  const parla = (t) => {
    try {
      const ss = win.speechSynthesis;
      if (!audio.attivo || !ss || typeof win.SpeechSynthesisUtterance !== 'function') return;
      const u = new win.SpeechSynthesisUtterance(t);
      u.lang = 'it-IT'; u.rate = 0.9; u.volume = 0.9;
      ss.cancel(); ss.speak(u);
    } catch (e) { /* facoltativo: se manca, resta il suono */ }
  };
  const taci = () => { try { if (win.speechSynthesis) win.speechSynthesis.cancel(); } catch (e) { /* niente */ } };
  const stella = creaStella({
    ctx, audio, icone, disegnaSprite, rrect, pennello, tratto, percorsoStella, testo, limita, proporzione,
    immagine: (nome) => immagini[nome],
    dim: () => ({ W, H, s: H / L.ALTEZZA, S: misura(), ins }),
    marionetta: corsa.marionetta,
    creaCanvas: (w, h) => { const c = doc.createElement('canvas'); c.width = w; c.height = h; return c; },
    parla, taci,
    fx: {
      scintille: (x, y, n, col) => scintille(x, y, n, col),
      coriandoli: (x, y, n, larg) => coriandoli(x, y, n, larg),
      rimbalza: () => { rimbalzo = 0.4; },
      festa: () => { festaT = 1.2; },
      scuoti: (forte) => { trema = 0.6; if (forte) lampo = 0.25; },
      trema: () => trema,
      lampo: () => lampo,
      festaT: () => festaT,
      disegnaParticelle: () => disegnaParticelle(),
    },
  });

  // ---------- In due (online a due): regole e rete in due.js, schermate in schermate-due.js ----------
  const misureDue = () => { const s = scala(); const [mb, ma] = margini(); return { w: W / s, mb, ma }; };
  const due = creaDue({
    rete: amb.rete || creaRetePeer(win, doc),
    rng,
    online: amb.online || (() => nav.onLine !== false),
    proporzione,
    misure: misureDue,
    corsa,
    stella,
    suHome: () => vaiACasa(),
  });
  const schermateDue = creaSchermateDue({ ctx, icone, testo, bottone, rrect, tratto, disegnaSprite, disegnaSagoma, proporzione });
  function layoutDueCompleto() {
    return layoutDue(due.stato.fase, { W, H, ins, S: misura(), ruolo: due.stato.ruolo, pausa: due.stato.pausaLocale });
  }
  function layout() {
    const S = misura();
    const out = {};
    const verticale = H >= W;
    if (schermata === 'home') {
      out.audio = { x: W - ins.r - 12 - S, y: ins.t + 12, w: S, h: S };
      let bw, bh;
      const r = [];
      if (verticale) {
        // 2 + 2 + 1: lascia in basso lo spazio per i due personaggi decorativi
        const gap = Math.max(12, W * 0.035);
        bw = Math.min((W * 0.9 - gap) / 2, 230);
        bh = limita(H * 0.17, 90, 190);
        const y0 = Math.min(H * 0.25, H - 16 - ins.b - (3 * bh + 2 * gap));
        const x0 = (W - 2 * bw - gap) / 2;
        for (let i = 0; i < 4; i++) r.push({ x: x0 + (i % 2) * (bw + gap), y: y0 + Math.floor(i / 2) * (bh + gap), w: bw, h: bh });
        r.push({ x: (W - bw) / 2, y: y0 + 2 * (bh + gap), w: bw, h: bh });
      } else {
        const gap = Math.max(10, W * 0.015);
        bw = Math.min((W * 0.94 - 4 * gap) / 5, 230); bh = limita(H * 0.46, 120, 300);
        const x0 = (W - 5 * bw - 4 * gap) / 2;
        for (let i = 0; i < 5; i++) r.push({ x: x0 + i * (bw + gap), y: H * 0.36, w: bw, h: bh });
      }
      [out.facile, out.sfida, out.scappa, out.stella, out.due] = r;
    } else if (schermata === 'scelta') {
      out.casa = { x: ins.l + 12, y: ins.t + 12, w: S, h: S };
      const y0 = ins.t + S + 24, hh = H - y0 - ins.b - 20;
      if (verticale) {
        const cw = Math.min(W * 0.8, 440), ch = Math.max(100, (hh - 20) / 2);
        out.pa = { x: (W - cw) / 2, y: y0, w: cw, h: ch };
        out.pb = { x: (W - cw) / 2, y: y0 + ch + 20, w: cw, h: ch };
      } else {
        const gap = 24, cw = Math.min((W - gap - 60) / 2, 480), ch = Math.max(100, Math.min(hh + S / 2, 640));
        const yy = ins.t + 12;
        out.pa = { x: W / 2 - gap / 2 - cw, y: yy + S + 12, w: cw, h: Math.max(100, H - yy - S - 12 - ins.b - 16) };
        out.pb = { x: W / 2 + gap / 2, y: yy + S + 12, w: cw, h: out.pa.h };
        void ch;
      }
    } else if (schermata === 'livello') {
      out.casa = { x: ins.l + 12, y: ins.t + 12, w: S, h: S };
      const y0 = ins.t + S + 24, hh = H - y0 - ins.b - 20;
      if (verticale) {
        const cw = Math.min(W * 0.8, 440), ch = Math.max(100, (hh - 20) / 2);
        out.corsaFacile = { x: (W - cw) / 2, y: y0, w: cw, h: ch };
        out.corsaSfida = { x: (W - cw) / 2, y: y0 + ch + 20, w: cw, h: ch };
      } else {
        const gap = 24, cw = Math.min((W - gap - 60) / 2, 480);
        const yy = ins.t + 12 + S + 12, ch = Math.max(100, H - yy - ins.b - 16);
        out.corsaFacile = { x: W / 2 - gap / 2 - cw, y: yy, w: cw, h: ch };
        out.corsaSfida = { x: W / 2 + gap / 2, y: yy, w: cw, h: ch };
      }
    } else if (schermata === 'partita') {
      out.casa = { x: ins.l + 12, y: ins.t + 12, w: S, h: S };
      if (!pausa) out.pausa = { x: ins.l + 24 + S, y: ins.t + 12, w: S, h: S };
      if (pausa) {
        const B = limita(Math.min(W, H) * 0.28, 110, 190), gap = 24;
        out.continua = { x: W / 2 - B - gap / 2, y: H / 2 - B / 2, w: B, h: B };
        out.casaPausa = { x: W / 2 + gap / 2, y: H / 2 - B / 2, w: B, h: B };
      }
    } else if (schermata === 'fine') {
      const B = limita(Math.min(W, H) * 0.25, 100, 170), gap = 28;
      const y = verticale ? H * 0.62 : H * 0.6;
      out.rigioca = { x: W / 2 - B - gap / 2, y, w: B, h: B };
      out.casaFine = { x: W / 2 + gap / 2, y, w: B, h: B };
    } else if (schermata === 'due') {
      Object.assign(out, layoutDueCompleto().b);
    }
    return out;
  }
  function trovaBottone(x, y) {
    const l = layout();
    const m = 6;
    for (const k of Object.keys(l)) {
      const r = l[k];
      if (x >= r.x - m && x <= r.x + r.w + m && y >= r.y - m && y <= r.y + r.h + m) return k;
    }
    return null;
  }

  // ---------- partita ----------
  const scala = () => H / L.ALTEZZA;
  const margini = () => { const s = scala(); return [14 + ins.b / s, (ins.t + misura() + 22) / s]; };
  function adattaProporzioni() {
    if (!partita) return;
    const [mb, ma] = margini();
    L.impostaProporzioni(partita, proporzione(personaggio), proporzione('cattivo'), mb, ma);
  }
  function iniziaPartita(mod) {
    modalita = mod;
    const s = scala(), [mb, ma] = margini();
    partita = L.creaStato({
      modalita: mod, w: W / s, aspectPg: proporzione(personaggio), aspectCattivo: proporzione('cattivo'),
      margineBasso: mb, margineAlto: ma,
    });
    particelle = []; trema = 0; rimbalzo = 0; lampo = 0; festaT = 0;
    pausa = false; fine = null; fineTimer = 0; puntatore = null;
    schermata = 'partita';
  }
  function iniziaCorsa(livello) {
    livelloCorsa = livello;
    corsa.inizia(livello, personaggio);
    partita = null;
    particelle = []; trema = 0; rimbalzo = 0; lampo = 0; festaT = 0;
    pausa = false; fine = null; fineTimer = 0; puntatore = null;
    schermata = 'partita';
  }
  function iniziaStella(livello) {
    livelloStella = livello;
    stella.inizia(livello, personaggio, { rng });
    partita = null; ditiStella = new Set();
    particelle = []; trema = 0; rimbalzo = 0; lampo = 0; festaT = 0;
    pausa = false; fine = null; fineTimer = 0; puntatore = null;
    schermata = 'partita';
  }
  function vaiACasa() {
    due.esci();
    ditiStella = new Set(); stella.ferma();
    schermata = 'home'; partita = null; corsa.ferma(); pausa = false; fine = null; particelle = []; puntatore = null;
  }
  function coriandoli(x, y, n, larghezza) {
    for (let i = 0; i < n; i++) {
      particelle.push({
        tipo: 'c', x: x + (casuale() - 0.5) * (larghezza || 0), y,
        vx: (casuale() - 0.5) * 500, vy: -200 - casuale() * 450,
        rot: casuale() * 6, vrot: (casuale() - 0.5) * 12,
        vita: 0, max: 2 + casuale() * 1.5, r: 9 + casuale() * 9, col: COLORI_FESTA[(casuale() * COLORI_FESTA.length) | 0],
      });
    }
  }
  function scintille(x, y, n, col) {
    for (let i = 0; i < n; i++) {
      const a = casuale() * 6.2832, v = 120 + casuale() * 260;
      particelle.push({ tipo: 's', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: 0, vrot: 0, vita: 0, max: 0.5 + casuale() * 0.4, r: 6 + casuale() * 8, col });
    }
  }
  function numero(x, y, str) {
    particelle.push({ tipo: 't', x, y, vx: 0, vy: -160, rot: 0, vrot: 0, vita: 0, max: 0.9, r: 0, col: '#fff', testo: str });
  }
  function gestisciEventi(eventi) {
    for (const e of eventi) {
      switch (e.tipo) {
        case 'presa':
          audio.suona('presa', e.combo);
          scintille(e.x, e.y, 10, '#ffd23f');
          numero(partita.pg.x, partita.pg.y - 10, '+' + e.punti);
          rimbalzo = 0.4;
          break;
        case 'cattivo':
          audio.suona('cattivo');
          scintille(e.x, e.y, 8, '#8b6fcf');
          trema = 0.6; lampo = 0.25;
          break;
        case 'lancio': audio.suona('lancio'); break;
        case 'festa':
          audio.suona('festa');
          coriandoli(partita.w / 2, partita.h * 0.2, 70, partita.w * 0.8);
          festaT = 1.2;
          break;
        case 'fuga':
          audio.suona('fuga');
          coriandoli(partita.w / 2, partita.h * 0.15, 160, partita.w);
          coriandoli(partita.w / 2, partita.h * 0.5, 80, partita.w);
          festaT = 2.2;
          break;
        case 'rientro': audio.suona('rientro'); break;
        case 'gameover': audio.suona('gameover'); break;
        default: break;
      }
    }
  }
  function aggiornaParticelle(dt) {
    for (const p of particelle) {
      p.vita += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.tipo === 'c') { p.vy += 700 * dt; p.vx *= 0.995; p.rot += p.vrot * dt; }
      if (p.tipo === 's') { p.vx *= 0.94; p.vy *= 0.94; }
    }
    particelle = particelle.filter((p) => p.vita < p.max);
    if (particelle.length > 600) particelle.splice(0, particelle.length - 600);
  }

  // ---------- input ----------
  let puntatore = null; // id del puntatore che trascina il personaggio
  function eseguiBottone(id) {
    audio.suona('click');
    switch (id) {
      case 'audio': audio.imposta(!audio.attivo); break;
      case 'facile': gioco = 'acchiappa'; modalita = 'facile'; schermata = 'scelta'; break;
      case 'sfida': gioco = 'acchiappa'; modalita = 'sfida'; schermata = 'scelta'; break;
      case 'scappa': gioco = 'corsa'; schermata = 'scelta'; break;
      case 'stella': gioco = 'stella'; schermata = 'scelta'; break;
      case 'due': due.esci(); schermata = 'due'; puntatore = null; break;
      case 'pa': case 'pb':
        personaggio = id === 'pa' ? 'a' : 'b';
        if (gioco === 'corsa' || gioco === 'stella') schermata = 'livello'; else iniziaPartita(modalita);
        break;
      case 'corsaFacile': if (gioco === 'stella') iniziaStella('facile'); else iniziaCorsa('facile'); break;
      case 'corsaSfida': if (gioco === 'stella') iniziaStella('sfida'); else iniziaCorsa('sfida'); break;
      case 'casa': case 'casaPausa': case 'casaFine': vaiACasa(); break;
      case 'pausa': if (schermata === 'due') due.sospendi(); else { pausa = true; fermaDita(); } break;
      case 'continua': if (schermata === 'due') due.riprendi(); else pausa = false; break;
      case 'rigioca': if (gioco === 'corsa') iniziaCorsa(livelloCorsa); else if (gioco === 'stella') iniziaStella(livelloStella); else iniziaPartita(modalita); break;
      default: if (schermata === 'due' && id.startsWith('d_')) due.premi(id); break;
    }
  }
  function fermaDita() { ditiStella.clear(); stella.tieni(false); if (schermata === 'due') due.tieni(false); taci(); }
  const mira = (x) => {
    if (schermata === 'due') due.mira(x / scala());
    else if (partita) L.impostaMira(partita, x / scala());
  };
  function giu(id, x, y) {
    audio.sblocca();
    const b = trovaBottone(x, y);
    if (b) { eseguiBottone(b); return; } // il puntatore resta "nessuno": ignorato fino al rilascio
    if (schermata === 'due') {
      const sd = due.stato;
      if (sd.fase === 'partita' && !sd.pausaLocale && !sd.pausaRemota) {
        if (sd.gioco === 'corsa') due.tocco();
        else if (sd.gioco === 'stella') { ditiStella.add(id); due.tieni(true); }
        else if (puntatore == null) { puntatore = id; mira(x); }
      }
    } else if (schermata === 'partita' && !pausa) {
      if (gioco === 'corsa') corsa.tocco(); // ogni tocco = un salto (il secondo in aria e' il doppio salto)
      else if (gioco === 'stella') { ditiStella.add(id); stella.tieni(true); }
      else if (puntatore == null) { puntatore = id; mira(x); }
    }
  }
  function muovi(id, x) { if (id === puntatore) mira(x); }
  function su(id) {
    audio.sblocca();
    if (id === puntatore) puntatore = null;
    if (ditiStella.delete(id) && ditiStella.size === 0) { stella.tieni(false); if (schermata === 'due') due.tieni(false); }
  }

  function registraInput() {
    const opz = { passive: false };
    if ('PointerEvent' in win) {
      canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try { if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); } catch (x) { /* niente */ }
        giu(e.pointerId, e.clientX, e.clientY);
      }, opz);
      canvas.addEventListener('pointermove', (e) => { e.preventDefault(); muovi(e.pointerId, e.clientX); }, opz);
      const finePuntatore = (e) => { e.preventDefault(); su(e.pointerId); };
      canvas.addEventListener('pointerup', finePuntatore, opz);
      canvas.addEventListener('pointercancel', finePuntatore, opz);
    } else {
      const tocchi = (e, f) => { for (const t of Array.from(e.changedTouches || [])) f(t); };
      canvas.addEventListener('touchstart', (e) => { e.preventDefault(); tocchi(e, (t) => giu('t' + t.identifier, t.clientX, t.clientY)); }, opz);
      canvas.addEventListener('touchmove', (e) => { e.preventDefault(); tocchi(e, (t) => muovi('t' + t.identifier, t.clientX)); }, opz);
      const fineTocco = (e) => { e.preventDefault(); tocchi(e, (t) => su('t' + t.identifier)); };
      canvas.addEventListener('touchend', fineTocco, opz);
      canvas.addEventListener('touchcancel', fineTocco, opz);
      // mouse, per provare su computer
      let giuMouse = false;
      canvas.addEventListener('mousedown', (e) => { giuMouse = true; giu('m', e.clientX, e.clientY); });
      canvas.addEventListener('mousemove', (e) => { if (giuMouse) muovi('m', e.clientX); });
      win.addEventListener('mouseup', () => { giuMouse = false; su('m'); });
    }
    // Blocchi iOS: zoom a pinch, doppio tap, scroll/rimbalzo, menu contestuale.
    for (const n of ['gesturestart', 'gesturechange', 'gestureend']) doc.addEventListener(n, (e) => e.preventDefault());
    doc.addEventListener('touchmove', (e) => e.preventDefault(), opz);
    doc.addEventListener('contextmenu', (e) => e.preventDefault());
    doc.addEventListener('selectstart', (e) => e.preventDefault());
    doc.addEventListener('dblclick', (e) => e.preventDefault());
    let ultimoTocco = 0;
    doc.addEventListener('touchend', (e) => {
      const ora = e.timeStamp || 0;
      if (ora - ultimoTocco < 350) e.preventDefault();
      ultimoTocco = ora;
    }, opz);
  }

  function pausaAutomatica() {
    fermaDita();
    if (schermata === 'due') due.sospendi();
    if (schermata === 'partita' && gioco === 'stella' && stella.stato() && !stella.finita) pausa = true;
    else if (schermata === 'partita' && gioco === 'corsa' && corsa.stato() && !corsa.finita) pausa = true;
    else if (schermata === 'partita' && partita && !partita.finita) pausa = true;
    audio.sospendi();
  }

  // ---------- misure e ridimensionamento ----------
  function leggiZoneSicure() {
    ins = { t: 0, r: 0, b: 0, l: 0 };
    try {
      const el = doc.getElementById && doc.getElementById('sicuro');
      if (el && win.getComputedStyle) {
        const cs = win.getComputedStyle(el);
        const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
        ins = { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) };
      }
    } catch (e) { /* niente */ }
  }
  function ridimensionaTutto() {
    W = Math.max(1, win.innerWidth || canvas.clientWidth || 360);
    H = Math.max(1, win.innerHeight || canvas.clientHeight || 640);
    dpr = Math.min(2, win.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    leggiZoneSicure();
    preparaSfondo();
    if (partita) {
      const [mb, ma] = margini();
      L.ridimensiona(partita, W / scala(), mb, ma);
    }
    corsa.ridimensiona();
    stella.ridimensiona();
    { const m = misureDue(); due.ridimensiona(m.w, m.mb, m.ma); }
  }

  // ---------- disegno ----------
  // Sagoma scura di uno sprite (canvas fuori schermo + 'source-in': funziona ovunque, a differenza di ctx.filter su Safari).
  const sagomeCache = new Map();
  function disegnaSagoma(nome, x, fondo, w, h) {
    const v = immagini[nome];
    const cw = Math.max(1, Math.round(w)), ch = Math.max(1, Math.round(h));
    let c = null;
    if (v && v.stato === 'ok' && v.img) {
      const chiave = nome + ':' + cw + 'x' + ch;
      c = sagomeCache.get(chiave);
      if (c === undefined) {
        try {
          c = doc.createElement('canvas'); c.width = cw; c.height = ch;
          const g = c.getContext('2d');
          g.drawImage(v.img, 0, 0, cw, ch);
          g.globalCompositeOperation = 'source-in';
          g.fillStyle = '#2a1d3a'; g.fillRect(0, 0, cw, ch);
        } catch (e) { c = null; }
        sagomeCache.set(chiave, c);
      }
    }
    if (c) ctx.drawImage(c, x - w / 2, fondo - h, w, h);
    else { rrect(ctx, x - w / 2, fondo - h, w, h, w * 0.4); ctx.fillStyle = '#2a1d3a'; ctx.fill(); }
  }
  function disegnaSprite(nome, x, fondo, w, h, o) {
    o = o || {};
    ctx.save();
    ctx.translate(x, fondo);
    if (o.rot) ctx.rotate(o.rot);
    ctx.scale(o.sx || 1, o.sy || 1);
    const v = immagini[nome];
    if (v.stato === 'ok' && v.img) {
      ctx.drawImage(v.img, -w / 2, -h, w, h);
    } else {
      // segnaposto: sagoma colorata arrotondata con occhi e bocca
      rrect(ctx, -w / 2, -h, w, h, w * 0.4);
      ctx.fillStyle = SPRITE[nome].colore; ctx.fill(); tratto(ctx, Math.max(3, w * 0.05));
      faccia(ctx, 0, -h * 0.68, w * 0.7, nome !== 'cattivo');
    }
    ctx.restore();
  }
  function disegnaOggetto(o) {
    const sp = spriteOggetti[o.tipo];
    const d = o.r * 2.5;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(Math.sin(o.fase + o.t * o.freq * 0.8) * 0.4);
    if (!o.buono) {
      ctx.fillStyle = 'rgba(90, 40, 140, ' + (0.18 + 0.1 * Math.sin(o.t * 8)) + ')';
      ctx.beginPath(); ctx.arc(0, 0, o.r * 1.35, 0, 6.2832); ctx.fill();
    }
    if (sp) ctx.drawImage(sp, -d / 2, -d / 2, d, d);
    else { ctx.beginPath(); ctx.arc(0, 0, o.r, 0, 6.2832); pennello(ctx, o.buono ? '#ffd23f' : '#7a4a2e', 5); }
    ctx.restore();
  }
  function disegnaParticelle() {
    for (const p of particelle) {
      const a = 1 - p.vita / p.max;
      ctx.globalAlpha = limita(a * 1.5, 0, 1);
      if (p.tipo === 'c') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.col; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      } else if (p.tipo === 's') {
        percorsoStella(ctx, p.x, p.y, p.r * a + 2, (p.r * a + 2) * 0.45, p.vita * 5); ctx.fillStyle = p.col; ctx.fill();
      } else if (p.tipo === 't') {
        testo(ctx, p.testo, p.x, p.y, 64, '#ffe27a');
      }
    }
    ctx.globalAlpha = 1;
  }

  function disegnaPartita() {
    const st = partita;
    const s = scala();
    ctx.save();
    ctx.scale(s, s);
    const c = st.cattivo;
    if (c.stato !== 'fuori') {
      const sq = Math.sin(c.carica * Math.PI * 0.9);
      disegnaSprite('cattivo', c.x, c.y + c.h, c.w, c.h, {
        rot: c.rot + (c.stato === 'cammina' ? Math.sin(c.fase * 8) * 0.05 : 0),
        sx: 1 + 0.25 * sq, sy: 1 - 0.3 * sq,
      });
    }
    for (const o of st.oggetti) disegnaOggetto(o);
    const p = st.pg;
    const tx = trema > 0 ? Math.sin(tempo * 70) * 10 * (trema / 0.6) : 0;
    const rb = rimbalzo > 0 ? Math.sin((1 - rimbalzo / 0.4) * Math.PI) * 0.14 : 0;
    disegnaSprite(personaggio, p.x + tx, p.y + p.h, p.w, p.h, { rot: p.tilt, sx: 1 - rb * 0.5, sy: 1 + rb });
    if (festaT > 0) {
      const k = limita(festaT / 1.2, 0, 1);
      const sc = (1 - k) + 0.4;
      ctx.globalAlpha = Math.min(1, k * 2);
      percorsoStella(ctx, st.w / 2, st.h * 0.42, 150 * sc, 68 * sc, tempo * 2);
      pennello(ctx, '#ffd23f', 10);
      ctx.globalAlpha = 1;
    }
    disegnaParticelle();
    ctx.restore();
    if (lampo > 0) { ctx.fillStyle = 'rgba(255, 60, 60, ' + (lampo * 0.8) + ')'; ctx.fillRect(0, 0, W, H); }
    disegnaHud();
  }

  function disegnaPartitaCorsa() {
    corsa.disegna();
    const l = layout();
    bottone(ctx, l.casa, '#4da6ff', 'casa');
    if (l.pausa) bottone(ctx, l.pausa, '#ffb23c', 'pausa');
    corsa.disegnaHud();
    if (pausa) {
      ctx.fillStyle = 'rgba(30, 20, 60, 0.55)'; ctx.fillRect(0, 0, W, H);
      bottone(ctx, l.continua, '#5bd16a', 'play');
      bottone(ctx, l.casaPausa, '#4da6ff', 'casa');
    }
  }

  function disegnaPartitaStella() {
    stella.disegna();
    const l = layout();
    bottone(ctx, l.casa, '#4da6ff', 'casa');
    if (l.pausa) bottone(ctx, l.pausa, '#ffb23c', 'pausa');
    stella.disegnaHud();
    if (pausa) {
      ctx.fillStyle = 'rgba(30, 20, 60, 0.55)'; ctx.fillRect(0, 0, W, H);
      bottone(ctx, l.continua, '#5bd16a', 'play');
      bottone(ctx, l.casaPausa, '#4da6ff', 'casa');
    }
  }

  function disegnaHud() {
    const st = partita, l = layout(), S = misura();
    bottone(ctx, l.casa, '#4da6ff', 'casa');
    if (l.pausa) bottone(ctx, l.pausa, '#ffb23c', 'pausa');
    if (st.cfg.id === 'sfida') {
      const hs = Math.max(26, S * 0.45);
      const destra = W - ins.r - 16;
      for (let i = 0; i < 3; i++) icone.cuore(ctx, destra - hs * 0.5 - (2 - i) * hs * 1.15, ins.t + 12 + hs * 0.5, hs, i < st.vite);
      const rigaY = ins.t + 12 + hs * 1.2 + hs * 0.6;
      icone.stella(ctx, destra - hs * 0.6, rigaY, hs * 1.2);
      testo(ctx, String(st.punteggio), destra - hs * 1.4, rigaY, hs * 1.1, '#fff', 'right');
      if (st.combo >= 5) {
        const m = L.moltiplicatore(st.combo);
        testo(ctx, 'x' + m, destra - hs * 1.4 - (String(st.punteggio).length * hs * 0.65 + hs * 1.2), rigaY, hs, '#ff9a3c', 'center');
      }
    } else {
      const x0 = ins.l + 36 + S * 2, x1 = W - ins.r - 16 - S * 0.5;
      const bw = limita(x1 - x0, 80, 360), bh = Math.max(22, S * 0.36);
      const bx = x1 - bw, y = ins.t + 12 + S / 2 - bh / 2;
      const f = (st.prese % L.PRESE_FUGA) / L.PRESE_FUGA;
      rrect(ctx, bx, y, bw, bh, bh / 2); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
      if (f > 0) { rrect(ctx, bx, y, Math.max(bh, bw * f), bh, bh / 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); }
      rrect(ctx, bx, y, bw, bh, bh / 2); tratto(ctx, 4);
      icone.stella(ctx, bx + bw, y + bh / 2, bh * 2);
      testo(ctx, String(st.prese), bx + bw / 2, y + bh + bh * 0.8, bh * 1.3, '#fff');
    }
    if (pausa) {
      ctx.fillStyle = 'rgba(30, 20, 60, 0.55)'; ctx.fillRect(0, 0, W, H);
      bottone(ctx, l.continua, '#5bd16a', 'play');
      bottone(ctx, l.casaPausa, '#4da6ff', 'casa');
    }
  }

  function titolo(cx, cy, dim) {
    const righe = H >= W ? ['Acchiappa', 'tutto'] : ['Acchiappa tutto'];
    ctx.font = 'bold ' + Math.round(dim) + 'px ' + FONT;
    let k = 0;
    righe.forEach((str, ri) => {
      const y = cy + (ri - (righe.length - 1) / 2) * dim * 1.05;
      const larg = [];
      let totale = 0;
      for (const ch of str) {
        const w = (ctx.measureText ? ctx.measureText(ch).width : 0) || dim * 0.6;
        larg.push(w); totale += w;
      }
      let x = cx - totale / 2, i = 0;
      for (const ch of str) {
        const bob = Math.sin(tempo * 3 + k * 0.6) * dim * 0.06;
        testo(ctx, ch, x + larg[i] / 2, y + bob, dim, COLORI_FESTA[k % COLORI_FESTA.length], 'center');
        x += larg[i]; i++; if (ch !== ' ') k++;
      }
    });
  }

  // sprite decorativi della Home: mai sopra i bottoni (vedi decorazioniHome in corsa.js)
  function decorazioniHome2() {
    const l = layout();
    return decorazioniHome({ W, H, ins, bottoni: [l.facile, l.sfida, l.scappa, l.stella, l.due, l.audio].filter(Boolean), prop: proporzione });
  }
  function disposizioneFine2() {
    const l = layout();
    const pw = Math.min(W * 0.9, 560);
    const larghezza = (str, dim) => { ctx.font = 'bold ' + Math.round(dim) + 'px ' + FONT; return (ctx.measureText ? ctx.measureText(str).width : 0) || str.length * dim * 0.6; };
    return disposizioneFine({ W, max: pw - 48, record: fine && !fine.nuovo ? fine.record : null, stelle: fine && fine.stelle != null ? fine.stelle : null, larghezza });
  }
  function disegnaHome() {
    disegnaSfondo();
    const l = layout();
    for (const dc of decorazioniHome2()) disegnaSprite(dc.nome, dc.x, dc.fondo, dc.w, dc.h, { sy: 1 + Math.sin(tempo * 2 + (dc.nome === 'b' ? 1.5 : 0)) * 0.015 });
    titolo(W / 2, l.facile.y * 0.5 + ins.t * 0.3, limita(Math.min(W * 0.14, H * 0.1), 36, 96));
    bottone(ctx, l.facile, '#5bd16a', null);
    icone.arcobaleno(ctx, l.facile.x + l.facile.w / 2, l.facile.y + l.facile.h * 0.45, Math.min(l.facile.w, l.facile.h) * 0.85);
    bottone(ctx, l.sfida, '#ff7a59', null);
    icone.stella(ctx, l.sfida.x + l.sfida.w / 2, l.sfida.y + l.sfida.h * 0.4, Math.min(l.sfida.w, l.sfida.h) * 0.62);
    icone.coppa(ctx, l.sfida.x + l.sfida.w / 2 - l.sfida.h * 0.16, l.sfida.y + l.sfida.h * 0.84, l.sfida.h * 0.26);
    testo(ctx, String(record), l.sfida.x + l.sfida.w / 2 + l.sfida.h * 0.0, l.sfida.y + l.sfida.h * 0.84, l.sfida.h * 0.2, '#fff', 'left');
    // Scappa!: il cattivo insegue la protagonista (si capisce dal disegno, niente testo)
    const sc = l.scappa;
    bottone(ctx, sc, '#b48cff', null);
    const hs = Math.min(sc.h * 0.74, sc.w * 0.5);
    const piedi = sc.y + sc.h * 0.9;
    const rimb = Math.abs(Math.sin(tempo * 9)) * hs * 0.05;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(3, hs * 0.04); ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const ly = piedi - hs * (0.25 + i * 0.22), lx = sc.x + sc.w * 0.5 - hs * 0.9 - ((tempo * 60 + i * 17) % 20);
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx - hs * 0.22, ly); ctx.stroke();
    }
    disegnaSprite('cattivo', sc.x + sc.w * 0.5 - hs * 0.42, piedi - rimb, hs * 0.8 * proporzione('cattivo'), hs * 0.8, { rot: 0.15 });
    disegnaSprite('a', sc.x + sc.w * 0.5 + hs * 0.35, piedi - rimb * 1.4, hs * proporzione('a'), hs, { rot: Math.sin(tempo * 9) * 0.04 });
    // 1, 2, 3 stella: il cattivo di spalle (sagoma scura) e una stella
    const sl = l.stella;
    bottone(ctx, sl, '#4dc3c3', null);
    {
      const h2 = Math.min(sl.h * 0.62, sl.w * 0.46), p2 = sl.y + sl.h * 0.9;
      disegnaSagoma('cattivo', sl.x + sl.w * 0.3, p2, h2 * 0.8 * proporzione('cattivo'), h2 * 0.8);
      disegnaSprite('a', sl.x + sl.w * 0.7, p2, h2 * proporzione('a'), h2, {});
      icone.stella(ctx, sl.x + sl.w / 2, sl.y + sl.h * 0.26, Math.min(sl.w, sl.h) * 0.4);
    }
    if (l.due) { bottone(ctx, l.due, '#ff8fb1', null); schermateDue.iconaDue(l.due, tempo); }
    bottone(ctx, l.audio, '#8e7cc3', 'audio', audio.attivo);
  }

  function disegnaLivello() {
    disegnaSfondo();
    const l = layout();
    bottone(ctx, l.casa, '#4da6ff', 'casa');
    const f = l.corsaFacile, c = l.corsaSfida;
    bottone(ctx, f, '#5bd16a', null);
    icone.arcobaleno(ctx, f.x + f.w / 2, f.y + f.h * 0.45, Math.min(f.w, f.h) * 0.85);
    bottone(ctx, c, '#ff7a59', null);
    icone.stella(ctx, c.x + c.w / 2, c.y + c.h * 0.4, Math.min(c.w, c.h) * 0.62);
    icone.coppa(ctx, c.x + c.w / 2 - c.h * 0.16, c.y + c.h * 0.84, c.h * 0.26);
    if (gioco === 'stella') {
      for (const [r, liv] of [[f, 'facile'], [c, 'sfida']]) {
        if (recordStella[liv] > 0) { icone.coppa(ctx, r.x + r.w / 2 - r.h * 0.16, r.y + r.h * 0.84, r.h * 0.26); testo(ctx, recordStella[liv].toFixed(1), r.x + r.w / 2, r.y + r.h * 0.84, r.h * 0.2, '#fff', 'left'); }
      }
    } else testo(ctx, String(recordCorsa), c.x + c.w / 2, c.y + c.h * 0.84, c.h * 0.2, '#fff', 'left');
  }

  function disegnaScelta() {
    disegnaSfondo();
    const l = layout();
    bottone(ctx, l.casa, '#4da6ff', 'casa');
    ['a', 'b'].forEach((id, i) => {
      const r = l['p' + id];
      rrect(ctx, r.x, r.y, r.w, r.h, 36); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill(); tratto(ctx, 5);
      const respiro = 1 + Math.sin(tempo * 2.2 + i * 1.7) * 0.035;
      const asp = proporzione(id);
      let h = r.h * 0.9, w = h * asp;
      if (w > r.w * 0.85) { w = r.w * 0.85; h = w / asp; }
      disegnaSprite(id, r.x + r.w / 2, r.y + r.h * 0.95, w, h, { sx: 1 / respiro, sy: respiro });
    });
  }

  function disegnaFine() {
    disegnaSfondo();
    ctx.fillStyle = 'rgba(30, 20, 60, 0.35)'; ctx.fillRect(0, 0, W, H);
    const l = layout();
    const pw = Math.min(W * 0.9, 560);
    const py = H >= W ? H * 0.12 : H * 0.05;
    const ph = l.rigioca.y + l.rigioca.h + 30 - py;
    const px = (W - pw) / 2;
    rrect(ctx, px, py, pw, ph, 40);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); tratto(ctx, 6);
    const zona = l.rigioca.y - py;
    const b = 1 + Math.sin(tempo * 5) * 0.06;
    const ic = Math.min(zona * 0.55, pw * 0.5);
    if (fine && fine.nuovo) icone.coppa(ctx, W / 2, py + zona * 0.3, ic * b);
    else if (fine && fine.stelle != null) icone.bandiera(ctx, W / 2, py + zona * 0.3, ic * 0.8); // corsa: metri, bandiera (la stella e' solo per le stelle)
    else icone.stella(ctx, W / 2, py + zona * 0.3, ic * 0.8);
    testo(ctx, String(fine ? fine.punteggio : 0), W / 2, py + zona * 0.72, Math.min(zona * 0.4, pw * 0.34, 140), '#ffb000');
    const dis = disposizioneFine2(), ry = l.rigioca.y - 20;
    for (const v of dis.voci) {
      if (v.tipo === 'coppa') icone.coppa(ctx, v.icona.cx, ry, v.icona.s);
      else icone.stella(ctx, v.icona.cx, ry, v.icona.s);
      testo(ctx, v.testo.str, v.testo.x, ry + 2, dis.dim, v.tipo === 'coppa' ? '#fff' : '#ffe27a', 'left');
    }
    bottone(ctx, l.rigioca, '#5bd16a', 'rigioca');
    bottone(ctx, l.casaFine, '#4da6ff', 'casa');
    ctx.save(); ctx.scale(scala(), scala()); disegnaParticelle(); ctx.restore();
  }

  // ---------- In due: scena di gioco, HUD e schermate ----------
  function disegnaGiocatoreDue(p, pers, colore, sd) {
    const tx = p.stordito > 0 ? Math.sin(tempo * 60) * 6 : 0;
    ctx.globalAlpha = p.stordito > 0 && Math.floor(tempo * 12) % 2 === 1 ? 0.45 : 1;
    disegnaSprite(pers, p.x + tx, p.y + p.h, p.w, p.h, { rot: p.tilt });
    ctx.globalAlpha = 1;
    schermateDue.marcatore(p.x, p.y + p.h, p.w, p.h, colore, tempo);
  }
  function disegnaPartitaDue(sd) {
    const st = due.partita;
    if (!st) return;
    ctx.save();
    ctx.scale(scala(), scala());
    const c = st.cattivo;
    if (c.stato !== 'fuori') {
      const sq = Math.sin(c.carica * Math.PI * 0.9);
      disegnaSprite('cattivo', c.x, c.y + c.h, c.w, c.h, { rot: c.rot + (c.stato === 'cammina' ? Math.sin(c.fase * 8) * 0.05 : 0), sx: 1 + 0.25 * sq, sy: 1 - 0.3 * sq });
    }
    for (const o of st.oggetti) disegnaOggetto(o);
    disegnaGiocatoreDue(st.avv, sd.altra.pers, COLORE_ALTRO, sd);
    disegnaGiocatoreDue(st.pg, sd.mia.pers, COLORE_TU, sd);
    disegnaParticelle();
    ctx.restore();
  }
  // HUD comune: barra del tempo e i due punteggi (blu = tu, arancione = l'altro)
  function disegnaHudDue(sd) {
    const S = misura();
    const x0 = ins.l + 36 + S * 2, x1 = W - ins.r - 16;
    const bw = limita(x1 - x0, 80, 420), bh = Math.max(18, S * 0.3);
    const bx = x1 - bw, y = ins.t + 12;
    const f = limita(sd.restante / sd.durata, 0, 1);
    rrect(ctx, bx, y, bw, bh, bh / 2); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
    if (f > 0) { rrect(ctx, bx, y, Math.max(bh, bw * f), bh, bh / 2); ctx.fillStyle = f < 0.2 ? '#ff6a5c' : '#5bd16a'; ctx.fill(); }
    rrect(ctx, bx, y, bw, bh, bh / 2); tratto(ctx, 4);
    const ph = Math.max(26, S * 0.46), py = y + bh + 8;
    const voci = [{ col: COLORE_TU, pers: sd.mia.pers, v: sd.punti[0] }, { col: COLORE_ALTRO, pers: sd.altra.pers, v: sd.punti[1] }];
    const pw = bw / 2 - 4;
    voci.forEach((e, i) => {
      const px = bx + i * (pw + 8);
      rrect(ctx, px, py, pw, ph, ph / 2); ctx.fillStyle = e.col; ctx.fill(); tratto(ctx, 4);
      disegnaSprite(e.pers, px + ph * 0.55, py + ph * 0.95, ph * 0.9 * proporzione(e.pers), ph * 0.9, {});
      const et = sd.gioco === 'stella' ? (haArrivato(e.v) ? tempoDaPunteggio(e.v).toFixed(1) : Math.round(e.v / 10) + '%') : String(e.v); // Stella: strada fatta o tempo di arrivo
      testo(ctx, et, px + pw - ph * 0.3, py + ph * 0.55, ph * 0.72, '#fff', 'right');
    });
    if (sd.pausaRemota && !sd.pausaLocale) testo(ctx, '||', W / 2, H * 0.5, S * 1.4, '#fff');
  }
  function disegnaDue() {
    const sd = due.stato;
    const l = layoutDueCompleto();
    const m = { W, H, ins, S: misura(), tempo, l };
    const giocando = sd.fase === 'conto' || sd.fase === 'partita';
    if (giocando && sd.gioco === 'stella' && stella.stato()) stella.disegna();
    else if (giocando && sd.gioco === 'corsa' && corsa.stato()) corsa.disegna();
    else {
      disegnaSfondo();
      if (giocando && sd.gioco === 'acchiappa') disegnaPartitaDue(sd);
    }
    if (giocando) {
      disegnaHudDue(sd);
      if (sd.fase === 'conto') schermateDue.disegna(sd, m);
      else bottone(ctx, l.b.casa, '#4da6ff', 'casa');
      if (sd.pausaLocale) {
        ctx.fillStyle = 'rgba(30, 20, 60, 0.55)'; ctx.fillRect(0, 0, W, H);
        bottone(ctx, l.b.continua, '#5bd16a', 'play');
        bottone(ctx, l.b.casaPausa, '#4da6ff', 'casa');
      } else if (l.b.pausa) bottone(ctx, l.b.pausa, '#ffb23c', 'pausa');
    } else {
      schermateDue.disegna(sd, m);
    }
    if (sd.fase === 'fine') { ctx.save(); ctx.scale(scala(), scala()); disegnaParticelle(); ctx.restore(); }
  }

  function disegna() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (schermata === 'home') disegnaHome();
    else if (schermata === 'scelta') disegnaScelta();
    else if (schermata === 'livello') disegnaLivello();
    else if (schermata === 'partita') { if (gioco === 'stella') disegnaPartitaStella(); else if (gioco === 'corsa') disegnaPartitaCorsa(); else { disegnaSfondo(); disegnaPartita(); } }
    else if (schermata === 'fine') disegnaFine();
    else if (schermata === 'due') disegnaDue();
  }

  // ---------- ciclo ----------
  function terminaPartita() {
    const r = L.aggiornaRecord(record, partita.punteggio);
    if (r.nuovo && partita.cfg.id === 'sfida') {
      record = r.record; scrivi('record', record);
      coriandoli(partita.w / 2, partita.h * 0.2, 120, partita.w);
      audio.suona('fuga');
    }
    fine = { punteggio: partita.punteggio, nuovo: r.nuovo, record: r.record, comboMax: partita.comboMax };
    schermata = 'fine'; pausa = false; puntatore = null;
  }
  function terminaCorsa() {
    const stc = corsa.stato();
    const r = L.aggiornaRecord(recordCorsa, stc.metri);
    if (r.nuovo && stc.cfg.id === 'sfida') {
      recordCorsa = r.record; scrivi('record-scappa', recordCorsa);
      coriandoli(stc.w / 2, 200, 120, stc.w);
      audio.suona('fuga');
    }
    fine = { punteggio: stc.metri, nuovo: r.nuovo && stc.cfg.id === 'sfida', record: r.record, stelle: stc.stelle };
    schermata = 'fine'; pausa = false; puntatore = null;
  }
  function terminaStella() {
    const st = stella.stato();
    const tempoGara = Math.round(st.tempoArrivo * 10) / 10;
    const r = aggiornaRecordTempo(recordStella[livelloStella], tempoGara);
    if (r.nuovo) {
      recordStella[livelloStella] = r.record; scrivi('record-stella-' + livelloStella, r.record);
      coriandoli(W / scala() / 2, 200, 120, W / scala());
      audio.suona('fuga');
    }
    fine = { punteggio: tempoGara.toFixed(1), nuovo: r.nuovo, record: r.record.toFixed(1), tempo: tempoGara };
    schermata = 'fine'; pausa = false; puntatore = null; ditiStella = new Set(); stella.ferma();
  }
  function aggiornaScena(dt) {
    tempo += dt;
    if (trema > 0) trema = Math.max(0, trema - dt);
    if (rimbalzo > 0) rimbalzo = Math.max(0, rimbalzo - dt);
    if (lampo > 0) lampo = Math.max(0, lampo - dt);
    if (festaT > 0) festaT = Math.max(0, festaT - dt);
    if (schermata === 'due') {
      const faseDue = due.stato.fase;
      due.aggiorna(dt);
      for (const f of due.prendiFx()) {
        if (f.tipo === 'presa') { if (f.mio) audio.suona('presa', 1); scintille(f.x, f.y, f.mio ? 10 : 5, f.mio ? COLORE_TU : COLORE_ALTRO); }
        else if (f.tipo === 'cattivo') { audio.suona('cattivo'); scintille(f.x, f.y, 8, '#8b6fcf'); if (f.mio) { trema = 0.6; lampo = 0.25; } }
        else if (f.tipo === 'lancio') audio.suona('lancio');
      }
      if (faseDue !== 'fine' && due.stato.fase === 'fine' && due.stato.risultato === 'vinto') {
        const w = due.partita ? due.partita.w : W / scala();
        coriandoli(w / 2, 200, 120, w); audio.suona('festa');
      }
      aggiornaParticelle(dt);
    } else if (schermata === 'partita' && gioco === 'stella' && stella.stato() && !pausa) {
      stella.aggiorna(dt);
      if (stella.finita && stella.fineT > 1.5) terminaStella();
    } else if (schermata === 'partita' && gioco === 'corsa' && corsa.stato() && !pausa) {
      corsa.aggiorna(dt, rng);
      if (corsa.finita) {
        fineTimer += dt;
        if (fineTimer > 1.3) terminaCorsa();
      }
    } else if (schermata === 'partita' && partita && !pausa) {
      if (!partita.finita) {
        gestisciEventi(L.aggiorna(partita, dt, rng));
        if (partita.finita) fineTimer = 0;
      } else {
        fineTimer += dt;
        if (fineTimer > 1.3) terminaPartita();
      }
    }
    if (schermata === 'partita' || schermata === 'fine') aggiornaParticelle(dt);
  }
  function frame(ts) {
    richiediFrame(frame);
    try {
      if (ultimoTs == null) ultimoTs = ts;
      const dt = limita((ts - ultimoTs) / 1000, 0, 0.05);
      ultimoTs = ts;
      aggiornaScena(dt);
      disegna();
    } catch (e) {
      if (amb.rilancia) throw e;
      if (typeof console !== 'undefined') console.error(e);
    }
  }

  // ---------- avvio ----------
  preparaOggetti();
  ridimensionaTutto();
  registraInput();
  win.addEventListener('resize', ridimensionaTutto);
  win.addEventListener('orientationchange', () => {
    ridimensionaTutto();
    if (win.setTimeout) win.setTimeout(ridimensionaTutto, 300);
  });
  win.addEventListener('blur', pausaAutomatica);
  win.addEventListener('pagehide', pausaAutomatica);
  doc.addEventListener('visibilitychange', () => { if (doc.hidden || doc.visibilityState === 'hidden') pausaAutomatica(); });
  if ('serviceWorker' in nav && !amb.senzaServiceWorker) {
    try {
      const p = nav.serviceWorker.register('./sw.js');
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* niente */ }
  }
  richiediFrame(frame);

  // Interfaccia per i test.
  return {
    stato: () => ({
      schermata, gioco, modalita, livelloCorsa, personaggio, pausa, partita, corsa: corsa.stato(), stella: stella.stato(), livelloStella, recordStella, posCattivo: (gap) => corsa.posCattivo(gap), fine, record, recordCorsa,
      particelle: particelle.length, audioAttivo: audio.attivo, due: schermata === 'due' ? due.stato : null,
    }),
    due,
    bottoni: () => layout(),
    decorazioniHome: () => decorazioniHome2(),
    disposizioneFine: () => disposizioneFine2(),
    ridimensiona: ridimensionaTutto,
  };
}
