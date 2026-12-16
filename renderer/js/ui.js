// Tiny DOM helpers, toasts, modals, QR, sounds, printing helper.
import qrcode from '../vendor/qrcode.mjs';
import { platform } from './platform/index.js';
import { getSettings, saveSettings, patchSession } from './store.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);

export function toast(msg, type = 'info', ms = 3200) {
  let wrap = $('#toasts');
  if (!wrap) document.body.append((wrap = h('div', { id: 'toasts' })));
  const ICON = { ok: '✓', warn: '!', err: '✕', info: 'i' };
  const t = h('div', { class: `toast ${type}`, role: 'status' }, h('span', { class: 'toast-ico' }, ICON[type] || 'i'), h('span', {}, msg));
  wrap.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}

/** Small celebratory confetti burst (pure DOM/CSS, removes itself). */
export function confetti(x = window.innerWidth / 2, y = window.innerHeight / 3, n = 70) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#f43f5e', '#8b5cf6', '#0ea5e9', '#10b981', '#f59e0b', '#fde68a', '#fb7185'];
  const wrap = h('div', { class: 'confetti' });
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 260;
    const piece = h('i', { style: `left:${x}px;top:${y}px;background:${colors[i % colors.length]};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 120}px;--r:${Math.random() * 720 - 360}deg;animation-delay:${Math.random() * 80}ms;${i % 3 ? '' : 'border-radius:50%;'}` });
    wrap.append(piece);
  }
  document.body.append(wrap);
  setTimeout(() => wrap.remove(), 1600);
}

export function modal(content, { wide = false, onClose } = {}) {
  document.activeElement?.blur?.();
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); onClose?.(); };
  const esc = (e) => e.key === 'Escape' && close();
  const box = h('div', { class: `modal ${wide ? 'wide' : ''}`, onclick: (e) => e.stopPropagation() },
    h('button', { class: 'modal-x', onclick: close, 'aria-label': 'Tutup' }, '✕'), content);
  const back = h('div', { class: 'modal-back', onclick: close }, box);
  document.body.append(back);
  document.addEventListener('keydown', esc);
  return { close, box };
}

export function confirmBox(title, text, okLabel = 'Ya', danger = false) {
  return new Promise((res) => {
    let m;
    const done = (v) => { res(v); m.close(); };
    m = modal(h('div', {},
      h('h3', {}, title), h('p', { class: 'muted' }, text),
      h('div', { class: 'row end gap' },
        h('button', { class: 'btn ghost', onclick: () => done(false) }, 'Batal'),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => done(true) }, okLabel))),
    { onClose: () => res(false) });
  });
}

export function promptBox(title, fields) {
  return new Promise((res) => {
    let m;
    const inputs = fields.map((f) => h('input', { class: 'input', type: f.type || 'text', value: f.value || '', placeholder: f.placeholder || '', inputmode: f.inputmode }));
    const submit = (e) => { e.preventDefault(); res(inputs.map((i) => i.value)); m.close(); };
    m = modal(h('form', { onsubmit: submit },
      h('h3', {}, title),
      fields.map((f, i) => h('label', { class: 'field' }, h('span', {}, f.label), inputs[i])),
      h('div', { class: 'row end gap' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => { res(null); m.close(); } }, 'Batal'),
        h('button', { class: 'btn primary', type: 'submit' }, 'OK'))),
    { onClose: () => res(null) });
    setTimeout(() => inputs[0]?.focus(), 50);
  });
}

