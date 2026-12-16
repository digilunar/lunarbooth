// "Paket & harga": what each package includes, and which one this account is on.
import { h, toast, modal } from '../ui.js';
import { platform } from '../platform/index.js';
import { publicPlans, cloudUser, accountInfo, isLoggedIn, quoteOrder, createOrder, getOrder, listOrders } from '../cloud.js';

const rupiah = (n) => (n ? 'Rp' + Number(n).toLocaleString('id-ID') : 'Gratis');
const gb = (mb) => (mb >= 1024 ? `${+(mb / 1024).toFixed(1)} GB`.replace('.', ',') : `${mb} MB`);
const fmtDate = (t) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const period = (d) => (d % 365 === 0 ? `${d / 365} tahun` : d % 30 === 0 ? `${d / 30} bulan` : `${d} hari`);

const PENDING = 'lunarbooth.pendingOrder';
export const rememberOrder = (id) => localStorage.setItem(PENDING, JSON.stringify({ id, at: Date.now() }));
export const forgetOrder = () => localStorage.removeItem(PENDING);
export function pendingOrder() {
  try { const o = JSON.parse(localStorage.getItem(PENDING) || 'null'); return o && Date.now() - o.at < 3 * 3600e3 ? o : null; } catch { return null; }
}

/** Landing page after paying (#/paket/selesai[/id]): checks the order and leads back to the dashboard. */
export async function renderPayResult(main, idArg) {
  const id = Number(idArg) || pendingOrder()?.id;
  const box = h('div', { class: 'card pay-result' });
  main.append(h('div', { class: 'page-head' }, h('div', {}, h('a', { href: '#/', class: 'muted small' }, '← Dashboard'), h('h1', {}, 'Status pembayaran'))), box);
  const back = h('a', { class: 'btn primary', href: '#/' }, 'Kembali ke dashboard');
  if (!id) { box.append(h('p', { class: 'muted' }, 'Tidak ada pembayaran yang sedang diperiksa.'), h('div', { class: 'row gap' }, back, h('a', { class: 'btn', href: '#/paket' }, 'Lihat paket'))); return; }
  const show = (title, text, kind, extra) => box.replaceChildren(h('span', { class: `pill ${kind}` }, title), h('p', {}, text), h('div', { class: 'row gap' }, back, extra || ''));
  show('Memeriksa…', 'Menunggu konfirmasi pembayaran. Halaman ini menyala sendiri, jadi tidak perlu dimuat ulang.', 'warn');
  for (let n = 0; n < 120; n++) {
    try {
      const o = await getOrder(id);
      if (o.status === 'paid') { forgetOrder(); show('Pembayaran berhasil', `Paket ${o.plan} sudah aktif. Terima kasih!`, 'ok'); return; }
      if (o.status === 'failed') { forgetOrder(); show('Pembayaran gagal', 'Pembayaran tidak berhasil atau sudah kedaluwarsa. Tidak ada biaya yang dipakai. Silakan coba lagi.', 'err', h('a', { class: 'btn', href: '#/paket' }, 'Coba lagi')); return; }
    } catch { /* offline or server busy: keep trying */ }
    if (!document.body.contains(box)) return;
    await new Promise((r) => setTimeout(r, 5000));
  }
  show('Belum ada konfirmasi', 'Pembayaran belum tercatat. Kalau Anda sudah membayar, tunggu beberapa menit atau hubungi kami lewat Bantuan.', 'warn', h('a', { class: 'btn', href: '#/bantuan' }, 'Bantuan'));
}

/** Opens the payment page: a pre-opened tab on the web (popup blockers allow it), the system browser elsewhere. */
function openPay(url, pre) {
  if (platform.kind !== 'web') return platform.openExternal(url);
  if (pre && !pre.closed) pre.location.href = url;
  else if (!window.open(url, '_blank')) location.assign(url);
}

