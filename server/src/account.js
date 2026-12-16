// Account security (password, reset by email, 2FA), support contact and tickets, admin mail settings.
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { q, one } from './db.js';
import { now, sha256, randToken, HttpError, bad, readJson, clientIp, rateLimit } from './util.js';
import {
  seal, unseal, newTotpSecret, verifyTotp, otpauthUri, newBackupCodes, useBackupCode,
  getSetting, setSetting, getSettings, SMTP_KEYS, SUPPORT_KEYS, mailReady, mailBody, sendMail, notify,
} from './security.js';

const appUrl = (hash = '') => `${config.publicUrl}/${hash ? '#/' + hash : ''}`;
const PASS_MIN = 8;
const checkPassword = (pw) => { if (String(pw || '').length < PASS_MIN) throw bad(`Password minimal ${PASS_MIN} karakter`); };

async function requirePassword(user, password) {
  rateLimit('pw:' + user.id, 10, 15 * 60e3);
  if (!(await bcrypt.compare(String(password || ''), user.pass_hash))) throw new HttpError(403, 'Password salah');
}

/** Login step two. Throws when the account has 2FA and no valid code (or backup code) was given. */
export async function checkSecondFactor(user, code) {
  if (!user.totp_secret) return;
  if (!String(code || '').trim()) throw new HttpError(401, 'Masukkan kode dari aplikasi authenticator.', { code: 'twofa_required' });
  if (verifyTotp(unseal(user.totp_secret), code)) return;
  const rest = useBackupCode(user.backup_codes, code);
  if (rest !== null) {
    await q('UPDATE users SET backup_codes = ? WHERE id = ?', [rest, user.id]);
    notify(user.email, 'Kode cadangan Lunarbooth dipakai', mailBody({
      title: 'Kode cadangan dipakai untuk masuk',
      lines: [`Seseorang masuk ke akun ${user.email} memakai kode cadangan. Sisa kode: ${JSON.parse(rest).length}.`, 'Kalau ini bukan Anda, segera ganti password.'],
    }));
    return;
  }
  throw new HttpError(401, 'Kode verifikasi salah atau sudah kedaluwarsa.', { code: 'twofa_invalid' });
}

// ---------- public: forgot / reset password ----------
export async function authExtraRoute(p, M, req, j) {
  if (p[1] === 'forgot' && M === 'POST') {
    rateLimit('forgot:' + clientIp(req), 5, 15 * 60e3);
    const { email } = await readJson(req);
    const mail = String(email || '').trim().toLowerCase();
    const ready = await mailReady();
    const user = mail && (await one('SELECT * FROM users WHERE email = ?', [mail]));
    if (user && ready && !user.disabled) {
      rateLimit('forgot-mail:' + mail, 3, 60 * 60e3);
      const token = randToken(32);
      await q('DELETE FROM user_tokens WHERE user_id = ? AND purpose = ?', [user.id, 'reset']);
      await q('INSERT INTO user_tokens (token_hash, user_id, purpose, expires_at) VALUES (?,?,?,?)', [sha256(token), user.id, 'reset', now() + 3600e3]);
      notify(user.email, 'Atur ulang password Lunarbooth', mailBody({
        title: 'Atur ulang password',
        lines: ['Ada permintaan untuk mengatur ulang password akun Lunarbooth Anda. Link ini berlaku 1 jam.', 'Kalau Anda tidak memintanya, abaikan email ini. Password Anda tidak berubah.'],
        button: { label: 'Buat password baru', url: appUrl('reset/' + token) },
      }));
    }
    // same answer whether or not the email exists
    return j({ ok: true, mailReady: ready });
  }
  if (p[1] === 'reset' && M === 'POST') {
    rateLimit('reset:' + clientIp(req), 10, 15 * 60e3);
    const { token, password } = await readJson(req);
    checkPassword(password);
    const t = await one('SELECT * FROM user_tokens WHERE token_hash = ? AND purpose = ?', [sha256(String(token || '')), 'reset']);
    if (!t || Number(t.expires_at) < now()) throw bad('Link sudah tidak berlaku. Minta link baru dari halaman masuk.');
    const user = await one('SELECT * FROM users WHERE id = ?', [t.user_id]);
    await q('UPDATE users SET pass_hash = ?, pass_changed_at = ? WHERE id = ?', [await bcrypt.hash(String(password), 11), now(), user.id]);
    await q('DELETE FROM user_tokens WHERE user_id = ? AND purpose = ?', [user.id, 'reset']);
    await q('DELETE FROM auth_tokens WHERE user_id = ?', [user.id]);
    notify(user.email, 'Password Lunarbooth diganti', mailBody({
      title: 'Password Anda sudah diganti',
      lines: ['Password akun Lunarbooth Anda baru saja diganti lewat link atur ulang. Semua perangkat sudah dikeluarkan; masuk lagi dengan password baru.', 'Kalau ini bukan Anda, hubungi tim Lunarbooth.'],
    }));
    return j({ ok: true, twofa: !!user.totp_secret });
  }
  return null;
}

