# revisi.md: Status Revisi & Catatan Pelaksanaan

**Status Saat Ini:** **Tidak ada revisi tertunda.**

Seluruh item revisi hingga **`R-112`** (`backend r112` / aset `r146`) sudah diterapkan, diverifikasi (`ALL_114_BACKEND_TESTS: PASSED`, `14 demo tests passed`, `node --check` seluruh JS/SW/`serve.js`, dan bebas em dash), serta backend GAS sudah dideploy via `clasp` ke **Version `@45`** (`BACKEND_REVISION: 2026-12-18-r112`).

---

## Ringkasan Log Eksekusi Terbaru (`R-112` / `r146`)

- **`R-112` / `r146` (Hardening Audit QA di Atas `origin/main` `r111`/`r145` & Deploy GAS `@45`)**:
  - **Backend GAS (`backend/agency-hub-backend.gs`, `BACKEND_REVISION: 2026-12-18-r112`, dideploy via `clasp` ke Version `@45`)**: Kanonisasi `lockKey` di `handleVerifyClientPin_` menjadi `'lock_prj_' + project.project_id` (`QA-01`), serta penambahan `upload_owner_token` (`PUBTOK:...`) + penegakan `FORBIDDEN` untuk mengikat kepemilikan lampiran Stage 0 publik pada `req_att_<fileId>` (`QA-06`). (Catatan: `QA-03` batas 15 MB + timeout dinamis, `QA-02` `inviteSessionToken` + `lock_inv_`, dan `QA-04` guard arsip sisi GAS sudah diterapkan pada `r111`).
  - **MockDB & Frontend (`assets/js/api.js`, `assets/js/intake.js`, `assets/js/app.js`, `serve.js`, `index.html`, `sw.js`, `dev/index.html`, `client/*.html`, `manifest*.webmanifest`)**: Menambahkan paritas lockout `invite_pin`, guard `is_archived`/`active_pages` di `uploadClientAsset` & `confirmClientPriceAgreement`, serta `upload_owner_token` di MockDB (`api.js`); melengkapi pengiriman `inviteSessionToken`/`invitePin`/`uploadOwnerToken` di `intake.js`; menambahkan parser URL modern `?<slug>`, `?client=<slug>`, dan `/client/<slug>/` pada `extractAccessTokenFromInput()` (`app.js`); mengamankan `serve.js`; dan memperbarui cache-busting ke `20261218r146`.
  - **Pengujian & Dokumentasi (`tests/backend.test.js`, `DEPLOYMENT.md`, `CHANGELOG.md`, `RetroBOT.md`, `revisi.md`)**: Menormalkan CRLF Windows pada pengecekan aset string di `tests/backend.test.js`, memperbarui Uji #77, menambah uji regresi #93-#95 + paritas MockDB (`ALL_114_BACKEND_TESTS: PASSED`, `14 demo tests passed`), dan menyinkronkan dokumen.

## Ringkasan Log Eksekusi Sebelumnya (`R-091`)

- **`R-091` (Kontrol Folder Google Drive Per-Proyek & Auto-Rename Folder Otomatis)**:
  - **Backend & MockDB (`backend/agency-hub-backend.gs`, `assets/js/api.js`, `BACKEND_REVISION: 2026-12-12-r91`)**: Memperbarui `handleAdminSaveProject_` (dan paritas MockDB `api.js`) untuk menerima dan memvalidasi tautan atau ID folder Google Drive kustom per proyek (`drive_folder_id`), memverifikasi akses via `DriveApp.getFolderById` (untuk memindahkan unggahan klien `01_Brief_&_Proposal`..`05_Deliverables_BAST` ke folder pilihan Anda bila diinginkan), menyiapkan 5 subfolder otomatis di folder tersebut, serta me-rename otomatis folder buatan portal (yang bernama `<project_id>_...`) ketika `client_name` berubah tanpa menyentuh folder kustom milik pengembang.
  - **Workspace Pengembang (`index.html`, `assets/js/i18n.js`, `assets/js/dev-workspace.js`, `sw.js`, `tests/backend.test.js`)**: Menambahkan kolom **Folder Google Drive Proyek (Link / ID)** (`#adm-drive-folder-id`) + tombol **Buka Drive** (`#btn-open-project-drive`) dan petunjuk status (`#adm-drive-folder-hint`) di Tab `2. Proyek`, memperbarui cache-busting `?v=20261212r91` dan `SW_CACHE_NAME = 'agency-hub-shell-v20261212r91'`, serta menambah uji otomatis #91-#92 + paritas MockDB (`ALL_93_BACKEND_TESTS: PASSED`, lulus uji live Chrome desktop & mobile `390x844` tanpa console error).

