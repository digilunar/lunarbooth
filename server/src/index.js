// Lunarbooth API — accounts, template/event sync, photo hosting and guest share pages.
// Runs behind nginx (proxy /api, /s, /a → 127.0.0.1:PORT). No framework: node:http + mysql2 + bcryptjs.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { q, one, migrate } from './db.js';
import { sessionPage, albumPage, notFoundPage } from './pages.js';
import { now, sha256, randToken, HttpError, bad, readBody, readJson, clientIp, rateLimit } from './util.js';
import { notify, mailBody, mailReady } from './security.js';
import { paymentRoute, paymentWebhook, paymentAdminRoute, paymentReady } from './payments.js';
import { getRetention, saveRetention, retentionOverview, runRetention, startRetention } from './retention.js';
import { checkSecondFactor, authExtraRoute, accountRoute, supportRoute, adminExtraRoute } from './account.js';

const KINDS = new Set(['template', 'event']);

// ---------- helpers ----------
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.json': 'application/json', '.cube': 'text/plain', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
const mimeOf = (name) => MIME[path.extname(name).toLowerCase()] || 'application/octet-stream';

/** Only plain file names: no paths, no dot-files. */
function safeName(name) {
  const n = String(name || '').normalize('NFC');
  if (!n || n.length > 160 || /[\\/\0]/.test(n) || n.startsWith('.') || n.includes('..')) throw bad('Nama file tidak valid');
  return n;
}
const itemDir = (itemId) => path.join(config.storage, 'items', String(itemId));
const sessionDir = (sessionId) => path.join(config.storage, 'sessions', String(sessionId));

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const payload = isBuf || typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': isBuf ? 'application/octet-stream' : typeof body === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(payload);
}

function cors(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Device-Id, X-Device-Name');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '86400');
}



// ---------- auth ----------
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 11);
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

async function issueToken(user, req, deviceId = null) {
  const token = randToken(32);
  await q('INSERT INTO auth_tokens (token_hash, user_id, device, device_id, created_at, last_used) VALUES (?,?,?,?,?,?)',
    [sha256(token), user.id, String(req.headers['user-agent'] || '').slice(0, 120), deviceId, now(), now()]);
  return token;
}

// ---------- packages: device and storage limits ----------
const MB = 1048576;
const plansById = async () => new Map((await q('SELECT * FROM plans')).map((p) => [p.id, p]));
const planOut = (p) => p && ({
  id: p.id, code: p.code, name: p.name, price: Number(p.price), periodDays: Number(p.period_days),
  maxDevices: Number(p.max_devices), storageMb: Number(p.storage_mb), maxEvents: Number(p.max_events) || 0, description: p.description || '', productId: p.product_id ? Number(p.product_id) : null, canBuy: !!(p.product_id && Number(p.price) > 0),
  active: !!p.active, sort: Number(p.sort),
});

/** What the account may use right now. Admins have no limits. */
async function entitlement(user) {
  const plan = user.plan_id ? await one('SELECT * FROM plans WHERE id = ?', [user.plan_id]) : null;
  const until = user.plan_until ? Number(user.plan_until) : null;
  return {
    unlimited: user.role === 'admin',
    plan,
    until,
    expired: user.role !== 'admin' && (!plan || (until !== null && until < now())),
    maxDevices: plan ? Number(plan.max_devices) : 1,
    maxEvents: plan ? Number(plan.max_events) || 0 : 0,
    maxBytes: (plan ? Number(plan.storage_mb) : 0) * MB,
  };
}

/** Device identity sent by the app; old app builds without the header fall back to their user agent. */
function deviceOf(req) {
  const key = String(req.headers['x-device-id'] || '').trim();
  const ua = String(req.headers['user-agent'] || '');
  return {
    key: /^[A-Za-z0-9_-]{8,64}$/.test(key) ? key : 'ua-' + sha256(ua).slice(0, 40),
    name: String(req.headers['x-device-name'] || '').trim().slice(0, 120) || ua.slice(0, 120) || 'Perangkat',
  };
}
const deviceList = async (userId) => (await q('SELECT id, name, first_seen, last_seen FROM devices WHERE user_id = ? ORDER BY last_seen DESC', [userId]))
  .map((d) => ({ id: d.id, name: d.name, firstSeen: Number(d.first_seen), lastSeen: Number(d.last_seen) }));

async function removeDevice(userId, deviceId) {
  await q('DELETE FROM auth_tokens WHERE user_id = ? AND device_id = ?', [userId, deviceId]);
  await q('DELETE FROM devices WHERE user_id = ? AND id = ?', [userId, deviceId]);
}

/** Registers this device on the account, or refuses when the package's device limit is reached. */
async function claimDevice(user, req, replaceId) {
  const { key, name } = deviceOf(req);
  const d = await one('SELECT * FROM devices WHERE user_id = ? AND device_key = ?', [user.id, key]);
  if (d) { await q('UPDATE devices SET last_seen = ?, name = ? WHERE id = ?', [now(), name, d.id]); return d.id; }
  if (replaceId) await removeDevice(user.id, Number(replaceId));
  const ent = await entitlement(user);
  if (!ent.unlimited) {
    const used = (await one('SELECT COUNT(*) AS n FROM devices WHERE user_id = ?', [user.id])).n;
    if (used >= ent.maxDevices) {
      throw new HttpError(403, `Paket ${ent.plan?.name || 'Anda'} bisa dipakai di ${ent.maxDevices} perangkat, dan semuanya sedang terpakai. Keluarkan salah satu perangkat untuk masuk di sini.`,
        { code: 'device_limit', max: ent.maxDevices, devices: await deviceList(user.id) });
    }
  }
  const r = await q('INSERT INTO devices (user_id, device_key, name, first_seen, last_seen) VALUES (?,?,?,?,?)', [user.id, key, name, now(), now()]);
  return r.insertId;
}

