# DESIGN.md: Sistem Desain Agency Hub Portal (Field Notes Memo-Book System)

Dokumen ini menjadi sumber acuan visual untuk **Agency Hub Portal** pasca migrasi penuh ke sistem desain **Field Notes memo-book system (Draplin Design Co. + Coudal Partners)**.

---

## 1. Identitas & Filosofi Desain

- **Arah Visual**: *Utilitarian Pocket Memo-Book & Spec Sheet* (Draplin Design Co. + Coudal Partners).
- **Aturan Tipografi Tunggal (*The Futura Rule*)**: Menggunakan satu keluarga huruf geometris (**`Jost`** sebagai padanan open-source akurat untuk Paul Renner Futura 1927) di seluruh antarmuka, dipadukan **`JetBrains Mono`** khusus untuk kode proyek, nomor SOW/invoice, dan angka `tabular-nums`.
- **Pemisahan Identitas Antar-Workspace**:
  - **Stage 0 & Portal Klien (`:root`)**: Edisi **Original Kraft + Finch Paper** (kertas kraft hangat `#EFE6D5` dengan garis buku tulis tipis, kartu krem `#FBF8F1`, tinta kedelai `#1E1B18`, dan aksen oranye bakaran `#B84314`).
  - **Workspace Pengembang (`.dev-theme`)**: Edisi **Pitch Black + Expedition / Engineer Graph** (header gelap `#18181B` dengan pita atas `#F26522`, lencana `Mode Pengembang` oranye Expedition, latar abu teknis `#E9EDF0` bermotif graph-grid `20px`, kartu putih `#FFFFFF`, serta aksi primer Application Green `#0F5C4D`).

---

## 2. Dial Desain & Prinsip Konstruksi

| Dial | Nilai | Penjelasan Penerapan |
|---|---|---|
| **ENERGY** | `2` (Utilitarian Bold) | Judul kartu kapital `Jost` 800, garis pemisah tebal `2px` di kepala kartu, serta label spesifikasi ringkas dan mudah dipindai tanpa kelelahan baca. |
| **RHYTHM** | `2` (Structured Grid) | Ritme buku spesifikasi: pita header atas `4px`, banner SOW belakang gelap (`#1E1B18` + `4px #F26522`), dan kartu antrean beraksen garis kiri `5px`. |
| **MOTION** | `1` (Tactile Press Only) | Transisi `140ms-180ms cubic-bezier(0.22, 1, 0.36, 1)` pada hover, fokus keyboard, dan tekanan tombol `translate(1px, 1px)`. |

---

## 3. Sistem Token Warna & Kontras WCAG AA

### 3.1 Mode Klien & Stage 0 (`Original Kraft + Finch Cream`)

| Token CSS | Hex | Peran | Rasio Terverifikasi |
|---|---|---|---|
| `--bg` | `#EFE6D5` | Latar meja kraft (*Unbleached Kraft*) dengan garis buku memo | `13.83:1` vs `--ink` (PASS AAA) |
| `--card` | `#FBF8F1` | Permukaan kertas isi (*Finch Cream 60#T*) | `16.16:1` vs `--ink` (PASS AAA) |
| `--subtle` | `#E6DAC3` | Pita kategori / tabel header (*Kraft Belly Band*) | `12.39:1` vs `--ink` (PASS AAA) |
| `--ink` | `#1E1B18` | Tinta utama (*Dachshund Nose Soy Ink*) | `16.16:1` di atas `--card` |
| `--muted` | `#574E44` | Deskripsi sekunder & metadata | `7.68:1` di atas `--card` (PASS AAA) |
| `--accent` | `#B84314` | Tombol aksi utama (*Expedition Burnt Orange*) | `5.45:1` vs `#FFFFFF` (PASS AA) |
| `--accent-ink` | `#9E3A10` | Teks tautan & sorotan angka | `6.46:1` di atas `--card` (PASS AA) |
| `--accent-tint` | `#F6E3D7` | Sorotan banner panduan langkah berikutnya | `5.51:1` vs `--accent-ink` (PASS AA) |
| `--subtle-border` | `#6E5F4E` | Border kontrol form & tombol sekunder | `5.81:1` di atas `--card` (PASS) |
| `--line` | `#8A7A65` | Garis pemisah *Double Knee Duck Canvas* | `3.92:1` di atas `--card` (PASS non-teks) |

### 3.2 Mode Pengembang (`.dev-theme` / `Pitch Black + Expedition`)

| Token / Elemen | Hex | Peran | Rasio Terverifikasi |
|---|---|---|---|
| `.dev-theme` `--bg` | `#E9EDF0` | Latar meja teknis dengan graph-grid `20px` | `15.05:1` vs `#18181B` (PASS AAA) |
| `.dev-theme` `--card` | `#FFFFFF` | Lembar kerja data & tabel admin | `17.72:1` vs `#18181B` (PASS AAA) |
| `.dev-theme` `--dark` / Header | `#18181B` | Header Pitch Black dengan pita atas `4px #F26522` | `17.72:1` vs `#FFFFFF` (PASS AAA) |
| `.dev-mode-pill` | `#F26522` | Lencana pengenal Workspace Pengembang | `5.44:1` vs `#18181B` (PASS AA) |
| `.dev-theme` `--accent` | `#0F5C4D` | Aksi utama & tab aktif (*Application Green*) | `7.90:1` vs `#FFFFFF` (PASS AAA) |
| `.dev-theme` `--muted` | `#475569` | Teks pendukung di atas latar teknis | `6.44:1` di atas `#E9EDF0` (PASS AA) |
| `.dev-theme` `--line` | `#788492` | Border kartu & antrean | `3.23:1` di atas `#E9EDF0` (PASS non-teks) |

---

## 4. Tipografi & Bentuk Fisik Memo Book

- **Font Utama**: `'Jost', 'Futura', -apple-system, BlinkMacSystemFont, sans-serif` (bobot `400`, `500`, `600`, `700`, `800`).
- **Font Monospace**: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`.
- **Radius Sudut Saku (`1/4" Pocket Corner`)**:
  - `--radius-lg: 8px` (kartu utama, dialog modal)
  - `--radius-md: 6px` (kartu sekunder, kolom form, banner SOW)
  - `--radius-sm: 4px` (tombol `.btn`, lencana `.badge`, kode proyek)
  - `--radius-pill: 999px` (terbatas pada ikon status header dan pemilih bahasa `ID`/`EN`)
- **Bayangan Tekanan Kertas (*Paper-Press Shadow*)**:
  - `--shadow-card: 2px 2px 0 rgba(30, 27, 24, 0.08)`
  - `--shadow-float: 4px 4px 0 rgba(30, 27, 24, 0.22)` (modal & toast)
- **Aksesibilitas & Cetak**:
  - Fokus keyboard `:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }`.
  - Target sentuh minimal `44x44px` di tombol, tab, dan tautan aksi tabel.
  - `@media print` menonaktifkan pola latar belakang sehingga lembar Proposal/SOW, Invoice, dan BAST tercetak bersih putih `#FFFFFF` dengan tinta `#1E1B18`.
  - Ilustrasi garis `#tpl-illus-empty`, `#tpl-illus-success`, dan `#tpl-illus-error` memakai garis `2px` `#1E1B18` dengan aksen `#B84314`.
