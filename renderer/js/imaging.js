// Image processing: filters, chroma key (green screen), layout composition, GIF encoding.
import { GIFEncoder, quantize, applyPalette } from '../vendor/gifenc.esm.js';

// ---------------- filters (pure pixel ops → identical on Windows & iOS) ----------------
export const FILTERS = {
  none: { label: 'Normal' },
  bw: { label: 'Hitam Putih', sat: 0, contrast: 1.15 },
  noir: { label: 'Noir', sat: 0, contrast: 1.45, bright: -8 },
  vintage: { label: 'Vintage', sepia: 0.55, contrast: 1.05, fade: 18 },
  warm: { label: 'Hangat', r: 1.08, b: 0.9, sat: 1.1 },
  cool: { label: 'Sejuk', r: 0.92, b: 1.1 },
  vivid: { label: 'Vivid', sat: 1.4, contrast: 1.1 },
  glam: { label: 'Glam (halus)', smooth: 0.45, bright: 10, sat: 0.95, contrast: 0.97 },
  glamBw: { label: 'Glam B&W', smooth: 0.45, sat: 0, contrast: 1.2, bright: 6 },
};

export function applyFilter(canvas, name) {
  const f = FILTERS[name];
  if (!f || name === 'none') return canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width: w, height: h } = canvas;
  if (f.smooth) softSmooth(canvas, f.smooth);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const sat = f.sat ?? 1, con = f.contrast ?? 1, br = f.bright ?? 0, sep = f.sepia ?? 0, fade = f.fade ?? 0;
  const rm = f.r ?? 1, bm = f.b ?? 1;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] * rm, g = d[i + 1], b = d[i + 2] * bm;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
    if (sep) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * b, sg = 0.349 * r + 0.686 * g + 0.168 * b, sb = 0.272 * r + 0.534 * g + 0.131 * b;
      r += (sr - r) * sep; g += (sg - g) * sep; b += (sb - b) * sep;
    }
    r = (r - 128) * con + 128 + br; g = (g - 128) * con + 128 + br; b = (b - 128) * con + 128 + br;
    if (fade) { r = fade + r * (1 - fade / 255); g = fade + g * (1 - fade / 255); b = fade + b * (1 - fade / 255); }
    d[i] = r; d[i + 1] = g; d[i + 2] = b; // Uint8ClampedArray clamps
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Beauty filter (0..1): skin smoothing + slight glow. */
export function beautify(canvas, amount) {
  if (amount > 0) softSmooth(canvas, Math.min(0.7, amount * 0.7));
  return canvas;
}

/** Cheap skin smoothing: blend a downscaled→upscaled (blurred) copy over the image. */
function softSmooth(canvas, amount) {
  const ctx = canvas.getContext('2d');
  const s = document.createElement('canvas');
  s.width = Math.max(1, canvas.width / 6 | 0); s.height = Math.max(1, canvas.height / 6 | 0);
  const sc = s.getContext('2d');
  sc.imageSmoothingQuality = 'high';
  sc.drawImage(canvas, 0, 0, s.width, s.height);
  ctx.save();
  ctx.globalAlpha = amount;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalCompositeOperation = 'lighten';
  ctx.drawImage(s, 0, 0, canvas.width, canvas.height);
  ctx.restore();
}

// ---------------- green screen ----------------
/** Replace green background of `canvas` with `bg` image (cover). strength 0..1 */
export function chromaKey(canvas, bg, strength = 0.45) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const fg = ctx.getImageData(0, 0, w, h);
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const oc = out.getContext('2d', { willReadFrequently: true });
  if (bg) drawCover(oc, bg, 0, 0, w, h); else { oc.fillStyle = '#fff'; oc.fillRect(0, 0, w, h); }
  const back = oc.getImageData(0, 0, w, h);
  const d = fg.data, b = back.data;
  const t1 = 10 + (1 - strength) * 50; // diff where keying starts
  const t2 = t1 + 45;                  // diff where fully transparent
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], bl = d[i + 2];
    const diff = g - Math.max(r, bl);
    let a = 1;
    if (diff > t1) a = diff >= t2 ? 0 : 1 - (diff - t1) / (t2 - t1);
    const gg = diff > 0 ? Math.max(r, bl) + diff * 0.15 : g; // despill
    d[i] = r * a + b[i] * (1 - a);
    d[i + 1] = gg * a + b[i + 1] * (1 - a);
    d[i + 2] = bl * a + b[i + 2] * (1 - a);
  }
  ctx.putImageData(fg, 0, 0);
  return canvas;
}