async function authUser(req) {
  const m = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  if (!m) throw new HttpError(401, 'Silakan login');
  const row = await one('SELECT t.token_hash, t.last_used, t.device_id, u.* FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?', [sha256(m[1].trim())]);
  if (!row) throw new HttpError(401, 'Sesi login berakhir, silakan login lagi');
  if (now() - row.last_used > config.tokenDays * 864e5) {
    await q('DELETE FROM auth_tokens WHERE token_hash = ?', [row.token_hash]);
    throw new HttpError(401, 'Sesi login berakhir, silakan login lagi');
  }
  if (row.disabled) {
    await q('DELETE FROM auth_tokens WHERE user_id = ?', [row.id]);
    throw new HttpError(401, 'Akun ini dinonaktifkan. Hubungi admin Lunarbooth.');
  }
  // tokens issued before device tracking: attach this device now (or sign out when the limit is reached)
  if (!row.device_id) {
    try { row.device_id = await claimDevice(row, req); } catch (err) {
      await q('DELETE FROM auth_tokens WHERE token_hash = ?', [row.token_hash]);
      throw new HttpError(401, err.message, err.extra);
    }
    await q('UPDATE auth_tokens SET device_id = ? WHERE token_hash = ?', [row.device_id, row.token_hash]);
  }
  if (now() - row.last_used > 3600e3) {
    await q('UPDATE auth_tokens SET last_used = ? WHERE token_hash = ?', [now(), row.token_hash]);
    await q('UPDATE devices SET last_seen = ? WHERE id = ?', [now(), row.device_id]);
  }
  row.tokenHash = row.token_hash;
  return row;
}

// ---------- storage accounting ----------
async function dirSize(dir) {
  return (await listFiles(dir)).reduce((n, f) => n + f.size, 0);
}
async function fileSize(file) {
  try { return (await fsp.stat(file)).size; } catch { return 0; }
}
const addUsage = (userId, delta) => delta && q('UPDATE users SET storage_bytes = GREATEST(0, storage_bytes + ?) WHERE id = ?', [delta, userId]);

/** Recounts an account's stored bytes from disk (admin tool, and once at start-up). */
async function recalcStorage(userId) {
  let total = 0;
  for (const s of await q('SELECT id FROM sessions WHERE user_id = ?', [userId])) total += await dirSize(sessionDir(s.id));
  for (const it of await q('SELECT id FROM items WHERE user_id = ?', [userId])) total += await dirSize(itemDir(it.id));
  await q('UPDATE users SET storage_bytes = ? WHERE id = ?', [total, userId]);
  return total;
}

/** Refuses an upload when the package has ended or the storage would go over its limit. */
async function checkUpload(user, req, replacing) {
  const ent = await entitlement(user);
  if (ent.unlimited) return;
  if (ent.expired) throw new HttpError(403, 'Paket Anda sudah berakhir, jadi foto baru belum bisa diunggah. Foto tetap tersimpan di perangkat ini.', { code: 'plan_expired' });
  const incoming = Number(req.headers['content-length']) || 0;
  if (Number(user.storage_bytes) - replacing + incoming > ent.maxBytes) {
    throw new HttpError(403, 'Penyimpanan server di paket Anda sudah penuh. Foto tetap tersimpan di perangkat ini.', { code: 'storage_full' });
  }
}

const countEvents = async (userId) => Number((await one("SELECT COUNT(*) AS n FROM items WHERE user_id = ? AND kind = 'event' AND deleted = 0 AND updated_at > 0", [userId])).n);

async function accountInfo(user) {
  const ent = await entitlement(user);
  return {
    plan: planOut(ent.plan),
    until: ent.until,
    expired: ent.expired,
    unlimited: ent.unlimited,
    storage: { used: Number(user.storage_bytes), max: ent.maxBytes },
    events: { used: await countEvents(user.id), max: ent.maxEvents },
    devices: { max: ent.maxDevices, list: (await deviceList(user.id)).map((d) => ({ ...d, current: d.id === user.device_id })) },
  };
}

async function register(req) {
  rateLimit('reg:' + clientIp(req), 10, 15 * 60e3);
  const { email, password, name } = await readJson(req);
  const mail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw bad('Email tidak valid');
  if (String(password || '').length < 8) throw bad('Password minimal 8 karakter');
  const count = (await one('SELECT COUNT(*) AS n FROM users')).n;
  // open sign-up (REGISTRATION=closed in .env turns it off; the first account can always register)
  if (count > 0 && config.registrationClosed) throw new HttpError(403, 'Pendaftaran sedang ditutup.');
  if (await one('SELECT id FROM users WHERE email = ?', [mail])) throw new HttpError(409, 'Email sudah terdaftar');
  const hash = await bcrypt.hash(String(password), 11);
  const r = await q('INSERT INTO users (email, name, pass_hash, role, created_at) VALUES (?,?,?,?,?)',
    [mail, String(name || '').trim().slice(0, 120) || mail.split('@')[0], hash, count === 0 ? 'admin' : 'user', now()]);
  // new accounts start on the trial package
  const trial = await one("SELECT * FROM plans WHERE code = 'trial' AND active = 1");
  if (trial) await q('UPDATE users SET plan_id = ?, plan_until = ? WHERE id = ?', [trial.id, now() + Number(trial.period_days) * 864e5, r.insertId]);
  const user = await one('SELECT * FROM users WHERE id = ?', [r.insertId]);
  return { token: await issueToken(user, req, await claimDevice(user, req)), user: publicUser(user) };
}

