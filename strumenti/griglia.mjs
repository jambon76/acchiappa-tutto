// Utilita' di debug: disegna una griglia con etichette numeriche (coordinate a piena risoluzione) su un'anteprima.
const F = { '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001001001001', '8': '111101111101111', '9': '111101111001111' };
export function disegnaGriglia(rgba, w, h, x0, y0, scala, passo = 100) {
  // rgba w*h (anteprima), x0,y0 = origine nel sistema coordinate piena risoluzione, scala = px anteprima per px pieno
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2]; rgba[i + 3] = 255; };
  const txt = (s, px, py, c) => { const z = 2; let cx = px; for (const ch of s) { const g = F[ch]; if (g) for (let j = 0; j < 15; j++) if (g[j] === '1') for (let a = 0; a < z; a++) for (let b = 0; b < z; b++) put(cx + (j % 3) * z + a, py + ((j / 3) | 0) * z + b, c); cx += 4 * z; } };
  const gx0 = Math.ceil(x0 / passo) * passo, gy0 = Math.ceil(y0 / passo) * passo;
  for (let gx = gx0; (gx - x0) * scala < w; gx += passo) { const px = Math.round((gx - x0) * scala); const c = gx % 500 === 0 ? [255, 0, 0] : [0, 160, 255]; for (let y = 0; y < h; y++) if ((y >> 2) % 2 === 0) put(px, y, c); txt(String(gx), px + 2, 2, c); }
  for (let gy = gy0; (gy - y0) * scala < h; gy += passo) { const py = Math.round((gy - y0) * scala); const c = gy % 500 === 0 ? [255, 0, 0] : [0, 160, 255]; for (let x = 0; x < w; x++) if ((x >> 2) % 2 === 0) put(x, py, c); txt(String(gy), 2, py + 2, c); }
}
