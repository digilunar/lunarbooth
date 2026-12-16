// "Tema" modal: categories, search, previews (welcome screen + print), apply to an event.
import { h, toast, modal } from '../ui.js';
import { platform } from '../platform/index.js';
import { getEvent, saveEvent } from '../store.js';
import { THEMES, CATEGORIES, buildTheme, writeThemeFiles, themeThumb } from '../themes/index.js';
import { DEVICES, renderScreen, deviceForScreen } from '../welcomeScreen.js';
import { composeCustom, samplePhoto } from '../imaging.js';
import { listTemplates, applyTemplateToEvent, libBase, eventBase } from '../templates.js';
import { templateThumb } from './templates.js';

export const defaultDevice = () => deviceForScreen();

export async function applyTheme(eventId, theme, device) {
  const ev = await getEvent(eventId);
  const built = buildTheme(theme, device);
  await writeThemeFiles(platform.fs, eventBase(eventId), built.files);
  ev.screen = built.screen;
  ev.custom = built.print;
  ev.layout = 'custom';
  ev.theme = theme.id;
  ev.welcome = { ...ev.welcome, accent: built.welcome.accent };
  ev.allowModeSelect = built.screen.elements.filter((e) => e.type === 'button' && e.enabled !== false).length > 1;
  await saveEvent(ev);
  return ev;
}

const canvasImages = (files) => {
  const m = new Map();
  for (const [n, c] of files) { const i = new Image(); i.src = c.toDataURL('image/jpeg', 0.8); m.set(n, i); }
  return m;
};

export function openThemePicker(eventId, onApplied) {
  let cat = 'all', query = '', selected = null, device = defaultDevice();
  const grid = h('div', { class: 'theme-grid' });
  const chips = h('div', { class: 'theme-chips' });
  const preview = h('div', { class: 'theme-preview' }, h('p', { class: 'muted small' }, 'Pilih tema untuk melihat pratinjau layar awal & hasil cetak.'));
  const selLabel = h('b', {}, 'Pilih tema');
  const applyBtn = h('button', { class: 'btn primary', disabled: true, onclick: apply }, 'Terapkan');
  const devSel = h('select', { class: 'input theme-dev', onchange: (e) => { device = e.target.value; if (selected?.theme) showPreview(); } },
    Object.entries(DEVICES).map(([k, d]) => h('option', { value: k, selected: k === device }, d.label)));
  const search = h('input', { class: 'input theme-search', placeholder: 'Cari tema…', type: 'search', oninput: (e) => { query = e.target.value.toLowerCase(); renderGrid(); } });

  function renderChips() {
    chips.innerHTML = '';
    for (const [k, label] of Object.entries(CATEGORIES)) chips.append(h('button', { class: `chip-btn ${k === cat ? 'on' : ''}`, onclick: () => { cat = k; renderChips(); renderGrid(); } }, label));
  }

  async function renderGrid() {
    grid.innerHTML = '';
    if (cat === 'mine') {
      const list = (await listTemplates()).filter((t) => !query || t.name.toLowerCase().includes(query));
      if (!list.length) grid.append(h('p', { class: 'muted' }, 'Belum ada template di library. Buat di menu Template.'));
      for (const t of list) {
        const card = h('button', { class: `theme-card ${selected?.tpl?.id === t.id ? 'on' : ''}`, onclick: () => select({ tpl: t }, card) }, h('div', { class: 'theme-thumb' }), h('span', {}, t.name), h('small', { class: 'muted' }, 'Template cetak saja'));
        templateThumb(t, libBase(t.id)).then((c) => card.firstChild.append(c));
        grid.append(card);
      }
      return;
    }
    const list = THEMES.filter((t) => (cat === 'all' || t.category === cat) && (!query || (t.name + ' ' + t.desc).toLowerCase().includes(query)));
    grid.append(h('div', { class: 'muted small', style: { gridColumn: '1/-1' } }, `Tema (${list.length})`));
    for (const t of list) {
      const card = h('button', { class: `theme-card ${selected?.theme?.id === t.id ? 'on' : ''}`, onclick: () => select({ theme: t }, card) },
        h('div', { class: 'theme-thumb' }, themeThumb(t)),
        h('span', {}, t.name),
        h('small', { class: 'muted' }, CATEGORIES[t.category]));
      grid.append(card);
    }
  }

  function select(sel, card) {
    selected = sel;
    grid.querySelectorAll('.theme-card').forEach((c) => c.classList.remove('on'));
    card.classList.add('on');
    selLabel.textContent = sel.theme ? sel.theme.name : sel.tpl.name;
    applyBtn.disabled = false;
    showPreview();
  }

  async function showPreview() {
    preview.innerHTML = '';
    if (selected.tpl) {
      preview.append(h('div', { class: 'tp-col' }, h('small', { class: 'muted' }, 'Hasil cetak'), await templateThumb(selected.tpl, libBase(selected.tpl.id))),
        h('p', { class: 'muted small' }, 'Template saya hanya mengganti layout cetak; layar awal tidak berubah.'));
      return;
    }
    const t = selected.theme;
    const built = buildTheme(t, device, 'preview');
    const images = canvasImages(built.files);
    const ev = await getEvent(eventId).catch(() => ({ name: 'Nama Event', date: '', design: {}, welcome: {} }));
    const scrBox = h('div', { class: 'tp-screen', style: { aspectRatio: `${built.screen.w}/${built.screen.h}` } });
    const samples = [0, 1, 2, 3, 4, 5].map((i) => samplePhoto(i, 600, 450));
    const print = composeCustom(built.print, samples, { images: built.files }, ev);
    print.className = 'tp-print';
    preview.append(
      h('div', { class: 'tp-col' }, h('small', { class: 'muted' }, 'Layar awal'), scrBox),
      h('div', { class: 'tp-col' }, h('small', { class: 'muted' }, 'Hasil cetak'), print),
      h('div', { class: 'tp-desc' }, h('b', {}, t.name), h('p', { class: 'muted small' }, t.desc)));
    await Promise.all([...images.values()].map((i) => i.decode().catch(() => {})));
    const r = renderScreen(built.screen, ev, { images, editor: false });
    scrBox.append(r.root);
    requestAnimationFrame(r.fit);
  }

  async function apply() {
    applyBtn.disabled = true; applyBtn.textContent = 'Menerapkan…';
    try {
      if (selected.tpl) await applyTemplateToEvent(selected.tpl.id, eventId);
      else await applyTheme(eventId, selected.theme, device);
      toast(`Tema "${selLabel.textContent}" diterapkan`, 'ok');
      m.close();
      onApplied?.();
    } catch (err) {
      console.error(err);
      toast('Gagal menerapkan tema: ' + err.message, 'err', 6000);
      applyBtn.disabled = false; applyBtn.textContent = 'Terapkan';
    }
  }

  const m = modal(h('div', { class: 'theme-modal' },
    h('div', { class: 'theme-head' }, h('h2', { style: { margin: 0 } }, 'Tema'), search),
    chips,
    h('div', { class: 'theme-body' }, grid, preview),
    h('div', { class: 'theme-foot' }, selLabel, h('div', { class: 'theme-apply' }, h('span', { class: 'muted small' }, 'Layar untuk:'), devSel, applyBtn))), { wide: true });
  m.box.classList.add('xl');
  renderChips();
  renderGrid();
}
