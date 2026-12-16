// Windows (Electron) platform adapter.
const N = window.boothNative;

async function toPayload(data) {
  if (typeof data === 'string') return data;
  if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return data;
}

export const electronPlatform = {
  kind: 'windows',
  caps: { openFolder: true, silentPrint: true, chooseRoot: true, printerList: true },
  fs: {
    write: async (p, data) => N.fs.write(p, await toPayload(data)),
    readText: (p) => N.fs.read(p, true),
    readBytes: (p) => N.fs.read(p, false),
    list: (p) => N.fs.list(p),
    mkdir: (p) => N.fs.mkdir(p),
    exists: (p) => N.fs.exists(p),
    remove: (p) => N.fs.remove(p),
    rename: (a, b) => N.fs.rename(a, b),
  },
  async url(p, bust) {
    return 'media://root/' + p.split('/').map(encodeURIComponent).join('/') + (bust ? `?v=${bust}` : '');
  },
  async rootLabel() { return (await N.info()).root; },
  chooseRoot: () => N.chooseRoot(),
  openPath: (p) => N.openPath(p),
  showItem: (p) => N.showItem(p),
  openExternal: (u) => N.openExternal(u),
  fullscreen: (on) => N.fullscreen(on),
  printers: () => N.printers(),
  print: (p, opts) => N.printImage(p, opts),
  http: (req) => N.http(req),
  oauth: (authUrl) => N.oauthLoopback(authUrl),
  async share() { return false; },
};
