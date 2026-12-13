// Rimozione delle righe del quaderno PER GEOMETRIA: individua file di pixel "sottili e piu' scuri della carta"
// che si estendono per gran parte del foglio (proiezione per strisce + concatenamento + fit polinomiale),
// poi, solo nella fascia della riga, interpola il colore dai pixel sopra/sotto la fascia.
// Cosi' le mani/scarpe azzurre non spariscono: il colore non decide cosa e' riga, lo decide la posizione.

function luminanza(rgb, n) { const l = new Float32Array(n); for (let i = 0; i < n; i++) l[i] = 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2]; return l; }

function trasponi(rgb, w, h) { const o = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 3, d = (x * h + y) * 3; o[d] = rgb[s]; o[d + 1] = rgb[s + 1]; o[d + 2] = rgb[s + 2]; } return o; }

function fitPoli(pts, grado) { // minimi quadrati con normalizzazione; pts = [[x,y]]
  const n = grado + 1; const A = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (const [x, y] of pts) { const t = x / 1000; const pw = []; let p = 1; for (let i = 0; i < 2 * n; i++) { pw.push(p); p *= t; }
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += pw[i + j]; A[i][n] += pw[i] * y; } }
  for (let i = 0; i < n; i++) { let m = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r; [A[i], A[m]] = [A[m], A[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; } }
  const co = A.map((r, i) => r[n] / r[i]); return x => { const t = x / 1000; let v = 0, p = 1; for (const c of co) { v += c * p; p *= t; } return v; };
}

