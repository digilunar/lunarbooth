// Tutorials and explanations. The app screens stay clean; everything long lives here.
// Each topic: [id, icon, title, [section...]]; a section is { h, p?, ol?, ul? }.
export const DOCS = [
  ['mulai', '🚀', 'Mulai cepat', [
    { h: 'Dari nol sampai booth jalan', ol: [
      'Login akun Lunarbooth di Pengaturan › Akun.',
      'Buat event baru di beranda, beri nama dan tanggal.',
      'Pilih layout dan desain di Pengalaman photo booth.',
      'Tes kamera di Pengaturan capture.',
      'Klik "Mulai booth". Esc atau ⚙ untuk keluar.',
    ] },
    { h: 'Tombol fisik', p: 'Spasi atau Enter memulai sesi. USB buzzer, foot pedal, dan presenter remote bisa dipakai.' },
  ]],
  ['pengalaman', '◎', 'Pengalaman & layout', [
    { h: 'Ukuran cetak', p: 'Semua layout 300 dpi di kertas 4×6 inci (10×15 cm), misalnya Postcard. Layout Strip 2×6 dicetak dua sekaligus dalam satu lembar, tinggal digunting di tengah.' },
    { h: 'Gambar latar dan overlay', ul: [
      'Latar ideal: 1200×1800 (portrait) atau 1800×1200 (landscape).',
      'Overlay: PNG transparan seukuran kertas, diletakkan di atas foto. Bisa dibuat di Canva.',
    ] },
    { h: 'Template kustom', p: 'Posisi foto, teks, logo, dan stiker diatur di Editor Template. Judul dan Sub judul di Desain otomatis mengisi teks yang terhubung.' },
  ]],
  ['capture', '◉', 'Pengaturan capture & flip', [
    { h: 'Flip dan cermin', ul: [
      'Tampilan kamera: yang dilihat tamu di layar.',
      'Foto yang disimpan: hasil file. Tulisan di foto ikut terbalik kalau dibalik.',
      'Kamera belakang HP tidak pernah dibalik kiri-kanan karena bukan cermin.',
      'Nyalakan kamera di tester untuk melihat hasilnya langsung.',
    ] },
    { h: 'Rotasi live view', p: 'Untuk kamera yang dipasang miring, misalnya DSLR portrait. Hasil foto ikut diputar.' },
    { h: 'Kata penyemangat dan Say cheese', ul: [
      'Kata penyemangat diacak tiap sesi. Daftar kosong memakai 36 kata bawaan.',
      'Gambar Say cheese: PNG transparan, rekomendasi 810×1080.',
    ] },
  ]],
  ['kamera', '📷', 'Kamera DSLR / mirrorless', [
    { h: 'Canon', ol: [
      'Pasang "EOS Webcam Utility" (gratis dari Canon). Kamera muncul sebagai webcam.',
      'Sambungkan lewat USB, set ke mode Movie, matikan auto power off.',
      'Pilih "EOS Webcam Utility" di Pengaturan › Kamera.',
    ] },
    { h: 'Nikon dan Sony', p: 'Pakai Webcam Utility masing-masing atau capture card HDMI.' },
    { h: 'Kamera HP atau tablet', p: 'Depan: tamu melihat dirinya. Belakang: gambar lebih tajam, layar menghadap operator.' },
  ]],
  ['filter', '◐', 'Filter & LUT', [
    { h: 'Filter', p: 'Tamu selalu bisa memilih "Normal" (tanpa filter). Pilih filter yang ditawarkan di daftar Filter yang dipakai.' },
    { h: 'LUT warna', p: 'Unggah file .cube dari Lightroom, Photoshop, atau DaVinci. Hasilnya muncul sebagai filter "LUT kustom".' },
  ]],
  ['latar', '▤', 'Hapus latar', [
    { h: 'Green screen', ul: [
      'Pakai kain atau backdrop hijau polos.',
      'Cahaya harus rata, tanpa bayangan.',
      'Naikkan Kekuatan kalau tepi hijau masih terlihat.',
    ] },
  ]],
  ['layar', '▣', 'Layar awal & tema', [
    { h: 'Layar sederhana dan kustom', ul: [
      'Layar sederhana: judul, teks kecil, dan tombol di atas gambar latar atau kamera blur.',
      'Layar kustom: dirancang di Editor Layar (layer, tombol mode, galeri). Latarnya diatur di sana.',
      'Judul, teks kecil, dan warna aksen dipakai oleh keduanya.',
    ] },
    { h: 'Tema', p: 'Tombol "Pilih Tema" menerapkan desain layar dan cetak sekaligus.' },
  ]],
  ['suara', '♪', 'Asisten virtual', [
    { h: 'Cara kerja', ul: [
      'Menyapa, aba-aba sebelum foto, dan ucapan terima kasih.',
      'Memakai suara bawaan perangkat, bisa offline. Pilih suara Bahasa Indonesia.',
      'Tiap momen bisa diganti rekaman MP3 atau M4A.',
      '"Acak kalimat" memilih satu kalimat dari daftar tiap kali.',
    ] },
    { h: 'Suara Indonesia belum ada (Windows)', p: 'Pengaturan › Waktu & bahasa › Ucapan › Tambah suara › Indonesia.' },
  ]],
  ['survei', '☰', 'Survei & disclaimer', [
    { h: 'Jawaban', ul: [
      'Disimpan di sessions.json dan bisa diekspor CSV dari Galeri.',
      'Jawaban 1 sampai 3 bisa tampil di cetakan: di Editor Template tambah Teks, pilih "Jawaban survei".',
    ] },
  ]],
  ['berbagi', '⤴', 'Berbagi & galeri online', [
    { h: 'Server Lunarbooth', ul: [
      'Foto setiap sesi disimpan di server dan punya link serta QR sendiri.',
      'Tamu scan QR di layar berbagi untuk melihat dan mengunduh.',
      'Link album berisi semua foto event dan bisa dibagikan.',
    ] },
    { h: 'Unduh untuk dicetak', p: 'Foto di server berformat WebP. Halaman tamu punya tombol "Unduh JPEG" untuk aplikasi atau toko cetak yang belum mendukung WebP.' },
  ]],
  ['cetak', '⎙', 'Cetak & printer', [
    { h: 'Batas cetak', p: 'Sesuaikan dengan stok kertas, misalnya 1 pak kertas foto = 50, 100, atau 108 lembar.' },
    { h: 'Windows (aplikasi)', p: 'Daftar printer terbaca otomatis dan cetak jalan tanpa dialog. Canon SELPHY dipilih sendiri kalau ada.' },
    { h: 'Web: cetak tanpa dialog di Chrome', ol: [
      'Jadikan printer foto sebagai printer default Windows.',
      'Klik kanan pintasan Chrome › Properti. Di kolom Target tambahkan spasi dan --kiosk-printing.',
      'Tutup semua jendela Chrome, lalu buka lewat pintasan itu.',
    ] },
    { h: 'Canon SELPHY', ul: [
      'Windows: pasang driver dari canon.co.id, sambungkan USB atau Wi-Fi.',
      'Di Printing Preferences: Paper Size = Postcard, Borderless = ON, jadikan default.',
      'Kertas dan tinta: KP-108IN (108 lembar postcard 100×148 mm).',
      'iPad dan iPhone: SELPHY CP1300/CP1500 mendukung AirPrint lewat Wi-Fi yang sama.',
    ] },
    { h: 'Android dan iOS', p: 'Cetak lewat layar cetak Android atau AirPrint. Daftar printer otomatis hanya ada di aplikasi Windows.' },
  ]],
  ['penyimpanan', '📁', 'Penyimpanan', [
    { h: 'Folder event', p: 'Tiap event disimpan sebagai folder: Originals (foto asli), Prints (hasil cetak), GIF, Assets (desain), plus event.json dan sessions.json.' },
    { h: 'Lokasi di perangkat', ul: [
      'Windows: ganti folder utama di Pengaturan › Penyimpanan.',
      'iPad dan iPhone: app Files › On My iPad › Lunarbooth.',
      'Android: File Manager › Android › data › id.digilunar.booth. Di beberapa HP perlu disambung ke PC lewat USB.',
      'Web: disimpan di penyimpanan browser (IndexedDB) dan diunggah ke server.',
    ] },
  ]],
  ['akun', '👤', 'Akun, paket & sinkron', [
    { h: 'Paket', p: 'Paket membatasi jumlah event, perangkat, dan penyimpanan server. Akun baru mendapat paket Trial. Lihat isi tiap paket di menu profil › Paket & harga.' },
    { h: 'Foto akun tidak aktif', p: 'Kalau akun tidak dipakai lama, foto di server bisa dihapus otomatis. Anda diingatkan lewat email beberapa kali sebelumnya, dan masuk lagi membatalkan penghapusan. Foto di perangkat tidak terpengaruh.' },
    { h: 'Sinkron dan offline', ul: [
      'Foto selalu tersimpan di perangkat dulu, lalu diunggah otomatis saat ada internet.',
      'Kalau penyimpanan penuh atau paket berakhir, unggahan berhenti. Booth tetap jalan.',
      'Template dan event tersinkron antar perangkat yang login dengan akun yang sama.',
    ] },
    { h: 'Kompres foto', p: 'WebP paling hemat dan disarankan. Hanya salinan di server yang dikompres, foto di perangkat tetap kualitas penuh. Pilih "Tanpa kompres" kalau butuh kualitas penuh di unduhan tamu.' },
  ]],
  ['keamanan', '🔒', 'Keamanan akun', [
    { h: 'Verifikasi 2 langkah', ol: [
      'Pasang aplikasi authenticator di HP, misalnya Google Authenticator.',
      'Aktifkan di Pengaturan › Keamanan, scan QR, masukkan kode 6 angka.',
      'Simpan kode cadangan. Tiap kode hanya sekali pakai dan dipakai kalau HP hilang.',
    ] },
    { h: 'Lupa password', p: 'Pakai "Lupa password" di halaman login. Link dikirim lewat email, jadi SMTP harus sudah diatur admin.' },
  ]],
  ['drive', '☁', 'Google Drive (Windows & iOS)', [
    { h: 'Cadangan opsional', p: 'Hanya di aplikasi Windows dan iOS. Foto utama tetap di server Lunarbooth, Drive menyimpan salinan.' },
    { h: 'Membuat Client ID (sekali, ±5 menit)', ol: [
      'Buka console.cloud.google.com, buat project baru.',
      'APIs & Services › Library › aktifkan Google Drive API.',
      'OAuth consent screen › External › isi nama app, tambahkan email Anda sebagai Test user.',
      'Credentials › Create OAuth client ID: tipe Desktop app (Windows) atau iOS dengan Bundle ID id.digilunar.booth.',
      'Salin Client ID (dan Secret) ke Pengaturan › Google Drive, lalu klik Hubungkan.',
    ] },
    { h: 'Akses', p: 'App hanya melihat file yang dibuatnya sendiri. Folder event dibagikan publik "siapa pun dengan link".' },
  ]],
];

/** Docs topic for each event editor section and settings tab. */
export const DOC_FOR = {
  pengalaman: 'pengalaman', kamera: 'capture', suara: 'suara', layar: 'layar', filter: 'filter', latar: 'latar', survei: 'survei', berbagi: 'berbagi', cetak: 'cetak', online: 'berbagi',
};
