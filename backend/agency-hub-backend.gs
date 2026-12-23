/**
 * Agency Hub Portal Backend (Google Apps Script v2.0.0)
 * Serverless Google Sheets + Google Drive hub for Stage 0 Intake, Invites,
 * Lead-to-Project Conversion, Blueprints, Client Portal, Invoices, and Reviews.
 */

const BACKEND_VERSION = '2.0.0';
const BACKEND_REVISION = '2026-12-23-r142';
// Angka yang tampil ke klien (SLA, masa berlaku proposal, sesi portal,
// ambang stale) TIDAK paten di kode: nilainya diatur pengembang di
// Workspace Pengembang -> Pengaturan, tersimpan di sheet Settings, dan
// konstanta di bawah ini hanya nilai default bila setting belum diisi.
const DEFAULT_SLA_RESPONSE_BUSINESS_DAYS = 1;
const DEFAULT_SLA_REVIEW_BUSINESS_DAYS = 1;
const DEFAULT_PROPOSAL_VALIDITY_DAYS = 14;
const DEFAULT_CLIENT_SESSION_MAX_HOURS = 12;
const DEFAULT_MAGIC_LINK_VALIDITY_DAYS = 2;
// Antrean dianggap stale bila menunggu tindakan pengembang lebih dari
// sekian hari kerja (Senin-Jumat, Asia/Jakarta). Tanpa cron/trigger:
// flag dihitung saat admin overview dimuat (lihat computeStaleQueue_).
const DEFAULT_STALE_THRESHOLD_BUSINESS_DAYS = 1;

// Template pesan WhatsApp default (pengembang -> klien & klien -> studio).
// Teks aktif diatur pengembang di Pengaturan, tersimpan sebagai JSON di
// Settings WA_TEMPLATES_JSON; konstanta ini hanya fallback bila kosong.
// Placeholder: {nama} {proyek} {nomor} {status} {aksi} {batas} {portal}
// {total} {tahap} {sla} {validitas} {studio} {bank} {berlaku} {dokumen} {drive}. {berlaku}
// adalah kalimat masa berlaku magic link WhatsApp (hanya template aksi
// klien). Pesan hanya
// prefilled lewat tautan wa.me, tidak pernah terkirim otomatis.
const WA_TEMPLATE_MAX_CHARS = 1200;
const DEFAULT_WA_TEMPLATES = {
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
};
// Sidik jari default WA lama; lihat WA_LEGACY_TEMPLATE_HASHES di config.js.
const LEGACY_WA_TEMPLATE_HASHES = {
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
};
const CLIENT_WA_TEMPLATE_KEYS = ['client_proposal_question', 'client_payment_proof',
  'client_data_submitted', 'client_progress_question', 'client_magic_link_request',
  'client_completion_confirmation'];

const DEFAULT_AGENCY_NAME = 'Agency Hub Studio';
const DEFAULT_DOCUMENT_ABOUT_ID = 'Agency Hub Portal membantu UMKM, profesional, dan organisasi membangun website, aplikasi, otomasi AI, dan sistem digital yang rapi dan terukur.';
const DEFAULT_DOCUMENT_ABOUT_EN = 'Agency Hub Portal helps small businesses, professionals, and organizations build websites, applications, AI automation, and digital systems that are tidy and measurable.';
const DEFAULT_PAYMENT_SAFETY_ID = 'Pembayaran hanya ke rekening atas nama {holder}. Bila ada permintaan ganti rekening, konfirmasi dulu ke x@sigitadi.id sebelum transfer.';
const DEFAULT_PAYMENT_SAFETY_EN = 'Payments must go only to the account in the name of {holder}. If anyone asks you to change the destination account, confirm first at x@sigitadi.id before transferring.';
function resolveDocumentSettings_(settings) {
  const s = settings || {};
  const prefix = sanitizeSingleLine_(s.DOCUMENT_NUMBER_PREFIX || '', 12).toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'SA';
  return {
    document_number_prefix: prefix,
    payment_safety_id: sanitizeSingleLine_(s.PAYMENT_SAFETY_ID || '', 400) || DEFAULT_PAYMENT_SAFETY_ID,
    payment_safety_en: sanitizeSingleLine_(s.PAYMENT_SAFETY_EN || '', 400) || DEFAULT_PAYMENT_SAFETY_EN
  };
}
function resolveDocumentAbout_(settings) {
  const s = settings || {};
  return {
    id: sanitizeSingleLine_(s.DOCUMENT_ABOUT_ID || '', 400) || DEFAULT_DOCUMENT_ABOUT_ID,
    en: sanitizeSingleLine_(s.DOCUMENT_ABOUT_EN || '', 400) || DEFAULT_DOCUMENT_ABOUT_EN
  };
}
const DEFAULT_ROOT_DRIVE_FOLDER_ID = '1VGmPryh-6vOveD7knxisdwwh2QeiIiaY';
// Root arsip proyek & dokumen klien: folder mandiri di My Drive pemilik
// script, DI LUAR folder development "Agency Hub Portal", supaya arsip
// invoice/BAST klien aman bila folder development dibersihkan/dilupakan
// (instruksi Sigit 16 Des 2026). ID-nya disimpan di setting
// CLIENT_DOCS_ROOT_FOLDER_ID setelah pertama kali dibuat/ditemukan.
const CLIENT_DOCS_ROOT_FOLDER_NAME = 'Agency Hub Studio \u2014 Proyek & Dokumen Klien';
const DEFAULT_SPREADSHEET_ID = '1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk';
const DEFAULT_SPREADSHEET_URL = 'https://docs.google.com/spreadsheets/d/1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk/edit?gid=0#gid=0';

const HASH_ITERATIONS = 2000;
const ADMIN_SESSION_TTL_SEC = 1800;
const ADMIN_SESSION_MAX_MS = 14400 * 1000;
const CLIENT_SESSION_TTL_SEC = 7200;
// Batas keras sesi klien (anti sesi rusak/abadi); batas normalnya dari
// setting CLIENT_SESSION_MAX_HOURS (default 12 jam).
const CLIENT_SESSION_MAX_HARD_MS = 72 * 60 * 60 * 1000;
const INVITE_SESSION_TTL_SEC = 7200;
const INVITE_SESSION_MAX_MS = 2 * 60 * 60 * 1000;
const INTAKE_SESSION_TTL_SEC = 7200;
const LOCKOUT_MAX_FAILS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_TTL_SEC = 900;
const MAX_CELL_CHARS = 48000;
const MAX_POST_RAW_CHARS = 22 * 1024 * 1024;
const SIGNATURE_INLINE_LIMIT = 40000;
const MAX_PASSWORD_CHARS = 128;
const MAX_PIN_CHARS = 32;
const MAX_PASSCODE_CHARS = 128;
const UPLOAD_RATE_GLOBAL_MAX = 25;
const UPLOAD_RATE_OWNER_MAX = 10;
const VERIFY_DOC_RATE_MAX = 60;
const META_MISS_RATE_MAX = 60;

const PORTAL_SHEETS = {
  SETTINGS: 'Settings',
  BLUEPRINTS: 'Blueprints',
  INVITES: 'RequestInvites',
  LEADS: 'Leads',
  PROJECTS: 'Projects',
  SUBMISSIONS: 'Submissions',
  LATEST_STATE: 'LatestState',
  CLIENT_ASSETS: 'ClientAssets',
  INVOICES: 'Invoices'
};

const COL_AH_SETTINGS = {
  KEY: 0,
  VALUE: 1,
  DESCRIPTION: 2
};

const COL_AH_BLUEPRINTS = {
  BLUEPRINT_ID: 0,
  NAME: 1,
  CATEGORY: 2,
  DEFAULT_PRICE: 3,
  DEFAULT_DP_PERCENT: 4,
  DEFAULT_TIMELINE: 5,
  SCOPE_JSON: 6,
  DATA_BLOCKS_JSON: 7,
  CHECKLISTS_JSON: 8,
  UPDATED_AT: 9
};

const COL_AH_INVITES = {
  INVITE_CODE: 0,
  PROSPECT_NAME: 1,
  PROSPECT_EMAIL: 2,
  PROSPECT_WA: 3,
  PRESET_BLUEPRINT_ID: 4,
  CUSTOM_NOTE: 5,
  STATUS: 6,
  CREATED_AT: 7,
  USED_AT: 8,
  INVITE_TOKEN: 9,
  INVITE_PIN: 10
};

const COL_AH_LEADS = {
  REQUEST_ID: 0,
  INVITE_CODE: 1,
  CLIENT_NAME: 2,
  COMPANY_NAME: 3,
  CLIENT_EMAIL: 4,
  CLIENT_WA: 5,
  PROJECT_TYPE: 6,
  BLUEPRINT_ID: 7,
  BUDGET_RANGE: 8,
  TARGET_DEADLINE: 9,
  BRIEF_SUMMARY: 10,
  PAYLOAD_JSON: 11,
  ATTACHMENTS_JSON: 12,
  DRIVE_FOLDER_ID: 13,
  STATUS: 14,
  CONVERTED_PROJECT_ID: 15,
  CREATED_AT: 16
};

const COL_AH_PROJECTS = {
  PROJECT_ID: 0,
  SOURCE_REQUEST_ID: 1,
  BLUEPRINT_ID: 2,
  CLIENT_NAME: 3,
  CLIENT_EMAIL: 4,
  ACCESS_PIN: 5,
  IS_PORTAL_ACTIVE: 6,
  ACTIVE_PAGES_JSON: 7,
  COMMERCIAL_JSON: 8,
  PROJECT_CONFIG_JSON: 9,
  MILESTONES_JSON: 10,
  REVIEW_STATUS_JSON: 11,
  DRIVE_FOLDER_ID: 12,
  UPDATED_AT: 13,
  ACCESS_TOKEN: 14,
  ACCESS_PIN_SALT: 15,
  ACCESS_PIN_HASH: 16,
  MAGIC_LINK_JSON: 17
};

const COL_AH_SUBMISSIONS = {
  SUBMISSION_ID: 0,
  PROJECT_ID: 1,
  PAGE_KEY: 2,
  MODE: 3,
  CLIENT_NAME: 4,
  CLIENT_EMAIL: 5,
  SUMMARY_TEXT: 6,
  PAYLOAD_JSON: 7,
  SIGNATURE_NAME: 8,
  SUBMITTED_AT: 9,
  EMAIL_STATUS: 10,
  TELEGRAM_STATUS: 11,
  REVIEW_STATUS: 12,
  REVIEW_NOTE: 13,
  REVIEWED_AT: 14
};

const COL_AH_LATEST = {
  STATE_KEY: 0,
  PROJECT_ID: 1,
  PAGE_KEY: 2,
  MODE: 3,
  PAYLOAD_JSON: 4,
  UPDATED_AT: 5,
  REVIEW_STATUS: 6,
  REVIEW_NOTE: 7,
  REVIEWED_AT: 8
};

const COL_AH_ASSETS = {
  ASSET_ID: 0,
  PROJECT_ID: 1,
  CATEGORY: 2,
  FILE_NAME: 3,
  MIME_TYPE: 4,
  FILE_URL: 5,
  DRIVE_FILE_ID: 6,
  UPLOADED_BY: 7,
  UPLOADED_AT: 8
};

const COL_AH_INVOICES = {
  INVOICE_NO: 0,
  PROJECT_ID: 1,
  TITLE: 2,
  ISSUE_DATE: 3,
  DUE_DATE: 4,
  ITEMS_JSON: 5,
  SUBTOTAL: 6,
  DISCOUNT: 7,
  TAX_PCT: 8,
  GRAND_TOTAL: 9,
  PAYMENT_INFO_JSON: 10,
  STATUS: 11,
  PAYMENT_PROOF_URL: 12,
  CLIENT_NOTE: 13,
  ADMIN_NOTE: 14,
  PAID_AT: 15,
  CREATED_AT: 16,
  UPDATED_AT: 17
};

const HEADERS_SETTINGS = ['key', 'value', 'description'];

const HEADERS_BLUEPRINTS = [
  'blueprint_id', 'name', 'category', 'default_price', 'default_dp_percent',
  'default_timeline', 'scope_json', 'data_blocks_json', 'checklists_json', 'updated_at'
];

const HEADERS_INVITES = [
  'invite_code', 'prospect_name', 'prospect_email', 'prospect_wa',
  'preset_blueprint_id', 'custom_note', 'status', 'created_at', 'used_at', 'invite_token', 'invite_pin'
];

const HEADERS_LEADS = [
  'request_id', 'invite_code', 'client_name', 'company_name', 'client_email',
  'client_wa', 'project_type', 'blueprint_id', 'budget_range', 'target_deadline',
  'brief_summary', 'payload_json', 'attachments_json', 'drive_folder_id',
  'status', 'converted_project_id', 'created_at'
];

const HEADERS_PROJECTS = [
  'project_id', 'source_request_id', 'blueprint_id', 'client_name', 'client_email',
  'access_pin', 'is_portal_active', 'active_pages_json', 'commercial_json',
  'project_config_json', 'milestones_json', 'review_status_json', 'drive_folder_id', 'updated_at',
  'access_token', 'access_pin_salt', 'access_pin_hash', 'magic_link_json'
];

const HEADERS_SUBMISSIONS = [
  'submission_id', 'project_id', 'page_key', 'mode', 'client_name',
  'client_email', 'summary_text', 'payload_json', 'signature_name',
  'submitted_at', 'email_status', 'telegram_status',
  'review_status', 'review_note', 'reviewed_at'
];

const HEADERS_LATEST = [
  'state_key', 'project_id', 'page_key', 'mode', 'payload_json',
  'updated_at', 'review_status', 'review_note', 'reviewed_at'
];

const HEADERS_ASSETS = [
  'asset_id', 'project_id', 'category', 'file_name', 'mime_type',
  'file_url', 'drive_file_id', 'uploaded_by', 'uploaded_at'
];

const HEADERS_INVOICES = [
  'invoice_no', 'project_id', 'title', 'issue_date', 'due_date',
  'items_json', 'subtotal', 'discount', 'tax_pct', 'grand_total',
  'payment_info_json', 'status', 'payment_proof_url', 'client_note',
  'admin_note', 'paid_at', 'created_at', 'updated_at'
];

const VALID_PAGES = ['kickoff', 'proposal', 'revisi', 'data', 'invoice', 'uat', 'golive', 'bast'];
const SIGN_OFF_PAGES = ['proposal', 'uat', 'golive', 'bast'];
const PROTECTED_BLUEPRINTS = ['COMPANY_PROFILE', 'LANDING_PAGE', 'CUSTOM_BLANK'];
const VALID_INVOICE_STATUSES = ['DRAFT', 'UNPAID', 'VERIFYING', 'PAID', 'OVERDUE', 'VOID'];
const VALID_LEAD_STATUSES = ['NEW', 'FOLLOW_UP', 'CONVERTED', 'ARCHIVED'];
const VALID_REVIEW_STATUSES = ['PENDING_REVIEW', 'APPROVED', 'REVISION_NEEDED'];
const VALID_ASSET_CATEGORIES = ['general', 'logo', 'photo', 'document', 'brand_guideline', 'content', 'payment_proof', 'deliverable'];

const PAGE_LABELS = {
  kickoff: '0. Progres & Panduan',
  proposal: '1. Proposal & SOW',
  revisi: '2. Change Request / Revisi',
  data: '3. Form Isian Data',
  invoice: '4. Tagihan & Invoice',
  uat: '5. QA / UAT Sign-Off',
  golive: '6. Checklist Go-Live',
  bast: '7. BAST & SLA'
};

const PROP_KEYS = {
  ADMIN_PASS_SALT: 'ADMIN_PASS_SALT',
  ADMIN_PASS_HASH: 'ADMIN_PASS_HASH',
  ADMIN_PASS_ITERS: 'ADMIN_PASS_ITERS',
  ADMIN_SETUP_DONE: 'ADMIN_SETUP_DONE',
  ADMIN_SETUP_TOKEN_HASH: 'ADMIN_SETUP_TOKEN_HASH',
  ADMIN_SESSION_EPOCH: 'ADMIN_SESSION_EPOCH',
  TELEGRAM_BOT_TOKEN: 'TELEGRAM_BOT_TOKEN',
  PASSCODE_SALT: 'PUBLIC_REQUEST_PASSCODE_SALT',
  PASSCODE_HASH: 'PUBLIC_REQUEST_PASSCODE_HASH',
  PASSCODE_ITERS: 'PUBLIC_REQUEST_PASSCODE_ITERS',
  PIN_PEPPER: 'PIN_PEPPER',
  TARGET_SPREADSHEET_ID: 'TARGET_SPREADSHEET_ID'
};

const MASK_PROP_MARKER = '[DISIMPAN_DI_SCRIPT_PROPERTIES]';
const SYNC_CACHE_TTL_SEC = 21600;
const SYNC_KEY_ADMIN = 'sync_ver_admin';
const SYNC_KEY_GLOBAL = 'sync_ver_global';
const SYNC_KEY_PROJECT_PREFIX = 'sync_ver_prj_';

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('Agency Hub Portal')
      .addItem('Inisialisasi Database & Drive', 'setupAgencyHubDatabase')
      .addItem('Aktifkan Trigger Auto-Sync Edit Sheet', 'installSheetAutoSyncTrigger')
      .addItem('Aktifkan Email Rangkuman Developer (Pagi/Sore)', 'installDeveloperNotificationTriggers')
      .addItem('Reset Lockout Login Admin', 'resetAdminLoginLockout')
      .addItem('Reset Password Admin', 'resetAdminPassword')
      .addItem('Reset Target Spreadsheet ke Sheet Aktif', 'resetTargetSpreadsheet')
      .addToUi();
  } catch (e) {
    // Non-UI trigger context
  }
}

function onSheetEditBumpSync_(e) {
  try {
    bumpSyncVersion_();
  } catch (err) {
    // Ignore trigger sync errors so sheet editing never blocks
  }
}

function installSheetAutoSyncTrigger() {
  const ss = getPortalSpreadsheet_();
  if (typeof ScriptApp !== 'undefined' && ScriptApp && ScriptApp.getProjectTriggers) {
    const existing = ScriptApp.getProjectTriggers();
    existing.forEach(function (tr) {
      if (tr && tr.getHandlerFunction && tr.getHandlerFunction() === 'onSheetEditBumpSync_') {
        ScriptApp.deleteTrigger(tr);
      }
    });
    ScriptApp.newTrigger('onSheetEditBumpSync_')
      .forSpreadsheet(ss)
      .onEdit()
      .create();
  }
  bumpSyncVersion_();
  const msg = 'Trigger Auto-Sync Edit Sheet aktif pada spreadsheet ini.';
  try {
    SpreadsheetApp.getUi().alert(msg);
  } catch (e) {
    // Non-UI context
  }
  return { ok: true, message: msg };
}

function resetTargetSpreadsheet() {
  PropertiesService.getScriptProperties().deleteProperty(PROP_KEYS.TARGET_SPREADSHEET_ID);
  return { ok: true, message: 'Target Spreadsheet dikembalikan ke Google Sheet aktif bawaan.' };
}

function extractGoogleResourceId_(raw, kind) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (kind === 'sheet') {
    const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m) return m[1];
    if (/^[a-zA-Z0-9_-]{10,}$/.test(s)) return s;
    return null;
  }
  const mf = s.match(/\/folders\/([a-zA-Z0-9_-]{10,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (mf) return mf[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(s)) return s;
  return null;
}

// Per-execution memo: one Apps Script request = one spreadsheet handle.
// Overview alone called openById ~9 times through its helpers; each is a
// Sheets round-trip. Safe: the handle is identical within one execution.
let __portalSpreadsheetMemo_ = null;
function getPortalSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const targetId = String(props.getProperty(PROP_KEYS.TARGET_SPREADSHEET_ID) || '').trim();
  // Keyed by target id: adminSaveSettings can switch the target spreadsheet,
  // and a stale handle must never survive that switch.
  if (__portalSpreadsheetMemo_ && __portalSpreadsheetMemo_.key === targetId) {
    return __portalSpreadsheetMemo_.ss;
  }
  let ss;
  if (targetId) {
    ss = SpreadsheetApp.openById(targetId);
  } else {
    ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(DEFAULT_SPREADSHEET_ID);
  }
  __portalSpreadsheetMemo_ = { key: targetId, ss: ss };
  __headerColMapMemo_ = {};
  return ss;
}

function getPortalSpreadsheetUrl_(ss) {
  if (ss && ss.getUrl) {
    const u = String(ss.getUrl() || '').trim();
    if (u) return u;
  }
  return DEFAULT_SPREADSHEET_URL;
}

function resetAdminLoginLockout() {
  CacheService.getScriptCache().remove('lock_admin');
  return { ok: true, message: 'Lockout login admin telah direset.' };
}

function getAdminSessionEpoch_(props) {
  const store = props || PropertiesService.getScriptProperties();
  return String(store.getProperty(PROP_KEYS.ADMIN_SESSION_EPOCH) || '1');
}

function rotateAdminSessionEpoch_(props) {
  const store = props || PropertiesService.getScriptProperties();
  const nextEpoch = generateRandomHex_(8);
  store.setProperty(PROP_KEYS.ADMIN_SESSION_EPOCH, nextEpoch);
  return nextEpoch;
}

function issueAdminSetupToken_(props) {
  const store = props || PropertiesService.getScriptProperties();
  const token = generateRandomHex_(16);
  store.setProperty(PROP_KEYS.ADMIN_SETUP_TOKEN_HASH, sha256Hex_(token));
  return token;
}

function isValidTelegramBotToken_(token) {
  const s = String(token || '').trim();
  return /^[0-9]{6,14}:[A-Za-z0-9_-]{20,}$/.test(s);
}

function resetAdminPassword() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty(PROP_KEYS.ADMIN_PASS_SALT);
  props.deleteProperty(PROP_KEYS.ADMIN_PASS_HASH);
  props.deleteProperty(PROP_KEYS.ADMIN_PASS_ITERS);
  props.deleteProperty(PROP_KEYS.ADMIN_SETUP_DONE);
  rotateAdminSessionEpoch_(props);
  clearAuthFailures_('lock_admin_setup');
  const setupToken = issueAdminSetupToken_(props);
  try {
    const ui = SpreadsheetApp.getUi();
    if (ui && ui.alert) {
      ui.alert('Reset Password Admin', 'Password admin dihapus.\n\nToken Setup Sekali Pakai:\n' + setupToken + '\n\nSimpan token ini untuk mengatur password admin baru.', ui.ButtonSet.OK);
    }
  } catch (e) {}
  return {
    ok: true,
    setup_token: setupToken,
    message: 'Password admin dihapus. Gunakan token setup sekali pakai untuk mengatur password baru.'
  };
}

function nowWib_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
}

function yearWib_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy');
}

/* --- Stale queue (pengingat tanpa cron) ---
 * Timestamp sheet disimpan sebagai teks WIB 'yyyy-MM-dd HH:mm:ss'
 * (lihat nowWib_). Umur hari kerja = jumlah tanggal Senin-Jumat yang
 * sudah berlalu sejak tanggal kejadian (eksklusif) sampai hari ini WIB
 * (inklusif). Contoh: masuk Jumat -> Senin = 1, Selasa = 2 (stale).
 * Masuk Senin -> Selasa = 1 (belum stale), Rabu = 2 (stale). */
function wibDateParts_(value) {
  const m = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { y: y, mo: mo, d: d, utcMs: Date.UTC(y, mo - 1, d) };
}

function businessDaysSinceWib_(value, nowOpt) {
  const start = wibDateParts_(value);
  if (!start) return null;
  const todayStr = Utilities.formatDate(nowOpt || new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  const today = wibDateParts_(todayStr);
  if (!today || today.utcMs <= start.utcMs) return 0;
  let count = 0;
  // Batas iterasi 370 hari agar data lama/rusak tidak membuat loop panjang.
  for (let ms = start.utcMs + 86400000, steps = 0; ms <= today.utcMs && steps < 370; ms += 86400000, steps++) {
    const dow = new Date(ms).getUTCDay();
    if (dow >= 1 && dow <= 5) count++;
  }
  return count;
}

function isStaleBusinessAge_(value, nowOpt, thresholdOpt) {
  const age = businessDaysSinceWib_(value, nowOpt);
  const threshold = (typeof thresholdOpt === 'number') ? thresholdOpt : DEFAULT_STALE_THRESHOLD_BUSINESS_DAYS;
  return age !== null && age > threshold;
}

/* Ringkasan antrean stale untuk admin overview. Murni baca data yang
 * sudah dimuat overview; tidak menulis sheet, tidak mengirim email,
 * dan tidak butuh trigger/cron. Item tertua diurutkan di depan. */
function computeStaleQueue_(leads, submissions, invoices, nowOpt, thresholdOpt) {
  const now = nowOpt || new Date();
  const threshold = (typeof thresholdOpt === 'number') ? thresholdOpt : DEFAULT_STALE_THRESHOLD_BUSINESS_DAYS;
  const items = [];
  const counts = { leads: 0, proposals: 0, data_reviews: 0, other_reviews: 0, invoices: 0 };
  (leads || []).forEach(function (l) {
    if (!l || ['NEW','FOLLOW_UP'].indexOf(String(l.status || '').toUpperCase()) === -1) return;
    const age = businessDaysSinceWib_(l.created_at, now);
    if (age === null || age <= threshold) return;
    counts.leads++;
    items.push({ kind: 'lead', id: l.request_id || '', label: sanitizeSingleLine_(l.client_name || l.request_id || '', 80), since: asString_(l.created_at), age_business_days: age, next_action: 'Tinjau lead & kirim proposal/estimasi' });
  });
  const latestSubByPage = {};
  (submissions || []).forEach(function (s) {
    if (!s) return;
    const k = String(s.project_id || '') + '__' + String(s.page_key || '').toLowerCase();
    if (!latestSubByPage[k] || String(s.submitted_at || '') > String(latestSubByPage[k].submitted_at || '')) latestSubByPage[k] = s;
  });
  Object.keys(latestSubByPage).map(function (k) { return latestSubByPage[k]; }).forEach(function (s) {
    if (!s || String(s.mode || '').toUpperCase() !== 'SUBMIT') return;
    if (String(s.review_status || '').toUpperCase() !== 'PENDING_REVIEW') return;
    const age = businessDaysSinceWib_(s.submitted_at, now);
    if (age === null || age <= threshold) return;
    const pageKey = String(s.page_key || '').toLowerCase();
    const kind = pageKey === 'proposal' ? 'proposal' : (pageKey === 'data' ? 'data_review' : 'review');
    if (kind === 'proposal') counts.proposals++;
    else if (kind === 'data_review') counts.data_reviews++;
    else counts.other_reviews++;
    items.push({ kind: kind, id: s.submission_id || '', project_id: s.project_id || '', page_key: pageKey, label: sanitizeSingleLine_(s.client_name || s.project_id || '', 80), since: asString_(s.submitted_at), age_business_days: age, next_action: kind === 'data_review' ? 'Review data klien (setujui / minta revisi)' : 'Review kiriman klien (setujui / minta revisi)' });
  });
  const todayStr = Utilities.formatDate(now, 'Asia/Jakarta', 'yyyy-MM-dd');
  (invoices || []).forEach(function (inv) {
    if (!inv) return;
    const status = String(inv.status || '').toUpperCase();
    if (status === 'VERIFYING') {
      const since = inv.updated_at || inv.created_at || inv.issue_date;
      const age = businessDaysSinceWib_(since, now);
      if (age === null || age <= threshold) return;
      counts.invoices++;
      items.push({ kind: 'invoice_verify', id: inv.invoice_no || '', project_id: inv.project_id || '', label: sanitizeSingleLine_(inv.title || inv.invoice_no || '', 80), since: asString_(since), age_business_days: age, next_action: 'Verifikasi bukti pembayaran' });
    } else if ((status === 'UNPAID' || status === 'OVERDUE') && inv.due_date && String(inv.due_date).slice(0, 10) < todayStr) {
      const age = businessDaysSinceWib_(inv.due_date, now);
      if (age === null || age <= threshold) return;
      counts.invoices++;
      items.push({ kind: 'invoice_overdue', id: inv.invoice_no || '', project_id: inv.project_id || '', label: sanitizeSingleLine_(inv.title || inv.invoice_no || '', 80), since: asString_(inv.due_date), age_business_days: age === null ? 0 : age, next_action: 'Ingatkan klien soal invoice lewat jatuh tempo' });
    }
  });
  items.sort(function (a, b) {
    if (b.age_business_days !== a.age_business_days) return b.age_business_days - a.age_business_days;
    return String(a.since || '') < String(b.since || '') ? -1 : 1;
  });
  return {
    generated_at: Utilities.formatDate(now, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss'),
    threshold_business_days: threshold,
    total: items.length,
    counts: counts,
    oldest: items.slice(0, 10)
  };
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function errOut_(code, message, extra) {
  return Object.assign({
    ok: false,
    backend_version: BACKEND_VERSION,
    error_code: code || 'VALIDATION',
    error: String(message || 'Permintaan tidak valid.')
  }, extra || {});
}

function withScriptLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function escapeHtml_(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatIdr_(amount) {
  const num = Math.round(Number(amount) || 0);
  const str = String(Math.abs(num)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (num < 0 ? '-Rp ' : 'Rp ') + str;
}

function parseJsonSafe_(raw, fallback) {
  try {
    if (raw === undefined || raw === null || raw === '') return fallback;
    if (typeof raw === 'object') return raw;
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

function asString_(val) {
  if (val === undefined || val === null) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  }
  return String(val);
}

function asIsoDate_(val) {
  if (val === undefined || val === null || val === '') return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return String(val).trim();
}

function asBool_(val, fallback) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const s = String(val === undefined || val === null ? '' : val).trim().toUpperCase();
  if (!s) return Boolean(fallback);
  if (s === 'TRUE' || s === 'BENAR' || s === '1' || s === 'YES' || s === 'YA') return true;
  if (s === 'FALSE' || s === 'SALAH' || s === '0' || s === 'NO' || s === 'TIDAK') return false;
  return Boolean(fallback);
}

function asNumber_(val, fallback) {
  if (typeof val === 'number') return isNaN(val) ? (fallback || 0) : val;
  if (val === undefined || val === null || val === '') return fallback || 0;
  const direct = Number(val);
  if (!isNaN(direct)) return direct;
  const cleaned = String(val).replace(/[^0-9.,-]/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
  const parsed = Number(cleaned);
  return isNaN(parsed) ? (fallback || 0) : parsed;
}

function sanitizeSingleLine_(str, maxLen) {
  const clean = String(str === undefined || str === null ? '' : str)
    .replace(/[\r\n\x00-\x1F\x7F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return maxLen ? clean.slice(0, maxLen) : clean;
}

function sanitizeAgencyName_(raw) {
  const clean = sanitizeSingleLine_(raw, 60);
  return clean || DEFAULT_AGENCY_NAME;
}

function sanitizeSheetCell_(val) {
  if (typeof val !== 'string') return val;
  if (/^[\s\u00A0]*[=+\-@\t\r]/.test(val) || /^[\t\r]/.test(val)) {
    return "'" + val;
  }
  return val;
}

function sanitizeHttpUrl_(url, allowDataImage) {
  const raw = String(url === undefined || url === null ? '' : url).trim();
  if (!raw) return '';
  if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(raw)) {
    return raw;
  }
  if (/^https?:\/\/[^\s"'<>]+$/i.test(raw)) {
    return raw;
  }
  return '';
}

function isValidEmail_(email) {
  const s = String(email || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}

function normalizeAdminEmailList_(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return { ok: true, value: '' };
  const parts = txt.split(/[,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  if (!parts.length) return { ok: true, value: '' };
  if (parts.length > 5) {
    return { ok: false, error: 'Maksimal 5 alamat email pengembang yang dapat didaftarkan.' };
  }
  const seen = {};
  const valid = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!isValidEmail_(p)) {
      return { ok: false, error: 'Format email pengembang tidak valid: ' + p };
    }
    const lower = p.toLowerCase();
    if (!seen[lower]) {
      seen[lower] = true;
      valid.push(p);
    }
  }
  return { ok: true, value: valid.join(', ') };
}

function inferUploadMime_(mimeType, rawName) {
  let mime = String(mimeType || '').trim().toLowerCase();
  const name = String(rawName || '').trim().toLowerCase();
  if (mime === 'image/jpg') mime = 'image/jpeg';
  if (!mime || mime === 'application/octet-stream') {
    if (name.endsWith('.png')) mime = 'image/png';
    else if (name.endsWith('.jpg') || name.endsWith('.jpeg')) mime = 'image/jpeg';
    else if (name.endsWith('.webp')) mime = 'image/webp';
    else if (name.endsWith('.gif')) mime = 'image/gif';
    else if (name.endsWith('.pdf')) mime = 'application/pdf';
    else if (name.endsWith('.mp4') || name.endsWith('.m4v')) mime = 'video/mp4';
    else if (name.endsWith('.webm')) mime = 'video/webm';
    else if (name.endsWith('.mov')) mime = 'video/quicktime';
    else if (name.endsWith('.avi')) mime = 'video/x-msvideo';
    else if (name.endsWith('.mkv')) mime = 'video/x-matroska';
    else if (name.endsWith('.mp3')) mime = 'audio/mpeg';
    else if (name.endsWith('.wav')) mime = 'audio/wav';
    else if (name.endsWith('.ogg')) mime = 'audio/ogg';
    else if (name.endsWith('.m4a')) mime = 'audio/mp4';
    else if (name.endsWith('.aac')) mime = 'audio/aac';
    else if (name.endsWith('.flac')) mime = 'audio/flac';
    else if (name.endsWith('.doc')) mime = 'application/msword';
    else if (name.endsWith('.docx')) mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    else if (name.endsWith('.xls')) mime = 'application/vnd.ms-excel';
    else if (name.endsWith('.xlsx')) mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    else if (name.endsWith('.ppt')) mime = 'application/vnd.ms-powerpoint';
    else if (name.endsWith('.pptx')) mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    else if (name.endsWith('.zip')) mime = 'application/zip';
    else if (name.endsWith('.csv')) mime = 'text/csv';
    else if (name.endsWith('.txt')) mime = 'text/plain';
  }
  return mime;
}

function isAllowedUploadFile_(mimeType, rawName) {
  const name = String(rawName || '').trim().toLowerCase();
  const blockedExts = ['.exe', '.bat', '.cmd', '.sh', '.ps1', '.vbs', '.js', '.mjs', '.html', '.htm', '.svg', '.php', '.asp', '.jsp'];
  for (let i = 0; i < blockedExts.length; i++) {
    if (name.endsWith(blockedExts[i])) return false;
  }
  const m = String(mimeType || '').trim().toLowerCase();
  if (!m) return false;
  const allowedMimes = [
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'video/x-msvideo',
    'video/x-matroska',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/ogg',
    'audio/mp4',
    'audio/aac',
    'audio/flac',
    'audio/webm',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
    'application/x-zip-compressed',
    'text/plain',
    'text/csv'
  ];
  return allowedMimes.indexOf(m) !== -1;
}

function sanitizeFileName_(rawName, mimeType) {
  const extMap = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'application/pdf': 'pdf',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'video/x-msvideo': 'avi',
    'video/x-matroska': 'mkv',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'audio/flac': 'flac',
    'audio/webm': 'weba',
    'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.ms-excel': 'xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    'application/vnd.ms-powerpoint': 'ppt',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
    'application/zip': 'zip',
    'application/x-zip-compressed': 'zip',
    'text/csv': 'csv',
    'text/plain': 'txt'
  };
  let origExt = '';
  const m = String(rawName || '').trim().match(/\.([A-Za-z0-9]{1,8})$/);
  if (m) origExt = m[1].toLowerCase();
  const expectedExt = extMap[mimeType] || origExt || 'bin';
  let base = String(rawName || 'file').replace(/^.*[\\/]/, '').replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').replace(/\.+/g, '.').trim();
  base = base.replace(/\.[a-z0-9]+$/i, '').replace(/^[._]+/, '').slice(0, 64) || 'lampiran';
  return base + '.' + expectedExt;
}

function assertCellSizeLimit_(str, fieldLabel) {
  if (String(str || '').length > MAX_CELL_CHARS) {
    return 'Data ' + fieldLabel + ' terlalu panjang (melebihi batas ' + MAX_CELL_CHARS + ' karakter per sel).';
  }
  return '';
}

function sha256Hex_(input) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  let out = '';
  for (let i = 0; i < digest.length; i++) {
    const b = (digest[i] & 0xFF).toString(16);
    out += b.length === 1 ? ('0' + b) : b;
  }
  return out;
}

function generateRandomHex_(byteLen) {
  let raw = '';
  const targetChars = (byteLen || 16) * 2;
  let round = 0;
  while (raw.length < targetChars) {
    const seed = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now() + ':' + Math.random() + ':' + (round++);
    raw += sha256Hex_(seed);
  }
  return raw.slice(0, targetChars);
}

function generatePinCode_(len) {
  const size = len || 6;
  let pin = '';
  let round = 0;
  while (pin.length < size && round < 16) {
    const hex = generateRandomHex_(Math.max(size, 8));
    for (let i = 0; i < hex.length - 1 && pin.length < size; i += 2) {
      const byteVal = parseInt(hex.slice(i, i + 2), 16);
      // Rejection sampling untuk menghindari bias modulo 256 % 10
      if (byteVal < 250) {
        pin += String(byteVal % 10);
      }
    }
    round++;
  }
  return pin;
}

function getOrCreatePinPepper_() {
  const props = PropertiesService.getScriptProperties();
  let pepper = String(props.getProperty(PROP_KEYS.PIN_PEPPER) || '').trim();
  if (!pepper) {
    pepper = generateRandomHex_(32);
    props.setProperty(PROP_KEYS.PIN_PEPPER, pepper);
  }
  return pepper;
}

function hashPinWithPepper_(pin, saltHex, iterations) {
  const iters = Math.max(100, Number(iterations) || HASH_ITERATIONS);
  return 'PEP1:' + hashSecretIterative_(String(pin) + ':' + getOrCreatePinPepper_(), saltHex, iters);
}

function verifyPinWithPepper_(pin, saltHex, expectedHash, iterations) {
  const cand = String(pin || '');
  const expected = String(expectedHash || '').trim();
  if (!cand || cand.length > MAX_PIN_CHARS || !expected) return false;
  const iters = Math.max(100, Number(iterations) || HASH_ITERATIONS);
  if (expected.indexOf('PEP1:') === 0) {
    const actual = 'PEP1:' + hashSecretIterative_(cand + ':' + getOrCreatePinPepper_(), saltHex, iters);
    return constantTimeEqual_(actual, expected);
  }
  return constantTimeEqual_(hashSecretIterative_(cand, saltHex, iters), expected);
}

function hashSecretIterative_(secret, saltHex, iterations) {
  const iters = Math.max(100, Number(iterations) || HASH_ITERATIONS);
  let h = sha256Hex_(saltHex + ':' + String(secret));
  for (let i = 0; i < iters; i++) {
    h = sha256Hex_(h + ':' + saltHex + ':' + String(secret));
  }
  return h;
}

function constantTimeEqual_(a, b) {
  const sa = String(a === undefined || a === null ? '' : a);
  const sb = String(b === undefined || b === null ? '' : b);
  let diff = sa.length ^ sb.length;
  const maxLen = Math.max(sa.length, sb.length);
  for (let i = 0; i < maxLen; i++) {
    const ca = i < sa.length ? sa.charCodeAt(i) : 0;
    const cb = i < sb.length ? sb.charCodeAt(i) : 0;
    diff |= (ca ^ cb);
  }
  return diff === 0;
}

function verifyMagicBytes_(bytes, mimeType) {
  const m = String(mimeType || '').trim().toLowerCase();
  if (!bytes || !bytes.length) return false;
  if (m === 'text/plain' || m === 'text/csv') {
    const sampleLen = Math.min(bytes.length, 4096);
    for (let i = 0; i < sampleLen; i++) {
      const b = bytes[i] & 0xFF;
      if (b === 0) return false;
    }
    return true;
  }
  if (bytes.length < 4) return false;
  const b0 = bytes[0] & 0xFF;
  const b1 = bytes[1] & 0xFF;
  const b2 = bytes[2] & 0xFF;
  const b3 = bytes[3] & 0xFF;
  if (m === 'image/png') {
    return b0 === 0x89 && b1 === 0x50 && b2 === 0x4E && b3 === 0x47;
  }
  if (m === 'image/jpeg') {
    return b0 === 0xFF && b1 === 0xD8 && b2 === 0xFF;
  }
  if (m === 'image/gif') {
    return bytes.length >= 6 && b0 === 0x47 && b1 === 0x49 && b2 === 0x46 && b3 === 0x38 && ((bytes[4] & 0xFF) === 0x37 || (bytes[4] & 0xFF) === 0x39) && (bytes[5] & 0xFF) === 0x61;
  }
  if (m === 'application/pdf') {
    return b0 === 0x25 && b1 === 0x50 && b2 === 0x44 && b3 === 0x46;
  }
  if (m === 'image/webp') {
    if (bytes.length < 12) return false;
    return b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 &&
      (bytes[8] & 0xFF) === 0x57 && (bytes[9] & 0xFF) === 0x45 &&
      (bytes[10] & 0xFF) === 0x42 && (bytes[11] & 0xFF) === 0x50;
  }
  if (m === 'application/zip' || m === 'application/x-zip-compressed' ||
      m === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      m === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      m === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') {
    return b0 === 0x50 && b1 === 0x4B && ((b2 === 0x03 && b3 === 0x04) || (b2 === 0x05 && b3 === 0x06));
  }
  if (m === 'application/msword' || m === 'application/vnd.ms-excel' || m === 'application/vnd.ms-powerpoint') {
    return bytes.length >= 8 && b0 === 0xD0 && b1 === 0xCF && b2 === 0x11 && b3 === 0xE0;
  }
  if (m === 'video/mp4' || m === 'audio/mp4' || m === 'video/quicktime') {
    if (bytes.length < 8) return false;
    const tag = String.fromCharCode(bytes[4] & 0xFF, bytes[5] & 0xFF, bytes[6] & 0xFF, bytes[7] & 0xFF);
    return tag === 'ftyp' || tag === 'moov' || tag === 'mdat' || tag === 'wide';
  }
  if (m === 'video/webm' || m === 'video/x-matroska' || m === 'audio/webm') {
    return b0 === 0x1A && b1 === 0x45 && b2 === 0xDF && b3 === 0xA3;
  }
  if (m === 'video/x-msvideo') {
    return bytes.length >= 12 && b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 &&
      (bytes[8] & 0xFF) === 0x41 && (bytes[9] & 0xFF) === 0x56 && (bytes[10] & 0xFF) === 0x49 && (bytes[11] & 0xFF) === 0x20;
  }
  if (m === 'audio/wav' || m === 'audio/x-wav') {
    return bytes.length >= 12 && b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 &&
      (bytes[8] & 0xFF) === 0x57 && (bytes[9] & 0xFF) === 0x41 && (bytes[10] & 0xFF) === 0x56 && (bytes[11] & 0xFF) === 0x45;
  }
  if (m === 'audio/ogg') {
    return b0 === 0x4F && b1 === 0x67 && b2 === 0x67 && b3 === 0x53;
  }
  if (m === 'audio/flac') {
    return b0 === 0x66 && b1 === 0x4C && b2 === 0x61 && b3 === 0x43;
  }
  if (m === 'audio/mpeg' || m === 'audio/mp3') {
    return (b0 === 0x49 && b1 === 0x44 && b2 === 0x33) || (b0 === 0xFF && (b1 & 0xE0) === 0xE0);
  }
  if (m === 'audio/aac') {
    return (b0 === 0xFF && (b1 === 0xF1 || b1 === 0xF9)) || (b0 === 0x41 && b1 === 0x44 && b2 === 0x49 && b3 === 0x46);
  }
  return false;
}

function getClampedMaxUploadMb_(settings) {
  const n = asNumber_(settings && settings.MAX_UPLOAD_MB, 15);
  return Math.max(1, Math.min(15, n || 15));
}

/* Angka klien dari Settings (diatur pengembang, ada default + clamp).
 * Dipakai teks intake/portal/proposal/email, masa sesi portal, dan
 * ambang antrean stale — tidak ada angka paten di teks klien. */
function clampClientNumber_(val, fallback, min, max) {
  const n = Math.round(asNumber_(val, fallback));
  if (!n && min > 0) return fallback;
  return Math.max(min, Math.min(max, n));
}

function getClientNumbers_(settings) {
  const s = settings || {};
  return {
    sla_response_business_days: clampClientNumber_(s.SLA_RESPONSE_BUSINESS_DAYS, DEFAULT_SLA_RESPONSE_BUSINESS_DAYS, 1, 30),
    sla_review_business_days: clampClientNumber_(s.SLA_REVIEW_BUSINESS_DAYS, DEFAULT_SLA_REVIEW_BUSINESS_DAYS, 1, 30),
    proposal_validity_days: clampClientNumber_(s.PROPOSAL_VALIDITY_DAYS, DEFAULT_PROPOSAL_VALIDITY_DAYS, 1, 90),
    client_session_max_hours: clampClientNumber_(s.CLIENT_SESSION_MAX_HOURS, DEFAULT_CLIENT_SESSION_MAX_HOURS, 1, 72),
    stale_threshold_business_days: clampClientNumber_(s.STALE_THRESHOLD_BUSINESS_DAYS, DEFAULT_STALE_THRESHOLD_BUSINESS_DAYS, 0, 30),
    magic_link_validity_days: clampClientNumber_(s.MAGIC_LINK_VALIDITY_DAYS, DEFAULT_MAGIC_LINK_VALIDITY_DAYS, 1, 30)
  };
}


/* Template WhatsApp aktif: default digabung teks tersimpan pengembang.
 * Hanya kunci/bahasa yang dikenal yang dipertahankan; teks dibatasi
 * WA_TEMPLATE_MAX_CHARS dan karakter kontrol dibuang (baris baru tetap). */
function sanitizeWaTemplateText_(raw) {
  return String(raw === undefined || raw === null ? '' : raw)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, WA_TEMPLATE_MAX_CHARS);
}

function waTemplateHash_(text) {
  let h = 0x811c9dc5;
  const s = String(text || '').trim();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('0000000' + h.toString(16)).slice(-8);
}

function resolveWaTemplates_(saved) {
  const src = parseJsonSafe_(saved, {});
  const out = {};
  Object.keys(DEFAULT_WA_TEMPLATES).forEach(function (key) {
    const d = DEFAULT_WA_TEMPLATES[key] || {};
    const s = (src && typeof src === 'object' && !Array.isArray(src) &&
      src[key] && typeof src[key] === 'object') ? src[key] : {};
    const legacy = LEGACY_WA_TEMPLATE_HASHES[key] || {};
    const pick = function (raw, lang) {
      const text = sanitizeWaTemplateText_(raw);
      if (!text) return d[lang] || '';
      // Default lama yang tersimpan di Settings ikut format personal
      // baru; teks kustom pengembang tidak diubah.
      if ((legacy[lang] || []).indexOf(waTemplateHash_(text)) >= 0) return d[lang] || '';
      return text;
    };
    out[key] = { id: pick(s.id, 'id'), en: pick(s.en, 'en') };
  });
  return out;
}

function clientWaTemplates_(settings) {
  const all = resolveWaTemplates_(settings && settings.WA_TEMPLATES_JSON);
  const out = {};
  CLIENT_WA_TEMPLATE_KEYS.forEach(function (key) { out[key] = all[key]; });
  return out;
}

const DEFAULT_WA_GREETING_NAME_ID = 'Bapak/Ibu';
const DEFAULT_WA_GREETING_NAME_EN = 'Mr/Mrs';
function resolveWaGreetingNames_(settings) {
  const src = settings || {};
  return {
    id: sanitizeSingleLine_(src.WA_GREETING_NAME_ID || '', 80) || DEFAULT_WA_GREETING_NAME_ID,
    en: sanitizeSingleLine_(src.WA_GREETING_NAME_EN || '', 80) || DEFAULT_WA_GREETING_NAME_EN
  };
}

function normalizeProjectId_(rawId) {
  const clean = String(rawId || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return clean;
}

function normalizeBlueprintId_(rawId) {
  const clean = String(rawId || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return clean;
}

function sanitizeFolderLabel_(raw) {
  const clean = String(raw || '').trim().replace(/[\\/:*?"<>|#]+/g, ' ').replace(/\s+/g, '_').slice(0, 48);
  return clean || 'Client';
}

function checkLockout_(lockKey) {
  const cache = CacheService.getScriptCache();
  const rec = parseJsonSafe_(cache.get(lockKey), null);
  const now = Date.now();
  if (rec && rec.locked_until_ms && now < rec.locked_until_ms) {
    return {
      locked: true,
      retry_after_sec: Math.max(1, Math.ceil((rec.locked_until_ms - now) / 1000))
    };
  }
  return { locked: false, retry_after_sec: 0 };
}

function recordAuthFailure_(lockKey) {
  const cache = CacheService.getScriptCache();
  const now = Date.now();
  let rec = parseJsonSafe_(cache.get(lockKey), null);
  if (!rec || !rec.first_fail_ms || (now - rec.first_fail_ms) > LOCKOUT_WINDOW_MS) {
    rec = { count: 0, first_fail_ms: now, locked_until_ms: 0 };
  }
  rec.count = (rec.count || 0) + 1;
  if (rec.count >= LOCKOUT_MAX_FAILS) {
    rec.locked_until_ms = now + LOCKOUT_WINDOW_MS;
  }
  cache.put(lockKey, JSON.stringify(rec), LOCKOUT_TTL_SEC);
  return {
    locked: Boolean(rec.locked_until_ms && now < rec.locked_until_ms),
    remaining_attempts: Math.max(0, LOCKOUT_MAX_FAILS - rec.count),
    retry_after_sec: rec.locked_until_ms ? Math.ceil((rec.locked_until_ms - now) / 1000) : 0
  };
}

function clearAuthFailures_(lockKey) {
  CacheService.getScriptCache().remove(lockKey);
}

function verifyAdminToken_(adminToken, skipTouch) {
  const token = String(adminToken || '').trim();
  if (!token) return false;
  const cache = CacheService.getScriptCache();
  const key = 'admin_sess_' + sha256Hex_(token);
  const rec = parseJsonSafe_(cache.get(key), null);
  const now = Date.now();
  const currentEpoch = getAdminSessionEpoch_();
  if (!rec || !rec.max_expires_ms || now >= rec.max_expires_ms || (rec.epoch && !constantTimeEqual_(String(rec.epoch), currentEpoch)) || (rec.created_at_ms && (rec.created_at_ms > now || (rec.max_expires_ms - rec.created_at_ms) > ADMIN_SESSION_MAX_MS))) {
    if (rec) cache.remove(key);
    return false;
  }
  if (!rec.epoch) {
    cache.remove(key);
    return false;
  }
  if (!skipTouch) {
    const remSec = Math.max(1, Math.min(ADMIN_SESSION_TTL_SEC, Math.floor((rec.max_expires_ms - now) / 1000)));
    cache.put(key, JSON.stringify(rec), remSec);
  }
  return true;
}

function issueAdminSession_() {
  const token = generateRandomHex_(32);
  const now = Date.now();
  const key = 'admin_sess_' + sha256Hex_(token);
  const rec = { created_at_ms: now, max_expires_ms: now + ADMIN_SESSION_MAX_MS, epoch: getAdminSessionEpoch_() };
  CacheService.getScriptCache().put(key, JSON.stringify(rec), ADMIN_SESSION_TTL_SEC);
  return token;
}

function verifyClientToken_(clientToken, skipTouch) {
  const token = String(clientToken || '').trim();
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  const key = 'cli_sess_' + sha256Hex_(token);
  const rec = parseJsonSafe_(cache.get(key), null);
  const now = Date.now();
  if (!rec || !rec.project_id || !rec.access_token || !rec.pin_ver || !rec.max_expires_ms || now >= rec.max_expires_ms || (rec.created_at_ms && (rec.created_at_ms > now || (rec.max_expires_ms - rec.created_at_ms) > CLIENT_SESSION_MAX_HARD_MS))) {
    if (rec) cache.remove(key);
    return null;
  }
  if (!skipTouch) {
    const remSec = Math.max(1, Math.min(CLIENT_SESSION_TTL_SEC, Math.floor((rec.max_expires_ms - now) / 1000)));
    cache.put(key, JSON.stringify(rec), remSec);
  }
  rec._cache_key = key;
  return rec;
}

function verifyIntakeToken_(intakeToken) {
  const token = String(intakeToken || '').trim();
  if (!token) return false;
  const cache = CacheService.getScriptCache();
  const key = 'int_sess_' + sha256Hex_(token);
  const rec = parseJsonSafe_(cache.get(key), null);
  if (!rec || !rec.created_at_ms) return false;
  const expectedPassHash = String(PropertiesService.getScriptProperties().getProperty(PROP_KEYS.PASSCODE_HASH) || '').trim();
  if (expectedPassHash) {
    const expectedVer = sha256Hex_(expectedPassHash).slice(0, 16);
    if (!rec.passcode_ver || !constantTimeEqual_(String(rec.passcode_ver), expectedVer)) {
      cache.remove(key);
      return false;
    }
  }
  return true;
}

function readOrInitSyncVersion_(cacheKey) {
  const cache = CacheService.getScriptCache();
  const existing = String(cache.get(cacheKey) || '').trim();
  if (existing) return existing;
  const initial = String(Date.now()) + '-0';
  cache.put(cacheKey, initial, SYNC_CACHE_TTL_SEC);
  return initial;
}

function bumpSyncCacheKey_(cacheKey) {
  const cache = CacheService.getScriptCache();
  const cur = String(cache.get(cacheKey) || '').trim();
  const m = cur.match(/^(\d+)-(\d+)$/);
  const nextSeq = m ? (Number(m[2]) + 1) : 1;
  const nextVer = String(Date.now()) + '-' + nextSeq;
  cache.put(cacheKey, nextVer, SYNC_CACHE_TTL_SEC);
  return nextVer;
}

function getSyncVersion_(scopeKey) {
  const rawScope = String(scopeKey || '').trim();
  if (!rawScope || rawScope === 'admin' || rawScope === SYNC_KEY_ADMIN) {
    return readOrInitSyncVersion_(SYNC_KEY_ADMIN);
  }
  if (rawScope === 'global' || rawScope === SYNC_KEY_GLOBAL) {
    return readOrInitSyncVersion_(SYNC_KEY_GLOBAL);
  }
  const pid = normalizeProjectId_(rawScope);
  if (!pid) return readOrInitSyncVersion_(SYNC_KEY_GLOBAL);
  return readOrInitSyncVersion_(SYNC_KEY_GLOBAL) + ':' + readOrInitSyncVersion_(SYNC_KEY_PROJECT_PREFIX + pid);
}

function bumpSyncVersion_(projectIdOpt) {
  bumpSyncCacheKey_(SYNC_KEY_ADMIN);
  const raw = String(projectIdOpt || '').trim();
  if (raw === '__ADMIN_ONLY__') {
    return getSyncVersion_('admin');
  }
  if (raw) {
    const pid = normalizeProjectId_(raw);
    if (pid) {
      bumpSyncCacheKey_(SYNC_KEY_PROJECT_PREFIX + pid);
      return getSyncVersion_(pid);
    }
  }
  bumpSyncCacheKey_(SYNC_KEY_GLOBAL);
  return getSyncVersion_('global');
}

/**
 * Non-destructive sheet schema assurer: inserts missing columns only on the right.
 */
function ensureSheet_(ss, name, headers) {
  __headerColMapMemo_ = {};
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0 && headers && headers.length) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
    return sheet;
  }
  if (sheet.getLastRow() > 0 && headers && headers.length) {
    const lastCol = sheet.getLastColumn();
    const row1 = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
    let rightmostHeaderIdx = 0;
    const existingSet = {};
    for (let i = 0; i < row1.length; i++) {
      const k = String(row1[i] === undefined || row1[i] === null ? '' : row1[i]).trim();
      if (k) {
        existingSet[k.toLowerCase()] = true;
        rightmostHeaderIdx = i + 1;
      }
    }
    if (rightmostHeaderIdx === 0) {
      sheet.insertRowBefore(1);
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
      sheet.setFrozenRows(1);
      return sheet;
    }
    const missing = headers.filter(function (h) {
      return !existingSet[String(h || '').trim().toLowerCase()];
    });
    if (missing.length > 0) {
      sheet.getRange(1, rightmostHeaderIdx + 1, 1, missing.length)
        .setValues([missing])
        .setFontWeight('bold');
    }
  }
  return sheet;
}

// Per-execution memo keyed by sheet name: header row reads repeat for every
// helper in one request. ensureSheet_ clears it when it may add columns.
let __headerColMapMemo_ = {};
function getHeaderColMap_(sheet, expectedHeaders) {
  const memoKey = sheet.getName() + '|' + (expectedHeaders ? expectedHeaders.length : 0);
  if (__headerColMapMemo_[memoKey]) return __headerColMapMemo_[memoKey];
  const lastCol = sheet.getLastColumn();
  const map = {};
  if (lastCol > 0 && sheet.getLastRow() > 0) {
    const row1 = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    for (let i = 0; i < row1.length; i++) {
      const k = String(row1[i] === undefined || row1[i] === null ? '' : row1[i]).trim().toLowerCase();
      if (k && map[k] === undefined) map[k] = i;
    }
  }
  if (expectedHeaders) {
    for (let j = 0; j < expectedHeaders.length; j++) {
      const h = String(expectedHeaders[j]).trim().toLowerCase();
      if (map[h] === undefined) map[h] = j;
    }
  }
  __headerColMapMemo_[memoKey] = map;
  return map;
}

function colIdx_(colMap, headerName, fallbackIdx) {
  if (colMap && colMap[headerName] !== undefined) return colMap[headerName];
  return fallbackIdx;
}

function buildMappedRow_(sheet, headers, colMap, valueMap) {
  const width = Math.max(sheet && sheet.getLastColumn ? sheet.getLastColumn() : 0, headers ? headers.length : 0);
  const row = [];
  for (let i = 0; i < width; i++) row.push('');
  const keys = Object.keys(valueMap || {});
  for (let j = 0; j < keys.length; j++) {
    const k = keys[j];
    const normKey = String(k || '').trim().toLowerCase();
    let idx = colMap && colMap[normKey] !== undefined ? colMap[normKey] : -1;
    if (idx < 0 && headers) {
      for (let h = 0; h < headers.length; h++) {
        if (String(headers[h] || '').trim().toLowerCase() === normKey) {
          idx = h;
          break;
        }
      }
    }
    if (idx >= 0 && idx < width) {
      row[idx] = valueMap[k];
    }
  }
  return row;
}

function updateRowByColMap_(sheet, rowNum, colMap, headers, valueMap) {
  const keys = Object.keys(valueMap || {});
  for (let j = 0; j < keys.length; j++) {
    const k = keys[j];
    const normKey = String(k || '').trim().toLowerCase();
    let idx = colMap && colMap[normKey] !== undefined ? colMap[normKey] : -1;
    if (idx < 0 && headers) {
      for (let h = 0; h < headers.length; h++) {
        if (String(headers[h] || '').trim().toLowerCase() === normKey) {
          idx = h;
          break;
        }
      }
    }
    if (idx >= 0) {
      sheet.getRange(rowNum, idx + 1).setValue(valueMap[k]);
    }
  }
}

function isValidIsoDate_(val) {
  const s = String(val || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === (mo - 1) && dt.getUTCDate() === d;
}

function isValidIsoDateTime_(val) {
  const s = String(val || '').trim();
  if (!s) return false;
  if (isValidIsoDate_(s)) return true;
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d{1,6})?(?:Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  if (!m) return false;
  if (!isValidIsoDate_(m[1])) return false;
  const hh = Number(m[2]);
  const mm = Number(m[3]);
  const ss = m[4] ? Number(m[4]) : 0;
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 && ss >= 0 && ss <= 59;
}

function hashInvitePinRecord_(plainPin) {
  const clean = String(plainPin || '').trim();
  if (!clean) return '';
  const salt = 'pep1_' + generateRandomHex_(14);
  const hash = hashSecretIterative_(clean + ':' + getOrCreatePinPepper_(), salt, HASH_ITERATIONS);
  return 'PINV2:' + salt + ':' + HASH_ITERATIONS + ':' + hash;
}

function verifyInvitePinValue_(storedVal, candidatePin) {
  const stored = String(storedVal || '').trim();
  if (!stored) return true;
  const cand = String(candidatePin || '').trim();
  if (!cand || cand.length > MAX_PIN_CHARS) return false;
  if (stored.indexOf('PINV2:') === 0) {
    const parts = stored.split(':');
    if (parts.length !== 4) return false;
    const salt = parts[1];
    const iters = Math.max(1, Number(parts[2]) || HASH_ITERATIONS);
    const expected = parts[3];
    const secretInput = salt.indexOf('pep1_') === 0 ? (cand + ':' + getOrCreatePinPepper_()) : cand;
    return constantTimeEqual_(hashSecretIterative_(secretInput, salt, iters), expected);
  }
  return constantTimeEqual_(stored, cand);
}

function issueInviteSession_(invite) {
  const token = 'inv_' + generateRandomHex_(24);
  const cache = CacheService.getScriptCache();
  const nowMs = Date.now();
  const payload = {
    invite_code: invite.invite_code,
    invite_token: invite.invite_token,
    pin_ver: invite.invite_pin_hash ? sha256Hex_(invite.invite_pin_hash).slice(0, 16) : '',
    created_at_ms: nowMs,
    max_expires_ms: nowMs + INVITE_SESSION_MAX_MS
  };
  cache.put('invsess_' + sha256Hex_(token), JSON.stringify(payload), INVITE_SESSION_TTL_SEC);
  return token;
}

function verifyInviteSession_(inviteSessionToken, expectedInvite) {
  const t = String(inviteSessionToken || '').trim();
  if (!t || !expectedInvite) return false;
  const raw = CacheService.getScriptCache().get('invsess_' + sha256Hex_(t));
  if (!raw) return false;
  const rec = parseJsonSafe_(raw, null);
  if (!rec || !rec.invite_code || !rec.invite_token) return false;
  if (!rec.max_expires_ms || Date.now() >= Number(rec.max_expires_ms)) return false;
  if (rec.created_at_ms && (rec.created_at_ms > Date.now() || (rec.max_expires_ms - rec.created_at_ms) > INVITE_SESSION_MAX_MS)) return false;
  if (expectedInvite.has_invite_pin) {
    const expectedPinVer = expectedInvite.invite_pin_hash ? sha256Hex_(expectedInvite.invite_pin_hash).slice(0, 16) : '';
    if (!rec.pin_ver || !expectedPinVer || !constantTimeEqual_(String(rec.pin_ver), expectedPinVer)) return false;
  }
  return rec.invite_code === expectedInvite.invite_code && constantTimeEqual_(rec.invite_token, expectedInvite.invite_token);
}

function verifyInvitePinWithLockoutInLock_(invite, candidatePin) {
  const lockKey = 'lock_inv_' + invite.invite_code;
  const lockState = checkLockout_(lockKey);
  if (lockState.locked) {
    return {
      ok: false,
      locked: true,
      retry_after_sec: lockState.retry_after_sec
    };
  }
  const cand = String(candidatePin || '').trim();
  if (!cand) {
    return { ok: false, missing: true, remaining_attempts: LOCKOUT_MAX_FAILS };
  }
  if (cand.length > MAX_PIN_CHARS || !verifyInvitePinValue_(invite.invite_pin_hash, cand)) {
    const fail = recordAuthFailure_(lockKey);
    if (fail.locked) {
      return { ok: false, locked: true, retry_after_sec: fail.retry_after_sec };
    }
    return { ok: false, pinInvalid: true, remaining_attempts: fail.remaining_attempts };
  }
  clearAuthFailures_(lockKey);
  return { ok: true };
}

function defaultDeveloperBank_() {
  return {
    bank: 'BCA',
    account_no: '',
    holder_name: '',
    qris_url: '',
    notes: 'Cantumkan nomor invoice pada berita transfer.'
  };
}

const BLUEPRINT_CUSTOMIZATION_ = {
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
};


function customizationForBlueprint_(blueprintId) {
  return BLUEPRINT_CUSTOMIZATION_[String(blueprintId || '').trim().toUpperCase()] || null;
}

/* --- Blueprint/proyek kustom (r142, 23 Des 2026) ---
   Developer bisa bikin template layanan sendiri lengkap: ruang
   lingkup, tahap perjalanan, checklist, dokumen wajib, pertanyaan
   intake, rincian harga (diisi developer, tidak pernah dikarang
   sistem; 0 = belum diisi) dan tawaran maintenance. Journey
   tersimpan di scope_json.custom_journey supaya tanpa migrasi
   sheet. Gerbang inti tidak bisa dilonggarkan dari builder:
   proposal wajib sebelum invoice/DP, UAT & go-live sebelum BAST,
   dokumen proposal+invoice+kwitansi wajib. Blueprint internal
   tidak tampil di intake publik dan hanya bisa diajukan lewat
   undangan yang preset-nya memang blueprint itu. */
const CUSTOM_JOURNEY_FAMILIES_ = ['generic', 'web', 'ai_data', 'keamanan', 'acara', 'visibilitas', 'retainer', 'konten'];
const INTERNAL_BLUEPRINT_IDS_ = ['LANDING_PAGE', 'ECOMMERCE_STORE', 'SAAS_PORTAL_APP', 'BOOKING_CLINIC_JASA', 'PORTFOLIO_CREATIVE'];
const CUSTOM_JOURNEY_DOC_KINDS_ = ['proposal', 'invoice', 'kwitansi', 'sla', 'bast', 'summary', 'onesheet', 'uat', 'guide_infographic', 'guide_handbook'];
function normalizePricingLines_(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 30).map(function (l) {
    if (!l || typeof l !== 'object') return null;
    const label = sanitizeSingleLine_(l.label || '', 160);
    if (!label) return null;
    return { label: label,
      amount: Math.max(0, Math.round(asNumber_(l.amount, 0))),
      note: sanitizeSingleLine_(l.note || '', 240) };
  }).filter(Boolean);
}
function pricingLinesTotal_(lines) {
  return normalizePricingLines_(lines).reduce(function (t, l) { return t + l.amount; }, 0);
}
function normalizeCustomJourney_(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const stages = (Array.isArray(raw.stages) ? raw.stages : []).slice(0, 14).map(function (st) {
    if (!st || typeof st !== 'object') return null;
    const title = sanitizeSingleLine_(st.title || '', 120);
    if (!title) return null;
    const pageKey = asString_(st.page_key || '').trim().toLowerCase();
    return { title: title,
      page_key: VALID_PAGES.indexOf(pageKey) >= 0 ? pageKey : '',
      termin_badge: sanitizeSingleLine_(st.termin_badge || '', 40),
      note: sanitizeSingleLine_(st.note || '', 300) };
  }).filter(Boolean);
  if (stages.length < 3) return null;
  const seenDoc = {};
  const documents = (Array.isArray(raw.documents) ? raw.documents : []).slice(0, 12).map(function (d) {
    if (!d || typeof d !== 'object') return null;
    const kind = asString_(d.kind || '').trim().toLowerCase();
    if (CUSTOM_JOURNEY_DOC_KINDS_.indexOf(kind) < 0 || seenDoc[kind]) return null;
    seenDoc[kind] = true;
    return { kind: kind,
      label: sanitizeSingleLine_(d.label || kind, 120),
      when: sanitizeSingleLine_(d.when || '', 160) };
  }).filter(Boolean);
  const pageLabels = {};
  if (raw.page_labels && typeof raw.page_labels === 'object' && !Array.isArray(raw.page_labels)) {
    VALID_PAGES.forEach(function (k) {
      const v = sanitizeSingleLine_(raw.page_labels[k] || '', 80);
      if (v) pageLabels[k] = v;
    });
  }
  const maint = (raw.maintenance && typeof raw.maintenance === 'object') ? raw.maintenance : {};
  const family = CUSTOM_JOURNEY_FAMILIES_.indexOf(asString_(raw.family || '').trim()) >= 0
    ? asString_(raw.family).trim() : 'generic';
  return {
    version: 1,
    visibility: asString_(raw.visibility || '').trim().toLowerCase() === 'internal' ? 'internal' : 'public',
    family: family,
    family_label: sanitizeSingleLine_(raw.family_label || '', 80) || 'Kustom',
    invoice_model: ['standard', 'event', 'retainer', 'custom'].indexOf(asString_(raw.invoice_model || '').trim()) >= 0
      ? asString_(raw.invoice_model).trim() : 'custom',
    invoice_label: sanitizeSingleLine_(raw.invoice_label || '', 120) || 'Sesuai proposal',
    stages: stages,
    page_labels: pageLabels,
    intake_fields: (Array.isArray(raw.intake_fields) ? raw.intake_fields : [])
      .map(function (f) { return sanitizeSingleLine_(f, 120); }).filter(Boolean).slice(0, 10),
    routing_question: sanitizeSingleLine_(raw.routing_question || '', 200),
    routing_options: (Array.isArray(raw.routing_options) ? raw.routing_options : [])
      .map(function (f) { return sanitizeSingleLine_(f, 120); }).filter(Boolean).slice(0, 6),
    documents: documents,
    pricing_lines: normalizePricingLines_(raw.pricing_lines),
    maintenance: { offered: maint.offered === true,
      label: sanitizeSingleLine_(maint.label || 'Pendampingan & Maintenance', 120),
      note: sanitizeSingleLine_(maint.note || '', 300) }
  };
}
// Validasi keras saat developer menyimpan; baca data lama tetap
// lunak (normalize saja) supaya blueprint lama tidak pernah rusak.
function validateCustomJourney_(raw) {
  if (raw === undefined || raw === null) return '';
  const j = normalizeCustomJourney_(raw);
  if (!j) return 'Perjalanan kustom minimal 3 tahap, tiap tahap wajib ada judulnya.';
  const keys = j.stages.map(function (st) { return st.page_key; });
  const idx = function (k) { return keys.indexOf(k); };
  if (idx('kickoff') > 0) return 'Tahap pengajuan (kickoff) harus jadi tahap pertama.';
  if (idx('proposal') < 0) return 'Perjalanan kustom wajib ada tahap proposal (halaman proposal) sebelum pembayaran.';
  if (idx('invoice') < 0) return 'Perjalanan kustom wajib ada tahap pembayaran (halaman invoice) untuk DP/termin.';
  if (idx('proposal') > idx('invoice')) return 'Tahap proposal harus sebelum tahap pembayaran/DP.';
  if (idx('uat') >= 0 && idx('bast') >= 0 && idx('uat') > idx('bast')) return 'Tahap uji coba (UAT) harus sebelum serah terima (BAST).';
  if (idx('golive') >= 0 && idx('bast') >= 0 && idx('golive') > idx('bast')) return 'Tahap peluncuran (go-live) harus sebelum serah terima (BAST).';
  if (idx('bast') >= 0) {
    const after = keys.slice(idx('bast') + 1).filter(Boolean);
    if (after.length) return 'Setelah serah terima (BAST) hanya boleh ada tahap pendampingan tanpa halaman portal.';
  }
  const docKinds = j.documents.map(function (d) { return d.kind; });
  const coreMissing = ['proposal', 'invoice', 'kwitansi'].filter(function (k) { return docKinds.indexOf(k) < 0; });
  if (coreMissing.length) return 'Dokumen wajib perjalanan kustom kurang: ' + coreMissing.join(', ') + '. Proposal, invoice, dan kwitansi tidak bisa dihilangkan.';
  if (j.routing_question && j.routing_options.length < 2) return 'Pertanyaan penentu arah wajib punya minimal 2 pilihan jawaban.';
  return '';
}
function blueprintJourney_(bp) {
  if (!bp || typeof bp !== 'object') return null;
  if (bp.custom_journey) return normalizeCustomJourney_(bp.custom_journey);
  if (bp.scope && bp.scope.custom_journey) return normalizeCustomJourney_(bp.scope.custom_journey);
  return null;
}
function blueprintVisibility_(bp) {
  const j = blueprintJourney_(bp);
  if (j) return j.visibility;
  return INTERNAL_BLUEPRINT_IDS_.indexOf(normalizeBlueprintId_(bp && bp.blueprint_id)) >= 0 ? 'internal' : 'public';
}
// Kustomisasi efektif: journey kustom menang, lalu bawaan keluarga,
// lalu generik. Bentuknya sama dengan BLUEPRINT_CUSTOMIZATION_
// supaya intake/portal/gerbang tahap tidak perlu jalur khusus.
function effectiveCustomizationForBlueprint_(bp) {
  const j = blueprintJourney_(bp);
  if (j) {
    const activePages = { kickoff: true, proposal: false, revisi: false, data: false, invoice: false, uat: false, golive: false, bast: false };
    j.stages.forEach(function (st) { if (st.page_key) activePages[st.page_key] = true; });
    return { family: j.family, family_label: j.family_label,
      invoice_model: j.invoice_model, invoice_label: j.invoice_label,
      stages: j.stages, active_pages: activePages, page_labels: j.page_labels,
      intake_fields: j.intake_fields.length ? j.intake_fields : ['Hasil akhir yang diharapkan', 'Target waktu', 'Batasan atau syarat khusus'],
      routing_question: j.routing_question || 'Seberapa jelas kebutuhan Anda saat ini?',
      routing_options: j.routing_options.length >= 2 ? j.routing_options : ['Sudah jelas, tinggal proposal', 'Masih perlu diskusi', 'Butuh rekomendasi pendekatan'],
      required_documents: j.documents.map(function (d) { return d.kind; }),
      documents: j.documents, pricing_lines: j.pricing_lines,
      maintenance: j.maintenance, visibility: j.visibility, is_custom_journey: true };
  }
  return customizationForBlueprint_(bp && bp.blueprint_id);
}
function milestonesForBlueprint_(bpOrId) {
  const bp = (bpOrId && typeof bpOrId === 'object') ? bpOrId : findBlueprintById_(bpOrId);
  const cust = effectiveCustomizationForBlueprint_(bp);
  if (!cust) return defaultMilestones_();
  return { urls: { staging: '', live: '', design: '', admin: '' },
    phases: cust.stages.map(function (st, i) {
      return { phase: 'Tahap ' + i, title: st.title, status: i === 0 ? 'DONE' : (i === 1 ? 'IN_PROGRESS' : 'PENDING'),
        termin_badge: st.termin_badge || '', target_date: '', notes: st.note || '', page_key: st.page_key || '', enabled: true };
    }) };
}
function activePagesForBlueprint_(bpOrId) {
  const bp = (bpOrId && typeof bpOrId === 'object') ? bpOrId : findBlueprintById_(bpOrId);
  const cust = effectiveCustomizationForBlueprint_(bp);
  return cust ? Object.assign({}, cust.active_pages)
    : { kickoff: true, proposal: true, revisi: false, data: true, invoice: true, uat: false, golive: false, bast: false };
}
// Subset journey yang aman tampil ke publik: tanpa rincian harga
// internal developer.
function publicJourney_(bp) {
  const j = blueprintJourney_(bp);
  if (!j) return null;
  const out = Object.assign({}, j);
  delete out.pricing_lines;
  return out;
}
function sanitizeBlueprintScope_(rawScope) {
  const scope = (rawScope && typeof rawScope === 'object' && !Array.isArray(rawScope)) ? rawScope : {};
  const lines = function (v, max) {
    return (Array.isArray(v) ? v : []).map(function (x) { return sanitizeSingleLine_(x, 500); }).filter(Boolean).slice(0, max || 40);
  };
  const out = {
    in_scope: lines(scope.in_scope),
    out_scope: lines(scope.out_scope),
    deliverables: (Array.isArray(scope.deliverables) ? scope.deliverables : []).slice(0, 40).map(function (d) {
      if (!d || typeof d !== 'object') return null;
      const name = sanitizeSingleLine_(d.name || '', 240);
      if (!name) return null;
      return { code: sanitizeSingleLine_(d.code || '', 24), name: name };
    }).filter(Boolean)
  };
  if (Array.isArray(scope.data_block_order)) {
    out.data_block_order = scope.data_block_order.map(function (k) { return asString_(k).trim().toLowerCase(); })
      .filter(function (k) { return /^[a-z0-9_-]{1,64}$/.test(k); }).slice(0, 30);
  }
  const journey = normalizeCustomJourney_(scope.custom_journey);
  if (journey) out.custom_journey = journey;
  return out;
}
function sanitizeBlueprintChecklists_(rawChk) {
  const chk = (rawChk && typeof rawChk === 'object' && !Array.isArray(rawChk)) ? rawChk : {};
  const cases = function (v) {
    return (Array.isArray(v) ? v : []).slice(0, 60).map(function (c) {
      if (!c || typeof c !== 'object') return null;
      const label = sanitizeSingleLine_(c.label || '', 300);
      if (!label) return null;
      return { id: sanitizeSingleLine_(c.id || '', 24), label: label };
    }).filter(Boolean);
  };
  const lines = function (v) {
    return (Array.isArray(v) ? v : []).map(function (x) { return sanitizeSingleLine_(x, 500); }).filter(Boolean).slice(0, 40);
  };
  return { uat_design: cases(chk.uat_design), uat_cases: cases(chk.uat_cases),
    golive: lines(chk.golive), bast: lines(chk.bast) };
}

function defaultMilestones_() {
  return {
    urls: {
      staging: '',
      live: '',
      design: '',
      admin: ''
    },
    phases: [
      { phase: 'Fase 0', title: 'Discovery Brief & Kualifikasi', status: 'DONE', termin_badge: '', target_date: '', notes: 'Permintaan proyek diterima dan disepakati ruang lingkupnya.', page_key: 'kickoff', enabled: true },
      { phase: 'Fase 1', title: 'Persetujuan Proposal & SOW', status: 'IN_PROGRESS', termin_badge: '', target_date: '', notes: 'Tanda tangan Proposal/SOW dan konfirmasi ruang lingkup.', page_key: 'proposal', enabled: true },
      { phase: 'Fase 2', title: 'Tagihan & Pembayaran (DP / Termin)', status: 'PENDING', termin_badge: 'DP 50%', target_date: '', notes: 'Pelunasan termin DP dan tagihan proyek sesuai kesepakatan.', page_key: 'invoice', enabled: true },
      { phase: 'Fase 3', title: 'Pengumpulan Data & Aset Konten', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Pengisian Form Data modular dan unggah materi visual.', page_key: 'data', enabled: true },
      { phase: 'Fase 4', title: 'Desain UI & Pengembangan Sistem', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Eksekusi desain responsif, struktur halaman, dan fitur utama.', page_key: '', enabled: true },
      { phase: 'Fase 5', title: 'Review Klien & Change Request', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Peninjauan hasil staging dan penyesuaian sesuai ruang lingkup.', page_key: 'revisi', enabled: true },
      { phase: 'Fase 6', title: 'QA / UAT Sign-Off', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Pengujian skenario fungsional dan tampilan bersama klien.', page_key: 'uat', enabled: true },
      { phase: 'Fase 7', title: 'Pelunasan & Cutover Go-Live', status: 'PENDING', termin_badge: 'Pelunasan', target_date: '', notes: 'Pelunasan akhir, konfigurasi domain produksi, dan publikasi.', page_key: 'golive', enabled: true },
      { phase: 'Fase 8', title: 'BAST Serah Terima & Masa Garansi SLA', status: 'PENDING', termin_badge: '', target_date: '', notes: 'Penandatanganan BAST dan aktivasi dukungan garansi.', page_key: 'bast', enabled: true }
    ]
  };
}

function normalizeActivePages_(rawJson) {
  const parsed = parseJsonSafe_(rawJson, null);
  const defaults = {
    kickoff: true,
    proposal: true,
    revisi: false,
    data: true,
    invoice: true,
    uat: false,
    golive: false,
    bast: false
  };
  if (!parsed || typeof parsed !== 'object') return defaults;
  const out = {};
  VALID_PAGES.forEach(function (k) {
    if (Object.prototype.hasOwnProperty.call(parsed, k)) {
      out[k] = asBool_(parsed[k], defaults[k]);
    } else {
      out[k] = Boolean(defaults[k]);
    }
  });
  return out;
}

function getDefaultBlueprintsSeed_() {
  const now = nowWib_();
  return [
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
      },
      updated_at: now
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
      },
      updated_at: now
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
      },
      updated_at: now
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
      },
      updated_at: now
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
      },
      updated_at: now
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
      },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
          },
      updated_at: now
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
      },
      updated_at: now
    }
  ];
}

function buildProjectConfigFromBlueprint_(bp) {
  const cust = effectiveCustomizationForBlueprint_(bp);
  const journey = blueprintJourney_(bp);
  const scope = (bp && bp.scope && typeof bp.scope === 'object') ? bp.scope : {};
  const checklists = (bp && bp.checklists && typeof bp.checklists === 'object') ? bp.checklists : {};
  const blocks = (bp && Array.isArray(bp.data_blocks)) ? bp.data_blocks.slice() : ['brand_identity', 'visual_assets'];
  return {
    family: cust ? cust.family : '', family_label: cust ? cust.family_label : '',
    invoice_model: cust ? cust.invoice_model : '', invoice_label: cust ? cust.invoice_label : '',
    workflow_stages: cust ? cust.stages : [], intake_fields: cust ? cust.intake_fields : [],
    // Fase 3: snapshot templat tahap per keluarga layanan dipasang saat
    // proyek dibuat; perubahan templat sesudahnya tidak mengubah
    // proyek berjalan diam-diam.
    stage_template: buildStageTemplate_({
      family: cust ? cust.family : 'generic',
      family_label: cust ? cust.family_label : '',
      blueprint_id: bp ? bp.blueprint_id : '',
      stages: cust ? cust.stages : defaultMilestones_().phases,
      required_documents: cust && cust.required_documents ? cust.required_documents : null
    }),
    // Snapshot journey kustom saat proyek dibuat: perubahan template
    // sesudahnya tidak mengubah proyek berjalan diam-diam.
    custom_journey: journey,
    documents_plan: journey ? journey.documents : [],
    pricing_lines: journey ? journey.pricing_lines : [],
    maintenance_plan: journey ? journey.maintenance : null,
    addon_offer: (journey && journey.maintenance && journey.maintenance.offered)
      ? normalizeAddonOffer_({ configured: true, items: { assistance: { offered: true } } }, null)
      : normalizeAddonOffer_(null, null),
    gate_overrides: [], stage_history: [],
    project_language: 'id', renewal_ack: {},
    domain_end_date: '', hosting_end_date: '', renewal_na: {},
    renewal_updated_by: '', renewal_updated_at: '',
    routing_question: cust ? cust.routing_question : '', page_labels: cust ? cust.page_labels : {}, brief_answers: {}, routing_answer: '',
    in_scope: Array.isArray(scope.in_scope) ? scope.in_scope.slice() : [],
    out_scope: Array.isArray(scope.out_scope) ? scope.out_scope.slice() : [],
    deliverables: Array.isArray(scope.deliverables) ? scope.deliverables.map(function (d) { return Object.assign({}, d); }) : [],
    data_blocks: blocks,
    checklists: {
      uat_design: Array.isArray(checklists.uat_design) ? checklists.uat_design.map(function (x) { return Object.assign({}, x); }) : [],
      uat_cases: Array.isArray(checklists.uat_cases) ? checklists.uat_cases.map(function (x) { return Object.assign({}, x); }) : [],
      golive: Array.isArray(checklists.golive) ? checklists.golive.slice() : [],
      bast: Array.isArray(checklists.bast) ? checklists.bast.slice() : []
    }
  };
}

function normalizeCustomStageType_(st) {
  if (!st || typeof st !== 'object') return 'info';
  const explicit = asString_(st.stage_type || '').trim().toLowerCase();
  if (explicit === 'invoice' || explicit === 'info') return explicit;
  return /\b(tagihan|invoice|pembayaran|pelunasan|termin|billing|payment)\b/i.test(asString_(st.title || '')) ? 'invoice' : 'info';
}

function hasActiveInvoiceStage_(project) {
  if (!project || typeof project !== 'object') return false;
  if (project.active_pages && project.active_pages.invoice === true) return true;
  const customStages = (project.project_config && Array.isArray(project.project_config.custom_stages))
    ? project.project_config.custom_stages
    : [];
  return customStages.some(function (st) {
    return st && st.active !== false && normalizeCustomStageType_(st) === 'invoice';
  });
}


// Daftar hasil pekerjaan bersama (pengembang + klien) di halaman
// Permintaan Perubahan. Item di sini adalah hasil yang SUDAH disepakati
// tetapi belum tertulis di form proposal ("Belum tertulis di form"),
// bukan tambahan di luar kesepakatan. Daftar baseline proposal tetap
// terkunci; daftar bersama ini field terpisah agar tidak melanggar kunci.
function normalizeSharedDeliverables_(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = {};
  for (let i = 0; i < raw.length && out.length < 100; i++) {
    const it = raw[i];
    if (!it || typeof it !== 'object') continue;
    const id = sanitizeSingleLine_(it.id || '', 48).replace(/[^A-Za-z0-9_-]/g, '');
    const name = sanitizeSingleLine_(it.name || '', 200);
    if (!id || !name || seen[id]) continue;
    seen[id] = true;
    out.push({
      id: id,
      name: name,
      added_by: it.added_by === 'client' ? 'client' : 'developer',
      added_by_name: sanitizeSingleLine_(it.added_by_name || '', 80),
      created_at: sanitizeSingleLine_(it.created_at || '', 40)
    });
  }
  return out;
}


const GENERATED_DOC_KINDS = ['proposal', 'invoice', 'kwitansi', 'sla', 'bast', 'summary', 'onesheet', 'uat', 'guide_infographic', 'guide_handbook'];
const GENERATED_DOC_FOLDERS = {
  proposal: '01_Brief_&_Proposal', sla: '01_Brief_&_Proposal',
  invoice: '03_Invoices_&_Payments', kwitansi: '03_Invoices_&_Payments',
  bast: '05_Deliverables_BAST', summary: '05_Deliverables_BAST', onesheet: '05_Deliverables_BAST', uat: '05_Deliverables_BAST',
  guide_infographic: '05_Deliverables_BAST', guide_handbook: '05_Deliverables_BAST'
};
function normalizeDocumentSnapshot_(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return {
    client_name: sanitizeSingleLine_(raw.client_name || '', 120),
    total: Math.max(0, Math.round(asNumber_(raw.total, 0))),
    issue_date: sanitizeSingleLine_(raw.issue_date || '', 40),
    due_date: sanitizeSingleLine_(raw.due_date || '', 40),
    paid_at: sanitizeSingleLine_(raw.paid_at || '', 40),
    signed: raw.signed === true,
    has_stamp: raw.has_stamp === false ? false : true,
    status_label: sanitizeSingleLine_(raw.status_label || '', 40),
    live_url: sanitizeHttpUrl_(raw.live_url || '', false),
    warranty_end_date: sanitizeSingleLine_(raw.warranty_end_date || '', 20),
    warranty_na: raw.warranty_na === true,
    template_version: sanitizeSingleLine_(raw.template_version || '', 40),
    standard_version: Math.max(0, Math.round(asNumber_(raw.standard_version, 0)))
  };
}
function normalizeGeneratedDocuments_(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  raw.slice(-80).forEach(function (d) {
    if (!d || typeof d !== 'object') return;
    const kind = asString_(d.kind).trim().toLowerCase();
    if (GENERATED_DOC_KINDS.indexOf(kind) < 0) return;
    const sharing = ['link_view', 'private', 'client_email'].indexOf(asString_(d.sharing).trim()) >= 0
      ? asString_(d.sharing).trim() : 'private';
    const normalizedUrl = sanitizeHttpUrl_(d.drive_url || '', false);
    out.push({
      id: sanitizeSingleLine_(d.id || '', 64),
      kind: kind,
      doc_no: sanitizeSingleLine_(d.doc_no || '', 80),
      title: sanitizeSingleLine_(d.title || '', 160),
      file_name: sanitizeSingleLine_(d.file_name || '', 180),
      drive_file_id: sanitizeSingleLine_(d.drive_file_id || '', 120).replace(/[^A-Za-z0-9_-]/g, ''),
      drive_url: normalizedUrl,
      folder_name: sanitizeSingleLine_(d.folder_name || GENERATED_DOC_FOLDERS[kind], 80),
      version: Math.max(1, Math.round(asNumber_(d.version, 1))),
      sharing: sharing,
      generated_at: sanitizeSingleLine_(d.generated_at || '', 40),
      generated_by: sanitizeSingleLine_(d.generated_by || 'Sigit', 80),
      invoice_no: sanitizeSingleLine_(d.invoice_no || '', 60),
      project_name: sanitizeSingleLine_(d.project_name || '', 120),
      verify_hash: sanitizeSingleLine_(d.verify_hash || '', 80).replace(/[^a-f0-9]/gi, ''),
      status_label: sanitizeSingleLine_(d.status_label || '', 40),
      status_label_en: sanitizeSingleLine_(d.status_label_en || '', 40),
      revision_reason: sanitizeSingleLine_(d.revision_reason || '', 240),
      superseded_by: Math.max(0, Math.round(asNumber_(d.superseded_by, 0))),
      superseded_at: sanitizeSingleLine_(d.superseded_at || '', 40),
      source_hash: sanitizeSingleLine_(d.source_hash || '', 64).replace(/[^a-f0-9]/gi, '').toLowerCase(),
      auto_generated: d.auto_generated === true,
      send_prepared_at: sanitizeSingleLine_(d.send_prepared_at || '', 40),
      pending_resend: d.pending_resend === true,
      replaced_in_place_at: sanitizeSingleLine_(d.replaced_in_place_at || '', 40),
      in_place_revisions: Math.max(0, Math.round(asNumber_(d.in_place_revisions, 0))),
      has_stamp: d.has_stamp === false ? false : (d.has_stamp === true ? true : null),
      standard_version: Math.max(0, Math.round(asNumber_(d.standard_version, 0))),
      template_version: sanitizeSingleLine_(d.template_version || '', 40),
      gate_override: (d.gate_override && typeof d.gate_override === 'object' &&
          sanitizeSingleLine_(d.gate_override.reason || '', 240))
        ? { reason: sanitizeSingleLine_(d.gate_override.reason || '', 240),
            at: sanitizeSingleLine_(d.gate_override.at || '', 40),
            actor: sanitizeSingleLine_(d.gate_override.actor || 'Sigit', 80) } : null,
      snapshot: normalizeDocumentSnapshot_(d.snapshot)
    });
  });
  return out.filter(function (d) { return d.drive_file_id || d.id; });
}


function normalizeDocumentHandover_(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const status = ['prepared', 'send_prepared', 'received'].indexOf(asString_(raw.status).trim()) >= 0
    ? asString_(raw.status).trim() : 'prepared';
  const sharing = ['link_view', 'private', 'client_email'].indexOf(asString_(raw.sharing).trim()) >= 0
    ? asString_(raw.sharing).trim() : 'link_view';
  // Batas longgar: paket memuat invoice+kwitansi semua termin.
  const documents = (Array.isArray(raw.documents) ? raw.documents : []).slice(0, 32).map(function (d) {
    if (!d || typeof d !== 'object') return null;
    const kind = asString_(d.kind).trim().toLowerCase();
    if (GENERATED_DOC_KINDS.indexOf(kind) < 0) return null;
    return {
      kind: kind,
      document_id: sanitizeSingleLine_(d.document_id || '', 64),
      doc_no: sanitizeSingleLine_(d.doc_no || '', 80),
      title: sanitizeSingleLine_(d.title || '', 160),
      file_name: sanitizeSingleLine_(d.file_name || '', 180),
      version: Math.max(1, Math.round(asNumber_(d.version, 1))),
      invoice_no: sanitizeSingleLine_(d.invoice_no || '', 60),
      drive_file_id: sanitizeSingleLine_(d.drive_file_id || '', 120).replace(/[^A-Za-z0-9_-]/g, ''),
      drive_url: sanitizeHttpUrl_(d.drive_url || '', false),
      copied_file_id: sanitizeSingleLine_(d.copied_file_id || '', 120).replace(/[^A-Za-z0-9_-]/g, ''),
      copied_url: sanitizeHttpUrl_(d.copied_url || '', false)
    };
  }).filter(Boolean);
  const history = (Array.isArray(raw.history) ? raw.history : []).slice(-30).map(function (h) {
    if (!h || typeof h !== 'object') return null;
    return {
      at: sanitizeSingleLine_(h.at || '', 40),
      event: sanitizeSingleLine_(h.event || '', 40),
      actor: sanitizeSingleLine_(h.actor || '', 80),
      note: sanitizeSingleLine_(h.note || '', 240)
    };
  }).filter(function (h) { return h && h.event; });
  const syncPending = (Array.isArray(raw.sync_pending) ? raw.sync_pending : []).slice(0, 12).map(function (sp) {
    if (!sp || typeof sp !== 'object') return null;
    const kind = asString_(sp.kind).trim().toLowerCase();
    if (GENERATED_DOC_KINDS.indexOf(kind) < 0) return null;
    return {
      kind: kind,
      invoice_no: sanitizeSingleLine_(sp.invoice_no || '', 60),
      version: Math.max(1, Math.round(asNumber_(sp.version, 1))),
      at: sanitizeSingleLine_(sp.at || '', 40),
      note: sanitizeSingleLine_(sp.note || '', 240)
    };
  }).filter(Boolean);
  const folderId = sanitizeSingleLine_(raw.folder_id || '', 120).replace(/[^A-Za-z0-9_-]/g, '');
  if (!folderId || !documents.length) return null;
  return {
    id: sanitizeSingleLine_(raw.id || '', 64),
    package_version: Math.max(1, Math.round(asNumber_(raw.package_version, 1))),
    status: status,
    sharing: sharing,
    folder_id: folderId,
    folder_name: sanitizeSingleLine_(raw.folder_name || '06_Serah_Terima_Final', 120),
    folder_url: sanitizeHttpUrl_(raw.folder_url || ('https://drive.google.com/drive/folders/' + folderId), false),
    documents: documents,
    prepared_at: sanitizeSingleLine_(raw.prepared_at || '', 40),
    prepared_by: sanitizeSingleLine_(raw.prepared_by || 'Sigit', 80),
    send_prepared_at: sanitizeSingleLine_(raw.send_prepared_at || '', 40),
    received_at: sanitizeSingleLine_(raw.received_at || '', 40),
    received_by_name: sanitizeSingleLine_(raw.received_by_name || '', 120),
    sync_pending: syncPending,
    history: history
  };
}

/* --- Tab Kerja fase 1 (r167/r126): catatan keputusan klien +
   catatan pemakaian tombol panik. Keduanya catatan developer di
   project_config, tidak pernah dikirim ke portal klien (disaring di
   buildPortalPayload_) dan hanya diubah lewat aksi khusus di bawah,
   supaya simpan proyek biasa tidak menimpanya. --- */
/* --- Paket panduan & add-on berbayar (r190, keputusan 22 Des 2026) ---
   Panduan dasar staff gratis termasuk serah terima; workshop online/
   offline, pendampingan, video tutorial pilihan berbayar klien.
   Harga dari Pengaturan developer (ADDON_PRICE_*) / timpaan per
   proyek, tidak pernah ditanam. Proyek lama tanpa addon_offer =
   tidak ditawarkan, tidak ada utang tahap baru. */
const ADDON_KEYS_ = ['workshop_online', 'workshop_offline', 'assistance', 'video_tutorials'];
const ADDON_SETTING_KEYS_ = {
  workshop_online: 'ADDON_PRICE_WORKSHOP_ONLINE',
  workshop_offline: 'ADDON_PRICE_WORKSHOP_OFFLINE',
  assistance: 'ADDON_PRICE_ASSISTANCE',
  video_tutorials: 'ADDON_PRICE_VIDEO_TUTORIALS'
};
const ADDON_LABELS_ID_ = {
  workshop_online: 'Workshop Online untuk Staff',
  workshop_offline: 'Workshop Offline di Tempat Klien',
  assistance: 'Pendampingan Pasca Go-Live',
  video_tutorials: 'Video Tutorial per Peran'
};
function normalizeAddonOffer_(raw, settings) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const items = {};
  ADDON_KEYS_.forEach(function (k) {
    const it = (src.items && src.items[k]) || {};
    const price = Math.max(0, Math.round(asNumber_(it.price,
      asNumber_(settings && settings[ADDON_SETTING_KEYS_[k]], 0))));
    items[k] = { offered: it.offered === true, price: price };
  });
  const selected = (Array.isArray(src.selected) ? src.selected : [])
    .map(function (k) { return asString_(k).trim(); })
    .filter(function (k, i, arr) { return items[k] && items[k].offered && arr.indexOf(k) === i; });
  return {
    configured: src.configured === true,
    guide_included: src.guide_included === true,
    items: items, selected: selected,
    selected_at: sanitizeSingleLine_(src.selected_at || '', 40),
    selected_by: sanitizeSingleLine_(src.selected_by || '', 120)
  };
}
function formatIdr_(n) {
  return 'Rp ' + String(Math.max(0, Math.round(Number(n) || 0)))
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
function normalizeDecisionLog_(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).map(function (d) {
    if (!d || typeof d !== 'object') return null;
    const decision = asString_(d.decision || 'PENDING').trim().toUpperCase();
    const request = sanitizeSingleLine_(d.request || '', 500);
    if (!request) return null;
    return {
      id: sanitizeSingleLine_(d.id || '', 40),
      date: sanitizeSingleLine_(d.date || '', 20),
      request: request,
      requester: sanitizeSingleLine_(d.requester || '', 120),
      decision: ['APPROVED', 'REJECTED', 'PENDING'].indexOf(decision) >= 0 ? decision : 'PENDING',
      reason: sanitizeSingleLine_(d.reason || '', 500),
      page_key: sanitizeSingleLine_(d.page_key || '', 40),
      recorded_by: sanitizeSingleLine_(d.recorded_by || 'Sigit', 80),
      recorded_at: sanitizeSingleLine_(d.recorded_at || '', 40),
      updated_by: sanitizeSingleLine_(d.updated_by || '', 80),
      updated_at: sanitizeSingleLine_(d.updated_at || '', 40),
      scope_part: sanitizeSingleLine_(d.scope_part || '', 40),
      revision_status: ['OPEN', 'DONE'].indexOf(asString_(d.revision_status || '').trim().toUpperCase()) >= 0
        ? asString_(d.revision_status).trim().toUpperCase() : '',
      revision_opened_at: sanitizeSingleLine_(d.revision_opened_at || '', 40),
      revision_done_at: sanitizeSingleLine_(d.revision_done_at || '', 40)
    };
  }).filter(Boolean);
}

function normalizeDevViewEvents_(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-50).map(function (e) {
    if (!e || typeof e !== 'object') return null;
    const event = asString_(e.event || '').trim().toLowerCase();
    if (['panic_to_old', 'return_to_kerja'].indexOf(event) < 0) return null;
    return {
      event: event,
      actor: sanitizeSingleLine_(e.actor || 'Sigit', 80),
      at: sanitizeSingleLine_(e.at || '', 40),
      from_tab: sanitizeSingleLine_(e.from_tab || '', 40)
    };
  }).filter(Boolean);
}

function normalizeProjectConfig_(rawJson, fallbackBlueprint) {
  const fallback = buildProjectConfigFromBlueprint_(fallbackBlueprint || getDefaultBlueprintsSeed_()[0]);
  const parsed = parseJsonSafe_(rawJson, null);
  if (!parsed || typeof parsed !== 'object') {
    return Object.assign({}, fallback, {
      brand_name: '',
      brand_clarified_for: '',
      slug_aliases: [],
      margin_notes: [],
      shared_deliverables: [],
      generated_documents: [],
      document_handover: null,
      decision_log: [],
      custom_journey: fallback.custom_journey || null,
      documents_plan: fallback.documents_plan || [],
      pricing_lines: fallback.pricing_lines || [],
      maintenance_plan: fallback.maintenance_plan || null,
      addon_offer: fallback.addon_offer || normalizeAddonOffer_(null, null),
      dev_view_events: [],
      stage_template: fallback.stage_template || null,
      gate_overrides: [], stage_history: [],
      project_language: 'id', renewal_ack: {},
      domain_end_date: '', hosting_end_date: '', renewal_na: {},
      renewal_updated_by: '', renewal_updated_at: '',
      warranty_end_date: '',
      warranty_updated_by: '',
      warranty_updated_at: '',
      drive_folder_custom: false,
      is_archived: false,
      archived_at: ''
    });
  }
  const chk = parsed.checklists || {};
  const pageOrder = Array.isArray(parsed.page_order)
    ? parsed.page_order.map(function (k) { return asString_(k).trim().toLowerCase(); }).filter(function (k) { return /^[a-z0-9_-]{1,64}$/.test(k); })
    : [];
  const customStages = Array.isArray(parsed.custom_stages)
    ? parsed.custom_stages.map(function (st, idx) {
        if (!st || typeof st !== 'object') return null;
        const rawKey = asString_(st.key || ('custom_stage_' + (idx + 1))).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        if (!rawKey) return null;
        return {
          key: rawKey,
          title: sanitizeSingleLine_(st.title || ('Tahap Tambahan ' + (idx + 1)), 120),
          desc: sanitizeSingleLine_(st.desc || '', 500),
          stage_type: normalizeCustomStageType_(st),
          invoice_no: sanitizeSingleLine_(st.invoice_no || '', 40).toUpperCase(),
          active: asBool_(st.active, true),
          done: asBool_(st.done, false)
        };
      }).filter(Boolean)
    : [];
  const scopeFieldOrder = Array.isArray(parsed.scope_field_order)
    ? parsed.scope_field_order.map(function (k) { return asString_(k).trim(); }).filter(function (k) { return /^[a-z0-9_-]{1,64}$/i.test(k); })
    : [];
  const dataBlockOrder = Array.isArray(parsed.data_block_order)
    ? parsed.data_block_order.map(function (k) { return asString_(k).trim().toLowerCase(); }).filter(function (k) { return /^[a-z0-9_-]{1,64}$/.test(k); })
    : [];
  const customDataBlocks = Array.isArray(parsed.custom_data_blocks)
    ? parsed.custom_data_blocks.map(function (blk, idx) {
        if (!blk || typeof blk !== 'object') return null;
        const rawKey = asString_(blk.key || blk.id || ('custom_db_' + (idx + 1))).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        if (!rawKey) return null;
        return {
          key: rawKey,
          title: sanitizeSingleLine_(blk.title || ('Bagian Tambahan ' + (idx + 1)), 120),
          desc: sanitizeSingleLine_(blk.desc || '', 400),
          active: asBool_(blk.active, true)
        };
      }).filter(Boolean)
    : [];
  const dismissedInvoiceStages = Array.isArray(parsed.dismissed_invoice_stages)
    ? parsed.dismissed_invoice_stages.map(function (k) { return asString_(k).trim().toUpperCase(); }).filter(Boolean)
    : [];
  const rawAliases = Array.isArray(parsed.slug_aliases) ? parsed.slug_aliases : [];
  const aliasSeen = {};
  const slugAliases = [];
  for (let aIdx = 0; aIdx < rawAliases.length; aIdx++) {
    const sl = slugifyClientBrand_(asString_(rawAliases[aIdx]));
    if (sl && !aliasSeen[sl]) {
      aliasSeen[sl] = true;
      slugAliases.push(sl);
      if (slugAliases.length >= 10) break;
    }
  }
  const briefAnswers = {};
  if (parsed.brief_answers && typeof parsed.brief_answers === 'object' && !Array.isArray(parsed.brief_answers)) {
    Object.keys(parsed.brief_answers).slice(0, 30).forEach(function (k) {
      briefAnswers[sanitizeSingleLine_(k, 120)] = sanitizeSingleLine_(parsed.brief_answers[k], 500);
    });
  }
  return {
    family: asString_(parsed.family || fallback.family || ''),
    family_label: sanitizeSingleLine_((parsed.family_label === 'Aplikasi Web & Chatbot' ? fallback.family_label : parsed.family_label) || fallback.family_label || '', 80),
    invoice_model: asString_(parsed.invoice_model || fallback.invoice_model || ''),
    invoice_label: sanitizeSingleLine_(parsed.invoice_label || fallback.invoice_label || '', 120),
    workflow_stages: Array.isArray(parsed.workflow_stages) ? parsed.workflow_stages : fallback.workflow_stages,
    intake_fields: Array.isArray(parsed.intake_fields) ? parsed.intake_fields : fallback.intake_fields,
    routing_question: sanitizeSingleLine_(parsed.routing_question || fallback.routing_question || '', 200),
    routing_answer: sanitizeSingleLine_(parsed.routing_answer || '', 200),
    page_labels: (parsed.page_labels && typeof parsed.page_labels === 'object') ? parsed.page_labels : fallback.page_labels,
    brief_answers: briefAnswers,
    in_scope: Array.isArray(parsed.in_scope) ? parsed.in_scope : fallback.in_scope,
    out_scope: Array.isArray(parsed.out_scope) ? parsed.out_scope : fallback.out_scope,
    deliverables: Array.isArray(parsed.deliverables) ? parsed.deliverables : fallback.deliverables,
    data_blocks: Array.isArray(parsed.data_blocks) ? parsed.data_blocks : fallback.data_blocks,
    checklists: {
      uat_design: Array.isArray(chk.uat_design) ? chk.uat_design : fallback.checklists.uat_design,
      uat_cases: Array.isArray(chk.uat_cases) ? chk.uat_cases : fallback.checklists.uat_cases,
      golive: Array.isArray(chk.golive) ? chk.golive : fallback.checklists.golive,
      bast: Array.isArray(chk.bast) ? chk.bast : fallback.checklists.bast
    },
    page_order: pageOrder,
    custom_stages: customStages,
    dismissed_invoice_stages: dismissedInvoiceStages,
    scope_field_order: scopeFieldOrder,
    data_block_order: dataBlockOrder,
    custom_data_blocks: customDataBlocks,
    brand_name: sanitizeSingleLine_(parsed.brand_name || '', 120),
    brand_clarified_for: sanitizeSingleLine_(parsed.brand_clarified_for || '', 120),
    drive_folder_custom: Boolean(parsed.drive_folder_custom),
    slug_aliases: slugAliases,
    margin_notes: Array.isArray(parsed.margin_notes) ? parsed.margin_notes : [],
    shared_deliverables: normalizeSharedDeliverables_(parsed.shared_deliverables),
    generated_documents: normalizeGeneratedDocuments_(parsed.generated_documents),
    document_handover: normalizeDocumentHandover_(parsed.document_handover),
    decision_log: normalizeDecisionLog_(parsed.decision_log),
    addon_offer: normalizeAddonOffer_(parsed.addon_offer, null),
    custom_journey: normalizeCustomJourney_(parsed.custom_journey) || fallback.custom_journey || null,
    documents_plan: (normalizeCustomJourney_(parsed.custom_journey) || {}).documents || fallback.documents_plan || [],
    pricing_lines: parsed.pricing_lines !== undefined
      ? normalizePricingLines_(parsed.pricing_lines) : (fallback.pricing_lines || []),
    maintenance_plan: (normalizeCustomJourney_(parsed.custom_journey) || {}).maintenance || fallback.maintenance_plan || null,
    dev_view_events: normalizeDevViewEvents_(parsed.dev_view_events),
    stage_template: normalizeStageTemplate_(parsed.stage_template),
    gate_overrides: normalizeGateOverrides_(parsed.gate_overrides),
    stage_history: normalizeStageHistory_(parsed.stage_history),
    domain_end_date: /^\d{4}-\d{2}-\d{2}$/.test(asString_(parsed.domain_end_date || '').trim())
      ? asString_(parsed.domain_end_date).trim() : '',
    hosting_end_date: /^\d{4}-\d{2}-\d{2}$/.test(asString_(parsed.hosting_end_date || '').trim())
      ? asString_(parsed.hosting_end_date).trim() : '',
    project_language: normalizeProjectLanguage_(parsed.project_language),
    project_language_by: sanitizeSingleLine_(parsed.project_language_by || '', 80),
    project_language_at: sanitizeSingleLine_(parsed.project_language_at || '', 40),
    renewal_ack: normalizeRenewalAck_(parsed.renewal_ack),
    renewal_na: normalizeRenewalNa_(parsed.renewal_na, parsed),
    renewal_updated_by: sanitizeSingleLine_(parsed.renewal_updated_by || '', 80),
    renewal_updated_at: sanitizeSingleLine_(parsed.renewal_updated_at || '', 40),
    warranty_end_date: /^\d{4}-\d{2}-\d{2}$/.test(asString_(parsed.warranty_end_date || '').trim())
      ? asString_(parsed.warranty_end_date).trim() : '',
    warranty_updated_by: sanitizeSingleLine_(parsed.warranty_updated_by || '', 80),
    warranty_updated_at: sanitizeSingleLine_(parsed.warranty_updated_at || '', 40),
    is_archived: Boolean(parsed.is_archived),
    archived_at: asString_(parsed.archived_at || '')
  };
}

/**
 * Idempotent, non-destructive database initialization and schema/security migration.
 */
function initializePortalSpreadsheet_(ss) {
  const props = PropertiesService.getScriptProperties();

  const settingsSheet = ensureSheet_(ss, PORTAL_SHEETS.SETTINGS, HEADERS_SETTINGS);
  const bpSheet = ensureSheet_(ss, PORTAL_SHEETS.BLUEPRINTS, HEADERS_BLUEPRINTS);
  const invSheet = ensureSheet_(ss, PORTAL_SHEETS.INVITES, HEADERS_INVITES);
  ensureSheet_(ss, PORTAL_SHEETS.LEADS, HEADERS_LEADS);
  const projSheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
  ensureSheet_(ss, PORTAL_SHEETS.SUBMISSIONS, HEADERS_SUBMISSIONS);
  ensureSheet_(ss, PORTAL_SHEETS.LATEST_STATE, HEADERS_LATEST);
  ensureSheet_(ss, PORTAL_SHEETS.CLIENT_ASSETS, HEADERS_ASSETS);
  ensureSheet_(ss, PORTAL_SHEETS.INVOICES, HEADERS_INVOICES);

  const defaultSettings = [
    ['AGENCY_NAME', DEFAULT_AGENCY_NAME, 'Nama agensi pada header portal, invoice & email'],
    ['AGENCY_TAGLINE', 'Client Request & Project Delivery Portal', 'Subjudul agensi pada halaman permintaan awal'],
    ['AGENCY_WHATSAPP', '6281234567890', 'Nomor WhatsApp resmi pengembang untuk tombol konfirmasi prospek/klien'],
    ['ROOT_DRIVE_FOLDER_ID', DEFAULT_ROOT_DRIVE_FOLDER_ID, 'ID folder root lama (development Agency Hub Portal); arsip klien kini di CLIENT_DOCS_ROOT_FOLDER_ID'],
    ['CLIENT_DOCS_ROOT_FOLDER_ID', '', 'ID folder root arsip proyek & dokumen klien (Agency Hub Studio \u2014 Proyek & Dokumen Klien), di luar folder development; kosong = dibuat/ditemukan otomatis'],
    ['PUBLIC_REQUEST_ENABLED', 'TRUE', 'Aktifkan link umum (?mode=request) untuk menerima permintaan proyek baru'],
    ['PUBLIC_REQUEST_PASSCODE', MASK_PROP_MARKER, 'Hash passcode disimpan di ScriptProperties'],
    ['EMAIL_ENABLED', 'TRUE', 'Aktifkan notifikasi email otomatis saat permintaan/dokumen masuk'],
    ['ADMIN_EMAIL', '', 'Email pengembang penerima notifikasi (kosong = otomatis pakai email pemilik Spreadsheet)'],
    ['EMAIL_CLIENT_COPY', 'TRUE', 'Kirim salinan tiket/konfirmasi ke email prospek dan klien'],
    ['EMAIL_ON_DRAFT', 'FALSE', 'Kirim email notifikasi juga saat klien klik Simpan Draf'],
    ['TELEGRAM_ENABLED', 'FALSE', 'Aktifkan notifikasi Telegram Bot'],
    ['TELEGRAM_BOT_TOKEN', MASK_PROP_MARKER, 'Token Bot Telegram disimpan di ScriptProperties'],
    ['TELEGRAM_CHAT_ID', '', 'Chat ID Telegram penerima notifikasi'],
    ['TELEGRAM_ON_DRAFT', 'FALSE', 'Kirim notifikasi Telegram juga saat Simpan Draf'],
    ['MAX_UPLOAD_MB', '15', 'Batas ukuran maksimum file unggahan (MB, maks 15)'],
    ['SLA_RESPONSE_BUSINESS_DAYS', String(DEFAULT_SLA_RESPONSE_BUSINESS_DAYS), 'SLA respons ke calon klien (hari kerja) yang tampil di form & portal'],
    ['SLA_REVIEW_BUSINESS_DAYS', String(DEFAULT_SLA_REVIEW_BUSINESS_DAYS), 'SLA peninjauan/verifikasi kiriman klien (hari kerja) di email & portal'],
    ['PROPOSAL_VALIDITY_DAYS', String(DEFAULT_PROPOSAL_VALIDITY_DAYS), 'Masa berlaku proposal & harga (hari sejak diterbitkan)'],
    ['CLIENT_SESSION_MAX_HOURS', String(DEFAULT_CLIENT_SESSION_MAX_HOURS), 'Masa sesi portal klien setelah PIN benar (jam, maks 72)'],
    ['STALE_THRESHOLD_BUSINESS_DAYS', String(DEFAULT_STALE_THRESHOLD_BUSINESS_DAYS), 'Ambang antrean stale pengembang (hari kerja menunggu tindakan)'],
    ['MAGIC_LINK_VALIDITY_DAYS', String(DEFAULT_MAGIC_LINK_VALIDITY_DAYS), 'Masa berlaku magic link WhatsApp portal klien (hari, maks 30)'],
    ['ADDON_PRICE_WORKSHOP_ONLINE', '0', 'Harga bawaan add-on Workshop Online (Rp, 0 = belum ditawarkan)'],
    ['ADDON_PRICE_WORKSHOP_OFFLINE', '0', 'Harga bawaan add-on Workshop Offline (Rp, 0 = belum ditawarkan)'],
    ['ADDON_PRICE_ASSISTANCE', '0', 'Harga bawaan add-on Pendampingan Pasca Go-Live (Rp, 0 = belum ditawarkan)'],
    ['ADDON_PRICE_VIDEO_TUTORIALS', '0', 'Harga bawaan add-on Video Tutorial per Peran (Rp, 0 = belum ditawarkan)'],
    ['DEVELOPER_BANK_JSON', JSON.stringify(defaultDeveloperBank_()), 'Rekening bank tujuan & QRIS default untuk Invoice Builder'],
    ['WA_TEMPLATES_JSON', JSON.stringify(DEFAULT_WA_TEMPLATES), 'Template pesan WhatsApp ID/EN (diatur di Workspace Pengembang > Pengaturan)'],
    ['WA_GREETING_NAME_ID', DEFAULT_WA_GREETING_NAME_ID, 'Nama sapaan WhatsApp bila nama klien kosong (Bahasa Indonesia)'],
    ['WA_GREETING_NAME_EN', DEFAULT_WA_GREETING_NAME_EN, 'WhatsApp greeting name when the client name is empty (English)'],
    ['DOCUMENT_ABOUT_ID', DEFAULT_DOCUMENT_ABOUT_ID, 'Deskripsi singkat studio di kaki dokumen klien (Bahasa Indonesia)'],
    ['DOCUMENT_ABOUT_EN', DEFAULT_DOCUMENT_ABOUT_EN, 'Deskripsi singkat studio di kaki dokumen klien (English)'],
    ['DOCUMENT_NUMBER_PREFIX', 'SA', 'Awalan nomor dokumen klien (PREFIX/JENIS/NOMOR/BULAN-ROMAWI/TAHUN)'],
    ['PAYMENT_SAFETY_ID', DEFAULT_PAYMENT_SAFETY_ID, 'Kotak keamanan pembayaran di invoice (ID, {holder} = pemilik rekening)'],
    ['PAYMENT_SAFETY_EN', DEFAULT_PAYMENT_SAFETY_EN, 'Kotak keamanan pembayaran di invoice (EN, {holder} = account holder)']
  ];

  const sCol = getHeaderColMap_(settingsSheet, HEADERS_SETTINGS);
  const existingSettings = settingsSheet.getDataRange().getValues();
  const existingKeys = {};
  for (let i = 1; i < existingSettings.length; i++) {
    const key = asString_(existingSettings[i][colIdx_(sCol, 'key', COL_AH_SETTINGS.KEY)]).trim();
    if (!key) continue;
    existingKeys[key] = true;
    const valIdx = colIdx_(sCol, 'value', COL_AH_SETTINGS.VALUE);
    const val = asString_(existingSettings[i][valIdx]).trim();

    if (key === 'ADMIN_PIN' && val && val !== '[PINDAHKAN_KE_SCRIPT_PROPERTIES]') {
      settingsSheet.getRange(i + 1, valIdx + 1).setValue('[PINDAHKAN_KE_SCRIPT_PROPERTIES]');
    } else if (key === 'TELEGRAM_BOT_TOKEN' && val && val !== MASK_PROP_MARKER) {
      if (!props.getProperty(PROP_KEYS.TELEGRAM_BOT_TOKEN)) {
        props.setProperty(PROP_KEYS.TELEGRAM_BOT_TOKEN, val);
      }
      settingsSheet.getRange(i + 1, valIdx + 1).setValue(MASK_PROP_MARKER);
    } else if (key === 'MAX_UPLOAD_MB' && asNumber_(val, 15) > 15) {
      settingsSheet.getRange(i + 1, valIdx + 1).setValue('15');
    } else if (key === 'PUBLIC_REQUEST_PASSCODE' && val && val !== MASK_PROP_MARKER) {
      if (!props.getProperty(PROP_KEYS.PASSCODE_HASH)) {
        const pSalt = generateRandomHex_(16);
        const pHash = hashSecretIterative_(val, pSalt, HASH_ITERATIONS);
        props.setProperty(PROP_KEYS.PASSCODE_SALT, pSalt);
        props.setProperty(PROP_KEYS.PASSCODE_HASH, pHash);
        props.setProperty(PROP_KEYS.PASSCODE_ITERS, String(HASH_ITERATIONS));
      }
      settingsSheet.getRange(i + 1, valIdx + 1).setValue(MASK_PROP_MARKER);
    }
  }
  defaultSettings.forEach(function (row) {
    if (!existingKeys[row[0]]) {
      settingsSheet.appendRow(row);
    }
  });

  const bpCol = getHeaderColMap_(bpSheet, HEADERS_BLUEPRINTS);
  const existingBps = bpSheet.getDataRange().getValues();
  const bpIdIdx = colIdx_(bpCol, 'blueprint_id', COL_AH_BLUEPRINTS.BLUEPRINT_ID);
  const bpCatIdx = colIdx_(bpCol, 'category', COL_AH_BLUEPRINTS.CATEGORY);
  const bpMap = {};
  for (let i = 1; i < existingBps.length; i++) {
    const bpId = asString_(existingBps[i][bpIdIdx]).trim();
    if (!bpId) continue;
    const bpKey = normalizeBlueprintId_(bpId);
    if (!bpMap[bpKey]) bpMap[bpKey] = [];
    bpMap[bpKey].push({ row: i + 1, category: asString_(existingBps[i][bpCatIdx]).trim() });
  }
  getDefaultBlueprintsSeed_().forEach(function (bp) {
    const existingRows = bpMap[normalizeBlueprintId_(bp.blueprint_id)];
    if (existingRows && existingRows.length) {
      // Existing seed blueprints keep every admin-edited field; only the
      // category label follows the current seed so renamed families
      // (e.g. Acara & Pelatihan, Keamanan Siber) reach rows created
      // before the rename instead of staying stale forever.
      existingRows.forEach(function (existingRow) {
        if (existingRow.category !== bp.category) {
          bpSheet.getRange(existingRow.row, bpCatIdx + 1).setValue(bp.category);
        }
      });
    } else {
      bpSheet.appendRow([
        bp.blueprint_id,
        bp.name,
        bp.category,
        bp.default_price,
        bp.default_dp_percent,
        bp.default_timeline,
        JSON.stringify(bp.scope),
        JSON.stringify(bp.data_blocks),
        JSON.stringify(bp.checklists),
        bp.updated_at
      ]);
    }
  });

  // Migrate RequestInvites rows without invite_token or with legacy plaintext invite_pin
  const invCol = getHeaderColMap_(invSheet, HEADERS_INVITES);
  const invRows = invSheet.getDataRange().getValues();
  const invTokenCol = colIdx_(invCol, 'invite_token', COL_AH_INVITES.INVITE_TOKEN) + 1;
  const invPinCol = colIdx_(invCol, 'invite_pin', COL_AH_INVITES.INVITE_PIN) + 1;
  for (let i = 1; i < invRows.length; i++) {
    const code = asString_(invRows[i][colIdx_(invCol, 'invite_code', COL_AH_INVITES.INVITE_CODE)]).trim();
    const tok = asString_(invRows[i][invTokenCol - 1]).trim();
    const rawPin = asString_(invRows[i][invPinCol - 1]).trim();
    if (code && !tok) {
      invSheet.getRange(i + 1, invTokenCol).setValue(generateRandomHex_(16));
    }
    if (code && rawPin && rawPin.indexOf('PINV2:') !== 0) {
      invSheet.getRange(i + 1, invPinCol).setValue(hashInvitePinRecord_(rawPin));
    }
  }

  // Migrate Projects rows: ensure access_token and hashed PIN (never leave plaintext PIN)
  const projCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
  const projRows = projSheet.getDataRange().getValues();
  const pTokenCol = colIdx_(projCol, 'access_token', COL_AH_PROJECTS.ACCESS_TOKEN) + 1;
  const pPinCol = colIdx_(projCol, 'access_pin', COL_AH_PROJECTS.ACCESS_PIN) + 1;
  const pSaltCol = colIdx_(projCol, 'access_pin_salt', COL_AH_PROJECTS.ACCESS_PIN_SALT) + 1;
  const pHashCol = colIdx_(projCol, 'access_pin_hash', COL_AH_PROJECTS.ACCESS_PIN_HASH) + 1;
  for (let i = 1; i < projRows.length; i++) {
    const pid = asString_(projRows[i][colIdx_(projCol, 'project_id', COL_AH_PROJECTS.PROJECT_ID)]).trim();
    if (!pid) continue;
    const existingTok = asString_(projRows[i][pTokenCol - 1]).trim();
    if (!existingTok) {
      projSheet.getRange(i + 1, pTokenCol).setValue(generateRandomHex_(16));
    }
    const oldPin = asString_(projRows[i][pPinCol - 1]).trim();
    const existingHash = asString_(projRows[i][pHashCol - 1]).trim();
    if (!existingHash) {
      const pinToHash = oldPin.length >= 6 ? oldPin : generatePinCode_(6);
      const salt = generateRandomHex_(16);
      const hash = hashPinWithPepper_(pinToHash, salt, HASH_ITERATIONS);
      projSheet.getRange(i + 1, pSaltCol).setValue(salt);
      projSheet.getRange(i + 1, pHashCol).setValue(hash);
    }
    if (oldPin) {
      projSheet.getRange(i + 1, pPinCol).setValue('');
    }
  }

  // Flush writes before reading ROOT_DRIVE_FOLDER_ID for Drive tree setup
  SpreadsheetApp.flush();
}

function setupAgencyHubDatabase() {
  return withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    initializePortalSpreadsheet_(ss);

    const props = PropertiesService.getScriptProperties();
    let setupToken = '';
    if (!props.getProperty(PROP_KEYS.ADMIN_PASS_HASH)) {
      setupToken = issueAdminSetupToken_(props);
      try {
        const ui = SpreadsheetApp.getUi();
        if (ui && ui.alert) {
          ui.alert('Setup Admin Portal', 'Database siap.\n\nToken Setup Sekali Pakai:\n' + setupToken + '\n\nGunakan token ini untuk membuat password admin pertama kali.', ui.ButtonSet.OK);
        }
      } catch (e) {}
    }

    const settingsMap = getSettingsMap_();
    let driveStatus = 'OK';
    try {
      const rootFolder = getClientDocsRootFolder_(settingsMap);
      getOrCreateFolderByName_(rootFolder, '01_Incoming_Requests');
      getOrCreateFolderByName_(rootFolder, '02_Active_Projects');
    } catch (err) {
      driveStatus = 'DRIVE_PENDING: ' + err.message;
    }

    SpreadsheetApp.flush();
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      drive_status: driveStatus,
      spreadsheet_url: getPortalSpreadsheetUrl_(ss),
      setup_token: setupToken,
      message: 'Database Agency Hub Portal berhasil diinisialisasi & dimigrasi secara aman.'
    };
  });
}

function getSettingsMap_() {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.SETTINGS);
  const map = {};
  if (!sheet || sheet.getLastRow() === 0) return map;
  const col = getHeaderColMap_(sheet, HEADERS_SETTINGS);
  const rows = sheet.getDataRange().getValues();
  const kIdx = colIdx_(col, 'key', COL_AH_SETTINGS.KEY);
  const vIdx = colIdx_(col, 'value', COL_AH_SETTINGS.VALUE);
  for (let i = 1; i < rows.length; i++) {
    const k = asString_(rows[i][kIdx]).trim();
    if (k) map[k] = asString_(rows[i][vIdx]);
  }
  return map;
}

function getAllBlueprints_() {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.BLUEPRINTS);
  const defaults = getDefaultBlueprintsSeed_();
  if (!sheet || sheet.getLastRow() === 0) return defaults;
  const col = getHeaderColMap_(sheet, HEADERS_BLUEPRINTS);
  const rows = sheet.getDataRange().getValues();
  const list = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const id = asString_(r[colIdx_(col, 'blueprint_id', COL_AH_BLUEPRINTS.BLUEPRINT_ID)]).trim();
    if (!id) continue;
    const bpIdNorm = normalizeBlueprintId_(id);
    const rawBpName = asString_(r[colIdx_(col, 'name', COL_AH_BLUEPRINTS.NAME)]) || id;
    const rawBpCat = asString_(r[colIdx_(col, 'category', COL_AH_BLUEPRINTS.CATEGORY)]) || 'Custom';
    const canonBp = defaults.find(function (d) { return d.blueprint_id === bpIdNorm; });
    list.push({
      rowIndex: i + 1,
      blueprint_id: bpIdNorm,
      name: (rawBpName === 'Website Profil Perusahaan & Bisnis' || rawBpName === 'Pembuatan Web App & MVP') && canonBp ? canonBp.name : rawBpName,
      category: rawBpCat === 'Aplikasi Web & Chatbot' && canonBp ? canonBp.category : rawBpCat,
      default_price: asString_(r[colIdx_(col, 'default_price', COL_AH_BLUEPRINTS.DEFAULT_PRICE)]) || 'Ditentukan Setelah Discovery Brief',
      default_dp_percent: asString_(r[colIdx_(col, 'default_dp_percent', COL_AH_BLUEPRINTS.DEFAULT_DP_PERCENT)]) || 'DP 50% / Pelunasan 50%',
      default_timeline: asString_(r[colIdx_(col, 'default_timeline', COL_AH_BLUEPRINTS.DEFAULT_TIMELINE)]) || 'Menyesuaikan Hasil Discovery Brief',
      scope: sanitizeBlueprintScope_(parseJsonSafe_(r[colIdx_(col, 'scope_json', COL_AH_BLUEPRINTS.SCOPE_JSON)], { in_scope: [], out_scope: [], deliverables: [] })),
      data_blocks: (function () {
        const rawBlocks = parseJsonSafe_(r[colIdx_(col, 'data_blocks_json', COL_AH_BLUEPRINTS.DATA_BLOCKS_JSON)], ['brand_identity', 'visual_assets']);
        return (Array.isArray(rawBlocks) ? rawBlocks : ['brand_identity', 'visual_assets'])
          .map(function (k) { return asString_(k).trim().toLowerCase(); })
          .filter(function (k) { return /^[a-z0-9_-]{1,64}$/.test(k); }).slice(0, 30);
      })(),
      checklists: sanitizeBlueprintChecklists_(parseJsonSafe_(r[colIdx_(col, 'checklists_json', COL_AH_BLUEPRINTS.CHECKLISTS_JSON)], { uat_design: [], uat_cases: [], golive: [], bast: [] })),
      updated_at: asString_(r[colIdx_(col, 'updated_at', COL_AH_BLUEPRINTS.UPDATED_AT)])
    });
    const pushed = list[list.length - 1];
    pushed.custom_journey = blueprintJourney_(pushed);
    pushed.visibility = blueprintVisibility_(pushed);
  }
  return list.length ? list : defaults;
}

function blueprintExists_(bpId) {
  const target = normalizeBlueprintId_(bpId || '');
  return Boolean(target) && getAllBlueprints_().some(function (bp) { return bp.blueprint_id === target; });
}
function findBlueprintById_(bpId) {
  const target = normalizeBlueprintId_(bpId || 'COMPANY_PROFILE');
  const all = getAllBlueprints_();
  for (let i = 0; i < all.length; i++) {
    if (all[i].blueprint_id === target) return all[i];
  }
  return all[0] || getDefaultBlueprintsSeed_()[0];
}

function getAllInvites_() {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.INVITES);
  if (!sheet || sheet.getLastRow() === 0) return [];
  const col = getHeaderColMap_(sheet, HEADERS_INVITES);
  const rows = sheet.getDataRange().getValues();
  const list = [];
  for (let i = rows.length - 1; i >= 1; i--) {
    const r = rows[i];
    const code = asString_(r[colIdx_(col, 'invite_code', COL_AH_INVITES.INVITE_CODE)]).trim().toUpperCase();
    if (!code) continue;
    const rawPin = asString_(r[colIdx_(col, 'invite_pin', COL_AH_INVITES.INVITE_PIN)]).trim();
    list.push({
      rowIndex: i + 1,
      invite_code: code,
      prospect_name: asString_(r[colIdx_(col, 'prospect_name', COL_AH_INVITES.PROSPECT_NAME)]),
      prospect_email: asString_(r[colIdx_(col, 'prospect_email', COL_AH_INVITES.PROSPECT_EMAIL)]),
      prospect_wa: asString_(r[colIdx_(col, 'prospect_wa', COL_AH_INVITES.PROSPECT_WA)]),
      preset_blueprint_id: asString_(r[colIdx_(col, 'preset_blueprint_id', COL_AH_INVITES.PRESET_BLUEPRINT_ID)]) || 'COMPANY_PROFILE',
      custom_note: asString_(r[colIdx_(col, 'custom_note', COL_AH_INVITES.CUSTOM_NOTE)]),
      status: (asString_(r[colIdx_(col, 'status', COL_AH_INVITES.STATUS)]) || 'OPEN').trim().toUpperCase(),
      created_at: asString_(r[colIdx_(col, 'created_at', COL_AH_INVITES.CREATED_AT)]),
      used_at: asString_(r[colIdx_(col, 'used_at', COL_AH_INVITES.USED_AT)]),
      invite_token: asString_(r[colIdx_(col, 'invite_token', COL_AH_INVITES.INVITE_TOKEN)]).trim(),
      has_invite_pin: Boolean(rawPin),
      invite_pin_hash: rawPin
    });
  }
  return list;
}

function findInviteByToken_(inviteToken) {
  const target = String(inviteToken || '').trim();
  if (!target) return null;
  const list = getAllInvites_();
  for (let i = 0; i < list.length; i++) {
    if (list[i].invite_token && constantTimeEqual_(list[i].invite_token, target)) {
      return list[i];
    }
  }
  return null;
}

function getAllLeads_() {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.LEADS);
  if (!sheet || sheet.getLastRow() === 0) return [];
  const col = getHeaderColMap_(sheet, HEADERS_LEADS);
  const rows = sheet.getDataRange().getValues();
  const list = [];
  for (let i = rows.length - 1; i >= 1; i--) {
    const r = rows[i];
    const reqId = asString_(r[colIdx_(col, 'request_id', COL_AH_LEADS.REQUEST_ID)]).trim().toUpperCase();
    if (!reqId) continue;
    list.push({
      rowIndex: i + 1,
      request_id: reqId,
      invite_code: asString_(r[colIdx_(col, 'invite_code', COL_AH_LEADS.INVITE_CODE)]).trim(),
      client_name: asString_(r[colIdx_(col, 'client_name', COL_AH_LEADS.CLIENT_NAME)]),
      company_name: asString_(r[colIdx_(col, 'company_name', COL_AH_LEADS.COMPANY_NAME)]),
      client_email: asString_(r[colIdx_(col, 'client_email', COL_AH_LEADS.CLIENT_EMAIL)]),
      client_wa: asString_(r[colIdx_(col, 'client_wa', COL_AH_LEADS.CLIENT_WA)]),
      project_type: asString_(r[colIdx_(col, 'project_type', COL_AH_LEADS.PROJECT_TYPE)]),
      blueprint_id: asString_(r[colIdx_(col, 'blueprint_id', COL_AH_LEADS.BLUEPRINT_ID)]) || 'COMPANY_PROFILE',
      budget_range: asString_(r[colIdx_(col, 'budget_range', COL_AH_LEADS.BUDGET_RANGE)]),
      target_deadline: asString_(r[colIdx_(col, 'target_deadline', COL_AH_LEADS.TARGET_DEADLINE)]),
      brief_summary: asString_(r[colIdx_(col, 'brief_summary', COL_AH_LEADS.BRIEF_SUMMARY)]),
      payload: parseJsonSafe_(r[colIdx_(col, 'payload_json', COL_AH_LEADS.PAYLOAD_JSON)], {}),
      attachments: parseJsonSafe_(r[colIdx_(col, 'attachments_json', COL_AH_LEADS.ATTACHMENTS_JSON)], []),
      drive_folder_id: asString_(r[colIdx_(col, 'drive_folder_id', COL_AH_LEADS.DRIVE_FOLDER_ID)]).trim(),
      status: (asString_(r[colIdx_(col, 'status', COL_AH_LEADS.STATUS)]) || 'NEW').trim().toUpperCase(),
      converted_project_id: asString_(r[colIdx_(col, 'converted_project_id', COL_AH_LEADS.CONVERTED_PROJECT_ID)]).trim(),
      created_at: asString_(r[colIdx_(col, 'created_at', COL_AH_LEADS.CREATED_AT)])
    });
  }
  return list;
}

function findLeadRow_(requestId) {
  const target = String(requestId || '').trim().toUpperCase();
  if (!target) return null;
  const leads = getAllLeads_();
  for (let i = 0; i < leads.length; i++) {
    if (leads[i].request_id === target) return leads[i];
  }
  return null;
}

function withResolvedStudioCommercial_(com, settings) {
  const out = Object.assign({}, com || {});
  const s = settings || {};
  const studioWa = sanitizeSingleLine_(s.AGENCY_WHATSAPP || '', 32);
  const studioName = sanitizeAgencyName_(s.AGENCY_NAME);
  const curWa = sanitizeSingleLine_(out.developer_contact || '', 32);
  if ((!curWa || (studioWa && studioWa !== '6281234567890' && curWa === '6281234567890')) && studioWa) {
    out.developer_contact = studioWa;
  }
  if (!sanitizeSingleLine_(out.developer_name || '', 80) && studioName) {
    out.developer_name = studioName;
  }
  return out;
}

function mapProjectRow_(r, rowIndex, col, bp) {
  const pid = normalizeProjectId_(asString_(r[colIdx_(col, 'project_id', COL_AH_PROJECTS.PROJECT_ID)]));
  const bpId = asString_(r[colIdx_(col, 'blueprint_id', COL_AH_PROJECTS.BLUEPRINT_ID)]).trim() || 'COMPANY_PROFILE';
  const rawMs = asString_(r[colIdx_(col, 'milestones_json', COL_AH_PROJECTS.MILESTONES_JSON)]).trim();
  return {
    rowIndex: rowIndex,
    project_id: pid,
    source_request_id: asString_(r[colIdx_(col, 'source_request_id', COL_AH_PROJECTS.SOURCE_REQUEST_ID)]).trim(),
    blueprint_id: bpId,
    client_name: asString_(r[colIdx_(col, 'client_name', COL_AH_PROJECTS.CLIENT_NAME)]),
    client_email: asString_(r[colIdx_(col, 'client_email', COL_AH_PROJECTS.CLIENT_EMAIL)]),
    is_portal_active: asBool_(r[colIdx_(col, 'is_portal_active', COL_AH_PROJECTS.IS_PORTAL_ACTIVE)], true),
    active_pages: normalizeActivePages_(r[colIdx_(col, 'active_pages_json', COL_AH_PROJECTS.ACTIVE_PAGES_JSON)]),
    commercial: parseJsonSafe_(r[colIdx_(col, 'commercial_json', COL_AH_PROJECTS.COMMERCIAL_JSON)], {}),
    project_config: normalizeProjectConfig_(r[colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON)], bp),
    milestones: rawMs ? parseJsonSafe_(rawMs, defaultMilestones_()) : defaultMilestones_(),
    review_status: parseJsonSafe_(r[colIdx_(col, 'review_status_json', COL_AH_PROJECTS.REVIEW_STATUS_JSON)], {}),
    drive_folder_id: asString_(r[colIdx_(col, 'drive_folder_id', COL_AH_PROJECTS.DRIVE_FOLDER_ID)]).trim(),
    updated_at: asString_(r[colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT)]),
    access_token: asString_(r[colIdx_(col, 'access_token', COL_AH_PROJECTS.ACCESS_TOKEN)]).trim(),
    access_pin_salt: asString_(r[colIdx_(col, 'access_pin_salt', COL_AH_PROJECTS.ACCESS_PIN_SALT)]).trim(),
    access_pin_hash: asString_(r[colIdx_(col, 'access_pin_hash', COL_AH_PROJECTS.ACCESS_PIN_HASH)]).trim(),
    magic_link: normalizeMagicLinkRecord_(r[colIdx_(col, 'magic_link_json', COL_AH_PROJECTS.MAGIC_LINK_JSON)])
  };
}

function findProjectRow_(projectId) {
  const target = normalizeProjectId_(projectId);
  if (!target) return null;
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
  if (!sheet || sheet.getLastRow() === 0) return null;
  const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
  const rows = sheet.getDataRange().getValues();
  const pidIdx = colIdx_(col, 'project_id', COL_AH_PROJECTS.PROJECT_ID);
  const bpIdx = colIdx_(col, 'blueprint_id', COL_AH_PROJECTS.BLUEPRINT_ID);
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (normalizeProjectId_(asString_(r[pidIdx])) === target) {
      const bp = findBlueprintById_(asString_(r[bpIdx]).trim() || 'COMPANY_PROFILE');
      return mapProjectRow_(r, i + 1, col, bp);
    }
  }
  return null;
}

function slugifyClientBrand_(name) {
  let s = String(name || '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!s) return '';
  const reserved = ['new', 'developer', 'admin', 'invite', 'mode', 'p', 'pin', 'client', 'project', 'page', 'lang', 'api'];
  if (reserved.indexOf(s) !== -1) s += '-client';
  return s;
}

function findProjectByAccessToken_(accessTokenOrSlug) {
  const target = String(accessTokenOrSlug || '').trim();
  if (!target) return null;
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
  if (!sheet || sheet.getLastRow() === 0) return null;
  const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
  const rows = sheet.getDataRange().getValues();
  const tokIdx = colIdx_(col, 'access_token', COL_AH_PROJECTS.ACCESS_TOKEN);
  const bpIdx = colIdx_(col, 'blueprint_id', COL_AH_PROJECTS.BLUEPRINT_ID);
  const nameIdx = colIdx_(col, 'client_name', COL_AH_PROJECTS.CLIENT_NAME);
  const cfgIdx = colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON);

  // First pass: exact random 32-hex access_token match
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const rowTok = asString_(r[tokIdx]).trim();
    if (rowTok && constantTimeEqual_(rowTok, target)) {
      const bp = findBlueprintById_(asString_(r[bpIdx]).trim() || 'COMPANY_PROFILE');
      return mapProjectRow_(r, i + 1, col, bp);
    }
  }

  // Second pass: readable brand slug match (never match sequential PRJ-... IDs)
  if (/^PRJ-/i.test(target)) return null;
  const targetSlug = slugifyClientBrand_(target);
  if (!targetSlug || target.toLowerCase() !== targetSlug) return null;
  let fallbackMatch = null;
  for (let i = rows.length - 1; i >= 1; i--) {
    const r = rows[i];
    const cSlug = slugifyClientBrand_(asString_(r[nameIdx]));
    if (cSlug && cSlug === targetSlug) {
      const bp = findBlueprintById_(asString_(r[bpIdx]).trim() || 'COMPANY_PROFILE');
      const mapped = mapProjectRow_(r, i + 1, col, bp);
      if (!(mapped.project_config && mapped.project_config.is_archived)) {
        return mapped;
      }
      if (!fallbackMatch) fallbackMatch = mapped;
    }
  }
  if (fallbackMatch) return fallbackMatch;

  // Third pass: previous client_name slug aliases stored in project_config_json
  let aliasFallback = null;
  for (let i = rows.length - 1; i >= 1; i--) {
    const r = rows[i];
    const parsedCfg = parseJsonSafe_(r[cfgIdx], null);
    const aliases = parsedCfg && Array.isArray(parsedCfg.slug_aliases) ? parsedCfg.slug_aliases : [];
    let aliasHit = false;
    for (let a = 0; a < aliases.length; a++) {
      if (slugifyClientBrand_(asString_(aliases[a])) === targetSlug) {
        aliasHit = true;
        break;
      }
    }
    if (aliasHit) {
      const bp = findBlueprintById_(asString_(r[bpIdx]).trim() || 'COMPANY_PROFILE');
      const mapped = mapProjectRow_(r, i + 1, col, bp);
      if (!(mapped.project_config && mapped.project_config.is_archived)) {
        return mapped;
      }
      if (!aliasFallback) aliasFallback = mapped;
    }
  }
  return aliasFallback;
}

function buildInvoiceTermSuffix_(inv) {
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

function nextMonthlySeqId_(sheet, colIndex, prefixBase) {
  const ym = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMM');
  const prefix = prefixBase + '-' + ym + '-';
  const rows = sheet.getLastRow() > 0 ? sheet.getDataRange().getValues() : [];
  let maxSeq = 0;
  for (let i = 1; i < rows.length; i++) {
    const id = asString_(rows[i][colIndex]).trim().toUpperCase();
    if (id.indexOf(prefix) === 0) {
      const n = parseInt(id.slice(prefix.length), 10);
      if (!isNaN(n) && n > maxSeq) maxSeq = n;
    }
  }
  // Persist monotonic counter in ScriptProperties so deleted IDs are never reused
  const props = PropertiesService.getScriptProperties();
  const propKey = 'SEQ_COUNTER_' + prefixBase + '_' + ym;
  const storedMax = parseInt(props.getProperty(propKey) || '0', 10) || 0;
  const nextNum = Math.max(maxSeq, storedMax) + 1;
  props.setProperty(propKey, String(nextNum));
  return prefix + String(nextNum).padStart(3, '0');
}

function getRootDriveFolder_(settings) {
  // Folder root LAMA (development Agency Hub Portal). Hanya untuk rujukan
  // file lama; pohon permintaan/proyek baru tidak lagi dibuat di sini.
  const folderId = String((settings && settings.ROOT_DRIVE_FOLDER_ID) || DEFAULT_ROOT_DRIVE_FOLDER_ID).trim() || DEFAULT_ROOT_DRIVE_FOLDER_ID;
  try {
    return DriveApp.getFolderById(folderId);
  } catch (err) {
    return getOrCreateFolderByName_(DriveApp, 'Agency Hub Portal');
  }
}

function persistClientDocsRootId_(settings, folderId) {
  if (settings) settings.CLIENT_DOCS_ROOT_FOLDER_ID = folderId;
  try {
    const ss = getPortalSpreadsheet_();
    const sheet = ss.getSheetByName(PORTAL_SHEETS.SETTINGS);
    if (sheet) {
      setSettingValuesBatch_(sheet, { CLIENT_DOCS_ROOT_FOLDER_ID: folderId });
      SpreadsheetApp.flush();
    }
  } catch (e) { /* folder tetap dipakai walau pencatatan ID gagal */ }
}

// Root arsip klien yang berdiri sendiri di My Drive pemilik script, di luar
// folder development. Idempoten: pakai ID tersimpan, else cari folder
// bernama sama di root My Drive, else buat baru. File lama di pohon lama
// tidak dihapus/dipindah; generasi baru masuk ke root ini.
function findClientDocsRootByName_() {
  const rootId = DriveApp.getRootFolder().getId();
  const it = DriveApp.getFoldersByName(CLIENT_DOCS_ROOT_FOLDER_NAME);
  while (it.hasNext()) {
    const cand = it.next();
    const parents = cand.getParents();
    let inMyDriveRoot = false;
    while (parents.hasNext()) { if (parents.next().getId() === rootId) inMyDriveRoot = true; }
    if (inMyDriveRoot) return cand;
  }
  return null;
}
function getClientDocsRootFolder_(settings) {
  const storedId = String((settings && settings.CLIENT_DOCS_ROOT_FOLDER_ID) || '').trim();
  if (storedId) {
    try { return DriveApp.getFolderById(storedId); } catch (e) { /* buat/cari ulang */ }
  }
  const found = findClientDocsRootByName_();
  if (found) {
    persistClientDocsRootId_(settings, found.getId());
    return found;
  }
  const created = DriveApp.createFolder(CLIENT_DOCS_ROOT_FOLDER_NAME);
  persistClientDocsRootId_(settings, created.getId());
  return created;
}
// Overview: bila ID root arsip belum tercatat tapi foldernya sudah ada di
// My Drive (dibuat saat generate pertama), temukan + catat agar field
// Pengaturan dan link Buka Folder Arsip langsung benar. Tidak membuat baru.
function resolveClientDocsRootIdForOverview_(settings) {
  let id = String((settings && settings.CLIENT_DOCS_ROOT_FOLDER_ID) || '').trim();
  if (id) return id;
  try {
    const found = findClientDocsRootByName_();
    if (found) {
      id = found.getId();
      persistClientDocsRootId_(settings, id);
    }
  } catch (e) { /* overview tetap jalan tanpa root */ }
  return id;
}

function folderIsUnderRoot_(folder, rootFolder) {
  if (!folder || !rootFolder) return false;
  const rootId = rootFolder.getId();
  let cur = folder;
  for (let depth = 0; depth < 8 && cur; depth++) {
    if (cur.getId() === rootId) return true;
    const parents = cur.getParents();
    cur = parents.hasNext() ? parents.next() : null;
  }
  return false;
}

function getOrCreateFolderByName_(parent, name) {
  const it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent.createFolder(name);
}

function getOrCreateRequestDriveFolder_(settings, label) {
  const root = getClientDocsRootFolder_(settings);
  const incomingRoot = getOrCreateFolderByName_(root, '01_Incoming_Requests');
  const subName = sanitizeFolderLabel_(label || ('REQ_' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd')));
  return getOrCreateFolderByName_(incomingRoot, subName);
}

function getOrCreateProjectDriveTree_(settings, project) {
  const root = getClientDocsRootFolder_(settings);
  const activeRoot = getOrCreateFolderByName_(root, '02_Active_Projects');
  let projectFolder = null;

  if (project && project.drive_folder_id) {
    try {
      const existing = DriveApp.getFolderById(project.drive_folder_id);
      // Folder proyek lama di pohon development/akun lain tidak dipakai lagi:
      // buat folder baru di root arsip klien dan perbarui drive_folder_id.
      // File lama di folder lama tetap utuh dan link-nya tetap berlaku.
      let isCustom = Boolean(project.project_config && project.project_config.drive_folder_custom);
      if (!isCustom && !project.project_config && project.project_id) {
        try {
          const freshRow = findProjectRow_(project.project_id);
          isCustom = Boolean(freshRow && freshRow.project_config && freshRow.project_config.drive_folder_custom);
        } catch (e) { /* anggap bukan custom */ }
      }
      if (isCustom || folderIsUnderRoot_(existing, root)) projectFolder = existing;
    } catch (e) {
      projectFolder = null;
    }
  }
  if (!projectFolder) {
    const label = sanitizeFolderLabel_((project ? project.project_id : 'PRJ') + '_' + ((project && project.client_name) || 'Client'));
    projectFolder = getOrCreateFolderByName_(activeRoot, label);
    if (project && project.project_id) {
      const folderId = projectFolder.getId();
      const persist = function () {
        const fresh = findProjectRow_(project.project_id);
        if (fresh && fresh.rowIndex) {
          const ss = getPortalSpreadsheet_();
          const projSheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
          if (projSheet) {
            const col = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
            projSheet.getRange(fresh.rowIndex, colIdx_(col, 'drive_folder_id', COL_AH_PROJECTS.DRIVE_FOLDER_ID) + 1).setValue(folderId);
            SpreadsheetApp.flush();
          }
        }
      };
      // Pemanggil sering sudah memegang script lock; LockService tidak
      // reentrant, jadi coba langsung dulu, baru lewat lock bila perlu.
      try { persist(); } catch (e) { withScriptLock_(persist); }
      project.drive_folder_id = folderId;
    }
  }

  return {
    root: projectFolder,
    docsRoot: root,
    brief: getOrCreateFolderByName_(projectFolder, '01_Brief_&_Proposal'),
    assets: getOrCreateFolderByName_(projectFolder, '02_Client_Assets'),
    invoices: getOrCreateFolderByName_(projectFolder, '03_Invoices_&_Payments'),
    signatures: getOrCreateFolderByName_(projectFolder, '04_Signatures'),
    deliverables: getOrCreateFolderByName_(projectFolder, '05_Deliverables_BAST')
  };
}

function saveBase64FileToDrive_(folder, base64Raw, mimeType, fileName, decodedBytesOpt) {
  let cleanBase64 = String(base64Raw || '').trim();
  const dataUrlMatch = cleanBase64.match(/^data:([^;]+);base64,(.*)$/i);
  if (dataUrlMatch) {
    if (!mimeType) mimeType = dataUrlMatch[1];
    cleanBase64 = dataUrlMatch[2];
  }
  const bytes = decodedBytesOpt || Utilities.base64Decode(cleanBase64);
  const blob = Utilities.newBlob(bytes, mimeType || 'application/octet-stream', fileName);
  const file = folder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) {
    // Keep default owner-only permission if Drive API restricts explicit setSharing
  }
  const fileId = file.getId();
  return {
    fileId: fileId,
    fileUrl: file.getUrl(),
    viewUrl: file.getUrl()
  };
}

function resolveAdminEmail_(settings) {
  const custom = normalizeAdminEmailList_(settings && settings.ADMIN_EMAIL);
  if (custom.ok && custom.value) return custom.value;
  try {
    const eff = String(Session.getEffectiveUser().getEmail() || '').trim();
    return isValidEmail_(eff) ? eff : '';
  } catch (e) {
    return '';
  }
}

function resolvePrimaryStudioEmail_(settings, allowEffectiveFallback) {
  const custom = normalizeAdminEmailList_(settings && settings.ADMIN_EMAIL);
  if (custom.ok && custom.value) {
    return String(custom.value).split(/[,;]+/)[0].trim();
  }
  if (!allowEffectiveFallback) return '';
  const resolved = resolveAdminEmail_(settings);
  if (!resolved) return '';
  return String(resolved).split(/[,;]+/)[0].trim();
}

function isProposalAgreedForStudioWa_(project, latestStates) {
  if (!project || typeof project !== 'object') return false;
  const com = project.commercial || {};
  if (com.price_agreement_revoked === true || String(com.price_agreement_revoked || '').trim().toUpperCase() === 'TRUE') {
    return false;
  }
  const rev = project.review_status || {};
  const propRevStatus = rev.proposal ? String(rev.proposal.status || '').trim().toUpperCase() : '';
  if (propRevStatus === 'APPROVED') return true;
  const propState = (latestStates && latestStates.proposal) ? latestStates.proposal : null;
  if (propState && String(propState.mode || '').toUpperCase() === 'SUBMIT' && propRevStatus !== 'REVISION_NEEDED') {
    const p = propState.payload || {};
    if (p.agreed !== false) return true;
  }
  return false;
}

function isProjectPriceAgreedServer_(project, latestStatesOpt) {
  if (!project || typeof project !== 'object') return false;
  const com = project.commercial || {};
  if (com.price_agreement_revoked === true || String(com.price_agreement_revoked || '').trim().toUpperCase() === 'TRUE') {
    return false;
  }
  if (com.price_agreed === true || String(com.price_agreed || '').trim().toUpperCase() === 'TRUE') {
    return true;
  }
  const rev = project.review_status || {};
  const propRevStatus = rev.proposal ? String(rev.proposal.status || '').trim().toUpperCase() : '';
  if (propRevStatus === 'APPROVED') return true;
  const states = latestStatesOpt || (project.project_id ? getLatestStatesForProject_(project.project_id, null, false) : null);
  const propState = (states && states.proposal) ? states.proposal : null;
  if (propState && String(propState.mode || '').toUpperCase() === 'SUBMIT' && propRevStatus !== 'REVISION_NEEDED') {
    const p = propState.payload || {};
    if (p.agreed !== false) return true;
  }
  return false;
}

function sendTelegramText_(settings, text) {
  if (!asBool_(settings.TELEGRAM_ENABLED, false)) return 'DISABLED';
  const token = String(PropertiesService.getScriptProperties().getProperty(PROP_KEYS.TELEGRAM_BOT_TOKEN) || '').trim();
  const chatId = sanitizeSingleLine_(settings.TELEGRAM_CHAT_ID || '', 64);
  if (!token || !chatId) return 'MISSING_CREDENTIALS';
  if (!isValidTelegramBotToken_(token)) return 'INVALID_BOT_TOKEN';
  try {
    const resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id: chatId,
        text: String(text || '').replace(/[\x00-\x09\x0B-\x1F\x7F]/g, ' ').slice(0, 4000)
      }),
      muteHttpExceptions: true
    });
    return resp.getResponseCode() === 200 ? 'SENT' : ('HTTP_' + resp.getResponseCode());
  } catch (err) {
    const safeMsg = String(err && err.message ? err.message : err).replace(/bot[0-9]+:[A-Za-z0-9_-]+/gi, 'bot[REDACTED]');
    try { Logger.log('sendTelegramText error: ' + safeMsg); } catch (e) {}
    return 'ERROR_TELEGRAM';
  }
}

function sendLeadEmails_(settings, lead) {
  if (!asBool_(settings.EMAIL_ENABLED, true)) return 'DISABLED';
  const recipient = resolveAdminEmail_(settings);
  // Salinan ke calon klien tetap dikirim walau email admin belum diatur,
  // selama EMAIL_ENABLED + EMAIL_CLIENT_COPY aktif (lihat di bawah).

  const agency = sanitizeAgencyName_(settings.AGENCY_NAME);
  const ssUrl = getPortalSpreadsheetUrl_(getPortalSpreadsheet_());
  const safeAtts = (lead.attachments || []).filter(function (a) { return a && (a.file_name || a.view_url || a.file_url); });
  const attHtml = safeAtts.length
    ? '<ul>' + safeAtts.map(function (a) {
        const safeUrl = sanitizeHttpUrl_(a.view_url || a.file_url, false);
        const name = escapeHtml_(a.file_name || 'Lampiran');
        return safeUrl ? ('<li><a href="' + escapeHtml_(safeUrl) + '">' + name + '</a></li>') : ('<li>' + name + '</li>');
      }).join('') + '</ul>'
    : '<p style="color:#525252;">Tidak ada lampiran file.</p>';

  const whoLabel = sanitizeSingleLine_(lead.company_name || lead.client_name, 80);
  const adminSubject = '[' + agency + '] Permintaan Proyek Baru ' + sanitizeSingleLine_(lead.request_id, 32) + ' - ' + whoLabel;
  const adminHtml =
    '<div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;border:1px solid #e5e5e5;border-radius:8px;overflow:hidden;">' +
      '<div style="background:#2A211C;color:#ffffff;padding:18px 22px;">' +
        '<div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#EFE7DC;">' + escapeHtml_(agency) + ' : Permintaan Proyek</div>' +
        '<h2 style="margin:6px 0 0;font-size:18px;">Permintaan Proyek Baru (' + escapeHtml_(lead.request_id) + ')</h2>' +
      '</div>' +
      '<div style="padding:20px 22px;background:#ffffff;color:#2A211C;font-size:14px;line-height:1.6;">' +
        '<table style="width:100%;border-collapse:collapse;margin-bottom:14px;">' +
          '<tr><td style="padding:5px 0;color:#66584E;width:150px;">Nama / Brand</td><td><strong>' + escapeHtml_(lead.client_name + (lead.company_name ? ' / ' + lead.company_name : '')) + '</strong></td></tr>' +
          '<tr><td style="padding:5px 0;color:#66584E;">Kontak</td><td>WA: ' + escapeHtml_(lead.client_wa) + ' | Email: ' + escapeHtml_(lead.client_email) + '</td></tr>' +
          '<tr><td style="padding:5px 0;color:#66584E;">Jenis Layanan</td><td><strong>' + escapeHtml_(lead.project_type) + '</strong> (<code>' + escapeHtml_(lead.blueprint_id) + '</code>)</td></tr>' +
          '<tr><td style="padding:5px 0;color:#66584E;">Estimasi Budget</td><td>' + escapeHtml_(lead.budget_range || '-') + '</td></tr>' +
          '<tr><td style="padding:5px 0;color:#66584E;">Target Selesai</td><td>' + escapeHtml_(lead.target_deadline || '-') + '</td></tr>' +
        '</table>' +
        '<div style="background:#FAF6F0;border:1px solid #DFD4C8;border-radius:6px;padding:12px;white-space:pre-wrap;font-size:13px;">' + escapeHtml_(lead.brief_summary) + '</div>' +
        '<div style="margin-top:12px;"><strong>Lampiran Drive:</strong>' + attHtml + '</div>' +
        '<div style="margin-top:16px;"><a href="' + escapeHtml_(ssUrl) + '" style="display:inline-block;background:#C24E32;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:bold;font-size:13px;">Buka Spreadsheet &amp; Konversi Proyek</a></div>' +
      '</div>' +
    '</div>';

  let adminSent = false;
  let clientCopySent = false;
  try {
    if (recipient) {
      const adminMailOpts = {
        to: recipient,
        subject: adminSubject,
        body: 'Permintaan proyek baru ' + lead.request_id + ' dari ' + sanitizeSingleLine_(lead.client_name, 80) + ' (' + sanitizeSingleLine_(lead.project_type, 60) + ')\n\n' + lead.brief_summary + '\n\nSpreadsheet: ' + ssUrl,
        htmlBody: adminHtml
      };
      if (isValidEmail_(lead.client_email)) {
        adminMailOpts.replyTo = lead.client_email.trim();
      }
      MailApp.sendEmail(adminMailOpts);
      adminSent = true;
    }

    const sendCopy = asBool_(settings.EMAIL_CLIENT_COPY, true);
    if (sendCopy && isValidEmail_(lead.client_email)) {
      MailApp.sendEmail({
        to: lead.client_email.trim(),
        subject: '[' + agency + '] Tiket Permintaan Proyek Diterima (' + sanitizeSingleLine_(lead.request_id, 32) + ')',
        body: 'Halo ' + sanitizeSingleLine_(lead.client_name, 80) + ',\n\n' +
          'Terima kasih telah mengirimkan permintaan proyek awal. Salinan tiket ini untuk arsip Anda.\n' +
          'Nomor Tiket: ' + lead.request_id + '\n' +
          'Jenis Layanan: ' + sanitizeSingleLine_(lead.project_type, 60) + '\n' +
          (lead.budget_range ? 'Estimasi Budget: ' + sanitizeSingleLine_(lead.budget_range, 80) + '\n' : '') +
          (lead.target_deadline ? 'Target Selesai: ' + sanitizeSingleLine_(lead.target_deadline, 80) + '\n' : '') +
          '\nLangkah berikutnya & perkiraan waktu:\n' +
          '1. Peninjauan brief: maksimal ' + getClientNumbers_(settings).sla_response_business_days + ' hari kerja sejak tiket ini diterima.\n' +
          '2. Proposal & estimasi resmi: dikirim setelah peninjauan, atau kami hubungi dulu bila ada yang perlu diklarifikasi.\n' +
          '3. Konfirmasi & pembayaran awal (DP/booking sesuai proposal): proyek dijadwalkan setelah tahap ini.\n\n' +
          'Bila ada tambahan info, balas email ini dengan menyebut nomor tiket di atas.\n\nSalam,\n' + agency
      });
      clientCopySent = true;
    }
    if (adminSent && clientCopySent) return 'SENT';
    if (adminSent) return 'SENT_ADMIN_ONLY';
    if (clientCopySent) return 'SENT_CLIENT_COPY_ONLY';
    return recipient ? 'NO_CLIENT_EMAIL' : 'NO_ADMIN_EMAIL';
  } catch (err) {
    try { Logger.log('sendLeadEmails error: ' + (err && err.message ? err.message : err)); } catch (e) {}
    return 'ERROR_SEND';
  }
}

function sendSubmissionEmails_(settings, info) {
  if (!asBool_(settings.EMAIL_ENABLED, true)) return 'DISABLED';
  if (info.mode === 'DRAFT' && !asBool_(settings.EMAIL_ON_DRAFT, false)) return 'SKIPPED_DRAFT';
  const recipient = resolveAdminEmail_(settings);
  // Salinan konfirmasi ke klien tetap dikirim walau email admin belum
  // diatur, selama EMAIL_ENABLED + EMAIL_CLIENT_COPY aktif.

  const agency = sanitizeAgencyName_(settings.AGENCY_NAME);
  const ssUrl = getPortalSpreadsheetUrl_(getPortalSpreadsheet_());
  const pageTitle = sanitizeSingleLine_(PAGE_LABELS[info.pageKey] || info.pageKey, 60);
  const badgeText = info.mode === 'SUBMIT' ? 'SUBMIT FINAL' : 'SIMPAN DRAF';
  const subject = '[' + agency + '] ' + badgeText + ': ' + pageTitle + ' (' + sanitizeSingleLine_(info.projectId, 32) + ')';

  let adminSent = false;
  let clientCopySent = false;
  try {
    if (recipient) {
      MailApp.sendEmail({
        to: recipient,
        subject: subject,
        body: 'Kiriman Portal ' + info.submissionId + '\nProyek: ' + info.projectId + '\nHalaman: ' + pageTitle + '\nKlien: ' + sanitizeSingleLine_(info.clientName || '-', 80) + '\n\n' + info.summaryText +
          (info.hasSignature
            ? '\n\nTanda tangan masuk. Langkah berikutnya: periksa tanda tangan halaman ' + pageTitle +
              ', lalu terbitkan versi FINAL dokumennya dari antrean Siap Pratinjau tab Kerja.' +
              '\nBuka tab Kerja: https://agency.sigitadi.id/?developer=1&tab=kerja&project=' +
              encodeURIComponent(info.projectId) + '#siap-pratinjau'
            : '') +
          '\n\nSpreadsheet: ' + ssUrl
      });
      adminSent = true;
    }

    const sendCopy = asBool_(settings.EMAIL_CLIENT_COPY, true);
    if (sendCopy && info.mode === 'SUBMIT' && isValidEmail_(info.clientEmail)) {
      MailApp.sendEmail({
        to: info.clientEmail.trim(),
        subject: '[' + agency + '] Konfirmasi Pengiriman ' + pageTitle + ' (' + sanitizeSingleLine_(info.projectId, 32) + ')',
        body: 'Halo ' + sanitizeSingleLine_(info.clientName || 'Klien', 80) + ',\n\nDokumen "' + pageTitle + '" untuk proyek ' + info.projectId + ' telah diterima.\nID Referensi: ' + info.submissionId + '\nWaktu: ' + info.timestamp + ' WIB\n\nLangkah berikutnya: kiriman Anda kami tinjau maksimal ' + getClientNumbers_(settings).sla_review_business_days + ' hari kerja. Hasilnya (disetujui atau perlu penyesuaian) dapat Anda pantau di portal proyek, dan kami kabari bila ada yang perlu dilengkapi.\n\nTerima kasih,\n' + agency
      });
      clientCopySent = true;
    }
    if (adminSent && clientCopySent) return 'SENT';
    if (adminSent) return 'SENT_ADMIN_ONLY';
    if (clientCopySent) return 'SENT_CLIENT_COPY_ONLY';
    return recipient ? 'NO_CLIENT_EMAIL' : 'NO_ADMIN_EMAIL';
  } catch (err) {
    try { Logger.log('sendSubmissionEmails error: ' + (err && err.message ? err.message : err)); } catch (e) {}
    return 'ERROR_SEND';
  }
}

function sendInvoiceReceiptToClient_(settings, project, inv) {
  if (!project || !isValidEmail_(project.client_email)) return 'NO_CLIENT_EMAIL';
  const agency = sanitizeAgencyName_(settings.AGENCY_NAME);
  const statusMap = {
    PAID: 'LUNAS (PAID)',
    UNPAID: 'MENUNGGU PEMBAYARAN',
    VERIFYING: 'MENUNGGU VERIFIKASI',
    OVERDUE: 'LEWAT JATUH TEMPO',
    VOID: 'DIBATALKAN'
  };
  const statusLabel = statusMap[inv.status] || inv.status;
  const bank = inv.payment_info || {};
  const formattedTotal = formatIdr_(inv.grand_total);
  const isPayable = inv.status === 'UNPAID' || inv.status === 'OVERDUE';
  const safeQrisUrl = sanitizeHttpUrl_(bank.qris_url, false);

  const plainBody =
    'Halo ' + sanitizeSingleLine_(project.client_name || 'Klien', 80) + ',\n\n' +
    'Pembaruan tagihan proyek ' + project.project_id + ':\n' +
    'No. Invoice : ' + inv.invoice_no + '\n' +
    'Judul       : ' + sanitizeSingleLine_(inv.title, 120) + '\n' +
    'Total       : ' + formattedTotal + '\n' +
    'Status      : ' + statusLabel + '\n' +
    (inv.due_date ? 'Jatuh Tempo : ' + inv.due_date + '\n' : '') +
    (isPayable && bank.bank ? 'Tujuan Bayar: ' + sanitizeSingleLine_(bank.bank, 40) + ' / ' + sanitizeSingleLine_(bank.account_no || '-', 40) + ' a.n. ' + sanitizeSingleLine_(bank.holder_name || '-', 60) + '\n' : '') +
    (inv.paid_at ? 'Tanggal Lunas: ' + inv.paid_at + ' WIB\n' : '') +
    (inv.admin_note ? 'Catatan     : ' + inv.admin_note + '\n' : '') +
    '\nTerima kasih,\n' + agency;

  const htmlBody =
    '<div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;border:1px solid #DFD4C8;border-radius:8px;overflow:hidden;">' +
      '<div style="background:#2A211C;color:#ffffff;padding:18px 22px;">' +
        '<div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#EFE7DC;">' + escapeHtml_(agency) + ' : Tagihan Proyek</div>' +
        '<h2 style="margin:6px 0 0;font-size:18px;">Invoice ' + escapeHtml_(inv.invoice_no) + ' : ' + escapeHtml_(statusLabel) + '</h2>' +
      '</div>' +
      '<div style="padding:20px 22px;background:#ffffff;color:#2A211C;font-size:14px;line-height:1.6;">' +
        '<table style="width:100%;border-collapse:collapse;margin-bottom:14px;">' +
          '<tr><td style="padding:5px 0;color:#66584E;width:150px;">No. Invoice</td><td><strong>' + escapeHtml_(inv.invoice_no) + '</strong></td></tr>' +
          '<tr><td style="padding:5px 0;color:#66584E;">Judul</td><td>' + escapeHtml_(inv.title) + '</td></tr>' +
          '<tr><td style="padding:5px 0;color:#66584E;">Total Tagihan</td><td><strong>' + escapeHtml_(formattedTotal) + '</strong></td></tr>' +
          '<tr><td style="padding:5px 0;color:#66584E;">Status</td><td><strong>' + escapeHtml_(statusLabel) + '</strong></td></tr>' +
          (inv.due_date ? '<tr><td style="padding:5px 0;color:#66584E;">Jatuh Tempo</td><td>' + escapeHtml_(inv.due_date) + '</td></tr>' : '') +
          (inv.paid_at ? '<tr><td style="padding:5px 0;color:#66584E;">Tanggal Lunas</td><td>' + escapeHtml_(inv.paid_at) + ' WIB</td></tr>' : '') +
          (inv.admin_note ? '<tr><td style="padding:5px 0;color:#66584E;">Catatan</td><td>' + escapeHtml_(inv.admin_note) + '</td></tr>' : '') +
        '</table>' +
        (isPayable && bank.bank
          ? '<div style="background:#FAF6F0;border:1px solid #948577;border-radius:6px;padding:12px 14px;font-size:13px;">' +
              '<strong>Informasi Transfer Pembayaran:</strong><br>' +
              'Bank: ' + escapeHtml_(bank.bank) + '<br>' +
              'No. Rekening: <strong>' + escapeHtml_(bank.account_no || '-') + '</strong><br>' +
              'Atas Nama: ' + escapeHtml_(bank.holder_name || '-') +
              (safeQrisUrl ? '<br>QRIS: <a href="' + escapeHtml_(safeQrisUrl) + '">' + escapeHtml_(safeQrisUrl) + '</a>' : '') +
            '</div>'
          : '') +
      '</div>' +
    '</div>';

  try {
    MailApp.sendEmail({
      to: project.client_email.trim(),
      subject: '[' + agency + '] Invoice ' + sanitizeSingleLine_(inv.invoice_no, 32) + ' (' + formattedTotal + ') : ' + statusLabel,
      body: plainBody,
      htmlBody: htmlBody
    });
    return 'SENT';
  } catch (err) {
    try { Logger.log('sendInvoiceReceipt error: ' + (err && err.message ? err.message : err)); } catch (e) {}
    return 'ERROR_SEND';
  }
}

/* Auth Admin Endpoints */

function handleGetAuthStatus_() {
  const props = PropertiesService.getScriptProperties();
  const settings = getSettingsMap_();
  const configured = Boolean(props.getProperty(PROP_KEYS.ADMIN_PASS_HASH));
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    admin_configured: configured,
    requires_setup_token: !configured,
    agency_name: sanitizeAgencyName_(settings.AGENCY_NAME),
    agency_tagline: sanitizeSingleLine_(settings.AGENCY_TAGLINE || 'Client Request & Project Delivery Portal', 120)
  };
}

function handleAdminSetupPassword_(body) {
  const prePassword = String((body && body.password) || '');
  if (prePassword.length > MAX_PASSWORD_CHARS) {
    return errOut_('VALIDATION', 'Password maksimal ' + MAX_PASSWORD_CHARS + ' karakter.');
  }
  return withScriptLock_(function () {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(PROP_KEYS.ADMIN_PASS_HASH)) {
      return errOut_('CONFLICT', 'Password pengembang sudah dikonfigurasi. Gunakan halaman login.');
    }
    const lockState = checkLockout_('lock_admin_setup');
    if (lockState.locked) {
      return errOut_('LOCKED', 'Terlalu banyak percobaan token setup gagal. Coba lagi dalam ' + Math.ceil(lockState.retry_after_sec / 60) + ' menit.', {
        locked: true,
        retry_after_sec: lockState.retry_after_sec
      });
    }
    const expectedSetupHash = String(props.getProperty(PROP_KEYS.ADMIN_SETUP_TOKEN_HASH) || '').trim();
    if (!expectedSetupHash) {
      return errOut_('VALIDATION', 'Token setup sekali pakai belum diterbitkan. Jalankan setupAgencyHubDatabase() atau resetAdminPassword() di Apps Script terlebih dahulu.');
    }
    const providedSetupToken = String((body && (body.setupToken || body.setup_token)) || '').trim();
    if (!providedSetupToken || !constantTimeEqual_(sha256Hex_(providedSetupToken), expectedSetupHash)) {
      const fail = recordAuthFailure_('lock_admin_setup');
      if (fail.locked) {
        return errOut_('LOCKED', 'Terlalu banyak percobaan token setup salah. Setup dikunci sementara.', {
          locked: true,
          retry_after_sec: fail.retry_after_sec
        });
      }
      return errOut_('VALIDATION', 'Token setup sekali pakai tidak valid. Sisa percobaan: ' + fail.remaining_attempts + '.', {
        setupTokenInvalid: true,
        remaining_attempts: fail.remaining_attempts
      });
    }

    const password = String(body.password || '');
    if (password.length < 10) {
      return errOut_('VALIDATION', 'Password minimal 10 karakter.');
    }
    if (/^(\d)\1+$/.test(password) || /^(password|qwerty|1234567890)/i.test(password)) {
      return errOut_('VALIDATION', 'Gunakan password yang lebih kuat dan tidak mudah ditebak.');
    }

    let setupAdminEmail = '';
    if (body.adminEmail !== undefined && String(body.adminEmail).trim()) {
      const parsedEmail = normalizeAdminEmailList_(body.adminEmail);
      if (!parsedEmail.ok) {
        return errOut_('VALIDATION', parsedEmail.error);
      }
      setupAdminEmail = parsedEmail.value;
    }

    clearAuthFailures_('lock_admin_setup');
    props.deleteProperty(PROP_KEYS.ADMIN_SETUP_TOKEN_HASH);
    const salt = generateRandomHex_(16);
    const hash = hashSecretIterative_(password, salt, HASH_ITERATIONS);
    props.setProperty(PROP_KEYS.ADMIN_PASS_SALT, salt);
    props.setProperty(PROP_KEYS.ADMIN_PASS_HASH, hash);
    props.setProperty(PROP_KEYS.ADMIN_PASS_ITERS, String(HASH_ITERATIONS));
    props.setProperty(PROP_KEYS.ADMIN_SETUP_DONE, 'TRUE');
    rotateAdminSessionEpoch_(props);

    const ss = getPortalSpreadsheet_();
    const settingsSheet = ensureSheet_(ss, PORTAL_SHEETS.SETTINGS, HEADERS_SETTINGS);
    let agencyName = sanitizeAgencyName_(getSettingsMap_().AGENCY_NAME);
    const setupUpdates = {};
    if (body.agencyName !== undefined && String(body.agencyName).trim()) {
      agencyName = sanitizeAgencyName_(body.agencyName);
      setupUpdates.AGENCY_NAME = agencyName;
    }
    if (setupAdminEmail) {
      setupUpdates.ADMIN_EMAIL = setupAdminEmail;
      setupUpdates.EMAIL_ENABLED = 'TRUE';
    }
    if (Object.keys(setupUpdates).length > 0) {
      setSettingValuesBatch_(settingsSheet, setupUpdates);
      SpreadsheetApp.flush();
    }

    const adminToken = issueAdminSession_();
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      adminToken: adminToken,
      expires_in: ADMIN_SESSION_TTL_SEC,
      agency_name: agencyName
    };
  });
}

function handleAdminLogin_(body) {
  const prePassword = String((body && body.password) || '');
  if (prePassword.length > MAX_PASSWORD_CHARS) {
    return errOut_('VALIDATION', 'Password maksimal ' + MAX_PASSWORD_CHARS + ' karakter.');
  }
  // Auth check under the script lock; the optional overview payload is built
  // AFTER the lock is released so a slow overview never blocks other writes.
  // includeOverview saves the frontend a second Apps Script round-trip
  // (measured ~3s each) between password submit and workspace paint.
  const loginRes = withScriptLock_(function () {
    const props = PropertiesService.getScriptProperties();
    const expectedHash = props.getProperty(PROP_KEYS.ADMIN_PASS_HASH);
    const salt = props.getProperty(PROP_KEYS.ADMIN_PASS_SALT);
    const iters = Number(props.getProperty(PROP_KEYS.ADMIN_PASS_ITERS)) || HASH_ITERATIONS;

    if (!expectedHash || !salt) {
      return errOut_('VALIDATION', 'Password pengembang belum diatur.', { admin_configured: false });
    }

    const lockState = checkLockout_('lock_admin');
    if (lockState.locked) {
      return errOut_('LOCKED', 'Terlalu banyak percobaan gagal. Coba lagi dalam ' + Math.ceil(lockState.retry_after_sec / 60) + ' menit.', {
        locked: true,
        retry_after_sec: lockState.retry_after_sec
      });
    }

    const password = String(body.password || '');
    const actualHash = hashSecretIterative_(password, salt, iters);
    if (!constantTimeEqual_(actualHash, expectedHash)) {
      const fail = recordAuthFailure_('lock_admin');
      if (fail.locked) {
        return errOut_('LOCKED', 'Terlalu banyak percobaan gagal. Akses dikunci selama 15 menit.', {
          locked: true,
          retry_after_sec: fail.retry_after_sec
        });
      }
      return errOut_('VALIDATION', 'Password pengembang tidak sesuai. Sisa percobaan: ' + fail.remaining_attempts + '.', {
        remaining_attempts: fail.remaining_attempts
      });
    }

    clearAuthFailures_('lock_admin');
    const adminToken = issueAdminSession_();
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      adminToken: adminToken,
      expires_in: ADMIN_SESSION_TTL_SEC
    };
  });
  if (loginRes && loginRes.ok && body.includeOverview) {
    try {
      const ov = handleAdminOverview_({ adminToken: loginRes.adminToken });
      if (ov && ov.ok) loginRes.overview = ov;
    } catch (e) { /* frontend falls back to adminGetOverview */ }
  }
  return loginRes;
}

function handleAdminLogout_(body) {
  const token = String(body.adminToken || '').trim();
  if (token) {
    CacheService.getScriptCache().remove('admin_sess_' + sha256Hex_(token));
  }
  return { ok: true, backend_version: BACKEND_VERSION };
}

function handleAdminChangePassword_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const preCur = String((body && body.currentPassword) || '');
  const preNext = String((body && body.newPassword) || '');
  if (preCur.length > MAX_PASSWORD_CHARS || preNext.length > MAX_PASSWORD_CHARS) {
    return errOut_('VALIDATION', 'Password maksimal ' + MAX_PASSWORD_CHARS + ' karakter.');
  }
  return withScriptLock_(function () {
    const props = PropertiesService.getScriptProperties();
    const expectedHash = props.getProperty(PROP_KEYS.ADMIN_PASS_HASH);
    const salt = props.getProperty(PROP_KEYS.ADMIN_PASS_SALT);
    const iters = Number(props.getProperty(PROP_KEYS.ADMIN_PASS_ITERS)) || HASH_ITERATIONS;
    if (!expectedHash || !salt) {
      return errOut_('VALIDATION', 'Password pengembang belum dikonfigurasi.');
    }

    const current = String(body.currentPassword || '');
    const next = String(body.newPassword || '');
    if (!constantTimeEqual_(hashSecretIterative_(current, salt, iters), expectedHash)) {
      return errOut_('VALIDATION', 'Password saat ini tidak sesuai.');
    }
    if (next.length < 10) {
      return errOut_('VALIDATION', 'Password baru minimal 10 karakter.');
    }
    if (/^(\d)\1+$/.test(next) || /^(password|qwerty|1234567890)/i.test(next)) {
      return errOut_('VALIDATION', 'Gunakan password baru yang lebih kuat.');
    }

    const newSalt = generateRandomHex_(16);
    const newHash = hashSecretIterative_(next, newSalt, HASH_ITERATIONS);
    props.setProperty(PROP_KEYS.ADMIN_PASS_SALT, newSalt);
    props.setProperty(PROP_KEYS.ADMIN_PASS_HASH, newHash);
    props.setProperty(PROP_KEYS.ADMIN_PASS_ITERS, String(HASH_ITERATIONS));
    rotateAdminSessionEpoch_(props);

    CacheService.getScriptCache().remove('admin_sess_' + sha256Hex_(String(body.adminToken || '').trim()));
    const freshToken = issueAdminSession_();
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      adminToken: freshToken,
      expires_in: ADMIN_SESSION_TTL_SEC
    };
  });
}

/* Stage 0 Intake Endpoints */

function isPasscodeActive_() {
  return Boolean(PropertiesService.getScriptProperties().getProperty(PROP_KEYS.PASSCODE_HASH));
}

function handleVerifyRequestPasscode_(body) {
  const preProvided = String((body && body.passcode) || '').trim();
  if (preProvided.length > MAX_PASSCODE_CHARS) {
    return errOut_('VALIDATION', 'Kode akses maksimal ' + MAX_PASSCODE_CHARS + ' karakter.');
  }
  return withScriptLock_(function () {
    const settings = getSettingsMap_();
    if (!asBool_(settings.PUBLIC_REQUEST_ENABLED, true)) {
      return errOut_('VALIDATION', 'Formulir permintaan proyek umum sedang dinonaktifkan.');
    }
    const props = PropertiesService.getScriptProperties();
    const expectedHash = props.getProperty(PROP_KEYS.PASSCODE_HASH);
    const salt = props.getProperty(PROP_KEYS.PASSCODE_SALT);
    const iters = Number(props.getProperty(PROP_KEYS.PASSCODE_ITERS)) || HASH_ITERATIONS;
    if (!expectedHash || !salt) {
      return errOut_('VALIDATION', 'Kode akses formulir belum diaktifkan.');
    }

    const lockState = checkLockout_('lock_passcode');
    if (lockState.locked) {
      return errOut_('LOCKED', 'Terlalu banyak percobaan kode akses. Coba lagi dalam ' + Math.ceil(lockState.retry_after_sec / 60) + ' menit.', {
        locked: true,
        retry_after_sec: lockState.retry_after_sec
      });
    }

    const provided = preProvided;
    const actualHash = hashSecretIterative_(provided, salt, iters);
    if (!constantTimeEqual_(actualHash, expectedHash)) {
      const fail = recordAuthFailure_('lock_passcode');
      if (fail.locked) {
        return errOut_('LOCKED', 'Terlalu banyak percobaan salah. Akses dikunci selama 15 menit.', {
          locked: true,
          retry_after_sec: fail.retry_after_sec
        });
      }
      return errOut_('VALIDATION', 'Kode akses formulir tidak sesuai. Sisa percobaan: ' + fail.remaining_attempts + '.', {
        remaining_attempts: fail.remaining_attempts
      });
    }

    clearAuthFailures_('lock_passcode');
    const intakeToken = generateRandomHex_(24);
    const passVer = sha256Hex_(expectedHash).slice(0, 16);
    CacheService.getScriptCache().put('int_sess_' + sha256Hex_(intakeToken), JSON.stringify({
      created_at_ms: Date.now(),
      passcode_ver: passVer
    }), INTAKE_SESSION_TTL_SEC);
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      intakeToken: intakeToken,
      expires_in: INTAKE_SESSION_TTL_SEC
    };
  });
}

function handleGetRequestConfig_(body) {
  const settings = getSettingsMap_();
  const enabled = asBool_(settings.PUBLIC_REQUEST_ENABLED, true);
  const passcodeRequired = isPasscodeActive_();
  const inviteToken = String((body && (body.inviteToken || body.invite)) || '').trim();
  const intakeToken = String((body && body.intakeToken) || '').trim();
  const agencyName = sanitizeAgencyName_(settings.AGENCY_NAME);
  const agencyTagline = sanitizeSingleLine_(settings.AGENCY_TAGLINE || 'Client Request & Project Delivery Portal', 120);
  const maxUploadMb = getClampedMaxUploadMb_(settings);

  if (inviteToken) {
    const invite = findInviteByToken_(inviteToken);
    if (!invite || invite.status === 'EXPIRED') {
      return errOut_('INVITE_INVALID', 'Link undangan permintaan proyek tidak ditemukan atau sudah kedaluwarsa.', { inviteInvalid: true });
    }
    if (invite.status !== 'OPEN') {
      return errOut_('INVITE_INVALID', 'Link undangan ini sudah pernah digunakan.', { inviteInvalid: true, inviteUsed: true });
    }
    let inviteSessionToken = String((body && body.inviteSessionToken) || '').trim();
    if (invite.has_invite_pin) {
      const sessOk = verifyInviteSession_(inviteSessionToken, invite);
      if (!sessOk) {
        const pinCheck = withScriptLock_(function () {
          return verifyInvitePinWithLockoutInLock_(invite, body && (body.invitePin || body.pin));
        });
        if (!pinCheck.ok) {
          if (pinCheck.locked) {
            return errOut_('LOCKED', 'Terlalu banyak percobaan PIN undangan gagal. Coba lagi dalam ' + Math.ceil(pinCheck.retry_after_sec / 60) + ' menit.', {
              locked: true,
              requires_invite_pin: true,
              retry_after_sec: pinCheck.retry_after_sec
            });
          }
          return {
            ok: true,
            backend_version: BACKEND_VERSION,
            agency_name: agencyName,
            agency_tagline: agencyTagline,
            agency_whatsapp: '',
            public_request_enabled: enabled,
            requires_passcode: false,
            requires_invite_pin: true,
            invite_pin_verified: false,
            pinInvalid: Boolean(pinCheck.pinInvalid),
            remaining_attempts: pinCheck.remaining_attempts,
            max_upload_mb: maxUploadMb,
            client_numbers: getClientNumbers_(settings),
            blueprints: [],
            invite: null
          };
        }
      }
    }
    if (!inviteSessionToken || !verifyInviteSession_(inviteSessionToken, invite)) {
      inviteSessionToken = issueInviteSession_(invite);
    }
    const blueprints = getAllBlueprints_()
      .filter(function (bp) {
        return blueprintVisibility_(bp) !== 'internal' ||
          normalizeBlueprintId_(bp.blueprint_id) === normalizeBlueprintId_(invite.preset_blueprint_id);
      })
      .map(function (bp) {
      return {
        blueprint_id: bp.blueprint_id,
        name: bp.name,
        category: bp.category,
        default_price: bp.default_price,
        default_dp_percent: bp.default_dp_percent,
        default_timeline: bp.default_timeline,
        custom_journey: publicJourney_(bp)
      };
    });
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      agency_name: agencyName,
      agency_tagline: agencyTagline,
      agency_email: resolvePrimaryStudioEmail_(settings),
      agency_whatsapp: '',
      public_request_enabled: enabled,
      requires_passcode: false,
      passcode_verified: true,
      requires_invite_pin: Boolean(invite.has_invite_pin),
      invite_pin_verified: true,
      inviteSessionToken: inviteSessionToken,
      max_upload_mb: maxUploadMb,
            client_numbers: getClientNumbers_(settings),
      blueprints: blueprints,
      invite: {
        invite_code: invite.invite_code,
        invite_token: invite.invite_token,
        prospect_name: invite.prospect_name,
        prospect_email: invite.prospect_email,
        prospect_wa: invite.prospect_wa,
        preset_blueprint_id: invite.preset_blueprint_id,
        custom_note: invite.custom_note,
        status: invite.status
      }
    };
  }

  if (!enabled) {
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      agency_name: agencyName,
      agency_tagline: agencyTagline,
      agency_email: '',
      agency_whatsapp: '',
      public_request_enabled: false,
      requires_passcode: false,
      passcode_verified: false,
      max_upload_mb: maxUploadMb,
            client_numbers: getClientNumbers_(settings),
      blueprints: [],
      invite: null
    };
  }

  const passcodeValid = !passcodeRequired || verifyIntakeToken_(intakeToken);
  if (!passcodeValid) {
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      agency_name: agencyName,
      agency_tagline: agencyTagline,
      agency_email: '',
      agency_whatsapp: '',
      public_request_enabled: true,
      requires_passcode: true,
      passcode_verified: false,
      authExpired: Boolean(intakeToken),
      max_upload_mb: maxUploadMb,
            client_numbers: getClientNumbers_(settings),
      blueprints: [],
      invite: null
    };
  }

  const blueprints = getAllBlueprints_()
    .filter(function (bp) { return blueprintVisibility_(bp) !== 'internal'; })
    .map(function (bp) {
    return {
      blueprint_id: bp.blueprint_id,
      name: bp.name,
      category: bp.category,
      default_price: bp.default_price,
      default_dp_percent: bp.default_dp_percent,
      default_timeline: bp.default_timeline,
      custom_journey: publicJourney_(bp)
    };
  });
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    agency_name: agencyName,
    agency_tagline: agencyTagline,
    document_about_id: resolveDocumentAbout_(settings).id,
    document_about_en: resolveDocumentAbout_(settings).en,
    document_number_prefix: resolveDocumentSettings_(settings).document_number_prefix,
    payment_safety_id: resolveDocumentSettings_(settings).payment_safety_id,
    payment_safety_en: resolveDocumentSettings_(settings).payment_safety_en,
    agency_email: resolvePrimaryStudioEmail_(settings),
    agency_whatsapp: '',
    public_request_enabled: true,
    requires_passcode: passcodeRequired,
    passcode_verified: true,
    max_upload_mb: maxUploadMb,
            client_numbers: getClientNumbers_(settings),
    blueprints: blueprints,
    invite: null
  };
}

function verifyRequestAttachmentCaller_(body, settings) {
  const inviteToken = String((body && (body.inviteToken || body.invite_token)) || '').trim();
  const intakeToken = String((body && body.intakeToken) || '').trim();
  const enabled = asBool_(settings.PUBLIC_REQUEST_ENABLED, true);
  const passcodeRequired = isPasscodeActive_();
  let invite = null;
  if (inviteToken) {
    invite = findInviteByToken_(inviteToken);
    if (!invite || invite.status !== 'OPEN') {
      return { ok: false, err: errOut_('INVITE_INVALID', 'Kode undangan tidak valid, sudah digunakan, atau kedaluwarsa.', { inviteInvalid: true }) };
    }
    if (invite.has_invite_pin) {
      const invSessOk = verifyInviteSession_(body && body.inviteSessionToken, invite);
      if (!invSessOk) {
        const pinArg = String((body && (body.invitePin || body.pin)) || '').trim();
        if (!pinArg) {
          return { ok: false, err: errOut_('AUTH_EXPIRED', 'PIN undangan belum terverifikasi.', { authExpired: true, requires_invite_pin: true }) };
        }
        const pinCheck = withScriptLock_(function () {
          return verifyInvitePinWithLockoutInLock_(invite, pinArg);
        });
        if (!pinCheck.ok) {
          if (pinCheck.locked) {
            return {
              ok: false,
              err: errOut_('LOCKED', 'Terlalu banyak percobaan PIN undangan gagal. Coba lagi dalam ' + Math.ceil(pinCheck.retry_after_sec / 60) + ' menit.', {
                locked: true,
                requires_invite_pin: true,
                retry_after_sec: pinCheck.retry_after_sec
              })
            };
          }
          return {
            ok: false,
            err: errOut_('AUTH_EXPIRED', 'PIN undangan tidak sesuai.', {
              authExpired: true,
              requires_invite_pin: true,
              pinInvalid: true,
              remaining_attempts: pinCheck.remaining_attempts
            })
          };
        }
      }
    }
  } else {
    if (!enabled) {
      return { ok: false, err: errOut_('VALIDATION', 'Formulir permintaan proyek umum sedang dinonaktifkan.') };
    }
    if (passcodeRequired && !verifyIntakeToken_(intakeToken)) {
      return { ok: false, err: errOut_('AUTH_EXPIRED', 'Sesi kode akses telah berakhir. Verifikasi kode akses ulang.', { authExpired: true, requiresPasscode: true }) };
    }
  }
  let ownerKey = '';
  let uploadOwnerToken = '';
  if (invite) {
    ownerKey = 'INV:' + invite.invite_code;
  } else if (intakeToken) {
    ownerKey = 'PUB:' + sha256Hex_(intakeToken).slice(0, 16);
  } else {
    uploadOwnerToken = String((body && (body.uploadOwnerToken || body.upload_owner_token)) || '').trim();
    if (uploadOwnerToken) {
      ownerKey = 'PUBTOK:' + sha256Hex_(uploadOwnerToken).slice(0, 24);
    }
  }
  return { ok: true, invite: invite, ownerKey: ownerKey, uploadOwnerToken: uploadOwnerToken };
}

function checkStage0UploadThrottle_(ownerKey, isInvited) {
  const cache = CacheService.getScriptCache();
  const now = Date.now();
  if (!isInvited) {
    const gRec = parseJsonSafe_(cache.get('throttle_att_global'), null);
    if (gRec && (now - gRec.window_start_ms) < 10 * 60 * 1000 && gRec.count >= UPLOAD_RATE_GLOBAL_MAX) {
      return 'Terlalu banyak unggahan lampiran sementara. Silakan tunggu beberapa menit.';
    }
  }
  if (ownerKey) {
    const oKey = 'throttle_att_owner_' + sha256Hex_(ownerKey).slice(0, 24);
    const oRec = parseJsonSafe_(cache.get(oKey), null);
    if (oRec && (now - oRec.window_start_ms) < 60 * 60 * 1000 && oRec.count >= UPLOAD_RATE_OWNER_MAX) {
      return 'Jumlah unggahan lampiran pada sesi ini sudah mencapai batas (' + UPLOAD_RATE_OWNER_MAX + ' berkas).';
    }
  }
  return '';
}

function recordStage0UploadThrottle_(ownerKey, isInvited) {
  const cache = CacheService.getScriptCache();
  const now = Date.now();
  if (!isInvited) {
    let gRec = parseJsonSafe_(cache.get('throttle_att_global'), null);
    if (!gRec || (now - gRec.window_start_ms) >= 10 * 60 * 1000) {
      gRec = { window_start_ms: now, count: 0 };
    }
    gRec.count += 1;
    cache.put('throttle_att_global', JSON.stringify(gRec), 600);
  }
  if (ownerKey) {
    const oKey = 'throttle_att_owner_' + sha256Hex_(ownerKey).slice(0, 24);
    let oRec = parseJsonSafe_(cache.get(oKey), null);
    if (!oRec || (now - oRec.window_start_ms) >= 60 * 60 * 1000) {
      oRec = { window_start_ms: now, count: 0 };
    }
    oRec.count += 1;
    cache.put(oKey, JSON.stringify(oRec), 3600);
  }
}

function handleUploadRequestAttachment_(body) {
  const settings = getSettingsMap_();
  const auth = verifyRequestAttachmentCaller_(body, settings);
  if (!auth.ok) return auth.err;
  const invite = auth.invite;
  const preThrottleKey = auth.ownerKey || ('OPEN:' + sanitizeSingleLine_(body.clientName || body.clientEmail || 'anon', 64));
  const uploadThrottleErr = checkStage0UploadThrottle_(preThrottleKey, Boolean(invite));
  if (uploadThrottleErr) {
    return errOut_('RATE_LIMITED', uploadThrottleErr);
  }
  const maxMb = getClampedMaxUploadMb_(settings);

  let mimeType = String(body.mimeType || body.mime_type || '').trim().toLowerCase();
  const rawBase64 = String(body.base64Data || body.base64_data || '').trim();
  const dataPrefix = rawBase64.match(/^data:([^;]+);base64,/i);
  if (dataPrefix && !mimeType) mimeType = dataPrefix[1].toLowerCase();
  mimeType = inferUploadMime_(mimeType, body.fileName || body.file_name || '');

  if (!isAllowedUploadFile_(mimeType, body.fileName || body.file_name || '')) {
    return errOut_('VALIDATION', 'Format file tidak diizinkan. Unggah gambar, PDF, video, audio, atau dokumen kerja (maks. ' + maxMb + ' MB).');
  }

  if (!rawBase64) return errOut_('VALIDATION', 'Data file kosong.');
  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!cleanBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    return errOut_('VALIDATION', 'Format Base64 lampiran tidak valid.');
  }

  const maxBytes = maxMb * 1024 * 1024;
  if (Math.ceil(cleanBase64.length * 3 / 4) > maxBytes + 4) {
    return errOut_('VALIDATION', 'Ukuran file melebihi batas ' + maxMb + ' MB.');
  }

  let decodedBytes;
  try {
    decodedBytes = Utilities.base64Decode(cleanBase64);
  } catch (e) {
    return errOut_('VALIDATION', 'Gagal membaca data file Base64.');
  }
  if (decodedBytes.length > maxBytes) {
    return errOut_('VALIDATION', 'Ukuran file melebihi batas ' + maxMb + ' MB.');
  }
  if (!verifyMagicBytes_(decodedBytes, mimeType)) {
    return errOut_('VALIDATION', 'Isi file tidak cocok dengan format ' + mimeType + '.');
  }

  const folderLabel = invite
    ? ('INV_' + invite.invite_code)
    : ('PUB_' + sanitizeFolderLabel_(body.clientName || 'Lead') + '_' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd'));
  const fileName = sanitizeFileName_(body.fileName || 'referensi', mimeType);

  let folder;
  let saved;
  try {
    folder = getOrCreateRequestDriveFolder_(settings, folderLabel);
    saved = saveBase64FileToDrive_(folder, cleanBase64, mimeType, fileName, decodedBytes);
  } catch (err) {
    return errOut_('INTERNAL', 'Gagal menyimpan lampiran ke Drive. Silakan coba lagi.');
  }

  const uploadedAt = nowWib_();
  let finalOwnerKey = auth.ownerKey;
  let outOwnerTok = auth.uploadOwnerToken || '';
  if (!finalOwnerKey) {
    outOwnerTok = generateRandomHex_(16);
    finalOwnerKey = 'PUBTOK:' + sha256Hex_(outOwnerTok).slice(0, 24);
  }
  CacheService.getScriptCache().put('req_att_' + saved.fileId, JSON.stringify({
    file_name: fileName,
    mime_type: mimeType,
    drive_file_id: saved.fileId,
    drive_folder_id: folder.getId(),
    file_url: saved.fileUrl,
    view_url: saved.viewUrl,
    owner_key: finalOwnerKey,
    uploaded_at: uploadedAt
  }), INTAKE_SESSION_TTL_SEC);
  recordStage0UploadThrottle_(preThrottleKey, Boolean(invite));

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    file_name: fileName,
    mime_type: mimeType,
    drive_file_id: saved.fileId,
    uploaded_at: uploadedAt,
    upload_owner_token: outOwnerTok
  };
}

function handleUpdateRequestAttachment_(body) {
  const settings = getSettingsMap_();
  const auth = verifyRequestAttachmentCaller_(body, settings);
  if (!auth.ok) return auth.err;

  const driveFileId = String(body.driveFileId || body.drive_file_id || '').trim();
  const rawName = sanitizeSingleLine_(body.fileName || body.file_name || '', 120);
  if (!driveFileId || !rawName) {
    return errOut_('VALIDATION', 'ID file dan nama lampiran wajib diisi.');
  }

  const cache = CacheService.getScriptCache();
  const cacheKey = 'req_att_' + driveFileId;
  const rec = parseJsonSafe_(cache.get(cacheKey), null);
  if (!rec || !rec.drive_file_id) {
    return errOut_('NOT_FOUND', 'Lampiran tidak ditemukan atau sesi unggahan sudah berakhir.');
  }
  if (rec.owner_key && (!auth.ownerKey || !constantTimeEqual_(rec.owner_key, auth.ownerKey))) {
    return errOut_('FORBIDDEN', 'Lampiran bukan milik sesi permintaan ini.');
  }

  const cleanName = sanitizeFileName_(rawName, rec.mime_type || '');
  try {
    DriveApp.getFileById(driveFileId).setName(cleanName);
  } catch (e) {
    // Best effort rename on Drive
  }
  rec.file_name = cleanName;
  cache.put(cacheKey, JSON.stringify(rec), INTAKE_SESSION_TTL_SEC);

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    drive_file_id: driveFileId,
    file_name: cleanName,
    mime_type: rec.mime_type || '',
    uploaded_at: rec.uploaded_at || ''
  };
}

function handleDeleteRequestAttachment_(body) {
  const settings = getSettingsMap_();
  const auth = verifyRequestAttachmentCaller_(body, settings);
  if (!auth.ok) return auth.err;

  const driveFileId = String(body.driveFileId || body.drive_file_id || '').trim();
  if (!driveFileId) {
    return errOut_('VALIDATION', 'ID file lampiran wajib diisi.');
  }

  const cache = CacheService.getScriptCache();
  const cacheKey = 'req_att_' + driveFileId;
  const rec = parseJsonSafe_(cache.get(cacheKey), null);
  if (!rec || !rec.drive_file_id) {
    return errOut_('NOT_FOUND', 'Lampiran tidak ditemukan atau sesi unggahan sudah berakhir.');
  }
  if (rec.owner_key && (!auth.ownerKey || !constantTimeEqual_(rec.owner_key, auth.ownerKey))) {
    return errOut_('FORBIDDEN', 'Lampiran bukan milik sesi permintaan ini.');
  }

  try {
    DriveApp.getFileById(driveFileId).setTrashed(true);
  } catch (e) {
    // Best effort trash on Drive
  }
  cache.remove(cacheKey);

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    deleted_drive_file_id: driveFileId
  };
}

function checkStage0Throttle_(email) {
  const cache = CacheService.getScriptCache();
  const now = Date.now();
  const gRec = parseJsonSafe_(cache.get('throttle_req_global'), null);
  if (gRec && (now - gRec.window_start_ms) < 10 * 60 * 1000 && gRec.count >= 10) {
    return 'Sistem sedang menerima banyak permintaan. Silakan coba kembali beberapa menit lagi.';
  }
  if (email) {
    const eKey = 'throttle_req_email_' + sha256Hex_(email.toLowerCase()).slice(0, 24);
    const eRec = parseJsonSafe_(cache.get(eKey), null);
    if (eRec && (now - eRec.window_start_ms) < 60 * 60 * 1000 && eRec.count >= 3) {
      return 'Terlalu banyak permintaan dari email ini dalam satu jam terakhir.';
    }
  }
  return '';
}

function recordStage0Throttle_(email) {
  const cache = CacheService.getScriptCache();
  const now = Date.now();
  let gRec = parseJsonSafe_(cache.get('throttle_req_global'), null);
  if (!gRec || (now - gRec.window_start_ms) >= 10 * 60 * 1000) {
    gRec = { count: 0, window_start_ms: now };
  }
  gRec.count += 1;
  cache.put('throttle_req_global', JSON.stringify(gRec), 600);

  if (email) {
    const eKey = 'throttle_req_email_' + sha256Hex_(email.toLowerCase()).slice(0, 24);
    let eRec = parseJsonSafe_(cache.get(eKey), null);
    if (!eRec || (now - eRec.window_start_ms) >= 60 * 60 * 1000) {
      eRec = { count: 0, window_start_ms: now };
    }
    eRec.count += 1;
    cache.put(eKey, JSON.stringify(eRec), 3600);
  }
}

function handleSubmitProjectRequest_(body) {
  const settings = getSettingsMap_();
  const inviteToken = String(body.inviteToken || body.invite_token || '').trim();
  const intakeToken = String(body.intakeToken || '').trim();
  const enabled = asBool_(settings.PUBLIC_REQUEST_ENABLED, true);
  const passcodeRequired = isPasscodeActive_();

  const clientName = sanitizeSingleLine_(body.clientName || body.client_name || '', 120);
  const clientWa = sanitizeSingleLine_(body.clientWa || body.client_wa || '', 40);
  const clientEmail = sanitizeSingleLine_(body.clientEmail || body.client_email || '', 120);
  if (!clientName || !clientWa) {
    return errOut_('VALIDATION', 'Nama PIC dan nomor WhatsApp aktif wajib diisi.');
  }
  // Email wajib divalidasi di dalam lock setelah gerbang undangan/
  // passcode, agar error auth (undangan terpakai, sesi berakhir) tetap
  // dilaporkan apa adanya dan tidak tertutup error validasi.
  if (body.payload !== undefined && body.payload !== null && (typeof body.payload !== 'object' || Array.isArray(body.payload))) {
    return errOut_('VALIDATION', 'Format payload permintaan tidak valid.');
  }

  const companyName = sanitizeSingleLine_(body.companyName || body.company_name || '', 120);
  const blueprintId = normalizeBlueprintId_(body.blueprintId || body.blueprint_id || '') || 'COMPANY_PROFILE';
  const bp = findBlueprintById_(blueprintId);
  const projectType = sanitizeSingleLine_(body.projectType || body.project_type || (bp && bp.category) || 'Website', 80);
  const budgetRange = sanitizeSingleLine_(body.budgetRange || body.budget_range || '', 80);
  const targetDeadline = sanitizeSingleLine_(body.targetDeadline || body.target_deadline || '', 80);
  const briefSummary = String(body.briefSummary || body.brief_summary || '').trim().slice(0, 12000);
  const payloadJson = JSON.stringify(body.payload || {});
  const sizeErr = assertCellSizeLimit_(payloadJson, 'detail brief');
  if (sizeErr) return errOut_('VALIDATION', sizeErr);

  const lockOutcome = withScriptLock_(function () {
    let invite = null;
    if (inviteToken) {
      invite = findInviteByToken_(inviteToken);
      if (!invite || invite.status === 'EXPIRED') {
        return errOut_('INVITE_INVALID', 'Kode undangan tidak valid atau sudah kedaluwarsa.', { inviteInvalid: true });
      }
      if (invite.status !== 'OPEN') {
        return errOut_('INVITE_INVALID', 'Link undangan ini sudah pernah digunakan.', { inviteInvalid: true, inviteUsed: true });
      }
      if (invite.has_invite_pin) {
        const invSessOk = verifyInviteSession_(body.inviteSessionToken, invite);
        if (!invSessOk) {
          const pinArg = String(body.invitePin || body.pin || '').trim();
          if (!pinArg) {
            return errOut_('AUTH_EXPIRED', 'PIN undangan belum terverifikasi.', { authExpired: true, requires_invite_pin: true });
          }
          const pinCheck = verifyInvitePinWithLockoutInLock_(invite, pinArg);
          if (!pinCheck.ok) {
            if (pinCheck.locked) {
              return errOut_('LOCKED', 'Terlalu banyak percobaan PIN undangan gagal. Coba lagi dalam ' + Math.ceil(pinCheck.retry_after_sec / 60) + ' menit.', {
                locked: true,
                requires_invite_pin: true,
                retry_after_sec: pinCheck.retry_after_sec
              });
            }
            return errOut_('AUTH_EXPIRED', 'PIN undangan tidak sesuai.', {
              authExpired: true,
              requires_invite_pin: true,
              pinInvalid: true,
              remaining_attempts: pinCheck.remaining_attempts
            });
          }
        }
      }
    } else {
      const throttleErr = checkStage0Throttle_(clientEmail);
      if (throttleErr) {
        return errOut_('RATE_LIMITED', throttleErr);
      }
      if (!enabled) return errOut_('VALIDATION', 'Formulir permintaan proyek umum sedang dinonaktifkan.');
      if (passcodeRequired && !verifyIntakeToken_(intakeToken)) {
        return errOut_('AUTH_EXPIRED', 'Sesi kode akses tidak valid atau berakhir.', { authExpired: true, requiresPasscode: true });
      }
    }

    // Email wajib: salinan tiket + timeline langkah berikutnya dikirim
    // ke alamat ini, dan jadi jalur resmi proposal/invoice. Berlaku
    // untuk form publik maupun tautan undangan (handler yang sama).
    if (!clientEmail) {
      return errOut_('VALIDATION', 'Alamat email aktif wajib diisi agar salinan tiket dan proposal dapat dikirim.');
    }
    if (!isValidEmail_(clientEmail)) {
      return errOut_('VALIDATION', 'Format alamat email tidak valid.');
    }
    if (!briefSummary) return errOut_('VALIDATION', 'Ceritakan kebutuhan proyek secara singkat.');
    const requestedBpId = normalizeBlueprintId_(body.blueprintId || body.blueprint_id || (invite && invite.preset_blueprint_id) || '');
    if (!requestedBpId || !blueprintExists_(requestedBpId)) return errOut_('VALIDATION', 'Jenis layanan tidak dikenali. Pilih layanan yang tersedia.');
    const requestedBp = findBlueprintById_(requestedBpId);
    if (blueprintVisibility_(requestedBp) === 'internal' &&
        !(invite && normalizeBlueprintId_(invite.preset_blueprint_id) === requestedBpId)) {
      return errOut_('VALIDATION', 'Jenis layanan tidak dikenali. Pilih layanan yang tersedia.');
    }
    if (requestedBpId === 'CUSTOM_BLANK' && !sanitizeSingleLine_(body.customServiceName || body.custom_service_name || (body.payload && body.payload.custom_service_name) || '', 120)) {
      return errOut_('VALIDATION', 'Tulis nama kebutuhan khusus Anda.');
    }

    const baseOwnerKey = invite
      ? ('INV:' + invite.invite_code)
      : (intakeToken ? ('PUB:' + sha256Hex_(intakeToken).slice(0, 16)) : '');
    const cache = CacheService.getScriptCache();
    const rawAtts = Array.isArray(body.attachments) ? body.attachments.slice(0, 10) : [];
    const verifiedAtts = [];
    let resolvedFolderId = '';
    for (let i = 0; i < rawAtts.length; i++) {
      const a = rawAtts[i] || {};
      const fid = sanitizeSingleLine_(a.drive_file_id || '', 128);
      if (fid) {
        const meta = parseJsonSafe_(cache.get('req_att_' + fid), null);
        const pubTok = String(a.upload_owner_token || a.uploadOwnerToken || body.uploadOwnerToken || '').trim();
        const effOwnerKey = baseOwnerKey || (pubTok ? ('PUBTOK:' + sha256Hex_(pubTok).slice(0, 24)) : '');
        if (meta && (!meta.owner_key || (effOwnerKey && constantTimeEqual_(meta.owner_key, effOwnerKey)))) {
          if (!resolvedFolderId && meta.drive_folder_id) resolvedFolderId = meta.drive_folder_id;
          verifiedAtts.push({
            file_name: meta.file_name,
            mime_type: meta.mime_type,
            drive_file_id: meta.drive_file_id,
            file_url: meta.file_url,
            view_url: meta.view_url,
            uploaded_at: meta.uploaded_at
          });
        }
      }
    }
    const attsJson = JSON.stringify(verifiedAtts);
    const attSizeErr = assertCellSizeLimit_(attsJson, 'daftar lampiran');
    if (attSizeErr) return errOut_('VALIDATION', attSizeErr);

    const ss = getPortalSpreadsheet_();
    const leadSheet = ensureSheet_(ss, PORTAL_SHEETS.LEADS, HEADERS_LEADS);
    const lCol = getHeaderColMap_(leadSheet, HEADERS_LEADS);
    const requestId = nextMonthlySeqId_(leadSheet, colIdx_(lCol, 'request_id', COL_AH_LEADS.REQUEST_ID), 'REQ');
    const now = nowWib_();
    const usedBpId = normalizeBlueprintId_(body.blueprintId || body.blueprint_id || (invite && invite.preset_blueprint_id) || 'COMPANY_PROFILE') || 'COMPANY_PROFILE';
    // Snapshot journey dari server (bukan kiriman klien) supaya detail
    // lead developer jujur walau template diubah sesudah lead masuk.
    const trustedPayload = Object.assign({}, (body.payload && typeof body.payload === 'object') ? body.payload : {});
    const usedJourney = publicJourney_(findBlueprintById_(usedBpId));
    if (usedJourney) trustedPayload.custom_journey = usedJourney;
    else delete trustedPayload.custom_journey;
    const trustedPayloadJson = JSON.stringify(trustedPayload);

    const rowValues = buildMappedRow_(leadSheet, HEADERS_LEADS, lCol, {
      request_id: requestId,
      invite_code: invite ? invite.invite_code : '',
      client_name: sanitizeSheetCell_(clientName),
      company_name: sanitizeSheetCell_(companyName),
      client_email: sanitizeSheetCell_(clientEmail),
      client_wa: sanitizeSheetCell_(clientWa),
      project_type: sanitizeSheetCell_(projectType),
      blueprint_id: usedBpId,
      budget_range: sanitizeSheetCell_(budgetRange),
      target_deadline: sanitizeSheetCell_(targetDeadline),
      brief_summary: sanitizeSheetCell_(briefSummary),
      payload_json: trustedPayloadJson,
      attachments_json: attsJson,
      drive_folder_id: resolvedFolderId,
      status: 'NEW',
      converted_project_id: '',
      created_at: now
    });
    leadSheet.appendRow(rowValues);
    const leadRowNum = leadSheet.getLastRow();

    if (invite && invite.rowIndex) {
      const invSheet = ensureSheet_(ss, PORTAL_SHEETS.INVITES, HEADERS_INVITES);
      const invCol = getHeaderColMap_(invSheet, HEADERS_INVITES);
      invSheet.getRange(invite.rowIndex, colIdx_(invCol, 'status', COL_AH_INVITES.STATUS) + 1).setValue('USED');
      invSheet.getRange(invite.rowIndex, colIdx_(invCol, 'used_at', COL_AH_INVITES.USED_AT) + 1).setValue(now);
    }

    if (!invite) {
      recordStage0Throttle_(clientEmail);
    }
    SpreadsheetApp.flush();
    for (let j = 0; j < verifiedAtts.length; j++) {
      if (verifiedAtts[j] && verifiedAtts[j].drive_file_id) {
        cache.remove('req_att_' + verifiedAtts[j].drive_file_id);
      }
    }
    return {
      ok: true,
      request_id: requestId,
      lead_row_num: leadRowNum,
      blueprint_id: usedBpId,
      cached_folder_id: resolvedFolderId,
      verified_atts: verifiedAtts,
      created_at: now
    };
  });

  if (!lockOutcome.ok) return lockOutcome;

  // Create Drive folder if none was created during upload, outside ScriptLock
  if (!lockOutcome.cached_folder_id) {
    try {
      const reqFolder = getOrCreateRequestDriveFolder_(settings, lockOutcome.request_id + '_' + (companyName || clientName));
      const createdId = reqFolder.getId();
      if (createdId) {
        withScriptLock_(function () {
          const ss = getPortalSpreadsheet_();
          const leadSheet = ss.getSheetByName(PORTAL_SHEETS.LEADS);
          if (leadSheet && leadSheet.getLastRow() > 1) {
            const lCol = getHeaderColMap_(leadSheet, HEADERS_LEADS);
            const idIdx = colIdx_(lCol, 'request_id', COL_AH_LEADS.REQUEST_ID);
            const rows = leadSheet.getDataRange().getValues();
            for (let r = rows.length - 1; r >= 1; r--) {
              if (asString_(rows[r][idIdx]).trim().toUpperCase() === lockOutcome.request_id) {
                leadSheet.getRange(r + 1, colIdx_(lCol, 'drive_folder_id', COL_AH_LEADS.DRIVE_FOLDER_ID) + 1).setValue(createdId);
                SpreadsheetApp.flush();
                break;
              }
            }
          }
        });
      }
    } catch (e) {
      // Keep empty drive_folder_id if Drive unavailable
    }
  }

  const verifiedAtts = lockOutcome.verified_atts || [];

  const leadObj = {
    request_id: lockOutcome.request_id,
    client_name: clientName,
    company_name: companyName,
    client_email: clientEmail,
    client_wa: clientWa,
    project_type: projectType,
    blueprint_id: lockOutcome.blueprint_id,
    budget_range: budgetRange,
    target_deadline: targetDeadline,
    brief_summary: briefSummary,
    attachments: verifiedAtts
  };

  const emailStatus = sendLeadEmails_(settings, leadObj);
  const tgStatus = sendTelegramText_(
    settings,
    'PERMINTAAN PROYEK BARU ' + lockOutcome.request_id + '\nKlien: ' + clientName + (companyName ? ' (' + companyName + ')' : '') + '\nLayanan: ' + projectType + '\nBudget: ' + (budgetRange || '-') + '\nWA: ' + clientWa
  );

  bumpSyncVersion_('__ADMIN_ONLY__');

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    request_id: lockOutcome.request_id,
    created_at: lockOutcome.created_at,
    email_status: emailStatus,
    telegram_status: tgStatus,
    agency_name: sanitizeAgencyName_(settings.AGENCY_NAME),
    agency_email: resolvePrimaryStudioEmail_(settings),
    agency_whatsapp: ''
  };
}

function extractSubmittedBrandFromPayload_(pageKey, payloadObj) {
  if (!payloadObj || typeof payloadObj !== 'object') return '';
  if (pageKey === 'data') {
    const fields = payloadObj.fields && typeof payloadObj.fields === 'object' ? payloadObj.fields : {};
    return sanitizeSingleLine_(fields.BRAND_NAME || payloadObj.BRAND_NAME || '', 120);
  }
  if (pageKey === 'proposal') {
    return sanitizeSingleLine_(payloadObj.company || '', 120);
  }
  return '';
}

function computeProjectBrandAudit_(project, submittedBrandName, submittedBrandSource) {
  const norm = function (s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); };
  const cfg = (project && project.project_config) || {};
  const explicitBrand = sanitizeSingleLine_(cfg.brand_name || '', 120);
  const clarifiedFor = sanitizeSingleLine_(cfg.brand_clarified_for || '', 120);
  const submittedName = sanitizeSingleLine_(submittedBrandName || '', 120);
  const clientNorm = norm(project && project.client_name);
  const submittedNorm = norm(submittedName);
  const brandMismatch = Boolean(
    submittedNorm &&
    submittedNorm !== clientNorm &&
    submittedNorm !== norm(explicitBrand) &&
    submittedNorm !== norm(clarifiedFor)
  );
  return {
    brand_name: explicitBrand,
    submitted_brand_name: submittedName,
    submitted_brand_source: submittedName ? (submittedBrandSource || '') : '',
    brand_mismatch: brandMismatch,
    slug_aliases: Array.isArray(cfg.slug_aliases) ? cfg.slug_aliases.slice() : []
  };
}

function getLatestProjectOverviewMeta_(ss) {
  const sheet = ss.getSheetByName(PORTAL_SHEETS.LATEST_STATE);
  const result = { proposalModes: {}, submittedBrands: {} };
  if (!sheet || sheet.getLastRow() <= 1) return result;
  const col = getHeaderColMap_(sheet, HEADERS_LATEST);
  const rows = sheet.getDataRange().getValues();
  const pidIdx = colIdx_(col, 'project_id', COL_AH_LATEST.PROJECT_ID);
  const pkIdx = colIdx_(col, 'page_key', COL_AH_LATEST.PAGE_KEY);
  const modeIdx = colIdx_(col, 'mode', COL_AH_LATEST.MODE);
  const payloadIdx = colIdx_(col, 'payload_json', COL_AH_LATEST.PAYLOAD_JSON);
  for (let i = 1; i < rows.length; i++) {
    const pk = asString_(rows[i][pkIdx]).trim().toLowerCase();
    const pid = normalizeProjectId_(asString_(rows[i][pidIdx]));
    if (!pid) continue;
    if (pk === 'proposal') {
      result.proposalModes[pid] = asString_(rows[i][modeIdx]).trim().toUpperCase();
    }
    if (pk === 'data' || pk === 'proposal') {
      const payloadObj = parseJsonSafe_(rows[i][payloadIdx], null);
      const brandVal = extractSubmittedBrandFromPayload_(pk, payloadObj);
      if (brandVal) {
        if (!result.submittedBrands[pid] || pk === 'data') {
          result.submittedBrands[pid] = { name: brandVal, source: pk };
        }
      }
    }
  }
  return result;
}

function getLatestPageModeMap_(ss, pageKeyFilter) {
  const sheet = ss.getSheetByName(PORTAL_SHEETS.LATEST_STATE);
  const map = {};
  if (!sheet || sheet.getLastRow() <= 1) return map;
  const col = getHeaderColMap_(sheet, HEADERS_LATEST);
  const rows = sheet.getDataRange().getValues();
  const pidIdx = colIdx_(col, 'project_id', COL_AH_LATEST.PROJECT_ID);
  const pkIdx = colIdx_(col, 'page_key', COL_AH_LATEST.PAGE_KEY);
  const modeIdx = colIdx_(col, 'mode', COL_AH_LATEST.MODE);
  const targetPk = String(pageKeyFilter || '').trim().toLowerCase();
  for (let i = 1; i < rows.length; i++) {
    const pk = asString_(rows[i][pkIdx]).trim().toLowerCase();
    if (targetPk && pk !== targetPk) continue;
    const pid = normalizeProjectId_(asString_(rows[i][pidIdx]));
    if (!pid) continue;
    map[pid] = asString_(rows[i][modeIdx]).trim().toUpperCase();
  }
  return map;
}

function isProposalFinalizedOnServer_(project, latestProposalModeOpt) {
  if (!project) return false;
  const rev = (project.review_status && project.review_status.proposal) || {};
  const revStatus = String(rev.status || '').trim().toUpperCase();
  if (revStatus === 'APPROVED') return true;
  if (revStatus === 'REVISION_NEEDED') return false;
  let mode = latestProposalModeOpt ? String(latestProposalModeOpt).trim().toUpperCase() : '';
  if (!mode && project.project_id) {
    const states = getLatestStatesForProject_(project.project_id, null, false);
    mode = states.proposal ? String(states.proposal.mode || '').trim().toUpperCase() : '';
  }
  return mode === 'SUBMIT';
}

function proposalLockedJsonEqual_(a, b) {
  return JSON.stringify(a || null) === JSON.stringify(b || null);
}

/* Client Portal Endpoints */

function getLatestStatesForProject_(projectId, activePages, forClientPortal) {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.LATEST_STATE);
  const states = {};
  if (!sheet || sheet.getLastRow() === 0) return states;
  const col = getHeaderColMap_(sheet, HEADERS_LATEST);
  const rows = sheet.getDataRange().getValues();
  const target = normalizeProjectId_(projectId);
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (normalizeProjectId_(asString_(r[colIdx_(col, 'project_id', COL_AH_LATEST.PROJECT_ID)])) === target) {
      const pageKey = asString_(r[colIdx_(col, 'page_key', COL_AH_LATEST.PAGE_KEY)]).trim();
      if (!activePages || activePages[pageKey] === true) {
        const payload = parseJsonSafe_(r[colIdx_(col, 'payload_json', COL_AH_LATEST.PAYLOAD_JSON)], {});
        if (forClientPortal && payload && typeof payload === 'object') {
          if (payload.signatureStoredInDrive || (typeof payload.signatureDataUrl === 'string' && payload.signatureDataUrl.indexOf('http') === 0)) {
            payload.signatureStoredInDrive = true;
            payload.signatureUpdatedAt = payload.signatureUpdatedAt || asString_(r[colIdx_(col, 'updated_at', COL_AH_LATEST.UPDATED_AT)]);
            delete payload.signatureDataUrl;
            delete payload.signatureDriveFileId;
          }
        }
        states[pageKey] = {
          mode: asString_(r[colIdx_(col, 'mode', COL_AH_LATEST.MODE)]) || 'DRAFT',
          payload: payload,
          updated_at: asString_(r[colIdx_(col, 'updated_at', COL_AH_LATEST.UPDATED_AT)]),
          review_status: asString_(r[colIdx_(col, 'review_status', COL_AH_LATEST.REVIEW_STATUS)]) || 'PENDING_REVIEW',
          review_note: asString_(r[colIdx_(col, 'review_note', COL_AH_LATEST.REVIEW_NOTE)]),
          reviewed_at: asString_(r[colIdx_(col, 'reviewed_at', COL_AH_LATEST.REVIEWED_AT)])
        };
      }
    }
  }
  return states;
}

function getAssetsForProject_(projectId, forClientPortal) {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.CLIENT_ASSETS);
  if (!sheet || sheet.getLastRow() === 0) return [];
  const col = getHeaderColMap_(sheet, HEADERS_ASSETS);
  const rows = sheet.getDataRange().getValues();
  const target = normalizeProjectId_(projectId);
  const list = [];
  for (let i = rows.length - 1; i >= 1; i--) {
    const r = rows[i];
    const assetId = asString_(r[colIdx_(col, 'asset_id', COL_AH_ASSETS.ASSET_ID)]).trim();
    if (!assetId) continue;
    const pid = normalizeProjectId_(asString_(r[colIdx_(col, 'project_id', COL_AH_ASSETS.PROJECT_ID)]));
    if (projectId !== '*' && pid !== target) continue;
    const driveFileId = asString_(r[colIdx_(col, 'drive_file_id', COL_AH_ASSETS.DRIVE_FILE_ID)]).trim();
    const item = {
      asset_id: assetId,
      project_id: pid,
      category: asString_(r[colIdx_(col, 'category', COL_AH_ASSETS.CATEGORY)]),
      file_name: asString_(r[colIdx_(col, 'file_name', COL_AH_ASSETS.FILE_NAME)]),
      mime_type: asString_(r[colIdx_(col, 'mime_type', COL_AH_ASSETS.MIME_TYPE)]),
      uploaded_by: asString_(r[colIdx_(col, 'uploaded_by', COL_AH_ASSETS.UPLOADED_BY)]),
      uploaded_at: asString_(r[colIdx_(col, 'uploaded_at', COL_AH_ASSETS.UPLOADED_AT)])
    };
    if (!forClientPortal) {
      item.file_url = asString_(r[colIdx_(col, 'file_url', COL_AH_ASSETS.FILE_URL)]);
      item.view_url = driveFileId ? ('https://drive.google.com/file/d/' + driveFileId + '/view') : item.file_url;
      item.drive_file_id = driveFileId;
    }
    list.push(item);
  }
  return list;
}

function mapInvoiceRow_(r, col) {
  const idx = col || {};
  const proofRaw = asString_(r[colIdx_(idx, 'payment_proof_url', COL_AH_INVOICES.PAYMENT_PROOF_URL)]);
  return {
    invoice_no: asString_(r[colIdx_(idx, 'invoice_no', COL_AH_INVOICES.INVOICE_NO)]).trim().toUpperCase(),
    project_id: normalizeProjectId_(asString_(r[colIdx_(idx, 'project_id', COL_AH_INVOICES.PROJECT_ID)])),
    title: asString_(r[colIdx_(idx, 'title', COL_AH_INVOICES.TITLE)]),
    issue_date: asIsoDate_(r[colIdx_(idx, 'issue_date', COL_AH_INVOICES.ISSUE_DATE)]),
    due_date: asIsoDate_(r[colIdx_(idx, 'due_date', COL_AH_INVOICES.DUE_DATE)]),
    items: parseJsonSafe_(r[colIdx_(idx, 'items_json', COL_AH_INVOICES.ITEMS_JSON)], []),
    subtotal: asNumber_(r[colIdx_(idx, 'subtotal', COL_AH_INVOICES.SUBTOTAL)], 0),
    discount: asNumber_(r[colIdx_(idx, 'discount', COL_AH_INVOICES.DISCOUNT)], 0),
    tax_pct: asNumber_(r[colIdx_(idx, 'tax_pct', COL_AH_INVOICES.TAX_PCT)], 0),
    grand_total: asNumber_(r[colIdx_(idx, 'grand_total', COL_AH_INVOICES.GRAND_TOTAL)], 0),
    payment_info: parseJsonSafe_(r[colIdx_(idx, 'payment_info_json', COL_AH_INVOICES.PAYMENT_INFO_JSON)], {}),
    status: (asString_(r[colIdx_(idx, 'status', COL_AH_INVOICES.STATUS)]) || 'UNPAID').trim().toUpperCase(),
    payment_proof_url: proofRaw,
    has_payment_proof: Boolean(proofRaw),
    client_note: asString_(r[colIdx_(idx, 'client_note', COL_AH_INVOICES.CLIENT_NOTE)]),
    admin_note: asString_(r[colIdx_(idx, 'admin_note', COL_AH_INVOICES.ADMIN_NOTE)]),
    paid_at: asString_(r[colIdx_(idx, 'paid_at', COL_AH_INVOICES.PAID_AT)]),
    created_at: asString_(r[colIdx_(idx, 'created_at', COL_AH_INVOICES.CREATED_AT)]),
    updated_at: asString_(r[colIdx_(idx, 'updated_at', COL_AH_INVOICES.UPDATED_AT)])
  };
}

function getInvoicesForProject_(projectId, includeDrafts, forClientPortal) {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.INVOICES);
  if (!sheet || sheet.getLastRow() === 0) return [];
  const col = getHeaderColMap_(sheet, HEADERS_INVOICES);
  const rows = sheet.getDataRange().getValues();
  const target = normalizeProjectId_(projectId);
  const list = [];
  for (let i = rows.length - 1; i >= 1; i--) {
    const r = rows[i];
    if (!asString_(r[colIdx_(col, 'invoice_no', COL_AH_INVOICES.INVOICE_NO)]).trim()) continue;
    if (projectId !== '*' && normalizeProjectId_(asString_(r[colIdx_(col, 'project_id', COL_AH_INVOICES.PROJECT_ID)])) !== target) continue;
    const mapped = mapInvoiceRow_(r, col);
    if (!includeDrafts && mapped.status === 'DRAFT') continue;
    if (forClientPortal) {
      mapped.payment_proof_url = '';
    }
    list.push(mapped);
  }
  return list;
}

/* --- Magic link WhatsApp portal klien ---
 * Token acak panjang dikirim lewat WhatsApp untuk notif yang giliran
 * klien bertindak; yang disimpan hanya hash-nya di kolom magic_link_json
 * ({links:[{hash, page, created_at_ms, expires_at_ms, revoked_at_ms}]}).
 * Beberapa link boleh aktif bersamaan sampai kedaluwarsa: membuat link
 * baru (mis. tombol WA diklik lagi) TIDAK mematikan link yang sudah
 * terkirim. Pengembang bisa mencabut semuanya, dan sesi hasil magic link
 * ikut mati saat linknya dicabut
 * (magic_ver di sesi, dicek validateClientPinVersion_). PIN tetap berlaku
 * sebagai jalan cadangan. Masa berlaku dari setting
 * MAGIC_LINK_VALIDITY_DAYS (default 2 hari), dihitung saat link dibuat. */
const MAGIC_LINK_PAGES = ['kickoff', 'proposal', 'invoice', 'data', 'revisi', 'uat', 'golive', 'bast'];

function normalizeMagicLinkOne_(rec) {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return null;
  const hash = asString_(rec.hash).trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) return null;
  const page = asString_(rec.page).trim().toLowerCase();
  return {
    hash: hash,
    page: MAGIC_LINK_PAGES.indexOf(page) >= 0 ? page : 'kickoff',
    created_at_ms: Math.max(0, Math.round(asNumber_(rec.created_at_ms, 0))),
    expires_at_ms: Math.max(0, Math.round(asNumber_(rec.expires_at_ms, 0))),
    revoked_at_ms: Math.max(0, Math.round(asNumber_(rec.revoked_at_ms, 0)))
  };
}

function normalizeMagicLinkRecord_(raw) {
  const parsed = parseJsonSafe_(raw, null);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  // Format lama: satu record langsung. Format baru: {links:[...]}.
  const rawLinks = Array.isArray(parsed.links) ? parsed.links : [parsed];
  const links = rawLinks.map(normalizeMagicLinkOne_).filter(Boolean).slice(-20);
  if (!links.length) return null;
  const latest = links[links.length - 1];
  return Object.assign({}, latest, { links: links });
}

function magicLinksOf_(rec) {
  if (!rec) return [];
  return Array.isArray(rec.links) && rec.links.length ? rec.links : [rec];
}

function magicLinkVer_(rec) {
  return rec && rec.hash ? sha256Hex_(rec.hash).slice(0, 12) : '';
}

function magicLinkStatus_(project) {
  const links = magicLinksOf_(project && project.magic_link);
  if (!links.length) {
    return { has_magic_link: false, magic_link_active: false, magic_link_page: '',
      magic_link_created_at_ms: 0, magic_link_expires_at_ms: 0, magic_link_revoked: false,
      magic_link_active_count: 0 };
  }
  const nowMs = Date.now();
  const active = links.filter(function (l) { return !l.revoked_at_ms && l.expires_at_ms > nowMs; });
  const shown = active.length ? active[active.length - 1] : links[links.length - 1];
  return {
    has_magic_link: true,
    magic_link_active: active.length > 0,
    magic_link_page: shown.page || '',
    magic_link_created_at_ms: shown.created_at_ms || 0,
    magic_link_expires_at_ms: shown.expires_at_ms || 0,
    magic_link_revoked: active.length === 0 && links.every(function (l) { return Boolean(l.revoked_at_ms); }),
    magic_link_active_count: active.length,
    magic_link_validity_hours: shown.created_at_ms && shown.expires_at_ms
      ? Math.round((shown.expires_at_ms - shown.created_at_ms) / 360000) / 10 : 0
  };
}

function writeMagicLinkRecord_(project, rec) {
  const ss = getPortalSpreadsheet_();
  const projSheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
  const col = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
  projSheet.getRange(project.rowIndex,
    colIdx_(col, 'magic_link_json', COL_AH_PROJECTS.MAGIC_LINK_JSON) + 1)
    .setValue(rec ? JSON.stringify({ links: magicLinksOf_(rec).slice(-20) }) : '');
  SpreadsheetApp.flush();
}

function validateClientPinVersion_(sess, project, clientToken) {
  let ok = Boolean(sess && project && project.access_pin_hash && sess.pin_ver &&
    sess.project_id === project.project_id &&
    constantTimeEqual_(String(sess.pin_ver), sha256Hex_(project.access_pin_hash).slice(0, 12)));
  // Sesi dari magic link ikut mati bila link dicabut/diganti link baru.
  // Kedaluwarsa link tidak memutus sesi yang sudah berjalan; sesi tetap
  // dibatasi CLIENT_SESSION_MAX_HOURS seperti sesi PIN.
  if (ok && sess.auth === 'magic') {
    ok = Boolean(sess.magic_ver && magicLinksOf_(project.magic_link).some(function (l) {
      return !l.revoked_at_ms && constantTimeEqual_(String(sess.magic_ver), magicLinkVer_(l));
    }));
  }
  if (!ok) {
    const cKey = clientToken ? ('cli_sess_' + sha256Hex_(String(clientToken).trim())) : (sess && sess._cache_key ? String(sess._cache_key) : '');
    if (cKey) CacheService.getScriptCache().remove(cKey);
  }
  return ok;
}

function handleGetPortalMeta_(body) {
  const settings = getSettingsMap_();
  const agencyName = sanitizeAgencyName_(settings.AGENCY_NAME);
  const agencyTagline = sanitizeSingleLine_(settings.AGENCY_TAGLINE || 'Client Request & Project Delivery Portal', 120);
  const accessToken = String(body.accessToken || '').trim();
  const cache = CacheService.getScriptCache();
  const nowMs = Date.now();
  const missRec = parseJsonSafe_(cache.get('throttle_meta_nf'), null);
  if (missRec && (nowMs - missRec.window_start_ms) < 10 * 60 * 1000 && missRec.count >= META_MISS_RATE_MAX) {
    return errOut_('RATE_LIMITED', 'Terlalu banyak pencarian portal gagal. Coba kembali beberapa menit lagi.');
  }
  const project = findProjectByAccessToken_(accessToken);
  const disabledBySlugOptOut = Boolean(project && project.project_config && project.project_config.disable_slug_lookup &&
    !(project.access_token && constantTimeEqual_(project.access_token, accessToken)));

  if (!project || disabledBySlugOptOut) {
    let nextMiss = missRec;
    if (!nextMiss || (nowMs - nextMiss.window_start_ms) >= 10 * 60 * 1000) {
      nextMiss = { window_start_ms: nowMs, count: 0 };
    }
    nextMiss.count += 1;
    cache.put('throttle_meta_nf', JSON.stringify(nextMiss), 600);
    return errOut_('NOT_FOUND', 'Link portal proyek tidak ditemukan atau sudah tidak berlaku.', { notFound: true, agency_name: agencyName });
  }
  if (!project.is_portal_active) {
    return errOut_('PORTAL_DISABLED', 'Portal proyek ini sedang dinonaktifkan oleh pengembang.', { portalDisabled: true, agency_name: agencyName });
  }
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    requiresClientPin: true,
    project_id: project.project_id,
    client_name: project.client_name,
    brand_name: (project.project_config && project.project_config.brand_name) || '',
    agency_name: agencyName,
    agency_tagline: agencyTagline,
    client_numbers: getClientNumbers_(settings)
  };
}

function handleVerifyClientPin_(body) {
  const prePin = String((body && (body.clientPin || body.pin)) || '').trim();
  if (prePin.length > MAX_PIN_CHARS) {
    return errOut_('VALIDATION', 'PIN maksimal ' + MAX_PIN_CHARS + ' karakter.');
  }
  let unlockedSettings = null;
  let unlockedProject = null;
  const authRes = withScriptLock_(function () {
    const settings = getSettingsMap_();
    const agencyName = sanitizeAgencyName_(settings.AGENCY_NAME);
    const accessToken = String(body.accessToken || '').trim();
    const project = findProjectByAccessToken_(accessToken);

    if (!project) {
      return errOut_('NOT_FOUND', 'Link portal proyek tidak ditemukan atau sudah tidak berlaku.', { notFound: true, agency_name: agencyName });
    }
    if (!project.is_portal_active) {
      return errOut_('PORTAL_DISABLED', 'Portal proyek ini sedang dinonaktifkan oleh pengembang.', { portalDisabled: true, agency_name: agencyName });
    }

    const lockKey = 'lock_prj_' + project.project_id;
    const lockState = checkLockout_(lockKey);
    if (lockState.locked) {
      return errOut_('LOCKED', 'Terlalu banyak percobaan PIN salah. Coba lagi dalam ' + Math.ceil(lockState.retry_after_sec / 60) + ' menit.', {
        locked: true,
        retry_after_sec: lockState.retry_after_sec
      });
    }

    const providedPin = prePin;
    if (!project.access_pin_hash || !project.access_pin_salt) {
      return errOut_('VALIDATION', 'PIN proyek belum disetel. Hubungi studio pengembang untuk reset PIN.');
    }
    if (!verifyPinWithPepper_(providedPin, project.access_pin_salt, project.access_pin_hash, HASH_ITERATIONS)) {
      const fail = recordAuthFailure_(lockKey);
      if (fail.locked) {
        return errOut_('LOCKED', 'Terlalu banyak percobaan salah. Portal dikunci 15 menit.', {
          locked: true,
          retry_after_sec: fail.retry_after_sec
        });
      }
      return errOut_('VALIDATION', 'PIN akses klien tidak sesuai. Sisa percobaan: ' + fail.remaining_attempts + '.', {
        pinInvalid: true,
        remaining_attempts: fail.remaining_attempts
      });
    }

    clearAuthFailures_(lockKey);
    const clientToken = generateRandomHex_(32);
    const nowMs = Date.now();
    CacheService.getScriptCache().put('cli_sess_' + sha256Hex_(clientToken), JSON.stringify({
      project_id: project.project_id,
      access_token: project.access_token,
      pin_ver: sha256Hex_(project.access_pin_hash).slice(0, 12),
      created_at_ms: nowMs,
      max_expires_ms: nowMs + getClientNumbers_(settings).client_session_max_hours * 60 * 60 * 1000
    }), CLIENT_SESSION_TTL_SEC);

    unlockedSettings = settings;
    unlockedProject = project;
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      clientToken: clientToken,
      expires_in: CLIENT_SESSION_TTL_SEC,
      project_id: project.project_id
    };
  });
  if (authRes && authRes.ok && body && body.includePortal && unlockedSettings && unlockedProject) {
    authRes.portal = buildPortalPayload_(unlockedSettings, unlockedProject, body.page || '', false);
  }
  return authRes;
}

function handleVerifyMagicLink_(body) {
  let unlockedSettings = null;
  let unlockedProject = null;
  let unlockedPage = '';
  const authRes = withScriptLock_(function () {
    const settings = getSettingsMap_();
    const agencyName = sanitizeAgencyName_(settings.AGENCY_NAME);
    const accessToken = String(body.accessToken || '').trim();
    const project = findProjectByAccessToken_(accessToken);

    if (!project) {
      return errOut_('NOT_FOUND', 'Link portal proyek tidak ditemukan atau sudah tidak berlaku.', { notFound: true, agency_name: agencyName });
    }
    if (!project.is_portal_active) {
      return errOut_('PORTAL_DISABLED', 'Portal proyek ini sedang dinonaktifkan oleh pengembang.', { portalDisabled: true, agency_name: agencyName });
    }

    const lockKey = 'lock_magic_' + project.project_id;
    const lockState = checkLockout_(lockKey);
    if (lockState.locked) {
      return errOut_('LOCKED', 'Terlalu banyak percobaan link salah. Coba lagi dalam ' + Math.ceil(lockState.retry_after_sec / 60) + ' menit.', {
        locked: true,
        retry_after_sec: lockState.retry_after_sec,
        magicInvalid: true
      });
    }

    const provided = String(body.magicToken || body.k || '').trim().toLowerCase();
    const providedHash = /^[a-f0-9]{64}$/.test(provided) ? sha256Hex_(provided) : '';
    const rec = providedHash ? (magicLinksOf_(project.magic_link).filter(function (l) {
      return constantTimeEqual_(providedHash, l.hash);
    })[0] || null) : null;
    const tokenMatches = Boolean(rec);

    if (!tokenMatches) {
      const fail = recordAuthFailure_(lockKey);
      if (fail.locked) {
        return errOut_('LOCKED', 'Terlalu banyak percobaan salah. Link dikunci 15 menit.', {
          locked: true,
          retry_after_sec: fail.retry_after_sec,
          magicInvalid: true
        });
      }
      return errOut_('VALIDATION', 'Link portal ini tidak berlaku. Minta link baru ke studio atau masuk dengan PIN.', {
        magicInvalid: true,
        remaining_attempts: fail.remaining_attempts
      });
    }

    const nowMs = Date.now();
    if (rec.revoked_at_ms || !rec.expires_at_ms || rec.expires_at_ms <= nowMs) {
      // Pemegang link yang pernah sah boleh tahu nomor studio untuk minta
      // link baru (nomor itu juga yang mengirim link-nya lewat WhatsApp).
      return errOut_('VALIDATION', 'Link portal ini sudah kedaluwarsa. Minta link baru ke studio atau masuk dengan PIN.', {
        magicExpired: true,
        magic_link_page: rec.page || '',
        magic_link_expires_at_ms: rec.expires_at_ms || 0,
        agency_name: agencyName,
        agency_whatsapp: sanitizeSingleLine_(settings.AGENCY_WHATSAPP || '', 32),
        client_name: project.client_name,
        brand_name: (project.project_config && project.project_config.brand_name) || '',
        project_id: project.project_id,
        wa_templates: clientWaTemplates_(settings),
        wa_greeting_names: resolveWaGreetingNames_(settings)
      });
    }

    if (!project.access_pin_hash) {
      return errOut_('VALIDATION', 'PIN proyek belum disetel. Hubungi studio pengembang untuk reset PIN.', { magicInvalid: true });
    }

    clearAuthFailures_(lockKey);
    const clientToken = generateRandomHex_(32);
    CacheService.getScriptCache().put('cli_sess_' + sha256Hex_(clientToken), JSON.stringify({
      project_id: project.project_id,
      access_token: project.access_token,
      pin_ver: sha256Hex_(project.access_pin_hash).slice(0, 12),
      auth: 'magic',
      magic_ver: magicLinkVer_(rec),
      created_at_ms: nowMs,
      max_expires_ms: nowMs + getClientNumbers_(settings).client_session_max_hours * 60 * 60 * 1000
    }), CLIENT_SESSION_TTL_SEC);

    unlockedSettings = settings;
    unlockedProject = project;
    unlockedPage = rec.page || '';
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      backend_rev: BACKEND_REVISION,
      clientToken: clientToken,
      expires_in: CLIENT_SESSION_TTL_SEC,
      project_id: project.project_id,
      magic_link_page: unlockedPage,
      magic_link_expires_at_ms: rec.expires_at_ms
    };
  });
  if (authRes && authRes.ok && body && body.includePortal && unlockedSettings && unlockedProject) {
    authRes.portal = buildPortalPayload_(unlockedSettings, unlockedProject, body.page || unlockedPage, false);
  }
  return authRes;
}

function buildPortalPayload_(settings, project, requestedPage, isPreview) {
  const workProject = Object.assign({}, project, {
    active_pages: Object.assign({}, project.active_pages || {}),
    project_config: project.project_config ? JSON.parse(JSON.stringify(project.project_config)) : project.project_config,
    milestones: project.milestones ? JSON.parse(JSON.stringify(project.milestones)) : project.milestones
  });
  const allProjInvs = getInvoicesForProject_(workProject.project_id, false, false);
  reconcileMissingInvoicesInMemory_(workProject, allProjInvs);

  const agencyName = sanitizeAgencyName_(settings.AGENCY_NAME);
  const agencyTagline = sanitizeSingleLine_(settings.AGENCY_TAGLINE || 'Client Request & Project Delivery Portal', 120);
  const reqPage = String(requestedPage || '').trim().toLowerCase();
  const pageLocked = Boolean(
    !isPreview &&
    reqPage &&
    VALID_PAGES.indexOf(reqPage) !== -1 &&
    workProject.active_pages[reqPage] !== true
  );
  const forClient = !isPreview;
  const allPreviewPages = { kickoff: true, proposal: true, revisi: true, data: true, invoice: true, uat: true, golive: true, bast: true };
  const latestStates = getLatestStatesForProject_(
    workProject.project_id,
    isPreview ? allPreviewPages : workProject.active_pages,
    true
  );

  const assets = getAssetsForProject_(workProject.project_id, forClient);
  const invoices = (isPreview || hasActiveInvoiceStage_(workProject))
    ? getInvoicesForProject_(workProject.project_id, false, forClient)
    : [];

  const resolvedCom = withResolvedStudioCommercial_(workProject.commercial, settings);
  const srcLead = (!resolvedCom.client_wa && workProject.source_request_id) ? findLeadRow_(workProject.source_request_id) : null;
  const resolvedClientWa = sanitizeSingleLine_(resolvedCom.client_wa || (srcLead && srcLead.client_wa) || '', 40);
  if (resolvedClientWa && !resolvedCom.client_wa) resolvedCom.client_wa = resolvedClientWa;

  const canRevealStudioWa = isProposalAgreedForStudioWa_(workProject, latestStates);
  if (!canRevealStudioWa) {
    resolvedCom.developer_contact = '';
  }

  const stateForBrand = latestStates;
  const dataStatePayload = stateForBrand.data && stateForBrand.data.payload;
  const propStatePayload = stateForBrand.proposal && stateForBrand.proposal.payload;
  const dataBrandVal = extractSubmittedBrandFromPayload_('data', dataStatePayload);
  const propBrandVal = extractSubmittedBrandFromPayload_('proposal', propStatePayload);
  const brandAudit = computeProjectBrandAudit_(
    workProject,
    dataBrandVal || propBrandVal,
    dataBrandVal ? 'data' : (propBrandVal ? 'proposal' : '')
  );

  if (!isPreview && workProject.project_config && Array.isArray(workProject.project_config.generated_documents)) {
    const latestByKey = {};
    workProject.project_config.generated_documents.forEach(function (d) {
      if (!d || typeof d !== 'object') return;
      const k = String(d.kind || '') + '|' + String(d.invoice_no || d.doc_no || '');
      if (!latestByKey[k] || (Number(d.version) || 0) >= (Number(latestByKey[k].version) || 0)) {
        latestByKey[k] = d;
      }
    });
    workProject.project_config.generated_documents = Object.keys(latestByKey).map(function (k) {
      const d = latestByKey[k];
      const isPrivate = d.sharing === 'private';
      return {
        id: d.id,
        kind: d.kind,
        doc_no: d.doc_no,
        title: d.title,
        file_name: d.file_name,
        drive_url: isPrivate ? '' : sanitizeHttpUrl_(d.drive_url || '', false),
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
  }

  if (!isPreview && workProject.project_config) {
    // Klien hanya melihat permintaan perubahannya sendiri (keputusan +
    // alasan singkat + status revisi); catatan developer tetap tersembunyi.
    workProject.project_config.client_change_requests =
      normalizeDecisionLog_(workProject.project_config.decision_log)
        .filter(function (d) { return d.recorded_by === 'Klien'; })
        .map(function (d) {
          return { id: d.id, page_key: d.page_key, request: d.request,
            decision: d.decision, reason: d.reason, scope_part: d.scope_part,
            revision_status: d.revision_status,
            revision_opened_at: d.revision_opened_at,
            revision_done_at: d.revision_done_at, date: d.date };
        });
    delete workProject.project_config.decision_log;
    // Rincian harga internal developer tidak pernah ke portal klien.
    delete workProject.project_config.pricing_lines;
    if (workProject.project_config.custom_journey) {
      workProject.project_config.custom_journey = publicJourney_({ scope: { custom_journey: workProject.project_config.custom_journey } });
    }
    delete workProject.project_config.dev_view_events;
    // Audit terobos kunci + riwayat tahap fase 3 khusus developer.
    delete workProject.project_config.gate_overrides;
    delete workProject.project_config.stage_history;
    // Audit tidak-berlaku tanggal akhir khusus developer.
    delete workProject.project_config.renewal_na;
    delete workProject.project_config.renewal_ack;
    delete workProject.project_config.project_language_by;
    delete workProject.project_config.project_language_at;
  }
  if (!isPreview && workProject.project_config && workProject.project_config.document_handover) {
    const ho = normalizeDocumentHandover_(workProject.project_config.document_handover);
    if (ho && ho.sharing === 'private') {
      ho.folder_url = '';
      ho.documents = ho.documents.map(function (d) {
        return Object.assign({}, d, { drive_url: '', copied_url: '' });
      });
    }
    workProject.project_config.document_handover = ho;
  }

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION,
    sync_version: getSyncVersion_(workProject.project_id),
    preview: Boolean(isPreview),
    requiresClientPin: false,
    pinInvalid: false,
    notFound: false,
    portalDisabled: false,
    page_locked: pageLocked,
    requested_page: reqPage,
    agency_name: agencyName,
    agency_tagline: agencyTagline,
    agency_email: resolvePrimaryStudioEmail_(settings),
    agency_whatsapp: canRevealStudioWa ? sanitizeSingleLine_(settings.AGENCY_WHATSAPP || '', 32) : '',
    proposal_agreed_for_contact: canRevealStudioWa,
    proposal_finalized: isProposalFinalizedOnServer_(workProject, latestStates.proposal && latestStates.proposal.mode),
    project_language: projectLanguageOf_(workProject),
    holiday_mode: (function () { const h = holidayModeState_(settings); return { active: h.active, until: h.until, notice_id: h.notice_id, notice_en: h.notice_en }; })(),
    project_id: workProject.project_id,
    source_request_id: workProject.source_request_id,
    blueprint_id: workProject.blueprint_id,
    client_name: workProject.client_name,
    brand_name: brandAudit.brand_name,
    submitted_brand_name: brandAudit.submitted_brand_name,
    submitted_brand_source: brandAudit.submitted_brand_source,
    brand_mismatch: brandAudit.brand_mismatch,
    slug_aliases: brandAudit.slug_aliases,
    client_email: workProject.client_email,
    client_wa: resolvedClientWa,
    has_access_pin: Boolean(workProject.access_pin_hash),
    is_portal_active: workProject.is_portal_active,
    is_archived: Boolean(workProject.project_config && workProject.project_config.is_archived),
    archived_at: (workProject.project_config && workProject.project_config.archived_at) || '',
    margin_notes: (workProject.project_config && Array.isArray(workProject.project_config.margin_notes)) ? workProject.project_config.margin_notes : [],
    active_pages: workProject.active_pages,
    commercial: resolvedCom,
    project_config: workProject.project_config,
    milestones: workProject.milestones,
    review_status: workProject.review_status,
    latest_states: latestStates,
    assets: assets,
    invoices: invoices,
    developer_bank: parseJsonSafe_(settings.DEVELOPER_BANK_JSON, defaultDeveloperBank_()),
    max_upload_mb: getClampedMaxUploadMb_(settings),
    client_numbers: getClientNumbers_(settings),
    wa_templates: clientWaTemplates_(settings),
    wa_greeting_names: resolveWaGreetingNames_(settings),
    updated_at: workProject.updated_at || ''
  };
}

function handleGetPortalState_(body) {
  const sess = verifyClientToken_(body.clientToken);
  if (!sess) {
    return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  }
  const settings = getSettingsMap_();
  const project = findProjectByAccessToken_(sess.access_token);
  if (!project) {
    return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.', { notFound: true });
  }
  if (!validateClientPinVersion_(sess, project)) {
    return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang menggunakan PIN baru.', { authExpired: true });
  }
  if (!project.is_portal_active) {
    return errOut_('PORTAL_DISABLED', 'Portal proyek ini sedang dinonaktifkan oleh pengembang.', { portalDisabled: true });
  }
  return buildPortalPayload_(settings, project, body.page || '', false);
}

function handleGetPortalSyncStatus_(body) {
  const sess = verifyClientToken_(body.clientToken, true);
  if (!sess) {
    return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  }
  const project = findProjectByAccessToken_(sess.access_token);
  if (!project || !project.is_portal_active) {
    return errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.', { portalDisabled: true });
  }
  if (!validateClientPinVersion_(sess, project)) {
    return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang menggunakan PIN baru.', { authExpired: true });
  }
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    project_id: project.project_id,
    sync_version: getSyncVersion_(project.project_id),
    server_time: nowWib_()
  };
}

function upsertLatestState_(projectId, pageKey, mode, payloadJson, timestamp, reviewStatus, reviewNote, reviewedAt) {
  const ss = getPortalSpreadsheet_();
  const sheet = ensureSheet_(ss, PORTAL_SHEETS.LATEST_STATE, HEADERS_LATEST);
  const col = getHeaderColMap_(sheet, HEADERS_LATEST);
  const stateKey = projectId + '__' + pageKey;
  const rows = sheet.getDataRange().getValues();
  const keyIdx = colIdx_(col, 'state_key', COL_AH_LATEST.STATE_KEY);
  const modeCol = colIdx_(col, 'mode', COL_AH_LATEST.MODE) + 1;
  for (let i = 1; i < rows.length; i++) {
    if (asString_(rows[i][keyIdx]).trim() === stateKey) {
      sheet.getRange(i + 1, modeCol, 1, 6).setValues([[
        mode,
        payloadJson,
        timestamp,
        reviewStatus || 'PENDING_REVIEW',
        sanitizeSheetCell_(reviewNote || ''),
        reviewedAt || ''
      ]]);
      return;
    }
  }
  sheet.appendRow([
    stateKey,
    projectId,
    pageKey,
    mode,
    payloadJson,
    timestamp,
    reviewStatus || 'PENDING_REVIEW',
    sanitizeSheetCell_(reviewNote || ''),
    reviewedAt || ''
  ]);
}

function handleSaveSubmission_(body) {
  const sess = verifyClientToken_(body.clientToken);
  if (!sess) {
    return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  }

  const pageKey = String(body.pageKey || body.page_key || '').trim().toLowerCase();
  const mode = String(body.mode || 'SUBMIT').toUpperCase() === 'DRAFT' ? 'DRAFT' : 'SUBMIT';
  if (VALID_PAGES.indexOf(pageKey) === -1 || pageKey === 'kickoff' || pageKey === 'invoice') {
    return errOut_('VALIDATION', 'Halaman tidak valid.');
  }
  if (body.payload !== undefined && body.payload !== null && (typeof body.payload !== 'object' || Array.isArray(body.payload))) {
    return errOut_('VALIDATION', 'Format payload formulir tidak valid.');
  }

  const settings = getSettingsMap_();
  const preProject = findProjectByAccessToken_(sess.access_token);
  if (!preProject || !preProject.is_portal_active) {
    return errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.');
  }
  if (!validateClientPinVersion_(sess, preProject)) {
    return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang menggunakan PIN baru.', { authExpired: true });
  }
  if (preProject.project_config && preProject.project_config.is_archived) {
    return errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca). Hubungi studio untuk membuka kembali.');
  }
  if (preProject.active_pages[pageKey] !== true) {
    return errOut_('VALIDATION', 'Halaman ini sedang dinonaktifkan oleh pengembang.');
  }
  const existingRev = (preProject.review_status && preProject.review_status[pageKey]) || {};
  if (pageKey === 'proposal' && isProposalFinalizedOnServer_(preProject) && !openRevisionForPage_(preProject, pageKey)) {
    return errOut_('VALIDATION', 'Proposal sudah disetujui dan dikirim final sehingga tidak dapat diisi atau diubah kembali. Hubungi pengembang bila perlu revisi.');
  }
  const openRevision = isCompletedStageOnServer_(preProject, pageKey)
    ? openRevisionForPage_(preProject, pageKey) : null;
  if (isCompletedStageOnServer_(preProject, pageKey) && !openRevision) {
    return errOut_('VALIDATION', 'Tahap ini sudah selesai dan menjadi arsip hanya-baca. Gunakan tombol Minta Perubahan agar perubahan tercatat sebagai revisi untuk persetujuan tim kami.');
  }
  if (openRevision) {
    const prevStates = getLatestStatesForProject_(preProject.project_id, preProject.active_pages, false);
    const prevPayload = (prevStates[pageKey] && prevStates[pageKey].payload) || {};
    const outOfScope = enforceRevisionScope_(prevPayload, body.payload || {}, openRevision.scope_part || 'text');
    if (outOfScope) {
      return errOut_('VALIDATION', 'Revisi yang disetujui hanya membuka bagian yang diminta. Kolom di luar cakupan tidak dapat diubah.');
    }
  }

  const payloadObj = Object.assign({}, body.payload || {});
  delete payloadObj.signatureDriveFileId;

  const hasNewSig = payloadObj.signatureDataUrl !== undefined && payloadObj.signatureDataUrl !== null && String(payloadObj.signatureDataUrl).trim() !== '';
  let sigStoredInDrive = false;
  let pendingSigInfo = null;

  if (hasNewSig) {
    const rawSig = String(payloadObj.signatureDataUrl).trim().replace(/\s+/g, '');
    const safeSig = sanitizeHttpUrl_(rawSig, true);
    const sigMatch = safeSig.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
    if (!sigMatch) {
      return errOut_('VALIDATION', 'Format gambar tanda tangan tidak valid. Gunakan PNG, JPEG, atau WEBP.');
    }
    const sigMime = sigMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : sigMatch[1].toLowerCase();
    const sigB64 = sigMatch[2];
    const sigMaxBytes = Math.min(5, getClampedMaxUploadMb_(settings)) * 1024 * 1024;
    if (Math.ceil(sigB64.length * 3 / 4) > sigMaxBytes + 4) {
      return errOut_('VALIDATION', 'Ukuran gambar tanda tangan melebihi batas maksimum.');
    }
    let sigBytes;
    try {
      sigBytes = Utilities.base64Decode(sigB64);
    } catch (e) {
      return errOut_('VALIDATION', 'Gagal membaca data tanda tangan.');
    }
    if (sigBytes.length > sigMaxBytes) {
      return errOut_('VALIDATION', 'Ukuran gambar tanda tangan melebihi batas maksimum.');
    }
    if (!verifyMagicBytes_(sigBytes, sigMime)) {
      return errOut_('VALIDATION', 'Data biner tanda tangan tidak valid.');
    }
    payloadObj.signatureDataUrl = 'data:' + sigMime + ';base64,' + sigB64;
    delete payloadObj.signatureStoredInDrive;
    delete payloadObj.signatureUpdatedAt;

    if (JSON.stringify(payloadObj).length > SIGNATURE_INLINE_LIMIT) {
      pendingSigInfo = { mime: sigMime, b64: sigB64, bytes: sigBytes };
    }
  } else {
    delete payloadObj.signatureDataUrl;
    if (payloadObj.signatureStoredInDrive === true) {
      const serverStates = getLatestStatesForProject_(preProject.project_id, preProject.active_pages, false);
      const prevPayload = serverStates[pageKey] && serverStates[pageKey].payload;
      if (prevPayload && prevPayload.signatureStoredInDrive === true && prevPayload.signatureDriveFileId) {
        payloadObj.signatureDriveFileId = prevPayload.signatureDriveFileId;
        payloadObj.signatureUpdatedAt = prevPayload.signatureUpdatedAt || '';
        sigStoredInDrive = true;
      } else {
        delete payloadObj.signatureStoredInDrive;
        delete payloadObj.signatureUpdatedAt;
      }
    } else {
      delete payloadObj.signatureStoredInDrive;
      delete payloadObj.signatureUpdatedAt;
    }
  }

  const signatureName = sanitizeSingleLine_(body.signatureName || (payloadObj && payloadObj.signatureTypedName) || '', 120);
  if (pageKey === 'proposal' && mode === 'SUBMIT') {
    if (payloadObj.agreed !== true) {
      return errOut_('VALIDATION', 'Centang persetujuan Proposal & Syarat Ketentuan sebelum mengirim final.');
    }
    if (!pendingSigInfo && !sigStoredInDrive && !signatureName) {
      return errOut_('VALIDATION', 'Tanda tangan atau nama penandatangan wajib dilengkapi sebelum persetujuan final.');
    }
  }
  let payloadJson = JSON.stringify(payloadObj);

  // Allocate sequential ID under micro-lock, do Drive I/O outside lock if needed, then write atomically
  let preSubId = '';
  const idOutcome = withScriptLock_(function () {
    const p = findProjectByAccessToken_(sess.access_token);
    if (!p || !p.is_portal_active) return errOut_('PORTAL_DISABLED', 'Portal proyek tidak aktif.');
    if (!validateClientPinVersion_(sess, p)) return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui.', { authExpired: true });
    if (p.project_config && p.project_config.is_archived) {
      return errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).');
    }
    if (p.active_pages[pageKey] !== true) {
      return errOut_('VALIDATION', 'Halaman ini sedang dinonaktifkan oleh pengembang.');
    }
    const ss = getPortalSpreadsheet_();
    const subSheet = ensureSheet_(ss, PORTAL_SHEETS.SUBMISSIONS, HEADERS_SUBMISSIONS);
    const sColId = getHeaderColMap_(subSheet, HEADERS_SUBMISSIONS);
    preSubId = nextMonthlySeqId_(subSheet, colIdx_(sColId, 'submission_id', COL_AH_SUBMISSIONS.SUBMISSION_ID), 'SUB');
    return { ok: true, project: p };
  });
  if (!idOutcome.ok) return idOutcome;

  const timestamp = nowWib_();
  if (pendingSigInfo) {
    const sigExt = pendingSigInfo.mime === 'image/jpeg' ? 'jpg' : (pendingSigInfo.mime === 'image/webp' ? 'webp' : 'png');
    const tree = getOrCreateProjectDriveTree_(settings, idOutcome.project);
    const savedSig = saveBase64FileToDrive_(tree.signatures, pendingSigInfo.b64, pendingSigInfo.mime, preSubId + '-' + pageKey + '-signature.' + sigExt, pendingSigInfo.bytes);
    delete payloadObj.signatureDataUrl;
    payloadObj.signatureStoredInDrive = true;
    payloadObj.signatureDriveFileId = savedSig.fileId;
    payloadObj.signatureUpdatedAt = timestamp;
    payloadJson = JSON.stringify(payloadObj);
    sigStoredInDrive = true;
  }

  const cellErr = assertCellSizeLimit_(payloadJson, 'formulir');
  if (cellErr) return errOut_('VALIDATION', cellErr);

  const clientName = sanitizeSingleLine_(body.clientName || preProject.client_name || '', 120);
  const registeredClientEmail = sanitizeSingleLine_(preProject.client_email || '', 120);
  const submittedClientEmail = sanitizeSingleLine_(body.clientEmail || preProject.client_email || '', 120);
  const clientEmail = submittedClientEmail;
  const summaryText = String(body.summaryText || '').trim().slice(0, 8000);

  const writeRes = withScriptLock_(function () {
    const project = findProjectByAccessToken_(sess.access_token);
    if (!project || !project.is_portal_active) return errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.');
    if (!validateClientPinVersion_(sess, project)) return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui.', { authExpired: true });
    if (project.project_config && project.project_config.is_archived) {
      return errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca). Hubungi studio untuk membuka kembali.');
    }
    if (project.active_pages[pageKey] !== true) return errOut_('VALIDATION', 'Halaman ini sedang dinonaktifkan oleh pengembang.');
    if (isCompletedStageOnServer_(project, pageKey)) {
      return errOut_('VALIDATION', 'Tahap ini sudah selesai dan menjadi arsip hanya-baca. Gunakan tombol Minta Perubahan agar perubahan tercatat sebagai revisi.');
    }

    if (pageKey === 'proposal' && mode === 'SUBMIT') {
      if (payloadObj.agreed !== true) {
        return errOut_('VALIDATION', 'Centang persetujuan Proposal & Syarat Ketentuan sebelum mengirim final.');
      }
      if (!pendingSigInfo && !sigStoredInDrive && !signatureName) {
        return errOut_('VALIDATION', 'Tanda tangan atau nama penandatangan wajib dilengkapi sebelum persetujuan final.');
      }
    }

    const curRev = (project.review_status && project.review_status[pageKey]) || {};
    if (pageKey === 'proposal' && isProposalFinalizedOnServer_(project)) {
      return errOut_('VALIDATION', 'Proposal sudah disetujui dan dikirim final sehingga tidak dapat diisi atau diubah kembali.');
    }
    if (SIGN_OFF_PAGES.indexOf(pageKey) !== -1 && String(curRev.status || '').toUpperCase() === 'APPROVED') {
      return errOut_('VALIDATION', 'Dokumen ini sudah disetujui dan terkunci.');
    }

    const ss = getPortalSpreadsheet_();
    const subSheet = ensureSheet_(ss, PORTAL_SHEETS.SUBMISSIONS, HEADERS_SUBMISSIONS);
    const sCol = getHeaderColMap_(subSheet, HEADERS_SUBMISSIONS);
    const keepCurStatus = curRev.status === 'REVISION_NEEDED' || curRev.status === 'APPROVED';
    const revStatus = mode === 'SUBMIT'
      ? 'PENDING_REVIEW'
      : (keepCurStatus ? curRev.status : 'DRAFT');
    const revNote = mode === 'SUBMIT' ? '' : (keepCurStatus ? (curRev.note || '') : '');
    const revAt = mode === 'SUBMIT' ? '' : (keepCurStatus ? (curRev.reviewed_at || '') : '');

    subSheet.appendRow(buildMappedRow_(subSheet, HEADERS_SUBMISSIONS, sCol, {
      submission_id: preSubId,
      project_id: project.project_id,
      page_key: pageKey,
      mode: mode,
      client_name: sanitizeSheetCell_(clientName),
      client_email: sanitizeSheetCell_(clientEmail),
      summary_text: sanitizeSheetCell_(summaryText),
      payload_json: payloadJson,
      signature_name: sanitizeSheetCell_(signatureName),
      submitted_at: timestamp,
      email_status: 'PENDING',
      telegram_status: 'PENDING',
      review_status: revStatus,
      review_note: sanitizeSheetCell_(revNote),
      reviewed_at: revAt
    }));
    const subRowNum = subSheet.getLastRow();

    upsertLatestState_(project.project_id, pageKey, mode, payloadJson, timestamp, revStatus, revNote, revAt);

    const projSheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
    if (projSheet) {
      const pCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
      if (mode === 'SUBMIT') {
        const revObj = Object.assign({}, project.review_status || {});
        revObj[pageKey] = { status: 'PENDING_REVIEW', note: '', reviewed_at: '' };
        projSheet.getRange(project.rowIndex, colIdx_(pCol, 'review_status_json', COL_AH_PROJECTS.REVIEW_STATUS_JSON) + 1).setValue(JSON.stringify(revObj));
        if (!String(project.client_email || '').trim() && clientEmail) {
          projSheet.getRange(project.rowIndex, colIdx_(pCol, 'client_email', COL_AH_PROJECTS.CLIENT_EMAIL) + 1).setValue(sanitizeSheetCell_(clientEmail));
        }
        const submittedWa = sanitizeSingleLine_((payloadObj && (payloadObj.wa || (payloadObj.fields && payloadObj.fields.WA_NUMBER))) || '', 40);
        const curCom = Object.assign({}, project.commercial || {});
        let comChanged = false;
        if (!String(curCom.client_wa || '').trim() && submittedWa) {
          curCom.client_wa = submittedWa;
          comChanged = true;
        }
        if (pageKey === 'proposal') {
          curCom.price_agreed = true;
          curCom.price_agreed_at = curCom.price_agreed_at || timestamp;
          curCom.price_agreed_by = curCom.price_agreed_by || signatureName || clientName || 'Proposal & Kesepakatan Disetujui';
          curCom.price_agreement_revoked = false;
          comChanged = true;
        }
        if (comChanged) {
          projSheet.getRange(project.rowIndex, colIdx_(pCol, 'commercial_json', COL_AH_PROJECTS.COMMERCIAL_JSON) + 1).setValue(JSON.stringify(curCom));
        }
      }
      projSheet.getRange(project.rowIndex, colIdx_(pCol, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(timestamp);
    }

    SpreadsheetApp.flush();
    return { ok: true, subRowNum: subRowNum, reviewStatus: revStatus, projectId: project.project_id };
  });

  if (!writeRes.ok) return writeRes;

  const info = {
    submissionId: preSubId,
    projectId: writeRes.projectId,
    pageKey: pageKey,
    mode: mode,
    clientName: clientName,
    clientEmail: registeredClientEmail,
    summaryText: summaryText,
    timestamp: timestamp,
    hasSignature: mode === 'SUBMIT' && Boolean(sigStoredInDrive || signatureName)
  };

  const emailStatus = sendSubmissionEmails_(settings, info);
  const tgStatus = (mode === 'SUBMIT' || asBool_(settings.TELEGRAM_ON_DRAFT, false))
    ? sendTelegramText_(settings, 'KIRIMAN ' + mode + ' [' + writeRes.projectId + ']\nHalaman: ' + (PAGE_LABELS[pageKey] || pageKey) + '\nKlien: ' + clientName)
    : 'SKIPPED_DRAFT';

  withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const subSheet = ss.getSheetByName(PORTAL_SHEETS.SUBMISSIONS);
    if (subSheet && subSheet.getLastRow() > 1) {
      const sCol = getHeaderColMap_(subSheet, HEADERS_SUBMISSIONS);
      const idIdx = colIdx_(sCol, 'submission_id', COL_AH_SUBMISSIONS.SUBMISSION_ID);
      const emailCol = colIdx_(sCol, 'email_status', COL_AH_SUBMISSIONS.EMAIL_STATUS) + 1;
      const tgCol = colIdx_(sCol, 'telegram_status', COL_AH_SUBMISSIONS.TELEGRAM_STATUS) + 1;
      const rows = subSheet.getDataRange().getValues();
      for (let i = rows.length - 1; i >= 1; i--) {
        if (asString_(rows[i][idIdx]).trim().toUpperCase() === preSubId) {
          subSheet.getRange(i + 1, emailCol).setValue(emailStatus);
          subSheet.getRange(i + 1, tgCol).setValue(tgStatus);
          SpreadsheetApp.flush();
          break;
        }
      }
    }
  });

  if (mode === 'SUBMIT' && (sigStoredInDrive || signatureName)) {
    recordDeveloperNotification_('signature_received',
      { project_id: writeRes.projectId, client_name: clientName },
      { page_key: pageKey, email_status: 'VIA_SUBMISSION_EMAIL' });
  }
  if (mode === 'SUBMIT' && openRevision) {
    writeProjectConfigField_(writeRes.projectId, function (cfg) {
      const log = normalizeDecisionLog_(cfg.decision_log);
      const idx = log.findIndex(function (d) { return d.id === openRevision.id; });
      if (idx >= 0) {
        log[idx].revision_status = 'DONE';
        log[idx].revision_done_at = nowWib_();
        cfg.decision_log = log;
      }
      return {};
    });
  }
  bumpSyncVersion_(writeRes.projectId);
  const refreshedProject = findProjectRow_(writeRes.projectId);
  const refreshedStates = refreshedProject ? getLatestStatesForProject_(refreshedProject.project_id, refreshedProject.active_pages, true) : {};
  const canRevealWa = isProposalAgreedForStudioWa_(refreshedProject, refreshedStates);
  const unlockedCom = refreshedProject ? withResolvedStudioCommercial_(refreshedProject.commercial, settings) : {};

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    sync_version: getSyncVersion_(writeRes.projectId),
    submission_id: preSubId,
    submitted_at: timestamp,
    review_status: writeRes.reviewStatus,
    signature_stored_in_drive: sigStoredInDrive,
    email_status: emailStatus,
    telegram_status: tgStatus,
    proposal_agreed_for_contact: canRevealWa,
    agency_email: resolvePrimaryStudioEmail_(settings),
    agency_whatsapp: canRevealWa ? sanitizeSingleLine_(settings.AGENCY_WHATSAPP || '', 32) : '',
    developer_contact: canRevealWa ? sanitizeSingleLine_(unlockedCom.developer_contact || settings.AGENCY_WHATSAPP || '', 32) : ''
  };
}

function reconcileLatestStateFromSubmissions_(ss, project, pageKey, forClientPortal) {
  const subSheet = ss.getSheetByName(PORTAL_SHEETS.SUBMISSIONS);
  const sCol = subSheet ? getHeaderColMap_(subSheet, HEADERS_SUBMISSIONS) : {};
  const sRows = (subSheet && subSheet.getLastRow() > 1) ? subSheet.getDataRange().getValues() : [];
  let latestSub = null;
  for (let i = sRows.length - 1; i >= 1; i--) {
    const pid = normalizeProjectId_(asString_(sRows[i][colIdx_(sCol, 'project_id', COL_AH_SUBMISSIONS.PROJECT_ID)]));
    const pk = asString_(sRows[i][colIdx_(sCol, 'page_key', COL_AH_SUBMISSIONS.PAGE_KEY)]).trim().toLowerCase();
    if (pid === project.project_id && pk === pageKey) {
      latestSub = {
        mode: (asString_(sRows[i][colIdx_(sCol, 'mode', COL_AH_SUBMISSIONS.MODE)]) || 'SUBMIT').trim().toUpperCase(),
        payload_json: asString_(sRows[i][colIdx_(sCol, 'payload_json', COL_AH_SUBMISSIONS.PAYLOAD_JSON)]) || '{}',
        submitted_at: asString_(sRows[i][colIdx_(sCol, 'submitted_at', COL_AH_SUBMISSIONS.SUBMITTED_AT)]),
        review_status: asString_(sRows[i][colIdx_(sCol, 'review_status', COL_AH_SUBMISSIONS.REVIEW_STATUS)]) || 'PENDING_REVIEW',
        review_note: asString_(sRows[i][colIdx_(sCol, 'review_note', COL_AH_SUBMISSIONS.REVIEW_NOTE)]),
        reviewed_at: asString_(sRows[i][colIdx_(sCol, 'reviewed_at', COL_AH_SUBMISSIONS.REVIEWED_AT)])
      };
      break;
    }
  }

  const latestSheet = ensureSheet_(ss, PORTAL_SHEETS.LATEST_STATE, HEADERS_LATEST);
  const lCol = getHeaderColMap_(latestSheet, HEADERS_LATEST);
  const stateKey = project.project_id + '__' + pageKey;
  let restoredState = null;

  if (latestSub) {
    upsertLatestState_(
      project.project_id,
      pageKey,
      latestSub.mode,
      latestSub.payload_json,
      latestSub.submitted_at,
      latestSub.review_status,
      latestSub.review_note,
      latestSub.reviewed_at
    );
    const parsed = parseJsonSafe_(latestSub.payload_json, {});
    if (forClientPortal && parsed && typeof parsed === 'object') {
      delete parsed.signatureDriveFileId;
    }
    restoredState = {
      mode: latestSub.mode,
      payload: parsed,
      updated_at: latestSub.submitted_at,
      review_status: latestSub.review_status,
      review_note: latestSub.review_note,
      reviewed_at: latestSub.reviewed_at
    };
  } else if (latestSheet.getLastRow() > 1) {
    const lRows = latestSheet.getDataRange().getValues();
    const lKeyIdx = colIdx_(lCol, 'state_key', COL_AH_LATEST.STATE_KEY);
    for (let i = lRows.length - 1; i >= 1; i--) {
      if (asString_(lRows[i][lKeyIdx]).trim() === stateKey) {
        latestSheet.deleteRow(i + 1);
      }
    }
  }

  const projSheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
  if (projSheet) {
    const pCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
    const revObj = Object.assign({}, project.review_status || {});
    if (latestSub) {
      revObj[pageKey] = {
        status: latestSub.review_status || (latestSub.mode === 'SUBMIT' ? 'PENDING_REVIEW' : 'DRAFT'),
        note: latestSub.review_note || '',
        reviewed_at: latestSub.reviewed_at || ''
      };
    } else {
      delete revObj[pageKey];
    }
    projSheet.getRange(project.rowIndex, colIdx_(pCol, 'review_status_json', COL_AH_PROJECTS.REVIEW_STATUS_JSON) + 1).setValue(JSON.stringify(revObj));
    projSheet.getRange(project.rowIndex, colIdx_(pCol, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(nowWib_());
  }

  return restoredState;
}

function handleDeleteClientDraft_(body) {
  const sess = verifyClientToken_(body.clientToken);
  if (!sess) {
    return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  }
  const pageKey = String(body.pageKey || body.page_key || '').trim().toLowerCase();
  if (VALID_PAGES.indexOf(pageKey) === -1 || pageKey === 'kickoff' || pageKey === 'invoice') {
    return errOut_('VALIDATION', 'Halaman draf tidak valid.');
  }

  const writeRes = withScriptLock_(function () {
    const project = findProjectByAccessToken_(sess.access_token);
    if (!project || !project.is_portal_active) {
      return errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.');
    }
    if (!validateClientPinVersion_(sess, project)) {
      return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang menggunakan PIN baru.', { authExpired: true });
    }
    if (project.project_config && project.project_config.is_archived) {
      return errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca). Hubungi studio untuk membuka kembali.');
    }
    if (project.active_pages[pageKey] !== true) {
      return errOut_('VALIDATION', 'Halaman ini sedang dinonaktifkan oleh pengembang.');
    }
    if (pageKey === 'proposal' && isProposalFinalizedOnServer_(project)) {
      return errOut_('VALIDATION', 'Proposal sudah disetujui dan dikirim final sehingga tidak dapat diubah atau dihapus.');
    }
    const existingRev = (project.review_status && project.review_status[pageKey]) || {};
    if (SIGN_OFF_PAGES.indexOf(pageKey) !== -1 && String(existingRev.status || '').toUpperCase() === 'APPROVED') {
      return errOut_('VALIDATION', 'Dokumen ini sudah disetujui dan terkunci.');
    }
    if (isCompletedStageOnServer_(project, pageKey)) {
      return errOut_('VALIDATION', 'Tahap ini sudah selesai dan menjadi arsip hanya-baca. Gunakan tombol Minta Perubahan agar perubahan tercatat sebagai revisi.');
    }

    const ss = getPortalSpreadsheet_();
    const latestSheet = ensureSheet_(ss, PORTAL_SHEETS.LATEST_STATE, HEADERS_LATEST);
    const lCol = getHeaderColMap_(latestSheet, HEADERS_LATEST);
    const lRows = latestSheet.getDataRange().getValues();
    const stateKey = project.project_id + '__' + pageKey;
    const lKeyIdx = colIdx_(lCol, 'state_key', COL_AH_LATEST.STATE_KEY);
    const lModeIdx = colIdx_(lCol, 'mode', COL_AH_LATEST.MODE);
    let currentLatestMode = '';
    for (let i = 1; i < lRows.length; i++) {
      if (asString_(lRows[i][lKeyIdx]).trim() === stateKey) {
        currentLatestMode = asString_(lRows[i][lModeIdx]).trim().toUpperCase();
        break;
      }
    }
    if (currentLatestMode !== 'DRAFT') {
      return errOut_('VALIDATION', 'Hanya draf yang belum dikirim final yang dapat dihapus.');
    }

    const subSheet = ss.getSheetByName(PORTAL_SHEETS.SUBMISSIONS);
    if (subSheet && subSheet.getLastRow() > 1) {
      const sCol = getHeaderColMap_(subSheet, HEADERS_SUBMISSIONS);
      const sRows = subSheet.getDataRange().getValues();
      const sPidIdx = colIdx_(sCol, 'project_id', COL_AH_SUBMISSIONS.PROJECT_ID);
      const sPageIdx = colIdx_(sCol, 'page_key', COL_AH_SUBMISSIONS.PAGE_KEY);
      const sModeIdx = colIdx_(sCol, 'mode', COL_AH_SUBMISSIONS.MODE);
      for (let i = sRows.length - 1; i >= 1; i--) {
        const pid = normalizeProjectId_(asString_(sRows[i][sPidIdx]));
        const pk = asString_(sRows[i][sPageIdx]).trim().toLowerCase();
        const md = asString_(sRows[i][sModeIdx]).trim().toUpperCase();
        if (pid === project.project_id && pk === pageKey) {
          if (md === 'SUBMIT') break;
          if (md === 'DRAFT') subSheet.deleteRow(i + 1);
        }
      }
    }

    const restoredState = reconcileLatestStateFromSubmissions_(ss, project, pageKey, true);
    SpreadsheetApp.flush();
    return { ok: true, projectId: project.project_id, restoredState: restoredState };
  });

  if (!writeRes.ok) return writeRes;
  bumpSyncVersion_(writeRes.projectId);
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION,
    sync_version: getSyncVersion_(writeRes.projectId),
    page_key: pageKey,
    restored_state: writeRes.restoredState
  };
}

function handleUploadClientAsset_(body) {
  const hasAdminTok = Boolean(String((body && body.adminToken) || '').trim());
  let isAdmin = false;
  let project = null;
  if (hasAdminTok) {
    if (!verifyAdminToken_(body.adminToken)) {
      return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
    }
    isAdmin = true;
    const pid = normalizeProjectId_(body.projectId || body.project_id);
    project = findProjectRow_(pid);
  } else {
    const sess = verifyClientToken_(body.clientToken);
    if (!sess) {
      return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
    }
    project = findProjectByAccessToken_(sess.access_token);
    if (project && !validateClientPinVersion_(sess, project)) {
      return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang.', { authExpired: true });
    }
  }

  if (!project || (!isAdmin && !project.is_portal_active)) {
    return errOut_('PORTAL_DISABLED', 'Proyek tidak ditemukan atau portal dinonaktifkan.');
  }
  if (project.project_config && project.project_config.is_archived) {
    return errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).');
  }

  const category = String(body.category || 'general').trim().toLowerCase() || 'general';
  if (VALID_ASSET_CATEGORIES.indexOf(category) === -1) {
    return errOut_('VALIDATION', 'Kategori aset tidak valid.');
  }
  if (!isAdmin && category === 'deliverable') {
    return errOut_('VALIDATION', 'Kategori deliverable hanya dapat diunggah oleh pengembang.');
  }
  if (!isAdmin) {
    if (category === 'payment_proof') {
      if (!hasActiveInvoiceStage_(project)) {
        return errOut_('VALIDATION', 'Halaman invoice sedang dinonaktifkan oleh pengembang.');
      }
    } else if (!project.active_pages || project.active_pages.data !== true) {
      return errOut_('VALIDATION', 'Halaman pengumpulan data & aset sedang dinonaktifkan.');
    } else if (isCompletedStageOnServer_(project, 'data')) {
      return errOut_('VALIDATION', 'Tahap pengumpulan data sudah selesai dan menjadi arsip hanya-baca. Gunakan tombol Minta Perubahan agar perubahan tercatat sebagai revisi.');
    }
  }

  const settings = getSettingsMap_();
  const maxMb = getClampedMaxUploadMb_(settings);
  let mimeType = String(body.mimeType || body.mime_type || '').trim().toLowerCase();
  const rawBase64 = String(body.base64Data || body.base64_data || '').trim();
  const dataPrefix = rawBase64.match(/^data:([^;]+);base64,/i);
  if (dataPrefix && !mimeType) mimeType = dataPrefix[1].toLowerCase();
  mimeType = inferUploadMime_(mimeType, body.fileName || body.file_name || '');

  if (!isAllowedUploadFile_(mimeType, body.fileName || body.file_name || '')) {
    return errOut_('VALIDATION', 'Format file tidak diizinkan. Unggah gambar, PDF, video, audio, atau dokumen kerja (maks. ' + maxMb + ' MB).');
  }
  if (!rawBase64) return errOut_('VALIDATION', 'Data file kosong.');
  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!cleanBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    return errOut_('VALIDATION', 'Format Base64 aset tidak valid.');
  }

  const maxBytes = maxMb * 1024 * 1024;
  if (Math.ceil(cleanBase64.length * 3 / 4) > maxBytes + 4) {
    return errOut_('VALIDATION', 'Ukuran file melebihi batas ' + maxMb + ' MB.');
  }

  let decodedBytes;
  try {
    decodedBytes = Utilities.base64Decode(cleanBase64);
  } catch (e) {
    return errOut_('VALIDATION', 'Gagal membaca data file Base64.');
  }
  if (decodedBytes.length > maxBytes) {
    return errOut_('VALIDATION', 'Ukuran file melebihi batas ' + maxMb + ' MB.');
  }
  if (!verifyMagicBytes_(decodedBytes, mimeType)) {
    return errOut_('VALIDATION', 'Isi file tidak cocok dengan format ' + mimeType + '.');
  }

  // Allocate asset ID under micro-lock before uploading to Drive
  const assetId = withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const assetSheet = ensureSheet_(ss, PORTAL_SHEETS.CLIENT_ASSETS, HEADERS_ASSETS);
    return nextMonthlySeqId_(assetSheet, COL_AH_ASSETS.ASSET_ID, 'AST');
  });

  const uploadedAt = nowWib_();
  const fileName = sanitizeFileName_(body.fileName || body.file_name || assetId, mimeType);
  const uploadedBy = sanitizeSingleLine_(body.uploadedBy || body.uploaded_by || (isAdmin ? 'Pengembang' : (project.client_name || 'Klien')), 80);

  let saved;
  try {
    const tree = getOrCreateProjectDriveTree_(settings, project);
    const destFolder = category === 'payment_proof' ? tree.invoices : (category === 'deliverable' ? tree.deliverables : tree.assets);
    saved = saveBase64FileToDrive_(destFolder, cleanBase64, mimeType, assetId + '-' + fileName, decodedBytes);
  } catch (err) {
    return errOut_('INTERNAL', 'Gagal menyimpan file ke Drive.');
  }

  withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const assetSheet = ensureSheet_(ss, PORTAL_SHEETS.CLIENT_ASSETS, HEADERS_ASSETS);
    const aCol = getHeaderColMap_(assetSheet, HEADERS_ASSETS);
    assetSheet.appendRow(buildMappedRow_(assetSheet, HEADERS_ASSETS, aCol, {
      asset_id: assetId,
      project_id: project.project_id,
      category: category,
      file_name: sanitizeSheetCell_(fileName),
      mime_type: mimeType,
      file_url: saved.fileUrl,
      drive_file_id: saved.fileId,
      uploaded_by: sanitizeSheetCell_(uploadedBy),
      uploaded_at: uploadedAt
    }));
    SpreadsheetApp.flush();
  });

  bumpSyncVersion_(project.project_id);

  const out = {
    ok: true,
    backend_version: BACKEND_VERSION,
    sync_version: getSyncVersion_(project.project_id),
    asset_id: assetId,
    category: category,
    file_name: fileName,
    mime_type: mimeType,
    uploaded_by: uploadedBy,
    uploaded_at: uploadedAt
  };
  if (isAdmin) {
    out.file_url = saved.fileUrl;
    out.view_url = saved.viewUrl;
    out.drive_file_id = saved.fileId;
  }
  return out;
}

function resolveAssetCaller_(body) {
  const hasAdminTok = Boolean(String((body && body.adminToken) || '').trim());
  let isAdmin = false;
  let project = null;
  if (hasAdminTok) {
    if (!verifyAdminToken_(body.adminToken)) {
      return { ok: false, err: errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true }) };
    }
    isAdmin = true;
    const pid = normalizeProjectId_(body.projectId || body.project_id);
    project = findProjectRow_(pid);
  } else {
    const sess = verifyClientToken_(body.clientToken);
    if (!sess) {
      return { ok: false, err: errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true }) };
    }
    project = findProjectByAccessToken_(sess.access_token);
    if (project && !validateClientPinVersion_(sess, project)) {
      return { ok: false, err: errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang.', { authExpired: true }) };
    }
  }
  if (!project || (!isAdmin && !project.is_portal_active)) {
    return { ok: false, err: errOut_('PORTAL_DISABLED', 'Proyek tidak ditemukan atau portal dinonaktifkan.') };
  }
  if (!isAdmin && project.project_config && project.project_config.is_archived) {
    return { ok: false, err: errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).') };
  }
  return { ok: true, isAdmin: isAdmin, project: project };
}

function handleUpdateClientAsset_(body) {
  const caller = resolveAssetCaller_(body);
  if (!caller.ok) return caller.err;
  const isAdmin = caller.isAdmin;
  const project = caller.project;

  const assetId = String(body.assetId || body.asset_id || '').trim().toUpperCase();
  if (!assetId) return errOut_('VALIDATION', 'ID aset wajib diisi.');

  const hasCat = body.category !== undefined && body.category !== null && String(body.category).trim() !== '';
  const targetCategory = hasCat ? String(body.category).trim().toLowerCase() : '';
  if (hasCat && VALID_ASSET_CATEGORIES.indexOf(targetCategory) === -1) {
    return errOut_('VALIDATION', 'Kategori aset tidak valid.');
  }
  if (!isAdmin && hasCat && (targetCategory === 'deliverable' || targetCategory === 'payment_proof')) {
    return errOut_('VALIDATION', 'Kategori ini hanya dapat dikelola oleh pengembang.');
  }

  const rawFileName = sanitizeSingleLine_(body.fileName || body.file_name || '', 120);
  if (!rawFileName && !hasCat) {
    return errOut_('VALIDATION', 'Nama berkas atau kategori baru wajib diisi.');
  }

  const writeRes = withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.CLIENT_ASSETS, HEADERS_ASSETS);
    const col = getHeaderColMap_(sheet, HEADERS_ASSETS);
    const rows = sheet.getDataRange().getValues();
    const idIdx = colIdx_(col, 'asset_id', COL_AH_ASSETS.ASSET_ID);
    const pidIdx = colIdx_(col, 'project_id', COL_AH_ASSETS.PROJECT_ID);
    const catIdx = colIdx_(col, 'category', COL_AH_ASSETS.CATEGORY);
    const nameIdx = colIdx_(col, 'file_name', COL_AH_ASSETS.FILE_NAME);
    const mimeIdx = colIdx_(col, 'mime_type', COL_AH_ASSETS.MIME_TYPE);
    const urlIdx = colIdx_(col, 'file_url', COL_AH_ASSETS.FILE_URL);
    const driveIdx = colIdx_(col, 'drive_file_id', COL_AH_ASSETS.DRIVE_FILE_ID);
    const byIdx = colIdx_(col, 'uploaded_by', COL_AH_ASSETS.UPLOADED_BY);
    const atIdx = colIdx_(col, 'uploaded_at', COL_AH_ASSETS.UPLOADED_AT);

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (asString_(r[idIdx]).trim().toUpperCase() === assetId && normalizeProjectId_(asString_(r[pidIdx])) === project.project_id) {
        const curCat = (asString_(r[catIdx]).trim().toLowerCase() || 'general');
        if (!isAdmin && (curCat === 'deliverable' || curCat === 'payment_proof')) {
          return errOut_('VALIDATION', 'Berkas ini hanya dapat diubah oleh pengembang.');
        }
        if (!isAdmin && (!project.active_pages || project.active_pages.data !== true)) {
          return errOut_('VALIDATION', 'Halaman pengumpulan data & aset sedang dinonaktifkan.');
        }
        const nextCat = hasCat ? targetCategory : curCat;
        const mime = asString_(r[mimeIdx]).trim();
        const curName = asString_(r[nameIdx]).trim();
        const nextName = rawFileName ? sanitizeFileName_(rawFileName, mime) : curName;
        sheet.getRange(i + 1, catIdx + 1).setValue(nextCat);
        sheet.getRange(i + 1, nameIdx + 1).setValue(sanitizeSheetCell_(nextName));
        SpreadsheetApp.flush();
        const driveFileId = asString_(r[driveIdx]).trim();
        const fileUrl = asString_(r[urlIdx]).trim();
        return {
          ok: true,
          driveFileId: driveFileId,
          asset: {
            asset_id: assetId,
            project_id: project.project_id,
            category: nextCat,
            file_name: nextName,
            mime_type: mime,
            uploaded_by: asString_(r[byIdx]),
            uploaded_at: asString_(r[atIdx]),
            file_url: isAdmin ? fileUrl : undefined,
            view_url: isAdmin ? (driveFileId ? ('https://drive.google.com/file/d/' + driveFileId + '/view') : fileUrl) : undefined,
            drive_file_id: isAdmin ? driveFileId : undefined
          }
        };
      }
    }
    return errOut_('NOT_FOUND', 'Aset tidak ditemukan pada proyek ini.');
  });

  if (!writeRes.ok) return writeRes;
  if (writeRes.driveFileId && writeRes.asset && writeRes.asset.file_name) {
    try {
      DriveApp.getFileById(writeRes.driveFileId).setName(assetId + '-' + writeRes.asset.file_name);
    } catch (e) {
      // Best effort rename on Drive
    }
  }
  bumpSyncVersion_(project.project_id);
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION,
    sync_version: getSyncVersion_(project.project_id),
    asset: writeRes.asset
  };
}

function handleDeleteClientAsset_(body) {
  const caller = resolveAssetCaller_(body);
  if (!caller.ok) return caller.err;
  const isAdmin = caller.isAdmin;
  const project = caller.project;

  const assetId = String(body.assetId || body.asset_id || '').trim().toUpperCase();
  if (!assetId) return errOut_('VALIDATION', 'ID aset wajib diisi.');

  const writeRes = withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.CLIENT_ASSETS, HEADERS_ASSETS);
    const col = getHeaderColMap_(sheet, HEADERS_ASSETS);
    const rows = sheet.getDataRange().getValues();
    const idIdx = colIdx_(col, 'asset_id', COL_AH_ASSETS.ASSET_ID);
    const pidIdx = colIdx_(col, 'project_id', COL_AH_ASSETS.PROJECT_ID);
    const catIdx = colIdx_(col, 'category', COL_AH_ASSETS.CATEGORY);
    const driveIdx = colIdx_(col, 'drive_file_id', COL_AH_ASSETS.DRIVE_FILE_ID);

    for (let i = rows.length - 1; i >= 1; i--) {
      if (asString_(rows[i][idIdx]).trim().toUpperCase() === assetId && normalizeProjectId_(asString_(rows[i][pidIdx])) === project.project_id) {
        const curCat = (asString_(rows[i][catIdx]).trim().toLowerCase() || 'general');
        if (!isAdmin && (curCat === 'deliverable' || curCat === 'payment_proof')) {
          return errOut_('VALIDATION', 'Berkas ini hanya dapat dihapus oleh pengembang.');
        }
        if (!isAdmin && (!project.active_pages || project.active_pages.data !== true)) {
          return errOut_('VALIDATION', 'Halaman pengumpulan data & aset sedang dinonaktifkan.');
        }
        const driveFileId = asString_(rows[i][driveIdx]).trim();
        sheet.deleteRow(i + 1);
        SpreadsheetApp.flush();
        return { ok: true, driveFileId: driveFileId };
      }
    }
    return errOut_('NOT_FOUND', 'Aset tidak ditemukan pada proyek ini.');
  });

  if (!writeRes.ok) return writeRes;
  if (writeRes.driveFileId) {
    try {
      DriveApp.getFileById(writeRes.driveFileId).setTrashed(true);
    } catch (e) {
      // Best effort trash on Drive
    }
  }
  bumpSyncVersion_(project.project_id);
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION,
    sync_version: getSyncVersion_(project.project_id),
    deleted_asset_id: assetId
  };
}

function handleSubmitInvoicePayment_(body) {
  const sess = verifyClientToken_(body.clientToken);
  if (!sess) {
    return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  }

  const invoiceNo = String(body.invoiceNo || body.invoice_no || '').trim().toUpperCase();
  const paymentProofAssetId = String(body.paymentProofAssetId || body.payment_proof_asset_id || '').trim().toUpperCase();
  const rawProofUrl = String(body.paymentProofUrl || body.payment_proof_url || '').trim();
  const keepExistingProof = Boolean(body.keepExistingProof);
  const clientNote = sanitizeSingleLine_(body.clientNote || body.client_note || '', 500);

  if (!invoiceNo) return errOut_('VALIDATION', 'Nomor invoice wajib diisi.');

  const settings = getSettingsMap_();
  let resolvedProofUrl = '';
  if (paymentProofAssetId) {
    const assets = getAssetsForProject_(sess.project_id, false);
    for (let i = 0; i < assets.length; i++) {
      if (assets[i].asset_id.toUpperCase() === paymentProofAssetId && assets[i].category === 'payment_proof') {
        resolvedProofUrl = assets[i].view_url || assets[i].file_url;
        break;
      }
    }
    if (!resolvedProofUrl) {
      return errOut_('VALIDATION', 'Aset bukti pembayaran tidak ditemukan pada proyek ini.');
    }
  } else if (rawProofUrl) {
    resolvedProofUrl = sanitizeHttpUrl_(rawProofUrl, false);
    if (!resolvedProofUrl) {
      return errOut_('VALIDATION', 'URL bukti pembayaran harus menggunakan tautan http:// atau https:// yang valid.');
    }
  } else if (!keepExistingProof) {
    return errOut_('VALIDATION', 'Bukti pembayaran wajib dilampirkan.');
  }

  const writeRes = withScriptLock_(function () {
    const project = findProjectByAccessToken_(sess.access_token);
    if (!project || !project.is_portal_active) {
      return errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.');
    }
    if (!validateClientPinVersion_(sess, project)) {
      return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang.', { authExpired: true });
    }
    if (project.project_config && project.project_config.is_archived) {
      return errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).');
    }
    if (!hasActiveInvoiceStage_(project)) {
      return errOut_('VALIDATION', 'Halaman invoice sedang dinonaktifkan oleh pengembang.');
    }
    if (!isProjectPriceAgreedServer_(project)) {
      return errOut_('VALIDATION', 'Kesepakatan harga proyek harus dikonfirmasi terlebih dahulu sebelum mengirim bukti pembayaran.');
    }

    const ss = getPortalSpreadsheet_();
    const invSheet = ensureSheet_(ss, PORTAL_SHEETS.INVOICES, HEADERS_INVOICES);
    const col = getHeaderColMap_(invSheet, HEADERS_INVOICES);
    const rows = invSheet.getDataRange().getValues();
    let targetRow = -1;
    let currentInv = null;

    for (let i = 1; i < rows.length; i++) {
      const mapped = mapInvoiceRow_(rows[i], col);
      if (mapped.invoice_no === invoiceNo && mapped.project_id === project.project_id) {
        targetRow = i + 1;
        currentInv = mapped;
        break;
      }
    }

    if (targetRow === -1 || !currentInv) {
      return errOut_('NOT_FOUND', 'Invoice tidak ditemukan pada proyek ini.');
    }
    if (['UNPAID', 'OVERDUE', 'VERIFYING'].indexOf(currentInv.status) === -1) {
      return errOut_('VALIDATION', 'Konfirmasi pembayaran tidak dapat dikirim untuk invoice berstatus ' + currentInv.status + '.');
    }

    const finalProofUrl = resolvedProofUrl || String(currentInv.payment_proof_url || '').trim();
    if (!finalProofUrl) {
      return errOut_('VALIDATION', 'Bukti pembayaran belum tersedia. Unggah berkas atau isi URL bukti transfer.');
    }

    const now = nowWib_();
    invSheet.getRange(targetRow, colIdx_(col, 'status', COL_AH_INVOICES.STATUS) + 1).setValue('VERIFYING');
    invSheet.getRange(targetRow, colIdx_(col, 'payment_proof_url', COL_AH_INVOICES.PAYMENT_PROOF_URL) + 1).setValue(finalProofUrl);
    invSheet.getRange(targetRow, colIdx_(col, 'client_note', COL_AH_INVOICES.CLIENT_NOTE) + 1).setValue(sanitizeSheetCell_(clientNote));
    invSheet.getRange(targetRow, colIdx_(col, 'updated_at', COL_AH_INVOICES.UPDATED_AT) + 1).setValue(now);
    const verifyingRecord = Object.assign({}, currentInv, { status: 'VERIFYING' });
    syncInvoiceToProjectMilestones_(ss, project, verifyingRecord, { term_code: '', preserveExistingEnabled: true });
    SpreadsheetApp.flush();

    return {
      ok: true,
      project_id: project.project_id,
      invTitle: currentInv.title,
      grandTotal: currentInv.grand_total,
      proofUrl: finalProofUrl,
      updated_at: now
    };
  });

  if (!writeRes.ok) return writeRes;

  const finalProof = writeRes.proofUrl || resolvedProofUrl;
  const adminEmail = resolveAdminEmail_(settings);
  let emailStatus = 'DISABLED';
  if (asBool_(settings.EMAIL_ENABLED, true) && adminEmail) {
    try {
      MailApp.sendEmail({
        to: adminEmail,
        subject: '[' + sanitizeAgencyName_(settings.AGENCY_NAME) + '] Bukti Bayar ' + invoiceNo + ' (' + formatIdr_(writeRes.grandTotal) + ')',
        body: 'Klien mengirim bukti pembayaran untuk invoice ' + invoiceNo + ' (' + sanitizeSingleLine_(writeRes.invTitle, 120) + ')\nNominal: ' + formatIdr_(writeRes.grandTotal) + '\nBukti: ' + finalProof + '\nCatatan: ' + (clientNote || '-')
      });
      emailStatus = 'SENT';
    } catch (e) {
      emailStatus = 'ERROR: ' + e.message;
    }
  }

  const tgStatus = sendTelegramText_(
    settings,
    'KONFIRMASI BAYAR ' + invoiceNo + ' (' + formatIdr_(writeRes.grandTotal) + ')\nProyek: ' + writeRes.project_id + '\nBukti: ' + finalProof
  );

  bumpSyncVersion_(writeRes.project_id);

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    sync_version: getSyncVersion_(writeRes.project_id),
    invoice_no: invoiceNo,
    status: 'VERIFYING',
    updated_at: writeRes.updated_at,
    has_payment_proof: true,
    email_status: emailStatus,
    telegram_status: tgStatus
  };
}

function handleDeleteInvoicePaymentProof_(body) {
  const sess = verifyClientToken_(body.clientToken);
  if (!sess) {
    return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  }
  const invoiceNo = String(body.invoiceNo || body.invoice_no || '').trim().toUpperCase();
  if (!invoiceNo) return errOut_('VALIDATION', 'Nomor invoice wajib diisi.');

  const todayIso = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  const writeRes = withScriptLock_(function () {
    const project = findProjectByAccessToken_(sess.access_token);
    if (!project || !project.is_portal_active) {
      return errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.');
    }
    if (!validateClientPinVersion_(sess, project)) {
      return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang.', { authExpired: true });
    }
    if (project.project_config && project.project_config.is_archived) {
      return errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).');
    }
    if (!hasActiveInvoiceStage_(project)) {
      return errOut_('VALIDATION', 'Halaman invoice sedang dinonaktifkan oleh pengembang.');
    }

    const ss = getPortalSpreadsheet_();
    const invSheet = ensureSheet_(ss, PORTAL_SHEETS.INVOICES, HEADERS_INVOICES);
    const col = getHeaderColMap_(invSheet, HEADERS_INVOICES);
    const rows = invSheet.getDataRange().getValues();
    let targetRow = -1;
    let currentInv = null;
    for (let i = 1; i < rows.length; i++) {
      const mapped = mapInvoiceRow_(rows[i], col);
      if (mapped.invoice_no === invoiceNo && mapped.project_id === project.project_id) {
        targetRow = i + 1;
        currentInv = mapped;
        break;
      }
    }
    if (targetRow === -1 || !currentInv) {
      return errOut_('NOT_FOUND', 'Invoice tidak ditemukan pada proyek ini.');
    }
    if (currentInv.status === 'DRAFT' || currentInv.status === 'PAID' || currentInv.status === 'VOID') {
      return errOut_('VALIDATION', 'Bukti bayar untuk invoice berstatus ' + currentInv.status + ' tidak dapat dihapus.');
    }

    const oldProofUrl = String(currentInv.payment_proof_url || '').trim();
    let nextStatus = currentInv.status;
    if (currentInv.status === 'VERIFYING') {
      const dueStr = String(currentInv.due_date || '').trim().slice(0, 10);
      nextStatus = (/^\d{4}-\d{2}-\d{2}$/.test(dueStr) && dueStr < todayIso) ? 'OVERDUE' : 'UNPAID';
    }
    const now = nowWib_();
    invSheet.getRange(targetRow, colIdx_(col, 'status', COL_AH_INVOICES.STATUS) + 1).setValue(nextStatus);
    invSheet.getRange(targetRow, colIdx_(col, 'payment_proof_url', COL_AH_INVOICES.PAYMENT_PROOF_URL) + 1).setValue('');
    invSheet.getRange(targetRow, colIdx_(col, 'client_note', COL_AH_INVOICES.CLIENT_NOTE) + 1).setValue('');
    invSheet.getRange(targetRow, colIdx_(col, 'updated_at', COL_AH_INVOICES.UPDATED_AT) + 1).setValue(now);

    const trashedDriveIds = [];
    if (oldProofUrl) {
      const assetSheet = ss.getSheetByName(PORTAL_SHEETS.CLIENT_ASSETS);
      if (assetSheet && assetSheet.getLastRow() > 1) {
        const aCol = getHeaderColMap_(assetSheet, HEADERS_ASSETS);
        const aRows = assetSheet.getDataRange().getValues();
        const aPidIdx = colIdx_(aCol, 'project_id', COL_AH_ASSETS.PROJECT_ID);
        const aCatIdx = colIdx_(aCol, 'category', COL_AH_ASSETS.CATEGORY);
        const aUrlIdx = colIdx_(aCol, 'file_url', COL_AH_ASSETS.FILE_URL);
        const aDriveIdx = colIdx_(aCol, 'drive_file_id', COL_AH_ASSETS.DRIVE_FILE_ID);
        for (let i = aRows.length - 1; i >= 1; i--) {
          const pid = normalizeProjectId_(asString_(aRows[i][aPidIdx]));
          const cat = asString_(aRows[i][aCatIdx]).trim().toLowerCase();
          const url = asString_(aRows[i][aUrlIdx]).trim();
          const driveId = asString_(aRows[i][aDriveIdx]).trim();
          const viewUrl = driveId ? ('https://drive.google.com/file/d/' + driveId + '/view') : url;
          if (pid === project.project_id && cat === 'payment_proof' && (url === oldProofUrl || viewUrl === oldProofUrl)) {
            if (driveId) trashedDriveIds.push(driveId);
            assetSheet.deleteRow(i + 1);
          }
        }
      }
    }

    syncInvoiceToProjectMilestones_(ss, project, Object.assign({}, currentInv, { status: nextStatus }), { term_code: '', preserveExistingEnabled: true });
    SpreadsheetApp.flush();

    return {
      ok: true,
      project_id: project.project_id,
      nextStatus: nextStatus,
      updated_at: now,
      trashedDriveIds: trashedDriveIds
    };
  });

  if (!writeRes.ok) return writeRes;
  (writeRes.trashedDriveIds || []).forEach(function (fid) {
    try { DriveApp.getFileById(fid).setTrashed(true); } catch (e) { }
  });
  bumpSyncVersion_(writeRes.project_id);

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION,
    sync_version: getSyncVersion_(writeRes.project_id),
    invoice_no: invoiceNo,
    status: writeRes.nextStatus,
    has_payment_proof: false,
    payment_proof_name: '',
    client_note: '',
    updated_at: writeRes.updated_at
  };
}

function handleConfirmClientPriceAgreement_(body) {
  const sess = verifyClientToken_(body.clientToken);
  if (!sess) {
    return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  }
  const clientNameOverride = sanitizeSingleLine_(body.clientName || '', 120);
  const settings = getSettingsMap_();

  const writeRes = withScriptLock_(function () {
    const project = findProjectByAccessToken_(sess.access_token);
    if (!project || !project.is_portal_active) return errOut_('PORTAL_DISABLED', 'Portal proyek dinonaktifkan.');
    if (!validateClientPinVersion_(sess, project)) return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui.', { authExpired: true });
    if (project.project_config && project.project_config.is_archived) {
      return errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca).');
    }
    if (!hasActiveInvoiceStage_(project)) return errOut_('VALIDATION', 'Halaman Tagihan & Invoice sedang dinonaktifkan.');

    const resolvedCom = withResolvedStudioCommercial_(project.commercial, settings);
    const digits = String(resolvedCom.package_price || '').replace(/[^\d]/g, '');
    const numericPrice = digits ? Number(digits) : 0;
    if (!(numericPrice > 0)) {
      return errOut_('VALIDATION', 'Nominal harga/biaya proyek belum ditetapkan oleh tim studio.');
    }

    const now = nowWib_();
    // Pilihan add-on berbayar klien (r190): hanya yang ditawarkan
    // developer + berharga > 0 yang sah; total proposal/invoice =
    // harga paket dasar + add-on terpilih. Sekali tercatat, pilihan
    // tidak berubah diam-diam lewat persetujuan ulang.
    const cfgAddon = normalizeAddonOffer_(
      (project.project_config || {}).addon_offer, settings);
    let addonOfferOut = cfgAddon;
    if (cfgAddon.configured && !cfgAddon.selected_at && Array.isArray(body.addon_selected)) {
      const wanted = body.addon_selected.map(function (k) { return asString_(k).trim(); });
      const invalid = wanted.filter(function (k) {
        return !(cfgAddon.items[k] && cfgAddon.items[k].offered && cfgAddon.items[k].price > 0);
      });
      if (invalid.length) {
        return errOut_('VALIDATION', 'Pilihan tambahan tidak tersedia: ' + invalid.join(', '));
      }
      const selected = wanted.filter(function (k, i) { return wanted.indexOf(k) === i; });
      const addonTotal = selected.reduce(function (sum, k) { return sum + cfgAddon.items[k].price; }, 0);
      const baseDigits = String(resolvedCom.base_package_price || '').replace(/[^\d]/g, '');
      const basePrice = baseDigits ? Number(baseDigits) : numericPrice;
      resolvedCom.base_package_price = formatIdr_(basePrice);
      resolvedCom.addon_total = addonTotal;
      resolvedCom.package_price = formatIdr_(basePrice + addonTotal);
      cfgAddon.selected = selected;
      cfgAddon.selected_at = now;
      cfgAddon.selected_by = clientNameOverride || project.client_name || 'Klien';
      addonOfferOut = cfgAddon;
      const ssCfg = getPortalSpreadsheet_();
      const projSheetCfg = ensureSheet_(ssCfg, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
      const pColCfg = getHeaderColMap_(projSheetCfg, HEADERS_PROJECTS);
      const nextCfg = Object.assign({}, project.project_config || {}, { addon_offer: cfgAddon });
      nextCfg.decision_log = normalizeDecisionLog_(nextCfg.decision_log);
      nextCfg.decision_log.unshift({
        id: 'DEC-' + Date.now().toString(36).toUpperCase(),
        date: now.slice(0, 10),
        request: 'Pilihan paket panduan & add-on: panduan dasar ' +
          (cfgAddon.guide_included ? 'gratis termasuk' : 'tidak termasuk') +
          (selected.length
            ? '; add-on dipilih: ' + selected.map(function (k) {
                return ADDON_LABELS_ID_[k] + ' (' + formatIdr_(cfgAddon.items[k].price) + ')';
              }).join(', ')
            : '; tanpa add-on berbayar'),
        requester: cfgAddon.selected_by,
        decision: 'APPROVED',
        reason: 'Dipilih klien saat menyetujui kesepakatan harga; total ' + resolvedCom.package_price + '.',
        page_key: 'proposal', recorded_by: 'Klien', recorded_at: now,
        updated_by: '', updated_at: '', scope_part: '', revision_status: '',
        revision_opened_at: '', revision_done_at: ''
      });
      projSheetCfg.getRange(project.rowIndex,
        colIdx_(pColCfg, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1)
        .setValue(JSON.stringify(nextCfg));
    }
    resolvedCom.price_agreed = true;
    resolvedCom.price_agreed_at = now;
    resolvedCom.price_agreed_by = clientNameOverride || project.client_name || 'Klien';
    resolvedCom.price_agreement_revoked = false;

    const ss = getPortalSpreadsheet_();
    const projSheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
    const pCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
    projSheet.getRange(project.rowIndex, colIdx_(pCol, 'commercial_json', COL_AH_PROJECTS.COMMERCIAL_JSON) + 1).setValue(JSON.stringify(resolvedCom));
    projSheet.getRange(project.rowIndex, colIdx_(pCol, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
    SpreadsheetApp.flush();

    return { ok: true, project_id: project.project_id, commercial: resolvedCom, addon_offer: addonOfferOut, now: now };
  });

  if (!writeRes.ok) return writeRes;

  try {
    const adminEmail = resolveAdminEmail_(settings);
    if (asBool_(settings.EMAIL_ENABLED, true) && adminEmail) {
      MailApp.sendEmail({
        to: adminEmail,
        subject: '[' + sanitizeAgencyName_(settings.AGENCY_NAME) + '] Kesepakatan Harga Disetujui (' + writeRes.project_id + ')',
        body: 'Klien menyetujui kesepakatan harga/biaya proyek ' + writeRes.project_id + ': ' + (writeRes.commercial.package_price || '-') + '\nOleh: ' + writeRes.commercial.price_agreed_by + '\nWaktu: ' + writeRes.now + ' WIB'
      });
    }
    sendTelegramText_(settings, 'KESEPAKATAN HARGA DISETUJUI [' + writeRes.project_id + ']\nNilai: ' + (writeRes.commercial.package_price || '-') + '\nOleh: ' + writeRes.commercial.price_agreed_by);
  } catch (e) { }

  const syncVer = bumpSyncVersion_(writeRes.project_id);
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    sync_version: syncVer,
    commercial: writeRes.commercial,
    addon_offer: writeRes.addon_offer || null,
    agreed_at: writeRes.now
  };
}

/* Admin Endpoints */

function handleAdminOverview_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  // Cache singkat keyed by sync_version: login + refresh berurutan tidak
  // membangun overview dari nol; tulisan apa pun menaikkan sync_version
  // sehingga cache lama tidak terpakai. TTL pendek sebagai pengaman.
  const overviewCacheKey = 'admin_overview_' + getSyncVersion_('admin') + '_' + BACKEND_REVISION;
  try {
    const cached = CacheService.getScriptCache().get(overviewCacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.ok) return parsed;
    }
  } catch (e) { /* cache opsional */ }
  const overview = buildAdminOverview_();
  try {
    const raw = JSON.stringify(overview);
    if (raw.length < 95000) CacheService.getScriptCache().put(overviewCacheKey, raw, 45);
  } catch (e) { /* payload besar: lewati cache */ }
  return overview;
}
function buildAdminOverview_() {

  const ss = getPortalSpreadsheet_();
  const props = PropertiesService.getScriptProperties();
  const settings = getSettingsMap_();
  const blueprints = getAllBlueprints_();
  const invites = getAllInvites_();
  const leads = getAllLeads_();

  const projectsSheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
  const overviewMeta = getLatestProjectOverviewMeta_(ss);
  const propModeByPid = overviewMeta.proposalModes;
  const submittedBrandByPid = overviewMeta.submittedBrands;
  const allInvoices = getInvoicesForProject_('*', true, false);
  const invsByPid = {};
  for (let ivIdx = 0; ivIdx < allInvoices.length; ivIdx++) {
    const iv = allInvoices[ivIdx];
    if (iv && iv.project_id) {
      if (!invsByPid[iv.project_id]) invsByPid[iv.project_id] = [];
      invsByPid[iv.project_id].push(iv);
    }
  }
  const leadsByReqId = {};
  for (let lIdx = 0; lIdx < leads.length; lIdx++) {
    const ld = leads[lIdx];
    if (ld && ld.request_id && ld.client_wa) {
      leadsByReqId[String(ld.request_id).trim().toUpperCase()] = sanitizeSingleLine_(ld.client_wa, 40);
    }
  }
  const projects = [];
  if (projectsSheet && projectsSheet.getLastRow() > 0) {
    const pCol = getHeaderColMap_(projectsSheet, HEADERS_PROJECTS);
    const projRows = projectsSheet.getDataRange().getValues();
    for (let i = 1; i < projRows.length; i++) {
      const r = projRows[i];
      const pidRaw = asString_(r[colIdx_(pCol, 'project_id', COL_AH_PROJECTS.PROJECT_ID)]).trim();
      if (!pidRaw) continue;
      const bpId = asString_(r[colIdx_(pCol, 'blueprint_id', COL_AH_PROJECTS.BLUEPRINT_ID)]).trim() || 'COMPANY_PROFILE';
      let bp = blueprints[0] || getDefaultBlueprintsSeed_()[0];
      for (let b = 0; b < blueprints.length; b++) {
        if (blueprints[b].blueprint_id === normalizeBlueprintId_(bpId)) {
          bp = blueprints[b];
          break;
        }
      }
      const mapped = mapProjectRow_(r, i + 1, pCol, bp);
      const projInvs = invsByPid[mapped.project_id] || [];
      reconcileMissingInvoicesInMemory_(mapped, projInvs);
      const resolvedCommercial = withResolvedStudioCommercial_(mapped.commercial, settings);
      const reqLookup = String(mapped.source_request_id || '').trim().toUpperCase();
      const resolvedClientWa = sanitizeSingleLine_(resolvedCommercial.client_wa || leadsByReqId[reqLookup] || '', 40);
      if (resolvedClientWa && !resolvedCommercial.client_wa) resolvedCommercial.client_wa = resolvedClientWa;
      const subBrandInfo = submittedBrandByPid[mapped.project_id] || null;
      const brandAudit = computeProjectBrandAudit_(
        mapped,
        subBrandInfo ? subBrandInfo.name : '',
        subBrandInfo ? subBrandInfo.source : ''
      );
      projects.push({
        project_id: mapped.project_id,
        source_request_id: mapped.source_request_id,
        blueprint_id: mapped.blueprint_id,
        client_name: mapped.client_name,
        brand_name: brandAudit.brand_name,
        submitted_brand_name: brandAudit.submitted_brand_name,
        submitted_brand_source: brandAudit.submitted_brand_source,
        brand_mismatch: brandAudit.brand_mismatch,
        slug_aliases: brandAudit.slug_aliases,
        client_email: mapped.client_email,
        client_wa: resolvedClientWa,
        access_token: mapped.access_token,
        has_access_pin: Boolean(mapped.access_pin_hash),
        magic_link: magicLinkStatus_(mapped),
        is_portal_active: mapped.is_portal_active,
        is_archived: Boolean(mapped.project_config && mapped.project_config.is_archived),
        archived_at: (mapped.project_config && mapped.project_config.archived_at) || '',
        margin_notes: (mapped.project_config && Array.isArray(mapped.project_config.margin_notes)) ? mapped.project_config.margin_notes : [],
        active_pages: mapped.active_pages,
        commercial: resolvedCommercial,
        project_config: mapped.project_config,
        milestones: mapped.milestones,
        review_status: mapped.review_status,
        proposal_finalized: isProposalFinalizedOnServer_(mapped, propModeByPid[mapped.project_id] || ''),
        drive_folder_id: mapped.drive_folder_id,
        updated_at: mapped.updated_at
      });
    }
  }

  // Read only last 100 submission rows without fetching massive historical PAYLOAD_JSON
  const submissions = [];
  const subSheet = ss.getSheetByName(PORTAL_SHEETS.SUBMISSIONS);
  if (subSheet && subSheet.getLastRow() > 1) {
    const sCol = getHeaderColMap_(subSheet, HEADERS_SUBMISSIONS);
    const lastRow = subSheet.getLastRow();
    const startRow = 2;
    const numRows = lastRow - startRow + 1;
    const subRows = subSheet.getRange(startRow, 1, numRows, subSheet.getLastColumn()).getValues();
    for (let i = subRows.length - 1; i >= 0; i--) {
      const r = subRows[i];
      const subId = asString_(r[colIdx_(sCol, 'submission_id', COL_AH_SUBMISSIONS.SUBMISSION_ID)]).trim();
      if (!subId) continue;
      submissions.push({
        submission_id: subId,
        project_id: normalizeProjectId_(asString_(r[colIdx_(sCol, 'project_id', COL_AH_SUBMISSIONS.PROJECT_ID)])),
        page_key: asString_(r[colIdx_(sCol, 'page_key', COL_AH_SUBMISSIONS.PAGE_KEY)]),
        mode: asString_(r[colIdx_(sCol, 'mode', COL_AH_SUBMISSIONS.MODE)]),
        client_name: asString_(r[colIdx_(sCol, 'client_name', COL_AH_SUBMISSIONS.CLIENT_NAME)]),
        client_email: asString_(r[colIdx_(sCol, 'client_email', COL_AH_SUBMISSIONS.CLIENT_EMAIL)]),
        summary_text: asString_(r[colIdx_(sCol, 'summary_text', COL_AH_SUBMISSIONS.SUMMARY_TEXT)]),
        signature_name: asString_(r[colIdx_(sCol, 'signature_name', COL_AH_SUBMISSIONS.SIGNATURE_NAME)]),
        submitted_at: asString_(r[colIdx_(sCol, 'submitted_at', COL_AH_SUBMISSIONS.SUBMITTED_AT)]),
        email_status: asString_(r[colIdx_(sCol, 'email_status', COL_AH_SUBMISSIONS.EMAIL_STATUS)]),
        telegram_status: asString_(r[colIdx_(sCol, 'telegram_status', COL_AH_SUBMISSIONS.TELEGRAM_STATUS)]),
        review_status: asString_(r[colIdx_(sCol, 'review_status', COL_AH_SUBMISSIONS.REVIEW_STATUS)]) || 'PENDING_REVIEW',
        review_note: asString_(r[colIdx_(sCol, 'review_note', COL_AH_SUBMISSIONS.REVIEW_NOTE)]),
        reviewed_at: asString_(r[colIdx_(sCol, 'reviewed_at', COL_AH_SUBMISSIONS.REVIEWED_AT)])
      });
    }
  }

  // Pengingat stale tanpa cron: dihitung dari data overview ini saja.
  const clientNumbers = getClientNumbers_(settings);
  const staleQueue = computeStaleQueue_(leads, submissions, allInvoices, null, clientNumbers.stale_threshold_business_days);
  // Flag per item untuk badge di workspace pengembang. stale_queue.oldest
  // dibatasi 10, jadi flag dihitung ulang per item agar tidak ada yang lolos.
  leads.forEach(function (l) {
    l.age_business_days = businessDaysSinceWib_(l.created_at);
    l.is_stale = ['NEW','FOLLOW_UP'].indexOf(String(l.status || '').toUpperCase()) !== -1 && l.age_business_days !== null && l.age_business_days > clientNumbers.stale_threshold_business_days;
  });
  submissions.forEach(function (s) {
    s.age_business_days = businessDaysSinceWib_(s.submitted_at);
    s.is_stale = String(s.mode || '').toUpperCase() === 'SUBMIT' &&
      String(s.review_status || '').toUpperCase() === 'PENDING_REVIEW' &&
      s.age_business_days !== null && s.age_business_days > clientNumbers.stale_threshold_business_days;
  });
  allInvoices.forEach(function (inv) {
    const status = String(inv.status || '').toUpperCase();
    const since = status === 'VERIFYING' ? (inv.updated_at || inv.created_at || inv.issue_date) : inv.due_date;
    inv.age_business_days = businessDaysSinceWib_(since);
    inv.is_stale = (status === 'VERIFYING' && inv.age_business_days !== null && inv.age_business_days > clientNumbers.stale_threshold_business_days) ||
      ((status === 'UNPAID' || status === 'OVERDUE') && inv.age_business_days !== null && inv.age_business_days > clientNumbers.stale_threshold_business_days);
  });

  const rootDriveId = String(settings.ROOT_DRIVE_FOLDER_ID || DEFAULT_ROOT_DRIVE_FOLDER_ID).trim() || DEFAULT_ROOT_DRIVE_FOLDER_ID;
  const clientDocsRootId = resolveClientDocsRootIdForOverview_(settings);
  const developerBankJson = settings.DEVELOPER_BANK_JSON || JSON.stringify(defaultDeveloperBank_());
  const ssUrl = getPortalSpreadsheetUrl_(ss);
  const ssId = (ss && ss.getId) ? String(ss.getId() || DEFAULT_SPREADSHEET_ID) : DEFAULT_SPREADSHEET_ID;

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION,
    sync_version: getSyncVersion_('admin'),
    spreadsheet_url: ssUrl,
    root_drive_url: clientDocsRootId ? 'https://drive.google.com/drive/folders/' + clientDocsRootId : '',
    dev_drive_url: 'https://drive.google.com/drive/folders/' + rootDriveId,
    client_docs_root_folder_name: CLIENT_DOCS_ROOT_FOLDER_NAME,
    client_docs_root_folder_id: clientDocsRootId,
    client_docs_root_url: clientDocsRootId ? 'https://drive.google.com/drive/folders/' + clientDocsRootId : '',
    resolved_admin_email: resolveAdminEmail_(settings),
    settings: {
      AGENCY_NAME: sanitizeAgencyName_(settings.AGENCY_NAME),
      AGENCY_TAGLINE: sanitizeSingleLine_(settings.AGENCY_TAGLINE || 'Client Request & Project Delivery Portal', 120),
      AGENCY_WHATSAPP: sanitizeSingleLine_(settings.AGENCY_WHATSAPP || '', 32),
      ROOT_DRIVE_FOLDER_ID: rootDriveId,
      CLIENT_DOCS_ROOT_FOLDER_ID: clientDocsRootId,
      CLIENT_DOCS_ROOT_FOLDER_NAME: CLIENT_DOCS_ROOT_FOLDER_NAME,
      SPREADSHEET_ID: ssId,
      SPREADSHEET_URL: ssUrl,
      PUBLIC_REQUEST_ENABLED: asBool_(settings.PUBLIC_REQUEST_ENABLED, true),
      has_public_passcode: Boolean(props.getProperty(PROP_KEYS.PASSCODE_HASH)),
      EMAIL_ENABLED: asBool_(settings.EMAIL_ENABLED, true),
      ADMIN_EMAIL: settings.ADMIN_EMAIL || '',
      EMAIL_CLIENT_COPY: asBool_(settings.EMAIL_CLIENT_COPY, true),
      EMAIL_ON_DRAFT: asBool_(settings.EMAIL_ON_DRAFT, false),
      TELEGRAM_ENABLED: asBool_(settings.TELEGRAM_ENABLED, false),
      has_telegram_token: Boolean(props.getProperty(PROP_KEYS.TELEGRAM_BOT_TOKEN)),
      TELEGRAM_CHAT_ID: settings.TELEGRAM_CHAT_ID || '',
      TELEGRAM_ON_DRAFT: asBool_(settings.TELEGRAM_ON_DRAFT, false),
      MAX_UPLOAD_MB: getClampedMaxUploadMb_(settings),
      SLA_RESPONSE_BUSINESS_DAYS: clientNumbers.sla_response_business_days,
      SLA_REVIEW_BUSINESS_DAYS: clientNumbers.sla_review_business_days,
      PROPOSAL_VALIDITY_DAYS: clientNumbers.proposal_validity_days,
      CLIENT_SESSION_MAX_HOURS: clientNumbers.client_session_max_hours,
      STALE_THRESHOLD_BUSINESS_DAYS: clientNumbers.stale_threshold_business_days,
      MAGIC_LINK_VALIDITY_DAYS: clientNumbers.magic_link_validity_days,
      WA_TEMPLATES: resolveWaTemplates_(settings.WA_TEMPLATES_JSON),
      WA_GREETING_NAME_ID: resolveWaGreetingNames_(settings).id,
      WA_GREETING_NAME_EN: resolveWaGreetingNames_(settings).en,
      DOCUMENT_ABOUT_ID: resolveDocumentAbout_(settings).id,
      DOCUMENT_ABOUT_EN: resolveDocumentAbout_(settings).en,
      DOCUMENT_NUMBER_PREFIX: resolveDocumentSettings_(settings).document_number_prefix,
      PAYMENT_SAFETY_ID: resolveDocumentSettings_(settings).payment_safety_id,
      PAYMENT_SAFETY_EN: resolveDocumentSettings_(settings).payment_safety_en,
      DEVELOPER_BANK_JSON: developerBankJson,
      developer_bank: parseJsonSafe_(developerBankJson, defaultDeveloperBank_())
    },
    blueprints: blueprints,
    invites: invites.map(function (iv) {
      return {
        invite_code: iv.invite_code,
        prospect_name: iv.prospect_name,
        prospect_email: iv.prospect_email,
        prospect_wa: iv.prospect_wa,
        preset_blueprint_id: iv.preset_blueprint_id,
        custom_note: iv.custom_note,
        status: iv.status,
        created_at: iv.created_at,
        used_at: iv.used_at,
        invite_token: iv.invite_token,
        has_invite_pin: Boolean(iv.has_invite_pin)
      };
    }),
    leads: leads,
    projects: projects,
    submissions: submissions,
    invoices: allInvoices,
    stale_queue: staleQueue,
    developer_notifications: getDeveloperNotifications_(settings).slice().reverse(),
    developer_notification_triggers: developerNotificationTriggerStatus_(),
    holiday_mode: holidayModeState_(settings),
    renewal_reminders: evaluateRenewalReminders_(projects),
    notification_summary: buildNotificationSummary_('morning', '', { settings: settings, projects: projects, invoices: allInvoices }),
    assets: getAssetsForProject_('*', false)
  };
}

function handleAdminGetSyncStatus_(body) {
  if (!verifyAdminToken_(body.adminToken, true)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION,
    sync_version: getSyncVersion_('admin'),
    server_time: nowWib_()
  };
}

function handleAdminPreviewPortal_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id);
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  const project = findProjectRow_(projectId);
  if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.', { notFound: true });
  const settings = getSettingsMap_();
  return buildPortalPayload_(settings, project, body.page || '', true);
}

function handleAdminResetClientPin_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id);
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');

  const customPin = body.newPin !== undefined ? String(body.newPin || '').trim() : '';
  if (customPin && (customPin.length < 6 || customPin.length > MAX_PIN_CHARS)) {
    return errOut_('VALIDATION', 'PIN klien harus 6 hingga ' + MAX_PIN_CHARS + ' karakter.');
  }

  return withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');

    const rawPin = customPin || generatePinCode_(6);
    const salt = generateRandomHex_(16);
    const hash = hashPinWithPepper_(rawPin, salt, HASH_ITERATIONS);
    const now = nowWib_();

    const ss = getPortalSpreadsheet_();
    const projSheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
    const col = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
    projSheet.getRange(project.rowIndex, colIdx_(col, 'access_pin', COL_AH_PROJECTS.ACCESS_PIN) + 1).setValue('');
    projSheet.getRange(project.rowIndex, colIdx_(col, 'access_pin_salt', COL_AH_PROJECTS.ACCESS_PIN_SALT) + 1).setValue(salt);
    projSheet.getRange(project.rowIndex, colIdx_(col, 'access_pin_hash', COL_AH_PROJECTS.ACCESS_PIN_HASH) + 1).setValue(hash);
    projSheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
    SpreadsheetApp.flush();

    clearAuthFailures_('lock_prj_' + project.project_id);
    if (project.access_token) {
      clearAuthFailures_('lock_prj_' + sha256Hex_(project.access_token).slice(0, 24));
    }

    bumpSyncVersion_(project.project_id);

    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      project_id: project.project_id,
      generated_client_pin: rawPin,
      has_access_pin: true
    };
  });
}

function handleAdminGenerateMagicLink_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id);
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  let page = String(body.page || '').trim().toLowerCase();
  if (MAGIC_LINK_PAGES.indexOf(page) < 0) page = 'kickoff';

  return withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    if (!project.is_portal_active) {
      return errOut_('PORTAL_DISABLED', 'Portal proyek ini sedang dinonaktifkan. Aktifkan dulu sebelum membuat magic link.');
    }
    const settings = getSettingsMap_();
    // Manual setup from developer workspace may choose a duration per link
    // (1 hour..30 days). Automatic WA buttons omit it and keep the editable
    // global default. Values are clamped server-side either way.
    const rawHours = body.validityHours !== undefined ? body.validityHours : body.validity_hours;
    const rawDays = body.validityDays !== undefined ? body.validityDays : body.validity_days;
    let validityHours;
    if (rawHours !== undefined && rawHours !== null && rawHours !== '') {
      validityHours = Math.min(720, Math.max(1, Math.round(Number(rawHours) || 0)));
    } else if (rawDays !== undefined && rawDays !== null && rawDays !== '') {
      validityHours = Math.min(720, Math.max(24, Math.round(Number(rawDays) || 0) * 24));
    } else {
      validityHours = getClientNumbers_(settings).magic_link_validity_days * 24;
    }
    const validityDays = validityHours / 24;
    const replaceExisting = body.replaceExisting === true || body.replace_existing === true ||
      String(body.mode || '').toLowerCase() === 'replace';
    const token = generateRandomHex_(32);
    const nowMs = Date.now();
    const existing = magicLinksOf_(project.magic_link);
    const activeExisting = existing.filter(function (l) {
      return !l.revoked_at_ms && l.expires_at_ms > nowMs;
    });
    if (!replaceExisting && activeExisting.length >= 20) {
      return errOut_('VALIDATION', 'Sudah ada 20 magic link aktif. Cabut link lama atau pilih mode Ganti semua link aktif.');
    }
    let replacedCount = 0;
    let replacedVer = '';
    if (replaceExisting && activeExisting.length) {
      existing.forEach(function (l) {
        if (!l.revoked_at_ms && l.expires_at_ms > nowMs) { l.revoked_at_ms = nowMs; replacedCount += 1; }
      });
      replacedVer = magicLinkVer_(activeExisting[activeExisting.length - 1]);
    }
    const newLink = {
      hash: sha256Hex_(token),
      page: page,
      created_at_ms: nowMs,
      expires_at_ms: nowMs + validityHours * 60 * 60 * 1000,
      revoked_at_ms: 0
    };
    // Default add mode: earlier valid links stay alive. Replace mode above
    // revoked them first (undoable via replaced_magic_link_ver). Prune old
    // expired/revoked records so the column stays bounded (max 20).
    const kept = existing.filter(function (l) {
      return l.expires_at_ms > nowMs - 7 * 24 * 60 * 60 * 1000;
    }).slice(-19);
    kept.push(newLink);
    const rec = Object.assign({}, newLink, { links: kept });
    writeMagicLinkRecord_(project, rec);
    bumpSyncVersion_(project.project_id);
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      backend_rev: BACKEND_REVISION,
      project_id: project.project_id,
      magic_token: token,
      magic_link_page: page,
      magic_link_created_at_ms: rec.created_at_ms,
      magic_link_expires_at_ms: rec.expires_at_ms,
      magic_link_validity_days: validityDays,
      magic_link_validity_hours: validityHours,
      magic_link_mode: replaceExisting ? 'replace' : 'add',
      replaced_magic_link_count: replacedCount,
      replaced_magic_link_ver: replacedVer,
      magic_link: magicLinkStatus_({ magic_link: rec })
    };
  });
}

function handleAdminRevokeMagicLink_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id);
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');

  return withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    const links = magicLinksOf_(project.magic_link);
    if (!links.length || links.every(function (l) { return Boolean(l.revoked_at_ms); })) {
      return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
        project_id: project.project_id, magic_link: magicLinkStatus_(project) };
    }
    const revokedAt = Date.now();
    links.forEach(function (l) { if (!l.revoked_at_ms) l.revoked_at_ms = revokedAt; });
    const rec = Object.assign({}, links[links.length - 1], { links: links });
    writeMagicLinkRecord_(project, rec);
    bumpSyncVersion_(project.project_id);
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      backend_rev: BACKEND_REVISION,
      project_id: project.project_id,
      magic_link_ver: magicLinkVer_(rec),
      magic_link: magicLinkStatus_({ magic_link: rec })
    };
  });
}

function handleAdminRestoreMagicLink_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id);
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  const ver = String(body.magicLinkVer || body.magic_link_ver || '').trim();

  return withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    const links = magicLinksOf_(project.magic_link);
    const nowMs = Date.now();
    const matched = ver ? links.filter(function (l) {
      return l.revoked_at_ms && l.expires_at_ms > nowMs &&
        constantTimeEqual_(ver, magicLinkVer_(l));
    })[0] : null;
    if (!matched) {
      return errOut_('VALIDATION', 'Link lama sudah tidak bisa dipulihkan. Buat magic link baru.');
    }
    links.forEach(function (l) {
      if (l.revoked_at_ms === matched.revoked_at_ms && l.expires_at_ms > nowMs) l.revoked_at_ms = 0;
    });
    const rec = Object.assign({}, links[links.length - 1], { links: links });
    writeMagicLinkRecord_(project, rec);
    bumpSyncVersion_(project.project_id);
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      backend_rev: BACKEND_REVISION,
      project_id: project.project_id,
      magic_link: magicLinkStatus_({ magic_link: rec })
    };
  });
}

function handleAdminCreateInvite_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  return withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.INVITES, HEADERS_INVITES);
    const col = getHeaderColMap_(sheet, HEADERS_INVITES);
    const code = nextMonthlySeqId_(sheet, colIdx_(col, 'invite_code', COL_AH_INVITES.INVITE_CODE), 'INVREQ');
    const inviteToken = generateRandomHex_(16);
    const inv = body.invite || {};
    const rawCustomPin = inv.invite_pin !== undefined ? String(inv.invite_pin || '').trim() : '';
    const customInvPin = rawCustomPin.replace(/[^\dA-Za-z]/g, '').slice(0, 12);
    if (rawCustomPin && customInvPin.length < 4) {
      return errOut_('VALIDATION', 'PIN undangan minimal 4 karakter alfanumerik.');
    }
    const invitePin = customInvPin.length >= 4 ? customInvPin : generatePinCode_(6);
    const hashedInvitePin = hashInvitePinRecord_(invitePin);
    const now = nowWib_();
    sheet.appendRow(buildMappedRow_(sheet, HEADERS_INVITES, col, {
      invite_code: code,
      prospect_name: sanitizeSheetCell_(sanitizeSingleLine_(inv.prospect_name || '', 120)),
      prospect_email: sanitizeSheetCell_(sanitizeSingleLine_(inv.prospect_email || '', 120)),
      prospect_wa: sanitizeSheetCell_(sanitizeSingleLine_(inv.prospect_wa || '', 40)),
      preset_blueprint_id: normalizeBlueprintId_(inv.preset_blueprint_id || '') || 'COMPANY_PROFILE',
      custom_note: sanitizeSheetCell_(String(inv.custom_note || '').trim().slice(0, 1000)),
      status: 'OPEN',
      created_at: now,
      used_at: '',
      invite_token: inviteToken,
      invite_pin: hashedInvitePin
    }));
    SpreadsheetApp.flush();
    bumpSyncVersion_('__ADMIN_ONLY__');
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      invite_code: code,
      invite_token: inviteToken,
      invite_pin: invitePin,
      has_invite_pin: true,
      created_at: now
    };
  });
}

function handleAdminUpdateInvite_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const inv = body.invite || body;
  const inviteCode = String(body.inviteCode || inv.invite_code || '').trim().toUpperCase();
  if (!inviteCode) return errOut_('VALIDATION', 'Kode undangan wajib diisi.');

  return withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.INVITES, HEADERS_INVITES);
    const col = getHeaderColMap_(sheet, HEADERS_INVITES);
    const rows = sheet.getDataRange().getValues();
    const codeIdx = colIdx_(col, 'invite_code', COL_AH_INVITES.INVITE_CODE);
    const nameIdx = colIdx_(col, 'prospect_name', COL_AH_INVITES.PROSPECT_NAME);
    const emailIdx = colIdx_(col, 'prospect_email', COL_AH_INVITES.PROSPECT_EMAIL);
    const waIdx = colIdx_(col, 'prospect_wa', COL_AH_INVITES.PROSPECT_WA);
    const bpIdx = colIdx_(col, 'preset_blueprint_id', COL_AH_INVITES.PRESET_BLUEPRINT_ID);
    const noteIdx = colIdx_(col, 'custom_note', COL_AH_INVITES.CUSTOM_NOTE);
    const statusIdx = colIdx_(col, 'status', COL_AH_INVITES.STATUS);

    for (let i = 1; i < rows.length; i++) {
      if (asString_(rows[i][codeIdx]).trim().toUpperCase() === inviteCode) {
        const curStatus = (asString_(rows[i][statusIdx]) || 'OPEN').trim().toUpperCase();
        let nextStatus = curStatus;
        if (inv.status && curStatus !== 'USED') {
          const reqStatus = String(inv.status).trim().toUpperCase();
          if (reqStatus === 'OPEN' || reqStatus === 'EXPIRED') nextStatus = reqStatus;
        }
        sheet.getRange(i + 1, nameIdx + 1).setValue(sanitizeSheetCell_(sanitizeSingleLine_(inv.prospect_name !== undefined ? inv.prospect_name : rows[i][nameIdx], 120)));
        sheet.getRange(i + 1, emailIdx + 1).setValue(sanitizeSheetCell_(sanitizeSingleLine_(inv.prospect_email !== undefined ? inv.prospect_email : rows[i][emailIdx], 120)));
        sheet.getRange(i + 1, waIdx + 1).setValue(sanitizeSheetCell_(sanitizeSingleLine_(inv.prospect_wa !== undefined ? inv.prospect_wa : rows[i][waIdx], 40)));
        sheet.getRange(i + 1, bpIdx + 1).setValue(normalizeBlueprintId_(inv.preset_blueprint_id !== undefined ? inv.preset_blueprint_id : rows[i][bpIdx]) || 'COMPANY_PROFILE');
        sheet.getRange(i + 1, noteIdx + 1).setValue(sanitizeSheetCell_(String(inv.custom_note !== undefined ? inv.custom_note : rows[i][noteIdx]).trim().slice(0, 1000)));
        sheet.getRange(i + 1, statusIdx + 1).setValue(nextStatus);
        SpreadsheetApp.flush();
        bumpSyncVersion_('__ADMIN_ONLY__');
        return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION, invite_code: inviteCode, status: nextStatus };
      }
    }
    return errOut_('NOT_FOUND', 'Undangan tidak ditemukan.');
  });
}

function handleAdminDeleteInvite_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const inviteCode = String(body.inviteCode || body.invite_code || '').trim().toUpperCase();
  if (!inviteCode) return errOut_('VALIDATION', 'Kode undangan wajib diisi.');

  return withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.INVITES, HEADERS_INVITES);
    const col = getHeaderColMap_(sheet, HEADERS_INVITES);
    const rows = sheet.getDataRange().getValues();
    const codeIdx = colIdx_(col, 'invite_code', COL_AH_INVITES.INVITE_CODE);
    for (let i = rows.length - 1; i >= 1; i--) {
      if (asString_(rows[i][codeIdx]).trim().toUpperCase() === inviteCode) {
        sheet.deleteRow(i + 1);
        SpreadsheetApp.flush();
        bumpSyncVersion_('__ADMIN_ONLY__');
        return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION, deleted_invite_code: inviteCode };
      }
    }
    return errOut_('NOT_FOUND', 'Undangan tidak ditemukan.');
  });
}

function handleAdminUpdateLeadStatus_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const requestId = String(body.requestId || '').trim().toUpperCase();
  const status = String(body.status || '').trim().toUpperCase();
  if (!requestId) return errOut_('VALIDATION', 'ID permintaan wajib diisi.');
  if (VALID_LEAD_STATUSES.indexOf(status) === -1) {
    return errOut_('VALIDATION', 'Status lead tidak valid.');
  }

  return withScriptLock_(function () {
    const lead = findLeadRow_(requestId);
    if (!lead) return errOut_('NOT_FOUND', 'Permintaan tidak ditemukan.');
    if (lead.converted_project_id && status !== 'CONVERTED') {
      return errOut_('VALIDATION', 'Lead sudah dikonversi ke proyek ' + lead.converted_project_id + '.');
    }
    if (status === 'CONVERTED' && !lead.converted_project_id) {
      return errOut_('VALIDATION', 'Gunakan tombol Konversi ke Proyek untuk mengubah status ke CONVERTED.');
    }

    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.LEADS, HEADERS_LEADS);
    const col = getHeaderColMap_(sheet, HEADERS_LEADS);
    sheet.getRange(lead.rowIndex, colIdx_(col, 'status', COL_AH_LEADS.STATUS) + 1).setValue(status);
    SpreadsheetApp.flush();
    bumpSyncVersion_('__ADMIN_ONLY__');
    return { ok: true, backend_version: BACKEND_VERSION, request_id: requestId, status: status };
  });
}

function handleAdminUpdateLead_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const lData = body.lead || body;
  const requestId = String(body.requestId || lData.request_id || '').trim().toUpperCase();
  if (!requestId) return errOut_('VALIDATION', 'ID permintaan wajib diisi.');

  const clientName = sanitizeSingleLine_(lData.client_name || lData.clientName || '', 120);
  const briefSummary = String(lData.brief_summary !== undefined ? lData.brief_summary : (lData.briefSummary || '')).trim().slice(0, 4000);
  if (!clientName) return errOut_('VALIDATION', 'Nama calon klien wajib diisi.');
  if (!briefSummary) return errOut_('VALIDATION', 'Ringkasan kebutuhan proyek wajib diisi.');

  return withScriptLock_(function () {
    const lead = findLeadRow_(requestId);
    if (!lead) return errOut_('NOT_FOUND', 'Permintaan tidak ditemukan.');

    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.LEADS, HEADERS_LEADS);
    const col = getHeaderColMap_(sheet, HEADERS_LEADS);

    const companyName = sanitizeSingleLine_(lData.company_name !== undefined ? lData.company_name : lead.company_name, 120);
    const clientEmail = sanitizeSingleLine_(lData.client_email !== undefined ? lData.client_email : lead.client_email, 120);
    const clientWa = sanitizeSingleLine_(lData.client_wa !== undefined ? lData.client_wa : lead.client_wa, 40);
    const blueprintId = normalizeBlueprintId_(lData.blueprint_id !== undefined ? lData.blueprint_id : lead.blueprint_id) || 'COMPANY_PROFILE';
    const projectType = sanitizeSingleLine_(lData.project_type !== undefined ? lData.project_type : lead.project_type, 120) || lead.project_type;
    const targetDeadline = sanitizeSingleLine_(lData.target_deadline !== undefined ? lData.target_deadline : lead.target_deadline, 40);
    const nextPayload = Object.assign({}, lead.payload || {});
    if (lData.goals !== undefined) nextPayload.goals = String(lData.goals || '').trim().slice(0, 1000);
    if (lData.reference_urls !== undefined) nextPayload.reference_urls = String(lData.reference_urls || '').trim().slice(0, 1000);
    if (lData.existing_domain !== undefined) nextPayload.existing_domain = sanitizeSingleLine_(lData.existing_domain || '', 200);
    if (lData.industry !== undefined) nextPayload.industry = sanitizeSingleLine_(lData.industry || '', 120);
    nextPayload.is_custom_service = blueprintId === 'CUSTOM_BLANK';

    const payloadJson = JSON.stringify(nextPayload);
    const sizeErr = assertCellSizeLimit_(payloadJson, 'detail permintaan');
    if (sizeErr) return errOut_('VALIDATION', sizeErr);

    sheet.getRange(lead.rowIndex, colIdx_(col, 'client_name', COL_AH_LEADS.CLIENT_NAME) + 1).setValue(sanitizeSheetCell_(clientName));
    sheet.getRange(lead.rowIndex, colIdx_(col, 'company_name', COL_AH_LEADS.COMPANY_NAME) + 1).setValue(sanitizeSheetCell_(companyName));
    sheet.getRange(lead.rowIndex, colIdx_(col, 'client_email', COL_AH_LEADS.CLIENT_EMAIL) + 1).setValue(sanitizeSheetCell_(clientEmail));
    sheet.getRange(lead.rowIndex, colIdx_(col, 'client_wa', COL_AH_LEADS.CLIENT_WA) + 1).setValue(sanitizeSheetCell_(clientWa));
    sheet.getRange(lead.rowIndex, colIdx_(col, 'project_type', COL_AH_LEADS.PROJECT_TYPE) + 1).setValue(sanitizeSheetCell_(projectType));
    sheet.getRange(lead.rowIndex, colIdx_(col, 'blueprint_id', COL_AH_LEADS.BLUEPRINT_ID) + 1).setValue(blueprintId);
    sheet.getRange(lead.rowIndex, colIdx_(col, 'target_deadline', COL_AH_LEADS.TARGET_DEADLINE) + 1).setValue(sanitizeSheetCell_(targetDeadline));
    sheet.getRange(lead.rowIndex, colIdx_(col, 'brief_summary', COL_AH_LEADS.BRIEF_SUMMARY) + 1).setValue(sanitizeSheetCell_(briefSummary));
    sheet.getRange(lead.rowIndex, colIdx_(col, 'payload_json', COL_AH_LEADS.PAYLOAD_JSON) + 1).setValue(payloadJson);
    SpreadsheetApp.flush();
    bumpSyncVersion_('__ADMIN_ONLY__');

    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      backend_rev: BACKEND_REVISION,
      lead: Object.assign({}, lead, {
        client_name: clientName,
        company_name: companyName,
        client_email: clientEmail,
        client_wa: clientWa,
        project_type: projectType,
        blueprint_id: blueprintId,
        target_deadline: targetDeadline,
        brief_summary: briefSummary,
        payload: nextPayload
      })
    };
  });
}

function handleAdminDeleteLead_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const requestId = String(body.requestId || body.request_id || '').trim().toUpperCase();
  if (!requestId) return errOut_('VALIDATION', 'ID permintaan wajib diisi.');

  return withScriptLock_(function () {
    const lead = findLeadRow_(requestId);
    if (!lead) return errOut_('NOT_FOUND', 'Permintaan tidak ditemukan.');
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.LEADS, HEADERS_LEADS);
    sheet.deleteRow(lead.rowIndex);
    SpreadsheetApp.flush();
    bumpSyncVersion_('__ADMIN_ONLY__');
    return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION, deleted_request_id: requestId };
  });
}

function handleAdminConvertLeadToProject_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }

  const requestId = String(body.requestId || '').trim().toUpperCase();
  if (!requestId) return errOut_('VALIDATION', 'ID permintaan wajib diisi.');

  const opts = body.options || {};
  const customPin = opts.access_pin !== undefined ? String(opts.access_pin || '').trim() : '';
  if (customPin && customPin.length < 6) {
    return errOut_('VALIDATION', 'PIN klien minimal 6 karakter.');
  }

  const settings = getSettingsMap_();

  const preLock = withScriptLock_(function () {
    const lead = findLeadRow_(requestId);
    if (!lead) return errOut_('NOT_FOUND', 'Permintaan tidak ditemukan.');
    if (lead.converted_project_id) {
      const existingProj = findProjectRow_(lead.converted_project_id);
      return {
        ok: true,
        already_converted: true,
        project_id: lead.converted_project_id,
        access_token: existingProj ? existingProj.access_token : '',
        active_pages: existingProj ? existingProj.active_pages : normalizeActivePages_(null)
      };
    }

    const ss = getPortalSpreadsheet_();
    const projSheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
    const leadSheet = ensureSheet_(ss, PORTAL_SHEETS.LEADS, HEADERS_LEADS);

    let projectId = '';
    if (opts.project_id && String(opts.project_id).trim()) {
      projectId = normalizeProjectId_(opts.project_id);
      if (!projectId) return errOut_('VALIDATION', 'Format kode proyek tidak valid.');
      if (findProjectRow_(projectId)) {
        return errOut_('CONFLICT', 'Kode proyek ' + projectId + ' sudah digunakan. Gunakan kode lain.');
      }
    } else {
      projectId = nextMonthlySeqId_(projSheet, COL_AH_PROJECTS.PROJECT_ID, 'PRJ');
    }

    const bpId = normalizeBlueprintId_(opts.blueprint_id || lead.blueprint_id || '') || 'COMPANY_PROFILE';
    if (!blueprintExists_(bpId)) return errOut_('VALIDATION', 'Template layanan tidak dikenali.');
    if (lead.client_email && !isValidEmail_(lead.client_email)) return errOut_('VALIDATION', 'Email klien pada lead tidak valid. Perbaiki dulu sebelum konversi.');
    const bp = findBlueprintById_(bpId);
    const now = nowWib_();
    const journeyForConvert = blueprintJourney_(bp);
    const activePages = journeyForConvert
      ? normalizeActivePages_(activePagesForBlueprint_(bp))
      : normalizeActivePages_(opts.active_pages || activePagesForBlueprint_(bp));
    const commercial = {
      sow_number: 'SOW/' + projectId + '/' + yearWib_(),
      developer_name: sanitizeAgencyName_(settings.AGENCY_NAME),
      developer_contact: sanitizeSingleLine_(settings.AGENCY_WHATSAPP || '', 32),
      client_wa: sanitizeSingleLine_(lead.client_wa || '', 40),
      package_price: sanitizeSingleLine_((function () {
        const asked = sanitizeSingleLine_(opts.package_price || '', 80);
        const total = journeyForConvert ? pricingLinesTotal_(journeyForConvert.pricing_lines) : 0;
        // Total hanya dari rincian yang developer isi sendiri; bila
        // belum diisi, tetap teks discovery, tidak ada angka karangan.
        if (total > 0 && (!asked || asked === bp.default_price ||
            /ditentukan setelah discovery/i.test(asked))) return formatIdr_(total);
        return asked || bp.default_price || 'Ditentukan Setelah Discovery Brief';
      })(), 80),
      dp_percent: sanitizeSingleLine_(opts.dp_percent || bp.default_dp_percent || 'DP 50% / Pelunasan 50%', 80),
      timeline_note: sanitizeSingleLine_(opts.timeline_note || lead.target_deadline || bp.default_timeline || 'Menyesuaikan Hasil Discovery Brief', 120),
      payment_terms: String(opts.payment_terms || (
        '1. Pembayaran dilakukan sesuai tahapan dan nominal resmi pada halaman Tagihan & Invoice.\n' +
        '2. Pengerjaan proyek dimulai setelah tahap Uang Muka (DP) terverifikasi.\n' +
        '3. Penambahan fitur besar atau perubahan di luar ruang lingkup proposal dicatat melalui halaman Permintaan Perubahan dan disepakati bersama terlebih dahulu.\n' +
        '4. Pelunasan wajib diselesaikan sebelum serah terima akhir hasil layanan, kecuali disepakati lain secara tertulis.'
      )).trim().slice(0, 1000),
      brief_notes: lead.brief_summary || '',
      price_agreed: false
    };
    const projectConfig = buildProjectConfigFromBlueprint_(bp);
    projectConfig.project_language = normalizeProjectLanguage_(opts.project_language || opts.language);
    const leadPayload = (lead.payload && typeof lead.payload === 'object') ? lead.payload : {};
    if (leadPayload.brief_answers && typeof leadPayload.brief_answers === 'object' && !Array.isArray(leadPayload.brief_answers)) {
      const forwardedBrief = {};
      Object.keys(leadPayload.brief_answers).slice(0, 30).forEach(function (k) {
        forwardedBrief[sanitizeSingleLine_(k, 120)] = sanitizeSingleLine_(leadPayload.brief_answers[k], 500);
      });
      projectConfig.brief_answers = forwardedBrief;
    }
    if (leadPayload.routing_answer) projectConfig.routing_answer = sanitizeSingleLine_(leadPayload.routing_answer, 200);
    const milestones = milestonesForBlueprint_(bp);
    const displayName = lead.company_name || lead.client_name || projectId;

    const rawPin = customPin || generatePinCode_(6);
    const pinSalt = generateRandomHex_(16);
    const pinHash = hashPinWithPepper_(rawPin, pinSalt, HASH_ITERATIONS);
    const accessToken = generateRandomHex_(16);

    const commercialJson = JSON.stringify(commercial);
    const configJson = JSON.stringify(projectConfig);
    const msJson = JSON.stringify(milestones);
    const sizeErr = assertCellSizeLimit_(commercialJson, 'komersial') ||
      assertCellSizeLimit_(configJson, 'konfigurasi proyek') ||
      assertCellSizeLimit_(msJson, 'milestone');
    if (sizeErr) return errOut_('VALIDATION', sizeErr);

    const pColConvert = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
    projSheet.appendRow(buildMappedRow_(projSheet, HEADERS_PROJECTS, pColConvert, {
      project_id: projectId,
      source_request_id: lead.request_id,
      blueprint_id: bpId,
      client_name: sanitizeSheetCell_(displayName),
      client_email: sanitizeSheetCell_(lead.client_email || ''),
      access_pin: '',
      is_portal_active: 'TRUE',
      active_pages_json: JSON.stringify(activePages),
      commercial_json: commercialJson,
      project_config_json: configJson,
      milestones_json: msJson,
      review_status_json: JSON.stringify({}),
      drive_folder_id: '',
      updated_at: now,
      access_token: accessToken,
      access_pin_salt: pinSalt,
      access_pin_hash: pinHash
    }));
    const projRowNum = projSheet.getLastRow();

    const lCol = getHeaderColMap_(leadSheet, HEADERS_LEADS);
    leadSheet.getRange(lead.rowIndex, colIdx_(lCol, 'status', COL_AH_LEADS.STATUS) + 1).setValue('CONVERTED');
    leadSheet.getRange(lead.rowIndex, colIdx_(lCol, 'converted_project_id', COL_AH_LEADS.CONVERTED_PROJECT_ID) + 1).setValue(projectId);
    SpreadsheetApp.flush();

    return {
      ok: true,
      already_converted: false,
      project_id: projectId,
      proj_row_num: projRowNum,
      access_token: accessToken,
      generated_client_pin: rawPin,
      active_pages: activePages,
      displayName: displayName,
      attachments: lead.attachments || []
    };
  });

  if (!preLock.ok) return preLock;
  if (preLock.already_converted) {
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      project_id: preLock.project_id,
      access_token: preLock.access_token,
      has_access_pin: true,
      active_pages: preLock.active_pages,
      already_converted: true
    };
  }

  let folderId = '';
  let driveWarning = '';
  try {
    const tree = getOrCreateProjectDriveTree_(settings, { project_id: preLock.project_id, client_name: preLock.displayName });
    folderId = tree.root.getId();
    (preLock.attachments || []).forEach(function (att) {
      if (att && att.drive_file_id) {
        try {
          DriveApp.getFileById(att.drive_file_id).moveTo(tree.brief);
        } catch (e) {
          // Keep existing file URL if move isn't permitted
        }
      }
    });
    if (folderId) {
      withScriptLock_(function () {
        const freshProj = findProjectRow_(preLock.project_id);
        if (freshProj && freshProj.rowIndex) {
          const ss = getPortalSpreadsheet_();
          const projSheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
          if (projSheet) {
            const pCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
            projSheet.getRange(freshProj.rowIndex, colIdx_(pCol, 'drive_folder_id', COL_AH_PROJECTS.DRIVE_FOLDER_ID) + 1).setValue(folderId);
            SpreadsheetApp.flush();
          }
        }
      });
    }
  } catch (err) {
    driveWarning = 'Folder Drive proyek gagal dibuat otomatis (' + err.message + ').';
  }

  bumpSyncVersion_(preLock.project_id);

  const res = {
    ok: true,
    backend_version: BACKEND_VERSION,
    project_id: preLock.project_id,
    access_token: preLock.access_token,
    generated_client_pin: preLock.generated_client_pin,
    has_access_pin: true,
    drive_folder_id: folderId,
    active_pages: preLock.active_pages
  };
  if (driveWarning) res.drive_warning = driveWarning;
  return res;
}

function handleAdminSaveProject_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const p = body.project || {};
  const rawPid = String(p.project_id || '').trim();
  if (!rawPid) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  const projectId = normalizeProjectId_(rawPid);
  if (!projectId || projectId.length < 2 || projectId.length > 40) {
    return errOut_('VALIDATION', 'Format kode proyek tidak valid (2-40 karakter alfanumerik).');
  }

  const providedPin = p.access_pin !== undefined ? String(p.access_pin || '').trim() : '';
  if (providedPin && providedPin.length < 6) {
    return errOut_('VALIDATION', 'PIN akses klien minimal 6 karakter.');
  }

  let explicitDriveFolderAction = null;
  if (p.drive_folder_id !== undefined) {
    const rawFolderInput = String(p.drive_folder_id || '').trim();
    if (!rawFolderInput) {
      explicitDriveFolderAction = { mode: 'clear', id: '' };
    } else {
      const parsedFolderId = extractGoogleResourceId_(rawFolderInput, 'folder');
      if (!parsedFolderId) {
        return errOut_('VALIDATION', 'Format link atau ID Folder Google Drive proyek tidak valid.');
      }
      try {
        const checkFld = DriveApp.getFolderById(parsedFolderId);
        if (!checkFld || !checkFld.getId()) {
          return errOut_('VALIDATION', 'Folder Google Drive proyek tidak ditemukan.');
        }
        explicitDriveFolderAction = { mode: 'set', id: parsedFolderId };
      } catch (e) {
        return errOut_('VALIDATION', 'Folder Google Drive proyek tidak ditemukan atau akun GAS tidak memiliki akses ke folder tersebut.');
      }
    }
  }

  const lockRes = withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
    const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
    const existing = findProjectRow_(projectId);
    const now = nowWib_();
    const proposalLocked = existing ? isProposalFinalizedOnServer_(existing) : false;
    let bpId = normalizeBlueprintId_(p.blueprint_id || (existing && existing.blueprint_id) || '') || 'COMPANY_PROFILE';
    const existingBpId = existing ? (normalizeBlueprintId_(existing.blueprint_id || '') || 'COMPANY_PROFILE') : bpId;
    if (proposalLocked && p.blueprint_id !== undefined && bpId !== existingBpId) {
      return errOut_('VALIDATION', 'Proposal proyek ini sudah disetujui dan dikirim final, sehingga template layanan & ruang lingkup proposal tidak dapat diubah kembali kecuali status review dibuka ke Perlu Revisi di Tab 5.');
    }
    if (proposalLocked) bpId = existingBpId;
    if (!blueprintExists_(bpId)) return errOut_('VALIDATION', 'Template layanan tidak dikenali.');
    const bp = findBlueprintById_(bpId);

    const activePages = normalizeActivePages_(p.active_pages || (existing ? existing.active_pages : activePagesForBlueprint_(bp)));
    const currentSettings = getSettingsMap_();
    const commercial = withResolvedStudioCommercial_(
      Object.assign({}, existing ? existing.commercial : {}, p.commercial !== undefined ? p.commercial : {}),
      currentSettings
    );
    if (p.client_wa !== undefined) {
      const cleanWa = sanitizeSingleLine_(p.client_wa || '', 40);
      if (cleanWa) commercial.client_wa = cleanWa;
      else delete commercial.client_wa;
    } else if (!commercial.client_wa && existing && existing.commercial && existing.commercial.client_wa) {
      commercial.client_wa = sanitizeSingleLine_(existing.commercial.client_wa, 40);
    }
    let projectConfig = p.project_config !== undefined
      ? normalizeProjectConfig_(p.project_config, bp)
      : (existing ? existing.project_config : buildProjectConfigFromBlueprint_(bp));
    if (proposalLocked && existing) {
      const existingComResolved = withResolvedStudioCommercial_(existing.commercial || {}, currentSettings);
      if (p.commercial !== undefined) {
        const lockedComKeys = ['sow_number', 'package_price', 'dp_percent', 'timeline_note', 'payment_terms'];
        for (let k = 0; k < lockedComKeys.length; k++) {
          const ck = lockedComKeys[k];
          const prevVal = String(existingComResolved[ck] || '').trim();
          const nextVal = String(commercial[ck] || '').trim();
          if (p.commercial[ck] !== undefined && prevVal && nextVal !== prevVal) {
            return errOut_('VALIDATION', 'Proposal proyek ini sudah disetujui dan dikirim final, sehingga nilai paket & ketentuan proposal tidak dapat diubah kembali kecuali status review dibuka ke Perlu Revisi di Tab 5.');
          }
          commercial[ck] = existingComResolved[ck] !== undefined ? existingComResolved[ck] : '';
        }
      }
      if (p.project_config !== undefined && existing.project_config) {
        if ((p.project_config.in_scope !== undefined && !proposalLockedJsonEqual_(projectConfig.in_scope, existing.project_config.in_scope)) ||
            (p.project_config.out_scope !== undefined && !proposalLockedJsonEqual_(projectConfig.out_scope, existing.project_config.out_scope)) ||
            (p.project_config.deliverables !== undefined && !proposalLockedJsonEqual_(projectConfig.deliverables, existing.project_config.deliverables))) {
          return errOut_('VALIDATION', 'Proposal proyek ini sudah disetujui dan dikirim final, sehingga rincian ruang lingkup proposal tidak dapat diubah kembali kecuali status review dibuka ke Perlu Revisi di Tab 5.');
        }
        projectConfig.in_scope = Array.isArray(existing.project_config.in_scope) ? existing.project_config.in_scope.slice() : projectConfig.in_scope;
        projectConfig.out_scope = Array.isArray(existing.project_config.out_scope) ? existing.project_config.out_scope.slice() : projectConfig.out_scope;
        projectConfig.deliverables = Array.isArray(existing.project_config.deliverables) ? existing.project_config.deliverables.map(function (d) { return Object.assign({}, d); }) : projectConfig.deliverables;
      }
    }
    if (existing && existing.project_config) {
      if (p.project_config === undefined || p.project_config.margin_notes === undefined) {
        projectConfig.margin_notes = Array.isArray(existing.project_config.margin_notes) ? existing.project_config.margin_notes : [];
      }
      // Daftar bersama hanya diubah lewat aksi khusus tambah/hapus agar
      // simpan proyek biasa tidak menimpa/menghidupkan item yang terhapus.
      projectConfig.shared_deliverables = normalizeSharedDeliverables_(existing.project_config.shared_deliverables);
      projectConfig.generated_documents = normalizeGeneratedDocuments_(existing.project_config.generated_documents);
      projectConfig.document_handover = normalizeDocumentHandover_(existing.project_config.document_handover);
      projectConfig.decision_log = normalizeDecisionLog_(existing.project_config.decision_log);
      // Pilihan add-on klien yang sudah tercatat tidak ditimpa simpan
      // proyek biasa; tawaran/harga tetap bisa diatur developer.
      const prevAddon = normalizeAddonOffer_(existing.project_config.addon_offer, currentSettings);
      if (prevAddon.selected_at) {
        projectConfig.addon_offer.selected = prevAddon.selected
          .filter(function (k) { return projectConfig.addon_offer.items[k] && projectConfig.addon_offer.items[k].offered; });
        projectConfig.addon_offer.selected_at = prevAddon.selected_at;
        projectConfig.addon_offer.selected_by = prevAddon.selected_by;
      }
      projectConfig.dev_view_events = normalizeDevViewEvents_(existing.project_config.dev_view_events);
      // Fase 3: snapshot templat + audit gerbang hanya berubah lewat
      // aksi khusus; simpan proyek biasa tidak menimpa/menghapusnya.
      projectConfig.stage_template = normalizeStageTemplate_(existing.project_config.stage_template) ||
        projectConfig.stage_template || null;
      projectConfig.gate_overrides = normalizeGateOverrides_(existing.project_config.gate_overrides);
      projectConfig.stage_history = normalizeStageHistory_(existing.project_config.stage_history);
      if (p.project_config === undefined || p.project_config.domain_end_date === undefined) {
        projectConfig.domain_end_date = existing.project_config.domain_end_date || '';
      }
      if (p.project_config === undefined || p.project_config.hosting_end_date === undefined) {
        projectConfig.hosting_end_date = existing.project_config.hosting_end_date || '';
      }
      projectConfig.renewal_updated_by = existing.project_config.renewal_updated_by || '';
      projectConfig.renewal_updated_at = existing.project_config.renewal_updated_at || '';
      if (p.project_config === undefined || p.project_config.project_language === undefined) {
        projectConfig.project_language = normalizeProjectLanguage_(existing.project_config.project_language);
        projectConfig.project_language_by = existing.project_config.project_language_by || '';
        projectConfig.project_language_at = existing.project_config.project_language_at || '';
      }
      projectConfig.renewal_ack = normalizeRenewalAck_(existing.project_config.renewal_ack);
      // Tidak-berlaku hanya berubah lewat adminSetRenewalDates.
      projectConfig.renewal_na = normalizeRenewalNa_(
        existing.project_config.renewal_na, projectConfig);
      if (p.project_config === undefined || p.project_config.warranty_end_date === undefined) {
        projectConfig.warranty_end_date = existing.project_config.warranty_end_date || '';
        projectConfig.warranty_updated_by = existing.project_config.warranty_updated_by || '';
        projectConfig.warranty_updated_at = existing.project_config.warranty_updated_at || '';
      }
      if (p.project_config === undefined || p.project_config.is_archived === undefined) {
        projectConfig.is_archived = Boolean(existing.project_config.is_archived);
        projectConfig.archived_at = existing.project_config.archived_at || '';
      }
      if (p.project_config === undefined || p.project_config.page_order === undefined) {
        projectConfig.page_order = Array.isArray(existing.project_config.page_order) ? existing.project_config.page_order.slice() : [];
      }
      if (p.project_config === undefined || p.project_config.custom_stages === undefined) {
        projectConfig.custom_stages = Array.isArray(existing.project_config.custom_stages) ? existing.project_config.custom_stages.slice() : [];
      }
      if (p.project_config === undefined || p.project_config.dismissed_invoice_stages === undefined) {
        projectConfig.dismissed_invoice_stages = Array.isArray(existing.project_config.dismissed_invoice_stages) ? existing.project_config.dismissed_invoice_stages.slice() : [];
      }
      if (p.project_config === undefined || p.project_config.scope_field_order === undefined) {
        projectConfig.scope_field_order = Array.isArray(existing.project_config.scope_field_order) ? existing.project_config.scope_field_order.slice() : [];
      }
      if (p.project_config === undefined || p.project_config.data_block_order === undefined) {
        projectConfig.data_block_order = Array.isArray(existing.project_config.data_block_order) ? existing.project_config.data_block_order.slice() : [];
      }
      if (p.project_config === undefined || p.project_config.custom_data_blocks === undefined) {
        projectConfig.custom_data_blocks = Array.isArray(existing.project_config.custom_data_blocks) ? existing.project_config.custom_data_blocks.slice() : [];
      }
      if (p.project_config === undefined || p.project_config.brand_name === undefined) {
        projectConfig.brand_name = existing.project_config.brand_name || '';
      }
      if (p.project_config === undefined || p.project_config.brand_clarified_for === undefined) {
        projectConfig.brand_clarified_for = existing.project_config.brand_clarified_for || '';
      }
      if (p.project_config === undefined || p.project_config.slug_aliases === undefined) {
        projectConfig.slug_aliases = Array.isArray(existing.project_config.slug_aliases) ? existing.project_config.slug_aliases.slice() : [];
      }
      ['brief_answers','routing_answer','family','family_label','invoice_model','invoice_label','workflow_stages','intake_fields','page_labels','custom_journey','documents_plan','pricing_lines','maintenance_plan'].forEach(function (k) {
        if (p.project_config === undefined || p.project_config[k] === undefined) projectConfig[k] = existing.project_config[k];
      });
    }

    const clientNameVal = sanitizeSheetCell_(String(p.client_name !== undefined ? p.client_name : (existing ? existing.client_name : projectId)).trim() || projectId);
    const clientEmailVal = sanitizeSheetCell_(String(p.client_email !== undefined ? p.client_email : (existing ? existing.client_email : '')).trim());
    if (String(projectConfig.brand_name || '').trim().toLowerCase() === clientNameVal.trim().toLowerCase()) {
      projectConfig.brand_name = '';
    }
    const oldSlug = existing ? slugifyClientBrand_(existing.client_name) : '';
    const newSlug = slugifyClientBrand_(clientNameVal);
    let aliasList = Array.isArray(projectConfig.slug_aliases) ? projectConfig.slug_aliases.slice() : [];
    if (oldSlug && newSlug && oldSlug !== newSlug && aliasList.indexOf(oldSlug) === -1) {
      aliasList.push(oldSlug);
    }
    if (newSlug) {
      aliasList = aliasList.filter(function (a) { return a && a !== newSlug; });
    }
    projectConfig.slug_aliases = aliasList.slice(-10);

    const milestones = p.milestones !== undefined ? p.milestones : (existing ? existing.milestones : milestonesForBlueprint_(bp));
    const reviewStatus = existing ? existing.review_status : {};
    const driveFolderId = explicitDriveFolderAction
      ? explicitDriveFolderAction.id
      : (existing ? existing.drive_folder_id : '');
    if (explicitDriveFolderAction) {
      projectConfig.drive_folder_custom = explicitDriveFolderAction.mode === 'set';
    } else if (existing && existing.project_config) {
      projectConfig.drive_folder_custom = Boolean(existing.project_config.drive_folder_custom);
    }
    const sourceRequestId = p.source_request_id !== undefined ? String(p.source_request_id) : (existing ? existing.source_request_id : '');
    const isActive = p.is_portal_active !== undefined
      ? asBool_(p.is_portal_active, true)
      : (existing ? existing.is_portal_active : true);

    const commercialJson = JSON.stringify(commercial);
    const configJson = JSON.stringify(projectConfig);
    const msJson = JSON.stringify(milestones);
    const sizeErr = assertCellSizeLimit_(commercialJson, 'komersial') ||
      assertCellSizeLimit_(configJson, 'konfigurasi proyek') ||
      assertCellSizeLimit_(msJson, 'milestone');
    if (sizeErr) return errOut_('VALIDATION', sizeErr);

    let accessToken = existing && existing.access_token ? existing.access_token : generateRandomHex_(16);
    let pinSalt = existing ? existing.access_pin_salt : '';
    let pinHash = existing ? existing.access_pin_hash : '';
    let generatedPin = '';

    if (providedPin) {
      if (providedPin.length > MAX_PIN_CHARS) {
        return errOut_('VALIDATION', 'PIN klien maksimal ' + MAX_PIN_CHARS + ' karakter.');
      }
      pinSalt = generateRandomHex_(16);
      pinHash = hashPinWithPepper_(providedPin, pinSalt, HASH_ITERATIONS);
      clearAuthFailures_('lock_prj_' + projectId);
      if (accessToken) clearAuthFailures_('lock_prj_' + sha256Hex_(accessToken).slice(0, 24));
    } else if (!pinHash) {
      generatedPin = generatePinCode_(6);
      pinSalt = generateRandomHex_(16);
      pinHash = hashPinWithPepper_(generatedPin, pinSalt, HASH_ITERATIONS);
    }

    let slugWarning = '';
    const rawSlug = slugifyClientBrand_(String(p.client_name !== undefined ? p.client_name : (existing ? existing.client_name : projectId)).trim() || projectId);
    if (rawSlug) {
      const pRows = sheet.getDataRange().getValues();
      const pidIdxChk = colIdx_(col, 'project_id', COL_AH_PROJECTS.PROJECT_ID);
      const nameIdxChk = colIdx_(col, 'client_name', COL_AH_PROJECTS.CLIENT_NAME);
      for (let chk = 1; chk < pRows.length; chk++) {
        const otherPid = normalizeProjectId_(asString_(pRows[chk][pidIdxChk]));
        if (otherPid && otherPid !== projectId) {
          const otherSlug = slugifyClientBrand_(asString_(pRows[chk][nameIdxChk]));
          if (otherSlug && otherSlug === rawSlug) {
            slugWarning = 'Slug nama brand "' + rawSlug + '" juga dipakai oleh proyek ' + otherPid + '. Gunakan link ?p=<token> penuh untuk menghindari tabrakan.';
            break;
          }
        }
      }
    }

    const mappedProjectFields = {
      project_id: projectId,
      source_request_id: sourceRequestId,
      blueprint_id: bpId,
      client_name: clientNameVal,
      client_email: clientEmailVal,
      access_pin: '',
      is_portal_active: isActive ? 'TRUE' : 'FALSE',
      active_pages_json: JSON.stringify(activePages),
      commercial_json: commercialJson,
      project_config_json: configJson,
      milestones_json: msJson,
      review_status_json: JSON.stringify(existing ? reviewStatus : {}),
      drive_folder_id: driveFolderId,
      updated_at: now,
      access_token: accessToken,
      access_pin_salt: pinSalt,
      access_pin_hash: pinHash
    };

    if (existing) {
      updateRowByColMap_(sheet, existing.rowIndex, col, HEADERS_PROJECTS, mappedProjectFields);
      SpreadsheetApp.flush();
      return {
        ok: true,
        isNew: false,
        prevClientName: existing.client_name || '',
        clientName: clientNameVal,
        driveFolderId: driveFolderId,
        driveFolderChanged: Boolean(explicitDriveFolderAction && explicitDriveFolderAction.id !== String(existing.drive_folder_id || '').trim()),
        project_id: projectId,
        access_token: accessToken,
        generated_client_pin: generatedPin,
        active_pages: activePages,
        project_config: projectConfig,
        updated_at: now,
        slug_warning: slugWarning
      };
    }

    sheet.appendRow(buildMappedRow_(sheet, HEADERS_PROJECTS, col, mappedProjectFields));
    const newRowNum = sheet.getLastRow();
    SpreadsheetApp.flush();
    return {
      ok: true,
      isNew: true,
      newRowNum: newRowNum,
      prevClientName: '',
      clientName: clientNameVal,
      driveFolderId: driveFolderId,
      driveFolderChanged: Boolean(explicitDriveFolderAction && explicitDriveFolderAction.mode === 'set'),
      project_id: projectId,
      access_token: accessToken,
      generated_client_pin: generatedPin,
      active_pages: activePages,
      project_config: projectConfig,
      updated_at: now,
      slug_warning: slugWarning
    };
  });

  if (!lockRes.ok) return lockRes;

  let driveWarning = '';
  let finalDriveFolderId = lockRes.driveFolderId || '';
  if (lockRes.isNew) {
    try {
      const settings = getSettingsMap_();
      const tree = getOrCreateProjectDriveTree_(settings, {
        project_id: projectId,
        client_name: lockRes.clientName || projectId,
        drive_folder_id: finalDriveFolderId
      });
      const createdId = tree.root.getId();
      if (createdId && !finalDriveFolderId) {
        finalDriveFolderId = createdId;
        withScriptLock_(function () {
          const freshProj = findProjectRow_(projectId);
          if (freshProj && freshProj.rowIndex) {
            const ss = getPortalSpreadsheet_();
            const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
            if (sheet) {
              const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
              sheet.getRange(freshProj.rowIndex, colIdx_(col, 'drive_folder_id', COL_AH_PROJECTS.DRIVE_FOLDER_ID) + 1).setValue(createdId);
              SpreadsheetApp.flush();
            }
          }
        });
      }
    } catch (e) {
      driveWarning = 'Folder Drive proyek gagal dibuat otomatis (' + e.message + ').';
    }
  } else if (finalDriveFolderId && !lockRes.driveFolderChanged) {
    const prevNm = String(lockRes.prevClientName || '').trim().toLowerCase();
    const nextNm = String(lockRes.clientName || '').trim().toLowerCase();
    if (nextNm && prevNm !== nextNm) {
      try {
        const curFld = DriveApp.getFolderById(finalDriveFolderId);
        const curName = String(curFld.getName() || '');
        const expectedLabel = sanitizeFolderLabel_(projectId + '_' + (lockRes.clientName || 'Client'));
        if (curName.indexOf(projectId + '_') === 0 && expectedLabel && curName !== expectedLabel) {
          curFld.setName(expectedLabel);
        }
      } catch (e) {
        // Ignore rename error if folder is not writable
      }
    }
  } else if (finalDriveFolderId && lockRes.driveFolderChanged) {
    try {
      const settings = getSettingsMap_();
      getOrCreateProjectDriveTree_(settings, {
        project_id: projectId,
        client_name: lockRes.clientName || projectId,
        drive_folder_id: finalDriveFolderId
      });
    } catch (e) {
      driveWarning = 'Subfolder Drive proyek gagal disiapkan (' + e.message + ').';
    }
  }

  bumpSyncVersion_(lockRes.project_id);

  const out = {
    ok: true,
    backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION,
    project_id: lockRes.project_id,
    access_token: lockRes.access_token,
    has_access_pin: true,
    drive_folder_id: finalDriveFolderId,
    active_pages: lockRes.active_pages,
    project_config: lockRes.project_config,
    updated_at: lockRes.updated_at
  };
  if (lockRes.generated_client_pin) out.generated_client_pin = lockRes.generated_client_pin;
  if (lockRes.slug_warning) out.slug_warning = lockRes.slug_warning;
  if (driveWarning) out.drive_warning = driveWarning;
  return out;
}

const DEFAULT_PHASE_LINK_KEYS_ = ['kickoff', 'proposal', 'invoice', 'data', '', 'revisi', 'uat', 'golive', 'bast'];
const LEGACY_8_PHASE_LINK_KEYS_ = ['kickoff', 'proposal', 'data', '', 'revisi', 'uat', 'golive', 'bast'];

function activateInProgressMilestonePages_(activePages, milestonesObj) {
  if (!milestonesObj || !Array.isArray(milestonesObj.phases)) return null;
  const fallbackKeys = milestonesObj.phases.length <= 8 ? LEGACY_8_PHASE_LINK_KEYS_ : DEFAULT_PHASE_LINK_KEYS_;
  const next = Object.assign({}, activePages || {});
  let changed = false;
  milestonesObj.phases.forEach(function (ph, idx) {
    if (!ph || ph.enabled === false) return;
    if (asString_(ph.status).trim().toUpperCase() !== 'IN_PROGRESS') return;
    const pk = asString_(ph.page_key !== undefined ? (ph.page_key || '') : (fallbackKeys[idx] || '')).trim().toLowerCase();
    if (pk && VALID_PAGES.indexOf(pk) !== -1 && next[pk] !== true) { next[pk] = true; changed = true; }
  });
  return changed ? next : null;
}

function syncMilestoneStatusForPage_(milestonesObj, pageKey, nextStatus, advanceNext) {
  if (!milestonesObj || !Array.isArray(milestonesObj.phases) || !pageKey) return false;
  const fallbackKeys = milestonesObj.phases.length <= 8 ? LEGACY_8_PHASE_LINK_KEYS_ : DEFAULT_PHASE_LINK_KEYS_;
  let changed = false;
  let matchedIdx = -1;
  for (let i = 0; i < milestonesObj.phases.length; i++) {
    const ph = milestonesObj.phases[i];
    if (!ph || typeof ph !== 'object') continue;
    const pk = String(ph.page_key !== undefined ? (ph.page_key || '') : (fallbackKeys[i] || '')).trim().toLowerCase();
    if (pk === pageKey) {
      if (nextStatus && ph.status !== nextStatus) {
        if (nextStatus === 'IN_PROGRESS' || ph.status !== 'DONE') {
          ph.status = nextStatus;
          changed = true;
        }
      }
      matchedIdx = i;
      break;
    }
  }
  if (advanceNext && matchedIdx !== -1 && (nextStatus === 'DONE' || advanceNext === 'force')) {
    for (let j = matchedIdx + 1; j < milestonesObj.phases.length; j++) {
      const nextPh = milestonesObj.phases[j];
      if (!nextPh || nextPh.enabled === false) continue;
      if (nextPh.status === 'PENDING') {
        nextPh.status = 'IN_PROGRESS';
        changed = true;
      }
      break;
    }
  }
  return changed;
}

function renumberMilestonesArray_(phases) {
  if (!Array.isArray(phases) || !phases.length) return;
  const hasZero = phases.some(function (x) {
    return /^\s*(?:tahap|fase|stage|phase|langkah|step)?\s*0(?:\b|$)/i.test(String((x && x.phase) || ''));
  });
  const baseNum = hasZero ? 0 : 1;
  for (let i = 0; i < phases.length; i++) {
    const ph = phases[i];
    if (!ph || typeof ph !== 'object') continue;
    const raw = String(ph.phase || '').trim();
    const num = baseNum + i;
    const prefixNum = raw.match(/^(Tahap|Fase|Stage|Phase|Langkah|Step)\s+\d+(.*)$/i);
    if (prefixNum) {
      ph.phase = prefixNum[1] + ' ' + num + (prefixNum[2] || '');
    } else if (/^Fase\b/i.test(raw)) {
      ph.phase = 'Tahap ' + num;
    } else {
      ph.phase = 'Tahap ' + num;
    }
  }
}

function deriveInvoiceStageMeta_(inv, termCodeInput) {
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
  return { isDp: isDp, isPelunasan: isPelunasan, isProgres: isProgres, badge: badge };
}

function buildCustomInvoiceStageKey_(invNo) {
  const norm = String(invNo || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!norm) return '';
  return ('custom_inv_' + norm).slice(0, 64);
}

function buildDefaultStageOrder_() {
  return ['kickoff', 'proposal', 'invoice', 'data', 'revisi', 'uat', 'golive', 'bast'];
}

function syncInvoiceToProjectMilestones_(ss, project, invRecord, opts) {
  if (!project || !invRecord || !invRecord.invoice_no) return null;
  const o = opts || {};
  const invNo = String(invRecord.invoice_no).trim().toUpperCase();
  const st = String(invRecord.status || 'UNPAID').trim().toUpperCase();
  const targetStatus = st === 'PAID'
    ? 'DONE'
    : ((st === 'UNPAID' || st === 'OVERDUE' || st === 'VERIFYING') ? 'IN_PROGRESS' : 'PENDING');
  const shouldEnable = (st !== 'DRAFT' && st !== 'VOID');

  const baseMs = (project.milestones && Array.isArray(project.milestones.phases) && project.milestones.phases.length)
    ? project.milestones
    : defaultMilestones_();
  const nextMs = JSON.parse(JSON.stringify(baseMs));
  const phases = nextMs.phases;
  const fallbackKeys = phases.length <= 8 ? LEGACY_8_PHASE_LINK_KEYS_ : DEFAULT_PHASE_LINK_KEYS_;
  const getKey = function (ph, i) {
    if (!ph || typeof ph !== 'object') return '';
    return String(ph.page_key !== undefined ? (ph.page_key || '') : (fallbackKeys[i] || '')).trim().toLowerCase();
  };

  const nextCfg = Object.assign({}, project.project_config || normalizeProjectConfig_('', null));
  const customStages = Array.isArray(nextCfg.custom_stages) ? nextCfg.custom_stages.map(function (c) { return Object.assign({}, c); }) : [];
  let pageOrder = Array.isArray(nextCfg.page_order) && nextCfg.page_order.length
    ? nextCfg.page_order.map(function (k) { return asString_(k).trim().toLowerCase(); }).filter(Boolean)
    : buildDefaultStageOrder_();
  customStages.forEach(function (c) {
    if (c && c.key && pageOrder.indexOf(c.key) === -1) pageOrder.push(c.key);
  });

  let targetIdx = phases.findIndex(function (ph) {
    return ph && String(ph.invoice_no || '').trim().toUpperCase() === invNo;
  });
  if (targetIdx === -1) {
    const matchCustom = customStages.find(function (c) {
      return c && String(c.invoice_no || '').trim().toUpperCase() === invNo;
    });
    if (matchCustom) {
      targetIdx = phases.findIndex(function (ph, i) { return getKey(ph, i) === matchCustom.key; });
    }
  }
  let claimedPlaceholder = false;
  if (targetIdx === -1 && st !== 'VOID') {
    targetIdx = phases.findIndex(function (ph, i) {
      return getKey(ph, i) === 'invoice' && !String((ph && ph.invoice_no) || '').trim();
    });
    if (targetIdx === -1) {
      const unclaimedCustom = customStages.find(function (c) {
        return c && !String(c.invoice_no || '').trim() && normalizeCustomStageType_(c) === 'invoice';
      });
      if (unclaimedCustom) {
        targetIdx = phases.findIndex(function (ph, i) { return getKey(ph, i) === unclaimedCustom.key; });
      }
    }
    if (targetIdx !== -1) claimedPlaceholder = true;
  }

  const meta = deriveInvoiceStageMeta_(invRecord, o.term_code);
  const amtText = Number(invRecord.grand_total) > 0 ? (' (' + formatIdr_(invRecord.grand_total) + ')') : '';
  const cleanTitle = sanitizeSingleLine_(invRecord.title || ('Tagihan ' + invNo), 120);
  const cleanDesc = 'Tagihan resmi ' + invNo + amtText + '.';
  let assignedPageKey = '';
  let cfgChanged = false;
  let activePagesPatch = null;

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
    if (assignedPageKey.indexOf('custom_') === 0) {
      const cIdx = customStages.findIndex(function (c) { return c && c.key === assignedPageKey; });
      if (cIdx !== -1) {
        customStages[cIdx].title = cleanTitle;
        customStages[cIdx].desc = cleanDesc;
        customStages[cIdx].stage_type = 'invoice';
        customStages[cIdx].invoice_no = invNo;
        customStages[cIdx].active = ph.enabled !== false;
        customStages[cIdx].done = (st === 'PAID');
        cfgChanged = true;
      }
    }
  } else if (st !== 'VOID') {
    let insertAt = phases.length;
    let anchorKey = '';
    let insertBeforeAnchor = false;
    if (meta.isPelunasan) {
      const goIdx = phases.findIndex(function (p, i) { return getKey(p, i) === 'golive'; });
      const bastIdx = phases.findIndex(function (p, i) { return getKey(p, i) === 'bast'; });
      if (goIdx !== -1) { insertAt = goIdx; anchorKey = 'golive'; insertBeforeAnchor = true; }
      else if (bastIdx !== -1) { insertAt = bastIdx; anchorKey = 'bast'; insertBeforeAnchor = true; }
    } else if (meta.isProgres) {
      const revIdx = phases.findIndex(function (p, i) { return getKey(p, i) === 'revisi'; });
      const uatIdx = phases.findIndex(function (p, i) { return getKey(p, i) === 'uat'; });
      if (revIdx !== -1) { insertAt = revIdx; anchorKey = 'revisi'; insertBeforeAnchor = true; }
      else if (uatIdx !== -1) { insertAt = uatIdx; anchorKey = 'uat'; insertBeforeAnchor = true; }
    } else {
      let lastInvIdx = -1;
      let lastInvKey = '';
      phases.forEach(function (p, i) {
        const pk = getKey(p, i);
        if (pk === 'invoice' || pk.indexOf('custom_inv_') === 0) {
          lastInvIdx = i;
          lastInvKey = pk;
        }
      });
      if (lastInvIdx !== -1) {
        insertAt = lastInvIdx + 1;
        anchorKey = lastInvKey;
        insertBeforeAnchor = false;
      } else {
        const propIdx = phases.findIndex(function (p, i) { return getKey(p, i) === 'proposal'; });
        if (propIdx !== -1) { insertAt = propIdx + 1; anchorKey = 'proposal'; insertBeforeAnchor = false; }
      }
    }

    let stageKey = buildCustomInvoiceStageKey_(invNo);
    if (!stageKey || customStages.some(function (c) { return c && c.key === stageKey; })) {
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
      if (aIdx !== -1) {
        pageOrder.splice(insertBeforeAnchor ? aIdx : aIdx + 1, 0, stageKey);
      } else {
        pageOrder.push(stageKey);
      }
    }
    cfgChanged = true;
  }

  if (st === 'PAID' && targetIdx !== -1) {
    phases[targetIdx].status = 'DONE';
    for (let j = targetIdx + 1; j < phases.length; j++) {
      if (!phases[j] || phases[j].enabled === false) continue;
      if (phases[j].status === 'PENDING') {
        phases[j].status = 'IN_PROGRESS';
      }
      break;
    }
  }

  renumberMilestonesArray_(phases);

  if (Array.isArray(nextCfg.dismissed_invoice_stages) && nextCfg.dismissed_invoice_stages.indexOf(invNo) !== -1) {
    nextCfg.dismissed_invoice_stages = nextCfg.dismissed_invoice_stages.filter(function (k) { return k !== invNo; });
    cfgChanged = true;
  }

  project.milestones = nextMs;
  if (cfgChanged) {
    nextCfg.custom_stages = customStages;
    nextCfg.page_order = pageOrder;
    project.project_config = nextCfg;
  }
  if (assignedPageKey === 'invoice' && shouldEnable && (!project.active_pages || project.active_pages.invoice !== true)) {
    activePagesPatch = Object.assign({}, project.active_pages || normalizeActivePages_(null), { invoice: true });
    project.active_pages = activePagesPatch;
  }

  if (ss && !o.memoryOnly && project.rowIndex) {
    const projSheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
    const pCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
    projSheet.getRange(project.rowIndex, colIdx_(pCol, 'milestones_json', COL_AH_PROJECTS.MILESTONES_JSON) + 1).setValue(JSON.stringify(nextMs));
    if (cfgChanged) {
      projSheet.getRange(project.rowIndex, colIdx_(pCol, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(JSON.stringify(nextCfg));
    }
    if (activePagesPatch) {
      projSheet.getRange(project.rowIndex, colIdx_(pCol, 'active_pages_json', COL_AH_PROJECTS.ACTIVE_PAGES_JSON) + 1).setValue(JSON.stringify(activePagesPatch));
    }
  }
  return nextMs;
}

function reconcileMissingInvoicesInMemory_(project, projInvoices, opts) {
  if (!project || !Array.isArray(projInvoices) || !projInvoices.length) return false;
  const o = opts || {};
  const basePhases = (project.milestones && Array.isArray(project.milestones.phases)) ? project.milestones.phases : [];
  // Do not inject into explicit legacy-8-without-invoice test fixtures
  const supportsInvoiceSync = basePhases.length >= 9 || basePhases.some(function (ph) {
    const pk = String((ph && ph.page_key) || '').trim().toLowerCase();
    return pk === 'invoice' || pk.indexOf('custom_inv_') === 0;
  });
  if (!supportsInvoiceSync) return false;

  const dismissedSet = {};
  const cfgDismissed = (project.project_config && Array.isArray(project.project_config.dismissed_invoice_stages))
    ? project.project_config.dismissed_invoice_stages
    : [];
  cfgDismissed.forEach(function (k) {
    if (k) dismissedSet[String(k).trim().toUpperCase()] = true;
  });
  const excludeNo = String(o.excludeInvNo || '').trim().toUpperCase();
  const candidates = projInvoices.filter(function (inv) {
    if (!inv || !inv.invoice_no) return false;
    const no = String(inv.invoice_no).trim().toUpperCase();
    const st = String(inv.status || 'UNPAID').trim().toUpperCase();
    if (st === 'VOID' || st === 'DRAFT') return false;
    if (excludeNo && no === excludeNo) return false;
    if (dismissedSet[no]) return false;
    return true;
  }).slice().sort(function (a, b) {
    const ca = String(a.created_at || '');
    const cb = String(b.created_at || '');
    if (ca !== cb) return ca < cb ? -1 : 1;
    return String(a.invoice_no || '').localeCompare(String(b.invoice_no || ''));
  });

  let anySynced = false;
  for (let i = 0; i < candidates.length; i++) {
    const inv = candidates[i];
    const no = String(inv.invoice_no).trim().toUpperCase();
    const curPhases = (project.milestones && Array.isArray(project.milestones.phases)) ? project.milestones.phases : [];
    const curCustom = (project.project_config && Array.isArray(project.project_config.custom_stages)) ? project.project_config.custom_stages : [];
    const hasStage = curPhases.some(function (ph) { return ph && String(ph.invoice_no || '').trim().toUpperCase() === no; }) ||
      curCustom.some(function (c) { return c && String(c.invoice_no || '').trim().toUpperCase() === no; });
    if (!hasStage) {
      syncInvoiceToProjectMilestones_(o.ss || null, project, inv, {
        memoryOnly: !o.persist,
        preserveExistingEnabled: false
      });
      anySynced = true;
    }
  }
  return anySynced;
}

function removeDeletedInvoiceFromMilestones_(ss, project, invNo) {
  if (!project || !project.milestones || !Array.isArray(project.milestones.phases) || !invNo) return null;
  const targetNo = String(invNo).trim().toUpperCase();
  const nextMs = JSON.parse(JSON.stringify(project.milestones));
  const phases = nextMs.phases;
  const idx = phases.findIndex(function (ph) {
    return ph && String(ph.invoice_no || '').trim().toUpperCase() === targetNo;
  });
  if (idx === -1) return null;

  const fallbackKeys = phases.length <= 8 ? LEGACY_8_PHASE_LINK_KEYS_ : DEFAULT_PHASE_LINK_KEYS_;
  const remKey = String(phases[idx].page_key !== undefined ? (phases[idx].page_key || '') : (fallbackKeys[idx] || '')).trim().toLowerCase();
  const nextCfg = Object.assign({}, project.project_config || normalizeProjectConfig_('', null));
  let cfgChanged = false;
  let apChanged = false;
  const nextAp = Object.assign({}, project.active_pages || normalizeActivePages_(null));

  if (remKey && remKey.indexOf('custom_') === 0) {
    phases.splice(idx, 1);
    renumberMilestonesArray_(phases);
    if (Array.isArray(nextCfg.custom_stages)) {
      nextCfg.custom_stages = nextCfg.custom_stages.filter(function (c) { return c && c.key !== remKey; });
      cfgChanged = true;
    }
    if (Array.isArray(nextCfg.page_order)) {
      nextCfg.page_order = nextCfg.page_order.filter(function (k) { return k !== remKey; });
      cfgChanged = true;
    }
  } else {
    const hasOtherCustomInvoice = phases.some(function (ph, i) {
      if (i === idx || !ph) return false;
      const pk = String(ph.page_key || '').trim().toLowerCase();
      return (pk.indexOf('custom_inv_') === 0 || (pk === 'invoice' && Boolean(ph.invoice_no)));
    });
    phases[idx] = {
      phase: phases[idx].phase || 'Tahap 2',
      title: 'Tagihan & Pembayaran (DP / Termin)',
      status: 'PENDING',
      termin_badge: 'DP 50%',
      target_date: '',
      notes: 'Pelunasan termin DP dan tagihan proyek sesuai kesepakatan.',
      page_key: 'invoice',
      enabled: !hasOtherCustomInvoice && phases[idx].enabled !== false
    };
    if (hasOtherCustomInvoice && nextAp.invoice !== false) {
      nextAp.invoice = false;
      apChanged = true;
    }
  }

  const projSheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
  const pCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
  projSheet.getRange(project.rowIndex, colIdx_(pCol, 'milestones_json', COL_AH_PROJECTS.MILESTONES_JSON) + 1).setValue(JSON.stringify(nextMs));
  if (cfgChanged) {
    projSheet.getRange(project.rowIndex, colIdx_(pCol, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(JSON.stringify(nextCfg));
  }
  if (apChanged) {
    projSheet.getRange(project.rowIndex, colIdx_(pCol, 'active_pages_json', COL_AH_PROJECTS.ACTIVE_PAGES_JSON) + 1).setValue(JSON.stringify(nextAp));
  }
  return nextMs;
}

function handleAdminSaveMilestones_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const pid = normalizeProjectId_(body.projectId || body.project_id);
  if (!pid) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');

  const msInput = body.milestones || {};
  const urls = msInput.urls || {};
  const sanitizedUrls = {
    staging: sanitizeHttpUrl_(urls.staging, false),
    live: sanitizeHttpUrl_(urls.live, false),
    design: sanitizeHttpUrl_(urls.design, false),
    admin: sanitizeHttpUrl_(urls.admin, false)
  };
  const milestonesObj = {
    urls: sanitizedUrls,
    phases: Array.isArray(msInput.phases) ? msInput.phases : []
  };
  const msJson = JSON.stringify(milestonesObj);
  const sizeErr = assertCellSizeLimit_(msJson, 'milestone');
  if (sizeErr) return errOut_('VALIDATION', sizeErr);

  const reqPageOrder = Array.isArray(body.page_order)
    ? body.page_order.map(function (k) { return asString_(k).trim().toLowerCase(); }).filter(function (k) { return /^[a-z0-9_-]{1,64}$/.test(k); })
    : null;
  const reqActivePages = body.active_pages && typeof body.active_pages === 'object'
    ? normalizeActivePages_(body.active_pages)
    : null;
  const reqCustomStages = Array.isArray(body.custom_stages)
    ? body.custom_stages.map(function (st, idx) {
        if (!st || typeof st !== 'object') return null;
        const rawKey = asString_(st.key || ('custom_stage_' + (idx + 1))).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        if (!rawKey) return null;
        return {
          key: rawKey,
          title: sanitizeSingleLine_(st.title || ('Tahap Tambahan ' + (idx + 1)), 120),
          desc: sanitizeSingleLine_(st.desc || '', 500),
          stage_type: normalizeCustomStageType_(st),
          invoice_no: sanitizeSingleLine_(st.invoice_no || '', 40).toUpperCase(),
          active: asBool_(st.active, true),
          done: asBool_(st.done, false)
        };
      }).filter(Boolean)
    : null;

  return withScriptLock_(function () {
    const project = findProjectRow_(pid);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
    const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
    const now = nowWib_();
    let savedConfig = project.project_config || normalizeProjectConfig_('', null);
    let configDirty = false;
    // Fase 3: kunci tahap ditegakkan juga di jalur simpan tahapan tab
    // lama, bukan hanya tombol Lanjut tab Kerja. Mundur selalu boleh;
    // maju hanya bila checklist hijau, kecuali kunci lunak DP dengan
    // alasan tercatat. Go-live domain resmi (tautan live baru/berubah)
    // terkunci sebelum pelunasan; staging selalu boleh.
    {
      // Checklist dibaca dari data yang sedang disimpan (catatan
      // progres/tautan staging yang baru diisi ikut dihitung).
      const gatesMs = evaluateStageGatesForProject_(Object.assign({}, project, {
        milestones: milestonesObj
      }));
      const oldPhasesMs = ((project.milestones && project.milestones.phases) || [])
        .filter(function (ph) { return ph && ph.enabled !== false; });
      const newPhasesMs = (milestonesObj.phases || [])
        .filter(function (ph) { return ph && ph.enabled !== false; });
      const oldLiveMs = asString_(((project.milestones || {}).urls || {}).live || '').trim();
      if (sanitizedUrls.live && sanitizedUrls.live !== oldLiveMs &&
          gatesMs.golive.applicable && !gatesMs.golive.full_payment) {
        return stageGateLockError_([{
          code: 'golive_full_payment',
          label_id: 'Pelunasan penuh masuk sebelum go-live domain resmi',
          stage_title: 'Go-Live', gate_type: 'hard_partial'
        }], 'hard_partial');
      }
      if (oldPhasesMs.length && oldPhasesMs.length === newPhasesMs.length &&
          gatesMs.stages.length === oldPhasesMs.length && !gatesMs.archived) {
        const rankMs = function (st) {
          const v = asString_(st || 'PENDING').trim().toUpperCase();
          return v === 'DONE' ? 2 : (v === 'IN_PROGRESS' ? 1 : 0);
        };
        const missingMs = [];
        const seenMs = {};
        const addMissingMs = function (stage) {
          (stage.missing || []).forEach(function (m) {
            const k = stage.index + ':' + m.code;
            if (seenMs[k]) return;
            seenMs[k] = true;
            missingMs.push(Object.assign({ stage_index: stage.index,
              stage_title: stage.title, gate_type: stage.gate_type }, m));
          });
        };
        newPhasesMs.forEach(function (ph, i) {
          if (rankMs(ph.status) <= rankMs(oldPhasesMs[i].status)) return;
          for (let j = 0; j < i; j++) addMissingMs(gatesMs.stages[j]);
          if (rankMs(ph.status) === 2) addMissingMs(gatesMs.stages[i]);
          if (gatesMs.stages[i].page_key === 'bast' &&
              gatesMs.handover.uat_applicable && !gatesMs.handover.uat_pass &&
              !seenMs[i + ':uat_pass']) {
            missingMs.push({ code: 'uat_pass',
              label_id: 'UAT lolos (semua kasus PASS, disetujui klien)',
              stage_index: i, stage_title: gatesMs.stages[i].title,
              gate_type: 'hard_full' });
          }
        });
        if (missingMs.length) {
          const softOnlyMs = missingMs.every(function (m) { return m.gate_type === 'soft_dp'; });
          const reasonMs = sanitizeSingleLine_(body.overrideReason || body.override_reason || '', 500);
          if (!softOnlyMs) {
            return stageGateLockError_(missingMs,
              missingMs.some(function (m) { return m.gate_type === 'hard_full'; }) ? 'hard_full'
              : missingMs.some(function (m) { return m.gate_type === 'hard_partial'; }) ? 'hard_partial'
              : 'standard');
          }
          if (!reasonMs) return stageGateLockError_(missingMs, 'soft_dp');
          const curMs = gatesMs.current_index;
          savedConfig = Object.assign({}, savedConfig, {
            stage_template: savedConfig.stage_template ||
              normalizeStageTemplate_(gatesMs.template),
            gate_overrides: normalizeGateOverrides_((savedConfig.gate_overrides || []).concat([{
              gate_type: 'soft_dp',
              stage_key: gatesMs.stages[curMs] ? gatesMs.stages[curMs].key : '',
              stage_title: gatesMs.stages[curMs] ? gatesMs.stages[curMs].title : '',
              from_index: curMs, to_index: curMs + 1,
              missing: missingMs.map(function (m) { return m.code; }),
              reason: reasonMs,
              actor: sanitizeSingleLine_(body.actor || 'Sigit', 80) || 'Sigit',
              at: nowWib_()
            }]))
          });
          configDirty = true;
        }
      }
    }
    if (reqPageOrder && reqPageOrder.length) {
      savedConfig = Object.assign({}, savedConfig, { page_order: reqPageOrder });
      configDirty = true;
    }
    if (reqCustomStages !== null) {
      savedConfig = Object.assign({}, savedConfig, { custom_stages: reqCustomStages });
      configDirty = true;
    }
    if (Array.isArray(savedConfig.custom_stages) && savedConfig.custom_stages.length && Array.isArray(milestonesObj.phases) && milestonesObj.phases.length) {
      const nextCustomSync = savedConfig.custom_stages.map(function (cs) {
        if (!cs || !cs.key) return cs;
        const linked = milestonesObj.phases.find(function (ph) {
          return ph && asString_(ph.page_key).trim().toLowerCase() === cs.key;
        });
        if (!linked) return cs;
        const nextDone = asString_(linked.status).trim().toUpperCase() === 'DONE';
        if (Boolean(cs.done) !== nextDone) {
          configDirty = true;
          return Object.assign({}, cs, { done: nextDone });
        }
        return cs;
      });
      if (configDirty) {
        savedConfig = Object.assign({}, savedConfig, { custom_stages: nextCustomSync });
      }
    }
    if (Array.isArray(body.dismissed_invoice_stages)) {
      savedConfig = Object.assign({}, savedConfig, {
        dismissed_invoice_stages: body.dismissed_invoice_stages.map(function (k) { return asString_(k).trim().toUpperCase(); }).filter(Boolean)
      });
      configDirty = true;
    }
    if (configDirty) {
      const cfgJson = JSON.stringify(savedConfig);
      if (assertCellSizeLimit_(cfgJson, 'konfigurasi proyek')) {
        return errOut_('VALIDATION', 'Ukuran konfigurasi tahapan melebihi batas sel.');
      }
      sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(cfgJson);
    }
    let savedActivePages = project.active_pages;
    if (reqActivePages) {
      savedActivePages = reqActivePages;
    }
    const autoAp = activateInProgressMilestonePages_(savedActivePages, milestonesObj);
    if (autoAp) savedActivePages = autoAp;
    if (reqActivePages || autoAp) {
      sheet.getRange(project.rowIndex, colIdx_(col, 'active_pages_json', COL_AH_PROJECTS.ACTIVE_PAGES_JSON) + 1).setValue(JSON.stringify(savedActivePages));
    }
    sheet.getRange(project.rowIndex, colIdx_(col, 'milestones_json', COL_AH_PROJECTS.MILESTONES_JSON) + 1).setValue(msJson);
    sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
    SpreadsheetApp.flush();
    bumpSyncVersion_(project.project_id);
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      backend_rev: BACKEND_REVISION,
      project_id: project.project_id,
      page_order: savedConfig.page_order || [],
      active_pages: savedActivePages,
      project_config: savedConfig,
      updated_at: now
    };
  });
}

function handleAdminSaveBlueprint_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const bp = body.blueprint || {};
  const rawBpId = String(bp.blueprint_id || '').trim();
  if (!rawBpId) return errOut_('VALIDATION', 'ID Blueprint wajib diisi.');
  const bpId = normalizeBlueprintId_(rawBpId);
  if (!bpId) return errOut_('VALIDATION', 'Format ID Blueprint tidak valid.');

  const journeyErr = validateCustomJourney_(bp.scope && bp.scope.custom_journey);
  if (journeyErr) return errOut_('VALIDATION', journeyErr);
  const cleanScope = sanitizeBlueprintScope_(bp.scope);
  const scopeJson = JSON.stringify(cleanScope);
  const blocksJson = JSON.stringify((Array.isArray(bp.data_blocks) ? bp.data_blocks : ['brand_identity', 'visual_assets'])
    .map(function (k) { return asString_(k).trim().toLowerCase(); })
    .filter(function (k) { return /^[a-z0-9_-]{1,64}$/.test(k); }).slice(0, 30));
  const checksJson = JSON.stringify(sanitizeBlueprintChecklists_(bp.checklists));
  const sizeErr = assertCellSizeLimit_(scopeJson, 'ruang lingkup') || assertCellSizeLimit_(checksJson, 'checklist');
  if (sizeErr) return errOut_('VALIDATION', sizeErr);

  return withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.BLUEPRINTS, HEADERS_BLUEPRINTS);
    const col = getHeaderColMap_(sheet, HEADERS_BLUEPRINTS);
    const rows = sheet.getDataRange().getValues();
    const now = nowWib_();
    const idIdx = colIdx_(col, 'blueprint_id', COL_AH_BLUEPRINTS.BLUEPRINT_ID);
    let targetRow = -1;
    for (let i = 1; i < rows.length; i++) {
      if (normalizeBlueprintId_(asString_(rows[i][idIdx])) === bpId) {
        targetRow = i + 1;
        break;
      }
    }
    const bpFieldMap = {
      blueprint_id: bpId,
      name: sanitizeSheetCell_(sanitizeSingleLine_(bp.name || bpId, 120)),
      category: sanitizeSheetCell_(sanitizeSingleLine_(bp.category || 'Custom', 80)),
      default_price: sanitizeSheetCell_(sanitizeSingleLine_(bp.default_price || 'Ditentukan Setelah Discovery Brief', 80)),
      default_dp_percent: sanitizeSheetCell_(sanitizeSingleLine_(bp.default_dp_percent || 'DP 50% / Pelunasan 50%', 80)),
      default_timeline: sanitizeSheetCell_(sanitizeSingleLine_(bp.default_timeline || 'Menyesuaikan Hasil Discovery Brief', 120)),
      scope_json: scopeJson,
      data_blocks_json: blocksJson,
      checklists_json: checksJson,
      updated_at: now
    };
    if (targetRow !== -1) {
      updateRowByColMap_(sheet, targetRow, col, HEADERS_BLUEPRINTS, bpFieldMap);
    } else {
      sheet.appendRow(buildMappedRow_(sheet, HEADERS_BLUEPRINTS, col, bpFieldMap));
    }
    SpreadsheetApp.flush();
    bumpSyncVersion_('__ADMIN_ONLY__');
    return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION, blueprint_id: bpId, updated_at: now };
  });
}

function handleAdminDeleteBlueprint_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const rawBpId = String(body.blueprintId || '').trim();
  if (!rawBpId) return errOut_('VALIDATION', 'ID Blueprint wajib diisi.');
  const bpId = normalizeBlueprintId_(rawBpId);
  if (PROTECTED_BLUEPRINTS.indexOf(bpId) !== -1) {
    return errOut_('VALIDATION', 'Blueprint bawaan (' + bpId + ') dilindungi dan tidak dapat dihapus.');
  }

  return withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const projSheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
    if (projSheet && projSheet.getLastRow() > 1) {
      const pCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
      const projRows = projSheet.getDataRange().getValues();
      const bpColIdx = colIdx_(pCol, 'blueprint_id', COL_AH_PROJECTS.BLUEPRINT_ID);
      let usedCount = 0;
      for (let p = 1; p < projRows.length; p++) {
        if (normalizeBlueprintId_(asString_(projRows[p][bpColIdx])) === bpId) {
          usedCount += 1;
        }
      }
      if (usedCount > 0) {
        return errOut_('VALIDATION', 'Blueprint tidak dapat dihapus karena masih digunakan oleh ' + usedCount + ' proyek.');
      }
    }

    const sheet = ensureSheet_(ss, PORTAL_SHEETS.BLUEPRINTS, HEADERS_BLUEPRINTS);
    const col = getHeaderColMap_(sheet, HEADERS_BLUEPRINTS);
    const rows = sheet.getDataRange().getValues();
    const idIdx = colIdx_(col, 'blueprint_id', COL_AH_BLUEPRINTS.BLUEPRINT_ID);
    for (let i = rows.length - 1; i >= 1; i--) {
      if (normalizeBlueprintId_(asString_(rows[i][idIdx])) === bpId) {
        sheet.deleteRow(i + 1);
        SpreadsheetApp.flush();
        bumpSyncVersion_('__ADMIN_ONLY__');
        return { ok: true, backend_version: BACKEND_VERSION, deleted: bpId };
      }
    }
    return errOut_('NOT_FOUND', 'Blueprint tidak ditemukan.');
  });
}

function handleAdminSaveInvoice_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const inv = body.invoice || {};
  const projectId = normalizeProjectId_(inv.project_id);
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek invoice wajib diisi.');

  const status = String(inv.status || 'UNPAID').trim().toUpperCase();
  if (VALID_INVOICE_STATUSES.indexOf(status) === -1) {
    return errOut_('VALIDATION', 'Status invoice tidak valid.');
  }

  const items = Array.isArray(inv.items) ? inv.items.map(function (it) {
    const cleanNote = sanitizeSingleLine_(it.note || '', 160);
    const entry = {
      description: sanitizeSingleLine_(it.description || '', 200),
      qty: Math.max(0, asNumber_(it.qty, 0)),
      unit_price: Math.max(0, asNumber_(it.unit_price, 0))
    };
    if (cleanNote) entry.note = cleanNote;
    return entry;
  }).filter(function (it) { return Boolean(it.description); }) : [];

  if (!items.length) {
    return errOut_('VALIDATION', 'Invoice wajib memiliki minimal 1 item dengan deskripsi.');
  }

  const rawIssueDate = inv.issue_date !== undefined ? sanitizeSingleLine_(asString_(inv.issue_date || ''), 24) : '';
  const rawDueDate = inv.due_date !== undefined ? sanitizeSingleLine_(asString_(inv.due_date || ''), 24) : '';
  if (rawIssueDate && !isValidIsoDateTime_(rawIssueDate)) {
    return errOut_('VALIDATION', 'Format tanggal terbit invoice harus YYYY-MM-DD yang valid.');
  }
  if (rawDueDate && !isValidIsoDateTime_(rawDueDate)) {
    return errOut_('VALIDATION', 'Format tanggal jatuh tempo invoice harus YYYY-MM-DD yang valid.');
  }
  const issueDateInput = rawIssueDate ? rawIssueDate.slice(0, 10) : '';
  const dueDateInput = rawDueDate ? rawDueDate.slice(0, 10) : '';
  const paidAtInput = inv.paid_at !== undefined ? sanitizeSingleLine_(asString_(inv.paid_at || ''), 32) : '';
  if (paidAtInput && !isValidIsoDateTime_(paidAtInput)) {
    return errOut_('VALIDATION', 'Format tanggal lunas invoice tidak valid.');
  }

  const subtotal = Math.round(items.reduce(function (s, it) { return s + (it.qty * it.unit_price); }, 0));
  const discount = Math.min(subtotal, Math.max(0, Math.round(asNumber_(inv.discount, 0))));
  const taxPct = Math.max(0, Math.min(100, asNumber_(inv.tax_pct, 0)));
  const grandTotal = Math.round(Math.max(0, subtotal - discount) * (1 + taxPct / 100));
  const itemsJson = JSON.stringify(items);
  const sizeErr = assertCellSizeLimit_(itemsJson, 'daftar item invoice');
  if (sizeErr) return errOut_('VALIDATION', sizeErr);

  const settings = getSettingsMap_();
  const invoiceNoInput = String(inv.invoice_no || '').trim().toUpperCase();

  const writeRes = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek ' + projectId + ' tidak ditemukan.');

    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.INVOICES, HEADERS_INVOICES);
    const col = getHeaderColMap_(sheet, HEADERS_INVOICES);
    const rows = sheet.getDataRange().getValues();
    const now = nowWib_();

    let targetRow = -1;
    let existingInv = null;
    if (invoiceNoInput) {
      for (let i = 1; i < rows.length; i++) {
        const mapped = mapInvoiceRow_(rows[i], col);
        if (mapped.invoice_no === invoiceNoInput) {
          targetRow = i + 1;
          existingInv = mapped;
          break;
        }
      }
      if (!existingInv) {
        return errOut_('NOT_FOUND', 'Invoice ' + invoiceNoInput + ' tidak ditemukan untuk diperbarui.');
      }
      if (existingInv.project_id !== project.project_id) {
        return errOut_('VALIDATION', 'Invoice ' + invoiceNoInput + ' milik proyek ' + existingInv.project_id + ' dan tidak dapat dipindahkan.');
      }
    }

    const invoiceNo = invoiceNoInput || (nextMonthlySeqId_(sheet, colIdx_(col, 'invoice_no', COL_AH_INVOICES.INVOICE_NO), 'INV') + buildInvoiceTermSuffix_(inv));
    const paidAt = status === 'PAID'
      ? (paidAtInput || (existingInv && existingInv.paid_at) || now)
      : '';
    const issueDateVal = issueDateInput || (existingInv && existingInv.issue_date) || now.slice(0, 10);

    const rawPaymentInfo = Object.assign(
      parseJsonSafe_(settings.DEVELOPER_BANK_JSON, defaultDeveloperBank_()),
      inv.payment_info || {}
    );
    rawPaymentInfo.qris_url = sanitizeHttpUrl_(rawPaymentInfo.qris_url, false);
    const paymentInfoJson = JSON.stringify(rawPaymentInfo);

    const proofUrl = inv.payment_proof_url !== undefined
      ? (sanitizeHttpUrl_(inv.payment_proof_url, false) || (existingInv ? existingInv.payment_proof_url : ''))
      : (existingInv ? existingInv.payment_proof_url : '');

    const invFieldMap = {
      invoice_no: invoiceNo,
      project_id: project.project_id,
      title: sanitizeSheetCell_(sanitizeSingleLine_(inv.title || ('Tagihan ' + project.project_id), 160)),
      issue_date: issueDateVal,
      due_date: dueDateInput,
      items_json: itemsJson,
      subtotal: subtotal,
      discount: discount,
      tax_pct: taxPct,
      grand_total: grandTotal,
      payment_info_json: paymentInfoJson,
      status: status,
      payment_proof_url: proofUrl,
      client_note: sanitizeSheetCell_(String(inv.client_note !== undefined ? inv.client_note : (existingInv ? existingInv.client_note : '')).trim()),
      admin_note: sanitizeSheetCell_(String(inv.admin_note !== undefined ? inv.admin_note : (existingInv ? existingInv.admin_note : '')).trim()),
      paid_at: paidAt,
      created_at: existingInv ? existingInv.created_at : now,
      updated_at: now
    };
    const rowValues = buildMappedRow_(sheet, HEADERS_INVOICES, col, invFieldMap);

    if (targetRow !== -1) {
      updateRowByColMap_(sheet, targetRow, col, HEADERS_INVOICES, invFieldMap);
    } else {
      sheet.appendRow(rowValues);
    }
    const mappedInv = mapInvoiceRow_(rowValues, col);
    const allProjInvs = getInvoicesForProject_(project.project_id, true, false);
    reconcileMissingInvoicesInMemory_(project, allProjInvs, { ss: ss, persist: true, excludeInvNo: invoiceNo });
    const updatedMs = syncInvoiceToProjectMilestones_(ss, project, mappedInv, {
      term_code: inv.term_code || '',
      preserveExistingEnabled: Boolean(existingInv && (existingInv.status === status || (status !== 'DRAFT' && status !== 'VOID' && existingInv.status !== 'DRAFT' && existingInv.status !== 'VOID')))
    });
    SpreadsheetApp.flush();

    return {
      ok: true,
      project: project,
      invoiceNo: invoiceNo,
      mappedInv: mappedInv,
      milestones: updatedMs,
      prev_status: existingInv ? existingInv.status : ''
    };
  });

  if (!writeRes.ok) return writeRes;

  let emailStatus = 'SKIPPED';
  if (body.notifyClient && status !== 'DRAFT' && asBool_(settings.EMAIL_ENABLED, true)) {
    emailStatus = sendInvoiceReceiptToClient_(settings, writeRes.project, writeRes.mappedInv);
  }

  if (status === 'PAID' && writeRes.prev_status !== 'PAID') {
    recordDeveloperNotification_('payment_received', writeRes.project,
      { invoice_no: writeRes.invoiceNo });
  }
  bumpSyncVersion_(writeRes.project.project_id);

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    invoice_no: writeRes.invoiceNo,
    grand_total: grandTotal,
    status: status,
    email_status: emailStatus
  };
}

function handleAdminDeleteInvoice_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const invoiceNo = String(body.invoiceNo || '').trim().toUpperCase();
  if (!invoiceNo) return errOut_('VALIDATION', 'Nomor invoice wajib diisi.');

  return withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.INVOICES, HEADERS_INVOICES);
    const col = getHeaderColMap_(sheet, HEADERS_INVOICES);
    const rows = sheet.getDataRange().getValues();
    const noIdx = colIdx_(col, 'invoice_no', COL_AH_INVOICES.INVOICE_NO);
    const pidIdx = colIdx_(col, 'project_id', COL_AH_INVOICES.PROJECT_ID);
    for (let i = rows.length - 1; i >= 1; i--) {
      if (asString_(rows[i][noIdx]).trim().toUpperCase() === invoiceNo) {
        const deletedProjId = normalizeProjectId_(asString_(rows[i][pidIdx]));
        sheet.deleteRow(i + 1);
        if (deletedProjId) {
          const delProj = findProjectRow_(deletedProjId);
          if (delProj) removeDeletedInvoiceFromMilestones_(ss, delProj, invoiceNo);
        }
        SpreadsheetApp.flush();
        bumpSyncVersion_(deletedProjId || '__ADMIN_ONLY__');
        return { ok: true, backend_version: BACKEND_VERSION, deleted: invoiceNo };
      }
    }
    return errOut_('NOT_FOUND', 'Invoice tidak ditemukan.');
  });
}

function handleAdminGetSubmissionDetail_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const subId = String(body.submissionId || '').trim().toUpperCase();
  if (!subId) return errOut_('VALIDATION', 'ID kiriman wajib diisi.');

  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.SUBMISSIONS);
  if (!sheet || sheet.getLastRow() === 0) return errOut_('NOT_FOUND', 'Kiriman tidak ditemukan.');
  const col = getHeaderColMap_(sheet, HEADERS_SUBMISSIONS);
  const rows = sheet.getDataRange().getValues();
  const idIdx = colIdx_(col, 'submission_id', COL_AH_SUBMISSIONS.SUBMISSION_ID);

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (asString_(r[idIdx]).trim().toUpperCase() === subId) {
      const pid = normalizeProjectId_(asString_(r[colIdx_(col, 'project_id', COL_AH_SUBMISSIONS.PROJECT_ID)]));
      const rawPayloadJson = asString_(r[colIdx_(col, 'payload_json', COL_AH_SUBMISSIONS.PAYLOAD_JSON)]) || '{}';
      const parsedPayload = parseJsonSafe_(rawPayloadJson, {});
      let sigPreviewUrl = '';
      let sigPreviewDataUrl = '';
      if (parsedPayload && parsedPayload.signatureDriveFileId) {
        try {
          const f = DriveApp.getFileById(parsedPayload.signatureDriveFileId);
          sigPreviewUrl = f.getUrl();
          const blob = f.getBlob();
          const mime = blob.getContentType() || 'image/png';
          sigPreviewDataUrl = 'data:' + mime + ';base64,' + Utilities.base64Encode(blob.getBytes());
        } catch (e) {
          sigPreviewUrl = '';
          sigPreviewDataUrl = '';
        }
      }
      return {
        ok: true,
        backend_version: BACKEND_VERSION,
        submission: {
          submission_id: subId,
          project_id: pid,
          page_key: asString_(r[colIdx_(col, 'page_key', COL_AH_SUBMISSIONS.PAGE_KEY)]),
          mode: asString_(r[colIdx_(col, 'mode', COL_AH_SUBMISSIONS.MODE)]),
          client_name: asString_(r[colIdx_(col, 'client_name', COL_AH_SUBMISSIONS.CLIENT_NAME)]),
          client_email: asString_(r[colIdx_(col, 'client_email', COL_AH_SUBMISSIONS.CLIENT_EMAIL)]),
          summary_text: asString_(r[colIdx_(col, 'summary_text', COL_AH_SUBMISSIONS.SUMMARY_TEXT)]),
          payload_json: rawPayloadJson,
          signature_name: asString_(r[colIdx_(col, 'signature_name', COL_AH_SUBMISSIONS.SIGNATURE_NAME)]),
          signature_view_url: sigPreviewUrl,
          signature_preview_data_url: sigPreviewDataUrl,
          submitted_at: asString_(r[colIdx_(col, 'submitted_at', COL_AH_SUBMISSIONS.SUBMITTED_AT)]),
          review_status: asString_(r[colIdx_(col, 'review_status', COL_AH_SUBMISSIONS.REVIEW_STATUS)]) || 'PENDING_REVIEW',
          review_note: asString_(r[colIdx_(col, 'review_note', COL_AH_SUBMISSIONS.REVIEW_NOTE)]),
          reviewed_at: asString_(r[colIdx_(col, 'reviewed_at', COL_AH_SUBMISSIONS.REVIEWED_AT)])
        },
        assets: getAssetsForProject_(pid, false)
      };
    }
  }
  return errOut_('NOT_FOUND', 'Kiriman tidak ditemukan.');
}

function handleAdminDeleteSubmission_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const subId = String(body.submissionId || body.submission_id || '').trim().toUpperCase();
  if (!subId) return errOut_('VALIDATION', 'ID kiriman wajib diisi.');

  const res = withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ss.getSheetByName(PORTAL_SHEETS.SUBMISSIONS);
    if (!sheet || sheet.getLastRow() <= 1) return errOut_('NOT_FOUND', 'Kiriman tidak ditemukan.');
    const col = getHeaderColMap_(sheet, HEADERS_SUBMISSIONS);
    const rows = sheet.getDataRange().getValues();
    const idIdx = colIdx_(col, 'submission_id', COL_AH_SUBMISSIONS.SUBMISSION_ID);
    const pidIdx = colIdx_(col, 'project_id', COL_AH_SUBMISSIONS.PROJECT_ID);
    const pageIdx = colIdx_(col, 'page_key', COL_AH_SUBMISSIONS.PAGE_KEY);

    for (let i = rows.length - 1; i >= 1; i--) {
      if (asString_(rows[i][idIdx]).trim().toUpperCase() === subId) {
        const pid = normalizeProjectId_(asString_(rows[i][pidIdx]));
        const pk = asString_(rows[i][pageIdx]).trim().toLowerCase();
        sheet.deleteRow(i + 1);
        const project = pid ? findProjectRow_(pid) : null;
        if (project && pk) {
          reconcileLatestStateFromSubmissions_(ss, project, pk, false);
        }
        SpreadsheetApp.flush();
        return { ok: true, project_id: pid, page_key: pk };
      }
    }
    return errOut_('NOT_FOUND', 'Kiriman tidak ditemukan.');
  });

  if (!res.ok) return res;
  const syncVer = bumpSyncVersion_(res.project_id || '__ADMIN_ONLY__');
  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION,
    sync_version: syncVer,
    deleted_submission_id: subId,
    project_id: res.project_id,
    page_key: res.page_key
  };
}

function handleAdminSetPageReview_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id);
  const pageKey = String(body.pageKey || body.page_key || '').trim().toLowerCase();
  const submissionId = String(body.submissionId || body.submission_id || '').trim().toUpperCase();
  const reviewStatus = String(body.reviewStatus || 'APPROVED').trim().toUpperCase();
  const reviewNote = String(body.reviewNote || '').trim().slice(0, 2000);

  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  if (VALID_PAGES.indexOf(pageKey) === -1) return errOut_('VALIDATION', 'Halaman review tidak valid.');
  if (VALID_REVIEW_STATUSES.indexOf(reviewStatus) === -1) {
    return errOut_('VALIDATION', 'Status review tidak valid.');
  }

  const settings = getSettingsMap_();

  const writeRes = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');

    const ss = getPortalSpreadsheet_();
    const now = nowWib_();

    if (submissionId) {
      const subSheet = ensureSheet_(ss, PORTAL_SHEETS.SUBMISSIONS, HEADERS_SUBMISSIONS);
      const sCol = getHeaderColMap_(subSheet, HEADERS_SUBMISSIONS);
      const subRows = subSheet.getDataRange().getValues();
      const sIdIdx = colIdx_(sCol, 'submission_id', COL_AH_SUBMISSIONS.SUBMISSION_ID);
      const sPidIdx = colIdx_(sCol, 'project_id', COL_AH_SUBMISSIONS.PROJECT_ID);
      const sPageIdx = colIdx_(sCol, 'page_key', COL_AH_SUBMISSIONS.PAGE_KEY);
      let foundSub = false;
      const sModeIdx = colIdx_(sCol, 'mode', COL_AH_SUBMISSIONS.MODE);
      const sAtIdx = colIdx_(sCol, 'submitted_at', COL_AH_SUBMISSIONS.SUBMITTED_AT);
      let latestSubmitAt = '';
      for (let j = 1; j < subRows.length; j++) {
        if (normalizeProjectId_(asString_(subRows[j][sPidIdx])) === project.project_id &&
            asString_(subRows[j][sPageIdx]).trim().toLowerCase() === pageKey &&
            asString_(subRows[j][sModeIdx]).trim().toUpperCase() === 'SUBMIT') {
          const at = asString_(subRows[j][sAtIdx]);
          if (at > latestSubmitAt) latestSubmitAt = at;
        }
      }
      for (let i = 1; i < subRows.length; i++) {
        if (asString_(subRows[i][sIdIdx]).trim().toUpperCase() === submissionId) {
          if (normalizeProjectId_(asString_(subRows[i][sPidIdx])) !== project.project_id ||
              asString_(subRows[i][sPageIdx]).trim().toLowerCase() !== pageKey) {
            return errOut_('VALIDATION', 'ID kiriman tidak cocok dengan proyek atau halaman yang direview.');
          }
          if (asString_(subRows[i][sModeIdx]).trim().toUpperCase() !== 'SUBMIT' || asString_(subRows[i][sAtIdx]) < latestSubmitAt) {
            return errOut_('VALIDATION', 'Hanya kiriman final terbaru yang dapat direview.');
          }
          subSheet.getRange(i + 1, colIdx_(sCol, 'review_status', COL_AH_SUBMISSIONS.REVIEW_STATUS) + 1).setValue(reviewStatus);
          subSheet.getRange(i + 1, colIdx_(sCol, 'review_note', COL_AH_SUBMISSIONS.REVIEW_NOTE) + 1).setValue(sanitizeSheetCell_(reviewNote));
          subSheet.getRange(i + 1, colIdx_(sCol, 'reviewed_at', COL_AH_SUBMISSIONS.REVIEWED_AT) + 1).setValue(now);
          foundSub = true;
          break;
        }
      }
      if (!foundSub) {
        return errOut_('NOT_FOUND', 'ID kiriman tidak ditemukan.');
      }
    }

    const latestSheet = ensureSheet_(ss, PORTAL_SHEETS.LATEST_STATE, HEADERS_LATEST);
    const lCol = getHeaderColMap_(latestSheet, HEADERS_LATEST);
    const stateKey = project.project_id + '__' + pageKey;
    const latestRows = latestSheet.getDataRange().getValues();
    const lKeyIdx = colIdx_(lCol, 'state_key', COL_AH_LATEST.STATE_KEY);
    let foundLatest = false;
    for (let i = 1; i < latestRows.length; i++) {
      if (asString_(latestRows[i][lKeyIdx]).trim() === stateKey) {
        latestSheet.getRange(i + 1, colIdx_(lCol, 'review_status', COL_AH_LATEST.REVIEW_STATUS) + 1).setValue(reviewStatus);
        latestSheet.getRange(i + 1, colIdx_(lCol, 'review_note', COL_AH_LATEST.REVIEW_NOTE) + 1).setValue(sanitizeSheetCell_(reviewNote));
        latestSheet.getRange(i + 1, colIdx_(lCol, 'reviewed_at', COL_AH_LATEST.REVIEWED_AT) + 1).setValue(now);
        foundLatest = true;
        break;
      }
    }
    if (!foundLatest) {
      latestSheet.appendRow(buildMappedRow_(latestSheet, HEADERS_LATEST, lCol, {
        state_key: stateKey,
        project_id: project.project_id,
        page_key: pageKey,
        mode: 'SUBMIT',
        payload_json: '{}',
        updated_at: now,
        review_status: reviewStatus,
        review_note: sanitizeSheetCell_(reviewNote),
        reviewed_at: now
      }));
    }

    const projSheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
    const pCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
    const revObj = Object.assign({}, project.review_status || {});
    revObj[pageKey] = { status: reviewStatus, note: reviewNote, reviewed_at: now };
    projSheet.getRange(project.rowIndex, colIdx_(pCol, 'review_status_json', COL_AH_PROJECTS.REVIEW_STATUS_JSON) + 1).setValue(JSON.stringify(revObj));
    if (pageKey === 'proposal' && reviewStatus === 'APPROVED') {
      const updatedCom = Object.assign({}, project.commercial || {});
      if (updatedCom.price_agreed !== true || updatedCom.price_agreement_revoked) {
        updatedCom.price_agreed = true;
        updatedCom.price_agreement_revoked = false;
        updatedCom.price_agreed_at = updatedCom.price_agreed_at || now;
        updatedCom.price_agreed_by = updatedCom.price_agreed_by || project.client_name || 'Proposal Disetujui';
        projSheet.getRange(project.rowIndex, colIdx_(pCol, 'commercial_json', COL_AH_PROJECTS.COMMERCIAL_JSON) + 1).setValue(JSON.stringify(updatedCom));
      }
    }
    if (project.milestones && Array.isArray(project.milestones.phases)) {
      const msCopy = JSON.parse(JSON.stringify(project.milestones));
      const msNext = reviewStatus === 'APPROVED' ? 'DONE' : (reviewStatus === 'REVISION_NEEDED' ? 'IN_PROGRESS' : '');
      if (msNext && syncMilestoneStatusForPage_(msCopy, pageKey, msNext, reviewStatus === 'APPROVED')) {
        projSheet.getRange(project.rowIndex, colIdx_(pCol, 'milestones_json', COL_AH_PROJECTS.MILESTONES_JSON) + 1).setValue(JSON.stringify(msCopy));
        if (reviewStatus === 'APPROVED') {
          const nextAp = activateInProgressMilestonePages_(project.active_pages, msCopy);
          if (nextAp) {
            projSheet.getRange(project.rowIndex, colIdx_(pCol, 'active_pages_json', COL_AH_PROJECTS.ACTIVE_PAGES_JSON) + 1).setValue(JSON.stringify(nextAp));
          }
        }
        if (pageKey.indexOf('custom_') === 0 && project.project_config && Array.isArray(project.project_config.custom_stages)) {
          const cfgCopy = Object.assign({}, project.project_config, {
            custom_stages: project.project_config.custom_stages.map(function (cs) {
              return (cs && cs.key === pageKey) ? Object.assign({}, cs, { done: msNext === 'DONE' }) : cs;
            })
          });
          projSheet.getRange(project.rowIndex, colIdx_(pCol, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(JSON.stringify(cfgCopy));
        }
      }
    }
    projSheet.getRange(project.rowIndex, colIdx_(pCol, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
    SpreadsheetApp.flush();

    return { ok: true, project: project, now: now };
  });

  if (!writeRes.ok) return writeRes;

  let emailStatus = 'SKIPPED';
  if (body.notifyClient && isValidEmail_(writeRes.project.client_email) && asBool_(settings.EMAIL_ENABLED, true)) {
    try {
      MailApp.sendEmail({
        to: writeRes.project.client_email.trim(),
        subject: '[' + sanitizeAgencyName_(settings.AGENCY_NAME) + '] Status Review ' + sanitizeSingleLine_(PAGE_LABELS[pageKey] || pageKey, 60) + ': ' + reviewStatus,
        body: 'Halo ' + sanitizeSingleLine_(writeRes.project.client_name || 'Klien', 80) + ',\n\nHasil review untuk "' + (PAGE_LABELS[pageKey] || pageKey) + '" pada proyek ' + writeRes.project.project_id + ': ' + reviewStatus + '\nCatatan Pengembang:\n' + (reviewNote || 'Disetujui.')
      });
      emailStatus = 'SENT';
    } catch (e) {
      emailStatus = 'ERROR: ' + e.message;
    }
  }

  bumpSyncVersion_(writeRes.project.project_id);

  return {
    ok: true,
    backend_version: BACKEND_VERSION,
    review_status: reviewStatus,
    reviewed_at: writeRes.now,
    email_status: emailStatus
  };
}

function setSettingValuesBatch_(sheet, updatesMap) {
  const col = getHeaderColMap_(sheet, HEADERS_SETTINGS);
  const kIdx = colIdx_(col, 'key', COL_AH_SETTINGS.KEY);
  const vIdx = colIdx_(col, 'value', COL_AH_SETTINGS.VALUE);
  const rows = sheet.getDataRange().getValues();
  const rowIndexByKey = {};
  for (let i = 1; i < rows.length; i++) {
    const k = asString_(rows[i][kIdx]).trim();
    if (k) rowIndexByKey[k] = i + 1;
  }
  Object.keys(updatesMap).forEach(function (k) {
    const val = sanitizeSheetCell_(String(updatesMap[k]));
    if (rowIndexByKey[k]) {
      sheet.getRange(rowIndexByKey[k], vIdx + 1).setValue(val);
    } else {
      sheet.appendRow([k, val, '']);
    }
  });
}

/* --- Fase 5 portal simple + notifikasi (r132/r133, rencana 7 + 8) ---
   Bahasa per proyek (bawaan ID proyek lama), mode libur/sakit,
   log notifikasi developer (tanda tangan + pembayaran cair langsung
   dengan langkah berikutnya + tautan pratinjau tab Kerja), rangkuman
   pagi/sore Menunggu kamu, pengingat perpanjangan garansi/domain/
   hosting. Semua khusus developer: tidak ada pesan otomatis ke
   klien; pengiriman ke Sigit lewat email developer + popup/badge
   tab Kerja (r133), WhatsApp otomatis tidak dipakai. */
function normalizeProjectLanguage_(raw) {
  return asString_(raw || '').trim().toLowerCase() === 'en' ? 'en' : 'id';
}
function projectLanguageOf_(project) {
  const cfg = (project && project.project_config) || {};
  return normalizeProjectLanguage_(cfg.project_language || (project && project.project_language) || '');
}
function normalizeRenewalAck_(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  ['warranty', 'domain', 'hosting'].forEach(function (k) {
    const e = raw[k];
    if (!e || typeof e !== 'object') return;
    const end = asString_(e.end_date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return;
    out[k] = { end_date: end,
      by: sanitizeSingleLine_(e.by || 'Sigit', 80),
      at: sanitizeSingleLine_(e.at || '', 40) };
  });
  return out;
}
function normalizeHolidayMode_(raw) {
  const h = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const until = asString_(h.until || '').trim();
  return {
    until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : '',
    hold_urgent: h.hold_urgent === true,
    set_by: sanitizeSingleLine_(h.set_by || '', 80),
    set_at: sanitizeSingleLine_(h.set_at || '', 40)
  };
}
function todayWibIso_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
}
function holidayModeState_(settings, todayIso) {
  const h = normalizeHolidayMode_(parseJsonSafe_(
    (settings && settings.HOLIDAY_MODE_JSON) || '{}', {}));
  const today = /^\d{4}-\d{2}-\d{2}$/.test(asString_(todayIso || '').trim())
    ? asString_(todayIso).trim() : todayWibIso_();
  const active = Boolean(h.until) && today <= h.until;
  const daysLeft = h.until
    ? Math.round((Date.parse(h.until + 'T00:00:00Z') -
        Date.parse(today + 'T00:00:00Z')) / 86400000) : null;
  return {
    active: active, until: h.until, expired: Boolean(h.until) && !active,
    hold_urgent: h.hold_urgent, hold_non_urgent: active,
    urgent_immediate: !active || !h.hold_urgent,
    notice_id: active
      ? 'Sedang tidak aktif sampai ' + h.until +
        '. Portal dan pembayaran tetap bisa dilakukan; pesan tetap diterima dan dibalas setelah tanggal tersebut.'
      : '',
    notice_en: active
      ? 'Currently inactive until ' + h.until +
        '. The portal and payments still work; messages are received and answered after that date.'
      : '',
    developer_reminder: active && daysLeft !== null && daysLeft <= 1,
    set_by: h.set_by, set_at: h.set_at
  };
}
function getDeveloperNotifications_(settings) {
  const list = parseJsonSafe_(
    (settings && settings.DEVELOPER_NOTIFICATIONS_JSON) || '[]', []);
  return Array.isArray(list) ? list.filter(function (e) {
    return e && typeof e === 'object' && e.id && e.type;
  }).slice(-100) : [];
}
function notificationEventModel_(type, project, extra) {
  const pid = asString_((project && project.project_id) ||
    (extra && extra.project_id) || '').trim();
  const name = sanitizeSingleLine_((project &&
    (project.brand_name || project.client_name)) || pid, 120);
  const page = asString_((extra && extra.page_key) || '').trim();
  const invoiceNo = asString_((extra && extra.invoice_no) || '').trim();
  const isSig = type === 'signature_received';
  return {
    id: 'NTF-' + generateRandomHex_(6).toUpperCase(),
    type: isSig ? 'signature_received' : 'payment_received',
    project_id: pid, project_name: name,
    page_key: page, invoice_no: invoiceNo,
    at: nowWib_(), immediate: true, developer_only: true,
    read_at: '', ack_by: '',
    next_step_id: isSig
      ? 'Periksa tanda tangan' + (page ? ' halaman ' + page : '') +
        ', lalu terbitkan versi FINAL dokumennya dari antrean Siap Pratinjau.'
      : 'Pembayaran' + (invoiceNo ? ' invoice ' + invoiceNo : '') +
        ' cair. Periksa lalu terbitkan kwitansi + versi LUNAS dari antrean Siap Pratinjau.',
    preview_link: '?developer=1&tab=kerja' +
      (pid ? '&project=' + encodeURIComponent(pid) : '') + '#siap-pratinjau'
  };
}

/* --- Pengiriman notifikasi developer (r133, keputusan Sigit
   20 Des 2026 18:50 WIB): email ke developer + popup/badge di tab
   Kerja. WhatsApp otomatis TIDAK dipakai (ribet/berbayar); WA ke
   klien tetap manual oleh developer. Email hanya ke alamat
   developer (ADMIN_EMAIL / pemilik spreadsheet), tidak pernah ke
   klien, dan menghormati EMAIL_ENABLED + mode libur. --- */
const DEVELOPER_PORTAL_URL_ = 'https://agency.sigitadi.id/';
function developerKerjaLink_(projectId) {
  return DEVELOPER_PORTAL_URL_ + '?developer=1&tab=kerja' +
    (projectId ? '&project=' + encodeURIComponent(projectId) : '') +
    '#siap-pratinjau';
}
function sendDeveloperNotificationEmail_(settings, ev) {
  try {
    if (!asBool_(settings.EMAIL_ENABLED, true)) return 'DISABLED';
    if (ev && ev.held) return 'HELD_HOLIDAY';
    const recipient = resolveAdminEmail_(settings);
    if (!recipient) return 'NO_ADMIN_EMAIL';
    const agency = sanitizeAgencyName_(settings.AGENCY_NAME);
    const isSig = ev.type === 'signature_received';
    const title = isSig ? 'Tanda tangan masuk' : 'Pembayaran cair';
    const subject = '[' + agency + '] ' + title + ' — ' +
      sanitizeSingleLine_(ev.project_name || ev.project_id, 80) +
      (ev.invoice_no ? ' (' + sanitizeSingleLine_(ev.invoice_no, 40) + ')' : '');
    const body =
      title + '\n' +
      'Proyek: ' + sanitizeSingleLine_(ev.project_name || '-', 120) +
        ' (' + sanitizeSingleLine_(ev.project_id || '-', 40) + ')\n' +
      (ev.invoice_no ? 'Invoice: ' + sanitizeSingleLine_(ev.invoice_no, 40) + '\n' : '') +
      (ev.page_key ? 'Halaman: ' + sanitizeSingleLine_(ev.page_key, 40) + '\n' : '') +
      'Waktu: ' + sanitizeSingleLine_(ev.at || '', 40) + '\n\n' +
      'Langkah berikutnya:\n' + sanitizeSingleLine_(ev.next_step_id || '', 400) + '\n\n' +
      'Buka antrean Siap Pratinjau tab Kerja:\n' +
      developerKerjaLink_(ev.project_id) + '\n\n' +
      'Email ini khusus developer; tidak ada pesan otomatis ke klien.';
    MailApp.sendEmail({ to: recipient, subject: subject, body: body });
    return 'SENT';
  } catch (err) {
    try { Logger.log('sendDeveloperNotificationEmail error: ' + (err && err.message ? err.message : err)); } catch (e) {}
    return 'ERROR_SEND';
  }
}
function getNotificationSummaryState_(settings) {
  const st = parseJsonSafe_(
    (settings && settings.NOTIFICATION_SUMMARY_STATE_JSON) || '{}', {});
  return (st && typeof st === 'object' && !Array.isArray(st)) ? st : {};
}
function saveNotificationSummaryState_(state) {
  const ss = getPortalSpreadsheet_();
  const sheet = ensureSheet_(ss, PORTAL_SHEETS.SETTINGS, HEADERS_SETTINGS);
  setSettingValuesBatch_(sheet, {
    NOTIFICATION_SUMMARY_STATE_JSON: JSON.stringify(state || {})
  });
  SpreadsheetApp.flush();
}
// Rangkuman pagi/sore + pengingat perpanjangan lewat email developer.
// Pagi: antrean menunggu + renewal yang levelnya baru (sebulan ->
// seminggu -> lewat; tidak diulang tiap hari untuk level yang sama).
// Sore: hanya bila berubah sejak pagi atau menunggu >1 hari
// (buildNotificationSummary_). Mode libur menahan; force hanya untuk
// tombol manual developer (tetap hanya ke email developer).
function sendDeveloperSummaryEmail_(period, opts) {
  const o = opts || {};
  try {
    const settings = getSettingsMap_();
    if (!asBool_(settings.EMAIL_ENABLED, true)) return { status: 'DISABLED' };
    const recipient = resolveAdminEmail_(settings);
    if (!recipient) return { status: 'NO_ADMIN_EMAIL' };
    const per = period === 'evening' ? 'evening' : 'morning';
    const state = getNotificationSummaryState_(settings);
    const today = todayWibIso_();
    const summary = buildNotificationSummary_(per,
      per === 'evening' ? asString_(state.morning_fingerprint || '') : '');
    if (summary.held) return { status: 'HELD_HOLIDAY', summary: summary };
    const emailed = (state.renewal_emailed && typeof state.renewal_emailed === 'object')
      ? state.renewal_emailed : {};
    const freshRenewal = (summary.renewal || []).filter(function (r) {
      const key = r.project_id + ':' + r.kind + ':' + r.end_date + ':' + r.level;
      return !emailed[key];
    });
    const unreadUrgent = (summary.urgent_events || []).length;
    const hasContent = (summary.queue || []).length > 0 ||
      freshRenewal.length > 0 || unreadUrgent > 0;
    if (!o.force) {
      if (state[per + '_sent_date'] === today) {
        return { status: 'ALREADY_SENT_TODAY', summary: summary };
      }
      if (per === 'evening' && !summary.send) {
        return { status: 'SKIPPED_' + String(summary.reason || 'unchanged').toUpperCase(),
          summary: summary };
      }
      if (!hasContent) return { status: 'NOTHING_WAITING', summary: summary };
    }
    const agency = sanitizeAgencyName_(settings.AGENCY_NAME);
    const lines = [];
    lines.push(per === 'evening' ? 'Rangkuman sore developer' : 'Rangkuman pagi developer');
    lines.push('Tanggal: ' + today + ' (Asia/Jakarta)');
    lines.push('');
    if ((summary.queue || []).length) {
      lines.push('Menunggu kamu (' + summary.queue.length + '):');
      summary.queue.forEach(function (q) {
        lines.push('- ' + q.code + ' · proyek ' + q.project_id +
          (q.invoice_no ? ' · invoice ' + q.invoice_no : '') +
          (q.kind ? ' · ' + q.kind : '') +
          (q.since ? ' · sejak ' + q.since : ''));
      });
      lines.push('');
    }
    if (freshRenewal.length) {
      lines.push('Pengingat perpanjangan (' + freshRenewal.length + '):');
      freshRenewal.forEach(function (r) {
        lines.push('- ' + r.label_id + ' ' +
          sanitizeSingleLine_(r.project_name || r.project_id, 80) +
          ' berakhir ' + r.end_date + ' (' + r.days_left + ' hari lagi; ' +
          r.source + ')');
      });
      lines.push('');
    }
    if (unreadUrgent) {
      lines.push('Notifikasi tanda tangan/pembayaran belum dibaca: ' + unreadUrgent);
      lines.push('');
    }
    if (!hasContent) {
      lines.push('Tidak ada yang menunggu saat ini.');
      lines.push('');
    }
    lines.push('Buka tab Kerja:');
    lines.push(developerKerjaLink_(''));
    lines.push('');
    lines.push('Email ini khusus developer; penawaran perpanjangan ke klien tetap keputusan dan kiriman manual developer.');
    MailApp.sendEmail({
      to: recipient,
      subject: '[' + agency + '] ' +
        (per === 'evening' ? 'Rangkuman sore' : 'Rangkuman pagi') +
        ' — ' + (summary.queue || []).length + ' menunggu, ' +
        freshRenewal.length + ' perpanjangan',
      body: lines.join('\n')
    });
    freshRenewal.forEach(function (r) {
      emailed[r.project_id + ':' + r.kind + ':' + r.end_date + ':' + r.level] = today;
    });
    state.renewal_emailed = emailed;
    state[per + '_sent_date'] = today;
    if (per === 'morning') state.morning_fingerprint = summary.fingerprint;
    saveNotificationSummaryState_(state);
    return { status: 'SENT', summary: summary, fresh_renewal: freshRenewal.length };
  } catch (err) {
    try { Logger.log('sendDeveloperSummaryEmail error: ' + (err && err.message ? err.message : err)); } catch (e) {}
    return { status: 'ERROR_SEND' };
  }
}
function sendDeveloperMorningSummaryEmail() {
  return sendDeveloperSummaryEmail_('morning', {});
}
function sendDeveloperEveningSummaryEmail() {
  return sendDeveloperSummaryEmail_('evening', {});
}
function developerNotificationTriggerStatus_() {
  const handlers = [];
  try {
    if (typeof ScriptApp !== 'undefined' && ScriptApp.getProjectTriggers) {
      ScriptApp.getProjectTriggers().forEach(function (tr) {
        const h = tr && tr.getHandlerFunction ? tr.getHandlerFunction() : '';
        if (h === 'sendDeveloperMorningSummaryEmail' ||
            h === 'sendDeveloperEveningSummaryEmail') handlers.push(h);
      });
    }
  } catch (e) {}
  return {
    installed: handlers.indexOf('sendDeveloperMorningSummaryEmail') >= 0 &&
      handlers.indexOf('sendDeveloperEveningSummaryEmail') >= 0,
    handlers: handlers,
    morning_hour_wib: 8, evening_hour_wib: 17,
    delivery: 'developer_email_and_in_app'
  };
}
function installDeveloperNotificationTriggers() {
  if (typeof ScriptApp === 'undefined' || !ScriptApp.newTrigger) {
    return { ok: false, status: 'SCRIPTAPP_UNAVAILABLE' };
  }
  const existing = ScriptApp.getProjectTriggers ? ScriptApp.getProjectTriggers() : [];
  existing.forEach(function (tr) {
    const h = tr && tr.getHandlerFunction ? tr.getHandlerFunction() : '';
    if (h === 'sendDeveloperMorningSummaryEmail' ||
        h === 'sendDeveloperEveningSummaryEmail') {
      ScriptApp.deleteTrigger(tr);
    }
  });
  ScriptApp.newTrigger('sendDeveloperMorningSummaryEmail')
    .timeBased().everyDays(1).atHour(8).nearMinute(0).create();
  ScriptApp.newTrigger('sendDeveloperEveningSummaryEmail')
    .timeBased().everyDays(1).atHour(17).nearMinute(0).create();
  const status = developerNotificationTriggerStatus_();
  try {
    SpreadsheetApp.getUi().alert(
      'Email rangkuman developer aktif: pagi ±08.00 dan sore ±17.00 WIB (hanya ke email developer).');
  } catch (e) {}
  return { ok: true, status: 'INSTALLED', triggers: status };
}
function handleAdminInstallNotificationTriggers_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const res = installDeveloperNotificationTriggers();
  return { ok: Boolean(res.ok), backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION, status: res.status,
    triggers: res.triggers || developerNotificationTriggerStatus_() };
}
function handleAdminSendDeveloperSummaryEmail_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const res = sendDeveloperSummaryEmail_(
    body.period === 'evening' ? 'evening' : 'morning', { force: true });
  return { ok: res.status === 'SENT', backend_version: BACKEND_VERSION,
    backend_rev: BACKEND_REVISION, status: res.status,
    fresh_renewal: res.fresh_renewal || 0 };
}
function recordDeveloperNotification_(type, project, extra) {
  try {
    const settings = getSettingsMap_();
    const holiday = holidayModeState_(settings);
    const ev = notificationEventModel_(type, project, extra);
    ev.held = Boolean(holiday.active && !holiday.urgent_immediate);
    ev.delivery = 'developer_email_and_in_app';
    ev.email_status = (extra && extra.email_status)
      ? asString_(extra.email_status)
      : sendDeveloperNotificationEmail_(settings, ev);
    if (ev.email_status === 'SENT') ev.email_sent_at = nowWib_();
    const list = getDeveloperNotifications_(settings);
    list.push(ev);
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.SETTINGS, HEADERS_SETTINGS);
    setSettingValuesBatch_(sheet, {
      DEVELOPER_NOTIFICATIONS_JSON: JSON.stringify(list.slice(-100))
    });
    SpreadsheetApp.flush();
    return ev;
  } catch (err) {
    return null;
  }
}
function evaluateRenewalReminders_(projects, todayIso) {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(asString_(todayIso || '').trim())
    ? asString_(todayIso).trim() : todayWibIso_();
  const labels = { warranty: 'garansi', domain: 'domain', hosting: 'hosting' };
  const out = [];
  (Array.isArray(projects) ? projects : []).forEach(function (proj) {
    if (!proj) return;
    const cfg = proj.project_config || {};
    const na = normalizeRenewalNa_(cfg.renewal_na, cfg);
    const ack = normalizeRenewalAck_(cfg.renewal_ack);
    ['warranty', 'domain', 'hosting'].forEach(function (kind) {
      if (na[kind]) return;
      const end = asString_(cfg[kind + '_end_date'] || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return;
      const days = Math.round((Date.parse(end + 'T00:00:00Z') -
        Date.parse(today + 'T00:00:00Z')) / 86400000);
      if (!isFinite(days) || days > 30) return;
      if (ack[kind] && ack[kind].end_date === end) return;
      const by = asString_(cfg.renewal_updated_by || cfg.warranty_updated_by || '').trim();
      const at = asString_(cfg.renewal_updated_at || cfg.warranty_updated_at || '').trim();
      out.push({
        project_id: asString_(proj.project_id || ''),
        project_name: sanitizeSingleLine_(proj.brand_name || proj.client_name || proj.project_id || '', 120),
        kind: kind, label_id: labels[kind], end_date: end, days_left: days,
        level: days < 0 ? 'overdue' : (days <= 7 ? 'week' : 'month'),
        source: 'tanggal akhir ' + labels[kind] + ' tercatat di proyek' +
          (by ? ' oleh ' + by : '') + (at ? ' pada ' + at : ''),
        developer_only: true, client_message: false
      });
    });
  });
  return out.sort(function (a, b) {
    return a.days_left - b.days_left ||
      String(a.project_id).localeCompare(String(b.project_id));
  });
}
function listAllProjectsForNotifications_() {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const blueprints = getAllBlueprints_();
  const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
  const rows = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const pid = asString_(rows[i][colIdx_(col, 'project_id', COL_AH_PROJECTS.PROJECT_ID)]).trim();
    if (!pid) continue;
    const bpId = asString_(rows[i][colIdx_(col, 'blueprint_id', COL_AH_PROJECTS.BLUEPRINT_ID)]).trim();
    let bp = blueprints[0] || getDefaultBlueprintsSeed_()[0];
    for (let b = 0; b < blueprints.length; b++) {
      if (blueprints[b].blueprint_id === normalizeBlueprintId_(bpId)) { bp = blueprints[b]; break; }
    }
    out.push(mapProjectRow_(rows[i], i + 1, col, bp));
  }
  return out;
}
// Rangkuman pagi/sore: antrean Menunggu kamu diringkas dari kiriman
// menunggu tinjauan, bukti bayar menunggu verifikasi, pengingat
// perpanjangan, dan notifikasi langsung belum dibaca. Sore hanya
// bila berubah sejak pagi (sidik jari) atau menunggu >1 hari; mode
// libur menahan non-mendesak. Khusus developer, tanpa kirim klien.
function buildNotificationSummary_(period, morningFingerprint, preloaded) {
  const settings = (preloaded && preloaded.settings) || getSettingsMap_();
  const holiday = holidayModeState_(settings);
  const projects = (preloaded && preloaded.projects) || listAllProjectsForNotifications_();
  const renewal = evaluateRenewalReminders_(projects);
  const events = getDeveloperNotifications_(settings);
  const queue = [];
  projects.forEach(function (proj) {
    const review = proj.review_status || {};
    Object.keys(review).forEach(function (page) {
      if (review[page] && review[page].status === 'PENDING_REVIEW') {
        queue.push({ code: 'review_pending', project_id: proj.project_id,
          kind: page, since: review[page].reviewed_at || proj.updated_at || '' });
      }
    });
  });
  ((preloaded && preloaded.invoices) || getInvoicesForProject_('*', true, false)).forEach(function (inv) {
    if (inv && String(inv.status || '').toUpperCase() === 'VERIFYING') {
      queue.push({ code: 'payment_proof_review', project_id: inv.project_id,
        invoice_no: inv.invoice_no, since: inv.updated_at || inv.created_at || '' });
    }
  });
  const fingerprint = queue.map(function (q) {
    return q.code + ':' + q.project_id + ':' + (q.invoice_no || q.kind || '');
  }).concat(renewal.map(function (r) {
    return 'renewal:' + r.project_id + ':' + r.kind + ':' + r.end_date;
  })).sort().join('|');
  const nowMs = Date.now();
  const waitingOverDay = queue.some(function (q) {
    const t = q.since ? Date.parse(String(q.since).replace(' ', 'T')) : NaN;
    return isFinite(t) && (nowMs - t) > 86400000;
  });
  const per = period === 'evening' ? 'evening' : 'morning';
  let send = queue.length > 0 || renewal.length > 0;
  let reason = send ? 'waiting_items' : 'nothing_waiting';
  if (per === 'evening' && send) {
    const changed = asString_(morningFingerprint || '') !== fingerprint;
    if (!changed && !waitingOverDay) { send = false; reason = 'unchanged_since_morning'; }
    else reason = changed ? 'changed_since_morning' : 'waiting_over_a_day';
  }
  const held = Boolean(holiday.active) && send;
  if (held) { send = false; reason = 'holiday_hold'; }
  return {
    period: per, send: send, held: held, reason: reason,
    fingerprint: fingerprint, queue: queue, renewal: renewal,
    waiting_count: queue.length, renewal_count: renewal.length,
    waiting_over_day: waitingOverDay, holiday: holiday,
    urgent_events: events.filter(function (e) {
      return e.immediate && !e.read_at &&
        (!holiday.active || holiday.urgent_immediate);
    }),
    held_events: events.filter(function (e) {
      return e.immediate && !e.read_at && holiday.active &&
        !holiday.urgent_immediate;
    }),
    developer_only: true, client_message: false,
    delivery: 'developer_email_and_in_app'
  };
}
function handleAdminGetNotifications_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const settings = getSettingsMap_();
  return {
    ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
    notifications: getDeveloperNotifications_(settings).slice().reverse(),
    holiday: holidayModeState_(settings),
    summary_morning: buildNotificationSummary_('morning', ''),
    summary_evening: buildNotificationSummary_('evening',
      asString_(body.morningFingerprint || ''))
  };
}
function handleAdminAckNotification_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const id = asString_(body.notificationId || body.id || '').trim();
  if (!id) return errOut_('VALIDATION', 'ID notifikasi wajib diisi.');
  const settings = getSettingsMap_();
  const list = getDeveloperNotifications_(settings);
  let found = null;
  list.forEach(function (e) {
    if (e.id === id) { e.read_at = nowWib_(); e.ack_by = 'Sigit'; found = e; }
  });
  if (!found) return errOut_('NOT_FOUND', 'Notifikasi tidak ditemukan.');
  const ss = getPortalSpreadsheet_();
  const sheet = ensureSheet_(ss, PORTAL_SHEETS.SETTINGS, HEADERS_SETTINGS);
  setSettingValuesBatch_(sheet, {
    DEVELOPER_NOTIFICATIONS_JSON: JSON.stringify(list.slice(-100))
  });
  SpreadsheetApp.flush();
  return { ok: true, backend_version: BACKEND_VERSION, notification: found };
}
function handleAdminSetHolidayMode_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const until = asString_(body.until || '').trim();
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) {
    return errOut_('VALIDATION', 'Tanggal akhir mode libur/sakit harus YYYY-MM-DD atau kosong untuk mematikan.');
  }
  const value = normalizeHolidayMode_({
    until: until, hold_urgent: body.holdUrgent === true,
    set_by: 'Sigit', set_at: nowWib_()
  });
  const ss = getPortalSpreadsheet_();
  const sheet = ensureSheet_(ss, PORTAL_SHEETS.SETTINGS, HEADERS_SETTINGS);
  setSettingValuesBatch_(sheet, { HOLIDAY_MODE_JSON: JSON.stringify(value) });
  SpreadsheetApp.flush();
  bumpSyncVersion_();
  return { ok: true, backend_version: BACKEND_VERSION,
    holiday: holidayModeState_(getSettingsMap_()) };
}
function handleAdminSetProjectLanguage_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  const lang = normalizeProjectLanguage_(body.language || body.projectLanguage);
  return writeProjectConfigField_(projectId, function (cfg) {
    cfg.project_language = lang;
    cfg.project_language_by = 'Sigit';
    cfg.project_language_at = nowWib_();
    return { project_language: lang };
  });
}
function handleAdminAckRenewal_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  const kind = asString_(body.kind || '').trim().toLowerCase();
  if (!projectId || ['warranty', 'domain', 'hosting'].indexOf(kind) === -1) {
    return errOut_('VALIDATION', 'Proyek dan jenis perpanjangan (garansi/domain/hosting) wajib valid.');
  }
  return writeProjectConfigField_(projectId, function (cfg) {
    const end = asString_(cfg[kind + '_end_date'] || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      return errOut_('VALIDATION', 'Tanggal akhir ' + kind + ' belum tercatat.');
    }
    cfg.renewal_ack = normalizeRenewalAck_(cfg.renewal_ack);
    cfg.renewal_ack[kind] = { end_date: end, by: 'Sigit', at: nowWib_() };
    return { renewal_ack: cfg.renewal_ack };
  });
}

function handleAdminSaveSettings_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const s = body.settings || {};
  const updates = {};

  if (s.AGENCY_NAME !== undefined) updates.AGENCY_NAME = sanitizeAgencyName_(s.AGENCY_NAME);
  if (s.AGENCY_TAGLINE !== undefined) updates.AGENCY_TAGLINE = sanitizeSingleLine_(s.AGENCY_TAGLINE, 120);
  if (s.DOCUMENT_ABOUT_ID !== undefined) updates.DOCUMENT_ABOUT_ID = sanitizeSingleLine_(s.DOCUMENT_ABOUT_ID, 400);
  if (s.DOCUMENT_ABOUT_EN !== undefined) updates.DOCUMENT_ABOUT_EN = sanitizeSingleLine_(s.DOCUMENT_ABOUT_EN, 400);
  if (s.DOCUMENT_NUMBER_PREFIX !== undefined) updates.DOCUMENT_NUMBER_PREFIX = resolveDocumentSettings_({ DOCUMENT_NUMBER_PREFIX: s.DOCUMENT_NUMBER_PREFIX }).document_number_prefix;
  if (s.PAYMENT_SAFETY_ID !== undefined) updates.PAYMENT_SAFETY_ID = sanitizeSingleLine_(s.PAYMENT_SAFETY_ID, 400);
  if (s.PAYMENT_SAFETY_EN !== undefined) updates.PAYMENT_SAFETY_EN = sanitizeSingleLine_(s.PAYMENT_SAFETY_EN, 400);
  if (s.AGENCY_WHATSAPP !== undefined) updates.AGENCY_WHATSAPP = sanitizeSingleLine_(s.AGENCY_WHATSAPP, 32);
  if (s.ROOT_DRIVE_FOLDER_ID !== undefined) {
    const rawDrive = String(s.ROOT_DRIVE_FOLDER_ID || '').trim();
    if (!rawDrive) {
      updates.ROOT_DRIVE_FOLDER_ID = DEFAULT_ROOT_DRIVE_FOLDER_ID;
    } else {
      const parsedDriveId = extractGoogleResourceId_(rawDrive, 'folder');
      if (!parsedDriveId) {
        return errOut_('VALIDATION', 'Format link atau ID Folder Google Drive tidak valid.');
      }
      updates.ROOT_DRIVE_FOLDER_ID = parsedDriveId;
    }
  }
  if (s.CLIENT_DOCS_ROOT_FOLDER_ID !== undefined) {
    const rawDocs = String(s.CLIENT_DOCS_ROOT_FOLDER_ID || '').trim();
    if (!rawDocs) {
      updates.CLIENT_DOCS_ROOT_FOLDER_ID = '';
    } else {
      const parsedDocsId = extractGoogleResourceId_(rawDocs, 'folder');
      if (!parsedDocsId) {
        return errOut_('VALIDATION', 'Format link atau ID Folder Arsip Dokumen Klien tidak valid.');
      }
      updates.CLIENT_DOCS_ROOT_FOLDER_ID = parsedDocsId;
    }
  }
  let targetSheetAction = null;
  if (s.SPREADSHEET_URL !== undefined || s.SPREADSHEET_ID !== undefined) {
    const rawSheet = String((s.SPREADSHEET_URL !== undefined ? s.SPREADSHEET_URL : s.SPREADSHEET_ID) || '').trim();
    if (!rawSheet) {
      targetSheetAction = { clear: true };
    } else {
      const parsedSheetId = extractGoogleResourceId_(rawSheet, 'sheet');
      if (!parsedSheetId) {
        return errOut_('VALIDATION', 'Format link atau ID Google Sheets tidak valid.');
      }
      targetSheetAction = { id: parsedSheetId };
    }
  }
  if (s.PUBLIC_REQUEST_ENABLED !== undefined) updates.PUBLIC_REQUEST_ENABLED = asBool_(s.PUBLIC_REQUEST_ENABLED, true) ? 'TRUE' : 'FALSE';
  if (s.EMAIL_ENABLED !== undefined) updates.EMAIL_ENABLED = asBool_(s.EMAIL_ENABLED, true) ? 'TRUE' : 'FALSE';
  if (s.ADMIN_EMAIL !== undefined) {
    const parsedAdminEmail = normalizeAdminEmailList_(s.ADMIN_EMAIL);
    if (!parsedAdminEmail.ok) return errOut_('VALIDATION', parsedAdminEmail.error);
    updates.ADMIN_EMAIL = parsedAdminEmail.value;
  }
  if (s.EMAIL_CLIENT_COPY !== undefined) updates.EMAIL_CLIENT_COPY = asBool_(s.EMAIL_CLIENT_COPY, true) ? 'TRUE' : 'FALSE';
  if (s.EMAIL_ON_DRAFT !== undefined) updates.EMAIL_ON_DRAFT = asBool_(s.EMAIL_ON_DRAFT, false) ? 'TRUE' : 'FALSE';
  if (s.TELEGRAM_ENABLED !== undefined) updates.TELEGRAM_ENABLED = asBool_(s.TELEGRAM_ENABLED, false) ? 'TRUE' : 'FALSE';
  if (s.TELEGRAM_CHAT_ID !== undefined) updates.TELEGRAM_CHAT_ID = sanitizeSingleLine_(s.TELEGRAM_CHAT_ID, 64);
  if (s.TELEGRAM_ON_DRAFT !== undefined) updates.TELEGRAM_ON_DRAFT = asBool_(s.TELEGRAM_ON_DRAFT, false) ? 'TRUE' : 'FALSE';
  if (s.MAX_UPLOAD_MB !== undefined) updates.MAX_UPLOAD_MB = String(Math.max(1, Math.min(15, asNumber_(s.MAX_UPLOAD_MB, 15))));
  // Angka klien: simpan hasil clamp yang sama dengan yang dibaca
  // getClientNumbers_ agar teks klien & perilaku server selalu sinkron.
  const clientNumberUpdates = getClientNumbers_(Object.assign({}, getSettingsMap_(), s));
  if (s.SLA_RESPONSE_BUSINESS_DAYS !== undefined) updates.SLA_RESPONSE_BUSINESS_DAYS = String(clientNumberUpdates.sla_response_business_days);
  if (s.SLA_REVIEW_BUSINESS_DAYS !== undefined) updates.SLA_REVIEW_BUSINESS_DAYS = String(clientNumberUpdates.sla_review_business_days);
  if (s.PROPOSAL_VALIDITY_DAYS !== undefined) updates.PROPOSAL_VALIDITY_DAYS = String(clientNumberUpdates.proposal_validity_days);
  if (s.CLIENT_SESSION_MAX_HOURS !== undefined) updates.CLIENT_SESSION_MAX_HOURS = String(clientNumberUpdates.client_session_max_hours);
  if (s.STALE_THRESHOLD_BUSINESS_DAYS !== undefined) updates.STALE_THRESHOLD_BUSINESS_DAYS = String(clientNumberUpdates.stale_threshold_business_days);
  if (s.MAGIC_LINK_VALIDITY_DAYS !== undefined) updates.MAGIC_LINK_VALIDITY_DAYS = String(clientNumberUpdates.magic_link_validity_days);
  if (s.DEVELOPER_BANK_JSON !== undefined) {
    let bankObj = typeof s.DEVELOPER_BANK_JSON === 'string'
      ? parseJsonSafe_(s.DEVELOPER_BANK_JSON, defaultDeveloperBank_())
      : s.DEVELOPER_BANK_JSON;
    if (!bankObj || typeof bankObj !== 'object' || Array.isArray(bankObj)) {
      bankObj = defaultDeveloperBank_();
    } else {
      bankObj = Object.assign(defaultDeveloperBank_(), bankObj);
    }
    bankObj.qris_url = sanitizeHttpUrl_(bankObj.qris_url, false);
    updates.DEVELOPER_BANK_JSON = JSON.stringify(bankObj);
  }
  if (s.WA_GREETING_NAME_ID !== undefined) updates.WA_GREETING_NAME_ID = sanitizeSingleLine_(s.WA_GREETING_NAME_ID, 80);
  if (s.WA_GREETING_NAME_EN !== undefined) updates.WA_GREETING_NAME_EN = sanitizeSingleLine_(s.WA_GREETING_NAME_EN, 80);
  if (s.WA_TEMPLATES !== undefined || s.WA_TEMPLATES_JSON !== undefined) {
    updates.WA_TEMPLATES_JSON = JSON.stringify(resolveWaTemplates_(
      s.WA_TEMPLATES !== undefined ? s.WA_TEMPLATES : s.WA_TEMPLATES_JSON));
  }
  if (s.CLEAR_TELEGRAM_TOKEN !== true && s.TELEGRAM_BOT_TOKEN !== undefined && String(s.TELEGRAM_BOT_TOKEN).trim()) {
    const rawTgTok = String(s.TELEGRAM_BOT_TOKEN).trim();
    if (!isValidTelegramBotToken_(rawTgTok)) {
      return errOut_('VALIDATION', 'Format Token Bot Telegram tidak valid (harus berupa angka:token dari @BotFather).');
    }
  }

  return withScriptLock_(function () {
    const props = PropertiesService.getScriptProperties();
    if (s.CLEAR_TELEGRAM_TOKEN === true) {
      props.deleteProperty(PROP_KEYS.TELEGRAM_BOT_TOKEN);
    } else if (s.TELEGRAM_BOT_TOKEN !== undefined && String(s.TELEGRAM_BOT_TOKEN).trim()) {
      props.setProperty(PROP_KEYS.TELEGRAM_BOT_TOKEN, String(s.TELEGRAM_BOT_TOKEN).trim());
      updates.TELEGRAM_BOT_TOKEN = MASK_PROP_MARKER;
    }

    if (s.CLEAR_PUBLIC_PASSCODE === true) {
      props.deleteProperty(PROP_KEYS.PASSCODE_SALT);
      props.deleteProperty(PROP_KEYS.PASSCODE_HASH);
      props.deleteProperty(PROP_KEYS.PASSCODE_ITERS);
    } else if (s.PUBLIC_REQUEST_PASSCODE !== undefined && String(s.PUBLIC_REQUEST_PASSCODE).trim()) {
      const pCode = String(s.PUBLIC_REQUEST_PASSCODE).trim();
      if (pCode.length > MAX_PASSCODE_CHARS) {
        return errOut_('VALIDATION', 'Kode akses publik maksimal ' + MAX_PASSCODE_CHARS + ' karakter.');
      }
      const pSalt = generateRandomHex_(16);
      const pHash = hashSecretIterative_(pCode, pSalt, HASH_ITERATIONS);
      props.setProperty(PROP_KEYS.PASSCODE_SALT, pSalt);
      props.setProperty(PROP_KEYS.PASSCODE_HASH, pHash);
      props.setProperty(PROP_KEYS.PASSCODE_ITERS, String(HASH_ITERATIONS));
      updates.PUBLIC_REQUEST_PASSCODE = MASK_PROP_MARKER;
    }

    let ss = getPortalSpreadsheet_();
    if (targetSheetAction) {
      if (targetSheetAction.clear) {
        props.deleteProperty(PROP_KEYS.TARGET_SPREADSHEET_ID);
        ss = getPortalSpreadsheet_();
      } else if (targetSheetAction.id) {
        const curId = (ss && ss.getId) ? String(ss.getId() || '') : '';
        if (targetSheetAction.id !== curId) {
          let nextSs = null;
          try {
            nextSs = SpreadsheetApp.openById(targetSheetAction.id);
          } catch (err) {
            return errOut_('VALIDATION', 'Google Sheets tujuan tidak dapat dibuka. Pastikan ID benar dan akun Apps Script memiliki akses edit.');
          }
          if (!nextSs) {
            return errOut_('VALIDATION', 'Google Sheets tujuan tidak ditemukan.');
          }
          try {
            initializePortalSpreadsheet_(nextSs);
          } catch (initErr) {
            return errOut_('VALIDATION', 'Gagal menginisialisasi struktur Google Sheets tujuan: ' + initErr.message);
          }
          props.setProperty(PROP_KEYS.TARGET_SPREADSHEET_ID, targetSheetAction.id);
          ss = nextSs;
        }
      }
    }

    const prevSettings = getSettingsMap_();
    const prevWa = sanitizeSingleLine_(prevSettings.AGENCY_WHATSAPP || '', 32);
    const prevAgencyName = sanitizeAgencyName_(prevSettings.AGENCY_NAME);

    const sheet = ensureSheet_(ss, PORTAL_SHEETS.SETTINGS, HEADERS_SETTINGS);
    if (Object.keys(updates).length > 0) {
      setSettingValuesBatch_(sheet, updates);
      SpreadsheetApp.flush();
    }

    if (updates.AGENCY_WHATSAPP !== undefined || updates.AGENCY_NAME !== undefined) {
      const projSheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
      if (projSheet && projSheet.getLastRow() > 1) {
        const pCol = getHeaderColMap_(projSheet, HEADERS_PROJECTS);
        const comColIdx = colIdx_(pCol, 'commercial_json', COL_AH_PROJECTS.COMMERCIAL_JSON);
        const updColIdx = colIdx_(pCol, 'updated_at', COL_AH_PROJECTS.UPDATED_AT);
        const projRows = projSheet.getDataRange().getValues();
        const syncNow = nowWib_();
        for (let rIdx = 1; rIdx < projRows.length; rIdx++) {
          const comObj = parseJsonSafe_(projRows[rIdx][comColIdx], {});
          let changed = false;
          if (updates.AGENCY_WHATSAPP !== undefined) {
            const curWa = sanitizeSingleLine_(comObj.developer_contact || '', 32);
            if ((!curWa || curWa === '6281234567890' || (prevWa && curWa === prevWa)) && curWa !== updates.AGENCY_WHATSAPP) {
              comObj.developer_contact = updates.AGENCY_WHATSAPP;
              changed = true;
            }
          }
          if (updates.AGENCY_NAME !== undefined) {
            const curName = sanitizeSingleLine_(comObj.developer_name || '', 80);
            if ((!curName || curName === DEFAULT_AGENCY_NAME || (prevAgencyName && curName === prevAgencyName)) && curName !== updates.AGENCY_NAME) {
              comObj.developer_name = updates.AGENCY_NAME;
              changed = true;
            }
          }
          if (changed) {
            projSheet.getRange(rIdx + 1, comColIdx + 1).setValue(JSON.stringify(comObj));
            projSheet.getRange(rIdx + 1, updColIdx + 1).setValue(syncNow);
          }
        }
        SpreadsheetApp.flush();
      }
    }

    const finalSettings = getSettingsMap_();
    bumpSyncVersion_();
    return {
      ok: true,
      backend_version: BACKEND_VERSION,
      saved_at: nowWib_(),
      agency_name: sanitizeAgencyName_(finalSettings.AGENCY_NAME),
      agency_whatsapp: sanitizeSingleLine_(finalSettings.AGENCY_WHATSAPP || '', 32),
      studio_wa_synced: true,
      spreadsheet_url: getPortalSpreadsheetUrl_(ss)
    };
  });
}

function handleAdminTestNotification_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const settings = getSettingsMap_();
  const channel = String(body.channel || 'email').toLowerCase();

  if (channel === 'telegram') {
    const status = sendTelegramText_(settings, 'UJI KONEKSI TELEGRAM\n' + sanitizeAgencyName_(settings.AGENCY_NAME) + ' terhubung.');
    return { ok: status === 'SENT', backend_version: BACKEND_VERSION, channel: 'telegram', status: status };
  }

  const target = resolveAdminEmail_(settings);
  if (!target) {
    return { ok: false, backend_version: BACKEND_VERSION, channel: 'email', status: 'NO_ADMIN_EMAIL' };
  }
  try {
    MailApp.sendEmail({
      to: target,
      subject: '[' + sanitizeAgencyName_(settings.AGENCY_NAME) + '] Uji Koneksi Email Portal',
      body: 'Notifikasi email Agency Hub Portal aktif pada ' + nowWib_() + ' WIB.'
    });
    return { ok: true, backend_version: BACKEND_VERSION, channel: 'email', status: 'SENT', target: target };
  } catch (err) {
    return { ok: false, backend_version: BACKEND_VERSION, channel: 'email', status: 'ERROR: ' + err.message };
  }
}

/* --- Tab Kerja fase 1: aksi catatan keputusan + tombol panik --- */
function writeProjectConfigField_(projectId, mutate) {
  return withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek ' + projectId + ' tidak ditemukan.');
    const ss = getPortalSpreadsheet_();
    const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
    const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
    const cfg = project.project_config || normalizeProjectConfig_('', null);
    const out = mutate(cfg, project);
    if (out && out.ok === false) return out;
    const cfgJson = JSON.stringify(cfg);
    const sizeErr = assertCellSizeLimit_(cfgJson, 'konfigurasi proyek');
    if (sizeErr) return errOut_('VALIDATION', sizeErr);
    const now = nowWib_();
    sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(cfgJson);
    sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
    SpreadsheetApp.flush();
    return Object.assign({ ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION, project_id: projectId }, out || {});
  });
}


function isCompletedStageOnServer_(project, pageKey) {
  if (!project || !pageKey) return false;
  const rev = (project.review_status && project.review_status[pageKey]) || {};
  // Dibuka lagi untuk revisi = bisa diisi lagi, walau milestone masih
  // DONE (cermin isClientPageStageDone di frontend, r180).
  if (String(rev.status || '').toUpperCase() === 'REVISION_NEEDED') return false;
  if (String(rev.status || '').toUpperCase() === 'APPROVED') return true;
  const phases = (project.milestones && Array.isArray(project.milestones.phases)) ? project.milestones.phases : [];
  const fallbackKeys = phases.length <= 8 ? LEGACY_8_PHASE_LINK_KEYS_ : DEFAULT_PHASE_LINK_KEYS_;
  for (let i = 0; i < phases.length; i++) {
    const ph = phases[i];
    if (!ph || ph.enabled === false) continue;
    const pk = String(ph.page_key !== undefined ? (ph.page_key || '') : (fallbackKeys[i] || '')).trim().toLowerCase();
    if (pk === pageKey && String(ph.status || '').trim().toUpperCase() === 'DONE') return true;
  }
  return false;
}


const REVISION_SCOPE_PARTS_ = ['identity', 'text', 'numbers', 'dates', 'checklist', 'signature'];
function revisionScopeOfKey_(key) {
  const k = String(key || '').toLowerCase();
  if (/signature|sig/.test(k)) return 'signature';
  if (/date|tanggal|deadline|tempo/.test(k)) return 'dates';
  if (/check|agreed|status|pass|result|baseline|cradd|crremove|crrevise/.test(k)) return 'checklist';
  if (/price|amount|total|qty|jumlah|nominal|percent|diskon|discount|tax|pajak/.test(k)) return 'numbers';
  if (/name|company|pic|email|wa|phone|address|alamat|brand|title|judul/.test(k)) return 'identity';
  return 'text';
}
function openRevisionForPage_(project, pageKey) {
  const log = normalizeDecisionLog_((project.project_config || {}).decision_log);
  return log.find(function (d) {
    return d.recorded_by === 'Klien' && d.page_key === pageKey &&
      d.decision === 'APPROVED' && d.revision_status === 'OPEN';
  }) || null;
}
function enforceRevisionScope_(prevPayload, newPayload, scopePart) {
  const prev = prevPayload || {};
  const keys = {};
  Object.keys(prev).concat(Object.keys(newPayload || {})).forEach(function (k) { keys[k] = true; });
  for (const k in keys) {
    if (JSON.stringify(prev[k] === undefined ? null : prev[k]) ===
        JSON.stringify((newPayload || {})[k] === undefined ? null : newPayload[k])) continue;
    if (revisionScopeOfKey_(k) !== scopePart) return k;
  }
  return '';
}

function handleClientRequestChange_(body) {
  const sess = verifyClientToken_(body.clientToken);
  if (!sess) return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  const pageKey = String(body.pageKey || '').trim().toLowerCase();
  const request = sanitizeSingleLine_(body.request || '', 500);
  const scopePart = sanitizeSingleLine_(body.scopePart || '', 40).toLowerCase();
  if (VALID_PAGES.indexOf(pageKey) === -1) return errOut_('VALIDATION', 'Halaman tidak valid.');
  if (!request) return errOut_('VALIDATION', 'Isi permintaan perubahan wajib diisi.');
  if (REVISION_SCOPE_PARTS_.indexOf(scopePart) === -1) return errOut_('VALIDATION', 'Pilih bagian yang perlu diubah.');
  const pre = findProjectByAccessToken_(sess.access_token);
  if (!pre || !pre.is_portal_active) return errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.');
  if (!validateClientPinVersion_(sess, pre)) return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang menggunakan PIN baru.', { authExpired: true });
  const res = writeProjectConfigField_(pre.project_id, function (cfg, project) {
    const log = normalizeDecisionLog_(cfg.decision_log);
    const entry = {
      id: 'DEC-' + generateRandomHex_(4).toUpperCase(),
      date: nowWib_().slice(0, 10),
      request: '[' + pageKey + '] ' + request,
      requester: sanitizeSingleLine_(project.client_name || 'Klien', 120),
      decision: 'PENDING', reason: '', page_key: pageKey, scope_part: scopePart,
      revision_status: '', revision_opened_at: '', revision_done_at: '',
      recorded_by: 'Klien', recorded_at: nowWib_(), updated_by: '', updated_at: ''
    };
    log.unshift(entry);
    cfg.decision_log = log.slice(0, 100);
    return { entry_id: entry.id, decision: 'PENDING' };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(pre.project_id);
  return res;
}


function handleClientCancelChangeRequest_(body) {
  const sess = verifyClientToken_(body.clientToken);
  if (!sess) return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  const entryId = sanitizeSingleLine_(body.entryId || '', 40);
  if (!entryId) return errOut_('VALIDATION', 'Permintaan tidak ditemukan.');
  const pre = findProjectByAccessToken_(sess.access_token);
  if (!pre || !pre.is_portal_active) return errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.');
  if (!validateClientPinVersion_(sess, pre)) return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang menggunakan PIN baru.', { authExpired: true });
  const res = writeProjectConfigField_(pre.project_id, function (cfg) {
    const log = normalizeDecisionLog_(cfg.decision_log);
    const idx = log.findIndex(e => e.id === entryId && e.recorded_by === 'Klien' && e.decision === 'PENDING');
    if (idx === -1) return { ok: false, error: 'Permintaan tidak ditemukan atau sudah diputuskan.' };
    log.splice(idx, 1);
    cfg.decision_log = log;
    return { cancelled: entryId };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(pre.project_id);
  return res;
}

function handleAdminAddDecisionLog_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  const request = sanitizeSingleLine_(body.request || '', 500);
  const requester = sanitizeSingleLine_(body.requester || '', 120);
  const decision = asString_(body.decision || 'PENDING').trim().toUpperCase();
  const reason = sanitizeSingleLine_(body.reason || '', 500);
  const date = sanitizeSingleLine_(body.date || '', 20);
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  if (!request) return errOut_('VALIDATION', 'Isi permintaan perubahan wajib diisi.');
  if (!requester) return errOut_('VALIDATION', 'Nama peminta wajib diisi.');
  if (['APPROVED', 'REJECTED', 'PENDING'].indexOf(decision) < 0) {
    return errOut_('VALIDATION', 'Keputusan harus disetujui, ditolak, atau menunggu keputusan.');
  }
  if (decision !== 'PENDING' && !reason) {
    return errOut_('VALIDATION', 'Alasan wajib diisi untuk keputusan disetujui/ditolak.');
  }
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return errOut_('VALIDATION', 'Tanggal harus format YYYY-MM-DD.');
  }
  const res = writeProjectConfigField_(projectId, function (cfg) {
    const log = normalizeDecisionLog_(cfg.decision_log);
    const entry = {
      id: 'DEC-' + generateRandomHex_(4).toUpperCase(),
      date: date || nowWib_().slice(0, 10),
      request: request, requester: requester, decision: decision, reason: reason,
      recorded_by: sanitizeSingleLine_(body.actor || 'Sigit', 80) || 'Sigit',
      recorded_at: nowWib_(), updated_by: '', updated_at: ''
    };
    log.unshift(entry);
    cfg.decision_log = log.slice(0, 100);
    return { decision_log: cfg.decision_log, entry: entry };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}

function handleAdminUpdateDecisionLog_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  const entryId = sanitizeSingleLine_(body.entryId || '', 40);
  const decision = asString_(body.decision || '').trim().toUpperCase();
  const reason = sanitizeSingleLine_(body.reason || '', 500);
  if (!projectId || !entryId) return errOut_('VALIDATION', 'Kode proyek dan ID catatan wajib diisi.');
  if (['APPROVED', 'REJECTED', 'PENDING'].indexOf(decision) < 0) {
    return errOut_('VALIDATION', 'Keputusan harus disetujui, ditolak, atau menunggu keputusan.');
  }
  if (decision !== 'PENDING' && !reason) {
    return errOut_('VALIDATION', 'Alasan wajib diisi untuk keputusan disetujui/ditolak.');
  }
  const res = writeProjectConfigField_(projectId, function (cfg) {
    const log = normalizeDecisionLog_(cfg.decision_log);
    const idx = log.findIndex(function (d) { return d.id === entryId; });
    if (idx < 0) return errOut_('NOT_FOUND', 'Catatan keputusan tidak ditemukan.');
    log[idx].decision = decision;
    log[idx].reason = reason;
    if (log[idx].recorded_by === 'Klien' && log[idx].page_key) {
      if (decision === 'APPROVED' && log[idx].revision_status !== 'DONE') {
        log[idx].revision_status = 'OPEN';
        log[idx].revision_opened_at = nowWib_();
      } else if (decision === 'REJECTED') {
        log[idx].revision_status = '';
        log[idx].revision_opened_at = '';
      }
    }
    log[idx].updated_by = sanitizeSingleLine_(body.actor || 'Sigit', 80) || 'Sigit';
    log[idx].updated_at = nowWib_();
    cfg.decision_log = log;
    return { decision_log: log, entry: log[idx] };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}

function handleAdminRecordDevViewEvent_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  const event = asString_(body.event || '').trim().toLowerCase();
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  if (['panic_to_old', 'return_to_kerja'].indexOf(event) < 0) {
    return errOut_('VALIDATION', 'Peristiwa tampilan tidak dikenal.');
  }
  const res = writeProjectConfigField_(projectId, function (cfg) {
    const events = normalizeDevViewEvents_(cfg.dev_view_events);
    const entry = {
      event: event,
      actor: sanitizeSingleLine_(body.actor || 'Sigit', 80) || 'Sigit',
      at: nowWib_(),
      from_tab: sanitizeSingleLine_(body.fromTab || '', 40)
    };
    events.push(entry);
    cfg.dev_view_events = events.slice(-50);
    return { dev_view_events: cfg.dev_view_events, entry: entry };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}


/* --- Fase 2: tanggal akhir garansi untuk ringkasan satu halaman --- */
function handleAdminSetWarrantyEndDate_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  const date = asString_(body.warrantyEndDate || body.warranty_end_date || '').trim();
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return errOut_('VALIDATION', 'Tanggal akhir garansi harus format YYYY-MM-DD.');
  }
  const res = writeProjectConfigField_(projectId, function (cfg) {
    cfg.warranty_end_date = date;
    if (date) {
      cfg.renewal_na = normalizeRenewalNa_(cfg.renewal_na, null);
      delete cfg.renewal_na.warranty;
    }
    cfg.warranty_updated_by = sanitizeSingleLine_(body.actor || 'Sigit', 80) || 'Sigit';
    cfg.warranty_updated_at = nowWib_();
    return { warranty_end_date: cfg.warranty_end_date,
      renewal_na: cfg.renewal_na || {},
      warranty_updated_by: cfg.warranty_updated_by, warranty_updated_at: cfg.warranty_updated_at };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}

/* --- Kunci tahap + templat per keluarga layanan fase 3 (backend r128,
     rencana 3 + 8). Status gerbang DIHITUNG dari data asli setiap
     kali dievaluasi, tidak pernah disimpan; yang disimpan hanya
     snapshot templat proyek (stage_template, supaya perubahan
     templat tidak mengubah proyek berjalan diam-diam), alasan
     terobos kunci lunak (gate_overrides) dan riwayat pindah tahap
     (stage_history). Kunci keras penuh: serah terima sebelum UAT
     lolos + kirim dokumen final sebelum semua ditandatangani,
     haram diterobos. Kunci keras sebagian: go-live domain resmi
     sebelum pelunasan terkunci, staging tetap boleh. Kunci lunak:
     mulai kerja sebelum DP boleh diterobos dengan alasan tercatat,
     penanda kuning + pengingat harian sampai checklist DP hijau.
     Mundur tahap selalu boleh. --- */
  const STAGE_TEMPLATE_VERSION_ = 1;
  const STAGE_FAMILY_TEMPLATES_ = {
    web: { label: 'Website & Aplikasi',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'sla', 'bast', 'summary', 'onesheet', 'uat'],
      renewal_dates: ['warranty', 'domain', 'hosting'], staging_required: true },
    ai_data: { label: 'AI & Data',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'sla', 'bast', 'summary', 'onesheet', 'uat'],
      renewal_dates: ['warranty'], staging_required: true },
    keamanan: { label: 'Keamanan Siber',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    acara: { label: 'Acara & Pelatihan',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    visibilitas: { label: 'Visibilitas & Pertumbuhan',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    retainer: { label: 'Retainer & Pendampingan',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'sla', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    konten: { label: 'Konten & Multimedia',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    generic: { label: 'Kustom',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false }
  };
  function stageChecklistCodesFor_(pageKey, isFirstInvoice, isLastInvoice, familyTpl, hasUat) {
    const page = String(pageKey || '').trim().toLowerCase();
    if (page === 'kickoff') return ['intake_recorded'];
    if (page === 'proposal') return ['proposal_pdf', 'proposal_approved'];
    if (page === 'invoice') {
      const p = isFirstInvoice ? 'dp' : (isLastInvoice ? 'final' : 'invoice');
      return [p + '_invoice_issued', p + '_invoice_pdf', p + '_paid', p + '_kwitansi'];
    }
    if (page === 'data') return ['data_submitted'];
    if (page === 'revisi') return ['revisi_closed'];
    if (page === 'uat') return ['uat_pass'];
    if (page === 'golive') return ['golive_full_payment', 'live_url'];
    if (page === 'bast') {
      const codes = [];
      if (hasUat) codes.push('uat_pass');
      codes.push('proposal_approved', 'bast_signed');
      if (hasUat) codes.push('uat_signed');
      (familyTpl.required_documents || []).forEach(kind => {
        if (kind === 'invoice') codes.push('final_invoice_pdf');
        else if (kind === 'kwitansi') codes.push('final_kwitansi');
        else codes.push('doc_' + kind);
      });
      codes.push('final_package');
      (familyTpl.renewal_dates || []).forEach(k => codes.push('renewal_' + k));
      codes.push('handover_receipt');
      return codes.filter((c, i) => codes.indexOf(c) === i);
    }
    // Tahap kerja utama (page_key kosong) keluarga web/AI wajib staging;
    // tahap kustom cukup progres tercatat.
    if (!page) return [familyTpl.staging_required ? 'staging_url' : 'progress_recorded'];
    return ['progress_recorded'];
  }
  function buildStageTemplate_(input) {
    const inp = input || {};
    const family = STAGE_FAMILY_TEMPLATES_[inp.family] ? inp.family : 'generic';
    const tpl = STAGE_FAMILY_TEMPLATES_[family];
    const stagesIn = (Array.isArray(inp.stages) ? inp.stages : [])
      .filter(st => st && st.enabled !== false);
    const hasUat = stagesIn.some(st => String(st.page_key || '').toLowerCase() === 'uat');
    const hasBast = stagesIn.some(st => String(st.page_key || '').toLowerCase() === 'bast');
    const hasGolive = stagesIn.some(st => String(st.page_key || '').toLowerCase() === 'golive');
    const required = (Array.isArray(inp.required_documents) && inp.required_documents.length)
      ? inp.required_documents.filter(function (k) { return CUSTOM_JOURNEY_DOC_KINDS_.indexOf(k) >= 0; })
      : tpl.required_documents.slice();
    ['proposal', 'invoice', 'kwitansi'].forEach(function (k) {
      if (required.indexOf(k) < 0) required.push(k);
    });
    // Dokumen wajib mengikuti tahap yang benar-benar ada di layanan ini:
    // audit keamanan tanpa UAT/BAST tidak dipaksa dokumen UAT/BAST,
    // Wazuh dengan UAT/BAST wajib SLA+BAST+UAT+ringkasan satu halaman.
    if (!inp.required_documents && hasUat && required.indexOf('uat') < 0) required.push('uat');
    if (!inp.required_documents && hasBast) ['sla', 'bast', 'onesheet'].forEach(k => {
      if (required.indexOf(k) < 0) required.push(k);
    });
    if (!inp.required_documents && !hasUat) {
      const i = required.indexOf('uat'); if (i >= 0) required.splice(i, 1);
    }
    if (!inp.required_documents && !hasBast) {
      ['bast', 'onesheet'].forEach(k => {
        const i = required.indexOf(k); if (i >= 0) required.splice(i, 1);
      });
    }
    const renewal = tpl.renewal_dates.slice();
    if (hasGolive && family !== 'web') {
      ['domain', 'hosting'].forEach(k => { if (renewal.indexOf(k) < 0) renewal.push(k); });
    }
    const familyTpl = { required_documents: required, renewal_dates: renewal,
      staging_required: tpl.staging_required };
    const invoiceIdx = stagesIn.map((st, i) =>
      String(st.page_key || '').toLowerCase() === 'invoice' ? i : -1).filter(i => i >= 0);
    const stages = stagesIn.map((st, i) => {
      const page = String(st.page_key || '').trim().toLowerCase();
      const isFirstInvoice = invoiceIdx.length > 0 && i === invoiceIdx[0];
      const isLastInvoice = invoiceIdx.length > 0 && i === invoiceIdx[invoiceIdx.length - 1];
      const gateType = page === 'bast' ? 'hard_full'
        : page === 'golive' ? 'hard_partial'
        : (page === 'invoice' && isFirstInvoice) ? 'soft_dp' : 'standard';
      return {
        key: (page || 'work') + '-' + i,
        title: String(st.title || st.phase || ('Tahap ' + i)),
        page_key: page,
        termin_badge: String(st.termin_badge || ''),
        gate_type: gateType,
        checklist: stageChecklistCodesFor_(page, isFirstInvoice, isLastInvoice, familyTpl, hasUat)
      };
    });
    return {
      version: STAGE_TEMPLATE_VERSION_,
      family, family_label: String(inp.family_label || tpl.label),
      blueprint_id: String(inp.blueprint_id || ''),
      required_documents: required,
      renewal_dates: renewal,
      staging_required: tpl.staging_required,
      stages
    };
  }
  const STAGE_CHECK_LABELS_ = {
    intake_recorded: ['Pengajuan & kebutuhan awal tercatat', 'Initial request & needs recorded', ''],
    proposal_pdf: ['PDF Proposal & SOW terbit', 'Proposal & SOW PDF issued', 'doc_issue:proposal'],
    proposal_approved: ['Proposal disetujui/ditandatangani klien', 'Proposal approved/signed by client', 'submissions'],
    dp_invoice_issued: ['Invoice DP terbit', 'DP invoice issued', 'invoices'],
    dp_invoice_pdf: ['PDF invoice DP dibuat', 'DP invoice PDF generated', 'doc_issue:invoice:dp'],
    dp_paid: ['DP sudah masuk (invoice DP PAID)', 'DP received (DP invoice PAID)', 'invoices'],
    dp_kwitansi: ['Kwitansi DP terbit', 'DP receipt issued', 'doc_issue:kwitansi:dp'],
    final_invoice_issued: ['Invoice pelunasan terbit', 'Final invoice issued', 'invoices'],
    final_invoice_pdf: ['PDF invoice pelunasan dibuat', 'Final invoice PDF generated', 'doc_issue:invoice:final'],
    final_paid: ['Pelunasan sudah masuk (PAID)', 'Final payment received (PAID)', 'invoices'],
    final_kwitansi: ['Kwitansi pelunasan terbit', 'Final receipt issued', 'doc_issue:kwitansi:final'],
    invoice_invoice_issued: ['Invoice termin terbit', 'Term invoice issued', 'invoices'],
    invoice_invoice_pdf: ['PDF invoice termin dibuat', 'Term invoice PDF generated', 'doc_issue:invoice:invoice'],
    invoice_paid: ['Invoice termin lunas (PAID)', 'Term invoice paid (PAID)', 'invoices'],
    invoice_kwitansi: ['Kwitansi termin terbit', 'Term receipt issued', 'doc_issue:kwitansi:invoice'],
    data_submitted: ['Data & materi klien terkirim', 'Client data & materials submitted', 'submissions'],
    staging_url: ['Tautan staging terisi', 'Staging link filled in', 'milestones'],
    progress_recorded: ['Progres tahap tercatat (catatan/target tahap)', 'Stage progress recorded (stage note/target)', 'milestones'],
    revisi_closed: ['Revisi klien ditutup/disetujui', 'Client revisions closed/approved', 'submissions'],
    uat_pass: ['UAT lolos (semua kasus PASS, disetujui klien)', 'UAT passed (all cases PASS, client approved)', 'submissions'],
    uat_signed: ['Persetujuan UAT ditandatangani klien', 'UAT sign-off signed by client', 'submissions'],
    bast_signed: ['BAST ditandatangani klien', 'Handover certificate (BAST) signed by client', 'submissions'],
    golive_full_payment: ['Pelunasan penuh masuk sebelum go-live domain resmi', 'Full payment received before official domain go-live', 'invoices'],
    live_url: ['Tautan live/domain resmi terisi', 'Live/official domain link filled in', 'milestones'],
    doc_proposal: ['Dokumen Proposal & SOW terbit', 'Proposal & SOW document issued', 'doc_issue:proposal'],
    doc_sla: ['Dokumen SLA terbit', 'SLA document issued', 'doc_issue:sla'],
    doc_bast: ['Dokumen BAST terbit', 'BAST document issued', 'doc_issue:bast'],
    doc_summary: ['Dokumen Ringkasan Progres terbit', 'Progress summary issued', 'doc_issue:summary'],
    doc_onesheet: ['Ringkasan Proyek Satu Halaman terbit', 'One-page project summary issued', 'doc_issue:onesheet'],
    doc_uat: ['Dokumen Persetujuan UAT terbit', 'UAT sign-off document issued', 'doc_issue:uat'],
    final_package: ['Folder final lengkap & versi terbaru (tidak basi)', 'Final folder complete with latest versions (not stale)', 'final_sync'],
    renewal_warranty: ['Tanggal akhir garansi tercatat / tidak berlaku', 'Warranty end date recorded / not applicable', 'renewal_dates'],
    renewal_domain: ['Tanggal akhir domain tercatat / tidak berlaku', 'Domain end date recorded / not applicable', 'renewal_dates'],
    renewal_hosting: ['Tanggal akhir hosting tercatat / tidak berlaku', 'Hosting end date recorded / not applicable', 'renewal_dates'],
    handover_receipt: ['Konfirmasi terima paket final dari klien', 'Client confirmed receipt of final package', '']
  };
  function evaluateStageGates_(input) {
    const inp = input || {};
    const proj = inp.project || {};
    const cfg = proj.project_config || {};
    const docs = Array.isArray(cfg.generated_documents) ? cfg.generated_documents : [];
    const invoicesAll = (Array.isArray(inp.invoices) ? inp.invoices : [])
      .filter(x => x && String(x.status || '').toUpperCase() !== 'VOID')
      .slice().sort((a, b) =>
        String(a.issue_date || a.created_at || '').localeCompare(String(b.issue_date || b.created_at || '')) ||
        String(a.invoice_no || '').localeCompare(String(b.invoice_no || '')));
    const subs = (Array.isArray(inp.submissions) ? inp.submissions : [])
      .filter(x => x && (!proj.project_id || x.project_id === proj.project_id));
    const states = inp.latestStates || proj.latest_states || {};
    const review = proj.review_status || {};
    const phases = ((proj.milestones && Array.isArray(proj.milestones.phases))
      ? proj.milestones.phases : []).filter(ph => ph && ph.enabled !== false);
    const urls = (proj.milestones && proj.milestones.urls) || {};
    const ho = cfg.document_handover || null;
    const archived = Boolean(proj.is_archived || cfg.is_archived);
    const snapshot = cfg.stage_template && Array.isArray(cfg.stage_template.stages) &&
      cfg.stage_template.stages.length ? cfg.stage_template : null;
    const template = snapshot || buildStageTemplate_({
      family: cfg.family || '', family_label: cfg.family_label || '',
      blueprint_id: proj.blueprint_id || '',
      stages: phases.length ? phases : (cfg.workflow_stages || []),
      required_documents: (Array.isArray(cfg.documents_plan) && cfg.documents_plan.length)
        ? cfg.documents_plan.map(function (d) { return d && d.kind; }).filter(Boolean) : null
    });
    const latestFor = (kind, invoiceNo) => docs
      .filter(d => d && d.kind === kind &&
        (!invoiceNo || d.invoice_no === invoiceNo || d.doc_no === invoiceNo))
      .slice().sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0))[0] || null;
    const pageApproved = (page) => {
      const rev = String(((review[page] || {}).status) || '').toUpperCase();
      if (rev === 'APPROVED') return true;
      if (rev === 'REVISION_NEEDED') return false;
      const st = states[page] || {};
      if (String(st.mode || '').toUpperCase() === 'SUBMIT' &&
          String(st.review_status || '').toUpperCase() === 'APPROVED') return true;
      return subs.some(x => x.page_key === page &&
        String(x.mode || '').toUpperCase() === 'SUBMIT' &&
        String(x.review_status || '').toUpperCase() === 'APPROVED');
    };
    const pageSubmitted = (page) => pageApproved(page) ||
      String(((states[page] || {}).mode) || '').toUpperCase() === 'SUBMIT' ||
      subs.some(x => x.page_key === page &&
        String(x.mode || '').toUpperCase() === 'SUBMIT');
    const uatCases = (() => {
      const payload = (states.uat && states.uat.payload) || {};
      const cases = payload.cases || payload.uat_cases || payload.results || null;
      return Array.isArray(cases) ? cases : null;
    })();
    const uatPass = pageApproved('uat') &&
      (!uatCases || !uatCases.length ||
        uatCases.every(c => String((c && c.status) || '').toUpperCase() === 'PASS'));
    const issued = invoicesAll.filter(x => String(x.status || '').toUpperCase() !== 'DRAFT');
    const dpInvoice = issued[0] || invoicesAll[0] || null;
    const finalInvoice = issued[issued.length - 1] || invoicesAll[invoicesAll.length - 1] || null;
    const fullPayment = invoicesAll.length > 0 &&
      invoicesAll.every(x => String(x.status || '').toUpperCase() === 'PAID');
    const renewal = {
      warranty: String(cfg.warranty_end_date || '').trim(),
      domain: String(cfg.domain_end_date || '').trim(),
      hosting: String(cfg.hosting_end_date || '').trim()
    };
    // Tidak berlaku per field (mis. hosting GitHub Pages tanpa
    // kedaluwarsa): ditandai developer + audit siapa/kapan, dan
    // checklist menganggapnya terpenuhi sama seperti tanggal tercatat.
    const renewalNa = normalizeRenewalNa_(cfg.renewal_na, cfg);
    // Cermin ui-utils: paket segar hanya bila sama persis versi
    // terbaru tiap kind|invoice_no dari semua generated_documents
    // dan tidak ada sync_pending (audit Edelweiss 20 Des).
    const packageFresh = (() => {
      if (!ho || !ho.folder_url || !Array.isArray(ho.documents) || !ho.documents.length) return false;
      if (Array.isArray(ho.sync_pending) && ho.sync_pending.length) return false;
      const keyOf = (kind, invoiceNo) => kind + '|' +
        ((kind === 'invoice' || kind === 'kwitansi') ? String(invoiceNo || '') : '');
      const inPackage = {};
      ho.documents.forEach(d => {
        inPackage[keyOf(d.kind, d.invoice_no)] = Number(d.version) || 1;
      });
      const activeInvoiceNos = {};
      invoicesAll.forEach(inv => { activeInvoiceNos[inv.invoice_no] = true; });
      const expected = {};
      docs.forEach(d => {
        if (!d || !d.kind) return;
        const k = keyOf(d.kind, d.invoice_no);
        // Dokumen invoice/kwitansi yatim (invoice_no tidak ada di
        // daftar invoice proyek dan tidak di paket) tidak membuat
        // paket basi selamanya; yang di paket tetap dibandingkan.
        if ((d.kind === 'invoice' || d.kind === 'kwitansi') &&
            !activeInvoiceNos[d.invoice_no] && inPackage[k] === undefined) return;
        expected[k] = Math.max(expected[k] || 0, Number(d.version) || 1);
      });
      return Object.keys(expected).every(k => inPackage[k] === expected[k]) &&
        Object.keys(inPackage).every(k => expected[k] !== undefined);
    })();
    const invoiceFor = (which) => which === 'dp' ? dpInvoice
      : which === 'final' ? finalInvoice : (issued[1] || finalInvoice);
    const checkOk = (code, stageIdx) => {
      if (code === 'intake_recorded') {
        return Boolean(String(proj.client_name || '').trim() &&
          (proj.blueprint_id || cfg.family || template.family));
      }
      if (code === 'proposal_pdf' || code === 'doc_proposal') {
        const d = latestFor('proposal'); return Boolean(d && d.drive_url);
      }
      if (code === 'proposal_approved') {
        return inp.proposalFinalized === true || pageApproved('proposal');
      }
      const invMatch = /^(dp|final|invoice)_(invoice_issued|invoice_pdf|paid|kwitansi)$/.exec(code);
      if (invMatch) {
        const inv = invoiceFor(invMatch[1]);
        if (invMatch[2] === 'invoice_issued') {
          return Boolean(inv && String(inv.status || '').toUpperCase() !== 'DRAFT');
        }
        if (!inv) return false;
        if (invMatch[2] === 'invoice_pdf') {
          const d = latestFor('invoice', inv.invoice_no);
          return Boolean(d && d.drive_url);
        }
        if (invMatch[2] === 'paid') return String(inv.status || '').toUpperCase() === 'PAID';
        const kw = latestFor('kwitansi', inv.invoice_no);
        return Boolean(kw && kw.drive_url);
      }
      if (code === 'data_submitted') return pageSubmitted('data');
      if (code === 'staging_url') return Boolean(String(urls.staging || '').trim());
      if (code === 'progress_recorded') {
        const ph = phases[stageIdx] || {};
        return Boolean(String(ph.notes || '').trim() || String(ph.target_date || '').trim());
      }
      if (code === 'revisi_closed') return pageApproved('revisi');
      if (code === 'uat_pass') return uatPass;
      if (code === 'uat_signed') return pageApproved('uat');
      if (code === 'bast_signed') return pageApproved('bast');
      if (code === 'golive_full_payment') return fullPayment;
      if (code === 'live_url') return Boolean(String(urls.live || cfg.live_url || '').trim());
      if (code.indexOf('doc_') === 0) {
        const d = latestFor(code.slice(4)); return Boolean(d && d.drive_url);
      }
      if (code === 'final_package') return packageFresh;
      if (code.indexOf('renewal_') === 0) {
        const rk = code.slice(8);
        return /^\d{4}-\d{2}-\d{2}$/.test(renewal[rk] || '') ||
          Boolean(renewalNa[rk]);
      }
      if (code === 'handover_receipt') return Boolean(ho && ho.status === 'received');
      return false;
    };
    const stages = template.stages.map((tst, i) => {
      const ph = phases[i] || {};
      const checklist = (tst.checklist || []).map(code => {
        const label = STAGE_CHECK_LABELS_[code] || [code, code, ''];
        const actionParts = String(label[2] || '').split(':');
        const which = actionParts[2] || '';
        const inv = which ? invoiceFor(which) : null;
        return {
          code, label_id: label[0], label_en: label[1],
          ok: checkOk(code, i),
          action: actionParts[0] || '',
          kind: actionParts[1] || '',
          invoice_no: inv ? (inv.invoice_no || '') : ''
        };
      });
      const missing = checklist.filter(c => !c.ok);
      return {
        index: i, key: tst.key, title: tst.title, page_key: tst.page_key,
        termin_badge: tst.termin_badge || '', gate_type: tst.gate_type || 'standard',
        status: String(ph.status || 'PENDING').toUpperCase(),
        checklist, missing, green: missing.length === 0
      };
    });
    let currentIdx = stages.findIndex(s => s.status === 'IN_PROGRESS');
    if (currentIdx < 0) currentIdx = stages.findIndex(s => s.status === 'PENDING');
    if (currentIdx < 0) currentIdx = stages.length - 1;
    const allDone = stages.length > 0 && stages.every(s => s.status === 'DONE');
    stages.forEach((s, i) => {
      const blockers = stages.slice(0, i).filter(p => !p.green);
      s.entry_locked = !archived && i > currentIdx && blockers.length > 0;
      s.entry_missing = blockers.flatMap(p => p.missing.map(m =>
        Object.assign({ stage_index: p.index, stage_title: p.title, gate_type: p.gate_type }, m)));
      s.lock_type = !s.entry_locked ? 'none'
        : blockers.some(p => p.gate_type === 'hard_full') ? 'hard_full'
        : blockers.some(p => p.gate_type === 'hard_partial') ? 'hard_partial'
        : blockers.every(p => p.gate_type === 'soft_dp') ? 'soft_dp' : 'standard';
    });
    const cur = currentIdx >= 0 ? stages[currentIdx] : null;
    const advanceMissing = cur && !allDone
      ? cur.missing.map(m => Object.assign(
          { stage_index: cur.index, stage_title: cur.title, gate_type: cur.gate_type }, m))
      : [];
    const advanceLock = archived ? 'archived'
      : allDone ? 'done'
      : !advanceMissing.length ? 'none'
      : cur.gate_type === 'hard_full' ? 'hard_full'
      : cur.gate_type === 'hard_partial' ? 'hard_partial'
      : cur.gate_type === 'soft_dp' ? 'soft_dp' : 'standard';
    const dpStage = stages.find(s => s.gate_type === 'soft_dp') || null;
    const overrides = Array.isArray(cfg.gate_overrides) ? cfg.gate_overrides : [];
    const dpOverride = overrides.some(o => o && o.gate_type === 'soft_dp');
    const workStarted = Boolean(dpStage && (currentIdx > dpStage.index ||
      stages.some(s => s.index > dpStage.index &&
        (s.status === 'IN_PROGRESS' || s.status === 'DONE')) || dpOverride));
    const dpPaid = Boolean(dpInvoice &&
      String(dpInvoice.status || '').toUpperCase() === 'PAID');
    const dpGreen = dpStage ? dpStage.green : true;
    const yellowFlag = Boolean(!archived && dpStage && workStarted && !dpGreen);
    const hasUat = stages.some(s => s.page_key === 'uat');
    const hasBast = stages.some(s => s.page_key === 'bast');
    const hasGolive = stages.some(s => s.page_key === 'golive');
    const signedMissing = [];
    if (!(inp.proposalFinalized === true || pageApproved('proposal'))) {
      signedMissing.push('proposal_approved');
    }
    if (hasBast && !pageApproved('bast')) signedMissing.push('bast_signed');
    if (hasUat && !pageApproved('uat')) signedMissing.push('uat_signed');
    // Inkonsistensi review (audit Edelweiss 20 Des): tahap DONE tapi
    // review pengembang masih PENDING_REVIEW, ditandai eksplisit.
    const reviewInconsistencies = [];
    stages.forEach(stg => {
      const page = String(stg.page_key || '').toLowerCase();
      if (!page) return;
      const rev = String(((review[page] || {}).status) || '').toUpperCase();
      const subPending = subs.some(x => x.page_key === page &&
        String(x.mode || '').toUpperCase() === 'SUBMIT' &&
        String(x.review_status || '').toUpperCase() === 'PENDING_REVIEW');
      stg.review_pending = rev === 'PENDING_REVIEW' || subPending;
      if (stg.review_pending && stg.status === 'DONE') {
        reviewInconsistencies.push({
          page, stage_index: stg.index, stage_title: stg.title,
          stage_status: stg.status, review_status: 'PENDING_REVIEW'
        });
      }
    });
    return {
      template, template_source: snapshot ? 'snapshot' : 'derived',
      stages, current_index: currentIdx,
      next_index: allDone ? -1 : currentIdx + 1,
      all_done: allDone, archived,
      can_advance: !archived && !allDone && advanceMissing.length === 0,
      can_override_advance: !archived && advanceLock === 'soft_dp',
      advance_lock: advanceLock, advance_missing: advanceMissing,
      can_go_back: !archived && currentIdx > 0,
      dp: {
        stage_index: dpStage ? dpStage.index : -1,
        invoice_no: dpInvoice ? (dpInvoice.invoice_no || '') : '',
        paid: dpPaid, green: dpGreen, work_started: workStarted,
        override_recorded: dpOverride, yellow_flag: yellowFlag,
        daily_reminder: Boolean(yellowFlag && !dpPaid)
      },
      golive: {
        applicable: hasGolive, full_payment: fullPayment,
        locked: Boolean(hasGolive && !fullPayment),
        staging_allowed: true,
        live_url: String(urls.live || cfg.live_url || '').trim(),
        staging_url: String(urls.staging || '').trim()
      },
      handover: {
        applicable: hasBast, uat_applicable: hasUat, uat_pass: uatPass,
        all_signed: signedMissing.length === 0, signed_missing: signedMissing,
        can_send_final: signedMissing.length === 0 && (!hasUat || uatPass) && packageFresh,
        package_fresh: packageFresh
      },
      renewal: Object.assign({}, renewal, {
        na: {
          warranty: Boolean(renewalNa.warranty),
          domain: Boolean(renewalNa.domain),
          hosting: Boolean(renewalNa.hosting)
        },
        na_audit: renewalNa,
        required: template.renewal_dates || [],
        missing: (template.renewal_dates || []).filter(k =>
          !/^\d{4}-\d{2}-\d{2}$/.test(renewal[k] || '') && !renewalNa[k])
      }),
      overrides,
      review_inconsistencies: reviewInconsistencies
    };
  }


function normalizeStageTemplate_(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const stages = (Array.isArray(raw.stages) ? raw.stages : []).slice(0, 24).map(function (st, i) {
    if (!st || typeof st !== 'object') return null;
    const page = asString_(st.page_key || '').trim().toLowerCase();
    if (!/^[a-z0-9_-]{0,40}$/.test(page)) return null;
    const gate = asString_(st.gate_type || 'standard').trim().toLowerCase();
    return {
      key: sanitizeSingleLine_(st.key || ((page || 'work') + '-' + i), 60),
      title: sanitizeSingleLine_(st.title || ('Tahap ' + i), 160),
      page_key: page,
      termin_badge: sanitizeSingleLine_(st.termin_badge || '', 40),
      gate_type: ['hard_full', 'hard_partial', 'soft_dp', 'standard'].indexOf(gate) >= 0 ? gate : 'standard',
      checklist: (Array.isArray(st.checklist) ? st.checklist : []).slice(0, 24)
        .map(function (c) { return asString_(c).trim().toLowerCase(); })
        .filter(function (c) { return /^[a-z0-9_]{1,60}$/.test(c); })
    };
  }).filter(Boolean);
  if (!stages.length) return null;
  const docKinds = GENERATED_DOC_KINDS;
  return {
    version: Math.max(1, Math.round(asNumber_(raw.version, 1))),
    family: sanitizeSingleLine_(raw.family || 'generic', 40),
    family_label: sanitizeSingleLine_(raw.family_label || '', 80),
    blueprint_id: sanitizeSingleLine_(raw.blueprint_id || '', 60),
    required_documents: (Array.isArray(raw.required_documents) ? raw.required_documents : [])
      .map(function (k) { return asString_(k).trim().toLowerCase(); })
      .filter(function (k) { return docKinds.indexOf(k) >= 0; }),
    renewal_dates: (Array.isArray(raw.renewal_dates) ? raw.renewal_dates : [])
      .map(function (k) { return asString_(k).trim().toLowerCase(); })
      .filter(function (k) { return ['warranty', 'domain', 'hosting'].indexOf(k) >= 0; }),
    staging_required: raw.staging_required === true,
    stages: stages
  };
}
function normalizeGateOverrides_(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-50).map(function (o) {
    if (!o || typeof o !== 'object') return null;
    const reason = sanitizeSingleLine_(o.reason || '', 500);
    if (!reason) return null;
    return {
      gate_type: sanitizeSingleLine_(o.gate_type || 'soft_dp', 40),
      stage_key: sanitizeSingleLine_(o.stage_key || '', 60),
      stage_title: sanitizeSingleLine_(o.stage_title || '', 160),
      from_index: Math.round(asNumber_(o.from_index, -1)),
      to_index: Math.round(asNumber_(o.to_index, -1)),
      missing: (Array.isArray(o.missing) ? o.missing : []).slice(0, 24)
        .map(function (c) { return sanitizeSingleLine_(c, 60); }).filter(Boolean),
      reason: reason,
      actor: sanitizeSingleLine_(o.actor || 'Sigit', 80),
      at: sanitizeSingleLine_(o.at || '', 40)
    };
  }).filter(Boolean);
}
function normalizeStageHistory_(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-100).map(function (h) {
    if (!h || typeof h !== 'object') return null;
    return {
      event: sanitizeSingleLine_(h.event || 'stage_move', 40),
      from_index: Math.round(asNumber_(h.from_index, -1)),
      to_index: Math.round(asNumber_(h.to_index, -1)),
      from_title: sanitizeSingleLine_(h.from_title || '', 160),
      to_title: sanitizeSingleLine_(h.to_title || '', 160),
      direction: sanitizeSingleLine_(h.direction || '', 20),
      override_reason: sanitizeSingleLine_(h.override_reason || '', 500),
      actor: sanitizeSingleLine_(h.actor || 'Sigit', 80),
      at: sanitizeSingleLine_(h.at || '', 40)
    };
  }).filter(Boolean);
}
function evaluateStageGatesForProject_(project) {
  const states = getLatestStatesForProject_(project.project_id, null, false);
  return evaluateStageGates_({
    project: project,
    invoices: getInvoicesForProject_(project.project_id, true, false),
    submissions: [],
    latestStates: states,
    proposalFinalized: isProposalFinalizedOnServer_(project,
      states.proposal && states.proposal.mode)
  });
}
function stageGateMissingText_(missing) {
  return (missing || []).map(function (m) {
    return (m.stage_title ? m.stage_title + ': ' : '') + (m.label_id || m.code);
  }).join('; ');
}
function stageGateLockError_(missing, lockType) {
  const lockLabel = lockType === 'hard_full'
    ? 'Kunci keras penuh (haram diterobos)'
    : lockType === 'hard_partial'
      ? 'Kunci keras sebagian (go-live domain resmi sebelum pelunasan; staging tetap boleh)'
      : lockType === 'soft_dp'
        ? 'Kunci lunak DP (boleh diterobos hanya dengan alasan tercatat)'
        : 'Tahap terkunci';
  return errOut_('STAGE_GATE_LOCKED',
    lockLabel + '. Kurang: ' + stageGateMissingText_(missing) + '.',
    { lock_type: lockType, missing: missing });
}
/* Pindah tahap eksplisit dari tab Kerja. Maju hanya bila checklist
   hijau, kecuali kunci lunak DP dengan alasan tercatat. Mundur
   selalu boleh. Snapshot templat dipasang sekali di sini untuk
   proyek lama yang belum punya, lalu tidak berubah diam-diam. */
function handleAdminAdvanceStage_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  const overrideReason = sanitizeSingleLine_(body.overrideReason || body.override_reason || '', 500);
  const actor = sanitizeSingleLine_(body.actor || 'Sigit', 80) || 'Sigit';
  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    const cfg = project.project_config || normalizeProjectConfig_('', null);
    if (cfg.is_archived || project.is_archived) {
      return errOut_('VALIDATION', 'Proyek arsip tidak diubah tahapnya.');
    }
    const milestones = project.milestones || { urls: {}, phases: [] };
    const phases = Array.isArray(milestones.phases) ? milestones.phases : [];
    const enabledIdx = phases.map(function (ph, i) {
      return ph && ph.enabled !== false ? i : -1;
    }).filter(function (i) { return i >= 0; });
    if (!enabledIdx.length) return errOut_('VALIDATION', 'Proyek belum punya tahapan.');
    const gates = evaluateStageGatesForProject_(project);
    const current = gates.current_index;
    let target = body.toIndex !== undefined ? Math.round(asNumber_(body.toIndex, -1))
      : (body.direction === 'back' ? current - 1 : current + 1);
    if (target < 0) return errOut_('VALIDATION', 'Sudah di tahap pertama.');
    if (target > enabledIdx.length) target = enabledIdx.length;
    if (target === current) return errOut_('VALIDATION', 'Sudah di tahap itu.');
    const direction = target > current ? 'forward' : 'back';
    let overrideEntry = null;
    if (direction === 'forward') {
      const missing = [];
      gates.stages.slice(current, Math.min(target, gates.stages.length)).forEach(function (s) {
        s.missing.forEach(function (m) {
          missing.push(Object.assign({ stage_index: s.index, stage_title: s.title,
            gate_type: s.gate_type }, m));
        });
      });
      // Kunci keras penuh: masuk serah terima sebelum UAT lolos haram,
      // walau tahap UAT dilewati/digeser urutannya.
      const targetStage = gates.stages[target] || null;
      if (targetStage && targetStage.page_key === 'bast' &&
          gates.handover.uat_applicable && !gates.handover.uat_pass &&
          !missing.some(function (m) { return m.code === 'uat_pass'; })) {
        missing.push({ code: 'uat_pass', label_id: 'UAT lolos (semua kasus PASS, disetujui klien)',
          stage_index: target, stage_title: targetStage.title, gate_type: 'hard_full' });
      }
      if (missing.length) {
        const softOnly = missing.every(function (m) { return m.gate_type === 'soft_dp'; });
        if (!softOnly) {
          const lockType = missing.some(function (m) { return m.gate_type === 'hard_full'; })
            ? 'hard_full'
            : missing.some(function (m) { return m.gate_type === 'hard_partial'; })
              ? 'hard_partial' : 'standard';
          return stageGateLockError_(missing, lockType);
        }
        if (!overrideReason) return stageGateLockError_(missing, 'soft_dp');
        overrideEntry = {
          gate_type: 'soft_dp',
          stage_key: gates.stages[current] ? gates.stages[current].key : '',
          stage_title: gates.stages[current] ? gates.stages[current].title : '',
          from_index: current, to_index: target,
          missing: missing.map(function (m) { return m.code; }),
          reason: overrideReason, actor: actor, at: nowWib_()
        };
      }
    }
    const nextPhases = phases.map(function (ph) { return Object.assign({}, ph); });
    enabledIdx.forEach(function (origIdx, ei) {
      const ph = nextPhases[origIdx];
      if (direction === 'back') {
        ph.status = ei < target ? 'DONE' : (ei === target ? 'IN_PROGRESS' : 'PENDING');
      } else if (target >= enabledIdx.length) {
        ph.status = 'DONE';
      } else if (ei < target) {
        ph.status = 'DONE';
      } else if (ei === target && String(ph.status || '').toUpperCase() !== 'DONE') {
        ph.status = 'IN_PROGRESS';
      }
    });
    const nextMilestones = { urls: milestones.urls || {}, phases: nextPhases };
    if (!cfg.stage_template) cfg.stage_template = normalizeStageTemplate_(gates.template);
    if (overrideEntry) {
      cfg.gate_overrides = normalizeGateOverrides_(
        (cfg.gate_overrides || []).concat([overrideEntry]));
    }
    const history = normalizeStageHistory_(cfg.stage_history);
    history.push({
      event: 'stage_move', from_index: current, to_index: target,
      from_title: gates.stages[current] ? gates.stages[current].title : '',
      to_title: target >= gates.stages.length ? 'Selesai'
        : (gates.stages[target] ? gates.stages[target].title : ''),
      direction: direction,
      override_reason: overrideEntry ? overrideReason : '',
      actor: actor, at: nowWib_()
    });
    cfg.stage_history = history.slice(-100);
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
    const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
    const cfgJson = JSON.stringify(cfg);
    const msJson = JSON.stringify(nextMilestones);
    const sizeErr = assertCellSizeLimit_(cfgJson, 'konfigurasi proyek') ||
      assertCellSizeLimit_(msJson, 'milestone');
    if (sizeErr) return errOut_('VALIDATION', sizeErr);
    let savedActivePages = project.active_pages;
    const autoAp = activateInProgressMilestonePages_(savedActivePages, nextMilestones);
    if (autoAp) {
      savedActivePages = autoAp;
      sheet.getRange(project.rowIndex, colIdx_(col, 'active_pages_json', COL_AH_PROJECTS.ACTIVE_PAGES_JSON) + 1)
        .setValue(JSON.stringify(savedActivePages));
    }
    sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(cfgJson);
    sheet.getRange(project.rowIndex, colIdx_(col, 'milestones_json', COL_AH_PROJECTS.MILESTONES_JSON) + 1).setValue(msJson);
    sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(nowWib_());
    SpreadsheetApp.flush();
    project.project_config = cfg;
    project.milestones = nextMilestones;
    project.active_pages = savedActivePages;
    return {
      ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
      project_id: projectId, milestones: nextMilestones,
      active_pages: savedActivePages, project_config: cfg,
      stage_gates: evaluateStageGatesForProject_(project),
      override: overrideEntry
    };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}
function handleAdminEvaluateStageGates_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  const project = findProjectRow_(projectId);
  if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
  return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
    project_id: projectId, stage_gates: evaluateStageGatesForProject_(project) };
}
/* Tidak berlaku (N/A) per tanggal akhir garansi/domain/hosting,
   mis. hosting GitHub Pages yang tidak punya kedaluwarsa. Bentuk
   tersimpan: renewal_na = { hosting: { by, at } } — kehadiran kunci
   berarti tidak berlaku, by/at audit siapa menandai dan kapan.
   Tanggal tercatat selalu menang: field yang punya tanggal valid
   tidak boleh sekaligus tidak berlaku. */
function normalizeRenewalNa_(raw, cfgWithDates) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  ['warranty', 'domain', 'hosting'].forEach(function (k) {
    const entry = raw[k];
    if (!entry || typeof entry !== 'object') return;
    const date = cfgWithDates
      ? asString_(cfgWithDates[k + '_end_date'] || '').trim() : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    out[k] = {
      by: sanitizeSingleLine_(entry.by || 'Sigit', 80) || 'Sigit',
      at: sanitizeSingleLine_(entry.at || '', 40)
    };
  });
  return out;
}
/* Tanggal akhir garansi/domain/hosting: wajib di checklist serah
   terima, jadi bahan pengingat perpanjangan fase 5. */
function handleAdminSetRenewalDates_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  const naIn = (body.renewalNa && typeof body.renewalNa === 'object' &&
    !Array.isArray(body.renewalNa)) ? body.renewalNa
    : ((body.renewal_na && typeof body.renewal_na === 'object' &&
        !Array.isArray(body.renewal_na)) ? body.renewal_na : {});
  const naOf = function (key, camel) {
    if (body[camel] !== undefined) return body[camel] === true;
    if (naIn[key] !== undefined) return naIn[key] === true;
    return undefined;
  };
  const fields = [
    ['warranty', body.warrantyEndDate !== undefined ? body.warrantyEndDate : body.warranty_end_date, naOf('warranty', 'warrantyNa')],
    ['domain', body.domainEndDate !== undefined ? body.domainEndDate : body.domain_end_date, naOf('domain', 'domainNa')],
    ['hosting', body.hostingEndDate !== undefined ? body.hostingEndDate : body.hosting_end_date, naOf('hosting', 'hostingNa')]
  ];
  for (let i = 0; i < fields.length; i++) {
    const v = asString_(fields[i][1] || '').trim();
    if (fields[i][1] !== undefined && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      return errOut_('VALIDATION', 'Tanggal akhir ' + fields[i][0] + ' harus format YYYY-MM-DD.');
    }
    if (fields[i][2] === true && v) {
      return errOut_('VALIDATION', 'Tanggal akhir ' + fields[i][0] +
        ' tidak bisa sekaligus terisi dan tidak berlaku. Kosongkan tanggalnya atau matikan tidak berlakunya.');
    }
  }
  const actor = sanitizeSingleLine_(body.actor || 'Sigit', 80) || 'Sigit';
  const res = writeProjectConfigField_(projectId, function (cfg) {
    const now = nowWib_();
    cfg.renewal_na = normalizeRenewalNa_(cfg.renewal_na, null);
    fields.forEach(function (f) {
      const key = f[0];
      if (f[2] === true) {
        // Tandai tidak berlaku: tanggal dikosongkan, audit siapa/kapan
        // hanya diperbarui bila sebelumnya belum tidak berlaku.
        cfg[key + '_end_date'] = '';
        if (!cfg.renewal_na[key]) cfg.renewal_na[key] = { by: actor, at: now };
        return;
      }
      if (f[2] === false) delete cfg.renewal_na[key];
      if (f[1] === undefined) return;
      cfg[key + '_end_date'] = asString_(f[1] || '').trim();
      // Tanggal tercatat membatalkan tidak berlaku field itu.
      if (cfg[key + '_end_date']) delete cfg.renewal_na[key];
    });
    cfg.renewal_updated_by = actor;
    cfg.renewal_updated_at = now;
    if (body.warrantyEndDate !== undefined || body.warranty_end_date !== undefined ||
        fields[0][2] !== undefined) {
      cfg.warranty_updated_by = cfg.renewal_updated_by;
      cfg.warranty_updated_at = cfg.renewal_updated_at;
    }
    return {
      warranty_end_date: cfg.warranty_end_date || '',
      domain_end_date: cfg.domain_end_date || '',
      hosting_end_date: cfg.hosting_end_date || '',
      renewal_na: cfg.renewal_na,
      renewal_updated_by: cfg.renewal_updated_by,
      renewal_updated_at: cfg.renewal_updated_at
    };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}

function handleAdminAddProjectNote_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  const text = sanitizeSingleLine_(body.text || '', 400);
  const tag = sanitizeSingleLine_(body.tag || 'CATATAN', 28).toUpperCase() || 'CATATAN';
  const author = sanitizeSingleLine_(body.author || 'Studio', 60) || 'Studio';
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  if (!text) return errOut_('VALIDATION', 'Isi catatan lapangan wajib diisi.');

  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek ' + projectId + ' tidak ditemukan.');
    const ss = getPortalSpreadsheet_();
    const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
    const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
    const now = nowWib_();
    const cfg = project.project_config || normalizeProjectConfig_('', null);
    const notes = Array.isArray(cfg.margin_notes) ? cfg.margin_notes.slice() : [];
    const newNote = {
      id: 'NOTE-' + generateRandomHex_(4).toUpperCase(),
      tag: tag,
      author: author,
      text: text,
      created_at: now
    };
    notes.unshift(newNote);
    if (notes.length > 40) notes.length = 40;
    cfg.margin_notes = notes;
    const cfgJson = JSON.stringify(cfg);
    const sizeErr = assertCellSizeLimit_(cfgJson, 'margin notes');
    if (sizeErr) return errOut_('VALIDATION', sizeErr);

    sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(cfgJson);
    sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
    SpreadsheetApp.flush();
    return { ok: true, backend_version: BACKEND_VERSION, project_id: projectId, margin_notes: notes, note: newNote };
  });
  if (res && res.ok) {
    res.sync_version = bumpSyncVersion_(projectId);
  }
  return res;
}

function handleAdminUpdateProjectNote_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  const noteId = String(body.noteId || '').trim();
  const text = sanitizeSingleLine_(body.text || '', 400);
  const tag = sanitizeSingleLine_(body.tag || 'CATATAN', 28).toUpperCase() || 'CATATAN';
  if (!projectId || !noteId) return errOut_('VALIDATION', 'Kode proyek dan ID catatan wajib diisi.');
  if (!text) return errOut_('VALIDATION', 'Isi catatan lapangan wajib diisi.');

  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek ' + projectId + ' tidak ditemukan.');
    const ss = getPortalSpreadsheet_();
    const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
    const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
    const cfg = project.project_config || normalizeProjectConfig_('', null);
    const notes = Array.isArray(cfg.margin_notes) ? cfg.margin_notes.slice() : [];
    let updatedNote = null;
    const now = nowWib_();
    for (let i = 0; i < notes.length; i++) {
      if (notes[i] && (notes[i].id === noteId || notes[i].note_id === noteId)) {
        updatedNote = Object.assign({}, notes[i], { tag: tag, text: text, updated_at: now });
        notes[i] = updatedNote;
        break;
      }
    }
    if (!updatedNote) return errOut_('NOT_FOUND', 'Catatan lapangan tidak ditemukan.');
    cfg.margin_notes = notes;
    const cfgJson = JSON.stringify(cfg);
    const sizeErr = assertCellSizeLimit_(cfgJson, 'margin notes');
    if (sizeErr) return errOut_('VALIDATION', sizeErr);

    sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(cfgJson);
    sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
    SpreadsheetApp.flush();
    return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION, project_id: projectId, margin_notes: notes, note: updatedNote };
  });
  if (res && res.ok) {
    res.sync_version = bumpSyncVersion_(projectId);
  }
  return res;
}

function handleAdminDeleteProjectNote_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  const noteId = String(body.noteId || '').trim();
  if (!projectId || !noteId) return errOut_('VALIDATION', 'Kode proyek dan ID catatan wajib diisi.');

  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek ' + projectId + ' tidak ditemukan.');
    const ss = getPortalSpreadsheet_();
    const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
    const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
    const cfg = project.project_config || normalizeProjectConfig_('', null);
    const notes = (Array.isArray(cfg.margin_notes) ? cfg.margin_notes : []).filter(function (n) { return n.id !== noteId; });
    cfg.margin_notes = notes;
    const now = nowWib_();
    sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(JSON.stringify(cfg));
    sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
    SpreadsheetApp.flush();
    return { ok: true, backend_version: BACKEND_VERSION, project_id: projectId, margin_notes: notes };
  });
  if (res && res.ok) {
    res.sync_version = bumpSyncVersion_(projectId);
  }
  return res;
}


function resolveSharedDeliverableActor_(body) {
  const adminTok = String((body && body.adminToken) || '').trim();
  if (adminTok) {
    if (!verifyAdminToken_(adminTok)) return { error: errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true }) };
    const pid = normalizeProjectId_(body.projectId || body.project_id || '');
    if (!pid) return { error: errOut_('VALIDATION', 'Kode proyek wajib diisi.') };
    return { role: 'developer', projectId: pid, sess: null };
  }
  const sess = verifyClientToken_(body && body.clientToken);
  if (!sess) return { error: errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true }) };
  return { role: 'client', projectId: normalizeProjectId_(sess.project_id), sess: sess };
}

function loadSharedDeliverableProject_(actor) {
  const project = actor.role === 'client'
    ? findProjectByAccessToken_(actor.sess.access_token)
    : findProjectRow_(actor.projectId);
  if (!project || !project.is_portal_active) {
    return { error: errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.') };
  }
  if (actor.role === 'client' && !validateClientPinVersion_(actor.sess, project)) {
    return { error: errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang menggunakan PIN baru.', { authExpired: true }) };
  }
  if (project.project_config && project.project_config.is_archived) {
    return { error: errOut_('VALIDATION', 'Proyek ini sudah berstatus Arsip Selesai (hanya-baca). Hubungi studio untuk membuka kembali.') };
  }
  if (actor.role === 'client' && (!project.active_pages || project.active_pages.revisi !== true)) {
    return { error: errOut_('VALIDATION', 'Halaman permintaan perubahan sedang dinonaktifkan oleh pengembang.') };
  }
  if (actor.role === 'client' && isCompletedStageOnServer_(project, 'revisi')) {
    return { error: errOut_('VALIDATION', 'Tahap permintaan perubahan sudah selesai dan menjadi arsip hanya-baca. Gunakan tombol Minta Perubahan agar perubahan tercatat sebagai revisi.') };
  }
  return { project: project };
}

function writeSharedDeliverables_(project, items) {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
  const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
  const cfg = project.project_config || normalizeProjectConfig_('', null);
  cfg.shared_deliverables = items;
  const cfgJson = JSON.stringify(cfg);
  const sizeErr = assertCellSizeLimit_(cfgJson, 'shared deliverables');
  if (sizeErr) return errOut_('VALIDATION', sizeErr);
  const now = nowWib_();
  sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(cfgJson);
  sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
  SpreadsheetApp.flush();
  return null;
}

function notifySharedDeliverableChange_(project, actorRole, verb, item) {
  try {
    const settings = getSettingsMap_();
    if (!asBool_(settings.EMAIL_ENABLED, true)) return 'DISABLED';
    const agency = sanitizeAgencyName_(settings.AGENCY_NAME);
    const who = actorRole === 'client' ? 'Klien' : 'Sigit (pengembang)';
    const subject = '[' + agency + '] Hasil Pekerjaan ' + verb + ' (' + sanitizeSingleLine_(project.project_id, 32) + ')';
    const bodyTxt = who + ' ' + verb.toLowerCase() + ' hasil pekerjaan pada daftar bersama halaman Permintaan Perubahan proyek ' +
      project.project_id + ' (' + sanitizeSingleLine_(project.client_name || '-', 80) + ').\n\n' +
      'Item: ' + item.name + '\nStatus: Belum tertulis di form (sudah disepakati, bukan tambahan di luar kesepakatan awal).\n' +
      'Daftar ini tampil sama di portal klien dan workspace pengembang.\n\nSalam,\n' + agency;
    if (actorRole === 'client') {
      const recipient = resolveAdminEmail_(settings);
      if (!recipient) return 'NO_ADMIN_EMAIL';
      const opts = { to: recipient, subject: subject, body: bodyTxt };
      if (isValidEmail_(project.client_email)) opts.replyTo = String(project.client_email).trim();
      MailApp.sendEmail(opts);
      return 'SENT_ADMIN';
    }
    if (!asBool_(settings.EMAIL_CLIENT_COPY, true) || !isValidEmail_(project.client_email)) return 'NO_CLIENT_EMAIL';
    MailApp.sendEmail({ to: String(project.client_email).trim(), subject: subject, body: bodyTxt });
    return 'SENT_CLIENT';
  } catch (err) {
    try { Logger.log('notifySharedDeliverableChange error: ' + (err && err.message ? err.message : err)); } catch (e) {}
    return 'ERROR_SEND';
  }
}

function handleAddSharedDeliverable_(body) {
  const actor = resolveSharedDeliverableActor_(body || {});
  if (actor.error) return actor.error;
  const name = sanitizeSingleLine_((body && body.name) || '', 200);
  if (name.length < 3) return errOut_('VALIDATION', 'Nama hasil pekerjaan minimal 3 karakter.');
  const restoreId = sanitizeSingleLine_((body && body.restoreId) || '', 48).replace(/[^A-Za-z0-9_-]/g, '');

  const res = withScriptLock_(function () {
    const loaded = loadSharedDeliverableProject_(actor);
    if (loaded.error) return loaded.error;
    const project = loaded.project;
    const cfg = project.project_config || {};
    const items = normalizeSharedDeliverables_(cfg.shared_deliverables);
    if (items.length >= 100) return errOut_('VALIDATION', 'Daftar hasil pekerjaan bersama sudah mencapai batas 100 item.');
    const key = name.toLowerCase();
    const baseline = Array.isArray(cfg.deliverables) ? cfg.deliverables : [];
    const dupBaseline = baseline.some(function (d) { return String((d && d.name) || '').trim().toLowerCase() === key; });
    if (dupBaseline) return errOut_('VALIDATION', 'Hasil pekerjaan ini sudah tertulis di daftar proposal.');
    const dupShared = items.some(function (d) { return d.name.toLowerCase() === key || (restoreId && d.id === restoreId); });
    if (dupShared) return errOut_('VALIDATION', 'Hasil pekerjaan ini sudah ada di daftar bersama.');
    const item = {
      id: restoreId || ('SHR-' + generateRandomHex_(5).toUpperCase()),
      name: name,
      added_by: actor.role,
      added_by_name: actor.role === 'client'
        ? sanitizeSingleLine_(project.client_name || 'Klien', 80)
        : 'Sigit',
      created_at: nowWib_()
    };
    items.push(item);
    const writeErr = writeSharedDeliverables_(project, items);
    if (writeErr) return writeErr;
    return {
      ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
      project_id: project.project_id, item: item, shared_deliverables: items,
      _notifyProject: { project_id: project.project_id, client_name: project.client_name, client_email: project.client_email }
    };
  });
  if (res && res.ok) {
    res.sync_version = bumpSyncVersion_(res.project_id);
    res.email_status = notifySharedDeliverableChange_(res._notifyProject, actor.role, 'Ditambahkan', res.item);
    delete res._notifyProject;
  }
  return res;
}

function handleDeleteSharedDeliverable_(body) {
  const actor = resolveSharedDeliverableActor_(body || {});
  if (actor.error) return actor.error;
  const itemId = sanitizeSingleLine_((body && (body.itemId || body.id)) || '', 48).replace(/[^A-Za-z0-9_-]/g, '');
  if (!itemId) return errOut_('VALIDATION', 'ID hasil pekerjaan wajib diisi.');

  const res = withScriptLock_(function () {
    const loaded = loadSharedDeliverableProject_(actor);
    if (loaded.error) return loaded.error;
    const project = loaded.project;
    const items = normalizeSharedDeliverables_((project.project_config || {}).shared_deliverables);
    const idx = items.findIndex(function (d) { return d.id === itemId; });
    if (idx === -1) return errOut_('NOT_FOUND', 'Hasil pekerjaan tidak ditemukan di daftar bersama.');
    if (items[idx].added_by !== actor.role) {
      return errOut_('VALIDATION', 'Hanya pihak yang menambahkan item ini yang dapat menghapusnya.');
    }
    const removed = items[idx];
    items.splice(idx, 1);
    const writeErr = writeSharedDeliverables_(project, items);
    if (writeErr) return writeErr;
    return {
      ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
      project_id: project.project_id, removed_item: removed, shared_deliverables: items,
      _notifyProject: { project_id: project.project_id, client_name: project.client_name, client_email: project.client_email }
    };
  });
  if (res && res.ok) {
    res.sync_version = bumpSyncVersion_(res.project_id);
    res.email_status = notifySharedDeliverableChange_(res._notifyProject, actor.role, 'Dihapus', res.removed_item);
    delete res._notifyProject;
  }
  return res;
}


// --- Dokumen klien PDF ke Drive proyek (r128) ---
// HTML berasal dari builder frontend yang sama dengan pratinjau cetak;
// backend membersihkan HTML, mengubahnya jadi PDF, menyimpan file baru
// berversi di subfolder proyek yang sudah ada, dan mencatat metadata di
// project_config.generated_documents. File lama tidak ditimpa/dihapus.
function sanitizeDocumentHtml_(raw) {
  let html = String(raw || '');
  if (html.length > 900000) return '';
  let prev = '';
  let pass = 0;
  while (html !== prev && pass < 4) {
    prev = html;
    pass++;
    html = html
      .replace(/<script[\s\S]*?(?:<\/script>|$)/gi, '')
      .replace(/<iframe[\s\S]*?(?:<\/iframe>|$)/gi, '')
      .replace(/<object[\s\S]*?(?:<\/object>|$)/gi, '')
      .replace(/<embed[^>]*>/gi, '')
      .replace(/<svg[\s\S]*?(?:<\/svg>|$)/gi, '')
      .replace(/<base[^>]*>/gi, '')
      .replace(/<link[^>]*>/gi, '')
      .replace(/<meta[^>]*>/gi, '')
      .replace(/@import[^;}\n]+[;}\n]?/gi, '')
      .replace(/url\(\s*(['"]?)\s*(?:https?:|javascript:|data:text)[^)]*\)/gi, 'none')
      .replace(/\son[a-z0-9_]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|src)\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:text\/html)[^"]*"|'\s*(?:javascript:|vbscript:|data:text\/html)[^']*')/gi, '$1="#"')
      .replace(/(src)\s*=\s*(?:"\s*https?:\/\/[^"]*"|'\s*https?:\/\/[^']*')/gi, '$1=""');
  }
  // Logo relatif tidak bisa dimuat konverter PDF; kop tetap teks studio.
  html = html.replace(/<img[^>]*class="print-doc-logo"[^>]*>/gi, '');
  return html;
}
function documentFolderForKind_(tree, kind) {
  if (kind === 'proposal' || kind === 'sla') return tree.brief;
  if (kind === 'invoice' || kind === 'kwitansi') return tree.invoices;
  return tree.deliverables;
}
// Pesan jelas bila berbagi Drive ditolak karena izin OAuth pemilik script
// belum mencakup scope Drive penuh (setSharing ANYONE_WITH_LINK / addViewer).
// Perbaikan sebenarnya: pemilik menjalankan authorizeAgencyHubDriveSharing()
// sekali di editor Apps Script dan menyetujui izin Drive.
function sharingErrorMessage_(err, diag) {
  const raw = String((err && err.message) || err || '');
  const diagText = diag ? ' [diagnostik: ' + diag + ']' : '';
  if (/akses ditolak|access denied|permission|authoriz|otorisasi|driveapp/i.test(raw)) {
    return 'Berbagi link dokumen di Google Drive ditolak. ' +
      'Pastikan pemilik script sudah menjalankan authorizeAgencyHubDriveSharing di editor Apps Script ' +
      'dan menyetujui izin Drive, lalu coba lagi. (' + raw + ')' + diagText;
  }
  return raw + diagText;
}
// Diagnostik admin-saja untuk kegagalan berbagi: siapa pemilik file/folder dan
// akun efektif script. Folder proyek bisa dimiliki akun lain (dibagikan ke
// pemilik script); file yang dibuat langsung di folder seperti itu dapat
// ditolak setSharing-nya walau berbagi file di root pemilik berhasil.
function driveOwnerDiag_(file, folder) {
  const ownerOf = function (item) {
    try {
      const o = item && item.getOwner && item.getOwner();
      return o ? o.getEmail() : '-';
    } catch (e) { return '?'; }
  };
  let effective = '-';
  try { effective = Session.getEffectiveUser().getEmail() || '-'; } catch (e) { }
  return 'pemilik file=' + ownerOf(file) + ', pemilik folder tujuan=' + ownerOf(folder) +
    ', akun efektif script=' + effective;
}
// Jalankan SEKALI dari editor Apps Script oleh pemilik script untuk menyetujui
// scope Drive penuh di manifest (oauthScopes). Membuat file uji sementara,
// menguji berbagi siapa-pun-dengan-link, lalu membuangnya ke sampah Drive.
// Tidak menyentuh data proyek/klien apa pun.
function authorizeAgencyHubDriveSharing() {
  const file = DriveApp.createFile('AgencyHub-auth-check-HAPUS-SAYA.txt',
    'File uji otorisasi Agency Hub. Aman dihapus.', 'text/plain');
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    Logger.log('OK: berbagi link Drive berfungsi. File uji dibuang ke sampah: ' + file.getName());
  } finally {
    file.setTrashed(true);
  }
  return 'OK';
}
function revokeExplicitDriveViewers_(file, keepEmail) {
  if (!file || typeof file.getViewers !== 'function' || typeof file.removeViewer !== 'function') return;
  const keepLower = String(keepEmail || '').trim().toLowerCase();
  try {
    const viewers = file.getViewers() || [];
    for (let i = 0; i < viewers.length; i++) {
      const v = viewers[i];
      const vEmail = String((v && typeof v.getEmail === 'function') ? v.getEmail() : (v || '')).trim().toLowerCase();
      if (!keepLower || vEmail !== keepLower) {
        try { file.removeViewer(v); } catch (e) {}
      }
    }
  } catch (e) {}
}

function applyDocumentSharing_(file, sharing, clientEmail) {
  const mode = ['link_view', 'private', 'client_email'].indexOf(sharing) >= 0 ? sharing : 'link_view';
  if (mode === 'link_view') {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } else if (mode === 'client_email') {
    const email = String(clientEmail || '').trim();
    if (!isValidEmail_(email)) throw new Error('Email klien belum valid untuk berbagi dokumen.');
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    revokeExplicitDriveViewers_(file, email);
    file.addViewer(email);
  } else {
    revokeExplicitDriveViewers_(file, '');
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  }
  return mode;
}
function writeGeneratedDocuments_(project, docs) {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
  const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
  const cfg = project.project_config || normalizeProjectConfig_('', null);
  cfg.generated_documents = normalizeGeneratedDocuments_(docs);
  const cfgJson = JSON.stringify(cfg);
  const sizeErr = assertCellSizeLimit_(cfgJson, 'generated documents');
  if (sizeErr) return errOut_('VALIDATION', sizeErr);
  const now = nowWib_();
  sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(cfgJson);
  sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
  SpreadsheetApp.flush();
  project.project_config = cfg;
  return null;
}
// Ganti ISI file Drive yang sama (ID + link tidak berubah) lewat Drive API
// upload media PATCH. Dipakai saat dokumen yang sudah terkirim harus
// dikoreksi (mis. stempel + tanda tangan belum ada di PDF lama) tanpa
// mengubah link yang sudah diterima klien. Berbagi/akses tidak disentuh.
function replaceDriveFileContent_(fileId, pdfBlob) {
  const id = String(fileId || '').trim();
  if (!id) throw new Error('ID file Drive kosong.');
  const resp = UrlFetchApp.fetch(
    'https://www.googleapis.com/upload/drive/v3/files/' + encodeURIComponent(id) +
      '?uploadType=media&supportsAllDrives=true',
    {
      method: 'patch',
      contentType: 'application/pdf',
      payload: pdfBlob.getBytes(),
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });
  const code = resp.getResponseCode();
  let parsed = null;
  try { parsed = JSON.parse(resp.getContentText() || '{}'); } catch (e) { parsed = null; }
  if (code < 200 || code >= 300 || !parsed || String(parsed.id || '') !== id) {
    throw new Error('Gagal memperbarui isi file Drive yang sama (HTTP ' + code + '). Link lama tidak diubah.');
  }
  return parsed;
}

// Sinkronkan salinan + daftar paket final (document_handover) setiap
// versi dokumen baru terbit / isi file diganti di tempat, DI DALAM
// aksi generate yang sama. Audit Edelweiss 20 Des: summary v3 +
// onesheet v2 auto-generated 17:19-17:20 tetapi paket final yang
// disiapkan 17:08 tetap memuat v2/v1, karena sinkronisasi lama hanya
// percobaan frontend sesudah generate (adminPrepareDocumentHandover
// yang bisa ditolak checklist/gate dan gagal diam-diam saat quiet).
// Sekarang backend yang menjamin: salinan di folder final diganti
// versi terbaru (atau ditambah bila belum masuk), daftar + riwayat
// diperbarui, dan bila salin gagal paket ditandai sync_pending
// supaya Menunggu kamu menampilkan "folder final basi" — tidak pernah
// basi diam-diam. Mengembalikan null bila belum ada paket final.
function syncHandoverAfterDocument_(project, meta) {
  const cfg = project.project_config || {};
  const ho = normalizeDocumentHandover_(cfg.document_handover);
  if (!ho || !meta || !meta.drive_file_id) return null;
  const isInvoiceKind = meta.kind === 'invoice' || meta.kind === 'kwitansi';
  const matchIdx = ho.documents.findIndex(function (d) {
    return d.kind === meta.kind && (!isInvoiceKind ||
      d.invoice_no === meta.invoice_no ||
      (meta.invoice_no && d.doc_no === meta.invoice_no));
  });
  const now = nowWib_();
  try {
    const folder = DriveApp.getFolderById(ho.folder_id);
    const src = DriveApp.getFileById(meta.drive_file_id);
    const oldEntry = matchIdx >= 0 ? ho.documents[matchIdx] : null;
    const prefixMatch = oldEntry && /^\d{2}-/.exec(oldEntry.file_name || '');
    const prefix = prefixMatch ? prefixMatch[0]
      : String(ho.documents.length + 1).padStart(2, '0') + '-';
    const cleanName = prefix +
      String(meta.file_name || (meta.kind + '.pdf')).replace(/[\\/:*?"<>|]+/g, '-');
    const copy = src.makeCopy(cleanName, folder);
    applyDocumentSharing_(copy,
      ho.sharing === 'private' ? 'link_view' : ho.sharing, project.client_email);
    if (oldEntry && oldEntry.copied_file_id &&
        oldEntry.copied_file_id !== copy.getId()) {
      try { DriveApp.getFileById(oldEntry.copied_file_id).setTrashed(true); } catch (e) {}
    }
    const entry = {
      kind: meta.kind, document_id: meta.id, doc_no: meta.doc_no, title: meta.title,
      file_name: cleanName, version: meta.version, invoice_no: meta.invoice_no,
      drive_file_id: meta.drive_file_id, drive_url: meta.drive_url,
      copied_file_id: copy.getId(), copied_url: copy.getUrl()
    };
    if (matchIdx >= 0) ho.documents[matchIdx] = entry;
    else ho.documents.push(entry);
    ho.sync_pending = (ho.sync_pending || []).filter(function (sp) {
      return !(sp.kind === meta.kind &&
        (!isInvoiceKind || sp.invoice_no === meta.invoice_no));
    });
    ho.history.push({ at: now, event: 'auto_synced', actor: 'Sigit',
      note: meta.kind + (meta.invoice_no ? ' ' + meta.invoice_no : '') +
        ' v' + meta.version + ' tersinkron ke folder final' });
    ho.history = ho.history.slice(-30);
    const writeErr = writeDocumentHandover_(project, ho);
    if (writeErr) throw new Error(writeErr.error || 'Gagal menulis paket final.');
    return { handover: normalizeDocumentHandover_(ho), synced: true, warning: '' };
  } catch (err) {
    const note = String((err && err.message) || err).slice(0, 240);
    ho.sync_pending = (ho.sync_pending || []).filter(function (sp) {
      return !(sp.kind === meta.kind &&
        (!isInvoiceKind || sp.invoice_no === meta.invoice_no));
    });
    ho.sync_pending.push({ kind: meta.kind, invoice_no: meta.invoice_no || '',
      version: meta.version, at: now, note: note });
    ho.history.push({ at: now, event: 'sync_failed', actor: 'Sigit',
      note: meta.kind + ' v' + meta.version + ' belum tersinkron: ' + note });
    ho.history = ho.history.slice(-30);
    try { writeDocumentHandover_(project, ho); } catch (e) {}
    return { handover: normalizeDocumentHandover_(ho), synced: false,
      warning: 'Dokumen terbit, tetapi folder final belum tersinkron (' +
        meta.kind + ' v' + meta.version + '): ' + note +
        ' Item folder final basi menunggu di Menunggu kamu.' };
  }
}
/* Lampiran resmi non-QR (panduan staff infografis/handbook, r190):
   developer mendaftarkan file Drive yang sudah dibuat; metadata masuk
   generated_documents supaya daftar portal = isi folder final, dan
   sinkronisasi folder final berjalan seperti dokumen lain. */
function handleAdminRegisterAttachment_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  const kind = asString_(body.kind || '').trim().toLowerCase();
  if (['guide_infographic', 'guide_handbook'].indexOf(kind) < 0) {
    return errOut_('VALIDATION', 'Jenis lampiran tidak dikenal.');
  }
  const url = sanitizeHttpUrl_(body.drive_url || body.driveUrl || '', false);
  const idMatch = /\/d\/([A-Za-z0-9_-]{10,})/.exec(url) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(url);
  if (!projectId || !idMatch) {
    return errOut_('VALIDATION', 'Kode proyek dan tautan Drive lampiran wajib valid.');
  }
  const fileId = idMatch[1];
  const title = sanitizeSingleLine_(body.title || (kind === 'guide_infographic'
    ? 'Panduan Kerja Staff — Infografis' : 'Panduan Kerja Staff — Handbook'), 160);
  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    let fileName = title + '.pdf';
    try { fileName = DriveApp.getFileById(fileId).getName() || fileName; } catch (e) {
      return errOut_('VALIDATION', 'File Drive lampiran tidak bisa dibuka dari akun studio.');
    }
    const cfg = Object.assign({}, project.project_config || {});
    const docs = normalizeGeneratedDocuments_(cfg.generated_documents);
    const prev = docs.filter(function (d) { return d.kind === kind; })
      .sort(function (a, b) { return b.version - a.version; })[0] || null;
    const now = nowWib_();
    const meta = {
      id: 'ATT-' + Date.now().toString(36).toUpperCase(), kind: kind, doc_no: '',
      title: title, file_name: fileName, drive_file_id: fileId,
      drive_url: 'https://drive.google.com/file/d/' + fileId + '/view',
      folder_name: GENERATED_DOC_FOLDERS[kind],
      version: prev ? prev.version + 1 : 1, sharing: 'link_view',
      generated_at: now, generated_by: 'Sigit', invoice_no: '',
      project_name: project.client_name || '', verify_hash: '',
      status_label: 'FINAL', status_label_en: 'FINAL', revision_reason: '',
      superseded_by: 0, superseded_at: '', source_hash: '',
      auto_generated: false, send_prepared_at: '', pending_resend: false,
      replaced_in_place_at: '', in_place_revisions: 0, has_stamp: null,
      standard_version: 0, template_version: '', gate_override: null, snapshot: null
    };
    if (prev) { prev.superseded_by = meta.version; prev.superseded_at = now; }
    docs.push(meta);
    cfg.generated_documents = docs;
    const ss = getPortalSpreadsheet_();
    const sheet = ensureSheet_(ss, PORTAL_SHEETS.PROJECTS, HEADERS_PROJECTS);
    const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
    sheet.getRange(project.rowIndex,
      colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1)
      .setValue(JSON.stringify(cfg));
    sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1)
      .setValue(now);
    SpreadsheetApp.flush();
    project.project_config = cfg;
    const sync = syncHandoverAfterDocument_(project, meta);
    return { ok: true, project_id: projectId, document: meta,
      generated_documents: docs, handover_sync: sync };
  });
  if (res && res.ok) bumpSyncVersion_(projectId);
  return res;
}
function handleAdminGenerateDocumentPdf_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  const kind = String(body.kind || '').trim().toLowerCase();
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  if (GENERATED_DOC_KINDS.indexOf(kind) < 0) return errOut_('VALIDATION', 'Jenis dokumen tidak dikenal.');
  const html = sanitizeDocumentHtml_(body.html || '');
  if (!html || html.indexOf('print-doc') < 0) return errOut_('VALIDATION', 'HTML dokumen kosong atau terlalu besar.');
  const baseName = sanitizeSingleLine_(body.filename || body.file_name || ('Dokumen-' + projectId), 140)
    .replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || ('Dokumen-' + projectId);
  const sharing = ['link_view', 'private', 'client_email'].indexOf(String(body.sharing || '').trim()) >= 0
    ? String(body.sharing).trim() : 'link_view';
  const docNo = sanitizeSingleLine_(body.docNo || body.doc_no || '', 80);
  const title = sanitizeSingleLine_(body.title || kind, 160);
  const invoiceNo = sanitizeSingleLine_(body.invoiceNo || body.invoice_no || '', 60);
  const projectName = sanitizeSingleLine_(body.projectName || body.project_name || '', 120);
  const verifyTokenRaw = sanitizeSingleLine_(body.verifyToken || body.verify_token || '', 80);
  const verifyHash = /^[A-Za-z0-9]{16,80}$/.test(verifyTokenRaw) ? sha256Hex_(verifyTokenRaw) : '';
  const statusLabel = sanitizeSingleLine_(body.statusLabel || body.status_label || '', 40);
  const statusLabelEn = sanitizeSingleLine_(body.statusLabelEn || body.status_label_en || '', 40);
  const revisionReason = sanitizeSingleLine_(body.revisionReason || body.revision_reason || '', 240);
  // Versi baru menggantikan + mencabut berbagi versi lama SECARA
  // BAWAAN (audit Edelweiss 20 Des: invoice BELUM LUNAS versi lama
  // tetap link_view sesudah LUNAS v3 terbit). Developer hanya bisa
  // mempertahankannya dengan pilihan eksplisit revokePrevious:false.
  const revokePrevious = body.revokePrevious !== false && body.revoke_previous !== false;
  const autoUpdate = body.autoUpdate === true || body.auto_update === true;
  const replaceInPlace = body.replaceInPlace === true || body.replace_in_place === true;
  const replaceDocumentId = sanitizeSingleLine_(body.replaceDocumentId || body.replace_document_id || '', 64);
  const sourceHash = sanitizeSingleLine_(body.sourceHash || body.source_hash || '', 64)
    .replace(/[^a-f0-9]/gi, '').toLowerCase();
  const snapshot = normalizeDocumentSnapshot_(body.snapshot);
  const standardVersion = Math.max(0, Math.round(asNumber_(body.standardVersion || body.standard_version, 0)));
  const templateVersion = sanitizeSingleLine_(body.templateVersion || body.template_version || '', 40);
  const gateOverrideReason = sanitizeSingleLine_(
    body.gateOverrideReason || body.gate_override_reason || '', 240);

  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    // Gerbang validasi fase 2 (rencana 6.6): blokir keras ditegakkan
    // ulang di server, bukan hanya tombol mati di UI.
    if (!asString_(project.client_name || '').trim()) {
      return errOut_('DOC_GATE', 'Nama klien kosong — dokumen tidak boleh terbit.');
    }
    if (kind === 'kwitansi' || kind === 'invoice') {
      const gateInv = getInvoicesForProject_(projectId, true, false).find(function (x) {
        return x.invoice_no === invoiceNo || x.invoice_no === docNo;
      }) || null;
      if (kind === 'kwitansi' && (!gateInv || String(gateInv.status || '').toUpperCase() !== 'PAID')) {
        return errOut_('DOC_GATE', 'Kwitansi hanya untuk invoice yang sudah lunas (PAID).');
      }
      if (gateInv && Array.isArray(gateInv.items) && gateInv.items.length && Number(gateInv.grand_total) > 0) {
        const itemSub = gateInv.items.reduce(function (sum, it) {
          return sum + (Number(it.qty) || 0) * (Number(it.unit_price) || 0);
        }, 0);
        const sub = Number(gateInv.subtotal) || itemSub;
        const computed = Math.max(0, sub - (Number(gateInv.discount) || 0)) *
          (1 + (Number(gateInv.tax_pct) || 0) / 100);
        if (Math.abs(computed - Number(gateInv.grand_total)) > 1) {
          return errOut_('DOC_GATE', 'Total invoice tidak cocok dengan rincian item. Perbaiki invoice dulu.');
        }
      }
    }
    if (kind === 'onesheet') {
      const cfgGate = project.project_config || {};
      const liveGate = (snapshot && snapshot.live_url) ||
        sanitizeHttpUrl_(((project.milestones || {}).urls || {}).live || '', false);
      const warrGate = (snapshot && snapshot.warranty_end_date) || cfgGate.warranty_end_date || '';
      const warrNaGate = Boolean((snapshot && snapshot.warranty_na) ||
        normalizeRenewalNa_(cfgGate.renewal_na, cfgGate).warranty);
      if (!liveGate) return errOut_('DOC_GATE', 'Tautan live kosong — ringkasan satu halaman tidak boleh terbit.');
      if (!warrGate && !warrNaGate) return errOut_('DOC_GATE', 'Tanggal akhir garansi kosong — ringkasan satu halaman tidak boleh terbit.');
    }
    if (String(statusLabel).toUpperCase() === 'FINAL' &&
        (html.indexOf('Belum ditandatangani') >= 0 || html.indexOf('Not signed yet') >= 0)) {
      return errOut_('DOC_GATE', 'Dokumen FINAL tidak boleh terbit tanpa tanda tangan klien tercatat.');
    }
    // Fase 4 (rencana 6.5/6.6): syarat FINAL BAST/UAT di server juga,
    // termasuk jalur otomatis; tanpa syaratnya hanya DRAF yang jujur.
    if (String(statusLabel).toUpperCase() === 'FINAL' && (kind === 'bast' || kind === 'uat')) {
      const cfgFinal = project.project_config || {};
      const chkFinal = cfgFinal.checklists || {};
      const statesFinal = project.latest_states || {};
      if (kind === 'bast') {
        const bpFinal = (statesFinal.bast && statesFinal.bast.payload) || {};
        const itemsFinal = Array.isArray(chkFinal.bast) ? chkFinal.bast : [];
        const checksFinal = Array.isArray(bpFinal.checks) ? bpFinal.checks : [];
        if (!asString_(bpFinal.receiverName || '').trim() ||
            !asString_(bpFinal.receiverRole || '').trim() ||
            !itemsFinal.length || checksFinal.length < itemsFinal.length ||
            !checksFinal.slice(0, itemsFinal.length).every(Boolean)) {
          return errOut_('DOC_GATE', 'BAST FINAL ditolak: nama/jabatan penerima dan daftar periksa serah terima harus lengkap dulu.');
        }
      } else {
        const upFinal = (statesFinal.uat && statesFinal.uat.payload) || {};
        const cfgCasesFinal = Array.isArray(chkFinal.uat_cases) ? chkFinal.uat_cases : [];
        const casesFinal = Array.isArray(upFinal.cases) ? upFinal.cases : [];
        if (!cfgCasesFinal.length || casesFinal.length < cfgCasesFinal.length ||
            !casesFinal.slice(0, cfgCasesFinal.length).every(function (x) {
              return String((x && x.status) || '').toUpperCase() === 'PASS';
            })) {
          return errOut_('DOC_GATE', 'UAT FINAL ditolak: belum semua kasus uji PASS.');
        }
      }
    }
    const settings = getSettingsMap_();
    const docs = normalizeGeneratedDocuments_((project.project_config || {}).generated_documents);
    // Dokumen yang sama: cocokkan invoice_no/doc_no silang (versi lama
    // bisa tersimpan hanya dengan salah satunya, sehingga versi baru
    // dulu tidak menandai superseded_by versi lama), dan versi lama
    // tanpa label sama sekali dianggap dokumen yang sama.
    const same = docs.filter(function (d) {
      if (d.kind !== kind) return false;
      if (kind !== 'invoice' && kind !== 'kwitansi') return true;
      if (d.invoice_no && (d.invoice_no === invoiceNo || d.invoice_no === docNo)) return true;
      if (d.doc_no && (d.doc_no === invoiceNo || d.doc_no === docNo)) return true;
      return !d.invoice_no && !d.doc_no;
    });
    if (same.length && !revisionReason) {
      return errOut_('VALIDATION', 'Alasan revisi wajib diisi saat membuat versi dokumen baru.');
    }
    const latestSame = same.slice().sort(function (a, b) { return (b.version || 0) - (a.version || 0); })[0] || null;
    let autoPolicy = 'manual';
    if (autoUpdate) {
      if (!latestSame) return errOut_('VALIDATION', 'Auto-update hanya untuk dokumen yang sudah pernah dibuat.');
      if (!/^[a-f0-9]{64}$/.test(sourceHash)) return errOut_('VALIDATION', 'Hash data sumber auto-update tidak valid.');
      if (latestSame.source_hash && latestSame.source_hash === sourceHash) {
        return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
          project_id: projectId, document: latestSame, auto_policy: 'unchanged', auto_skipped: true,
          generated_documents: docs };
      }
      const invForPolicy = (kind === 'invoice' || kind === 'kwitansi')
        ? getInvoicesForProject_(projectId, true, false).find(function (x) {
            return x.invoice_no === invoiceNo || x.invoice_no === docNo;
          }) : null;
      const locked = kind === 'kwitansi' ||
        (kind === 'proposal' && isProposalFinalizedOnServer_(project)) ||
        (kind === 'invoice' && invForPolicy && String(invForPolicy.status || '').toUpperCase() === 'PAID');
      if (locked) {
        return errOut_('DOC_LOCKED', 'Dokumen sudah disetujui/dibayar dan tidak diperbarui otomatis. Gunakan addendum atau invoice baru.');
      }
      autoPolicy = latestSame.send_prepared_at ? 'sent_pending_resend' : 'unsent_auto';
    }
    if (replaceInPlace && !autoUpdate) {
      // Koreksi dokumen yang link-nya sudah terkirim (mis. pasang stempel +
      // tanda tangan yang belum ada di PDF lama): isi file Drive yang sama
      // diganti, ID/link/nama file/versi/berbagi TIDAK berubah, tidak ada
      // versi baru dan tidak ada link yang dicabut.
      const target = (replaceDocumentId
        ? same.filter(function (d) { return d.id === replaceDocumentId; })[0]
        : latestSame) || null;
      if (!target || !target.drive_file_id) {
        return errOut_('VALIDATION', 'Dokumen yang mau diperbarui di file yang sama tidak ditemukan. Buat PDF dulu.');
      }
      let replaceBlob;
      try {
        replaceBlob = Utilities.newBlob(html, 'text/html',
          String(target.file_name || 'dokumen.pdf').replace(/\.pdf$/i, '.html')).getAs('application/pdf');
      } catch (err) {
        return errOut_('INTERNAL', 'Gagal mengubah dokumen menjadi PDF: ' + err.message);
      }
      replaceBlob.setName(target.file_name || 'dokumen.pdf');
      try {
        replaceDriveFileContent_(target.drive_file_id, replaceBlob);
      } catch (err) {
        return errOut_('INTERNAL', String((err && err.message) || err));
      }
      const replacedAt = nowWib_();
      target.generated_at = replacedAt;
      target.replaced_in_place_at = replacedAt;
      target.in_place_revisions = Math.max(0, Math.round(asNumber_(target.in_place_revisions, 0))) + 1;
      target.revision_reason = revisionReason;
      target.title = title || target.title;
      target.doc_no = docNo || target.doc_no;
      target.invoice_no = invoiceNo || target.invoice_no;
      target.project_name = projectName || target.project_name;
      if (verifyHash) target.verify_hash = verifyHash;
      target.status_label = statusLabel;
      target.status_label_en = statusLabelEn;
      if (/^[a-f0-9]{64}$/.test(sourceHash)) target.source_hash = sourceHash;
      target.auto_generated = false;
      target.pending_resend = false;
      target.has_stamp = true;
      if (standardVersion) target.standard_version = standardVersion;
      if (templateVersion) target.template_version = templateVersion;
      if (gateOverrideReason) target.gate_override = {
        reason: gateOverrideReason, at: replacedAt, actor: 'Sigit' };
      if (snapshot) target.snapshot = snapshot;
      const replaceWriteErr = writeGeneratedDocuments_(project, docs);
      if (replaceWriteErr) return replaceWriteErr;
      const replaceSync = syncHandoverAfterDocument_(project, target);
      return {
        ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
        project_id: projectId, document: target, auto_policy: 'replaced_in_place',
        replaced_in_place: true, superseded_versions: [], revoked_versions: [],
        revoke_warnings: [], placement_warning: '',
        handover: replaceSync ? replaceSync.handover : null,
        handover_synced: replaceSync ? replaceSync.synced : null,
        handover_sync_warning: replaceSync ? replaceSync.warning : '',
        generated_documents: normalizeGeneratedDocuments_(docs)
      };
    }
    const version = same.reduce(function (mx, d) { return Math.max(mx, d.version || 0); }, 0) + 1;
    const fileName = baseName.replace(/\.pdf$/i, '') + '-v' + version + '.pdf';
    const tree = getOrCreateProjectDriveTree_(settings, project);
    const folder = documentFolderForKind_(tree, kind);
    let pdfBlob;
    try {
      pdfBlob = Utilities.newBlob(html, 'text/html', fileName.replace(/\.pdf$/i, '.html')).getAs('application/pdf');
    } catch (err) {
      return errOut_('INTERNAL', 'Gagal mengubah dokumen menjadi PDF: ' + err.message);
    }
    pdfBlob.setName(fileName);
    // Buat file di root Drive pemilik script DULU, terapkan berbagi, baru
    // pindahkan ke folder proyek. Folder proyek dapat dimiliki akun lain
    // (dibagikan anyone-writer ke pemilik script); file yang lahir langsung
    // di folder itu ditolak setSharing(ANYONE_WITH_LINK) dengan
    // "Akses ditolak: DriveApp." walau file di root pemilik berhasil dibagikan
    // (terbukti live 16 Des 2026: authorizeAgencyHubDriveSharing OK di editor,
    // generate ke folder proyek tetap ditolak).
    const file = DriveApp.createFile(pdfBlob);
    let appliedSharing;
    try {
      appliedSharing = applyDocumentSharing_(file, sharing, project.client_email);
    } catch (err) {
      const diag = driveOwnerDiag_(file, folder);
      try { file.setTrashed(true); } catch (e) { }
      return errOut_('VALIDATION', sharingErrorMessage_(err, diag));
    }
    let placementWarning = '';
    try {
      file.moveTo(folder);
    } catch (moveErr) {
      try {
        folder.addFile(file);
        DriveApp.getRootFolder().removeFile(file);
      } catch (addErr) {
        // File + link berbagi sudah jadi; jangan gagalkan dokumen hanya
        // karena penempatan folder. Laporkan apa adanya ke pengembang.
        placementWarning = 'PDF tersimpan di Drive studio tetapi gagal dipindahkan ke folder proyek (' +
          String((moveErr && moveErr.message) || moveErr) + '). ' + driveOwnerDiag_(file, folder);
      }
    }
    const meta = {
      id: 'DOC-' + generateRandomHex_(5).toUpperCase(),
      kind: kind, doc_no: docNo, title: title, file_name: fileName,
      drive_file_id: file.getId(), drive_url: file.getUrl(),
      folder_name: placementWarning ? 'Drive studio (belum di folder proyek)' : GENERATED_DOC_FOLDERS[kind],
      version: version,
      sharing: appliedSharing, generated_at: nowWib_(), generated_by: 'Sigit',
      invoice_no: invoiceNo, project_name: projectName, verify_hash: verifyHash,
      status_label: statusLabel, status_label_en: statusLabelEn,
      revision_reason: revisionReason, superseded_by: 0, superseded_at: '',
      source_hash: /^[a-f0-9]{64}$/.test(sourceHash) ? sourceHash : '',
      auto_generated: autoUpdate, send_prepared_at: '',
      pending_resend: autoPolicy === 'sent_pending_resend',
      has_stamp: true, standard_version: standardVersion,
      template_version: templateVersion,
      gate_override: gateOverrideReason
        ? { reason: gateOverrideReason, at: nowWib_(), actor: 'Sigit' } : null,
      snapshot: snapshot
    };
    // Versi lama dokumen yang sama resmi digantikan versi ini; opsional
    // link berbaginya sekalian dicabut agar klien tidak membuka versi basi.
    const supersededVersions = [];
    const revokedVersions = [];
    const revokeWarnings = [];
    same.forEach(function (old) {
      old.superseded_by = version;
      old.superseded_at = meta.generated_at;
      supersededVersions.push(old.version);
      if (revokePrevious && old.sharing !== 'private' && old.drive_file_id) {
        try {
          applyDocumentSharing_(DriveApp.getFileById(old.drive_file_id), 'private', project.client_email);
          old.sharing = 'private';
          revokedVersions.push(old.version);
        } catch (revokeErr) {
          revokeWarnings.push('Link versi ' + old.version + ' gagal dicabut: ' +
            String((revokeErr && revokeErr.message) || revokeErr));
        }
      }
    });
    docs.push(meta);
    const writeErr = writeGeneratedDocuments_(project, docs);
    if (writeErr) {
      try {
        applyDocumentSharing_(file, 'private', '');
        file.setTrashed(true);
      } catch (e) {}
      return writeErr;
    }
    const hoSync = syncHandoverAfterDocument_(project, meta);
    const docsRootId = String(settings.CLIENT_DOCS_ROOT_FOLDER_ID || '').trim() ||
      (tree.docsRoot ? tree.docsRoot.getId() : '');
    return {
      ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
      project_id: projectId, document: meta, auto_policy: autoPolicy,
      superseded_versions: supersededVersions,
      revoked_versions: revokedVersions,
      revoke_warnings: revokeWarnings,
      placement_warning: placementWarning,
      handover: hoSync ? hoSync.handover : null,
      handover_synced: hoSync ? hoSync.synced : null,
      handover_sync_warning: hoSync ? hoSync.warning : '',
      project_drive_folder_id: project.drive_folder_id || (tree.root ? tree.root.getId() : ''),
      client_docs_root_folder_id: docsRootId,
      client_docs_root_folder_name: CLIENT_DOCS_ROOT_FOLDER_NAME,
      client_docs_root_url: docsRootId ? 'https://drive.google.com/drive/folders/' + docsRootId : '',
      generated_documents: normalizeGeneratedDocuments_(docs)
    };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}
// Verifikasi publik keaslian dokumen: hanya cocok untuk token acak yang
// hash-nya tercatat saat PDF diterbitkan. Nomor dokumen saja tidak cukup,
// jadi dokumen tidak bisa dienumerasi/ditebak. Respons sengaja minim:
// tanpa nominal, nama/kontak klien, rekening, PIN, atau internal proyek.
function handleVerifyDocument_(body) {
  const code = sanitizeSingleLine_((body && (body.code || body.verify || body.token)) || '', 80);
  const cache = CacheService.getScriptCache();
  const nowMs = Date.now();
  const vRec = parseJsonSafe_(cache.get('throttle_verify_doc'), null);
  if (vRec && (nowMs - vRec.window_start_ms) < 60 * 1000 && vRec.count >= VERIFY_DOC_RATE_MAX) {
    return errOut_('RATE_LIMITED', 'Terlalu banyak permintaan verifikasi dokumen. Coba lagi sebentar.');
  }
  let nextV = vRec;
  if (!nextV || (nowMs - nextV.window_start_ms) >= 60 * 1000) {
    nextV = { window_start_ms: nowMs, count: 0 };
  }
  nextV.count += 1;
  cache.put('throttle_verify_doc', JSON.stringify(nextV), 60);

  const settings = getSettingsMap_();
  const about = resolveDocumentAbout_(settings);
  const base = {
    ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
    issuer: 'Agency Hub Portal',
    document_about_id: about.id, document_about_en: about.en
  };
  if (!/^[A-Za-z0-9]{16,80}$/.test(code)) return Object.assign(base, { found: false });
  const targetHash = sha256Hex_(code);
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
  if (!sheet || sheet.getLastRow() <= 1) return Object.assign(base, { found: false });
  const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
  const cfgIdx = colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON);
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const cfg = parseJsonSafe_(asString_(rows[i][cfgIdx]), null);
    const docs = normalizeGeneratedDocuments_(cfg && cfg.generated_documents);
    for (let j = 0; j < docs.length; j++) {
      const d = docs[j];
      if (d.verify_hash && constantTimeEqual_(d.verify_hash, targetHash)) {
        return Object.assign(base, {
          found: true,
          document: {
            doc_no: d.doc_no, kind: d.kind, title: d.title,
            status_label: d.status_label, status_label_en: d.status_label_en,
            issued_at: d.generated_at, version: d.version,
            superseded: Boolean(d.superseded_by), superseded_by: d.superseded_by || 0
          }
        });
      }
    }
  }
  return Object.assign(base, { found: false });
}

function handleAdminMarkDocumentSendPrepared_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  const docId = sanitizeSingleLine_(body.documentId || body.document_id || body.id || '', 64);
  if (!projectId || !docId) return errOut_('VALIDATION', 'Proyek dan dokumen wajib diisi.');
  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    const docs = normalizeGeneratedDocuments_((project.project_config || {}).generated_documents);
    const meta = docs.find(function (d) { return d.id === docId; });
    if (!meta) return errOut_('NOT_FOUND', 'Dokumen tidak ditemukan.');
    meta.send_prepared_at = nowWib_();
    meta.pending_resend = false;
    const writeErr = writeGeneratedDocuments_(project, docs);
    if (writeErr) return writeErr;
    return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
      project_id: projectId, document: meta, generated_documents: normalizeGeneratedDocuments_(docs) };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}

function handleAdminSetDocumentSharing_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  const docId = sanitizeSingleLine_(body.documentId || body.document_id || body.id || '', 64);
  const sharing = String(body.sharing || '').trim();
  if (!projectId || !docId) return errOut_('VALIDATION', 'Proyek dan dokumen wajib diisi.');
  if (['link_view', 'private', 'client_email'].indexOf(sharing) < 0) {
    return errOut_('VALIDATION', 'Mode berbagi dokumen tidak dikenal.');
  }
  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    const docs = normalizeGeneratedDocuments_((project.project_config || {}).generated_documents);
    const meta = docs.find(function (d) { return d.id === docId; });
    if (!meta || !meta.drive_file_id) return errOut_('NOT_FOUND', 'Dokumen tidak ditemukan.');
    let file;
    try { file = DriveApp.getFileById(meta.drive_file_id); }
    catch (err) { return errOut_('NOT_FOUND', 'File dokumen di Drive tidak ditemukan.'); }
    try { meta.sharing = applyDocumentSharing_(file, sharing, project.client_email); }
    catch (err) {
      // File lama bisa hidup di pohon folder development milik akun lain;
      // setSharing di sana ditolak. Pindahkan dulu file ke root Drive
      // pemilik script, terapkan berbagi, lalu tempatkan di folder proyek
      // pada root arsip klien yang baru.
      try {
        const settings = getSettingsMap_();
        const tree = getOrCreateProjectDriveTree_(settings, project);
        const dest = documentFolderForKind_(tree, meta.kind);
        file.moveTo(DriveApp.getRootFolder());
        meta.sharing = applyDocumentSharing_(file, sharing, project.client_email);
        try { file.moveTo(dest); meta.folder_name = GENERATED_DOC_FOLDERS[meta.kind] || meta.folder_name; }
        catch (moveErr) { meta.folder_name = 'Drive studio (belum di folder proyek)'; }
      } catch (err2) {
        return errOut_('VALIDATION', sharingErrorMessage_(err2, driveOwnerDiag_(file, null)));
      }
    }
    meta.drive_url = file.getUrl();
    const writeErr = writeGeneratedDocuments_(project, docs);
    if (writeErr) return writeErr;
    return {
      ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
      project_id: projectId, document: meta,
      generated_documents: normalizeGeneratedDocuments_(docs)
    };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}


/* --- Serah terima dokumen final (r165/r124) ---
   Checklist ditegakkan ulang di server. Folder final hanya dibuat bila
   proposal disetujui, semua invoice terbit lunas, kwitansi/SLA/BAST/
   ringkasan/UAT (bila berlaku) PDF terbarunya aman dibagikan. Isi folder
   adalah SALINAN versi terbaru saja; file sumber + versi lama utuh. */
function evaluateDocumentHandover_(project) {
  const cfg = (project && project.project_config) || {};
  const docs = normalizeGeneratedDocuments_(cfg.generated_documents);
  const invoices = getInvoicesForProject_(project.project_id, true, false)
    .filter(function (x) { return String(x.status || '').toUpperCase() !== 'VOID'; });
  const issued = invoices.filter(function (x) { return String(x.status || '').toUpperCase() !== 'DRAFT'; });
  const paid = issued.filter(function (x) { return String(x.status || '').toUpperCase() === 'PAID'; });
  const unpaid = invoices.filter(function (x) { return String(x.status || '').toUpperCase() !== 'PAID'; });
  const states = getLatestStatesForProject_(project.project_id, null, false);
  const review = project.review_status || {};
  const latestFor = function (kind, invoiceNo) {
    return docs.filter(function (d) {
      return d.kind === kind && (!invoiceNo || d.invoice_no === invoiceNo || d.doc_no === invoiceNo);
    }).sort(function (a, b) { return (b.version || 0) - (a.version || 0); })[0] || null;
  };
  const latestInvoice = issued.slice().sort(function (a, b) {
    return String(b.issue_date || b.created_at || '').localeCompare(String(a.issue_date || a.created_at || ''));
  })[0] || null;
  const latestPaid = paid.slice().sort(function (a, b) {
    return String(b.paid_at || b.issue_date || '').localeCompare(String(a.paid_at || a.issue_date || ''));
  })[0] || null;
  const pageDone = function (page) {
    const rev = String(((review[page] || {}).status) || '').toUpperCase();
    if (rev === 'APPROVED') return true;
    if (rev === 'REVISION_NEEDED') return false;
    const st = states[page] || {};
    return String(st.mode || '').toUpperCase() === 'SUBMIT' &&
      String(st.review_status || '').toUpperCase() !== 'REVISION_NEEDED';
  };
  const chk = cfg.checklists || {};
  const uatApplicable = Boolean((project.active_pages && project.active_pages.uat === true) ||
    (Array.isArray(chk.uat_cases) && chk.uat_cases.length) ||
    (Array.isArray(chk.uat_design) && chk.uat_design.length));
  // Invoice + kwitansi SEMUA termin masuk paket final (cermin
  // ui-utils), bukan hanya termin terakhir.
  const invoiceDefs = issued.length ? issued.map(function (inv) {
    return { kind: 'invoice', invoice_no: inv.invoice_no,
      doc: latestFor('invoice', inv.invoice_no), gate: unpaid.length ? 'unpaid' : '' };
  }) : [{ kind: 'invoice', invoice_no: '', doc: null, gate: 'no_invoice' }];
  const kwitansiDefs = paid.length ? paid.map(function (inv) {
    return { kind: 'kwitansi', invoice_no: inv.invoice_no,
      doc: latestFor('kwitansi', inv.invoice_no), gate: '' };
  }) : [{ kind: 'kwitansi', invoice_no: '', doc: null, gate: 'unpaid' }];
  const defs = [
    { kind: 'proposal', doc: latestFor('proposal', ''),
      gate: isProposalFinalizedOnServer_(project, states.proposal && states.proposal.mode) ? '' : 'not_approved' }].concat(
    invoiceDefs, kwitansiDefs, [
    { kind: 'sla', doc: latestFor('sla', ''), gate: '' },
    { kind: 'bast', doc: latestFor('bast', ''), gate: pageDone('bast') ? '' : 'not_approved' },
    { kind: 'summary', doc: latestFor('summary', ''), gate: '' },
    { kind: 'onesheet', doc: latestFor('onesheet', ''),
      applicable: Boolean(latestFor('onesheet', '') || pageDone('bast') || cfg.document_handover),
      gate: '' },
    { kind: 'uat', doc: latestFor('uat', ''), applicable: uatApplicable,
      gate: !uatApplicable ? '' : (pageDone('uat') ? '' : 'not_approved') }
  ]);
  const items = defs.map(function (def) {
    let status = 'safe';
    if (def.applicable === false) status = 'not_applicable';
    else if (!def.doc) status = 'not_made';
    else if (def.gate) status = def.gate;
    else if (def.doc.pending_resend) status = 'pending_resend';
    else if (!def.doc.drive_file_id || !def.doc.drive_url) status = 'missing_link';
    else if (def.doc.sharing === 'private') status = 'private';
    return { kind: def.kind, status: status,
      safe: status === 'safe' || status === 'not_applicable', document: def.doc || null };
  });
  const documents = items.filter(function (x) { return x.status === 'safe' && x.document; })
    .map(function (x) { return x.document; });
  return { items: items, documents: documents,
    allSafe: items.every(function (x) { return x.safe; }) && documents.length >= 6,
    blockers: items.filter(function (x) { return !x.safe; })
      .map(function (x) { return { kind: x.kind, status: x.status }; }) };
}
function writeDocumentHandover_(project, handover) {
  const ss = getPortalSpreadsheet_();
  const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
  const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
  const cfg = project.project_config || normalizeProjectConfig_('', null);
  cfg.document_handover = normalizeDocumentHandover_(handover);
  const cfgJson = JSON.stringify(cfg);
  const sizeErr = assertCellSizeLimit_(cfgJson, 'document handover');
  if (sizeErr) return errOut_('VALIDATION', sizeErr);
  const now = nowWib_();
  sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(cfgJson);
  sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
  SpreadsheetApp.flush();
  project.project_config = cfg;
  return null;
}
function handoverBlockerText_(blockers) {
  const labels = { proposal: 'Proposal', invoice: 'Invoice', kwitansi: 'Kwitansi', sla: 'SLA',
    bast: 'BAST', summary: 'Ringkasan', onesheet: 'Ringkasan Satu Halaman', uat: 'UAT' };
  const reasons = { not_made: 'PDF belum dibuat', not_approved: 'belum disetujui/terkirim final',
    unpaid: 'belum lunas', no_invoice: 'invoice belum ada', pending_resend: 'versi baru belum dikonfirmasi kirim ulang',
    missing_link: 'link Drive belum ada', private: 'berbagi masih privat' };
  return blockers.map(function (b) {
    return (labels[b.kind] || b.kind) + ' ' + (reasons[b.status] || b.status);
  }).join('; ');
}
function handleAdminPrepareDocumentHandover_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  const sharing = ['link_view', 'client_email'].indexOf(String(body.sharing || '').trim()) >= 0
    ? String(body.sharing).trim() : 'link_view';
  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    if (sharing === 'client_email' && !isValidEmail_(project.client_email)) {
      return errOut_('VALIDATION', 'Email klien belum valid untuk berbagi folder final.');
    }
    const check = evaluateDocumentHandover_(project);
    if (!check.allSafe) {
      return errOut_('HANDOVER_NOT_READY',
        'Serah terima belum aman: ' + handoverBlockerText_(check.blockers) + '.',
        { blockers: check.blockers });
    }
    // Fase 3 kunci keras penuh: serah terima sebelum UAT lolos dan
    // sebelum semua ditandatangani haram diterobos; tanggal akhir
    // garansi/domain/hosting wajib tercatat di checklist serah terima.
    {
      const gatesHo = evaluateStageGatesForProject_(project);
      const missingHo = [];
      if (gatesHo.handover.uat_applicable && !gatesHo.handover.uat_pass) {
        missingHo.push({ code: 'uat_pass',
          label_id: 'UAT lolos (semua kasus PASS, disetujui klien)',
          stage_title: 'Serah Terima', gate_type: 'hard_full' });
      }
      gatesHo.handover.signed_missing.forEach(function (code) {
        missingHo.push({ code: code,
          label_id: (STAGE_CHECK_LABELS_[code] || [code])[0],
          stage_title: 'Serah Terima', gate_type: 'hard_full' });
      });
      if (gatesHo.handover.applicable) {
        gatesHo.renewal.missing.forEach(function (k) {
          missingHo.push({ code: 'renewal_' + k,
            label_id: (STAGE_CHECK_LABELS_['renewal_' + k] || [k])[0],
            stage_title: 'Serah Terima', gate_type: 'hard_full' });
        });
      }
      if (missingHo.length) return stageGateLockError_(missingHo, 'hard_full');
    }
    const existing = normalizeDocumentHandover_((project.project_config || {}).document_handover);
    const sameDocs = existing && existing.sharing === sharing &&
      existing.documents.length === check.documents.length &&
      existing.documents.every(function (d, i) {
        return d.document_id === check.documents[i].id &&
          d.version === check.documents[i].version;
      });
    if (sameDocs) {
      return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
        project_id: projectId, handover: existing, already_prepared: true };
    }
    const settings = getSettingsMap_();
    const tree = getOrCreateProjectDriveTree_(settings, project);
    const packageVersion = existing ? (existing.package_version + 1) : 1;
    const folderName = '06_Serah_Terima_Final' + (packageVersion > 1 ? '_v' + packageVersion : '');
    let folder = null;
    try {
      folder = tree.root.createFolder(folderName);
      applyDocumentSharing_(folder, sharing, project.client_email);
      const copied = check.documents.map(function (meta, idx) {
        const src = DriveApp.getFileById(meta.drive_file_id);
        const cleanName = String(idx + 1).padStart(2, '0') + '-' +
          String(meta.file_name || (meta.kind + '.pdf')).replace(/[\\/:*?"<>|]+/g, '-');
        const copy = src.makeCopy(cleanName, folder);
        applyDocumentSharing_(copy, sharing, project.client_email);
        return {
          kind: meta.kind, document_id: meta.id, doc_no: meta.doc_no, title: meta.title,
          file_name: cleanName, version: meta.version, invoice_no: meta.invoice_no,
          drive_file_id: meta.drive_file_id, drive_url: meta.drive_url,
          copied_file_id: copy.getId(), copied_url: copy.getUrl()
        };
      });
      const now = nowWib_();
      const history = existing ? existing.history.slice() : [];
      history.push({ at: now, event: existing ? 'package_replaced' : 'prepared',
        actor: 'Sigit', note: folderName + ' · ' + copied.length + ' dokumen versi terbaru' });
      const handover = {
        id: 'HND-' + generateRandomHex_(5).toUpperCase(),
        package_version: packageVersion, status: 'prepared', sharing: sharing,
        folder_id: folder.getId(), folder_name: folderName,
        folder_url: 'https://drive.google.com/drive/folders/' + folder.getId(),
        documents: copied, prepared_at: now, prepared_by: 'Sigit',
        send_prepared_at: '', received_at: '', received_by_name: '',
        history: history.slice(-30)
      };
      const writeErr = writeDocumentHandover_(project, handover);
      if (writeErr) {
        try { folder.setTrashed(true); } catch (e) {}
        return writeErr;
      }
      return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
        project_id: projectId, handover: normalizeDocumentHandover_(handover),
        checklist: check.items.map(function (x) { return { kind: x.kind, status: x.status, safe: x.safe }; }) };
    } catch (err) {
      if (folder) { try { folder.setTrashed(true); } catch (e) {} }
      return errOut_('VALIDATION', 'Gagal menyiapkan folder serah terima final: ' +
        sharingErrorMessage_(err, folder ? driveOwnerDiag_(folder, tree.root) : ''));
    }
  });
  if (res && res.ok && !res.already_prepared) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}
function handleAdminMarkHandoverSendPrepared_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');
  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek tidak ditemukan.');
    const handover = normalizeDocumentHandover_((project.project_config || {}).document_handover);
    if (!handover) return errOut_('NOT_FOUND', 'Paket serah terima final belum disiapkan.');
    // Fase 3 kunci keras penuh: kirim dokumen final sebelum semua
    // ditandatangani (atau paket basi) haram diterobos, tanpa alasan.
    {
      const gatesSend = evaluateStageGatesForProject_(project);
      const missingSend = [];
      if (gatesSend.handover.uat_applicable && !gatesSend.handover.uat_pass) {
        missingSend.push({ code: 'uat_pass',
          label_id: 'UAT lolos (semua kasus PASS, disetujui klien)',
          stage_title: 'Serah Terima', gate_type: 'hard_full' });
      }
      gatesSend.handover.signed_missing.forEach(function (code) {
        missingSend.push({ code: code,
          label_id: (STAGE_CHECK_LABELS_[code] || [code])[0],
          stage_title: 'Serah Terima', gate_type: 'hard_full' });
      });
      if (!gatesSend.handover.package_fresh) {
        missingSend.push({ code: 'final_package',
          label_id: 'Folder final lengkap & versi terbaru (tidak basi)',
          stage_title: 'Serah Terima', gate_type: 'hard_full' });
      }
      if (missingSend.length) return stageGateLockError_(missingSend, 'hard_full');
    }
    if (handover.status !== 'received') {
      handover.status = 'send_prepared';
      handover.send_prepared_at = nowWib_();
      handover.history.push({ at: handover.send_prepared_at, event: 'send_prepared',
        actor: 'Sigit', note: 'Pesan WhatsApp folder final + portal disiapkan' });
      handover.history = handover.history.slice(-30);
      const writeErr = writeDocumentHandover_(project, handover);
      if (writeErr) return writeErr;
    }
    return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
      project_id: projectId, handover: handover };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(projectId);
  return res;
}
function handleConfirmDocumentHandoverReceipt_(body) {
  const sess = verifyClientToken_(body && body.clientToken);
  if (!sess) {
    return errOut_('AUTH_EXPIRED', 'Sesi portal klien telah berakhir. Masukkan PIN proyek ulang.', { authExpired: true });
  }
  const res = withScriptLock_(function () {
    const project = findProjectByAccessToken_(sess.access_token);
    if (!project || !project.is_portal_active) {
      return errOut_('PORTAL_DISABLED', 'Portal proyek tidak ditemukan atau sedang dinonaktifkan.');
    }
    if (!validateClientPinVersion_(sess, project)) {
      return errOut_('AUTH_EXPIRED', 'PIN portal telah diperbarui. Silakan masuk ulang menggunakan PIN baru.', { authExpired: true });
    }
    const handover = normalizeDocumentHandover_((project.project_config || {}).document_handover);
    if (!handover) return errOut_('NOT_FOUND', 'Paket serah terima final belum disiapkan studio.');
    const alreadyReceived = handover.status === 'received';
    if (!alreadyReceived) {
      const name = sanitizeSingleLine_((body && (body.receivedByName || body.received_by_name)) ||
        project.client_name || 'Klien', 120);
      handover.status = 'received';
      handover.received_at = nowWib_();
      handover.received_by_name = name;
      handover.history.push({ at: handover.received_at, event: 'received',
        actor: name, note: 'Klien mengonfirmasi menerima folder dokumen final' });
      handover.history = handover.history.slice(-30);
      const writeErr = writeDocumentHandover_(project, handover);
      if (writeErr) return writeErr;
    }
    return { ok: true, backend_version: BACKEND_VERSION, backend_rev: BACKEND_REVISION,
      project_id: project.project_id, handover: handover, already_received: alreadyReceived };
  });
  if (res && res.ok) res.sync_version = bumpSyncVersion_(res.project_id);
  return res;
}

function handleAdminSetProjectArchived_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || '');
  const archived = Boolean(body.archived);
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');

  const res = withScriptLock_(function () {
    const project = findProjectRow_(projectId);
    if (!project) return errOut_('NOT_FOUND', 'Proyek ' + projectId + ' tidak ditemukan.');
    const ss = getPortalSpreadsheet_();
    const sheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
    const col = getHeaderColMap_(sheet, HEADERS_PROJECTS);
    const now = nowWib_();
    const cfg = project.project_config || normalizeProjectConfig_('', null);
    cfg.is_archived = archived;
    cfg.archived_at = archived ? now : '';
    sheet.getRange(project.rowIndex, colIdx_(col, 'project_config_json', COL_AH_PROJECTS.PROJECT_CONFIG_JSON) + 1).setValue(JSON.stringify(cfg));
    sheet.getRange(project.rowIndex, colIdx_(col, 'updated_at', COL_AH_PROJECTS.UPDATED_AT) + 1).setValue(now);
    SpreadsheetApp.flush();
    return { ok: true, backend_version: BACKEND_VERSION, project_id: projectId, is_archived: archived, archived_at: cfg.archived_at };
  });
  if (res && res.ok) {
    res.sync_version = bumpSyncVersion_(projectId);
  }
  return res;
}

function deleteRowsMatchingProjectId_(sheet, pidIdx, projectId) {
  if (!sheet || sheet.getLastRow() <= 1) return 0;
  const rows = sheet.getDataRange().getValues();
  let deleted = 0;
  for (let i = rows.length - 1; i >= 1; i--) {
    if (normalizeProjectId_(asString_(rows[i][pidIdx])) === projectId) {
      sheet.deleteRow(i + 1);
      deleted++;
    }
  }
  return deleted;
}

function handleAdminDeleteProject_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  const projectId = normalizeProjectId_(body.projectId || body.project_id || '');
  if (!projectId) return errOut_('VALIDATION', 'Kode proyek wajib diisi.');

  const res = withScriptLock_(function () {
    const existing = findProjectRow_(projectId);
    if (!existing) return errOut_('NOT_FOUND', 'Proyek ' + projectId + ' tidak ditemukan.');

    const docDriveFileIds = normalizeGeneratedDocuments_(existing.project_config && existing.project_config.generated_documents)
      .map(function (d) { return d.drive_file_id; })
      .filter(Boolean);

    const ss = getPortalSpreadsheet_();
    const prjSheet = ss.getSheetByName(PORTAL_SHEETS.PROJECTS);
    prjSheet.deleteRow(existing.rowIndex);

    const subSheet = ss.getSheetByName(PORTAL_SHEETS.SUBMISSIONS);
    if (subSheet) {
      const subCol = getHeaderColMap_(subSheet, HEADERS_SUBMISSIONS);
      deleteRowsMatchingProjectId_(subSheet, colIdx_(subCol, 'project_id', COL_AH_SUBMISSIONS.PROJECT_ID), projectId);
    }

    const latestSheet = ss.getSheetByName(PORTAL_SHEETS.LATEST_STATE);
    if (latestSheet) {
      const latestCol = getHeaderColMap_(latestSheet, HEADERS_LATEST);
      deleteRowsMatchingProjectId_(latestSheet, colIdx_(latestCol, 'project_id', COL_AH_LATEST.PROJECT_ID), projectId);
    }

    const assetSheet = ss.getSheetByName(PORTAL_SHEETS.CLIENT_ASSETS);
    if (assetSheet) {
      const assetCol = getHeaderColMap_(assetSheet, HEADERS_ASSETS);
      deleteRowsMatchingProjectId_(assetSheet, colIdx_(assetCol, 'project_id', COL_AH_ASSETS.PROJECT_ID), projectId);
    }

    const invSheet = ss.getSheetByName(PORTAL_SHEETS.INVOICES);
    if (invSheet) {
      const invCol = getHeaderColMap_(invSheet, HEADERS_INVOICES);
      deleteRowsMatchingProjectId_(invSheet, colIdx_(invCol, 'project_id', COL_AH_INVOICES.PROJECT_ID), projectId);
    }

    const leadsSheet = ss.getSheetByName(PORTAL_SHEETS.LEADS);
    if (leadsSheet && leadsSheet.getLastRow() > 1) {
      const leadCol = getHeaderColMap_(leadsSheet, HEADERS_LEADS);
      const convColIdx = colIdx_(leadCol, 'converted_project_id', COL_AH_LEADS.CONVERTED_PROJECT_ID);
      const stColIdx = colIdx_(leadCol, 'status', COL_AH_LEADS.STATUS);
      const leadRows = leadsSheet.getDataRange().getValues();
      for (let i = 1; i < leadRows.length; i++) {
        if (normalizeProjectId_(asString_(leadRows[i][convColIdx])) === projectId) {
          leadsSheet.getRange(i + 1, convColIdx + 1).setValue('');
          if (asString_(leadRows[i][stColIdx]) === 'CONVERTED') {
            leadsSheet.getRange(i + 1, stColIdx + 1).setValue('FOLLOW_UP');
          }
        }
      }
    }

    SpreadsheetApp.flush();
    return { ok: true, backend_version: BACKEND_VERSION, deleted_project_id: projectId, docDriveFileIds: docDriveFileIds };
  });

  if (res && res.ok) {
    const docIds = Array.isArray(res.docDriveFileIds) ? res.docDriveFileIds : [];
    delete res.docDriveFileIds;
    for (let i = 0; i < docIds.length; i++) {
      try {
        const f = DriveApp.getFileById(docIds[i]);
        revokeExplicitDriveViewers_(f, '');
        f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
        f.setTrashed(true);
      } catch (e) {}
    }
    res.sync_version = bumpSyncVersion_(projectId);
  }
  return res;
}

function runOverdueInvoiceSweep_(sendDigest) {
  const todayIso = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  const now = nowWib_();
  const res = withScriptLock_(function () {
    const ss = getPortalSpreadsheet_();
    const sheet = ss.getSheetByName(PORTAL_SHEETS.INVOICES);
    if (!sheet || sheet.getLastRow() <= 1) return { updated: [] };
    const col = getHeaderColMap_(sheet, HEADERS_INVOICES);
    const stCol = colIdx_(col, 'status', COL_AH_INVOICES.STATUS) + 1;
    const updCol = colIdx_(col, 'updated_at', COL_AH_INVOICES.UPDATED_AT) + 1;
    const rows = sheet.getDataRange().getValues();
    const updated = [];
    for (let i = 1; i < rows.length; i++) {
      const inv = mapInvoiceRow_(rows[i], col);
      const dueStr = String(inv.due_date || '').trim().slice(0, 10);
      if (inv.invoice_no && inv.status === 'UNPAID' && /^\d{4}-\d{2}-\d{2}$/.test(dueStr) && dueStr < todayIso) {
        sheet.getRange(i + 1, stCol).setValue('OVERDUE');
        sheet.getRange(i + 1, updCol).setValue(now);
        updated.push({ invoice_no: inv.invoice_no, project_id: inv.project_id, title: inv.title, due_date: dueStr, grand_total: inv.grand_total });
      }
    }
    if (updated.length) SpreadsheetApp.flush();
    return { updated: updated };
  });

  const updated = (res && res.updated) ? res.updated : [];
  let syncVer = getSyncVersion_('');
  if (updated.length) {
    const seen = {};
    updated.forEach(function (u) {
      if (!seen[u.project_id]) {
        seen[u.project_id] = true;
        syncVer = bumpSyncVersion_(u.project_id);
      }
    });
    if (sendDigest) {
      try {
        const settings = getSettingsMap_();
        const agencyName = sanitizeAgencyName_(settings.AGENCY_NAME);
        const lines = updated.map(function (u) {
          return '- ' + u.invoice_no + ' (' + u.project_id + '): ' + u.title + ' | Jatuh tempo ' + u.due_date;
        });
        const subject = '[' + agencyName + '] Pengingat ' + updated.length + ' Invoice Lewat Jatuh Tempo';
        const bodyTxt = 'Daftar tagihan yang melewati tanggal jatuh tempo (' + todayIso + '):\n\n' + lines.join('\n');
        if (asBool_(settings.EMAIL_ENABLED, true)) {
          const target = resolveAdminEmail_(settings);
          if (target) MailApp.sendEmail({ to: target, subject: subject, body: bodyTxt });
        }
        if (asBool_(settings.TELEGRAM_ENABLED, false)) {
          sendTelegramText_(settings, subject + '\n\n' + lines.join('\n'));
        }
      } catch (e) {
        try { Logger.log('Overdue invoice digest notification error: ' + e.message); } catch (_) {}
      }
    }
  }
  return { ok: true, backend_version: BACKEND_VERSION, today: todayIso, updated_count: updated.length, overdue_invoices: updated, sync_version: syncVer };
}

function handleAdminCheckOverdueInvoices_(body) {
  if (!verifyAdminToken_(body.adminToken)) {
    return errOut_('AUTH_EXPIRED', 'Sesi pengembang telah berakhir. Silakan masuk ulang.', { authExpired: true });
  }
  return runOverdueInvoiceSweep_(Boolean(body.notify));
}

function checkOverdueInvoicesDaily_() {
  return runOverdueInvoiceSweep_(true);
}

function setupOverdueInvoiceTrigger_() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (tr) {
    if (tr.getHandlerFunction() === 'checkOverdueInvoicesDaily_') {
      ScriptApp.deleteTrigger(tr);
    }
  });
  ScriptApp.newTrigger('checkOverdueInvoicesDaily_').timeBased().everyDays(1).atHour(8).inTimezone('Asia/Jakarta').create();
  return 'Trigger harian checkOverdueInvoicesDaily_ aktif setiap pukul 08:00 WIB.';
}

/* HTTP Entrypoints */

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const action = String(params.action || 'ping').trim();
  try {
    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        service: 'Agency Hub Portal Backend',
        backend_version: BACKEND_VERSION,
        backend_rev: BACKEND_REVISION,
        time: nowWib_()
      });
    }
    return jsonOut_(errOut_('VALIDATION', 'Gunakan metode POST untuk endpoint: ' + action));
  } catch (err) {
    Logger.log('doGet error: ' + err.message);
    return jsonOut_(errOut_('INTERNAL', 'Terjadi kesalahan internal server.'));
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? String(e.postData.contents) : '{}';
    if (raw.length > MAX_POST_RAW_CHARS) {
      return jsonOut_(errOut_('VALIDATION', 'Ukuran permintaan melebihi batas maksimum server.'));
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch (parseErr) {
      return jsonOut_(errOut_('VALIDATION', 'Format JSON permintaan tidak valid.'));
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonOut_(errOut_('VALIDATION', 'Payload permintaan harus berupa objek JSON.'));
    }

    const action = String(body.action || '').trim();
    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        service: 'Agency Hub Portal Backend',
        backend_version: BACKEND_VERSION,
        backend_rev: BACKEND_REVISION,
        time: nowWib_()
      });
    }

    if (action === 'getAuthStatus') return jsonOut_(handleGetAuthStatus_());
    if (action === 'adminSetupPassword') return jsonOut_(handleAdminSetupPassword_(body));
    if (action === 'adminLogin') return jsonOut_(handleAdminLogin_(body));
    if (action === 'adminLogout') return jsonOut_(handleAdminLogout_(body));
    if (action === 'adminChangePassword') return jsonOut_(handleAdminChangePassword_(body));

    if (action === 'verifyRequestPasscode') return jsonOut_(handleVerifyRequestPasscode_(body));
    if (action === 'getRequestConfig') return jsonOut_(handleGetRequestConfig_(body));
    if (action === 'uploadRequestAttachment') return jsonOut_(handleUploadRequestAttachment_(body));
    if (action === 'updateRequestAttachment') return jsonOut_(handleUpdateRequestAttachment_(body));
    if (action === 'deleteRequestAttachment') return jsonOut_(handleDeleteRequestAttachment_(body));
    if (action === 'submitProjectRequest') return jsonOut_(handleSubmitProjectRequest_(body));

    if (action === 'getPortalMeta') return jsonOut_(handleGetPortalMeta_(body));
    if (action === 'verifyClientPin') return jsonOut_(handleVerifyClientPin_(body));
    if (action === 'verifyMagicLink') return jsonOut_(handleVerifyMagicLink_(body));
    if (action === 'getPortalState') return jsonOut_(handleGetPortalState_(body));
    if (action === 'getPortalSyncStatus') return jsonOut_(handleGetPortalSyncStatus_(body));
    if (action === 'saveSubmission') return jsonOut_(handleSaveSubmission_(body));
    if (action === 'clientRequestChange') return jsonOut_(handleClientRequestChange_(body));
    if (action === 'clientCancelChangeRequest') return jsonOut_(handleClientCancelChangeRequest_(body));
    if (action === 'deleteClientDraft') return jsonOut_(handleDeleteClientDraft_(body));
    if (action === 'uploadClientAsset') return jsonOut_(handleUploadClientAsset_(body));
    if (action === 'updateClientAsset') return jsonOut_(handleUpdateClientAsset_(body));
    if (action === 'deleteClientAsset') return jsonOut_(handleDeleteClientAsset_(body));
    if (action === 'submitInvoicePayment') return jsonOut_(handleSubmitInvoicePayment_(body));
    if (action === 'deleteInvoicePaymentProof') return jsonOut_(handleDeleteInvoicePaymentProof_(body));
    if (action === 'confirmClientPriceAgreement') return jsonOut_(handleConfirmClientPriceAgreement_(body));
    if (action === 'addSharedDeliverable') return jsonOut_(handleAddSharedDeliverable_(body));
    if (action === 'deleteSharedDeliverable') return jsonOut_(handleDeleteSharedDeliverable_(body));

    if (action === 'adminGetOverview') return jsonOut_(handleAdminOverview_(body));
    if (action === 'adminGetSyncStatus') return jsonOut_(handleAdminGetSyncStatus_(body));
    if (action === 'adminPreviewPortal') return jsonOut_(handleAdminPreviewPortal_(body));
    if (action === 'adminResetClientPin') return jsonOut_(handleAdminResetClientPin_(body));
    if (action === 'adminGenerateMagicLink') return jsonOut_(handleAdminGenerateMagicLink_(body));
    if (action === 'adminRevokeMagicLink') return jsonOut_(handleAdminRevokeMagicLink_(body));
    if (action === 'adminRestoreMagicLink') return jsonOut_(handleAdminRestoreMagicLink_(body));
    if (action === 'verifyDocument') return jsonOut_(handleVerifyDocument_(body));
    if (action === 'adminGenerateDocumentPdf') return jsonOut_(handleAdminGenerateDocumentPdf_(body));
    if (action === 'adminRegisterAttachment') return jsonOut_(handleAdminRegisterAttachment_(body));
    if (action === 'adminMarkDocumentSendPrepared') return jsonOut_(handleAdminMarkDocumentSendPrepared_(body));
    if (action === 'adminSetDocumentSharing') return jsonOut_(handleAdminSetDocumentSharing_(body));
    if (action === 'adminPrepareDocumentHandover') return jsonOut_(handleAdminPrepareDocumentHandover_(body));
    if (action === 'adminMarkHandoverSendPrepared') return jsonOut_(handleAdminMarkHandoverSendPrepared_(body));
    if (action === 'confirmDocumentHandoverReceipt') return jsonOut_(handleConfirmDocumentHandoverReceipt_(body));
    if (action === 'adminCreateInvite') return jsonOut_(handleAdminCreateInvite_(body));
    if (action === 'adminUpdateInvite') return jsonOut_(handleAdminUpdateInvite_(body));
    if (action === 'adminDeleteInvite') return jsonOut_(handleAdminDeleteInvite_(body));
    if (action === 'adminUpdateLeadStatus') return jsonOut_(handleAdminUpdateLeadStatus_(body));
    if (action === 'adminUpdateLead') return jsonOut_(handleAdminUpdateLead_(body));
    if (action === 'adminDeleteLead') return jsonOut_(handleAdminDeleteLead_(body));
    if (action === 'adminConvertLeadToProject') return jsonOut_(handleAdminConvertLeadToProject_(body));
    if (action === 'adminSaveProject') return jsonOut_(handleAdminSaveProject_(body));
    if (action === 'adminDeleteProject') return jsonOut_(handleAdminDeleteProject_(body));
    if (action === 'adminAddProjectNote') return jsonOut_(handleAdminAddProjectNote_(body));
    if (action === 'adminAddDecisionLog') return jsonOut_(handleAdminAddDecisionLog_(body));
    if (action === 'adminUpdateDecisionLog') return jsonOut_(handleAdminUpdateDecisionLog_(body));
    if (action === 'adminRecordDevViewEvent') return jsonOut_(handleAdminRecordDevViewEvent_(body));
    if (action === 'adminSetWarrantyEndDate') return jsonOut_(handleAdminSetWarrantyEndDate_(body));
    if (action === 'adminAdvanceStage') return jsonOut_(handleAdminAdvanceStage_(body));
    if (action === 'adminEvaluateStageGates') return jsonOut_(handleAdminEvaluateStageGates_(body));
    if (action === 'adminSetRenewalDates') return jsonOut_(handleAdminSetRenewalDates_(body));
    if (action === 'adminGetNotifications') return jsonOut_(handleAdminGetNotifications_(body));
    if (action === 'adminAckNotification') return jsonOut_(handleAdminAckNotification_(body));
    if (action === 'adminInstallNotificationTriggers') return jsonOut_(handleAdminInstallNotificationTriggers_(body));
    if (action === 'adminSendDeveloperSummaryEmail') return jsonOut_(handleAdminSendDeveloperSummaryEmail_(body));
    if (action === 'adminSetHolidayMode') return jsonOut_(handleAdminSetHolidayMode_(body));
    if (action === 'adminSetProjectLanguage') return jsonOut_(handleAdminSetProjectLanguage_(body));
    if (action === 'adminAckRenewal') return jsonOut_(handleAdminAckRenewal_(body));
    if (action === 'adminUpdateProjectNote') return jsonOut_(handleAdminUpdateProjectNote_(body));
    if (action === 'adminDeleteProjectNote') return jsonOut_(handleAdminDeleteProjectNote_(body));
    if (action === 'adminSetProjectArchived') return jsonOut_(handleAdminSetProjectArchived_(body));
    if (action === 'adminCheckOverdueInvoices') return jsonOut_(handleAdminCheckOverdueInvoices_(body));
    if (action === 'adminSaveMilestones') return jsonOut_(handleAdminSaveMilestones_(body));
    if (action === 'adminSaveBlueprint') return jsonOut_(handleAdminSaveBlueprint_(body));
    if (action === 'adminDeleteBlueprint') return jsonOut_(handleAdminDeleteBlueprint_(body));
    if (action === 'adminSaveInvoice') return jsonOut_(handleAdminSaveInvoice_(body));
    if (action === 'adminDeleteInvoice') return jsonOut_(handleAdminDeleteInvoice_(body));
    if (action === 'adminGetSubmissionDetail') return jsonOut_(handleAdminGetSubmissionDetail_(body));
    if (action === 'adminDeleteSubmission') return jsonOut_(handleAdminDeleteSubmission_(body));
    if (action === 'adminSetPageReview') return jsonOut_(handleAdminSetPageReview_(body));
    if (action === 'adminSaveSettings') return jsonOut_(handleAdminSaveSettings_(body));
    if (action === 'adminTestNotification') return jsonOut_(handleAdminTestNotification_(body));

    return jsonOut_(errOut_('VALIDATION', 'Aksi POST tidak dikenal: ' + action));
  } catch (err) {
    Logger.log('doPost error: ' + (err && err.stack ? err.stack : err.message));
    return jsonOut_(errOut_('INTERNAL', 'Terjadi kesalahan internal server.'));
  }
}
