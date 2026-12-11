# PRD: Agency Hub Portal (Spesifikasi Produk & Master Context)

Dokumen ini menggunakan format **2-Zona RetroBOT v5.0** sebagai sumber kebenaran tunggal untuk fungsi sistem, arsitektur keamanan, desain data, alur pengguna, dan status implementasi **Agency Hub Portal**.

---

# ZONA ATAS: BLUEPRINT SISTEM TARGET (ARSITEKTUR PASCA-REVISI FASE 2)

## 1. Masalah yang Diselesaikan & Tujuan Sistem

Agensi atau studio kreatif kecil-menengah sering mengelola prospek, brief awal, kontrak SOW, revisi, pengumpulan aset, tagihan, hingga serah terima secara terpisah lewat chat, dokumen lepas, dan spreadsheet manual. **Agency Hub Portal** menyatukan seluruh siklus proyek klien ke dalam satu portal mandiri berbasis web statis dan Google Workspace tanpa biaya server bulanan (*zero-cost serverless*).

Tujuan arsitektur target pada Fase 2:
1. Mengawal alur lengkap proyek dari **Stage 0 Permintaan Proyek** sampai **BAST & Garansi SLA**.
2. Menutup seluruh celah keamanan krusial (tanpa password bawaan, sesi berbasis token acak, lockout brute-force, token akses link acak, PIN klien wajib, dan pencegahan XSS/formula injection).
3. Menjamin keandalan backend Google Apps Script (penguncian `LockService` yang tepat, pembacaan `getValues()` bertipe, dan sinkronisasi status).
4. Menghadirkan pengalaman antarmuka studio kreatif hangat yang responsif, aksesibel keyboard, dan lulus standar kontras WCAG AA sesuai [DESIGN.md](DESIGN.md).

---

## 2. Peran Pengguna & Batas Akses

| Peran | Pintu Masuk | Mekanisme Autentikasi | Hak & Batasan Akses |
|---|---|---|---|
| **Prospek** | Halaman utama `/` atau `?mode=request`, atau tautan undangan privat `?invite=<invite_token>` | Publik bebas, atau `PUBLIC_REQUEST_PASSCODE` (diverifikasi via `POST` dengan lockout 5x gagal/15 menit), atau token undangan acak `OPEN` (sekali pakai) | Mengisi brief 3 langkah, mengunggah lampiran brief awal (PNG/JPG/WEBP/PDF), dan menerima tiket `REQ-YYYYMM-XXX`. Tidak dapat mengakses data proyek atau undangan lain. |
| **Klien** | Tautan proyek `?project=<access_token>` atau modal pencarian proyek (memasukkan token akses dari pengembang) | PIN Klien wajib (minimal 6 karakter, diverifikasi via `POST` `verifyClientPin` dengan lockout 5x gagal/15 menit -> token sesi klien `CacheService`) | Melihat progres fase, meninjau & menandatangani Proposal/SOW, mengirim Change Request, mengisi Form Data modular, mengunggah aset ke folder Drive proyek, mencetak Invoice & mengirim bukti bayar, serta menandatangani UAT, Go-Live, dan BAST sesuai halaman aktif (`active_pages`). |
| **Pengembang / Agensi** | Tautan `?admin=1` atau tombol akses pengembang yang aksesibel keyboard di footer | Setup password pertama kali (min. 10 karakter, salt + SHA-256 iteratif di `PropertiesService`, tanpa password default), lalu login via `POST` `adminLogin` (lockout 5x gagal/15 menit -> token sesi admin `CacheService`) | Mengakses Workspace Pengembang 7 tab: manajemen undangan & leads, konversi lead ke proyek, konfigurasi proyek & kontrol halaman, editor milestone & URL staging/live, invoice builder, review & persetujuan kiriman klien, manajemen blueprint, serta pengaturan agensi, notifikasi, dan integrasi GAS. |

---

## 3. Pilihan Arsitektur

1. **Frontend Statis (Vanilla HTML/CSS/JS tanpa build step)**:
   - Terdiri dari `index.html` (cache-busting `?v=20261208r87`), `assets/styles.css`, `manifest.webmanifest`, `manifest-dev.webmanifest` (PWA khusus Mode Pengembang), `sw.js` (Service Worker network-first), serta 9 modul JS di `assets/js/` (`config.js`, `currency.js`, `i18n.js`, `ui-utils.js`, `api.js`, `intake.js`, `client-portal.js`, `dev-workspace.js`, `app.js`).
   - Dapat dijalankan langsung dari server statis mana pun (GitHub Pages, Vercel, Cloudflare Pages, atau `node serve.js` lokal) tanpa bundler.
   - Mendukung mode simulasi offline `?api=mock` yang memiliki paritas kontrak penuh terhadap backend GAS.
2. **Backend Serverless (Google Apps Script Web App)**:
   - Satu berkas `backend/agency-hub-backend.gs` yang merutekan `doGet` (hanya `ping`, `getAuthStatus`, dan endpoint baca publik non-sensitif) dan `doPost` (seluruh autentikasi, pembacaan portal klien terautentikasi, penulisan data, unggah Drive, dan operasi admin).
   - **Penyimpanan Rahasia (`PropertiesService.getScriptProperties()`)**: Menyimpan `ADMIN_PASS_SALT`, `ADMIN_PASS_HASH`, `ADMIN_PASS_ITERS`, `TELEGRAM_BOT_TOKEN`, `PUBLIC_REQUEST_PASSCODE_SALT`, `PUBLIC_REQUEST_PASSCODE_HASH`, serta counter sequence anti-kolisi.
   - **Sesi & Lockout (`CacheService.getScriptCache()`)**: Menyimpan hash token sesi admin (sliding TTL 30 menit, batas absolut 4 jam), hash token sesi klien (TTL 2 jam), token sesi intake publik, serta pencatat gagal login (`5` kali gagal dalam `15` menit).
   - **Basis Data (Google Sheets 9 Tab)** dan **Penyimpanan Berkas (Google Drive)** dengan `01_Incoming_Requests` dan `02_Active_Projects/<PRJ-ID>_<Client>` (5 subfolder: `01_Brief_&_Proposal`, `02_Client_Assets`, `03_Invoices_&_Payments`, `04_Signatures`, `05_Deliverables_BAST`).

---

## 4. User Flow Lengkap End-to-End

