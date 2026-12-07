# revisi.md: Status Revisi & Catatan Pelaksanaan

**Status Saat Ini:** **Tidak ada revisi tertunda.**

Seluruh item revisi hingga **`R-055`** sudah diterapkan, diverifikasi (`ALL_48_BACKEND_TESTS: PASSED`, `node --check`, DOM ID check, dan pengecekan bebas em dash), dan disinkronkan ke Zona Bawah [prd.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/prd.md).

---

## Ringkasan Log Eksekusi Terbaru (`R-055`)

- **`R-055` (Input Email Pengembang Penerima Form Calon Klien)**:
  - Menambahkan input `#setup-admin-email` pada form setup awal (`index.html`, `dev-workspace.js`, `adminSetupPassword` di `backend/agency-hub-backend.gs` & `api.js`).
  - Menambahkan bilah status `#dev-lead-email-notice` dan tombol pintas `#btn-jump-admin-email` di Tab 1 Inbox Permintaan, serta memperbarui `#adm-admin-email` di Tab 7 agar menerima 1 hingga 5 alamat email dipisahkan koma (`normalizeAdminEmailList_`).
  - Menambahkan `replyTo` otomatis ke alamat email prospek (jika valid) pada `sendLeadEmails_`, serta tes regresi ke-48 di `tests/backend.test.js`.

## Log Eksekusi Sebelumnya

- **`R-053` & `R-054`** (commit `76ed809`): penghapusan tombol tautan Portal Pengembang di halaman klien/Stage 0 serta input dinamis link/ID Google Sheets & Drive di Tab 7.
- **`R-001` s.d. `R-052`** (commit `8692999`, `14b62ec`): hardening keamanan, integritas backend, redesign studio kreatif hangat `DESIGN.md`, serta workflow GitHub Pages.
