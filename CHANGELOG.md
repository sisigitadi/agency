# Riwayat Perubahan (Changelog)

## v2.0.0 (2026-12-07)

### Keamanan & Autentikasi
- Menghapus PIN bawaan `202699` dan menggantinya dengan setup password admin pertama kali (min. 10 karakter) yang di-hash dengan salt 16-byte + SHA-256 iteratif (`HASH_ITERATIONS = 2000`) di `PropertiesService.getScriptProperties()`.
- Menambahkan sesi token acak 256-bit di `CacheService` (sliding TTL 1.800 detik, batas absolut 14.400 detik) serta lockout 5 kali gagal dalam 15 menit (kunci 900 detik) untuk login admin, passcode Stage 0, dan PIN klien.
- Mengganti tautan publik dari ID urut (`PRJ-...`, `INVREQ-...`) ke token acak (`?p=<access_token>`, `?invite=<invite_token>`), mewajibkan PIN klien via `POST`, dan menyembunyikan secret (`TELEGRAM_BOT_TOKEN`, `PUBLIC_REQUEST_PASSCODE`) dari browser serta sheet.
- Menetapkan seluruh unggahan file Drive ke `DriveApp.Access.PRIVATE`, menyembunyikan tautan/thumbnail file privat di portal klien, serta menambahkan sanitasi URL, formula sheet, email/Telegram, dan validasi magic bytes upload.
- Menghapus tombol **Portal Pengembang** dari halaman Stage 0 publik dan Portal Klien; akses admin khusus melalui `?admin=1`.

### Backend, Data & Operasional
- Mengganti seluruh pembacaan sheet dari `getDisplayValues()` menjadi `getValues()` bertipe + pemetaan header dinamis, menerapkan `withScriptLock_` pada seluruh jalur tulis (memisahkan I/O eksternal dari lock), serta menambah `SpreadsheetApp.flush()`.
- Menambahkan input dinamis **Link atau ID Google Sheets Database** dan **Link atau ID Folder Root Google Drive** di Tab 7 Pengaturan (menyimpan `TARGET_SPREADSHEET_ID` di `ScriptProperties` dengan fallback `1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk` dan inisialisasi non-destruktif saat berpindah Sheet).
- Menambahkan input **Email Pengembang Penerima Form Calon Klien** pada setup awal (`#setup-admin-email`) dan Tab 7 (`#adm-admin-email`, mendukung 1 s.d. 5 alamat dipisahkan koma), bilah status email di Tab 1 Inbox, serta `replyTo` otomatis ke email prospek pada notifikasi Stage 0.
- Menambahkan **Smart Auto-Sync** berbasis `CacheService` `sync_version` (`getSyncVersion_`, `bumpSyncVersion_`), endpoint ringan `adminGetSyncStatus` & `getPortalSyncStatus` (tanpa membaca Google Sheets), trigger opsional edit sheet `onSheetEditBumpSync_`, sinkronisasi latar belakang `dev-workspace.js` (15 detik, `preserveForms`, toast antrean baru) dan `client-portal.js` (20 detik, menjaga ketikan/kanvas dengan banner `#portal-sync-banner`), dukungan mock `storage` antar-tab di `api.js`, serta memperluas suite `tests/backend.test.js` menjadi 49 kasus uji otomatis.

### UI/UX & Sistem Desain
- Menerapkan sistem desain studio kreatif hangat (`DESIGN.md`): palet terracotta (`#C24E32`/`#A63D25`), krem kertas (`#FAF6F0`/`#FFFDF9`), tinta gelap (`#2A211C`), tipografi `Fraunces` + `Plus Jakarta Sans`, rasio kontras teruji `contrast-check.py` (WCAG AA), aset logo (`assets/img/logo-192.png`, `logo-512.png`), dan 3 ilustrasi SVG garis (`empty`, `success`, `error`).
- Menambahkan mode tanda tangan ketik keyboard, navigasi tab mobile responsif, validasi inline aksesibel, modal konfirmasi/salin manual pengganti `confirm`/`prompt`, serta workflow GitHub Actions `.github/workflows/deploy-pages.yml` untuk publikasi statis ke GitHub Pages.
- Menyederhanakan istilah teknis dan menyelaraskan terjemahan bahasa Indonesia yang lebih ramah pengguna awam di seluruh 3 ruang kerja (`config.js`, `ui-utils.js`, `index.html`, `intake.js`, `client-portal.js`, `dev-workspace.js`, `api.js`, `app.js`), serta menyempurnakan tata letak responsif pada ponsel, tablet, desktop, dan mode cetak (`assets/styles.css`).
- Mengganti teks status header (`Terhubung`, dll.) menjadi ikon SVG aksesibel (`.sync-icon-badge`), menambahkan modul kamus dwibahasa penuh `ID`/`EN` (`assets/js/i18n.js` + tombol `.lang-switch` di 3 header), meringkas formulir Stage 0 & Portal Klien untuk mengurangi kelelahan pengisian (banner langkah berikutnya, auto-prefill kontak lintas halaman, bagian opsional yang dapat dilipat, dan tombol centang cepat), mempercepat alur pengembang (ringkasan isian terbaca, setujui langsung, konversi dari detail, undangan WhatsApp siap kirim), serta menerapkan tema visual berbeda `.dev-theme` (slate-navy & teal dengan dot-grid halus) untuk Workspace Pengembang.
