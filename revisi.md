# revisi.md: Status Revisi & Catatan Pelaksanaan

**Status Saat Ini:** **Tidak ada revisi tertunda.**

Seluruh item revisi hingga **`R-064`** sudah diterapkan, diverifikasi (`ALL_52_BACKEND_TESTS: PASSED`, `node --check`, DOM ID check, label `for` check, CSS brace check, pemeriksaan kunci i18n `ID`/`EN`, dan pengecekan bebas em dash), dan disinkronkan ke Zona Bawah [prd.md](prd.md) serta [CHANGELOG.md](CHANGELOG.md).

---

## Ringkasan Log Eksekusi Terbaru (`R-064`)

- **`R-064` (Revisi Bahasa Template Tanpa Harga, Layanan Kustom + Promosi ke Template, Klip Tarik Ringkas, & Footer Klien)**:
  - **Template Paket Ramah Klien, Tanpa Harga, & Tanpa Teks AryaStore (`assets/js/config.js`, `backend/agency-hub-backend.gs`, `assets/js/api.js`, `assets/js/dev-workspace.js`)**: Menyederhanakan kalimat seluruh 7 template ke bahasa awam yang mudah dipahami calon klien, mengganti seluruh `default_price` / fallback template menjadi `'Ditentukan Setelah Discovery Brief'`, serta menghapus penyebutan AryaStore (`ECOMMERCE_ARYASTORE` menjadi `ECOMMERCE_STORE`, plus pembersihan otomatis cache mock lama).
  - **Tanpa Biaya & Tanpa Estimasi Waktu di Form Permintaan Baru (`backend/agency-hub-backend.gs`, `assets/js/api.js`, `assets/js/intake.js`, `tests/backend.test.js`)**: Menghapus `default_price` dan `default_timeline` dari `getRequestConfig` serta menampilkan catatan bahwa rincian biaya dan waktu disiapkan setelah *discovery brief*.
  - **Pilihan Layanan Kustom & Opsi Jadikan Template (`index.html`, `assets/js/intake.js`, `assets/js/dev-workspace.js`, `assets/js/i18n.js`)**: Menambahkan kolom `#req-custom-service-wrap` saat memilih `CUSTOM_BLANK` (*Lainnya / Kebutuhan Khusus*) di form klien, serta menyediakan tombol `#btn-lead-save-as-template` (Modal Detail Lead), opsi `#conv-save-as-template` (Modal Konversi Proyek), dan `#btn-project-to-template` (Tab 2) di Workspace Pengembang.
  - **Klip Kertas Tarik & Teks Ringkas pada Kartu Detail Tambahan (`index.html`, `assets/styles.css`, `assets/js/i18n.js`)**: Mempersingkat teks ajakan `#intake-extra-details` dan menambahkan ornamen klip kawat (`.clip-pull-wire`) + efek tarik lembar ke bawah (`pullClipSheetDown`).
  - **Footer Mode Klien (`index.html`, `assets/styles.css`)**: Menambahkan kredit `Created with` + ikon SVG hati berdetak (`.heart-beat-icon` / `@keyframes heartBeat`) `- https://sigitadi.id/<sup>&copy;</sup> 2026` di footer tampilan klien.

---

## Log Eksekusi Sebelumnya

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
