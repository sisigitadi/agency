/**
 * Bilingual dictionary (Indonesian / English) and live DOM translation helpers.
 */

(function (global) {
  const LANG_STORAGE_KEY = 'agency_hub_lang_v1';

  const DICT = {
    id: {
      // Shared & header
      'app.title_suffix': 'Permintaan Proyek & Portal Klien',
      'hdr.has_link': 'Sudah Punya Tautan Proyek?',
      'hdr.switch_link': 'Ganti Tautan Proyek',
      'hdr.project_prefix': 'PROYEK: ',
      'hdr.dev_badge': 'Mode Pengembang',
      'hdr.preview_client': 'Pratinjau sebagai Klien',
      'hdr.refresh': 'Muat Ulang',
      'hdr.logout': 'Keluar',
      'hdr.preview_bar_prefix': 'Mode Pratinjau Klien (Hanya-Baca) aktif untuk proyek',
      'hdr.preview_bar_suffix': 'Tombol kirim dinonaktifkan.',
      'hdr.return_dev': 'Kembali ke Workspace Pengembang',

      // Sync icon tooltips
      'sync.loading': 'Memuat data...',
      'sync.saving': 'Menyimpan...',
      'sync.connected': 'Terhubung ke server',
      'sync.saved': 'Tersimpan di server',
      'sync.local': 'Mode simulasi lokal',
      'sync.preview': 'Mode pratinjau pengembang',
      'sync.locked': 'Portal terkunci PIN',
      'sync.closed': 'Formulir ditutup',
      'sync.expired': 'Tautan kedaluwarsa',
      'sync.error': 'Koneksi bermasalah',

      // Stage 0 Intake
      'intake.loading': 'Memuat formulir permintaan proyek...',
      'intake.gate_title': 'Formulir Permintaan Ditutup',
      'intake.gate_desc': 'Hubungi studio untuk mendapatkan tautan undangan khusus proyek Anda.',
      'intake.retry': 'Coba Muat Ulang',
      'intake.open_existing': 'Buka Portal Proyek Eksisting',
      'intake.passcode_title': 'Kode Akses Permintaan Proyek',
      'intake.passcode_desc': 'Masukkan kode akses yang dibagikan tim studio untuk membuka formulir.',
      'intake.passcode_label': 'Kode Akses Formulir',
      'intake.passcode_ph': 'Masukkan kode akses',
      'intake.passcode_btn': 'Buka Formulir Permintaan',
      'intake.title': 'Ajukan Permintaan Proyek Baru',
      'intake.sub': 'Cukup isi data inti di bawah ini. Harga resmi dan proposal akan kami susun setelah memahami detail kebutuhan pekerjaan Anda.',
      'intake.badge': 'Permintaan Baru',
      'intake.invite_detected': 'Undangan Khusus Terdeteksi:',
      'intake.name_label': 'Nama Lengkap Anda *',
      'intake.name_ph': 'Nama lengkap penanggung jawab',
      'intake.company_label': 'Nama Brand / Usaha (Opsional)',
      'intake.company_ph': 'Nama brand atau perusahaan',
      'intake.wa_label': 'Nomor WhatsApp Aktif *',
      'intake.wa_ph': 'Contoh: 6281234567890',
      'intake.email_label': 'Email Resmi (untuk salinan proposal)',
      'intake.email_ph': 'nama@perusahaan.com',
      'intake.service_label': 'Pilih Jenis Layanan Proyek *',
      'intake.brief_label': 'Ceritakan Kebutuhan Proyek Anda *',
      'intake.brief_ph': 'Tuliskan gambaran singkat proyek, halaman/fitur yang diinginkan, atau kendala saat ini...',
      'intake.extra_pill': 'OPSIONAL | BISA DIBUKA',
      'intake.extra_count': 'Keterangan Tambahan & Lampiran',
      'intake.extra_summary': 'Ingin Melengkapi Keterangan Proyek? Buka Detail Tambahan',
      'intake.extra_cue': 'Ketuk kartu ini jika Anda ingin menambahkan email, target selesai, contoh website referensi, atau mengunggah berkas brief agar kami dapat menyusun penawaran harga secara akurat.',
      'intake.extra_open_btn': 'Buka Detail +',
      'intake.extra_close_btn': 'Tutup -',
      'intake.extra_hint': 'Lengkapi kolom opsional berikut bila sudah tersedia agar tim studio lebih cepat memahami detail kebutuhan pekerjaan Anda.',
      'intake.industry_label': 'Bidang Usaha / Industri',
      'intake.industry_ph': 'Contoh: Konstruksi, Klinik, Konsultan, Kuliner, Edukasi',
      'intake.proj_title_label': 'Judul / Kebutuhan Khusus Proyek',
      'intake.proj_title_ph': 'Contoh: Website Company Profile Dua Bahasa',
      'intake.goals_label': 'Tujuan Utama & Target Pengunjung',
      'intake.goals_ph': 'Contoh: Meningkatkan kepercayaan mitra bisnis & pesan WhatsApp',
      'intake.deadline_label': 'Target Waktu Selesai',
      'intake.deadline_ph': 'Contoh: Akhir bulan ini / 3 Minggu / Fleksibel',
      'intake.domain_label': 'Alamat Website Saat Ini (Jika Ada)',
      'intake.domain_ph': 'https://brandanda.com atau Belum ada',
      'intake.ref_label': 'Contoh Website Referensi yang Disukai',
      'intake.ref_ph': 'https://contoh1.com, https://contoh2.com',
      'intake.upload_title': 'Unggah Dokumen Kebutuhan atau Contoh Gambar (Opsional)',
      'intake.upload_hint': 'Berkas tersimpan aman di Google Drive studio. Format: PNG, JPG, WEBP, atau PDF.',
      'intake.upload_btn': 'Unggah ke Drive',
      'intake.draft_hint': 'Isian otomatis tersimpan sementara selama tab browser ini terbuka.',
      'intake.submit_btn': 'Kirim Permintaan Proyek',
      'intake.success_alert': 'Permintaan Proyek Berhasil Dikirim!',
      'intake.ticket_label': 'Nomor Pengajuan Anda:',
      'intake.success_desc': 'Permintaan Anda beserta lampirannya sudah kami terima. Setelah ditinjau oleh tim studio, Anda akan menerima tautan Portal Proyek khusus serta kode PIN akses untuk melihat Proposal, Tagihan Uang Muka, dan pengisian materi.',
      'intake.wa_confirm': 'Konfirmasi via WhatsApp Studio',
      'intake.new_another': 'Ajukan Permintaan Lain',

      // Client Portal Gates & Banners
      'portal.loading': 'Memuat data portal proyek...',
      'portal.err_title': 'Gagal memuat data proyek',
      'portal.pin_title': 'Portal Dilindungi PIN Klien',
      'portal.pin_desc': 'Masukkan PIN proyek yang dibagikan tim studio untuk membuka dokumen proyek ini.',
      'portal.pin_label': 'PIN Akses Proyek',
      'portal.pin_ph': 'Masukkan PIN proyek',
      'portal.pin_btn': 'Buka Portal Proyek',
      'portal.pin_err': 'PIN proyek tidak sesuai.',
      'portal.locked_badge': 'Akses Dibatasi',
      'portal.locked_title': 'Halaman Sedang Dinonaktifkan',
      'portal.locked_desc': 'Dokumen ini sedang dinonaktifkan oleh pengembang sesuai tahapan proyek saat ini.',
      'portal.open_available': 'Buka Halaman yang Tersedia',
      'portal.enter_new_code': 'Masukkan Tautan / Kode Baru',
      'portal.sync_banner_text': 'Pembaruan status atau data proyek tersedia dari studio.',
      'portal.sync_apply': 'Muat Pembaruan',
      'portal.sync_later': 'Nanti',

      // Client Portal Pages
      'kickoff.title': 'Progres Proyek & Tautan Kerja',
      'kickoff.sub': 'Pantau tahapan pengerjaan serta buka tautan pratinjau desain, halaman uji coba, maupun website resmi.',
      'kickoff.links_title': 'Tautan Kerja & Pratinjau Proyek',
      'kickoff.milestones_title': 'Tahapan Pengerjaan Proyek',
      'prop.title': 'Proposal & Kesepakatan Kerja',
      'prop.sub': 'Ringkasan ruang lingkup pekerjaan, nilai investasi, estimasi waktu, dan tanda tangan persetujuan resmi.',
      'prop.doc_no': 'Nomor Dokumen:',
      'prop.studio': 'Studio / Pengembang',
      'prop.price': 'Nilai Paket Proyek',
      'prop.dp': 'Tahap Pembayaran',
      'prop.timeline': 'Estimasi Pengerjaan',
      'prop.in_scope': 'Pekerjaan yang Termasuk',
      'prop.out_scope': 'Di Luar Ruang Lingkup',
      'prop.terms_title': 'Ketentuan Pembayaran & Perubahan Ruang Lingkup:',
      'prop.terms_default': 'Pembayaran dilakukan sesuai tahapan resmi pada halaman Tagihan & Pembayaran. Permintaan penambahan fitur besar di luar ruang lingkup akan dicatat melalui formulir Permintaan Perubahan dan disepakati terpisah.',
      'prop.agree_text': 'Saya menyetujui ruang lingkup pekerjaan, estimasi waktu, dan nilai investasi pada Proposal ini sebagai dasar dimulainya proyek.',
      'prop.submit': 'Setujui & Kirim Final',

      'rev.title': 'Evaluasi Hasil & Permintaan Perubahan',
      'rev.sub': 'Periksa daftar hasil pekerjaan yang direncanakan serta ajukan permintaan tambah, kurangi, atau revisi secara terstruktur.',
      'rev.table_title': 'Evaluasi Daftar Hasil Pekerjaan',
      'rev.add_title': 'Tambah Fitur Baru',
      'rev.rem_title': 'Kurangi atau Batalkan Fitur',
      'rev.rev_title': 'Revisi Tampilan atau Alur Kerja',
      'rev.add_row': '+ Tambah Baris',
      'rev.submit': 'Kirim Permintaan Perubahan',

      'data.title': 'Pengisian Data & Materi Proyek',
      'data.sub': 'Lengkapi data utama di bawah ini. Bagian lanjutan dapat dibuka sesuai kebutuhan, dan semua isian tersimpan otomatis sementara.',
      'data.progress_label': 'Progres Pengisian Materi',
      'data.submit': 'Kirim Data Materi',
      'data.opt_domain': 'Domain, Hosting & Akses Pengelola (Opsional / Jika Sudah Ada)',
      'data.opt_sitemap': 'Daftar Menu & Halaman Website (Opsional)',
      'data.opt_services': 'Daftar Layanan / Produk Unggulan (Opsional)',
      'data.opt_seo': 'Pengaturan Pencarian Google & Analitik (Opsional)',

      'inv.title': 'Tagihan & Invoice Resmi Proyek',
      'inv.sub': 'Daftar tagihan bertahap, rincian rekening tujuan transfer, cetak PDF, dan unggah bukti transfer.',
      'inv.sheet_label': 'Lembar Tagihan Resmi',
      'inv.print_pdf': 'Cetak / Simpan PDF',
      'inv.heading': 'TAGIHAN / INVOICE',
      'inv.bill_to': 'Ditagihkan Kepada',
      'inv.details': 'Rincian Tagihan',
      'inv.transfer_to': 'Tujuan Transfer Pembayaran',
      'inv.copy_acc': 'Salin No. Rekening',
      'inv.pay_title': 'Konfirmasi & Unggah Bukti Pembayaran',
      'inv.pay_sub': 'Pilih berkas bukti transfer, tambahkan catatan singkat, lalu klik tombol kirim di bawah.',
      'inv.pay_submit': 'Unggah & Kirim Konfirmasi Pembayaran',

      'uat.title': 'Uji Coba & Persetujuan Hasil',
      'uat.sub': 'Periksa tampilan dan coba fungsi utama pada halaman pratinjau sebelum website diluncurkan resmi.',
      'uat.sec1': '1. Pemeriksaan Tampilan & Desain',
      'uat.sec2': '2. Pemeriksaan Fungsi Utama',
      'uat.pass_all': 'Tandai Semua Berhasil',
      'uat.submit': 'Kirim Hasil Uji Coba',

      'golive.title': 'Daftar Periksa Persiapan Peluncuran',
      'golive.sub': 'Pastikan seluruh poin kesiapan website sudah diperiksa sebelum diluncurkan secara resmi.',
      'golive.check_all': 'Centang Semua Poin',
      'golive.submit': 'Konfirmasi Siap Diluncurkan',

      'bast.title': 'Berita Acara Serah Terima & Masa Garansi',
      'bast.sub': 'Konfirmasi penerimaan hasil proyek, akses penuh pengelola, dan mulainya masa garansi pemeliharaan.',
      'bast.check_all': 'Centang Semua Poin',
      'bast.submit': 'Tandatangani & Terima Proyek',

      // Common form & signature actions
      'common.clear_sig': 'Bersihkan Tanda Tangan',
      'common.sig_draw': 'Gambar di Kanvas',
      'common.sig_type': 'Ketik Nama (Keyboard)',
      'common.sig_resign': 'Tanda Tangan Ulang',
      'common.sig_type_label': 'Ketik Nama Lengkap Penandatangan',
      'common.sig_type_agree': 'Saya menyatakan nama di atas berlaku sebagai tanda tangan digital resmi saya.',
      'common.clear_draft': 'Hapus Draf Lokal',
      'common.download_txt': 'Unduh .txt',
      'common.print_pdf': 'Cetak / PDF',
      'common.save_draft': 'Simpan Draf',
      'common.not_saved': 'Belum disimpan ke server.',
      'common.close': 'Tutup',
      'common.cancel': 'Batal',
      'common.continue': 'Lanjutkan',
      'common.confirm_action': 'Konfirmasi Tindakan',
      'common.copy_manual_title': 'Salin Teks Secara Manual',
      'common.select_all': 'Pilih Semua Teks',

      // Developer Workspace
      'dev.tab_leads': '1. Permintaan & Undangan',
      'dev.tab_projects': '2. Proyek & Halaman',
      'dev.tab_milestones': '3. Tahapan & Tautan',
      'dev.tab_invoices': '4. Tagihan & Invoice',
      'dev.tab_submissions': '5. Kiriman & Peninjauan',
      'dev.tab_blueprints': '6. Template Paket',
      'dev.tab_settings': '7. Pengaturan & Koneksi',
      'dev.q_leads': 'Permintaan Baru Masuk',
      'dev.q_invoices': 'Bukti Bayar Perlu Dicek',
      'dev.q_submissions': 'Kiriman Perlu Ditinjau',
      'dev.q_review': 'Tinjau',
      'dev.q_check': 'Periksa',
      'dev.save_project': 'Simpan Pengaturan Proyek',
      'dev.save_milestones': 'Simpan Tahapan',
      'dev.save_invoice': 'Simpan Tagihan',
      'dev.save_blueprint': 'Simpan Template',
      'dev.save_settings': 'Simpan Pengaturan',
      'dev.copy_wa_invite': 'Salin Pesan Akses ke WhatsApp Klien',
      'dev.scope_summary': 'Kustomisasi Ruang Lingkup & Daftar Periksa Proyek (Opsional)',
      'dev.approve_now': 'Setujui Langsung',
      'dev.save_review': 'Simpan Keputusan',

      // Status & category translations
      'status.DRAFT': 'Draf',
      'status.UNPAID': 'Belum Dibayar',
      'status.VERIFYING': 'Menunggu Verifikasi',
      'status.PAID': 'Lunas',
      'status.OVERDUE': 'Lewat Jatuh Tempo',
      'status.VOID': 'Dibatalkan',
      'status.PENDING_REVIEW': 'Menunggu Peninjauan',
      'status.APPROVED': 'Disetujui',
      'status.REVISION_NEEDED': 'Perlu Penyesuaian',
      'status.SUBMIT': 'Terkirim',
      'status.PENDING': 'Terjadwal',
      'status.IN_PROGRESS': 'Sedang Berjalan',
      'status.DONE': 'Selesai',
      'status.NEW': 'Baru Masuk',
      'status.FOLLOW_UP': 'Ditindaklanjuti',
      'status.CONVERTED': 'Sudah Jadi Proyek',
      'status.ARCHIVED': 'Diarsipkan',
      'status.OPEN': 'Aktif',
      'status.USED': 'Sudah Dipakai',
      'status.EXPIRED': 'Kedaluwarsa',
      'status.PASS': 'Berhasil',
      'status.FAIL': 'Perlu Perbaikan',
      'cat.logo': 'Logo Brand',
      'cat.photo': 'Foto Produk / Tim',
      'cat.document': 'Dokumen PDF',
      'cat.brand_guideline': 'Panduan Brand',
      'cat.content': 'Materi Konten',
      'cat.payment_proof': 'Bukti Pembayaran',
      'cat.deliverable': 'Hasil Proyek',
      'cat.general': 'Berkas Umum',

      // Pages
      'page.kickoff.label': '1. Progres & Panduan',
      'page.kickoff.desc': 'Tahapan pengerjaan proyek serta tautan pratinjau dan website resmi.',
      'page.proposal.label': '2. Proposal & Kesepakatan',
      'page.proposal.desc': 'Rincian pekerjaan, nilai investasi, dan tanda tangan persetujuan.',
      'page.revisi.label': '3. Permintaan Perubahan',
      'page.revisi.desc': 'Peninjauan hasil pekerjaan serta pengajuan tambah, kurang, atau revisi.',
      'page.data.label': '4. Pengisian Data & Materi',
      'page.data.desc': 'Pengumpulan profil usaha, konten, domain, dan unggah aset ke Google Drive.',
      'page.invoice.label': '5. Tagihan & Pembayaran',
      'page.invoice.desc': 'Rincian tagihan bertahap, cetak PDF, dan unggah bukti transfer.',
      'page.uat.label': '6. Uji Coba & Persetujuan',
      'page.uat.desc': 'Pemeriksaan tampilan dan uji fungsi pratinjau sebelum peluncuran.',
      'page.golive.label': '7. Persiapan Peluncuran',
      'page.golive.desc': 'Daftar periksa kesiapan domain, keamanan HTTPS, dan peluncuran.',
      'page.bast.label': '8. Serah Terima & Garansi',
      'page.bast.desc': 'Berita Acara Serah Terima hasil proyek, akses penuh, dan masa garansi.',

      // Next-step client guidance
      'next.proposal': 'Langkah disarankan: Tinjau dan setujui Proposal & Kesepakatan Kerja agar pengerjaan bisa dimulai.',
      'next.invoice': 'Langkah disarankan: Selesaikan tagihan aktif dan unggah bukti transfer pada halaman Tagihan & Pembayaran.',
      'next.data': 'Langkah disarankan: Lengkapi data brand dan unggah materi pendukung pada halaman Pengisian Data & Materi.',
      'next.uat': 'Langkah disarankan: Periksa pratinjau dan kirim hasil Uji Coba & Persetujuan sebelum peluncuran.',
      'next.golive': 'Langkah disarankan: Periksa poin kesiapan peluncuran pada halaman Persiapan Peluncuran.',
      'next.bast': 'Langkah disarankan: Tandatangani Berita Acara Serah Terima untuk mengaktifkan masa garansi.',
      'next.revision': 'Ada catatan penyesuaian dari studio pada halaman yang ditandai. Silakan periksa dan kirim ulang.',
      'next.all_good': 'Seluruh tahap aktif berjalan lancar. Pantau kemajuan proyek di bawah ini.',
      'next.goto_btn': 'Buka Halaman Ini',

      // Dynamic JS UI strings
      'intake.att_empty_title': 'Belum ada lampiran pendukung',
      'intake.att_empty_desc': 'Unggah dokumen penjelasan, sketsa, atau PDF pendukung bila diperlukan.',
      'intake.att_saved_drive': 'Status: Tersimpan di Drive',
      'intake.gate_used_title': 'Undangan Sudah Digunakan',
      'intake.gate_invalid_title': 'Undangan Tidak Berlaku',
      'intake.gate_closed_title': 'Formulir Tidak Tersedia',
      'intake.gate_closed_desc': 'Halaman permintaan proyek sedang ditutup.',
      'intake.gate_temp_closed_title': 'Formulir Permintaan Ditutup Sementara',
      'intake.gate_temp_closed_desc': 'Silakan hubungi tim pengembang untuk mendapatkan tautan undangan khusus proyek Anda.',
      'intake.gate_conn_err': 'Koneksi Gagal',
      'intake.passcode_expired': 'Sesi kode akses telah berakhir. Masukkan ulang kode akses formulir.',
      'intake.err_name': 'Nama lengkap penanggung jawab wajib diisi.',
      'intake.err_wa': 'Nomor WhatsApp aktif wajib diisi.',
      'intake.err_brief': 'Ringkasan kebutuhan proyek wajib diisi.',
      'intake.err_required_all': 'Mohon lengkapi nama, nomor WhatsApp, dan ringkasan kebutuhan proyek sebelum mengirim.',
      'intake.err_submit_fail': 'Gagal mengirim permintaan proyek.',
      'kickoff.portal_active': 'Portal Aktif',
      'kickoff.portal_inactive': 'Portal Nonaktif',
      'kickoff.env_design': 'Pratinjau Desain',
      'kickoff.env_staging': 'Halaman Uji Coba (Staging)',
      'kickoff.env_live': 'Website Resmi (Live)',
      'kickoff.env_admin': 'Halaman Pengelola (Admin)',
      'kickoff.open_link': 'Buka Tautan',
      'kickoff.no_links': 'Tautan pratinjau desain dan halaman uji coba akan muncul di sini setelah pengerjaan dimulai.',
      'data.assets_empty_title': 'Belum ada berkas aset',
      'data.assets_empty_desc': 'Unggah logo, foto produk, atau dokumen pendukung ke folder Google Drive proyek.',
      'inv.empty_title': 'Belum ada tagihan diterbitkan',
      'inv.empty_desc': 'Invoice termin pembayaran akan tampil di sini setelah diterbitkan oleh tim studio.',
      'inv.col_no': 'No. Invoice',
      'inv.col_title': 'Judul Tagihan',
      'inv.col_due': 'Jatuh Tempo',
      'inv.col_total': 'Total',
      'inv.col_status': 'Status',
      'inv.col_action': 'Aksi',
      'inv.opened': 'Sedang Dibuka',
      'inv.view_detail': 'Lihat Detail',
      'common.remove': 'Hapus',
      'common.attachment': 'Lampiran',
      'common.sending': 'Mengirim...',
      'common.saving': 'Menyimpan...',
      'common.sig_saved': 'Tanda tangan tersimpan di Drive',
      'common.saved_drive': 'Tersimpan di Drive',
      'common.uploaded': 'Diunggah',
      'common.file': 'Berkas',
      'common.sent_final': 'Terkirim final',
      'status.DRAFT_SAVED': 'Draf Tersimpan',
      'paper.ruled': 'Bergaris',
      'paper.dots': 'Titik',
      'paper.plain': 'Polos',
      'archive.banner_title': 'ARSIP PROYEK SELESAI (HANYA-BACA)',
      'archive.banner_desc': 'Proyek ini telah selesai dan diarsipkan sebagai catatan garansi & riwayat resmi. Formulir pengisian dinonaktifkan.',
      'bundle.download': 'Unduh Ringkasan (.html)',
      'notes.client_title': 'Catatan Lapangan Studio (Margin Notes)',
      'notes.dev_title': 'Catatan Lapangan Proyek (Margin Notes)'
    },

    en: {
      // Shared & header
      'app.title_suffix': 'Project Request & Client Portal',
      'hdr.has_link': 'Have a Project Link?',
      'hdr.switch_link': 'Switch Project Link',
      'hdr.project_prefix': 'PROJECT: ',
      'hdr.dev_badge': 'Developer Mode',
      'hdr.preview_client': 'Preview as Client',
      'hdr.refresh': 'Refresh',
      'hdr.logout': 'Sign Out',
      'hdr.preview_bar_prefix': 'Client Preview Mode (Read-Only) active for project',
      'hdr.preview_bar_suffix': 'Submission buttons are disabled.',
      'hdr.return_dev': 'Return to Developer Workspace',

      // Sync icon tooltips
      'sync.loading': 'Loading data...',
      'sync.saving': 'Saving...',
      'sync.connected': 'Connected to server',
      'sync.saved': 'Saved to server',
      'sync.local': 'Local simulation mode',
      'sync.preview': 'Developer preview mode',
      'sync.locked': 'PIN locked',
      'sync.closed': 'Form closed',
      'sync.expired': 'Link expired',
      'sync.error': 'Connection issue',

      // Stage 0 Intake
      'intake.loading': 'Loading project request form...',
      'intake.gate_title': 'Request Form Closed',
      'intake.gate_desc': 'Please contact the studio to obtain your private project invitation link.',
      'intake.retry': 'Try Reloading',
      'intake.open_existing': 'Open Existing Project Portal',
      'intake.passcode_title': 'Project Request Access Code',
      'intake.passcode_desc': 'Enter the access code shared by the studio to unlock the request form.',
      'intake.passcode_label': 'Form Access Code',
      'intake.passcode_ph': 'Enter access code',
      'intake.passcode_btn': 'Open Request Form',
      'intake.title': 'Submit a New Project Request',
      'intake.sub': 'Fill in the key details below. Official pricing and a formal proposal will be prepared after we review your full work scope.',
      'intake.badge': 'New Request',
      'intake.invite_detected': 'Private Invitation Detected:',
      'intake.name_label': 'Your Full Name *',
      'intake.name_ph': 'Full name of contact person',
      'intake.company_label': 'Brand / Company Name (Optional)',
      'intake.company_ph': 'Brand or business name',
      'intake.wa_label': 'Active WhatsApp Number *',
      'intake.wa_ph': 'Example: 6281234567890',
      'intake.email_label': 'Official Email (for proposal copy)',
      'intake.email_ph': 'name@company.com',
      'intake.service_label': 'Select Service Type *',
      'intake.brief_label': 'Tell Us About Your Project *',
      'intake.brief_ph': 'Briefly describe your goals, required pages/features, or current challenges...',
      'intake.extra_pill': 'OPTIONAL | EXPANDABLE',
      'intake.extra_count': 'Extra Context & Attachments',
      'intake.extra_summary': 'Want to Add More Project Details? Expand Optional Notes',
      'intake.extra_cue': 'Click this highlighted note card if you would like to add your email, target timeline, reference websites, or upload brief files so we can quote accurately.',
      'intake.extra_open_btn': 'Expand +',
      'intake.extra_close_btn': 'Collapse -',
      'intake.extra_hint': 'Fill in any optional items below if available so our studio team can review your full requirements right away.',
      'intake.industry_label': 'Industry / Business Field',
      'intake.industry_ph': 'Example: Construction, Healthcare, Consulting, F&B, Education',
      'intake.proj_title_label': 'Specific Project Title / Type',
      'intake.proj_title_ph': 'Example: Bilingual Company Profile Website',
      'intake.goals_label': 'Main Goal & Target Audience',
      'intake.goals_ph': 'Example: Increase partner trust and WhatsApp inquiries',
      'intake.deadline_label': 'Target Launch Timeframe',
      'intake.deadline_ph': 'Example: End of month / 3 Weeks / Flexible',
      'intake.domain_label': 'Current Website (If Any)',
      'intake.domain_ph': 'https://yourbrand.com or None yet',
      'intake.ref_label': 'Favorite Reference Websites',
      'intake.ref_ph': 'https://example1.com, https://example2.com',
      'intake.upload_title': 'Upload Brief Document or Visual Reference (Optional)',
      'intake.upload_hint': 'Files are stored privately in studio Google Drive. Accepted: PNG, JPG, WEBP, or PDF.',
      'intake.upload_btn': 'Upload to Drive',
      'intake.draft_hint': 'Your entries are automatically saved locally while this browser tab is open.',
      'intake.submit_btn': 'Submit Project Request',
      'intake.success_alert': 'Project Request Submitted Successfully!',
      'intake.ticket_label': 'Your Request Number:',
      'intake.success_desc': 'Your request and attachments have been received. Once reviewed by the studio, you will receive a private Project Portal link and access PIN to view the Proposal, Down Payment Invoice, and onboarding forms.',
      'intake.wa_confirm': 'Confirm via Studio WhatsApp',
      'intake.new_another': 'Submit Another Request',

      // Client Portal Gates & Banners
      'portal.loading': 'Loading project portal...',
      'portal.err_title': 'Failed to load project data',
      'portal.pin_title': 'Client PIN Protected Portal',
      'portal.pin_desc': 'Enter the project PIN shared by the studio to unlock your project documents.',
      'portal.pin_label': 'Project Access PIN',
      'portal.pin_ph': 'Enter project PIN',
      'portal.pin_btn': 'Unlock Project Portal',
      'portal.pin_err': 'Incorrect project PIN.',
      'portal.locked_badge': 'Restricted Access',
      'portal.locked_title': 'Page Currently Disabled',
      'portal.locked_desc': 'This document is currently disabled by the studio according to your project stage.',
      'portal.open_available': 'Open Available Page',
      'portal.enter_new_code': 'Enter Link / Access Code',
      'portal.sync_banner_text': 'Project status or data updates are available from the studio.',
      'portal.sync_apply': 'Load Updates',
      'portal.sync_later': 'Later',

      // Client Portal Pages
      'kickoff.title': 'Project Progress & Working Links',
      'kickoff.sub': 'Track project milestones and open design previews, staging site, or your live website.',
      'kickoff.links_title': 'Project Links & Previews',
      'kickoff.milestones_title': 'Project Milestones',
      'prop.title': 'Proposal & Scope Agreement',
      'prop.sub': 'Summary of project scope, package value, timeline estimate, and digital approval signature.',
      'prop.doc_no': 'Document No.:',
      'prop.studio': 'Studio / Developer',
      'prop.price': 'Package Value',
      'prop.dp': 'Payment Terms',
      'prop.timeline': 'Estimated Timeline',
      'prop.in_scope': 'Included Scope',
      'prop.out_scope': 'Out of Scope',
      'prop.terms_title': 'Payment & Scope Change Terms:',
      'prop.terms_default': 'Payments follow the schedule listed on the Invoices & Payments page. Major additions outside the agreed scope will be recorded in a Change Request and agreed separately.',
      'prop.agree_text': 'I agree to the scope of work, estimated timeline, and package value in this Proposal as the basis to start the project.',
      'prop.submit': 'Approve & Submit Final',

      'rev.title': 'Deliverables Review & Change Request',
      'rev.sub': 'Review planned deliverables and request additions, removals, or adjustments in a structured format.',
      'rev.table_title': 'Deliverables Evaluation',
      'rev.add_title': 'Add New Features',
      'rev.rem_title': 'Remove or Cancel Items',
      'rev.rev_title': 'Design or Workflow Revisions',
      'rev.add_row': '+ Add Row',
      'rev.submit': 'Submit Change Request',

      'data.title': 'Project Data & Content Onboarding',
      'data.sub': 'Complete the essential items below. Optional sections can be expanded as needed, and drafts auto-save locally.',
      'data.progress_label': 'Content Completion Progress',
      'data.submit': 'Submit Onboarding Data',
      'data.opt_domain': 'Domain, Hosting & Access Notes (Optional / If Available)',
      'data.opt_sitemap': 'Website Pages & Navigation (Optional)',
      'data.opt_services': 'Services / Products List (Optional)',
      'data.opt_seo': 'Google Search (SEO) & Analytics (Optional)',

      'inv.title': 'Official Project Invoices & Payments',
      'inv.sub': 'View stage invoices, bank transfer details, print PDF, and upload payment proof.',
      'inv.sheet_label': 'Official Invoice Sheet',
      'inv.print_pdf': 'Print / Save PDF',
      'inv.heading': 'INVOICE',
      'inv.bill_to': 'Billed To',
      'inv.details': 'Invoice Details',
      'inv.transfer_to': 'Payment Transfer Details',
      'inv.copy_acc': 'Copy Account No.',
      'inv.pay_title': 'Confirm & Upload Payment Proof',
      'inv.pay_sub': 'Select your transfer receipt image or PDF, add a short note, and click submit below.',
      'inv.pay_submit': 'Upload & Send Payment Confirmation',

      'uat.title': 'Testing & Quality Approval (UAT)',
      'uat.sub': 'Verify the visual layout and core functions on the preview site before official launch.',
      'uat.sec1': '1. Design & Layout Check',
      'uat.sec2': '2. Core Functionality Check',
      'uat.pass_all': 'Mark All Passed',
      'uat.submit': 'Submit Test Results',

      'golive.title': 'Pre-Launch Readiness Checklist',
      'golive.sub': 'Confirm all launch readiness items have been checked before going live.',
      'golive.check_all': 'Check All Items',
      'golive.submit': 'Confirm Ready to Launch',

      'bast.title': 'Project Handover & Warranty (BAST)',
      'bast.sub': 'Confirm acceptance of final deliverables, full account access, and start of warranty support.',
      'bast.check_all': 'Check All Items',
      'bast.submit': 'Sign & Accept Handover',

      // Common form & signature actions
      'common.clear_sig': 'Clear Signature',
      'common.sig_draw': 'Draw on Canvas',
      'common.sig_type': 'Type Name (Keyboard)',
      'common.sig_resign': 'Sign Again',
      'common.sig_type_label': 'Type Signer Full Name',
      'common.sig_type_agree': 'I confirm the typed name above serves as my official digital signature.',
      'common.clear_draft': 'Clear Local Draft',
      'common.download_txt': 'Download .txt',
      'common.print_pdf': 'Print / PDF',
      'common.save_draft': 'Save Draft',
      'common.not_saved': 'Not yet saved to server.',
      'common.close': 'Close',
      'common.cancel': 'Cancel',
      'common.continue': 'Continue',
      'common.confirm_action': 'Confirm Action',
      'common.copy_manual_title': 'Copy Text Manually',
      'common.select_all': 'Select All Text',

      // Developer Workspace
      'dev.tab_leads': '1. Requests & Invites',
      'dev.tab_projects': '2. Projects & Pages',
      'dev.tab_milestones': '3. Milestones & Links',
      'dev.tab_invoices': '4. Invoices',
      'dev.tab_submissions': '5. Submissions & Review',
      'dev.tab_blueprints': '6. Service Templates',
      'dev.tab_settings': '7. Studio Settings',
      'dev.q_leads': 'New Incoming Requests',
      'dev.q_invoices': 'Payments to Verify',
      'dev.q_submissions': 'Submissions to Review',
      'dev.q_review': 'Review',
      'dev.q_check': 'Inspect',
      'dev.save_project': 'Save Project Settings',
      'dev.save_milestones': 'Save Milestones',
      'dev.save_invoice': 'Save Invoice',
      'dev.save_blueprint': 'Save Template',
      'dev.save_settings': 'Save Settings',
      'dev.copy_wa_invite': 'Copy WhatsApp Portal Message',
      'dev.scope_summary': 'Customize Project Scope & Checklists (Optional)',
      'dev.approve_now': 'Approve Now',
      'dev.save_review': 'Save Decision',

      // Status & category translations
      'status.DRAFT': 'Draft',
      'status.UNPAID': 'Unpaid',
      'status.VERIFYING': 'Verifying Payment',
      'status.PAID': 'Paid',
      'status.OVERDUE': 'Overdue',
      'status.VOID': 'Voided',
      'status.PENDING_REVIEW': 'Pending Review',
      'status.APPROVED': 'Approved',
      'status.REVISION_NEEDED': 'Revision Needed',
      'status.SUBMIT': 'Submitted',
      'status.PENDING': 'Scheduled',
      'status.IN_PROGRESS': 'In Progress',
      'status.DONE': 'Completed',
      'status.NEW': 'New',
      'status.FOLLOW_UP': 'Following Up',
      'status.CONVERTED': 'Converted',
      'status.ARCHIVED': 'Archived',
      'status.OPEN': 'Active',
      'status.USED': 'Used',
      'status.EXPIRED': 'Expired',
      'status.PASS': 'Passed',
      'status.FAIL': 'Needs Fix',
      'cat.logo': 'Brand Logo',
      'cat.photo': 'Photos',
      'cat.document': 'PDF Document',
      'cat.brand_guideline': 'Brand Guideline',
      'cat.content': 'Content Material',
      'cat.payment_proof': 'Payment Proof',
      'cat.deliverable': 'Deliverable',
      'cat.general': 'General File',

      // Pages
      'page.kickoff.label': '1. Progress & Links',
      'page.kickoff.desc': 'Project milestones plus design, staging, and live links.',
      'page.proposal.label': '2. Proposal & Scope',
      'page.proposal.desc': 'Project deliverables, pricing terms, and approval signature.',
      'page.revisi.label': '3. Change Request',
      'page.revisi.desc': 'Evaluate deliverables and request additions or revisions.',
      'page.data.label': '4. Data & Assets',
      'page.data.desc': 'Brand info, content, domain details, and Drive uploads.',
      'page.invoice.label': '5. Invoices & Payment',
      'page.invoice.desc': 'Stage billing, PDF print, and transfer receipt upload.',
      'page.uat.label': '6. Testing & UAT',
      'page.uat.desc': 'Review layout and test functionality before launch.',
      'page.golive.label': '7. Launch Checklist',
      'page.golive.desc': 'Domain, HTTPS security, and pre-launch verification.',
      'page.bast.label': '8. Handover & SLA',
      'page.bast.desc': 'Final acceptance certificate, access handover, and warranty.',

      // Next-step client guidance
      'next.proposal': 'Recommended next step: Review and sign the Proposal & Scope Agreement so work can begin.',
      'next.invoice': 'Recommended next step: Settle the active invoice and upload your transfer proof.',
      'next.data': 'Recommended next step: Fill in your brand details and upload materials on the Data & Assets page.',
      'next.uat': 'Recommended next step: Check the preview site and submit your Testing & UAT approval.',
      'next.golive': 'Recommended next step: Verify the Launch Checklist items before going live.',
      'next.bast': 'Recommended next step: Sign the Project Handover certificate to activate warranty support.',
      'next.revision': 'The studio requested adjustments on a highlighted page. Please review and resubmit.',
      'next.all_good': 'Everything is on track. Follow live project milestones below.',
      'next.goto_btn': 'Go to Page',

      // Dynamic JS UI strings
      'intake.att_empty_title': 'No attachments yet',
      'intake.att_empty_desc': 'Upload brief documents, sketches, or supporting PDFs if needed.',
      'intake.att_saved_drive': 'Status: Saved in Drive',
      'intake.gate_used_title': 'Invitation Already Used',
      'intake.gate_invalid_title': 'Invalid Invitation Link',
      'intake.gate_closed_title': 'Form Unavailable',
      'intake.gate_closed_desc': 'This project request form is currently closed.',
      'intake.gate_temp_closed_title': 'Request Form Temporarily Closed',
      'intake.gate_temp_closed_desc': 'Please contact our studio to get a private project invitation link.',
      'intake.gate_conn_err': 'Connection Failed',
      'intake.passcode_expired': 'Access code session expired. Please re-enter the form access code.',
      'intake.err_name': 'Full contact name is required.',
      'intake.err_wa': 'Active WhatsApp number is required.',
      'intake.err_brief': 'Project summary is required.',
      'intake.err_required_all': 'Please enter your name, WhatsApp number, and project summary before submitting.',
      'intake.err_submit_fail': 'Failed to submit project request.',
      'kickoff.portal_active': 'Portal Active',
      'kickoff.portal_inactive': 'Portal Inactive',
      'kickoff.env_design': 'Design Preview',
      'kickoff.env_staging': 'Staging Site',
      'kickoff.env_live': 'Live Website',
      'kickoff.env_admin': 'Admin Console',
      'kickoff.open_link': 'Open Link',
      'kickoff.no_links': 'Design preview and staging links will appear here once work begins.',
      'data.assets_empty_title': 'No uploaded files yet',
      'data.assets_empty_desc': 'Upload your logo, product photos, or documents to your project Google Drive folder.',
      'inv.empty_title': 'No invoices issued yet',
      'inv.empty_desc': 'Milestone payment invoices will appear here once issued by the studio.',
      'inv.col_no': 'Invoice No.',
      'inv.col_title': 'Description',
      'inv.col_due': 'Due Date',
      'inv.col_total': 'Total',
      'inv.col_status': 'Status',
      'inv.col_action': 'Action',
      'inv.opened': 'Viewing',
      'inv.view_detail': 'View Details',
      'common.remove': 'Remove',
      'common.attachment': 'Attachment',
      'common.sending': 'Sending...',
      'common.saving': 'Saving...',
      'common.sig_saved': 'Signature saved in Drive',
      'common.saved_drive': 'Saved in Drive',
      'common.uploaded': 'Uploaded',
      'common.file': 'File',
      'common.sent_final': 'Submitted final',
      'status.DRAFT_SAVED': 'Draft Saved',
      'paper.ruled': 'Ruled',
      'paper.dots': 'Dots',
      'paper.plain': 'Plain',
      'archive.banner_title': 'COMPLETED PROJECT ARCHIVE (READ-ONLY)',
      'archive.banner_desc': 'This project is completed and archived as an official warranty & history record. Form editing is disabled.',
      'bundle.download': 'Download Summary (.html)',
      'notes.client_title': 'Studio Field Notes (Margin Notes)',
      'notes.dev_title': 'Project Field Notes (Margin Notes)'
    }
  };

  let currentLang = 'id';

  function detectInitialLang() {
    try {
      const qs = new URLSearchParams(global.location ? global.location.search : '').get('lang');
      if (qs && (qs.toLowerCase() === 'en' || qs.toLowerCase() === 'id')) {
        return qs.toLowerCase();
      }
      const saved = global.localStorage ? global.localStorage.getItem(LANG_STORAGE_KEY) : '';
      if (saved === 'en' || saved === 'id') return saved;
    } catch (e) { }
    return 'id';
  }

  currentLang = detectInitialLang();

  function getLang() {
    return currentLang;
  }

  function t(key, varsOrFallback) {
    const table = DICT[currentLang] || DICT.id;
    let val = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : DICT.id[key];
    if (val === undefined) {
      return typeof varsOrFallback === 'string' ? varsOrFallback : key;
    }
    if (varsOrFallback && typeof varsOrFallback === 'object') {
      Object.keys(varsOrFallback).forEach(k => {
        val = val.replace(new RegExp('\\{' + k + '\\}', 'g'), String(varsOrFallback[k]));
      });
    }
    return val;
  }

  function applyDomTranslations(root) {
    const scope = root || (typeof document !== 'undefined' ? document : null);
    if (!scope) return;

    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = currentLang;
    }

    scope.querySelectorAll('[data-i18n]').forEach(el => {
      const k = el.getAttribute('data-i18n');
      if (!k) return;
      const tr = t(k);
      if (tr !== k) el.textContent = tr;
    });

    scope.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const k = el.getAttribute('data-i18n-placeholder');
      if (!k) return;
      const tr = t(k);
      if (tr !== k) el.setAttribute('placeholder', tr);
    });

    scope.querySelectorAll('[data-i18n-aria]').forEach(el => {
      const k = el.getAttribute('data-i18n-aria');
      if (!k) return;
      const tr = t(k);
      if (tr !== k) el.setAttribute('aria-label', tr);
    });

    scope.querySelectorAll('[data-i18n-title]').forEach(el => {
      const k = el.getAttribute('data-i18n-title');
      if (!k) return;
      const tr = t(k);
      if (tr !== k) el.setAttribute('title', tr);
    });

    scope.querySelectorAll('[data-set-lang]').forEach(btn => {
      const btnLang = btn.getAttribute('data-set-lang');
      const active = btnLang === currentLang;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function setLang(nextLang) {
    const clean = String(nextLang || '').trim().toLowerCase() === 'en' ? 'en' : 'id';
    currentLang = clean;
    try {
      if (global.localStorage) global.localStorage.setItem(LANG_STORAGE_KEY, clean);
    } catch (e) { }
    applyDomTranslations();
    try {
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('agencyhub:lang-changed', { detail: { lang: clean } }));
      }
    } catch (e) { }
  }

  function bindLangSwitcher() {
    if (typeof document === 'undefined') return;
    applyDomTranslations();
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest && e.target.closest('[data-set-lang]');
      if (!btn) return;
      const lang = btn.getAttribute('data-set-lang');
      if (lang && lang !== currentLang) {
        setLang(lang);
      }
    });
  }

  global.AgencyHubI18n = {
    getLang,
    setLang,
    t,
    applyDomTranslations,
    bindLangSwitcher
  };
})(window);
