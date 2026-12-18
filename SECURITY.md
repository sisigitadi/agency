# Kebijakan & Arsitektur Keamanan (`v2.0.0`)

## 1. Kontrol Keamanan Utama

- **Autentikasi Pengembang**:
  - Password admin (minimal 10 karakter, menolak pola lemah) di-hash memakai salt acak 16-byte + SHA-256 iteratif (2.000 iterasi) dan disimpan hanya di `PropertiesService.getScriptProperties()`.
  - Token sesi acak 256-bit disimpan sebagai hash di `CacheService.getScriptCache()` (sliding TTL 1.800 detik, batas absolut 14.400 detik) dan di `sessionStorage` pada sisi browser.
  - Lockout otomatis aktif selama 900 detik setelah 5 kali percobaan gagal dalam jendela 15 menit.
- **Akses Publik & Portal Klien**:
  - Tautan klien (`?<slug-nama-klien-brand>` atau `?p=<access_token>`) dan tautan undangan (`?invite=<invite_token>&pin=<invite_pin>`) memakai token acak 128-bit atau slug kanonik yang dibandingkan secara *constant-time*; ID sekuensial (`PRJ-...`, `INVREQ-...`) ditolak pada endpoint publik.
  - Verifikasi undangan menerbitkan `inviteSessionToken` (berlaku terbatas di `CacheService`) dan dilindungi lockout 5x gagal/15 menit per undangan (`lock_inv_<invite_code>`).
  - PIN klien wajib (minimal 6 karakter, disimpan dalam bentuk hash + salt), diverifikasi via `POST verifyClientPin`, dan dilindungi lockout 5x gagal/15 menit berdasarkan ID proyek kanonik (`lock_prj_<project_id>`) agar variasi kapitalisasi slug/alias tidak dapat melewati batas percobaan (`QA-01`).
- **Kerahasiaan Secret & Privasi Google Drive**:
  - `TELEGRAM_BOT_TOKEN` dan hash `PUBLIC_REQUEST_PASSCODE` disimpan di `ScriptProperties` dan tidak pernah dikirim ke browser.
  - Seluruh unggahan file Stage 0, aset klien, bukti transfer, dan tanda tangan berukuran besar disimpan di Google Drive dengan izin `DriveApp.Access.PRIVATE`.
  - Lampiran sementara Stage 0 (`req_att_<fileId>`) pada mode publik terbuka diikat dengan token kepemilikan per unggahan (`upload_owner_token` / `PUBTOK:...`) sehingga pemanggilan ubah atau hapus oleh pihak lain ditolak dengan `FORBIDDEN` (`QA-06`).
- **Sanitasi & Validasi Input**:
  - Seluruh payload non-ping dikirim via `POST` (`text/plain;charset=utf-8`), tanpa kredensial/PIN di URL query (kecuali tautan undangan privat ber-PIN sekali pakai yang langsung ditukar ke `inviteSessionToken`).
  - Sanitasi URL ketat (`https:`/`http:` atau data URL PNG/JPEG/WEBP khusus kanvas tanda tangan), pencegahan formula/CSV injection pada sel Google Sheets, validasi magic bytes upload sebelum decode Base64 penuh, batas ukuran unggahan maksimum `15 MB` (`MAX_UPLOAD_MB = 15`) di frontend dan backend, pembatas ukuran sel (`< 48.000` karakter), throttling submit Stage 0, serta guard mode arsip (`is_archived`) dan halaman aktif (`active_pages`) pada operasi tulis portal klien (`uploadClientAsset`, `confirmClientPriceAgreement`, `saveSubmission`, `submitInvoicePayment`).

## 2. Demo Publik Terisolasi (`?demo=1`)

- Demo publik di `https://agency.sigitadi.id/?demo=1` memakai data contoh fiktif dan **tidak pernah** menghubungi backend Apps Script, database, email, atau WhatsApp. Gerbang `agency-demo-gate` di awal `index.html` memblokir `window.fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `WebSocket`, dan `EventSource` sebelum modul aplikasi dimuat, menonaktifkan manifest, service worker, dan preconnect ke `script.google.com`, lalu memuat modul portal asli beserta `assets/js/demo-guide.js` dengan `DEFAULT_PORTAL_API_URL = ''`, `ROOT_DRIVE_FOLDER_ID = ''`, serta API dipaksa ke MockDB lokal berdata fiktif.
- Perubahan demo hanya disimpan di `localStorage` peramban pengunjung pada kunci khusus `agency_hub_demo_db_v1` (riwayat undo di `agency_hub_demo_undo_v1`); mengatur ulang demo menghapusnya tanpa menyentuh kunci portal asli.
- Isolasi ini dibuktikan otomatis oleh `tests/demo.test.js` (`14` kasus uji yang dijalankan CI via `tests/backend.test.js`): memverifikasi gerbang blokir jaringan, pemisahan config/DB demo, bilah panduan & undo bisnis, serta larangan kontak backend/data asli.

## 3. Pelaporan Kerentanan

Jangan membuka issue publik untuk celah keamanan yang masih aktif. Silakan hubungi pengelola repositori secara langsung melalui kontak resmi di profil GitHub `https://github.com/sisigitadi` dengan rincian langkah reproduksi dan dampaknya.
