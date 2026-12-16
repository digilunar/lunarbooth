// "Keamanan akun" settings block: name, password change, two-step verification (authenticator app).
import { h, toast, qrSvg } from '../ui.js';
import { accountApi, cloudUser } from '../cloud.js';
import { saveSettings } from '../store.js';

const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', { class: 'muted' }, hint));
const pw = (autocomplete, extra = {}) => h('input', { class: 'input', type: 'password', autocomplete, required: true, ...extra });

/** Shows backup codes once, with copy and download. */
function backupCodesBox(codes) {
  const text = codes.join('\n');
  return h('div', { class: 'sec-codes' },
    h('p', { class: 'small' }, h('b', {}, 'Simpan kode cadangan ini sekarang.'), ' Setiap kode hanya bisa dipakai sekali, untuk masuk kalau HP Anda hilang. Kode ini tidak akan ditampilkan lagi.'),
    h('ol', { class: 'sec-code-list' }, codes.map((c) => h('li', {}, h('code', {}, c)))),
    h('div', { class: 'row gap wrap' },
      h('button', { class: 'btn sm', type: 'button', onclick: () => navigator.clipboard?.writeText(text).then(() => toast('Kode cadangan disalin', 'ok')) }, 'Salin'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([`Kode cadangan Lunarbooth (${cloudUser()?.email || ''})\n\n${text}\n`], { type: 'text/plain' })), download: 'lunarbooth-kode-cadangan.txt' });
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } }, 'Unduh .txt')));
}

