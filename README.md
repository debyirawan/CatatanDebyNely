# BukuKas Sheets

Aplikasi pencatatan dan dashboard keuangan pribadi berbasis **React + TypeScript + Vite + Tailwind CSS v4** yang terhubung langsung ke **Google Sheets** melalui **Google Apps Script (Web App)**, lengkap dengan fitur **Input Teks Cerdas (Gemini AI)**, sinkronisasi optimistis, manajemen kategori beserta ikon kustom, dan audit log otomatis (`LogData`).

Seluruh file sumber frontend, kode backend Google Apps Script (`gas/Code.gs`), serta panduan duplikasi lengkap tersedia di repositori ini agar aplikasi dapat diduplikasi persis sama kapan saja.

---

## Fitur Utama

- **Dashboard Arus Kas & Analitik**: Ringkasan pemasukan, pengeluaran, saldo bersih, grafik tren & rincian per kategori, serta filter periode, kategori, dan pencarian. Pada layar HP, kartu catatan transaksi tampil ringkas dalam 3 baris dengan tombol ikon edit dan hapus.
- **Catat Transaksi Cepat & Input Teks Cerdas (Gemini AI)**:
  - Drawer input berukuran ringkas (~70%) dengan gestur usap ke bawah dari pegangan atas untuk menutup (otomatis menutup jika mencapai >= 90% saat kosong, atau meminta konfirmasi bila sudah ada data).
  - Composer teks bergaya chat di bagian bawah drawer (`TransactionDrawer`) dengan tombol kirim bundar, tombol hentikan proses AI, serta tombol edit teks terakhir.
  - Perintah cepat di kotak teks: ketik `simpan` atau `batal` untuk langsung memicu konfirmasi simpan atau batal.
  - Mendukung input banyak baris sekaligus (dipisah koma `,`, titik koma `;`, atau baris baru) maupun edit baris manual masal.
- **Pengaturan Tampilan Interaktif dengan Asisten AI**:
  - Tab **Pengaturan > Tampilan** menyediakan chat interaktif berbasis Gemini AI untuk mengubah warna tema/aksen, nuansa latar/kartu, jenis huruf, gaya sudut kartu, kepadatan tata letak, maupun judul buku kas secara instan.
- **Backend Apps Script Cepat (`gas/Code.gs`) & Pembuatan Sheet Otomatis**:
  - Tidak ada ID Spreadsheet maupun URL `/exec` pribadi yang tertanam di repositori, sehingga aman di-clone ke GitHub.
  - Sheet wajib (`KATEGORI`, `input PENGELUARAN`, `input PEMASUKAN`, dan `LogData`) beserta seluruh header kolomnya otomatis dibuat oleh sistem saat pertama kali terhubung atau saat mengganti ID Spreadsheet di tab **Pengaturan > Sheet & Log**.
  - Menggunakan `UrlFetchApp.fetchAll` paralel untuk memilih endpoint Gemini Flash-Lite tercepat, menyimpannya di `CacheService` & `ScriptProperties`, serta menyesuaikan `maxOutputTokens` dan mode thinking secara dinamis.
- **Optimistic Sync + Riwayat Audit & Pulihkan Data (`LogData`)**:
  - Perubahan tampil instan di UI sambil menyinkronkan ke Google Sheets (dilengkapi tombol *Coba Lagi* jika koneksi gagal).
  - Setiap tambah/edit/hapus transaksi, perubahan kategori/ikon, pemulihan log, ubah sandi, dan durasi sesi otomatis dicatat ke sheet `LogData`.
  - Entri log hapus transaksi, edit transaksi, dan edit kategori memiliki tombol **Pulihkan Data** / **Kembalikan Sebelumnya**.
- **Keamanan Fleksibel (Login & Sandi Pengaturan Opsional)**:
  - Login menggunakan sandi (`ACCESS_PASSWORD`) dengan token sesi HMAC-SHA256 dan durasi sesi yang dapat dikonfigurasi (`SESSION_TTL_MINUTES`), serta kunci sandi terpisah untuk tab **Pengaturan**.
  - Baik sandi login dashboard maupun kunci sandi tab Pengaturan dapat dinonaktifkan atau diaktifkan kembali langsung dari **Pengaturan > Keamanan**.
- **PWA (Add to Home Screen Android)**:
  - Dilengkapi `manifest.json` (`display: standalone`), ikon PWA, indikator offline, dan service worker otomatis via `vite-plugin-pwa` agar dapat diinstal di layar utama Android.
- **Bot Telegram Interaktif (Pratinjau, Edit, Hapus & Tanya Data AI)**:
  - Catat transaksi via chat Telegram dengan **Pratinjau Transaksi** yang bisa diedit langsung sebelum tombol **Simpan** ditekan.
  - Kelola transaksi tersimpan lewat `/riwayat`, `/edit`, `/hapus`, ganti periode `/ringkasan`, dan tanya jawab data keuangan lewat Gemini AI (`/tanya` atau chat langsung).

