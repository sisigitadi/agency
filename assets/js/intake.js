/**
 * Stage 0: Project Request & Discovery Brief (Hybrid Access: Public Link + Private Invite).
 */

(function (global) {
  const C = global.AgencyHubConfig;
  const U = global.AgencyHubUtils;
  const Api = global.AgencyHubApi;
  const I18n = global.AgencyHubI18n;

  function t(key, fallback) {
    return (I18n && typeof I18n.t === 'function') ? I18n.t(key, fallback) : (fallback || key);
  }

  function isEn() {
    return I18n && typeof I18n.getLang === 'function' && I18n.getLang() === 'en';
  }

  // Display-only translation for dynamic blueprint/family labels; stored
  // and submitted values stay in Indonesian.
  function tl(value) {
    return (I18n && typeof I18n.trLabel === 'function') ? I18n.trLabel(value) : value;
  }

  const DRAFT_PREFIX = 'agency_hub_intake_draft_';
  let editingIntakeAttIdx = -1;
  // Answers to per-service brief fields, kept per blueprint so switching
  // services back and forth never loses what the client already typed.
  const briefAnswersByBlueprint = {};
  const routingAnswersByBlueprint = {};

  // Atribusi sumber lead (r191): dari halaman/channel mana prospek datang,
  // agar developer tahu halaman sigitadi.id atau kampanye mana yang
  // menghasilkan permintaan. Hanya slug layanan, parameter UTM, dan host
  // perujuk (tanpa path/query perujuk, tanpa data pribadi lain). Backend
  // menyimpan payload JSON utuh, jadi tidak perlu perubahan backend.
  // Ditangkap sekali saat formulir pertama dibuka, sebelum URL dibersihkan
  // atau prospek berpindah tampilan di dalam aplikasi satu halaman ini.
  let capturedLeadSource = null;
  function sanitizeSourceValue(value, maxLen) {
    return String(value || '')
      .replace(/[\u0000-\u001f\u007f<>"'`\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }
  function captureLeadSource() {
    if (capturedLeadSource) return capturedLeadSource;
    const source = {};
    try {
      const qs = new URLSearchParams(global.location ? global.location.search : '');
      const layanan = sanitizeSourceValue(qs.get('layanan'), 80)
        .toLowerCase().replace(/^\/+|\/+$/g, '');
      if (/^[a-z0-9][a-z0-9-]*$/.test(layanan)) source.layanan = layanan;
      ['utm_source', 'utm_medium', 'utm_campaign'].forEach(k => {
        const v = sanitizeSourceValue(qs.get(k), 80);
        if (v) source[k] = v;
      });
      const ref = String((global.document && global.document.referrer) || '').trim();
      if (ref) {
        try {
          const host = new URL(ref).hostname.toLowerCase().slice(0, 120);
          const ownHost = String((global.location && global.location.hostname) || '').toLowerCase();
          if (host && host !== ownHost && /^[a-z0-9][a-z0-9.-]*$/.test(host)) {
            source.referrer_host = host;
          }
        } catch (e) { }
      }
    } catch (e) { }
    capturedLeadSource = source;
    return source;
  }

  // Short examples shown as placeholders in the green family panel so a
  // prospect immediately sees what kind of answer helps. Placeholder only:
  // never prefilled, never submitted, saved answers still win.
  const BRIEF_FIELD_EXAMPLES = {
    'Nama acara & penyelenggara': 'Seminar AI untuk UMKM — Dinas Koperasi Tangerang',
    'Tanggal, jam, kota/online': '20 Jan 2027, 09.00–12.00, online via Zoom',
    'Estimasi peserta & profil audiens': '80 peserta, pemilik UMKM pemula',
    'Topik diminta & durasi sesi': 'Praktik prompt untuk promosi, 90 menit',
    'Kebutuhan sertifikat/materi': 'Sertifikat digital + slide PDF untuk peserta',
    'PIC acara': 'Bu Rina, panitia seminar',
    'Jumlah peserta & level': '25 staf, baru mulai pakai AI',
    'Durasi jam/hari, online/offline': '1 hari, 6 jam, offline di kantor',
    'Tools AI yang dipakai peserta': 'ChatGPT dan Gemini versi gratis',
    'Tujuan praktik per divisi': 'Marketing bikin caption, admin bikin balasan chat',
    'Topik & audiens': 'Keamanan data untuk guru dan staf sekolah',
    'Durasi sesi': '60 menit + 15 menit tanya jawab',
    'Template brand penyelenggara': 'Ada template PowerPoint logo perusahaan',
    'Sumber materi dari klien': 'Ada SOP dan materi lama dalam PDF',
    'URL & platform/CMS': 'tokosaya.id — WordPress + WooCommerce',
    'Izin tertulis pengujian': 'Ada surat izin dari pemilik website',
    'Jendela waktu pengujian': 'Sabtu 22.00–Minggu 04.00 WIB',
    'Kontak teknis': 'Pak Dedi, admin website',
    'Kebutuhan NDA': 'Perlu NDA sebelum pengujian',
    'Jumlah endpoint/server': '40 laptop + 3 server',
    'Infrastruktur & log source saat ini': 'Server Linux, log firewall dan web server',
    'Kebutuhan compliance': 'Audit internal dan ISO 27001',
    'Akses admin': 'Ada akses admin server',
    'Jumlah karyawan/perangkat': '12 karyawan, 15 laptop/HP',
    'Email & akun penting': 'Email kantor, Instagram, dan marketplace',
    'Backup saat ini': 'Backup manual ke hard disk tiap bulan',
    'Riwayat insiden': 'Pernah kena phishing tahun lalu',
    'Platform & bahasa': 'Platform X, Bahasa Indonesia',
    'Volume tugas/jam': '20 jam/minggu, ±100 tugas',
    'Guideline penilaian': 'Ada guideline dan contoh jawaban',
    'Jadwal/shift': 'Senin–Jumat, 19.00–23.00 WIB',
    'Tarif per jam/tugas': 'Rp150.000/jam atau per tugas',
    'Model/produk yang dievaluasi': 'Chatbot layanan pelanggan versi beta',
    'Dataset/rubrik': 'Ada 500 prompt + rubrik akurasi dan nada',
    'Jumlah pasangan prompt-respons': '500 pasangan',
    'Bahasa & format output': 'Bahasa Indonesia, hasil di spreadsheet',
    'Deadline batch': 'Selesai 30 Jan 2027',
    'Aplikasi saat ini': 'Website katalog + spreadsheet pesanan',
    'Fitur AI diinginkan': 'Rekomendasi produk dan ringkasan chat',
    'API/provider': 'Belum tahu, minta rekomendasi',
    'Data sensitif?': 'Ada data pelanggan, harus aman',
    'Volume pemakaian': '±1.000 chat per bulan',
    'Proses manual saat ini': 'Copy pesanan WA ke spreadsheet tiap sore',
    'Tools yang dipakai': 'WhatsApp, Google Sheets, email',
    'Frekuensi & volume': 'Harian, ±50 pesanan',
    'Siapa approver': 'Owner menyetujui sebelum kirim',
    'Nomor WA bisnis': 'Nomor WA toko yang sudah aktif',
    'Katalog/FAQ': 'Ada katalog PDF dan 30 FAQ',
    'Jam operasional': 'Setiap hari 08.00–21.00 WIB',
    'Eskalasi ke manusia': 'Kalau komplain/refund, teruskan ke admin',
    'Bahasa': 'Bahasa Indonesia santai',
    'Siapa pengguna & peran aksesnya': 'Admin, staf, dan pelanggan dengan hak akses berbeda',
    'Data apa yang diolah': 'Data pesanan, jadwal, dan pembayaran pelanggan',
    'Proses/alur kerja yang mau dirapikan': 'Pemesanan jadwal sampai persetujuan admin',
    'Pilihan paket: MVP, Standar, atau Lengkap': 'Paket MVP dulu untuk uji ide',
    'Jenis website: profil, landing page, portofolio, toko online, atau jasa/booking': 'Website profil perusahaan',
    'Halaman yang dibutuhkan': 'Beranda, Tentang, Layanan, Galeri, Kontak',
    'Materi & aset yang sudah ada': 'Logo dan foto layanan sudah siap',
    'Tujuan pemasaran website': 'Calon klien percaya lalu chat WhatsApp',
    'Domain/hosting': 'Sudah punya domain, belum ada hosting',
    'Materi & aset': 'Logo dan foto layanan sudah siap',
    'URL website': 'kliniksaya.id',
    'Keyword/topik target': 'klinik gigi Tangerang, implant gigi',
    'Kompetitor': 'kliniksebelah.id dan dentalcare.id',
    'Akses Search Console/Analytics': 'Ada akses pemilik',
    'URL & stack': 'tokosaya.id — WordPress',
    'Akses pengelola': 'Ada akses admin dan hosting',
    'SLA jam kerja': 'Respons maks. 4 jam kerja',
    'Kuota perubahan kecil': '5 perubahan kecil per bulan',
    'Tujuan & platform': 'Video edukasi untuk Instagram/TikTok',
    'Durasi & format': '60 detik, vertikal 9:16',
    'Aset brand': 'Logo, warna brand, dan foto produk ada',
    'Naskah ada/tidak': 'Belum ada, perlu dibantu buat',
    'Hak pakai': 'Untuk iklan dan media sosial perusahaan',
    'Sumber data': 'Google Sheets penjualan + data stok',
    'KPI yang dipantau': 'Omzet, produk terlaris, stok menipis',
    'Frekuensi update': 'Otomatis tiap pagi',
    'Pengguna dashboard': 'Owner dan manajer toko'
  };

  const BRIEF_FIELD_EXAMPLES_EN = {
    "Nama acara & penyelenggara": "AI Seminar for SMEs — Tangerang Cooperative Office",
    "Tanggal, jam, kota/online": "20 Jan 2027, 09:00–12:00, online via Zoom",
    "Estimasi peserta & profil audiens": "80 participants, beginner SME owners",
    "Topik diminta & durasi sesi": "Hands-on prompts for promotion, 90 minutes",
    "Kebutuhan sertifikat/materi": "Digital certificates + slide PDF for participants",
    "PIC acara": "Ms. Rina, seminar committee",
    "Jumlah peserta & level": "25 staff, just starting with AI",
    "Durasi jam/hari, online/offline": "1 day, 6 hours, offline at our office",
    "Tools AI yang dipakai peserta": "Free versions of ChatGPT and Gemini",
    "Tujuan praktik per divisi": "Marketing writes captions, admin drafts chat replies",
    "Topik & audiens": "Data security for teachers and school staff",
    "Durasi sesi": "60 minutes + 15 minutes Q&A",
    "Template brand penyelenggara": "We have a PowerPoint template with our logo",
    "Sumber materi dari klien": "Existing SOPs and old materials in PDF",
    "URL & platform/CMS": "myshop.id — WordPress + WooCommerce",
    "Izin tertulis pengujian": "Written permission from the website owner",
    "Jendela waktu pengujian": "Sat 22:00–Sun 04:00 WIB",
    "Kontak teknis": "Mr. Dedi, website admin",
    "Kebutuhan NDA": "NDA required before testing",
    "Jumlah endpoint/server": "40 laptops + 3 servers",
    "Infrastruktur & log source saat ini": "Linux servers, firewall and web server logs",
    "Kebutuhan compliance": "Internal audit and ISO 27001",
    "Akses admin": "Server admin access available",
    "Jumlah karyawan/perangkat": "12 employees, 15 laptops/phones",
    "Email & akun penting": "Office email, Instagram, and marketplace accounts",
    "Backup saat ini": "Manual backup to an external drive monthly",
    "Riwayat insiden": "Hit by phishing last year",
    "Platform & bahasa": "Platform X, Indonesian",
    "Volume tugas/jam": "20 hours/week, ~100 tasks",
    "Guideline penilaian": "Guidelines and sample answers available",
    "Jadwal/shift": "Mon–Fri, 19:00–23:00 WIB",
    "Tarif per jam/tugas": "IDR 150,000/hour or per task",
    "Model/produk yang dievaluasi": "Beta customer-service chatbot",
    "Dataset/rubrik": "500 prompts + accuracy and tone rubric",
    "Jumlah pasangan prompt-respons": "500 pairs",
    "Bahasa & format output": "Indonesian, results in a spreadsheet",
    "Deadline batch": "Done by 30 Jan 2027",
    "Aplikasi saat ini": "Catalog website + order spreadsheet",
    "Fitur AI diinginkan": "Product recommendations and chat summaries",
    "API/provider": "Not sure yet, please recommend",
    "Data sensitif?": "Customer data involved, must stay secure",
    "Volume pemakaian": "~1,000 chats per month",
    "Proses manual saat ini": "Copying WhatsApp orders into a spreadsheet every afternoon",
    "Tools yang dipakai": "WhatsApp, Google Sheets, email",
    "Frekuensi & volume": "Daily, ~50 orders",
    "Siapa approver": "Owner approves before sending",
    "Nomor WA bisnis": "Our active store WhatsApp number",
    "Katalog/FAQ": "PDF catalog and 30 FAQs available",
    "Jam operasional": "Daily 08:00–21:00 WIB",
    "Eskalasi ke manusia": "Complaints/refunds go to a human admin",
    "Bahasa": "Casual Indonesian",
    "Siapa pengguna & peran aksesnya": "Admin, staff, and customers with different access rights",
    "Data apa yang diolah": "Customer orders, schedules, and payments",
    "Proses/alur kerja yang mau dirapikan": "Booking through to admin approval",
    "Pilihan paket: MVP, Standar, atau Lengkap": "MVP package first to test the idea",
    "Jenis website: profil, landing page, portofolio, toko online, atau jasa/booking": "Company profile website",
    "Halaman yang dibutuhkan": "Home, About, Services, Gallery, Contact",
    "Materi & aset yang sudah ada": "Logo and service photos ready",
    "Tujuan pemasaran website": "Prospects trust us, then chat on WhatsApp",
    "Domain/hosting": "Domain ready, no hosting yet",
    "Materi & aset": "Logo and service photos ready",
    "URL website": "myclinic.id",
    "Keyword/topik target": "dental clinic Tangerang, dental implants",
    "Kompetitor": "nextdoorclinic.id and dentalcare.id",
    "Akses Search Console/Analytics": "Owner access available",
    "URL & stack": "myshop.id — WordPress",
    "Akses pengelola": "Admin and hosting access available",
    "SLA jam kerja": "Response within 4 working hours",
    "Kuota perubahan kecil": "5 small changes per month",
    "Tujuan & platform": "Educational video for Instagram/TikTok",
    "Durasi & format": "60 seconds, vertical 9:16",
    "Aset brand": "Logo, brand colors, and product photos available",
    "Naskah ada/tidak": "None yet, need help writing it",
    "Hak pakai": "For company ads and social media",
    "Sumber data": "Sales Google Sheets + stock data",
    "KPI yang dipantau": "Revenue, best sellers, low stock",
    "Frekuensi update": "Automatic every morning",
    "Pengguna dashboard": "Store owner and manager"
  };

  // Short fit / not-fit lines and the factors that move the final price,
  // per service family. Deliberately no numbers here: the only price and
  // payment terms shown come from the blueprint's own default_price /
  // default_dp_percent, and the final figure lands in the proposal.
  const FAMILY_FIT = {
    acara: {
      cocok: ['Ada acara/pelatihan dengan tanggal atau rencana tanggal yang jelas', 'Butuh pembicara/pelatih yang juga praktik, bukan teori saja'],
      bukan: ['Butuh sertifikasi resmi berlisensi (kami bukan lembaga sertifikasi)', 'Acara hiburan umum tanpa topik AI/keamanan siber'],
      faktor: 'durasi sesi, jumlah peserta, online/offline dan kota, materi & sertifikat peserta, serta kebutuhan kustomisasi topik',
      cocokEn: ['You have an event/training with a date or a planned date', 'You want a speaker/trainer who is hands-on, not theory-only'],
      bukanEn: ['You need an officially licensed certification (we are not a certification body)', 'A general entertainment event with no AI/cybersecurity topic'],
      faktorEn: 'session duration, participant count, online/offline and city, materials & participant certificates, and topic customization'
    },
    keamanan: {
      cocok: ['Punya website/sistem sendiri dan ingin tahu celah risikonya', 'Butuh laporan temuan yang bisa ditindaklanjuti tim Anda'],
      bukan: ['Menguji website milik orang lain tanpa izin tertulis', 'Butuh jaminan "100% aman" — tidak ada pengujian yang bisa menjanjikan itu'],
      faktor: 'jumlah website/endpoint/server, kedalaman pengujian, jendela waktu pengujian, kebutuhan NDA/laporan compliance, dan pendampingan perbaikan',
      cocokEn: ['You own a website/system and want to know its risk gaps', 'You need findings your team can actually act on'],
      bukanEn: ['Testing someone else\'s website without written permission', 'You need a "100% secure" guarantee — no assessment can promise that'],
      faktorEn: 'number of websites/endpoints/servers, assessment depth, testing window, NDA/compliance reporting needs, and remediation support'
    },
    ai_data: {
      cocok: ['Ada proses/data nyata yang ingin dibantu AI atau dievaluasi kualitasnya', 'Siap menyediakan contoh data/guideline untuk diuji'],
      bukan: ['Berharap AI menggantikan seluruh tim tanpa pengawasan manusia', 'Belum ada data/proses sama sekali dan ingin hasil instan'],
      faktor: 'volume tugas/data, kompleksitas integrasi dan API, bahasa & format output, kebutuhan dataset/rubrik, serta jadwal/shift',
      cocokEn: ['You have a real process/dataset to assist with AI or evaluate for quality', 'You can provide sample data/guidelines for testing'],
      bukanEn: ['Expecting AI to replace the whole team with no human oversight', 'No data/process at all yet, but expecting instant results'],
      faktorEn: 'task/data volume, integration and API complexity, language & output format, dataset/rubric needs, and schedule/shifts'
    },
    web: {
      cocok: ['Butuh website untuk tampil/ditemukan, atau aplikasi web untuk menjalankan proses, dengan tujuan dan pengguna yang jelas', 'Materi dasar (logo, teks, foto) siap atau bisa disiapkan bertahap'],
      bukan: ['Ingin meniru persis website kompetitor termasuk isinya', 'Butuh aplikasi skala besar multi-tim dalam hitungan hari'],
      faktor: 'jumlah halaman/fitur, integrasi (pembayaran, API, WhatsApp), bahasa, kesiapan materi dari Anda, dan tenggat waktu',
      cocokEn: ['You need a website to be seen/found, or a web application to run a process, with a clear purpose and users', 'Basic materials (logo, copy, photos) are ready or can be prepared in stages'],
      bukanEn: ['Copying a competitor\'s website exactly, including its content', 'A large multi-team application within a few days'],
      faktorEn: 'number of pages/features, integrations (payments, APIs, WhatsApp), languages, readiness of your materials, and deadline'
    },
    visibilitas: {
      cocok: ['Website sudah ada dan ingin lebih mudah ditemukan di pencarian/AI', 'Siap memberi akses Search Console/Analytics untuk diaudit'],
      bukan: ['Berharap jaminan peringkat 1 / pasti dikutip AI — itu tidak bisa dijanjikan siapa pun', 'Website belum ada sama sekali (mulai dari pembuatan website dulu)'],
      faktor: 'ukuran & kondisi website saat ini, jumlah kata kunci/topik target, kondisi teknis (kecepatan, struktur), dan jumlah halaman yang diperbaiki',
      cocokEn: ['Your website exists and should be easier to find in search/AI answers', 'You can grant Search Console/Analytics access for the audit'],
      bukanEn: ['Expecting a guaranteed #1 ranking / AI citation — nobody can promise that', 'No website yet (start with building one first)'],
      faktorEn: 'current site size & condition, number of target keywords/topics, technical state (speed, structure), and pages to fix'
    },
    retainer: {
      cocok: ['Website/sistem sudah jalan dan butuh perawatan rutin yang terjadwal', 'Ingin ada yang siaga untuk perubahan kecil dan pemantauan'],
      bukan: ['Butuh pembangunan fitur besar baru (itu proyek tersendiri)', 'Butuh siaga 24/7 seperti NOC — layanan ini mengikuti jam kerja yang disepakati'],
      faktor: 'jumlah website/sistem yang dirawat, kuota perubahan kecil per bulan, jam layanan (SLA) yang disepakati, dan kebutuhan laporan berkala',
      cocokEn: ['Your website/system is live and needs scheduled routine care', 'You want someone on hand for small changes and monitoring'],
      bukanEn: ['Building large new features (that is a separate project)', '24/7 NOC-style standby — this service follows agreed working hours'],
      faktorEn: 'number of sites/systems maintained, monthly small-change quota, agreed service hours (SLA), and periodic reporting needs'
    },
    konten: {
      cocok: ['Butuh konten edukasi/promosi AI & keamanan siber yang akurat isinya', 'Aset brand (logo, warna, foto) tersedia'],
      bukan: ['Konten viral umum tanpa kaitan AI/keamanan siber', 'Revisi tanpa batas — revisi dibatasi sesuai kesepakatan awal'],
      faktor: 'jumlah & durasi konten, format/platform, ada/tidaknya naskah, aset brand yang tersedia, dan hak pakai',
      cocokEn: ['You need AI & cybersecurity education/promo content that is accurate', 'Brand assets (logo, colors, photos) are available'],
      bukanEn: ['General viral content unrelated to AI/cybersecurity', 'Unlimited revisions — revisions are capped as agreed up front'],
      faktorEn: 'number & duration of pieces, format/platform, whether a script exists, available brand assets, and usage rights'
    }
  };


  // The optional-details accordion follows the selected service family:
  // labels/examples change, website-only fields only appear where a
  // website/system is actually involved, and typed answers stay in the
  // DOM (preserved) even while their field is hidden for another family.
  const OPTIONAL_FIELD_COPY = {
    generic: { webFields: false,
      deadline: ['Target Tanggal Selesai', 'Target Completion Date'],
      industry: ['Bidang Usaha / Industri', 'Contoh: Konstruksi, Klinik, Konsultan, Kuliner, Edukasi', 'Industry / Business Field', 'Example: Construction, Healthcare, Consulting, F&B, Education'],
      title: ['Judul / Kebutuhan Khusus', 'Contoh: Kebutuhan khusus yang ingin dicapai', 'Specific Title / Need', 'Example: The specific need you want to achieve'],
      goals: ['Tujuan Utama & Target Pengguna', 'Contoh: Hasil yang diharapkan dan siapa penggunanya', 'Main Goal & Target Users', 'Example: The outcome you want and who it is for'],
      upload: ['Unggah dokumen pendukung bila ada (maks. 15 MB/file). Jangan unggah kata sandi atau kredensial.', 'Upload supporting documents if any (max. 15 MB/file). Never upload passwords or credentials.'] },
    acara: { webFields: false,
      deadline: ['Tanggal Acara / Target Pelaksanaan', 'Event Date / Target Date'],
      industry: ['Bidang Penyelenggara / Audiens', 'Contoh: Dinas, kampus, komunitas UMKM, perusahaan', 'Organizer / Audience Sector', 'Example: Government office, campus, SME community, company'],
      title: ['Judul Acara / Topik yang Diminta', 'Contoh: Seminar AI untuk UMKM', 'Event Title / Requested Topic', 'Example: AI Seminar for SMEs'],
      goals: ['Tujuan Acara & Target Peserta', 'Contoh: Peserta bisa praktik prompt untuk promosi usaha', 'Event Goal & Target Participants', 'Example: Participants can practice prompts for business promotion'],
      upload: ['Unggah rundown, TOR, atau materi lama bila ada (maks. 15 MB/file).', 'Upload the rundown, TOR, or previous materials if any (max. 15 MB/file).'] },
    keamanan: { webFields: true,
      deadline: ['Target Tanggal Laporan / Selesai', 'Target Report / Completion Date'],
      industry: ['Sektor Organisasi', 'Contoh: Klinik, e-commerce, instansi, perusahaan jasa', 'Organization Sector', 'Example: Clinic, e-commerce, institution, services company'],
      domain: ['Alamat Website / Sistem yang Diuji', 'https://brandanda.com', 'Website / System to Assess', 'https://yourbrand.com'],
      reference: ['URL Terkait Lainnya (Jika Ada)', 'https://api.brandanda.com, https://portal.brandanda.com', 'Other Related URLs (If Any)', 'https://api.yourbrand.com, https://portal.yourbrand.com'],
      title: ['Judul Kebutuhan Keamanan', 'Contoh: Audit keamanan website toko online', 'Security Need Title', 'Example: Security audit for our online store website'],
      goals: ['Tujuan & Risiko yang Dikhawatirkan', 'Contoh: Tahu celah sebelum kampanye besar; khawatir data pelanggan bocor', 'Goal & Risks You Worry About', 'Example: Know the gaps before a big campaign; worried about customer data leaks'],
      upload: ['Unggah tangkapan layar error atau contoh log yang sudah disamarkan (maks. 15 MB/file). Jangan unggah kata sandi/kredensial.', 'Upload error screenshots or redacted sample logs (max. 15 MB/file). Never upload passwords/credentials.'] },
    ai_data: { webFields: false,
      deadline: ['Target Mulai / Selesai Batch', 'Target Start / Batch Completion Date'],
      industry: ['Bidang Proses / Data', 'Contoh: Layanan pelanggan, penjualan, operasional, edukasi', 'Process / Data Area', 'Example: Customer service, sales, operations, education'],
      title: ['Judul Kebutuhan AI / Data', 'Contoh: Evaluasi jawaban chatbot bahasa Indonesia', 'AI / Data Need Title', 'Example: Evaluating Indonesian chatbot answers'],
      goals: ['Tujuan Utama & Pengguna Hasilnya', 'Contoh: Kualitas jawaban naik; hasilnya dipakai tim CS', 'Main Goal & Who Uses the Result', 'Example: Better answer quality; results used by the CS team'],
      upload: ['Unggah contoh dataset, guideline, atau rubrik bila ada (maks. 15 MB/file). Samarkan data pribadi.', 'Upload sample datasets, guidelines, or rubrics if any (max. 15 MB/file). Redact personal data.'] },
    web: { webFields: true,
      deadline: ['Target Tanggal Selesai', 'Target Completion Date'],
      industry: ['Bidang Usaha / Industri', 'Contoh: Konstruksi, Klinik, Konsultan, Kuliner, Edukasi', 'Industry / Business Field', 'Example: Construction, Healthcare, Consulting, F&B, Education'],
      domain: ['Alamat Website Saat Ini (Jika Ada)', 'https://brandanda.com atau Belum ada', 'Current Website (If Any)', 'https://yourbrand.com or None yet'],
      reference: ['Contoh Website Referensi yang Disukai', 'https://contoh1.com, https://contoh2.com', 'Favorite Reference Websites', 'https://example1.com, https://example2.com'],
      title: ['Judul / Kebutuhan Khusus Proyek', 'Contoh: Website Company Profile Dua Bahasa', 'Specific Project Title / Type', 'Example: Bilingual Company Profile Website'],
      goals: ['Tujuan Utama & Target Pengunjung', 'Contoh: Meningkatkan kepercayaan mitra bisnis & pesan WhatsApp', 'Main Goal & Target Audience', 'Example: Increase partner trust and WhatsApp inquiries'],
      upload: ['Unggah logo, sketsa, atau dokumen kebutuhan bila ada (maks. 15 MB/file).', 'Upload logos, sketches, or requirement documents if any (max. 15 MB/file).'] },
    visibilitas: { webFields: true,
      deadline: ['Target Tanggal Audit Selesai', 'Target Audit Completion Date'],
      industry: ['Bidang Usaha / Topik Website', 'Contoh: Klinik gigi, jasa hukum, kuliner, edukasi', 'Business Field / Website Topic', 'Example: Dental clinic, legal services, F&B, education'],
      domain: ['Alamat Website yang Diaudit', 'https://brandanda.com', 'Website to Audit', 'https://yourbrand.com'],
      reference: ['Website Kompetitor / Pembanding', 'https://kompetitor1.com, https://kompetitor2.com', 'Competitor / Comparison Websites', 'https://competitor1.com, https://competitor2.com'],
      title: ['Judul Kebutuhan Visibilitas', 'Contoh: Audit SEO/GEO website klinik', 'Visibility Need Title', 'Example: SEO/GEO audit for our clinic website'],
      goals: ['Target Pencarian & Audiens', 'Contoh: Muncul untuk pencarian klinik gigi Tangerang', 'Search Target & Audience', 'Example: Show up for dental clinic Tangerang searches'],
      upload: ['Unggah tangkapan layar Search Console/Analytics bila ada (maks. 15 MB/file).', 'Upload Search Console/Analytics screenshots if any (max. 15 MB/file).'] },
    retainer: { webFields: true,
      deadline: ['Target Tanggal Mulai Perawatan', 'Target Maintenance Start Date'],
      industry: ['Bidang Usaha / Jenis Sistem', 'Contoh: Toko online, portal anggota, website perusahaan', 'Business Field / System Type', 'Example: Online store, member portal, company website'],
      domain: ['Alamat Website / Sistem yang Dirawat', 'https://brandanda.com', 'Website / System to Maintain', 'https://yourbrand.com'],
      reference: ['Halaman / Fitur yang Sering Diubah', 'Contoh: Halaman promo, katalog produk, formulir pendaftaran', 'Pages / Features Changed Often', 'Example: Promo page, product catalog, registration form'],
      title: ['Judul Kebutuhan Perawatan', 'Contoh: Maintenance website dan perubahan kecil bulanan', 'Maintenance Need Title', 'Example: Website maintenance and monthly small changes'],
      goals: ['Tujuan Perawatan & Penggunanya', 'Contoh: Website selalu mutakhir; dipakai tim marketing', 'Maintenance Goal & Its Users', 'Example: Keep the site current; used by the marketing team'],
      upload: ['Unggah daftar perubahan atau tangkapan layar masalah bila ada (maks. 15 MB/file). Jangan unggah kata sandi.', 'Upload change lists or problem screenshots if any (max. 15 MB/file). Never upload passwords.'] },
    konten: { webFields: false,
      deadline: ['Target Tanggal Tayang / Selesai', 'Target Publish / Completion Date'],
      industry: ['Bidang Brand / Topik Konten', 'Contoh: Edukasi AI, keamanan siber UMKM, promosi produk', 'Brand Field / Content Topic', 'Example: AI education, SME cybersecurity, product promotion'],
      title: ['Judul / Tema Konten', 'Contoh: Video edukasi phishing untuk karyawan', 'Content Title / Theme', 'Example: Phishing education video for employees'],
      goals: ['Tujuan Konten & Target Audiens', 'Contoh: Karyawan paham phishing; tayang di Instagram/TikTok', 'Content Goal & Target Audience', 'Example: Staff understand phishing; published on Instagram/TikTok'],
      upload: ['Unggah aset brand, naskah, atau foto produk bila ada (maks. 15 MB/file).', 'Upload brand assets, scripts, or product photos if any (max. 15 MB/file).'] }
  };

  function syncOptionalDetails(cust, bp) {
    const copy = OPTIONAL_FIELD_COPY[(cust && cust.family) || 'generic'] || OPTIONAL_FIELD_COPY.generic;
    const en = isEn();
    const summary = document.getElementById('intake-extra-summary');
    if (summary) {
      summary.textContent = bp
        ? (en ? 'Want to Add Details for ' + tl(bp.name) + '? (Optional)' : 'Ingin Melengkapi Detail ' + bp.name + '? (Opsional)')
        : (en ? 'Want to Complete More Details? (Optional)' : 'Ingin Melengkapi Detail? (Opsional)');
    }
    const setField = (labelId, inputId, values) => {
      const label = document.getElementById(labelId);
      const input = document.getElementById(inputId);
      if (!values) return;
      if (label) label.textContent = (en ? values[2] : values[0]) + (en ? ' (Optional)' : ' (Opsional)');
      if (input && values.length > 2) input.placeholder = en ? values[3] : values[1];
    };
    const deadlineLabel = document.getElementById('req-target-deadline-label');
    if (deadlineLabel) deadlineLabel.textContent = (en ? copy.deadline[1] : copy.deadline[0]) + (en ? ' (Optional)' : ' (Opsional)');
    setField('req-industry-label', 'req-industry', copy.industry);
    setField('req-project-type-label', 'req-project-type', copy.title);
    setField('req-goals-label', 'req-goals', copy.goals);
    if (copy.webFields) {
      setField('req-existing-domain-label', 'req-existing-domain', copy.domain);
      setField('req-reference-urls-label', 'req-reference-urls', copy.reference);
    }
    ['req-existing-domain-wrap', 'req-reference-urls-wrap'].forEach(id => {
      const wrap = document.getElementById(id);
      if (wrap) wrap.classList.toggle('hidden', !copy.webFields);
    });
    const uploadHint = document.getElementById('intake-upload-hint');
    if (uploadHint) uploadHint.textContent = en ? copy.upload[1] : copy.upload[0];
    return copy;
  }

  // Blueprint price strings still say "Discovery Brief"; show the plain
  // wording instead without inventing any figure.
  function plainPriceText(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/discovery/i.test(s)) {
      return isEn() ? 'Set in the proposal after our needs discussion' : 'Ditentukan di proposal setelah diskusi kebutuhan';
    }
    return s;
  }

  let lastRenderedBlueprintId = '';
  function captureBriefAnswers() {
    if (!lastRenderedBlueprintId) return;
    const routing = document.getElementById('req-routing-answer');
    if (routing) routingAnswersByBlueprint[lastRenderedBlueprintId] = routing.value;
    const inputs = document.querySelectorAll('[data-brief-field]');
    if (!inputs.length) return;
    const answers = {};
    inputs.forEach(inp => { answers[inp.getAttribute('data-brief-field')] = inp.value.trim(); });
    briefAnswersByBlueprint[lastRenderedBlueprintId] = answers;
  }

  function getIntakeDraftKey() {
    return DRAFT_PREFIX + (window.__AGENCY_DEMO__ ? 'DEMO_' : '') + (Api.HubState.inviteToken || Api.HubState.inviteCode || 'PUBLIC');
  }

  function showIntakeFormError(msg) {
    if (msg) U.renderFormErrorSummary('intake-form-error', msg);
    else U.clearFormErrorSummary('intake-form-error');
  }

  function renderAttachmentsList() {
    const wrap = document.getElementById('intake-attachments-list');
    if (!wrap) return;
    const list = Api.HubState.intakeAttachments || [];
    if (!list.length) {
      U.renderEmptyState(wrap, {
        illus: 'empty',
        title: t('intake.att_empty_title', 'Belum ada lampiran pendukung'),
        desc: t('intake.att_empty_desc', 'Unggah dokumen penjelasan, sketsa, atau PDF pendukung bila diperlukan.')
      });
      return;
    }
    wrap.innerHTML = list.map((att, idx) => {
      const isEditing = idx === editingIntakeAttIdx;
      const safeName = att.file_name || t('common.attachment', 'Lampiran');
      const editFormHtml = isEditing
        ? '<div class="inline-edit-panel">' +
            '<div class="field" style="margin-bottom:8px;">' +
              '<label for="intake-att-edit-input-' + idx + '">' + U.escapeHtml(isEn() ? 'Attachment File Name' : 'Nama Berkas Lampiran') + '</label>' +
              '<input type="text" id="intake-att-edit-input-' + idx + '" value="' + U.escapeHtml(safeName) + '" maxlength="120">' +
            '</div>' +
            '<div class="actions-row">' +
              '<button type="button" class="btn btn-sm btn-primary" data-save-intake-att="' + idx + '">' + U.escapeHtml(t('common.save_changes', 'Simpan Perubahan')) + '</button>' +
              '<button type="button" class="btn btn-sm" data-cancel-intake-att="' + idx + '">' + U.escapeHtml(t('common.cancel', 'Batal')) + '</button>' +
            '</div>' +
          '</div>'
        : '';
      return '<div class="switch-row" style="margin-bottom:6px; flex-wrap:wrap;">' +
        '<div><strong>' + U.escapeHtml(safeName) + '</strong>' +
          '<div class="hint">' + U.escapeHtml(att.mime_type || '-') +
          (att.uploaded_at ? ' | ' + U.escapeHtml(att.uploaded_at) : '') +
          ' | ' + U.escapeHtml(t('intake.att_saved_drive', 'Tersimpan di Drive')) + '</div>' +
        '</div>' +
        '<div class="actions-row">' +
          '<button type="button" class="btn btn-sm" data-edit-intake-att="' + idx + '" aria-label="' + U.escapeHtml((isEn() ? 'Edit ' : 'Edit ') + safeName) + '">' + U.escapeHtml(t('common.edit', 'Edit')) + '</button>' +
          '<button type="button" class="btn btn-sm btn-danger" data-rm-intake-att="' + idx + '" aria-label="' + U.escapeHtml((isEn() ? 'Remove ' : 'Hapus ') + safeName) + '">' + U.escapeHtml(t('common.remove', 'Hapus')) + '</button>' +
        '</div>' +
        editFormHtml +
      '</div>';
    }).join('');
  }

  let lastBlueprintArgs = null;
  let lastBlueprintList = [];
  function custForBlueprintId(bpId) {
    const bp = lastBlueprintList.find(b => b.blueprint_id === bpId) ||
      (C.DEFAULT_BLUEPRINTS || []).find(b => b.blueprint_id === bpId);
    return C.getBlueprintCustomization ? C.getBlueprintCustomization(bpId, bp) : null;
  }
  function renderBlueprintsSelect(blueprints, selectedId, preselected, invalidSlug) {
    captureBriefAnswers();
    lastBlueprintArgs = { blueprints, selectedId, preselected, invalidSlug };
    const sel = document.getElementById('req-blueprint-id');
    const hintEl = document.getElementById('req-blueprint-hint');
    const customWrap = document.getElementById('req-custom-service-wrap');
    const customInput = document.getElementById('req-custom-service');
    if (!sel) return;
    // Backend list wins, but always merge in any default blueprints it is
    // missing (e.g. backend not redeployed yet) so a ?layanan= preselect
    // can never silently fall back to the first option.
    const backendList = Array.isArray(blueprints) ? blueprints.filter(b => b && b.blueprint_id) : [];
    const seenIds = new Set(backendList.map(b => b.blueprint_id));
    const merged = backendList.concat((C.DEFAULT_BLUEPRINTS || []).filter(b => !seenIds.has(b.blueprint_id)));
    // Normalize display metadata: older DB rows can carry an empty or stale
    // category (e.g. chatbot filed under AI & Data, AI trainer with none).
    // The customization family label is the single source of truth so the
    // dropdown group, selected-service banner and family panel always agree.
    const defaultsById = {};
    (C.DEFAULT_BLUEPRINTS || []).forEach(b => { defaultsById[b.blueprint_id] = b; });
    const normalizeBlueprint = (bp) => {
      const def = defaultsById[bp.blueprint_id] || {};
      const cust = C.getBlueprintCustomization ? C.getBlueprintCustomization(bp.blueprint_id, bp) : null;
      return Object.assign({}, def, bp, {
        name: (C.resolveServiceName ? C.resolveServiceName(bp.name) : bp.name) || def.name || bp.blueprint_id,
        category: (cust && cust.family_label) || bp.category || def.category || 'Lainnya'
      });
    };
    const allList = (merged.length ? merged : C.DEFAULT_BLUEPRINTS).map(normalizeBlueprint);
    const internalIds = C.INTERNAL_BLUEPRINT_IDS || [];
    const list = allList.filter(bp => bp.blueprint_id === selectedId ||
      (internalIds.indexOf(bp.blueprint_id) === -1 &&
        (!C.blueprintVisibility || C.blueprintVisibility(bp) !== 'internal')));
    lastBlueprintList = list;
    const groups = {};
    list.forEach(bp => { const g = bp.category || 'Lainnya'; (groups[g] = groups[g] || []).push(bp); });
    const placeholder = invalidSlug
      ? '<option value="" disabled selected>' + U.escapeHtml(isEn() ? '\u2014 Choose a service \u2014' : '\u2014 Pilih jenis layanan \u2014') + '</option>'
      : '';
    sel.innerHTML = placeholder + Object.keys(groups).map(g =>
      '<optgroup label="' + U.escapeHtml(tl(g)) + '">' + groups[g].map(bp =>
        '<option value="' + U.escapeHtml(bp.blueprint_id) + '">' + U.escapeHtml(tl(bp.name)) + '</option>').join('') + '</optgroup>'
    ).join('');
    if (selectedId && list.some(b => b.blueprint_id === selectedId)) sel.value = selectedId;
    else if (invalidSlug) sel.value = '';
    if (preselected) {
      sel.style.borderColor = 'var(--ok-border)';
      sel.style.boxShadow = '0 0 0 2px var(--ok-bg)';
    }

    const summaryEl = document.getElementById('intake-selected-service');
    let invalidSlugPending = Boolean(invalidSlug);
    const updateHint = (fromUser) => {
      if (fromUser && sel.value) invalidSlugPending = false;
      if (summaryEl) {
        const bp = list.find(b => b.blueprint_id === sel.value);
        if (invalidSlugPending) {
          // Never claim a fallback service was "selected" by an unknown
          // ?layanan= slug: warn plainly until the visitor picks a service.
          summaryEl.classList.remove('hidden', 'alert-ok');
          summaryEl.classList.add('alert-warn');
          summaryEl.innerHTML = '<strong>' + U.escapeHtml(isEn() ? 'Service link not recognized:' : 'Tautan layanan tidak dikenali:') + '</strong> '
            + U.escapeHtml(isEn()
              ? 'the service in the link was not found, so nothing was preselected. Please choose a service below.'
              : 'layanan pada tautan tidak ditemukan, jadi tidak ada layanan yang dipilih otomatis. Silakan pilih jenis layanan di bawah.');
        } else if (bp) {
          summaryEl.classList.remove('alert-warn');
          summaryEl.classList.add('alert-ok');
          summaryEl.classList.remove('hidden');
          summaryEl.innerHTML = '<strong>' + U.escapeHtml(isEn() ? 'Selected service:' : 'Layanan terpilih:') + '</strong> '
            + U.escapeHtml(tl(bp.name))
            + (bp.category ? ' <span class="hint">(' + U.escapeHtml(tl(bp.category)) + ')</span>' : '')
            + U.escapeHtml(isEn() ? ' \u2014 you can change it in the service selector below.' : ' \u2014 Anda bisa menggantinya pada pilihan Jenis Layanan di bawah.');
        } else {
          summaryEl.classList.add('hidden');
          summaryEl.innerHTML = '';
        }
      }
      if (hintEl) {
        const bp = list.find(b => b.blueprint_id === sel.value);
        const slug = Object.keys(C.SERVICE_TOPICS || {}).find(k => C.SERVICE_TOPICS[k] === sel.value);
        hintEl.textContent = (isEn()
          ? 'The final price and timeline are set in the proposal after a short needs discussion — no payment before you approve it.'
          : 'Harga final dan perkiraan waktu ditetapkan di proposal setelah diskusi kebutuhan singkat — belum ada pembayaran sebelum proposal Anda setujui.')
          + (slug ? (isEn() ? ' Details: sigitadi.id/' : ' Detail layanan: sigitadi.id/') + slug : '');
      }
      const panel = document.getElementById('intake-family-panel');
      const cust = custForBlueprintId(sel.value);
      if (panel) {
        if (cust) {
          const bp = list.find(b => b.blueprint_id === sel.value);
          const savedAnswers = briefAnswersByBlueprint[sel.value] || {};
          const portalMenus = (C.PAGES || []).filter(pg => cust.active_pages && cust.active_pages[pg.key])
            .map(pg => tl((cust.page_labels && cust.page_labels[pg.key]) || pg.label.replace(/^\d+\.\s*/, '')));
          panel.classList.remove('hidden');
          panel.classList.add('family-panel-expanded');
          panel.dataset.expanded = 'true';
          panel.innerHTML =
            '<div class="family-panel-head"><strong>' + U.escapeHtml(tl(bp ? bp.name : cust.family_label)) + '</strong>'
            + ' <span class="badge badge-accent">' + U.escapeHtml(tl(cust.family_label)) + '</span>'
            + ' <span class="badge">' + U.escapeHtml(isEn() ? 'Billing: ' : 'Pembayaran: ') + U.escapeHtml(tl(cust.invoice_label)) + '</span></div>'
            + '<div class="hint" style="margin:8px 0 4px;">' + U.escapeHtml(isEn() ? 'Workflow for this service:' : 'Alur kerja layanan ini:') + '</div>'
            + '<ol class="family-stage-chips">' + cust.stages.map(st =>
              '<li><span class="family-stage-title">' + U.escapeHtml(tl(st.title)) + '</span>' + (st.termin_badge ? ' <span class="badge">' + U.escapeHtml(tl(st.termin_badge)) + '</span>' : '') + '</li>').join('') + '</ol>'
            + '<div class="hint" style="margin:8px 0 4px;">' + U.escapeHtml(isEn() ? 'Your client portal will include:' : 'Portal klien Anda nanti berisi:') + '</div>'
            + '<div class="family-menu-chips">' + portalMenus.map(m => '<span class="badge">' + U.escapeHtml(m) + '</span>').join('') + '</div>'
            + ((cust.documents && cust.documents.length)
              ? '<div class="hint" style="margin:8px 0 4px;">' + U.escapeHtml(isEn() ? 'Documents you will receive:' : 'Dokumen yang Anda terima:') + '</div>'
                + '<div class="family-menu-chips">' + cust.documents.map(d =>
                  '<span class="badge">' + U.escapeHtml(tl(d.label)) + (d.when ? ' \u00b7 ' + U.escapeHtml(tl(d.when)) : '') + '</span>').join('') + '</div>'
              : '')
            + ((cust.maintenance && cust.maintenance.offered)
              ? '<div class="hint" style="margin-top:8px;">' + U.escapeHtml(isEn()
                  ? 'After handover, optional paid assistance/maintenance is available; its price is written in the proposal before you decide.'
                  : 'Setelah serah terima tersedia pendampingan/maintenance berbayar yang opsional; harganya tertulis di proposal sebelum Anda memutuskan.') + '</div>'
              : '')
            + (() => {
              const fit = FAMILY_FIT[cust.family];
              const priceText = plainPriceText(bp && bp.default_price);
              const dpText = tl(String((bp && bp.default_dp_percent) || cust.invoice_label || '').trim());
              let html = '<div style="margin-top:12px; border-top:1px solid var(--line); padding-top:10px;">'
                + '<strong>' + U.escapeHtml(isEn() ? 'Price transparency' : 'Transparansi biaya') + '</strong>'
                + '<div style="font-size:13.5px; margin-top:4px;">'
                + (priceText ? '<div>' + U.escapeHtml(isEn() ? 'Price: ' : 'Harga: ') + '<strong>' + U.escapeHtml(priceText) + '</strong></div>' : '')
                + (dpText ? '<div>' + U.escapeHtml(isEn() ? 'Payment scheme: ' : 'Skema pembayaran: ') + '<strong>' + U.escapeHtml(dpText) + '</strong></div>' : '')
                + '<div class="hint">' + U.escapeHtml(isEn()
                  ? 'The final figure is written in the proposal before you commit to anything; work starts only after you approve it and the down payment is verified.'
                  : 'Angka final tertulis di proposal sebelum Anda berkomitmen apa pun; pekerjaan baru dimulai setelah proposal disetujui dan DP terverifikasi.') + '</div>'
                + (fit ? '<div class="hint">' + U.escapeHtml((isEn() ? 'What moves the price: ' : 'Yang memengaruhi harga: ') + (isEn() ? fit.faktorEn : fit.faktor) + '.') + '</div>' : '')
                + '</div>';
              if (fit) {
                const cocok = isEn() ? fit.cocokEn : fit.cocok;
                const bukan = isEn() ? fit.bukanEn : fit.bukan;
                html += '<div class="grid-2" style="margin-top:10px;">'
                  + '<div><strong style="font-size:13.5px;">' + U.escapeHtml(isEn() ? 'A good fit if:' : 'Cocok jika:') + '</strong>'
                  + '<ul style="margin:4px 0 0; padding-left:18px; font-size:13px;">' + cocok.map(x => '<li>' + U.escapeHtml(x) + '</li>').join('') + '</ul></div>'
                  + '<div><strong style="font-size:13.5px;">' + U.escapeHtml(isEn() ? 'Not a fit if:' : 'Bukan untuk:') + '</strong>'
                  + '<ul style="margin:4px 0 0; padding-left:18px; font-size:13px;">' + bukan.map(x => '<li>' + U.escapeHtml(x) + '</li>').join('') + '</ul></div>'
                  + '</div>';
              }
              return html + '</div>';
            })()
            + '<div class="hint" style="margin-top:12px;">' + U.escapeHtml(isEn()
              ? 'Optional details below — the 3 fields marked \u2605 help us most; filling just those is already plenty.'
              : 'Detail opsional di bawah — 3 kolom bertanda \u2605 paling membantu kami; mengisi ketiganya saja sudah cukup.') + '</div>'
            + '<div class="grid-2" style="margin-top:8px;">'
            + cust.intake_fields.map((field, idx) =>
              '<div class="field"><label for="req-brief-field-' + idx + '">' + (idx < 3 ? '<span aria-hidden="true">\u2605 </span>' : '') + U.escapeHtml(tl(field))
              + ' <span class="hint">(' + U.escapeHtml(idx < 3 ? (isEn() ? 'optional, most helpful' : 'opsional, paling membantu') : (isEn() ? 'optional' : 'opsional')) + ')</span></label>'
              + '<input type="text" id="req-brief-field-' + idx + '" data-brief-field="' + U.escapeHtml(field)
              + '" placeholder="' + U.escapeHtml((isEn() ? 'Example: ' : 'Contoh: ') + ((isEn() ? BRIEF_FIELD_EXAMPLES_EN[field] : BRIEF_FIELD_EXAMPLES[field]) || BRIEF_FIELD_EXAMPLES[field] || '')) + '"'
              + ' value="' + U.escapeHtml(savedAnswers[field] || '') + '"></div>').join('')
            + '<div class="field"><label for="req-routing-answer">' + U.escapeHtml(tl(cust.routing_question)) + '</label>'
            + '<select id="req-routing-answer">' + cust.routing_options.map(o => '<option value="' + U.escapeHtml(o) + '"' + (routingAnswersByBlueprint[sel.value] === o ? ' selected' : '') + '>' + U.escapeHtml(tl(o)) + '</option>').join('') + '</select></div>'
            + '</div>';
        } else { panel.classList.add('hidden'); panel.classList.remove('family-panel-expanded'); delete panel.dataset.expanded; panel.innerHTML = ''; }
      }
      // Optional-details accordion follows the selected service: summary,
      // labels, examples, upload hint and website-only fields all sync.
      syncOptionalDetails(cust, list.find(b => b.blueprint_id === sel.value));
      const briefEl = document.getElementById('req-brief-summary');
      if (briefEl && !cust) {
        briefEl.placeholder = isEn()
          ? 'Choose a service above first, then tell us about your needs...'
          : 'Pilih jenis layanan di atas terlebih dahulu, lalu ceritakan kebutuhan Anda...';
      }
      if (briefEl && cust) {
        briefEl.placeholder = isEn()
          ? 'Tell us about your ' + tl(cust.family_label).toLowerCase() + ' needs: ' + cust.intake_fields.map(f => tl(f)).join('; ').toLowerCase() + '...'
          : 'Ceritakan kebutuhan ' + cust.family_label.toLowerCase() + ' Anda: ' + cust.intake_fields.join('; ').toLowerCase() + '...';
      }
      const isCustom = sel.value === 'CUSTOM_BLANK';
      if (customWrap) customWrap.classList.toggle('hidden', !isCustom);
      if (customInput) {
        customInput.required = isCustom;
        if (isCustom && fromUser === true && !customInput.value.trim()) {
          setTimeout(() => { try { customInput.focus(); } catch (e) { } }, 40);
        }
      }
    };
    sel.onchange = () => { captureBriefAnswers(); updateHint(true); lastRenderedBlueprintId = sel.value; };
    updateHint(false);
    lastRenderedBlueprintId = sel.value;
  }

  function collectIntakeFields() {
    const bpSel = document.getElementById('req-blueprint-id');
    const bpId = bpSel ? bpSel.value : 'COMPANY_PROFILE';
    const optText = bpSel && bpSel.selectedOptions[0] ? bpSel.selectedOptions[0].textContent : '';
    const customInput = document.getElementById('req-custom-service');
    const customServiceName = customInput ? customInput.value.trim() : '';
    const extraType = document.getElementById('req-project-type').value.trim();
    const budgetEl = document.getElementById('req-budget-range');
    const canonicalBp = (C.DEFAULT_BLUEPRINTS || []).find(b => b.blueprint_id === bpId);
    const canonicalCust = custForBlueprintId(bpId);
    const serviceCategory = (canonicalCust && canonicalCust.family_label) || (canonicalBp && canonicalBp.category) || '';
    const resolvedType = (bpId === 'CUSTOM_BLANK' && customServiceName)
      ? customServiceName
      : (extraType || customServiceName || (canonicalBp && canonicalBp.name) || optText);
    return {
      clientName: document.getElementById('req-client-name').value.trim(),
      companyName: document.getElementById('req-company-name').value.trim(),
      clientEmail: document.getElementById('req-client-email').value.trim(),
      clientWa: document.getElementById('req-client-wa').value.trim(),
      blueprintId: bpId,
      serviceCategory,
      customServiceName,
      projectType: resolvedType,
      extraTitle: extraType,
      industry: document.getElementById('req-industry').value.trim(),
      goals: document.getElementById('req-goals').value.trim(),
      briefSummary: document.getElementById('req-brief-summary').value.trim(),
      budgetRange: budgetEl ? budgetEl.value : '',
      targetDeadline: U.toDateInputIso(document.getElementById('req-target-deadline').value),
      referenceUrls: (() => { const w = document.getElementById('req-reference-urls-wrap'); return (w && w.classList.contains('hidden')) ? '' : document.getElementById('req-reference-urls').value.trim(); })(),
      existingDomain: (() => { const w = document.getElementById('req-existing-domain-wrap'); return (w && w.classList.contains('hidden')) ? '' : document.getElementById('req-existing-domain').value.trim(); })(),
      routingAnswer: (document.getElementById('req-routing-answer') || {}).value || '',
      briefAnswers: (() => {
        captureBriefAnswers();
        const answers = briefAnswersByBlueprint[bpId] || {};
        const filled = {};
        Object.keys(answers).forEach(k => { if (answers[k]) filled[k] = answers[k]; });
        return filled;
      })()
    };
  }

  function applyIntakeDraft(d, keepPreselected) {
    if (!d || typeof d !== 'object') return;
    const map = {
      'req-client-name': d.clientName,
      'req-company-name': d.companyName,
      'req-client-email': d.clientEmail,
      'req-client-wa': d.clientWa,
      'req-custom-service': d.customServiceName,
      'req-project-type': d.extraTitle,
      'req-industry': d.industry,
      'req-goals': d.goals,
      'req-brief-summary': d.briefSummary,
      'req-budget-range': d.budgetRange,
      'req-target-deadline': d.targetDeadline,
      'req-reference-urls': d.referenceUrls,
      'req-existing-domain': d.existingDomain
    };
    // A ?layanan= preselect from the URL wins over a saved draft: do not let
    // an earlier visit's package (or its project-type label) overwrite it.
    if (keepPreselected) delete map['req-project-type'];
    Object.keys(map).forEach(id => {
      const el = document.getElementById(id);
      if (el && map[id] !== undefined && map[id] !== '') {
        el.value = (id === 'req-target-deadline') ? (U.formatDdMmYyyy(map[id]) || map[id]) : map[id];
      }
    });
    if (d.blueprintId && !keepPreselected) {
      const bpEl = document.getElementById('req-blueprint-id');
      if (bpEl && Array.from(bpEl.options).some(o => o.value === d.blueprintId)) {
        bpEl.value = d.blueprintId;
        bpEl.dispatchEvent(new Event('change'));
      }
    }
    if (d.routingAnswer && d.blueprintId) {
      routingAnswersByBlueprint[d.blueprintId] = d.routingAnswer;
      const routingEl = document.getElementById('req-routing-answer');
      const bpEl2 = document.getElementById('req-blueprint-id');
      if (routingEl && bpEl2 && bpEl2.value === d.blueprintId) routingEl.value = d.routingAnswer;
    }
    if (d.briefAnswers && typeof d.briefAnswers === 'object' && d.blueprintId) {
      briefAnswersByBlueprint[d.blueprintId] = d.briefAnswers;
      const bpEl = document.getElementById('req-blueprint-id');
      if (bpEl && bpEl.value === d.blueprintId) {
        document.querySelectorAll('[data-brief-field]').forEach(inp => {
          const val = d.briefAnswers[inp.getAttribute('data-brief-field')];
          if (val) inp.value = val;
        });
      }
    }
    if (Array.isArray(d.attachments)) {
      Api.HubState.intakeAttachments = d.attachments;
      renderAttachmentsList();
    }
    const extraDetails = document.getElementById('intake-extra-details');
    if (extraDetails) {
      const hasExtra = Boolean(
        (d.attachments && d.attachments.length) ||
        d.targetDeadline ||
        d.extraTitle || d.industry || d.goals || d.referenceUrls || d.existingDomain
      );
      if (hasExtra) extraDetails.open = true;
    }
  }

  let draftTimer = null;
  function scheduleIntakeDraftSave() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try {
        const data = Object.assign(collectIntakeFields(), { attachments: Api.HubState.intakeAttachments });
        sessionStorage.setItem(getIntakeDraftKey(), JSON.stringify(data));
      } catch (e) { }
    }, 500);
  }

  function showIntakeGate(illusName, title, desc, showRetry) {
    U.cloneIllusTemplate(illusName, 'intake-gate-illus');
    document.getElementById('intake-gate-box').classList.remove('hidden');
    document.getElementById('intake-gate-title').textContent = title;
    document.getElementById('intake-gate-desc').textContent = desc;
    const retryBtn = document.getElementById('btn-retry-intake');
    if (retryBtn) retryBtn.classList.toggle('hidden', !showRetry);
  }

  // Timeline/SLA intake mengikuti pengaturan pengembang (client_numbers
  // dari getRequestConfig), bukan angka paten di teks.
  function renderIntakeClientNumbers(source) {
    const nums = U.clientNumbers(source || Api.HubState.requestConfig);
    document.querySelectorAll('[data-i18n="intake.timeline_1"]').forEach(el => {
      el.textContent = t('intake.timeline_1_dyn', { days: nums.sla_response_business_days });
    });
    document.querySelectorAll('[data-i18n="intake.success_desc"]').forEach(el => {
      el.textContent = t('intake.success_desc_dyn', { days: nums.sla_response_business_days });
    });
  }


  // --- Fast first paint -------------------------------------------------
  // The Apps Script getRequestConfig round-trip is the slowest part of
  // opening the form. For the public form (no invite) render immediately
  // from the last cached config (or built-in defaults) and revalidate in
  // the background; submit/upload wait for the real config, and a closed /
  // passcode gate from the server still replaces the provisional form.
  const CONFIG_CACHE_KEY = 'agency_request_config_cache_v1';
  let configReadyPromise = null;
  let configReadyOk = false;
  function readCachedConfig() {
    if (window.__AGENCY_DEMO__) return null; // demo tidak membaca cache portal asli
    try {
      const raw = localStorage.getItem(CONFIG_CACHE_KEY);
      if (!raw) return null;
      const cached = JSON.parse(raw);
      if (!cached || !cached.config || Date.now() - cached.ts > 24 * 60 * 60 * 1000) return null;
      return cached.config;
    } catch (e) { return null; }
  }
  function cachePublicConfig(res) {
    if (window.__AGENCY_DEMO__) return; // demo tidak menulis cache portal asli
    try {
      const slim = {
        ok: true,
        public_request_enabled: res.public_request_enabled,
        agency_name: res.agency_name,
        agency_tagline: res.agency_tagline,
        agency_email: res.agency_email,
        max_upload_mb: res.max_upload_mb,
        client_numbers: res.client_numbers,
        blueprints: (res.blueprints || []).map(b => ({
          blueprint_id: b.blueprint_id, name: b.name, category: b.category,
          default_price: b.default_price, default_dp_percent: b.default_dp_percent,
          default_timeline: b.default_timeline
        }))
      };
      localStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify({ ts: Date.now(), config: slim }));
    } catch (e) { }
  }
  function provisionalConfig() {
    return readCachedConfig() || {
      ok: true,
      public_request_enabled: true,
      agency_name: C.DEFAULT_AGENCY_NAME,
      agency_tagline: C.DEFAULT_AGENCY_TAGLINE,
      client_numbers: C.DEFAULT_CLIENT_NUMBERS,
      blueprints: C.DEFAULT_BLUEPRINTS
    };
  }
  function selectedBlueprintFromUrl(invitePresetBp) {
    const topicSlug = String(new URLSearchParams(location.search).get('layanan') || '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
    const topicBp = (C.SERVICE_TOPICS || {})[topicSlug];
    const invalidSlug = Boolean(topicSlug && !topicBp);
    const selectedBp = topicBp || invitePresetBp || (invalidSlug ? '' : 'WEB_APP_MVP');
    return { topicBp, invalidSlug, selectedBp };
  }
  async function awaitConfigReady() {
    if (!configReadyPromise) return configReadyOk;
    try { await configReadyPromise; } catch (e) { }
    return configReadyOk;
  }

  async function loadIntakeView(inviteToken, invitePin) {
    captureLeadSource();
    Api.HubState.inviteToken = String(inviteToken || '').trim();
    if (invitePin !== undefined) Api.HubState.invitePin = String(invitePin || '').trim();
    Api.HubState.inviteCode = '';
    document.getElementById('intake-request-view').classList.remove('hidden');
    document.getElementById('client-workspace-view').classList.add('hidden');
    document.getElementById('developer-workspace-view').classList.add('hidden');
    document.getElementById('dev-preview-return-bar').classList.add('hidden');
    if (U && typeof U.updateModeOgMeta === 'function') U.updateModeOgMeta('client', { clientBrand: '' });

    const isPublicForm = !Api.HubState.inviteToken;
    let provisionalShown = false;
    let provisionalSelectedBp = '';
    if (isPublicForm) {
      const prov = provisionalConfig();
      Api.HubState.requestConfig = prov;
      renderIntakeClientNumbers(prov);
      U.applyStudioBranding(prov.agency_name, prov.agency_tagline);
      const sel = selectedBlueprintFromUrl('');
      provisionalSelectedBp = sel.selectedBp;
      renderBlueprintsSelect(prov.blueprints, sel.selectedBp, Boolean(sel.topicBp), sel.invalidSlug);
      try {
        const savedDraft = sessionStorage.getItem(getIntakeDraftKey());
        if (savedDraft) applyIntakeDraft(JSON.parse(savedDraft), Boolean(sel.topicBp || sel.invalidSlug));
      } catch (e) { }
      renderAttachmentsList();
      document.getElementById('intake-loading').classList.add('hidden');
      document.getElementById('intake-form-card').classList.remove('hidden');
      provisionalShown = true;
    } else {
      document.getElementById('intake-loading').classList.remove('hidden');
      document.getElementById('intake-form-card').classList.add('hidden');
    }
    document.getElementById('intake-gate-box').classList.add('hidden');
    document.getElementById('intake-passcode-box').classList.add('hidden');
    document.getElementById('intake-invite-banner').classList.add('hidden');
    document.getElementById('intake-success-card').classList.add('hidden');
    U.clearFormErrorSummary('intake-passcode-err');
    showIntakeFormError('');
    U.setSyncBadge('sync.loading', 'sync-saving');

    configReadyOk = false;
    configReadyPromise = Api.apiCall('getRequestConfig', {
        inviteToken: Api.HubState.inviteToken,
        invitePin: Api.HubState.invitePin || '',
        inviteSessionToken: Api.HubState.inviteSessionToken || '',
        checkInvitePin: Boolean(Api.HubState.inviteToken),
        intakeToken: Api.getIntakeToken()
      }, 'POST');
    try {
      const res = await configReadyPromise;
      document.getElementById('intake-loading').classList.add('hidden');

      if (!res || !res.ok) {
        if (res && res.authExpired) Api.setIntakeToken('');
        U.applyStudioBranding(res && res.agency_name, res && res.agency_tagline);
        const title = (res && res.inviteUsed)
          ? t('intake.gate_used_title', 'Undangan Sudah Digunakan')
          : ((res && res.inviteInvalid) ? t('intake.gate_invalid_title', 'Undangan Tidak Berlaku') : t('intake.gate_closed_title', 'Formulir Tidak Tersedia'));
        const desc = (res && res.error) ? res.error : t('intake.gate_closed_desc', 'Halaman permintaan proyek sedang ditutup.');
        document.getElementById('intake-form-card').classList.add('hidden');
        showIntakeGate('error', title, desc, false);
        U.setSyncBadge('sync.closed', 'sync-warn');
        return;
      }

      Api.HubState.requestConfig = res;
      if (isPublicForm) cachePublicConfig(res);
      renderIntakeClientNumbers(res);
      if (res.inviteSessionToken) Api.HubState.inviteSessionToken = res.inviteSessionToken;
      U.applyStudioBranding(res.agency_name, res.agency_tagline);
      U.setSyncBadge(Api.HubState.isLiveApi ? 'sync.connected' : 'sync.local', Api.HubState.isLiveApi ? 'sync-live' : 'sync-local');

      if (!res.public_request_enabled && !res.invite) {
        document.getElementById('intake-form-card').classList.add('hidden');
        showIntakeGate(
          'empty',
          t('intake.gate_temp_closed_title', 'Formulir Permintaan Ditutup Sementara'),
          t('intake.gate_temp_closed_desc', 'Silakan hubungi tim pengembang untuk mendapatkan tautan undangan khusus proyek Anda.'),
          false
        );
        return;
      }

      if (res.requires_invite_pin && !res.invite_pin_verified) {
        if (res.pinInvalid) {
          U.renderFormErrorSummary('intake-passcode-err', isEn() ? 'Incorrect invitation PIN. Please check the PIN shared by the studio.' : 'PIN undangan tidak sesuai. Periksa PIN yang dibagikan tim studio.');
        }
        document.getElementById('intake-passcode-box').classList.remove('hidden');
        document.getElementById('intake-form-card').classList.add('hidden');
        return;
      }

      if (res.requires_passcode && !res.passcode_verified) {
        if (res.authExpired) {
          Api.setIntakeToken('');
          U.renderFormErrorSummary('intake-passcode-err', t('intake.passcode_expired', 'Sesi kode akses telah berakhir. Masukkan ulang kode akses formulir.'));
        }
        document.getElementById('intake-passcode-box').classList.remove('hidden');
        document.getElementById('intake-form-card').classList.add('hidden');
        return;
      }

      document.getElementById('intake-passcode-box').classList.add('hidden');
      document.getElementById('intake-form-card').classList.remove('hidden');

      const invBanner = document.getElementById('intake-invite-banner');
      if (res.invite) {
        Api.HubState.inviteCode = res.invite.invite_code || '';
        invBanner.classList.remove('hidden');
        document.getElementById('intake-invite-meta').textContent =
          (isEn() ? 'Invitation for ' : 'Undangan untuk ') + (res.invite.prospect_name || (isEn() ? 'Client' : 'Calon Klien')) +
          (res.invite.custom_note ? ((isEn() ? ' | Note: ' : ' | Catatan: ') + res.invite.custom_note) : '');
        if (res.invite.prospect_name && !document.getElementById('req-client-name').value) {
          document.getElementById('req-client-name').value = res.invite.prospect_name;
        }
        if (res.invite.prospect_email && !document.getElementById('req-client-email').value) {
          document.getElementById('req-client-email').value = res.invite.prospect_email;
        }
        if (res.invite.prospect_wa && !document.getElementById('req-client-wa').value) {
          document.getElementById('req-client-wa').value = res.invite.prospect_wa;
        }
      } else {
        invBanner.classList.add('hidden');
      }

      const invitePresetBp = (res.invite && res.invite.preset_blueprint_id) ? res.invite.preset_blueprint_id : '';
      const selInfo = selectedBlueprintFromUrl(invitePresetBp);
      const topicBp = selInfo.topicBp;
      const invalidSlug = selInfo.invalidSlug;
      let selectedBp = selInfo.selectedBp;
      let preselected = Boolean(topicBp);
      let showInvalid = invalidSlug && !invitePresetBp;
      if (provisionalShown) {
        // Keep whatever the visitor already picked while config loaded.
        const currentBp = (document.getElementById('req-blueprint-id') || {}).value || '';
        if (currentBp && currentBp !== provisionalSelectedBp) {
          selectedBp = currentBp;
          preselected = false;
          showInvalid = false;
        }
      }
      renderBlueprintsSelect(res.blueprints, selectedBp, preselected, showInvalid);
      configReadyOk = true;

      const extraDetails = document.getElementById('intake-extra-details');
      if (extraDetails && !provisionalShown) extraDetails.open = false;

      if (!provisionalShown) {
        try {
          const savedDraft = sessionStorage.getItem(getIntakeDraftKey());
          if (savedDraft) applyIntakeDraft(JSON.parse(savedDraft), Boolean(topicBp || invalidSlug));
        } catch (e) { }
      }

      renderAttachmentsList();
    } catch (err) {
      document.getElementById('intake-loading').classList.add('hidden');
      U.applyStudioBranding();
      document.getElementById('intake-form-card').classList.add('hidden');
      showIntakeGate(
        'error',
        t('intake.gate_conn_err', 'Koneksi Gagal'),
        (isEn() ? 'Failed to load form settings (' : 'Gagal memuat konfigurasi formulir (') + err.message + ').',
        true
      );
      U.setSyncBadge('sync.error', 'sync-err');
    }
  }

  function bindIntakeEvents() {
    if (!bindIntakeEvents._numbersLangBound) {
      bindIntakeEvents._numbersLangBound = true;
      global.addEventListener('agencyhub:lang-changed', () => renderIntakeClientNumbers());
    }
    const form = document.getElementById('project-request-form');
    if (!form) return;

    form.addEventListener('input', (e) => {
      if (e.target && e.target.getAttribute('aria-invalid') === 'true') {
        e.target.removeAttribute('aria-invalid');
        const wrap = e.target.closest('.field');
        const err = wrap && wrap.querySelector('.field-error');
        if (err) err.remove();
      }
      scheduleIntakeDraftSave();
    });
    form.addEventListener('change', scheduleIntakeDraftSave);

    const retryBtn = document.getElementById('btn-retry-intake');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => loadIntakeView(Api.HubState.inviteToken));
    }

    const passcodeForm = document.getElementById('form-intake-passcode');
    if (passcodeForm) {
      passcodeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        U.clearFieldErrors(passcodeForm);
        U.clearFormErrorSummary('intake-passcode-err');

        const inputEl = document.getElementById('input-intake-passcode');
        const code = inputEl ? inputEl.value.trim() : '';
        if (!code) {
          const bad = U.setFieldError('input-intake-passcode', 'Masukkan kode akses terlebih dahulu.');
          if (bad && typeof bad.focus === 'function') bad.focus();
          return;
        }

        const unlockBtn = document.getElementById('btn-unlock-intake-passcode');
        await U.withButtonLock(unlockBtn, isEn() ? 'Verifying...' : 'Memverifikasi...', async () => {
          try {
            if (Api.HubState.inviteToken) {
              Api.HubState.invitePin = code;
              if (inputEl) inputEl.value = '';
              await loadIntakeView(Api.HubState.inviteToken, code);
              return;
            }
            const res = await Api.apiCall('verifyRequestPasscode', { passcode: code }, 'POST');
            if (!res || !res.ok) {
              U.renderFormErrorSummary('intake-passcode-err', (res && res.error) ? res.error : 'Kode akses formulir tidak sesuai.');
              return;
            }
            Api.setIntakeToken(res.intakeToken || '');
            if (inputEl) inputEl.value = '';
            await loadIntakeView(Api.HubState.inviteToken);
          } catch (err) {
            U.renderFormErrorSummary('intake-passcode-err', 'Gagal memverifikasi kode akses: ' + err.message);
          }
        });
      });
    }

    document.getElementById('btn-upload-req-attachment').addEventListener('click', async function () {
      if (!(await awaitConfigReady())) { U.showToast(isEn() ? 'Form is still connecting, please retry in a moment.' : 'Formulir masih menghubungkan, coba lagi sebentar.'); return; }
      const input = document.getElementById('req-attachment-file');
      const file = input.files && input.files[0];
      const maxMb = (Api.HubState.requestConfig && Api.HubState.requestConfig.max_upload_mb) || 15;
      const check = U.validateFileForUpload(file, maxMb);
      if (!check.ok) {
        U.showToast(check.error);
        return;
      }

      const submitBtn = document.getElementById('btn-intake-submit');
      if (submitBtn) submitBtn.disabled = true;
      try {
        await U.withButtonLock(this, 'Mengunggah...', async () => {
          try {
            const compressed = await U.compressFileForUpload(file, 1200, maxMb);
            const f = collectIntakeFields();
            const res = await Api.apiCall('uploadRequestAttachment', {
              inviteToken: Api.HubState.inviteToken,
              inviteSessionToken: Api.HubState.inviteSessionToken || '',
              invitePin: Api.HubState.invitePin || '',
              intakeToken: Api.getIntakeToken(),
              clientName: f.companyName || f.clientName || 'Prospek',
              fileName: compressed.fileName,
              mimeType: compressed.mimeType,
              base64Data: compressed.base64Data
            }, 'POST');
            if (!res || !res.ok) {
              if (res && res.authExpired) {
                Api.setIntakeToken('');
                U.showToast(res.error || 'Sesi formulir berakhir. Masukkan ulang kode akses.');
                await loadIntakeView(Api.HubState.inviteToken);
                return;
              }
              U.showToast((res && res.error) ? res.error : 'Gagal mengunggah berkas.');
              return;
            }
            Api.HubState.intakeAttachments.push({
              drive_file_id: res.drive_file_id || '',
              file_name: res.file_name || compressed.fileName,
              mime_type: res.mime_type || compressed.mimeType,
              uploaded_at: res.uploaded_at || '',
              upload_owner_token: res.upload_owner_token || ''
            });
            input.value = '';
            renderAttachmentsList();
            scheduleIntakeDraftSave();
            U.showToast('Lampiran disimpan ke Google Drive.');
          } catch (err) {
            U.showToast('Kendala unggah lampiran: ' + err.message);
          }
        });
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    document.getElementById('intake-attachments-list').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-intake-att]');
      if (editBtn) {
        editingIntakeAttIdx = parseInt(editBtn.getAttribute('data-edit-intake-att'), 10);
        renderAttachmentsList();
        const inp = document.getElementById('intake-att-edit-input-' + editingIntakeAttIdx);
        if (inp) inp.focus();
        return;
      }

      const cancelBtn = e.target.closest('[data-cancel-intake-att]');
      if (cancelBtn) {
        editingIntakeAttIdx = -1;
        renderAttachmentsList();
        return;
      }

      const saveBtn = e.target.closest('[data-save-intake-att]');
      if (saveBtn) {
        const idx = parseInt(saveBtn.getAttribute('data-save-intake-att'), 10);
        const att = Api.HubState.intakeAttachments[idx];
        const inp = document.getElementById('intake-att-edit-input-' + idx);
        const nextName = inp ? inp.value.trim() : '';
        if (!att) return;
        if (!nextName) {
          if (inp) {
            U.setFieldError(inp, isEn() ? 'Attachment name is required.' : 'Nama lampiran wajib diisi.');
            inp.focus();
          }
          return;
        }
        await U.withButtonLock(saveBtn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
          try {
            let finalName = nextName;
            if (att.drive_file_id) {
              const res = await Api.apiCall('updateRequestAttachment', {
                inviteToken: Api.HubState.inviteToken,
                inviteSessionToken: Api.HubState.inviteSessionToken || '',
                invitePin: Api.HubState.invitePin || '',
                intakeToken: Api.getIntakeToken(),
                uploadOwnerToken: att.upload_owner_token || '',
                driveFileId: att.drive_file_id,
                fileName: nextName
              }, 'POST');
              if (!res || !res.ok) {
                if (res && res.authExpired) {
                  Api.setIntakeToken('');
                  U.showToast(res.error || (isEn() ? 'Form session expired.' : 'Sesi formulir berakhir.'));
                  await loadIntakeView(Api.HubState.inviteToken);
                  return;
                }
                U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to rename attachment.' : 'Gagal mengubah nama lampiran.'));
                return;
              }
              finalName = res.file_name || nextName;
            }
            att.file_name = finalName;
            editingIntakeAttIdx = -1;
            renderAttachmentsList();
            scheduleIntakeDraftSave();
            U.showToast(isEn() ? 'Attachment updated.' : 'Lampiran berhasil diperbarui.');
          } catch (err) {
            U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
          }
        });
        return;
      }

      const btn = e.target.closest('[data-rm-intake-att]');
      if (!btn) return;
      const idx = parseInt(btn.getAttribute('data-rm-intake-att'), 10);
      const att = Api.HubState.intakeAttachments[idx];
      if (!att) return;
      U.openConfirmModal({
        title: isEn() ? 'Delete Attachment' : 'Hapus Lampiran',
        desc: (isEn() ? 'Remove "' : 'Hapus lampiran "') + (att.file_name || '') + (isEn() ? '" from this request and Google Drive?' : '" dari pengajuan ini dan Google Drive?'),
        okLabel: t('common.remove', 'Hapus'),
        danger: true,
        onConfirm: async () => {
          await U.withButtonLock(btn, isEn() ? 'Deleting...' : 'Menghapus...', async () => {
            try {
              if (att.drive_file_id) {
                const res = await Api.apiCall('deleteRequestAttachment', {
                  inviteToken: Api.HubState.inviteToken,
                  inviteSessionToken: Api.HubState.inviteSessionToken || '',
                  invitePin: Api.HubState.invitePin || '',
                  intakeToken: Api.getIntakeToken(),
                  uploadOwnerToken: att.upload_owner_token || '',
                  driveFileId: att.drive_file_id
                }, 'POST');
                if (res && !res.ok && res.authExpired) {
                  Api.setIntakeToken('');
                  U.showToast(res.error || (isEn() ? 'Form session expired.' : 'Sesi formulir berakhir.'));
                  await loadIntakeView(Api.HubState.inviteToken);
                  return;
                }
              }
              Api.HubState.intakeAttachments.splice(idx, 1);
              if (editingIntakeAttIdx === idx) editingIntakeAttIdx = -1;
              else if (editingIntakeAttIdx > idx) editingIntakeAttIdx -= 1;
              renderAttachmentsList();
              scheduleIntakeDraftSave();
              U.showToast(isEn() ? 'Attachment deleted.' : 'Lampiran berhasil dihapus.');
            } catch (err) {
              U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
            }
          });
        }
      });
    });

    document.getElementById('btn-intake-submit').addEventListener('click', async function () {
      if (!(await awaitConfigReady())) { showIntakeFormError(isEn() ? 'Form is still connecting, please retry in a moment.' : 'Formulir masih menghubungkan, coba lagi sebentar.'); return; }
      U.clearFieldErrors(form);
      showIntakeFormError('');
      const f = collectIntakeFields();
      let firstBad = null;

      if (!f.clientName) {
        firstBad = U.setFieldError('req-client-name', t('intake.err_name', 'Nama lengkap penanggung jawab wajib diisi.'));
      }
      if (!f.clientEmail) {
        const el = U.setFieldError('req-client-email', t('intake.err_email', 'Email aktif wajib diisi — proposal dan kode PIN dikirim ke email ini.'));
        if (!firstBad) firstBad = el;
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.clientEmail)) {
        const el = U.setFieldError('req-client-email', t('intake.err_email_invalid', 'Format email belum benar, contoh: nama@perusahaan.com.'));
        if (!firstBad) firstBad = el;
      }
      if (!f.clientWa) {
        const el = U.setFieldError('req-client-wa', t('intake.err_wa', 'Nomor WhatsApp aktif wajib diisi.'));
        if (!firstBad) firstBad = el;
      }
      if (!f.blueprintId) {
        const el = U.setFieldError('req-blueprint-id', isEn() ? 'Please choose a service first.' : 'Pilih jenis layanan terlebih dahulu.');
        if (!firstBad) firstBad = el;
      }
      if (f.blueprintId === 'CUSTOM_BLANK' && !f.customServiceName) {
        const el = U.setFieldError('req-custom-service', t('intake.err_custom_service', 'Tuliskan jenis layanan kustom yang Anda butuhkan.'));
        if (!firstBad) firstBad = el;
      }
      if (!f.briefSummary) {
        const el = U.setFieldError('req-brief-summary', t('intake.err_brief', 'Ringkasan kebutuhan proyek wajib diisi.'));
        if (!firstBad) firstBad = el;
      }

      if (firstBad) {
        showIntakeFormError(t('intake.err_required_all', 'Mohon lengkapi nama, email aktif, nomor WhatsApp, dan ringkasan kebutuhan proyek sebelum mengirim.'));
        if (typeof firstBad.focus === 'function') firstBad.focus();
        return;
      }

      const uploadBtn = document.getElementById('btn-upload-req-attachment');
      if (uploadBtn) uploadBtn.disabled = true;
      try {
        await U.withButtonLock(this, t('common.sending', 'Mengirim...'), async () => {
          try {
            const res = await Api.apiCall('submitProjectRequest', {
              inviteToken: Api.HubState.inviteToken,
              inviteSessionToken: Api.HubState.inviteSessionToken || '',
              invitePin: Api.HubState.invitePin || '',
              intakeToken: Api.getIntakeToken(),
              clientName: f.clientName,
              companyName: f.companyName,
              clientEmail: f.clientEmail,
              clientWa: f.clientWa,
              blueprintId: f.blueprintId,
              projectType: f.projectType,
              budgetRange: f.budgetRange,
              targetDeadline: f.targetDeadline,
              briefSummary: f.briefSummary,
              attachments: Api.HubState.intakeAttachments,
              payload: {
                is_custom_service: f.blueprintId === 'CUSTOM_BLANK' ||
                  Boolean((custForBlueprintId(f.blueprintId) || {}).is_custom_journey),
                custom_service_name: f.customServiceName,
                industry: f.industry,
                goals: f.goals,
                reference_urls: f.referenceUrls,
                existing_domain: f.existingDomain,
                family: (custForBlueprintId(f.blueprintId) || {}).family || '',
                family_label: f.serviceCategory || '',
                category: f.serviceCategory || '',
                routing_question: (custForBlueprintId(f.blueprintId) || {}).routing_question || '',
                routing_answer: f.routingAnswer || '',
                brief_answers: f.briefAnswers || {},
                source: captureLeadSource(),
                intake_fields: (custForBlueprintId(f.blueprintId) || {}).intake_fields || []
              }
            }, 'POST');

            if (!res || !res.ok) {
              if (res && res.authExpired) {
                Api.setIntakeToken('');
                U.showToast(res.error || t('intake.passcode_expired', 'Sesi kode akses berakhir. Masukkan ulang kode akses.'));
                await loadIntakeView(Api.HubState.inviteToken);
                return;
              }
              showIntakeFormError((res && res.error) ? res.error : t('intake.err_submit_fail', 'Gagal mengirim permintaan proyek.'));
              return;
            }

            clearTimeout(draftTimer);
            try { sessionStorage.removeItem(getIntakeDraftKey()); } catch (e) { }
            U.cloneIllusTemplate('success', 'intake-success-illus');
            document.getElementById('intake-form-card').classList.add('hidden');
            document.getElementById('intake-success-card').classList.remove('hidden');
            document.getElementById('intake-ticket-id').textContent = res.request_id;
            document.getElementById('intake-ticket-summary').textContent = isEn()
              ? ('Service: ' + f.projectType + ' | We respond within ' + U.clientNumbers(Api.HubState.requestConfig).sla_response_business_days + ' business day(s) to ' + f.clientEmail + '; price & timeline follow in the proposal after a short needs discussion.')
              : ('Layanan: ' + f.projectType + ' | Kami merespons maks. ' + U.clientNumbers(Api.HubState.requestConfig).sla_response_business_days + ' hari kerja ke ' + f.clientEmail + '; harga & estimasi waktu menyusul di proposal setelah diskusi kebutuhan singkat.');

            const studioName = res.agency_name || (Api.HubState.requestConfig && Api.HubState.requestConfig.agency_name) || C.DEFAULT_AGENCY_NAME;
            const emailBtn = document.getElementById('btn-intake-email-confirm');
            const devEmail = String(res.agency_email || (Api.HubState.requestConfig && Api.HubState.requestConfig.agency_email) || '').trim();
            const pdpNoteEl = document.getElementById('intake-pdp-note');
            if (pdpNoteEl && devEmail) {
              pdpNoteEl.textContent = isEn()
                ? ('For personal data protection (PDP), initial communication uses our official email (' + devEmail + '). Developer WhatsApp contact unlocks after the Proposal & Work Agreement is agreed.')
                : ('Demi perlindungan data pribadi (PDP), komunikasi awal dilakukan melalui email resmi (' + devEmail + '). Nomor WhatsApp pengembang akan terbuka setelah Proposal & Kesepakatan Kerja disetujui.');
            }
            const subj = isEn()
              ? ('[' + studioName + '] Project Request Confirmation ' + res.request_id)
              : ('[' + studioName + '] Konfirmasi Permintaan Proyek ' + res.request_id);
            const mailBody = isEn()
              ? ('Hello ' + studioName + ',\n\nI am ' + f.clientName + (f.companyName ? ' (' + f.companyName + ')' : '') + ' and just submitted a project request (' + res.request_id + ') for ' + f.projectType + '.\nPlease let me know the next steps.\n')
              : ('Halo ' + studioName + ',\n\nSaya ' + f.clientName + (f.companyName ? ' (' + f.companyName + ')' : '') + ' baru saja mengirim permintaan proyek (' + res.request_id + ') untuk layanan ' + f.projectType + '.\nMohon informasikan tindak lanjutnya melalui email resmi ini.\n');
            if (emailBtn) {
              const mailHref = 'mailto:' + devEmail + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(mailBody);
              emailBtn.href = mailHref;
            }
            U.showToast((isEn() ? 'Project request ' : 'Permintaan proyek ') + res.request_id + (isEn() ? ' sent.' : ' berhasil dikirim.'));
          } catch (err) {
            showIntakeFormError((isEn() ? 'Connection issue while sending: ' : 'Kendala koneksi saat mengirim: ') + err.message);
          }
        });
      } finally {
        if (uploadBtn) uploadBtn.disabled = false;
      }
    });

    document.getElementById('btn-intake-new-another').addEventListener('click', () => {
      clearTimeout(draftTimer);
      try { sessionStorage.removeItem(getIntakeDraftKey()); } catch (e) { }
      document.getElementById('project-request-form').reset();
      const customWrap = document.getElementById('req-custom-service-wrap');
      if (customWrap) customWrap.classList.add('hidden');
      Api.HubState.inviteToken = '';
      Api.HubState.inviteSessionToken = '';
      Api.HubState.invitePin = '';
      Api.HubState.inviteCode = '';
      Api.HubState.intakeAttachments = [];
      const extraDetails = document.getElementById('intake-extra-details');
      if (extraDetails && !provisionalShown) extraDetails.open = false;
      document.getElementById('intake-invite-banner').classList.add('hidden');
      loadIntakeView('');
    });

    global.addEventListener('agencyhub:lang-changed', () => {
      const intakeView = document.getElementById('intake-request-view');
      if (!intakeView || intakeView.classList.contains('hidden')) return;
      renderAttachmentsList();
      const bpSel = document.getElementById('req-blueprint-id');
      if (bpSel && lastBlueprintArgs) {
        renderBlueprintsSelect(lastBlueprintArgs.blueprints, bpSel.value, lastBlueprintArgs.preselected, lastBlueprintArgs.invalidSlug && !bpSel.value);
      } else if (bpSel) bpSel.dispatchEvent(new Event('change'));
    });
  }

  global.AgencyHubIntake = {
    loadIntakeView,
    bindIntakeEvents,
    captureLeadSource
  };
})(window);
