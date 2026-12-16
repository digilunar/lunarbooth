// Welcome screen ("Selamat datang") model + DOM renderer, shared by the booth and the Screen Editor.
import { h } from './ui.js';

export const DEVICES = {
  ipadP: { label: 'iPad Portrait · 1620×2160', w: 1620, h: 2160 },
  ipadL: { label: 'iPad Landscape · 2160×1620', w: 2160, h: 1620 },
  fhdL: { label: 'Monitor/Laptop Landscape · 1920×1080', w: 1920, h: 1080 },
  fhdP: { label: 'Monitor Portrait / Kiosk · 1080×1920', w: 1080, h: 1920 },
  phoneP: { label: 'HP Tegak · 1080×2340', w: 1080, h: 2340 },
  phoneL: { label: 'HP Mendatar · 2340×1080', w: 2340, h: 1080 },
};

/** Preset whose shape is closest to the screen this app runs on (so a design made on a phone fits that phone). */
export function deviceForScreen() {
  const a = Math.max(1, window.screen?.width || innerWidth), b = Math.max(1, window.screen?.height || innerHeight);
  const long = Math.max(a, b), short = Math.min(a, b);
  const r = long / short;
  if (innerHeight >= innerWidth) return r > 1.9 ? 'phoneP' : r > 1.5 ? 'fhdP' : 'ipadP';
  return r > 1.9 ? 'phoneL' : r > 1.5 ? 'fhdL' : 'ipadL';
}

export const MODE_LABEL = { photo: 'Foto', gif: 'GIF', boomerang: 'Boomerang' };

export const ICONS = {
  photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.3" cy="6.7" r="0.9" fill="currentColor"/></svg>',
  gif: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="6" y="2.5" width="15.5" height="15.5" rx="2.5"/><path d="M3 6.5v12.5a2.5 2.5 0 0 0 2.5 2.5H18"/><text x="13.75" y="12.9" text-anchor="middle" font-size="5.6" font-family="Arial" font-weight="700" fill="currentColor" stroke="none">GIF</text></svg>',
  boomerang: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 12c-2-2.6-3.6-4-5.6-4a4 4 0 0 0 0 8c2 0 3.6-1.4 5.6-4s3.6-4 5.6-4a4 4 0 0 1 0 8c-2 0-3.6-1.4-5.6-4z"/></svg>',
  gallery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="6.5" y="3" width="14.5" height="14.5" rx="2" transform="rotate(6 13.75 10.25)"/><rect x="3" y="6" width="14.5" height="14.5" rx="2"/><path d="M3.5 17l4-4 3 3 2-2 4.5 4.5" stroke-linecap="round"/><circle cx="12.5" cy="10.5" r="1.3"/></svg>',
  // exit door (Lucide "log-out", ISC license); the element type stays "lock" so saved screens keep working
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>',
};

export const FONT_STACKS = {
  'Sporty (Impact)': 'Impact, "Haettenschweiler", "Arial Black", "Helvetica Neue", sans-serif',
  'Tebal (Arial Black)': '"Arial Black", "Segoe UI Black", "Helvetica Neue", sans-serif',
  'Modern (Segoe UI)': '"Segoe UI", "Helvetica Neue", Roboto, Arial, sans-serif',
  'Klasik (Georgia)': 'Georgia, "Times New Roman", serif',
  'Elegan (Palatino)': '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif',
  'Script (Segoe Script)': '"Segoe Script", "Snell Roundhand", "Brush Script MT", cursive',
  'Tulisan tangan': '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive',
  'Mono (Consolas)': 'Consolas, Menlo, "Courier New", monospace',
};
export const fontCss = (f) => (!f ? FONT_STACKS['Modern (Segoe UI)'] : f.includes(',') || f.includes('"') ? f : `"${f}", "Helvetica Neue", Arial, sans-serif`);

export const TEXT_BINDS = { '': 'Teks bebas', headline: 'Judul layar awal', welcomeSub: 'Teks kecil layar awal', title: 'Judul event', subtitle: 'Sub judul event', name: 'Nama event', date: 'Tanggal event' };

export function resolveBind(el, ev) {
  const d = ev?.design || {}, w = ev?.welcome || {};
  switch (el.bind) {
    case 'headline': return w.headline || 'Sentuh untuk mulai';
    case 'welcomeSub': return w.sub || ev?.name || '';
    case 'title': return d.title || ev?.name || 'Judul Event';
    case 'subtitle': return d.subtitle || '';
    case 'name': return ev?.name || 'Nama Event';
    case 'date': {
      if (!ev?.date) return '';
      const dt = new Date(ev.date + 'T00:00:00');
      return isNaN(dt) ? ev.date : dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    }
    default: return el.text || '';
  }
}

let idSeq = 0;
export const elId = () => 'e' + Date.now().toString(36) + (idSeq++).toString(36);

