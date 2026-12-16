// Lunarbooth cloud client: login, photo hosting (primary share target), template & event sync.
// Offline-first: everything still works locally; the cloud catches up when online and logged in.
import { platform } from './platform/index.js';
import {
  getSettings, saveSettings, listEvents, getEvent, writeEventRaw, deleteEvent, listSessions, patchSession,
  tombstones, setTombstone, SUBDIRS,
} from './store.js';
import { listTemplates, writeTemplateRaw, deleteTemplate, LIB, libBase } from './templates.js';

const fs = platform.fs;
export const DEFAULT_URL = '';

const isLocalHost = /^(localhost|127\.0\.0\.1|\[::1\])$/i;

export function cloudUrl() {
  const u = getSettings().cloud.url;
  if (u) return u.replace(/\/$/, '');
  // when the web app itself is self-hosted, talk to its own origin
  if (/^https?:$/.test(location.protocol) && !isLocalHost.test(location.hostname)) return location.origin;
  return DEFAULT_URL;
}
export const isLoggedIn = () => !!getSettings().cloud.token;
export const cloudUser = () => getSettings().cloud.user;

export class CloudError extends Error { constructor(status, msg, data = {}) { super(msg); this.status = status; this.code = data.code || ''; this.data = data; } }

/** Stable id for this browser / app install; the server counts devices per package with it. */
export function deviceId() {
  let id = localStorage.getItem('lb-device-id');
  if (!id) {
    id = (crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')).replace(/[^A-Za-z0-9_-]/g, '');
    localStorage.setItem('lb-device-id', id);
  }
  return id;
}
export function deviceName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : /iPad|Macintosh.*Mobile|iPhone/.test(ua) ? (/iPhone/.test(ua) ? 'iPhone' : 'iPad') : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Perangkat';
  const app = platform.kind === 'web' ? (/Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser') : 'Aplikasi Lunarbooth';
  return `${app} · ${os}`;
}

async function api(method, path, { json, body, raw = false, auth = true } = {}) {
  const headers = { 'X-Device-Id': deviceId(), 'X-Device-Name': deviceName() };
  if (auth) headers.Authorization = `Bearer ${getSettings().cloud.token}`;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  let res;
  try { res = await fetch(cloudUrl() + path, { method, headers, body }); }
  catch { throw new CloudError(0, 'Tidak bisa terhubung ke server Lunarbooth'); }
  if (raw && res.ok) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth) saveSettings({ cloud: { token: '', user: null } });
    throw new CloudError(res.status, data.error || `Server error ${res.status}`, data);
  }
  return data;
}
const enc = encodeURIComponent;

// ---------- account ----------
export async function login(email, password, replaceDevice, code) {
  const r = await api('POST', '/api/auth/login', { json: { email, password, replaceDevice, code }, auth: false });
  saveSettings({ cloud: { token: r.token, user: r.user, lastSync: 0 } });
  return r.user;
}
export async function register(email, password, name) {
  const r = await api('POST', '/api/auth/register', { json: { email, password, name }, auth: false });
  saveSettings({ cloud: { token: r.token, user: r.user, lastSync: 0 } });
  return r.user;
}
/** Package, storage use and signed-in devices of this account. */
export async function accountInfo() {
  const r = await api('GET', '/api/me');
  saveSettings({ cloud: { user: r.user } });
  const a = r.account;
  if (a.unlimited || (!a.expired && a.storage.used < a.storage.max)) resumeCloudUploads();
  return a;
}
export const forgotPassword = (email) => api('POST', '/api/auth/forgot', { json: { email }, auth: false });
export const resetPassword = (token, password) => api('POST', '/api/auth/reset', { json: { token, password }, auth: false });
/** Signed-in account calls: account/security, account/password, account/2fa/… */
export const accountApi = (method, path, json) => api(method, `/api/account/${path}`, json === undefined ? {} : { json });
/** Active packages and the inactive-photo rule, for the Paket page (public). */
export const publicPlans = () => api('GET', '/api/plans', { auth: false });
/** Package purchase: price check with a coupon, create the order (returns checkoutUrl), poll its status, history. */
export const quoteOrder = (planId, code) => api('POST', '/api/coupons/check', { json: { planId, code } });
export const createOrder = (planId, coupon) => api('POST', '/api/orders', { json: { planId, coupon } });
export const getOrder = (id) => api('GET', `/api/orders/${id}`);
export const listOrders = () => api('GET', '/api/orders');
export const supportInfo = () => api('GET', '/api/support');
export const ticketApi = (method, path = '', json) => api(method, `/api/tickets${path ? '/' + path : ''}`, json === undefined ? {} : { json });
export const removeDevice = (id) => api('DELETE', `/api/devices/${enc(String(id))}`);
/** Admin page calls (server checks the admin role). */
export const adminApi = (method, path, json) => api(method, `/api/admin/${path}`, json === undefined ? {} : { json });
/** Fetches an admin-only file (user photo) with the login header and returns it as a Blob. */
export const adminBlob = async (path) => (await api('GET', `/api/admin/${path}`, { raw: true })).blob();

