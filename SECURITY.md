# Kebijakan & Arsitektur Keamanan (`v2.0.0`)

## 1. Kontrol Keamanan Utama

- **Autentikasi Pengembang**:
  - Password admin (minimal 10 karakter, menolak pola lemah) di-hash memakai salt acak 16-byte + SHA-256 iteratif (2.000 iterasi) dan disimpan hanya di `PropertiesService.getScriptProperties()`.
  - Token sesi acak 256-bit disimpan sebagai hash di `CacheService.getScriptCache()` (sliding TTL 1.800 detik, batas absolut 14.400 detik) dan di `sessionStorage` pada sisi browser.
  - Lockout otomatis aktif selama 900 detik setelah 5 kali percobaan gagal dalam jendela 15 menit.
- **Akses Publik & Portal Klien**:
  - Tautan klien (`?p=<access_token>`) dan tautan undangan (`?invite=<invite_token>`) memakai token acak 128-bit yang dibandingkan secara *constant-time*; ID sekuensial (`PRJ-...`, `INVREQ-...`) ditolak pada endpoint publik.
  - PIN klien wajib (minimal 6 karakter, disimpan dalam bentuk hash + salt), diverifikasi via `POST verifyClientPin`, dan dilindungi lockout 5x gagal per proyek.
- **Kerahasiaan Secret & Privasi Google Drive**:
  - `TELEGRAM_BOT_TOKEN` dan hash `PUBLIC_REQUEST_PASSCODE` disimpan di `ScriptProperties` dan tidak pernah dikirim ke browser.
  - Seluruh unggahan file Stage 0, aset klien, bukti transfer, dan tanda tangan berukuran besar disimpan di Google Drive dengan izin `DriveApp.Access.PRIVATE`.
- **Sanitasi & Validasi Input**:
  - Seluruh payload non-ping dikirim via `POST` (`text/plain;charset=utf-8`), tanpa kredensial/PIN di URL query.
  - Sanitasi URL ketat (`https:`/`http:` atau data URL PNG/JPEG/WEBP khusus kanvas tanda tangan), pencegahan formula/CSV injection pada sel Google Sheets, validasi magic bytes upload sebelum decode Base64 penuh, serta pembatas ukuran sel (`< 48.000` karakter) dan throttling submit Stage 0.

## 2. Pelaporan Kerentanan

Jangan membuka issue publik untuk celah keamanan yang masih aktif. Silakan hubungi pengelola repositori secara langsung melalui kontak resmi di profil GitHub `https://github.com/sisigitadi` dengan rincian langkah reproduksi dan dampaknya.
