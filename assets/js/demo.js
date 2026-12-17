/**
 * Demo publik Agency Hub (?demo=1).
 *
 * Isolasi: berkas ini satu-satunya modul aplikasi yang dimuat pada mode demo
 * (lihat gerbang + loader di index.html). Tidak ada panggilan jaringan, tidak
 * ada token/PIN, tidak ada data klien asli. Seluruh perubahan hanya disimpan
 * di localStorage peramban pengunjung dengan kunci khusus demo di bawah.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'agency_hub_demo_v1';

  var ROLES = [
    { id: 'calon', label: 'Calon Klien', desc: 'Mengirim permintaan awal' },
    { id: 'pengembang', label: 'Pengembang', desc: 'Membuat proposal, invoice, dan progres' },
    { id: 'klien', label: 'Klien', desc: 'Menyetujui, mengisi data, menerima hasil' }
  ];

  var STAGES = [
    { id: 'request', label: 'Permintaan' },
    { id: 'proposal', label: 'Proposal & Invoice' },
    { id: 'persetujuan', label: 'Persetujuan' },
    { id: 'data', label: 'Data Klien' },
    { id: 'pengerjaan', label: 'Pengerjaan' },
    { id: 'serah_terima', label: 'Serah Terima' },
    { id: 'selesai', label: 'Selesai' }
  ];

  var SERVICES = [
    'Pembuatan Website',
    'Pembuatan Aplikasi Web',
    'Chatbot WhatsApp AI',
    'Otomatisasi & Integrasi',
    'Konsultasi Keamanan Siber'
  ];

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function seedState() {
    return {
      v: 1,
      stage: 'request',
      role: 'calon',
      request: {
        nama: 'Rani Contoh',
        usaha: 'Kopi Senja (usaha contoh fiktif)',
        layanan: 'Pembuatan Website',
        kebutuhan: 'Website profil kedai dengan menu, galeri, dan tombol pesan lewat WhatsApp. Contoh kebutuhan fiktif untuk demo.',
        anggaran: 'Rp3–5 juta',
        target: '4 minggu'
      },
      proposal: {
        lingkup: 'Website profil 5 halaman (Beranda, Menu, Galeri, Tentang, Kontak), tombol WhatsApp, formulir reservasi sederhana, dan pelatihan singkat pengelolaan konten.',
        total: 4000000,
        durasi: '3 minggu sejak data lengkap',
        catatan: 'Harga contoh fiktif untuk demo, bukan penawaran resmi.'
      },
      invoices: [],
      data: { profil: '', logo: false, teks: false, foto: false, catatan: '' },
      milestones: [
        { id: 'desain', label: 'Desain tampilan disetujui', done: false },
        { id: 'pengembangan', label: 'Pengembangan halaman & fitur', done: false },
        { id: 'uji', label: 'Uji coba di ponsel dan desktop', done: false }
      ],
      log: [{ at: null, text: 'Demo dimulai dengan data contoh fiktif. Silakan ubah isi formulirnya.' }]
    };
  }

  function stageIndex(stage) {
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === stage) return i;
    return 0;
  }

  function invoiceByKind(state, kind) {
    return state.invoices.filter(function (inv) { return inv.kind === kind; })[0] || null;
  }

  function formatRupiah(n) {
    var num = Number(n) || 0;
    try {
      return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(num);
    } catch (e) {
      return 'Rp' + String(Math.round(num)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }
  }

  // Langkah berikutnya yang masuk akal, dipakai banner panduan.
  function nextStep(state) {
    var dp = invoiceByKind(state, 'dp');
    var pelunasan = invoiceByKind(state, 'pelunasan');
    switch (state.stage) {
      case 'request':
        return { role: 'calon', text: 'Calon klien mengisi lalu mengirim permintaan proyek.' };
      case 'proposal':
        return { role: 'pengembang', text: 'Pengembang meninjau permintaan, lalu mengirim proposal beserta invoice DP.' };
      case 'persetujuan':
        return { role: 'klien', text: 'Klien membaca proposal dan invoice DP, lalu menyetujuinya.' };
      case 'data':
        if (dp && dp.status !== 'paid') return { role: 'klien', text: 'Klien menandai DP sudah dibayar (simulasi), lalu mengisi data usaha.' };
        return { role: 'klien', text: 'Klien melengkapi data usaha agar pengerjaan bisa dimulai.' };
      case 'pengerjaan': {
        var allDone = state.milestones.every(function (m) { return m.done; });
        return allDone
          ? { role: 'pengembang', text: 'Semua tahap pengerjaan selesai. Pengembang mengirim hasil untuk serah terima.' }
          : { role: 'pengembang', text: 'Pengembang memperbarui progres pengerjaan tahap demi tahap.' };
      }
      case 'serah_terima':
        if (pelunasan && pelunasan.status !== 'paid') return { role: 'klien', text: 'Klien menandai pelunasan sudah dibayar (simulasi), lalu menerima serah terima.' };
        return { role: 'klien', text: 'Klien memeriksa hasil akhir dan menyetujui serah terima.' };
      default:
        return { role: state.role, text: 'Alur demo selesai. Anda bisa mengulang dari awal dengan tombol Atur Ulang Demo.' };
    }
  }

  function requireStage(state, stages, actionLabel) {
    if (stages.indexOf(state.stage) === -1) {
      throw new Error(actionLabel + ' belum bisa dilakukan pada tahap saat ini.');
    }
  }

  /**
   * Terapkan satu aksi alur kerja. Murni (pure): mengembalikan state baru,
   * tidak menyentuh DOM, jaringan, atau penyimpanan.
   */
  function applyAction(state, action, payload, nowIso) {
    var s = clone(state);
    var p = payload || {};
    function log(text) { s.log.push({ at: nowIso || null, text: text }); }

    switch (action) {
      case 'submitRequest': {
        requireStage(s, ['request'], 'Pengiriman permintaan');
        s.request = {
          nama: String(p.nama || '').trim(),
          usaha: String(p.usaha || '').trim(),
          layanan: String(p.layanan || '').trim(),
          kebutuhan: String(p.kebutuhan || '').trim(),
          anggaran: String(p.anggaran || '').trim(),
          target: String(p.target || '').trim()
        };
        if (!s.request.nama || !s.request.usaha || !s.request.layanan || !s.request.kebutuhan) {
          throw new Error('Nama, nama usaha, layanan, dan kebutuhan wajib diisi.');
        }
        s.stage = 'proposal';
        log('Calon klien mengirim permintaan: ' + s.request.layanan + ' untuk ' + s.request.usaha + '.');
        break;
      }
      case 'sendProposal': {
        requireStage(s, ['proposal'], 'Pengiriman proposal');
        var total = Math.round(Number(p.total) || 0);
        s.proposal = {
          lingkup: String(p.lingkup || '').trim(),
          total: total,
          durasi: String(p.durasi || '').trim(),
          catatan: String(p.catatan || '').trim()
        };
        if (!s.proposal.lingkup || total <= 0 || !s.proposal.durasi) {
          throw new Error('Ruang lingkup, total biaya, dan durasi wajib diisi dengan benar.');
        }
        var dpAmount = Math.round(total / 2);
        s.invoices = [
          { kind: 'dp', no: 'INV-DEMO-DP', label: 'Invoice DP 50%', amount: dpAmount, status: 'unpaid' },
          { kind: 'pelunasan', no: 'INV-DEMO-PL', label: 'Invoice Pelunasan 50%', amount: total - dpAmount, status: 'pending' }
        ];
        s.stage = 'persetujuan';
        log('Pengembang mengirim proposal senilai ' + formatRupiah(total) + ' beserta invoice DP ' + formatRupiah(dpAmount) + '.');
        break;
      }
      case 'approveProposal': {
        requireStage(s, ['persetujuan'], 'Persetujuan proposal');
        s.stage = 'data';
        log('Klien menyetujui proposal dan ruang lingkup pekerjaan.');
        break;
      }
      case 'payDp': {
        requireStage(s, ['data'], 'Pembayaran DP');
        var dp = invoiceByKind(s, 'dp');
        if (!dp || dp.status === 'paid') throw new Error('Invoice DP sudah lunas atau belum diterbitkan.');
        dp.status = 'paid';
        log('Klien menandai DP ' + formatRupiah(dp.amount) + ' sudah dibayar (simulasi, tanpa transaksi asli).');
        break;
      }
      case 'submitData': {
        requireStage(s, ['data'], 'Pengiriman data');
        var dp2 = invoiceByKind(s, 'dp');
        if (!dp2 || dp2.status !== 'paid') throw new Error('DP perlu ditandai lunas dulu sebelum data dikirim.');
        s.data = {
          profil: String(p.profil || '').trim(),
          logo: Boolean(p.logo),
          teks: Boolean(p.teks),
          foto: Boolean(p.foto),
          catatan: String(p.catatan || '').trim()
        };
        if (!s.data.profil) throw new Error('Profil singkat usaha wajib diisi.');
        s.stage = 'pengerjaan';
        log('Klien mengirim data usaha. Pengerjaan dimulai.');
        break;
      }
      case 'toggleMilestone': {
        requireStage(s, ['pengerjaan'], 'Pembaruan progres');
        var found = null;
        s.milestones.forEach(function (m) { if (m.id === p.id) found = m; });
        if (!found) throw new Error('Tahap pengerjaan tidak ditemukan.');
        found.done = Boolean(p.done);
        log('Pengembang menandai "' + found.label + '" ' + (found.done ? 'selesai' : 'belum selesai') + '.');
        break;
      }
      case 'sendHandover': {
        requireStage(s, ['pengerjaan'], 'Pengiriman serah terima');
        if (!s.milestones.every(function (m) { return m.done; })) {
          throw new Error('Semua tahap pengerjaan perlu selesai dulu.');
        }
        var pl = invoiceByKind(s, 'pelunasan');
        if (pl) pl.status = 'unpaid';
        s.stage = 'serah_terima';
        log('Pengembang mengirim hasil akhir dan invoice pelunasan untuk serah terima.');
        break;
      }
      case 'payPelunasan': {
        requireStage(s, ['serah_terima'], 'Pembayaran pelunasan');
        var pl2 = invoiceByKind(s, 'pelunasan');
        if (!pl2 || pl2.status === 'paid') throw new Error('Invoice pelunasan sudah lunas atau belum diterbitkan.');
        pl2.status = 'paid';
        log('Klien menandai pelunasan ' + formatRupiah(pl2.amount) + ' sudah dibayar (simulasi, tanpa transaksi asli).');
        break;
      }
      case 'acceptHandover': {
        requireStage(s, ['serah_terima'], 'Persetujuan serah terima');
        var pl3 = invoiceByKind(s, 'pelunasan');
        if (!pl3 || pl3.status !== 'paid') throw new Error('Pelunasan perlu ditandai lunas dulu sebelum serah terima disetujui.');
        s.stage = 'selesai';
        log('Klien menyetujui serah terima. Proyek contoh selesai.');
        break;
      }
      default:
        throw new Error('Aksi demo tidak dikenal: ' + action);
    }
    return s;
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    ROLES: ROLES,
    STAGES: STAGES,
    SERVICES: SERVICES,
    seedState: seedState,
    applyAction: applyAction,
    nextStep: nextStep,
    stageIndex: stageIndex,
    invoiceByKind: invoiceByKind,
    formatRupiah: formatRupiah
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.AgencyHubDemo = api;

  // ---- Bagian peramban: hanya berjalan pada ?demo=1 ----
  if (typeof document === 'undefined' || !global.__AGENCY_DEMO__) return;

  var root = document.getElementById('demo-root');
  if (!root) return;

  var state = loadState();
  var prevState = loadPrev();
  var toastTimer = null;
  var confirmResolve = null;
  var lastFocus = null;

  function loadState() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.state && parsed.state.v === 1 && stageIndex(parsed.state.stage) >= 0) {
          return parsed.state;
        }
      }
    } catch (e) { /* penyimpanan tidak tersedia: demo tetap jalan di memori */ }
    return seedState();
  }

  function loadPrev() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.prev && parsed.prev.v === 1) return parsed.prev;
      }
    } catch (e) { }
    return null;
  }

  function persist() {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: state, prev: prevState }));
    } catch (e) { /* abaikan: mode privat / kuota */ }
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function roleLabel(id) {
    var found = ROLES.filter(function (r) { return r.id === id; })[0];
    return found ? found.label : id;
  }

  function statusLabel(status) {
    return { unpaid: 'Belum dibayar', paid: 'Lunas (simulasi)', pending: 'Menunggu tahap serah terima' }[status] || status;
  }

  function formatTime(iso) {
    if (!iso) return 'awal demo';
    try {
      return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
    } catch (e) { return ''; }
  }

  // ---------- Kerangka tetap: dialog konfirmasi + toast ----------
  root.hidden = false;
  root.innerHTML =
    '<div class="demo-shell">' +
    '  <div id="demo-main"></div>' +
    '  <div id="demo-toast" class="demo-toast" role="status" aria-live="polite" hidden></div>' +
    '  <dialog id="demo-confirm" class="demo-dialog" aria-labelledby="demo-confirm-title" aria-describedby="demo-confirm-desc">' +
    '    <h2 id="demo-confirm-title">Konfirmasi</h2>' +
    '    <p id="demo-confirm-desc"></p>' +
    '    <div class="demo-dialog-actions">' +
    '      <button type="button" class="demo-btn demo-btn-ghost" id="demo-confirm-cancel">Batal</button>' +
    '      <button type="button" class="demo-btn demo-btn-primary" id="demo-confirm-ok">Ya, lanjutkan</button>' +
    '    </div>' +
    '  </dialog>' +
    '</div>';

  var mainEl = document.getElementById('demo-main');
  var toastEl = document.getElementById('demo-toast');
  var dialogEl = document.getElementById('demo-confirm');

  function askConfirm(title, desc, okLabel) {
    return new Promise(function (resolve) {
      confirmResolve = resolve;
      lastFocus = document.activeElement;
      document.getElementById('demo-confirm-title').textContent = title;
      document.getElementById('demo-confirm-desc').textContent = desc;
      document.getElementById('demo-confirm-ok').textContent = okLabel || 'Ya, lanjutkan';
      if (typeof dialogEl.showModal === 'function') {
        dialogEl.showModal();
      } else {
        dialogEl.setAttribute('open', '');
      }
      document.getElementById('demo-confirm-cancel').focus();
    });
  }

  function settleConfirm(value) {
    if (dialogEl.open) dialogEl.close();
    dialogEl.removeAttribute('open');
    if (confirmResolve) { var r = confirmResolve; confirmResolve = null; r(value); }
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  }

  document.getElementById('demo-confirm-cancel').addEventListener('click', function () { settleConfirm(false); });
  document.getElementById('demo-confirm-ok').addEventListener('click', function () { settleConfirm(true); });
  dialogEl.addEventListener('cancel', function (e) { e.preventDefault(); settleConfirm(false); });
  dialogEl.addEventListener('click', function (e) { if (e.target === dialogEl) settleConfirm(false); });

  function showToast(message, withUndo) {
    if (toastTimer) clearTimeout(toastTimer);
    toastEl.innerHTML = '<span>' + esc(message) + '</span>' +
      (withUndo && prevState ? '<button type="button" class="demo-toast-undo" id="demo-undo">Urungkan</button>' : '') +
      '<button type="button" class="demo-toast-close" id="demo-toast-close" aria-label="Tutup pemberitahuan">×</button>';
    toastEl.hidden = false;
    var closeBtn = document.getElementById('demo-toast-close');
    if (closeBtn) closeBtn.addEventListener('click', hideToast);
    var undoBtn = document.getElementById('demo-undo');
    if (undoBtn) undoBtn.addEventListener('click', undoLast);
    toastTimer = setTimeout(hideToast, 9000);
  }

  function hideToast() {
    toastEl.hidden = true;
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
  }

  function undoLast() {
    if (!prevState) return;
    state = prevState;
    prevState = null;
    persist();
    render(true);
    showToast('Perubahan terakhir diurungkan.', false);
  }

  function commit(action, payload, successMessage) {
    var next;
    try {
      next = applyAction(state, action, payload, new Date().toISOString());
    } catch (err) {
      showToast(err.message, false);
      render(false);
      return false;
    }
    prevState = state;
    state = next;
    persist();
    render(true);
    showToast(successMessage, true);
    return true;
  }

  // Simpan isian formulir yang belum dikirim saat berganti peran,
  // supaya ketikan pengunjung tidak hilang.
  function captureDraft() {
    var form = mainEl.querySelector('form[data-demo-form]');
    if (!form) return;
    var fd = new FormData(form);
    var kind = form.getAttribute('data-demo-form');
    if (kind === 'request' && state.stage === 'request') {
      ['nama', 'usaha', 'layanan', 'kebutuhan', 'anggaran', 'target'].forEach(function (k) {
        if (fd.has(k)) state.request[k] = String(fd.get(k));
      });
    } else if (kind === 'proposal' && state.stage === 'proposal') {
      if (fd.has('lingkup')) state.proposal.lingkup = String(fd.get('lingkup'));
      if (fd.has('total')) state.proposal.total = Number(fd.get('total')) || state.proposal.total;
      if (fd.has('durasi')) state.proposal.durasi = String(fd.get('durasi'));
      if (fd.has('catatan')) state.proposal.catatan = String(fd.get('catatan'));
    } else if (kind === 'data' && state.stage === 'data') {
      if (fd.has('profil')) state.data.profil = String(fd.get('profil'));
      if (fd.has('catatan')) state.data.catatan = String(fd.get('catatan'));
      state.data.logo = fd.has('logo');
      state.data.teks = fd.has('teks');
      state.data.foto = fd.has('foto');
    }
    persist();
  }

  function switchRole(role) {
    captureDraft();
    state.role = role;
    persist();
    render(true);
  }

  // ---------- Potongan tampilan ----------
  function stepperHtml() {
    var idx = stageIndex(state.stage);
    var items = STAGES.map(function (st, i) {
      var cls = i < idx ? 'is-done' : (i === idx ? 'is-current' : '');
      var mark = i < idx ? '✓' : String(i + 1);
      var current = i === idx ? ' aria-current="step"' : '';
      return '<li class="demo-step ' + cls + '"' + current + '>' +
        '<span class="demo-step-mark" aria-hidden="true">' + mark + '</span>' +
        '<span class="demo-step-label">' + esc(st.label) + '</span></li>';
    }).join('');
    return '<ol class="demo-stepper" aria-label="Tahapan alur proyek contoh">' + items + '</ol>';
  }

  function requestSummaryHtml() {
    var r = state.request;
    return '<dl class="demo-kv">' +
      '<div><dt>Penanggung jawab</dt><dd>' + esc(r.nama) + '</dd></div>' +
      '<div><dt>Usaha</dt><dd>' + esc(r.usaha) + '</dd></div>' +
      '<div><dt>Layanan</dt><dd>' + esc(r.layanan) + '</dd></div>' +
      '<div><dt>Kebutuhan</dt><dd>' + esc(r.kebutuhan) + '</dd></div>' +
      '<div><dt>Perkiraan anggaran</dt><dd>' + esc(r.anggaran || '—') + '</dd></div>' +
      '<div><dt>Target selesai</dt><dd>' + esc(r.target || '—') + '</dd></div>' +
      '</dl>';
  }

  function proposalSummaryHtml() {
    var p = state.proposal;
    return '<dl class="demo-kv">' +
      '<div><dt>Ruang lingkup</dt><dd>' + esc(p.lingkup) + '</dd></div>' +
      '<div><dt>Total biaya contoh</dt><dd><strong>' + esc(formatRupiah(p.total)) + '</strong></dd></div>' +
      '<div><dt>Durasi</dt><dd>' + esc(p.durasi) + '</dd></div>' +
      (p.catatan ? '<div><dt>Catatan</dt><dd>' + esc(p.catatan) + '</dd></div>' : '') +
      '</dl>';
  }

  function invoicesHtml() {
    if (!state.invoices.length) return '<p class="demo-muted">Invoice belum diterbitkan pada tahap ini.</p>';
    return '<ul class="demo-invoices">' + state.invoices.map(function (inv) {
      return '<li><div><strong>' + esc(inv.label) + '</strong>' +
        '<span class="demo-mono">' + esc(inv.no) + '</span></div>' +
        '<div class="demo-invoice-side"><strong>' + esc(formatRupiah(inv.amount)) + '</strong>' +
        '<span class="demo-status demo-status-' + esc(inv.status) + '">' + esc(statusLabel(inv.status)) + '</span></div></li>';
    }).join('') + '</ul>';
  }

  function milestonesHtml(editable) {
    var doneCount = state.milestones.filter(function (m) { return m.done; }).length;
    var pct = Math.round((doneCount / state.milestones.length) * 100);
    var items = state.milestones.map(function (m) {
      if (editable) {
        return '<li><label class="demo-check"><input type="checkbox" data-milestone="' + esc(m.id) + '"' +
          (m.done ? ' checked' : '') + '> <span>' + esc(m.label) + '</span></label></li>';
      }
      return '<li class="demo-check-static">' + (m.done ? '✓' : '○') + ' <span>' + esc(m.label) + '</span></li>';
    }).join('');
    return '<div class="demo-progress" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="Progres pengerjaan ' + pct + ' persen">' +
      '<span style="width:' + pct + '%"></span></div>' +
      '<p class="demo-muted">Progres ' + pct + '% (' + doneCount + ' dari ' + state.milestones.length + ' tahap).</p>' +
      '<ul class="demo-milestones">' + items + '</ul>';
  }

  function waitingHtml(ownerRole, what) {
    return '<div class="demo-waiting"><p><strong>Sekarang giliran ' + esc(roleLabel(ownerRole)) + '</strong> untuk ' + esc(what) + '.</p>' +
      '<p class="demo-muted">Anda sedang melihat sebagai ' + esc(roleLabel(state.role)) + '. Di portal asli, tahap ini hanya bisa diubah oleh ' + esc(roleLabel(ownerRole)) + '; di demo ini Anda bisa berganti peran untuk mencobanya.</p>' +
      '<button type="button" class="demo-btn demo-btn-primary" data-switch-role="' + esc(ownerRole) + '">Beralih jadi ' + esc(roleLabel(ownerRole)) + '</button></div>';
  }

  function panelHtml() {
    var stage = state.stage;
    var role = state.role;
    var dp = invoiceByKind(state, 'dp');
    var pl = invoiceByKind(state, 'pelunasan');

    if (stage === 'selesai') {
      return '<section class="demo-card demo-card-done" aria-labelledby="demo-panel-title">' +
        '<p class="demo-kicker">Alur selesai</p>' +
        '<h2 id="demo-panel-title" tabindex="-1">Proyek contoh selesai dan sudah diserahterimakan</h2>' +
        '<p>Anda baru saja menjalani alur lengkapnya: permintaan, proposal dan invoice, persetujuan, data klien, pengerjaan, sampai serah terima. Di portal asli, setiap tahap tercatat dan kedua pihak melihat status yang sama.</p>' +
        '<h3>Ringkasan akhir</h3>' + requestSummaryHtml() + proposalSummaryHtml() + invoicesHtml() +
        '<div class="demo-actions"><button type="button" class="demo-btn demo-btn-primary" data-action="reset">Ulangi demo dari awal</button>' +
        '<a class="demo-btn demo-btn-ghost" href="./">Keluar demo, buka portal asli</a></div></section>';
    }

    if (role === 'calon') {
      if (stage !== 'request') {
        return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
          '<p class="demo-kicker">Peran: Calon Klien</p>' +
          '<h2 id="demo-panel-title" tabindex="-1">Permintaan Anda sudah terkirim</h2>' +
          requestSummaryHtml() +
          '<p class="demo-muted">Setelah permintaan masuk, calon klien menjadi klien dan alur dilanjutkan dari peran Pengembang lalu Klien.</p>' +
          waitingHtml(nextStep(state).role, 'melanjutkan tahap berikutnya') + '</section>';
      }
      var r = state.request;
      var options = SERVICES.map(function (s) {
        return '<option value="' + esc(s) + '"' + (s === r.layanan ? ' selected' : '') + '>' + esc(s) + '</option>';
      }).join('');
      return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
        '<p class="demo-kicker">Langkah 1 · Peran: Calon Klien</p>' +
        '<h2 id="demo-panel-title" tabindex="-1">Ceritakan kebutuhan proyek Anda</h2>' +
        '<p>Isian di bawah sudah terisi contoh fiktif. Ubah sesuka Anda, lalu kirim. Di portal asli, permintaan ini masuk ke pengembang untuk ditinjau.</p>' +
        '<form data-demo-form="request" novalidate>' +
        field('Nama penanggung jawab', '<input name="nama" required autocomplete="off" value="' + esc(r.nama) + '">') +
        field('Nama usaha / brand', '<input name="usaha" required autocomplete="off" value="' + esc(r.usaha) + '">') +
        field('Layanan yang dibutuhkan', '<select name="layanan" required>' + options + '</select>') +
        field('Kebutuhan proyek', '<textarea name="kebutuhan" rows="4" required>' + esc(r.kebutuhan) + '</textarea>') +
        '<div class="demo-grid-2">' +
        field('Perkiraan anggaran', '<select name="anggaran">' +
          ['Di bawah Rp3 juta', 'Rp3–5 juta', 'Rp5–10 juta', 'Di atas Rp10 juta', 'Belum tahu, minta saran'].map(function (o) {
            return '<option' + (o === r.anggaran ? ' selected' : '') + '>' + esc(o) + '</option>';
          }).join('') + '</select>') +
        field('Target selesai', '<input name="target" autocomplete="off" value="' + esc(r.target) + '">') +
        '</div>' +
        '<div class="demo-actions"><button type="submit" class="demo-btn demo-btn-primary">Kirim permintaan</button></div>' +
        '</form></section>';
    }

    if (role === 'pengembang') {
      if (stage === 'request') {
        return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
          '<p class="demo-kicker">Peran: Pengembang</p>' +
          '<h2 id="demo-panel-title" tabindex="-1">Belum ada permintaan masuk</h2>' +
          waitingHtml('calon', 'mengirim permintaan awal') + '</section>';
      }
      if (stage === 'proposal') {
        var p = state.proposal;
        return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
          '<p class="demo-kicker">Langkah 2 · Peran: Pengembang</p>' +
          '<h2 id="demo-panel-title" tabindex="-1">Susun proposal dan invoice DP</h2>' +
          '<h3>Permintaan yang masuk</h3>' + requestSummaryHtml() +
          '<form data-demo-form="proposal" novalidate>' +
          field('Ruang lingkup pekerjaan', '<textarea name="lingkup" rows="4" required>' + esc(p.lingkup) + '</textarea>') +
          '<div class="demo-grid-2">' +
          field('Total biaya (Rp)', '<input name="total" type="number" min="100000" step="50000" required value="' + esc(p.total) + '">') +
          field('Durasi pengerjaan', '<input name="durasi" required autocomplete="off" value="' + esc(p.durasi) + '">') +
          '</div>' +
          field('Catatan untuk klien (boleh kosong)', '<input name="catatan" autocomplete="off" value="' + esc(p.catatan) + '">') +
          '<p class="demo-muted">Invoice DP dan pelunasan masing-masing 50% dari total, dibuat otomatis saat proposal dikirim.</p>' +
          '<div class="demo-actions"><button type="submit" class="demo-btn demo-btn-primary">Kirim proposal &amp; invoice DP</button></div>' +
          '</form></section>';
      }
      if (stage === 'pengerjaan') {
        var allDone = state.milestones.every(function (m) { return m.done; });
        return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
          '<p class="demo-kicker">Langkah 5 · Peran: Pengembang</p>' +
          '<h2 id="demo-panel-title" tabindex="-1">Perbarui progres pengerjaan</h2>' +
          '<p>Centang tahap yang sudah selesai. Klien melihat progres yang sama dari portalnya.</p>' +
          milestonesHtml(true) +
          '<div class="demo-actions"><button type="button" class="demo-btn demo-btn-primary" data-action="send-handover"' +
          (allDone ? '' : ' disabled aria-describedby="demo-handover-hint"') + '>Kirim untuk serah terima</button></div>' +
          (allDone ? '' : '<p class="demo-muted" id="demo-handover-hint">Tombol serah terima aktif setelah semua tahap pengerjaan dicentang selesai.</p>') +
          '</section>';
      }
      return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
        '<p class="demo-kicker">Peran: Pengembang</p>' +
        '<h2 id="demo-panel-title" tabindex="-1">Menunggu klien</h2>' +
        '<h3>Proposal terkirim</h3>' + proposalSummaryHtml() + invoicesHtml() +
        (stage === 'pengerjaan' ? milestonesHtml(false) : '') +
        waitingHtml(nextStep(state).role, 'melanjutkan tahap berikutnya') + '</section>';
    }

    // role === 'klien'
    if (stage === 'request' || stage === 'proposal') {
      return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
        '<p class="demo-kicker">Peran: Klien</p>' +
        '<h2 id="demo-panel-title" tabindex="-1">Proposal belum siap</h2>' +
        '<p class="demo-muted">Di portal asli, klien menerima tautan portal pribadinya setelah proposal dibuat pengembang.</p>' +
        waitingHtml(nextStep(state).role, 'melanjutkan tahap berikutnya') + '</section>';
    }
    if (stage === 'persetujuan') {
      return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
        '<p class="demo-kicker">Langkah 3 · Peran: Klien</p>' +
        '<h2 id="demo-panel-title" tabindex="-1">Tinjau dan setujui proposal</h2>' +
        proposalSummaryHtml() + '<h3>Invoice</h3>' + invoicesHtml() +
        '<div class="demo-actions"><button type="button" class="demo-btn demo-btn-primary" data-action="approve">Saya setuju, lanjutkan</button></div>' +
        '<p class="demo-muted">Di portal asli persetujuan ini tercatat dengan nama dan waktu; di demo cukup satu klik konfirmasi.</p></section>';
    }
    if (stage === 'data') {
      var d = state.data;
      var dpPaid = dp && dp.status === 'paid';
      return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
        '<p class="demo-kicker">Langkah 4 · Peran: Klien</p>' +
        '<h2 id="demo-panel-title" tabindex="-1">Bayar DP (simulasi) lalu lengkapi data</h2>' +
        '<h3>Invoice</h3>' + invoicesHtml() +
        (dpPaid
          ? '<p class="demo-ok">DP sudah ditandai lunas. Silakan lengkapi data usaha di bawah.</p>'
          : '<div class="demo-actions"><button type="button" class="demo-btn demo-btn-primary" data-action="pay-dp">Tandai DP sudah dibayar (simulasi)</button></div>' +
            '<p class="demo-muted">Ini simulasi: tidak ada pembayaran, transfer, atau data rekening yang diminta.</p>') +
        '<form data-demo-form="data" novalidate>' +
        field('Profil singkat usaha', '<textarea name="profil" rows="3" required placeholder="Contoh: Kedai kopi rumahan di Tangerang, buka tiap hari 08.00–22.00.">' + esc(d.profil) + '</textarea>') +
        '<fieldset class="demo-fieldset"><legend>Materi yang sudah siap</legend>' +
        '<label class="demo-check"><input type="checkbox" name="logo"' + (d.logo ? ' checked' : '') + '> <span>Logo usaha</span></label>' +
        '<label class="demo-check"><input type="checkbox" name="teks"' + (d.teks ? ' checked' : '') + '> <span>Teks profil &amp; daftar menu/layanan</span></label>' +
        '<label class="demo-check"><input type="checkbox" name="foto"' + (d.foto ? ' checked' : '') + '> <span>Foto produk / tempat</span></label>' +
        '</fieldset>' +
        field('Catatan tambahan (boleh kosong)', '<input name="catatan" autocomplete="off" value="' + esc(d.catatan) + '">') +
        '<div class="demo-actions"><button type="submit" class="demo-btn demo-btn-primary"' + (dpPaid ? '' : ' disabled') + '>Kirim data, mulai pengerjaan</button></div>' +
        (dpPaid ? '' : '<p class="demo-muted">Formulir data aktif setelah DP ditandai lunas.</p>') +
        '</form></section>';
    }
    if (stage === 'pengerjaan') {
      return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
        '<p class="demo-kicker">Peran: Klien</p>' +
        '<h2 id="demo-panel-title" tabindex="-1">Pantau progres pengerjaan</h2>' +
        milestonesHtml(false) +
        waitingHtml('pengembang', 'memperbarui progres pengerjaan') + '</section>';
    }
    if (stage === 'serah_terima') {
      var plPaid = pl && pl.status === 'paid';
      return '<section class="demo-card" aria-labelledby="demo-panel-title">' +
        '<p class="demo-kicker">Langkah 6 · Peran: Klien</p>' +
        '<h2 id="demo-panel-title" tabindex="-1">Periksa hasil dan terima serah terima</h2>' +
        milestonesHtml(false) + '<h3>Invoice</h3>' + invoicesHtml() +
        (plPaid
          ? '<p class="demo-ok">Pelunasan sudah ditandai lunas.</p>'
          : '<div class="demo-actions"><button type="button" class="demo-btn demo-btn-primary" data-action="pay-pelunasan">Tandai pelunasan sudah dibayar (simulasi)</button></div>') +
        '<div class="demo-actions"><button type="button" class="demo-btn demo-btn-primary" data-action="accept-handover"' + (plPaid ? '' : ' disabled') + '>Setujui serah terima</button></div>' +
        (plPaid ? '' : '<p class="demo-muted">Persetujuan serah terima aktif setelah pelunasan ditandai lunas.</p>') +
        '</section>';
    }
    return '';
  }

  function field(label, controlHtml) {
    return '<label class="demo-field"><span>' + esc(label) + '</span>' + controlHtml + '</label>';
  }

  function logHtml() {
    var items = state.log.slice().reverse().map(function (entry) {
      return '<li><span class="demo-mono">' + esc(formatTime(entry.at)) + '</span> ' + esc(entry.text) + '</li>';
    }).join('');
    return '<section class="demo-card demo-card-log" aria-labelledby="demo-log-title">' +
      '<h2 id="demo-log-title">Catatan perjalanan</h2>' +
      '<p class="demo-muted">Semua perubahan tercatat di sini, sama seperti riwayat aktivitas di portal asli.</p>' +
      '<ul class="demo-log">' + items + '</ul></section>';
  }

  function render(focusPanel) {
    var next = nextStep(state);
    var roleTabs = ROLES.map(function (r) {
      var selected = state.role === r.id;
      return '<button type="button" aria-pressed="' + selected + '"' +
        ' class="demo-role-tab' + (selected ? ' is-active' : '') + '" data-switch-role="' + r.id + '">' +
        '<strong>' + esc(r.label) + '</strong><span>' + esc(r.desc) + '</span></button>';
    }).join('');

    mainEl.innerHTML =
      '<header class="demo-header">' +
      '  <div class="demo-brand"><img src="assets/img/logo-192.png" alt="" width="40" height="40">' +
      '    <div><p class="demo-brand-name">Agency Hub Studio</p>' +
      '    <p class="demo-brand-sub">Demo publik portal proyek klien</p></div></div>' +
      '  <span class="demo-stamp">Demo · data fiktif</span>' +
      '</header>' +
      '<section class="demo-intro">' +
      '  <h1>Coba alur proyeknya, dari permintaan sampai serah terima</h1>' +
      '  <p>Ini demo interaktif dengan data contoh fiktif. Anda bisa berganti peran antara calon klien, pengembang, dan klien untuk melihat alur yang sama dari tiga sisi. Semua perubahan hanya tersimpan di peramban Anda sendiri dan tidak dikirim ke mana pun.</p>' +
      '</section>' +
      stepperHtml() +
      '<div class="demo-next" role="status"><strong>Langkah berikutnya:</strong> ' + esc(next.text) +
      (state.stage !== 'selesai' && next.role !== state.role
        ? ' <button type="button" class="demo-next-btn" data-switch-role="' + esc(next.role) + '">Beralih jadi ' + esc(roleLabel(next.role)) + '</button>'
        : '') +
      '</div>' +
      '<div class="demo-roles" role="group" aria-label="Pilih peran untuk demo">' + roleTabs + '</div>' +
      panelHtml() +
      logHtml() +
      '<footer class="demo-footer">' +
      '  <p>Demo ini tidak terhubung ke database, email, atau WhatsApp studio. Mengatur ulang demo menghapus data contoh dari peramban Anda.</p>' +
      '  <div class="demo-actions">' +
      '    <button type="button" class="demo-btn demo-btn-ghost" data-action="reset">Atur ulang demo</button>' +
      '    <a class="demo-btn demo-btn-ghost" href="./">Keluar demo</a>' +
      '  </div>' +
      '</footer>';

    if (focusPanel) {
      var title = document.getElementById('demo-panel-title');
      if (title) title.focus({ preventScroll: true });
    }
  }

  // ---------- Kejadian (event) ----------
  mainEl.addEventListener('click', function (e) {
    var switchBtn = e.target.closest('[data-switch-role]');
    if (switchBtn) { switchRole(switchBtn.getAttribute('data-switch-role')); return; }

    var btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    var action = btn.getAttribute('data-action');

    if (action === 'reset') {
      askConfirm('Atur ulang demo?',
        'Seluruh perubahan demo di peramban ini akan dihapus dan diganti data contoh fiktif dari awal. Data portal asli tidak tersentuh.',
        'Ya, atur ulang').then(function (ok) {
          if (!ok) return;
          prevState = state;
          state = seedState();
          persist();
          render(true);
          showToast('Demo diatur ulang ke data contoh awal.', true);
        });
    } else if (action === 'approve') {
      askConfirm('Setujui proposal ini?',
        'Ruang lingkup dan total biaya contoh ' + formatRupiah(state.proposal.total) + ' akan dianggap disepakati, lalu Anda lanjut ke pembayaran DP simulasi dan pengisian data.',
        'Ya, saya setuju').then(function (ok) {
          if (ok) commit('approveProposal', {}, 'Proposal disetujui. Lanjut ke DP simulasi dan data usaha.');
        });
    } else if (action === 'pay-dp') {
      var dp = invoiceByKind(state, 'dp');
      askConfirm('Tandai DP sudah dibayar?',
        'Ini hanya simulasi sebesar ' + formatRupiah(dp ? dp.amount : 0) + '. Tidak ada pembayaran asli yang terjadi.',
        'Ya, tandai lunas').then(function (ok) {
          if (ok) commit('payDp', {}, 'DP ditandai lunas (simulasi).');
        });
    } else if (action === 'send-handover') {
      askConfirm('Kirim untuk serah terima?',
        'Hasil akhir dan invoice pelunasan akan diteruskan ke klien untuk diperiksa.',
        'Ya, kirim').then(function (ok) {
          if (ok) commit('sendHandover', {}, 'Terkirim untuk serah terima. Beralihlah jadi Klien.');
        });
    } else if (action === 'pay-pelunasan') {
      var pl = invoiceByKind(state, 'pelunasan');
      askConfirm('Tandai pelunasan sudah dibayar?',
        'Ini hanya simulasi sebesar ' + formatRupiah(pl ? pl.amount : 0) + '. Tidak ada pembayaran asli yang terjadi.',
        'Ya, tandai lunas').then(function (ok) {
          if (ok) commit('payPelunasan', {}, 'Pelunasan ditandai lunas (simulasi).');
        });
    } else if (action === 'accept-handover') {
      askConfirm('Setujui serah terima?',
        'Proyek contoh akan ditandai selesai. Anda tetap bisa mengulang demo dari awal kapan pun.',
        'Ya, terima hasil').then(function (ok) {
          if (ok) commit('acceptHandover', {}, 'Serah terima disetujui. Proyek contoh selesai.');
        });
    }
  });

  mainEl.addEventListener('change', function (e) {
    var box = e.target.closest('[data-milestone]');
    if (!box) return;
    var id = box.getAttribute('data-milestone');
    var done = box.checked;
    var milestone = state.milestones.filter(function (m) { return m.id === id; })[0];
    askConfirm(done ? 'Tandai tahap ini selesai?' : 'Tandai tahap ini belum selesai?',
      '"' + (milestone ? milestone.label : id) + '" akan terlihat ' + (done ? 'selesai' : 'belum selesai') + ' oleh klien.',
      'Ya, ubah status').then(function (ok) {
        if (!ok) { render(false); return; }
        commit('toggleMilestone', { id: id, done: done },
          'Progres diperbarui: ' + (milestone ? milestone.label : id) + (done ? ' selesai.' : ' belum selesai.'));
      });
  });

  mainEl.addEventListener('submit', function (e) {
    var form = e.target.closest('form[data-demo-form]');
    if (!form) return;
    e.preventDefault();
    var kind = form.getAttribute('data-demo-form');
    var fd = new FormData(form);
    var payload = {};
    fd.forEach(function (value, key) { payload[key] = value; });

    if (kind === 'request') {
      if (!String(payload.nama || '').trim() || !String(payload.usaha || '').trim() || !String(payload.kebutuhan || '').trim()) {
        showToast('Nama, nama usaha, dan kebutuhan wajib diisi dulu.', false);
        return;
      }
      askConfirm('Kirim permintaan ini?',
        'Permintaan akan diteruskan ke peran Pengembang untuk dibuatkan proposal dan invoice DP.',
        'Ya, kirim').then(function (ok) {
          if (ok) commit('submitRequest', payload, 'Permintaan terkirim. Beralihlah jadi Pengembang.');
        });
    } else if (kind === 'proposal') {
      if (!String(payload.lingkup || '').trim() || !(Number(payload.total) > 0) || !String(payload.durasi || '').trim()) {
        showToast('Ruang lingkup, total biaya, dan durasi wajib diisi dengan benar.', false);
        return;
      }
      askConfirm('Kirim proposal dan invoice DP?',
        'Proposal senilai ' + formatRupiah(Number(payload.total)) + ' beserta invoice DP 50% akan diteruskan ke klien.',
        'Ya, kirim').then(function (ok) {
          if (ok) commit('sendProposal', payload, 'Proposal dan invoice DP terkirim. Beralihlah jadi Klien.');
        });
    } else if (kind === 'data') {
      payload.logo = fd.has('logo');
      payload.teks = fd.has('teks');
      payload.foto = fd.has('foto');
      if (!String(payload.profil || '').trim()) {
        showToast('Profil singkat usaha wajib diisi dulu.', false);
        return;
      }
      askConfirm('Kirim data usaha ini?',
        'Data akan diteruskan ke pengembang dan pengerjaan dimulai.',
        'Ya, kirim data').then(function (ok) {
          if (ok) commit('submitData', payload, 'Data terkirim. Beralihlah jadi Pengembang untuk memperbarui progres.');
        });
    }
  });

  document.title = 'Demo Agency Hub Studio | Coba Alur Proyek Klien';
  persist();
  render(false);
})(typeof window !== 'undefined' ? window : globalThis);