export async function logout() {
  try { await api('POST', '/api/auth/logout'); } catch { /* token may already be invalid */ }
  saveSettings({ cloud: { token: '', user: null, lastSync: 0 } });
}

// ---------- photo sessions (primary share target) ----------
const base = (rel) => rel.split('/').pop();

// Upload copies are re-encoded smaller; the files on this device stay full quality for printing.
const ENCODINGS = { webp: ['image/webp', 0.82, 'webp'], jpeg: ['image/jpeg', 0.82, 'jpg'] };

/** Smaller copy of a JPEG for the server. WebP when the browser can make it (Safari cannot), else JPEG. */
export async function compressForUpload(bytes, name, mode = getSettings().cloud.compress || 'webp') {
  if (mode === 'off' || !/\.jpe?g$/i.test(name) || typeof createImageBitmap !== 'function') return { bytes, name };
  try {
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    bmp.close?.();
    for (const [type, q, ext] of mode === 'webp' ? [ENCODINGS.webp, ENCODINGS.jpeg] : [ENCODINGS.jpeg]) {
      const blob = await new Promise((r) => c.toBlob(r, type, q));
      // browsers without an encoder silently return PNG: skip those, and never upload something bigger
      if (blob && blob.type === type && blob.size < bytes.byteLength) {
        return { bytes: new Uint8Array(await blob.arrayBuffer()), name: name.replace(/\.jpe?g$/i, '.' + ext) };
      }
    }
  } catch (err) { console.warn('compress', name, err); }
  return { bytes, name };
}

/** Uploads one session to the server; returns the patched session with cloudLink. */
export async function uploadSessionCloud(eventId, session) {
  const ev = await getEvent(eventId);
  const s = getSettings().cloud;
  const files = [session.print, session.gif, ...(s.uploadOriginals ? session.originals || [] : [])].filter(Boolean);
  const done = { ...(session.cloudFiles || {}) };
  const names = { ...(session.cloudNames || {}) };
  // prepare every file first: the server needs the final file names before the upload starts
  const ready = [];
  for (const rel of files) {
    if (done[rel]) { names[rel] ||= base(rel); continue; }
    const c = await compressForUpload(await fs.readBytes(`${eventId}/${rel}`), base(rel));
    names[rel] = c.name;
    ready.push([rel, c.bytes]);
  }
  const mainRel = session.gif && !session.print ? session.gif : session.print || session.gif;
  const r = await api('PUT', `/api/events/${enc(eventId)}/sessions/${enc(session.id)}`, {
    json: { eventName: ev.name, time: session.time, mode: session.mode, main: names[mainRel], files: files.map((rel) => names[rel]) },
  });
  for (const [rel, bytes] of ready) {
    await api('PUT', `/api/events/${enc(eventId)}/sessions/${enc(session.id)}/files/${enc(names[rel])}`, { body: bytes });
    done[rel] = true;
    await patchSession(eventId, session.id, { cloudFiles: done, cloudNames: names });
  }
  return patchSession(eventId, session.id, { cloudLink: r.link, cloudFiles: done, cloudNames: names, cloudError: '' });
}

