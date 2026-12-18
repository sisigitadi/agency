# Deploy Backend via clasp (tanpa copas Apps Script)

Backend Agency Hub (`backend/agency-hub-backend.gs`, script terikat ke Google
Sheet database) bisa di-push dan di-redeploy dari terminal memakai
[clasp](https://github.com/google/clasp), CLI resmi Google. URL `/exec`
produksi tetap sama karena deployment yang sama yang diperbarui, bukan
deployment baru.

- Script ID: `1bVU5COMkU44En2162UHMlyraoKSIuMvQYAPIIOqsF3qhuyyHHwsFGSo6`
  (sudah terpasang di `backend/.clasp.json`)
- Deployment ID produksi: `AKfycbwGELh4b-uozPebzDgyHUKWYVerxv31VTC7YYxxSUODok2EIS7BWWSg8HxffCADSuwObQ`
  (ini juga yang membentuk URL `/exec` di `assets/js/config.js`)

## Setup sekali saja (perlu tangan pemilik akun Google)

1. Pasang clasp: `npm install -g @google/clasp`
2. Aktifkan Apps Script API di https://script.google.com/home/usersettings
   (toggle "Google Apps Script API" = On). Tanpa ini clasp ditolak.
3. Login: `clasp login` — membuka browser, masuk dengan akun Google pemilik
   script, setujui izin. Kredensial tersimpan lokal di `~/.clasprc.json`.
   **Jangan pernah commit atau kirim file itu ke siapa pun** (sudah masuk
   `.gitignore`).
4. Ambil manifest asli dari server sekali:
   `cd backend && clasp pull`
   Ini mengunduh `appsscript.json` yang sekarang dipakai server (termasuk
   blok `webapp` Execute as/Anyone dan OAuth scopes yang sudah disetujui).
   Commit file itu. Jangan mengarang manifest sendiri: scopes yang berubah
   memaksa otorisasi ulang, dan blok `webapp` yang hilang bisa membuat
   deployment berubah tipe/akses saat di-redeploy.
   Catatan: `clasp pull` juga menimpa file `.gs` lokal dengan versi server —
   lakukan saat repo dan server memang sinkron (mis. baru saja redeploy
   manual dari isi repo yang sama), lalu cek `git diff`.

## Deploy rutin (setelah setup)

```bash
bash scripts/deploy-backend.sh
```

Script itu menjalankan `clasp push --force` lalu memperbarui deployment ID
produksi (`clasp create-deployment --deploymentId ...` di clasp 3.x,
`clasp deploy --deploymentId ...` di 2.x). Setelahnya verifikasi endpoint
ping dan halaman agency.sigitadi.id.

Kalau perubahan backend butuh seed/migrasi data (mis. blueprint baru),
`setupAgencyHubDatabase()` tetap harus dijalankan sekali. Lewat clasp bisa
dengan `clasp run setupAgencyHubDatabase` — syaratnya project punya
deployment API executable dan izin `script.scriptapp`/execution API; kalau
belum, jalankan dari editor Apps Script seperti biasa. Fungsi itu idempoten.

## Opsi GitHub Actions (jika ingin otomasi deploy backend)

Saat ini repositori hanya mengotomatiskan deploy frontend GitHub Pages melalui `.github/workflows/deploy-pages.yml` demi meminimalkan risiko paparan token OAuth akun Google pemilik script. Apabila ke depan dibutuhkan workflow deploy backend terpisah:

1. Di mesin yang sudah `clasp login`, salin isi `~/.clasprc.json`.
2. Pasang sebagai secret repo bernama `CLASPRC_JSON`
   (Settings > Secrets and variables > Actions). **Jangan** taruh di chat,
   issue, atau file repo.
3. Buat workflow `workflow_dispatch` yang membaca secret tersebut hanya untuk push ke `backend/**`.

### Risiko yang harus diterima sadar

- `~/.clasprc.json` berisi refresh token OAuth akun Google pemilik script.
  Siapa pun yang memegangnya bisa push/deploy Apps Script atas nama akun itu
  (dan mengakses project Apps Script lain milik akun yang sama). Secret
  GitHub terenkripsi dan tidak tampil di log, tapi tetap permukaan serangan
  baru: repo yang kebobolan = token ikut bocor. Repo ini juga punya riwayat
  secret bocor (GitGuardian), jadi rotasi token (`clasp logout` lalu login
  ulang, perbarui secret) wajib kalau ada indikasi bocor.
- Alternatif lebih aman: tetap deploy dari mesin lokal/VM Muse dengan
  `clasp login` sekali di sana; tidak ada token di GitHub. Kekurangannya
  deploy tidak otomatis tiap push.
- Token bisa kedaluwarsa/dicabut (ganti password, cabut akses di
  myaccount.google.com/permissions) — workflow akan gagal sampai login ulang
  dan secret diperbarui.
