// Guest-facing booth: welcome → (background / filter pick) → countdown & capture → disclaimer → survey
// → processing → sharing screen (print / QR / originals / retake / delete).
import { h, toast, qrSvg, beep, shutter, printFile, promptBox, confirmBox, readableInk } from '../ui.js';
import { platform } from '../platform/index.js';
import { getEvent, getSettings, updateSessions, newSessionId, SUBDIRS, listSessions } from '../store.js';
import { openCamera, stopStream, cameraError, liveTransform } from '../camera.js';
import { shotsFor, grabFrame, applyFilter, beautify, chromaKey, composePrint, encodeGif, canvasToBlob, loadImage, FILTERS, scaled } from '../imaging.js';
import { parseCube, applyLut } from '../lut.js';
import { isConnected, uploadSession } from '../drive.js';
import { isLoggedIn, uploadSessionCloud, shareLinkOf } from '../cloud.js';
import { loadTemplateImages, eventBase } from '../templates.js';
import { renderScreen, isActive } from '../welcomeScreen.js';
import { createAttendant } from '../attendant.js';
import { createHypeDeck, burst } from '../hype.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CSS_FILTER = {
  none: '', bw: 'grayscale(1) contrast(1.15)', noir: 'grayscale(1) contrast(1.45) brightness(0.95)',
  vintage: 'sepia(0.55) contrast(1.05)', warm: 'sepia(0.15) saturate(1.1)', cool: 'hue-rotate(-12deg) saturate(0.95)',
  vivid: 'saturate(1.4) contrast(1.1)', glam: 'brightness(1.05) saturate(0.95) blur(0.4px)', glamBw: 'grayscale(1) contrast(1.2) brightness(1.03) blur(0.4px)',
};
const MODE_INFO = { photo: ['📸', 'Foto'], gif: ['🎞', 'GIF'], boomerang: ['🔁', 'Boomerang'] };
const CANCELLED = 'cancelled';

