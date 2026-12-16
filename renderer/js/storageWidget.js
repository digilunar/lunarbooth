// Bottom-left card: online storage used by this account, and whether this device's photos are synced.
import { h } from './ui.js';
import { isLoggedIn, accountInfo, onCloudUploaded } from './cloud.js';
import { listEvents, listSessions } from './store.js';
import { fmtBytes, fmtDate, meter } from './screens/admin.js';

const DAY = 864e5;
/** "Paket Trial · sampai 13 Des 2026" */
function planLine(acc) {
  if (acc.unlimited) return 'Akun admin · tanpa batas paket';
  const name = acc.plan?.name || 'Belum ada paket';
  if (!acc.until) return `Paket ${name} · tanpa batas waktu`;
  return acc.expired ? `Paket ${name} · berakhir ${fmtDate(acc.until)}` : `Paket ${name} · sampai ${fmtDate(acc.until)}`;
}


let cache = null;      // last account info, shown instantly when a page re-renders
let cacheAt = 0;

/** Sessions on this device that are not on the server yet. */
async function pendingCount() {
  let n = 0;
  for (const ev of await listEvents()) {
    for (const s of await listSessions(ev.id)) if (!s.skipUpload && !(s.cloudLink && s.cloudFiles?.[s.print || s.gif])) n++;
  }
  return n;
}

/** Last known account info (null before the first load or when signed out). */
export const cachedAccount = () => cache;

/** Dashboard card: package name, expiry, storage and devices of this account. */
export function packageCard() {
  if (!isLoggedIn()) return null;
  const body = h('div', { class: 'pk-body' }, h('span', { class: 'muted small' }, 'Memuat paket…'));
  const card = h('section', { class: 'pack-card' }, body);
  const draw = (acc) => {
    const left = acc.until ? Math.ceil((acc.until - Date.now()) / DAY) : null;
    const tone = acc.expired ? 'err' : left !== null && left <= 7 ? 'warn' : 'ok';
    card.className = `pack-card ${tone}`;
    body.replaceChildren(
      h('div', { class: 'pk-main' },
        h('b', { class: 'pk-name' }, acc.unlimited ? 'Akun admin' : acc.plan?.name || 'Belum ada paket'),
        h('span', { class: 'pk-exp' }, acc.unlimited ? 'Tanpa batas paket' : !acc.until ? 'Tanpa batas waktu' : acc.expired ? `Berakhir ${fmtDate(acc.until)}` : `Berlaku sampai ${fmtDate(acc.until)}${left <= 14 ? ` · ${left} hari lagi` : ''}`)),
      !acc.unlimited && h('div', { class: 'pk-stat' }, h('small', { class: 'muted' }, 'Penyimpanan'), h('span', {}, `${fmtBytes(acc.storage.used)} dari ${fmtBytes(acc.storage.max)}`), meter(acc.storage.used, acc.storage.max)),
      !acc.unlimited && h('div', { class: 'pk-stat' }, h('small', { class: 'muted' }, 'Event'), h('span', {}, acc.events?.max ? `${acc.events.used} dari ${acc.events.max}` : `${acc.events?.used ?? 0} · tanpa batas`)),
      !acc.unlimited && h('div', { class: 'pk-stat' }, h('small', { class: 'muted' }, 'Perangkat'), h('span', {}, `${acc.devices.list.length} dari ${acc.devices.max}`)),
      h('div', { class: 'row gap-s' }, h('a', { class: 'btn sm', href: '#/paket' }, 'Lihat paket'), h('a', { class: 'btn sm ghost', href: '#/settings/akun' }, 'Kelola')));
  };
  if (cache) draw(cache);
  if (navigator.onLine) accountInfo().then((acc) => { cache = acc; cacheAt = Date.now(); draw(acc); }).catch(() => { if (!cache) card.remove(); });
  return card;
}

export function storageWidget() {
  if (!isLoggedIn()) return null;
  const bar = h('i');
  const pct = h('span', { class: 'sw-pct' });
  const amount = h('span', { class: 'sw-amount' });
  const status = h('span', { class: 'sw-status' });
  const plan = h('span', { class: 'sw-plan' });
  const el = h('a', { class: 'stor-widget', href: '#/settings/akun', 'aria-label': 'Penyimpanan online, buka pengaturan akun' },
    h('span', { class: 'sw-head' }, h('span', { class: 'sw-title' }, 'Penyimpanan online'), pct),
    h('span', { class: 'meter sw-meter', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar),
    plan, amount, status);

  async function draw(fetchNew) {
    if (fetchNew && navigator.onLine) {
      try { cache = await accountInfo(); cacheAt = Date.now(); } catch { /* keep the last known numbers */ }
    }
    const pending = await pendingCount().catch(() => 0);
    if (cache) plan.textContent = planLine(cache);
    if (!cache) {
      amount.textContent = navigator.onLine ? 'Memuat…' : 'Belum ada data';
    } else if (cache.unlimited) {
      amount.textContent = `${fmtBytes(cache.storage.used)} terpakai · tanpa batas`;
      pct.textContent = '';
      bar.style.width = '0%';
      el.querySelector('.sw-meter').hidden = true;
    } else {
      const p = cache.storage.max ? Math.min(100, Math.round((cache.storage.used / cache.storage.max) * 100)) : 100;
      pct.textContent = `${p}%`;
      bar.style.width = `${p}%`;
      const meter = el.querySelector('.sw-meter');
      meter.setAttribute('aria-valuenow', p);
      meter.classList.toggle('high', p >= 80 && p < 100);
      meter.classList.toggle('full', p >= 100);
      amount.textContent = `${fmtBytes(cache.storage.used)} dari ${fmtBytes(cache.storage.max)}`;
    }
    const full = cache && !cache.unlimited && cache.storage.used >= cache.storage.max;
    const expired = cache && cache.expired;
    const [tone, text] = !navigator.onLine ? ['warn', pending ? `Offline · ${pending} sesi menunggu diunggah` : 'Offline · foto disimpan di perangkat']
      : expired ? ['err', 'Paket berakhir · foto tidak disinkron']
        : full ? ['err', `Penuh · ${pending ? `${pending} sesi ` : 'foto baru '}tidak disinkron`]
          : pending ? ['busy', `Mengunggah ${pending} sesi…`]
            : ['ok', 'Semua foto sudah tersinkron'];
    status.className = `sw-status ${tone}`;
    status.textContent = text;
    el.title = full || expired ? 'Foto tetap tersimpan di perangkat ini. Kosongkan ruang atau perpanjang paket agar sinkron lagi.' : '';
  }

  draw(Date.now() - cacheAt > 60e3);
  const refresh = () => draw(true);
  const offUpload = onCloudUploaded(() => draw(Date.now() - cacheAt > 15e3));
  const net = () => draw(false);
  window.addEventListener('online', refresh);
  window.addEventListener('offline', net);
  window.addEventListener('lb-quota', refresh);
  const timer = setInterval(refresh, 90e3);
  // stop when the page that owns this widget is replaced
  const obs = new MutationObserver(() => {
    if (!el.isConnected) {
      clearInterval(timer); offUpload();
      window.removeEventListener('online', refresh); window.removeEventListener('offline', net); window.removeEventListener('lb-quota', refresh);
      obs.disconnect();
    }
  });
  setTimeout(() => obs.observe(document.getElementById('app') || document.body, { childList: true }), 0);
  return el;
}