// ---------------- layouts (300 dpi, 4x6 in) ----------------
// slot: [x, y, w, h]; text: [x, y, w, h]; strip: duplicated 2x6 strip on a 4x6 sheet (cut in half).
const STRIP4 = { slots: [[40, 40, 520, 360], [40, 424, 520, 360], [40, 808, 520, 360], [40, 1192, 520, 360]], text: [40, 1580, 520, 190] };
const STRIP3 = { slots: [[40, 50, 520, 440], [40, 520, 520, 440], [40, 990, 520, 440]], text: [40, 1460, 520, 300] };

export const LAYOUTS = {
  strip4: { label: 'Strip 2×6 · 4 foto', w: 1200, h: 1800, strip: STRIP4, shots: 4 },
  strip3: { label: 'Strip 2×6 · 3 foto', w: 1200, h: 1800, strip: STRIP3, shots: 3 },
  single: { label: '4×6 Portrait · 1 foto', w: 1200, h: 1800, slots: [[60, 60, 1080, 1440]], text: [60, 1530, 1080, 230], shots: 1 },
  polaroid: { label: 'Polaroid · 1 foto', w: 1200, h: 1800, slots: [[100, 100, 1000, 1000]], text: [100, 1160, 1000, 520], shots: 1 },
  duo: { label: '4×6 Portrait · 2 foto', w: 1200, h: 1800, slots: [[60, 60, 1080, 720], [60, 810, 1080, 720]], text: [60, 1560, 1080, 200], shots: 2 },
  grid4: { label: 'Grid 2×2 · 4 foto', w: 1200, h: 1800, slots: [[60, 60, 525, 680], [615, 60, 525, 680], [60, 770, 525, 680], [615, 770, 525, 680]], text: [60, 1480, 1080, 280], shots: 4 },
  singleL: { label: '6×4 Landscape · 1 foto', w: 1800, h: 1200, slots: [[50, 50, 1700, 960]], text: [50, 1030, 1700, 140], shots: 1 },
  trioL: { label: '6×4 Landscape · 3 foto', w: 1800, h: 1200, slots: [[50, 50, 1100, 880], [1180, 50, 570, 425], [1180, 505, 570, 425]], text: [50, 960, 1700, 210], shots: 3 },
  grid6L: { label: '6×4 Landscape · 6 foto', w: 1800, h: 1200, slots: [[50, 50, 550, 420], [625, 50, 550, 420], [1200, 50, 550, 420], [50, 495, 550, 420], [625, 495, 550, 420], [1200, 495, 550, 420]], text: [50, 945, 1700, 225], shots: 6 },
};

export function shotsFor(event) {
  if (event.mode === 'boomerang') return 1;
  if (event.mode === 'gif') return Math.max(2, event.gif?.frames || 4);
  if (event.layout === 'custom' && event.custom) return customShots(event.custom);
  return LAYOUTS[event.layout]?.shots || 1;
}

// ---------------- custom templates ----------------
export const TEMPLATE_SIZES = {
  portrait: { label: '4×6 Portrait (1200×1800)', w: 1200, h: 1800 },
  landscape: { label: '6×4 Landscape (1800×1200)', w: 1800, h: 1200 },
  strip: { label: 'Strip 2×6 (600×1800, dicetak 2 per lembar 4×6)', w: 600, h: 1800 },
};

export const customShots = (t) => Math.max(1, ...(t.elements || []).filter((e) => e.type === 'photo').map((e) => (e.photo || 0) + 1), 0);