## Ringkasan Log Eksekusi Sebelumnya (`R-090`)

- **`R-090` (Audit & Revisi Klarifikasi Identitas Klien Spreadsheet vs Nama Brand Website, Kasus `Edelweiss` vs `Croosfaith Devotion`)**:
  - **Backend & MockDB (`backend/agency-hub-backend.gs`, `assets/js/api.js`, `BACKEND_REVISION: 2026-12-12-r90`)**: Menambahkan properti `brand_name`, `brand_clarified_for`, dan `slug_aliases` pada `project_config` (tanpa mengubah skema kolom Sheet `Projects`), deteksi otomatis perbedaan antara `Projects.client_name` dan `payload.fields.BRAND_NAME` / `proposal.company` via `extractSubmittedBrandFromPayload_`, `computeProjectBrandAudit_`, dan `getLatestProjectOverviewMeta_` (`brand_mismatch`, `submitted_brand_name`, `submitted_brand_source`), Pass 3 `slug_aliases` pada `findProjectByAccessToken_` dan `findMockProjectByAccessToken` agar link lama (seperti `?edelweiss`) tetap aktif setelah perubahan nama, serta pencatatan alias slug otomatis di `handleAdminSaveProject_` termasuk saat proposal terkunci.
  - **Portal Klien (`index.html`, `assets/js/client-portal.js`, `assets/js/i18n.js`, `assets/styles.css`, `sw.js`)**: Memperbaiki bug pembacaan `getClientBrandDisplayName(data)` agar membaca `latest_states.data.payload.fields.BRAND_NAME` (selain `brand_name` terkonfirmasi), menampilkan identitas ganda pada header (`Croosfaith Devotion (Edelweiss)`), baris terpisah `#inv-sheet-client-brand` pada Invoice dan Ringkasan Klien bila berbeda dari `client_name`, serta petunjuk langsung `#data-brand-diff-hint` di bawah `#f-brand` saat klien mengetik nama brand yang berbeda dari nama proyek terdaftar; seluruh aset diperbarui ke `?v=20261212r90`.
  - **Workspace Pengembang (`assets/js/dev-workspace.js`, `tests/backend.test.js`)**: Memperjelas label `#adm-client-name`, menambah input opsional `#adm-brand-name`, banner klarifikasi `#adm-brand-mismatch-banner` di Tab 2 lengkap dengan 1-klik `Samakan Nama` (menyimpan alias link lama) dan `Tetap Bedakan (Klien & Brand)`, info alias link `#adm-portal-aliases-hint` di Kartu Akses Klien, penyatuan pencarian/dropdown/pill/invoice/ringkasan lintas tab, lencana selisih + tombol lompat di Tab 5 Tinjauan (`[data-goto-brand-clarify]`), serta menambah uji otomatis #87-#90 + paritas MockDB (`ALL_91_BACKEND_TESTS: PASSED`).
  - **Deploy Produksi & Klarifikasi Live**: Backend GAS telah dideploy ulang ke **Version `@21`** (`BACKEND_REVISION: 2026-12-12-r90`) pada deployment `AKfycbwGELh4b-uozPebzDgyHUKWYVerxv31VTC7YYxxSUODok2EIS7BWWSg8HxffCADSuwObQ`, klarifikasi proyek live `PRJ-202612-002` telah diterapkan via **Tetap Bedakan (Klien & Brand)** (`client_name: Edelweiss`, `brand_name: Croosfaith Devotion`), dan frontend dipublikasikan ke GitHub Pages (`main`).

