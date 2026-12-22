/**
 * Main router, lookup modal handling, developer entry triggers, and accessible modal lifecycle.
 */

(function (global) {
  const U = global.AgencyHubUtils;
  const Api = global.AgencyHubApi;
  const I18n = global.AgencyHubI18n;
  const VALID_DEV_TABS = new Set(['dev-leads', 'dev-projects', 'dev-milestones', 'dev-invoices', 'dev-submissions', 'dev-blueprints', 'dev-settings']);
  let deferredPwaPrompt = null;


  // Lazy modules: the public intake form must not download/parse the client
  // portal (~235 KB) or developer workspace (~345 KB). Load on first use.
  const lazyScripts = {};
  let clientBound = false;
  let devBound = false;
  let sigPadsReady = false;
  function loadScriptOnce(src) {
    if (!lazyScripts[src]) {
      lazyScripts[src] = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.onload = resolve;
        el.onerror = () => { delete lazyScripts[src]; reject(new Error('Gagal memuat modul: ' + src)); };
        document.head.appendChild(el);
      });
    }
    return lazyScripts[src];
  }
  function assetUrl(path) {
    return path + '?v=' + (global.__AGENCY_ASSET_VERSION__ || '');
  }
  function ensureSigPads() {
    if (sigPadsReady) return;
    sigPadsReady = true;
    ['proposal', 'revisi', 'uat', 'bast'].forEach(k => {
      Api.HubState.sigPads[k] = new U.SignaturePad('sig-' + k);
    });
  }
  async function ensureClient() {
    if (!global.AgencyHubClient) await loadScriptOnce(assetUrl('assets/js/client-portal.js'));
    ensureSigPads();
    if (!clientBound) { clientBound = true; global.AgencyHubClient.bindClientPortalEvents(); }
    return global.AgencyHubClient;
  }
  async function ensureDev() {
    // Developer preview renders the client portal, so both modules are needed.
    // Load in parallel: sequential lazy loads added a full download+parse
    // round before the password modal could even appear.
    await Promise.all([
      ensureClient(),
      global.AgencyHubDev ? Promise.resolve() : loadScriptOnce(assetUrl('assets/js/dev-workspace.js'))
    ]);
    if (!devBound) { devBound = true; global.AgencyHubDev.bindDevEvents(); }
    return global.AgencyHubDev;
  }
  function loadPortalLazy(opts) {
    ensureClient().then(c => c.loadPortal(opts)).catch(err => {
      if (U && U.showToast) U.showToast(err.message);
    });
  }

  function isStandalonePwa() {
    try {
      return Boolean(
        (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches) ||
        (global.navigator && global.navigator.standalone === true)
      );
    } catch (e) {
      return false;
    }
  }

  function isCurrentDevUrl() {
    try {
      const qs = new URLSearchParams(window.location.search);
      const m = (qs.get('mode') || '').trim().toLowerCase();
      return qs.has('developer') || qs.get('admin') === '1' || m === 'dev' || m === 'developer';
    } catch (e) {
      return false;
    }
  }

  function ensureDevManifestActive() {
    try {
      const el = document.getElementById('app-manifest-link');
      if (el && el.getAttribute('href') !== 'manifest-dev.webmanifest') {
        el.setAttribute('href', 'manifest-dev.webmanifest');
      }
      const fav = document.getElementById('app-favicon');
      if (fav) fav.setAttribute('href', 'assets/img/logo-192.png?v=20261218r147');
      const aic = document.getElementById('app-apple-icon');
      if (aic) aic.setAttribute('href', 'assets/img/logo-192.png?v=20261218r147');
    } catch (e) { }
  }

  function refreshDevPwaInstallUi() {
    const installed = isStandalonePwa();
    const inDev = Boolean((Api && Api.HubState && Api.HubState.isDeveloperMode) || isCurrentDevUrl());
    const loginWrap = document.getElementById('dev-login-pwa-wrap');
    if (loginWrap) {
      loginWrap.classList.toggle('hidden', installed || !inDev);
    }
  }

  async function promptDevPwaInstall() {
    if (isStandalonePwa()) return;
    ensureDevManifestActive();
    if (deferredPwaPrompt && typeof deferredPwaPrompt.prompt === 'function') {
      try {
        await deferredPwaPrompt.prompt();
        const choice = await deferredPwaPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          deferredPwaPrompt = null;
          refreshDevPwaInstallUi();
          return;
        }
      } catch (e) { }
    }
    if (U && typeof U.openModalAccessible === 'function') {
      U.openModalAccessible('dev-pwa-guide-modal', 'btn-close-dev-pwa-guide');
    }
  }

  function registerServiceWorker() {
    if (global.__AGENCY_DEMO__) return;
    try {
      if (!('serviceWorker' in navigator)) return;
      const proto = window.location.protocol;
      const host = window.location.hostname;
      if (proto !== 'https:' && host !== 'localhost' && host !== '127.0.0.1') return;
      navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => { if (reg && typeof reg.update === 'function') reg.update().catch(() => { }); })
        .catch(() => { });
    } catch (e) { }
  }

  function extractAccessTokenFromInput(raw) {
    const val = String(raw || '').trim();
    if (!val) return { token: '', isLegacy: false };
    if (val.includes('://') || val.includes('?') || /^\/?client\//i.test(val)) {
      try {
        const parsedUrl = new URL(val, window.location.origin);
        const pTok = parsedUrl.searchParams.get('p');
        if (pTok) return { token: pTok.trim(), isLegacy: false };
        const leg = parsedUrl.searchParams.get('project');
        if (leg) return { token: '', isLegacy: true };
        const slug = extractClientSlugFromSearch(parsedUrl.searchParams);
        if (slug) return { token: slug, isLegacy: false };
        const pathMatch = parsedUrl.pathname.match(/\/client\/([a-z0-9][a-z0-9-]{0,120})\/?$/i);
        if (pathMatch) return { token: pathMatch[1].toLowerCase(), isLegacy: false };
        if (val.includes('://')) return { token: '', isLegacy: false };
      } catch (e) { }
    }
    if (/^PRJ-/i.test(val)) return { token: '', isLegacy: true };
    return { token: val, isLegacy: false };
  }

  const RESERVED_QUERY_KEYS = new Set([
    'developer', 'admin', 'mode', 'invite', 'p', 'project', 'client',
    'page', 'lang', 'api', 'pin', 'k', 'verify', 'demo', 'fbclid', 'gclid', 'utm_source', 'utm_medium', 'utm_campaign', 'layanan'
  ]);

  function extractClientSlugFromSearch(qs) {
    const explicitClient = (qs.get('client') || '').trim();
    if (explicitClient) return explicitClient;
    for (const [k, v] of qs.entries()) {
      const lower = String(k || '').trim().toLowerCase();
      if (!lower || RESERVED_QUERY_KEYS.has(lower)) continue;
      if (v === '' && /^[a-z0-9][a-z0-9-]{0,120}$/.test(lower)) {
        return lower;
      }
    }
    return '';
  }

  async function loadVerifyView(code) {
    const en = I18n && typeof I18n.getLang === 'function' && I18n.getLang() === 'en';
    const t = (id, enText) => (en ? enText : id);
    ['intake-request-view', 'client-workspace-view', 'developer-workspace-view'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    });
    const view = document.getElementById('verify-view');
    if (view) view.classList.remove('hidden');
    const resultEl = document.getElementById('verify-result');
    const aboutEl = document.getElementById('verify-about');
    if (resultEl) resultEl.innerHTML = '<p class="hint">' + t('Memeriksa dokumen...', 'Checking document...') + '</p>';
    let res = null;
    try { res = await Api.apiCall('verifyDocument', { code: code }, 'POST'); } catch (e) { res = null; }
    const esc = U.escapeHtml;
    const aboutText = res ? (en ? res.document_about_en : res.document_about_id) : '';
    if (aboutEl) {
      aboutEl.innerHTML = '<div class="print-doc-about"><div class="print-doc-about-title">' +
        t('Tentang Agency Hub Portal', 'About Agency Hub Portal') + '</div><p>' +
        esc(String(aboutText || '')
          .replace(/\s*(Portofolio|Portfolio):\s*sigitadi\.id\s*[—-]\s*(mulai proyek Anda di|start your project at)\s*agency\.sigitadi\.id\.?/gi, '')
          .replace(/Agency Hub Studio/g, 'Agency Hub Portal')) +
        '</p><p>' + t('Portofolio', 'Portfolio') + ': <a href="https://sigitadi.id">sigitadi.id</a> · ' +
        '<a href="https://agency.sigitadi.id">agency.sigitadi.id</a></p></div>';
    }
    if (!resultEl) return;
    if (res && res.ok && res.found && res.document) {
      const d = res.document;
      const status = en ? (d.status_label_en || d.status_label) : d.status_label;
      resultEl.innerHTML =
        (d.superseded
          ? '<div class="alert alert-warn"><strong>' +
            t('Versi ini sudah digantikan', 'This version has been superseded') + '</strong><p>' +
            t('Dokumen ini versi lama dan sudah digantikan versi ' + (d.superseded_by || '-') +
              '. Minta versi terbaru ke studio sebelum memakai dokumen ini.',
              'This is an older version, superseded by version ' + (d.superseded_by || '-') +
              '. Ask the studio for the latest version before relying on it.') + '</p></div>'
          : '<div class="alert alert-ok"><strong>' + t('Dokumen terverifikasi', 'Document verified') + '</strong></div>') +
        '<table class="print-doc-kv"><tbody>' +
        '<tr><th>' + t('Nomor Dokumen', 'Document Number') + '</th><td><strong>' + esc(d.doc_no || '-') + '</strong></td></tr>' +
        '<tr><th>' + t('Jenis Dokumen', 'Document Type') + '</th><td>' + esc(d.title || d.kind || '-') + '</td></tr>' +
        '<tr><th>' + t('Tanggal Terbit', 'Issue Date') + '</th><td>' + esc(d.issued_at || '-') + '</td></tr>' +
        '<tr><th>Status</th><td>' + esc(status || '-') + '</td></tr>' +
        '<tr><th>' + t('Versi', 'Version') + '</th><td>' + esc(d.version || '-') +
          (d.superseded ? ' · ' + t('digantikan versi ', 'superseded by version ') + esc(d.superseded_by || '-') : '') + '</td></tr>' +
        '<tr><th>' + t('Diterbitkan oleh', 'Issued by') + '</th><td>' + esc('Agency Hub Portal') + '</td></tr>' +
        '</tbody></table>' +
        '<p class="hint">' + t('Halaman ini sengaja tidak menampilkan nominal, nama klien, atau data rekening.',
          'This page intentionally does not show amounts, client names, or bank details.') + '</p>';
    } else {
      resultEl.innerHTML = '<div class="alert alert-warn"><strong>' +
        t('Dokumen tidak ditemukan', 'Document not found') + '</strong><p>' +
        t('Kode verifikasi ini tidak cocok dengan dokumen yang pernah diterbitkan studio. Bila Anda menerima dokumen ini dari pihak lain, hubungi ',
          'This verification code does not match any document issued by the studio. If you received this document from someone else, contact ') +
        '<a href="mailto:x@sigitadi.id">x@sigitadi.id</a>.</p></div>';
    }
  }

  function routeApp(useReturnRoute) {
    if (useReturnRoute && Api.HubState.returnRoute) {
      const r = Api.HubState.returnRoute;
      if (r.type === 'portal') {
        loadPortalLazy({
          accessToken: r.accessToken || '',
          legacyProjectId: r.legacyProjectId || '',
          pageKey: r.pageKey || ''
        });
        return;
      }
      global.AgencyHubIntake.loadIntakeView(r.inviteToken || '', r.pin || '');
      return;
    }

    const qs = new URLSearchParams(window.location.search);
    const pParam = (qs.get('p') || '').trim();
    const clientSlugParam = extractClientSlugFromSearch(qs);
    const legacyProjectParam = (qs.get('project') || '').trim();
    const inviteParam = (qs.get('invite') || '').trim();
    const pinParam = (qs.get('pin') || '').trim();
    const magicParam = (qs.get('k') || '').trim();
    if ((qs.has('pin') || qs.has('k')) && window.history && typeof window.history.replaceState === 'function') {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('pin');
        cleanUrl.searchParams.delete('k');
        window.history.replaceState(null, '', cleanUrl.pathname + (cleanUrl.search ? cleanUrl.search : '') + (cleanUrl.hash || ''));
      } catch (e) { }
    }
    const modeParam = (qs.get('mode') || '').trim().toLowerCase();
    const pageParam = (qs.get('page') || '').trim().toLowerCase();
    const tabParam = (qs.get('tab') || '').trim();
    const isDevMode = qs.has('developer') || qs.get('admin') === '1' || modeParam === 'dev' || modeParam === 'developer';
    if (isDevMode && VALID_DEV_TABS.has(tabParam)) {
      Api.HubState.activeDevTab = tabParam;
    }

    const verifyParam = (qs.get('verify') || '').trim();
    if (verifyParam) { loadVerifyView(verifyParam); return; }
    const portalLookupKey = pParam || clientSlugParam;
    if (portalLookupKey && !inviteParam) {
      if (U && typeof U.updateModeOgMeta === 'function') {
        const slugBrand = clientSlugParam && U.formatSlugToBrand ? U.formatSlugToBrand(clientSlugParam) : '';
        U.updateModeOgMeta('client', { clientBrand: slugBrand });
      }
      Api.HubState.returnRoute = { type: 'portal', accessToken: portalLookupKey, pageKey: pageParam };
      loadPortalLazy({ accessToken: portalLookupKey, pageKey: pageParam, magicToken: magicParam });
    } else if (legacyProjectParam) {
      Api.HubState.returnRoute = { type: 'portal', legacyProjectId: legacyProjectParam.toUpperCase(), pageKey: pageParam };
      loadPortalLazy({ legacyProjectId: legacyProjectParam.toUpperCase(), pageKey: pageParam });
    } else {
      Api.HubState.returnRoute = { type: 'intake', inviteToken: inviteParam, pin: pinParam };
      if (!isDevMode) global.AgencyHubIntake.loadIntakeView(inviteParam, pinParam);
    }
    // Dev mode: skip intake boot entirely. It fired a getRequestConfig Apps
    // Script call (~3-4s execution) competing with dev module loading, for a
    // form hidden behind the developer login modal.

    if (isDevMode) {
      ensureDev().then(d => d.openDevLoginModal()).catch(err => {
        if (U && U.showToast) U.showToast(err.message);
      });
    }
  }

  // Modul dimuat loader dinamis (index.html): DOMContentLoaded bisa sudah
  // lewat saat app.js dieksekusi, jadi jalankan inisialisasi segera bila
  // dokumen sudah siap, selain itu tunggu DOMContentLoaded seperti semula.
  function initApp() {
    document.addEventListener('submit', (e) => {
      if (e && e.target && typeof e.target.matches === 'function' && e.target.matches('form')) {
        e.preventDefault();
      }
    });
    if (global.AgencyHubCurrency && typeof global.AgencyHubCurrency.bindCurrencySwitcher === 'function') {
      global.AgencyHubCurrency.bindCurrencySwitcher();
    }
    if (global.AgencyHubI18n && typeof global.AgencyHubI18n.bindLangSwitcher === 'function') {
      global.AgencyHubI18n.bindLangSwitcher();
    }
    if (U && typeof U.updateLiveGreetings === 'function') {
      U.updateLiveGreetings();
    }
    global.addEventListener('agencyhub:lang-changed', () => {
      if (U && typeof U.refreshSyncBadgeLang === 'function') U.refreshSyncBadgeLang();
      if (U && typeof U.applyStudioBranding === 'function') {
        U.applyStudioBranding(Api.HubState.agencyName, Api.HubState.agencyTagline);
      }
      if (U && typeof U.updateLiveGreetings === 'function') U.updateLiveGreetings();
    });
    global.addEventListener('agencyhub:currency-changed', () => {
      if (U && typeof U.updateLiveGreetings === 'function') U.updateLiveGreetings();
    });

    global.AgencyHubIntake.bindIntakeEvents();

    // Delegated trigger for Client Lookup
    document.addEventListener('click', (e) => {
      const lookupBtn = e.target.closest('[data-open-client-lookup]');
      if (lookupBtn) {
        const form = document.getElementById('form-client-lookup');
        if (form) U.clearFieldErrors(form);
        U.clearFormErrorSummary('lookup-project-err');
        U.openModalAccessible('client-lookup-modal', 'lookup-project-code');
      }
    });

    const closeLookupBtn = document.getElementById('btn-close-client-lookup');
    if (closeLookupBtn) {
      closeLookupBtn.addEventListener('click', () => U.closeModalAccessible('client-lookup-modal'));
    }

    const lookupForm = document.getElementById('form-client-lookup');
    if (lookupForm) {
      lookupForm.addEventListener('submit', (e) => {
        e.preventDefault();
        U.clearFieldErrors(lookupForm);
        U.clearFormErrorSummary('lookup-project-err');
        const inputEl = document.getElementById('lookup-project-code');
        const parsed = extractAccessTokenFromInput(inputEl ? inputEl.value : '');
        if (parsed.isLegacy) {
          const msg = 'Tautan atau kode proyek versi lama sudah tidak berlaku. Silakan gunakan tautan portal terbaru dari tim studio.';
          U.setFieldError(inputEl, msg);
          U.renderFormErrorSummary('lookup-project-err', msg);
          if (inputEl) inputEl.focus();
          return;
        }
        if (!parsed.token) {
          const msg = 'Masukkan tautan atau kode akses portal proyek Anda.';
          U.setFieldError(inputEl, msg);
          U.renderFormErrorSummary('lookup-project-err', msg);
          if (inputEl) inputEl.focus();
          return;
        }
        U.closeModalAccessible('client-lookup-modal');
        Api.HubState.isPreviewingClient = false;
        Api.HubState.returnRoute = { type: 'portal', accessToken: parsed.token, pageKey: '' };
        loadPortalLazy({ accessToken: parsed.token, pageKey: '' });
      });
    }

    // Global backdrop & LIFO Escape + focus trap for modals
    document.querySelectorAll('.modal-backdrop').forEach(modalEl => {
      modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) U.closeModalAccessible(modalEl.id);
      });
    });

    window.addEventListener('keydown', (e) => {
      const topId = U.getTopModalId();
      if (!topId) return;
      const openModal = document.getElementById(topId);
      if (!openModal) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        U.closeModalAccessible(topId);
        return;
      }
      if (e.key === 'Tab') {
        const focusables = U.getModalFocusables(openModal);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }, true);

    routeApp(false);
    registerServiceWorker();
    global.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPwaPrompt = e;
      refreshDevPwaInstallUi();
    });
    global.addEventListener('appinstalled', () => {
      deferredPwaPrompt = null;
      refreshDevPwaInstallUi();
      if (U && typeof U.showToast === 'function') {
        const msg = (I18n && typeof I18n.t === 'function') ? I18n.t('pwa.installed_toast', 'Aplikasi Mode Pengembang berhasil dipasang.') : 'Aplikasi Mode Pengembang berhasil dipasang.';
        U.showToast(msg);
      }
    });
    refreshDevPwaInstallUi();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

  global.AgencyHubApp = {
    routeApp,
    extractAccessTokenFromInput,
    promptDevPwaInstall,
    refreshDevPwaInstallUi,
    isStandalonePwa,
    ensureClient,
    ensureDev
  };
})(window);
