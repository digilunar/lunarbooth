// Admin: package orders and discount coupons.
import { h, toast, confirmBox } from '../ui.js';
import { adminApi } from '../cloud.js';

const rupiah = (n) => (n ? 'Rp' + Number(n).toLocaleString('id-ID') : 'Gratis');
const fmt = (t) => (t ? new Date(t).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const dateVal = (t) => (t ? new Date(t - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 10) : '');

export async function adminOrders(body) {
  let r;
  try { r = await adminApi('GET', 'orders'); } catch (err) { body.append(h('div', { class: 'note' }, err.message)); return; }
  const draw = () => {
    const paid = r.orders.filter((o) => o.status === 'paid');
    body.replaceChildren(...[
      !r.ready ? h('div', { class: 'note' }, 'Kunci pembayaran belum diisi. Isi di tab Pembayaran, kalau tidak pembelian online dimatikan.') : null,
      h('div', { class: 'admin-stats' },
        h('div', { class: 'card admin-stat' }, h('small', {}, 'Pesanan lunas'), h('b', {}, String(paid.length))),
        h('div', { class: 'card admin-stat' }, h('small', {}, 'Pemasukan'), h('b', {}, rupiah(paid.reduce((n, o) => n + o.amount, 0)))),
        h('div', { class: 'card admin-stat' }, h('small', {}, 'Menunggu bayar'), h('b', {}, String(r.orders.filter((o) => o.status === 'pending').length)))),
      r.orders.length ? h('div', { class: 'card adm-log' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Waktu', 'Pengguna', 'Paket', 'Total', 'Kupon', 'Status', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, r.orders.map((o) => h('tr', {},
          h('td', {}, fmt(o.createdAt)), h('td', {}, o.email), h('td', {}, o.plan), h('td', {}, rupiah(o.amount)), h('td', {}, o.coupon || '—'),
          h('td', {}, h('span', { class: `pill ${o.status === 'paid' ? 'ok' : o.status === 'failed' ? 'err' : 'warn'}` }, o.status === 'paid' ? 'Lunas' : o.status === 'failed' ? 'Gagal' : 'Menunggu')),
          h('td', {}, o.status !== 'paid' && h('button', { class: 'btn sm', type: 'button', title: 'Pakai kalau pembayaran sudah masuk tapi paket belum aktif', onclick: async () => {
            if (!(await confirmBox('Tandai lunas?', `Paket ${o.plan} untuk ${o.email} langsung diaktifkan. Pastikan uangnya sudah masuk.`, 'Tandai lunas'))) return;
            try { await adminApi('POST', `orders/${o.id}/paid`); r = await adminApi('GET', 'orders'); draw(); toast('Pesanan lunas, paket aktif', 'ok'); } catch (err) { toast(err.message, 'err'); }
          } }, 'Tandai lunas')))))))
        : h('p', { class: 'muted' }, 'Belum ada pesanan.'),
    ].filter(Boolean));
  };
  draw();
}

export async function adminCoupons(body) {
  let coupons, plans;
  try { [coupons, plans] = await Promise.all([adminApi('GET', 'coupons').then((x) => x.coupons), adminApi('GET', 'overview').then((x) => x.plans)]); } catch (err) { body.append(h('div', { class: 'note' }, err.message)); return; }
  const list = h('div', { class: 'admin-plans' });
  const drawAll = () => list.replaceChildren(...coupons.map(card));

  function card(c) {
    const v = c || { code: '', kind: 'percent', value: 10, planId: null, maxUses: 0, expiresAt: null, active: true, note: '' };
    const code = h('input', { class: 'input', value: v.code, placeholder: 'HEMAT10', style: 'text-transform:uppercase' });
    const kind = h('select', { class: 'input' }, h('option', { value: 'percent', selected: v.kind === 'percent' }, 'Persen (%)'), h('option', { value: 'fixed', selected: v.kind === 'fixed' }, 'Nominal (Rp)'));
    const value = h('input', { class: 'input', type: 'number', min: 1, value: v.value });
    const plan = h('select', { class: 'input' }, h('option', { value: '' }, 'Semua paket'), plans.map((p) => h('option', { value: p.id, selected: p.id === v.planId }, p.name)));
    const max = h('input', { class: 'input', type: 'number', min: 0, value: v.maxUses, placeholder: '0 = tanpa batas' });
    const exp = h('input', { class: 'input', type: 'date', value: dateVal(v.expiresAt) });
    const note = h('input', { class: 'input', value: v.note, placeholder: 'Catatan, misal: promo Desember' });
    const on = h('input', { type: 'checkbox', checked: v.active });
    const form = h('form', { class: 'card admin-plan', onsubmit: async (e) => {
      e.preventDefault();
      const payload = { code: code.value, kind: kind.value, value: Number(value.value), planId: plan.value ? Number(plan.value) : null, maxUses: Number(max.value) || 0, expiresAt: exp.value ? new Date(exp.value + 'T23:59:59').getTime() : null, active: on.checked, note: note.value };
      try {
        coupons = (c ? await adminApi('PUT', `coupons/${c.id}`, payload) : await adminApi('POST', 'coupons', payload)).coupons;
        toast('Kupon tersimpan', 'ok'); drawAll();
      } catch (err) { toast(err.message, 'err'); }
    } },
    h('div', { class: 'au-head' }, h('b', {}, c ? c.code : 'Kupon baru'), c && h('span', { class: 'muted small' }, `dipakai ${c.used}${c.maxUses ? ` dari ${c.maxUses}` : ''}×`)),
    h('div', { class: 'admin-plan-grid' },
      h('label', { class: 'field' }, h('span', {}, 'Kode'), code), h('label', { class: 'field' }, h('span', {}, 'Jenis'), kind), h('label', { class: 'field' }, h('span', {}, 'Nilai diskon'), value),
      h('label', { class: 'field' }, h('span', {}, 'Berlaku untuk'), plan), h('label', { class: 'field' }, h('span', {}, 'Batas pemakaian'), max), h('label', { class: 'field' }, h('span', {}, 'Berlaku sampai'), exp)),
    h('label', { class: 'field' }, h('span', {}, 'Catatan'), note),
    h('div', { class: 'au-foot' },
      h('label', { class: 'switch' }, on, h('i'), h('span', {}, 'Aktif')),
      h('div', { class: 'row gap-s' },
        c && h('button', { class: 'btn ghost danger-text', type: 'button', onclick: async () => {
          if (!(await confirmBox('Hapus kupon?', c.code, 'Hapus', true))) return;
          try { coupons = (await adminApi('DELETE', `coupons/${c.id}`)).coupons; drawAll(); } catch (err) { toast(err.message, 'err'); }
        } }, 'Hapus'),
        h('button', { class: 'btn primary', type: 'submit' }, 'Simpan'))));
    return form;
  }
  body.append(
    h('p', { class: 'muted admin-lead' }, 'Kode diskon untuk pembelian paket. Diskon 100% mengaktifkan paket tanpa pembayaran. Total setelah diskon sebaiknya 0 atau minimal Rp10.000 supaya diterima gateway.'),
    list,
    h('button', { class: 'btn', type: 'button', onclick: () => list.prepend(card(null)) }, '+ Kupon baru'));
  drawAll();
}

