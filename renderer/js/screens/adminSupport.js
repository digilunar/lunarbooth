// Admin tabs: support tickets inbox, and email (SMTP) + support contact settings.
import { h, toast } from '../ui.js';
import { adminApi, cloudUser } from '../cloud.js';
import { thread, replyBox, when, STAFF_STATUS_LABEL } from './support.js';

const CATS = { akun: 'Akun & login', paket: 'Paket & pembayaran', cetak: 'Printer & cetak', kamera: 'Kamera & booth', lainnya: 'Lainnya' };

export async function adminTickets(body, id) {
  if (id) return adminTicket(body, Number(id));
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  let status = params.get('status') || 'open';
  const list = h('div', { class: 'tk-list' });
  const seg = h('div', { class: 'seg-pick', role: 'group', 'aria-label': 'Saring status tiket' });
  body.append(seg, h('section', { class: 'card tk-mine' }, list));

  async function load() {
    list.replaceChildren(h('p', { class: 'muted small' }, 'Memuat…'));
    try {
      const r = await adminApi('GET', `tickets${status === 'all' ? '' : '?status=' + status}`);
      const c = r.counts || {};
      seg.replaceChildren(...[['open', 'Perlu dibalas', c.open], ['answered', 'Sudah dibalas', c.answered], ['closed', 'Selesai', c.closed], ['all', 'Semua']].map(([k, label, n]) =>
        h('button', { type: 'button', class: k === status ? 'on' : '', 'aria-pressed': k === status, onclick: () => { status = k; load(); } }, label, n ? ` (${n})` : '')));
      list.replaceChildren(...(r.tickets.length ? r.tickets.map((t) => {
        const [tone, label] = STAFF_STATUS_LABEL[t.status];
        return h('a', { class: `tk-row ${t.unread ? 'unread' : ''}`, href: `#/admin/tiket/${t.id}` },
          h('div', { class: 'tk-row-main' }, h('b', {}, t.subject), h('small', { class: 'muted' }, `#${t.id} · ${t.user.name || t.user.email} · ${CATS[t.category] || t.category} · ${when(t.updatedAt)}`)),
          h('div', { class: 'tk-row-side' }, t.unread && h('span', { class: 'tk-dot' }, 'Baru'), h('span', { class: `pill ${tone}` }, label)));
      }) : [h('p', { class: 'muted small' }, status === 'open' ? 'Tidak ada tiket yang menunggu balasan.' : 'Tidak ada tiket.')]));
    } catch (err) { list.replaceChildren(h('p', { class: 'muted small' }, err.message)); }
  }
  load();
}

async function adminTicket(body, id) {
  const box = h('div', { class: 'card tk-view' }, h('p', { class: 'muted small' }, 'Memuat…'));
  body.append(h('a', { href: '#/admin/tiket', class: 'muted small tk-back' }, '← Semua tiket'), box);
  const setStatus = async (s) => { try { draw(await adminApi('POST', `tickets/${id}/status`, { status: s })); toast('Status diubah', 'ok'); } catch (err) { toast(err.message, 'err'); } };
  const draw = ({ ticket: t, messages }) => {
    const [tone, label] = STAFF_STATUS_LABEL[t.status];
    box.replaceChildren(
      h('div', { class: 'au-head' },
        h('div', { class: 'au-who' }, h('h2', {}, `#${t.id} ${t.subject}`), h('small', { class: 'muted' }, `${t.user.name} · `, h('a', { href: `mailto:${t.user.email}` }, t.user.email), ` · ${CATS[t.category] || t.category}`)),
        h('span', { class: `pill ${tone}` }, label)),
      thread(messages, true),
      replyBox(async (text) => { draw(await adminApi('POST', `tickets/${id}/messages`, { body: text })); toast('Balasan terkirim ke pengguna', 'ok'); }, 'Tulis balasan untuk pengguna…'),
      h('div', { class: 'row end gap-s wrap' },
        t.status !== 'closed' && h('button', { class: 'btn sm ghost', type: 'button', onclick: () => setStatus('closed') }, 'Tandai selesai'),
        t.status === 'closed' && h('button', { class: 'btn sm ghost', type: 'button', onclick: () => setStatus('open') }, 'Buka lagi')));
  };
  try { draw(await adminApi('GET', `tickets/${id}`)); } catch (err) { box.replaceChildren(h('p', {}, err.message)); }
}

