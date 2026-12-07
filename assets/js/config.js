/**
 * Global configuration, lifecycle pages, modular data blocks, and default Service Blueprints.
 */

window.AgencyHubConfig = {
  APP_VERSION: '2.0.0',
  DEFAULT_AGENCY_NAME: 'Agency Hub Studio',
  DEFAULT_AGENCY_TAGLINE: 'Portal Permintaan & Pengelolaan Proyek Klien',
  ROOT_DRIVE_FOLDER_ID: '1VGmPryh-6vOveD7knxisdwwh2QeiIiaY',
  ROOT_DRIVE_FOLDER_URL: 'https://drive.google.com/drive/folders/1VGmPryh-6vOveD7knxisdwwh2QeiIiaY',
  // Isi dengan URL Web App (/exec) dari Google Apps Script Anda setelah di-deploy,
  // atau atur langsung dari Workspace Pengembang -> Pengaturan & GAS.
  DEFAULT_PORTAL_API_URL: 'https://script.google.com/macros/s/AKfycbwGELh4b-uozPebzDgyHUKWYVerxv31VTC7YYxxSUODok2EIS7BWWSg8HxffCADSuwObQ/exec',
  LOCAL_API_URL_KEY: 'agency_hub_gas_url_v1',
  LOCAL_MOCK_KEY: 'agency_hub_mock_db_v2',

  PAGES: [
    { key: 'kickoff', label: '1. Progres & Panduan', desc: 'Tahapan pengerjaan proyek serta tautan pratinjau dan website resmi.' },
    { key: 'proposal', label: '2. Proposal & Kesepakatan', desc: 'Rincian pekerjaan, nilai investasi, dan tanda tangan persetujuan.' },
    { key: 'revisi', label: '3. Permintaan Perubahan', desc: 'Peninjauan hasil pekerjaan serta pengajuan tambah, kurang, atau revisi.' },
    { key: 'data', label: '4. Pengisian Data & Materi', desc: 'Pengumpulan profil usaha, konten, domain, dan unggah aset ke Google Drive.' },
    { key: 'invoice', label: '5. Tagihan & Pembayaran', desc: 'Rincian tagihan bertahap, cetak PDF, dan unggah bukti transfer.' },
    { key: 'uat', label: '6. Uji Coba & Persetujuan', desc: 'Pemeriksaan tampilan dan uji fungsi pratinjau sebelum peluncuran.' },
    { key: 'golive', label: '7. Persiapan Peluncuran', desc: 'Daftar periksa kesiapan domain, keamanan HTTPS, dan peluncuran.' },
    { key: 'bast', label: '8. Serah Terima & Garansi', desc: 'Berita Acara Serah Terima hasil proyek, akses penuh, dan masa garansi.' }
  ],

  DATA_BLOCK_CATALOG: [
    {
      id: 'brand_identity',
      title: 'Identitas Brand & Kontak Resmi',
      desc: 'Nama usaha, slogan, warna utama, nomor WhatsApp, email, dan alamat kantor.'
    },
    {
      id: 'domain_hosting',
      title: 'Domain, Hosting & Akses Pengelola',
      desc: 'Nama alamat website (.com/.id), penyedia layanan, dan catatan pengelola.'
    },
    {
      id: 'sitemap_pages',
      title: 'Daftar Menu & Halaman Website',
      desc: 'Daftar halaman menu beserta isi dan tujuan tiap halaman.'
    },
    {
      id: 'copy_services',
      title: 'Daftar Layanan, Produk & Tanya-Jawab',
      desc: 'Materi layanan unggulan, penjelasan singkat, dan keunggulan utama.'
    },
    {
      id: 'visual_assets',
      title: 'Logo, Foto & Dokumen Pendukung (Drive)',
      desc: 'Unggah logo resolusi tinggi, foto tim/kantor, brosur PDF, atau materi lainnya.'
    },
    {
      id: 'seo_tracking',
      title: 'Optimasi Google (SEO) & Analitik',
      desc: 'Judul website di Google, deskripsi singkat, dan ID pelacakan pengunjung opsional.'
    }
  ],

  DEFAULT_MILESTONES_SEED: [
    { phase: 'Tahap 0', title: 'Pengajuan Kebutuhan & Diskusi Awal', status: 'DONE', termin_badge: '', target_date: '', notes: 'Permintaan proyek diterima dan ruang lingkup awal ditetapkan.' },
    { phase: 'Tahap 1', title: 'Persetujuan Proposal & Uang Muka (DP)', status: 'IN_PROGRESS', termin_badge: 'DP 50%', target_date: '', notes: 'Tanda tangan Proposal/Kesepakatan dan pembayaran tagihan DP.' },
    { phase: 'Tahap 2', title: 'Pengumpulan Data & Materi Konten', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Pengisian data profil usaha dan unggah materi visual.' },
    { phase: 'Tahap 3', title: 'Perancangan Tampilan & Pembuatan Sistem', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Pembuatan desain responsif, susunan halaman, dan fitur utama.' },
    { phase: 'Tahap 4', title: 'Peninjauan Klien & Penyesuaian', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Peninjauan hasil pratinjau dan penyesuaian sesuai kesepakatan.' },
    { phase: 'Tahap 5', title: 'Uji Coba & Persetujuan Hasil', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Pemeriksaan fungsi dan tampilan bersama perwakilan klien.' },
    { phase: 'Tahap 6', title: 'Pelunasan & Peluncuran Website', status: 'PENDING', termin_badge: 'Pelunasan', target_date: '', notes: 'Pelunasan akhir, pengaturan domain resmi, dan peluncuran.' },
    { phase: 'Tahap 7', title: 'Serah Terima Resmi & Masa Garansi', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Penandatanganan Berita Acara Serah Terima dan aktivasi masa garansi.' }
  ],

  DEFAULT_BLUEPRINTS: [
    {
      blueprint_id: 'COMPANY_PROFILE',
      name: 'Website Company Profile Profesional',
      category: 'Company Profile',
      default_price: 'Rp 6.000.000',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: '10 - 14 Hari Kerja setelah materi konten lengkap',
      scope: {
        in_scope: [
          'Desain antarmuka kustom responsif untuk Desktop, Tablet, dan Mobile',
          'Halaman Beranda, Tentang Kami, Layanan/Produk, Portofolio/Klien, Artikel/FAQ, dan Kontak',
          'Integrasi formulir kontak, tautan WhatsApp langsung, dan peta lokasi Google Maps',
          'Optimasi kecepatan muat, struktur heading SEO on-page, dan metadata OpenGraph',
          'Pelatihan singkat pengelolaan konten & serah terima akses penuh ke klien'
        ],
        out_scope: [
          'Pembuatan logo perusahaan dari nol atau sesi pemotretan studio fisik',
          'Biaya langganan tahunan nama domain (.com/.id) dan hosting kecuali disepakati terpisah',
          'Penulisan artikel blog berkala setelah situs dipublikasikan ke produksi'
        ],
        deliverables: [
          { code: 'CP-01', name: 'Halaman Beranda & Hero Value Proposition' },
          { code: 'CP-02', name: 'Halaman Profil Perusahaan, Visi-Misi & Tim' },
          { code: 'CP-03', name: 'Katalog Layanan / Produk Unggulan Perusahaan' },
          { code: 'CP-04', name: 'Galeri Portofolio / Proyek & Testimoni Klien' },
          { code: 'CP-05', name: 'Halaman Kontak, Formulir Lead & Integrasi WhatsApp' },
          { code: 'CP-06', name: 'Konfigurasi SEO Dasar, Sitemap & Analitik' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Palet warna, logo, dan tipografi sesuai panduan identitas brand' },
          { id: 'DES-02', label: 'Tampilan Beranda, Tentang Kami, dan Layanan rapi di layar ponsel (375px)' },
          { id: 'DES-03', label: 'Keterbacaan teks, tombol CTA, dan navigasi menu utama konsisten' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Seluruh tautan navigasi header, footer, dan tombol CTA mengarah tepat' },
          { id: 'UAT-02', label: 'Tombol WhatsApp & formulir kontak mengirim pesan dengan format benar' },
          { id: 'UAT-03', label: 'Halaman portofolio, testimoni, dan FAQ tampil utuh tanpa gambar pecah' },
          { id: 'UAT-04', label: 'Peta lokasi, jam operasional, dan detail kontak perusahaan akurat' },
          { id: 'UAT-05', label: 'Metadata judul, deskripsi SEO, favicon, dan pratinjau link WhatsApp aktif' }
        ],
        golive: [
          'Domain utama terhubung ke server/hosting produksi dengan sertifikat SSL (HTTPS) aktif',
          'Seluruh alamat email formulir dan nomor WhatsApp tujuan mengarah ke tim resmi klien',
          'Akun admin CMS / repositori kode / kredensial hosting sudah diserahkan ke pemilik brand',
          'Pengecekan kecepatan halaman dan tautan rusak di perangkat seluler selesai'
        ],
        bast: [
          'Kode sumber / website Company Profile versi produksi yang telah disepakati',
          'Akses penuh dashboard pengelolaan, domain, atau repositori deploy',
          'Kumpulan aset visual final & dokumen panduan singkat pengelolaan konten',
          'Aktivasi masa garansi perbaikan bug selama 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'LANDING_PAGE',
      name: 'Landing Page Kampanye & Konversi',
      category: 'Landing Page',
      default_price: 'Rp 3.500.000',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: '5 - 7 Hari Kerja setelah materi penawaran lengkap',
      scope: {
        in_scope: [
          'Struktur copywriting & layout konversi 1 halaman terfokus (Hero, Masalah, Solusi, Bukti Sosial, Paket/Harga, FAQ, CTA)',
          'Desain responsif berkecepatan tinggi siap traffic iklan Meta / Google / TikTok Ads',
          'Integrasi tombol konversi WhatsApp dengan pesan terisi otomatis & formulir prospek',
          'Pemasangan Meta Pixel, TikTok Pixel, atau Google Analytics 4'
        ],
        out_scope: [
          'Pengelolaan budget iklan harian dan pembuatan materi video iklan berbayar',
          'Penambahan halaman katalog produk multi-kategori dan sistem keranjang belanja'
        ],
        deliverables: [
          { code: 'LP-01', name: 'Hero Banner, Headline Konversi & Tombol CTA Utama' },
          { code: 'LP-02', name: 'Blok Keunggulan Produk/Jasa & Alur Kerja' },
          { code: 'LP-03', name: 'Blok Testimoni, Studi Kasus & FAQ Penutup Keberatan' },
          { code: 'LP-04', name: 'Tabel Paket Penawaran & Integrasi Checkout/WhatsApp' },
          { code: 'LP-05', name: 'Pemasangan Pixel Tracking Iklan & Optimasi Kecepatan' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Hierarki visual headline, penawaran utama, dan CTA langsung terlihat di layar pertama' },
          { id: 'DES-02', label: 'Tampilan mobile (375px) nyaman dibaca tanpa gulir horizontal' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Semua tombol CTA mengarah ke formulir atau WhatsApp dengan teks pesan sesuai promo' },
          { id: 'UAT-02', label: 'Event tracking Pixel/GA4 tercatat saat tombol konversi diklik' },
          { id: 'UAT-03', label: 'Seksi testimoni, tabel paket harga, dan akordeon FAQ berfungsi normal' }
        ],
        golive: [
          'Domain atau subdomain kampanye aktif dengan HTTPS',
          'Uji klik CTA dari perangkat HP menuju WhatsApp admin berhasil',
          'ID Pixel iklan / Google Analytics terverifikasi aktif'
        ],
        bast: [
          'Landing Page produksi siap traffic iklan',
          'Akses pengelolaan halaman dan data analitik terverifikasi',
          'Garansi perbaikan teknis bug 14 - 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'CUSTOM_BLANK',
      name: 'Proyek Kustom / Web App / Konsultasi',
      category: 'Custom',
      default_price: 'Sesuai Penawaran Proposal',
      default_dp_percent: 'DP 50% / Pembayaran Bertahap',
      default_timeline: 'Menyesuaikan Kebutuhan & Ruang Lingkup',
      scope: {
        in_scope: [
          'Analisis alur usaha, perancangan tampilan, dan sistem sesuai rincian permintaan',
          'Pembuatan modul utama pada halaman pratinjau untuk ditinjau berkala oleh klien',
          'Pengujian fungsi menyeluruh sebelum peluncuran resmi serta panduan serah terima'
        ],
        out_scope: [
          'Penambahan fitur besar baru di luar kesepakatan Proposal tanpa pengajuan perubahan tertulis',
          'Biaya layanan pihak ketiga berbayar (server cloud, layanan API berbayar, domain) kecuali dicantumkan'
        ],
        deliverables: [
          { code: 'MOD-01', name: 'Fondasi Sistem, Login & Pengaturan Dasar' },
          { code: 'MOD-02', name: 'Modul Alur Kerja Utama Bisnis' },
          { code: 'MOD-03', name: 'Laporan / Dasbor & Integrasi Eksternal' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Tampilan rapi dan nyaman dibaca di komputer maupun ponsel' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Seluruh alur fitur utama sesuai kesepakatan berjalan normal' },
          { id: 'UAT-02', label: 'Validasi isian formulir, hak akses akun, dan penyimpanan data akurat' }
        ],
        golive: [
          'Website resmi aktif dengan keamanan HTTPS (SSL) dan pencadangan data berjalan',
          'Seluruh akun pengelola bawaan sudah diganti kata sandinya dan diserahkan ke klien'
        ],
        bast: [
          'Aplikasi versi resmi terpasang dan dapat diakses tim klien',
          'Kode sumber, panduan singkat, dan akses pengelola diterima klien',
          'Aktivasi masa garansi pemeliharaan sesuai kesepakatan Proposal'
        ]
      }
    }
  ]
};
