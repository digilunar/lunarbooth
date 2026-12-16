// Admin page: accounts, packages (device + storage limits). Only shown to admin accounts; the server checks the role too.
import { h, toast, modal, confirmBox } from '../ui.js';
import { adminApi, cloudUser } from '../cloud.js';
import { adminTickets, adminEmail } from './adminSupport.js';
import { userDetailModal, createUserModal, adminLogTab, retentionCard, profileSection, deleteUserModal } from './adminUsers.js';
import { adminOrders, adminCoupons, adminPaySettings } from './adminPay.js';

export const fmtBytes = (n) => {
  if (!n) return '0 MB';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(n >= 10 * 1024 ** 3 ? 0 : 1).replace('.', ',')} GB`;
  return `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;
};
export const fmtDate = (t) => (t ? new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const rupiah = (n) => (n ? 'Rp' + Number(n).toLocaleString('id-ID') : 'Gratis');
const DAY = 864e5;

/** Usage bar; turns amber at 80% and red when full. */
export function meter(used, max) {
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  return h('div', { class: `meter ${pct >= 100 ? 'full' : pct >= 80 ? 'high' : ''}`, role: 'meter', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 },
    h('i', { style: `width:${pct}%` }));
}

const ADMIN_TABS = [
  { key: 'tiket', label: 'Tiket', render: adminTickets },
  { key: 'email', label: 'Email & kontak', render: adminEmail },
  { key: 'pesanan', label: 'Pesanan', render: adminOrders },
  { key: 'kupon', label: 'Kupon', render: adminCoupons },
  { key: 'pembayaran', label: 'Pembayaran', render: adminPaySettings },
  { key: 'log', label: 'Log aktivitas', render: adminLogTab },
];

export async function renderAdmin(main, tab = 'pengguna', id) {
  if (cloudUser()?.role !== 'admin') {
    main.append(h('div', { class: 'empty' }, h('h2', {}, 'Khusus admin'), h('p', { class: 'muted' }, 'Halaman ini hanya untuk akun admin Lunarbooth.'), h('a', { class: 'btn', href: '#/' }, 'Kembali')));
    return;
  }
  const body = h('div', { class: 'admin-body' });
  const tabs = [['pengguna', 'Pengguna'], ['paket', 'Paket'], ...ADMIN_TABS.map((t) => [t.key, t.label])];
  main.append(
    h('div', { class: 'page-head' }, h('div', {}, h('a', { href: '#/', class: 'muted small' }, '← Semua event'), h('h1', {}, 'Admin'))),
    h('nav', { class: 'admin-tabs', 'aria-label': 'Bagian admin' }, tabs.map(([k, label]) =>
      h('a', { href: `#/admin/${k}`, class: k === tab ? 'on' : '', 'aria-current': k === tab ? 'page' : null }, label))),
    body);

  const extra = ADMIN_TABS.find((t) => t.key === tab);
  if (extra) return extra.render(body, id);

  let data;
  try { data = await adminApi('GET', 'overview'); } catch (err) {
    body.append(h('div', { class: 'note' }, 'Data admin gagal dimuat: ', err.message));
    return;
  }
  if (tab === 'paket') return renderPlans(body, data);
  return renderUsers(body, data);
}

// ---------- users ----------
function renderUsers(body, data) {
  let users = data.users;
  const plans = data.plans;
  const totalUsed = users.reduce((n, u) => n + u.storageUsed, 0);
  const active = users.filter((u) => u.role !== 'admin' && !u.expired && !u.disabled).length;
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Cari nama atau email', 'aria-label': 'Cari pengguna', oninput: () => draw() });
  const filter = h('select', { class: 'input', 'aria-label': 'Saring pengguna', onchange: () => draw() },
    h('option', { value: '' }, 'Semua pengguna'), h('option', { value: 'active' }, 'Paket aktif'), h('option', { value: 'expired' }, 'Paket berakhir'), h('option', { value: 'disabled' }, 'Dinonaktifkan'));
  const list = h('div', { class: 'admin-users' });
  const retSlot = h('div', {});
  retentionCard().then((c) => retSlot.replaceWith(c));

  body.append(
    h('div', { class: 'admin-stats' },
      stat('Pengguna', users.length),
      stat('Paket aktif', active),
      stat('Foto di server', fmtBytes(totalUsed)),
      data.disk && stat('Sisa disk server', fmtBytes(data.disk.free), `dari ${fmtBytes(data.disk.total)}`)),
    retSlot,
    h('div', { class: 'admin-filter' }, search, filter, h('button', { class: 'btn primary', type: 'button', onclick: () => createUserModal(plans, (us) => { users = us; draw(); }) }, '＋ Pengguna baru')),
    list);

  function draw() {
    const term = search.value.trim().toLowerCase();
    const f = filter.value;
    const shown = users.filter((u) => (!term || `${u.name} ${u.email}`.toLowerCase().includes(term))
      && (!f || (f === 'active' && !u.expired && !u.disabled) || (f === 'expired' && u.expired) || (f === 'disabled' && u.disabled)));
    list.replaceChildren(shown.length ? userTable(shown) : h('p', { class: 'muted' }, 'Tidak ada pengguna yang cocok.'));
  }

  async function update(u, patch, okMsg) {
    try {
      users = (await adminApi('PUT', `users/${u.id}`, patch)).users;
      toast(okMsg || 'Tersimpan', 'ok');
      editM?.close(); editM = null;
      draw();
    } catch (err) { toast(err.message, 'err'); }
  }

  let editM = null;
  const ICON = {
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>',
  };
  const iconBtn = (kind, label, onclick, cls = '') => h('button', { class: `icon-btn ${cls}`, type: 'button', title: label, 'aria-label': label, html: ICON[kind], onclick });

  /** One row per user; the three icons open: photos & detail, edit, delete. */
  function userTable(shown) {
    const me = cloudUser()?.id;
    return h('div', { class: 'card adm-table' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Pengguna', 'Paket', 'Penyimpanan', 'Sesi', 'Terakhir aktif', ''].map((c) => h('th', {}, c)))),
      h('tbody', {}, shown.map((u) => {
        const admin = u.role === 'admin';
        const status = u.disabled ? ['off', 'Nonaktif'] : admin ? ['ok', 'Admin'] : u.expired ? ['warn', 'Berakhir'] : ['ok', 'Aktif'];
        return h('tr', { class: u.disabled ? 'off' : '' },
          h('td', {}, h('b', {}, u.name || u.email), h('small', { class: 'muted' }, u.email)),
          h('td', {}, h('span', { class: `pill ${status[0]}` }, status[1]), !admin && h('small', { class: 'muted' }, `${u.planName || 'Tanpa paket'}${u.until ? ` · s.d. ${fmtDate(u.until)}` : ''}`)),
          h('td', {}, fmtBytes(u.storageUsed), !admin && ` / ${fmtBytes(u.storageMax)}`, !admin && meter(u.storageUsed, u.storageMax)),
          h('td', {}, String(u.sessions)),
          h('td', {}, fmtDate(u.lastSeen)),
          h('td', {}, h('div', { class: 'adm-acts' },
            iconBtn('eye', `Lihat foto dan detail ${u.email}`, () => userDetailModal(u)),
            iconBtn('edit', `Ubah ${u.email}`, () => editModal(u)),
            u.id !== me && iconBtn('trash', `Hapus ${u.email}`, () => deleteUserModal(u, { onUsers: (us) => { users = us; draw(); } }), 'danger'))));
      }))));
  }

  function editModal(u) {
    editM = modal(h('div', { class: 'col gap' }, h('h3', {}, 'Ubah ', u.name || u.email),
      profileSection(u, { onUsers: (us) => { users = us; editM?.close(); editM = null; draw(); } }),
      userCard(u)), { wide: true });
  }

  function userCard(u) {
    const self = u.id === cloudUser()?.id;
    const admin = u.role === 'admin';
    const planSel = h('select', { class: 'input', 'aria-label': `Paket ${u.email}` },
      h('option', { value: '' }, 'Tanpa paket'),
      plans.map((p) => h('option', { value: p.id, selected: p.id === u.planId }, p.name + (p.active ? '' : ' (nonaktif)'))));
    const untilIn = h('input', { class: 'input', type: 'date', 'aria-label': `Berlaku sampai, ${u.email}`, value: u.until ? new Date(u.until - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 10) : '' });
    const note = h('input', { class: 'input', value: u.note, placeholder: 'Catatan admin, misal: bayar transfer 5 Des', 'aria-label': `Catatan ${u.email}` });
    const status = u.disabled ? ['off', 'Dinonaktifkan'] : admin ? ['ok', 'Admin'] : u.expired ? ['warn', 'Paket berakhir'] : ['ok', 'Aktif'];
    const plan = plans.find((p) => p.id === Number(planSel.value));
    return h('article', { class: 'card admin-user' },
      h('div', { class: 'au-head' },
        h('div', { class: 'au-who' }, h('b', {}, u.name || u.email), h('small', { class: 'muted' }, u.email)),
        h('div', { class: 'row gap-s' }, u.twofa && h('span', { class: 'pill ok', title: 'Verifikasi 2 langkah aktif' }, '2FA'), h('span', { class: `pill ${status[0]}` }, status[1]))),
      h('div', { class: 'au-usage' },
        h('div', {}, h('small', { class: 'muted' }, 'Penyimpanan'), h('div', { class: 'au-num' }, fmtBytes(u.storageUsed), admin ? '' : ` / ${fmtBytes(u.storageMax)}`), !admin && meter(u.storageUsed, u.storageMax)),
        h('div', {}, h('small', { class: 'muted' }, 'Perangkat'), h('div', { class: 'au-num' }, `${u.devices}`, admin ? '' : ` / ${u.maxDevices}`)),
        h('div', {}, h('small', { class: 'muted' }, 'Sesi foto'), h('div', { class: 'au-num' }, String(u.sessions))),
        h('div', {}, h('small', { class: 'muted' }, 'Terakhir aktif'), h('div', { class: 'au-num' }, fmtDate(u.lastSeen)))),
      admin ? h('p', { class: 'muted small' }, 'Akun admin tidak dibatasi paket.') : h('div', { class: 'au-plan' },
        h('label', { class: 'field' }, h('span', {}, 'Paket'), planSel),
        h('label', { class: 'field' }, h('span', {}, 'Berlaku sampai'), untilIn),
        h('div', { class: 'au-plan-btns' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => update(u, {
            planId: planSel.value ? Number(planSel.value) : null,
            until: untilIn.value ? new Date(untilIn.value + 'T23:59:59').getTime() : null,
            note: note.value,
          }) }, 'Simpan'),
          h('button', { class: 'btn', type: 'button', title: 'Tambah masa aktif sesuai lama paket', onclick: () => {
            const p = plans.find((x) => x.id === Number(planSel.value)) || plan;
            if (!p) return toast('Pilih paket dulu', 'warn');
            update(u, { planId: p.id, extendDays: p.periodDays, note: note.value }, `Diperpanjang ${p.periodDays} hari`);
          } }, '+ Perpanjang'))),
      !admin && h('label', { class: 'field' }, h('span', {}, 'Catatan'), note),
      h('div', { class: 'au-foot' },
        h('small', { class: 'muted' }, 'Daftar ', fmtDate(u.createdAt), u.until && !admin ? ` · berlaku s.d. ${fmtDate(u.until)}` : ''),
        h('div', { class: 'row gap-s wrap' },
          h('button', { class: 'btn sm', type: 'button', onclick: () => userDetailModal(u, { self, onUsers: (us) => { users = us; draw(); } }) }, 'Detail & foto'),
          h('button', { class: 'btn sm ghost', type: 'button', onclick: () => devicesModal(u) }, 'Perangkat'),
          u.twofa && !self && h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => {
            if (!(await confirmBox('Matikan 2FA pengguna ini?', `Pakai ini kalau ${u.email} kehilangan HP dan kode cadangan. Setelah itu dia bisa masuk dengan password saja, lalu mengaktifkan 2FA lagi.`, 'Matikan 2FA', true))) return;
            update(u, { reset2fa: true }, '2FA pengguna dimatikan');
          } }, 'Reset 2FA'),
          h('button', { class: 'btn sm ghost', type: 'button', title: 'Hitung ulang dari file di server', onclick: async () => {
            try { users = (await adminApi('POST', `users/${u.id}/recalc`)).users; draw(); toast('Penyimpanan dihitung ulang', 'ok'); } catch (err) { toast(err.message, 'err'); }
          } }, 'Hitung ulang'),
          !self && h('button', { class: `btn sm ${u.disabled ? '' : 'ghost danger-text'}`, type: 'button', onclick: async () => {
            if (!u.disabled && !(await confirmBox('Nonaktifkan akun?', `${u.email} akan keluar dari semua perangkat dan tidak bisa masuk lagi sampai diaktifkan kembali. Foto di server tetap disimpan.`, 'Nonaktifkan', true))) return;
            update(u, { disabled: !u.disabled }, u.disabled ? 'Akun diaktifkan' : 'Akun dinonaktifkan');
          } }, u.disabled ? 'Aktifkan lagi' : 'Nonaktifkan'))));
  }

  async function devicesModal(u) {
    const box = h('div', { class: 'col gap' });
    const m = modal(h('div', {}, h('h3', {}, 'Perangkat ', u.name || u.email), box));
    const fill = (devices) => {
      box.replaceChildren(...(devices.length ? devices.map((d) => h('div', { class: 'dev-row' },
        h('div', {}, h('b', {}, d.name), h('small', { class: 'muted' }, 'Terakhir dipakai ', new Date(d.lastSeen).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }))),
        h('button', { class: 'btn sm', type: 'button', onclick: async () => {
          try { fill((await adminApi('DELETE', `users/${u.id}/devices/${d.id}`)).devices); u.devices -= 1; draw(); toast('Perangkat dikeluarkan', 'ok'); } catch (err) { toast(err.message, 'err'); }
        } }, 'Keluarkan'))) : [h('p', { class: 'muted' }, 'Belum ada perangkat yang masuk.')]));
    };
    try { fill((await adminApi('GET', `users/${u.id}/devices`)).devices); } catch (err) { toast(err.message, 'err'); m.close(); }
  }

  draw();
}

