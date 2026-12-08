# revisi.md: Status Revisi & Catatan Pelaksanaan

**Status Saat Ini:** **Tidak ada revisi tertunda.**

Seluruh item revisi hingga **`R-063`** sudah diterapkan, diverifikasi (`ALL_52_BACKEND_TESTS: PASSED`, `node --check`, DOM ID check, label `for` check, CSS brace check, pemeriksaan kunci i18n `ID`/`EN`, dan pengecekan bebas em dash), dan disinkronkan ke Zona Bawah [prd.md](prd.md) serta [CHANGELOG.md](CHANGELOG.md).

---

## Ringkasan Log Eksekusi Terbaru (`R-063`)

- **`R-063` (Tanpa Harga di Permintaan Proyek Baru & Ornamen Menonjol Detail Tambahan Klien)**:
  - **Tanpa Harga pada Stage 0 (`backend/agency-hub-backend.gs`, `assets/js/api.js`, `assets/js/intake.js`, `index.html`, `assets/js/i18n.js`)**: Menghapus `default_price` dari respons `getRequestConfig`, opsi `<select id="req-blueprint-id">`, petunjuk `#req-blueprint-hint`, teks `#intake-ticket-summary`, serta menghapus pilihan rentang harga `#req-budget-range` agar penawaran harga resmi diberikan setelah studio menerima detail pekerjaan lengkap (terjaga oleh asersi regresi di `tests/backend.test.js`).
  - **Sorotan Detail Tambahan (`index.html`, `assets/styles.css`, `assets/js/i18n.js`)**: Menambahkan kelas `.details-card-featured` pada `#intake-extra-details` lengkap dengan strip selotip washi, bingkai putus aksen terracotta (`2px dashed var(--accent-ink)`), lencana stempel `OPSIONAL | BISA DIBUKA`, teks ajakan yang jelas, dan tombol indikator taktil `Buka Detail +` / `Tutup -`.

---

## Log Eksekusi Sebelumnya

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