// ---------- connection to the digilunar.com store ----------
export async function adminPaySettings(body) {
  let s;
  try { s = await adminApi('GET', 'payment'); } catch (err) { body.append(h('div', { class: 'note' }, err.message)); return; }
  const url = h('input', { class: 'input', value: s.url, placeholder: 'https://digilunar.com', 'aria-label': 'Alamat toko' });
  const key = h('input', { class: 'input', value: s.apiKey, placeholder: 'pk_live_…', autocomplete: 'off', 'aria-label': 'API key' });
  const secret = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', placeholder: s.secretSet ? `Tersimpan (${s.secretHint}). Kosongkan untuk tetap memakainya` : 'sk_live_…', 'aria-label': 'Secret key' });
  const hook = h('input', { class: 'input', readonly: true, value: s.webhookUrl, 'aria-label': 'Webhook URL', onfocus: (e) => e.target.select() });
  const pid = h('input', { class: 'input', type: 'number', min: 1, placeholder: 'ID produk, misal 6', 'aria-label': 'ID produk uji' });
  const amt = h('input', { class: 'input', type: 'number', min: 1000, value: 10000, 'aria-label': 'Jumlah uji (Rp)' });
  body.append(h('section', { class: 'card pay-set' },
    h('div', { class: 'au-head' }, h('b', {}, 'Koneksi ke digilunar.com'), h('span', { class: `pill ${s.ready ? 'ok' : 'warn'}` }, s.ready ? 'Siap dipakai' : 'Belum lengkap')),
    h('p', { class: 'muted small' }, 'digilunar.com hanya dipakai untuk memproses pembayaran. Lunarbooth menerima kabar lunas atau gagal lewat webhook di bawah. Kunci diambil dari Admin › Integrasi di digilunar.com.'),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', {}, 'Alamat toko'), url),
      h('label', { class: 'field' }, h('span', {}, 'API key'), key)),
    h('label', { class: 'field' }, h('span', {}, 'Secret key'), secret),
    h('label', { class: 'field' }, h('span', {}, 'Webhook URL (isi ini di pengaturan integrasi digilunar.com)'),
      h('div', { class: 'row gap' }, hook, h('button', { class: 'btn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(s.webhookUrl); toast('Webhook URL disalin', 'ok'); } catch { hook.select(); } } }, 'Salin'))),
    h('div', { class: 'row end gap' }, s.source === 'env' && h('small', { class: 'muted' }, 'Saat ini memakai nilai dari file .env server. Simpan di sini untuk menggantinya.'),
      h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        try { await adminApi('PUT', 'payment', { url: url.value, apiKey: key.value, secret: secret.value }); toast('Pengaturan pembayaran tersimpan', 'ok'); body.replaceChildren(); adminPaySettings(body); } catch (err) { toast(err.message, 'err'); }
      } }, 'Simpan'))),
    h('section', { class: 'card pay-set' },
      h('b', {}, 'Tes checkout'),
      h('p', { class: 'muted small' }, 'Membuka halaman checkout digilunar.com untuk satu produk, tanpa membuat tagihan sampai dibayar. Kalau muncul "tidak boleh memesan produk", centang produknya di Admin › Integrasi › Atur produk yang boleh dipesan.'),
      h('div', { class: 'row gap wrap' }, pid, amt, h('button', { class: 'btn', type: 'button', onclick: async () => {
        try { const r = await adminApi('POST', 'payment/test', { productId: Number(pid.value), amount: Number(amt.value) }); window.open(r.url, '_blank', 'noopener'); } catch (err) { toast(err.message, 'err'); }
      } }, 'Buka checkout uji'))));
}
