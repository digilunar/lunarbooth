// Guest-facing pages (opened by scanning the booth QR). Plain HTML, mobile first, no external assets.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;

const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:"Segoe UI",-apple-system,BlinkMacSystemFont,Roboto,sans-serif;background:#f5f3ef;color:#1c1917;min-height:100vh}
header{background:#1f1a24;color:#fff;padding:14px 18px;display:flex;align-items:center;gap:10px}
header svg{width:32px;height:32px;flex-shrink:0}header b{font-weight:400}header b strong{font-weight:700}
header span{opacity:.8;font-size:14px;margin-left:auto;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
main{max-width:720px;margin:0 auto;padding:18px}
.photo{display:block;width:100%;border-radius:12px;box-shadow:0 14px 40px rgba(28,25,23,.18);background:#fff}
h1{font-size:22px;margin:18px 0 4px}p{color:#7a726a;margin:0 0 14px;font-size:14px}
.btns{display:grid;gap:10px;margin:16px 0}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;padding:14px;border-radius:12px;background:#e11d48;color:#fff;text-decoration:none;font-weight:700;font-size:16px}
.btn.alt{background:#fff;color:#1c1917;border:1px solid #e5e0d8}
.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px;margin-top:8px}
.thumbs a img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;display:block}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.grid a img{width:100%;aspect-ratio:2/3;object-fit:cover;border-radius:10px;display:block;background:#eee;box-shadow:0 6px 18px rgba(28,25,23,.12)}
footer{text-align:center;color:#a8a29e;font-size:12px;padding:24px}footer img{margin-bottom:4px}.luna{display:block;width:120px;margin:24px auto 0}`;

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Lunarbooth"><defs><linearGradient id="lbg-moon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#be123c"/></linearGradient><mask id="lbg-cut"><rect width="64" height="64" fill="#fff"/><circle cx="40.5" cy="25" r="15.5" fill="#000"/></mask></defs><rect width="64" height="64" rx="15" fill="#1f1a24"/><circle cx="30" cy="34" r="19" fill="url(#lbg-moon)" mask="url(#lbg-cut)"/><circle cx="40.5" cy="25" r="7.5" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="2.6"/><circle cx="40.5" cy="25" r="2.6" fill="#fff"/><path d="M51 9.5c.6 2.6 1.4 3.4 4 4-2.6.6-3.4 1.4-4 4-.6-2.6-1.4-3.4-4-4 2.6-.6 3.4-1.4 4-4z" fill="#fde68a"/></svg>`;

const shell = (title, eventName, body) => `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#1f1a24"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<title>${esc(title)}</title><style>${CSS}</style></head><body>
<header>${LOGO}<b>Lunar<strong>booth</strong></b><span>${esc(eventName)}</span></header>
<main>${body}</main><footer><img src="/img/mascot/luna-peace.svg" alt="" width="44" height="52"><br>Diabadikan dengan Lunarbooth</footer></body></html>`;

// WebP -> JPEG in the guest's browser (no server-side image library needed)
const JPG_SCRIPT = `<script>
document.getElementById('jpg').addEventListener('click', function (e) {
  e.preventDefault();
  var a = this, label = a.textContent;
  a.textContent = 'Menyiapkan…';
  fetch(a.href).then(function (r) { return r.blob(); }).then(function (b) { return createImageBitmap(b); }).then(function (bmp) {
    var c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0);
    c.toBlob(function (j) {
      var l = document.createElement('a'); l.href = URL.createObjectURL(j); l.download = a.dataset.name; l.click();
      a.textContent = label;
    }, 'image/jpeg', 0.95);
  }).catch(function () { a.textContent = label; window.location = a.href; });
});
</script>`;

export function sessionPage({ eventName, meta, files, base }) {
  const main = files.includes(meta.main) ? meta.main : files.find((f) => /\.(gif|jpe?g|png|webp)$/i.test(f));
  if (!main) return shell('Foto belum tersedia', eventName, '<img class="luna" src="/img/mascot/luna-camera.svg" alt=""><h1>Foto sedang diunggah…</h1><p>Muat ulang halaman ini sebentar lagi.</p>');
  const others = files.filter((f) => f !== main && /\.(gif|jpe?g|png|webp)$/i.test(f));
  const url = (f) => `${base}/f/${enc(f)}`;
  return shell('Foto Anda', eventName, `
    <img class="photo" src="${url(main)}" alt="Foto">
    <h1>Foto Anda siap! 🎉</h1>
    <p>Tekan dan tahan foto untuk menyimpan, atau pakai tombol di bawah.</p>
    <div class="btns">
      <a class="btn" href="${url(main)}" download="${esc(main)}">⬇ Unduh foto</a>
      ${/\.webp$/i.test(main) ? `<a class="btn alt" href="${url(main)}" id="jpg" data-name="${esc(main.replace(/\.webp$/i, '.jpg'))}">⬇ Unduh JPEG (untuk cetak)</a>` : ''}
    </div>
    ${/\.webp$/i.test(main) ? JPG_SCRIPT : ''}
    ${others.length ? `<p>Foto lainnya:</p><div class="thumbs">${others.map((f) => `<a href="${url(f)}" download="${esc(f)}"><img src="${url(f)}" alt="" loading="lazy"></a>`).join('')}</div>` : ''}`);
}

export function albumPage({ eventName, sessions }) {
  const body = sessions.length
    ? `<h1>Album ${esc(eventName)}</h1><p>${sessions.length} foto · ketuk untuk membuka & mengunduh.</p>
       <div class="grid">${sessions.map((s) => `<a href="/s/${enc(s.token)}"><img src="/s/${enc(s.token)}/f/${enc(s.main)}" alt="" loading="lazy"></a>`).join('')}</div>`
    : `<h1>Album ${esc(eventName)}</h1><p>Belum ada foto.</p>`;
  return shell('Album ' + eventName, eventName, body);
}

export const notFoundPage = () => shell('Tidak ditemukan', '', '<img class="luna" src="/img/mascot/luna-wave.svg" alt=""><h1>Halaman tidak ditemukan</h1><p>Link mungkin salah atau foto sudah dihapus.</p>');