async function login(req) {
  const ip = clientIp(req);
  rateLimit('login:' + ip, 20, 15 * 60e3);
  const { email, password, replaceDevice, code } = await readJson(req);
  const mail = String(email || '').trim().toLowerCase();
  rateLimit('login-mail:' + mail, 10, 15 * 60e3);
  const user = await one('SELECT * FROM users WHERE email = ?', [mail]);
  // compare even when user is missing to keep timing similar
  const ok = await bcrypt.compare(String(password || ''), user?.pass_hash || DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Email atau password salah');
  if (user.disabled) throw new HttpError(403, 'Akun ini dinonaktifkan. Hubungi admin Lunarbooth.');
  await checkSecondFactor(user, code);
  return { token: await issueToken(user, req, await claimDevice(user, req, replaceDevice)), user: publicUser(user) };
}

// ---------- items (templates / events) ----------
async function getItem(user, kind, extId) {
  return one('SELECT * FROM items WHERE user_id = ? AND kind = ? AND ext_id = ?', [user.id, kind, extId]);
}
async function ensureItem(user, kind, extId, name = '') {
  let it = await getItem(user, kind, extId);
  if (!it) {
    await q('INSERT IGNORE INTO items (user_id, kind, ext_id, name, data, updated_at) VALUES (?,?,?,?,NULL,0)', [user.id, kind, extId, name.slice(0, 190)]);
    it = await getItem(user, kind, extId);
  }
  return it;
}
const itemOut = (it, withData = true) => ({
  kind: it.kind, id: it.ext_id, name: it.name, updatedAt: Number(it.updated_at), deleted: !!it.deleted,
  data: withData && it.data ? JSON.parse(it.data) : null,
});

async function sync(user, url) {
  const since = Number(url.searchParams.get('since') || 0);
  const rows = await q('SELECT * FROM items WHERE user_id = ? AND updated_at > ? ORDER BY updated_at', [user.id, since]);
  return { now: now(), items: rows.filter((r) => r.updated_at > 0).map((r) => itemOut(r)) };
}

/** Last-write-wins upsert. Returns the stored version (client adopts it if newer). */
async function putItem(user, kind, extId, req) {
  const body = await readJson(req);
  const updatedAt = Number(body.updatedAt) || now();
  const deleted = body.deleted ? 1 : 0;
  const data = deleted ? null : JSON.stringify(body.data ?? null);
  const name = String(body.name || body.data?.name || '').slice(0, 190);
  const it = await ensureItem(user, kind, extId, name);
  // a new (or restored) event counts against the package's event limit
  if (kind === 'event' && !deleted && (Number(it.updated_at) === 0 || it.deleted)) {
    const ent = await entitlement(user);
    if (!ent.unlimited && ent.maxEvents > 0 && (await countEvents(user.id)) >= ent.maxEvents) {
      throw new HttpError(403, `Paket ${ent.plan?.name || ''} dibatasi ${ent.maxEvents} event. Hapus event lama atau upgrade paket.`.replace('  ', ' '), { code: 'event_limit' });
    }
  }
  if (updatedAt >= Number(it.updated_at)) {
    await q('UPDATE items SET name = ?, data = ?, updated_at = ?, deleted = ? WHERE id = ?', [name || it.name, data, updatedAt, deleted, it.id]);
    if (deleted) { await addUsage(user.id, -(await dirSize(itemDir(it.id)))); await fsp.rm(itemDir(it.id), { recursive: true, force: true }); }
  }
  return { accepted: updatedAt >= Number(it.updated_at), item: itemOut(await getItem(user, kind, extId)) };
}

async function listFiles(dir) {
  try {
    const out = [];
    for (const name of await fsp.readdir(dir)) {
      const st = await fsp.stat(path.join(dir, name));
      if (st.isFile()) out.push({ name, size: st.size, mtime: st.mtimeMs });
    }
    return out;
  } catch (err) { if (err.code === 'ENOENT') return []; throw err; }
}

async function writeFile(dir, name, req, user) {
  const old = await fileSize(path.join(dir, name));
  await checkUpload(user, req, old);
  const buf = await readBody(req, config.maxFile);
  await fsp.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.${name}.${randToken(6)}.tmp`);
  await fsp.writeFile(tmp, buf);
  await fsp.rename(tmp, path.join(dir, name));
  await addUsage(user.id, buf.length - old);
  return { name, size: buf.length };
}

function streamFile(res, file, { download = false, cache = 'private, max-age=3600' } = {}) {
  return new Promise((resolve) => {
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { send(res, 404, { error: 'File tidak ditemukan' }); return resolve(); }
      res.writeHead(200, {
        'Content-Type': mimeOf(file), 'Content-Length': st.size, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff',
        ...(download ? { 'Content-Disposition': `attachment; filename="${path.basename(file).replace(/"/g, '')}"` } : {}),
      });
      fs.createReadStream(file).on('end', resolve).on('error', resolve).pipe(res);
    });
  });
}

