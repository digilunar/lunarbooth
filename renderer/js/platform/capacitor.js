// Mobile (Capacitor) platform adapter: iOS / iPadOS and Android.
// iOS: files in the app's Documents folder → visible in the "Files" app
//   (Info.plist: UIFileSharingEnabled + LSSupportsOpeningDocumentsInPlace = YES); print via share sheet → AirPrint.
// Android: files in app-specific external storage (no storage permission needed);
//   share sheet offers Bluetooth / Quick Share / WhatsApp, and printing via Mopria or Canon PRINT.
const Cap = window.Capacitor;
const plugin = (name) => (Cap?.Plugins?.[name]) || Cap?.registerPlugin?.(name);
const Filesystem = plugin('Filesystem');
const Share = plugin('Share');
const Browser = plugin('Browser');
const App = plugin('App');
const LunarPrint = Cap?.getPlatform?.() === 'android' ? plugin('LunarPrint') : null;

const IS_ANDROID = Cap?.getPlatform?.() === 'android';
const ROOT = 'Lunarbooth Events';
const DIR = IS_ANDROID ? 'EXTERNAL' : 'DOCUMENTS';
const full = (p) => (p ? `${ROOT}/${p}` : ROOT).replace(/\/+$/, '');

function bytesToBase64(bytes) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(s);
}
function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const capacitorPlatform = {
  kind: IS_ANDROID ? 'android' : 'ios',
  caps: { openFolder: false, silentPrint: false, chooseRoot: false, printerList: false },
  fs: {
    async write(p, data) {
      if (typeof data === 'string') {
        return Filesystem.writeFile({ path: full(p), data, directory: DIR, encoding: 'utf8', recursive: true });
      }
      const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : new Uint8Array(data);
      return Filesystem.writeFile({ path: full(p), data: bytesToBase64(bytes), directory: DIR, recursive: true });
    },
    async readText(p) {
      return (await Filesystem.readFile({ path: full(p), directory: DIR, encoding: 'utf8' })).data;
    },
    async readBytes(p) {
      return base64ToBytes((await Filesystem.readFile({ path: full(p), directory: DIR })).data);
    },
    async list(p) {
      try {
        const r = await Filesystem.readdir({ path: full(p), directory: DIR });
        return r.files.map((f) => (typeof f === 'string' ? { name: f, isDir: !f.includes('.') } : { name: f.name, isDir: f.type === 'directory' }));
      } catch { return []; }
    },
    async mkdir(p) {
      try { await Filesystem.mkdir({ path: full(p), directory: DIR, recursive: true }); } catch { /* exists */ }
    },
    async exists(p) {
      try { await Filesystem.stat({ path: full(p), directory: DIR }); return true; } catch { return false; }
    },
    async remove(p) {
      try { await Filesystem.rmdir({ path: full(p), directory: DIR, recursive: true }); }
      catch { await Filesystem.deleteFile({ path: full(p), directory: DIR }).catch(() => {}); }
    },
    async rename(a, b) { await Filesystem.rename({ from: full(a), to: full(b), directory: DIR, toDirectory: DIR }); },
  },
  async url(p) {
    const { uri } = await Filesystem.getUri({ path: full(p), directory: DIR });
    return Cap.convertFileSrc(uri);
  },
  async rootLabel() {
    return IS_ANDROID ? `Penyimpanan internal › Android › data › id.digilunar.booth › files › ${ROOT}` : `Files › On My iPad › Lunarbooth › ${ROOT}`;
  },
  async chooseRoot() { return null; },
  async openPath() { return false; },
  async showItem() { return false; },
  async openExternal(url) { await Browser.open({ url }); },
  async fullscreen() { return true; },
  async printers() {
    return IS_ANDROID
      ? [{ name: 'android-share', displayName: 'Layanan cetak Android (printer apa saja)', isDefault: true }]
      : [{ name: 'AirPrint', displayName: 'AirPrint (printer apa saja)', isDefault: true }];
  },
  async print(p, opts = {}) {
    const { uri } = await Filesystem.getUri({ path: full(p), directory: DIR });
    // Android: native print with 4x6, borderless and fill-the-page preset (see LunarPrintPlugin.java)
    if (IS_ANDROID && LunarPrint) {
      try { await LunarPrint.printImage({ uri, copies: opts.copies || 1, media: opts.paper || '4x6', jobName: 'Lunarbooth' }); return true; }
      catch (err) { console.warn('LunarPrint', err); /* fall back to the share sheet */ }
    }
    await Share.share({ title: 'Cetak foto', files: [uri], dialogTitle: IS_ANDROID ? 'Pilih aplikasi cetak printer Anda' : 'Pilih "Print" lalu printer Anda' });
    return true;
  },
  async share(p, title) {
    const { uri } = await Filesystem.getUri({ path: full(p), directory: DIR });
    await Share.share({ title: title || 'Foto', files: [uri], dialogTitle: IS_ANDROID ? 'Kirim foto lewat…' : undefined });
    return true;
  },
  // fetch is routed natively when CapacitorHttp is enabled in capacitor.config.json (no CORS issues).
  async http(req) {
    const res = await fetch(req.url, { method: req.method || 'GET', headers: req.headers, body: req.body });
    return { status: res.status, ok: res.ok, text: await res.text() };
  },
  // authUrl must already contain redirect_uri = reversed iOS client id scheme.
  oauth(authUrl) {
    return new Promise((resolve, reject) => {
      let handle;
      const redirectUri = new URL(authUrl).searchParams.get('redirect_uri');
      const done = (fn, v) => { handle?.remove?.(); Browser.close().catch(() => {}); fn(v); };
      App.addListener('appUrlOpen', ({ url }) => {
        if (!url.startsWith(redirectUri.split(':')[0])) return;
        const q = new URL(url.replace(/^([^:]+):\/*/, 'https://x/')).searchParams;
        if (q.get('code')) done(resolve, { code: q.get('code'), state: q.get('state'), redirectUri });
        else done(reject, new Error(q.get('error') || 'OAuth dibatalkan'));
      }).then((h) => { handle = h; });
      Browser.open({ url: authUrl }).catch(reject);
    });
  },
};