export async function adminEmail(body) {
  let s;
  try { s = await adminApi('GET', 'settings'); } catch (err) { body.append(h('p', { class: 'muted' }, err.message)); return; }
  const inp = (k, attrs = {}) => h('input', { class: 'input', value: s[k] || '', ...attrs });
  const f = {
    smtp_host: inp('smtp_host', { placeholder: 'smtp.contoh.com' }),
    smtp_port: inp('smtp_port', { placeholder: '587', inputmode: 'numeric' }),
    smtp_secure: h('select', { class: 'input' }, [['', 'Otomatis (465 = SSL, lainnya STARTTLS)'], ['starttls', 'STARTTLS (biasanya port 587)'], ['ssl', 'SSL/TLS (biasanya port 465)']].map(([v, l]) => h('option', { value: v, selected: (s.smtp_secure || '') === v }, l))),
    smtp_user: inp('smtp_user', { autocomplete: 'off' }),
    smtp_pass: h('input', { class: 'input', type: 'password', autocomplete: 'new-password', placeholder: s.smtp_pass_set ? 'Tersimpan. Kosongkan untuk tetap memakai yang lama' : '' }),
    smtp_from: inp('smtp_from', { type: 'email', placeholder: 'noreply@digilunar.com' }),
    smtp_from_name: inp('smtp_from_name', { placeholder: 'Lunarbooth' }),
    support_email: inp('support_email', { type: 'email', placeholder: 'support@digilunar.com' }),
    support_whatsapp: inp('support_whatsapp', { inputmode: 'tel', placeholder: '0812xxxxxxx' }),
    support_hours: inp('support_hours', { placeholder: 'Senin–Sabtu, 09.00–21.00 WIB' }),
    admin_notify_email: inp('admin_notify_email', { type: 'email', placeholder: 'Kosong = pakai email support' }),
  };
  const field = (label, el, hint) => h('label', { class: 'field' }, h('span', {}, label), el, hint && h('small', { class: 'muted' }, hint));
  const testTo = h('input', { class: 'input', type: 'email', value: cloudUser()?.email || '', 'aria-label': 'Kirim email tes ke' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Simpan');

  body.append(h('form', { class: 'admin-email', onsubmit: async (e) => {
    e.preventDefault(); save.disabled = true;
    try {
      const payload = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value]));
      s = await adminApi('PUT', 'settings', payload);
      f.smtp_pass.value = '';
      f.smtp_pass.placeholder = s.smtp_pass_set ? 'Tersimpan. Kosongkan untuk tetap memakai yang lama' : '';
      toast('Pengaturan disimpan', 'ok');
    } catch (err) { toast(err.message, 'err'); } finally { save.disabled = false; }
  } },
  h('section', { class: 'card settings-card' },
    h('h2', {}, 'Server email (SMTP)'),
    h('p', { class: 'muted small' }, 'Dipakai untuk link lupa password, notifikasi keamanan, dan balasan tiket.'),
    h('div', { class: 'grid2' }, field('Host', f.smtp_host), field('Port', f.smtp_port)),
    field('Keamanan koneksi', f.smtp_secure),
    h('div', { class: 'grid2' }, field('Username', f.smtp_user), field('Password', f.smtp_pass, 'Disimpan terenkripsi di server.')),
    h('div', { class: 'grid2' }, field('Email pengirim', f.smtp_from), field('Nama pengirim', f.smtp_from_name)),
    h('div', { class: 'admin-test' },
      field('Kirim email tes ke', testTo),
      h('button', { class: 'btn', type: 'button', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true;
        try { const r = await adminApi('POST', 'settings/test-mail', { to: testTo.value }); toast(`Email tes terkirim ke ${r.to}`, 'ok'); } catch (err) { toast(err.message, 'err', 8000); } finally { b.disabled = false; }
      } }, 'Kirim tes')),
    h('p', { class: 'muted small' }, 'Simpan dulu sebelum mengirim tes.')),
  h('section', { class: 'card settings-card' },
    h('h2', {}, 'Kontak bantuan'),
    h('p', { class: 'muted small' }, 'Tampil di halaman Bantuan untuk semua pengguna.'),
    h('div', { class: 'grid2' }, field('Email support', f.support_email), field('WhatsApp', f.support_whatsapp)),
    field('Jam layanan', f.support_hours),
    field('Email untuk notifikasi tiket baru', f.admin_notify_email, 'Tiket baru dan balasan pengguna dikirim ke alamat ini.')),
  h('div', { class: 'row end' }, save)));
}