function stat(label, value, sub) {
  return h('div', { class: 'card admin-stat' }, h('small', {}, label), h('b', {}, String(value)), sub && h('small', { class: 'muted' }, sub));
}

// ---------- packages ----------
function renderPlans(body, data) {
  const list = h('div', { class: 'admin-plans' });
  const counts = new Map();
  for (const u of data.users) if (u.planId) counts.set(u.planId, (counts.get(u.planId) || 0) + 1);

  body.append(
    h('p', { class: 'muted admin-lead' }, 'Paket membatasi perangkat, penyimpanan server, dan jumlah event. Akun baru dapat paket Trial. Pengguna melihat paket aktif di halaman Paket.'),
    list,
    h('button', { class: 'btn', type: 'button', onclick: () => list.append(planCard(null)) }, '+ Tambah paket'));

  function planCard(p) {
    const v = p || { name: '', price: 0, periodDays: 30, maxDevices: 2, storageMb: 10240, active: true };
    const num = (value, attrs) => h('input', { class: 'input', type: 'number', inputmode: 'numeric', value, ...attrs });
    const name = h('input', { class: 'input', value: v.name, placeholder: 'Misal: Basic', required: true });
    const price = num(v.price, { min: 0, step: 1000 });
    const days = num(v.periodDays, { min: 1 });
    const devices = num(v.maxDevices, { min: 1 });
    const gb = num(+(v.storageMb / 1024).toFixed(2), { min: 0.01, step: 'any' });
    const events = num(v.maxEvents || 0, { min: 0 });
    const product = num(v.productId || '', { min: 1, placeholder: 'kosong = tidak dijual online' });
    const desc = h('input', { class: 'input', value: v.description || '', maxlength: 255, placeholder: 'Satu kalimat untuk halaman Paket, misal: Cocok untuk 1 booth' });
    const active = h('input', { type: 'checkbox', checked: v.active });
    const card = h('form', { class: 'card admin-plan', onsubmit: async (e) => {
      e.preventDefault();
      const payload = { name: name.value, price: Number(price.value), periodDays: Number(days.value), maxDevices: Number(devices.value), storageMb: Math.round(Number(gb.value) * 1024), maxEvents: Number(events.value) || 0, productId: product.value ? Number(product.value) : null, description: desc.value, active: active.checked };
      try {
        const r = p ? await adminApi('PUT', `plans/${p.id}`, payload) : await adminApi('POST', 'plans', payload);
        toast(`Paket ${r.plan.name} tersimpan`, 'ok');
        card.replaceWith(planCard(r.plan));
      } catch (err) { toast(err.message, 'err'); }
    } },
    h('div', { class: 'au-head' },
      h('b', {}, p ? p.name : 'Paket baru'),
      p && h('span', { class: 'muted small' }, p.code === 'trial' ? 'Untuk akun baru · ' : '', `${counts.get(p.id) || 0} pengguna`)),
    h('div', { class: 'admin-plan-grid' },
      h('label', { class: 'field' }, h('span', {}, 'Nama'), name),
      h('label', { class: 'field' }, h('span', {}, 'Harga (Rp)'), price),
      h('label', { class: 'field' }, h('span', {}, 'Lama (hari)'), days),
      h('label', { class: 'field' }, h('span', {}, 'Perangkat'), devices),
      h('label', { class: 'field' }, h('span', {}, 'Penyimpanan (GB)'), gb),
      h('label', { class: 'field' }, h('span', {}, 'Batas event (0 = tanpa batas)'), events),
      h('label', { class: 'field' }, h('span', {}, 'ID produk di digilunar.com'), product)),
    h('label', { class: 'field' }, h('span', {}, 'Keterangan'), desc),
    h('div', { class: 'au-foot' },
      h('label', { class: 'switch' }, active, h('i'), h('span', {}, 'Bisa dipilih untuk pengguna')),
      h('div', { class: 'row gap-s' },
        p && h('small', { class: 'muted' }, rupiah(p.price), ' / ', p.periodDays, ' hari'),
        h('button', { class: 'btn primary', type: 'submit' }, 'Simpan'))));
    return card;
  }
  list.append(...data.plans.map(planCard));
}