/** Default welcome screen built from the event's simple welcome settings. */
export function defaultScreen(ev, device = 'fhdL') {
  const { w, h } = DEVICES[device];
  const s = Math.min(w, h);
  const accent = ev.welcome?.accent || '#f43f5e';
  const modes = ['photo', 'gif', 'boomerang'];
  const btn = s * 0.17;
  const enabled = modes.filter((m) => m === ev.mode || ev.allowModeSelect);
  const els = [
    { id: elId(), type: 'lock', x: w - s * 0.04 - s * 0.075, y: s * 0.04, w: s * 0.075, h: s * 0.075, color: '#ffffff' },
    { id: elId(), type: 'gallery', enabled: false, x: s * 0.04, y: s * 0.04, w: s * 0.1, h: s * 0.1, bg: '#111827', color: '#ffffff' },
    { id: elId(), type: 'text', bind: 'headline', x: w * 0.08, y: h * 0.3, w: w * 0.84, h: s * 0.16, size: Math.round(s * 0.1), font: FONT_STACKS['Tebal (Arial Black)'], color: '#ffffff', bold: true, align: 'center', shadow: true },
    { id: elId(), type: 'text', bind: 'welcomeSub', x: w * 0.1, y: h * 0.3 + s * 0.17, w: w * 0.8, h: s * 0.07, size: Math.round(s * 0.042), font: FONT_STACKS['Modern (Segoe UI)'], color: '#ffffff', align: 'center', shadow: true },
  ];
  modes.forEach((m) => els.push({ id: elId(), type: 'button', mode: m, enabled: enabled.includes(m), label: MODE_LABEL[m], x: 0, y: h * 0.66, w: btn, h: btn, bg: accent, color: '#ffffff', labelColor: '#ffffff' }));
  const sc = { version: 1, device, w, h, bgColor: '#111827', bgImage: '', liveView: true, dim: 0.45, blur: 14, elements: els };
  arrangeButtons(sc);
  return sc;
}

/** Spread enabled mode buttons evenly on one row (keeps their y). */
export function arrangeButtons(sc) {
  const btns = sc.elements.filter((e) => e.type === 'button' && e.enabled !== false);
  if (!btns.length) return;
  const size = btns[0].w;
  const gap = size * 0.55;
  const total = btns.length * size + (btns.length - 1) * gap;
  btns.forEach((b, i) => { b.x = Math.round((sc.w - total) / 2 + i * (size + gap)); b.w = b.h = size; b.y = btns[0].y; });
}

/** Rescale a screen to another device size. */
export function resizeScreen(sc, device) {
  const { w, h } = DEVICES[device];
  const fx = w / sc.w, fy = h / sc.h, f = Math.min(fx, fy);
  for (const e of sc.elements) {
    const cx = (e.x + e.w / 2) * fx, cy = (e.y + e.h / 2) * fy;
    const isText = e.type === 'text';
    e.w = isText ? e.w * fx : e.w * f; e.h = e.h * f;
    e.x = cx - e.w / 2; e.y = cy - e.h / 2;
    if (e.size) e.size = Math.round(e.size * f);
  }
  Object.assign(sc, { device, w, h });
  return sc;
}

export const isActive = (e) => !e.hidden && (e.type !== 'button' && e.type !== 'gallery' ? true : e.enabled !== false);

/**
 * Render the screen into a full-size root element.
 * opts: { images: Map, editor: bool, onAction({type, mode}), liveVideo: bool, photos: [url] (gallery slideshow) }
 * Returns { root, stage, fit, els[] (DOM per element, null if not drawn) }
 */
