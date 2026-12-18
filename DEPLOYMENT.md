# Panduan Deployment & Operasional (`v2.0.0`)

Dokumen ini menjelaskan prosedur lengkap untuk menjalankan backend Google Apps Script (GAS) dan mempublikasikan frontend statis **Agency Hub Portal** ke GitHub Pages (`https://sisigitadi.github.io/agency/`).

---

## 1. Arsitektur Produksi

- **Frontend Statis**: `index.html`, `manifest.webmanifest`, `manifest-dev.webmanifest`, `sw.js`, `CNAME`, serta folder `assets/`, `dev/`, dan `client/` (tanpa build step). Workflow GitHub Actions hanya mempublikasikan berkas statis frontend ke GitHub Pages sehingga `backend/`, `tests/`, `scripts/`, dan dokumen perencanaan internal tidak disajikan sebagai halaman web publik.
- **Backend Serverless**: `backend/agency-hub-backend.gs` dijalankan sebagai Google Apps Script Web App (`Execute as: Me`, `Who has access: Anyone`) yang terhubung ke Google Sheets (9 tab) dan Google Drive privat.
- **Endpoint GAS Aktif**: `DEFAULT_PORTAL_API_URL` pada `assets/js/config.js` sudah mengarah ke URL `/exec` produksi.

---

## 2. Setup & Update Backend Google Apps Script

1. Buka Google Sheet database di dalam folder Google Drive proyek (`ROOT_DRIVE_FOLDER_ID`).
2. Buka **Extensions > Apps Script**, hapus isi editor (`Ctrl+A` -> `Delete`), lalu salin **seluruh** isi `backend/agency-hub-backend.gs` (`11.692` baris). Untuk menghindari tempelan terpotong oleh browser, jalankan `Get-Content -Raw "backend\agency-hub-backend.gs" | Set-Clipboard` di PowerShell, tempel ke editor GAS (`Ctrl+V`), lalu pastikan baris terakhir adalah penutup fungsi `doPost` sebelum menekan `Ctrl+S`. Alternatif otomatis melalui CLI `clasp`: jalankan `bash scripts/deploy-backend.sh` atau `clasp push --force` lalu `clasp create-deployment --deploymentId <DEPLOYMENT_ID>` pada proyek Apps Script terkait (`scriptId`: `1bVU5COMkU44En2162UHMlyraoKSIuMvQYAPIIOqsF3qhuyyHHwsFGSo6`).
   > Catatan: Setiap kali ada pembaruan pada `backend/agency-hub-backend.gs` (revisi aktif `R-113`, internal `BACKEND_REVISION = '2026-12-18-r113'`, aktif di deployment Web App Version `@46` pada ID `AKfycbwGELh4b-uozPebzDgyHUKWYVerxv31VTC7YYxxSUODok2EIS7BWWSg8HxffCADSuwObQ`: penguatan menyeluruh hasil Security Review `SEC-01` s.d. `SEC-21`, lockout PIN undangan & magic link kanonik, pencabutan viewer Drive eksplisit, `PIN_PEPPER`, rate limit upload Stage 0, pembersihan HTML multi-pass PDF, dan pembersihan dokumen saat hapus proyek), perbarui skrip Apps Script via `clasp` atau **Deploy > Manage deployments > Edit > Version: New version > Deploy** agar endpoint `/exec` produksi ikut terbarukan.
3. Jalankan fungsi **`setupAgencyHubDatabase`** satu kali (setujui izin Google Sheets, Drive, `MailApp`, dan `UrlFetchApp`).
   - Proses ini idempoten dan non-destruktif: menambahkan tab/kolom baru di sisi kanan tanpa menghapus data eksisting serta membuat folder Drive `01_Incoming_Requests` dan `02_Active_Projects`.
4. Deploy Web App:
   - **Deploy pertama kali**: **Deploy > New deployment > Web app** (`Execute as: Me`, `Who has access: Anyone`), lalu salin URL `/exec` ke `DEFAULT_PORTAL_API_URL` di `assets/js/config.js`.
   - **Pembaruan berikutnya**: **Deploy > Manage deployments > Edit > Version: New version > Deploy** agar URL `/exec` tetap sama.

---

## 3. Publikasi Frontend ke GitHub Pages (`https://github.com/sisigitadi/agency`)

