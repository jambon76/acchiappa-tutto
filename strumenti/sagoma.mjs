// Operazioni su maschere/immagini per lo scontorno: morfologia, riempimento da bordo, componenti, poligoni,
// normalizzazione del bianco carta, effetto adesivo (bordo bianco + ombra).

export function dilata(m, w, h, r) { // quadrato (2r+1), fuori immagine = 0
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h);
  const ps = new Int32Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) { ps[0] = 0; for (let x = 0; x < w; x++) ps[x + 1] = ps[x] + m[y * w + x]; for (let x = 0; x < w; x++) { const a = Math.max(0, x - r), b = Math.min(w, x + r + 1); t[y * w + x] = ps[b] - ps[a] > 0 ? 1 : 0; } }
  for (let x = 0; x < w; x++) { ps[0] = 0; for (let y = 0; y < h; y++) ps[y + 1] = ps[y] + t[y * w + x]; for (let y = 0; y < h; y++) { const a = Math.max(0, y - r), b = Math.min(h, y + r + 1); o[y * w + x] = ps[b] - ps[a] > 0 ? 1 : 0; } }
  return o;
}
export function erodi(m, w, h, r) { const n = new Uint8Array(w * h); for (let i = 0; i < n.length; i++) n[i] = m[i] ? 0 : 1; const d = dilata(n, w, h, r); for (let i = 0; i < n.length; i++) d[i] = d[i] ? 0 : 1; return d; }
export const chiudi = (m, w, h, r) => erodi(dilata(m, w, h, r), w, h, r);

// Sfondo = pixel non-maschera raggiungibili dal bordo (4-connessione)
export function sfondoDaBordo(m, w, h) {
  const bg = new Uint8Array(w * h); const st = new Int32Array(w * h); let sp = 0;
  const seed = i => { if (!m[i] && !bg[i]) { bg[i] = 1; st[sp++] = i; } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); } for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (sp) { const i = st[--sp]; const x = i % w, y = (i - x) / w; if (x > 0) seed(i - 1); if (x < w - 1) seed(i + 1); if (y > 0) seed(i - w); if (y < h - 1) seed(i + w); }
  return bg;
}

export function componenti(m, w, h) { // 8-connessione; ritorna {lab, aree}
  const lab = new Int32Array(w * h); const aree = [0]; const st = new Int32Array(w * h); let n = 0;
  for (let i0 = 0; i0 < w * h; i0++) { if (!m[i0] || lab[i0]) continue; n++; let sp = 0, a = 0; st[sp++] = i0; lab[i0] = n;
    while (sp) { const i = st[--sp]; a++; const x = i % w, y = (i - x) / w; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (m[j] && !lab[j]) { lab[j] = n; st[sp++] = j; } } }
    aree.push(a); }
  return { lab, aree, n };
}

export function poligono(m, w, h, pts, val, x0, y0, s) { // pts in coordinate pagina; riempimento even-odd
  const P = pts.map(([x, y]) => [(x - x0) * s, (y - y0) * s]); const ymin = Math.max(0, Math.floor(Math.min(...P.map(p => p[1])))), ymax = Math.min(h - 1, Math.ceil(Math.max(...P.map(p => p[1]))));
  for (let y = ymin; y <= ymax; y++) { const yc = y + 0.5; const xs = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
    xs.sort((p, q) => p - q); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(w - 1, Math.floor(xs[k + 1] - 0.5)); x++) m[y * w + x] = val; }
}

// Normalizzazione del bianco carta: stima il colore carta locale (pixel piu' chiaro per cella, max-filter, sfocatura) e porta la carta a ~250.
export function normalizzaCarta(rgb, w, h, { cella = 16, raggio = 18, blur = 6, target = 250, gainMax = 1.7 } = {}) {
  const cw = Math.ceil(w / cella), ch = Math.ceil(h / cella); const C = new Float32Array(cw * ch * 3), CL = new Float32Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) { let best = -1, bi = 0; // media 3x3 locale del pixel piu' chiaro (riduce rumore)
    for (let y = cy * cella; y < Math.min(h, (cy + 1) * cella); y += 2) for (let x = cx * cella; x < Math.min(w, (cx + 1) * cella); x += 2) { const i = (y * w + x) * 3; const l = rgb[i] + rgb[i + 1] + rgb[i + 2]; if (l > best) { best = l; bi = i; } }
    const k = cy * cw + cx; for (let c = 0; c < 3; c++) C[k * 3 + c] = rgb[bi + c]; CL[k] = best; }
  // max-filter su luminanza: copia il colore della cella piu' chiara nel raggio
  const M = new Float32Array(cw * ch * 3);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) { let best = -1, bk = 0; for (let yy = Math.max(0, cy - raggio); yy <= Math.min(ch - 1, cy + raggio); yy++) for (let xx = Math.max(0, cx - raggio); xx <= Math.min(cw - 1, cx + raggio); xx++) { const k = yy * cw + xx; if (CL[k] > best) { best = CL[k]; bk = k; } } for (let c = 0; c < 3; c++) M[(cy * cw + cx) * 3 + c] = C[bk * 3 + c]; }
  // sfocatura box
  const B = new Float32Array(cw * ch * 3);
  for (let c = 0; c < 3; c++) for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) { let s = 0, n = 0; for (let yy = Math.max(0, cy - blur); yy <= Math.min(ch - 1, cy + blur); yy++) for (let xx = Math.max(0, cx - blur); xx <= Math.min(cw - 1, cx + blur); xx++) { s += M[(yy * cw + xx) * 3 + c]; n++; } B[(cy * cw + cx) * 3 + c] = s / n; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const fx = Math.min(cw - 1, Math.max(0, (x + 0.5) / cella - 0.5)), fy = Math.min(ch - 1, Math.max(0, (y + 0.5) / cella - 0.5)); const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(cw - 1, x0 + 1), y1 = Math.min(ch - 1, y0 + 1), ax = fx - x0, ay = fy - y0; const i = (y * w + x) * 3;
    for (let c = 0; c < 3; c++) { const bg = (B[(y0 * cw + x0) * 3 + c] * (1 - ax) + B[(y0 * cw + x1) * 3 + c] * ax) * (1 - ay) + (B[(y1 * cw + x0) * 3 + c] * (1 - ax) + B[(y1 * cw + x1) * 3 + c] * ax) * ay; const g = Math.min(gainMax, target / Math.max(bg, 60)); const v = rgb[i + c] * g; rgb[i + c] = v > 255 ? 255 : v; } }
}