## Ringkasan Log Eksekusi Sebelumnya (`R-089`)

- **`R-089` (Tombol Edit & Hapus Lengkap untuk Input Tersimpan & Berkas Terupload)**:
  - **Backend & MockDB (`backend/agency-hub-backend.gs`, `assets/js/api.js`, `BACKEND_REVISION: 2026-12-12-r89`)**: Menambahkan endpoint `updateRequestAttachment`, `deleteRequestAttachment`, `deleteClientDraft`, `updateClientAsset`, `deleteClientAsset`, `deleteInvoicePaymentProof`, `adminUpdateInvite`, `adminDeleteInvite`, `adminUpdateLead`, `adminDeleteLead`, `adminDeleteSubmission`, dan `adminUpdateProjectNote`, serta dukungan `keepExistingProof: true` pada `submitInvoicePayment` dengan sinkronisasi Google Drive (`setName`, `setTrashed`), rekonsiliasi `LatestState`, dan validasi hak akses per peran/status arsip.
  - **Stage 0 & Portal Klien (`index.html`, `assets/styles.css`, `assets/js/intake.js`, `assets/js/client-portal.js`, `assets/js/i18n.js`, `sw.js`)**: Menambahkan tombol `Edit` dan `Hapus` beserta panel edit sebaris dan modal konfirmasi pada lampiran pengajuan awal, berkas aset proyek terunggah, bukti pembayaran invoice tersimpan (ubah catatan/ganti bukti/hapus bukti), tombol `Hapus Draf Tersimpan` di server untuk 6 halaman formulir klien, serta reset baris tunggal daftar dinamis; seluruh aset diperbarui ke `?v=20261212r89`.
  - **Workspace Pengembang (`assets/js/dev-workspace.js`, `tests/backend.test.js`)**: Menambahkan `Edit` dan `Hapus` pada Catatan Lapangan (Tab 2), Tautan Undangan Khusus & Daftar Permintaan Masuk (Tab 1 + modal detail), Daftar Kiriman Dokumen & Aset Proyek Terunggah (Tab 5 + modal peninjauan), serta Bagian Data Kustom (Tab 2); menambah 10 uji otomatis (`ALL_86_BACKEND_TESTS: PASSED`).

## Ringkasan Log Eksekusi Sebelumnya (`R-088`)

- **`R-088` (Perbaikan Kontras `--info-border`, Animasi Non-Loop `.heart-beat-icon`, & Sinkronisasi Dokumen)**:
  - Mengubah `--info-border` di `assets/styles.css` menjadi `#2D6E96` (`4.87:1` PASS WCAG AA/non-teks di atas `#E7F2F5`), menjaga `--sky: #6FA8C9` hanya untuk ornamen non-kritis.
  - Mengubah animasi `.heart-beat-icon` dari `infinite` menjadi 2 ketukan saat muat dan saat hover `.footer-credit:hover .heart-beat-icon` (patuh R-19/R-39 dan `@media (prefers-reduced-motion: reduce)`).
  - Memperbarui cache-busting aset CSS/JS di `index.html` dan `SW_CACHE_NAME` di `sw.js` ke `20261211r88`.
  - Memperbarui [DESIGN.md](DESIGN.md) ke acuan §1 s.d. §12 bebas em dash yang selaras dengan `R-087`/`R-088`, meningkatkan [RetroBOT.md](RetroBOT.md) ke Gateway Stub `v5.0.0`, serta menyinkronkan log di [prd.md](prd.md), [CHANGELOG.md](CHANGELOG.md), dan `revisi.md` (`ALL_76_BACKEND_TESTS: PASSED`).

## Ringkasan Log Eksekusi Sebelumnya (`R-068` s.d. `R-087`)

- **`R-068` s.d. `R-087`** (tercatat lengkap di [CHANGELOG.md](CHANGELOG.md) dan Zona Bawah [prd.md](prd.md)): sinkronisasi WA & datepicker `DD/MM/YYYY`, proteksi PDP, cetak PDF anti-terpotong + OG preview per-mode/klien, drag-and-drop tahapan & blok, penguncian proposal final, pusat tahapan Tab 3 tunggal, isolasi 1 invoice = 1 tahapan & rekonsiliasi `PAID`, keselarasan status `PENDING`/`IN_PROGRESS`/`DONE`, PWA khusus Mode Pengembang (`sw.js`, `manifest-dev.webmanifest`, ikon dev), serta perapian header pengembang (`ALL_76_BACKEND_TESTS: PASSED`).

