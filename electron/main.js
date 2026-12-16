// Lunarbooth — Electron main process (Windows).
// Responsibilities: window, app:// + media:// protocols, sandboxed file access inside the
// events root folder, printing (silent to Canon SELPHY or any printer), Google OAuth loopback,
// and an HTTPS proxy restricted to Google API hosts.
const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const http = require('http');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const RENDERER = path.join(__dirname, '..', 'renderer');
const isDev = process.argv.includes('--dev');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

// Keep the pre-rename data folder (settings, login token, localStorage) after productName became "Lunarbooth".
app.setPath('userData', path.join(app.getPath('appData'), 'Digilunar Booth'));

// ---------- config ----------
const CONFIG_FILE = path.join(app.getPath('userData'), 'config.json');
let config = {};
try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { config = {}; }
function saveConfig() {
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}
function rootDir() {
  return config.rootDir || path.join(app.getPath('pictures'), 'Digilunar Booth Events');
}
/** Resolve a renderer-supplied relative path, refusing anything outside the events root. */
function resolveSafe(rel) {
  const root = path.resolve(rootDir());
  const p = path.resolve(root, String(rel || '').replace(/^[/\\]+/, ''));
  if (p !== root && !p.startsWith(root + path.sep)) throw new Error('Akses di luar folder event ditolak');
  return p;
}

// ---------- window ----------
let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#0f1115',
    title: 'Lunarbooth',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (!isDev) Menu.setApplicationMenu(null);
  win.loadURL('app://booth/index.html');
  if (isDev) win.webContents.openDevTools({ mode: 'detach' });
  // Block navigation away from the app; open external links in the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) e.preventDefault();
  });
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (!p || p === '/') p = '/index.html';
    const file = path.normalize(path.join(RENDERER, p));
    if (!file.startsWith(RENDERER)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  protocol.handle('media', async (req) => {
    try {
      const u = new URL(req.url);
      const file = resolveSafe(decodeURIComponent(u.pathname));
      const res = await net.fetch(pathToFileURL(file).toString());
      const headers = new Headers(res.headers);
      headers.set('Access-Control-Allow-Origin', 'app://booth');
      headers.set('Cache-Control', 'no-cache');
      return new Response(res.body, { status: res.status, headers });
    } catch {
      return new Response('Forbidden', { status: 403 });
    }
  });

  // Allow camera/microphone for our own pages only.
  const { session } = require('electron');
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const ok = (details.requestingUrl || '').startsWith('app://') &&
      ['media', 'fullscreen', 'clipboard-sanitized-write'].includes(permission);
    cb(ok);
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin) => origin.startsWith('app://'));

  fs.mkdirSync(rootDir(), { recursive: true });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ---------- file system (sandboxed to rootDir) ----------
ipcMain.handle('fs:write', async (_e, rel, data) => {
  const p = resolveSafe(rel);
  await fsp.mkdir(path.dirname(p), { recursive: true });
  const tmp = p + '.tmp-' + process.pid;
  await fsp.writeFile(tmp, typeof data === 'string' ? data : Buffer.from(data));
  await fsp.rename(tmp, p);
  return true;
});
ipcMain.handle('fs:read', async (_e, rel, asText) => {
  const buf = await fsp.readFile(resolveSafe(rel));
  return asText ? buf.toString('utf8') : new Uint8Array(buf);
});
ipcMain.handle('fs:list', async (_e, rel) => {
  const p = resolveSafe(rel);
  try {
    const items = await fsp.readdir(p, { withFileTypes: true });
    return items.map((d) => ({ name: d.name, isDir: d.isDirectory() }));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
});
ipcMain.handle('fs:mkdir', async (_e, rel) => { await fsp.mkdir(resolveSafe(rel), { recursive: true }); return true; });
ipcMain.handle('fs:exists', async (_e, rel) => { try { await fsp.access(resolveSafe(rel)); return true; } catch { return false; } });
ipcMain.handle('fs:remove', async (_e, rel) => {
  const p = resolveSafe(rel);
  if (p === path.resolve(rootDir())) throw new Error('Tidak bisa menghapus folder utama');
  await shell.trashItem(p).catch(() => fsp.rm(p, { recursive: true, force: true }));
  return true;
});
ipcMain.handle('fs:rename', async (_e, from, to) => { await fsp.rename(resolveSafe(from), resolveSafe(to)); return true; });

// ---------- app / folders ----------
ipcMain.handle('app:info', () => ({ root: rootDir(), version: app.getVersion(), platform: process.platform }));
ipcMain.handle('app:chooseRoot', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Pilih folder penyimpanan event',
    defaultPath: rootDir(),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  config.rootDir = r.filePaths[0];
  saveConfig();
  return config.rootDir;
});
ipcMain.handle('app:openPath', async (_e, rel) => {
  const p = resolveSafe(rel || '');
  await fsp.mkdir(p, { recursive: true }).catch(() => {});
  const err = await shell.openPath(p);
  return !err;
});
ipcMain.handle('app:showItem', (_e, rel) => { shell.showItemInFolder(resolveSafe(rel)); return true; });
ipcMain.handle('app:openExternal', (_e, url) => {
  if (/^https:\/\//.test(url)) shell.openExternal(url);
  return true;
});
ipcMain.handle('win:fullscreen', (_e, on) => {
  if (!win) return false;
  win.setFullScreen(!!on);
  win.setKiosk(false);
  return win.isFullScreen();
});

// ---------- printing ----------
ipcMain.handle('print:list', async () => {
  const list = await win.webContents.getPrintersAsync();
  return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault, status: p.status }));
});

