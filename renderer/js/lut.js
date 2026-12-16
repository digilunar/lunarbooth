// 3D LUT (.cube) support: parse Adobe/Resolve .cube files and apply with trilinear interpolation.

export function parseCube(text) {
  let size = 0;
  const dmin = [0, 0, 0], dmax = [1, 1, 1];
  const vals = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const parts = line.split(/\s+/);
    const key = parts[0].toUpperCase();
    if (key === 'LUT_3D_SIZE') size = +parts[1];
    else if (key === 'DOMAIN_MIN') parts.slice(1, 4).forEach((v, i) => (dmin[i] = +v));
    else if (key === 'DOMAIN_MAX') parts.slice(1, 4).forEach((v, i) => (dmax[i] = +v));
    else if (key === 'TITLE' || key === 'LUT_1D_SIZE' || /^[A-Z_]+$/.test(key)) {
      if (key === 'LUT_1D_SIZE') throw new Error('LUT 1D tidak didukung, gunakan LUT 3D');
    } else if (parts.length >= 3) vals.push(+parts[0], +parts[1], +parts[2]);
  }
  if (!size || vals.length < size ** 3 * 3) throw new Error('File .cube tidak valid');
  return { size, dmin, dmax, data: Float32Array.from(vals.slice(0, size ** 3 * 3)) };
}

/** Applies LUT in place. Data order in .cube: red changes fastest. */
export function applyLut(canvas, lut, amount = 1) {
  if (!lut) return canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data, { size: N, data: L, dmin, dmax } = lut;
  const m = N - 1, N2 = N * N;
  const sc = [0, 1, 2].map((i) => m / (255 * (dmax[i] - dmin[i] || 1)));
  const off = [0, 1, 2].map((i) => dmin[i] * 255);
  for (let p = 0; p < d.length; p += 4) {
    const fr = Math.min(m, Math.max(0, (d[p] - off[0]) * sc[0]));
    const fg = Math.min(m, Math.max(0, (d[p + 1] - off[1]) * sc[1]));
    const fb = Math.min(m, Math.max(0, (d[p + 2] - off[2]) * sc[2]));
    const r0 = fr | 0, g0 = fg | 0, b0 = fb | 0;
    const r1 = Math.min(m, r0 + 1), g1 = Math.min(m, g0 + 1), b1 = Math.min(m, b0 + 1);
    const dr = fr - r0, dg = fg - g0, db = fb - b0;
    for (let c = 0; c < 3; c++) {
      const v = (r, g, b) => L[(r + g * N + b * N2) * 3 + c];
      const c00 = v(r0, g0, b0) * (1 - dr) + v(r1, g0, b0) * dr;
      const c10 = v(r0, g1, b0) * (1 - dr) + v(r1, g1, b0) * dr;
      const c01 = v(r0, g0, b1) * (1 - dr) + v(r1, g0, b1) * dr;
      const c11 = v(r0, g1, b1) * (1 - dr) + v(r1, g1, b1) * dr;
      const out = ((c00 * (1 - dg) + c10 * dg) * (1 - db) + (c01 * (1 - dg) + c11 * dg) * db) * 255;
      d[p + c] = d[p + c] * (1 - amount) + out * amount;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