export function securityBlock() {
  const box = h('div', { class: 'sec-block' }, h('p', { class: 'muted small' }, 'Memuat…'));
  let st = null;

  async function load() {
    try { st = await accountApi('GET', 'security'); draw(); } catch (err) { box.replaceChildren(h('p', { class: 'muted small' }, 'Pengaturan keamanan belum bisa dimuat: ', err.message)); }
  }

  /** Small form helper: runs fn on submit, shows the error under the form. */
  function form(children, fn, label) {
    const err = h('p', { class: 'small danger-text', role: 'alert', hidden: true });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, label);
    const f = h('form', { class: 'sec-form', onsubmit: async (e) => {
      e.preventDefault(); err.hidden = true; btn.disabled = true;
      try { await fn(f); } catch (ex) { err.textContent = ex.message; err.hidden = false; } finally { btn.disabled = false; }
    } }, ...children, err, h('div', { class: 'row gap wrap' }, btn));
    return f;
  }

  function nameForm() {
    const name = h('input', { class: 'input', value: cloudUser()?.name || '', required: true, autocomplete: 'organization' });
    return form([field('Nama tim / studio', name, 'Tampil di menu dan di email dari Lunarbooth.')], async () => {
      const r = await accountApi('PUT', 'profile', { name: name.value });
      saveSettings({ cloud: { user: r.user } });
      toast('Nama disimpan', 'ok');
    }, 'Simpan nama');
  }

  function passwordForm() {
    const cur = pw('current-password'), next = pw('new-password', { minlength: 8 }), again = pw('new-password', { minlength: 8 });
    return form([
      field('Password sekarang', cur),
      h('div', { class: 'grid2' }, field('Password baru', next, 'Minimal 8 karakter'), field('Ulangi password baru', again)),
    ], async (f) => {
      if (next.value !== again.value) throw new Error('Kedua password baru belum sama.');
      const r = await accountApi('POST', 'password', { current: cur.value, next: next.value });
      f.reset();
      toast(r.signedOut ? `Password diganti. ${r.signedOut} perangkat lain perlu masuk lagi.` : 'Password diganti', 'ok', 5000);
      load();
    }, 'Ganti password');
  }

  function twofaOff() {
    const wrap = h('div', { class: 'sec-2fa' });
    const start = () => {
      const pass = pw('current-password');
      wrap.replaceChildren(form([field('Konfirmasi password Anda', pass)], async () => {
        const r = await accountApi('POST', '2fa/setup', { password: pass.value });
        scan(r);
      }, 'Lanjut'));
      pass.focus();
    };
    const scan = ({ secret, uri }) => {
      const code = h('input', { class: 'input code-input', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, required: true, placeholder: '123456' });
      wrap.replaceChildren(
        h('ol', { class: 'sec-steps small' },
          h('li', {}, 'Pasang aplikasi authenticator di HP, misalnya Google Authenticator atau Microsoft Authenticator.'),
          h('li', {}, 'Di aplikasi itu, tambah akun lalu pindai kode QR ini.'),
          h('li', {}, 'Ketik 6 angka yang muncul di aplikasi.')),
        h('div', { class: 'sec-qr' }, qrSvg(uri, 180),
          h('div', { class: 'small' }, h('span', { class: 'muted' }, 'Tidak bisa memindai? Ketik kunci ini di aplikasi:'), h('code', { class: 'sec-secret' }, secret.replace(/(.{4})/g, '$1 ').trim()))),
        form([field('Kode dari aplikasi', code)], async () => {
          const r = await accountApi('POST', '2fa/enable', { code: code.value.trim() });
          toast('Verifikasi 2 langkah aktif', 'ok');
          st = { ...st, twofa: true, backupLeft: r.codes.length };
          draw(backupCodesBox(r.codes));
        }, 'Aktifkan'));
      code.focus();
    };
    wrap.append(
      h('p', { class: 'small' }, 'Selain password, masuk butuh kode dari aplikasi di HP.'),
      h('button', { class: 'btn', type: 'button', onclick: start }, 'Aktifkan verifikasi 2 langkah'));
    return wrap;
  }

  function twofaOn() {
    const wrap = h('div', { class: 'sec-2fa' });
    const actions = h('div', { class: 'row gap wrap' },
      h('button', { class: 'btn sm', type: 'button', onclick: () => {
        const pass = pw('current-password');
        wrap.replaceChildren(form([field('Konfirmasi password Anda', pass)], async () => {
          const r = await accountApi('POST', '2fa/backup', { password: pass.value });
          st.backupLeft = r.codes.length;
          draw(backupCodesBox(r.codes));
        }, 'Buat kode cadangan baru'));
        pass.focus();
      } }, 'Buat kode cadangan baru'),
      h('button', { class: 'btn sm ghost danger-text', type: 'button', onclick: () => {
        const pass = pw('current-password');
        const code = h('input', { class: 'input code-input', inputmode: 'numeric', autocomplete: 'one-time-code', required: true, maxlength: 11 });
        wrap.replaceChildren(
          h('p', { class: 'small' }, 'Setelah dimatikan, masuk cukup dengan password.'),
          form([field('Password', pass), field('Kode dari aplikasi atau kode cadangan', code)], async () => {
            await accountApi('POST', '2fa/disable', { password: pass.value, code: code.value.trim() });
            toast('Verifikasi 2 langkah dimatikan', 'ok');
            load();
          }, 'Matikan verifikasi 2 langkah'));
        pass.focus();
      } }, 'Matikan'));
    wrap.append(
      h('p', { class: 'small' }, h('span', { class: 'pill ok' }, 'Aktif'), ' Masuk butuh kode dari aplikasi authenticator.'),
      h('p', { class: `small ${st.backupLeft <= 2 ? 'warn-text' : 'muted'}` }, `Sisa kode cadangan: ${st.backupLeft}`, st.backupLeft <= 2 ? '. Buat kode baru supaya tidak terkunci kalau HP hilang.' : ''),
      actions);
    return wrap;
  }

  function draw(extra) {
    box.replaceChildren(
      h('div', { class: 'sec-group' }, h('h3', {}, 'Profil'), nameForm()),
      h('div', { class: 'sec-group' },
        h('h3', {}, 'Password'),
        st.passChangedAt && h('p', { class: 'muted small' }, 'Terakhir diganti ', new Date(st.passChangedAt).toLocaleDateString('id-ID', { dateStyle: 'long' })),
        passwordForm()),
      h('div', { class: 'sec-group' },
        h('h3', {}, 'Verifikasi 2 langkah'),
        extra || null,
        st.twofa ? twofaOn() : twofaOff(),
        !st.mailReady && h('p', { class: 'muted small' }, 'Email belum diatur di server, jadi notifikasi dan link lupa password belum terkirim.')));
  }

  load();
  return box;
}
