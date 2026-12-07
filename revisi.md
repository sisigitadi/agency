# revisi.md: Status Revisi & Catatan Pelaksanaan

**Status Saat Ini:** **Tidak ada revisi tertunda.**

Seluruh item revisi hingga **`R-054`** sudah diterapkan, diverifikasi (`ALL_47_BACKEND_TESTS: PASSED`, `node --check`, DOM ID check, dan pengecekan bebas em dash), dan disinkronkan ke Zona Bawah [prd.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/prd.md).

---

## Ringkasan Log Eksekusi Terbaru (`R-053` & `R-054`)

- **`R-053` (Hapus Tautan Portal Pengembang di Halaman Klien & Publik)**:
  - Menghapus tombol `<button type="button" class="btn-link" data-open-dev-login="1">Portal Pengembang</button>` dari footer Workspace 0 (`index.html`) dan Workspace 1 (`index.html`), menghapus listener `[data-open-dev-login]` di `assets/js/app.js`, serta memperbarui dokumentasi agar masuk ke Workspace Pengembang dilakukan khusus melalui `?admin=1`.
- **`R-054` (Isian Link/ID Google Sheets & Google Drive Dinamis)**:
  - Menambahkan `DEFAULT_SPREADSHEET_ID` (`1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk`), `DEFAULT_SPREADSHEET_URL`, `extractGoogleResourceId_`, `getPortalSpreadsheet_()`, `initializePortalSpreadsheet_()`, serta item menu `Reset Target Spreadsheet ke Sheet Aktif` di `backend/agency-hub-backend.gs`.
  - Menambahkan input `#adm-spreadsheet-url` dan tombol `#adm-settings-open-sheet-link` di Tab 7 Pengaturan (`index.html`, `assets/js/dev-workspace.js`) yang menerima link penuh maupun ID Google Sheets/Google Drive tanpa coding ulang.
  - Menyelaraskan mock `api.js` dan menambah kasus uji ke-47 di `tests/backend.test.js`.

## Log Eksekusi Sebelumnya (Fase 2 `v2.0.0`)

Seluruh **52 item revisi (`R-001` s.d. `R-052`)** beserta keputusan pengguna pada Fase 2 telah diterapkan pada Paket A sampai Paket E (commit `8692999` dan `14b62ec`).
