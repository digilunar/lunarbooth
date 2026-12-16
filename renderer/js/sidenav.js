// Event sidebar, same flow/order as LumaBooth: Back · Search · Dashboard · Basic · Advanced · Printing & sharing.
import { h } from './ui.js';

/** [key, icon, label, keywords, soon?] — key '' = event dashboard. */
export const EVENT_MENU = [
  [null, [['', '▦', 'Dashboard', 'statistik foto galeri sesi hapus event download slideshow']]],
  ['Dasar', [
    ['pengalaman', '◎', 'Pengalaman photo booth', 'layout foto gif boomerang hitung mundur countdown desain frame template nama tanggal'],
    ['kamera', '◉', 'Pengaturan capture', 'kamera live view rotasi flip balik cermin mirror terbalik atas bawah flash tombol batal thumbnail say cheese ketuk'],
    ['suara', '♪', 'Asisten virtual', 'suara attendant tts mp3 aba-aba'],
  ]],
  ['Lanjutan', [
    ['layar', '▣', 'Editor layar', 'layar awal welcome tema tombol mulai editor'],
    ['filter', '◐', 'Filter & efek', 'filter beauty lut cube warna hitam putih'],
    ['latar', '▤', 'Hapus latar', 'green screen chroma key background latar'],
    ['survei', '☰', 'Survei & disclaimer', 'survei pertanyaan persetujuan disclaimer csv'],
  ]],
  ['Cetak & berbagi', [
    ['berbagi', '⤴', 'Pengaturan berbagi', 'layar berbagi qr ulangi hapus selesai timeout drive unggah'],
    ['cetak', '⎙', 'Pengaturan cetak', 'cetak print printer batas salinan otomatis selphy'],
    ['online', '☁', 'Galeri online', 'google drive album link qr online unggah'],
  ]],
];

export function menuItem(key) {
  for (const [group, items] of EVENT_MENU) for (const [k, ico, label, kw, soon] of items) if (k === key) return { key: k, group, ico, label, kw, soon };
  return null;
}

/** Sidebar content for an event. active = menu key ('' = dashboard). */
export function eventSideNav(id, active) {
  const enc = encodeURIComponent(id);
  const href = (k) => (k ? `#/event/${enc}/${k}` : `#/event/${enc}`);
  const links = [];
  const TONE = { Dasar: 'sky', Lanjutan: 'violet', 'Cetak & berbagi': 'emerald' };
  const groups = EVENT_MENU.map(([g, items]) => {
    const els = items.map(([k, ico, label, kw, soon]) => {
      const a = h('a', { class: `nav-item sub tone-${TONE[g] || 'rose'} ${k === active ? 'active' : ''}`, href: href(k), 'data-search': `${label} ${kw}`.toLowerCase() },
        h('span', { class: 'ico' }, ico), h('span', { class: 'ellip' }, label), soon && h('em', { class: 'soon' }, 'Segera'));
      links.push(a);
      return a;
    });
    return h('div', { class: 'side-group' }, g && h('div', { class: 'side-group-title' }, g), els);
  });

  const search = h('input', {
    class: 'side-search-input', placeholder: 'Cari pengaturan', type: 'search',
    oninput: () => {
      const q = search.value.trim().toLowerCase();
      for (const a of links) a.hidden = q && !q.split(/\s+/).every((w) => a.dataset.search.includes(w));
      for (const g of groups) g.hidden = !!q && ![...g.querySelectorAll('a')].some((a) => !a.hidden);
    },
    onkeydown: (e) => {
      if (e.key === 'Enter') { const first = links.find((a) => !a.hidden); if (first) location.hash = first.getAttribute('href'); }
      if (e.key === 'Escape') { search.value = ''; search.dispatchEvent(new Event('input')); search.blur(); }
    },
  });
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); search.focus(); search.select(); } };
  document.addEventListener('keydown', onKey);
  // remove the listener when the sidebar leaves the DOM (next route)
  const mo = new MutationObserver(() => { if (!search.isConnected) { document.removeEventListener('keydown', onKey); mo.disconnect(); } });
  requestAnimationFrame(() => mo.observe(document.getElementById('app') || document.body, { childList: true }));

  return h('aside', { class: 'side ev-side' },
    h('a', { class: 'side-back', href: '#/' }, '‹  Kembali ke daftar event'),
    h('label', { class: 'side-search' }, h('span', {}, '⌕'), search, h('kbd', {}, 'Ctrl K')),
    groups);
}
