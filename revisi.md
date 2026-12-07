# revisi.md: Status Revisi & Catatan Pelaksanaan

**Status Saat Ini:** **Tidak ada revisi tertunda.**

Seluruh **52 item revisi (`R-001` s.d. `R-052`)** beserta keputusan pengguna pada Fase 2 telah diterapkan pada Paket A sampai Paket E, diverifikasi keamanan dan fungsionalitasnya (`ALL_46_BACKEND_TESTS: PASSED`, `node --check`, Playwright E2E `375px`/`768px`/`1440px` tanpa error dan tanpa overflow, serta `contrast-check.py` lulus WCAG AA), dan Zona Bawah [prd.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/prd.md) telah disinkronkan ke versi `2.0.0`.

---

## Ringkasan Log Eksekusi Fase 2 (2026-12-07)

- **Keamanan & Autentikasi (`R-001` s.d. `R-003`, `R-007` s.d. `R-010`, `R-027` s.d. `R-030`)**:
  - PIN bawaan `'202699'` dihapus total; setup password admin awal (min. 10 karakter) disimpan sebagai hash salt + SHA-256 iteratif (2.000 iterasi) di `ScriptProperties`.
  - Token sesi (`adminToken`, `clientToken`, `intakeToken`) dikelola sebagai hash di `CacheService` dengan lockout 5 kali gagal dalam 15 menit (kunci 900 detik) dan menu darurat `onOpen()` di Spreadsheet (`Reset Lockout Login Admin` dan `Reset Password Admin`).
  - Akses publik memakai token acak (`?p=<access_token>`, `?invite=<invite_token>`), tautan lama `?project=PRJ-...` ditolak dengan modal lookup, PIN klien wajib via `POST`, dan secret (`TELEGRAM_BOT_TOKEN`, `PUBLIC_REQUEST_PASSCODE`) disembunyikan dari browser dan sheet.
  - Sanitasi URL (`https:`/`http:` saja), sanitasi formula sheet (`'`), sanitasi email/Telegram, validasi magic bytes upload, throttle submit Stage 0, dan penyimpanan draf di `sessionStorage` selesai diterapkan.
- **Penyesuaian Keputusan 5 (`R-011`, `R-016`, `R-009`)**:
  - Seluruh berkas unggahan Drive memakai `DriveApp.Access.PRIVATE` (tanpa `ANYONE_WITH_LINK`).
  - Tanda tangan dengan payload JSON `<= 40.000` karakter tetap disimpan sebagai data URL inline di sel (frontend otomatis memperkecil kanvas `<= 38KB`); bila lebih besar, tanda tangan dipindah ke folder Drive privat `04_Signatures` dan portal menampilkan chip status tersimpan (`signatureStoredInDrive: true`) beserta opsi tanda tangan ulang tanpa pernah menggambar URL remote ke `<canvas>`.
  - Portal klien dan Stage 0 tidak mengekspos tautan atau thumbnail Drive privat untuk lampiran, aset klien, maupun bukti bayar (hanya menampilkan nama berkas, waktu, dan status).
- **Integritas Backend, Frontend & Mock (`R-004` s.d. `R-006`, `R-012` s.d. `R-020`, `R-031` s.d. `R-040`, `R-048` s.d. `R-050`)**:
  - Seluruh pembacaan Google Sheets beralih ke `getValues()` bertipe + pemetaan header dinamis + `withScriptLock_` yang memisahkan I/O eksternal dari lock + `SpreadsheetApp.flush()`.
  - `mockApiHandler` (`agency_hub_mock_db_v2`) dan suite `tests/backend.test.js` (46 tes) menyamai penuh kontrak backend `v2.0.0`.
  - Perbaikan `loadPortal` (`R-006`), mutual button lock, `AbortController` timeout 25 detik, pemeliharaan `brief_notes` dan `uat_design`, serta perlindungan penghapusan blueprint (**Keputusan 4**: 3 blueprint bawaan dilindungi dan penghapusan ditolak bila blueprint masih dipakai proyek aktif) selesai diterapkan.
- **UI/UX, Aksesibilitas & Sistem Desain Baru (`R-021` s.d. `R-026`, `R-041` s.d. `R-047`, `R-051`, `R-052`)**:
  - Sistem desain [DESIGN.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/DESIGN.md) (terracotta + krem kertas + tinta gelap, `Fraunces` + `Plus Jakarta Sans`, radius sedang), aset logo `assets/img/logo-192.png` & `logo-512.png`, nama studio dinamis, serta 3 template ilustrasi SVG garis (`tpl-illus-empty`, `tpl-illus-success`, `tpl-illus-error`) selesai diterapkan.
  - Perbaikan `:focus-visible`, navigasi mobile responsif tanpa sticky header 220px, tombol footer `"Portal Pengembang"` pengganti 9x klik, mode tanda tangan ketik keyboard, modal konfirmasi/salin aksesibel pengganti `confirm`/`prompt`, isolasi cetak `afterprint`, validasi inline, state loading/empty/error, dan pembersihan copy/komentar selesai diterapkan.

---

Jika ada permintaan perbaikan atau fitur baru berikutnya, tuangkan rencana perubahannya di berkas ini lalu tunggu konfirmasi **"OKE TERAPKAN"** sebelum menyunting kode sumber.