---

## Struktur Repositori

```text
.
├── gas/
│   └── Code.gs                     # Kode sumber Google Apps Script (backend Sheets, Telegram, & Gemini AI)
├── public/
│   ├── icon.svg                    # Ikon vektor utama PWA
│   ├── pwa-192x192.png             # Ikon PWA 192x192
│   ├── pwa-512x512.png             # Ikon PWA 512x512
│   ├── pwa-maskable-512x512.png    # Ikon maskable Android
│   └── apple-touch-icon.png        # Ikon layar utama Apple/iOS
├── src/
│   ├── App.tsx                     # Shell utama aplikasi, onboarding setup, filter, sinkronisasi, dan navigasi
│   ├── index.css                   # Konfigurasi Tailwind CSS v4 & variabel tema dinamis (.bk-theme-root)
│   ├── main.tsx                    # Entry point React + registrasi Service Worker PWA
│   ├── types/
│   │   └── finance.ts              # Definisi tipe transaksi, kategori, filter, dan log
│   ├── hooks/
│   │   ├── usePWAInstall.ts        # Hook event beforeinstallprompt Android/desktop
│   │   └── useOnlineStatus.ts      # Hook status koneksi online/offline
│   ├── lib/
│   │   ├── appsScriptTemplate.ts   # Salinan APPS_SCRIPT_CODE & helper validasi URL Web App
│   │   ├── appsScriptClient.ts     # Klien HTTP POST ke Google Apps Script Web App
│   │   ├── aiParser.ts             # Pemanggil parseTransactions, customizeAppearance, & ping warm-up
│   │   ├── authSession.ts          # Manajemen token sesi login & kunci sandi Pengaturan
│   │   ├── optimisticSync.ts       # Antrean/status sinkronisasi optimistis
│   │   ├── sheetsEngine.ts         # Orkestrasi baca/tulis, ganti Spreadsheet ID, & inisialisasi sheet
│   │   ├── sheetParser.ts          # Parser baris Google Sheets menjadi objek transaksi & kategori
│   │   ├── csvParser.ts            # Parser & helper ekspor CSV
│   │   ├── formatters.ts           # Formatter rupiah (IDR) & tanggal Indonesia
│   │   └── appearance.ts           # Preferensi tampilan, token warna kustom, font, & gaya sudut
│   └── components/
│       ├── CategoryIcon.tsx        # Peta & badge ikon kategori kustom
│       ├── CategoryModal.tsx       # Modal tambah/edit kategori & ikon
│       ├── ConfirmMutationModal.tsx # Dialog konfirmasi simpan/hapus
│       ├── DashboardCharts.tsx     # Visualisasi grafik pengeluaran & arus kas
│       ├── EditTransactionModal.tsx # Modal edit satu transaksi
│       ├── LoginGate.tsx           # Layar kunci sandi masuk Web App
│       ├── PWAControls.tsx         # Tombol Instal App & banner indikator offline
│       ├── SettingsView.tsx        # Tab Pengaturan (Kategori, Tampilan AI, Keamanan, Sheet & Log)
│       ├── ThemeSettingsModal.tsx  # Komponen BrandAvatar
│       ├── TransactionDrawer.tsx   # Drawer catat transaksi ringkas (swipe-down) + Gemini AI
│       ├── TransactionTable.tsx    # Tabel desktop & kartu 3-baris mobile daftar transaksi
│       └── WriteSetupModal.tsx     # Modal salin kode GAS & konfigurasi URL Web App (/exec)
├── index.html
├── metadata.json
├── package.json
├── tsconfig.json
├── vite.config.ts
└── .env.example
```

---

## Cara Duplikasi Aplikasi (Clone dari GitHub)

### 1. Siapkan Google Spreadsheet Baru

Buat **Google Spreadsheet kosong baru**. Anda **tidak perlu** membuat tab atau kolom secara manual terlebih dahulu — sistem akan otomatis membuat dan melengkapi keempat sheet berikut beserta header kolomnya:

1. **Sheet `KATEGORI`** (`kategori`, `keterangan kategori`)
2. **Sheet `input PENGELUARAN`** (`TANGGAL`, `KETERANGAN`, `KATEGORI`, `PENGELUARAN`)
3. **Sheet `input PEMASUKAN`** (`TANGGAL`, `KETERANGAN`, `NOMINAL`)
4. **Sheet `LogData`** (`Waktu`, `Aksi`, `Sheet Target`, `Baris / Target`, `Data Sebelumnya`, `Data Sesudahnya`, `Ringkasan Perubahan`, `Status & Sumber`)

---

### 2. Pasang & Deploy Google Apps Script (`gas/Code.gs`)