1. **Stage 0 (Invite / Public Request)**:
   - Pengembang dapat membuat link undangan privat (`INVREQ-YYYYMM-XXX` + `invite_token` acak) untuk prospek tertentu dengan preset blueprint dan catatan khusus, atau membuka form publik `?mode=request`.
   - Jika `PUBLIC_REQUEST_PASSCODE` aktif pada jalur umum, prospek wajib memverifikasi passcode ke server sebelum daftar paket/blueprint dan form dibuka.
   - Prospek mengisi Langkah 1 (Identitas & Tipe Proyek), Langkah 2 (Tujuan, Target, Budget, dan Lampiran PDF/Gambar), dan Langkah 3 (Tinjau & Kirim). Backend menghasilkan tiket `REQ-YYYYMM-XXX`, menandai undangan `USED`, dan mengirim notifikasi Email/Telegram.
2. **Lead Qualification & 1-Click Conversion**:
   - Pengembang meninjau lead di Tab Leads & Undangan (`NEW` -> `FOLLOW_UP` / `CONVERTED` / `ARCHIVED`), lalu mengklik **Konversi ke Proyek**.
   - Backend membuat `PRJ-YYYYMM-XXX`, menghasilkan `access_token` acak 128-bit, mewajibkan/meng-generate PIN klien min. 6 karakter (hash disimpan, PIN ditampilkan 1 kali ke pengembang untuk dikirim ke klien), membuat 5 subfolder Drive proyek, memindahkan lampiran brief awal ke `01_Brief_&_Proposal`, dan menyusun milestone awal Fase 0-7.
3. **Portal Klien: Kickoff & Progress (Tab `kickoff`)**:
   - Klien membuka `?project=<access_token>`, memasukkan PIN klien wajib (`POST verifyClientPin`), lalu melihat ringkasan komersial, progres milestone Fase 0-7, tautan `Design`, `Staging`, `Live`, dan `Admin/CMS`.
4. **Proposal / SOW Sign-Off (Tab `proposal`)**:
   - Klien membaca ruang lingkup In-Scope, Out-of-Scope, daftar deliverable, nilai kontrak, termin pembayaran, serta jadwal. Klien menyetujui klausul dan menandatangani (kanvas atau alternatif teks tanda tangan aksesibel keyboard) lalu mengirim final. Dokumen terkunci setelah status `APPROVED` oleh pengembang.
5. **Change Request / Revisi (Tab `revisi`)**:
   - Klien mengevaluasi status tiap modul deliverable (`Sesuai`, `Perlu Penyesuaian`, `Tambah Ruang Lingkup`), menulis rincian perubahan, menandatangani, dan mengirim ke pengembang untuk ditinjau (`PENDING_REVIEW` -> `APPROVED` / `REVISION_NEEDED`).
6. **Form Isian Data & Aset Drive (Tab `data`)**:
   - Klien mengisi hingga 6 blok data modular sesuai konfigurasi proyek (`brand_identity`, `domain_hosting`, `sitemap_pages`, `copy_services`, `visual_assets`, `seo_tracking`) dan mengunggah berkas aset langsung ke folder Drive proyek (`ClientAssets`).
7. **Tagihan & Invoice (Tab `invoice`)**:
   - Pengembang menerbitkan invoice (`INV-YYYYMM-XXX`) dengan item rincian, diskon, pajak, dan info rekening/QRIS melalui Invoice Builder (`DRAFT`, `UNPAID`, `VERIFYING`, `PAID`, `OVERDUE`, `VOID`).
   - Klien dapat mencetak PDF invoice bersih, menyalin nomor rekening, dan mengirim bukti bayar (`UNPAID`/`OVERDUE` -> `VERIFYING`). Pengembang memverifikasi dan menandai lunas (`PAID` -> `paid_at` tercatat dan kuitansi dikirim).
8. **QA / UAT Sign-Off (Tab `uat`)**:
   - Klien menguji tautan staging berdasarkan checklist desain & skenario uji fungsional dari blueprint proyek, mencatat temuan bila ada, dan menandatangani persetujuan UAT.
9. **Go-Live (Tab `golive`)**:
   - Klien dan pengembang memverifikasi daftar periksa kesiapan produksi (domain, SSL HTTPS, email tujuan, akun admin, uji seluler), lalu menandatangani persetujuan rilis.
10. **BAST & Aktivasi SLA (Tab `bast`)**:
    - Klien menerima serah terima aplikasi produksi, akses penuh, aset final, serta aktivasi masa garansi SLA melalui penandatanganan BAST.

---

## 5. Desain Basis Data (9 Tab Google Sheets)

Seluruh nama tab Google Sheets mematuhi aturan RetroBOT **tanpa karakter underscore (`_`)**. Kolom baru hasil hardening ditambahkan **di posisi paling kanan** secara non-destruktif (`ensureSheet_` tidak boleh memanggil `clear()`).

| No | Nama Tab Sheet | Jumlah Kolom Target | Struktur Kolom (Kiri ke Kanan) & Catatan Perubahan |
|---|---|---|---|
| 1 | `Settings` | 3 | `key`, `value`, `description` *(nilai secret `TELEGRAM_BOT_TOKEN`, `PUBLIC_REQUEST_PASSCODE`, dan `ADMIN_PIN` tidak lagi disimpan di tab ini melainkan dipindahkan ke `ScriptProperties`)* |
| 2 | `Blueprints` | 10 | `blueprint_id`, `name`, `category`, `default_price`, `default_dp_percent`, `default_timeline`, `scope_json`, `data_blocks_json`, `checklists_json`, `updated_at` |
| 3 | `RequestInvites` | 10 | `invite_code`, `prospect_name`, `prospect_email`, `prospect_wa`, `preset_blueprint_id`, `custom_note`, `status`, `created_at`, `used_at`, **`invite_token`** *(ditambahkan di kanan)* |
| 4 | `Leads` | 17 | `request_id`, `invite_code`, `client_name`, `company_name`, `client_email`, `client_wa`, `project_type`, `blueprint_id`, `budget_range`, `target_deadline`, `brief_summary`, `payload_json`, `attachments_json`, `drive_folder_id`, `status`, `converted_project_id`, `created_at` |
| 5 | `Projects` | 17 | `project_id`, `source_request_id`, `blueprint_id`, `client_name`, `client_email`, `access_pin` *(dikosongkan / `[HASHED]`)*, `is_portal_active`, `active_pages_json`, `commercial_json`, `project_config_json`, `milestones_json`, `review_status_json`, `drive_folder_id`, `updated_at`, **`access_token`**, **`access_pin_salt`**, **`access_pin_hash`** *(3 kolom baru ditambahkan di kanan)* |
| 6 | `Submissions` | 15 | `submission_id`, `project_id`, `page_key`, `mode`, `client_name`, `client_email`, `summary_text`, `payload_json`, `signature_name`, `submitted_at`, `email_status`, `telegram_status`, `review_status`, `review_note`, `reviewed_at` |
| 7 | `LatestState` | 9 | `state_key`, `project_id`, `page_key`, `mode`, `payload_json`, `updated_at`, `review_status`, `review_note`, `reviewed_at` |
| 8 | `ClientAssets` | 9 | `asset_id`, `project_id`, `category`, `file_name`, `mime_type`, `file_url`, `drive_file_id`, `uploaded_by`, `uploaded_at` |
| 9 | `Invoices` | 18 | `invoice_no`, `project_id`, `title`, `issue_date`, `due_date`, `items_json`, `subtotal`, `discount`, `tax_pct`, `grand_total`, `payment_info_json`, `status`, `payment_proof_url`, `client_note`, `admin_note`, `paid_at`, `created_at`, `updated_at` |

