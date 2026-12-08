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

  const RESERVED_QUERY_KEYS = new Set([
    'developer', 'admin', 'mode', 'invite', 'p', 'project', 'client',
    'page', 'lang', 'api', 'pin', 'fbclid', 'gclid', 'utm_source', 'utm_medium', 'utm_campaign'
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
      global.AgencyHubIntake.loadIntakeView(r.inviteToken || '', r.pin || '');
      return;
    }

    const qs = new URLSearchParams(window.location.search);
    const pParam = (qs.get('p') || '').trim();
    const clientSlugParam = extractClientSlugFromSearch(qs);
    const legacyProjectParam = (qs.get('project') || '').trim();
    const inviteParam = (qs.get('invite') || '').trim();
    const pinParam = (qs.get('pin') || '').trim();
    const modeParam = (qs.get('mode') || '').trim().toLowerCase();
    const pageParam = (qs.get('page') || '').trim().toLowerCase();
    const isDevMode = qs.has('developer') || qs.get('admin') === '1' || modeParam === 'dev' || modeParam === 'developer';

    const portalLookupKey = pParam || clientSlugParam;
    if (portalLookupKey && !inviteParam) {
      if (U && typeof U.updateModeOgMeta === 'function') {
        const slugBrand = clientSlugParam && U.formatSlugToBrand ? U.formatSlugToBrand(clientSlugParam) : '';
        U.updateModeOgMeta('client', { clientBrand: slugBrand });
      }
      Api.HubState.returnRoute = { type: 'portal', accessToken: portalLookupKey, pageKey: pageParam };
      global.AgencyHubClient.loadPortal({ accessToken: portalLookupKey, pageKey: pageParam });
    } else if (legacyProjectParam) {
      Api.HubState.returnRoute = { type: 'portal', legacyProjectId: legacyProjectParam.toUpperCase(), pageKey: pageParam };
      global.AgencyHubClient.loadPortal({ legacyProjectId: legacyProjectParam.toUpperCase(), pageKey: pageParam });
    } else {
      Api.HubState.returnRoute = { type: 'intake', inviteToken: inviteParam, pin: pinParam };
      global.AgencyHubIntake.loadIntakeView(inviteParam, pinParam);
    }

    if (isDevMode && global.AgencyHubDev) {
      global.AgencyHubDev.openDevLoginModal();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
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
