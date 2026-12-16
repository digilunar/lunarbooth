// Theme catalog. A theme = welcome screen design + print template + artwork, generated in code.
import * as A from './art.js';
import { DEVICES, FONT_STACKS, MODE_LABEL, elId, fontCss } from '../welcomeScreen.js';

export const CATEGORIES = {
  all: 'Semua', mine: 'Template saya', sport: 'Olahraga', wedding: 'Pernikahan', birthday: 'Ulang tahun', party: 'Pesta', corporate: 'Korporat',
};

const IMPACT = FONT_STACKS['Sporty (Impact)'];
const BLACK = FONT_STACKS['Tebal (Arial Black)'];
const MODERN = FONT_STACKS['Modern (Segoe UI)'];
const SCRIPT = FONT_STACKS['Script (Segoe Script)'];
const SERIF = FONT_STACKS['Elegan (Palatino)'];

function arcPts(x0, y0, x1, y1, n, bulge) {
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / len) * bulge, cy = my + (dx / len) * bulge;
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return [(1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1, (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1];
  });
}

function draw(w, h, fn) { const c = A.canvas(w, h); fn(c.getContext('2d'), w, h); return c; }

/** Standard welcome-screen element layout, driven by a theme style. */
function standardScreen(device, st) {
  const { w, h } = DEVICES[device];
  const s = Math.min(w, h), portrait = h > w;
  const els = [];
  const titleY = portrait ? h * 0.19 : h * 0.12;
  const titleH = s * (portrait ? 0.2 : 0.22);
  els.push({ id: elId(), type: 'text', bind: st.titleBind || '', text: st.title, x: w * 0.04, y: titleY, w: w * 0.92, h: titleH, size: Math.round(s * (st.titleScale || 0.16)), font: st.titleFont, color: st.titleColor, bold: !!st.titleBold, italic: !!st.titleItalic, align: 'center', shadow: st.titleShadow !== false, stroke: st.titleStroke || 0, strokeColor: st.titleStrokeColor, upper: !!st.upper });
  let y = titleY + titleH + s * 0.015;
  if (st.pill) {
    const pw = s * (st.pill.w || 0.52), ph = s * 0.085;
    els.push({ id: elId(), type: 'shape', x: (w - pw) / 2, y, w: pw, h: ph, fill: st.pill.bg, radius: ph / 2 });
    els.push({ id: elId(), type: 'text', text: st.pill.text, bind: st.pill.bind || '', x: (w - pw) / 2, y, w: pw, h: ph, size: Math.round(ph * 0.55), font: st.pill.font || BLACK, color: st.pill.color, bold: true, align: 'center', spacing: Math.round(s * 0.008), upper: true });
    y += ph + s * 0.02;
  }
  if (st.sub !== false) {
    els.push({ id: elId(), type: 'text', bind: st.subBind ?? 'date', text: st.subText || '', x: w * 0.1, y, w: w * 0.8, h: s * 0.06, size: Math.round(s * 0.036), font: st.subFont || MODERN, color: st.subColor, bold: true, align: 'center', shadow: st.subShadow !== false, spacing: Math.round(s * 0.003), upper: !!st.subUpper });
  }
  const btn = s * (portrait ? 0.17 : 0.19);
  const btnY = portrait ? h * 0.71 : h * 0.66;
  els.push({ id: elId(), type: 'text', text: st.cta || 'Tap tombol untuk mulai!', x: w * 0.1, y: btnY - s * 0.1, w: w * 0.8, h: s * 0.06, size: Math.round(s * 0.034), font: st.ctaFont || MODERN, color: st.ctaColor || '#ffffff', bold: true, align: 'center', shadow: st.ctaShadow !== false });
  const modes = st.modes || ['photo', 'gif', 'boomerang'];
  const gap = btn * 0.55, total = modes.length * btn + (modes.length - 1) * gap;
  modes.forEach((m, i) => els.push({ id: elId(), type: 'button', mode: m, enabled: true, label: MODE_LABEL[m], x: (w - total) / 2 + i * (btn + gap), y: btnY, w: btn, h: btn, bg: st.btn.bg, color: st.btn.color, labelColor: st.btn.label, ring: st.btn.ring, font: st.btn.font }));
  for (const m of ['photo', 'gif', 'boomerang'].filter((x) => !modes.includes(x))) {
    els.push({ id: elId(), type: 'button', mode: m, enabled: false, label: MODE_LABEL[m], x: w / 2 - btn / 2, y: btnY, w: btn, h: btn, bg: st.btn.bg, color: st.btn.color, labelColor: st.btn.label });
  }
  const g = s * 0.09;
  els.push({ id: elId(), type: 'gallery', enabled: st.gallery !== false, x: s * 0.04, y: s * 0.04, w: g, h: g, bg: st.galleryBg || 'rgba(0,0,0,0.45)', color: st.galleryColor || '#ffffff', shape: 'square' });
  els.push({ id: elId(), type: 'lock', x: w - s * 0.04 - s * 0.065, y: s * 0.04, w: s * 0.065, h: s * 0.065, color: st.lockColor || 'rgba(255,255,255,0.75)' });
  for (const extra of st.extras?.(w, h, s) || []) els.splice(0, 0, { id: elId(), ...extra });
  for (const e of els) for (const k of ['x', 'y', 'w', 'h']) e[k] = Math.round(e[k]);
  return { version: 1, device, w, h, bgColor: st.bgColor, bgImage: '', liveView: false, dim: 0.4, blur: 0, elements: els };
}

