# BukuKas Sheets

Aplikasi pencatatan dan dashboard keuangan pribadi berbasis **React + TypeScript + Vite + Tailwind CSS v4** yang terhubung langsung ke **Google Sheets** melalui **Google Apps Script (Web App)**, lengkap dengan fitur **Input Teks Cerdas (Gemini AI)**, sinkronisasi optimistis, manajemen kategori beserta ikon kustom, dan audit log otomatis (`LogData`).

Seluruh file sumber frontend, kode backend Google Apps Script (`gas/Code.gs`), serta panduan duplikasi lengkap tersedia di repositori ini agar aplikasi dapat diduplikasi persis sama kapan saja.

---

## Fitur Utama

- **Dashboard Arus Kas & Analitik**: Ringkasan pemasukan, pengeluaran, saldo bersih, grafik tren & rincian per kategori, serta filter periode, kategori, dan pencarian.
- **Catat Transaksi Cepat & Input Teks Cerdas (Gemini AI)**:
  - Composer teks bergaya chat di bagian bawah drawer (`TransactionDrawer`) dengan tombol kirim bundar, tombol hentikan proses AI, serta tombol edit teks terakhir.
  - Perintah cepat di kotak teks: ketik `simpan` atau `batal` untuk langsung memicu konfirmasi simpan atau batal.
  - Mendukung input banyak baris sekaligus (dipisah koma `,`, titik koma `;`, atau baris baru) maupun edit baris manual masal.
- **Backend Apps Script V6 Cepat (`gas/Code.gs`)**:
  - Menggunakan `UrlFetchApp.fetchAll` paralel untuk memilih endpoint Gemini Flash-Lite tercepat, menyimpannya di `CacheService` & `ScriptProperties`, serta menyesuaikan `maxOutputTokens` dan mode thinking secara dinamis sesuai panjang teks.
- **Optimistic Sync + Riwayat Audit & Pulihkan Data (`LogData`)**:
  - Perubahan tampil instan di UI sambil menyinkronkan ke Google Sheets (dilengkapi tombol *Coba Lagi* jika koneksi gagal).
  - Setiap tambah/edit/hapus transaksi, perubahan kategori/ikon, pemulihan log, ubah sandi, dan durasi sesi otomatis dicatat ke sheet `LogData` (lengkap dengan sumber input seperti Web App Manual / Web App AI / Bot Telegram beserta nama model AI yang dipakai).
  - Entri log hapus transaksi, edit transaksi, dan edit kategori memiliki tombol **Pulihkan Data** / **Kembalikan Sebelumnya** untuk mengembalikan baris ke data sebelumnya.
- **Keamanan Sesi Tanpa Server Tambahan**:
  - Login menggunakan sandi (`ACCESS_PASSWORD`) dengan token sesi bertanda tangan HMAC-SHA256 dan durasi sesi yang dapat dikonfigurasi (`SESSION_TTL_MINUTES`).
- **Bot Telegram Interaktif (Pratinjau, Edit, Hapus & Tanya Data AI)**:
  - Catat transaksi via chat Telegram dengan **Pratinjau Transaksi** yang bisa diedit langsung (nominal, keterangan, kategori, tanggal, tipe, hapus item) sebelum tombol **Simpan** ditekan.
  - Kelola transaksi tersimpan langsung lewat tombol interaktif (`/riwayat`, `/edit`, `/hapus`), ganti periode ringkasan (`/ringkasan`), dan tanya jawab bebas seputar data keuangan menggunakan Gemini AI (`/tanya` atau ketik pertanyaan langsung).

---

## Struktur Repositori