// ---------- photo sessions ----------
async function putSession(user, eventId, sid, req) {
  const body = await readJson(req);
  const ev = await ensureItem(user, 'event', eventId, String(body.eventName || ''));
  let s = await one('SELECT * FROM sessions WHERE item_id = ? AND ext_id = ?', [ev.id, sid]);
  const meta = JSON.stringify({ time: body.time || now(), mode: body.mode || 'photo', main: body.main || '', files: body.files || [] });
  if (!s) {
    await q('INSERT INTO sessions (user_id, item_id, ext_id, token, meta, created_at) VALUES (?,?,?,?,?,?)', [user.id, ev.id, sid, randToken(12), meta, now()]);
    s = await one('SELECT * FROM sessions WHERE item_id = ? AND ext_id = ?', [ev.id, sid]);
  } else {
    await q('UPDATE sessions SET meta = ? WHERE id = ?', [meta, s.id]);
  }
  return { id: sid, link: `${config.publicUrl}/s/${s.token}` };
}
async function findSession(user, eventId, sid) {
  const s = await one('SELECT s.* FROM sessions s JOIN items i ON i.id = s.item_id WHERE s.user_id = ? AND i.kind = ? AND i.ext_id = ? AND s.ext_id = ?', [user.id, 'event', eventId, sid]);
  if (!s) throw new HttpError(404, 'Sesi belum terdaftar');
  return s;
}
async function deleteSession(user, eventId, sid) {
  const s = await findSession(user, eventId, sid);
  await q('DELETE FROM sessions WHERE id = ?', [s.id]);
  await addUsage(user.id, -(await dirSize(sessionDir(s.id))));
  await fsp.rm(sessionDir(s.id), { recursive: true, force: true });
  return { ok: true };
}
/** Photo sessions stored on the server for one event (any device of this account). */
async function listEventSessions(user, eventId) {
  const ev = await getItem(user, 'event', eventId);
  if (!ev) return { sessions: [] };
  const rows = await q('SELECT ext_id, token, meta, created_at FROM sessions WHERE item_id = ? ORDER BY created_at DESC LIMIT 1000', [ev.id]);
  return {
    sessions: rows.map((r) => {
      const m = JSON.parse(r.meta || '{}');
      return { id: r.ext_id, link: `${config.publicUrl}/s/${r.token}`, time: m.time || Number(r.created_at), mode: m.mode || 'photo', main: m.main || '', files: m.files || [] };
    }),
  };
}

async function eventAlbum(user, eventId) {
  const ev = await ensureItem(user, 'event', eventId);
  let token = ev.share_token;
  if (!token) { token = randToken(12); await q('UPDATE items SET share_token = ? WHERE id = ?', [token, ev.id]); }
  return { link: `${config.publicUrl}/a/${token}` };
}

// ---------- public guest pages ----------
async function publicSession(res, token, file) {
  const s = await one('SELECT s.*, i.name AS event_name FROM sessions s JOIN items i ON i.id = s.item_id WHERE s.token = ?', [token]);
  if (!s) return send(res, 404, notFoundPage());
  if (file) return streamFile(res, path.join(sessionDir(s.id), safeName(file)), { cache: 'public, max-age=86400', download: false });
  const meta = JSON.parse(s.meta || '{}');
  const files = (await listFiles(sessionDir(s.id))).map((f) => f.name);
  return send(res, 200, sessionPage({ eventName: s.event_name, meta, files, base: `/s/${token}` }), { 'Cache-Control': 'no-store' });
}
async function publicAlbum(res, token) {
  const ev = await one('SELECT * FROM items WHERE share_token = ? AND kind = ? AND deleted = 0', [token, 'event']);
  if (!ev) return send(res, 404, notFoundPage());
  const rows = await q('SELECT token, meta, created_at FROM sessions WHERE item_id = ? ORDER BY created_at DESC LIMIT 500', [ev.id]);
  const list = rows.map((r) => { const m = JSON.parse(r.meta || '{}'); return { token: r.token, main: m.main, time: m.time }; }).filter((r) => r.main);
  return send(res, 200, albumPage({ eventName: ev.name, sessions: list }), { 'Cache-Control': 'no-store' });
}

// ---------- admin ----------
const DAY = 864e5;
const int = (v, min, max, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };

async function adminUsers() {
  const plans = await plansById();
  const rows = await q(`SELECT u.*, (SELECT COUNT(*) FROM devices d WHERE d.user_id = u.id) AS device_count,
    (SELECT MAX(d.last_seen) FROM devices d WHERE d.user_id = u.id) AS last_seen,
    (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id) AS session_count
    FROM users u ORDER BY u.created_at DESC`);
  return rows.map((u) => {
    const plan = plans.get(u.plan_id);
    return {
      id: u.id, email: u.email, name: u.name, role: u.role, disabled: !!u.disabled, note: u.note || '', twofa: !!u.totp_secret,
      createdAt: Number(u.created_at), lastSeen: u.last_seen ? Number(u.last_seen) : null,
      planId: u.plan_id, planName: plan?.name || '', until: u.plan_until ? Number(u.plan_until) : null,
      expired: u.role !== 'admin' && (!plan || (u.plan_until && Number(u.plan_until) < now())),
      storageUsed: Number(u.storage_bytes), storageMax: (plan ? Number(plan.storage_mb) : 0) * MB,
      devices: Number(u.device_count), maxDevices: plan ? Number(plan.max_devices) : 1, sessions: Number(u.session_count),
    };
  });
}

