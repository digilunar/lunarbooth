import { UI_THEMES, applyUiTheme } from '../store.js';
import { h, toast, PAPERS } from '../ui.js';
import { platform } from '../platform/index.js';
import { getSettings, saveSettings } from '../store.js';
import { listCameras, openCamera, stopStream, cameraError } from '../camera.js';
import { connect, disconnect, isConnected, driveSupported } from '../drive.js';
import { login, register, logout, isLoggedIn, cloudUser, cloudUrl, syncNow, DEFAULT_URL, accountInfo, removeDevice } from '../cloud.js';
import { accountPackage } from './admin.js';
import { securityBlock } from './security.js';
import { composePrint, samplePhoto, canvasToBlob } from '../imaging.js';
import { printFile } from '../ui.js';

export async function renderSettings(main, focus) {
  let s = getSettings();
  let stream = null;
  const save = (patch) => { s = saveSettings(patch); };
  const docLink = (topic) => h('a', { class: 'doc-link', href: '#/docs/' + topic }, '📖 Panduan');
  const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', { class: 'muted' }, hint));
  const SEC_IDS = { 'Akun Lunarbooth': 'akun', 'Foto & Sinkron': 'foto', 'Keamanan akun': 'keamanan', 'Penyimpanan': 'penyimpanan', 'Kamera': 'kamera', 'Printer': 'printer', 'Google Drive & Berbagi Online': 'drive', 'Mode Kiosk & Lainnya': 'kiosk' };
  const section = (title, icon, ...children) => h('section', { class: 'card settings-card', id: 'set-' + (SEC_IDS[title] || '') }, h('h2', {}, h('span', { class: 'ico' }, icon), title), ...children);

  // ---------- storage ----------
  const rootLabel = h('code', {}, await platform.rootLabel());
  const storage = section('Penyimpanan', '📁',
    h('p', { class: 'muted small' }, 'Setiap event disimpan sebagai folder terbuka: ', h('code', {}, 'Originals/'), ' (foto asli), ', h('code', {}, 'Prints/'), ' (hasil cetak), ', h('code', {}, 'GIF/'), ', ', h('code', {}, 'Assets/'), ' (desain), plus event.json & sessions.json.'),
    field('Folder utama', rootLabel),
    h('div', { class: 'row gap' },
      platform.caps.chooseRoot && h('button', { class: 'btn', onclick: async () => { const r = await platform.chooseRoot(); if (r) { rootLabel.textContent = r; toast('Folder diganti. Event di folder baru akan dimuat.', 'ok'); } } }, 'Ganti folder…'),
      platform.caps.openFolder && h('button', { class: 'btn ghost', onclick: () => platform.openPath('') }, '📂 Buka')),
    docLink('penyimpanan'));

  // ---------- camera ----------
  const camSel = h('select', { class: 'input' });
  const resSel = h('select', { class: 'input', onchange: (e) => { save({ resolution: e.target.value }); preview(); } },
    ['1280x720', '1920x1080', '2560x1440', '3840x2160'].map((r) => h('option', { value: r, selected: s.resolution === r }, r)));
  const vid = h('video', { class: 'cam-preview mirror', muted: true, playsinline: true });
  const camMsg = h('p', { class: 'muted small' });
  async function preview() {
    stopStream(stream);
    try {
      stream = await openCamera(vid, { deviceId: camSel.value || s.cameraId });
      camMsg.textContent = `Resolusi aktual: ${vid.videoWidth}×${vid.videoHeight}`;
      localStorage.setItem('lb-camera-ok', '1'); // setup checklist: camera verified on this device
      await fillCams();
    } catch (err) { camMsg.textContent = cameraError(err); }
  }
  async function fillCams() {
    const cams = await listCameras();
    const cur = camSel.value || s.cameraId;
    camSel.innerHTML = '';
    camSel.append(h('option', { value: '' }, 'Otomatis (default)'), ...cams.map((c) => h('option', { value: c.id, selected: c.id === cur }, c.label)));
  }
  camSel.onchange = () => { save({ cameraId: camSel.value }); preview(); };
  // phones & tablets: plain front/back choice (used when "Perangkat kamera" is Otomatis)
  const isMobile = platform.kind === 'android' || platform.kind === 'ios' || matchMedia('(pointer: coarse)').matches;
  const facingSeg = h('div', { class: 'seg-pick' }, [['user', '🤳 Depan (selfie)'], ['environment', '📷 Belakang']].map(([v, label]) =>
    h('button', { type: 'button', class: s.cameraFacing === v ? 'on' : '', onclick: (e) => {
      save({ cameraFacing: v, cameraId: '' }); camSel.value = '';
      facingSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); preview();
    } }, label)));
  const camera = section('Kamera', '📷',
    isMobile && field('Kamera HP / tablet', facingSeg),
    h('div', { class: 'grid2' }, field('Perangkat kamera', camSel), field('Resolusi', resSel)),
    vid, camMsg,
    docLink('kamera'));

  // ---------- printer ----------
  const prnSel = h('select', { class: 'input', onchange: (e) => save({ printer: { name: e.target.value } }) });
  async function fillPrinters() {
    const list = await platform.printers().catch(() => []);
    prnSel.innerHTML = '';
    if (platform.caps.printerList) prnSel.append(h('option', { value: '' }, '— Tampilkan dialog cetak setiap kali —'));
    for (const p of list) prnSel.append(h('option', { value: p.name, selected: p.name === s.printer.name }, `${p.displayName}${p.isDefault ? ' (default)' : ''}${/selphy/i.test(p.name) ? ' ★' : ''}`));
    const selphy = list.find((p) => /selphy/i.test(p.name));
    if (!s.printer.name && selphy && platform.caps.printerList) { prnSel.value = selphy.name; save({ printer: { name: selphy.name } }); toast('Canon SELPHY terdeteksi & dipilih', 'ok'); }
  }
  const paperSel = h('select', { class: 'input', onchange: (e) => save({ printer: { paper: e.target.value } }) },
    Object.entries(PAPERS).map(([k, p]) => h('option', { value: k, selected: s.printer.paper === k }, p.label)));
  const fitSel = h('select', { class: 'input', onchange: (e) => save({ printer: { fit: e.target.value } }) },
    h('option', { value: 'cover', selected: s.printer.fit === 'cover' }, 'Penuh / borderless (crop tipis)'),
    h('option', { value: 'contain', selected: s.printer.fit === 'contain' }, 'Utuh (mungkin ada tepi putih)'));
  async function testPrint() {
    try {
      const c = composePrint({ layout: 'strip4', design: { bgColor: '#fff', showText: true, title: 'Tes Cetak', subtitle: 'Lunarbooth', textColor: '#111', font: 'Georgia' } }, [0, 1, 2, 3].map((i) => samplePhoto(i)));
      await platform.fs.write('_test/test-print.jpg', await canvasToBlob(c));
      await printFile('_test', 'test-print.jpg', 1);
      toast('Tes cetak dikirim', 'ok');
    } catch (err) { toast('Gagal: ' + err.message, 'err', 6000); }
  }
  const printer = section('Printer', '🖨',
    field('Printer', prnSel),
    h('div', { class: 'grid2' }, field('Ukuran kertas', paperSel), field('Penyesuaian', fitSel)),
    h('div', { class: 'row gap' }, platform.caps.printerList && h('button', { class: 'btn ghost', onclick: fillPrinters }, '↻ Muat ulang'), h('button', { class: 'btn', onclick: testPrint }, 'Tes cetak')),
    docLink('cetak'));

  // ---------- google drive ----------
  const driveBody = h('div', {});
  function renderDrive() {
    s = getSettings();
    const d = s.drive;
    const inp = (key, ph, type = 'text') => h('input', { class: 'input', type, value: d[key] || '', placeholder: ph, oninput: (e) => save({ drive: { [key]: e.target.value.trim() } }) });
    driveBody.innerHTML = '';
    if (platform.kind === 'android') {
      driveBody.append(h('div', { class: 'note' }, 'Cadangan Drive belum tersedia di Android.'));
      return;
    }
    driveBody.append(
      isConnected()
        ? h('div', { class: 'note ok' }, '✅ Terhubung', d.email ? ` sebagai ${d.email}` : '', h('button', { class: 'btn sm ghost', onclick: () => { disconnect(); renderDrive(); toast('Google Drive diputus'); } }, 'Putuskan'))
        : h('div', { class: 'note' }, 'Belum terhubung.'),
      platform.kind === 'ios'
        ? field('iOS Client ID', inp('iosClientId', 'xxxx.apps.googleusercontent.com'), 'OAuth client tipe "iOS" di Google Cloud Console.')
        : h('div', { class: 'grid2' },
          field('Client ID', inp('clientId', 'xxxx.apps.googleusercontent.com')),
          field('Client Secret', inp('clientSecret', 'GOCSPX-…', 'password'))),
      h('div', { class: 'grid2' },
        field('Nama folder utama di Drive', h('input', { class: 'input', value: d.rootFolderName, oninput: (e) => save({ drive: { rootFolderName: e.target.value || 'Lunarbooth', rootFolderId: '' } }) })),
        field('Link di QR mengarah ke', h('select', { class: 'input', onchange: (e) => save({ drive: { linkTarget: e.target.value } }) },
          h('option', { value: 'file', selected: d.linkTarget === 'file' }, 'Foto sesi tamu'),
          h('option', { value: 'folder', selected: d.linkTarget === 'folder' }, 'Album/folder event')))),
      h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: d.uploadOriginals, onchange: (e) => save({ drive: { uploadOriginals: e.target.checked } }) }), h('i'), h('span', {}, 'Unggah juga foto asli')),
      h('div', { class: 'row gap' },
        h('button', { class: 'btn primary', onclick: async (e) => {
          const b = e.currentTarget; b.disabled = true; b.textContent = 'Menunggu login di browser…';
          try { const email = await connect(); toast(`Terhubung ${email}`, 'ok'); } catch (err) { toast(err.message, 'err', 7000); }
          renderDrive();
        } }, isConnected() ? 'Hubungkan ulang' : 'Hubungkan Google Drive')),
      docLink('drive'));
  }
  renderDrive();
  const drive = section('Google Drive & Berbagi Online', '☁', driveBody);

  // ---------- Lunarbooth account ----------
  const accBody = h('div', {});
  function renderAcc() {
    s = getSettings();
    accBody.innerHTML = '';
    accBody.className = '';
    const urlField = h('details', {}, h('summary', {}, 'Alamat server'),
      field('URL server', h('input', { class: 'input', value: s.cloud.url, placeholder: DEFAULT_URL, onchange: (e) => { save({ cloud: { url: e.target.value.trim().replace(/\/$/, '') } }); } }), 'Kosongkan untuk memakai ' + DEFAULT_URL));
    if (isLoggedIn()) {
      const u = cloudUser() || {};
      const packBox = h('div', {}, h('p', { class: 'muted small' }, 'Memuat paket…'));
      const loadPack = () => accountInfo().then((acc) => packBox.replaceChildren(accountPackage(acc, {
        onRemove: async (d) => { try { await removeDevice(d.id); toast(`${d.name} dikeluarkan`, 'ok'); loadPack(); } catch (err) { toast(err.message, 'err'); } },
      }))).catch((err) => packBox.replaceChildren(h('p', { class: 'muted small' }, 'Info paket belum bisa dimuat: ', err.message)));
      loadPack();
      accBody.className = 'acc-grid';
      accBody.append(
        h('div', { class: 'note ok' }, h('span', {}, '✅ Login sebagai ', h('b', {}, u.name || u.email), u.role === 'admin' ? ' (admin)' : '', h('br'), h('small', { class: 'muted' }, u.email, ' · ', cloudUrl())),
          h('button', { class: 'btn sm ghost', onclick: async () => { await logout(); toast('Logout berhasil'); renderAcc(); renderSync(); } }, 'Logout')),
        packBox,
        urlField);
      return;
    }
    let mode = 'login';
    const email = h('input', { class: 'input', type: 'email', placeholder: 'email@contoh.com', autocomplete: 'username' });
    const pass = h('input', { class: 'input', type: 'password', placeholder: 'minimal 8 karakter', autocomplete: 'current-password' });
    const name = h('input', { class: 'input', placeholder: 'Nama tim / studio' });
    const extra = h('div', { hidden: true }, field('Nama', name));
    const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Login');
    const switcher = h('a', { href: '#', class: 'small', onclick: (e) => {
      e.preventDefault(); mode = mode === 'login' ? 'register' : 'login';
      extra.hidden = mode === 'login'; submit.textContent = mode === 'login' ? 'Login' : 'Daftar';
      switcher.textContent = mode === 'login' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Login';
      pass.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    } }, 'Belum punya akun? Daftar');
    accBody.append(
      h('form', { onsubmit: async (e) => {
        e.preventDefault(); submit.disabled = true;
        try {
          const u = mode === 'login' ? await login(email.value.trim(), pass.value) : await register(email.value.trim(), pass.value, name.value.trim());
          toast(`Halo ${u.name}! Menyinkronkan…`, 'ok');
          renderAcc(); renderSync();
          syncNow().then((r) => { toast(`Sinkron selesai: ${r.up} naik, ${r.down} turun`, 'ok'); renderAcc(); }).catch((err) => toast(err.message, 'err'));
        } catch (err) { toast(err.message, 'err', 6000); submit.disabled = false; }
      } },
      field('Email', email), field('Password', pass), extra,
      h('div', { class: 'row gap between' }, submit, switcher)),
      urlField);
  }
  renderAcc();
  const account = section('Akun Lunarbooth', '👤', accBody);

  // ---------- sync & photos (own tab) ----------
  const syncBody = h('div', { class: 'col gap' });
  function renderSync() {
    s = getSettings();
    syncBody.innerHTML = '';
    if (!isLoggedIn()) {
      syncBody.append(h('div', { class: 'note' }, h('span', {}, 'Login dulu untuk menyimpan foto di server.'), h('a', { class: 'btn sm primary', href: '#/settings/akun' }, 'Login')));
      return;
    }
    const last = s.cloud.lastSync ? new Date(s.cloud.lastSync).toLocaleString('id-ID') : 'belum pernah';
    syncBody.append(
        h('div', { class: 'row gap wrap' },
          h('button', { class: 'btn primary', onclick: async (e) => {
            const b = e.currentTarget; b.disabled = true; b.textContent = 'Menyinkronkan…';
            try { const r = await syncNow(); toast(`Sinkron selesai: ${r.up} naik, ${r.down} turun${r.deleted ? `, ${r.deleted} dihapus` : ''}`, 'ok'); } catch (err) { toast(err.message, 'err'); }
            renderSync();
          } }, '⟳ Sinkron sekarang'),
          h('span', { class: 'muted small' }, 'Terakhir: ', last)),
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s.cloud.autoSync, onchange: (e) => save({ cloud: { autoSync: e.target.checked } }) }), h('i'), h('span', {}, 'Sinkron otomatis tiap beberapa menit')),
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s.cloud.uploadOriginals, onchange: (e) => save({ cloud: { uploadOriginals: e.target.checked } }) }), h('i'), h('span', {}, 'Unggah juga foto asli')),
        field('Kompres foto sebelum diunggah', h('select', { class: 'input', onchange: (e) => save({ cloud: { compress: e.target.value } }) },
          [['webp', 'WebP (paling hemat, disarankan)'], ['jpeg', 'JPG (lebih kecil, format paling umum)'], ['off', 'Tanpa kompres (ukuran asli)']].map(([v, l]) => h('option', { value: v, selected: (s.cloud.compress || 'webp') === v }, l))))
    );
  }
  renderSync();
  const syncCard = section('Foto & Sinkron', '☁', syncBody, docLink('akun'));

  // ---------- kiosk ----------
  const kiosk = section('Mode Kiosk & Lainnya', '🔒',
    field('Tema tampilan aplikasi', h('select', { class: 'input', onchange: (e) => { save({ uiTheme: e.target.value }); applyUiTheme(e.target.value); } },
      Object.entries(UI_THEMES).map(([k, v]) => h('option', { value: k, selected: s.uiTheme === k }, v))), 'Hanya untuk layar admin. Layar booth tamu tetap gelap.'),
    h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s.kiosk.fullscreen, onchange: (e) => save({ kiosk: { fullscreen: e.target.checked } }) }), h('i'), h('span', {}, 'Layar penuh saat booth berjalan')),
    h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s.sound, onchange: (e) => save({ sound: e.target.checked }) }), h('i'), h('span', {}, 'Suara hitung mundur & shutter')),
    h('div', { class: 'grid2' },
      field('PIN admin untuk keluar booth', h('input', { class: 'input', type: 'password', inputmode: 'numeric', value: s.kiosk.pin, placeholder: 'kosong = tanpa PIN', oninput: (e) => save({ kiosk: { pin: e.target.value } }) })),
      field('Kembali ke layar awal setelah (detik)', h('input', { class: 'input', type: 'number', min: 10, max: 600, value: s.kiosk.idleSeconds, oninput: (e) => save({ kiosk: { idleSeconds: Number(e.target.value) || 60 } }) }))),
    docLink('mulai'));

  // ---------- tabs ----------
  const tabs = [
    ['akun', '👤', 'Akun', account, true],
    ['foto', '☁', 'Foto & sinkron', syncCard, true],
    ['keamanan', '🔒', 'Keamanan', isLoggedIn() && section('Keamanan akun', '🔒', securityBlock(), docLink('keamanan')), isLoggedIn()],
    ['penyimpanan', '📁', 'Penyimpanan', storage, platform.kind !== 'web'],
    ['kamera', '📷', 'Kamera', camera, true],
    ['printer', '🖨', 'Printer', printer, true],
    ['drive', '☁', 'Google Drive', drive, driveSupported],
    ['kiosk', '⚙', 'Kiosk & tampilan', kiosk, true],
  ].filter((t) => t[4]);
  const current = (tabs.find((t) => t[0] === focus) || tabs[0])[0];
  const tabBar = h('div', { class: 'set-tabs', role: 'tablist', 'aria-label': 'Kategori pengaturan' },
    tabs.map(([id, ico, label]) => h('a', { class: `set-tab ${id === current ? 'on' : ''}`, href: `#/settings/${id}`, role: 'tab', 'aria-selected': id === current ? 'true' : 'false' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, ico), label)));
  const panel = tabs.find((t) => t[0] === current)[3];
  main.append(h('div', { class: 'page-head' }, h('div', {}, h('a', { href: '#/', class: 'muted small' }, '← Semua event'), h('h1', {}, 'Pengaturan'))),
    tabBar, h('div', { class: 'settings-panel', role: 'tabpanel' }, panel));
  tabBar.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (current === 'kamera') { fillCams(); preview(); }
  if (current === 'printer') fillPrinters();
  return () => stopStream(stream);
}
