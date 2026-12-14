// "1, 2, 3 stella": disegno, suoni e ciclo di una partita. Le regole sono in logica-stella.js.
// Nessun testo da leggere: numeri grandi, colori, occhi e raggi. Come creaCorsa, e' una fabbrica con gli attrezzi
// di gioco.js passati in "d" (nessuno stato a livello di modulo).
import * as S from './logica-stella.js';
import { poseCorsa } from './corsa.js';

export const COLORE_RIVALE = '#ff8a3d';
export const PAROLE = ['', 'uno', 'due', 'tre'];
const T_GIRO = 0.18; // s: durata del giro del cattivo (si "schiaccia" e si rigira)
const SUOLO_Y = 400; // dove comincia il prato (in alto e' il cattivo, lontano)
const PIEDI_VIA = 930, PIEDI_ARRIVO = 452; // linea dei piedi: partenza (vicino) e contatto (lontano)
const ALT_VIA = 330, ALT_ARRIVO = 236; // altezza della protagonista: grande vicino, piu' piccola in fondo
const CATTIVO = { piedi: 430, alt: 230 };

export function creaStella(d) {
  const { ctx, audio, icone, disegnaSprite, tratto, pennello, percorsoStella, testo, limita, proporzione, fx } = d;
  let st = null;
  let pers = 'a';
  let anim = 0, fasePg = 0, contaT = 99, stellaT = 99, presoT = 99, fineT = 0;
  let rivale = null; // { pers, p, pVis, m, c, visto }
  const sagome = new Map(); // sagoma scura del cattivo (una per dimensione)

  const misure = () => d.dim();

  function inizia(livello, personaggio, opz = {}) {
    pers = personaggio;
    st = S.creaStatoStella({ livello, rng: opz.rng, versus: opz.versus });
    rivale = opz.versus ? { pers: opz.rivale || 'b', p: 0, pVis: 0, m: false, c: false, visto: false } : null;
    anim = 0; fasePg = 0; contaT = 99; stellaT = 99; presoT = 99; fineT = 0;
  }
  function ferma() {
    st = null; rivale = null;
    try { if (d.taci) d.taci(); } catch { /* niente */ }
  }
  function impostaRivale(m) {
    if (!rivale || !m) return;
    rivale.p = m.p; rivale.m = !!m.m; rivale.c = !!m.c;
    if (!rivale.visto) { rivale.pVis = m.p; rivale.visto = true; }
  }
  function ridimensiona() { /* la pista e' normalizzata: niente da ricalcolare */ }
  function tieni(giu) { if (st && !st.finita) S.impostaTieni(st, giu); }

  // ---------- eventi della logica -> suoni ed effetti ----------
  function eventi(lista) {
    const { W, s } = misure();
    const w = W / s;
    for (const e of lista) {
      if (e.tipo === 'conta') {
        contaT = 0; audio.suona('conta', e.n); if (d.parla) d.parla(PAROLE[e.n]);
      } else if (e.tipo === 'stella') {
        stellaT = 0; audio.suona('stella'); if (d.parla) d.parla('stella');
      } else if (e.tipo === 'preso') {
        presoT = 0; audio.suona('preso'); fx.scuoti(false);
        fx.scintille(pgX(e.da), pgPiedi(e.da) - 120, 10, '#ff5c8a');
      } else if (e.tipo === 'arrivo') {
        audio.suona('festa'); fx.festa(); fx.coriandoli(w / 2, 200, 120, w);
      }
    }
  }

  function aggiorna(dt) {
    if (!st) return;
    anim += dt; contaT += dt; stellaT += dt; presoT += dt;
    const era = st.finita;
    eventi(S.aggiornaStella(st, dt));
    if (st.muove) fasePg += dt * 9;
    if (era || st.finita) fineT += dt;
    if (rivale && rivale.visto) {
      rivale.pVis += (rivale.p - rivale.pVis) * Math.min(1, dt * 10);
      if (rivale.m) rivale.fase = (rivale.fase || 0) + dt * 9;
    }
  }

  // ---------- geometria: la pista va dal basso (partenza) verso l'alto (cattivo, lontano) ----------
  const pgPiedi = (p) => PIEDI_VIA + (PIEDI_ARRIVO - PIEDI_VIA) * limita(p, 0, 1);
  const pgAlt = (p) => ALT_VIA + (ALT_ARRIVO - ALT_VIA) * limita(p, 0, 1);
  function corsia(w, quale, p) { // x della protagonista (quale: 0 sola, -1 io in due, +1 l'altro in due)
    if (!quale) return w / 2;
    const largo = Math.min(w * 0.17, 130);
    return w / 2 + quale * largo * (1 - 0.55 * limita(p, 0, 1));
  }
  function pgX(p) { const { W, s } = misure(); return corsia(W / s, rivale ? -1 : 0, p); }

  // ---------- disegno ----------
  function nuvola(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832); ctx.arc(x + r * 1.1, y - r * 0.4, r * 1.2, 0, 6.2832); ctx.arc(x + r * 2.3, y, r * 0.95, 0, 6.2832);
    ctx.fill();
  }
  function sfondo(w) {
    const cielo = ctx.createLinearGradient(0, 0, 0, SUOLO_Y);
    cielo.addColorStop(0, '#79c9ff'); cielo.addColorStop(1, '#fff3cf');
    ctx.fillStyle = cielo; ctx.fillRect(0, 0, w, 1000);
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(w * 0.12, 120, 58, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 4; i++) nuvola(((i * 0.29 + anim * 0.004) % 1.2) * w - 60, 90 + (i % 2) * 90, 30 + (i % 3) * 8);
    const prato = ctx.createLinearGradient(0, SUOLO_Y, 0, 1000);
    prato.addColorStop(0, '#8be05f'); prato.addColorStop(1, '#4fb840');
    ctx.fillStyle = prato; ctx.fillRect(0, SUOLO_Y, w, 1000 - SUOLO_Y);
    // sentiero a trapezio verso il cattivo
    ctx.fillStyle = '#f2d9a0';
    const larg = Math.min(w * 0.7, 520);
    ctx.beginPath();
    ctx.moveTo(w / 2 - larg * 0.12, SUOLO_Y + 30); ctx.lineTo(w / 2 + larg * 0.12, SUOLO_Y + 30);
    ctx.lineTo(w / 2 + larg / 2, 1000); ctx.lineTo(w / 2 - larg / 2, 1000); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,40,0.25)'; ctx.lineWidth = 6; ctx.stroke();
  }

  function sagoma(nome, w, h) { // sprite tutto scuro (cattivo di spalle); se non si puo' fare, un rettangolo scuro
    const v = d.immagine ? d.immagine(nome) : null;
    if (!v || v.stato !== 'ok' || !v.img || !d.creaCanvas) return null;
    const chiave = nome + ':' + Math.round(w) + 'x' + Math.round(h);
    let c = sagome.get(chiave);
    if (!c) {
      try {
        c = d.creaCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
        const g = c.getContext('2d');
        g.drawImage(v.img, 0, 0, c.width, c.height);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = '#2a1d3a'; g.fillRect(0, 0, c.width, c.height);
      } catch { c = null; }
      sagome.set(chiave, c);
    }
    return c;
  }

  function disegnaCattivo(w) {
    const x = w / 2, base = CATTIVO.piedi, h = CATTIVO.alt, cw = h * proporzione('cattivo');
    // 0 = di spalle, 1 = di fronte; il giro passa per "schiacciato" (sx -> 0)
    const guarda = st.fase === 'guarda';
    let fronte = guarda ? 1 : 0, sx = 1;
    if (st.faseT < T_GIRO && (guarda || st.giro > 0)) {
      const k = limita(st.faseT / T_GIRO, 0, 1);
      sx = Math.abs(2 * k - 1);
      fronte = (k < 0.5 ? !guarda : guarda) ? 1 : 0;
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(x, base + 4, cw * 0.42, 10, 0, 0, 6.2832); ctx.fill();
    const dondola = guarda ? 0 : Math.sin(anim * 4) * 0.02;
    ctx.save();
    ctx.translate(x, base); ctx.rotate(dondola); ctx.scale(Math.max(0.04, sx), 1);
    if (fronte) {
      d.marionetta('cattivo', 0, 0, cw, h, { rot: 0, sx: 1, sy: 1 }, { angSx: 0, angDx: 0, rimbalzo: 0, inclina: 0 });
    } else {
      const sg = sagoma('cattivo', cw, h);
      if (sg) ctx.drawImage(sg, -cw / 2, -h, cw, h);
      else { ctx.fillStyle = '#2a1d3a'; ctx.fillRect(-cw * 0.3, -h, cw * 0.6, h); }
    }
    ctx.restore();
    if (guarda && st.faseT > T_GIRO) occhi(x, base - h - 46, cw);
  }
  // Segnale bene visibile: occhi con raggi. Diventano rossi quando oltre il margine vede chi si muove.
  function occhi(x, y, cw) {
    const vede = S.cattivoVede(st);
    const pulsa = 1 + Math.sin(anim * 24) * 0.08;
    const r = Math.max(34, cw * 0.22) * pulsa;
    ctx.save();
    ctx.strokeStyle = vede ? '#ff3b3b' : '#ffb000'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + (i / 8) * Math.PI;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * (r * 2.2), y + Math.sin(a) * (r * 1.6)); ctx.lineTo(x + Math.cos(a) * (r * 3.1), y + Math.sin(a) * (r * 2.3)); ctx.stroke();
    }
    for (const dx of [-r * 0.85, r * 0.85]) {
      ctx.beginPath(); ctx.ellipse(x + dx, y, r * 0.78, r, 0, 0, 6.2832); pennello(ctx, '#fff', 6);
      ctx.beginPath(); ctx.arc(x + dx, y + r * 0.1, r * 0.38, 0, 6.2832); ctx.fillStyle = vede ? '#d81818' : '#222'; ctx.fill();
    }
    ctx.restore();
  }

  function marionettaPg(nome, x, p, alpha, fase, muove, extra = {}) {
    const asp = proporzione(nome), h = pgAlt(p), w = h * asp, piedi = pgPiedi(p);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(x, piedi + 4, w * 0.4, 9, 0, 0, 6.2832); ctx.fill();
    const pose = muove ? poseCorsa(fase, { velocita: 120, dir: 1 }) : { angSx: 0, angDx: 0, rimbalzo: 0, inclina: 0 };
    if (alpha < 1) ctx.globalAlpha = alpha;
    d.marionetta(nome, x + (extra.dx || 0), piedi, w, h, { rot: extra.rot || 0, sx: extra.sx || 1, sy: extra.sy || 1 }, pose);
    ctx.globalAlpha = 1;
    return { w, h, piedi };
  }

  function disegnaProtagonista(w) {
    const preso = st.preso > 0;
    const sc = preso ? 1 + Math.sin(anim * 30) * 0.04 : 1;
    const scuoti = preso ? Math.sin(anim * 60) * 6 : 0;
    const tr = marionettaPg(pers, corsia(w, rivale ? -1 : 0, st.p), st.p, 1, fasePg, st.muove, { dx: scuoti, sx: sc, sy: 2 - sc, rot: preso ? Math.sin(anim * 20) * 0.08 : 0 });
    const x = corsia(w, rivale ? -1 : 0, st.p);
    if (preso) { // smorfia: stelline che girano e una "X" rossa
      for (let i = 0; i < 3; i++) {
        const ang = anim * 9 + i * 2.094;
        percorsoStella(ctx, x + Math.cos(ang) * 46, tr.piedi - tr.h - 6 + Math.sin(ang) * 12, 15, 7, ang);
        pennello(ctx, '#ffd23f', 3);
      }
      ctx.beginPath(); ctx.arc(x, tr.piedi - tr.h - 56, 30, 0, 6.2832); pennello(ctx, '#ff4d4d', 5);
      testo(ctx, '!', x, tr.piedi - tr.h - 54, 44, '#fff');
    }
    if (rivale) { // freccia di "tu" sopra la testa
      const by = tr.piedi - tr.h - 18 + Math.sin(anim * 6) * 4;
      ctx.beginPath(); ctx.moveTo(x - 16, by - 24); ctx.lineTo(x + 16, by - 24); ctx.lineTo(x, by); ctx.closePath();
      pennello(ctx, '#2fc4ff', 4);
    }
  }
  function disegnaRivale(w) {
    if (!rivale || !rivale.visto) return;
    const x = corsia(w, 1, rivale.pVis);
    const tr = marionettaPg(rivale.pers, x, rivale.pVis, 0.55, rivale.fase || 0, rivale.m);
    const by = tr.piedi - tr.h - 18;
    ctx.beginPath(); ctx.moveTo(x - 16, by - 24); ctx.lineTo(x + 16, by - 24); ctx.lineTo(x, by); ctx.closePath();
    pennello(ctx, COLORE_RIVALE, 4);
    if (rivale.c) { ctx.beginPath(); ctx.arc(x, by - 60, 24, 0, 6.2832); pennello(ctx, '#ff4d4d', 4); testo(ctx, '!', x, by - 58, 34, '#fff'); }
  }

  // "1 2 3" grandi mentre e' di spalle, "stella" grande quando si gira
  function disegnaConto(w) {
    const cx = w / 2, cy = 175;
    if (st.fase === 'spalle' && st.conta > 0) {
      for (let i = 1; i <= 3; i++) { // tre pallini: quanti ne mancano a "stella"
        ctx.beginPath(); ctx.arc(cx + (i - 2) * 56, cy + 118, 16, 0, 6.2832);
        pennello(ctx, i <= st.conta ? '#ffd23f' : 'rgba(255,255,255,0.7)', 4);
      }
      const k = limita(contaT / 0.18, 0, 1), pop = 1 + (1 - k) * 0.5;
      testo(ctx, String(st.conta), cx, cy, 170 * pop, '#ffd23f');
    } else if (st.fase === 'guarda') {
      const k = limita(stellaT / 0.25, 0, 1), pop = 1 + (1 - k) * 0.6;
      percorsoStella(ctx, cx, cy, 120 * pop, 55 * pop, anim * 2);
      pennello(ctx, S.cattivoVede(st) ? '#ff4d4d' : '#ffd23f', 10);
    }
  }

  function disegna() {
    if (!st) return;
    const { W, H, s } = misure();
    ctx.save();
    ctx.scale(s, s);
    const w = W / s;
    sfondo(w);
    disegnaCattivo(w);
    disegnaConto(w);
    disegnaRivale(w);
    disegnaProtagonista(w);
    if (st.finita && st.arrivato && fx.festaT() > 0) {
      const k = limita(fx.festaT() / 1.2, 0, 1), sc = (1 - k) + 0.4;
      percorsoStella(ctx, w / 2, 560, 150 * sc, 68 * sc, anim * 2);
      pennello(ctx, '#ffd23f', 10);
    }
    fx.disegnaParticelle();
    ctx.restore();
    // bordo rosso: lui ti vede (se muovi ora vieni riportata indietro)
    if (S.cattivoVede(st) && !st.finita) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,50,50,0.65)'; ctx.lineWidth = Math.max(10, Math.min(W, H) * 0.03);
      ctx.strokeRect(0, 0, W, H); ctx.restore();
    }
    const lampo = fx.lampo();
    if (lampo > 0) { ctx.fillStyle = 'rgba(255, 60, 60, ' + (lampo * 0.8) + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // HUD in pixel dello schermo. In due tempo e punteggi li disegna la schermata di partita.
  function disegnaHud() {
    if (!st || st.versus) return;
    const { W, ins, S: Sb } = misure();
    const x0 = ins.l + 36 + Sb * 2, x1 = W - ins.r - 16 - Sb * 0.5;
    const bw = limita(x1 - x0, 80, 360), bh = Math.max(22, Sb * 0.36);
    const bx = x1 - bw, y = ins.t + 12 + Sb / 2 - bh / 2;
    ctx.save();
    ctx.beginPath(); // barra: quanta strada hai fatto
    d.rrect(ctx, bx, y, bw, bh, bh / 2); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
    if (st.p > 0) { d.rrect(ctx, bx, y, Math.max(bh, bw * st.p), bh, bh / 2); ctx.fillStyle = '#5bd16a'; ctx.fill(); }
    d.rrect(ctx, bx, y, bw, bh, bh / 2); tratto(ctx, 4);
    icone.stella(ctx, bx + bw, y + bh / 2, bh * 2);
    ctx.restore();
    testo(ctx, st.t.toFixed(1), bx + bw / 2, y + bh + bh * 0.9, bh * 1.2, '#fff');
    if (!st.tieni && !st.finita) { // aiuto senza parole: cerchio che pulsa in basso
      const { H } = misure();
      const r = Sb * (0.7 + Math.sin(anim * 5) * 0.08);
      ctx.save(); ctx.beginPath(); ctx.arc(W / 2, H - ins.b - r * 1.6, r, 0, 6.2832);
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill(); tratto(ctx, 5); ctx.restore();
    }
  }

  return {
    inizia, ferma, ridimensiona, impostaRivale, tieni, aggiorna, disegna, disegnaHud,
    stato: () => st,
    get finita() { return !!(st && st.finita); },
    get fineT() { return fineT; },
  };
}
