/**
 * Shared formatting, upload compression, modal accessibility, and digital signature utilities.
 */

(function (global) {
  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeHttpUrl(rawUrl, allowDataImage) {
    const raw = String(rawUrl === undefined || rawUrl === null ? '' : rawUrl).trim();
    if (!raw || /[\u0000-\u001F\u007F]/.test(raw)) return '';
    if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) {
      return raw.replace(/\s+/g, '');
    }
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
    } catch (e) {
      return '';
    }
    return '';
  }

  function translateStatusLabel(status) {
    const map = {
      DRAFT: 'Draf',
      UNPAID: 'Belum Dibayar',
      VERIFYING: 'Menunggu Verifikasi',
      PAID: 'Lunas',
      OVERDUE: 'Lewat Jatuh Tempo',
      VOID: 'Dibatalkan',
      PENDING_REVIEW: 'Menunggu Peninjauan',
      APPROVED: 'Disetujui',
      REVISION_NEEDED: 'Perlu Penyesuaian',
      SUBMIT: 'Terkirim',
      PENDING: 'Terjadwal',
      IN_PROGRESS: 'Sedang Berjalan',
      DONE: 'Selesai',
      NEW: 'Baru Masuk',
      FOLLOW_UP: 'Ditindaklanjuti',
      CONVERTED: 'Sudah Jadi Proyek',
      ARCHIVED: 'Diarsipkan',
      OPEN: 'Aktif',
      USED: 'Sudah Dipakai',
      EXPIRED: 'Kedaluwarsa',
      PASS: 'Berhasil',
      FAIL: 'Perlu Perbaikan'
    };
    const key = String(status || '').trim().toUpperCase();
    return map[key] || String(status || '-');
  }

  function translateAssetCategory(category) {
    const map = {
      logo: 'Logo Brand',
      photo: 'Foto Produk / Tim',
      document: 'Dokumen PDF',
      brand_guideline: 'Panduan Brand',
      content: 'Materi Konten',
      payment_proof: 'Bukti Pembayaran',
      deliverable: 'Hasil Proyek',
      general: 'Berkas Umum'
    };
    const key = String(category || '').trim().toLowerCase();
    return map[key] || 'Berkas Umum';
  }

  function setFieldError(elOrId, msg) {
    const el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
    if (!el) return null;
    el.setAttribute('aria-invalid', 'true');
    const fieldWrap = el.closest('.field') || el.parentElement;
    if (fieldWrap) {
      fieldWrap.classList.add('has-error');
      let errEl = fieldWrap.querySelector('.field-error');
      if (!errEl) {
        errEl = document.createElement('div');
        errEl.className = 'field-error';
        errEl.setAttribute('role', 'alert');
        if (!el.id) el.id = 'fld-' + Math.random().toString(36).slice(2, 8);
        errEl.id = el.id + '-err';
        fieldWrap.appendChild(errEl);
      }
      errEl.textContent = String(msg || 'Kolom ini wajib diisi.');
      el.setAttribute('aria-describedby', errEl.id);
    }
    return el;
  }

  function clearFieldErrors(containerEl) {
    const root = containerEl || document;
    root.querySelectorAll('.field.has-error').forEach(f => f.classList.remove('has-error'));
    root.querySelectorAll('[aria-invalid="true"]').forEach(el => {
      el.removeAttribute('aria-invalid');
      const desc = el.getAttribute('aria-describedby') || '';
      if (desc.endsWith('-err')) el.removeAttribute('aria-describedby');
    });
    root.querySelectorAll('.field-error').forEach(errEl => errEl.remove());
  }

  function renderFormErrorSummary(elOrId, msg) {
    const el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = String(msg);
    el.classList.remove('hidden');
  }

  function clearFormErrorSummary(elOrId) {
    renderFormErrorSummary(elOrId, '');
  }

  function findByAttrValue(root, attr, val) {
    const scope = root || document;
    const nodes = scope.querySelectorAll('[' + attr + ']');
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute(attr) === String(val)) return nodes[i];
    }
    return null;
  }

  function validateFileForUpload(file, maxMb) {
    if (!file) return { ok: false, error: 'Pilih berkas gambar atau PDF terlebih dahulu.' };
    const allowedMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf'];
    const name = String(file.name || '').toLowerCase();
    let mime = String(file.type || '').toLowerCase();
    if (!mime) {
      if (name.endsWith('.png')) mime = 'image/png';
      else if (name.endsWith('.jpg') || name.endsWith('.jpeg')) mime = 'image/jpeg';
      else if (name.endsWith('.webp')) mime = 'image/webp';
      else if (name.endsWith('.pdf')) mime = 'application/pdf';
    }
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (allowedMimes.indexOf(mime) === -1) {
      return { ok: false, error: 'Format berkas tidak didukung. Gunakan PNG, JPG, WEBP, atau PDF.' };
    }
    const limitMb = Math.max(1, Math.min(15, Number(maxMb || 5) || 5));
    const maxBytes = limitMb * 1024 * 1024;
    const isImage = mime.startsWith('image/');
    // Gambar akan dikompresi ke maxWidth=1200 sebelum unggah; batasi berkas mentah PDF secara ketat di sini.
    if (!isImage && file.size > maxBytes) {
      return { ok: false, error: 'Ukuran berkas melebihi batas ' + limitMb + ' MB.' };
    }
    if (isImage && file.size > Math.max(maxBytes * 3, 20 * 1024 * 1024)) {
      return { ok: false, error: 'Ukuran gambar mentah terlalu besar untuk diproses.' };
    }
    return { ok: true, mimeType: mime, limitMb };
  }

  function formatIdr(num) {
    const n = Math.round(Number(num) || 0);
    return 'Rp ' + n.toLocaleString('id-ID');
  }

  function parseIdrNumber(val) {
    const digits = String(val || '').replace(/[^0-9]/g, '');
    return digits ? Number(digits) : 0;
  }

  function formatPriceDisplay(val) {
    const s = String(val || '').trim();
    if (!s) return 'Sesuai Penawaran SOW';
    if (/^[0-9.,\s]+$/.test(s)) {
      const n = parseIdrNumber(s);
      return n > 0 ? formatIdr(n) : s;
    }
    return s;
  }

  function addDaysIso(dateStr, days) {
    const base = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
    if (isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
    base.setDate(base.getDate() + (Number(days) || 0));
    return base.toISOString().slice(0, 10);
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = String(msg || '');
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 4000);
  }

  async function withButtonLock(btn, busyText, fn) {
    if (!btn) return fn();
    const prev = btn.textContent;
    btn.disabled = true;
    btn.textContent = busyText;
    try {
      return await fn();
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
    }
  }

  function openCopyFallbackModal(text, label) {
    const modal = document.getElementById('manual-copy-modal');
    const input = document.getElementById('manual-copy-input');
    const lblEl = document.getElementById('manual-copy-label');
    if (!modal || !input) {
      showToast('Salin manual tidak tersedia di halaman ini.');
      return;
    }
    if (lblEl) lblEl.textContent = label ? ('Salin ' + label + ':') : 'Salin teks berikut:';
    input.value = String(text || '');
    const closeBtn = document.getElementById('btn-close-manual-copy');
    const selBtn = document.getElementById('btn-select-manual-copy');
    if (closeBtn) closeBtn.onclick = () => closeModalAccessible('manual-copy-modal');
    if (selBtn) {
      selBtn.onclick = () => {
        input.focus();
        input.select();
        try {
          if (document.execCommand && document.execCommand('copy')) {
            showToast((label || 'Teks') + ' disalin ke clipboard.');
            closeModalAccessible('manual-copy-modal');
          }
        } catch (e) { }
      };
    }
    openModalAccessible('manual-copy-modal', 'manual-copy-input');
    setTimeout(() => { try { input.select(); } catch (e) { } }, 40);
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        showToast((label || 'Tautan') + ' disalin ke clipboard.');
      }).catch(() => {
        openCopyFallbackModal(text, label);
      });
    } else {
      openCopyFallbackModal(text, label);
    }
  }

  function downloadTextFile(filename, mime, content) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 100);
  }

  function compressFileForUpload(file, maxWidth, maxMb) {
    return new Promise((resolve, reject) => {
      const check = validateFileForUpload(file, maxMb);
      if (!check.ok) { reject(new Error(check.error)); return; }
      const isImage = check.mimeType.startsWith('image/');
      const maxBytes = check.limitMb * 1024 * 1024;
      if (!isImage) {
        const reader = new FileReader();
        reader.onload = () => resolve({
          fileName: file.name,
          mimeType: check.mimeType,
          base64Data: reader.result
        });
        reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
        reader.readAsDataURL(file);
        return;
      }
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const scale = Math.min(1, (maxWidth || 1200) / Math.max(1, img.width));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outMime = check.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
        let dataUrl = canvas.toDataURL(outMime, 0.84);
        const approxBytes = Math.ceil((dataUrl.length - (dataUrl.indexOf(',') + 1)) * 0.75);
        if (approxBytes > maxBytes) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          const retryBytes = Math.ceil((dataUrl.length - (dataUrl.indexOf(',') + 1)) * 0.75);
          if (retryBytes > maxBytes) {
            reject(new Error('Ukuran gambar setelah kompresi masih melebihi batas ' + check.limitMb + ' MB.'));
            return;
          }
          resolve({ fileName: file.name, mimeType: 'image/jpeg', base64Data: dataUrl });
          return;
        }
        resolve({ fileName: file.name, mimeType: outMime, base64Data: dataUrl });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Gambar gagal diproses.'));
      };
      img.src = objUrl;
    });
  }

  class SignaturePad {
    constructor(canvasId) {
      this.canvas = document.getElementById(canvasId);
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.drawing = false;
      this.hasStroke = false;
      this.hasNewStroke = false;
      this.remoteMarker = '';
      if (this.canvas && this.ctx) {
        this.resize();
        this.bind();
      }
    }
    resize() {
      if (!this.canvas || !this.ctx) return;
      const ratio = window.devicePixelRatio || 1;
      const rect = this.canvas.getBoundingClientRect();
      const w = rect.width || 480;
      const h = rect.height || 150;
      if (this.canvas.width === Math.round(w * ratio) && this.hasStroke) return;
      const prevData = (this.hasStroke && this.hasNewStroke) ? this.canvas.toDataURL('image/png') : '';
      this.canvas.width = Math.round(w * ratio);
      this.canvas.height = Math.round(h * ratio);
      this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      this.ctx.lineWidth = 2;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.strokeStyle = '#2A211C';
      if (prevData) this.fromDataUrl(prevData);
    }
    point(e) {
      const rect = this.canvas.getBoundingClientRect();
      const src = e.touches && e.touches[0] ? e.touches[0] : e;
      return { x: src.clientX - rect.left, y: src.clientY - rect.top };
    }
    bind() {
      const start = (e) => {
        e.preventDefault();
        this.drawing = true;
        this.hasStroke = true;
        this.hasNewStroke = true;
        this.remoteMarker = '';
        const p = this.point(e);
        this.ctx.beginPath();
        this.ctx.moveTo(p.x, p.y);
      };
      const move = (e) => {
        if (!this.drawing) return;
        e.preventDefault();
        const p = this.point(e);
        this.ctx.lineTo(p.x, p.y);
        this.ctx.stroke();
      };
      const end = () => { this.drawing = false; };
      this.canvas.addEventListener('pointerdown', start);
      this.canvas.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    }
    clear() {
      if (!this.canvas || !this.ctx) return;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.hasStroke = false;
      this.hasNewStroke = false;
      this.remoteMarker = '';
    }
    renderTypedText(text) {
      if (!this.canvas || !this.ctx) return;
      const clean = String(text || '').trim();
      if (!clean) { this.clear(); return; }
      this.resize();
      const rect = this.canvas.getBoundingClientRect();
      const w = rect.width || 480;
      const h = rect.height || 150;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.ctx.save();
      this.ctx.fillStyle = '#2A211C';
      this.ctx.font = 'italic 600 28px Georgia, "Times New Roman", serif';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(clean.slice(0, 48), w / 2, h / 2, Math.max(120, w - 32));
      this.ctx.restore();
      this.hasStroke = true;
      this.hasNewStroke = true;
      this.remoteMarker = '';
    }
    toDataUrl() {
      if (!this.canvas || !this.hasStroke) return '';
      if (!this.hasNewStroke && this.remoteMarker) return this.remoteMarker;
      let out = this.canvas.toDataURL('image/png');
      // Perkecil skala kanvas agar data URL tetap di bawah batas 40.000 karakter sel Google Sheets.
      if (out.length > 38000) {
        const tmp = document.createElement('canvas');
        const maxW = 480;
        const maxH = 150;
        tmp.width = maxW;
        tmp.height = maxH;
        const tctx = tmp.getContext('2d');
        tctx.drawImage(this.canvas, 0, 0, maxW, maxH);
        out = tmp.toDataURL('image/png');
        if (out.length > 38000) {
          tmp.width = 360;
          tmp.height = 112;
          tctx.clearRect(0, 0, 360, 112);
          tctx.drawImage(this.canvas, 0, 0, 360, 112);
          out = tmp.toDataURL('image/png');
        }
      }
      return out;
    }
    fromDataUrl(url) {
      if (!url || !this.canvas || !this.ctx) return;
      const raw = String(url).trim();
      if (!raw) return;
      // URL remote atau penanda Drive privat tidak boleh digambar ke canvas untuk mencegah tainted canvas.
      if (!raw.startsWith('data:image/')) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.remoteMarker = raw;
        this.hasStroke = true;
        this.hasNewStroke = false;
        return;
      }
      const safe = sanitizeHttpUrl(raw, true);
      if (!safe) return;
      const img = new Image();
      img.onload = () => {
        const rect = this.canvas.getBoundingClientRect();
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.ctx.drawImage(img, 0, 0, rect.width || 480, rect.height || 150);
        this.remoteMarker = '';
        this.hasStroke = true;
        this.hasNewStroke = true;
      };
      img.src = safe;
    }
  }

  const modalStack = [];

  function getModalFocusables(modalEl) {
    return Array.from(modalEl.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    ));
  }

  function openModalAccessible(modalId, initialFocusId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    const existingIdx = modalStack.findIndex(item => item.id === modalId);
    const returnFocusEl = document.activeElement;
    if (existingIdx !== -1) modalStack.splice(existingIdx, 1);
    modalStack.push({ id: modalId, returnFocusEl });
    modal.classList.add('open');
    setTimeout(() => {
      const target = initialFocusId ? document.getElementById(initialFocusId) : getModalFocusables(modal)[0];
      if (target && typeof target.focus === 'function') target.focus();
    }, 20);
  }

  function closeModalAccessible(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove('open');
    const idx = modalStack.map(item => item.id).lastIndexOf(modalId);
    let returnFocusEl = null;
    if (idx !== -1) {
      returnFocusEl = modalStack[idx].returnFocusEl;
      modalStack.splice(idx, 1);
    }
    if (returnFocusEl && document.contains(returnFocusEl) && typeof returnFocusEl.focus === 'function') {
      returnFocusEl.focus();
    }
  }

  function getTopModalId() {
    return modalStack.length ? modalStack[modalStack.length - 1].id : '';
  }

  function setSyncBadge(text, cls) {
    const badges = [
      document.getElementById('hdr-sync-badge'),
      document.getElementById('intake-sync-badge')
    ];
    badges.forEach(b => {
      if (!b) return;
      b.textContent = text;
      b.className = 'sync-badge ' + cls;
    });
  }

  function openConfirmModal(opts) {
    const o = opts || {};
    const modal = document.getElementById('confirm-modal');
    if (!modal) {
      if (typeof o.onConfirm === 'function') o.onConfirm();
      return Promise.resolve(true);
    }
    const titleEl = document.getElementById('confirm-modal-title');
    const descEl = document.getElementById('confirm-modal-desc');
    const okBtn = document.getElementById('btn-confirm-ok');
    const cancelBtn = document.getElementById('btn-confirm-cancel');
    const closeBtn = document.getElementById('btn-close-confirm-modal');

    if (titleEl) titleEl.textContent = o.title || 'Konfirmasi Aksi';
    if (descEl) descEl.textContent = o.desc || 'Apakah Anda yakin ingin melanjutkan?';
    if (okBtn) {
      okBtn.textContent = o.okLabel || 'Ya, Lanjutkan';
      okBtn.className = 'btn ' + (o.danger ? 'btn-danger' : 'btn-primary');
    }

    return new Promise(resolve => {
      let settled = false;
      const finish = (confirmed) => {
        if (settled) return;
        settled = true;
        closeModalAccessible('confirm-modal');
        if (confirmed && typeof o.onConfirm === 'function') {
          Promise.resolve(o.onConfirm()).finally(() => resolve(true));
        } else {
          resolve(confirmed);
        }
      };
      if (okBtn) okBtn.onclick = () => finish(true);
      if (cancelBtn) cancelBtn.onclick = () => finish(false);
      if (closeBtn) closeBtn.onclick = () => finish(false);
      openModalAccessible('confirm-modal', 'btn-confirm-cancel');
    });
  }

  function cloneIllusTemplate(illusName, targetEl) {
    const slot = typeof targetEl === 'string' ? document.getElementById(targetEl) : targetEl;
    if (!slot) return;
    slot.innerHTML = '';
    const tpl = document.getElementById('tpl-illus-' + (illusName || 'empty'));
    if (tpl && tpl.content) {
      slot.appendChild(tpl.content.cloneNode(true));
    }
  }

  function renderEmptyState(container, opts) {
    const el = typeof container === 'string' ? document.getElementById(container) : container;
    if (!el) return;
    const o = opts || {};
    const wrap = document.createElement('div');
    wrap.className = 'empty-state' + (o.isError ? ' error-state' : '');
    const illusSlot = document.createElement('div');
    illusSlot.className = 'empty-state-illus';
    cloneIllusTemplate(o.illus || (o.isError ? 'error' : 'empty'), illusSlot);
    wrap.appendChild(illusSlot);

    const titleEl = document.createElement('div');
    titleEl.className = 'empty-state-title';
    titleEl.textContent = String(o.title || (o.isError ? 'Terjadi Kendala' : 'Belum Ada Data'));
    wrap.appendChild(titleEl);

    if (o.desc) {
      const descEl = document.createElement('div');
      descEl.className = 'empty-state-desc';
      descEl.textContent = String(o.desc);
      wrap.appendChild(descEl);
    }

    if (o.actionLabel && typeof o.onAction === 'function') {
      const actionsEl = document.createElement('div');
      actionsEl.className = 'empty-state-actions';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm btn-dark';
      btn.textContent = String(o.actionLabel);
      btn.addEventListener('click', o.onAction);
      actionsEl.appendChild(btn);
      wrap.appendChild(actionsEl);
    }

    el.innerHTML = '';
    el.appendChild(wrap);
  }

  function renderErrorState(container, opts) {
    const o = opts || {};
    renderEmptyState(container, {
      illus: 'error',
      isError: true,
      title: o.title || 'Gagal Memuat Data',
      desc: o.desc || 'Periksa koneksi internet Anda lalu coba lagi.',
      actionLabel: o.actionLabel || (typeof o.onAction === 'function' ? 'Coba Muat Ulang' : ''),
      onAction: o.onAction
    });
  }

  function applyStudioBranding(agencyName, agencyTagline) {
    const C = global.AgencyHubConfig || {};
    const name = String(agencyName || C.DEFAULT_AGENCY_NAME || 'Agency Hub Studio').trim();
    const tagline = String(agencyTagline || C.DEFAULT_AGENCY_TAGLINE || 'Portal Permintaan & Pengelolaan Proyek Klien').trim();
    document.querySelectorAll('[data-agency-name="1"]').forEach(el => {
      el.textContent = name;
      el.removeAttribute('aria-busy');
    });
    ['intake-hdr-agency', 'hdr-agency-name', 'dev-hdr-agency', 'inv-sheet-agency', 'prop-sheet-agency', 'bast-sheet-agency'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = name;
        el.removeAttribute('aria-busy');
      }
    });
    const tagEl = document.getElementById('intake-hdr-tagline');
    if (tagEl) {
      tagEl.textContent = tagline;
      tagEl.removeAttribute('aria-busy');
    }
    document.title = name + ' | Permintaan Proyek & Portal Klien';
    document.querySelectorAll('.brand-logo').forEach(img => {
      if (img.hasAttribute('data-brand-alt')) img.setAttribute('alt', name);
    });
  }

  global.AgencyHubUtils = {
    escapeHtml,
    sanitizeHttpUrl,
    translateStatusLabel,
    translateAssetCategory,
    setFieldError,
    clearFieldErrors,
    renderFormErrorSummary,
    clearFormErrorSummary,
    findByAttrValue,
    validateFileForUpload,
    formatIdr,
    parseIdrNumber,
    formatPriceDisplay,
    addDaysIso,
    showToast,
    withButtonLock,
    copyText,
    openCopyFallbackModal,
    openConfirmModal,
    cloneIllusTemplate,
    renderEmptyState,
    renderErrorState,
    downloadTextFile,
    compressFileForUpload,
    SignaturePad,
    getModalFocusables,
    openModalAccessible,
    closeModalAccessible,
    getTopModalId,
    setSyncBadge,
    applyStudioBranding
  };
})(window);
