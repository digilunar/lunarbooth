// Procedural artwork for themes (drawn in code → no third-party assets).
// All functions draw onto a 2D context; sizes are given in pixels of the target canvas.

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w); c.height = Math.round(h);
  return c;
}

export function linear(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}
export function radial(ctx, x, y, r, stops) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}

export function fillBg(ctx, w, h, stops, angle = 90) {
  const a = (angle * Math.PI) / 180;
  const dx = Math.cos(a) * w / 2, dy = Math.sin(a) * h / 2;
  ctx.fillStyle = linear(ctx, w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy, stops);
  ctx.fillRect(0, 0, w, h);
}

export function glow(ctx, x, y, r, color) {
  ctx.save();
  ctx.fillStyle = radial(ctx, x, y, r, [[0, color], [1, 'rgba(0,0,0,0)']]);
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

export function halftone(ctx, x, y, w, h, color, step = 26, maxR = 7, dir = 'tl') {
  ctx.save();
  ctx.fillStyle = color;
  for (let yy = 0; yy <= h; yy += step) {
    for (let xx = 0; xx <= w; xx += step) {
      let t = dir === 'tl' ? 1 - (xx / w + yy / h) / 2 : dir === 'br' ? (xx / w + yy / h) / 2 : 1 - yy / h;
      const r = maxR * Math.max(0, t);
      if (r < 0.6) continue;
      ctx.beginPath(); ctx.arc(x + xx + ((yy / step) % 2 ? step / 2 : 0), y + yy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

export function speedLines(ctx, w, h, color, n = 30, angle = -0.35, seed = 7) {
  const r = rng(seed);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(angle);
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  const L = Math.hypot(w, h);
  for (let i = 0; i < n; i++) {
    ctx.lineWidth = 2 + r() * Math.min(w, h) * 0.012;
    const y = (r() - 0.5) * L;
    const x = (r() - 0.5) * L;
    const len = L * (0.08 + r() * 0.25);
    ctx.globalAlpha = 0.3 + r() * 0.7;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
  }
  ctx.restore();
}

export function confetti(ctx, w, h, colors, n = 120, seed = 3, area = null) {
  const r = rng(seed);
  const s = Math.min(w, h) / 1000;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const x = area ? area.x + r() * area.w : r() * w;
    const y = area ? area.y + r() * area.h : r() * h;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(r() * Math.PI);
    ctx.fillStyle = colors[Math.floor(r() * colors.length)];
    ctx.globalAlpha = 0.7 + r() * 0.3;
    const kind = r();
    if (kind < 0.45) ctx.fillRect(-9 * s, -4 * s, 18 * s, 8 * s);
    else if (kind < 0.75) { ctx.beginPath(); ctx.arc(0, 0, 6 * s, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.beginPath(); ctx.moveTo(-10 * s, 0); ctx.quadraticCurveTo(0, -14 * s, 10 * s, 0); ctx.lineWidth = 4 * s; ctx.strokeStyle = ctx.fillStyle; ctx.stroke(); }
    ctx.restore();
  }
  ctx.restore();
}

export function bokeh(ctx, w, h, colors, n = 40, seed = 5) {
  const r = rng(seed);
  const s = Math.min(w, h);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const rad = s * (0.01 + r() * 0.06);
    const c = colors[Math.floor(r() * colors.length)];
    ctx.globalAlpha = 0.08 + r() * 0.22;
    ctx.fillStyle = radial(ctx, r() * w, r() * h, rad, [[0, c], [0.7, c], [1, 'rgba(0,0,0,0)']]);
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

export function sparkle(ctx, x, y, size, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.quadraticCurveTo(x, y, x + size, y);
  ctx.quadraticCurveTo(x, y, x, y + size);
  ctx.quadraticCurveTo(x, y, x - size, y);
  ctx.quadraticCurveTo(x, y, x, y - size);
  ctx.fill();
  ctx.restore();
}

/** Shuttlecock: cork at (x,y), feathers pointing along -y rotated by `angle`. s = total length. */
export function shuttlecock(ctx, x, y, s, angle = 0, o = {}) {
  const feather = o.feather || '#ffffff', line = o.line || 'rgba(15,23,42,0.35)', thread = o.thread || '#ef4444', cork = o.cork || '#f5f0e6', band = o.band || '#1d4ed8';
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (o.shadow) { ctx.shadowColor = o.shadow; ctx.shadowBlur = s * 0.12; }
  const bw = s * 0.3, by = -s * 0.04, topW = s * 0.68, ty = -s * 0.86, n = 9;
  // skirt
  ctx.beginPath();
  ctx.moveTo(-bw / 2, by);
  ctx.lineTo(-topW / 2, ty);
  for (let i = 0; i < n; i++) {
    const x0 = -topW / 2 + (topW * i) / n, x1 = x0 + topW / n;
    ctx.quadraticCurveTo((x0 + x1) / 2, ty - s * 0.07, x1, ty);
  }
  ctx.lineTo(bw / 2, by);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, -topW / 2, 0, topW / 2, 0, [[0, shade(feather, -18)], [0.45, feather], [1, shade(feather, -28)]]);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(1, s * 0.008);
  ctx.stroke();
  // spines
  for (let i = 0; i <= n; i++) {
    ctx.beginPath();
    ctx.moveTo(-bw / 2 + (bw * i) / n, by);
    ctx.lineTo(-topW / 2 + (topW * i) / n, ty);
    ctx.stroke();
  }
  // threads
  ctx.strokeStyle = thread;
  ctx.lineWidth = Math.max(1.5, s * 0.016);
  for (const t of [0.28, 0.5]) {
    const yy = by + (ty - by) * t, hw = (bw + (topW - bw) * t) / 2;
    ctx.beginPath(); ctx.moveTo(-hw, yy); ctx.lineTo(hw, yy); ctx.stroke();
  }
  // cork
  ctx.beginPath();
  ctx.moveTo(-bw / 2, by);
  ctx.bezierCurveTo(-bw / 2, by + s * 0.2, bw / 2, by + s * 0.2, bw / 2, by);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, -bw / 2, by, bw / 2, by + s * 0.15, [[0, '#ffffff'], [1, cork]]);
  ctx.fill();
  ctx.fillStyle = band;
  ctx.fillRect(-bw / 2, by - s * 0.035, bw, s * 0.045);
  ctx.restore();
}

/** Badminton racket: grip end at (x,y), pointing along -y rotated by `angle`. L = total length. */
export function racket(ctx, x, y, L, angle = 0, o = {}) {
  const frame = o.frame || '#22d3ee', grip = o.grip || '#111827', strings = o.strings || 'rgba(255,255,255,0.55)', wrap = o.wrap || '#f97316';
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const rx = L * 0.15, ry = L * 0.2, cy = -L + ry;
  // grip
  ctx.fillStyle = grip;
  roundRect(ctx, -L * 0.026, -L * 0.27, L * 0.052, L * 0.27, L * 0.012); ctx.fill();
  ctx.strokeStyle = wrap; ctx.lineWidth = L * 0.008;
  for (let i = 1; i < 9; i++) { const yy = -L * 0.27 + (L * 0.27 * i) / 9; ctx.beginPath(); ctx.moveTo(-L * 0.026, yy); ctx.lineTo(L * 0.026, yy - L * 0.02); ctx.stroke(); }
  // shaft
  ctx.strokeStyle = o.shaft || '#e5e7eb';
  ctx.lineWidth = L * 0.014;
  ctx.lineCap = 'round';
  const throatY = cy + ry + L * 0.06;
  ctx.beginPath(); ctx.moveTo(0, -L * 0.27); ctx.lineTo(0, throatY); ctx.stroke();
  ctx.strokeStyle = frame; ctx.lineWidth = L * 0.016;
  ctx.beginPath(); ctx.moveTo(0, throatY); ctx.lineTo(-rx * 0.42, cy + ry * 0.9); ctx.moveTo(0, throatY); ctx.lineTo(rx * 0.42, cy + ry * 0.9); ctx.stroke();
  // strings
  ctx.save();
  ctx.beginPath(); ctx.ellipse(0, cy, rx * 0.92, ry * 0.94, 0, 0, Math.PI * 2); ctx.clip();
  ctx.strokeStyle = strings; ctx.lineWidth = Math.max(1, L * 0.0035);
  const step = L * 0.021;
  for (let xx = -rx; xx <= rx; xx += step) { ctx.beginPath(); ctx.moveTo(xx, cy - ry); ctx.lineTo(xx, cy + ry); ctx.stroke(); }
  for (let yy = -ry; yy <= ry; yy += step) { ctx.beginPath(); ctx.moveTo(-rx, cy + yy); ctx.lineTo(rx, cy + yy); ctx.stroke(); }
  ctx.restore();
  // frame
  if (o.glow) { ctx.shadowColor = frame; ctx.shadowBlur = L * 0.04; }
  ctx.strokeStyle = frame; ctx.lineWidth = L * 0.024;
  ctx.beginPath(); ctx.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

/**
 * Badminton court in perspective. Draws floor + lines + net below `horizon` (0..1 of h).
 * o: { floor:[top,bottom], line, glow, net, nearWidth, farWidth }
 */
export function court(ctx, w, h, o = {}) {
  const hy = h * (o.horizon ?? 0.5);
  const zFar = 3.2, zNear = 1;
  const F = h * 1.04 - hy;
  const Wn = w * (o.nearWidth ?? 1.25);
  const P = (u, v) => { const z = zFar + (zNear - zFar) * v; return [w / 2 + ((u - 0.5) * Wn) / z, hy + F / z]; };
  // floor
  const [, farY] = P(0, 0);
  ctx.save();
  const fl = o.floor || ['#0b3a8a', '#06204f'];
  ctx.fillStyle = linear(ctx, 0, farY - h * 0.05, 0, h, [[0, fl[0]], [1, fl[1]]]);
  ctx.beginPath();
  const a = P(-0.25, 0), b = P(1.25, 0), c = P(1.6, 1.1), d = P(-0.6, 1.1);
  ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); ctx.lineTo(...d); ctx.closePath(); ctx.fill();
  // lines
  ctx.strokeStyle = o.line || '#ffffff';
  ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.006);
  ctx.lineCap = 'round';
  if (o.glow) { ctx.shadowColor = o.line; ctx.shadowBlur = Math.min(w, h) * 0.02; }
  const seg = (u0, v0, u1, v1) => { ctx.beginPath(); ctx.moveTo(...P(u0, v0)); ctx.lineTo(...P(u1, v1)); ctx.stroke(); };
  const sU = 0.46 / 6.1, lV = 0.76 / 13.4, ss = 1.98 / 13.4;
  [0, 1, sU, 1 - sU].forEach((u) => seg(u, 0, u, 1));
  [0, lV, 0.5 - ss, 0.5 + ss, 1 - lV, 1].forEach((v) => seg(0, v, 1, v));
  seg(0.5, 0, 0.5, 0.5 - ss); seg(0.5, 0.5 + ss, 0.5, 1);
  ctx.shadowBlur = 0;
  // net
  if (o.net !== false) {
    const z = zFar + (zNear - zFar) * 0.5;
    const netH = (1.55 / 6.1) * (Wn / z);
    const [lx, ly] = P(-0.03, 0.5), [rx2] = P(1.03, 0.5);
    ctx.fillStyle = o.netColor || 'rgba(255,255,255,0.12)';
    ctx.fillRect(lx, ly - netH, rx2 - lx, netH * 0.75);
    ctx.strokeStyle = o.netLine || 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    const cell = netH / 8;
    for (let xx = lx; xx < rx2; xx += cell) { ctx.beginPath(); ctx.moveTo(xx, ly - netH); ctx.lineTo(xx, ly - netH * 0.25); ctx.stroke(); }
    for (let yy = ly - netH; yy < ly - netH * 0.25; yy += cell) { ctx.beginPath(); ctx.moveTo(lx, yy); ctx.lineTo(rx2, yy); ctx.stroke(); }
    ctx.fillStyle = o.netTape || '#ffffff';
    ctx.fillRect(lx, ly - netH - netH * 0.06, rx2 - lx, netH * 0.09);
    ctx.fillStyle = o.post || '#e5e7eb';
    ctx.fillRect(lx - netH * 0.05, ly - netH * 1.05, netH * 0.06, netH * 1.05);
    ctx.fillRect(rx2, ly - netH * 1.05, netH * 0.06, netH * 1.05);
  }
  ctx.restore();
}

/** Flat top-down court lines (for print backgrounds). */
export function courtTopDown(ctx, x, y, w, h, color, lw = 4) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  const sx = (u) => x + u * w, sy = (v) => y + v * h;
  const sU = 0.46 / 6.1, lV = 0.76 / 13.4, ss = 1.98 / 13.4;
  [0, 1, sU, 1 - sU].forEach((u) => { ctx.beginPath(); ctx.moveTo(sx(u), sy(0)); ctx.lineTo(sx(u), sy(1)); ctx.stroke(); });
  [0, lV, 0.5 - ss, 0.5 + ss, 1 - lV, 1].forEach((v) => { ctx.beginPath(); ctx.moveTo(sx(0), sy(v)); ctx.lineTo(sx(1), sy(v)); ctx.stroke(); });
  ctx.beginPath(); ctx.moveTo(sx(0.5), sy(0)); ctx.lineTo(sx(0.5), sy(0.5 - ss)); ctx.moveTo(sx(0.5), sy(0.5 + ss)); ctx.lineTo(sx(0.5), sy(1)); ctx.stroke();
  ctx.setLineDash([lw * 3, lw * 2]);
  ctx.beginPath(); ctx.moveTo(sx(-0.05), sy(0.5)); ctx.lineTo(sx(1.05), sy(0.5)); ctx.stroke();
  ctx.restore();
}

/** Dashed motion trail (arc) behind a flying object. */
export function trail(ctx, pts, color, width) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    ctx.globalAlpha = (i + 1) / pts.length;
    ctx.lineWidth = width * ((i + 1) / pts.length);
    ctx.beginPath(); ctx.moveTo(...pts[i]); ctx.lineTo(...pts[i + 1]); ctx.stroke();
  }
  ctx.restore();
}

