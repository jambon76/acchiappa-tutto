// Ambiente finto (niente browser) condiviso dalle prove di "In due". Non e' una prova: non contiene test().
import assert from 'node:assert/strict';
import { avvia } from '../gioco.js';
import { creaRng } from '../logica.js';
import { creaReteMemoria } from '../rete.js';

export const DT = 1000 / 60;

export function creaCtx() {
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

function fakeCanvas(larghezza, altezza) {
  const ascolti = {};
  return {
    width: 0, height: 0, clientWidth: larghezza, clientHeight: altezza,
    getContext: () => creaCtx(),
    addEventListener(n, f) { (ascolti[n] = ascolti[n] || []).push(f); },
    setPointerCapture() {},
    emetti(n, ev) { for (const f of ascolti[n] || []) f({ preventDefault() {}, timeStamp: 0, ...ev }); },
  };
}

// Un dispositivo: opz.rete = rete in memoria condivisa, opz.online = () => boolean, opz.seme = seme del suo rng.
export function creaDispositivo({ larghezza = 390, altezza = 844, rete = null, online = null, seme = 7 } = {}) {
  const ascoltiWin = {}, ascoltiDoc = {};
  const coda = [];
  const mem = new Map();
  const canvas = fakeCanvas(larghezza, altezza);
  const win = {
    innerWidth: larghezza, innerHeight: altezza, devicePixelRatio: 2,
    addEventListener(n, f) { (ascoltiWin[n] = ascoltiWin[n] || []).push(f); },
    getComputedStyle: () => ({ paddingTop: '20px', paddingRight: '0px', paddingBottom: '20px', paddingLeft: '0px' }),
    setTimeout: () => 0,
    PointerEvent: function PointerEvent() {},
  };
  const doc = {
    hidden: false, visibilityState: 'visible',
    createElement: () => ({ width: 0, height: 0, getContext: () => creaCtx() }),
    getElementById: () => ({}),
    addEventListener(n, f) { (ascoltiDoc[n] = ascoltiDoc[n] || []).push(f); },
  };
  class Img {
    set src(v) {
      this._src = v;
      this.naturalWidth = /cattivo/.test(v) ? 411 : 409; this.naturalHeight = 632;
      queueMicrotask(() => this.onload && this.onload());
    }
  }
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  let ts = 0;
  const amb = {
    window: win, document: doc, canvas, Image: Img, storage, rilancia: true, senzaServiceWorker: true,
    navigator: {}, rng: creaRng(seme), casuale: creaRng(seme + 4),
    requestAnimationFrame: (f) => { coda.push(f); return coda.length; },
  };
  if (rete) amb.rete = rete;
  if (online) amb.online = online;
  const frame = () => { const c = coda.splice(0); ts += DT; for (const f of c) f(ts); };
  const env = { amb, canvas, win, doc, frame, ascoltiWin, ascoltiDoc, mem, W: larghezza, H: altezza };
  env.api = avvia(amb);
  for (let i = 0; i < 3; i++) frame();
  return env;
}

export const centro = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export function tocca(env, id) {
  const b = env.api.bottoni()[id];
  assert.ok(b, 'bottone mancante: ' + id + ' in ' + env.api.stato().schermata + '/' + (env.api.stato().due && env.api.stato().due.fase));
  const { x, y } = centro(b);
  env.canvas.emetti('pointerdown', { pointerId: 1, clientX: x, clientY: y });
  env.frame();
  env.canvas.emetti('pointerup', { pointerId: 1, clientX: x, clientY: y });
  env.frame();
}

// Due dispositivi collegati dalla stessa rete in memoria. passo() fa avanzare entrambi di un frame e consegna i messaggi.
export function creaCoppia({ lA = 390, hA = 844, lB = 390, hB = 844, online } = {}) {
  const rete = creaReteMemoria();
  const A = creaDispositivo({ larghezza: lA, altezza: hA, rete, online, seme: 7 });
  const B = creaDispositivo({ larghezza: lB, altezza: hB, rete, online, seme: 19 });
  const passo = () => { A.frame(); B.frame(); rete.consegna(); };
  const passi = (n) => { for (let i = 0; i < n; i++) passo(); };
  const fino = (cond, max = 60 * 120) => { let i = 0; while (!cond() && i++ < max) passo(); return cond(); };
  const dA = () => A.api.due.stato, dB = () => B.api.due.stato;
  // A crea, B entra col codice: arrivano entrambi in lobby
  function collega() {
    tocca(A, 'due'); tocca(B, 'due');
    tocca(A, 'd_crea');
    const codice = dA().codice;
    tocca(B, 'd_entra');
    for (const ch of codice) tocca(B, 'd_c' + ch);
    tocca(B, 'd_ok');
    fino(() => dA().fase === 'lobby' && dB().fase === 'lobby', 300);
    return codice;
  }
  // entrambi scelgono e premono pronto: parte il conto alla rovescia
  function avviaGioco(gioco, { livA = 'facile', livB = 'facile' } = {}) {
    tocca(A, gioco === 'corsa' ? 'd_corsa' : gioco === 'stella' ? 'd_stella' : 'd_acchiappa');
    passi(3);
    tocca(A, livA === 'facile' ? 'd_facile' : 'd_sfida');
    tocca(B, livB === 'facile' ? 'd_facile' : 'd_sfida');
    passi(3);
    tocca(A, 'd_pronto'); tocca(B, 'd_pronto');
    passi(3);
  }
  return { rete, A, B, passo, passi, fino, dA, dB, collega, avviaGioco };
}