## Ringkasan Log Eksekusi Terdahulu (`R-067`)

- **`R-067` (Tautan Pendek `?new` / `?developer` / `?<brand>`, Undangan Ber-PIN, & Header Versi/Tanggal Cetak PDF di Modal Progres)**:
  - **Skema URL Mudah Tulis (`assets/js/app.js`, `assets/js/dev-workspace.js`, `assets/js/api.js`, `backend/agency-hub-backend.gs`)**: Mengubah generator & router tautan menjadi `?new` (mode request publik), `?developer` (mode pengembang), `?<nama-klien-brand>` (portal klien dengan `slugifyClientBrand_`, tanpa menempelkan PIN pada URL sehingga klien mengisi sendiri PIN yang dikirim terpisah di gate), serta `?invite=<token>&pin=<invite_pin>` (tautan undangan khusus dengan PIN 6 digit acak) sambil mempertahankan kompatibilitas `?mode=request`, `?admin=1`, `?p=`, dan menolak `PRJ-...` secara ketat.
  - **Penegakan PIN Undangan & Gate PIN Manual Mode Klien (`backend/agency-hub-backend.gs`, `assets/js/api.js`, `assets/js/intake.js`, `assets/js/client-portal.js`, `assets/js/dev-workspace.js`)**: Menambahkan kolom `invite_pin` pada `RequestInvites` (`handleAdminCreateInvite_` & `handleGetRequestConfig_`), prompt PIN undangan otomatis di Stage 0 saat membuka tautan `?invite=` tanpa PIN, memastikan Mode Klien proyek aktif selalu meminta klien menginput PIN di gate (tidak menempelkan PIN di URL), serta penyimpanan PIN sementara `sessionStorage` di Workspace Pengembang.
  - **Modal Ringkasan Progres PDF Tanpa `.html` + Versi & Tanggal Cetak (`index.html`, `assets/js/ui-utils.js`, `assets/styles.css`, `assets/js/i18n.js`, `tests/backend.test.js`)**: Menghapus tombol `#btn-summary-download-html` (`Unduh .html`) dari modal `#project-summary-modal` dan menambahkan blok `.summary-print-head` ke dalam `#project-summary-sheet` agar Versi, Update Progres Terakhir, dan Tanggal Cetak PDF tampil baik di pratinjau modal maupun hasil cetak PDF (`ALL_56_BACKEND_TESTS: PASSED`).

## Log Eksekusi Sebelumnya

- **`R-066`**: Header tanpa kode proyek, kartu akses link+PIN satu kalimat, modal ringkasan PDF, serta percepatan buka portal klien 1 round-trip + cache `sessionStorage` (`ALL_55_BACKEND_TESTS: PASSED`).

