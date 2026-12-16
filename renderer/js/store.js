// Settings (localStorage) + events & sessions (JSON files inside each event folder).
import { platform } from './platform/index.js';

const fs = platform.fs;
const SETTINGS_KEY = 'digilunar-booth-settings';

export const DEFAULT_SETTINGS = {
  cameraId: '',
  cameraFacing: 'user', // phones/tablets without a chosen device: 'user' (front/selfie) | 'environment' (back)
  resolution: '1920x1080',
  printer: { name: '', paper: 'selphy', widthMm: 100, heightMm: 148, fit: 'cover', silent: true },
  drive: {
    clientId: '', clientSecret: '', iosClientId: '',
    tokens: null, email: '', rootFolderName: 'Lunarbooth', rootFolderId: '',
    uploadOriginals: false, linkTarget: 'file',
  },
  kiosk: { pin: '', fullscreen: true, idleSeconds: 60 },
  // Lunarbooth cloud: account, photo hosting (primary) and template/event sync
  cloud: { url: '', token: '', user: null, lastSync: 0, autoSync: true, uploadOriginals: false, compress: 'webp' }, // compress: webp | jpeg | off
  sound: true,
  uiTheme: 'light',            // light | neu (neumorphism)
  lastEventId: '',
};

const deepMerge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? deepMerge(a[k], v) : v;
  }
  return out;
};

