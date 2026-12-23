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
  // Default angka klien; nilai aktif diatur pengembang di Pengaturan dan
  // dikirim backend/mock sebagai client_numbers. Ini hanya fallback.
  // Paket panduan & add-on berbayar (keputusan Sigit 22 Des 2026):
  // panduan dasar staff gratis termasuk serah terima; workshop/
  // pendampingan/video pilihan berbayar klien. Harga TIDAK ditanam di
  // kode: bawaan 0, developer mengisi di Pengaturan (ADDON_PRICE_*)
  // dan bisa menimpa per proyek di form proposal.
  ADDON_CATALOG: [
    { key: 'workshop_online', setting: 'ADDON_PRICE_WORKSHOP_ONLINE',
      label_id: 'Workshop Online untuk Staff', label_en: 'Online Staff Workshop',
      desc_id: 'Sesi Zoom per peran sampai staff bisa jalan sendiri, termasuk rekaman.',
      desc_en: 'Live online session per role until your staff can run it alone, recording included.' },
    { key: 'workshop_offline', setting: 'ADDON_PRICE_WORKSHOP_OFFLINE',
      label_id: 'Workshop Offline di Tempat Anda', label_en: 'On-site Staff Workshop',
      desc_id: 'Sesi tatap muka di lokasi Anda; batas peserta, durasi, dan transport disepakati tertulis di awal.',
      desc_en: 'Face-to-face session at your location; participants, duration, and transport agreed in writing upfront.' },
    { key: 'assistance', setting: 'ADDON_PRICE_ASSISTANCE',
      label_id: 'Pendampingan Pasca Go-Live', label_en: 'Post Go-Live Assistance',
      desc_id: 'Tanya jawab terjadwal sesudah serah terima, jembatan menuju perawatan berkala.',
      desc_en: 'Scheduled Q&A after handover, a bridge to ongoing maintenance.' },
    { key: 'video_tutorials', setting: 'ADDON_PRICE_VIDEO_TUTORIALS',
      label_id: 'Video Tutorial per Peran', label_en: 'Role Video Tutorials',
      desc_id: 'Video pendek per peran staff untuk onboarding dan pengingat kerja harian.',
      desc_en: 'Short videos per staff role for onboarding and daily reference.' }
  ],
  DEFAULT_CLIENT_NUMBERS: {
    sla_response_business_days: 1,
    sla_review_business_days: 1,
    proposal_validity_days: 14,
    client_session_max_hours: 12,
    stale_threshold_business_days: 1,
    magic_link_validity_days: 2
  },

  // Template pesan WhatsApp (pengembang -> klien & klien -> studio).
  // Teks aktif dapat diubah pengembang di Pengaturan (tersimpan di
  // Settings WA_TEMPLATES_JSON); ini hanya default. Placeholder:
  // {nama} {proyek} {nomor} {status} {aksi} {batas} {portal}
  // {total} {tahap} {sla} {validitas} {studio} {bank} {berlaku}
  // {berlaku} = kalimat masa berlaku magic link (template aksi klien).
  WA_TEMPLATE_META: [
    {
        "key": "lead_response",
        "group": "dev",
        "label_id": "Respons Lead Baru",
        "label_en": "New Lead Response"
    },
    {
        "key": "proposal_ready",
        "group": "dev",
        "label_id": "Proposal Siap Ditinjau",
        "label_en": "Proposal Ready"
    },
    {
        "key": "dp_invoice",
        "group": "dev",
        "label_id": "Invoice DP / Tagihan",
        "label_en": "Down Payment / Invoice"
    },
    {
        "key": "payment_verified",
        "group": "dev",
        "label_id": "Pembayaran Terverifikasi",
        "label_en": "Payment Verified"
    },
    {
        "key": "data_needed",
        "group": "dev",
        "label_id": "Data Dibutuhkan / Hasil Review",
        "label_en": "Data Needed / Review Result"
    },
    {
        "key": "progress_milestone",
        "group": "dev",
        "label_id": "Update Progres / Milestone",
        "label_en": "Progress / Milestone Update"
    },
    {
        "key": "completion",
        "group": "dev",
        "label_id": "Selesai / Pelunasan",
        "label_en": "Completion / Final Payment"
    },
    {
        "key": "event_reminder",
        "group": "dev",
        "label_id": "Pengingat Acara / Jadwal",
        "label_en": "Event / Schedule Reminder"
    },
    {
        "key": "document_ready",
        "group": "dev",
        "label_id": "Dokumen PDF Siap (Drive)",
        "label_en": "PDF Document Ready (Drive)"
    },
    {
        "key": "client_proposal_question",
        "group": "client",
        "label_id": "Klien: Tanya Proposal",
        "label_en": "Client: Proposal Question"
    },
    {
        "key": "client_payment_proof",
        "group": "client",
        "label_id": "Klien: Bukti Bayar Terkirim",
        "label_en": "Client: Payment Proof Sent"
    },
    {
        "key": "client_data_submitted",
        "group": "client",
        "label_id": "Klien: Data Terkirim",
        "label_en": "Client: Data Submitted"
    },
    {
        "key": "client_progress_question",
        "group": "client",
        "label_id": "Klien: Tanya Progres",
        "label_en": "Client: Progress Question"
    },
    {
        "key": "client_magic_link_request",
        "group": "client",
        "label_id": "Klien: Minta Link Portal Baru",
        "label_en": "Client: Request New Portal Link"
    },
    {
        "key": "client_completion_confirmation",
        "group": "client",
        "label_id": "Klien: Konfirmasi Selesai / Pelunasan",
        "label_en": "Client: Completion / Final Payment Confirmation"
    }
],
  WA_TEMPLATES_DEFAULT: {
        "lead_response": {
              "id": "Halo {nama}, permintaan {proyek} sudah saya terima.\n\n{aksi}.\n\nSaya kabari lagi maks. {sla} hari kerja ya.\n\nPortal proyek:\n{portal}\n\nKalau ada yang mau ditanyakan, chat aja ya.",
              "en": "Hi {nama}, I have received your {proyek} request.\n\n{aksi}.\n\nI will update you within {sla} business day(s).\n\nProject portal:\n{portal}\n\nJust message me here if you have any questions."
        },
        "proposal_ready": {
              "id": "Halo {nama}, proposal {proyek} sudah siap.\n\n{aksi} ya.\n\nBatasnya: {batas}\n\nPortal proposal:\n{portal}\n\n{berlaku}\n\nKalau ada yang mau ditanyakan, chat aja ya.",
              "en": "Hi {nama}, the {proyek} proposal is ready.\n\n{aksi}.\n\nDeadline: {batas}\n\nProposal portal:\n{portal}\n\n{berlaku}\n\nJust message me here if you have any questions."
        },
        "dp_invoice": {
              "id": "Halo {nama}, invoice {proyek} sudah siap.\n\nTotalnya {total}.\n\nJatuh tempo: {batas}\n\nTransfer ke: {bank}\n\nPortal pembayaran:\n{portal}\n\n{berlaku}\n\nKalau ada yang mau ditanyakan, chat aja ya.",
              "en": "Hi {nama}, the {proyek} invoice is ready.\n\nThe total is {total}.\n\nDue date: {batas}\n\nTransfer to: {bank}\n\nPayment portal:\n{portal}\n\n{berlaku}\n\nJust message me here if you have any questions."
        },
        "payment_verified": {
              "id": "Halo {nama}, pembayaran {proyek} sudah saya terima. Terima kasih ya.\n\nTotalnya {total}.\n\nSaya lanjutkan ke tahap berikutnya.\n\nPortal proyek:\n{portal}\n\nKalau ada yang mau ditanyakan, chat aja ya.",
              "en": "Hi {nama}, I have received your {proyek} payment. Thank you.\n\nThe total was {total}.\n\nI will continue to the next stage.\n\nProject portal:\n{portal}\n\nJust message me here if you have any questions."
        },
        "data_needed": {
              "id": "Halo {nama}, data {proyek} sudah bisa dilengkapi ya.\n\nBatasnya: {batas}\n\nPortal formulir:\n{portal}\n\n{berlaku}\n\nKalau ada yang mau ditanyakan, chat aja ya.",
              "en": "Hi {nama}, you can now complete the {proyek} data.\n\nDeadline: {batas}\n\nForm portal:\n{portal}\n\n{berlaku}\n\nJust message me here if you have any questions."
        },
        "progress_milestone": {
              "id": "Halo {nama}, progres {proyek} sekarang di tahap {tahap}.\n\nPortal proyek:\n{portal}\n\n{berlaku}\n\nKalau ada yang mau ditanyakan, chat aja ya.",
              "en": "Hi {nama}, {proyek} is now at the {tahap} stage.\n\nProject portal:\n{portal}\n\n{berlaku}\n\nJust message me here if you have any questions."
        },
        "completion": {
              "id": "Halo {nama}, {proyek} sudah masuk tahap penyelesaian.\n\nPelunasannya {total}.\n\nJatuh tempo: {batas}\n\nPortal proyek:\n{portal}\n\n{berlaku}\n\nKalau ada yang mau ditanyakan, chat aja ya.",
              "en": "Hi {nama}, {proyek} is now at the completion stage.\n\nThe final payment is {total}.\n\nDue date: {batas}\n\nProject portal:\n{portal}\n\n{berlaku}\n\nJust message me here if you have any questions."
        },
        "event_reminder": {
              "id": "Halo {nama}, pengingat jadwal {proyek} ya.\n\nTanggalnya: {batas}\n\nMohon konfirmasi lewat chat ini ya.\n\nPortal proyek:\n{portal}\n\n{berlaku}",
              "en": "Hi {nama}, a quick reminder about the {proyek} schedule.\n\nDate: {batas}\n\nPlease confirm in this chat.\n\nProject portal:\n{portal}\n\n{berlaku}"
        },
        "document_ready": {
              "id": "Halo {nama}, {dokumen} {proyek} sudah siap. Totalnya {total}.\n\nPDF {dokumen}: {drive}\n\nPortal proyek: {portal}\n\n{berlaku} Kalau ada yang mau ditanyakan, chat aja ya.",
              "en": "Hi {nama}, the {proyek} {dokumen} is ready. The total is {total}.\n\n{dokumen} PDF: {drive}\n\nProject portal: {portal}\n\n{berlaku} Just message me here if you have any questions."
        },
        "client_proposal_question": {
              "id": "Halo {studio}, saya {nama} dari {proyek}.\n\nSaya mau tanya soal proposalnya.\n\nPertanyaan saya:\n",
              "en": "Hi {studio}, I am {nama} from {proyek}.\n\nI have a question about the proposal.\n\nMy question:\n"
        },
        "client_payment_proof": {
              "id": "Halo {studio}, saya {nama} dari {proyek}.\n\nBukti pembayarannya sudah saya kirim di portal.\n\nTotalnya {total}.\n\nMohon dicek ya, terima kasih.",
              "en": "Hi {studio}, I am {nama} from {proyek}.\n\nI have sent the payment proof in the portal.\n\nThe total was {total}.\n\nPlease check it, thank you."
        },
        "client_data_submitted": {
              "id": "Halo {studio}, saya {nama} dari {proyek}.\n\nDatanya sudah saya kirim di portal.\n\nMohon dicek ya, terima kasih.",
              "en": "Hi {studio}, I am {nama} from {proyek}.\n\nI have sent the data in the portal.\n\nPlease check it, thank you."
        },
        "client_progress_question": {
              "id": "Halo {studio}, saya {nama} dari {proyek}.\n\nSaya mau tanya soal progresnya.\n\nPertanyaan saya:\n",
              "en": "Hi {studio}, I am {nama} from {proyek}.\n\nI have a question about the progress.\n\nMy question:\n"
        },
        "client_magic_link_request": {
              "id": "Halo {studio}, saya {nama} dari {proyek}.\n\nLink portal saya sudah tidak berlaku.\n\nMohon kirim link baru ya, terima kasih.",
              "en": "Hi {studio}, I am {nama} from {proyek}.\n\nMy portal link no longer works.\n\nPlease send me a new link, thank you."
        },
        "client_completion_confirmation": {
              "id": "Halo {studio}, saya {nama} dari {proyek}.\n\nPelunasannya {total}.\n\nMohon konfirmasi ya, terima kasih.",
              "en": "Hi {studio}, I am {nama} from {proyek}.\n\nThe final payment is {total}.\n\nPlease confirm, thank you."
        }
  },

  // Sidik jari default WA lama (formal/ringkasan/bullet). Template
  // tersimpan yang persis default lama otomatis memakai teks personal
  // baru; teks kustom pengembang tetap dipertahankan.
  WA_LEGACY_TEMPLATE_HASHES: {
    "lead_response": {
      "id": [
        "316592a0",
        "412e07d5",
        "6a5bec85",
        "aaa2d16e",
        "c2fe1fcf"
      ],
      "en": [
        "18703de7",
        "3581e631",
        "8e46d8cf",
        "a6526f3e",
        "c34e41ec"
      ]
    },
    "proposal_ready": {
      "id": [
        "40929308",
        "82e4fd37",
        "8f446350",
        "94371bf8",
        "a49466a0",
        "c286e598",
        "f898c437"
      ],
      "en": [
        "3156e164",
        "474d1f86",
        "96a4f30d",
        "99c5ec2f",
        "adeb889f",
        "b817da4b",
        "e59a88ad"
      ]
    },
    "dp_invoice": {
      "id": [
        "23ac86a0",
        "3c4d0447",
        "681d66a6",
        "73824462",
        "864d316b",
        "9f74d9c6",
        "d49d9b13"
      ],
      "en": [
        "084027ee",
        "51f5c888",
        "764a6b47",
        "899b0b51",
        "a39b8623",
        "ab8a8e70",
        "b2220490"
      ]
    },
    "payment_verified": {
      "id": [
        "442f2045",
        "5e8ddb42",
        "65b778a5",
        "81916904",
        "8b0eff07"
      ],
      "en": [
        "0001a44f",
        "0a72a36a",
        "8123b9ff",
        "e7492d84",
        "fcb6c79f"
      ]
    },
    "data_needed": {
      "id": [
        "0c54903f",
        "34869618",
        "424d8a1a",
        "443d5473",
        "82652e77",
        "a20e066f",
        "ff4cf75d"
      ],
      "en": [
        "0310649b",
        "2e05b08a",
        "6de16745",
        "a3cc435f",
        "a812000b",
        "f9ad7585",
        "fe29d044"
      ]
    },
    "progress_milestone": {
      "id": [
        "135e057c",
        "2d875c4f",
        "3b9d5e6c",
        "4130aba1",
        "5646ad7d",
        "8cd6e2c7",
        "9bbf8fc8"
      ],
      "en": [
        "15ebdfaa",
        "628ec77f",
        "6a747dd3",
        "724c1874",
        "77a5dc95",
        "7b9b0449",
        "ae255907"
      ]
    },
    "completion": {
      "id": [
        "2823710a",
        "3607f77b",
        "63c0249c",
        "81e9b75a",
        "b7c22f3f",
        "f4813ef7",
        "fc06210a"
      ],
      "en": [
        "15c280bc",
        "519a1d19",
        "9ef13da2",
        "a8dcbedb",
        "a8e27993",
        "e0eaee3b",
        "f31638e9"
      ]
    },
    "event_reminder": {
      "id": [
        "14cd7828",
        "3f8c9a85",
        "4718edfc",
        "4e0515cc",
        "5ff7f21a",
        "b887d0d3",
        "f195e258"
      ],
      "en": [
        "07609aa6",
        "2591526a",
        "368588cd",
        "47b2542f",
        "a25fc583",
        "a35fdd52",
        "ea41582b"
      ]
    },
    "client_proposal_question": {
      "id": [
        "085f6287",
        "41afcf74",
        "6317d626",
        "c5e4c1db",
        "fd8f77f6"
      ],
      "en": [
        "3ed4b2b1",
        "53ffff43",
        "91970be7",
        "d722f10d",
        "e8b49db5"
      ]
    },
    "client_payment_proof": {
      "id": [
        "57a148d3",
        "807624f4",
        "b4d7566e",
        "ef4edce5",
        "f9d68e5a"
      ],
      "en": [
        "2c75ed65",
        "619707c6",
        "794519da",
        "7f4b84ab",
        "a50007fa"
      ]
    },
    "client_data_submitted": {
      "id": [
        "17d7b116",
        "34dcf252",
        "727cc6d4",
        "c12b765c",
        "ea32977e"
      ],
      "en": [
        "3d1f98b7",
        "754e5522",
        "b1564a02",
        "e14c96e1",
        "e6c3848a"
      ]
    },
    "client_progress_question": {
      "id": [
        "247bd272",
        "31851d25",
        "3ff4acdf",
        "76b0b094",
        "a0eaa3bc"
      ],
      "en": [
        "03b76758",
        "257aa934",
        "2e1bd5b2",
        "6ccf28a9",
        "85601139"
      ]
    },
    "client_completion_confirmation": {
      "id": [
        "7b2c0599",
        "83ab2f9f",
        "8b2ead18",
        "b6264b70",
        "e259fdab"
      ],
      "en": [
        "0f6f2206",
        "2b258c44",
        "807b74f3",
        "ab0f93db",
        "e4790bc0"
      ]
    },
    "document_ready": {
      "id": [
        "d6014a12",
        "29a8d844",
        "380ff3f3",
        "447f49f5",
        "67fe9134",
        "cd373741",
        "c2b37d12",
        "7c6a8eeb"
      ],
      "en": [
        "eadcadc3",
        "2c9d5cc0",
        "372455e5",
        "5532b217",
        "5e33e3f4",
        "9471661a",
        "35949e75",
        "2720ab74"
      ]
    },
    "client_magic_link_request": {
      "id": [
        "aca569aa",
        "bcf8b945",
        "e73ce61f",
        "f46ef565"
      ],
      "en": [
        "07bfb260",
        "57cfe61a",
        "7e3fd254",
        "7f77d3f4"
      ]
    }
  },

  PAGES: [
    { key: 'kickoff', label: '1. Progres & Panduan', desc: 'Tahapan pengerjaan proyek serta tautan pratinjau dan website resmi.' },
    { key: 'proposal', label: '2. Proposal & Kesepakatan', desc: 'Rincian pekerjaan, nilai investasi, dan tanda tangan persetujuan.' },
    { key: 'invoice', label: '3. Tagihan & Pembayaran', desc: 'Rincian tagihan bertahap, cetak PDF, dan unggah bukti transfer.' },
    { key: 'data', label: '4. Pengisian Data & Materi', desc: 'Pengumpulan profil usaha, konten, domain, dan unggah aset ke Google Drive.' },
    { key: 'revisi', label: '5. Permintaan Perubahan', desc: 'Peninjauan hasil pekerjaan serta pengajuan tambah, kurang, atau revisi.' },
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
      label: 'DP Pengembangan',
      description: 'Uang Muka (DP) Implementasi Proyek Sesuai Kesepakatan',
      note: 'Pembayaran tahap awal untuk memulai pengerjaan proyek',
      qty: 1,
      unit_price: 0
    },
    {
      label: 'Katalog Toko Online / E-Commerce',
      description: 'Modul Katalog Filter, Varian Ukuran & Tas Belanja WhatsApp',
      note: 'Mendukung filter produk, panduan ukuran, tas belanja & pesan via WhatsApp',
      qty: 1,
      unit_price: 0
    },
    {
      label: 'Setup Domain & HTTPS',
      description: 'Registrasi Domain (.com/.id) & Konfigurasi Keamanan HTTPS',
      note: 'Termasuk pengaturan DNS, SSL aktif & redirect WWW',
      qty: 1,
      unit_price: 0
    },
    {
      label: 'Fitur Multi-Bahasa ID/EN',
      description: 'Implementasi Kamus & Pengalih Bahasa Indonesia / Inggris',
      note: 'Pengalih bahasa instan beserta terjemahan komponen utama',
      qty: 1,
      unit_price: 0
    },
    {
      label: 'Halaman Tambahan',
      description: 'Pembuatan Halaman Tambahan Kustom Responsif',
      note: 'Termasuk penyesuaian tata letak komputer & ponsel',
      qty: 1,
      unit_price: 0
    },
    {
      label: 'Pemeliharaan & Garansi',
      description: 'Layanan Pemeliharaan, Pencadangan & Pembaruan Bulanan',
      note: 'Pengecekan keamanan, cadangan data & penyesuaian konten minor',
      qty: 1,
      unit_price: 0
    }
  ],

  DEFAULT_MILESTONES_SEED: [
    { phase: 'Tahap 0', title: 'Pengajuan Kebutuhan & Diskusi Awal', status: 'DONE', termin_badge: '', target_date: '', notes: 'Permintaan proyek diterima dan ruang lingkup awal ditetapkan.', page_key: 'kickoff', enabled: true },
    { phase: 'Tahap 1', title: 'Persetujuan Proposal & Kesepakatan Kerja', status: 'IN_PROGRESS', termin_badge: '', target_date: '', notes: 'Tanda tangan Proposal/Kesepakatan dan konfirmasi ruang lingkup.', page_key: 'proposal', enabled: true },
    { phase: 'Tahap 2', title: 'Tagihan & Pembayaran (DP / Termin)', status: 'PENDING', termin_badge: 'DP 50%', target_date: '', notes: 'Pembayaran uang muka (DP) dan termin tagihan proyek sesuai kesepakatan.', page_key: 'invoice', enabled: true },
    { phase: 'Tahap 3', title: 'Pengumpulan Data & Materi Konten', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Pengisian data profil usaha dan unggah materi visual.', page_key: 'data', enabled: true },
    { phase: 'Tahap 4', title: 'Perancangan Tampilan & Pembuatan Sistem', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Pembuatan desain responsif, susunan halaman, dan fitur utama.', page_key: '', enabled: true },
    { phase: 'Tahap 5', title: 'Peninjauan Klien & Penyesuaian', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Peninjauan hasil pratinjau dan penyesuaian sesuai kesepakatan.', page_key: 'revisi', enabled: true },
    { phase: 'Tahap 6', title: 'Uji Coba & Persetujuan Hasil', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Pemeriksaan fungsi dan tampilan bersama perwakilan klien.', page_key: 'uat', enabled: true },
    { phase: 'Tahap 7', title: 'Pelunasan & Peluncuran Website', status: 'PENDING', termin_badge: 'Pelunasan', target_date: '', notes: 'Pelunasan akhir, pengaturan domain resmi, dan peluncuran.', page_key: 'golive', enabled: true },
    { phase: 'Tahap 8', title: 'Serah Terima Resmi & Masa Garansi', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Penandatanganan Berita Acara Serah Terima dan aktivasi masa garansi.', page_key: 'bast', enabled: true }
  ],

  // Pemetaan halaman topik sigitadi.id -> blueprint paket Agency Hub.
  SERVICE_TOPICS: {
    'narasumber': 'NARASUMBER_AI_CYBER',
    'audit-keamanan-website': 'AUDIT_KEAMANAN_WEBSITE',
    'ai-trainer': 'AI_TRAINER_LLM',
    'integrasi-ai': 'INTEGRASI_AI',
    'pembuatan-web-app': 'WEB_APP_MVP',
    'pembuatan-aplikasi-web': 'WEB_APP_MVP',
    'aplikasi-web': 'WEB_APP_MVP',
    'pembuatan-website': 'COMPANY_PROFILE',
    'website': 'COMPANY_PROFILE',
    'chatbot': 'CHATBOT_WHATSAPP_AI',
    'konsultan-wazuh-siem': 'KONSULTAN_WAZUH_SIEM',
    'pelatihan-prompt-engineering': 'PELATIHAN_PROMPT_ENGINEERING',
    'chatbot-whatsapp-ai': 'CHATBOT_WHATSAPP_AI',
    'keamanan-siber-umkm': 'KEAMANAN_SIBER_UMKM',
    'otomasi-workflow-ai': 'OTOMASI_WORKFLOW_AI',
    'jasa-evaluasi-llm': 'JASA_EVALUASI_LLM',
    'audit-seo-geo': 'AUDIT_SEO_GEO',
    'maintenance-retainer': 'MAINTENANCE_RETAINER',
    'konten-multimedia-ai': 'KONTEN_MULTIMEDIA_AI',
    'materi-presentasi': 'MATERI_PRESENTASI',
    'dashboard-data': 'DASHBOARD_DATA_BI'
  },

  // Paket web generasi awal selain Pembuatan Website (COMPANY_PROFILE,
  // kini layanan publik): tetap ada untuk proyek lama & pilihan internal,
  // disembunyikan dari intake publik agar pilihan tidak membingungkan.
  INTERNAL_BLUEPRINT_IDS: ['LANDING_PAGE', 'ECOMMERCE_STORE', 'SAAS_PORTAL_APP', 'BOOKING_CLINIC_JASA', 'PORTFOLIO_CREATIVE'],

  // Kustomisasi per jenis penawaran: keluarga, workflow, intake, invoice, menu aktif.
  BLUEPRINT_CUSTOMIZATION: {
  "NARASUMBER_AI_CYBER": {
    "family": "acara",
    "family_label": "Acara & Pelatihan",
    "invoice_model": "event",
    "invoice_label": "DP booking + pelunasan acara",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Booking Tanggal",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Persiapan Materi & Rundown",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Hari-H Penyampaian Sesi",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Materi & Dokumentasi Diserahkan",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan & Selesai",
        "page_key": "invoice",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Nama acara & penyelenggara",
      "Tanggal, jam, kota/online",
      "Estimasi peserta & profil audiens",
      "Topik diminta & durasi sesi",
      "Kebutuhan sertifikat/materi",
      "PIC acara"
    ],
    "routing_question": "Peserta praktik langsung atau hanya mendengar?",
    "routing_options": [
      "Hanya mendengar (narasumber)",
      "Praktik terbimbing (pelatihan prompt engineering)",
      "Belum tahu, minta rekomendasi"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "Data Acara & Materi",
      "revisi": "Materi & Dokumentasi"
    }
  },
  "PELATIHAN_PROMPT_ENGINEERING": {
    "family": "acara",
    "family_label": "Acara & Pelatihan",
    "invoice_model": "event",
    "invoice_label": "DP booking + pelunasan acara",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Booking Jadwal",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Kurikulum Mini & Data Peserta",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Sesi Pelatihan & Praktik",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Evaluasi Peserta & Materi",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan & Selesai",
        "page_key": "invoice",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Jumlah peserta & level",
      "Durasi jam/hari, online/offline",
      "Tools AI yang dipakai peserta",
      "Tujuan praktik per divisi"
    ],
    "routing_question": "Peserta praktik langsung atau hanya mendengar?",
    "routing_options": [
      "Praktik terbimbing (pelatihan)",
      "Hanya mendengar (narasumber)",
      "Belum tahu, minta rekomendasi"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "Data Peserta & Kurikulum",
      "revisi": "Evaluasi & Materi"
    }
  },
  "MATERI_PRESENTASI": {
    "family": "acara",
    "family_label": "Acara & Pelatihan",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Pengerjaan Materi",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Brief Topik, Audiens & Template",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Penyusunan Slide & Handout",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Review Materi",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan & Serah File",
        "page_key": "invoice",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Topik & audiens",
      "Durasi sesi",
      "Template brand penyelenggara",
      "Sumber materi dari klien"
    ],
    "routing_question": "Materi ini untuk sesi yang juga dibawakan tim kami?",
    "routing_options": [
      "Ya, add-on narasumber/pelatihan",
      "Tidak, materi mandiri"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "Brief Materi",
      "revisi": "Review Materi"
    }
  },
  "AUDIT_KEAMANAN_WEBSITE": {
    "family": "keamanan",
    "family_label": "Keamanan Siber",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Audit",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Izin Tertulis, URL & Akses Uji",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Pengujian Keamanan",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Laporan Temuan & Prioritas",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Presentasi Hasil & Pelunasan",
        "page_key": "invoice",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "URL & platform/CMS",
      "Izin tertulis pengujian",
      "Jendela waktu pengujian",
      "Kontak teknis",
      "Kebutuhan NDA"
    ],
    "routing_question": "Hasil akhir yang dibutuhkan?",
    "routing_options": [
      "Laporan temuan website (audit)",
      "Pendampingan dasar UMKM",
      "Pasang monitoring Wazuh"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "Izin & Akses Uji",
      "revisi": "Laporan Temuan"
    }
  },
  "KONSULTAN_WAZUH_SIEM": {
    "family": "keamanan",
    "family_label": "Keamanan Siber",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Implementasi",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Asesmen Infra & Log Source",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Instalasi & Tuning Rule",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Dashboard, Alert & Uji Deteksi",
        "page_key": "uat",
        "termin_badge": ""
      },
      {
        "title": "Handover, Pelatihan Admin & Pelunasan",
        "page_key": "bast",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Jumlah endpoint/server",
      "Infrastruktur & log source saat ini",
      "Kebutuhan compliance",
      "Akses admin"
    ],
    "routing_question": "Hasil akhir yang dibutuhkan?",
    "routing_options": [
      "Pasang monitoring Wazuh",
      "Laporan temuan website (audit)",
      "Pendampingan dasar UMKM"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": false,
      "uat": true,
      "golive": false,
      "bast": true
    },
    "page_labels": {
      "data": "Data Infrastruktur",
      "uat": "Uji Deteksi & Alert",
      "bast": "Handover & Pelatihan Admin"
    }
  },
  "KEAMANAN_SIBER_UMKM": {
    "family": "keamanan",
    "family_label": "Keamanan Siber",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Pendampingan",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Cek Kondisi Akun & Perangkat",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Perbaikan Dasar Prioritas",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Panduan Kebiasaan Aman",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan & Selesai",
        "page_key": "invoice",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Jumlah karyawan/perangkat",
      "Email & akun penting",
      "Backup saat ini",
      "Riwayat insiden"
    ],
    "routing_question": "Hasil akhir yang dibutuhkan?",
    "routing_options": [
      "Pendampingan dasar bahasa awam (UMKM)",
      "Audit teknis website",
      "Monitoring Wazuh"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "Data Usaha & Perangkat",
      "revisi": "Panduan Praktik Aman"
    }
  },
  "AI_TRAINER_LLM": {
    "family": "ai_data",
    "family_label": "AI & Data",
    "invoice_model": "recurring",
    "invoice_label": "Invoice berkala per periode",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "Kesepakatan Tarif & Jadwal",
        "page_key": "invoice",
        "termin_badge": "Berkala"
      },
      {
        "title": "Guideline & Akses Platform",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Pengerjaan Berkala",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Rekap Volume & Kualitas",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Invoice Berkala",
        "page_key": "invoice",
        "termin_badge": "Per periode"
      }
    ],
    "intake_fields": [
      "Platform & bahasa",
      "Volume tugas/jam",
      "Guideline penilaian",
      "Jadwal/shift",
      "Tarif per jam/tugas"
    ],
    "routing_question": "Bentuk kerjanya?",
    "routing_options": [
      "Jam kerja di platform (AI trainer, invoice berkala)",
      "Batch + laporan untuk produk klien (evaluasi LLM)"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "Guideline & Akses",
      "revisi": "Rekap Volume"
    }
  },
  "JASA_EVALUASI_LLM": {
    "family": "ai_data",
    "family_label": "AI & Data",
    "invoice_model": "batch",
    "invoice_label": "Pilot, DP batch, pelunasan",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "Pilot Contoh Kecil",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "DP Evaluasi Batch",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Evaluasi Batch",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Laporan Temuan & Revisi Rubrik",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan & Serah Dataset",
        "page_key": "invoice",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Model/produk yang dievaluasi",
      "Dataset/rubrik",
      "Jumlah pasangan prompt-respons",
      "Bahasa & format output",
      "Deadline batch"
    ],
    "routing_question": "Bentuk kerjanya?",
    "routing_options": [
      "Batch + laporan (evaluasi LLM)",
      "Jam kerja platform (AI trainer)"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "Dataset & Rubrik",
      "revisi": "Laporan Temuan"
    }
  },
  "INTEGRASI_AI": {
    "family": "ai_data",
    "family_label": "AI & Data",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Integrasi",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Data Sistem & Fitur AI",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Prototipe & Integrasi",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Uji Akurasi & Biaya Token",
        "page_key": "uat",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan, Handover & Garansi Bug",
        "page_key": "bast",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Aplikasi saat ini",
      "Fitur AI diinginkan",
      "API/provider",
      "Data sensitif?",
      "Volume pemakaian"
    ],
    "routing_question": "Hasil akhir yang disebut klien?",
    "routing_options": [
      "Fitur AI di sistem existing (integrasi)",
      "Chatbot WhatsApp",
      "Otomasi proses",
      "Aplikasi web baru"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": false,
      "uat": true,
      "golive": false,
      "bast": true
    },
    "page_labels": {
      "data": "Data Sistem",
      "uat": "Uji Akurasi",
      "bast": "Handover & Garansi"
    }
  },
  "OTOMASI_WORKFLOW_AI": {
    "family": "ai_data",
    "family_label": "AI & Data",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Otomasi",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Pemetaan Proses Manual",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Bangun Alur Otomasi",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Uji Proses & Pelatihan Pemakai",
        "page_key": "uat",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan & Pendampingan",
        "page_key": "bast",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Proses manual saat ini",
      "Tools yang dipakai",
      "Frekuensi & volume",
      "Siapa approver"
    ],
    "routing_question": "Hasil akhir yang disebut klien?",
    "routing_options": [
      "Otomasi proses existing",
      "Integrasi AI",
      "Chatbot WhatsApp",
      "Aplikasi web baru"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": false,
      "uat": true,
      "golive": false,
      "bast": true
    },
    "page_labels": {
      "data": "Peta Proses",
      "uat": "Uji Proses",
      "bast": "Pendampingan"
    }
  },
  "CHATBOT_WHATSAPP_AI": {
    "family": "ai_data",
    "family_label": "AI & Data",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Pembuatan Bot",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Data FAQ, Katalog & Nomor WA",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Bangun Bot & Basis Pengetahuan",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Uji Percakapan",
        "page_key": "uat",
        "termin_badge": ""
      },
      {
        "title": "Go-Live Nomor & Pelatihan Admin",
        "page_key": "golive",
        "termin_badge": "Pelunasan"
      },
      {
        "title": "Serah Terima & Garansi",
        "page_key": "bast",
        "termin_badge": ""
      }
    ],
    "intake_fields": [
      "Nomor WA bisnis",
      "Katalog/FAQ",
      "Jam operasional",
      "Eskalasi ke manusia",
      "Bahasa"
    ],
    "routing_question": "Hasil akhir yang disebut klien?",
    "routing_options": [
      "Chatbot WhatsApp",
      "Integrasi AI lain",
      "Otomasi workflow"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": false,
      "uat": true,
      "golive": true,
      "bast": true
    },
    "page_labels": {
      "data": "FAQ & Katalog",
      "uat": "Uji Percakapan",
      "golive": "Go-Live Nomor"
    }
  },
  "COMPANY_PROFILE": {
    "family": "web",
    "family_label": "Website & Aplikasi",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      { "title": "Pengajuan & Discovery", "page_key": "kickoff", "termin_badge": "" },
      { "title": "Proposal & Kesepakatan", "page_key": "proposal", "termin_badge": "" },
      { "title": "DP Pembuatan Website", "page_key": "invoice", "termin_badge": "DP 50%" },
      { "title": "Data, Materi & Halaman Website", "page_key": "data", "termin_badge": "" },
      { "title": "Desain & Pembuatan Website", "page_key": "", "termin_badge": "" },
      { "title": "Review Klien & Revisi", "page_key": "revisi", "termin_badge": "" },
      { "title": "Uji Tampilan & Konten", "page_key": "uat", "termin_badge": "" },
      { "title": "Pelunasan & Peluncuran Website", "page_key": "golive", "termin_badge": "Pelunasan" },
      { "title": "Serah Terima & Garansi", "page_key": "bast", "termin_badge": "" }
    ],
    "intake_fields": [
      "Jenis website: profil, landing page, portofolio, toko online, atau jasa/booking",
      "Halaman yang dibutuhkan",
      "Materi & aset yang sudah ada",
      "Tujuan pemasaran website",
      "Domain/hosting"
    ],
    "routing_question": "Hasil akhir yang disebut klien?",
    "routing_options": [
      "Website profil/landing/portofolio",
      "Toko online/katalog",
      "Aplikasi web (sistem/dashboard)"
    ],
    "active_pages": {
      "kickoff": true, "proposal": true, "invoice": true, "data": true,
      "revisi": true, "uat": true, "golive": true, "bast": true
    },
    "page_labels": {
      "data": "Data & Materi Website",
      "uat": "Uji Website",
      "golive": "Peluncuran Website"
    }
  },
  "WEB_APP_MVP": {
    "family": "web",
    "family_label": "Website & Aplikasi",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Pengembangan",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Pengumpulan Data & Materi",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Perancangan & Pembuatan Sistem",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Review Klien",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Uji Coba & Persetujuan",
        "page_key": "uat",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan & Peluncuran",
        "page_key": "golive",
        "termin_badge": "Pelunasan"
      },
      {
        "title": "Serah Terima & Garansi",
        "page_key": "bast",
        "termin_badge": ""
      }
    ],
    "intake_fields": [
      "Siapa pengguna & peran aksesnya",
      "Data apa yang diolah",
      "Proses/alur kerja yang mau dirapikan",
      "Pilihan paket: MVP, Standar, atau Lengkap",
      "Domain/hosting"
    ],
    "routing_question": "Hasil akhir yang disebut klien?",
    "routing_options": [
      "Aplikasi web baru (sistem/dashboard)",
      "Dashboard data saja",
      "Integrasi AI ke sistem existing"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": true,
      "golive": true,
      "bast": true
    },
    "page_labels": {}
  },
  "AUDIT_SEO_GEO": {
    "family": "visibilitas",
    "family_label": "Visibilitas & Pertumbuhan",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Audit",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "URL, Keyword & Akses GSC/GA4",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Audit SEO/GEO & AI Search",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Laporan Temuan & Prioritas",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Presentasi & Pelunasan",
        "page_key": "invoice",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "URL website",
      "Keyword/topik target",
      "Kompetitor",
      "Akses Search Console/Analytics"
    ],
    "routing_question": "Kebutuhan utamanya?",
    "routing_options": [
      "Diagnosis & prioritas (audit SEO/GEO)",
      "Bangun/rombak website",
      "Maintenance berkala"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "URL & Akses Analitik",
      "revisi": "Laporan Temuan"
    }
  },
  "MAINTENANCE_RETAINER": {
    "family": "retainer",
    "family_label": "Retainer & Pendampingan",
    "invoice_model": "recurring",
    "invoice_label": "Invoice berkala per periode",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "Invoice Periode Pertama",
        "page_key": "invoice",
        "termin_badge": "Bulanan"
      },
      {
        "title": "Akses, Stack & Jadwal Backup",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Pemeliharaan & Pemantauan Jam Kerja",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Laporan Bulanan & Kuota Perubahan",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Invoice Periode Berikutnya",
        "page_key": "invoice",
        "termin_badge": "Bulanan"
      }
    ],
    "intake_fields": [
      "URL & stack",
      "Akses pengelola",
      "SLA jam kerja",
      "Kuota perubahan kecil"
    ],
    "routing_question": "Kebutuhan utamanya?",
    "routing_options": [
      "Pendampingan berkala (retainer)",
      "Perbaikan sekali jalan",
      "Bangun fitur baru"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "Akses & Jadwal",
      "revisi": "Laporan Bulanan"
    }
  },
  "KONTEN_MULTIMEDIA_AI": {
    "family": "konten",
    "family_label": "Konten & Multimedia",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Produksi",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Brief, Aset Brand & Naskah",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Konsep & Produksi",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Pratinjau & Revisi Terbatas (maks 2)",
        "page_key": "revisi",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan & Serah File Final",
        "page_key": "invoice",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Tujuan & platform",
      "Durasi & format",
      "Aset brand",
      "Naskah ada/tidak",
      "Hak pakai"
    ],
    "routing_question": "Konten ini untuk apa?",
    "routing_options": [
      "Explainer/lirik/edukasi AI-cyber",
      "Materi visual pelatihan",
      "Konten produk klien web/UMKM",
      "Konten sosmed umum (di luar ruang lingkup)"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": true,
      "uat": false,
      "golive": false,
      "bast": false
    },
    "page_labels": {
      "data": "Brief & Aset",
      "revisi": "Pratinjau & Revisi"
    }
  },
  "DASHBOARD_DATA_BI": {
    "family": "ai_data",
    "family_label": "AI & Data",
    "invoice_model": "dp",
    "invoice_label": "DP 50% / pelunasan 50%",
    "stages": [
      {
        "title": "Pengajuan & Discovery",
        "page_key": "kickoff",
        "termin_badge": ""
      },
      {
        "title": "Proposal & Kesepakatan",
        "page_key": "proposal",
        "termin_badge": ""
      },
      {
        "title": "DP Dashboard",
        "page_key": "invoice",
        "termin_badge": "DP 50%"
      },
      {
        "title": "Sumber Data & Definisi KPI",
        "page_key": "data",
        "termin_badge": ""
      },
      {
        "title": "Bangun Dashboard",
        "page_key": "",
        "termin_badge": ""
      },
      {
        "title": "Validasi Angka & Filter",
        "page_key": "uat",
        "termin_badge": ""
      },
      {
        "title": "Pelunasan, Handover & Panduan",
        "page_key": "bast",
        "termin_badge": "Pelunasan"
      }
    ],
    "intake_fields": [
      "Sumber data",
      "KPI yang dipantau",
      "Frekuensi update",
      "Pengguna dashboard"
    ],
    "routing_question": "Hasil akhir yang disebut klien?",
    "routing_options": [
      "Dashboard laporan/KPI",
      "Aplikasi web transaksi",
      "Otomasi laporan"
    ],
    "active_pages": {
      "kickoff": true,
      "proposal": true,
      "invoice": true,
      "data": true,
      "revisi": false,
      "uat": true,
      "golive": false,
      "bast": true
    },
    "page_labels": {
      "data": "Sumber Data & KPI",
      "uat": "Validasi Angka",
      "bast": "Handover & Panduan"
    }
  }
},

  DEFAULT_BLUEPRINTS: [
    {
      blueprint_id: 'COMPANY_PROFILE',
      name: 'Pembuatan Website',
      category: 'Website & Aplikasi',
      default_price: 'Ditentukan Setelah Discovery Brief',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: 'Menyesuaikan Hasil Discovery Brief',
      scope: {
        in_scope: [
          'Jenis website ditentukan saat discovery: profil perusahaan, landing page promosi, portofolio, toko online/katalog, atau website jasa dengan pemesanan jadwal',
          'Desain website rapi dan otomatis menyesuaikan layar komputer, tablet, dan ponsel',
          'Halaman utama (Beranda), Tentang Perusahaan, Daftar Layanan/Produk, Galeri Hasil Kerja, Tanya Jawab, dan Kontak',
          'Formulir hubungi kami, tombol langsung ke WhatsApp admin, dan peta lokasi Google Maps',
          'Pengaturan dasar agar website cepat dibuka dan mudah ditemukan di pencarian Google',
          'Panduan singkat cara mengubah teks dan foto secara mandiri serta penyerahan akun lengkap'
        ],
        out_scope: [
          'Pembuatan logo perusahaan dari awal atau jasa foto produk langsung ke lokasi',
          'Biaya perpanjangan tahunan nama domain (.com/.id) dan sewa server kecuali disepakati terpisah',
          'Penulisan rutin artikel berita setelah website selesai diluncurkan'
        ],
        deliverables: [
          { code: 'CP-01', name: 'Halaman Utama & Pengenalan Keunggulan Usaha' },
          { code: 'CP-02', name: 'Halaman Profil Usaha, Visi-Misi & Tim' },
          { code: 'CP-03', name: 'Daftar Layanan / Produk Unggulan Perusahaan' },
          { code: 'CP-04', name: 'Galeri Portofolio Hasil Kerja & Testimoni Pelanggan' },
          { code: 'CP-05', name: 'Halaman Kontak, Peta Lokasi & Tombol WhatsApp' },
          { code: 'CP-06', name: 'Pengaturan Dasar Pencarian Google & Statistik Pengunjung' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Warna, logo, dan jenis huruf sudah sesuai dengan identitas usaha' },
          { id: 'DES-02', label: 'Tampilan seluruh halaman nyaman dibaca di layar ponsel tanpa terpotong' },
          { id: 'DES-03', label: 'Susunan menu dan tombol ajakan (hubungi/pesan) terlihat jelas' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Semua tombol menu dan tautan menuju halaman yang tepat' },
          { id: 'UAT-02', label: 'Tombol WhatsApp dan formulir kontak mengirim pesan dengan benar' },
          { id: 'UAT-03', label: 'Foto galeri, testimoni, dan daftar tanya jawab tampil utuh' },
          { id: 'UAT-04', label: 'Alamat usaha, jam buka, dan peta lokasi sudah akurat' },
          { id: 'UAT-05', label: 'Judul tab, ikon kecil website, dan pratinjau link saat dibagikan di WhatsApp muncul rapi' }
        ],
        golive: [
          'Alamat domain resmi terhubung dengan ikon gembok keamanan (HTTPS) aktif',
          'Email penerima pesan dan nomor WhatsApp sudah mengarah ke tim resmi Anda',
          'Seluruh akun pengelola dan akses domain sudah diserahkan ke pemilik usaha',
          'Pengecekan kecepatan buka website dan kesesuaian tampilan di ponsel selesai'
        ],
        bast: [
          'Website Profil Usaha versi resmi terpasang dan aktif online',
          'Akses penuh halaman pengelola konten dan domain diserahkan',
          'Kumpulan aset gambar final dan buku panduan singkat diterima',
          'Masa garansi perbaikan kendala teknis aktif 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'LANDING_PAGE',
      name: 'Halaman Promosi & Penawaran Produk (Landing Page)',
      category: 'Website & Aplikasi',
      default_price: 'Ditentukan Setelah Discovery Brief',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: 'Menyesuaikan Hasil Discovery Brief',
      scope: {
        in_scope: [
          'Halaman penawaran khusus 1 layar gulir lengkap (judul penawaran, masalah & solusi, bukti testimoni, paket penawaran, tanya jawab, dan tombol pesan)',
          'Desain ringan dan cepat dibuka untuk menerima pengunjung dari iklan media sosial maupun Google',
          'Tombol langsung menuju WhatsApp admin dengan isi pesan otomatis sesuai nama produk/promo',
          'Pemasangan kode pelacak statistik pengunjung dan klik tombol dari iklan'
        ],
        out_scope: [
          'Biaya saldo iklan harian dan pembuatan video promosi berbayar',
          'Pembuatan toko online banyak kategori dengan fitur keranjang belanja'
        ],
        deliverables: [
          { code: 'LP-01', name: 'Bagian Pembuka, Judul Utama & Tombol Pesan' },
          { code: 'LP-02', name: 'Penjelasan Manfaat Produk/Jasa & Cara Kerja' },
          { code: 'LP-03', name: 'Bagian Testimoni Pelanggan & Tanya Jawab Umum' },
          { code: 'LP-04', name: 'Daftar Pilihan Paket & Tombol Hubungi WhatsApp' },
          { code: 'LP-05', name: 'Pemasangan Statistik Iklan & Optimasi Kecepatan Buka' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Judul penawaran dan tombol pesan langsung terlihat jelas saat halaman dibuka' },
          { id: 'DES-02', label: 'Tampilan di layar ponsel nyaman dibaca tanpa geser kanan-kiri' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Semua tombol pesan mengarah ke WhatsApp / formulir dengan teks promo yang tepat' },
          { id: 'UAT-02', label: 'Catatan statistik klik tombol tercatat dengan benar' },
          { id: 'UAT-03', label: 'Bagian testimoni, daftar paket, dan tanya jawab berfungsi normal' }
        ],
        golive: [
          'Alamat website halaman promosi aktif dengan gembok keamanan HTTPS',
          'Uji coba klik tombol pesan langsung dari ponsel menuju WhatsApp berhasil',
          'Kode statistik pengunjung sudah terpasang aktif'
        ],
        bast: [
          'Halaman promosi siap digunakan untuk menerima trafik iklan',
          'Akses pengelolaan halaman dan data statistik telah diserahkan',
          'Masa garansi perbaikan kendala teknis aktif 14 - 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'ECOMMERCE_STORE',
      name: 'Toko Online & Katalog Produk (E-Commerce)',
      category: 'Website & Aplikasi',
      default_price: 'Ditentukan Setelah Discovery Brief',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: 'Menyesuaikan Hasil Discovery Brief',
      scope: {
        in_scope: [
          'Tampilan depan toko online modern minimalis yang nyaman dipakai belanja lewat ponsel maupun komputer',
          'Katalog produk rapi dengan filter kategori/varian, riwayat produk baru dilihat, dan saran produk terkait',
          'Halaman panduan ukuran pakaian/produk (XS - 5XL), halaman paket bundel hemat, dan galeri kolaborasi',
          'Tas Belanja interaktif + pemesanan langsung ke WhatsApp Admin dilengkapi nomor tiket pesanan & kode QR lacak status',
          'Pilihan dwibahasa (Indonesia & Inggris) serta halaman kebijakan pengiriman & pengembalian toko',
          'Halaman pengelola produk, stok/varian, dan unduh laporan pesanan ke Excel'
        ],
        out_scope: [
          'Jasa foto studio fisik untuk seluruh barang serta penulisan keterangan puluhan produk dari awal',
          'Biaya langganan nama domain (.com/.id), sewa server, atau biaya transaksi gerbang pembayaran otomatis pihak ketiga',
          'Integrasi ongkos kirim otomatis kurir berbayar atau sistem gudang terpisah kecuali disepakati'
        ],
        deliverables: [
          { code: 'EC-01', name: 'Tampilan Depan Toko, Koleksi Pilihan & Galeri Brand' },
          { code: 'EC-02', name: 'Katalog Produk dengan Filter, Pilihan Varian & Panduan Ukuran' },
          { code: 'EC-03', name: 'Tas Belanja, Produk Baru Dilihat & Rekomendasi' },
          { code: 'EC-04', name: 'Checkout ke WhatsApp Admin, Kode QR & Lacak Status Pesanan' },
          { code: 'EC-05', name: 'Pengalih Bahasa Indonesia/Inggris & Halaman Kebijakan Toko' },
          { code: 'EC-06', name: 'Halaman Admin Katalog Produk & Unduh Laporan Excel' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Tampilan katalog foto produk, huruf, dan identitas toko tampil tajam dan bersih' },
          { id: 'DES-02', label: 'Filter produk, panduan ukuran (XS-5XL), dan tas belanja rapi di layar ponsel' },
          { id: 'DES-03', label: 'Tombol ganti bahasa Indonesia dan Inggris terbaca konsisten di semua halaman' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Filter kategori dan pilihan varian produk menampilkan barang yang tepat' },
          { id: 'UAT-02', label: 'Tambah, ubah jumlah, dan hapus barang di Tas Belanja menghitung total dengan akurat' },
          { id: 'UAT-03', label: 'Tombol selesai belanja mengirim rincian pesanan ke WhatsApp Customer Service' },
          { id: 'UAT-04', label: 'Halaman lacak status pesanan dan kode QR tiket tampil serta dapat dipindai' },
          { id: 'UAT-05', label: 'Halaman Admin kelola katalog dan tombol unduh laporan Excel berjalan lancar' }
        ],
        golive: [
          'Domain toko online aktif lengkap dengan gembok keamanan HTTPS',
          'Nomor WhatsApp penerima pesanan dan email resmi toko sudah terhubung',
          'Daftar produk awal, foto katalog produk, dan halaman aturan belanja sudah terisi lengkap',
          'Uji coba proses belanja sampai cek status pesanan melalui ponsel selesai 100%'
        ],
        bast: [
          'Website Toko Online resmi aktif dan siap menerima pesanan pelanggan',
          'Panduan tambah/ubah produk katalog, harga varian, dan unduh laporan Excel diserahkan',
          'Seluruh aset visual toko dan pengaturan dwibahasa diterima penuh',
          'Masa garansi perbaikan kendala teknis aktif selama 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'SAAS_PORTAL_APP',
      name: 'Aplikasi Web Bisnis & Portal Layanan Khusus',
      category: 'Website & Aplikasi',
      default_price: 'Ditentukan Setelah Discovery Brief',
      default_dp_percent: 'DP 40% / Termin 30% / Pelunasan 30%',
      default_timeline: 'Menyesuaikan Hasil Discovery Brief',
      scope: {
        in_scope: [
          'Sistem masuk akun terpisah antara Admin pengelola dan Pengguna/Anggota sesuai hak akses masing-masing',
          'Papan ringkasan data utama (dasbor), tabel pencarian data, dan formulir input tervalidasi',
          'Cetak dokumen PDF / unduh rekap data Excel/CSV serta penyimpanan berkas aman',
          'Pemberitahuan otomatis via WhatsApp atau Email saat ada pembaruan status proses'
        ],
        out_scope: [
          'Pembuatan aplikasi HP terpisah untuk Google Play Store / Apple App Store',
          'Biaya sewa server berbayar atau penyimpanan database pihak ketiga bulanan/tahunan'
        ],
        deliverables: [
          { code: 'APP-01', name: 'Sistem Login Akun, Pembagian Peran & Keamanan Akses' },
          { code: 'APP-02', name: 'Dasbor Ringkasan & Pengelolaan Data Utama Usaha' },
          { code: 'APP-03', name: 'Alur Persetujuan, Notifikasi Status & Unduh Laporan' },
          { code: 'APP-04', name: 'Uji Coba Menyeluruh, Panduan Admin & Publikasi Sistem' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'visual_assets'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Menu dasbor, tabel data, dan formulir mudah dipahami pengguna sehari-hari' },
          { id: 'DES-02', label: 'Pesan pemberitahuan dan peringatan salah isi tampil jelas tanpa merusak tata letak' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Masuk akun, ganti kata sandi, dan batas hak akses antar pengguna berjalan aman' },
          { id: 'UAT-02', label: 'Proses tambah, ubah, cari, dan hapus data utama tersimpan konsisten' },
          { id: 'UAT-03', label: 'Cetak laporan dokumen dan pesan pemberitahuan otomatis terkirim dengan benar' }
        ],
        golive: [
          'Alamat akses sistem aman dengan HTTPS dan pencadangan data rutin aktif',
          'Kata sandi admin awal sudah diganti pemilik usaha sebelum dipakai resmi'
        ],
        bast: [
          'Aplikasi web bisnis terpasang resmi dengan hak akses administrator penuh',
          'Buku panduan operasional harian staf dan alur sistem diterima klien',
          'Masa garansi pemeliharaan dan perbaikan teknis aktif 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'BOOKING_CLINIC_JASA',
      name: 'Website Usaha Jasa & Pemesanan Jadwal (Booking)',
      category: 'Website & Aplikasi',
      default_price: 'Ditentukan Setelah Discovery Brief',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: 'Menyesuaikan Hasil Discovery Brief',
      scope: {
        in_scope: [
          'Profil usaha jasa / klinik / bengkel / konsultan lengkap dengan daftar layanan dan informasi jam buka',
          'Formulir pemesanan jadwal kunjungan dengan pilihan jenis layanan dan tanggal, otomatis terkirim ke WhatsApp admin',
          'Halaman profil tim ahli, galeri dokumentasi layanan, testimoni pelanggan, tanya jawab, dan peta cabang'
        ],
        out_scope: [
          'Sistem rekam medis terenkripsi standar rumah sakit atau sambungan mesin kasir fisik',
          'Pengambilan foto dan video testimoni pasien atau pelanggan di lokasi'
        ],
        deliverables: [
          { code: 'BK-01', name: 'Beranda, Daftar Layanan & Keunggulan Jasa' },
          { code: 'BK-02', name: 'Formulir Pemesanan Jadwal & Konfirmasi ke WhatsApp' },
          { code: 'BK-03', name: 'Profil Tim, Testimoni Pelanggan, Tanya Jawab & Peta Lokasi' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Tombol Pesan Jadwal langsung terlihat jelas di komputer maupun ponsel' },
          { id: 'DES-02', label: 'Daftar paket layanan dan jam operasional mudah dibaca calon pelanggan' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Formulir pemesanan jadwal mengirim pilihan tanggal, jam, dan layanan ke WhatsApp admin' },
          { id: 'UAT-02', label: 'Peta lokasi dan tombol petunjuk arah Google Maps mengarah tepat' }
        ],
        golive: [
          'Domain dan keamanan HTTPS aktif serta nomor WhatsApp penerimaan jadwal teruji',
          'Daftar layanan, jam buka, dan profil tim sudah diperiksa final'
        ],
        bast: [
          'Website pemesanan jasa aktif beserta panduan mengubah daftar layanan dan jadwal',
          'Masa garansi perbaikan kendala teknis aktif 30 hari kalender'
        ]
      }
    },
    {
      blueprint_id: 'PORTFOLIO_CREATIVE',
      name: 'Website Portofolio Karya & Studio Kreatif',
      category: 'Website & Aplikasi',
      default_price: 'Ditentukan Setelah Discovery Brief',
      default_dp_percent: 'DP 50% / Pelunasan 50%',
      default_timeline: 'Menyesuaikan Hasil Discovery Brief',
      scope: {
        in_scope: [
          'Tata letak bersih bergaya majalah/editorial untuk memamerkan galeri karya terbaik sesuai kategori',
          'Halaman cerita proyek (latar belakang, langkah pengerjaan, dan foto hasil akhir resolusi tajam)',
          'Tombol unduh profil usaha (PDF) serta formulir kontak singkat untuk calon klien baru'
        ],
        out_scope: [
          'Pembuatan animasi 3D berat atau pemotretan dokumentasi karya di lapangan',
          'Biaya sewa domain tahunan dan penyimpanan media berbayar'
        ],
        deliverables: [
          { code: 'PF-01', name: 'Beranda Utama & Pajangan Karya Pilihan' },
          { code: 'PF-02', name: 'Filter Kategori Karya & Halaman Cerita Proyek' },
          { code: 'PF-03', name: 'Halaman Profil Studio, Daftar Klien & Formulir Kontak' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Foto hasil karya tampak tajam namun tetap ringan dibuka di ponsel dan komputer' },
          { id: 'DES-02', label: 'Galeri portofolio rapi dan nyaman digeser di tablet maupun HP' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Filter kategori proyek dan tautan pratinjau berjalan mulus' },
          { id: 'UAT-02', label: 'Formulir ajukan proyek di halaman kontak terkirim ke email/WhatsApp studio' }
        ],
        golive: [
          'Seluruh foto karya resolusi tinggi sudah dioptimasi dan alamat domain HTTPS aktif',
          'Tautan unduh PDF profil dan media sosial resmi sudah terpasang benar'
        ],
        bast: [
          'Website portofolio aktif beserta panduan cara menambah karya proyek baru',
          'Masa garansi perbaikan kendala teknis aktif 30 hari kalender'
        ]
      }
    },
    {
          blueprint_id: "NARASUMBER_AI_CYBER",
          name: "Narasumber AI & Cybersecurity",
          category: "Acara & Pelatihan",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP booking tanggal / pelunasan acara",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Sesi seminar/webinar/bimtek AI atau cybersecurity sesuai audiens",
                      "Materi presentasi dan sesi tanya jawab",
                      "Format onsite Jakarta/Tangerang atau Zoom"
                ],
                out_scope: [
                      "Biaya venue, transport di luar Jabodetabek, dan konsumsi peserta"
                ],
                deliverables: [
                      {
                            code: "NS-01",
                            name: "Materi presentasi sesuai topik"
                      },
                      {
                            code: "NS-02",
                            name: "Sesi penyampaian dan tanya jawab"
                      },
                      {
                            code: "NS-03",
                            name: "File materi untuk peserta"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "AUDIT_KEAMANAN_WEBSITE",
          name: "Audit Keamanan Website & Hardening Server",
          category: "Keamanan Siber",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP 50% / Pelunasan 50%",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Pemeriksaan celah keamanan website dan konfigurasi server",
                      "Laporan temuan dengan tingkat risiko dan rekomendasi perbaikan",
                      "Sesi penjelasan hasil audit"
                ],
                out_scope: [
                      "Perbaikan kode oleh pihak ketiga dan pengujian penetrasi red team penuh"
                ],
                deliverables: [
                      {
                            code: "AU-01",
                            name: "Laporan audit keamanan"
                      },
                      {
                            code: "AU-02",
                            name: "Daftar rekomendasi perbaikan prioritas"
                      },
                      {
                            code: "AU-03",
                            name: "Sesi penjelasan temuan"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "AI_TRAINER_LLM",
          name: "AI Trainer & LLM Evaluator",
          category: "AI & Data",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "Invoice berkala per periode",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Pelatihan/evaluasi model AI sesuai rubrik yang disepakati",
                      "Penilaian kualitas respons dan umpan balik terstruktur",
                      "Laporan hasil evaluasi berkala"
                ],
                out_scope: [
                      "Penyediaan dataset berlisensi pihak ketiga"
                ],
                deliverables: [
                      {
                            code: "AT-01",
                            name: "Rubrik evaluasi"
                      },
                      {
                            code: "AT-02",
                            name: "Hasil penilaian respons"
                      },
                      {
                            code: "AT-03",
                            name: "Laporan kualitas"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "INTEGRASI_AI",
          name: "Integrasi AI ke Sistem Bisnis",
          category: "AI & Data",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP 50% / Pelunasan 50%",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Integrasi API AI (mis. Gemini) ke aplikasi/sistem yang ada",
                      "Perancangan prompt dan alur penggunaan yang aman",
                      "Pengujian hasil dan panduan penggunaan"
                ],
                out_scope: [
                      "Biaya API pihak ketiga dan lisensi model berbayar"
                ],
                deliverables: [
                      {
                            code: "IA-01",
                            name: "Integrasi AI berfungsi di sistem"
                      },
                      {
                            code: "IA-02",
                            name: "Panduan penggunaan"
                      },
                      {
                            code: "IA-03",
                            name: "Hasil pengujian"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "WEB_APP_MVP",
          name: "Pembuatan Aplikasi Web",
          category: "Website & Aplikasi",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP 50% / Pelunasan 50%",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Pembuatan aplikasi web (sistem dengan login, peran pengguna, data, dashboard, laporan, dan alur persetujuan) sesuai ruang lingkup discovery",
                      "Pilihan tingkat ruang lingkup: Paket MVP (versi pertama ramping untuk menguji ide), Paket Standar, atau Paket Lengkap; tingkat dipilih saat discovery",
                      "Desain responsif dan fitur inti tervalidasi",
                      "Panduan penggunaan dan serah terima akses"
                ],
                out_scope: [
                      "Aplikasi mobile native dan biaya server/domain tahunan"
                ],
                deliverables: [
                      {
                            code: "WA-01",
                            name: "Aplikasi web versi pratinjau"
                      },
                      {
                            code: "WA-02",
                            name: "Fitur inti sesuai kesepakatan"
                      },
                      {
                            code: "WA-03",
                            name: "Panduan dan serah terima"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "KONSULTAN_WAZUH_SIEM",
          name: "Konsultan Wazuh SIEM & Monitoring SOC",
          category: "Keamanan Siber",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP 50% / Pelunasan 50%",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Perancangan dan implementasi Wazuh SIEM",
                      "Konfigurasi agent, rules, dan alert dasar",
                      "Panduan operasional monitoring"
                ],
                out_scope: [
                      "Managed SOC 24/7 dan biaya server/infrastruktur"
                ],
                deliverables: [
                      {
                            code: "WZ-01",
                            name: "Wazuh SIEM terpasang"
                      },
                      {
                            code: "WZ-02",
                            name: "Rules dan alert dasar"
                      },
                      {
                            code: "WZ-03",
                            name: "Panduan operasional"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "PELATIHAN_PROMPT_ENGINEERING",
          name: "Pelatihan Prompt Engineering",
          category: "Acara & Pelatihan",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP 50% / Pelunasan 50%",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Pelatihan prompt engineering untuk tim/karyawan",
                      "Latihan praktik sesuai pekerjaan peserta",
                      "Materi dan contoh prompt siap pakai"
                ],
                out_scope: [
                      "Lisensi tools AI berbayar peserta"
                ],
                deliverables: [
                      {
                            code: "PE-01",
                            name: "Materi pelatihan"
                      },
                      {
                            code: "PE-02",
                            name: "Sesi praktik terbimbing"
                      },
                      {
                            code: "PE-03",
                            name: "Contoh prompt siap pakai"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "CHATBOT_WHATSAPP_AI",
          name: "Chatbot WhatsApp AI untuk UMKM",
          category: "AI & Data",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP 50% / Pelunasan 50%",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Chatbot WhatsApp menjawab pertanyaan pelanggan berbasis data usaha",
                      "Alur eskalasi ke admin manusia",
                      "Pengujian percakapan dan panduan pengelolaan"
                ],
                out_scope: [
                      "Biaya API WhatsApp/AI pihak ketiga"
                ],
                deliverables: [
                      {
                            code: "CB-01",
                            name: "Chatbot WhatsApp aktif"
                      },
                      {
                            code: "CB-02",
                            name: "Basis pengetahuan usaha"
                      },
                      {
                            code: "CB-03",
                            name: "Panduan pengelolaan"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "KEAMANAN_SIBER_UMKM",
          name: "Keamanan Siber untuk UMKM",
          category: "Keamanan Siber",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP 50% / Pelunasan 50%",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Penilaian risiko keamanan usaha kecil",
                      "Panduan awareness dan praktik aman untuk tim",
                      "Rekomendasi perbaikan prioritas yang realistis"
                ],
                out_scope: [
                      "Perangkat keamanan berbayar dan managed service"
                ],
                deliverables: [
                      {
                            code: "KU-01",
                            name: "Laporan penilaian risiko"
                      },
                      {
                            code: "KU-02",
                            name: "Panduan praktik aman"
                      },
                      {
                            code: "KU-03",
                            name: "Rencana perbaikan prioritas"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "OTOMASI_WORKFLOW_AI",
          name: "Otomasi Workflow dengan AI",
          category: "AI & Data",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP 50% / Pelunasan 50%",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Pemetaan proses manual yang bisa diotomasi",
                      "Pembuatan alur otomasi dokumen/laporan/data",
                      "Pengujian dan panduan penggunaan"
                ],
                out_scope: [
                      "Biaya layanan/API pihak ketiga"
                ],
                deliverables: [
                      {
                            code: "OW-01",
                            name: "Alur otomasi berfungsi"
                      },
                      {
                            code: "OW-02",
                            name: "Hasil pengujian proses"
                      },
                      {
                            code: "OW-03",
                            name: "Panduan penggunaan"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
          blueprint_id: "JASA_EVALUASI_LLM",
          name: "Jasa Evaluasi LLM & RLHF Bahasa Indonesia",
          category: "AI & Data",
          default_price: "Ditentukan Setelah Discovery Brief",
          default_dp_percent: "DP 50% / Pelunasan 50%",
          default_timeline: "Menyesuaikan Hasil Discovery Brief",
          scope: {
                in_scope: [
                      "Evaluasi kualitas respons LLM Bahasa Indonesia",
                      "Anotasi dan umpan balik RLHF sesuai rubrik",
                      "Laporan temuan kualitas model"
                ],
                out_scope: [
                      "Pengungkapan data klien rahasia di luar kesepakatan"
                ],
                deliverables: [
                      {
                            code: "EL-01",
                            name: "Dataset hasil evaluasi"
                      },
                      {
                            code: "EL-02",
                            name: "Laporan kualitas model"
                      },
                      {
                            code: "EL-03",
                            name: "Rekomendasi perbaikan"
                      }
                ]
          },
          data_blocks: [
                "brand_identity",
                "copy_services",
                "visual_assets"
          ],
          checklists: {
                uat_design: [
                      {
                            id: "DES-01",
                            label: "Ruang lingkup dan hasil akhir sesuai kesepakatan discovery"
                      }
                ],
                uat_cases: [
                      {
                            id: "UAT-01",
                            label: "Hasil layanan diperiksa bersama dan sesuai ruang lingkup"
                      }
                ],
                golive: [
                      "Hasil akhir diserahkan dan sesi penjelasan selesai"
                ],
                bast: [
                      "Hasil layanan diterima klien",
                      "Masa garansi/dukungan sesuai kesepakatan Proposal"
                ]
          }
    },
    {
      "blueprint_id": "AUDIT_SEO_GEO",
      "name": "Audit SEO, GEO & AI Search",
      "category": "Visibilitas & Pertumbuhan",
      "default_price": "Ditentukan Setelah Discovery Brief",
      "default_dp_percent": "DP 50% / Pelunasan 50%",
      "default_timeline": "Menyesuaikan Hasil Discovery Brief",
      "scope": {
            "in_scope": [
                  "Diagnosis teknis SEO, struktur halaman topik, dan keterbacaan situs oleh mesin pencari serta AI search (GEO)",
                  "Pemeriksaan sitemap, robots, metadata, structured data, llms.txt, dan konsistensi entitas brand",
                  "Laporan temuan berprioritas: dampak, usaha perbaikan, dan urutan pengerjaan yang realistis",
                  "Sesi penjelasan hasil audit dan rekomendasi langkah berikutnya",
                  "Panduan kisaran pasar audit sejenis Rp399rb–Rp3jt sekali audit; harga final ditentukan setelah discovery, bukan janji ranking atau kutipan AI"
            ],
            "out_scope": [
                  "Jaminan peringkat halaman satu, kutipan AI, atau jumlah trafik tertentu",
                  "Jasa backlink, artikel massal, dan perbaikan kode oleh pihak ketiga kecuali disepakati terpisah"
            ],
            "deliverables": [
                  {
                        "code": "SG-01",
                        "name": "Laporan audit SEO/GEO & AI search"
                  },
                  {
                        "code": "SG-02",
                        "name": "Daftar temuan dan prioritas perbaikan"
                  },
                  {
                        "code": "SG-03",
                        "name": "Rekomendasi struktur halaman topik dan tautan internal"
                  },
                  {
                        "code": "SG-04",
                        "name": "Sesi penjelasan hasil audit"
                  }
            ]
      },
      "data_blocks": [
            "brand_identity",
            "domain_hosting",
            "seo_tracking",
            "copy_services"
      ],
      "checklists": {
            "uat_design": [
                  {
                        "id": "DES-01",
                        "label": "Ruang lingkup, format hasil, dan batas revisi sesuai kesepakatan discovery"
                  }
            ],
            "uat_cases": [
                  {
                        "id": "UAT-01",
                        "label": "Temuan dapat ditelusuri ke halaman/bukti yang diperiksa"
                  },
                  {
                        "id": "UAT-02",
                        "label": "Prioritas perbaikan disepakati bersama klien"
                  }
            ],
            "golive": [
                  "Laporan akhir diserahkan dan sesi penjelasan selesai"
            ],
            "bast": [
                  "Hasil audit diterima klien",
                  "Implementasi perbaikan menjadi proyek/add-on terpisah bila disepakati"
            ]
      }
},
{
      "blueprint_id": "MAINTENANCE_RETAINER",
      "name": "Maintenance & Retainer Website/AI",
      "category": "Retainer & Pendampingan",
      "default_price": "Ditentukan Setelah Discovery Brief",
      "default_dp_percent": "Invoice berkala bulanan",
      "default_timeline": "Menyesuaikan Hasil Discovery Brief",
      "scope": {
            "in_scope": [
                  "Pemeliharaan berkala website/sistem AI: pembaruan, pencadangan, dan pemantauan dasar",
                  "Pengecekan keamanan dan ketersediaan pada jam kerja yang disepakati",
                  "Kuota permintaan perubahan kecil per bulan sesuai paket retainer",
                  "Laporan bulanan ringkas: pekerjaan dilakukan, temuan, dan rekomendasi",
                  "Panduan kisaran pasar maintenance Rp275rb–Rp3jt/bulan; nilai final mengikuti ruang lingkup dan SLA jam kerja, bukan dukungan 24/7"
            ],
            "out_scope": [
                  "Pengembangan fitur besar, desain ulang, dan insiden di luar jam kerja kecuali disepakati",
                  "Biaya domain, hosting, API, dan lisensi pihak ketiga"
            ],
            "deliverables": [
                  {
                        "code": "MR-01",
                        "name": "Jadwal pemeliharaan dan pencadangan berkala"
                  },
                  {
                        "code": "MR-02",
                        "name": "Pengecekan keamanan dan ketersediaan jam kerja"
                  },
                  {
                        "code": "MR-03",
                        "name": "Kuota perubahan kecil bulanan"
                  },
                  {
                        "code": "MR-04",
                        "name": "Laporan bulanan"
                  }
            ]
      },
      "data_blocks": [
            "brand_identity",
            "domain_hosting",
            "seo_tracking"
      ],
      "checklists": {
            "uat_design": [
                  {
                        "id": "DES-01",
                        "label": "Ruang lingkup, format hasil, dan batas revisi sesuai kesepakatan discovery"
                  }
            ],
            "uat_cases": [
                  {
                        "id": "UAT-01",
                        "label": "Akses dan batas kewenangan pemeliharaan disepakati tertulis"
                  },
                  {
                        "id": "UAT-02",
                        "label": "Kuota dan SLA jam kerja dipahami kedua pihak"
                  }
            ],
            "golive": [
                  "Periode retainer aktif dan jadwal pemeliharaan berjalan"
            ],
            "bast": [
                  "Laporan periode diterima klien",
                  "Perpanjangan/penghentian retainer mengikuti kesepakatan tertulis"
            ]
      }
},
{
      "blueprint_id": "KONTEN_MULTIMEDIA_AI",
      "name": "Konten Multimedia AI (Terbatas)",
      "category": "Konten & Multimedia",
      "default_price": "Ditentukan Setelah Discovery Brief",
      "default_dp_percent": "DP 50% / Pelunasan 50%",
      "default_timeline": "Menyesuaikan Hasil Discovery Brief",
      "scope": {
            "in_scope": [
                  "Video explainer, lirik, atau edukasi AI/cybersecurity berdurasi dan format yang disepakati",
                  "Materi visual pendukung pelatihan atau konten produk untuk klien web/UMKM",
                  "Alur brief, konsep, produksi, revisi terbatas maksimal 2 putaran, lalu serah file final",
                  "Penggunaan aset brand dan naskah dari klien, atau penyusunan naskah singkat bila disepakati",
                  "Panduan kisaran pasar video AI UMKM mulai Rp50rb–Rp399rb/video; harga final mengikuti durasi, kompleksitas, dan hak pakai"
            ],
            "out_scope": [
                  "Konten media sosial umum/viral, pengelolaan posting harian, dan revisi tanpa batas",
                  "Syuting lokasi, talent, dan lisensi musik/aset berbayar kecuali disepakati",
                  "Jaminan jangkauan, viral, atau penjualan dari konten"
            ],
            "deliverables": [
                  {
                        "code": "KM-01",
                        "name": "Konsep dan naskah/storyboard singkat"
                  },
                  {
                        "code": "KM-02",
                        "name": "Video/konten multimedia versi pratinjau"
                  },
                  {
                        "code": "KM-03",
                        "name": "File final siap unggah sesuai format platform"
                  }
            ]
      },
      "data_blocks": [
            "brand_identity",
            "copy_services",
            "visual_assets"
      ],
      "checklists": {
            "uat_design": [
                  {
                        "id": "DES-01",
                        "label": "Ruang lingkup, format hasil, dan batas revisi sesuai kesepakatan discovery"
                  }
            ],
            "uat_cases": [
                  {
                        "id": "UAT-01",
                        "label": "Durasi, format, dan platform tujuan sesuai brief"
                  },
                  {
                        "id": "UAT-02",
                        "label": "Revisi terbatas dalam kuota yang disepakati"
                  }
            ],
            "golive": [
                  "File final diserahkan dalam format yang disepakati"
            ],
            "bast": [
                  "Konten diterima klien",
                  "Hak pakai mengikuti kesepakatan proposal"
            ]
      }
},
{
      "blueprint_id": "MATERI_PRESENTASI",
      "name": "Materi Presentasi & Pelatihan (Add-on Narasumber)",
      "category": "Acara & Pelatihan",
      "default_price": "Ditentukan Setelah Discovery Brief",
      "default_dp_percent": "DP 50% / Pelunasan 50%",
      "default_timeline": "Menyesuaikan Hasil Discovery Brief",
      "scope": {
            "in_scope": [
                  "Penyusunan materi presentasi/pelatihan AI atau cybersecurity sesuai audiens dan durasi sesi",
                  "Slide terstruktur, contoh praktik, dan handout peserta bila disepakati",
                  "Penyesuaian template brand penyelenggara yang disediakan klien",
                  "Add-on untuk sesi narasumber/pelatihan, atau materi mandiri dengan ruang lingkup jelas"
            ],
            "out_scope": [
                  "Desain presentasi umum di luar topik AI/cybersecurity dan penulisan materi tanpa sumber dari klien",
                  "Biaya cetak, venue, dan lisensi aset berbayar"
            ],
            "deliverables": [
                  {
                        "code": "MP-01",
                        "name": "Kerangka materi sesuai audiens"
                  },
                  {
                        "code": "MP-02",
                        "name": "Slide presentasi final"
                  },
                  {
                        "code": "MP-03",
                        "name": "Handout/contoh praktik peserta"
                  }
            ]
      },
      "data_blocks": [
            "brand_identity",
            "copy_services",
            "visual_assets"
      ],
      "checklists": {
            "uat_design": [
                  {
                        "id": "DES-01",
                        "label": "Ruang lingkup, format hasil, dan batas revisi sesuai kesepakatan discovery"
                  }
            ],
            "uat_cases": [
                  {
                        "id": "UAT-01",
                        "label": "Topik, audiens, dan durasi sesi sesuai brief"
                  },
                  {
                        "id": "UAT-02",
                        "label": "Materi dapat disampaikan dalam alokasi waktu"
                  }
            ],
            "golive": [
                  "File materi final diserahkan"
            ],
            "bast": [
                  "Materi diterima klien/penyelenggara",
                  "Penggunaan ulang mengikuti kesepakatan proposal"
            ]
      }
},
{
      "blueprint_id": "DASHBOARD_DATA_BI",
      "name": "Dashboard Data & BI Ringan",
      "category": "AI & Data",
      "default_price": "Ditentukan Setelah Discovery Brief",
      "default_dp_percent": "DP 50% / Pelunasan 50%",
      "default_timeline": "Menyesuaikan Hasil Discovery Brief",
      "scope": {
            "in_scope": [
                  "Dashboard ringkasan KPI dari sumber data yang disepakati (spreadsheet/database/API)",
                  "Visualisasi tabel/grafik yang fokus pada keputusan operasional",
                  "Filter periode/kategori dan unduh rekap bila disepakati",
                  "Panduan membaca dashboard dan memperbarui data",
                  "Harga final setelah discovery mengikuti jumlah sumber data, KPI, dan frekuensi pembaruan"
            ],
            "out_scope": [
                  "Pembersihan data besar-besaran, gudang data enterprise, dan aplikasi transaksi penuh kecuali disepakati",
                  "Biaya server, database, dan API pihak ketiga"
            ],
            "deliverables": [
                  {
                        "code": "DB-01",
                        "name": "Pemetaan sumber data dan KPI"
                  },
                  {
                        "code": "DB-02",
                        "name": "Dashboard data versi pratinjau"
                  },
                  {
                        "code": "DB-03",
                        "name": "Dashboard final dan panduan penggunaan"
                  }
            ]
      },
      "data_blocks": [
            "brand_identity",
            "domain_hosting",
            "visual_assets"
      ],
      "checklists": {
            "uat_design": [
                  {
                        "id": "DES-01",
                        "label": "Ruang lingkup, format hasil, dan batas revisi sesuai kesepakatan discovery"
                  }
            ],
            "uat_cases": [
                  {
                        "id": "UAT-01",
                        "label": "Angka dashboard cocok dengan sumber data contoh yang disepakati"
                  },
                  {
                        "id": "UAT-02",
                        "label": "Filter dan unduh rekap berfungsi sesuai ruang lingkup"
                  }
            ],
            "golive": [
                  "Dashboard aktif/diserahkan dengan akses yang disepakati"
            ],
            "bast": [
                  "Dashboard dan panduan diterima klien",
                  "Masa garansi perbaikan kendala teknis sesuai proposal"
            ]
      }
},
        {
      blueprint_id: 'CUSTOM_BLANK',
      name: 'Lainnya / Kebutuhan Khusus (Tulis Sendiri)',
      category: 'Kustom',
      default_price: 'Ditentukan Setelah Discovery Brief',
      default_dp_percent: 'DP 50% / Pembayaran Bertahap',
      default_timeline: 'Menyesuaikan Hasil Discovery Brief',
      scope: {
        in_scope: [
          'Diskusi kebutuhan alur usaha, perancangan tampilan, dan pembuatan fitur sesuai permintaan khusus klien',
          'Pembangunan halaman pratinjau untuk diperiksa dan diuji secara berkala bersama klien',
          'Pemeriksaan menyeluruh sebelum rilis resmi serta panduan pengoperasian dan serah terima'
        ],
        out_scope: [
          'Penambahan fitur besar baru di luar kesepakatan Proposal tanpa catatan perubahan tertulis',
          'Biaya layanan pihak ketiga berbayar (sewa server, API berbayar, nama domain) kecuali dicantumkan'
        ],
        deliverables: [
          { code: 'MOD-01', name: 'Fondasi Sistem, Akun Pengguna & Pengaturan Awal' },
          { code: 'MOD-02', name: 'Fitur Utama Sesuai Alur Usaha Klien' },
          { code: 'MOD-03', name: 'Halaman Laporan / Ringkasan & Integrasi Tambahan' }
        ]
      },
      data_blocks: ['brand_identity', 'domain_hosting', 'sitemap_pages', 'copy_services', 'visual_assets', 'seo_tracking'],
      checklists: {
        uat_design: [
          { id: 'DES-01', label: 'Tampilan rapi dan nyaman dibaca di komputer maupun ponsel' }
        ],
        uat_cases: [
          { id: 'UAT-01', label: 'Seluruh alur fitur utama sesuai kesepakatan berjalan normal' },
          { id: 'UAT-02', label: 'Isian formulir, hak akses akun, dan penyimpanan data bekerja akurat' }
        ],
        golive: [
          'Website atau aplikasi resmi aktif dengan gembok keamanan HTTPS dan pencadangan data',
          'Seluruh akun pengelola awal sudah diganti kata sandinya dan diserahkan ke klien'
        ],
        bast: [
          'Sistem atau website versi resmi aktif dan siap digunakan tim klien',
          'Kode sumber, panduan singkat penggunaan, dan akses pengelola diserahkan',
          'Masa garansi pemeliharaan aktif sesuai kesepakatan Proposal'
        ]
      }
    }
  ],

  // Label lama tersimpan (sheet/project_config) -> label taksonomi sekarang.
  LEGACY_SERVICE_NAMES: {
    'Website Profil Perusahaan & Bisnis': 'Pembuatan Website',
    'Pembuatan Web App & MVP': 'Pembuatan Aplikasi Web'
  },
  resolveServiceName: function (name) {
    return this.LEGACY_SERVICE_NAMES[String(name || '').trim()] || name;
  },
  resolveFamilyLabel: function (blueprintId, storedLabel) {
    var label = String(storedLabel || '').trim();
    if (label === 'Aplikasi Web & Chatbot') {
      return String(blueprintId || '').toUpperCase() === 'CHATBOT_WHATSAPP_AI' ? 'AI & Data' : 'Website & Aplikasi';
    }
    if (label) return label;
    var cust = this.getBlueprintCustomization(blueprintId);
    return (cust && cust.family_label) || '';
  },
  // --- Blueprint/proyek kustom (r192): cermin backend r142 ---
  // Journey kustom developer tersimpan di scope.custom_journey.
  // Gerbang inti: proposal sebelum invoice/DP, UAT/go-live sebelum
  // BAST, dokumen proposal+invoice+kwitansi wajib. Harga hanya dari
  // rincian yang developer isi; 0 = belum diisi, tidak dikarang.
  CUSTOM_JOURNEY_FAMILIES: ['generic', 'web', 'ai_data', 'keamanan', 'acara', 'visibilitas', 'retainer', 'konten'],
  CUSTOM_JOURNEY_DOC_KINDS: ['proposal', 'invoice', 'kwitansi', 'sla', 'bast', 'summary', 'onesheet', 'uat', 'guide_infographic', 'guide_handbook'],
  VALID_PAGE_KEYS: ['kickoff', 'proposal', 'revisi', 'data', 'invoice', 'uat', 'golive', 'bast'],
  normalizePricingLines: function (raw) {
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 30).map(function (l) {
      if (!l || typeof l !== 'object') return null;
      var label = String(l.label || '').replace(/\s+/g, ' ').trim().slice(0, 160);
      if (!label) return null;
      return { label: label, amount: Math.max(0, Math.round(Number(l.amount) || 0)),
        note: String(l.note || '').replace(/\s+/g, ' ').trim().slice(0, 240) };
    }).filter(Boolean);
  },
  pricingLinesTotal: function (lines) {
    return this.normalizePricingLines(lines).reduce(function (t, l) { return t + l.amount; }, 0);
  },
  normalizeCustomJourney: function (raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var self = this;
    var clean = function (v, max) { return String(v || '').replace(/\s+/g, ' ').trim().slice(0, max); };
    var stages = (Array.isArray(raw.stages) ? raw.stages : []).slice(0, 14).map(function (st) {
      if (!st || typeof st !== 'object') return null;
      var title = clean(st.title, 120);
      if (!title) return null;
      var pageKey = String(st.page_key || '').trim().toLowerCase();
      return { title: title,
        page_key: self.VALID_PAGE_KEYS.indexOf(pageKey) >= 0 ? pageKey : '',
        termin_badge: clean(st.termin_badge, 40), note: clean(st.note, 300) };
    }).filter(Boolean);
    if (stages.length < 3) return null;
    var seenDoc = {};
    var documents = (Array.isArray(raw.documents) ? raw.documents : []).slice(0, 12).map(function (d) {
      if (!d || typeof d !== 'object') return null;
      var kind = String(d.kind || '').trim().toLowerCase();
      if (self.CUSTOM_JOURNEY_DOC_KINDS.indexOf(kind) < 0 || seenDoc[kind]) return null;
      seenDoc[kind] = true;
      return { kind: kind, label: clean(d.label || kind, 120), when: clean(d.when, 160) };
    }).filter(Boolean);
    var pageLabels = {};
    if (raw.page_labels && typeof raw.page_labels === 'object' && !Array.isArray(raw.page_labels)) {
      this.VALID_PAGE_KEYS.forEach(function (k) {
        var v = clean(raw.page_labels[k], 80);
        if (v) pageLabels[k] = v;
      });
    }
    var maint = (raw.maintenance && typeof raw.maintenance === 'object') ? raw.maintenance : {};
    return {
      version: 1,
      visibility: String(raw.visibility || '').trim().toLowerCase() === 'internal' ? 'internal' : 'public',
      family: this.CUSTOM_JOURNEY_FAMILIES.indexOf(String(raw.family || '').trim()) >= 0 ? String(raw.family).trim() : 'generic',
      family_label: clean(raw.family_label, 80) || 'Kustom',
      invoice_model: ['standard', 'event', 'retainer', 'custom'].indexOf(String(raw.invoice_model || '').trim()) >= 0 ? String(raw.invoice_model).trim() : 'custom',
      invoice_label: clean(raw.invoice_label, 120) || 'Sesuai proposal',
      stages: stages, page_labels: pageLabels,
      intake_fields: (Array.isArray(raw.intake_fields) ? raw.intake_fields : []).map(function (f) { return clean(f, 120); }).filter(Boolean).slice(0, 10),
      routing_question: clean(raw.routing_question, 200),
      routing_options: (Array.isArray(raw.routing_options) ? raw.routing_options : []).map(function (f) { return clean(f, 120); }).filter(Boolean).slice(0, 6),
      documents: documents,
      pricing_lines: this.normalizePricingLines(raw.pricing_lines),
      maintenance: { offered: maint.offered === true,
        label: clean(maint.label || 'Pendampingan & Maintenance', 120), note: clean(maint.note, 300) }
    };
  },
  validateCustomJourney: function (raw) {
    if (raw === undefined || raw === null) return '';
    var j = this.normalizeCustomJourney(raw);
    if (!j) return 'Perjalanan kustom minimal 3 tahap, tiap tahap wajib ada judulnya.';
    var keys = j.stages.map(function (st) { return st.page_key; });
    var idx = function (k) { return keys.indexOf(k); };
    if (idx('kickoff') > 0) return 'Tahap pengajuan (kickoff) harus jadi tahap pertama.';
    if (idx('proposal') < 0) return 'Perjalanan kustom wajib ada tahap proposal (halaman proposal) sebelum pembayaran.';
    if (idx('invoice') < 0) return 'Perjalanan kustom wajib ada tahap pembayaran (halaman invoice) untuk DP/termin.';
    if (idx('proposal') > idx('invoice')) return 'Tahap proposal harus sebelum tahap pembayaran/DP.';
    if (idx('uat') >= 0 && idx('bast') >= 0 && idx('uat') > idx('bast')) return 'Tahap uji coba (UAT) harus sebelum serah terima (BAST).';
    if (idx('golive') >= 0 && idx('bast') >= 0 && idx('golive') > idx('bast')) return 'Tahap peluncuran (go-live) harus sebelum serah terima (BAST).';
    if (idx('bast') >= 0 && keys.slice(idx('bast') + 1).filter(Boolean).length) {
      return 'Setelah serah terima (BAST) hanya boleh ada tahap pendampingan tanpa halaman portal.';
    }
    var docKinds = j.documents.map(function (d) { return d.kind; });
    var missing = ['proposal', 'invoice', 'kwitansi'].filter(function (k) { return docKinds.indexOf(k) < 0; });
    if (missing.length) return 'Dokumen wajib perjalanan kustom kurang: ' + missing.join(', ') + '. Proposal, invoice, dan kwitansi tidak bisa dihilangkan.';
    if (j.routing_question && j.routing_options.length < 2) return 'Pertanyaan penentu arah wajib punya minimal 2 pilihan jawaban.';
    return '';
  },
  blueprintJourney: function (bp) {
    if (!bp || typeof bp !== 'object') return null;
    if (bp.custom_journey) return this.normalizeCustomJourney(bp.custom_journey);
    if (bp.scope && bp.scope.custom_journey) return this.normalizeCustomJourney(bp.scope.custom_journey);
    return null;
  },
  blueprintVisibility: function (bp) {
    var j = this.blueprintJourney(bp);
    if (j) return j.visibility;
    return (this.INTERNAL_BLUEPRINT_IDS || []).indexOf(bp && bp.blueprint_id) !== -1 ? 'internal' : 'public';
  },
  defaultCustomJourney: function () {
    return {
      version: 1, visibility: 'internal', family: 'generic', family_label: 'Kustom',
      invoice_model: 'custom', invoice_label: 'DP sesuai proposal / pelunasan sebelum serah terima',
      stages: [
        { title: 'Pengajuan & Diskusi Kebutuhan', page_key: 'kickoff', termin_badge: '', note: '' },
        { title: 'Proposal & Kesepakatan', page_key: 'proposal', termin_badge: '', note: '' },
        { title: 'DP & Mulai Pengerjaan', page_key: 'invoice', termin_badge: 'DP', note: '' },
        { title: 'Pengumpulan Data & Materi', page_key: 'data', termin_badge: '', note: '' },
        { title: 'Pengerjaan & Peninjauan', page_key: 'revisi', termin_badge: '', note: '' },
        { title: 'Uji Coba & Persetujuan', page_key: 'uat', termin_badge: '', note: '' },
        { title: 'Pelunasan & Serah Terima', page_key: 'bast', termin_badge: 'Pelunasan', note: '' },
        { title: 'Pendampingan & Maintenance', page_key: '', termin_badge: '', note: 'Opsional, sesuai pilihan klien setelah serah terima.' }
      ],
      page_labels: {},
      intake_fields: ['Hasil akhir yang diharapkan', 'Target waktu', 'Batasan atau syarat khusus'],
      routing_question: 'Seberapa jelas kebutuhan Anda saat ini?',
      routing_options: ['Sudah jelas, tinggal proposal', 'Masih perlu diskusi', 'Butuh rekomendasi pendekatan'],
      documents: [
        { kind: 'proposal', label: 'Proposal & SOW', when: 'Sebelum DP' },
        { kind: 'invoice', label: 'Invoice DP / Termin / Pelunasan', when: 'Tiap tahap pembayaran' },
        { kind: 'kwitansi', label: 'Kwitansi Pembayaran', when: 'Setelah pembayaran masuk' },
        { kind: 'uat', label: 'Persetujuan Uji Coba (UAT)', when: 'Sebelum serah terima' },
        { kind: 'bast', label: 'Berita Acara Serah Terima (BAST)', when: 'Serah terima akhir' },
        { kind: 'summary', label: 'Ringkasan Progres / Akhir', when: 'Serah terima akhir' }
      ],
      pricing_lines: [],
      maintenance: { offered: false, label: 'Pendampingan & Maintenance', note: '' }
    };
  },
  getBlueprintCustomization: function (blueprintId, bp) {
    var journey = this.blueprintJourney(bp);
    if (journey) {
      var activePages = { kickoff: true, proposal: false, revisi: false, data: false, invoice: false, uat: false, golive: false, bast: false };
      journey.stages.forEach(function (st) { if (st.page_key) activePages[st.page_key] = true; });
      return { family: journey.family, family_label: journey.family_label,
        invoice_model: journey.invoice_model, invoice_label: journey.invoice_label,
        stages: journey.stages, active_pages: activePages, page_labels: journey.page_labels,
        intake_fields: journey.intake_fields.length ? journey.intake_fields : ['Hasil akhir yang diharapkan', 'Target waktu', 'Batasan atau syarat khusus'],
        routing_question: journey.routing_question || 'Seberapa jelas kebutuhan Anda saat ini?',
        routing_options: journey.routing_options.length >= 2 ? journey.routing_options : ['Sudah jelas, tinggal proposal', 'Masih perlu diskusi', 'Butuh rekomendasi pendekatan'],
        required_documents: journey.documents.map(function (d) { return d.kind; }),
        documents: journey.documents, pricing_lines: journey.pricing_lines,
        maintenance: journey.maintenance, visibility: journey.visibility, is_custom_journey: true };
    }
    if (this.BLUEPRINT_CUSTOMIZATION[blueprintId]) return this.BLUEPRINT_CUSTOMIZATION[blueprintId];
    var internal = (this.INTERNAL_BLUEPRINT_IDS || []).indexOf(blueprintId) !== -1;
    return {
      family: internal ? 'web' : 'generic', family_label: internal ? 'Website & Aplikasi' : 'Kustom',
      invoice_model: 'standard', invoice_label: 'DP 50% / pelunasan 50%',
      stages: [
        { title: 'Pengajuan & Diskusi Kebutuhan', page_key: 'kickoff', termin_badge: '' },
        { title: 'Proposal & Kesepakatan', page_key: 'proposal', termin_badge: '' },
        { title: 'DP & Mulai Pengerjaan', page_key: 'invoice', termin_badge: 'DP 50%' },
        { title: 'Pengumpulan Data & Materi', page_key: 'data', termin_badge: '' },
        { title: 'Pengerjaan & Peninjauan', page_key: 'revisi', termin_badge: '' },
        { title: 'Uji Coba & Persetujuan', page_key: 'uat', termin_badge: '' },
        { title: 'Pelunasan & Serah Terima', page_key: 'bast', termin_badge: 'PELUNASAN' }
      ],
      active_pages: { kickoff: true, proposal: true, revisi: true, data: true, invoice: true, uat: true, golive: internal, bast: true },
      page_labels: {},
      intake_fields: ['Hasil akhir yang diharapkan', 'Target waktu', 'Batasan atau syarat khusus'],
      routing_question: 'Seberapa jelas kebutuhan Anda saat ini?',
      routing_options: ['Sudah jelas, tinggal proposal', 'Masih perlu diskusi', 'Butuh rekomendasi pendekatan']
    };
  },
  milestonesForBlueprint: function (blueprintId, bp) {
    var cust = this.getBlueprintCustomization(blueprintId, bp);
    if (!cust) return JSON.parse(JSON.stringify(this.DEFAULT_MILESTONES_SEED));
    return cust.stages.map(function (st, i) {
      return { phase: 'Tahap ' + i, title: st.title, status: i === 0 ? 'DONE' : (i === 1 ? 'IN_PROGRESS' : 'PENDING'),
        termin_badge: st.termin_badge || '', target_date: '', notes: st.note || '', page_key: st.page_key || '', enabled: true };
    });
  },
  activePagesForBlueprint: function (blueprintId, bp) {
    var cust = this.getBlueprintCustomization(blueprintId, bp);
    if (cust) return Object.assign({}, cust.active_pages);
    return { kickoff: true, proposal: true, revisi: false, data: true, invoice: true, uat: false, golive: false, bast: false };
  }
};

// Demo publik: tidak ada backend/drive asli, database contoh terpisah.
if (window.__AGENCY_DEMO__) {
  window.AgencyHubConfig.DEFAULT_PORTAL_API_URL = '';
  window.AgencyHubConfig.ROOT_DRIVE_FOLDER_ID = '';
  window.AgencyHubConfig.ROOT_DRIVE_FOLDER_URL = '';
  window.AgencyHubConfig.LOCAL_MOCK_KEY = 'agency_hub_demo_db_v1';
  window.AgencyHubConfig.LOCAL_API_URL_KEY = 'agency_hub_demo_gas_url_v1';
}
