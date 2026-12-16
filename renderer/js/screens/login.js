// Login / register gate (shown before the app, like LumaBooth), plus forgot-password and the reset-link page.
import { h, toast } from '../ui.js';
import { platform } from '../platform/index.js';
import { login, register, syncNow, cloudUrl, forgotPassword, resetPassword } from '../cloud.js';

export const OFFLINE_KEY = 'lb-offline';
/** Native apps may run without an account (venue without internet). The hosted web app always needs one. */
export const canSkipLogin = () => platform.kind !== 'web';

const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', { class: 'muted' }, hint));

/** Two-column page: brand and mascot on the left, the form card on the right. */
function loginShell(main, card) {
  main.append(h('div', { class: 'login-page' },
    h('div', { class: 'login-side' },
      h('div', { class: 'login-brand' }, h('img', { class: 'logo-img', src: 'img/logo.svg', alt: '' }), h('span', {}, 'Lunar', h('b', {}, 'booth'))),
      h('div', { class: 'login-pitch' },
        h('img', { class: 'mascot login-mascot', src: 'img/mascot/luna-wave.svg', alt: 'Luna, kelinci bulan maskot Lunarbooth' }),
        h('h2', {}, 'Siap bikin acara berikutnya lebih seru?'),
        h('p', { class: 'login-lead' }, 'Anda yang menyiapkan booth-nya, tamu yang bersenang-senang. Mereka berpose sepuasnya, lalu pulang membawa foto sendiri.')),
      h('small', { class: 'login-server' }, cloudUrl().replace(/^https?:\/\//, ''))),
    h('div', { class: 'login-main' }, card)));
}

export async function renderLogin(main) {
  let mode = 'login';
  const email = h('input', { class: 'input', type: 'email', required: true, placeholder: 'email@contoh.com', autocomplete: 'username' });
  const pass = h('input', { class: 'input', type: 'password', required: true, minlength: 8, placeholder: 'Password', autocomplete: 'current-password' });
  const name = h('input', { class: 'input', placeholder: 'Nama tim / studio' });
  const code = h('input', { class: 'input code-input', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '123456', maxlength: 11, 'aria-describedby': 'code-hint' });
  const nameField = h('div', { hidden: true }, field('Nama', name));
  const passField = field('Password', pass);
  const codeField = h('div', { hidden: true }, h('label', { class: 'field' }, h('span', {}, 'Kode verifikasi'), code,
    h('small', { class: 'muted', id: 'code-hint' }, 'Ketik 6 angka dari aplikasi authenticator. Tanpa HP? Pakai kode cadangan.')));
  const title = h('h1', {}, 'Masuk');
  const sub = h('p', { class: 'muted' });
  const submit = h('button', { class: 'btn primary lg block-full', type: 'submit' });
  const err = h('div', { class: 'login-err', role: 'alert', hidden: true });
  const info = h('div', { class: 'login-info', role: 'status', hidden: true });
  const toggle = h('a', { href: '#', onclick: (e) => { e.preventDefault(); setMode(mode === 'register' ? 'login' : mode === 'login' ? 'register' : 'login'); } });
  const forgot = h('a', { href: '#', class: 'small login-forgot', onclick: (e) => { e.preventDefault(); setMode('forgot'); } }, 'Lupa password?');
  const devPick = h('div', { class: 'dev-pick', hidden: true });

  const TEXT = {
    login: ['Masuk', 'Senang melihat Anda lagi. Masuk untuk lanjut menyiapkan acara.', 'Masuk'],
    register: ['Buat akun', 'Buat akun, lalu siapkan acara pertama Anda.', 'Daftar'],
    forgot: ['Lupa password', 'Masukkan email akun Anda. Kami kirim link untuk membuat password baru.', 'Kirim link'],
    code: ['Verifikasi 2 langkah', 'Satu langkah lagi untuk memastikan ini memang Anda.', 'Masuk'],
  };
  function setMode(m) {
    mode = m;
    [title.textContent, sub.textContent, submit.textContent] = TEXT[m];
    nameField.hidden = m !== 'register';
    passField.hidden = m === 'forgot' || m === 'code';
    pass.required = !passField.hidden;
    email.closest?.('.field') && (email.closest('.field').hidden = m === 'code');
    codeField.hidden = m !== 'code';
    forgot.hidden = m !== 'login';
    pass.autocomplete = m === 'register' ? 'new-password' : 'current-password';
    toggle.replaceChildren(...(m === 'login' ? ['Belum punya akun? ', h('b', {}, 'Daftar')] : m === 'register' ? ['Sudah punya akun? ', h('b', {}, 'Masuk')] : [h('b', {}, '← Kembali ke halaman masuk')]));
    if (m !== 'code') code.value = '';
    err.hidden = true; info.hidden = true; devPick.hidden = true;
    submit.disabled = false;
    setTimeout(() => (m === 'code' ? code : m === 'register' ? name : email).focus(), 30);
  }

  /** Package device limit reached: let the owner sign one device out and continue here. */
  function showDevicePick(ex) {
    devPick.replaceChildren(
      h('p', { class: 'small' }, 'Pilih perangkat yang mau dikeluarkan:'),
      ...(ex.data.devices || []).map((d) => h('div', { class: 'dev-row' },
        h('div', {}, h('b', {}, d.name), h('small', { class: 'muted' }, 'Terakhir dipakai ', new Date(d.lastSeen).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }))),
        h('button', { class: 'btn sm', type: 'button', onclick: () => doSubmit(d.id) }, 'Keluarkan & masuk'))));
    devPick.hidden = false;
  }

  let replacing;
  async function doSubmit(replaceDevice = replacing) {
    replacing = replaceDevice;
    const label = submit.textContent;
    err.hidden = true; info.hidden = true; devPick.hidden = true;
    submit.disabled = true;
    submit.textContent = 'Tunggu sebentar…';
    try {
      if (mode === 'forgot') {
        const r = await forgotPassword(email.value.trim());
        info.textContent = r.mailReady
          ? `Kalau ${email.value.trim()} terdaftar, link atur ulang sudah dikirim ke email itu. Cek juga folder spam. Link berlaku 1 jam.`
          : 'Pengiriman email belum diaktifkan di server ini. Hubungi admin Lunarbooth untuk mengatur ulang password.';
        info.hidden = false;
        submit.textContent = label; submit.disabled = false;
        return;
      }
      const u = mode === 'register'
        ? await register(email.value.trim(), pass.value, name.value.trim())
        : await login(email.value.trim(), pass.value, replaceDevice, mode === 'code' ? code.value.trim() : undefined);
      localStorage.removeItem(OFFLINE_KEY);
      toast(`Halo ${u.name}!`, 'ok');
      syncNow().then((r) => { if (r.down) toast(`${r.down} template/event diambil dari akun Anda`, 'ok'); }).catch((ex2) => toast('Sinkron gagal: ' + ex2.message, 'err'));
      location.hash = '#/';
    } catch (ex) {
      submit.textContent = label; submit.disabled = false;
      if (ex.code === 'twofa_required') { setMode('code'); return; }
      err.textContent = ex.message;
      err.hidden = false;
      if (ex.code === 'device_limit') showDevicePick(ex);
      if (mode === 'code') code.select();
    }
  }

  const form = h('form', { class: 'login-form', onsubmit: (e) => { e.preventDefault(); doSubmit(); } },
    title, sub,
    nameField,
    field('Email', email),
    passField, codeField,
    err, info, devPick, submit,
    h('div', { class: 'login-alt' }, forgot, toggle));
  setMode('login');

  loginShell(main, h('div', { class: 'card login-card' }, form,
    canSkipLogin() && h('button', { class: 'btn ghost login-skip', type: 'button', onclick: () => { localStorage.setItem(OFFLINE_KEY, '1'); location.hash = '#/'; } }, 'Pakai offline tanpa akun →')));
  setTimeout(() => email.focus(), 50);
}

/** Page opened from the reset email: #/reset/<token>. */
export async function renderReset(main, token) {
  const pass = h('input', { class: 'input', type: 'password', required: true, minlength: 8, autocomplete: 'new-password', placeholder: 'Minimal 8 karakter' });
  const pass2 = h('input', { class: 'input', type: 'password', required: true, minlength: 8, autocomplete: 'new-password' });
  const err = h('div', { class: 'login-err', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary lg block-full', type: 'submit' }, 'Simpan password baru');
  const form = h('form', { class: 'login-form', onsubmit: async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (pass.value !== pass2.value) { err.textContent = 'Kedua password belum sama.'; err.hidden = false; return; }
    submit.disabled = true;
    try {
      const r = await resetPassword(token, pass.value);
      form.replaceChildren(
        h('h1', {}, 'Password sudah diganti'),
        h('p', { class: 'muted' }, 'Semua perangkat sudah dikeluarkan. Masuk lagi dengan password baru', r.twofa ? ' dan kode dari aplikasi authenticator.' : '.'),
        h('a', { class: 'btn primary lg block-full', href: '#/login' }, 'Ke halaman masuk'));
    } catch (ex) { err.textContent = ex.message; err.hidden = false; submit.disabled = false; }
  } },
  h('h1', {}, 'Buat password baru'),
  h('p', { class: 'muted' }, 'Setelah disimpan, semua perangkat yang masuk dengan akun ini akan dikeluarkan.'),
  field('Password baru', pass), field('Ulangi password baru', pass2),
  err, submit,
  h('div', { class: 'login-alt' }, h('a', { href: '#/login' }, h('b', {}, '← Kembali ke halaman masuk'))));
  loginShell(main, h('div', { class: 'card login-card' }, form));
  setTimeout(() => pass.focus(), 50);
}