export function artDecoFrame(ctx, w, h, color, inset = 0.05) {
  const s = Math.min(w, h);
  const m = s * inset;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.004);
  ctx.strokeRect(m, m, w - m * 2, h - m * 2);
  ctx.lineWidth = Math.max(1, s * 0.002);
  ctx.strokeRect(m * 1.35, m * 1.35, w - m * 2.7, h - m * 2.7);
  for (const [cx, cy, sx, sy] of [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]]) {
    ctx.save(); ctx.translate(cx, cy); ctx.scale(sx, sy);
    ctx.lineWidth = Math.max(2, s * 0.004);
    for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(0, 0, m * 0.9 * i, 0, Math.PI / 2); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(m * 3.2, m * 3.2); ctx.stroke();
    ctx.restore();
  }
  // top/bottom fans
  for (const [cy, dir] of [[m * 1.35, 1], [h - m * 1.35, -1]]) {
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath(); ctx.moveTo(w / 2, cy); ctx.lineTo(w / 2 + i * s * 0.025, cy + dir * s * 0.09); ctx.stroke();
    }
  }
  ctx.restore();
}

export function balloon(ctx, x, y, r, color) {
  ctx.save();
  ctx.fillStyle = linear(ctx, x - r, y - r, x + r, y + r, [[0, shade(color, 35)], [1, shade(color, -15)]]);
  ctx.beginPath(); ctx.ellipse(x, y, r * 0.85, r, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - r * 0.12, y + r); ctx.lineTo(x + r * 0.12, y + r); ctx.lineTo(x, y + r * 0.9); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.14, r * 0.25, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = Math.max(1, r * 0.03);
  ctx.beginPath(); ctx.moveTo(x, y + r); ctx.bezierCurveTo(x - r * 0.3, y + r * 1.6, x + r * 0.3, y + r * 2, x, y + r * 2.8); ctx.stroke();
  ctx.restore();
}

export function neonGrid(ctx, w, h, color, horizon = 0.62) {
  const hy = h * horizon;
  ctx.save();
  ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = Math.min(w, h) * 0.015;
  ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.003);
  for (let i = -12; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(w / 2 + i * w * 0.02, hy); ctx.lineTo(w / 2 + i * w * 0.28, h); ctx.stroke(); }
  for (let k = 1; k < 14; k++) { const y = hy + (h - hy) * Math.pow(k / 13, 2.2); ctx.globalAlpha = 0.3 + 0.7 * (k / 13); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}

export function shade(hex, pct) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + (pct / 100) * (pct > 0 ? 255 - c : c))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
