// Browser fallback (dev preview / PWA): virtual file system in IndexedDB.
const DB_NAME = 'digilunar-booth';
let dbp;
function db() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('files', mode);
    const out = fn(t.objectStore('files'));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  });
}
const norm = (p) => String(p || '').replace(/^\/+|\/+$/g, '');
const urlCache = new Map();

async function keys() { return tx('readonly', (s) => s.getAllKeys()); }

export const webPlatform = {
  kind: 'web',
  caps: { openFolder: false, silentPrint: false, chooseRoot: false, printerList: false },
  fs: {
    async write(p, data) {
      const v = typeof data === 'string' ? data : data instanceof Blob ? data : new Blob([data]);
      urlCache.delete(norm(p));
      return tx('readwrite', (s) => s.put(v, norm(p)));
    },
    async readText(p) {
      const v = await tx('readonly', (s) => s.get(norm(p)));
      if (v == null) throw new Error('Not found: ' + p);
      return typeof v === 'string' ? v : v.text();
    },
    async readBytes(p) {
      const v = await tx('readonly', (s) => s.get(norm(p)));
      if (v == null) throw new Error('Not found: ' + p);
      return new Uint8Array(await (typeof v === 'string' ? new Blob([v]) : v).arrayBuffer());
    },
    async list(p) {
      const base = norm(p);
      const prefix = base ? base + '/' : '';
      const seen = new Map();
      for (const k of await keys()) {
        if (!k.startsWith(prefix)) continue;
        const rest = k.slice(prefix.length);
        const [head, ...tail] = rest.split('/');
        if (!head) continue;
        seen.set(head, seen.get(head) || tail.length > 0);
      }
      return [...seen].map(([name, isDir]) => ({ name, isDir }));
    },
    async mkdir() { /* implicit */ },
    async exists(p) {
      const k = norm(p);
      return (await keys()).some((x) => x === k || x.startsWith(k + '/'));
    },
    async remove(p) {
      const k = norm(p);
      const all = (await keys()).filter((x) => x === k || x.startsWith(k + '/'));
      return tx('readwrite', (s) => all.forEach((x) => s.delete(x)));
    },
    async rename(a, b) {
      const A = norm(a), B = norm(b);
      for (const k of (await keys()).filter((x) => x === A || x.startsWith(A + '/'))) {
        const v = await tx('readonly', (s) => s.get(k));
        await tx('readwrite', (s) => { s.put(v, B + k.slice(A.length)); s.delete(k); });
      }
    },
  },
  async url(p) {
    const k = norm(p);
    if (urlCache.has(k)) return urlCache.get(k);
    const v = await tx('readonly', (s) => s.get(k));
    if (v == null) return '';
    const u = URL.createObjectURL(typeof v === 'string' ? new Blob([v]) : v);
    urlCache.set(k, u);
    return u;
  },
  async rootLabel() { return 'Penyimpanan browser (IndexedDB)'; },
  async chooseRoot() { return null; },
  async openPath() { return false; },
  async showItem() { return false; },
  async openExternal(url) { window.open(url, '_blank', 'noopener'); },
  async fullscreen(on) {
    try { on ? await document.documentElement.requestFullscreen() : await document.exitFullscreen(); } catch { /* ignore */ }
    return !!document.fullscreenElement;
  },
  async printers() { return [{ name: '', displayName: 'Dialog cetak browser', isDefault: true }]; },
  async print(p, opts = {}) {
    const src = await this.url(p);
    const w = opts.widthMm || 100, h = opts.heightMm || 148;
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    document.body.appendChild(f);
    f.srcdoc = `<style>@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0}img{width:${w}mm;height:${h}mm;object-fit:cover;display:block}</style><img src="${src}">`;
    await new Promise((r) => (f.onload = r));
    const img = f.contentDocument.images[0];
    if (!img.complete) await new Promise((r) => (img.onload = r));
    f.contentWindow.print();
    setTimeout(() => f.remove(), 2000);
    return true;
  },
  async share(p, title) {
    const bytes = await this.fs.readBytes(p);
    const name = p.split('/').pop();
    const file = new File([bytes], name, { type: name.endsWith('.gif') ? 'image/gif' : 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title }); return true; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name; a.click();
    return true;
  },
  async http(req) {
    const res = await fetch(req.url, { method: req.method || 'GET', headers: req.headers, body: req.body });
    return { status: res.status, ok: res.ok, text: await res.text() };
  },
  async oauth() { throw new Error('Login Google Drive hanya tersedia di aplikasi Windows / iOS.'); },
};
