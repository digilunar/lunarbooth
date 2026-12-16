import { h, $, toast, modal, qrSvg } from './ui.js';
import { platform } from './platform/index.js';
import { listEvents, getEvent, getSettings, saveSettings, applyUiTheme, UI_THEMES } from './store.js';
import { processQueue, isConnected, ensureEventFolder, driveSupported } from './drive.js';
import { eventSideNav } from './sidenav.js';
import { isLoggedIn, cloudUser, processCloudQueue, syncNow, eventAlbumLink, logout } from './cloud.js';
import { saveEvent } from './store.js';
import { renderDashboard } from './screens/dashboard.js';
import { renderEditor } from './screens/editor.js';
import { renderBooth } from './screens/booth.js';
import { renderEventDashboard } from './screens/gallery.js';
import { renderSettings } from './screens/settings.js';
import { renderDocs } from './screens/docs.js';
import { renderTemplates } from './screens/templates.js';
import { renderTemplateEditor } from './screens/templateEditor.js';
import { renderScreenEditor } from './screens/screenEditor.js';
import { renderLogin, renderReset, OFFLINE_KEY, canSkipLogin } from './screens/login.js';
import { renderSupport } from './screens/support.js';
import { renderPlans as renderPlansPage, renderPayResult } from './screens/plans.js';
import { storageWidget } from './storageWidget.js';
import { renderAdmin } from './screens/admin.js';

