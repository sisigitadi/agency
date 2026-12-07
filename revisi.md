# revisi.md: Status Revisi & Catatan Pelaksanaan

**Status Saat Ini:** **Tidak ada revisi tertunda.**

Seluruh item revisi hingga **`R-057`** sudah diterapkan, diverifikasi (`ALL_49_BACKEND_TESTS: PASSED`, `node --check`, DOM ID check, label `for` check, CSS brace check, dan pengecekan bebas em dash), dan disinkronkan ke Zona Bawah [prd.md](prd.md) serta [CHANGELOG.md](CHANGELOG.md).

---

## Ringkasan Log Eksekusi Terbaru (`R-057`)

- **`R-057` (Audit Bahasa ID/EN Ramah Pengguna & Penyempurnaan Layout Responsif)**:
  - **Translasi & Bahasa Awam (`assets/js/config.js`, `assets/js/ui-utils.js`, `index.html`, `assets/js/intake.js`, `assets/js/client-portal.js`, `assets/js/dev-workspace.js`, `assets/js/api.js`, `assets/js/app.js`)**: Mengganti istilah teknis dan campuran Inggris-Indonesia (seperti `Brief Awal`, `PIC`, `Deliverables Baseline`, `Staging/Production/Cutover`, `SOW`, `QA/UAT Sign-Off`, `Payload JSON`, serta kode status mentah `NEW`, `VERIFYING`, `PAID`, `DRAFT`, `SUBMIT`, `OPEN`) menjadi istilah bahasa Indonesia yang umum dan mudah dipahami tanpa mengubah kontrak data backend. Menambahkan `translateAssetCategory` dan memperluas `translateStatusLabel` di `ui-utils.js`, serta menyembunyikan tampilan JSON mentah di modal detail kiriman ke dalam `<details>` yang dapat dibuka bila perlu.
  - **Layout Responsif Semua Layar (`assets/styles.css`, `index.html`, `assets/js/dev-workspace.js`)**: Menambahkan kelas responsif `.invoice-head-row`, `.invoice-head-meta`, `.invoice-totals-box`, `.input-action-row`, `.filter-select`, dan `.print-table`; memperbaiki grid `.stepper-wrap` dan `.commercial-meta-grid` (1 kolom di ponsel, 2 di tablet, 4 di desktop); menata ulang `.submit-bar`, `.toast`, `.modal-panel`, dan `.card` di layar sempit (`< 640px`); serta menambahkan `overflow-wrap: anywhere` dan menghapus `min-width` kaku agar tidak terjadi luapan horizontal di layar 320px-375px maupun tablet.

---

## Log Eksekusi Sebelumnya

- **`R-056`** (`c06ebd3`): Smart Auto-Sync berbasis `CacheService` `sync_version`, endpoint `adminGetSyncStatus` & `getPortalSyncStatus`, trigger opsional `onSheetEditBumpSync_`, polling aman di `dev-workspace.js` & `client-portal.js` (`#portal-sync-banner`), mock `storage` sync, serta tes ke-49 (`ALL_49_BACKEND_TESTS: PASSED`).
- **`R-055`** (`d51cbc9`): input email pengembang di setup awal & Tab 7 (1-5 email) + status Inbox + `replyTo` prospek (`ALL_48_BACKEND_TESTS: PASSED`).
- **`R-053` & `R-054`** (`76ed809`): sembunyikan link Portal Pengembang di halaman klien/Stage 0 & isian dinamis link/ID Google Sheets & Drive.
- **`R-001` s.d. `R-052`** (`8692999`, `14b62ec`): hardening keamanan, integritas backend, redesign `DESIGN.md`, serta workflow GitHub Pages.
