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
        return k.indexOf('agency_hub_') === 0;
      }).forEach(function (k) { sessionStorage.removeItem(k); });
    } catch (e) { }
  }

  function render() {
    var root = document.getElementById('demo-guide-root');
    if (!root) return;
    root.hidden = false;
    var roles = [['calon', '1 · Calon Klien'], ['pengembang', '2 · Pengembang'], ['klien', '3 · Klien']];
    root.innerHTML =
      '<div class="demo-guide" role="region" aria-label="Panduan demo Agency Hub">' +
      '<div class="demo-guide-main">' +
      '<strong>Demo Agency Hub</strong>' +
      '<span class="demo-guide-badge">Data contoh fiktif · hanya di browser Anda</span>' +
      '<span class="demo-guide-step">' + stepText() + '</span>' +
      '</div>' +
      '<nav class="demo-guide-roles" aria-label="Ganti peran demo">' +
      roles.map(function (r) {
        return '<a href="' + roleLink(r[0]) + '"' + (r[0] === role ? ' aria-current="page" class="is-active"' : '') + '>' + r[1] + '</a>';
      }).join('') +
      '<button type="button" id="demo-undo">Urungkan</button>' +
      '<button type="button" id="demo-reset">Ulang dari Awal</button>' +
      '</div>' +
      '<p class="demo-guide-note">Tampilan dan alur sama persis dengan portal asli. ' +
      'Login demo otomatis (kata sandi pengembang: demo-agency-2026 · PIN klien: 123456). ' +
      'Tidak ada data yang dikirim ke server.</p>' +
      '</div>';
    document.body.classList.add('demo-guide-on');
    document.getElementById('demo-reset').addEventListener('click', function () {
      if (!window.confirm('Ulang demo dari awal? Semua perubahan contoh di browser ini dihapus.')) return;
      localStorage.removeItem(DB_KEY);
      localStorage.removeItem(UNDO_KEY);
      clearSessions();
      window.location.href = '?demo=1';
    });
    document.getElementById('demo-undo').addEventListener('click', function () {
      var stack = [];
      try { stack = JSON.parse(localStorage.getItem(UNDO_KEY) || '[]'); } catch (e) { }
      if (!stack.length) { window.alert('Belum ada perubahan yang bisa diurungkan.'); return; }
      if (!window.confirm('Urungkan perubahan contoh terakhir?')) return;
      var prev = stack.pop();
      localStorage.setItem(UNDO_KEY, JSON.stringify(stack));
      localStorage.setItem(DB_KEY, prev);
      clearSessions();
      window.location.reload();
    });
  }

  // Tautan keluar (WhatsApp/email/Drive) tidak dibuka dari demo.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (/^(https?:\/\/wa\.me|mailto:|https?:\/\/drive\.google|https?:\/\/docs\.google)/i.test(href)) {
      e.preventDefault();
      window.alert('Di demo, tautan keluar dinonaktifkan. Di portal asli tombol ini membuka WhatsApp/email/dokumen.');
    }
  }, true);

  // Login demo otomatis memakai kredensial contoh yang tertulis di bilah.
  var tries = 0;
  var timer = setInterval(function () {
    tries += 1;
    if (tries > 60) { clearInterval(timer); return; }
    var devInput = document.getElementById('admin-pin-input');
    var devModal = document.getElementById('dev-login-modal');
    if (role === 'pengembang' && devInput && devModal && devModal.classList.contains('open')) {
      devInput.value = 'demo-agency-2026';
      var form = document.getElementById('form-dev-login');
      if (form) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      clearInterval(timer);
      return;
    }
    var pinInput = document.getElementById('input-client-pin');
    var pinGate = document.getElementById('gate-client-pin');
    if (role === 'klien' && pinInput && pinGate && !pinGate.classList.contains('hidden')) {
      pinInput.value = '123456';
      var pinForm = document.getElementById('form-client-pin');
      if (pinForm) pinForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      clearInterval(timer);
    }
  }, 300);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