// ---------- signed-in account: profile, password, 2FA ----------
export async function accountRoute(user, p, M, req, j) {
  if (p[1] === 'security' && M === 'GET') {
    return j({
      twofa: !!user.totp_secret,
      backupLeft: user.backup_codes ? JSON.parse(user.backup_codes).length : 0,
      passChangedAt: user.pass_changed_at ? Number(user.pass_changed_at) : null,
      mailReady: await mailReady(),
    });
  }
  if (p[1] === 'profile' && M === 'PUT') {
    const { name } = await readJson(req);
    const n = String(name || '').trim().slice(0, 120);
    if (!n) throw bad('Nama wajib diisi');
    await q('UPDATE users SET name = ? WHERE id = ?', [n, user.id]);
    return j({ user: { id: user.id, email: user.email, name: n, role: user.role } });
  }
  if (p[1] === 'password' && M === 'POST') {
    const { current, next } = await readJson(req);
    await requirePassword(user, current);
    checkPassword(next);
    if (String(next) === String(current)) throw bad('Password baru harus berbeda dari yang lama');
    await q('UPDATE users SET pass_hash = ?, pass_changed_at = ? WHERE id = ?', [await bcrypt.hash(String(next), 11), now(), user.id]);
    // other devices sign in again with the new password; this one stays signed in
    const r = await q('DELETE FROM auth_tokens WHERE user_id = ? AND token_hash <> ?', [user.id, user.tokenHash]);
    notify(user.email, 'Password Lunarbooth diganti', mailBody({
      title: 'Password Anda sudah diganti',
      lines: ['Password akun Lunarbooth Anda baru saja diganti dari pengaturan akun.', 'Kalau ini bukan Anda, segera atur ulang password dari halaman masuk dan hubungi tim Lunarbooth.'],
    }));
    return j({ ok: true, signedOut: r.affectedRows || 0 });
  }
  if (p[1] === '2fa') {
    if (p[2] === 'setup' && M === 'POST') {
      const { password } = await readJson(req);
      await requirePassword(user, password);
      if (user.totp_secret) throw bad('Verifikasi 2 langkah sudah aktif');
      const secret = newTotpSecret();
      await q('UPDATE users SET totp_pending = ? WHERE id = ?', [seal(secret), user.id]);
      return j({ secret, uri: otpauthUri(secret, user.email) });
    }
    if (p[2] === 'enable' && M === 'POST') {
      const { code } = await readJson(req);
      rateLimit('2fa:' + user.id, 10, 15 * 60e3);
      const secret = unseal(user.totp_pending);
      if (!secret) throw bad('Mulai pengaturan lagi dari awal');
      if (!verifyTotp(secret, code)) throw bad('Kode salah. Pastikan jam di HP sudah otomatis, lalu coba kode terbaru.');
      const { codes, stored } = newBackupCodes();
      await q('UPDATE users SET totp_secret = ?, totp_pending = NULL, backup_codes = ? WHERE id = ?', [seal(secret), stored, user.id]);
      notify(user.email, 'Verifikasi 2 langkah aktif', mailBody({
        title: 'Verifikasi 2 langkah sudah aktif',
        lines: ['Mulai sekarang, masuk ke Lunarbooth butuh password dan kode dari aplikasi authenticator di HP Anda.', 'Simpan kode cadangan di tempat aman. Kode itu dipakai kalau HP Anda hilang.'],
      }));
      return j({ codes });
    }
    if (p[2] === 'disable' && M === 'POST') {
      const { password, code } = await readJson(req);
      await requirePassword(user, password);
      await checkSecondFactor(user, code);
      await q('UPDATE users SET totp_secret = NULL, totp_pending = NULL, backup_codes = NULL WHERE id = ?', [user.id]);
      notify(user.email, 'Verifikasi 2 langkah dimatikan', mailBody({
        title: 'Verifikasi 2 langkah dimatikan',
        lines: ['Verifikasi 2 langkah untuk akun Lunarbooth Anda baru saja dimatikan. Sekarang masuk cukup dengan password.', 'Kalau ini bukan Anda, segera ganti password.'],
      }));
      return j({ ok: true });
    }
    if (p[2] === 'backup' && M === 'POST') {
      const { password } = await readJson(req);
      await requirePassword(user, password);
      if (!user.totp_secret) throw bad('Verifikasi 2 langkah belum aktif');
      const { codes, stored } = newBackupCodes();
      await q('UPDATE users SET backup_codes = ? WHERE id = ?', [stored, user.id]);
      return j({ codes });
    }
  }
  return null;
}