// [pattern, render, shell] — shell: 'home' (top bar only), 'event:<menu key>' (top bar + event sidebar), null (fullscreen booth)
const routes = [
  [/^#\/login$/, renderLogin, 'bare'],
  [/^#\/reset\/([A-Za-z0-9_-]+)$/, renderReset, 'bare'],
  [/^#\/docs(?:\/(\w+))?$/, renderDocs, 'home'],
  [/^#\/bantuan(?:\/(\d+))?$/, renderSupport, 'home'],
  [/^#\/paket$/, renderPlansPage, 'home'],
  [/^#\/paket\/selesai(?:\/(\d+))?$/, renderPayResult, 'home'],
  [/^#?\/?$/, renderDashboard, 'home'],
  [/^#\/event\/([^/]+)$/, renderEventDashboard, 'event:'],
  [/^#\/event\/([^/]+)\/(\w+)$/, renderEditor, 'event:*'],
  [/^#\/gallery\/([^/]+)$/, (main, id) => go(`#/event/${encodeURIComponent(id)}`), 'home'],
  [/^#\/screen\/([^/]+)$/, renderScreenEditor, 'event:layar'],
  [/^#\/booth\/(.+)$/, renderBooth, null],
  [/^#\/settings(?:\/(\w+))?$/, renderSettings, 'home'],
  [/^#\/templates$/, renderTemplates, 'home'],
  [/^#\/admin(?:\/(\w+))?(?:\/(\d+))?$/, (main, tab, id) => renderAdmin(main, tab || 'pengguna', id), 'home'],
  [/^#\/template\/(lib|event)\/(.+)$/, renderTemplateEditor, 'home'],
];

let cleanup = null;

export function go(hash) { location.hash = hash; }

/** App menu (top right), like an account menu: app-wide pages live here. */
function appMenu() {
  const wrap = h('div', { class: 'tb-menu' });
  const panel = h('div', { class: 'tb-pop', hidden: true },
    isLoggedIn()
      ? h('a', { href: '#/settings/akun', class: 'tb-acc' }, h('b', {}, cloudUser()?.name || 'Akun'), h('small', {}, cloudUser()?.email || ''))
      : h('a', { href: '#/settings/akun', class: 'tb-acc' }, h('b', {}, '🔑  Login akun Lunarbooth'), h('small', {}, 'Sinkron template & simpan foto di server')),
    isLoggedIn() && h('a', { href: '#', onclick: async (e) => { e.preventDefault(); try { const r = await syncNow(); toast(`Sinkron selesai: ${r.up} naik, ${r.down} turun`, 'ok'); } catch (err) { toast(err.message, 'err'); } } }, '⟳  Sinkron sekarang'),
    h('hr'),
    h('a', { href: '#/' }, '▦  Semua event'),
    h('a', { href: '#/templates' }, '🎨  Library template frame'),
    h('hr'),
    h('a', { href: '#/docs' }, '📖  Docs'),
    h('a', { href: '#/settings' }, '⚙  Pengaturan'),
    h('a', { href: '#/settings/kamera' }, '📷  Kamera'),
    h('a', { href: '#/settings/printer' }, '🖨  Printer'),
    driveSupported && h('a', { href: '#/settings/drive' }, '☁  Google Drive'),
    h('hr'),
    isLoggedIn() && h('a', { href: '#/settings/keamanan' }, '🔒  Keamanan akun'),
    isLoggedIn() && h('a', { href: '#/paket' }, '🎟  Paket & harga'),
    isLoggedIn() && h('a', { href: '#/bantuan' }, '💬  Bantuan & tiket'),
    cloudUser()?.role === 'admin' && h('a', { href: '#/admin' }, '🛡  Admin'),
    platform.caps.openFolder && h('a', { href: '#', onclick: (e) => { e.preventDefault(); platform.openPath(''); } }, '📂  Buka folder data'),
    isLoggedIn() && h('a', { href: '#', onclick: async (e) => { e.preventDefault(); await logout(); localStorage.removeItem(OFFLINE_KEY); location.hash = '#/login'; } }, '⎋  Logout'),
    h('hr'),
    h('div', { class: 'tb-pop-label' }, 'Tema tampilan'),
    h('div', { class: 'theme-seg' }, Object.entries(UI_THEMES).map(([k, label]) => h('button', {
      type: 'button', class: getSettings().uiTheme === k ? 'on' : '',
      onclick: (e) => { saveSettings({ uiTheme: k }); applyUiTheme(k); e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); },
    }, label))));
  panel.addEventListener('click', () => { panel.hidden = true; });
  const close = (e) => { if (!wrap.contains(e.target)) { panel.hidden = true; document.removeEventListener('click', close); } };
  wrap.append(h('button', { class: 'tb-user', type: 'button', onclick: () => { panel.hidden = !panel.hidden; if (!panel.hidden) setTimeout(() => document.addEventListener('click', close)); } },
    h('span', { class: 'tb-avatar' }, (cloudUser()?.name || 'L').slice(0, 1).toUpperCase()), h('span', { class: 'tb-user-name' }, cloudUser()?.name || 'Lunarbooth'), h('span', { class: 'tb-caret' }, '▾')), panel);
  return wrap;
}

function brand() {
  return h('a', { class: 'tb-brand', href: '#/' }, h('img', { class: 'logo-img', src: 'img/logo.svg', alt: '' }), h('span', { class: 'tb-brand-name' }, 'Lunar', h('b', {}, 'booth')));
}

export async function shareEvent(ev) {
  if (!isLoggedIn() && !isConnected()) return toast(driveSupported ? 'Login akun Lunarbooth (atau hubungkan Google Drive) untuk berbagi album online' : 'Login akun Lunarbooth agar foto disimpan di server dan bisa dibagikan lewat QR', 'warn');
  try {
    let d;
    if (isLoggedIn()) {
      if (!ev.cloud?.album) { ev.cloud = { ...(ev.cloud || {}), album: await eventAlbumLink(ev.id) }; await saveEvent(ev); }
      d = { link: ev.cloud.album };
    } else d = ev.drive?.link ? ev.drive : await ensureEventFolder(ev);
    const m = modal(h('div', { class: 'center col gap' }, h('h3', {}, 'Bagikan album event'), qrSvg(d.link, 240),
      h('p', { class: 'muted small' }, 'Siapa pun dengan link dapat melihat & mengunduh foto.'),
      h('div', { class: 'row gap center' },
        h('button', { class: 'btn', onclick: () => navigator.clipboard?.writeText(d.link).then(() => toast('Link disalin')) }, 'Salin link'),
        h('button', { class: 'btn primary', onclick: () => { platform.openExternal(d.link); m.close(); } }, 'Buka album'))));
  } catch (err) { toast(err.message, 'err'); }
}

function shell(kind, params) {
  const main = h('main', { class: 'main' });
  if (kind === 'bare') return { root: h('div', { class: 'app-bare' }, main), main };
  if (kind === 'home') {
    const top = h('header', { class: 'topbar' }, brand(), h('div', { class: 'tb-slot' }), appMenu());
    return { root: h('div', { class: 'app-home' }, top, main, storageWidget()), main };
  }
  // event shell: top bar (name, sync, share, preview) + LumaBooth-order sidebar
  const id = params[0];
  const active = kind === 'event:*' ? params[1] : kind.slice(6);
  const name = h('span', { class: 'tb-event' }, '…');
  const syncOn = driveSupported ? isConnected() : isLoggedIn();
  const sync = h('span', { class: `tb-sync ${syncOn ? 'on' : ''}`, title: driveSupported ? (syncOn ? 'Google Drive terhubung' : 'Google Drive belum terhubung') : (syncOn ? 'Foto disimpan di server Lunarbooth' : 'Belum login. Foto hanya di perangkat ini') }, '☁');
  let ev = null;
  getEvent(id).then((e) => { ev = e; name.textContent = e.name; }).catch(() => { name.textContent = id; });
  const top = h('header', { class: 'topbar' }, brand(), name, sync, h('div', { class: 'tb-slot' }),
    h('button', { class: 'tb-btn', type: 'button', title: 'Bagikan album', onclick: () => ev && shareEvent(ev) }, h('span', { class: 'tb-btn-ico' }, '⤴'), h('span', { class: 'tb-btn-label' }, 'Bagikan')),
    h('a', { class: 'tb-btn tb-start', title: 'Mulai booth', href: `#/booth/${encodeURIComponent(id)}` }, h('span', { class: 'tb-btn-ico' }, '▶'), h('span', { class: 'tb-btn-label' }, 'Mulai booth')),
    appMenu());
  return { root: h('div', { class: 'app-event' }, top, eventSideNav(id, active), main, storageWidget()), main };
}

applyUiTheme();

// Hosted web app: keep working without internet (app files stored by sw.js) and ask the browser
// not to clear the photos it keeps locally when the disk gets tight.
if (platform.kind === 'web' && location.protocol === 'https:' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('offline mode', err));
  navigator.storage?.persist?.().catch(() => {});
}

async function route() {
  try { await cleanup?.(); } catch { /* ignore */ }
  cleanup = null;
  document.querySelectorAll('.modal-back').forEach((m) => m.remove());
  const app = $('#app');
  app.innerHTML = '';
  const hash = location.hash || '#/';
  // login gate: the hosted web app always needs an account; native apps may choose offline mode
  const offline = canSkipLogin() && localStorage.getItem(OFFLINE_KEY) === '1';
  const publicPage = hash === '#/login' || hash.startsWith('#/reset/');
  if (!isLoggedIn() && !offline && !publicPage) return go('#/login');
  if (isLoggedIn() && hash === '#/login') return go('#/');
  for (const [re, fn, active] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    const params = m.slice(1).map((x) => (x === undefined ? undefined : decodeURIComponent(x)));
    try {
      if (active === null) {
        const stage = h('div', { class: 'stage' });
        app.append(stage);
        cleanup = await fn(stage, ...params);
      } else {
        const { root, main } = shell(active, params);
        app.append(root);
        cleanup = await fn(main, ...params);
      }
    } catch (err) {
      console.error(err);
      app.append(h('div', { class: 'empty' }, h('h2', {}, 'Terjadi kesalahan'), h('p', {}, err.message), h('a', { class: 'btn', href: '#/' }, 'Kembali')));
    }
    return;
  }
  go('#/');
}

window.addEventListener('hashchange', route);
window.addEventListener('online', () => {
  toast('Kembali online. Foto yang tertunda mulai diunggah.', 'ok');
  // catch up right away instead of waiting for the next round
  setTimeout(() => { uploadTick(); lastAuto = 0; syncTick(); }, 1500);
});
window.addEventListener('offline', () => toast('Sedang offline. Booth tetap jalan, foto diunggah saat internet kembali.', 'warn'));

// Background upload queue for every event (retries pending/failed uploads).
async function uploadTick() {
  try {
    const ids = (await listEvents()).map((e) => e.id);
    await processCloudQueue(ids);   // server = primary
    await processQueue(ids);        // Google Drive = backup
  } catch (err) { console.warn('upload queue', err); }
}
// Template & event sync with the Lunarbooth server
let lastAuto = 0;
async function syncTick() {
  const c = getSettings().cloud;
  if (!isLoggedIn() || !c.autoSync || !navigator.onLine || location.hash.startsWith('#/booth')) return;
  if (Date.now() - lastAuto < 4 * 60e3) return;
  lastAuto = Date.now();
  try { await syncNow(); } catch (err) { console.warn('sync', err.message); }
}
setInterval(syncTick, 60_000);
setTimeout(syncTick, 1500);
// coming back to the window (another device may have changed something)
window.addEventListener('focus', () => { if (Date.now() - lastAuto > 30e3) { lastAuto = 0; syncTick(); } });
// re-render list-style screens after a sync pulled new data (never interrupt an editor or the booth)
window.addEventListener('lb-synced', () => {
  const hash = location.hash || '#/';
  if (/^#?\/?$/.test(hash) || /^#\/event\/[^/]+$/.test(hash) || hash === '#/templates') route();
});
// package ended / storage full: tell the operator now and then, not on every upload round
let quotaToastAt = 0;
window.addEventListener('lb-quota', (e) => {
  if (Date.now() - quotaToastAt < 20 * 60e3 || location.hash.startsWith('#/booth')) return;
  quotaToastAt = Date.now();
  toast(e.detail + ' Lihat paket di Pengaturan › Akun.', 'warn', 8000);
});
setInterval(uploadTick, 45_000);
setTimeout(uploadTick, 4000);

route();
