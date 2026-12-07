# DESIGN.md: Sistem Desain Agency Hub Portal

Dokumen ini menjadi sumber acuan visual untuk redesain **Agency Hub Portal** pada Fase 2. Seluruh arah identitas berasal langsung dari keputusan pengguna, lalu diturunkan menjadi token warna, tipografi, komponen, dan dial antislop yang siap diuji dan diterapkan di CSS.

---

## 1. Identitas & Arah Desain (Transkripsi Keputusan Pengguna)

Keputusan pengguna disalin apa adanya sebagai dasar desain:

- **Karakter**: "Studio kreatif hangat & personal (agensi butik, ramah, sedikit playful)"
- **Palet**: "Terracotta / bata hangat + krem kertas + tinta gelap"
- **Tipografi**: "Bebas, sesuaikan dengan karakter studio kreatif hangat"
- **Mood / Gerak**: "Hidup tapi kalem: transisi halus pada hover/aksi, sedikit sentuhan playful (ilustrasi garis/sudut membulat sedang), tanpa animasi dekoratif"

---

## 2. Dial Antislop & Design Read (Part 3)

**Design Read:**
> Reading this as: multi-workspace client onboarding, commercial sign-off, and agency operations portal for boutique creative studio clients and developers, in a warm editorial paper and terracotta studio style, dial ENERGY 2 / RHYTHM 2 / MOTION 1.

| Dial | Nilai | Penjelasan Penerapan |
|---|---|---|
| **ENERGY** | `2` (Balanced) | Hangat dan ramah untuk klien kreatif, namun tetap tertib dan tepercaya saat menampilkan dokumen komersial (Proposal/SOW, Invoice, UAT, dan BAST). |
| **RHYTHM** | `2` (Consistent with deliberate breaks) | Formulir dan tabel kerja konsisten agar mudah diprediksi, dengan variasi kontras jelas pada banner komersial gelap (`--dark`), ringkasan antrean, dan panel cetak. |
| **MOTION** | `1` (Hover & state transitions only) | Transisi halus `cubic-bezier(0.22, 1, 0.36, 1)` berdurasi `160ms` sampai `220ms` hanya pada hover, fokus keyboard, perpindahan tab, dan buka/tutup modal. Tidak ada animasi dekoratif, looping, atau scroll-reveal. |

### Lima Pengungkit Visual (Levers)

1. **Satu titik fokus per layar**: Setiap tampilan menonjolkan satu aksi utama (misalnya tombol kirim tahap aktif di Stage 0, tombol simpan/submit pada tab klien, atau tombol konversi/simpan pada Workspace Pengembang).
2. **Kontras hierarki**: Judul editorial `Fraunces` berukuran besar berpasangan dengan label dan data `Plus Jakarta Sans` yang rapat serta angka `tabular-nums`.
3. **Ruang kosong sebagai struktur**: Padding kartu `20px` sampai `24px` dan jarak antar seksi `20px` memisahkan kelompok informasi tanpa perlu kotak berlapis.
4. **Satu aksen yang disengaja**: Warna terracotta (`#C24E32`) digunakan terukur untuk tombol aksi primer, indikator fokus/aktif, dan aksen garis pembuka banner, bukan memenuhi seluruh halaman.
5. **Motif identitas**: Permukaan kartu kertas bersih (`#FFFDF9`) di atas latar krem kertas hangat (`#FAF6F0`), dipadukan garis tepi tinta hangat (`#948577`) dan banner komersial gelap (`#2A211C`) beraksen terracotta.

---

## 3. Sistem Token Warna & Verifikasi Kontras (`contrast-check.py`)

Sesuai aturan antislop **R-29**, palet aktif dibatasi pada warna inti hangat (krem kertas sebagai dasar netral, tinta gelap hangat sebagai kontras utama, dan 1 aksen terracotta) ditambah warna semantik status yang selaras (`OK`, `Warn`, `Err`, `Info`).

### 3.1 Token Inti & Permukaan

