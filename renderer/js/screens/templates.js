// Template library page: list, create (blank / from built-in layout), edit, duplicate, delete, apply to event.
import { h, toast, modal, confirmBox } from '../ui.js';
import { listEvents } from '../store.js';
import { LAYOUTS, TEMPLATE_SIZES, composeCustom, samplePhoto, templateFromLayout, customShots } from '../imaging.js';
import { listTemplates, createTemplate, blankTemplate, deleteTemplate, duplicateTemplate, applyTemplateToEvent, loadTemplateImages, libBase } from '../templates.js';

const samples = Array.from({ length: 8 }, (_, i) => samplePhoto(i, 400, 300));
const previewEv = { name: 'Nama Event', date: new Date().toISOString().slice(0, 10), design: { title: 'Wedding Andi & Sari', subtitle: '12 Desember 2026' } };

export async function templateThumb(t, base) {
  const images = await loadTemplateImages(base, t);
  const c = composeCustom(t, samples, { images }, previewEv);
  c.className = 'tpl-thumb';
  return c;
}

export function newTemplateDialog(onCreated) {
  const name = h('input', { class: 'input', placeholder: 'mis. Wedding Rustic', required: true });
  const start = h('select', { class: 'input' },
    h('optgroup', { label: 'Kosong' }, Object.entries(TEMPLATE_SIZES).map(([k, v]) => h('option', { value: `blank:${k}` }, v.label))),
    h('optgroup', { label: 'Mulai dari layout bawaan' }, Object.entries(LAYOUTS).map(([k, v]) => h('option', { value: `layout:${k}` }, v.label))));
  const m = modal(h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      const [kind, key] = start.value.split(':');
      const base = kind === 'blank' ? blankTemplate(name.value.trim(), key) : templateFromLayout(key, {}, name.value.trim());
      base.name = name.value.trim();
      const t = await createTemplate(base);
      m.close();
      onCreated ? onCreated(t) : (location.hash = `#/template/lib/${encodeURIComponent(t.id)}`);
    },
  },
  h('h3', {}, 'Template Baru'),
  h('label', { class: 'field' }, h('span', {}, 'Nama template'), name),
  h('label', { class: 'field' }, h('span', {}, 'Mulai dari'), start),
  h('div', { class: 'row end gap' }, h('button', { class: 'btn primary', type: 'submit' }, 'Buat & Edit'))));
  setTimeout(() => name.focus(), 50);
}

export async function renderTemplates(main) {
  const list = await listTemplates();
  const grid = h('div', { class: 'cards tpl-cards' });
  main.append(
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Template'), h('p', { class: 'muted' }, 'Desain layout cetak sendiri: atur slot foto, teks, logo, stiker, warna. Simpan sekali, pakai di banyak event.')),
      h('button', { class: 'btn primary', onclick: () => newTemplateDialog() }, '＋ Template Baru')),
    grid);

  if (!list.length) {
    grid.replaceWith(h('div', { class: 'empty' },
      h('div', { class: 'empty-ico' }, '🎨'),
      h('h2', {}, 'Belum ada template kustom'),
      h('p', { class: 'muted' }, 'Mulai dari kanvas kosong atau dari salah satu layout bawaan, lalu ubah sesuka hati.'),
      h('button', { class: 'btn primary lg', onclick: () => newTemplateDialog() }, '＋ Buat Template')));
    return;
  }

  for (const t of list) {
    const thumbBox = h('div', { class: 'tpl-thumb-box', onclick: () => (location.hash = `#/template/lib/${encodeURIComponent(t.id)}`) });
    templateThumb(t, libBase(t.id)).then((c) => thumbBox.append(c));
    grid.append(h('div', { class: 'card event-card' },
      thumbBox,
      h('div', { class: 'card-body' },
        h('h3', { title: t.name }, t.name),
        h('p', { class: 'muted small' }, `${TEMPLATE_SIZES[t.size]?.label || ''} · ${customShots(t)} foto`),
        h('div', { class: 'row gap wrap' },
          h('a', { class: 'btn primary', href: `#/template/lib/${encodeURIComponent(t.id)}` }, '✎ Edit'),
          h('button', { class: 'btn', onclick: () => useIn(t) }, '▶ Pakai di event'),
          h('button', { class: 'btn icon', title: 'Duplikat', onclick: async () => { await duplicateTemplate(t.id); toast('Template diduplikat'); location.reload(); } }, '⧉'),
          h('button', { class: 'btn icon', title: 'Hapus', onclick: async () => {
            if (await confirmBox('Hapus template?', `"${t.name}" akan dihapus dari library. Event yang sudah memakainya tidak terpengaruh.`, 'Hapus', true)) {
              await deleteTemplate(t.id); location.reload();
            }
          } }, '🗑')))));
  }

  async function useIn(t) {
    const events = await listEvents();
    if (!events.length) return toast('Belum ada event. Buat event dulu.', 'warn');
    const m = modal(h('div', { class: 'menu-list' }, h('h3', {}, `Pakai "${t.name}" di…`),
      events.map((e) => h('button', { class: 'btn block', onclick: async () => {
        await applyTemplateToEvent(t.id, e.id); m.close(); toast(`Template dipakai di "${e.name}"`, 'ok');
        location.hash = `#/event/${encodeURIComponent(e.id)}/pengalaman`;
      } }, '▸ ', e.name))));
  }
}
