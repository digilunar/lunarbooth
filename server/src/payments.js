// Package orders: checkout through the digilunar.com store (Duitku), coupons, webhook that activates the package.
import crypto from 'node:crypto';
import { config } from './config.js';
import { q, one } from './db.js';
import { now, randToken, HttpError, bad, readBody, readJson, rateLimit } from './util.js';
import { notify, mailBody, getSetting, setSetting } from './security.js';

const DAY = 864e5;
/** Store connection: saved on the admin page, with the .env values (PAYMENT_*) as fallback. */
export async function payConfig() {
  const url = (await getSetting('pay_url')) || config.payment.url;
  const apiKey = (await getSetting('pay_key')) || config.payment.apiKey;
  const secret = (await getSetting('pay_secret')) || config.payment.secret;
  return { url: String(url).replace(/\/$/, ''), apiKey, secret };
}
export const paymentReady = async () => { const c = await payConfig(); return !!(c.apiKey && c.secret); };

const log = (action, user, detail) => q('INSERT INTO admin_log (admin_id, admin_email, action, target_id, target_email, detail, created_at) VALUES (NULL, ?, ?, ?, ?, ?, ?)',
  ['sistem', action, user?.id ?? null, user?.email || '', String(detail).slice(0, 255), now()]);

// ---------- checkout URL (AES-256-CBC payload + HMAC, as the store's Developer Integration describes) ----------
export function checkoutUrl(P, { externalId, email, name, amount, productId }) {
  const json = JSON.stringify({ externalId, email, name, amount, items: [{ productId }], timestamp: now() });
  const key = crypto.createHash('sha256').update(P.secret).digest();
  const iv = crypto.randomBytes(16);
  const c = crypto.createCipheriv('aes-256-cbc', key, iv);
  const enc = Buffer.concat([c.update(json, 'utf8'), c.final()]);
  const payload = `${iv.toString('hex')}:${enc.toString('hex')}`;
  const signature = crypto.createHmac('sha256', P.secret).update(payload).digest('hex');
  const data = Buffer.from(JSON.stringify({ payload, signature, apiKey: P.apiKey })).toString('base64');
  return `${P.url}/checkout/remote?data=${encodeURIComponent(data)}`;
}