---

## 6. Aturan Validasi, Keamanan & Penomoran Otomatis

1. **Penomoran Otomatis Sekuensial (`PREFIX-YYYYMM-XXX`)**:
   - Format ID tampilan: `INVREQ-YYYYMM-XXX` (Undangan), `REQ-YYYYMM-XXX` (Lead), `PRJ-YYYYMM-XXX` (Proyek), `SUB-YYYYMM-XXX` (Kiriman), `AST-YYYYMM-XXX` (Aset), `INV-YYYYMM-XXX` (Invoice).
   - Dihitung dari `Math.max(counterProperties, maxSeqFromSheet) + 1` di dalam blok `LockService.getScriptLock()`, dan dilindungi soft-void (`VOID`) agar nomor invoice tidak pernah terpakai ulang.
2. **Pemisahan ID Tampilan vs Token Akses Acak**:
   - URL undangan (`?invite=<invite_token>`) dan URL portal klien (`?project=<access_token>`) wajib menggunakan token acak 128-bit (`32` karakter hex), bukan kode berurutan `PRJ-...` atau `INVREQ-...`.
3. **Hardening Kredensial & Sesi**:
   - Password admin (min. 10 karakter) dan PIN klien wajib (min. 6 karakter) disimpan sebagai hash `salt + SHA-256` iteratif. Tidak ada password/PIN bawaan.
   - Lockout otomatis 15 menit setelah 5 kali percobaan gagal pada login admin, verifikasi PIN klien (per proyek), dan passcode Stage 0.
   - Secret (`TELEGRAM_BOT_TOKEN`, `PUBLIC_REQUEST_PASSCODE`) tidak pernah dikirim ke browser; UI hanya menerima boolean status (`has_telegram_token`, `has_public_passcode`, `has_access_pin`).
4. **Sanitasi Input, Upload & Relasi**:
   - Pencegahan formula/CSV injection (`'`), sanitasi tautan (`https:`/`http:` saja untuk mencegah `javascript:` XSS), sanitasi satu baris subjek email/Telegram, pre-check ukuran Base64 sebelum decode, verifikasi magic bytes (`PNG`, `JPEG`, `WEBP`, `PDF`), sanitasi nama file, `DriveApp.Access.PRIVATE` untuk berkas sensitif dengan proxy unduhan terautentikasi, pembacaan sheet memakai `getValues()` bertipe, dan `SpreadsheetApp.flush()` setelah operasi tulis.

---

## 7. Rencana Antarmuka

Antarmuka menerapkan sistem desain pada [DESIGN.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/DESIGN.md):
- Karakter studio kreatif hangat & personal dengan palet **terracotta (`#C24E32` / `#A63D25`) + krem kertas (`#FAF6F0` / `#FFFDF9`) + tinta gelap (`#2A211C`)**.
- Tipografi **`Fraunces`** (judul/wordmark) + **`Plus Jakarta Sans`** (konten/kontrol/angka tabular).
- Navigasi responsif mobile-first (`375px`, `768px`, `1440px`) tanpa sticky header yang memakan layar HP dan tanpa tab terpotong tanpa indikator.
- State `loading`, `empty`, dan `error` tersedia lengkap pada seluruh tampilan data, dengan alternatif tanda tangan keyboard, fokus ring tegas `>= 3:1`, tap target `>= 44x44px`, dan pencetakan PDF Proposal, Invoice, serta BAST yang terisolasi bersih.

---

## 8. Kriteria Pengujian

1. **Suite Tes Backend (`tests/backend.test.js`)**:
   - Semua 15 skenario awal plus seluruh skenario hardening dan integritas data (setup password pertama, login/logout/expired token, lockout 5x/15 menit, penolakan invite `USED`/`EXPIRED`, akses via token acak & penolakan ID urut publik, `verifyClientPin`, sanitasi XSS/formula/upload magic bytes, validasi status invoice/review, `getValues()` format angka/locale Indonesia, `LockService`, dan migrasi kolom kanan non-destruktif) wajib **PASSED**.
2. **Uji Runtime Frontend & Paritas Mock (`node serve.js`)**:
   - Zero console error dan zero uncaught exception di mode `?api=mock`.
   - Seluruh alur interaktif pada 3 workspace teruji klik pada `375px`, `768px`, dan `1440px` tanpa horizontal overflow.
3. **Audit Aksesibilitas & Antislop**:
   - Seluruh pasangan warna lolos `contrast-check.py` (WCAG AA), navigasi keyboard penuh (`Tab`, `Enter`, `Space`, `Escape`), dan bebas karakter em dash.

---

# ZONA BAWAH: MASTER CONTEXT & LIVING CONTEXT TERKINI (v2.0.0 PASCA-REVISI FASE 2)

Bagian ini mendokumentasikan kondisi aktual sistem **v2.0.0** setelah seluruh implementasi Paket A sampai Paket E dan Verifikasi Akhir selesai.

## 1. Status Arsitektur Aktif Saat Ini

- **Versi Berjalan**: `2.0.0` (`BACKEND_VERSION = '2.0.0'`, `APP_VERSION = '2.0.0'`).
- **Status Pengujian & Verifikasi**:
  - `node tests/backend.test.js` -> `ALL_46_BACKEND_TESTS: PASSED` (46 kasus uji Node VM mencakup auth, lockout, token acak, Drive privat, sanitasi, migrasi non-destruktif, serta integritas invoice/review).
  - `node --check` lulus pada seluruh 7 modul JS (`assets/js/*.js`), `tests/backend.test.js`, `serve.js`, dan salinan kode `.gs`.
  - Uji browser Playwright (`http://127.0.0.1:3457/?api=mock` pada viewport `375px`, `768px`, dan `1440px`) lulus seluruh 7 skenario inti dengan `0` error konsol dan `0` horizontal overflow.
  - Uji `contrast-check.py` pada seluruh token warna `assets/styles.css` lulus standar WCAG AA (`>= 4.5:1` teks normal, `>= 3.0:1` komponen non-teks).