/** Geometry for any event layout (built-in or custom), used by frame-guide export. */
export function layoutGeometry(ev) {
  if (ev.layout === 'custom' && ev.custom) {
    const t = ev.custom;
    const slots = (t.elements || []).filter((e) => e.type === 'photo').map((e) => [Math.round(e.x), Math.round(e.y), Math.round(e.w), Math.round(e.h)]);
    if (t.size === 'strip') return { label: t.name, w: 1200, h: t.h, strip: { slots } };
    return { label: t.name, w: t.w, h: t.h, slots };
  }
  return LAYOUTS[ev.layout] || LAYOUTS.strip4;
}

function resolveText(el, ev) {
  const d = ev?.design || {};
  switch (el.bind) {
    case 'title': return d.title || ev?.name || 'Judul Event';
    case 'subtitle': return d.subtitle || 'Sub judul';
    case 'name': return ev?.name || 'Nama Event';
    case 'survey1': case 'survey2': case 'survey3': {
      const i = +el.bind.slice(-1) - 1;
      return ev?._answers ? (ev._answers[i] ?? '') : `Jawaban survei ${i + 1}`;
    }
    case 'date': {
      if (!ev?.date) return '12 Desember 2026';
      const dt = new Date(ev.date + 'T00:00:00');
      return isNaN(dt) ? ev.date : dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    }
    default: return el.text || '';
  }
}

function drawContain(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const s = Math.min(w / iw, h / ih);
  ctx.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s);
}

function drawElement(ctx, el, photos, images, ev) {
  ctx.save();
  ctx.globalAlpha = el.opacity ?? 1;
  if (el.rotate) {
    ctx.translate(el.x + el.w / 2, el.y + el.h / 2);
    ctx.rotate((el.rotate * Math.PI) / 180);
    ctx.translate(-(el.x + el.w / 2), -(el.y + el.h / 2));
  }
  const { x, y, w, h } = el;
  if (el.type === 'photo') {
    const b = el.border || 0, r = el.radius || 0;
    if (b) { ctx.fillStyle = el.borderColor || '#fff'; roundRect(ctx, x - b, y - b, w + b * 2, h + b * 2, r ? r + b : 0); ctx.fill(); }
    roundRect(ctx, x, y, w, h, r);
    ctx.clip();
    const img = photos.length ? photos[(el.photo || 0) % photos.length] : null;
    if (img) drawCover(ctx, img, x, y, w, h);
    else { ctx.fillStyle = '#d1d5db'; ctx.fillRect(x, y, w, h); }
  } else if (el.type === 'shape') {
    ctx.fillStyle = el.fill || '#000';
    roundRect(ctx, x, y, w, h, el.radius || 0);
    ctx.fill();
  } else if (el.type === 'image') {
    const img = images?.get(el.src);
    if (img) { if (el.fit === 'cover') { roundRect(ctx, x, y, w, h, el.radius || 0); ctx.clip(); drawCover(ctx, img, x, y, w, h); } else drawContain(ctx, img, x, y, w, h); }
    else { ctx.strokeStyle = '#9ca3af'; ctx.setLineDash([10, 8]); ctx.strokeRect(x, y, w, h); }
  } else if (el.type === 'text') {
    const raw = resolveText(el, ev);
    const lines = (el.upper ? raw.toUpperCase() : raw).split('\n');
    const family = (el.font || '').includes(',') ? el.font : `"${el.font || 'Georgia'}", Georgia, serif`;
    const weight = el.bold ? '700' : '400';
    const style = el.italic ? 'italic ' : '';
    let size = el.size || 60;
    const widest = () => Math.max(...lines.map((l) => ctx.measureText(l).width));
    do { ctx.font = `${style}${weight} ${size}px ${family}`; size -= 2; } while ((widest() > w || lines.length * size * 1.2 > h + size) && size > 8);
    size += 2;
    ctx.fillStyle = el.color || '#111';
    ctx.textBaseline = 'middle';
    ctx.textAlign = el.align || 'center';
    if (el.shadow) { ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = size * 0.15; ctx.shadowOffsetY = size * 0.05; }
    const tx = el.align === 'left' ? x : el.align === 'right' ? x + w : x + w / 2;
    const lh = size * 1.2;
    const top = y + h / 2 - ((lines.length - 1) * lh) / 2;
    if (el.stroke) {
      ctx.save(); ctx.shadowColor = 'transparent';
      ctx.lineJoin = 'round'; ctx.lineWidth = el.stroke * 2; ctx.strokeStyle = el.strokeColor || '#000';
      lines.forEach((l, i) => ctx.strokeText(l, tx, top + i * lh));
      ctx.restore();
    }
    lines.forEach((l, i) => ctx.fillText(l, tx, top + i * lh));
  }
  ctx.restore();
}