| Token CSS | Hex | Peran & Tujuan (R-31) |
|---|---|---|
| `--bg` | `#FAF6F0` | Latar halaman krem kertas hangat; mengurangi silau putih murni dan memberi nuansa studio cetak butik. |
| `--card` | `#FFFDF9` | Permukaan kartu utama, modal, dan lembar cetak SOW/Invoice; kontras bersih tanpa memutus kehangatan kertas. |
| `--subtle` | `#F2ECE1` | Permukaan sekunder untuk header tabel, zona pratinjau, dan blok catatan pengembang. |
| `--ink` | `#2A211C` | Tinta gelap kecokelatan untuk teks utama; lebih hangat dan selaras dengan kertas krem daripada hitam murni `#000000`. |
| `--muted` | `#61534A` | Teks deskripsi, label metadata, dan placeholder informatif; tetap terbaca jelas di atas krem maupun kartu. |
| `--accent` | `#C24E32` | Terracotta / bata hangat untuk tombol aksi primer, ring fokus, dan aksen garis identitas. |
| `--accent-ink` | `#A63D25` | Terracotta pekat untuk teks tautan dan teks aksen di atas `--bg`/`--card`/`--subtle`, sekaligus warna hover tombol primer. |
| `--accent-tint` | `#FBECE7` | Sapuan terracotta lembut untuk sorotan item terpilih, banner undangan, dan latar kartu aktif ringan. |
| `--dark` | `#2A211C` | Permukaan gelap hangat untuk `.commercial-banner` dan `.step-pill.active` agar penanda status utama langsung terbaca. |
| `--dark-hover` | `#3F322B` | Keadaan hover untuk tombol sekunder gelap. |
| `--subtle-border` | `#7A6B60` | Garis tepi input form, tombol sekunder, dan kontrol interaktif agar batas elemen mencapai rasio non-teks di atas 3:1. |
| `--line` | `#948577` | Garis tepi kartu, pembatas baris tabel, dan pemisah seksi dengan kontras non-teks di atas 3:1. |

### 3.2 Token Semantik Status (`OK`, `Warn`, `Err`, `Info`)

| Status | Latar (`--*-bg`) | Teks (`--*-ink`) | Border (`--*-border`) | Makna Fungsional |
|---|---|---|---|---|
| **OK** | `#EDF7F1` | `#1E6B45` | `#3B8C62` | Disetujui (`APPROVED`), Lunas (`PAID`), Selesai (`DONE`), koneksi aktif. |
| **Warn** | `#FDF3E7` | `#8C4312` | `#B86B2B` | Draf (`DRAFT`), Menunggu Verifikasi (`VERIFYING`), Menunggu Review (`PENDING_REVIEW`). |
| **Err** | `#FDECEC` | `#A82424` | `#C74C4C` | Perlu Revisi (`REVISION_NEEDED`), Jatuh Tempo (`OVERDUE`), validasi gagal/error. |
| **Info** | `#EAF4F7` | `#1F5B70` | `#3C7D94` | Petunjuk alur kerja, informasi unggah Drive, dan catatan bantu netral-informatif. |

### 3.3 Hasil Pengujian Kontras Resmi (`contrast-check.py`)

Seluruh pasangan teks dan komponen non-teks di bawah ini telah diuji langsung menggunakan `contrast-check.py` (standar WCAG AA: `>= 4.5:1` teks normal, `>= 3.0:1` teks besar dan batas komponen non-teks WCAG 1.4.11):