- **Arsitektur Keamanan & Privasi Berjalan**:
  - **Password & Secret**: Password admin (min. 10 karakter) di-hash menggunakan salt 16-byte hex + SHA-256 iteratif (`HASH_ITERATIONS = 2000`) dan disimpan di `PropertiesService.getScriptProperties()`. Tidak ada PIN default (`202699` dihapus menyeluruh). `TELEGRAM_BOT_TOKEN` dan hash `PUBLIC_REQUEST_PASSCODE` juga disimpan di `ScriptProperties` (overview hanya mengirim flag `has_telegram_token` dan `has_public_passcode`).
  - **Sesi & Lockout**: Token sesi 256-bit disimpan sebagai hash di `CacheService.getScriptCache()` (admin: sliding TTL `1800` detik, batas absolut `14400` detik; klien & intake: `7200` detik). Lockout aktif setelah 5 kali gagal dalam 15 menit (kunci `900` detik). Menu `onOpen` di Spreadsheet menyediakan aksi darurat pemilik sheet: `Reset Lockout Login Admin` dan `Reset Password Admin`.
  - **Link Token Acak & PIN Klien Wajib**: Link portal memakai `?p=<access_token>` (32-hex) dan undangan memakai `?invite=<invite_token>` (32-hex); link lama `?project=PRJ-...` ditolak dan diarahkan ke modal lookup. PIN klien wajib (min. 6 karakter, disimpan sebagai `access_pin_salt` + `access_pin_hash`), diverifikasi lewat `POST verifyClientPin`.
  - **Privasi Drive & Tanda Tangan (Keputusan 5)**: Seluruh berkas unggahan Drive disimpan dengan `DriveApp.Access.PRIVATE`. Portal klien dan Stage 0 tidak menerima URL mentah atau thumbnail Drive privat (hanya nama file, MIME, waktu, dan status). Tanda tangan `<= 40.000` karakter disimpan inline sebagai data URL di sel (otomatis diperkecil di kanvas frontend); tanda tangan `> 40.000` karakter di-offload ke folder privat `04_Signatures` Drive dengan penanda `signatureStoredInDrive: true` (UI menampilkan chip tersimpan + opsi tanda tangan ulang tanpa menggambar URL remote ke `<canvas>`).
  - **Identitas Studio Dinamis**: `DEFAULT_AGENCY_NAME = 'Agency Hub Studio'` terpusat; nama dan tagline dapat diisi opsional saat setup password awal atau diubah di Tab Pengaturan (`AGENCY_NAME` 1 baris maks. 60 karakter) dan diterapkan dinamis ke `document.title`, 3 header, dokumen cetak Proposal/Invoice/BAST, email, WhatsApp, serta logo `assets/img/logo-192.png` dan `logo-512.png`.

## 2. Daftar Berkas Aktif di Workspace

| Berkas | Peran Terkini (`v2.0.0`) |
|---|---|
| `index.html` | Struktur DOM 3 workspace aksesibel keyboard, Stage 0 1-layar dengan `<details>` opsional, banner panduan `#client-next-action-bar`, toggle `ID`/`EN` & ikon status di 3 header, `.dev-theme` pembeda visual Workspace Pengembang, banner `#portal-sync-banner`, serta 3 `<template>` ilustrasi SVG garis. Halaman klien & Stage 0 bebas tautan ke portal pengembang. |
| `assets/styles.css` | Sistem desain **Glosarium Catatan Lapangan** selaras `https://glossary.sigitadi.id/`: seluruh ruang kerja memakai sampul Kraft `#C49A6C` (`3px double #A67C52`), kertas `#FAF6EC`, tinta `#1B1712`, oranye `#9A3412`, tipografi `Jost` + `Source Serif 4` + `IBM Plex Mono`, ornamen klip kertas (`.has-paperclip`), catatan bertape (`.tape-note`), animasi halaman (`ledgerPageIn`), tepi buku bertumpuk di `.nav-strip`, serta pembeda halus Workspace Pengembang via dot-grid coklat & stempel `Mode Pengembang`. |
| `assets/img/logo-192.png`, `assets/img/logo-512.png` | Aset logo resmi monogram perisai "SA" (`192x192` dan `512x512` PNG) untuk header (`40px`), lembar cetak (`56px`), favicon, `apple-touch-icon`, dan manifest PWA. |
| `assets/js/config.js` | Konfigurasi `APP_VERSION: '2.0.0'`, `DEFAULT_AGENCY_NAME`, `DEFAULT_PORTAL_API_URL` (endpoint GAS `/exec` aktif), `LOCAL_MOCK_KEY: 'agency_hub_mock_db_v2'`, daftar halaman portal (`PAGES`), blok data, milestone, dan blueprint bawaan. |
| `assets/js/i18n.js` | Kamus dwibahasa `ID`/`EN` (`window.AgencyHubI18n`), penyimpanan preferensi `localStorage` (`agency_hub_lang_v1`), dukungan parameter `?lang=en|id`, penerjemah `[data-i18n*]` DOM, dan event `agencyhub:lang-changed`. |
| `assets/js/ui-utils.js` | Helper `sanitizeHttpUrl`, `validateFileForUpload`, `SignaturePad` (anti tainted-canvas, auto-downscale `<= 38KB`, mode ketik keyboard, `pointercancel`), `setSyncBadge` berbasis ikon SVG + `refreshSyncBadgeLang`, `modalStack`, `applyStudioBranding`, `translateStatusLabel`, `translateAssetCategory`, dan `findByAttrValue`. |
| `assets/js/api.js` | Transport `POST text/plain` (timeout 25 detik via `AbortController`), manajemen token sesi di `sessionStorage`, proteksi override URL `?api=`, serta `mockApiHandler` berparitas penuh dengan kontrak backend termasuk `sync_version`, `adminGetSyncStatus`, `getPortalSyncStatus`, dan event `storage` antar-tab. |
| `assets/js/app.js` | Router URL (`?invite=&pin=`, `?<brand-slug>`, `?developer`, `?api=mock`, kompatibel mundur `?mode=request`/`?p=`/`?admin=1`; rute `?new` telah dihapus), inisialisasi `bindLangSwitcher()`, deteksi link lama `?project=PRJ-...`, dan modal lookup token. |
| `assets/js/intake.js` | Stage 0 intake 1-layar dengan kolom inti langsung + `<details id="intake-extra-details">` opsional, `verifyRequestPasscode`, proteksi undangan `OPEN`, pemulihan draf `sessionStorage`, validasi inline, dan halaman sukses dwibahasa. |
| `assets/js/client-portal.js` | Portal klien dengan auto-prefill identitas lintas halaman (`prefillClientContactDefaults`), banner panduan langkah berikutnya (`renderClientNextActionBar`), blok opsional `#page-data` yang dapat dilipat, tombol cepat 1-klik UAT/Go-Live/BAST, Smart Auto-Sync 20 detik + banner `#portal-sync-banner`, dan sinkronisasi bahasa `ID`/`EN`. |
| `assets/js/dev-workspace.js` | Workspace Pengembang 7 tab bertema `.dev-theme`: kartu ringkasan field terbaca di modal peninjauan (`.payload-kv-grid`), tombol 1-klik `#btn-quick-approve-sub` & `#btn-lead-detail-convert`, `#btn-copy-client-wa-invite`, kartu milestone ringkas, Smart Auto-Sync 15 detik (`preserveForms`), dan dukungan `ID`/`EN`. |
| `backend/agency-hub-backend.gs` | Web App GAS `v2.0.0` (32+ action terstruktur, `CacheService` `sync_version` & endpoint `adminGetSyncStatus`/`getPortalSyncStatus` bebas baca Sheet, trigger opsional `onSheetEditBumpSync_`, `getValues()` bertipe, `withScriptLock_` dipisahkan dari I/O eksternal, migrasi non-destruktif kanan, Drive privat, sanitasi formula/URL/upload magic bytes, dan perlindungan blueprint). |
| `tests/backend.test.js` | Suite Node VM dengan mock `PropertiesService`, `CacheService`, `LockService`, `Utilities.computeDigest`, dan 73 kasus uji (`ALL_73_BACKEND_TESTS: PASSED`). |
| `serve.js` | Server HTTP statis Node untuk pengembangan lokal (default port `3457`). |
| `manifest.webmanifest` | Manifest PWA (`theme_color: #C49A6C`, `background_color: #FAF6EC`, ikon PNG `192` & `512`). |
| `README.md` | Panduan ringkas struktur proyek, endpoint GAS, publikasi GitHub Pages, akses token `?p=` / `?invite=`, dan pengujian lokal. |
| `DEPLOYMENT.md` | Panduan lengkap setup/redeploy GAS, aktivasi GitHub Pages via `.github/workflows/deploy-pages.yml`, serta pemulihan darurat/rollback. |
| `SECURITY.md` | Kebijakan & arsitektur keamanan `v2.0.0` serta prosedur pelaporan kerentanan. |
| `CHANGELOG.md` | Riwayat perubahan dan catatan rilis `v2.0.0`. |
| `.github/workflows/deploy-pages.yml` | Workflow GitHub Actions yang menjalankan tes Node + cek sintaks lalu mempublikasikan berkas frontend statis ke GitHub Pages. |

