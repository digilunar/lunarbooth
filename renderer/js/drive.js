// Google Drive integration: OAuth (PKCE), folder per event, public share links, upload queue.
import { platform } from './platform/index.js';
import { getSettings, saveSettings, listSessions, patchSession, getEvent, saveEvent, SUBDIRS } from './store.js';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const SCOPE = 'https://www.googleapis.com/auth/drive.file openid email';
const FOLDER = 'application/vnd.google-apps.folder';

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

function clientFor(settings) {
  const d = settings.drive;
  if (platform.kind === 'android') throw new Error('Google Drive belum tersedia di Android.');
  if (platform.kind === 'ios') {
    if (!d.iosClientId) throw new Error('Isi "iOS Client ID" di Pengaturan › Google Drive.');
    const prefix = d.iosClientId.replace('.apps.googleusercontent.com', '');
    return { id: d.iosClientId, secret: '', redirect: `com.googleusercontent.apps.${prefix}:/oauth2redirect` };
  }
  if (!d.clientId) throw new Error('Isi Client ID & Client Secret di Pengaturan › Google Drive.');
  return { id: d.clientId.trim(), secret: (d.clientSecret || '').trim(), redirect: '' };
}

async function req(method, url, { headers = {}, body, token } = {}) {
  if (token) headers = { ...headers, Authorization: `Bearer ${token}` };
  const r = await platform.http({ url, method, headers, body });
  let json = null;
  try { json = r.text ? JSON.parse(r.text) : null; } catch { /* not json */ }
  if (r.status >= 400) {
    const msg = json?.error_description || json?.error?.message || json?.error || r.text || `HTTP ${r.status}`;
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    err.status = r.status;
    throw err;
  }
  return json;
}
const form = (o) => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

// Google Drive backup only exists in the Windows and iOS apps. Web and Android keep photos on the Lunarbooth server.
export const driveSupported = platform.kind === 'windows' || platform.kind === 'ios';
export function isConnected() { return driveSupported && !!getSettings().drive.tokens?.refresh_token; }

export async function connect() {
  const s = getSettings();
  const c = clientFor(s);
  const verifier = rand(48);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = rand(16);
  const u = new URL(AUTH);
  u.search = form({
    client_id: c.id, response_type: 'code', scope: SCOPE, code_challenge: challenge,
    code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent',
    redirect_uri: c.redirect || undefined,
  });
  const { code, state: back, redirectUri } = await platform.oauth(u.toString());
  if (back !== state) throw new Error('State OAuth tidak cocok');
  const tok = await req('POST', TOKEN, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form({ client_id: c.id, client_secret: c.secret, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirectUri }),
  });
  const tokens = { ...tok, expires_at: Date.now() + (tok.expires_in - 60) * 1000 };
  let email = '';
  try { email = (await req('GET', 'https://openidconnect.googleapis.com/v1/userinfo', { token: tokens.access_token }))?.email || ''; } catch { /* optional */ }
  saveSettings({ drive: { tokens, email, rootFolderId: '' } });
  return email;
}

export function disconnect() {
  const t = getSettings().drive.tokens;
  if (t?.refresh_token) {
    platform.http({ url: `${TOKEN.replace('/token', '/revoke')}?token=${encodeURIComponent(t.refresh_token)}`, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).catch(() => {});
  }
  saveSettings({ drive: { tokens: null, email: '', rootFolderId: '' } });
}

async function accessToken() {
  const s = getSettings();
  const t = s.drive.tokens;
  if (!t?.refresh_token) throw new Error('Google Drive belum terhubung');
  if (t.access_token && t.expires_at > Date.now()) return t.access_token;
  const c = clientFor(s);
  const tok = await req('POST', TOKEN, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form({ client_id: c.id, client_secret: c.secret, refresh_token: t.refresh_token, grant_type: 'refresh_token' }),
  });
  saveSettings({ drive: { tokens: { ...t, ...tok, expires_at: Date.now() + (tok.expires_in - 60) * 1000 } } });
  return tok.access_token;
}

async function makePublic(id, token) {
  await req('POST', `${API}/files/${id}/permissions?supportsAllDrives=true`, {
    token, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  });
}