/** Waits until the order is paid (the store calls our server, we just ask our own server). */
function waitModal(order, again, done) {
  let stop = false, n = 0;
  const msg = h('p', { class: 'muted' }, 'Selesaikan pembayaran di halaman yang terbuka. Halaman ini menyala sendiri begitu pembayaran diterima.');
  const m = modal(h('div', { class: 'col gap' }, h('h3', {}, 'Menunggu pembayaran'), msg,
    h('div', { class: 'row end gap' },
      h('button', { class: 'btn ghost', type: 'button', onclick: () => again() }, 'Buka halaman pembayaran lagi'),
      h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Tutup'))), { onClose: () => { stop = true; } });
  (async () => {
    while (!stop && n++ < 180) {
      await new Promise((r) => setTimeout(r, 5000));
      if (stop) return;
      try {
        const o = await getOrder(order.id);
        if (o.status === 'paid') {
          stop = true; m.close(); forgetOrder(); done();
          const sm = modal(h('div', { class: 'col gap' }, h('h3', {}, 'Pembayaran berhasil'), h('p', { class: 'muted' }, 'Paket Anda sudah aktif. Terima kasih!'),
            h('div', { class: 'row end gap' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => sm.close() }, 'Tetap di sini'), h('a', { class: 'btn primary', href: '#/', onclick: () => sm.close() }, 'Kembali ke dashboard'))));
          return;
        }
        if (o.status === 'failed') { stop = true; m.close(); forgetOrder(); toast('Pembayaran tidak berhasil atau kedaluwarsa. Anda bisa mencoba lagi.', 'err'); done(); return; }
      } catch { /* keep trying */ }
    }
    if (!stop) msg.textContent = 'Belum ada pembayaran yang masuk. Kalau sudah membayar, buka lagi halaman Paket sebentar lagi.';
  })();
}

function buyModal(plan, done) {
  const code = h('input', { class: 'input', placeholder: 'Kode kupon (opsional)', 'aria-label': 'Kode kupon', autocomplete: 'off', style: 'text-transform:uppercase' });
  const sum = h('div', { class: 'buy-sum' });
  let amount = plan.price, coupon = '';
  const draw = (q) => {
    sum.replaceChildren(...[
      h('div', { class: 'row between' }, h('span', {}, `Paket ${plan.name} · ${period(plan.periodDays)}`), h('span', {}, rupiah(plan.price))),
      q && q.discount > 0 && h('div', { class: 'row between ok-text' }, h('span', {}, `Kupon ${q.coupon}`), h('span', {}, `− ${rupiah(q.discount)}`)),
      h('div', { class: 'row between buy-total' }, h('b', {}, 'Total'), h('b', {}, amount ? rupiah(amount) : 'Gratis'))].filter(Boolean));
  };
  draw();
  const apply = h('button', { class: 'btn', type: 'button', onclick: async () => {
    if (!code.value.trim()) { amount = plan.price; coupon = ''; draw(); return; }
    try { const q = await quoteOrder(plan.id, code.value.trim().toUpperCase()); amount = q.amount; coupon = q.coupon; draw(q); toast('Kupon dipakai', 'ok'); } catch (err) { amount = plan.price; coupon = ''; draw(); toast(err.message, 'err'); }
  } }, 'Pakai');
  const pay = h('button', { class: 'btn primary', type: 'button' }, 'Lanjut ke pembayaran');
  const m = modal(h('div', { class: 'col gap' }, h('h3', {}, 'Beli paket'),
    sum, h('div', { class: 'row gap' }, code, apply),
    h('p', { class: 'muted small' }, 'Pembayaran lewat halaman aman digilunar.com (virtual account, e-wallet, dan lainnya). Paket aktif otomatis setelah pembayaran diterima.'),
    h('div', { class: 'row end gap' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => m.close() }, 'Batal'), pay)));
  pay.onclick = async () => {
    pay.disabled = true;
    const pre = platform.kind === 'web' ? window.open('', '_blank') : null;
    try {
      if (code.value.trim() && !coupon) { const q = await quoteOrder(plan.id, code.value.trim().toUpperCase()); coupon = q.coupon; }
      const o = await createOrder(plan.id, coupon);
      m.close();
      if (!o.paid) rememberOrder(o.id);
      if (o.paid) { pre?.close(); toast('Paket aktif. Terima kasih!', 'ok'); done(); return; }
      openPay(o.checkoutUrl, pre);
      waitModal(o, () => openPay(o.checkoutUrl, null), done);
    } catch (err) { pre?.close(); toast(err.message, 'err'); pay.disabled = false; }
  };
}

export async function renderPlans(main) {
  main.classList.add('plans-page');
  main.append(h('div', { class: 'page-head' }, h('div', {}, h('a', { href: '#/', class: 'muted small' }, '← Beranda'), h('h1', {}, 'Paket & harga'))));
  const body = h('div', {}, h('p', { class: 'muted' }, 'Memuat paket…'));
  main.append(body);
  let data, acc = null, orders = [];
  try {
    [data, acc, orders] = await Promise.all([publicPlans(), isLoggedIn() && navigator.onLine ? accountInfo().catch(() => null) : null, isLoggedIn() && navigator.onLine ? listOrders().then((r) => r.orders).catch(() => []) : []]);
  } catch (err) { body.replaceChildren(h('div', { class: 'note' }, 'Paket gagal dimuat: ', err.message)); return; }

  const mine = acc?.plan?.id;
  const admin = cloudUser()?.role === 'admin';
  const rerender = () => { main.replaceChildren(); main.classList.remove('plans-page'); renderPlans(main); };
  const canPay = data.payments && isLoggedIn() && !admin;
  const card = (p) => {
    const current = mine === p.id;
    return h('article', { class: `card plan-card ${current ? 'current' : ''}` },
      h('div', { class: 'plan-head' }, h('h2', {}, p.name), current && h('span', { class: 'pill ok' }, acc.expired ? 'Berakhir' : 'Paket Anda')),
      h('div', { class: 'plan-price' }, h('b', {}, rupiah(p.price)), h('small', { class: 'muted' }, ` / ${period(p.periodDays)}`)),
      p.description && h('p', { class: 'muted' }, p.description),
      h('ul', { class: 'plan-feat' },
        h('li', {}, h('b', {}, gb(p.storageMb)), ' penyimpanan foto di server'),
        h('li', {}, h('b', {}, p.maxEvents ? `${p.maxEvents} event` : 'Event tanpa batas')),
        h('li', {}, h('b', {}, `${p.maxDevices} perangkat`), ' bisa login bersamaan'),
        h('li', {}, 'Galeri online dan QR untuk tamu'),
        h('li', {}, 'Foto di perangkat tetap tersimpan penuh')),
      current && acc.until && h('p', { class: 'small' }, acc.expired ? `Berakhir ${fmtDate(acc.until)}` : `Berlaku sampai ${fmtDate(acc.until)}`),
      canPay && p.canBuy && h('button', { class: `btn ${current ? '' : 'primary'} plan-buy`, type: 'button', onclick: () => buyModal(p, rerender) }, current ? 'Perpanjang' : 'Pilih paket'));
  };

  const keep = data.retention
    ? `Akun yang tidak dipakai ${data.retention.days} hari (sekitar ${Math.round(data.retention.days / 30)} bulan) kehilangan foto di server. Anda diingatkan lewat email 30, 14, 7, dan 1 hari sebelumnya. Masuk lagi membatalkan penghapusan. Akun dan event tetap ada.`
    : '';
  body.replaceChildren(
    h('p', { class: 'muted plans-lead' }, 'Semua paket memakai aplikasi yang sama. Bedanya ada di jumlah event, perangkat, dan penyimpanan server.'),
    admin ? h('p', { class: 'note' }, 'Anda masuk sebagai admin: tanpa batas paket. Atur paket di Admin › Paket.') : '',
    h('div', { class: 'plan-grid' }, data.plans.map(card)),
    orders.length ? h('section', { class: 'card plan-rules' }, h('h3', {}, 'Riwayat pesanan'),
      h('div', { class: 'ord-list' }, orders.map((o) => h('div', { class: 'ord-row' },
        h('span', {}, h('b', {}, o.plan), h('small', { class: 'muted' }, ` · ${new Date(o.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}${o.coupon ? ` · kupon ${o.coupon}` : ''}`)),
        h('span', {}, rupiah(o.amount), ' ', h('span', { class: `pill ${o.status === 'paid' ? 'ok' : o.status === 'failed' ? 'err' : 'warn'}` }, o.status === 'paid' ? 'Lunas' : o.status === 'failed' ? 'Gagal' : 'Menunggu bayar')))))) : '',
    h('section', { class: 'card plan-rules' },
      h('h3', {}, 'Aturan penting'),
      h('ul', {},
        h('li', {}, 'Foto selalu disimpan di perangkat dulu, lalu diunggah ke server. Kalau penyimpanan penuh atau paket berakhir, unggahan berhenti tapi booth tetap jalan.'),
        h('li', {}, 'Foto di server dikompres (WebP) supaya hemat tempat. Foto di perangkat tetap kualitas penuh.'),
        keep && h('li', {}, keep)),
      h('p', {}, h('a', { class: data.payments ? 'btn' : 'btn primary', href: '#/bantuan' }, data.payments ? 'Butuh bantuan atau paket khusus?' : 'Hubungi kami untuk upgrade atau perpanjang'))));
}
