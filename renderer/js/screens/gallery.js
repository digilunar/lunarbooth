// Event dashboard (LumaBooth flow): name/date, stats, link sharing, actions, photo grid with selection.
import { h, toast, modal, qrSvg, printFile, fmtTime, confirmBox } from '../ui.js';
import { platform } from '../platform/index.js';
import { getEvent, saveEvent, listSessions, updateSessions, duplicateEvent, deleteEvent, formatDate, getSettings } from '../store.js';
import { isConnected, uploadSession, ensureEventFolder, onUploaded } from '../drive.js';
import { isLoggedIn, uploadSessionCloud, shareLinkOf, deleteSessionCloud, eventAlbumLink, onCloudUploaded, listRemoteSessions, remoteFileUrl, pullRemoteSession } from '../cloud.js';

export async function renderEventDashboard(main, id) {
  const ev = await getEvent(id);
  let sessions = [];
  let remote = []; // sessions on the server that are not on this device (taken on another booth)
  const selected = new Set();

  // ---------- header: editable name & date ----------
  const nameEl = h('span', {}, ev.name);
  const dateEl = h('span', {}, formatDate(ev.date));
  const editName = () => {
    const input = h('input', { class: 'input inline-edit', value: ev.name });
    const done = async () => {
      const v = input.value.trim();
      if (v && v !== ev.name) { ev.name = v; await saveEvent(ev); document.querySelector('.tb-event')?.replaceChildren(v); }
      nameEl.textContent = ev.name; input.replaceWith(nameEl);
    };
    input.onblur = done; input.onkeydown = (e) => { if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.value = ev.name; input.blur(); } };
    nameEl.replaceWith(input); input.focus(); input.select();
  };
  const editDate = () => {
    const input = h('input', { class: 'input inline-edit', type: 'date', value: ev.date });
    const done = async () => { if (input.value && input.value !== ev.date) { ev.date = input.value; await saveEvent(ev); } dateEl.textContent = formatDate(ev.date); input.replaceWith(dateEl); };
    input.onblur = done; input.onchange = () => input.blur();
    dateEl.replaceWith(input); input.focus();
  };

  // ---------- stats ----------
  const stat = (label) => { const b = h('b', {}, '0'); return [b, h('div', { class: 'stat' }, h('small', {}, label), b)]; };
  const [sSess, sessEl] = stat('Sesi');
  const [sImg, imgEl] = stat('Foto');
  const [sGif, gifEl] = stat('GIF');
  const [sUp, upEl] = stat('Terunggah');
  const [sPrint, printEl] = stat('Dicetak');
  const [sSurvey, surveyEl] = stat('Survei');

  // ---------- link sharing ----------
  const linkBox = h('div', { class: 'link-box' });
  function renderLink() {
    linkBox.innerHTML = '';
    if (isLoggedIn()) {
      const link = ev.cloud?.album;
      linkBox.append(
        h('div', { class: 'row between' }, h('b', {}, 'Link album'), h('span', { class: `pill ${link ? 'on' : ''}` }, link ? 'AKTIF' : 'MATI')),
        h('div', { class: 'link-row' },
          h('span', { class: 'link-text' }, '🔗 ', link || 'Buat link album untuk dibagikan ke tamu.'),
          link ? h('button', { class: 'btn sm', onclick: () => navigator.clipboard?.writeText(link).then(() => toast('Link disalin')) }, 'Salin')
            : h('button', { class: 'btn sm', onclick: async () => { try { ev.cloud = { ...(ev.cloud || {}), album: await eventAlbumLink(ev.id) }; await saveEvent(ev); renderLink(); } catch (err) { toast(err.message, 'err'); } } }, 'Buat link')));
      return;
    }
    const on = isConnected();
    linkBox.append(
      h('div', { class: 'row between' }, h('b', {}, 'Link berbagi'), h('span', { class: `pill ${on && ev.drive?.link ? 'on' : ''}` }, on && ev.drive?.link ? 'AKTIF' : 'MATI')),
      h('div', { class: 'link-row' },
        h('span', { class: 'link-text' }, '🔗 ', ev.drive?.link || (on ? 'Album dibuat saat unggahan pertama.' : (platform.kind === 'windows' || platform.kind === 'ios' ? 'Google Drive belum terhubung.' : 'Login akun Lunarbooth untuk membuat link album.'))),
        ev.drive?.link
          ? h('button', { class: 'btn sm', onclick: () => navigator.clipboard?.writeText(ev.drive.link).then(() => toast('Link disalin')) }, 'Salin')
          : on ? h('button', { class: 'btn sm', onclick: async () => { try { await ensureEventFolder(ev); Object.assign(ev, await getEvent(id)); renderLink(); } catch (err) { toast(err.message, 'err'); } } }, 'Buat album')
            : h('a', { class: 'btn sm', href: '#/settings/akun' }, 'Login')));
  }

  // ---------- actions ----------
  const action = (ico, label, onclick, cls = '') => h('button', { class: `dash-act ${cls}`, type: 'button', onclick }, h('span', {}, ico), h('small', {}, label));
  const actions = h('div', { class: 'dash-actions' },
    action('⤓', platform.caps.openFolder ? 'Unduh semua' : 'Bagikan semua', downloadAll),
    action('⤒', isLoggedIn() ? 'Unggah ke server' : 'Unggah ke server', uploadAll),
    action('▤', 'Survei (CSV)', exportSurvey),
    action('▶', 'Slideshow', slideshow),
    action('⧉', 'Duplikat event', async () => { const d = await duplicateEvent(ev.id); toast('Event diduplikasi'); location.hash = `#/event/${encodeURIComponent(d.id)}`; }),
    action('🗑', 'Hapus event', async () => {
      if (!(await confirmBox('Hapus event?', `Folder "${ev.id}" beserta semua fotonya akan dihapus.`, 'Hapus', true))) return;
      await deleteEvent(ev.id); toast('Event dihapus'); location.hash = '#/';
    }, 'danger'));

  // ---------- selection bar + grid ----------
  const selInfo = h('span', { class: 'muted small' });
  const selBar = h('div', { class: 'sel-bar' });
  const grid = h('div', { class: 'gallery' });
  function renderSelBar() {
    selBar.innerHTML = '';
    const all = sessions.length && selected.size === sessions.length;
    selBar.append(h('button', { class: 'btn sm', onclick: () => { if (all) selected.clear(); else sessions.forEach((s) => selected.add(s.id)); renderGrid(); } }, all ? '☐ Batal pilih' : '☑ Pilih semua'));
    if (selected.size) {
      selInfo.textContent = `${selected.size} dipilih`;
      selBar.append(selInfo,
        (isLoggedIn() || isConnected()) && h('button', { class: 'btn sm', onclick: () => uploadList(sessions.filter((s) => selected.has(s.id))) }, '⤒ Unggah'),
        h('button', { class: 'btn sm danger', onclick: deleteSelected }, '🗑 Hapus'));
    }
  }
  function renderGrid() {
    grid.innerHTML = '';
    renderSelBar();
    if (!sessions.length && !remote.length) {
      grid.append(h('div', { class: 'empty' }, h('img', { class: 'mascot empty-mascot', src: 'img/mascot/luna-camera.svg', alt: '' }), h('p', { class: 'muted' }, 'Belum ada foto. Klik "Mulai booth" di atas untuk sesi pertama.')));
      return;
    }
    for (const s of sessions) {
      const img = h('img', { loading: 'lazy', alt: s.id });
      platform.url(`${ev.id}/${s.gif || s.print}`).then((u) => (img.src = u));
      const chk = h('input', { type: 'checkbox', class: 'g-chk', checked: selected.has(s.id), onclick: (e) => e.stopPropagation(), onchange: (e) => { e.target.checked ? selected.add(s.id) : selected.delete(s.id); item.classList.toggle('sel', e.target.checked); renderSelBar(); } });
      const item = h('div', { class: `g-item ${selected.has(s.id) ? 'sel' : ''}`, onclick: () => open(s) },
        img, chk,
        h('div', { class: 'g-meta' },
          h('span', {}, fmtTime(s.time)),
          h('span', {}, s.gif ? 'GIF ' : '', s.prints ? `🖨${s.prints} ` : '', shareLinkOf(s) ? '☁' : s.cloudError || s.uploadError ? '⚠' : '')));
      grid.append(item);
    }
    for (const r of remote) {
      const img = h('img', { loading: 'lazy', alt: r.id });
      if (r.main) remoteFileUrl(ev.id, r.id, r.main).then((u) => (img.src = u)).catch(() => {});
      grid.append(h('div', { class: 'g-item remote', title: 'Foto dari perangkat lain (tersimpan di akun)', onclick: () => openRemote(r) },
        img, h('span', { class: 'g-badge' }, '☁ Perangkat lain'),
        h('div', { class: 'g-meta' }, h('span', {}, fmtTime(r.time)), h('span', {}, r.mode === 'gif' ? 'GIF ☁' : '☁'))));
    }
  }

  function openRemote(r) {
    const media = h('img', { class: 'modal-img' });
    if (r.main) remoteFileUrl(ev.id, r.id, r.main).then((u) => (media.src = u)).catch(() => {});
    const m = modal(h('div', { class: 'viewer' }, media,
      h('div', { class: 'viewer-side' },
        h('h3', {}, fmtTime(r.time)),
        h('p', { class: 'muted small' }, 'Diambil di perangkat booth lain dan tersimpan di akun Anda.'),
        h('button', { class: 'btn primary block', onclick: async (e) => {
          const b = e.currentTarget; b.disabled = true; b.textContent = 'Menyimpan…';
          try { await pullRemoteSession(ev.id, r); toast('Foto disimpan ke perangkat ini', 'ok'); m.close(); load(); }
          catch (err) { toast(err.message, 'err'); b.disabled = false; b.textContent = '⬇ Simpan ke perangkat ini'; }
        } }, '⬇ Simpan ke perangkat ini'),
        h('p', { class: 'muted small' }, 'Setelah disimpan, foto bisa dicetak ulang dari perangkat ini.'),
        h('div', { class: 'qr-wrap' }, qrSvg(r.link, 180), h('a', { href: '#', class: 'small', onclick: (e) => { e.preventDefault(); platform.openExternal(r.link); } }, 'Buka halaman foto')))), { wide: true });
  }

  async function load() {
    sessions = (await listSessions(ev.id)).slice().reverse();
    for (const id of [...selected]) if (!sessions.some((s) => s.id === id)) selected.delete(id);
    const localIds = new Set(sessions.map((s) => s.id));
    remote = (await listRemoteSessions(ev.id)).filter((r) => !localIds.has(r.id));
    sSess.textContent = sessions.length + remote.length;
    sImg.textContent = sessions.reduce((a, s) => a + (s.originals?.length || 0), 0);
    sGif.textContent = sessions.filter((s) => s.gif).length;
    sUp.textContent = sessions.filter((s) => shareLinkOf(s)).length + remote.length;
    sPrint.textContent = sessions.reduce((a, s) => a + (s.prints || 0), 0);
    sSurvey.textContent = sessions.filter((s) => s.survey?.length).length;
    renderLink();
    renderGrid();
  }

  async function removeSessions(list) {
    const ids = new Set(list.map((s) => s.id));
    await updateSessions(ev.id, (all) => all.filter((x) => !ids.has(x.id)));
    for (const s of list) {
      for (const rel of [s.print, s.gif, ...(s.originals || [])].filter(Boolean)) await platform.fs.remove(`${ev.id}/${rel}`).catch(() => {});
      await deleteSessionCloud(ev.id, s.id);
    }
  }
  async function deleteSelected() {
    const list = sessions.filter((s) => selected.has(s.id));
    if (!(await confirmBox(`Hapus ${list.length} sesi?`, 'File foto di folder event ikut dihapus.', 'Hapus', true))) return;
    await removeSessions(list); selected.clear(); toast('Sesi dihapus'); load();
  }

  function open(s) {
    const media = h('img', { class: 'modal-img' });
    platform.url(`${ev.id}/${s.gif || s.print}`).then((u) => (media.src = u));
    const qr = h('div', { class: 'qr-wrap' });
    const renderQr = (link) => { qr.innerHTML = ''; qr.append(qrSvg(link, 180), h('a', { href: '#', class: 'small', onclick: (e) => { e.preventDefault(); platform.openExternal(link); } }, 'Buka link'), h('button', { class: 'btn sm ghost', onclick: () => navigator.clipboard?.writeText(link).then(() => toast('Link disalin')) }, 'Salin link')); };
    if (shareLinkOf(s)) renderQr(shareLinkOf(s));
    else if (isLoggedIn() || isConnected()) qr.append(h('button', { class: 'btn', onclick: async (e) => {
      e.currentTarget.disabled = true; e.currentTarget.textContent = 'Mengunggah…';
      try { const up = isLoggedIn() ? await uploadSessionCloud(ev.id, s) : await uploadSession(ev.id, s); Object.assign(s, up); renderQr(shareLinkOf(up)); load(); }
      catch (err) { toast('Upload gagal: ' + err.message, 'err'); e.currentTarget.disabled = false; e.currentTarget.textContent = '☁ Unggah'; }
    } }, '☁ Unggah sekarang'), (s.cloudError || s.uploadError) && h('p', { class: 'muted small' }, '⚠ ' + (s.cloudError || s.uploadError)));
    else qr.append(h('p', { class: 'muted small' }, isConnected() || platform.kind === 'windows' || platform.kind === 'ios' ? 'Login akun Lunarbooth (atau hubungkan Google Drive) untuk berbagi online.' : 'Login akun Lunarbooth agar foto tersimpan di server dan bisa dibagikan lewat QR.'));

    const m = modal(h('div', { class: 'viewer' },
      media,
      h('div', { class: 'viewer-side' },
        h('h3', {}, fmtTime(s.time)),
        h('p', { class: 'muted small' }, `${s.mode} · ${s.originals?.length || 0} foto asli · dicetak ${s.prints || 0}×`),
        s.survey?.length && h('div', { class: 'note col small', style: { alignItems: 'flex-start' } }, s.survey.map((x) => h('div', {}, h('b', {}, x.q, ': '), x.a || '—'))),
        h('button', { class: 'btn primary block', onclick: async () => { try { const sent = await printFile(ev.id, s.print, 1, s.id); if (sent) { toast(`Dikirim ke printer (${sent} lembar)`, 'ok'); load(); } } catch (err) { toast(err.message, 'err'); } } }, '🖨 Cetak ulang'),
        platform.caps.openFolder && h('button', { class: 'btn block', onclick: () => platform.showItem(`${ev.id}/${s.print}`) }, '📂 Tampilkan di folder'),
        platform.kind !== 'windows' && h('button', { class: 'btn block', onclick: () => platform.share(`${ev.id}/${s.gif || s.print}`, ev.name) }, platform.kind === 'android' ? '⤴ Bagikan (Bluetooth / Quick Share)' : '⤴ Bagikan'),
        qr,
        h('button', { class: 'btn ghost danger block', onclick: async () => {
          if (!(await confirmBox('Hapus sesi ini?', 'File foto di folder event ikut dihapus.', 'Hapus', true))) return;
          await removeSessions([s]); m.close(); load();
        } }, '🗑 Hapus'))), { wide: true });
  }

  function slideshow() {
    const list = sessions.filter((s) => s.print);
    if (!list.length) return toast('Belum ada foto');
    let i = 0, timer;
    const img = h('img', { class: 'slide-img' });
    const show = async () => { img.classList.remove('in'); img.src = await platform.url(`${ev.id}/${list[i % list.length].gif || list[i % list.length].print}`); requestAnimationFrame(() => img.classList.add('in')); i++; };
    const wrap = h('div', { class: 'slideshow', onclick: close }, img, h('div', { class: 'slide-cap' }, ev.name));
    function close() { clearInterval(timer); wrap.remove(); platform.fullscreen(false); }
    document.body.append(wrap);
    platform.fullscreen(true);
    show();
    timer = setInterval(async () => { const fresh = (await listSessions(ev.id)).filter((s) => s.print).reverse(); list.splice(0, list.length, ...fresh); show(); }, 5000);
  }

  async function uploadList(list) {
    const cloud = isLoggedIn();
    if (!cloud && !isConnected()) return toast(platform.kind === 'windows' || platform.kind === 'ios' ? 'Login akun Lunarbooth atau hubungkan Google Drive dulu' : 'Login akun Lunarbooth dulu', 'warn');
    let ok = 0, fail = 0;
    toast('Mengunggah…');
    for (const s of list.filter((x) => (cloud ? !x.cloudLink : !x.driveLink))) {
      try { if (cloud) await uploadSessionCloud(ev.id, s); else await uploadSession(ev.id, s); ok++; } catch { fail++; }
    }
    toast(`Selesai: ${ok} terunggah${fail ? `, ${fail} gagal` : ''}`, fail ? 'warn' : 'ok');
    load();
  }
  function uploadAll() { return uploadList(sessions); }

  async function downloadAll() {
    if (!sessions.length) return toast('Belum ada foto', 'warn');
    if (platform.caps.openFolder) return platform.openPath(ev.id);
    await platform.share(`${ev.id}/${sessions[0].print}`, ev.name);
  }

  async function exportSurvey() {
    const rows = sessions.filter((s) => s.survey?.length).reverse();
    if (!rows.length) return toast('Belum ada jawaban survei', 'warn');
    const qs = [...new Set(rows.flatMap((s) => s.survey.map((x) => x.q)))];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Sesi', 'Waktu', 'Disclaimer', ...qs].map(esc).join(',')];
    for (const s of rows) {
      const map = Object.fromEntries(s.survey.map((x) => [x.q, x.a]));
      lines.push([s.id, new Date(s.time).toLocaleString('id-ID'), s.disclaimer ? 'Setuju' : '', ...qs.map((q) => map[q])].map(esc).join(','));
    }
    const rel = `${ev.id}/survei-${Date.now()}.csv`;
    await platform.fs.write(rel, new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }));
    if (platform.caps.openFolder) { await platform.showItem(rel); toast('CSV survei disimpan di folder event', 'ok'); }
    else await platform.share(rel, 'Survei ' + ev.name);
  }

  // ---------- setup checklist (guides first-time users step by step) ----------
  const enc = encodeURIComponent(ev.id);
  const st = getSettings();
  const steps = [
    { done: !!(ev.theme || ev.layout === 'custom' || ev.design.overlay || ev.design.bgImage), ico: '🎨', title: 'Desain & frame', hint: 'Pilih tema atau unggah frame PNG', href: `#/event/${enc}/pengalaman` },
    { done: !!(ev.screen || ev.theme || ev.welcome.bgImage), ico: '🖥', title: 'Layar awal', hint: 'Sapaan & tombol mulai untuk tamu', href: `#/event/${enc}/layar` },
    { done: !!(st.cameraId || localStorage.getItem('lb-camera-ok')), ico: '📷', title: 'Cek kamera', hint: 'Pastikan kamera terdeteksi & tajam', href: '#/settings/kamera' },
    { done: !ev.print.enabled || platform.kind !== 'windows' || !!st.printer.name, ico: '🖨', title: 'Printer', hint: ev.print.enabled ? 'Pilih printer & ukuran kertas' : 'Cetak dimatikan', href: '#/settings/printer' },
    { done: isLoggedIn() || isConnected(), ico: '📱', title: 'Berbagi ke tamu', hint: 'Login agar tamu dapat QR foto', href: isLoggedIn() ? `#/event/${enc}/berbagi` : '#/login' },
  ];
  const doneCount = steps.filter((x) => x.done).length;
  const pct = Math.round((doneCount / steps.length) * 100);
  const ring = h('div', { class: 'ring', style: `--p:${pct}` }, h('b', {}, `${doneCount}/${steps.length}`));
  const setup = h('div', { class: `card setup ${doneCount === steps.length ? 'all-done' : ''}` },
    h('div', { class: 'setup-head' }, ring,
      h('div', { class: 'setup-title' },
        h('b', {}, doneCount === steps.length ? 'Semua siap! 🎉' : 'Persiapan event'),
        h('small', { class: 'muted' }, doneCount === steps.length ? 'Booth siap dipakai tamu.' : 'Selesaikan langkah di bawah — klik untuk langsung ke pengaturannya.')),
      h('a', { class: 'btn primary lg start-cta', href: `#/booth/${enc}` }, '▶ Mulai booth')),
    h('div', { class: 'setup-steps' }, steps.map((x, i) => h('a', { class: `setup-step ${x.done ? 'done' : ''}`, href: x.href },
      h('span', { class: 'setup-ico' }, x.done ? '✓' : x.ico),
      h('span', { class: 'setup-txt' }, h('b', {}, `${i + 1}. ${x.title}`), h('small', {}, x.done ? 'Selesai' : x.hint))))));

  main.append(
    h('div', { class: 'dash' },
      h('h1', {}, 'Dashboard'),
      h('div', { class: 'dash-title' },
        nameEl, h('button', { class: 'icon-edit', title: 'Ubah nama', onclick: editName }, '✎'),
        h('i', { class: 'vsep' }),
        dateEl, h('button', { class: 'icon-edit', title: 'Ubah tanggal', onclick: editDate }, '✎')),
      setup,
      h('div', { class: 'dash-cards' },
        h('div', { class: 'card dash-card' }, h('div', { class: 'stats-row' }, sessEl, imgEl, gifEl), h('a', { class: 'dash-more', href: `#/event/${encodeURIComponent(ev.id)}/pengalaman` }, 'Atur pengalaman →')),
        h('div', { class: 'card dash-card' }, h('div', { class: 'stats-row' }, upEl, printEl, surveyEl), h('a', { class: 'dash-more', href: `#/event/${encodeURIComponent(ev.id)}/berbagi` }, 'Pengaturan berbagi →')),
        h('div', { class: 'card dash-card' }, linkBox)),
      actions,
      selBar,
      grid));
  await load();
  const off = onUploaded((eid) => eid === ev.id && load());
  const off2 = onCloudUploaded((eid) => eid === ev.id && load());
  return () => { off(); off2(); };
}