export function renderScreen(sc, ev, opts = {}) {
  const timers = [];
  const images = opts.images || new Map();
  const bgImg = images.get(sc.bgImage);
  const root = h('div', { class: `scr-root ${sc.liveView ? 'live' : ''} ${opts.editor ? 'editor' : ''}` });
  if (!sc.liveView) {
    root.style.background = sc.bgColor || '#000';
    if (bgImg) root.append(h('div', { class: 'scr-bgfill', style: { backgroundImage: `url("${bgImg.src}")` } }));
  }
  const stage = h('div', { class: 'scr-stage', style: { width: sc.w + 'px', height: sc.h + 'px' } });
  root.append(stage);

  // background layer
  if (sc.liveView) {
    if (opts.editor) stage.append(h('div', { class: 'scr-live-ph' }, h('span', { html: ICONS.photo }), 'Live view kamera'));
    stage.append(h('div', { class: 'scr-dim', style: { background: `rgba(0,0,0,${sc.dim ?? 0.4})`, backdropFilter: sc.blur ? `blur(${sc.blur}px)` : '', webkitBackdropFilter: sc.blur ? `blur(${sc.blur}px)` : '' } }));
  } else {
    stage.style.background = sc.bgColor || '#000';
    if (bgImg) stage.append(h('img', { class: 'scr-bg', src: bgImg.src, draggable: false }));
  }

  const act = (a) => (e) => { if (opts.editor) return; e.stopPropagation(); opts.onAction?.(a); };
  const els = sc.elements.map((el) => {
    if (!opts.editor && !isActive(el)) return null;
    const box = h('div', {
      class: `scr-el s-${el.type} ${!isActive(el) ? 'inactive' : ''}`,
      style: { left: el.x + 'px', top: el.y + 'px', width: el.w + 'px', height: el.h + 'px', transform: el.rotate ? `rotate(${el.rotate}deg)` : '', opacity: el.opacity ?? 1 },
    });
    if (el.type === 'text') {
      box.append(h('div', {
        class: 'scr-text',
        style: {
          fontFamily: fontCss(el.font), fontSize: (el.size || 60) + 'px', color: el.color || '#fff',
          fontWeight: el.bold ? '800' : '400', fontStyle: el.italic ? 'italic' : 'normal',
          textAlign: el.align || 'center', justifyContent: el.align === 'left' ? 'flex-start' : el.align === 'right' ? 'flex-end' : 'center',
          textShadow: el.shadow ? `0 ${(el.size || 60) * 0.06}px ${(el.size || 60) * 0.25}px rgba(0,0,0,.55)` : '',
          textTransform: el.upper ? 'uppercase' : 'none', letterSpacing: el.spacing ? el.spacing + 'px' : '',
          WebkitTextStroke: el.stroke ? `${el.stroke}px ${el.strokeColor || '#000'}` : '',
        },
      }, resolveBind(el, ev)));
    } else if (el.type === 'image') {
      const img = images.get(el.src);
      if (img) box.append(h('img', { src: img.src, draggable: false, style: { objectFit: el.fit || 'contain' } }));
      else box.classList.add('missing');
    } else if (el.type === 'shape') {
      box.style.background = el.fill || '#000';
      box.style.borderRadius = (el.radius || 0) + 'px';
    } else if (el.type === 'button' || el.type === 'gallery') {
      const icon = el.type === 'gallery' ? ICONS.gallery : ICONS[el.mode];
      const circle = h('div', { class: `scr-btn ${el.shape === 'square' ? 'sq' : ''}`, style: { background: el.bg || '#fff', color: el.color || '#111', borderColor: el.ring || 'transparent', borderRadius: el.shape === 'square' ? Math.round(el.w * 0.22) + 'px' : '50%', borderWidth: Math.max(3, Math.round(el.w * 0.03)) + 'px', boxShadow: `0 ${Math.round(el.w * 0.08)}px ${Math.round(el.w * 0.22)}px rgba(0,0,0,.3)` }, html: icon });
      // gallery button: optionally a slow crossfade of the latest photos (opts.photos) instead of the icon
      if (el.type === 'gallery' && el.look === 'photos' && opts.photos?.length) {
        circle.innerHTML = '';
        circle.classList.add('photos');
        const imgs = [0, 1].map(() => h('img', { alt: '', draggable: false }));
        circle.append(...imgs);
        let i = 0, front = 0;
        imgs[0].src = opts.photos[0]; imgs[0].classList.add('on');
        if (opts.photos.length > 1) timers.push(setInterval(() => {
          i = (i + 1) % opts.photos.length;
          const next = imgs[1 - front];
          next.src = opts.photos[i];
          next.classList.add('on'); imgs[front].classList.remove('on');
          front = 1 - front;
        }, 2600));
      }
      box.append(circle);
      if (el.type === 'button' && el.label !== '') box.append(h('div', { class: 'scr-btn-label', style: { color: el.labelColor || '#fff', fontSize: Math.round(el.h * 0.2) + 'px', fontFamily: fontCss(el.font) } }, el.label ?? MODE_LABEL[el.mode]));
      circle.addEventListener('click', act(el.type === 'gallery' ? { type: 'gallery' } : { type: 'mode', mode: el.mode }));
    } else if (el.type === 'lock') {
      box.append(h('div', { class: 'scr-lock', style: { color: el.color || '#fff', borderColor: el.color || '#fff' }, html: ICONS.lock }));
      box.addEventListener('click', act({ type: 'lock' }));
    }
    stage.append(box);
    return box;
  });

  const fit = () => {
    const r = root.getBoundingClientRect();
    if (!r.width) return;
    const s = Math.min(r.width / sc.w, r.height / sc.h);
    stage.style.transform = `translate(-50%, -50%) scale(${s})`;
    return s;
  };
  const ro = new ResizeObserver(fit);
  ro.observe(root);
  return { root, stage, fit, els, dispose: () => { ro.disconnect(); timers.forEach(clearInterval); } };
}
