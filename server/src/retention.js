// Inactive accounts: warn by email, then delete the photos stored on the server.
// "Inactive" = no device of the account has used Lunarbooth (signed in or synced) for N days.
// Only photo sessions are deleted. Account, events and design settings stay.
import { config } from './config.js';
import { q, one } from './db.js';
import { now } from './util.js';
import { getSetting, setSetting, mailReady, mailBody, sendMail } from './security.js';

const DAY = 864e5;
const WARN_BEFORE = [30, 14, 7, 1]; // days before deletion
const dateId = (t) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

export async function getRetention() {
  const days = Math.min(730, Math.max(30, Number(await getSetting('retention_days', '90')) || 90));
  return { enabled: (await getSetting('retention_enabled', '0')) === '1', days };
}
export async function saveRetention(b) {
  const days = Math.round(Number(b.days));
  if (!(days >= 30 && days <= 730)) { const e = new Error('Batas tidak aktif harus 30 sampai 730 hari'); e.status = 400; throw e; }
  await setSetting('retention_enabled', b.enabled ? '1' : '0');
  await setSetting('retention_days', String(days));
  return getRetention();
}

const thresholds = (days) => [...new Set(WARN_BEFORE.map((d) => days - d).filter((d) => d > 0))].sort((a, b) => a - b);

async function candidates() {
  return q(`SELECT u.id, u.email, u.name, u.storage_bytes, u.inactive_stage, u.inactive_warned_at,
      GREATEST(u.created_at, COALESCE((SELECT MAX(d.last_seen) FROM devices d WHERE d.user_id = u.id), 0)) AS last_active,
      (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id) AS sess
    FROM users u WHERE u.role = 'user'`);
}

/** Users whose photos are on the way out, for the admin page. */
export async function retentionOverview() {
  const cfg = await getRetention();
  const th = thresholds(cfg.days);
  const t = now();
  const list = (await candidates()).filter((u) => Number(u.sess) > 0).map((u) => {
    const idle = Math.floor((t - Number(u.last_active)) / DAY);
    return { id: u.id, email: u.email, name: u.name, idleDays: idle, deleteOn: Number(u.last_active) + cfg.days * DAY, warned: Number(u.inactive_stage) > 0, bytes: Number(u.storage_bytes), inWarning: idle >= (th[0] ?? cfg.days) };
  }).filter((u) => u.inWarning).sort((a, b) => b.idleDays - a.idleDays).slice(0, 50);
  return { ...cfg, mailReady: await mailReady(), users: list };
}

/** One pass: warn, then purge. `purge(userId)` deletes the photo sessions and returns { count, bytes }. */
export async function runRetention(purge) {
  const cfg = await getRetention();
  if (!cfg.enabled) return { warned: 0, purged: 0 };
  const th = thresholds(cfg.days);
  const ready = await mailReady();
  const t = now();
  let warned = 0, purged = 0;
  for (const u of await candidates()) {
    const idle = (t - Number(u.last_active)) / DAY;
    const stage = th.filter((d) => idle >= d).length + (idle >= cfg.days ? 1 : 0);
    if (!Number(u.sess)) { if (u.inactive_stage) await q('UPDATE users SET inactive_stage = 0, inactive_warned_at = NULL WHERE id = ?', [u.id]); continue; }
    if (stage === 0) { if (u.inactive_stage) await q('UPDATE users SET inactive_stage = 0, inactive_warned_at = NULL WHERE id = ?', [u.id]); continue; }
    const warnedStage = Number(u.inactive_stage);
    const lastWarnStage = th.length; // stage reached when the final warning is due
    // purge: due, and the user had at least a full day since the final warning
    if (idle >= cfg.days && warnedStage >= lastWarnStage && u.inactive_warned_at && t - Number(u.inactive_warned_at) >= DAY) {
      const r = await purge(u.id);
      await q('UPDATE users SET inactive_stage = 0, inactive_warned_at = NULL WHERE id = ?', [u.id]);
      await q('INSERT INTO admin_log (admin_id, admin_email, action, target_id, target_email, detail, created_at) VALUES (NULL, ?, ?, ?, ?, ?, ?)',
        ['sistem', 'auto-purge', u.id, u.email, `${r.count} sesi foto dihapus (tidak aktif ${Math.floor(idle)} hari)`, t]);
      if (ready) sendMail(u.email, 'Foto Lunarbooth Anda sudah dihapus dari server', mailBody({
        title: 'Foto di server sudah dihapus',
        lines: [`Akun Lunarbooth Anda tidak dipakai selama ${Math.floor(idle)} hari, jadi foto event yang tersimpan di server sudah dihapus sesuai kebijakan.`, 'Akun, event, dan pengaturan desain tetap ada. Foto yang masih ada di perangkat Anda tidak terpengaruh.'],
        button: { label: 'Masuk ke Lunarbooth', url: config.publicUrl + '/' },
      })).catch(() => {});
      purged++;
      continue;
    }
    // warn: a new stage was reached and mail works; the stage is only recorded once the email went out
    const target = Math.min(stage, lastWarnStage);
    if (target > warnedStage && ready) {
      const deadline = Math.max(Number(u.last_active) + cfg.days * DAY, t + DAY);
      try {
        await sendMail(u.email, 'Masuk lagi agar foto Lunarbooth Anda tidak dihapus', mailBody({
          title: 'Foto Anda akan dihapus dari server',
          lines: [`Akun ${u.email} belum dipakai ${Math.floor(idle)} hari. Foto event Anda di server Lunarbooth akan dihapus pada ${dateId(deadline)}.`, 'Masuk ke Lunarbooth sebelum tanggal itu untuk membatalkan penghapusan. Foto yang ada di perangkat Anda tidak terpengaruh.'],
          button: { label: 'Masuk sekarang', url: config.publicUrl + '/' },
        }));
        await q('UPDATE users SET inactive_stage = ?, inactive_warned_at = ? WHERE id = ?', [target, t, u.id]);
        warned++;
      } catch (err) { console.error('retention mail', u.id, err.message); }
    }
  }
  return { warned, purged };
}

export function startRetention(purge) {
  const tick = () => runRetention(purge).catch((err) => console.error('retention', err.message));
  setTimeout(tick, 60e3);
  setInterval(tick, 6 * 3600e3);
}
