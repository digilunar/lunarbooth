// Font catalogue + a scrollable font picker with live previews (replaces <datalist>, which Electron often hides).
// Only fonts actually installed on this device are listed (detected by measuring text with a canvas).
import { h } from './ui.js';

export const FONT_GROUPS = {
  Sans: ['Segoe UI', 'Segoe UI Semibold', 'Segoe UI Light', 'Segoe UI Black', 'Bahnschrift', 'Bahnschrift SemiCondensed', 'Bahnschrift Condensed',
    'Arial', 'Arial Narrow', 'Calibri', 'Calibri Light', 'Candara', 'Corbel', 'Century Gothic', 'Franklin Gothic Medium', 'Gill Sans MT',
    'Tahoma', 'Trebuchet MS', 'Verdana', 'Lucida Sans Unicode', 'Microsoft Sans Serif', 'Aptos', 'Selawik',
    'Helvetica Neue', 'Helvetica', 'Avenir Next', 'Avenir', 'Futura', 'Gill Sans', 'Optima', 'Roboto', 'Noto Sans', 'Open Sans'],
  Serif: ['Georgia', 'Times New Roman', 'Cambria', 'Constantia', 'Palatino Linotype', 'Book Antiqua', 'Garamond', 'Sitka Text', 'Sitka Banner',
    'Sitka Heading', 'Bookman Old Style', 'Century Schoolbook', 'Baskerville Old Face', 'Bodoni MT', 'Californian FB', 'Perpetua', 'Rockwell',
    'Didot', 'Baskerville', 'Hoefler Text', 'Iowan Old Style', 'Palatino', 'Noto Serif'],
  Display: ['Impact', 'Arial Black', 'Haettenschweiler', 'Cooper Black', 'Showcard Gothic', 'Stencil', 'Algerian', 'Broadway', 'Bauhaus 93',
    'Britannic Bold', 'Berlin Sans FB', 'Berlin Sans FB Demi', 'Elephant', 'Ravie', 'Jokerman', 'Chiller', 'Snap ITC', 'Playbill',
    'Castellar', 'Engravers MT', 'Copperplate Gothic Bold', 'Goudy Stout', 'Magneto', 'Matura MT Script Capitals', 'Wide Latin',
    'Rockwell Extra Bold', 'Tw Cen MT Condensed Extra Bold', 'Copperplate', 'Chalkduster', 'Marker Felt'],
  Script: ['Segoe Script', 'Segoe Print', 'Ink Free', 'Gabriola', 'Brush Script MT', 'Lucida Handwriting', 'Lucida Calligraphy',
    'Edwardian Script ITC', 'Vivaldi', 'Kunstler Script', 'French Script MT', 'Monotype Corsiva', 'Freestyle Script', 'Bradley Hand ITC',
    'Mistral', 'Script MT Bold', 'Palace Script MT', 'Rage Italic', 'Harlow Solid Italic', 'Pristina', 'Kristen ITC', 'Tempus Sans ITC',
    'Viner Hand ITC', 'Papyrus', 'Juice ITC', 'Curlz MT', 'Blackadder ITC', 'Old English Text MT', 'Gigi', 'Comic Sans MS',
    'Snell Roundhand', 'Savoye LET', 'Zapfino', 'Bradley Hand', 'Noteworthy', 'Party LET'],
  Mono: ['Consolas', 'Cascadia Code', 'Cascadia Mono', 'Courier New', 'Lucida Console', 'Menlo', 'Monaco', 'Courier'],
};

let installed = null;
/** Fonts from FONT_GROUPS that this device can actually render (cached). */
export function installedFonts() {
  if (installed) return installed;
  const ctx = document.createElement('canvas').getContext('2d');
  const sample = 'mmmmmmmmmmlli WQ@#123 Aa';
  const base = {};
  for (const g of ['monospace', 'serif', 'sans-serif']) { ctx.font = `72px ${g}`; base[g] = ctx.measureText(sample).width; }
  const has = (f) => ['monospace', 'serif', 'sans-serif'].some((g) => { ctx.font = `72px "${f}", ${g}`; return ctx.measureText(sample).width !== base[g]; });
  installed = {};
  for (const [g, list] of Object.entries(FONT_GROUPS)) installed[g] = list.filter(has);
  return installed;
}

