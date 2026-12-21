/**
 * Dynamic Client Portal (Stages 1..8 driven by project.project_config & backend state).
 */

(function (global) {
  const C = global.AgencyHubConfig;
  const U = global.AgencyHubUtils;
  const Api = global.AgencyHubApi;
  const I18n = global.AgencyHubI18n;

  function t(key, fallback) {
    return (I18n && typeof I18n.t === 'function') ? I18n.t(key, fallback) : (fallback || key);
  }

  function isEn() {
    return I18n && typeof I18n.getLang === 'function' && I18n.getLang() === 'en';
  }

  function tl(value) {
    return (I18n && typeof I18n.trLabel === 'function') ? I18n.trLabel(value) : value;
  }

  function isCustomInvoiceStage(stageMeta) {
    if (!stageMeta || !stageMeta.isCustom) return false;
    const explicit = String(stageMeta.stage_type || '').trim().toLowerCase();
    if (explicit === 'invoice') return true;
    if (explicit === 'info') return false;
    return /\b(tagihan|invoice|pembayaran|pelunasan|termin|billing|payment)\b/i.test(String(stageMeta.title || ''));
  }

  let clientInvoiceShowAllOverride = false;
  let editingClientAssetId = '';
  let editingInvoiceProofNo = '';

  function findMatchingInvoicesForStage(pageKey, stageMeta, data) {
    const allInvs = Array.isArray(data && data.invoices) ? data.invoices.filter(x => x.status !== 'DRAFT' && x.status !== 'VOID') : [];
    if (!allInvs.length) return { matched: [], all: [] };
    const phases = (data && data.milestones && Array.isArray(data.milestones.phases)) ? data.milestones.phases : [];
    const customList = (data && data.project_config && Array.isArray(data.project_config.custom_stages)) ? data.project_config.custom_stages : [];
    const linkedPh = phases.find(ph => ph && String(ph.page_key || '').trim().toLowerCase() === pageKey);
    const directInvNo = String((stageMeta && stageMeta.invoice_no) || (linkedPh && linkedPh.invoice_no) || '').trim().toUpperCase();
    if (directInvNo) {
      const exact = allInvs.filter(inv => String(inv.invoice_no || '').trim().toUpperCase() === directInvNo);
      return { matched: exact, all: exact };
    }

    // Collect invoices explicitly owned by other stages so they do not bleed into this page
    const claimedElsewhere = new Set();
    phases.forEach(ph => {
      if (!ph || !ph.invoice_no) return;
      const pk = String(ph.page_key || '').trim().toLowerCase();
      if (pk && pk !== pageKey) claimedElsewhere.add(String(ph.invoice_no).trim().toUpperCase());
    });
    customList.forEach(cst => {
      if (!cst || !cst.invoice_no || cst.key === pageKey) return;
      claimedElsewhere.add(String(cst.invoice_no).trim().toUpperCase());
    });
    const ownPool = allInvs.filter(inv => !claimedElsewhere.has(String(inv.invoice_no || '').trim().toUpperCase()));

    const badgeHint = linkedPh ? String(linkedPh.termin_badge || '').trim().toLowerCase() : '';
    const titleHint = String((stageMeta && stageMeta.title) || '').trim().toLowerCase();
    const matchByNeedle = (needle) => {
      if (!needle) return [];
      return ownPool.filter(inv => (String(inv.title || '') + ' ' + String(inv.term_code || '') + ' ' + String(inv.invoice_no || '')).toLowerCase().indexOf(needle) !== -1);
    };
    if (badgeHint) {
      const byBadge = matchByNeedle(badgeHint);
      if (byBadge.length) return { matched: byBadge, all: ownPool };
    }
    const keywords = ['pelunasan', 'termin 4', 'termin 3', 'termin 2', 'termin 1', 'tahap 4', 'tahap 3', 'tahap 2', 'tahap 1', 'dp', 'uang muka', 'final', 't30', 'pl'];
    for (let i = 0; i < keywords.length; i++) {
      const kw = keywords[i];
      if (titleHint.indexOf(kw) !== -1) {
        const byKw = matchByNeedle(kw);
        if (byKw.length) return { matched: byKw, all: ownPool };
      }
    }
    return { matched: [], all: ownPool };
  }

  function findMatchingInvoiceNoForStage(pageKey, stageMeta, data) {
    const res = findMatchingInvoicesForStage(pageKey, stageMeta, data);
    const pool = res.matched.length ? res.matched : res.all;
    if (!pool.length) return '';
    const unpaidFirst = pool.find(inv => inv.status === 'UNPAID' || inv.status === 'OVERDUE' || inv.status === 'VERIFYING');
    return unpaidFirst ? unpaidFirst.invoice_no : pool[0].invoice_no;
  }

  function findCustomStage(pageKey, data) {
    const src = data || Api.HubState.portalData || {};
    const list = (src.project_config && Array.isArray(src.project_config.custom_stages)) ? src.project_config.custom_stages : [];
    return list.find(x => x && x.key === pageKey) || null;
  }

  function resolveLinkedBuiltinInvoiceTitle(pageKey, data) {
    if (pageKey !== 'invoice') return '';
    const src = data || Api.HubState.portalData || {};
    const phases = (src.milestones && Array.isArray(src.milestones.phases)) ? src.milestones.phases : [];
    const ph = phases.find(x => x && String(x.page_key || '').trim().toLowerCase() === 'invoice' && String(x.invoice_no || '').trim());
    return (ph && ph.title) ? String(ph.title).trim() : '';
  }

  function getStageDisplayNum(pageKey, data) {
    const src = data || Api.HubState.portalData;
    if (!src) return 0;
    const vis = getVisibleClientPages(src);
    const vIdx = vis.findIndex(x => x.key === pageKey);
    if (vIdx !== -1) return vIdx + 1;
    const act = getOrderedClientStages(src).filter(x => x.active === true);
    const aIdx = act.findIndex(x => x.key === pageKey);
    if (aIdx !== -1) return aIdx + 1;
    return 0;
  }

  function getPageLabel(pageKey, data) {
    const custom = findCustomStage(pageKey, data);
    const linkedTitle = resolveLinkedBuiltinInvoiceTitle(pageKey, data);
    const p = C.PAGES.find(x => x.key === pageKey);
    const famLabels = (data && data.project_config && data.project_config.page_labels) || {};
    const raw = custom
      ? (custom.title || pageKey)
      : (linkedTitle || famLabels[pageKey] || t('page.' + pageKey + '.label', (p && p.label) || pageKey));
    const stripped = tl(U.stripOrderPrefix ? U.stripOrderPrefix(raw) : raw);
    const num = getStageDisplayNum(pageKey, data);
    return num > 0 ? (num + '. ' + stripped) : tl(raw);
  }

  function getPageShortLabel(pageKey, data) {
    const custom = findCustomStage(pageKey, data);
    const linkedTitle = resolveLinkedBuiltinInvoiceTitle(pageKey, data);
    const p = C.PAGES.find(x => x.key === pageKey);
    const famLabels = ((data || Api.HubState.portalData || {}).project_config || {}).page_labels || {};
    const raw = custom
      ? (custom.title || pageKey)
      : (linkedTitle || famLabels[pageKey] || t('page.' + pageKey + '.short', (p && p.label) || pageKey));
    const stripped = tl(U.stripOrderPrefix ? U.stripOrderPrefix(raw) : raw);
    const num = getStageDisplayNum(pageKey, data);
    return num > 0 ? (num + '. ' + stripped) : tl(raw);
  }

  const sigModes = { proposal: 'draw', revisi: 'draw', uat: 'draw', bast: 'draw' };
  const savedDriveSig = { proposal: null, revisi: null, uat: null, bast: null };
  const CLIENT_SYNC_INTERVAL_MS = 15000;
  const CLIENT_SYNC_COOLDOWN_MS = 5000;

  let clientSyncTimer = null;
  let clientSyncInFlight = false;
  let lastClientSyncCheckAt = 0;
  let clientSyncListenersBound = false;
  let pendingPortalSyncPayload = null;

  const DEFAULT_PHASE_PAGE_KEYS = ['kickoff', 'proposal', 'invoice', 'data', '', 'revisi', 'uat', 'golive', 'bast'];
  const LEGACY_8_PHASE_PAGE_KEYS = ['kickoff', 'proposal', 'data', '', 'revisi', 'uat', 'golive', 'bast'];

  function getOrderedClientStages(data) {
    if (!data || !data.active_pages) return [];
    const cfg = data.project_config || {};
    const activePages = data.active_pages || {};
    const customList = Array.isArray(cfg.custom_stages) ? cfg.custom_stages : [];
    const customMap = {};
    customList.forEach(st => {
      if (!st || !st.key) return;
      const inferredType = String(st.stage_type || '').trim().toLowerCase() || (/\b(tagihan|invoice|pembayaran|pelunasan|termin|billing|payment)\b/i.test(String(st.title || '')) ? 'invoice' : 'info');
      customMap[st.key] = Object.assign({ isCustom: true }, st, { stage_type: inferredType });
    });
    const builtinMap = {};
    C.PAGES.forEach(pg => {
      builtinMap[pg.key] = {
        key: pg.key,
        label: pg.label,
        desc: pg.desc,
        isCustom: false,
        active: activePages[pg.key] === true
      };
    });
    const order = Array.isArray(cfg.page_order) ? cfg.page_order.map(k => String(k || '').trim().toLowerCase()) : [];
    const seen = {};
    const ordered = [];
    order.forEach(k => {
      if (!k || seen[k]) return;
      if (builtinMap[k]) {
        ordered.push(builtinMap[k]);
        seen[k] = true;
      } else if (customMap[k]) {
        ordered.push(customMap[k]);
        seen[k] = true;
      }
    });
    C.PAGES.forEach(pg => {
      if (!seen[pg.key]) {
        ordered.push(builtinMap[pg.key]);
        seen[pg.key] = true;
      }
    });
    customList.forEach(st => {
      if (st && st.key && !seen[st.key]) {
        ordered.push(customMap[st.key]);
        seen[st.key] = true;
      }
    });
    return ordered;
  }

  function resolveClientPhasePageKey(ph, idx, totalLen) {
    if (!ph || typeof ph !== 'object') return '';
    const map = totalLen <= 8 ? LEGACY_8_PHASE_PAGE_KEYS : DEFAULT_PHASE_PAGE_KEYS;
    return String(ph.page_key !== undefined ? (ph.page_key || '') : (map[idx] || '')).trim().toLowerCase();
  }

  function findLinkedMilestonePhase(pageKey, data) {
    if (!pageKey || !data || !data.milestones || !Array.isArray(data.milestones.phases)) return null;
    const phases = data.milestones.phases;
    let fallbackMatch = null;
    for (let i = 0; i < phases.length; i++) {
      const ph = phases[i];
      if (!ph) continue;
      if (resolveClientPhasePageKey(ph, idxFallback(i), phases.length) === pageKey) {
        if (ph.enabled !== false) return ph;
        if (!fallbackMatch) fallbackMatch = ph;
      }
    }
    return fallbackMatch;
    function idxFallback(i) { return i; }
  }

  function isLinkedMilestoneDone(pageKey, data) {
    const ph = findLinkedMilestonePhase(pageKey, data);
    return Boolean(ph && ph.enabled !== false && String(ph.status || '').trim().toUpperCase() === 'DONE');
  }

  function getCustomStageEffectiveStatus(stageMeta, data) {
    if (!stageMeta || !stageMeta.key) return 'PENDING';
    const ph = findLinkedMilestonePhase(stageMeta.key, data);
    if (ph && ph.enabled !== false) {
      const phSt = String(ph.status || '').trim().toUpperCase();
      if (phSt === 'DONE' || phSt === 'IN_PROGRESS' || phSt === 'PENDING') return phSt;
    }
    if (isCustomInvoiceStage(stageMeta)) {
      const matched = findMatchingInvoicesForStage(stageMeta.key, stageMeta, data);
      const list = matched.matched.length ? matched.matched : matched.all;
      if (list.length > 0) {
        if (list.every(inv => inv.status === 'PAID')) return 'DONE';
        if (list.some(inv => inv.status === 'UNPAID' || inv.status === 'OVERDUE' || inv.status === 'VERIFYING')) return 'IN_PROGRESS';
        return 'PENDING';
      }
    }
    return stageMeta.done ? 'DONE' : 'IN_PROGRESS';
  }

  function isClientPageStageDone(pageKey, data) {
    if (!data || typeof data !== 'object') return false;
    const rev = data.review_status || {};
    const states = data.latest_states || {};
    const stRev = rev[pageKey] && rev[pageKey].status;
    if (stRev === 'REVISION_NEEDED') return false;

    const linkedPh = findLinkedMilestonePhase(pageKey, data);
    if (linkedPh && linkedPh.enabled !== false) {
      const phSt = String(linkedPh.status || '').trim().toUpperCase();
      if (phSt === 'DONE' || phSt === 'IN_PROGRESS' || phSt === 'PENDING') {
        return phSt === 'DONE';
      }
    }

    const custom = findCustomStage(pageKey, data);
    if (custom) {
      if (custom.done || isLinkedMilestoneDone(pageKey, data)) return true;
      if (isCustomInvoiceStage(custom)) {
        const matched = findMatchingInvoicesForStage(pageKey, custom, data);
        if (matched.matched.length > 0) return matched.matched.every(inv => inv.status === 'PAID');
        return matched.all.length > 0 && matched.all.every(inv => inv.status === 'PAID');
      }
      return false;
    }
    if (stRev === 'APPROVED') return true;
    if (isLinkedMilestoneDone(pageKey, data)) return true;
    if (pageKey === 'kickoff') return true;

    if (pageKey === 'proposal') {
      return Boolean(data.proposal_agreed_for_contact) ||
        Boolean(states.proposal && states.proposal.mode === 'SUBMIT');
    }
    if (pageKey === 'invoice') {
      const stageMatch = findMatchingInvoicesForStage('invoice', null, data);
      const stageInvs = stageMatch.matched.length ? stageMatch.matched : stageMatch.all;
      return stageInvs.length > 0 && stageInvs.every(inv => inv.status === 'PAID');
    }
    return false;
  }

  function getVisibleClientPages(data) {
    if (!data || !data.active_pages) return [];
    return getOrderedClientStages(data).filter(p => p.active === true);
  }

  function getVisibleClientMilestones(data) {
    const ms = (data && data.milestones && typeof data.milestones === 'object') ? data.milestones : { phases: C.DEFAULT_MILESTONES_SEED };
    const srcPhases = (Array.isArray(ms.phases) && ms.phases.length) ? ms.phases : C.DEFAULT_MILESTONES_SEED;
    const activePages = (data && data.active_pages) || {};
    const rawPhases = srcPhases.map((ph, idx) => Object.assign({}, ph, {
      page_key: resolveClientPhasePageKey(ph, idx, srcPhases.length)
    }));
    if (activePages.invoice !== false && !rawPhases.some(ph => ph.page_key === 'invoice')) {
      const propIdx = rawPhases.findIndex(ph => ph.page_key === 'proposal');
      const insertAt = propIdx !== -1 ? propIdx + 1 : 1;
      const synthInvMatch = findMatchingInvoicesForStage('invoice', null, data);
      const synthInvs = synthInvMatch.matched.length ? synthInvMatch.matched : synthInvMatch.all;
      const synthInvStatus = synthInvs.length
        ? (synthInvs.every(inv => inv.status === 'PAID') ? 'DONE' : (synthInvs.some(inv => inv.status === 'UNPAID' || inv.status === 'OVERDUE' || inv.status === 'VERIFYING') ? 'IN_PROGRESS' : 'PENDING'))
        : 'PENDING';
      rawPhases.splice(insertAt, 0, {
        phase: isEn() ? 'Stage 2' : 'Tahap 2',
        title: isEn() ? 'Billing & Payment (DP / Installment)' : 'Tagihan & Pembayaran (DP / Termin)',
        status: synthInvStatus,
        termin_badge: 'DP',
        target_date: '',
        notes: isEn() ? 'Invoice settlement according to agreed milestone terms.' : 'Pembayaran tagihan proyek sesuai termin yang disepakati.',
        page_key: 'invoice',
        enabled: true
      });
    }

    const enabledPhases = [];
    const clientInvs = Array.isArray(data && data.invoices) ? data.invoices : [];
    rawPhases.forEach((ph) => {
      if (!ph || ph.enabled === false) return;
      const linkedKey = String(ph.page_key || '').trim().toLowerCase();
      if (linkedKey && activePages[linkedKey] === false) return;
      const phInvNo = String(ph.invoice_no || '').trim().toUpperCase();
      const matchedInv = phInvNo ? clientInvs.find(x => String(x.invoice_no || '').trim().toUpperCase() === phInvNo) : null;
      const rawPhStatus = String(ph.status || '').trim().toUpperCase();
      const hasExplicitStatus = rawPhStatus === 'DONE' || rawPhStatus === 'IN_PROGRESS' || rawPhStatus === 'PENDING';
      let isDone = false;
      let isInProgress = false;
      if (hasExplicitStatus) {
        isDone = rawPhStatus === 'DONE';
        isInProgress = rawPhStatus === 'IN_PROGRESS';
      } else if (matchedInv) {
        isDone = matchedInv.status === 'PAID';
        isInProgress = !isDone && (matchedInv.status === 'UNPAID' || matchedInv.status === 'OVERDUE' || matchedInv.status === 'VERIFYING');
      } else {
        isDone = linkedKey ? isClientPageStageDone(linkedKey, data) : false;
        isInProgress = false;
      }
      enabledPhases.push({
        phase: ph,
        idx: enabledPhases.length,
        linkedKey: linkedKey,
        isDone: isDone,
        isInProgress: isInProgress
      });
    });

    if (!enabledPhases.length) return { visible: [], hiddenCount: 0, totalEnabled: 0 };

    return {
      visible: enabledPhases,
      hiddenCount: 0,
      totalEnabled: enabledPhases.length
    };
  }

  function getClientBrandDisplayName(data) {
    if (!data || typeof data !== 'object') return '';
    const cfg = (data.project_config && typeof data.project_config === 'object') ? data.project_config : {};
    const explicitBrand = String(data.brand_name || cfg.brand_name || '').trim();
    const ls = data.latest_states || {};
    const dataPayload = ls.data && ls.data.payload;
    const dataBrand = dataPayload && String(
      (dataPayload.fields && dataPayload.fields.BRAND_NAME) ||
      dataPayload.BRAND_NAME ||
      ''
    ).trim();
    const subBrand = String(data.submitted_brand_name || '').trim();
    const propComp = ls.proposal && ls.proposal.payload && String(ls.proposal.payload.company || '').trim();
    return explicitBrand || dataBrand || subBrand || propComp || String(data.client_name || '').trim() || '';
  }

  function getDistinctClientBrand(data) {
    if (!data || typeof data !== 'object') return '';
    const brand = getClientBrandDisplayName(data);
    const clientName = String(data.client_name || '').trim();
    if (!brand) return '';
    if (clientName && brand.toLowerCase() === clientName.toLowerCase()) return '';
    return brand;
  }

  function formatClientHeaderIdentity(data) {
    if (!data || typeof data !== 'object') return '';
    const brand = getClientBrandDisplayName(data);
    const clientName = String(data.client_name || '').trim();
    if (!brand) return clientName;
    if (clientName && brand.toLowerCase() !== clientName.toLowerCase()) {
      return brand + ' (' + clientName + ')';
    }
    return brand;
  }

  function updateDataBrandDiffHint() {
    const hintEl = document.getElementById('data-brand-diff-hint');
    const brandInp = document.getElementById('f-brand');
    const d = Api.HubState.portalData;
    if (!hintEl || !brandInp || !d) {
      if (hintEl) hintEl.classList.add('hidden');
      return;
    }
    const typed = String(brandInp.value || '').trim();
    const clientName = String(d.client_name || '').trim();
    const confirmedBrand = String(d.brand_name || (d.project_config && d.project_config.brand_name) || '').trim();
    const norm = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (!typed || !clientName || norm(typed) === norm(clientName) || (confirmedBrand && norm(typed) === norm(confirmedBrand))) {
      hintEl.classList.add('hidden');
      hintEl.textContent = '';
      return;
    }
    hintEl.innerHTML = isEn()
      ? ('Note: Registered project client name is <strong>' + U.escapeHtml(clientName) + '</strong>. Double-check brand spelling if it differs from the project name.')
      : ('Catatan: Proyek ini terdaftar atas klien <strong>' + U.escapeHtml(clientName) + '</strong>. Pastikan ejaan nama brand sudah tepat bila memang berbeda dari nama proyek.');
    hintEl.classList.remove('hidden');
  }

  function updateClientHeaderPill(name) {
    const pill = document.getElementById('hdr-project-pill');
    if (!pill) return;
    const clean = String(name || '').trim();
    if (!clean) {
      pill.textContent = '';
      pill.classList.add('hidden');
      return;
    }
    pill.textContent = (isEn() ? 'CLIENT: ' : 'KLIEN: ') + clean;
    pill.classList.remove('hidden');
    if (U && typeof U.updateLiveGreetings === 'function') U.updateLiveGreetings({ client: clean });
  }

  function readSessionCache(prefix, key) {
    if (!key) return null;
    try {
      const raw = sessionStorage.getItem(prefix + key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeSessionCache(prefix, key, val) {
    if (!key) return;
    try {
      sessionStorage.setItem(prefix + key, JSON.stringify(val));
    } catch (e) { }
  }

  function clearClientPortalCaches() {
    try {
      Object.keys(sessionStorage).filter(k => k.indexOf('agency_hub_portal_cache_v1_') === 0).forEach(k => {
        sessionStorage.removeItem(k);
      });
    } catch (e) { }
  }

  function getClientDraftKey(projectId, pageKey) {
    return 'agency_hub_draft_' + (projectId || Api.HubState.projectId) + '_' + pageKey;
  }

  function isPreviewMode() {
    return Boolean(Api.HubState.isPreviewingClient || (Api.HubState.portalData && Api.HubState.portalData.preview));
  }

  function isArchivedMode() {
    return Boolean(Api.HubState.portalData && Api.HubState.portalData.is_archived);
  }

  function getInvoiceDueBadgeHtml(inv) {
    if (!inv || !inv.due_date || (inv.status !== 'UNPAID' && inv.status !== 'OVERDUE')) return '';
    const m = String(inv.due_date).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const dueUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const diffDays = Math.round((dueUtc - todayUtc) / 86400000);
    if (diffDays < 0) {
      const lbl = isEn() ? ('Late ' + Math.abs(diffDays) + 'd') : ('Lewat ' + Math.abs(diffDays) + ' hr');
      return ' <span class="badge badge-err">' + U.escapeHtml(lbl) + '</span>';
    }
    if (diffDays === 0) {
      return ' <span class="badge badge-warn">' + U.escapeHtml(isEn() ? 'Due today' : 'Hari ini') + '</span>';
    }
    if (diffDays <= 3) {
      return ' <span class="badge badge-warn">' + U.escapeHtml(isEn() ? ('In ' + diffDays + 'd') : ('H-' + diffDays)) + '</span>';
    }
    return '';
  }

  function setPageFormError(pageKey, msg) {
    if (msg) U.renderFormErrorSummary(pageKey + '-form-error', msg);
    else U.clearFormErrorSummary(pageKey + '-form-error');
  }

  function syncSignatureBlockUI(key) {
    const chip = document.getElementById('sig-saved-chip-' + key);
    const chipLabel = document.getElementById('sig-saved-label-' + key);
    const drawWrap = U.findByAttrValue(document, 'data-sig-draw-wrap', key);
    const typeWrap = U.findByAttrValue(document, 'data-sig-type-wrap', key);
    const saved = savedDriveSig[key];
    const mode = sigModes[key] || 'draw';

    document.querySelectorAll('[data-sig-key="' + key + '"][data-sig-mode]').forEach(btn => {
      const m = btn.getAttribute('data-sig-mode');
      const active = !saved && m === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (saved && saved.stored) {
      if (chip) chip.classList.remove('hidden');
      if (chipLabel) {
        chipLabel.textContent = t('common.sig_saved', 'Tanda tangan tersimpan di Drive') + (saved.updatedAt ? ' (' + saved.updatedAt + ')' : '');
      }
      if (drawWrap) drawWrap.classList.add('hidden');
      if (typeWrap) typeWrap.classList.add('hidden');
      return;
    }

    if (chip) chip.classList.add('hidden');
    if (drawWrap) drawWrap.classList.toggle('hidden', mode !== 'draw');
    if (typeWrap) typeWrap.classList.toggle('hidden', mode !== 'type');
    if (mode === 'draw' && Api.HubState.sigPads[key]) {
      setTimeout(() => Api.HubState.sigPads[key].resize(), 20);
    }
  }

  function isProposalFinalLocked(data) {
    const d = data || Api.HubState.portalData;
    if (!d || typeof d !== 'object') return false;
    const rev = d.review_status && d.review_status.proposal;
    const revSt = rev ? String(rev.status || '').trim().toUpperCase() : '';
    if (revSt === 'APPROVED') return true;
    if (revSt === 'REVISION_NEEDED') return false;
    if (d.proposal_finalized === true) return true;
    const st = d.latest_states && d.latest_states.proposal;
    return Boolean(st && String(st.mode || '').toUpperCase() === 'SUBMIT');
  }

  // r180: satu logika hanya-baca untuk semua halaman klien.
  // Tahap selesai / pratinjau / arsip proyek / proposal final =
  // SEMUA kontrol ubah mati bersama: isian, checklist, kanvas tanda
  // tangan + tombol bersihkan/mode/tanda-tangan-ulang, centang-semua,
  // tambah/hapus baris, unggah, simpan/kirim/hapus draf. Yang tetap
  // hidup hanya baca: navigasi, cetak/PDF, unduh, salin, Minta
  // Perubahan. Invoice dikecualikan dari kunci tahap-selesai karena
  // panel bayar diatur per invoice (lunas = panel sembunyi); pratinjau
  // dan arsip proyek tetap mengunci invoice.
  const CLIENT_MUTATING_SELECTORS = [
    'input', 'textarea', 'select',
    '[data-save-draft]', '[data-submit-final]', '[data-delete-server-draft]',
    '[data-clear-sig]', '[data-sig-mode]', '[data-sig-resign]',
    '#btn-uat-pass-all', '#btn-golive-check-all', '#btn-bast-check-all',
    '[data-rm-dyn]', '#btn-add-cr-add', '#btn-add-cr-remove',
    '#btn-add-cr-revise', '#btn-add-sitemap-row', '#btn-add-service-row',
    '#btn-add-shared-deliv', '[data-shared-del]',
    '#btn-upload-client-asset', '[data-edit-client-asset]',
    '[data-del-client-asset]', '[data-save-client-asset]',
    '[data-cancel-client-asset]', '#btn-submit-invoice-payment',
    '#btn-edit-invoice-proof', '#btn-delete-invoice-proof'
  ].join(', ');

  function isClientPageReadOnly(pageKey, data) {
    const d = data || Api.HubState.portalData;
    if (isPreviewMode() || isArchivedMode() ||
        Boolean(d && (d.is_archived || d.preview))) return true;
    if (!d) return false;
    if (pageKey === 'proposal' && isProposalFinalLocked(d)) return true;
    if (pageKey === 'invoice' || pageKey === 'kickoff') return false;
    return isClientPageStageDone(pageKey, d);
  }


  const REVISION_SCOPE_LABELS = {
    identity: ['Nama / identitas / kontak', 'Name / identity / contact'],
    text: ['Teks / deskripsi', 'Text / description'],
    numbers: ['Angka / nominal', 'Numbers / amounts'],
    dates: ['Tanggal', 'Dates'],
    checklist: ['Checklist / status', 'Checklist / status'],
    signature: ['Tanda tangan', 'Signature']
  };
  function clientChangeRequests(data) {
    const cfg = (data && data.project_config) || {};
    return Array.isArray(cfg.client_change_requests) ? cfg.client_change_requests : [];
  }
  function openRevisionForPage(pageKey, data) {
    return clientChangeRequests(data).find(d => d.page_key === pageKey &&
      d.decision === 'APPROVED' && d.revision_status === 'OPEN') || null;
  }
  function revisionScopeOfEl(el) {
    const key = ((el.id || '') + ' ' + (el.name || '') + ' ' +
      (el.getAttribute && (el.getAttribute('data-rev-status') || el.getAttribute('data-rev-note') || ''))).toLowerCase();
    if (/sig/.test(key)) return 'signature';
    if (el.type === 'date' || /date|tanggal|deadline|tempo/.test(key)) return 'dates';
    if (el.type === 'checkbox' || /check|agree|status|pass|result|baseline|cr-/.test(key)) return 'checklist';
    if (el.type === 'number' || /price|amount|total|qty|jumlah|nominal|percent|diskon|discount|tax|pajak/.test(key)) return 'numbers';
    if (/name|company|pic|email|wa|phone|address|alamat|brand|title|judul/.test(key)) return 'identity';
    return 'text';
  }

  function applyClientPageReadOnly(pageKey, data) {
    const sec = document.getElementById('page-' + pageKey);
    if (!sec) return;
    const readOnly = isClientPageReadOnly(pageKey, data);
    sec.setAttribute('data-readonly', readOnly ? '1' : '0');
    const openRev = readOnly ? openRevisionForPage(pageKey, data) : null;
    sec.querySelectorAll(CLIENT_MUTATING_SELECTORS).forEach(el => {
      const inScope = openRev && (el.hasAttribute('data-save-draft') ||
        el.hasAttribute('data-submit-final') ||
        revisionScopeOfEl(el) === openRev.scope_part);
      if (readOnly && !inScope) { el.disabled = true; el.setAttribute('data-archive-readonly', '1'); }
      else if (el.getAttribute('data-archive-readonly') === '1' || inScope) {
        el.disabled = false; el.removeAttribute('data-archive-readonly');
      }
    });
    const canvas = document.getElementById('sig-' + pageKey);
    if (canvas) {
      canvas.style.pointerEvents = (readOnly && !(openRev && openRev.scope_part === 'signature')) ? 'none' : 'auto';
      canvas.setAttribute('aria-disabled', readOnly ? 'true' : 'false');
    }
    if (readOnly) {
      // Draf otomatis di browser ini urusan dapur: buang diam-diam
      // agar isian lama tidak bangkit lagi di tahap yang sudah selesai.
      try { sessionStorage.removeItem(getClientDraftKey(Api.HubState.projectId, pageKey)); } catch (e) { }
    }
    syncDeleteServerDraftButton(pageKey, data);
  }

  function applyAllClientReadOnlyStates(data) {
    ['proposal', 'revisi', 'data', 'invoice', 'uat', 'golive', 'bast']
      .forEach(k => applyClientPageReadOnly(k, data));
  }

  function applyProposalLockState(data) {
    const d = data || Api.HubState.portalData;
    const pageEl = document.getElementById('page-proposal');
    if (!pageEl) return;
    const propFinalLocked = isProposalFinalLocked(d);
    const hardReadOnly = Boolean(propFinalLocked || isPreviewMode() || isArchivedMode());

    const banner = document.getElementById('proposal-lock-banner');
    if (banner) {
      if (propFinalLocked) {
        banner.classList.remove('hidden');
        banner.textContent = isEn()
          ? 'This Proposal & Statement of Work has been submitted final and is awaiting review by our team (or already approved). Form fields and signature cannot be re-entered unless reopened for revision by our team.'
          : 'Proposal & Kesepakatan Kerja ini sudah dikirim final dan menunggu peninjauan pengembang (atau sudah disetujui). Formulir isian, persetujuan, dan tanda tangan tidak dapat diubah atau diisi kembali kecuali status review dibuka ke Perlu Revisi oleh pengembang.';
      } else {
        banner.classList.add('hidden');
        banner.textContent = '';
      }
    }

    applyClientPageReadOnly('proposal', d);
  }

  function applyPreviewReadOnlyState(readonly) {
    // Pratinjau pengembang & arsip proyek memakai logika yang sama
    // dengan tahap selesai (r180), termasuk isian dan kanvas.
    applyAllClientReadOnlyStates(Api.HubState.portalData);
  }

  function renderReviewBanners(data) {
    const revMap = (data && data.review_status) ? data.review_status : {};
    const lblStatus = isEn() ? 'Status: ' : 'Status: ';
    const lblAt = isEn() ? 'at ' : 'pada ';
    const lblNote = isEn() ? 'Note: ' : 'Catatan: ';
    const lblDir = isEn() ? 'Developer Notes: ' : 'Arahan Pengembang: ';
    C.PAGES.forEach(p => {
      const box = document.getElementById('review-banner-' + p.key);
      if (!box) return;
      const r = revMap[p.key];
      if (!r || !r.status || r.status === 'DRAFT') { box.innerHTML = ''; return; }
      if (r.status === 'APPROVED') {
        box.innerHTML = '<div class="alert alert-ok"><strong>' + lblStatus + U.escapeHtml(U.translateStatusLabel('APPROVED')) + '</strong>' +
          (r.reviewed_at ? ' <span class="hint">' + lblAt + U.escapeHtml(r.reviewed_at) + ' WIB</span>' : '') +
          (r.note ? '<div style="margin-top:4px;">' + lblNote + U.escapeHtml(r.note) + '</div>' : '') + '</div>';
      } else if (r.status === 'REVISION_NEEDED') {
        box.innerHTML = '<div class="alert alert-warn"><strong>' + lblStatus + U.escapeHtml(U.translateStatusLabel('REVISION_NEEDED')) + '</strong>' +
          (r.note ? '<div style="margin-top:4px;">' + lblDir + U.escapeHtml(r.note) + '</div>' : '') + '</div>';
      } else {
        box.innerHTML = '<div class="alert alert-info"><strong>' + lblStatus + U.escapeHtml(U.translateStatusLabel('PENDING_REVIEW')) + '</strong></div>';
      }
    });
  }

  function renderClientKickoff(data) {
    const ms = (data && data.milestones && typeof data.milestones === 'object') ? data.milestones : { urls: {}, phases: C.DEFAULT_MILESTONES_SEED };
    const urls = ms.urls || {};
    const phases = (Array.isArray(ms.phases) && ms.phases.length) ? ms.phases : C.DEFAULT_MILESTONES_SEED;

    const linksSection = document.getElementById('kickoff-links-wrap');
    const linksWrap = document.getElementById('kickoff-env-links');
    const items = [
      { label: t('kickoff.env_design', 'Pratinjau Desain'), url: U.sanitizeHttpUrl(urls.design) },
      { label: t('kickoff.env_staging', 'Halaman Uji Coba (Staging)'), url: U.sanitizeHttpUrl(urls.staging) },
      { label: t('kickoff.env_live', 'Website Resmi (Live)'), url: U.sanitizeHttpUrl(urls.live) },
      { label: t('kickoff.env_admin', 'Halaman Pengelola (Admin)'), url: U.sanitizeHttpUrl(urls.admin) }
    ].filter(x => x.url);

    if (linksSection) linksSection.classList.toggle('hidden', !items.length);
    linksWrap.innerHTML = items.length
      ? items.map(it =>
          '<div class="repeat-card" style="margin-bottom:0;">' +
            '<div class="hint" style="text-transform:uppercase; font-weight:700;">' + U.escapeHtml(it.label) + '</div>' +
            '<div style="margin-top:6px; word-break:break-all;">' +
              '<a href="' + U.escapeHtml(it.url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm">' + U.escapeHtml(t('kickoff.open_link', 'Buka Tautan')) + '</a>' +
              '<div class="hint" style="margin-top:6px;">' + U.escapeHtml(it.url) + '</div>' +
            '</div>' +
          '</div>'
        ).join('')
      : '';

    const statusBadge = st => {
      const label = U.escapeHtml(U.translateStatusLabel(st));
      if (st === 'DONE') return '<span class="badge badge-ok">' + label + '</span>';
      if (st === 'IN_PROGRESS') return '<span class="badge badge-warn">' + label + '</span>';
      return '<span class="badge badge-neutral">' + label + '</span>';
    };

    const msVis = getVisibleClientMilestones(data);
    const hasZeroMs = msVis.visible.some(item => /^\s*(?:tahap|fase|stage|phase|langkah|step)?\s*0(?:\b|$)/i.test(String((item.phase && item.phase.phase) || '')));
    const baseMsNum = hasZeroMs ? 0 : 1;
    const fallbackMsWord = isEn() ? 'Stage' : 'Tahap';
    const activePages = (data && data.active_pages) || {};
    const msHtml = msVis.visible.length
      ? msVis.visible.map((item, vIdx) => {
          const ph = item.phase;
          const effStatus = item.isDone ? 'DONE' : (item.isInProgress ? 'IN_PROGRESS' : 'PENDING');
          const phaseText = U.renumberPhaseLabel ? U.renumberPhaseLabel(ph.phase, baseMsNum + vIdx, fallbackMsWord) : (ph.phase || '');
          const phInvNo = String(ph.invoice_no || '').trim().toUpperCase();
          const phPageKey = String(ph.page_key || 'invoice').trim().toLowerCase() || 'invoice';
          const showInvBtn = Boolean(phInvNo && activePages[phPageKey] !== false && (phPageKey !== 'invoice' || activePages.invoice !== false));
          return '<div class="ms-step">' +
            '<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px;">' +
              '<div><strong>' + U.escapeHtml(phaseText) + '</strong> : ' + U.escapeHtml(ph.title) + '</div>' +
              '<div class="actions-row">' +
                (ph.termin_badge ? '<span class="badge badge-dark">' + U.escapeHtml(ph.termin_badge) + '</span>' : '') +
                (showInvBtn ? '<button type="button" class="btn btn-sm" data-open-inv-stage="' + U.escapeHtml(phInvNo) + '" data-open-inv-page="' + U.escapeHtml(phPageKey) + '">' + U.escapeHtml(isEn() ? 'Open Invoice' : 'Lihat Tagihan') + '</button>' : '') +
                statusBadge(effStatus) +
              '</div>' +
            '</div>' +
            ((ph.target_date || ph.notes)
              ? '<div class="hint" style="margin-top:6px;">' +
                  (ph.target_date ? 'Target: <strong>' + U.escapeHtml(U.formatDateDisplay(ph.target_date, '-')) + '</strong> | ' : '') +
                  U.escapeHtml(ph.notes || '') +
                '</div>'
              : '') +
          '</div>';
        }).join('') +
        (msVis.hiddenCount > 0
          ? '<div class="hint" style="margin-top:8px;">' +
              U.escapeHtml(isEn()
                ? ('Showing ' + msVis.visible.length + ' of ' + msVis.totalEnabled + ' active stages up to current progress. The next stage opens automatically once the current stage is approved or completed.')
                : ('Menampilkan ' + msVis.visible.length + ' dari ' + msVis.totalEnabled + ' tahapan aktif hingga progres saat ini. 1 tahapan berikutnya terbuka otomatis setelah tahap berjalan disetujui atau selesai.')) +
            '</div>'
          : '')
      : '<div class="hint">' + U.escapeHtml(isEn() ? 'No active project stages enabled yet.' : 'Belum ada tahapan proyek yang diaktifkan oleh pengembang.') + '</div>';

    document.getElementById('kickoff-milestones-list').innerHTML = msHtml;

    const notesWrap = document.getElementById('kickoff-margin-notes-wrap');
    const notesList = document.getElementById('kickoff-margin-notes-list');
    if (notesWrap && notesList) {
      const mNotes = Array.isArray(data && data.margin_notes) ? data.margin_notes : [];
      if (!mNotes.length) {
        notesWrap.classList.add('hidden');
        notesList.innerHTML = '';
      } else {
        notesWrap.classList.remove('hidden');
        notesList.innerHTML = mNotes.map(n =>
          '<div class="margin-note-item">' +
            '<div class="margin-note-meta">' +
              '<span class="badge badge-neutral">' + U.escapeHtml(n.tag || 'CATATAN') + '</span>' +
              '<span>' + U.escapeHtml(n.author || 'Studio') + (n.created_at ? ' | ' + U.escapeHtml(n.created_at) : '') + '</span>' +
            '</div>' +
            '<div style="white-space:pre-wrap;">' + U.escapeHtml(n.text || '') + '</div>' +
          '</div>'
        ).join('');
      }
    }
  }


  // Daftar hasil pekerjaan bersama: pengembang & klien sama-sama bisa
  // tambah, tampil sama di dua sisi, hapus hanya item sendiri. Item =
  // sudah disepakati tetapi belum tertulis di form, bukan tambahan.
  function sharedDeliverablesOf(data) {
    const cfg = (data && data.project_config) || {};
    return (Array.isArray(cfg.shared_deliverables) ? cfg.shared_deliverables : [])
      .filter(it => it && it.id && it.name);
  }

  function captureRevBaselineInputs() {
    const map = {};
    document.querySelectorAll('[data-rev-status]').forEach(el => {
      map[el.getAttribute('data-rev-status')] = { status: el.value, note: '' };
    });
    document.querySelectorAll('[data-rev-note]').forEach(el => {
      const k = el.getAttribute('data-rev-note');
      if (!map[k]) map[k] = { status: 'Pertahankan', note: '' };
      map[k].note = el.value;
    });
    return map;
  }

  function renderRevBaselineTable(data) {
    const cfg = (data && data.project_config) || {};
    const deliverables = Array.isArray(cfg.deliverables) ? cfg.deliverables : [];
    const shared = sharedDeliverablesOf(data);
    const prevInputs = captureRevBaselineInputs();
    const famLabel = U.familyDeliverableLabel ? U.familyDeliverableLabel(cfg.family, isEn()) : (isEn() ? 'Deliverables' : 'Hasil Pekerjaan');
    const titleEl = document.querySelector('#page-revisi [data-i18n="rev.table_title"]');
    if (titleEl) titleEl.textContent = (isEn() ? 'Review: ' : 'Evaluasi Daftar ') + famLabel;
    const sharedLabelEl = document.getElementById('rev-shared-label');
    if (sharedLabelEl) sharedLabelEl.textContent = famLabel + (isEn() ? ' Not Written Yet' : ' yang Belum Tertulis');
    const sharedInput = document.getElementById('rev-shared-input');
    if (sharedInput && U.familyDeliverablePlaceholder) {
      sharedInput.placeholder = U.familyDeliverablePlaceholder(cfg.family, isEn());
    }
    const decisionCell = (code) =>
      '<td data-label="' + U.escapeHtml(tl('Keputusan Klien')) + '"><select class="table-input" aria-label="Keputusan ' + U.escapeHtml(code) + '" data-rev-status="' + U.escapeHtml(code) + '">' +
        '<option value="Pertahankan">' + U.escapeHtml(tl('Pertahankan')) + '</option>' +
        '<option value="Revisi">' + U.escapeHtml(tl('Perlu Revisi')) + '</option>' +
        '<option value="Nonaktifkan">' + U.escapeHtml(tl('Batalkan')) + '</option>' +
      '</select></td>' +
      '<td data-label="' + U.escapeHtml(tl('Catatan Penyesuaian')) + '"><input type="text" class="table-input" aria-label="Catatan ' + U.escapeHtml(code) + '" data-rev-note="' + U.escapeHtml(code) + '" placeholder="' + U.escapeHtml(tl('Catatan penyesuaian...')) + '"></td>';
    const baselineRows = deliverables.map(f =>
      '<tr>' +
        '<td data-label="' + U.escapeHtml(tl('Kode')) + '"><code>' + U.escapeHtml(f.code) + '</code></td>' +
        '<td data-label="' + U.escapeHtml(famLabel) + '">' + U.escapeHtml(f.name) + '</td>' +
        decisionCell(f.code) +
      '</tr>'
    ).join('');
    const sharedRows = shared.map(it => {
      const byClient = it.added_by === 'client';
      const byLabel = byClient
        ? (isEn() ? 'Added by you (client)' : 'Ditambah klien')
        : (isEn() ? 'Added by our team' : 'Ditambah tim kami');
      const delBtn = byClient && !isPreviewMode()
        ? ' <button type="button" class="btn btn-sm btn-danger shared-deliv-del" data-shared-del="' + U.escapeHtml(it.id) + '">' + U.escapeHtml(isEn() ? 'Delete' : 'Hapus') + '</button>'
        : '';
      return '<tr data-shared-row="' + U.escapeHtml(it.id) + '">' +
        '<td data-label="' + U.escapeHtml(tl('Kode')) + '"><span class="badge badge-warn">' + U.escapeHtml(isEn() ? 'Not written in the form yet' : 'Belum tertulis di form') + '</span></td>' +
        '<td data-label="' + U.escapeHtml(famLabel) + '">' + U.escapeHtml(it.name) +
          ' <span class="shared-deliv-badges"><span class="badge badge-neutral">' + U.escapeHtml(byLabel) + '</span>' + delBtn + '</span></td>' +
        decisionCell(it.id) +
      '</tr>';
    }).join('');
    const tbody = document.getElementById('rev-baseline-tbody');
    if (!tbody) return;
    tbody.innerHTML = (baselineRows + sharedRows) ||
      '<tr><td colspan="4" class="hint">' + U.escapeHtml(tl('Belum ada daftar hasil pekerjaan. Gunakan bagian permintaan perubahan di bawah.')) + '</td></tr>';
    // Pulihkan keputusan/catatan yang sedang diisi agar auto-refresh
    // tidak menghapus ketikan klien.
    Object.keys(prevInputs).forEach(code => {
      const sEl = U.findByAttrValue(document, 'data-rev-status', code);
      const nEl = U.findByAttrValue(document, 'data-rev-note', code);
      if (sEl && prevInputs[code].status) sEl.value = prevInputs[code].status;
      if (nEl) nEl.value = prevInputs[code].note || '';
    });
    applyClientPageReadOnly('revisi', data || Api.HubState.portalData);
  }

  function diffSharedDeliverables(prevData, nextData, ownRole) {
    const prev = sharedDeliverablesOf(prevData);
    const next = sharedDeliverablesOf(nextData);
    const prevIds = new Set(prev.map(x => x.id));
    const nextIds = new Set(next.map(x => x.id));
    return {
      added: next.filter(x => !prevIds.has(x.id) && x.added_by !== ownRole),
      removed: prev.filter(x => !nextIds.has(x.id) && x.added_by !== ownRole),
      changed: JSON.stringify(prev) !== JSON.stringify(next)
    };
  }

  function notifySharedDeliverableDiff(diff, otherLabel) {
    if (!diff || (!diff.added.length && !diff.removed.length)) return;
    const parts = [];
    diff.added.forEach(it => parts.push((isEn() ? 'added' : 'menambahkan') + ' "' + it.name + '"'));
    diff.removed.forEach(it => parts.push((isEn() ? 'removed' : 'menghapus') + ' "' + it.name + '"'));
    U.showToast(otherLabel + ' ' + parts.join(', ') + (isEn() ? ' on the shared deliverables list.' : ' pada daftar hasil pekerjaan bersama.'));
  }

  async function addSharedDeliverableClient(restoreItem) {
    if (isClientPageReadOnly('revisi')) { U.showToast(isEn() ? 'This stage is finished and read-only.' : 'Tahap ini sudah selesai dan hanya-baca.'); return; }
    if (isPreviewMode()) { U.showToast(isEn() ? 'Developer preview mode is read-only.' : 'Mode pratinjau pengembang bersifat hanya-baca.'); return; }
    const input = document.getElementById('rev-shared-input');
    const name = restoreItem ? restoreItem.name : String((input && input.value) || '').trim();
    if (name.length < 3) {
      U.showToast(isEn() ? 'Write the deliverable name first (min. 3 characters).' : 'Tulis dulu nama hasil pekerjaannya (minimal 3 karakter).');
      if (input) input.focus();
      return;
    }
    const btn = document.getElementById('btn-add-shared-deliv');
    try {
      const res = await U.withButtonLock(btn, isEn() ? 'Adding...' : 'Menambah...', () => Api.apiCall('addSharedDeliverable', {
        clientToken: Api.getClientToken(Api.HubState.accessToken),
        name,
        restoreId: restoreItem ? restoreItem.id : ''
      }, 'POST'));
      if (!res || !res.ok) {
        U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to add deliverable.' : 'Gagal menambahkan hasil pekerjaan.'));
        return;
      }
      if (!Api.HubState.portalData.project_config) Api.HubState.portalData.project_config = {};
      Api.HubState.portalData.project_config.shared_deliverables = res.shared_deliverables || [];
      if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
      lastClientSyncCheckAt = Date.now();
      if (input && !restoreItem) input.value = '';
      renderRevBaselineTable(Api.HubState.portalData);
      U.showToast(isEn()
        ? ('Added "' + name + '". Our team sees the same list automatically.')
        : ('"' + name + '" ditambahkan. Tim kami melihat daftar yang sama secara otomatis.'));
    } catch (err) {
      U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
    }
  }

  async function deleteSharedDeliverableClient(itemId, triggerBtn) {
    if (isClientPageReadOnly('revisi')) return;
    const items = sharedDeliverablesOf(Api.HubState.portalData);
    const item = items.find(x => x.id === itemId);
    if (!item) return;
    await U.openConfirmModal({
      title: isEn() ? 'Delete this deliverable?' : 'Hapus hasil pekerjaan ini?',
      desc: isEn()
        ? ('"' + item.name + '" will be removed from the shared list for you and our team. You can undo right after.')
        : ('"' + item.name + '" akan dihapus dari daftar bersama untuk Anda dan tim kami. Masih bisa diurungkan setelahnya.'),
      okLabel: isEn() ? 'Yes, delete' : 'Ya, hapus',
      danger: true,
      onConfirm: async () => {
        try {
          const res = await U.withButtonLock(triggerBtn, isEn() ? 'Deleting...' : 'Menghapus...', () => Api.apiCall('deleteSharedDeliverable', {
            clientToken: Api.getClientToken(Api.HubState.accessToken),
            itemId
          }, 'POST'));
          if (!res || !res.ok) {
            U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete.' : 'Gagal menghapus.'));
            return;
          }
          Api.HubState.portalData.project_config.shared_deliverables = res.shared_deliverables || [];
          if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
          lastClientSyncCheckAt = Date.now();
          renderRevBaselineTable(Api.HubState.portalData);
          U.showToast(
            isEn() ? ('"' + item.name + '" deleted.') : ('"' + item.name + '" dihapus.'),
            { actionLabel: isEn() ? 'Undo' : 'Urungkan', durationMs: 8000, onAction: () => addSharedDeliverableClient(item) }
          );
        } catch (err) {
          U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
        }
      }
    });
  }

  function renderDynamicProjectConfig(data) {
    const cfg = (data && data.project_config) ? data.project_config : {};
    const inScope = Array.isArray(cfg.in_scope) ? cfg.in_scope : [];
    const outScope = Array.isArray(cfg.out_scope) ? cfg.out_scope : [];
    const deliverables = Array.isArray(cfg.deliverables) ? cfg.deliverables : [];
    const chk = cfg.checklists || {};

    document.getElementById('prop-scope-in-list').innerHTML = inScope.length
      ? inScope.map(x => '<li>' + U.escapeHtml(x) + '</li>').join('')
      : '<li>' + U.escapeHtml(tl('Sesuai ringkasan kesepakatan proyek.')) + '</li>';
    document.getElementById('prop-scope-out-list').innerHTML = outScope.length
      ? outScope.map(x => '<li>' + U.escapeHtml(x) + '</li>').join('')
      : '<li>' + U.escapeHtml(tl('Pekerjaan di luar kesepakatan tertulis Proposal ini.')) + '</li>';

    const scopeGrid = document.querySelector('#page-proposal .scope-grid');
    if (scopeGrid && Array.isArray(cfg.scope_field_order)) {
      const inBox = document.getElementById('prop-scope-in-list') && document.getElementById('prop-scope-in-list').closest('.card-subtle');
      const outBox = document.getElementById('prop-scope-out-list') && document.getElementById('prop-scope-out-list').closest('.card-subtle');
      const idxIn = cfg.scope_field_order.indexOf('adm-cfg-in-scope');
      const idxOut = cfg.scope_field_order.indexOf('adm-cfg-out-scope');
      if (inBox && outBox && idxOut !== -1 && (idxIn === -1 || idxOut < idxIn)) {
        scopeGrid.appendChild(outBox);
        scopeGrid.appendChild(inBox);
      } else if (inBox && outBox) {
        scopeGrid.appendChild(inBox);
        scopeGrid.appendChild(outBox);
      }
    }

    renderRevBaselineTable(data);

    // Family-aware data page: block titles, checklist labels and the intake
    // brief answers follow the service family, not the generic web template.
    const FAMILY_DATA_TITLES = {
      acara: { brand_identity: 'Identitas Acara & Penyelenggara', copy_services: 'Topik, Audiens & Rundown', visual_assets: 'Materi, Logo & Dokumen Acara' },
      keamanan: { brand_identity: 'Identitas Organisasi & Kontak Teknis', copy_services: 'Aset, Akses & Temuan Awal', visual_assets: 'Dokumen & Bukti Pendukung' },
      ai_data: { brand_identity: 'Identitas Organisasi & Kontak', copy_services: 'Dataset, Rubrik & Kebutuhan AI', visual_assets: 'File Data & Dokumen Pendukung' },
      visibilitas: { brand_identity: 'Identitas Bisnis & Website', copy_services: 'Keyword, Kompetitor & Konten', visual_assets: 'Aset & Dokumen Pendukung' },
      retainer: { brand_identity: 'Identitas Bisnis & Sistem', copy_services: 'Kebutuhan Rutin & Prioritas', visual_assets: 'Akses & Dokumen Pendukung' },
      konten: { brand_identity: 'Identitas Brand & Kontak', copy_services: 'Konsep, Naskah & Referensi', visual_assets: 'Aset Brand, Logo & File Sumber' }
    };
    const FAMILY_CHECKLISTS = {
      acara: { uat: 'Materi dan rundown acara diperiksa bersama', golive: 'Kesiapan hari-H dikonfirmasi bersama', bast: 'Materi dan dokumentasi acara diterima klien' },
      keamanan: { uat: 'Temuan dan rekomendasi keamanan diperiksa bersama', golive: 'Perbaikan prioritas dikonfirmasi bersama', bast: 'Laporan keamanan diterima klien' },
      ai_data: { uat: 'Hasil AI/dataset diperiksa bersama dan sesuai rubrik', golive: 'Hasil akhir siap dipakai dikonfirmasi bersama', bast: 'Dataset dan laporan diterima klien' },
      visibilitas: { uat: 'Temuan audit SEO/GEO diperiksa bersama', golive: 'Rekomendasi prioritas dikonfirmasi bersama', bast: 'Laporan audit diterima klien' },
      retainer: { uat: 'Laporan periode ini diperiksa bersama', golive: 'Kebutuhan periode berikutnya dikonfirmasi', bast: 'Laporan bulanan diterima klien' },
      konten: { uat: 'Preview konten diperiksa bersama (revisi maks 2x)', golive: 'File final siap diterbitkan dikonfirmasi', bast: 'File final konten diterima klien' }
    };
    const famKey = String(cfg.family || '').trim();
    const famTitles = FAMILY_DATA_TITLES[famKey] || null;
    const famChk = FAMILY_CHECKLISTS[famKey] || null;
    const GENERIC_CHK = 'Hasil layanan diperiksa bersama dan sesuai ruang lingkup';
    const mapChkItems = (items, kind) => (Array.isArray(items) ? items : []).map(item => {
      const s = String(item || '');
      if (!famChk) return s;
      if (s === GENERIC_CHK) return famChk.uat;
      if (/^Hasil layanan diterima klien$/.test(s)) return famChk.bast;
      return s;
    });

    const formEl = document.getElementById('client-intake-form');
    if (formEl) {
      // Intake brief answers forwarded into the project: show read-only at top
      // of the data page so clients never re-type what they already sent.
      formEl.querySelectorAll('[data-brief-answers="1"]').forEach(el => el.remove());
      const briefAnswers = (cfg.brief_answers && typeof cfg.brief_answers === 'object') ? cfg.brief_answers : {};
      const briefKeys = Object.keys(briefAnswers).filter(k => String(briefAnswers[k] || '').trim());
      if (briefKeys.length) {
        const sec = document.createElement('div');
        sec.className = 'card-subtle';
        sec.setAttribute('data-brief-answers', '1');
        sec.innerHTML = '<h2 class="font-display" style="font-size:15px; margin:0 0 8px;">' +
          U.escapeHtml(isEn() ? 'From Your Initial Brief' : 'Dari Brief Awal Anda') + '</h2>' +
          '<div class="hint" style="margin-bottom:10px;">' + U.escapeHtml(isEn() ? 'Already received at intake — just complete or correct the sections below.' : 'Sudah kami terima saat pengajuan — tinggal lengkapi atau koreksi bagian di bawah.') + '</div>' +
          '<ul style="margin:0; padding-left:18px;">' +
          briefKeys.map(k => '<li><strong>' + U.escapeHtml(tl(k)) + ':</strong> ' + U.escapeHtml(briefAnswers[k]) + '</li>').join('') +
          '</ul>';
        formEl.insertBefore(sec, formEl.firstChild);
      }
      formEl.querySelectorAll('[data-custom-data-block="1"]').forEach(el => el.remove());
      const customList = Array.isArray(cfg.custom_data_blocks) ? cfg.custom_data_blocks : [];
      customList.forEach(blk => {
        if (!blk || !blk.key || blk.active === false) return;
        const sec = document.createElement('div');
        sec.className = 'card-subtle';
        sec.setAttribute('data-modular-block', blk.key);
        sec.setAttribute('data-custom-data-block', '1');
        const fid = 'f-' + blk.key;
        sec.innerHTML =
          '<h2 class="font-display" style="font-size:15px; margin:0 0 8px;">' + U.escapeHtml(tl(blk.title || blk.key)) + '</h2>' +
          (blk.desc ? '<div class="hint" style="margin-bottom:10px;">' + U.escapeHtml(blk.desc) + '</div>' : '') +
          '<div class="field"><label for="' + U.escapeHtml(fid) + '">' + U.escapeHtml(isEn() ? 'Details / Notes' : 'Isian / Keterangan') + '</label>' +
          '<textarea id="' + U.escapeHtml(fid) + '" name="' + U.escapeHtml('CUSTOM_BLOCK_' + blk.key) + '" placeholder="' + U.escapeHtml(blk.desc || (isEn() ? 'Fill information here...' : 'Isi keterangan di sini...')) + '"></textarea></div>';
        formEl.appendChild(sec);
      });

      const activeBlocks = Array.isArray(cfg.data_blocks) && cfg.data_blocks.length
        ? cfg.data_blocks
        : ['brand_identity', 'visual_assets'];
      const orderBlocks = Array.isArray(cfg.data_block_order) ? cfg.data_block_order : [];
      const blockMap = {};
      formEl.querySelectorAll('[data-modular-block]').forEach(el => {
        const bid = el.getAttribute('data-modular-block');
        if (bid) blockMap[bid] = el;
      });
      const seenBlocks = {};
      orderBlocks.forEach(bid => {
        if (blockMap[bid] && !seenBlocks[bid]) {
          formEl.appendChild(blockMap[bid]);
          seenBlocks[bid] = true;
        }
      });
      Object.keys(blockMap).forEach(bid => {
        if (!seenBlocks[bid]) formEl.appendChild(blockMap[bid]);
      });
      formEl.querySelectorAll('[data-modular-block]').forEach(el => {
        const bid = el.getAttribute('data-modular-block');
        el.classList.toggle('hidden', activeBlocks.indexOf(bid) === -1);
      });
      let visBlockNum = 0;
      formEl.querySelectorAll('[data-modular-block]').forEach(el => {
        const headEl = el.querySelector(':scope > h2, :scope > summary');
        if (!headEl) return;
        if (!headEl.dataset.origTitle) {
          headEl.dataset.origTitle = U.stripOrderPrefix ? U.stripOrderPrefix(headEl.textContent) : headEl.textContent.trim();
        }
        const famTitle = famTitles && famTitles[el.getAttribute('data-modular-block')];
        const blockTitle = tl(famTitle || headEl.dataset.origTitle);
        if (!el.classList.contains('hidden')) {
          visBlockNum += 1;
          headEl.textContent = visBlockNum + '. ' + blockTitle;
        } else {
          headEl.textContent = blockTitle;
        }
      });
    }

    const uatDes = Array.isArray(chk.uat_design) ? chk.uat_design : [];
    document.getElementById('uat-design-tbody').innerHTML = uatDes.length
      ? uatDes.map(d =>
          '<tr>' +
            '<td data-label="' + U.escapeHtml(tl('Aspek Visual')) + '">' + U.escapeHtml(d.label) + '</td>' +
            '<td data-label="Status"><select class="table-input" aria-label="Status ' + U.escapeHtml(d.id) + '" data-uat-des-status="' + U.escapeHtml(d.id) + '">' +
              '<option value="Belum Diperiksa">' + U.escapeHtml(tl('Belum Diperiksa')) + '</option>' +
              '<option value="Setuju">' + U.escapeHtml(tl('Setuju')) + '</option>' +
              '<option value="Revisi">' + U.escapeHtml(tl('Perlu Revisi')) + '</option>' +
            '</select></td>' +
            '<td data-label="' + U.escapeHtml(tl('Catatan')) + '"><input type="text" class="table-input" aria-label="Catatan ' + U.escapeHtml(d.id) + '" data-uat-des-note="' + U.escapeHtml(d.id) + '" placeholder="' + U.escapeHtml(tl('Catatan...')) + '"></td>' +
          '</tr>'
        ).join('')
      : '<tr><td colspan="3" class="hint">Tidak ada checklist desain tambahan.</td></tr>';

    const uatCases = (Array.isArray(chk.uat_cases) ? chk.uat_cases : []).map(c =>
      (famChk && c && c.label === GENERIC_CHK) ? Object.assign({}, c, { label: famChk.uat }) : c);
    document.getElementById('uat-cases-tbody').innerHTML = uatCases.length
      ? uatCases.map(c =>
          '<tr>' +
            '<td data-label="Kode Uji"><code>' + U.escapeHtml(c.id) + '</code></td>' +
            '<td data-label="Hal yang Diuji">' + U.escapeHtml(c.label) + '</td>' +
            '<td data-label="Hasil Uji"><select class="table-input" aria-label="Hasil ' + U.escapeHtml(c.id) + '" data-uat-case-status="' + U.escapeHtml(c.id) + '">' +
              '<option value="PENDING">Belum Diuji</option>' +
              '<option value="PASS">Berhasil (Lolos)</option>' +
              '<option value="FAIL">Perlu Perbaikan (Gagal)</option>' +
            '</select></td>' +
            '<td data-label="' + U.escapeHtml(tl('Catatan')) + '"><input type="text" class="table-input" aria-label="Catatan ' + U.escapeHtml(c.id) + '" data-uat-case-note="' + U.escapeHtml(c.id) + '" placeholder="' + U.escapeHtml(tl('Catatan...')) + '"></td>' +
          '</tr>'
        ).join('')
      : '<tr><td colspan="4" class="hint">' + U.escapeHtml(isEn() ? 'The studio has not added any test items yet.' : 'Daftar hal yang diuji belum ditambahkan oleh tim studio.') + '</td></tr>';

    const goliveWrap = document.getElementById('golive-checklist-wrap');
    const goliveItems = mapChkItems(chk.golive, 'golive');
    if (goliveItems.length) {
      goliveWrap.innerHTML = goliveItems.map((item, idx) =>
        '<label class="check-label" for="gl-chk-' + idx + '">' +
          '<input type="checkbox" id="gl-chk-' + idx + '" data-golive-check="' + idx + '">' +
          '<span>' + U.escapeHtml(tl(item)) + '</span>' +
        '</label>'
      ).join('');
    } else {
      U.renderEmptyState(goliveWrap, {
        illus: 'empty',
        title: isEn() ? 'No launch checklist yet' : 'Belum ada daftar periksa peluncuran',
        desc: isEn() ? 'You can still enter the website address and send your launch-readiness confirmation.' : 'Anda tetap dapat mengisi alamat website dan mengirim konfirmasi kesiapan peluncuran.'
      });
    }

    const bastWrap = document.getElementById('bast-checklist-wrap');
    const bastItems = mapChkItems(chk.bast, 'bast')
      .concat(U.addonChecklistItems((data.project_config || {}).addon_offer, isEn()));
    if (bastItems.length) {
      bastWrap.innerHTML = bastItems.map((item, idx) =>
        '<label class="check-label" for="bast-chk-' + idx + '">' +
          '<input type="checkbox" id="bast-chk-' + idx + '" data-bast-check="' + idx + '">' +
          '<span>' + U.escapeHtml(tl(item)) + '</span>' +
        '</label>'
      ).join('');
    } else {
      U.renderEmptyState(bastWrap, {
        illus: 'empty',
        title: isEn() ? 'No handover checklist yet' : 'Belum ada daftar periksa serah terima',
        desc: isEn() ? 'Complete the recipient name and digital signature to finish the handover.' : 'Lengkapi nama penerima dan tanda tangan digital untuk menyelesaikan serah terima.'
      });
    }
    applyAllClientReadOnlyStates(data || Api.HubState.portalData);
  }

  function renderCrAndDataDynamicLists() {
    const canDelCrAdd = Api.HubState.crAdd.length > 1 || Api.HubState.crAdd.some(x => String(x.name || '').trim() || String(x.need || '').trim());
    document.getElementById('rev-add-list').innerHTML = Api.HubState.crAdd.map((r, i) =>
      '<div class="repeat-card"><div class="repeat-head"><strong>+ Tambah Fitur #' + (i + 1) + '</strong>' +
      (canDelCrAdd ? '<button type="button" class="btn btn-sm btn-danger" data-rm-dyn="crAdd:' + i + '">Hapus</button>' : '') +
      '</div><div class="grid-2">' +
      '<div class="field"><label for="cr-add-name-' + i + '">Nama Fitur / Permintaan Baru</label><input id="cr-add-name-' + i + '" type="text" value="' + U.escapeHtml(r.name) + '" data-dyn-arr="crAdd" data-dyn-idx="' + i + '" data-dyn-key="name"></div>' +
      '<div class="field"><label for="cr-add-prio-' + i + '">Prioritas</label><select id="cr-add-prio-' + i + '" data-dyn-arr="crAdd" data-dyn-idx="' + i + '" data-dyn-key="priority">' +
        ['Prioritas Tinggi', 'Fase Berikutnya'].map(o => '<option' + (r.priority === o ? ' selected' : '') + '>' + o + '</option>').join('') +
      '</select></div>' +
      '<div class="field col-span-2"><label for="cr-add-need-' + i + '">Alasan &amp; Detail Kebutuhan</label><input id="cr-add-need-' + i + '" type="text" value="' + U.escapeHtml(r.need) + '" data-dyn-arr="crAdd" data-dyn-idx="' + i + '" data-dyn-key="need"></div>' +
      '</div></div>'
    ).join('');

    const canDelCrRem = Api.HubState.crRemove.length > 1 || Api.HubState.crRemove.some(x => String(x.code || '').trim() || String(x.reason || '').trim());
    document.getElementById('rev-remove-list').innerHTML = Api.HubState.crRemove.map((r, i) =>
      '<div class="repeat-card"><div class="repeat-head"><strong>- Kurangi Fitur #' + (i + 1) + '</strong>' +
      (canDelCrRem ? '<button type="button" class="btn btn-sm btn-danger" data-rm-dyn="crRemove:' + i + '">Hapus</button>' : '') +
      '</div><div class="grid-2">' +
      '<div class="field"><label for="cr-rem-code-' + i + '">Kode / Nama Fitur</label><input id="cr-rem-code-' + i + '" type="text" value="' + U.escapeHtml(r.code) + '" data-dyn-arr="crRemove" data-dyn-idx="' + i + '" data-dyn-key="code"></div>' +
      '<div class="field"><label for="cr-rem-reason-' + i + '">Alasan</label><input id="cr-rem-reason-' + i + '" type="text" value="' + U.escapeHtml(r.reason) + '" data-dyn-arr="crRemove" data-dyn-idx="' + i + '" data-dyn-key="reason"></div>' +
      '</div></div>'
    ).join('');

    const canDelCrRev = Api.HubState.crRevise.length > 1 || Api.HubState.crRevise.some(x => String(x.module || '').trim() || String(x.asIs || '').trim() || String(x.toBe || '').trim());
    document.getElementById('rev-revise-list').innerHTML = Api.HubState.crRevise.map((r, i) =>
      '<div class="repeat-card"><div class="repeat-head"><strong>~ Revisi Fungsi #' + (i + 1) + '</strong>' +
      (canDelCrRev ? '<button type="button" class="btn btn-sm btn-danger" data-rm-dyn="crRevise:' + i + '">Hapus</button>' : '') +
      '</div><div class="grid-3">' +
      '<div class="field"><label for="cr-rev-mod-' + i + '">Bagian / Halaman</label><input id="cr-rev-mod-' + i + '" type="text" value="' + U.escapeHtml(r.module) + '" data-dyn-arr="crRevise" data-dyn-idx="' + i + '" data-dyn-key="module"></div>' +
      '<div class="field"><label for="cr-rev-asis-' + i + '">Kondisi Saat Ini</label><input id="cr-rev-asis-' + i + '" type="text" value="' + U.escapeHtml(r.asIs) + '" data-dyn-arr="crRevise" data-dyn-idx="' + i + '" data-dyn-key="asIs"></div>' +
      '<div class="field"><label for="cr-rev-tobe-' + i + '">Perubahan Diinginkan</label><input id="cr-rev-tobe-' + i + '" type="text" value="' + U.escapeHtml(r.toBe) + '" data-dyn-arr="crRevise" data-dyn-idx="' + i + '" data-dyn-key="toBe"></div>' +
      '</div></div>'
    ).join('');

    const canDelSitemap = Api.HubState.sitemapRows.length > 1 || Api.HubState.sitemapRows.some(x => String(x.page || '').trim() || String(x.goal || '').trim() || String(x.cta || '').trim());
    document.getElementById('data-sitemap-list').innerHTML = Api.HubState.sitemapRows.map((r, i) =>
      '<div class="repeat-card"><div class="repeat-head"><strong>Halaman #' + (i + 1) + '</strong>' +
      (canDelSitemap ? '<button type="button" class="btn btn-sm btn-danger" data-rm-dyn="sitemapRows:' + i + '">Hapus</button>' : '') +
      '</div><div class="grid-3">' +
      '<div class="field"><label for="sm-page-' + i + '">Nama Halaman / Menu</label><input id="sm-page-' + i + '" type="text" value="' + U.escapeHtml(r.page) + '" data-dyn-arr="sitemapRows" data-dyn-idx="' + i + '" data-dyn-key="page"></div>' +
      '<div class="field"><label for="sm-goal-' + i + '">Konten Utama</label><input id="sm-goal-' + i + '" type="text" value="' + U.escapeHtml(r.goal) + '" data-dyn-arr="sitemapRows" data-dyn-idx="' + i + '" data-dyn-key="goal"></div>' +
      '<div class="field"><label for="sm-cta-' + i + '">Tombol CTA</label><input id="sm-cta-' + i + '" type="text" value="' + U.escapeHtml(r.cta) + '" data-dyn-arr="sitemapRows" data-dyn-idx="' + i + '" data-dyn-key="cta"></div>' +
      '</div></div>'
    ).join('');

    const canDelServices = Api.HubState.copyServices.length > 1 || Api.HubState.copyServices.some(x => String(x.title || '').trim() || String(x.summary || '').trim());
    document.getElementById('data-services-list').innerHTML = Api.HubState.copyServices.map((r, i) =>
      '<div class="repeat-card"><div class="repeat-head"><strong>Layanan / Produk #' + (i + 1) + '</strong>' +
      (canDelServices ? '<button type="button" class="btn btn-sm btn-danger" data-rm-dyn="copyServices:' + i + '">Hapus</button>' : '') +
      '</div><div class="grid-2">' +
      '<div class="field"><label for="cs-title-' + i + '">Nama Layanan / Produk</label><input id="cs-title-' + i + '" type="text" value="' + U.escapeHtml(r.title) + '" data-dyn-arr="copyServices" data-dyn-idx="' + i + '" data-dyn-key="title"></div>' +
      '<div class="field"><label for="cs-sum-' + i + '">Deskripsi Singkat &amp; Keunggulan</label><input id="cs-sum-' + i + '" type="text" value="' + U.escapeHtml(r.summary) + '" data-dyn-arr="copyServices" data-dyn-idx="' + i + '" data-dyn-key="summary"></div>' +
      '</div></div>'
    ).join('');
    applyClientPageReadOnly('revisi');
    applyClientPageReadOnly('data');
  }

  // Kelengkapan data: persen keseluruhan + checklist per bagian formulir,
  // supaya klien tahu persis bagian mana yang belum terisi (bukan cuma angka).
  function computeDataCompleteness() {
    const form = document.getElementById('client-intake-form');
    if (!form) return { filled: 0, total: 0, pct: 0, sections: [] };
    const inputs = Array.from(form.querySelectorAll('input[name], textarea[name], input[data-dyn-arr]')).filter(el => !el.closest('[data-modular-block].hidden'));
    const filled = inputs.filter(el => String(el.value || '').trim().length > 0).length;
    const byBlock = new Map();
    inputs.forEach(el => {
      const block = el.closest('[data-modular-block]');
      const key = block ? (block.getAttribute('data-modular-block') || 'lainnya') : 'lainnya';
      if (!byBlock.has(key)) {
        let title = '';
        if (block) {
          const head = block.querySelector(':scope > h2, :scope > summary, h2, summary');
          title = head ? String(head.textContent || '').trim().replace(/\s+/g, ' ') : '';
        }
        byBlock.set(key, { key, title: title || (isEn() ? 'Other details' : 'Data lainnya'), filled: 0, total: 0 });
      }
      const sec = byBlock.get(key);
      sec.total += 1;
      if (String(el.value || '').trim().length > 0) sec.filled += 1;
    });
    return {
      filled,
      total: inputs.length,
      pct: inputs.length ? Math.round((filled / inputs.length) * 100) : 0,
      sections: Array.from(byBlock.values()).filter(sec => sec.total > 0)
    };
  }

  function updateDataProgress() {
    const form = document.getElementById('client-intake-form');
    if (!form) return;
    const comp = computeDataCompleteness();
    const bar = document.getElementById('data-progress-fill');
    const lbl = document.getElementById('data-progress-label');
    if (bar) bar.style.width = comp.pct + '%';
    if (lbl) {
      lbl.textContent = isEn()
        ? ('Data completeness: ' + comp.pct + '% (' + comp.filled + ' of ' + comp.total + ' active fields filled)')
        : ('Kelengkapan data: ' + comp.pct + '% (' + comp.filled + ' dari ' + comp.total + ' kolom aktif terisi)');
    }
    const chk = document.getElementById('data-progress-checklist');
    if (chk) {
      if (!comp.total) { chk.innerHTML = ''; return; }
      const items = comp.sections.map(sec => {
        const done = sec.filled >= sec.total;
        const mark = done ? '\u2713' : '\u25CB';
        return '<span style="display:inline-block; margin:0 12px 4px 0;">' + mark + ' ' +
          U.escapeHtml(sec.title) + ' <strong>' + sec.filled + '/' + sec.total + '</strong></span>';
      }).join('');
      const note = comp.pct >= 100
        ? (isEn() ? 'All active fields are filled. You can submit, or save a draft first to double-check.'
                  : 'Semua kolom aktif sudah terisi. Silakan kirim, atau simpan draf dulu untuk memeriksa ulang.')
        : (isEn() ? 'Empty fields can be completed gradually — save a draft so nothing is lost. Sections marked \u25CB still have empty fields.'
                  : 'Kolom kosong boleh dilengkapi bertahap — simpan draf agar tidak hilang. Bagian bertanda \u25CB masih ada kolom kosongnya.');
      chk.innerHTML = items + '<div style="margin-top:2px;">' + U.escapeHtml(note) + '</div>';
    }
  }

  function renderClientAssetsList() {
    const wrap = document.getElementById('client-uploaded-assets-list');
    if (!wrap) return;
    const assets = (Api.HubState.portalData && Array.isArray(Api.HubState.portalData.assets)) ? Api.HubState.portalData.assets : [];
    if (!assets.length) {
      U.renderEmptyState(wrap, {
        illus: 'empty',
        title: t('data.assets_empty_title', 'Belum ada berkas aset'),
        desc: t('data.assets_empty_desc', 'Unggah logo, foto produk, atau dokumen pendukung ke folder Google Drive proyek.')
      });
      return;
    }
    const readOnly = isClientPageReadOnly('data');
    wrap.innerHTML = assets.map(a => {
      const canManage = !readOnly && a.category !== 'deliverable' && a.category !== 'payment_proof';
      const isEditing = editingClientAssetId && editingClientAssetId === a.asset_id;
      const safeName = a.file_name || t('common.file', 'Berkas');
      const catOpts = [
        { val: 'logo', lbl: t('cat.logo', 'Logo Brand') },
        { val: 'photo', lbl: t('cat.photo', 'Foto Produk / Tim') },
        { val: 'document', lbl: t('cat.document', 'Dokumen / Katalog') },
        { val: 'general', lbl: t('cat.general', 'Berkas Umum') }
      ];
      const editFormHtml = (canManage && isEditing)
        ? '<div class="inline-edit-panel">' +
            '<div class="field" style="margin-bottom:8px;">' +
              '<label for="cli-ast-cat-' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(t('data.f_asset_cat', 'Kategori Berkas')) + '</label>' +
              '<select id="cli-ast-cat-' + U.escapeHtml(a.asset_id) + '">' +
                catOpts.map(o => '<option value="' + o.val + '"' + ((a.category || 'general') === o.val ? ' selected' : '') + '>' + U.escapeHtml(o.lbl) + '</option>').join('') +
              '</select>' +
            '</div>' +
            '<div class="field" style="margin-bottom:8px;">' +
              '<label for="cli-ast-name-' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(isEn() ? 'File Name' : 'Nama Berkas') + '</label>' +
              '<input type="text" id="cli-ast-name-' + U.escapeHtml(a.asset_id) + '" value="' + U.escapeHtml(safeName) + '" maxlength="120">' +
            '</div>' +
            '<div class="actions-row">' +
              '<button type="button" class="btn btn-sm btn-primary" data-save-client-asset="' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(t('common.save_changes', 'Simpan Perubahan')) + '</button>' +
              '<button type="button" class="btn btn-sm" data-cancel-client-asset="' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(t('common.cancel', 'Batal')) + '</button>' +
            '</div>' +
          '</div>'
        : '';
      return '<div class="asset-card">' +
        '<div>' +
          '<div class="badge badge-neutral" style="margin-bottom:6px;">' + U.escapeHtml(U.translateAssetCategory(a.category)) + '</div>' +
          '<div style="font-size:13.5px; font-weight:600; word-break:break-all;">' + U.escapeHtml(safeName) + '</div>' +
          '<div class="hint" style="margin-top:6px;">' + U.escapeHtml(t('common.uploaded', 'Diunggah')) + ': ' + U.escapeHtml(a.uploaded_at || '-') + '</div>' +
          '<div style="margin-top:8px;"><span class="badge badge-ok">' + U.escapeHtml(t('common.saved_drive', 'Tersimpan di Drive')) + '</span></div>' +
          (canManage
            ? '<div class="asset-card-actions">' +
                '<button type="button" class="btn btn-sm" data-edit-client-asset="' + U.escapeHtml(a.asset_id) + '" aria-label="' + U.escapeHtml('Edit ' + safeName) + '">' + U.escapeHtml(t('common.edit', 'Edit')) + '</button>' +
                '<button type="button" class="btn btn-sm btn-danger" data-del-client-asset="' + U.escapeHtml(a.asset_id) + '" aria-label="' + U.escapeHtml((isEn() ? 'Delete ' : 'Hapus ') + safeName) + '">' + U.escapeHtml(t('common.remove', 'Hapus')) + '</button>' +
              '</div>'
            : '') +
          editFormHtml +
        '</div>' +
      '</div>';
    }).join('');
    applyClientPageReadOnly('data');
  }

  // Penjelasan proposal dengan bahasa sederhana: masa berlaku, DP, perubahan
  // ruang lingkup. Wording DP kondisional ("bila tercantum") agar tidak
  // bertabrakan dengan model bayar keluarga lain (booking acara, retainer).
  function renderProposalPlainTerms(com) {
    const el = document.getElementById('proposal-plain-terms');
    if (!el) return;
    const en = isEn();
    const validityDays = U.clientNumbers(Api.HubState.portalData).proposal_validity_days;
    const validUntil = com && (com.proposal_valid_until || com.valid_until);
    const validity = validUntil
      ? (en ? ('this proposal and its price are valid until <strong>' + U.escapeHtml(U.formatDateDisplay(validUntil, String(validUntil))) + '</strong> (' + validityDays + ' days from issue). After that, price and schedule need re-confirmation before work starts.')
            : ('proposal &amp; harga ini berlaku sampai <strong>' + U.escapeHtml(U.formatDateDisplay(validUntil, String(validUntil))) + '</strong> (' + validityDays + ' hari sejak diterbitkan). Lewat dari itu, harga dan jadwal perlu dikonfirmasi ulang sebelum proyek dimulai.'))
      : (en ? 'this proposal and its price are valid for <strong>' + validityDays + ' days from the date it was issued</strong>. After that, price and schedule need re-confirmation before work starts.'
            : 'proposal &amp; harga ini berlaku <strong>' + validityDays + ' hari sejak diterbitkan</strong>. Lewat dari itu, harga dan jadwal perlu dikonfirmasi ulang sebelum proyek dimulai.');
    const bullets = en ? [
      '<strong>Validity:</strong> ' + validity,
      '<strong>DP (down payment)</strong>, where shown in the payment stages above, is a booking commitment, not an extra fee — it reduces the total package price. The work schedule starts counting once the DP is received; the rest is paid in the following stage(s).',
      '<strong>Scope changes:</strong> work outside the \u201cIncluded\u201d list is discussed first. If it adds time or cost, our team shares the estimate and it only proceeds after your written approval — no surprise charges.',
      '<strong>SOW</strong> means the written work agreement, i.e. this proposal document.'
    ] : [
      '<strong>Masa berlaku:</strong> ' + validity,
      '<strong>DP (uang muka)</strong>, bila tercantum pada tahap pembayaran di atas, adalah tanda jadi, bukan biaya tambahan — nilainya mengurangi total harga paket. Jadwal pengerjaan mulai dihitung setelah DP diterima; sisanya dibayar pada termin berikutnya.',
      '<strong>Perubahan ruang lingkup:</strong> pekerjaan di luar daftar \u201cPekerjaan yang Termasuk\u201d dibahas dulu. Bila menambah waktu/biaya, estimasinya disampaikan dan hanya dikerjakan setelah Anda setujui secara tertulis — tidak ada biaya siluman.',
      '<strong>SOW</strong> artinya kesepakatan kerja tertulis, yaitu dokumen proposal ini.'
    ];
    el.innerHTML = '<strong style="font-size:13.5px;">' + (en ? 'In plain terms' : 'Bahasa sederhananya') + '</strong>' +
      '<ul class="scope-list" style="margin-top:6px;">' + bullets.map(b => '<li>' + b + '</li>').join('') + '</ul>';
  }

  // Hint gerbang PIN: asal PIN, sesi dari pengaturan, jangan menebak/membagikan.
  function renderPinGateHint() {
    const el = document.getElementById('gate-pin-hint');
    if (!el) return;
    const sessionHours = U.clientNumbers(Api.HubState.portalMeta || Api.HubState.portalData).client_session_max_hours;
    el.textContent = isEn()
      ? 'Your PIN was sent together with this portal link (by email/WhatsApp from the studio) — please do not share it. Once the PIN is accepted, your portal session lasts up to ' + sessionHours + ' hours on this device; after that you will be asked for the PIN again. Forgot your PIN? Ask our team for a new one instead of guessing.'
      : 'PIN dikirim bersama tautan portal ini (lewat email/WhatsApp dari studio) — jangan bagikan ke orang lain. Setelah PIN benar, sesi portal berlaku maks. ' + sessionHours + ' jam di perangkat ini; sesudah itu Anda diminta memasukkan PIN lagi. Lupa PIN? Minta PIN baru ke tim kami, jangan coba-coba menebak.';
  }

  function renderClientProposalTerms(com) {
    const termsText = (com && com.payment_terms) || U.getDefaultPaymentTerms(isEn() ? 'en' : 'id');
    const html = U.renderPaymentTermsHtml(termsText, isEn() ? 'en' : 'id');
    const propTermsEl = document.getElementById('prop-payment-terms-text');
    if (propTermsEl) propTermsEl.innerHTML = html;
    const agreeTermsEl = document.getElementById('client-agree-terms');
    if (agreeTermsEl) agreeTermsEl.innerHTML = html;
    renderProposalPlainTerms(com || {});
  }

  // Paket panduan gratis + pilihan add-on berbayar (r190). Pilihan
  // hanya bisa diubah sebelum kesepakatan harga; sesudahnya tampil
  // sebagai catatan tercatat. Total = harga paket dasar + add-on.
  function renderClientAddonChoices(data, com, isAgreed) {
    const agreeCard = document.getElementById('client-price-agreement-card');
    if (!agreeCard) return;
    let wrap = document.getElementById('client-addon-choices');
    const offer = U.normalizeAddonOffer((data && data.project_config || {}).addon_offer);
    const offered = U.addonCatalog().filter(def => offer.items[def.key].offered && offer.items[def.key].price > 0);
    if (!offer.configured || (!offer.guide_included && !offered.length)) {
      if (wrap) wrap.remove();
      return;
    }
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'client-addon-choices';
      wrap.style.cssText = 'margin:0 0 14px; padding:12px 14px; border:1px solid var(--border,#ddd); border-radius:10px;';
      const bar = document.getElementById('client-agree-action-bar');
      if (bar && bar.parentNode === agreeCard) agreeCard.insertBefore(wrap, bar);
      else agreeCard.appendChild(wrap);
    }
    const en = isEn();
    const base = U.parseIdrNumber(com.base_package_price) || U.parseIdrNumber(com.package_price);
    const rows = [];
    if (offer.guide_included) rows.push(
      '<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;">' +
      '<span><strong>' + U.escapeHtml(en ? 'Basic staff guide' : 'Panduan dasar staff') + '</strong> — ' +
      U.escapeHtml(en ? 'infographic + per-role handbook, included at handover' : 'infografis + handbook per peran, termasuk saat serah terima') +
      '</span><span class="badge badge-ok">' + U.escapeHtml(en ? 'Free' : 'Gratis') + '</span></div>');
    offered.forEach(def => {
      const checked = offer.selected.includes(def.key) ? ' checked' : '';
      const dis = (isAgreed || isPreviewMode()) ? ' disabled' : '';
      rows.push(
        '<label style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;cursor:pointer;">' +
        '<span style="display:flex;gap:8px;align-items:flex-start;">' +
        '<input type="checkbox" class="client-addon-check" value="' + def.key + '"' + checked + dis + ' style="margin-top:3px;">' +
        '<span><strong>' + U.escapeHtml(en ? def.label_en : def.label_id) + '</strong><br>' +
        '<span class="hint">' + U.escapeHtml(en ? def.desc_en : def.desc_id) + '</span></span></span>' +
        '<strong>' + U.escapeHtml(U.formatIdr(offer.items[def.key].price)) + '</strong></label>');
    });
    wrap.innerHTML =
      '<strong style="font-size:13.5px;">' + U.escapeHtml(en ? 'Guide package & optional add-ons' : 'Paket panduan & pilihan tambahan') + '</strong>' +
      rows.join('') +
      '<div style="display:flex;justify-content:space-between;gap:10px;border-top:1px solid var(--border,#ddd);padding-top:8px;margin-top:4px;">' +
      '<span>' + U.escapeHtml(en ? 'Total with your choices' : 'Total dengan pilihan Anda') + '</span>' +
      '<strong id="client-addon-total"></strong></div>' +
      (isAgreed && offer.selected_at
        ? '<p class="hint" style="margin:6px 0 0;">' + U.escapeHtml((en ? 'Recorded choice: ' : 'Pilihan tercatat: ') + offer.selected_at) + '</p>' : '');
    const upd = () => {
      let total = base;
      wrap.querySelectorAll('.client-addon-check:checked').forEach(cb => {
        total += offer.items[cb.value] ? offer.items[cb.value].price : 0;
      });
      const el = document.getElementById('client-addon-total');
      if (el) el.textContent = U.formatIdr(total);
    };
    wrap.querySelectorAll('.client-addon-check').forEach(cb => cb.addEventListener('change', upd));
    upd();
  }

  function renderClientInvoices(data) {
    const listCard = document.getElementById('client-invoice-list-card');
    const agreeCard = document.getElementById('client-price-agreement-card');
    const listEl = document.getElementById('client-invoice-list-wrap');
    const detailWrap = document.getElementById('client-invoice-detail-wrap');
    const allInvs = Array.isArray(data && data.invoices) ? data.invoices : [];
    const com = U.resolveStudioCommercial((data && data.commercial) || {}, (data && data.agency_name) || C.DEFAULT_AGENCY_NAME, (data && data.agency_whatsapp) || '');
    const isAgreed = U.isProjectPriceAgreed(data, allInvs);

    const agreeBadge = document.getElementById('client-price-agree-badge');
    const agreePriceEl = document.getElementById('client-agree-price');
    const agreeDpEl = document.getElementById('client-agree-dp');
    const agreeBar = document.getElementById('client-agree-action-bar');
    const numericAgreedPrice = U.parseIdrNumber(com.package_price);

    if (agreePriceEl) agreePriceEl.textContent = U.formatPriceDisplay(com.package_price);
    if (agreeDpEl) agreeDpEl.textContent = tl(com.dp_percent || 'DP 50% / Pelunasan 50%');
    renderClientProposalTerms(com);

    const inlineDpEl = document.getElementById('client-agree-dp-inline');
    const inlineTermsEl = document.getElementById('client-agree-terms-inline');
    const inlineTermsWrap = document.getElementById('client-inv-terms-details');
    if (inlineDpEl) inlineDpEl.textContent = tl(com.dp_percent || 'DP 50% / Pelunasan 50%');
    if (inlineTermsEl) {
      const termsTxt = (com && com.payment_terms) || U.getDefaultPaymentTerms(isEn() ? 'en' : 'id');
      inlineTermsEl.innerHTML = U.renderPaymentTermsHtml(termsTxt, isEn() ? 'en' : 'id');
    }

    // Family + billing model badges: event/recurring/batch clients see their
    // own payment model on the billing page, not generic DP/pelunasan.
    const pcfg = (data && data.project_config) || {};
    let famBadgeEl = document.getElementById('client-family-invoice-badges');
    if (!famBadgeEl && agreeCard && agreeCard.parentNode) {
      famBadgeEl = document.createElement('div');
      famBadgeEl.id = 'client-family-invoice-badges';
      famBadgeEl.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px; margin:0 0 12px;';
      agreeCard.parentNode.insertBefore(famBadgeEl, agreeCard);
    }
    if (famBadgeEl) {
      const badges = [];
      const famLbl = (window.AgencyHubConfig && AgencyHubConfig.resolveFamilyLabel) ? AgencyHubConfig.resolveFamilyLabel((data && data.blueprint_id) || pcfg.blueprint_id || '', pcfg.family_label) : pcfg.family_label;
      if (famLbl) badges.push('<span class="badge badge-accent">' + U.escapeHtml(tl(famLbl)) + '</span>');
      if (pcfg.invoice_label) badges.push('<span class="badge">' + U.escapeHtml((isEn() ? 'Billing: ' : 'Pembayaran: ') + tl(pcfg.invoice_label)) + '</span>');
      famBadgeEl.innerHTML = badges.join('');
      famBadgeEl.classList.toggle('hidden', !badges.length);
    }

    if (agreeBadge) {
      agreeBadge.textContent = isAgreed
        ? t('inv.agreed_badge', isEn() ? 'Price Agreed' : 'Harga Disepakati')
        : t('inv.unagreed_badge', isEn() ? 'Pending Agreement' : 'Menunggu Kesepakatan');
      agreeBadge.className = 'badge ' + (isAgreed ? 'badge-ok' : 'badge-warn');
    }
    if (agreeBar) {
      if (isAgreed) {
        agreeBar.classList.remove('hidden');
        agreeBar.className = 'alert alert-ok';
        if (com.price_agreed_at) {
          agreeBar.innerHTML = '<strong>' + U.escapeHtml(isEn() ? 'Agreed & Active:' : 'Disepakati & Aktif:') + '</strong> ' +
            U.escapeHtml((com.price_agreed_by ? com.price_agreed_by + ' | ' : '') + com.price_agreed_at);
        } else {
          agreeBar.innerHTML = '<strong>' + U.escapeHtml(isEn() ? 'Agreed & Active:' : 'Disepakati & Aktif:') + '</strong> ' +
            U.escapeHtml(isEn() ? 'Taken from approved Proposal & Scope Agreement' : 'Mengambil persetujuan dari Proposal & Kesepakatan');
        }
      } else if (numericAgreedPrice > 0) {
        agreeBar.classList.remove('hidden');
        agreeBar.className = 'alert alert-info';
        agreeBar.innerHTML =
          '<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">' +
            '<span>' + U.escapeHtml(isEn() ? 'Confirm the agreed package fee above to display and proceed with project invoices.' : 'Konfirmasikan kesepakatan harga/biaya proyek di atas untuk menampilkan tagihan invoice proyek Anda.') + '</span>' +
            '<button type="button" class="btn btn-primary btn-sm" id="btn-client-agree-price"' + (isPreviewMode() ? ' disabled' : '') + '>' + U.escapeHtml(t('inv.agree_btn', isEn() ? 'Agree Price & Show Invoices' : 'Setujui Kesepakatan Harga & Tampilkan Invoice')) + '</button>' +
          '</div>';
      } else {
        agreeBar.classList.remove('hidden');
        agreeBar.className = 'alert alert-warn';
        agreeBar.innerHTML = U.escapeHtml(isEn()
          ? 'The studio is currently finalizing your project package fee. Invoices will appear automatically once the price is set and agreed.'
          : 'Tim studio sedang memfinalisasi rincian biaya paket proyek Anda. Invoice akan muncul setelah harga disepakati.');
      }
    }

    renderClientAddonChoices(data, com, isAgreed);
    // Hide redundant agreement card once agreed so billing starts clean with summary + invoices
    if (agreeCard) agreeCard.classList.toggle('hidden', isAgreed);
    if (listCard) listCard.classList.toggle('hidden', !isAgreed);
    if (inlineTermsWrap) inlineTermsWrap.classList.toggle('hidden', !isAgreed);

    const balBar = document.getElementById('client-invoice-balance-bar');
    if (!isAgreed) {
      if (balBar) { balBar.classList.add('hidden'); balBar.innerHTML = ''; }
      if (listEl) listEl.innerHTML = '';
      detailWrap.classList.add('hidden');
      return;
    }

    const allVisibleInvs = allInvs.filter(x => x.status !== 'DRAFT');
    const curPageKey = Api.HubState.currentPage || 'invoice';
    const curStageMeta = getOrderedClientStages(data).find(x => x.key === curPageKey) || null;
    const termMatchRes = findMatchingInvoicesForStage(curPageKey, curStageMeta || {}, data);
    const invoices = termMatchRes.matched.length ? termMatchRes.matched : (curStageMeta && curStageMeta.invoice_no ? [] : termMatchRes.all);

    if (balBar) {
      const activeForBal = allVisibleInvs.filter(x => x.status !== 'VOID');
      if (activeForBal.length > 0 || numericAgreedPrice > 0) {
        const paidInvs = activeForBal.filter(x => x.status === 'PAID');
        const paidTotal = Math.round(paidInvs.reduce((s, x) => s + (Number(x.grand_total) || 0), 0));
        const openTotal = Math.round(activeForBal.filter(x => x.status === 'UNPAID' || x.status === 'OVERDUE' || x.status === 'VERIFYING').reduce((s, x) => s + (Number(x.grand_total) || 0), 0));
        const remTotal = numericAgreedPrice > 0 ? Math.max(0, numericAgreedPrice - paidTotal) : openTotal;
        const agreedTxt = numericAgreedPrice > 0 ? U.formatIdr(numericAgreedPrice) : U.formatPriceDisplay(com.package_price);
        const stageInv = invoices[0] || null;
        const stageAmt = stageInv ? U.formatIdr(stageInv.grand_total) : '-';
        const stageBadge = stageInv
          ? (' <span class="badge ' + (stageInv.status === 'PAID' ? 'badge-ok' : (stageInv.status === 'OVERDUE' ? 'badge-err' : 'badge-warn')) + '" style="margin-left:6px;">' + U.escapeHtml(U.translateStatusLabel(stageInv.status)) + '</span>')
          : '';
        const settledBadge = (paidTotal > 0 && remTotal === 0 && openTotal === 0)
          ? ' <span class="badge badge-ok" style="margin-left:6px;">' + U.escapeHtml(isEn() ? 'SETTLED' : 'LUNAS') + '</span>'
          : '';
        balBar.classList.remove('hidden');
        balBar.innerHTML =
          '<div class="inv-balance-grid">' +
            '<div class="inv-balance-cell">' +
              '<span class="hint">' + U.escapeHtml(isEn() ? 'Agreed Total Price' : 'Total Biaya Proyek') + '</span>' +
              '<strong class="tabular-nums">' + U.escapeHtml(agreedTxt) + '</strong>' +
            '</div>' +
            '<div class="inv-balance-cell">' +
              '<span class="hint">' + U.escapeHtml(isEn() ? 'This Stage Invoice' : 'Tagihan Tahap Ini') + '</span>' +
              '<strong class="tabular-nums">' + U.escapeHtml(stageAmt) + stageBadge + '</strong>' +
            '</div>' +
            '<div class="inv-balance-cell">' +
              '<span class="hint">' + U.escapeHtml(isEn() ? 'Remaining Project Balance' : 'Sisa Biaya Proyek') + '</span>' +
              '<strong class="tabular-nums" style="color:var(--accent-ink);">' + U.escapeHtml(U.formatIdr(remTotal)) + settledBadge + '</strong>' +
            '</div>' +
          '</div>';
      } else {
        balBar.classList.add('hidden');
        balBar.innerHTML = '';
      }
    }

    if (!invoices.length) {
      U.renderEmptyState(listEl, {
        illus: 'empty',
        title: t('inv.empty_title', 'Belum ada tagihan diterbitkan'),
        desc: t('inv.empty_desc', 'Invoice untuk tahapan ini akan tampil setelah diterbitkan oleh tim studio.')
      });
      detailWrap.classList.add('hidden');
      return;
    }

    if (!Api.HubState.selectedInvoiceNo || !invoices.some(x => x.invoice_no === Api.HubState.selectedInvoiceNo)) {
      const qsInv = (new URLSearchParams(window.location.search).get('invoice') || '').trim().toUpperCase();
      const matchQs = qsInv && invoices.find(x => String(x.invoice_no || '').toUpperCase() === qsInv);
      const nextUnpaid = invoices.find(x => x.status === 'UNPAID' || x.status === 'OVERDUE' || x.status === 'VERIFYING');
      Api.HubState.selectedInvoiceNo = matchQs ? matchQs.invoice_no : (nextUnpaid ? nextUnpaid.invoice_no : invoices[0].invoice_no);
    }

    if (invoices.length <= 1) {
      listEl.innerHTML = '';
    } else {
      listEl.innerHTML = '<div class="inv-term-tabs-grid">' +
        invoices.map(inv => {
          const stCls = inv.status === 'PAID' ? 'badge-ok' : (inv.status === 'OVERDUE' || inv.status === 'VOID' ? 'badge-err' : 'badge-warn');
          const isSel = inv.invoice_no === Api.HubState.selectedInvoiceNo;
          return '<button type="button" class="inv-term-card' + (isSel ? ' is-active' : '') + '" data-select-client-inv="' + U.escapeHtml(inv.invoice_no) + '">' +
            '<div class="inv-term-card-top">' +
              '<code class="tabular-nums">' + U.escapeHtml(inv.invoice_no) + '</code>' +
              '<span class="badge ' + stCls + '">' + U.escapeHtml(U.translateStatusLabel(inv.status)) + '</span>' +
            '</div>' +
            '<div class="inv-term-card-title">' + U.escapeHtml(inv.title) + '</div>' +
            '<div class="inv-term-card-foot">' +
              '<strong class="tabular-nums">' + U.formatIdr(inv.grand_total) + '</strong>' +
              '<span class="hint">' + U.escapeHtml(isSel ? (isEn() ? 'Opened below' : 'Dibuka di bawah') : (inv.due_date ? ((isEn() ? 'Due ' : 'Tempo ') + U.formatDateDisplay(inv.due_date, '-')) : (isEn() ? 'Open' : 'Buka'))) + '</span>' +
            '</div>' +
          '</button>';
        }).join('') +
      '</div>';
    }

    const inv = invoices.find(x => x.invoice_no === Api.HubState.selectedInvoiceNo);
    const kwBtn = document.getElementById('btn-print-kwitansi');
    if (kwBtn) kwBtn.classList.toggle('hidden', !(inv && String(inv.status || '').toUpperCase() === 'PAID'));
    if (!inv) { detailWrap.classList.add('hidden'); return; }
    detailWrap.classList.remove('hidden');

    const devBank = (data.developer_bank && typeof data.developer_bank === 'object') ? data.developer_bank : {};
    const invBank = (inv.payment_info && typeof inv.payment_info === 'object') ? inv.payment_info : {};
    const bank = {
      bank: invBank.bank || devBank.bank || '-',
      account_no: invBank.account_no || devBank.account_no || '',
      holder_name: invBank.holder_name || devBank.holder_name || '-',
      qris_url: U.sanitizeHttpUrl(invBank.qris_url || devBank.qris_url || ''),
      notes: invBank.notes || devBank.notes || ''
    };

    document.getElementById('inv-sheet-agency').textContent = data.agency_name || C.DEFAULT_AGENCY_NAME;
    const isWaUnlocked = Boolean(data.proposal_agreed_for_contact);
    const invDevWa = isWaUnlocked ? String(com.developer_contact || data.agency_whatsapp || '').trim() : '';
    const invDevEmail = String(data.agency_email || '').trim();
    const invContactParts = [];
    if (com.developer_name) invContactParts.push(com.developer_name);
    if (invDevEmail) invContactParts.push('Email: ' + invDevEmail);
    if (invDevWa) invContactParts.push('WA: ' + invDevWa);
    document.getElementById('inv-sheet-dev-contact').textContent = invContactParts.join(' | ');
    document.getElementById('inv-sheet-no').textContent = inv.invoice_no;
    const stBadge = document.getElementById('inv-sheet-status-badge');
    stBadge.textContent = U.translateStatusLabel(inv.status);
    stBadge.className = 'badge ' + (inv.status === 'PAID' ? 'badge-ok' : (inv.status === 'OVERDUE' || inv.status === 'VOID' ? 'badge-err' : 'badge-warn'));

    const paidSeal = document.getElementById('inv-sheet-paid-seal');
    if (paidSeal) {
      if (inv.status === 'PAID') {
        paidSeal.classList.remove('hidden');
        const paidDate = inv.paid_at ? String(inv.paid_at).slice(0, 10) : '';
        paidSeal.textContent = (isEn() ? 'PAID' : 'LUNAS') + (paidDate ? ' | ' + paidDate : '');
      } else {
        paidSeal.classList.add('hidden');
        paidSeal.textContent = '';
      }
    }

    document.getElementById('inv-sheet-client-name').textContent = data.client_name || data.project_id;
    const invBrandEl = document.getElementById('inv-sheet-client-brand');
    if (invBrandEl) {
      const distinctBrand = getDistinctClientBrand(data);
      if (distinctBrand) {
        invBrandEl.textContent = t('inv.brand_prefix', isEn() ? 'Website Brand:' : 'Brand Website:') + ' ' + distinctBrand;
        invBrandEl.classList.remove('hidden');
      } else {
        invBrandEl.textContent = '';
        invBrandEl.classList.add('hidden');
      }
    }
    document.getElementById('inv-sheet-client-email').textContent = data.client_email || '';
    document.getElementById('inv-sheet-project-id').textContent = (isEn() ? 'Project Code: ' : 'Kode Proyek: ') + data.project_id;
    document.getElementById('inv-sheet-title').textContent = inv.title;
    document.getElementById('inv-sheet-issue').textContent = U.formatDateDisplay(inv.issue_date, '-');
    document.getElementById('inv-sheet-due').textContent = U.formatDateDisplay(inv.due_date, '-');

    const lblDesc = t('inv.col_desc', isEn() ? 'Description' : 'Deskripsi');
    const lblQty = t('inv.col_qty', isEn() ? 'Qty' : 'Jumlah');
    const lblUnit = t('inv.col_unit_price', isEn() ? 'Unit Price' : 'Harga Satuan');
    const lblSub = t('inv.col_subtotal', 'Subtotal');
    const items = Array.isArray(inv.items) ? inv.items : [];
    document.getElementById('inv-sheet-items-tbody').innerHTML = items.map(it => {
      const sub = (Number(it.qty) || 0) * (Number(it.unit_price) || 0);
      return '<tr>' +
        '<td data-label="' + U.escapeHtml(lblDesc) + '"><strong>' + U.escapeHtml(it.description) + '</strong>' +
          (it.note ? '<div class="hint" style="margin-top:2px;">' + U.escapeHtml(it.note) + '</div>' : '') +
        '</td>' +
        '<td data-label="' + U.escapeHtml(lblQty) + '" class="tabular-nums">' + U.escapeHtml(it.qty) + '</td>' +
        '<td data-label="' + U.escapeHtml(lblUnit) + '" class="tabular-nums">' + U.formatIdr(it.unit_price) + '</td>' +
        '<td data-label="' + U.escapeHtml(lblSub) + '" class="tabular-nums"><strong>' + U.formatIdr(sub) + '</strong></td>' +
      '</tr>';
    }).join('');

    const discNum = Math.max(0, Number(inv.discount) || 0);
    const taxAmt = Math.max(0, (Number(inv.subtotal) || 0) - discNum) * ((Number(inv.tax_pct) || 0) / 100);
    document.getElementById('inv-sheet-subtotal').textContent = U.formatIdr(inv.subtotal);
    document.getElementById('inv-sheet-discount').textContent = discNum > 0 ? U.formatIdr(-discNum) : U.formatIdr(0);
    document.getElementById('inv-sheet-tax-pct').textContent = String(inv.tax_pct || 0);
    document.getElementById('inv-sheet-tax-amt').textContent = U.formatIdr(taxAmt);
    document.getElementById('inv-sheet-grand-total').textContent = U.formatIdr(inv.grand_total);
    const idrEquivEl = document.getElementById('inv-sheet-idr-equiv');
    if (idrEquivEl) {
      const curCode = (global.AgencyHubCurrency && typeof global.AgencyHubCurrency.getCurrency === 'function') ? global.AgencyHubCurrency.getCurrency() : 'IDR';
      if (curCode !== 'IDR') {
        idrEquivEl.textContent = t('inv.base_idr_note', isEn() ? 'Bank transfer settlement amount:' : 'Tagihan transfer bank acuan:') + ' ' + U.formatIdr(inv.grand_total, { forceIdr: true });
        idrEquivEl.classList.remove('hidden');
      } else {
        idrEquivEl.textContent = '';
        idrEquivEl.classList.add('hidden');
      }
    }

    document.getElementById('inv-sheet-payment-info').innerHTML =
      '<div><strong>' + (isEn() ? 'Bank:' : 'Bank:') + '</strong> ' + U.escapeHtml(bank.bank) + '</div>' +
      '<div class="tabular-nums"><strong>' + (isEn() ? 'Account No.:' : 'No. Rekening:') + '</strong> ' + U.escapeHtml(bank.account_no || '-') + '</div>' +
      '<div><strong>' + (isEn() ? 'Account Name:' : 'Atas Nama:') + '</strong> ' + U.escapeHtml(bank.holder_name) + '</div>' +
      (bank.qris_url ? '<div style="margin-top:8px;"><a href="' + U.escapeHtml(bank.qris_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm">' + (isEn() ? 'View QRIS' : 'Lihat QRIS') + '</a></div>' : '') +
      (bank.notes ? '<div class="hint" style="margin-top:6px;">' + U.escapeHtml(bank.notes) + '</div>' : '');

    const copyBtn = document.getElementById('btn-copy-inv-account');
    if (copyBtn) {
      if (bank.account_no) {
        copyBtn.classList.remove('hidden');
        copyBtn.onclick = () => U.copyText(bank.account_no, (isEn() ? 'Account number ' : 'Nomor rekening ') + bank.bank);
      } else {
        copyBtn.classList.add('hidden');
      }
    }

    const copyInvNoBtn = document.getElementById('btn-copy-inv-no');
    if (copyInvNoBtn) {
      if (inv.invoice_no) {
        copyInvNoBtn.classList.remove('hidden');
        copyInvNoBtn.onclick = () => U.copyText(inv.invoice_no, isEn() ? 'Invoice number' : 'Nomor invoice');
      } else {
        copyInvNoBtn.classList.add('hidden');
      }
    }

    const noteBox = document.getElementById('inv-sheet-admin-note-box');
    if (inv.admin_note) {
      noteBox.classList.remove('hidden');
      noteBox.style.whiteSpace = 'pre-wrap';
      noteBox.textContent = (isEn() ? 'Invoice Notes: ' : 'Keterangan / Catatan: ') + inv.admin_note;
    } else {
      noteBox.classList.add('hidden');
    }

    const paidBanner = document.getElementById('client-invoice-paid-banner');
    if (paidBanner) {
      if (inv.status === 'PAID') {
        const nextOpen = invoices.find(x => x.invoice_no !== inv.invoice_no && (x.status === 'UNPAID' || x.status === 'OVERDUE' || x.status === 'VERIFYING'));
        paidBanner.classList.remove('hidden');
        paidBanner.innerHTML =
          '<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">' +
            '<span><strong>' + U.escapeHtml(isEn() ? 'Invoice Paid.' : 'Tagihan Lunas.') + '</strong> ' +
              U.escapeHtml(isEn() ? 'Payment for this invoice has been verified. No further upload needed.' : 'Pembayaran untuk tagihan ini telah terverifikasi lunas. Tidak perlu unggah bukti lagi.') +
            '</span>' +
            (nextOpen
              ? '<button type="button" class="btn btn-primary btn-sm" data-select-client-inv="' + U.escapeHtml(nextOpen.invoice_no) + '">' +
                  U.escapeHtml(isEn() ? 'Open Next Unpaid Term' : 'Buka Termin Berikutnya') +
                '</button>'
              : '') +
          '</div>';
      } else {
        paidBanner.classList.add('hidden');
        paidBanner.innerHTML = '';
      }
    }

    const payPanel = document.getElementById('client-invoice-pay-panel');
    payPanel.classList.toggle('hidden', inv.status === 'PAID' || inv.status === 'VOID');
    const proofStatus = document.getElementById('inv-proof-status-chip');
    const submitPayBtn = document.getElementById('btn-submit-invoice-payment');
    if (proofStatus) {
      if (inv.has_payment_proof) {
        const readOnly = isPreviewMode() || isArchivedMode();
        const proofLabel = inv.payment_proof_name || (isEn() ? 'Uploaded to Drive' : 'Terunggah di Drive');
        proofStatus.innerHTML =
          '<div class="saved-proof-box">' +
            '<div>' +
              '<strong>' + U.escapeHtml(isEn() ? 'Saved Payment Proof:' : 'Bukti Bayar Tersimpan:') + '</strong> ' +
              U.escapeHtml(proofLabel) + ' <span class="badge badge-warn">' + U.escapeHtml(U.translateStatusLabel(inv.status)) + '</span>' +
              (inv.client_note ? '<div class="hint" style="margin-top:4px; color:var(--ink);">' + U.escapeHtml((isEn() ? 'Note: ' : 'Catatan: ') + inv.client_note) + '</div>' : '') +
            '</div>' +
            '<div class="actions-row">' +
              '<button type="button" class="btn btn-sm" id="btn-edit-invoice-proof"' + (readOnly ? ' disabled' : '') + '>' + U.escapeHtml(t('common.edit', 'Edit')) + '</button>' +
              '<button type="button" class="btn btn-sm btn-danger" id="btn-delete-invoice-proof"' + (readOnly ? ' disabled' : '') + '>' + U.escapeHtml(t('common.remove', 'Hapus')) + '</button>' +
            '</div>' +
          '</div>';
      } else {
        proofStatus.innerHTML = '';
        if (editingInvoiceProofNo === inv.invoice_no) editingInvoiceProofNo = '';
      }
    }
    if (submitPayBtn) {
      submitPayBtn.textContent = (inv.has_payment_proof && editingInvoiceProofNo === inv.invoice_no)
        ? (isEn() ? 'Save Proof Changes' : 'Simpan Perubahan Bukti')
        : t('inv.pay_submit', 'Kirim Bukti Pembayaran');
    }
    const proofUrlEl = document.getElementById('inv-proof-url');
    if (proofUrlEl) proofUrlEl.value = '';
    const noteEl = document.getElementById('inv-client-note');
    if (noteEl) noteEl.value = inv.client_note || '';
    applyClientPageReadOnly('invoice', data || Api.HubState.portalData);
  }

  function resetClientFormsForProject() {
    clearTimeout(pageDraftTimer);
    renderClientProposalTerms({});
    C.PAGES.forEach(p => {
      const b = document.getElementById('status-badge-' + p.key);
      const m = document.getElementById('meta-' + p.key);
      if (b) { b.textContent = U.translateStatusLabel('NOT_SUBMITTED'); b.className = 'badge badge-neutral'; }
      if (m) m.textContent = '';
      setPageFormError(p.key, '');
      const pageEl = document.getElementById('page-' + p.key);
      if (pageEl) U.clearFieldErrors(pageEl);
    });
    ['prop-company', 'prop-pic-name', 'prop-pic-role', 'prop-email', 'prop-wa', 'prop-address', 'prop-notes',
     'rev-client-name', 'rev-client-email', 'uat-tester-name', 'uat-tester-email',
     'gl-pic-name', 'gl-pic-email', 'gl-store-url', 'gl-notes',
     'bast-receiver-name', 'bast-receiver-role', 'bast-receiver-email', 'bast-store-url',
     'inv-proof-url', 'inv-client-note'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    ['inv-proof-file', 'asset-upload-file'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const assetCat = document.getElementById('asset-upload-category');
    if (assetCat) assetCat.value = 'logo';
    Api.HubState.selectedInvoiceNo = '';
    editingClientAssetId = '';
    editingInvoiceProofNo = '';
    C.PAGES.forEach(p => syncDeleteServerDraftButton(p.key, null));
    const agree = document.getElementById('prop-agree-check');
    if (agree) agree.checked = false;
    const form = document.getElementById('client-intake-form');
    if (form) form.reset();

    Api.HubState.crAdd = [{ name: '', need: '', priority: 'Prioritas Tinggi', notes: '' }];
    Api.HubState.crRemove = [{ code: '', reason: '' }];
    Api.HubState.crRevise = [{ module: '', asIs: '', toBe: '' }];
    Api.HubState.sitemapRows = [{ page: 'Beranda', goal: 'Menjelaskan proposisi nilai utama', cta: 'Hubungi Kami' }];
    Api.HubState.copyServices = [{ title: '', summary: '' }];
    renderCrAndDataDynamicLists();
    Object.keys(Api.HubState.sigPads).forEach(k => {
      sigModes[k] = 'draw';
      savedDriveSig[k] = null;
      const typeInput = document.getElementById('sig-type-name-' + k);
      const typeAgree = document.getElementById('sig-type-agree-' + k);
      if (typeInput) typeInput.value = '';
      if (typeAgree) typeAgree.checked = false;
      if (Api.HubState.sigPads[k]) Api.HubState.sigPads[k].clear();
      syncSignatureBlockUI(k);
    });
    updateDataProgress();
    updateDataBrandDiffHint();
  }

  function applySignatureState(key, d) {
    if (!d) return;
    if (d.signatureStoredInDrive || (d.signatureDataUrl && !String(d.signatureDataUrl).startsWith('data:image/'))) {
      savedDriveSig[key] = { stored: true, updatedAt: d.signatureUpdatedAt || '' };
      syncSignatureBlockUI(key);
      return;
    }
    savedDriveSig[key] = null;
    if (d.signatureMode === 'type' && d.signatureTypedName) {
      sigModes[key] = 'type';
      const inp = document.getElementById('sig-type-name-' + key);
      const chk = document.getElementById('sig-type-agree-' + key);
      if (inp) inp.value = d.signatureTypedName;
      if (chk) chk.checked = true;
    } else {
      sigModes[key] = 'draw';
    }
    syncSignatureBlockUI(key);
    if (d.signatureDataUrl && Api.HubState.sigPads[key]) {
      Api.HubState.sigPads[key].fromDataUrl(d.signatureDataUrl);
    }
  }

  function applyPagePayloadByKey(pageKey, d) {
    if (!d || typeof d !== 'object') return;
    if (pageKey === 'proposal') {
      if (d.company) document.getElementById('prop-company').value = d.company;
      if (d.picName) document.getElementById('prop-pic-name').value = d.picName;
      if (d.picRole) document.getElementById('prop-pic-role').value = d.picRole;
      if (d.email) document.getElementById('prop-email').value = d.email;
      if (d.wa) document.getElementById('prop-wa').value = d.wa;
      if (d.address) document.getElementById('prop-address').value = d.address;
      if (d.notes) document.getElementById('prop-notes').value = d.notes;
      document.getElementById('prop-agree-check').checked = Boolean(d.agreed);
      applySignatureState('proposal', d);
    } else if (pageKey === 'revisi') {
      if (d.clientName) document.getElementById('rev-client-name').value = d.clientName;
      if (d.clientEmail) document.getElementById('rev-client-email').value = d.clientEmail;
      if (Array.isArray(d.baseline)) {
        d.baseline.forEach(b => {
          const sEl = U.findByAttrValue(document, 'data-rev-status', b.code);
          const nEl = U.findByAttrValue(document, 'data-rev-note', b.code);
          if (sEl) sEl.value = b.status;
          if (nEl) nEl.value = b.note || '';
        });
      }
      if (Array.isArray(d.crAdd) && d.crAdd.length) Api.HubState.crAdd = d.crAdd;
      if (Array.isArray(d.crRemove) && d.crRemove.length) Api.HubState.crRemove = d.crRemove;
      if (Array.isArray(d.crRevise) && d.crRevise.length) Api.HubState.crRevise = d.crRevise;
      renderCrAndDataDynamicLists();
      applySignatureState('revisi', d);
    } else if (pageKey === 'data') {
      const form = document.getElementById('client-intake-form');
      if (d.fields && form) {
        Object.keys(d.fields).forEach(k => {
          const el = form.elements.namedItem(k);
          if (el) el.value = d.fields[k];
        });
      }
      if (Array.isArray(d.sitemapRows) && d.sitemapRows.length) Api.HubState.sitemapRows = d.sitemapRows;
      if (Array.isArray(d.copyServices) && d.copyServices.length) Api.HubState.copyServices = d.copyServices;
      renderCrAndDataDynamicLists();
    } else if (pageKey === 'uat') {
      if (d.testerName) document.getElementById('uat-tester-name').value = d.testerName;
      if (d.testerEmail) document.getElementById('uat-tester-email').value = d.testerEmail;
      if (Array.isArray(d.design)) {
        d.design.forEach(x => {
          const sEl = U.findByAttrValue(document, 'data-uat-des-status', x.id);
          const nEl = U.findByAttrValue(document, 'data-uat-des-note', x.id);
          if (sEl) sEl.value = x.status;
          if (nEl) nEl.value = x.note || '';
        });
      }
      if (Array.isArray(d.cases)) {
        d.cases.forEach(x => {
          const sEl = U.findByAttrValue(document, 'data-uat-case-status', x.id);
          const nEl = U.findByAttrValue(document, 'data-uat-case-note', x.id);
          if (sEl) sEl.value = x.status;
          if (nEl) nEl.value = x.note || '';
        });
      }
      applySignatureState('uat', d);
    } else if (pageKey === 'golive') {
      if (d.picName) document.getElementById('gl-pic-name').value = d.picName;
      if (d.picEmail) document.getElementById('gl-pic-email').value = d.picEmail;
      if (d.storeUrl) document.getElementById('gl-store-url').value = d.storeUrl;
      if (d.notes) document.getElementById('gl-notes').value = d.notes;
      if (Array.isArray(d.checks)) {
        d.checks.forEach((v, idx) => {
          const cEl = U.findByAttrValue(document, 'data-golive-check', idx);
          if (cEl) cEl.checked = Boolean(v);
        });
      }
    } else if (pageKey === 'bast') {
      if (d.receiverName) document.getElementById('bast-receiver-name').value = d.receiverName;
      if (d.receiverRole) document.getElementById('bast-receiver-role').value = d.receiverRole;
      if (d.receiverEmail) document.getElementById('bast-receiver-email').value = d.receiverEmail;
      if (d.storeUrl) document.getElementById('bast-store-url').value = d.storeUrl;
      if (Array.isArray(d.checks)) {
        d.checks.forEach((v, idx) => {
          const cEl = U.findByAttrValue(document, 'data-bast-check', idx);
          if (cEl) cEl.checked = Boolean(v);
        });
      }
      applySignatureState('bast', d);
    }
  }

  function parseServerTimestampMs(tsStr) {
    if (!tsStr) return 0;
    const normalized = String(tsStr).trim().replace(' ', 'T');
    const ms = Date.parse(normalized);
    return isNaN(ms) ? 0 : ms;
  }

  function syncDeleteServerDraftButton(pageKey, data) {
    const btn = document.querySelector('[data-delete-server-draft="' + pageKey + '"]');
    if (!btn) return;
    const d = data || Api.HubState.portalData;
    const st = d && d.latest_states && d.latest_states[pageKey];
    const rev = d && d.review_status && d.review_status[pageKey];
    const isLocked = isClientPageReadOnly(pageKey, d);
    const canDelete = Boolean(st && String(st.mode || '').toUpperCase() === 'DRAFT' && !isLocked);
    btn.classList.toggle('hidden', !canDelete);
    btn.disabled = !canDelete;
  }

  function applySavedState(latestStates) {
    if (!latestStates) latestStates = {};
    C.PAGES.forEach(p => {
      const st = latestStates[p.key];
      const badge = document.getElementById('status-badge-' + p.key);
      const meta = document.getElementById('meta-' + p.key);
      let localDraft = null;
      try {
        const localRaw = sessionStorage.getItem(getClientDraftKey(Api.HubState.projectId, p.key));
        if (localRaw) {
          const parsed = JSON.parse(localRaw);
          localDraft = (parsed && parsed.payload) ? parsed : { savedTs: 0, payload: parsed };
        }
      } catch (e) { }

      syncDeleteServerDraftButton(p.key, Api.HubState.portalData);
      if (!st) {
        if (badge) { badge.textContent = 'Belum Dikirim'; badge.className = 'badge badge-neutral'; }
        if (localDraft && localDraft.payload) {
          applyPagePayloadByKey(p.key, localDraft.payload);
          if (meta && !meta.textContent) meta.textContent = isEn() ? 'Your last entries were restored automatically.' : 'Isian terakhir Anda dipulihkan otomatis.';
        }
        return;
      }

      if (badge) {
        badge.textContent = st.mode === 'SUBMIT' ? U.translateStatusLabel('SUBMIT') : 'Draf Tersimpan';
        badge.className = 'badge ' + (st.mode === 'SUBMIT' ? 'badge-ok' : 'badge-warn');
      }
      const serverTs = parseServerTimestampMs(st.updated_at);
      const isLockedProposal = p.key === 'proposal' && isProposalFinalLocked(Api.HubState.portalData);
      if (isLockedProposal) {
        try { sessionStorage.removeItem(getClientDraftKey(Api.HubState.projectId, 'proposal')); } catch (e) { }
      }
      const useLocal = Boolean(!isLockedProposal && !isClientPageReadOnly(p.key, Api.HubState.portalData) && localDraft && localDraft.payload && localDraft.savedTs > serverTs);
      if (useLocal) {
        applyPagePayloadByKey(p.key, localDraft.payload);
        if (meta) meta.textContent = isEn() ? 'Your last entries were restored automatically.' : 'Isian terakhir Anda dipulihkan otomatis.';
      } else {
        if (meta) meta.textContent = (st.mode === 'SUBMIT' ? 'Terkirim' : 'Draf tersimpan') + ' pada ' + (st.updated_at || '-');
        applyPagePayloadByKey(p.key, st.payload || {});
      }
    });
    updateDataProgress();
    updateDataBrandDiffHint();
  }

  function collectSignaturePayload(key) {
    const saved = savedDriveSig[key];
    if (saved && saved.stored) {
      return {
        hasSig: true,
        signatureDataUrl: '',
        signatureStoredInDrive: true,
        signatureUpdatedAt: saved.updatedAt || '',
        signatureMode: 'drive',
        signatureTypedName: ''
      };
    }
    const mode = sigModes[key] || 'draw';
    if (mode === 'type') {
      const inp = document.getElementById('sig-type-name-' + key);
      const chk = document.getElementById('sig-type-agree-' + key);
      const typed = inp ? inp.value.trim() : '';
      const agreed = Boolean(chk && chk.checked);
      if (typed && agreed && Api.HubState.sigPads[key]) {
        Api.HubState.sigPads[key].renderTypedText(typed);
        return {
          hasSig: true,
          signatureDataUrl: Api.HubState.sigPads[key].toDataUrl(),
          signatureStoredInDrive: false,
          signatureUpdatedAt: '',
          signatureMode: 'type',
          signatureTypedName: typed
        };
      }
      return {
        hasSig: false,
        signatureDataUrl: '',
        signatureStoredInDrive: false,
        signatureUpdatedAt: '',
        signatureMode: 'type',
        signatureTypedName: typed
      };
    }
    const url = Api.HubState.sigPads[key] ? Api.HubState.sigPads[key].toDataUrl() : '';
    return {
      hasSig: Boolean(url),
      signatureDataUrl: url,
      signatureStoredInDrive: false,
      signatureUpdatedAt: '',
      signatureMode: 'draw',
      signatureTypedName: ''
    };
  }

  function collectPagePayload(pageKey) {
    const data = Api.HubState.portalData || {};
    const cfg = data.project_config || {};
    if (pageKey === 'proposal') {
      const company = document.getElementById('prop-company').value.trim();
      const picName = document.getElementById('prop-pic-name').value.trim();
      const picRole = document.getElementById('prop-pic-role').value.trim();
      const email = document.getElementById('prop-email').value.trim();
      const wa = document.getElementById('prop-wa').value.trim();
      const address = document.getElementById('prop-address').value.trim();
      const notes = document.getElementById('prop-notes').value.trim();
      const agreed = document.getElementById('prop-agree-check').checked;
      const sigObj = collectSignaturePayload('proposal');
      const errors = [];
      if (!company) errors.push({ id: 'prop-company', msg: 'Nama brand / perusahaan wajib diisi.' });
      if (!picName) errors.push({ id: 'prop-pic-name', msg: 'Nama penanggung jawab wajib diisi.' });
      if (!email) errors.push({ id: 'prop-email', msg: 'Email resmi wajib diisi.' });
      if (!wa) errors.push({ id: 'prop-wa', msg: 'Nomor WhatsApp aktif wajib diisi.' });
      if (!agreed) errors.push({ id: 'prop-agree-check', msg: 'Centang pernyataan persetujuan Proposal & SOW.' });
      if (!sigObj.hasSig) {
        errors.push({
          id: sigObj.signatureMode === 'type' ? 'sig-type-name-proposal' : 'sig-proposal',
          msg: 'Lengkapi tanda tangan digital persetujuan Proposal.'
        });
      }
      return {
        clientName: picName || company,
        clientEmail: email,
        signatureName: picName ? (picName + (picRole ? ' (' + picRole + ')' : '')) : '',
        summaryText: 'Brand: ' + company + '\nPIC: ' + picName + ' (' + picRole + ')\nWA: ' + wa + '\nDisetujui: ' + (agreed ? 'YA' : 'BELUM'),
        validForSubmit: errors.length === 0,
        fieldErrors: errors,
        validationMsg: 'Lengkapi seluruh kolom wajib, persetujuan, dan tanda tangan digital Proposal.',
        payload: {
          company, picName, picRole, email, wa, address, notes, agreed,
          signatureDataUrl: sigObj.signatureDataUrl,
          signatureStoredInDrive: sigObj.signatureStoredInDrive,
          signatureUpdatedAt: sigObj.signatureUpdatedAt,
          signatureMode: sigObj.signatureMode,
          signatureTypedName: sigObj.signatureTypedName
        }
      };
    }

    if (pageKey === 'revisi') {
      const clientName = document.getElementById('rev-client-name').value.trim();
      const clientEmail = document.getElementById('rev-client-email').value.trim();
      const deliverables = Array.isArray(cfg.deliverables) ? cfg.deliverables : [];
      const baseline = deliverables.map(f => ({
        code: f.code,
        name: f.name,
        status: (U.findByAttrValue(document, 'data-rev-status', f.code) || {}).value || 'Pertahankan',
        note: ((U.findByAttrValue(document, 'data-rev-note', f.code) || {}).value || '').trim()
      })).concat(sharedDeliverablesOf(data).map(it => ({
        code: it.id,
        name: it.name,
        shared: true,
        added_by: it.added_by,
        status: (U.findByAttrValue(document, 'data-rev-status', it.id) || {}).value || 'Pertahankan',
        note: ((U.findByAttrValue(document, 'data-rev-note', it.id) || {}).value || '').trim()
      })));
      const sigObj = collectSignaturePayload('revisi');
      const errors = [];
      if (!clientName) errors.push({ id: 'rev-client-name', msg: 'Nama pengisi wajib diisi.' });
      if (!sigObj.hasSig) {
        errors.push({
          id: sigObj.signatureMode === 'type' ? 'sig-type-name-revisi' : 'sig-revisi',
          msg: 'Bubuhkan tanda tangan persetujuan Change Request.'
        });
      }
      return {
        clientName,
        clientEmail,
        signatureName: clientName,
        summaryText: 'Pengisi: ' + clientName + '\nTambah: ' + Api.HubState.crAdd.filter(x => x.name.trim()).length + ' | Kurang: ' + Api.HubState.crRemove.filter(x => x.code.trim()).length + ' | Revisi: ' + Api.HubState.crRevise.filter(x => x.module.trim() || x.toBe.trim()).length,
        validForSubmit: errors.length === 0,
        fieldErrors: errors,
        validationMsg: 'Lengkapi nama perwakilan klien dan tanda tangan digital.',
        payload: {
          clientName, clientEmail, baseline,
          crAdd: Api.HubState.crAdd, crRemove: Api.HubState.crRemove, crRevise: Api.HubState.crRevise,
          signatureDataUrl: sigObj.signatureDataUrl,
          signatureStoredInDrive: sigObj.signatureStoredInDrive,
          signatureUpdatedAt: sigObj.signatureUpdatedAt,
          signatureMode: sigObj.signatureMode,
          signatureTypedName: sigObj.signatureTypedName
        }
      };
    }

    if (pageKey === 'data') {
      const form = document.getElementById('client-intake-form');
      const fields = {};
      if (form) {
        Array.from(form.elements).forEach(el => {
          if (el.name && !el.closest('[data-modular-block].hidden')) fields[el.name] = el.value;
        });
      }
      const errors = [];
      if (!(fields.BRAND_NAME || '').trim() && !(fields.WA_NUMBER || '').trim()) {
        errors.push({ id: 'f-brand', msg: 'Isi minimal Nama Brand atau Nomor WhatsApp resmi.' });
      }
      return {
        clientName: fields.BRAND_NAME || data.client_name || '',
        clientEmail: fields.EMAIL_CS || data.client_email || '',
        signatureName: '',
        summaryText: 'Brand: ' + (fields.BRAND_NAME || '-') + '\nDomain: ' + (fields.DOMAIN_TARGET || '-') + '\nHalaman: ' + Api.HubState.sitemapRows.length + ' | Layanan: ' + Api.HubState.copyServices.length,
        validForSubmit: errors.length === 0,
        fieldErrors: errors,
        validationMsg: 'Isi minimal Nama Brand atau Nomor WhatsApp kontak pada form.',
        payload: { fields, sitemapRows: Api.HubState.sitemapRows, copyServices: Api.HubState.copyServices }
      };
    }

    if (pageKey === 'uat') {
      const testerName = document.getElementById('uat-tester-name').value.trim();
      const testerEmail = document.getElementById('uat-tester-email').value.trim();
      const chk = cfg.checklists || {};
      const design = (chk.uat_design || []).map(d => ({
        id: d.id,
        status: (U.findByAttrValue(document, 'data-uat-des-status', d.id) || {}).value || 'Belum Diperiksa',
        note: ((U.findByAttrValue(document, 'data-uat-des-note', d.id) || {}).value || '').trim()
      }));
      const cases = (chk.uat_cases || []).map(c => ({
        id: c.id,
        status: (U.findByAttrValue(document, 'data-uat-case-status', c.id) || {}).value || 'PENDING',
        note: ((U.findByAttrValue(document, 'data-uat-case-note', c.id) || {}).value || '').trim()
      }));
      const sigObj = collectSignaturePayload('uat');
      const errors = [];
      if (!testerName) errors.push({ id: 'uat-tester-name', msg: 'Nama penguji wajib diisi.' });
      if (cases.length && !cases.every(x => x.status === 'PASS')) errors.push({ id: 'uat-tester-name', msg: 'Semua kasus uji harus PASS sebelum persetujuan final UAT.' });
      if (!sigObj.hasSig) {
        errors.push({
          id: sigObj.signatureMode === 'type' ? 'sig-type-name-uat' : 'sig-uat',
          msg: 'Bubuhkan tanda tangan persetujuan UAT.'
        });
      }
      return {
        clientName: testerName,
        clientEmail: testerEmail,
        signatureName: testerName,
        summaryText: 'Penguji: ' + testerName + ' | PASS: ' + cases.filter(x => x.status === 'PASS').length + ' / FAIL: ' + cases.filter(x => x.status === 'FAIL').length,
        validForSubmit: errors.length === 0,
        fieldErrors: errors,
        validationMsg: 'Isi nama penguji dan bubuhkan tanda tangan digital.',
        payload: {
          testerName, testerEmail, design, cases,
          signatureDataUrl: sigObj.signatureDataUrl,
          signatureStoredInDrive: sigObj.signatureStoredInDrive,
          signatureUpdatedAt: sigObj.signatureUpdatedAt,
          signatureMode: sigObj.signatureMode,
          signatureTypedName: sigObj.signatureTypedName
        }
      };
    }

    if (pageKey === 'golive') {
      const picName = document.getElementById('gl-pic-name').value.trim();
      const picEmail = document.getElementById('gl-pic-email').value.trim();
      const storeUrl = document.getElementById('gl-store-url').value.trim();
      const notes = document.getElementById('gl-notes').value.trim();
      const items = (cfg.checklists && cfg.checklists.golive) || [];
      const checks = items.map((_, idx) => Boolean((U.findByAttrValue(document, 'data-golive-check', idx) || {}).checked));
      const errors = [];
      if (!picName) errors.push({ id: 'gl-pic-name', msg: 'Nama penanggung jawab peluncuran wajib diisi.' });
      if (!checks.every(Boolean)) errors.push({ id: 'gl-chk-0', msg: 'Pastikan seluruh poin daftar periksa peluncuran telah dicentang.' });
      return {
        clientName: picName,
        clientEmail: picEmail,
        signatureName: picName,
        summaryText: 'Penanggung Jawab: ' + picName + ' | Alamat Web: ' + (storeUrl || '-') + ' | Daftar Periksa: ' + checks.filter(Boolean).length + '/' + items.length,
        validForSubmit: errors.length === 0,
        fieldErrors: errors,
        validationMsg: 'Isi nama penanggung jawab dan centang seluruh daftar periksa peluncuran.',
        payload: { picName, picEmail, storeUrl, notes, checks }
      };
    }

    if (pageKey === 'bast') {
      const receiverName = document.getElementById('bast-receiver-name').value.trim();
      const receiverRole = document.getElementById('bast-receiver-role').value.trim();
      const receiverEmail = document.getElementById('bast-receiver-email').value.trim();
      const storeUrl = document.getElementById('bast-store-url').value.trim();
      const items = (cfg.checklists && cfg.checklists.bast) || [];
      const checks = items.map((_, idx) => Boolean((U.findByAttrValue(document, 'data-bast-check', idx) || {}).checked));
      const sigObj = collectSignaturePayload('bast');
      const errors = [];
      if (!receiverName) errors.push({ id: 'bast-receiver-name', msg: 'Nama penerima resmi wajib diisi.' });
      if (!receiverRole) errors.push({ id: 'bast-receiver-role', msg: 'Jabatan penerima wajib diisi.' });
      if (items.length && !checks.every(Boolean)) errors.push({ id: 'bast-chk-0', msg: 'Centang seluruh daftar periksa serah terima sebelum tanda tangan final.' });
      if (!sigObj.hasSig) {
        errors.push({
          id: sigObj.signatureMode === 'type' ? 'sig-type-name-bast' : 'sig-bast',
          msg: 'Bubuhkan tanda tangan serah terima BAST.'
        });
      }
      return {
        clientName: receiverName,
        clientEmail: receiverEmail,
        signatureName: receiverName + (receiverRole ? ' (' + receiverRole + ')' : ''),
        summaryText: 'Penerima: ' + receiverName + ' (' + receiverRole + ') | URL: ' + (storeUrl || '-'),
        validForSubmit: errors.length === 0,
        fieldErrors: errors,
        validationMsg: 'Lengkapi nama penerima, jabatan, dan tanda tangan digital BAST.',
        payload: {
          receiverName, receiverRole, receiverEmail, storeUrl, checks,
          signatureDataUrl: sigObj.signatureDataUrl,
          signatureStoredInDrive: sigObj.signatureStoredInDrive,
          signatureUpdatedAt: sigObj.signatureUpdatedAt,
          signatureMode: sigObj.signatureMode,
          signatureTypedName: sigObj.signatureTypedName
        }
      };
    }
    return null;
  }

  function prefillClientContactDefaults(data) {
    if (!data || typeof data !== 'object') return;
    const states = data.latest_states || {};
    const propPayload = (states.proposal && states.proposal.payload) ? states.proposal.payload : {};
    const urls = (data.milestones && data.milestones.urls) ? data.milestones.urls : {};

    const company = propPayload.company || data.client_name || '';
    const picName = propPayload.picName || data.client_name || '';
    // Email/WA dari data permintaan awal (lead/proyek) atau jawaban intake,
    // supaya klien tidak mengetik ulang kontak yang sudah pernah diberikan.
    const briefAnswers = (data.project_config && data.project_config.brief_answers && typeof data.project_config.brief_answers === 'object')
      ? data.project_config.brief_answers : {};
    let briefEmail = '';
    let briefWa = '';
    Object.keys(briefAnswers).forEach(k => {
      const v = String(briefAnswers[k] || '').trim();
      if (!v) return;
      if (!briefEmail && /e-?mail/i.test(k) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) briefEmail = v;
      if (!briefWa && /(wa|whatsapp|phone|telp|hp)/i.test(k) && v.replace(/[^\d]/g, '').length >= 9) briefWa = v;
    });
    const email = propPayload.email || data.client_email || (data.commercial && data.commercial.client_email) || briefEmail || '';
    const wa = propPayload.wa || data.client_wa || (data.commercial && data.commercial.client_wa) || briefWa || '';
    const address = propPayload.address || '';
    const liveUrl = U.sanitizeHttpUrl(urls.live || '') || '';

    const setIfEmpty = (id, val) => {
      if (!val) return;
      const el = document.getElementById(id);
      if (el && !String(el.value || '').trim()) el.value = val;
    };

    setIfEmpty('prop-company', company);
    setIfEmpty('prop-pic-name', picName);
    setIfEmpty('prop-email', email);
    setIfEmpty('prop-wa', wa);
    const prefillHint = document.getElementById('prop-contact-prefill-hint');
    if (prefillHint) {
      prefillHint.textContent = (email || wa)
        ? (isEn() ? 'Email & WhatsApp were filled in automatically from your request details — please check them and correct if needed before submitting.'
                  : 'Email & WhatsApp terisi otomatis dari data permintaan Anda — periksa dulu, betulkan bila perlu sebelum kirim.')
        : (isEn() ? 'Fill in an active email & WhatsApp number so the proposal copy and project updates reach you.'
                  : 'Isi email & nomor WhatsApp aktif agar salinan proposal dan kabar proyek sampai ke Anda.');
    }
    setIfEmpty('rev-client-name', picName);
    setIfEmpty('rev-client-email', email);
    setIfEmpty('uat-tester-name', picName);
    setIfEmpty('uat-tester-email', email);
    setIfEmpty('gl-pic-name', picName);
    setIfEmpty('gl-pic-email', email);
    setIfEmpty('gl-store-url', liveUrl);
    setIfEmpty('bast-receiver-name', picName);
    setIfEmpty('bast-receiver-email', email);
    setIfEmpty('bast-store-url', liveUrl);

    const intakeForm = document.getElementById('client-intake-form');
    if (intakeForm) {
      const setFormIfEmpty = (name, val) => {
        if (!val) return;
        const el = intakeForm.elements.namedItem(name);
        if (el && !String(el.value || '').trim()) el.value = val;
      };
      const brandPrefill = String(
        data.brand_name ||
        (data.project_config && data.project_config.brand_name) ||
        company ||
        ''
      ).trim();
      setFormIfEmpty('BRAND_NAME', brandPrefill);
      setFormIfEmpty('EMAIL_CS', email);
      setFormIfEmpty('WA_NUMBER', wa);
      setFormIfEmpty('ADDRESS', address);
    }
  }

  function updateClientFirstStageChromeVisibility(data) {
    const greetEl = document.getElementById('client-greeting-bar');
    const contactEl = document.getElementById('client-studio-contact-bar');
    const pagesWrap = document.getElementById('portal-pages-wrap');
    const hasPortalWrap = Boolean(pagesWrap && !pagesWrap.classList.contains('hidden'));
    const visiblePages = data ? getVisibleClientPages(data) : [];
    const firstKey = visiblePages.length ? visiblePages[0].key : 'kickoff';
    const curKey = Api.HubState.currentPage || '';
    const isFirstStage = Boolean(data && hasPortalWrap && curKey && curKey === firstKey);
    if (greetEl) greetEl.classList.toggle('hidden', !isFirstStage);
    if (contactEl) {
      const hasContactContent = Boolean(contactEl.innerHTML && contactEl.innerHTML.trim());
      contactEl.classList.toggle('hidden', !isFirstStage || !hasContactContent);
    }
  }


  /* Tombol WhatsApp klien -> studio (wa.me prefilled, tidak auto-kirim).
   * Hanya tampil bila nomor studio memang terbuka untuk klien ini
   * (proposal disetujui, aturan PDP yang sama dengan contact bar). */
  function renderClientWaButtons(data) {
    const targets = [
      ['page-proposal', 'client_proposal_question', 'wa.btn_client_proposal', 'Tanya Proposal via WhatsApp'],
      ['page-invoice', 'client_payment_proof', 'wa.btn_client_proof', 'Kabar Bukti Bayar via WhatsApp'],
      ['page-data', 'client_data_submitted', 'wa.btn_client_data', 'Kabar Data Terkirim via WhatsApp'],
      ['page-kickoff', 'client_progress_question', 'wa.btn_client_progress', 'Tanya Progres via WhatsApp'],
      ['page-bast', 'client_completion_confirmation', 'wa.btn_client_completion', 'Konfirmasi Selesai via WhatsApp']
    ];
    const com = data ? U.resolveStudioCommercial(data.commercial || {},
      data.agency_name || C.DEFAULT_AGENCY_NAME, data.agency_whatsapp || '') : {};
    const waRaw = (data && data.proposal_agreed_for_contact)
      ? String(data.agency_whatsapp || com.developer_contact || '').trim() : '';
    const templates = U.resolveWaTemplates(data && data.wa_templates);
    const phases = (data && data.milestones && Array.isArray(data.milestones.phases))
      ? data.milestones.phases : [];
    const stage = phases.find(ph => ph && ph.status === 'IN_PROGRESS') ||
      phases.find(ph => ph && ph.status === 'PENDING') || phases[phases.length - 1] || null;
    const invoices = (data && Array.isArray(data.invoices)) ? data.invoices : [];
    const proofInv = invoices.find(x => x.status === 'VERIFYING') ||
      invoices.filter(x => x.status !== 'PAID' && x.status !== 'VOID')
        .sort((a, b) => String(a.due_date || '').localeCompare(String(b.due_date || '')))[0] ||
      invoices[invoices.length - 1] || null;
    const finalInv = invoices.filter(x => x.status !== 'PAID' && x.status !== 'VOID')
      .sort((a, b) => String(b.due_date || '').localeCompare(String(a.due_date || '')))[0] || proofInv;
    const nums = U.clientNumbers(data || {});
    targets.forEach(([sectionId, tplKey, labelKey, fallback]) => {
      const section = document.getElementById(sectionId);
      if (!section) return;
      let row = section.querySelector(':scope > .client-wa-row');
      const tpl = templates[tplKey] || {};
      const pageKey = sectionId.replace('page-', '');
      const rev = (data && data.review_status && data.review_status[pageKey]) || {};
      const vars = {
        studio: (data && data.agency_name) || C.DEFAULT_AGENCY_NAME,
        nama: U.waGreetingName(data && data.client_name, isEn(), data && data.wa_greeting_names),
        proyek: (data && (data.brand_name || data.client_name)) || (isEn() ? 'your project' : 'proyek Anda'),
        nomor: (data && data.project_id) || '',
        status: rev.status ? U.translateStatusLabel(rev.status)
          : (stage ? U.translateStatusLabel(stage.status) : ''),
        tahap: stage ? tl(stage.title || stage.phase || '') : '',
        total: '', batas: '', aksi: '', portal: '',
        sla: nums.sla_review_business_days, validitas: nums.proposal_validity_days, bank: ''
      };
      if (tplKey === 'client_proposal_question') {
        vars.nomor = com.sow_number || vars.nomor;
      } else if (tplKey === 'client_payment_proof' && proofInv) {
        vars.nomor = proofInv.invoice_no || vars.nomor;
        vars.total = U.formatIdr(proofInv.grand_total);
        vars.status = U.translateStatusLabel(proofInv.status);
        vars.batas = proofInv.due_date ? U.formatDateDisplay(proofInv.due_date, '') : '';
      } else if (tplKey === 'client_completion_confirmation' && finalInv) {
        vars.nomor = finalInv.invoice_no || vars.nomor;
        vars.total = U.formatIdr(finalInv.grand_total);
        vars.status = U.translateStatusLabel(finalInv.status);
        vars.batas = finalInv.due_date ? U.formatDateDisplay(finalInv.due_date, '') : '';
      }
      const msg = U.fillWaTemplate(U.waTemplateText(templates, tplKey, isEn()), vars);
      const href = waRaw ? U.buildWaHref(waRaw, msg) : '';
      if (!href) {
        if (row) row.remove();
        return;
      }
      if (!row) {
        row = document.createElement('div');
        row.className = 'wa-template-row client-wa-row no-print';
        section.insertBefore(row, section.firstChild);
      }
      row.innerHTML = '<a href="' + U.escapeHtml(href) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm wa-tpl-btn">' +
        U.escapeHtml(t(labelKey, fallback)) + '</a>';
    });
  }

  function renderClientStudioContactBar(data) {
    const bar = document.getElementById('client-studio-contact-bar');
    if (!bar) return;
    if (!data || typeof data !== 'object') {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      updateClientFirstStageChromeVisibility(null);
      return;
    }
    const en = isEn();
    const email = String(data.agency_email || '').trim();
    const com = U.resolveStudioCommercial(data.commercial || {}, data.agency_name || C.DEFAULT_AGENCY_NAME, data.agency_whatsapp || '');
    const waAllowed = Boolean(data.proposal_agreed_for_contact);
    const waRaw = waAllowed ? String(data.agency_whatsapp || com.developer_contact || '').trim() : '';
    const waDigits = waRaw.replace(/[^\d]/g, '');
    const waNorm = waDigits.startsWith('0') ? ('62' + waDigits.slice(1)) : waDigits;
    const subj = encodeURIComponent('[' + (data.agency_name || C.DEFAULT_AGENCY_NAME) + '] ' + (data.project_id || '') + ' - ' + (data.client_name || ''));
    const mailHref = email ? ('mailto:' + email + '?subject=' + subj) : '';
    const waMsg = U.formatWaMessage([
      (en ? 'Hi ' : 'Halo ') + (data.agency_name || C.DEFAULT_AGENCY_NAME) +
        ((en ? ', I am ' : ', saya ') + U.waGreetingName(data.client_name, en, data.wa_greeting_names)) +
        ((data.brand_name || data.client_name) ? ((en ? ' from ' : ' dari ') + (data.brand_name || data.client_name) + '.') : '.'),
      '',
      en ? 'I have a question about the project.' : 'Saya mau tanya soal proyeknya.',
      '',
      en ? 'My question:' : 'Pertanyaan saya:'
    ].join('\n'));
    const waHref = waNorm ? U.sanitizeHttpUrl('https://wa.me/' + waNorm + '?text=' + encodeURIComponent(waMsg), false) : '';

    bar.innerHTML =
      '<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px;">' +
        '<div>' +
          '<strong style="font-size:13px;">' + U.escapeHtml(en ? 'Official Studio Communication Channels' : 'Kanal Komunikasi Resmi Studio') + '</strong> ' +
          '<span class="badge ' + (waAllowed ? 'badge-ok' : 'badge-neutral') + '">' +
            U.escapeHtml(waAllowed ? (en ? 'Email & WhatsApp Active' : 'Email Resmi & WhatsApp Aktif') : (en ? 'Official Email Only (PDP)' : 'Email Resmi Saja (PDP)')) +
          '</span>' +
        '</div>' +
        '<div class="actions-row">' +
          (mailHref ? '<a href="' + U.escapeHtml(mailHref) + '" class="btn btn-sm">' + U.escapeHtml(en ? 'Official Email: ' : 'Email Resmi: ') + U.escapeHtml(email) + '</a>' : '') +
          (waAllowed && waRaw ? (waHref ? '<a href="' + U.escapeHtml(waHref) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary">WhatsApp: ' + U.escapeHtml(waRaw) + '</a>' : '<span>WhatsApp: <strong>' + U.escapeHtml(waRaw) + '</strong></span>') : '') +
        '</div>' +
      '</div>' +
      (!waAllowed
        ? '<div class="hint" style="margin-top:6px;">' + U.escapeHtml(en
            ? 'For personal data protection (PDP), initial communication uses the studio official email above. Developer WhatsApp contact unlocks automatically after you agree to the Proposal & Work Agreement.'
            : 'Untuk menjaga perlindungan data pribadi (PDP), komunikasi awal dilakukan melalui email resmi studio di atas. Nomor WhatsApp pengembang akan terbuka otomatis setelah Anda menyetujui Proposal & Kesepakatan Kerja.') + '</div>'
        : '');
    updateClientFirstStageChromeVisibility(data);
  }

  // Pola status yang sama di semua tahap: menunggu Anda / sedang kami kerjakan
  // + aksi berikutnya yang konkret + batas waktu/SLA-nya. Tanggal diambil
  // dari data nyata (jatuh tempo invoice, target tahap, masa berlaku
  // proposal); bila tidak ada tanggal, ditampilkan panduan jujurnya.
  function renderClientNextActionBar(data) {
    const bar = document.getElementById('client-next-action-bar');
    const txtEl = document.getElementById('client-next-action-text');
    const btn = document.getElementById('btn-client-next-action');
    if (!bar || !txtEl || !btn) return;
    if (!data || !data.active_pages) {
      bar.classList.add('hidden');
      return;
    }

    const en = isEn();
    const visiblePages = getVisibleClientPages(data);
    const states = data.latest_states || {};
    const rev = data.review_status || {};
    const invoices = Array.isArray(data.invoices) ? data.invoices.filter(x => x.status !== 'DRAFT' && x.status !== 'VOID') : [];
    const com = (data.commercial && typeof data.commercial === 'object') ? data.commercial : {};
    const isAgreed = U.isProjectPriceAgreed ? U.isProjectPriceAgreed(data, invoices) : Boolean(com.price_agreed);
    const numericPrice = U.parseIdrNumber ? U.parseIdrNumber(com.package_price) : 0;
    const phases = (data.milestones && Array.isArray(data.milestones.phases)) ? data.milestones.phases : [];

    const nums = U.clientNumbers(data);
    const slaSigit = en
      ? ('Response target: within ' + nums.sla_review_business_days + ' business day(s) (Mon\u2013Fri, WIB business hours). Nothing needed from you for now.')
      : ('Target tanggapan: maks. ' + nums.sla_review_business_days + ' hari kerja (Senin\u2013Jumat jam kerja WIB). Anda tidak perlu melakukan apa-apa dulu.');
    const phaseTarget = (pageKey) => {
      const ph = phases.find(x => x && String(x.page_key || '').trim().toLowerCase() === pageKey && x.target_date);
      return ph ? U.formatDateDisplay(ph.target_date, String(ph.target_date)) : '';
    };
    const targetOr = (pageKey, fallback) => {
      const td = phaseTarget(pageKey);
      return td ? ((en ? 'Stage target: ' : 'Target tahap ini: ') + td + '.') : fallback;
    };
    const invoiceDeadline = (pool) => {
      const open = pool.filter(inv => inv.status === 'UNPAID' || inv.status === 'OVERDUE');
      const dated = open.filter(inv => inv.due_date).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
      if (dated.length) {
        const inv = dated[0];
        const due = U.formatDateDisplay(inv.due_date, String(inv.due_date));
        return inv.status === 'OVERDUE' || String(inv.due_date || '') < new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
          ? (en ? ('Due date ' + due + ' has passed \u2014 please settle it so the schedule does not slip further.')
                : ('Jatuh tempo ' + due + ' sudah lewat \u2014 mohon segera diselesaikan agar jadwal tidak makin bergeser.'))
          : (en ? ('Due date: ' + due + '. Work continues once payment is received.')
                : ('Jatuh tempo: ' + due + '. Pengerjaan berlanjut setelah pembayaran diterima.'));
      }
      return en ? 'No due date set yet \u2014 settling it sooner keeps the schedule on track.'
                : 'Belum ada tanggal jatuh tempo \u2014 makin cepat diselesaikan, jadwal makin aman.';
    };
    const proposalDeadline = () => {
      const validUntil = com.proposal_valid_until || com.valid_until || data.proposal_valid_until;
      if (validUntil) {
        const d = U.formatDateDisplay(validUntil, String(validUntil));
        return en ? ('Proposal valid until ' + d + ' (' + nums.proposal_validity_days + ' days from issue) \u2014 approve before then to keep this price and schedule.')
                  : ('Proposal berlaku sampai ' + d + ' (' + nums.proposal_validity_days + ' hari sejak diterbitkan) \u2014 setujui sebelum tanggal itu agar harga & jadwal ini tetap berlaku.');
      }
      return en ? 'Proposal is valid for ' + nums.proposal_validity_days + ' days from issue \u2014 approve within that window to keep this price and schedule.'
                : 'Proposal berlaku ' + nums.proposal_validity_days + ' hari sejak diterbitkan \u2014 setujui dalam masa itu agar harga & jadwal ini tetap berlaku.';
    };

    let targetPage = '';
    let message = '';
    let owner = 'you'; // you = menunggu Anda, sigit = sedang kami kerjakan
    let deadline = '';

    const revNeed = visiblePages.find(p => rev[p.key] && rev[p.key].status === 'REVISION_NEEDED');
    if (revNeed) {
      targetPage = revNeed.key;
      owner = 'you';
      message = t('next.revision', 'Ada catatan penyesuaian dari pengembang pada salah satu dokumen.') + ' (' + getPageLabel(targetPage) + ')';
      deadline = targetOr(targetPage, en ? 'Please fix it soon \u2014 the next stage is waiting on this revision.'
                                         : 'Mohon segera diperbaiki \u2014 tahap berikutnya menunggu revisi ini.');
    } else if (visiblePages.some(p => rev[p.key] && rev[p.key].status === 'PENDING_REVIEW' && p.key !== 'invoice')) {
      const pendingReview = visiblePages.find(p => rev[p.key] && rev[p.key].status === 'PENDING_REVIEW' && p.key !== 'invoice');
      targetPage = pendingReview.key;
      owner = 'sigit';
      message = en ? ('Your document in ' + getPageLabel(pendingReview.key) + ' has been submitted and is being reviewed by our team.')
                   : ('Dokumen Anda di ' + getPageLabel(pendingReview.key) + ' sudah terkirim dan sedang ditinjau tim kami.');
      deadline = slaSigit;
    } else {
      for (let i = 0; i < visiblePages.length; i++) {
        const p = visiblePages[i];
        if (p.key === 'kickoff' || p.key === 'revisi') continue;
        if (p.isCustom) {
          if (isCustomInvoiceStage(p)) {
            if (!isAgreed && numericPrice > 0) {
              targetPage = p.key;
              owner = 'you';
              message = en ? 'Confirm the agreed package price/fee in ' + getPageLabel(p.key) + '.' : 'Konfirmasikan kesepakatan harga/biaya proyek di ' + getPageLabel(p.key) + '.';
              deadline = proposalDeadline();
              break;
            }
            if (invoices.some(inv => inv.status !== 'PAID' && inv.status !== 'VERIFYING')) {
              targetPage = p.key;
              owner = 'you';
              message = t('next.invoice', 'Selesaikan pembayaran tagihan yang aktif agar pengerjaan berlanjut.');
              deadline = invoiceDeadline(invoices);
              break;
            }
            if (invoices.some(inv => inv.status === 'VERIFYING') && !isClientPageStageDone(p.key, data)) {
              targetPage = p.key;
              owner = 'sigit';
              message = en ? 'Payment proof received and is being verified by our team.' : 'Bukti pembayaran sudah diterima dan sedang diverifikasi tim kami.';
              deadline = slaSigit;
              break;
            }
            continue;
          }
          if (!isClientPageStageDone(p.key, data)) {
            targetPage = p.key;
            owner = 'sigit';
            message = en
              ? ('Current active stage: ' + getPageLabel(p.key) + ' \u2014 being worked on by our team.')
              : ('Tahap aktif saat ini: ' + getPageLabel(p.key) + ' \u2014 sedang dikerjakan tim kami.');
            deadline = targetOr(p.key, slaSigit);
            break;
          }
          continue;
        }
        if (p.key === 'proposal' && (!states.proposal || states.proposal.mode !== 'SUBMIT') && !isClientPageStageDone('proposal', data)) {
          targetPage = 'proposal';
          owner = 'you';
          message = t('next.proposal', 'Tinjau dan setujui proposal kerja sama proyek.');
          deadline = proposalDeadline();
          break;
        }
        if (p.key === 'invoice') {
          const invMatch = findMatchingInvoicesForStage('invoice', p, data);
          const stageInvs = invMatch.matched.length ? invMatch.matched : invMatch.all;
          if (!isAgreed && numericPrice > 0) {
            targetPage = 'invoice';
            owner = 'you';
            message = en ? 'Confirm the agreed package price/fee in Invoice.' : 'Konfirmasikan kesepakatan harga/biaya proyek di menu Tagihan.';
            deadline = proposalDeadline();
            break;
          }
          if (stageInvs.some(inv => inv.status !== 'PAID' && inv.status !== 'VERIFYING')) {
            targetPage = 'invoice';
            owner = 'you';
            message = t('next.invoice', 'Selesaikan pembayaran tagihan yang aktif agar pengerjaan berlanjut.');
            deadline = invoiceDeadline(stageInvs);
            break;
          }
          if (stageInvs.some(inv => inv.status === 'VERIFYING') && !isClientPageStageDone('invoice', data)) {
            targetPage = 'invoice';
            owner = 'sigit';
            message = en ? 'Payment proof received and is being verified by our team.' : 'Bukti pembayaran sudah diterima dan sedang diverifikasi tim kami.';
            deadline = slaSigit;
            break;
          }
          if (isAgreed && !stageInvs.length && !isClientPageStageDone('invoice', data)) {
            targetPage = 'invoice';
            owner = 'sigit';
            message = en ? 'Price agreed. Our team still needs to issue the invoice.' : 'Harga sudah disepakati. Tim kami masih perlu menerbitkan tagihan.';
            deadline = slaSigit;
            break;
          }
          continue;
        }
        if (p.key === 'data' && (!states.data || states.data.mode !== 'SUBMIT') && !isClientPageStageDone('data', data)) {
          targetPage = 'data';
          owner = 'you';
          const comp = computeDataCompleteness();
          message = t('next.data', 'Lengkapi materi dan informasi bisnis yang diperlukan tim studio.') +
            (comp.total ? (en ? (' Data completeness so far: ' + comp.pct + '%.') : (' Kelengkapan data saat ini: ' + comp.pct + '%.')) : '');
          deadline = targetOr('data', en ? 'Complete it before the next work stage starts \u2014 you can fill it gradually and save a draft.'
                                        : 'Lengkapi sebelum pengerjaan tahap berikutnya dimulai \u2014 boleh bertahap, simpan sebagai draf.');
          break;
        }
        if (p.key === 'uat' && (!states.uat || states.uat.mode !== 'SUBMIT') && !isClientPageStageDone('uat', data)) {
          targetPage = 'uat';
          owner = 'you';
          message = t('next.uat', 'Uji hasil pengerjaan dan beri persetujuan sebelum rilis.');
          deadline = targetOr('uat', en ? 'No hard deadline, but the release is waiting on your approval.'
                                       : 'Tidak ada tenggat kaku, tapi rilis menunggu persetujuan Anda.');
          break;
        }
        if (p.key === 'golive' && (!states.golive || states.golive.mode !== 'SUBMIT') && !isClientPageStageDone('golive', data)) {
          targetPage = 'golive';
          owner = 'you';
          message = t('next.golive', 'Periksa daftar kesiapan peluncuran website.');
          deadline = targetOr('golive', en ? 'No hard deadline, but launch is waiting on this checklist.'
                                          : 'Tidak ada tenggat kaku, tapi peluncuran menunggu daftar periksa ini.');
          break;
        }
        if (p.key === 'bast' && (!states.bast || states.bast.mode !== 'SUBMIT') && !isClientPageStageDone('bast', data)) {
          targetPage = 'bast';
          owner = 'you';
          message = t('next.bast', 'Konfirmasi serah terima akhir proyek (BAST).');
          deadline = targetOr('bast', en ? 'No hard deadline, but project closing and warranty start from this sign-off.'
                                        : 'Tidak ada tenggat kaku, tapi penutupan proyek & masa garansi dihitung dari persetujuan ini.');
          break;
        }
      }
      if (!targetPage && !message) {
        const pendingReview = visiblePages.find(p => rev[p.key] && rev[p.key].status === 'PENDING_REVIEW');
        owner = 'sigit';
        if (pendingReview) {
          targetPage = pendingReview.key;
          message = en ? ('Your document in ' + getPageLabel(pendingReview.key) + ' has been submitted and is being reviewed by our team.')
                       : ('Dokumen Anda di ' + getPageLabel(pendingReview.key) + ' sudah terkirim dan sedang ditinjau tim kami.');
          deadline = slaSigit;
        } else {
          const curMs = currentMilestoneInfo(data);
          if (curMs && curMs.title) {
            message = en
              ? ('Current stage: ' + curMs.title + ' \u2014 being worked on by our team. The next client page opens automatically once this stage is done.')
              : ('Tahap berjalan: ' + curMs.title + ' \u2014 sedang dikerjakan tim kami. Halaman klien berikutnya terbuka otomatis setelah tahap ini selesai.');
          } else {
            message = t('next.all_good', 'Semua dokumen tahap aktif sudah terkirim. Pantau progres terbaru di Ringkasan.');
          }
          deadline = en ? 'Nothing needed from you right now.' : 'Tidak ada aksi yang ditunggu dari Anda saat ini.';
        }
      }
    }

    const allDoneBar = portalAllDone(data);
    const ownerLabel = allDoneBar
      ? (en ? 'Done \u2713' : 'Selesai \u2713')
      : owner === 'sigit'
        ? (en ? 'Our team is on it' : 'Sedang kami kerjakan')
        : (en ? 'Waiting on you' : 'Menunggu Anda');
    if (allDoneBar) {
      message = en ? 'All stages are complete. Your final documents are in Documents.'
                   : 'Semua tahap selesai. Dokumen final Anda ada di Dokumen.';
      deadline = '';
      targetPage = '';
    }
    const cleanMessage = String(message || '').replace(/^(Langkah berikut|Next step)\s*:\s*/i, '');
    bar.dataset.owner = owner;
    bar.classList.remove('hidden');
    txtEl.innerHTML = '<strong>' + U.escapeHtml(ownerLabel) + ':</strong> ' + U.escapeHtml(cleanMessage) +
      (deadline ? ' <span class="hint">' + U.escapeHtml((en ? 'Deadline/SLA: ' : 'Batas/SLA: ') + deadline) + '</span>' : '');
    if (targetPage && Api.HubState.currentPage !== targetPage) {
      btn.dataset.targetPage = targetPage;
      btn.classList.remove('hidden');
      btn.textContent = t('next.goto_btn', 'Buka Halaman Ini') + ': ' + getPageLabel(targetPage);
    } else {
      btn.dataset.targetPage = '';
      btn.classList.add('hidden');
    }
  }

  function inferPhasePageKeyByTitle(title) {
    const s = String(title || '').trim().toLowerCase();
    if (!s) return '';
    if (/(kickoff|discovery|diskusi awal|progres|panduan)/.test(s)) return 'kickoff';
    if (/(proposal|sow|kesepakatan|penawaran)/.test(s)) return 'proposal';
    if (/(tagihan|invoice|pembayaran|uang muka|\bdp\b|termin|billing)/.test(s)) return 'invoice';
    if (/(pengumpulan data|materi|konten|assets)/.test(s)) return 'data';
    if (/(revisi|perubahan|change request|penyesuaian|review klien)/.test(s)) return 'revisi';
    if (/(uat|qa|uji coba|testing|persetujuan hasil)/.test(s)) return 'uat';
    if (/(go-live|golive|peluncuran|cutover|publish)/.test(s)) return 'golive';
    if (/(bast|serah terima|handover|garansi|sla)/.test(s)) return 'bast';
    return '';
  }

  function currentMilestoneInfo(data) {
    const ms = (data && data.milestones && Array.isArray(data.milestones.phases)) ? data.milestones.phases : [];
    for (let i = 0; i < ms.length; i++) {
      const ph = ms[i];
      if (!ph || ph.enabled === false) continue;
      const st = String(ph.status || '').trim().toUpperCase();
      if (st === 'DONE') continue;
      return {
        title: tl(U.stripOrderPrefix ? U.stripOrderPrefix(String(ph.title || ph.phase || '')) : String(ph.title || ph.phase || '')),
        status: st || 'PENDING',
        page_key: resolveClientPhasePageKey(ph, i, ms.length)
      };
    }
    return null;
  }

  function findNextHiddenDeveloperStage(data, curPageKey) {
    if (!data || !curPageKey) return null;
    const orderedAll = getOrderedClientStages(data);
    const activeSet = new Set(orderedAll.filter(p => p.active === true).map(p => p.key));
    const ms = (data.milestones && Array.isArray(data.milestones.phases)) ? data.milestones.phases : [];
    if (ms.length) {
      const mapped = ms.map((ph, idx) => {
        const title = String((ph && (ph.title || ph.phase)) || '').trim();
        let pk = resolveClientPhasePageKey(ph, idx, ms.length);
        if (!pk && ph && ph.page_key === undefined) {
          pk = inferPhasePageKeyByTitle(title);
        }
        return {
          title: title,
          enabled: ph && ph.enabled !== false,
          page_key: pk
        };
      }).filter(x => x.title);

      if (!mapped.some(x => x.page_key === 'invoice')) {
        const propIdx = mapped.findIndex(x => x.page_key === 'proposal');
        const invStage = orderedAll.find(p => p.key === 'invoice');
        const invTitle = (invStage && invStage.title) || (isEn() ? 'Billing & Payment (DP / Installment)' : 'Tagihan & Pembayaran (DP / Termin)');
        mapped.splice(propIdx !== -1 ? propIdx + 1 : 1, 0, {
          title: invTitle,
          enabled: activeSet.has('invoice'),
          page_key: 'invoice'
        });
      }

      const curMsIdx = mapped.findIndex(x => x.page_key === curPageKey);
      if (curMsIdx !== -1) {
        for (let i = curMsIdx + 1; i < mapped.length; i++) {
          const cand = mapped[i];
          const isUnshown = !cand.enabled || (cand.page_key && !activeSet.has(cand.page_key));
          if (isUnshown) return { title: cand.title, page_key: cand.page_key };
        }
      }
    }
    const curAllIdx = orderedAll.findIndex(p => p.key === curPageKey);
    if (curAllIdx !== -1) {
      for (let i = curAllIdx + 1; i < orderedAll.length; i++) {
        if (orderedAll[i] && orderedAll[i].active !== true) {
          return { title: orderedAll[i].title || orderedAll[i].label || orderedAll[i].key, page_key: orderedAll[i].key };
        }
      }
    }
    if (curPageKey !== 'bast' && ms.length) {
      const anyRemaining = orderedAll.find(p => p && p.key !== curPageKey && p.key !== 'revisi' && p.active !== true);
      if (anyRemaining) {
        return { title: anyRemaining.title || anyRemaining.label || anyRemaining.key, page_key: anyRemaining.key };
      }
    }
    return null;
  }

  function renderClientPager(activeList) {
    const bar = document.getElementById('client-pager-bar');
    const prevBtn = document.getElementById('btn-client-page-prev');
    const nextBtn = document.getElementById('btn-client-page-next');
    const prevLbl = document.getElementById('client-pager-prev-label');
    const nextLbl = document.getElementById('client-pager-next-label');
    const statusEl = document.getElementById('client-pager-status');
    if (!bar || !prevBtn || !nextBtn) return;

    const list = Array.isArray(activeList) ? activeList : [];
    const curIdx = list.findIndex(p => p.key === Api.HubState.currentPage);
    if (!list.length || curIdx === -1) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    const prevPage = curIdx > 0 ? list[curIdx - 1] : null;
    const nextPage = curIdx < list.length - 1 ? list[curIdx + 1] : null;

    prevBtn.disabled = !prevPage;
    prevBtn.dataset.targetPage = prevPage ? prevPage.key : '';
    if (prevLbl) prevLbl.textContent = prevPage ? getPageShortLabel(prevPage.key).replace(/^\d+\.\s*/,'') : '';

    nextBtn.disabled = !nextPage;
    nextBtn.dataset.targetPage = nextPage ? nextPage.key : '';
    if (nextLbl) {
      if (nextPage) {
        nextLbl.textContent = getPageShortLabel(nextPage.key).replace(/^\d+\.\s*/,'');
      } else {
        const nextHidden = findNextHiddenDeveloperStage(Api.HubState.portalData, Api.HubState.currentPage);
        const curMs = currentMilestoneInfo(Api.HubState.portalData);
        if (curMs && curMs.status === 'IN_PROGRESS' && !curMs.page_key) {
          nextLbl.textContent = isEn() ? 'Being worked on' : 'Sedang dikerjakan';
          nextBtn.title = isEn() ? 'This stage is being worked on by our team. The next client page opens automatically once it is done.' : 'Tahap ini sedang dikerjakan tim kami. Halaman klien berikutnya terbuka otomatis setelah tahap ini selesai.';
        } else {
          nextLbl.textContent = nextHidden
            ? (isEn() ? 'Coming up' : 'Menyusul')
            : (isEn() ? 'Done \u2713' : 'Selesai \u2713');
          nextBtn.title = nextHidden ? (isEn() ? 'Opens automatically once the current stage is approved or completed.' : 'Terbuka otomatis setelah tahap berjalan disetujui atau selesai.') : '';
        }
      }
    }

    if (statusEl) {
      // Status tengah mengikuti tahap yang SEDANG DILIHAT klien,
      // bukan posisi pager: membuka tahap lama yang sudah selesai
      // (atau proyek yang seluruhnya selesai) tampil Selesai,
      // bukan Sedang dikerjakan.
      const viewedDone = isClientPageStageDone(
        Api.HubState.currentPage, Api.HubState.portalData);
      const allDone = portalAllDone(Api.HubState.portalData);
      const waitingClient = clientActionPages(Api.HubState.portalData)
        .some(a => a.page === Api.HubState.currentPage);
      statusEl.textContent = allDone
        ? (isEn() ? 'Done \u2713' : 'Selesai \u2713')
        : viewedDone
          ? (isEn() ? 'Done \u2713 \u00b7 archive' : 'Selesai \u2713 \u00b7 arsip')
          : waitingClient
            ? (isEn() ? 'Waiting on you' : 'Menunggu Anda')
            : (isEn() ? 'In progress' : 'Sedang dikerjakan');
    }
  }

  /* --- Fase 5 portal simple (r175, rencana 7) ---
     Beranda tiga hal utama (tahap sekarang, yang perlu Anda lakukan
     bila ada, dokumen sama persis folder final) + peta perjalanan.
     Navigasi menyusut Progres/Dokumen/Bantuan; halaman tahap hanya
     tampil saat relevan (tindakan menunggu / tahap berjalan), tahap
     selesai dibuka dari peta perjalanan dan menunjukkan status
     selesai, bukan form kosong. Bahasa mengikuti bahasa proyek. */
  const PORTAL_SIMPLE_PAGES = ['progres', 'dokumen', 'bantuan'];

  function clientActionPages(data) {
    if (!data || !data.active_pages) return [];
    const visible = getVisibleClientPages(data);
    const states = data.latest_states || {};
    const rev = data.review_status || {};
    const invoices = Array.isArray(data.invoices)
      ? data.invoices.filter(x => x.status !== 'DRAFT' && x.status !== 'VOID') : [];
    const actions = [];
    visible.forEach(p => {
      if (p.key === 'kickoff') return;
      if (rev[p.key] && rev[p.key].status === 'REVISION_NEEDED') {
        actions.push({ page: p.key, kind: 'revision' });
        return;
      }
      if (p.isCustom && isCustomInvoiceStage(p)) {
        const m = findMatchingInvoicesForStage(p.key, p, data);
        const list = m.matched.length ? m.matched : m.all;
        if (list.some(inv => inv.status === 'UNPAID' || inv.status === 'OVERDUE')) {
          actions.push({ page: p.key, kind: 'pay' });
        }
        return;
      }
      if (p.key === 'invoice') {
        const m = findMatchingInvoicesForStage('invoice', p, data);
        const list = m.matched.length ? m.matched : m.all;
        if (list.some(inv => inv.status === 'UNPAID' || inv.status === 'OVERDUE')) {
          actions.push({ page: 'invoice', kind: 'pay' });
        }
        return;
      }
      if (['proposal', 'data', 'uat', 'golive', 'bast'].indexOf(p.key) !== -1 &&
          (!states[p.key] || states[p.key].mode !== 'SUBMIT') &&
          !isClientPageStageDone(p.key, data)) {
        actions.push({ page: p.key,
          kind: p.key === 'data' ? 'fill' : 'sign' });
      }
    });
    return actions;
  }

  function portalJourneyStages(data) {
    const msVis = getVisibleClientMilestones(data);
    const activePages = (data && data.active_pages) || {};
    const invoices = Array.isArray(data && data.invoices) ? data.invoices : [];
    const unpaid = invoices.some(inv =>
      inv.status === 'UNPAID' || inv.status === 'OVERDUE');
    const stages = msVis.visible.map(item => ({
      key: item.linkedKey || '',
      title: tl(U.stripOrderPrefix
        ? U.stripOrderPrefix(String(item.phase.title || item.phase.phase || ''))
        : String(item.phase.title || '')),
      done: item.isDone,
      current: item.isInProgress,
      active: !item.linkedKey || activePages[item.linkedKey] !== false
    }));
    return { journey: U.buildJourneyMap(stages, { unpaid }), unpaid };
  }

  function portalAllDone(data) {
    const msVis = getVisibleClientMilestones(data);
    return Boolean(data && (data.is_archived ||
      (msVis.visible.length && msVis.visible.every(x => x.isDone))));
  }

  function portalLandingPage(data, requested) {
    const req = String(requested || '').trim().toLowerCase();
    const actions = clientActionPages(data);
    if (actions.length) {
      return U.resolvePortalLanding({
        actionPages: actions.map(a => a.page) }).page;
    }
    if (PORTAL_SIMPLE_PAGES.indexOf(req) !== -1) return req;
    if (req && getOrderedClientStages(data).some(p => p.key === req) &&
        isClientPageStageDone(req, data)) return req;
    const curMs = currentMilestoneInfo(data);
    const visible = getVisibleClientPages(data);
    const currentPage = curMs && curMs.page_key &&
      visible.some(p => p.key === curMs.page_key) && curMs.page_key !== 'kickoff'
      ? curMs.page_key : '';
    const states = (data && data.latest_states) || {};
    const latest = Object.keys(states)
      .filter(k => visible.some(p => p.key === k))
      .sort((a, b) => String(states[b].updated_at || '')
        .localeCompare(String(states[a].updated_at || '')))[0] || '';
    return U.resolvePortalLanding({
      actionPages: [], allDone: portalAllDone(data),
      currentPage, latestPage: latest,
      documentsPage: 'dokumen', progressPage: 'progres'
    }).page;
  }

  function relevantStageTabs(data) {
    const visible = getVisibleClientPages(data);
    const keep = {};
    clientActionPages(data).forEach(a => { keep[a.page] = true; });
    const curMs = currentMilestoneInfo(data);
    if (curMs && curMs.page_key) keep[curMs.page_key] = true;
    if (Api.HubState.currentPage) keep[Api.HubState.currentPage] = true;
    return visible.filter(p => p.key !== 'kickoff' && keep[p.key]);
  }

  function portalDocRowsHtml(data) {
    const docs = ((data && data.project_config &&
      data.project_config.generated_documents) || []).slice();
    const latest = {};
    docs.forEach(doc => {
      const key = doc.kind + '|' + (doc.invoice_no || doc.doc_no || '');
      if (!latest[key] || (Number(doc.version) || 0) >
          (Number(latest[key].version) || 0)) latest[key] = doc;
    });
    const rows = Object.keys(latest).map(k => latest[k])
      .sort((a, b) => String(b.generated_at || '')
        .localeCompare(String(a.generated_at || '')));
    if (!rows.length) {
      return '<p class="hint">' + U.escapeHtml(isEn()
        ? 'Project documents will appear here once issued.'
        : 'Dokumen proyek akan muncul di sini setelah diterbitkan.') + '</p>';
    }
    return rows.map(doc => {
      const url = U.sanitizeHttpUrl(doc.drive_url || '');
      const can = Boolean(url && doc.sharing !== 'private');
      return '<div class="client-doc-row"><div><strong>' +
        U.escapeHtml(doc.title || doc.kind) + '</strong>' +
        '<div class="hint">' + U.escapeHtml(
          [doc.doc_no, doc.file_name, doc.generated_at]
            .filter(Boolean).join(' · ')) + '</div></div>' +
        (can
          ? '<a class="btn btn-sm btn-primary" href="' + U.escapeHtml(url) +
            '" target="_blank" rel="noopener noreferrer">' +
            U.escapeHtml(U.portalTerm('download', isEn())) + '</a>'
          : '<span class="badge badge-neutral">' + U.escapeHtml(isEn()
              ? 'Download is currently closed by the studio.'
              : 'Unduhan sedang ditutup studio.') + '</span>') +
        '</div>';
    }).join('');
  }

  function renderPortalHome(data) {
    const wrap = document.getElementById('portal-home-wrap');
    if (!wrap || !data) return;
    const en = isEn();
    const term = key => U.portalTerm(key, en);
    const curMs = currentMilestoneInfo(data);
    const allDone = portalAllDone(data);
    const actions = clientActionPages(data);
    const journey = portalJourneyStages(data).journey;
    const warranty = data.project_config &&
      data.project_config.warranty_end_date;
    const currentCard = '<div class="portal-home-card">' +
      '<div class="portal-home-label">' + U.escapeHtml(term('current_stage')) + '</div>' +
      '<strong class="portal-home-title">' + U.escapeHtml(allDone
        ? term('final_summary')
        : (curMs && curMs.title ? curMs.title
          : (en ? 'Getting started' : 'Memulai proyek'))) + '</strong>' +
      '<div class="hint">' + U.escapeHtml(allDone
        ? (en ? 'All stages are complete. Your final documents are below.'
              : 'Semua tahap selesai. Dokumen final Anda ada di bawah.')
        : (actions.length
            ? (en ? 'Waiting on you — see below.' : 'Menunggu Anda — lihat di bawah.')
            : (en ? 'Being worked on by our team. Nothing needed from you right now.'
                  : 'Sedang kami kerjakan. Tidak ada yang perlu Anda lakukan saat ini.'))) +
      (warranty ? ' ' + U.escapeHtml(term('warranty_until') + ': ' +
        U.formatDateDisplay(warranty, warranty) + '.') : '') +
      '</div></div>';
    const actionCard = actions.length
      ? '<div class="portal-home-card portal-home-action">' +
        '<div class="portal-home-label">' + U.escapeHtml(term('your_action')) + '</div>' +
        actions.map(a =>
          '<div class="portal-home-action-row"><span>' +
          U.escapeHtml(getPageLabel(a.page, data)) + '</span>' +
          '<button type="button" class="btn btn-sm btn-primary" data-home-open="' +
          U.escapeHtml(a.page) + '">' + U.escapeHtml(
            a.kind === 'pay' ? term('pay')
              : a.kind === 'sign' ? term('sign')
              : (en ? 'Open' : 'Buka')) + '</button></div>').join('') +
        '</div>'
      : '';
    const docsCard = '<div class="portal-home-card">' +
      '<div class="portal-home-label">' + U.escapeHtml(term('documents')) + '</div>' +
      '<div id="portal-home-docs">' + portalDocRowsHtml(data) + '</div>' +
      '<button type="button" class="btn btn-sm" data-home-open="dokumen">' +
      U.escapeHtml(en ? 'Open all documents' : 'Buka semua dokumen') +
      '</button></div>';
    const journeyHtml = journey.length ? '<div class="portal-journey">' +
      '<div class="portal-home-label">' + U.escapeHtml(term('journey')) + '</div>' +
      '<ol class="portal-journey-list">' + journey.map(st => {
        const label = en ? st.label_en : st.label_id;
        const reason = en ? st.reason_en : st.reason_id;
        return '<li class="portal-journey-item is-' + st.state + '">' +
          '<span class="portal-journey-dot" aria-hidden="true">' +
          (st.state === 'done' ? '\u2713' : '') + '</span>' +
          '<span class="portal-journey-text"><strong>' +
          U.escapeHtml(label) + '</strong>' +
          (reason ? '<span class="hint"> \u2014 ' +
            U.escapeHtml(reason.replace(/^Menyusul /, '').replace(/^Coming up /, '')) +
            '</span>' : '') +
          '</span></li>';
      }).join('') + '</ol></div>' : '';
    wrap.innerHTML = '<div class="portal-home-grid">' + currentCard +
      actionCard + docsCard + '</div>' + journeyHtml;
  }

  function renderPortalHelp(data) {
    const body = document.getElementById('bantuan-body');
    if (!body || !data) return;
    const en = isEn();
    const title = document.getElementById('bantuan-title');
    const sub = document.getElementById('bantuan-sub');
    if (title) title.textContent = U.portalTerm('help', en);
    if (sub) sub.textContent = en
      ? 'Questions about the project? Contact the studio through the official channels below.'
      : 'Ada pertanyaan soal proyek? Hubungi studio lewat kanal resmi di bawah.';
    const email = String(data.agency_email || '').trim();
    const waAllowed = Boolean(data.proposal_agreed_for_contact);
    const waRaw = waAllowed ? String(data.agency_whatsapp || '').trim() : '';
    const waMsg = en ? 'Hello, I have a question about the project.'
      : 'Halo, saya mau tanya soal proyeknya.';
    const waHref = waRaw ? U.buildWaHref(waRaw, waMsg) : '';
    body.innerHTML = '<div class="actions-row">' +
      (email ? '<a class="btn" href="mailto:' + U.escapeHtml(email) + '">' +
        U.escapeHtml((en ? 'Official email: ' : 'Email resmi: ') + email) + '</a>' : '') +
      (waHref ? '<a class="btn btn-primary" target="_blank" rel="noopener noreferrer" href="' +
        U.escapeHtml(waHref) + '">WhatsApp</a>' : '') +
      '</div>' + (!waAllowed
        ? '<p class="hint" style="margin-top:10px;">' + U.escapeHtml(en
            ? 'Developer WhatsApp opens after you agree to the Proposal & Work Agreement.'
            : 'WhatsApp pengembang terbuka setelah Anda menyetujui Proposal & Kesepakatan Kerja.') + '</p>'
        : '');
    const docTitle = document.getElementById('dokumen-title');
    const docSub = document.getElementById('dokumen-sub');
    if (docTitle) docTitle.textContent = U.portalTerm('documents', en);
    if (docSub) docSub.textContent = en
      ? 'Download freely for your archive. This list matches the final folder exactly.'
      : 'Unduh bebas untuk arsip Anda. Daftar ini sama persis dengan isi folder final.';
  }

  function renderHolidayBanner(data) {
    const banner = document.getElementById('portal-holiday-banner');
    if (!banner) return;
    const h = data && data.holiday_mode;
    if (!h || !h.active) { banner.classList.add('hidden'); banner.textContent = ''; return; }
    banner.textContent = isEn() ? (h.notice_en || h.notice_id || '')
      : (h.notice_id || '');
    banner.classList.remove('hidden');
  }

  function applyProjectLanguage(data) {
    if (!data || isPreviewMode()) return;
    const lang = U.normalizeProjectLanguage(
      data.project_language ||
      (data.project_config && data.project_config.project_language));
    document.querySelectorAll('#client-workspace-view [data-toggle-lang]')
      .forEach(btn => btn.classList.add('hidden'));
    if (I18n && typeof I18n.getLang === 'function' &&
        I18n.getLang() !== lang && typeof I18n.setLang === 'function') {
      I18n.setLang(lang);
    }
  }

  function renderPortalNav() {
    const navEl = document.getElementById('portal-nav-tabs');
    const data = Api.HubState.portalData;
    if (!navEl) return;
    if (!data || !data.active_pages) {
      navEl.innerHTML = '';
      renderClientPager([]);
      return;
    }
    const activeList = getVisibleClientPages(data);
    const simpleNav = !isPreviewMode();
    const navPages = simpleNav
      ? [{ key: 'progres', simple: true }]
          .concat(relevantStageTabs(data))
          .concat([{ key: 'dokumen', simple: true }, { key: 'bantuan', simple: true }])
      : activeList;
    navEl.innerHTML = navPages.map(p => {
      if (p.simple) {
        const isActiveSimple = Api.HubState.currentPage === p.key ||
          (p.key === 'progres' && Api.HubState.currentPage === 'kickoff');
        const lblSimple = U.portalTerm(
          p.key === 'progres' ? 'progress' : p.key === 'dokumen' ? 'documents' : 'help',
          isEn());
        return '<button type="button" role="tab" tabindex="' + (isActiveSimple ? '0' : '-1') +
          '" aria-selected="' + (isActiveSimple ? 'true' : 'false') +
          '" aria-controls="page-' + (p.key === 'progres' ? 'kickoff' : p.key) +
          '" class="nav-tab' + (isActiveSimple ? ' active' : '') +
          '" data-nav-page="' + p.key + '">' +
          '<span class="nav-tab-short">' + U.escapeHtml(lblSimple) + '</span>' +
          '<span class="nav-tab-full">' + U.escapeHtml(lblSimple) + '</span></button>';
      }
      const st = data.latest_states && data.latest_states[p.key];
      const rev = data.review_status && data.review_status[p.key];
      let dotCls = '';
      let statusTxt = '';
      if (p.isCustom) {
        const cSt = getCustomStageEffectiveStatus(p, data);
        dotCls = cSt === 'DONE' ? 'submitted' : (cSt === 'IN_PROGRESS' ? 'draft' : '');
        statusTxt = U.translateStatusLabel(cSt);
      } else if (rev && rev.status === 'REVISION_NEEDED') {
        dotCls = 'revision';
        statusTxt = U.translateStatusLabel('REVISION_NEEDED');
      } else if (rev && rev.status === 'APPROVED') {
        dotCls = 'submitted';
        statusTxt = U.translateStatusLabel('APPROVED');
      } else if (st) {
        dotCls = (st.mode === 'SUBMIT' ? 'submitted' : 'draft');
        statusTxt = (st.mode === 'SUBMIT' ? U.translateStatusLabel('SUBMIT') : t('status.DRAFT', 'Draf'));
      }
      const isActive = Api.HubState.currentPage === p.key;
      const lbl = getPageLabel(p.key, data);
      const shortLbl = getPageShortLabel(p.key, data);
      const isInvoiceNav = p.key === 'invoice' || (p.isCustom && isCustomInvoiceStage(p));
      const ctrlId = (p.isCustom && !isInvoiceNav) ? 'page-custom-stage' : ('page-' + (isInvoiceNav ? 'invoice' : U.escapeHtml(p.key)));
      return '<button type="button" role="tab" tabindex="' + (isActive ? '0' : '-1') + '" aria-selected="' + (isActive ? 'true' : 'false') + '" aria-controls="' + ctrlId + '" class="nav-tab' + (isActive ? ' active' : '') + '" data-nav-page="' + U.escapeHtml(p.key) + '">' +
        '<span class="tab-dot ' + dotCls + '" aria-hidden="true"></span>' +
        '<span class="nav-tab-short">' + U.escapeHtml(shortLbl) + '</span>' +
        '<span class="nav-tab-full">' + U.escapeHtml(lbl) + '</span>' +
        (statusTxt ? '<span class="sr-only"> (' + U.escapeHtml(statusTxt) + ')</span>' : '') +
      '</button>';
    }).join('');

    const activeBtn = navEl.querySelector('.nav-tab.active');
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      try {
        activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      } catch (e) { }
    }
    renderClientPager(PORTAL_SIMPLE_PAGES.indexOf(Api.HubState.currentPage) !== -1 ? [] : activeList);
  }

  function showPortalSyncBanner(show) {
    const banner = document.getElementById('portal-sync-banner');
    if (banner) banner.classList.toggle('hidden', !show);
  }

  function isClientActivelyEditing() {
    const active = document.activeElement;
    const wrap = document.getElementById('portal-pages-wrap');
    if (active && wrap && wrap.contains(active)) {
      const tag = active.tagName;
      if ((tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') && !active.readOnly && !active.disabled) {
        return true;
      }
    }
    const pads = Api.HubState.sigPads || {};
    return Object.keys(pads).some(k => pads[k] && pads[k].drawing);
  }

  function snapshotFocusAndScroll() {
    const active = document.activeElement;
    const snap = { scrollY: window.scrollY || 0, id: '', revNote: '', revStatus: '', value: null, selStart: null, selEnd: null };
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) {
      snap.id = active.id || '';
      snap.revNote = active.getAttribute ? (active.getAttribute('data-rev-note') || '') : '';
      snap.revStatus = active.getAttribute ? (active.getAttribute('data-rev-status') || '') : '';
      snap.value = active.value;
      try { snap.selStart = active.selectionStart; snap.selEnd = active.selectionEnd; } catch (e) { }
    }
    return snap;
  }

  function restoreFocusAndScroll(snap) {
    if (!snap) return;
    let el = null;
    if (snap.revNote) el = U.findByAttrValue(document, 'data-rev-note', snap.revNote);
    else if (snap.revStatus) el = U.findByAttrValue(document, 'data-rev-status', snap.revStatus);
    else if (snap.id) el = document.getElementById(snap.id);
    if (el && snap.value !== null && document.activeElement !== el) {
      // Kembalikan ketikan yang belum tersimpan + fokus persis seperti semula.
      if (el.value !== snap.value) el.value = snap.value;
      try {
        el.focus({ preventScroll: true });
        if (snap.selStart !== null && el.setSelectionRange) el.setSelectionRange(snap.selStart, snap.selEnd);
      } catch (e) { }
    }
    if (Math.abs((window.scrollY || 0) - snap.scrollY) > 2) {
      window.scrollTo(0, snap.scrollY);
    }
  }

  function applyPortalSyncPayload(res, opts) {
    const o = opts || {};
    const focusSnap = snapshotFocusAndScroll();
    const prevData = Api.HubState.portalData || {};
    const sharedDiff = diffSharedDeliverables(prevData, res, 'client');
    const prevLatest = prevData.latest_states || {};
    Api.HubState.portalData = res;
    if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
    lastClientSyncCheckAt = Date.now();
    pendingPortalSyncPayload = null;
    showPortalSyncBanner(false);
    if (Api.HubState.accessToken && !res.preview) {
      writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, res);
    }

    const brandDisplay = getClientBrandDisplayName(res);
    const headerIdentity = formatClientHeaderIdentity(res) || brandDisplay;
    updateClientHeaderPill(headerIdentity);
    if (U && typeof U.updateModeOgMeta === 'function') {
      U.updateModeOgMeta('client', { agencyName: res.agency_name, clientBrand: headerIdentity });
    }
    U.applyStudioBranding(res.agency_name, res.agency_tagline);
    const com = U.resolveStudioCommercial(res.commercial, res.agency_name || C.DEFAULT_AGENCY_NAME, res.agency_whatsapp || '');
    document.getElementById('prop-sow-number').textContent = com.sow_number || ('SOW/' + res.project_id);
    document.getElementById('prop-meta-dev').textContent = com.developer_name || res.agency_name || C.DEFAULT_AGENCY_NAME;
    document.getElementById('prop-meta-price').textContent = U.formatPriceDisplay(com.package_price);
    document.getElementById('prop-meta-dp').textContent = tl(com.dp_percent || 'DP 50% / Pelunasan 50%');
    document.getElementById('prop-meta-timeline').textContent = U.formatDateDisplay(com.timeline_note, '7 - 14 Hari Kerja');
    renderClientProposalTerms(com);

    const configChanged = JSON.stringify(prevData.project_config || {}) !== JSON.stringify(res.project_config || {});
    if (configChanged) {
      renderDynamicProjectConfig(res);
    }

    renderClientKickoff(res);
    renderClientAssetsList();
    renderClientInvoices(res);
    renderReviewBanners(res);

    const nextLatest = res.latest_states || {};
    C.PAGES.forEach(p => {
      const st = nextLatest[p.key];
      const prevSt = prevLatest[p.key];
      const badge = document.getElementById('status-badge-' + p.key);
      const meta = document.getElementById('meta-' + p.key);
      let localDraft = null;
      try {
        const localRaw = sessionStorage.getItem(getClientDraftKey(Api.HubState.projectId, p.key));
        if (localRaw) {
          const parsed = JSON.parse(localRaw);
          localDraft = (parsed && parsed.payload) ? parsed : { savedTs: 0, payload: parsed };
        }
      } catch (e) { }

      syncDeleteServerDraftButton(p.key, res);
      if (!st) {
        if (badge && !localDraft) { badge.textContent = t('status.NOT_SUBMITTED', 'Belum Dikirim'); badge.className = 'badge badge-neutral'; }
        if (meta && !localDraft) meta.textContent = '';
        if (configChanged && localDraft && localDraft.payload) {
          applyPagePayloadByKey(p.key, localDraft.payload);
        }
        return;
      }

      if (badge) {
        badge.textContent = st.mode === 'SUBMIT' ? U.translateStatusLabel('SUBMIT') : 'Draf Tersimpan';
        badge.className = 'badge ' + (st.mode === 'SUBMIT' ? 'badge-ok' : 'badge-warn');
      }
      const serverTs = parseServerTimestampMs(st.updated_at);
      const isLockedProposal = p.key === 'proposal' && isProposalFinalLocked(Api.HubState.portalData);
      if (isLockedProposal) {
        try { sessionStorage.removeItem(getClientDraftKey(Api.HubState.projectId, 'proposal')); } catch (e) { }
      }
      const useLocal = Boolean(!isLockedProposal && !isClientPageReadOnly(p.key, Api.HubState.portalData) && localDraft && localDraft.payload && localDraft.savedTs > serverTs);
      const pad = Api.HubState.sigPads && Api.HubState.sigPads[p.key];
      const hasUnsavedCanvas = Boolean(pad && pad.hasNewStroke && !(savedDriveSig[p.key] && savedDriveSig[p.key].stored));
      const serverChanged = !prevSt || prevSt.updated_at !== st.updated_at || prevSt.mode !== st.mode;

      if (useLocal) {
        if (configChanged && localDraft && localDraft.payload) {
          applyPagePayloadByKey(p.key, localDraft.payload);
        }
      } else if (!hasUnsavedCanvas && (serverChanged || configChanged)) {
        if (meta) meta.textContent = (st.mode === 'SUBMIT' ? 'Terkirim final' : 'Draf tersimpan') + ' pada ' + (st.updated_at || '-');
        applyPagePayloadByKey(p.key, st.payload || {});
      }
    });
    prefillClientContactDefaults(res);
    updateDataProgress();
    renderPortalNav();
    renderClientStudioContactBar(res);
    renderClientNextActionBar(res);
    applyPreviewReadOnlyState(Boolean(res.is_archived));
    applyProposalLockState(res);

    const visiblePages = getVisibleClientPages(res);
    const curPage = Api.HubState.currentPage;
    if (curPage && !visiblePages.some(p => p.key === curPage)) {
      if (visiblePages.length) {
        const nextBtnTarget = (document.getElementById('btn-client-next-action') || {}).dataset ? document.getElementById('btn-client-next-action').dataset.targetPage : '';
        const fallbackKey = (nextBtnTarget && visiblePages.some(p => p.key === nextBtnTarget)) ? nextBtnTarget : visiblePages[0].key;
        switchPortalPage(fallbackKey);
        U.showToast(isEn()
          ? ('Active stage updated by our team. Switched to ' + getPageLabel(fallbackKey, res) + '.')
          : ('Tahapan aktif diperbarui pengembang. Dialihkan ke ' + getPageLabel(fallbackKey, res) + '.'));
      } else {
        switchPortalPage(curPage);
      }
    } else if (!curPage) {
      const target = (Api.HubState.requestedPage && visiblePages.some(p => p.key === Api.HubState.requestedPage))
        ? Api.HubState.requestedPage
        : ((visiblePages[0] && visiblePages[0].key) || 'kickoff');
      if (visiblePages.length) switchPortalPage(target);
    } else if (curPage && curPage.startsWith('custom_')) {
      switchPortalPage(curPage);
    }

    restoreFocusAndScroll(focusSnap);
    if (!o.manual) notifySharedDeliverableDiff(sharedDiff, 'tim kami');
    if (o.manual) {
      U.showToast('Pembaruan portal berhasil dimuat.');
    }
  }

  async function checkClientSyncStatus(opts) {
    const o = opts || {};
    if (isPreviewMode()) {
      stopClientAutoSync();
      return;
    }
    const view = document.getElementById('client-workspace-view');
    const pinGate = document.getElementById('gate-client-pin');
    if (!view || view.classList.contains('hidden')) return;
    if (pinGate && !pinGate.classList.contains('hidden')) return;
    if (document.visibilityState && document.visibilityState !== 'visible') return;
    const token = Api.getClientToken(Api.HubState.accessToken);
    if (!token || !Api.HubState.portalData || Api.HubState.portalData.preview) return;
    if (clientSyncInFlight) return;
    const minGap = o.minCooldownMs !== undefined ? o.minCooldownMs : CLIENT_SYNC_COOLDOWN_MS;
    if (!o.ignoreCooldown && (Date.now() - lastClientSyncCheckAt) < minGap) return;

    clientSyncInFlight = true;
    lastClientSyncCheckAt = Date.now();
    try {
      const statusRes = await Api.apiCall('getPortalSyncStatus', { clientToken: token }, 'POST');
      if (statusRes && statusRes.authExpired) {
        stopClientAutoSync();
        Api.setClientToken(Api.HubState.accessToken, '');
        clearClientPortalCaches();
        U.showToast(statusRes.error || 'Sesi portal berakhir. Masukkan kembali PIN proyek.');
        await loadPortal();
        return;
      }
      if (!statusRes || !statusRes.ok || !statusRes.sync_version) return;
      if (Api.HubState.clientSyncVersion && statusRes.sync_version === Api.HubState.clientSyncVersion) return;

      const stateRes = await Api.apiCall('getPortalState', {
        clientToken: token,
        page: Api.HubState.currentPage || Api.HubState.requestedPage || ''
      }, 'POST');
      if (stateRes && stateRes.authExpired) {
        stopClientAutoSync();
        Api.setClientToken(Api.HubState.accessToken, '');
        clearClientPortalCaches();
        U.showToast(stateRes.error || 'Sesi portal berakhir. Masukkan kembali PIN proyek.');
        await loadPortal();
        return;
      }
      if (!stateRes || !stateRes.ok) {
        if (stateRes && (stateRes.portalDisabled || stateRes.notFound)) {
          stopClientAutoSync();
          showGateLocked(
            'error',
            stateRes.notFound ? 'Proyek Tidak Ditemukan' : 'Portal Proyek Dinonaktifkan',
            stateRes.error || 'Akses portal sedang ditutup.',
            { hideLookup: false }
          );
        }
        return;
      }

      if (isClientActivelyEditing()) {
        // Daftar bersama tetap diperbarui otomatis walau klien sedang
        // mengisi form: hanya tabelnya yang dirender ulang, ketikan,
        // fokus, dan posisi scroll dijaga. Pembaruan lain menunggu banner.
        const sharedDiff = diffSharedDeliverables(Api.HubState.portalData, stateRes, 'client');
        if (sharedDiff.changed) {
          const focusSnap = snapshotFocusAndScroll();
          if (!Api.HubState.portalData.project_config) Api.HubState.portalData.project_config = {};
          Api.HubState.portalData.project_config.shared_deliverables =
            (stateRes.project_config && stateRes.project_config.shared_deliverables) || [];
          renderRevBaselineTable(Api.HubState.portalData);
          restoreFocusAndScroll(focusSnap);
          notifySharedDeliverableDiff(sharedDiff, 'tim kami');
        }
        pendingPortalSyncPayload = stateRes;
        if (stateRes.sync_version) Api.HubState.clientSyncVersion = stateRes.sync_version;
        showPortalSyncBanner(true);
        return;
      }

      applyPortalSyncPayload(stateRes, { manual: false });
    } catch (e) {
      // Abaikan gangguan jaringan sementara saat sinkronisasi latar belakang
    } finally {
      clientSyncInFlight = false;
    }
  }

  function bindClientSyncListeners() {
    if (clientSyncListenersBound) return;
    clientSyncListenersBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkClientSyncStatus({ minCooldownMs: CLIENT_SYNC_COOLDOWN_MS });
      }
    });
    global.addEventListener('focus', () => {
      checkClientSyncStatus({ minCooldownMs: CLIENT_SYNC_COOLDOWN_MS });
    });
    global.addEventListener('agencyhub:mock-storage-sync', () => {
      checkClientSyncStatus({ minCooldownMs: 300 });
    });
  }

  function startClientAutoSync() {
    if (isPreviewMode()) {
      stopClientAutoSync();
      return;
    }
    bindClientSyncListeners();
    stopClientAutoSync();
    clientSyncTimer = setInterval(() => {
      checkClientSyncStatus({ ignoreCooldown: true });
    }, CLIENT_SYNC_INTERVAL_MS);
  }

  function stopClientAutoSync() {
    if (clientSyncTimer) {
      clearInterval(clientSyncTimer);
      clientSyncTimer = null;
    }
  }

  function showGateLocked(illusName, title, desc, options) {
    stopClientAutoSync();
    showPortalSyncBanner(false);
    pendingPortalSyncPayload = null;
    const o = options || {};
    document.getElementById('portal-pages-wrap').classList.add('hidden');
    document.getElementById('gate-client-pin').classList.add('hidden');
    document.getElementById('gate-locked').classList.remove('hidden');
    updateClientFirstStageChromeVisibility(null);
    U.cloneIllusTemplate(illusName || 'empty', 'gate-locked-illus');
    document.getElementById('gate-locked-title').textContent = title;
    document.getElementById('gate-locked-desc').textContent = desc;
    const btnFirst = document.getElementById('btn-go-first-active');
    if (btnFirst) {
      if (o.firstActiveKey) {
        btnFirst.classList.remove('hidden');
        btnFirst.onclick = () => switchPortalPage(o.firstActiveKey);
      } else {
        btnFirst.classList.add('hidden');
      }
    }
    const btnLookup = document.getElementById('btn-gate-open-lookup');
    if (btnLookup) btnLookup.classList.toggle('hidden', o.showLookup !== true);
  }

  function switchPortalPage(pageKey) {
    clientInvoiceShowAllOverride = false;
    const data = Api.HubState.portalData;
    if (PORTAL_SIMPLE_PAGES.indexOf(pageKey) !== -1 && data) {
      document.getElementById('gate-locked').classList.add('hidden');
      document.getElementById('portal-pages-wrap').classList.remove('hidden');
      Api.HubState.currentPage = pageKey;
      const sectionId = pageKey === 'progres' ? 'page-kickoff' : 'page-' + pageKey;
      document.querySelectorAll('#portal-pages-wrap .portal-page').forEach(sec => {
        sec.classList.toggle('hidden', sec.id !== sectionId);
      });
      renderPortalHome(data);
      renderPortalHelp(data);
      renderHolidayBanner(data);
      renderPortalNav();
      renderClientNextActionBar(data);
      updateClientFirstStageChromeVisibility(data);
      return;
    }
    const orderedAll = getOrderedClientStages(data);
    const stageMeta = orderedAll.find(p => p.key === pageKey) || null;
    const isDevEnabled = Boolean(stageMeta && stageMeta.active === true);
    const visiblePages = getVisibleClientPages(data);
    const isUnlocked = visiblePages.some(p => p.key === pageKey);
    if (!data || !isDevEnabled || !isUnlocked) {
      const firstVisible = visiblePages[0] || orderedAll.find(p => p.active === true);
      const lockTitle = !isDevEnabled
        ? (isEn() ? 'Page Currently Disabled' : 'Halaman Sedang Dinonaktifkan')
        : (isEn() ? 'Stage Not Unlocked Yet' : 'Tahap Ini Belum Terbuka');
      const lockDesc = !isDevEnabled
        ? (isEn() ? 'This document is not available yet for the current project stage.' : 'Dokumen ini belum tersedia untuk tahap proyek saat ini.')
        : (isEn() ? 'This next stage will open automatically once the previous active stage is approved or completed.' : 'Tahap ini akan terbuka otomatis setelah tahapan aktif sebelumnya disetujui atau selesai.');
      showGateLocked(
        'empty',
        lockTitle,
        lockDesc,
        { firstActiveKey: firstVisible ? firstVisible.key : '', hideLookup: false }
      );
      Api.HubState.currentPage = '';
      renderPortalNav();
      updateClientFirstStageChromeVisibility(data);
      return;
    }

    document.getElementById('gate-locked').classList.add('hidden');
    document.getElementById('portal-pages-wrap').classList.remove('hidden');
    Api.HubState.currentPage = pageKey;
    updateClientFirstStageChromeVisibility(data);
    const isCustom = Boolean(stageMeta && stageMeta.isCustom);
    const isCustomInv = isCustom && isCustomInvoiceStage(stageMeta);
    C.PAGES.forEach(p => {
      const sec = document.getElementById('page-' + p.key);
      if (sec) sec.classList.toggle('hidden', isCustomInv ? (p.key !== 'invoice') : (isCustom || p.key !== pageKey));
    });
    const invTitleEl = document.getElementById('invoice-page-title');
    const invSubEl = document.getElementById('invoice-page-sub');
    if (isCustomInv && stageMeta) {
      if (invTitleEl) invTitleEl.textContent = getPageLabel(pageKey, data);
      if (invSubEl) invSubEl.textContent = stageMeta.desc || t('inv.sub', 'Daftar termin pembayaran aktif, rincian rekening tujuan transfer, cetak PDF, dan unggah bukti transfer.');
      const matchedInvNo = findMatchingInvoiceNoForStage(pageKey, stageMeta, data);
      if (matchedInvNo) Api.HubState.selectedInvoiceNo = matchedInvNo;
      renderClientInvoices(data);
    } else if (pageKey === 'invoice') {
      const linkedInvTitle = resolveLinkedBuiltinInvoiceTitle('invoice', data);
      if (invTitleEl) invTitleEl.textContent = linkedInvTitle ? getPageLabel('invoice', data) : t('inv.title', 'Tagihan & Invoice Resmi Proyek');
      if (invSubEl) invSubEl.textContent = t('inv.sub', 'Daftar termin pembayaran aktif, rincian rekening tujuan transfer, cetak PDF, dan unggah bukti transfer.');
      const matchedBuiltinInvNo = findMatchingInvoiceNoForStage('invoice', null, data);
      if (matchedBuiltinInvNo) Api.HubState.selectedInvoiceNo = matchedBuiltinInvNo;
      renderClientInvoices(data);
    }
    const customSec = document.getElementById('page-custom-stage');
    if (customSec) {
      customSec.classList.toggle('hidden', !isCustom || isCustomInv);
      if (isCustom && !isCustomInv && stageMeta) {
        const titleEl = document.getElementById('custom-stage-title');
        const descEl = document.getElementById('custom-stage-desc');
        const badgeEl = document.getElementById('custom-stage-badge');
        const bodyEl = document.getElementById('custom-stage-body');
        if (titleEl) titleEl.textContent = getPageLabel(pageKey, data);
        if (descEl) descEl.textContent = stageMeta.desc || (isEn() ? 'Additional project stage managed by the studio.' : 'Tahapan proyek tambahan yang dikelola oleh tim studio.');
        const cSt = getCustomStageEffectiveStatus(stageMeta, data);
        if (badgeEl) {
          badgeEl.textContent = U.translateStatusLabel(cSt);
          badgeEl.className = 'badge ' + (cSt === 'DONE' ? 'badge-ok' : (cSt === 'IN_PROGRESS' ? 'badge-warn' : 'badge-neutral'));
        }
        if (bodyEl) {
          bodyEl.textContent = cSt === 'DONE'
            ? (isEn()
                ? 'This stage has been marked completed by the studio. You can proceed to the next active stage.'
                : 'Tahapan ini telah ditandai selesai oleh tim studio. Anda dapat melanjutkan ke tahapan berikutnya yang sudah terbuka.')
            : (cSt === 'IN_PROGRESS'
                ? (isEn()
                    ? 'This stage is currently active and handled by the studio. The next stage will unlock automatically once this stage is marked complete.'
                    : 'Tahapan ini sedang berjalan sesuai jadwal studio. Tahapan berikutnya akan terbuka otomatis setelah tim pengembang menandai tahap ini selesai.')
                : (isEn()
                    ? 'This stage is scheduled in the project timeline and will start after preceding stages finish.'
                    : 'Tahapan ini telah dijadwalkan dalam linimasa proyek dan akan dimulai setelah tahap sebelumnya rampung.'));
        }
      }
    }
    const doneBannerId = 'portal-stage-done-banner';
    let doneBanner = document.getElementById(doneBannerId);
    if (!doneBanner) {
      doneBanner = document.createElement('div');
      doneBanner.id = doneBannerId;
      doneBanner.className = 'alert alert-info no-print';
      doneBanner.style.marginBottom = '14px';
      const wrapEl = document.getElementById('portal-pages-wrap');
      if (wrapEl) wrapEl.insertBefore(doneBanner, wrapEl.children[2] || null);
    }
    const stageDone = isClientPageStageDone(pageKey, data);
    doneBanner.classList.toggle('hidden', !stageDone);
    applyAllClientReadOnlyStates(data);
    if (stageDone) {
      const revDone = (data.review_status && data.review_status[pageKey]) || {};
      const stDone = (data.latest_states && data.latest_states[pageKey]) || {};
      const doneDate = String(revDone.reviewed_at || stDone.submitted_at || stDone.updated_at || '').slice(0, 10);
      const reqs = clientChangeRequests(data).filter(d => d.page_key === pageKey);
      const openRev = reqs.find(d => d.decision === 'APPROVED' && d.revision_status === 'OPEN');
      const lastReq = reqs[0] || null;
      const scopeLabel = d => {
        const pair = REVISION_SCOPE_LABELS[d.scope_part] || REVISION_SCOPE_LABELS.text;
        return isEn() ? pair[1] : pair[0];
      };
      let bannerHtml = '<strong>' + (isEn() ? 'Done \u2713' : 'Selesai \u2713') + '</strong>' +
        (doneDate ? ' \u00b7 ' + U.escapeHtml(doneDate) : '') + ' \u2014 ';
      if (openRev) {
        const prevPayload = ((data.latest_states || {})[pageKey] || {}).payload || {};
        const prevRows = Object.keys(prevPayload)
          .filter(k => revisionScopeOfEl({ id: k, name: '', type: '', getAttribute: () => '' }) === openRev.scope_part)
          .filter(k => ['string', 'number', 'boolean'].includes(typeof prevPayload[k]) && String(prevPayload[k]).trim())
          .slice(0, 8)
          .map(k => '<div><dt>' + U.escapeHtml(k) + '</dt><dd>' + U.escapeHtml(String(prevPayload[k]).slice(0, 200)) + '</dd></div>')
          .join('');
        bannerHtml += '<strong>' + (isEn() ? 'Revision approved' : 'Revisi disetujui') + '</strong> \u00b7 ' +
          U.escapeHtml(scopeLabel(openRev)) + '. ' +
          (isEn()
            ? 'Only that part is open for editing below; everything else stays archived. Submitting locks it again as a new archive with the revision date.'
            : 'Hanya bagian itu yang terbuka untuk diubah di bawah; sisanya tetap arsip. Setelah dikirim, tahap ini terkunci lagi sebagai arsip baru bertanggal revisi.') +
          (prevRows
            ? '<span class="hint" style="display:block;margin-top:8px">' +
              (isEn() ? 'Previous content (for comparison):' : 'Isi sebelumnya (sebagai pembanding):') + '</span>' +
              '<dl class="change-request-summary" style="margin-top:6px">' + prevRows + '</dl>'
            : '');
      } else if (lastReq && lastReq.decision === 'REJECTED') {
        bannerHtml += (isEn()
          ? 'This stage is a read-only archive. Your change request was not approved'
          : 'Tahap ini arsip hanya-baca. Permintaan perubahan Anda belum disetujui') +
          (lastReq.reason ? ': ' + U.escapeHtml(lastReq.reason) : '.') + ' ' +
          '<button type="button" class="btn btn-sm" id="btn-request-change">' +
          (isEn() ? 'Request a Change' : 'Minta Perubahan') + '</button>';
      } else if (lastReq && lastReq.decision === 'PENDING') {
        bannerHtml += (isEn()
          ? 'This stage is a read-only archive. Your change request is waiting for our team to review it.'
          : 'Tahap ini arsip hanya-baca. Permintaan perubahan Anda sedang menunggu tinjauan tim kami.');
      } else {
        if (lastReq && lastReq.revision_status === 'DONE' && lastReq.revision_done_at) {
          bannerHtml += (isEn() ? 'Revision completed ' : 'Revisi selesai ') +
            U.escapeHtml(String(lastReq.revision_done_at).slice(0, 10)) + '. ';
        }
        bannerHtml += (isEn()
            ? 'This stage is a read-only archive. The approved record below is kept as-is and cannot be edited. '
            : 'Tahap ini arsip hanya-baca. Catatan yang sudah disetujui di bawah tersimpan apa adanya dan tidak bisa diubah. ') +
          '<button type="button" class="btn btn-sm" id="btn-request-change">' +
          (isEn() ? 'Request a Change' : 'Minta Perubahan') + '</button>' +
          '<span class="hint" style="display:block;margin-top:6px">' +
          (isEn() ? 'Changes are recorded as a revision request for our team to approve; approved data is never overwritten silently.'
                  : 'Perubahan tercatat sebagai permintaan revisi untuk persetujuan tim kami; data yang sudah disetujui tidak pernah ditimpa diam-diam.') +
          '</span>';
      }
      doneBanner.innerHTML = bannerHtml;
      const rcBtn = document.getElementById('btn-request-change');
      if (rcBtn) rcBtn.addEventListener('click', () => openChangeRequestModal(pageKey, data));
    }
    renderPortalNav();
    renderClientNextActionBar(data);
    if (!isCustom && Api.HubState.sigPads[pageKey] && sigModes[pageKey] === 'draw' && !(savedDriveSig[pageKey] && savedDriveSig[pageKey].stored)) {
      setTimeout(() => Api.HubState.sigPads[pageKey].resize(), 30);
    }
  }


  // r181: Minta Perubahan — form modal rapi (bukan window.prompt).
  // Langkah 1 isi, langkah 2 konfirmasi ringkasan, lalu kirim.
  // Toast sukses punya Urungkan (batalkan permintaan yang baru tercatat).
  function openChangeRequestModal(pageKey, data) {
    const en = isEn();
    const L = en ? {
      title: 'Request a Change',
      sub: 'Stage: ' + getPageLabel(pageKey, data),
      note: 'This stage is finished and kept as a read-only archive. Tell us what needs to change; our team will review it first. Approved data is never overwritten silently.',
      what: 'What needs to change?',
      whatHint: 'Be specific, e.g. which text, number, or document part.',
      whatErr: 'Please describe what needs to change.',
      reason: 'Reason for the change',
      reasonHint: 'Optional, but it helps our team decide faster.',
      urgency: 'Urgency (optional)',
      urg: ['', 'Normal', 'Soon', 'Urgent'],
      scope: 'Part that needs to change', scopeHint: 'Only this part reopens if approved; the rest stays archived.', scopeErr: 'Choose the part that needs to change.',
      scopeOpts: ['', 'Name / identity / contact', 'Text / description', 'Numbers / amounts', 'Dates', 'Checklist / status', 'Signature'],
      back: 'Back', review: 'Review & Send', edit: 'Back to Edit',
      confirmNote: 'Please check once more before sending. This request will be recorded for our team to approve.',
      send: 'Yes, Send Request', sending: 'Sending...',
      close: 'Close',
      recorded: 'Change request recorded. Our team will review it.',
      undo: 'Undo', undone: 'Change request cancelled.',
      fail: 'Failed to record the request.'
    } : {
      title: 'Minta Perubahan',
      sub: 'Tahap: ' + getPageLabel(pageKey, data),
      note: 'Tahap ini sudah selesai dan tersimpan sebagai arsip hanya-baca. Sampaikan apa yang perlu diubah; tim kami meninjaunya dulu. Data yang sudah disetujui tidak pernah ditimpa diam-diam.',
      what: 'Apa yang perlu diubah?',
      whatHint: 'Sebutkan yang spesifik, misalnya teks, angka, atau bagian dokumen mana.',
      whatErr: 'Isi dulu apa yang perlu diubah.',
      reason: 'Alasan perubahan',
      reasonHint: 'Opsional, tapi membantu tim kami memutuskan lebih cepat.',
      urgency: 'Urgensi (opsional)',
      urg: ['', 'Normal', 'Segera', 'Mendesak'],
      scope: 'Bagian yang perlu diubah', scopeHint: 'Hanya bagian ini yang dibuka lagi bila disetujui; sisanya tetap arsip.', scopeErr: 'Pilih bagian yang perlu diubah.',
      scopeOpts: ['', 'Nama / identitas / kontak', 'Teks / deskripsi', 'Angka / nominal', 'Tanggal', 'Checklist / status', 'Tanda tangan'],
      back: 'Kembali', review: 'Periksa & Kirim', edit: 'Kembali Ubah',
      confirmNote: 'Periksa sekali lagi sebelum dikirim. Permintaan ini tercatat untuk persetujuan tim kami.',
      send: 'Ya, Kirim Permintaan', sending: 'Mengirim...',
      close: 'Tutup',
      recorded: 'Permintaan perubahan tercatat. Tim kami akan meninjaunya.',
      undo: 'Urungkan', undone: 'Permintaan perubahan dibatalkan.',
      fail: 'Gagal mencatat permintaan.'
    };
    const $ = id => document.getElementById(id);
    $('change-request-title').textContent = L.title;
    $('change-request-sub').textContent = L.sub;
    $('change-request-note').textContent = L.note;
    $('change-request-what-label').textContent = L.what;
    $('change-request-what-hint').textContent = L.whatHint;
    $('change-request-reason-label').textContent = L.reason;
    $('change-request-reason-hint').textContent = L.reasonHint;
    $('change-request-urgency-label').textContent = L.urgency;
    $('change-request-scope-label').textContent = L.scope;
    $('change-request-scope-hint').textContent = L.scopeHint;
    const scopeSel = $('change-request-scope');
    Array.from(scopeSel.options).forEach((opt, i) => { opt.textContent = L.scopeOpts[i] || ''; });
    scopeSel.value = '';
    $('change-request-confirm-note').textContent = L.confirmNote;
    $('btn-close-change-request').textContent = L.close;
    $('btn-change-request-back').textContent = L.back;
    $('btn-change-request-review').textContent = L.review;
    $('btn-change-request-edit').textContent = L.edit;
    $('btn-change-request-send').textContent = L.send;
    const urgSel = $('change-request-urgency');
    Array.from(urgSel.options).forEach((opt, i) => { opt.textContent = L.urg[i] || ''; });
    const whatEl = $('change-request-what');
    const reasonEl = $('change-request-reason');
    const errEl = $('change-request-what-error');
    whatEl.value = ''; reasonEl.value = ''; urgSel.value = '';
    errEl.textContent = ''; errEl.classList.add('hidden');
    whatEl.closest('.field').classList.remove('has-error');
    $('change-request-form-step').classList.remove('hidden');
    $('change-request-confirm-step').classList.add('hidden');
    const close = () => U.closeModalAccessible('change-request-modal');
    $('btn-close-change-request').onclick = close;
    $('btn-change-request-back').onclick = close;
    $('btn-change-request-edit').onclick = () => {
      $('change-request-confirm-step').classList.add('hidden');
      $('change-request-form-step').classList.remove('hidden');
      whatEl.focus();
    };
    $('btn-change-request-review').onclick = () => {
      const scopeErrEl = $('change-request-scope-error');
      if (!scopeSel.value) {
        scopeErrEl.textContent = L.scopeErr;
        scopeErrEl.classList.remove('hidden');
        scopeSel.closest('.field').classList.add('has-error');
        scopeSel.focus();
        return;
      }
      scopeErrEl.classList.add('hidden');
      scopeSel.closest('.field').classList.remove('has-error');
      if (!whatEl.value.trim()) {
        errEl.textContent = L.whatErr;
        errEl.classList.remove('hidden');
        whatEl.closest('.field').classList.add('has-error');
        whatEl.focus();
        return;
      }
      errEl.classList.add('hidden');
      whatEl.closest('.field').classList.remove('has-error');
      const urgText = urgSel.value ? L.urg[urgSel.selectedIndex] : '';
      const rows = [[L.scope, L.scopeOpts[scopeSel.selectedIndex]], [L.what, whatEl.value.trim()]];
      if (reasonEl.value.trim()) rows.push([L.reason, reasonEl.value.trim()]);
      if (urgText) rows.push([L.urgency.replace(/ \(.*\)$/, ''), urgText]);
      $('change-request-summary').innerHTML = rows.map(r =>
        '<div><dt>' + U.escapeHtml(r[0]) + '</dt><dd>' + U.escapeHtml(r[1]) + '</dd></div>').join('');
      $('change-request-form-step').classList.add('hidden');
      $('change-request-confirm-step').classList.remove('hidden');
      $('btn-change-request-send').focus();
    };
    $('btn-change-request-send').onclick = async () => {
      const sendBtn = $('btn-change-request-send');
      sendBtn.disabled = true;
      sendBtn.textContent = L.sending;
      try {
        const parts = [whatEl.value.trim()];
        if (reasonEl.value.trim()) parts.push((en ? 'Reason: ' : 'Alasan: ') + reasonEl.value.trim());
        if (urgSel.value) parts.push((en ? 'Urgency: ' : 'Urgensi: ') + L.urg[urgSel.selectedIndex]);
        const res = await Api.apiCall('clientRequestChange', {
          clientToken: Api.getClientToken(Api.HubState.accessToken),
          pageKey, scopePart: scopeSel.value, request: parts.join(' | ').slice(0, 500)
        }, 'POST');
        if (res && res.ok) {
          close();
          U.showToast(L.recorded, {
            durationMs: 8000,
            actionLabel: L.undo,
            onAction: async () => {
              const undoRes = await Api.apiCall('clientCancelChangeRequest', {
                clientToken: Api.getClientToken(Api.HubState.accessToken),
                entryId: res.entry_id
              }, 'POST');
              U.showToast(undoRes && undoRes.ok ? L.undone : L.fail);
            }
          });
        } else {
          U.showToast((res && res.error) || L.fail);
        }
      } catch (e) {
        U.showToast(L.fail);
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = L.send;
      }
    };
    U.openModalAccessible('change-request-modal', 'change-request-what');
  }

  function setPageActionButtonsDisabled(pageKey, disabled) {
    if (!disabled && isClientPageReadOnly(pageKey) && !openRevisionForPage(pageKey)) {
      applyClientPageReadOnly(pageKey);
      return;
    }
    if (isPreviewMode()) {
      applyPreviewReadOnlyState(true);
      return;
    }
    const pageEl = document.getElementById('page-' + pageKey);
    if (!pageEl) return;
    pageEl.querySelectorAll('[data-save-draft], [data-submit-final]').forEach(btn => {
      btn.disabled = disabled;
    });
    if (pageKey === 'data') {
      const upBtn = document.getElementById('btn-upload-client-asset');
      if (upBtn) upBtn.disabled = disabled;
    }
    if (pageKey === 'proposal') {
      applyProposalLockState(Api.HubState.portalData);
    }
  }

  async function submitPageAction(pageKey, mode, triggerBtn) {
    if (isClientPageReadOnly(pageKey) && !openRevisionForPage(pageKey)) {
      U.showToast(isEn() ? 'This stage is finished and read-only. Use Request a Change if something must change.' : 'Tahap ini sudah selesai dan hanya-baca. Gunakan Minta Perubahan bila ada yang perlu diubah.');
      applyClientPageReadOnly(pageKey);
      return;
    }
    if (isPreviewMode()) {
      U.showToast('Mode pratinjau pengembang bersifat hanya-baca.');
      return;
    }
    if (pageKey === 'proposal' && isProposalFinalLocked(Api.HubState.portalData)) {
      const lockMsg = isEn()
        ? 'Proposal has already been approved and submitted final and cannot be filled again.'
        : 'Proposal sudah disetujui dan dikirim final sehingga tidak dapat diisi atau dikirim kembali.';
      setPageFormError('proposal', lockMsg);
      U.showToast(lockMsg);
      applyProposalLockState(Api.HubState.portalData);
      return;
    }
    const pageEl = document.getElementById('page-' + pageKey);
    if (pageEl) U.clearFieldErrors(pageEl);
    setPageFormError(pageKey, '');

    const collected = collectPagePayload(pageKey);
    if (!collected) return;
    if (mode === 'SUBMIT' && !collected.validForSubmit) {
      let firstBad = null;
      (collected.fieldErrors || []).forEach(fe => {
        const el = U.setFieldError(fe.id, fe.msg);
        if (!firstBad && el) firstBad = el;
      });
      setPageFormError(pageKey, collected.validationMsg);
      if (firstBad && typeof firstBad.focus === 'function') firstBad.focus();
      return;
    }

    clearTimeout(pageDraftTimer);
    U.setSyncBadge('sync.saving', 'sync-saving');
    setPageActionButtonsDisabled(pageKey, true);
    try {
      await U.withButtonLock(triggerBtn, mode === 'SUBMIT' ? t('common.sending', 'Mengirim...') : t('common.saving', 'Menyimpan...'), async () => {
        try {
          const res = await Api.apiCall('saveSubmission', {
            clientToken: Api.getClientToken(Api.HubState.accessToken),
            pageKey,
            mode,
            clientName: collected.clientName,
            clientEmail: collected.clientEmail,
            signatureName: collected.signatureName,
            summaryText: collected.summaryText,
            payload: collected.payload
          }, 'POST');

          if (!res || !res.ok) {
            if (res && res.authExpired) {
              Api.setClientToken(Api.HubState.accessToken, '');
              U.showToast(res.error || 'Sesi portal berakhir. Masukkan kembali PIN proyek Anda.');
              await loadPortal();
              return;
            }
            U.setSyncBadge('sync.error', 'sync-err');
            setPageFormError(pageKey, (res && res.error) ? res.error : 'Gagal menyimpan data.');
            return;
          }

          const badge = document.getElementById('status-badge-' + pageKey);
          const meta = document.getElementById('meta-' + pageKey);
          if (badge) {
            badge.textContent = mode === 'SUBMIT' ? U.translateStatusLabel('SUBMIT') : t('status.DRAFT_SAVED', 'Draf Tersimpan');
            badge.className = 'badge ' + (mode === 'SUBMIT' ? 'badge-ok' : 'badge-warn');
          }
          if (meta) {
            meta.textContent = (mode === 'SUBMIT' ? t('common.sent_final', 'Terkirim final') : t('status.DRAFT_SAVED', 'Draf tersimpan')) + ' (' + res.submission_id + ') ' + (isEn() ? 'at ' : 'pada ') + res.submitted_at;
          }
          if (!Api.HubState.portalData.latest_states) Api.HubState.portalData.latest_states = {};
          const nextPayload = Object.assign({}, collected.payload);
          if (res.signature_stored_in_drive) {
            nextPayload.signatureDataUrl = '';
            nextPayload.signatureStoredInDrive = true;
            nextPayload.signatureUpdatedAt = res.submitted_at || '';
            savedDriveSig[pageKey] = { stored: true, updatedAt: res.submitted_at || '' };
            syncSignatureBlockUI(pageKey);
          }
          Api.HubState.portalData.latest_states[pageKey] = {
            mode,
            payload: nextPayload,
            updated_at: res.submitted_at,
            review_status: res.review_status || (mode === 'SUBMIT' ? 'PENDING_REVIEW' : 'DRAFT')
          };
          if (mode === 'SUBMIT') {
            if (!Api.HubState.portalData.review_status) Api.HubState.portalData.review_status = {};
            Api.HubState.portalData.review_status[pageKey] = { status: res.review_status || 'PENDING_REVIEW', note: '', reviewed_at: '' };
            clearTimeout(pageDraftTimer);
            try { sessionStorage.removeItem(getClientDraftKey(Api.HubState.projectId, pageKey)); } catch (e) { }
          }
          if (res.proposal_agreed_for_contact !== undefined) {
            Api.HubState.portalData.proposal_agreed_for_contact = Boolean(res.proposal_agreed_for_contact);
          }
          if (pageKey === 'proposal' && mode === 'SUBMIT') {
            Api.HubState.portalData.proposal_finalized = true;
          }
          if (res.agency_email !== undefined) Api.HubState.portalData.agency_email = res.agency_email;
          if (res.agency_whatsapp !== undefined) Api.HubState.portalData.agency_whatsapp = res.agency_whatsapp;
          if (res.developer_contact !== undefined) {
            Api.HubState.portalData.commercial = Api.HubState.portalData.commercial || {};
            Api.HubState.portalData.commercial.developer_contact = res.developer_contact;
          }
          prefillClientContactDefaults(Api.HubState.portalData);
          if (pageKey === 'data' || pageKey === 'proposal') {
            const headerIdentity = formatClientHeaderIdentity(Api.HubState.portalData);
            updateClientHeaderPill(headerIdentity);
            updateDataBrandDiffHint();
          }
          renderReviewBanners(Api.HubState.portalData);
          renderClientKickoff(Api.HubState.portalData);
          renderPortalNav();
          renderClientStudioContactBar(Api.HubState.portalData);
          renderClientNextActionBar(Api.HubState.portalData);
          renderClientInvoices(Api.HubState.portalData);
    syncDeleteServerDraftButton(pageKey, Api.HubState.portalData);
          if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
          if (Api.HubState.accessToken && !isPreviewMode()) {
            writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, Api.HubState.portalData);
          }
          lastClientSyncCheckAt = Date.now();
          U.setSyncBadge('sync.saved', Api.HubState.isLiveApi ? 'sync-live' : 'sync-local');
          U.showToast(mode === 'SUBMIT'
            ? (isEn() ? 'Document submitted.' : 'Dokumen berhasil dikirim.')
            : (isEn() ? 'Draft saved.' : 'Draf berhasil disimpan.'));
        } catch (err) {
          U.setSyncBadge('sync.error', 'sync-err');
          setPageFormError(pageKey, (isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
        }
      });
    } finally {
      setPageActionButtonsDisabled(pageKey, false);
      if (pageKey === 'proposal') applyProposalLockState(Api.HubState.portalData);
    }
  }

  function renderPortalPayload(res) {
    Api.HubState.portalData = res;
    Api.HubState.projectId = res.project_id || Api.HubState.projectId;
    if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
    lastClientSyncCheckAt = Date.now();
    pendingPortalSyncPayload = null;
    showPortalSyncBanner(false);
    if (Api.HubState.accessToken && !res.preview) {
      writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, res);
    }
    const brandDisplay = getClientBrandDisplayName(res);
    const headerIdentity = formatClientHeaderIdentity(res) || brandDisplay;
    updateClientHeaderPill(headerIdentity);
    if (U && typeof U.updateModeOgMeta === 'function') {
      U.updateModeOgMeta('client', { agencyName: res.agency_name, clientBrand: headerIdentity });
    }
    U.applyStudioBranding(res.agency_name, res.agency_tagline);
    U.setSyncBadge(
      res.preview ? 'sync.preview' : (Api.HubState.isLiveApi ? 'sync.connected' : 'sync.local'),
      Api.HubState.isLiveApi ? 'sync-live' : 'sync-local'
    );

    applyProjectLanguage(res);
    resetClientFormsForProject();
    renderDynamicProjectConfig(res);

    const com = U.resolveStudioCommercial(res.commercial, res.agency_name || C.DEFAULT_AGENCY_NAME, res.agency_whatsapp || '');
    document.getElementById('prop-sow-number').textContent = com.sow_number || ('SOW/' + res.project_id);
    document.getElementById('prop-meta-dev').textContent = com.developer_name || res.agency_name || C.DEFAULT_AGENCY_NAME;
    document.getElementById('prop-meta-price').textContent = U.formatPriceDisplay(com.package_price);
    document.getElementById('prop-meta-dp').textContent = tl(com.dp_percent || 'DP 50% / Pelunasan 50%');
    document.getElementById('prop-meta-timeline').textContent = U.formatDateDisplay(com.timeline_note, '7 - 14 Hari Kerja');
    renderClientProposalTerms(com);

    prefillClientContactDefaults(res);
    renderClientKickoff(res);
    renderPortalHome(res);
    renderPortalHelp(res);
    renderHolidayBanner(res);
    renderClientDocuments(res);
    renderClientAssetsList();
    renderClientStudioContactBar(res);
    renderClientWaButtons(res);
    renderClientInvoices(res);
    renderReviewBanners(res);
    applySavedState(res.latest_states);
    prefillClientContactDefaults(res);

    const visiblePages = getVisibleClientPages(res);
    const orderedAll = getOrderedClientStages(res);
    if (res.preview || Api.HubState.isPreviewingClient) {
      if (Api.HubState.requestedPage && orderedAll.some(p => p.key === Api.HubState.requestedPage)) {
        switchPortalPage(Api.HubState.requestedPage);
      } else {
        const firstActive = visiblePages[0] || C.PAGES.find(p => res.active_pages && res.active_pages[p.key] === true);
        switchPortalPage(firstActive ? firstActive.key : 'kickoff');
      }
    } else {
      // Link portal (magic/plain) mendarat menurut prioritas fase 5:
      // tindakan menunggu > progres berjalan/terakhir > final.
      switchPortalPage(portalLandingPage(res, Api.HubState.requestedPage));
    }
    renderClientNextActionBar(res);

    const archBanner = document.getElementById('portal-archived-banner');
    if (archBanner) {
      const isArch = Boolean(res.is_archived);
      archBanner.classList.toggle('hidden', !isArch);
      const archDesc = document.getElementById('portal-archived-desc');
      if (archDesc && isArch && res.archived_at) {
        archDesc.textContent = t('archive.banner_desc', 'Proyek ini telah selesai dan diarsipkan sebagai catatan garansi & riwayat resmi. Formulir pengisian dinonaktifkan.') + ' (' + res.archived_at + ')';
      }
    }

    if (res.preview || Api.HubState.isPreviewingClient) {
      stopClientAutoSync();
      document.getElementById('dev-preview-pid').textContent = headerIdentity
        ? (headerIdentity + ' (' + Api.HubState.projectId + ')')
        : Api.HubState.projectId;
      document.getElementById('dev-preview-return-bar').classList.remove('hidden');
      applyPreviewReadOnlyState(true);
      applyProposalLockState(res);
    } else {
      document.getElementById('dev-preview-return-bar').classList.add('hidden');
      applyPreviewReadOnlyState(Boolean(res.is_archived));
      applyProposalLockState(res);
      startClientAutoSync();
    }
  }

  // --- Magic link WhatsApp: konsumsi token sekali, bersihkan dari URL ---
  function stripMagicTokenFromUrl() {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has('k')) return;
      url.searchParams.delete('k');
      window.history.replaceState(window.history.state, '', url.toString());
    } catch (e) { }
  }
  function showMagicNotice(res) {
    const box = document.getElementById('gate-magic-notice');
    if (!box) return;
    if (!res || !(res.magicExpired || res.magicInvalid)) {
      box.classList.add('hidden');
      return;
    }
    const titleEl = document.getElementById('gate-magic-title');
    const descEl = document.getElementById('gate-magic-desc');
    const waBtn = document.getElementById('btn-magic-request-wa');
    if (titleEl) titleEl.textContent = res.magicExpired
      ? t('portal.magic_expired_title', 'Link Portal Sudah Kedaluwarsa')
      : t('portal.magic_invalid_title', 'Link Portal Tidak Berlaku');
    if (descEl) descEl.textContent = res.magicExpired
      ? t('portal.magic_expired_desc', 'Link WhatsApp ini sudah tidak berlaku. Minta link baru ke studio, atau masuk dengan PIN proyek Anda di bawah.')
      : t('portal.magic_invalid_desc', 'Link WhatsApp ini tidak berlaku atau sudah diganti link baru. Minta link baru ke studio, atau masuk dengan PIN proyek Anda di bawah.');
    if (waBtn) {
      const pageLabel = res.magic_link_page || Api.HubState.requestedPage || '';
      const msg = U.fillWaTemplate(U.waTemplateText(res.wa_templates, 'client_magic_link_request', isEn()), {
        studio: res.agency_name || C.DEFAULT_AGENCY_NAME,
        nama: U.waGreetingName(res.client_name, isEn(), res.wa_greeting_names),
        proyek: res.brand_name || res.client_name || (isEn() ? 'your project' : 'proyek Anda'),
        nomor: res.project_id || '',
        tahap: pageLabel,
        status: '', aksi: '', batas: '', portal: '', total: '',
        sla: '', validitas: '', bank: '', berlaku: '', dokumen: '', drive: ''
      });
      const href = U.buildWaHref(res.agency_whatsapp || '', msg);
      if (href) {
        waBtn.href = href;
        waBtn.classList.remove('hidden');
      } else {
        waBtn.classList.add('hidden');
      }
    }
    box.classList.remove('hidden');
  }

  async function loadPortal(opts) {
    const o = opts || {};
    if (o.accessToken !== undefined) {
      const rawTok = String(o.accessToken || '').trim();
      if (rawTok !== Api.HubState.accessToken) {
        Api.HubState.accessToken = rawTok;
        Api.HubState.clientToken = '';
      }
    }
    if (o.projectId !== undefined) {
      Api.HubState.projectId = String(o.projectId || '').trim().toUpperCase();
    }
    if (o.pageKey !== undefined) {
      Api.HubState.requestedPage = String(o.pageKey || '').trim().toLowerCase();
    }
    const magicToken = String(o.magicToken || '').trim();
    if (magicToken) stripMagicTokenFromUrl();
    if (o.isPreview === false) {
      Api.HubState.isPreviewingClient = false;
    } else if (o.isPreview || o.previewData) {
      Api.HubState.isPreviewingClient = true;
    }

    document.getElementById('intake-request-view').classList.add('hidden');
    document.getElementById('developer-workspace-view').classList.add('hidden');
    document.getElementById('client-workspace-view').classList.remove('hidden');
    if (U && typeof U.updateModeOgMeta === 'function') {
      const slugBrand = U.formatSlugToBrand ? U.formatSlugToBrand(Api.HubState.accessToken) : '';
      U.updateModeOgMeta('client', slugBrand ? { clientBrand: slugBrand } : {});
    }
    document.getElementById('dev-preview-return-bar').classList.toggle('hidden', !Api.HubState.isPreviewingClient);
    if (Api.HubState.isPreviewingClient) {
      const pidEl = document.getElementById('dev-preview-pid');
      if (pidEl) pidEl.textContent = Api.HubState.projectId || '-';
    }

    updateClientHeaderPill('');
    document.getElementById('portal-loading-skeleton').classList.remove('hidden');
    document.getElementById('portal-error-banner').classList.add('hidden');
    document.getElementById('portal-pages-wrap').classList.add('hidden');
    document.getElementById('gate-client-pin').classList.add('hidden');
    document.getElementById('gate-locked').classList.add('hidden');
    updateClientFirstStageChromeVisibility(null);
    showPortalSyncBanner(false);
    pendingPortalSyncPayload = null;
    stopClientAutoSync();
    U.setSyncBadge('sync.loading', 'sync-saving');

    // Mode pratinjau pengembang hanya-baca
    if (o.previewData) {
      Api.HubState.isPreviewingClient = true;
      document.getElementById('portal-loading-skeleton').classList.add('hidden');
      renderPortalPayload(Object.assign({ preview: true }, o.previewData));
      return;
    }
    if (o.isPreview || (Api.HubState.isPreviewingClient && Api.getAdminToken())) {
      Api.HubState.isPreviewingClient = true;
      try {
        const res = await Api.apiCall('adminPreviewPortal', {
          adminToken: Api.getAdminToken(),
          projectId: Api.HubState.projectId
        }, 'POST');
        document.getElementById('portal-loading-skeleton').classList.add('hidden');
        if (!res || !res.ok) {
          showGateLocked('error', 'Pratinjau Gagal', (res && res.error) ? res.error : 'Gagal membuka pratinjau proyek.', { hideLookup: false });
          return;
        }
        renderPortalPayload(res);
      } catch (err) {
        document.getElementById('portal-loading-skeleton').classList.add('hidden');
        document.getElementById('portal-error-banner').classList.remove('hidden');
        document.getElementById('portal-error-msg').textContent = 'Gagal memuat pratinjau proyek (' + err.message + ').';
        U.setSyncBadge('sync.error', 'sync-err');
      }
      return;
    }

    // Link lama ?project=PRJ-... tidak berlaku lagi setelah migrasi token acak
    if (o.legacyProjectId) {
      document.getElementById('portal-loading-skeleton').classList.add('hidden');
      document.getElementById('portal-nav-tabs').innerHTML = '';
      U.applyStudioBranding();
      showGateLocked(
        'error',
        'Tautan Portal Tidak Berlaku',
        'Tautan versi lama ini sudah tidak berlaku. Silakan minta tautan terbaru ke tim studio.',
        { hideLookup: false }
      );
      U.setSyncBadge('sync.expired', 'sync-warn');
      if (typeof U.openModalAccessible === 'function') {
        U.openModalAccessible('client-lookup-modal', 'lookup-project-code');
      }
      return;
    }

    if (!Api.HubState.accessToken) {
      document.getElementById('portal-loading-skeleton').classList.add('hidden');
      document.getElementById('portal-nav-tabs').innerHTML = '';
      U.applyStudioBranding();
      showGateLocked(
        'empty',
        'Tautan Akses Portal Diperlukan',
        'Buka tautan resmi portal proyek dari tim studio atau masukkan kode akses melalui tombol di bawah.',
        { hideLookup: false }
      );
      return;
    }

    let magicFailure = null;
    try {
      if (magicToken && !Api.HubState.isPreviewingClient) {
        const magicRes = await Api.apiCall('verifyMagicLink', {
          accessToken: Api.HubState.accessToken,
          magicToken: magicToken,
          includePortal: true,
          page: Api.HubState.requestedPage
        }, 'POST');
        if (magicRes && magicRes.ok && magicRes.clientToken) {
          Api.setClientToken(Api.HubState.accessToken, magicRes.clientToken);
          if (!Api.HubState.requestedPage && magicRes.magic_link_page) {
            Api.HubState.requestedPage = magicRes.magic_link_page;
          }
          document.getElementById('portal-loading-skeleton').classList.add('hidden');
          showMagicNotice(null);
          if (magicRes.portal) renderPortalPayload(magicRes.portal);
          else loadPortal();
          return;
        }
        if (magicRes && (magicRes.notFound || magicRes.portalDisabled)) {
          document.getElementById('portal-loading-skeleton').classList.add('hidden');
          document.getElementById('portal-nav-tabs').innerHTML = '';
          U.applyStudioBranding(magicRes.agency_name, magicRes.agency_tagline);
          showGateLocked(
            'error',
            magicRes.notFound ? 'Proyek Tidak Ditemukan' : 'Portal Proyek Dinonaktifkan',
            magicRes.error || 'Akses portal sedang ditutup.'
          );
          return;
        }
        magicFailure = magicRes || { magicInvalid: true };
      }
      const existingToken = Api.getClientToken(Api.HubState.accessToken);
      if (existingToken) {
        const cachedPortal = readSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken);
        if (cachedPortal && cachedPortal.ok) {
          document.getElementById('portal-loading-skeleton').classList.add('hidden');
          renderPortalPayload(cachedPortal);
          // Revalidasi diam-diam di latar belakang
          Api.apiCall('getPortalState', {
            clientToken: existingToken,
            page: Api.HubState.requestedPage
          }, 'POST').then(fresh => {
            if (fresh && fresh.ok) {
              if (!Api.HubState.portalData || fresh.sync_version !== Api.HubState.portalData.sync_version) {
                applyPortalSyncPayload(fresh, { manual: false });
              } else {
                writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, fresh);
              }
            } else if (fresh && fresh.authExpired) {
              Api.setClientToken(Api.HubState.accessToken, '');
              try { sessionStorage.removeItem('agency_hub_portal_cache_v1_' + Api.HubState.accessToken); } catch (e) { }
              loadPortal();
            }
          }).catch(() => { });
          return;
        }
        const res = await Api.apiCall('getPortalState', {
          clientToken: existingToken,
          page: Api.HubState.requestedPage
        }, 'POST');
        if (res && res.ok) {
          document.getElementById('portal-loading-skeleton').classList.add('hidden');
          renderPortalPayload(res);
          return;
        }
        if (res && res.authExpired) {
          Api.setClientToken(Api.HubState.accessToken, '');
          try { sessionStorage.removeItem('agency_hub_portal_cache_v1_' + Api.HubState.accessToken); } catch (e) { }
        } else {
          document.getElementById('portal-loading-skeleton').classList.add('hidden');
          document.getElementById('portal-nav-tabs').innerHTML = '';
          U.applyStudioBranding(res && res.agency_name, res && res.agency_tagline);
          showGateLocked(
            'error',
            (res && res.notFound) ? 'Proyek Tidak Ditemukan' : 'Portal Proyek Dinonaktifkan',
            (res && res.error) ? res.error : 'Akses portal sedang ditutup.'
          );
          return;
        }
      }

      const cachedMeta = readSessionCache('agency_hub_meta_cache_v1_', Api.HubState.accessToken);
      if (cachedMeta && cachedMeta.ok) {
        const cachedIdentity = formatClientHeaderIdentity(cachedMeta) || cachedMeta.client_name || '';
        updateClientHeaderPill(cachedIdentity);
        if (U && typeof U.updateModeOgMeta === 'function') {
          U.updateModeOgMeta('client', { agencyName: cachedMeta.agency_name, clientBrand: cachedIdentity });
        }
        U.applyStudioBranding(cachedMeta.agency_name, cachedMeta.agency_tagline);
        document.getElementById('portal-loading-skeleton').classList.add('hidden');
        document.getElementById('portal-nav-tabs').innerHTML = '';
        document.getElementById('gate-client-pin').classList.remove('hidden');
        showMagicNotice(magicFailure);
        const pinInp = document.getElementById('input-client-pin');
        if (pinInp) setTimeout(() => pinInp.focus(), 20);
      }

      const meta = await Api.apiCall('getPortalMeta', { accessToken: Api.HubState.accessToken }, 'POST');
      if (meta && meta.ok) { Api.HubState.portalMeta = meta; renderPinGateHint(); }
      document.getElementById('portal-loading-skeleton').classList.add('hidden');
      if (!meta || !meta.ok) {
        try { sessionStorage.removeItem('agency_hub_meta_cache_v1_' + Api.HubState.accessToken); } catch (e) { }
        document.getElementById('portal-nav-tabs').innerHTML = '';
        updateClientHeaderPill('');
        U.applyStudioBranding(meta && meta.agency_name, meta && meta.agency_tagline);
        showGateLocked(
          'error',
          (meta && meta.notFound) ? 'Proyek Tidak Ditemukan' : 'Portal Proyek Dinonaktifkan',
          (meta && meta.error) ? meta.error : 'Akses portal sedang ditutup.'
        );
        return;
      }

      writeSessionCache('agency_hub_meta_cache_v1_', Api.HubState.accessToken, meta);
      Api.HubState.projectId = meta.project_id || Api.HubState.projectId;
      const metaIdentity = formatClientHeaderIdentity(meta) || meta.client_name || '';
      updateClientHeaderPill(metaIdentity);
      if (U && typeof U.updateModeOgMeta === 'function') {
        U.updateModeOgMeta('client', { agencyName: meta.agency_name, clientBrand: metaIdentity });
      }
      U.applyStudioBranding(meta.agency_name, meta.agency_tagline);
      U.setSyncBadge(Api.HubState.isLiveApi ? 'sync.locked' : 'sync.local', Api.HubState.isLiveApi ? 'sync-live' : 'sync-local');

      document.getElementById('portal-nav-tabs').innerHTML = '';
      document.getElementById('gate-client-pin').classList.remove('hidden');
      showMagicNotice(magicFailure);
      const pinErr = document.getElementById('gate-pin-error');
      if (pinErr) {
        if (o.pinPromptMsg) {
          pinErr.textContent = o.pinPromptMsg;
          pinErr.classList.remove('hidden');
        } else {
          pinErr.classList.add('hidden');
        }
      }
      const pinInput = document.getElementById('input-client-pin');
      if (pinInput) setTimeout(() => pinInput.focus(), 20);
    } catch (err) {
      document.getElementById('portal-loading-skeleton').classList.add('hidden');
      document.getElementById('portal-error-banner').classList.remove('hidden');
      document.getElementById('portal-error-msg').textContent = 'Gagal terhubung ke server (' + err.message + ').';
      U.setSyncBadge('sync.error', 'sync-err');
    }
  }

  let pageDraftTimer = null;
  function schedulePageDraftAutosave(pageKey) {
    if (isClientPageReadOnly(pageKey)) return;
    if (pageKey === 'proposal' && isProposalFinalLocked(Api.HubState.portalData)) return;
    clearTimeout(pageDraftTimer);
    pageDraftTimer = setTimeout(() => {
      try {
        const collected = collectPagePayload(pageKey);
        if (collected && collected.payload && Api.HubState.projectId) {
          sessionStorage.setItem(getClientDraftKey(Api.HubState.projectId, pageKey), JSON.stringify({
            savedTs: Date.now(),
            payload: collected.payload
          }));
        }
      } catch (e) { }
    }, 600);
  }


  function buildClientDocumentModel(invoice) {
    const d = Api.HubState.portalData || {};
    const com = U.resolveStudioCommercial(d.commercial, d.agency_name || C.DEFAULT_AGENCY_NAME, d.agency_whatsapp || '');
    return {
      en: isEn(),
      agency_name: d.agency_name || C.DEFAULT_AGENCY_NAME,
      agency_tagline: d.agency_tagline || '',
      document_about_id: d.document_about_id || '',
      document_about_en: d.document_about_en || '',
      document_number_prefix: d.document_number_prefix || 'SA',
      payment_safety_id: d.payment_safety_id || '',
      payment_safety_en: d.payment_safety_en || '',
      agency_whatsapp: d.agency_whatsapp || '',
      project_id: d.project_id,
      client_name: d.client_name,
      brand_name: getClientBrandDisplayName(d) || d.brand_name,
      client_email: d.client_email,
      commercial: com,
      project_config: d.project_config || {},
      milestones: d.milestones || {},
      review_status: d.review_status || {},
      latest_states: d.latest_states || {},
      assets: d.assets || [],
      invoices: (d.invoices || []).filter(x => String(x.status || '').toUpperCase() !== 'DRAFT'),
      invoice: invoice || null,
      developer_bank: d.developer_bank || {},
      client_numbers: d.client_numbers || {},
      margin_notes: d.margin_notes || [],
      updated_at: d.updated_at || ''
    };
  }
  function selectedClientInvoice() {
    const d = Api.HubState.portalData || {};
    return (d.invoices || []).find(x => x.invoice_no === Api.HubState.selectedInvoiceNo) || null;
  }
  function openClientDocument(kind) {
    const inv = (kind === 'invoice' || kind === 'kwitansi') ? selectedClientInvoice() : null;
    if ((kind === 'invoice' || kind === 'kwitansi') && !inv) {
      U.showToast(isEn() ? 'No invoice selected yet.' : 'Belum ada invoice dipilih.');
      return;
    }
    if (kind === 'kwitansi' && String(inv.status || '').toUpperCase() !== 'PAID') {
      U.showToast(isEn() ? 'Receipt is available after payment is verified.' : 'Kwitansi tersedia setelah pembayaran terverifikasi lunas.');
      return;
    }
    const doc = U.buildPrintDocument(kind, buildClientDocumentModel(inv));
    U.openPrintDocumentPreview(doc);
  }

  function renderClientHandover(d) {
    const ho = d && d.project_config && d.project_config.document_handover;
    if (!ho) return '';
    const safeFolderUrl = U.sanitizeHttpUrl(ho.folder_url || '');
    const received = ho.status === 'received';
    const readOnly = isPreviewMode() || isArchivedMode();
    const docs = Array.isArray(ho.documents) ? ho.documents : [];
    return '<div class="handover-panel client-handover-panel">' +
      '<div class="doc-center-main"><span class="doc-center-title">' +
        U.escapeHtml(t('doc.handover_title', 'Paket Dokumen Final')) + '</span>' +
        '<span class="badge ' + (received ? 'badge-ok' : 'badge-warn') + '">' +
          U.escapeHtml(received ? t('doc.handover_received_badge', 'Sudah diterima')
                                : t('doc.handover_waiting_badge', 'Menunggu konfirmasi terima')) +
        '</span></div>' +
      '<p class="hint" style="margin:6px 0 10px;">' + U.escapeHtml(received
        ? t('doc.handover_received', 'Terima kasih, penerimaan paket final tercatat atas nama {name} · {when}.',
            { name: ho.received_by_name || '-', when: ho.received_at || '-' })
        : t('doc.handover_desc', 'Semua dokumen final versi terbaru ada dalam satu folder. Buka foldernya, cek isinya, lalu konfirmasi penerimaan di sini.')) + '</p>' +
      '<ol class="handover-preview-list">' + docs.map(doc =>
        '<li>' + U.escapeHtml((doc.file_name || doc.title || doc.kind) + ' · v' + doc.version) + '</li>').join('') + '</ol>' +
      (received ? '' :
        '<div class="field" style="margin-top:10px;"><label class="form-label" for="handover-receiver-name">' +
          U.escapeHtml(t('doc.handover_name_lbl', 'Nama penerima')) + '</label>' +
          '<input type="text" id="handover-receiver-name" maxlength="120" value="' +
            U.escapeHtml((d && d.client_name) || '') + '"' + (readOnly ? ' disabled' : '') + '></div>') +
      '<div class="doc-center-actions">' +
        (safeFolderUrl
          ? '<a class="btn btn-sm btn-primary" href="' + U.escapeHtml(safeFolderUrl) +
              '" target="_blank" rel="noopener noreferrer">' +
              U.escapeHtml(t('doc.handover_open_folder', 'Buka Folder Dokumen Final')) + '</a>'
          : '<span class="badge badge-neutral">' +
              U.escapeHtml(t('doc.private_note', 'Akses unduh dokumen ini sedang ditutup studio.')) + '</span>') +
        (received ? '' :
          '<button type="button" class="btn btn-sm" data-handover-confirm="1"' +
            (readOnly ? ' disabled title="' + U.escapeHtml(t('doc.handover_preview_ro', 'Mode pratinjau hanya-baca')) + '"' : '') + '>' +
            U.escapeHtml(t('doc.handover_confirm_btn', 'Konfirmasi Sudah Terima')) + '</button>') +
      '</div></div>';
  }
  async function handleClientHandoverConfirm(btn) {
    if (isPreviewMode() || isArchivedMode()) return;
    const nameEl = document.getElementById('handover-receiver-name');
    const name = nameEl ? nameEl.value.trim() : '';
    U.openConfirmModal({
      title: t('doc.handover_confirm_title', 'Konfirmasi penerimaan dokumen final?'),
      desc: t('doc.handover_confirm_desc', 'Konfirmasi ini mencatat bahwa folder dokumen final sudah Anda terima. Nama dan waktu penerimaan tersimpan di riwayat proyek.'),
      okLabel: t('doc.handover_confirm_btn', 'Konfirmasi Sudah Terima'),
      onConfirm: async () => {
        await U.withButtonLock(btn, t('doc.handover_confirming', 'Mencatat...'), async () => {
          try {
            const res = await Api.apiCall('confirmDocumentHandoverReceipt', {
              clientToken: Api.getClientToken(Api.HubState.accessToken),
              receivedByName: name
            }, 'POST');
            if (!res || !res.ok) {
              if (res && res.authExpired) {
                Api.setClientToken(Api.HubState.accessToken, '');
                U.showToast(res.error || (isEn() ? 'Portal session expired.' : 'Sesi portal berakhir.'));
                await loadPortal();
                return;
              }
              U.showToast((res && res.error) ? res.error
                : t('doc.handover_confirm_failed', 'Gagal mencatat konfirmasi penerimaan.'));
              return;
            }
            if (Api.HubState.portalData && Api.HubState.portalData.project_config) {
              Api.HubState.portalData.project_config.document_handover = res.handover;
            }
            renderClientDocuments(Api.HubState.portalData);
            U.showToast(t('doc.handover_confirm_done', 'Penerimaan dokumen final tercatat. Terima kasih.'));
          } catch (err) {
            U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
          }
        });
      }
    });
  }

  function renderClientDocuments(d) {
    const wrap = document.getElementById('client-doc-list');
    const finalWrap = document.getElementById('client-doc-list-final');
    if (!wrap && !finalWrap) return;
    const docs = ((d && d.project_config && d.project_config.generated_documents) || []).slice();
    const latest = {};
    docs.forEach(doc => {
      const key = doc.kind + '|' + (doc.invoice_no || doc.doc_no || '');
      if (!latest[key] || (Number(doc.version) || 0) > (Number(latest[key].version) || 0)) latest[key] = doc;
    });
    const rows = Object.keys(latest).map(k => latest[k])
      .sort((a, b) => String(b.generated_at || '').localeCompare(String(a.generated_at || '')));
    if (!rows.length) {
      const emptyHtml = renderClientHandover(d) +
        '<p class="hint">' + U.escapeHtml(t('doc.none_yet', 'Dokumen PDF dari studio akan muncul di sini setelah dibuat.')) + '</p>';
      if (wrap) wrap.innerHTML = emptyHtml;
      if (finalWrap) finalWrap.innerHTML = emptyHtml;
      return;
    }
    const docsHtml = renderClientHandover(d) + rows.map(doc => {
      const safeDocUrl = U.sanitizeHttpUrl(doc.drive_url || '');
      const canDownload = Boolean(safeDocUrl && doc.sharing !== 'private');
      return '<div class="client-doc-row"><div><strong>' + U.escapeHtml(doc.title || doc.kind) + '</strong>' +
        '<div class="hint">' + U.escapeHtml([doc.doc_no, doc.file_name, doc.generated_at].filter(Boolean).join(' · ')) + '</div></div>' +
        (canDownload
          ? '<a class="btn btn-sm btn-primary" href="' + U.escapeHtml(safeDocUrl) + '" target="_blank" rel="noopener noreferrer">' +
              U.escapeHtml(t('doc.download_pdf', 'Unduh PDF')) + '</a>'
          : '<span class="badge badge-neutral">' + U.escapeHtml(t('doc.private_note', 'Akses unduh dokumen ini sedang ditutup studio.')) + '</span>') +
        '</div>';
    }).join('');
    if (wrap) wrap.innerHTML = docsHtml;
    if (finalWrap) finalWrap.innerHTML = docsHtml;
  }

  function triggerIsolatedPrint(pageKey) {
    U.runIsolatedPrint('printing-' + pageKey);
  }

  function deleteServerDraft(pageKey, triggerBtn) {
    if (isClientPageReadOnly(pageKey) || !Api.HubState.projectId) return;
    U.openConfirmModal({
      title: isEn() ? 'Delete Saved Draft' : 'Hapus Draf Tersimpan',
      desc: isEn()
        ? 'The draft saved on the server for this page will be deleted permanently.'
        : 'Draf yang tersimpan di server untuk halaman ini akan dihapus permanen.',
      okLabel: t('common.remove', 'Hapus'),
      danger: true,
      onConfirm: async () => {
        await U.withButtonLock(triggerBtn, isEn() ? 'Deleting...' : 'Menghapus...', async () => {
          try {
            const res = await Api.apiCall('deleteClientDraft', {
              clientToken: Api.getClientToken(Api.HubState.accessToken),
              pageKey
            }, 'POST');
            if (!res || !res.ok) {
              if (res && res.authExpired) {
                Api.setClientToken(Api.HubState.accessToken, '');
                U.showToast(res.error || (isEn() ? 'Portal session expired.' : 'Sesi portal berakhir.'));
                await loadPortal();
                return;
              }
              U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete saved draft.' : 'Gagal menghapus draf tersimpan.'));
              return;
            }
            clearTimeout(pageDraftTimer);
            try { sessionStorage.removeItem(getClientDraftKey(Api.HubState.projectId, pageKey)); } catch (e) { }
            if (Api.HubState.portalData) {
              if (!Api.HubState.portalData.latest_states) Api.HubState.portalData.latest_states = {};
              if (res.restored_state) {
                Api.HubState.portalData.latest_states[pageKey] = res.restored_state;
                if (Api.HubState.portalData.review_status) {
                  Api.HubState.portalData.review_status[pageKey] = {
                    status: res.restored_state.review_status || 'PENDING_REVIEW',
                    note: res.restored_state.review_note || '',
                    reviewed_at: res.restored_state.reviewed_at || ''
                  };
                }
              } else {
                delete Api.HubState.portalData.latest_states[pageKey];
                if (Api.HubState.portalData.review_status) delete Api.HubState.portalData.review_status[pageKey];
              }
            }
            const badge = document.getElementById('status-badge-' + pageKey);
            const meta = document.getElementById('meta-' + pageKey);
            if (res.restored_state) {
              applyPagePayloadByKey(pageKey, res.restored_state.payload || {});
              if (badge) { badge.textContent = U.translateStatusLabel('SUBMIT'); badge.className = 'badge badge-ok'; }
              if (meta) meta.textContent = (isEn() ? 'Submitted final at ' : 'Terkirim final pada ') + (res.restored_state.updated_at || '-');
            } else {
              const pageEl = document.getElementById('page-' + pageKey);
              if (pageEl) {
                pageEl.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], input[type="url"], textarea').forEach(el => { el.value = ''; });
                pageEl.querySelectorAll('input[type="checkbox"]').forEach(el => { el.checked = false; });
                pageEl.querySelectorAll('select').forEach(el => { if (el.options.length) el.selectedIndex = 0; });
              }
              if (pageKey === 'revisi') {
                Api.HubState.crAdd = [{ name: '', need: '', priority: 'Prioritas Tinggi', notes: '' }];
                Api.HubState.crRemove = [{ code: '', reason: '' }];
                Api.HubState.crRevise = [{ module: '', asIs: '', toBe: '' }];
                renderCrAndDataDynamicLists();
              } else if (pageKey === 'data') {
                Api.HubState.sitemapRows = [{ page: '', goal: '', cta: '' }];
                Api.HubState.copyServices = [{ title: '', summary: '' }];
                renderCrAndDataDynamicLists();
              }
              if (Api.HubState.sigPads[pageKey]) {
                savedDriveSig[pageKey] = null;
                sigModes[pageKey] = 'draw';
                Api.HubState.sigPads[pageKey].clear();
                syncSignatureBlockUI(pageKey);
              }
              if (badge) { badge.textContent = t('status.NOT_SUBMITTED', 'Belum Dikirim'); badge.className = 'badge badge-neutral'; }
              if (meta) meta.textContent = t('common.not_saved', 'Belum disimpan ke server.');
            }
            syncDeleteServerDraftButton(pageKey, Api.HubState.portalData);
            if (pageKey === 'data') updateDataProgress();
            renderReviewBanners(Api.HubState.portalData);
            renderPortalNav();
            renderClientNextActionBar(Api.HubState.portalData);
            if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
            if (Api.HubState.accessToken && !isPreviewMode()) {
              writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, Api.HubState.portalData);
            }
            lastClientSyncCheckAt = Date.now();
            U.showToast(isEn() ? 'Saved draft deleted from server.' : 'Draf tersimpan dihapus dari server.');
          } catch (err) {
            U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
          }
        });
      }
    });
  }

  function bindClientPortalEvents() {
    renderPinGateHint();
    global.addEventListener('agencyhub:lang-changed', renderPinGateHint);
    document.addEventListener('click', (e) => {
      const homeBtn = e.target.closest && e.target.closest('[data-home-open]');
      if (homeBtn) switchPortalPage(homeBtn.getAttribute('data-home-open'));
    });
    const portalTabs = document.getElementById('portal-nav-tabs');
    portalTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-nav-page]');
      if (btn) switchPortalPage(btn.getAttribute('data-nav-page'));
    });
    portalTabs.addEventListener('keydown', (e) => {
      const tabs = Array.from(portalTabs.querySelectorAll('[role="tab"]'));
      if (!tabs.length) return;
      const curIdx = tabs.indexOf(document.activeElement);
      if (curIdx === -1) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx !== -1) {
        e.preventDefault();
        const pageKey = tabs[nextIdx].getAttribute('data-nav-page');
        switchPortalPage(pageKey);
        const updatedTab = U.findByAttrValue(portalTabs, 'data-nav-page', pageKey);
        if (updatedTab) updatedTab.focus();
      }
    });

    const goPagerTarget = (btnEl) => {
      const targetKey = btnEl && btnEl.dataset ? btnEl.dataset.targetPage : '';
      if (!targetKey) return;
      switchPortalPage(targetKey);
      if (typeof window.scrollTo === 'function') {
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
      }
    };
    const prevPagerBtn = document.getElementById('btn-client-page-prev');
    if (prevPagerBtn) prevPagerBtn.addEventListener('click', () => goPagerTarget(prevPagerBtn));
    const nextPagerBtn = document.getElementById('btn-client-page-next');
    if (nextPagerBtn) nextPagerBtn.addEventListener('click', () => goPagerTarget(nextPagerBtn));

    document.getElementById('btn-retry-portal').addEventListener('click', () => loadPortal());

    const formClientPin = document.getElementById('form-client-pin');
    if (formClientPin) {
      formClientPin.addEventListener('submit', async (e) => {
        e.preventDefault();
        U.clearFieldErrors(formClientPin);
        const pinErr = document.getElementById('gate-pin-error');
        if (pinErr) pinErr.classList.add('hidden');
        const pinInput = document.getElementById('input-client-pin');
        const pin = pinInput ? pinInput.value.trim() : '';
        if (!pin) {
          const bad = U.setFieldError('input-client-pin', 'Masukkan PIN akses proyek terlebih dahulu.');
          if (bad && typeof bad.focus === 'function') bad.focus();
          return;
        }
        await U.withButtonLock(document.getElementById('btn-verify-client-pin'), 'Memverifikasi...', async () => {
          try {
            const res = await Api.apiCall('verifyClientPin', {
              accessToken: Api.HubState.accessToken,
              clientPin: pin,
              includePortal: true,
              page: Api.HubState.requestedPage
            }, 'POST');
            if (!res || !res.ok) {
              if (res && (res.notFound || res.portalDisabled)) {
                showGateLocked(
                  'error',
                  res.notFound ? 'Proyek Tidak Ditemukan' : 'Portal Proyek Dinonaktifkan',
                  res.error || 'Akses portal sedang ditutup.'
                );
                return;
              }
              if (pinErr) {
                pinErr.textContent = (res && res.error) ? res.error : 'PIN proyek tidak sesuai.';
                pinErr.classList.remove('hidden');
              }
              return;
            }
            if (pinInput) pinInput.value = '';
            Api.setClientToken(Api.HubState.accessToken, res.clientToken || '');
            if (res.portal && res.portal.ok) {
              document.getElementById('portal-loading-skeleton').classList.add('hidden');
              document.getElementById('gate-client-pin').classList.add('hidden');
              renderPortalPayload(res.portal);
            } else {
              await loadPortal();
            }
          } catch (err) {
            if (pinErr) {
              pinErr.textContent = 'Gagal memverifikasi PIN: ' + err.message;
              pinErr.classList.remove('hidden');
            }
          }
        });
      });
    }

    const pagesWrap = document.getElementById('portal-pages-wrap');
    if (pagesWrap) {
      pagesWrap.addEventListener('input', (e) => {
        const t = e.target;
        if (t && t.getAttribute('aria-invalid') === 'true') {
          t.removeAttribute('aria-invalid');
          const wrap = t.closest('.field');
          const err = wrap && wrap.querySelector('.field-error');
          if (err) err.remove();
        }
        const arr = t.getAttribute('data-dyn-arr');
        if (arr) {
          const idx = parseInt(t.getAttribute('data-dyn-idx'), 10);
          const key = t.getAttribute('data-dyn-key');
          if (Api.HubState[arr] && Api.HubState[arr][idx]) Api.HubState[arr][idx][key] = t.value;
        }
        const sec = t.closest('.portal-page');
        if (sec && sec.id) {
          const pk = sec.id.replace('page-', '');
          if (['proposal', 'revisi', 'data', 'uat', 'golive', 'bast'].includes(pk)) {
            if (pk === 'data') updateDataProgress();
            schedulePageDraftAutosave(pk);
          }
        }
      });
      pagesWrap.addEventListener('change', (e) => {
        const t = e.target;
        const arr = t.getAttribute('data-dyn-arr');
        if (arr) {
          const idx = parseInt(t.getAttribute('data-dyn-idx'), 10);
          const key = t.getAttribute('data-dyn-key');
          if (Api.HubState[arr] && Api.HubState[arr][idx]) Api.HubState[arr][idx][key] = t.value;
        }
        const sec = t.closest('.portal-page');
        if (sec && sec.id) {
          const pk = sec.id.replace('page-', '');
          if (['proposal', 'revisi', 'data', 'uat', 'golive', 'bast'].includes(pk)) schedulePageDraftAutosave(pk);
        }
      });
      pagesWrap.addEventListener('pointerup', (e) => {
        const cvs = e.target && e.target.closest && e.target.closest('canvas[id^="sig-"]');
        if (cvs) {
          const pk = cvs.id.replace('sig-', '');
          if (['proposal', 'revisi', 'uat', 'bast'].includes(pk)) schedulePageDraftAutosave(pk);
        }
      });
      pagesWrap.addEventListener('click', (e) => {
        const rmBtn = e.target.closest('[data-rm-dyn]');
        if (rmBtn) {
          const rmSec = rmBtn.closest('.portal-page');
          if (isClientPageReadOnly(rmSec ? rmSec.id.replace('page-', '') : '')) return;
          const parts = rmBtn.getAttribute('data-rm-dyn').split(':');
          const arr = parts[0];
          const idx = parseInt(parts[1], 10);
          if (Api.HubState[arr] && !isNaN(idx)) {
            if (Api.HubState[arr].length > 1) {
              Api.HubState[arr].splice(idx, 1);
            } else {
              const emptyTemplates = {
                crAdd: { name: '', need: '', priority: 'Prioritas Tinggi', notes: '' },
                crRemove: { code: '', reason: '' },
                crRevise: { module: '', asIs: '', toBe: '' },
                sitemapRows: { page: '', goal: '', cta: '' },
                copyServices: { title: '', summary: '' }
              };
              Api.HubState[arr][0] = Object.assign({}, emptyTemplates[arr] || {});
            }
            renderCrAndDataDynamicLists();
            schedulePageDraftAutosave(arr.startsWith('cr') ? 'revisi' : 'data');
          }
          return;
        }
        const delServerDraftBtn = e.target.closest('[data-delete-server-draft]');
        if (delServerDraftBtn) {
          deleteServerDraft(delServerDraftBtn.getAttribute('data-delete-server-draft'), delServerDraftBtn);
          return;
        }
        const handoverConfirmBtn = e.target.closest('[data-handover-confirm]');
        if (handoverConfirmBtn) { handleClientHandoverConfirm(handoverConfirmBtn); return; }
        const invBtn = e.target.closest('[data-select-client-inv]');
        if (invBtn) {
          Api.HubState.selectedInvoiceNo = invBtn.getAttribute('data-select-client-inv');
          renderClientInvoices(Api.HubState.portalData);
          return;
        }
        const openStageInvBtn = e.target.closest('[data-open-inv-stage]');
        if (openStageInvBtn) {
          Api.HubState.selectedInvoiceNo = openStageInvBtn.getAttribute('data-open-inv-stage');
          const targetInvPage = openStageInvBtn.getAttribute('data-open-inv-page') || 'invoice';
          switchPortalPage(targetInvPage);
          return;
        }
        const showAllInvBtn = e.target.closest('[data-inv-show-all]');
        if (showAllInvBtn) {
          clientInvoiceShowAllOverride = showAllInvBtn.getAttribute('data-inv-show-all') === '1';
          renderClientInvoices(Api.HubState.portalData);
          return;
        }
        const modeBtn = e.target.closest('[data-sig-mode][data-sig-key]');
        if (modeBtn) {
          if (isPreviewMode()) return;
          const k = modeBtn.getAttribute('data-sig-key');
          if (k && isClientPageReadOnly(k)) return;
          const m = modeBtn.getAttribute('data-sig-mode');
          if (k && (m === 'draw' || m === 'type')) {
            savedDriveSig[k] = null;
            sigModes[k] = m;
            syncSignatureBlockUI(k);
            schedulePageDraftAutosave(k);
          }
          return;
        }
        const resignBtn = e.target.closest('[data-sig-resign]');
        if (resignBtn) {
          if (isPreviewMode()) return;
          const k = resignBtn.getAttribute('data-sig-resign');
          if (k && isClientPageReadOnly(k)) return;
          if (k) {
            savedDriveSig[k] = null;
            if (Api.HubState.sigPads[k]) Api.HubState.sigPads[k].clear();
            syncSignatureBlockUI(k);
            schedulePageDraftAutosave(k);
          }
          return;
        }
        const clearBtn = e.target.closest('[data-clear-sig]');
        if (clearBtn) {
          if (isPreviewMode()) return;
          const clearKey = clearBtn.getAttribute('data-clear-sig');
          if (clearKey && isClientPageReadOnly(clearKey)) return;
          if (clearKey && Api.HubState.sigPads[clearKey]) {
            savedDriveSig[clearKey] = null;
            Api.HubState.sigPads[clearKey].clear();
            const inp = document.getElementById('sig-type-name-' + clearKey);
            const chk = document.getElementById('sig-type-agree-' + clearKey);
            if (inp) inp.value = '';
            if (chk) chk.checked = false;
            syncSignatureBlockUI(clearKey);
            schedulePageDraftAutosave(clearKey);
          }
          return;
        }
        const draftBtn = e.target.closest('[data-save-draft]');
        if (draftBtn) { submitPageAction(draftBtn.getAttribute('data-save-draft'), 'DRAFT', draftBtn); return; }
        const submitBtn = e.target.closest('[data-submit-final]');
        if (submitBtn) { submitPageAction(submitBtn.getAttribute('data-submit-final'), 'SUBMIT', submitBtn); return; }
        const printBtn = e.target.closest('[data-print-page]');
        if (printBtn) {
          const pk = printBtn.getAttribute('data-print-page');
          if (pk === 'proposal' || pk === 'bast') openClientDocument(pk);
          else triggerIsolatedPrint(pk);
        }
      });
    }

    const btnAddShared = document.getElementById('btn-add-shared-deliv');
    if (btnAddShared) btnAddShared.addEventListener('click', () => addSharedDeliverableClient(null));
    const sharedInput = document.getElementById('rev-shared-input');
    if (sharedInput) sharedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addSharedDeliverableClient(null); }
    });
    const revTbody = document.getElementById('rev-baseline-tbody');
    if (revTbody) revTbody.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-shared-del]');
      if (delBtn) deleteSharedDeliverableClient(delBtn.getAttribute('data-shared-del'), delBtn);
    });

    document.getElementById('btn-add-cr-add').addEventListener('click', () => {
      if (isClientPageReadOnly('revisi')) return;
      Api.HubState.crAdd.push({ name: '', need: '', priority: 'Prioritas Tinggi', notes: '' });
      renderCrAndDataDynamicLists();
    });
    document.getElementById('btn-add-cr-remove').addEventListener('click', () => {
      if (isClientPageReadOnly('revisi')) return;
      Api.HubState.crRemove.push({ code: '', reason: '' });
      renderCrAndDataDynamicLists();
    });
    document.getElementById('btn-add-cr-revise').addEventListener('click', () => {
      if (isClientPageReadOnly('revisi')) return;
      Api.HubState.crRevise.push({ module: '', asIs: '', toBe: '' });
      renderCrAndDataDynamicLists();
    });
    document.getElementById('btn-add-sitemap-row').addEventListener('click', () => {
      if (isClientPageReadOnly('data')) return;
      Api.HubState.sitemapRows.push({ page: '', goal: '', cta: '' });
      renderCrAndDataDynamicLists();
    });
    document.getElementById('btn-add-service-row').addEventListener('click', () => {
      if (isClientPageReadOnly('data')) return;
      Api.HubState.copyServices.push({ title: '', summary: '' });
      renderCrAndDataDynamicLists();
    });

    document.getElementById('btn-upload-client-asset').addEventListener('click', async function () {
      if (isClientPageReadOnly('data')) { U.showToast(isEn() ? 'This stage is finished and read-only.' : 'Tahap ini sudah selesai dan hanya-baca.'); return; }
      if (isPreviewMode()) { U.showToast(isEn() ? 'Developer preview mode is read-only.' : 'Mode pratinjau pengembang bersifat hanya-baca.'); return; }
      const fileInput = document.getElementById('asset-upload-file');
      const category = document.getElementById('asset-upload-category').value;
      const file = fileInput.files && fileInput.files[0];
      const maxMb = (Api.HubState.portalData && Api.HubState.portalData.max_upload_mb) || 15;
      const check = U.validateFileForUpload(file, maxMb);
      if (!check.ok) { U.showToast(check.error); return; }

      setPageActionButtonsDisabled('data', true);
      try {
        await U.withButtonLock(this, isEn() ? 'Uploading...' : 'Mengunggah...', async () => {
          try {
            const compressed = await U.compressFileForUpload(file, 1200, maxMb);
            const res = await Api.apiCall('uploadClientAsset', {
              clientToken: Api.getClientToken(Api.HubState.accessToken),
              category,
              fileName: compressed.fileName,
              mimeType: compressed.mimeType,
              base64Data: compressed.base64Data
            }, 'POST');
            if (!res || !res.ok) {
              if (res && res.authExpired) {
                Api.setClientToken(Api.HubState.accessToken, '');
                U.showToast(res.error || (isEn() ? 'Portal session expired. Re-enter your project PIN.' : 'Sesi portal berakhir. Masukkan kembali PIN proyek.'));
                await loadPortal();
                return;
              }
              U.showToast((res && res.error) ? res.error : (isEn() ? 'Upload failed.' : 'Gagal mengunggah.'));
              return;
            }
            if (!Api.HubState.portalData.assets) Api.HubState.portalData.assets = [];
            Api.HubState.portalData.assets.unshift(res);
            if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
            if (Api.HubState.accessToken && !isPreviewMode()) {
              writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, Api.HubState.portalData);
            }
            lastClientSyncCheckAt = Date.now();
            fileInput.value = '';
            renderClientAssetsList();
            U.showToast(isEn() ? 'Asset saved to project Google Drive folder.' : 'Aset disimpan ke folder proyek Google Drive.');
          } catch (err) {
            U.showToast((isEn() ? 'Upload issue: ' : 'Kendala unggah: ') + err.message);
          }
        });
      } finally {
        setPageActionButtonsDisabled('data', false);
      }
    });

    const clientAssetsWrap = document.getElementById('client-uploaded-assets-list');
    if (clientAssetsWrap) {
      clientAssetsWrap.addEventListener('click', async (e) => {
        if (isPreviewMode() || isArchivedMode()) return;
        const editBtn = e.target.closest('[data-edit-client-asset]');
        if (editBtn) {
          editingClientAssetId = editBtn.getAttribute('data-edit-client-asset') || '';
          renderClientAssetsList();
          const inp = document.getElementById('cli-ast-name-' + editingClientAssetId);
          if (inp) inp.focus();
          return;
        }
        const cancelBtn = e.target.closest('[data-cancel-client-asset]');
        if (cancelBtn) {
          editingClientAssetId = '';
          renderClientAssetsList();
          return;
        }
        const saveBtn = e.target.closest('[data-save-client-asset]');
        if (saveBtn) {
          const assetId = saveBtn.getAttribute('data-save-client-asset') || '';
          const catEl = document.getElementById('cli-ast-cat-' + assetId);
          const nameEl = document.getElementById('cli-ast-name-' + assetId);
          const nextCat = catEl ? catEl.value : '';
          const nextName = nameEl ? nameEl.value.trim() : '';
          if (!nextName) {
            if (nameEl) {
              U.setFieldError(nameEl, isEn() ? 'File name is required.' : 'Nama berkas wajib diisi.');
              nameEl.focus();
            }
            return;
          }
          await U.withButtonLock(saveBtn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
            try {
              const res = await Api.apiCall('updateClientAsset', {
                clientToken: Api.getClientToken(Api.HubState.accessToken),
                assetId,
                category: nextCat,
                fileName: nextName
              }, 'POST');
              if (!res || !res.ok) {
                if (res && res.authExpired) {
                  Api.setClientToken(Api.HubState.accessToken, '');
                  U.showToast(res.error || (isEn() ? 'Portal session expired.' : 'Sesi portal berakhir.'));
                  await loadPortal();
                  return;
                }
                U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to update file.' : 'Gagal memperbarui berkas.'));
                return;
              }
              const list = (Api.HubState.portalData && Array.isArray(Api.HubState.portalData.assets)) ? Api.HubState.portalData.assets : [];
              const target = list.find(x => x.asset_id === assetId);
              if (target && res.asset) {
                target.category = res.asset.category;
                target.file_name = res.asset.file_name;
              }
              editingClientAssetId = '';
              if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
              if (Api.HubState.accessToken && !isPreviewMode()) {
                writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, Api.HubState.portalData);
              }
              lastClientSyncCheckAt = Date.now();
              renderClientAssetsList();
              U.showToast(isEn() ? 'File details updated.' : 'Detail berkas berhasil diperbarui.');
            } catch (err) {
              U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
            }
          });
          return;
        }
        const delBtn = e.target.closest('[data-del-client-asset]');
        if (delBtn) {
          const assetId = delBtn.getAttribute('data-del-client-asset') || '';
          const list = (Api.HubState.portalData && Array.isArray(Api.HubState.portalData.assets)) ? Api.HubState.portalData.assets : [];
          const target = list.find(x => x.asset_id === assetId);
          U.openConfirmModal({
            title: isEn() ? 'Delete Uploaded File' : 'Hapus Berkas Terunggah',
            desc: (isEn() ? 'Delete "' : 'Hapus berkas "') + ((target && target.file_name) || assetId) + (isEn() ? '" from this project and Google Drive?' : '" dari proyek ini dan Google Drive?'),
            okLabel: t('common.remove', 'Hapus'),
            danger: true,
            onConfirm: async () => {
              await U.withButtonLock(delBtn, isEn() ? 'Deleting...' : 'Menghapus...', async () => {
                try {
                  const res = await Api.apiCall('deleteClientAsset', {
                    clientToken: Api.getClientToken(Api.HubState.accessToken),
                    assetId
                  }, 'POST');
                  if (!res || !res.ok) {
                    if (res && res.authExpired) {
                      Api.setClientToken(Api.HubState.accessToken, '');
                      U.showToast(res.error || (isEn() ? 'Portal session expired.' : 'Sesi portal berakhir.'));
                      await loadPortal();
                      return;
                    }
                    U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete file.' : 'Gagal menghapus berkas.'));
                    return;
                  }
                  if (Api.HubState.portalData && Array.isArray(Api.HubState.portalData.assets)) {
                    Api.HubState.portalData.assets = Api.HubState.portalData.assets.filter(x => x.asset_id !== assetId);
                  }
                  if (editingClientAssetId === assetId) editingClientAssetId = '';
                  if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
                  if (Api.HubState.accessToken && !isPreviewMode()) {
                    writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, Api.HubState.portalData);
                  }
                  lastClientSyncCheckAt = Date.now();
                  renderClientAssetsList();
                  U.showToast(isEn() ? 'File deleted from Drive.' : 'Berkas dihapus dari Drive.');
                } catch (err) {
                  U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
                }
              });
            }
          });
        }
      });
    }

    const invProofStatusChip = document.getElementById('inv-proof-status-chip');
    if (invProofStatusChip) {
      invProofStatusChip.addEventListener('click', (e) => {
        if (isPreviewMode() || isArchivedMode()) return;
        const editProofBtn = e.target.closest('#btn-edit-invoice-proof');
        if (editProofBtn) {
          const invNo = Api.HubState.selectedInvoiceNo;
          if (!invNo) return;
          editingInvoiceProofNo = invNo;
          const submitBtn = document.getElementById('btn-submit-invoice-payment');
          if (submitBtn) submitBtn.textContent = isEn() ? 'Save Proof Changes' : 'Simpan Perubahan Bukti';
          const noteEl = document.getElementById('inv-client-note');
          if (noteEl) noteEl.focus();
          return;
        }
        const delProofBtn = e.target.closest('#btn-delete-invoice-proof');
        if (delProofBtn) {
          const invNo = Api.HubState.selectedInvoiceNo;
          if (!invNo) return;
          U.openConfirmModal({
            title: isEn() ? 'Delete Payment Proof' : 'Hapus Bukti Pembayaran',
            desc: isEn()
              ? 'Remove the uploaded transfer proof and note for this invoice? The invoice status will return to Unpaid.'
              : 'Hapus bukti transfer dan catatan pembayaran untuk invoice ini? Status invoice akan kembali menjadi Belum Dibayar.',
            okLabel: t('common.remove', 'Hapus'),
            danger: true,
            onConfirm: async () => {
              await U.withButtonLock(delProofBtn, isEn() ? 'Deleting...' : 'Menghapus...', async () => {
                try {
                  const res = await Api.apiCall('deleteInvoicePaymentProof', {
                    clientToken: Api.getClientToken(Api.HubState.accessToken),
                    invoiceNo: invNo
                  }, 'POST');
                  if (!res || !res.ok) {
                    if (res && res.authExpired) {
                      Api.setClientToken(Api.HubState.accessToken, '');
                      U.showToast(res.error || (isEn() ? 'Portal session expired.' : 'Sesi portal berakhir.'));
                      await loadPortal();
                      return;
                    }
                    U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete payment proof.' : 'Gagal menghapus bukti pembayaran.'));
                    return;
                  }
                  const list = (Api.HubState.portalData && Array.isArray(Api.HubState.portalData.invoices)) ? Api.HubState.portalData.invoices : [];
                  const targetInv = list.find(x => x.invoice_no === invNo);
                  if (targetInv) {
                    targetInv.status = res.status || 'UNPAID';
                    targetInv.has_payment_proof = false;
                    targetInv.payment_proof_name = '';
                    targetInv.client_note = '';
                  }
                  editingInvoiceProofNo = '';
                  if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
                  if (Api.HubState.accessToken && !isPreviewMode()) {
                    writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, Api.HubState.portalData);
                  }
                  lastClientSyncCheckAt = Date.now();
                  renderClientInvoices(Api.HubState.portalData);
                  renderClientKickoff(Api.HubState.portalData);
                  renderPortalNav();
                  renderClientNextActionBar(Api.HubState.portalData);
                  U.showToast(isEn() ? 'Payment proof removed.' : 'Bukti pembayaran berhasil dihapus.');
                } catch (err) {
                  U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
                }
              });
            }
          });
        }
      });
    }

    document.getElementById('btn-submit-invoice-payment').addEventListener('click', async function () {
      if (isPreviewMode()) { U.showToast(isEn() ? 'Developer preview mode is read-only.' : 'Mode pratinjau pengembang bersifat hanya-baca.'); return; }
      const payPanel = document.getElementById('client-invoice-pay-panel');
      if (payPanel) U.clearFieldErrors(payPanel);
      setPageFormError('invoice', '');

      const invNo = Api.HubState.selectedInvoiceNo;
      const fileInput = document.getElementById('inv-proof-file');
      const selectedFile = fileInput && fileInput.files && fileInput.files[0];
      const rawManualUrl = (document.getElementById('inv-proof-url') && document.getElementById('inv-proof-url').value.trim()) || '';
      const manualUrl = rawManualUrl ? U.sanitizeHttpUrl(rawManualUrl) : '';
      const note = document.getElementById('inv-client-note').value.trim();
      if (!invNo) return;

      const curInvList = (Api.HubState.portalData && Array.isArray(Api.HubState.portalData.invoices)) ? Api.HubState.portalData.invoices : [];
      const curInvObj = curInvList.find(x => x.invoice_no === invNo);
      const canKeepExisting = Boolean(!selectedFile && !rawManualUrl && curInvObj && curInvObj.has_payment_proof);

      if (!selectedFile && !manualUrl && !canKeepExisting) {
        const msg = rawManualUrl
          ? (isEn() ? 'Transfer proof URL must start with a valid https:// or http://.' : 'URL bukti transfer harus diawali https:// atau http:// yang valid.')
          : (isEn() ? 'Choose a transfer proof file or enter a valid transfer proof URL.' : 'Pilih berkas bukti transfer atau isi URL bukti transfer yang valid.');
        const bad = U.setFieldError(rawManualUrl ? 'inv-proof-url' : 'inv-proof-file', msg);
        setPageFormError('invoice', msg);
        if (bad && typeof bad.focus === 'function') bad.focus();
        return;
      }

      const maxMb = (Api.HubState.portalData && Api.HubState.portalData.max_upload_mb) || 15;
      if (selectedFile) {
        const check = U.validateFileForUpload(selectedFile, maxMb);
        if (!check.ok) {
          const bad = U.setFieldError('inv-proof-file', check.error);
          setPageFormError('invoice', check.error);
          if (bad && typeof bad.focus === 'function') bad.focus();
          return;
        }
      }

      await U.withButtonLock(this, isEn() ? 'Sending...' : 'Mengirim...', async () => {
        try {
          let proofAssetId = '';
          let proofName = '';
          if (selectedFile) {
            const compressed = await U.compressFileForUpload(selectedFile, 1200, maxMb);
            const up = await Api.apiCall('uploadClientAsset', {
              clientToken: Api.getClientToken(Api.HubState.accessToken),
              category: 'payment_proof',
              fileName: invNo + '-' + compressed.fileName,
              mimeType: compressed.mimeType,
              base64Data: compressed.base64Data
            }, 'POST');
            if (!up || !up.ok || !up.asset_id) {
              if (up && up.authExpired) {
                Api.setClientToken(Api.HubState.accessToken, '');
                U.showToast(up.error || (isEn() ? 'Portal session expired. Re-enter your project PIN.' : 'Sesi portal berakhir. Masukkan kembali PIN proyek.'));
                await loadPortal();
                return;
              }
              setPageFormError('invoice', (up && up.error) ? up.error : (isEn() ? 'Failed to upload transfer proof.' : 'Gagal mengunggah bukti transfer.'));
              return;
            }
            proofAssetId = up.asset_id;
            proofName = up.file_name || compressed.fileName;
            fileInput.value = '';
          }

          const res = await Api.apiCall('submitInvoicePayment', {
            clientToken: Api.getClientToken(Api.HubState.accessToken),
            invoiceNo: invNo,
            paymentProofAssetId: proofAssetId,
            paymentProofUrl: proofAssetId ? '' : manualUrl,
            keepExistingProof: canKeepExisting,
            clientNote: note
          }, 'POST');

          if (res && res.ok) {
            editingInvoiceProofNo = '';
            const list = (Api.HubState.portalData && Array.isArray(Api.HubState.portalData.invoices)) ? Api.HubState.portalData.invoices : [];
            const targetInv = list.find(x => x.invoice_no === invNo);
            if (targetInv) {
              targetInv.status = res.status || 'VERIFYING';
              targetInv.has_payment_proof = true;
              if (proofName) targetInv.payment_proof_name = proofName;
              targetInv.client_note = note;
            }
            if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
            if (Api.HubState.accessToken && !isPreviewMode()) {
              writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, Api.HubState.portalData);
            }
            lastClientSyncCheckAt = Date.now();
            renderClientInvoices(Api.HubState.portalData);
            renderClientKickoff(Api.HubState.portalData);
            renderPortalNav();
            renderClientNextActionBar(Api.HubState.portalData);
            U.showToast(isEn() ? 'Payment confirmation sent. Status is now Verifying.' : 'Konfirmasi pembayaran terkirim. Status menjadi Menunggu Verifikasi.');
          } else if (res && res.authExpired) {
            Api.setClientToken(Api.HubState.accessToken, '');
            U.showToast(res.error || (isEn() ? 'Portal session expired. Re-enter your project PIN.' : 'Sesi portal berakhir. Masukkan kembali PIN proyek.'));
            await loadPortal();
          } else {
            setPageFormError('invoice', (res && res.error) ? res.error : 'Gagal mengirim konfirmasi.');
          }
        } catch (err) {
          setPageFormError('invoice', 'Kendala koneksi: ' + err.message);
        }
      });
    });

    const clientAgreeBar = document.getElementById('client-agree-action-bar');
    if (clientAgreeBar) {
      clientAgreeBar.addEventListener('click', async (e) => {
        const agreeBtn = e.target.closest('#btn-client-agree-price');
        if (!agreeBtn) return;
        if (isPreviewMode()) {
          U.showToast(isEn() ? 'Developer preview mode is read-only.' : 'Mode pratinjau pengembang bersifat hanya-baca.');
          return;
        }
        await U.withButtonLock(agreeBtn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
          try {
            const d = Api.HubState.portalData || {};
            const addonSelected = Array.from(document.querySelectorAll('.client-addon-check:checked'))
              .map(cb => cb.value);
            const res = await Api.apiCall('confirmClientPriceAgreement', {
              clientToken: Api.getClientToken(Api.HubState.accessToken),
              clientName: d.client_name || '',
              addon_selected: addonSelected
            }, 'POST');
            if (!res || !res.ok) {
              if (res && res.authExpired) {
                Api.setClientToken(Api.HubState.accessToken, '');
                U.showToast(res.error || 'Sesi portal berakhir.');
                await loadPortal();
                return;
              }
              U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to confirm price agreement.' : 'Gagal menyetujui kesepakatan harga.'));
              return;
            }
            if (Api.HubState.portalData) {
              Api.HubState.portalData.commercial = res.commercial || Object.assign({}, Api.HubState.portalData.commercial || {}, { price_agreed: true });
              if (res.addon_offer && Api.HubState.portalData.project_config) {
                Api.HubState.portalData.project_config.addon_offer = res.addon_offer;
              }
            }
            if (res.sync_version) Api.HubState.clientSyncVersion = res.sync_version;
            if (Api.HubState.accessToken && !isPreviewMode()) {
              writeSessionCache('agency_hub_portal_cache_v1_', Api.HubState.accessToken, Api.HubState.portalData);
            }
            lastClientSyncCheckAt = Date.now();
            renderClientInvoices(Api.HubState.portalData);
            renderClientKickoff(Api.HubState.portalData);
            renderPortalNav();
            renderClientNextActionBar(Api.HubState.portalData);
            U.showToast(isEn() ? 'Price agreement confirmed.' : 'Kesepakatan harga & biaya disetujui.');
          } catch (err) {
            U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
          }
        });
      });
    }

    const expBundleBtn = document.getElementById('btn-client-export-bundle');
    if (expBundleBtn) {
      expBundleBtn.addEventListener('click', () => {
        if (!Api.HubState.portalData) { U.showToast(isEn() ? 'Project data is not loaded yet.' : 'Data proyek belum dimuat.'); return; }
        openClientDocument('summary');
      });
    }

    document.getElementById('btn-print-invoice').addEventListener('click', () => {
      openClientDocument('invoice');
    });
    const btnKwitansi = document.getElementById('btn-print-kwitansi');
    if (btnKwitansi) btnKwitansi.addEventListener('click', () => openClientDocument('kwitansi'));
    const btnSla = document.getElementById('btn-print-sla');
    if (btnSla) btnSla.addEventListener('click', () => openClientDocument('sla'));

    const applySyncBtn = document.getElementById('btn-apply-portal-sync');
    if (applySyncBtn) {
      applySyncBtn.addEventListener('click', async function () {
        if (isPreviewMode()) return;
        const curPk = Api.HubState.currentPage;
        if (curPk && ['proposal', 'revisi', 'data', 'uat', 'golive', 'bast'].includes(curPk)) {
          try {
            clearTimeout(pageDraftTimer);
            const collected = collectPagePayload(curPk);
            if (collected && collected.payload && Api.HubState.projectId) {
              sessionStorage.setItem(getClientDraftKey(Api.HubState.projectId, curPk), JSON.stringify({
                savedTs: Date.now(),
                payload: collected.payload
              }));
            }
          } catch (e) { }
        }
        if (pendingPortalSyncPayload) {
          applyPortalSyncPayload(pendingPortalSyncPayload, { manual: true });
          return;
        }
        await U.withButtonLock(this, 'Memuat...', async () => {
          try {
            const token = Api.getClientToken(Api.HubState.accessToken);
            if (!token) { await loadPortal(); return; }
            const res = await Api.apiCall('getPortalState', {
              clientToken: token,
              page: Api.HubState.currentPage || Api.HubState.requestedPage || ''
            }, 'POST');
            if (res && res.authExpired) {
              stopClientAutoSync();
              Api.setClientToken(Api.HubState.accessToken, '');
              await loadPortal();
              return;
            }
            if (res && res.ok) {
              applyPortalSyncPayload(res, { manual: true });
            } else {
              U.showToast((res && res.error) ? res.error : 'Gagal memuat pembaruan.');
            }
          } catch (err) {
            U.showToast('Kendala koneksi: ' + err.message);
          }
        });
      });
    }

    const dismissSyncBtn = document.getElementById('btn-dismiss-portal-sync');
    if (dismissSyncBtn) {
      dismissSyncBtn.addEventListener('click', () => showPortalSyncBanner(false));
    }

    const nextActionBtn = document.getElementById('btn-client-next-action');
    if (nextActionBtn) {
      nextActionBtn.addEventListener('click', () => {
        const targetPage = nextActionBtn.dataset.targetPage;
        if (targetPage) switchPortalPage(targetPage);
      });
    }

    const uatPassAllBtn = document.getElementById('btn-uat-pass-all');
    if (uatPassAllBtn) {
      uatPassAllBtn.addEventListener('click', () => {
        if (isClientPageReadOnly('uat')) return;
        document.querySelectorAll('[data-uat-des-status]').forEach(sel => { sel.value = 'Setuju'; });
        document.querySelectorAll('[data-uat-case-status]').forEach(sel => { sel.value = 'PASS'; });
        schedulePageDraftAutosave('uat');
        U.showToast(isEn() ? 'All UAT items marked as Passed.' : 'Semua poin uji coba ditandai Lolos.');
      });
    }

    const glCheckAllBtn = document.getElementById('btn-golive-check-all');
    if (glCheckAllBtn) {
      glCheckAllBtn.addEventListener('click', () => {
        if (isClientPageReadOnly('golive')) return;
        document.querySelectorAll('[data-golive-check]').forEach(chk => { chk.checked = true; });
        schedulePageDraftAutosave('golive');
        U.showToast(isEn() ? 'All launch items checked.' : 'Semua daftar periksa peluncuran dicentang.');
      });
    }

    const bastCheckAllBtn = document.getElementById('btn-bast-check-all');
    if (bastCheckAllBtn) {
      bastCheckAllBtn.addEventListener('click', () => {
        if (isClientPageReadOnly('bast')) return;
        document.querySelectorAll('[data-bast-check]').forEach(chk => { chk.checked = true; });
        schedulePageDraftAutosave('bast');
        U.showToast(isEn() ? 'All handover items checked.' : 'Semua daftar serah terima dicentang.');
      });
    }

    const refreshClientDisplay = () => {
      const clientView = document.getElementById('client-workspace-view');
      if (!clientView || clientView.classList.contains('hidden')) return;
      const d = Api.HubState.portalData;
      if (!d) {
        const cm = readSessionCache('agency_hub_meta_cache_v1_', Api.HubState.accessToken);
        if (cm && cm.client_name) updateClientHeaderPill(formatClientHeaderIdentity(cm) || cm.client_name);
        return;
      }
      updateClientHeaderPill(formatClientHeaderIdentity(d));
      updateDataBrandDiffHint();
      const pEl = document.getElementById('prop-meta-price');
      if (pEl && d.commercial) pEl.textContent = U.formatPriceDisplay(d.commercial.package_price);
      renderClientProposalTerms(d.commercial);
      renderPortalNav();
      renderReviewBanners(d);
      renderClientKickoff(d);
      renderPortalHome(d);
      renderPortalHelp(d);
      renderHolidayBanner(d);
      renderClientDocuments(d);
      renderClientAssetsList();
      renderClientStudioContactBar(d);
      renderClientInvoices(d);
      const curMeta = getOrderedClientStages(d).find(x => x.key === Api.HubState.currentPage);
      if (curMeta && curMeta.isCustom && isCustomInvoiceStage(curMeta)) {
        const invTitleEl = document.getElementById('invoice-page-title');
        const invSubEl = document.getElementById('invoice-page-sub');
        if (invTitleEl) invTitleEl.textContent = getPageLabel(curMeta.key, d);
        if (invSubEl) invSubEl.textContent = curMeta.desc || t('inv.sub', 'Daftar termin pembayaran aktif, rincian rekening tujuan transfer, cetak PDF, dan unggah bukti transfer.');
      }
      updateDataProgress();
      renderClientNextActionBar(d);
    };
    const brandInpEl = document.getElementById('f-brand');
    if (brandInpEl) {
      brandInpEl.addEventListener('input', updateDataBrandDiffHint);
    }

    global.addEventListener('agencyhub:lang-changed', refreshClientDisplay);
    global.addEventListener('agencyhub:currency-changed', refreshClientDisplay);
  }

  global.AgencyHubClient = {
    loadPortal,
    switchPortalPage,
    bindClientPortalEvents,
    renderCrAndDataDynamicLists,
    stopClientAutoSync,
    getVisibleClientMilestones,
    clientActionPages,
    portalLandingPage,
    portalJourneyStages,
    isClientPageStageDone,
    getCustomStageEffectiveStatus,
    getClientBrandDisplayName,
    formatClientHeaderIdentity
  };
})(window);