1. Di Google Spreadsheet baru Anda, buka **Extensions > Apps Script** (atau buat proyek Apps Script standalone lalu hubungkan ID Spreadsheet-nya).
2. Hapus kode bawaan di `Code.gs`, lalu salin seluruh isi file [`gas/Code.gs`](./gas/Code.gs) dari repositori ini dan tempelkan ke editor Apps Script.
3. Buka **Project Settings (ikon gerigi) > Script Properties**, lalu tambahkan properti berikut:
   - `ACCESS_PASSWORD` — Sandi untuk masuk ke Web App (opsional jika login dinonaktifkan nanti).
   - `GEMINI_API_KEY` — API key Gemini Anda (dari Google AI Studio) untuk fitur Input Teks Cerdas & Asisten Tampilan AI.
   - `TARGET_SPREADSHEET_ID` *(opsional)* — ID Spreadsheet tujuan jika memakai Apps Script standalone (bisa juga diisi langsung dari menu **Pengaturan > Sheet & Log**).
   - `SESSION_TTL_MINUTES` *(opsional)* — Durasi sesi login dalam menit (default `60`, rentang `5`–`10080`).
4. Kembali ke editor kode, pilih fungsi **`izinkanAksesAI`** di dropdown atas, lalu klik **Run** (1 kali saja) dan berikan izin akses `SpreadsheetApp` serta `UrlFetchApp`.
5. Klik **Deploy > New deployment**:
   - **Type**: Web app
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
6. Salin URL Web App yang berakhiran `/exec`.

> **Catatan saat memperbarui kode GAS di masa depan:** Gunakan **Deploy > Manage deployments > Edit (ikon pensil) > New version > Deploy** agar URL `/exec` tidak berubah.

---

### 2B. Menghubungkan Bot Telegram dengan Pratinjau *(Opsional)*

1. Buat bot di Telegram lewat **@BotFather** (`/newbot`) dan simpan Token Bot-nya.
2. Di **Apps Script > Project Settings > Script Properties**, tambahkan:
   - `TELEGRAM_BOT_TOKEN` — Token bot dari `@BotFather`.
   - `TELEGRAM_ALLOWED_CHAT_ID` — Chat ID Telegram Anda (pisahkan dengan koma jika lebih dari satu; atau cek dengan `/id`).
3. Pastikan kode `gas/Code.gs` terbaru sudah disimpan dan di-deploy sebagai **New version**.
4. Pilih salah satu mode aktifasi:
   - **Mode Tanpa Jeda 0 Detik (Gratis via Cloudflare Workers — Disarankan):**
     1. Buat Worker gratis di **dash.cloudflare.com** (*Workers & Pages > Create*), lalu tempelkan kode dari [`cloudflare/worker.js`](./cloudflare/worker.js) dan isi `APPS_SCRIPT_URL` dengan URL `/exec` Anda, lalu klik **Deploy**.
     2. Tambahkan URL Worker (`https://...workers.dev`) ke Script Properties Apps Script dengan nama **`TELEGRAM_WEBHOOK_PROXY_URL`**.
     3. Di editor Apps Script, jalankan fungsi **`aktifkanWebhookTelegram`** (1x).
   - **Mode Tanpa Akun Luar (Polling ±1 Menit):**
     - Langsung jalankan fungsi **`aktifkanPollingTelegram`** di editor Apps Script (1x) dan berikan izin trigger.
5. Kirim catatan transaksi ke bot Telegram (misalnya `bakpao 3rb, ayam 2 @3rb`): bot akan mengirim **Pratinjau Transaksi** beserta tombol **Simpan** dan **Batal** sebelum menulis ke Google Sheets.

---

### 3. Hubungkan Frontend ke Apps Script Anda

Saat pertama kali membuka aplikasi, layar onboarding akan meminta URL Web App `/exec` Anda:

1. Klik **Hubungkan Google Apps Script**, tempel URL `/exec` Anda, lalu klik **Simpan URL**.
2. Jika ingin mengganti Spreadsheet tujuan kapan saja tanpa edit kode, buka **Pengaturan > Sheet & Log**, tempel ID/URL Spreadsheet baru lalu klik **Terapkan Spreadsheet** — seluruh sheet dan kolom yang dibutuhkan otomatis dibuat.

---

### 4. Menjalankan & Build Secara Lokal / Hosting Statis

Prasyarat: **Node.js 20+**

```bash
# 1. Pasang dependensi
npm install

# 2. Jalankan mode pengembangan (http://localhost:3000)
npm run dev

# 3. Cek tipe TypeScript
npm run lint

# 4. Build produksi statis + file PWA (manifest.json & service worker) ke folder dist/
npm run build
```

Hasil folder `dist/` bersifat statis murni (tidak membutuhkan server backend Node.js karena seluruh komunikasi ke Google Sheets dan Gemini AI ditangani oleh Google Apps Script), sehingga dapat langsung di-host di **Google AI Studio**, **Vercel**, **Netlify**, **Cloudflare Pages**, **GitHub Pages**, atau **Cloud Run**.

