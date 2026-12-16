import { h, toast, fileInput } from '../ui.js';
import { platform } from '../platform/index.js';
import { getEvent, saveEvent, saveAsset } from '../store.js';
import { LAYOUTS, FILTERS, composePrint, samplePhoto, applyFilter, loadImage, shotsFor, frameTemplate, canvasToBlob, layoutGeometry, templateFromLayout, TEMPLATE_SIZES } from '../imaging.js';
import { listTemplates, applyTemplateToEvent, saveEventTemplateToLibrary, loadTemplateImages, libBase, eventBase } from '../templates.js';
import { templateThumb, newTemplateDialog } from './templates.js';
import { openThemePicker } from './themePicker.js';
import { confirmBox } from '../ui.js';
import { SLOTS, whenVoices, speak } from '../attendant.js';
import { parseCube } from '../lut.js';
import { menuItem } from '../sidenav.js';
import { renderScreen, defaultScreen, deviceForScreen } from '../welcomeScreen.js';
import { DOC_FOR } from '../docsContent.js';
import { isConnected, ensureEventFolder, driveSupported } from '../drive.js';
import { isLoggedIn, eventAlbumLink } from '../cloud.js';
import { qrSvg } from '../ui.js';
import { fontPicker } from '../fonts.js';
import { openCamera, stopStream, cameraError, liveTransform } from '../camera.js';
import { grabFrame } from '../imaging.js';
import { getSettings } from '../store.js';

const FONTS = ['Georgia', 'Times New Roman', 'Palatino Linotype', 'Segoe UI', 'Arial', 'Arial Black', 'Trebuchet MS', 'Verdana', 'Impact', 'Courier New', 'Brush Script MT', 'Segoe Script', 'Comic Sans MS'];

const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
const set = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ||= {}), o)[last] = v; };

