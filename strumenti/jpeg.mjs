// Decoder JPEG baseline (Huffman, DCT 8x8) senza dipendenze + lettura EXIF Orientation.
const ZZ = new Uint8Array([0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63]);

function buildHuff(counts, symbols) {
  // tabella di decodifica canonica: per lunghezza, mincode/maxcode/valptr
  const maxcode = new Int32Array(18).fill(-1), valptr = new Int32Array(17), mincode = new Int32Array(17);
  let code = 0, k = 0;
  for (let l = 1; l <= 16; l++) {
    valptr[l] = k; mincode[l] = code;
    code += counts[l - 1]; k += counts[l - 1];
    maxcode[l] = counts[l - 1] ? code - 1 : -1;
    code <<= 1;
  }
  return { maxcode, valptr, mincode, symbols };
}

// IDCT 8x8 separabile in float (precisa, abbastanza veloce)
const COS = new Float64Array(64);
for (let x = 0; x < 8; x++) for (let u = 0; u < 8; u++) COS[x * 8 + u] = (u === 0 ? Math.SQRT1_2 : 1) * Math.cos((2 * x + 1) * u * Math.PI / 16) / 2;
function idct(block, out) {
  const tmp = new Float64Array(64);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    let s = 0; for (let u = 0; u < 8; u++) s += COS[x * 8 + u] * block[y * 8 + u];
    tmp[y * 8 + x] = s;
  }
  for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
    let s = 0; for (let v = 0; v < 8; v++) s += COS[y * 8 + v] * tmp[v * 8 + x];
    out[y * 8 + x] = s + 128;
  }
}

export function readOrientation(buf) {
  let p = 2;
  while (p < buf.length) {
    if (buf[p] !== 0xFF) { p++; continue; }
    const m = buf[p + 1]; if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { p += 2; continue; }
    if (m === 0xDA) break;
    const len = buf.readUInt16BE(p + 2);
    if (m === 0xE1 && buf.toString('latin1', p + 4, p + 8) === 'Exif') {
      const t = p + 10; const le = buf.toString('latin1', t, t + 2) === 'II';
      const r16 = o => le ? buf.readUInt16LE(o) : buf.readUInt16BE(o);
      const r32 = o => le ? buf.readUInt32LE(o) : buf.readUInt32BE(o);
      const ifd = t + r32(t + 4); const n = r16(ifd);
      for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (r16(e) === 0x0112) return r16(e + 8); }
    }
    p += 2 + len;
  }
  return 1;
}

export function decodeJPEG(buf) {
  let p = 2, W = 0, H = 0, comps = [], qt = [], dcT = [], acT = [], ri = 0;
  while (p < buf.length) {
    if (buf[p] !== 0xFF) { p++; continue; }
    const m = buf[p + 1];
    if (m === 0xD8 || (m >= 0xD0 && m <= 0xD7) || m === 0xFF) { p += (m === 0xFF ? 1 : 2); continue; }
    const len = buf.readUInt16BE(p + 2), s = p + 4, e = p + 2 + len;
    if (m === 0xDB) { let q = s; while (q < e) { const pq = buf[q] >> 4, id = buf[q] & 15; q++; const t = new Int32Array(64); for (let i = 0; i < 64; i++) { t[ZZ[i]] = pq ? buf.readUInt16BE(q) : buf[q]; q += pq ? 2 : 1; } qt[id] = t; } }
    else if (m === 0xC0 || m === 0xC1) {
      H = buf.readUInt16BE(s + 1); W = buf.readUInt16BE(s + 3); const n = buf[s + 5];
      for (let i = 0; i < n; i++) comps.push({ id: buf[s + 6 + i * 3], h: buf[s + 7 + i * 3] >> 4, v: buf[s + 7 + i * 3] & 15, tq: buf[s + 8 + i * 3] });
    } else if (m === 0xC2) throw new Error('JPEG progressivo non supportato');
    else if (m === 0xC4) { let q = s; while (q < e) { const tc = buf[q] >> 4, id = buf[q] & 15; q++; const counts = buf.subarray(q, q + 16); q += 16; let tot = 0; for (const c of counts) tot += c; const sy = buf.subarray(q, q + tot); q += tot; (tc ? acT : dcT)[id] = buildHuff(counts, sy); } }
    else if (m === 0xDD) ri = buf.readUInt16BE(s);
    else if (m === 0xDA) {
      const ns = buf[s]; const sc = [];
      for (let i = 0; i < ns; i++) { const c = comps.find(c => c.id === buf[s + 1 + i * 2]); c.td = buf[s + 2 + i * 2] >> 4; c.ta = buf[s + 2 + i * 2] & 15; sc.push(c); }
      return decodeScan(buf, e, W, H, comps, sc, qt, dcT, acT, ri);
    }
    p = e;
  }
  throw new Error('JPEG: SOS non trovato');
}

