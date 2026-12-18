# Agency Hub Portal (v2.0.0 Standalone)

Aplikasi portal agensi mandiri tanpa build step (*zero-cost serverless*) untuk mengawal siklus proyek klien dari **Permintaan Awal (Stage 0 Lead Brief)** hingga **Berita Acara Serah Terima (BAST & SLA)**.

- **Live Frontend (Custom Domain)**: `https://agency.sigitadi.id/` (GitHub Pages: `https://sisigitadi.github.io/agency/`)
- **Repository**: `https://github.com/sisigitadi/agency`

---

## Struktur Proyek

- `index.html` : Antarmuka 3 workspace (Stage 0 Request Intake, Portal Proyek Klien, Workspace Pengembang 7 Tab)
- `assets/styles.css` : Sistem desain **Glosarium Catatan Lapangan** (sampul Kraft `#C49A6C`, kertas bergaris `#FAF6EC`, tinta `#1B1712`, stempel `#9A3412`; tipografi `Jost`, `Source Serif 4`, `IBM Plex Mono`, & `Caveat`; WCAG AA; cetak PDF terisolasi anti-tabel-terpotong; responsif `375px` sampai `1440px`)
- `assets/img/` : Aset logo studio (`logo-192.png`, `logo-512.png`), stempel + tanda tangan resmi dokumen PDF (`studio-seal-04.png`), dan gambar kartu pratinjau Open Graph (`og-dev.png`, `og-client.png`, serta kartu OG per-klien seperti `og-client-nusantara-arch-studio.png`)
- `assets/js/` : Modul terpisah (`config.js`, `i18n.js`, `currency.js`, `ui-utils.js`, `api.js`, `intake.js`, `client-portal.js`, `dev-workspace.js`, `app.js`)
- `dev/` & `client/` : Halaman entri statis ber-metadata Open Graph untuk Mode Pengembang (`/dev/`), Mode Klien (`/client/`), dan sub-halaman OG per-klien (`/client/<slug>/` yang dapat digenerasi melalui `scripts/generate-client-og.py`)
- `backend/agency-hub-backend.gs` : Google Apps Script `v2.0.0` dengan 9 tab Google Sheets, Drive privat, sesi token `CacheService`, dan hash password/PIN
- `tests/backend.test.js` : Suite pengujian otomatis Node VM (`116` kasus uji backend & paritas MockDB, sekaligus menjalankan `tests/demo.test.js` `14` kasus uji isolasi demo)
- `assets/js/demo-guide.js` + `assets/demo-guide.css` + `tests/demo.test.js` : Demo publik `?demo=1`: portal asli persis dengan API mock lokal terisolasi (data fiktif, hanya `localStorage` peramban pengunjung, tanpa backend/data klien) beserta uji isolasinya
- `.github/workflows/deploy-pages.yml` : Workflow CI & publikasi statis otomatis ke GitHub Pages (mempublikasikan `index.html`, `manifest.webmanifest`, `manifest-dev.webmanifest`, `sw.js`, `CNAME`, `assets/`, `dev/`, dan `client/`)

---

## Dokumentasi Terkait

- [DEPLOYMENT.md](DEPLOYMENT.md) : Panduan lengkap deploy GAS, aktivasi GitHub Pages, dan prosedur pemulihan/rollback
- [CLASP.md](CLASP.md) : Panduan deploy otomatis backend GAS via CLI clasp tanpa salin-tempel manual
- [SECURITY.md](SECURITY.md) : Arsitektur keamanan, proteksi secret, dan pelaporan kerentanan
- [CHANGELOG.md](CHANGELOG.md) : Riwayat rilis dan perubahan versi proyek
- [DESIGN.md](DESIGN.md) : Token desain visual, kontras WCAG AA, tipografi, dan aturan antislop
- [prd.md](prd.md) : Spesifikasi sistem 2-Zona dan kontrak endpoint aktif `v2.0.0`

---

## Ringkasan Setup & Deploy

1. **Backend GAS**: Salin [backend/agency-hub-backend.gs](backend/agency-hub-backend.gs) (revisi aktif `2026-12-18-r113`, Web App Version `@46`) ke Apps Script pada Google Sheet database dan jalankan `setupAgencyHubDatabase`, lalu deploy sebagai Web App (`Execute as: Me`, `Who has access: Anyone`), atau jalankan deploy otomatis via CLI `clasp` (`bash scripts/deploy-backend.sh`, lihat [CLASP.md](CLASP.md)).
2. **Koneksi Frontend**: `DEFAULT_PORTAL_API_URL` pada [assets/js/config.js](assets/js/config.js) sudah mengarah ke endpoint `/exec` produksi (dapat juga diuji lokal secara offline via `?api=mock`).
3. **Publikasi GitHub Pages**: Push branch `main` ke `https://github.com/sisigitadi/agency` dan aktifkan **Settings > Pages > Source: GitHub Actions**.

---

## Alur Akses, Pengujian Lokal & Keamanan

- **Demo Publik**: `/?demo=1` : coba alur lengkap dengan pergantian peran Calon Klien / Pengembang / Klien memakai data contoh fiktif. Demo tidak terhubung ke backend, database, email, atau WhatsApp; perubahan hanya tersimpan di `localStorage` peramban pengunjung (kunci `agency_hub_demo_db_v1`, riwayat undo `agency_hub_demo_undo_v1`) dan bisa diatur ulang dari halaman demo.
- **Halaman Permintaan Proyek Umum (Stage 0)**: `/` (atau `?mode=request`; rute `?new` telah dihapus)
- **Link Undangan Privat Prospek**: `?invite=<invite_token>&pin=<invite_pin>` (token acak satu kali pakai + PIN 6 digit)
- **Portal Klien Proyek**: `?<slug-nama-klien-brand>` (atau `?client` / `?p=<access_token>`) dengan PIN klien diisi manual di gerbang PIN; halaman pratinjau Open Graph tersedia di `/client/` dan `/client/<slug-nama-klien-brand>/`
- **Masuk Workspace Pengembang**: Buka langsung melalui parameter URL `?developer` (kompatibel mundur `?admin=1`) atau `/dev/` untuk halaman pratinjau Open Graph; tautan pengembang tidak ditampilkan di halaman prospek maupun halaman klien.
  - Pada kunjungan pertama sebelum password diatur, modal login otomatis menampilkan formulir **Atur Password Pengembang** (minimal 10 karakter), kolom opsional **Nama Studio**, dan kolom opsional **Email Pengembang Penerima Form Calon Klien** (maks. 5 email dipisahkan koma).
  - Jika lupa password, terkunci setelah 5 kali percobaan gagal (lockout 15 menit), atau salah mengarahkan target Sheet, buka Google Sheet database dan gunakan menu **Agency Hub Portal > Reset Lockout Login Admin**, **Reset Password Admin**, atau **Reset Target Spreadsheet ke Sheet Aktif**.
- **Pengujian Lokal**:
  - Suite backend: `node tests/backend.test.js`
  - Suite demo & isolasi jaringan: `node tests/demo.test.js`
  - Server statis lokal (mode simulasi mock): jalankan `node serve.js` lalu buka `http://127.0.0.1:3457/?api=mock`
