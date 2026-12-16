// Generates Android launcher icons + splash screens from renderer/img/logo.svg.
// Run with Electron (needs a canvas):  npx electron scripts/make-android-icons.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const BG = '#1f1a24';

const pngSize = (file) => { const b = fs.readFileSync(file); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };

app.whenReady().then(async () => {
  setTimeout(() => app.exit(1), 60000);
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await w.loadURL('about:blank');
  const full = fs.readFileSync(path.join(ROOT, 'renderer', 'img', 'logo.svg'), 'utf8');
  const mark = full.replace(/<rect[^>]*\/>/, ''); // crescent + lens + sparkle only

  const jobs = [];
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    jobs.push({ file: `mipmap-${d}/ic_launcher.png`, w: 48 * k, h: 48 * k, kind: 'square' });
    jobs.push({ file: `mipmap-${d}/ic_launcher_round.png`, w: 48 * k, h: 48 * k, kind: 'round' });
    jobs.push({ file: `mipmap-${d}/ic_launcher_foreground.png`, w: 108 * k, h: 108 * k, kind: 'fg' });
  }
  for (const dir of fs.readdirSync(RES).filter((x) => x.startsWith('drawable'))) {
    const f = path.join(RES, dir, 'splash.png');
    if (fs.existsSync(f)) jobs.push({ file: `${dir}/splash.png`, ...pngSize(f), kind: 'splash' });
  }

  const out = await w.webContents.executeJavaScript(`(async () => {
    const load = async (svg) => { const i = new Image(); i.src = 'data:image/svg+xml;base64,' + btoa(svg); await i.decode(); return i; };
    const full = await load(${JSON.stringify(full)});
    const mark = await load(${JSON.stringify(mark)});
    const jobs = ${JSON.stringify(jobs)};
    const res = {};
    for (const j of jobs) {
      const c = document.createElement('canvas'); c.width = j.w; c.height = j.h; const x = c.getContext('2d');
      if (j.kind === 'square') x.drawImage(full, 0, 0, j.w, j.h);
      if (j.kind === 'round') { x.beginPath(); x.arc(j.w / 2, j.h / 2, j.w / 2, 0, Math.PI * 2); x.fillStyle = '${BG}'; x.fill(); const s = j.w * 0.92; x.drawImage(mark, (j.w - s) / 2, (j.h - s) / 2, s, s); }
      if (j.kind === 'fg') { const s = j.w * 0.70; x.drawImage(mark, (j.w - s) / 2, (j.h - s) / 2, s, s); } // keep inside the 66dp safe zone
      if (j.kind === 'splash') {
        x.fillStyle = '${BG}'; x.fillRect(0, 0, j.w, j.h);
        const s = Math.min(j.w, j.h) * 0.28; x.drawImage(full, (j.w - s) / 2, (j.h - s) / 2 - s * 0.15, s, s);
        const fs = Math.max(12, s * 0.22); x.textAlign = 'center'; x.textBaseline = 'top'; x.fillStyle = '#fff';
        x.font = '300 ' + fs + 'px Bahnschrift, "Segoe UI", sans-serif'; const a = x.measureText('Lunar').width;
        x.font = '700 ' + fs + 'px Bahnschrift, "Segoe UI", sans-serif'; const b = x.measureText('booth').width;
        const left = j.w / 2 - (a + b) / 2, y = (j.h + s) / 2 - s * 0.05;
        x.textAlign = 'left'; x.font = '300 ' + fs + 'px Bahnschrift, "Segoe UI", sans-serif'; x.fillText('Lunar', left, y);
        x.font = '700 ' + fs + 'px Bahnschrift, "Segoe UI", sans-serif'; x.fillText('booth', left + a, y);
      }
      res[j.file] = c.toDataURL('image/png');
    }
    return res;
  })()`);
  for (const [file, data] of Object.entries(out)) fs.writeFileSync(path.join(RES, file), Buffer.from(data.split(',')[1], 'base64'));
  const colors = path.join(RES, 'values', 'ic_launcher_background.xml');
  fs.writeFileSync(colors, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG.toUpperCase()}</color>\n</resources>\n`);
  console.log('android icons/splash written:', Object.keys(out).length);
  app.quit();
});
