/**
 * API transport layer, session storage helpers, and contract-aligned MockDB (?api=mock).
 */

(function (global) {
  const C = global.AgencyHubConfig;
  const U = global.AgencyHubUtils;

  const SESSION_PREFIX = global.__AGENCY_DEMO__ ? 'agency_hub_demo_' : 'agency_hub_';
  const ADMIN_TOKEN_KEY = SESSION_PREFIX + 'admin_token_v2';
  const INTAKE_TOKEN_KEY = SESSION_PREFIX + 'intake_token_v2';
  const CLIENT_TOKEN_PREFIX = SESSION_PREFIX + 'client_token_v2_';
  const BUILTIN_BLUEPRINTS = ['COMPANY_PROFILE', 'LANDING_PAGE', 'CUSTOM_BLANK'];
  function publicJourneyOf(bp) {
    const j = C.blueprintJourney ? C.blueprintJourney(bp) : null;
    if (!j) return null;
    const out = Object.assign({}, j);
    delete out.pricing_lines;
    return out;
  }
  function publicBlueprintRow(bp) {
    return { blueprint_id: bp.blueprint_id, name: bp.name, category: bp.category,
      default_price: bp.default_price, default_dp_percent: bp.default_dp_percent,
      default_timeline: bp.default_timeline, custom_journey: publicJourneyOf(bp) };
  }
  const VALID_PAGES = ['kickoff', 'proposal', 'revisi', 'data', 'invoice', 'uat', 'golive', 'bast'];
  const SIGNOFF_LOCK_PAGES = ['proposal', 'uat', 'golive', 'bast'];
  const ALLOWED_ASSET_CATEGORIES = ['general', 'logo', 'photo', 'document', 'brand_guideline', 'content', 'payment_proof', 'deliverable'];
  const ALLOWED_INVOICE_STATUSES = ['DRAFT', 'UNPAID', 'VERIFYING', 'PAID', 'OVERDUE', 'VOID'];
  const ALLOWED_REVIEW_STATUSES = ['PENDING_REVIEW', 'APPROVED', 'REVISION_NEEDED'];

  function readSession(key) {
    try { return sessionStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  function writeSession(key, val) {
    try {
      if (val) sessionStorage.setItem(key, val);
      else sessionStorage.removeItem(key);
    } catch (e) { }
  }

  const HubState = {
    projectId: '',
    accessToken: '',
    requestedPage: '',
    currentPage: '',
    inviteToken: '',
    invitePin: '',
    inviteSessionToken: '',
    intakeToken: readSession(INTAKE_TOKEN_KEY),
    clientToken: '',
    adminToken: readSession(ADMIN_TOKEN_KEY),
    isLiveApi: false,
    portalData: null,
    requestConfig: null,
    intakeAttachments: [],
    intakeStep: 1,
    adminOverview: null,
    adminSyncVersion: '',
    clientSyncVersion: '',
    isDeveloperMode: false,
    isPreviewingClient: false,
    activeDevTab: 'dev-kerja',
    selectedInvoiceNo: '',
    currentInspectSubId: '',
    currentInspectProjectId: '',
    currentInspectPageKey: '',
    currentInspectLeadId: '',
    convertingLeadId: '',
    returnRoute: null,
    agencyName: '',
    agencyTagline: '',
    sigPads: {},
    crAdd: [{ name: '', need: '', priority: 'Prioritas Tinggi', notes: '' }],
    crRemove: [{ code: '', reason: '' }],
    crRevise: [{ module: '', asIs: '', toBe: '' }],
    sitemapRows: [{ page: 'Beranda', goal: 'Menjelaskan proposisi nilai utama', cta: 'Hubungi Kami' }],
    copyServices: [{ title: '', summary: '' }],
    invBuilderItems: [{ description: '', qty: 1, unit_price: 0 }],
    devMilestones: []
  };

  function setAdminToken(token) {
    HubState.adminToken = String(token || '').trim();
    writeSession(ADMIN_TOKEN_KEY, HubState.adminToken);
  }

  function getAdminToken() {
    if (!HubState.adminToken) HubState.adminToken = readSession(ADMIN_TOKEN_KEY);
    return HubState.adminToken;
  }

  function setIntakeToken(token) {
    HubState.intakeToken = String(token || '').trim();
    writeSession(INTAKE_TOKEN_KEY, HubState.intakeToken);
  }

  function getIntakeToken() {
    if (!HubState.intakeToken) HubState.intakeToken = readSession(INTAKE_TOKEN_KEY);
    return HubState.intakeToken;
  }

  function setClientToken(accessToken, token) {
    const cleanTok = String(token || '').trim();
    HubState.clientToken = cleanTok;
    if (accessToken) writeSession(CLIENT_TOKEN_PREFIX + accessToken, cleanTok);
  }

  function getClientToken(accessToken) {
    if (accessToken) {
      const stored = readSession(CLIENT_TOKEN_PREFIX + accessToken);
      if (stored) HubState.clientToken = stored;
      else if (HubState.accessToken !== accessToken) HubState.clientToken = '';
    }
    return HubState.clientToken;
  }

  function isValidGasUrl(raw) {
    const s = String(raw || '').trim();
    return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/i.test(s);
  }

  function isForcedMockMode() {
    const qs = new URLSearchParams(window.location.search);
    // Demo publik tidak pernah memuat modul ini; bila pun termuat, paksa
    // mode lokal agar tidak ada panggilan ke backend asli.
    if (window.__AGENCY_DEMO__ || qs.get('demo') === '1') return true;
    const qsApi = qs.get('api');
    return Boolean(qsApi && qsApi.trim().toLowerCase() === 'mock');
  }

  function getApiUrl() {
    if (isForcedMockMode()) return '';
    const defaultUrl = String(C.DEFAULT_PORTAL_API_URL || '').trim();
    if (isValidGasUrl(defaultUrl)) return defaultUrl;
    const qsApi = new URLSearchParams(window.location.search).get('api');
    if (qsApi) {
      const trimmed = qsApi.trim();
      if (isValidGasUrl(trimmed)) return trimmed;
    }
    const saved = localStorage.getItem(C.LOCAL_API_URL_KEY);
    if (saved && isValidGasUrl(saved)) return saved.trim();
    return '';
  }

  /* Compact pure-JS SHA-256 so mock password/PIN hashing works over both HTTPS and plain HTTP LAN origins. */
  function sha256Hex(str) {
    const bytes = new TextEncoder().encode(String(str || ''));
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const bitLen = bytes.length * 8;
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    const msg = new Uint8Array(paddedLen);
    msg.set(bytes);
    msg[bytes.length] = 0x80;
    const view = new DataView(msg.buffer);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(x => x.toString(16).padStart(8, '0')).join('');
  }

  function randomHex(byteLen) {
    const arr = new Uint8Array(byteLen || 16);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function constantTimeEqual(a, b) {
    const sa = String(a || '');
    const sb = String(b || '');
    const max = Math.max(sa.length, sb.length);
    let diff = sa.length ^ sb.length;
    for (let i = 0; i < max; i++) {
      diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
    }
    return diff === 0;
  }

  function hashSecretIterative(secret, salt, iterations) {
    const iters = Math.max(100, Math.min(2000, Number(iterations || 200)));
    let cur = sha256Hex(salt + ':' + secret);
    for (let i = 1; i < iters; i++) {
      cur = sha256Hex(cur + ':' + salt);
    }
    return cur;
  }

  function sanitizeAgencyName(raw) {
    return String(raw || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  function buildSeedMockDb() {
    const companyBp = JSON.parse(JSON.stringify(C.DEFAULT_BLUEPRINTS[0]));
    const demoSalt = 'demo_salt_prj_001';
    const demoPinHash = hashSecretIterative('123456', demoSalt, 200);
    return {
      auth: window.__AGENCY_DEMO__ ? {
        configured: true,
        salt: 'demo_salt_admin',
        hash: hashSecretIterative('demo-agency-2026', 'demo_salt_admin', 200),
        iters: 200
      } : {
        configured: false,
        salt: '',
        hash: '',
        iters: 200
      },
      sessions: {
        admin: {},
        client: {},
        intake: {},
        invite: {}
      },
      lockouts: {},
      throttles: { global: [], byEmail: {} },
      uploadedTempFiles: {},
      sync: { admin: '1', global: '1', projects: {} },
      settings: {
        AGENCY_NAME: C.DEFAULT_AGENCY_NAME || 'Agency Hub Studio',
        AGENCY_TAGLINE: C.DEFAULT_AGENCY_TAGLINE || 'Client Request & Project Delivery Portal',
        DOCUMENT_ABOUT_ID: 'Agency Hub Portal membantu UMKM, profesional, dan organisasi membangun website, aplikasi, otomasi AI, dan sistem digital yang rapi dan terukur.',
        DOCUMENT_ABOUT_EN: 'Agency Hub Portal helps small businesses, professionals, and organizations build websites, applications, AI automation, and digital systems that are tidy and measurable.',
        DOCUMENT_NUMBER_PREFIX: 'SA',
        PAYMENT_SAFETY_ID: 'Pembayaran hanya ke rekening atas nama {holder}. Bila ada permintaan ganti rekening, konfirmasi dulu ke x@sigitadi.id sebelum transfer.',
        PAYMENT_SAFETY_EN: 'Payments must go only to the account in the name of {holder}. If anyone asks you to change the destination account, confirm first at x@sigitadi.id before transferring.',
        AGENCY_WHATSAPP: '6281234567890',
        ROOT_DRIVE_FOLDER_ID: window.__AGENCY_DEMO__ ? '' : C.ROOT_DRIVE_FOLDER_ID,
        CLIENT_DOCS_ROOT_FOLDER_ID: '',
        SPREADSHEET_ID: window.__AGENCY_DEMO__ ? '' : '1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk',
        SPREADSHEET_URL: window.__AGENCY_DEMO__ ? '' : 'https://docs.google.com/spreadsheets/d/1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk/edit?gid=0#gid=0',
        PUBLIC_REQUEST_ENABLED: true,
        PUBLIC_REQUEST_PASSCODE_SALT: '',
        PUBLIC_REQUEST_PASSCODE_HASH: '',
        EMAIL_ENABLED: true,
        ADMIN_EMAIL: '',
        EMAIL_CLIENT_COPY: true,
        EMAIL_ON_DRAFT: false,
        TELEGRAM_ENABLED: false,
        TELEGRAM_BOT_TOKEN: '',
        TELEGRAM_CHAT_ID: '',
        TELEGRAM_ON_DRAFT: false,
        MAX_UPLOAD_MB: 15,
        SLA_RESPONSE_BUSINESS_DAYS: 1,
        SLA_REVIEW_BUSINESS_DAYS: 1,
        PROPOSAL_VALIDITY_DAYS: 14,
        CLIENT_SESSION_MAX_HOURS: 12,
        STALE_THRESHOLD_BUSINESS_DAYS: 1,
        MAGIC_LINK_VALIDITY_DAYS: 2,
        WA_TEMPLATES_JSON: JSON.stringify(C.WA_TEMPLATES_DEFAULT || {}),
        WA_GREETING_NAME_ID: 'Bapak/Ibu',
        WA_GREETING_NAME_EN: 'Mr/Mrs',
        DEVELOPER_BANK_JSON: JSON.stringify({
          bank: 'BCA',
          account_no: '1234567890',
          holder_name: C.DEFAULT_AGENCY_NAME || 'Agency Hub Studio',
          qris_url: '',
          notes: 'Cantumkan nomor invoice pada berita transfer.'
        })
      },
      blueprints: JSON.parse(JSON.stringify(C.DEFAULT_BLUEPRINTS)),
      invites: [
        {
          invite_code: 'INVREQ-202612-001',
          invite_token: 'invdemo202612001a1b2c3d4e5f60718',
          prospect_name: 'Budi Santoso',
          prospect_email: 'budi@contohbrand.id',
          prospect_wa: '628129990001',
          preset_blueprint_id: 'COMPANY_PROFILE',
          custom_note: 'Undangan pengisian brief awal website perusahaan.',
          status: 'OPEN',
          created_at: '2026-12-07 09:00:00',
          used_at: ''
        }
      ],
      leads: [
        {
          request_id: 'REQ-202612-001',
          invite_code: '',
          client_name: 'Rina Kusuma',
          company_name: 'PT Sinar Karya Konstruksi',
          client_email: 'rina@sinarkarya.co.id',
          client_wa: '6281377788899',
          project_type: 'Company Profile',
          blueprint_id: 'COMPANY_PROFILE',
          budget_range: 'Rp 5 Juta - Rp 10 Juta',
          target_deadline: '3 Minggu',
          brief_summary: 'Butuh website company profile modern untuk tender B2B dengan galeri proyek dan halaman layanan.',
          payload: { industry: 'Konstruksi & Infrastruktur', reference_urls: 'https://contoh-referensi.id', goals: 'Meningkatkan kredibilitas tender B2B' },
          attachments: [],
          drive_folder_id: 'mock_req_folder_001',
          status: 'NEW',
          converted_project_id: '',
          created_at: '2026-12-07 09:30:00'
        }
      ],
      projects: {
        'PRJ-202612-001': {
          project_id: 'PRJ-202612-001',
          access_token: 'prjdemo2026120019f8e7d6c5b4a3210',
          source_request_id: '',
          blueprint_id: 'COMPANY_PROFILE',
          client_name: 'Nusantara Arch Studio',
          client_email: 'hello@nusantaraarch.id',
          client_wa: '6281377788899',
          access_pin_salt: demoSalt,
          access_pin_hash: demoPinHash,
          access_pin_iters: 200,
          has_access_pin: true,
          is_portal_active: true,
          active_pages: {
            kickoff: true, proposal: true, revisi: true, data: true,
            invoice: true, uat: true, golive: false, bast: false
          },
          commercial: {
            sow_number: 'SOW/AH/2026/001',
            developer_name: C.DEFAULT_AGENCY_NAME || 'Agency Hub Studio',
            developer_contact: '6281234567890',
            package_price: 'Rp 6.000.000',
            dp_percent: 'DP 50% / Pelunasan 50%',
            timeline_note: '10 - 14 Hari Kerja setelah materi lengkap',
            payment_terms: [
              '1. Pembayaran dilakukan sesuai tahapan dan nominal resmi pada halaman Tagihan & Invoice.',
              '2. Pengerjaan proyek dimulai setelah tahap Uang Muka (DP) terverifikasi.',
              '3. Penambahan fitur besar atau perubahan di luar ruang lingkup proposal dicatat melalui halaman Permintaan Perubahan dan disepakati bersama terlebih dahulu.',
              '4. Pelunasan wajib diselesaikan sebelum serah terima akhir hasil layanan, kecuali disepakati lain secara tertulis.'
            ].join('\n'),
            brief_notes: '',
            price_agreed: true
          },
          project_config: {
            in_scope: companyBp.scope.in_scope.slice(),
            out_scope: companyBp.scope.out_scope.slice(),
            deliverables: companyBp.scope.deliverables.slice(),
            data_blocks: companyBp.data_blocks.slice(),
            checklists: JSON.parse(JSON.stringify(companyBp.checklists)),
            margin_notes: [
              {
                id: 'NOTE-SEED01',
                tag: 'KESEPAKATAN',
                author: 'Studio',
                text: 'Palet warna & arah layout utama disepakati mengikuti gaya editorial bersih.',
                created_at: '2026-12-07 10:15:00'
              }
            ],
            is_archived: false,
            archived_at: ''
          },
          milestones: JSON.parse(JSON.stringify({
            urls: {
              staging: 'https://staging.example.com/nusantara-arch',
              live: '',
              design: 'https://figma.com/file/mock-nusantara-arch',
              admin: ''
            },
            phases: C.DEFAULT_MILESTONES_SEED
          })),
          review_status: {},
          drive_folder_id: 'mock_prj_folder_001',
          updated_at: '2026-12-07 10:00:00'
        }
      },
      latestStates: {},
      submissions: [],
      assets: [],
      invoices: [
        {
          invoice_no: 'INV-202612-001',
          project_id: 'PRJ-202612-001',
          title: 'Termin DP 50% Website Company Profile',
          issue_date: '2026-12-07',
          due_date: '2026-12-14',
          items: [{ description: 'DP 50% Website Company Profile Nusantara Arch Studio', qty: 1, unit_price: 3000000 }],
          subtotal: 3000000,
          discount: 0,
          tax_pct: 0,
          grand_total: 3000000,
          payment_info: {
            bank: 'BCA',
            account_no: '1234567890',
            holder_name: C.DEFAULT_AGENCY_NAME || 'Agency Hub Studio',
            qris_url: '',
            notes: 'Cantumkan nomor invoice pada berita transfer.'
          },
          status: 'UNPAID',
          payment_proof_url: '',
          payment_proof_name: '',
          client_note: '',
          admin_note: 'Pembayaran DP memulai Fase 2 dan pembukaan akses staging.',
          paid_at: '',
          created_at: '2026-12-07 10:00:00',
          updated_at: '2026-12-07 10:00:00'
        },
        {
          invoice_no: 'INV-202612-002',
          project_id: 'PRJ-202612-001',
          title: 'Termin Pelunasan 50% Go-Live & BAST',
          issue_date: '2026-12-18',
          due_date: '2026-12-25',
          items: [{ description: 'Pelunasan 50% Implementasi & Serah Terima', qty: 1, unit_price: 3000000 }],
          subtotal: 3000000,
          discount: 0,
          tax_pct: 0,
          grand_total: 3000000,
          payment_info: {
            bank: 'BCA',
            account_no: '1234567890',
            holder_name: C.DEFAULT_AGENCY_NAME || 'Agency Hub Studio',
            qris_url: '',
            notes: 'Cantumkan nomor invoice pada berita transfer.'
          },
          status: 'DRAFT',
          payment_proof_url: '',
          payment_proof_name: '',
          client_note: '',
          admin_note: 'Draft internal pengembang.',
          paid_at: '',
          created_at: '2026-12-07 10:05:00',
          updated_at: '2026-12-07 10:05:00'
        }
      ]
    };
  }

  function loadMockDb() {
    const fallback = buildSeedMockDb();
    try {
      const raw = localStorage.getItem(C.LOCAL_MOCK_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      const rawLoaded = Array.isArray(parsed.blueprints) && parsed.blueprints.length ? parsed.blueprints.slice() : fallback.blueprints.slice();
      const loadedBps = rawLoaded.filter(b => b.blueprint_id !== 'ECOMMERCE_ARYASTORE');
      C.DEFAULT_BLUEPRINTS.forEach(defBp => {
        const idx = loadedBps.findIndex(b => b.blueprint_id === defBp.blueprint_id);
        if (idx === -1) {
          loadedBps.push(JSON.parse(JSON.stringify(defBp)));
        } else if (defBp.blueprint_id) {
          loadedBps[idx] = JSON.parse(JSON.stringify(defBp));
        }
      });
      return Object.assign({}, fallback, parsed, {
        auth: Object.assign({}, fallback.auth, parsed.auth || {}),
        sessions: Object.assign({}, fallback.sessions, parsed.sessions || {}),
        lockouts: Object.assign({}, parsed.lockouts || {}),
        throttles: Object.assign({}, fallback.throttles, parsed.throttles || {}),
        uploadedTempFiles: Object.assign({}, parsed.uploadedTempFiles || {}),
        sync: Object.assign({}, fallback.sync, parsed.sync || {}, {
          projects: Object.assign({}, (parsed.sync && parsed.sync.projects) || {})
        }),
        settings: Object.assign({}, fallback.settings, parsed.settings || {}),
        blueprints: loadedBps,
        invites: Array.isArray(parsed.invites) ? parsed.invites : fallback.invites,
        leads: Array.isArray(parsed.leads) ? parsed.leads : fallback.leads,
        projects: Object.assign({}, fallback.projects, parsed.projects || {}),
        latestStates: (parsed.latestStates && typeof parsed.latestStates === 'object') ? parsed.latestStates : {},
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : fallback.invoices,
        assets: Array.isArray(parsed.assets) ? parsed.assets : [],
        submissions: Array.isArray(parsed.submissions) ? parsed.submissions : []
      });
    } catch (e) {
      return fallback;
    }
  }

  // Signature bisnis demo: sesi/login/sync bukan perubahan yang diurungkan.
  // Tanpa ini snapshot Undo tertimpa save kecil setelah submit, sehingga
  // Urungkan hanya mundur satu langkah tak terlihat dan request tetap ada.
  function demoBusinessSignature(db) {
    if (!db || typeof db !== 'object') return '';
    var copy = {};
    ['leads', 'projects', 'invoices', 'submissions', 'invites', 'assets', 'settings', 'blueprints', 'latestStates'].forEach(function (k) {
      copy[k] = db[k];
    });
    try { return JSON.stringify(copy); } catch (e) { return ''; }
  }
  window.__AGENCY_DEMO_SIGNATURE__ = demoBusinessSignature;

  function saveMockDb(db) {
    if (window.__AGENCY_DEMO__ && !window.__AGENCY_DEMO_RESTORING__) {
      try {
        var prev = localStorage.getItem(C.LOCAL_MOCK_KEY);
        var prevDb = prev ? JSON.parse(prev) : buildSeedMockDb();
        if (demoBusinessSignature(prevDb) !== demoBusinessSignature(db)) {
          var stack = JSON.parse(localStorage.getItem('agency_hub_demo_undo_v1') || '[]');
          if (!Array.isArray(stack)) stack = [];
          var snapshot = prev || JSON.stringify(prevDb);
          if (stack[stack.length - 1] !== snapshot) stack.push(snapshot);
          localStorage.setItem('agency_hub_demo_undo_v1', JSON.stringify(stack.slice(-20)));
        }
      } catch (e) { }
    }
    localStorage.setItem(C.LOCAL_MOCK_KEY, JSON.stringify(db));
  }

  function nextMockVer(cur) {
    const s = String(cur || '');
    const m = s.match(/^(\d+)-(\d+)$/);
    const seq = m ? (Number(m[2]) + 1) : ((parseInt(s, 10) || 0) + 1);
    return String(Date.now()) + '-' + seq;
  }

  function getMockSyncVersion(db, scopeKey) {
    if (!db.sync) db.sync = { admin: '1', global: '1', projects: {} };
    const raw = String(scopeKey || '').trim();
    if (!raw || raw === 'admin') return String(db.sync.admin || '1');
    if (raw === 'global') return String(db.sync.global || '1');
    const g = String(db.sync.global || '1');
    const p = String((db.sync.projects && db.sync.projects[raw]) || '1');
    return g + ':' + p;
  }

  function bumpMockSyncVersion(db, projectIdOpt) {
    if (!db.sync) db.sync = { admin: '1', global: '1', projects: {} };
    db.sync.admin = nextMockVer(db.sync.admin);
    const raw = String(projectIdOpt || '').trim();
    if (raw === '__ADMIN_ONLY__') return;
    if (raw) {
      if (!db.sync.projects) db.sync.projects = {};
      db.sync.projects[raw] = nextMockVer(db.sync.projects[raw]);
      return;
    }
    db.sync.global = nextMockVer(db.sync.global);
  }

  // Cermin syncHandoverAfterDocument_ backend: versi dokumen baru
  // langsung menyinkronkan salinan + daftar paket final mock.
  function syncMockHandoverAfterDocument(proj, meta, now) {
    const cfg = (proj && proj.project_config) || {};
    const ho = cfg.document_handover || null;
    if (!ho || !Array.isArray(ho.documents) || !meta) return null;
    const isInvoiceKind = meta.kind === 'invoice' || meta.kind === 'kwitansi';
    const idx = ho.documents.findIndex(d => d.kind === meta.kind &&
      (!isInvoiceKind || d.invoice_no === meta.invoice_no ||
        (meta.invoice_no && d.doc_no === meta.invoice_no)));
    const oldEntry = idx >= 0 ? ho.documents[idx] : null;
    const prefixMatch = oldEntry && /^\d{2}-/.exec(oldEntry.file_name || '');
    const prefix = prefixMatch ? prefixMatch[0]
      : String(ho.documents.length + 1).padStart(2, '0') + '-';
    const copyId = 'mockcopy' + randomHex(10);
    const entry = {
      kind: meta.kind, document_id: meta.id, doc_no: meta.doc_no, title: meta.title,
      file_name: prefix + String(meta.file_name || (meta.kind + '.pdf')),
      version: meta.version, invoice_no: meta.invoice_no,
      drive_file_id: meta.drive_file_id, drive_url: meta.drive_url,
      copied_file_id: copyId,
      copied_url: 'https://drive.google.com/file/d/' + copyId + '/view?usp=sharing'
    };
    if (idx >= 0) ho.documents[idx] = entry; else ho.documents.push(entry);
    ho.sync_pending = (ho.sync_pending || []).filter(sp =>
      !(sp.kind === meta.kind && (!isInvoiceKind || sp.invoice_no === meta.invoice_no)));
    if (!Array.isArray(ho.history)) ho.history = [];
    ho.history.push({ at: now, event: 'auto_synced', actor: 'Sigit',
      note: meta.kind + (meta.invoice_no ? ' ' + meta.invoice_no : '') +
        ' v' + meta.version + ' tersinkron ke folder final' });
    ho.history = ho.history.slice(-30);
    return { handover: JSON.parse(JSON.stringify(ho)), synced: true, warning: '' };
  }

  function mockErr(code, msg, extra) {
    return Object.assign({
      ok: false,
      backend_version: C.APP_VERSION,
      error_code: code,
      error: msg
    }, extra || {});
  }

  function buildMockInvoiceTermSuffix(inv) {
    if (!inv || typeof inv !== 'object') return '';
    const explicit = String(inv.term_code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (explicit) return '-' + explicit;
    const firstItem = (Array.isArray(inv.items) && inv.items[0] && inv.items[0].description) ? String(inv.items[0].description) : '';
    const combined = (String(inv.title || '') + ' ' + firstItem).trim();
    if (!combined) return '';
    const pctMatch = combined.match(/(\d{1,3})\s*%/);
    const pct = pctMatch ? Math.min(100, Math.max(1, parseInt(pctMatch[1], 10))) : 0;
    if (/\b(?:dp|down\s*payment|uang\s*muka)\b/i.test(combined)) {
      return pct ? ('-DP' + pct) : '-DP';
    }
    if (/\b(?:pelunasan|settlement|sisa\s*tagihan|final\s*balance)\b/i.test(combined)) {
      return pct ? ('-PL' + pct) : '-PL';
    }
    const termNumMatch = combined.match(/\b(?:termin|tahap|phase|installment)\s*(?:#|ke[- ]?)?(\d{1,2})\b/i);
    if (termNumMatch) {
      return pct ? ('-T' + pct) : ('-T' + termNumMatch[1]);
    }
    if (pct) return '-T' + pct;
    return '';
  }

  function nextMockSeq(list, field, prefixBase) {
    const ym = new Date().toISOString().slice(0, 7).replace('-', '');
    const prefix = prefixBase + '-' + ym + '-';
    let maxN = 0;
    (list || []).forEach(x => {
      const id = String((x && x[field]) || '');
      if (id.indexOf(prefix) === 0) {
        const n = parseInt(id.slice(prefix.length), 10);
        if (!isNaN(n) && n > maxN) maxN = n;
      }
    });
    return prefix + String(maxN + 1).padStart(3, '0');
  }

  function mockNowStr() {
    return new Date().toISOString().replace('T', ' ').slice(0, 19);
  }

  function checkMockLockout(db, key) {
    const rec = db.lockouts[key];
    if (!rec) return null;
    const nowMs = Date.now();
    if (rec.lockedUntil && nowMs < rec.lockedUntil) {
      return Math.max(1, Math.ceil((rec.lockedUntil - nowMs) / 1000));
    }
    if (rec.lockedUntil && nowMs >= rec.lockedUntil) {
      delete db.lockouts[key];
    }
    return null;
  }

  function recordMockFailure(db, key) {
    const nowMs = Date.now();
    const rec = db.lockouts[key] || { fails: 0, firstAt: nowMs, lockedUntil: 0 };
    if (nowMs - rec.firstAt > 15 * 60 * 1000) {
      rec.fails = 0;
      rec.firstAt = nowMs;
    }
    rec.fails += 1;
    if (rec.fails >= 5) {
      rec.lockedUntil = nowMs + 900 * 1000;
      db.lockouts[key] = rec;
      return { locked: true, retry_after_sec: 900, remaining_attempts: 0 };
    }
    db.lockouts[key] = rec;
    return { locked: false, remaining_attempts: Math.max(0, 5 - rec.fails) };
  }

  function clearMockLockout(db, key) {
    if (db.lockouts[key]) delete db.lockouts[key];
  }

  function mockAdminEpoch(db) {
    if (!db.auth || !db.auth.salt || !db.auth.hash) return '';
    return sha256Hex('admin-epoch-v1|' + db.auth.salt + '|' + db.auth.hash).slice(0, 32);
  }

  function mockClientPinVersion(proj) {
    if (!proj || !proj.access_pin_salt || !proj.access_pin_hash) return '';
    return sha256Hex('client-pin-v1|' + proj.project_id + '|' + proj.access_pin_salt + '|' + proj.access_pin_hash).slice(0, 32);
  }

  function mockMagicLinkVer(rec) {
    return rec && rec.hash ? sha256Hex(rec.hash).slice(0, 12) : '';
  }
  function mockMagicLinks(proj) {
    const rec = proj && proj.magic_link_record;
    if (!rec) return [];
    if (Array.isArray(rec.links)) return rec.links.filter(l => l && l.hash);
    return rec.hash ? [rec] : [];
  }
  function mockMagicLinkStatus(proj) {
    const links = mockMagicLinks(proj);
    if (!links.length) {
      return { has_magic_link: false, magic_link_active: false, magic_link_page: '',
        magic_link_created_at_ms: 0, magic_link_expires_at_ms: 0, magic_link_revoked: false,
        magic_link_active_count: 0, magic_link_validity_hours: 0 };
    }
    const active = links.filter(l => !l.revoked_at_ms && l.expires_at_ms > Date.now());
    const shown = active.length ? active[active.length - 1] : links[links.length - 1];
    return {
      has_magic_link: true,
      magic_link_active: active.length > 0,
      magic_link_page: shown.page || '',
      magic_link_created_at_ms: shown.created_at_ms || 0,
      magic_link_expires_at_ms: shown.expires_at_ms || 0,
      magic_link_revoked: active.length === 0 && links.every(l => Boolean(l.revoked_at_ms)),
      magic_link_active_count: active.length,
      magic_link_validity_hours: shown.created_at_ms && shown.expires_at_ms
        ? Math.round((shown.expires_at_ms - shown.created_at_ms) / 360000) / 10 : 0
    };
  }
  function encodeMockInvitePin(pin) {
    const salt = randomHex(16);
    return 'PINV2$' + salt + '$' + hashSecretIterative(String(pin || ''), salt, 2000);
  }

  function mockInvitePinMatches(storedPin, candidatePin) {
    const stored = String(storedPin || '').trim();
    const candidate = String(candidatePin || '').trim();
    if (!stored || !candidate) return false;
    if (stored.indexOf('PINV2$') === 0) {
      const parts = stored.split('$');
      if (parts.length !== 3) return false;
      return constantTimeEqual(hashSecretIterative(candidate, parts[1], 2000), parts[2]);
    }
    return constantTimeEqual(candidate, stored);
  }

  function mockInvitePinVersion(inv) {
    if (!inv || !inv.invite_pin) return '';
    return sha256Hex('invite-pin-v1|' + inv.invite_code + '|' + inv.invite_pin).slice(0, 32);
  }

  function authorizeMockInviteWithLockout(db, payload, inv) {
    if (!inv || !inv.invite_pin) return { ok: true };
    const sess = verifyMockSession(db, 'invite', payload.inviteSessionToken || payload.invite_session_token, true);
    if (sess && sess.rec.invite_code === inv.invite_code &&
        constantTimeEqual(sess.rec.pin_ver || '', mockInvitePinVersion(inv))) {
      return { ok: true };
    }
    const lockKey = 'lock_inv_' + inv.invite_code;
    const waitSec = checkMockLockout(db, lockKey);
    if (waitSec) {
      saveMockDb(db);
      return {
        ok: false,
        err: mockErr('LOCKED', 'Terlalu banyak percobaan PIN undangan gagal. Coba lagi dalam ' + Math.ceil(waitSec / 60) + ' menit.', {
          locked: true, requires_invite_pin: true, retry_after_sec: waitSec
        })
      };
    }
    const candPin = String(payload.invitePin || payload.pin || '').trim();
    if (!candPin) {
      return {
        ok: false,
        err: mockErr('AUTH_EXPIRED', 'Sesi PIN undangan berakhir. Masukkan PIN undangan ulang.', { authExpired: true, requires_invite_pin: true })
      };
    }
    if (!mockInvitePinMatches(inv.invite_pin, candPin)) {
      const failInfo = recordMockFailure(db, lockKey);
      saveMockDb(db);
      if (failInfo.locked) {
        return {
          ok: false,
          err: mockErr('LOCKED', 'Terlalu banyak percobaan PIN undangan salah. Coba lagi nanti.', {
            locked: true, requires_invite_pin: true, retry_after_sec: failInfo.retry_after_sec
          })
        };
      }
      return {
        ok: false,
        err: mockErr('AUTH_EXPIRED', 'PIN undangan tidak sesuai.', {
          authExpired: true, requires_invite_pin: true, pinInvalid: true, remaining_attempts: failInfo.remaining_attempts
        })
      };
    }
    clearMockLockout(db, lockKey);
    return { ok: true };
  }

  function issueMockSession(db, bucket, meta) {
    const token = randomHex(32);
    const hash = sha256Hex(token);
    const nowMs = Date.now();
    const ttlMs = bucket === 'admin' ? 1800 * 1000 : 7200 * 1000;
    const maxMs = bucket === 'admin' ? 14400 * 1000 : 12 * 60 * 60 * 1000;
    if (!db.sessions[bucket]) db.sessions[bucket] = {};
    db.sessions[bucket][hash] = Object.assign({
      createdAt: nowMs,
      created_at_ms: nowMs,
      expiresAt: nowMs + ttlMs,
      absoluteExpiresAt: nowMs + maxMs,
      max_expires_ms: nowMs + maxMs,
      epoch: bucket === 'admin' ? mockAdminEpoch(db) : undefined
    }, meta || {});
    return token;
  }

  function verifyMockSession(db, bucket, token, skipTouch) {
    if (!token) return null;
    const hash = sha256Hex(String(token).trim());
    const rec = db.sessions[bucket] && db.sessions[bucket][hash];
    if (!rec) return null;
    const nowMs = Date.now();
    const maxMs = bucket === 'admin' ? 14400 * 1000 : 12 * 60 * 60 * 1000;
    // Strict: legacy records without cap/epoch/pin_ver are rejected.
    let invalid = !rec.created_at_ms || !rec.max_expires_ms || nowMs >= rec.max_expires_ms ||
      rec.created_at_ms > nowMs || (rec.max_expires_ms - rec.created_at_ms) > maxMs ||
      nowMs > rec.expiresAt;
    if (bucket === 'admin' && (!rec.epoch || !constantTimeEqual(rec.epoch, mockAdminEpoch(db)))) invalid = true;
    if (bucket === 'client') {
      const proj = db.projects[rec.project_id];
      if (!rec.pin_ver || !proj || !constantTimeEqual(rec.pin_ver, mockClientPinVersion(proj))) invalid = true;
      if (!invalid && rec.auth === 'magic') {
        if (!rec.magic_ver || !mockMagicLinks(proj).some(l =>
            !l.revoked_at_ms && constantTimeEqual(rec.magic_ver, mockMagicLinkVer(l)))) invalid = true;
      }
    }
    if (bucket === 'invite' && !rec.pin_ver) invalid = true;
    if (invalid) {
      delete db.sessions[bucket][hash];
      return null;
    }
    if (!skipTouch) {
      const ttlMs = bucket === 'admin' ? 1800 * 1000 : 7200 * 1000;
      rec.expiresAt = Math.min(rec.max_expires_ms, nowMs + ttlMs);
    }
    return { hash, rec };
  }

  function parseBankObj(raw) {
    if (raw && typeof raw === 'object') return raw;
    try { return JSON.parse(raw || '{}'); } catch (e) { return {}; }
  }

  function sanitizeMockClientAssets(assets) {
    return (assets || []).map(a => ({
      asset_id: a.asset_id,
      project_id: a.project_id,
      category: a.category,
      file_name: a.file_name,
      mime_type: a.mime_type,
      uploaded_by: a.uploaded_by,
      uploaded_at: a.uploaded_at
    }));
  }

  function sanitizeMockPortalInvoices(invoices) {
    return (invoices || []).filter(inv => inv.status !== 'DRAFT').map(inv => ({
      invoice_no: inv.invoice_no,
      project_id: inv.project_id,
      title: inv.title,
      issue_date: inv.issue_date,
      due_date: inv.due_date,
      items: inv.items,
      subtotal: inv.subtotal,
      discount: inv.discount,
      tax_pct: inv.tax_pct,
      grand_total: inv.grand_total,
      payment_info: inv.payment_info,
      status: inv.status,
      has_payment_proof: Boolean(inv.payment_proof_url || inv.payment_proof_name),
      payment_proof_name: inv.payment_proof_name || '',
      client_note: inv.client_note || '',
      admin_note: inv.admin_note || '',
      paid_at: inv.paid_at || '',
      created_at: inv.created_at,
      updated_at: inv.updated_at
    }));
  }

  function sanitizeMockLatestStates(statesMap) {
    const out = {};
    Object.keys(statesMap || {}).forEach(pk => {
      const st = statesMap[pk];
      const p = Object.assign({}, st.payload || {});
      if (p.signatureDataUrl && !String(p.signatureDataUrl).startsWith('data:image/')) {
        delete p.signatureDataUrl;
        p.signatureStoredInDrive = true;
        p.signatureUpdatedAt = p.signatureUpdatedAt || st.updated_at;
      }
      out[pk] = Object.assign({}, st, { payload: p });
    });
    return out;
  }

  function resolveMockWaTemplates(saved) {
    return (U && typeof U.resolveWaTemplates === 'function')
      ? U.resolveWaTemplates(saved)
      : (C.WA_TEMPLATES_DEFAULT || {});
  }
  function mockClientWaTemplates(settings) {
    const all = resolveMockWaTemplates(settings && settings.WA_TEMPLATES_JSON);
    const out = {};
    Object.keys(all).forEach(k => { if (k.startsWith('client_')) out[k] = all[k]; });
    return out;
  }

  function resolveMockWaGreetingNames(settings) {
    const src = settings || {};
    const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    return {
      id: clean(src.WA_GREETING_NAME_ID) || 'Bapak/Ibu',
      en: clean(src.WA_GREETING_NAME_EN) || 'Mr/Mrs'
    };
  }

  function resolveMockCommercial(com, settings) {
    const out = Object.assign({}, com || {});
    const s = settings || {};
    const studioWa = String(s.AGENCY_WHATSAPP || '').trim();
    const studioName = String(s.AGENCY_NAME || C.DEFAULT_AGENCY_NAME || '').trim();
    const curWa = String(out.developer_contact || '').trim();
    if ((!curWa || (studioWa && studioWa !== '6281234567890' && curWa === '6281234567890')) && studioWa) {
      out.developer_contact = studioWa;
    }
    if (!String(out.developer_name || '').trim() && studioName) {
      out.developer_name = studioName;
    }
    return out;
  }

  function resolveMockPrimaryEmail(settings) {
    const raw = String((settings && settings.ADMIN_EMAIL) || '').trim();
    if (!raw) return '';
    return raw.split(/[,;]+/)[0].trim();
  }

  function isMockProposalAgreedForWa(db, proj) {
    if (!proj || typeof proj !== 'object') return false;
    const rev = proj.review_status || {};
    const propRevStatus = rev.proposal ? String(rev.proposal.status || '').trim().toUpperCase() : '';
    if (propRevStatus === 'APPROVED') return true;
    const st = db && db.latestStates ? db.latestStates[proj.project_id + '__proposal'] : null;
    if (st && String(st.mode || '').toUpperCase() === 'SUBMIT' && propRevStatus !== 'REVISION_NEEDED') {
      const p = st.payload || {};
      if (p.agreed !== false) return true;
    }
    return false;
  }

  function isMockProposalFinalized(db, proj) {
    if (!proj || typeof proj !== 'object') return false;
    const rev = proj.review_status || {};
    const propRevStatus = rev.proposal ? String(rev.proposal.status || '').trim().toUpperCase() : '';
    if (propRevStatus === 'APPROVED') return true;
    if (propRevStatus === 'REVISION_NEEDED') return false;
    const st = db && db.latestStates ? db.latestStates[proj.project_id + '__proposal'] : null;
    return Boolean(st && String(st.mode || '').toUpperCase() === 'SUBMIT');
  }

  function inferMockCustomStageType(st) {
    if (!st || typeof st !== 'object') return 'info';
    const explicit = String(st.stage_type || '').trim().toLowerCase();
    if (explicit === 'invoice' || explicit === 'info') return explicit;
    return /\b(tagihan|invoice|pembayaran|pelunasan|termin|billing|payment)\b/i.test(String(st.title || '')) ? 'invoice' : 'info';
  }

  function hasMockActiveInvoiceStage(proj) {
    if (!proj || typeof proj !== 'object') return false;
    if (proj.active_pages && proj.active_pages.invoice === true) return true;
    const customList = (proj.project_config && Array.isArray(proj.project_config.custom_stages)) ? proj.project_config.custom_stages : [];
    return customList.some(st => st && st.active !== false && inferMockCustomStageType(st) === 'invoice');
  }

  function extractMockSubmittedBrand(db, projectId) {
    const ls = (db && db.latestStates) || {};
    const dataRec = ls[projectId + '__data'];
    const dataPayload = dataRec && dataRec.payload;
    if (dataPayload && typeof dataPayload === 'object') {
      const f = dataPayload.fields && typeof dataPayload.fields === 'object' ? dataPayload.fields : {};
      const b = String(f.BRAND_NAME || dataPayload.BRAND_NAME || '').trim().slice(0, 120);
      if (b) return { name: b, source: 'data' };
    }
    const propRec = ls[projectId + '__proposal'];
    const propPayload = propRec && propRec.payload;
    if (propPayload && typeof propPayload === 'object') {
      const comp = String(propPayload.company || '').trim().slice(0, 120);
      if (comp) return { name: comp, source: 'proposal' };
    }
    return { name: '', source: '' };
  }

  function computeMockBrandAudit(proj, db) {
    const norm = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const cfg = (proj && proj.project_config) || {};
    const explicitBrand = String(cfg.brand_name || '').trim().slice(0, 120);
    const clarifiedFor = String(cfg.brand_clarified_for || '').trim().slice(0, 120);
    const subInfo = extractMockSubmittedBrand(db, proj && proj.project_id);
    const submittedName = subInfo.name;
    const clientNorm = norm(proj && proj.client_name);
    const subNorm = norm(submittedName);
    const mismatch = Boolean(
      subNorm &&
      subNorm !== clientNorm &&
      subNorm !== norm(explicitBrand) &&
      subNorm !== norm(clarifiedFor)
    );
    return {
      brand_name: explicitBrand,
      submitted_brand_name: submittedName,
      submitted_brand_source: submittedName ? subInfo.source : '',
      brand_mismatch: mismatch,
      slug_aliases: Array.isArray(cfg.slug_aliases) ? cfg.slug_aliases.slice() : []
    };
  }

  function mockClientNumbers(settings) {
    return (U && typeof U.clientNumbers === 'function')
      ? U.clientNumbers(settings || {})
      : Object.assign({}, C.DEFAULT_CLIENT_NUMBERS || {});
  }

  // Fase 3 paritas mock: gerbang tahap dihitung dari data mock yang
  // sama dengan evaluator UI/backend, tidak disimpan.
  function mockStageGates(db, proj) {
    const latestStates = {};
    Object.keys(db.latestStates || {}).forEach(k => {
      if (k.startsWith(proj.project_id + '__')) {
        latestStates[k.slice(proj.project_id.length + 2)] = db.latestStates[k];
      }
    });
    return U.evaluateStageGates({
      project: proj,
      invoices: (db.invoices || []).filter(x => x.project_id === proj.project_id),
      submissions: db.submissions || [],
      latestStates,
      proposalFinalized: isMockProposalFinalized(db, proj)
    });
  }
  function mockStageGateError(missing, lockType) {
    const lockLabel = lockType === 'hard_full'
      ? 'Kunci keras penuh (haram diterobos)'
      : lockType === 'hard_partial'
        ? 'Kunci keras sebagian (go-live domain resmi sebelum pelunasan; staging tetap boleh)'
        : lockType === 'soft_dp'
          ? 'Kunci lunak DP (boleh diterobos hanya dengan alasan tercatat)'
          : 'Tahap terkunci';
    return mockErr('STAGE_GATE_LOCKED',
      lockLabel + '. Kurang: ' + missing.map(m =>
        (m.stage_title ? m.stage_title + ': ' : '') + (m.label_id || m.code)).join('; ') + '.',
      { lock_type: lockType, missing });
  }

  /* Fase 5 mock paritas backend r133: bahasa per proyek, holiday,
     log notifikasi developer (email developer + popup/badge, tanpa
     WA otomatis; mock tidak mengirim email sungguhan), rangkuman
     pagi/sore, renewal. */
  function mockHolidayState(db) {
    let raw = {};
    try { raw = JSON.parse((db.settings && db.settings.HOLIDAY_MODE_JSON) || '{}'); } catch (e) { raw = {}; }
    return U.holidayModeState(raw);
  }
  function mockNotifications(db) {
    let list = [];
    try { list = JSON.parse((db.settings && db.settings.DEVELOPER_NOTIFICATIONS_JSON) || '[]'); } catch (e) { list = []; }
    return Array.isArray(list) ? list.filter(e => e && e.id && e.type).slice(-100) : [];
  }
  function mockRecordNotification(db, type, proj, extra) {
    const ev = Object.assign(
      U.notificationEventModel(type, proj || {}, extra || {}),
      { id: 'NTF-' + randomHex(6).toUpperCase(), at: mockNowStr(),
        read_at: '', ack_by: '' });
    const holiday = mockHolidayState(db);
    ev.held = Boolean(holiday.active && !holiday.urgent_immediate);
    ev.delivery = 'developer_email_and_in_app';
    ev.email_status = (extra && extra.email_status) || 'MOCK_NO_EMAIL';
    const list = mockNotifications(db);
    list.push(ev);
    db.settings.DEVELOPER_NOTIFICATIONS_JSON = JSON.stringify(list.slice(-100));
    return ev;
  }
  function mockNotificationSummary(db, period, morningFingerprint) {
    const projects = Object.keys(db.projects || {}).map(k => db.projects[k]);
    const queue = [];
    projects.forEach(proj => {
      const review = proj.review_status || {};
      Object.keys(review).forEach(page => {
        if (review[page] && review[page].status === 'PENDING_REVIEW') {
          queue.push({ code: 'review_pending', project_id: proj.project_id,
            kind: page, since: review[page].reviewed_at || proj.updated_at || '' });
        }
      });
    });
    (db.invoices || []).forEach(inv => {
      if (inv && String(inv.status || '').toUpperCase() === 'VERIFYING') {
        queue.push({ code: 'payment_proof_review', project_id: inv.project_id,
          invoice_no: inv.invoice_no, since: inv.updated_at || inv.created_at || '' });
      }
    });
    const summary = U.evaluateNotificationSummary({
      period, queue, renewal: U.evaluateRenewalReminders(projects),
      events: mockNotifications(db).filter(e => !e.read_at),
      holiday: mockHolidayState(db), morningFingerprint: morningFingerprint || ''
    });
    summary.queue = queue;
    summary.renewal = U.evaluateRenewalReminders(projects);
    summary.holiday = mockHolidayState(db);
    summary.delivery = 'developer_email_and_in_app';
    return summary;
  }

  function buildMockPortalPayload(db, origProj, requestedPage, isPreview) {
    const proj = Object.assign({}, origProj, {
      active_pages: Object.assign({}, origProj.active_pages || {}),
      project_config: origProj.project_config ? JSON.parse(JSON.stringify(origProj.project_config)) : origProj.project_config,
      milestones: origProj.milestones ? JSON.parse(JSON.stringify(origProj.milestones)) : origProj.milestones
    });
    const projInvoicesAll = (db.invoices || []).filter(i => i.project_id === proj.project_id);
    reconcileMockMissingInvoices(proj, projInvoicesAll);

    const rawStates = {};
    Object.keys(proj.active_pages || {}).forEach(pk => {
      if (proj.active_pages[pk] && db.latestStates[proj.project_id + '__' + pk]) {
        rawStates[pk] = db.latestStates[proj.project_id + '__' + pk];
      }
    });
    const reqPg = String(requestedPage || '').trim().toLowerCase();
    const pageLocked = Boolean(reqPg && VALID_PAGES.indexOf(reqPg) !== -1 && proj.active_pages[reqPg] !== true);
    const projInvoices = (db.invoices || []).filter(inv => inv.project_id === proj.project_id);
    const projAssets = (db.assets || []).filter(a => a.project_id === proj.project_id);
    const resolvedCom = resolveMockCommercial(proj.commercial, db.settings);
    const reqKey = String(proj.source_request_id || '').trim().toUpperCase();
    const srcLead = reqKey ? (db.leads || []).find(l => String(l.request_id || '').trim().toUpperCase() === reqKey) : null;
    const resolvedClientWa = String(proj.client_wa || resolvedCom.client_wa || (srcLead && srcLead.client_wa) || '').trim();
    if (resolvedClientWa && !resolvedCom.client_wa) resolvedCom.client_wa = resolvedClientWa;

    const canRevealStudioWa = isMockProposalAgreedForWa(db, proj);
    if (!canRevealStudioWa) {
      resolvedCom.developer_contact = '';
    }
    const brandAudit = computeMockBrandAudit(proj, db);

    let clientProjectConfig = (proj.project_config && !isPreview && Array.isArray(proj.project_config.generated_documents))
      ? (() => {
          const cloneCfg = JSON.parse(JSON.stringify(proj.project_config));
          const latestByKey = {};
          cloneCfg.generated_documents.forEach(d => {
            if (!d || typeof d !== 'object') return;
            const k = String(d.kind || '') + '|' + String(d.invoice_no || d.doc_no || '');
            if (!latestByKey[k] || (Number(d.version) || 0) >= (Number(latestByKey[k].version) || 0)) {
              latestByKey[k] = d;
            }
          });
          cloneCfg.generated_documents = Object.keys(latestByKey).map(k => {
            const d = latestByKey[k];
            const isPriv = d.sharing === 'private';
            return {
              id: d.id,
              kind: d.kind,
              doc_no: d.doc_no,
              title: d.title,
              file_name: d.file_name,
              drive_url: isPriv ? '' : U.sanitizeHttpUrl(d.drive_url || '', false),
              folder_name: d.folder_name,
              version: d.version,
              sharing: d.sharing,
              generated_at: d.generated_at,
              generated_by: d.generated_by,
              invoice_no: d.invoice_no,
              project_name: d.project_name,
              status_label: d.status_label,
              status_label_en: d.status_label_en
            };
          });
          if (cloneCfg.document_handover && cloneCfg.document_handover.sharing === 'private') {
            cloneCfg.document_handover = Object.assign({}, cloneCfg.document_handover, {
              folder_url: '',
              documents: (cloneCfg.document_handover.documents || []).map(d =>
                Object.assign({}, d, { drive_url: '', copied_url: '' }))
            });
          }
          return cloneCfg;
        })()
      : proj.project_config;
    if (!isPreview && clientProjectConfig) {
      // Catatan developer fase 1 tidak pernah terlihat klien (paritas backend).
      if (clientProjectConfig === proj.project_config) {
        clientProjectConfig = JSON.parse(JSON.stringify(clientProjectConfig));
      }
      delete clientProjectConfig.decision_log;
      delete clientProjectConfig.dev_view_events;
      delete clientProjectConfig.gate_overrides;
      delete clientProjectConfig.stage_history;
      delete clientProjectConfig.renewal_na;
      delete clientProjectConfig.renewal_ack;
      delete clientProjectConfig.project_language_by;
      delete clientProjectConfig.project_language_at;
    }

    return {
      ok: true,
      backend_version: C.APP_VERSION,
      backend_rev: '2026-12-16-r103',
      sync_version: getMockSyncVersion(db, proj.project_id),
      preview: Boolean(isPreview),
      page_locked: pageLocked,
      requested_page: reqPg,
      agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
      agency_tagline: db.settings.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE,
      document_about_id: db.settings.DOCUMENT_ABOUT_ID || '',
      document_about_en: db.settings.DOCUMENT_ABOUT_EN || '',
      document_number_prefix: db.settings.DOCUMENT_NUMBER_PREFIX || 'SA',
      payment_safety_id: db.settings.PAYMENT_SAFETY_ID || '',
      payment_safety_en: db.settings.PAYMENT_SAFETY_EN || '',
      agency_email: resolveMockPrimaryEmail(db.settings),
      agency_whatsapp: canRevealStudioWa ? (db.settings.AGENCY_WHATSAPP || '') : '',
      proposal_agreed_for_contact: canRevealStudioWa,
      proposal_finalized: isMockProposalFinalized(db, proj),
      project_language: U.projectLanguageOf(proj),
      holiday_mode: (() => { const h = mockHolidayState(db); return { active: h.active, until: h.until, notice_id: h.notice_id, notice_en: h.notice_en }; })(),
      project_id: proj.project_id,
      source_request_id: proj.source_request_id || '',
      blueprint_id: proj.blueprint_id,
      client_name: proj.client_name,
      brand_name: brandAudit.brand_name,
      submitted_brand_name: brandAudit.submitted_brand_name,
      submitted_brand_source: brandAudit.submitted_brand_source,
      brand_mismatch: brandAudit.brand_mismatch,
      slug_aliases: brandAudit.slug_aliases,
      client_email: proj.client_email,
      client_wa: resolvedClientWa,
      has_access_pin: true,
      is_portal_active: Boolean(proj.is_portal_active),
      is_archived: Boolean(proj.project_config && proj.project_config.is_archived),
      archived_at: (proj.project_config && proj.project_config.archived_at) || '',
      margin_notes: (proj.project_config && Array.isArray(proj.project_config.margin_notes)) ? proj.project_config.margin_notes : [],
      active_pages: proj.active_pages,
      commercial: resolvedCom,
      project_config: clientProjectConfig,
      milestones: proj.milestones,
      review_status: proj.review_status || {},
      latest_states: sanitizeMockLatestStates(rawStates),
      assets: sanitizeMockClientAssets(projAssets),
      invoices: hasMockActiveInvoiceStage(proj) ? sanitizeMockPortalInvoices(projInvoices) : [],
      developer_bank: parseBankObj(db.settings.DEVELOPER_BANK_JSON),
      max_upload_mb: Math.max(1, Math.min(15, Number(db.settings.MAX_UPLOAD_MB || 15) || 15)),
      client_numbers: mockClientNumbers(db.settings),
      wa_templates: mockClientWaTemplates(db.settings),
      wa_greeting_names: resolveMockWaGreetingNames(db.settings),
      updated_at: proj.updated_at || ''
    };
  }

  function renumberMockMilestones(phases) {
    if (!Array.isArray(phases) || !phases.length) return;
    const hasZero = phases.some(x => /^\s*(?:tahap|fase|stage|phase|langkah|step)?\s*0(?:\b|$)/i.test(String((x && x.phase) || '')));
    const baseNum = hasZero ? 0 : 1;
    phases.forEach((ph, i) => {
      if (!ph || typeof ph !== 'object') return;
      const raw = String(ph.phase || '').trim();
      const num = baseNum + i;
      const prefixNum = raw.match(/^(Tahap|Fase|Stage|Phase|Langkah|Step)\s+\d+(.*)$/i);
      if (prefixNum) {
        ph.phase = prefixNum[1] + ' ' + num + (prefixNum[2] || '');
      } else if (/^Fase\b/i.test(raw)) {
        ph.phase = 'Fase ' + num;
      } else {
        ph.phase = 'Tahap ' + num;
      }
    });
  }

  function deriveMockInvoiceStageMeta(inv, termCodeInput) {
    const no = String((inv && inv.invoice_no) || '').trim().toUpperCase();
    const title = String((inv && inv.title) || '').trim();
    const low = title.toLowerCase();
    let code = String(termCodeInput || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) {
      const mNo = no.match(/-([A-Z]{1,3}\d{0,3})$/);
      if (mNo) code = mNo[1];
    }
    const isDp = /^DP\d*$/.test(code) || /\b(dp|uang muka|down payment)\b/.test(low);
    const isPelunasan = /^PL\d*$/.test(code) || /(pelunasan|sisa tagihan|final settlement|final balance|lunas)/.test(low);
    const isProgres = (/^T\d+$/.test(code) && code !== 'T100') || /(progres|progress|tahap\s*\d|termin\s*[2-9])/.test(low);
    let badge = '';
    const dpMatch = code.match(/^DP(\d+)$/);
    const plMatch = code.match(/^PL(\d+)$/);
    const tMatch = code.match(/^T(\d+)$/);
    if (dpMatch) badge = 'DP ' + dpMatch[1] + '%';
    else if (code === 'DP' || isDp) badge = 'DP';
    else if (plMatch) badge = 'Pelunasan ' + plMatch[1] + '%';
    else if (code === 'PL' || isPelunasan) badge = 'Pelunasan';
    else if (code === 'T100') badge = 'Penuh 100%';
    else if (tMatch) badge = 'Termin ' + tMatch[1] + '%';
    else if (isProgres) badge = 'Termin Progres';
    else if (no) badge = no;
    return { isDp, isPelunasan, isProgres, badge };
  }

  function buildMockCustomInvoiceStageKey(invNo) {
    const norm = String(invNo || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!norm) return '';
    return ('custom_inv_' + norm).slice(0, 64);
  }

  function syncMockInvoiceToMilestones(project, invRecord, opts) {
    if (!project || !invRecord || !invRecord.invoice_no) return null;
    const o = opts || {};
    const invNo = String(invRecord.invoice_no).trim().toUpperCase();
    const st = String(invRecord.status || 'UNPAID').trim().toUpperCase();
    const targetStatus = st === 'PAID'
      ? 'DONE'
      : ((st === 'UNPAID' || st === 'OVERDUE' || st === 'VERIFYING') ? 'IN_PROGRESS' : 'PENDING');
    const shouldEnable = (st !== 'DRAFT' && st !== 'VOID');

    if (!project.milestones || !Array.isArray(project.milestones.phases) || !project.milestones.phases.length) {
      project.milestones = { urls: { design: '', staging: '', live: '', admin: '' }, phases: JSON.parse(JSON.stringify(C.DEFAULT_MILESTONES_SEED || [])) };
    }
    const phases = project.milestones.phases;
    const msDef = phases.length <= 8
      ? ['kickoff', 'proposal', 'data', '', 'revisi', 'uat', 'golive', 'bast']
      : ['kickoff', 'proposal', 'invoice', 'data', '', 'revisi', 'uat', 'golive', 'bast'];
    const getKey = (ph, i) => String((ph && ph.page_key !== undefined) ? (ph.page_key || '') : (msDef[i] || '')).trim().toLowerCase();

    project.project_config = project.project_config || {};
    const customStages = Array.isArray(project.project_config.custom_stages)
      ? project.project_config.custom_stages.map(c => Object.assign({}, c))
      : [];
    let pageOrder = Array.isArray(project.project_config.page_order) && project.project_config.page_order.length
      ? project.project_config.page_order.map(k => String(k || '').trim().toLowerCase()).filter(Boolean)
      : ['kickoff', 'proposal', 'invoice', 'data', 'revisi', 'uat', 'golive', 'bast'];
    customStages.forEach(c => {
      if (c && c.key && pageOrder.indexOf(c.key) === -1) pageOrder.push(c.key);
    });

    let targetIdx = phases.findIndex(ph => ph && String(ph.invoice_no || '').trim().toUpperCase() === invNo);
    if (targetIdx === -1) {
      const matchCustom = customStages.find(c => c && String(c.invoice_no || '').trim().toUpperCase() === invNo);
      if (matchCustom) {
        targetIdx = phases.findIndex((ph, i) => getKey(ph, i) === matchCustom.key);
      }
    }
    let claimedPlaceholder = false;
    if (targetIdx === -1 && st !== 'VOID') {
      targetIdx = phases.findIndex((ph, i) => getKey(ph, i) === 'invoice' && !String((ph && ph.invoice_no) || '').trim());
      if (targetIdx === -1) {
        const unclaimedCustom = customStages.find(c => c && !String(c.invoice_no || '').trim() && inferMockCustomStageType(c) === 'invoice');
        if (unclaimedCustom) {
          targetIdx = phases.findIndex((ph, i) => getKey(ph, i) === unclaimedCustom.key);
        }
      }
      if (targetIdx !== -1) claimedPlaceholder = true;
    }

    const meta = deriveMockInvoiceStageMeta(invRecord, o.term_code);
    const amtText = Number(invRecord.grand_total) > 0 ? (' (' + U.formatIdr(invRecord.grand_total, { forceIdr: true }) + ')') : '';
    const cleanTitle = String(invRecord.title || ('Tagihan ' + invNo)).trim().slice(0, 120);
    const cleanDesc = 'Tagihan resmi ' + invNo + amtText + '.';
    let assignedPageKey = '';

    if (targetIdx !== -1) {
      const ph = phases[targetIdx];
      assignedPageKey = getKey(ph, targetIdx) || 'invoice';
      ph.page_key = assignedPageKey;
      ph.invoice_no = invNo;
      ph.title = cleanTitle;
      if (meta.badge) ph.termin_badge = meta.badge;
      if (invRecord.due_date) ph.target_date = invRecord.due_date;
      if (claimedPlaceholder || !ph.notes || /^Tagihan resmi INV-/i.test(String(ph.notes))) {
        ph.notes = cleanDesc;
      }
      ph.status = targetStatus;
      if (!o.preserveExistingEnabled || ph.enabled === undefined) {
        ph.enabled = shouldEnable;
      }
      if (assignedPageKey.startsWith('custom_')) {
        const cIdx = customStages.findIndex(c => c && c.key === assignedPageKey);
        if (cIdx !== -1) {
          customStages[cIdx].title = cleanTitle;
          customStages[cIdx].desc = cleanDesc;
          customStages[cIdx].stage_type = 'invoice';
          customStages[cIdx].invoice_no = invNo;
          customStages[cIdx].active = ph.enabled !== false;
          customStages[cIdx].done = (st === 'PAID');
        }
      }
    } else if (st !== 'VOID') {
      let insertAt = phases.length;
      let anchorKey = '';
      let insertBeforeAnchor = false;
      if (meta.isPelunasan) {
        const goIdx = phases.findIndex((p, i) => getKey(p, i) === 'golive');
        const bastIdx = phases.findIndex((p, i) => getKey(p, i) === 'bast');
        if (goIdx !== -1) { insertAt = goIdx; anchorKey = 'golive'; insertBeforeAnchor = true; }
        else if (bastIdx !== -1) { insertAt = bastIdx; anchorKey = 'bast'; insertBeforeAnchor = true; }
      } else if (meta.isProgres) {
        const revIdx = phases.findIndex((p, i) => getKey(p, i) === 'revisi');
        const uatIdx = phases.findIndex((p, i) => getKey(p, i) === 'uat');
        if (revIdx !== -1) { insertAt = revIdx; anchorKey = 'revisi'; insertBeforeAnchor = true; }
        else if (uatIdx !== -1) { insertAt = uatIdx; anchorKey = 'uat'; insertBeforeAnchor = true; }
      } else {
        let lastInvIdx = -1;
        let lastInvKey = '';
        phases.forEach((p, i) => {
          const pk = getKey(p, i);
          if (pk === 'invoice' || pk.startsWith('custom_inv_')) {
            lastInvIdx = i;
            lastInvKey = pk;
          }
        });
        if (lastInvIdx !== -1) {
          insertAt = lastInvIdx + 1;
          anchorKey = lastInvKey;
          insertBeforeAnchor = false;
        } else {
          const propIdx = phases.findIndex((p, i) => getKey(p, i) === 'proposal');
          if (propIdx !== -1) { insertAt = propIdx + 1; anchorKey = 'proposal'; insertBeforeAnchor = false; }
        }
      }

      let stageKey = buildMockCustomInvoiceStageKey(invNo);
      if (!stageKey || customStages.some(c => c && c.key === stageKey)) {
        stageKey = 'custom_inv_' + (customStages.length + 1) + '_' + Date.now().toString(36);
      }
      assignedPageKey = stageKey;

      phases.splice(insertAt, 0, {
        phase: 'Tahap ' + (insertAt + 1),
        title: cleanTitle,
        status: targetStatus,
        termin_badge: meta.badge || invNo,
        target_date: invRecord.due_date || '',
        notes: cleanDesc,
        page_key: stageKey,
        invoice_no: invNo,
        enabled: shouldEnable
      });
      targetIdx = insertAt;

      customStages.push({
        key: stageKey,
        title: cleanTitle,
        desc: cleanDesc,
        stage_type: 'invoice',
        invoice_no: invNo,
        active: shouldEnable,
        done: (st === 'PAID')
      });
      if (pageOrder.indexOf(stageKey) === -1) {
        const aIdx = anchorKey ? pageOrder.indexOf(anchorKey) : -1;
        if (aIdx !== -1) pageOrder.splice(insertBeforeAnchor ? aIdx : aIdx + 1, 0, stageKey);
        else pageOrder.push(stageKey);
      }
    }

    if (st === 'PAID' && targetIdx !== -1) {
      phases[targetIdx].status = 'DONE';
      for (let j = targetIdx + 1; j < phases.length; j++) {
        if (!phases[j] || phases[j].enabled === false) continue;
        if (phases[j].status === 'PENDING') phases[j].status = 'IN_PROGRESS';
        break;
      }
    }

    renumberMockMilestones(phases);
    if (Array.isArray(project.project_config.dismissed_invoice_stages) && project.project_config.dismissed_invoice_stages.indexOf(invNo) !== -1) {
      project.project_config.dismissed_invoice_stages = project.project_config.dismissed_invoice_stages.filter(k => k !== invNo);
    }
    project.project_config.custom_stages = customStages;
    project.project_config.page_order = pageOrder;
    if (assignedPageKey === 'invoice' && shouldEnable) {
      project.active_pages = Object.assign({}, project.active_pages || {}, { invoice: true });
    }
    return project.milestones;
  }

  function reconcileMockMissingInvoices(project, projInvoices, opts) {
    if (!project || !Array.isArray(projInvoices) || !projInvoices.length) return false;
    const o = opts || {};
    const basePhases = (project.milestones && Array.isArray(project.milestones.phases)) ? project.milestones.phases : [];
    const supportsInvoiceSync = basePhases.length >= 9 || basePhases.some(ph => {
      const pk = String((ph && ph.page_key) || '').trim().toLowerCase();
      return pk === 'invoice' || pk.startsWith('custom_inv_');
    });
    if (!supportsInvoiceSync) return false;

    const dismissedSet = new Set(
      (project.project_config && Array.isArray(project.project_config.dismissed_invoice_stages))
        ? project.project_config.dismissed_invoice_stages.map(k => String(k || '').trim().toUpperCase()).filter(Boolean)
        : []
    );
    const excludeNo = String(o.excludeInvNo || '').trim().toUpperCase();
    const candidates = projInvoices.filter(inv => {
      if (!inv || !inv.invoice_no) return false;
      const no = String(inv.invoice_no).trim().toUpperCase();
      const st = String(inv.status || 'UNPAID').trim().toUpperCase();
      if (st === 'VOID' || st === 'DRAFT') return false;
      if (excludeNo && no === excludeNo) return false;
      if (dismissedSet.has(no)) return false;
      return true;
    }).slice().sort((a, b) => {
      const ca = String(a.created_at || '');
      const cb = String(b.created_at || '');
      if (ca !== cb) return ca < cb ? -1 : 1;
      return String(a.invoice_no || '').localeCompare(String(b.invoice_no || ''));
    });

    let changed = false;
    candidates.forEach(inv => {
      const no = String(inv.invoice_no).trim().toUpperCase();
      const curPhases = (project.milestones && Array.isArray(project.milestones.phases)) ? project.milestones.phases : [];
      const curCustom = (project.project_config && Array.isArray(project.project_config.custom_stages)) ? project.project_config.custom_stages : [];
      const hasStage = curPhases.some(ph => ph && String(ph.invoice_no || '').trim().toUpperCase() === no) ||
        curCustom.some(c => c && String(c.invoice_no || '').trim().toUpperCase() === no);
      if (!hasStage) {
        syncMockInvoiceToMilestones(project, inv, { preserveExistingEnabled: false });
        changed = true;
      }
    });
    return changed;
  }

  function removeMockInvoiceFromMilestones(project, invNo) {
    if (!project || !project.milestones || !Array.isArray(project.milestones.phases) || !invNo) return;
    const targetNo = String(invNo).trim().toUpperCase();
    const phases = project.milestones.phases;
    const idx = phases.findIndex(ph => ph && String(ph.invoice_no || '').trim().toUpperCase() === targetNo);
    if (idx === -1) return;
    const msDef = phases.length <= 8
      ? ['kickoff', 'proposal', 'data', '', 'revisi', 'uat', 'golive', 'bast']
      : ['kickoff', 'proposal', 'invoice', 'data', '', 'revisi', 'uat', 'golive', 'bast'];
    const remKey = String((phases[idx].page_key !== undefined) ? (phases[idx].page_key || '') : (msDef[idx] || '')).trim().toLowerCase();

    if (remKey && remKey.startsWith('custom_')) {
      phases.splice(idx, 1);
      renumberMockMilestones(phases);
      if (project.project_config && Array.isArray(project.project_config.custom_stages)) {
        project.project_config.custom_stages = project.project_config.custom_stages.filter(c => c && c.key !== remKey);
      }
      if (project.project_config && Array.isArray(project.project_config.page_order)) {
        project.project_config.page_order = project.project_config.page_order.filter(k => k !== remKey);
      }
    } else {
      const hasOtherCustomInvoice = phases.some((ph, i) => {
        if (i === idx || !ph) return false;
        const pk = String(ph.page_key || '').trim().toLowerCase();
        return (pk.startsWith('custom_inv_') || (pk === 'invoice' && Boolean(ph.invoice_no)));
      });
      phases[idx] = {
        phase: phases[idx].phase || 'Tahap 2',
        title: 'Tagihan & Pembayaran (DP / Termin)',
        status: 'PENDING',
        termin_badge: 'DP 50%',
        target_date: '',
        notes: 'Pembayaran uang muka (DP) dan termin tagihan proyek sesuai kesepakatan.',
        page_key: 'invoice',
        enabled: !hasOtherCustomInvoice && phases[idx].enabled !== false
      };
      if (hasOtherCustomInvoice && project.active_pages) {
        project.active_pages.invoice = false;
      }
    }
  }

  function sanitizeMockFileName(rawName, mimeType) {
    const extMap = {
      'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif',
      'application/pdf': 'pdf', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
      'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a',
      'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
      'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
      'application/zip': 'zip', 'text/csv': 'csv', 'text/plain': 'txt'
    };
    const m = String(rawName || '').trim().match(/\.([A-Za-z0-9]{1,8})$/);
    const origExt = m ? m[1].toLowerCase() : '';
    const expectedExt = extMap[mimeType] || origExt || 'bin';
    let base = String(rawName || 'lampiran').replace(/^.*[\\/]/, '').replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').replace(/\.+/g, '.').trim();
    base = base.replace(/\.[a-z0-9]+$/i, '').replace(/^[._]+/, '').slice(0, 64) || 'lampiran';
    return base + '.' + expectedExt;
  }

  function reconcileMockLatestStateFromSubmissions(db, proj, pageKey) {
    const latestSub = (db.submissions || []).find(s => s.project_id === proj.project_id && s.page_key === pageKey);
    const stKey = proj.project_id + '__' + pageKey;
    if (latestSub) {
      let parsedPayload = {};
      try { parsedPayload = JSON.parse(latestSub.payload_json || '{}'); } catch (e) { }
      db.latestStates[stKey] = {
        mode: latestSub.mode || 'SUBMIT',
        payload: parsedPayload,
        updated_at: latestSub.submitted_at,
        review_status: latestSub.review_status || 'PENDING_REVIEW',
        review_note: latestSub.review_note || '',
        reviewed_at: latestSub.reviewed_at || ''
      };
      if (!proj.review_status) proj.review_status = {};
      proj.review_status[pageKey] = {
        status: latestSub.review_status || (latestSub.mode === 'SUBMIT' ? 'PENDING_REVIEW' : 'DRAFT'),
        note: latestSub.review_note || '',
        reviewed_at: latestSub.reviewed_at || ''
      };
      return db.latestStates[stKey];
    }
    delete db.latestStates[stKey];
    if (proj.review_status && proj.review_status[pageKey]) {
      delete proj.review_status[pageKey];
    }
    return null;
  }

  function resolveMockAssetCaller(db, payload) {
    let proj = null;
    let isAdminCaller = false;
    if (payload.adminToken) {
      const admSess = verifyMockSession(db, 'admin', payload.adminToken);
      if (!admSess) return { ok: false, err: mockErr('AUTH_EXPIRED', 'Sesi pengembang telah berakhir.', { authExpired: true }) };
      isAdminCaller = true;
      proj = db.projects[String(payload.projectId || payload.project_id || '').trim().toUpperCase()];
    } else {
      const cliSess = verifyMockSession(db, 'client', payload.clientToken);
      if (!cliSess) return { ok: false, err: mockErr('AUTH_EXPIRED', 'Sesi portal klien telah berakhir.', { authExpired: true }) };
      proj = db.projects[cliSess.rec.project_id];
    }
    if (!proj || (!isAdminCaller && !proj.is_portal_active)) {
      return { ok: false, err: mockErr('NOT_FOUND', 'Proyek tidak ditemukan atau portal dinonaktifkan.') };
    }
    if (!isAdminCaller && proj.project_config && proj.project_config.is_archived) {
      return { ok: false, err: mockErr('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).') };
    }
    return { ok: true, isAdmin: isAdminCaller, proj };
  }

  function validateMockUpload(db, payload) {
    let mime = String(payload.mimeType || '').trim().toLowerCase();
    const rawName = String(payload.fileName || 'berkas').trim();
    const lowerName = rawName.toLowerCase();
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!mime || mime === 'application/octet-stream') {
      if (lowerName.endsWith('.png')) mime = 'image/png';
      else if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) mime = 'image/jpeg';
      else if (lowerName.endsWith('.webp')) mime = 'image/webp';
      else if (lowerName.endsWith('.gif')) mime = 'image/gif';
      else if (lowerName.endsWith('.pdf')) mime = 'application/pdf';
      else if (lowerName.endsWith('.mp4') || lowerName.endsWith('.m4v')) mime = 'video/mp4';
      else if (lowerName.endsWith('.webm')) mime = 'video/webm';
      else if (lowerName.endsWith('.mov')) mime = 'video/quicktime';
      else if (lowerName.endsWith('.avi')) mime = 'video/x-msvideo';
      else if (lowerName.endsWith('.mkv')) mime = 'video/x-matroska';
      else if (lowerName.endsWith('.mp3')) mime = 'audio/mpeg';
      else if (lowerName.endsWith('.wav')) mime = 'audio/wav';
      else if (lowerName.endsWith('.ogg')) mime = 'audio/ogg';
      else if (lowerName.endsWith('.m4a')) mime = 'audio/mp4';
      else if (lowerName.endsWith('.aac')) mime = 'audio/aac';
      else if (lowerName.endsWith('.flac')) mime = 'audio/flac';
      else if (lowerName.endsWith('.doc')) mime = 'application/msword';
      else if (lowerName.endsWith('.docx')) mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      else if (lowerName.endsWith('.xls')) mime = 'application/vnd.ms-excel';
      else if (lowerName.endsWith('.xlsx')) mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      else if (lowerName.endsWith('.zip')) mime = 'application/zip';
      else if (lowerName.endsWith('.csv')) mime = 'text/csv';
      else if (lowerName.endsWith('.txt')) mime = 'text/plain';
    }
    const blockedExts = ['.exe', '.bat', '.cmd', '.sh', '.ps1', '.vbs', '.js', '.mjs', '.html', '.htm', '.svg', '.php'];
    if (blockedExts.some(ext => lowerName.endsWith(ext)) || !mime || mime === 'image/svg+xml' || mime === 'text/html' || mime.includes('javascript')) {
      return mockErr('VALIDATION', 'Format file tidak diizinkan.');
    }
    const maxMb = Math.max(1, Math.min(15, Number(db.settings.MAX_UPLOAD_MB || 15) || 15));
    const rawB64 = String(payload.base64Data || '').replace(/^data:[^;]+;base64,/i, '').trim();
    if (!rawB64) return mockErr('VALIDATION', 'Data file kosong.');
    const approxBytes = Math.ceil(rawB64.length * 0.75);
    if (approxBytes > maxMb * 1024 * 1024) {
      return mockErr('VALIDATION', 'Ukuran file melebihi batas ' + maxMb + ' MB.');
    }
    return { ok: true, mimeType: mime, cleanName: rawName.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) };
  }

  function slugifyClientBrand(name) {
    let s = String(name || '').toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!s) return '';
    const reserved = ['new', 'developer', 'admin', 'invite', 'mode', 'p', 'pin', 'client', 'project', 'page', 'lang', 'api'];
    if (reserved.indexOf(s) !== -1) s += '-client';
    return s;
  }

  function findMockProjectByAccessToken(db, accessTokenOrSlug) {
    const tok = String(accessTokenOrSlug || '').trim();
    if (!tok) return null;
    const keys = Object.keys(db.projects || {});
    for (let i = 0; i < keys.length; i++) {
      const p = db.projects[keys[i]];
      if (p && p.access_token && constantTimeEqual(p.access_token, tok)) return p;
    }
    if (/^PRJ-/i.test(tok)) return null;
    const slugTarget = slugifyClientBrand(tok);
    if (!slugTarget || tok.toLowerCase() !== slugTarget) return null;
    let fallback = null;
    for (let i = keys.length - 1; i >= 0; i--) {
      const p = db.projects[keys[i]];
      if (p && slugifyClientBrand(p.client_name) === slugTarget) {
        if (!(p.project_config && p.project_config.is_archived)) return p;
        if (!fallback) fallback = p;
      }
    }
    if (fallback) return fallback;
    let aliasFallback = null;
    for (let i = keys.length - 1; i >= 0; i--) {
      const p = db.projects[keys[i]];
      const aliases = (p && p.project_config && Array.isArray(p.project_config.slug_aliases)) ? p.project_config.slug_aliases : [];
      if (aliases.some(a => slugifyClientBrand(a) === slugTarget)) {
        if (!(p.project_config && p.project_config.is_archived)) return p;
        if (!aliasFallback) aliasFallback = p;
      }
    }
    return aliasFallback;
  }

  function findMockInviteByToken(db, inviteToken) {
    const tok = String(inviteToken || '').trim();
    if (!tok) return null;
    return (db.invites || []).find(x => x.invite_token && constantTimeEqual(x.invite_token, tok)) || null;
  }

  function mockApiHandler(action, payload) {
    const db = loadMockDb();
    const now = mockNowStr();

    if (action === 'ping') {
      return { ok: true, service: 'Agency Hub Portal Mock', backend_version: C.APP_VERSION, time: now };
    }

    if (action === 'getAuthStatus') {
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        admin_configured: Boolean(db.auth && db.auth.configured),
        agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
        agency_tagline: db.settings.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE
      };
    }

    if (action === 'adminSetupPassword') {
      if (db.auth && db.auth.configured) {
        return mockErr('CONFLICT', 'Password pengembang sudah dikonfigurasi.');
      }
      const pwd = String(payload.password || '');
      if (pwd.length < 10) {
        return mockErr('VALIDATION', 'Password pengembang minimal 10 karakter.');
      }
      if (pwd === '202699' || /^(\d)\1+$/.test(pwd)) {
        return mockErr('VALIDATION', 'Gunakan password yang lebih kuat dan tidak mudah ditebak.');
      }
      const agencyName = sanitizeAgencyName(payload.agencyName);
      if (agencyName) {
        db.settings.AGENCY_NAME = agencyName;
        const bank = parseBankObj(db.settings.DEVELOPER_BANK_JSON);
        if (!bank.holder_name || bank.holder_name === C.DEFAULT_AGENCY_NAME) bank.holder_name = agencyName;
        db.settings.DEVELOPER_BANK_JSON = JSON.stringify(bank);
      }
      if (payload.adminEmail !== undefined && String(payload.adminEmail).trim()) {
        const emailParts = String(payload.adminEmail).trim().split(/[,;]+/).map(x => x.trim()).filter(Boolean);
        if (emailParts.length > 5 || emailParts.some(p => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(p))) {
          return mockErr('VALIDATION', 'Format email pengembang tidak valid (maksimal 5 email dipisah koma).');
        }
        db.settings.ADMIN_EMAIL = emailParts.join(', ');
        db.settings.EMAIL_ENABLED = true;
      }
      const salt = randomHex(16);
      db.auth = { configured: true, salt, hash: hashSecretIterative(pwd, salt, 200), iters: 200 };
      const adminToken = issueMockSession(db, 'admin', {});
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        adminToken,
        expires_in: 1800,
        agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME
      };
    }

    if (action === 'adminLogin') {
      if (!db.auth || !db.auth.configured) {
        return mockErr('VALIDATION', 'Password pengembang belum diatur.', { admin_configured: false });
      }
      const waitSec = checkMockLockout(db, 'lock_admin');
      if (waitSec) {
        saveMockDb(db);
        return mockErr('LOCKED', 'Terlalu banyak percobaan gagal. Coba lagi dalam ' + waitSec + ' detik.', { locked: true, retry_after_sec: waitSec });
      }
      const pwd = String(payload.password || '');
      const candidateHash = hashSecretIterative(pwd, db.auth.salt, db.auth.iters || 200);
      if (!constantTimeEqual(candidateHash, db.auth.hash)) {
        const failInfo = recordMockFailure(db, 'lock_admin');
        saveMockDb(db);
        if (failInfo.locked) {
          return mockErr('LOCKED', 'Terlalu banyak percobaan gagal. Akun dikunci selama 15 menit.', { locked: true, retry_after_sec: failInfo.retry_after_sec });
        }
        return mockErr('VALIDATION', 'Password pengembang tidak sesuai. Sisa percobaan: ' + failInfo.remaining_attempts + '.', { remaining_attempts: failInfo.remaining_attempts });
      }
      clearMockLockout(db, 'lock_admin');
      const adminToken = issueMockSession(db, 'admin', {});
      saveMockDb(db);
      const loginRes = { ok: true, backend_version: C.APP_VERSION, adminToken, expires_in: 1800 };
      if (payload.includeOverview) {
        const ov = mockApiHandler('adminGetOverview', { adminToken });
        if (ov && ov.ok) loginRes.overview = ov;
      }
      return loginRes;
    }

    if (action === 'adminLogout') {
      const tok = String(payload.adminToken || '').trim();
      if (tok && db.sessions.admin) {
        delete db.sessions.admin[sha256Hex(tok)];
        saveMockDb(db);
      }
      return { ok: true, backend_version: C.APP_VERSION };
    }

    if (action === 'verifyRequestPasscode') {
      const waitSec = checkMockLockout(db, 'lock_passcode');
      if (waitSec) {
        saveMockDb(db);
        return mockErr('LOCKED', 'Terlalu banyak percobaan kode akses gagal. Coba lagi dalam ' + waitSec + ' detik.', { locked: true, retry_after_sec: waitSec });
      }
      const hasPass = Boolean(db.settings.PUBLIC_REQUEST_PASSCODE_HASH);
      if (!hasPass) {
        const intakeToken = issueMockSession(db, 'intake', {});
        saveMockDb(db);
        return { ok: true, backend_version: C.APP_VERSION, intakeToken, expires_in: 7200 };
      }
      const provided = String(payload.passcode || '').trim();
      const candHash = hashSecretIterative(provided, db.settings.PUBLIC_REQUEST_PASSCODE_SALT || '', 200);
      if (!provided || !constantTimeEqual(candHash, db.settings.PUBLIC_REQUEST_PASSCODE_HASH)) {
        const failInfo = recordMockFailure(db, 'lock_passcode');
        saveMockDb(db);
        if (failInfo.locked) {
          return mockErr('LOCKED', 'Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.', { locked: true, retry_after_sec: failInfo.retry_after_sec });
        }
        return mockErr('VALIDATION', 'Kode akses formulir tidak sesuai. Sisa percobaan: ' + failInfo.remaining_attempts + '.', { remaining_attempts: failInfo.remaining_attempts });
      }
      clearMockLockout(db, 'lock_passcode');
      const intakeToken = issueMockSession(db, 'intake', {});
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, intakeToken, expires_in: 7200 };
    }

    if (action === 'getRequestConfig') {
      const invTok = String(payload.inviteToken || '').trim();
      if (invTok) {
        const inv = findMockInviteByToken(db, invTok);
        if (!inv || inv.status === 'EXPIRED') {
          return mockErr('INVITE_INVALID', 'Link undangan permintaan proyek tidak ditemukan atau kedaluwarsa.', { inviteInvalid: true });
        }
        if (inv.status === 'USED') {
          return mockErr('INVITE_INVALID', 'Link undangan ini sudah digunakan untuk mengirim brief proyek.', { inviteInvalid: true, inviteUsed: true });
        }
        if (inv.invite_pin) {
          const pinAuth = authorizeMockInviteWithLockout(db, payload, inv);
          if (!pinAuth.ok) {
            if (pinAuth.err && pinAuth.err.locked) return pinAuth.err;
            const candPin = String(payload.invitePin || payload.pin || '').trim();
            return {
              ok: true,
              backend_version: C.APP_VERSION,
              agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
              agency_tagline: db.settings.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE,
              agency_whatsapp: '',
              public_request_enabled: db.settings.PUBLIC_REQUEST_ENABLED !== false,
              requires_passcode: false,
              requires_invite_pin: true,
              invite_pin_verified: false,
              pinInvalid: Boolean(candPin),
              remaining_attempts: (pinAuth.err && pinAuth.err.remaining_attempts !== undefined) ? pinAuth.err.remaining_attempts : 5,
              max_upload_mb: Math.max(1, Math.min(15, Number(db.settings.MAX_UPLOAD_MB || 15) || 15)),
              client_numbers: mockClientNumbers(db.settings),
              blueprints: [],
              invite: null
            };
          }
        }
        const inviteSessionToken = inv.invite_pin ? issueMockSession(db, 'invite', { invite_code: inv.invite_code, pin_ver: mockInvitePinVersion(inv) }) : '';
        saveMockDb(db);
        return {
          ok: true,
          backend_version: C.APP_VERSION,
          agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
          agency_tagline: db.settings.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE,
          agency_email: resolveMockPrimaryEmail(db.settings),
          agency_whatsapp: '',
          public_request_enabled: db.settings.PUBLIC_REQUEST_ENABLED !== false,
          requires_passcode: false,
          passcode_verified: true,
          requires_invite_pin: Boolean(inv.invite_pin),
          invite_pin_verified: true,
          inviteSessionToken,
          max_upload_mb: Math.max(1, Math.min(15, Number(db.settings.MAX_UPLOAD_MB || 15) || 15)),
      client_numbers: mockClientNumbers(db.settings),
          blueprints: (db.blueprints || [])
            .filter(bp => !C.blueprintVisibility || C.blueprintVisibility(bp) !== 'internal' ||
              bp.blueprint_id === inv.preset_blueprint_id)
            .map(publicBlueprintRow),
          invite: {
            invite_code: inv.invite_code,
            invite_token: inv.invite_token,
            prospect_name: inv.prospect_name,
            prospect_email: inv.prospect_email,
            prospect_wa: inv.prospect_wa,
            preset_blueprint_id: inv.preset_blueprint_id,
            custom_note: inv.custom_note,
            status: inv.status
          }
        };
      }

      const publicEnabled = db.settings.PUBLIC_REQUEST_ENABLED !== false;
      if (!publicEnabled) {
        return {
          ok: true,
          backend_version: C.APP_VERSION,
          agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
          agency_tagline: db.settings.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE,
          agency_whatsapp: '',
          public_request_enabled: false,
          requires_passcode: false,
          passcode_verified: false,
          max_upload_mb: Math.max(1, Math.min(15, Number(db.settings.MAX_UPLOAD_MB || 15) || 15)),
      client_numbers: mockClientNumbers(db.settings),
          blueprints: [],
          invite: null
        };
      }

      const requiresPass = Boolean(db.settings.PUBLIC_REQUEST_PASSCODE_HASH);
      const providedIntakeTok = String(payload.intakeToken || '').trim();
      const intakeSess = requiresPass && providedIntakeTok ? verifyMockSession(db, 'intake', providedIntakeTok) : null;
      if (requiresPass && !intakeSess) {
        return {
          ok: true,
          backend_version: C.APP_VERSION,
          agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
          agency_tagline: db.settings.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE,
          agency_whatsapp: '',
          public_request_enabled: true,
          requires_passcode: true,
          passcode_verified: false,
          authExpired: Boolean(providedIntakeTok),
          max_upload_mb: Math.max(1, Math.min(15, Number(db.settings.MAX_UPLOAD_MB || 15) || 15)),
      client_numbers: mockClientNumbers(db.settings),
          blueprints: [],
          invite: null
        };
      }

      return {
        ok: true,
        backend_version: C.APP_VERSION,
        agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
        agency_tagline: db.settings.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE,
        agency_email: resolveMockPrimaryEmail(db.settings),
        agency_whatsapp: '',
        public_request_enabled: true,
        requires_passcode: requiresPass,
        passcode_verified: true,
        max_upload_mb: Math.max(1, Math.min(15, Number(db.settings.MAX_UPLOAD_MB || 15) || 15)),
      client_numbers: mockClientNumbers(db.settings),
        blueprints: (db.blueprints || [])
          .filter(bp => !C.blueprintVisibility || C.blueprintVisibility(bp) !== 'internal')
          .map(publicBlueprintRow),
        invite: null
      };
    }

    if (action === 'uploadRequestAttachment') {
      const invTok = String(payload.inviteToken || '').trim();
      const inv = invTok ? findMockInviteByToken(db, invTok) : null;
      if (invTok && (!inv || inv.status !== 'OPEN')) {
        return mockErr('INVITE_INVALID', 'Undangan tidak valid atau sudah digunakan.', { inviteInvalid: true });
      }
      if (inv) {
        const pinAuth = authorizeMockInviteWithLockout(db, payload, inv);
        if (!pinAuth.ok) return pinAuth.err;
      }
      if (!inv) {
        if (db.settings.PUBLIC_REQUEST_ENABLED === false) {
          return mockErr('VALIDATION', 'Formulir permintaan proyek umum sedang dinonaktifkan.');
        }
        if (db.settings.PUBLIC_REQUEST_PASSCODE_HASH) {
          const sess = verifyMockSession(db, 'intake', payload.intakeToken);
          if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi kode akses tidak valid atau kedaluwarsa.', { authExpired: true });
        }
      }
      const val = validateMockUpload(db, payload);
      if (!val.ok) return val;
      const intakeTok = String(payload.intakeToken || '').trim();
      let ownerKey = '';
      let outOwnerTok = '';
      if (inv) {
        ownerKey = 'INV:' + inv.invite_code;
      } else if (intakeTok) {
        ownerKey = 'PUB:' + sha256Hex(intakeTok).slice(0, 16);
      } else {
        const providedTok = String(payload.uploadOwnerToken || payload.upload_owner_token || '').trim();
        outOwnerTok = providedTok || randomHex(16);
        ownerKey = 'PUBTOK:' + sha256Hex(outOwnerTok).slice(0, 24);
      }
      const fileId = 'mock_req_file_' + randomHex(6);
      db.uploadedTempFiles[fileId] = { file_name: val.cleanName, mime_type: val.mimeType, uploaded_at: now, owner_key: ownerKey };
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        file_name: val.cleanName,
        mime_type: val.mimeType,
        drive_file_id: fileId,
        uploaded_at: now,
        upload_owner_token: outOwnerTok
      };
    }

    if (action === 'updateRequestAttachment' || action === 'deleteRequestAttachment') {
      const invTok = String(payload.inviteToken || '').trim();
      const inv = invTok ? findMockInviteByToken(db, invTok) : null;
      if (invTok && (!inv || inv.status !== 'OPEN')) {
        return mockErr('INVITE_INVALID', 'Undangan tidak valid atau sudah digunakan.', { inviteInvalid: true });
      }
      if (inv) {
        const pinAuth = authorizeMockInviteWithLockout(db, payload, inv);
        if (!pinAuth.ok) return pinAuth.err;
      }
      if (!inv) {
        if (db.settings.PUBLIC_REQUEST_ENABLED === false) {
          return mockErr('VALIDATION', 'Formulir permintaan proyek umum sedang dinonaktifkan.');
        }
        if (db.settings.PUBLIC_REQUEST_PASSCODE_HASH) {
          const sess = verifyMockSession(db, 'intake', payload.intakeToken);
          if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi kode akses tidak valid atau kedaluwarsa.', { authExpired: true });
        }
      }
      const fileId = String(payload.driveFileId || payload.drive_file_id || '').trim();
      if (!fileId || !db.uploadedTempFiles[fileId]) {
        return mockErr('NOT_FOUND', 'Lampiran tidak ditemukan atau sesi unggahan sudah berakhir.');
      }
      const rec = db.uploadedTempFiles[fileId];
      const intakeTok = String(payload.intakeToken || '').trim();
      const providedOwnerTok = String(payload.uploadOwnerToken || payload.upload_owner_token || '').trim();
      const callerOwnerKey = inv
        ? ('INV:' + inv.invite_code)
        : (intakeTok ? ('PUB:' + sha256Hex(intakeTok).slice(0, 16)) : (providedOwnerTok ? ('PUBTOK:' + sha256Hex(providedOwnerTok).slice(0, 24)) : ''));
      if (rec.owner_key && (!callerOwnerKey || !constantTimeEqual(rec.owner_key, callerOwnerKey))) {
        return mockErr('FORBIDDEN', 'Lampiran bukan milik sesi permintaan ini.');
      }
      if (action === 'deleteRequestAttachment') {
        delete db.uploadedTempFiles[fileId];
        saveMockDb(db);
        return { ok: true, backend_version: C.APP_VERSION, deleted_drive_file_id: fileId };
      }
      const rawName = String(payload.fileName || payload.file_name || '').trim();
      if (!rawName) return mockErr('VALIDATION', 'Nama lampiran wajib diisi.');
      const cleanName = sanitizeMockFileName(rawName, rec.mime_type || '');
      rec.file_name = cleanName;
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        drive_file_id: fileId,
        file_name: cleanName,
        mime_type: rec.mime_type || '',
        uploaded_at: rec.uploaded_at || ''
      };
    }

    if (action === 'submitProjectRequest') {
      const invTok = String(payload.inviteToken || '').trim();
      const inv = invTok ? findMockInviteByToken(db, invTok) : null;
      if (invTok && (!inv || inv.status !== 'OPEN')) {
        return mockErr('INVITE_INVALID', 'Kode undangan tidak valid atau sudah digunakan.', { inviteInvalid: true, inviteUsed: Boolean(inv && inv.status === 'USED') });
      }
      if (inv) {
        const pinAuth = authorizeMockInviteWithLockout(db, payload, inv);
        if (!pinAuth.ok) return pinAuth.err;
      }
      if (!inv) {
        if (db.settings.PUBLIC_REQUEST_ENABLED === false) {
          return mockErr('VALIDATION', 'Formulir permintaan proyek umum sedang dinonaktifkan.');
        }
        if (db.settings.PUBLIC_REQUEST_PASSCODE_HASH) {
          const sess = verifyMockSession(db, 'intake', payload.intakeToken);
          if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi kode akses tidak valid atau kedaluwarsa.', { authExpired: true });
        }
      }
      const clientName = String(payload.clientName || '').trim();
      const clientWa = String(payload.clientWa || '').trim();
      if (!clientName || !clientWa) {
        return mockErr('VALIDATION', 'Nama PIC dan nomor WhatsApp aktif wajib diisi.');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(payload.clientEmail || '').trim())) return mockErr('VALIDATION', 'Alamat email aktif wajib diisi dengan format yang valid.');
      if (!String(payload.briefSummary || '').trim()) return mockErr('VALIDATION', 'Ceritakan kebutuhan proyek secara singkat.');
      const submittedBp = (db.blueprints || []).find(b => b.blueprint_id === String(payload.blueprintId || '').trim().toUpperCase());
      if (!submittedBp) return mockErr('VALIDATION', 'Jenis layanan tidak dikenali. Pilih layanan yang tersedia.');
      if (C.blueprintVisibility && C.blueprintVisibility(submittedBp) === 'internal' &&
          !(inv && inv.preset_blueprint_id === submittedBp.blueprint_id)) {
        return mockErr('VALIDATION', 'Jenis layanan tidak dikenali. Pilih layanan yang tersedia.');
      }

      const nowMs = Date.now();
      if (!inv) {
        db.throttles.global = (db.throttles.global || []).filter(t => nowMs - t < 10 * 60 * 1000);
        if (db.throttles.global.length >= 10) {
          return mockErr('RATE_LIMITED', 'Terlalu banyak permintaan masuk dalam waktu singkat. Coba beberapa menit lagi.');
        }
        const emailKey = String(payload.clientEmail || '').trim().toLowerCase();
        if (emailKey) {
          const list = (db.throttles.byEmail[emailKey] || []).filter(t => nowMs - t < 60 * 60 * 1000);
          if (list.length >= 3) {
            return mockErr('RATE_LIMITED', 'Batas pengiriman per alamat email tercapai. Coba lagi nanti.');
          }
          list.push(nowMs);
          db.throttles.byEmail[emailKey] = list;
        }
        db.throttles.global.push(nowMs);
      }

      const baseOwnerKey = inv
        ? ('INV:' + inv.invite_code)
        : (payload.intakeToken ? ('PUB:' + sha256Hex(String(payload.intakeToken).trim()).slice(0, 16)) : '');
      const safeAtts = (Array.isArray(payload.attachments) ? payload.attachments : []).map(a => {
        const fid = String((a && a.drive_file_id) || '').trim();
        if (fid && db.uploadedTempFiles[fid]) {
          const meta = db.uploadedTempFiles[fid];
          const pubTok = String((a && (a.upload_owner_token || a.uploadOwnerToken)) || payload.uploadOwnerToken || '').trim();
          const effOwnerKey = baseOwnerKey || (pubTok ? ('PUBTOK:' + sha256Hex(pubTok).slice(0, 24)) : '');
          if (meta.owner_key && (!effOwnerKey || !constantTimeEqual(meta.owner_key, effOwnerKey))) {
            return null;
          }
          return { drive_file_id: fid, file_name: meta.file_name, mime_type: meta.mime_type, uploaded_at: meta.uploaded_at };
        }
        const safeUrl = U.sanitizeHttpUrl(a && (a.view_url || a.file_url), false);
        if (safeUrl) {
          return { file_name: String((a && a.file_name) || 'Lampiran'), mime_type: String((a && a.mime_type) || ''), file_url: safeUrl, uploaded_at: now };
        }
        return null;
      }).filter(Boolean);

      const reqId = nextMockSeq(db.leads, 'request_id', 'REQ');
      const bp = (db.blueprints || []).find(b => b.blueprint_id === payload.blueprintId) || db.blueprints[0];
      const bpCust = C.getBlueprintCustomization ? C.getBlueprintCustomization(bp.blueprint_id, bp) : null;
      const canonicalCategory = (bpCust && bpCust.family_label) || bp.category || '';
      const submittedType = String(payload.projectType || '').trim();
      const knownOtherService = (db.blueprints || []).some(b => b.blueprint_id !== bp.blueprint_id &&
        (submittedType === b.name || submittedType === b.category));
      const canonicalType = (bp.blueprint_id === 'CUSTOM_BLANK' && submittedType)
        ? submittedType
        : ((!submittedType || knownOtherService) ? (bp.name || canonicalCategory || 'Custom') : submittedType);
      const leadPayload = Object.assign({}, payload.payload || {}, {
        family: (bpCust && bpCust.family) || (payload.payload && payload.payload.family) || '',
        family_label: canonicalCategory,
        category: canonicalCategory,
        custom_journey: publicJourneyOf(bp)
      });
      if (!leadPayload.custom_journey) delete leadPayload.custom_journey;
      db.leads.unshift({
        request_id: reqId,
        invite_code: inv ? inv.invite_code : '',
        client_name: clientName,
        company_name: String(payload.companyName || '').trim(),
        client_email: String(payload.clientEmail || '').trim(),
        client_wa: clientWa,
        project_type: canonicalType,
        category: canonicalCategory,
        blueprint_id: String(payload.blueprintId || (bp ? bp.blueprint_id : 'CUSTOM_BLANK')).trim(),
        budget_range: String(payload.budgetRange || '').trim(),
        target_deadline: String(payload.targetDeadline || '').trim(),
        brief_summary: String(payload.briefSummary || '').trim(),
        payload: leadPayload,
        attachments: safeAtts,
        drive_folder_id: 'mock_req_' + reqId,
        status: 'NEW',
        converted_project_id: '',
        created_at: now
      });
      if (inv) {
        inv.status = 'USED';
        inv.used_at = now;
      }
      safeAtts.forEach(a => {
        if (a && a.drive_file_id && db.uploadedTempFiles && db.uploadedTempFiles[a.drive_file_id]) {
          delete db.uploadedTempFiles[a.drive_file_id];
        }
      });
      bumpMockSyncVersion(db, '__ADMIN_ONLY__');
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        request_id: reqId,
        created_at: now,
        email_status: 'MOCK_OK',
        telegram_status: 'MOCK_DISABLED',
        agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
        agency_email: resolveMockPrimaryEmail(db.settings),
        agency_whatsapp: ''
      };
    }

    if (action === 'getPortalMeta') {
      const proj = findMockProjectByAccessToken(db, payload.accessToken);
      if (!proj) return mockErr('NOT_FOUND', 'Link atau token portal proyek tidak ditemukan.', { notFound: true });
      if (!proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek ini sedang dinonaktifkan oleh pengembang.', { portalDisabled: true });
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        requiresClientPin: true,
        project_id: proj.project_id,
        client_name: proj.client_name,
        brand_name: (proj.project_config && proj.project_config.brand_name) || '',
        updated_at: proj.updated_at || '',
        agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
        agency_tagline: db.settings.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE,
        client_numbers: mockClientNumbers(db.settings)
      };
    }

    if (action === 'verifyClientPin') {
      const proj = findMockProjectByAccessToken(db, payload.accessToken);
      if (!proj) return mockErr('NOT_FOUND', 'Link atau token portal proyek tidak ditemukan.', { notFound: true });
      if (!proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek ini sedang dinonaktifkan oleh pengembang.', { portalDisabled: true });
      const lockKey = 'lock_prj_' + proj.project_id;
      const waitSec = checkMockLockout(db, lockKey);
      if (waitSec) {
        saveMockDb(db);
        return mockErr('LOCKED', 'Terlalu banyak percobaan PIN salah. Coba lagi dalam ' + waitSec + ' detik.', { locked: true, retry_after_sec: waitSec });
      }
      const pin = String(payload.clientPin || '').trim();
      const candHash = hashSecretIterative(pin, proj.access_pin_salt || '', proj.access_pin_iters || 200);
      if (!pin || !constantTimeEqual(candHash, proj.access_pin_hash)) {
        const failInfo = recordMockFailure(db, lockKey);
        saveMockDb(db);
        if (failInfo.locked) {
          return mockErr('LOCKED', 'Terlalu banyak percobaan PIN salah. Akses dikunci 15 menit.', { locked: true, retry_after_sec: failInfo.retry_after_sec });
        }
        return mockErr('VALIDATION', 'PIN proyek tidak sesuai. Sisa percobaan: ' + failInfo.remaining_attempts + '.', { pinInvalid: true, remaining_attempts: failInfo.remaining_attempts });
      }
      clearMockLockout(db, lockKey);
      const clientToken = issueMockSession(db, 'client', { project_id: proj.project_id, pin_ver: mockClientPinVersion(proj) });
      saveMockDb(db);
      const out = { ok: true, backend_version: C.APP_VERSION, clientToken, expires_in: 7200, project_id: proj.project_id };
      if (payload.includePortal) {
        out.portal = buildMockPortalPayload(db, proj, payload.page, false);
      }
      return out;
    }

    if (action === 'verifyMagicLink') {
      const proj = findMockProjectByAccessToken(db, payload.accessToken);
      if (!proj) return mockErr('NOT_FOUND', 'Link atau token portal proyek tidak ditemukan.', { notFound: true });
      if (!proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek ini sedang dinonaktifkan oleh pengembang.', { portalDisabled: true });
      const lockKey = 'lock_magic_' + proj.project_id;
      const waitSec = checkMockLockout(db, lockKey);
      if (waitSec) {
        saveMockDb(db);
        return mockErr('LOCKED', 'Terlalu banyak percobaan link salah. Coba lagi dalam ' + waitSec + ' detik.', { locked: true, retry_after_sec: waitSec, magicInvalid: true });
      }
      const provided = String(payload.magicToken || payload.k || '').trim().toLowerCase();
      const providedHash = /^[a-f0-9]{64}$/.test(provided) ? sha256Hex(provided) : '';
      const rec = providedHash ? (mockMagicLinks(proj).filter(l =>
        constantTimeEqual(providedHash, l.hash))[0] || null) : null;
      const matches = Boolean(rec);
      if (!matches) {
        const failInfo = recordMockFailure(db, lockKey);
        saveMockDb(db);
        if (failInfo.locked) {
          return mockErr('LOCKED', 'Terlalu banyak percobaan salah. Link dikunci 15 menit.', { locked: true, retry_after_sec: failInfo.retry_after_sec, magicInvalid: true });
        }
        return mockErr('VALIDATION', 'Link portal ini tidak berlaku. Minta link baru ke studio atau masuk dengan PIN.', { magicInvalid: true, remaining_attempts: failInfo.remaining_attempts });
      }
      if (rec.revoked_at_ms || !rec.expires_at_ms || rec.expires_at_ms <= Date.now()) {
        return mockErr('VALIDATION', 'Link portal ini sudah kedaluwarsa. Minta link baru ke studio atau masuk dengan PIN.', {
          magicExpired: true,
          magic_link_page: rec.page || '',
          magic_link_expires_at_ms: rec.expires_at_ms || 0,
          agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
          agency_whatsapp: db.settings.AGENCY_WHATSAPP || '',
          client_name: proj.client_name,
          brand_name: (proj.project_config && proj.project_config.brand_name) || '',
          project_id: proj.project_id,
          wa_templates: mockClientWaTemplates(db.settings),
          wa_greeting_names: resolveMockWaGreetingNames(db.settings)
        });
      }
      clearMockLockout(db, lockKey);
      const clientToken = issueMockSession(db, 'client', {
        project_id: proj.project_id, pin_ver: mockClientPinVersion(proj),
        auth: 'magic', magic_ver: mockMagicLinkVer(rec)
      });
      saveMockDb(db);
      const out = { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103',
        clientToken, expires_in: 7200, project_id: proj.project_id,
        magic_link_page: rec.page || '', magic_link_expires_at_ms: rec.expires_at_ms };
      if (payload.includePortal) {
        out.portal = buildMockPortalPayload(db, proj, payload.page || rec.page || '', false);
      }
      return out;
    }

    if (action === 'getPortalState') {
      const sess = verifyMockSession(db, 'client', payload.clientToken);
      if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN kembali.', { authExpired: true });
      const proj = db.projects[sess.rec.project_id];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.', { notFound: true });
      if (!proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek sedang dinonaktifkan.', { portalDisabled: true });
      return buildMockPortalPayload(db, proj, payload.page, false);
    }

    if (action === 'getPortalSyncStatus') {
      const sess = verifyMockSession(db, 'client', payload.clientToken, true);
      if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN kembali.', { authExpired: true });
      const proj = db.projects[sess.rec.project_id];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.', { notFound: true });
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        project_id: proj.project_id,
        sync_version: getMockSyncVersion(db, proj.project_id),
        server_time: now
      };
    }

    if (action === 'saveSubmission') {
      const sess = verifyMockSession(db, 'client', payload.clientToken);
      if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN kembali.', { authExpired: true });
      const proj = db.projects[sess.rec.project_id];
      if (!proj || !proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau dinonaktifkan.');
      const pageKey = String(payload.pageKey || '').trim().toLowerCase();
      if (VALID_PAGES.indexOf(pageKey) === -1 || pageKey === 'kickoff' || pageKey === 'invoice') return mockErr('VALIDATION', 'Halaman tidak valid.');
      if (!proj.active_pages || proj.active_pages[pageKey] !== true) {
        return mockErr('VALIDATION', 'Halaman ini sedang dinonaktifkan oleh pengembang.');
      }
      const curRev = proj.review_status && proj.review_status[pageKey];
      if (proj.project_config && proj.project_config.is_archived) {
        return mockErr('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca). Hubungi studio untuk membuka kembali.');
      }
      if (pageKey === 'proposal' && isMockProposalFinalized(db, proj)) {
        return mockErr('VALIDATION', 'Proposal sudah disetujui dan dikirim final sehingga tidak dapat diisi atau diubah kembali. Hubungi pengembang bila perlu revisi.');
      }
      if (SIGNOFF_LOCK_PAGES.indexOf(pageKey) !== -1 && curRev && curRev.status === 'APPROVED') {
        return mockErr('VALIDATION', 'Dokumen ini sudah disetujui (APPROVED) dan tidak dapat diubah lagi.');
      }

      const mode = String(payload.mode || 'SUBMIT').toUpperCase() === 'DRAFT' ? 'DRAFT' : 'SUBMIT';
      const payloadObj = Object.assign({}, payload.payload || {});
      if (payloadObj.signatureDataUrl !== undefined && payloadObj.signatureDataUrl !== '') {
        const sigRaw = String(payloadObj.signatureDataUrl).trim();
        const safeSig = U.sanitizeHttpUrl(sigRaw, true);
        if (!safeSig || !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(safeSig)) {
          return mockErr('VALIDATION', 'Format tanda tangan digital tidak valid. Gunakan tanda tangan kanvas atau ketik.');
        }
        payloadObj.signatureDataUrl = safeSig;
      }
      let sigStoredInDrive = false;
      const rawJsonCheck = JSON.stringify(payloadObj);
      if (typeof payloadObj.signatureDataUrl === 'string' && payloadObj.signatureDataUrl.startsWith('data:image/') && rawJsonCheck.length > 40000) {
        sigStoredInDrive = true;
        delete payloadObj.signatureDataUrl;
        payloadObj.signatureStoredInDrive = true;
        payloadObj.signatureDriveFileId = 'mock_sig_' + randomHex(6);
        payloadObj.signatureUpdatedAt = now;
      }
      const finalJson = JSON.stringify(payloadObj);
      if (finalJson.length >= 48000) {
        return mockErr('VALIDATION', 'Ukuran data isian melebihi batas sel penyimpanan.');
      }

      const subId = nextMockSeq(db.submissions, 'submission_id', 'SUB');
      const prevState = db.latestStates[proj.project_id + '__' + pageKey];
      const nextRevStatus = mode === 'SUBMIT'
        ? 'PENDING_REVIEW'
        : ((prevState && prevState.review_status === 'REVISION_NEEDED') ? 'REVISION_NEEDED' : 'DRAFT');

      db.submissions.unshift({
        submission_id: subId,
        project_id: proj.project_id,
        page_key: pageKey,
        mode,
        client_name: payload.clientName || proj.client_name || '',
        client_email: payload.clientEmail || proj.client_email || '',
        summary_text: payload.summaryText || '',
        payload_json: finalJson,
        signature_name: payload.signatureName || '',
        signature_drive_file_id: payloadObj.signatureDriveFileId || '',
        submitted_at: now,
        email_status: 'MOCK_OK',
        telegram_status: 'MOCK_DISABLED',
        review_status: nextRevStatus,
        review_note: (nextRevStatus === 'REVISION_NEEDED' && prevState) ? (prevState.review_note || '') : '',
        reviewed_at: ''
      });
      db.latestStates[proj.project_id + '__' + pageKey] = {
        mode,
        payload: payloadObj,
        updated_at: now,
        review_status: nextRevStatus,
        review_note: (nextRevStatus === 'REVISION_NEEDED' && prevState) ? (prevState.review_note || '') : '',
        reviewed_at: ''
      };
      if (mode === 'SUBMIT') {
        if (!proj.review_status) proj.review_status = {};
        proj.review_status[pageKey] = { status: 'PENDING_REVIEW', note: '', reviewed_at: '' };
        if (!String(proj.client_email || '').trim() && payload.clientEmail) {
          proj.client_email = String(payload.clientEmail).trim();
        }
        const submittedWa = String((payloadObj && (payloadObj.wa || (payloadObj.fields && payloadObj.fields.WA_NUMBER))) || '').trim();
        if (submittedWa) {
          if (!String(proj.client_wa || '').trim()) proj.client_wa = submittedWa;
          proj.commercial = proj.commercial || {};
          if (!String(proj.commercial.client_wa || '').trim()) proj.commercial.client_wa = submittedWa;
        }
        if (pageKey === 'proposal') {
          proj.commercial = proj.commercial || {};
          proj.commercial.price_agreed = true;
          proj.commercial.price_agreed_at = proj.commercial.price_agreed_at || now;
          proj.commercial.price_agreed_by = proj.commercial.price_agreed_by || String(payload.signatureName || payload.clientName || proj.client_name || 'Proposal & Kesepakatan Disetujui').trim();
          proj.commercial.price_agreement_revoked = false;
        }
      }
      if (mode === 'SUBMIT' && (sigStoredInDrive || payload.signatureName)) {
        mockRecordNotification(db, 'signature_received', proj, { page_key: pageKey, email_status: 'VIA_SUBMISSION_EMAIL' });
      }
      proj.updated_at = now;
      bumpMockSyncVersion(db, proj.project_id);
      saveMockDb(db);
      const canRevealWa = isMockProposalAgreedForWa(db, proj);
      const resolvedComAfter = resolveMockCommercial(proj.commercial, db.settings);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        sync_version: getMockSyncVersion(db, proj.project_id),
        submission_id: subId,
        submitted_at: now,
        review_status: nextRevStatus,
        signature_stored_in_drive: sigStoredInDrive,
        email_status: 'MOCK_OK',
        telegram_status: 'MOCK_DISABLED',
        proposal_agreed_for_contact: canRevealWa,
        agency_email: resolveMockPrimaryEmail(db.settings),
        agency_whatsapp: canRevealWa ? (db.settings.AGENCY_WHATSAPP || '') : '',
        developer_contact: canRevealWa ? (resolvedComAfter.developer_contact || db.settings.AGENCY_WHATSAPP || '') : ''
      };
    }

    if (action === 'deleteClientDraft') {
      const sess = verifyMockSession(db, 'client', payload.clientToken);
      if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN kembali.', { authExpired: true });
      const proj = db.projects[sess.rec.project_id];
      if (!proj || !proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau dinonaktifkan.');
      if (proj.project_config && proj.project_config.is_archived) {
        return mockErr('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).');
      }
      const pageKey = String(payload.pageKey || payload.page_key || '').trim().toLowerCase();
      if (VALID_PAGES.indexOf(pageKey) === -1 || pageKey === 'kickoff' || pageKey === 'invoice') {
        return mockErr('VALIDATION', 'Halaman draf tidak valid.');
      }
      if (!proj.active_pages || proj.active_pages[pageKey] !== true) {
        return mockErr('VALIDATION', 'Halaman ini sedang dinonaktifkan oleh pengembang.');
      }
      if (pageKey === 'proposal' && isMockProposalFinalized(db, proj)) {
        return mockErr('VALIDATION', 'Proposal sudah disetujui dan dikirim final sehingga tidak dapat dihapus.');
      }
      const curRev = proj.review_status && proj.review_status[pageKey];
      if (SIGNOFF_LOCK_PAGES.indexOf(pageKey) !== -1 && curRev && curRev.status === 'APPROVED') {
        return mockErr('VALIDATION', 'Dokumen ini sudah disetujui dan terkunci.');
      }
      const stKey = proj.project_id + '__' + pageKey;
      const curState = db.latestStates[stKey];
      if (!curState || String(curState.mode || '').toUpperCase() !== 'DRAFT') {
        return mockErr('VALIDATION', 'Hanya draf yang belum dikirim final yang dapat dihapus.');
      }
      const nextSubs = [];
      let hitSubmit = false;
      (db.submissions || []).forEach(s => {
        if (!hitSubmit && s.project_id === proj.project_id && s.page_key === pageKey) {
          if (String(s.mode || '').toUpperCase() === 'SUBMIT') {
            hitSubmit = true;
            nextSubs.push(s);
          } else if (String(s.mode || '').toUpperCase() === 'DRAFT') {
            return;
          }
        }
        nextSubs.push(s);
      });
      db.submissions = nextSubs;
      const restored = reconcileMockLatestStateFromSubmissions(db, proj, pageKey);
      proj.updated_at = now;
      bumpMockSyncVersion(db, proj.project_id);
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        backend_rev: '2026-12-16-r103',
        sync_version: getMockSyncVersion(db, proj.project_id),
        page_key: pageKey,
        restored_state: restored ? sanitizeMockLatestStates({ x: restored }).x : null
      };
    }

    if (action === 'uploadClientAsset') {
      const caller = resolveMockAssetCaller(db, payload);
      if (!caller.ok) return caller.err;
      const proj = caller.proj;
      const isAdminCaller = caller.isAdmin;
      const category = String(payload.category || 'general').trim().toLowerCase();
      if (ALLOWED_ASSET_CATEGORIES.indexOf(category) === -1 || (category === 'deliverable' && !isAdminCaller)) {
        return mockErr('VALIDATION', 'Kategori unggahan tidak valid.');
      }
      if (!isAdminCaller) {
        if (category === 'payment_proof') {
          if (!hasMockActiveInvoiceStage(proj)) {
            return mockErr('VALIDATION', 'Halaman invoice sedang dinonaktifkan oleh pengembang.');
          }
        } else if (!proj.active_pages || proj.active_pages.data !== true) {
          return mockErr('VALIDATION', 'Halaman pengumpulan data & aset sedang dinonaktifkan.');
        }
      }
      const val = validateMockUpload(db, payload);
      if (!val.ok) return val;

      const assetId = nextMockSeq(db.assets, 'asset_id', 'AST');
      const driveFileId = 'mock_ast_' + randomHex(6);
      const rec = {
        asset_id: assetId,
        project_id: proj.project_id,
        category,
        file_name: val.cleanName,
        mime_type: val.mimeType,
        file_url: 'https://drive.google.com/file/d/' + driveFileId + '/view',
        view_url: 'https://drive.google.com/file/d/' + driveFileId + '/view',
        drive_file_id: driveFileId,
        uploaded_by: String(payload.uploadedBy || (isAdminCaller ? 'Developer' : (proj.client_name || 'Client'))),
        uploaded_at: now
      };
      db.assets.unshift(rec);
      bumpMockSyncVersion(db, proj.project_id);
      saveMockDb(db);
      const out = {
        ok: true,
        backend_version: C.APP_VERSION,
        sync_version: getMockSyncVersion(db, proj.project_id),
        asset_id: rec.asset_id,
        category: rec.category,
        file_name: rec.file_name,
        mime_type: rec.mime_type,
        uploaded_by: rec.uploaded_by,
        uploaded_at: rec.uploaded_at
      };
      if (isAdminCaller) {
        out.file_url = rec.file_url;
        out.view_url = rec.view_url;
        out.drive_file_id = rec.drive_file_id;
      }
      return out;
    }

    if (action === 'updateClientAsset') {
      const caller = resolveMockAssetCaller(db, payload);
      if (!caller.ok) return caller.err;
      const proj = caller.proj;
      const isAdminCaller = caller.isAdmin;
      const assetId = String(payload.assetId || payload.asset_id || '').trim().toUpperCase();
      const asset = (db.assets || []).find(a => a.asset_id === assetId && a.project_id === proj.project_id);
      if (!asset) return mockErr('NOT_FOUND', 'Aset tidak ditemukan pada proyek ini.');
      if (!isAdminCaller && (asset.category === 'deliverable' || asset.category === 'payment_proof')) {
        return mockErr('VALIDATION', 'Berkas ini hanya dapat diubah oleh pengembang.');
      }
      const hasCat = payload.category !== undefined && String(payload.category).trim() !== '';
      const nextCat = hasCat ? String(payload.category).trim().toLowerCase() : asset.category;
      if (ALLOWED_ASSET_CATEGORIES.indexOf(nextCat) === -1 || (!isAdminCaller && (nextCat === 'deliverable' || nextCat === 'payment_proof'))) {
        return mockErr('VALIDATION', 'Kategori aset tidak valid.');
      }
      const rawName = String(payload.fileName || payload.file_name || '').trim();
      if (!rawName && !hasCat) return mockErr('VALIDATION', 'Nama berkas atau kategori baru wajib diisi.');
      asset.category = nextCat;
      if (rawName) asset.file_name = sanitizeMockFileName(rawName, asset.mime_type || '');
      bumpMockSyncVersion(db, proj.project_id);
      saveMockDb(db);
      const outAsset = {
        asset_id: asset.asset_id,
        project_id: asset.project_id,
        category: asset.category,
        file_name: asset.file_name,
        mime_type: asset.mime_type,
        uploaded_by: asset.uploaded_by,
        uploaded_at: asset.uploaded_at
      };
      if (isAdminCaller) {
        outAsset.file_url = asset.file_url;
        outAsset.view_url = asset.view_url;
        outAsset.drive_file_id = asset.drive_file_id;
      }
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        backend_rev: '2026-12-16-r103',
        sync_version: getMockSyncVersion(db, proj.project_id),
        asset: outAsset
      };
    }

    if (action === 'deleteClientAsset') {
      const caller = resolveMockAssetCaller(db, payload);
      if (!caller.ok) return caller.err;
      const proj = caller.proj;
      const isAdminCaller = caller.isAdmin;
      const assetId = String(payload.assetId || payload.asset_id || '').trim().toUpperCase();
      const idx = (db.assets || []).findIndex(a => a.asset_id === assetId && a.project_id === proj.project_id);
      if (idx === -1) return mockErr('NOT_FOUND', 'Aset tidak ditemukan pada proyek ini.');
      if (!isAdminCaller && (db.assets[idx].category === 'deliverable' || db.assets[idx].category === 'payment_proof')) {
        return mockErr('VALIDATION', 'Berkas ini hanya dapat dihapus oleh pengembang.');
      }
      db.assets.splice(idx, 1);
      bumpMockSyncVersion(db, proj.project_id);
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        backend_rev: '2026-12-16-r103',
        sync_version: getMockSyncVersion(db, proj.project_id),
        deleted_asset_id: assetId
      };
    }

    if (action === 'submitInvoicePayment') {
      const sess = verifyMockSession(db, 'client', payload.clientToken);
      if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi portal klien telah berakhir.', { authExpired: true });
      const proj = db.projects[sess.rec.project_id];
      if (!proj || !proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek dinonaktifkan.');
      if (!hasMockActiveInvoiceStage(proj)) {
        return mockErr('VALIDATION', 'Halaman invoice sedang dinonaktifkan oleh pengembang.');
      }
      const invNo = String(payload.invoiceNo || '').trim().toUpperCase();
      const inv = (db.invoices || []).find(x => x.invoice_no === invNo && x.project_id === proj.project_id);
      if (!inv) return mockErr('NOT_FOUND', 'Invoice tidak ditemukan pada proyek ini.');
      if (['UNPAID', 'OVERDUE', 'VERIFYING'].indexOf(inv.status) === -1) {
        return mockErr('VALIDATION', 'Konfirmasi pembayaran tidak dapat dikirim untuk invoice berstatus ' + inv.status + '.');
      }

      const proofAssetId = String(payload.paymentProofAssetId || '').trim().toUpperCase();
      const proofUrlInput = String(payload.paymentProofUrl || '').trim();
      const keepExistingProof = Boolean(payload.keepExistingProof);
      let proofUrl = '';
      let proofName = '';
      if (proofAssetId) {
        const asset = (db.assets || []).find(a => a.asset_id === proofAssetId && a.project_id === proj.project_id && a.category === 'payment_proof');
        if (!asset) return mockErr('VALIDATION', 'Aset bukti pembayaran tidak ditemukan pada proyek ini.');
        proofUrl = asset.file_url;
        proofName = asset.file_name;
      } else if (proofUrlInput) {
        const safeUrl = U.sanitizeHttpUrl(proofUrlInput, false);
        if (!safeUrl || !safeUrl.startsWith('https://')) {
          return mockErr('VALIDATION', 'URL bukti pembayaran wajib berupa tautan https:// yang sah.');
        }
        proofUrl = safeUrl;
        proofName = 'Tautan bukti eksternal';
      } else if (keepExistingProof && (inv.payment_proof_url || inv.payment_proof_name)) {
        proofUrl = inv.payment_proof_url || '';
        proofName = inv.payment_proof_name || 'Terunggah di Drive';
      } else {
        return mockErr('VALIDATION', 'Bukti pembayaran wajib dilampirkan.');
      }

      inv.status = 'VERIFYING';
      inv.payment_proof_url = proofUrl;
      inv.payment_proof_name = proofName;
      inv.client_note = String(payload.clientNote || '').trim();
      inv.updated_at = now;
      syncMockInvoiceToMilestones(proj, inv, { term_code: '', preserveExistingEnabled: true });
      bumpMockSyncVersion(db, proj.project_id);
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        sync_version: getMockSyncVersion(db, proj.project_id),
        invoice_no: inv.invoice_no,
        status: 'VERIFYING',
        updated_at: now,
        has_payment_proof: true,
        email_status: 'MOCK_OK',
        telegram_status: 'MOCK_DISABLED'
      };
    }

    if (action === 'deleteInvoicePaymentProof') {
      const sess = verifyMockSession(db, 'client', payload.clientToken);
      if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi portal klien telah berakhir.', { authExpired: true });
      const proj = db.projects[sess.rec.project_id];
      if (!proj || !proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek dinonaktifkan.');
      if (proj.project_config && proj.project_config.is_archived) {
        return mockErr('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).');
      }
      if (!hasMockActiveInvoiceStage(proj)) {
        return mockErr('VALIDATION', 'Halaman invoice sedang dinonaktifkan oleh pengembang.');
      }
      const invNo = String(payload.invoiceNo || '').trim().toUpperCase();
      const inv = (db.invoices || []).find(x => x.invoice_no === invNo && x.project_id === proj.project_id);
      if (!inv) return mockErr('NOT_FOUND', 'Invoice tidak ditemukan pada proyek ini.');
      if (inv.status === 'PAID' || inv.status === 'VOID') {
        return mockErr('VALIDATION', 'Bukti bayar untuk invoice berstatus ' + inv.status + ' tidak dapat dihapus.');
      }
      const oldUrl = inv.payment_proof_url || '';
      const todayIso = now.slice(0, 10);
      let nextStatus = inv.status;
      if (inv.status === 'VERIFYING') {
        const dueStr = String(inv.due_date || '').trim().slice(0, 10);
        nextStatus = (/^\d{4}-\d{2}-\d{2}$/.test(dueStr) && dueStr < todayIso) ? 'OVERDUE' : 'UNPAID';
      }
      inv.status = nextStatus;
      inv.payment_proof_url = '';
      inv.payment_proof_name = '';
      inv.client_note = '';
      inv.updated_at = now;
      if (oldUrl) {
        db.assets = (db.assets || []).filter(a => !(a.project_id === proj.project_id && a.category === 'payment_proof' && (a.file_url === oldUrl || a.view_url === oldUrl)));
      }
      syncMockInvoiceToMilestones(proj, inv, { term_code: '', preserveExistingEnabled: true });
      bumpMockSyncVersion(db, proj.project_id);
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        backend_rev: '2026-12-16-r103',
        sync_version: getMockSyncVersion(db, proj.project_id),
        invoice_no: inv.invoice_no,
        status: nextStatus,
        has_payment_proof: false,
        payment_proof_name: '',
        client_note: '',
        updated_at: now
      };
    }

    if (action === 'confirmClientPriceAgreement') {
      const sess = verifyMockSession(db, 'client', payload.clientToken);
      if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi portal klien berakhir.', { authExpired: true });
      const proj = db.projects[sess.rec.project_id];
      if (!proj || !proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek dinonaktifkan.');
      if (proj.project_config && proj.project_config.is_archived) {
        return mockErr('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).');
      }
      if (!hasMockActiveInvoiceStage(proj)) return mockErr('VALIDATION', 'Halaman Tagihan & Invoice sedang dinonaktifkan.');
      const resolvedCom = resolveMockCommercial(proj.commercial, db.settings);
      const digits = String(resolvedCom.package_price || '').replace(/[^\d]/g, '');
      if (!(digits && Number(digits) > 0)) {
        return mockErr('VALIDATION', 'Nominal harga/biaya proyek belum ditetapkan oleh tim studio.');
      }
      // Add-on berbayar (r190) paritas backend: hanya tawaran sah,
      // total = dasar + terpilih, tercatat di decision_log.
      const U = window.AgencyHubUtils || {};
      const offer = U.normalizeAddonOffer
        ? U.normalizeAddonOffer((proj.project_config || {}).addon_offer, db.settings) : null;
      if (offer && offer.configured && !offer.selected_at && Array.isArray(payload.addon_selected)) {
        const wanted = payload.addon_selected.map(k => String(k).trim());
        const invalid = wanted.filter(k => !(offer.items[k] && offer.items[k].offered && offer.items[k].price > 0));
        if (invalid.length) return mockErr('VALIDATION', 'Pilihan tambahan tidak tersedia: ' + invalid.join(', '));
        offer.selected = wanted.filter((k, i) => wanted.indexOf(k) === i);
        const addonTotal = U.addonSelectedTotal(offer);
        const base = U.parseIdrNumber(resolvedCom.base_package_price) || Number(digits);
        resolvedCom.base_package_price = U.formatIdr(base);
        resolvedCom.addon_total = addonTotal;
        resolvedCom.package_price = U.formatIdr(base + addonTotal);
        offer.selected_at = now;
        offer.selected_by = String(payload.clientName || proj.client_name || 'Klien').trim();
        proj.project_config = proj.project_config || {};
        proj.project_config.addon_offer = offer;
        if (!Array.isArray(proj.project_config.decision_log)) proj.project_config.decision_log = [];
        proj.project_config.decision_log.unshift({
          id: 'DEC-' + Date.now().toString(36).toUpperCase(), date: now.slice(0, 10),
          request: 'Pilihan paket panduan & add-on: ' + (offer.selected.join(', ') || 'tanpa add-on berbayar'),
          requester: offer.selected_by, decision: 'APPROVED',
          reason: 'Dipilih klien saat menyetujui kesepakatan harga; total ' + resolvedCom.package_price + '.',
          page_key: 'proposal', recorded_by: 'Klien', recorded_at: now
        });
      }
      resolvedCom.price_agreed = true;
      resolvedCom.price_agreed_at = now;
      resolvedCom.price_agreed_by = String(payload.clientName || proj.client_name || 'Klien').trim();
      proj.commercial = resolvedCom;
      proj.updated_at = now;
      bumpMockSyncVersion(db, proj.project_id);
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        sync_version: getMockSyncVersion(db, proj.project_id),
        commercial: resolvedCom,
        addon_offer: (proj.project_config || {}).addon_offer || null,
        agreed_at: now
      };
    }

    if (action === 'adminRegisterAttachment') {
      const proj = db.projects[payload.projectId || payload.project_id];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      const kind = String(payload.kind || '').trim().toLowerCase();
      if (!['guide_infographic', 'guide_handbook'].includes(kind)) return mockErr('VALIDATION', 'Jenis lampiran tidak dikenal.');
      const m = /\/d\/([A-Za-z0-9_-]{10,})/.exec(String(payload.drive_url || ''));
      if (!m) return mockErr('VALIDATION', 'Tautan Drive lampiran wajib valid.');
      proj.project_config = proj.project_config || {};
      const docs = Array.isArray(proj.project_config.generated_documents) ? proj.project_config.generated_documents : [];
      const prev = docs.filter(d => d.kind === kind).sort((a, b) => b.version - a.version)[0];
      const meta = {
        id: 'ATT-' + Date.now().toString(36).toUpperCase(), kind,
        title: String(payload.title || (kind === 'guide_infographic' ? 'Panduan Kerja Staff — Infografis' : 'Panduan Kerja Staff — Handbook')),
        file_name: kind + '.pdf', drive_file_id: m[1],
        drive_url: 'https://drive.google.com/file/d/' + m[1] + '/view',
        version: prev ? prev.version + 1 : 1, sharing: 'link_view',
        generated_at: now, generated_by: 'Sigit', status_label: 'FINAL'
      };
      if (prev) prev.superseded_by = meta.version;
      docs.push(meta);
      proj.project_config.generated_documents = docs;
      saveMockDb(db);
      return { ok: true, project_id: proj.project_id, document: meta, generated_documents: docs };
    }

    if (action === 'clientRequestChange') {
      const sess = verifyMockSession(db, 'client', payload.clientToken);
      if (!sess) return { ok: false, error: 'Sesi portal berakhir.', authExpired: true };
      const proj = db.projects.find(p => p.access_token === sess.access_token);
      if (!proj) return { ok: false, error: 'Proyek tidak ditemukan.' };
      const req = String(payload.request || '').trim();
      if (!req) return { ok: false, error: 'Isi permintaan perubahan wajib diisi.' };
      if (!Array.isArray(proj.project_config.decision_log)) proj.project_config.decision_log = [];
      const entry = { id: 'DEC-MOCK', date: new Date().toISOString().slice(0, 10),
        request: '[' + String(payload.pageKey || '') + '] ' + req.slice(0, 500), scope_part: String(payload.scopePart || 'text'), revision_status: '', revision_opened_at: '', revision_done_at: '',
        requester: proj.client_name || 'Klien', decision: 'PENDING', reason: '',
        page_key: String(payload.pageKey || ''), recorded_by: 'Klien',
        recorded_at: '', updated_by: '', updated_at: '' };
      proj.project_config.decision_log.unshift(entry);
      saveMockDb(db);
      return { ok: true, entry_id: entry.id, decision: 'PENDING' };
    }


    if (action === 'clientCancelChangeRequest') {
      const sess = verifyMockSession(db, 'client', payload.clientToken);
      if (!sess) return { ok: false, error: 'Sesi portal berakhir.', authExpired: true };
      const proj = db.projects.find(p => p.access_token === sess.access_token);
      if (!proj) return { ok: false, error: 'Proyek tidak ditemukan.' };
      const log = Array.isArray(proj.project_config.decision_log) ? proj.project_config.decision_log : [];
      const idx = log.findIndex(e => e.id === String(payload.entryId || '') && e.recorded_by === 'Klien' && e.decision === 'PENDING');
      if (idx === -1) return { ok: false, error: 'Permintaan tidak ditemukan atau sudah diputuskan.' };
      log.splice(idx, 1);
      saveMockDb(db);
      return { ok: true, cancelled: String(payload.entryId || '') };
    }

    if (action === 'addSharedDeliverable' || action === 'deleteSharedDeliverable') {
      // Daftar hasil pekerjaan bersama: pengembang & klien sama-sama bisa
      // tambah; hapus hanya item sendiri. Item = sudah disepakati tetapi
      // belum tertulis di form, bukan tambahan di luar kesepakatan.
      let role = '';
      let proj = null;
      if (String(payload.adminToken || '').trim()) {
        const admSess = verifyMockSession(db, 'admin', payload.adminToken);
        if (!admSess) return mockErr('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
        role = 'developer';
        proj = db.projects[String(payload.projectId || payload.project_id || '').trim().toUpperCase()];
      } else {
        const cliSess = verifyMockSession(db, 'client', payload.clientToken);
        if (!cliSess) return mockErr('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN kembali.', { authExpired: true });
        role = 'client';
        proj = db.projects[cliSess.rec.project_id];
      }
      if (!proj || !proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau dinonaktifkan.');
      if (proj.project_config && proj.project_config.is_archived) {
        return mockErr('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).');
      }
      if (!proj.project_config) proj.project_config = {};
      const items = (Array.isArray(proj.project_config.shared_deliverables) ? proj.project_config.shared_deliverables : [])
        .filter(it => it && it.id && it.name)
        .map(it => ({
          id: String(it.id).slice(0, 48),
          name: String(it.name).trim().slice(0, 200),
          added_by: it.added_by === 'client' ? 'client' : 'developer',
          added_by_name: String(it.added_by_name || '').slice(0, 80),
          created_at: String(it.created_at || '').slice(0, 40)
        }));
      if (action === 'addSharedDeliverable') {
        const name = String(payload.name || '').trim().replace(/\s+/g, ' ').slice(0, 200);
        if (name.length < 3) return mockErr('VALIDATION', 'Nama hasil pekerjaan minimal 3 karakter.');
        if (items.length >= 100) return mockErr('VALIDATION', 'Daftar hasil pekerjaan bersama sudah mencapai batas 100 item.');
        const restoreId = String(payload.restoreId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
        const key = name.toLowerCase();
        const baseline = Array.isArray(proj.project_config.deliverables) ? proj.project_config.deliverables : [];
        if (baseline.some(d => String((d && d.name) || '').trim().toLowerCase() === key)) {
          return mockErr('VALIDATION', 'Hasil pekerjaan ini sudah tertulis di daftar proposal.');
        }
        if (items.some(d => d.name.toLowerCase() === key || (restoreId && d.id === restoreId))) {
          return mockErr('VALIDATION', 'Hasil pekerjaan ini sudah ada di daftar bersama.');
        }
        const item = {
          id: restoreId || ('SHR-' + randomHex(5).toUpperCase()),
          name,
          added_by: role,
          added_by_name: role === 'client' ? String(proj.client_name || 'Klien').slice(0, 80) : 'Sigit',
          created_at: now
        };
        items.push(item);
        proj.project_config.shared_deliverables = items;
        proj.updated_at = now;
        bumpMockSyncVersion(db, proj.project_id);
        saveMockDb(db);
        return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103', project_id: proj.project_id, item, shared_deliverables: items, email_status: 'MOCK_OK', sync_version: getMockSyncVersion(db, proj.project_id) };
      }
      const itemId = String(payload.itemId || payload.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
      if (!itemId) return mockErr('VALIDATION', 'ID hasil pekerjaan wajib diisi.');
      const idx = items.findIndex(d => d.id === itemId);
      if (idx === -1) return mockErr('NOT_FOUND', 'Hasil pekerjaan tidak ditemukan di daftar bersama.');
      if (items[idx].added_by !== role) {
        return mockErr('VALIDATION', 'Hanya pihak yang menambahkan item ini yang dapat menghapusnya.');
      }
      const removed = items[idx];
      items.splice(idx, 1);
      proj.project_config.shared_deliverables = items;
      proj.updated_at = now;
      bumpMockSyncVersion(db, proj.project_id);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103', project_id: proj.project_id, removed_item: removed, shared_deliverables: items, email_status: 'MOCK_OK', sync_version: getMockSyncVersion(db, proj.project_id) };
    }

    if (action === 'adminGetSyncStatus') {
      const syncSess = verifyMockSession(db, 'admin', payload.adminToken, true);
      if (!syncSess) {
        return mockErr('AUTH_EXPIRED', 'Sesi pengembang tidak valid atau telah berakhir. Silakan masuk kembali.', { authExpired: true });
      }
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        backend_rev: '2026-12-16-r103',
        sync_version: getMockSyncVersion(db, 'admin'),
        server_time: now
      };
    }

    if (action === 'verifyDocument') {
      const code = String(payload.code || payload.verify || payload.token || '').trim();
      const base = { ok: true, backend_version: C.APP_VERSION,
        issuer: 'Agency Hub Portal',
        document_about_id: db.settings.DOCUMENT_ABOUT_ID || '',
        document_about_en: db.settings.DOCUMENT_ABOUT_EN || '' };
      if (!/^[A-Za-z0-9]{16,80}$/.test(code)) return Object.assign(base, { found: false });
      const targetHash = sha256Hex(code);
      const allProjects = Object.values(db.projects || {});
      for (const pr of allProjects) {
        const docs = (pr.project_config && pr.project_config.generated_documents) || [];
        const hit = docs.find(d => d.verify_hash && d.verify_hash === targetHash);
        if (hit) {
          return Object.assign(base, { found: true, document: {
            doc_no: hit.doc_no, kind: hit.kind, title: hit.title,
            status_label: hit.status_label || '', status_label_en: hit.status_label_en || '',
            issued_at: hit.generated_at, version: hit.version,
            superseded: Boolean(hit.superseded_by), superseded_by: hit.superseded_by || 0
          } });
        }
      }
      return Object.assign(base, { found: false });
    }


    // All remaining endpoints require a valid adminToken
    const adminSess = verifyMockSession(db, 'admin', payload.adminToken);
    if (!adminSess) {
      return mockErr('AUTH_EXPIRED', 'Sesi pengembang tidak valid atau telah berakhir. Silakan masuk kembali.', { authExpired: true });
    }

    if (action === 'adminChangePassword') {
      const curPwd = String(payload.currentPassword || '');
      const newPwd = String(payload.newPassword || '');
      const curHash = hashSecretIterative(curPwd, db.auth.salt, db.auth.iters || 200);
      if (!constantTimeEqual(curHash, db.auth.hash)) {
        return mockErr('VALIDATION', 'Password saat ini tidak sesuai.');
      }
      if (newPwd.length < 10) {
        return mockErr('VALIDATION', 'Password baru minimal 10 karakter.');
      }
      if (newPwd === '202699' || /^(\d)\1+$/.test(newPwd)) {
        return mockErr('VALIDATION', 'Gunakan kombinasi password yang lebih kuat.');
      }
      const newSalt = randomHex(16);
      db.auth = { configured: true, salt: newSalt, hash: hashSecretIterative(newPwd, newSalt, 200), iters: 200 };
      db.sessions.admin = {};
      const nextToken = issueMockSession(db, 'admin', {});
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, adminToken: nextToken, expires_in: 1800 };
    }

    if (action === 'adminGetOverview') {
      const rootDriveId = String(db.settings.ROOT_DRIVE_FOLDER_ID || C.ROOT_DRIVE_FOLDER_ID).trim() || C.ROOT_DRIVE_FOLDER_ID;
      const clientDocsRootId = String(db.settings.CLIENT_DOCS_ROOT_FOLDER_ID || '').trim();
      const defaultSsId = '1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk';
      const ssId = String(db.settings.SPREADSHEET_ID || defaultSsId).trim() || defaultSsId;
      const ssUrl = String(db.settings.SPREADSHEET_URL || ('https://docs.google.com/spreadsheets/d/' + ssId + '/edit?gid=0#gid=0')).trim();
      const bankJsonStr = typeof db.settings.DEVELOPER_BANK_JSON === 'string'
        ? db.settings.DEVELOPER_BANK_JSON
        : JSON.stringify(db.settings.DEVELOPER_BANK_JSON || {});
      const leadWaById = {};
      (db.leads || []).forEach(l => {
        if (l && l.request_id && l.client_wa) leadWaById[String(l.request_id).trim().toUpperCase()] = l.client_wa;
      });
      const safeProjects = Object.keys(db.projects).map(k => {
        const p = Object.assign({}, db.projects[k], {
          active_pages: Object.assign({}, db.projects[k].active_pages || {}),
          project_config: db.projects[k].project_config ? JSON.parse(JSON.stringify(db.projects[k].project_config)) : db.projects[k].project_config,
          milestones: db.projects[k].milestones ? JSON.parse(JSON.stringify(db.projects[k].milestones)) : db.projects[k].milestones
        });
        reconcileMockMissingInvoices(p, (db.invoices || []).filter(i => i.project_id === p.project_id));
        delete p.access_pin;
        delete p.access_pin_salt;
        delete p.access_pin_hash;
        delete p.access_pin_iters;
        p.magic_link = mockMagicLinkStatus(db.projects[k]);
        delete p.magic_link_record;
        p.has_access_pin = true;
        p.commercial = resolveMockCommercial(p.commercial, db.settings);
        const reqKey = String(p.source_request_id || '').trim().toUpperCase();
        const resolvedWa = String(p.client_wa || p.commercial.client_wa || leadWaById[reqKey] || '').trim();
        p.client_wa = resolvedWa;
        if (resolvedWa && !p.commercial.client_wa) p.commercial.client_wa = resolvedWa;
        p.is_archived = Boolean(p.project_config && p.project_config.is_archived);
        p.archived_at = (p.project_config && p.project_config.archived_at) || '';
        p.margin_notes = (p.project_config && Array.isArray(p.project_config.margin_notes)) ? p.project_config.margin_notes : [];
        p.proposal_finalized = isMockProposalFinalized(db, db.projects[k]);
        const brandAudit = computeMockBrandAudit(p, db);
        p.brand_name = brandAudit.brand_name;
        p.submitted_brand_name = brandAudit.submitted_brand_name;
        p.submitted_brand_source = brandAudit.submitted_brand_source;
        p.brand_mismatch = brandAudit.brand_mismatch;
        p.slug_aliases = brandAudit.slug_aliases;
        return p;
      });
      const safeSubs = (db.submissions || []).slice(0, 100).map(s => {
        const copy = Object.assign({}, s);
        delete copy.payload_json;
        return copy;
      });
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        backend_rev: '2026-12-16-r103',
        sync_version: getMockSyncVersion(db, 'admin'),
        spreadsheet_url: ssUrl,
        root_drive_url: clientDocsRootId ? 'https://drive.google.com/drive/folders/' + clientDocsRootId : '',
        dev_drive_url: 'https://drive.google.com/drive/folders/' + rootDriveId,
        client_docs_root_folder_name: 'Agency Hub Studio \u2014 Proyek & Dokumen Klien',
        client_docs_root_folder_id: clientDocsRootId,
        client_docs_root_url: clientDocsRootId ? 'https://drive.google.com/drive/folders/' + clientDocsRootId : '',
        resolved_admin_email: db.settings.ADMIN_EMAIL || 'mode-lokal@example.com',
        settings: {
          AGENCY_NAME: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
          AGENCY_TAGLINE: db.settings.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE,
          DOCUMENT_ABOUT_ID: db.settings.DOCUMENT_ABOUT_ID || '',
          DOCUMENT_ABOUT_EN: db.settings.DOCUMENT_ABOUT_EN || '',
          DOCUMENT_NUMBER_PREFIX: db.settings.DOCUMENT_NUMBER_PREFIX || 'SA',
          PAYMENT_SAFETY_ID: db.settings.PAYMENT_SAFETY_ID || '',
          PAYMENT_SAFETY_EN: db.settings.PAYMENT_SAFETY_EN || '',
          AGENCY_WHATSAPP: db.settings.AGENCY_WHATSAPP || '',
          ROOT_DRIVE_FOLDER_ID: rootDriveId,
          CLIENT_DOCS_ROOT_FOLDER_ID: clientDocsRootId,
          CLIENT_DOCS_ROOT_FOLDER_NAME: 'Agency Hub Studio \u2014 Proyek & Dokumen Klien',
          SPREADSHEET_ID: ssId,
          SPREADSHEET_URL: ssUrl,
          PUBLIC_REQUEST_ENABLED: db.settings.PUBLIC_REQUEST_ENABLED !== false,
          EMAIL_ENABLED: Boolean(db.settings.EMAIL_ENABLED),
          ADMIN_EMAIL: db.settings.ADMIN_EMAIL || '',
          EMAIL_CLIENT_COPY: Boolean(db.settings.EMAIL_CLIENT_COPY),
          EMAIL_ON_DRAFT: Boolean(db.settings.EMAIL_ON_DRAFT),
          TELEGRAM_ENABLED: Boolean(db.settings.TELEGRAM_ENABLED),
          TELEGRAM_CHAT_ID: db.settings.TELEGRAM_CHAT_ID || '',
          TELEGRAM_ON_DRAFT: Boolean(db.settings.TELEGRAM_ON_DRAFT),
          MAX_UPLOAD_MB: Math.max(1, Math.min(15, Number(db.settings.MAX_UPLOAD_MB || 15) || 15)),
          SLA_RESPONSE_BUSINESS_DAYS: mockClientNumbers(db.settings).sla_response_business_days,
          SLA_REVIEW_BUSINESS_DAYS: mockClientNumbers(db.settings).sla_review_business_days,
          PROPOSAL_VALIDITY_DAYS: mockClientNumbers(db.settings).proposal_validity_days,
          CLIENT_SESSION_MAX_HOURS: mockClientNumbers(db.settings).client_session_max_hours,
          STALE_THRESHOLD_BUSINESS_DAYS: mockClientNumbers(db.settings).stale_threshold_business_days,
          MAGIC_LINK_VALIDITY_DAYS: mockClientNumbers(db.settings).magic_link_validity_days,
          WA_TEMPLATES: resolveMockWaTemplates(db.settings.WA_TEMPLATES_JSON),
          WA_GREETING_NAME_ID: resolveMockWaGreetingNames(db.settings).id,
          WA_GREETING_NAME_EN: resolveMockWaGreetingNames(db.settings).en,
          DEVELOPER_BANK_JSON: bankJsonStr,
          developer_bank: parseBankObj(bankJsonStr),
          has_telegram_token: Boolean(db.settings.TELEGRAM_BOT_TOKEN),
          has_public_passcode: Boolean(db.settings.PUBLIC_REQUEST_PASSCODE_HASH)
        },
        blueprints: db.blueprints,
        invites: (db.invites || []).map(iv => {
          const copy = Object.assign({}, iv);
          copy.has_invite_pin = Boolean(copy.invite_pin);
          delete copy.invite_pin;
          return copy;
        }),
        leads: db.leads,
        projects: safeProjects,
        developer_notifications: mockNotifications(db).slice().reverse(),
        developer_notification_triggers: {
          installed: Boolean(db.settings.MOCK_NOTIF_TRIGGERS_INSTALLED),
          handlers: db.settings.MOCK_NOTIF_TRIGGERS_INSTALLED
            ? ['sendDeveloperMorningSummaryEmail', 'sendDeveloperEveningSummaryEmail'] : [],
          morning_hour_wib: 8, evening_hour_wib: 17,
          delivery: 'developer_email_and_in_app'
        },
        holiday_mode: mockHolidayState(db),
        renewal_reminders: U.evaluateRenewalReminders(safeProjects),
        notification_summary: mockNotificationSummary(db, 'morning', ''),
        submissions: safeSubs,
        invoices: db.invoices,
        assets: db.assets
      };
    }

    if (action === 'adminPreviewPortal') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      saveMockDb(db);
      return buildMockPortalPayload(db, proj, '', true);
    }

    if (action === 'adminResetClientPin') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      const newPin = String(payload.newPin || '').trim() || String(Math.floor(100000 + Math.random() * 900000));
      if (newPin.length < 6) return mockErr('VALIDATION', 'PIN klien minimal 6 karakter.');
      const salt = randomHex(16);
      proj.access_pin_salt = salt;
      proj.access_pin_hash = hashSecretIterative(newPin, salt, 200);
      proj.access_pin_iters = 200;
      proj.has_access_pin = true;
      proj.updated_at = now;
      clearMockLockout(db, 'lock_prj_' + pid);
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid, generated_client_pin: newPin, has_access_pin: true };
    }

    if (action === 'adminGenerateMagicLink') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      if (!proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek ini sedang dinonaktifkan. Aktifkan dulu sebelum membuat magic link.');
      let page = String(payload.page || '').trim().toLowerCase();
      if (['kickoff','proposal','invoice','data','revisi','uat','golive','bast'].indexOf(page) < 0) page = 'kickoff';
      const rawHours = payload.validityHours !== undefined ? payload.validityHours : payload.validity_hours;
      const rawDays = payload.validityDays !== undefined ? payload.validityDays : payload.validity_days;
      let validityHours;
      if (rawHours !== undefined && rawHours !== null && rawHours !== '') {
        validityHours = Math.min(720, Math.max(1, Math.round(Number(rawHours) || 0)));
      } else if (rawDays !== undefined && rawDays !== null && rawDays !== '') {
        validityHours = Math.min(720, Math.max(24, Math.round(Number(rawDays) || 0) * 24));
      } else {
        validityHours = mockClientNumbers(db.settings).magic_link_validity_days * 24;
      }
      const validityDays = validityHours / 24;
      const replaceExisting = payload.replaceExisting === true || payload.replace_existing === true ||
        String(payload.mode || '').toLowerCase() === 'replace';
      const token = randomHex(32);
      const nowMs = Date.now();
      const existing = mockMagicLinks(proj);
      const activeExisting = existing.filter(l => !l.revoked_at_ms && l.expires_at_ms > nowMs);
      if (!replaceExisting && activeExisting.length >= 20) {
        return mockErr('VALIDATION', 'Sudah ada 20 magic link aktif. Cabut link lama atau pilih mode Ganti semua link aktif.');
      }
      let replacedCount = 0;
      let replacedVer = '';
      if (replaceExisting && activeExisting.length) {
        existing.forEach(l => {
          if (!l.revoked_at_ms && l.expires_at_ms > nowMs) { l.revoked_at_ms = nowMs; replacedCount += 1; }
        });
        replacedVer = mockMagicLinkVer(activeExisting[activeExisting.length - 1]);
      }
      const newLink = {
        hash: sha256Hex(token), page: page, created_at_ms: nowMs,
        expires_at_ms: nowMs + validityHours * 60 * 60 * 1000, revoked_at_ms: 0
      };
      const kept = existing
        .filter(l => l.expires_at_ms > nowMs - 7 * 24 * 60 * 60 * 1000).slice(-19);
      kept.push(newLink);
      proj.magic_link_record = Object.assign({}, newLink, { links: kept });
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103',
        project_id: pid, magic_token: token, magic_link_page: page,
        magic_link_created_at_ms: nowMs,
        magic_link_expires_at_ms: proj.magic_link_record.expires_at_ms,
        magic_link_validity_days: validityDays, magic_link_validity_hours: validityHours,
        magic_link_mode: replaceExisting ? 'replace' : 'add',
        replaced_magic_link_count: replacedCount, replaced_magic_link_ver: replacedVer,
        magic_link: mockMagicLinkStatus(proj) };
    }

    if (action === 'adminRevokeMagicLink') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      const links = mockMagicLinks(proj);
      if (!links.length || links.every(l => Boolean(l.revoked_at_ms))) {
        return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103',
          project_id: pid, magic_link: mockMagicLinkStatus(proj) };
      }
      const revokedAt = Date.now();
      links.forEach(l => { if (!l.revoked_at_ms) l.revoked_at_ms = revokedAt; });
      const rec = links[links.length - 1];
      proj.magic_link_record = Object.assign({}, rec, { links: links });
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103',
        project_id: pid, magic_link_ver: mockMagicLinkVer(rec), magic_link: mockMagicLinkStatus(proj) };
    }

    if (action === 'adminRestoreMagicLink') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      const links = mockMagicLinks(proj);
      const ver = String(payload.magicLinkVer || payload.magic_link_ver || '').trim();
      const matched = ver ? links.filter(l => l.revoked_at_ms &&
        l.expires_at_ms > Date.now() && constantTimeEqual(ver, mockMagicLinkVer(l)))[0] : null;
      if (!matched) {
        return mockErr('VALIDATION', 'Link lama sudah tidak bisa dipulihkan. Buat magic link baru.');
      }
      links.forEach(l => {
        if (l.revoked_at_ms === matched.revoked_at_ms && l.expires_at_ms > Date.now()) l.revoked_at_ms = 0;
      });
      proj.magic_link_record = Object.assign({}, links[links.length - 1], { links: links });
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103',
        project_id: pid, magic_link: mockMagicLinkStatus(proj) };
    }

    if (action === 'adminGenerateDocumentPdf') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      const kind = String(payload.kind || '').trim().toLowerCase();
      const folders = { proposal: '01_Brief_&_Proposal', sla: '01_Brief_&_Proposal',
        invoice: '03_Invoices_&_Payments', kwitansi: '03_Invoices_&_Payments',
        bast: '05_Deliverables_BAST', summary: '05_Deliverables_BAST', onesheet: '05_Deliverables_BAST', uat: '05_Deliverables_BAST' };
      if (!folders[kind]) return mockErr('VALIDATION', 'Jenis dokumen tidak dikenal.');
      const html = String(payload.html || '');
      if (!html || html.indexOf('print-doc') < 0 || html.length > 900000) {
        return mockErr('VALIDATION', 'HTML dokumen kosong atau terlalu besar.');
      }
      const sharing = ['link_view', 'private', 'client_email'].indexOf(String(payload.sharing || '').trim()) >= 0
        ? String(payload.sharing).trim() : 'link_view';
      if (sharing === 'client_email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(proj.client_email || ''))) {
        return mockErr('VALIDATION', 'Email klien belum valid untuk berbagi dokumen.');
      }
      // Gerbang validasi fase 2: paritas mock blokir keras backend.
      if (!String(proj.client_name || '').trim()) {
        return mockErr('DOC_GATE', 'Nama klien kosong — dokumen tidak boleh terbit.');
      }
      const gateInvNo = String(payload.invoiceNo || payload.invoice_no || '').trim();
      const gateDocNo = String(payload.docNo || payload.doc_no || '').trim();
      if (kind === 'kwitansi' || kind === 'invoice') {
        const gateInv = (db.invoices || []).find(x => x.project_id === pid &&
          (x.invoice_no === gateInvNo || x.invoice_no === gateDocNo)) || null;
        if (kind === 'kwitansi' && (!gateInv || String(gateInv.status || '').toUpperCase() !== 'PAID')) {
          return mockErr('DOC_GATE', 'Kwitansi hanya untuk invoice yang sudah lunas (PAID).');
        }
        if (gateInv && Array.isArray(gateInv.items) && gateInv.items.length && Number(gateInv.grand_total) > 0) {
          const itemSub = gateInv.items.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unit_price) || 0), 0);
          const sub = Number(gateInv.subtotal) || itemSub;
          const computed = Math.max(0, sub - (Number(gateInv.discount) || 0)) * (1 + (Number(gateInv.tax_pct) || 0) / 100);
          if (Math.abs(computed - Number(gateInv.grand_total)) > 1) {
            return mockErr('DOC_GATE', 'Total invoice tidak cocok dengan rincian item. Perbaiki invoice dulu.');
          }
        }
      }
      if (kind === 'onesheet') {
        const snap = payload.snapshot || {};
        const liveGate = String(snap.live_url || ((proj.milestones || {}).urls || {}).live || '').trim();
        const warrGate = String(snap.warranty_end_date ||
          (proj.project_config && proj.project_config.warranty_end_date) || '').trim();
        const warrNaGate = Boolean(snap.warranty_na ||
          U.normalizeRenewalNa(proj.project_config && proj.project_config.renewal_na,
            proj.project_config || {}).warranty);
        if (!liveGate) return mockErr('DOC_GATE', 'Tautan live kosong — ringkasan satu halaman tidak boleh terbit.');
        if (!warrGate && !warrNaGate) return mockErr('DOC_GATE', 'Tanggal akhir garansi kosong — ringkasan satu halaman tidak boleh terbit.');
      }
      if (String(payload.statusLabel || '').toUpperCase() === 'FINAL' &&
          (html.indexOf('Belum ditandatangani') >= 0 || html.indexOf('Not signed yet') >= 0)) {
        return mockErr('DOC_GATE', 'Dokumen FINAL tidak boleh terbit tanpa tanda tangan klien tercatat.');
      }
      // Fase 4: syarat FINAL BAST/UAT ditegakkan juga di mock.
      if (String(payload.statusLabel || '').toUpperCase() === 'FINAL' &&
          (kind === 'bast' || kind === 'uat')) {
        const cfgM = proj.project_config || {};
        const chkM = cfgM.checklists || {};
        const statesM = proj.latest_states || {};
        if (kind === 'bast') {
          const bp = (statesM.bast && statesM.bast.payload) || {};
          const itemsM = Array.isArray(chkM.bast) ? chkM.bast : [];
          const checksM = Array.isArray(bp.checks) ? bp.checks : [];
          if (!String(bp.receiverName || '').trim() || !String(bp.receiverRole || '').trim() ||
              !itemsM.length || checksM.length < itemsM.length ||
              !checksM.slice(0, itemsM.length).every(Boolean)) {
            return mockErr('DOC_GATE', 'BAST FINAL ditolak: nama/jabatan penerima dan daftar periksa serah terima harus lengkap dulu.');
          }
        } else {
          const up = (statesM.uat && statesM.uat.payload) || {};
          const cfgCasesM = Array.isArray(chkM.uat_cases) ? chkM.uat_cases : [];
          const casesM = Array.isArray(up.cases) ? up.cases : [];
          if (!cfgCasesM.length || casesM.length < cfgCasesM.length ||
              !casesM.slice(0, cfgCasesM.length).every(x => String((x && x.status) || '').toUpperCase() === 'PASS')) {
            return mockErr('DOC_GATE', 'UAT FINAL ditolak: belum semua kasus uji PASS.');
          }
        }
      }
      if (!proj.project_config) proj.project_config = {};
      if (!Array.isArray(proj.project_config.generated_documents)) proj.project_config.generated_documents = [];
      const docs = proj.project_config.generated_documents;
      const invoiceNo = String(payload.invoiceNo || payload.invoice_no || '').trim();
      const docNo = String(payload.docNo || payload.doc_no || '').trim();
      const same = docs.filter(d => {
        if (d.kind !== kind) return false;
        if (kind !== 'invoice' && kind !== 'kwitansi') return true;
        if (d.invoice_no && (d.invoice_no === invoiceNo || d.invoice_no === docNo)) return true;
        if (d.doc_no && (d.doc_no === invoiceNo || d.doc_no === docNo)) return true;
        return !d.invoice_no && !d.doc_no;
      });
      const revisionReason = String(payload.revisionReason || payload.revision_reason || '').trim().slice(0, 240);
      if (same.length && !revisionReason) {
        return mockErr('VALIDATION', 'Alasan revisi wajib diisi saat membuat versi dokumen baru.');
      }
      const autoUpdate = payload.autoUpdate === true || payload.auto_update === true;
      const sourceHash = String(payload.sourceHash || payload.source_hash || '').trim().toLowerCase();
      const latestSame = same.slice().sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0))[0] || null;
      let autoPolicy = 'manual';
      if (autoUpdate) {
        if (!latestSame) return mockErr('VALIDATION', 'Auto-update hanya untuk dokumen yang sudah pernah dibuat.');
        if (!/^[a-f0-9]{64}$/.test(sourceHash)) return mockErr('VALIDATION', 'Hash data sumber auto-update tidak valid.');
        if (latestSame.source_hash && latestSame.source_hash === sourceHash) {
          return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-19-r120',
            project_id: pid, document: latestSame, auto_policy: 'unchanged', auto_skipped: true,
            generated_documents: docs.slice() };
        }
        const invForPolicy = (kind === 'invoice' || kind === 'kwitansi')
          ? (db.invoices || []).find(x => x.project_id === pid &&
              (x.invoice_no === invoiceNo || x.invoice_no === docNo)) : null;
        const revStatus = String(((proj.review_status || {}).proposal || {}).status || '').toUpperCase();
        const locked = kind === 'kwitansi' ||
          (kind === 'proposal' && (revStatus === 'APPROVED' || proj.proposal_finalized === true)) ||
          (kind === 'invoice' && invForPolicy && String(invForPolicy.status || '').toUpperCase() === 'PAID');
        if (locked) return mockErr('DOC_LOCKED', 'Dokumen sudah disetujui/dibayar dan tidak diperbarui otomatis. Gunakan addendum atau invoice baru.');
        autoPolicy = latestSame.send_prepared_at ? 'sent_pending_resend' : 'unsent_auto';
      }
      if ((payload.replaceInPlace === true || payload.replace_in_place === true) && !autoUpdate) {
        const replaceId = String(payload.replaceDocumentId || payload.replace_document_id || '').trim();
        const target = (replaceId ? same.find(d => d.id === replaceId) : latestSame) || null;
        if (!target || !target.drive_file_id) {
          return mockErr('VALIDATION', 'Dokumen yang mau diperbarui di file yang sama tidak ditemukan. Buat PDF dulu.');
        }
        target.generated_at = now;
        target.replaced_in_place_at = now;
        target.in_place_revisions = (Number(target.in_place_revisions) || 0) + 1;
        target.revision_reason = revisionReason;
        target.title = String(payload.title || target.title);
        target.doc_no = docNo || target.doc_no;
        target.invoice_no = invoiceNo || target.invoice_no;
        if (/^[A-Za-z0-9]{16,80}$/.test(String(payload.verifyToken || ''))) {
          target.verify_hash = sha256Hex(String(payload.verifyToken));
        }
        target.status_label = String(payload.statusLabel || '').slice(0, 40);
        target.status_label_en = String(payload.statusLabelEn || '').slice(0, 40);
        if (/^[a-f0-9]{64}$/.test(sourceHash)) target.source_hash = sourceHash;
        target.auto_generated = false;
        target.pending_resend = false;
        target.has_stamp = true;
        if (Number(payload.standardVersion || payload.standard_version) > 0) {
          target.standard_version = Math.round(Number(payload.standardVersion || payload.standard_version));
        }
        if (String(payload.templateVersion || payload.template_version || '').trim()) {
          target.template_version = String(payload.templateVersion || payload.template_version).trim().slice(0, 40);
        }
        if (String(payload.gateOverrideReason || payload.gate_override_reason || '').trim()) {
          target.gate_override = { reason: String(payload.gateOverrideReason || payload.gate_override_reason).trim().slice(0, 240), at: now, actor: 'Sigit' };
        }
        if (payload.snapshot) target.snapshot = JSON.parse(JSON.stringify(payload.snapshot));
        const hoSyncMockR = syncMockHandoverAfterDocument(proj, target, now);
        bumpMockSyncVersion(db, pid);
        saveMockDb(db);
        return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-19-r125',
          project_id: pid, document: target, auto_policy: 'replaced_in_place',
          replaced_in_place: true, superseded_versions: [], revoked_versions: [],
          revoke_warnings: [],
          handover: hoSyncMockR ? hoSyncMockR.handover : null,
          handover_synced: hoSyncMockR ? hoSyncMockR.synced : null,
          handover_sync_warning: hoSyncMockR ? hoSyncMockR.warning : '',
          generated_documents: docs.slice() };
      }
      const version = same.reduce((mx, d) => Math.max(mx, Number(d.version) || 0), 0) + 1;
      const baseName = String(payload.filename || ('Dokumen-' + pid)).replace(/\.pdf$/i, '')
        .replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || ('Dokumen-' + pid);
      const fileId = 'mockdoc' + randomHex(10);
      const meta = {
        id: 'DOC-' + randomHex(5).toUpperCase(), kind, doc_no: docNo,
        title: String(payload.title || kind), file_name: baseName + '-v' + version + '.pdf',
        drive_file_id: fileId,
        drive_url: 'https://drive.google.com/file/d/' + fileId + '/view?usp=sharing',
        folder_name: folders[kind], version, sharing,
        generated_at: now, generated_by: 'Sigit', invoice_no: invoiceNo,
        project_name: String(payload.projectName || payload.project_name || '').slice(0, 120),
        verify_hash: /^[A-Za-z0-9]{16,80}$/.test(String(payload.verifyToken || '')) ? sha256Hex(String(payload.verifyToken)) : '',
        status_label: String(payload.statusLabel || '').slice(0, 40),
        status_label_en: String(payload.statusLabelEn || '').slice(0, 40),
        revision_reason: revisionReason, superseded_by: 0, superseded_at: '',
        source_hash: /^[a-f0-9]{64}$/.test(sourceHash) ? sourceHash : '',
        auto_generated: autoUpdate, send_prepared_at: '',
        pending_resend: autoPolicy === 'sent_pending_resend',
        has_stamp: true,
        standard_version: Math.max(0, Math.round(Number(payload.standardVersion || payload.standard_version) || 0)),
        template_version: String(payload.templateVersion || payload.template_version || '').trim().slice(0, 40),
        gate_override: String(payload.gateOverrideReason || payload.gate_override_reason || '').trim()
          ? { reason: String(payload.gateOverrideReason || payload.gate_override_reason).trim().slice(0, 240), at: now, actor: 'Sigit' } : null,
        snapshot: payload.snapshot ? JSON.parse(JSON.stringify(payload.snapshot)) : null
      };
      const supersededVersions = [];
      const revokedVersions = [];
      // Bawaan: versi baru menggantikan + mencabut berbagi versi lama;
      // hanya pilihan eksplisit false yang mempertahankannya.
      const revokePrevious = payload.revokePrevious !== false &&
        payload.revoke_previous !== false;
      same.forEach(old => {
        old.superseded_by = version;
        old.superseded_at = now;
        supersededVersions.push(old.version);
        if (revokePrevious && old.sharing !== 'private') {
          old.sharing = 'private';
          revokedVersions.push(old.version);
        }
      });
      docs.push(meta);
      const hoSyncMock = syncMockHandoverAfterDocument(proj, meta, now);
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      if (!db.settings.CLIENT_DOCS_ROOT_FOLDER_ID) db.settings.CLIENT_DOCS_ROOT_FOLDER_ID = 'mock_client_docs_root';
      if (!proj.drive_folder_id) proj.drive_folder_id = 'mock_project_folder_' + pid;
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r111',
        project_id: pid, document: meta, auto_policy: autoPolicy, generated_documents: docs.slice(),
        superseded_versions: supersededVersions, revoked_versions: revokedVersions, revoke_warnings: [],
        handover: hoSyncMock ? hoSyncMock.handover : null,
        handover_synced: hoSyncMock ? hoSyncMock.synced : null,
        handover_sync_warning: hoSyncMock ? hoSyncMock.warning : '',
        project_drive_folder_id: proj.drive_folder_id,
        client_docs_root_folder_id: db.settings.CLIENT_DOCS_ROOT_FOLDER_ID,
        client_docs_root_folder_name: 'Agency Hub Studio \u2014 Proyek & Dokumen Klien',
        client_docs_root_url: 'https://drive.google.com/drive/folders/' + db.settings.CLIENT_DOCS_ROOT_FOLDER_ID };
    }

    if (action === 'adminMarkDocumentSendPrepared') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      const docs = (proj.project_config && proj.project_config.generated_documents) || [];
      const meta = docs.find(d => d.id === String(payload.documentId || payload.document_id || payload.id || ''));
      if (!meta) return mockErr('NOT_FOUND', 'Dokumen tidak ditemukan.');
      meta.send_prepared_at = now;
      meta.pending_resend = false;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-19-r120',
        project_id: pid, document: meta, generated_documents: docs.slice() };
    }

    if (action === 'adminSetDocumentSharing') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      const sharing = String(payload.sharing || '').trim();
      if (['link_view', 'private', 'client_email'].indexOf(sharing) < 0) {
        return mockErr('VALIDATION', 'Mode berbagi dokumen tidak dikenal.');
      }
      if (sharing === 'client_email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(proj.client_email || ''))) {
        return mockErr('VALIDATION', 'Email klien belum valid untuk berbagi dokumen.');
      }
      const docs = (proj.project_config && proj.project_config.generated_documents) || [];
      const meta = docs.find(d => d.id === String(payload.documentId || payload.document_id || payload.id || ''));
      if (!meta) return mockErr('NOT_FOUND', 'Dokumen tidak ditemukan.');
      meta.sharing = sharing;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103',
        project_id: pid, document: meta, generated_documents: docs.slice() };
    }


    if (action === 'adminPrepareDocumentHandover') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      const sharing = ['link_view', 'client_email'].indexOf(String(payload.sharing || '').trim()) >= 0
        ? String(payload.sharing).trim() : 'link_view';
      if (sharing === 'client_email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(proj.client_email || ''))) {
        return mockErr('VALIDATION', 'Email klien belum valid untuk berbagi folder final.');
      }
      const latestStates = {};
      Object.keys(db.latestStates || {}).forEach(k => {
        if (k.startsWith(pid + '__')) latestStates[k.slice(pid.length + 2)] = db.latestStates[k];
      });
      const check = U.evaluateDocumentHandover({
        project: proj,
        invoices: (db.invoices || []).filter(x => x.project_id === pid),
        submissions: db.submissions || [],
        latestStates,
        proposalFinalized: isMockProposalFinalized(db, proj)
      });
      if (!check.allSafe) {
        return mockErr('HANDOVER_NOT_READY',
          'Serah terima belum aman: ' + check.blockers.map(b => b.kind + ' ' + b.status).join('; ') + '.',
          { blockers: check.blockers });
      }
      {
        const gatesHo = mockStageGates(db, proj);
        const missingHo = [];
        if (gatesHo.handover.uat_applicable && !gatesHo.handover.uat_pass) {
          missingHo.push({ code: 'uat_pass',
            label_id: 'UAT lolos (semua kasus PASS, disetujui klien)',
            stage_title: 'Serah Terima', gate_type: 'hard_full' });
        }
        gatesHo.handover.signed_missing.forEach(code => missingHo.push({
          code, label_id: code, stage_title: 'Serah Terima', gate_type: 'hard_full' }));
        if (gatesHo.handover.applicable) {
          gatesHo.renewal.missing.forEach(k => missingHo.push({
            code: 'renewal_' + k, label_id: 'Tanggal akhir ' + k + ' tercatat',
            stage_title: 'Serah Terima', gate_type: 'hard_full' }));
        }
        if (missingHo.length) return mockStageGateError(missingHo, 'hard_full');
      }
      if (!proj.project_config) proj.project_config = {};
      const existing = proj.project_config.document_handover || null;
      const sameDocs = existing && existing.sharing === sharing &&
        existing.documents.length === check.documents.length &&
        existing.documents.every((d, i) => d.document_id === check.documents[i].id &&
          Number(d.version) === Number(check.documents[i].version));
      if (sameDocs) {
        return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-19-r124',
          project_id: pid, handover: existing, already_prepared: true };
      }
      const packageVersion = existing ? Number(existing.package_version || 1) + 1 : 1;
      const folderName = '06_Serah_Terima_Final' + (packageVersion > 1 ? '_v' + packageVersion : '');
      const folderId = 'mock_handover_' + randomHex(8);
      const copied = check.documents.map((meta, idx) => {
        const copiedId = 'mock_handover_doc_' + randomHex(8);
        const cleanName = String(idx + 1).padStart(2, '0') + '-' +
          String(meta.file_name || (meta.kind + '.pdf')).replace(/[\\/:*?"<>|]+/g, '-');
        return { kind: meta.kind, document_id: meta.id, doc_no: meta.doc_no || '',
          title: meta.title || meta.kind, file_name: cleanName, version: meta.version,
          invoice_no: meta.invoice_no || '', drive_file_id: meta.drive_file_id,
          drive_url: meta.drive_url, copied_file_id: copiedId,
          copied_url: 'https://drive.google.com/file/d/' + copiedId + '/view?usp=sharing' };
      });
      const history = existing && Array.isArray(existing.history) ? existing.history.slice() : [];
      history.push({ at: now, event: existing ? 'package_replaced' : 'prepared', actor: 'Sigit',
        note: folderName + ' · ' + copied.length + ' dokumen versi terbaru' });
      const handover = { id: 'HND-' + randomHex(5).toUpperCase(), package_version: packageVersion,
        status: 'prepared', sharing, folder_id: folderId, folder_name: folderName,
        folder_url: 'https://drive.google.com/drive/folders/' + folderId,
        documents: copied, prepared_at: now, prepared_by: 'Sigit',
        send_prepared_at: '', received_at: '', received_by_name: '', history: history.slice(-30) };
      proj.project_config.document_handover = handover;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-19-r124',
        project_id: pid, handover,
        checklist: check.items.map(x => ({ kind: x.kind, status: x.status, safe: x.safe })) };
    }

    if (action === 'adminMarkHandoverSendPrepared') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      const handover = proj.project_config && proj.project_config.document_handover;
      if (!handover) return mockErr('NOT_FOUND', 'Paket serah terima final belum disiapkan.');
      {
        const gatesSend = mockStageGates(db, proj);
        const missingSend = [];
        if (gatesSend.handover.uat_applicable && !gatesSend.handover.uat_pass) {
          missingSend.push({ code: 'uat_pass',
            label_id: 'UAT lolos (semua kasus PASS, disetujui klien)',
            stage_title: 'Serah Terima', gate_type: 'hard_full' });
        }
        gatesSend.handover.signed_missing.forEach(code => missingSend.push({
          code, label_id: code, stage_title: 'Serah Terima', gate_type: 'hard_full' }));
        if (!gatesSend.handover.package_fresh) {
          missingSend.push({ code: 'final_package',
            label_id: 'Folder final lengkap & versi terbaru',
            stage_title: 'Serah Terima', gate_type: 'hard_full' });
        }
        if (missingSend.length) return mockStageGateError(missingSend, 'hard_full');
      }
      if (handover.status !== 'received') {
        handover.status = 'send_prepared';
        handover.send_prepared_at = now;
        handover.history = (handover.history || []).concat([{ at: now, event: 'send_prepared',
          actor: 'Sigit', note: 'Pesan WhatsApp folder final + portal disiapkan' }]).slice(-30);
        bumpMockSyncVersion(db, pid);
        saveMockDb(db);
      }
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-19-r124',
        project_id: pid, handover };
    }

    if (action === 'confirmDocumentHandoverReceipt') {
      const sess = verifyMockSession(db, 'client', payload.clientToken);
      if (!sess) return mockErr('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN kembali.', { authExpired: true });
      const proj = db.projects[sess.rec.project_id];
      if (!proj || !proj.is_portal_active) return mockErr('PORTAL_DISABLED', 'Portal proyek sedang dinonaktifkan.');
      const handover = proj.project_config && proj.project_config.document_handover;
      if (!handover) return mockErr('NOT_FOUND', 'Paket serah terima final belum disiapkan studio.');
      if (handover.status !== 'received') {
        const name = String(payload.receivedByName || payload.received_by_name || proj.client_name || 'Klien')
          .replace(/\s+/g, ' ').trim().slice(0, 120);
        handover.status = 'received';
        handover.received_at = now;
        handover.received_by_name = name;
        handover.history = (handover.history || []).concat([{ at: now, event: 'received', actor: name,
          note: 'Klien mengonfirmasi menerima folder dokumen final' }]).slice(-30);
        bumpMockSyncVersion(db, proj.project_id);
        saveMockDb(db);
      }
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-19-r124',
        project_id: proj.project_id, handover };
    }

    if (action === 'adminCreateInvite') {
      const code = nextMockSeq(db.invites, 'invite_code', 'INVREQ');
      const token = randomHex(16);
      const inv = payload.invite || {};
      const customPin = String(inv.invite_pin || '').replace(/[^\dA-Za-z]/g, '').slice(0, 12);
      const invitePin = customPin.length >= 4 ? customPin : String(Math.floor(100000 + Math.random() * 900000));
      db.invites.unshift({
        invite_code: code,
        invite_token: token,
        invite_pin: encodeMockInvitePin(invitePin),
        prospect_name: String(inv.prospect_name || '').trim(),
        prospect_email: String(inv.prospect_email || '').trim(),
        prospect_wa: String(inv.prospect_wa || '').trim(),
        preset_blueprint_id: String(inv.preset_blueprint_id || 'COMPANY_PROFILE').trim().toUpperCase(),
        custom_note: String(inv.custom_note || '').trim(),
        status: 'OPEN',
        created_at: now,
        used_at: ''
      });
      bumpMockSyncVersion(db, '__ADMIN_ONLY__');
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, invite_code: code, invite_token: token, invite_pin: invitePin, created_at: now };
    }

    if (action === 'adminUpdateInvite') {
      const inv = payload.invite || payload;
      const code = String(payload.inviteCode || inv.invite_code || '').trim().toUpperCase();
      const rec = (db.invites || []).find(x => x.invite_code === code);
      if (!rec) return mockErr('NOT_FOUND', 'Undangan tidak ditemukan.');
      if (inv.prospect_name !== undefined) rec.prospect_name = String(inv.prospect_name || '').trim();
      if (inv.prospect_email !== undefined) rec.prospect_email = String(inv.prospect_email || '').trim();
      if (inv.prospect_wa !== undefined) rec.prospect_wa = String(inv.prospect_wa || '').trim();
      if (inv.preset_blueprint_id !== undefined) rec.preset_blueprint_id = String(inv.preset_blueprint_id || 'COMPANY_PROFILE').trim().toUpperCase();
      if (inv.custom_note !== undefined) rec.custom_note = String(inv.custom_note || '').trim();
      if (inv.status && rec.status !== 'USED') {
        const st = String(inv.status).trim().toUpperCase();
        if (st === 'OPEN' || st === 'EXPIRED') rec.status = st;
      }
      bumpMockSyncVersion(db, '__ADMIN_ONLY__');
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103', invite_code: code, status: rec.status };
    }

    if (action === 'adminDeleteInvite') {
      const code = String(payload.inviteCode || payload.invite_code || '').trim().toUpperCase();
      const before = (db.invites || []).length;
      db.invites = (db.invites || []).filter(x => x.invite_code !== code);
      if (db.invites.length === before) return mockErr('NOT_FOUND', 'Undangan tidak ditemukan.');
      bumpMockSyncVersion(db, '__ADMIN_ONLY__');
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103', deleted_invite_code: code };
    }

    if (action === 'adminUpdateLeadStatus') {
      const lead = (db.leads || []).find(l => l.request_id === String(payload.requestId || '').trim().toUpperCase());
      if (!lead) return mockErr('NOT_FOUND', 'Lead tidak ditemukan.');
      const st = String(payload.status || 'FOLLOW_UP').trim().toUpperCase();
      if (['NEW', 'FOLLOW_UP', 'CONVERTED', 'ARCHIVED'].indexOf(st) === -1) {
        return mockErr('VALIDATION', 'Status lead tidak valid.');
      }
      lead.status = st;
      bumpMockSyncVersion(db, '__ADMIN_ONLY__');
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, request_id: lead.request_id, status: lead.status };
    }

    if (action === 'adminUpdateLead') {
      const lData = payload.lead || payload;
      const reqId = String(payload.requestId || lData.request_id || '').trim().toUpperCase();
      const lead = (db.leads || []).find(l => l.request_id === reqId);
      if (!lead) return mockErr('NOT_FOUND', 'Permintaan tidak ditemukan.');
      const clientName = String(lData.client_name !== undefined ? lData.client_name : lead.client_name).trim();
      const briefSummary = String(lData.brief_summary !== undefined ? lData.brief_summary : lead.brief_summary).trim();
      if (!clientName) return mockErr('VALIDATION', 'Nama calon klien wajib diisi.');
      if (!briefSummary) return mockErr('VALIDATION', 'Ringkasan kebutuhan proyek wajib diisi.');
      lead.client_name = clientName;
      if (lData.company_name !== undefined) lead.company_name = String(lData.company_name || '').trim();
      if (lData.client_email !== undefined) lead.client_email = String(lData.client_email || '').trim();
      if (lData.client_wa !== undefined) lead.client_wa = String(lData.client_wa || '').trim();
      if (lData.blueprint_id !== undefined) lead.blueprint_id = String(lData.blueprint_id || 'COMPANY_PROFILE').trim().toUpperCase();
      if (lData.project_type !== undefined) lead.project_type = String(lData.project_type || '').trim() || lead.project_type;
      if (lData.target_deadline !== undefined) lead.target_deadline = String(lData.target_deadline || '').trim();
      lead.brief_summary = briefSummary;
      lead.payload = Object.assign({}, lead.payload || {});
      if (lData.goals !== undefined) lead.payload.goals = String(lData.goals || '').trim();
      if (lData.reference_urls !== undefined) lead.payload.reference_urls = String(lData.reference_urls || '').trim();
      if (lData.existing_domain !== undefined) lead.payload.existing_domain = String(lData.existing_domain || '').trim();
      if (lData.industry !== undefined) lead.payload.industry = String(lData.industry || '').trim();
      lead.payload.is_custom_service = lead.blueprint_id === 'CUSTOM_BLANK';
      bumpMockSyncVersion(db, '__ADMIN_ONLY__');
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103', lead };
    }

    if (action === 'adminDeleteLead') {
      const reqId = String(payload.requestId || payload.request_id || '').trim().toUpperCase();
      const before = (db.leads || []).length;
      db.leads = (db.leads || []).filter(l => l.request_id !== reqId);
      if (db.leads.length === before) return mockErr('NOT_FOUND', 'Permintaan tidak ditemukan.');
      bumpMockSyncVersion(db, '__ADMIN_ONLY__');
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103', deleted_request_id: reqId };
    }

    if (action === 'adminConvertLeadToProject') {
      const lead = (db.leads || []).find(l => l.request_id === String(payload.requestId || '').trim().toUpperCase());
      if (!lead) return mockErr('NOT_FOUND', 'Lead tidak ditemukan.');
      if (lead.converted_project_id && db.projects[lead.converted_project_id]) {
        const existingP = db.projects[lead.converted_project_id];
        return {
          ok: true,
          backend_version: C.APP_VERSION,
          project_id: existingP.project_id,
          access_token: existingP.access_token,
          has_access_pin: true,
          active_pages: existingP.active_pages,
          already_converted: true
        };
      }
      const opts = payload.options || {};
      const customPid = String(opts.project_id || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (customPid && db.projects[customPid]) {
        return mockErr('CONFLICT', 'Kode proyek ' + customPid + ' sudah digunakan.');
      }
      const existingList = Object.keys(db.projects).map(k => ({ project_id: k }));
      const pid = customPid || nextMockSeq(existingList, 'project_id', 'PRJ');
      const bpId = String(opts.blueprint_id || lead.blueprint_id || 'COMPANY_PROFILE').trim().toUpperCase();
      const bp = (db.blueprints || []).find(b => b.blueprint_id === bpId) || db.blueprints[0];
      if (!(db.blueprints || []).some(b => b.blueprint_id === bpId)) return mockErr('VALIDATION', 'Template layanan tidak dikenali.');
      const journey = C.blueprintJourney ? C.blueprintJourney(bp) : null;
      const activePages = journey ? C.activePagesForBlueprint(bpId, bp)
        : Object.assign({}, C.activePagesForBlueprint(bpId, bp), opts.active_pages || {});

      const pinProvided = String(opts.access_pin || '').trim();
      if (pinProvided && pinProvided.length < 6) {
        return mockErr('VALIDATION', 'PIN klien minimal 6 karakter.');
      }
      const effectivePin = pinProvided || String(Math.floor(100000 + Math.random() * 900000));
      const salt = randomHex(16);
      const accessToken = randomHex(16);
      const yearStr = String(new Date().getFullYear());

      db.projects[pid] = {
        project_id: pid,
        access_token: accessToken,
        source_request_id: lead.request_id,
        blueprint_id: bpId,
        client_name: lead.company_name || lead.client_name || pid,
        client_email: lead.client_email || '',
        client_wa: lead.client_wa || '',
        access_pin_salt: salt,
        access_pin_hash: hashSecretIterative(effectivePin, salt, 200),
        access_pin_iters: 200,
        has_access_pin: true,
        is_portal_active: true,
        active_pages: activePages,
        commercial: {
          sow_number: 'SOW/' + pid + '/' + yearStr,
          developer_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
          developer_contact: db.settings.AGENCY_WHATSAPP || '',
          client_wa: lead.client_wa || '',
          package_price: String((function () {
            const asked = String(opts.package_price || '').trim();
            const total = journey ? C.pricingLinesTotal(journey.pricing_lines) : 0;
            if (total > 0 && (!asked || asked === bp.default_price || /ditentukan setelah discovery/i.test(asked))) {
              return 'Rp ' + String(total).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
            }
            return asked || bp.default_price || 'Ditentukan Setelah Discovery Brief';
          })()),
          dp_percent: String(opts.dp_percent || bp.default_dp_percent || 'DP 50% / Pelunasan 50%'),
          timeline_note: String(opts.timeline_note || lead.target_deadline || bp.default_timeline || 'Menyesuaikan Hasil Discovery Brief'),
          payment_terms: String(opts.payment_terms || [
            '1. Pembayaran dilakukan sesuai tahapan dan nominal resmi pada halaman Tagihan & Invoice.',
            '2. Pengerjaan proyek dimulai setelah tahap Uang Muka (DP) terverifikasi.',
            '3. Penambahan fitur besar atau perubahan di luar ruang lingkup proposal dicatat melalui halaman Permintaan Perubahan dan disepakati bersama terlebih dahulu.',
            '4. Pelunasan wajib diselesaikan sebelum serah terima akhir hasil layanan, kecuali disepakati lain secara tertulis.'
          ].join('\n')).trim(),
          brief_notes: lead.brief_summary || '',
          price_agreed: false
        },
        project_config: Object.assign({}, (function () {
          const cust = C.getBlueprintCustomization ? C.getBlueprintCustomization(bp.blueprint_id, bp) : null;
          return cust ? {
            family: cust.family, family_label: cust.family_label,
            invoice_model: cust.invoice_model, invoice_label: cust.invoice_label,
            workflow_stages: cust.stages, intake_fields: cust.intake_fields,
            routing_question: cust.routing_question, page_labels: cust.page_labels
          } : {};
        })(), {
          project_language: U.normalizeProjectLanguage(opts.project_language || opts.language),
          brief_answers: (lead.payload && lead.payload.brief_answers) || {},
          routing_answer: (lead.payload && lead.payload.routing_answer) || '',
          in_scope: bp.scope.in_scope.slice(),
          out_scope: bp.scope.out_scope.slice(),
          deliverables: bp.scope.deliverables.map(x => Object.assign({}, x)),
          data_blocks: bp.data_blocks.slice(),
          checklists: JSON.parse(JSON.stringify(bp.checklists)),
          custom_journey: journey,
          documents_plan: journey ? journey.documents : [],
          pricing_lines: journey ? journey.pricing_lines : [],
          maintenance_plan: journey ? journey.maintenance : null,
          addon_offer: (journey && journey.maintenance && journey.maintenance.offered)
            ? U.normalizeAddonOffer({ configured: true, items: { assistance: { offered: true } } })
            : U.normalizeAddonOffer(null)
        }),
        milestones: { urls: { staging: '', live: '', design: '', admin: '' }, phases: C.milestonesForBlueprint(bp.blueprint_id, bp) },
        review_status: {},
        drive_folder_id: 'mock_prj_' + pid,
        updated_at: now
      };
      lead.status = 'CONVERTED';
      lead.converted_project_id = pid;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      const resp = {
        ok: true,
        backend_version: C.APP_VERSION,
        project_id: pid,
        access_token: accessToken,
        has_access_pin: true,
        drive_folder_id: 'mock_prj_' + pid,
        active_pages: activePages
      };
      if (!pinProvided) resp.generated_client_pin = effectivePin;
      return resp;
    }

    if (action === 'adminSaveProject') {
      const p = payload.project || {};
      const rawPid = String(p.project_id || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!rawPid) return mockErr('VALIDATION', 'Kode proyek wajib diisi.');
      const prev = db.projects[rawPid] || null;
      const proposalLocked = prev ? isMockProposalFinalized(db, prev) : false;
      let nextBpId = p.blueprint_id || (prev && prev.blueprint_id) || 'COMPANY_PROFILE';
      if (proposalLocked && prev && prev.blueprint_id && nextBpId !== prev.blueprint_id) {
        return mockErr('VALIDATION', 'Proposal proyek ini sudah disetujui dan dikirim final, sehingga template layanan & ruang lingkup proposal tidak dapat diubah kembali kecuali status review dibuka ke Perlu Revisi di Tab 5.');
      }
      if (proposalLocked && prev && prev.blueprint_id) nextBpId = prev.blueprint_id;
      const bp = (db.blueprints || []).find(b => b.blueprint_id === nextBpId) || db.blueprints[0];
      const activePages = p.active_pages || (prev && prev.active_pages) || {
        kickoff: true, proposal: true, revisi: false, data: true, invoice: true, uat: false, golive: false, bast: false
      };

      const rawPin = String(p.access_pin || '').trim();
      if (rawPin && rawPin.length < 6) {
        return mockErr('VALIDATION', 'PIN klien minimal 6 karakter.');
      }

      let nextDriveFolderId = (prev && prev.drive_folder_id !== undefined) ? String(prev.drive_folder_id || '').trim() : ('mock_prj_' + rawPid);
      if (p.drive_folder_id !== undefined) {
        const rawD = String(p.drive_folder_id || '').trim();
        if (!rawD) {
          nextDriveFolderId = '';
        } else {
          const mF = rawD.match(/\/folders\/([a-zA-Z0-9_-]{10,})/) || rawD.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
          const dId = mF ? mF[1] : (/^[a-zA-Z0-9_-]{10,}$/.test(rawD) ? rawD : '');
          if (!dId) {
            return mockErr('VALIDATION', 'Format link atau ID Folder Google Drive proyek tidak valid.');
          }
          nextDriveFolderId = dId;
        }
      }
      let generatedPin = '';
      let salt = prev ? prev.access_pin_salt : '';
      let pinHash = prev ? prev.access_pin_hash : '';
      if (rawPin) {
        salt = randomHex(16);
        pinHash = hashSecretIterative(rawPin, salt, 200);
      } else if (!prev || !pinHash) {
        generatedPin = String(Math.floor(100000 + Math.random() * 900000));
        salt = randomHex(16);
        pinHash = hashSecretIterative(generatedPin, salt, 200);
      }

      const accessToken = (prev && prev.access_token) ? prev.access_token : randomHex(16);
      const isActive = p.is_portal_active !== undefined ? Boolean(p.is_portal_active) : (prev ? prev.is_portal_active : true);

      const nextCfg = p.project_config || (prev && prev.project_config) || {
        in_scope: bp.scope.in_scope.slice(),
        out_scope: bp.scope.out_scope.slice(),
        deliverables: bp.scope.deliverables.map(x => Object.assign({}, x)),
        data_blocks: bp.data_blocks.slice(),
        checklists: JSON.parse(JSON.stringify(bp.checklists)),
        margin_notes: [],
        is_archived: false,
        archived_at: ''
      };
      if (prev && prev.project_config) {
        if (!Array.isArray(nextCfg.margin_notes)) {
          nextCfg.margin_notes = Array.isArray(prev.project_config.margin_notes) ? prev.project_config.margin_notes.slice() : [];
        }
        nextCfg.shared_deliverables = Array.isArray(prev.project_config.shared_deliverables)
          ? prev.project_config.shared_deliverables.map(x => Object.assign({}, x)) : [];
        nextCfg.generated_documents = Array.isArray(prev.project_config.generated_documents)
          ? prev.project_config.generated_documents.map(x => Object.assign({}, x)) : [];
        nextCfg.document_handover = prev.project_config.document_handover
          ? JSON.parse(JSON.stringify(prev.project_config.document_handover)) : null;
        nextCfg.decision_log = Array.isArray(prev.project_config.decision_log)
          ? prev.project_config.decision_log.map(x => Object.assign({}, x)) : [];
        nextCfg.dev_view_events = Array.isArray(prev.project_config.dev_view_events)
          ? prev.project_config.dev_view_events.map(x => Object.assign({}, x)) : [];
        nextCfg.stage_template = prev.project_config.stage_template
          ? JSON.parse(JSON.stringify(prev.project_config.stage_template))
          : (nextCfg.stage_template || null);
        nextCfg.gate_overrides = Array.isArray(prev.project_config.gate_overrides)
          ? prev.project_config.gate_overrides.map(x => Object.assign({}, x)) : [];
        nextCfg.stage_history = Array.isArray(prev.project_config.stage_history)
          ? prev.project_config.stage_history.map(x => Object.assign({}, x)) : [];
        if (nextCfg.domain_end_date === undefined) {
          nextCfg.domain_end_date = prev.project_config.domain_end_date || '';
        }
        if (nextCfg.hosting_end_date === undefined) {
          nextCfg.hosting_end_date = prev.project_config.hosting_end_date || '';
        }
        if (nextCfg.warranty_end_date === undefined) {
          nextCfg.warranty_end_date = prev.project_config.warranty_end_date || '';
          nextCfg.warranty_updated_by = prev.project_config.warranty_updated_by || '';
          nextCfg.warranty_updated_at = prev.project_config.warranty_updated_at || '';
        }
        // Tidak-berlaku + audit renewal hanya berubah lewat
        // adminSetRenewalDates (paritas backend).
        nextCfg.renewal_na = U.normalizeRenewalNa(
          prev.project_config.renewal_na, nextCfg);
        if (!p.project_config || p.project_config.project_language === undefined) {
          nextCfg.project_language = U.normalizeProjectLanguage(prev.project_config.project_language);
          nextCfg.project_language_by = prev.project_config.project_language_by || '';
          nextCfg.project_language_at = prev.project_config.project_language_at || '';
        } else {
          nextCfg.project_language = U.normalizeProjectLanguage(nextCfg.project_language);
        }
        nextCfg.renewal_ack = prev.project_config.renewal_ack || {};
        nextCfg.renewal_updated_by = prev.project_config.renewal_updated_by || '';
        nextCfg.renewal_updated_at = prev.project_config.renewal_updated_at || '';
        if (nextCfg.is_archived === undefined) {
          nextCfg.is_archived = Boolean(prev.project_config.is_archived);
          nextCfg.archived_at = prev.project_config.archived_at || '';
        }
        if (!Array.isArray(nextCfg.page_order) && Array.isArray(prev.project_config.page_order)) {
          nextCfg.page_order = prev.project_config.page_order.slice();
        }
        if (!Array.isArray(nextCfg.custom_stages) && Array.isArray(prev.project_config.custom_stages)) {
          nextCfg.custom_stages = prev.project_config.custom_stages.map(x => Object.assign({}, x));
        }
        if (!Array.isArray(nextCfg.scope_field_order) && Array.isArray(prev.project_config.scope_field_order)) {
          nextCfg.scope_field_order = prev.project_config.scope_field_order.slice();
        }
        if (!Array.isArray(nextCfg.data_block_order) && Array.isArray(prev.project_config.data_block_order)) {
          nextCfg.data_block_order = prev.project_config.data_block_order.slice();
        }
        if (!Array.isArray(nextCfg.custom_data_blocks) && Array.isArray(prev.project_config.custom_data_blocks)) {
          nextCfg.custom_data_blocks = prev.project_config.custom_data_blocks.map(x => Object.assign({}, x));
        }
        if (!Array.isArray(nextCfg.dismissed_invoice_stages) && Array.isArray(prev.project_config.dismissed_invoice_stages)) {
          nextCfg.dismissed_invoice_stages = prev.project_config.dismissed_invoice_stages.slice();
        }
        if (nextCfg.brand_name === undefined && prev.project_config.brand_name !== undefined) {
          nextCfg.brand_name = prev.project_config.brand_name;
        }
        if (nextCfg.brand_clarified_for === undefined && prev.project_config.brand_clarified_for !== undefined) {
          nextCfg.brand_clarified_for = prev.project_config.brand_clarified_for;
        }
        if (!Array.isArray(nextCfg.slug_aliases) && Array.isArray(prev.project_config.slug_aliases)) {
          nextCfg.slug_aliases = prev.project_config.slug_aliases.slice();
        }
        ['brief_answers','routing_answer','family','family_label','invoice_model','invoice_label','workflow_stages','intake_fields','page_labels'].forEach(k => {
          if (nextCfg[k] === undefined && prev.project_config[k] !== undefined) nextCfg[k] = prev.project_config[k];
        });
      }

      const resolvedCommercial = resolveMockCommercial(
        Object.assign({}, prev ? prev.commercial : {}, p.commercial !== undefined ? p.commercial : {}),
        db.settings
      );
      if (proposalLocked && prev) {
        const prevCom = resolveMockCommercial(prev.commercial || {}, db.settings);
        if (p.commercial !== undefined) {
          const lockedKeys = ['sow_number', 'package_price', 'dp_percent', 'timeline_note', 'payment_terms'];
          for (let i = 0; i < lockedKeys.length; i++) {
            const lk = lockedKeys[i];
            const pv = String(prevCom[lk] || '').trim();
            const nv = String(resolvedCommercial[lk] || '').trim();
            if (p.commercial[lk] !== undefined && pv && nv !== pv) {
              return mockErr('VALIDATION', 'Proposal proyek ini sudah disetujui dan dikirim final, sehingga nilai paket & ketentuan proposal tidak dapat diubah kembali kecuali status review dibuka ke Perlu Revisi di Tab 5.');
            }
            resolvedCommercial[lk] = prevCom[lk] !== undefined ? prevCom[lk] : '';
          }
        }
        if (p.project_config !== undefined && prev.project_config) {
          if ((p.project_config.in_scope !== undefined && JSON.stringify(nextCfg.in_scope || []) !== JSON.stringify(prev.project_config.in_scope || [])) ||
              (p.project_config.out_scope !== undefined && JSON.stringify(nextCfg.out_scope || []) !== JSON.stringify(prev.project_config.out_scope || [])) ||
              (p.project_config.deliverables !== undefined && JSON.stringify(nextCfg.deliverables || []) !== JSON.stringify(prev.project_config.deliverables || []))) {
            return mockErr('VALIDATION', 'Proposal proyek ini sudah disetujui dan dikirim final, sehingga rincian ruang lingkup proposal tidak dapat diubah kembali kecuali status review dibuka ke Perlu Revisi di Tab 5.');
          }
          nextCfg.in_scope = Array.isArray(prev.project_config.in_scope) ? prev.project_config.in_scope.slice() : nextCfg.in_scope;
          nextCfg.out_scope = Array.isArray(prev.project_config.out_scope) ? prev.project_config.out_scope.slice() : nextCfg.out_scope;
          nextCfg.deliverables = Array.isArray(prev.project_config.deliverables) ? prev.project_config.deliverables.map(x => Object.assign({}, x)) : nextCfg.deliverables;
        }
      }
      const nextClientWa = p.client_wa !== undefined
        ? String(p.client_wa || '').trim()
        : (resolvedCommercial.client_wa !== undefined ? String(resolvedCommercial.client_wa || '').trim() : String((prev && prev.client_wa) || '').trim());
      if (nextClientWa) resolvedCommercial.client_wa = nextClientWa;
      else delete resolvedCommercial.client_wa;
      const nextClientName = String(p.client_name !== undefined ? p.client_name : (prev ? prev.client_name : rawPid)).trim() || rawPid;
      nextCfg.brand_name = String(nextCfg.brand_name || '').trim().slice(0, 120);
      nextCfg.brand_clarified_for = String(nextCfg.brand_clarified_for || '').trim().slice(0, 120);
      if (nextCfg.brand_name.toLowerCase() === nextClientName.toLowerCase()) {
        nextCfg.brand_name = '';
      }
      const oldSlug = prev ? slugifyClientBrand(prev.client_name) : '';
      const newSlug = slugifyClientBrand(nextClientName);
      const aliasSeen = {};
      let aliasList = (Array.isArray(nextCfg.slug_aliases) ? nextCfg.slug_aliases : [])
        .map(a => slugifyClientBrand(a))
        .filter(a => {
          if (!a || a === newSlug || aliasSeen[a]) return false;
          aliasSeen[a] = true;
          return true;
        });
      if (oldSlug && newSlug && oldSlug !== newSlug && !aliasSeen[oldSlug]) {
        aliasList.push(oldSlug);
      }
      nextCfg.slug_aliases = aliasList.slice(-10);

      const savedProj = Object.assign({}, prev || {}, p, {
        project_id: rawPid,
        client_name: nextClientName,
        access_token: accessToken,
        blueprint_id: p.blueprint_id || (prev && prev.blueprint_id) || bp.blueprint_id,
        client_wa: nextClientWa,
        is_portal_active: isActive,
        access_pin_salt: salt,
        access_pin_hash: pinHash,
        access_pin_iters: 200,
        has_access_pin: true,
        drive_folder_id: nextDriveFolderId,
        active_pages: activePages,
        commercial: resolvedCommercial,
        project_config: nextCfg,
        milestones: p.milestones || (prev && prev.milestones) || { urls: { staging: '', live: '', design: '', admin: '' }, phases: C.DEFAULT_MILESTONES_SEED },
        review_status: (prev && prev.review_status) || {},
        updated_at: now
      });
      delete savedProj.access_pin;
      db.projects[rawPid] = savedProj;
      bumpMockSyncVersion(db, rawPid);
      saveMockDb(db);
      const out = {
        ok: true,
        backend_version: C.APP_VERSION,
        backend_rev: '2026-12-16-r103',
        project_id: rawPid,
        access_token: accessToken,
        has_access_pin: true,
        drive_folder_id: savedProj.drive_folder_id || '',
        active_pages: savedProj.active_pages,
        project_config: savedProj.project_config,
        updated_at: now
      };
      if (generatedPin) out.generated_client_pin = generatedPin;
      return out;
    }

    if (action === 'adminSaveMilestones') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      if (!db.projects[pid]) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      {
        const projMs = db.projects[pid];
        const gatesMs = mockStageGates(db, Object.assign({}, projMs, {
          milestones: payload.milestones || projMs.milestones
        }));
        const oldLiveMs = String(((projMs.milestones || {}).urls || {}).live || '').trim();
        const newLiveMs = String(((payload.milestones || {}).urls || {}).live || '').trim();
        if (newLiveMs && newLiveMs !== oldLiveMs &&
            gatesMs.golive.applicable && !gatesMs.golive.full_payment) {
          return mockStageGateError([{
            code: 'golive_full_payment',
            label_id: 'Pelunasan penuh masuk sebelum go-live domain resmi',
            stage_title: 'Go-Live', gate_type: 'hard_partial' }], 'hard_partial');
        }
        const oldPhMs = ((projMs.milestones && projMs.milestones.phases) || [])
          .filter(ph => ph && ph.enabled !== false);
        const newPhMs = (((payload.milestones || {}).phases) || [])
          .filter(ph => ph && ph.enabled !== false);
        if (oldPhMs.length && oldPhMs.length === newPhMs.length &&
            gatesMs.stages.length === oldPhMs.length && !gatesMs.archived) {
          const rankMs = st => {
            const v = String(st || 'PENDING').trim().toUpperCase();
            return v === 'DONE' ? 2 : (v === 'IN_PROGRESS' ? 1 : 0);
          };
          const missingMs = [];
          const seenMs = {};
          const addMs = stage => (stage.missing || []).forEach(m => {
            const k = stage.index + ':' + m.code;
            if (seenMs[k]) return;
            seenMs[k] = true;
            missingMs.push(Object.assign({ stage_index: stage.index,
              stage_title: stage.title, gate_type: stage.gate_type }, m));
          });
          newPhMs.forEach((ph, i) => {
            if (rankMs(ph.status) <= rankMs(oldPhMs[i].status)) return;
            for (let j = 0; j < i; j++) addMs(gatesMs.stages[j]);
            if (rankMs(ph.status) === 2) addMs(gatesMs.stages[i]);
          });
          if (missingMs.length) {
            const softOnlyMs = missingMs.every(m => m.gate_type === 'soft_dp');
            const reasonMs = String(payload.overrideReason || payload.override_reason || '')
              .trim().slice(0, 500);
            if (!softOnlyMs) {
              return mockStageGateError(missingMs,
                missingMs.some(m => m.gate_type === 'hard_full') ? 'hard_full'
                : missingMs.some(m => m.gate_type === 'hard_partial') ? 'hard_partial'
                : 'standard');
            }
            if (!reasonMs) return mockStageGateError(missingMs, 'soft_dp');
            if (!projMs.project_config) projMs.project_config = {};
            if (!projMs.project_config.stage_template) {
              projMs.project_config.stage_template = gatesMs.template;
            }
            projMs.project_config.gate_overrides =
              (projMs.project_config.gate_overrides || []).concat([{
                gate_type: 'soft_dp',
                stage_key: gatesMs.stages[gatesMs.current_index]
                  ? gatesMs.stages[gatesMs.current_index].key : '',
                stage_title: gatesMs.stages[gatesMs.current_index]
                  ? gatesMs.stages[gatesMs.current_index].title : '',
                from_index: gatesMs.current_index,
                to_index: gatesMs.current_index + 1,
                missing: missingMs.map(m => m.code), reason: reasonMs,
                actor: String(payload.actor || 'Sigit').slice(0, 80), at: now
              }]).slice(-50);
          }
        }
      }
      db.projects[pid].milestones = payload.milestones;
      const cfgPatch = {};
      if (Array.isArray(payload.page_order) && payload.page_order.length) {
        cfgPatch.page_order = payload.page_order.map(k => String(k || '').trim().toLowerCase()).filter(Boolean);
      }
      if (Array.isArray(payload.custom_stages)) {
        cfgPatch.custom_stages = payload.custom_stages.map((st, idx) => ({
          key: String((st && st.key) || ('custom_stage_' + (idx + 1))).trim().toLowerCase(),
          title: String((st && st.title) || ('Tahap Tambahan ' + (idx + 1))).trim(),
          desc: String((st && st.desc) || '').trim(),
          stage_type: inferMockCustomStageType(st),
          invoice_no: String((st && st.invoice_no) || '').trim().toUpperCase(),
          active: st ? st.active !== false : true,
          done: Boolean(st && st.done)
        }));
      }
      if (Array.isArray(payload.dismissed_invoice_stages)) {
        cfgPatch.dismissed_invoice_stages = payload.dismissed_invoice_stages.map(k => String(k || '').trim().toUpperCase()).filter(Boolean);
      }
      if (Object.keys(cfgPatch).length) {
        db.projects[pid].project_config = Object.assign({}, db.projects[pid].project_config || {}, cfgPatch);
      }
      if (payload.active_pages && typeof payload.active_pages === 'object') {
        const nextAp = Object.assign({}, db.projects[pid].active_pages || {});
        VALID_PAGES.forEach(pk => {
          if (payload.active_pages[pk] !== undefined) nextAp[pk] = Boolean(payload.active_pages[pk]);
        });
        db.projects[pid].active_pages = nextAp;
      }
      // A milestone marked IN_PROGRESS opens its client page automatically.
      const savedPhases = (db.projects[pid].milestones && Array.isArray(db.projects[pid].milestones.phases)) ? db.projects[pid].milestones.phases : [];
      const msDefSave = savedPhases.length <= 8
        ? ['kickoff', 'proposal', 'data', '', 'revisi', 'uat', 'golive', 'bast']
        : ['kickoff', 'proposal', 'invoice', 'data', '', 'revisi', 'uat', 'golive', 'bast'];
      savedPhases.forEach((ph, idx) => {
        if (!ph || ph.enabled === false || String(ph.status || '').toUpperCase() !== 'IN_PROGRESS') return;
        const pk = String(ph.page_key !== undefined ? (ph.page_key || '') : (msDefSave[idx] || '')).trim().toLowerCase();
        if (pk && VALID_PAGES.indexOf(pk) !== -1) {
          db.projects[pid].active_pages = Object.assign({}, db.projects[pid].active_pages || {}, { [pk]: true });
        }
      });
      const savedPageOrder = (db.projects[pid].project_config && Array.isArray(db.projects[pid].project_config.page_order))
        ? db.projects[pid].project_config.page_order
        : [];
      db.projects[pid].updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        backend_rev: '2026-12-16-r103',
        project_id: pid,
        page_order: savedPageOrder,
        active_pages: db.projects[pid].active_pages,
        project_config: db.projects[pid].project_config,
        updated_at: now
      };
    }

    if (action === 'adminSaveBlueprint') {
      const bp = payload.blueprint || {};
      const bpId = String(bp.blueprint_id || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!bpId) return mockErr('VALIDATION', 'Kode Blueprint (ID) wajib diisi.');
      const journeyErr = C.validateCustomJourney ? C.validateCustomJourney(bp.scope && bp.scope.custom_journey) : '';
      if (journeyErr) return mockErr('VALIDATION', journeyErr);
      const idx = (db.blueprints || []).findIndex(b => b.blueprint_id === bpId);
      const record = Object.assign({}, bp, { blueprint_id: bpId, updated_at: now });
      if (idx !== -1) db.blueprints[idx] = record;
      else db.blueprints.push(record);
      bumpMockSyncVersion(db, '__ADMIN_ONLY__');
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103', blueprint_id: bpId, updated_at: now };
    }

    if (action === 'adminDeleteBlueprint') {
      const bpId = String(payload.blueprintId || '').trim().toUpperCase();
      if (!bpId) return mockErr('VALIDATION', 'ID Blueprint wajib diisi.');
      if (BUILTIN_BLUEPRINTS.indexOf(bpId) !== -1) {
        return mockErr('VALIDATION', 'Blueprint bawaan (' + bpId + ') dilindungi dan tidak dapat dihapus.');
      }
      const usedCount = Object.keys(db.projects || {}).filter(k => db.projects[k].blueprint_id === bpId).length;
      if (usedCount > 0) {
        return mockErr('VALIDATION', 'Blueprint ini masih dipakai oleh ' + usedCount + ' proyek aktif sehingga tidak dapat dihapus.');
      }
      const before = (db.blueprints || []).length;
      db.blueprints = (db.blueprints || []).filter(b => b.blueprint_id !== bpId);
      if (db.blueprints.length === before) return mockErr('NOT_FOUND', 'Blueprint tidak ditemukan.');
      bumpMockSyncVersion(db, '__ADMIN_ONLY__');
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, deleted: bpId };
    }

    if (action === 'adminSaveInvoice') {
      const inv = payload.invoice || {};
      const pid = String(inv.project_id || '').trim().toUpperCase();
      if (!pid || !db.projects[pid]) return mockErr('NOT_FOUND', 'Proyek ' + (pid || '-') + ' tidak ditemukan.');
      const items = (Array.isArray(inv.items) ? inv.items : []).map(it => {
        const cleanNote = String(it.note || '').trim();
        const obj = {
          description: String(it.description || '').trim(),
          qty: Math.max(0, Number(it.qty) || 0),
          unit_price: Math.max(0, Number(it.unit_price) || 0)
        };
        if (cleanNote) obj.note = cleanNote;
        return obj;
      }).filter(it => it.description);
      if (!items.length) return mockErr('VALIDATION', 'Invoice minimal memiliki 1 item dengan deskripsi.');

      const sub = Math.round(items.reduce((s, it) => s + (it.qty * it.unit_price), 0));
      const disc = Math.min(sub, Math.max(0, Number(inv.discount) || 0));
      const tax = Math.max(0, Number(inv.tax_pct) || 0);
      const grand = Math.round(Math.max(0, sub - disc) * (1 + tax / 100));
      const status = String(inv.status || 'UNPAID').trim().toUpperCase();
      if (ALLOWED_INVOICE_STATUSES.indexOf(status) === -1) {
        return mockErr('VALIDATION', 'Status invoice tidak valid.');
      }

      const inputNo = String(inv.invoice_no || '').trim().toUpperCase();
      let existing = null;
      let idx = -1;
      if (inputNo) {
        idx = (db.invoices || []).findIndex(x => x.invoice_no === inputNo);
        if (idx === -1) return mockErr('NOT_FOUND', 'Nomor invoice ' + inputNo + ' tidak ditemukan.');
        existing = db.invoices[idx];
        if (existing.project_id !== pid) {
          return mockErr('VALIDATION', 'Nomor invoice ' + inputNo + ' terdaftar pada proyek berbeda (' + existing.project_id + ').');
        }
      }
      const no = inputNo || (nextMockSeq(db.invoices, 'invoice_no', 'INV') + buildMockInvoiceTermSuffix(inv));
      const paidAt = status === 'PAID' ? (inv.paid_at || (existing && existing.paid_at) || now) : '';
      const record = {
        invoice_no: no,
        project_id: pid,
        title: String(inv.title || ('Tagihan ' + pid)).trim(),
        issue_date: inv.issue_date || now.slice(0, 10),
        due_date: inv.due_date || '',
        items,
        subtotal: sub,
        discount: disc,
        tax_pct: tax,
        grand_total: grand,
        payment_info: Object.assign({}, parseBankObj(db.settings.DEVELOPER_BANK_JSON), inv.payment_info || {}),
        status,
        payment_proof_url: inv.payment_proof_url !== undefined ? inv.payment_proof_url : (existing ? existing.payment_proof_url : ''),
        payment_proof_name: existing ? (existing.payment_proof_name || '') : '',
        client_note: inv.client_note !== undefined ? inv.client_note : (existing ? existing.client_note : ''),
        admin_note: inv.admin_note !== undefined ? inv.admin_note : (existing ? existing.admin_note : ''),
        paid_at: paidAt,
        created_at: existing ? existing.created_at : now,
        updated_at: now
      };
      if (idx !== -1) db.invoices[idx] = record;
      else db.invoices.unshift(record);
      reconcileMockMissingInvoices(db.projects[pid], (db.invoices || []).filter(i => i.project_id === pid), { excludeInvNo: no });
      syncMockInvoiceToMilestones(db.projects[pid], record, {
        term_code: inv.term_code || '',
        preserveExistingEnabled: Boolean(existing && (existing.status === status || (status !== 'DRAFT' && status !== 'VOID' && existing.status !== 'DRAFT' && existing.status !== 'VOID')))
      });
      if (status === 'PAID' && (!existing || existing.status !== 'PAID')) {
        mockRecordNotification(db, 'payment_received', db.projects[pid], { invoice_no: no });
      }
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, invoice_no: no, grand_total: grand, status, email_status: 'MOCK_OK' };
    }

    if (action === 'adminDeleteInvoice') {
      const no = String(payload.invoiceNo || '').trim().toUpperCase();
      const targetInv = (db.invoices || []).find(x => x.invoice_no === no);
      const before = (db.invoices || []).length;
      db.invoices = (db.invoices || []).filter(x => x.invoice_no !== no);
      if (db.invoices.length === before) return mockErr('NOT_FOUND', 'Invoice tidak ditemukan.');
      if (targetInv && targetInv.project_id && db.projects[targetInv.project_id]) {
        removeMockInvoiceFromMilestones(db.projects[targetInv.project_id], no);
      }
      bumpMockSyncVersion(db, (targetInv && targetInv.project_id) || '__ADMIN_ONLY__');
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, deleted: no };
    }

    if (action === 'adminGetSubmissionDetail') {
      const subId = String(payload.submissionId || '').trim().toUpperCase();
      const sub = (db.submissions || []).find(s => s.submission_id === subId);
      if (!sub) return mockErr('NOT_FOUND', 'Kiriman tidak ditemukan.');
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        submission: sub,
        assets: (db.assets || []).filter(a => a.project_id === sub.project_id)
      };
    }

    if (action === 'adminDeleteSubmission') {
      const subId = String(payload.submissionId || payload.submission_id || '').trim().toUpperCase();
      const idx = (db.submissions || []).findIndex(s => s.submission_id === subId);
      if (idx === -1) return mockErr('NOT_FOUND', 'Kiriman tidak ditemukan.');
      const removed = db.submissions.splice(idx, 1)[0];
      const pid = removed.project_id;
      const pk = removed.page_key;
      const proj = db.projects[pid];
      if (proj && pk) {
        reconcileMockLatestStateFromSubmissions(db, proj, pk);
        proj.updated_at = now;
      }
      bumpMockSyncVersion(db, pid || '__ADMIN_ONLY__');
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        backend_rev: '2026-12-16-r103',
        sync_version: getMockSyncVersion(db, pid || 'admin'),
        deleted_submission_id: subId,
        project_id: pid,
        page_key: pk
      };
    }

    if (action === 'adminSetPageReview') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const pageKey = String(payload.pageKey || '').trim().toLowerCase();
      const revStatus = String(payload.reviewStatus || '').trim().toUpperCase();
      const subId = String(payload.submissionId || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      if (VALID_PAGES.indexOf(pageKey) === -1) return mockErr('VALIDATION', 'Halaman tidak valid.');
      if (ALLOWED_REVIEW_STATUSES.indexOf(revStatus) === -1) return mockErr('VALIDATION', 'Status review tidak valid.');

      if (subId) {
        const sub = (db.submissions || []).find(s => s.submission_id === subId);
        if (!sub || sub.project_id !== pid || sub.page_key !== pageKey) {
          return mockErr('VALIDATION', 'ID kiriman tidak cocok dengan proyek atau halaman terkait.');
        }
        sub.review_status = revStatus;
        sub.review_note = payload.reviewNote || '';
        sub.reviewed_at = now;
      }
      if (!proj.review_status) proj.review_status = {};
      proj.review_status[pageKey] = { status: revStatus, note: payload.reviewNote || '', reviewed_at: now };
      if (pageKey === 'proposal' && revStatus === 'APPROVED') {
        proj.commercial = proj.commercial || {};
        if (proj.commercial.price_agreed !== true) {
          proj.commercial.price_agreed = true;
          proj.commercial.price_agreed_at = now;
          proj.commercial.price_agreed_by = proj.client_name || 'Proposal Disetujui';
        }
      }
      if (proj.milestones && Array.isArray(proj.milestones.phases)) {
        const phases = proj.milestones.phases;
        const msDef = phases.length <= 8
          ? ['kickoff', 'proposal', 'data', '', 'revisi', 'uat', 'golive', 'bast']
          : ['kickoff', 'proposal', 'invoice', 'data', '', 'revisi', 'uat', 'golive', 'bast'];
        for (let i = 0; i < proj.milestones.phases.length; i++) {
          const ph = proj.milestones.phases[i];
          if (!ph) continue;
          const pk = String(ph.page_key !== undefined ? (ph.page_key || '') : (msDef[i] || '')).trim().toLowerCase();
          if (pk === pageKey) {
            if (revStatus === 'APPROVED') {
              ph.status = 'DONE';
              for (let j = i + 1; j < proj.milestones.phases.length; j++) {
                const nph = proj.milestones.phases[j];
                if (!nph || nph.enabled === false) continue;
                if (nph.status === 'PENDING') nph.status = 'IN_PROGRESS';
                const npk = String(nph.page_key !== undefined ? (nph.page_key || '') : (msDef[j] || '')).trim().toLowerCase();
                if (npk && VALID_PAGES.indexOf(npk) !== -1) {
                  proj.active_pages = Object.assign({}, proj.active_pages || {}, { [npk]: true });
                }
                break;
              }
            } else if (revStatus === 'REVISION_NEEDED' && ph.status === 'DONE') {
              ph.status = 'IN_PROGRESS';
            }
            break;
          }
        }
      }
      proj.updated_at = now;

      const stKey = pid + '__' + pageKey;
      if (db.latestStates[stKey]) {
        db.latestStates[stKey].review_status = revStatus;
        db.latestStates[stKey].review_note = payload.reviewNote || '';
        db.latestStates[stKey].reviewed_at = now;
      } else {
        db.latestStates[stKey] = {
          mode: 'SUBMIT',
          payload: {},
          updated_at: now,
          review_status: revStatus,
          review_note: payload.reviewNote || '',
          reviewed_at: now
        };
      }
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, review_status: revStatus, reviewed_at: now, email_status: 'MOCK_OK' };
    }

    if (action === 'adminSaveSettings') {
      const s = payload.settings || {};
      const prevWa = String(db.settings.AGENCY_WHATSAPP || '').trim();
      const prevName = String(db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME).trim();
      if (s.AGENCY_NAME !== undefined) {
        const cleanName = sanitizeAgencyName(s.AGENCY_NAME);
        db.settings.AGENCY_NAME = cleanName || C.DEFAULT_AGENCY_NAME;
      }
      if (s.AGENCY_TAGLINE !== undefined) db.settings.AGENCY_TAGLINE = String(s.AGENCY_TAGLINE).trim();
      if (s.DOCUMENT_ABOUT_ID !== undefined) db.settings.DOCUMENT_ABOUT_ID = String(s.DOCUMENT_ABOUT_ID).trim().slice(0, 400);
      if (s.DOCUMENT_ABOUT_EN !== undefined) db.settings.DOCUMENT_ABOUT_EN = String(s.DOCUMENT_ABOUT_EN).trim().slice(0, 400);
      if (s.DOCUMENT_NUMBER_PREFIX !== undefined) db.settings.DOCUMENT_NUMBER_PREFIX = String(s.DOCUMENT_NUMBER_PREFIX).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || 'SA';
      if (s.PAYMENT_SAFETY_ID !== undefined) db.settings.PAYMENT_SAFETY_ID = String(s.PAYMENT_SAFETY_ID).trim().slice(0, 400);
      if (s.PAYMENT_SAFETY_EN !== undefined) db.settings.PAYMENT_SAFETY_EN = String(s.PAYMENT_SAFETY_EN).trim().slice(0, 400);
      if (s.AGENCY_WHATSAPP !== undefined) db.settings.AGENCY_WHATSAPP = String(s.AGENCY_WHATSAPP).trim();
      if (s.AGENCY_WHATSAPP !== undefined || s.AGENCY_NAME !== undefined) {
        const nextWa = String(db.settings.AGENCY_WHATSAPP || '').trim();
        const nextName = String(db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME).trim();
        Object.keys(db.projects || {}).forEach(pidKey => {
          const pr = db.projects[pidKey];
          if (!pr) return;
          pr.commercial = pr.commercial || {};
          if (s.AGENCY_WHATSAPP !== undefined) {
            const curWa = String(pr.commercial.developer_contact || '').trim();
            if (!curWa || curWa === '6281234567890' || (prevWa && curWa === prevWa)) {
              pr.commercial.developer_contact = nextWa;
            }
          }
          if (s.AGENCY_NAME !== undefined) {
            const curName = String(pr.commercial.developer_name || '').trim();
            if (!curName || curName === C.DEFAULT_AGENCY_NAME || (prevName && curName === prevName)) {
              pr.commercial.developer_name = nextName;
            }
          }
        });
      }
      if (s.ROOT_DRIVE_FOLDER_ID !== undefined) {
        const rawD = String(s.ROOT_DRIVE_FOLDER_ID || '').trim();
        if (!rawD) {
          db.settings.ROOT_DRIVE_FOLDER_ID = C.ROOT_DRIVE_FOLDER_ID;
        } else {
          const mF = rawD.match(/\/folders\/([a-zA-Z0-9_-]{10,})/) || rawD.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
          const dId = mF ? mF[1] : (/^[a-zA-Z0-9_-]{10,}$/.test(rawD) ? rawD : '');
          if (!dId) return mockErr('VALIDATION', 'Format link atau ID Folder Google Drive tidak valid.');
          db.settings.ROOT_DRIVE_FOLDER_ID = dId;
        }
      }
      if (s.CLIENT_DOCS_ROOT_FOLDER_ID !== undefined) {
        const rawDocs = String(s.CLIENT_DOCS_ROOT_FOLDER_ID || '').trim();
        if (!rawDocs) {
          db.settings.CLIENT_DOCS_ROOT_FOLDER_ID = '';
        } else {
          const mD = rawDocs.match(/\/folders\/([a-zA-Z0-9_-]{10,})/) || rawDocs.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
          const docsId = mD ? mD[1] : (/^[a-zA-Z0-9_-]{10,}$/.test(rawDocs) ? rawDocs : '');
          if (!docsId) return mockErr('VALIDATION', 'Format link atau ID Folder Arsip Dokumen Klien tidak valid.');
          db.settings.CLIENT_DOCS_ROOT_FOLDER_ID = docsId;
        }
      }
      if (s.SPREADSHEET_URL !== undefined || s.SPREADSHEET_ID !== undefined) {
        const rawS = String((s.SPREADSHEET_URL !== undefined ? s.SPREADSHEET_URL : s.SPREADSHEET_ID) || '').trim();
        if (!rawS) {
          db.settings.SPREADSHEET_ID = '1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk';
          db.settings.SPREADSHEET_URL = 'https://docs.google.com/spreadsheets/d/1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk/edit?gid=0#gid=0';
        } else {
          const mS = rawS.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
          const sId = mS ? mS[1] : (/^[a-zA-Z0-9_-]{10,}$/.test(rawS) ? rawS : '');
          if (!sId) return mockErr('VALIDATION', 'Format link atau ID Google Sheets tidak valid.');
          db.settings.SPREADSHEET_ID = sId;
          db.settings.SPREADSHEET_URL = /^https:\/\/docs\.google\.com\/spreadsheets\/d\//i.test(rawS)
            ? rawS
            : ('https://docs.google.com/spreadsheets/d/' + sId + '/edit?gid=0#gid=0');
        }
      }
      if (s.PUBLIC_REQUEST_ENABLED !== undefined) db.settings.PUBLIC_REQUEST_ENABLED = Boolean(s.PUBLIC_REQUEST_ENABLED);
      if (s.CLEAR_PUBLIC_PASSCODE) {
        db.settings.PUBLIC_REQUEST_PASSCODE_SALT = '';
        db.settings.PUBLIC_REQUEST_PASSCODE_HASH = '';
      } else if (s.PUBLIC_REQUEST_PASSCODE !== undefined && String(s.PUBLIC_REQUEST_PASSCODE).trim() !== '') {
        const pSalt = randomHex(16);
        db.settings.PUBLIC_REQUEST_PASSCODE_SALT = pSalt;
        db.settings.PUBLIC_REQUEST_PASSCODE_HASH = hashSecretIterative(String(s.PUBLIC_REQUEST_PASSCODE).trim(), pSalt, 200);
      }
      if (s.EMAIL_ENABLED !== undefined) db.settings.EMAIL_ENABLED = Boolean(s.EMAIL_ENABLED);
      if (s.ADMIN_EMAIL !== undefined) {
        const rawEm = String(s.ADMIN_EMAIL || '').trim();
        if (!rawEm) {
          db.settings.ADMIN_EMAIL = '';
        } else {
          const emailParts = rawEm.split(/[,;]+/).map(x => x.trim()).filter(Boolean);
          if (emailParts.length > 5 || emailParts.some(p => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(p))) {
            return mockErr('VALIDATION', 'Format email pengembang tidak valid (maksimal 5 email dipisah koma).');
          }
          db.settings.ADMIN_EMAIL = emailParts.join(', ');
        }
      }
      if (s.EMAIL_CLIENT_COPY !== undefined) db.settings.EMAIL_CLIENT_COPY = Boolean(s.EMAIL_CLIENT_COPY);
      if (s.EMAIL_ON_DRAFT !== undefined) db.settings.EMAIL_ON_DRAFT = Boolean(s.EMAIL_ON_DRAFT);
      if (s.TELEGRAM_ENABLED !== undefined) db.settings.TELEGRAM_ENABLED = Boolean(s.TELEGRAM_ENABLED);
      if (s.CLEAR_TELEGRAM_TOKEN) {
        db.settings.TELEGRAM_BOT_TOKEN = '';
      } else if (s.TELEGRAM_BOT_TOKEN !== undefined && String(s.TELEGRAM_BOT_TOKEN).trim() !== '') {
        db.settings.TELEGRAM_BOT_TOKEN = String(s.TELEGRAM_BOT_TOKEN).trim();
      }
      if (s.TELEGRAM_CHAT_ID !== undefined) db.settings.TELEGRAM_CHAT_ID = String(s.TELEGRAM_CHAT_ID).trim();
      if (s.TELEGRAM_ON_DRAFT !== undefined) db.settings.TELEGRAM_ON_DRAFT = Boolean(s.TELEGRAM_ON_DRAFT);
      if (s.MAX_UPLOAD_MB !== undefined) {
        db.settings.MAX_UPLOAD_MB = Math.max(1, Math.min(15, Number(s.MAX_UPLOAD_MB || 15) || 15));
      }
      const mockNums = mockClientNumbers(Object.assign({}, db.settings, s));
      if (s.SLA_RESPONSE_BUSINESS_DAYS !== undefined) db.settings.SLA_RESPONSE_BUSINESS_DAYS = mockNums.sla_response_business_days;
      if (s.SLA_REVIEW_BUSINESS_DAYS !== undefined) db.settings.SLA_REVIEW_BUSINESS_DAYS = mockNums.sla_review_business_days;
      if (s.PROPOSAL_VALIDITY_DAYS !== undefined) db.settings.PROPOSAL_VALIDITY_DAYS = mockNums.proposal_validity_days;
      if (s.CLIENT_SESSION_MAX_HOURS !== undefined) db.settings.CLIENT_SESSION_MAX_HOURS = mockNums.client_session_max_hours;
      if (s.STALE_THRESHOLD_BUSINESS_DAYS !== undefined) db.settings.STALE_THRESHOLD_BUSINESS_DAYS = mockNums.stale_threshold_business_days;
      if (s.MAGIC_LINK_VALIDITY_DAYS !== undefined) db.settings.MAGIC_LINK_VALIDITY_DAYS = mockNums.magic_link_validity_days;
      if (s.WA_GREETING_NAME_ID !== undefined) db.settings.WA_GREETING_NAME_ID = String(s.WA_GREETING_NAME_ID || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (s.WA_GREETING_NAME_EN !== undefined) db.settings.WA_GREETING_NAME_EN = String(s.WA_GREETING_NAME_EN || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (s.WA_TEMPLATES !== undefined || s.WA_TEMPLATES_JSON !== undefined) {
        db.settings.WA_TEMPLATES_JSON = JSON.stringify(resolveMockWaTemplates(
          s.WA_TEMPLATES !== undefined ? s.WA_TEMPLATES : s.WA_TEMPLATES_JSON));
      }
      if (s.DEVELOPER_BANK_JSON !== undefined) {
        db.settings.DEVELOPER_BANK_JSON = typeof s.DEVELOPER_BANK_JSON === 'string'
          ? s.DEVELOPER_BANK_JSON
          : JSON.stringify(s.DEVELOPER_BANK_JSON);
      }
      bumpMockSyncVersion(db);
      saveMockDb(db);
      return {
        ok: true,
        backend_version: C.APP_VERSION,
        saved_at: now,
        agency_name: db.settings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
        agency_whatsapp: db.settings.AGENCY_WHATSAPP || '',
        studio_wa_synced: true,
        spreadsheet_url: db.settings.SPREADSHEET_URL || 'https://docs.google.com/spreadsheets/d/1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk/edit?gid=0#gid=0'
      };
    }

    if (action === 'adminAddProjectNote') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek ' + pid + ' tidak ditemukan.');
      const text = String(payload.text || '').trim().slice(0, 400);
      const tag = String(payload.tag || 'CATATAN').trim().toUpperCase().slice(0, 28) || 'CATATAN';
      const author = String(payload.author || 'Studio').trim().slice(0, 60) || 'Studio';
      if (!text) return mockErr('VALIDATION', 'Isi catatan lapangan wajib diisi.');
      if (!proj.project_config) proj.project_config = {};
      const notes = Array.isArray(proj.project_config.margin_notes) ? proj.project_config.margin_notes.slice() : [];
      const newNote = { id: 'NOTE-' + randomHex(4).toUpperCase(), tag, author, text, created_at: now };
      notes.unshift(newNote);
      if (notes.length > 40) notes.length = 40;
      proj.project_config.margin_notes = notes;
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid, margin_notes: notes, note: newNote, sync_version: getMockSyncVersion(db, pid) };
    }

    // Fase 3 paritas mock: pindah tahap, evaluasi gerbang, tanggal
    // akhir garansi/domain/hosting.
    if (action === 'adminEvaluateStageGates') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid,
        stage_gates: mockStageGates(db, proj) };
    }
    if (action === 'adminSetRenewalDates') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek ' + pid + ' tidak ditemukan.');
      const naIn = (payload.renewalNa && typeof payload.renewalNa === 'object' &&
        !Array.isArray(payload.renewalNa)) ? payload.renewalNa
        : ((payload.renewal_na && typeof payload.renewal_na === 'object' &&
            !Array.isArray(payload.renewal_na)) ? payload.renewal_na : {});
      const naOf = (key, camel) => payload[camel] !== undefined
        ? payload[camel] === true
        : (naIn[key] !== undefined ? naIn[key] === true : undefined);
      const fields = [
        ['warranty', payload.warrantyEndDate !== undefined ? payload.warrantyEndDate : payload.warranty_end_date, naOf('warranty', 'warrantyNa')],
        ['domain', payload.domainEndDate !== undefined ? payload.domainEndDate : payload.domain_end_date, naOf('domain', 'domainNa')],
        ['hosting', payload.hostingEndDate !== undefined ? payload.hostingEndDate : payload.hosting_end_date, naOf('hosting', 'hostingNa')]
      ];
      for (const [key, val, na] of fields) {
        const v = String(val || '').trim();
        if (val !== undefined && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
          return mockErr('VALIDATION', 'Tanggal akhir ' + key + ' harus format YYYY-MM-DD.');
        }
        if (na === true && v) {
          return mockErr('VALIDATION', 'Tanggal akhir ' + key +
            ' tidak bisa sekaligus terisi dan tidak berlaku. Kosongkan tanggalnya atau matikan tidak berlakunya.');
        }
      }
      if (!proj.project_config) proj.project_config = {};
      const actor = String(payload.actor || 'Sigit').trim().slice(0, 80) || 'Sigit';
      proj.project_config.renewal_na =
        U.normalizeRenewalNa(proj.project_config.renewal_na, null);
      fields.forEach(([key, val, na]) => {
        if (na === true) {
          proj.project_config[key + '_end_date'] = '';
          if (!proj.project_config.renewal_na[key]) {
            proj.project_config.renewal_na[key] = { by: actor, at: now };
          }
          return;
        }
        if (na === false) delete proj.project_config.renewal_na[key];
        if (val === undefined) return;
        proj.project_config[key + '_end_date'] = String(val || '').trim();
        if (proj.project_config[key + '_end_date']) {
          delete proj.project_config.renewal_na[key];
        }
      });
      proj.project_config.renewal_updated_by = actor;
      proj.project_config.renewal_updated_at = now;
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid,
        warranty_end_date: proj.project_config.warranty_end_date || '',
        domain_end_date: proj.project_config.domain_end_date || '',
        hosting_end_date: proj.project_config.hosting_end_date || '',
        renewal_na: proj.project_config.renewal_na,
        renewal_updated_by: proj.project_config.renewal_updated_by,
        renewal_updated_at: now, sync_version: getMockSyncVersion(db, pid) };
    }
    if (action === 'adminGetNotifications') {
      return { ok: true, backend_version: C.APP_VERSION,
        notifications: mockNotifications(db).slice().reverse(),
        holiday: mockHolidayState(db),
        summary_morning: mockNotificationSummary(db, 'morning', ''),
        summary_evening: mockNotificationSummary(db, 'evening', payload.morningFingerprint || '') };
    }
    if (action === 'adminAckNotification') {
      const list = mockNotifications(db);
      const found = list.find(e => e.id === String(payload.notificationId || payload.id || ''));
      if (!found) return mockErr('NOT_FOUND', 'Notifikasi tidak ditemukan.');
      found.read_at = now; found.ack_by = 'Sigit';
      db.settings.DEVELOPER_NOTIFICATIONS_JSON = JSON.stringify(list.slice(-100));
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, notification: found };
    }
    if (action === 'adminInstallNotificationTriggers') {
      db.settings.MOCK_NOTIF_TRIGGERS_INSTALLED = true;
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, status: 'INSTALLED',
        triggers: { installed: true,
          handlers: ['sendDeveloperMorningSummaryEmail', 'sendDeveloperEveningSummaryEmail'],
          morning_hour_wib: 8, evening_hour_wib: 17,
          delivery: 'developer_email_and_in_app' } };
    }
    if (action === 'adminSendDeveloperSummaryEmail') {
      return { ok: true, backend_version: C.APP_VERSION,
        status: 'MOCK_NO_EMAIL', fresh_renewal: 0 };
    }
    if (action === 'adminSetHolidayMode') {
      const until = String(payload.until || '').trim();
      if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) {
        return mockErr('VALIDATION', 'Tanggal akhir mode libur/sakit harus YYYY-MM-DD atau kosong.');
      }
      db.settings.HOLIDAY_MODE_JSON = JSON.stringify({
        until, hold_urgent: payload.holdUrgent === true,
        set_by: 'Sigit', set_at: now });
      bumpMockSyncVersion(db);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, holiday: mockHolidayState(db) };
    }
    if (action === 'adminSetProjectLanguage') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      if (!proj.project_config) proj.project_config = {};
      proj.project_config.project_language =
        U.normalizeProjectLanguage(payload.language || payload.projectLanguage);
      proj.project_config.project_language_by = 'Sigit';
      proj.project_config.project_language_at = now;
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid,
        project_language: proj.project_config.project_language };
    }
    if (action === 'adminAckRenewal') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const kind = String(payload.kind || '').trim().toLowerCase();
      const proj = db.projects[pid];
      if (!proj || ['warranty', 'domain', 'hosting'].indexOf(kind) === -1) {
        return mockErr('VALIDATION', 'Proyek dan jenis perpanjangan wajib valid.');
      }
      if (!proj.project_config) proj.project_config = {};
      const end = String(proj.project_config[kind + '_end_date'] || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) {
        return mockErr('VALIDATION', 'Tanggal akhir ' + kind + ' belum tercatat.');
      }
      if (!proj.project_config.renewal_ack) proj.project_config.renewal_ack = {};
      proj.project_config.renewal_ack[kind] = { end_date: end, by: 'Sigit', at: now };
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid,
        renewal_ack: proj.project_config.renewal_ack };
    }
    if (action === 'adminAdvanceStage') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek tidak ditemukan.');
      if (!proj.project_config) proj.project_config = {};
      if (proj.is_archived || proj.project_config.is_archived) {
        return mockErr('VALIDATION', 'Proyek arsip tidak diubah tahapnya.');
      }
      const phases = (proj.milestones && Array.isArray(proj.milestones.phases))
        ? proj.milestones.phases : [];
      const enabledIdx = phases.map((ph, i) => ph && ph.enabled !== false ? i : -1)
        .filter(i => i >= 0);
      if (!enabledIdx.length) return mockErr('VALIDATION', 'Proyek belum punya tahapan.');
      const gates = mockStageGates(db, proj);
      const current = gates.current_index;
      let target = payload.toIndex !== undefined ? Math.round(Number(payload.toIndex))
        : (payload.direction === 'back' ? current - 1 : current + 1);
      if (target < 0) return mockErr('VALIDATION', 'Sudah di tahap pertama.');
      if (target > enabledIdx.length) target = enabledIdx.length;
      if (target === current) return mockErr('VALIDATION', 'Sudah di tahap itu.');
      const direction = target > current ? 'forward' : 'back';
      const overrideReason = String(payload.overrideReason || payload.override_reason || '')
        .trim().slice(0, 500);
      const actor = String(payload.actor || 'Sigit').trim().slice(0, 80) || 'Sigit';
      let overrideEntry = null;
      if (direction === 'forward') {
        const missing = [];
        gates.stages.slice(current, Math.min(target, gates.stages.length)).forEach(s => {
          s.missing.forEach(m => missing.push(Object.assign(
            { stage_index: s.index, stage_title: s.title, gate_type: s.gate_type }, m)));
        });
        const targetStage = gates.stages[target] || null;
        if (targetStage && targetStage.page_key === 'bast' &&
            gates.handover.uat_applicable && !gates.handover.uat_pass &&
            !missing.some(m => m.code === 'uat_pass')) {
          missing.push({ code: 'uat_pass',
            label_id: 'UAT lolos (semua kasus PASS, disetujui klien)',
            stage_index: target, stage_title: targetStage.title, gate_type: 'hard_full' });
        }
        if (missing.length) {
          const softOnly = missing.every(m => m.gate_type === 'soft_dp');
          if (!softOnly) {
            return mockStageGateError(missing,
              missing.some(m => m.gate_type === 'hard_full') ? 'hard_full'
              : missing.some(m => m.gate_type === 'hard_partial') ? 'hard_partial'
              : 'standard');
          }
          if (!overrideReason) return mockStageGateError(missing, 'soft_dp');
          overrideEntry = {
            gate_type: 'soft_dp',
            stage_key: gates.stages[current] ? gates.stages[current].key : '',
            stage_title: gates.stages[current] ? gates.stages[current].title : '',
            from_index: current, to_index: target,
            missing: missing.map(m => m.code),
            reason: overrideReason, actor, at: now
          };
        }
      }
      enabledIdx.forEach((origIdx, ei) => {
        const ph = phases[origIdx];
        if (direction === 'back') {
          ph.status = ei < target ? 'DONE' : (ei === target ? 'IN_PROGRESS' : 'PENDING');
        } else if (target >= enabledIdx.length) {
          ph.status = 'DONE';
        } else if (ei < target) {
          ph.status = 'DONE';
        } else if (ei === target && String(ph.status || '').toUpperCase() !== 'DONE') {
          ph.status = 'IN_PROGRESS';
          const pk = String(ph.page_key || '').trim().toLowerCase();
          if (pk && VALID_PAGES.indexOf(pk) !== -1) {
            proj.active_pages = Object.assign({}, proj.active_pages || {}, { [pk]: true });
          }
        }
      });
      if (!proj.project_config.stage_template) {
        proj.project_config.stage_template = gates.template;
      }
      if (overrideEntry) {
        proj.project_config.gate_overrides =
          (proj.project_config.gate_overrides || []).concat([overrideEntry]).slice(-50);
      }
      proj.project_config.stage_history =
        (proj.project_config.stage_history || []).concat([{
          event: 'stage_move', from_index: current, to_index: target,
          from_title: gates.stages[current] ? gates.stages[current].title : '',
          to_title: target >= gates.stages.length ? 'Selesai'
            : (gates.stages[target] ? gates.stages[target].title : ''),
          direction, override_reason: overrideEntry ? overrideReason : '',
          actor, at: now
        }]).slice(-100);
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid,
        milestones: proj.milestones, active_pages: proj.active_pages,
        project_config: proj.project_config,
        stage_gates: mockStageGates(db, proj), override: overrideEntry,
        sync_version: getMockSyncVersion(db, pid) };
    }

    // Fase 2: tanggal akhir garansi ringkasan satu halaman (paritas mock).
    if (action === 'adminSetWarrantyEndDate') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek ' + pid + ' tidak ditemukan.');
      const date = String(payload.warrantyEndDate || payload.warranty_end_date || '').trim();
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return mockErr('VALIDATION', 'Tanggal akhir garansi harus format YYYY-MM-DD.');
      }
      if (!proj.project_config) proj.project_config = {};
      proj.project_config.warranty_end_date = date;
      if (date) {
        proj.project_config.renewal_na =
          U.normalizeRenewalNa(proj.project_config.renewal_na, null);
        delete proj.project_config.renewal_na.warranty;
      }
      proj.project_config.warranty_updated_by = String(payload.actor || 'Sigit').trim().slice(0, 80) || 'Sigit';
      proj.project_config.warranty_updated_at = now;
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid,
        warranty_end_date: date,
        renewal_na: proj.project_config.renewal_na || {},
        warranty_updated_by: proj.project_config.warranty_updated_by,
        warranty_updated_at: now, sync_version: getMockSyncVersion(db, pid) };
    }

    // Tab Kerja fase 1 (r167): paritas mock catatan keputusan + panik.
    if (action === 'adminAddDecisionLog' || action === 'adminUpdateDecisionLog' ||
        action === 'adminRecordDevViewEvent') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek ' + pid + ' tidak ditemukan.');
      if (!proj.project_config) proj.project_config = {};
      const actor = String(payload.actor || 'Sigit').trim().slice(0, 80) || 'Sigit';
      if (action === 'adminRecordDevViewEvent') {
        const event = String(payload.event || '').trim().toLowerCase();
        if (['panic_to_old', 'return_to_kerja'].indexOf(event) < 0) {
          return mockErr('VALIDATION', 'Peristiwa tampilan tidak dikenal.');
        }
        const events = Array.isArray(proj.project_config.dev_view_events)
          ? proj.project_config.dev_view_events.slice() : [];
        const entry = { event, actor, at: now, from_tab: String(payload.fromTab || '').slice(0, 40) };
        events.push(entry);
        proj.project_config.dev_view_events = events.slice(-50);
        proj.updated_at = now;
        bumpMockSyncVersion(db, pid);
        saveMockDb(db);
        return { ok: true, backend_version: C.APP_VERSION, project_id: pid,
          dev_view_events: proj.project_config.dev_view_events, entry,
          sync_version: getMockSyncVersion(db, pid) };
      }
      const decision = String(payload.decision || (action === 'adminAddDecisionLog' ? 'PENDING' : '')).trim().toUpperCase();
      const reason = String(payload.reason || '').trim().slice(0, 500);
      if (['APPROVED', 'REJECTED', 'PENDING'].indexOf(decision) < 0) {
        return mockErr('VALIDATION', 'Keputusan harus disetujui, ditolak, atau menunggu keputusan.');
      }
      if (decision !== 'PENDING' && !reason) {
        return mockErr('VALIDATION', 'Alasan wajib diisi untuk keputusan disetujui/ditolak.');
      }
      const log = Array.isArray(proj.project_config.decision_log)
        ? proj.project_config.decision_log.map(x => Object.assign({}, x)) : [];
      let entry;
      if (action === 'adminAddDecisionLog') {
        const request = String(payload.request || '').trim().slice(0, 500);
        const requester = String(payload.requester || '').trim().slice(0, 120);
        const date = String(payload.date || '').trim().slice(0, 20);
        if (!request) return mockErr('VALIDATION', 'Isi permintaan perubahan wajib diisi.');
        if (!requester) return mockErr('VALIDATION', 'Nama peminta wajib diisi.');
        if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return mockErr('VALIDATION', 'Tanggal harus format YYYY-MM-DD.');
        }
        entry = { id: 'DEC-' + randomHex(4).toUpperCase(), date: date || now.slice(0, 10),
          request, requester, decision, reason, recorded_by: actor, recorded_at: now,
          updated_by: '', updated_at: '' };
        log.unshift(entry);
        proj.project_config.decision_log = log.slice(0, 100);
      } else {
        const entryId = String(payload.entryId || '').trim();
        entry = log.find(d => d.id === entryId);
        if (!entry) return mockErr('NOT_FOUND', 'Catatan keputusan tidak ditemukan.');
        entry.decision = decision;
        entry.reason = reason;
        if (entry.recorded_by === 'Klien' && entry.page_key) {
          if (decision === 'APPROVED' && entry.revision_status !== 'DONE') {
            entry.revision_status = 'OPEN'; entry.revision_opened_at = now;
          } else if (decision === 'REJECTED') {
            entry.revision_status = ''; entry.revision_opened_at = '';
          }
        }
        entry.updated_by = actor;
        entry.updated_at = now;
        proj.project_config.decision_log = log;
      }
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid,
        decision_log: proj.project_config.decision_log, entry,
        sync_version: getMockSyncVersion(db, pid) };
    }

    if (action === 'adminUpdateProjectNote') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const noteId = String(payload.noteId || '').trim();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek ' + pid + ' tidak ditemukan.');
      const text = String(payload.text || '').trim().slice(0, 400);
      const tag = String(payload.tag || 'CATATAN').trim().toUpperCase().slice(0, 28) || 'CATATAN';
      if (!text) return mockErr('VALIDATION', 'Isi catatan lapangan wajib diisi.');
      if (!proj.project_config) proj.project_config = {};
      const notes = Array.isArray(proj.project_config.margin_notes) ? proj.project_config.margin_notes.slice() : [];
      let updatedNote = null;
      for (let i = 0; i < notes.length; i++) {
        if (notes[i] && (notes[i].id === noteId || notes[i].note_id === noteId)) {
          updatedNote = Object.assign({}, notes[i], { tag, text, updated_at: now });
          notes[i] = updatedNote;
          break;
        }
      }
      if (!updatedNote) return mockErr('NOT_FOUND', 'Catatan lapangan tidak ditemukan.');
      proj.project_config.margin_notes = notes;
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, backend_rev: '2026-12-16-r103', project_id: pid, margin_notes: notes, note: updatedNote, sync_version: getMockSyncVersion(db, pid) };
    }

    if (action === 'adminDeleteProjectNote') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const noteId = String(payload.noteId || '').trim();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek ' + pid + ' tidak ditemukan.');
      if (!proj.project_config) proj.project_config = {};
      proj.project_config.margin_notes = (Array.isArray(proj.project_config.margin_notes) ? proj.project_config.margin_notes : []).filter(n => n.id !== noteId);
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid, margin_notes: proj.project_config.margin_notes, sync_version: getMockSyncVersion(db, pid) };
    }


    if (action === 'adminSetProjectArchived') {
      const pid = String(payload.projectId || '').trim().toUpperCase();
      const proj = db.projects[pid];
      if (!proj) return mockErr('NOT_FOUND', 'Proyek ' + pid + ' tidak ditemukan.');
      const archived = Boolean(payload.archived);
      if (!proj.project_config) proj.project_config = {};
      proj.project_config.is_archived = archived;
      proj.project_config.archived_at = archived ? now : '';
      proj.updated_at = now;
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, project_id: pid, is_archived: archived, archived_at: proj.project_config.archived_at, sync_version: getMockSyncVersion(db, pid) };
    }

    if (action === 'adminDeleteProject') {
      const pid = String(payload.projectId || payload.project_id || '').trim().toUpperCase();
      if (!pid || !db.projects[pid]) return mockErr('NOT_FOUND', 'Proyek ' + pid + ' tidak ditemukan.');
      delete db.projects[pid];
      Object.keys(db.latestStates || {}).forEach(k => {
        if (k.startsWith(pid + '__')) delete db.latestStates[k];
      });
      db.submissions = (db.submissions || []).filter(s => s.project_id !== pid);
      db.assets = (db.assets || []).filter(a => a.project_id !== pid);
      db.invoices = (db.invoices || []).filter(i => i.project_id !== pid);
      (db.leads || []).forEach(l => {
        if (l.converted_project_id === pid) {
          l.converted_project_id = '';
          if (l.status === 'CONVERTED') l.status = 'FOLLOW_UP';
        }
      });
      bumpMockSyncVersion(db, pid);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, deleted_project_id: pid, sync_version: getMockSyncVersion(db, 'admin') };
    }

    if (action === 'adminCheckOverdueInvoices') {
      const todayIso = now.slice(0, 10);
      const updated = [];
      (db.invoices || []).forEach(inv => {
        const dueStr = String(inv.due_date || '').trim().slice(0, 10);
        if (inv.status === 'UNPAID' && /^\d{4}-\d{2}-\d{2}$/.test(dueStr) && dueStr < todayIso) {
          inv.status = 'OVERDUE';
          inv.updated_at = now;
          updated.push({ invoice_no: inv.invoice_no, project_id: inv.project_id, title: inv.title, due_date: dueStr, grand_total: inv.grand_total });
          bumpMockSyncVersion(db, inv.project_id);
        }
      });
      if (!updated.length) bumpMockSyncVersion(db);
      saveMockDb(db);
      return { ok: true, backend_version: C.APP_VERSION, today: todayIso, updated_count: updated.length, overdue_invoices: updated, sync_version: getMockSyncVersion(db, 'admin') };
    }

    if (action === 'adminTestNotification') {
      return { ok: true, backend_version: C.APP_VERSION, channel: payload.channel || 'email', status: 'SENT', target: 'mode-lokal@example.com' };
    }

    return mockErr('VALIDATION', 'Aksi mock tidak dikenal: ' + action);
  }

  function clearMockPortalCachesInSession() {
    try {
      Object.keys(sessionStorage).filter(k => k.indexOf('agency_hub_portal_cache_v1_') === 0).forEach(k => {
        sessionStorage.removeItem(k);
      });
    } catch (e) { }
  }

  function handleAuthExpiredCleanup(action, parsed) {
    if (!parsed || !parsed.authExpired) return;
    if (String(action || '').startsWith('admin')) {
      setAdminToken('');
    } else if (action === 'getRequestConfig' || action === 'uploadRequestAttachment' || action === 'updateRequestAttachment' || action === 'deleteRequestAttachment' || action === 'submitProjectRequest') {
      setIntakeToken('');
    } else {
      setClientToken(HubState.accessToken, '');
      clearMockPortalCachesInSession();
    }
  }

  async function apiCall(action, payload, method) {
    const url = getApiUrl();
    if (!url) {
      HubState.isLiveApi = false;
      const mockRes = mockApiHandler(action, payload || {});
      handleAuthExpiredCleanup(action, mockRes);
      return mockRes;
    }
    HubState.isLiveApi = true;

    const controller = new AbortController();
    // Apps Script cold-start + overview bisa >25 dtk; batas per aksi agar
    // login/overview/generate PDF tidak gagal timeout di cold start.
    const timeoutMs = { adminLogin: 60000, adminGetOverview: 90000,
      adminGenerateDocumentPdf: 90000, adminPreviewPortal: 60000,
      adminSetDocumentSharing: 60000, adminMarkDocumentSendPrepared: 60000,
      adminPrepareDocumentHandover: 90000, adminMarkHandoverSendPrepared: 60000 }[action] || 45000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      let res;
      if (method === 'GET' && action === 'ping') {
        const qs = new URLSearchParams(Object.assign({ action }, payload || {}));
        res = await fetch(url + '?' + qs.toString(), { method: 'GET', signal: controller.signal });
      } else {
        // Semua endpoint non-ping menggunakan POST text/plain untuk menghindari CORS preflight GAS.
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(Object.assign({ action }, payload || {})),
          signal: controller.signal
        });
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const rawText = await res.text();
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (e) {
        throw new Error('Respons server tidak dapat dibaca. Periksa kembali alamat server Google Apps Script.');
      }
      handleAuthExpiredCleanup(action, parsed);
      return parsed;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('Koneksi ke server terlalu lama (batas waktu habis). Silakan coba lagi.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('storage', (e) => {
      if (e && e.key === C.LOCAL_MOCK_KEY && !getApiUrl()) {
        global.dispatchEvent(new CustomEvent('agencyhub:mock-storage-sync'));
      }
    });
  }

  global.AgencyHubApi = {
    HubState,
    slugifyClientBrand,
    getApiUrl,
    isValidGasUrl,
    isForcedMockMode,
    getAdminToken,
    setAdminToken,
    getIntakeToken,
    setIntakeToken,
    getClientToken,
    setClientToken,
    sha256Hex,
    apiCall
  };
})(window);
