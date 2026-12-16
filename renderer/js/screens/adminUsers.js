// Admin: user detail (profile, events, photos), create user, activity log.
import { h, toast, modal, confirmBox } from '../ui.js';
import { adminApi, adminBlob } from '../cloud.js';

const fmtBytes = (n) => {
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n >= 100 ? 0 : 1).replace('.', ',')} ${u[i]}`;
};
const fmtTime = (t) => (t ? new Date(t).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const isVideo = (n) => /\.(mp4|webm|mov)$/i.test(n);

/** Image or video loaded lazily through the authenticated admin endpoint. */
function media(path, name, cls = '', eager = false) {
  const el = h(isVideo(name) ? 'video' : 'img', { class: `adm-media ${cls}`, alt: name, ...(isVideo(name) ? { controls: true, muted: true, preload: 'metadata' } : { loading: 'lazy' }) });
  let url = '';
  const load = async () => {
    try { url = URL.createObjectURL(await adminBlob(path)); el.src = url; } catch { el.classList.add('missing'); el.alt = 'Gagal dimuat'; }
  };
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: '200px' });
  if (eager) load(); else queueMicrotask(() => io.observe(el));
  el.release = () => { io.disconnect(); if (url) URL.revokeObjectURL(url); };
  return el;
}

// ---------- profile + delete (used from the user table) ----------
/** Name, email and "send password link" for one user. */
export function profileSection(u, { onUsers }) {
  const name = h('input', { class: 'input', value: u.name, 'aria-label': 'Nama' });
  const email = h('input', { class: 'input', type: 'email', value: u.email, 'aria-label': 'Email' });
  return h('section', { class: 'adm-sec' },
    h('h4', {}, 'Profil'),
    h('div', { class: 'grid2' }, h('label', { class: 'field' }, h('span', {}, 'Nama'), name), h('label', { class: 'field' }, h('span', {}, 'Email'), email)),
    h('p', { class: 'muted small' }, 'Mengganti email mengeluarkan pengguna dari semua perangkat.'),
    h('div', { class: 'row gap-s wrap' },
      h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
        try { const r = await adminApi('PUT', `users/${u.id}`, { name: name.value, email: email.value }); onUsers(r.users); toast('Profil tersimpan', 'ok'); } catch (err) { toast(err.message, 'err'); }
      } }, 'Simpan profil'),
      h('button', { class: 'btn sm', type: 'button', onclick: async () => {
        try {
          const r = await adminApi('POST', `users/${u.id}/reset-link`);
          if (r.mailed) toast(`Link atur ulang dikirim ke ${u.email}`, 'ok');
          else showLink(r.link, 'Email belum diatur di server, jadi kirim link ini ke pengguna sendiri (berlaku 24 jam).');
        } catch (err) { toast(err.message, 'err'); }
      } }, 'Kirim link atur ulang password')));
}

/** Permanent delete; asks for the user's email first. */
export function deleteUserModal(u, { onUsers }) {
  const box = h('input', { class: 'input', placeholder: u.email, 'aria-label': 'Ketik email untuk konfirmasi' });
  const ok = h('button', { class: 'btn danger', type: 'button', disabled: true }, 'Hapus permanen');
  box.oninput = () => { ok.disabled = box.value.trim().toLowerCase() !== u.email; };
  const dm = modal(h('div', { class: 'col gap' },
    h('h3', {}, 'Hapus pengguna?'),
    h('p', { class: 'muted' }, `Akun ${u.email} beserta semua event, sesi, dan foto di server (${fmtBytes(u.storageUsed)}) dihapus permanen dan tidak bisa dikembalikan. Foto di perangkat pengguna tidak ikut terhapus.`),
    h('label', { class: 'field' }, h('span', {}, 'Ketik email pengguna untuk melanjutkan'), box),
    h('div', { class: 'row end gap' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => dm.close() }, 'Batal'), ok)));
  ok.onclick = async () => {
    try { const r = await adminApi('DELETE', `users/${u.id}`, { confirmEmail: box.value }); dm.close(); onUsers(r.users); toast('Pengguna dihapus', 'ok'); } catch (err) { toast(err.message, 'err'); }
  };
}

// ---------- user detail ----------
export function userDetailModal(u) {
  const root = h('div', { class: 'adm-detail' });
  const m = modal(root, { wide: true, onClose: () => root.querySelectorAll('.adm-media').forEach((e) => e.release?.()) });

  const events = h('div', { class: 'col gap' }, h('p', { class: 'muted small' }, 'Memuat event…'));
  const gallery = h('div', { class: 'adm-gallery' });

  root.append(
    h('h3', {}, u.name || u.email),
    h('p', { class: 'muted small' }, `${u.email} · ${fmtBytes(u.storageUsed)} di server · ${u.sessions} sesi foto`),
    h('section', { class: 'adm-sec' },
      h('h4', {}, 'Event & foto di server'),
      h('p', { class: 'muted small' }, 'Foto milik tamu event pengguna. Setiap kali foto dibuka, tercatat di Log aktivitas.'),
      events, gallery));

  (async () => {
    try {
      const d = await adminApi('GET', `users/${u.id}/detail`);
      events.replaceChildren(...(d.events.length ? d.events.map((e) => h('div', { class: 'adm-ev' },
        h('div', {}, h('b', {}, e.name), h('small', { class: 'muted' }, `${e.sessions} sesi · ${fmtBytes(e.bytes)}`)),
        h('button', { class: 'btn sm', type: 'button', disabled: !e.sessions, onclick: () => openEvent(e) }, 'Lihat foto'))) : [h('p', { class: 'muted' }, 'Belum ada event yang tersinkron ke server.')]));
    } catch (err) { events.replaceChildren(h('p', { class: 'note' }, err.message)); }
  })();

  async function openEvent(ev) {
    gallery.replaceChildren(h('h4', {}, ev.name));
    const grid = h('div', { class: 'adm-grid' });
    const more = h('button', { class: 'btn sm', type: 'button', hidden: true }, 'Muat lebih banyak');
    gallery.append(grid, more);
    let offset = 0;
    const load = async () => {
      try {
        const r = await adminApi('GET', `users/${u.id}/events/${encodeURIComponent(ev.id)}/sessions?offset=${offset}`);
        offset += r.sessions.length;
        r.sessions.forEach((s) => grid.append(tile(s, ev)));
        more.hidden = !r.more;
        if (!offset) grid.append(h('p', { class: 'muted' }, 'Belum ada sesi.'));
      } catch (err) { toast(err.message, 'err'); }
    };
    more.onclick = load;
    await load();
    gallery.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function tile(s, ev) {
    const main = s.main || s.files[0];
    const t = h('button', { class: 'adm-tile', type: 'button', onclick: () => sessionModal(s, t) },
      main ? media(`users/${u.id}/sessions/${encodeURIComponent(s.id)}/files/${encodeURIComponent(main)}`, main) : h('div', { class: 'adm-media missing' }, 'Tanpa file'),
      h('small', {}, fmtTime(s.time)), h('small', { class: 'muted' }, `${s.files.length} file · ${s.mode}`));
    return t;
  }

  function sessionModal(s, tileEl) {
    const base = `users/${u.id}/sessions/${encodeURIComponent(s.id)}`;
    const list = h('div', { class: 'adm-files' });
    const sm = modal(h('div', {}, h('h3', {}, fmtTime(s.time)), list,
      h('div', { class: 'row end gap' },
        h('button', { class: 'btn sm danger-text ghost', type: 'button', onclick: async () => {
          if (!(await confirmBox('Hapus sesi ini?', 'Semua foto di sesi ini dihapus dari server dan tidak bisa dikembalikan. Link tamu ke sesi ini ikut mati.', 'Hapus sesi', true))) return;
          try { await adminApi('DELETE', base); tileEl.remove(); sm.close(); toast('Sesi dihapus', 'ok'); } catch (err) { toast(err.message, 'err'); }
        } }, 'Hapus sesi'))), { wide: true, onClose: () => list.querySelectorAll('.adm-media').forEach((e) => e.release?.()) });
    const draw = () => list.replaceChildren(...s.files.map((f) => h('figure', { class: 'adm-file' },
      media(`${base}/files/${encodeURIComponent(f)}`, f, 'big', true),
      h('figcaption', {}, h('small', {}, f),
        h('div', { class: 'row gap-s' },
          h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => {
            try { const url = URL.createObjectURL(await adminBlob(`${base}/files/${encodeURIComponent(f)}`)); const a = h('a', { href: url, download: f }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); } catch (err) { toast(err.message, 'err'); }
          } }, 'Unduh'),
          h('button', { class: 'btn sm ghost danger-text', type: 'button', onclick: async () => {
            if (!(await confirmBox('Hapus file ini?', f, 'Hapus', true))) return;
            try { await adminApi('DELETE', `${base}/files/${encodeURIComponent(f)}`); s.files = s.files.filter((x) => x !== f); if (!s.files.length) { tileEl.remove(); sm.close(); } else draw(); toast('File dihapus', 'ok'); } catch (err) { toast(err.message, 'err'); }
          } }, 'Hapus'))))));
    draw();
  }
}

function showLink(link, text) {
  const input = h('input', { class: 'input', readonly: true, value: link, 'aria-label': 'Link', onfocus: (e) => e.target.select() });
  const m = modal(h('div', { class: 'col gap' }, h('h3', {}, 'Link atur password'), h('p', { class: 'muted' }, text), input,
    h('div', { class: 'row end gap' }, h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      try { await navigator.clipboard.writeText(link); toast('Link disalin', 'ok'); } catch { input.select(); }
    } }, 'Salin link'), h('button', { class: 'btn ghost', type: 'button', onclick: () => m.close() }, 'Tutup'))));
}

// ---------- create user ----------
export function createUserModal(plans, onUsers) {
  const name = h('input', { class: 'input', 'aria-label': 'Nama' });
  const email = h('input', { class: 'input', type: 'email', 'aria-label': 'Email' });
  const role = h('select', { class: 'input', 'aria-label': 'Peran' }, h('option', { value: 'user' }, 'Pengguna'), h('option', { value: 'admin' }, 'Admin'));
  const plan = h('select', { class: 'input', 'aria-label': 'Paket' }, h('option', { value: '' }, 'Tanpa paket'),
    plans.filter((p) => p.active).map((p) => h('option', { value: p.id, selected: p.code === 'trial' }, p.name)));
  const until = h('input', { class: 'input', type: 'date', 'aria-label': 'Berlaku sampai' });
  const note = h('input', { class: 'input', 'aria-label': 'Catatan', placeholder: 'Opsional' });
  const planRow = h('div', { class: 'grid2' }, h('label', { class: 'field' }, h('span', {}, 'Paket'), plan), h('label', { class: 'field' }, h('span', {}, 'Berlaku sampai (kosong = sesuai paket)'), until));
  role.onchange = () => { planRow.hidden = role.value === 'admin'; };
  const go = h('button', { class: 'btn primary', type: 'button' }, 'Buat & kirim undangan');
  const m = modal(h('div', { class: 'col gap' },
    h('h3', {}, 'Pengguna baru'),
    h('div', { class: 'grid2' }, h('label', { class: 'field' }, h('span', {}, 'Nama'), name), h('label', { class: 'field' }, h('span', {}, 'Email'), email)),
    h('label', { class: 'field' }, h('span', {}, 'Peran'), role), planRow,
    h('label', { class: 'field' }, h('span', {}, 'Catatan'), note),
    h('p', { class: 'muted small' }, 'Pengguna menerima email berisi link untuk membuat password sendiri. Kalau email belum diatur, link ditampilkan di sini.'),
    h('div', { class: 'row end gap' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => m.close() }, 'Batal'), go)));
  go.onclick = async () => {
    go.disabled = true;
    try {
      const r = await adminApi('POST', 'users', {
        name: name.value, email: email.value, role: role.value, note: note.value,
        planId: plan.value ? Number(plan.value) : null, until: until.value ? new Date(until.value + 'T23:59:59').getTime() : null,
      });
      m.close(); onUsers(r.users);
      if (r.mailed) toast(`Undangan dikirim ke ${email.value}`, 'ok');
      else showLink(r.link, 'Pengguna dibuat. Email belum diatur di server, jadi kirim link ini ke pengguna sendiri (berlaku 72 jam).');
    } catch (err) { toast(err.message, 'err'); go.disabled = false; }
  };
  email.focus();
}

// ---------- activity log ----------
const ACTION = {
  view: 'Membuka foto', create: 'Membuat pengguna', delete: 'Menghapus pengguna', edit: 'Mengubah profil', update: 'Mengubah paket/akun',
  'reset-2fa': 'Mematikan 2FA', 'reset-link': 'Mengirim link password', retention: 'Mengubah aturan foto tidak aktif', 'auto-purge': 'Hapus otomatis foto tidak aktif', 'delete-session': 'Menghapus sesi', 'delete-photo': 'Menghapus foto',
};
export async function adminLogTab(body) {
  body.append(h('p', { class: 'muted small' }, 'Tindakan admin pada akun pengguna. 200 catatan terakhir.'));
  let r;
  try { r = await adminApi('GET', 'log'); } catch (err) { body.append(h('div', { class: 'note' }, err.message)); return; }
  body.append(r.log.length ? h('div', { class: 'card adm-log' }, h('table', {},
    h('thead', {}, h('tr', {}, ['Waktu', 'Admin', 'Tindakan', 'Pengguna', 'Rincian'].map((c) => h('th', {}, c)))),
    h('tbody', {}, r.log.map((l) => h('tr', {},
      h('td', {}, fmtTime(l.at)), h('td', {}, l.admin), h('td', {}, ACTION[l.action] || l.action), h('td', {}, l.target), h('td', { class: 'muted' }, l.detail))))))
    : h('p', { class: 'muted' }, 'Belum ada catatan.'));
}

// ---------- inactive accounts: auto-delete photos ----------
export async function retentionCard() {
  const card = h('details', { class: 'card ret-card' }, h('summary', {}, 'Aturan foto tidak aktif'), h('p', { class: 'muted small' }, 'Memuat…'));
  const draw = (r) => {
    const on = h('input', { type: 'checkbox', checked: r.enabled, 'aria-label': 'Hapus foto pengguna tidak aktif' });
    const days = h('input', { class: 'input', type: 'number', min: 30, max: 730, value: r.days, 'aria-label': 'Hari tidak aktif' });
    card.replaceChildren(...[
      h('summary', {}, `Aturan foto tidak aktif · ${r.enabled ? `aktif, ${r.days} hari` : 'mati'}${r.users.length ? ` · ${r.users.length} pengguna mendekati batas` : ''}`),
      h('div', { class: 'ret-head' },
        h('div', {}, h('b', {}, 'Hapus foto pengguna yang tidak aktif'),
          h('p', { class: 'muted small' }, `Foto di server dihapus kalau akun tidak dipakai ${r.days} hari (≈ ${Math.round(r.days / 30)} bulan). Pengguna diingatkan lewat email 30, 14, 7, dan 1 hari sebelumnya, dan foto baru dihapus minimal 1 hari setelah peringatan terakhir. Akun dan event tetap ada. Akun admin tidak terkena.`)),
        h('div', { class: 'ret-form' },
          h('label', { class: 'row gap-s' }, on, h('span', {}, 'Aktif')),
          h('label', { class: 'row gap-s' }, days, h('span', {}, 'hari')),
          h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
            try { draw(await adminApi('PUT', 'retention', { enabled: on.checked, days: Number(days.value) })); toast('Aturan tersimpan', 'ok'); } catch (err) { toast(err.message, 'err'); }
          } }, 'Simpan'))),
      (r.enabled && !r.mailReady) ? h('p', { class: 'note' }, 'Email belum diatur di tab "Email & kontak". Tanpa email, peringatan tidak terkirim dan foto tidak akan dihapus.') : null,
      r.users.length ? h('div', { class: 'ret-list' }, h('small', { class: 'muted' }, `Pengguna mendekati batas (${r.users.length})`),
        r.users.map((u) => h('div', { class: 'ret-row' },
          h('span', {}, h('b', {}, u.name || u.email), h('small', { class: 'muted' }, ` ${u.email}`)),
          h('span', { class: 'muted small' }, `${u.idleDays} hari tidak aktif · ${fmtBytes(u.bytes)} · ${r.enabled ? 'dihapus ' : 'batas '}${new Date(u.deleteOn).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}${u.warned ? ' · sudah diingatkan' : ''}`))))
        : h('p', { class: 'muted small' }, 'Belum ada pengguna yang mendekati batas.')].filter(Boolean));
  };
  try { draw(await adminApi('GET', 'retention')); } catch (err) { card.replaceChildren(h('summary', {}, 'Aturan foto tidak aktif'), h('p', { class: 'note' }, err.message)); }
  return card;
}
