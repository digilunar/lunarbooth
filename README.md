# Lunarbooth

[English](README.en.md) · **Bahasa Indonesia**

Aplikasi photobooth multi-event untuk **Windows** (Electron) dan **iPad/iPhone** (Capacitor), terinspirasi alur kerja dslrBooth/LumaBooth.

## Tangkapan Layar

| Layar selamat datang | Editor layar | Template cetak |
|---|---|---|
| ![Layar selamat datang](docs/preview/welcome-fm-night-landscape.png) | ![Editor layar](docs/preview/editor-layar.png) | ![Template cetak](docs/preview/print-fm-night.jpg) |

Contoh tema: **Fun Match Badminton** — Night Court, Daylight, dan Smash Comic (lihat `docs/preview/` untuk semuanya).

## Fitur

| Area | Fitur |
|---|---|
| **Event** | Bisa membuat banyak event, duplikat event (desain ikut tersalin), hapus (masuk Recycle Bin), statistik sesi/cetak/online |
| **Folder terbuka** | `Pictures\Digilunar Booth Events\<tanggal nama event>\` berisi `Originals\`, `Prints\`, `GIF\`, `Assets\`, `event.json`, `sessions.json`. Folder utama bisa diganti |
| **Mode capture** | Foto (cetak), GIF animasi + cetak, Boomerang. Tamu bisa memilih mode sendiri (opsional) |
| **Layout cetak** | 9 layout 300 dpi 4×6: Strip 2×6 (3/4 foto, 2 strip per lembar), Portrait 1/2 foto, Polaroid, Grid 2×2, Landscape 1/3/6 foto |
| **Tema** | Galeri tema berkategori (Olahraga, Pernikahan, Ulang tahun, Pesta, Korporat, Template saya) + pencarian. Satu klik menerapkan layar awal + template cetak + warna. Termasuk 3 tema **Fun Match Badminton** (Night Court, Daylight, Smash Comic). Lihat `docs/preview/` |
| **Editor Layar** | Desain layar "Selamat datang" ala Canva: teks (otomatis/bebas), gambar, bentuk, tombol Foto/GIF/Boomerang dengan toggle AKTIF/MATI, tombol galeri tamu, tombol kunci admin, live view kamera (gelap/blur), latar, ukuran layar iPad/monitor, layer, undo/redo |
| **Pengambilan foto** | Hitung mundur foto 1 & foto lainnya terpisah, lama foto ditampilkan, balik foto, "Buat juga GIF dari foto" |
| **Layar Foto** | Live view on/off, rotasi live view 0/90/180/270° (hasil ikut diputar), ambil otomatis atau tamu ketuk tiap foto, flash putih, tombol batal ✕, thumbnail, gambar "Say cheese" |
| **Layar berbagi** | Judul, timeout kembali ke awal, QR langsung/lewat tombol, thumbnail foto asli, tombol Ulangi, tombol hapus foto (teks bisa diubah), teks tombol selesai |
| **Survei & persetujuan** | Pertanyaan pilihan ganda / teks (wajib/opsional), disclaimer setuju/batal (batal = foto dihapus), jawaban tersimpan di `sessions.json`, ekspor CSV dari Galeri, jawaban 1–3 bisa dicetak di template |
| **Asisten suara** | Pemandu suara offline (TTS Bahasa Indonesia) di 6 momen sesi: sapaan, aba-aba sebelum foto, setelah foto, memproses, layar berbagi, terima kasih. Kalimat bisa diubah/diacak, atau ganti dengan MP3/M4A sendiri |
| **Template kustom** | Editor drag & drop: slot foto, judul/sub judul/tanggal otomatis, teks bebas, logo/stiker PNG, kotak warna, latar, overlay. Resize, rotasi, transparansi, layer, kunci/sembunyikan, undo/redo, snap grid. Disimpan di library (`_Templates\`) dan dipakai ulang di event mana pun |
| **Panduan frame** | Unduh PNG panduan berisi lubang foto yang sudah ditandai, ukuran persis, untuk didesain di Canva/Photopea |
| **Desain** | Warna & gambar latar, overlay PNG (frame dari Canva), judul/subjudul, font, sudut membulat, bingkai, pratinjau live |
| **Filter & efek** | Normal, B&W, Noir, Vintage, Hangat, Sejuk, Vivid, Glam, Glam B&W + **LUT .cube** sendiri. Tamu memilih (pratinjau live) atau bergiliran otomatis per sesi, pilih subset filter. **Beauty filter** (penghalus kulit) dengan tingkat kekuatan |
| **Green screen** | Chroma key, kekuatan bisa diatur, beberapa latar: tetap / bergiliran / tamu memilih |
| **Layar booth** | Layar awal custom, hitung mundur dengan suara, flash, thumbnail per jepretan, review GIF/cetak, ulangi, auto-reset saat idle |
| **Cetak** | Windows: cetak langsung tanpa dialog ke **Canon SELPHY** (terdeteksi otomatis), ukuran Postcard 100×148 / 4×6 / 5×7 / A6 / A5 / A4, cetak otomatis, batas cetak per sesi & per event (sesuai stok kertas), cetak ulang dari galeri. iOS: AirPrint |
| **Online** | Google Drive: folder per event dibagikan publik, unggah otomatis, QR code di layar review, antrean offline (diunggah ulang otomatis saat online), album QR event, salin link |
| **Galeri** | Grid per event, cetak ulang, unggah, QR, tampilkan di folder, hapus, **slideshow** layar penuh (live update) |
| **Kiosk** | Layar penuh, PIN admin untuk keluar, tombol fisik (Spasi/Enter dari USB buzzer, foot pedal, atau presenter) |

## Menjalankan di Windows

```powershell
npm install
npm start
```

Membuat installer `.exe` (hasilnya di `dist\`):

```powershell
npm run dist:win
```

### Kamera DSLR Canon
Install **EOS Webcam Utility** dari Canon, lalu pilih kamera itu di **Pengaturan › Kamera**. Kamera mirrorless/DSLR lain bisa dipakai lewat webcam utility pabrikannya atau capture card HDMI.

### Canon SELPHY (CP1300/CP1500)
1. Install driver SELPHY, sambungkan lewat USB atau Wi-Fi.
2. Di **Printing Preferences** driver, set Paper = **Postcard** dan **Borderless = On**.
3. Di app: **Pengaturan › Printer**, pilih SELPHY (biasanya sudah otomatis terpilih), kertas "Canon SELPHY Postcard", lalu klik **Tes cetak**.

## Google Drive (menu Pengaturan)
1. Buka [console.cloud.google.com](https://console.cloud.google.com) dan buat project.
2. Aktifkan **Google Drive API**.
3. Atur OAuth consent screen: pilih External, lalu tambahkan email Anda sebagai Test user.
4. Buka Credentials › Create OAuth client ID:
   - Untuk Windows pilih tipe **Desktop app**, lalu salin Client ID dan Secret ke Pengaturan.
   - Untuk iOS pilih tipe **iOS** dengan Bundle ID `id.digilunar.booth`, lalu salin Client ID ke kolom "iOS Client ID".
5. Klik **Hubungkan Google Drive**.

App memakai scope `drive.file`, jadi app hanya bisa membaca file yang dibuatnya sendiri. Folder event dibagikan sebagai "siapa pun yang memiliki link dapat melihat".

## iPad / iPhone
Build iOS harus dilakukan di **Mac dengan Xcode**:

```bash
npm install
npx cap add ios
npx cap sync ios
npx cap open ios
```

Lalu di Xcode, tambahkan pengaturan berikut ke `ios/App/App/Info.plist`:
- `NSCameraUsageDescription`: "Kamera dipakai untuk photobooth"
- `UIFileSharingEnabled` = YES dan `LSSupportsOpeningDocumentsInPlace` = YES. Dengan ini folder event terlihat di app **Files**.
- URL Types: tambahkan scheme `com.googleusercontent.apps.<CLIENT_ID_PREFIX>` untuk login Google.

Cara mencetak di iOS: tombol Cetak membuka share sheet. Pilih **Print**, lalu pilih SELPHY (lewat AirPrint, di Wi-Fi yang sama).

## Mode browser (uji coba)
`npm run serve` lalu buka http://localhost:5173. Data disimpan di IndexedDB. Mode ini hanya untuk mencoba UI, tanpa Drive dan tanpa folder.

## Struktur
```
electron/main.js      Window, protokol app:// & media://, file system (terkunci di folder event), print, OAuth, proxy Google API
electron/preload.js   Bridge aman ke renderer
renderer/js/platform  Adapter Windows / iOS / browser
renderer/js/store.js  Event, sesi, pengaturan
renderer/js/imaging.js Filter, green screen, layout, GIF
renderer/js/drive.js  Google Drive (PKCE OAuth, upload, antrean)
renderer/js/templates.js Library template kustom
renderer/js/screens/  Dashboard, Editor, Editor Template, Template, Booth, Galeri, Pengaturan
```

## Dukung Pengembangan ☕

Lunarbooth gratis dan open source (lisensi MIT). Jika aplikasi ini bermanfaat, dukungan Anda sangat berarti untuk pengembangan selanjutnya.

**Donasi via QRIS** (semua e-wallet & mobile banking: GoPay, OVO, DANA, ShopeePay, BCA, dll) — klik tombol untuk membuka QR:

<a href="https://digilunar.eu.org/qris-digilunar.jpg"><img src="https://img.shields.io/badge/%E2%98%95_Donasi_via_QRIS-Buka_QR-orange?style=for-the-badge" alt="Donasi via QRIS"></a>

Terima kasih kepada semua pendukung 🙏
