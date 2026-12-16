// Secrets at rest, TOTP (authenticator app 2FA), server settings and outgoing mail (SMTP).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { q, one } from './db.js';

// ---------- encryption key ----------
// SECRET_KEY in .env wins; otherwise a random key is created once in the storage folder (never served).
function loadKey() {
  if (process.env.SECRET_KEY) return crypto.createHash('sha256').update(process.env.SECRET_KEY).digest();
  const file = path.join(config.storage, '.secret-key');
  try { return Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64'); } catch { /* first run */ }
  const key = crypto.randomBytes(32);
  fs.mkdirSync(config.storage, { recursive: true });
  fs.writeFileSync(file, key.toString('base64'), { mode: 0o600 });
  return key;
}
let KEY = null;
const key = () => (KEY ||= loadKey());

export function seal(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), data.toString('base64')].join('.');
}
export function unseal(box) {
  if (!box) return '';
  const [v, iv, tag, data] = String(box).split('.');
  if (v !== 'v1') return '';
  const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
}

// ---------- TOTP (RFC 6238, 30 s, 6 digits, SHA-1: what authenticator apps expect) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret() {
  const bytes = crypto.randomBytes(20);
  let bits = '', out = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function base32Bytes(s) {
  let bits = '';
  for (const ch of s.replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(ch); if (v >= 0) bits += v.toString(2).padStart(5, '0'); }
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function hotp(secret, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac('sha1', base32Bytes(secret)).update(buf).digest();
  const o = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/** Accepts the current code and one step either side (phone clocks drift). */
export function verifyTotp(secret, code) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  const step = Math.floor(Date.now() / 30000);
  return [-1, 0, 1].some((d) => crypto.timingSafeEqual(Buffer.from(hotp(secret, step + d)), Buffer.from(c)));
}
export const otpauthUri = (secret, email) =>
  `otpauth://totp/${encodeURIComponent('Lunarbooth:' + email)}?secret=${secret}&issuer=Lunarbooth&algorithm=SHA1&digits=6&period=30`;

/** Ten one-time backup codes; only their hashes are stored. */
export function newBackupCodes() {
  const codes = Array.from({ length: 10 }, () => crypto.randomBytes(5).toString('hex').replace(/(.{5})/, '$1-'));
  return { codes, stored: JSON.stringify(codes.map((c) => sha(c))) };
}
const sha = (s) => crypto.createHash('sha256').update(String(s).toLowerCase().replace(/[\s-]/g, '')).digest('hex');
/** Returns the remaining stored list when the code matched, or null. */
export function useBackupCode(stored, code) {
  const list = JSON.parse(stored || '[]');
  const i = list.indexOf(sha(code));
  if (i < 0 || !String(code || '').trim()) return null;
  list.splice(i, 1);
  return JSON.stringify(list);
}

// ---------- server settings ----------
const SECRET_KEYS = new Set(['smtp_pass', 'pay_secret']);
export async function getSetting(k, d = '') {
  const r = await one('SELECT v FROM app_settings WHERE k = ?', [k]);
  if (!r || r.v === null) return d;
  return SECRET_KEYS.has(k) ? unseal(r.v) : r.v;
}
export async function setSetting(k, v) {
  const val = v === null || v === undefined ? null : SECRET_KEYS.has(k) ? seal(v) : String(v);
  await q('INSERT INTO app_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, val]);
}
export async function getSettings(keys) {
  const out = {};
  for (const k of keys) out[k] = await getSetting(k);
  return out;
}

// ---------- mail ----------
export const SMTP_KEYS = ['smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_pass', 'smtp_from', 'smtp_from_name'];
export const SUPPORT_KEYS = ['support_email', 'support_whatsapp', 'support_hours', 'admin_notify_email'];

export async function mailReady() {
  const s = await getSettings(['smtp_host', 'smtp_from']);
  return !!(s.smtp_host && s.smtp_from);
}

async function transport() {
  const s = await getSettings(SMTP_KEYS);
  if (!s.smtp_host || !s.smtp_from) throw new Error('SMTP belum diatur');
  const port = Number(s.smtp_port) || 587;
  return {
    s,
    t: nodemailer.createTransport({
      host: s.smtp_host, port,
      secure: s.smtp_secure === 'ssl' || (s.smtp_secure !== 'starttls' && port === 465),
      requireTLS: s.smtp_secure === 'starttls',
      auth: s.smtp_user ? { user: s.smtp_user, pass: s.smtp_pass } : undefined,
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
    }),
  };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Plain, readable mail: a heading, a few paragraphs, an optional button. */
export function mailBody({ title, lines = [], button, foot }) {
  const text = [title, '', ...lines, button ? `${button.label}: ${button.url}` : '', '', foot || 'Lunarbooth'].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f5f3ef;font-family:Segoe UI,Arial,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border-radius:14px;border:1px solid #e5e0d8">
<tr><td style="padding:22px 26px 6px;font-size:15px;font-weight:700;color:#be123c">Lunarbooth</td></tr>
<tr><td style="padding:6px 26px 4px;font-size:20px;font-weight:700">${esc(title)}</td></tr>
${lines.map((l) => `<tr><td style="padding:6px 26px;font-size:15px;line-height:1.55;white-space:pre-wrap">${esc(l)}</td></tr>`).join('')}
${button ? `<tr><td style="padding:14px 26px"><a href="${esc(button.url)}" style="display:inline-block;background:#be123c;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${esc(button.label)}</a></td></tr>` : ''}
<tr><td style="padding:14px 26px 22px;font-size:12px;color:#7a726a">${esc(foot || 'Email ini dikirim otomatis oleh Lunarbooth.')}</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}

export async function sendMail(to, subject, body) {
  const { s, t } = await transport();
  const from = s.smtp_from_name ? `"${s.smtp_from_name.replace(/"/g, '')}" <${s.smtp_from}>` : s.smtp_from;
  return t.sendMail({ from, to, subject, ...body });
}

/** Fire-and-forget notification: never fails the request that triggered it. */
export function notify(to, subject, body) {
  if (!to) return;
  mailReady().then((ok) => ok && sendMail(to, subject, body)).catch((err) => console.error('mail', subject, err.message));
}
