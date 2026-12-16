// Screen Editor ("Editor layar"): design the booth welcome screen with layers, like a mini Canva.
import { h, toast, fileInput, confirmBox } from '../ui.js';
import { fontPicker } from '../fonts.js';
import { platform } from '../platform/index.js';
import { getEvent, saveEvent } from '../store.js';
import { loadImage } from '../imaging.js';
import { eventBase, uploadAsset } from '../templates.js';
import { DEVICES, FONT_STACKS, TEXT_BINDS, MODE_LABEL, ICONS, defaultScreen, renderScreen, resizeScreen, arrangeButtons, elId, isActive, resolveBind } from '../welcomeScreen.js';
import { openThemePicker, defaultDevice } from './themePicker.js';

const TYPE_LABEL = { text: 'Teks', image: 'Gambar', shape: 'Bentuk', button: 'Tombol', gallery: 'Tombol galeri', lock: 'Tombol keluar admin' };
const TYPE_ICON = { text: 'A', image: '🖼', shape: '◆', gallery: ICONS.gallery, lock: ICONS.lock };
const SNAP = 10;

export async function renderScreenEditor(main, eventId) {
  let ev = await getEvent(eventId);
  if (!ev.screen) { ev.screen = defaultScreen(ev, defaultDevice()); await saveEvent(ev); }
  let sc = ev.screen;
  const base = eventBase(ev.id);
  let images = new Map();
  async function loadImages() {
    images = new Map();
    const names = [sc.bgImage, ...sc.elements.filter((e) => e.type === 'image').map((e) => e.src)].filter(Boolean);
    await Promise.all(names.map(async (n) => { try { images.set(n, await loadImage(await platform.url(`${base}/${n}`))); } catch { /* missing */ } }));
  }
  await loadImages();
  let sel = -1; // -1 = background/screen

  // ---------- save + undo ----------
  const status = h('span', { class: 'muted small' }, 'Tersimpan');
  let saveTimer;
  const persistNow = async () => { clearTimeout(saveTimer); ev.screen = sc; await saveEvent(ev); status.textContent = 'Tersimpan ✓'; };
  const persist = () => { status.textContent = 'Menyimpan…'; clearTimeout(saveTimer); saveTimer = setTimeout(persistNow, 450); };
  const undoS = [], redoS = [];
  let last = JSON.stringify(sc);
  function commit() { const s = JSON.stringify(sc); if (s === last) return; undoS.push(last); if (undoS.length > 80) undoS.shift(); redoS.length = 0; last = s; persist(); }
  function restore(s) { sc = JSON.parse(s); last = s; if (sel >= sc.elements.length) sel = -1; persist(); refresh(); }
  const undo = () => { if (undoS.length) { redoS.push(last); restore(undoS.pop()); } };
  const redo = () => { if (redoS.length) { undoS.push(last); restore(redoS.pop()); } };

  // ---------- canvas ----------
  const wrap = h('div', { class: 'se-wrap' });
  let cur = null, scale = 1, curBoxes = null;
  const wrapRO = new ResizeObserver(() => { const s = cur?.fit(); if (s) { scale = s; curBoxes?.style.setProperty('--inv', String(1 / s)); } });
  wrapRO.observe(wrap);
  let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderStage(); }); };
  function renderStage() {
    cur?.dispose();
    wrap.innerHTML = '';
    cur = renderScreen(sc, ev, { images, editor: true });
    wrap.append(cur.root);
    scale = cur.fit() || scale;
    const boxes = h('div', { class: 'se-boxes', style: { '--inv': String(1 / scale) } });
    sc.elements.forEach((el, i) => {
      if (el.hidden) return;
      const b = h('div', {
        class: `se-box ${i === sel ? 'sel' : ''} ${el.locked ? 'locked' : ''} ${!isActive(el) ? 'off' : ''}`, 'data-i': i,
        style: { left: el.x + 'px', top: el.y + 'px', width: el.w + 'px', height: el.h + 'px', transform: el.rotate ? `rotate(${el.rotate}deg)` : '' },
      });
      if (i === sel && !el.locked) ['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w'].forEach((k) => b.append(h('i', { class: `hd hd-${k}`, 'data-h': k })));
      boxes.append(b);
    });
    cur.stage.append(boxes);
    curBoxes = boxes;
    renderLayers();
  }

  const snapV = (v, s) => Math.round(v / s) * s;
  wrap.addEventListener('pointerdown', (e) => {
    const box = e.target.closest('.se-box');
    if (!box) { if (e.target.closest('.scr-root')) select(-1); return; }
    const i = Number(box.dataset.i);
    if (i !== sel) select(i);
    const el = sc.elements[i];
    if (el.locked) return;
    e.preventDefault();
    const handle = e.target.dataset.h || '';
    const start = { x: el.x, y: el.y, w: el.w, h: el.h };
    const sx = e.clientX, sy = e.clientY;
    const square = el.type === 'button' || el.type === 'gallery' || el.type === 'lock';
    wrap.setPointerCapture(e.pointerId);
    const move = (m) => {
      const dx = (m.clientX - sx) / scale, dy = (m.clientY - sy) / scale;
      const s = m.altKey ? 1 : SNAP;
      if (!handle) { el.x = snapV(start.x + dx, s); el.y = snapV(start.y + dy, s); }
      else {
        let { x, y, w, h: hh } = start;
        if (handle.includes('e')) w = start.w + dx;
        if (handle.includes('s')) hh = start.h + dy;
        if (handle.includes('w')) { w = start.w - dx; x = start.x + dx; }
        if (handle.includes('n')) { hh = start.h - dy; y = start.y + dy; }
        if (square || (m.shiftKey && handle.length === 2)) {
          const r = start.w / start.h;
          if (square) { const d = Math.max(w, hh); w = hh = d; } else if (Math.abs(w / start.w) > Math.abs(hh / start.h)) hh = w / r; else w = hh * r;
          if (handle.includes('n')) y = start.y + start.h - hh;
          if (handle.includes('w')) x = start.x + start.w - w;
        }
        el.w = Math.max(30, snapV(w, s)); el.h = Math.max(30, snapV(hh, s)); el.x = snapV(x, s); el.y = snapV(y, s);
      }
      syncGeom(); schedule();
    };
    const up = () => { wrap.removeEventListener('pointermove', move); wrap.removeEventListener('pointerup', up); wrap.removeEventListener('pointercancel', up); commit(); };
    wrap.addEventListener('pointermove', move);
    wrap.addEventListener('pointerup', up);
    wrap.addEventListener('pointercancel', up);
  });
  wrap.addEventListener('dblclick', (e) => {
    const box = e.target.closest('.se-box');
    if (box && sc.elements[box.dataset.i]?.type === 'text') setTimeout(() => props.querySelector('textarea, select')?.focus(), 50);
  });

  function select(i) { sel = i; renderStage(); renderProps(); }

  // ---------- add elements ----------
  const s0 = () => Math.min(sc.w, sc.h);
  const centered = (w, hh) => ({ x: Math.round((sc.w - w) / 2), y: Math.round((sc.h - hh) / 2), w: Math.round(w), h: Math.round(hh) });
  function add(el) { sc.elements.push({ id: elId(), ...el }); commit(); select(sc.elements.length - 1); }
  const addText = () => add({ type: 'text', bind: '', text: 'Teks baru', ...centered(sc.w * 0.6, s0() * 0.1), size: Math.round(s0() * 0.06), font: FONT_STACKS['Modern (Segoe UI)'], color: '#ffffff', bold: true, align: 'center', shadow: true });
  const addShape = () => add({ type: 'shape', ...centered(sc.w * 0.5, s0() * 0.12), fill: '#f43f5e', radius: 24, opacity: 1 });
  const addImage = () => fileInput('image/png,image/jpeg,image/webp,image/svg+xml', async (f) => {
    const n = await uploadAsset(base, f, 'scr');
    const img = await loadImage(await platform.url(`${base}/${n}`));
    images.set(n, img);
    const w = s0() * 0.35, r = img.naturalHeight / img.naturalWidth || 1;
    add({ type: 'image', src: n, ...centered(w, w * r), fit: 'contain', opacity: 1 });
  });
  function removeSel() {
    const el = sc.elements[sel];
    if (!el) return;
    if (el.type === 'button' || el.type === 'gallery') { el.enabled = false; commit(); refresh(); return; }
    sc.elements.splice(sel, 1); sel = -1; commit(); refresh();
  }
  function duplicateSel() {
    const el = sc.elements[sel];
    if (!el || ['button', 'gallery', 'lock'].includes(el.type)) return;
    const c = { ...structuredClone(el), id: elId(), x: el.x + 30, y: el.y + 30 };
    delete c.locked;
    sc.elements.splice(sel + 1, 0, c); commit(); select(sel + 1);
  }
  function reorder(dir) {
    if (sel < 0) return;
    const j = dir === 'top' ? sc.elements.length - 1 : dir === 'bottom' ? 0 : sel + dir;
    if (j < 0 || j >= sc.elements.length || j === sel) return;
    const [el] = sc.elements.splice(sel, 1); sc.elements.splice(j, 0, el); sel = j; commit(); refresh();
  }
  function align(where) {
    const el = sc.elements[sel]; if (!el) return;
    if (where === 'cx') el.x = Math.round((sc.w - el.w) / 2);
    if (where === 'cy') el.y = Math.round((sc.h - el.h) / 2);
    if (where === 'full') Object.assign(el, { x: 0, y: 0, w: sc.w, h: sc.h });
    commit(); refresh();
  }

  // ---------- layers (LumaBooth-style, with AKTIF/MATI toggles) ----------
  const layers = h('div', { class: 'se-layers' });
  const toggle = (on, fn) => h('label', { class: 'switch mini', onclick: (e) => e.stopPropagation() }, h('input', { type: 'checkbox', checked: on, onchange: (e) => fn(e.target.checked) }), h('i'), h('span', {}, on ? 'AKTIF' : 'MATI'));
  function layerName(el) {
    if (el.type === 'button') return `Tombol ${MODE_LABEL[el.mode]}`;
    if (el.type === 'text') return `Teks: ${(resolveBind(el, ev) || '').slice(0, 22) || TEXT_BINDS[el.bind]}`;
    return TYPE_LABEL[el.type];
  }
  function renderLayers() {
    layers.innerHTML = '';
    [...sc.elements.keys()].reverse().forEach((i) => {
      const el = sc.elements[i];
      const ico = el.type === 'button' ? ICONS[el.mode] : TYPE_ICON[el.type];
      const togg = el.type === 'button' || el.type === 'gallery';
      layers.append(h('div', { class: `se-layer ${i === sel ? 'on' : ''}`, onclick: () => select(i) },
        h('span', { class: 'se-ico', html: ico.startsWith('<') ? ico : '' }, ico.startsWith('<') ? '' : ico),
        h('span', { class: 'layer-name' }, layerName(el)),
        togg
          ? toggle(el.enabled !== false, (v) => { el.enabled = v; if (el.type === 'button') arrangeButtonsKeepRow(); commit(); refresh(); })
          : h('span', { class: 'row' },
            h('button', { class: 'icon-mini', title: el.locked ? 'Buka kunci' : 'Kunci posisi', onclick: (e) => { e.stopPropagation(); el.locked = !el.locked; commit(); renderStage(); } }, el.locked ? '🔒' : '🔓'),
            h('button', { class: 'icon-mini', title: el.hidden ? 'Tampilkan' : 'Sembunyikan', onclick: (e) => { e.stopPropagation(); el.hidden = !el.hidden; commit(); renderStage(); } }, el.hidden ? '🚫' : '👁'))));
    });
    layers.append(
      h('div', { class: 'se-layer' }, h('span', { class: 'se-ico', html: ICONS.photo }), h('span', { class: 'layer-name' }, 'Live view kamera'),
        toggle(!!sc.liveView, (v) => { sc.liveView = v; commit(); refresh(); })),
      h('div', { class: `se-layer ${sel === -1 ? 'on' : ''}`, onclick: () => select(-1) }, h('span', { class: 'se-ico' }, '▨'), h('span', { class: 'layer-name' }, 'Latar belakang')));
  }
  function arrangeButtonsKeepRow() {
    const active = sc.elements.filter((e) => e.type === 'button' && e.enabled !== false);
    if (active.length) { const ref = active[0]; active.forEach((b) => { b.y = ref.y; b.w = b.h = ref.w; }); arrangeButtons(sc); }
  }

  // ---------- properties ----------
  const props = h('div', { class: 'se-props card' });
  const geom = {};
  function syncGeom() { const el = sc.elements[sel]; if (!el) return; for (const k of ['x', 'y', 'w', 'h']) if (geom[k] && document.activeElement !== geom[k]) geom[k].value = Math.round(el[k]); }
  const fld = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
  const num = (o, k, opt = {}) => h('input', { class: 'input', type: 'number', min: opt.min, max: opt.max, step: opt.step || 1, value: Math.round((o[k] ?? opt.def ?? 0) * 100) / 100, oninput: (e) => { o[k] = Number(e.target.value); schedule(); }, onchange: commit });
  const rng = (o, k, min, max, step = 1, def = 0) => { const out = h('b', {}, o[k] ?? def); return h('div', { class: 'range' }, h('input', { type: 'range', min, max, step, value: o[k] ?? def, oninput: (e) => { o[k] = Number(e.target.value); out.textContent = e.target.value; schedule(); }, onchange: commit }), out); };
  const chk = (o, k, label) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: !!o[k], onchange: (e) => { o[k] = e.target.checked; commit(); schedule(); } }), h('i'), h('span', {}, label));
  const sel_ = (o, k, opts, after) => h('select', { class: 'input', onchange: (e) => { o[k] = e.target.value; commit(); schedule(); after?.(); } }, Object.entries(opts).map(([v, l]) => h('option', { value: v, selected: String(o[k] ?? '') === v }, l)));
  function color(o, k, def = '#ffffff') {
    const isHex = /^#[0-9a-f]{6}$/i.test(o[k] || '');
    const txt = h('input', { class: 'input', value: o[k] || def, oninput: (e) => { o[k] = e.target.value; pick.value = /^#[0-9a-f]{6}$/i.test(e.target.value) ? e.target.value : pick.value; schedule(); }, onchange: commit });
    const pick = h('input', { class: 'color sm', type: 'color', value: isHex ? o[k] : '#000000', oninput: (e) => { o[k] = e.target.value; txt.value = e.target.value; schedule(); }, onchange: commit });
    return h('div', { class: 'color-row' }, pick, txt);
  }

  function renderProps() {
    props.innerHTML = '';
    const el = sc.elements[sel];
    if (!el) {
      props.append(...[
        h('div', { class: 'panel-title' }, 'Layar & latar belakang'),
        fld('Ukuran layar', sel_(sc, 'device', Object.fromEntries(Object.entries(DEVICES).map(([k, d]) => [k, d.label])), () => { resizeScreen(sc, sc.device); commit(); refresh(); })),
        chk(sc, 'liveView', 'Tampilkan live view kamera sebagai latar'),
        sc.liveView ? [
          fld('Gelapkan kamera', rng(sc, 'dim', 0, 0.9, 0.05, 0.4)),
          fld('Blur kamera (px)', rng(sc, 'blur', 0, 40, 1, 0)),
        ] : [
          fld('Warna latar', color(sc, 'bgColor', '#111827')),
          h('div', { class: 'field' }, h('span', {}, 'Gambar latar'),
            h('div', { class: 'row gap-s' },
              h('button', { class: 'btn sm', onclick: () => fileInput('image/png,image/jpeg,image/webp', async (f) => { const n = await uploadAsset(base, f, 'scrbg'); images.set(n, await loadImage(await platform.url(`${base}/${n}`))); sc.bgImage = n; commit(); refresh(); }) }, sc.bgImage ? 'Ganti…' : 'Pilih…'),
              sc.bgImage && h('button', { class: 'btn sm ghost', onclick: () => { sc.bgImage = ''; commit(); refresh(); } }, 'Hapus'))),
          h('small', { class: 'muted' }, `Ukuran ideal ${sc.w}×${sc.h} px.`),
        ],
        h('div', { class: 'panel-title', style: { marginTop: '16px' } }, 'Teks layar awal'),
        fld('Judul layar awal', h('input', { class: 'input', value: ev.welcome.headline, oninput: (e) => { ev.welcome.headline = e.target.value; schedule(); }, onchange: () => { persist(); } })),
        fld('Teks kecil', h('input', { class: 'input', value: ev.welcome.sub, oninput: (e) => { ev.welcome.sub = e.target.value; schedule(); }, onchange: () => { persist(); } })),
        h('p', { class: 'muted small' }, 'Klik elemen di layar untuk mengedit. Tombol mode diaktifkan/dimatikan dari panel Layer.'),
      ].flat().filter(Boolean));
      return;
    }
    geom.x = num(el, 'x'); geom.y = num(el, 'y'); geom.w = num(el, 'w', { min: 20 }); geom.h = num(el, 'h', { min: 20 });
    const t = el.type;
    props.append(...[
      h('div', { class: 'panel-title' }, layerName(el)),
      h('div', { class: 'grid2' }, fld('X', geom.x), fld('Y', geom.y), fld('Lebar', geom.w), fld('Tinggi', geom.h)),
      h('div', { class: 'row gap-s wrap', style: { marginBottom: '12px' } },
        h('button', { class: 'btn sm', onclick: () => align('cx') }, '↔ Tengah'),
        h('button', { class: 'btn sm', onclick: () => align('cy') }, '↕ Tengah'),
        (t === 'shape' || t === 'image') && h('button', { class: 'btn sm', onclick: () => align('full') }, '⛶ Penuh'),
        t === 'button' && h('button', { class: 'btn sm', onclick: () => { arrangeButtonsKeepRow(); commit(); refresh(); } }, '⇔ Rapikan tombol')),
      t === 'text' && [
        fld('Isi', sel_(el, 'bind', TEXT_BINDS, renderProps)),
        !el.bind && fld('Teks', h('textarea', { class: 'input', rows: 3, oninput: (e) => { el.text = e.target.value; schedule(); }, onchange: commit }, el.text || '')),
        el.bind && h('p', { class: 'muted small' }, `Saat ini: "${resolveBind(el, ev)}" — diubah dari pengaturan event.`),
        fld('Font', fontPicker(el.font, (f) => { el.font = f; schedule(); }, { onCommit: () => commit() })),
        h('div', { class: 'grid2' }, fld('Ukuran', num(el, 'size', { min: 8, max: 600 })), fld('Jarak huruf', num(el, 'spacing', { min: -10, max: 60 }))),
        fld('Warna', color(el, 'color', '#ffffff')),
        fld('Perataan', sel_(el, 'align', { left: 'Kiri', center: 'Tengah', right: 'Kanan' })),
        h('div', { class: 'row gap wrap' }, chk(el, 'bold', 'Tebal'), chk(el, 'italic', 'Miring'), chk(el, 'upper', 'KAPITAL'), chk(el, 'shadow', 'Bayangan')),
        h('div', { class: 'grid2' }, fld('Garis tepi (px)', num(el, 'stroke', { min: 0, max: 40 })), (el.stroke || 0) > 0 && fld('Warna garis', color(el, 'strokeColor', '#000000'))),
      ],
      (t === 'button' || t === 'gallery') && [
        chk(el, 'enabled', t === 'button' ? `Tombol ${MODE_LABEL[el.mode]} aktif` : 'Tombol galeri aktif'),
        t === 'button' && fld('Label', h('input', { class: 'input', value: el.label ?? '', oninput: (e) => { el.label = e.target.value; schedule(); }, onchange: commit })),
        fld('Warna tombol', color(el, 'bg', '#ffffff')),
        fld('Warna ikon', color(el, 'color', '#111111')),
        t === 'button' && fld('Warna label', color(el, 'labelColor', '#ffffff')),
        fld('Warna cincin', color(el, 'ring', 'transparent')),
        fld('Bentuk', sel_(el, 'shape', { circle: 'Bulat', square: 'Kotak membulat' })),
        t === 'gallery' && fld('Tampilan', sel_(el, 'look', { icon: 'Ikon galeri', photos: 'Animasi foto hasil' }, () => refresh())),
        t === 'gallery' && el.look === 'photos' && h('p', { class: 'muted small' }, 'Tampil di booth setelah ada foto. Di editor tetap ikon.'),
      ],
      t === 'lock' && [fld('Warna', color(el, 'color', '#ffffff')), h('p', { class: 'muted small' }, 'Keluar dari booth. Minta PIN jika diatur.')],
      t === 'image' && [
        fld('Mode', sel_(el, 'fit', { contain: 'Utuh', cover: 'Penuhi kotak' })),
        h('button', { class: 'btn sm', style: { marginBottom: '12px' }, onclick: () => fileInput('image/png,image/jpeg,image/webp,image/svg+xml', async (f) => { const n = await uploadAsset(base, f, 'scr'); images.set(n, await loadImage(await platform.url(`${base}/${n}`))); el.src = n; commit(); refresh(); }) }, 'Ganti gambar…'),
      ],
      t === 'shape' && [fld('Warna isi', color(el, 'fill', '#f43f5e')), fld('Sudut membulat', rng(el, 'radius', 0, Math.round(Math.min(el.w, el.h) / 2)))],
      !['button', 'gallery', 'lock'].includes(t) && fld('Transparansi', rng(el, 'opacity', 0.05, 1, 0.05, 1)),
      !['button', 'gallery', 'lock'].includes(t) && fld('Rotasi (°)', rng(el, 'rotate', -180, 180, 1, 0)),
      h('div', { class: 'panel-title' }, 'Urutan & aksi'),
      h('div', { class: 'row gap-s wrap' },
        h('button', { class: 'btn sm', onclick: () => reorder('top') }, '⤒ Paling atas'),
        h('button', { class: 'btn sm', onclick: () => reorder(1) }, '↑ Naik'),
        h('button', { class: 'btn sm', onclick: () => reorder(-1) }, '↓ Turun'),
        h('button', { class: 'btn sm', onclick: () => reorder('bottom') }, '⤓ Paling bawah')),
      h('div', { class: 'row gap-s', style: { marginTop: '10px' } },
        !['button', 'gallery', 'lock'].includes(t) && h('button', { class: 'btn sm', onclick: duplicateSel }, '⧉ Duplikat'),
        t !== 'lock' && h('button', { class: 'btn sm danger', onclick: removeSel }, t === 'button' || t === 'gallery' ? '⏻ Matikan' : '🗑 Hapus')),
    ].flat(Infinity).filter(Boolean));
  }

  function refresh() { renderStage(); renderProps(); }

  // ---------- keyboard ----------
  const onKey = (e) => {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.querySelector('.modal-back')) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod && k === 'd') { e.preventDefault(); duplicateSel(); return; }
    const el = sc.elements[sel]; if (!el) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); return; }
    if (e.key === 'Escape') { select(-1); return; }
    const st = e.shiftKey ? 10 : 1;
    const mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
    if (mv && !el.locked) { e.preventDefault(); el.x += mv[0]; el.y += mv[1]; syncGeom(); schedule(); clearTimeout(onKey.t); onKey.t = setTimeout(commit, 400); }
  };
  document.addEventListener('keydown', onKey);

  // ---------- layout ----------
  const tool = (ico, label, fn) => h('button', { class: 'tool round', onclick: fn }, h('span', {}, ico), label);
  const left = h('div', { class: 'se-left card' },
    h('div', { class: 'tools' },
      tool('A', 'Teks', addText),
      tool('🖼', 'Gambar', addImage),
      tool('◆', 'Bentuk', addShape),
      tool('🎨', 'Tema', () => openThemePicker(ev.id, async () => { await reload(); })),
      tool('▨', 'Latar', () => select(-1)),
      tool('↺', 'Reset', async () => {
        if (!(await confirmBox('Reset layar?', 'Layar awal kembali ke desain standar sederhana.', 'Reset', true))) return;
        sc = defaultScreen(ev, sc.device); commit(); refresh();
      })),
    h('div', { class: 'panel-title' }, 'Layer'),
    layers,
    h('div', { class: 'row gap-s', style: { marginTop: '10px' } }, h('button', { class: 'btn sm', onclick: undo }, '↶ Undo'), h('button', { class: 'btn sm', onclick: redo }, '↷ Redo')));

  async function reload() {
    ev = await getEvent(ev.id);
    sc = ev.screen || defaultScreen(ev, defaultDevice());
    last = JSON.stringify(sc); undoS.length = redoS.length = 0; sel = -1;
    await loadImages();
    refresh();
  }

  main.classList.add('main-wide');
  main.append(
    h('div', { class: 'page-head' },
      h('div', {}, h('a', { href: `#/event/${encodeURIComponent(ev.id)}/layar`, class: 'muted small' }, '← Editor layar'), h('h1', {}, 'Editor Layar · Selamat datang'), status),
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn', onclick: () => openThemePicker(ev.id, reload) }, '🎨 Tema'),
        h('a', { class: 'btn ghost', href: `#/template/event/${encodeURIComponent(ev.id)}`, onclick: persistNow }, '🖨 Edit template cetak'),
        h('a', { class: 'btn primary', href: `#/booth/${encodeURIComponent(ev.id)}`, onclick: persistNow }, '▶ Uji di Booth'))),
    h('div', { class: 'se-editor' }, left, h('div', { class: 'se-center' }, wrap), props));
  requestAnimationFrame(refresh);

  return async () => { document.removeEventListener('keydown', onKey); cur?.dispose(); wrapRO.disconnect(); main.classList.remove('main-wide'); await persistNow(); };
}