const P = (o) => ({ type: 'photo', radius: 0, border: 0, borderColor: '#ffffff', ...o });
const T = (o) => ({ type: 'text', align: 'center', bold: false, ...o });

// ============================ THEMES ============================
const NAVY = '#081a44', LIME = '#c6ff00', CYAN = '#22d3ee';

const fmNight = {
  id: 'fm-night', category: 'sport', name: 'Fun Match Badminton · Night Court',
  desc: 'Lapangan malam bercahaya neon lime & cyan, shuttlecock terbang, raket. Cetak "match card" 3 foto.',
  accent: LIME,
  welcomeArt: (w, h) => draw(w, h, (ctx) => {
    const s = Math.min(w, h), portrait = h > w;
    A.fillBg(ctx, w, h, [[0, '#15338a'], [0.5, NAVY], [1, '#030a1f']]);
    A.glow(ctx, w * 0.5, h * 0.22, s * 0.8, 'rgba(34,211,238,0.22)');
    A.halftone(ctx, 0, 0, w * 0.6, h * 0.45, 'rgba(198,255,0,0.16)', s * 0.03, s * 0.009, 'tl');
    A.halftone(ctx, w * 0.5, h * 0.05, w * 0.5, h * 0.35, 'rgba(34,211,238,0.12)', s * 0.03, s * 0.008, 'br');
    A.speedLines(ctx, w, h, 'rgba(34,211,238,0.16)', 30, -0.42, 11);
    A.court(ctx, w, h, { horizon: portrait ? 0.6 : 0.63, floor: ['#0d3f9a', '#041233'], line: LIME, glow: true, netColor: 'rgba(255,255,255,0.07)', netLine: 'rgba(198,255,0,0.35)', netTape: '#e9ff9e', post: '#94a3b8' });
    const sx = w * 0.8, sy = h * (portrait ? 0.13 : 0.2);
    A.trail(ctx, arcPts(w * 0.18, h * (portrait ? 0.08 : 0.06), sx - s * 0.06, sy + s * 0.02, 16, -s * 0.12), 'rgba(198,255,0,0.85)', s * 0.018);
    A.shuttlecock(ctx, sx, sy, s * 0.24, -1.15, { shadow: 'rgba(198,255,0,0.6)', thread: '#ef4444', band: NAVY });
    A.racket(ctx, w * 1.03, h * 0.99, s * (portrait ? 0.46 : 0.58), -0.62, { frame: CYAN, glow: true, wrap: LIME, strings: 'rgba(255,255,255,0.45)' });
    A.racket(ctx, -w * 0.03, h * 0.99, s * (portrait ? 0.4 : 0.5), 0.55, { frame: LIME, glow: true, wrap: CYAN, strings: 'rgba(255,255,255,0.35)' });
    for (const [x, y, r] of [[0.12, 0.32, 0.018], [0.9, 0.42, 0.014], [0.2, 0.5, 0.01], [0.7, 0.07, 0.012]]) A.sparkle(ctx, w * x, h * y, s * r, '#ffffff');
  }),
  style: {
    bgColor: NAVY, title: 'FUN MATCH', titleFont: IMPACT, titleColor: '#ffffff', titleScale: 0.19, titleStroke: 0, upper: true,
    pill: { text: 'BADMINTON', bg: LIME, color: NAVY, w: 0.56 }, subBind: 'date', subColor: CYAN, subUpper: true,
    cta: 'Pilih mode & siap smash! 🏸', ctaColor: '#ffffff',
    btn: { bg: LIME, color: NAVY, label: '#ffffff', ring: 'rgba(255,255,255,0.85)', font: BLACK }, galleryBg: 'rgba(198,255,0,0.95)', galleryColor: NAVY,
  },
  printArt: () => draw(1200, 1800, (ctx, w, h) => {
    A.fillBg(ctx, w, h, [[0, '#123085'], [0.55, NAVY], [1, '#030a1f']]);
    A.courtTopDown(ctx, 120, 320, 960, 1380, 'rgba(198,255,0,0.13)', 6);
    A.halftone(ctx, 0, 0, w, 420, 'rgba(198,255,0,0.12)', 30, 8, 'tl');
    A.speedLines(ctx, w, h, 'rgba(34,211,238,0.12)', 24, -0.42, 5);
    A.glow(ctx, w * 0.5, 160, 600, 'rgba(34,211,238,0.18)');
  }),
  stickers: { shuttle: () => draw(600, 600, (ctx) => A.shuttlecock(ctx, 330, 470, 430, -0.7, { shadow: 'rgba(0,0,0,0.45)', thread: '#ef4444', band: NAVY })) },
  print: (f) => ({
    version: 1, name: 'Fun Match · Match Card', size: 'portrait', w: 1200, h: 1800, bgColor: NAVY, bgImage: f.printBg, overlay: '',
    elements: [
      T({ text: 'FUN MATCH', x: 60, y: 30, w: 1080, h: 170, size: 165, font: IMPACT, color: '#ffffff', shadow: true }),
      { type: 'shape', x: 330, y: 200, w: 540, h: 74, fill: LIME, radius: 37 },
      T({ text: 'BADMINTON', x: 330, y: 200, w: 540, h: 74, size: 48, font: BLACK, color: NAVY, bold: true }),
      P({ photo: 0, x: 70, y: 310, w: 1060, h: 760, radius: 26, border: 10, borderColor: LIME }),
      P({ photo: 1, x: 70, y: 1110, w: 515, h: 400, radius: 22, border: 8, borderColor: '#ffffff' }),
      P({ photo: 2, x: 615, y: 1110, w: 515, h: 400, radius: 22, border: 8, borderColor: '#ffffff' }),
      { type: 'shape', x: 60, y: 1555, w: 1080, h: 200, fill: 'rgba(2,8,30,0.6)', radius: 26 },
      { type: 'shape', x: 60, y: 1555, w: 16, h: 200, fill: LIME, radius: 8 },
      T({ bind: 'title', x: 110, y: 1570, w: 760, h: 100, size: 66, font: BLACK, color: '#ffffff', bold: true, align: 'left' }),
      T({ bind: 'date', x: 110, y: 1668, w: 760, h: 64, size: 40, font: MODERN, color: CYAN, bold: true, align: 'left', upper: true }),
      { type: 'image', src: f.shuttle, x: 900, y: 1500, w: 270, h: 270, fit: 'contain', rotate: 12, opacity: 1 },
    ],
  }),
};

