# RetroBOT.md (v5.0.0 - Gateway Stub)

Berkas ini adalah penanda aktivasi resmi (**Gateway Stub**) untuk protokol **RetroBOT Core v5.0.0** karya Sigit Adi (https://sigitadi.id) pada ruang kerja **Agency Hub Portal**.

## Status Workspace

- **Nama Proyek**: Agency Hub Portal
- **Versi Sistem**: 2.0.0 (terverifikasi hingga `R-088`)
- **Mode Kerja**: Jalur B (Proyek Eksisting) dengan protokol revisi dua tahap
- **Engine Utama**: Skill sistem `retrobot` (`~/.gemini/config/skills/retrobot/SKILL.md`)

## Peta Dokumen Perencanaan

1. [prd.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/prd.md): Spesifikasi kebutuhan produk berformat 2-Zona (Zona Atas: Blueprint Sistem target; Zona Bawah: Master Context dan kondisi aktif `v2.0.0` + `R-088`).
2. [revisi.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/revisi.md): Status revisi (`Tidak ada revisi tertunda`) dan ringkasan log eksekusi hingga `R-088`.
3. [DESIGN.md](file:///e:/My%20Drive/Project/Agency%20Hub%20Portal/DESIGN.md): Sistem desain Field Notes (`agency.sigitadi.id`), token warna terverifikasi kontras WCAG AA, 4 keluarga tipografi, komponen, ornamen, gerak, dan peta berkas.

## Aturan Gerbang Persetujuan & Companion Skills

- Setiap rencana perubahan atau fitur baru pada kode sumber wajib dituangkan terlebih dahulu ke `revisi.md` dan menunggu persetujuan tegas pengguna dengan mengetik **"OKE TERAPKAN"** sebelum menyunting berkas kode.
- Companion skills (`antislop`, `graphify`, `grill-me`, `swarm-planner`, `parallel-task`) dipilih otomatis sesuai matriks routing pada engine utama `retrobot` v5.0.0.
