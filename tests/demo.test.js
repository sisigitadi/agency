/**
 * Uji demo publik (?demo=1): alur kerja, isolasi jaringan, dan wiring loader.
 * Jalankan: node tests/demo.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const Demo = require(path.join(ROOT, 'assets/js/demo.js'));

let passed = 0;
const pending = [];
function test(name, fn) {
  const result = fn();
  if (result && typeof result.then === 'function') {
    pending.push(result.then(() => { passed += 1; console.log('ok - ' + name); }));
  } else {
    passed += 1;
    console.log('ok - ' + name);
  }
}

// ---------- Alur kerja lengkap ----------
test('alur lengkap permintaan -> serah terima -> selesai', () => {
  let s = Demo.seedState();
  assert.strictEqual(s.stage, 'request');
  assert.strictEqual(Demo.nextStep(s).role, 'calon');

  s = Demo.applyAction(s, 'submitRequest', {
    nama: 'Rani Contoh', usaha: 'Kopi Senja (usaha contoh fiktif)',
    layanan: 'Pembuatan Website', kebutuhan: 'Website profil kedai.',
    anggaran: 'Rp3–5 juta', target: '4 minggu'
  }, '2026-12-17T01:00:00Z');
  assert.strictEqual(s.stage, 'proposal');
  assert.strictEqual(Demo.nextStep(s).role, 'pengembang');

  s = Demo.applyAction(s, 'sendProposal', {
    lingkup: 'Website profil 5 halaman.', total: 4000000,
    durasi: '3 minggu', catatan: 'Contoh fiktif.'
  }, '2026-12-17T01:05:00Z');
  assert.strictEqual(s.stage, 'persetujuan');
  const dp = Demo.invoiceByKind(s, 'dp');
  const pl = Demo.invoiceByKind(s, 'pelunasan');
  assert.strictEqual(dp.amount, 2000000);
  assert.strictEqual(pl.amount, 2000000);
  assert.strictEqual(dp.status, 'unpaid');
  assert.strictEqual(pl.status, 'pending');
  assert.strictEqual(Demo.nextStep(s).role, 'klien');

  s = Demo.applyAction(s, 'approveProposal', {}, '2026-12-17T01:10:00Z');
  assert.strictEqual(s.stage, 'data');

  // Data tidak bisa dikirim sebelum DP lunas.
  assert.throws(() => Demo.applyAction(s, 'submitData', { profil: 'Kedai kopi.' }), /DP/);

  s = Demo.applyAction(s, 'payDp', {}, '2026-12-17T01:12:00Z');
  assert.strictEqual(Demo.invoiceByKind(s, 'dp').status, 'paid');

  s = Demo.applyAction(s, 'submitData', {
    profil: 'Kedai kopi rumahan.', logo: true, teks: true, foto: false, catatan: ''
  }, '2026-12-17T01:15:00Z');
  assert.strictEqual(s.stage, 'pengerjaan');

  // Serah terima tidak bisa sebelum semua milestone selesai.
  assert.throws(() => Demo.applyAction(s, 'sendHandover', {}), /tahap pengerjaan/);

  for (const m of s.milestones) {
    s = Demo.applyAction(s, 'toggleMilestone', { id: m.id, done: true }, '2026-12-17T02:00:00Z');
  }
  s = Demo.applyAction(s, 'sendHandover', {}, '2026-12-17T03:00:00Z');
  assert.strictEqual(s.stage, 'serah_terima');
  assert.strictEqual(Demo.invoiceByKind(s, 'pelunasan').status, 'unpaid');

  // Serah terima tidak bisa disetujui sebelum pelunasan lunas.
  assert.throws(() => Demo.applyAction(s, 'acceptHandover', {}), /[Pp]elunasan/);

  s = Demo.applyAction(s, 'payPelunasan', {}, '2026-12-17T03:05:00Z');
  s = Demo.applyAction(s, 'acceptHandover', {}, '2026-12-17T03:10:00Z');
  assert.strictEqual(s.stage, 'selesai');
  assert.ok(s.log.length >= 10, 'catatan perjalanan terisi');
});

test('aksi di luar tahap ditolak dan state asal tidak berubah (pure)', () => {
  const s = Demo.seedState();
  const before = JSON.stringify(s);
  assert.throws(() => Demo.applyAction(s, 'approveProposal', {}), /belum bisa/);
  assert.throws(() => Demo.applyAction(s, 'payDp', {}), /belum bisa/);
  assert.throws(() => Demo.applyAction(s, 'submitRequest', { nama: '', usaha: '', layanan: '', kebutuhan: '' }), /wajib/);
  assert.strictEqual(JSON.stringify(s), before);
});

test('seed fiktif dan tanpa data asli', () => {
  const seed = JSON.stringify(Demo.seedState());
  assert.ok(/fiktif/i.test(seed), 'seed ditandai fiktif');
  assert.ok(!/croosfaith/i.test(seed), 'tanpa data klien asli');
  assert.ok(!/628\d{8,}/.test(seed), 'tanpa nomor WhatsApp asli');
  assert.ok(!/@(gmail|sigitadi)/i.test(seed), 'tanpa email asli');
});

// ---------- Isolasi sumber demo.js ----------
test('demo.js tanpa jaringan, backend, token, atau kunci penyimpanan asli', () => {
  const src = read('assets/js/demo.js');
  for (const banned of [
    'script.google.com', 'fetch(', 'XMLHttpRequest', 'sendBeacon',
    'WebSocket', 'EventSource', 'agency_hub_admin_token', 'agency_hub_client_token',
    'agency_hub_intake_token', 'agency_hub_mock_db', 'agency_hub_gas_url',
    'sessionStorage', 'DEFAULT_PORTAL_API_URL', 'apiCall', 'wa.me', 'mailto:'
  ]) {
    assert.ok(!src.includes(banned), 'demo.js tidak boleh memuat: ' + banned);
  }
  const keys = [...src.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(\s*(STORAGE_KEY|'[^']*'|"[^"]*")/g)].map((m) => m[1]);
  assert.ok(keys.length >= 2, 'demo memakai localStorage');
  keys.forEach((k) => assert.strictEqual(k.trim(), 'STORAGE_KEY', 'hanya kunci demo: ' + k));
  assert.strictEqual(Demo.STORAGE_KEY, 'agency_hub_demo_v1');
});

test('demo.css menyembunyikan portal asli hanya pada html.demo-mode', () => {
  const css = read('assets/demo.css');
  assert.ok(css.includes('html.demo-mode body > *:not(#demo-root)'), 'portal asli disembunyikan di demo');
  assert.ok(css.includes('@media (max-width: 639px)'), 'aturan mobile ada');
  assert.ok(css.includes('prefers-reduced-motion'), 'reduced motion dihormati');
  assert.ok(css.includes(':focus-visible'), 'fokus papan ketik terlihat');
});

// ---------- Gerbang + loader di index.html (simulasi VM) ----------
function extractInlineScript(html, id) {
  const match = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'));
  assert.ok(match, 'script #' + id + ' ada');
  return match[1];
}

function runGateAndLoader(search) {
  const html = read('index.html');
  const gate = extractInlineScript(html, 'agency-demo-gate');
  const loader = extractInlineScript(html, 'agency-script-loader');

  const appendedHead = [];
  const appendedBody = [];
  const storageTouched = [];
  class FakeXHR { open() {} send() { throw new Error('XHR asli terpanggil'); } }
  const sandbox = {
    console,
    URLSearchParams,
    Promise,
    document: {
      title: '',
      documentElement: {
        classList: { add: (c) => appendedHead.push('class:' + c) },
        setAttribute: () => {},
        removeAttribute: () => {}
      },
      head: { appendChild: (el) => appendedHead.push(el) },
      body: { appendChild: (el) => appendedBody.push(el) },
      createElement: () => ({}),
      getElementById: () => null
    },
    localStorage: {
      getItem: (k) => { storageTouched.push('get:' + k); return null; },
      setItem: (k) => storageTouched.push('set:' + k),
      removeItem: (k) => storageTouched.push('remove:' + k)
    },
    navigator: { sendBeacon: () => { throw new Error('beacon asli terpanggil'); } },
    fetch: () => { throw new Error('fetch asli terpanggil'); },
    XMLHttpRequest: FakeXHR,
    WebSocket: class { constructor() { throw new Error('WebSocket asli terpanggil'); } },
    EventSource: class { constructor() { throw new Error('EventSource asli terpanggil'); } }
  };
  sandbox.window = sandbox;
  sandbox.window.location = { search };
  vm.createContext(sandbox);
  vm.runInContext(gate, sandbox);
  vm.runInContext(loader, sandbox);
  return { sandbox, appendedHead, appendedBody, storageTouched };
}

test('?demo=1: hanya demo.js dimuat, tanpa manifest/preconnect backend', async () => {
  const { sandbox, appendedHead, appendedBody, storageTouched } = runGateAndLoader('?demo=1');
  assert.strictEqual(sandbox.__AGENCY_DEMO__, true);
  const srcs = appendedBody.map((el) => el.src);
  assert.deepStrictEqual(srcs.length, 1);
  assert.ok(srcs[0].startsWith('assets/js/demo.js?v='), 'hanya demo.js: ' + srcs[0]);
  assert.ok(!appendedHead.some((el) => el && el.href && String(el.href).includes('script.google.com')),
    'tanpa preconnect backend');
  assert.ok(!appendedHead.some((el) => el && el.rel === 'manifest'), 'tanpa manifest');
  assert.deepStrictEqual(storageTouched, [], 'gerbang demo tidak menyentuh localStorage portal asli');
});

test('?demo=1: fetch/XHR/beacon/WebSocket/EventSource diblokir dan tercatat', async () => {
  const { sandbox } = runGateAndLoader('?demo=1');
  await assert.rejects(() => sandbox.fetch('https://script.google.com/macros/s/x/exec'), /terisolasi/);
  const xhr = new sandbox.XMLHttpRequest();
  xhr.open('POST', 'https://script.google.com/macros/s/x/exec');
  assert.throws(() => xhr.send('{}'), /terisolasi/);
  assert.strictEqual(sandbox.navigator.sendBeacon('https://script.google.com/x', 'y'), false);
  assert.throws(() => new sandbox.WebSocket('wss://example.invalid'), /terisolasi/);
  assert.throws(() => new sandbox.EventSource('https://example.invalid'), /terisolasi/);
  const kinds = sandbox.__AGENCY_DEMO_NETWORK_BLOCKED__.map((b) => b.kind);
  for (const kind of ['fetch', 'xhr', 'xhr-send', 'beacon', 'websocket', 'eventsource']) {
    assert.ok(kinds.includes(kind), 'tercatat diblokir: ' + kind);
  }
});

test('tanpa ?demo=1: portal asli memuat urutan modul yang sama seperti semula', () => {
  for (const search of ['', '?developer', '?demo=0', '?some-client-slug']) {
    const { sandbox, appendedBody } = runGateAndLoader(search);
    assert.strictEqual(sandbox.__AGENCY_DEMO__, false, 'bukan demo: ' + search);
    const srcs = appendedBody.map((el) => el.src.split('?')[0]);
    assert.deepStrictEqual(srcs, [
      'assets/js/config.js', 'assets/js/currency.js', 'assets/js/i18n.js',
      'assets/js/qrcode.js', 'assets/js/ui-utils.js', 'assets/js/api.js',
      'assets/js/intake.js', 'assets/js/app.js'
    ], 'urutan modul asli utuh: ' + search);
    assert.ok(appendedBody.every((el) => el.async === false), 'async=false menjaga urutan');
  }
});

test('index.html: tanpa link statis ke backend, gerbang sebelum stylesheet', () => {
  const html = read('index.html');
  assert.ok(!/<link[^>]+script\.google\.com/.test(html), 'tanpa preconnect statis backend');
  assert.ok(html.indexOf('agency-demo-gate') < html.indexOf('assets/styles.css'),
    'gerbang demo berjalan sebelum aset lain');
  assert.ok(html.includes('id="demo-root"'), 'wadah demo ada');
  assert.ok(html.includes('assets/demo.css?v='), 'demo.css dimuat');
  assert.ok(!/<script[^>]+src="assets\/js\/(config|api|intake|app)\.js/.test(html),
    'modul portal asli tidak lagi tag script statis');
});

test('pertahanan lapis kedua di app.js/api.js/sw.js', () => {
  const app = read('assets/js/app.js');
  assert.ok(app.includes("'demo'"), 'demo adalah kunci query terlarang untuk slug klien');
  assert.ok(app.includes('__AGENCY_DEMO__'), 'app.js melewati service worker pada demo');
  assert.ok(app.includes("document.readyState === 'loading'"), 'inisialisasi siap loader dinamis');
  const api = read('assets/js/api.js');
  assert.ok(api.includes("qs.get('demo') === '1'"), 'api.js memaksa mode lokal pada demo');
  const sw = read('sw.js');
  assert.ok(sw.includes('assets/js/demo.js?v='), 'sw precache demo.js');
  assert.ok(sw.includes('assets/demo.css?v='), 'sw precache demo.css');
  assert.ok(sw.includes("url.origin !== self.location.origin"), 'sw tetap melewati lintas-origin');
});

Promise.all(pending).then(() => {
  console.log('ALL_' + passed + '_DEMO_TESTS: PASSED');
}).catch((err) => {
  console.error('DEMO_TEST_FAILED:', err);
  process.exit(1);
});