export async function renderEditor(main, id, section = 'pengalaman') {
  const ev = await getEvent(id);
  let saveTimer;
  const status = h('span', { class: 'save-pill ok' }, '✓ Tersimpan');
  const persist = () => {
    status.textContent = '● Menyimpan…'; status.className = 'save-pill busy';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => { await saveEvent(ev); status.textContent = '✓ Tersimpan'; status.className = 'save-pill ok'; }, 400);
    schedulePreview();
  };

  // ---------- inputs bound to event paths ----------
  const text = (path, ph = '') => h('input', { class: 'input', value: get(ev, path) ?? '', placeholder: ph, oninput: (e) => { set(ev, path, e.target.value); persist(); } });
  const num = (path, min, max, step = 1) => h('input', { class: 'input', type: 'number', min, max, step, value: get(ev, path), oninput: (e) => { set(ev, path, Number(e.target.value)); persist(); } });
  const range = (path, min, max, step = 1) => {
    const out = h('b', {}, get(ev, path));
    return h('div', { class: 'range' }, h('input', { type: 'range', min, max, step, value: get(ev, path), oninput: (e) => { set(ev, path, Number(e.target.value)); out.textContent = e.target.value; persist(); } }), out);
  };
  const color = (path) => h('input', { class: 'color', type: 'color', value: get(ev, path), oninput: (e) => { set(ev, path, e.target.value); persist(); } });
  const toggle = (path, label) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: !!get(ev, path), onchange: (e) => { set(ev, path, e.target.checked); persist(); rerenderTab(); } }), h('i'), h('span', {}, label));
  const select = (path, opts, after) => h('select', { class: 'input', onchange: (e) => { set(ev, path, e.target.value); persist(); after?.(); } },
    Object.entries(opts).map(([k, v]) => h('option', { value: k, selected: get(ev, path) === k }, v)));
  // Flip controls: icon buttons (icons from Lucide, ISC license)
  const SVG = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const FLIP_ICON = {
    h: SVG('<path d="M12 14v2"/><path d="M12 20v2"/><path d="M12 2v2"/><path d="M12 8v2"/><path d="M20.288 16.703A1 1 0 0 0 22 16V8a1 1 0 0 0-1.712-.703l-3.99 3.991a1 1 0 0 0-.001 1.424z"/><path d="M3.712 16.703A1 1 0 0 1 2 16V8a1 1 0 0 1 1.712-.703l3.99 3.991a1 1 0 0 1 .001 1.424z"/>'),
    v: SVG('<path d="M10 12H8"/><path d="M16 12h-2"/><path d="M22 12h-2"/><path d="M4 12H2"/><path d="M7.298 20.288A1 1 0 0 0 8 22h8a1 1 0 0 0 .703-1.712l-3.991-3.99a1 1 0 0 0-1.424-.001z"/><path d="M7.298 3.712A1 1 0 0 1 8 2h8a1 1 0 0 1 .703 1.712l-3.991 3.99a1 1 0 0 1-1.424.001z"/>'),
  };
  function flipGroup(label, hPath, vPath) {
    const btn = (kind, path, text) => {
      const b = h('button', { type: 'button', class: `flip-btn ${get(ev, path) ? 'on' : ''}`, 'aria-pressed': get(ev, path) ? 'true' : 'false', onclick: () => {
        const on = !get(ev, path); set(ev, path, on); persist(); applyTester();
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
      } }, h('span', { html: FLIP_ICON[kind] }), text);
      return b;
    };
    return h('div', { class: 'flip-group' }, h('b', {}, label), h('div', { class: 'row gap-s' }, btn('h', hPath, 'Horizontal'), btn('v', vPath, 'Vertikal')));
  }
  const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', { class: 'muted' }, hint));
  const imagePick = (path, label, hint, prefix) => {
    const prev = h('div', { class: 'img-pick-prev' });
    const refresh = async () => {
      const rel = get(ev, path);
      prev.style.backgroundImage = rel ? `url("${await platform.url(`${ev.id}/${rel}`)}")` : '';
      prev.textContent = rel ? '' : 'Tidak ada';
      clear.hidden = !rel;
    };
    const clear = h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { set(ev, path, ''); persist(); refresh(); } }, 'Hapus');
    refresh();
    return h('div', { class: 'field' }, h('span', {}, label),
      h('div', { class: 'img-pick' }, prev,
        h('div', { class: 'col gap-s' },
          h('button', { class: 'btn sm', type: 'button', onclick: () => fileInput('image/png,image/jpeg,image/webp', async (f) => { set(ev, path, await saveAsset(ev.id, f, prefix)); persist(); refresh(); }) }, 'Pilih gambar…'),
          clear)),
      hint && h('small', { class: 'muted' }, hint));
  };


  // ---------- list helpers ----------
  const listEditor = (arr, placeholder, onChange) => {
    const box = h('div', {});
    const draw = () => {
      box.innerHTML = '';
      arr.forEach((v, i) => box.append(h('div', { class: 'list-row' },
        h('input', { class: 'input', value: v, placeholder, oninput: (e) => { arr[i] = e.target.value; persist(); } }),
        h('button', { class: 'btn sm ghost', type: 'button', title: 'Hapus', onclick: () => { arr.splice(i, 1); persist(); draw(); onChange?.(); } }, '✕'))));
      box.append(h('button', { class: 'btn sm', type: 'button', onclick: () => { arr.push(''); persist(); draw(); onChange?.(); } }, '＋ Tambah'));
    };
    draw();
    return box;
  };
  const assetList = (path, label, prefix) => {
    const row = h('div', { class: 'thumb-row' });
    const draw = async () => {
      const arr = get(ev, path) || [];
      row.innerHTML = '';
      for (const [i, rel] of arr.entries()) {
        const tb = h('div', { class: 'tb' }, h('button', { class: 'btn sm', type: 'button', onclick: () => { arr.splice(i, 1); set(ev, path, arr); persist(); draw(); } }, '✕'));
        platform.url(`${ev.id}/${rel}`).then((u) => (tb.style.backgroundImage = `url("${u}")`));
        row.append(tb);
      }
      row.append(h('button', { class: 'btn sm', type: 'button', onclick: () => fileInput('image/png,image/jpeg,image/webp', async (f) => { set(ev, path, [...arr, await saveAsset(ev.id, f, prefix)]); persist(); draw(); }) }, '＋ Tambah gambar'));
    };
    draw();
    return h('div', { class: 'field' }, h('span', {}, label), row);
  };
  const filterOptions = () => ({ ...Object.fromEntries(Object.entries(FILTERS).map(([k, v]) => [k, v.label])), ...(ev.lut ? { lut: 'LUT kustom' } : {}) });

  // ---------- attendant ----------
  function attendantTab() {
    const A = ev.attendant;
    const voiceSel = h('select', { class: 'input', onchange: (e) => { A.voice = e.target.value; persist(); } }, h('option', { value: '' }, 'Otomatis'));
    whenVoices().then((vs) => {
      const sorted = [...vs].sort((a, b) => (/^id/i.test(b.lang) - /^id/i.test(a.lang)) || a.name.localeCompare(b.name));
      for (const v of sorted) voiceSel.append(h('option', { value: v.name, selected: v.name === A.voice }, `${v.name} (${v.lang})`));
      if (!vs.some((v) => /^id/i.test(v.lang))) voiceSel.after(h('small', { class: 'muted' }, 'Suara Bahasa Indonesia belum terpasang. Windows: Pengaturan → Waktu & bahasa → Ucapan → Tambah suara → Indonesia.'));
    });
    const slotRow = (slot) => {
      const v = A.lines[slot];
      const audioRel = A.audio?.[slot];
      const audioCtl = h('div', { class: 'row gap-s wrap' },
        h('button', { class: 'btn sm ghost', type: 'button', title: 'Dengarkan', onclick: () => speak(Array.isArray(v) ? v.find(Boolean) : v, A) }, '▶ Tes suara'),
        audioRel
          ? h('button', { class: 'btn sm', type: 'button', onclick: () => { delete A.audio[slot]; persist(); rerenderTab(); } }, '✕ Hapus audio: ', audioRel.split('/').pop())
          : h('button', { class: 'btn sm', type: 'button', onclick: () => fileInput('audio/mpeg,audio/mp4,audio/x-m4a,.mp3,.m4a', async (f) => { A.audio = { ...A.audio, [slot]: await saveAsset(ev.id, f, `voice-${slot}`) }; persist(); rerenderTab(); }) }, '♫ Pakai file MP3/M4A'));
      return h('div', { class: 'q-card' }, h('b', {}, SLOTS[slot]),
        Array.isArray(v) ? listEditor(v, 'Kalimat…') : h('input', { class: 'input', value: v, oninput: (e) => { A.lines[slot] = e.target.value; persist(); } }),
        audioRel && h('small', { class: 'muted' }, 'File audio dipakai menggantikan suara otomatis.'),
        audioCtl);
    };
    return [
      toggle('attendant.enabled', 'Aktifkan asisten suara'),
      A.enabled && field('Suara', voiceSel),
      A.enabled && field('Kecepatan bicara', range('attendant.rate', 0.6, 1.6, 0.1)),
      A.enabled && toggle('attendant.randomize', 'Acak kalimat'),
      A.enabled && h('p', { class: 'muted small' }, 'Sebelum hitung mundur: baris terakhir dipakai untuk foto terakhir (jika tidak diacak).'),
      ...(A.enabled ? Object.keys(SLOTS).map(slotRow) : []),
    ];
  }

  // ---------- survey ----------
  function surveyTab() {
    const S = ev.survey, D = ev.disclaimer;
    const qBox = h('div', {});
    const drawQs = () => {
      qBox.innerHTML = '';
      S.questions.forEach((q, i) => {
        q.options ||= [];
        qBox.append(h('div', { class: 'q-card' },
          h('div', { class: 'row between' }, h('b', {}, `Pertanyaan ${i + 1}`),
            h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { S.questions.splice(i, 1); persist(); drawQs(); } }, '✕ Hapus')),
          h('input', { class: 'input', value: q.q, placeholder: 'mis. Kamu tim siapa?', oninput: (e) => { q.q = e.target.value; persist(); } }),
          h('div', { class: 'grid2' },
            h('select', { class: 'input', onchange: (e) => { q.type = e.target.value; persist(); drawQs(); } },
              h('option', { value: 'choice', selected: q.type !== 'text' }, 'Pilihan ganda'),
              h('option', { value: 'text', selected: q.type === 'text' }, 'Jawaban teks')),
            h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: !!q.required, onchange: (e) => { q.required = e.target.checked; persist(); } }), h('i'), h('span', {}, 'Wajib diisi'))),
          q.type !== 'text' && listEditor(q.options, 'Pilihan jawaban')));
      });
      qBox.append(h('button', { class: 'btn sm primary', type: 'button', onclick: () => { S.questions.push({ q: '', type: 'choice', options: ['', ''], required: false }); persist(); drawQs(); } }, '＋ Tambah pertanyaan'));
    };
    drawQs();
    return [
      h('div', { class: 'panel-title' }, 'Survei'),
      toggle('survey.enabled', 'Tanyakan survei ke tamu setelah foto'),
      S.enabled && qBox,
      S.enabled && h('div', { class: 'grid2' }, field('Tombol sebelumnya', text('survey.prev')), field('Tombol berikutnya', text('survey.next'))),
      S.enabled && field('Tombol selesai', text('survey.finish')),
      h('div', { class: 'panel-title', style: { marginTop: '16px' } }, 'Persetujuan'),
      toggle('disclaimer.enabled', 'Minta tamu menyetujui disclaimer'),
      D.enabled && field('Judul', text('disclaimer.title')),
      D.enabled && field('Isi disclaimer', h('textarea', { class: 'input', rows: 5, oninput: (e) => { D.text = e.target.value; persist(); } }, D.text)),
      D.enabled && field('Peringatan', text('disclaimer.warning'), 'Jika tamu tidak setuju, sesi dibatalkan dan fotonya dihapus.'),
      D.enabled && h('div', { class: 'grid2' }, field('Tombol setuju', text('disclaimer.agree')), field('Tombol batal', text('disclaimer.cancel'))),
    ];
  }

  // ---------- filters ----------
  function filterTab() {
    const opts = filterOptions();
    const set_ = new Set(ev.filterSet || []);
    return [
      field('Filter default', select('filter', opts, schedulePreview)),
      toggle('allowFilterSelect', 'Tamu bisa memilih filter sebelum foto'),
      !ev.allowFilterSelect && toggle('filterCycle', 'Ganti filter tiap sesi'),
      (ev.allowFilterSelect || ev.filterCycle) && h('div', { class: 'field' }, h('span', {}, 'Filter yang dipakai'),
        h('div', { class: 'chk-grid' }, Object.entries(opts).map(([k, label]) => h('label', {},
          h('input', { type: 'checkbox', checked: set_.has(k), onchange: (e) => { e.target.checked ? set_.add(k) : set_.delete(k); ev.filterSet = [...set_]; persist(); } }), label)))),
      h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'Beauty filter'),
      field('Kehalusan kulit', range('beauty', 0, 1, 0.05)),
      h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'LUT warna (.cube)'),
      h('div', { class: 'row gap-s wrap' },
        h('button', { class: 'btn sm', type: 'button', onclick: () => fileInput('.cube', async (f) => {
          try { parseCube(await f.text()); } catch (err) { toast(err.message, 'err'); return; }
          ev.lut = await saveAsset(ev.id, f, 'lut'); persist(); rerenderTab(); toast('LUT dipasang', 'ok');
        }) }, ev.lut ? '↺ Ganti LUT' : '⬆ Unggah LUT .cube'),
        ev.lut && h('span', { class: 'muted small' }, ev.lut.split('/').pop()),
        ev.lut && h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { ev.lut = ''; if (ev.filter === 'lut') ev.filter = 'none'; persist(); rerenderTab(); } }, 'Hapus')),
    ];
  }

  // ---------- frame template download ----------
  async function downloadTemplate() {
    try {
      const L = layoutGeometry(ev);
      const rel = `Assets/template-frame-${ev.layout}-${L.w}x${L.h}.png`;
      await platform.fs.write(`${ev.id}/${rel}`, await canvasToBlob(frameTemplate(L), 'image/png'));
      if (platform.caps.openFolder) { await platform.showItem(`${ev.id}/${rel}`); toast('Template disimpan di folder Assets event', 'ok'); }
      else await platform.share(`${ev.id}/${rel}`, 'Template frame');
    } catch (err) { toast('Gagal membuat template: ' + err.message, 'err'); }
  }
  const templateBox = () => h('div', { class: 'note col', style: { alignItems: 'flex-start' } },
    h('b', {}, '🖼 Buat frame sendiri'),
    h('span', { class: 'muted' }, `Unduh panduan untuk layout "${layoutGeometry(ev).label}" (${layoutGeometry(ev).w}×${layoutGeometry(ev).h} px). Buka di Canva / Photopea, desain di atasnya, hapus layer panduan, lalu ekspor PNG transparan (lubang foto tetap kosong) dan pasang sebagai overlay di bawah.`),
    h('button', { class: 'btn sm primary', type: 'button', onclick: downloadTemplate }, '⬇ Unduh template frame'));

  // ---------- custom templates ----------
  async function reloadEvent() { Object.assign(ev, await getEvent(ev.id)); persist(); rerenderTab(); schedulePreview(); }
  function customSection() {
    const box = h('div', { class: 'custom-sec' });
    const head = ev.layout === 'custom' && ev.custom
      ? h('div', { class: 'note col', style: { alignItems: 'flex-start' } },
        h('b', {}, `🎨 Template kustom aktif: ${ev.custom.name}`),
        h('span', { class: 'muted' }, `${TEMPLATE_SIZES[ev.custom.size]?.label || ''} · ${shotsFor({ ...ev, mode: 'photo' })} foto per sesi`),
        h('div', { class: 'row gap-s wrap' },
          h('a', { class: 'btn sm primary', href: `#/template/event/${encodeURIComponent(ev.id)}` }, '✎ Edit template'),
          h('button', { class: 'btn sm', type: 'button', onclick: async () => { await saveEvent(ev); const t = await saveEventTemplateToLibrary(ev.id, ev.custom.name); toast(`Disimpan ke library: ${t.name}`, 'ok'); rerenderTab(); } }, '☆ Simpan ke Library')))
      : h('div', { class: 'note col', style: { alignItems: 'flex-start' } },
        h('b', {}, '🎨 Template kustom'),
        h('span', { class: 'muted' }, 'Atur sendiri posisi foto, teks, logo, stiker, dan warna dengan editor drag & drop.'),
        h('div', { class: 'row gap-s wrap' },
          h('button', { class: 'btn sm primary', type: 'button', onclick: async () => {
            const base = LAYOUTS[ev.layout] ? ev.layout : 'strip4';
            ev.custom = templateFromLayout(base, ev.design, `Template ${ev.name}`);
            ev.layout = 'custom';
            await saveEvent(ev);
            location.hash = `#/template/event/${encodeURIComponent(ev.id)}`;
          } }, '✎ Kustomisasi layout ini'),
          ev.custom && h('button', { class: 'btn sm', type: 'button', onclick: () => { ev.layout = 'custom'; persist(); rerenderTab(); } }, `↺ Pakai lagi "${ev.custom.name}"`)));
    const lib = h('div', { class: 'layout-grid' });
    box.append(head, h('div', { class: 'row between', style: { margin: '14px 0 8px' } },
      h('div', { class: 'panel-title', style: { margin: 0 } }, 'Template dari Library'),
      h('button', { class: 'btn sm ghost', type: 'button', onclick: () => newTemplateDialog() }, '＋ Template baru')), lib);
    listTemplates().then((list) => {
      if (!list.length) { lib.replaceWith(h('p', { class: 'muted small' }, 'Library masih kosong. Simpan template event ke library, atau buat di menu Template.')); return; }
      for (const t of list) {
        const btn = h('button', { type: 'button', class: `layout-opt ${ev.layout === 'custom' && ev.custom?.sourceId === t.id ? 'on' : ''}`, onclick: async () => {
          if (ev.layout === 'custom' && ev.custom && !(await confirmBox('Ganti template?', `Template kustom event ini akan diganti dengan "${t.name}". Simpan dulu ke Library jika ingin menyimpannya.`, 'Ganti'))) return;
          await saveEvent(ev);
          await applyTemplateToEvent(t.id, ev.id);
          toast(`Template "${t.name}" dipakai`, 'ok');
          await reloadEvent();
        } });
        templateThumb(t, libBase(t.id)).then((c) => { c.className = 'layout-mini'; btn.prepend(c); });
        btn.append(h('small', {}, t.name));
        lib.append(btn);
      }
    });
    return box;
  }

  // ---------- layout picker ----------
  const layoutPicker = () => h('div', { class: 'layout-grid' }, Object.entries(LAYOUTS).map(([k, L]) => {
    const btn = h('button', { type: 'button', class: `layout-opt ${ev.layout === k ? 'on' : ''}`, onclick: () => { ev.layout = k; persist(); rerenderTab(); } });
    const mini = composePrint({ ...ev, layout: k, design: { ...ev.design, showText: true, overlay: '', bgImage: '' } }, [0, 1, 2, 3, 4, 5].map((i) => samplePhoto(i, 160, 120)));
    mini.className = 'layout-mini';
    btn.append(mini, h('small', {}, L.label));
    return btn;
  }));

  // ---------- tabs ----------
  const tabs = {
    pengalaman: ['Pengalaman photo booth', () => [
      h('div', { class: 'sec-title' }, 'Layout foto'),
      ...tabs.layout[1](),
      h('div', { class: 'sec-title' }, 'Desain & frame'),
      ...tabs.desain[1](),
      h('div', { class: 'sec-title' }, 'Mode'),
      field('Mode capture', select('mode', { photo: 'Foto', gif: 'GIF animasi + cetak', boomerang: 'Boomerang' }, rerenderTab)),
      toggle('allowModeSelect', 'Tamu bisa memilih mode di layar awal'),
      ev.mode === 'gif' && field('Jumlah frame GIF', num('gif.frames', 2, 8)),
      ev.mode === 'gif' && field('Kecepatan GIF (ms per frame)', range('gif.delay', 150, 1200, 50)),
      ev.mode === 'boomerang' && field('Jumlah frame boomerang', range('boomerang.frames', 8, 30)),
      h('div', { class: 'sec-title' }, 'Hitung mundur'),
      field('Hitung mundur sebelum foto 1 (detik)', range('countdown', 1, 10)),
      field('Hitung mundur sebelum foto lainnya (detik)', range('countdownOthers', 1, 10)),
      field('Lama foto ditampilkan (detik)', range('shotPause', 0.5, 5, 0.5)),
      ev.mode === 'photo' && toggle('alsoGif', 'Buat juga GIF dari foto'),
      h('p', { class: 'muted small' }, `Foto per sesi: ${shotsFor(ev)}`),
    ]],
    layout: ['Layout', () => [
      customSection(),
      h('div', { class: 'panel-title', style: { marginTop: '14px' } }, 'Layout bawaan'),
      layoutPicker(),
      h('div', { style: { marginTop: '16px' } }, templateBox()),
    ]],
    desain: ['Desain', () => ev.layout === 'custom' ? [
      h('div', { class: 'note col', style: { alignItems: 'flex-start' } },
        h('b', {}, '🎨 Event ini memakai template kustom'),
        h('a', { class: 'btn sm primary', href: `#/template/event/${encodeURIComponent(ev.id)}` }, '✎ Buka Editor Template')),
      field('Judul', text('design.title')),
      field('Sub judul', text('design.subtitle', 'mis. 12 Desember 2026')),
    ] : [
      h('div', { class: 'grid2' }, field('Warna latar', color('design.bgColor')), field('Warna teks', color('design.textColor'))),
      imagePick('design.bgImage', 'Gambar latar', '', 'bg'),
      imagePick('design.overlay', 'Overlay / frame PNG transparan', '', 'overlay'),
      toggle('design.showText', 'Tampilkan teks judul'),
      ev.design.showText && field('Judul', text('design.title')),
      ev.design.showText && field('Sub judul', text('design.subtitle', 'mis. 12 Desember 2026')),
      ev.design.showText && h('div', { class: 'field' }, h('span', {}, 'Font'), fontPicker(ev.design.font || 'Georgia', (f) => { ev.design.font = f; persist(); })),
      h('div', { class: 'grid2' }, field('Sudut membulat', range('design.radius', 0, 60)), field('Bingkai foto', range('design.border', 0, 30))),
      ev.design.border > 0 && field('Warna bingkai', color('design.borderColor')),
    ]],
    kamera: ['Pengaturan capture', () => [
      h('div', { class: 'panel-title' }, 'Live view'),
      toggle('capture.showLive', 'Tampilkan live view kamera saat hitung mundur'),
      h('div', { class: 'panel-title', style: { marginTop: '8px' } }, 'Flip & orientasi kamera'),
      camTester,
      toggle('capture.liveMatchPhoto', 'Live view sama dengan foto hasil'),
      !ev.capture.liveMatchPhoto && flipGroup('Tampilan di layar', 'mirrorPreview', 'capture.flipVPreview'),
      flipGroup('Foto yang disimpan', 'mirrorPhoto', 'capture.flipVPhoto'),
      field('Rotasi live view', select('capture.liveRotation', { 0: '0°', 90: '90°', 180: '180°', 270: '270°' })),
      h('div', { class: 'panel-title', style: { marginTop: '8px' } }, 'Hitung mundur & pengambilan'),
      toggle('capture.autoTrigger', 'Ambil foto otomatis setelah hitung mundur'),
      toggle('capture.flashWhite', 'Layar berkedip putih saat foto diambil'),
      toggle('capture.cancelButton', 'Tampilkan tombol batal saat pengambilan'),
      toggle('capture.thumbnails', 'Tampilkan thumbnail foto yang sudah diambil'),
      h('div', { class: 'sec-title' }, 'Kata penyemangat'),
      toggle('capture.hype', 'Munculkan kata penyemangat saat foto'),
      ev.capture.hype !== false && listEditor((ev.capture.hypeWords ||= []), 'mis. Keren!'),
      h('div', { class: 'sec-title' }, 'Say cheese'),
      imagePick('capture.sayCheese', 'Gambar "Say cheese"', '', 'cheese'),
    ]],
    filter: ['Filter & efek', filterTab],
    layar: ['Editor layar', () => [
      h('div', { class: 'row gap-s wrap' },
        h('a', { class: 'btn sm primary', href: `#/screen/${encodeURIComponent(ev.id)}` }, '✎ Buka Editor Layar'),
        h('button', { class: 'btn sm', type: 'button', onclick: () => openThemePicker(ev.id, reloadEvent) }, '🎨 Pilih Tema'),
        ev.screen && h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { ev.screen = null; persist(); rerenderTab(); schedulePreview(); } }, 'Pakai layar sederhana')),
      field('Judul layar awal', text('welcome.headline')),
      field('Teks kecil', text('welcome.sub')),
      field('Warna aksen tombol', color('welcome.accent')),
      !ev.screen && imagePick('welcome.bgImage', 'Gambar latar', '', 'welcome'),
    ]],
    cetak: ['Pengaturan cetak', () => [
      toggle('print.enabled', 'Tampilkan tombol Cetak untuk tamu'),
      toggle('print.auto', 'Cetak otomatis setelah sesi selesai'),
      h('div', { class: 'grid2' }, field('Jumlah cetak default', num('print.copies', 1, 10)), field('Maks. cetak oleh tamu', num('print.maxCopies', 1, 10))),
      h('div', { class: 'panel-title', style: { marginTop: '8px' } }, 'Batas cetak'),
      toggle('print.limitEnabled', 'Batasi jumlah cetak'),
      ev.print.limitEnabled && h('div', { class: 'grid2' }, field('Maks. per event (lembar)', num('print.perEvent', 1, 9999)), field('Maks. per sesi (lembar)', num('print.perSession', 1, 20))),
    ]],
    berbagi: ['Pengaturan berbagi', () => [
      h('div', { class: 'sec-title first' }, 'QR code'),
      toggle('share.showQr', 'Tampilkan QR code untuk diunduh tamu'),
      h('div', { class: 'sec-title' }, 'Layar berbagi'),
      field('Judul layar berbagi', text('sharing.title')),
      field('Kembali ke layar awal setelah (detik)', range('sharing.timeout', 10, 300, 5)),
      toggle('sharing.qrOnScreen', 'Tampilkan QR langsung di layar'),
      toggle('sharing.showOriginals', 'Tampilkan thumbnail foto asli'),
      toggle('sharing.retake', 'Tampilkan tombol Ulangi'),
      toggle('sharing.deleteButton', 'Tampilkan tombol hapus foto'),
      ev.sharing.deleteButton && field('Teks tombol hapus', text('sharing.deleteText')),
      field('Teks tombol selesai', text('sharing.doneText')),
    ]],
    latar: ['Hapus latar', () => [
      toggle('greenScreen.enabled', 'Aktifkan green screen'),
      ev.greenScreen.enabled && imagePick('greenScreen.bgImage', 'Latar pengganti', '', 'gs'),
      ev.greenScreen.enabled && field('Kekuatan', range('greenScreen.strength', 0.1, 0.9, 0.05)),
      ev.greenScreen.enabled && assetList('greenScreen.backgrounds', 'Latar tambahan', 'gs'),
      ev.greenScreen.enabled && field('Jika ada beberapa latar', select('greenScreen.choose', { fixed: 'Selalu latar pertama', cycle: 'Bergiliran tiap sesi', guest: 'Tamu memilih sendiri' })),
    ]],
    survei: ['Survei & disclaimer', surveyTab],
    suara: ['Asisten virtual', attendantTab],
    online: ['Galeri online', onlineTab],
    ai: ['AI portrait', () => soon('AI portrait mengubah foto tamu menjadi gaya lukisan/kartun memakai AI. Butuh layanan AI online — akan ditambahkan nanti.')],
    led: ['Lampu LED', () => soon('Mengatur lampu LED (warna saat hitung mundur, kedip saat foto) lewat perangkat USB/Bluetooth. Butuh perangkat khusus — akan ditambahkan nanti.')],
  };
  function soon(text) {
    return [h('div', { class: 'soon-box' }, h('div', { class: 'soon-ico' }, '⏳'), h('b', {}, 'Segera hadir'), h('p', { class: 'muted' }, text))];
  }
  function cloudAlbumBox() {
    const box = h('div', { class: 'col gap', style: { alignItems: 'flex-start' } });
    const draw = () => {
      box.innerHTML = '';
      const link = ev.cloud?.album;
      if (!link) return box.append(
        h('button', { class: 'btn primary', type: 'button', onclick: async () => { try { ev.cloud = { ...(ev.cloud || {}), album: await eventAlbumLink(ev.id) }; persist(); draw(); } catch (err) { toast(err.message, 'err'); } } }, 'Buat link album'));
      box.append(h('div', { class: 'row gap', style: { alignItems: 'flex-start' } }, qrSvg(link, 160),
        h('div', { class: 'col gap-s' }, h('b', {}, 'Album event'), h('code', {}, link),
          h('div', { class: 'row gap-s wrap' },
            h('button', { class: 'btn sm', type: 'button', onclick: () => navigator.clipboard?.writeText(link).then(() => toast('Link disalin')) }, 'Salin link'),
            h('button', { class: 'btn sm', type: 'button', onclick: () => platform.openExternal(link) }, 'Buka album')))));
    };
    draw();
    return box;
  }
  function onlineTab() {
    const enc = encodeURIComponent(ev.id);
    const cloudPart = isLoggedIn()
      ? [h('div', { class: 'sec-title first' }, 'Server Lunarbooth'), cloudAlbumBox()]
      : [h('div', { class: 'note' }, h('span', {}, 'Login akun Lunarbooth agar foto disimpan di server & tamu dapat album online.'), h('a', { class: 'btn sm primary', href: '#/settings/akun' }, 'Login'))];
    if (!driveSupported) return cloudPart;
    return [...cloudPart, h('div', { class: 'sec-title' }, 'Google Drive'), ...driveTab(enc)];
  }
  function driveTab(enc) {
    if (!isConnected()) return [h('div', { class: 'soon-box' }, h('div', { class: 'soon-ico' }, '☁'), h('b', {}, 'Google Drive belum terhubung'),
      h('p', { class: 'muted' }, 'Galeri online memakai folder Google Drive per event. Tamu scan QR untuk melihat & mengunduh foto.'),
      h('a', { class: 'btn primary', href: '#/settings/drive' }, 'Hubungkan Google Drive'))];
    const box = h('div', { class: 'col gap', style: { alignItems: 'flex-start' } });
    const draw = () => {
      box.innerHTML = '';
      if (!ev.drive?.link) return box.append(h('p', { class: 'muted small' }, 'Album belum dibuat — otomatis dibuat saat unggahan pertama.'),
        h('button', { class: 'btn primary', type: 'button', onclick: async () => { try { await ensureEventFolder(ev); Object.assign(ev.drive ||= {}, (await getEvent(ev.id)).drive); draw(); } catch (err) { toast(err.message, 'err'); } } }, 'Buat album sekarang'));
      box.append(h('div', { class: 'row gap', style: { alignItems: 'flex-start' } }, qrSvg(ev.drive.link, 160),
        h('div', { class: 'col gap-s' },
          h('b', {}, 'Link album event'),
          h('code', {}, ev.drive.link),
          h('div', { class: 'row gap-s wrap' },
            h('button', { class: 'btn sm', type: 'button', onclick: () => navigator.clipboard?.writeText(ev.drive.link).then(() => toast('Link disalin')) }, 'Salin link'),
            h('button', { class: 'btn sm', type: 'button', onclick: () => platform.openExternal(ev.drive.link) }, 'Buka di Drive'),
            h('a', { class: 'btn sm', href: `#/event/${enc}` }, 'Lihat foto di dashboard')))));
    };
    draw();
    return [
      toggle('share.autoUpload', 'Unggah otomatis ke Google Drive setelah setiap sesi'),
      h('p', { class: 'muted small' }, 'Folder Drive bersifat publik: siapa pun dengan link bisa melihat. Foto per sesi punya link & QR sendiri di layar berbagi.'),
      h('div', { class: 'panel-title' }, 'Album Drive'),
      box,
    ];
  }
  // One section per route (#/event/:id/:section), chosen in the event sidebar
  if (!tabs[section]) section = 'pengalaman';
  const current = section;
  const body = h('div', { class: `tab-body ${current === 'kamera' ? 'cam' : ''}` });
  function rerenderTab() {
    body.innerHTML = '';
    body.append(...tabs[current][1]().filter(Boolean));
  }

  // ---------- camera flip tester (kamera tab) ----------
  let testStream = null, testTimer = 0;
  const testVideo = h('video', { class: 'ct-video', muted: true, playsinline: true });
  const testResult = h('canvas', { class: 'ct-result' });
  const testMsg = h('p', { class: 'muted small', role: 'status' });
  const testBtn = h('button', { class: 'btn', type: 'button' }, 'Nyalakan kamera untuk mencoba');
  const camTester = h('div', { class: 'cam-tester' },
    h('div', { class: 'ct-panes' },
      h('figure', {}, h('div', { class: 'ct-frame' }, testVideo), h('figcaption', {}, 'Tampilan di layar tamu')),
      h('figure', {}, h('div', { class: 'ct-frame' }, testResult), h('figcaption', {}, 'Foto yang disimpan'))),
    h('div', { class: 'row gap wrap' }, testBtn), testMsg);
  function applyTester() {
    const rot = +ev.capture.liveRotation || 0;
    // a rotated 16:9 picture is shrunk so it still fits inside its frame
    const fit = rot === 90 || rot === 270 ? ` scale(${(9 / 16).toFixed(3)})` : '';
    testVideo.style.transform = liveTransform(ev, getSettings()).join(' ') + fit;
    if (!testStream || testVideo.videoWidth < 32) return;
    try {
      const c = grabFrame(testVideo, ev.mirrorPhoto, 360, rot, !!ev.capture.flipVPhoto);
      testResult.width = c.width; testResult.height = c.height;
      testResult.getContext('2d').drawImage(c, 0, 0);
    } catch { /* camera restarting */ }
  }
  function stopTester() { clearInterval(testTimer); stopStream(testStream); testStream = null; testBtn.textContent = 'Nyalakan kamera untuk mencoba'; }
  testBtn.onclick = async () => {
    if (testStream) { stopTester(); return; }
    testBtn.disabled = true; testMsg.textContent = 'Membuka kamera…';
    try {
      testStream = await openCamera(testVideo);
      testMsg.textContent = 'Gerakkan tangan di depan kamera untuk melihat arahnya. Angkat tangan kanan Anda: di layar tamu harus terlihat di sisi yang Anda harapkan.';
      testBtn.textContent = 'Matikan kamera';
      testTimer = setInterval(applyTester, 250);
      applyTester();
    } catch (err) { testMsg.textContent = cameraError(err); testStream = null; }
    testBtn.disabled = false;
  };
  applyTester();

  // ---------- live preview ----------
  const previewBox = h('div', { class: 'preview-box' });
  // welcome screen as guests see it (custom design if any, else the simple one built from the fields)
  async function drawScreenPreview() {
    const sc = ev.screen || defaultScreen(ev, deviceForScreen());
    const images = new Map();
    const names = [sc.bgImage, ...(sc.elements || []).filter((e) => e.type === 'image').map((e) => e.src)].filter(Boolean);
    await Promise.all(names.map(async (n) => { try { images.set(n, await loadImage(await platform.url(`${eventBase(ev.id)}/${n}`))); } catch { /* missing file */ } }));
    const box = h('div', { class: 'tp-screen', style: { aspectRatio: `${sc.w}/${sc.h}` } });
    const r = renderScreen(sc, ev, { images, editor: false });
    box.append(r.root);
    previewBox.innerHTML = '';
    previewBox.append(box);
    requestAnimationFrame(r.fit);
  }
  let pvTimer;
  function schedulePreview() { clearTimeout(pvTimer); pvTimer = setTimeout(drawPreview, 150); }
  async function drawPreview() {
    if (current === 'layar') return drawScreenPreview();
    const n = shotsFor({ ...ev, mode: 'photo' });
    const photos = Array.from({ length: n }, (_, i) => applyFilter(samplePhoto(i), ev.filter));
    const images = ev.layout === 'custom' && ev.custom ? await loadTemplateImages(eventBase(ev.id), ev.custom) : null;
    const [bg, overlay] = await Promise.all([
      ev.design.bgImage ? platform.url(`${ev.id}/${ev.design.bgImage}`).then(loadImage).catch(() => null) : null,
      ev.design.overlay ? platform.url(`${ev.id}/${ev.design.overlay}`).then(loadImage).catch(() => null) : null,
    ]);
    const c = composePrint(ev, photos, { bg, overlay, images });
    c.className = 'preview-canvas';
    previewBox.innerHTML = '';
    previewBox.append(c);
  }

  const meta = menuItem(current);
  const withPreview = ['pengalaman', 'filter', 'latar', 'cetak', 'layar'].includes(current);
  main.append(
    h('div', { class: 'sec-head' },
      h('div', {}, h('h1', {}, meta?.label || tabs[current][0]), h('div', { class: 'row gap-s' }, status, DOC_FOR[current] && h('a', { class: 'doc-link', href: `#/docs/${DOC_FOR[current]}` }, '📖 Panduan'))),
      current === 'pengalaman' && h('button', { class: 'btn', onclick: () => openThemePicker(ev.id, reloadEvent) }, '🎨 Pilih tema')),
    h('div', { class: `editor ${withPreview ? '' : 'single'}` },
      h('div', { class: 'editor-form card' }, body),
      withPreview && h('div', { class: 'editor-preview' }, h('div', { class: 'muted small center' }, current === 'layar' ? 'Pratinjau layar awal' : 'Pratinjau cetak'), previewBox)),
    // narrow screens: the preview sits below the form, so offer a jump to it
    withPreview ? h('button', { class: 'pv-fab', type: 'button', onclick: (e) => { const pv = main.querySelector('.editor-preview'); const below = pv.getBoundingClientRect().top > innerHeight * 0.5; (below ? pv : main.querySelector('.editor-form')).scrollIntoView({ behavior: 'smooth', block: 'start' }); e.currentTarget.textContent = below ? '✎ Kembali ke pengaturan' : '👁 Lihat pratinjau'; } }, '👁 Lihat pratinjau') : '');
  rerenderTab();
  drawPreview();

  return async () => { stopTester(); clearTimeout(saveTimer); await saveEvent(ev); };
}