export async function deleteSessionCloud(eventId, sessionId) {
  if (!isLoggedIn()) return;
  await api('DELETE', `/api/events/${enc(eventId)}/sessions/${enc(sessionId)}`).catch(() => {});
}

/** Public album link for an event (created on first call). */
export async function eventAlbumLink(eventId) {
  return (await api('POST', `/api/events/${enc(eventId)}/album`)).link;
}

const listeners = new Set();
export const onCloudUploaded = (fn) => (listeners.add(fn), () => listeners.delete(fn));
let uploading = false;
// online storage full or package ended: photos stay on this device; ask the server again every 10 minutes
let pausedUntil = 0;
export const resumeCloudUploads = () => { pausedUntil = 0; };
export async function processCloudQueue(eventIds) {
  if (uploading || !isLoggedIn() || !navigator.onLine || Date.now() < pausedUntil) return;
  uploading = true;
  try {
    for (const id of eventIds) {
      for (const s of await listSessions(id)) {
        if (s.cloudLink && s.cloudFiles?.[s.print || s.gif]) continue;
        if (s.skipUpload) continue;
        try {
          const up = await uploadSessionCloud(id, s);
          listeners.forEach((fn) => fn(id, up));
        } catch (err) {
          await patchSession(id, s.id, { cloudError: err.message });
          if (err.status === 401 || err.status === 0) return;
          // package ended or storage full: stop until the next round instead of retrying every session
          if (err.code === 'storage_full' || err.code === 'plan_expired') { pausedUntil = Date.now() + 10 * 60e3; window.dispatchEvent(new CustomEvent('lb-quota', { detail: err.message })); return; }
        }
      }
    }
  } finally { uploading = false; }
}

/** Best link for a guest QR: server first, Google Drive as backup. */
export const shareLinkOf = (session) => session.cloudLink || session.driveLink || '';

/** Photo sessions of an event stored on the server (taken on any device of this account). */
export async function listRemoteSessions(eventId) {
  if (!isLoggedIn()) return [];
  try { return (await api('GET', `/api/events/${enc(eventId)}/sessions`)).sessions || []; } catch { return []; }
}

/** Authenticated URL-free fetch of one remote session file → object URL for <img>. */
export async function remoteFileUrl(eventId, sessionId, name) {
  const res = await api('GET', `/api/events/${enc(eventId)}/sessions/${enc(sessionId)}/files/${enc(name)}`, { raw: true });
  return URL.createObjectURL(await res.blob());
}

/** Copies a session from the server into this device's event folder (so it can be printed here). */
export async function pullRemoteSession(eventId, r) {
  const folderOf = (n) => (/\.gif$/i.test(n) ? SUBDIRS.gifs : SUBDIRS.prints);
  const files = (r.files?.length ? r.files : [r.main]).filter(Boolean);
  const rels = {};
  for (const n of files) {
    const res = await api('GET', `/api/events/${enc(eventId)}/sessions/${enc(r.id)}/files/${enc(n)}`, { raw: true });
    const rel = `${folderOf(n)}/${n}`;
    await fs.write(`${eventId}/${rel}`, new Uint8Array(await res.arrayBuffer()));
    rels[n] = rel;
  }
  const main = rels[r.main] || Object.values(rels)[0];
  const session = {
    id: r.id, time: r.time, mode: r.mode,
    print: /\.gif$/i.test(main) ? '' : main, gif: /\.gif$/i.test(main) ? main : '',
    originals: [], cloudLink: r.link, cloudFiles: Object.fromEntries(Object.values(rels).map((x) => [x, true])), fromCloud: true,
  };
  const { updateSessions } = await import('./store.js');
  await updateSessions(eventId, (list) => (list.some((s) => s.id === r.id) ? list : [...list, session].sort((a, b) => (a.time || 0) - (b.time || 0))));
  return session;
}