function planFields(b, cur = {}) {
  const name = String(b.name ?? cur.name ?? '').trim().slice(0, 80);
  if (!name) throw bad('Nama paket wajib diisi');
  return {
    name,
    price: int(b.price, 0, 1e9, Number(cur.price) || 0),
    period_days: int(b.periodDays, 1, 3650, Number(cur.period_days) || 30),
    max_devices: int(b.maxDevices, 1, 1000, Number(cur.max_devices) || 1),
    storage_mb: int(b.storageMb, 1, 10 * 1024 * 1024, Number(cur.storage_mb) || 1024),
    active: b.active === undefined ? (cur.active ?? 1) : (b.active ? 1 : 0),
    sort: int(b.sort, -1000, 1000, Number(cur.sort) || 0),
    max_events: int(b.maxEvents, 0, 100000, Number(cur.max_events) || 0),
    description: String(b.description ?? cur.description ?? '').trim().slice(0, 255),
    product_id: (b.productId === undefined ? cur.product_id : b.productId) ? int(b.productId ?? cur.product_id, 1, 1e9, null) : null,
  };
}


// ---------- admin: user detail, photos, create / edit / delete ----------
const adminLog = (me, action, target, detail = '') =>
  q('INSERT INTO admin_log (admin_id, admin_email, action, target_id, target_email, detail, created_at) VALUES (?,?,?,?,?,?,?)',
    [me.id, me.email, action, target?.id ?? null, target?.email || '', String(detail).slice(0, 255), now()]);

const cleanEmail = (v) => {
  const mail = String(v || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) || mail.length > 190) throw bad('Email tidak valid');
  return mail;
};

/** One-time "set your password" link, valid for `hours`. Sends it by email when SMTP is ready; otherwise the admin gets the link. */
async function sendResetLink(user, { invite = false, hours = 24 } = {}) {
  const token = randToken(32);
  await q('DELETE FROM user_tokens WHERE user_id = ? AND purpose = ?', [user.id, 'reset']);
  await q('INSERT INTO user_tokens (token_hash, user_id, purpose, expires_at) VALUES (?,?,?,?)', [sha256(token), user.id, 'reset', now() + hours * 3600e3]);
  const url = `${config.publicUrl}/#/reset/${token}`;
  const mailed = await mailReady();
  if (mailed) {
    notify(user.email, invite ? 'Akun Lunarbooth Anda sudah dibuat' : 'Atur ulang password Lunarbooth', mailBody({
      title: invite ? 'Selamat datang di Lunarbooth' : 'Atur ulang password',
      lines: [invite ? 'Tim Lunarbooth membuatkan akun untuk Anda. Buat password lewat tombol di bawah untuk mulai masuk.' : 'Tim Lunarbooth mengirim link untuk mengatur ulang password akun Anda.', `Link berlaku ${hours} jam.`],
      button: { label: 'Buat password', url },
    }));
  }
  return { mailed, link: mailed ? null : url };
}

/** Deletes every photo session of an account (events and settings stay). */
async function purgeUserPhotos(userId) {
  const rows = await q('SELECT id FROM sessions WHERE user_id = ?', [userId]);
  for (const s of rows) await fsp.rm(sessionDir(s.id), { recursive: true, force: true });
  await q('DELETE FROM sessions WHERE user_id = ?', [userId]);
  await recalcStorage(userId);
  return { count: rows.length };
}

async function removeUserFiles(userId) {
  for (const s of await q('SELECT id FROM sessions WHERE user_id = ?', [userId])) await fsp.rm(sessionDir(s.id), { recursive: true, force: true });
  for (const it of await q('SELECT id FROM items WHERE user_id = ?', [userId])) await fsp.rm(itemDir(it.id), { recursive: true, force: true });
}

async function adminCreateUser(me, req) {
  const b = await readJson(req);
  const mail = cleanEmail(b.email);
  if (await one('SELECT id FROM users WHERE email = ?', [mail])) throw new HttpError(409, 'Email sudah terdaftar');
  const role = b.role === 'admin' ? 'admin' : 'user';
  let planId = null, until = null;
  if (role === 'user') {
    const plan = b.planId ? await one('SELECT * FROM plans WHERE id = ?', [Number(b.planId)]) : null;
    if (b.planId && !plan) throw bad('Paket tidak ditemukan');
    planId = plan?.id ?? null;
    if (plan) until = b.until ? Number(b.until) : now() + Number(plan.period_days) * DAY;
  }
  // nobody knows this password: the person sets their own through the link
  const hash = await bcrypt.hash(randToken(24), 11);
  const r = await q('INSERT INTO users (email, name, pass_hash, role, created_at, plan_id, plan_until, note) VALUES (?,?,?,?,?,?,?,?)',
    [mail, String(b.name || '').trim().slice(0, 120) || mail.split('@')[0], hash, role, now(), planId, until, String(b.note || '').slice(0, 255)]);
  const user = await one('SELECT * FROM users WHERE id = ?', [r.insertId]);
  await adminLog(me, 'create', user, role === 'admin' ? 'admin' : '');
  return { ...(await sendResetLink(user, { invite: true, hours: 72 })), users: await adminUsers() };
}