/** Checks the store's webhook signature: HMAC-SHA256 of "<timestamp>.<raw body>", at most 5 minutes old. */
export function verifyWebhook(raw, headers, secret) {
  const ts = String(headers['x-digilunar-timestamp'] || '');
  const sig = String(headers['x-digilunar-hmac'] || '');
  if (!secret || !ts || !sig) return false;
  if (!(Math.abs(now() - Number(ts)) <= 5 * 60e3)) return false;
  const want = 'sha256=' + crypto.createHmac('sha256', secret).update(`${ts}.${raw.toString('utf8')}`).digest('hex');
  const a = Buffer.from(want), b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- quote ----------
const couponOut = (c) => c && ({ id: c.id, code: c.code, kind: c.kind, value: Number(c.value), planId: c.plan_id, maxUses: Number(c.max_uses), used: Number(c.used), expiresAt: c.expires_at ? Number(c.expires_at) : null, active: !!c.active, note: c.note });

async function findPlan(planId) {
  const plan = await one('SELECT * FROM plans WHERE id = ? AND active = 1', [Number(planId)]);
  if (!plan) throw bad('Paket tidak ditemukan');
  if (!Number(plan.price) || !plan.product_id) throw bad('Paket ini belum bisa dibeli lewat aplikasi. Hubungi kami.');
  return plan;
}

export async function quote(planId, code) {
  const plan = await findPlan(planId);
  const list = Number(plan.price);
  let coupon = null, discount = 0;
  const c = String(code || '').trim().toUpperCase();
  if (c) {
    coupon = await one('SELECT * FROM coupons WHERE code = ?', [c]);
    if (!coupon || !coupon.active) throw bad('Kode kupon tidak valid');
    if (coupon.expires_at && Number(coupon.expires_at) < now()) throw bad('Kode kupon sudah kedaluwarsa');
    if (Number(coupon.max_uses) && Number(coupon.used) >= Number(coupon.max_uses)) throw bad('Kode kupon sudah habis dipakai');
    if (coupon.plan_id && coupon.plan_id !== plan.id) throw bad('Kupon ini tidak berlaku untuk paket yang dipilih');
    discount = coupon.kind === 'percent' ? Math.floor(list * Math.min(100, Number(coupon.value)) / 100) : Math.min(list, Number(coupon.value));
  }
  return { plan, coupon, list, discount, amount: Math.max(0, list - discount) };
}

// ---------- activation ----------
/** Marks the order paid (once) and gives the account its package. Returns false when it was already paid. */
export async function activateOrder(order, { reference = '', by = 'webhook' } = {}) {
  const r = await q("UPDATE orders SET status = 'paid', paid_at = ?, reference = ? WHERE id = ? AND status <> 'paid'", [now(), String(reference).slice(0, 120), order.id]);
  if (!r.affectedRows) return false;
  const user = order.user_id ? await one('SELECT * FROM users WHERE id = ?', [order.user_id]) : null;
  const plan = order.plan_id ? await one('SELECT * FROM plans WHERE id = ?', [order.plan_id]) : null;
  if (order.coupon_id) await q('UPDATE coupons SET used = used + 1 WHERE id = ?', [order.coupon_id]);
  if (user && plan) {
    const t = now();
    const base = user.plan_id === plan.id && user.plan_until && Number(user.plan_until) > t ? Number(user.plan_until) : t;
    const until = base + Number(plan.period_days) * DAY;
    await q('UPDATE users SET plan_id = ?, plan_until = ? WHERE id = ?', [plan.id, until, user.id]);
    notify(user.email, `Pembayaran paket ${plan.name} diterima`, mailBody({
      title: 'Pembayaran diterima',
      lines: [`Paket ${plan.name} sudah aktif sampai ${new Date(until).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}.`, `Nomor pesanan: ${order.external_id}`, 'Terima kasih sudah memakai Lunarbooth.'],
      button: { label: 'Buka Lunarbooth', url: config.publicUrl + '/' },
    }));
  }
  await log('payment', user || { email: order.email, id: order.user_id }, `${order.plan_name}, Rp${order.amount} (${by})`);
  return true;
}

const orderOut = (o) => ({ id: o.id, plan: o.plan_name, amount: Number(o.amount), listPrice: Number(o.list_price), coupon: o.coupon_code, status: o.status, externalId: o.external_id, createdAt: Number(o.created_at), paidAt: o.paid_at ? Number(o.paid_at) : null });

// ---------- signed-in user ----------
export async function paymentRoute(user, p, M, req, j) {
  if (p[0] === 'coupons' && p[1] === 'check' && M === 'POST') {
    rateLimit('coupon:' + user.id, 30, 15 * 60e3);
    const b = await readJson(req);
    const qt = await quote(b.planId, b.code);
    return j({ listPrice: qt.list, discount: qt.discount, amount: qt.amount, coupon: qt.coupon?.code || '' });
  }
  if (p[0] !== 'orders') return false;
  if (!p[1] && M === 'GET') return j({ orders: (await q('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 20', [user.id])).map(orderOut) });
  if (p[1] && !p[2] && M === 'GET') {
    const o = await one('SELECT * FROM orders WHERE id = ? AND user_id = ?', [Number(p[1]), user.id]);
    if (!o) throw new HttpError(404, 'Pesanan tidak ditemukan');
    return j(orderOut(o));
  }
  if (!p[1] && M === 'POST') {
    const cfg = await payConfig();
    if (!(cfg.apiKey && cfg.secret)) throw new HttpError(503, 'Pembayaran online belum diaktifkan. Hubungi kami untuk upgrade.');
    rateLimit('order:' + user.id, 12, 60 * 60e3);
    const b = await readJson(req);
    const qt = await quote(b.planId, b.coupon);
    const ext = `LB${Date.now().toString(36).toUpperCase()}${randToken(3).replace(/[-_]/g, 'x').toUpperCase()}`;
    const r = await q('INSERT INTO orders (user_id, email, plan_id, plan_name, external_id, list_price, amount, coupon_id, coupon_code, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [user.id, user.email, qt.plan.id, qt.plan.name, ext, qt.list, qt.amount, qt.coupon?.id ?? null, qt.coupon?.code || '', now()]);
    const order = await one('SELECT * FROM orders WHERE id = ?', [r.insertId]);
    // a coupon that makes the order free needs no payment
    if (qt.amount === 0) { await activateOrder(order, { by: 'kupon' }); return j({ ...orderOut(await one('SELECT * FROM orders WHERE id = ?', [order.id])), paid: true }); }
    return j({ ...orderOut(order), paid: false, checkoutUrl: checkoutUrl(cfg, { externalId: ext, email: user.email, name: user.name || user.email, amount: qt.amount, productId: Number(qt.plan.product_id) }) });
  }
  return false;
}

// ---------- webhook from digilunar.com ----------
export async function paymentWebhook(req, j) {
  const raw = await readBody(req, 256 * 1024);
  if (!verifyWebhook(raw, req.headers, (await payConfig()).secret)) throw new HttpError(401, 'Tanda tangan tidak valid');
  let d;
  try { d = JSON.parse(raw.toString('utf8')); } catch { throw bad('JSON tidak valid'); }
  const status = String(d.status || (d.event === 'order.completed' ? 'COMPLETED' : '')).toUpperCase();
  const order = await one('SELECT * FROM orders WHERE external_id = ?', [String(d.externalId || d.reference || '')]);
  if (!order) throw new HttpError(404, 'Pesanan tidak dikenal');
  // failed / expired / cancelled payment: the order can no longer be paid, the user starts a new one
  if (['FAILED', 'EXPIRED', 'CANCELLED', 'CANCELED'].includes(status)) {
    const r = await q("UPDATE orders SET status = 'failed', reference = ? WHERE id = ? AND status = 'pending'", [String(d.reference || d.orderId || '').slice(0, 120), order.id]);
    if (r.affectedRows) {
      await log('payment-failed', { email: order.email, id: order.user_id }, `${order.external_id}: ${status}`);
      notify(order.email, `Pembayaran paket ${order.plan_name} tidak berhasil`, mailBody({
        title: 'Pembayaran tidak berhasil',
        lines: [`Pembayaran paket ${order.plan_name} (${order.external_id}) gagal atau kedaluwarsa. Tidak ada paket yang berubah.`, 'Anda bisa mencoba lagi kapan saja dari halaman Paket.'],
        button: { label: 'Coba lagi', url: config.publicUrl + '/#/paket' },
      }));
    }
    return j({ ok: true, failed: true });
  }
  if (status !== 'COMPLETED') return j({ ok: true, ignored: true });
  if (order.status === 'paid') return j({ ok: true, duplicate: true });
  if (Number(d.amount) !== Number(order.amount)) {
    await log('payment-mismatch', { email: order.email, id: order.user_id }, `${order.external_id}: dibayar ${d.amount}, seharusnya ${order.amount}`);
    throw bad('Jumlah pembayaran tidak sesuai pesanan');
  }
  await activateOrder(order, { reference: String(d.reference || d.orderId || ''), by: 'webhook' });
  return j({ ok: true });
}

// ---------- admin ----------
function couponFields(b, cur = {}) {
  const code = String(b.code ?? cur.code ?? '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
  if (code.length < 3) throw bad('Kode kupon minimal 3 karakter (huruf, angka, - atau _)');
  const kind = (b.kind ?? cur.kind) === 'fixed' ? 'fixed' : 'percent';
  const value = Math.round(Number(b.value ?? cur.value));
  if (!(value >= 1) || (kind === 'percent' && value > 100)) throw bad(kind === 'percent' ? 'Diskon persen harus 1 sampai 100' : 'Nominal diskon harus lebih dari 0');
  return {
    code, kind, value,
    plan_id: (b.planId === undefined ? cur.plan_id : b.planId) ? Number(b.planId ?? cur.plan_id) : null,
    max_uses: Math.max(0, Math.round(Number(b.maxUses ?? cur.max_uses ?? 0)) || 0),
    expires_at: (b.expiresAt === undefined ? cur.expires_at : b.expiresAt) ? Number(b.expiresAt ?? cur.expires_at) : null,
    active: b.active === undefined ? (cur.active ?? 1) : (b.active ? 1 : 0),
    note: String(b.note ?? cur.note ?? '').slice(0, 190),
  };
}

const maskKey = (k) => (k ? `${k.slice(0, 8)}…${k.slice(-4)}` : '');

export async function paymentAdminRoute(me, p, M, req, j) {
  if (p[0] === 'payment') {
    const view = async () => {
      const c = await payConfig();
      const fromDb = !!(await getSetting('pay_secret'));
      return { url: c.url, apiKey: c.apiKey, secretSet: !!c.secret, secretHint: c.secret ? `…${c.secret.slice(-4)}` : '', ready: !!(c.apiKey && c.secret), source: fromDb ? 'admin' : 'env', webhookUrl: `${config.publicUrl}/api/payment/webhook` };
    };
    if (!p[1] && M === 'GET') return j(await view());
    if (!p[1] && M === 'PUT') {
      const b = await readJson(req);
      const url = String(b.url || '').trim().replace(/\/$/, '');
      if (!/^https:\/\/[^\s/]+(\/[^\s]*)?$/.test(url)) throw bad('Alamat toko harus diawali https://');
      const apiKey = String(b.apiKey || '').trim();
      if (apiKey.length < 8) throw bad('API key wajib diisi');
      await setSetting('pay_url', url);
      await setSetting('pay_key', apiKey);
      if (String(b.secret || '').trim()) await setSetting('pay_secret', String(b.secret).trim());
      if (!(await payConfig()).secret) throw bad('Secret key wajib diisi');
      await log('payment-settings', me, `${me.email} mengubah pengaturan pembayaran`);
      return j(await view());
    }
    // opens the store's checkout for one product so the admin can see whether the integration may order it (nothing is charged until paid)
    if (p[1] === 'test' && M === 'POST') {
      const b = await readJson(req);
      const c = await payConfig();
      if (!(c.apiKey && c.secret)) throw bad('Isi API key dan secret dulu');
      const productId = Math.round(Number(b.productId));
      if (!(productId >= 1)) throw bad('ID produk tidak valid');
      return j({ url: checkoutUrl(c, { externalId: `LBTEST${Date.now().toString(36).toUpperCase()}`, email: me.email, name: me.name || me.email, amount: Math.max(1000, Math.round(Number(b.amount)) || 10000), productId }) });
    }
    return false;
  }
  if (p[0] === 'orders' && !p[1] && M === 'GET') {
    return j({ ready: await paymentReady(), orders: (await q('SELECT * FROM orders ORDER BY id DESC LIMIT 200')).map((o) => ({ ...orderOut(o), email: o.email })) });
  }
  if (p[0] === 'orders' && p[1] && p[2] === 'paid' && M === 'POST') {
    const o = await one('SELECT * FROM orders WHERE id = ?', [Number(p[1])]);
    if (!o) throw new HttpError(404, 'Pesanan tidak ditemukan');
    const done = await activateOrder(o, { by: `manual: ${me.email}` });
    return j({ ok: true, already: !done });
  }
  if (p[0] === 'coupons') {
    if (!p[1] && M === 'GET') return j({ coupons: (await q('SELECT * FROM coupons ORDER BY id DESC')).map(couponOut) });
    if (!p[1] && M === 'POST') {
      const f = couponFields(await readJson(req));
      if (await one('SELECT id FROM coupons WHERE code = ?', [f.code])) throw new HttpError(409, 'Kode kupon sudah ada');
      await q('INSERT INTO coupons (code, kind, value, plan_id, max_uses, expires_at, active, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)', [f.code, f.kind, f.value, f.plan_id, f.max_uses, f.expires_at, f.active, f.note, now()]);
      return j({ coupons: (await q('SELECT * FROM coupons ORDER BY id DESC')).map(couponOut) });
    }
    if (p[1] && M === 'PUT') {
      const cur = await one('SELECT * FROM coupons WHERE id = ?', [Number(p[1])]);
      if (!cur) throw new HttpError(404, 'Kupon tidak ditemukan');
      const f = couponFields(await readJson(req), cur);
      if (f.code !== cur.code && (await one('SELECT id FROM coupons WHERE code = ?', [f.code]))) throw new HttpError(409, 'Kode kupon sudah ada');
      await q('UPDATE coupons SET code = ?, kind = ?, value = ?, plan_id = ?, max_uses = ?, expires_at = ?, active = ?, note = ? WHERE id = ?', [f.code, f.kind, f.value, f.plan_id, f.max_uses, f.expires_at, f.active, f.note, cur.id]);
      return j({ coupons: (await q('SELECT * FROM coupons ORDER BY id DESC')).map(couponOut) });
    }
    if (p[1] && M === 'DELETE') { await q('DELETE FROM coupons WHERE id = ?', [Number(p[1])]); return j({ coupons: (await q('SELECT * FROM coupons ORDER BY id DESC')).map(couponOut) }); }
  }
  return false;
}
