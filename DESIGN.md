# DESIGN.md: Sistem Desain Agency Hub Portal (Glosarium Catatan Lapangan / Field Notes)

Dokumen ini menjadi sumber acuan visual **Agency Hub Portal** yang diselaraskan penuh dengan sistem desain [glossary.sigitadi.id](https://glossary.sigitadi.id/) (*Glosarium Catatan Lapangan* bergaya **Field Notes / Draplin Design Co. + Coudal Partners**).

---

## 1. Identitas & Karakter Visual

- **Referensi Langsung**: `https://glossary.sigitadi.id/` (*Catatan Lapangan*, sampul Kraft + kertas bergaris biru tipis + stempel oranye + border tinta tegas).
- **Pemisahan Identitas Antar-Workspace**:
  - **Stage 0 & Portal Klien (`:root`)**: Sampul **Kraft** (`#C49A6C` dengan border ganda `3px double #A67C52`) di header & footer, isi **Kertas Krim** (`#FAF6EC`) bergaris buku tulis biru tipis (`rgba(110, 151, 184, 0.36)` tiap `28px`), tinta `#1B1712`, kotak pinggir garis putus `--kraft-deep` (`1.5px dashed #A67C52`), dan aksen oranye stempel `#9A3412` / `#E4572E`.
  - **Workspace Pengembang (`.dev-theme`)**: Edisi **Pitch Black + Blueprint Slate** (header & footer gelap `#1B1712` beraksen `#F26522`, lencana `Mode Pengembang` oranye `#F26522`, latar `#EEF2F5` bermotif dot-grid biru tipis `rgba(29, 92, 133, 0.25)`, kartu putih `#FFFFFF` berbingkai `#1B1712`, serta aksi primer biru langit dalam `#1D5C85`).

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

### 3.2 Mode Pengembang (`.dev-theme` / `Pitch Black + Blueprint Slate`)

| Elemen / Token | Hex / Nilai | Peran | Rasio Kontras |
|---|---|---|---|
| `.dev-theme` `--bg` | `#EEF2F5` | Latar abu biru dingin dengan dot-grid `22px` `rgba(29,92,133,0.25)` | `15.26:1` vs `#1B1712` (PASS AAA) |
| `.dev-theme` Header & Footer | `#1B1712` | Pitch Black cover beraksen `4px #F26522` + `3px double #574E44` | `#FAF6EC` (`16.52:1` PASS AAA) |
| `.dev-mode-pill` | `#F26522` | Stempel identitas Workspace Pengembang | `5.65:1` di atas `#1B1712` / ink `#1B1712` (PASS AA) |
| `.dev-theme` `--accent` | `#1D5C85` | Tombol utama & tab navigasi aktif (`--sky-text`) | `7.19:1` vs `#FFFFFF` (PASS AAA) |
| `.dev-theme` `--muted` | `#334155` | Subjudul & label pengembang | `8.86:1` di atas `#EEF2F5` (PASS AAA) |

---

## 4. Bentuk, Radius, Ornamen, & Cetak

- **Sudut Kertas Tegas (`0px`)**: Kartu (`.card`), tombol (`.btn`), navigasi (`.nav-tab`), pemilih bahasa (`.lang-switch`), dan dialog modal (`.modal-panel`) memakai sudut tegas `0px` berbingkai `1.5px` atau `2px solid var(--ink)` seperti lembar buku lapangan.
- **Lencana Stempel (`.badge`)**: Sudut kecil `3px`, border `1.8px solid currentColor`, huruf kapital `Jost` berjarak `0.07em` menyerupai stempel karet Field Notes.
- **PWA Manifest & Print**:
  - `manifest.webmanifest`: `background_color: #FAF6EC`, `theme_color: #C49A6C`.
  - `@media print`: Kertas putih bersih `#FFFFFF` bertinta `#1B1712` tanpa garis latar maupun sampul Kraft.
  - Ilustrasi SVG (`#tpl-illus-empty`, `#tpl-illus-success`, `#tpl-illus-error`): Garis tinta `#1B1712` dengan aksen oranye `#9A3412`.