export async function renderBooth(stage, id) {
  const ev = await getEvent(id);
  const settings = getSettings();
  const cap = ev.capture, shr = ev.sharing;
  let stream = null, alive = true, idleTimer = null, busy = false, cancelled = false;

  // Start the camera first, in parallel with loading assets, and show what is happening
  // (a silent black screen while the permission prompt waits looks like a broken app).
  const video = h('video', { class: 'live', autoplay: true, muted: true, playsinline: true });
  const bootMsg = h('p', {}, 'Jika muncul pertanyaan izin kamera, pilih ', h('b', {}, 'Izinkan'), '.');
  const boot = h('div', { class: 'booth-boot' },
    h('img', { src: 'img/mascot/luna-camera.svg', alt: '' }),
    h('h2', {}, 'Menyiapkan kamera…'), bootMsg);
  stage.append(boot);
  let camErr = null;
  const camReady = openCamera(video).then((s) => { stream = s; }, (err) => { camErr = err; });
  const slowHint = setTimeout(() => {
    bootMsg.replaceChildren(
      'Kamera belum aktif. Pastikan izin kamera untuk situs ini diizinkan: ketuk ikon di kiri alamat situs → ',
      h('b', {}, 'Izin / Setelan situs → Kamera → Izinkan'), ', lalu ',
      h('button', { class: 'btn sm', onclick: () => location.reload() }, 'Coba lagi'));
  }, 8000);

  // ---------- assets ----------
  const assetUrl = (rel) => (rel ? platform.url(`${ev.id}/${rel}`) : Promise.resolve(''));
  const img = (rel) => assetUrl(rel).then((u) => (u ? loadImage(u) : null)).catch(() => null);
  const gsList = [...new Set([ev.greenScreen.bgImage, ...(ev.greenScreen.backgrounds || [])].filter(Boolean))];
  const [bgImg, overlayImg, welcomeUrl, sayCheeseUrl, gsImgs, lut] = await Promise.all([
    img(ev.design.bgImage), img(ev.design.overlay), assetUrl(ev.welcome.bgImage), assetUrl(cap.sayCheese),
    ev.greenScreen.enabled ? Promise.all(gsList.map(img)) : [],
    ev.lut ? platform.fs.readText(`${ev.id}/${ev.lut}`).then(parseCube).catch((e) => { toast('LUT gagal dibaca: ' + e.message, 'warn'); return null; }) : null,
  ]);
  const gsUrls = ev.greenScreen.enabled ? await Promise.all(gsList.map(assetUrl)) : [];

  const customImages = ev.layout === 'custom' && ev.custom ? await loadTemplateImages(eventBase(ev.id), ev.custom) : null;
  const screenImages = new Map();
  if (ev.screen) {
    const names = [ev.screen.bgImage, ...ev.screen.elements.filter((e) => e.type === 'image').map((e) => e.src)].filter(Boolean);
    await Promise.all(names.map(async (n) => { try { screenImages.set(n, await loadImage(await platform.url(`${eventBase(ev.id)}/${n}`))); } catch { /* missing */ } }));
  }
  let screenView = null;
  const voice = await createAttendant(ev);

  // filters available to guests / cycling
  const allFilters = { ...Object.fromEntries(Object.entries(FILTERS).map(([k, f]) => [k, f.label])), ...(lut ? { lut: 'LUT kustom' } : {}) };
  const filterKeys = (ev.filterSet?.length ? ev.filterSet : Object.keys(allFilters)).filter((k) => allFilters[k]);
  const counter = (key, n) => {
    const k = `booth-${key}-${ev.id}`;
    const i = (+localStorage.getItem(k) || 0) % Math.max(1, n);
    localStorage.setItem(k, i + 1);
    return i;
  };

  // ---------- DOM ----------
  stage.style.setProperty('--accent', ev.welcome.accent || '#f43f5e');
  stage.style.setProperty('--accent-ink', readableInk(ev.welcome.accent || '#f43f5e')); // e.g. dark text on neon lime
  const rot = +cap.liveRotation || 0;
  {
    const parts = [];
    if (rot === 90 || rot === 270) Object.assign(video.style, { inset: 'auto', width: '100vh', height: '100vw', left: '50%', top: '50%' }), parts.push('translate(-50%,-50%)');
    parts.push(...liveTransform(ev, settings));
    video.style.transform = parts.join(' ');
  }
  const layer = h('div', { class: 'booth-layer' });
  const flash = h('div', { class: 'flash' });
  const hypeLayer = h('div', { class: 'hype-layer' }); // survives setState()
  const exitBtn = h('button', { class: 'booth-exit', title: 'Keluar (admin)', onclick: exit }, '⚙');
  stage.append(h('div', { class: 'booth' }, video, layer, hypeLayer, flash, exitBtn));
  if (ev.screen?.elements.some((e) => e.type === 'lock' && !e.hidden)) exitBtn.classList.add('ghosted');

  await camReady;
  clearTimeout(slowHint);
  boot.remove();
  // left the booth while the permission prompt was open: release the camera
  if (!stage.isConnected) { stopStream(stream); return () => {}; }
  // Orientation: a welcome screen designed landscape should run landscape (and vice versa).
  const wantLandscape = ev.screen ? ev.screen.w > ev.screen.h : null;
  const lockOrientation = () => { if (wantLandscape !== null) screen.orientation?.lock?.(wantLandscape ? 'landscape' : 'portrait').catch(() => {}); };
  let rotateDismissed = false;
  const rotateHint = h('div', { class: 'rotate-hint', hidden: true },
    h('div', { class: 'rotate-ico' }, '📱'),
    h('h2', {}, wantLandscape ? 'Putar HP ke posisi mendatar' : 'Putar HP ke posisi tegak'),
    h('p', {}, 'Tampilan awal event ini didesain ', wantLandscape ? 'mendatar (landscape).' : 'tegak (portrait).'),
    h('button', { class: 'btn ghost', onclick: () => { rotateDismissed = true; checkOrientation(); } }, 'Tetap seperti ini'));
  stage.querySelector('.booth')?.append(rotateHint);
  function checkOrientation() {
    const touch = matchMedia('(pointer: coarse)').matches;
    rotateHint.hidden = !touch || wantLandscape === null || rotateDismissed || (innerWidth > innerHeight) === wantLandscape;
  }
  addEventListener('resize', checkOrientation);
  checkOrientation();

  // Fullscreen only after the camera prompt is answered (Chrome hides permission prompts in fullscreen).
  // Browsers also need a tap for fullscreen (and orientation lock needs fullscreen), so retry on the first touch.
  if (settings.kiosk.fullscreen) {
    platform.fullscreen(true).then(lockOrientation);
    if (platform.kind === 'web') stage.addEventListener('pointerdown', () => { if (!document.fullscreenElement) platform.fullscreen(true).then(lockOrientation); else lockOrientation(); }, { once: true });
  } else lockOrientation();

  if (camErr) {
    const err = camErr;
    layer.innerHTML = '';
    layer.append(h('div', { class: 'booth-center' },
      h('h2', {}, '📷 ' + cameraError(err)),
      h('div', { class: 'row gap center' },
        h('button', { class: 'btn lg', onclick: () => location.reload() }, 'Coba lagi'),
        h('a', { class: 'btn lg ghost', href: '#/settings', onclick: () => platform.fullscreen(false) }, 'Pengaturan kamera'))));
    // stop here: the welcome screen must not cover the error
    return () => { alive = false; if (settings.kiosk.fullscreen) platform.fullscreen(false); };
  }

  let tapResolve = null;
  const onKey = (e) => {
    if (e.key === 'Escape') { exit(); return; }
    // USB buzzer / foot pedal / presenter remote usually sends Space or Enter.
    if (e.key !== ' ' && e.key !== 'Enter') return;
    const st = layer.dataset.state;
    if (st === 'welcome') { e.preventDefault(); begin(ev.mode); }
    else if (st === 'tap' && tapResolve) { e.preventDefault(); tapResolve(); }
    else if (st === 'review') { e.preventDefault(); finish(); }
  };
  document.addEventListener('keydown', onKey);

  const CAPTURE_STATES = ['countdown', 'captured', 'tap', 'capture', 'cheese'];
  function setState(name, ...children) {
    layer.dataset.state = name;
    layer.className = `booth-layer s-${name}`;
    layer.innerHTML = '';
    layer.append(...children.flat().filter(Boolean));
    video.style.visibility = !cap.showLive && CAPTURE_STATES.includes(name) ? 'hidden' : '';
    if (CAPTURE_STATES.includes(name) && cap.cancelButton) {
      layer.append(h('button', { class: 'cap-cancel', title: 'Batalkan', onclick: (e) => { e.stopPropagation(); cancelled = true; tapResolve?.(); } }, '✕'));
    }
  }
  function resetIdle(fn, sec = settings.kiosk.idleSeconds || 60) {
    clearTimeout(idleTimer);
    if (fn) idleTimer = setTimeout(() => alive && fn(), sec * 1000);
  }

  async function exit() {
    const pin = getSettings().kiosk.pin;
    if (pin) {
      const r = await promptBox('PIN admin', [{ label: 'Masukkan PIN untuk keluar', type: 'password', inputmode: 'numeric' }]);
      if (!r) return;
      if (r[0] !== pin) { toast('PIN salah', 'err'); return; }
    }
    location.hash = `#/event/${encodeURIComponent(ev.id)}`;
  }

  // ---------------- welcome ----------------
  function welcome() {
    if (!alive) return;
    resetIdle();
    video.style.filter = '';
    if (ev.screen) return customWelcome();
    const bg = welcomeUrl ? h('div', { class: 'welcome-bg', style: { backgroundImage: `url("${welcomeUrl}")` } }) : h('div', { class: 'welcome-bg blur' });
    const buttons = ev.allowModeSelect
      ? h('div', { class: 'mode-pick' }, Object.entries(MODE_INFO).map(([k, [ico, label]]) =>
        h('button', { class: 'mode-btn', onclick: () => begin(k) }, h('span', { class: 'ico' }, ico), label)))
      : h('button', { class: 'start-btn', onclick: () => begin(ev.mode) }, h('span', {}, MODE_INFO[ev.mode]?.[0] || '📸'), 'Mulai');
    setState('welcome', bg,
      h('div', { class: 'welcome' },
        h('h1', {}, ev.welcome.headline || 'Sentuh untuk mulai'),
        ev.welcome.sub && h('p', {}, ev.welcome.sub),
        buttons));
    if (!ev.allowModeSelect) layer.querySelector('.welcome-bg').onclick = () => begin(ev.mode);
  }

  async function customWelcome() {
    screenView?.dispose();
    // latest photos feed the animated gallery button
    let photos = [];
    if (ev.screen.elements.some((e) => e.type === 'gallery' && e.look === 'photos' && isActive(e))) {
      try {
        const recent = (await listSessions(ev.id)).filter((s) => s.print).reverse().slice(0, 10);
        photos = await Promise.all(recent.map((s) => platform.url(`${ev.id}/${s.print}`)));
      } catch { /* no photos yet: the icon is shown */ }
      if (!alive) return;
    }
    screenView = renderScreen(ev.screen, ev, {
      images: screenImages,
      photos,
      onAction: (a) => {
        if (a.type === 'mode') begin(a.mode);
        else if (a.type === 'gallery') guestGallery();
        else if (a.type === 'lock') exit();
      },
    });
    const modes = ev.screen.elements.filter((e) => e.type === 'button' && isActive(e));
    // With a single mode button, tapping anywhere starts the session.
    if (modes.length === 1) screenView.root.addEventListener('click', () => begin(modes[0].mode));
    setState('welcome', screenView.root);
    requestAnimationFrame(screenView.fit);
  }

  async function guestGallery() {
    resetIdle(welcome, 90);
    const list = (await listSessions(ev.id)).filter((s) => s.print).reverse().slice(0, 60);
    const grid = h('div', { class: 'gg-grid' });
    const view = h('div', { class: 'gg' },
      h('div', { class: 'gg-head' }, h('h2', {}, '📸 Galeri ', ev.name), h('button', { class: 'act ghost', onclick: welcome }, '✕ Tutup')),
      list.length ? grid : h('p', { class: 'center muted' }, 'Belum ada foto. Jadilah yang pertama! 🎉'));
    for (const s of list) {
      const im = h('img', { loading: 'lazy' });
      platform.url(`${ev.id}/${s.gif || s.print}`).then((u) => (im.src = u));
      grid.append(h('button', { class: 'gg-item', onclick: () => openOne(s, im.src) }, im));
    }
    function openOne(s, src) {
      resetIdle(welcome, 90);
      // reprint from the guest gallery, with the same per-session / per-event limits as the sharing screen
      const P = ev.print;
      const perSession = P.limitEnabled ? Math.max(0, +P.perSession || 0) : (P.maxCopies || 4);
      const printMsg = h('small', { class: 'gg-print-msg', hidden: true });
      const leftFor = async () => {
        const all = await listSessions(ev.id);
        const mine = all.find((x) => x.id === s.id)?.prints || 0;
        const eventLeft = P.limitEnabled ? Math.max(0, (+P.perEvent || 0) - all.reduce((a, x) => a + (x.prints || 0), 0)) : Infinity;
        return Math.min(perSession - mine, eventLeft);
      };
      const showLimit = (left) => {
        if (left > 0) return false;
        printBtn.disabled = true; printMsg.hidden = false;
        printMsg.textContent = P.limitEnabled && perSession > 0 ? 'Batas cetak untuk foto ini sudah tercapai' : 'Batas cetak event tercapai';
        return true;
      };
      const printBtn = P.enabled && s.print && h('button', { class: 'act primary', onclick: async () => {
        resetIdle(welcome, 90);
        const left = await leftFor();
        if (showLimit(left)) return;
        printBtn.disabled = true; printBtn.textContent = 'Mencetak…';
        try {
          const sent = await printFile(ev.id, s.print, 1, s.id, { max: left });
          if (sent) toast(`Dikirim ke printer (${sent} lembar)`, 'ok');
        } catch (err) { toast('Cetak gagal: ' + err.message, 'err', 6000); }
        printBtn.disabled = false; printBtn.textContent = '🖨 Cetak';
        showLimit(await leftFor());
      } }, '🖨 Cetak');
      if (printBtn) leftFor().then(showLimit);
      const box = h('div', { class: 'gg-one', onclick: (e) => { if (e.target === box) box.remove(); } },
        h('div', { class: 'gg-one-in' },
          h('img', { src }),
          h('div', { class: 'col gap center gg-one-side' },
            shareLinkOf(s) ? [qrSvg(shareLinkOf(s), 240), h('p', {}, 'Scan untuk unduh')] : h('p', { class: 'muted' }, 'Belum tersedia online'),
            printBtn, printMsg,
            h('button', { class: 'act ghost', onclick: () => box.remove() }, '← Kembali'))));
      view.append(box);
    }
    setState('guestgallery', view);
  }

  // ---------------- pre-capture choices ----------------
  /** Entry point from the welcome screen. */
  function begin(mode) {
    if (busy || !stream) return;
    const opts = { mode, filter: ev.filter, bg: 0 };
    voice.say('start');
    if (ev.greenScreen.enabled && gsImgs.length > 1) {
      if (ev.greenScreen.choose === 'cycle') opts.bg = counter('bg', gsImgs.length);
      else if (ev.greenScreen.choose === 'guest') return chooseBackground(opts);
    }
    afterBackground(opts);
  }
  function afterBackground(opts) {
    if (ev.allowFilterSelect) return chooseFilter(opts);
    if (ev.filterCycle && filterKeys.length) opts.filter = filterKeys[counter('filter', filterKeys.length)];
    startSession(opts);
  }

  function chooseBackground(opts) {
    resetIdle(welcome, 45);
    const grid = h('div', { class: 'bg-pick' }, gsUrls.map((u, i) =>
      h('button', { class: 'bg-opt', style: { backgroundImage: `url("${u}")` }, onclick: () => { opts.bg = i; afterBackground(opts); } })));
    setState('filter', h('div', { class: 'filter-panel' }, h('h2', {}, 'Pilih latar'), grid,
      h('button', { class: 'btn lg ghost', onclick: welcome }, '← Kembali')));
  }

  function chooseFilter(opts) {
    // guests can always pick "Normal" (no filter); it is the default unless the event sets another one
    const choices = ['none', ...filterKeys.filter((k) => k !== 'none')];
    let chosen = choices.includes(ev.filter) ? ev.filter : 'none';
    resetIdle(welcome, 30);
    const preview = (k) => { video.style.filter = CSS_FILTER[k] || ''; };
    const chips = h('div', { class: 'filter-chips' }, choices.map((k) =>
      h('button', { class: `fchip ${k === chosen ? 'on' : ''}`, onclick: (e) => {
        chosen = k; preview(k);
        chips.querySelectorAll('.fchip').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on');
      } }, allFilters[k])));
    preview(chosen);
    setState('filter', h('div', { class: 'filter-panel' }, h('h2', {}, 'Pilih filter'), chips,
      h('div', { class: 'row gap center' },
        h('button', { class: 'btn lg ghost', onclick: welcome }, '← Kembali'),
        h('button', { class: 'start-btn sm', onclick: () => startSession({ ...opts, filter: chosen }) }, 'Ambil foto'))));
  }

  // ---------------- capture ----------------
  const check = () => { if (!alive || cancelled) throw new Error(CANCELLED); };
  async function countdown(sec, label, strip) {
    for (let n = sec; n > 0; n--) {
      check();
      setState('countdown', h('div', { class: 'shot-label' }, label), h('div', { class: 'count', key: n }, n), cap.thumbnails && strip);
      beep(n === 1 ? 1320 : 880);
      await sleep(1000);
    }
    check();
  }
  function waitTap(label, strip) {
    return new Promise((resolve) => {
      tapResolve = () => { tapResolve = null; resolve(); };
      setState('tap', h('div', { class: 'shot-label' }, label),
        h('button', { class: 'start-btn', onclick: () => tapResolve?.() }, h('span', {}, '📸'), 'Ketuk'),
        cap.thumbnails && strip);
    }).then(check);
  }
  async function sayCheese() {
    if (!sayCheeseUrl) return;
    setState('cheese', h('img', { class: 'say-cheese', src: sayCheeseUrl }));
    await sleep(550);
  }
  function doFlash() {
    if (cap.flashWhite) { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); }
    shutter();
  }
  const grab = (maxW) => grabFrame(video, ev.mirrorPhoto, maxW, rot, !!cap.flipVPhoto);

  /** Untouched copy of a frame (processing filters/keys canvases in place). */
  const cloneCanvas = (c) => { const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; k.getContext('2d').drawImage(c, 0, 0); return k; };

  // the last session's raw shots, so a retake can replace only some of them
  let lastTake = null;

  /** Countdown + capture of photo i of n; returns the frame. */
  async function captureShot(i, n, mode, strip, hype, label) {
    if (!cap.autoTrigger) await waitTap(`${label} — ketuk saat siap`, strip);
    if (voice.enabled) { setState('countdown', h('div', { class: 'shot-label' }, label), cap.thumbnails && strip); await voice.say('before', i, n, { wait: true }); }
    check();
    await countdown(i === 0 ? ev.countdown : (ev.countdownOthers ?? Math.min(ev.countdown, 3)), label, strip);
    await sayCheese();
    check();
    doFlash();
    const c = grab(mode === 'gif' ? 1600 : 2400);
    const t = scaled(c, 200); t.className = 'shot-thumb';
    strip.append(t);
    voice.say('after', i, n);
    return c;
  }

  async function startSession({ mode, filter, bg }) {
    if (busy || !stream) return;
    busy = true; cancelled = false;
    resetIdle();
    video.style.filter = CSS_FILTER[filter] || '';
    const n = shotsFor({ ...ev, mode });
    const shots = [];
    const strip = h('div', { class: 'shot-strip' });
    const hype = createHypeDeck(ev); // new random order every session
    try {
      if (mode === 'boomerang') {
        if (!cap.autoTrigger) await waitTap('Ketuk untuk mulai merekam', strip);
        if (voice.enabled) { setState('countdown', h('div', { class: 'shot-label' }, 'Bersiap…')); await voice.say('before', 0, 1, { wait: true }); }
        await countdown(ev.countdown, 'Boomerang — bergeraklah!');
        setState('capture', h('div', { class: 'rec' }, '● REC'));
        const frames = ev.boomerang.frames || 14;
        const every = Math.max(3, Math.round(650 / (ev.boomerang.interval || 110)));
        for (let i = 0; i < frames; i++) {
          check();
          if (hype.enabled && i % every === 0) burst(hypeLayer, hype.next('record'));
          shots.push(grab(960)); await sleep(ev.boomerang.interval || 110);
        }
        doFlash();
      } else {
        for (let i = 0; i < n; i++) {
          const label = n > 1 ? `Foto ${i + 1} dari ${n}` : 'Senyum!';
          shots.push(await captureShot(i, n, mode, strip, hype, label));
          const cheer = hype.enabled ? hype.next('photo') : 'Mantap!';
          if (hype.enabled) burst(hypeLayer, cheer, { big: true });
          setState('captured', cap.thumbnails && strip, h('div', { class: 'shot-label' }, n > 1 && i < n - 1 ? 'Bersiap untuk foto berikutnya…' : cheer));
          await sleep(Math.max(500, (ev.shotPause || 1.2) * 1000));
        }
      }
      video.style.filter = '';
      check();
      if (ev.disclaimer.enabled && !(await disclaimer())) throw new Error(CANCELLED);
      const answers = ev.survey.enabled && ev.survey.questions.length ? await survey() : null;
      setState('processing', h('div', { class: 'booth-center' }, h('div', { class: 'spinner' }), h('h2', {}, 'Sedang memproses foto…')));
      voice.say('processing');
      await sleep(30);
      lastTake = { mode, filter, bg, answers, shots: shots.map(cloneCanvas) };
      const session = await process(mode, filter, shots, bg, answers);
      review(session);
    } catch (err) {
      video.style.filter = '';
      if (err.message !== CANCELLED) { console.error(err); toast('Gagal memproses: ' + err.message, 'err', 6000); }
      welcome();
    } finally {
      busy = false; tapResolve = null;
    }
  }

  // ---------------- disclaimer & survey ----------------
  function disclaimer() {
    const d = ev.disclaimer;
    resetIdle(() => answer(false), 90);
    let answer;
    const p = new Promise((r) => (answer = (v) => { clearTimeout(idleTimer); r(v); }));
    setState('form', h('div', { class: 'guest-card' },
      h('h2', {}, d.title || 'Persetujuan'),
      h('div', { class: 'guest-text' }, d.text || ''),
      d.warning && h('p', { class: 'guest-warn' }, '⚠ ', d.warning),
      h('div', { class: 'row gap' },
        h('button', { class: 'act ghost', onclick: () => answer(false) }, d.cancel || 'Batal'),
        h('button', { class: 'act primary', onclick: () => answer(true) }, d.agree || 'Setuju'))));
    return p;
  }

  function survey() {
    const S = ev.survey, qs = S.questions.filter((q) => q.q);
    const answers = qs.map(() => '');
    return new Promise((resolve) => {
      let i = 0;
      const skipAll = () => resolve(answers);
      function page() {
        resetIdle(skipAll, 90);
        const q = qs[i];
        const last = i === qs.length - 1;
        const nextBtn = h('button', { class: 'act primary', onclick: next }, last ? S.finish || 'Selesai' : S.next || 'Berikutnya');
        const valid = () => { nextBtn.disabled = q.required && !String(answers[i]).trim(); };
        let input;
        if (q.type === 'text') {
          input = h('input', { class: 'guest-input', value: answers[i], placeholder: 'Ketik jawaban…', oninput: (e) => { answers[i] = e.target.value; valid(); }, onkeydown: (e) => { if (e.key === 'Enter') { e.stopPropagation(); if (!nextBtn.disabled) next(); } } });
        } else {
          input = h('div', { class: 'guest-opts' }, (q.options || []).filter(Boolean).map((o) =>
            h('button', { class: `guest-opt ${answers[i] === o ? 'on' : ''}`, onclick: (e) => {
              answers[i] = o; valid();
              input.querySelectorAll('.guest-opt').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on');
            } }, o)));
        }
        setState('form', h('div', { class: 'guest-card' },
          h('div', { class: 'muted small' }, `${i + 1} / ${qs.length}`),
          h('h2', {}, q.q, q.required ? ' *' : ''),
          input,
          h('div', { class: 'row gap' },
            i > 0 && h('button', { class: 'act ghost', onclick: () => { i--; page(); } }, S.prev || 'Sebelumnya'),
            nextBtn)));
        valid();
        if (q.type === 'text') setTimeout(() => input.focus(), 50);
      }
      function next() { if (i < qs.length - 1) { i++; page(); } else { clearTimeout(idleTimer); resolve(answers); } }
      page();
    }).then((a) => qs.map((q, k) => ({ q: q.q, a: a[k] })));
  }

  // ---------------- processing ----------------
  function filterCanvas(c, filter) {
    if (ev.beauty > 0) beautify(c, ev.beauty);
    if (filter === 'lut') applyLut(c, lut);
    else applyFilter(c, filter);
  }

  async function process(mode, filter, shots, bg, survey) {
    const sid = newSessionId();
    const gs = gsImgs[bg] || gsImgs[0] || null;
    for (const c of shots) {
      if (ev.greenScreen.enabled) chromaKey(c, gs, ev.greenScreen.strength);
      filterCanvas(c, filter);
    }
    const base = `${ev.id}`;
    const session = { id: sid, time: Date.now(), mode, filter, originals: [], print: '', gif: '', prints: 0 };
    if (survey) session.survey = survey;
    if (ev.disclaimer.enabled) session.disclaimer = true;

    // originals
    const origs = mode === 'boomerang' ? [shots[Math.floor(shots.length / 2)]] : shots;
    for (let i = 0; i < origs.length; i++) {
      const rel = `${SUBDIRS.originals}/${sid}_${i + 1}.jpg`;
      await platform.fs.write(`${base}/${rel}`, await canvasToBlob(origs[i], 'image/jpeg', 0.95));
      session.originals.push(rel);
    }
    // print (survey answers can be bound to template text)
    const printEv = survey ? { ...ev, _answers: survey.map((x) => x.a) } : ev;
    const printCanvas = composePrint(printEv, origs, { bg: bgImg, overlay: overlayImg, images: customImages });
    session.print = `${SUBDIRS.prints}/${sid}.jpg`;
    await platform.fs.write(`${base}/${session.print}`, await canvasToBlob(printCanvas, 'image/jpeg', 0.95));
    // gif
    if (mode === 'gif' || mode === 'boomerang' || (mode === 'photo' && ev.alsoGif && shots.length > 1)) {
      const frames = mode === 'boomerang' ? [...shots, ...shots.slice(1, -1).reverse()] : shots;
      const blob = encodeGif(frames, mode === 'boomerang' ? 70 : ev.gif.delay);
      session.gif = `${SUBDIRS.gifs}/${sid}.gif`;
      await platform.fs.write(`${base}/${session.gif}`, blob);
    }
    await updateSessions(ev.id, (list) => [...list, session]);
    return session;
  }

  async function removeSession(session) {
    await updateSessions(ev.id, (list) => list.filter((x) => x.id !== session.id));
    for (const rel of [session.print, session.gif, ...session.originals].filter(Boolean)) await platform.fs.remove(`${ev.id}/${rel}`).catch(() => {});
  }

  function finish() {
    voice.say('end');
    welcome();
  }

  // ---------------- retake: pick photos to redo ----------------
  function retakePicker(session) {
    const chosen = new Set();
    resetIdle(() => review(session, { revisit: true }), 60);
    const go = h('button', { class: 'act primary', disabled: true, onclick: () => retakeSelected(session, [...chosen].sort((a, b) => a - b)) }, 'Pilih foto dulu');
    const sync = () => {
      go.disabled = !chosen.size;
      go.textContent = chosen.size ? `↻ Ulangi ${chosen.size} foto` : 'Pilih foto dulu';
      resetIdle(() => review(session, { revisit: true }), 60);
    };
    const tiles = lastTake.shots.map((c, i) => {
      const t = scaled(c, 360);
      const tile = h('button', { type: 'button', class: 'rt-tile', 'aria-pressed': 'false', onclick: () => {
        chosen.has(i) ? chosen.delete(i) : chosen.add(i);
        tile.classList.toggle('on', chosen.has(i)); tile.setAttribute('aria-pressed', String(chosen.has(i))); sync();
      } }, t, h('span', { class: 'rt-no' }, i + 1), h('span', { class: 'rt-check' }, '↻'));
      return tile;
    });
    setState('form', h('div', { class: 'guest-card retake-card' },
      h('h2', {}, 'Foto mana yang mau diulang?'),
      h('p', { class: 'guest-text center' }, 'Ketuk satu atau beberapa foto. Foto lainnya tetap dipakai.'),
      h('div', { class: `rt-grid rt-${Math.min(tiles.length, 4)}` }, tiles),
      h('div', { class: 'rt-actions' },
        h('button', { class: 'act ghost', onclick: () => review(session, { revisit: true }) }, '← Kembali'),
        h('button', { class: 'act ghost', onclick: () => retakeSelected(session, lastTake.shots.map((_, i) => i)) }, 'Ulangi semua'),
        go)));
  }

  async function retakeSelected(session, indices) {
    if (busy || !stream || !indices.length) return;
    busy = true; cancelled = false;
    clearTimeout(idleTimer);
    const take = lastTake, n = take.shots.length;
    video.style.filter = CSS_FILTER[take.filter] || '';
    const strip = h('div', { class: 'shot-strip' });
    const hype = createHypeDeck(ev);
    const next = take.shots.slice();
    try {
      for (let k = 0; k < indices.length; k++) {
        const i = indices[k];
        next[i] = await captureShot(i, n, take.mode, strip, hype, `Ulang foto ${i + 1}`);
        const cheer = hype.enabled ? hype.next('photo') : 'Mantap!';
        if (hype.enabled) burst(hypeLayer, cheer, { big: true });
        setState('captured', cap.thumbnails && strip, h('div', { class: 'shot-label' }, k < indices.length - 1 ? 'Bersiap untuk foto berikutnya…' : cheer));
        await sleep(Math.max(500, (ev.shotPause || 1.2) * 1000));
      }
      video.style.filter = '';
      check();
      setState('processing', h('div', { class: 'booth-center' }, h('div', { class: 'spinner' }), h('h2', {}, 'Sedang memproses foto…')));
      voice.say('processing');
      await sleep(30);
      lastTake = { ...take, shots: next.map(cloneCanvas) };
      const fresh = await process(take.mode, take.filter, next, take.bg, take.answers);
      await removeSession(session); // only after the new one is safely saved
      review(fresh);
    } catch (err) {
      video.style.filter = '';
      if (err.message !== CANCELLED) { console.error(err); toast('Gagal memproses: ' + err.message, 'err', 6000); }
      review(session, { revisit: true }); // keep the previous result
    } finally {
      busy = false; tapResolve = null;
    }
  }

  // ---------------- sharing screen ----------------
  async function review(session, { revisit = false } = {}) {
    // coming back (from the retake picker): use the stored copy, which has the upload links
    if (revisit) session = (await listSessions(ev.id)).find((x) => x.id === session.id) || session;
    let printed = 0;
    const timeout = Math.max(10, +shr.timeout || 60);
    const idle = () => resetIdle(finish, timeout);
    const printUrl = await platform.url(`${ev.id}/${session.print}`, session.id);
    const gifUrl = session.gif ? await platform.url(`${ev.id}/${session.gif}`, session.id) : '';
    const media = h('img', { class: 'review-img', src: gifUrl || printUrl });
    const show = (src) => { media.src = src; idle(); };
    const mediaToggle = gifUrl && h('div', { class: 'seg' },
      h('button', { class: 'on', onclick: (e) => { show(gifUrl); seg(e); } }, 'GIF'),
      h('button', { onclick: (e) => { show(printUrl); seg(e); } }, 'Cetak'));
    function seg(e) { e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); }

    // originals thumbnails (bottom-left)
    let originals = null;
    if (shr.showOriginals && session.originals.length) {
      originals = h('div', { class: 'orig-strip' });
      const mk = (src, label) => h('button', { class: 'orig-thumb', title: label, onclick: () => show(src) }, h('img', { src }));
      originals.append(mk(gifUrl || printUrl, 'Hasil'));
      for (const rel of session.originals) originals.append(mk(await platform.url(`${ev.id}/${rel}`, session.id), 'Foto asli'));
    }

    // QR
    const qrBox = h('div', { class: 'qr-box' });
    // server (Lunarbooth) is the primary share target; Google Drive is the backup
    const useCloud = isLoggedIn();
    const canQr = ev.share.showQr && (useCloud || (ev.share.autoUpload && isConnected()));
    const qrToggle = canQr && !shr.qrOnScreen && h('button', { class: 'act', onclick: (e) => { qrBox.hidden = !qrBox.hidden; e.currentTarget.classList.toggle('primary', !qrBox.hidden); idle(); } }, '📱 QR code');
    if (qrToggle) qrBox.hidden = true;
    if (canQr) {
      qrBox.append(h('div', { class: 'spinner sm' }), h('p', {}, 'Menyiapkan link foto…'));
      let cloudOk = false;
      const upload = revisit && shareLinkOf(session) ? Promise.resolve(session)
        : !navigator.onLine ? Promise.reject(new Error('offline'))
        : useCloud ? uploadSessionCloud(ev.id, session).then((up) => { cloudOk = true; return up; })
          .catch((err) => (ev.share.autoUpload && isConnected() ? uploadSession(ev.id, session) : Promise.reject(err)))
          : uploadSession(ev.id, session);
      // Drive backup copy in the background (the queue retries later if this fails)
      upload.then((up) => { if (cloudOk && ev.share.autoUpload && isConnected()) return uploadSession(ev.id, up); }).catch(() => {});
      upload
        .then((up) => {
          if (!alive || layer.dataset.sid !== session.id) return;
          qrBox.innerHTML = '';
          qrBox.append(qrSvg(shareLinkOf(up), 220), h('p', {}, 'Scan untuk unduh foto'));
        })
        .catch(() => {
          if (!alive || layer.dataset.sid !== session.id) return;
          qrBox.innerHTML = '';
          const album = ev.cloud?.album || ev.drive?.link;
          if (album) qrBox.append(qrSvg(album, 200), h('p', {}, 'Koneksi lambat — scan untuk album event. Foto Anda akan muncul sebentar lagi.'));
          else qrBox.append(h('p', {}, '📶 Belum terunggah — foto tersimpan & akan diunggah otomatis.'));
        });
    } else {
      qrBox.append(h('p', { class: 'muted' }, '✅ Foto tersimpan'));
    }

    // print with limits
    const P = ev.print;
    const perSession = P.limitEnabled ? Math.max(0, +P.perSession || 0) : (P.maxCopies || 4);
    const eventLeft = async () => {
      if (!P.limitEnabled) return Infinity;
      const total = (await listSessions(ev.id)).reduce((a, x) => a + (x.prints || 0), 0);
      return Math.max(0, (+P.perEvent || 0) - total);
    };
    let copies = Math.max(1, Math.min(P.copies || 1, perSession || 1));
    const copiesLabel = h('b', {}, copies);
    const printBtn = h('button', { class: 'act primary', onclick: doPrint }, '🖨 Cetak');
    const printMsg = h('small', { class: 'muted', hidden: true });
    async function refreshPrint() {
      const left = Math.min(perSession - printed, await eventLeft());
      if (left <= 0) {
        printBtn.disabled = true;
        printMsg.hidden = false;
        printMsg.textContent = printed >= perSession ? 'Batas cetak sesi ini tercapai' : 'Batas cetak event tercapai';
      }
      if (copies > left && left > 0) { copies = left; copiesLabel.textContent = copies; }
      return left;
    }
    async function doPrint() {
      idle();
      const left = await refreshPrint();
      if (left <= 0) return;
      const n = Math.min(copies, left);
      printBtn.disabled = true; printBtn.textContent = 'Mencetak…';
      try {
        const sent = await printFile(ev.id, session.print, n, session.id, { max: left });
        if (sent) {
          printed += sent;
          toast(`Dikirim ke printer (${sent} lembar)`, 'ok');
          if (retakeBtn) retakeBtn.disabled = true;
          if (deleteBtn) deleteBtn.disabled = true;
        }
      } catch (err) { toast('Cetak gagal: ' + err.message, 'err', 6000); }
      printBtn.disabled = false; printBtn.textContent = printed ? '🖨 Cetak lagi' : '🖨 Cetak';
      await refreshPrint();
    }
    const stepper = h('div', { class: 'stepper' },
      h('button', { onclick: () => { copies = Math.max(1, copies - 1); copiesLabel.textContent = copies; idle(); } }, '−'),
      copiesLabel,
      h('button', { onclick: () => { copies = Math.min(perSession || 1, copies + 1); copiesLabel.textContent = copies; idle(); } }, '+'));

    const retakeBtn = shr.retake && h('button', { class: 'act', onclick: async () => {
      clearTimeout(idleTimer);
      const canPick = lastTake && lastTake.mode !== 'boomerang' && lastTake.shots.length > 1 && session.originals.length === lastTake.shots.length;
      if (canPick) return retakePicker(session);
      await removeSession(session);
      startSession({ mode: session.mode, filter: session.filter, bg: 0 });
    } }, '↻ Ulangi');
    const deleteBtn = shr.deleteButton && h('button', { class: 'act ghost danger', onclick: async () => {
      idle();
      if (!(await confirmBox(shr.deleteText || 'Hapus foto?', 'Foto sesi ini akan dihapus dari booth dan tidak bisa dikembalikan.', 'Hapus', true))) return;
      clearTimeout(idleTimer);
      await removeSession(session);
      toast('Foto dihapus', 'ok');
      finish();
    } }, '🗑 ', shr.deleteText || 'Hapus');

    setState('review',
      h('div', { class: 'review' },
        h('div', { class: 'review-media' }, media, mediaToggle),
        h('div', { class: 'review-side' },
          h('h2', {}, shr.title || 'Keren! 🎉'),
          qrToggle, qrBox,
          P.enabled && h('div', { class: 'print-row' }, perSession > 1 && stepper, printBtn),
          P.enabled && printMsg,
          h('div', { class: 'row gap' }, retakeBtn, h('button', { class: 'act ghost', onclick: finish }, '✓ ', shr.doneText || 'Selesai')),
          deleteBtn,
          (platform.kind === 'ios' || platform.kind === 'android') && h('button', { class: 'act ghost', onclick: () => platform.share(`${ev.id}/${session.gif || session.print}`, ev.name) }, platform.kind === 'android' ? '⤴ Bluetooth / Quick Share' : '⤴ AirDrop / Bagikan'))),
      originals);
    layer.dataset.sid = session.id;
    if (!revisit) voice.say('done');
    if (P.enabled) refreshPrint().then(() => { if (P.auto && !revisit && !printBtn.disabled) doPrint(); });
    idle();
  }

  welcome();

  return async () => {
    alive = false;
    removeEventListener('resize', checkOrientation);
    try { screen.orientation?.unlock?.(); } catch { /* not locked */ }
    clearTimeout(idleTimer);
    document.removeEventListener('keydown', onKey);
    voice.stop();
    stopStream(stream);
    screenView?.dispose();
    if (settings.kiosk.fullscreen) platform.fullscreen(false);
  };
}
