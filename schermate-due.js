// "In due": disposizione dei bottoni (funzione pura, provabile) e disegno delle schermate.
// Il disegno usa gli attrezzi di gioco.js passati in "d" (come fa creaCorsa).

import { haArrivato, tempoDaPunteggio } from './logica-stella.js';
export const COLORE_TU = '#2fc4ff';     // contorno e freccia di chi gioca su questo dispositivo
export const COLORE_ALTRO = '#ff8a3d';  // contorno e freccia dell'altro giocatore

const lim = (v, a, b) => (v < a ? a : v > b ? b : v);

// Bottoni (b: toccabili, almeno 64 px) e zone (z: solo disegno) per ogni fase.
// m = { W, H, ins:{t,r,b,l}, S (lato dei bottoni piccoli), ruolo, pausa }
export function layoutDue(fase, m) {
  const { W, H, ins, S } = m;
  const verticale = H >= W;
  const b = {}, z = {};
  const casa = { x: ins.l + 12, y: ins.t + 12, w: S, h: S };
  const yTop = ins.t + 12 + S + 12;
  const fondo = H - ins.b - 12;

  if (fase === 'conto' || fase === 'partita') {
    b.casa = casa;
    if (!m.pausa) b.pausa = { x: ins.l + 24 + S, y: ins.t + 12, w: S, h: S };
    else {
      const B = lim(Math.min(W, H) * 0.28, 110, 190), gap = 24;
      b.continua = { x: W / 2 - B - gap / 2, y: H / 2 - B / 2, w: B, h: B };
      b.casaPausa = { x: W / 2 + gap / 2, y: H / 2 - B / 2, w: B, h: B };
    }
    return { b, z };
  }
  if (fase === 'fine') {
    const B = lim(Math.min(W, H) * 0.25, 100, 170), gap = 28;
    const y = verticale ? H * 0.62 : H * 0.6;
    b.d_rivincita = { x: W / 2 - B - gap / 2, y, w: B, h: B };
    b.casaFine = { x: W / 2 + gap / 2, y, w: B, h: B };
    const py = verticale ? H * 0.12 : H * 0.05, pw = Math.min(W * 0.9, 560);
    z.pannello = { x: (W - pw) / 2, y: py, w: pw, h: y + B + 30 - py };
    return { b, z };
  }
  b.casa = casa;
  z.centro = { x: ins.l + 12, y: yTop, w: W - ins.l - ins.r - 24, h: fondo - yTop };

  if (fase === 'menu') {
    const gap = Math.max(18, (verticale ? H : W) * 0.03);
    if (verticale) {
      const bw = Math.min(W * 0.82, 440);
      const bh = Math.min(lim(H * 0.26, 110, 230), (fondo - yTop - gap) / 2);
      const y0 = yTop + (fondo - yTop - (2 * bh + gap)) / 2;
      b.d_crea = { x: (W - bw) / 2, y: y0, w: bw, h: bh };
      b.d_entra = { x: (W - bw) / 2, y: y0 + bh + gap, w: bw, h: bh };
    } else {
      const bw = Math.min(W * 0.36, 360);
      const bh = Math.min(lim(H * 0.5, 130, 300), fondo - yTop);
      const x0 = (W - 2 * bw - gap) / 2, y0 = yTop + (fondo - yTop - bh) / 2;
      b.d_crea = { x: x0, y: y0, w: bw, h: bh };
      b.d_entra = { x: x0 + bw + gap, y: y0, w: bw, h: bh };
    }
  } else if (fase === 'tastierino') {
    const gap = 12;
    const righe = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['canc', '0', 'ok']];
    let kx, kw, ky, kh;
    if (verticale) {
      const dh = lim(H * 0.13, 70, 130), dw = Math.min(W * 0.86, 440);
      z.display = { x: (W - dw) / 2, y: yTop, w: dw, h: dh };
      kw = Math.min(W * 0.9, 440); kx = (W - kw) / 2; ky = yTop + dh + 14; kh = fondo - ky;
    } else {
      const dh = lim(H * 0.13, 70, 130), dw = W * 0.5 - 28 - ins.l;
      z.display = { x: ins.l + 16, y: Math.max(yTop, H / 2 - dh / 2), w: dw, h: dh };
      kx = W * 0.5; kw = Math.min(W * 0.5 - ins.r - 16, 440); ky = ins.t + 12; kh = fondo - ky;
    }
    const w1 = (kw - 2 * gap) / 3, h1 = Math.min(150, (kh - 3 * gap) / 4);
    righe.forEach((riga, ri) => riga.forEach((k, ci) => {
      const id = k === 'canc' ? 'd_canc' : k === 'ok' ? 'd_ok' : 'd_c' + k;
      b[id] = { x: kx + ci * (w1 + gap), y: ky + ri * (h1 + gap), w: w1, h: h1 };
    }));
  } else if (fase === 'lobby') {
    const hw = (W - ins.l - ins.r - 24 - (casa.x - ins.l - 12 + S + 12) - 10) / 2;
    const hx = casa.x + S + 12;
    z.tu = { x: hx, y: casa.y, w: hw, h: S };
    z.altro = { x: hx + hw + 10, y: casa.y, w: hw, h: S };
    const colonne = verticale ? 1 : 2, righe = verticale ? 4 : 2, gap = 14;
    const aw = verticale ? Math.min(W - ins.l - ins.r - 24, 480) : W - ins.l - ins.r - 24;
    const ax = (W - aw) / 2, ay = yTop, ah = fondo - yTop;
    const cw = (aw - (colonne - 1) * gap) / colonne, ch = Math.min(190, (ah - (righe - 1) * gap) / righe);
    const cella = (i) => ({ x: ax + (i % colonne) * (cw + gap), y: ay + Math.floor(i / colonne) * (ch + gap), w: cw, h: ch });
    const coppia = (c, ...ids) => {
      const n = ids.length, w1 = Math.min(240, (c.w - (n - 1) * gap) / n), x0 = c.x + (c.w - n * w1 - (n - 1) * gap) / 2;
      ids.forEach((id, i) => { b[id] = { x: x0 + i * (w1 + gap), y: c.y, w: w1, h: c.h }; });
    };
    if (m.ruolo === 'host') coppia(cella(0), 'd_acchiappa', 'd_corsa', 'd_stella'); else z.gioco = cella(0);
    coppia(cella(1), 'd_pa', 'd_pb');
    coppia(cella(2), 'd_facile', 'd_sfida');
    const cp = cella(3), pw = Math.min(cp.w, 480);
    b.d_pronto = { x: cp.x + (cp.w - pw) / 2, y: cp.y, w: pw, h: cp.h };
  }
  return { b, z };
}