/**
 * Render a custom template. assets.images: Map(filename → HTMLImageElement).
 * opts.single: render only one strip (editor), otherwise strips are duplicated on a 4×6 sheet.
 */
export function composeCustom(t, photos, assets = {}, ev = null, opts = {}) {
  const strip = t.size === 'strip' && !opts.single;
  const c = document.createElement('canvas');
  c.width = strip ? t.w * 2 : t.w; c.height = t.h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  const images = assets.images || new Map();
  for (const ox of strip ? [0, t.w] : [0]) {
    ctx.save();
    ctx.translate(ox, 0);
    ctx.beginPath(); ctx.rect(0, 0, t.w, t.h); ctx.clip();
    ctx.fillStyle = t.bgColor || '#fff';
    ctx.fillRect(0, 0, t.w, t.h);
    const bg = images.get(t.bgImage);
    if (bg) drawCover(ctx, bg, 0, 0, t.w, t.h);
    for (const el of t.elements) if (!el.hidden) drawElement(ctx, el, photos, images, ev);
    const ov = images.get(t.overlay);
    if (ov) ctx.drawImage(ov, 0, 0, t.w, t.h);
    ctx.restore();
  }
  if (strip) {
    ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.setLineDash([8, 10]);
    ctx.beginPath(); ctx.moveTo(t.w, 0); ctx.lineTo(t.w, t.h); ctx.stroke();
  }
  return c;
}

/** Convert a built-in layout into an editable custom template. */
export function templateFromLayout(layoutKey, design = {}, name) {
  const L = LAYOUTS[layoutKey] || LAYOUTS.strip4;
  const def = L.strip || L;
  const size = L.strip ? 'strip' : L.w > L.h ? 'landscape' : 'portrait';
  const { w, h } = TEMPLATE_SIZES[size];
  const els = def.slots.map(([x, y, sw, sh], i) => ({ type: 'photo', x, y, w: sw, h: sh, photo: i, radius: design.radius || 0, border: design.border || 0, borderColor: design.borderColor || '#ffffff' }));
  if (def.text) {
    const [x, y, tw, th] = def.text;
    const font = design.font || 'Georgia', color = design.textColor || '#1f2937';
    els.push({ type: 'text', bind: 'title', x, y, w: tw, h: Math.round(th * 0.58), size: L.strip ? 64 : 100, font, color, bold: true, align: 'center' });
    els.push({ type: 'text', bind: 'subtitle', x, y: y + Math.round(th * 0.58), w: tw, h: Math.round(th * 0.38), size: L.strip ? 32 : 50, font, color, align: 'center' });
  }
  return { version: 1, name: name || `Kustom – ${L.label}`, size, w, h, bgColor: design.bgColor || '#ffffff', bgImage: '', overlay: '', elements: els };
}

export function loadImage(src) {
  return new Promise((res, rej) => {
    if (!src) return res(null);
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Gagal memuat gambar'));
    i.src = src;
  });
}

export function drawCover(ctx, img, x, y, w, h) {
  const iw = img.videoWidth || img.naturalWidth || img.width;
  const ih = img.videoHeight || img.naturalHeight || img.height;
  const s = Math.max(w / iw, h / ih);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}