// ---------- support contact + tickets ----------
export const CATEGORIES = { akun: 'Akun & login', paket: 'Paket & pembayaran', cetak: 'Printer & cetak', kamera: 'Kamera & booth', lainnya: 'Lainnya' };
const STATUS = new Set(['open', 'answered', 'closed']);

const ticketOut = (t) => ({
  id: t.id, subject: t.subject, category: t.category, status: t.status,
  createdAt: Number(t.created_at), updatedAt: Number(t.updated_at),
  unread: !!t.unread, user: t.email ? { id: t.user_id, email: t.email, name: t.name } : undefined,
});

async function ticketDetail(t, staffView) {
  const msgs = await q(`SELECT m.*, u.name AS author_name FROM ticket_messages m LEFT JOIN users u ON u.id = m.author_id
    WHERE m.ticket_id = ? ORDER BY m.created_at, m.id`, [t.id]);
  await q(`UPDATE tickets SET ${staffView ? 'staff_seen' : 'user_seen'} = ? WHERE id = ?`, [now(), t.id]);
  return {
    ticket: ticketOut(t),
    messages: msgs.map((m) => ({ id: m.id, staff: !!m.staff, author: m.staff ? (staffView ? m.author_name || 'Tim' : 'Tim Lunarbooth') : m.author_name || '', body: m.body, createdAt: Number(m.created_at) })),
  };
}

const cleanBody = (b) => {
  const s = String(b || '').replace(/\r\n/g, '\n').trim();
  if (!s) throw bad('Pesan tidak boleh kosong');
  if (s.length > 8000) throw bad('Pesan terlalu panjang (maksimal 8000 karakter)');
  return s;
};
const staffInbox = async () => (await getSetting('admin_notify_email')) || (await getSetting('support_email'));

async function addMessage(t, author, staff, body) {
  await q('INSERT INTO ticket_messages (ticket_id, author_id, staff, body, created_at) VALUES (?,?,?,?,?)', [t.id, author.id, staff ? 1 : 0, body, now()]);
  const status = staff ? 'answered' : 'open';
  await q(`UPDATE tickets SET status = ?, updated_at = ?, ${staff ? 'staff_seen' : 'user_seen'} = ? WHERE id = ?`, [status, now(), now(), t.id]);
  const preview = body.length > 600 ? body.slice(0, 600) + '…' : body;
  if (staff) {
    const owner = await one('SELECT email FROM users WHERE id = ?', [t.user_id]);
    notify(owner?.email, `Balasan untuk tiket #${t.id}: ${t.subject}`, mailBody({
      title: `Tim Lunarbooth membalas tiket #${t.id}`, lines: [t.subject, preview], button: { label: 'Buka tiket', url: appUrl('bantuan/' + t.id) },
    }));
  } else {
    notify(await staffInbox(), `[Tiket #${t.id}] ${t.subject}`, mailBody({
      title: `Pesan baru di tiket #${t.id}`, lines: [`Dari: ${author.name || ''} <${author.email}>`, t.subject, preview], button: { label: 'Buka di admin', url: appUrl('admin/tiket/' + t.id) },
    }));
  }
}

export async function supportRoute(user, p, M, req, j) {
  if (p[0] === 'support' && M === 'GET') {
    const s = await getSettings(['support_email', 'support_whatsapp', 'support_hours']);
    return j({ email: s.support_email, whatsapp: s.support_whatsapp, hours: s.support_hours, categories: CATEGORIES });
  }
  if (p[0] !== 'tickets') return null;
  if (!p[1] && M === 'GET') {
    const rows = await q(`SELECT t.*, EXISTS(SELECT 1 FROM ticket_messages m WHERE m.ticket_id = t.id AND m.staff = 1 AND m.created_at > t.user_seen) AS unread
      FROM tickets t WHERE t.user_id = ? ORDER BY t.updated_at DESC LIMIT 200`, [user.id]);
    return j({ tickets: rows.map(ticketOut) });
  }
  if (!p[1] && M === 'POST') {
    rateLimit('ticket:' + user.id, 10, 60 * 60e3);
    const b = await readJson(req);
    const subject = String(b.subject || '').trim().slice(0, 160);
    if (!subject) throw bad('Judul wajib diisi');
    const body = cleanBody(b.body);
    const category = CATEGORIES[b.category] ? b.category : 'lainnya';
    const r = await q('INSERT INTO tickets (user_id, subject, category, status, created_at, updated_at) VALUES (?,?,?,?,?,?)', [user.id, subject, category, 'open', now(), now()]);
    const t = await one('SELECT * FROM tickets WHERE id = ?', [r.insertId]);
    await addMessage(t, user, false, body);
    return j(await ticketDetail(await one('SELECT * FROM tickets WHERE id = ?', [t.id]), false));
  }
  const t = await one('SELECT * FROM tickets WHERE id = ? AND user_id = ?', [Number(p[1]), user.id]);
  if (!t) throw new HttpError(404, 'Tiket tidak ditemukan');
  if (!p[2] && M === 'GET') return j(await ticketDetail(t, false));
  if (p[2] === 'messages' && M === 'POST') {
    rateLimit('ticket-msg:' + user.id, 60, 60 * 60e3);
    await addMessage(t, user, false, cleanBody((await readJson(req)).body));
    return j(await ticketDetail(await one('SELECT * FROM tickets WHERE id = ?', [t.id]), false));
  }
  if (p[2] === 'close' && M === 'POST') {
    await q('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?', ['closed', now(), t.id]);
    return j(await ticketDetail(await one('SELECT * FROM tickets WHERE id = ?', [t.id]), false));
  }
  return null;
}