export function getSettings() {
  try { return deepMerge(DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); }
  catch { return structuredClone(DEFAULT_SETTINGS); }
}
export const UI_THEMES = { light: 'Terang', neu: 'Neumorphism' };
/** Applies the admin UI theme (booth screens keep their own dark look). */
export function applyUiTheme(theme = getSettings().uiTheme) {
  const t = UI_THEMES[theme] ? theme : 'light';
  document.documentElement.dataset.ui = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'neu' ? '#e4e8ee' : '#f5f3ef');
  return t;
}
export function saveSettings(patch) {
  const next = deepMerge(getSettings(), patch);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

// ---------- events ----------
export const SUBDIRS = { originals: 'Originals', prints: 'Prints', gifs: 'GIF', assets: 'Assets' };

export function defaultEvent(name, date) {
  return {
    version: 1,
    id: '',
    name,
    date,
    createdAt: Date.now(),
    mode: 'photo',               // photo | gif | boomerang
    allowModeSelect: false,      // guest picks mode on welcome screen
    layout: 'strip4',
    countdown: 3,
    countdownOthers: 3,
    shotPause: 1.2,
    alsoGif: false,
    screen: null,
    theme: '',
    mirrorPreview: true,
    mirrorPhoto: false,
    filter: 'none',
    allowFilterSelect: false,
    design: {
      bgColor: '#ffffff', bgImage: '', overlay: '', showText: true,
      title: name, subtitle: '', textColor: '#1f2937', font: 'Georgia', radius: 0, border: 0, borderColor: '#ffffff',
    },
    welcome: { headline: 'Sentuh untuk mulai', sub: name, bgImage: '', accent: '#f43f5e', dark: true },
    print: { auto: false, copies: 1, maxCopies: 4, enabled: true, limitEnabled: false, perEvent: 300, perSession: 4 },
    share: { autoUpload: true, showQr: true },
    // capture screen (LumaBooth "Capture" tab)
    capture: { showLive: true, liveRotation: 0, flipVPreview: false, flipVPhoto: false, liveMatchPhoto: false, autoTrigger: true, flashWhite: true, cancelButton: true, thumbnails: true, sayCheese: '', hype: true, hypeWords: [] },
    // sharing screen
    sharing: { title: 'Keren! 🎉', timeout: 60, showOriginals: true, retake: true, deleteButton: true, deleteText: 'Hapus foto saya', qrOnScreen: true, doneText: 'Selesai' },
    beauty: 0,
    filterCycle: false,
    filterSet: [],
    lut: '',
    survey: { enabled: false, questions: [], prev: 'Sebelumnya', next: 'Berikutnya', finish: 'Selesai' },
    disclaimer: {
      enabled: false, title: 'Persetujuan',
      text: 'Saya setuju foto saya disimpan dan dibagikan oleh penyelenggara event.',
      warning: 'Jika tidak setuju, sesi dibatalkan dan foto dihapus.', agree: 'Setuju', cancel: 'Batal',
    },
    attendant: {
      enabled: false, voice: '', rate: 1, randomize: false, audio: {},
      lines: {
        start: 'Halo! Ayo kita foto bersama.',
        before: ['Siap-siap ya!', 'Senyum!', 'Bilang cheese!', 'Foto terakhir!'],
        after: ['Keren!', 'Mantap!'],
        processing: 'Fotonya bagus sekali, tunggu sebentar ya.',
        done: 'Silakan scan QR untuk mengunduh foto kamu.',
        end: 'Terima kasih!',
      },
    },
    greenScreen: { enabled: false, bgImage: '', strength: 0.45, backgrounds: [], choose: 'fixed' },
    gif: { frames: 4, delay: 450 },
    boomerang: { frames: 14, interval: 110 },
    drive: { folderId: '', link: '' },
  };
}

const sanitize = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Event';

async function readJSON(path, fallback) {
  try { return JSON.parse(await fs.readText(path)); } catch { return fallback; }
}
const writeJSON = (path, obj) => fs.write(path, JSON.stringify(obj, null, 2));

export async function listEvents() {
  const dirs = (await fs.list('')).filter((d) => d.isDir);
  const events = [];
  for (const d of dirs) {
    const e = await readJSON(`${d.name}/event.json`, null);
    if (e) events.push(normalizeEvent({ ...e, id: d.name }));
  }
  return events.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

function normalizeEvent(e) {
  return deepMerge(defaultEvent(e.name, e.date), e);
}

export async function getEvent(id) {
  const e = await readJSON(`${id}/event.json`, null);
  if (!e) throw new Error('Event tidak ditemukan: ' + id);
  return normalizeEvent({ ...e, id });
}

// ---------- sync bookkeeping ----------
const TOMB_KEY = 'lb-deleted';
/** Deleted items not yet confirmed by the cloud: { "event:<id>": ts, "template:<id>": ts } */
export const tombstones = () => { try { return JSON.parse(localStorage.getItem(TOMB_KEY) || '{}'); } catch { return {}; } };
export function setTombstone(key, ts) {
  const t = tombstones();
  if (ts) t[key] = ts; else delete t[key];
  localStorage.setItem(TOMB_KEY, JSON.stringify(t));
}
const sameContent = (a, b) => JSON.stringify({ ...a, updatedAt: 0 }) === JSON.stringify({ ...b, updatedAt: 0 });

/** Saves event.json. updatedAt only moves when the content really changed (keeps cloud sync honest). */
export async function saveEvent(e) {
  const prev = await readJSON(`${e.id}/event.json`, null);
  e.updatedAt = prev && sameContent(prev, e) ? prev.updatedAt || Date.now() : Date.now();
  await writeJSON(`${e.id}/event.json`, e);
  return e;
}

/** Writes an event exactly as received from the cloud (creates folders if new). */
export async function writeEventRaw(e) {
  if (!(await fs.exists(`${e.id}/event.json`))) {
    for (const sub of Object.values(SUBDIRS)) await fs.mkdir(`${e.id}/${sub}`);
    if (!(await fs.exists(`${e.id}/sessions.json`))) await writeJSON(`${e.id}/sessions.json`, []);
  }
  await writeJSON(`${e.id}/event.json`, e);
}

async function uniqueFolder(base) {
  let name = base, i = 2;
  while (await fs.exists(name)) name = `${base} (${i++})`;
  return name;
}

export async function createEvent(name, date, template) {
  const id = await uniqueFolder(sanitize(`${date} ${name}`));
  const e = template
    ? { ...structuredClone(template), name, date, createdAt: Date.now(), drive: { folderId: '', link: '' } }
    : defaultEvent(name, date);
  e.id = id;
  if (!template) e.design.subtitle = formatDate(date);
  else { e.design.title = name; e.welcome.sub = name; e.design.subtitle = formatDate(date); }
  for (const sub of Object.values(SUBDIRS)) await fs.mkdir(`${id}/${sub}`);
  await saveEvent(e);
  await writeJSON(`${id}/sessions.json`, []);
  return e;
}

export async function duplicateEvent(id) {
  const src = await getEvent(id);
  const e = await createEvent(src.name + ' (salinan)', src.date, src);
  // copy design assets
  for (const f of await fs.list(`${id}/${SUBDIRS.assets}`)) {
    if (!f.isDir) await fs.write(`${e.id}/${SUBDIRS.assets}/${f.name}`, await fs.readBytes(`${id}/${SUBDIRS.assets}/${f.name}`));
  }
  return e;
}

export async function deleteEvent(id) {
  const prev = await readJSON(`${id}/event.json`, null);
  await fs.remove(id);
  // newer than the version we knew, even if device clocks disagree
  setTombstone('event:' + id, Math.max(Date.now(), (prev?.updatedAt || 0) + 1));
}

export async function saveAsset(eventId, file, prefix) {
  const ext = (file.name?.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
  const name = `${prefix}-${Date.now()}.${ext}`;
  const rel = `${SUBDIRS.assets}/${name}`;
  await fs.write(`${eventId}/${rel}`, file);
  return rel;
}

// ---------- sessions ----------
export const listSessions = (eventId) => readJSON(`${eventId}/sessions.json`, []);

let sessionLock = Promise.resolve();
/** Serialised read-modify-write on sessions.json. */
export function updateSessions(eventId, fn) {
  const run = sessionLock.then(async () => {
    const list = await listSessions(eventId);
    const next = (await fn(list)) || list;
    await writeJSON(`${eventId}/sessions.json`, next);
    return next;
  });
  sessionLock = run.catch(() => {});
  return run;
}

export async function patchSession(eventId, sessionId, patch) {
  let found;
  await updateSessions(eventId, (list) => list.map((s) => (s.id === sessionId ? (found = { ...s, ...patch }) : s)));
  return found;
}

export function newSessionId() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return isNaN(d) ? iso : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

export async function eventStats(eventId) {
  const s = await listSessions(eventId);
  return {
    sessions: s.length,
    uploaded: s.filter((x) => x.driveLink).length,
    printed: s.reduce((a, x) => a + (x.prints || 0), 0),
    last: s[s.length - 1] || null,
  };
}
