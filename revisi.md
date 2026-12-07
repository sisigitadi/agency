# revisi.md: Status Revisi & Catatan Pelaksanaan

**Status Saat Ini:** **Tidak ada revisi tertunda.**

Seluruh item revisi hingga **`R-056`** sudah diterapkan, diverifikasi (`ALL_49_BACKEND_TESTS: PASSED`, `MOCK_SYNC_SMOKE: PASSED`, `node --check`, DOM ID check, dan pengecekan bebas em dash), dan disinkronkan ke Zona Bawah [prd.md](prd.md) serta [CHANGELOG.md](CHANGELOG.md).

---

## Ringkasan Log Eksekusi Terbaru (`R-056`)

- **`R-056` (Smart Auto-Sync Berbasis `sync_version` & Auto-Refresh Aman di Latar Belakang)**:
  - **Backend GAS (`backend/agency-hub-backend.gs`)**: Menambahkan helper `getSyncVersion_(scopeKey)` & `bumpSyncVersion_(projectIdOpt)` berbasis `CacheService.getScriptCache()` (TTL 21.600 detik), memanggil `bumpSyncVersion_()` di akhir setiap operasi tulis Stage 0, Portal Klien, dan Admin, menyertakan `sync_version` pada `adminGetOverview` dan `getPortalState`, menambahkan endpoint ringan `adminGetSyncStatus` dan `getPortalSyncStatus` (bebas baca Sheet, mengembalikan `AUTH_EXPIRED` jika token habis), serta menambahkan `onSheetEditBumpSync_(e)` dan menu `Aktifkan Trigger Auto-Sync Edit Sheet`.
  - **Mock API (`assets/js/api.js`)**: Menambahkan dukungan `sync_version`, `adminGetSyncStatus`, `getPortalSyncStatus`, kenaikan versi pada mutasi `localStorage`, serta event `storage` antar-tab (`agencyhub:mock-storage-sync`).
  - **Workspace Pengembang (`assets/js/dev-workspace.js`)**: Menjalankan polling 15 detik (saat tab visible) dan event `visibilitychange`/`focus` (cooldown 5 detik) selama mode pengembang aktif, me-refresh overview secara senyap (`preserveForms: true, silent: true`), menampilkan toast ringkas saat ada antrean baru, dan membersihkan timer saat keluar atau sesi berakhir.
  - **Portal Klien (`assets/js/client-portal.js` & `index.html`)**: Menjalankan polling 20 detik + `visibilitychange`/`focus` selama sesi portal klien aktif (non-pratinjau), memperbarui state portal sambil menjaga draf `sessionStorage` dan kanvas, atau menunda refresh dan menampilkan `#portal-sync-banner` dengan tombol **Muat Pembaruan** saat klien aktif mengetik/menggambar.
  - **Tes & Dokumentasi**: Menambahkan tes regresi ke-49 di `tests/backend.test.js` dan memperbarui `prd.md` serta `CHANGELOG.md`.

---

## Log Eksekusi Sebelumnya

- **`R-055`** (`d51cbc9`): input email pengembang di setup awal & Tab 7 (1-5 email) + status Inbox + `replyTo` prospek (`ALL_48_BACKEND_TESTS: PASSED`).
- **`R-053` & `R-054`** (`76ed809`): sembunyikan link Portal Pengembang di halaman klien/Stage 0 & isian dinamis link/ID Google Sheets & Drive.
- **`R-001` s.d. `R-052`** (`8692999`, `14b62ec`): hardening keamanan, integritas backend, redesign `DESIGN.md`, serta workflow GitHub Pages.