Repository memakai workflow `.github/workflows/deploy-pages.yml` yang otomatis menjalankan `node tests/backend.test.js`, validasi sintaks JS, dan mempublikasikan artefak statis setiap ada push ke branch `main`.

### Langkah Aktivasi Pertama Kali
1. Pastikan branch `main` sudah di-push ke `https://github.com/sisigitadi/agency` (workflow sudah menyertakan `enablement: true` untuk mencoba mengaktifkan Pages otomatis).
2. Jika diminta aktivasi manual di halaman repository GitHub, buka **Settings > Pages** lalu pada **Build and deployment > Source** pilih **GitHub Actions**.
3. Tunggu workflow **Deploy Agency Hub Portal to GitHub Pages** selesai (hijau).
4. Untuk custom domain `agency.sigitadi.id`: pastikan CNAME record sudah mengarah ke `sisigitadi.github.io`, file `CNAME` ada di root repository (sudah disertakan di `_site/CNAME`), lalu buka **Settings > Pages > Custom domain**, isi `agency.sigitadi.id` dan klik **Save** (aktifkan **Enforce HTTPS** setelah sertifikat SSL siap).
5. Situs akan live di: `https://agency.sigitadi.id/`

---

## 4. Konfigurasi Awal Setelah Live

1. Buka `https://agency.sigitadi.id/?developer` atau `https://agency.sigitadi.id/dev/` (tautan ke Workspace Pengembang tidak ditampilkan di halaman klien maupun halaman permintaan awal).
2. **Opsional (Pasang sebagai PWA Mode Pengembang)**: saat membuka `/?developer`, browser otomatis memuat manifes `manifest-dev.webmanifest` (`Agency Hub Developer` / ikon `DEV </>`) dan mendaftarkan `sw.js`. Klik tombol **Pasang Aplikasi (PWA)** pada dialog login (atau menu browser *Install app* / *Add to Home Screen* di Android/iOS Safari) untuk memasang Mode Pengembang sebagai aplikasi mandiri dengan pintasan langsung ke tab `Permintaan`, `Proyek`, `Progres`, dan `Invoice`.
3. Jika belum pernah diatur, modal login otomatis menampilkan formulir **Atur Password Pengembang** (minimal 10 karakter), kolom opsional **Nama Studio**, dan kolom opsional **Email Pengembang Penerima Form Calon Klien** (dapat diisi 1 sampai 5 alamat email dipisahkan koma).
4. Masuk ke Workspace Pengembang lalu buka **Tab 7. Pengaturan & GAS** untuk melengkapi:
   - Nama Studio, Tagline, dan Nomor WhatsApp resmi.
   - **Link atau ID Google Sheets Database** (`https://docs.google.com/spreadsheets/d/1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk/edit?gid=0#gid=0` sebagai default fallback) dan **Link atau ID Folder Root Google Drive** (keduanya menerima link penuh maupun ID mentah dan otomatis menginisialisasi tab jika berpindah Sheet, tanpa perlu mengubah kode).
   - **Email Pengembang Penerima Form Calon Klien** (`ADMIN_EMAIL`, mendukung 1 hingga 5 email dipisahkan koma; kiriman Stage 0 langsung masuk ke inbox tersebut dengan `replyTo` otomatis ke email prospek), info rekening bank transfer, serta opsional Token Bot Telegram / Passcode Stage 0.
5. Untuk setiap proyek klien, salin tautan berformat `?<slug-nama-klien-brand>` beserta PIN klien secara terpisah (tautan lama `?project=PRJ-...` sudah dinonaktifkan).

---

## 5. Pemulihan Darurat & Rollback

- **Terkunci (Lockout 5x gagal / 15 menit), Lupa Password, atau Salah Target Sheet**: Buka Google Sheet database, lalu klik menu **Agency Hub Portal > Reset Lockout Login Admin**, **Reset Password Admin**, atau **Reset Target Spreadsheet ke Sheet Ini**.
- **Rollback Frontend**: Lakukan `git revert` pada commit terkait lalu push ke `main` agar GitHub Actions mempublikasikan ulang versi sebelumnya.
- **Rollback Backend GAS**: Buka **Deploy > Manage deployments > Edit** dan pilih versi deployment stabil sebelumnya.