async function findOrCreateFolder(name, parentId, token) {
  const q = `mimeType='${FOLDER}' and trashed=false and name='${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` + (parentId ? ` and '${parentId}' in parents` : ` and 'root' in parents`);
  const found = await req('GET', `${API}/files?q=${encodeURIComponent(q)}&fields=files(id,webViewLink)&spaces=drive`, { token });
  if (found?.files?.[0]) return found.files[0];
  const f = await req('POST', `${API}/files?fields=id,webViewLink`, {
    token, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER, parents: parentId ? [parentId] : undefined }),
  });
  return f;
}

async function rootFolder(token) {
  const s = getSettings();
  if (s.drive.rootFolderId) {
    try {
      const f = await req('GET', `${API}/files/${s.drive.rootFolderId}?fields=id,trashed`, { token });
      if (f && !f.trashed) return s.drive.rootFolderId;
    } catch { /* recreate */ }
  }
  const f = await findOrCreateFolder(s.drive.rootFolderName || 'Lunarbooth', null, token);
  saveSettings({ drive: { rootFolderId: f.id } });
  return f.id;
}

/** Ensure the event has a public Drive folder. Returns { folderId, link }. */
export async function ensureEventFolder(event) {
  const token = await accessToken();
  if (event.drive?.folderId) {
    try {
      const f = await req('GET', `${API}/files/${event.drive.folderId}?fields=id,trashed,webViewLink`, { token });
      if (f && !f.trashed) return event.drive;
    } catch { /* recreate */ }
  }
  const root = await rootFolder(token);
  const f = await findOrCreateFolder(event.id, root, token);
  await makePublic(f.id, token);
  const fresh = await getEvent(event.id);
  fresh.drive = { folderId: f.id, link: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}` };
  await saveEvent(fresh);
  event.drive = fresh.drive;
  return fresh.drive;
}

async function uploadFile(bytes, name, mime, parentId, token) {
  const boundary = 'dlb' + rand(12);
  const meta = JSON.stringify({ name, parents: [parentId] });
  const enc = new TextEncoder();
  const head = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`);
  const tail = enc.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
  return req('POST', `${UPLOAD}?uploadType=multipart&fields=id,webViewLink`, {
    token, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
  });
}

const mimeOf = (n) => (n.endsWith('.gif') ? 'image/gif' : n.endsWith('.png') ? 'image/png' : n.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg');

/** Upload one session's files; returns updated session. */
export async function uploadSession(eventId, session) {
  const event = await getEvent(eventId);
  const { folderId, link: folderLink } = await ensureEventFolder(event);
  const token = await accessToken();
  const s = getSettings();
  const files = [session.print, session.gif, ...(s.drive.uploadOriginals ? session.originals || [] : [])].filter(Boolean);
  const done = { ...(session.driveFiles || {}) };
  for (const rel of files) {
    if (done[rel]) continue;
    const bytes = await platform.fs.readBytes(`${eventId}/${rel}`);
    const f = await uploadFile(bytes, rel.split('/').pop(), mimeOf(rel), folderId, token);
    await makePublic(f.id, token).catch(() => {}); // inherited from folder anyway
    done[rel] = { id: f.id, link: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view` };
  }
  const main = done[session.gif && !session.print ? session.gif : session.print] || Object.values(done)[0];
  const driveLink = s.drive.linkTarget === 'folder' ? folderLink : main?.link || folderLink;
  return patchSession(eventId, session.id, { driveFiles: done, driveLink, uploadError: '' });
}

// ---------- background queue ----------
const listeners = new Set();
export const onUploaded = (fn) => (listeners.add(fn), () => listeners.delete(fn));
let running = false;

export async function processQueue(eventIds) {
  if (running || !isConnected() || !navigator.onLine) return;
  running = true;
  try {
    for (const id of eventIds) {
      const sessions = await listSessions(id);
      for (const s of sessions) {
        if (s.driveLink || s.skipUpload) continue;
        try {
          const up = await uploadSession(id, s);
          listeners.forEach((fn) => fn(id, up));
        } catch (err) {
          await patchSession(id, s.id, { uploadError: err.message });
          if (err.status === 401 || !navigator.onLine) return;
        }
      }
    }
  } finally {
    running = false;
  }
}

export { SUBDIRS };
