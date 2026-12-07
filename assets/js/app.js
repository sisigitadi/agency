/**
 * Main router, lookup modal handling, developer entry triggers, and accessible modal lifecycle.
 */

(function (global) {
  const U = global.AgencyHubUtils;
  const Api = global.AgencyHubApi;

  function extractAccessTokenFromInput(raw) {
    const val = String(raw || '').trim();
    if (!val) return { token: '', isLegacy: false };
    if (val.includes('://') || val.includes('?')) {
      try {
        const parsedUrl = new URL(val, window.location.origin);
        const pTok = parsedUrl.searchParams.get('p');
        if (pTok) return { token: pTok.trim(), isLegacy: false };
        const leg = parsedUrl.searchParams.get('project');
        if (leg) return { token: '', isLegacy: true };
      } catch (e) { }
    }
    if (/^PRJ-/i.test(val)) return { token: '', isLegacy: true };
    return { token: val, isLegacy: false };
  }

  function routeApp(useReturnRoute) {
    if (useReturnRoute && Api.HubState.returnRoute) {
      const r = Api.HubState.returnRoute;
      if (r.type === 'portal') {
        global.AgencyHubClient.loadPortal({
          accessToken: r.accessToken || '',
          legacyProjectId: r.legacyProjectId || '',
          pageKey: r.pageKey || ''
        });
        return;
      }
      global.AgencyHubIntake.loadIntakeView(r.inviteToken || '');
      return;
    }

    const qs = new URLSearchParams(window.location.search);
    const pParam = (qs.get('p') || '').trim();
    const legacyProjectParam = (qs.get('project') || '').trim();
    const inviteParam = (qs.get('invite') || '').trim();
    const modeParam = (qs.get('mode') || '').trim().toLowerCase();
    const pageParam = (qs.get('page') || '').trim().toLowerCase();

    if (pParam && modeParam !== 'request') {
      Api.HubState.returnRoute = { type: 'portal', accessToken: pParam, pageKey: pageParam };
      global.AgencyHubClient.loadPortal({ accessToken: pParam, pageKey: pageParam });
    } else if (legacyProjectParam && modeParam !== 'request') {
      Api.HubState.returnRoute = { type: 'portal', legacyProjectId: legacyProjectParam.toUpperCase(), pageKey: pageParam };
      global.AgencyHubClient.loadPortal({ legacyProjectId: legacyProjectParam.toUpperCase(), pageKey: pageParam });
    } else {
      Api.HubState.returnRoute = { type: 'intake', inviteToken: inviteParam };
      global.AgencyHubIntake.loadIntakeView(inviteParam);
    }

    if (qs.get('admin') === '1' && global.AgencyHubDev) {
      global.AgencyHubDev.openDevLoginModal();
    }
  }

  const PAPER_STORAGE_KEY = 'agency_hub_paper_v1';

  function applyPaperPattern(pattern) {
    const clean = (pattern === 'dots' || pattern === 'plain') ? pattern : 'ruled';
    if (document.body) {
      document.body.classList.remove('paper-ruled', 'paper-dots', 'paper-plain');
      document.body.classList.add('paper-' + clean);
    }
    document.querySelectorAll('[data-set-paper]').forEach(btn => {
      const active = btn.getAttribute('data-set-paper') === clean;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    try {
      if (global.localStorage) global.localStorage.setItem(PAPER_STORAGE_KEY, clean);
    } catch (e) { }
  }

  function bindPaperPatternSwitcher() {
    let saved = 'ruled';
    try {
      const stored = global.localStorage ? global.localStorage.getItem(PAPER_STORAGE_KEY) : '';
      if (stored === 'ruled' || stored === 'dots' || stored === 'plain') saved = stored;
    } catch (e) { }
    applyPaperPattern(saved);

    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest && e.target.closest('[data-set-paper]');
      if (!btn) return;
      const nextPattern = btn.getAttribute('data-set-paper');
      if (nextPattern) applyPaperPattern(nextPattern);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindPaperPatternSwitcher();
    if (global.AgencyHubI18n && typeof global.AgencyHubI18n.bindLangSwitcher === 'function') {
      global.AgencyHubI18n.bindLangSwitcher();
    }
    global.addEventListener('agencyhub:lang-changed', () => {
      if (U && typeof U.refreshSyncBadgeLang === 'function') U.refreshSyncBadgeLang();
      if (U && typeof U.applyStudioBranding === 'function') {
        U.applyStudioBranding(Api.HubState.agencyName, Api.HubState.agencyTagline);
      }
    });

    ['proposal', 'revisi', 'uat', 'bast'].forEach(k => {
      Api.HubState.sigPads[k] = new U.SignaturePad('sig-' + k);
    });

    global.AgencyHubIntake.bindIntakeEvents();
    global.AgencyHubClient.bindClientPortalEvents();
    global.AgencyHubDev.bindDevEvents();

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
        global.AgencyHubClient.loadPortal({ accessToken: parsed.token, pageKey: '' });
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
  });

  global.AgencyHubApp = {
    routeApp,
    extractAccessTokenFromInput
  };
})(window);