/** "Paket & perangkat" block for the account settings (any user). */
export function accountPackage(acc, { onRemove }) {
  const exp = acc.expired;
  const left = acc.until ? Math.ceil((acc.until - Date.now()) / DAY) : null;
  return h('div', { class: 'acc-pack' },
    acc.unlimited
      ? h('p', { class: 'small' }, h('b', {}, 'Akun admin'), ' · tanpa batas perangkat dan penyimpanan')
      : h('div', { class: `acc-plan ${exp ? 'warn' : ''}` },
        h('div', {}, h('small', { class: 'muted' }, 'Paket'), h('b', {}, acc.plan?.name || 'Belum ada paket')),
        h('div', { class: 'right' }, h('small', { class: 'muted' }, exp ? 'Berakhir' : 'Berlaku sampai'),
          h('b', {}, acc.until ? fmtDate(acc.until) : 'Tanpa batas waktu'), !exp && left !== null && left <= 7 && h('small', { class: 'warn-text' }, `${left} hari lagi`))),
    exp && h('p', { class: 'small warn-text' }, 'Foto baru tidak diunggah sampai paket diperpanjang. Foto tetap tersimpan di perangkat. Hubungi admin.'),
    !acc.unlimited && h('div', { class: 'acc-meter' },
      h('div', { class: 'row between small' }, h('span', {}, 'Penyimpanan server'), h('span', {}, `${fmtBytes(acc.storage.used)} dari ${fmtBytes(acc.storage.max)}`)),
      meter(acc.storage.used, acc.storage.max)),
    !acc.unlimited && h('div', { class: 'row between small' }, h('span', {}, 'Event'), h('span', {}, acc.events?.max ? `${acc.events.used} dari ${acc.events.max}` : `${acc.events?.used ?? 0} · tanpa batas`)),
    !acc.unlimited && h('a', { class: 'btn sm', href: '#/paket' }, 'Lihat semua paket'),
    h('div', { class: 'acc-devices' },
      h('div', { class: 'row between small' }, h('span', {}, 'Perangkat yang masuk'), h('span', {}, acc.unlimited ? `${acc.devices.list.length}` : `${acc.devices.list.length} dari ${acc.devices.max}`)),
      acc.devices.list.map((d) => h('div', { class: 'dev-row' },
        h('div', {}, h('b', {}, d.name, d.current ? ' (perangkat ini)' : ''), h('small', { class: 'muted' }, 'Terakhir dipakai ', new Date(d.lastSeen).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }))),
        !d.current && h('button', { class: 'btn sm ghost', type: 'button', onclick: () => onRemove(d) }, 'Keluarkan')))));
}
