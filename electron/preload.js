const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('boothNative', {
  fs: {
    write: call('fs:write'),
    read: call('fs:read'),
    list: call('fs:list'),
    mkdir: call('fs:mkdir'),
    exists: call('fs:exists'),
    remove: call('fs:remove'),
    rename: call('fs:rename'),
  },
  info: call('app:info'),
  chooseRoot: call('app:chooseRoot'),
  openPath: call('app:openPath'),
  showItem: call('app:showItem'),
  openExternal: call('app:openExternal'),
  fullscreen: call('win:fullscreen'),
  printers: call('print:list'),
  printImage: call('print:image'),
  http: call('http:request'),
  oauthLoopback: call('oauth:loopback'),
});
