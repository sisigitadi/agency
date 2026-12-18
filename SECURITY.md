# Kebijakan & Arsitektur Keamanan (`v2.0.0`)

## 1. Kontrol Keamanan Utama

- **Autentikasi Pengembang**:
  - Password admin (minimal 10 karakter, maksimal 128 karakter, menolak pola lemah) di-hash memakai salt acak 16-byte + SHA-256 iteratif (2.000 iterasi) dan disimpan hanya di `PropertiesService.getScriptProperties()`.
  - Token sesi acak 256-bit disimpan sebagai hash di `CacheService.getScriptCache()` (sliding TTL 1.800 detik, batas absolut 14.400 detik) dan di `sessionStorage` pada sisi browser (`DEV_SESSION_PINS_KEY` dan `DEV_SESSION_MAGIC_KEY` dibersihkan menyeluruh saat logout, sesi berakhir, atau hapus proyek).
  - Lockout otomatis aktif selama 900 detik setelah 5 kali percobaan gagal dalam jendela 15 menit; validasi batas panjang kredensial dijalankan sebelum mengunci `ScriptLock` atau melakukan hashing untuk mencegah CPU/lock DoS (`SEC-03`).
- **Akses Publik & Portal Klien**:
  - Tautan klien (`?<slug-nama-klien-brand>` atau `?p=<access_token>`) dan tautan undangan (`?invite=<invite_token>&pin=<invite_pin>`) memakai token acak 128-bit atau slug kanonik yang dibandingkan secara *constant-time*; ID sekuensial (`PRJ-...`, `INVREQ-...`) ditolak pada endpoint publik. Parameter `?pin=` dan `?k=` langsung dihapus dari address bar browser saat aplikasi dimuat melalui `history.replaceState` (`SEC-14`).
  - Verifikasi undangan menerbitkan `inviteSessionToken` (kunci cache di-hash SHA-256 di `CacheService`) dan dilindungi lockout 5x gagal/15 menit per undangan (`lock_inv_<invite_code>`) secara konsisten di `getRequestConfig`, endpoint lampiran, maupun `submitProjectRequest` (`SEC-01`).
  - PIN klien wajib (6 hingga 32 karakter, disimpan sebagai hash `PEP1:` dengan server-side `PIN_PEPPER` di `ScriptProperties` + salt + SHA-256 iteratif, kompatibel mundur untuk proyek lama), diverifikasi via `POST verifyClientPin`, dan dilindungi lockout 5x gagal/15 menit berdasarkan ID proyek kanonik (`lock_prj_<project_id>`). Hal yang sama berlaku untuk lockout magic link (`lock_magic_<project_id>`), sementara sesi magic link yang dicabut langsung dihapus dari `CacheService` agar tidak hidup kembali saat restore (`SEC-05`, `SEC-12`, `SEC-16`).
- **Kerahasiaan Secret & Privasi Google Drive**:
  - `TELEGRAM_BOT_TOKEN`, `PIN_PEPPER`, dan hash `PUBLIC_REQUEST_PASSCODE` disimpan di `ScriptProperties` dan tidak pernah dikirim ke browser. Sesi intake passcode (`int_sess_`) diikat ke versi hash passcode sehingga rotasi passcode langsung mencabut sesi lama (`SEC-12`).
  - Seluruh unggahan file Stage 0, aset klien, bukti transfer, dan tanda tangan berukuran besar disimpan di Google Drive dengan izin `DriveApp.Access.PRIVATE`.
  - Lampiran sementara Stage 0 (`req_att_<fileId>`) pada mode publik terbuka diikat dengan token kepemilikan per unggahan (`upload_owner_token` / `PUBTOK:...`), dibatasi rate limit unggahan, dan kunci sementara langsung dihapus dari `CacheService` begitu `submitProjectRequest` berhasil mengikat file ke lead (`SEC-04`, `SEC-06`).
  - Dokumen PDF yang dicabut ke `private` atau dihapus bersama proyek langsung membersihkan explicit Google Drive viewers (`removeViewer`), mencabut berbagi, dan memindahkan file ke sampah Drive; metadata `generated_documents` di portal klien difilter sisi server agar URL dokumen privat dan `verify_hash` tidak dikirim ke klien (`SEC-02`, `SEC-07`, `SEC-13`).
- **Sanitasi & Validasi Input**:
  - Seluruh payload non-ping dikirim via `POST` (`text/plain;charset=utf-8`), tanpa kredensial/PIN tertinggal di URL query atau header `Referer` (`<meta name="referrer" content="no-referrer">` + meta CSP di frontend).
  - Sanitasi URL ketat (`https:`/`http:` melalui `sanitizeHttpUrl` pada `drive_url` dan `client_docs_root_url` di backend maupun frontend), pembersihan HTML multi-pass sebelum konversi PDF Drive, pencegahan formula/CSV injection pada sel Google Sheets, validasi magic bytes upload sebelum decode Base64 penuh, batas ukuran unggahan maksimum `15 MB` (`MAX_UPLOAD_MB = 15`), throttling Stage 0 (dengan pengecualian throttle global untuk undangan privat terverifikasi) serta `verifyDocument` / `getPortalMeta` miss, guard mode arsip (`is_archived`) dan `active_pages` (`data`, `revisi`, `invoice`, blok `kickoff`/`invoice` di `saveSubmission`), serta pengikatan endpoint backend ke `DEFAULT_PORTAL_API_URL` produksi (`SEC-08`, `SEC-10`, `SEC-11`, `SEC-14`, `SEC-17`, `SEC-18`, `SEC-19`).

## 2. Demo Publik Terisolasi (`?demo=1`)

- Demo publik di `https://agency.sigitadi.id/?demo=1` memakai data contoh fiktif dan **tidak pernah** menghubungi backend Apps Script, database, email, atau WhatsApp. Gerbang `agency-demo-gate` di awal `index.html` memblokir `window.fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `WebSocket`, dan `EventSource` sebelum modul aplikasi dimuat, menonaktifkan manifest, service worker, dan preconnect ke `script.google.com`, lalu memuat modul portal asli beserta `assets/js/demo-guide.js` dengan `DEFAULT_PORTAL_API_URL = ''`, `ROOT_DRIVE_FOLDER_ID = ''`, `LOCAL_API_URL_KEY = 'agency_hub_demo_gas_url_v1'`, prefix `sessionStorage` terpisah (`agency_hub_demo_*`), serta API dipaksa ke MockDB lokal berdata fiktif (`SEC-10`).
- Perubahan demo hanya disimpan di `localStorage` peramban pengunjung pada kunci khusus `agency_hub_demo_db_v1` (riwayat undo di `agency_hub_demo_undo_v1`); mengatur ulang demo menghapusnya tanpa menyentuh kunci portal asli.
- Isolasi ini dibuktikan otomatis oleh `tests/demo.test.js` (`14` kasus uji yang dijalankan CI via `tests/backend.test.js`): memverifikasi gerbang blokir jaringan, pemisahan config/DB demo, bilah panduan & undo bisnis, serta larangan kontak backend/data asli.

## 3. Pelaporan Kerentanan

Jangan membuka issue publik untuk celah keamanan yang masih aktif. Silakan hubungi pengelola repositori secara langsung melalui kontak resmi di profil GitHub `https://github.com/sisigitadi` dengan rincian langkah reproduksi dan dampaknya.