```text
.
├── gas/
│   └── Code.gs                  # Kode sumber Google Apps Script (backend Google Sheets + Gemini AI)
├── src/
│   ├── App.tsx                  # Shell utama aplikasi, state global, filter, sinkronisasi, dan navigasi
│   ├── index.css                # Konfigurasi Tailwind CSS v4 & token gaya
│   ├── main.tsx                 # Entry point React
│   ├── types/
│   │   └── finance.ts           # Definisi tipe transaksi, kategori, filter, dan log
│   ├── lib/
│   │   ├── appsScriptTemplate.ts # Salinan APPS_SCRIPT_CODE & DEFAULT_APPS_SCRIPT_URL untuk UI Setup
│   │   ├── appsScriptClient.ts   # Klien HTTP POST ke Google Apps Script Web App
│   │   ├── aiParser.ts           # Pemanggil action parseTransactions & ping warm-up
│   │   ├── authSession.ts        # Manajemen token sesi login di browser
│   │   ├── optimisticSync.ts     # Antrean/status sinkronisasi optimistis
│   │   ├── sheetsEngine.ts       # Orkestrasi baca & tulis ke Google Sheets
│   │   ├── sheetParser.ts        # Parser baris Google Sheets menjadi objek transaksi & kategori
│   │   ├── csvParser.ts          # Parser & helper ekspor CSV
│   │   ├── formatters.ts         # Formatter rupiah (IDR) & tanggal Indonesia
│   │   └── appearance.ts         # Preferensi tampilan & tema warna
│   └── components/
│       ├── CategoryIcon.tsx      # Peta & badge ikon kategori kustom
│       ├── CategoryModal.tsx     # Modal tambah/edit kategori & ikon
│       ├── ConfirmMutationModal.tsx # Dialog konfirmasi simpan/hapus
│       ├── DashboardCharts.tsx   # Visualisasi grafik pengeluaran & arus kas
│       ├── EditTransactionModal.tsx # Modal edit satu transaksi
│       ├── LoginGate.tsx         # Layar kunci sandi masuk Web App
│       ├── SheetStructureView.tsx # Tampilan struktur sheet, kategori AI, dan riwayat LogData
│       ├── ThemeSettingsModal.tsx # Pengaturan tampilan, ubah sandi, & durasi sesi
│       ├── TransactionDrawer.tsx # Drawer catat transaksi masal + Input Teks Cerdas Gemini AI
│       ├── TransactionTable.tsx  # Tabel desktop & kartu mobile daftar transaksi
│       └── WriteSetupModal.tsx   # Modal salin kode GAS & konfigurasi URL Web App (/exec)
├── index.html
├── metadata.json
├── package.json
├── tsconfig.json
├── vite.config.ts
└── .env.example
```

---

## Cara Duplikasi Aplikasi Persis Sama

### 1. Siapkan Google Spreadsheet Baru

Buat Google Spreadsheet baru lalu pastikan terdapat 3 sheet utama dengan nama dan susunan kolom persis berikut (baris 1 adalah header):

1. **Sheet `KATEGORI`**
   - **Kolom A**: `kategori` (nama kategori pengeluaran)
   - **Kolom B**: `keterangan kategori` (panduan/kata kunci/alias hingga 500 karakter untuk acuan Gemini AI)
2. **Sheet `input PENGELUARAN`**
   - **Kolom A**: `TANGGAL`
   - **Kolom B**: `KETERANGAN`
   - **Kolom C**: `KATEGORI`
   - **Kolom D**: `PENGELUARAN`
3. **Sheet `input PEMASUKAN`**
   - **Kolom A**: `TANGGAL`
   - **Kolom B**: `KETERANGAN`
   - **Kolom C**: `NOMINAL`
4. **Sheet `LogData`** *(otomatis dibuat oleh Apps Script saat ada aksi pertama)*
   - Kolom A–H: `Waktu`, `Aksi`, `Sheet Target`, `Baris / Target`, `Data Sebelumnya`, `Data Sesudahnya`, `Ringkasan Perubahan`, `Status & Sumber`

---

### 2. Pasang & Deploy Google Apps Script (`gas/Code.gs`)

1. Di Google Spreadsheet baru Anda, buka **Extensions > Apps Script**.
2. Hapus kode bawaan di `Code.gs`, lalu salin seluruh isi file [`gas/Code.gs`](./gas/Code.gs) dari repositori ini dan tempelkan ke editor Apps Script.
3. Buka **Project Settings (ikon gerigi) > Script Properties**, lalu tambahkan properti berikut:
   - `ACCESS_PASSWORD` — Sandi untuk masuk ke Web App (jangan gunakan `GANTI_SANDI_ANDA`).
   - `GEMINI_API_KEY` — API key Gemini Anda (dari Google AI Studio atau Vertex Express).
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

Ada dua cara menghubungkan frontend ke URL Web App `/exec` baru:

1. **Permanen untuk duplikat baru (disarankan)**: Ubah nilai `DEFAULT_APPS_SCRIPT_URL` di [`src/lib/appsScriptTemplate.ts`](./src/lib/appsScriptTemplate.ts) menjadi URL `/exec` milik Spreadsheet baru Anda.
2. **Langsung dari UI Web App**: Masuk ke aplikasi, buka menu **Pengaturan Apps Script**, lalu tempel URL `/exec` Anda dan klik **Simpan URL**.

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

# 4. Build produksi statis ke folder dist/
npm run build
```

Hasil folder `dist/` bersifat statis murni (tidak membutuhkan server backend Node.js karena seluruh komunikasi ke Google Sheets dan Gemini AI ditangani oleh Google Apps Script), sehingga dapat langsung di-host di **Google AI Studio**, **Vercel**, **Netlify**, **Cloudflare Pages**, **GitHub Pages**, atau **Cloud Run**.