const fmDay = {
  id: 'fm-day', category: 'sport', name: 'Fun Match Badminton · Daylight',
  desc: 'Cerah & sporty: lapangan hijau, aksen oranye-kuning, confetti. Cetak strip 2×6 isi 4 foto.',
  accent: '#f97316',
  welcomeArt: (w, h) => draw(w, h, (ctx) => {
    const s = Math.min(w, h), portrait = h > w;
    A.fillBg(ctx, w, h, [[0, '#fffbeb'], [0.45, '#ecfccb'], [1, '#bbf7d0']]);
    A.glow(ctx, w * 0.85, h * 0.08, s * 0.55, 'rgba(250,204,21,0.45)');
    A.halftone(ctx, 0, 0, w * 0.5, h * 0.35, 'rgba(249,115,22,0.18)', s * 0.03, s * 0.009, 'tl');
    A.speedLines(ctx, w, h, 'rgba(22,163,74,0.14)', 26, -0.38, 21);
    A.court(ctx, w, h, { horizon: portrait ? 0.6 : 0.63, floor: ['#22c55e', '#166534'], line: '#ffffff', netColor: 'rgba(255,255,255,0.18)', netLine: 'rgba(255,255,255,0.5)', netTape: '#ffffff', post: '#f97316' });
    A.confetti(ctx, w, h, ['#f97316', '#facc15', '#22c55e', '#0ea5e9'], 90, 9, { x: 0, y: 0, w, h: h * 0.55 });
    const sx = w * 0.82, sy = h * (portrait ? 0.14 : 0.22);
    A.trail(ctx, arcPts(w * 0.2, h * 0.07, sx - s * 0.06, sy + s * 0.02, 16, -s * 0.1), 'rgba(249,115,22,0.8)', s * 0.016);
    A.shuttlecock(ctx, sx, sy, s * 0.22, -1.1, { shadow: 'rgba(0,0,0,0.2)', thread: '#f97316', band: '#16a34a' });
    A.racket(ctx, w * 1.03, h * 0.99, s * 0.56, -0.6, { frame: '#f97316', wrap: '#facc15', strings: 'rgba(255,255,255,0.7)' });
  }),
  style: {
    bgColor: '#ecfccb', title: 'FUN MATCH', titleFont: IMPACT, titleColor: '#15803d', titleScale: 0.19, titleStroke: 6, titleStrokeColor: '#ffffff', titleShadow: false, upper: true,
    pill: { text: 'BADMINTON', bg: '#f97316', color: '#ffffff', w: 0.56 }, subBind: 'date', subColor: '#166534', subShadow: false, subUpper: true,
    cta: 'Ayo foto bareng tim! 🏸', ctaColor: '#14532d', ctaShadow: false,
    btn: { bg: '#f97316', color: '#ffffff', label: '#ffffff', ring: '#ffffff', font: BLACK }, galleryBg: '#16a34a', galleryColor: '#ffffff', lockColor: 'rgba(20,83,45,0.6)',
  },
  printArt: () => draw(600, 1800, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    A.courtTopDown(ctx, 40, 290, 520, 1350, 'rgba(22,163,74,0.12)', 4);
    ctx.fillStyle = A.linear(ctx, 0, 0, w, 280, [[0, '#16a34a'], [1, '#15803d']]); ctx.fillRect(0, 0, w, 270);
    A.halftone(ctx, 0, 0, w, 270, 'rgba(255,255,255,0.18)', 22, 6, 'br');
    ctx.fillStyle = '#f97316'; ctx.fillRect(0, 262, w, 10);
    ctx.fillStyle = '#15803d'; ctx.fillRect(0, 1650, w, 150);
    ctx.fillStyle = '#f97316'; ctx.fillRect(0, 1645, w, 8);
  }),
  stickers: { shuttle: () => draw(500, 500, (ctx) => A.shuttlecock(ctx, 270, 400, 360, -0.8, { shadow: 'rgba(0,0,0,0.3)', thread: '#f97316', band: '#16a34a' })) },
  print: (f) => ({
    version: 1, name: 'Fun Match · Strip Daylight', size: 'strip', w: 600, h: 1800, bgColor: '#ffffff', bgImage: f.printBg, overlay: '',
    elements: [
      T({ text: 'FUN MATCH', x: 20, y: 20, w: 560, h: 150, size: 120, font: IMPACT, color: '#ffffff', shadow: true }),
      { type: 'shape', x: 120, y: 172, w: 360, h: 66, fill: '#f97316', radius: 33 },
      T({ text: 'BADMINTON', x: 120, y: 172, w: 360, h: 66, size: 40, font: BLACK, color: '#ffffff', bold: true }),
      P({ photo: 0, x: 40, y: 300, w: 520, h: 320, radius: 16 }),
      P({ photo: 1, x: 40, y: 640, w: 520, h: 320, radius: 16 }),
      P({ photo: 2, x: 40, y: 980, w: 520, h: 320, radius: 16 }),
      P({ photo: 3, x: 40, y: 1320, w: 520, h: 320, radius: 16 }),
      T({ bind: 'title', x: 30, y: 1660, w: 400, h: 70, size: 46, font: BLACK, color: '#ffffff', bold: true, align: 'left' }),
      T({ bind: 'date', x: 30, y: 1728, w: 400, h: 50, size: 28, font: MODERN, color: '#d9f99d', bold: true, align: 'left', upper: true }),
      { type: 'image', src: f.shuttle, x: 430, y: 1630, w: 170, h: 170, fit: 'contain', rotate: 10 },
    ],
  }),
};