| Pasangan Warna (Depan vs Latar) | Konteks Penggunaan | Rasio | Teks Normal (4.5:1) | Besar / Non-Teks (3.0:1) |
|---|---|---|---|---|
| `#2A211C` vs `#FAF6F0` | `--ink` di atas `--bg` | `14.64:1` | PASS | PASS |
| `#2A211C` vs `#FFFDF9` | `--ink` di atas `--card` | `15.51:1` | PASS | PASS |
| `#2A211C` vs `#F2ECE1` | `--ink` di atas `--subtle` | `13.40:1` | PASS | PASS |
| `#2A211C` vs `#FBECE7` | `--ink` di atas `--accent-tint` | `13.70:1` | PASS | PASS |
| `#61534A` vs `#FAF6F0` | `--muted` di atas `--bg` | `6.86:1` | PASS | PASS |
| `#61534A` vs `#FFFDF9` | `--muted` di atas `--card` | `7.27:1` | PASS | PASS |
| `#61534A` vs `#F2ECE1` | `--muted` di atas `--subtle` | `6.28:1` | PASS | PASS |
| `#FFFDF9` vs `#C24E32` | Teks tombol primer di atas `--accent` | `4.67:1` | PASS | PASS |
| `#FFFFFF` vs `#C24E32` | Putih murni di atas `--accent` | `4.74:1` | PASS | PASS |
| `#FFFDF9` vs `#A63D25` | Teks tombol primer saat hover (`--accent-hover`) | `6.23:1` | PASS | PASS |
| `#A63D25` vs `#FAF6F0` | Tautan/teks aksen (`--accent-ink`) di atas `--bg` | `5.88:1` | PASS | PASS |
| `#A63D25` vs `#FFFDF9` | Tautan/teks aksen (`--accent-ink`) di atas `--card` | `6.23:1` | PASS | PASS |
| `#A63D25` vs `#F2ECE1` | Tautan/teks aksen (`--accent-ink`) di atas `--subtle` | `5.39:1` | PASS | PASS |
| `#A63D25` vs `#FBECE7` | Tautan/teks aksen (`--accent-ink`) di atas `--accent-tint` | `5.51:1` | PASS | PASS |
| `#E8DFD3` vs `#2A211C` | Subteks di dalam `.commercial-banner` (`--dark`) | `11.95:1` | PASS | PASS |
| `#7A6B60` vs `#FAF6F0` | Border input/tombol (`--subtle-border`) di atas `--bg` | `4.76:1` | PASS | PASS (non-teks) |
| `#7A6B60` vs `#FFFDF9` | Border input/tombol (`--subtle-border`) di atas `--card` | `5.04:1` | PASS | PASS (non-teks) |
| `#948577` vs `#FAF6F0` | Border kartu (`--line`) di atas `--bg` | `3.32:1` | Non-teks | PASS (non-teks) |
| `#948577` vs `#FFFDF9` | Border kartu (`--line`) di atas `--card` | `3.51:1` | Non-teks | PASS (non-teks) |
| `#1E6B45` vs `#EDF7F1` | `--ok-ink` di atas `--ok-bg` | `5.91:1` | PASS | PASS |
| `#3B8C62` vs `#EDF7F1` | `--ok-border` di atas `--ok-bg` | `3.75:1` | Non-teks | PASS (non-teks) |
| `#8C4312` vs `#FDF3E7` | `--warn-ink` di atas `--warn-bg` | `6.54:1` | PASS | PASS |
| `#B86B2B` vs `#FDF3E7` | `--warn-border` di atas `--warn-bg` | `3.70:1` | Non-teks | PASS (non-teks) |
| `#A82424` vs `#FDECEC` | `--err-ink` di atas `--err-bg` | `6.25:1` | PASS | PASS |
| `#C74C4C` vs `#FDECEC` | `--err-border` di atas `--err-bg` | `4.03:1` | Non-teks | PASS (non-teks) |
| `#1F5B70` vs `#EAF4F7` | `--info-ink` di atas `--info-bg` | `6.74:1` | PASS | PASS |
| `#3C7D94` vs `#EAF4F7` | `--info-border` di atas `--info-bg` | `4.12:1` | Non-teks | PASS (non-teks) |

Catatan implementasi CSS: Untuk teks tautan atau label terracotta di atas `--bg`, `--card`, maupun `--subtle`, wajib menggunakan `--accent-ink` (`#A63D25`, >= `5.39:1`) dan bukan `--accent` (`#C24E32`, karena `#C24E32` di atas `#FAF6F0` hanya `4.40:1`).