export function qrSvg(text, size = 240) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), m = 2, cell = 1;
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) path += `M${c + m} ${r + m}h1v1h-1z`;
  const box = n + m * 2;
  const el = h('div', { class: 'qr', style: `--qr:${size}px` });
  el.innerHTML = `<svg viewBox="0 0 ${box * cell} ${box * cell}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  return el;
}

// ---------------- sounds (WebAudio, no files) ----------------
let actx;
function ctx() { return (actx ||= new (window.AudioContext || window.webkitAudioContext)()); }
export function beep(freq = 880, dur = 0.12, vol = 0.15) {
  if (!getSettings().sound) return;
  try {
    const a = ctx(), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = freq; o.type = 'sine';
    g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur);
  } catch { /* ignore */ }
}
export function shutter() {
  if (!getSettings().sound) return;
  try {
    const a = ctx(), len = a.sampleRate * 0.12, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const s = a.createBufferSource(), g = a.createGain();
    g.gain.value = 0.35; s.buffer = buf; s.connect(g).connect(a.destination); s.start();
  } catch { /* ignore */ }
}

// ---------------- printing ----------------
export const PAPERS = {
  selphy: { label: 'Postcard 100×148 mm (4×6, mis. Canon SELPHY)', short: 'Postcard / 100×148 mm (4×6)', w: 100, h: 148 },
  '4x6': { label: '4×6 inch · 10×15 cm (101.6×152.4 mm)', short: '4×6 in / 10×15 cm', w: 101.6, h: 152.4 },
  '5x7': { label: '5×7 inch (127×178 mm)', short: '5×7 in', w: 127, h: 177.8 },
  a6: { label: 'A6 (105×148 mm)', short: 'A6', w: 105, h: 148 },
  a5: { label: 'A5 (148×210 mm)', short: 'A5', w: 148, h: 210 },
  a4: { label: 'A4 (210×297 mm)', short: 'A4', w: 210, h: 297 },
};

/** Human paper name, e.g. "4×6 · 10×15 cm (100×148 mm)". */
export function paperLabel(paper) {
  const w = Math.round(paper.w), hh = Math.round(paper.h);
  if (Math.abs(w - 100) <= 2 && Math.abs(hh - 150) <= 3) return '4×6 inci · 10×15 cm (' + paper.w + '×' + paper.h + ' mm)';
  return paper.label || `${paper.w}×${paper.h} mm`;
}

/** Lunarbooth print page for any printer: preview, copies, paper size and a short device-specific guide.
 *  Changing the paper here updates Settings › Printer. Resolves copies (0 = cancelled). */
export function printSheet({ src, copies = 1, max = 10 }) {
  return new Promise((resolve) => {
    let n = Math.max(1, Math.min(copies, max)), done = false;
    const count = h('b', {}, n);
    const go = h('button', { class: 'btn primary lg', type: 'button', onclick: () => { done = true; m.close(); resolve(n); } });
    const setN = (v) => { n = Math.max(1, Math.min(max, v)); count.textContent = n; go.textContent = `🖨 Cetak ${n} lembar`; };
    setN(n);
    const android = platform.kind === 'android', ios = platform.kind === 'ios';
    const guideList = h('ol', { class: 'ps-guide' });
    const drawGuide = () => {
      const p = PAPERS[getSettings().printer.paper] || PAPERS.selphy;
      const size = p.short || p.label;
      const steps = android
        ? [`Ukuran kertas ${size} dan tanpa tepi diatur otomatis.`, 'Pilih printer Anda di layar berikutnya (lewat Mopria atau layanan cetak bawaan printer).', 'Tekan tombol cetak.']
        : ios
          ? ['Pilih printer AirPrint Anda.', `Pilih ukuran kertas ${size}.`]
          : ['Pilih printer Anda.', `Ukuran kertas: ${size} (sama dengan kertas di printer).`, 'Nyalakan "Borderless / tanpa tepi" bila ada.', 'Skala "Fit to paper" atau 100% (jangan "Letter").'];
      guideList.replaceChildren(...steps.map((g) => h('li', {}, g)));
    };
    drawGuide();
    const paperSel = h('select', { class: 'input ps-paper-sel', 'aria-label': 'Ukuran kertas', onchange: (e) => { saveSettings({ printer: { paper: e.target.value } }); drawGuide(); } },
      Object.entries(PAPERS).map(([k, p]) => h('option', { value: k, selected: k === getSettings().printer.paper }, p.label)));
    const m = modal(h('div', { class: 'print-sheet' },
      h('div', { class: 'ps-preview' }, h('img', { src, alt: 'Pratinjau cetak' })),
      h('div', { class: 'ps-side' },
        h('h3', {}, 'Cetak foto'),
        h('label', { class: 'ps-paper-field' }, h('span', {}, '📄 Ukuran kertas'), paperSel),
        h('div', { class: 'ps-copies' }, h('span', {}, 'Jumlah'),
          h('div', { class: 'ps-step' },
            h('button', { type: 'button', 'aria-label': 'Kurangi', onclick: () => setN(n - 1) }, '−'), count,
            h('button', { type: 'button', 'aria-label': 'Tambah', onclick: () => setN(n + 1) }, '+'))),
        guideList,
        h('div', { class: 'ps-actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => m.close() }, 'Batal'), go))),
    { onClose: () => { if (!done) resolve(0); } });
    m.box.classList.add('print-modal');
  });
}

/** Prints one file. Devices that cannot print silently first show the Lunarbooth print page. Returns copies sent (0 = cancelled). */
export async function printFile(eventId, rel, copies = 1, sessionId, { max = 10, ask = true } = {}) {
  const p = getSettings().printer;
  const paper = { ...(PAPERS[p.paper] || { w: p.widthMm, h: p.heightMm }) };
  const direct = platform.caps.silentPrint && p.name && p.silent;
  if (!direct && ask) {
    copies = await printSheet({ src: await platform.url(`${eventId}/${rel}`), copies, max });
    if (!copies) return 0;
    Object.assign(paper, PAPERS[getSettings().printer.paper] || {}); // the sheet may have changed the paper
  }
  await platform.print(`${eventId}/${rel}`, {
    deviceName: p.name, copies, widthMm: paper.w, heightMm: paper.h, fit: p.fit, silent: p.silent, paper: getSettings().printer.paper,
  });
  if (sessionId) {
    const { listSessions } = await import('./store.js');
    const s = (await listSessions(eventId)).find((x) => x.id === sessionId);
    await patchSession(eventId, sessionId, { prints: (s?.prints || 0) + copies });
  }
  return copies;
}

export function fileInput(accept, onFile) {
  const i = h('input', { type: 'file', accept, style: { display: 'none' } });
  i.addEventListener('change', () => { if (i.files[0]) onFile(i.files[0]); i.remove(); });
  document.body.append(i);
  i.click();
}

export const fmtTime = (ts) => new Date(ts).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Text colour that stays readable on a given accent (white unless it drops below 3:1, then dark ink). */
export function readableInk(hex, dark = '#111827', light = '#ffffff') {
  const m = String(hex || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return light;
  const v = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const lum = (x) => { const [r, g, b] = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const L = lum(v);
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  // booth buttons use large bold text: white is fine from 3:1 (WCAG AA large text), otherwise dark ink
  return contrast(L, 1) >= 3 ? light : dark;
}