const fmSmash = {
  id: 'fm-smash', category: 'sport', name: 'Fun Match Badminton · Smash Comic',
  desc: 'Gaya komik pop-art merah-kuning, efek "SMASH!", teks bergaris tebal. Cetak grid 2×2.',
  accent: '#facc15',
  welcomeArt: (w, h) => draw(w, h, (ctx) => {
    const s = Math.min(w, h);
    ctx.fillStyle = '#ef4444'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.moveTo(0, h * 0.62); ctx.lineTo(w, h * 0.38); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    A.halftone(ctx, 0, 0, w, h * 0.6, 'rgba(0,0,0,0.13)', s * 0.028, s * 0.009, 'tl');
    A.halftone(ctx, 0, h * 0.4, w, h * 0.6, 'rgba(239,68,68,0.25)', s * 0.028, s * 0.009, 'br');
    // burst
    ctx.save(); ctx.translate(w * 0.5, h * (h > w ? 0.3 : 0.26)); ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#111827'; ctx.lineWidth = s * 0.008;
    ctx.beginPath();
    const sxB = h > w ? 1 : 1.55, syB = h > w ? 0.8 : 0.55;
    for (let i = 0; i < 28; i++) { const r = i % 2 ? s * 0.25 : s * 0.36; const a = (i / 28) * Math.PI * 2; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * sxB, Math.sin(a) * r * syB); }
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    A.speedLines(ctx, w, h, 'rgba(255,255,255,0.5)', 22, -0.5, 4);
    A.shuttlecock(ctx, w * 0.84, h * 0.6, s * 0.26, -2.3, { shadow: 'rgba(0,0,0,0.35)', thread: '#ef4444', band: '#111827', line: '#111827' });
    A.racket(ctx, w * 0.02, h * 1.02, s * 0.6, 0.5, { frame: '#111827', wrap: '#ef4444', strings: 'rgba(17,24,39,0.5)', shaft: '#111827' });
  }),
  style: {
    bgColor: '#ef4444', title: 'FUN MATCH', titleFont: IMPACT, titleColor: '#facc15', titleScale: 0.17, titleStroke: 10, titleStrokeColor: '#111827', titleShadow: false, upper: true,
    pill: { text: 'BADMINTON', bg: '#111827', color: '#facc15', w: 0.54 }, subBind: 'date', subColor: '#111827', subShadow: false, subUpper: true,
    cta: 'SMASH tombolnya! 💥', ctaColor: '#111827', ctaShadow: false, ctaFont: BLACK,
    btn: { bg: '#111827', color: '#facc15', label: '#111827', ring: '#ffffff', font: BLACK }, galleryBg: '#111827', galleryColor: '#facc15',
  },
  printArt: () => draw(1200, 1800, (ctx, w, h) => {
    ctx.fillStyle = '#facc15'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, 220); ctx.lineTo(0, 330); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 1560); ctx.lineTo(w, 1470); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    A.halftone(ctx, 0, 300, w, 1200, 'rgba(239,68,68,0.18)', 30, 9, 'br');
  }),
  stickers: { shuttle: () => draw(500, 500, (ctx) => A.shuttlecock(ctx, 270, 400, 360, -0.6, { shadow: 'rgba(0,0,0,0.35)', thread: '#ef4444', band: '#111827', line: '#111827' })) },
  print: (f) => ({
    version: 1, name: 'Fun Match · Smash Grid', size: 'portrait', w: 1200, h: 1800, bgColor: '#facc15', bgImage: f.printBg, overlay: '',
    elements: [
      T({ text: 'FUN MATCH', x: 60, y: 30, w: 1080, h: 170, size: 150, font: IMPACT, color: '#facc15', stroke: 8, strokeColor: '#111827' }),
      { type: 'shape', x: 360, y: 205, w: 480, h: 70, fill: '#111827', radius: 35 },
      T({ text: 'BADMINTON', x: 360, y: 205, w: 480, h: 70, size: 44, font: BLACK, color: '#facc15', bold: true }),
      P({ photo: 0, x: 60, y: 330, w: 525, h: 560, border: 10, borderColor: '#111827' }),
      P({ photo: 1, x: 615, y: 330, w: 525, h: 560, border: 10, borderColor: '#111827' }),
      P({ photo: 2, x: 60, y: 920, w: 525, h: 560, border: 10, borderColor: '#111827' }),
      P({ photo: 3, x: 615, y: 920, w: 525, h: 560, border: 10, borderColor: '#111827' }),
      T({ bind: 'title', x: 60, y: 1560, w: 820, h: 110, size: 72, font: IMPACT, color: '#ffffff', stroke: 5, strokeColor: '#111827', align: 'left' }),
      T({ bind: 'date', x: 60, y: 1670, w: 820, h: 70, size: 40, font: BLACK, color: '#111827', bold: true, align: 'left', upper: true }),
      { type: 'image', src: f.shuttle, x: 910, y: 1510, w: 260, h: 260, fit: 'contain', rotate: -15 },
    ],
  }),
};