function fitText(ctx, text, maxW, size, font, weight = '700') {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${font}`; s -= 2; } while (ctx.measureText(text).width > maxW && s > 10);
}

/**
 * Compose the print image.
 * @param event event config
 * @param photos array of CanvasImageSource (already filtered)
 * @param assets { bg, overlay } HTMLImageElements (or null)
 */
export function composePrint(event, photos, assets = {}) {
  if (event.layout === 'custom' && event.custom) return composeCustom(event.custom, photos, assets, event);
  const L = LAYOUTS[event.layout] || LAYOUTS.strip4;
  const D = event.design;
  const c = document.createElement('canvas');
  c.width = L.w; c.height = L.h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = D.bgColor || '#fff';
  ctx.fillRect(0, 0, L.w, L.h);
  if (assets.bg) drawCover(ctx, assets.bg, 0, 0, L.w, L.h);

  const panels = L.strip ? [0, 600] : [0];
  const def = L.strip || L;
  for (const ox of panels) {
    def.slots.forEach(([x, y, w, h], i) => {
      const img = photos.length ? photos[i % photos.length] : null;
      ctx.save();
      if (D.border) {
        ctx.fillStyle = D.borderColor || '#fff';
        roundRect(ctx, ox + x - D.border, y - D.border, w + D.border * 2, h + D.border * 2, (D.radius || 0) + D.border);
        ctx.fill();
      }
      roundRect(ctx, ox + x, y, w, h, D.radius || 0);
      ctx.clip();
      if (img) drawCover(ctx, img, ox + x, y, w, h);
      else { ctx.fillStyle = '#d1d5db'; ctx.fillRect(ox + x, y, w, h); }
      ctx.restore();
    });
    if (D.showText && def.text) {
      const [tx, ty, tw, th] = def.text;
      ctx.fillStyle = D.textColor || '#111';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const font = `"${D.font || 'Georgia'}", Georgia, serif`;
      const hasSub = !!D.subtitle;
      const titleSize = Math.min(th * (hasSub ? 0.42 : 0.6), L.strip ? 64 : 110);
      fitText(ctx, D.title || '', tw * 0.94, titleSize, font);
      ctx.fillText(D.title || '', ox + tx + tw / 2, ty + th * (hasSub ? 0.38 : 0.5));
      if (hasSub) {
        fitText(ctx, D.subtitle, tw * 0.9, titleSize * 0.5, font, '400');
        ctx.fillText(D.subtitle, ox + tx + tw / 2, ty + th * 0.75);
      }
    }
  }
  if (L.strip) { // faint cut guide
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.setLineDash([8, 10]);
    ctx.beginPath(); ctx.moveTo(600, 0); ctx.lineTo(600, L.h); ctx.stroke();
  }
  if (assets.overlay) ctx.drawImage(assets.overlay, 0, 0, L.w, L.h);
  return c;
}

/**
 * Guide PNG for designing a frame overlay in Canva/Photopea.
 * Frame area = light grey with grid, photo slots = transparent holes (outlined + labelled),
 * text area = dashed box. Same pixel size & positions as composePrint.
 */
export function frameTemplate(layout) {
  const L = typeof layout === 'string' ? (LAYOUTS[layout] || LAYOUTS.strip4) : layout;
  const c = document.createElement('canvas');
  c.width = L.w; c.height = L.h;
  const ctx = c.getContext('2d');
  const def = L.strip || L;
  const panels = L.strip ? [0, 600] : [0];

  // frame area + 50px grid
  ctx.fillStyle = '#eceff3';
  ctx.fillRect(0, 0, L.w, L.h);
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= L.w; x += 50) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, L.h); ctx.stroke(); }
  for (let y = 0; y <= L.h; y += 50) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(L.w, y + 0.5); ctx.stroke(); }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const ox of panels) {
    // text area
    if (def.text) {
      const [x, y, w, h] = def.text;
      ctx.save();
      ctx.setLineDash([14, 10]);
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 3;
      ctx.strokeRect(ox + x, y, w, h);
      ctx.restore();
      ctx.fillStyle = '#4f46e5';
      ctx.font = `600 ${L.strip ? 26 : 38}px "Segoe UI", Arial, sans-serif`;
      ctx.fillText('Area teks / logo', ox + x + w / 2, y + h / 2 - (L.strip ? 18 : 24));
      ctx.font = `400 ${L.strip ? 20 : 26}px "Segoe UI", Arial, sans-serif`;
      ctx.fillText(`${w}×${h} px  @ (${ox + x}, ${y})`, ox + x + w / 2, y + h / 2 + (L.strip ? 16 : 22));
    }
    // photo holes
    def.slots.forEach(([x, y, w, h], i) => {
      ctx.clearRect(ox + x, y, w, h);
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 4;
      ctx.strokeRect(ox + x + 2, y + 2, w - 4, h - 4);
      const size = Math.max(22, Math.min(54, w / 9));
      ctx.fillStyle = 'rgba(225,29,72,0.9)';
      ctx.font = `700 ${size}px "Segoe UI", Arial, sans-serif`;
      ctx.fillText(`FOTO ${i + 1}`, ox + x + w / 2, y + h / 2 - size * 0.55);
      ctx.font = `400 ${size * 0.55}px "Segoe UI", Arial, sans-serif`;
      ctx.fillText(`${w}×${h} px  @ (${ox + x}, ${y})`, ox + x + w / 2, y + h / 2 + size * 0.45);
    });
  }
  if (L.strip) {
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(600, 0); ctx.lineTo(600, L.h); ctx.stroke();
    ctx.restore();
  }
  // caption in the outer margin
  ctx.fillStyle = '#334155';
  ctx.font = '400 18px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`Template ${L.label} · ${L.w}×${L.h} px · lubang transparan = foto${L.strip ? ' · garis tengah = potong' : ''}`, 12, L.h - 8);
  return c;
}

// ---------------- capture helpers ----------------
export function grabFrame(video, mirror, maxW = 2400, rotation = 0, flipV = false) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (vw < 32 || vh < 32) throw new Error('Kamera tidak aktif / terputus');
  const s = Math.min(1, maxW / vw);
  const w = Math.round(vw * s), hh = Math.round(vh * s);
  const side = rotation === 90 || rotation === 270;
  const c = document.createElement('canvas');
  c.width = side ? hh : w; c.height = side ? w : hh;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  if (mirror || flipV) ctx.scale(mirror ? -1 : 1, flipV ? -1 : 1);
  if (rotation) ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(video, -w / 2, -hh / 2, w, hh);
  return c;
}

export function scaled(canvas, maxW) {
  const s = Math.min(1, maxW / canvas.width);
  const c = document.createElement('canvas');
  c.width = Math.round(canvas.width * s); c.height = Math.round(canvas.height * s);
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  return c;
}

export const canvasToBlob = (c, type = 'image/jpeg', q = 0.93) => new Promise((r) => c.toBlob(r, type, q));

/** Encode frames (canvases) into an animated GIF. Returns Blob. */
export function encodeGif(frames, delay = 400, maxW = 540, colors = 128) {
  const first = scaled(frames[0], maxW);
  const w = first.width, h = first.height;
  const enc = GIFEncoder();
  for (const f of frames) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    drawCover(ctx, f, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const palette = quantize(data, colors);
    enc.writeFrame(applyPalette(data, palette), w, h, { palette, delay });
  }
  enc.finish();
  return new Blob([enc.bytes()], { type: 'image/gif' });
}

/** Placeholder sample photo for template previews. */
export function samplePhoto(i = 0, w = 800, h = 600) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const hues = [340, 200, 40, 160, 270, 20];
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, `hsl(${hues[i % 6]} 70% 70%)`);
  g.addColorStop(1, `hsl(${(hues[i % 6] + 40) % 360} 70% 45%)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(w / 2, h * 0.42, h * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.95, h * 0.32, h * 0.3, 0, Math.PI, 0); ctx.fill();
  return c;
}