---

## 4. Tipografi (Pilihan Agen, Aturan R-06)

- **Status Pilihan**: Dipilih oleh agen atas mandat pengguna ("Bebas, sesuaikan dengan karakter studio kreatif hangat").
- **Heading / Display (`h1, h2, h3, .font-display, .brand-mark`)**: **`Fraunces`** (bobot `600`, `700`).
  - *Alasan (R-06 & R-31)*: `Fraunces` adalah soft editorial serif dengan terminal membulat yang memberi kehangatan, kepribadian studio kreatif butik, dan otoritas dokumen komersial (Proposal/SOW/BAST), sekaligus menghindari typeface default AI (`Inter`, `Geist`, `Space Grotesk`) maupun sans geometris kaku (`Archivo`).
- **Body / Kontrol / Tabel (`body, input, select, textarea, button, table`)**: **`Plus Jakarta Sans`** (bobot `400`, `500`, `600`, `700`).
  - *Alasan (R-06 & R-31)*: Dipertahankan karena sangat terbaca pada formulir panjang berbahasa Indonesia, mendukung `font-variant-numeric: tabular-nums` untuk kolom harga dan invoice IDR, serta memiliki lengkung huruf yang selaras dengan `Fraunces`.
- **Monospace Teknis (`.mono`, ID proyek, kode undangan, nomor rekening)**: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` ukuran `12px-13px` (dilarang dipakai sebagai heading besar dekoratif).
- **Skala & Aturan Teknis**:
  - `h1` / judul halaman utama: `clamp(1.375rem, 1.15rem + 1vw, 1.875rem)`, `line-height: 1.2`, `letter-spacing: -0.02em`.
  - `h2` / judul seksi kartu: `clamp(1.125rem, 1.02rem + 0.45vw, 1.35rem)`, `line-height: 1.3`.
  - Body teks: `15px` (`0.9375rem`), `line-height: 1.55`. Input form di mobile minimal `16px` untuk mencegah zoom otomatis iOS Safari.
  - Hindari teks label uppercase dengan `letter-spacing` ekstrem di luar label tabel ringkas (`0.04em` maksimal).

---

## 5. Bentuk, Radius, Elevasi, dan Gerak

### 5.1 Skala Radius Sedang (R-11)

Sesuai arah pengguna ("sudut membulat sedang") dan aturan R-11 (tidak menyeragamkan semua elemen menjadi pill):

- `--radius-lg: 14px`: Kartu utama (`.card`), dialog modal (`.modal-panel`), banner komersial (`.commercial-banner`).
- `--radius-md: 10px`: Sub-kartu (`.subcard`), alert, tombol (`.btn`), kolom input (`input, select, textarea`), tab navigasi (`.nav-tab`), dan toast.
- `--radius-sm: 6px`: Kotak kode kecil, thumbnail lampiran, dan tag internal.
- `--radius-pill: 999px`: Terbatas hanya pada badge status fungsional kecil (`.badge`, `.step-pill`, `.termin-chip`).

### 5.2 Elevasi & Shadow (R-12)

- **Lapisan Dasar Datar**: Halaman dan kartu kerja duduk rata di atas `--bg` memakai batas `--line` (`1px solid var(--line)`) tanpa shadow agar ruang kerja panjang terasa tenang dan seperti dokumen kertas rapi.
- **Lapisan Mengambang Terbatas**: Shadow halus hangat `0 12px 32px rgba(42, 33, 28, 0.14)` hanya digunakan pada `.modal-panel` dan `.toast` agar posisi mengambang di atas backdrop terbaca jelas.
- **Tanpa Glow & Tanpa Grid Dekoratif**: Tidak ada box-shadow neon/glow (R-13), tidak ada backdrop blur bertumpuk (R-10), dan tidak ada pola grid/titik latar belakang (R-07).

### 5.3 Aturan Gerak & Aksesibilitas (R-19, R-32)

- **Kurva & Durasi**: `transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);`
- **Cakupan Gerak**: Hanya pada hover tombol/kartu klik, transisi tab aktif, serta buka/tutup dialog modal. Dilarang menambahkan animasi floating, bounce, atau fade-up berulang pada scroll.
- **Reduced Motion**: Wajib menyertakan `@media (prefers-reduced-motion: reduce)` untuk menonaktifkan transisi jika pengguna memilih gerak minimal.
- **Focus Indicator (R-32)**: Seluruh elemen interaktif termasuk `input`, `select`, `textarea`, `button`, `a`, dan `[tabindex]` menggunakan `:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }` tanpa pernah ditimpa oleh `outline: none` atau transparansi lemah.

---

## 6. Tata Letak Responsif, Cetak, dan Status Aset (R-03, R-23)

- **Mobile & Tablet (`375px` & `768px`)**:
  - Header di bawah `768px` tidak menggunakan blok sticky setinggi 220px; navigasi halaman di layar sempit memakai kontrol pemilih halaman atau bilah tab dengan indikator gulir yang jelas agar tidak memotong tab tanpa petunjuk.
  - Seluruh tombol, tautan aksi tabel, dan tab memiliki area sentuh minimal `44x44px`.
  - Tabel reflow (`375px` sampai `959px` pada tabel padat seperti Invoice dan Leads) menjaga seluruh link aksi tetap terbaca utuh tanpa penyempitan di bawah `44px`.
- **Tampilan Cetak (`@media print`)**:
  - Dokumen SOW/Proposal, Invoice, dan BAST dicetak di atas kertas putih `#FFFFFF` dengan tinta gelap `#2A211C`, menyembunyikan navigasi, banner review sementara, dan tombol aksi kanvas.