## 3. Skema 9 Tab & Kolom Berjalan Saat Ini (`v2.0.0`)

1. `Settings` (3 kol): `key`, `value`, `description` (secret `ADMIN_PIN`, `TELEGRAM_BOT_TOKEN`, `PUBLIC_REQUEST_PASSCODE` tidak disimpan plaintext di sheet melainkan dipindahkan ke `ScriptProperties`).
2. `Blueprints` (10 kol): `blueprint_id`, `name`, `category`, `default_price`, `default_dp_percent`, `default_timeline`, `scope_json`, `data_blocks_json`, `checklists_json`, `updated_at`.
3. `RequestInvites` (11 kol): `invite_code`, `prospect_name`, `prospect_email`, `prospect_wa`, `preset_blueprint_id`, `custom_note`, `status`, `created_at`, `used_at`, `invite_token`, `invite_pin`.
4. `Leads` (17 kol): `request_id`, `invite_code`, `client_name`, `company_name`, `client_email`, `client_wa`, `project_type`, `blueprint_id`, `budget_range`, `target_deadline`, `brief_summary`, `payload_json`, `attachments_json`, `drive_folder_id`, `status`, `converted_project_id`, `created_at`.
5. `Projects` (17 kol): `project_id`, `source_request_id`, `blueprint_id`, `client_name`, `client_email`, `access_pin` (dikosongkan/`[HASHED]` saat migrasi), `is_portal_active`, `active_pages_json`, `commercial_json`, `project_config_json`, `milestones_json`, `review_status_json`, `drive_folder_id`, `updated_at`, `access_token`, `access_pin_salt`, `access_pin_hash`.
6. `Submissions` (15 kol): `submission_id`, `project_id`, `page_key`, `mode`, `client_name`, `client_email`, `summary_text`, `payload_json`, `signature_name`, `submitted_at`, `email_status`, `telegram_status`, `review_status`, `review_note`, `reviewed_at`.
7. `LatestState` (9 kol): `state_key`, `project_id`, `page_key`, `mode`, `payload_json`, `updated_at`, `review_status`, `review_note`, `reviewed_at`.
8. `ClientAssets` (9 kol): `asset_id`, `project_id`, `category`, `file_name`, `mime_type`, `file_url`, `drive_file_id`, `uploaded_by`, `uploaded_at`.
9. `Invoices` (18 kol): `invoice_no`, `project_id`, `title`, `issue_date`, `due_date`, `items_json`, `subtotal`, `discount`, `tax_pct`, `grand_total`, `payment_info_json`, `status`, `payment_proof_url`, `client_note`, `admin_note`, `paid_at`, `created_at`, `updated_at`.

## 4. Kontrak Endpoint Aktif (`v2.0.0`)

- **GET**: `ping` (boleh juga via `POST`).
- **POST Auth Admin**: `getAuthStatus`, `adminSetupPassword`, `adminLogin`, `adminLogout`, `adminChangePassword`.
- **POST Stage 0 Intake**: `verifyRequestPasscode`, `getRequestConfig`, `uploadRequestAttachment`, `submitProjectRequest`.
- **POST Portal Klien**: `getPortalMeta`, `verifyClientPin`, `getPortalState`, `getPortalSyncStatus`, `saveSubmission`, `uploadClientAsset`, `submitInvoicePayment`.
- **POST Pengembang (Wajib `adminToken`)**: `adminGetOverview`, `adminGetSyncStatus`, `adminPreviewPortal`, `adminResetClientPin`, `adminCreateInvite`, `adminUpdateLeadStatus`, `adminConvertLeadToProject`, `adminSaveProject`, `adminDeleteProject`, `adminSaveMilestones`, `adminAddProjectNote`, `adminDeleteProjectNote`, `adminSetProjectArchived`, `adminSaveBlueprint`, `adminDeleteBlueprint`, `adminSaveInvoice`, `adminCheckOverdueInvoices`, `adminDeleteInvoice`, `adminGetSubmissionDetail`, `adminSetPageReview`, `adminSaveSettings`, `adminTestNotification`.

## 5. Log Pembaruan Resmi