const wedding = {
  id: 'wedding-gold', category: 'wedding', name: 'Elegant Gold Wedding',
  desc: 'Krem gading, bingkai art-deco emas, bokeh lembut. Cetak 2 foto portrait.',
  accent: '#b08d57',
  welcomeArt: (w, h) => draw(w, h, (ctx) => {
    A.fillBg(ctx, w, h, [[0, '#fdfaf3'], [1, '#efe3c8']]);
    A.bokeh(ctx, w, h, ['#e9cf9a', '#ffffff', '#d9b56f'], 45, 12);
    A.artDecoFrame(ctx, w, h, '#b08d57', 0.045);
  }),
  style: {
    bgColor: '#f7f0e1', title: '', titleBind: 'title', titleFont: SCRIPT, titleColor: '#8a6a3a', titleScale: 0.12, titleShadow: false,
    pill: null, subBind: 'date', subColor: '#8a6a3a', subFont: SERIF, subShadow: false, subUpper: true,
    cta: 'Abadikan momen bahagia ✨', ctaColor: '#8a6a3a', ctaFont: SERIF, ctaShadow: false,
    btn: { bg: '#ffffff', color: '#b08d57', label: '#8a6a3a', ring: '#b08d57', font: SERIF }, galleryBg: '#ffffff', galleryColor: '#b08d57', lockColor: 'rgba(138,106,58,0.6)',
  },
  printArt: () => draw(1200, 1800, (ctx, w, h) => { A.fillBg(ctx, w, h, [[0, '#fffdf8'], [1, '#f3e9d2']]); A.artDecoFrame(ctx, w, h, '#b08d57', 0.035); }),
  print: (f) => ({
    version: 1, name: 'Gold Wedding · 2 Foto', size: 'portrait', w: 1200, h: 1800, bgColor: '#fffdf8', bgImage: f.printBg, overlay: '',
    elements: [
      P({ photo: 0, x: 110, y: 120, w: 980, h: 640, border: 6, borderColor: '#b08d57' }),
      P({ photo: 1, x: 110, y: 790, w: 980, h: 640, border: 6, borderColor: '#b08d57' }),
      T({ bind: 'title', x: 110, y: 1460, w: 980, h: 170, size: 110, font: SCRIPT, color: '#8a6a3a' }),
      T({ bind: 'date', x: 110, y: 1630, w: 980, h: 60, size: 36, font: SERIF, color: '#8a6a3a', upper: true, spacing: 6 }),
    ],
  }),
};