- **PWA Manifest (`manifest.webmanifest`) & Meta**:
  - `theme_color`: `#2A211C` (selaras `--dark`)
  - `background_color`: `#FAF6F0` (selaras `--bg`)

---

## 7. Logo & Ilustrasi (Keputusan Pengguna Fase 2, Terverifikasi R-23 / R-22)

1. **Logo Resmi Studio (`assets/img/logo-192.png` dan `assets/img/logo-512.png`)**:
   - Dihasilkan dari aset identitas milik pengguna (monogram perisai `"SA"` metalik di atas latar slate gelap) berukuran `192x192` PNG dan `512x512` PNG untuk header, lembar cetak, favicon, `apple-touch-icon`, dan manifest PWA.
   - Ditampilkan sebagai ubin persegi bersudut `--radius-md` (`10px`) dengan ukuran `40px` pada header workspace (menggunakan `alt=""` karena nama studio ditampilkan bersebelahan di elemen teks) dan `56px` pada lembar cetak Proposal/Invoice/BAST.
   - Nuansa slate/dingin pada perisai monogram tetap dipertahankan di dalam bingkai ubin logo sesuai identitas pemilik dan berpadu kontras dengan aksen terracotta antarmuka.
2. **Ilustrasi Garis Playful (`tpl-illus-empty`, `tpl-illus-success`, `tpl-illus-error`)**:
   - Disimpan sebagai tiga `<template>` SVG inline di `index.html` untuk mencegah duplikasi markup:
     - `tpl-illus-empty`: dipakai pada tampilan data kosong (`U.renderEmptyState`).
     - `tpl-illus-success`: dipakai pada halaman sukses pengajuan Stage 0 (`#intake-success-illus`).
     - `tpl-illus-error`: dipakai pada tampilan gangguan koneksi/muat data (`U.renderErrorState`).
   - Spesifikasi visual: garis tinta gelap `#2A211C` (`stroke-width: 1.5px`) dengan satu aksen terracotta `#C24E32`, lebar maksimal `120px`, atribut `aria-hidden="true"`, dan tanpa animasi dekoratif (selaras dial `MOTION: 1` dan alasan fungsional R-22 untuk menandai kondisi kosong, sukses, atau galat secara ramah).