// ---------- admin: tickets + server settings ----------
export async function adminExtraRoute(me, p, M, req, j) {
  if (p[0] === 'tickets') {
    if (!p[1] && M === 'GET') {
      const url = new URL(req.url, 'http://x');
      const st = url.searchParams.get('status');
      const rows = await q(`SELECT t.*, u.email, u.name, EXISTS(SELECT 1 FROM ticket_messages m WHERE m.ticket_id = t.id AND m.staff = 0 AND m.created_at > t.staff_seen) AS unread
        FROM tickets t JOIN users u ON u.id = t.user_id ${STATUS.has(st) ? 'WHERE t.status = ?' : ''} ORDER BY (t.status = 'open') DESC, t.updated_at DESC LIMIT 500`, STATUS.has(st) ? [st] : []);
      const counts = await q('SELECT status, COUNT(*) AS n FROM tickets GROUP BY status');
      return j({ tickets: rows.map(ticketOut), counts: Object.fromEntries(counts.map((c) => [c.status, Number(c.n)])) });
    }
    const t = await one('SELECT t.*, u.email, u.name FROM tickets t JOIN users u ON u.id = t.user_id WHERE t.id = ?', [Number(p[1])]);
    if (!t) throw new HttpError(404, 'Tiket tidak ditemukan');
    const reload = async () => one('SELECT t.*, u.email, u.name FROM tickets t JOIN users u ON u.id = t.user_id WHERE t.id = ?', [t.id]);
    if (!p[2] && M === 'GET') return j(await ticketDetail(t, true));
    if (p[2] === 'messages' && M === 'POST') {
      await addMessage(t, me, true, cleanBody((await readJson(req)).body));
      return j(await ticketDetail(await reload(), true));
    }
    if (p[2] === 'status' && M === 'POST') {
      const { status } = await readJson(req);
      if (!STATUS.has(status)) throw bad('Status tidak valid');
      await q('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?', [status, now(), t.id]);
      return j(await ticketDetail(await reload(), true));
    }
  }
  if (p[0] === 'settings') {
    const keys = [...SMTP_KEYS, ...SUPPORT_KEYS];
    if (!p[1] && M === 'GET') {
      const s = await getSettings(keys);
      return j({ ...s, smtp_pass: '', smtp_pass_set: !!s.smtp_pass });
    }
    if (!p[1] && M === 'PUT') {
      const b = await readJson(req);
      for (const k of keys) {
        if (b[k] === undefined) continue;
        if (k === 'smtp_pass' && b[k] === '') continue; // empty = keep the saved password
        const v = String(b[k] ?? '').trim().slice(0, 300);
        if (['smtp_from', 'support_email', 'admin_notify_email'].includes(k) && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw bad(`Alamat email tidak valid: ${v}`);
        if (k === 'smtp_port' && v && !/^\d{2,5}$/.test(v)) throw bad('Port SMTP tidak valid');
        await setSetting(k, v);
      }
      if (b.smtp_pass_clear) await setSetting('smtp_pass', '');
      const s = await getSettings(keys);
      return j({ ...s, smtp_pass: '', smtp_pass_set: !!s.smtp_pass });
    }
    if (p[1] === 'test-mail' && M === 'POST') {
      rateLimit('testmail:' + me.id, 10, 15 * 60e3);
      const { to } = await readJson(req);
      const addr = String(to || me.email).trim();
      try {
        await sendMail(addr, 'Tes email Lunarbooth', mailBody({ title: 'Email Lunarbooth sudah tersambung', lines: ['Kalau Anda membaca ini, pengaturan SMTP di halaman admin sudah benar.'] }));
      } catch (err) { throw bad('Email gagal dikirim: ' + err.message); }
      return j({ ok: true, to: addr });
    }
  }
  return null;
}