async function adminDeleteUser(me, u, req) {
  const b = await readJson(req);
  if (u.id === me.id) throw bad('Akun sendiri tidak bisa dihapus');
  if (String(b.confirmEmail || '').trim().toLowerCase() !== u.email) throw bad('Ketik email pengguna untuk mengonfirmasi');
  if (u.role === 'admin' && (await one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'")).n <= 1) throw bad('Admin terakhir tidak bisa dihapus');
  await removeUserFiles(u.id);
  await adminLog(me, 'delete', u, `${Number(u.storage_bytes)} byte foto ikut dihapus`);
  await q('DELETE FROM users WHERE id = ?', [u.id]);
  return { users: await adminUsers() };
}

/** Events of one account with how many server sessions and bytes each holds. */
async function adminUserDetail(me, u) {
  const events = await q("SELECT id, ext_id, name, updated_at FROM items WHERE user_id = ? AND kind = 'event' AND deleted = 0 ORDER BY updated_at DESC", [u.id]);
  const out = [];
  for (const it of events) {
    const sess = await q('SELECT id FROM sessions WHERE item_id = ?', [it.id]);
    let bytes = 0;
    for (const s of sess) bytes += await dirSize(sessionDir(s.id));
    out.push({ id: it.ext_id, name: it.name || it.ext_id, updatedAt: Number(it.updated_at), sessions: sess.length, bytes });
  }
  const tickets = (await one('SELECT COUNT(*) AS n FROM tickets WHERE user_id = ?', [u.id]))?.n || 0;
  return { events: out, tickets: Number(tickets) };
}

async function adminEventSessions(me, u, extId, url) {
  const it = await getItem(u, 'event', extId);
  if (!it) throw new HttpError(404, 'Event tidak ditemukan');
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
  const rows = await q('SELECT id, ext_id, meta, created_at FROM sessions WHERE item_id = ? ORDER BY created_at DESC LIMIT 41 OFFSET ?', [it.id, offset]);
  if (!offset) await adminLog(me, 'view', u, `Event "${(it.name || extId).slice(0, 80)}"`);
  return {
    more: rows.length > 40,
    sessions: rows.slice(0, 40).map((r) => {
      const m = JSON.parse(r.meta || '{}');
      return { id: r.ext_id, time: m.time || Number(r.created_at), mode: m.mode || 'photo', main: m.main || '', files: m.files || [] };
    }),
  };
}

async function adminSessionOf(u, sid) {
  const s = await one('SELECT * FROM sessions WHERE user_id = ? AND ext_id = ? ORDER BY id DESC LIMIT 1', [u.id, sid]);
  if (!s) throw new HttpError(404, 'Sesi tidak ditemukan');
  return s;
}

async function adminLogList() {
  return { log: (await q('SELECT * FROM admin_log ORDER BY id DESC LIMIT 200')).map((r) => ({
    id: r.id, admin: r.admin_email, action: r.action, target: r.target_email, detail: r.detail, at: Number(r.created_at),
  })) };
}
async function adminRoute(me, p, M, req, j, res) {
  if (me.role !== 'admin') throw new HttpError(403, 'Halaman ini khusus admin');
  if (await adminExtraRoute(me, p, M, req, j)) return;
  if (await paymentAdminRoute(me, p, M, req, j)) return;
  if (p[0] === 'overview' && M === 'GET') {
    let disk = null;
    try { const st = await fsp.statfs(config.storage); disk = { free: st.bavail * st.bsize, total: st.blocks * st.bsize }; } catch { /* not supported */ }
    return j({ plans: (await q('SELECT * FROM plans ORDER BY sort, id')).map(planOut), users: await adminUsers(), disk });
  }
  if (p[0] === 'plans' && !p[1] && M === 'POST') {
    const b = await readJson(req);
    const f = planFields(b);
    const code = (String(b.code || f.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'paket').slice(0, 30) + (b.code ? '' : '-' + randToken(3).toLowerCase());
    if (await one('SELECT id FROM plans WHERE code = ?', [code])) throw bad('Kode paket sudah dipakai');
    const r = await q('INSERT INTO plans (code, name, price, period_days, max_devices, storage_mb, max_events, description, product_id, active, sort, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [code, f.name, f.price, f.period_days, f.max_devices, f.storage_mb, f.max_events, f.description, f.product_id, f.active, f.sort, now()]);
    return j({ plan: planOut(await one('SELECT * FROM plans WHERE id = ?', [r.insertId])) });
  }
  if (p[0] === 'plans' && p[1] && M === 'PUT') {
    const cur = await one('SELECT * FROM plans WHERE id = ?', [Number(p[1])]);
    if (!cur) throw new HttpError(404, 'Paket tidak ditemukan');
    const f = planFields(await readJson(req), cur);
    await q('UPDATE plans SET name = ?, price = ?, period_days = ?, max_devices = ?, storage_mb = ?, max_events = ?, description = ?, product_id = ?, active = ?, sort = ? WHERE id = ?',
      [f.name, f.price, f.period_days, f.max_devices, f.storage_mb, f.max_events, f.description, f.product_id, f.active, f.sort, cur.id]);
    return j({ plan: planOut(await one('SELECT * FROM plans WHERE id = ?', [cur.id])) });
  }
  if (p[0] === 'users' && !p[1] && M === 'POST') return j(await adminCreateUser(me, req));
  if (p[0] === 'log' && M === 'GET') return j(await adminLogList());
  if (p[0] === 'retention' && M === 'GET') return j(await retentionOverview());
  if (p[0] === 'retention' && !p[1] && M === 'PUT') {
    const r = await saveRetention(await readJson(req));
    await adminLog(me, 'retention', null, r.enabled ? `aktif, ${r.days} hari` : 'dimatikan');
    return j(await retentionOverview());
  }
  if (p[0] === 'retention' && p[1] === 'run' && M === 'POST') { const r = await runRetention(purgeUserPhotos); return j({ ...r, ...(await retentionOverview()) }); }
  if (p[0] === 'users' && p[1]) {
    const u = await one('SELECT * FROM users WHERE id = ?', [Number(p[1])]);
    if (!u) throw new HttpError(404, 'Pengguna tidak ditemukan');
    if (!p[2] && M === 'DELETE') return j(await adminDeleteUser(me, u, req));
    if (p[2] === 'detail' && M === 'GET') return j(await adminUserDetail(me, u));
    if (p[2] === 'reset-link' && M === 'POST') { await adminLog(me, 'reset-link', u); return j(await sendResetLink(u, { hours: 24 })); }
    if (p[2] === 'events' && p[3] && p[4] === 'sessions' && M === 'GET') return j(await adminEventSessions(me, u, p[3], new URL(req.url, 'http://x')));
    if (p[2] === 'sessions' && p[3] && !p[4] && M === 'DELETE') {
      const s = await adminSessionOf(u, p[3]);
      await q('DELETE FROM sessions WHERE id = ?', [s.id]);
      await addUsage(u.id, -(await dirSize(sessionDir(s.id))));
      await fsp.rm(sessionDir(s.id), { recursive: true, force: true });
      await adminLog(me, 'delete-session', u, p[3]);
      return j({ ok: true });
    }
    if (p[2] === 'sessions' && p[3] && p[4] === 'files' && p[5]) {
      const s = await adminSessionOf(u, p[3]);
      const file = path.join(sessionDir(s.id), safeName(p[5]));
      if (M === 'GET') return streamFile(res, file, { cache: 'private, max-age=300' });
      if (M === 'DELETE') {
        await addUsage(u.id, -(await fileSize(file)));
        await fsp.rm(file, { force: true });
        const m = JSON.parse(s.meta || '{}');
        m.files = (m.files || []).filter((n) => n !== p[5]);
        if (m.main === p[5]) m.main = m.files[0] || '';
        await q('UPDATE sessions SET meta = ? WHERE id = ?', [JSON.stringify(m), s.id]);
        await adminLog(me, 'delete-photo', u, `${p[3]}/${p[5]}`);
        return j({ ok: true });
      }
    }
    if (!p[2] && M === 'PUT') {
      const b = await readJson(req);
      const self = u.id === me.id;
      let planId = u.plan_id, until = u.plan_until;
      if (b.planId !== undefined) {
        planId = b.planId ? Number(b.planId) : null;
        if (planId && !(await one('SELECT id FROM plans WHERE id = ?', [planId]))) throw bad('Paket tidak ditemukan');
      }
      if (b.until !== undefined) until = b.until ? Number(b.until) : null;
      if (b.extendDays) until = Math.max(Number(until) || 0, now()) + int(b.extendDays, 1, 3650, 30) * DAY;
      const role = b.role === undefined || self ? u.role : (b.role === 'admin' ? 'admin' : 'user');
      const disabled = b.disabled === undefined || self ? u.disabled : (b.disabled ? 1 : 0);
      const note = b.note === undefined ? u.note : String(b.note).slice(0, 255);
      let name = u.name, email = u.email;
      if (b.name !== undefined) name = String(b.name).trim().slice(0, 120) || u.name;
      if (b.email !== undefined && cleanEmail(b.email) !== u.email) {
        email = cleanEmail(b.email);
        if (await one('SELECT id FROM users WHERE email = ? AND id <> ?', [email, u.id])) throw new HttpError(409, 'Email sudah dipakai akun lain');
      }
      if (name !== u.name || email !== u.email) {
        await q('UPDATE users SET name = ?, email = ? WHERE id = ?', [name, email, u.id]);
        if (email !== u.email) await q('DELETE FROM auth_tokens WHERE user_id = ?', [u.id]);
        await adminLog(me, 'edit', u, email !== u.email ? `email -> ${email}` : 'nama');
      }
      // lost phone: admin turns 2FA off so the owner can sign in with the password and set it up again
      if (b.reset2fa) await q('UPDATE users SET totp_secret = NULL, totp_pending = NULL, backup_codes = NULL WHERE id = ?', [u.id]);
      await q('UPDATE users SET plan_id = ?, plan_until = ?, role = ?, disabled = ?, note = ? WHERE id = ?', [planId, until, role, disabled, note, u.id]);
      if (disabled) await q('DELETE FROM auth_tokens WHERE user_id = ?', [u.id]);
      await adminLog(me, b.reset2fa ? 'reset-2fa' : 'update', u, [b.planId !== undefined && 'paket', b.until !== undefined && 'masa berlaku', b.extendDays && `+${b.extendDays} hari`, b.role !== undefined && 'peran', b.disabled !== undefined && (disabled ? 'nonaktif' : 'aktif')].filter(Boolean).join(', '));
      return j({ users: await adminUsers() });
    }
    if (p[2] === 'devices' && !p[3] && M === 'GET') return j({ devices: await deviceList(u.id) });
    if (p[2] === 'devices' && p[3] && M === 'DELETE') { await removeDevice(u.id, Number(p[3])); return j({ devices: await deviceList(u.id) }); }
    if (p[2] === 'recalc' && M === 'POST') { await recalcStorage(u.id); return j({ users: await adminUsers() }); }
  }
  throw new HttpError(404, 'Endpoint tidak ditemukan');
}

// ---------- router ----------
async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const M = req.method;

  if (parts[0] === 's' && parts[1]) return publicSession(res, parts[1], parts[2] === 'f' ? parts[3] : null);
  if (parts[0] === 'a' && parts[1]) return publicAlbum(res, parts[1]);
  if (parts[0] !== 'api') return send(res, 404, notFoundPage());

  cors(req, res);
  if (M === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const p = parts.slice(1);
  const j = (o, s = 200) => (send(res, s, o), true);

  if (p[0] === 'health') return j({ ok: true, time: now() });
  // package list for the "Paket" page (no login needed)
  if (p[0] === 'plans' && !p[1] && M === 'GET') {
    const r = await getRetention();
    return j({ plans: (await q('SELECT * FROM plans WHERE active = 1 ORDER BY sort, id')).map(planOut), retention: r.enabled ? { days: r.days } : null, payments: await paymentReady() });
  }
  if (p[0] === 'payment' && p[1] === 'webhook' && M === 'POST') return paymentWebhook(req, j);
  if (p[0] === 'auth' && p[1] === 'register' && M === 'POST') return j(await register(req));
  if (p[0] === 'auth' && p[1] === 'login' && M === 'POST') return j(await login(req));
  if (p[0] === 'auth' && (await authExtraRoute(p, M, req, j))) return;

  const user = await authUser(req);
  if (p[0] === 'auth' && p[1] === 'logout' && M === 'POST') { await q('DELETE FROM auth_tokens WHERE token_hash = ?', [user.tokenHash]); return j({ ok: true }); }
  if (p[0] === 'me' && M === 'GET') return j({ user: publicUser(user), account: await accountInfo(user) });
  if (p[0] === 'devices' && p[1] && M === 'DELETE') { await removeDevice(user.id, Number(p[1])); return j({ ok: true }); }
  if (p[0] === 'admin') return adminRoute(user, p.slice(1), M, req, j, res);
  if (p[0] === 'account' && (await accountRoute(user, p, M, req, j))) return;
  if ((p[0] === 'orders' || p[0] === 'coupons') && (await paymentRoute(user, p, M, req, j))) return;
  if ((p[0] === 'support' || p[0] === 'tickets') && (await supportRoute(user, p, M, req, j))) return;
  if (p[0] === 'sync' && M === 'GET') return j(await sync(user, url));

  // /api/items/:kind/:id[/files[/:name]]
  if (p[0] === 'items' && KINDS.has(p[1]) && p[2]) {
    const [, kind, extId, sub, name] = p;
    if (extId.length > 190) throw bad('ID terlalu panjang');
    if (!sub && M === 'PUT') return j(await putItem(user, kind, extId, req));
    if (!sub && M === 'GET') { const it = await getItem(user, kind, extId); if (!it) throw new HttpError(404, 'Tidak ditemukan'); return j(itemOut(it)); }
    if (sub === 'files') {
      if (!name && M === 'GET') { const it = await getItem(user, kind, extId); return j({ files: it ? await listFiles(itemDir(it.id)) : [] }); }
      const fname = safeName(name);
      if (M === 'PUT') { const it = await ensureItem(user, kind, extId); return j(await writeFile(itemDir(it.id), fname, req, user)); }
      const it = await getItem(user, kind, extId);
      if (!it) throw new HttpError(404, 'Tidak ditemukan');
      if (M === 'GET') return streamFile(res, path.join(itemDir(it.id), fname));
      if (M === 'DELETE') { const f = path.join(itemDir(it.id), fname); await addUsage(user.id, -(await fileSize(f))); await fsp.rm(f, { force: true }); return j({ ok: true }); }
    }
  }

  // /api/events/:id/album  ·  /api/events/:id/sessions/:sid[/files/:name]
  if (p[0] === 'events' && p[1]) {
    const eventId = p[1];
    if (p[2] === 'album' && M === 'POST') return j(await eventAlbum(user, eventId));
    if (p[2] === 'sessions' && !p[3] && M === 'GET') return j(await listEventSessions(user, eventId));
    if (p[2] === 'sessions' && p[3]) {
      const sid = p[3];
      if (sid.length > 120) throw bad('ID sesi terlalu panjang');
      if (!p[4] && M === 'PUT') return j(await putSession(user, eventId, sid, req));
      if (!p[4] && M === 'DELETE') return j(await deleteSession(user, eventId, sid));
      if (p[4] === 'files' && p[5] && M === 'PUT') {
        const s = await findSession(user, eventId, sid);
        return j(await writeFile(sessionDir(s.id), safeName(p[5]), req, user));
      }
      if (p[4] === 'files' && p[5] && M === 'GET') {
        const s = await findSession(user, eventId, sid);
        return streamFile(res, path.join(sessionDir(s.id), safeName(p[5])));
      }
    }
  }
  throw new HttpError(404, 'Endpoint tidak ditemukan');
}

const server = http.createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error(new Date().toISOString(), req.method, req.url, err);
    if (!res.headersSent) send(res, status, { error: status >= 500 ? 'Kesalahan server' : err.message, ...(status < 500 && err.extra) });
    else res.end();
  }
});
server.requestTimeout = 10 * 60e3;

await fsp.mkdir(config.storage, { recursive: true });
await migrate();
// accounts from before packages existed start on the trial; stored bytes are recounted from disk
{
  const trial = await one("SELECT * FROM plans WHERE code = 'trial'");
  if (trial) await q('UPDATE users SET plan_id = ?, plan_until = ? WHERE plan_id IS NULL', [trial.id, now() + Number(trial.period_days) * DAY]);
  for (const u of await q('SELECT id FROM users')) await recalcStorage(u.id).catch((err) => console.error('recalc', u.id, err.message));
}
server.listen(config.port, config.host, () => console.log(`Lunarbooth API on http://${config.host}:${config.port}`));
startRetention(purgeUserPhotos);
