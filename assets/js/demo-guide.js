/**
 * Bilah panduan demo publik (?demo=1).
 * Portal yang tampil adalah portal asli persis; API dipaksa mock lokal
 * (lihat api.js isForcedMockMode + config demo override) dan jaringan
 * diblokir gerbang demo di index.html. File ini hanya menambah bilah
 * peran/panduan, login demo otomatis, reset, dan urungkan.
 */
(function () {
  if (!window.__AGENCY_DEMO__) return;
  var DB_KEY = 'agency_hub_demo_db_v1';
  var UNDO_KEY = 'agency_hub_demo_undo_v1';
  var CLIENT_TOKEN = 'prjdemo2026120019f8e7d6c5b4a3210';
  var qs = new URLSearchParams(window.location.search);
  var role = qs.has('developer') || qs.get('admin') === '1' ? 'pengembang'
    : (qs.get('p') ? 'klien' : 'calon');

  function db() {
    try { return JSON.parse(localStorage.getItem(DB_KEY) || 'null'); } catch (e) { return null; }
  }
  function stepText() {
    var d = db();
    if (!d) return 'Mulai sebagai calon klien: isi formulir permintaan proyek di bawah.';
    var leads = d.leads || [];
    var projects = Object.values(d.projects || {});
    var invoices = d.invoices || [];
    var subs = d.submissions || [];
    if (role === 'calon') return 'Isi dan kirim permintaan proyek, lalu ganti peran jadi Pengembang untuk menindaklanjutinya.';
    if (role === 'pengembang') {
      if (leads.some(function (l) { return l.status === 'NEW'; }))
        return 'Ada permintaan baru di Inbox. Buka, lalu konversi jadi proyek dan buat proposal/invoice.';
      if (subs.some(function (s) { return s.review_status === 'PENDING_REVIEW'; }))
        return 'Ada kiriman klien menunggu review. Periksa dan setujui atau minta revisi.';
      if (invoices.some(function (i) { return i.status === 'VERIFYING'; }))
        return 'Ada pembayaran menunggu verifikasi. Tandai lunas bila sudah cocok.';
      return 'Kelola proyek dari workspace ini: proposal, invoice, progres, dokumen, sampai serah terima.';
    }
    if (invoices.some(function (i) { return i.status === 'UNPAID'; }))
      return 'Periksa proposal dan tagihan, setujui, lalu unggah bukti pembayaran DP.';
    if (projects.length) return 'Isi data proyek, pantau progres, dan tinjau hasil sampai serah terima.';
    return 'Portal klien contoh. Ganti peran untuk melihat sisi lainnya.';
  }

  function roleLink(r) {
    if (r === 'pengembang') return '?demo=1&developer=1';
    if (r === 'klien') return '?demo=1&p=' + CLIENT_TOKEN;
    return '?demo=1';
  }
  function clearSessions() {
    try {
      Object.keys(sessionStorage).filter(function (k) {
        return k.indexOf('agency_hub_demo_') === 0;
      }).forEach(function (k) { sessionStorage.removeItem(k); });
    } catch (e) { }
  }


  var lastFocus = null;
  function closeConfirm() {
    var m = document.getElementById('demo-confirm');
    if (m) m.remove();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function askConfirm(title, message, okLabel, onOk) {
    closeConfirm();
    lastFocus = document.activeElement;
    var wrap = document.createElement('div');
    wrap.id = 'demo-confirm';
    wrap.className = 'demo-confirm-backdrop';
    wrap.innerHTML = '<div class="demo-confirm" role="alertdialog" aria-modal="true" aria-labelledby="demo-confirm-title" aria-describedby="demo-confirm-msg">' +
      '<h2 id="demo-confirm-title"></h2><p id="demo-confirm-msg"></p>' +
      '<div class="demo-confirm-actions"><button type="button" id="demo-confirm-cancel">Batal</button>' +
      '<button type="button" id="demo-confirm-ok" class="is-primary"></button></div></div>';
    wrap.querySelector('#demo-confirm-title').textContent = title;
    wrap.querySelector('#demo-confirm-msg').textContent = message;
    wrap.querySelector('#demo-confirm-ok').textContent = okLabel;
    document.body.appendChild(wrap);
    wrap.querySelector('#demo-confirm-cancel').addEventListener('click', closeConfirm);
    wrap.querySelector('#demo-confirm-ok').addEventListener('click', function () { closeConfirm(); onOk(); });
    wrap.addEventListener('click', function (e) { if (e.target === wrap) closeConfirm(); });
    wrap.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeConfirm(); });
    wrap.querySelector('#demo-confirm-cancel').focus();
  }
  function syncGuideHeight() {
    var root = document.getElementById('demo-guide-root');
    if (!root) return;
    document.documentElement.style.setProperty('--demo-guide-h', root.offsetHeight + 'px');
  }

  function onReset() {
    askConfirm('Ulang dari Awal?', 'Semua perubahan contoh di browser ini dihapus dan demo kembali ke data awal.', 'Ya, Ulang dari Awal', function () {
      localStorage.removeItem(DB_KEY);
      localStorage.removeItem(UNDO_KEY);
      clearSessions();
      window.location.href = '?demo=1';
    });
  }
  function onUndo() {
    var stack = [];
    try { stack = JSON.parse(localStorage.getItem(UNDO_KEY) || '[]'); } catch (e) { }
    if (!stack.length) {
      askConfirm('Belum Ada Perubahan', 'Belum ada perubahan contoh yang bisa diurungkan.', 'Mengerti', function () {});
      return;
    }
    askConfirm('Urungkan Perubahan Terakhir?', 'Demo kembali ke keadaan sebelum perubahan contoh terakhir.', 'Ya, Urungkan', function () {
      // Lewati snapshot basi (sesi/sync saja) dari tumpukan lama: ambil
      // snapshot pertama yang tanda bisnisnya beda dari keadaan sekarang,
      // supaya request contoh benar-benar hilang dan hitungan turun.
      var sig = window.__AGENCY_DEMO_SIGNATURE__;
      var current = null;
      try { current = JSON.parse(localStorage.getItem(DB_KEY) || 'null'); } catch (e) { }
      var currentSig = sig ? sig(current) : null;
      var prev = null;
      while (stack.length) {
        var candidate = stack.pop();
        var candidateDb = null;
        try { candidateDb = JSON.parse(candidate); } catch (e) { }
        if (!sig || sig(candidateDb) !== currentSig) { prev = candidate; break; }
      }
      localStorage.setItem(UNDO_KEY, JSON.stringify(stack));
      if (prev) localStorage.setItem(DB_KEY, prev);
      clearSessions();
      window.location.href = roleLink(role);
    });
  }

  function render() {
    var root = document.getElementById('demo-guide-root');
    if (!root) return;
    root.hidden = false;
    var roles = [['calon', '1 · Calon Klien'], ['pengembang', '2 · Pengembang'], ['klien', '3 · Klien']];
    root.innerHTML =
      '<div class="demo-guide" role="region" aria-label="Panduan demo Agency Hub">' +
      '<div class="demo-guide-bar">' +
      '<strong>Demo</strong>' +
      '<nav class="demo-guide-roles" aria-label="Ganti peran demo">' +
      roles.map(function (r) {
        return '<a href="' + roleLink(r[0]) + '"' + (r[0] === role ? ' aria-current="page" class="is-active"' : '') + '>' + r[1] + '</a>';
      }).join('') +
      '<button type="button" id="demo-undo">Urungkan</button>' +
      '<button type="button" id="demo-reset">Ulang dari Awal</button>' +
      '<button type="button" id="demo-guide-toggle" aria-expanded="false" aria-controls="demo-guide-panel">Panduan</button>' +
      '</nav></div>' +
      '<div class="demo-guide-panel" id="demo-guide-panel" hidden>' +
      '<span class="demo-guide-badge">Data contoh fiktif · hanya di browser Anda</span>' +
      '<p class="demo-guide-step">' + stepText() + '</p>' +
      '<p class="demo-guide-note">Tampilan dan alur sama persis dengan portal asli. ' +
      'Login demo otomatis (kata sandi pengembang: demo-agency-2026 · PIN klien: 123456). ' +
      'Tidak ada data yang dikirim ke server.</p>' +
      '</div></div>';
    document.body.classList.add('demo-guide-on');
    labelModeBadges();
    syncGuideHeight();
    if (window.ResizeObserver) new ResizeObserver(syncGuideHeight).observe(root);
    window.addEventListener('resize', syncGuideHeight);
  }

  // Panel panduan tertutup secara bawaan: bilah ringkas satu baris tidak
  // menutupi teks yang di-scroll; panel hanya tampil saat dibuka pengguna.
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('#demo-guide-toggle');
    if (!t) return;
    var panel = document.getElementById('demo-guide-panel');
    if (!panel) return;
    var open = panel.hidden;
    panel.hidden = !open;
    t.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var panel = document.getElementById('demo-guide-panel');
    var t = document.getElementById('demo-guide-toggle');
    if (panel && !panel.hidden) { panel.hidden = true; if (t) t.setAttribute('aria-expanded', 'false'); }
  });

  // Beralih peran terasa merespons seketika: tautan yang diklik berubah
  // jadi status memuat sebelum halaman peran berikutnya termuat, jadi
  // tidak terlihat seperti klik yang tidak terjadi apa-apa.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.demo-guide-roles a[href]');
    if (!a || a.classList.contains('is-active')) return;
    var label = a.textContent.replace(/^\d+ · /, '');
    a.classList.add('is-switching');
    a.setAttribute('aria-busy', 'true');
    a.textContent = 'Beralih ke ' + label + '…';
    document.body.classList.add('demo-switching');
  });

  // Pratinjau sebagai Klien di demo: data contoh sudah ada, jadi bila
  // belum ada proyek dipilih, pilihkan proyek contoh pertama lalu biarkan
  // alur pratinjau asli berjalan (portal klien hanya-baca + bilah kembali).
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('#btn-dev-preview-client');
    if (!btn) return;
    var sel = document.getElementById('adm-project-select');
    if (sel && !sel.value) {
      var first = Array.prototype.find.call(sel.options, function (o) { return o.value; });
      if (first) {
        sel.value = first.value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  }, true);

  // Badge MODE KLIEN/PENGEMBANG adalah label, bukan tombol: beri
  // keterangan agar tidak terasa seperti tombol mati saat diklik.
  function labelModeBadges() {
    document.querySelectorAll('.client-mode-pill').forEach(function (el) {
      el.setAttribute('title', 'Label mode saat ini. Ganti peran lewat bilah demo di atas.');
      el.setAttribute('aria-label', 'Mode Klien (label mode saat ini)');
    });
  }

  // Cadangan delegasi: tombol panduan tetap merespons walau tampilan
  // berganti (mis. halaman sukses) setelah render awal.
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('#demo-undo, #demo-reset');
    if (!btn) return;
    if (btn.id === 'demo-undo') onUndo(); else onReset();
  });

  // Tautan keluar (WhatsApp/email/Drive) tidak dibuka dari demo.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (/^(https?:\/\/wa\.me|mailto:|https?:\/\/drive\.google|https?:\/\/docs\.google)/i.test(href)) {
      e.preventDefault();
      askConfirm('Tautan Keluar Dinonaktifkan', 'Di demo, tautan keluar dinonaktifkan. Di portal asli tombol ini membuka WhatsApp/email/dokumen.', 'Mengerti', function () {});
    }
  }, true);

  // Login demo otomatis memakai kredensial contoh yang tertulis di panel.
  // MutationObserver bereaksi seketika saat gerbang login tampil, tanpa
  // jeda polling yang membuat pindah peran terasa lambat.
  var loginDone = false;
  function tryAutoLogin() {
    if (loginDone) return true;
    var devInput = document.getElementById('admin-pin-input');
    var devModal = document.getElementById('dev-login-modal');
    if (role === 'pengembang' && devInput && devModal && devModal.classList.contains('open')) {
      devInput.value = 'demo-agency-2026';
      var form = document.getElementById('form-dev-login');
      if (form) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      loginDone = true;
      return true;
    }
    var pinInput = document.getElementById('input-client-pin');
    var pinGate = document.getElementById('gate-client-pin');
    if (role === 'klien' && pinInput && pinGate && !pinGate.classList.contains('hidden')) {
      pinInput.value = '123456';
      var pinForm = document.getElementById('form-client-pin');
      if (pinForm) pinForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      loginDone = true;
      return true;
    }
    return false;
  }
  if (!tryAutoLogin() && window.MutationObserver) {
    var loginObserver = new MutationObserver(function () {
      if (tryAutoLogin()) loginObserver.disconnect();
    });
    loginObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'], subtree: true });
    setTimeout(function () { loginObserver.disconnect(); }, 20000);
  }

  // Hangatkan cache modul peran lain saat browser senggang, supaya pindah
  // peran tidak menunggu unduhan modul pengembang/klien (~650 KB) lagi.
  function warmRoleCache() {
    var v = window.__AGENCY_ASSET_VERSION__ || '';
    ['assets/js/client-portal.js', 'assets/js/dev-workspace.js'].forEach(function (src) {
      var l = document.createElement('link');
      l.rel = 'prefetch'; l.as = 'script'; l.href = src + '?v=' + v;
      document.head.appendChild(l);
    });
    ['?demo=1', '?demo=1&developer=1', '?demo=1&p=' + CLIENT_TOKEN].forEach(function (href) {
      var l = document.createElement('link');
      l.rel = 'prefetch'; l.as = 'document'; l.href = href;
      document.head.appendChild(l);
    });
  }
  if (window.requestIdleCallback) requestIdleCallback(warmRoleCache, { timeout: 3000 });
  else window.addEventListener('load', function () { setTimeout(warmRoleCache, 800); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