// Distanza euclidea esatta al piu' vicino pixel "dentro" (Felzenszwalb), per bordo adesivo antialiasato.
export function distanzaDa(inside, w, h) {
  const INF = 1e12; const f = new Float64Array(Math.max(w, h)), d = new Float64Array(Math.max(w, h)), v = new Int32Array(Math.max(w, h)), z = new Float64Array(Math.max(w, h) + 1);
  const g = new Float64Array(w * h); for (let i = 0; i < w * h; i++) g[i] = inside[i] ? 0 : INF;
  const dt1 = (n) => { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let q = 1; q < n; q++) { let s; while (true) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; } k++; v[k] = q; z[k] = s; z[k + 1] = INF; } k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; } };
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; dt1(h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; dt1(w); for (let x = 0; x < w; x++) g[y * w + x] = d[x]; }
  const o = new Float32Array(w * h); for (let i = 0; i < w * h; i++) o[i] = Math.sqrt(g[i]); return o;
}

function boxBlurF(a, w, h, r) { // box blur separabile su Float32 (bordi = 0)
  const t = new Float32Array(w * h), o = new Float32Array(w * h); const n = 2 * r + 1; const ps = new Float64Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) { ps[0] = 0; for (let x = 0; x < w; x++) ps[x + 1] = ps[x] + a[y * w + x]; for (let x = 0; x < w; x++) t[y * w + x] = (ps[Math.min(w, x + r + 1)] - ps[Math.max(0, x - r)]) / n; }
  for (let x = 0; x < w; x++) { ps[0] = 0; for (let y = 0; y < h; y++) ps[y + 1] = ps[y] + t[y * w + x]; for (let y = 0; y < h; y++) o[y * w + x] = (ps[Math.min(h, y + r + 1)] - ps[Math.max(0, y - r)]) / n; }
  return o;
}

// Adesivo: sprite RGBA (non premoltiplicato) -> RGBA piu' grande con bordo bianco + ombra morbida
export function adesivo(spr, sw, sh, { bordo = 8, pad = 16, ombraAlpha = 0.25, ombraDy = 4, ombraRaggio = 4 } = {}) {
  const W = sw + 2 * pad, H = sh + 2 * pad; const A = new Float32Array(W * H); const ins = new Uint8Array(W * H);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const a = spr[(y * sw + x) * 4 + 3]; A[(y + pad) * W + x + pad] = a / 255; if (a >= 128) ins[(y + pad) * W + x + pad] = 1; }
  const dist = distanzaDa(ins, W, H); const border = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) { const b = Math.min(1, Math.max(0, bordo + 0.5 - dist[i])); border[i] = Math.max(b, A[i]); }
  // ombra = bordo sfocato e traslato
  let sh1 = border; for (let k = 0; k < 3; k++) sh1 = boxBlurF(sh1, W, H, Math.max(1, Math.round(ombraRaggio / 1.7)));
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; const sa = (y - ombraDy >= 0 ? sh1[(y - ombraDy) * W + x] : 0) * ombraAlpha; // ombra nera
    // strato bordo bianco
    const ba = border[i]; const ca = A[i]; const sx = x - pad, sy = y - pad; let cr = 0, cg = 0, cb = 0; if (sx >= 0 && sy >= 0 && sx < sw && sy < sh) { const j = (sy * sw + sx) * 4; cr = spr[j]; cg = spr[j + 1]; cb = spr[j + 2]; }
    // over: sprite su bianco(ba) su ombra(sa)
    let a1 = sa, r1 = 0, g1 = 0, b1 = 0; // premoltiplicati
    // bianco
    r1 = 255 * ba + r1 * (1 - ba); g1 = 255 * ba + g1 * (1 - ba); b1 = 255 * ba + b1 * (1 - ba); a1 = ba + a1 * (1 - ba);
    r1 = cr * ca + r1 * (1 - ca); g1 = cg * ca + g1 * (1 - ca); b1 = cb * ca + b1 * (1 - ca); a1 = ca + a1 * (1 - ca);
    const o = i * 4; if (a1 > 0) { out[o] = Math.min(255, r1 / a1 + 0.5); out[o + 1] = Math.min(255, g1 / a1 + 0.5); out[o + 2] = Math.min(255, b1 / a1 + 0.5); } out[o + 3] = Math.min(255, a1 * 255 + 0.5);
  }
  return { w: W, h: H, rgba: out };
}