const birthday = {
  id: 'birthday-confetti', category: 'birthday', name: 'Confetti Birthday',
  desc: 'Pastel ceria dengan balon & confetti. Cetak grid 2×2.',
  accent: '#ec4899',
  welcomeArt: (w, h) => draw(w, h, (ctx) => {
    const s = Math.min(w, h);
    A.fillBg(ctx, w, h, [[0, '#fde2e4'], [0.5, '#fef3c7'], [1, '#dbeafe']], 120);
    A.confetti(ctx, w, h, ['#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#a855f7'], 220, 31);
    const cols = ['#ec4899', '#3b82f6', '#f59e0b', '#10b981', '#a855f7'];
    [[0.1, 0.18, 0.09], [0.2, 0.1, 0.07], [0.04, 0.4, 0.06], [0.88, 0.15, 0.09], [0.78, 0.08, 0.065], [0.95, 0.38, 0.06]].forEach(([x, y, r], i) => A.balloon(ctx, w * x, h * y, s * r, cols[i % cols.length]));
  }),
  style: {
    bgColor: '#fdf2f8', title: 'Happy Birthday!', titleFont: BLACK, titleColor: '#ec4899', titleScale: 0.11, titleStroke: 5, titleStrokeColor: '#ffffff', titleShadow: false,
    pill: { text: '', bind: 'name', bg: '#3b82f6', color: '#ffffff', w: 0.6 }, subBind: 'date', subColor: '#6b21a8', subShadow: false,
    cta: 'Senyum & bergaya! 🎉', ctaColor: '#6b21a8', ctaShadow: false,
    btn: { bg: '#ec4899', color: '#ffffff', label: '#6b21a8', ring: '#ffffff' }, galleryBg: '#3b82f6', galleryColor: '#ffffff', lockColor: 'rgba(107,33,168,0.5)',
  },
  printArt: () => draw(1200, 1800, (ctx, w, h) => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); A.confetti(ctx, w, h, ['#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#a855f7'], 260, 77); }),
  print: (f) => ({
    version: 1, name: 'Birthday · Grid 4', size: 'portrait', w: 1200, h: 1800, bgColor: '#ffffff', bgImage: f.printBg, overlay: '',
    elements: [
      P({ photo: 0, x: 60, y: 60, w: 525, h: 650, radius: 30, border: 10, borderColor: '#ffffff' }),
      P({ photo: 1, x: 615, y: 60, w: 525, h: 650, radius: 30, border: 10, borderColor: '#ffffff' }),
      P({ photo: 2, x: 60, y: 740, w: 525, h: 650, radius: 30, border: 10, borderColor: '#ffffff' }),
      P({ photo: 3, x: 615, y: 740, w: 525, h: 650, radius: 30, border: 10, borderColor: '#ffffff' }),
      T({ text: 'Happy Birthday', x: 60, y: 1430, w: 1080, h: 150, size: 110, font: BLACK, color: '#ec4899', stroke: 5, strokeColor: '#ffffff' }),
      T({ bind: 'title', x: 60, y: 1580, w: 1080, h: 90, size: 60, font: BLACK, color: '#3b82f6', bold: true }),
      T({ bind: 'date', x: 60, y: 1670, w: 1080, h: 60, size: 36, font: MODERN, color: '#6b21a8', bold: true }),
    ],
  }),
};