// Lavora in orizzontale: rgb di w x h. Restituisce quante righe ha rimosso.
function rimuoviOrizzontali(rgb, w, h, opz) {
  const { striscia = 40, soglia = 20, minLung = 700, mezza = 3, scartaMarker = 55, tolFus = 3, log } = opz;
  const lum = luminanza(rgb, w * h);
  // d = quanto un pixel e' piu' scuro di sopra e sotto (a +-7..8 px): rileva strutture sottili orizzontali
  const f = new Uint8Array(w * h);
  for (let y = 9; y < h - 9; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; const A = (lum[i - 8 * w] + lum[i - 7 * w]) / 2, B = (lum[i + 7 * w] + lum[i + 8 * w]) / 2;
    if (Math.min(A, B) - lum[i] > soglia) f[i] = 1;
  }
  const ns = Math.floor(w / striscia); const cand = []; // cand[s] = lista di y
  for (let s = 0; s < ns; s++) {
    const F = new Float32Array(h);
    for (let y = 0; y < h; y++) { let c = 0; const o = y * w + s * striscia; for (let k = 0; k < striscia; k++) c += f[o + k]; F[y] = c / striscia; }
    const lst = []; let y = 2;
    while (y < h - 2) {
      if (F[y] >= 0.4) { let y1 = y, sum = 0, ws = 0; while (y1 < h && F[y1] >= 0.25) { sum += y1 * F[y1]; ws += F[y1]; y1++; } if (y1 - y <= 9) lst.push(sum / ws); y = y1 + 1; } else y++;
    }
    cand.push(lst);
  }
  // concatenamento: da ogni candidato non usato, estende a destra con predizione di pendenza (salta fino a 14 strisce)
  const usato = cand.map(l => l.map(() => false)); const catene = [];
  for (let s = 0; s < ns; s++) for (let k = 0; k < cand[s].length; k++) {
    if (usato[s][k]) continue; usato[s][k] = true; const pts = [[s * striscia + striscia / 2, cand[s][k]]]; let gap = 0;
    for (let s2 = s + 1; s2 < ns; s2++) {
      const xx = s2 * striscia + striscia / 2; const rec = pts.slice(-8); let pred = rec[rec.length - 1][1];
      if (rec.length >= 4) { const f1 = fitPoli(rec, 1); pred = f1(xx); }
      let best = -1, bd = 2.2 + gap * 0.5; for (let k2 = 0; k2 < cand[s2].length; k2++) { if (usato[s2][k2]) continue; const d = Math.abs(cand[s2][k2] - pred); if (d < bd) { bd = d; best = k2; } }
      if (best >= 0) { usato[s2][best] = true; pts.push([xx, cand[s2][best]]); gap = 0; } else { gap++; if (gap > 14) break; }
    }
    const span = pts[pts.length - 1][0] - pts[0][0];
    if (span >= 100) catene.push({ pts, span });
  }
  // fusione: le catene corte che stanno sul polinomio di una lunga (il disegno ha interrotto la riga) si uniscono
  const lunghe = catene.filter(c => c.span >= minLung); const corte = catene.filter(c => c.span < minLung);
  for (const L of lunghe) L.fn = fitPoli(L.pts, 3);
  for (const c of corte) { let best = null, be = tolFus; for (const L of lunghe) { const e = Math.max(...c.pts.map(([x, y]) => Math.abs(L.fn(x) - y))); if (e < be) { be = e; best = L; } } if (best) { best.extra = (best.extra || []).concat(c.pts); } }
  for (const L of lunghe) if (L.extra) { L.pts = L.pts.concat(L.extra).sort((a, b) => a[0] - b[0]); }
  const catenePts = lunghe.map(c => c.pts);
  let rimosse = 0; const centri = []; const out = new Uint8Array(rgb);
  for (const pts0 of catenePts) {
    // y(x): interpolazione lineare tra i punti della catena (mediana su 5) -> segue le curvature del foglio
    const P = pts0.map(p => [p[0], p[1]]); const Ps = P.map((p, i) => { const w5 = P.slice(Math.max(0, i - 2), i + 3).map(q => q[1]).sort((u, v) => u - v); return [p[0], w5[w5.length >> 1]]; });
    const fnx = x => { if (x <= Ps[0][0]) return Ps[0][1]; if (x >= Ps[Ps.length - 1][0]) return Ps[Ps.length - 1][1]; let j = 1; while (Ps[j][0] < x) j++; const t = (x - Ps[j - 1][0]) / (Ps[j][0] - Ps[j - 1][0]); return Ps[j - 1][1] * (1 - t) + Ps[j][1] * t; };
    const x0 = Math.max(0, Ps[0][0] - striscia), x1 = Math.min(w - 1, Ps[Ps.length - 1][0] + striscia);
    for (let x = Math.floor(x0); x <= x1; x++) {
      const yc = Math.round(fnx(x)); const lo = yc - 8, hi = yc + 8; if (lo < 0 || hi >= h) continue;
      // fascia centrale: sostituisce sempre (tranne marker nero); fascia larga: solo pixel "sottili scuri" (f), con riferimento locale
      for (let y = lo; y <= hi; y++) {
        const i = y * w + x; if (lum[i] < scartaMarker) continue;
        const centrale = Math.abs(y - yc) <= mezza;
        if (centrale) { // contorno quasi verticale che attraversa la riga: scuro sopra e sotto la fascia, rispetto alla carta accanto -> si conserva
          const ya0 = yc - mezza - 2, yb0 = yc + mezza + 2; const xl = Math.max(0, x - 12), xr = Math.min(w - 1, x + 12);
          const rif = (lum[ya0 * w + xl] + lum[ya0 * w + xr] + lum[yb0 * w + xl] + lum[yb0 * w + xr]) / 4;
          if (lum[ya0 * w + x] < rif - 25 && lum[yb0 * w + x] < rif - 25) continue;
        }
        let flag = false; if (!centrale) for (let k = -2; k <= 2; k++) if (f[(y + k) * w + x]) { flag = true; break; }
        if (!centrale && !flag) continue;
        let ya = y - 1, yb = y + 1;
        const bad = yy => Math.abs(yy - yc) <= mezza + 1 || [-2, -1, 0, 1, 2].some(k => f[(yy + k) * w + x]);
        while (ya > lo - 4 && bad(ya)) ya--; while (yb < hi + 4 && bad(yb)) yb++;
        if (ya < 0 || yb >= h) continue;
        const t = (y - ya) / (yb - ya);
        for (let c = 0; c < 3; c++) out[i * 3 + c] = rgb[(ya * w + x) * 3 + c] * (1 - t) + rgb[(yb * w + x) * 3 + c] * t + 0.5;
      }
    }
    rimosse++;
  }
  rgb.set(out);
  // secondo passaggio: componenti connesse di pixel "sottili scuri" (f) che sono lunghe, quasi orizzontali e DRITTE
  // (residui di riga non coperti dalle catene). I contorni del disegno sono curvi/corti: non passano il test di rettilineita'.
  const { minLarg = 90, rettMax = 2.4, pendMax = 0.15 } = opz; const lum2 = luminanza(out, w * h); const f2 = new Uint8Array(w * h);
  for (let y = 9; y < h - 9; y++) for (let x = 0; x < w; x++) { const i = y * w + x; const A = (lum2[i - 8 * w] + lum2[i - 7 * w]) / 2, B = (lum2[i + 7 * w] + lum2[i + 8 * w]) / 2; if (Math.min(A, B) - lum2[i] > soglia * 0.8) f2[i] = 1; }
  const g = new Uint8Array(w * h); // f2 dilatata orizzontalmente di +-3 per unire le interruzioni
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (f2[y * w + x]) for (let k = -3; k <= 3; k++) { const xx = x + k; if (xx >= 0 && xx < w) g[y * w + xx] = 1; }
  const lab = new Uint8Array(w * h); const m2 = new Uint8Array(w * h); const stack = new Int32Array(w * h); let nComp = 0, nRem = 0;
  for (let i0 = 0; i0 < w * h; i0++) {
    if (!g[i0] || lab[i0]) continue; let sp = 0; stack[sp++] = i0; lab[i0] = 1; const px = [];
    let minx = w, maxx = 0;
    while (sp) { const i = stack[--sp]; px.push(i); const x = i % w, y = (i - x) / w; if (x < minx) minx = x; if (x > maxx) maxx = x;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (g[j] && !lab[j]) { lab[j] = 1; stack[sp++] = j; } } }
    nComp++; if (maxx - minx < minLarg) continue;
    // regressione y su x con il centro di ogni colonna
    const sx = new Map(); for (const i of px) { const x = i % w, y = (i - x) / w; const e = sx.get(x); if (e) { e.s += y; e.n++; } else sx.set(x, { s: y, n: 1 }); }
    const P = [...sx].map(([x, e]) => [x, e.s / e.n]); if (P.length < minLarg * 0.6) continue;
    const fn = fitPoli(P, 1); const rms = Math.sqrt(P.reduce((a, [x, y]) => a + (fn(x) - y) ** 2, 0) / P.length); const pend = Math.abs(fn(maxx) - fn(minx)) / (maxx - minx);
    if (rms > rettMax || pend > pendMax) continue;
    nRem++; for (const i of px) if (f2[i]) m2[i] = 1;
  }
  for (let y = 12; y < h - 12; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; const bad = yy => m2[yy * w + x] || m2[(yy - 1) * w + x] || m2[(yy + 1) * w + x];
    if (!bad(y) || lum2[i] < scartaMarker) continue;
    let ya = y - 1, yb = y + 1; while (ya > y - 10 && bad(ya)) ya--; while (yb < y + 10 && bad(yb)) yb++;
    const t = (y - ya) / (yb - ya); for (let c = 0; c < 3; c++) rgb[i * 3 + c] = out[(ya * w + x) * 3 + c] * (1 - t) + out[(yb * w + x) * 3 + c] * t + 0.5;
  }
  if (log) log(`  residui rettilinei rimossi: ${nRem} (componenti ${nComp})`);
  if (log) log(`  righe rilevate: ${rimosse}`);
  return centri;
}

export function rimuoviRighe(img, opz = {}) {
  const { width: w, height: h, rgb } = img;
  const o1 = rimuoviOrizzontali(rgb, w, h, { ...opz, log: opz.log });
  // verticali: stessa logica sull'immagine trasposta (margini del quaderno)
  const t = trasponi(rgb, w, h);
  rimuoviOrizzontali(t, h, w, { ...opz, minLung: opz.minLungV ?? 600, soglia: opz.sogliaV ?? 14, tolFus: 1.5, log: opz.log && (m => opz.log(m + ' (verticali)')) });
  const back = trasponi(t, h, w); rgb.set(back);
  return o1;
}
