import { h, toast, modal, confirmBox, confetti } from '../ui.js';
import { platform } from '../platform/index.js';
import { listEvents, createEvent, duplicateEvent, deleteEvent, eventStats, formatDate, getSettings, saveEvent, defaultEvent } from '../store.js';
import { LAYOUTS, composePrint, samplePhoto, loadImage, shotsFor } from '../imaging.js';
import { loadTemplateImages, eventBase } from '../templates.js';
import { isLoggedIn, cloudUser } from '../cloud.js';
import { packageCard, cachedAccount } from '../storageWidget.js';
import { pendingOrder, forgetOrder } from './plans.js';
import { getOrder } from '../cloud.js';

const todayISO = () => { const n = new Date(); return new Date(n.getTime() - n.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const MODE_ICON = { photo: '📸', gif: '🎞', boomerang: '🔁' };

export const EVENT_TYPES = {
  wedding: { icon: '💍', label: 'Wedding', headline: 'Abadikan momen bahagia!' },
  birthday: { icon: '🎂', label: 'Ulang tahun', headline: 'Ayo foto bareng! 🎉' },
  office: { icon: '🏢', label: 'Kantor / gathering', headline: 'Senyum, tim hebat!' },
  sport: { icon: '🏸', label: 'Olahraga', headline: 'Pose juara, yuk!' },
  graduation: { icon: '🎓', label: 'Wisuda', headline: 'Selamat, wisudawan!' },
  other: { icon: '✨', label: 'Lainnya', headline: 'Sentuh untuk mulai' },
};

/** Stable, colourful gradient per event name (cards without photos yet). */
function tint(name) {
  let x = 0;
  for (const ch of String(name)) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = x % 360;
  return `linear-gradient(135deg, hsl(${hue} 85% 66%), hsl(${(hue + 45) % 360} 80% 56%))`;
}
function dayBadge(date) {
  if (!date) return null;
  const d = Math.round((new Date(date + 'T00:00:00') - new Date(todayISO() + 'T00:00:00')) / 864e5);
  if (d === 0) return ['Hari ini', 'today'];
  if (d === 1) return ['Besok', 'soon'];
  if (d > 1 && d <= 14) return [`${d} hari lagi`, 'soon'];
  return null;
}
/** Print-design preview for an event that has no photos yet (frame, background, title with sample photos). */
async function designPreview(e) {
  const img = (rel) => (rel ? platform.url(`${e.id}/${rel}`).then(loadImage).catch(() => null) : null);
  const [bg, overlay] = await Promise.all([img(e.design?.bgImage), img(e.design?.overlay)]);
  const images = e.layout === 'custom' && e.custom ? await loadTemplateImages(eventBase(e.id), e.custom).catch(() => null) : null;
  const n = shotsFor({ ...e, mode: 'photo' });
  const c = composePrint(e, Array.from({ length: n }, (_, i) => samplePhoto(i, 480, 360)), { bg, overlay, images });
  c.className = 'ev-design';
  return c;
}

function greeting() {
  const hr = new Date().getHours();
  return hr < 11 ? 'Selamat pagi' : hr < 15 ? 'Selamat siang' : hr < 19 ? 'Selamat sore' : 'Selamat malam';
}

/** Shown after leaving for the payment page and coming back: checks the order and offers a way to its status. */
function pendingBanner() {
  const p = isLoggedIn() ? pendingOrder() : null;
  if (!p || !navigator.onLine) return null;
  const box = h('div', { class: 'note pay-banner' }, 'Memeriksa pembayaran paket…');
  getOrder(p.id).then((o) => {
    if (o.status === 'paid') { forgetOrder(); box.replaceChildren(h('b', {}, 'Pembayaran berhasil. '), `Paket ${o.plan} sudah aktif.`); box.classList.add('ok'); }
    else if (o.status === 'failed') { forgetOrder(); box.replaceChildren('Pembayaran paket tidak berhasil. ', h('a', { href: '#/paket' }, 'Coba lagi')); }
    else box.replaceChildren('Menunggu pembayaran paket. ', h('a', { href: `#/paket/selesai/${p.id}` }, 'Lihat status'));
  }).catch(() => box.remove());
  return box;
}

// Home (LumaBooth flow): search in top bar, greeting hero, "Event berlangsung" (with create card) and "Event selesai".
export async function renderDashboard(main) {
  const events = await listEvents();
  const s = getSettings();
  const today = todayISO();
  const ongoing = events.filter((e) => !e.date || e.date >= today).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const done = events.filter((e) => e.date && e.date < today).sort((a, b) => b.date.localeCompare(a.date));
  const next = ongoing[0];

  const search = h('label', { class: 'tb-search' }, h('span', {}, '⌕'), h('input', {
    type: 'search', placeholder: 'Cari event',
    oninput: (e) => {
      const q = e.target.value.trim().toLowerCase();
      main.querySelectorAll('.ev-card').forEach((c) => (c.hidden = q && !c.dataset.name.includes(q)));
      main.querySelectorAll('.home-sec').forEach((sec) => (sec.hidden = q && !sec.querySelector('.ev-card:not([hidden])')));
    },
  }));
  main.parentElement?.querySelector('.tb-slot')?.replaceChildren(search);

  // ---------- hero ----------
  const name = cloudUser()?.name;
  const statPhotos = h('b', {}, '…');
  Promise.all(events.map((e) => eventStats(e.id))).then((st) => { statPhotos.textContent = st.reduce((a, x) => a + x.sessions, 0); }).catch(() => {});
  const hero = h('section', { class: 'hero' },
    h('div', { class: 'hero-text' },
      h('small', {}, greeting(), name ? `, ${name}` : '', ' 👋'),
      h('h1', {}, next ? (dayBadge(next.date)?.[1] === 'today' ? `Hari ini: ${next.name}` : 'Siap bikin momen seru?') : 'Ayo mulai event pertamamu!'),
      h('p', {}, next ? 'Atur desain, cek kamera, lalu mulai booth. Semua tersimpan otomatis.' : 'Buat event, pilih frame, dan booth langsung siap dipakai tamu.'),
      h('div', { class: 'hero-actions' },
        h('button', { class: 'btn hero-btn primary', onclick: newEvent }, '＋ Buat event'),
        next && h('a', { class: 'btn hero-btn', href: `#/booth/${encodeURIComponent(next.id)}` }, '▶ Mulai booth: ', h('b', {}, next.name)),
        next && h('a', { class: 'btn hero-btn ghost', href: `#/event/${encodeURIComponent(next.id)}` }, '✎ Atur'))),
    h('div', { class: 'hero-stats' },
      h('div', {}, h('b', {}, events.length), h('small', {}, 'event')),
      h('div', {}, statPhotos, h('small', {}, 'sesi foto'))),
    h('img', { class: 'hero-luna', src: 'img/mascot/luna-peace.svg', alt: '' }));

  const tips = [];
  if (!isLoggedIn()) tips.push(h('a', { class: 'tip', href: '#/login' }, '🔑 Mode offline — login akun Lunarbooth agar foto tersimpan di server & tamu bisa scan QR.'));
  if (platform.kind === 'windows' && !s.printer.name) tips.push(h('a', { class: 'tip', href: '#/settings/printer' }, '🖨 Pilih printer di Pengaturan agar foto bisa dicetak langsung tanpa dialog.'));

  const card = (e, i) => {
    const thumb = h('div', { class: 'ev-thumb', style: { background: tint(e.name) } }, h('span', { class: 'ev-ph' }, MODE_ICON[e.mode] || '📸'));
    eventStats(e.id).then((st) => {
      count.textContent = st.sessions ? `${st.sessions} sesi` : 'Belum ada foto';
      if (st.last?.print) platform.url(`${e.id}/${st.last.print}`).then((u) => { thumb.style.background = `#ddd url("${u}") center/cover`; thumb.innerHTML = ''; });
      else designPreview(e).then((c) => thumb.replaceChildren(c)).catch(() => {}); // show the event's own design
    });
    const count = h('span', {}, '');
    const badge = dayBadge(e.date);
    return h('a', { class: 'ev-card', href: `#/event/${encodeURIComponent(e.id)}`, 'data-name': (e.name || '').toLowerCase(), style: { animationDelay: `${Math.min(i, 8) * 40}ms` } },
      h('div', { class: 'ev-media' }, thumb,
      badge && h('span', { class: `ev-badge ${badge[1]}` }, badge[0]),
      h('div', { class: 'ev-hover' },
        h('button', { class: 'ev-quick', type: 'button', title: 'Mulai booth', onclick: (x) => { x.preventDefault(); x.stopPropagation(); location.hash = `#/booth/${encodeURIComponent(e.id)}`; } }, '▶ Mulai'),
        h('button', { class: 'ev-quick ghost', type: 'button', title: 'Lainnya', onclick: (x) => { x.preventDefault(); x.stopPropagation(); more(e); } }, '⋯'))),
      h('b', { class: 'ev-name', title: e.name }, EVENT_TYPES[e.category]?.icon ? `${EVENT_TYPES[e.category].icon} ` : '', e.name),
      h('small', { class: 'ev-date' }, formatDate(e.date), ' · ', count));
  };

  main.classList.add('home');
  main.append(...[
    hero,
    pendingBanner(),
    packageCard(),
    tips.length ? h('div', { class: 'tips' }, tips) : null,
    h('section', { class: 'home-sec' },
      h('h2', { class: 'home-h' }, 'Event berlangsung'),
      h('div', { class: 'ev-grid' },
        h('button', { class: 'ev-create', type: 'button', onclick: newEvent }, h('span', {}, '＋'), h('b', {}, 'Buat event baru'), h('small', {}, '±1 menit, langsung siap')),
        ongoing.map(card))),
    done.length ? h('section', { class: 'home-sec' },
      h('h2', { class: 'home-h' }, 'Event selesai'),
      h('div', { class: 'ev-grid' }, done.map(card))) : null,
  ].filter(Boolean));

  function more(e) {
    const m = modal(h('div', { class: 'menu-list' },
      h('h3', {}, e.name),
      h('a', { class: 'btn block', href: `#/booth/${encodeURIComponent(e.id)}`, onclick: () => m.close() }, '▶ Mulai booth'),
      h('a', { class: 'btn block', href: `#/event/${encodeURIComponent(e.id)}`, onclick: () => m.close() }, '✎ Atur event'),
      platform.caps.openFolder && h('button', { class: 'btn block', onclick: () => { platform.openPath(e.id); m.close(); } }, '📂 Buka folder event'),
      h('button', { class: 'btn block', onclick: async () => { m.close(); const d = await duplicateEvent(e.id); toast('Event diduplikasi', 'ok'); location.hash = `#/event/${encodeURIComponent(d.id)}`; } }, '⧉ Duplikat (pakai desain sama)'),
      h('button', { class: 'btn block danger', onclick: async () => {
        m.close();
        if (await confirmBox('Hapus event?', `Folder "${e.id}" beserta semua fotonya akan dihapus.`, 'Hapus', true)) {
          await deleteEvent(e.id); toast('Event dihapus'); location.reload();
        }
      } }, '🗑 Hapus event')));
  }
}

/** New-event wizard: name & date, event type, capture mode and layout — all as visual cards. */
export function newEvent() {
  const acc = cachedAccount();
  if (acc && !acc.unlimited && acc.events?.max > 0 && acc.events.used >= acc.events.max) {
    const lm = modal(h('div', {}, h('h3', {}, 'Batas event tercapai'),
      h('p', { class: 'muted' }, `Paket ${acc.plan?.name || 'Anda'} dibatasi ${acc.events.max} event dan semuanya sudah terpakai. Hapus event lama atau pilih paket yang lebih besar.`),
      h('div', { class: 'row end gap' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => lm.close() }, 'Tutup'), h('a', { class: 'btn primary', href: '#/paket', onclick: () => lm.close() }, 'Lihat paket'))));
    return;
  }
  const pick = { type: 'wedding', mode: 'photo', layout: 'strip4' };
  const name = h('input', { class: 'input input-lg', placeholder: 'mis. Wedding Andi & Sari', required: true, maxlength: 60 });
  const date = h('input', { class: 'input', type: 'date', value: todayISO(), required: true });

  const cards = (key, opts, render) => {
    const wrap = h('div', { class: `pick-grid pick-${key}` });
    for (const [k, o] of Object.entries(opts)) {
      const b = h('button', {
        type: 'button', class: `pick-card ${pick[key] === k ? 'on' : ''}`, 'aria-pressed': String(pick[key] === k),
        onclick: () => { pick[key] = k; wrap.querySelectorAll('.pick-card').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); if (key === 'type' && !name.value) name.placeholder = `mis. ${o.label} ${o.icon}`; },
      }, render(k, o));
      wrap.append(b);
    }
    return wrap;
  };

  const types = cards('type', EVENT_TYPES, (k, o) => [h('span', { class: 'pick-ico' }, o.icon), h('b', {}, o.label)]);
  const modes = cards('mode', {
    photo: { icon: '📸', label: 'Foto', desc: 'Foto & cetak strip' },
    gif: { icon: '🎞', label: 'GIF', desc: 'Animasi dari beberapa foto' },
    boomerang: { icon: '🔁', label: 'Boomerang', desc: 'Video bolak-balik' },
  }, (k, o) => [h('span', { class: 'pick-ico' }, o.icon), h('b', {}, o.label), h('small', {}, o.desc)]);
  const layoutOpts = Object.fromEntries(Object.entries(LAYOUTS).slice(0, 6));
  const layouts = cards('layout', layoutOpts, (k, L) => {
    const base = defaultEvent('Event', todayISO());
    const mini = composePrint({ ...base, layout: k, design: { ...base.design, showText: true, title: 'Event', overlay: '', bgImage: '' } }, [0, 1, 2, 3, 4, 5].map((i) => samplePhoto(i, 160, 120)));
    mini.className = 'pick-mini';
    return [mini, h('small', {}, L.label)];
  });

  const submit = h('button', { class: 'btn primary lg', type: 'submit' }, 'Buat event 🎉');
  const m = modal(h('form', {
    class: 'wizard',
    onsubmit: async (ev) => {
      ev.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      submit.disabled = true;
      try {
        const e = await createEvent(name.value.trim(), date.value);
        e.layout = pick.layout; e.mode = pick.mode; e.category = pick.type;
        if (EVENT_TYPES[pick.type]) e.welcome.headline = EVENT_TYPES[pick.type].headline;
        await saveEvent(e);
        m.close();
        confetti();
        toast(`Event "${e.name}" siap! Ikuti langkah persiapan di dashboard.`, 'ok', 4500);
        location.hash = `#/event/${encodeURIComponent(e.id)}`;
      } catch (err) { toast(err.message, 'err'); submit.disabled = false; }
    },
  },
  h('div', { class: 'wizard-head' }, h('img', { src: 'img/mascot/luna-wave.svg', alt: '' }), h('div', {}, h('h3', {}, 'Buat event baru'), h('p', { class: 'muted small' }, 'Pilih saja yang paling mendekati — semua bisa diubah nanti.'))),
  h('div', { class: 'wizard-step' }, h('span', { class: 'step-no' }, '1'), h('b', {}, 'Nama & tanggal')),
  h('div', { class: 'grid2 wizard-row' }, h('label', { class: 'field' }, h('span', {}, 'Nama event'), name), h('label', { class: 'field' }, h('span', {}, 'Tanggal'), date)),
  h('div', { class: 'wizard-step' }, h('span', { class: 'step-no' }, '2'), h('b', {}, 'Jenis acara')), types,
  h('div', { class: 'wizard-step' }, h('span', { class: 'step-no' }, '3'), h('b', {}, 'Mode foto')), modes,
  h('div', { class: 'wizard-step' }, h('span', { class: 'step-no' }, '4'), h('b', {}, 'Layout cetak')), layouts,
  h('div', { class: 'row end gap wizard-foot' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => m.close() }, 'Batal'), submit)), { wide: true });
  setTimeout(() => name.focus(), 50);
}