- **2026-12-07 (`v2.0.0`)**: Penyelesaian Fase 2 (`R-001` s.d. `R-052`) mencakup hardening autentikasi penuh, token acak link klien & undangan, privasi Google Drive & tanda tangan (Keputusan 5), migrasi `getValues()` + `LockService`, paritas penuh mock `agency_hub_mock_db_v2`, perlindungan blueprint bawaan/terpakai, identitas studio dinamis + logo, dan implementasi sistem desain studio kreatif hangat [DESIGN.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/DESIGN.md).
- **2026-12-07 (`R-053` & `R-054`)**: Penghapusan tombol tautan Portal Pengembang dari footer halaman klien & Stage 0 publik (`?admin=1` sebagai rute masuk khusus), serta penambahan input link/ID Google Sheets & Google Drive dinamis di Tab 7 Pengaturan (`ScriptProperties` `TARGET_SPREADSHEET_ID` dengan fallback `1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk` dan inisialisasi non-destruktif saat berpindah Sheet).
- **2026-12-07 (`R-055`)**: Penambahan input email pengembang pada setup awal (`#setup-admin-email`), dukungan 1 hingga 5 email penerima form calon klien (`normalizeAdminEmailList_`) di Tab 7, bilah status email di Tab 1 Inbox (`#dev-lead-email-notice`), serta `replyTo` otomatis ke email prospek pada notifikasi Stage 0.
- **2026-12-07 (`R-056`)**: Implementasi Smart Auto-Sync berbasis `CacheService` `sync_version` (`getSyncVersion_`, `bumpSyncVersion_`), endpoint ringan `adminGetSyncStatus` & `getPortalSyncStatus`, menu/trigger opsional `onSheetEditBumpSync_`, polling latar belakang + `visibilitychange`/`focus` + `storage` antar-tab di `dev-workspace.js` (15 detik, `preserveForms`, toast antrean baru) dan `client-portal.js` (20 detik, aman terhadap ketikan/kanvas tanda tangan dengan banner `#portal-sync-banner`), serta tes regresi ke-49 (`ALL_49_BACKEND_TESTS: PASSED`).
- **2026-12-07 (`R-057`)**: Audit dan penyederhanaan bahasa antarmuka ID/EN agar lebih ramah pengguna non-teknis (`config.js`, `ui-utils.js`, `index.html`, `intake.js`, `client-portal.js`, `dev-workspace.js`, `api.js`, `app.js`) termasuk terjemahan status/kategori (`translateStatusLabel`, `translateAssetCategory`) serta perbaikan layout responsif di layar mobile, tablet, desktop, dan cetak (`styles.css`: `.invoice-head-row`, `.invoice-totals-box`, `.stepper-wrap`, `.input-action-row`, `.filter-select`, `.print-table`, reflow tabel & proteksi `overflow-wrap`).
- **2026-12-07 (`R-058`)**: Penggantian teks status header menjadi ikon SVG aksesibel (`.sync-icon-badge` di `#intake-sync-badge`, `#hdr-sync-badge`, `#dev-sync-badge`), penambahan pengalih bahasa penuh `ID`/`EN` (`assets/js/i18n.js` + tombol `.lang-switch` di 3 workspace + 144 kunci `data-i18n` di `index.html`), penyederhanaan UX anti-fatigue (Stage 0 ringkas 5 kolom inti + `<details id="intake-extra-details">`, banner panduan langkah berikutnya `#client-next-action-bar`, auto-prefill kontak lintas halaman klien `prefillClientContactDefaults`, blok opsional `#page-data` yang dapat dilipat, tombol cepat UAT/Go-Live/BAST, kartu ringkasan field terbaca + `#btn-quick-approve-sub` & `#btn-lead-detail-convert` + `#btn-copy-client-wa-invite` di Workspace Pengembang), serta pemisahan identitas visual `.dev-theme` (slate-navy `#182230`, aksen teal `#0F6270` WCAG AAA, dot-grid `#CBD5E1`, dan pil "Mode Pengembang").
- **2026-12-07 (`R-059`)**: Migrasi menyeluruh sistem visual ke tema **Field Notes Memo-Book System (Draplin Design Co. + Coudal Partners)** (`DESIGN.md`, `index.html`, `manifest.webmanifest`, `assets/styles.css`): mengganti font ke aturan satu keluarga geometris `Jost` + `JetBrains Mono`, tema Klien/Stage 0 edisi *Original Kraft & Finch Cream* (`#EFE6D5` / `#FBF8F1` / `#1E1B18` / `#B84314` / garis memo tipis & kepala garis tebal `2px`), tema Pengembang `.dev-theme` edisi *Pitch Black + Expedition Engineer Graph* (`#18181B` header `#F26522` / graph-grid `#E9EDF0` / Application Green `#0F5C4D`), sudut saku `4px-8px`, bayangan tekan kertas `2px-4px`, serta ilustrasi SVG bertinta kedelai `#1E1B18` + `#B84314`.
- **2026-12-07 (`R-060`)**: Penyelarasan penuh tema visual mengikuti desain `https://glossary.sigitadi.id/` (*Glosarium Catatan Lapangan*) di `DESIGN.md`, `index.html`, `manifest.webmanifest`, dan `assets/styles.css`: palet `--kraft: #C49A6C`, `--kraft-deep: #A67C52`, `--paper: #FAF6EC`, `--ink: #1B1712`, `--orange-text: #9A3412`, garis buku tulis biru `28px` (`--rule-line`), tipografi `Jost` + `Source Serif 4` + `IBM Plex Mono` + `Caveat`, sudut kertas `0px` berbingkai `1.5px solid`, header & footer bersampul Kraft (`3px double #A67C52`), kartu catatan `1.5px dashed #A67C52`, lencana stempel `1.8px solid`, serta `.dev-theme` bertema *Pitch Black `#1B1712` + Blueprint Slate dot-grid `#EEF2F5` + `#1D5C85`*.
- **2026-12-08 (`R-061`)**: Penyeragaman palet hangat Mode Pengembang (`.dev-theme` menggunakan Kraft `#C49A6C` + `#FAF6EC` berornamen dot-grid coklat & stempel `Mode Pengembang`), penambahan ornamen kertas diklip (`.has-paperclip`), catatan bertape (`.tape-note`), tepi buku bertumpuk, staples header, dan animasi transisi catatan (`ledgerPageIn`, `stampSettle`), serta peningkatan fleksibilitas Invoice Builder multi-item (`.inv-item-card` lengkap dengan `note` opsional per item, hitung `Total Item` real-time, tombol **Duplikat**, `+ Tambah 3 Baris`, rincian diskon/pajak, `<textarea id="inv-b-admin-note">` Keterangan Invoice, serta dukungan simpan & cetak `it.note` + `admin_note` di `backend/agency-hub-backend.gs`, `api.js`, `client-portal.js`, dan tes ke-50 `ALL_50_BACKEND_TESTS: PASSED`).
- **2026-12-08 (`R-062`)**: Implementasi 6 peningkatan operasional (Catatan Lapangan Proyek kronologis `adminAddProjectNote`/`adminDeleteProjectNote`, stempel `LUNAS`/`PAID` diagonal pada invoice, pemeriksaan & pemicu tagihan lewat jatuh tempo `adminCheckOverdueInvoices`/`checkOverdueInvoicesDaily_`, chip katalog item cepat Invoice Builder `C.INVOICE_ITEM_CATALOG`, Mode Arsip Proyek Selesai Hanya-Baca `adminSetProjectArchived` + `#adm-proj-filter`, serta ekspor Ringkasan/Dossier Proyek `.html`), penambahan ornamen pola kertas (`Bergaris`/`Titik`/`Polos`), lipatan sudut `.card-folded`, tombol taktil, bilah progres bergaris, animasi modal/toast, dan penambahan 4 template layanan baru termasuk `ECOMMERCE_ARYASTORE` berbasis `https://sisigitadi.github.io/AryaStore/` (total 7 blueprint terlindungi; `ALL_52_BACKEND_TESTS: PASSED`).
- **2026-12-08 (`R-063`)**: Penghapusan tampilan harga & perkiraan anggaran dari formulir Permintaan Proyek Baru (Stage 0 pada `getRequestConfig`, `intake.js`, dan `index.html`) agar penawaran harga diberikan setelah tinjauan kebutuhan pekerjaan lengkap, serta penambahan ornamen visual `.details-card-featured` yang menonjol pada kartu **Detail Tambahan** (`#intake-extra-details`) dengan lencana `OPSIONAL | BISA DIBUKA`, selotip catatan, keterangan singkat, dan tombol indikator taktil `Buka Detail +`.
- **2026-12-08 (`R-064`)**: Penyederhanaan bahasa 7 template paket agar ramah calon klien, penghapusan harga template (`Ditentukan Setelah Discovery Brief`) & penghapusan teks `AryaStore` (`ECOMMERCE_STORE`), penghapusan tampilan biaya serta estimasi waktu dari `getRequestConfig` & Stage 0 sampai tahap *discovery brief*, penambahan input jenis layanan kustom (`#req-custom-service`) beserta tombol ubah menjadi template di Workspace Pengembang (`#btn-lead-save-as-template`, `#conv-save-as-template`, `#btn-project-to-template`), penyingkatan kartu Detail Tambahan dengan efek klip kawat tarik (`pullClipSheetDown`), dan footer mode klien `Created with` (ikon hati berdetak `.heart-beat-icon`) `- https://sigitadi.id/ © 2026`.
- **2026-12-08 (`R-065`)**: Audit & revisi menyeluruh antarmuka mobile dan fitur: penyingkatan `#intake-extra-details` (hanya judul), perbaikan footer klien (`Created with <hati merah berdetak #DC2626> - sigitadi.id © 2026`), penghapusan pemilih pola kertas (garis buku tulis default permanen), pembukaan upload multi-format (gambar, video, audio, PDF, dokumen) hingga **100 MB/file** (`MAX_UPLOAD_MB`), penambahan aksi **Hapus Proyek** (`adminDeleteProject`), peningkatan Invoice Builder (isian cepat termin pembayaran, penghapusan teks Tahap 1/2 dan harga pada chip cepat, serta panel saldo **Disepakati / Sudah Dibayar / Sisa Tagihan**), lencana `Mode Klien`, tombol header pengembang serba-ikon + toggle bahasa bergantian `ID <-> EN`, judul tab 1..7 ringkas, serta cakupan translasi penuh 538 kunci `ID`/`EN` dan 54 kasus uji backend (`ALL_54_BACKEND_TESTS: PASSED`).
- **2026-12-08 (`R-066`)**: Penyempurnaan header & kecepatan mode klien/pengembang: pil header pengembang tersembunyi sebelum proyek dipilih dan menampilkan nama klien/brand saat aktif; header mode klien bebas tombol buka/ganti proyek serta menampilkan tagline studio (`#hdr-agency-tagline`) & nama klien/brand (`#hdr-project-pill`); kartu akses Tab 2 (`#adm-client-access-card`) menampilkan link privat, PIN acak, dan kalimat akses siap kirim; modal **Lihat Ringkasan** (`#project-summary-modal`) dilengkapi info versi, tanggal update progres terakhir, & tombol **Unduh PDF**; serta pembukaan portal klien dipercepat dengan `verifyClientPin` 1 round-trip (`includePortal: true`), *stale-while-revalidate* cache `sessionStorage`, dan preconnect GAS (`ALL_55_BACKEND_TESTS: PASSED`).
- **2026-12-08 (`R-067`)**: Pemendekan tautan mudah tulis (`?<brand-slug>` untuk portal klien aktif tanpa menampilkan PIN di link agar klien mengetik sendiri PIN yang dikirim, `?developer` untuk workspace pengembang, dan `?invite=<token>&pin=<invite_pin>` untuk undangan khusus ber-PIN 6 digit acak dengan kompatibilitas penuh tautan lama & penolakan tebakan `PRJ-...`), persistensi PIN sesi dev, penghapusan tombol `.html` pada modal `#project-summary-modal`, serta penambahan blok `.summary-print-head` di `#project-summary-sheet` agar Versi, Update Progres Terakhir, dan Tanggal Cetak PDF ikut tercetak di PDF (`ALL_56_BACKEND_TESTS: PASSED`).
- **2026-12-08 (`R-068 - R-080`)**: Sinkronisasi WhatsApp studio/klien & pemilih tanggal kalender `DD/MM/YYYY`; penyeragaman syarat proposal & kewajiban kesepakatan harga pada menu Invoice; proteksi PDP pengembang (komunikasi awal melalui email resmi, nomor WhatsApp pengembang terbuka setelah proposal & kesepakatan kerja disetujui); isolasi cetak PDF agar tabel tidak terpotong antarhalaman; penghapusan rute `?new`; penambahan Open Graph preview Mode Pengembang (`/dev/`), Mode Klien (`/client/`), serta per-klien (`/client/<slug>/` + `scripts/generate-client-og.py`) bertautan promo `sigitadi.id`; tampilan tahapan Mode Klien progresif (selesai, aktif, +1 tahapan berikutnya); format pesan akses WhatsApp 3 bagian (Header, Link, PIN); seluruh daftar tahapan, milestone, ruang lingkup, dan blok data di Mode Pengembang mendukung drag-and-drop/geser & item kustom dengan penomoran fase/urutan otomatis di Mode Pengembang maupun Mode Klien; panel Kustomisasi Ruang Lingkup terbuka permanen; salam & kanal komunikasi resmi Mode Klien hanya tampil pada tahapan pertama; penguncian penuh proposal yang telah disetujui dan dikirim final baik di sisi klien maupun pengembang kecuali dibuka `REVISION_NEEDED`; verifikasi persistensi urutan tahapan/blok + deteksi `backend_rev` GAS; sinkronisasi dua arah Tab 2/Tab 3 (`page_key`) serta penghapusan seluruh titik macet alur dari awal hingga BAST; penyatuan pengelola tahapan & akses portal ke Tab 3 tunggal (`adminSaveMilestones` atomik) dan header + menu tab Mode Pengembang mengambang (`position: sticky` + `overflow-x: clip`); pemulihan tahapan eksplisit **Tagihan & Pembayaran (DP / Termin)** (`page_key: 'invoice'`) tepat setelah `Proposal` (9 fase bawaan, sisip otomatis untuk proyek eksisting 8-fase, serta fallback pemetaan 8/9 fase pada `syncMilestoneStatusForPage_`); penyederhanaan UI/UX menu Progres Tab 3 menjadi baris tahapan kompak 1-baris per kartu dengan panel `Edit` detail per kartu, panel lipat Tautan Kerja & Tambah Tahapan ringkas, dan penyingkatan blok tautan kosong di Mode Klien; sinkronisasi penuh centang `Tampil` ke tab dan linimasa Mode Klien (menghapus pemblokiran tab aktif sebelum tahap sebelumnya selesai + auto-save pratinjau klien + verifikasi `active_pages`); penghapusan input redundan `Label Tahap` pada Tab 3 dan dukungan modul invoice lengkap (`stage_type: 'invoice'`, kesepakatan harga, daftar invoice, cetak PDF, unggah bukti, konfirmasi bayar, `hasActiveInvoiceStage_`, dan sinkronisasi `PAID`) untuk tahapan tagihan/pembayaran kustom; label pager Mode Klien menampilkan nama tahap berikutnya yang belum dicentang `Tampil` (`findNextHiddenDeveloperStage`), persetujuan multi-termin otomatis dari **Proposal & Kesepakatan**, dan filter tagihan per-termin lengkap dengan tombol `Lihat Semua Termin`; serta penyempurnaan Opsi A multi-termin dalam 1 menu Tagihan (bilah saldo klien `#client-invoice-balance-bar`, auto-pilih tagihan belum lunas berikutnya, dan progres milestone `IN_PROGRESS` hingga seluruh termin lunas menjadi `DONE`) (`ALL_71_BACKEND_TESTS: PASSED`).
- **2026-12-08 (`R-081`)**: Penyempurnaan deteksi nama tahap berikutnya pada pager Mode Klien (`findNextHiddenDeveloperStage` dengan dukungan sisip fase `invoice` proyek 8-fase, fallback judul, & keterbacaan tombol nonaktif) + cache-busting `?v=20261208r81` pada `<link>`/`<script>` di `index.html`; penyederhanaan total menu **Tagihan & Pembayaran** pada Mode Klien (`#page-invoice`: menyembunyikan kartu kesepakatan berulang saat harga sudah disepakati, menyembunyikan tabel 1 baris yang redundan, menghadirkan kartu pilihan termin bersih untuk multi-termin, banner status Lunas + pintasan ke termin berikutnya, & formulir unggah bukti ringkas) dan Mode Pengembang (`#dev-panel-invoices`: panel ringkasan harga terpadu dengan tombol cepat `+ Tagihan DP`, `+ Progres`, `+ Pelunasan`, sinkronisasi filter proyek, form kesepakatan & opsi lanjutan dapat dilipat `<details>`, serta Invoice Builder tampil sesuai kebutuhan) (`ALL_71_BACKEND_TESTS: PASSED`).
- **2026-12-08 (`R-082 - R-087`)**: Penambahan tombol **Hapus** langsung per kartu tahapan di Tab 3 `3. Progres`; pemisahan tegas 1 invoice = 1 tahapan & 1 tab Tagihan & Pembayaran tersendiri di Tab 3 & Mode Klien (`invoice` + `custom_inv_*` bertipe `invoice` beserta entri `page_order` yang dapat digeser ke nomor urutan mana pun, isolasi per-`invoice_no` di `client-portal.js`, dan pelestarian `invoice_no` di `normalizeProjectConfig_` & `adminSaveMilestones`); rekonsiliasi otomatis invoice `PAID`/lama lewat `reconcileMissingInvoicesInMemory_` (agar invoice terbayar sebelumnya tidak tertimpa/hilang saat memuat overview/portal maupun saat membuat invoice baru), pelacakan `dismissed_invoice_stages` saat hapus kartu manual di Tab 3, dan refresh otomatis `populateDevMilestonesForm` pada `loadAdminOverview({ preserveForms: true })`; perbaikan akurasi status **Terjadwal (`PENDING`) / Sedang Berjalan (`IN_PROGRESS`) / Selesai (`DONE`)** di Mode Klien (`getVisibleClientMilestones`, `isClientPageStageDone`, `getCustomStageEffectiveStatus`, `#page-custom-stage`, dan `#project-summary-sheet`) agar mematuhi status eksplisit Tab 3 Mode Pengembang (`ph.status`) tanpa tertimpa ke `Selesai` oleh status `SUBMIT` atau kesepakatan harga, plus sinkronisasi `custom_stages.done` di `adminSaveMilestones` & `adminSetPageReview`; implementasi **PWA khusus Mode Pengembang** (`manifest-dev.webmanifest` ber-`start_url: "./?developer=1"`, `sw.js` network-first shell, ikon `dev-icon-192.png` / `dev-icon-512.png` / `dev-icon-maskable-512.png` via `scripts/generate-dev-icons.py`, `#dev-login-pwa-wrap`, panduan `#dev-pwa-guide-modal`, shortcut `?tab=dev-...`, dan update deploy `.github/workflows/deploy-pages.yml`); serta perapian header Mode Pengembang dengan menghapus ikon pasang PWA (`#btn-dev-install-pwa`) dan tombol Keluar (`#btn-dev-logout`) + bump `?v=20261208r87` (`ALL_76_BACKEND_TESTS: PASSED`).
- **2026-12-11 (`R-088`)**: Audit dan sinkronisasi pasca-`R-087`: perbaikan kontras non-teks `--info-border` ke `#2D6E96` (`4.87:1` WCAG AA di atas `#E7F2F5`), penghentian loop animasi `.heart-beat-icon` menjadi 2 ketukan saat muat & hover (patuh R-19/R-39 & `prefers-reduced-motion`), bump cache-busting `?v=20261211r88` pada `index.html` & `sw.js`, pembaruan [DESIGN.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/DESIGN.md) ke struktur §1-§12 bebas em dash, peningkatan Gateway Stub `RetroBOT.md` ke `v5.0.0`, serta sinkronisasi `revisi.md` (`ALL_76_BACKEND_TESTS: PASSED`).