// Fine partita Stella: tempo di arrivo ("12.3") oppure "-" se non e arrivato.
function etichettaStella(punti) {
  if (!haArrivato(punti)) return '-';
  return (tempoDaPunteggio(punti)).toFixed(1);
}

export function creaSchermateDue(d) {
  const { ctx, icone, testo, bottone, rrect, tratto, disegnaSprite, proporzione } = d;

  // freccia e anello che distinguono "tu" dall'altro (anche con lo stesso personaggio)
  function marcatore(x, piedi, w, h, colore, tempo) {
    ctx.save();
    ctx.fillStyle = colore; ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.ellipse(x, piedi - 4, w * 0.55, Math.max(6, h * 0.045), 0, 0, 6.2832); ctx.fill();
    ctx.globalAlpha = 1;
    const by = piedi - h - 14 + Math.sin(tempo * 6) * 4, a = Math.max(10, w * 0.22);
    ctx.beginPath(); ctx.moveTo(x - a, by - a); ctx.lineTo(x + a, by - a); ctx.lineTo(x, by); ctx.closePath();
    ctx.fillStyle = colore; ctx.fill(); tratto(ctx, Math.max(3, a * 0.22));
    ctx.restore();
  }

  function spunta(x, y, s, col) {
    ctx.save();
    ctx.strokeStyle = '#3b2a4d'; ctx.lineWidth = s * 0.26; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x - s * 0.3, y); ctx.lineTo(x - s * 0.08, y + s * 0.24); ctx.lineTo(x + s * 0.34, y - s * 0.26); ctx.stroke();
    ctx.strokeStyle = col || '#fff'; ctx.lineWidth = s * 0.14;
    ctx.stroke();
    ctx.restore();
  }
  function cancella(x, y, s) {
    ctx.save();
    ctx.strokeStyle = '#3b2a4d'; ctx.lineWidth = s * 0.26; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const f = () => { ctx.beginPath(); ctx.moveTo(x + s * 0.34, y); ctx.lineTo(x - s * 0.3, y); ctx.moveTo(x - s * 0.04, y - s * 0.26); ctx.lineTo(x - s * 0.3, y); ctx.lineTo(x - s * 0.04, y + s * 0.26); ctx.stroke(); };
    f(); ctx.strokeStyle = '#fff'; ctx.lineWidth = s * 0.14; f();
    ctx.restore();
  }

  // Icona "In due" per la Home: i due personaggi affiancati.
  function iconaDue(r, tempo) {
    const hs = Math.min(r.h * 0.78, r.w * 0.5), piedi = r.y + r.h * 0.9;
    const rimb = Math.abs(Math.sin(tempo * 7)) * hs * 0.05;
    disegnaSprite('a', r.x + r.w * 0.5 - hs * 0.3, piedi - rimb, hs * proporzione('a'), hs, { rot: -0.05 });
    disegnaSprite('b', r.x + r.w * 0.5 + hs * 0.3, piedi - rimb * 1.4, hs * proporzione('b'), hs, { rot: 0.05 });
  }

  function cifreGrandi(z, testoCodice, tempo, lampeggia) {
    const n = 4, gap = Math.max(8, z.w * 0.02);
    const bw = Math.min((z.w - gap * (n - 1)) / n, 120), bh = Math.min(z.h, bw * 1.25);
    const x0 = z.x + (z.w - (bw * n + gap * (n - 1))) / 2, y0 = z.y + (z.h - bh) / 2;
    for (let i = 0; i < n; i++) {
      const r = { x: x0 + i * (bw + gap), y: y0, w: bw, h: bh };
      rrect(ctx, r.x, r.y, r.w, r.h, bw * 0.2); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); tratto(ctx, 5);
      if (i < testoCodice.length) testo(ctx, testoCodice[i], r.x + r.w / 2, r.y + r.h / 2, bh * 0.7, '#ff7a59');
      else if (lampeggia && i === testoCodice.length && Math.sin(tempo * 6) > 0) {
        ctx.fillStyle = '#3b2a4d'; ctx.fillRect(r.x + r.w / 2 - 2, r.y + bh * 0.2, 4, bh * 0.6);
      }
    }
  }

  function spinner(cx, cy, s, tempo) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = tempo * 5 + (i * Math.PI) / 4;
      ctx.globalAlpha = 0.25 + 0.75 * (i / 8);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = s * 0.1;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * s * 0.28, cy + Math.sin(a) * s * 0.28); ctx.lineTo(cx + Math.cos(a) * s * 0.45, cy + Math.sin(a) * s * 0.45); ctx.stroke();
    }
    ctx.restore();
  }

  // Icone d'errore: segnale radio (anche barrato), orologio, aggiornamento, punto interrogativo.
  function iconaErrore(motivo, cx, cy, s, tempo) {
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const contorno = (f, spessore) => {
      ctx.strokeStyle = '#3b2a4d'; ctx.lineWidth = spessore * 1.9; f(); ctx.strokeStyle = '#fff'; ctx.lineWidth = spessore; f();
    };
    if (motivo === 'timeout' || motivo === 'pausa') {
      contorno(() => { ctx.beginPath(); ctx.arc(cx, cy, s * 0.4, 0, 6.2832); ctx.stroke(); }, s * 0.07);
      contorno(() => { ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.26); ctx.lineTo(cx, cy); ctx.lineTo(cx + s * 0.18, cy + s * 0.1); ctx.stroke(); }, s * 0.07);
    } else if (motivo === 'versione') {
      contorno(() => { ctx.beginPath(); ctx.arc(cx, cy, s * 0.34, -1.2, 4.0); ctx.stroke(); }, s * 0.08);
      ctx.beginPath(); ctx.moveTo(cx + s * 0.2, cy - s * 0.52); ctx.lineTo(cx + s * 0.46, cy - s * 0.24); ctx.lineTo(cx + s * 0.06, cy - s * 0.18); ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.fill(); tratto(ctx, s * 0.04);
    } else if (motivo === 'non-trovata') {
      testo(ctx, '?', cx, cy, s * 0.95, '#fff');
    } else {
      // segnale radio: tre archi e un punto; barrato se manca la connessione
      const arco = (r) => contorno(() => { ctx.beginPath(); ctx.arc(cx, cy + s * 0.28, r, -2.35, -0.79); ctx.stroke(); }, s * 0.07);
      arco(s * 0.62); arco(s * 0.42); arco(s * 0.22);
      ctx.beginPath(); ctx.arc(cx, cy + s * 0.28, s * 0.06, 0, 6.2832); ctx.fillStyle = '#fff'; ctx.fill(); tratto(ctx, s * 0.03);
      ctx.strokeStyle = '#3b2a4d'; ctx.lineWidth = s * 0.2; ctx.beginPath(); ctx.moveTo(cx - s * 0.5, cy - s * 0.38); ctx.lineTo(cx + s * 0.5, cy + s * 0.5); ctx.stroke();
      ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = s * 0.1; ctx.beginPath(); ctx.moveTo(cx - s * 0.5, cy - s * 0.38); ctx.lineTo(cx + s * 0.5, cy + s * 0.5); ctx.stroke();
    }
    ctx.restore();
  }

  const TESTI_ERRORE = {
    offline: 'Serve internet',
    persa: 'Connessione persa',
    timeout: 'Troppo tempo',
    versione: 'Aggiorna il gioco',
    'non-trovata': 'Stanza non trovata',
    'id-occupato': 'Riprova',
    pausa: 'Partita ferma',
    rete: 'Niente rete',
  };
  const testoErrore = (m) => TESTI_ERRORE[m] || 'Riprova';

  function chipGiocatore(z, colore, pers, liv, pronto, tempo) {
    rrect(ctx, z.x, z.y, z.w, z.h, z.h * 0.3); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
    ctx.strokeStyle = colore; ctx.lineWidth = 6; ctx.stroke();
    const hs = z.h * 0.86;
    disegnaSprite(pers, z.x + z.h * 0.55, z.y + z.h - 3, hs * proporzione(pers), hs, {});
    const ix = z.x + z.w - z.h * 0.5;
    if (liv === 'facile') icone.arcobaleno(ctx, ix - z.h * 0.55, z.y + z.h * 0.48, z.h * 0.7);
    else icone.stella(ctx, ix - z.h * 0.55, z.y + z.h * 0.5, z.h * 0.6);
    if (pronto) spunta(ix, z.y + z.h * 0.5, z.h * 0.55, '#5bd16a');
    else testo(ctx, '.'.repeat(1 + (Math.floor(tempo * 2) % 3)), ix, z.y + z.h * 0.6, z.h * 0.5, '#fff');
  }

  // Disegno principale. sd = stato di due.js; m = { W, H, ins, S, tempo, l: layoutDue(...) }.
  function disegna(sd, m) {
    const { W, H, tempo } = m;
    const { b, z } = m.l;
    const titoloSmall = Math.max(18, m.S * 0.4);
    if (b.casa) bottone(ctx, b.casa, '#4da6ff', 'casa');
    switch (sd.fase) {
      case 'menu': {
        bottone(ctx, b.d_crea, '#5bd16a', null);
        const c = b.d_crea;
        icone.stella(ctx, c.x + c.w / 2, c.y + c.h * 0.45, Math.min(c.w, c.h) * 0.62);
        testo(ctx, '+', c.x + c.w * 0.5 + Math.min(c.w, c.h) * 0.36, c.y + c.h * 0.72, Math.min(c.w, c.h) * 0.4, '#fff');
        bottone(ctx, b.d_entra, '#4da6ff', null);
        const e = b.d_entra;
        cifreGrandi({ x: e.x + e.w * 0.1, y: e.y + e.h * 0.2, w: e.w * 0.8, h: e.h * 0.6 }, '1234', tempo, false);
        break;
      }
      case 'attesa': {
        if (!sd.aperta) { spinner(W / 2, z.centro.y + z.centro.h * 0.45, Math.min(W, H) * 0.3, tempo); break; }
        const zc = { x: z.centro.x, y: z.centro.y + z.centro.h * 0.15, w: z.centro.w, h: Math.min(z.centro.h * 0.45, 190) };
        cifreGrandi(zc, sd.codice, tempo, false);
        const y2 = zc.y + zc.h + Math.min(80, z.centro.h * 0.2);
        testo(ctx, '.'.repeat(1 + (Math.floor(tempo * 2) % 3)), W / 2, y2, titoloSmall * 1.6, '#fff');
        break;
      }
      case 'tastierino': {
        cifreGrandi(z.display, sd.cifre, tempo, true);
        for (const id of Object.keys(b)) {
          if (!id.startsWith('d_')) continue;
          const r = b[id];
          if (id === 'd_canc') { bottone(ctx, r, '#ff7a59', null); cancella(r.x + r.w / 2, r.y + r.h / 2, Math.min(r.w, r.h) * 0.6); }
          else if (id === 'd_ok') { bottone(ctx, r, sd.cifre.length === 4 ? '#5bd16a' : '#9bb89f', null); spunta(r.x + r.w / 2, r.y + r.h / 2, Math.min(r.w, r.h) * 0.62); }
          else { bottone(ctx, r, '#ffb23c', null); testo(ctx, id[3], r.x + r.w / 2, r.y + r.h / 2, Math.min(r.w, r.h) * 0.58, '#fff'); }
        }
        break;
      }
      case 'collegando':
        spinner(W / 2, z.centro.y + z.centro.h * 0.4, Math.min(W, H) * 0.3, tempo);
        cifreGrandi({ x: z.centro.x, y: z.centro.y + z.centro.h * 0.68, w: z.centro.w, h: Math.min(z.centro.h * 0.25, 110) }, sd.codice, tempo, false);
        break;
      case 'lobby': {
        chipGiocatore(z.tu, COLORE_TU, sd.mia.pers, sd.mia.liv, sd.mia.pronto, tempo);
        chipGiocatore(z.altro, COLORE_ALTRO, sd.altra.pers, sd.altra.liv, sd.altra.pronto, tempo);
        const scelto = (ok) => (ok ? '#ffd23f' : '#c9bfe0');
        const disegnaGioco = (r, nome, ok) => {
          bottone(ctx, r, scelto(ok), null);
          if (nome === 'acchiappa') {
            icone.stella(ctx, r.x + r.w * 0.5, r.y + r.h * 0.4, Math.min(r.w, r.h) * 0.55);
            disegnaSprite('a', r.x + r.w * 0.5, r.y + r.h * 0.95, r.h * 0.4 * proporzione('a'), r.h * 0.4, {});
          } else if (nome === 'stella') {
            // cattivo di spalle (sagoma scura) con la stella sopra
            icone.stella(ctx, r.x + r.w * 0.5, r.y + r.h * 0.34, Math.min(r.w, r.h) * 0.5);
            ctx.save(); ctx.globalAlpha = 0.85;
            d.disegnaSagoma('cattivo', r.x + r.w * 0.5, r.y + r.h * 0.95, r.h * 0.36 * proporzione('cattivo'), r.h * 0.36);
            ctx.restore();
          } else {
            icone.bandiera(ctx, r.x + r.w * 0.5, r.y + r.h * 0.42, Math.min(r.w, r.h) * 0.6);
            disegnaSprite('cattivo', r.x + r.w * 0.5, r.y + r.h * 0.95, r.h * 0.34 * proporzione('cattivo'), r.h * 0.34, { rot: 0.1 });
          }
        };
        if (b.d_acchiappa) {
          disegnaGioco(b.d_acchiappa, 'acchiappa', sd.gioco === 'acchiappa');
          disegnaGioco(b.d_corsa, 'corsa', sd.gioco === 'corsa');
          disegnaGioco(b.d_stella, 'stella', sd.gioco === 'stella');
        } else {
          const g = z.gioco;
          rrect(ctx, g.x, g.y, g.w, g.h, Math.min(g.w, g.h) * 0.2); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill(); tratto(ctx, 5);
          if (sd.gioco) { const r = { x: g.x + g.w / 2 - g.h * 0.5, y: g.y, w: g.h, h: g.h }; disegnaGioco(r, sd.gioco, true); }
          else spinner(g.x + g.w / 2, g.y + g.h / 2, g.h * 0.7, tempo);
        }
        const sceltaPers = (r, id) => {
          const ok = sd.mia.pers === id;
          bottone(ctx, r, ok ? '#ffd23f' : '#c9bfe0', null);
          const hs = r.h * 0.82;
          disegnaSprite(id, r.x + r.w / 2, r.y + r.h * 0.94, Math.min(hs * proporzione(id), r.w * 0.8), hs, {});
          if (ok) { ctx.save(); rrect(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, Math.min(r.w, r.h) * 0.3); ctx.strokeStyle = COLORE_TU; ctx.lineWidth = 7; ctx.stroke(); ctx.restore(); }
        };
        sceltaPers(b.d_pa, 'a'); sceltaPers(b.d_pb, 'b');
        const sceltaLiv = (r, id) => {
          const ok = sd.mia.liv === id;
          bottone(ctx, r, ok ? (id === 'facile' ? '#5bd16a' : '#ff7a59') : '#c9bfe0', null);
          if (id === 'facile') icone.arcobaleno(ctx, r.x + r.w / 2, r.y + r.h * 0.45, Math.min(r.w, r.h) * 0.85);
          else { icone.stella(ctx, r.x + r.w / 2, r.y + r.h * 0.45, Math.min(r.w, r.h) * 0.62); }
          if (ok) { ctx.save(); rrect(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, Math.min(r.w, r.h) * 0.3); ctx.strokeStyle = COLORE_TU; ctx.lineWidth = 7; ctx.stroke(); ctx.restore(); }
        };
        sceltaLiv(b.d_facile, 'facile'); sceltaLiv(b.d_sfida, 'sfida');
        const p = b.d_pronto;
        bottone(ctx, p, sd.mia.pronto ? '#2fb344' : sd.gioco ? '#5bd16a' : '#9bb89f', null);
        spunta(p.x + p.w / 2, p.y + p.h / 2, Math.min(p.w, p.h) * 0.62);
        break;
      }
      case 'conto': {
        const n = Math.max(1, Math.ceil(sd.conto));
        const f = sd.conto - Math.floor(sd.conto);
        testo(ctx, String(n), W / 2, H * 0.45, Math.min(W, H) * (0.35 + 0.15 * f), '#ffd23f');
        break;
      }
      case 'fine': {
        const p = z.pannello;
        rrect(ctx, p.x, p.y, p.w, p.h, 40); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); tratto(ctx, 6);
        const zona = b.d_rivincita.y - p.y;
        const cy = p.y + zona * 0.62;
        const hs = Math.min(zona * 0.55, p.w * 0.3);
        const colonne = [
          { x: p.x + p.w * 0.27, col: COLORE_TU, pers: sd.mia.pers, punti: sd.punti[0], vince: sd.risultato === 'vinto' },
          { x: p.x + p.w * 0.73, col: COLORE_ALTRO, pers: sd.altra.pers, punti: sd.punti[1], vince: sd.risultato === 'perso' },
        ];
        for (const c of colonne) {
          const sc = c.vince ? 1 + Math.sin(tempo * 5) * 0.04 : 1;
          disegnaSprite(c.pers, c.x, cy, hs * proporzione(c.pers), hs, { sx: sc, sy: sc });
          marcatore(c.x, cy, hs * proporzione(c.pers), hs, c.col, tempo);
          const et = sd.gioco === 'stella' ? etichettaStella(c.punti) : String(c.punti);
          testo(ctx, et, c.x, cy + hs * 0.34, hs * 0.4, c.vince ? '#ffb000' : '#fff');
          if (c.vince) icone.coppa(ctx, c.x, p.y + zona * 0.1 + Math.sin(tempo * 4) * 4, hs * 0.55);
        }
        if (sd.risultato === 'pareggio') testo(ctx, '=', p.x + p.w / 2, cy - hs * 0.4, hs * 0.5, '#ffb000');
        bottone(ctx, b.d_rivincita, sd.rivMia ? '#9bb89f' : '#5bd16a', 'rigioca');
        bottone(ctx, b.casaFine, '#4da6ff', 'casa');
        if (sd.rivAltra && !sd.rivMia) {
          const r = b.d_rivincita;
          ctx.save(); ctx.beginPath(); ctx.arc(r.x + r.w - 6, r.y + 6, Math.max(12, r.w * 0.12), 0, 6.2832); ctx.fillStyle = COLORE_ALTRO; ctx.fill(); tratto(ctx, 3); ctx.restore();
        }
        break;
      }
      case 'errore': {
        const c = z.centro, s = Math.min(c.w, c.h) * 0.55;
        iconaErrore(sd.errore, W / 2, c.y + c.h * 0.4, s, tempo);
        testo(ctx, testoErrore(sd.errore), W / 2, c.y + c.h * 0.4 + s * 0.78, Math.max(22, Math.min(W * 0.075, 54)), '#fff');
        break;
      }
      default: break;
    }
  }

  return { disegna, iconaDue, marcatore, iconaErrore, testoErrore };
}