function decodeScan(buf, pos, W, H, comps, sc, qt, dcT, acT, ri) {
  const hmax = Math.max(...comps.map(c => c.h)), vmax = Math.max(...comps.map(c => c.v));
  const mcuW = 8 * hmax, mcuH = 8 * vmax, mx = Math.ceil(W / mcuW), my = Math.ceil(H / mcuH);
  for (const c of comps) { c.pw = mx * c.h * 8; c.ph = my * c.v * 8; c.data = new Uint8Array(c.pw * c.ph); c.pred = 0; }
  let bitBuf = 0, bitCnt = 0;
  const readBit = () => {
    if (bitCnt === 0) {
      let b = buf[pos++];
      if (b === 0xFF) { const b2 = buf[pos]; if (b2 === 0) pos++; else { pos--; b = 0; /* marker: riempi di zeri */ pos++; pos--; } }
      bitBuf = b; bitCnt = 8;
    }
    bitCnt--; return (bitBuf >> bitCnt) & 1;
  };
  const recv = n => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | readBit(); return v; };
  const ext = (v, n) => n && v < (1 << (n - 1)) ? v - (1 << n) + 1 : v;
  const decodeH = t => { let code = 0; for (let l = 1; l <= 16; l++) { code = (code << 1) | readBit(); if (t.maxcode[l] >= 0 && code <= t.maxcode[l] && code >= t.mincode[l]) return t.symbols[t.valptr[l] + code - t.mincode[l]]; } throw new Error('Huffman non valido'); };
  const blk = new Float64Array(64), out = new Float64Array(64);
  let cnt = 0;
  for (let my_ = 0; my_ < my; my_++) for (let mx_ = 0; mx_ < mx; mx_++) {
    if (ri && cnt && cnt % ri === 0) {
      bitCnt = 0; while (pos < buf.length && !(buf[pos] === 0xFF && buf[pos + 1] >= 0xD0 && buf[pos + 1] <= 0xD7)) pos++; pos += 2;
      for (const c of comps) c.pred = 0;
    }
    cnt++;
    for (const c of sc) for (let by = 0; by < c.v; by++) for (let bx = 0; bx < c.h; bx++) {
      blk.fill(0); const q = qt[c.tq];
      const t = decodeH(dcT[c.td]); c.pred += ext(recv(t), t); blk[0] = c.pred * q[0];
      for (let k = 1; k < 64;) {
        const rs = decodeH(acT[c.ta]), r = rs >> 4, s = rs & 15;
        if (s === 0) { if (r === 15) { k += 16; continue; } break; }
        k += r; if (k > 63) break; blk[ZZ[k]] = ext(recv(s), s) * q[ZZ[k]]; k++;
      }
      idct(blk, out);
      const ox = (mx_ * c.h + bx) * 8, oy = (my_ * c.v + by) * 8;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = out[y * 8 + x]; c.data[(oy + y) * c.pw + ox + x] = v < 0 ? 0 : v > 255 ? 255 : v + 0.5 | 0; }
    }
  }
  // upsampling (replicazione con interpolazione bilineare semplice "fancy" non necessaria) + YCbCr->RGB
  const rgb = new Uint8Array(W * H * 3);
  const sample = (c, x, y) => {
    const fx = c.h / hmax, fy = c.v / vmax;
    if (fx === 1 && fy === 1) return c.data[y * c.pw + x];
    const sx = (x + 0.5) * fx - 0.5, sy = (y + 0.5) * fy - 0.5;
    const x0 = Math.max(0, Math.floor(sx)), y0 = Math.max(0, Math.floor(sy)), x1 = Math.min(c.pw - 1, x0 + 1), y1 = Math.min(c.ph - 1, y0 + 1);
    const ax = Math.max(0, sx - x0), ay = Math.max(0, sy - y0);
    const d = c.data, w = c.pw;
    return (d[y0 * w + x0] * (1 - ax) + d[y0 * w + x1] * ax) * (1 - ay) + (d[y1 * w + x0] * (1 - ax) + d[y1 * w + x1] * ax) * ay;
  };
  const cl = v => v < 0 ? 0 : v > 255 ? 255 : v + 0.5 | 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    if (comps.length === 1) { const Y = comps[0].data[y * comps[0].pw + x]; rgb[o] = rgb[o + 1] = rgb[o + 2] = Y; continue; }
    const Y = sample(comps[0], x, y), cb = sample(comps[1], x, y) - 128, cr = sample(comps[2], x, y) - 128;
    rgb[o] = cl(Y + 1.402 * cr); rgb[o + 1] = cl(Y - 0.344136 * cb - 0.714136 * cr); rgb[o + 2] = cl(Y + 1.772 * cb);
  }
  return { width: W, height: H, rgb };
}

// Applica orientamento EXIF (1..8) a un'immagine {width,height,rgb}
export function applyOrientation(img, o) {
  if (o === 1) return img;
  const { width: W, height: H, rgb } = img;
  const swap = o >= 5; const nw = swap ? H : W, nh = swap ? W : H;
  const out = new Uint8Array(nw * nh * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let nx, ny;
    switch (o) {
      case 2: nx = W - 1 - x; ny = y; break;
      case 3: nx = W - 1 - x; ny = H - 1 - y; break;
      case 4: nx = x; ny = H - 1 - y; break;
      case 5: nx = y; ny = x; break;
      case 6: nx = H - 1 - y; ny = x; break;
      case 7: nx = H - 1 - y; ny = W - 1 - x; break;
      case 8: nx = y; ny = W - 1 - x; break;
    }
    const s = (y * W + x) * 3, d = (ny * nw + nx) * 3; out[d] = rgb[s]; out[d + 1] = rgb[s + 1]; out[d + 2] = rgb[s + 2];
  }
  return { width: nw, height: nh, rgb: out };
}
