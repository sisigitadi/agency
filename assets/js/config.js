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

  INVOICE_ITEM_CATALOG: [
    {
      label: 'DP Pengembangan (50%)',
      description: 'Uang Muka (DP) Implementasi Proyek Sesuai SOW',
      note: 'Pembayaran tahap awal untuk memulai pengerjaan proyek',
      qty: 1,
      unit_price: 3000000
    },
    {
      label: 'Katalog E-Commerce AryaStore',
      description: 'Modul Katalog Filter, Varian Ukuran & Tas Belanja WhatsApp',
      note: 'Mendukung filter produk, panduan ukuran, tas belanja & checkout concierge',
      qty: 1,
      unit_price: 4500000
    },
    {
      label: 'Setup Domain & SSL HTTPS',
      description: 'Registrasi Domain (.com/.id) & Konfigurasi SSL Produksi',
      note: 'Termasuk pengaturan DNS, SSL aktif & redirect WWW',
      qty: 1,
      unit_price: 350000
    },
    {
      label: 'Fitur Multi-Bahasa ID/EN',
      description: 'Implementasi Kamus & Pengalih Bahasa Indonesia / Inggris',
      note: 'Pengalih bahasa instan beserta terjemahan komponen utama',
      qty: 1,
      unit_price: 1500000
    },
    {
      label: 'Halaman Tambahan',
      description: 'Pembuatan Halaman Tambahan Kustom Responsif',
      note: 'Termasuk penyesuaian tata letak desktop & ponsel',
      qty: 1,
      unit_price: 500000
    },
    {
      label: 'Maintenance & SLA',
      description: 'Layanan Pemeliharaan, Backup & Pembaruan Bulanan',
      note: 'Pengecekan keamanan, cadangan data & penyesuaian konten minor',
      qty: 1,
      unit_price: 750000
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
      blueprint_id: 'ECOMMERCE_ARYASTORE',
      name: 'Website E-Commerce & Katalog Minimalis (Template AryaStore)',
      category: 'E-Commerce',
      default_price: 'Rp 12.500.000',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: '14 - 21 Hari Kerja setelah materi produk & foto lengkap',
      scope: {
        in_scope: [
          'Desain storefront galeri minimalis modern terinspirasi AryaStore (https://sisigitadi.github.io/AryaStore/) responsif di semua layar',
          'Katalog produk terkurasi dengan filter kategori/varian, bagian Baru Dilihat & Rekomendasi (You Might Also Like)',
          'Halaman/modal Panduan Ukuran Atelier (XS - 5XL), halaman showoff kolaborasi/event & paket bundel penawaran',
          'Tas Belanja interaktif + Checkout ke WhatsApp / Customer Service beserta pembuatan kode tiket pesanan & QR Code pelacakan',
          'Dukungan dwibahasa (Indonesia & Inggris), informasi wilayah/mata uang & halaman Kebijakan Toko',
          'Panel Admin pengelola katalog produk, stok/varian & ekspor laporan pesanan Excel (.xlsx)'
        ],
        out_scope: [
          'Sesi pemotretan studio fisik seluruh SKU produk serta penulisan deskripsi puluhan SKU dari nol',
          'Biaya langganan tahunan nama domain (.com/.id), server cloud, atau biaya transaksi payment gateway pihak ketiga',
          'Integrasi ongkos kirim live ekspedisi berbayar atau ERP gudang terpisah kecuali disepakati di Proposal'
        ],
        deliverables: [
          { code: 'EC-01', name: 'Storefront Beranda, Penawaran Terkurasi & Kolaborasi' },
          { code: 'EC-02', name: 'Katalog Produk dengan Filter, Detail Varian & Panduan Ukuran' },
          { code: 'EC-03', name: 'Tas Belanja (Cart), Baru Dilihat & Rekomendasi Produk' },
          { code: 'EC-04', name: 'Checkout WhatsApp Concierge, Tiket QR & Lacak Status Pesanan' },
          { code: 'EC-05', name: 'Sistem Multi-Bahasa ID/EN, Wilayah & Halaman Kebijakan' },
          { code: 'EC-06', name: 'Dashboard Pengelola Katalog & Ekspor Excel (.xlsx)' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Tipografi minimalis, kartu katalog galeri, dan identitas brand tampil tajam di desktop & HP' },
          { id: 'DES-02', label: 'Panel filter katalog, panduan ukuran (XS-5XL), dan laci tas belanja rapi di layar ponsel (375px)' },
          { id: 'DES-03', label: 'Bahasa Indonesia & Inggris (?lang=id / ?lang=en) terbaca konsisten di seluruh tombol dan label' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Filter kategori/varian produk menampilkan daftar SKU secara akurat dan cepat' },
          { id: 'UAT-02', label: 'Tambah/ubah/hapus item di Tas Belanja menghitung subtotal dengan tepat' },
          { id: 'UAT-03', label: 'Checkout mengarahkan pesan ringkasan ke WhatsApp Customer Service resmi brand' },
          { id: 'UAT-04', label: 'Fitur Lacak Status Pesanan & QR Code tiket pesanan tampil dan dapat dipindai' },
          { id: 'UAT-05', label: 'Panel Admin katalog & ekspor Excel (.xlsx) berfungsi tanpa kendala' }
        ],
        golive: [
          'Domain toko online aktif dengan sertifikat SSL HTTPS',
          'Nomor WhatsApp Concierge / CS dan email concierge resmi sudah terhubung',
          'Daftar produk awal, foto katalog berkualitas tinggi, dan kebijakan toko terunggah lengkap',
          'Pengujian alur belanja sampai halaman pelacakan pesanan di HP selesai 100%'
        ],
        bast: [
          'Website Toko Online E-Commerce AryaStore versi produksi beserta akses repositori / admin',
          'Panduan pembaruan produk katalog, harga varian, dan ekspor laporan pesanan Excel',
          'Aset visual final dan konfigurasi multi-bahasa ID/EN diterima penuh',
          'Aktivasi masa garansi perbaikan bug teknis selama 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'SAAS_PORTAL_APP',
      name: 'Aplikasi Web Operasional / Portal Layanan & SaaS',
      category: 'Web App',
      default_price: 'Rp 18.000.000',
      default_dp_percent: 'DP 40% / Termin 30% / Pelunasan 30%',
      default_timeline: '21 - 30 Hari Kerja',
      scope: {
        in_scope: [
          'Sistem autentikasi pengguna (Admin & Klien/Anggota) beserta kontrol hak akses peran',
          'Dasbor metrik utama, tabel filter interaktif, dan formulir input tervalidasi',
          'Ekspor laporan CSV / cetak PDF terstruktur serta penyimpanan file aman',
          'Notifikasi otomatis WhatsApp/Email/Telegram untuk pembaruan status transaksi'
        ],
        out_scope: [
          'Aplikasi mobile native Android/iOS terpisah di Play Store / App Store',
          'Biaya langganan cloud server / database pihak ketiga berbayar jangka panjang'
        ],
        deliverables: [
          { code: 'APP-01', name: 'Autentikasi, Peran Pengguna & Keamanan Sesi' },
          { code: 'APP-02', name: 'Dasbor Operasional & Manajemen Data Inti' },
          { code: 'APP-03', name: 'Alur Persetujuan, Notifikasi & Ekspor Laporan' },
          { code: 'APP-04', name: 'Uji Keamanan, Dokumentasi Admin & Deploy Produksi' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'visual_assets'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Navigasi dasbor, tabel responsif, dan formulir kerja mudah dipahami pengguna awam' },
          { id: 'DES-02', label: 'Kondisi kosong, status proses, dan pesan error tampil jelas tanpa merusak tata letak' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Login, ubah password, dan batas hak akses antar peran berjalan aman' },
          { id: 'UAT-02', label: 'Alur tambah, ubah, filter, dan hapus data inti tersimpan konsisten' },
          { id: 'UAT-03', label: 'Cetak laporan / ekspor dokumen dan notifikasi status terkirim dengan benar' }
        ],
        golive: [
          'Koneksi HTTPS, variabel kredensial produksi, dan pencadangan basis data aktif',
          'Password akun administrator bawaan diganti sebelum peluncuran'
        ],
        bast: [
          'Aplikasi web versi produksi terpasang lengkap dengan hak akses administrator penuh',
          'Panduan operasional harian tim dan dokumentasi alur sistem',
          'Aktivasi masa garansi pemeliharaan SLA 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'BOOKING_CLINIC_JASA',
      name: 'Website Usaha Jasa & Reservasi Jadwal / Konsultasi',
      category: 'Booking & Jasa',
      default_price: 'Rp 8.500.000',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: '10 - 14 Hari Kerja',
      scope: {
        in_scope: [
          'Profil usaha jasa / klinik / bengkel / konsultan lengkap dengan daftar layanan dan kisaran tarif',
          'Formulir reservasi / booking jadwal kunjungan dengan pilihan layanan, tanggal, dan konfirmasi otomatis ke WhatsApp',
          'Halaman profil tim spesialis/dokter, galeri hasil kerja, testimoni pelanggan, FAQ, dan peta lokasi cabang'
        ],
        out_scope: [
          'Sistem rekam medis terenkripsi standar rumah sakit atau integrasi mesin kasir fisik',
          'Pembuatan konten foto dan video testimoni pasien/klien dari nol'
        ],
        deliverables: [
          { code: 'BK-01', name: 'Beranda, Daftar Paket Jasa & Keunggulan Layanan' },
          { code: 'BK-02', name: 'Modul Booking Jadwal & Konfirmasi WhatsApp Otomatis' },
          { code: 'BK-03', name: 'Profil Tim, Testimoni, FAQ & Peta Lokasi' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Tombol Booking Jadwal menonjol di layar awal desktop maupun ponsel' },
          { id: 'DES-02', label: 'Kartu paket layanan & jam buka mudah dibaca calon pelanggan' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Formulir reservasi jadwal mengirim rincian tanggal, jam, dan layanan ke WhatsApp admin' },
          { id: 'UAT-02', label: 'Peta lokasi dan tombol rute Google Maps mengarah tepat' }
        ],
        golive: [
          'Domain dan SSL aktif serta nomor WhatsApp reservasi diverifikasi tim front-desk',
          'Jam operasional, harga jasa, dan profil tim sudah diperiksa final'
        ],
        bast: [
          'Website reservasi jasa aktif beserta panduan ubah daftar layanan & jadwal',
          'Aktivasi masa garansi bug teknis 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'PORTFOLIO_CREATIVE',
      name: 'Portofolio Studio Kreatif, Arsitek & Agensi',
      category: 'Portofolio',
      default_price: 'Rp 5.500.000',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: '7 - 12 Hari Kerja',
      scope: {
        in_scope: [
          'Tata letak editorial menonjolkan galeri karya terpilih, studi kasus, dan kategori disiplin kreatif',
          'Halaman detail studi kasus (tantangan, solusi, hasil visual resolusi tajam yang terkompresi cepat)',
          'Tombol unduh company deck PDF serta formulir permintaan proyek awal untuk calon klien'
        ],
        out_scope: [
          'Pembuatan animasi 3D WebGL berat atau pemotretan dokumentasi karya di lapangan',
          'Biaya domain dan penyimpanan media berbayar'
        ],
        deliverables: [
          { code: 'PF-01', name: 'Beranda Editorial & Showcase Karya Unggulan' },
          { code: 'PF-02', name: 'Filter Kategori Karya & Halaman Detail Studi Kasus' },
          { code: 'PF-03', name: 'Halaman Tentang Studio, Klien & Formulir Brief' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Komposisi gambar karya tajam namun ringan dan seimbang dengan teks editorial' },
          { id: 'DES-02', label: 'Galeri portofolio nyaman digeser di tablet & ponsel' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Filter kategori studi kasus dan tautan pratinjau berjalan lancar' },
          { id: 'UAT-02', label: 'Formulir permintaan proyek masuk ke email/WhatsApp studio tanpa error' }
        ],
        golive: [
          'Seluruh foto portofolio resolusi tinggi sudah dioptimasi & domain HTTPS aktif',
          'Tautan unduhan Company Profile PDF dan media sosial resmi terhubung'
        ],
        bast: [
          'Website portofolio studio aktif beserta panduan menambah studi kasus baru',
          'Aktivasi masa garansi teknis 30 hari kalender'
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