/** First family of a CSS font stack ("Arial Black", sans-serif → Arial Black). */
export const familyOf = (f) => String(f || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
const css = (f) => `"${familyOf(f)}", system-ui, sans-serif`;

/**
 * Font picker. onChange(family) fires on pick (and while typing a custom name); onCommit() after a pick.
 * Returns an element; the dropdown is attached to <body> so it is never clipped by scrolling panels.
 */
export function fontPicker(value, onChange, { onCommit, sample = 'Lunarbooth Aa 123' } = {}) {
  let current = familyOf(value) || 'Georgia';
  const label = h('span', { class: 'fp-label' });
  const btn = h('button', { type: 'button', class: 'input fp-btn', onclick: () => (pop.isConnected ? close() : open()) }, label, h('span', { class: 'fp-caret' }, '▾'));
  const setLabel = () => { label.textContent = current; label.style.fontFamily = css(current); };
  setLabel();

  const search = h('input', { class: 'input fp-search', type: 'search', placeholder: 'Cari font…', oninput: () => fill() });
  const list = h('div', { class: 'fp-list', role: 'listbox' });
  const pop = h('div', { class: 'fp-pop' }, search, list);

  function pick(f) {
    current = f; setLabel(); onChange?.(f); onCommit?.(); close();
  }
  function fill() {
    const q = search.value.trim().toLowerCase();
    const groups = installedFonts();
    list.innerHTML = '';
    let count = 0;
    for (const [g, fonts] of Object.entries(groups)) {
      const shown = fonts.filter((f) => !q || f.toLowerCase().includes(q));
      if (!shown.length) continue;
      list.append(h('div', { class: 'fp-group' }, g));
      for (const f of shown) {
        count++;
        list.append(h('button', {
          type: 'button', class: `fp-item ${f === current ? 'on' : ''}`, role: 'option', title: f, onclick: () => pick(f),
        }, h('span', { class: 'fp-sample', style: { fontFamily: css(f) } }, sample), h('small', {}, f)));
      }
    }
    // custom name (font installed but not in the catalogue)
    if (q && !Object.values(groups).flat().some((f) => f.toLowerCase() === q)) {
      const name = search.value.trim();
      list.append(h('div', { class: 'fp-group' }, 'Font lain'),
        h('button', { type: 'button', class: 'fp-item', onclick: () => pick(name) },
          h('span', { class: 'fp-sample', style: { fontFamily: css(name) } }, sample), h('small', {}, `Pakai "${name}"`)));
    }
    if (!count && !q) list.append(h('p', { class: 'muted small', style: { padding: '10px' } }, 'Tidak ada font terdeteksi.'));
  }
  function place() {
    const r = btn.getBoundingClientRect();
    const width = Math.max(r.width, 280);
    const below = window.innerHeight - r.bottom;
    const height = Math.min(380, Math.max(below, r.top) - 16);
    Object.assign(pop.style, { width: `${width}px`, left: `${Math.min(r.left, window.innerWidth - width - 8)}px`, maxHeight: `${height}px` });
    if (below >= 240 || below >= r.top) { pop.style.top = `${r.bottom + 4}px`; pop.style.bottom = ''; }
    else { pop.style.bottom = `${window.innerHeight - r.top + 4}px`; pop.style.top = ''; }
  }
  const onDoc = (e) => { if (!pop.contains(e.target) && !btn.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function open() {
    search.value = ''; fill();
    document.body.append(pop); place();
    list.querySelector('.fp-item.on')?.scrollIntoView({ block: 'center' });
    setTimeout(() => { document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey); window.addEventListener('resize', close); search.focus(); });
  }
  function close() {
    pop.remove();
    document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', close);
  }
  // close if the picker leaves the DOM (panel re-render)
  const mo = new MutationObserver(() => { if (!btn.isConnected) { close(); mo.disconnect(); } });
  requestAnimationFrame(() => mo.observe(document.body, { childList: true, subtree: true }));
  return btn;
}