/**
 * Print an image file. opts: { deviceName, copies, widthMm, heightMm, fit: 'cover'|'contain', silent }
 * Page is always portrait; landscape images are rotated 90° to fill the page (SELPHY postcard 100x148mm).
 */
ipcMain.handle('print:image', async (_e, rel, opts = {}) => {
  const file = resolveSafe(rel);
  const w = Number(opts.widthMm) || 100;
  const h = Number(opts.heightMm) || 148;
  const fit = opts.fit === 'contain' ? 'contain' : 'cover';
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${w}mm ${h}mm; margin: 0 }
    html,body { margin:0; padding:0; width:${w}mm; height:${h}mm; overflow:hidden; background:#fff }
    #box { position:relative; width:${w}mm; height:${h}mm; overflow:hidden }
    img { position:absolute; left:50%; top:50%; object-fit:${fit}; transform-origin:center center }
  </style></head><body><div id="box"><img id="img" src="${pathToFileURL(file).toString()}"></div>
  <script>
    window.ready = new Promise((res) => {
      const img = document.getElementById('img');
      const go = () => {
        const box = document.getElementById('box').getBoundingClientRect();
        const landscape = img.naturalWidth > img.naturalHeight;
        if (landscape) {
          img.style.width = box.height + 'px'; img.style.height = box.width + 'px';
          img.style.transform = 'translate(-50%,-50%) rotate(90deg)';
        } else {
          img.style.width = box.width + 'px'; img.style.height = box.height + 'px';
          img.style.transform = 'translate(-50%,-50%)';
        }
        res(true);
      };
      if (img.complete && img.naturalWidth) go(); else { img.onload = go; img.onerror = () => res(false); }
    });
  </script></body></html>`;
  const tmp = path.join(app.getPath('temp'), `digilunar-print-${crypto.randomUUID()}.html`);
  await fsp.writeFile(tmp, html);
  const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await pw.loadFile(tmp);
    const ok = await pw.webContents.executeJavaScript('window.ready');
    if (!ok) throw new Error('Gagal memuat gambar untuk dicetak');
    const silent = opts.silent !== false && !!opts.deviceName;
    await new Promise((resolve, reject) => {
      pw.webContents.print({
        silent,
        deviceName: opts.deviceName || undefined,
        copies: Math.max(1, Math.min(20, Number(opts.copies) || 1)),
        printBackground: true,
        color: true,
        margins: { marginType: 'none' },
        pageSize: { width: Math.round(w * 1000), height: Math.round(h * 1000) },
      }, (success, reason) => (success ? resolve() : reject(new Error(reason || 'Cetak dibatalkan'))));
    });
    return true;
  } finally {
    pw.destroy();
    fsp.unlink(tmp).catch(() => {});
  }
});

// ---------- HTTPS proxy (Google APIs only; avoids CORS in the renderer) ----------
const ALLOWED_HOSTS = new Set(['oauth2.googleapis.com', 'www.googleapis.com', 'openidconnect.googleapis.com']);
ipcMain.handle('http:request', async (_e, req) => {
  const u = new URL(req.url);
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) throw new Error('Host tidak diizinkan: ' + u.hostname);
  const res = await fetch(u, {
    method: req.method || 'GET',
    headers: req.headers || {},
    body: req.body == null ? undefined : (typeof req.body === 'string' ? req.body : Buffer.from(req.body)),
  });
  return { status: res.status, ok: res.ok, text: await res.text() };
});

// ---------- Google OAuth (loopback redirect, RFC 8252) ----------
ipcMain.handle('oauth:loopback', async (_e, authUrl) => {
  const u = new URL(authUrl);
  if (u.hostname !== 'accounts.google.com') throw new Error('URL OAuth tidak valid');
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const q = new URL(req.url, 'http://127.0.0.1');
      if (q.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
      const code = q.searchParams.get('code');
      const error = q.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<html><body style="font-family:sans-serif;text-align:center;padding:60px;background:#0f1115;color:#fff">
        <h2>${code ? '✅ Google Drive terhubung' : '❌ Gagal terhubung'}</h2>
        <p>Silakan tutup tab ini dan kembali ke Lunarbooth.</p></body></html>`);
      clearTimeout(timer);
      server.close();
      if (win) { win.show(); win.focus(); }
      if (code) resolve({ code, state: q.searchParams.get('state'), redirectUri });
      else reject(new Error(error || 'OAuth dibatalkan'));
    });
    let redirectUri;
    const timer = setTimeout(() => { server.close(); reject(new Error('Waktu login habis')); }, 5 * 60 * 1000);
    server.listen(0, '127.0.0.1', () => {
      redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
      u.searchParams.set('redirect_uri', redirectUri);
      shell.openExternal(u.toString());
    });
  });
});
