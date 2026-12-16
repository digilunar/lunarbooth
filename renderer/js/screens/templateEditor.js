// Visual template editor: drag / resize photo slots, text, images (logo/sticker), colour blocks.
// Works with a library template (#/template/lib/<id>) or an event's own copy (#/template/event/<eventId>).
import { h, toast, modal, fileInput } from '../ui.js';
import { fontPicker } from '../fonts.js';
import { platform } from '../platform/index.js';
import { getEvent, saveEvent, listEvents } from '../store.js';
import { composeCustom, samplePhoto, templateFromLayout, customShots, frameTemplate, layoutGeometry, canvasToBlob, loadImage, TEMPLATE_SIZES } from '../imaging.js';
import { getTemplate, saveTemplate, libBase, eventBase, LIB, uploadAsset, loadTemplateImages, applyTemplateToEvent, saveEventTemplateToLibrary } from '../templates.js';

export const FONTS = ['Georgia', 'Times New Roman', 'Palatino Linotype', 'Book Antiqua', 'Segoe UI', 'Segoe UI Black', 'Arial', 'Arial Black', 'Calibri', 'Cambria', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Impact', 'Courier New', 'Consolas', 'Brush Script MT', 'Segoe Script', 'Segoe Print', 'Lucida Handwriting', 'Comic Sans MS', 'Gabriola', 'Snell Roundhand', 'Didot', 'Futura', 'Avenir Next', 'Helvetica Neue'];
const BINDS = { '': 'Teks bebas', title: 'Judul event (otomatis)', subtitle: 'Sub judul event (otomatis)', name: 'Nama event (otomatis)', date: 'Tanggal event (otomatis)', survey1: 'Jawaban survei 1', survey2: 'Jawaban survei 2', survey3: 'Jawaban survei 3' };
const ICON = { photo: '📷', text: 'T', image: '🖼', shape: '■' };
const SNAP = 10;

export async function renderTemplateEditor(main, kind, id) {
  let ev = null, tpl, base;
  if (kind === 'event') {
    ev = await getEvent(id);
    if (!ev.custom) { ev.custom = templateFromLayout(ev.layout, ev.design, `Template ${ev.name}`); ev.layout = 'custom'; await saveEvent(ev); }
    tpl = ev.custom;
    base = eventBase(id);
  } else {
    tpl = await getTemplate(id);
    base = libBase(id);
  }
  const previewEv = ev || { name: 'Nama Event', date: new Date().toISOString().slice(0, 10), design: { title: 'Wedding Andi & Sari', subtitle: '12 Desember 2026' } };
  let images = await loadTemplateImages(base, tpl);
  const samples = Array.from({ length: 8 }, (_, i) => samplePhoto(i, 900, 675));
  let sel = -1;

  // ---------- persistence + undo ----------
  const status = h('span', { class: 'muted small' }, 'Tersimpan');
  let saveTimer;
  const persistNow = async () => {
    clearTimeout(saveTimer);
    if (ev) { ev.custom = tpl; ev.layout = 'custom'; await saveEvent(ev); } else await saveTemplate(tpl);
    status.textContent = 'Tersimpan ✓';
  };
  const persist = () => { status.textContent = 'Menyimpan…'; clearTimeout(saveTimer); saveTimer = setTimeout(persistNow, 500); };
  const undoStack = [], redoStack = [];
  let lastSnap = JSON.stringify(tpl);
  function commit() {
    const snap = JSON.stringify(tpl);
    if (snap === lastSnap) return;
    undoStack.push(lastSnap); if (undoStack.length > 80) undoStack.shift();
    redoStack.length = 0; lastSnap = snap;
    persist();
  }
  function restore(snap) {
    const t = JSON.parse(snap);
    Object.keys(tpl).forEach((k) => delete tpl[k]);
    Object.assign(tpl, t);
    lastSnap = snap;
    if (sel >= tpl.elements.length) sel = -1;
    persist(); refreshAll();
  }
  const undo = () => { if (undoStack.length) { redoStack.push(lastSnap); restore(undoStack.pop()); } };
  const redo = () => { if (redoStack.length) { undoStack.push(lastSnap); restore(redoStack.pop()); } };

  // ---------- stage ----------
  const canvas = h('canvas', { class: 'tpl-canvas' });
  canvas.width = tpl.w; canvas.height = tpl.h;
  const boxes = h('div', { class: 'tpl-boxes' });
  const paper = h('div', { class: 'tpl-paper' }, canvas, boxes);
  const stage = h('div', { class: 'tpl-stage' }, paper);
  const fitPaper = () => {
    const r = stage.getBoundingClientRect();
    const s = Math.min((r.width - 40) / tpl.w, (r.height - 40) / tpl.h);
    paper.style.width = `${Math.max(50, tpl.w * s)}px`;
    paper.style.height = `${Math.max(50, tpl.h * s)}px`;
  };
  const ro = new ResizeObserver(fitPaper);
  ro.observe(stage);

  let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };
  function render() {
    const c = composeCustom(tpl, samples, { images }, previewEv, { single: true });
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, tpl.w, tpl.h);
    ctx.drawImage(c, 0, 0);
    drawBoxes();
  }
  const pct = (v, of) => `${(v / of) * 100}%`;
  function drawBoxes() {
    boxes.innerHTML = '';
    tpl.elements.forEach((el, i) => {
      const b = h('div', {
        class: `tpl-box t-${el.type} ${i === sel ? 'sel' : ''} ${el.hidden ? 'off' : ''} ${el.locked ? 'locked' : ''}`,
        'data-i': i,
        style: { left: pct(el.x, tpl.w), top: pct(el.y, tpl.h), width: pct(el.w, tpl.w), height: pct(el.h, tpl.h), transform: el.rotate ? `rotate(${el.rotate}deg)` : '' },
      }, h('span', { class: 'tpl-tag' }, el.type === 'photo' ? `📷 ${(el.photo || 0) + 1}` : ICON[el.type]));
      if (i === sel && !el.locked) ['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w'].forEach((k) => b.append(h('i', { class: `hd hd-${k}`, 'data-h': k })));
      boxes.append(b);
    });
    drawLayers();
  }

  // ---------- drag / resize ----------
  const snapV = (v, s) => Math.round(v / s) * s;
  boxes.addEventListener('pointerdown', (e) => {
    const box = e.target.closest('.tpl-box');
    if (!box) { select(-1); return; }
    const i = Number(box.dataset.i);
    if (i !== sel) select(i);
    const el = tpl.elements[i];
    if (el.locked) return;
    e.preventDefault();
    const handle = e.target.dataset.h || '';
    const start = { x: el.x, y: el.y, w: el.w, h: el.h };
    const sx = e.clientX, sy = e.clientY;
    const scale = tpl.w / paper.getBoundingClientRect().width;
    boxes.setPointerCapture(e.pointerId);
    const move = (m) => {
      const dx = (m.clientX - sx) * scale, dy = (m.clientY - sy) * scale;
      const s = m.altKey ? 1 : SNAP;
      if (!handle) {
        el.x = snapV(start.x + dx, s); el.y = snapV(start.y + dy, s);
      } else {
        let { x, y, w, h: hh } = start;
        if (handle.includes('e')) w = start.w + dx;
        if (handle.includes('s')) hh = start.h + dy;
        if (handle.includes('w')) { w = start.w - dx; x = start.x + dx; }
        if (handle.includes('n')) { hh = start.h - dy; y = start.y + dy; }
        if (m.shiftKey && handle.length === 2) {
          const r = start.w / start.h;
          if (Math.abs(w / start.w) > Math.abs(hh / start.h)) hh = w / r; else w = hh * r;
          if (handle.includes('n')) y = start.y + start.h - hh;
          if (handle.includes('w')) x = start.x + start.w - w;
        }
        el.w = Math.max(20, snapV(w, s)); el.h = Math.max(20, snapV(hh, s));
        el.x = snapV(x, s); el.y = snapV(y, s);
      }
      syncGeomInputs();
      schedule();
    };
    const up = () => {
      boxes.removeEventListener('pointermove', move);
      boxes.removeEventListener('pointerup', up);
      boxes.removeEventListener('pointercancel', up);
      commit();
    };
    boxes.addEventListener('pointermove', move);
    boxes.addEventListener('pointerup', up);
    boxes.addEventListener('pointercancel', up);
  });

  function select(i) { sel = i; drawBoxes(); renderProps(); }

  // ---------- element ops ----------
  const center = (w, hh) => ({ x: snapV((tpl.w - w) / 2, SNAP), y: snapV((tpl.h - hh) / 2, SNAP), w: Math.round(w), h: Math.round(hh) });
  function add(el) { tpl.elements.push(el); commit(); select(tpl.elements.length - 1); render(); }
  const addPhoto = () => {
    const used = tpl.elements.filter((e) => e.type === 'photo');
    const next = used.length ? Math.min(7, Math.max(...used.map((e) => e.photo || 0)) + 1) : 0;
    const w = tpl.w * 0.45;
    add({ type: 'photo', ...center(w, w * 0.75), photo: next, radius: 0, border: 0, borderColor: '#ffffff' });
  };
  const addText = (bind = '') => add({ type: 'text', bind, text: bind ? '' : 'Teks Anda', ...center(tpl.w * 0.8, tpl.w * 0.12), size: Math.round(tpl.w / 14), font: 'Georgia', color: '#1f2937', bold: bind === 'title', align: 'center' });
  const addShape = () => add({ type: 'shape', ...center(tpl.w * 0.8, tpl.w * 0.15), fill: '#f43f5e', radius: 0, opacity: 1 });
  const addImage = () => fileInput('image/png,image/jpeg,image/webp,image/svg+xml', async (f) => {
    const name = await uploadAsset(base, f, 'el');
    const img = await loadImage(await platform.url(`${base}/${name}`));
    images.set(name, img);
    const w = tpl.w * 0.35, r = img.naturalHeight / img.naturalWidth || 1;
    add({ type: 'image', src: name, ...center(w, w * r), fit: 'contain', opacity: 1 });
  });
  function removeSel() { if (sel < 0) return; tpl.elements.splice(sel, 1); sel = -1; commit(); refreshAll(); }
  function duplicateSel() {
    if (sel < 0) return;
    const c = structuredClone(tpl.elements[sel]); c.x += 30; c.y += 30; delete c.locked;
    tpl.elements.splice(sel + 1, 0, c); commit(); select(sel + 1); render();
  }
  function reorder(dir) {
    if (sel < 0) return;
    const j = dir === 'top' ? tpl.elements.length - 1 : dir === 'bottom' ? 0 : sel + dir;
    if (j < 0 || j >= tpl.elements.length || j === sel) return;
    const [el] = tpl.elements.splice(sel, 1);
    tpl.elements.splice(j, 0, el); sel = j; commit(); refreshAll();
  }
  function align(where) {
    const el = tpl.elements[sel]; if (!el) return;
    if (where === 'cx') el.x = Math.round((tpl.w - el.w) / 2);
    if (where === 'cy') el.y = Math.round((tpl.h - el.h) / 2);
    if (where === 'full') { el.x = 0; el.y = 0; el.w = tpl.w; el.h = tpl.h; }
    commit(); refreshAll();
  }

  // ---------- left panel: tools + layers ----------
  const layers = h('div', { class: 'tpl-layers' });
  function drawLayers() {
    layers.innerHTML = '';
    [...tpl.elements.keys()].reverse().forEach((i) => {
      const el = tpl.elements[i];
      const label = el.type === 'photo' ? `Foto ${(el.photo || 0) + 1}` : el.type === 'text' ? (el.bind ? BINDS[el.bind].replace(' (otomatis)', '') : (el.text || 'Teks').slice(0, 18)) : el.type === 'image' ? 'Gambar' : 'Kotak warna';
      layers.append(h('div', { class: `layer ${i === sel ? 'on' : ''}`, onclick: () => select(i) },
        h('span', { class: 'layer-ico' }, ICON[el.type]),
        h('span', { class: 'layer-name' }, label),
        h('button', { title: el.locked ? 'Buka kunci' : 'Kunci', onclick: (e) => { e.stopPropagation(); el.locked = !el.locked; commit(); drawBoxes(); } }, el.locked ? '🔒' : '🔓'),
        h('button', { title: el.hidden ? 'Tampilkan' : 'Sembunyikan', onclick: (e) => { e.stopPropagation(); el.hidden = !el.hidden; commit(); render(); } }, el.hidden ? '🚫' : '👁')));
    });
    if (!tpl.elements.length) layers.append(h('p', { class: 'muted small' }, 'Belum ada elemen.'));
  }
  const tool = (ico, label, fn) => h('button', { class: 'tool', onclick: fn }, h('span', {}, ico), label);
  const left = h('div', { class: 'tpl-left card' },
    h('div', { class: 'panel-title' }, 'Tambah elemen'),
    h('div', { class: 'tools' },
      tool('📷', 'Slot foto', addPhoto),
      tool('T', 'Judul event', () => addText('title')),
      tool('t', 'Sub judul', () => addText('subtitle')),
      tool('📅', 'Tanggal', () => addText('date')),
      tool('✎', 'Teks bebas', () => addText('')),
      tool('🖼', 'Logo / stiker', addImage),
      tool('■', 'Kotak warna', addShape)),
    h('div', { class: 'panel-title' }, 'Layer (atas → bawah)'),
    layers,
    h('div', { class: 'row gap-s', style: { marginTop: '10px' } },
      h('button', { class: 'btn sm', title: 'Ctrl+Z', onclick: undo }, '↶ Undo'),
      h('button', { class: 'btn sm', title: 'Ctrl+Y', onclick: redo }, '↷ Redo')),
    h('p', { class: 'muted small', style: { marginTop: '10px' } }, 'Seret untuk memindah, tarik titik sudut untuk ubah ukuran. Shift = jaga proporsi, Alt = tanpa snap, panah = geser, Del = hapus, Ctrl+D = duplikat.'));

  // ---------- right panel: properties ----------
  const props = h('div', { class: 'tpl-right card' });
  const geomInputs = {};
  function syncGeomInputs() {
    const el = tpl.elements[sel];
    if (!el) return;
    for (const k of ['x', 'y', 'w', 'h']) if (geomInputs[k] && document.activeElement !== geomInputs[k]) geomInputs[k].value = Math.round(el[k]);
  }
  const fld = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
  function numIn(obj, key, opts = {}) {
    return h('input', {
      class: 'input', type: 'number', step: opts.step || 1, min: opts.min, max: opts.max, value: obj[key] ?? opts.def ?? 0,
      oninput: (e) => { obj[key] = Number(e.target.value); schedule(); }, onchange: () => commit(),
    });
  }
  function rangeIn(obj, key, min, max, step = 1, def = 0) {
    const out = h('b', {}, obj[key] ?? def);
    return h('div', { class: 'range' }, h('input', { type: 'range', min, max, step, value: obj[key] ?? def, oninput: (e) => { obj[key] = Number(e.target.value); out.textContent = e.target.value; schedule(); }, onchange: () => commit() }), out);
  }
  const colorIn = (obj, key, def = '#000000') => h('input', { class: 'color', type: 'color', value: obj[key] || def, oninput: (e) => { obj[key] = e.target.value; schedule(); }, onchange: () => commit() });
  const checkIn = (obj, key, label) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: !!obj[key], onchange: (e) => { obj[key] = e.target.checked; commit(); render(); } }), h('i'), h('span', {}, label));
  const selIn = (obj, key, options, after) => h('select', { class: 'input', onchange: (e) => { obj[key] = e.target.value; commit(); render(); after?.(); } },
    Object.entries(options).map(([k, v]) => h('option', { value: k, selected: String(obj[key] ?? '') === k }, v)));

  async function pickTplImage(key, prefix) {
    fileInput('image/png,image/jpeg,image/webp', async (f) => {
      const name = await uploadAsset(base, f, prefix);
      images.set(name, await loadImage(await platform.url(`${base}/${name}`)));
      tpl[key] = name; commit(); refreshAll();
    });
  }

  function renderProps() {
    props.innerHTML = '';
    const el = tpl.elements[sel];
    if (!el) {
      props.append(
        h('div', { class: 'panel-title' }, 'Template'),
        fld('Nama template', h('input', { class: 'input', value: tpl.name, oninput: (e) => { tpl.name = e.target.value; }, onchange: () => commit() })),
        h('p', { class: 'muted small' }, `Ukuran: ${TEMPLATE_SIZES[tpl.size]?.label || `${tpl.w}×${tpl.h}`} · ${customShots(tpl)} foto per sesi`),
        fld('Warna latar', colorIn(tpl, 'bgColor', '#ffffff')),
        h('div', { class: 'field' }, h('span', {}, 'Gambar latar (di belakang foto)'),
          h('div', { class: 'row gap-s' }, h('button', { class: 'btn sm', onclick: () => pickTplImage('bgImage', 'bg') }, tpl.bgImage ? 'Ganti…' : 'Pilih…'),
            tpl.bgImage && h('button', { class: 'btn sm ghost', onclick: () => { tpl.bgImage = ''; commit(); refreshAll(); } }, 'Hapus'))),
        h('div', { class: 'field' }, h('span', {}, 'Overlay PNG (di atas semua)'),
          h('div', { class: 'row gap-s' }, h('button', { class: 'btn sm', onclick: () => pickTplImage('overlay', 'overlay') }, tpl.overlay ? 'Ganti…' : 'Pilih…'),
            tpl.overlay && h('button', { class: 'btn sm ghost', onclick: () => { tpl.overlay = ''; commit(); refreshAll(); } }, 'Hapus'))),
        h('p', { class: 'muted small' }, 'Klik elemen di kanvas untuk mengatur posisi, ukuran, warna, dan lainnya.'));
      return;
    }
    const t = el.type;
    geomInputs.x = numIn(el, 'x'); geomInputs.y = numIn(el, 'y'); geomInputs.w = numIn(el, 'w', { min: 10 }); geomInputs.h = numIn(el, 'h', { min: 10 });
    props.append(...[
      h('div', { class: 'panel-title' }, { photo: 'Slot foto', text: 'Teks', image: 'Gambar', shape: 'Kotak warna' }[t]),
      h('div', { class: 'grid2' }, fld('X', geomInputs.x), fld('Y', geomInputs.y), fld('Lebar', geomInputs.w), fld('Tinggi', geomInputs.h)),
      h('div', { class: 'row gap-s wrap', style: { marginBottom: '12px' } },
        h('button', { class: 'btn sm', onclick: () => align('cx') }, '↔ Tengah'),
        h('button', { class: 'btn sm', onclick: () => align('cy') }, '↕ Tengah'),
        (t === 'shape' || t === 'image') && h('button', { class: 'btn sm', onclick: () => align('full') }, '⛶ Penuh')),
      t === 'photo' && [
        fld('Isi dengan foto ke-', selIn(el, 'photo', Object.fromEntries(Array.from({ length: 8 }, (_, i) => [String(i), `Foto ${i + 1}`])), () => { el.photo = Number(el.photo); })),
        fld('Sudut membulat', rangeIn(el, 'radius', 0, Math.round(Math.min(el.w, el.h) / 2))),
        fld('Tebal bingkai', rangeIn(el, 'border', 0, 40)),
        (el.border || 0) > 0 && fld('Warna bingkai', colorIn(el, 'borderColor', '#ffffff')),
      ],
      t === 'text' && [
        fld('Isi teks', selIn(el, 'bind', BINDS, renderProps)),
        !el.bind && fld('Teks (Enter = baris baru)', h('textarea', { class: 'input', rows: 3, oninput: (e) => { el.text = e.target.value; schedule(); }, onchange: () => { commit(); drawLayers(); } }, el.text || '')),
        fld('Font', fontPicker(el.font || 'Georgia', (f) => { el.font = f; schedule(); }, { onCommit: () => commit() })),
        h('div', { class: 'grid2' }, fld('Ukuran maks.', numIn(el, 'size', { min: 8, max: 600 })), fld('Warna', colorIn(el, 'color', '#111111'))),
        fld('Perataan', selIn(el, 'align', { left: 'Kiri', center: 'Tengah', right: 'Kanan' })),
        h('div', { class: 'row gap wrap' }, checkIn(el, 'bold', 'Tebal'), checkIn(el, 'italic', 'Miring'), checkIn(el, 'shadow', 'Bayangan')),
        h('p', { class: 'muted small' }, 'Ukuran huruf mengecil otomatis bila teks tidak muat di kotak.'),
      ],
      t === 'image' && [
        fld('Mode', selIn(el, 'fit', { contain: 'Utuh (contain)', cover: 'Penuhi kotak (crop)' })),
        h('button', { class: 'btn sm', style: { marginBottom: '12px' }, onclick: () => fileInput('image/png,image/jpeg,image/webp,image/svg+xml', async (f) => {
          const name = await uploadAsset(base, f, 'el');
          images.set(name, await loadImage(await platform.url(`${base}/${name}`)));
          el.src = name; commit(); render();
        }) }, 'Ganti gambar…'),
      ],
      t === 'shape' && [
        fld('Warna isi', colorIn(el, 'fill', '#f43f5e')),
        fld('Sudut membulat', rangeIn(el, 'radius', 0, Math.round(Math.min(el.w, el.h) / 2))),
      ],
      t !== 'photo' && fld('Transparansi', rangeIn(el, 'opacity', 0.05, 1, 0.05, 1)),
      fld('Rotasi (°)', rangeIn(el, 'rotate', -180, 180, 1, 0)),
      h('div', { class: 'panel-title' }, 'Urutan & aksi'),
      h('div', { class: 'row gap-s wrap' },
        h('button', { class: 'btn sm', onclick: () => reorder('top') }, '⤒ Paling atas'),
        h('button', { class: 'btn sm', onclick: () => reorder(1) }, '↑ Naik'),
        h('button', { class: 'btn sm', onclick: () => reorder(-1) }, '↓ Turun'),
        h('button', { class: 'btn sm', onclick: () => reorder('bottom') }, '⤓ Paling bawah')),
      h('div', { class: 'row gap-s', style: { marginTop: '10px' } },
        h('button', { class: 'btn sm', onclick: duplicateSel }, '⧉ Duplikat'),
        h('button', { class: 'btn sm danger', onclick: removeSel }, '🗑 Hapus')),
    ].flat(Infinity).filter(Boolean));
  }

  function refreshAll() { render(); renderProps(); }

  // ---------- keyboard ----------
  const onKey = (e) => {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.querySelector('.modal-back')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSel(); return; }
    if (sel < 0) return;
    const el = tpl.elements[sel];
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); return; }
    if (e.key === 'Escape') { select(-1); return; }
    const step = e.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key] && !el.locked) {
      e.preventDefault();
      el.x += moves[e.key][0]; el.y += moves[e.key][1];
      syncGeomInputs(); schedule(); clearTimeout(onKey.t); onKey.t = setTimeout(commit, 400);
    }
  };
  document.addEventListener('keydown', onKey);

  // ---------- header actions ----------
  async function exportGuide() {
    try {
      const geo = layoutGeometry({ layout: 'custom', custom: tpl });
      const rel = ev ? `${base}/template-frame-kustom.png` : `${LIB}/${id}/template-frame.png`;
      await platform.fs.write(rel, await canvasToBlob(frameTemplate(geo), 'image/png'));
      if (platform.caps.openFolder) { await platform.showItem(rel); toast('Panduan frame disimpan', 'ok'); } else await platform.share(rel, 'Panduan frame');
    } catch (err) { toast(err.message, 'err'); }
  }
  async function exportPreview() {
    try {
      const c = composeCustom(tpl, samples, { images }, previewEv);
      const rel = ev ? `${base}/pratinjau-template.jpg` : `${LIB}/${id}/pratinjau.jpg`;
      await platform.fs.write(rel, await canvasToBlob(c));
      if (platform.caps.openFolder) await platform.showItem(rel); else await platform.share(rel, 'Pratinjau');
    } catch (err) { toast(err.message, 'err'); }
  }
  async function useInEvent() {
    await persistNow();
    const events = await listEvents();
    if (!events.length) return toast('Belum ada event. Buat event dulu.', 'warn');
    const m = modal(h('div', { class: 'menu-list' }, h('h3', {}, 'Pakai template di event'),
      h('p', { class: 'muted small' }, 'Template disalin ke event (perubahan selanjutnya di library tidak memengaruhi event).'),
      events.map((e) => h('button', { class: 'btn block', onclick: async () => {
        await applyTemplateToEvent(id, e.id); m.close(); toast(`Dipakai di "${e.name}"`, 'ok');
        location.hash = `#/event/${encodeURIComponent(e.id)}/pengalaman`;
      } }, '▸ ', e.name))));
  }
  async function saveToLibrary() {
    await persistNow();
    try { const t = await saveEventTemplateToLibrary(ev.id, tpl.name); toast(`Disimpan ke library: ${t.name}`, 'ok'); }
    catch (err) { toast(err.message, 'err'); }
  }

  main.classList.add('main-wide');
  main.append(
    h('div', { class: 'page-head' },
      h('div', {},
        h('a', { href: ev ? `#/event/${encodeURIComponent(ev.id)}/pengalaman` : '#/templates', class: 'muted small' }, ev ? `← Kembali ke event "${ev.name}"` : '← Library template'),
        h('h1', {}, 'Editor Template'), status),
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn ghost', onclick: exportGuide, title: 'PNG dengan lubang foto, untuk didesain di Canva/Photopea' }, '⬇ Panduan frame'),
        h('button', { class: 'btn ghost', onclick: exportPreview }, '⬇ Pratinjau JPG'),
        ev ? h('button', { class: 'btn', onclick: saveToLibrary }, '☆ Simpan ke Library')
          : h('button', { class: 'btn primary', onclick: useInEvent }, '▶ Pakai di event…'),
        ev && h('a', { class: 'btn primary', href: `#/event/${encodeURIComponent(ev.id)}/pengalaman`, onclick: persistNow }, '✓ Selesai'))),
    h('div', { class: 'tpl-editor' }, left, stage, props));
  if (tpl.size === 'strip') stage.append(h('div', { class: 'tpl-hint' }, 'Strip 2×6: desain 1 strip — saat dicetak otomatis jadi 2 strip di kertas 4×6.'));

  requestAnimationFrame(() => { fitPaper(); refreshAll(); });

  return async () => {
    document.removeEventListener('keydown', onKey);
    ro.disconnect();
    main.classList.remove('main-wide');
    await persistNow();
  };
}