const neon = {
  id: 'neon-party', category: 'party', name: 'Neon Night Party',
  desc: 'Synthwave ungu-pink dengan grid neon. Cetak strip 2×6 isi 3 foto.',
  accent: '#f0abfc',
  welcomeArt: (w, h) => draw(w, h, (ctx) => {
    const s = Math.min(w, h);
    A.fillBg(ctx, w, h, [[0, '#0f0221'], [0.55, '#2a0845'], [1, '#12002b']]);
    ctx.save(); ctx.beginPath(); ctx.arc(w / 2, h * 0.58, s * 0.3, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = A.linear(ctx, 0, h * 0.28, 0, h * 0.58, [[0, '#fde047'], [1, '#ec4899']]); ctx.fill();
    ctx.fillStyle = '#2a0845'; for (let i = 0; i < 6; i++) ctx.fillRect(w / 2 - s * 0.3, h * 0.58 - s * (0.04 + i * 0.045), s * 0.6, s * 0.012 + i * 2);
    ctx.restore();
    A.neonGrid(ctx, w, h, '#e879f9', 0.58);
    A.bokeh(ctx, w, h * 0.5, ['#22d3ee', '#e879f9'], 30, 4);
  }),
  style: {
    bgColor: '#12002b', title: '', titleBind: 'title', titleFont: BLACK, titleColor: '#fdf4ff', titleScale: 0.12, titleShadow: true, upper: true,
    pill: { text: "LET'S PARTY", bg: '#e879f9', color: '#12002b', w: 0.5 }, subBind: 'date', subColor: '#67e8f9',
    cta: 'Pose paling heboh! 🪩', ctaColor: '#fdf4ff',
    btn: { bg: '#12002b', color: '#f0abfc', label: '#fdf4ff', ring: '#e879f9' }, galleryBg: 'rgba(232,121,249,0.9)', galleryColor: '#12002b',
  },
  printArt: () => draw(600, 1800, (ctx, w, h) => { A.fillBg(ctx, w, h, [[0, '#0f0221'], [1, '#2a0845']]); A.neonGrid(ctx, w, h, '#e879f9', 0.82); }),
  print: (f) => ({
    version: 1, name: 'Neon · Strip 3', size: 'strip', w: 600, h: 1800, bgColor: '#12002b', bgImage: f.printBg, overlay: '',
    elements: [
      P({ photo: 0, x: 40, y: 50, w: 520, h: 420, radius: 12, border: 5, borderColor: '#e879f9' }),
      P({ photo: 1, x: 40, y: 500, w: 520, h: 420, radius: 12, border: 5, borderColor: '#22d3ee' }),
      P({ photo: 2, x: 40, y: 950, w: 520, h: 420, radius: 12, border: 5, borderColor: '#e879f9' }),
      T({ bind: 'title', x: 30, y: 1410, w: 540, h: 130, size: 64, font: BLACK, color: '#fdf4ff', bold: true, shadow: true, upper: true }),
      T({ bind: 'date', x: 30, y: 1540, w: 540, h: 60, size: 32, font: MODERN, color: '#67e8f9', bold: true }),
    ],
  }),
};

const corporate = {
  id: 'corporate-clean', category: 'corporate', name: 'Clean Corporate',
  desc: 'Putih bersih dengan bidang diagonal biru. Cetak 1 foto portrait + area logo.',
  accent: '#1d4ed8',
  welcomeArt: (w, h) => draw(w, h, (ctx) => {
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1d4ed8'; ctx.beginPath(); ctx.moveTo(0, h * 0.82); ctx.lineTo(w, h * 0.68); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();
    ctx.fillStyle = 'rgba(96,165,250,0.6)'; ctx.beginPath(); ctx.moveTo(0, h * 0.74); ctx.lineTo(w, h * 0.62); ctx.lineTo(w, h * 0.7); ctx.lineTo(0, h * 0.84); ctx.fill();
    ctx.fillStyle = 'rgba(29,78,216,0.08)'; ctx.beginPath(); ctx.moveTo(w * 0.55, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.35); ctx.fill();
  }),
  style: {
    bgColor: '#f8fafc', title: '', titleBind: 'title', titleFont: MODERN, titleColor: '#0f172a', titleBold: true, titleScale: 0.1, titleShadow: false,
    pill: null, subBind: 'date', subColor: '#1d4ed8', subShadow: false,
    cta: 'Silakan pilih mode foto', ctaColor: '#ffffff', ctaShadow: false,
    btn: { bg: '#ffffff', color: '#1d4ed8', label: '#ffffff', ring: '#bfdbfe' }, galleryBg: '#1d4ed8', galleryColor: '#ffffff', lockColor: 'rgba(15,23,42,0.35)',
  },
  printArt: () => draw(1200, 1800, (ctx, w, h) => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#1d4ed8'; ctx.beginPath(); ctx.moveTo(0, 1560); ctx.lineTo(w, 1480); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill(); }),
  print: (f) => ({
    version: 1, name: 'Corporate · 1 Foto', size: 'portrait', w: 1200, h: 1800, bgColor: '#ffffff', bgImage: f.printBg, overlay: '',
    elements: [
      P({ photo: 0, x: 60, y: 60, w: 1080, h: 1320, radius: 12 }),
      T({ bind: 'title', x: 60, y: 1395, w: 1080, h: 100, size: 64, font: MODERN, color: '#0f172a', bold: true, align: 'left' }),
      T({ bind: 'date', x: 60, y: 1600, w: 700, h: 70, size: 40, font: MODERN, color: '#ffffff', bold: true, align: 'left' }),
      T({ text: 'LOGO ANDA', x: 820, y: 1590, w: 320, h: 120, size: 40, font: MODERN, color: 'rgba(255,255,255,0.6)', bold: true }),
    ],
  }),
};

export const THEMES = [fmNight, fmDay, fmSmash, wedding, birthday, neon, corporate];

const blobOf = (c, type = 'image/png', q) => new Promise((r) => c.toBlob(r, type, q));

/**
 * Build all parts of a theme for a device.
 * Returns { screen, print, files: Map(name → canvas), welcome, design }.
 */
export function buildTheme(theme, device, stamp = Date.now().toString(36)) {
  const { w, h } = DEVICES[device];
  const files = new Map();
  const welcomeName = `theme-${theme.id}-welcome-${stamp}.jpg`;
  const printName = `theme-${theme.id}-print-${stamp}.jpg`;
  files.set(welcomeName, theme.welcomeArt(w, h));
  files.set(printName, theme.printArt());
  const names = { printBg: printName };
  for (const [k, fn] of Object.entries(theme.stickers || {})) {
    const n = `theme-${theme.id}-${k}-${stamp}.png`;
    files.set(n, fn());
    names[k] = n;
  }
  const screen = standardScreen(device, theme.style);
  screen.bgImage = welcomeName;
  screen.theme = theme.id;
  const print = { ...theme.print(names), themeId: theme.id };
  return { screen, print, files, welcome: { accent: theme.accent } };
}

export async function writeThemeFiles(fs, base, files) {
  for (const [name, c] of files) {
    await fs.write(`${base}/${name}`, await blobOf(c, name.endsWith('.png') ? 'image/png' : 'image/jpeg', 0.92));
  }
}

/** Small preview canvas: welcome art + title/pill text. */
export function themeThumb(theme, w = 270, h = 360) {
  const c = theme.welcomeArt(w, h);
  const ctx = c.getContext('2d');
  const st = theme.style;
  const s = Math.min(w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const title = st.title || 'Nama Event';
  let size = s * (st.titleScale || 0.15);
  const fam = fontCss(st.titleFont);
  do { ctx.font = `${st.titleBold ? '800 ' : ''}${size}px ${fam}`; size -= 1; } while (ctx.measureText(title).width > w * 0.9 && size > 8);
  const ty = h * 0.19 + s * 0.1;
  if (st.titleStroke) { ctx.lineWidth = Math.max(2, st.titleStroke / 4); ctx.strokeStyle = st.titleStrokeColor; ctx.lineJoin = 'round'; ctx.strokeText(title, w / 2, ty); }
  ctx.fillStyle = st.titleColor; ctx.fillText(title, w / 2, ty);
  if (st.pill) {
    const pw = s * (st.pill.w || 0.52), ph = s * 0.085, py = h * 0.19 + s * 0.215;
    ctx.fillStyle = st.pill.bg; A.roundRect(ctx, (w - pw) / 2, py, pw, ph, ph / 2); ctx.fill();
    ctx.fillStyle = st.pill.color; ctx.font = `800 ${ph * 0.5}px ${fontCss(BLACK)}`; ctx.fillText(st.pill.text || 'NAMA EVENT', w / 2, py + ph / 2 + 1);
  }
  const btn = s * 0.15, by = h * 0.71;
  [-1, 0, 1].forEach((i) => { ctx.fillStyle = st.btn.bg; ctx.beginPath(); ctx.arc(w / 2 + i * btn * 1.5, by + btn / 2, btn / 2, 0, Math.PI * 2); ctx.fill(); if (st.btn.ring) { ctx.strokeStyle = st.btn.ring; ctx.lineWidth = 2; ctx.stroke(); } });
  return c;
}