- **`R-066` (Header Bersih Tanpa Kode Proyek, Akses Link+PIN Satu Kalimat, Modal Ringkasan PDF + Versi/Update, & Percepatan Portal Klien)**:
  - **Header Pengembang & Klien Berbasis Nama Klien/Brand (`index.html`, `assets/js/dev-workspace.js`, `assets/js/client-portal.js`, `assets/js/ui-utils.js`)**: Menyembunyikan `#dev-hdr-project-pill` sebelum pengembang memilih proyek; saat proyek aktif dipilih atau dibuka klien, header menampilkan `KLIEN: <Nama Brand / Klien>` alih-alih kode `PRJ-...`; menambahkan tampilan tagline studio `#hdr-agency-tagline` pada header mode klien; serta menghapus tombol `Buka Portal` / `Ganti Proyek` dari header mode klien.
  - **Tampilan Tautan Privat, PIN Acak, & Kalimat Siap Kirim (`index.html`, `assets/js/dev-workspace.js`)**: Menyajikan `#adm-client-access-card` di Tab 2 agar pengembang dapat melihat & menyalin tautan privat (`#adm-portal-link-display`), PIN acak (`#adm-generated-pin-display`), serta kalimat lengkap akses portal+PIN (`#adm-access-one-liner`) lengkap dengan tombol **Salin Kalimat** dan **Kirim via WhatsApp**.
  - **Modal Lihat Ringkasan + Unduh PDF + Versi & Tanggal Update (`index.html`, `assets/js/ui-utils.js`, `assets/js/client-portal.js`, `assets/js/dev-workspace.js`, `assets/styles.css`)**: Mengubah tombol ringkasan di Mode Klien dan Mode Pengembang menjadi **Lihat Ringkasan** (`#project-summary-modal`) yang menampilkan versi aplikasi/sinkronisasi, tanggal update progres terakhir (`computeLatestProgressDate`), pratinjau ringkasan HTML, tombol **Unduh PDF** (`body.printing-summary`), dan unduh `.html`.
  - **Percepatan Pembukaan Mode Klien (`backend/agency-hub-backend.gs`, `assets/js/api.js`, `assets/js/client-portal.js`, `index.html`, `tests/backend.test.js`)**: Menggabungkan payload portal langsung dalam respons `verifyClientPin` (`includePortal: true`) agar buka portal hanya 1 kali request jaringan, menambahkan cache cepat `sessionStorage` (*stale-while-revalidate*) untuk sesi klien dan metadata (`client_name` pada `getPortalMeta`), serta menambah `preconnect` ke `script.google.com` (`ALL_55_BACKEND_TESTS: PASSED`).

## Log Eksekusi Sebelumnya

- **`R-065`**: Header pengembang serba-ikon, toggle bahasa tunggal `ID <-> EN`, upload multi-format 100 MB, hapus proyek, Invoice Builder termin + saldo, serta paritas penuh `i18n` (`ALL_54_BACKEND_TESTS: PASSED`).

- **`R-065` (Audit UI Mobile & Header Serba-Ikon, Upload Multi-Format 100 MB, Termin Invoice & Ringkasan Saldo, Hapus Proyek, & Translasi Penuh `ID <-> EN`)**:
  - **Header Klien, Header Dev Ikon-Saja, Toggle Bahasa Bergantian, & 7 Tab Ringkas (`index.html`, `assets/styles.css`, `assets/js/i18n.js`)**: Menambahkan lencana `Mode Klien` (`.client-mode-pill`) pada header Stage 0 dan Portal Klien; mengubah tombol aksi header pengembang (`#btn-dev-preview-client`, `#btn-dev-refresh`, `#btn-dev-logout`) menjadi ikon SVG tanpa teks (`.btn-icon-only`); mengganti sakelar `ID | EN` menjadi satu tombol toggle bergantian (`[data-toggle-lang="1"]`); serta menyederhanakan 7 tab Workspace Pengembang (`1. Permintaan` s.d. `7. Pengaturan`) agar ringkas di desktop dan mobile.
  - **Kartu Detail Tambahan, Footer Klien Hati Merah, & Kertas Bergaris Permanen (`index.html`, `assets/styles.css`, `assets/js/app.js`)**: Menghapus deskripsi & lencana pada `#intake-extra-details` sehingga hanya tampil judul *Ingin Melengkapi Detail Proyek? (Opsional)* beserta klip tariknya; menghapus teks nama agensi di footer klien dan mengubah tautan menjadi `sigitadi.id` ke `https://sigitadi.id/` lengkap ikon hati merah berdetak `#DC2626` (`.heart-beat-icon`); serta menghapus pemilih pola kertas (`Bergaris`/`Titik`/`Polos`) dengan garis buku tulis biru permanen secara default.
  - **Upload Multi-Format (Video, Audio, Gambar, PDF, Dokumen) Maks. 100 MB (`backend/agency-hub-backend.gs`, `assets/js/api.js`, `assets/js/ui-utils.js`, `assets/js/intake.js`, `assets/js/client-portal.js`, `assets/js/dev-workspace.js`, `index.html`)**: Menghapus atribut pembatas `accept` pada input berkas, mengizinkan video/audio/gambar/PDF/dokumen standar sambil tetap memblokir skrip/HTML berbahaya & memvalidasi magic bytes PNG/JPG/WEBP/PDF, dan menaikkan default & batas pengaturan `MAX_UPLOAD_MB` menjadi `100` MB per berkas.
  - **Manajemen Proyek Lengkap & Invoice Builder Termin (`backend/agency-hub-backend.gs`, `assets/js/api.js`, `assets/js/dev-workspace.js`, `assets/js/config.js`, `index.html`)**: Menambahkan `adminDeleteProject` (`#btn-delete-project`) melengkapi Edit & Arsip Proyek; mengganti tombol Tahap 1/2 menjadi **Isian Cepat Termin Pembayaran** (`#inv-preset-term-select` + `#btn-apply-inv-term`: DP 50%, Progres 30%, Pelunasan Sisa, Penuh 100%); menghapus harga bawaan di chip item cepat; serta menampilkan bar **Harga Total Disepakati / Sudah Dibayar / Tersisa Belum Dibayar** (`#inv-project-balance-bar`) otomatis sesuai proyek terpilih.
  - **Translasi Penuh `ID <-> EN` & Pengujian Backend (`index.html`, `assets/js/i18n.js`, `assets/js/client-portal.js`, `tests/backend.test.js`)**: Melengkapi `data-i18n*` untuk seluruh 538 teks/placeholder/aria/title antarmuka dengan paritas penuh kamus ID & EN serta menambah uji otomatis #53 (`video/mp4`, `audio/mpeg`, `MAX_UPLOAD_MB: 100`) dan #54 (`adminDeleteProject`).

