// Scappa!: disegno, input e suoni della corsa laterale.
// Le regole stanno in logica-corsa.js (pure). Questo file non importa gioco.js (niente cicli):
// riceve da gioco.js tutto cio' che serve (contesto, audio, icone, effetti) tramite creaCorsa(d).
import * as C from './logica-corsa.js';

const CONTORNO = '#3b2a4d';
const ALTEZZA_CATTIVO = 250;
const SUOLO = C.TERRA_Y - 12; // il prato comincia un po' sopra i piedi
const mod = (a, n) => ((a % n) + n) % n;

export function creaCorsa(d) {
  const { ctx, audio, icone, spriteOggetti, disegnaSprite, rrect, pennello, tratto, percorsoStella, testo, limita, proporzione, fx } = d;
  let st = null;
  let personaggio = 'a';
  let anim = 0; // tempo per le animazioni (si ferma in pausa)
  let gapVis = 0; // posizione "morbida" del cattivo
  let giroT = 99; // tempo dall'ultimo doppio salto (per la capriola)
  let fineT = 0;
  const mani = new WeakMap(); // dove stava il cattivo quando ha lanciato

  const misure = () => d.dim();

  // ---------- ciclo di vita ----------
  function inizia(livello, pers) {
    const { W, s } = misure();
    personaggio = pers;
    st = C.creaStatoCorsa({ livello, w: W / s });
    anim = 0; gapVis = st.gap; giroT = 99; fineT = 0;
  }
  function ferma() { st = null; }
  function ridimensiona() {
    if (!st) return;
    const { W, s } = misure();
    C.ridimensiona(st, W / s);
  }

  // ---------- eventi della logica -> suoni ed effetti ----------
  function eventi(lista) {
    for (const e of lista) {
      const px = st.pg.x;
      switch (e.tipo) {
        case 'salto':
          audio.suona('salto', 0);
          fx.scintille(px, C.TERRA_Y, 4, '#ffffff');
          break;
        case 'doppio':
          audio.suona('salto', 1);
          fx.scintille(px, C.TERRA_Y - st.pg.y, 7, '#fff3a8');
          giroT = 0;
          break;
        case 'stella':
          audio.suona('presa', e.n);
          fx.scintille(px + e.dx, C.TERRA_Y - e.y, 8, '#ffd23f');
          fx.rimbalza();
          break;
        case 'cuore':
          audio.suona('presa', 4);
          fx.scintille(px + e.dx, C.TERRA_Y - e.y, 12, '#ff5c8a');
          fx.rimbalza();
          break;
        case 'festa':
          audio.suona('festa');
          fx.coriandoli(st.w / 2, 260, 70, st.w * 0.8);
          fx.festa();
          break;
        case 'lancio': audio.suona('lancio'); break;
        case 'cade':
          fx.scintille(px + e.dx, C.TERRA_Y - 20, 10, e.oggetto === 'fango' ? '#7a4a2e' : '#8b6fcf');
          break;
        case 'colpo':
          audio.suona('cattivo');
          fx.scintille(px, C.TERRA_Y - 90 - st.pg.y, 8, '#8b6fcf');
          fx.scuoti(st.cfg.vite != null);
          break;
        case 'gameover': audio.suona('gameover'); break;
        default: break;
      }
    }
  }

  function tocco() {
    if (!st || st.finita) return;
    eventi(C.salta(st));
  }

  function aggiorna(dt, rng) {
    if (!st) return;
    anim += dt;
    giroT += dt;
    eventi(C.aggiorna(st, dt, rng));
    gapVis += (st.gap - gapVis) * Math.min(1, dt * 6);
    if (st.finita) fineT += dt;
  }

  // ---------- disegno: sfondo con parallasse ----------
  function nuvola(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832); ctx.arc(x + r * 1.1, y - r * 0.4, r * 1.2, 0, 6.2832); ctx.arc(x + r * 2.3, y, r * 0.95, 0, 6.2832);
    ctx.fill();
  }
  function colline(offset, base, ampl, periodo, fase, colore) {
    const w = st.w;
    ctx.fillStyle = colore;
    ctx.beginPath();
    ctx.moveTo(0, 1000);
    for (let x = 0; x <= w + 20; x += 20) {
      const u = (x + offset) / periodo;
      ctx.lineTo(x, base - ampl * (Math.sin(u + fase) * 0.7 + Math.sin(u * 2.3 + fase * 2) * 0.3));
    }
    ctx.lineTo(w + 20, 1000);
    ctx.closePath();
    ctx.fill();
  }
  function sfondo() {
    const w = st.w, dist = st.distanza;
    const cielo = ctx.createLinearGradient(0, 0, 0, 1000);
    cielo.addColorStop(0, '#79c9ff');
    cielo.addColorStop(0.6, '#cdeeff');
    cielo.addColorStop(1, '#fff3cf');
    ctx.fillStyle = cielo; ctx.fillRect(0, 0, w, 1000);
    ctx.fillStyle = 'rgba(255, 238, 150, 0.35)'; ctx.beginPath(); ctx.arc(w * 0.84, 170, 110, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(w * 0.84, 170, 64, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 6; i++) {
      const lungo = w + 500;
      const x = mod(i * 0.173 * lungo - dist * (0.05 + (i % 3) * 0.02), lungo) - 250;
      nuvola(x, 120 + (i % 3) * 85 + i * 12, 34 + (i % 4) * 9);
    }
    colline(dist * 0.1, 660, 60, 170, 0.4, '#bfe6c8');
    colline(dist * 0.25, 740, 50, 130, 1.7, '#a8e08a');
    // prato
    const prato = ctx.createLinearGradient(0, SUOLO, 0, 1000);
    prato.addColorStop(0, '#8be05f'); prato.addColorStop(1, '#4fb840');
    ctx.fillStyle = prato; ctx.fillRect(0, SUOLO, w, 1000 - SUOLO);
    ctx.fillStyle = '#b6f08a'; ctx.fillRect(0, SUOLO, w, 8);
    // fiori e ciuffi che scorrono alla velocita' del terreno
    const passo = 120;
    const k0 = Math.floor((dist - st.pg.x) / passo) - 1, k1 = Math.ceil((dist + w) / passo) + 1;
    const fiori = ['#ff8fb1', '#ffd23f', '#ffffff', '#b48cff'];
    for (let k = k0; k <= k1; k++) {
      const x = st.pg.x + (k * passo + ((k * 37) % 50) - dist);
      const y = C.TERRA_Y + 28 + mod(k * 53, 70);
      ctx.fillStyle = 'rgba(40, 120, 40, 0.35)';
      ctx.fillRect(x - 16, y + 8, 32, 5);
      ctx.fillStyle = fiori[mod(k, 4)]; ctx.beginPath(); ctx.arc(x, y, 8, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 6.2832); ctx.fill();
    }
  }

  // ---------- ostacoli disegnati da codice (pastello, contorno scuro) ----------
  function disegnaOstacolo(tipo, x, base, w, h) {
    ctx.save();
    ctx.translate(x, base);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath(); ctx.ellipse(0, 4, w * 0.62, 9, 0, 0, 6.2832); ctx.fill();
    if (tipo === 'sasso') {
      ctx.beginPath();
      ctx.moveTo(-w * 0.62, 0);
      ctx.bezierCurveTo(-w * 0.66, -h * 1.2, -w * 0.1, -h * 1.5, w * 0.22, -h * 1.3);
      ctx.bezierCurveTo(w * 0.62, -h * 1.1, w * 0.68, -h * 0.2, w * 0.6, 0);
      ctx.closePath();
      pennello(ctx, '#bdb7cf', 6);
      ctx.beginPath(); ctx.ellipse(-w * 0.18, -h * 0.95, w * 0.17, h * 0.17, -0.5, 0, 6.2832); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(w * 0.12, -h * 0.35); ctx.lineTo(w * 0.24, -h * 0.7); ctx.lineTo(w * 0.18, -h * 0.9);
      ctx.strokeStyle = 'rgba(59,42,77,0.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.stroke();
    } else if (tipo === 'cespuglio') {
      const cerchi = [[-w * 0.3, -h * 0.5, w * 0.3], [w * 0.28, -h * 0.55, w * 0.33], [0, -h * 0.95, w * 0.34]];
      ctx.strokeStyle = CONTORNO; ctx.lineWidth = 12;
      for (const [cx, cy, r] of cerchi) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.2832); ctx.stroke(); }
      ctx.fillStyle = '#5bd16a';
      for (const [cx, cy, r] of cerchi) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.2832); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(-w * 0.08, -h * 1.15, w * 0.1, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#ff8fb1';
      for (const [bx, by] of [[-0.3, -0.45], [0.3, -0.7], [0.05, -0.95]]) { ctx.beginPath(); ctx.arc(bx * w, by * h, 5, 0, 6.2832); ctx.fill(); }
    } else if (tipo === 'tronchetto') {
      rrect(ctx, -w * 0.5, -h * 1.05, w, h * 1.05, w * 0.12);
      pennello(ctx, '#c08a57', 6);
      ctx.strokeStyle = 'rgba(90,50,20,0.45)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (const vx of [-0.22, 0.12]) { ctx.beginPath(); ctx.moveTo(vx * w, -h * 0.85); ctx.lineTo(vx * w + 4, -h * 0.15); ctx.stroke(); }
      ctx.beginPath(); ctx.ellipse(0, -h * 1.05, w * 0.5, w * 0.17, 0, 0, 6.2832);
      pennello(ctx, '#e8bd8a', 5);
      ctx.beginPath(); ctx.ellipse(0, -h * 1.05, w * 0.26, w * 0.09, 0, 0, 6.2832);
      ctx.strokeStyle = 'rgba(150,90,40,0.7)'; ctx.lineWidth = 3; ctx.stroke();
    } else { // pozzanghera
      ctx.beginPath(); ctx.ellipse(0, -h * 0.25, w * 0.62, h * 1.1, 0, 0, 6.2832);
      pennello(ctx, '#7ed0ff', 5);
      ctx.beginPath(); ctx.ellipse(-w * 0.15, -h * 0.4, w * 0.22, h * 0.35, 0, 0, 6.2832);
      ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fill();
    }
    ctx.restore();
  }

  // ---------- personaggi ----------
  // x (centro) del cattivo per un dato "gap" 0..1. Con gap 0 e' addosso a lei; con gap 1 e' lontano,
  // anche mezzo fuori dallo schermo a sinistra (in verticale c'e poco spazio), ma sempre piu' indietro di prima.
  function posCattivo(gap) {
    const g = limita(gap == null ? gapVis : gap, 0, 1);
    const aspC = proporzione('cattivo'), aspP = proporzione('a');
    const cw = ALTEZZA_CATTIVO * aspC, pw = C.PG_DISEGNO * aspP;
    const vicino = st.pg.x - pw * 0.35 - cw * 0.3;
    const lontano = Math.min(vicino - cw * 0.5, Math.max(vicino - cw * 0.75, -cw * 0.1));
    return { x: vicino + (lontano - vicino) * g, cw };
  }
  function caricaAttuale() {
    let carica = 0;
    for (const pe of st.pericoli) {
      if (pe.kind === 'lancio' && pe.fase === 'avviso') {
        carica = Math.max(carica, limita(1 - (pe.tLancio - st.t) / C.T_AVVISO, 0, 1));
      }
    }
    return carica;
  }
  function disegnaCattivo() {
    const { x, cw } = posCattivo();
    const carica = caricaAttuale();
    const corre = st.finita ? 6 : 11;
    const sq = Math.sin(carica * Math.PI * 0.9);
    const su = Math.abs(Math.sin(anim * corre)) * 14;
    const inclina = 0.16 + Math.sin(anim * corre) * 0.05;
    disegnaSprite('cattivo', x, C.TERRA_Y - su, cw, ALTEZZA_CATTIVO, {
      rot: inclina, sx: 1 + 0.25 * sq, sy: 1 - 0.3 * sq,
    });
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath(); ctx.ellipse(x, C.TERRA_Y + 4, cw * 0.4, 10, 0, 0, 6.2832); ctx.fill();
    if (carica > 0) {
      const b = 1 + Math.sin(anim * 30) * 0.12;
      ctx.beginPath(); ctx.arc(x + cw * 0.3, C.TERRA_Y - ALTEZZA_CATTIVO - 36, 44 * b, 0, 6.2832);
      pennello(ctx, '#fff3a8', 6);
      testo(ctx, '!', x + cw * 0.3, C.TERRA_Y - ALTEZZA_CATTIVO - 34, 70 * b, '#ff4d4d');
    }
  }
  function disegnaProtagonista() {
    const p = st.pg;
    const asp = proporzione(personaggio);
    const w = C.PG_DISEGNO * asp, h = C.PG_DISEGNO;
    const t = anim;
    const tr = fx.trema();
    const tx = tr > 0 ? Math.sin(t * 70) * 10 * (tr / 0.6) : 0;
    // ombra: piu' piccola quando e' in alto
    const k = limita(1 - p.y / 500, 0.3, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(p.x, C.TERRA_Y + 4, w * 0.4 * k, 10 * k, 0, 0, 6.2832); ctx.fill();
    let rot, sx, sy, su = 0;
    if (p.aria) {
      rot = limita(-p.vy / 5000, -0.22, 0.22);
      const st2 = 1 + Math.min(Math.abs(p.vy) / 9000, 0.12);
      sy = st2; sx = 1 / st2;
      if (giroT < 0.5) rot -= (giroT / 0.5) * 6.2832;
    } else {
      su = Math.abs(Math.sin(t * 13)) * 9;
      rot = Math.sin(t * 13) * 0.05;
      sx = 1; sy = 1 + Math.sin(t * 26) * 0.025;
    }
    if (st.invuln > 0 && Math.floor(t * 14) % 2 === 1) ctx.globalAlpha = 0.4;
    disegnaSprite(personaggio, p.x + tx, C.TERRA_Y - p.y - su, w, h, { rot, sx, sy });
    ctx.globalAlpha = 1;
    // smorfia: stelline che girano sopra la testa
    if (st.smorfia > 0) {
      const a = limita(st.smorfia / C.T_SMORFIA * 1.5, 0, 1);
      ctx.globalAlpha = a;
      for (let i = 0; i < 3; i++) {
        const ang = t * 9 + i * 2.094;
        percorsoStella(ctx, p.x + Math.cos(ang) * 46, C.TERRA_Y - p.y - h - 6 + Math.sin(ang) * 12, 15, 7, ang);
        pennello(ctx, '#ffd23f', 3);
      }
      ctx.globalAlpha = 1;
    }
  }

  function disegnaPremio(pr) {
    const x = st.pg.x + pr.s - st.distanza;
    if (x < -80 || x > st.w + 80) return;
    const sp = spriteOggetti[pr.tipo];
    const dim = pr.r * 2.5;
    const y = C.TERRA_Y - pr.y + Math.sin(anim * 4 + pr.s * 0.01) * 6;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(anim * 3 + pr.s * 0.02) * 0.25);
    if (sp) ctx.drawImage(sp, -dim / 2, -dim / 2, dim, dim);
    else { ctx.beginPath(); ctx.arc(0, 0, pr.r, 0, 6.2832); pennello(ctx, pr.tipo === 'stella' ? '#ffd23f' : '#ff5c8a', 5); }
    ctx.restore();
  }

  function disegnaLancio(pe) {
    if (pe.fase === 'dormiente' || pe.fase === 'fatto') return;
    const xL = st.pg.x + pe.s - st.distanza; // dove cadra' (si muove col terreno)
    const sp = spriteOggetti[pe.tipo];
    let u = 0;
    if (pe.fase === 'volo') u = limita((st.t - pe.tLancio) / C.T_VOLO, 0, 1);
    // ombra: dove cadra', sempre visibile da quando il cattivo carica
    const pre = pe.fase === 'avviso' ? 0.3 : 0.3 + 0.7 * u;
    ctx.fillStyle = 'rgba(90, 40, 140, ' + (0.22 * pre + 0.1) + ')';
    ctx.beginPath(); ctx.ellipse(xL, C.TERRA_Y + 6, 54 * pre + 18, 13 * pre + 4, 0, 0, 6.2832); ctx.fill();
    if (pe.fase === 'volo') {
      let m = mani.get(pe);
      if (!m) { const { x } = posCattivo(); m = { x: x + 40, y: C.TERRA_Y - 170 }; mani.set(pe, m); }
      const x = m.x + (xL - m.x) * u;
      const y = m.y + (C.TERRA_Y - 40 - m.y) * u - 330 * 4 * u * (1 - u);
      const dim = 130;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(u * 7);
      ctx.fillStyle = 'rgba(90, 40, 140, 0.25)';
      ctx.beginPath(); ctx.arc(0, 0, dim * 0.5, 0, 6.2832); ctx.fill();
      if (sp) ctx.drawImage(sp, -dim / 2, -dim / 2, dim, dim);
      else { ctx.beginPath(); ctx.arc(0, 0, 40, 0, 6.2832); pennello(ctx, '#7a4a2e', 5); }
      ctx.restore();
    }
  }

  function disegna() {
    if (!st) return;
    const { W, H, s } = misure();
    ctx.save();
    ctx.scale(s, s);
    sfondo();
    for (const pr of st.premi) if (!pr.presa) disegnaPremio(pr);
    for (const pe of st.pericoli) {
      if (pe.kind === 'ostacolo') {
        const x = st.pg.x + pe.s - st.distanza;
        if (x > -120 && x < st.w + 120) disegnaOstacolo(pe.tipo, x, C.TERRA_Y, pe.w, pe.h);
      } else {
        disegnaLancio(pe);
      }
    }
    disegnaCattivo();
    disegnaProtagonista();
    const fT = fx.festaT();
    if (fT > 0) {
      const k = limita(fT / 1.2, 0, 1);
      const sc = (1 - k) + 0.4;
      ctx.globalAlpha = Math.min(1, k * 2);
      percorsoStella(ctx, st.w / 2, 420, 150 * sc, 68 * sc, anim * 2);
      pennello(ctx, '#ffd23f', 10);
      ctx.globalAlpha = 1;
    }
    fx.disegnaParticelle();
    ctx.restore();
    const lampo = fx.lampo();
    if (lampo > 0) { ctx.fillStyle = 'rgba(255, 60, 60, ' + (lampo * 0.8) + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ---------- HUD (in pixel dello schermo) ----------
  function disegnaHud() {
    const { W, ins, S } = misure();
    if (st.cfg.id === 'sfida') {
      const hs = Math.max(26, S * 0.45);
      const destra = W - ins.r - 16;
      for (let i = 0; i < C.VITE_MAX; i++) icone.cuore(ctx, destra - hs * 0.5 - (C.VITE_MAX - 1 - i) * hs * 1.15, ins.t + 12 + hs * 0.5, hs, i < st.vite);
      const riga1 = ins.t + 12 + hs * 1.2 + hs * 0.6;
      icone.bandiera(ctx, destra - hs * 0.6, riga1, hs * 1.2);
      testo(ctx, String(st.metri), destra - hs * 1.4, riga1, hs * 1.1, '#fff', 'right');
      const riga2 = riga1 + hs * 1.35;
      icone.stella(ctx, destra - hs * 0.6, riga2, hs * 1.1);
      testo(ctx, String(st.stelle), destra - hs * 1.4, riga2, hs * 1.0, '#ffe27a', 'right');
    } else {
      const x0 = ins.l + 36 + S * 2, x1 = W - ins.r - 16 - S * 0.5;
      const bw = limita(x1 - x0, 80, 360), bh = Math.max(22, S * 0.36);
      const bx = x1 - bw, y = ins.t + 12 + S / 2 - bh / 2;
      const f = (st.stelle % C.STELLE_FESTA) / C.STELLE_FESTA;
      rrect(ctx, bx, y, bw, bh, bh / 2); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
      if (f > 0) { rrect(ctx, bx, y, Math.max(bh, bw * f), bh, bh / 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); }
      rrect(ctx, bx, y, bw, bh, bh / 2); tratto(ctx, 4);
      icone.stella(ctx, bx + bw, y + bh / 2, bh * 2);
      testo(ctx, String(st.stelle), bx + bw / 2, y + bh + bh * 0.8, bh * 1.3, '#fff');
    }
  }

  return {
    inizia, ferma, ridimensiona, tocco, aggiorna, disegna, disegnaHud,
    stato: () => st,
    posCattivo,
    get finita() { return !!(st && st.finita); },
    get fineT() { return fineT; },
  };
}
