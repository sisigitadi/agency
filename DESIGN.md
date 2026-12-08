# DESIGN.md: Sistem Desain Agency Hub Portal (Glosarium Catatan Lapangan / Field Notes)

Dokumen ini menjadi sumber acuan visual **Agency Hub Portal** yang diselaraskan penuh dengan sistem desain [glossary.sigitadi.id](https://glossary.sigitadi.id/) (*Glosarium Catatan Lapangan* bergaya **Field Notes / Draplin Design Co. + Coudal Partners**).

---

## 1. Identitas & Karakter Visual

- **Referensi Langsung**: `https://glossary.sigitadi.id/` (*Catatan Lapangan*, sampul Kraft + kertas bergaris biru tipis + stempel oranye + border tinta tegas).
- **Pemisahan Identitas Antar-Workspace**:
  - **Stage 0 & Portal Klien (`:root`)**: Sampul **Kraft** (`#C49A6C` dengan border ganda `3px double #A67C52`) di header & footer, stempel lencana `MODE KLIEN` (`.client-mode-pill`), isi **Kertas Krim** (`#FAF6EC`) bergaris buku tulis biru tipis permanen secara default (`rgba(110, 151, 184, 0.36)` tiap `28px`), tinta `#1B1712`, kotak pinggir garis putus `--kraft-deep` (`1.5px dashed #A67C52`), dan aksen oranye stempel `#9A3412` / `#E4572E`. Footer klien menampilkan kredit `Created with` + ikon hati merah berdetak (`#DC2626` `.heart-beat-icon`) `- sigitadi.id © 2026`.
  - **Workspace Pengembang (`.dev-theme`)**: Menggunakan **palet hangat Kraft & Paper yang sama** agar konsisten dan nyaman dilihat, dibedakan halus oleh latar **dot-grid coklat arsitek** (`rgba(166, 124, 82, 0.34)` tiap `20px`), pita atas header `4px solid #9A3412`, lencana stempel miring `MODE PENGEMBANG`, tombol header ringkas serba-ikon (`.btn-icon-only`) + tombol pengalih bahasa bergantian (`ID <-> EN`), serta judul 7 tab alur kerja yang ringkas.
  - **Ornamen & Animasi Pencatatan**: Klip kertas (`.has-paperclip` dan `.clip-pull-wire` pada `#intake-extra-details` tanpa deskripsi bertele-tele), catatan bertape (`.tape-note`), tepi buku bertumpuk di bawah `.nav-strip`, lipatan sudut kertas (`.card-folded`), stempel lunas miring (`.invoice-paid-stamp`), ringkasan saldo termin invoice (`.inv-balance-grid`), catatan pinggir proyek (`.margin-note-item`), tombol taktil offset, bilah progres bergaris, staples di kiri header desktop, serta animasi transisi `ledgerPageIn`, `stampSettle`, `modalPanelIn`, `heartBeat`, dan `toastSlideIn` (patuh `@media (prefers-reduced-motion: reduce)`).

---

## 2. Tipografi (*Glosarium Catatan Lapangan Pairing*)

- **Judul, Tombol, Tab, Label, & Navigasi**: **`Jost`** (400, 500, 600, 700), uppercase tracking rapi (`0.02em` hingga `0.08em`) pada kepala kartu, badge stempel, dan tombol.
- **Teks Bacaan & Deskripsi**: **`Source Serif 4`** (`Georgia, serif`), nyaman untuk membaca rincian brief, SOW, serta keterangan invoice.
- **Kode, ID Proyek, & Angka Tabular**: **`IBM Plex Mono`** (`ui-monospace, monospace`).
- **Catatan / Tanda Tangan Tulisan Tangan (`.hand`)**: **`Caveat`** (500, 600).

---

## 3. Token Warna & Kontras WCAG AA (Terhitung)

### 3.1 Mode Klien & Stage 0 (`Kraft + Paper Ruled`)

| Token CSS | Hex / Nilai | Peran | Rasio Kontras |
|---|---|---|---|
| `--kraft` | `#C49A6C` | Latar header & footer sampul Kraft (`3px double #A67C52`) | `#241A0E` (`6.66:1` PASS), `#3A2A18` (`5.37:1` PASS) |
| `--kraft-deep` | `#A67C52` | Garis ganda sampul Kraft & garis putus kartu catatan | Aksesori non-teks |
| `--paper` / `--bg` | `#FAF6EC` | Kertas krim isi dengan garis buku tulis `--rule-line` `28px` | `16.52:1` vs `--ink` (PASS AAA) |
| `--ink` | `#1B1712` | Tinta utama, border bingkai kartu `1.5px`, & tombol gelap | `16.52:1` di atas `--paper` |
| `--ink-soft` | `#4A4238` | Teks pendukung, label metadata, dan placeholder | `9.15:1` di atas `--paper` (PASS AAA) |
| `--orange-text` | `#9A3412` | Teks tautan, ring fokus, & tombol aksi utama | `6.77:1` di atas `--paper`, `7.31:1` vs `#FFFFFF` (PASS AAA) |
| `--rule` | `#DCD5C2` | Garis pemisah horizontal tabel dan sub-item | Pemisah halus |
| `--rule-line` | `rgba(110, 151, 184, 0.36)` | Garis horizontal buku tulis biru transparan | Latar kertas non-konten |

### 3.2 Mode Pengembang (`.dev-theme` / `Kraft + Architect Dot-Grid`)

| Elemen / Token | Hex / Nilai | Peran | Rasio Kontras |
|---|---|---|---|
| `.dev-theme` `--bg` & `--card` | `#FAF6EC` | Kertas krim hangat identik Mode Klien dengan dot-grid `20px` `rgba(166,124,82,0.34)` | `16.52:1` vs `#1B1712` (PASS AAA) |
| `.dev-theme` Header & Footer | `#C49A6C` | Sampul Kraft hangat dengan pita atas `4px #9A3412` + border `3px double #A67C52` | `#241A0E` (`6.66:1` PASS AA) |
| `.dev-mode-pill` | `#9A3412` on `#FAF6EC` | Stempel miring (`-2deg`) penanda Mode Pengembang | `6.77:1` (PASS AA) |
| `.dev-theme` `--accent` | `#9A3412` | Tombol utama, garis kiri kartu antrean (`5px`), & sorotan aktif | `7.31:1` vs `#FAF6EC` (PASS AAA) |
| `.dev-theme` `.nav-tab.active` | `#1B1712` | Tab aktif tinta pekat dengan teks `--paper` `#FAF6EC` | `16.52:1` (PASS AAA) |

---

## 4. Bentuk, Radius, Ornamen, & Cetak

- **Sudut Kertas Tegas (`0px`)**: Kartu (`.card`), tombol (`.btn`), navigasi (`.nav-tab`), pemilih bahasa (`.lang-switch`), dan dialog modal (`.modal-panel`) memakai sudut tegas `0px` berbingkai `1.5px` atau `2px solid var(--ink)` seperti lembar buku lapangan.
- **Lencana Stempel (`.badge`)**: Sudut kecil `3px`, border `1.8px solid currentColor`, huruf kapital `Jost` berjarak `0.07em` menyerupai stempel karet Field Notes.
- **PWA Manifest & Print**:
  - `manifest.webmanifest`: `background_color: #FAF6EC`, `theme_color: #C49A6C`.
  - `@media print`: Kertas putih bersih `#FFFFFF` bertinta `#1B1712` tanpa garis latar maupun sampul Kraft.
  - Ilustrasi SVG (`#tpl-illus-empty`, `#tpl-illus-success`, `#tpl-illus-error`): Garis tinta `#1B1712` dengan aksen oranye `#9A3412`.