// ---------- template & event sync ----------
async function localFiles(dir) {
  try { return (await fs.list(dir)).filter((f) => !f.isDir).map((f) => f.name); } catch { return []; }
}
async function syncFiles(kind, id, dir) {
  const remote = (await api('GET', `/api/items/${kind}/${enc(id)}/files`)).files.map((f) => f.name);
  const local = await localFiles(dir);
  for (const n of local.filter((x) => !remote.includes(x))) {
    await api('PUT', `/api/items/${kind}/${enc(id)}/files/${enc(n)}`, { body: await fs.readBytes(`${dir}/${n}`) });
  }
  for (const n of remote.filter((x) => !local.includes(x))) {
    const res = await api('GET', `/api/items/${kind}/${enc(id)}/files/${enc(n)}`, { raw: true });
    await fs.write(`${dir}/${n}`, new Uint8Array(await res.arrayBuffer()));
  }
}

let syncing = null;
/** Two-way sync, last write wins per item. Returns a short summary. */
export function syncNow() {
  if (!isLoggedIn()) return Promise.reject(new CloudError(401, 'Login dulu ke akun Lunarbooth'));
  if (syncing) return syncing;
  syncing = doSync().finally(() => { syncing = null; });
  return syncing;
}

async function doSync() {
  const stat = { up: 0, down: 0, deleted: 0 };
  const { items: remoteItems, now } = await api('GET', '/api/sync?since=0');
  const remote = new Map(remoteItems.map((r) => [`${r.kind}:${r.id}`, r]));
  const tombs = tombstones();

  const local = new Map();
  for (const t of await listTemplates()) local.set(`template:${t.id}`, { kind: 'template', id: t.id, data: t, updatedAt: t.updatedAt || 0 });
  for (const e of await listEvents()) local.set(`event:${e.id}`, { kind: 'event', id: e.id, data: e, updatedAt: e.updatedAt || 0 });

  const dirOf = (kind, id) => (kind === 'template' ? libBase(id) : `${id}/${SUBDIRS.assets}`);

  // local deletions → cloud
  for (const [key, ts] of Object.entries(tombs)) {
    const [kind, ...rest] = key.split(':');
    const id = rest.join(':');
    const r = remote.get(key);
    if (local.has(key)) { setTombstone(key, 0); continue; } // recreated locally
    if (!r || r.deleted || r.updatedAt <= ts) {
      if (r && !r.deleted) { await api('PUT', `/api/items/${kind}/${enc(id)}`, { json: { deleted: true, updatedAt: ts } }); stat.deleted++; }
      setTombstone(key, 0);
      remote.delete(key);
    }
  }

  for (const key of new Set([...local.keys(), ...remote.keys()])) {
    const l = local.get(key), r = remote.get(key);
    const kind = (l || r).kind, id = (l || r).id;
    if (l && (!r || (!r.deleted && l.updatedAt > r.updatedAt) || (r.deleted && l.updatedAt > r.updatedAt))) {
      // push
      await api('PUT', `/api/items/${kind}/${enc(id)}`, { json: { name: l.data.name, updatedAt: l.updatedAt, data: l.data } });
      await syncFiles(kind, id, dirOf(kind, id));
      stat.up++;
    } else if (r && r.deleted && l && r.updatedAt >= l.updatedAt) {
      // deleted elsewhere; never wipe an event that still has local photos
      if (kind === 'template') { await deleteTemplate(id); setTombstone(key, 0); stat.deleted++; }
      else if (!(await listSessions(id)).length) { await deleteEvent(id); setTombstone(key, 0); stat.deleted++; }
    } else if (r && !r.deleted && (!l || r.updatedAt > l.updatedAt)) {
      // pull
      const data = { ...r.data, id, updatedAt: r.updatedAt };
      if (kind === 'template') await writeTemplateRaw(data);
      else await writeEventRaw(data);
      await syncFiles(kind, id, dirOf(kind, id));
      stat.down++;
    } else if (l && r && !r.deleted) {
      await syncFiles(kind, id, dirOf(kind, id)); // same version: make sure assets match
    }
  }
  saveSettings({ cloud: { lastSync: now } });
  // let open screens refresh when something changed locally
  if (stat.down || stat.deleted) window.dispatchEvent(new CustomEvent('lb-synced', { detail: stat }));
  return stat;
}

export { LIB };
