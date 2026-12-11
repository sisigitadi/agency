# DESIGN.md: Sistem Desain Agency Hub Portal

Dokumen ini adalah acuan visual resmi **Agency Hub Portal** (`agency.sigitadi.id`), diselaraskan dengan sistem desain [glossary.sigitadi.id](https://glossary.sigitadi.id/) (Glosarium Catatan Lapangan) bergaya **Field Notes / Draplin Design Co. + Coudal Partners**: sampul Kraft, kertas krim bergaris, tinta pekat, dan stempel oranye.

Semua nilai di dokumen ini diambil dari implementasi aktual di `assets/styles.css`. Kalau dokumen ini dan CSS berbeda, CSS yang menang, lalu perbarui dokumen ini.

**Design Read (Antislop Part 3):**
> Reading this as: multi-workspace client onboarding, commercial sign-off, invoice ledger, and agency operations portal for studio clients and developers, in a Field Notes tactile paper, Kraft cover, crisp ink, and rubber-stamp orange style, dial ENERGY 2 / RHYTHM 2 / MOTION 2.

---

## 1. Prinsip Desain

1. **Kertas, bukan kaca.** Antarmuka terasa seperti buku catatan lapangan fisik: kertas krim, garis buku tulis, sampul Kraft, stempel karet. Bukan glassmorphism, bukan gradien neon, bukan bayangan lembut ala template SaaS.
2. **Sudut tegas.** Hampir semua elemen bersudut `0px` seperti lembar kertas yang dipotong rapi. Radius hanya untuk lencana stempel (`3px`) dan pill (`999px`).
3. **Tinta di atas kertas.** Kontras tinggi adalah identitas: tinta `#1B1712` di atas kertas `#FAF6EC` (`16.52:1`). Warna dipakai hemat: oranye stempel untuk aksi dan penanda, bukan dekorasi.
4. **Ornamen punya fungsi.** Klip kertas, selotip, lipatan sudut, dan stempel menandai status atau hierarki (mis. stempel LUNAS miring di invoice), bukan hiasan acak.
5. **Dua ruang kerja, satu keluarga.** Mode Klien dan Mode Pengembang berbagi palet Kraft + kertas yang sama; yang membedakan hanya tekstur latar dan lencana mode, supaya tetap terasa satu produk.
6. **Terang dan tenang.** Tema selalu terang (`color-scheme: light`). Tidak ada mode gelap.

---

## 2. Token Warna

### 2.1 Warna Merek & Permukaan

| Token | Nilai | Peran |
|---|---|---|
| `--kraft` | `#C49A6C` | Sampul Kraft: latar header & footer |
| `--kraft-deep` | `#A67C52` | Border ganda sampul (`3px double`), garis putus kartu catatan, border kode inline |
| `--paper` / `--bg` / `--card` / `--surface` | `#FAF6EC` | Kertas krim: latar halaman dan kartu |
| `--subtle` | `#F2ECDC` | Permukaan sekunder: input readonly, latar lembut |
| `--rule` / `--line` | `#DCD5C2` | Garis pemisah halus non-interaktif (tabel, sub-item) |
| `--rule-line` | `rgba(110, 151, 184, 0.36)` | Garis buku tulis biru transparan, tiap `28px` (Mode Klien; Purpose-Gate R-07) |

### 2.2 Teks & Aksen

| Token | Nilai | Peran | Kontras di atas `--paper` (`contrast-check.py`) |
|---|---|---|---|
| `--ink` / `--dark` | `#1B1712` | Tinta utama, border kartu, tombol gelap | `16.52:1` (AAA) |
| `--ink-soft` / `--muted` | `#4A4238` | Teks pendukung, label metadata, placeholder, hint | `9.15:1` (AAA) |
| `--accent` / `--orange-text` / `--accent-ink` | `#9A3412` | Oranye stempel versi teks: tombol utama, tautan, ring fokus | `6.77:1` (AA/AAA) |
| `--accent-hover` | `#7C2D12` | Hover tombol utama | - |
| `--accent-tint` | `#F8EAE2` | Latar tint aksen sangat lembut | - |
| `--orange` | `#E4572E` | Oranye stempel cerah: aksen non-teks (garis toast, ornamen). **Jangan** untuk teks kecil | - |
| `--sky` | `#6FA8C9` | Biru garis buku versi pekat: aksen garis/ornamen non-kritis | - |
| `--sky-text` | `#1D5C85` | Teks biru yang aman kontras (info) | - |
| `--dark-hover` | `#312B23` | Hover tombol gelap | - |

Teks di atas sampul Kraft (`#C49A6C`) memakai tinta coklat gelap `#241A0E` (`6.66:1`, lulus AA) atau `#3A2A18` (`5.37:1`, lulus AA).

### 2.3 Warna Status

Setiap status punya tiga token: latar, tinta, border. Pola ini wajib untuk banner, badge, dan pesan validasi.

| Status | Latar | Tinta | Border | Kontras Tinta / Border |
|---|---|---|---|---|
| Sukses (`--ok-*`) | `#EAF3E0` | `#143D17` | `#1E6B2E` | `10.76:1` / `5.75:1` (PASS) |
| Peringatan (`--warn-*`) | `#FCF1DF` | `#7A4B12` | `#A67C52` | `6.61:1` / `3.34:1` (PASS >= 3:1 non-teks) |
| Galat (`--err-*`) | `#FCEAEA` | `#9A2121` | `#B3261E` | `6.92:1` / `5.63:1` (PASS) |
| Info (`--info-*`) | `#E7F2F5` | `#1D5C85` | `#2D6E96` | `6.30:1` / `4.87:1` (PASS; `--sky` `#6FA8C9` tetap untuk ornamen non-kritis) |

---

## 3. Tipografi

Empat keluarga huruf, dimuat dari Google Fonts dengan `display=swap`:

| Peran | Font | Bobot | Pemakaian |
|---|---|---|---|
| Display & antarmuka | **Jost** (`system-ui, sans-serif`) | 400, 500, 600, 700 | Judul, tombol, tab, label field, badge, kepala tabel, navigasi |
| Teks bacaan | **Source Serif 4** (`Georgia, serif`) | 400, 600 | Isi halaman, deskripsi brief/SOW, keterangan invoice |
| Mono | **IBM Plex Mono** (`ui-monospace, monospace`) | 400, 500 | Kode, ID proyek, angka tabular (`tabular-nums`) |
| Tulisan tangan | **Caveat** | 500, 600 | Catatan pinggir dan tanda tangan (`.hand`), hemat, hanya aksen |

Aturan pakai:

- Ukuran dasar `16px`, line-height isi `1.55`.
- Judul memakai `letter-spacing: 0.02em`. Label, badge, dan tombol huruf kapital dengan tracking `0.04em` hingga `0.08em` meniru stempel dan label arsip.
- Judul kartu cair (fluid): `clamp(1.25rem, 1.08rem + 0.9vw, 1.7rem)`; subjudul kartu `clamp(1.05rem, 0.98rem + 0.4vw, 1.28rem)`.
- Teks tombol `13.5px` bobot 600; tab navigasi `13px` bobot 700; badge `11px` bobot 700 kapital.
- Hint dan teks bantu `12.5px` warna `--muted`.
- Kode inline: mono `0.84em`, latar `rgba(196, 154, 108, 0.14)`, border `1px solid --kraft-deep`, padding `2px 6px`, sudut `0`.
- Tautan berwarna `--accent-ink` dengan `text-underline-offset: 3px`.

---

## 4. Bentuk, Border, dan Bayangan

| Token | Nilai | Pemakaian |
|---|---|---|
| `--radius-lg` / `--radius-md` | `0px` | Kartu, tombol, tab, input, modal: sudut kertas tegas |
| `--radius-sm` | `3px` | Lencana stempel (`.badge`) |
| `--radius-pill` | `999px` | Pill mode dan elemen kapsul sejenis |
| `--shadow-card` | `none` | Kartu datar, tanpa bayangan |
| `--shadow-float` | `4px 4px 0 rgba(27, 23, 18, 0.2)` | Elemen melayang (modal, toast): bayangan offset keras ala kertas bertumpuk |
| `--ease` | `cubic-bezier(0.22, 1, 0.36, 1)` | Kurva gerak baku semua transisi |

Ketebalan border baku:

- `1.5px solid var(--ink)` : kartu, tombol, input.
- `2px solid var(--ink)` : panel modal.
- `1.8px solid currentColor` : badge stempel.
- `3px double var(--kraft-deep)` : tepi sampul Kraft di header/footer.
- `1.5px dashed var(--kraft-deep)` : kotak catatan pinggir.
- Bayangan tombol: `2px 2px 0 rgba(27, 23, 18, 0.14)` : offset taktil kecil, bukan blur.

---

## 5. Tata Letak & Responsif

- Lebar konten maksimum **1180px**, terpusat. Panel modal maks `820px` (varian sempit `480px`), tinggi maks `92vh`.
- `scroll-padding-top: 132px` agar jangkar tidak tertutup header; `scroll-behavior: smooth`.
- Titik henti (breakpoint) baku, mobile-first:
  - `640px` : ponsel besar / tablet kecil (16 aturan `min-width: 640px`)
  - `768px` : tablet (9 aturan); input turun dari `16px` ke `14px` di sini
  - `960px` : desktop (2 aturan); di bawah `960px` navigasi menyederhanakan diri
- Kartu: padding `16px`, jarak antar-kartu `18px`.
- Semua target sentuh minimal **44px** (tombol, tab, input).
- Teks panjang selalu `overflow-wrap: anywhere` di kartu/modal/tombol agar ID dan URL panjang tidak merusak tata letak.

---

## 6. Dua Mode Ruang Kerja

### 6.1 Mode Klien & Stage 0 (`:root`)

- Header & footer sampul Kraft `#C49A6C` dengan border ganda `3px double #A67C52`.
- Isi kertas krim bergaris buku tulis biru: `repeating-linear-gradient` garis `--rule-line` tiap `28px`, permanen secara default (Purpose-Gate R-07).
- Lencana stempel `MODE KLIEN` (`.client-mode-pill`).
- Footer menampilkan kredit `Created with` + ikon hati merah (`#DC2626`, `.heart-beat-icon` berdetak 2 kali saat muat & hover, non-loop sesuai R-19/R-39) + `sigitadi.id © 2026`.

### 6.2 Mode Pengembang (`.dev-theme`)

Palet identik, dibedakan halus:

- Latar **dot-grid coklat arsitek**: titik `rgba(166, 124, 82, 0.34)` tiap `20px` menggantikan garis buku tulis (Purpose-Gate R-07).
- Pita atas header `4px solid #9A3412`.
- Lencana stempel miring `-2deg` bertuliskan `MODE PENGEMBANG` (`.dev-mode-pill`), oranye `#9A3412` di atas kertas.
- Tombol header ringkas serba-ikon (`.btn-icon-only`) dan pengalih bahasa `ID <-> EN` (`assets/js/i18n.js`). Ikon pasang PWA & tombol keluar dipindahkan dari header pada `R-087` untuk menjaga kerampingan header.
- Tab aktif (`.nav-tab.active`): latar tinta `#1B1712`, teks kertas `#FAF6EC`.
- Kartu antrean ditandai garis kiri `5px` warna aksen.

---

## 7. Komponen

### 7.1 Tombol (`.btn`)

Dasar: inline-flex, tinggi min `44px`, padding `9px 15px`, Jost `13.5px`/600 tracking `0.04em`, sudut `0`, border `1.5px solid --ink`, latar kertas, bayangan offset `2px 2px 0`, transisi `120-160ms var(--ease)`.

| Varian | Gaya |
|---|---|
| `.btn-primary` | Latar & border `--accent`, teks `#FAF6EC` |
| `.btn-dark` | Latar tinta, teks kertas |
| `.btn-danger` | Latar kartu, border & teks `--err-ink` |
| `.btn-link` | Tanpa kotak, gaya tautan |
| `.btn-sm` | Ukuran ringkas |
| `.btn-icon-only` | Hanya ikon (header Mode Pengembang) |

### 7.2 Lencana Stempel (`.badge`)

Inline-flex, padding `3px 9px`, radius `3px`, Jost `11px`/700 kapital tracking `0.07em`, border `1.8px solid currentColor`, line-height `1.3`. Varian: `.badge-accent`, `.badge-dark`, `.badge-neutral`, `.badge-ok`, `.badge-warn`, `.badge-err` mengikuti token status di §2.3.

### 7.3 Kartu (`.card`)

Latar kertas, border `1.5px solid --ink`, sudut `0`, padding `16px`, tanpa bayangan. Kepala kartu (`.card-head`) memakai judul Jost cair (§3). Varian ornamen: `.card-folded` (lipatan sudut kertas), `.has-paperclip` (klip kertas), `.tape-note` (catatan bertape), `.margin-note-item` (catatan pinggir garis putus).

### 7.4 Formulir

- Label Jost kapital; hint `12.5px --muted` di bawah field.
- Input teks/email/tel/url/number/date/password/file, `select`, `textarea`: lebar penuh, tinggi min `44px`, padding `10px 12px`, border `1.5px solid --ink`, sudut `0`, latar kartu.
- Ukuran huruf input `16px` di ponsel (mencegah zoom otomatis iOS), `14px` mulai `768px`.
- `textarea` tinggi min `92px`, resize vertikal saja.
- Input `readonly`: latar `--subtle`.
- Fokus: border menjadi tinta pekat; fokus keyboard global `:focus-visible` outline `3px solid --accent` offset `2px`.
- Keadaan galat (`.field.has-error`) memakai token `--err-*`.

### 7.5 Navigasi

Tab (`.nav-tab`): tinggi min `44px`, padding `9px 14px`, Jost `13px`/700 tracking `0.04em`, sudut `0`, border transparan `1.5px`, transisi `180ms`. Di ponsel sempit navigasi berganti pemilih (`.mobile-nav-select`). Bilah navigasi (`.nav-strip`) punya ornamen tepi buku bertumpuk di bawahnya.

### 7.6 Modal & Toast

- Modal (`.modal-panel`): maks `820px` (`.narrow` `480px`), maks `92vh`, latar kertas, border `2px solid --ink`, sudut `0`, padding `16px`, bayangan `--shadow-float`, masuk dengan animasi `modalPanelIn`.
- Toast (`.toast`): tetap di bawah layar (jarak `16px`), latar tinta, teks kertas, Jost `13.5px`/600, garis kiri `4px solid --orange`, sudut `0`, bayangan float, masuk dengan `toastSlideIn`.

### 7.7 Tabel & Data

Kepala tabel Jost kapital (`.reflow-table th`, `.print-table th`); garis pemisah `--rule`; angka memakai `.tabular-nums`. Ringkasan saldo termin invoice memakai kisi `.inv-balance-grid`; status lunas ditandai stempel miring `.invoice-paid-stamp`. Bilah progres bergaris mengikuti tekstur kertas.

### 7.8 Ornamen Pencatatan

Dipakai hemat dan selalu bermakna status/hierarki: klip kertas (`.has-paperclip`, `.clip-pull-wire`), catatan bertape (`.tape-note`), lipatan sudut (`.card-folded`), stempel lunas miring (`.invoice-paid-stamp`), penanda lubang/staple di kiri header (`>= 768px`), tepi buku bertumpuk di bawah `.nav-strip`, catatan pinggir (`.margin-note-item`).

---

## 8. Gerak

| Animasi | Pemakaian |
|---|---|
| `ledgerPageIn` | Transisi masuk halaman seperti membalik lembar buku besar |
| `stampSettle` | Stempel menempel dan menetap |
| `modalPanelIn` | Panel modal masuk |
| `toastSlideIn` | Toast meluncur masuk |
| `heartBeat` | Ikon hati di footer klien (2 ketukan singkat saat muat & hover, tanpa loop permanen) |
| `pullClipSheetDown` | Lembar klip kertas ditarik turun |
| `sync` | Indikator sinkronisasi berputar |

Transisi antarmuka `120-180ms` dengan `--ease`. Semua animasi wajib patuh `@media (prefers-reduced-motion: reduce)`.

---

## 9. Aksesibilitas

- Kontras teks utama `16.52:1` (AAA); teks pendukung `9.15:1` (AAA); aksen teks `6.77:1` (AA). Oranye cerah `--orange` hanya untuk elemen non-teks.
- Target sentuh minimum `44px`.
- Fokus keyboard selalu terlihat: outline `3px solid --accent`, offset `2px`.
- Input `16px` di ponsel agar tidak memicu zoom paksa.
- Kelas `.sr-only` untuk teks khusus pembaca layar; `.hidden` untuk menyembunyikan total.
- Gerak menghormati `prefers-reduced-motion`.
- Status tidak pernah disampaikan lewat warna saja: selalu ada teks label pada badge/banner.

---

## 10. PWA, Ikon, dan Cetak

- `manifest.webmanifest`: nama "Agency Hub Portal", `background_color: #FAF6EC`, `theme_color: #C49A6C`, ikon `assets/img/logo-192.png` dan `logo-512.png`, display `standalone`.
- `manifest-dev.webmanifest` & `sw.js`: PWA khusus Mode Pengembang (`start_url: ./?developer=1`, ikon `assets/img/dev-icon-192.png`, `dev-icon-512.png`, `dev-icon-maskable-512.png`, shell cache network-first).
- Ilustrasi SVG keadaan kosong/sukses/galat (`#tpl-illus-empty`, `#tpl-illus-success`, `#tpl-illus-error`): garis tinta `#1B1712` dengan aksen oranye `#9A3412`.
- `@media print`: kertas putih bersih `#FFFFFF`, tinta `#1B1712`, tanpa garis latar dan tanpa sampul Kraft agar dokumen tercetak (invoice, SOW, BAST) bersih seperti kertas resmi.

---

## 11. Lakukan & Hindari

**Lakukan**

- Pakai token CSS yang ada; warna baru harus masuk sebagai token di `:root` dan dicatat di dokumen ini.
- Pertahankan sudut `0`, border tinta `1.5px`, dan bayangan offset keras untuk elemen baru.
- Jost untuk antarmuka, Source Serif 4 untuk bacaan, IBM Plex Mono untuk ID/angka, Caveat hanya untuk aksen tulisan tangan.
- Ornamen kertas hanya bila menandai status atau hierarki nyata.
- Uji di `640px`, `768px`, dan `960px`; pastikan target sentuh tetap >= `44px`.

**Hindari**

- Mode gelap, gradien neon, glassmorphism, bayangan blur lembut, radius besar ala template SaaS ("AI slop").
- Oranye cerah `#E4572E` untuk teks kecil; pakai `--orange-text #9A3412`.
- Warna status di luar token `--ok/--warn/--err/--info-*`.
- Font baru di luar empat keluarga di §3.
- Animasi yang tidak patuh `prefers-reduced-motion` atau loop tanpa batas.

---

## 12. Peta Berkas

| Berkas | Isi |
|---|---|
| `index.html`, `client/index.html`, `dev/index.html` | Struktur portal (Mode Klien, Stage 0, Mode Pengembang) & halaman OG |
| `assets/styles.css` | Seluruh token dan gaya; sumber kebenaran visual |
| `assets/js/` | Logika portal, `i18n.js`, `currency.js`, dan API |
| `assets/img/` | Logo, ikon PWA dev, dan gambar OG |
| `manifest.webmanifest` / `manifest-dev.webmanifest` / `sw.js` | PWA klien, pengembang, dan Service Worker |
| `DESIGN.md` | Dokumen ini |
| `prd.md`, `revisi.md`, `CHANGELOG.md` | Kebutuhan produk, revisi, riwayat perubahan |