## Log Eksekusi Sebelumnya

- **`R-064`**: Bahasa template paket ramah klien tanpa harga, hapus AryaStore, layanan kustom & promosi template, klip tarik, serta footer hati berdetak.

- **`R-063`**: Penghapusan harga Stage 0 & kartu detail tambahan (`cccf2a9`).

- **`R-062`**: 6 Peningkatan Produktivitas Studio, Ornamen Pola Kertas & Lipatan, serta 4 Blueprint Layanan Termasuk `ECOMMERCE_ARYASTORE` (`00db0eb`).
- **`R-061`**: Palet hangat Kraft `.dev-theme`, ornamen klip & note bertape, serta Invoice Builder multi-item & keterangan (`1a4e3eb`).
- **`R-060`**: Penyelarasan penuh tema `https://glossary.sigitadi.id/` (`7cbb102`).
- **`R-059`**: Migrasi awal sistem visual ke Field Notes memo-book system (`6c668b8`).
- **`R-058`**: Ikon status header (`.sync-icon-badge`), pengalih bahasa penuh `ID`/`EN` (`assets/js/i18n.js`), penyederhanaan UX anti-fatigue klien & pengembang, serta tema awal `.dev-theme` (`d56891a`).

- **`R-057`**: Audit bahasa ID/EN ramah pengguna & penyempurnaan layout responsif mobile/tablet/desktop/cetak (`9f5c315`).

- **`R-056`** (`c06ebd3`): Smart Auto-Sync berbasis `CacheService` `sync_version`, endpoint `adminGetSyncStatus` & `getPortalSyncStatus`, trigger opsional `onSheetEditBumpSync_`, polling aman di `dev-workspace.js` & `client-portal.js` (`#portal-sync-banner`), mock `storage` sync, serta tes ke-49 (`ALL_49_BACKEND_TESTS: PASSED`).
- **`R-055`** (`d51cbc9`): input email pengembang di setup awal & Tab 7 (1-5 email) + status Inbox + `replyTo` prospek (`ALL_48_BACKEND_TESTS: PASSED`).
- **`R-053` & `R-054`** (`76ed809`): sembunyikan link Portal Pengembang di halaman klien/Stage 0 & isian dinamis link/ID Google Sheets & Drive.
- **`R-001` s.d. `R-052`** (`8692999`, `14b62ec`): hardening keamanan, integritas backend, redesign `DESIGN.md`, serta workflow GitHub Pages.
