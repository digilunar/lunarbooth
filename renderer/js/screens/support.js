// Help page for every account: contact options, the user's tickets, and one ticket's conversation.
import { h, toast } from '../ui.js';
import { supportInfo, ticketApi } from '../cloud.js';

export const STATUS_LABEL = { open: ['warn', 'Menunggu balasan tim'], answered: ['ok', 'Sudah dibalas'], closed: ['off', 'Selesai'] };
export const STAFF_STATUS_LABEL = { open: ['warn', 'Perlu dibalas'], answered: ['ok', 'Sudah dibalas'], closed: ['off', 'Selesai'] };
export const when = (t) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Conversation bubbles; `mine` decides which side is "you". */
export function thread(messages, mineIsStaff) {
  return h('ol', { class: 'tk-thread', 'aria-label': 'Percakapan' }, messages.map((m) => h('li', { class: `tk-msg ${m.staff === mineIsStaff ? 'mine' : ''} ${m.staff ? 'staff' : ''}` },
    h('div', { class: 'tk-meta' }, h('b', {}, m.author || (m.staff ? 'Tim Lunarbooth' : 'Anda')), h('small', { class: 'muted' }, when(m.createdAt))),
    h('div', { class: 'tk-body' }, m.body))));
}

/** Reply box shared by the user and admin views. */
export function replyBox(onSend, placeholder = 'Tulis balasan…') {
  const ta = h('textarea', { class: 'input', rows: 4, required: true, placeholder, 'aria-label': 'Balasan' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Kirim');
  return h('form', { class: 'tk-reply', onsubmit: async (e) => {
    e.preventDefault();
    if (!ta.value.trim()) return;
    btn.disabled = true;
    try { await onSend(ta.value); ta.value = ''; } catch (err) { toast(err.message, 'err'); } finally { btn.disabled = false; }
  } }, ta, h('div', { class: 'row end' }, btn));
}

export async function renderSupport(main, ticketId) {
  main.classList.add('support-page');
  const head = h('div', { class: 'page-head' }, h('div', {},
    h('a', { href: ticketId ? '#/bantuan' : '#/', class: 'muted small' }, ticketId ? '← Semua tiket' : '← Semua event'),
    h('h1', {}, ticketId ? 'Tiket' : 'Bantuan')));
  main.append(head);
  if (ticketId) return renderTicket(main, Number(ticketId));

  let info = { categories: {} };
  try { info = await supportInfo(); } catch { /* contact block just stays minimal */ }
  const wa = String(info.whatsapp || '').replace(/\D/g, '').replace(/^0/, '62');

  const list = h('div', { class: 'tk-list' }, h('p', { class: 'muted small' }, 'Memuat tiket…'));
  const subject = h('input', { class: 'input', required: true, maxlength: 160, placeholder: 'Misal: hasil cetak terpotong di printer' });
  const category = h('select', { class: 'input' }, Object.entries(info.categories || {}).map(([k, v]) => h('option', { value: k, selected: k === 'lainnya' }, v)));
  const body = h('textarea', { class: 'input', rows: 6, required: true, placeholder: 'Ceritakan apa yang terjadi, langkah yang sudah dicoba, dan perangkat yang dipakai.' });
  const send = h('button', { class: 'btn primary', type: 'submit' }, 'Kirim tiket');
  const newForm = h('form', { class: 'card tk-new', onsubmit: async (e) => {
    e.preventDefault(); send.disabled = true;
    try {
      const r = await ticketApi('POST', '', { subject: subject.value, category: category.value, body: body.value });
      toast('Tiket terkirim. Balasan tim akan muncul di sini dan dikirim ke email Anda.', 'ok', 5000);
      location.hash = `#/bantuan/${r.ticket.id}`;
    } catch (err) { toast(err.message, 'err'); send.disabled = false; }
  } },
  h('h2', {}, 'Kirim pertanyaan'),
  h('label', { class: 'field' }, h('span', {}, 'Judul'), subject),
  Object.keys(info.categories || {}).length > 0 && h('label', { class: 'field' }, h('span', {}, 'Topik'), category),
  h('label', { class: 'field' }, h('span', {}, 'Pesan'), body),
  h('div', { class: 'row end' }, send));

  const contacts = [
    wa && h('a', { class: 'tk-contact', href: `https://wa.me/${wa}`, target: '_blank', rel: 'noopener' }, h('b', {}, 'WhatsApp'), h('span', {}, '+' + wa)),
    info.email && h('a', { class: 'tk-contact', href: `mailto:${info.email}` }, h('b', {}, 'Email'), h('span', {}, info.email)),
  ].filter(Boolean);

  main.append(h('div', { class: 'support-grid' },
    h('div', { class: 'col gap' },
      h('section', { class: 'card tk-help' },
        h('h2', {}, 'Ada kendala saat acara?'),
        h('p', { class: 'muted small' }, 'Balasan muncul di sini dan dikirim ke email.', info.hours ? ` Jam layanan: ${info.hours}.` : ''),
        contacts.length > 0 && h('div', { class: 'tk-contacts' }, contacts),
        contacts.length > 0 && h('p', { class: 'muted small' }, 'Masalah mendesak saat acara: hubungi lewat WhatsApp.')),
      newForm),
    h('section', { class: 'card tk-mine' }, h('h2', {}, 'Tiket Anda'), list)));

  try {
    const { tickets } = await ticketApi('GET');
    list.replaceChildren(...(tickets.length ? tickets.map((t) => {
      const [tone, label] = STATUS_LABEL[t.status];
      return h('a', { class: `tk-row ${t.unread ? 'unread' : ''}`, href: `#/bantuan/${t.id}` },
        h('div', { class: 'tk-row-main' }, h('b', {}, t.subject), h('small', { class: 'muted' }, `#${t.id} · ${info.categories?.[t.category] || t.category} · ${when(t.updatedAt)}`)),
        h('div', { class: 'tk-row-side' }, t.unread && h('span', { class: 'tk-dot', title: 'Ada balasan baru' }, 'Baru'), h('span', { class: `pill ${tone}` }, label)));
    }) : [h('p', { class: 'muted small' }, 'Belum ada tiket.')]));
  } catch (err) { list.replaceChildren(h('p', { class: 'muted small' }, 'Tiket belum bisa dimuat: ', err.message)); }
}

async function renderTicket(main, id) {
  const box = h('div', { class: 'card tk-view' }, h('p', { class: 'muted small' }, 'Memuat…'));
  main.append(box);
  const draw = ({ ticket: t, messages }) => {
    const [tone, label] = STATUS_LABEL[t.status];
    main.querySelector('.page-head h1').textContent = `Tiket #${t.id}`;
    box.replaceChildren(...[
      h('div', { class: 'au-head' }, h('h2', {}, t.subject), h('span', { class: `pill ${tone}` }, label)),
      thread(messages, false),
      t.status === 'closed'
        ? h('p', { class: 'muted small' }, 'Tiket ini sudah selesai. Kirim balasan untuk membukanya lagi.')
        : null,
      replyBox(async (text) => { draw(await ticketApi('POST', `${t.id}/messages`, { body: text })); toast('Balasan terkirim', 'ok'); }),
      t.status !== 'closed' && h('div', { class: 'row end' },
        h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => { try { draw(await ticketApi('POST', `${t.id}/close`)); toast('Tiket ditandai selesai', 'ok'); } catch (err) { toast(err.message, 'err'); } } }, 'Masalah sudah beres, tutup tiket')),
    ].filter(Boolean));
  };
  try { draw(await ticketApi('GET', String(id))); } catch (err) { box.replaceChildren(h('p', {}, err.message), h('a', { class: 'btn', href: '#/bantuan' }, 'Kembali')); }
}
