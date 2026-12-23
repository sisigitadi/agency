/**
 * 7-tab Developer Workspace for leads, projects, milestones, invoices, reviews, blueprints, and studio settings.
 */

(function (global) {
  const C = global.AgencyHubConfig;
  const U = global.AgencyHubUtils;
  const Api = global.AgencyHubApi;
  const I18n = global.AgencyHubI18n;

  function t(key, fallback, vars) {
    if (vars && typeof vars === 'object') {
      let val = (I18n && typeof I18n.t === 'function') ? I18n.t(key, vars) : key;
      if (val === key) val = fallback || key;
      Object.keys(vars).forEach(k => {
        val = String(val).replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
      return val;
    }
    return (I18n && typeof I18n.t === 'function') ? I18n.t(key, fallback) : (fallback || key);
  }
  function magicCtxIfPageActive(proj, page, extra) {
    if (!proj || !page) return null;
    if (page !== 'kickoff' && proj.active_pages && proj.active_pages[page] === false) return null;
    return Object.assign({ project_id: proj.project_id, page: page }, extra || {});
  }

  function isEn() {
    return I18n && typeof I18n.getLang === 'function' && I18n.getLang() === 'en';
  }

  function tl(value) {
    return (I18n && typeof I18n.trLabel === 'function') ? I18n.trLabel(value) : value;
  }

  const DOC_AUTO_SOURCE_ACTIONS = ['adminSaveProject', 'adminSaveInvoice',
    'adminSaveMilestones', 'adminSaveSettings', 'adminSetPageReview'];
  if (Api && typeof Api.apiCall === 'function' && !Api.__docAutoWrapped) {
    const originalApiCall = Api.apiCall;
    Api.__docAutoWrapped = true;
    Api.apiCall = async function (action, payload, method) {
      const res = await originalApiCall(action, payload, method);
      if (res && res.ok && DOC_AUTO_SOURCE_ACTIONS.indexOf(action) >= 0) {
        const pid = (payload && (payload.projectId || payload.project_id ||
            (payload.invoice && payload.invoice.project_id) ||
            (payload.project && payload.project.project_id))) ||
          (selectedDevProject() && selectedDevProject().project_id) || '';
        if (pid) scheduleDocumentAutoUpdate(pid, action);
      }
      return res;
    };
  }

  const PROTECTED_BLUEPRINTS = [
    'COMPANY_PROFILE',
    'LANDING_PAGE',
    'ECOMMERCE_STORE',
    'SAAS_PORTAL_APP',
    'BOOKING_CLINIC_JASA',
    'PORTFOLIO_CREATIVE',
    'CUSTOM_BLANK'
  ];
  const DRIVE_ID_RE = /^[A-Za-z0-9_-]{8,}$/;
  const DEV_SYNC_INTERVAL_MS = 15000;
  const DEV_SYNC_COOLDOWN_MS = 5000;

  const MILESTONE_PRESETS = {
    invoice: { phase: 'Tahap Tagihan', title: 'Tagihan & Pembayaran (Termin / Pelunasan)', termin_badge: 'Termin 2', stage_type: 'invoice', notes: 'Pembayaran tagihan proyek dan unggah bukti transfer sesuai invoice.' },
    wireframe: { phase: 'Tahap Desain', title: 'Wireframe & Konsep Desain', termin_badge: '', stage_type: 'info', notes: 'Tinjau tata letak, struktur navigasi, dan arahan visual sebelum implementasi penuh.' },
    development: { phase: 'Tahap Teknis', title: 'Pengembangan & Integrasi Fitur', termin_badge: '', stage_type: 'info', notes: 'Pembangunan alur data, integrasi API, dan fitur inti sesuai kesepakatan.' },
    migration: { phase: 'Tahap Konten', title: 'Migrasi Data & Pengisian Konten Awal', termin_badge: '', stage_type: 'info', notes: 'Pemindahan konten katalog, artikel, dan materi awal ke dalam sistem.' },
    training: { phase: 'Tahap Pelatihan', title: 'Sesi Pelatihan Admin Klien', termin_badge: '', stage_type: 'info', notes: 'Pendampingan penggunaan panel admin agar tim Anda siap memperbarui konten mandiri.' },
    maintenance: { phase: 'Tahap Pemeliharaan', title: 'Audit, Dukungan & Pemeliharaan', termin_badge: '', stage_type: 'info', notes: 'Pemeriksaan kecepatan, keamanan HTTPS, pencadangan berkala, dan dukungan pasca rilis.' }
  };

  function inferCustomStageType(st) {
    if (!st || typeof st !== 'object') return 'info';
    const explicit = String(st.stage_type || '').trim().toLowerCase();
    if (explicit === 'invoice' || explicit === 'info') return explicit;
    return /\b(tagihan|invoice|pembayaran|pelunasan|termin|billing|payment)\b/i.test(String(st.title || '')) ? 'invoice' : 'info';
  }
  const DEFAULT_DEV_PHASE_PAGE_KEYS = ['kickoff', 'proposal', 'invoice', 'data', '', 'revisi', 'uat', 'golive', 'bast'];
  const LEGACY_8_DEV_PHASE_KEYS = ['kickoff', 'proposal', 'data', '', 'revisi', 'uat', 'golive', 'bast'];
  let draggedMilestoneIndex = -1;
  let expandedDevMilestoneIdx = -1;
  let draggedBpBlockIndex = -1;
  let editingMarginNoteId = '';
  let editingInviteCode = '';
  let isEditingLeadDetail = false;
  let editingDevAssetId = '';
  let currentInspectAssets = [];
  let editingDevDataBlockKey = '';

  function updateDevEnvLinksBadge() {
    const badgeEl = document.getElementById('ms-links-count');
    if (!badgeEl) return;
    const ids = ['ms-url-design', 'ms-url-staging', 'ms-url-live', 'ms-url-admin'];
    const filled = ids.reduce((cnt, id) => {
      const el = document.getElementById(id);
      return cnt + (el && el.value.trim() ? 1 : 0);
    }, 0);
    badgeEl.textContent = filled + '/4' + (filled > 0 ? (isEn() ? ' filled' : ' terisi') : '');
    badgeEl.className = 'badge ' + (filled > 0 ? 'badge-ok' : 'badge-neutral');
  }

  function buildDevPageItemsFromProject(proj) {
    const p = proj || {};
    const cfg = p.project_config || {};
    const activePages = p.active_pages || {};
    const customList = Array.isArray(cfg.custom_stages) ? cfg.custom_stages : [];
    const customMap = {};
    customList.forEach((st, idx) => {
      if (!st || !st.key) return;
      const key = String(st.key).trim().toLowerCase();
      customMap[key] = {
        key: key,
        isCustom: true,
        title: String(st.title || ('Tahap Tambahan ' + (idx + 1))).trim(),
        desc: String(st.desc || '').trim(),
        stage_type: inferCustomStageType(st),
        invoice_no: String(st.invoice_no || '').trim().toUpperCase(),
        active: st.active !== false,
        done: Boolean(st.done)
      };
    });
    const builtinMap = {};
    C.PAGES.forEach(pg => {
      builtinMap[pg.key] = {
        key: pg.key,
        isCustom: false,
        title: pg.label,
        desc: pg.desc,
        active: Boolean(activePages[pg.key])
      };
    });
    const order = Array.isArray(cfg.page_order) ? cfg.page_order.map(k => String(k || '').trim().toLowerCase()) : [];
    const seen = {};
    const items = [];
    order.forEach(k => {
      if (!k || seen[k]) return;
      if (builtinMap[k]) {
        items.push(builtinMap[k]);
        seen[k] = true;
      } else if (customMap[k]) {
        items.push(customMap[k]);
        seen[k] = true;
      }
    });
    C.PAGES.forEach(pg => {
      if (!seen[pg.key]) {
        items.push(builtinMap[pg.key]);
        seen[pg.key] = true;
      }
    });
    Object.keys(customMap).forEach(k => {
      if (!seen[k]) {
        items.push(customMap[k]);
        seen[k] = true;
      }
    });
    return items;
  }

  function syncDevPageItemsOrderToMilestones(msList) {
    const items = Api.HubState.devPageItems;
    if (!Array.isArray(items) || !items.length || !Array.isArray(msList) || !msList.length) return;
    const msRank = {};
    let rankCounter = 0;
    msList.forEach((ph) => {
      const pk = String((ph && ph.page_key) || '').trim().toLowerCase();
      if (pk && msRank[pk] === undefined) {
        msRank[pk] = rankCounter++;
      }
    });
    if (rankCounter < 2) return;
    const slotIndices = [];
    const matchedItems = [];
    items.forEach((it, idx) => {
      const k = String((it && it.key) || '').trim().toLowerCase();
      if (k && msRank[k] !== undefined) {
        slotIndices.push(idx);
        matchedItems.push({ it: it, rank: msRank[k], origIdx: idx });
      }
    });
    if (matchedItems.length < 2) return;
    matchedItems.sort((a, b) => (a.rank - b.rank) || (a.origIdx - b.origIdx));
    slotIndices.forEach((slotIdx, i) => {
      items[slotIdx] = matchedItems[i].it;
    });
  }

  function computeUnifiedStagePayloadFromState(existingProj) {
    const p = existingProj || {};
    const pageItems = Array.isArray(Api.HubState.devPageItems) && Api.HubState.devPageItems.length
      ? Api.HubState.devPageItems
      : buildDevPageItemsFromProject(p);
    const msList = Array.isArray(Api.HubState.devMilestones) ? Api.HubState.devMilestones : [];

    const activePages = {};
    C.PAGES.forEach(pg => {
      const pi = pageItems.find(x => x.key === pg.key);
      activePages[pg.key] = pi ? Boolean(pi.active) : Boolean(p.active_pages && p.active_pages[pg.key]);
    });

    const itemByKey = {};
    pageItems.forEach(it => {
      if (it && it.key) itemByKey[it.key] = Object.assign({}, it);
    });

    const multiKeyFlags = {};
    msList.forEach(ph => {
      if (!ph) return;
      const pk = String(ph.page_key || '').trim().toLowerCase();
      if (!pk) return;
      const shown = ph.enabled !== false;
      if (pk.startsWith('custom_')) {
        if (!itemByKey[pk]) {
          itemByKey[pk] = {
            key: pk,
            isCustom: true,
            title: ph.title || pk,
            desc: ph.notes || '',
            stage_type: inferCustomStageType(ph),
            invoice_no: String(ph.invoice_no || '').trim().toUpperCase(),
            active: shown,
            done: ph.status === 'DONE'
          };
        } else {
          itemByKey[pk].title = ph.title || itemByKey[pk].title;
          itemByKey[pk].desc = ph.notes !== undefined ? ph.notes : itemByKey[pk].desc;
          itemByKey[pk].stage_type = inferCustomStageType(itemByKey[pk]);
          if (ph.invoice_no) itemByKey[pk].invoice_no = String(ph.invoice_no).trim().toUpperCase();
          itemByKey[pk].active = shown;
          itemByKey[pk].done = ph.status === 'DONE';
        }
      } else if (activePages[pk] !== undefined) {
        if (!multiKeyFlags[pk]) multiKeyFlags[pk] = [];
        multiKeyFlags[pk].push(shown);
      }
    });
    Object.keys(multiKeyFlags).forEach(pk => {
      const anyShown = multiKeyFlags[pk].some(Boolean);
      activePages[pk] = anyShown;
      if (itemByKey[pk]) itemByKey[pk].active = anyShown;
    });

    const seenOrder = {};
    const pageOrder = [];
    msList.forEach(ph => {
      const pk = String((ph && ph.page_key) || '').trim().toLowerCase();
      if (pk && itemByKey[pk] && !seenOrder[pk]) {
        pageOrder.push(pk);
        seenOrder[pk] = true;
      }
    });
    pageItems.forEach(it => {
      if (it && it.key && !seenOrder[it.key]) {
        pageOrder.push(it.key);
        seenOrder[it.key] = true;
      }
    });

    const customStages = [];
    pageOrder.forEach(k => {
      const it = itemByKey[k];
      if (it && it.isCustom) {
        customStages.push({
          key: it.key,
          title: it.title,
          desc: it.desc || '',
          stage_type: inferCustomStageType(it),
          invoice_no: String(it.invoice_no || '').trim().toUpperCase(),
          active: Boolean(it.active),
          done: Boolean(it.done)
        });
      }
    });

    return {
      activePages: activePages,
      customStages: customStages,
      pageOrder: pageOrder,
      dismissedInvoiceStages: Array.isArray(Api.HubState.dismissedInvoiceStages) ? Api.HubState.dismissedInvoiceStages.slice() : []
    };
  }

  const CUSTOM_DATA_BLOCK_PRESETS = {
    social_links: {
      title: 'Tautan Media Sosial & WhatsApp Admin',
      desc: 'Sertakan tautan Instagram, TikTok, Facebook, YouTube, atau nomor WhatsApp tambahan yang ingin ditampilkan di website.'
    },
    third_party_access: {
      title: 'Kredensial & Integrasi Pihak Ketiga',
      desc: 'Cantumkan ID akun payment gateway, ongkir, atau layanan pihak ketiga yang perlu dihubungkan (tanpa password terbuka).'
    },
    testimonials: {
      title: 'Daftar Testimoni & Logo Klien',
      desc: 'Kirimkan kutipan ulasan pelanggan, nama/jabatan pemberi testimoni, dan daftar nama mitra untuk ditampilkan.'
    },
    design_ref: {
      title: 'Referensi Desain & Moodboard Warna',
      desc: 'Tuliskan daftar website referensi beserta alasan bagian yang disukai (warna, animasi, atau tata letak).'
    }
  };
  let draggedDataBlockIndex = -1;
  let draggedScopeFieldId = '';

  function buildDevDataBlocksFromProject(proj) {
    const p = proj || {};
    const cfg = p.project_config || {};
    const activeSet = new Set(Array.isArray(cfg.data_blocks) && cfg.data_blocks.length ? cfg.data_blocks : ['brand_identity', 'visual_assets']);
    const customList = Array.isArray(cfg.custom_data_blocks) ? cfg.custom_data_blocks : [];
    const customMap = {};
    customList.forEach((blk, idx) => {
      if (!blk) return;
      const key = String(blk.key || blk.id || ('custom_db_' + (idx + 1))).trim().toLowerCase();
      if (!key) return;
      customMap[key] = {
        key: key,
        isCustom: true,
        title: String(blk.title || ('Bagian Tambahan ' + (idx + 1))).trim(),
        desc: String(blk.desc || '').trim(),
        active: blk.active !== undefined ? Boolean(blk.active) : activeSet.has(key)
      };
    });
    const builtinMap = {};
    C.DATA_BLOCK_CATALOG.forEach(b => {
      builtinMap[b.id] = {
        key: b.id,
        isCustom: false,
        title: b.title,
        desc: b.desc || '',
        active: activeSet.has(b.id)
      };
    });
    const order = Array.isArray(cfg.data_block_order) ? cfg.data_block_order.map(k => String(k || '').trim().toLowerCase()) : [];
    const seen = {};
    const items = [];
    order.forEach(k => {
      if (!k || seen[k]) return;
      if (builtinMap[k]) { items.push(builtinMap[k]); seen[k] = true; }
      else if (customMap[k]) { items.push(customMap[k]); seen[k] = true; }
    });
    C.DATA_BLOCK_CATALOG.forEach(b => {
      if (!seen[b.id]) { items.push(builtinMap[b.id]); seen[b.id] = true; }
    });
    Object.keys(customMap).forEach(k => {
      if (!seen[k]) { items.push(customMap[k]); seen[k] = true; }
    });
    return items;
  }

  function renderDevDataBlocks() {
    const wrap = document.getElementById('adm-cfg-data-blocks');
    if (!wrap) return;
    const items = Array.isArray(Api.HubState.devDataBlocks) ? Api.HubState.devDataBlocks : [];
    wrap.innerHTML = items.map((item, idx) => {
      const isEditing = Boolean(item.isCustom && editingDevDataBlockKey === item.key);
      const editHtml = isEditing
        ? '<div class="inline-edit-panel">' +
            '<div class="grid-2" style="margin-bottom:8px;">' +
              '<div class="field"><label for="adm-db-edit-title-' + U.escapeHtml(item.key) + '">' + U.escapeHtml(isEn() ? 'Section Title' : 'Judul Bagian Data') + '</label><input type="text" id="adm-db-edit-title-' + U.escapeHtml(item.key) + '" value="' + U.escapeHtml(U.stripOrderPrefix(item.title)) + '" maxlength="80"></div>' +
              '<div class="field"><label for="adm-db-edit-desc-' + U.escapeHtml(item.key) + '">' + U.escapeHtml(isEn() ? 'Client Guidance (Optional)' : 'Petunjuk Pengisian (Opsional)') + '</label><input type="text" id="adm-db-edit-desc-' + U.escapeHtml(item.key) + '" value="' + U.escapeHtml(item.desc || '') + '" maxlength="200"></div>' +
            '</div>' +
            '<div class="actions-row">' +
              '<button type="button" class="btn btn-sm btn-primary" data-adm-db-save="' + U.escapeHtml(item.key) + '">' + U.escapeHtml(t('common.save_changes', 'Simpan Perubahan')) + '</button>' +
              '<button type="button" class="btn btn-sm" data-adm-db-cancel="' + U.escapeHtml(item.key) + '">' + U.escapeHtml(t('common.cancel', 'Batal')) + '</button>' +
            '</div>' +
          '</div>'
        : '';
      return '<div class="switch-row stage-sortable" style="flex-wrap:wrap;" draggable="true" data-db-idx="' + idx + '" data-db-key="' + U.escapeHtml(item.key) + '">' +
        '<div style="display:flex; align-items:flex-start; gap:10px; flex:1 1 220px; min-width:0;">' +
          '<div class="stage-lead-controls">' +
            '<span class="stage-drag-handle" title="Seret untuk memindahkan urutan" aria-label="Seret untuk memindahkan urutan">&#x22EE;&#x22EE;</span>' +
            '<span class="stage-order-num">#' + (idx + 1) + '</span>' +
          '</div>' +
          '<div style="min-width:0;">' +
            '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
              '<strong>' + U.escapeHtml((idx + 1) + '. ' + U.stripOrderPrefix(item.title)) + '</strong>' +
              (item.isCustom ? '<span class="badge badge-neutral">' + U.escapeHtml(isEn() ? 'Custom' : 'Tambahan') + '</span>' : '') +
            '</div>' +
            (item.desc ? '<div class="hint">' + U.escapeHtml(item.desc) + '</div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="actions-row">' +
          '<div class="stage-move-group" role="group" aria-label="Geser urutan bagian data">' +
            '<button type="button" class="btn btn-sm stage-move-btn" data-db-move="-1" data-db-idx="' + idx + '" title="Geser naik" aria-label="Geser naik"' + (idx === 0 ? ' disabled' : '') + '>&#x2191;</button>' +
            '<button type="button" class="btn btn-sm stage-move-btn" data-db-move="1" data-db-idx="' + idx + '" title="Geser turun" aria-label="Geser turun"' + (idx === items.length - 1 ? ' disabled' : '') + '>&#x2193;</button>' +
          '</div>' +
          '<label class="check-label" for="adm-blk-' + U.escapeHtml(item.key) + '" style="min-width:118px;">' +
            '<input type="checkbox" id="adm-blk-' + U.escapeHtml(item.key) + '" data-adm-cfg-block="' + U.escapeHtml(item.key) + '"' + (item.active ? ' checked' : '') + '>' +
            '<span data-adm-db-label="' + U.escapeHtml(item.key) + '">' + (item.active ? 'Aktif' : 'Nonaktif') + '</span>' +
          '</label>' +
          (item.isCustom
            ? '<button type="button" class="btn btn-sm" data-adm-db-edit="' + U.escapeHtml(item.key) + '">' + U.escapeHtml(t('common.edit', 'Edit')) + '</button>' +
              '<button type="button" class="btn btn-sm btn-danger" data-adm-db-delete="' + U.escapeHtml(item.key) + '">' + U.escapeHtml(isEn() ? 'Remove' : 'Hapus') + '</button>'
            : '') +
        '</div>' +
        editHtml +
      '</div>';
    }).join('');
  }

  function moveDevDataBlock(fromIdx, toIdx) {
    const items = Api.HubState.devDataBlocks;
    if (!Array.isArray(items)) return;
    if (fromIdx < 0 || fromIdx >= items.length || toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
    const moved = items.splice(fromIdx, 1)[0];
    items.splice(toIdx, 0, moved);
    renderDevDataBlocks();
  }

  function refreshScopeFieldNumbers() {
    const grid = document.getElementById('adm-scope-fields-grid');
    if (!grid) return;
    const cards = Array.from(grid.querySelectorAll('.scope-field-card'));
    cards.forEach((card, idx) => {
      const numEl = card.querySelector('.stage-order-num');
      if (numEl) numEl.textContent = '#' + (idx + 1);
      const upBtn = card.querySelector('[data-scope-move="-1"]');
      const dnBtn = card.querySelector('[data-scope-move="1"]');
      if (upBtn) upBtn.disabled = idx === 0;
      if (dnBtn) dnBtn.disabled = idx === cards.length - 1;
    });
  }

  function applyScopeFieldOrder(orderArr) {
    const grid = document.getElementById('adm-scope-fields-grid');
    if (!grid) return;
    const cards = Array.from(grid.querySelectorAll('.scope-field-card'));
    const byId = {};
    cards.forEach(c => {
      const id = c.getAttribute('data-scope-field-id');
      if (id) byId[id] = c;
    });
    const order = Array.isArray(orderArr) ? orderArr : [];
    const seen = {};
    order.forEach(id => {
      if (byId[id] && !seen[id]) {
        grid.appendChild(byId[id]);
        seen[id] = true;
      }
    });
    cards.forEach(c => {
      const id = c.getAttribute('data-scope-field-id');
      if (id && !seen[id]) grid.appendChild(c);
    });
    refreshScopeFieldNumbers();
  }

  function moveScopeFieldCard(fieldId, targetIndexOrDelta, isAbsoluteIndex) {
    const grid = document.getElementById('adm-scope-fields-grid');
    if (!grid) return;
    const cards = Array.from(grid.querySelectorAll('.scope-field-card'));
    const fromIdx = cards.findIndex(c => c.getAttribute('data-scope-field-id') === fieldId);
    if (fromIdx === -1) return;
    const toIdx = isAbsoluteIndex ? targetIndexOrDelta : (fromIdx + targetIndexOrDelta);
    if (toIdx < 0 || toIdx >= cards.length || toIdx === fromIdx) return;
    const moved = cards.splice(fromIdx, 1)[0];
    cards.splice(toIdx, 0, moved);
    cards.forEach(c => grid.appendChild(c));
    refreshScopeFieldNumbers();
  }

  let devSyncTimer = null;
  let devSyncInFlight = false;
  let lastDevSyncCheckAt = 0;
  let devSyncListenersBound = false;
  let devExplicitProjectId = '';
  let devMilestonesDirtyPid = '';
  let pendingInvoiceTermCode = '';
  let isDevInvoiceBuilderOpen = false;

  function isDevProjectProposalLocked(proj, ov) {
    if (!proj || typeof proj !== 'object') return false;
    const rev = (proj.review_status && proj.review_status.proposal) || {};
    const revStatus = String(rev.status || '').trim().toUpperCase();
    if (revStatus === 'APPROVED') return true;
    if (revStatus === 'REVISION_NEEDED') return false;
    if (proj.proposal_finalized === true) return true;
    const subs = (ov && Array.isArray(ov.submissions)) ? ov.submissions : [];
    const propSub = subs.find(s => s && s.project_id === proj.project_id && s.page_key === 'proposal' && String(s.mode || '').toUpperCase() === 'SUBMIT');
    if (propSub && String(propSub.review_status || '').trim().toUpperCase() !== 'REVISION_NEEDED') {
      return true;
    }
    return false;
  }

  function applyDevProposalLockState(proj, ov) {
    const locked = Boolean(proj && isDevProjectProposalLocked(proj, ov));
    const banner = document.getElementById('adm-proposal-lock-banner');
    if (banner) {
      if (locked) {
        banner.classList.remove('hidden');
        banner.textContent = isEn()
          ? 'This project Proposal & SOW has been approved and submitted final by the client. Commercial offer details and proposal scope fields are locked and cannot be re-entered unless reopened as Revision Needed in Tab 5.'
          : 'Proposal & Kesepakatan Kerja proyek ini sudah disetujui dan dikirim final oleh klien. Nilai paket, ketentuan proposal, dan rincian ruang lingkup proposal terkunci agar tidak dapat diisi atau diubah kembali (ubah ke Perlu Revisi di Tab 5 jika perlu membuka ulang).';
      } else {
        banner.classList.add('hidden');
        banner.textContent = '';
      }
    }
    [
      'adm-sow-number',
      'adm-package-price',
      'adm-dp-percent',
      'adm-timeline',
      'adm-dev-name',
      'adm-dev-contact',
      'adm-payment-terms',
      'adm-cfg-in-scope',
      'adm-cfg-out-scope',
      'adm-cfg-deliverables',
      'adm-proj-bp',
      'btn-apply-bp-to-project'
    ].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = locked;
    });
    ['adm-cfg-in-scope', 'adm-cfg-out-scope', 'adm-cfg-deliverables'].forEach(taId => {
      const btn = document.querySelector('[data-scope-append="' + taId + '"]');
      if (btn) btn.disabled = locked;
    });
  }
  const DEV_SESSION_PINS_KEY = 'agency_hub_dev_pins_v1';
  function loadSessionPins() {
    try {
      const raw = sessionStorage.getItem(DEV_SESSION_PINS_KEY);
      return raw ? (JSON.parse(raw) || {}) : {};
    } catch (e) { return {}; }
  }
  const sessionPlainPins = loadSessionPins();
  function setSessionPin(pid, pin) {
    if (!pid || !pin) return;
    sessionPlainPins[pid] = String(pin);
    try { sessionStorage.setItem(DEV_SESSION_PINS_KEY, JSON.stringify(sessionPlainPins)); } catch (e) {}
  }
  const DEV_SESSION_MAGIC_KEY = 'agency_hub_dev_magic_v1';
  function loadSessionMagicLinks() {
    try {
      const raw = sessionStorage.getItem(DEV_SESSION_MAGIC_KEY);
      return raw ? (JSON.parse(raw) || {}) : {};
    } catch (e) { return {}; }
  }
  const sessionMagicLinks = loadSessionMagicLinks();
  function setSessionMagicLink(pid, entry) {
    if (!pid || !entry || !entry.url) return;
    sessionMagicLinks[pid] = entry;
    try { sessionStorage.setItem(DEV_SESSION_MAGIC_KEY, JSON.stringify(sessionMagicLinks)); } catch (e) {}
  }
  function clearSessionMagicLink(pid) {
    if (pid) delete sessionMagicLinks[pid];
    else Object.keys(sessionMagicLinks).forEach(k => { delete sessionMagicLinks[k]; });
    try {
      if (pid) sessionStorage.setItem(DEV_SESSION_MAGIC_KEY, JSON.stringify(sessionMagicLinks));
      else sessionStorage.removeItem(DEV_SESSION_MAGIC_KEY);
    } catch (e) {}
  }
  const DEV_MAGIC_WA_MODE_KEY = 'agency_hub_magic_wa_mode_v1';
  function loadMagicWaModes() {
    try {
      const raw = localStorage.getItem(DEV_MAGIC_WA_MODE_KEY);
      return raw ? (JSON.parse(raw) || {}) : {};
    } catch (e) { return {}; }
  }
  const magicWaModes = loadMagicWaModes();
  function magicWaMode(pid) {
    return magicWaModes[pid] === 'manual' ? 'manual' : 'auto';
  }
  function setMagicWaMode(pid, mode) {
    if (!pid) return;
    if (mode === 'manual') magicWaModes[pid] = 'manual';
    else delete magicWaModes[pid];
    try { localStorage.setItem(DEV_MAGIC_WA_MODE_KEY, JSON.stringify(magicWaModes)); } catch (e) {}
  }
  // Durasi link pilihan pengembang per proyek: dipakai link manual
  // DAN link otomatis tombol WhatsApp, supaya pilihan 1 hari tidak
  // diam-diam kembali ke bawaan 2 hari saat Kirim WA diklik.
  const DEV_MAGIC_VALIDITY_KEY = 'agency_hub_magic_validity_v1';
  function loadMagicValidities() {
    try {
      const raw = localStorage.getItem(DEV_MAGIC_VALIDITY_KEY);
      return raw ? (JSON.parse(raw) || {}) : {};
    } catch (e) { return {}; }
  }
  const magicValidities = loadMagicValidities();
  function magicValidityHours(pid) {
    const stored = Number(magicValidities[pid]);
    if (Number.isFinite(stored) && stored >= 1 && stored <= 720) return Math.round(stored);
    const el = document.getElementById('adm-magic-validity');
    const selected = (document.getElementById('adm-project-select') || {}).value || '';
    if (el && selected === pid && Number(el.value) >= 1) return Number(el.value);
    const days = U.clientNumbers((Api.HubState.adminOverview || {}).settings || {}).magic_link_validity_days;
    return days * 24;
  }
  function setMagicValidity(pid, hours) {
    if (!pid) return;
    const n = Math.round(Number(hours));
    if (!Number.isFinite(n) || n < 1 || n > 720) return;
    magicValidities[pid] = n;
    try { localStorage.setItem(DEV_MAGIC_VALIDITY_KEY, JSON.stringify(magicValidities)); } catch (e) {}
  }
  function clearSessionPin(pid) {
    if (pid) delete sessionPlainPins[pid];
    else Object.keys(sessionPlainPins).forEach(k => { delete sessionPlainPins[k]; });
    try {
      if (pid) sessionStorage.setItem(DEV_SESSION_PINS_KEY, JSON.stringify(sessionPlainPins));
      else sessionStorage.removeItem(DEV_SESSION_PINS_KEY);
    } catch (e) {}
  }
  function clearAllDevSessionSecrets() {
    clearSessionPin();
    clearSessionMagicLink();
    ['adm-generated-pin-display', 'adm-magic-link-display', 'adm-access-one-liner'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
  }

  function buildModeShareUrl(modePath, fallbackParams) {
    try {
      if (window.location && /^https?:$/i.test(window.location.protocol)) {
        const baseDir = window.location.pathname.endsWith('/')
          ? window.location.pathname
          : window.location.pathname.replace(/[^/]*$/, '');
        return window.location.origin + baseDir + modePath;
      }
    } catch (e) {}
    return buildUrl(fallbackParams || {});
  }

  function buildUrl(paramsObj) {
    const base = window.location.origin + window.location.pathname;
    const parts = [];
    Object.keys(paramsObj || {}).forEach(k => {
      const v = paramsObj[k];
      if (v === undefined || v === '') return;
      if (v === true) parts.push(encodeURIComponent(k));
      else parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    });
    return parts.length ? (base + '?' + parts.join('&')) : base;
  }

  function buildClientPortalUrl(proj, pageKey, extraParams) {
    const base = window.location.origin + window.location.pathname;
    const slug = (Api.slugifyClientBrand && proj && proj.client_name) ? Api.slugifyClientBrand(proj.client_name) : '';
    const parts = [];
    if (slug) parts.push(encodeURIComponent(slug));
    else if (proj && proj.access_token) parts.push('p=' + encodeURIComponent(proj.access_token));
    else return '';
    if (pageKey) parts.push('page=' + encodeURIComponent(pageKey));
    if (extraParams) {
      Object.keys(extraParams).forEach(k => {
        if (extraParams[k] !== undefined && extraParams[k] !== '') {
          parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(extraParams[k]));
        }
      });
    }
    return base + '?' + parts.join('&');
  }

  function buildPrivateDriveUrl(driveFileId) {
    const fid = String(driveFileId || '').trim();
    if (!DRIVE_ID_RE.test(fid)) return '';
    return U.sanitizeHttpUrl('https://drive.google.com/file/d/' + encodeURIComponent(fid) + '/view', false);
  }

  function formatLockoutText(retrySec, baseMsg) {
    const sec = Math.max(1, Number(retrySec) || 0);
    if (!sec) return baseMsg || 'Akses dikunci sementara.';
    const mins = Math.ceil(sec / 60);
    return (baseMsg || 'Terlalu banyak percobaan gagal.') + ' Coba lagi dalam ' + mins + ' menit (' + sec + ' detik).';
  }

  function showAuthModalMode(isConfigured) {
    const titleEl = document.getElementById('dev-login-title');
    const subEl = document.getElementById('dev-login-subtitle');
    const setupPanel = document.getElementById('dev-setup-panel');
    const signinPanel = document.getElementById('dev-signin-panel');

    if (setupPanel) U.clearFieldErrors(setupPanel);
    if (signinPanel) U.clearFieldErrors(signinPanel);
    U.clearFormErrorSummary('admin-setup-err');
    U.clearFormErrorSummary('admin-login-err');

    if (isConfigured) {
      if (titleEl) titleEl.textContent = 'Masuk Workspace Pengembang';
      if (subEl) subEl.textContent = 'Kelola Inbox Permintaan, Undangan, Proyek, Blueprint, dan Tagihan Invoice.';
      if (setupPanel) setupPanel.classList.add('hidden');
      if (signinPanel) signinPanel.classList.remove('hidden');
      setTimeout(() => {
        const inp = document.getElementById('admin-pin-input');
        if (inp) inp.focus();
      }, 30);
    } else {
      if (titleEl) titleEl.textContent = 'Atur Password Pengembang';
      if (subEl) subEl.textContent = 'Langkah awal sebelum menggunakan Workspace Pengembang.';
      if (setupPanel) setupPanel.classList.remove('hidden');
      if (signinPanel) signinPanel.classList.add('hidden');
      setTimeout(() => {
        const inp = document.getElementById('setup-agency-name') || document.getElementById('setup-password');
        if (inp) inp.focus();
      }, 30);
    }
  }

  async function openDevLoginModal(skipTokenCheck) {
    if (U && typeof U.updateModeOgMeta === 'function') U.updateModeOgMeta('dev');
    const existingToken = !skipTokenCheck && Api.getAdminToken();
    if (existingToken) {
      enterDeveloperWorkspace();
      const ok = await loadAdminOverview();
      if (ok) return;
      if (!Api.getAdminToken()) return;
    }

    ['admin-pin-input', 'setup-password', 'setup-password-confirm'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });

    showAuthModalMode(true);
    if (global.AgencyHubApp && typeof global.AgencyHubApp.refreshDevPwaInstallUi === 'function') {
      global.AgencyHubApp.refreshDevPwaInstallUi();
    }
    U.openModalAccessible('dev-login-modal', 'admin-pin-input');

    try {
      const status = await Api.apiCall('getAuthStatus', {}, 'POST');
      if (status && status.ok) {
        if (status.agency_name) {
          Api.HubState.agencyName = status.agency_name;
          Api.HubState.agencyTagline = status.agency_tagline || Api.HubState.agencyTagline;
          U.applyStudioBranding(status.agency_name, status.agency_tagline);
        }
        showAuthModalMode(Boolean(status.admin_configured));
      }
    } catch (err) {
      U.renderFormErrorSummary('admin-login-err', 'Gagal memeriksa status server: ' + err.message);
    }
  }

  function handleAdminAuthExpired(msg) {
    stopDevAutoSync();
    Api.setAdminToken('');
    Api.HubState.isDeveloperMode = false;
    Api.HubState.isPreviewingClient = false;
    Api.HubState.adminOverview = null;
    Api.HubState.adminSyncVersion = '';
    clearAllDevSessionSecrets();
    document.getElementById('developer-workspace-view').classList.add('hidden');
    document.getElementById('dev-preview-return-bar').classList.add('hidden');
    U.showToast(msg || 'Sesi pengembang telah berakhir. Silakan masuk kembali.');
    openDevLoginModal(true);
  }

  function checkAuthExpiredResponse(res) {
    if (res && res.authExpired) {
      handleAdminAuthExpired(res.error);
      return true;
    }
    return false;
  }

  function snapshotDevQueues(ov) {
    const data = ov || {};
    const sharedClient = new Map();
    (data.projects || []).forEach(proj => {
      const items = (proj.project_config && Array.isArray(proj.project_config.shared_deliverables))
        ? proj.project_config.shared_deliverables : [];
      items.filter(it => it && it.added_by === 'client')
        .forEach(it => sharedClient.set(proj.project_id + ':' + it.id, it.name));
    });
    return {
      leadIds: new Set((data.leads || []).filter(l => l.status === 'NEW').map(l => l.request_id)),
      invNos: new Set((data.invoices || []).filter(i => i.status === 'VERIFYING').map(i => i.invoice_no)),
      subIds: new Set((data.submissions || []).filter(s => s.mode === 'SUBMIT' && s.review_status === 'PENDING_REVIEW').map(s => s.submission_id)),
      sharedClient
    };
  }

  function notifyNewQueueItems(prevSnap, nextOv) {
    if (!prevSnap || !nextOv) return;
    const newLeads = (nextOv.leads || []).filter(l => l.status === 'NEW' && !prevSnap.leadIds.has(l.request_id)).length;
    const newInvs = (nextOv.invoices || []).filter(i => i.status === 'VERIFYING' && !prevSnap.invNos.has(i.invoice_no)).length;
    const newSubs = (nextOv.submissions || []).filter(s => s.mode === 'SUBMIT' && s.review_status === 'PENDING_REVIEW' && !prevSnap.subIds.has(s.submission_id)).length;
    const parts = [];
    if (newLeads > 0) parts.push(newLeads + ' permintaan baru');
    if (newInvs > 0) parts.push(newInvs + ' bukti bayar menunggu verifikasi');
    if (newSubs > 0) parts.push(newSubs + ' kiriman dokumen baru');
    if (parts.length) {
      U.showToast('Pembaruan masuk: ' + parts.join(', ') + '.');
    }
    // Item daftar bersama baru dari klien: sebut namanya agar langsung jelas.
    if (prevSnap.sharedClient) {
      const fresh = [];
      (nextOv.projects || []).forEach(proj => {
        const items = (proj.project_config && Array.isArray(proj.project_config.shared_deliverables))
          ? proj.project_config.shared_deliverables : [];
        items.filter(it => it && it.added_by === 'client' && !prevSnap.sharedClient.has(proj.project_id + ':' + it.id))
          .forEach(it => fresh.push('"' + it.name + '" (' + proj.project_id + ')'));
      });
      if (fresh.length) {
        U.showToast((isEn() ? 'Client added deliverable(s) not written in the form yet: ' : 'Klien menambahkan hasil pekerjaan yang belum tertulis di form: ') + fresh.join(', ') + '.');
      }
    }
  }

  async function checkDevSyncStatus(opts) {
    const o = opts || {};
    if (!Api.HubState.isDeveloperMode || Api.HubState.isPreviewingClient) return;
    if (document.visibilityState && document.visibilityState !== 'visible') return;
    const token = Api.getAdminToken();
    if (!token) return;
    if (devSyncInFlight) return;
    const minGap = o.minCooldownMs !== undefined ? o.minCooldownMs : DEV_SYNC_COOLDOWN_MS;
    if (!o.ignoreCooldown && (Date.now() - lastDevSyncCheckAt) < minGap) return;

    devSyncInFlight = true;
    lastDevSyncCheckAt = Date.now();
    try {
      const res = await Api.apiCall('adminGetSyncStatus', { adminToken: token }, 'POST');
      if (checkAuthExpiredResponse(res)) return;
      if (!res || !res.ok || !res.sync_version) return;
      if (Api.HubState.adminSyncVersion && res.sync_version === Api.HubState.adminSyncVersion) return;

      const prevSnap = snapshotDevQueues(Api.HubState.adminOverview);
      const updated = await loadAdminOverview({ preserveForms: true, silent: true });
      if (updated) {
        notifyNewQueueItems(prevSnap, Api.HubState.adminOverview);
      }
    } catch (e) {
      // Abaikan gangguan jaringan sementara saat sinkronisasi latar belakang
    } finally {
      devSyncInFlight = false;
    }
  }

  function bindDevSyncListeners() {
    if (devSyncListenersBound) return;
    devSyncListenersBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkDevSyncStatus({ minCooldownMs: DEV_SYNC_COOLDOWN_MS });
      }
    });
    global.addEventListener('focus', () => {
      checkDevSyncStatus({ minCooldownMs: DEV_SYNC_COOLDOWN_MS });
    });
    global.addEventListener('agencyhub:mock-storage-sync', () => {
      checkDevSyncStatus({ minCooldownMs: 300 });
    });
  }

  function startDevAutoSync() {
    bindDevSyncListeners();
    stopDevAutoSync();
    devSyncTimer = setInterval(() => {
      checkDevSyncStatus({ ignoreCooldown: true });
    }, DEV_SYNC_INTERVAL_MS);
  }

  function stopDevAutoSync() {
    if (devSyncTimer) {
      clearInterval(devSyncTimer);
      devSyncTimer = null;
    }
  }

  function enterDeveloperWorkspace() {
    Api.HubState.isDeveloperMode = true;
    Api.HubState.isPreviewingClient = false;
    U.closeModalAccessible('dev-login-modal');
    document.getElementById('intake-request-view').classList.add('hidden');
    document.getElementById('client-workspace-view').classList.add('hidden');
    document.getElementById('dev-preview-return-bar').classList.add('hidden');
    document.getElementById('developer-workspace-view').classList.remove('hidden');
    if (U && typeof U.updateModeOgMeta === 'function') U.updateModeOgMeta('dev');
    if (global.AgencyHubApp && typeof global.AgencyHubApp.refreshDevPwaInstallUi === 'function') {
      global.AgencyHubApp.refreshDevPwaInstallUi();
    }
    U.setSyncBadge(Api.HubState.isLiveApi ? 'sync.connected' : 'sync.local', Api.HubState.isLiveApi ? 'sync-live' : 'sync-local');
    try {
      const qs = new URLSearchParams(global.location ? global.location.search : '');
      const deepProject = String(qs.get('project') || '').trim().toUpperCase();
      if (deepProject) devExplicitProjectId = deepProject;
      if (String(qs.get('tab') || '').toLowerCase() === 'kerja') {
        Api.HubState.activeDevTab = 'dev-kerja';
      }
    } catch (e) { }
    switchDevTab(Api.HubState.activeDevTab || 'dev-kerja');
    startDevAutoSync();
  }

  async function exitDeveloperWorkspace() {
    stopDevAutoSync();
    const token = Api.getAdminToken();
    if (token) {
      try {
        await Api.apiCall('adminLogout', { adminToken: token }, 'POST');
      } catch (e) { }
    }
    Api.setAdminToken('');
    Api.HubState.isDeveloperMode = false;
    Api.HubState.isPreviewingClient = false;
    Api.HubState.adminOverview = null;
    Api.HubState.adminSyncVersion = '';
    Api.HubState.passcode = '';
    devExplicitProjectId = '';
    clearAllDevSessionSecrets();
    const devPill = document.getElementById('dev-hdr-project-pill');
    if (devPill) {
      devPill.textContent = '';
      devPill.classList.add('hidden');
    }
    document.getElementById('developer-workspace-view').classList.add('hidden');
    document.getElementById('dev-preview-return-bar').classList.add('hidden');
    if (global.AgencyHubApp && typeof global.AgencyHubApp.routeApp === 'function') {
      global.AgencyHubApp.routeApp(true);
    } else {
      global.AgencyHubIntake.loadIntakeView('');
    }
  }

  async function previewAsClient() {
    const selPid = document.getElementById('adm-project-select').value || Api.HubState.projectId;
    if (!selPid) {
      U.showToast('Pilih atau buat proyek terlebih dahulu sebelum pratinjau.');
      return;
    }
    const btn = document.getElementById('btn-dev-preview-client');
    await U.withButtonLock(btn, 'Memuat...', async () => {
      try {
        if (devMilestonesDirtyPid === selPid) {
          const ovCur = Api.HubState.adminOverview || {};
          const existingCur = (ovCur.projects || []).find(p => p.project_id === selPid) || {};
          const unifiedCur = computeUnifiedStagePayloadFromState(existingCur);
          const urlD = document.getElementById('ms-url-design');
          const urlS = document.getElementById('ms-url-staging');
          const urlL = document.getElementById('ms-url-live');
          const urlA = document.getElementById('ms-url-admin');
          const savePre = await Api.apiCall('adminSaveMilestones', {
            adminToken: Api.getAdminToken(),
            projectId: selPid,
            page_order: unifiedCur.pageOrder,
            active_pages: unifiedCur.activePages,
            custom_stages: unifiedCur.customStages,
            dismissed_invoice_stages: unifiedCur.dismissedInvoiceStages,
            milestones: {
              urls: {
                design: urlD ? urlD.value.trim() : '',
                staging: urlS ? urlS.value.trim() : '',
                live: urlL ? urlL.value.trim() : '',
                admin: urlA ? urlA.value.trim() : ''
              },
              phases: Api.HubState.devMilestones
            }
          }, 'POST');
          if (checkAuthExpiredResponse(savePre)) return;
          if (savePre && savePre.ok) devMilestonesDirtyPid = '';
        }
        const res = await Api.apiCall('adminPreviewPortal', {
          adminToken: Api.getAdminToken(),
          projectId: selPid
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) ? res.error : 'Gagal memuat pratinjau portal klien.');
          return;
        }
        stopDevAutoSync();
        Api.HubState.projectId = res.project_id || selPid;
        Api.HubState.requestedPage = '';
        Api.HubState.isPreviewingClient = true;
        document.getElementById('dev-preview-pid').textContent = Api.HubState.projectId;
        document.getElementById('developer-workspace-view').classList.add('hidden');
        document.getElementById('intake-request-view').classList.add('hidden');
        document.getElementById('client-workspace-view').classList.remove('hidden');
        document.getElementById('dev-preview-return-bar').classList.remove('hidden');
        global.AgencyHubClient.loadPortal({ previewData: res, pageKey: '' });
      } catch (err) {
        U.showToast('Kendala koneksi saat pratinjau: ' + err.message);
      }
    });
  }

  async function returnToDeveloperWorkspace() {
    Api.HubState.isPreviewingClient = false;
    document.getElementById('dev-preview-return-bar').classList.add('hidden');
    document.getElementById('client-workspace-view').classList.add('hidden');
    document.getElementById('developer-workspace-view').classList.remove('hidden');
    await loadAdminOverview({ preserveForms: true });
    startDevAutoSync();
  }

  function setOldDevTabsVisible(visible) {
    document.querySelectorAll('[data-dev-tab]').forEach(btn => {
      if (btn.getAttribute('data-dev-tab') !== 'dev-kerja') btn.classList.toggle('hidden', !visible);
    });
    const mobileSel = document.getElementById('dev-mobile-nav-select');
    if (mobileSel) Array.from(mobileSel.options).forEach(opt => { if (opt.value !== 'dev-kerja') opt.hidden = !visible; });
  }

  function switchDevTab(tabKey) {
    Api.HubState.activeDevTab = tabKey;
    if (tabKey !== 'dev-kerja') kerjaLastOldTab = tabKey;
    else {
      try { localStorage.setItem(KERJA_VIEW_KEY, 'kerja'); } catch (e) {}
    }
    document.querySelectorAll('[data-dev-tab]').forEach(btn => {
      const active = btn.getAttribute('data-dev-tab') === tabKey;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.setAttribute('tabindex', active ? '0' : '-1');
    });
    const mobileSel = document.getElementById('dev-mobile-nav-select');
    if (mobileSel && mobileSel.value !== tabKey) mobileSel.value = tabKey;
    document.querySelectorAll('.dev-tab-panel').forEach(panel => {
      panel.classList.toggle('hidden', panel.id !== 'dev-panel-' + tabKey.replace('dev-', ''));
    });
    setOldDevTabsVisible(kerjaPanicActive);
    if (tabKey === 'dev-kerja') renderDevKerja();
  }

  function setDevLoadingState(isLoading) {
    const skel = document.getElementById('dev-loading-skeleton');
    const errBox = document.getElementById('dev-error-banner');
    if (skel) skel.classList.toggle('hidden', !isLoading);
    if (isLoading && errBox) errBox.classList.add('hidden');
  }

  async function loadAdminOverview(opts) {
    const o = opts || {};
    const silent = Boolean(o.silent);
    const token = Api.getAdminToken();
    if (!token) {
      if (!silent) handleAdminAuthExpired('Silakan masuk terlebih dahulu.');
      return false;
    }

    const showSkeleton = !silent && !Api.HubState.adminOverview && Api.HubState.isDeveloperMode;
    if (showSkeleton) setDevLoadingState(true);
    if (!silent && Api.HubState.isDeveloperMode) U.setSyncBadge('sync.loading', 'sync-saving');

    try {
      let res;
      try {
        res = await Api.apiCall('adminGetOverview', { adminToken: token }, 'POST');
      } catch (firstErr) {
        if (silent || !/terlalu lama|batas waktu/i.test(String(firstErr && firstErr.message || ''))) throw firstErr;
        U.showToast(isEn() ? 'Server is waking up, retrying...' : 'Server sedang bangun, mencoba lagi...');
        res = await Api.apiCall('adminGetOverview', { adminToken: token }, 'POST');
      }
      if (!silent) setDevLoadingState(false);

      if (checkAuthExpiredResponse(res)) return false;
      if (!res || !res.ok) {
        if (silent) return false;
        if (Api.HubState.isDeveloperMode) U.setSyncBadge('sync.error', 'sync-err');
        const msg = (res && res.error) ? res.error : 'Gagal memuat data workspace.';
        U.renderFormErrorSummary('admin-login-err', msg);
        if (Api.HubState.isDeveloperMode) {
          const errBox = document.getElementById('dev-error-banner');
          const errMsg = document.getElementById('dev-error-msg');
          if (errMsg) errMsg.textContent = msg;
          if (errBox) errBox.classList.remove('hidden');
        }
        return false;
      }

      Api.HubState.adminOverview = res;
      if (res.sync_version) Api.HubState.adminSyncVersion = res.sync_version;
      lastDevSyncCheckAt = Date.now();
      U.clearFormErrorSummary('admin-login-err');
      const errBox = document.getElementById('dev-error-banner');
      if (errBox) errBox.classList.add('hidden');
      if (Api.HubState.isDeveloperMode) {
        U.setSyncBadge(Api.HubState.isLiveApi ? 'sync.connected' : 'sync.local', Api.HubState.isLiveApi ? 'sync-live' : 'sync-local');
      }
      renderDeveloperWorkspace(o);
      return true;
    } catch (err) {
      if (silent) return false;
      setDevLoadingState(false);
      if (Api.HubState.isDeveloperMode) U.setSyncBadge('sync.error', 'sync-err');
      const msg = 'Gagal terhubung ke server GAS: ' + err.message;
      U.renderFormErrorSummary('admin-login-err', msg);
      if (Api.HubState.isDeveloperMode) {
        const errBox = document.getElementById('dev-error-banner');
        const errMsg = document.getElementById('dev-error-msg');
        if (errMsg) errMsg.textContent = msg;
        if (errBox) errBox.classList.remove('hidden');
      }
      U.showToast(msg);
      return false;
    }
  }

  function getDeveloperBankDefault() {
    const ov = Api.HubState.adminOverview || {};
    const s = ov.settings || {};
    if (s.developer_bank && typeof s.developer_bank === 'object') return s.developer_bank;
    if (typeof s.DEVELOPER_BANK_JSON === 'string') {
      try { return JSON.parse(s.DEVELOPER_BANK_JSON); } catch (e) { return {}; }
    }
    return s.DEVELOPER_BANK_JSON || {};
  }

  function normalizePhoneDigits(val) {
    const d = String(val || '').replace(/[^\d]/g, '');
    if (!d) return '';
    return d.startsWith('0') ? ('62' + d.slice(1)) : d;
  }

  function matchesSearchField(text, queryLower, queryDigits) {
    if (queryLower && String(text || '').toLowerCase().includes(queryLower)) return true;
    if (queryDigits && queryDigits.length >= 3) {
      const targetDigits = normalizePhoneDigits(text);
      if (targetDigits && targetDigits.includes(queryDigits)) return true;
      const rawDigits = String(text || '').replace(/[^\d]/g, '');
      if (rawDigits && rawDigits.includes(queryDigits)) return true;
    }
    return false;
  }

  function getFilteredAdminProjects(projects) {
    const filterEl = document.getElementById('adm-proj-filter');
    const searchEl = document.getElementById('adm-proj-search');
    const mode = filterEl ? filterEl.value : 'ACTIVE';
    const rawQ = searchEl ? searchEl.value.trim() : '';
    const qLower = rawQ.toLowerCase();
    const qDigits = normalizePhoneDigits(rawQ);
    const ov = Api.HubState.adminOverview || {};
    const leads = ov.leads || [];
    const blueprints = ov.blueprints || C.DEFAULT_BLUEPRINTS;

    const list = Array.isArray(projects) ? projects : [];
    const byStatus = mode === 'ARCHIVED'
      ? list.filter(p => Boolean(p.is_archived))
      : (mode === 'ALL' ? list : list.filter(p => !p.is_archived));
    if (!rawQ) return byStatus;

    return byStatus.filter(p => {
      const lead = p.source_request_id ? leads.find(l => l.request_id === p.source_request_id) : null;
      const bp = blueprints.find(b => b.blueprint_id === p.blueprint_id);
      const candidates = [
        p.project_id,
        p.client_name,
        p.client_email,
        p.blueprint_id,
        bp && bp.name,
        p.commercial && p.commercial.sow_number,
        lead && lead.company_name,
        lead && lead.project_type,
        lead && lead.client_wa
      ];
      return candidates.some(c => matchesSearchField(c, qLower, qDigits));
    });
  }

  function renderGlobalDevSearchResults() {
    const inputEl = document.getElementById('dev-global-search-input');
    const boxEl = document.getElementById('dev-global-search-results');
    const clearBtn = document.getElementById('btn-dev-search-clear');
    if (!inputEl || !boxEl) return;

    const rawQ = inputEl.value.trim();
    if (clearBtn) clearBtn.classList.toggle('hidden', !rawQ);
    if (!rawQ) {
      boxEl.innerHTML = '';
      boxEl.classList.add('hidden');
      return;
    }

    const qLower = rawQ.toLowerCase();
    const qDigits = normalizePhoneDigits(rawQ);
    const ov = Api.HubState.adminOverview || {};
    const projects = ov.projects || [];
    const leads = ov.leads || [];
    const invoices = ov.invoices || [];
    const blueprints = ov.blueprints || C.DEFAULT_BLUEPRINTS;
    const hits = [];

    projects.forEach(p => {
      const reqIdKey = String(p.source_request_id || '').trim().toUpperCase();
      const lead = reqIdKey ? leads.find(l => String(l.request_id || '').trim().toUpperCase() === reqIdKey) : null;
      const clientWa = getResolvedProjectClientWa(p, ov);
      const bp = blueprints.find(b => b.blueprint_id === p.blueprint_id);
      const effBrand = getProjectEffectiveBrand(p);
      const matched = [
        p.project_id, p.client_name, effBrand, p.submitted_brand_name, p.client_email, clientWa, p.blueprint_id, bp && bp.name,
        p.commercial && p.commercial.sow_number, lead && lead.company_name, lead && lead.project_type
      ].some(c => matchesSearchField(c, qLower, qDigits));
      if (matched) {
        hits.push({
          type: 'project',
          id: p.project_id,
          badge: isEn() ? 'PROJECT' : 'PROYEK',
          title: (p.client_name || '-') + (hasDistinctProjectBrand(p) ? (' / ' + effBrand) : '') + ' (' + p.project_id + ')',
          meta: ((bp && bp.name) || (lead && lead.project_type) || p.blueprint_id) + (clientWa ? ' | WA: ' + clientWa : '')
        });
      }
    });

    invoices.forEach(inv => {
      const proj = projects.find(p => p.project_id === inv.project_id) || {};
      const clientWa = getResolvedProjectClientWa(proj, ov);
      const effBrand = getProjectEffectiveBrand(proj);
      const matched = [
        inv.invoice_no, inv.title, inv.project_id, proj.client_name, effBrand, proj.submitted_brand_name, clientWa
      ].some(c => matchesSearchField(c, qLower, qDigits));
      if (matched) {
        hits.push({
          type: 'invoice',
          id: inv.invoice_no,
          projectId: inv.project_id,
          badge: 'INVOICE',
          title: inv.invoice_no + ' - ' + (inv.title || '-'),
          meta: (proj.client_name || inv.project_id) + (hasDistinctProjectBrand(proj) ? (' / ' + effBrand) : '') + ' | ' + U.formatIdr(inv.grand_total) + ' | ' + U.translateStatusLabel(inv.status)
        });
      }
    });

    leads.forEach(l => {
      const matched = [
        l.request_id, l.client_name, l.company_name, l.client_wa, l.project_type, l.client_email
      ].some(c => matchesSearchField(c, qLower, qDigits));
      if (matched) {
        hits.push({
          type: 'lead',
          id: l.request_id,
          badge: isEn() ? 'REQUEST' : 'PERMINTAAN',
          title: (l.client_name || '-') + (l.company_name ? ' (' + l.company_name + ')' : ''),
          meta: (l.project_type || l.blueprint_id) + (l.client_wa ? ' | WA: ' + l.client_wa : '') + ' | ' + l.request_id
        });
      }
    });

    boxEl.classList.remove('hidden');
    if (!hits.length) {
      boxEl.innerHTML = '<div class="hint">' + U.escapeHtml(isEn() ? 'No matching results found.' : 'Tidak ditemukan hasil yang cocok.') + '</div>';
      return;
    }

    boxEl.innerHTML = hits.slice(0, 14).map(h =>
      '<button type="button" class="dev-search-hit" data-search-type="' + U.escapeHtml(h.type) + '" data-search-id="' + U.escapeHtml(h.id) + '" data-search-pid="' + U.escapeHtml(h.projectId || '') + '">' +
        '<div><strong>' + U.escapeHtml(h.title) + '</strong><div class="dev-search-hit-meta">' + U.escapeHtml(h.meta) + '</div></div>' +
        '<span class="badge badge-dark">' + U.escapeHtml(h.badge) + '</span>' +
      '</button>'
    ).join('');
  }

  function normalizeBrandCompare(s) {
    return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function getProjectEffectiveBrand(proj) {
    if (!proj || typeof proj !== 'object') return '';
    const cfg = (proj.project_config && typeof proj.project_config === 'object') ? proj.project_config : {};
    return String(proj.brand_name || cfg.brand_name || proj.submitted_brand_name || '').trim();
  }

  function hasDistinctProjectBrand(proj) {
    if (!proj || typeof proj !== 'object') return false;
    const eff = getProjectEffectiveBrand(proj);
    if (!eff) return false;
    return normalizeBrandCompare(eff) !== normalizeBrandCompare(proj.client_name);
  }

  function renderBrandMismatchBanner(proj) {
    const banner = document.getElementById('adm-brand-mismatch-banner');
    if (!banner) return;
    if (!proj || !proj.brand_mismatch || !proj.submitted_brand_name) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }
    const clientName = proj.client_name || proj.project_id;
    const subBrand = proj.submitted_brand_name;
    const srcLabel = proj.submitted_brand_source === 'proposal'
      ? (isEn() ? 'Proposal Form' : 'Formulir Proposal')
      : (isEn() ? 'Client Data Form' : 'Form Data Klien');
    const titleTxt = t('dev.brand_mismatch_title', isEn() ? 'Client vs Brand Name Clarification' : 'Klarifikasi Nama Klien vs Brand');
    const syncLabel = isEn() ? ('Unify to "' + subBrand + '"') : ('Samakan ke "' + subBrand + '"');
    const keepLabel = t('dev.brand_keep_btn', isEn() ? 'Keep Distinct (Client & Brand)' : 'Tetap Bedakan (Klien & Brand)');
    const oldSlug = (Api.slugifyClientBrand && proj.client_name) ? Api.slugifyClientBrand(proj.client_name) : '';
    const bodyHtml = isEn()
      ? ('The spreadsheet records client_name as <strong>' + U.escapeHtml(clientName) + '</strong>, while ' + U.escapeHtml(srcLabel) + ' submitted Brand Name <strong>' + U.escapeHtml(subBrand) + '</strong> for the same project.' +
        (oldSlug ? (' Unifying the name keeps the existing link <code>?' + U.escapeHtml(oldSlug) + '</code> active, or edit manually above if there is a typo.') : ' Edit manually above if there is a typo.'))
      : ('Spreadsheet mencatat <code>client_name</code> <strong>' + U.escapeHtml(clientName) + '</strong>, sedangkan ' + U.escapeHtml(srcLabel) + ' menulis Brand <strong>' + U.escapeHtml(subBrand) + '</strong> untuk proyek yang sama.' +
        (oldSlug ? (' Menyamakan nama tetap menjaga link lama <code>?' + U.escapeHtml(oldSlug) + '</code> aktif, atau sunting manual di kolom atas bila ada salah ketik.') : ' Sunting manual di kolom atas bila ada salah ketik.'));

    banner.innerHTML =
      '<div class="brand-mismatch-head">' +
        '<span class="badge badge-warn">' + U.escapeHtml(isEn() ? 'DIFFERENT BRAND' : 'NAMA BERBEDA') + '</span>' +
        '<strong>' + U.escapeHtml(titleTxt) + '</strong>' +
      '</div>' +
      '<div class="brand-mismatch-body">' + bodyHtml + '</div>' +
      '<div class="brand-mismatch-actions">' +
        '<button type="button" class="btn btn-sm btn-dark" id="btn-brand-sync-to-submitted" data-proj-id="' + U.escapeHtml(proj.project_id) + '">' + U.escapeHtml(syncLabel) + '</button>' +
        '<button type="button" class="btn btn-sm" id="btn-brand-keep-distinct" data-proj-id="' + U.escapeHtml(proj.project_id) + '">' + U.escapeHtml(keepLabel) + '</button>' +
      '</div>';
    banner.classList.remove('hidden');
  }

  async function clarifyProjectBrandName(mode, triggerBtn) {
    const pid = (triggerBtn && triggerBtn.getAttribute('data-proj-id')) ||
      (document.getElementById('adm-project-select') && document.getElementById('adm-project-select').value) || '';
    const ov = Api.HubState.adminOverview || {};
    const proj = (ov.projects || []).find(p => p.project_id === pid);
    if (!proj || !proj.submitted_brand_name) return;

    const existingCfg = proj.project_config ? JSON.parse(JSON.stringify(proj.project_config)) : {};
    const subBrand = String(proj.submitted_brand_name || '').trim();
    const nextClientName = mode === 'sync' ? subBrand : (proj.client_name || proj.project_id);
    existingCfg.brand_name = mode === 'sync' ? '' : subBrand;
    existingCfg.brand_clarified_for = subBrand;
    if (!Array.isArray(existingCfg.slug_aliases)) existingCfg.slug_aliases = [];

    const payload = {
      project_id: proj.project_id,
      blueprint_id: proj.blueprint_id,
      client_name: nextClientName,
      client_wa: getResolvedProjectClientWa(proj, ov),
      client_email: proj.client_email || '',
      is_portal_active: proj.is_portal_active !== false,
      active_pages: proj.active_pages || {},
      project_config: existingCfg,
      commercial: proj.commercial || {}
    };

    await U.withButtonLock(triggerBtn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
      try {
        const res = await Api.apiCall('adminSaveProject', {
          adminToken: Api.getAdminToken(),
          project: payload
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (res && res.ok) {
          await loadAdminOverview({ preserveForms: true });
          populateAdminProjectForm(proj.project_id);
          renderDevSubmissionsTable();
          U.showToast(
            mode === 'sync'
              ? (isEn() ? ('Project client name unified to "' + subBrand + '". Legacy URL aliases preserved.') : ('Nama proyek disamakan ke "' + subBrand + '". Link lama tetap aktif.'))
              : (isEn() ? ('Brand "' + subBrand + '" saved separately under client "' + nextClientName + '".') : ('Brand "' + subBrand + '" dikonfirmasi terpisah dari klien "' + nextClientName + '".'))
          );
        } else {
          U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to clarify project brand.' : 'Gagal menyimpan klarifikasi nama.'));
        }
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
  }

  function formatProjectOptionLabel(p) {
    const archivePrefix = p.is_archived ? '[ARSIP] ' : '';
    const baseName = p.client_name || (isEn() ? 'Unnamed Client' : 'Tanpa Nama');
    const confirmedBrand = String(p.brand_name || (p.project_config && p.project_config.brand_name) || '').trim();
    let suffix = '';
    if (confirmedBrand && normalizeBrandCompare(confirmedBrand) !== normalizeBrandCompare(baseName)) {
      suffix = ' / ' + confirmedBrand;
    } else if (p.brand_mismatch && p.submitted_brand_name) {
      suffix = ' [! Brand: ' + p.submitted_brand_name + ']';
    }
    return archivePrefix + baseName + suffix + ' (' + p.project_id + ')';
  }

  function updateDevHeaderClientPill(projectId) {
    const pill = document.getElementById('dev-hdr-project-pill');
    if (!pill) return;
    if (!projectId || !devExplicitProjectId) {
      pill.textContent = '';
      pill.classList.add('hidden');
      return;
    }
    const ov = Api.HubState.adminOverview || {};
    const proj = (ov.projects || []).find(p => p.project_id === projectId);
    if (!proj) {
      pill.textContent = '';
      pill.classList.add('hidden');
      return;
    }
    const effBrand = getProjectEffectiveBrand(proj);
    const brandNote = (effBrand && normalizeBrandCompare(effBrand) !== normalizeBrandCompare(proj.client_name))
      ? (' (Brand: ' + effBrand + ')')
      : '';
    pill.textContent = (isEn() ? 'CLIENT: ' : 'KLIEN: ') + (proj.client_name || proj.project_id || '-') + brandNote;
    pill.classList.remove('hidden');
  }

  function refreshAdminProjectSelect(preferredPid) {
    const ov = Api.HubState.adminOverview || {};
    const allProjects = ov.projects || [];
    const filtered = getFilteredAdminProjects(allProjects);
    const sel = document.getElementById('adm-project-select');
    if (!sel) return '';
    if (preferredPid && filtered.some(p => p.project_id === preferredPid)) {
      devExplicitProjectId = preferredPid;
    } else if (devExplicitProjectId && !filtered.some(p => p.project_id === devExplicitProjectId)) {
      devExplicitProjectId = '';
    }
    const filterMode = (document.getElementById('adm-proj-filter') && document.getElementById('adm-proj-filter').value) || 'ACTIVE';
    const placeholderLabel = isEn() ? '-- Select Client / Project --' : '-- Pilih Klien / Proyek --';
    const emptyLabel = filterMode === 'ARCHIVED'
      ? (isEn() ? 'No archived projects yet' : 'Belum ada proyek diarsipkan')
      : (isEn() ? 'No projects yet' : 'Belum ada proyek');
    sel.innerHTML = filtered.length
      ? ('<option value="">' + U.escapeHtml(placeholderLabel) + '</option>' +
        filtered.map(p => '<option value="' + U.escapeHtml(p.project_id) + '">' + U.escapeHtml(formatProjectOptionLabel(p)) + '</option>').join(''))
      : '<option value="">' + U.escapeHtml(emptyLabel) + '</option>';
    sel.value = devExplicitProjectId || '';
    updateDevHeaderClientPill(sel.value);
    return sel.value || '';
  }

  function syncProjectDropdowns(pid) {
    if (pid) devExplicitProjectId = pid;
    ['adm-project-select', 'inv-agree-project', 'inv-b-project', 'inv-filter-project', 'sub-filter-project'].forEach(id => {
      const el = document.getElementById(id);
      if (el && Array.from(el.options).some(o => o.value === pid)) el.value = pid;
    });
    updateDevHeaderClientPill(pid);
    renderDevPriceAgreementPanel(pid);
    renderInvoiceProjectBalance(pid);
  }

  /* --- Antrean stale & kelengkapan lead ---
   * Stale = menunggu tindakan pengembang melewati ambang hari kerja
   * dari Pengaturan (default 1, Senin-Jumat Asia/Jakarta). Backend
   * mengirim flag is_stale/age_business_days
   * + ringkasan stale_queue di admin overview; hitungan lokal di bawah
   * adalah fallback untuk backend lama/mode mock, dengan definisi sama:
   * umur = jumlah tanggal hari kerja setelah tanggal kejadian s.d.
   * hari ini WIB (masuk Jumat -> Senin 1, Selasa 2 = stale). */
  function staleThresholdDays() {
    const ov = Api.HubState.adminOverview || {};
    const fromQueue = ov.stale_queue && ov.stale_queue.threshold_business_days;
    if (typeof fromQueue === 'number') return fromQueue;
    return U.clientNumbers(ov.settings).stale_threshold_business_days;
  }

  function wibTodayParts() {
    const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return { y: nowWib.getUTCFullYear(), mo: nowWib.getUTCMonth() + 1, d: nowWib.getUTCDate() };
  }

  function businessDaysSinceWib(value) {
    const m = String(value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    const startMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const t = wibTodayParts();
    const todayMs = Date.UTC(t.y, t.mo - 1, t.d);
    if (todayMs <= startMs) return 0;
    let count = 0;
    for (let ms = startMs + 86400000, steps = 0; ms <= todayMs && steps < 370; ms += 86400000, steps++) {
      const dow = new Date(ms).getUTCDay();
      if (dow >= 1 && dow <= 5) count++;
    }
    return count;
  }

  function staleInfo(item, sinceValue, actionable) {
    const age = (item && typeof item.age_business_days === 'number')
      ? item.age_business_days
      : businessDaysSinceWib(sinceValue);
    const isStale = actionable && (item && typeof item.is_stale === 'boolean'
      ? item.is_stale
      : (age !== null && age > staleThresholdDays()));
    return { age: age, isStale: Boolean(isStale) };
  }

  function leadStaleInfo(l) {
    return staleInfo(l, l && l.created_at, Boolean(l) && l.status === 'NEW');
  }

  function submissionStaleInfo(s) {
    return staleInfo(s, s && s.submitted_at, Boolean(s) && s.mode === 'SUBMIT' && s.review_status === 'PENDING_REVIEW');
  }

  function invoiceStaleInfo(inv) {
    if (!inv) return { age: null, isStale: false };
    if (inv.status === 'VERIFYING') {
      return staleInfo(inv, inv.updated_at || inv.created_at || inv.issue_date, true);
    }
    if (inv.status === 'UNPAID' || inv.status === 'OVERDUE') {
      const t = wibTodayParts();
      const todayStr = t.y + '-' + String(t.mo).padStart(2, '0') + '-' + String(t.d).padStart(2, '0');
      const overdue = Boolean(inv.due_date) && String(inv.due_date).slice(0, 10) < todayStr;
      const info = staleInfo(inv, inv.due_date, overdue);
      // is_stale backend untuk invoice memakai definisi sama; bila flag
      // backend ada, hormati, tapi jangan tandai stale bila belum lewat tempo.
      return { age: info.age, isStale: overdue && info.isStale !== false && (typeof inv.is_stale === 'boolean' ? inv.is_stale : true) };
    }
    return { age: null, isStale: false };
  }

  function staleBadgeHtml(info) {
    if (!info || !info.isStale) return '';
    const ageTxt = (info.age !== null && info.age !== undefined)
      ? (' ' + info.age + (isEn() ? ' business days' : ' hari kerja'))
      : '';
    return ' <span class="badge badge-err" title="' + U.escapeHtml(isEn()
      ? ('Waiting for developer action for more than ' + staleThresholdDays() + ' business day(s)')
      : ('Menunggu tindakan pengembang lebih dari ' + staleThresholdDays() + ' hari kerja')) + '">' + (isEn() ? 'Waiting too long' : 'Menunggu terlalu lama') + U.escapeHtml(ageTxt) + '</span>';
  }

  function computeStaleQueueLocal(ov) {
    const items = [];
    (ov.leads || []).forEach(l => {
      const info = leadStaleInfo(l);
      if (info.isStale) items.push({ kind: 'lead', id: l.request_id || '', label: l.client_name || l.request_id || '', age_business_days: info.age || 0 });
    });
    (ov.submissions || []).forEach(s => {
      const info = submissionStaleInfo(s);
      if (!info.isStale) return;
      const kind = s.page_key === 'proposal' ? 'proposal' : (s.page_key === 'data' ? 'data_review' : 'review');
      items.push({ kind, id: s.submission_id || '', project_id: s.project_id || '', label: s.client_name || s.project_id || '', age_business_days: info.age || 0 });
    });
    (ov.invoices || []).forEach(inv => {
      const info = invoiceStaleInfo(inv);
      if (info.isStale) items.push({ kind: inv.status === 'VERIFYING' ? 'invoice_verify' : 'invoice_overdue', id: inv.invoice_no || '', project_id: inv.project_id || '', label: inv.title || inv.invoice_no || '', age_business_days: info.age || 0 });
    });
    items.sort((a, b) => b.age_business_days - a.age_business_days);
    const counts = { leads: 0, proposals: 0, data_reviews: 0, other_reviews: 0, invoices: 0 };
    items.forEach(it => {
      if (it.kind === 'lead') counts.leads++;
      else if (it.kind === 'proposal') counts.proposals++;
      else if (it.kind === 'data_review') counts.data_reviews++;
      else if (it.kind === 'review') counts.other_reviews++;
      else counts.invoices++;
    });
    return { total: items.length, counts, oldest: items.slice(0, 10) };
  }

  /* Kelengkapan/kualifikasi lead dari data yang sudah ada: email valid,
   * budget jelas, jawaban brief khusus layanan, ringkasan, target,
   * konteks usaha. Skor hanya alat bantu urutan tindak lanjut. */
  function leadQualification(l) {
    const p = (l && l.payload) || {};
    const checks = [];
    const email = String((l && l.client_email) || '').trim();
    checks.push({ key: 'email', label: 'email', ok: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email), weight: 20 });
    const budget = String((l && l.budget_range) || '').trim();
    const budgetVague = /belum|diskusi|fleksibel|menyesuaikan|tbd|-$/i.test(budget) && !/\d/.test(budget);
    checks.push({ key: 'budget', label: 'budget jelas', label_en: 'clear budget', ok: Boolean(budget) && !budgetVague, weight: 20 });
    const answers = (p.brief_answers && typeof p.brief_answers === 'object') ? p.brief_answers : {};
    const filledAnswers = Object.keys(answers).filter(k => String(answers[k] || '').trim()).length;
    const expectedAnswers = Array.isArray(p.intake_fields) ? p.intake_fields.length : 0;
    const briefRatio = expectedAnswers > 0
      ? Math.min(1, filledAnswers / expectedAnswers)
      : (filledAnswers > 0 ? 1 : 0);
    checks.push({ key: 'brief_answers', label: 'detail brief layanan', label_en: 'service brief details', ok: briefRatio >= 0.6, weight: 25, ratio: briefRatio });
    checks.push({ key: 'brief_summary', label: 'ringkasan kebutuhan', label_en: 'needs summary', ok: String((l && l.brief_summary) || '').trim().length >= 80, weight: 15 });
    checks.push({ key: 'target', label: 'target waktu', label_en: 'target timeline', ok: Boolean(String((l && l.target_deadline) || '').trim()), weight: 10 });
    checks.push({ key: 'context', label: 'konteks usaha/tujuan', label_en: 'business/goal context', ok: Boolean(String((l && l.company_name) || '').trim() || String(p.goals || '').trim() || String(p.routing_answer || '').trim()), weight: 10 });
    let score = 0;
    checks.forEach(c => { score += c.weight * (c.ratio !== undefined ? c.ratio : (c.ok ? 1 : 0)); });
    score = Math.round(score);
    const missing = checks.filter(c => !c.ok).map(c => isEn() ? (c.label_en || c.label) : c.label);
    const level = score >= 80 ? 'lengkap' : (score >= 50 ? 'cukup' : 'kurang');
    return { score, level, missing, filledAnswers, expectedAnswers };
  }

  function leadQualificationBadgeHtml(l) {
    const q = leadQualification(l);
    const cls = q.level === 'lengkap' ? 'badge-ok' : (q.level === 'cukup' ? 'badge-warn' : 'badge-err');
    const label = isEn()
      ? (q.level === 'lengkap' ? 'Complete' : (q.level === 'cukup' ? 'Fair' : 'Incomplete'))
      : (q.level === 'lengkap' ? 'Lengkap' : (q.level === 'cukup' ? 'Cukup' : 'Kurang'));
    const title = (isEn() ? 'Form completeness ' : 'Kelengkapan isian ') + q.score + '% \u00b7 ' + label
      + (q.expectedAnswers ? ('; brief ' + q.filledAnswers + '/' + q.expectedAnswers) : '')
      + (q.missing.length ? ((isEn() ? '; missing: ' : '; kurang: ') + q.missing.join(', ')) : '');
    return ' <span class="badge ' + cls + '" title="' + U.escapeHtml(title) + '">' + U.escapeHtml((isEn() ? 'Form completeness ' : 'Kelengkapan isian ') + q.score + '% \u00b7 ' + label) + '</span>';
  }

  function renderQueueSummary() {
    const ov = Api.HubState.adminOverview || {};
    const leadsCount = (ov.leads || []).filter(l => l.status === 'NEW').length;
    const invCount = (ov.invoices || []).filter(i => i.status === 'VERIFYING').length;
    const subCount = (ov.submissions || []).filter(s => s.mode === 'SUBMIT' && s.review_status === 'PENDING_REVIEW').length;

    const lEl = document.getElementById('dev-q-leads-count');
    const iEl = document.getElementById('dev-q-invoices-count');
    const sEl = document.getElementById('dev-q-submissions-count');
    if (lEl) lEl.textContent = String(leadsCount);
    if (iEl) iEl.textContent = String(invCount);
    if (sEl) sEl.textContent = String(subCount);

    // Baris ringkasan stale: dibuat dinamis di dalam bar antrean yang
    // sudah ada (tanpa mengubah markup halaman). Backend r96+ adalah
    // sumber utama; lokal hanya fallback backend lama/mock.
    const bar = document.getElementById('dev-queue-summary');
    if (!bar) return;
    let staleEl = document.getElementById('dev-stale-summary');
    if (!staleEl) {
      staleEl = document.createElement('div');
      staleEl.id = 'dev-stale-summary';
      staleEl.setAttribute('role', 'status');
      staleEl.style.cssText = 'flex:1 1 100%;margin-top:8px;';
      bar.appendChild(staleEl);
    }
    const sq = (ov.stale_queue && typeof ov.stale_queue.total === 'number')
      ? ov.stale_queue
      : computeStaleQueueLocal(ov);
    const c = sq.counts || {};
    if (!sq.total) {
      staleEl.className = 'hint';
      staleEl.textContent = isEn()
        ? ('Nothing is overdue: nothing has waited over ' + staleThresholdDays() + ' business day(s).')
        : ('Tidak ada yang terlambat ditangani: belum ada yang menunggu lebih dari ' + staleThresholdDays() + ' hari kerja.');
      return;
    }
    const parts = [];
    if (c.leads) parts.push(c.leads + ' lead');
    if (c.proposals) parts.push(c.proposals + ' proposal');
    if (c.data_reviews) parts.push(c.data_reviews + ' review data');
    if (c.other_reviews) parts.push(c.other_reviews + ' review lain');
    if (c.invoices) parts.push(c.invoices + ' invoice');
    const oldest = Array.isArray(sq.oldest) && sq.oldest.length ? sq.oldest[0] : null;
    const oldestTxt = oldest
      ? ((isEn() ? ' Oldest: ' : ' Tertua: ') + (oldest.id || oldest.label || '-')
        + (oldest.label && oldest.id ? (' (' + oldest.label + ')') : '')
        + ', ' + (oldest.age_business_days || 0) + (isEn() ? ' business days.' : ' hari kerja.')
        + (oldest.next_action ? (' ' + oldest.next_action + '.') : ''))
      : '';
    staleEl.className = 'alert alert-warn';
    staleEl.textContent = (isEn()
      ? ('Waiting too long, over ' + staleThresholdDays() + ' business day(s): ' + sq.total + ' item(s) — ' + parts.join(', ') + '.')
      : ('Menunggu terlalu lama, lebih dari ' + staleThresholdDays() + ' hari kerja: ' + sq.total + ' item — ' + parts.join(', ') + '.'))
      + oldestTxt;
  }

  function buildClientAccessOneLiner(proj, portalUrl, pinVal) {
    const clientName = U.waGreetingName(proj && proj.client_name, isEn(), (Api.HubState.adminOverview || {}).settings);
    const ov = Api.HubState.adminOverview || {};
    const agencyName = (ov.settings && ov.settings.AGENCY_NAME) || C.DEFAULT_AGENCY_NAME || 'Agency Hub Studio';
    if (isEn()) {
      return U.formatWaMessage([
        'Hi ' + clientName + ', here is your project portal link.',
        '',
        'Project portal:',
        portalUrl,
        '',
        'Access PIN:',
        pinVal || 'Use your project access PIN',
        '',
        'Just message me here if you have any questions.'
      ].join('\n'));
    }
    return U.formatWaMessage([
      'Halo ' + clientName + ', ini link portal proyeknya ya.',
      '',
      'Portal proyek:',
      portalUrl,
      '',
      'PIN akses:',
      pinVal || 'Gunakan PIN akses proyek yang telah dibagikan',
      '',
      'Kalau ada yang mau ditanyakan, chat aja ya.'
    ].join('\n'));
  }

  function getResolvedProjectClientWa(proj, ov) {
    if (!proj) return '';
    const direct = String(proj.client_wa || (proj.commercial && proj.commercial.client_wa) || '').trim();
    if (direct) return direct;
    const reqKey = String(proj.source_request_id || '').trim().toUpperCase();
    if (!reqKey) return '';
    const stateOv = ov || Api.HubState.adminOverview || {};
    const srcLead = (stateOv.leads || []).find(l => String(l.request_id || '').trim().toUpperCase() === reqKey);
    return srcLead && srcLead.client_wa ? String(srcLead.client_wa).trim() : '';
  }

  function normalizeClientWaDigits(raw) {
    const digits = String(raw || '').replace(/[^\d]/g, '');
    if (!digits) return '';
    return U.normalizeWaDigits ? U.normalizeWaDigits(raw) : digits;
  }


  function pageLabelForProject(proj, pageKey) {
    const cfg = (proj && proj.project_config) || {};
    const labels = cfg.page_labels || {};
    let label = labels[pageKey] || '';
    if (!label && C.getBlueprintCustomization && proj && proj.blueprint_id) {
      const cust = C.getBlueprintCustomization(proj.blueprint_id) || {};
      label = (cust.page_labels || {})[pageKey] || '';
    }
    if (!label) {
      const page = (C.PAGES || []).find(x => x.key === pageKey);
      label = page ? String(page.label || '').replace(/^\d+\.\s*/, '') : pageKey;
    }
    return tl(label);
  }
  function magicAksiForPage(pageKey) {
    const en = isEn();
    const map = {
      proposal: en ? 'please review and sign the proposal in the portal' : 'silakan tinjau dan tanda tangani proposal di portal',
      invoice: en ? 'please transfer and upload the payment proof in the portal' : 'silakan transfer lalu unggah bukti bayar di portal',
      data: en ? 'please complete the data/materials form in the portal' : 'mohon lengkapi form data/materi di portal',
      revisi: en ? 'please check the work and send revision notes if any' : 'mohon cek hasil pekerjaan dan kirim catatan revisi bila ada',
      uat: en ? 'please check the preview appearance and functions, then approve in the portal' : 'mohon periksa tampilan dan fungsi pratinjau, lalu beri persetujuan di portal',
      golive: en ? 'please check the domain, security and access readiness list in the portal' : 'mohon periksa daftar kesiapan domain, keamanan, dan akses di portal',
      bast: en ? 'please confirm completion/handover in the portal' : 'silakan konfirmasi penyelesaian/serah terima di portal',
      kickoff: en ? 'please check the progress in the portal' : 'silakan pantau progresnya di portal'
    };
    return map[pageKey] || map.kickoff;
  }

  /* --- Template WhatsApp pengembang -> klien (wa.me prefilled) --- */
  let lastWaTplLang = '';
  const waMagicContexts = {};
  let waMagicInFlight = false;
  function registerWaMagicContext(ctx) {
    const key = [ctx.tplKey, ctx.project_id, ctx.page, ctx.invoice_no || '', ctx.phase_idx === undefined ? '' : ctx.phase_idx, ctx.submission_id || ''].join('|');
    waMagicContexts[key] = ctx;
    return key;
  }
  function waTplSettings() {
    const ov = Api.HubState.adminOverview || {};
    return U.resolveWaTemplates(ov.settings && ov.settings.WA_TEMPLATES);
  }
  function devWaBtnHtml(tplKey, labelKey, fallbackLabel, rawWa, vars, magicCtx) {
    const msg = U.fillWaTemplate(U.waTemplateText(waTplSettings(), tplKey, isEn()), vars || {});
    const href = U.buildWaHref(rawWa, msg);
    const label = t(labelKey, fallbackLabel);
    if (!href) {
      return '<button type="button" class="btn btn-sm wa-tpl-btn" disabled title="' +
        U.escapeHtml(t('wa.no_number', 'Nomor WhatsApp klien belum ada/tidak valid.')) + '">' +
        U.escapeHtml(label) + '</button>';
    }
    if (magicCtx && magicCtx.project_id) {
      const key = registerWaMagicContext(Object.assign({}, magicCtx, {
        tplKey: tplKey, rawWa: rawWa, vars: Object.assign({}, vars || {})
      }));
      const hint = magicWaMode(magicCtx.project_id) === 'manual'
        ? t('dev.magic_wa_manual_hint', 'Memakai link manual aktif yang sudah Anda buat; tombol ini tidak membuat link baru.')
        : t('wa.magic_btn_hint', 'Membuat magic link portal (tanpa PIN) lalu membuka WhatsApp. Masa berlaku mulai berjalan saat tombol diklik.');
      return '<button type="button" class="btn btn-sm wa-tpl-btn" data-wa-magic="' + U.escapeHtml(key) + '" title="' +
        U.escapeHtml(hint) + '">' +
        U.escapeHtml(label) + '</button>';
    }
    return '<a href="' + U.escapeHtml(href) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm wa-tpl-btn">' +
      U.escapeHtml(label) + '</a>';
  }

  function manualMagicSessionForWa(proj, page) {
    if (!proj || magicWaMode(proj.project_id) !== 'manual') return null;
    const sess = sessionMagicLinks[proj.project_id] || null;
    const st = proj.magic_link || {};
    const valid = Boolean(sess && sess.url && sess.page === page &&
      Number(sess.expires_at_ms) > Date.now() && st.magic_link_active);
    return valid ? sess : null;
  }
  async function obtainMagicLinkForWa(proj, page, basePortalUrl) {
    if (!proj) return null;
    if (magicWaMode(proj.project_id) === 'manual') {
      const sess = manualMagicSessionForWa(proj, page);
      if (!sess) {
        U.showToast(t('dev.magic_manual_needed',
          'Mode manual aktif. Buat dulu link manual halaman {page} di kartu Akses Portal, lalu klik lagi tombol WhatsApp.',
          { page: pageLabelForProject(proj, page || 'kickoff') }));
        return null;
      }
      return { url: sess.url, expires_at_ms: sess.expires_at_ms, manual: true };
    }
    const res = await Api.apiCall('adminGenerateMagicLink', {
      adminToken: Api.getAdminToken(), projectId: proj.project_id, page: page,
      validityHours: magicValidityHours(proj.project_id)
    }, 'POST');
    if (checkAuthExpiredResponse(res)) return { authExpired: true };
    if (!res || !res.ok || !res.magic_token) {
      U.showToast((res && res.error) ? res.error : t('wa.magic_failed', 'Gagal membuat magic link.'));
      return null;
    }
    const sep = String(basePortalUrl || '').indexOf('?') >= 0 ? '&' : '?';
    const url = String(basePortalUrl || '') + sep + 'k=' + encodeURIComponent(res.magic_token);
    setSessionMagicLink(proj.project_id, {
      url: url, page: page, expires_at_ms: res.magic_link_expires_at_ms
    });
    if (res.magic_link) {
      proj.magic_link = res.magic_link;
      renderClientAccessCard(proj);
      if (typeof renderDevKerja === 'function') renderDevKerja();
    }
    return { url: url, expires_at_ms: res.magic_link_expires_at_ms, manual: false };
  }
  async function handleMagicWaClick(btn) {
    const ctx = waMagicContexts[btn.getAttribute('data-wa-magic')];
    if (!ctx || waMagicInFlight) return;
    if (magicWaMode(ctx.project_id) === 'manual') {
      const ovPre = Api.HubState.adminOverview || {};
      const projPre = (ovPre.projects || []).find(x => x.project_id === ctx.project_id);
      if (!manualMagicSessionForWa(projPre, ctx.page)) {
        U.showToast(t('dev.magic_manual_needed',
          'Mode manual aktif. Buat dulu link manual halaman {page} di kartu Akses Portal, lalu klik lagi tombol WhatsApp.',
          { page: pageLabelForProject(projPre || {}, ctx.page || 'kickoff') }));
        return;
      }
    }
    waMagicInFlight = true;
    // Buka tab kosong sinkron di dalam klik agar tidak kena popup blocker;
    // alamat wa.me diisi setelah token selesai dibuat.
    const win = window.open('about:blank', '_blank');
    try {
      const lockLabel = magicWaMode(ctx.project_id) === 'manual'
        ? t('wa.magic_preparing', 'Menyiapkan pesan...')
        : t('wa.magic_creating', 'Membuat link...');
      await U.withButtonLock(btn, lockLabel, async () => {
        const ov0 = Api.HubState.adminOverview || {};
        const proj0 = (ov0.projects || []).find(x => x.project_id === ctx.project_id);
        const link = await obtainMagicLinkForWa(proj0, ctx.page, ctx.vars && ctx.vars.portal);
        if (!link || link.authExpired) { if (win) win.close(); return; }
        const vars = Object.assign({}, ctx.vars);
        vars.nama = U.waGreetingName(vars.nama === 'Bapak/Ibu' || vars.nama === 'Mr/Mrs' || vars.nama === 'there' ? '' : vars.nama,
          isEn(), (ov0 && ov0.settings) || {});
        vars.portal = link.url;
        vars.berlaku = U.magicExpiryLine(link.expires_at_ms, isEn());
        const tplText = U.waTemplateText(waTplSettings(), ctx.tplKey, isEn());
        const msg = vars.drive ? U.buildDocumentWaMessage(vars, isEn())
          : U.appendMagicExpiryLine(U.fillWaTemplate(tplText, vars), tplText, vars.berlaku);
        const href = U.buildWaHref(ctx.rawWa, msg);
        U.showToast(link.manual
          ? t('dev.magic_manual_reused', 'Memakai link manual aktif, berlaku sampai {when}. Periksa pesan WhatsApp lalu kirim manual.',
            { when: U.formatDateTimeWib(link.expires_at_ms, isEn()) })
          : t('wa.magic_created', 'Magic link dibuat, berlaku sampai {when}. Periksa pesan WhatsApp lalu kirim manual.',
            { when: U.formatDateTimeWib(link.expires_at_ms, isEn()) }));
        if (win && href) {
          win.opener = null;
          win.location.href = href;
        } else if (href) {
          U.copyText(href, t('wa.magic_wa_link_lbl', 'Tautan WhatsApp'));
          U.showToast(t('wa.magic_popup_blocked', 'Tab WhatsApp terblokir browser; tautan WhatsApp sudah disalin.'));
        }
      });
    } catch (err) {
      if (win) win.close();
      U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
    } finally {
      waMagicInFlight = false;
    }
  }
  function waBaseVars(ov) {
    const s = (ov && ov.settings) || {};
    const nums = U.clientNumbers(s);
    return {
      studio: s.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
      sla: nums.sla_response_business_days,
      validitas: nums.proposal_validity_days,
      nama: '', proyek: '', nomor: '', status: '', aksi: '', batas: '',
      portal: '', total: '', tahap: '', bank: '', berlaku: '', dokumen: '', drive: ''
    };
  }
  function currentStageOf(proj) {
    const phases = (proj && proj.milestones && Array.isArray(proj.milestones.phases))
      ? proj.milestones.phases : [];
    return phases.find(ph => ph && ph.status === 'IN_PROGRESS') ||
      phases.find(ph => ph && ph.status === 'PENDING') ||
      phases[phases.length - 1] || null;
  }
  function projectWaVars(proj, ov, pageKey) {
    const vars = waBaseVars(ov);
    if (!proj) return vars;
    const stage = currentStageOf(proj);
    vars.nama = U.waGreetingName(proj.client_name, isEn(), ov && ov.settings);
    vars.proyek = getProjectEffectiveBrand(proj) || proj.client_name || (isEn() ? 'your project' : 'proyek Anda');
    vars.nomor = proj.project_id || '';
    vars.tahap = stage ? tl(stage.title || stage.phase || '') : '';
    vars.status = stage ? U.translateStatusLabel(stage.status) : '';
    vars.batas = stage && stage.target_date ? U.formatDateDisplay(stage.target_date, '') : '';
    vars.portal = (proj.access_token || proj.client_name)
      ? buildClientPortalUrl(proj, pageKey || '') : '';
    return vars;
  }
  function leadWaVars(lead, ov) {
    const vars = waBaseVars(ov);
    const qual = leadQualification(lead);
    vars.nama = U.waGreetingName(lead.client_name, isEn(), ov && ov.settings);
    vars.proyek = tl(lead.project_type || '') || lead.company_name || (isEn() ? 'your project' : 'proyek Anda');
    vars.nomor = lead.request_id || '';
    vars.status = U.translateStatusLabel(lead.status);
    vars.aksi = qual.missing.length
      ? ((isEn() ? 'please complete: ' : 'mohon lengkapi: ') + qual.missing.join(', '))
      : (isEn() ? 'we review your brief and reply with the next steps'
                : 'kami tinjau brief Anda lalu kabari langkah berikutnya');
    vars.batas = lead.target_deadline ? U.formatDateDisplay(lead.target_deadline, '') : '';
    return vars;
  }
  function invoiceWaVars(inv, proj, ov) {
    const vars = projectWaVars(proj, ov, 'invoice');
    vars.tahap = pageLabelForProject(proj, 'invoice');
    const pi = (inv && inv.payment_info) || getDeveloperBankDefault();
    vars.nomor = inv.invoice_no || vars.nomor;
    vars.total = U.formatIdr(inv.grand_total);
    vars.batas = inv.due_date ? U.formatDateDisplay(inv.due_date, '') : '';
    vars.status = U.translateStatusLabel(inv.status);
    vars.bank = [pi.bank, pi.account_no, pi.holder_name ? ((isEn() ? 'account name ' : 'a.n. ') + pi.holder_name) : '']
      .filter(Boolean).join(' ');
    vars.aksi = inv.status === 'PAID'
      ? (isEn() ? 'we continue to the next stage' : 'kami lanjutkan ke tahap berikutnya')
      : (isEn() ? 'please transfer and upload the payment proof in the portal'
                : 'silakan transfer lalu unggah bukti bayar di portal');
    vars.portal = (proj && (proj.access_token || proj.client_name))
      ? buildClientPortalUrl(proj, 'invoice', { invoice: inv.invoice_no }) : '';
    return vars;
  }
  function invoiceWaTplKey(inv) {
    if (inv.status === 'PAID') return 'payment_verified';
    if (/pelunasan|final payment|termin akhir/i.test(String(inv.title || ''))) return 'completion';
    return 'dp_invoice';
  }
  const WA_BTN_LABELS = {
    lead_response: ['wa.btn_lead', 'WA: Respons Lead'],
    proposal_ready: ['wa.btn_proposal', 'WA: Proposal Siap'],
    dp_invoice: ['wa.btn_invoice', 'WA: Tagihan'],
    payment_verified: ['wa.btn_paid', 'WA: Pembayaran Terverifikasi'],
    data_needed: ['wa.btn_data', 'WA: Data / Review'],
    progress_milestone: ['wa.btn_progress', 'WA: Update Progres'],
    completion: ['wa.btn_completion', 'WA: Selesai / Pelunasan'],
    event_reminder: ['wa.btn_event', 'WA: Pengingat Jadwal']
  };
  function waBtnFor(tplKey, rawWa, vars, magicCtx) {
    const lbl = WA_BTN_LABELS[tplKey] || ['wa.btn_progress', 'WhatsApp'];
    return devWaBtnHtml(tplKey, lbl[0], lbl[1], rawWa, vars, magicCtx);
  }
  // Tombol template WA proyek sebagai HTML murni supaya tab lama dan
  // seksi Kirim ke Klien tab Kerja memakai logika/magic-context yang
  // sama persis (r176). includeEvent=false untuk tab Kerja.
  function projectWaButtonsHtml(proj, includeEvent) {
    const ov = Api.HubState.adminOverview || {};
    if (!proj) return { proposal: '', project: '' };
    const rawWa = getResolvedProjectClientWa(proj, ov);
    const nums = U.clientNumbers(ov.settings || {});
    let proposalHtml = '';
    let projectHtml = '';
    {
      const vars = projectWaVars(proj, ov, 'proposal');
      const com = U.resolveStudioCommercial(proj.commercial,
        (ov.settings && ov.settings.AGENCY_NAME) || C.DEFAULT_AGENCY_NAME,
        (ov.settings && ov.settings.AGENCY_WHATSAPP) || '');
      vars.nomor = U.documentNumberFor('proposal', proj.project_id,
        (ov.settings && ov.settings.DOCUMENT_NUMBER_PREFIX) || 'SA', new Date().toISOString(), '');
      const rev = (proj.review_status && proj.review_status.proposal) || {};
      vars.status = rev.status ? U.translateStatusLabel(rev.status)
        : (isEn() ? 'Ready to review' : 'Siap ditinjau');
      vars.aksi = isEn() ? 'please review and sign the proposal in the portal'
                         : 'silakan tinjau dan tanda tangani proposal di portal';
      vars.batas = '';
      vars.tahap = pageLabelForProject(proj, 'proposal');
      proposalHtml = waBtnFor('proposal_ready', rawWa, vars,
        magicCtxIfPageActive(proj, 'proposal'));
    }
    {
      const dataVars = projectWaVars(proj, ov, 'data');
      const dataRev = (proj.review_status && proj.review_status.data) || {};
      dataVars.sla = nums.sla_review_business_days;
      dataVars.status = dataRev.status ? U.translateStatusLabel(dataRev.status)
        : (isEn() ? 'Waiting for your data' : 'Menunggu data Anda');
      dataVars.aksi = dataRev.status === 'REVISION_NEEDED'
        ? (isEn() ? 'please fix the noted items and resubmit' : 'mohon perbaiki catatan review lalu kirim ulang')
        : (dataRev.status === 'PENDING_REVIEW'
          ? (isEn() ? 'no action needed, we are reviewing it' : 'tidak perlu tindakan, sedang kami tinjau')
          : (isEn() ? 'please complete the data/materials form in the portal'
                    : 'mohon lengkapi form data/materi di portal'));
      dataVars.tahap = pageLabelForProject(proj, 'data');
      const stage = currentStageOf(proj);
      const progPage = U.magicPageForStage(stage);
      const progVars = projectWaVars(proj, ov, progPage);
      const progIsClientTurn = U.isMagicClientTurn(proj, stage);
      progVars.aksi = progIsClientTurn ? magicAksiForPage(progPage)
        : (isEn() ? 'please check the progress in the portal'
                  : 'silakan pantau progresnya di portal');
      const invoices = (ov.invoices || []).filter(x => x.project_id === proj.project_id);
      const finalInv = invoices.filter(x => x.status !== 'PAID' && x.status !== 'VOID')
        .sort((a, b) => String(b.due_date || '').localeCompare(String(a.due_date || '')))[0];
      const compVars = finalInv ? invoiceWaVars(finalInv, proj, ov)
        : projectWaVars(proj, ov, 'bast');
      if (!finalInv) { compVars.total = ''; compVars.batas = ''; compVars.tahap = pageLabelForProject(proj, 'bast'); }
      compVars.aksi = finalInv
        ? (isEn() ? 'please settle the final payment and confirm handover in the portal'
                  : 'silakan lunasi pembayaran akhir dan konfirmasi serah terima di portal')
        : (isEn() ? 'please confirm completion/handover in the portal'
                  : 'silakan konfirmasi penyelesaian/serah terima di portal');
      const eventVars = projectWaVars(proj, ov, progPage);
      eventVars.aksi = isEn() ? 'your readiness/attendance for this schedule'
                              : 'kesiapan/kehadiran Anda pada jadwal ini';
      projectHtml =
        waBtnFor('data_needed', rawWa, dataVars,
          dataRev.status === 'PENDING_REVIEW' ? null : magicCtxIfPageActive(proj, 'data')) +
        waBtnFor('progress_milestone', rawWa, progVars,
          progIsClientTurn ? { project_id: proj.project_id, page: progPage } : null) +
        waBtnFor('completion', rawWa, compVars,
          magicCtxIfPageActive(proj, finalInv ? 'invoice' : 'bast', { invoice_no: finalInv ? finalInv.invoice_no : '' })) +
        (includeEvent
          ? waBtnFor('event_reminder', rawWa, eventVars,
              magicCtxIfPageActive(proj, progPage))
          : '');
    }
    return { proposal: proposalHtml, project: projectHtml };
  }
  function renderProjectWaActions(proj) {
    const row = document.getElementById('adm-wa-project-actions');
    const propRow = document.getElementById('adm-wa-proposal-actions');
    if (!proj) {
      [row, propRow].forEach(el => { if (el) { el.innerHTML = ''; el.classList.add('hidden'); } });
      return;
    }
    const html = projectWaButtonsHtml(proj, true);
    if (propRow) { propRow.innerHTML = html.proposal; propRow.classList.remove('hidden'); }
    if (row) { row.innerHTML = html.project; row.classList.remove('hidden'); }
  }
  function renderWaTemplateSettings(settings) {
    const host = document.getElementById('adm-wa-templates');
    if (!host) return;
    const lang = isEn() ? 'en' : 'id';
    const existing = {};
    host.querySelectorAll('[data-wa-tpl-key]').forEach(el => {
      existing[el.getAttribute('data-wa-tpl-key') + ':' + el.getAttribute('data-wa-tpl-lang')] = el.value;
    });
    if (host.children.length && lastWaTplLang === lang && !settings) return;
    lastWaTplLang = lang;
    const templates = U.resolveWaTemplates(
      settings ? settings.WA_TEMPLATES : ((Api.HubState.adminOverview || {}).settings || {}).WA_TEMPLATES);
    const meta = C.WA_TEMPLATE_META || [];
    const groupHtml = (group, titleKey, fallback) => {
      const items = meta.filter(m => m.group === group);
      if (!items.length) return '';
      return '<h3 class="wa-tpl-group-title">' + U.escapeHtml(t(titleKey, fallback)) + '</h3>' +
        items.map(m => {
          const tpl = templates[m.key] || { id: '', en: '' };
          // Tampilkan teks template apa adanya: memformat ulang di
          // editor membuang label link yatim (PDF/Portal) dan hasil
          // simpan tidak lagi termigrasi ke layout terbaru.
          const valId = existing[m.key + ':id'] !== undefined ? existing[m.key + ':id'] : tpl.id;
          const valEn = existing[m.key + ':en'] !== undefined ? existing[m.key + ':en'] : tpl.en;
          return '<div class="wa-tpl-item">' +
            '<strong class="wa-tpl-item-title">' + U.escapeHtml(isEn() ? m.label_en : m.label_id) + '</strong>' +
            '<div class="grid-2">' +
              '<div class="field"><label for="adm-wa-tpl-' + m.key + '-id">' + U.escapeHtml(t('wa.tpl_id_lbl', 'Bahasa Indonesia')) + '</label>' +
                '<textarea id="adm-wa-tpl-' + m.key + '-id" rows="10" maxlength="1200" data-wa-tpl-key="' + m.key + '" data-wa-tpl-lang="id">' + U.escapeHtml(valId) + '</textarea></div>' +
              '<div class="field"><label for="adm-wa-tpl-' + m.key + '-en">' + U.escapeHtml(t('wa.tpl_en_lbl', 'English')) + '</label>' +
                '<textarea id="adm-wa-tpl-' + m.key + '-en" rows="10" maxlength="1200" data-wa-tpl-key="' + m.key + '" data-wa-tpl-lang="en">' + U.escapeHtml(valEn) + '</textarea></div>' +
            '</div></div>';
        }).join('');
    };
    host.innerHTML =
      groupHtml('dev', 'wa.tpl_dev_group', 'Dari Studio ke Klien') +
      groupHtml('client', 'wa.tpl_client_group', 'Dari Klien ke Studio (tombol di portal klien)');
  }
  function collectWaTemplateSettings() {
    const out = {};
    document.querySelectorAll('[data-wa-tpl-key]').forEach(el => {
      const key = el.getAttribute('data-wa-tpl-key');
      const lang = el.getAttribute('data-wa-tpl-lang');
      if (!out[key]) out[key] = { id: '', en: '' };
      out[key][lang] = el.value;
    });
    return out;
  }


  function renderClientAccessCard(proj, waOverride) {
    const card = document.getElementById('adm-client-access-card');
    if (!card) return;
    if (!proj) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    const linkEl = document.getElementById('adm-portal-link-display');
    const pinEl = document.getElementById('adm-generated-pin-display');
    const copyPinBtn = document.getElementById('btn-copy-generated-pin');
    const oneLinerEl = document.getElementById('adm-access-one-liner');
    const waLinkEl = document.getElementById('btn-send-client-wa-link');

    const pinVal = sessionPlainPins[proj.project_id] || '';
    const portalUrl = (proj.access_token || proj.client_name) ? buildClientPortalUrl(proj) : '';
    const oneLiner = portalUrl ? buildClientAccessOneLiner(proj, portalUrl, pinVal) : '';

    if (linkEl) linkEl.value = portalUrl;
    if (pinEl) pinEl.value = pinVal;
    if (copyPinBtn) copyPinBtn.disabled = !pinVal;
    if (oneLinerEl) oneLinerEl.value = oneLiner;

    if (waLinkEl) {
      const ov = Api.HubState.adminOverview || {};
      const rawWa = waOverride !== undefined ? waOverride : getResolvedProjectClientWa(proj, ov);
      const targetWa = normalizeClientWaDigits(rawWa);
      waLinkEl.href = oneLiner
        ? ('https://wa.me/' + targetWa + '?text=' + encodeURIComponent(oneLiner))
        : '#';
    }
    renderMagicLinkCard(proj);
    const aliasesHintEl = document.getElementById('adm-portal-aliases-hint');
    if (aliasesHintEl) {
      const aliases = Array.isArray(proj.slug_aliases) ? proj.slug_aliases : [];
      if (aliases.length) {
        aliasesHintEl.innerHTML = U.escapeHtml(t('dev.brand_alias_hint', isEn() ? 'Legacy links still active:' : 'Link lama tetap aktif:')) + ' ' +
          aliases.map(a => '<code>?' + U.escapeHtml(a) + '</code>').join(' ');
        aliasesHintEl.classList.remove('hidden');
      } else {
        aliasesHintEl.innerHTML = '';
        aliasesHintEl.classList.add('hidden');
      }
    }
  }

  function renderMagicLinkCard(proj) {
    const statusEl = document.getElementById('adm-magic-link-status');
    const inputEl = document.getElementById('adm-magic-link-display');
    const copyBtn = document.getElementById('btn-copy-magic-link');
    const revokeBtn = document.getElementById('btn-revoke-magic-link');
    const hintEl = document.getElementById('adm-magic-link-hint');
    if (!statusEl || !inputEl) return;
    const st = (proj && proj.magic_link) || {};
    const sess = (proj && sessionMagicLinks[proj.project_id]) || null;
    const sessValid = Boolean(sess && sess.url && st.magic_link_active &&
      Number(sess.expires_at_ms) === Number(st.magic_link_expires_at_ms));
    if (st.magic_link_active) {
      statusEl.textContent = t('dev.magic_active', 'Aktif sampai {when} · halaman {page}',
        { when: U.formatDateTimeWib(st.magic_link_expires_at_ms, isEn()), page: pageLabelForProject(proj, st.magic_link_page || 'kickoff') }) +
        (Number(st.magic_link_active_count) > 1
          ? ' · ' + t('dev.magic_active_count', '{count} link aktif', { count: st.magic_link_active_count })
          : '');
      statusEl.className = 'badge badge-ok';
    } else if (st.magic_link_revoked) {
      statusEl.textContent = t('dev.magic_revoked', 'Sudah dicabut');
      statusEl.className = 'badge badge-warn';
    } else if (st.has_magic_link) {
      statusEl.textContent = t('dev.magic_expired', 'Kedaluwarsa {when}',
        { when: U.formatDateTimeWib(st.magic_link_expires_at_ms, isEn()) });
      statusEl.className = 'badge badge-warn';
    } else {
      statusEl.textContent = t('dev.magic_none', 'Belum ada link aktif');
      statusEl.className = 'badge badge-neutral';
    }
    inputEl.value = sessValid ? sess.url : '';
    inputEl.placeholder = st.magic_link_active && !sessValid
      ? t('dev.magic_copy_unavailable', 'Link aktif, tapi alamat lengkap hanya tampil di sesi saat dibuat. Buat link manual baru bila perlu menyalinnya.')
      : t('dev.magic_none_ph', 'Buat link manual di bawah, atau lewat tombol WhatsApp');
    if (copyBtn) copyBtn.disabled = !sessValid;
    if (revokeBtn) revokeBtn.disabled = !st.magic_link_active;
    const validityEl = document.getElementById('adm-magic-validity');
    const pageEl = document.getElementById('adm-magic-page');
    const modeEl = document.getElementById('adm-magic-mode');
    const waModeEl = document.getElementById('adm-magic-wa-mode');
    const createBtn = document.getElementById('btn-create-magic-link');
    const days = U.clientNumbers((Api.HubState.adminOverview || {}).settings || {}).magic_link_validity_days;
    if (validityEl && validityEl.dataset.projectId !== proj.project_id) {
      const wanted = String(magicValidityHours(proj.project_id));
      validityEl.value = Array.from(validityEl.options).some(o => o.value === wanted) ? wanted : '48';
      validityEl.dataset.projectId = proj.project_id;
    }
    if (pageEl && pageEl.dataset.projectId !== proj.project_id) {
      pageEl.value = st.magic_link_page || 'kickoff';
      pageEl.dataset.projectId = proj.project_id;
    }
    if (modeEl && modeEl.dataset.projectId !== proj.project_id) {
      modeEl.value = 'add';
      modeEl.dataset.projectId = proj.project_id;
    }
    if (waModeEl) waModeEl.value = magicWaMode(proj.project_id);
    if (createBtn) createBtn.disabled = proj.is_portal_active === false;
    if (hintEl) {
      hintEl.textContent = t('dev.magic_hint', 'Atur sendiri durasi, halaman tujuan, dan apakah link lama tetap aktif, lalu klik Buat Link Manual. Bawaan aman: {days} hari, link lama tetap aktif. Tombol WA bisa tetap otomatis atau memakai link manual aktif saja. PIN klien tetap jadi cadangan.',
        { days: days });
    }
  }

  async function handleCreateMagicLink(btn) {
    const ov = Api.HubState.adminOverview || {};
    // r176: tombol tab Kerja membaca proyek terpilih + kontrol
    // kerja-magic-*; tombol tab lama tetap membaca adm-*.
    const fromKerja = Boolean(btn && btn.id === 'btn-kerja-create-magic');
    const proj = fromKerja ? selectedDevProject()
      : (ov.projects || []).find(x => x.project_id ===
          ((document.getElementById('adm-project-select') || {}).value || ''));
    if (!proj) return;
    const pid = proj.project_id;
    const validityEl = document.getElementById(fromKerja ? 'kerja-magic-validity' : 'adm-magic-validity');
    const validityHours = validityEl && Number(validityEl.value) >= 1
      ? Number(validityEl.value) : magicValidityHours(pid);
    setMagicValidity(pid, validityHours);
    const page = (document.getElementById(fromKerja ? 'kerja-magic-page' : 'adm-magic-page') || {}).value || 'kickoff';
    const replaceExisting = ((document.getElementById(fromKerja ? 'kerja-magic-mode' : 'adm-magic-mode') || {}).value || 'add') === 'replace';
    const activeCount = Number((proj.magic_link || {}).magic_link_active_count || 0);
    const doCreate = async () => {
      await U.withButtonLock(btn, t('dev.magic_creating_manual', 'Membuat link manual...'), async () => {
        try {
          const res = await Api.apiCall('adminGenerateMagicLink', {
            adminToken: Api.getAdminToken(), projectId: pid, page: page,
            validityHours: validityHours, replaceExisting: replaceExisting
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (!res || !res.ok || !res.magic_token) {
            U.showToast((res && res.error) ? res.error : t('wa.magic_failed', 'Gagal membuat magic link.'));
            return;
          }
          const baseUrl = buildClientPortalUrl(proj, page);
          const sep = baseUrl.indexOf('?') >= 0 ? '&' : '?';
          const url = baseUrl + sep + 'k=' + encodeURIComponent(res.magic_token);
          setSessionMagicLink(pid, { url: url, page: page, expires_at_ms: res.magic_link_expires_at_ms });
          if (res.magic_link) proj.magic_link = res.magic_link;
          renderClientAccessCard(proj);
          renderDevKerja();
          const when = U.formatDateTimeWib(res.magic_link_expires_at_ms, isEn());
          if (res.replaced_magic_link_ver) {
            U.showToast(t('dev.magic_replaced_toast', 'Link manual baru aktif; {count} link lama dicabut.',
              { count: res.replaced_magic_link_count || activeCount }), {
              actionLabel: t('common.undo', 'Urungkan'),
              durationMs: 8000,
              onAction: async () => {
                try {
                  const undo = await Api.apiCall('adminRestoreMagicLink', {
                    adminToken: Api.getAdminToken(), projectId: pid,
                    magicLinkVer: res.replaced_magic_link_ver
                  }, 'POST');
                  if (checkAuthExpiredResponse(undo)) return;
                  if (undo && undo.ok) {
                    if (undo.magic_link) proj.magic_link = undo.magic_link;
                    renderClientAccessCard(proj);
                    renderDevKerja();
                    U.showToast(t('dev.magic_restored_toast', 'Magic link dipulihkan.'));
                  } else {
                    U.showToast((undo && undo.error) ? undo.error : t('dev.magic_restore_failed', 'Link lama sudah tidak bisa dipulihkan.'));
                  }
                } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
              }
            });
          } else {
            U.showToast(t('dev.magic_created_manual', 'Link manual dibuat, berlaku sampai {when}. Salin linknya untuk dikirim.',
              { when: when }), {
              actionLabel: t('dev.copy_magic_btn', 'Salin Link'),
              durationMs: 8000,
              onAction: () => U.copyText(url, t('dev.magic_link_lbl', 'Magic Link Portal'))
            });
          }
        } catch (err) {
          U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
        }
      });
    };
    if (replaceExisting && activeCount > 0) {
      U.openConfirmModal({
        title: t('dev.magic_replace_title', 'Ganti semua link aktif?'),
        desc: t('dev.magic_replace_desc', '{count} link aktif akan dicabut dan hanya link manual baru yang berlaku. Link yang sudah terkirim ke klien langsung berhenti. PIN klien tetap berlaku.', { count: activeCount }),
        okLabel: t('dev.magic_replace_ok', 'Ya, ganti semua'),
        danger: true,
        onConfirm: doCreate
      });
      return;
    }
    await doCreate();
  }
  async function handleRevokeMagicLink(btn) {
    const ov = Api.HubState.adminOverview || {};
    const fromKerja = Boolean(btn && btn.id === 'btn-kerja-revoke-magic');
    const proj = fromKerja ? selectedDevProject()
      : (ov.projects || []).find(x => x.project_id ===
          ((document.getElementById('adm-project-select') || {}).value || ''));
    if (!proj) return;
    const pid = proj.project_id;
    const sessBackup = sessionMagicLinks[pid] || null;
    U.openConfirmModal({
      title: t('dev.magic_revoke_title', 'Cabut Magic Link?'),
      desc: t('dev.magic_revoke_desc', 'Link WhatsApp yang sudah terkirim langsung tidak bisa dipakai lagi, termasuk sesi klien yang masuk lewat link itu. PIN klien tetap berlaku.'),
      okLabel: t('dev.magic_revoke_btn', 'Cabut Link'),
      danger: true,
      onConfirm: async () => {
        await U.withButtonLock(btn, t('dev.magic_revoking', 'Mencabut...'), async () => {
          try {
            const res = await Api.apiCall('adminRevokeMagicLink', {
              adminToken: Api.getAdminToken(), projectId: pid
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (!res || !res.ok) {
              U.showToast((res && res.error) ? res.error : t('dev.magic_revoke_failed', 'Gagal mencabut magic link.'));
              return;
            }
            if (res.magic_link) proj.magic_link = res.magic_link;
            clearSessionMagicLink(pid);
            renderClientAccessCard(proj);
            renderDevKerja();
            U.showToast(t('dev.magic_revoked_toast', 'Magic link dicabut.'), res.magic_link_ver ? {
              actionLabel: t('common.undo', 'Urungkan'),
              durationMs: 8000,
              onAction: async () => {
                try {
                  const undo = await Api.apiCall('adminRestoreMagicLink', {
                    adminToken: Api.getAdminToken(), projectId: pid, magicLinkVer: res.magic_link_ver
                  }, 'POST');
                  if (checkAuthExpiredResponse(undo)) return;
                  if (undo && undo.ok) {
                    if (undo.magic_link) proj.magic_link = undo.magic_link;
                    if (sessBackup) setSessionMagicLink(pid, sessBackup);
                    renderClientAccessCard(proj);
                    renderDevKerja();
                    U.showToast(t('dev.magic_restored_toast', 'Magic link dipulihkan.'));
                  } else {
                    U.showToast((undo && undo.error) ? undo.error : t('dev.magic_restore_failed', 'Link lama sudah tidak bisa dipulihkan.'));
                  }
                } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
              }
            } : undefined);
          } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
        });
      }
    });
  }

  function showGeneratedClientPin(pinValue, projectId) {
    const ov = Api.HubState.adminOverview || {};
    const pid = projectId || (document.getElementById('adm-project-select') && document.getElementById('adm-project-select').value) || '';
    if (pid && pinValue) setSessionPin(pid, pinValue);
    const proj = pid ? (ov.projects || []).find(p => p.project_id === pid) : null;
    if (proj) renderClientAccessCard(proj);
  }

  function renderDeveloperWorkspace(opts) {
    const o = opts || {};
    const preserveForms = Boolean(o.preserveForms);
    const ov = Api.HubState.adminOverview;
    if (!ov) return;
    const s = ov.settings || {};
    const projects = ov.projects || [];
    const blueprints = ov.blueprints || C.DEFAULT_BLUEPRINTS;

    const banner = document.getElementById('dev-backend-upgrade-banner');
    if (banner) {
      const needsUpgrade = Api.HubState.isLiveApi && (!ov.backend_version || !ov.backend_rev || !Array.isArray(ov.leads));
      banner.classList.toggle('hidden', !needsUpgrade);
    }

    const agencyName = s.AGENCY_NAME || C.DEFAULT_AGENCY_NAME;
    const agencyTagline = s.AGENCY_TAGLINE || C.DEFAULT_AGENCY_TAGLINE;
    Api.HubState.agencyName = agencyName;
    Api.HubState.agencyTagline = agencyTagline;
    if (U && typeof U.updateModeOgMeta === 'function') U.updateModeOgMeta('dev', { agencyName });
    U.applyStudioBranding(agencyName, agencyTagline);
    if (U && typeof U.updateLiveGreetings === 'function') U.updateLiveGreetings({ dev: agencyName });
    renderGlobalDevSearchResults();

    const pubReqUrl = buildModeShareUrl('', {});
    document.getElementById('adm-public-request-url').value = pubReqUrl;

    const bpOptionsHtml = blueprints.map(b =>
      '<option value="' + U.escapeHtml(b.blueprint_id) + '">' + U.escapeHtml(b.name) + ' (' + U.escapeHtml(b.blueprint_id) + ')</option>'
    ).join('');
    ['inv-create-bp', 'conv-lead-bp', 'adm-proj-bp', 'bp-edit-select', 'adm-new-project-blueprint'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const prev = el.value;
      el.innerHTML = bpOptionsHtml;
      if (prev && blueprints.some(b => b.blueprint_id === prev)) el.value = prev;
    });
    if (!preserveForms) {
      populateBlueprintEditor(document.getElementById('bp-edit-select').value);
    }

    renderQueueSummary();
    renderLeadsAndInvitesTables();

    const sel = document.getElementById('adm-project-select');
    const allOptsHtml = projects.length
      ? projects.map(p => '<option value="' + U.escapeHtml(p.project_id) + '">' + U.escapeHtml(formatProjectOptionLabel(p)) + '</option>').join('')
      : '<option value="">Belum ada proyek</option>';
    const activePid = refreshAdminProjectSelect(devExplicitProjectId || (sel && sel.value) || '');

    const invProj = document.getElementById('inv-b-project');
    const prevInvProj = (invProj && invProj.value) || activePid || (projects[0] ? projects[0].project_id : '');
    if (invProj) {
      invProj.innerHTML = allOptsHtml;
      if (projects.some(p => p.project_id === prevInvProj)) invProj.value = prevInvProj;
    }

    const invAgreeProj = document.getElementById('inv-agree-project');
    if (invAgreeProj) {
      invAgreeProj.innerHTML = allOptsHtml;
      if (projects.some(p => p.project_id === prevInvProj)) invAgreeProj.value = prevInvProj;
    }

    const invFilter = document.getElementById('inv-filter-project');
    const prevInvFilt = invFilter.value;
    invFilter.innerHTML = '<option value="">Semua Proyek</option>' + (projects.length ? allOptsHtml : '');
    if (prevInvFilt && projects.some(p => p.project_id === prevInvFilt)) invFilter.value = prevInvFilt;

    const subFiltProj = document.getElementById('sub-filter-project');
    const prevSubProj = subFiltProj.value;
    subFiltProj.innerHTML = '<option value="">Semua Proyek</option>' + (projects.length ? allOptsHtml : '');
    if (prevSubProj) subFiltProj.value = prevSubProj;

    const subFiltPage = document.getElementById('sub-filter-page');
    if (subFiltPage.options.length <= 1) {
      subFiltPage.innerHTML = '<option value="">Semua Dokumen</option>' + C.PAGES.map(p => '<option value="' + p.key + '">' + U.escapeHtml(p.label) + '</option>').join('');
    }

    if (!preserveForms) {
      populateAdminProjectForm(activePid);
      populateDevMilestonesForm(activePid);
    } else if (activePid) {
      const activeProj = projects.find(p => p.project_id === activePid) || null;
      if (devMilestonesDirtyPid !== activePid) {
        populateDevMilestonesForm(activePid);
      }
      const pinBadge = document.getElementById('adm-client-pin-status');
      if (pinBadge && activeProj) {
        pinBadge.textContent = activeProj.has_access_pin ? 'PIN Aktif' : 'Belum Diatur';
        pinBadge.className = 'badge ' + (activeProj.has_access_pin ? 'badge-ok' : 'badge-warn');
      }
      const typingWa = (typeof document !== 'undefined' && document.activeElement && document.activeElement.id === 'adm-client-wa')
        ? document.activeElement.value
        : undefined;
      renderClientAccessCard(activeProj, typingWa);
      renderProjectWaActions(activeProj);
      renderDevMarginNotes(activePid);
      renderDevSharedDeliverables(activePid);
      applyDevProposalLockState(activeProj, ov);
    }
    renderDevInvoicesTable();
    renderDevSubmissionsTable();
    renderDevKerja();
    maybeShowDeveloperNotificationPopup(ov);
    const activeInvPid = (invProj && invProj.value) || activePid;
    renderDevPriceAgreementPanel(activeInvPid, { preserveInputs: preserveForms });
    renderInvoiceProjectBalance(activeInvPid);

    if (!preserveForms) {
      document.getElementById('adm-agency-name').value = agencyName;
      document.getElementById('adm-agency-tagline').value = agencyTagline;
      document.getElementById('adm-agency-wa').value = s.AGENCY_WHATSAPP || '';
      const sheetInput = document.getElementById('adm-spreadsheet-url');
      if (sheetInput) sheetInput.value = ov.spreadsheet_url || s.SPREADSHEET_URL || s.SPREADSHEET_ID || '';
      document.getElementById('adm-root-drive-id').value = s.CLIENT_DOCS_ROOT_FOLDER_ID || ov.client_docs_root_folder_id || '';
      const docsRootHint = document.getElementById('adm-docs-root-hint');
      if (docsRootHint) docsRootHint.textContent = (ov.client_docs_root_folder_name || 'Agency Hub Studio \u2014 Proyek & Dokumen Klien') + ((s.CLIENT_DOCS_ROOT_FOLDER_ID || ov.client_docs_root_folder_id) ? '' : ' (dibuat otomatis di My Drive saat dokumen pertama dibuat)');
      const driveHref = U.sanitizeHttpUrl(ov.client_docs_root_url || ov.root_drive_url || '', false) || '#';
      document.getElementById('adm-open-drive-link').href = driveHref;
      const devDriveLink = document.getElementById('adm-open-dev-drive-link');
      if (devDriveLink) devDriveLink.href = U.sanitizeHttpUrl(ov.dev_drive_url || C.ROOT_DRIVE_FOLDER_URL, false) || C.ROOT_DRIVE_FOLDER_URL;
      document.getElementById('adm-public-req-enabled').checked = s.PUBLIC_REQUEST_ENABLED !== false;
      document.getElementById('adm-public-req-passcode').value = '';
      document.getElementById('adm-clear-passcode').checked = false;
      const passBadge = document.getElementById('adm-passcode-status');
      if (passBadge) passBadge.textContent = s.has_public_passcode ? '(Kode Akses Aktif)' : '(Terbuka)';
      document.getElementById('adm-admin-email').value = s.ADMIN_EMAIL || '';
      document.getElementById('adm-resolved-email-hint').textContent = 'Target aktif saat ini: ' + (ov.resolved_admin_email || '-');
      document.getElementById('adm-email-enabled').checked = Boolean(s.EMAIL_ENABLED);
      const noticeBox = document.getElementById('dev-lead-email-notice');
      const noticeText = document.getElementById('dev-lead-email-notice-text');
      if (noticeBox && noticeText) {
        if (s.EMAIL_ENABLED && ov.resolved_admin_email) {
          noticeBox.className = 'alert alert-info';
          noticeText.innerHTML = 'Kiriman form calon klien otomatis masuk ke email: <strong>' + U.escapeHtml(ov.resolved_admin_email) + '</strong>';
        } else {
          noticeBox.className = 'alert alert-warn';
          noticeText.textContent = s.EMAIL_ENABLED
            ? 'Email pengembang belum diatur. Masukkan email Anda di Tab 7 agar form calon klien langsung masuk ke inbox.'
            : 'Notifikasi email pengembang sedang nonaktif. Aktifkan di Tab 7 jika ingin menerima kiriman form calon klien lewat email.';
        }
      }
      document.getElementById('adm-email-client-copy').checked = Boolean(s.EMAIL_CLIENT_COPY);
      document.getElementById('adm-email-on-draft').checked = Boolean(s.EMAIL_ON_DRAFT);
      document.getElementById('adm-tg-token').value = '';
      document.getElementById('adm-clear-tg-token').checked = false;
      const tgBadge = document.getElementById('adm-tg-token-status');
      if (tgBadge) tgBadge.textContent = s.has_telegram_token ? '(Token Tersimpan)' : '(Belum Diatur)';
      document.getElementById('adm-tg-chatid').value = s.TELEGRAM_CHAT_ID || '';
      document.getElementById('adm-tg-enabled').checked = Boolean(s.TELEGRAM_ENABLED);
      document.getElementById('adm-tg-on-draft').checked = Boolean(s.TELEGRAM_ON_DRAFT);
      document.getElementById('adm-max-mb').value = s.MAX_UPLOAD_MB || 15;
      const clientNums = U.clientNumbers(s);
      document.getElementById('adm-sla-response').value = clientNums.sla_response_business_days;
      document.getElementById('adm-sla-review').value = clientNums.sla_review_business_days;
      document.getElementById('adm-proposal-validity').value = clientNums.proposal_validity_days;
      document.getElementById('adm-client-session-hours').value = clientNums.client_session_max_hours;
      document.getElementById('adm-stale-threshold').value = clientNums.stale_threshold_business_days;
      document.getElementById('adm-magic-link-days').value = clientNums.magic_link_validity_days;
      U.addonCatalog().forEach(def => {
        const el = document.getElementById('adm-addon-price-' + def.key);
        if (el) el.value = Math.max(0, Math.round(Number(s[def.setting]) || 0));
      });
      const aboutIdEl = document.getElementById('adm-document-about-id');
      if (aboutIdEl) aboutIdEl.value = s.DOCUMENT_ABOUT_ID || '';
      const aboutEnEl = document.getElementById('adm-document-about-en');
      if (aboutEnEl) aboutEnEl.value = s.DOCUMENT_ABOUT_EN || '';
      const prefixEl = document.getElementById('adm-document-prefix');
      if (prefixEl) prefixEl.value = s.DOCUMENT_NUMBER_PREFIX || 'SA';
      const safetyIdEl = document.getElementById('adm-payment-safety-id');
      if (safetyIdEl) safetyIdEl.value = s.PAYMENT_SAFETY_ID || '';
      const safetyEnEl = document.getElementById('adm-payment-safety-en');
      if (safetyEnEl) safetyEnEl.value = s.PAYMENT_SAFETY_EN || '';
      const greetIdEl = document.getElementById('adm-wa-greeting-id');
      if (greetIdEl) greetIdEl.value = s.WA_GREETING_NAME_ID || 'Bapak/Ibu';
      const greetEnEl = document.getElementById('adm-wa-greeting-en');
      if (greetEnEl) greetEnEl.value = s.WA_GREETING_NAME_EN || 'Mr/Mrs';
      renderWaTemplateSettings(s);

      const bankDef = getDeveloperBankDefault();
      document.getElementById('adm-bank-name').value = bankDef.bank || '';
      document.getElementById('adm-bank-acc').value = bankDef.account_no || '';
      document.getElementById('adm-bank-holder').value = bankDef.holder_name || '';
      document.getElementById('adm-bank-qris').value = bankDef.qris_url || '';
      document.getElementById('adm-bank-notes').value = bankDef.notes || '';
      if (!document.getElementById('inv-b-bank').value && bankDef.bank) prefillInvoiceBuilderBank(bankDef);
    }

    const safeSheetUrl = U.sanitizeHttpUrl(ov.spreadsheet_url || (s && s.SPREADSHEET_URL) || '', false);
    ['adm-open-sheet-link', 'adm-settings-open-sheet-link'].forEach(linkId => {
      const linkEl = document.getElementById(linkId);
      if (!linkEl) return;
      if (safeSheetUrl) {
        linkEl.href = safeSheetUrl;
        linkEl.classList.remove('hidden');
      } else {
        linkEl.classList.add('hidden');
      }
    });
    if (preserveForms) renderWaTemplateSettings(null);
    document.getElementById('adm-gas-url').value = Api.getApiUrl();
  }

  function renderTableEmptyRow(tbody, colSpan, opts) {
    tbody.innerHTML = '<tr><td colspan="' + colSpan + '"><div class="table-empty-slot"></div></td></tr>';
    const slot = tbody.querySelector('.table-empty-slot');
    if (slot) U.renderEmptyState(slot, opts);
  }

  function renderLeadsAndInvitesTables() {
    const ov = Api.HubState.adminOverview || {};
    const allLeads = ov.leads || [];
    const fStatus = (document.getElementById('lead-filter-status').value || '').toUpperCase();
    // Stale dulu, lalu NEW tertua, lalu sisanya; CONVERTED/ARCHIVED di bawah.
    const leads = allLeads.filter(l => !fStatus || l.status === fStatus).slice().sort((a, b) => {
      const ia = leadStaleInfo(a); const ib = leadStaleInfo(b);
      if (ia.isStale !== ib.isStale) return ia.isStale ? -1 : 1;
      const rank = s => (s === 'NEW' ? 0 : (s === 'CONVERTED' ? 2 : (s === 'ARCHIVED' ? 3 : 1)));
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      const ageDiff = (ib.age || 0) - (ia.age || 0);
      if (ageDiff) return ageDiff;
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });

    const leadsBody = document.getElementById('adm-leads-tbody');
    if (!leads.length) {
      if (fStatus && allLeads.length) {
        renderTableEmptyRow(leadsBody, 6, {
          title: 'Tidak ada permintaan pada status ini',
          desc: 'Coba ubah atau reset filter status untuk melihat seluruh permintaan masuk.',
          actionLabel: 'Reset Filter',
          onAction: () => {
            document.getElementById('lead-filter-status').value = '';
            renderLeadsAndInvitesTables();
          }
        });
      } else {
        renderTableEmptyRow(leadsBody, 6, {
          title: 'Belum ada permintaan proyek masuk',
          desc: 'Bagikan tautan umum atau buat tautan undangan privat di atas agar calon klien dapat mengisi brief awal.'
        });
      }
    } else {
      leadsBody.innerHTML = leads.map(l => {
        const stCls = l.status === 'CONVERTED' ? 'badge-ok' : (l.status === 'NEW' ? 'badge-dark' : (l.status === 'ARCHIVED' ? 'badge-neutral' : 'badge-warn'));
        const isCustom = l.blueprint_id === 'CUSTOM_BLANK' || Boolean(l.payload && l.payload.is_custom_service);
        const stale = leadStaleInfo(l);
        const qual = leadQualification(l);
        const ageHint = (l.status === 'NEW' && stale.age !== null)
          ? '<br><span class="hint">' + U.escapeHtml((isEn() ? 'Age: ' : 'Umur: ') + stale.age + (isEn() ? ' business day(s)' : ' hari kerja')) + '</span>'
          : '';
        const missingHint = (l.status === 'NEW' && qual.missing.length)
          ? '<br><span class="hint">' + U.escapeHtml((isEn() ? 'Missing: ' : 'Kurang: ') + qual.missing.join(', ')) + '</span>'
          : '';
        return '<tr>' +
          '<td data-label="Tiket"><code class="tabular-nums">' + U.escapeHtml(l.request_id) + '</code><br><span class="hint">' + U.escapeHtml(l.created_at) + '</span>' + ageHint + '</td>' +
          '<td data-label="Calon Klien"><strong>' + U.escapeHtml(l.client_name) + '</strong>' + (l.company_name ? '<br>' + U.escapeHtml(l.company_name) : '') + '<br><span class="hint">WA: ' + U.escapeHtml(l.client_wa) + (l.client_email ? (' | ' + U.escapeHtml(l.client_email)) : '') + '</span>' + missingHint + '</td>' +
          '<td data-label="Layanan &amp; Anggaran"><strong>' + U.escapeHtml(l.project_type) + '</strong>' + (isCustom ? ' <span class="badge badge-warn">Kustom</span>' : '') + '<br><span class="hint">Target: ' + U.escapeHtml(U.formatDateDisplay(l.target_deadline, 'Discovery Brief')) + (l.budget_range ? (' | ' + U.escapeHtml(l.budget_range)) : '') + '</span></td>' +
          '<td data-label="Ringkasan Kebutuhan"><span class="hint" style="white-space:pre-line;">' + U.escapeHtml((l.brief_summary || '').slice(0, 140)) + '</span></td>' +
          '<td data-label="Status"><span class="badge ' + stCls + '">' + U.escapeHtml(U.translateStatusLabel(l.status)) + '</span>' +
            staleBadgeHtml(stale) + leadQualificationBadgeHtml(l) +
            (l.converted_project_id ? '<br><span class="hint">-&gt; <code>' + U.escapeHtml(l.converted_project_id) + '</code></span>' : '') +
          '</td>' +
          '<td data-label="Aksi"><div class="actions-row">' +
            '<button type="button" class="btn btn-sm" data-inspect-lead="' + U.escapeHtml(l.request_id) + '">Detail</button>' +
            (!l.converted_project_id
              ? '<button type="button" class="btn btn-sm btn-primary" data-open-convert-lead="' + U.escapeHtml(l.request_id) + '">Jadikan Proyek</button>'
              : '<button type="button" class="btn btn-sm" data-jump-project="' + U.escapeHtml(l.converted_project_id) + '">Buka Proyek</button>') +
            '<button type="button" class="btn btn-sm btn-danger" data-del-lead="' + U.escapeHtml(l.request_id) + '">' + U.escapeHtml(t('common.remove', 'Hapus')) + '</button>' +
          '</div></td>' +
        '</tr>';
      }).join('');
    }

    const invites = ov.invites || [];
    const invBody = document.getElementById('adm-invites-tbody');
    if (!invites.length) {
      renderTableEmptyRow(invBody, 5, {
        title: 'Belum ada tautan undangan privat',
        desc: 'Gunakan formulir di atas untuk membuat undangan bertoken acak bagi calon klien tertentu.'
      });
    } else {
      invBody.innerHTML = invites.map(iv => {
        const tok = iv.invite_token || iv.invite_code;
        const pinCode = iv.invite_pin || ''; // PINV2: raw PIN only shown once at creation
        const hasPin = Boolean(pinCode || iv.has_invite_pin);
        const invUrl = buildUrl({ invite: tok, pin: pinCode });
        const stCls = iv.status === 'USED' ? 'badge-ok' : (iv.status === 'EXPIRED' ? 'badge-err' : 'badge-dark');
        const waMsg = U.formatWaMessage(isEn()
          ? ['Hi ' + U.waGreetingName(iv.prospect_name, true, ov.settings) + ', please complete your project brief here.',
             '', 'Brief link:', invUrl,
             pinCode ? '' : null,
             pinCode ? 'Invitation PIN:' : null,
             pinCode || (hasPin ? 'Your invitation PIN is sent separately.' : null),
             '', 'Just message me here if you have any questions.'
            ].filter(x => x !== null).join('\n')
          : ['Halo ' + U.waGreetingName(iv.prospect_name, false, ov.settings) + ', brief proyeknya bisa dilengkapi di sini ya.',
             '', 'Link brief:', invUrl,
             pinCode ? '' : null,
             pinCode ? 'PIN undangan:' : null,
             pinCode || (hasPin ? 'PIN undangannya dikirim terpisah ya.' : null),
             '', 'Kalau ada yang mau ditanyakan, chat aja ya.'
            ].filter(x => x !== null).join('\n'));
        const waHref = U.sanitizeHttpUrl('https://wa.me/?text=' + encodeURIComponent(waMsg), false);
        return '<tr>' +
          '<td data-label="Kode"><code class="tabular-nums">' + U.escapeHtml(iv.invite_code) + '</code>' + (pinCode ? ' <span class="badge badge-dark tabular-nums">PIN: ' + U.escapeHtml(pinCode) + '</span>' : (hasPin ? ' <span class="badge badge-dark">PIN tersimpan (hash)</span>' : '')) + '</td>' +
          '<td data-label="Calon Klien"><strong>' + U.escapeHtml(iv.prospect_name || '-') + '</strong><br><span class="hint">' + U.escapeHtml(iv.prospect_wa || iv.prospect_email || '') + '</span></td>' +
          '<td data-label="Paket"><code>' + U.escapeHtml(iv.preset_blueprint_id) + '</code></td>' +
          '<td data-label="Status"><span class="badge ' + stCls + '">' + U.escapeHtml(U.translateStatusLabel(iv.status)) + '</span></td>' +
          '<td data-label="Aksi"><div class="actions-row">' +
            '<button type="button" class="btn btn-sm" data-copy-url="' + U.escapeHtml(invUrl) + '" data-copy-lbl="Tautan Undangan">Salin Tautan</button>' +
            (waHref ? '<a href="' + U.escapeHtml(waHref) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Kirim WA</a>' : '') +
            '<button type="button" class="btn btn-sm" data-edit-invite="' + U.escapeHtml(iv.invite_code) + '">' + U.escapeHtml(t('common.edit', 'Edit')) + '</button>' +
            '<button type="button" class="btn btn-sm btn-danger" data-del-invite="' + U.escapeHtml(iv.invite_code) + '">' + U.escapeHtml(t('common.remove', 'Hapus')) + '</button>' +
          '</div></td>' +
        '</tr>';
      }).join('');
    }
  }


  // Daftar hasil pekerjaan bersama (pengembang + klien): satu daftar,
  // tampil sama di dua sisi, hapus hanya item sendiri, tersinkron
  // otomatis lewat auto-sync tanpa memuat ulang halaman.
  function sharedDeliverablesOfProject(proj) {
    const items = (proj && proj.project_config && Array.isArray(proj.project_config.shared_deliverables))
      ? proj.project_config.shared_deliverables : [];
    return items.filter(it => it && it.id && it.name);
  }

  function renderDevSharedDeliverables(projectId) {
    const listEl = document.getElementById('adm-shared-list');
    if (!listEl) return;
    const ov = Api.HubState.adminOverview || {};
    const proj = (ov.projects || []).find(p => p.project_id === projectId) || null;
    const cfg = (proj && proj.project_config) || {};
    const items = sharedDeliverablesOfProject(proj);
    const famLabel = U.familyDeliverableLabel ? U.familyDeliverableLabel(cfg.family, isEn()) : (isEn() ? 'Deliverables' : 'Hasil Pekerjaan');
    const titleEl = document.getElementById('adm-shared-title');
    if (titleEl) titleEl.textContent = (isEn() ? 'Shared List: ' : 'Daftar Bersama: ') + famLabel + (isEn() ? ' Not Written in the Form Yet' : ' Belum Tertulis di Form');
    const labelEl = document.getElementById('adm-shared-label');
    if (labelEl) labelEl.textContent = famLabel + (isEn() ? ' Not Written Yet' : ' yang Belum Tertulis');
    const input = document.getElementById('adm-shared-input');
    if (input && U.familyDeliverablePlaceholder) input.placeholder = U.familyDeliverablePlaceholder(cfg.family, isEn());
    const countEl = document.getElementById('adm-shared-count');
    if (countEl) countEl.textContent = String(items.length);
    if (!proj) {
      listEl.innerHTML = '<div class="hint">' + U.escapeHtml(isEn() ? 'Select a project first.' : 'Pilih proyek dulu.') + '</div>';
      return;
    }
    if (!items.length) {
      listEl.innerHTML = '<div class="hint">' + U.escapeHtml(isEn()
        ? 'No shared items yet. Add agreed deliverables that are not written in the form yet; the client sees the same list.'
        : 'Belum ada item bersama. Tambahkan hasil yang sudah disepakati tetapi belum tertulis di form; klien melihat daftar yang sama.') + '</div>';
      return;
    }
    listEl.innerHTML = items.map(it => {
      const byClient = it.added_by === 'client';
      const byLabel = byClient
        ? (isEn() ? 'Added by client' : 'Ditambah klien')
        : (isEn() ? 'Added by Sigit' : 'Ditambah Sigit');
      const delBtn = !byClient
        ? '<button type="button" class="btn btn-sm btn-danger shared-deliv-del" data-adm-shared-del="' + U.escapeHtml(it.id) + '">' + U.escapeHtml(isEn() ? 'Delete' : 'Hapus') + '</button>'
        : '';
      return '<div class="shared-deliv-item">' +
        '<span class="shared-deliv-name">' + U.escapeHtml(it.name) + '</span>' +
        '<span class="shared-deliv-badges">' +
          '<span class="badge badge-warn">' + U.escapeHtml(isEn() ? 'Not written in the form yet' : 'Belum tertulis di form') + '</span>' +
          '<span class="badge badge-neutral">' + U.escapeHtml(byLabel) + '</span>' +
          delBtn +
        '</span></div>';
    }).join('');
  }

  async function addSharedDeliverableDev(restoreItem, triggerBtn) {
    const pid = document.getElementById('adm-project-select').value;
    if (!pid) { U.showToast(isEn() ? 'Select a project first.' : 'Pilih proyek dulu.'); return; }
    const input = document.getElementById('adm-shared-input');
    const name = restoreItem ? restoreItem.name : String((input && input.value) || '').trim();
    if (name.length < 3) {
      U.showToast(isEn() ? 'Write the deliverable name first (min. 3 characters).' : 'Tulis dulu nama hasil pekerjaannya (minimal 3 karakter).');
      if (input) input.focus();
      return;
    }
    const btn = triggerBtn || document.getElementById('btn-adm-add-shared-deliv');
    try {
      const res = await U.withButtonLock(btn, isEn() ? 'Adding...' : 'Menambah...', () => Api.apiCall('addSharedDeliverable', {
        adminToken: Api.getAdminToken(),
        projectId: pid,
        name,
        restoreId: restoreItem ? restoreItem.id : ''
      }, 'POST'));
      if (checkAuthExpiredResponse(res)) return;
      if (!res || !res.ok) {
        U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to add deliverable.' : 'Gagal menambahkan hasil pekerjaan.'));
        return;
      }
      if (input && !restoreItem) input.value = '';
      await loadAdminOverview({ preserveForms: true, silent: true });
      renderDevSharedDeliverables(pid);
      U.showToast(isEn()
        ? ('Added "' + name + '". The client sees the same list automatically.')
        : ('"' + name + '" ditambahkan. Klien melihat daftar yang sama secara otomatis.'));
    } catch (err) {
      U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
    }
  }

  async function deleteSharedDeliverableDev(itemId, triggerBtn) {
    const pid = document.getElementById('adm-project-select').value;
    const ov = Api.HubState.adminOverview || {};
    const proj = (ov.projects || []).find(p => p.project_id === pid) || null;
    const item = sharedDeliverablesOfProject(proj).find(x => x.id === itemId);
    if (!pid || !item) return;
    await U.openConfirmModal({
      title: isEn() ? 'Delete this deliverable?' : 'Hapus hasil pekerjaan ini?',
      desc: isEn()
        ? ('"' + item.name + '" will be removed from the shared list for you and the client. You can undo right after.')
        : ('"' + item.name + '" akan dihapus dari daftar bersama untuk kamu dan klien. Masih bisa diurungkan setelahnya.'),
      okLabel: isEn() ? 'Yes, delete' : 'Ya, hapus',
      danger: true,
      onConfirm: async () => {
        try {
          const res = await U.withButtonLock(triggerBtn, isEn() ? 'Deleting...' : 'Menghapus...', () => Api.apiCall('deleteSharedDeliverable', {
            adminToken: Api.getAdminToken(),
            projectId: pid,
            itemId
          }, 'POST'));
          if (checkAuthExpiredResponse(res)) return;
          if (!res || !res.ok) {
            U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete.' : 'Gagal menghapus.'));
            return;
          }
          await loadAdminOverview({ preserveForms: true, silent: true });
          renderDevSharedDeliverables(pid);
          U.showToast(
            isEn() ? ('"' + item.name + '" deleted.') : ('"' + item.name + '" dihapus.'),
            { actionLabel: isEn() ? 'Undo' : 'Urungkan', durationMs: 8000, onAction: () => addSharedDeliverableDev(item, null) }
          );
        } catch (err) {
          U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
        }
      }
    });
  }

  function renderDevMarginNotes(projectId) {
    const listEl = document.getElementById('adm-margin-notes-list');
    if (!listEl) return;
    const ov = Api.HubState.adminOverview || {};
    const proj = (ov.projects || []).find(p => p.project_id === projectId);
    const notes = (proj && Array.isArray(proj.margin_notes)) ? proj.margin_notes : ((proj && proj.project_config && Array.isArray(proj.project_config.margin_notes)) ? proj.project_config.margin_notes : []);
    if (!notes.length) {
      listEl.innerHTML = '<div class="hint">' + (isEn() ? 'No field notes recorded for this project yet.' : 'Belum ada catatan lapangan tersimpan untuk proyek ini.') + '</div>';
      return;
    }
    const tagChoices = [
      { v: 'KESEPAKATAN', l: t('dev.tag_agreement', 'KESEPAKATAN') },
      { v: 'CATATAN', l: t('dev.tag_note', 'CATATAN') },
      { v: 'REVISI', l: t('dev.tag_revision', 'REVISI') },
      { v: 'PENTING', l: t('dev.tag_important', 'PENTING') },
      { v: 'GARANSI', l: t('dev.tag_warranty', 'GARANSI') }
    ];
    listEl.innerHTML = notes.map(n => {
      const nid = String(n.id || n.note_id || '');
      const isEditing = Boolean(editingMarginNoteId && editingMarginNoteId === nid);
      const editHtml = isEditing
        ? '<div class="inline-edit-panel">' +
            '<div class="grid-3" style="margin-bottom:8px;">' +
              '<div class="field"><label for="adm-note-edit-tag-' + U.escapeHtml(nid) + '">' + U.escapeHtml(t('dev.note_tag_lbl', 'Label Stempel')) + '</label>' +
                '<select id="adm-note-edit-tag-' + U.escapeHtml(nid) + '">' +
                  tagChoices.map(tc => '<option value="' + tc.v + '"' + ((n.tag || 'CATATAN') === tc.v ? ' selected' : '') + '>' + U.escapeHtml(tc.l) + '</option>').join('') +
                '</select>' +
              '</div>' +
              '<div class="field col-span-2"><label for="adm-note-edit-text-' + U.escapeHtml(nid) + '">' + U.escapeHtml(t('dev.note_text_lbl', 'Isi Catatan Lapangan')) + '</label>' +
                '<input type="text" id="adm-note-edit-text-' + U.escapeHtml(nid) + '" value="' + U.escapeHtml(n.text || '') + '" maxlength="400">' +
              '</div>' +
            '</div>' +
            '<div class="actions-row">' +
              '<button type="button" class="btn btn-sm btn-primary" data-save-proj-note="' + U.escapeHtml(nid) + '">' + U.escapeHtml(t('common.save_changes', 'Simpan Perubahan')) + '</button>' +
              '<button type="button" class="btn btn-sm" data-cancel-proj-note="' + U.escapeHtml(nid) + '">' + U.escapeHtml(t('common.cancel', 'Batal')) + '</button>' +
            '</div>' +
          '</div>'
        : '';
      return '<div class="margin-note-item">' +
        '<div class="margin-note-meta">' +
          '<span class="badge badge-neutral">' + U.escapeHtml(n.tag || 'CATATAN') + '</span>' +
          '<span>' + U.escapeHtml(n.author || 'Studio') + (n.created_at ? ' | ' + U.escapeHtml(n.created_at) : '') + '</span>' +
          '<div class="actions-row" style="margin-left:auto;">' +
            '<button type="button" class="btn btn-sm" data-edit-proj-note="' + U.escapeHtml(nid) + '">' + U.escapeHtml(t('common.edit', 'Edit')) + '</button>' +
            '<button type="button" class="btn btn-sm btn-danger" data-del-proj-note="' + U.escapeHtml(nid) + '">' + U.escapeHtml(t('common.remove', 'Hapus')) + '</button>' +
          '</div>' +
        '</div>' +
        '<div style="white-space:pre-wrap; width:100%;">' + U.escapeHtml(n.text || '') + '</div>' +
        editHtml +
      '</div>';
    }).join('');
  }

  function parseDriveFolderId(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const m = s.match(/\/folders\/([a-zA-Z0-9_-]{10,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    if (m) return m[1];
    if (/^[a-zA-Z0-9_-]{10,}$/.test(s)) return s;
    return '';
  }

  function updateProjectDriveFolderUI(rawVal) {
    const btn = document.getElementById('btn-open-project-drive');
    const hint = document.getElementById('adm-drive-folder-hint');
    const val = String(rawVal || '').trim();
    const fid = parseDriveFolderId(val);
    const isMock = Boolean(fid && /^mock_/i.test(fid));
    if (btn) {
      if (fid && !isMock) {
        btn.href = U.sanitizeHttpUrl('https://drive.google.com/drive/folders/' + encodeURIComponent(fid), false);
        btn.classList.remove('hidden');
      } else {
        btn.href = '#';
        btn.classList.add('hidden');
      }
    }
    if (hint) {
      if (isMock) {
        hint.textContent = (isEn() ? 'Local mock folder ID: ' : 'ID folder mode lokal: ') + fid;
      } else if (fid) {
        hint.textContent = t('dev.drive_folder_hint_set', isEn() ? 'Client uploads & subfolders go directly inside this Drive folder.' : 'Upload klien & subfolder otomatis diarahkan ke folder Drive ini.');
      } else if (val) {
        hint.textContent = isEn() ? 'Enter a valid Google Drive folder URL or ID.' : 'Masukkan URL atau ID folder Google Drive yang valid.';
      } else {
        hint.textContent = t('dev.drive_folder_hint_auto', isEn() ? 'Leave blank to auto-create the project folder in 02_Active_Projects.' : 'Kosongkan agar sistem membuat folder proyek otomatis di 02_Active_Projects.');
      }
    }
  }


  /* --- Dokumen Klien: pratinjau, PDF Drive berversi, WA dokumen --- */
  function devDocInvoices(proj) {
    const ov = Api.HubState.adminOverview || {};
    return (ov.invoices || []).filter(x => proj && x.project_id === proj.project_id);
  }
  function devDocDefs(proj) {
    const invs = devDocInvoices(proj);
    const latestInv = invs.filter(x => String(x.status || '').toUpperCase() !== 'VOID')
      .slice().sort((a, b) => String(b.issue_date || b.created_at || '').localeCompare(String(a.issue_date || a.created_at || '')))[0] || null;
    const paidInv = invs.filter(x => String(x.status || '').toUpperCase() === 'PAID')
      .slice().sort((a, b) => String(b.paid_at || '').localeCompare(String(a.paid_at || '')))[0] || null;
    const cfg = (proj && proj.project_config) || {};
    const chk = cfg.checklists || {};
    const hasUat = (Array.isArray(chk.uat_cases) && chk.uat_cases.length) ||
      (Array.isArray(chk.uat_design) && chk.uat_design.length);
    return [
      { kind: 'proposal', invoice: null, disabled: '' },
      { kind: 'invoice', invoice: latestInv, disabled: latestInv ? '' : t('dev.doc_disabled_invoice', 'Belum ada invoice untuk proyek ini') },
      { kind: 'kwitansi', invoice: paidInv, disabled: paidInv ? '' : t('dev.doc_disabled_kwitansi', 'Belum ada invoice lunas') },
      { kind: 'sla', invoice: null, disabled: '' },
      { kind: 'bast', invoice: null, disabled: '' },
      { kind: 'summary', invoice: null, disabled: '' },
      { kind: 'onesheet', invoice: null, disabled: '' },
      { kind: 'uat', invoice: null, disabled: hasUat ? '' : t('dev.doc_disabled_uat', 'Checklist UAT belum ada untuk layanan ini') }
    ];
  }
  function generatedDocsFor(proj, def) {
    return ((proj && proj.project_config && proj.project_config.generated_documents) || [])
      .filter(d => d.kind === def.kind &&
        (def.kind !== 'invoice' && def.kind !== 'kwitansi' ||
          (def.invoice && (d.invoice_no === def.invoice.invoice_no || d.doc_no === def.invoice.invoice_no))))
      .slice().sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0));
  }
  function latestGeneratedDoc(proj, def) {
    return generatedDocsFor(proj, def)[0] || null;
  }
  function renderDocVersionHistory(proj, def) {
    const docs = generatedDocsFor(proj, def);
    if (!docs.length) return '';
    const rows = docs.map(meta => {
      const shareState = t('dev.doc_share_' + meta.sharing, meta.sharing || '');
      const safeMetaUrl = U.sanitizeHttpUrl(meta.drive_url || '');
      return '<div class="doc-center-row">' +
        '<div class="doc-center-main"><span class="badge ' + (meta.superseded_by ? 'badge-warn' : 'badge-ok') + '">v' + U.escapeHtml(meta.version) +
          (meta.superseded_by ? ' · ' + U.escapeHtml(t('dev.doc_superseded_badge', 'digantikan v{v}', { v: meta.superseded_by })) : '') + '</span>' +
            '<span class="doc-center-title">' + U.escapeHtml(meta.file_name || meta.doc_no || '') + '</span></div>' +
          '<div class="doc-center-meta">' + U.escapeHtml(
            t('dev.doc_version', 'Versi {v} · {when} · {folder}',
              { v: meta.version, when: meta.generated_at || '-', folder: meta.folder_name || '' }) +
            ' · ' + t('dev.doc_sharing_state', 'Berbagi: {state}', { state: shareState }) +
            (meta.revision_reason ? ' · ' + t('dev.doc_reason_lbl', 'Alasan revisi: {reason}', { reason: meta.revision_reason }) : '')) + '</div>' +
          '<div class="doc-center-actions">' +
            (safeMetaUrl
              ? '<a class="btn btn-sm" href="' + U.escapeHtml(safeMetaUrl) + '" target="_blank" rel="noopener noreferrer">' +
                  U.escapeHtml(t('dev.doc_open_drive', 'Buka di Drive')) + '</a>' +
                '<button type="button" class="btn btn-sm" data-copy-url="' + U.escapeHtml(safeMetaUrl) +
                  '" data-copy-lbl="' + U.escapeHtml(t('dev.doc_copy_link', 'Salin Link Drive')) + '">' +
                  U.escapeHtml(t('dev.doc_copy_link', 'Salin Link Drive')) + '</button>'
              : '') +
          (meta.sharing !== 'private'
            ? '<button type="button" class="btn btn-sm btn-danger" data-doc-revoke="' + U.escapeHtml(meta.id) + '">' +
                U.escapeHtml(t('dev.doc_revoke', 'Cabut Berbagi')) + '</button>'
            : '') +
        '</div></div>';
    }).join('');
    return '<details class="doc-version-history"><summary>' +
      U.escapeHtml(t('dev.doc_history', 'Riwayat versi ({n})', { n: docs.length })) + '</summary>' +
      '<p class="hint">' + U.escapeHtml(t('dev.doc_history_hint', 'Semua versi tersimpan; cabut berbagi bisa per versi. Portal klien hanya menampilkan versi terbaru.')) + '</p>' +
      rows + '</details>';
  }
  function buildDevDocumentModel(proj, preview, invoice, opts) {
    const ov = Api.HubState.adminOverview || {};
    const s = ov.settings || {};
    const p = preview && preview.ok ? preview : {};
    const cfg = Object.assign({}, proj.project_config || {}, p.project_config || {});
    // Metadata dokumen terbaru selalu dari overview agar status tidak basi.
    cfg.generated_documents = (proj.project_config && proj.project_config.generated_documents) || cfg.generated_documents || [];
    return {
      en: U.projectLanguageOf(proj) === 'en',
      agency_name: p.agency_name || s.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
      agency_tagline: p.agency_tagline || s.AGENCY_TAGLINE || '',
      document_about_id: p.document_about_id || s.DOCUMENT_ABOUT_ID || '',
      document_about_en: p.document_about_en || s.DOCUMENT_ABOUT_EN || '',
      document_number_prefix: p.document_number_prefix || s.DOCUMENT_NUMBER_PREFIX || 'SA',
      payment_safety_id: p.payment_safety_id || s.PAYMENT_SAFETY_ID || '',
      payment_safety_en: p.payment_safety_en || s.PAYMENT_SAFETY_EN || '',
      agency_whatsapp: p.agency_whatsapp || s.AGENCY_WHATSAPP || '',
      project_id: proj.project_id,
      client_name: p.client_name || proj.client_name,
      brand_name: p.brand_name || getProjectEffectiveBrand(proj),
      client_email: p.client_email || proj.client_email,
      commercial: p.commercial || U.resolveStudioCommercial(proj.commercial,
        s.AGENCY_NAME || C.DEFAULT_AGENCY_NAME, s.AGENCY_WHATSAPP || ''),
      project_config: cfg,
      milestones: p.milestones || proj.milestones,
      review_status: p.review_status || proj.review_status || {},
      latest_states: p.latest_states || {},
      assets: p.assets || (ov.assets || []).filter(a => a.project_id === proj.project_id),
      invoices: devDocInvoices(proj),
      invoice: invoice || null,
      developer_bank: p.developer_bank || getDeveloperBankDefault(),
      client_numbers: p.client_numbers || U.clientNumbers(s),
      margin_notes: p.margin_notes || proj.margin_notes || cfg.margin_notes || [],
      live_url: ((proj.milestones || {}).urls || {}).live || cfg.live_url || '',
      warranty_end_date: cfg.warranty_end_date || '',
      warranty_na: Boolean(U.normalizeRenewalNa(cfg.renewal_na, cfg).warranty),
      generated_at: (opts && opts.fingerprint) ? '2000-01-01T00:00:00.000Z' : '',
      verify_token: (opts && opts.fingerprint) ? 'FingerprintVerifyToken123456' : '',
      updated_at: p.updated_at || proj.updated_at || ''
    };
  }
  async function fetchDevDocument(proj, def, opts) {
    let preview = null;
    try {
      const res = await Api.apiCall('adminPreviewPortal', {
        adminToken: Api.getAdminToken(), projectId: proj.project_id
      }, 'POST');
      if (checkAuthExpiredResponse(res)) return null;
      if (res && res.ok) preview = res;
    } catch (e) { preview = null; }
    return U.buildPrintDocument(def.kind, buildDevDocumentModel(proj, preview, def.invoice, opts));
  }

  function devHandoverCheck(proj) {
    const ov = Api.HubState.adminOverview || {};
    return U.evaluateDocumentHandover({
      project: proj,
      invoices: devDocInvoices(proj),
      submissions: ov.submissions || [],
      proposalFinalized: isDevProjectProposalLocked(proj, ov)
    });
  }
  function devHandoverStatusText(status) {
    const map = {
      safe: ['dev.handover_safe', 'Aman'],
      not_applicable: ['dev.handover_na', 'Tidak berlaku'],
      not_made: ['dev.handover_not_made', 'PDF belum dibuat'],
      not_approved: ['dev.handover_not_approved', 'Belum disetujui/terkirim final'],
      unpaid: ['dev.handover_unpaid', 'Belum lunas'],
      no_invoice: ['dev.handover_no_invoice', 'Invoice belum ada'],
      pending_resend: ['dev.handover_pending', 'Versi baru belum dikonfirmasi kirim ulang'],
      missing_link: ['dev.handover_missing_link', 'Link Drive belum ada'],
      private: ['dev.handover_private', 'Berbagi masih privat']
    };
    const item = map[status] || map.not_made;
    return t(item[0], item[1]);
  }
  function renderDevHandoverPanel(proj, labels) {
    const check = devHandoverCheck(proj);
    const ho = (proj.project_config && proj.project_config.document_handover) || null;
    const currentIds = check.documents.map(d => d.id + ':v' + d.version).join('|');
    const packageIds = ho ? (ho.documents || []).map(d => d.document_id + ':v' + d.version).join('|') : '';
    const stalePackage = Boolean(ho && check.allSafe && currentIds !== packageIds);
    const rows = check.items.map(item => {
      const doc = item.document;
      return '<div class="handover-check-row">' +
        '<span class="handover-check-name">' + U.escapeHtml(labels[item.kind] || item.kind) +
          (doc ? ' <span class="hint">v' + U.escapeHtml(doc.version) + '</span>' : '') + '</span>' +
        '<span class="badge ' + (item.safe ? 'badge-ok' : 'badge-warn') + '">' +
          U.escapeHtml(devHandoverStatusText(item.status)) + '</span></div>';
    }).join('');
    const previewDocs = ho && !stalePackage ? (ho.documents || []) : check.documents;
    const preview = previewDocs.length
      ? '<details class="doc-version-history"><summary>' +
          U.escapeHtml(t('dev.handover_preview', 'Pratinjau isi paket ({n} dokumen)', { n: previewDocs.length })) +
        '</summary><ol class="handover-preview-list">' + previewDocs.map(d =>
          '<li>' + U.escapeHtml((d.file_name || d.title || d.kind) + ' · v' + d.version) + '</li>').join('') +
        '</ol></details>' : '';
    const history = ho && Array.isArray(ho.history) && ho.history.length
      ? '<details class="doc-version-history"><summary>' +
          U.escapeHtml(t('dev.handover_history', 'Riwayat serah terima ({n})', { n: ho.history.length })) +
        '</summary><div class="handover-history">' + ho.history.slice().reverse().map(h =>
          '<div class="doc-center-meta">' + U.escapeHtml([h.at, h.event, h.actor, h.note].filter(Boolean).join(' · ')) + '</div>').join('') +
        '</div></details>' : '';
    const safeFolderUrl = ho ? U.sanitizeHttpUrl(ho.folder_url || '') : '';
    const stateText = !ho
      ? (check.allSafe
          ? t('dev.handover_ready', 'Semua dokumen aman. Paket final siap dibuat.')
          : t('dev.handover_blocked', '{safe}/{total} aman. Tombol serah terima aktif setelah semua aman.',
              { safe: check.safeCount, total: check.totalCount }))
      : (ho.status === 'received'
          ? t('dev.handover_received', 'Sudah diterima {name} · {when}',
              { name: ho.received_by_name || '-', when: ho.received_at || '-' })
          : (stalePackage
              ? t('dev.handover_stale', 'Dokumen berubah sejak paket dibuat. Buat paket baru agar isinya versi terbaru.')
              : t('dev.handover_prepared', 'Paket final siap · {folder} · {when}',
                  { folder: ho.folder_name || '', when: ho.prepared_at || '-' })));
    return '<div class="handover-panel" id="adm-handover-panel">' +
      '<div class="doc-center-main"><span class="doc-center-title">' +
        U.escapeHtml(t('dev.handover_title', 'Serah Terima Dokumen Final')) + '</span>' +
        '<span class="badge ' + (check.allSafe ? 'badge-ok' : 'badge-warn') + '">' +
          U.escapeHtml(check.safeCount + '/' + check.totalCount) + '</span></div>' +
      '<p class="hint" style="margin:6px 0 10px;">' + U.escapeHtml(stateText) + '</p>' +
      '<div class="handover-check-list">' + rows + '</div>' + preview + history +
      '<div class="doc-center-actions">' +
        '<button type="button" class="btn btn-sm btn-primary" data-handover-prepare="1"' +
          (check.allSafe ? '' : ' disabled title="' + U.escapeHtml(t('dev.handover_blocked_title', 'Selesaikan checklist dulu')) + '"') + '>' +
          U.escapeHtml(!ho ? t('dev.handover_btn', 'Serahkan Semua Dokumen')
            : (stalePackage ? t('dev.handover_rebuild', 'Buat Paket Baru')
                            : t('dev.handover_prepared_btn', 'Paket Sudah Siap'))) + '</button>' +
        (safeFolderUrl
          ? '<a class="btn btn-sm" href="' + U.escapeHtml(safeFolderUrl) + '" target="_blank" rel="noopener noreferrer">' +
              U.escapeHtml(t('dev.handover_open_folder', 'Buka Folder Final')) + '</a>' +
            '<button type="button" class="btn btn-sm" data-copy-url="' + U.escapeHtml(safeFolderUrl) +
              '" data-copy-lbl="' + U.escapeHtml(t('dev.handover_folder_lbl', 'Folder dokumen final')) + '">' +
              U.escapeHtml(t('dev.handover_copy_folder', 'Salin Link Folder')) + '</button>' +
            '<button type="button" class="btn btn-sm" data-handover-wa="1">' +
              U.escapeHtml(t('dev.handover_wa', 'Kirim WA Folder + Portal')) + '</button>'
          : '') +
      '</div></div>';
  }

  function renderDevDocumentActions(proj) {
    const wrap = document.getElementById('adm-doc-actions');
    const card = document.getElementById('adm-doc-card');
    if (!wrap) return;
    if (!proj) {
      wrap.innerHTML = '<p class="hint">' + U.escapeHtml(isEn() ? 'Select a project first.' : 'Pilih proyek dulu.') + '</p>';
      return;
    }
    if (card) card.classList.remove('hidden');
    const labels = {
      proposal: isEn() ? 'Proposal & SOW' : 'Proposal & SOW',
      invoice: 'Invoice', kwitansi: isEn() ? 'Payment Receipt' : 'Kwitansi',
      sla: 'SLA', bast: 'BAST',
      summary: isEn() ? 'Progress Summary' : 'Ringkasan Progres',
      onesheet: isEn() ? 'One-Page Project Summary' : 'Ringkasan Proyek Satu Halaman',
      uat: isEn() ? 'UAT Sign-off' : 'Persetujuan UAT'
    };
    renderDevKerja();
    wrap.innerHTML = renderDevHandoverPanel(proj, labels) + '<div class="doc-center-list">' + devDocDefs(proj).map(def => {
      const meta = latestGeneratedDoc(proj, def);
      const title = labels[def.kind] + (def.invoice ? ' · ' + def.invoice.invoice_no : '');
      const shareState = meta ? t('dev.doc_share_' + meta.sharing, meta.sharing) : '';
      const metaText = meta
        ? t('dev.doc_version', 'Versi {v} · {when} · {folder}',
            { v: meta.version, when: meta.generated_at || '-', folder: meta.folder_name || '' }) +
          ' · ' + t('dev.doc_sharing_state', 'Berbagi: {state}', { state: shareState }) +
          ' · ' + (meta.file_name || '')
        : t('dev.doc_not_made', 'Belum dibuat') + ' · ' + (U.PRINT_DOC_FOLDER[def.kind] || '');
      const dis = def.disabled ? ' disabled title="' + U.escapeHtml(def.disabled) + '"' : '';
      const lockText = meta ? devDocLockInfo(proj, def) : '';
      const autoBadges = meta
        ? (meta.pending_resend ? '<span class="badge badge-warn">' + U.escapeHtml(t('dev.doc_pending_resend', 'Versi baru siap, konfirmasi kirim ulang')) + '</span>' : '') +
          (lockText ? '<span class="badge badge-warn">' + U.escapeHtml(t('dev.doc_auto_locked', 'Terkunci, tidak auto-update')) + '</span>' : '') +
          (meta.auto_generated ? '<span class="badge badge-neutral">' + U.escapeHtml(t('dev.doc_auto_generated', 'Auto-update')) + '</span>' : '') +
          (meta.send_prepared_at && !meta.pending_resend ? '<span class="badge badge-neutral">' + U.escapeHtml(t('dev.doc_send_prepared', 'Sudah disiapkan kirim')) + '</span>' : '')
        : '';
      return '<div class="doc-center-row">' +
        '<div class="doc-center-main"><span class="doc-center-title">' + U.escapeHtml(title) + '</span>' +
          (meta ? '<span class="badge badge-ok">v' + U.escapeHtml(meta.version) + '</span>'
                : '<span class="badge badge-neutral">' + U.escapeHtml(t('dev.doc_not_made', 'Belum dibuat')) + '</span>') + autoBadges +
        '</div>' +
        '<div class="doc-center-meta">' + U.escapeHtml(def.disabled || metaText) + '</div>' +
        '<div class="doc-center-actions">' +
          '<button type="button" class="btn btn-sm btn-primary" data-doc-revise="' + def.kind + '"' + dis + '>' +
            U.escapeHtml(meta ? t('dev.doc_revise', 'Revisi Dokumen')
                              : t('dev.doc_create', 'Buat Dokumen')) + '</button>' +
          '<button type="button" class="btn btn-sm" data-doc-preview="' + def.kind + '"' + dis + '>' +
            U.escapeHtml(t('dev.doc_preview', 'Pratinjau')) + '</button>' +
          '<button type="button" class="btn btn-sm" data-doc-wa="' + def.kind + '"' +
            (def.disabled || !meta ? ' disabled title="' + U.escapeHtml(def.disabled || t('dev.doc_need_pdf', 'Buat PDF ke Drive dulu sebelum kirim WA.')) + '"' : '') + '>' +
            U.escapeHtml(meta && meta.pending_resend
              ? t('dev.doc_resend_wa', 'Konfirmasi Kirim Ulang')
              : t('dev.doc_send_wa', 'Kirim WA')) + '</button>' +
        '</div>' + renderDocVersionHistory(proj, def) + '</div>';
    }).join('') + '</div>';
  }
/* --- Tab Kerja fase 1 (r167): satu layar monitor per proyek di atas
     data yang sama dengan tab lama. Urutan: baris ringkas, Menunggu kamu,
     Menunggu Klien (redup), detail tahap+dokumen+invoice per termin,
     tautan kerja, catatan keputusan + riwayat. Tab lama tidak dihapus;
     tombol panik kembali ke tab lama dan tercatat siapa/kapan. --- */
  let kerjaLastOldTab = 'dev-projects';
  let kerjaPanicActive = false;
  const KERJA_VIEW_KEY = 'agency_hub_dev_view_v1';

  function kerjaDocDefFromButton(btn, attr) {
    const proj = selectedDevProject();
    if (!proj || !btn) return null;
    const kind = btn.getAttribute(attr);
    const invoiceNo = btn.getAttribute('data-doc-invoice') || '';
    if (invoiceNo) {
      const inv = devDocInvoices(proj).find(x => x.invoice_no === invoiceNo) || null;
      return inv ? { kind, invoice: inv, disabled: '' } : null;
    }
    return devDocDefs(proj).find(d => d.kind === kind) || null;
  }

  function kerjaQueueFor(proj) {
    const ov = Api.HubState.adminOverview || {};
    return U.evaluateWorkQueue({
      project: proj,
      invoices: devDocInvoices(proj),
      submissions: ov.submissions || [],
      proposalFinalized: isDevProjectProposalLocked(proj, ov)
    });
  }

  function kerjaItemActionHtml(item) {
    const en = isEn();
    if ((item.action === 'doc_issue' || item.action === 'doc_pdf') && item.kind) {
      return '<button type="button" class="btn btn-sm btn-primary" data-doc-revise="' +
        U.escapeHtml(item.kind) + '"' +
        (item.invoice_no ? ' data-doc-invoice="' + U.escapeHtml(item.invoice_no) + '"' : '') + '>' +
        U.escapeHtml(en ? 'Preview & Issue' : 'Pratinjau & Terbitkan') + '</button>';
    }
    if (item.action === 'final_sync') {
      return '<button type="button" class="btn btn-sm btn-primary" data-kerja-final-sync="1">' +
        U.escapeHtml(en ? 'Preview & Sync Final Folder' : 'Pratinjau & Sinkronkan Folder Final') + '</button>';
    }
    if (false && item.action === 'doc_pdf' && item.kind) {
      return '<button type="button" class="btn btn-sm btn-primary" data-doc-revise="' +
        U.escapeHtml(item.kind) + '"' +
        (item.invoice_no ? ' data-doc-invoice="' + U.escapeHtml(item.invoice_no) + '"' : '') + '>' +
        U.escapeHtml(item.kind === 'kwitansi'
          ? (en ? 'Generate Receipt' : 'Buat Kwitansi')
          : item.kind === 'invoice'
            ? (en ? 'Generate Invoice PDF' : 'Buat PDF Invoice')
            : (en ? 'Generate PDF' : 'Buat PDF')) + '</button>';
    }
    if (item.action === 'doc_wa' && item.kind) {
      return '<button type="button" class="btn btn-sm" data-doc-wa="' + U.escapeHtml(item.kind) + '"' +
        (item.invoice_no ? ' data-doc-invoice="' + U.escapeHtml(item.invoice_no) + '"' : '') + '>' +
        U.escapeHtml(t('dev.doc_send_wa', 'Kirim WA')) + '</button>';
    }
    if (item.action === 'handover') {
      return '<button type="button" class="btn btn-sm" data-kerja-jump="documents">' +
        U.escapeHtml(en ? 'Open Final Package' : 'Buka Paket Final') + '</button>';
    }
    if (item.action === 'invoices') {
      return '<button type="button" class="btn btn-sm" data-kerja-jump="invoices">' +
        U.escapeHtml(en ? 'Open Invoices' : 'Buka Invoice') + '</button>';
    }
    if (item.action === 'review_approve' && item.page) {
      return '<button type="button" class="btn btn-sm btn-primary" data-kerja-review-approve="' +
        U.escapeHtml(item.page) + '"' +
        (item.submission_id ? ' data-kerja-review-sub="' + U.escapeHtml(item.submission_id) + '"' : '') +
        '>' + U.escapeHtml(en ? 'Approve Review' : 'Setujui Review') + '</button>' +
        ' <button type="button" class="btn btn-sm" data-kerja-jump="submissions">' +
        U.escapeHtml(en ? 'Open Reviews' : 'Buka Tinjauan') + '</button>';
    }
    if (item.action === 'submissions') {
      return '<button type="button" class="btn btn-sm" data-kerja-jump="submissions">' +
        U.escapeHtml(en ? 'Open Reviews' : 'Buka Tinjauan') + '</button>';
    }
    if (item.action === 'documents') {
      return '<button type="button" class="btn btn-sm" data-kerja-jump="documents">' +
        U.escapeHtml(en ? 'Open Documents' : 'Buka Dokumen') + '</button>';
    }
    return '';
  }

  // Tombol aksi langsung di baris kekurangan checklist tahap (fase 3).
  function kerjaGateActionHtml(item) {
    const en = isEn();
    if (!item || item.ok) return '';
    if (item.action === 'doc_issue' && item.kind) {
      return '<button type="button" class="btn btn-sm btn-primary" data-doc-revise="' +
        U.escapeHtml(item.kind) + '"' +
        (item.invoice_no ? ' data-doc-invoice="' + U.escapeHtml(item.invoice_no) + '"' : '') + '>' +
        U.escapeHtml(en ? 'Preview & Issue' : 'Pratinjau & Terbitkan') + '</button>';
    }
    if (item.action === 'final_sync') {
      return '<button type="button" class="btn btn-sm btn-primary" data-kerja-final-sync="1">' +
        U.escapeHtml(en ? 'Preview & Sync Final Folder' : 'Pratinjau & Sinkronkan Folder Final') + '</button>';
    }
    if (item.action === 'invoices') {
      return '<button type="button" class="btn btn-sm" data-kerja-jump="invoices">' +
        U.escapeHtml(en ? 'Open Invoices' : 'Buka Invoice') + '</button>';
    }
    if (item.action === 'submissions') {
      return '<button type="button" class="btn btn-sm" data-kerja-jump="submissions">' +
        U.escapeHtml(en ? 'Open Reviews' : 'Buka Tinjauan') + '</button>';
    }
    if (item.action === 'milestones') {
      return '<button type="button" class="btn btn-sm" data-kerja-jump="milestones">' +
        U.escapeHtml(en ? 'Open Stages & Links' : 'Buka Tahapan & Tautan') + '</button>';
    }
    if (item.action === 'renewal_dates') {
      return '<button type="button" class="btn btn-sm" data-kerja-jump="renewal">' +
        U.escapeHtml(en ? 'Fill End Dates' : 'Isi Tanggal Akhir') + '</button>';
    }
    return '';
  }

  /* Fase 5 developer: notifikasi langsung + rangkuman pagi/sore,
     pengingat perpanjangan, mode libur/sakit, bahasa per proyek.
     Khusus developer; pengiriman ke Sigit lewat email developer +
     popup/badge tab Kerja (keputusan 20 Des 2026 18:50 WIB, r176/
     backend r133). WhatsApp otomatis tidak dipakai; tidak ada pesan
     otomatis ke klien. */
  function kerjaPhase5SectionHtml(proj) {
    const en = isEn();
    const ov = Api.HubState.adminOverview || {};
    const notifs = (ov.developer_notifications || [])
      .filter(n => !n.project_id || n.project_id === proj.project_id)
      .slice(0, 8);
    const holiday = ov.holiday_mode || { active: false, until: '' };
    const summary = ov.notification_summary || {};
    const renewal = (ov.renewal_reminders || [])
      .filter(r => r.project_id === proj.project_id);
    const lang = U.projectLanguageOf(proj);
    const allNotifs = ov.developer_notifications || [];
    const unreadCount = allNotifs.filter(n => !n.read_at).length;
    const triggers = ov.developer_notification_triggers || {};
    const emailBadge = n => {
      const st = String(n.email_status || '');
      if (!st) return '';
      const label = st === 'SENT' ? (en ? 'developer email sent' : 'email developer terkirim')
        : st === 'VIA_SUBMISSION_EMAIL' ? (en ? 'in submission email' : 'di email kiriman')
        : st === 'HELD_HOLIDAY' ? (en ? 'email held (holiday)' : 'email ditahan (libur)')
        : st === 'DISABLED' ? (en ? 'email off' : 'email nonaktif')
        : st === 'NO_ADMIN_EMAIL' ? (en ? 'developer email not set' : 'email developer belum diatur')
        : (en ? 'email: ' : 'email: ') + st;
      return ' <span class="badge ' + (st === 'SENT' || st === 'VIA_SUBMISSION_EMAIL'
        ? 'badge-ok' : 'badge-warn') + '">' + U.escapeHtml(label) + '</span>';
    };
    const notifRows = notifs.length ? notifs.map(n =>
      '<li class="kerja-item"><span class="kerja-item-text">' +
      '<strong>' + U.escapeHtml(n.type === 'signature_received'
        ? (en ? 'Signature received' : 'Tanda tangan masuk')
        : (en ? 'Payment received' : 'Pembayaran cair')) + '</strong> · ' +
      U.escapeHtml(n.at || '') + (n.held
        ? ' <span class="badge badge-neutral">' +
          U.escapeHtml(en ? 'held (holiday)' : 'ditahan (libur)') + '</span>' : '') +
      emailBadge(n) +
      '<br><span class="hint">' + U.escapeHtml(n.next_step_id || '') + '</span></span>' +
      '<span class="kerja-item-actions">' +
      '<a class="btn btn-sm btn-primary" href="' + U.escapeHtml(n.preview_link || '?developer=1&tab=kerja') + '">' +
      U.escapeHtml(en ? 'Open preview queue' : 'Buka antrean pratinjau') + '</a>' +
      (n.read_at ? '<span class="badge badge-ok">' +
          U.escapeHtml(en ? 'read' : 'sudah dibaca') + '</span>'
        : '<button type="button" class="btn btn-sm" data-kerja-notif-ack="' +
          U.escapeHtml(n.id) + '">' +
          U.escapeHtml(en ? 'Mark read' : 'Tandai dibaca') + '</button>') +
      '</span></li>').join('')
      : '<li class="kerja-item"><span class="kerja-item-text hint">' +
        U.escapeHtml(en
          ? 'No signature/payment notifications yet for this project.'
          : 'Belum ada notifikasi tanda tangan/pembayaran untuk proyek ini.') +
        '</span></li>';
    const renewalRows = renewal.map(r =>
      '<li class="kerja-item"><span class="kerja-item-text">' +
      U.escapeHtml((en ? 'Renewal: ' : 'Perpanjangan: ') + r.label_id +
        ' · ' + r.end_date + ' · ' + r.source) + '</span>' +
      '<span class="kerja-item-actions"><button type="button" class="btn btn-sm" ' +
      'data-kerja-renewal-ack="' + U.escapeHtml(r.kind) + '">' +
      U.escapeHtml(en ? 'Handled' : 'Sudah ditindaklanjuti') +
      '</button></span></li>').join('');
    return '<section class="kerja-section" id="siap-pratinjau" aria-label="Notifikasi">' +
      '<h2 class="kerja-h2">' + U.escapeHtml(en
        ? 'Notifications, Holiday Mode & Project Language (developer only)'
        : 'Notifikasi, Mode Libur & Bahasa Proyek (khusus developer)') +
        (unreadCount ? ' <span class="badge badge-warn">' + U.escapeHtml(en
          ? unreadCount + ' unread' : unreadCount + ' belum dibaca') + '</span>' : '') +
      '</h2>' +
      '<p class="hint kerja-muted">' + U.escapeHtml(en
        ? 'Signature + payment events are recorded immediately with the next step and preview link, emailed to the developer address, and shown as a popup/badge here. No automatic WhatsApp. Morning summary email (±08:00 WIB): ' +
          (summary.waiting_count || 0) + ' waiting, ' + (summary.renewal_count || 0) +
          ' renewal reminder(s). Evening summary (±17:00 WIB) only when changed or waiting over a day; renewal levels are emailed once each (month → week → overdue).'
        : 'Peristiwa tanda tangan + pembayaran tercatat langsung dengan langkah berikutnya dan tautan pratinjau, dikirim ke email developer, dan tampil sebagai popup/badge di sini. Tanpa WhatsApp otomatis. Email rangkuman pagi (±08.00 WIB): ' +
          (summary.waiting_count || 0) + ' menunggu, ' + (summary.renewal_count || 0) +
          ' pengingat perpanjangan. Rangkuman sore (±17.00 WIB) hanya bila berubah atau menunggu lebih dari sehari; level perpanjangan diemail sekali tiap level (sebulan → seminggu → lewat).') +
      '</p>' +
      '<div class="kerja-links" style="margin:0 0 10px;">' +
        '<span class="badge ' + (triggers.installed ? 'badge-ok' : 'badge-warn') + '">' +
          U.escapeHtml(triggers.installed
            ? (en ? 'Summary email schedule active (08:00 & 17:00 WIB)'
                  : 'Jadwal email rangkuman aktif (08.00 & 17.00 WIB)')
            : (en ? 'Summary email schedule not active yet'
                  : 'Jadwal email rangkuman belum aktif')) + '</span>' +
        '<button type="button" class="btn btn-sm" id="btn-kerja-notif-triggers">' +
          U.escapeHtml(triggers.installed
            ? (en ? 'Reinstall Email Schedule' : 'Pasang Ulang Jadwal Email')
            : (en ? 'Activate Summary Email Schedule' : 'Aktifkan Jadwal Email Rangkuman')) +
        '</button>' +
        '<button type="button" class="btn btn-sm" id="btn-kerja-notif-summary-now">' +
          U.escapeHtml(en ? 'Email Summary to Me Now' : 'Kirim Rangkuman ke Email Saya Sekarang') +
        '</button></div>' +
      '<ul class="kerja-list">' + notifRows + renewalRows + '</ul>' +
      '<div class="kerja-dec-form" style="margin-top:10px;">' +
        '<div class="field"><label for="kerja-project-language">' +
          U.escapeHtml(en ? 'Project language (portal + documents)' : 'Bahasa proyek (portal + dokumen)') +
          '</label><select id="kerja-project-language">' +
          '<option value="id"' + (lang === 'id' ? ' selected' : '') + '>Bahasa Indonesia</option>' +
          '<option value="en"' + (lang === 'en' ? ' selected' : '') + '>English</option>' +
          '</select></div>' +
        '<div class="field"><label for="kerja-holiday-until">' +
          U.escapeHtml(en ? 'Holiday/sick mode until' : 'Mode libur/sakit sampai') +
          '</label><input type="date" id="kerja-holiday-until" value="' +
          U.escapeHtml(holiday.until || '') + '">' +
          '<label class="kerja-renewal-na"><input type="checkbox" id="kerja-holiday-hold-urgent"' +
          (holiday.hold_urgent ? ' checked' : '') + '> ' +
          U.escapeHtml(en ? 'Also hold signature/payment alerts'
            : 'Tahan juga notifikasi tanda tangan/pembayaran') + '</label>' +
          (holiday.active ? '<p class="hint kerja-muted">' + U.escapeHtml(
            (en ? 'Active until ' : 'Aktif sampai ') + holiday.until +
            (holiday.developer_reminder
              ? (en ? ' — ends soon.' : ' — sebentar lagi berakhir.') : '.')) + '</p>' : '') +
        '</div>' +
        '<div class="kerja-dec-actions">' +
          '<button type="button" class="btn btn-sm" id="btn-kerja-language-save">' +
            U.escapeHtml(en ? 'Save Language' : 'Simpan Bahasa') + '</button>' +
          '<button type="button" class="btn btn-sm" id="btn-kerja-holiday-save">' +
            U.escapeHtml(en ? 'Save Holiday Mode' : 'Simpan Mode Libur') + '</button>' +
          (holiday.until ? '<button type="button" class="btn btn-sm" id="btn-kerja-holiday-off">' +
            U.escapeHtml(en ? 'Turn Off' : 'Matikan') + '</button>' : '') +
        '</div></div></section>';
  }


  // Badge tab Kerja + popup notifikasi belum dibaca (r176).
  // Popup tampil sekali per sesi per notifikasi; badge tetap sampai
  // ditandai dibaca. Mode libur menahan popup urgensi bila dipilih.
  const KERJA_NOTIF_SHOWN_KEY = 'agency_hub_kerja_notif_shown_v1';
  function unreadDeveloperNotifications(ov) {
    const holiday = (ov && ov.holiday_mode) || {};
    return ((ov && ov.developer_notifications) || []).filter(n =>
      n && !n.read_at && !(holiday.active && holiday.hold_urgent));
  }
  function updateKerjaNotifBadge(ov) {
    const badge = document.getElementById('dev-kerja-notif-badge');
    if (!badge) return;
    const count = ((ov && ov.developer_notifications) || [])
      .filter(n => n && !n.read_at).length;
    badge.textContent = count ? String(count) : '';
    badge.classList.toggle('hidden', !count);
    badge.setAttribute('aria-label', count
      ? (isEn() ? count + ' unread developer notifications'
                : count + ' notifikasi developer belum dibaca') : '');
  }
  function maybeShowDeveloperNotificationPopup(ov) {
    updateKerjaNotifBadge(ov);
    const unread = unreadDeveloperNotifications(ov);
    if (!unread.length) return;
    let shown = [];
    try {
      shown = JSON.parse(sessionStorage.getItem(KERJA_NOTIF_SHOWN_KEY) || '[]');
      if (!Array.isArray(shown)) shown = [];
    } catch (e) { shown = []; }
    const fresh = unread.filter(n => shown.indexOf(n.id) === -1);
    if (!fresh.length) return;
    try {
      sessionStorage.setItem(KERJA_NOTIF_SHOWN_KEY,
        JSON.stringify(shown.concat(fresh.map(n => n.id)).slice(-100)));
    } catch (e) {}
    const en = isEn();
    const lines = fresh.slice(0, 5).map(n =>
      '• ' + (n.type === 'signature_received'
        ? (en ? 'Signature received' : 'Tanda tangan masuk')
        : (en ? 'Payment received' : 'Pembayaran cair')) +
      ' — ' + (n.project_name || n.project_id || '') +
      (n.invoice_no ? ' (' + n.invoice_no + ')' : '') +
      (n.at ? ' · ' + n.at : '') +
      '\n  ' + (n.next_step_id || ''));
    if (fresh.length > 5) {
      lines.push(en ? '…and ' + (fresh.length - 5) + ' more in the Work tab.'
                    : '…dan ' + (fresh.length - 5) + ' lagi di tab Kerja.');
    }
    U.openConfirmModal({
      title: en ? 'Developer notifications (' + fresh.length + ' unread)'
                : 'Notifikasi developer (' + fresh.length + ' belum dibaca)',
      desc: lines.join('\n') + '\n\n' + (en
        ? 'Also emailed to the developer address. Nothing was sent to the client automatically.'
        : 'Juga dikirim ke email developer. Tidak ada kiriman otomatis ke klien.'),
      okLabel: en ? 'Open Preview Queue' : 'Buka Antrean Pratinjau',
      onConfirm: () => {
        switchDevTab('dev-kerja');
        renderDevKerja();
        const el = document.getElementById('siap-pratinjau');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  async function handleKerjaPhase5Action(btn, action, payload, okMsg) {
    await U.withButtonLock(btn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
      try {
        const res = await Api.apiCall(action,
          Object.assign({ adminToken: Api.getAdminToken() }, payload), 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) ? res.error
            : (res && res.status
              ? (isEn() ? 'Not sent: ' : 'Tidak terkirim: ') + res.status
              : (isEn() ? 'Failed to save.' : 'Gagal menyimpan.')));
          return;
        }
        await loadAdminOverview({ preserveForms: true });
        renderDevKerja();
        U.showToast(okMsg);
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
  }

  /* --- Kirim ke Klien di tab Kerja (r176) ---
     Semua opsi kirim yang dulu terkubur di tab lama (kartu akses
     portal, tombol template WA, folder final) kini satu seksi di
     tab Kerja. Tidak ada kiriman otomatis: portal/PIN lewat modal
     pratinjau pesan persis lalu wa.me dibuka untuk kirim manual;
     dokumen/folder/template WA membuka wa.me untuk diperiksa lalu
     dikirim manual. ID kontrol memakai awalan kerja- supaya tidak
     bentrok dengan kartu tab lama (adm-*). */
  let kerjaSendLastPid = '';
  function kerjaSendSectionHtml(proj) {
    const en = isEn();
    const ov = Api.HubState.adminOverview || {};
    const rawWa = getResolvedProjectClientWa(proj, ov);
    const hasWa = Boolean(U.buildWaHref(rawWa, 'x'));
    const portalUrl = (proj.access_token || proj.client_name)
      ? buildClientPortalUrl(proj) : '';
    const pinVal = sessionPlainPins[proj.project_id] || '';
    const st = proj.magic_link || {};
    const sess = sessionMagicLinks[proj.project_id] || null;
    const sessValid = Boolean(sess && sess.url && st.magic_link_active &&
      Number(sess.expires_at_ms) === Number(st.magic_link_expires_at_ms));
    const magicStatus = st.magic_link_active
      ? t('dev.magic_active', 'Aktif sampai {when} · halaman {page}',
          { when: U.formatDateTimeWib(st.magic_link_expires_at_ms, en),
            page: pageLabelForProject(proj, st.magic_link_page || 'kickoff') }) +
        (Number(st.magic_link_active_count) > 1
          ? ' · ' + t('dev.magic_active_count', '{count} link aktif',
              { count: st.magic_link_active_count }) : '')
      : (st.magic_link_revoked
        ? t('dev.magic_revoked', 'Sudah dicabut')
        : (st.has_magic_link
          ? t('dev.magic_expired', 'Kedaluwarsa {when}',
              { when: U.formatDateTimeWib(st.magic_link_expires_at_ms, en) })
          : t('dev.magic_none', 'Belum ada link aktif')));
    const magicBadgeCls = st.magic_link_active ? 'badge-ok'
      : ((st.magic_link_revoked || st.has_magic_link) ? 'badge-warn' : 'badge-neutral');
    const validityHours = magicValidityHours(proj.project_id);
    const validityOpts = [[1, '1 jam', '1 hour'], [6, '6 jam', '6 hours'],
      [12, '12 jam', '12 hours'], [24, '1 hari', '1 day'],
      [48, '2 hari (bawaan)', '2 days (default)'], [72, '3 hari', '3 days'],
      [168, '7 hari', '7 days'], [720, '30 hari (maksimum)', '30 days (maximum)']]
      .map(o => '<option value="' + o[0] + '"' +
        (Number(validityHours) === o[0] ? ' selected' : '') + '>' +
        U.escapeHtml(en ? o[2] : o[1]) + '</option>').join('');
    const pageOpts = [['kickoff', '1. Progres', '1. Progress'],
      ['proposal', '2. Proposal', '2. Proposal'],
      ['invoice', '3. Tagihan', '3. Invoice'],
      ['data', '4. Materi', '4. Materials'],
      ['revisi', '5. Revisi', '5. Revisions'],
      ['uat', '6. Uji Coba', '6. UAT'],
      ['golive', '7. Peluncuran', '7. Go-Live'],
      ['bast', '8. Serah Terima', '8. Handover']]
      .map(o => '<option value="' + o[0] + '"' +
        ((st.magic_link_page || 'kickoff') === o[0] ? ' selected' : '') + '>' +
        U.escapeHtml(pageLabelForProject(proj, o[0]) === o[0]
          ? (en ? o[2] : o[1]) : pageLabelForProject(proj, o[0])) +
        '</option>').join('');
    const waMode = magicWaMode(proj.project_id);
    const ho = (proj.project_config && proj.project_config.document_handover) || null;
    const folderUrl = ho ? U.sanitizeHttpUrl(ho.folder_url || '') : '';
    const waBtns = projectWaButtonsHtml(proj, false);
    const noWaHint = hasWa ? '' :
      '<p class="hint kerja-muted">' + U.escapeHtml(t('wa.no_number',
        'Nomor WhatsApp klien belum ada/tidak valid.')) + '</p>';
    const manualNote = en
      ? 'Nothing is sent automatically: check the message in WhatsApp, then send it manually.'
      : 'Tidak ada kiriman otomatis: periksa pesan di WhatsApp, lalu kirim manual.';
    const sub = (titleId, titleEn, body) =>
      '<div class="kerja-send-block"><h3 class="kerja-send-h3">' +
      U.escapeHtml(en ? titleEn : titleId) + '</h3>' + body + '</div>';
    return '<section class="kerja-section" id="kerja-kirim-klien" aria-label="Kirim ke Klien">' +
      '<h2 class="kerja-h2">' + U.escapeHtml(en ? 'Send to Client' : 'Kirim ke Klien') + '</h2>' +
      '<p class="hint kerja-muted">' + U.escapeHtml(manualNote) + '</p>' + noWaHint +
      sub('Link Portal', 'Portal Link',
        '<div class="field"><label for="kerja-portal-link">' +
          U.escapeHtml(en ? 'Private portal link' : 'Tautan portal privat') + '</label>' +
          '<input type="text" id="kerja-portal-link" readonly value="' +
          U.escapeHtml(portalUrl) + '"></div>' +
        '<div class="kerja-links">' +
          (portalUrl
            ? '<button type="button" class="btn btn-sm" data-copy-url="' +
                U.escapeHtml(portalUrl) + '" data-copy-lbl="' +
                U.escapeHtml(en ? 'Portal link' : 'Link portal') + '">' +
                U.escapeHtml(en ? 'Copy Link' : 'Salin Link') + '</button>' +
              '<a class="btn btn-sm" href="' + U.escapeHtml(portalUrl) +
                '" target="_blank" rel="noopener noreferrer">' +
                U.escapeHtml(en ? 'Open Portal' : 'Buka Portal') + '</a>'
            : '') +
          '<button type="button" class="btn btn-sm btn-primary" id="btn-kerja-send-portal-wa"' +
            ((portalUrl && hasWa) ? '' : ' disabled title="' + U.escapeHtml(
              !portalUrl ? (en ? 'Portal link is not available yet.' : 'Link portal belum tersedia.')
                         : t('wa.no_number', 'Nomor WhatsApp klien belum ada/tidak valid.')) + '"') + '>' +
            U.escapeHtml(en ? 'Send Portal Link via WhatsApp' : 'Kirim Link Portal via WA') +
          '</button></div>' +
        '<p class="hint kerja-muted">' + U.escapeHtml(en
          ? 'Preview the exact message first; the PIN is not included in this message.'
          : 'Pratinjau pesan persisnya dulu; PIN tidak ikut di pesan ini.') + '</p>') +
      sub('Link Persetujuan (Magic Link, Tanpa PIN)', 'Approval Link (Magic Link, No PIN)',
        '<p class="hint"><span class="badge ' + magicBadgeCls + '">' +
          U.escapeHtml(magicStatus) + '</span></p>' +
        '<div class="field"><label for="kerja-magic-link">' +
          U.escapeHtml(en ? 'Active approval link (this session)' : 'Link persetujuan aktif (sesi ini)') +
          '</label><input type="text" id="kerja-magic-link" readonly value="' +
          U.escapeHtml(sessValid ? sess.url : '') + '" placeholder="' +
          U.escapeHtml(st.magic_link_active && !sessValid
            ? t('dev.magic_copy_unavailable', 'Link aktif, tapi alamat lengkap hanya tampil di sesi saat dibuat. Buat link manual baru bila perlu menyalinnya.')
            : t('dev.magic_none_ph', 'Buat link manual di bawah, atau lewat tombol WhatsApp')) +
          '"></div>' +
        '<div class="kerja-dec-form" style="margin-top:10px;">' +
          '<div class="field"><label for="kerja-magic-page">' +
            U.escapeHtml(en ? 'Destination page' : 'Halaman tujuan') + '</label>' +
            '<select id="kerja-magic-page">' + pageOpts + '</select></div>' +
          '<div class="field"><label for="kerja-magic-validity">' +
            U.escapeHtml(en ? 'Link duration (manual & auto WA)' : 'Durasi link (manual & WA otomatis)') +
            '</label><select id="kerja-magic-validity">' + validityOpts + '</select></div>' +
          '<div class="field"><label for="kerja-magic-mode">' +
            U.escapeHtml(en ? 'Existing active links' : 'Link aktif yang sudah ada') + '</label>' +
            '<select id="kerja-magic-mode">' +
              '<option value="add" selected>' +
                U.escapeHtml(en ? 'Keep active (add link)' : 'Tetap aktif (tambah link)') + '</option>' +
              '<option value="replace">' +
                U.escapeHtml(en ? 'Revoke all, replace with this link' : 'Cabut semua, ganti link ini') +
              '</option></select></div>' +
          '<div class="field"><label for="kerja-magic-wa-mode">' +
            U.escapeHtml(en ? 'When a WhatsApp button is clicked' : 'Saat tombol WhatsApp diklik') +
            '</label><select id="kerja-magic-wa-mode">' +
              '<option value="auto"' + (waMode === 'auto' ? ' selected' : '') + '>' +
                U.escapeHtml(en ? 'Create link automatically (default)' : 'Buat link otomatis (bawaan)') + '</option>' +
              '<option value="manual"' + (waMode === 'manual' ? ' selected' : '') + '>' +
                U.escapeHtml(en ? 'Use the active manual link only' : 'Pakai link manual aktif saja') +
              '</option></select></div>' +
        '</div>' +
        '<div class="kerja-links">' +
          '<button type="button" class="btn btn-sm btn-primary" id="btn-kerja-create-magic"' +
            (proj.is_portal_active === false ? ' disabled title="' + U.escapeHtml(
              en ? 'Client portal is inactive.' : 'Portal klien nonaktif.') + '"' : '') + '>' +
            U.escapeHtml(en ? 'Create Approval Link' : 'Buat Link Persetujuan') + '</button>' +
          (sessValid
            ? '<button type="button" class="btn btn-sm" data-copy-url="' +
                U.escapeHtml(sess.url) + '" data-copy-lbl="' +
                U.escapeHtml(t('dev.magic_link_lbl', 'Magic Link Portal')) + '">' +
                U.escapeHtml(en ? 'Copy Link' : 'Salin Link') + '</button>'
            : '<button type="button" class="btn btn-sm" disabled>' +
                U.escapeHtml(en ? 'Copy Link' : 'Salin Link') + '</button>') +
          '<button type="button" class="btn btn-sm btn-danger" id="btn-kerja-revoke-magic"' +
            (st.magic_link_active ? '' : ' disabled') + '>' +
            U.escapeHtml(en ? 'Revoke Link' : 'Cabut Link') + '</button>' +
        '</div>' +
        '<p class="hint kerja-muted">' + U.escapeHtml(en
          ? 'Revoking stops every sent approval link immediately (undo is offered); the client PIN still works.'
          : 'Mencabut langsung menghentikan semua link persetujuan yang sudah terkirim (ada tombol Urungkan); PIN klien tetap berlaku.') + '</p>') +
      sub('PIN Portal Klien', 'Client Portal PIN',
        '<p class="hint"><span class="badge ' +
          (proj.has_access_pin ? 'badge-ok' : 'badge-warn') + '">' +
          U.escapeHtml(proj.has_access_pin
            ? (en ? 'PIN active' : 'PIN Aktif')
            : (en ? 'PIN not set' : 'PIN Belum Diatur')) + '</span></p>' +
        '<div class="field"><label for="kerja-generated-pin">' +
          U.escapeHtml(en ? 'New PIN (shown this session only)' : 'PIN baru (tampil di sesi ini saja)') +
          '</label><input type="text" id="kerja-generated-pin" class="tabular-nums" readonly value="' +
          U.escapeHtml(pinVal) + '" placeholder="' +
          U.escapeHtml(en ? 'Reset the PIN to see the new one here' : 'Reset PIN untuk melihat PIN baru di sini') +
          '"></div>' +
        '<div class="kerja-dec-form" style="margin-top:10px;">' +
          '<div class="field"><label for="kerja-client-pin">' +
            U.escapeHtml(en ? 'Set manual PIN (min. 6 characters)' : 'Atur PIN manual (min. 6 karakter)') +
            '</label><input type="password" id="kerja-client-pin" autocomplete="new-password" ' +
            'placeholder="' + U.escapeHtml(en ? 'Type the new PIN' : 'Ketik PIN baru') + '"></div>' +
        '</div>' +
        '<div class="kerja-links">' +
          '<button type="button" class="btn btn-sm" id="btn-kerja-reset-pin-random">' +
            U.escapeHtml(en ? 'Reset Random PIN' : 'Reset PIN Acak') + '</button>' +
          '<button type="button" class="btn btn-sm" id="btn-kerja-set-pin-manual">' +
            U.escapeHtml(en ? 'Set Manual PIN' : 'Atur PIN Manual') + '</button>' +
          (pinVal
            ? '<button type="button" class="btn btn-sm" data-copy-url="' +
                U.escapeHtml(pinVal) + '" data-copy-lbl="' +
                U.escapeHtml(en ? 'Client PIN' : 'PIN Klien') + '">' +
                U.escapeHtml(en ? 'Copy PIN' : 'Salin PIN') + '</button>'
            : '') +
          '<button type="button" class="btn btn-sm btn-primary" id="btn-kerja-send-pin-wa"' +
            ((pinVal && portalUrl && hasWa) ? '' : ' disabled title="' + U.escapeHtml(
              !pinVal ? (en ? 'Reset the PIN first so the new PIN can be previewed.'
                            : 'Reset PIN dulu supaya PIN baru bisa dipratinjau.')
                      : t('wa.no_number', 'Nomor WhatsApp klien belum ada/tidak valid.')) + '"') + '>' +
            U.escapeHtml(en ? 'Send PIN via WhatsApp' : 'Kirim PIN via WA') + '</button>' +
        '</div>' +
        '<p class="hint kerja-muted">' + U.escapeHtml(en
          ? 'Resetting asks for confirmation first and the old PIN stops working. The WhatsApp message (portal link + new PIN) is previewed exactly before WhatsApp opens.'
          : 'Reset meminta konfirmasi dulu dan PIN lama langsung tidak berlaku. Pesan WA (link portal + PIN baru) dipratinjau persis sebelum WhatsApp dibuka.') + '</p>') +
      sub('Pesan Persetujuan via WhatsApp', 'Approval Messages via WhatsApp',
        '<div class="kerja-links">' + waBtns.proposal + waBtns.project + '</div>' +
        '<p class="hint kerja-muted">' + U.escapeHtml(en
          ? 'Proposal, data/materials, progress, and completion/final payment. Each button opens WhatsApp with the approval link ready — check it, then send manually.'
          : 'Proposal, data/materi, progres, dan selesai/pelunasan. Tiap tombol membuka WhatsApp dengan link persetujuan siap — periksa, lalu kirim manual.') + '</p>') +
      sub('Folder Final (Drive)', 'Final Folder (Drive)',
        (folderUrl
          ? '<div class="kerja-links">' +
              '<a class="btn btn-sm" href="' + U.escapeHtml(folderUrl) +
                '" target="_blank" rel="noopener noreferrer">' +
                U.escapeHtml(t('dev.handover_open_folder', 'Buka Folder Final')) + '</a>' +
              '<button type="button" class="btn btn-sm" data-copy-url="' +
                U.escapeHtml(folderUrl) + '" data-copy-lbl="' +
                U.escapeHtml(t('dev.handover_folder_lbl', 'Folder dokumen final')) + '">' +
                U.escapeHtml(t('dev.handover_copy_folder', 'Salin Link Folder')) + '</button>' +
              '<button type="button" class="btn btn-sm btn-primary" data-handover-wa="1">' +
                U.escapeHtml(t('dev.handover_wa', 'Kirim WA Folder + Portal')) + '</button>' +
            '</div>' +
            '<p class="hint kerja-muted">' + U.escapeHtml(manualNote) + '</p>'
          : '<div class="kerja-links">' +
              '<button type="button" class="btn btn-sm" disabled>' +
                U.escapeHtml(t('dev.handover_open_folder', 'Buka Folder Final')) + '</button>' +
              '<button type="button" class="btn btn-sm" disabled>' +
                U.escapeHtml(t('dev.handover_copy_folder', 'Salin Link Folder')) + '</button>' +
              '<button type="button" class="btn btn-sm" disabled>' +
                U.escapeHtml(t('dev.handover_wa', 'Kirim WA Folder + Portal')) + '</button>' +
            '</div>' +
            '<p class="hint kerja-muted">' + U.escapeHtml(en
              ? 'The final package is not ready yet, so there is no folder link to send. Prepare it from the Documents section / Waiting on you once the checklist is safe.'
              : 'Paket final belum siap, jadi belum ada link folder untuk dikirim. Siapkan dari bagian Dokumen / Menunggu kamu setelah checklist aman.') + '</p>')) +
      '</section>';
  }

  // Pratinjau persis pesan portal/PIN sebelum wa.me dibuka (r176).
  // Portal: tanpa PIN. PIN: hanya bila PIN baru ada di sesi ini.
  function handleKerjaPortalWa(includePin) {
    const proj = selectedDevProject();
    if (!proj) return;
    const en = isEn();
    const ov = Api.HubState.adminOverview || {};
    const rawWa = getResolvedProjectClientWa(proj, ov);
    const portalUrl = (proj.access_token || proj.client_name)
      ? buildClientPortalUrl(proj) : '';
    const pinVal = includePin ? (sessionPlainPins[proj.project_id] || '') : '';
    if (!portalUrl) {
      U.showToast(en ? 'Portal link is not available yet.' : 'Link portal belum tersedia.');
      return;
    }
    if (includePin && !pinVal) {
      U.showToast(en ? 'Reset the PIN first so the new PIN can be previewed.'
                     : 'Reset PIN dulu supaya PIN baru bisa dipratinjau.');
      return;
    }
    if (!U.buildWaHref(rawWa, 'x')) {
      U.showToast(t('wa.no_number', 'Nomor WhatsApp klien belum ada/tidak valid.'));
      return;
    }
    const msg = buildClientAccessOneLiner(proj, portalUrl, pinVal);
    const href = U.buildWaHref(rawWa, msg);
    U.openConfirmModal({
      title: includePin
        ? (en ? 'Preview: Send PIN via WhatsApp' : 'Pratinjau: Kirim PIN via WA')
        : (en ? 'Preview: Send Portal Link via WhatsApp' : 'Pratinjau: Kirim Link Portal via WA'),
      desc: (en
        ? 'This exact message will be prepared in WhatsApp. Nothing is sent automatically — check it there, then send manually.\n\n'
        : 'Pesan persis ini yang disiapkan di WhatsApp. Tidak ada kiriman otomatis — periksa di sana, lalu kirim manual.\n\n') + msg,
      okLabel: en ? 'Open WhatsApp (send manually)' : 'Buka WhatsApp (kirim manual)',
      onConfirm: () => {
        const win = window.open(href, '_blank', 'noopener');
        if (!win) {
          U.copyText(href, t('wa.magic_wa_link_lbl', 'Tautan WhatsApp'));
          U.showToast(t('wa.magic_popup_blocked',
            'Tab WhatsApp terblokir browser; tautan WhatsApp sudah disalin.'));
        }
      }
    });
  }

  // Reset PIN bersama tab lama + tab Kerja (r176): konfirmasi dulu,
  // PIN baru tampil di sesi ini, kedua tampilan disegarkan.
  function handleResetClientPin(btn, pid, customPin, clearInputEl) {
    const en = isEn();
    if (!pid) { U.showToast(en ? 'Select a project first.' : 'Pilih proyek terlebih dahulu.'); return; }
    U.openConfirmModal({
      title: (en ? 'Reset Portal PIN for ' : 'Reset PIN Portal Proyek ') + pid,
      desc: customPin
        ? (en ? 'The portal PIN will be replaced with the PIN you entered. The client must use the new PIN; the old PIN stops working.'
              : 'PIN portal proyek ini akan diganti dengan PIN baru yang Anda masukkan. Klien harus memasukkan PIN baru tersebut; PIN lama tidak lagi berlaku.')
        : (en ? 'The system will create a new random PIN shown only in this session. The old PIN stops working.'
              : 'Sistem akan membuat PIN acak baru yang hanya ditampilkan di sesi ini. PIN lama tidak lagi berlaku.'),
      okLabel: en ? 'Reset Client PIN' : 'Reset PIN Klien',
      danger: true,
      onConfirm: async () => {
        await U.withButtonLock(btn, en ? 'Resetting...' : 'Mereset...', async () => {
          try {
            const payload = { adminToken: Api.getAdminToken(), projectId: pid };
            if (customPin) payload.newPin = customPin;
            const res = await Api.apiCall('adminResetClientPin', payload, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) {
              if (clearInputEl) clearInputEl.value = '';
              const kerjaPinEl = document.getElementById('kerja-client-pin');
              if (kerjaPinEl) kerjaPinEl.value = '';
              if (res.generated_client_pin) setSessionPin(pid, res.generated_client_pin);
              await loadAdminOverview({ preserveForms: true });
              populateAdminProjectForm(pid);
              showGeneratedClientPin(res.generated_client_pin || '', pid);
              renderDevKerja();
              U.showToast(en
                ? 'New client PIN created. Copy it and send it to the client (preview available in Send to Client).'
                : 'PIN klien baru berhasil dibuat. Segera salin dan kirim ke klien (pratinjau ada di Kirim ke Klien).');
            } else {
              U.showToast((res && res.error) ? res.error
                : (en ? 'Failed to reset the client PIN.' : 'Gagal mereset PIN klien.'));
            }
          } catch (err) {
            U.showToast((en ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
          }
        });
      }
    });
  }

  // Panel Panduan & Add-on tab Kerja (r190): status tawaran/pilihan
  // klien + daftar lampiran panduan resmi (portal = folder final).
  function kerjaAddonSectionHtml(proj) {
    const en = isEn();
    const cfg = proj.project_config || {};
    const offer = U.normalizeAddonOffer(cfg.addon_offer,
      (Api.HubState.adminOverview || {}).settings || {});
    const docs = Array.isArray(cfg.generated_documents) ? cfg.generated_documents : [];
    const latest = kind => docs.filter(d => d.kind === kind)
      .sort((a, b) => (b.version || 0) - (a.version || 0))[0] || null;
    const guideRow = (kind, labelId, labelEn) => {
      const doc = latest(kind);
      return '<div class="field"><label for="kerja-guide-' + kind + '">' +
        U.escapeHtml(en ? labelEn : labelId) +
        (doc ? ' <span class="badge badge-ok">v' + (doc.version || 1) + '</span>' : '') + '</label>' +
        '<input type="url" id="kerja-guide-' + kind + '" placeholder="https://drive.google.com/file/d/.../view" value="' +
        U.escapeHtml(doc ? doc.drive_url || '' : '') + '">' +
        '<button type="button" class="btn btn-sm" data-kerja-guide-attach="' + kind + '" style="margin-top:6px;">' +
        U.escapeHtml(en ? 'Register Attachment' : 'Daftarkan Lampiran') + '</button></div>';
    };
    let status;
    if (!offer.configured) {
      status = en
        ? 'Not set up for this project yet — set it in the project proposal form. Older projects carry no new obligation.'
        : 'Belum diatur untuk proyek ini — atur di form proposal proyek. Proyek lama tidak kena utang baru.';
    } else {
      const parts = [offer.guide_included
        ? (en ? 'Basic staff guide: free, included' : 'Panduan dasar staff: gratis, termasuk')
        : (en ? 'Basic staff guide: not included' : 'Panduan dasar staff: tidak termasuk')];
      U.addonCatalog().forEach(def => {
        if (!offer.items[def.key].offered) return;
        parts.push((en ? def.label_en : def.label_id) + ' ' + U.formatIdr(offer.items[def.key].price) +
          (offer.selected.includes(def.key)
            ? (en ? ' — chosen by client' : ' — dipilih klien')
            : (offer.selected_at ? (en ? ' — not chosen' : ' — tidak dipilih')
                                 : (en ? ' — awaiting client choice' : ' — menunggu pilihan klien'))));
      });
      status = parts.join(' · ') + (offer.selected_at
        ? ((en ? ' · Recorded ' : ' · Tercatat ') + offer.selected_at) : '');
    }
    return '<section class="kerja-section" id="kerja-addon" aria-label="Panduan dan Add-on">' +
      '<h2 class="kerja-h2">' + U.escapeHtml(en ? 'Guide & Add-ons' : 'Panduan & Add-on') + '</h2>' +
      '<p class="hint" style="margin:0 0 10px;">' + U.escapeHtml(status) + '</p>' +
      (offer.configured && offer.guide_included
        ? '<div class="grid-2">' +
          guideRow('guide_infographic', 'Lampiran Infografis Panduan Staff (tautan Drive)', 'Staff Guide Infographic Attachment (Drive link)') +
          guideRow('guide_handbook', 'Lampiran Handbook Panduan Staff (tautan Drive)', 'Staff Guide Handbook Attachment (Drive link)') +
          '</div>' +
          '<p class="hint kerja-muted">' + U.escapeHtml(en
            ? 'Registered attachments appear in the client portal document list and sync into the final folder, so both lists always match.'
            : 'Lampiran terdaftar tampil di daftar dokumen portal klien dan tersinkron ke folder final, jadi kedua daftar selalu sama.') + '</p>'
        : '') +
      '</section>';
  }

  async function handleKerjaGuideAttach(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const kind = btn.getAttribute('data-kerja-guide-attach');
    const input = document.getElementById('kerja-guide-' + kind);
    const url = input ? input.value.trim() : '';
    if (!url) { U.showToast(isEn() ? 'Paste the Drive link first.' : 'Tempel tautan Drive-nya dulu.'); return; }
    await U.withButtonLock(btn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
      try {
        const res = await Api.apiCall('adminRegisterAttachment', {
          adminToken: Api.getAdminToken(), projectId: proj.project_id, kind, drive_url: url
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) || (isEn() ? 'Failed to register attachment.' : 'Gagal mendaftarkan lampiran.'));
          return;
        }
        if (!proj.project_config) proj.project_config = {};
        proj.project_config.generated_documents = res.generated_documents || proj.project_config.generated_documents;
        U.showToast(isEn() ? 'Attachment registered; portal and final folder now match.'
          : 'Lampiran terdaftar; portal dan folder final sekarang sama isinya.');
        renderDevKerja();
      } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
    });
  }

  function renderDevKerja() {
    const wrap = document.getElementById('adm-kerja-wrap');
    if (!wrap) return;
    const ov = Api.HubState.adminOverview || {};
    const projects = ov.projects || [];
    const proj = selectedDevProject() || projects.find(p => !p.is_archived) || projects[0] || null;
    // Pertahankan isian form catatan keputusan saat auto-sync me-render ulang.
    const keep = {};
    ['kerja-dec-date', 'kerja-dec-request', 'kerja-dec-requester', 'kerja-dec-decision', 'kerja-dec-reason', 'kerja-warranty-end', 'kerja-domain-end', 'kerja-hosting-end', 'kerja-override-reason']
      .forEach(id => { const el = document.getElementById(id); if (el) keep[id] = el.value; });
    // Kontrol Kirim ke Klien dipertahankan hanya untuk proyek yang
    // sama, supaya pilihan durasi/halaman/PIN manual tidak hilang
    // saat auto-sync me-render ulang dan tidak bocor antarproyek.
    if (proj && kerjaSendLastPid === proj.project_id) {
      ['kerja-magic-page', 'kerja-magic-validity', 'kerja-magic-mode', 'kerja-magic-wa-mode', 'kerja-client-pin']
        .forEach(id => { const el = document.getElementById(id); if (el) keep[id] = el.value; });
    }
    if (proj) kerjaSendLastPid = proj.project_id;
    const keepNa = {};
    ['kerja-warranty-na', 'kerja-domain-na', 'kerja-hosting-na']
      .forEach(id => { const el = document.getElementById(id); if (el) keepNa[id] = el.checked; });
    const en = isEn();
    const projectOptions = projects.length
      ? projects.map(p => '<option value="' + U.escapeHtml(p.project_id) + '"' +
          (proj && p.project_id === proj.project_id ? ' selected' : '') + '>' +
          U.escapeHtml(formatProjectOptionLabel(p)) + '</option>').join('')
      : '<option value="">' + U.escapeHtml(en ? 'No projects yet' : 'Belum ada proyek') + '</option>';
    const header =
      '<div class="kerja-head">' +
        '<div class="field kerja-project-field"><label for="adm-kerja-project">' +
          U.escapeHtml(en ? 'Project' : 'Proyek') + '</label>' +
          '<select id="adm-kerja-project">' + projectOptions + '</select></div>' +
        '<button type="button" class="btn btn-sm kerja-panic-btn" id="btn-kerja-panic">' +
          U.escapeHtml(en ? 'Panic: Old View' : 'Panik: Tampilan Lama') + '</button>' +
      '</div>';
    if (!proj) {
      wrap.innerHTML = header + '<p class="hint">' +
        U.escapeHtml(en ? 'Select or create a project first.' : 'Pilih atau buat proyek dulu.') + '</p>';
      return;
    }
    const q = kerjaQueueFor(proj);
    const brand = getProjectEffectiveBrand(proj) || proj.client_name || proj.project_id;
    const stageTitle = q.current_stage ? tl(q.current_stage.title || q.current_stage.phase || '-') : '-';
    const gateText = {
      blocked_dev: en ? 'Next stage: blocked — ' + q.dev_count + ' waiting on you'
        : 'Tahap berikutnya: terkunci — ' + q.dev_count + ' menunggu kamu',
      waiting_client: en ? 'Next stage: waiting on client' : 'Tahap berikutnya: menunggu klien',
      ready: en ? 'Next stage: ready' : 'Tahap berikutnya: siap lanjut',
      done: en ? 'All stages done' : 'Semua tahap selesai',
      archived: en ? 'Archived project' : 'Proyek arsip'
    }[q.gate] || q.gate;
    const sg = q.stage_gates || {};
    const summary =
      '<div class="kerja-summary" role="status">' +
        '<strong class="kerja-summary-name">' + U.escapeHtml(brand) + '</strong>' +
        '<span>' + U.escapeHtml((en ? 'Stage: ' : 'Tahap: ') + stageTitle) + '</span>' +
        '<span class="badge ' + (q.gate === 'blocked_dev' ? 'badge-warn' : 'badge-ok') + '">' +
          U.escapeHtml(gateText) + '</span>' +
        (sg.dp && sg.dp.yellow_flag
          ? '<span class="badge badge-warn kerja-yellow-flag">' + U.escapeHtml(en
              ? 'Yellow flag: work started, DP checklist not green yet'
              : 'Penanda kuning: kerja sudah jalan, checklist DP belum hijau') + '</span>'
          : '') +
        (sg.template
          ? '<span class="hint">' + U.escapeHtml((en ? 'Template: ' : 'Templat: ') +
              (sg.template.family_label || sg.template.family) + ' v' + sg.template.version +
              (sg.template_source === 'snapshot'
                ? (en ? ' (project snapshot)' : ' (snapshot proyek)')
                : (en ? ' (derived, snapshot on first stage move)' : ' (turunan, snapshot saat pindah tahap pertama)')) +
              (en ? ' · Required documents: ' : ' · Dokumen wajib: ') +
              (sg.template.required_documents || []).join(', ')) + '</span>'
          : '') +
      '</div>';
    const devList = q.dev.length
      ? '<ul class="kerja-list">' + q.dev.map(item =>
          '<li class="kerja-item"><span class="kerja-item-text">' +
            U.escapeHtml(en ? item.text_en : item.text_id) + '</span>' +
            kerjaItemActionHtml(item) + '</li>').join('') + '</ul>'
      : '<div class="kerja-done" role="status">' +
          U.escapeHtml(en ? 'All clear. Nothing is waiting on you for this project.'
            : 'Beres. Tidak ada yang menunggu kamu di proyek ini.') + '</div>';
    const clientList = q.client.length
      ? '<ul class="kerja-list kerja-list-muted">' + q.client.map(item =>
          '<li class="kerja-item"><span class="kerja-item-text">' +
            U.escapeHtml(en ? item.text_en : item.text_id) + '</span></li>').join('') + '</ul>'
      : '<p class="hint kerja-muted">' +
          U.escapeHtml(en ? 'Nothing is waiting on the client.' : 'Tidak ada yang menunggu klien.') + '</p>';

    const lockLabel = lt => en
      ? ({ hard_full: 'Hard lock (no override)', hard_partial: 'Hard lock (official go-live)',
          soft_dp: 'Soft DP lock (override with reason)', standard: 'Locked' }[lt] || 'Locked')
      : ({ hard_full: 'Kunci keras penuh (haram diterobos)',
          hard_partial: 'Kunci keras sebagian (go-live resmi)',
          soft_dp: 'Kunci lunak DP (terobos dengan alasan)', standard: 'Terkunci' }[lt] || 'Terkunci');
    const stageRows = (sg.stages && sg.stages.length)
      ? sg.stages.map(st => {
          const isCur = st.index === sg.current_index && !sg.all_done;
          const locked = st.entry_locked;
          const checklistHtml = '<ul class="kerja-checklist">' + st.checklist.map(item =>
            '<li class="kerja-check' + (item.ok ? ' kerja-check-ok' : ' kerja-check-missing') + '">' +
              '<span class="kerja-item-text">' + U.escapeHtml(item.ok ? '✓ ' : '✗ ') +
                U.escapeHtml(en ? item.label_en : item.label_id) + '</span>' +
              kerjaGateActionHtml(item) + '</li>').join('') + '</ul>';
          const missingText = locked && st.entry_missing.length
            ? '<div class="kerja-locked-note">' + U.escapeHtml((en ? 'Locked. Missing: ' : 'Terkunci. Kurang: ') +
                st.entry_missing.map(m => (en ? m.label_en : m.label_id)).join(', ') + '.') + '</div>'
            : (isCur && st.missing.length
              ? '<div class="kerja-locked-note">' + U.escapeHtml((en ? 'Missing to advance: ' : 'Kurang untuk lanjut: ') +
                  st.missing.map(m => (en ? m.label_en : m.label_id)).join(', ') + '.') + '</div>'
              : '');
          return '<li class="kerja-stage' + (isCur ? ' kerja-stage-current' : '') +
              (locked ? ' kerja-stage-locked' : '') + '">' +
            '<span class="kerja-item-text"><strong>' + U.escapeHtml(tl(st.title || '-')) + '</strong>' +
              (st.termin_badge ? ' <span class="badge badge-neutral">' + U.escapeHtml(st.termin_badge) + '</span>' : '') +
              (locked ? ' <span class="badge badge-warn">🔒 ' + U.escapeHtml(lockLabel(st.lock_type)) + '</span>' : '') +
              (st.green ? ' <span class="badge badge-ok">' + U.escapeHtml(en ? 'Checklist green' : 'Checklist hijau') + '</span>' : '') +
              missingText +
              '<details class="kerja-check-details"' + ((isCur || st.index === sg.next_index) ? ' open' : '') + '>' +
                '<summary>' + U.escapeHtml(en ? 'Required checklist' : 'Checklist wajib') + '</summary>' +
                checklistHtml + '</details></span>' +
            '<span class="badge ' + (st.status === 'DONE' ? 'badge-ok' : (isCur ? 'badge-warn' : 'badge-neutral')) + '">' +
              U.escapeHtml(U.translateStatusLabel(st.status || 'PENDING')) + '</span></li>';
        }).join('')
      : '<li class="hint">' + U.escapeHtml(en ? 'No stages yet.' : 'Belum ada tahapan.') + '</li>';
    const advanceHtml = sg.all_done
      ? '<div class="kerja-done" role="status">' + U.escapeHtml(en
          ? 'All stages are complete.' : 'Semua tahap selesai.') + '</div>'
      : '<div class="kerja-advance">' +
          '<button type="button" class="btn btn-sm" id="btn-kerja-stage-back"' +
            (sg.can_go_back ? '' : ' disabled') + '>' +
            U.escapeHtml(en ? 'Back a Stage' : 'Mundur Tahap') + '</button>' +
          (sg.can_advance
            ? '<button type="button" class="btn btn-sm btn-primary" id="btn-kerja-stage-advance">' +
                U.escapeHtml(en ? 'Advance to Next Stage' : 'Lanjut ke Tahap Berikutnya') + '</button>'
            : sg.can_override_advance
              ? '<span class="field kerja-override-field"><label for="kerja-override-reason">' +
                  U.escapeHtml(en ? 'Override reason (required, recorded)' : 'Alasan terobos (wajib, tercatat)') + '</label>' +
                  '<input type="text" id="kerja-override-reason" maxlength="500" placeholder="' +
                  U.escapeHtml(en ? 'e.g. client asked to start, DP transfer in progress'
                    : 'mis. klien minta mulai duluan, transfer DP sedang diproses') + '"></span>' +
                  '<button type="button" class="btn btn-sm btn-primary" id="btn-kerja-stage-override">🔒 ' +
                  U.escapeHtml(en ? 'Override Soft DP Lock & Advance' : 'Terobos Kunci Lunak DP & Lanjut') + '</button>'
              : '<button type="button" class="btn btn-sm" disabled>🔒 ' +
                  U.escapeHtml((en ? 'Advance Locked: ' : 'Lanjut Terkunci: ') + lockLabel(sg.advance_lock)) +
                  '</button>') +
          (sg.golive && sg.golive.applicable
            ? '<p class="hint kerja-muted">' + U.escapeHtml(sg.golive.locked
                ? (en ? 'Official domain go-live is locked until full payment; staging may stay open.'
                      : 'Go-live domain resmi terkunci sampai pelunasan penuh; staging tetap boleh dibuka.')
                : (en ? 'Full payment received: official domain go-live is unlocked.'
                      : 'Pelunasan penuh masuk: go-live domain resmi terbuka.')) + '</p>'
            : '') +
        '</div>';

    const docLabels = { proposal: 'Proposal & SOW', sla: 'SLA', bast: 'BAST',
      summary: en ? 'Progress Summary' : 'Ringkasan Progres',
      onesheet: en ? 'One-Page Project Summary' : 'Ringkasan Proyek Satu Halaman',
      uat: en ? 'UAT Sign-off' : 'Persetujuan UAT' };
    const kerjaDocDefs = devDocDefs(proj);
    const docRows = q.documents.map(row => {
      const doc = row.document;
      const safeUrl = doc ? U.sanitizeHttpUrl(doc.drive_url || '') : '';
      const docDef = kerjaDocDefs.find(d => d.kind === row.kind) || null;
      const docWaDis = (!safeUrl || (docDef && docDef.disabled))
        ? ' disabled title="' + U.escapeHtml((docDef && docDef.disabled) ||
            t('dev.doc_need_pdf', 'Buat PDF ke Drive dulu sebelum kirim WA.')) + '"'
        : ' title="' + U.escapeHtml(en
            ? 'Opens WhatsApp with the document + approval link — check, then send manually.'
            : 'Membuka WhatsApp berisi dokumen + link persetujuan — periksa, lalu kirim manual.') + '"';
      return '<li class="kerja-item"><span class="kerja-item-text">' +
        U.escapeHtml(docLabels[row.kind] || row.kind) +
        (doc ? ' <span class="badge badge-ok">v' + U.escapeHtml(doc.version) + '</span>' +
               ' <span class="hint">' + U.escapeHtml(doc.file_name || '') + '</span>'
             : ' <span class="badge badge-neutral">' + U.escapeHtml(t('dev.doc_not_made', 'Belum dibuat')) + '</span>') +
        '</span><span class="kerja-item-actions">' +
        '<button type="button" class="btn btn-sm" data-doc-preview="' + row.kind + '">' +
          U.escapeHtml(t('dev.doc_preview', 'Pratinjau')) + '</button>' +
        '<button type="button" class="btn btn-sm' + (doc ? '' : ' btn-primary') + '" data-doc-revise="' + row.kind + '">' +
          U.escapeHtml(doc ? t('dev.doc_revise', 'Revisi Dokumen') : t('dev.doc_create', 'Buat Dokumen')) + '</button>' +
        (safeUrl ? '<a class="btn btn-sm" href="' + U.escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer">' +
          U.escapeHtml(t('dev.doc_open_drive', 'Buka di Drive')) + '</a>' +
          '<button type="button" class="btn btn-sm" data-copy-url="' + U.escapeHtml(safeUrl) +
            '" data-copy-lbl="' + U.escapeHtml(t('dev.doc_copy_link', 'Salin Link Drive')) + '">' +
            U.escapeHtml(en ? 'Copy Link' : 'Salin Link') + '</button>' : '') +
        '<button type="button" class="btn btn-sm" data-doc-wa="' + row.kind + '"' + docWaDis + '>' +
          U.escapeHtml(doc && doc.pending_resend
            ? t('dev.doc_resend_wa', 'Konfirmasi Kirim Ulang')
            : t('dev.doc_send_wa', 'Kirim WA')) + '</button>' +
        '</span></li>';
    }).join('');

    const invoiceRows = q.invoices.length
      ? q.invoices.map(row => {
          const inv = row.invoice;
          const st = String(inv.status || '').toUpperCase();
          const invUrl = row.invoice_doc ? U.sanitizeHttpUrl(row.invoice_doc.drive_url || '') : '';
          const kwUrl = row.kwitansi_doc ? U.sanitizeHttpUrl(row.kwitansi_doc.drive_url || '') : '';
          return '<li class="kerja-item kerja-invoice"><span class="kerja-item-text">' +
            '<strong>' + U.escapeHtml(inv.invoice_no) + '</strong> · ' + U.escapeHtml(inv.title || '') +
            '<br><span class="hint">' + U.escapeHtml(U.formatIdr(inv.grand_total)) + ' · ' +
              U.escapeHtml(U.translateStatusLabel(inv.status)) +
              (inv.due_date ? ' · ' + U.escapeHtml(U.formatDateDisplay(inv.due_date, '')) : '') + '</span>' +
            '<br><span class="hint">' +
              U.escapeHtml((en ? 'Invoice PDF: ' : 'PDF Invoice: ') +
                (row.invoice_doc ? 'v' + row.invoice_doc.version : (en ? 'not generated' : 'belum dibuat'))) +
              (st === 'PAID' ? ' · ' + U.escapeHtml((en ? 'Receipt: ' : 'Kwitansi: ') +
                (row.kwitansi_doc ? 'v' + row.kwitansi_doc.version : (en ? 'not generated' : 'belum dibuat'))) : '') +
            '</span></span><span class="kerja-item-actions">' +
            '<button type="button" class="btn btn-sm" data-doc-preview="invoice" data-doc-invoice="' +
              U.escapeHtml(inv.invoice_no) + '">' + U.escapeHtml(t('dev.doc_preview', 'Pratinjau')) + '</button>' +
            '<button type="button" class="btn btn-sm' + (row.invoice_doc ? '' : ' btn-primary') +
              '" data-doc-revise="invoice" data-doc-invoice="' + U.escapeHtml(inv.invoice_no) + '">' +
              U.escapeHtml(row.invoice_doc ? (en ? 'Revise Invoice PDF' : 'Revisi PDF Invoice')
                : (en ? 'Generate Invoice PDF' : 'Buat PDF Invoice')) + '</button>' +
            (invUrl ? '<a class="btn btn-sm" href="' + U.escapeHtml(invUrl) + '" target="_blank" rel="noopener noreferrer">' +
              U.escapeHtml(en ? 'Open Invoice PDF' : 'Buka PDF Invoice') + '</a>' +
              '<button type="button" class="btn btn-sm" data-copy-url="' + U.escapeHtml(invUrl) +
                '" data-copy-lbl="' + U.escapeHtml(en ? 'Invoice PDF link' : 'Link PDF Invoice') + '">' +
                U.escapeHtml(en ? 'Copy Invoice Link' : 'Salin Link Invoice') + '</button>' : '') +
            '<button type="button" class="btn btn-sm" data-doc-wa="invoice" data-doc-invoice="' +
              U.escapeHtml(inv.invoice_no) + '"' +
              (invUrl ? ' title="' + U.escapeHtml(en
                  ? 'Opens WhatsApp with the invoice + approval link — check, then send manually.'
                  : 'Membuka WhatsApp berisi invoice + link persetujuan — periksa, lalu kirim manual.') + '"'
                : ' disabled title="' + U.escapeHtml(t('dev.doc_need_pdf', 'Buat PDF ke Drive dulu sebelum kirim WA.')) + '"') + '>' +
              U.escapeHtml(row.invoice_doc && row.invoice_doc.pending_resend
                ? t('dev.doc_resend_wa', 'Konfirmasi Kirim Ulang')
                : (en ? 'Send Invoice via WhatsApp' : 'Kirim WA Invoice')) + '</button>' +
            (st === 'PAID'
              ? '<button type="button" class="btn btn-sm' + (row.kwitansi_doc ? '' : ' btn-primary') +
                  '" data-doc-revise="kwitansi" data-doc-invoice="' + U.escapeHtml(inv.invoice_no) + '">' +
                  U.escapeHtml(row.kwitansi_doc ? (en ? 'Revise Receipt' : 'Revisi Kwitansi')
                    : (en ? 'Generate Receipt' : 'Buat Kwitansi')) + '</button>' +
                (kwUrl ? '<a class="btn btn-sm" href="' + U.escapeHtml(kwUrl) + '" target="_blank" rel="noopener noreferrer">' +
                  U.escapeHtml(en ? 'Open Receipt' : 'Buka Kwitansi') + '</a>' +
                  '<button type="button" class="btn btn-sm" data-copy-url="' + U.escapeHtml(kwUrl) +
                    '" data-copy-lbl="' + U.escapeHtml(en ? 'Receipt link' : 'Link Kwitansi') + '">' +
                    U.escapeHtml(en ? 'Copy Receipt Link' : 'Salin Link Kwitansi') + '</button>' : '') +
                '<button type="button" class="btn btn-sm" data-doc-wa="kwitansi" data-doc-invoice="' +
                  U.escapeHtml(inv.invoice_no) + '"' +
                  (kwUrl ? ' title="' + U.escapeHtml(en
                      ? 'Opens WhatsApp with the receipt + approval link — check, then send manually.'
                      : 'Membuka WhatsApp berisi kwitansi + link persetujuan — periksa, lalu kirim manual.') + '"'
                    : ' disabled title="' + U.escapeHtml(t('dev.doc_need_pdf', 'Buat PDF ke Drive dulu sebelum kirim WA.')) + '"') + '>' +
                  U.escapeHtml(row.kwitansi_doc && row.kwitansi_doc.pending_resend
                    ? t('dev.doc_resend_wa', 'Konfirmasi Kirim Ulang')
                    : (en ? 'Send Receipt via WhatsApp' : 'Kirim WA Kwitansi')) + '</button>'
              : '') +
            '</span></li>';
        }).join('')
      : '<li class="hint">' + U.escapeHtml(en ? 'No invoices yet.' : 'Belum ada invoice.') + '</li>';

    const urls = (proj.milestones && proj.milestones.urls) || {};
    const ho = proj.project_config && proj.project_config.document_handover;
    const driveUrl = proj.drive_folder_id
      ? U.sanitizeHttpUrl('https://drive.google.com/drive/folders/' + encodeURIComponent(proj.drive_folder_id), false) : '';
    const sheetUrl = U.sanitizeHttpUrl(ov.spreadsheet_url || (ov.settings && ov.settings.SPREADSHEET_URL) || '', false);
    const linkBtn = (url, label) => {
      const safe = U.sanitizeHttpUrl(url || '', false);
      return safe ? '<a class="btn btn-sm" href="' + U.escapeHtml(safe) + '" target="_blank" rel="noopener noreferrer">' +
        U.escapeHtml(label) + '</a>' : '';
    };
    const workLinks =
      linkBtn(urls.design, en ? 'Design' : 'Desain') +
      linkBtn(urls.staging, 'Staging') +
      linkBtn(urls.live, 'Live') +
      linkBtn(urls.admin, 'Admin') +
      linkBtn(driveUrl, en ? 'Project Drive Folder' : 'Folder Drive Proyek') +
      linkBtn(ho && ho.folder_url, en ? 'Final Folder' : 'Folder Final') +
      linkBtn(sheetUrl, 'Spreadsheet') +
      '<button type="button" class="btn btn-sm" id="btn-kerja-preview-client">' +
        U.escapeHtml(en ? 'Preview as Client' : 'Pratinjau sebagai Klien') + '</button>';

    const decisions = Array.isArray(proj.project_config && proj.project_config.decision_log)
      ? proj.project_config.decision_log : [];
    const decBadge = d => d === 'APPROVED' ? 'badge-ok' : (d === 'REJECTED' ? 'badge-err' : 'badge-warn');
    const decLabel = d => en
      ? ({ APPROVED: 'Approved', REJECTED: 'Rejected', PENDING: 'Pending' }[d] || d)
      : ({ APPROVED: 'Disetujui', REJECTED: 'Ditolak', PENDING: 'Menunggu keputusan' }[d] || d);
    const decisionRows = decisions.length
      ? decisions.map(d =>
          '<li class="kerja-item"><span class="kerja-item-text">' +
            '<span class="badge ' + decBadge(d.decision) + '">' + U.escapeHtml(decLabel(d.decision)) + '</span> ' +
            '<strong>' + U.escapeHtml(d.request || '') + '</strong>' +
            '<br><span class="hint">' + U.escapeHtml([d.date, d.requester,
              d.reason ? ((en ? 'Reason: ' : 'Alasan: ') + d.reason) : '',
              (en ? 'Recorded by ' : 'Dicatat oleh ') + (d.recorded_by || 'Sigit') + ' · ' + (d.recorded_at || '')
            ].filter(Boolean).join(' · ')) + '</span></span>' +
            (d.decision === 'PENDING'
              ? '<span class="kerja-item-actions">' +
                  '<button type="button" class="btn btn-sm" data-kerja-decide="APPROVED" data-kerja-dec-id="' +
                    U.escapeHtml(d.id) + '">' + U.escapeHtml(en ? 'Approve' : 'Setujui') + '</button>' +
                  '<button type="button" class="btn btn-sm" data-kerja-decide="REJECTED" data-kerja-dec-id="' +
                    U.escapeHtml(d.id) + '">' + U.escapeHtml(en ? 'Reject' : 'Tolak') + '</button></span>'
              : '') +
          '</li>').join('')
      : '<li class="hint">' + U.escapeHtml(en
          ? 'No client change requests recorded yet.'
          : 'Belum ada permintaan perubahan klien yang tercatat.') + '</li>';

    const viewEvents = Array.isArray(proj.project_config && proj.project_config.dev_view_events)
      ? proj.project_config.dev_view_events.slice().reverse() : [];
    const gateOverrides = Array.isArray(proj.project_config && proj.project_config.gate_overrides)
      ? proj.project_config.gate_overrides.slice().reverse() : [];
    const stageHistory = Array.isArray(proj.project_config && proj.project_config.stage_history)
      ? proj.project_config.stage_history.slice().reverse() : [];
    const gateRows = gateOverrides.map(o =>
        '<li class="kerja-item"><span class="kerja-item-text">' +
          '<span class="badge badge-warn">' + U.escapeHtml(en ? 'Soft lock override' : 'Terobos kunci lunak') + '</span> ' +
          '<strong>' + U.escapeHtml(o.stage_title || '') + '</strong> — ' + U.escapeHtml(o.reason || '') +
          '<br><span class="hint">' + U.escapeHtml((o.actor || 'Sigit') + ' · ' + (o.at || '') +
            ((o.missing && o.missing.length)
              ? ' · ' + (en ? 'missing then: ' : 'kurang saat itu: ') + o.missing.join(', ') : '')) +
          '</span></span></li>').join('') +
      stageHistory.map(h =>
        '<li class="kerja-item"><span class="kerja-item-text hint">' +
          U.escapeHtml((h.direction === 'back'
            ? (en ? 'Stage moved back: ' : 'Mundur tahap: ')
            : (en ? 'Stage advanced: ' : 'Maju tahap: ')) +
            (h.from_title || '') + ' → ' + (h.to_title || '') +
            ' · ' + (h.actor || 'Sigit') + ' · ' + (h.at || '') +
            (h.override_reason ? ' · ' + (en ? 'reason: ' : 'alasan: ') + h.override_reason : '')) +
          '</span></li>').join('');
    const eventRows = viewEvents.length
      ? viewEvents.map(e => '<li class="kerja-item"><span class="kerja-item-text hint">' +
          U.escapeHtml((e.event === 'panic_to_old'
            ? (en ? 'Panic to old view' : 'Panik ke tampilan lama')
            : (en ? 'Back to Work tab' : 'Kembali ke tab Kerja')) +
            ' · ' + (e.actor || 'Sigit') + ' · ' + (e.at || '')) + '</span></li>').join('')
      : '<li class="hint">' + U.escapeHtml(en ? 'Panic button has not been used.' : 'Tombol panik belum pernah dipakai.') + '</li>';

    // Form tanggal akhir + tidak berlaku per field (mis. hosting
    // GitHub Pages tanpa kedaluwarsa). N/A tercentang = tanggal mati
    // dan checklist serah terima menganggapnya terpenuhi; audit
    // siapa/kapan tampil di bawah field-nya.
    const renewalCfg = proj.project_config || {};
    const renewalNa = U.normalizeRenewalNa(renewalCfg.renewal_na, renewalCfg);
    const renewalField = (key, labelId, labelEn) => {
      const na = renewalNa[key] || null;
      return '<div class="field"><label for="kerja-' + key + '-end">' +
        U.escapeHtml(en ? labelEn : labelId) + '</label>' +
        '<input type="date" id="kerja-' + key + '-end" value="' +
        U.escapeHtml(renewalCfg[key + '_end_date'] || '') + '"' +
        (na ? ' disabled' : '') + '>' +
        '<label class="kerja-renewal-na"><input type="checkbox" id="kerja-' +
        key + '-na" data-kerja-renewal-na="' + key + '"' +
        (na ? ' checked' : '') + '> ' +
        U.escapeHtml(en ? 'Not applicable (no end date)'
          : 'Tidak berlaku (tanpa tanggal akhir)') + '</label>' +
        (na ? '<p class="hint kerja-muted">' + U.escapeHtml(
          (en ? 'Marked not applicable by ' : 'Ditandai tidak berlaku oleh ') +
          (na.by || 'Sigit') + (na.at ? ' · ' + na.at : '')) + '</p>' : '') +
        '</div>';
    };

    wrap.innerHTML = header + summary +
      '<section class="kerja-section" aria-label="Menunggu kamu"><h2 class="kerja-h2">' +
        U.escapeHtml(en ? 'Waiting on you' : 'Menunggu kamu') +
        ' <span class="badge ' + (q.dev_count ? 'badge-warn' : 'badge-ok') + '">' + q.dev_count + '</span></h2>' +
        devList + '</section>' +
      '<section class="kerja-section kerja-muted" aria-label="Menunggu Klien"><h2 class="kerja-h2">' +
        U.escapeHtml(en ? 'Waiting on Client' : 'Menunggu Klien') +
        ' <span class="badge badge-neutral">' + q.client_count + '</span></h2>' +
        clientList + '</section>' +
      kerjaSendSectionHtml(proj) +
      kerjaAddonSectionHtml(proj) +
      kerjaPhase5SectionHtml(proj) +
      '<section class="kerja-section"><h2 class="kerja-h2">' +
        U.escapeHtml(en ? 'Stages & Work Links' : 'Tahapan & Tautan Kerja') + '</h2>' +
        '<ul class="kerja-list">' + stageRows + '</ul>' + advanceHtml +
        '<div class="kerja-links">' + workLinks + '</div></section>' +
      '<section class="kerja-section"><h2 class="kerja-h2">' +
        U.escapeHtml(en ? 'Documents' : 'Dokumen') + '</h2>' +
        '<ul class="kerja-list">' + docRows + '</ul>' +
        '<div class="kerja-dec-form" id="kerja-renewal-form" style="margin-top:10px;">' +
          renewalField('warranty', 'Tanggal akhir garansi (checklist serah terima)', 'Warranty end date (handover checklist)') +
          renewalField('domain', 'Tanggal akhir domain', 'Domain end date') +
          renewalField('hosting', 'Tanggal akhir hosting', 'Hosting end date') +
          '<div class="kerja-dec-actions"><button type="button" class="btn btn-sm" id="btn-kerja-renewal-save">' +
            U.escapeHtml(en ? 'Save End Dates' : 'Simpan Tanggal Akhir') + '</button></div>' +
          '<p class="hint kerja-muted">' + U.escapeHtml(
            (urls.live ? (en ? 'Live link: ' : 'Tautan live: ') + urls.live
                       : (en ? 'Live link is empty — fill it in the project milestones (Live URL) before issuing the one-page summary.'
                             : 'Tautan live kosong — isi dulu di tahapan proyek (Tautan Website Resmi) sebelum menerbitkan ringkasan satu halaman.'))) +
          '</p></div></section>' +
      '<section class="kerja-section"><h2 class="kerja-h2">' +
        U.escapeHtml(en ? 'Invoices per Term' : 'Invoice per Termin') + '</h2>' +
        '<ul class="kerja-list">' + invoiceRows + '</ul></section>' +
      '<section class="kerja-section"><h2 class="kerja-h2">' +
        U.escapeHtml(en ? 'Client Decision / Change Log (developer only)' : 'Catatan Keputusan / Permintaan Perubahan Klien (khusus developer)') +
        '</h2>' +
        '<div class="kerja-dec-form">' +
          '<div class="field"><label for="kerja-dec-date">' + U.escapeHtml(en ? 'Date' : 'Tanggal') + '</label>' +
            '<input type="date" id="kerja-dec-date"></div>' +
          '<div class="field"><label for="kerja-dec-requester">' + U.escapeHtml(en ? 'Requested by' : 'Diminta oleh') + '</label>' +
            '<input type="text" id="kerja-dec-requester" maxlength="120" placeholder="' +
              U.escapeHtml(en ? 'Client name' : 'Nama klien') + '"></div>' +
          '<div class="field kerja-dec-wide"><label for="kerja-dec-request">' +
            U.escapeHtml(en ? 'Change request' : 'Permintaan perubahan') + '</label>' +
            '<input type="text" id="kerja-dec-request" maxlength="500"></div>' +
          '<div class="field"><label for="kerja-dec-decision">' + U.escapeHtml(en ? 'Decision' : 'Keputusan') + '</label>' +
            '<select id="kerja-dec-decision">' +
              '<option value="PENDING">' + U.escapeHtml(decLabel('PENDING')) + '</option>' +
              '<option value="APPROVED">' + U.escapeHtml(decLabel('APPROVED')) + '</option>' +
              '<option value="REJECTED">' + U.escapeHtml(decLabel('REJECTED')) + '</option>' +
            '</select></div>' +
          '<div class="field kerja-dec-wide"><label for="kerja-dec-reason">' +
            U.escapeHtml(en ? 'Reason (required if approved/rejected)' : 'Alasan (wajib bila disetujui/ditolak)') + '</label>' +
            '<input type="text" id="kerja-dec-reason" maxlength="500"></div>' +
          '<div class="kerja-dec-actions"><button type="button" class="btn btn-sm btn-primary" id="btn-kerja-dec-add">' +
            U.escapeHtml(en ? 'Record Decision' : 'Catat Keputusan') + '</button></div>' +
        '</div>' +
        '<ul class="kerja-list">' + decisionRows + '</ul></section>' +
      '<section class="kerja-section kerja-muted"><h2 class="kerja-h2">' +
        U.escapeHtml(en ? 'Project History — Stage Gates & View Events' : 'Riwayat Proyek — Gerbang Tahap & Peristiwa Tampilan') + '</h2>' +
        '<ul class="kerja-list kerja-list-muted">' + gateRows + eventRows + '</ul></section>';

    Object.keys(keep).forEach(id => {
      const el = document.getElementById(id);
      if (el && keep[id]) el.value = keep[id];
    });
    Object.keys(keepNa).forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.checked = keepNa[id];
      const dateEl = document.getElementById(id.replace(/-na$/, '-end'));
      if (dateEl) dateEl.disabled = keepNa[id];
    });
    const dateEl = document.getElementById('kerja-dec-date');
    if (dateEl && !dateEl.value) dateEl.value = new Date().toISOString().slice(0, 10);
  }

  async function recordKerjaViewEvent(event, fromTab) {
    const proj = selectedDevProject();
    if (!proj) return;
    try {
      const res = await Api.apiCall('adminRecordDevViewEvent', {
        adminToken: Api.getAdminToken(), projectId: proj.project_id,
        event, fromTab: fromTab || '', actor: 'Sigit'
      }, 'POST');
      if (res && res.ok) {
        if (!proj.project_config) proj.project_config = {};
        proj.project_config.dev_view_events = res.dev_view_events || proj.project_config.dev_view_events;
      }
    } catch (e) { /* pencatatan gagal tidak boleh menghalangi tombol panik */ }
  }

  async function handleKerjaPanic() {
    kerjaPanicActive = true;
    try { localStorage.setItem(KERJA_VIEW_KEY, 'lama'); } catch (e) {}
    const bar = document.getElementById('dev-panic-return-bar');
    if (bar) bar.classList.remove('hidden');
    switchDevTab(kerjaLastOldTab || 'dev-projects');
    await recordKerjaViewEvent('panic_to_old', 'dev-kerja');
    U.showToast(isEn()
      ? 'Old view restored. Data is unchanged; use the return button to go back to the Work tab.'
      : 'Tampilan lama dipulihkan. Data tidak berubah; pakai tombol kembali untuk balik ke tab Kerja.');
  }

  async function handleKerjaReturn() {
    kerjaPanicActive = false;
    try { localStorage.setItem(KERJA_VIEW_KEY, 'kerja'); } catch (e) {}
    const bar = document.getElementById('dev-panic-return-bar');
    if (bar) bar.classList.add('hidden');
    switchDevTab('dev-kerja');
    await recordKerjaViewEvent('return_to_kerja', kerjaLastOldTab || '');
    renderDevKerja();
  }


  async function handleKerjaWarrantySave(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const el = document.getElementById('kerja-warranty-end');
    const date = el ? el.value.trim() : '';
    await U.withButtonLock(btn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
      try {
        const res = await Api.apiCall('adminSetWarrantyEndDate', {
          adminToken: Api.getAdminToken(), projectId: proj.project_id,
          warrantyEndDate: date, actor: 'Sigit'
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to save warranty date.' : 'Gagal menyimpan tanggal garansi.'));
          return;
        }
        if (!proj.project_config) proj.project_config = {};
        proj.project_config.warranty_end_date = res.warranty_end_date || date;
        if (res.renewal_na) proj.project_config.renewal_na = res.renewal_na;
        renderDevDocumentActions(proj);
        U.showToast(isEn() ? 'Warranty end date saved.' : 'Tanggal akhir garansi tersimpan.');
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
  }

  async function handleKerjaAdvance(btn, override) {
    const proj = selectedDevProject();
    if (!proj) return;
    const reasonEl = document.getElementById('kerja-override-reason');
    const reason = reasonEl ? reasonEl.value.trim() : '';
    if (override && !reason) {
      U.showToast(isEn()
        ? 'Write the override reason first; it is recorded in the project history.'
        : 'Tulis dulu alasan terobosnya; alasan itu tercatat di riwayat proyek.');
      if (reasonEl) reasonEl.focus();
      return;
    }
    await U.withButtonLock(btn, isEn() ? 'Moving stage...' : 'Memindah tahap...', async () => {
      try {
        const res = await Api.apiCall('adminAdvanceStage', {
          adminToken: Api.getAdminToken(), projectId: proj.project_id,
          direction: 'forward', overrideReason: override ? reason : '', actor: 'Sigit'
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) ? res.error
            : (isEn() ? 'Stage is locked.' : 'Tahap terkunci.'));
          return;
        }
        if (res.milestones) proj.milestones = res.milestones;
        if (res.project_config) proj.project_config = res.project_config;
        if (res.active_pages) proj.active_pages = res.active_pages;
        renderDevKerja();
        U.showToast(override
          ? (isEn() ? 'Soft DP lock overridden with recorded reason. Yellow flag stays until the DP checklist is green.'
                    : 'Kunci lunak DP diterobos dengan alasan tercatat. Penanda kuning tetap tampil sampai checklist DP hijau.')
          : (isEn() ? 'Advanced to the next stage.' : 'Lanjut ke tahap berikutnya.'));
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
  }

  async function handleKerjaStageBack(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    await U.withButtonLock(btn, isEn() ? 'Moving stage...' : 'Memindah tahap...', async () => {
      try {
        const res = await Api.apiCall('adminAdvanceStage', {
          adminToken: Api.getAdminToken(), projectId: proj.project_id,
          direction: 'back', actor: 'Sigit'
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) ? res.error
            : (isEn() ? 'Could not move back.' : 'Gagal mundur tahap.'));
          return;
        }
        if (res.milestones) proj.milestones = res.milestones;
        if (res.project_config) proj.project_config = res.project_config;
        if (res.active_pages) proj.active_pages = res.active_pages;
        renderDevKerja();
        U.showToast(isEn() ? 'Moved back a stage.' : 'Mundur satu tahap.');
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
  }

  async function handleKerjaRenewalSave(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    const naVal = key => {
      const el = document.getElementById('kerja-' + key + '-na');
      return Boolean(el && el.checked);
    };
    await U.withButtonLock(btn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
      try {
        const res = await Api.apiCall('adminSetRenewalDates', {
          adminToken: Api.getAdminToken(), projectId: proj.project_id,
          warrantyEndDate: naVal('warranty') ? '' : val('kerja-warranty-end'),
          domainEndDate: naVal('domain') ? '' : val('kerja-domain-end'),
          hostingEndDate: naVal('hosting') ? '' : val('kerja-hosting-end'),
          renewalNa: {
            warranty: naVal('warranty'),
            domain: naVal('domain'),
            hosting: naVal('hosting')
          },
          actor: 'Sigit'
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) ? res.error
            : (isEn() ? 'Failed to save end dates.' : 'Gagal menyimpan tanggal akhir.'));
          return;
        }
        if (!proj.project_config) proj.project_config = {};
        proj.project_config.warranty_end_date = res.warranty_end_date || '';
        proj.project_config.domain_end_date = res.domain_end_date || '';
        proj.project_config.hosting_end_date = res.hosting_end_date || '';
        proj.project_config.renewal_na = res.renewal_na || {};
        renderDevKerja();
        U.showToast(isEn() ? 'Warranty/domain/hosting end dates saved.'
          : 'Tanggal akhir garansi/domain/hosting tersimpan.');
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
  }

  // Setujui review yang nyangkut PENDING_REVIEW langsung dari
  // Menunggu kamu (audit Edelweiss 20 Des), tanpa berburu tab lama.
  async function handleKerjaReviewApprove(btn) {
    const proj = selectedDevProject();
    if (!proj || !btn) return;
    const pageKey = btn.getAttribute('data-kerja-review-approve') || '';
    const submissionId = btn.getAttribute('data-kerja-review-sub') || '';
    if (!pageKey) return;
    await U.withButtonLock(btn, isEn() ? 'Approving...' : 'Menyetujui...', async () => {
      try {
        const res = await Api.apiCall('adminSetPageReview', {
          adminToken: Api.getAdminToken(), projectId: proj.project_id,
          pageKey, submissionId, reviewStatus: 'APPROVED',
          reviewNote: '', notifyClient: false
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) ? res.error
            : (isEn() ? 'Failed to approve review.' : 'Gagal menyetujui review.'));
          return;
        }
        await loadAdminOverview({ preserveForms: true });
        renderDevKerja();
        U.showToast(isEn()
          ? 'Review ' + pageKey + ' approved.'
          : 'Review ' + pageKey + ' disetujui.');
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
  }

  // Pratinjau isi paket final versi terbaru, lalu satu klik sinkron.
  function handleKerjaFinalSync(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const check = devHandoverCheck(proj);
    if (!check.allSafe) {
      const blockers = check.blockers.map(b => b.kind + ' (' + devHandoverStatusText(b.status) + ')').join('; ');
      U.showToast((isEn() ? 'Final package cannot sync yet: ' : 'Paket final belum bisa disinkronkan: ') + blockers);
      switchDevTab('dev-projects');
      const docCard = document.getElementById('adm-doc-card');
      if (docCard) docCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const list = check.documents.map((d, i) =>
      (i + 1) + '. ' + (d.file_name || d.title || d.kind) + ' v' + d.version).join('\n');
    U.openConfirmModal({
      title: isEn() ? 'Preview: sync final folder?' : 'Pratinjau: sinkronkan folder final?',
      desc: (isEn()
        ? 'The final folder and portal list will hold exactly these latest versions:\n\n'
        : 'Folder final dan daftar portal akan berisi persis versi terbaru berikut:\n\n') + list,
      okLabel: isEn() ? 'Sync Now' : 'Sinkronkan Sekarang',
      onConfirm: async () => {
        const ho = proj.project_config && proj.project_config.document_handover;
        await U.withButtonLock(btn, isEn() ? 'Syncing...' : 'Menyinkronkan...', async () => {
          try {
            const res = await Api.apiCall('adminPrepareDocumentHandover', {
              adminToken: Api.getAdminToken(), projectId: proj.project_id,
              sharing: ho && ho.sharing !== 'private' ? ho.sharing : 'link_view'
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok && res.handover) {
              if (!proj.project_config) proj.project_config = {};
              proj.project_config.document_handover = res.handover;
              renderDevDocumentActions(proj);
              U.showToast(res.already_prepared
                ? (isEn() ? 'Final folder already matches the latest versions.' : 'Folder final sudah sama persis versi terbaru.')
                : (isEn() ? 'Final folder synced; portal list matches it exactly.' : 'Folder final tersinkron; daftar portal sama persis.'));
            } else {
              U.showToast((res && res.error) ? res.error : (isEn() ? 'Final folder sync failed.' : 'Sinkronisasi folder final gagal.'));
            }
          } catch (err) {
            U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
          }
        });
      }
    });
  }

  async function handleKerjaDecisionAdd(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    const payload = {
      adminToken: Api.getAdminToken(), projectId: proj.project_id,
      date: val('kerja-dec-date'), request: val('kerja-dec-request'),
      requester: val('kerja-dec-requester'), decision: val('kerja-dec-decision') || 'PENDING',
      reason: val('kerja-dec-reason'), actor: 'Sigit'
    };
    if (!payload.request || !payload.requester) {
      U.showToast(isEn() ? 'Fill in the change request and who requested it.'
        : 'Isi permintaan perubahan dan siapa yang meminta.');
      return;
    }
    if (payload.decision !== 'PENDING' && !payload.reason) {
      U.showToast(isEn() ? 'Reason is required for approved/rejected decisions.'
        : 'Alasan wajib diisi untuk keputusan disetujui/ditolak.');
      return;
    }
    await U.withButtonLock(btn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
      try {
        const res = await Api.apiCall('adminAddDecisionLog', payload, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to record decision.' : 'Gagal mencatat keputusan.'));
          return;
        }
        if (!proj.project_config) proj.project_config = {};
        proj.project_config.decision_log = res.decision_log || [];
        ['kerja-dec-request', 'kerja-dec-reason'].forEach(id => {
          const el = document.getElementById(id); if (el) el.value = '';
        });
        renderDevKerja();
        U.showToast(isEn() ? 'Decision recorded (developer only).' : 'Keputusan tercatat (khusus developer).');
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
  }

  async function handleKerjaDecide(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const decision = btn.getAttribute('data-kerja-decide');
    const entryId = btn.getAttribute('data-kerja-dec-id');
    const reasonEl = document.getElementById('kerja-dec-reason');
    const reason = reasonEl ? reasonEl.value.trim() : '';
    if (!reason) {
      U.showToast(isEn()
        ? 'Write the reason in the Reason field first, then approve/reject.'
        : 'Tulis dulu alasannya di kolom Alasan, baru setujui/tolak.');
      if (reasonEl) reasonEl.focus();
      return;
    }
    await U.withButtonLock(btn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
      try {
        const res = await Api.apiCall('adminUpdateDecisionLog', {
          adminToken: Api.getAdminToken(), projectId: proj.project_id,
          entryId, decision, reason, actor: 'Sigit'
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        if (!res || !res.ok) {
          U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to update decision.' : 'Gagal memperbarui keputusan.'));
          return;
        }
        if (!proj.project_config) proj.project_config = {};
        proj.project_config.decision_log = res.decision_log || [];
        if (reasonEl) reasonEl.value = '';
        renderDevKerja();
        U.showToast(isEn() ? 'Decision updated.' : 'Keputusan diperbarui.');
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
  }

  function selectedDevProject() {
    const ov = Api.HubState.adminOverview || {};
    const pid = (document.getElementById('adm-project-select') || {}).value ||
      (document.getElementById('adm-kerja-project') || {}).value || devExplicitProjectId || '';
    return (ov.projects || []).find(p => p.project_id === pid) || null;
  }
  async function handleDevDocPreview(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const def = kerjaDocDefFromButton(btn, 'data-doc-preview');
    if (!def || def.disabled) return;
    await U.withButtonLock(btn, isEn() ? 'Loading...' : 'Memuat...', async () => {
      const doc = await fetchDevDocument(proj, def);
      if (doc) { U.openPrintDocumentPreview(doc); U.showToast(doc.title + ' · ' + doc.docNo); }
    });
  }
  async function generateDevDocument(btn, proj, def, opts) {
    const o = opts || {};
    const doc = o.doc || await fetchDevDocument(proj, def);
    if (!doc) return null;
    const sharingEl = document.getElementById('adm-doc-sharing');
    const sharing = sharingEl ? sharingEl.value : 'link_view';
    let sourceHash = o.sourceHash || '';
    if (!sourceHash && Api.sha256Hex) {
      try {
        const fpDoc = await fetchDevDocument(proj, def, { fingerprint: true });
        if (fpDoc) sourceHash = Api.sha256Hex(fpDoc.standaloneHtml || fpDoc.html || '');
      } catch (e) { sourceHash = ''; }
    }
    let result = null;
    await U.withButtonLock(btn, t('dev.doc_generating', 'Membuat PDF...'), async () => {
      try {
        const res = await Api.apiCall('adminGenerateDocumentPdf', {
          adminToken: Api.getAdminToken(), projectId: proj.project_id,
          kind: def.kind, title: doc.title, docNo: doc.docNo,
          filename: doc.filename, projectName: doc.projectName || '', invoiceNo: def.invoice ? def.invoice.invoice_no : '',
          sharing: sharing, html: doc.standaloneHtml,
          revisionReason: o.reason || '', revokePrevious: o.revokePrevious !== false,
          replaceInPlace: Boolean(o.replaceInPlace),
          replaceDocumentId: o.replaceDocumentId || '',
          autoUpdate: Boolean(o.autoUpdate), sourceHash: sourceHash,
          verifyToken: doc.verifyToken || '', statusLabel: doc.statusLabel || '',
          statusLabelEn: doc.statusLabelEn || '',
          snapshot: o.snapshot || null,
          standardVersion: U.DOC_STANDARD_VERSION || 3,
          templateVersion: (doc && doc.templateVersion) || U.DOC_TEMPLATE_VERSION || '',
          gateOverrideReason: o.gateOverrideReason || ''
        }, 'POST');
        if (checkAuthExpiredResponse(res)) return;
        result = res;
        if (res && res.ok && res.document) {
          if (!proj.project_config) proj.project_config = {};
          proj.project_config.generated_documents = res.generated_documents || [];
          if (res.project_drive_folder_id) {
            proj.drive_folder_id = res.project_drive_folder_id;
            const admDriveEl = document.getElementById('adm-drive-folder-id');
            if (admDriveEl) admDriveEl.value = res.project_drive_folder_id;
            if (typeof updateProjectDriveFolderUI === 'function') updateProjectDriveFolderUI(res.project_drive_folder_id);
          }
          if (res.client_docs_root_folder_id) {
            const ovNow = Api.HubState.adminOverview || {};
            ovNow.client_docs_root_folder_id = res.client_docs_root_folder_id;
            ovNow.client_docs_root_url = res.client_docs_root_url || ovNow.client_docs_root_url || '';
            if (ovNow.settings) ovNow.settings.CLIENT_DOCS_ROOT_FOLDER_ID = res.client_docs_root_folder_id;
            const rootEl = document.getElementById('adm-root-drive-id');
            if (rootEl) rootEl.value = res.client_docs_root_folder_id;
            const hintEl = document.getElementById('adm-docs-root-hint');
            if (hintEl) hintEl.textContent = res.client_docs_root_folder_name || hintEl.textContent;
            const openEl = document.getElementById('adm-open-drive-link');
            const safeRootUrl = U.sanitizeHttpUrl(res.client_docs_root_url || '');
            if (openEl && safeRootUrl) openEl.href = safeRootUrl;
          }
          renderDevDocumentActions(proj);
          // Backend menyinkronkan paket final di aksi generate yang
          // sama; pakai hasilnya langsung, jangan percobaan kedua
          // yang bisa gagal diam-diam.
          if (res.handover) {
            proj.project_config.document_handover = res.handover;
            renderDevDocumentActions(proj);
            renderDevKerja();
            if (res.handover_sync_warning && !o.quiet) {
              U.showToast(res.handover_sync_warning);
            } else if (res.handover_synced && !o.quiet) {
              U.showToast(isEn()
                ? 'Final folder synced to the latest versions; portal list matches it exactly.'
                : 'Folder final tersinkron ke versi terbaru; daftar portal sama persis.');
            }
          }
          const hoNow = !res.handover &&
            proj.project_config && proj.project_config.document_handover;
          if (hoNow && !o.skipFinalSync) {
            try {
              const syncRes = await Api.apiCall('adminPrepareDocumentHandover', {
                adminToken: Api.getAdminToken(), projectId: proj.project_id,
                sharing: hoNow.sharing === 'private' ? 'link_view' : (hoNow.sharing || 'link_view')
              }, 'POST');
              if (syncRes && syncRes.ok && syncRes.handover) {
                proj.project_config.document_handover = syncRes.handover;
                renderDevDocumentActions(proj);
                if (!syncRes.already_prepared && !o.quiet) {
                  U.showToast(isEn()
                    ? 'Final folder synced to the latest versions; portal list matches it exactly.'
                    : 'Folder final tersinkron ke versi terbaru; daftar portal sama persis.');
                }
              } else if (!o.quiet) {
                U.showToast(isEn()
                  ? 'Document issued. Final folder sync is waiting in Waiting on you (checklist not safe yet).'
                  : 'Dokumen terbit. Sinkronisasi folder final menunggu di Menunggu kamu (checklist belum aman).');
              }
            } catch (syncErr) { /* antrean Menunggu kamu tetap menangkapnya */ }
          }
          if (!o.quiet) U.showToast(t('dev.doc_generated', 'PDF {name} tersimpan di Drive ({folder}).',
            { name: res.document.file_name, folder: res.document.folder_name }) +
            (res.placement_warning ? ' ' + res.placement_warning : ''));
        } else {
          U.showToast((res && res.error) ? res.error : t('dev.doc_generate_failed', 'Gagal membuat PDF.'));
        }
      } catch (err) {
        U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
      }
    });
    return result;
  }
  /* --- Auto-update PDF hybrid: debounce setelah data sumber disimpan.
     Belum terkirim: versi baru otomatis + link lama dicabut. Sudah pernah
     disiapkan kirim: versi baru disiapkan, link lama tetap aktif, kirim
     ulang wajib konfirmasi. Disetujui/dibayar: tidak auto-update. --- */
  let docAutoTimer = null;
  let docAutoRunning = false;
  const docAutoQueue = new Map();
  function scheduleDocumentAutoUpdate(projectId, sourceAction) {
    if (!projectId || !Api.getAdminToken()) return;
    docAutoQueue.set(projectId, sourceAction || 'source-save');
    if (docAutoTimer) clearTimeout(docAutoTimer);
    docAutoTimer = setTimeout(runDocumentAutoUpdate, 2500);
  }
  async function runDocumentAutoUpdate() {
    if (docAutoRunning) {
      docAutoTimer = setTimeout(runDocumentAutoUpdate, 2500);
      return;
    }
    const queued = Array.from(docAutoQueue.entries());
    docAutoQueue.clear();
    if (!queued.length) return;
    docAutoRunning = true;
    try {
      await loadAdminOverview({ preserveForms: true, silent: true });
      for (const [projectId, sourceAction] of queued) {
        const ov = Api.HubState.adminOverview || {};
        const proj = (ov.projects || []).find(p => p.project_id === projectId);
        if (!proj) continue;
        for (const def of devDocDefs(proj)) {
          if (def.disabled) continue;
          const meta = latestGeneratedDoc(proj, def);
          if (!meta) continue;
          if (devDocLockInfo(proj, def)) continue;
          const fpDoc = await fetchDevDocument(proj, def, { fingerprint: true });
          if (!fpDoc || !Api.sha256Hex) continue;
          const sourceHash = Api.sha256Hex(fpDoc.standaloneHtml || fpDoc.html || '');
          if (meta.source_hash && meta.source_hash === sourceHash) continue;
          const validation = devDocValidation(proj, def, fpDoc);
          if (validation.errors.length) continue;
          const sentBefore = Boolean(meta.send_prepared_at);
          const res = await generateDevDocument(null, proj, def, {
            autoUpdate: true, sourceHash, quiet: true,
            reason: t('dev.doc_auto_reason', 'Auto-update setelah data sumber berubah ({action})', { action: sourceAction }),
            // Versi lama dicabut berbaginya secara bawaan, termasuk
            // yang sudah pernah disiapkan kirim: link basi (mis.
            // invoice BELUM LUNAS) tidak boleh tetap hidup.
            revokePrevious: true
          });
          if (res && res.ok && res.document && !res.auto_skipped) {
            U.showToast(res.document.pending_resend
              ? t('dev.doc_auto_pending', '{title} v{v} siap. Periksa lalu konfirmasi kirim ulang.', { title: res.document.title, v: res.document.version })
              : t('dev.doc_auto_done', '{title} otomatis diperbarui ke v{v}.', { title: res.document.title, v: res.document.version }));
          }
        }
        renderDevDocumentActions(proj);
        // Antrean Menunggu kamu harus langsung mencerminkan hasil
        // auto-update (folder final basi / review nyangkut), bukan
        // menunggu render berikutnya.
        renderDevKerja();
      }
    } catch (err) {
      U.showToast(t('dev.doc_auto_failed', 'Auto-update PDF gagal: {error}', { error: err.message || err }));
    } finally {
      docAutoRunning = false;
      if (docAutoQueue.size) docAutoTimer = setTimeout(runDocumentAutoUpdate, 2500);
    }
  }

  /* --- Satu flow Revisi Dokumen: cek data -> alasan -> pratinjau -> simpan
     versi baru -> pilihan kirim. Versi lama resmi digantikan; link lama
     bisa sekalian dicabut. Dokumen yang sudah disetujui/dibayar dikunci
     dengan panduan addendum/invoice baru + pengakuan eksplisit. --- */
  let docReviseState = null;
  function devDocLockInfo(proj, def) {
    const ov = Api.HubState.adminOverview || {};
    if (def.kind === 'proposal' && isDevProjectProposalLocked(proj, ov)) {
      return t('dev.doc_lock_proposal', 'Proposal ini sudah disetujui klien. Perubahan isi sebaiknya lewat addendum, bukan mengubah proposal yang jadi dasar persetujuan. Revisi di sini hanya untuk koreksi yang tidak mengubah kesepakatan.');
    }
    if (def.kind === 'invoice' && def.invoice &&
        String(def.invoice.status || '').toUpperCase() === 'PAID') {
      return t('dev.doc_lock_paid', 'Invoice ini sudah dibayar. Perubahan nominal sebaiknya lewat invoice baru/kredit, bukan mengubah invoice yang jadi dasar pembayaran. Revisi di sini hanya untuk koreksi yang tidak mengubah nominal.');
    }
    if (def.kind === 'kwitansi') {
      return t('dev.doc_lock_receipt', 'Kwitansi adalah bukti pembayaran lunas. Revisi hanya untuk koreksi tampilan/data yang tidak mengubah nominal dan tanggal bayar.');
    }
    return '';
  }
  function devDocValidation(proj, def, doc) {
    const ov = Api.HubState.adminOverview || {};
    const gate = U.evaluateDocumentGate({
      kind: def.kind, project: proj, invoice: def.invoice, doc,
      meta: latestGeneratedDoc(proj, def),
      requireFinal: Boolean(doc && String(doc.statusLabel || '').toUpperCase() === 'FINAL')
    });
    const errors = gate.errors.map(e => isEn() ? e.text_en : e.text_id);
    const warnings = gate.warnings.map(w => isEn() ? w.text_en : w.text_id);
    const sharingEl = document.getElementById('adm-doc-sharing');
    if (sharingEl && sharingEl.value === 'client_email' &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(proj.client_email || ''))) {
      errors.push(t('dev.doc_val_email', 'Berbagi hanya email klien dipilih, tetapi email klien belum valid.'));
    }
    if (!U.buildWaHref(getResolvedProjectClientWa(proj, ov), 'x')) {
      warnings.push(t('dev.doc_val_wa', 'Nomor WhatsApp klien belum ada/tidak valid, jadi tombol Kirim WA belum bisa dipakai.'));
    }
    return { errors, warnings, gate };
  }
  function docReviseEls() {
    return {
      modal: document.getElementById('doc-revise-modal'),
      title: document.getElementById('doc-revise-title'),
      body: document.getElementById('doc-revise-body'),
      foot: document.getElementById('doc-revise-foot')
    };
  }
  function closeDocRevise() {
    docReviseState = null;
    U.closeModalAccessible('doc-revise-modal');
  }
  function renderDocReviseForm() {
    const st = docReviseState;
    const els = docReviseEls();
    if (!st || !els.body) return;
    const meta = st.meta;
    const v = st.validation;
    const list = (items, cls) => items.length
      ? '<div class="alert ' + cls + '"><ul style="margin:0;padding-left:18px;">' +
        items.map(x => '<li>' + U.escapeHtml(x) + '</li>').join('') + '</ul></div>' : '';
    els.title.textContent = (meta ? t('dev.doc_revise', 'Revisi Dokumen') : t('dev.doc_create', 'Buat Dokumen')) +
      ' · ' + st.doc.title;
    els.body.innerHTML =
      '<p class="hint" style="margin-top:0;">' + U.escapeHtml(
        t('dev.doc_revise_intro', 'Dokumen dibuat dari data proyek yang sudah ada. Simpan membuat versi baru; versi lama tidak ditimpa dan resmi digantikan.')) + '</p>' +
      '<div class="doc-center-meta">' + U.escapeHtml(
        st.doc.docNo + ' · ' + (meta
          ? t('dev.doc_revise_current', 'versi sekarang v{v} · {when}', { v: meta.version, when: meta.generated_at || '-' })
          : t('dev.doc_not_made', 'Belum dibuat'))) + '</div>' +
      (st.lock ? '<div class="alert alert-warn"><strong>' +
        U.escapeHtml(t('dev.doc_lock_title', 'Dokumen terkunci')) + '</strong><p style="margin:6px 0 0;">' +
        U.escapeHtml(st.lock) + '</p></div>' : '') +
      (v.gate && v.gate.highlights && v.gate.highlights.length
        ? '<div class="doc-gate-highlights"><strong>' +
          U.escapeHtml(isEn() ? 'Check these risky / changed fields first:' : 'Periksa dulu field berisiko / berubah ini:') +
          '</strong><ul>' + v.gate.highlights.map(h =>
            '<li class="doc-gate-' + U.escapeHtml(h.state) + '"><span>' +
            U.escapeHtml(isEn() ? h.label_en : h.label_id) + ': <strong>' + U.escapeHtml(h.value) + '</strong></span>' +
            '<span class="badge ' + (h.state === 'error' ? 'badge-err' : (h.state === 'warn' || h.state === 'changed' ? 'badge-warn' : 'badge-neutral')) + '">' +
            U.escapeHtml({ error: isEn() ? 'BLOCKED' : 'TERBLOKIR', warn: isEn() ? 'CHECK' : 'PERIKSA',
              changed: isEn() ? 'CHANGED' : 'BERUBAH', new: isEn() ? 'NEW' : 'BARU',
              risk: isEn() ? 'RISKY' : 'BERISIKO', same: isEn() ? 'SAME' : 'SAMA' }[h.state] || h.state) +
            '</span></li>').join('') + '</ul></div>'
        : '') +
      (v.gate && v.gate.checklist && v.gate.checklist.length
        ? '<div class="doc-gate-highlights"><strong>' +
          U.escapeHtml(isEn() ? 'Document legal checklist:' : 'Checklist valid/legal dokumen:') +
          '</strong><ul>' + v.gate.checklist.map(c =>
            '<li><span>' + U.escapeHtml(isEn() ? c.label_en : c.label_id) + '</span>' +
            '<span class="badge ' + (c.ok ? 'badge-ok' : 'badge-warn') + '">' +
            U.escapeHtml(c.ok ? (isEn() ? 'OK' : 'LENGKAP') : (isEn() ? 'MISSING' : 'KURANG')) +
            '</span></li>').join('') + '</ul></div>'
        : '') +
      list(v.errors, 'alert-err') + list(v.warnings, 'alert-warn') +
      (v.warnings.length
        ? '<label class="hint" style="display:flex;gap:8px;align-items:flex-start;">' +
          '<input type="checkbox" id="doc-revise-warn-ack"> <span>' +
          U.escapeHtml(isEn()
            ? 'I have checked the yellow warnings above; issue anyway (reason recorded below / in revision reason).'
            : 'Saya sudah memeriksa peringatan kuning di atas; tetap terbitkan (alasan tercatat di bawah / alasan revisi).') +
          '</span></label>' +
          (meta ? '' : '<div class="field"><label class="form-label" for="doc-revise-warn-reason">' +
            U.escapeHtml(isEn() ? 'Reason for passing yellow warnings (recorded)' : 'Alasan melewati peringatan kuning (tercatat)') +
            '</label><input type="text" id="doc-revise-warn-reason" maxlength="240"></div>')
        : '') +
      (!v.errors.length && !v.warnings.length
        ? '<div class="alert alert-ok">' + U.escapeHtml(t('dev.doc_val_ok', 'Data utama lengkap. Cek pratinjau sebelum simpan.')) + '</div>' : '') +
      (meta
        ? '<div class="field"><label class="form-label" for="doc-revise-reason">' +
          U.escapeHtml(t('dev.doc_reason_required', 'Alasan revisi (wajib)')) + '</label>' +
          '<textarea id="doc-revise-reason" class="form-textarea" rows="2" maxlength="240" placeholder="' +
          U.escapeHtml(t('dev.doc_reason_ph', 'Contoh: koreksi nama brand dan tanggal jatuh tempo')) + '"></textarea></div>' +
          '<label class="hint" style="display:flex;gap:8px;align-items:flex-start;">' +
          '<input type="checkbox" id="doc-revise-replace"' + (meta.send_prepared_at ? ' checked' : '') + '> <span>' +
          U.escapeHtml(t('dev.doc_replace_in_place', 'Perbarui file yang sama, link tidak berubah (untuk koreksi dokumen yang sudah terkirim, mis. pasang stempel + tanda tangan).')) +
          '</span></label>' +
          '<label class="hint" style="display:flex;gap:8px;align-items:flex-start;">' +
          '<input type="checkbox" id="doc-revise-revoke" checked> <span>' +
          U.escapeHtml(t('dev.doc_revoke_old', 'Cabut link versi lama supaya klien tidak membuka versi lama (file tetap tersimpan di Drive).')) +
          '</span></label>'
        : '') +
      (st.lock
        ? '<label class="hint" style="display:flex;gap:8px;align-items:flex-start;">' +
          '<input type="checkbox" id="doc-revise-ack"> <span>' +
          U.escapeHtml(t('dev.doc_lock_ack', 'Saya paham dokumen ini sudah disetujui/dibayar dan revisi ini tidak mengubah kesepakatan atau nominal.')) +
          '</span></label>'
        : '');
    els.foot.innerHTML =
      '<button type="button" class="btn" id="btn-doc-revise-cancel">' +
        U.escapeHtml(t('common.cancel', 'Batal')) + '</button>' +
      '<button type="button" class="btn" id="btn-doc-revise-preview">' +
        U.escapeHtml(t('dev.doc_preview', 'Pratinjau')) + '</button>' +
      '<button type="button" class="btn btn-primary" id="btn-doc-revise-save">' +
        U.escapeHtml(meta ? t('dev.doc_revise_save', 'Simpan Versi Baru') : (isEn() ? 'Issue PDF to Drive' : 'Terbitkan PDF ke Drive')) +
      '</button>';
    const saveBtn = document.getElementById('btn-doc-revise-save');
    const replaceEl = document.getElementById('doc-revise-replace');
    const syncReplace = () => {
      const revokeEl = document.getElementById('doc-revise-revoke');
      const on = Boolean(replaceEl && replaceEl.checked);
      if (revokeEl) revokeEl.disabled = on;
      if (meta) saveBtn.textContent = on
        ? t('dev.doc_replace_save', 'Simpan di File yang Sama')
        : t('dev.doc_revise_save', 'Simpan Versi Baru');
    };
    if (replaceEl) replaceEl.addEventListener('change', syncReplace);
    syncReplace();
    const syncSave = () => {
      const reasonEl = document.getElementById('doc-revise-reason');
      const ackEl = document.getElementById('doc-revise-ack');
      const warnAckEl = document.getElementById('doc-revise-warn-ack');
      const warnReasonEl = document.getElementById('doc-revise-warn-reason');
      saveBtn.disabled = Boolean(v.errors.length ||
        (meta && (!reasonEl || reasonEl.value.trim().length < 3)) ||
        (v.warnings.length && (!warnAckEl || !warnAckEl.checked)) ||
        (v.warnings.length && !meta && (!warnReasonEl || warnReasonEl.value.trim().length < 3)) ||
        (st.lock && (!ackEl || !ackEl.checked)));
    };
    ['doc-revise-reason', 'doc-revise-ack', 'doc-revise-warn-ack', 'doc-revise-warn-reason'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', syncSave);
      if (el) el.addEventListener('change', syncSave);
    });
    syncSave();
    document.getElementById('btn-doc-revise-cancel').onclick = closeDocRevise;
    document.getElementById('btn-doc-revise-preview').onclick = () => {
      U.openPrintDocumentPreview(st.doc);
    };
    saveBtn.onclick = () => saveDocRevision(saveBtn);
  }
  async function saveDocRevision(saveBtn) {
    const st = docReviseState;
    if (!st) return;
    const proj = selectedDevProject();
    if (!proj || proj.project_id !== st.projectId) { closeDocRevise(); return; }
    let def = devDocDefs(proj).find(d => d.kind === st.kind);
    if (st.invoiceNo) {
      const inv = devDocInvoices(proj).find(x => x.invoice_no === st.invoiceNo) || null;
      if (inv) def = { kind: st.kind, invoice: inv, disabled: '' };
    }
    if (!def || def.disabled) { closeDocRevise(); return; }
    const reasonEl = document.getElementById('doc-revise-reason');
    const warnReasonEl = document.getElementById('doc-revise-warn-reason');
    const revokeEl = document.getElementById('doc-revise-revoke');
    const replaceEl = document.getElementById('doc-revise-replace');
    const replaceInPlace = Boolean(replaceEl && replaceEl.checked);
    const reason = (reasonEl ? reasonEl.value.trim() : '') ||
      (warnReasonEl ? warnReasonEl.value.trim() : '');
    // Ambil data terbaru tepat sebelum simpan agar tidak basi.
    const freshDoc = await fetchDevDocument(proj, def);
    if (!freshDoc) return;
    const freshValidation = devDocValidation(proj, def, freshDoc);
    if (freshValidation.errors.length) {
      st.doc = freshDoc; st.validation = freshValidation;
      renderDocReviseForm();
      const r2 = document.getElementById('doc-revise-reason');
      if (r2) r2.value = reason;
      const rp2 = document.getElementById('doc-revise-replace');
      if (rp2) { rp2.checked = replaceInPlace; rp2.dispatchEvent(new Event('change')); }
      return;
    }
    const res = await generateDevDocument(saveBtn, proj, def, {
      doc: freshDoc, reason,
      gateOverrideReason: freshValidation.warnings.length ? reason : '',
      snapshot: freshValidation.gate ? freshValidation.gate.snapshot : null,
      revokePrevious: !replaceInPlace && Boolean(revokeEl && revokeEl.checked),
      replaceInPlace,
      replaceDocumentId: replaceInPlace && st.meta ? st.meta.id : ''
    });
    if (!res || !res.ok || !res.document) return;
    const els = docReviseEls();
    const sup = (res.superseded_versions || []).map(x => 'v' + x).join(', ');
    const rev = (res.revoked_versions || []).map(x => 'v' + x).join(', ');
    els.title.textContent = t('dev.doc_revise_done', 'Dokumen tersimpan');
    els.body.innerHTML =
      '<div class="alert alert-ok"><strong>' + U.escapeHtml(
        (res.replaced_in_place
          ? t('dev.doc_replace_saved', '{name} versi {v} diperbarui di file yang sama. Link Drive tetap sama, tidak perlu kirim ulang.', { name: res.document.title, v: res.document.version })
          : t('dev.doc_revise_saved', '{name} versi {v} tersimpan di Drive.', { name: res.document.title, v: res.document.version }))) +
      '</strong></div>' +
      '<ul style="margin:0;padding-left:18px;">' +
      (sup ? '<li>' + U.escapeHtml(t('dev.doc_revise_superseded', 'Versi lama {list} resmi digantikan versi ini.', { list: sup })) + '</li>' : '') +
      (rev ? '<li>' + U.escapeHtml(t('dev.doc_revise_revoked', 'Link versi lama {list} sudah dicabut.', { list: rev })) + '</li>' : '') +
      (reason ? '<li>' + U.escapeHtml(t('dev.doc_reason_lbl', 'Alasan revisi: {reason}', { reason })) + '</li>' : '') +
      '</ul>' +
      (res.revoke_warnings && res.revoke_warnings.length
        ? '<div class="alert alert-warn">' + res.revoke_warnings.map(x => U.escapeHtml(x)).join('<br>') + '</div>' : '') +
      '<p class="hint">' + U.escapeHtml(t('dev.doc_revise_send_q', 'Kirim ke klien sekarang, atau selesai dan kirim nanti dari daftar dokumen.')) + '</p>';
    els.foot.innerHTML =
      '<button type="button" class="btn" id="btn-doc-revise-done">' +
        U.escapeHtml(t('dev.doc_revise_later', 'Selesai, kirim nanti')) + '</button>' +
      '<button type="button" class="btn btn-primary" id="btn-doc-revise-wa" data-doc-wa="' + def.kind + '"' +
        (def.invoice ? ' data-doc-invoice="' + U.escapeHtml(def.invoice.invoice_no) + '"' : '') + '>' +
        U.escapeHtml(t('dev.doc_send_wa', 'Kirim WA')) + '</button>';
    document.getElementById('btn-doc-revise-done').onclick = closeDocRevise;
    const waBtn = document.getElementById('btn-doc-revise-wa');
    waBtn.onclick = async () => { await handleDevDocWa(waBtn); closeDocRevise(); };
    docReviseState = null;
  }
  async function handleDevDocRevise(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const def = kerjaDocDefFromButton(btn, 'data-doc-revise');
    if (!def || def.disabled) return;
    await U.withButtonLock(btn, t('dev.doc_loading', 'Memuat...'), async () => {
      const doc = await fetchDevDocument(proj, def);
      if (!doc) return;
      docReviseState = {
        projectId: proj.project_id, kind: def.kind,
        invoiceNo: def.invoice ? def.invoice.invoice_no : '', doc,
        meta: latestGeneratedDoc(proj, def),
        lock: devDocLockInfo(proj, def),
        validation: devDocValidation(proj, def, doc)
      };
      renderDocReviseForm();
      const closeBtn = document.getElementById('btn-close-doc-revise');
      if (closeBtn) closeBtn.onclick = closeDocRevise;
      U.openModalAccessible('doc-revise-modal', 'btn-doc-revise-cancel');
    });
  }
  async function handleDevDocRevoke(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const docId = btn.getAttribute('data-doc-revoke');
    U.openConfirmModal({
      title: t('dev.doc_revoke_title', 'Cabut berbagi dokumen?'),
      desc: t('dev.doc_revoke_desc', 'Link Drive dokumen ini berhenti bisa dibuka klien. File tetap ada di Drive proyek.'),
      okLabel: t('dev.doc_revoke', 'Cabut Berbagi'),
      danger: true,
      onConfirm: async () => {
        await U.withButtonLock(btn, isEn() ? 'Revoking...' : 'Mencabut...', async () => {
          try {
            const res = await Api.apiCall('adminSetDocumentSharing', {
              adminToken: Api.getAdminToken(), projectId: proj.project_id,
              documentId: docId, sharing: 'private'
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) {
              proj.project_config.generated_documents = res.generated_documents || [];
              renderDevDocumentActions(proj);
              U.showToast(t('dev.doc_revoked', 'Berbagi dokumen dicabut; link Drive kini privat.'));
            } else U.showToast((res && res.error) ? res.error : t('dev.doc_revoke_failed', 'Gagal mencabut berbagi dokumen.'));
          } catch (err) {
            U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
          }
        });
      }
    });
  }
  async function handleDevDocWa(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const ov = Api.HubState.adminOverview || {};
    const def = kerjaDocDefFromButton(btn, 'data-doc-wa');
    if (!def || def.disabled) return;
    const meta = latestGeneratedDoc(proj, def);
    if (!meta || !meta.drive_url) { U.showToast(t('dev.doc_need_pdf', 'Buat PDF ke Drive dulu sebelum kirim WA.')); return; }
    if (meta.pending_resend && !btn.getAttribute('data-resend-confirmed')) {
      U.openConfirmModal({
        title: t('dev.doc_resend_title', 'Kirim ulang versi baru?'),
        desc: t('dev.doc_resend_desc', '{title} v{v} disiapkan otomatis setelah data berubah. Link versi lama masih aktif sampai Anda mengirim ulang. Periksa pratinjau bila perlu, lalu konfirmasi untuk membuka WhatsApp.', { title: meta.title || def.kind, v: meta.version }),
        okLabel: t('dev.doc_resend_ok', 'Ya, siapkan kirim ulang'),
        onConfirm: async () => {
          btn.setAttribute('data-resend-confirmed', '1');
          try { await handleDevDocWa(btn); }
          finally { btn.removeAttribute('data-resend-confirmed'); }
        }
      });
      return;
    }
    const rawWa = getResolvedProjectClientWa(proj, ov);
    if (!U.buildWaHref(rawWa, 'x')) { U.showToast(t('wa.no_number', 'Nomor WhatsApp klien belum ada/tidak valid.')); return; }
    const page = U.PRINT_DOC_PAGE[def.kind] || 'kickoff';
    if (magicWaMode(proj.project_id) === 'manual' && !manualMagicSessionForWa(proj, page)) {
      U.showToast(t('dev.magic_manual_needed',
        'Mode manual aktif. Buat dulu link manual halaman {page} di kartu Akses Portal, lalu klik lagi tombol WhatsApp.',
        { page: pageLabelForProject(proj, page) }));
      return;
    }
    const win = window.open('about:blank', '_blank');
    try {
      const lockLabel = magicWaMode(proj.project_id) === 'manual'
        ? t('wa.magic_preparing', 'Menyiapkan pesan...')
        : t('wa.magic_creating', 'Membuat link...');
      await U.withButtonLock(btn, lockLabel, async () => {
        const vars = projectWaVars(proj, ov, page);
        const link = await obtainMagicLinkForWa(proj, page, vars.portal);
        if (!link || link.authExpired) { if (win) win.close(); return; }
        vars.dokumen = (isEn() ? ({ proposal: 'Proposal', invoice: 'Invoice', kwitansi: 'Receipt', sla: 'SLA', bast: 'Handover Report (BAST)', summary: 'Project Summary', onesheet: 'One-Page Project Summary', uat: 'UAT Report' }[def.kind]) : ({ proposal: 'Proposal', invoice: 'Invoice', kwitansi: 'Kwitansi', sla: 'SLA', bast: 'Berita Acara Serah Terima (BAST)', summary: 'Ringkasan Proyek', onesheet: 'Ringkasan Proyek Satu Halaman', uat: 'Laporan UAT' }[def.kind])) || meta.title || def.kind;
        vars.nomor = meta.doc_no || proj.project_id;
        vars.tahap = pageLabelForProject(proj, page);
        vars.status = isEn() ? 'Ready to download' : 'Siap diunduh';
        vars.aksi = t('dev.doc_wa_aksi', 'silakan unduh dokumen untuk arsip Anda, lalu buka portal bila ada tindak lanjut');
        vars.drive = meta.drive_url;
        vars.total = def.invoice ? U.formatIdr(def.invoice.grand_total) : '';
        vars.batas = def.invoice && def.invoice.due_date ? U.formatDateDisplay(def.invoice.due_date, '') : vars.batas;
        vars.portal = link.url;
        vars.berlaku = U.magicExpiryLine(link.expires_at_ms, isEn());
        const msg = U.buildDocumentWaMessage(vars, isEn());
        const href = U.buildWaHref(rawWa, msg);
        try {
          const markRes = await Api.apiCall('adminMarkDocumentSendPrepared', {
            adminToken: Api.getAdminToken(), projectId: proj.project_id, documentId: meta.id
          }, 'POST');
          if (markRes && markRes.ok) {
            proj.project_config.generated_documents = markRes.generated_documents || proj.project_config.generated_documents;
            renderDevDocumentActions(proj);
          } else {
            U.showToast(t('dev.doc_mark_sent_failed', 'Pesan WA siap, tetapi status kirim dokumen gagal dicatat.'));
          }
        } catch (markErr) {
          U.showToast(t('dev.doc_mark_sent_failed', 'Pesan WA siap, tetapi status kirim dokumen gagal dicatat.'));
        }
        U.showToast(link.manual
          ? t('dev.magic_manual_reused', 'Memakai link manual aktif, berlaku sampai {when}. Periksa pesan WhatsApp lalu kirim manual.',
            { when: U.formatDateTimeWib(link.expires_at_ms, isEn()) })
          : t('wa.magic_created', 'Magic link dibuat. Periksa pesan WhatsApp lalu kirim manual.',
            { when: U.formatDateTimeWib(link.expires_at_ms, isEn()) }));
        if (win && href) { win.opener = null; win.location.href = href; }
        else if (href) {
          U.copyText(href, t('wa.magic_wa_link_lbl', 'Tautan WhatsApp'));
          U.showToast(t('wa.magic_popup_blocked', 'Tab WhatsApp terblokir browser; tautan WhatsApp sudah disalin.'));
        }
      });
    } catch (err) {
      if (win) win.close();
      U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
    }
  }


  async function handleDevHandoverPrepare(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const check = devHandoverCheck(proj);
    if (!check.allSafe) {
      U.showToast(t('dev.handover_blocked_title', 'Selesaikan checklist dulu'));
      return;
    }
    const sharingEl = document.getElementById('adm-doc-sharing');
    const sharing = sharingEl ? sharingEl.value : 'link_view';
    if (sharing === 'private') {
      U.showToast(t('dev.handover_sharing_private', 'Pilih berbagi link siapa saja atau hanya email klien dulu, folder final tidak boleh privat.'));
      return;
    }
    const list = check.documents.map((d, i) => (i + 1) + '. ' + (d.file_name || d.title || d.kind) + ' v' + d.version).join('\n');
    U.openConfirmModal({
      title: t('dev.handover_confirm_title', 'Serahkan semua dokumen final?'),
      desc: t('dev.handover_confirm_desc', 'Folder final dibuat berisi salinan versi terbaru berikut. File sumber dan versi lama tetap utuh.') + '\n\n' + list,
      okLabel: t('dev.handover_btn', 'Serahkan Semua Dokumen'),
      onConfirm: async () => {
        await U.withButtonLock(btn, t('dev.handover_preparing', 'Menyiapkan folder final...'), async () => {
          try {
            const res = await Api.apiCall('adminPrepareDocumentHandover', {
              adminToken: Api.getAdminToken(), projectId: proj.project_id, sharing
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok && res.handover) {
              if (!proj.project_config) proj.project_config = {};
              proj.project_config.document_handover = res.handover;
              renderDevDocumentActions(proj);
              U.showToast(res.already_prepared
                ? t('dev.handover_already', 'Paket final yang sama sudah siap, tidak dibuat duplikat.')
                : t('dev.handover_done', 'Folder dokumen final siap. Periksa pratinjau lalu kirim WA bila sudah pas.'));
            } else {
              U.showToast((res && res.error) ? res.error : t('dev.handover_failed', 'Gagal menyiapkan serah terima final.'));
            }
          } catch (err) {
            U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
          }
        });
      }
    });
  }
  async function handleDevHandoverWa(btn) {
    const proj = selectedDevProject();
    if (!proj) return;
    const ov = Api.HubState.adminOverview || {};
    const ho = proj.project_config && proj.project_config.document_handover;
    if (!ho || !ho.folder_url) {
      U.showToast(t('dev.handover_need_package', 'Siapkan paket final dulu sebelum kirim WA.'));
      return;
    }
    const rawWa = getResolvedProjectClientWa(proj, ov);
    if (!U.buildWaHref(rawWa, 'x')) {
      U.showToast(t('wa.no_number', 'Nomor WhatsApp klien belum ada/tidak valid.'));
      return;
    }
    const page = 'bast';
    if (magicWaMode(proj.project_id) === 'manual' && !manualMagicSessionForWa(proj, page)) {
      U.showToast(t('dev.magic_manual_needed',
        'Mode manual aktif. Buat dulu link manual halaman {page} di kartu Akses Portal, lalu klik lagi tombol WhatsApp.',
        { page: pageLabelForProject(proj, page) }));
      return;
    }
    const win = window.open('about:blank', '_blank');
    try {
      await U.withButtonLock(btn, t('wa.magic_preparing', 'Menyiapkan pesan...'), async () => {
        const vars = projectWaVars(proj, ov, page);
        const link = await obtainMagicLinkForWa(proj, page, vars.portal);
        if (!link || link.authExpired) { if (win) win.close(); return; }
        const msg = U.buildHandoverWaMessage({
          nama: vars.nama, proyek: vars.proyek, folder: ho.folder_url,
          portal: link.url, berlaku: U.magicExpiryLine(link.expires_at_ms, isEn())
        }, isEn());
        const href = U.buildWaHref(rawWa, msg);
        // Fase 3 kunci keras penuh: status kirim final dicatat/diperiksa
        // server DULU. Bila belum semua ditandatangani atau paket basi,
        // WhatsApp tidak dibuka sama sekali (tidak ada jalan terobos).
        try {
          const markRes = await Api.apiCall('adminMarkHandoverSendPrepared', {
            adminToken: Api.getAdminToken(), projectId: proj.project_id
          }, 'POST');
          if (markRes && markRes.ok && markRes.handover) {
            proj.project_config.document_handover = markRes.handover;
            renderDevDocumentActions(proj);
          } else {
            if (win) win.close();
            U.showToast((markRes && markRes.error) ? markRes.error
              : t('dev.handover_mark_failed', 'Pesan WA siap, tetapi status kirim serah terima gagal dicatat.'));
            return;
          }
        } catch (markErr) {
          if (win) win.close();
          U.showToast(t('dev.handover_mark_failed', 'Pesan WA siap, tetapi status kirim serah terima gagal dicatat.'));
          return;
        }
        U.showToast(t('dev.handover_wa_ready', 'Pesan WA folder final + portal siap. Periksa lalu kirim manual.'));
        if (win && href) { win.opener = null; win.location.href = href; }
        else if (href) {
          U.copyText(href, t('wa.magic_wa_link_lbl', 'Tautan WhatsApp'));
          U.showToast(t('wa.magic_popup_blocked', 'Tab WhatsApp terblokir browser; tautan WhatsApp sudah disalin.'));
        }
      });
    } catch (err) {
      if (win) win.close();
      U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
    }
  }

  function populateAdminProjectForm(projectId) {
    const ov = Api.HubState.adminOverview;
    if (!ov) return;
    const archBtn = document.getElementById('btn-toggle-archive-project');
    const delProjBtn = document.getElementById('btn-delete-project');
    const expBtn = document.getElementById('btn-export-project-bundle');
    const proj = projectId ? (ov.projects || []).find(p => p.project_id === projectId) : null;
    if (!proj) {
      updateDevHeaderClientPill('');
      renderClientAccessCard(null);
      if (archBtn) { archBtn.disabled = true; archBtn.textContent = isEn() ? 'Archive Project' : 'Arsipkan Proyek'; }
      if (delProjBtn) delProjBtn.disabled = true;
      if (expBtn) expBtn.disabled = true;
      ['adm-client-name', 'adm-brand-name', 'adm-client-wa', 'adm-client-email', 'adm-client-pin', 'adm-drive-folder-id', 'adm-sow-number', 'adm-package-price', 'adm-dp-percent', 'adm-timeline', 'adm-dev-name', 'adm-dev-contact', 'adm-payment-terms'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      updateProjectDriveFolderUI('');
      renderBrandMismatchBanner(null);
      renderProjectWaActions(null);
      renderDevDocumentActions(null);
      renderDevMarginNotes('');
      renderDevSharedDeliverables('');
      const guideNew = document.getElementById('adm-addon-guide');
      if (guideNew) guideNew.checked = true;
      applyDevProposalLockState(null, ov);
      return;
    }
    devExplicitProjectId = proj.project_id;
    updateDevHeaderClientPill(proj.project_id);
    const resolvedWa = getResolvedProjectClientWa(proj, ov);
    document.getElementById('adm-client-name').value = proj.client_name || '';
    const admBrandEl = document.getElementById('adm-brand-name');
    if (admBrandEl) admBrandEl.value = proj.brand_name || (proj.project_config && proj.project_config.brand_name) || '';
    const admDriveEl = document.getElementById('adm-drive-folder-id');
    if (admDriveEl) admDriveEl.value = proj.drive_folder_id || '';
    updateProjectDriveFolderUI(proj.drive_folder_id || '');
    renderBrandMismatchBanner(proj);
    const waInput = document.getElementById('adm-client-wa');
    if (waInput) waInput.value = resolvedWa;
    document.getElementById('adm-client-email').value = proj.client_email || '';
    renderClientAccessCard(proj, resolvedWa);
    renderDevDocumentActions(proj);
    if (archBtn) {
      archBtn.disabled = false;
      archBtn.textContent = proj.is_archived
        ? (isEn() ? 'Restore from Archive' : 'Pulihkan dari Arsip')
        : (isEn() ? 'Archive Project' : 'Arsipkan Proyek');
      archBtn.className = 'btn btn-sm ' + (proj.is_archived ? 'btn-primary' : '');
    }
    if (delProjBtn) delProjBtn.disabled = false;
    if (expBtn) expBtn.disabled = false;
    document.getElementById('adm-client-pin').value = '';
    const pinBadge = document.getElementById('adm-client-pin-status');
    if (pinBadge) {
      pinBadge.textContent = proj.has_access_pin ? (isEn() ? 'PIN Active' : 'PIN Aktif') : (isEn() ? 'Not Set Yet' : 'Belum Diatur');
      pinBadge.className = 'badge ' + (proj.has_access_pin ? 'badge-ok' : 'badge-warn');
    }
    document.getElementById('adm-proj-bp').value = proj.blueprint_id || 'COMPANY_PROFILE';
    const famInvEl = document.getElementById('adm-proj-family-invoice');
    if (famInvEl) {
      const pc = proj.project_config || {};
      const cust = (C.getBlueprintCustomization && C.getBlueprintCustomization(proj.blueprint_id)) || {};
      const famLbl = (C.resolveFamilyLabel ? C.resolveFamilyLabel(proj.blueprint_id, pc.family_label) : (pc.family_label || cust.family_label || ''));
      const invLbl = pc.invoice_label || cust.invoice_label || '';
      famInvEl.innerHTML =
        (famLbl ? '<span class="badge badge-accent">' + U.escapeHtml(tl(famLbl)) + '</span>' : '') +
        (invLbl ? '<span class="badge">' + U.escapeHtml((isEn() ? 'Billing: ' : 'Pembayaran: ') + tl(invLbl)) + '</span>' : '');
    }
    document.getElementById('adm-portal-active').checked = proj.is_portal_active !== false;

    const ovSettings = (Api.HubState.adminOverview && Api.HubState.adminOverview.settings) || {};
    const com = U.resolveStudioCommercial(
      proj.commercial,
      ovSettings.AGENCY_NAME || C.DEFAULT_AGENCY_NAME,
      ovSettings.AGENCY_WHATSAPP || ''
    );
    document.getElementById('adm-sow-number').value = com.sow_number || ('SOW/' + proj.project_id);
    document.getElementById('adm-package-price').value = com.package_price || '';
    document.getElementById('adm-dp-percent').value = com.dp_percent || 'DP 50% / Pelunasan 50%';
    document.getElementById('adm-timeline').value = com.timeline_note || '';
    document.getElementById('adm-dev-name').value = com.developer_name || '';
    document.getElementById('adm-dev-contact').value = com.developer_contact || '';
    document.getElementById('adm-payment-terms').value = com.payment_terms || U.getDefaultPaymentTerms(isEn() ? 'en' : 'id');
    // Paket panduan & add-on: proyek lama belum configured = semua
    // mati (tidak ada utang baru); harga kosong mengikuti Pengaturan.
    const addonOffer = U.normalizeAddonOffer((proj.project_config || {}).addon_offer, ovSettings);
    const guideEl = document.getElementById('adm-addon-guide');
    if (guideEl) guideEl.checked = addonOffer.guide_included;
    U.addonCatalog().forEach(def => {
      const cb = document.getElementById('adm-addon-offer-' + def.key);
      const pr = document.getElementById('adm-addon-price-p-' + def.key);
      if (cb) cb.checked = addonOffer.items[def.key].offered;
      if (pr) pr.value = addonOffer.items[def.key].price || '';
    });
    const addonNote = document.getElementById('adm-addon-selected-note');
    if (addonNote) addonNote.textContent = addonOffer.selected.length
      ? ('Pilihan klien tercatat: ' + addonOffer.selected.join(', ') + ' · ' +
         U.formatIdr(U.addonSelectedTotal(addonOffer)) +
         (addonOffer.selected_at ? ' · ' + addonOffer.selected_at : ''))
      : '';

    const cfg = proj.project_config || {};
    document.getElementById('adm-cfg-in-scope').value = (cfg.in_scope || []).join('\n');
    document.getElementById('adm-cfg-out-scope').value = (cfg.out_scope || []).join('\n');
    document.getElementById('adm-cfg-deliverables').value = (cfg.deliverables || []).map(d => (d.code ? d.code + ' | ' : '') + d.name).join('\n');
    const chk = cfg.checklists || {};
    Api.HubState.pendingProjectUatDesign = Array.isArray(chk.uat_design) ? chk.uat_design.map(x => Object.assign({}, x)) : null;
    document.getElementById('adm-cfg-uat').value = (chk.uat_cases || []).map(c => (c.id ? c.id + ' | ' : '') + c.label).join('\n');
    document.getElementById('adm-cfg-golive').value = (chk.golive || []).join('\n');
    document.getElementById('adm-cfg-bast').value = (chk.bast || []).join('\n');

    Api.HubState.devDataBlocks = buildDevDataBlocksFromProject(proj);
    renderDevDataBlocks();
    applyScopeFieldOrder(Array.isArray(cfg.scope_field_order) ? cfg.scope_field_order : []);

    Api.HubState.devPageItems = buildDevPageItemsFromProject(proj);

    renderDevMarginNotes(proj.project_id);
    renderDevSharedDeliverables(proj.project_id);
    renderProjectWaActions(proj);
    applyDevProposalLockState(proj, ov);
  }

  function parseLinesToDeliverables(raw, prefix) {
    return String(raw || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).map((line, i) => {
      const parts = line.split('|');
      if (parts.length >= 2) return { code: parts[0].trim(), name: parts.slice(1).join('|').trim() };
      return { code: (prefix || 'MOD') + '-' + String(i + 1).padStart(2, '0'), name: line };
    });
  }

  function parseLinesToUatCases(raw) {
    return String(raw || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).map((line, i) => {
      const parts = line.split('|');
      if (parts.length >= 2) return { id: parts[0].trim(), label: parts.slice(1).join('|').trim() };
      return { id: 'UAT-' + String(i + 1).padStart(2, '0'), label: line };
    });
  }

  function renderDevMilestonesEditor(proj) {
    const msEditor = document.getElementById('adm-milestones-editor');
    const unlinkedStrip = document.getElementById('adm-unlinked-modules-strip');
    if (!msEditor) return;
    const list = Array.isArray(Api.HubState.devMilestones) ? Api.HubState.devMilestones : [];
    const activePages = {};
    if (proj && proj.active_pages) {
      Object.assign(activePages, proj.active_pages);
    }
    const pageItems = (Array.isArray(Api.HubState.devPageItems) && Api.HubState.devPageItems.length)
      ? Api.HubState.devPageItems
      : buildDevPageItemsFromProject(proj);
    pageItems.forEach(it => {
      if (it && it.key) activePages[it.key] = Boolean(it.active);
    });
    const pageChoices = pageItems.map((it, i) => ({
      key: it.key,
      label: (i + 1) + '. ' + U.stripOrderPrefix(it.title) + (it.isCustom ? ' (' + (isEn() ? 'Custom' : 'Kustom') + ')' : ''),
      shortTitle: U.stripOrderPrefix(it.title),
      stage_type: it.isCustom ? inferCustomStageType(it) : 'builtin',
      isCustom: Boolean(it.isCustom)
    }));
    const linkedSet = new Set();

    msEditor.innerHTML = list.map((ph, idx) => {
      const linkedKey = String(ph.page_key || '').trim().toLowerCase();
      if (linkedKey) linkedSet.add(linkedKey);
      const isEnabled = ph.enabled !== false;
      const isExpanded = (idx === expandedDevMilestoneIdx);
      const linkedMeta = linkedKey ? pageChoices.find(x => x.key === linkedKey) : null;
      const isCustomBilling = Boolean(linkedMeta && linkedMeta.isCustom && linkedMeta.stage_type === 'invoice');
      const revSt = (linkedKey && proj && proj.review_status && proj.review_status[linkedKey]) ? proj.review_status[linkedKey].status : '';
      const invTagNo = String(ph.invoice_no || '').trim().toUpperCase();
      const shareUrl = (linkedKey && proj && (proj.access_token || proj.client_name))
        ? buildClientPortalUrl(proj, linkedKey, invTagNo ? { invoice: invTagNo } : {})
        : '';
      const statusCls = ph.status === 'DONE' ? 'is-done' : (ph.status === 'IN_PROGRESS' ? 'is-progress' : '');

      const metaParts = [];
      if (linkedMeta) {
        metaParts.push('Tab: ' + linkedMeta.shortTitle + (isCustomBilling ? ' (Invoice)' : ''));
      } else {
        metaParts.push(isEn() ? 'Timeline only' : 'Info linimasa');
      }
      if (invTagNo) metaParts.push(invTagNo);
      if (ph.termin_badge && String(ph.termin_badge).toUpperCase() !== invTagNo) metaParts.push(ph.termin_badge);
      if (ph.target_date) metaParts.push(U.formatDdMmYyyy(ph.target_date));

      let detailsHtml = '';
      if (isExpanded) {
        const pageSelectOpts = '<option value="">' + U.escapeHtml(isEn() ? '(Timeline info only / internal studio)' : '(Hanya info linimasa / internal studio)') + '</option>' +
          pageChoices.map(ch => '<option value="' + U.escapeHtml(ch.key) + '"' + (linkedKey === ch.key ? ' selected' : '') + '>' + U.escapeHtml(ch.label) + '</option>').join('');
        const customTypeField = (linkedKey && linkedKey.startsWith('custom_'))
          ? '<div class="field"><label for="ms-st-' + idx + '">' + U.escapeHtml(isEn() ? 'Client Tab Content Type' : 'Jenis Konten Tab Klien') + '</label>' +
              '<select id="ms-st-' + idx + '" data-ms-idx="' + idx + '" data-ms-stage-type="' + U.escapeHtml(linkedKey) + '">' +
                '<option value="info"' + (!isCustomBilling ? ' selected' : '') + '>' + U.escapeHtml(isEn() ? 'Progress Info (Standard)' : 'Info Progres (Standar)') + '</option>' +
                '<option value="invoice"' + (isCustomBilling ? ' selected' : '') + '>' + U.escapeHtml(isEn() ? 'Billing & Payment (Full Invoice Module)' : 'Tagihan & Pembayaran (Lengkap dgn Invoice)') + '</option>' +
              '</select></div>'
          : '';
        detailsHtml = '<div class="ms-row-details">' +
          '<div class="grid-3">' +
            '<div class="field"><label for="ms-t-' + idx + '">' + U.escapeHtml(isEn() ? 'Stage Title' : 'Judul Tahapan') + '</label><input id="ms-t-' + idx + '" type="text" value="' + U.escapeHtml(ph.title || '') + '" data-ms-idx="' + idx + '" data-ms-key="title"></div>' +
            '<div class="field"><label for="ms-b-' + idx + '">' + U.escapeHtml(isEn() ? 'Milestone Tag' : 'Label Termin') + '</label><input id="ms-b-' + idx + '" type="text" value="' + U.escapeHtml(ph.termin_badge || '') + '" data-ms-idx="' + idx + '" data-ms-key="termin_badge"></div>' +
            '<div class="field"><label for="ms-d-' + idx + '">' + U.escapeHtml(isEn() ? 'Target Date' : 'Tanggal Target') + '</label><input id="ms-d-' + idx + '" type="text" data-date-picker="1" placeholder="DD/MM/YYYY" maxlength="10" inputmode="numeric" autocomplete="off" value="' + U.escapeHtml(U.formatDdMmYyyy(ph.target_date)) + '" data-ms-idx="' + idx + '" data-ms-key="target_date"></div>' +
            '<div class="field ' + (customTypeField ? 'col-span-2' : 'col-span-3') + '"><label for="ms-pk-' + idx + '">' + U.escapeHtml(isEn() ? 'Linked Portal Page' : 'Tautan Halaman Portal') + '</label><select id="ms-pk-' + idx + '" data-ms-idx="' + idx + '" data-ms-key="page_key">' + pageSelectOpts + '</select></div>' +
            customTypeField +
            '<div class="field col-span-3"><label for="ms-n-' + idx + '">' + U.escapeHtml(isEn() ? 'Notes / Client Description' : 'Catatan / Deskripsi Klien') + '</label><input id="ms-n-' + idx + '" type="text" value="' + U.escapeHtml(ph.notes || '') + '" data-ms-idx="' + idx + '" data-ms-key="notes"></div>' +
          '</div>' +
          '<div class="ms-row-details-foot">' +
            '<div class="actions-row">' +
              (shareUrl ? '<a href="' + U.escapeHtml(shareUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm">' + U.escapeHtml(isEn() ? 'Open Tab' : 'Buka Link Tab') + '</a>' : '') +
              (shareUrl ? '<button type="button" class="btn btn-sm" data-copy-url="' + U.escapeHtml(shareUrl) + '" data-copy-lbl="Link ' + U.escapeHtml((linkedMeta && linkedMeta.shortTitle) || ph.title) + '">' + U.escapeHtml(isEn() ? 'Copy Link' : 'Salin Link Tab') + '</button>' : '') +
              (proj ? waBtnFor('progress_milestone', getResolvedProjectClientWa(proj, Api.HubState.adminOverview || {}),
                Object.assign(projectWaVars(proj, Api.HubState.adminOverview || {}, linkedKey || 'kickoff'), {
                  tahap: tl(ph.title || ph.phase || ''),
                  status: U.translateStatusLabel(ph.status),
                  batas: ph.target_date ? U.formatDdMmYyyy(ph.target_date) : '',
                  aksi: U.isMagicClientTurn(proj, ph) ? magicAksiForPage(U.magicPageForStage(ph))
                    : (isEn() ? 'please check the progress in the portal' : 'silakan pantau progresnya di portal')
                }),
                U.isMagicClientTurn(proj, ph)
                  ? { project_id: proj.project_id, page: U.magicPageForStage(ph), phase_idx: idx } : null) : '') +
              (proj ? waBtnFor('event_reminder', getResolvedProjectClientWa(proj, Api.HubState.adminOverview || {}),
                Object.assign(projectWaVars(proj, Api.HubState.adminOverview || {}, linkedKey || 'kickoff'), {
                  tahap: tl(ph.title || ph.phase || ''),
                  status: U.translateStatusLabel(ph.status),
                  batas: ph.target_date ? U.formatDdMmYyyy(ph.target_date) : '',
                  aksi: isEn() ? 'your readiness/attendance for this schedule' : 'kesiapan/kehadiran Anda pada jadwal ini'
                }),
                (!linkedKey || !proj.active_pages || proj.active_pages[linkedKey] !== false)
                  ? { project_id: proj.project_id, page: U.magicPageForStage(ph), phase_idx: idx } : null) : '') +
            '</div>' +
          '</div>' +
        '</div>';
      }

      return '<div class="ms-row-card ms-sortable-card' + (isEnabled ? '' : ' is-disabled-stage') + (isExpanded ? ' is-expanded' : '') + '" draggable="true" data-ms-card-idx="' + idx + '">' +
        '<div class="ms-row-main">' +
          '<div class="ms-row-left">' +
            '<span class="stage-drag-handle" title="Seret untuk memindahkan urutan tahapan" aria-label="Seret untuk memindahkan urutan tahapan">&#x22EE;&#x22EE;</span>' +
            '<span class="stage-order-num">#' + (idx + 1) + '</span>' +
            '<div class="ms-row-info">' +
              '<div class="ms-row-titleline">' +
                '<strong>' + U.escapeHtml(ph.title || ph.phase || ('Tahap ' + (idx + 1))) + '</strong>' +
                (invTagNo ? '<span class="badge badge-neutral">' + U.escapeHtml(invTagNo) + '</span>' : '') +
                (linkedKey && linkedKey.startsWith('custom_') && !invTagNo ? '<span class="badge badge-neutral">' + U.escapeHtml(isCustomBilling ? (isEn() ? 'Custom Invoice' : 'Invoice Kustom') : (isEn() ? 'Custom' : 'Kustom')) + '</span>' : '') +
                (revSt === 'APPROVED' ? '<span class="badge badge-ok">' + U.escapeHtml(U.translateStatusLabel('APPROVED')) + '</span>' : '') +
              '</div>' +
              '<div class="ms-row-meta">' + U.escapeHtml(metaParts.join(' · ')) + (!isEnabled ? ' · <em>' + U.escapeHtml(isEn() ? 'Hidden from client' : 'Disembunyikan') + '</em>' : '') + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="ms-row-controls">' +
            '<label class="ms-vis-toggle" for="ms-en-' + idx + '" title="' + U.escapeHtml(isEn() ? 'Show in Client Portal' : 'Tampilkan di Portal Klien') + '">' +
              '<input id="ms-en-' + idx + '" type="checkbox" data-ms-idx="' + idx + '" data-ms-key="enabled"' + (isEnabled ? ' checked' : '') + '>' +
              '<span>' + U.escapeHtml(isEn() ? 'Show' : 'Tampil') + '</span>' +
            '</label>' +
            '<select id="ms-s-' + idx + '" class="ms-status-select ' + statusCls + '" aria-label="Status ' + U.escapeHtml(ph.title || '') + '" data-ms-idx="' + idx + '" data-ms-key="status">' +
              ['PENDING', 'IN_PROGRESS', 'DONE'].map(st => '<option value="' + st + '"' + (ph.status === st ? ' selected' : '') + '>' + U.escapeHtml(U.translateStatusLabel(st)) + '</option>').join('') +
            '</select>' +
            '<div class="stage-move-group" role="group" aria-label="Geser urutan tahapan">' +
              '<button type="button" class="btn btn-sm stage-move-btn" data-ms-move="-1" data-ms-idx="' + idx + '" title="Geser naik" aria-label="Geser naik"' + (idx === 0 ? ' disabled' : '') + '>&#x2191;</button>' +
              '<button type="button" class="btn btn-sm stage-move-btn" data-ms-move="1" data-ms-idx="' + idx + '" title="Geser turun" aria-label="Geser turun"' + (idx === list.length - 1 ? ' disabled' : '') + '>&#x2193;</button>' +
            '</div>' +
            '<button type="button" class="btn btn-sm" data-ms-toggle-edit="' + idx + '" aria-expanded="' + (isExpanded ? 'true' : 'false') + '">' + U.escapeHtml(isExpanded ? (isEn() ? 'Close' : 'Tutup') : 'Edit') + '</button>' +
            '<button type="button" class="btn btn-sm btn-danger" data-ms-delete="' + idx + '" title="' + U.escapeHtml(isEn() ? 'Delete Stage' : 'Hapus Tahapan') + '" aria-label="' + U.escapeHtml((isEn() ? 'Delete ' : 'Hapus ') + (ph.title || '')) + '"' + (list.length <= 1 ? ' disabled' : '') + '>' + U.escapeHtml(isEn() ? 'Delete' : 'Hapus') + '</button>' +
          '</div>' +
        '</div>' +
        detailsHtml +
      '</div>';
    }).join('');

    if (unlinkedStrip) {
      const unlinked = pageItems.filter(it => it && it.key && !linkedSet.has(it.key));
      if (!unlinked.length || !proj) {
        unlinkedStrip.classList.add('hidden');
        unlinkedStrip.innerHTML = '';
      } else {
        unlinkedStrip.classList.remove('hidden');
        unlinkedStrip.innerHTML = '<strong class="field-label" style="display:block; margin-bottom:6px;">' +
          U.escapeHtml(isEn() ? 'Unlinked Portal Modules' : 'Modul Portal Belum Masuk Daftar') + '</strong>' +
          unlinked.map(it => {
            const cleanLbl = U.stripOrderPrefix(it.title);
            return '<div class="switch-row" style="margin-bottom:6px; padding:8px 10px;">' +
              '<strong>' + U.escapeHtml(cleanLbl) + '</strong>' +
              '<div class="actions-row">' +
                '<button type="button" class="btn btn-sm" data-unlinked-promote="' + U.escapeHtml(it.key) + '">+ ' + U.escapeHtml(isEn() ? 'Add to List' : 'Jadikan Kartu') + '</button>' +
                '<label class="ms-vis-toggle" for="unlinked-tog-' + U.escapeHtml(it.key) + '">' +
                  '<input type="checkbox" id="unlinked-tog-' + U.escapeHtml(it.key) + '" data-unlinked-toggle="' + U.escapeHtml(it.key) + '"' + (it.active ? ' checked' : '') + '>' +
                  '<span>' + U.escapeHtml(it.active ? (isEn() ? 'Show' : 'Tampil') : (isEn() ? 'Hidden' : 'Nonaktif')) + '</span>' +
                '</label>' +
              '</div>' +
            '</div>';
          }).join('');
      }
    }

    if (isExpandedDateNeedsInit(msEditor)) {
      U.initDatePickers(msEditor);
    }
  }

  function isExpandedDateNeedsInit(msEditor) {
    return Boolean(msEditor && typeof U.initDatePickers === 'function' && msEditor.querySelector('[data-date-picker="1"]'));
  }

  function syncDevMilestoneNumbers() {
    const items = Api.HubState.devMilestones;
    if (!Array.isArray(items) || !items.length) return;
    const hasZero = items.some(x => /^\s*(?:tahap|fase|stage|phase|langkah|step)?\s*0(?:\b|$)/i.test(String((x && x.phase) || '')));
    const baseNum = hasZero ? 0 : 1;
    const fallbackWord = isEn() ? 'Stage' : 'Tahap';
    items.forEach((ph, idx) => {
      ph.phase = U.renumberPhaseLabel(ph.phase, baseNum + idx, fallbackWord);
    });
  }

  function moveDevMilestoneItem(fromIdx, toIdx) {
    const items = Api.HubState.devMilestones;
    if (!Array.isArray(items)) return;
    if (fromIdx < 0 || fromIdx >= items.length || toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
    const moved = items.splice(fromIdx, 1)[0];
    items.splice(toIdx, 0, moved);
    if (expandedDevMilestoneIdx === fromIdx) {
      expandedDevMilestoneIdx = toIdx;
    } else if (expandedDevMilestoneIdx > fromIdx && expandedDevMilestoneIdx <= toIdx) {
      expandedDevMilestoneIdx -= 1;
    } else if (expandedDevMilestoneIdx < fromIdx && expandedDevMilestoneIdx >= toIdx) {
      expandedDevMilestoneIdx += 1;
    }
    syncDevMilestoneNumbers();
    syncDevPageItemsOrderToMilestones(items);
    const pid = document.getElementById('adm-project-select') ? document.getElementById('adm-project-select').value : '';
    if (pid) devMilestonesDirtyPid = pid;
    const ov = Api.HubState.adminOverview || {};
    const proj = (ov.projects || []).find(p => p.project_id === pid) || null;
    renderDevMilestonesEditor(proj);
  }

  function populateDevMilestonesForm(projectId) {
    devMilestonesDirtyPid = '';
    expandedDevMilestoneIdx = -1;
    const addBoxReset = document.getElementById('adm-add-ms-box');
    if (addBoxReset) addBoxReset.open = false;
    const ov = Api.HubState.adminOverview;
    if (!ov) return;
    const msLbl = document.getElementById('ms-proj-label');
    const proj = projectId ? (ov.projects || []).find(p => p.project_id === projectId) : null;
    if (!proj) {
      if (msLbl) msLbl.textContent = '-';
      ['ms-url-design', 'ms-url-staging', 'ms-url-live', 'ms-url-admin'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      updateDevEnvLinksBadge();
      Api.HubState.devMilestones = [];
      const ed = document.getElementById('adm-milestones-editor');
      if (ed) ed.innerHTML = '<div class="hint">' + (isEn() ? 'Select a client project in Tab 2 first.' : 'Pilih klien / proyek terlebih dahulu pada Tab 2 Proyek.') + '</div>';
      const unlinked = document.getElementById('adm-unlinked-modules-strip');
      if (unlinked) { unlinked.classList.add('hidden'); unlinked.innerHTML = ''; }
      return;
    }
    if (msLbl) msLbl.textContent = proj.client_name || proj.project_id;
    const ms = proj.milestones || { urls: {}, phases: C.DEFAULT_MILESTONES_SEED };
    const urls = ms.urls || {};
    const ap = proj.active_pages || {};
    Api.HubState.dismissedInvoiceStages = (proj.project_config && Array.isArray(proj.project_config.dismissed_invoice_stages))
      ? proj.project_config.dismissed_invoice_stages.slice()
      : [];
    Api.HubState.devPageItems = buildDevPageItemsFromProject(proj);
    const rawPhases = (Array.isArray(ms.phases) && ms.phases.length ? ms.phases : C.DEFAULT_MILESTONES_SEED);
    const fallbackMap = rawPhases.length <= 8 ? LEGACY_8_DEV_PHASE_KEYS : DEFAULT_DEV_PHASE_PAGE_KEYS;
    Api.HubState.devMilestones = rawPhases.map((x, idx) => {
      const pk = x && x.page_key !== undefined ? String(x.page_key || '').trim().toLowerCase() : (fallbackMap[idx] || '');
      const effEnabled = x && x.enabled !== undefined
        ? Boolean(x.enabled !== false && (!pk || ap[pk] !== false))
        : (!pk || ap[pk] !== false);
      return Object.assign({}, x, {
        page_key: pk,
        enabled: effEnabled
      });
    });
    if (ap.invoice !== false && !Api.HubState.devMilestones.some(x => x.page_key === 'invoice')) {
      const propIdx = Api.HubState.devMilestones.findIndex(x => x.page_key === 'proposal');
      const insertAt = propIdx !== -1 ? propIdx + 1 : 1;
      Api.HubState.devMilestones.splice(insertAt, 0, {
        phase: 'Tahap ' + (insertAt + 1),
        title: 'Tagihan & Pembayaran (DP / Termin)',
        status: 'PENDING',
        termin_badge: 'DP 50%',
        target_date: '',
        notes: 'Pembayaran uang muka (DP) dan termin tagihan proyek sesuai kesepakatan.',
        page_key: 'invoice',
        enabled: ap.invoice !== false
      });
      syncDevMilestoneNumbers();
    }

    document.getElementById('ms-url-design').value = urls.design || '';
    document.getElementById('ms-url-staging').value = urls.staging || '';
    document.getElementById('ms-url-live').value = urls.live || '';
    document.getElementById('ms-url-admin').value = urls.admin || '';
    updateDevEnvLinksBadge();

    renderDevMilestonesEditor(proj);
  }

  function prefillInvoiceBuilderBank(bankDef) {
    document.getElementById('inv-b-bank').value = bankDef.bank || '';
    document.getElementById('inv-b-acc').value = bankDef.account_no || '';
    document.getElementById('inv-b-holder').value = bankDef.holder_name || '';
    document.getElementById('inv-b-qris').value = bankDef.qris_url || '';
    document.getElementById('inv-b-pay-note').value = bankDef.notes || '';
  }

  function recalcInvoiceBuilder() {
    const items = Api.HubState.invBuilderItems || [];
    items.forEach((it, idx) => {
      const rowTotalEl = document.querySelector('[data-ibi-row-total="' + idx + '"]');
      if (rowTotalEl) {
        const lineSub = Math.round((Number(it.qty) || 0) * (Number(it.unit_price) || 0));
        rowTotalEl.textContent = U.formatIdr(lineSub);
      }
    });
    const sub = Math.round(items.reduce((s, it) => s + ((Number(it.qty) || 0) * (Number(it.unit_price) || 0)), 0));
    const rawDisc = Math.max(0, Number(document.getElementById('inv-b-discount').value) || 0);
    const disc = Math.min(sub, Math.round(rawDisc));
    const taxPct = Math.max(0, Number(document.getElementById('inv-b-tax').value) || 0);
    const taxAmt = Math.round(Math.max(0, sub - disc) * (taxPct / 100));
    const grand = Math.round(Math.max(0, sub - disc) + taxAmt);
    document.getElementById('inv-b-calc-sub').textContent = U.formatIdr(sub);
    const discEl = document.getElementById('inv-b-calc-disc');
    if (discEl) discEl.textContent = disc > 0 ? U.formatIdr(-disc) : U.formatIdr(0);
    const taxEl = document.getElementById('inv-b-calc-tax');
    if (taxEl) taxEl.textContent = U.formatIdr(taxAmt);
    document.getElementById('inv-b-calc-grand').textContent = U.formatIdr(grand);
  }

  function getProjectFinanceSummary(projectId) {
    const ov = Api.HubState.adminOverview || {};
    const proj = (ov.projects || []).find(p => p.project_id === projectId);
    const com = (proj && proj.commercial) || {};
    const agreedRaw = String(com.package_price || '').trim();
    const agreedTotal = U.parseIdrNumber(agreedRaw);
    const invs = (ov.invoices || []).filter(i => i.project_id === projectId && i.status !== 'VOID');
    const paidInvs = invs.filter(i => i.status === 'PAID');
    const paidTotal = Math.round(paidInvs.reduce((s, i) => s + (Number(i.grand_total) || 0), 0));
    const openInvs = invs.filter(i => i.status === 'UNPAID' || i.status === 'VERIFYING' || i.status === 'OVERDUE');
    const openTotal = Math.round(openInvs.reduce((s, i) => s + (Number(i.grand_total) || 0), 0));
    const remainingTotal = agreedTotal > 0 ? Math.max(0, agreedTotal - paidTotal) : openTotal;
    const unbilledTotal = agreedTotal > 0 ? Math.max(0, agreedTotal - paidTotal - openTotal) : 0;
    return {
      proj,
      agreedRaw,
      agreedTotal,
      paidTotal,
      paidCount: paidInvs.length,
      openTotal,
      openCount: openInvs.length,
      remainingTotal,
      unbilledTotal
    };
  }

  function openDevInvoiceBuilder(show) {
    isDevInvoiceBuilderOpen = Boolean(show);
    const builderCard = document.getElementById('dev-invoice-builder-card');
    if (builderCard) builderCard.classList.toggle('hidden', !isDevInvoiceBuilderOpen);
  }

  function renderDevPriceAgreementPanel(projectId, opts) {
    const o = opts || {};
    const ov = Api.HubState.adminOverview || {};
    const projects = ov.projects || [];
    const invoices = ov.invoices || [];
    const pid = projectId || (document.getElementById('inv-agree-project') && document.getElementById('inv-agree-project').value) || (document.getElementById('inv-b-project') && document.getElementById('inv-b-project').value) || '';
    const proj = projects.find(p => p.project_id === pid) || null;
    const com = (proj && proj.commercial) || {};
    const projInvs = pid ? invoices.filter(i => i.project_id === pid) : [];
    const agreed = Boolean(proj && U.isProjectPriceAgreed(proj, projInvs));

    const badge = document.getElementById('dev-agree-status-badge');
    const summaryStrip = document.getElementById('dev-agree-summary-strip');
    const editDetails = document.getElementById('dev-agree-edit-details');
    const meta = document.getElementById('dev-agree-meta');
    const priceIn = document.getElementById('inv-agree-price');
    const dpIn = document.getElementById('inv-agree-dp');
    const termsIn = document.getElementById('inv-agree-terms');
    const btnConfirm = document.getElementById('btn-dev-confirm-price-agreement');
    const btnRevoke = document.getElementById('btn-dev-revoke-price-agreement');
    const builderCard = document.getElementById('dev-invoice-builder-card');
    const lockedNotice = document.getElementById('dev-invoice-locked-notice');

    if (!o.preserveInputs || (typeof document !== 'undefined' && [priceIn, dpIn, termsIn].indexOf(document.activeElement) === -1)) {
      if (priceIn) priceIn.value = com.package_price || '';
      if (dpIn) dpIn.value = com.dp_percent || 'DP 50% / Pelunasan 50%';
      if (termsIn) termsIn.value = com.payment_terms || U.getDefaultPaymentTerms(isEn() ? 'en' : 'id');
    }

    if (badge) {
      badge.textContent = agreed
        ? (isEn() ? 'Price Agreed' : 'Harga Disepakati')
        : (isEn() ? 'Pending Agreement' : 'Belum Disepakati');
      badge.className = 'badge ' + (agreed ? 'badge-ok' : 'badge-warn');
    }
    if (summaryStrip) {
      if (proj && agreed) {
        const fin = getProjectFinanceSummary(pid);
        const agreedText = fin.agreedTotal > 0 ? U.formatIdr(fin.agreedTotal) : (fin.agreedRaw || '-');
        const remBadge = (fin.agreedTotal > 0 && fin.remainingTotal === 0 && fin.paidTotal > 0 && fin.openCount === 0)
          ? ' <span class="badge badge-ok">' + U.escapeHtml(isEn() ? 'SETTLED' : 'LUNAS') + '</span>'
          : '';
        summaryStrip.classList.remove('hidden');
        summaryStrip.innerHTML =
          '<div class="dev-agree-summary-metrics tabular-nums">' +
            '<div><span class="hint">' + U.escapeHtml(isEn() ? 'Agreed Fee' : 'Nilai Proyek') + '</span><strong>' + U.escapeHtml(agreedText) + '</strong><span class="hint">' + U.escapeHtml(tl(com.dp_percent || 'DP 50% / Pelunasan 50%')) + '</span></div>' +
            '<div><span class="hint">' + U.escapeHtml(isEn() ? 'Paid' : 'Sudah Dibayar') + ' (' + fin.paidCount + ')</span><strong style="color:var(--ok);">' + U.escapeHtml(U.formatIdr(fin.paidTotal)) + '</strong></div>' +
            '<div><span class="hint">' + U.escapeHtml(isEn() ? 'Remaining' : 'Sisa Tagihan') + '</span><strong style="color:var(--accent-ink);">' + U.escapeHtml(U.formatIdr(fin.remainingTotal)) + remBadge + '</strong></div>' +
          '</div>' +
          '<div class="dev-agree-summary-actions">' +
            '<button type="button" class="btn btn-sm" data-quick-term="dp">' + U.escapeHtml(isEn() ? '+ DP Term' : '+ Tagihan DP') + '</button>' +
            '<button type="button" class="btn btn-sm" data-quick-term="mid">' + U.escapeHtml(isEn() ? '+ Progress' : '+ Progres') + '</button>' +
            '<button type="button" class="btn btn-sm btn-primary" data-quick-term="final">' + U.escapeHtml(isEn() ? '+ Final Balance' : '+ Pelunasan') + '</button>' +
          '</div>';
      } else {
        summaryStrip.classList.add('hidden');
        summaryStrip.innerHTML = '';
      }
    }
    if (editDetails && !o.preserveInputs) {
      editDetails.open = Boolean(proj && !agreed);
    }
    if (meta) {
      if (agreed && com.price_agreed_at) {
        meta.textContent = (isEn() ? 'Agreed on ' : 'Disepakati pada ') + com.price_agreed_at + (com.price_agreed_by ? (' (' + com.price_agreed_by + ')') : '');
        meta.classList.remove('hidden');
      } else {
        meta.textContent = '';
        meta.classList.add('hidden');
      }
    }
    if (btnConfirm) {
      btnConfirm.disabled = !proj;
      btnConfirm.textContent = agreed
        ? (isEn() ? 'Update Agreement' : 'Perbarui Kesepakatan')
        : (isEn() ? 'Save & Agree Price' : 'Simpan & Sepakati Harga');
    }
    if (btnRevoke) {
      btnRevoke.classList.toggle('hidden', !agreed || !proj);
    }
    if (!proj || !agreed) isDevInvoiceBuilderOpen = false;
    if (builderCard) builderCard.classList.toggle('hidden', !proj || !agreed || !isDevInvoiceBuilderOpen);
    if (lockedNotice) lockedNotice.classList.toggle('hidden', !proj || agreed);
  }

  function renderInvoiceProjectBalance(projectId) {
    const box = document.getElementById('inv-project-balance-bar');
    if (!box) return;
    const pid = projectId || (document.getElementById('inv-b-project') && document.getElementById('inv-b-project').value) || '';
    if (!pid) { box.innerHTML = ''; box.classList.add('hidden'); return; }
    const fin = getProjectFinanceSummary(pid);
    box.classList.remove('hidden');
    const agreedText = fin.agreedTotal > 0 ? U.formatIdr(fin.agreedTotal) : (fin.agreedRaw || (isEn() ? 'Not set yet' : 'Belum ditentukan'));
    const remBadge = (fin.agreedTotal > 0 && fin.remainingTotal === 0 && fin.paidTotal > 0 && fin.openCount === 0)
      ? '<span class="badge badge-ok" style="margin-left:6px;">' + (isEn() ? 'SETTLED' : 'LUNAS PENUH') + '</span>'
      : '';
    box.innerHTML =
      '<div class="inv-balance-grid">' +
        '<div class="inv-balance-cell">' +
          '<span class="hint">' + U.escapeHtml(isEn() ? 'Agreed Total Price' : 'Harga Total Disepakati') + '</span>' +
          '<strong class="tabular-nums">' + U.escapeHtml(agreedText) + '</strong>' +
        '</div>' +
        '<div class="inv-balance-cell">' +
          '<span class="hint">' + U.escapeHtml(isEn() ? 'Already Paid' : 'Sudah Dibayar') + ' (' + fin.paidCount + ')</span>' +
          '<strong class="tabular-nums" style="color:var(--ok);">' + U.escapeHtml(U.formatIdr(fin.paidTotal)) + '</strong>' +
        '</div>' +
        '<div class="inv-balance-cell">' +
          '<span class="hint">' + U.escapeHtml(isEn() ? 'Remaining Unpaid' : 'Tersisa Belum Dibayar') + '</span>' +
          '<strong class="tabular-nums" style="color:var(--accent-ink);">' + U.escapeHtml(U.formatIdr(fin.remainingTotal)) + remBadge + '</strong>' +
          (fin.openCount > 0 ? '<span class="hint">' + U.escapeHtml((isEn() ? 'Active billed: ' : 'Tagihan aktif: ') + U.formatIdr(fin.openTotal) + ' (' + fin.openCount + ')') + '</span>' : '') +
        '</div>' +
      '</div>';
  }

  function renderInvoiceCatalogChips() {
    const wrap = document.getElementById('inv-catalog-chips');
    if (!wrap) return;
    const cat = Array.isArray(C.INVOICE_ITEM_CATALOG) ? C.INVOICE_ITEM_CATALOG : [];
    wrap.innerHTML = cat.map((item, idx) =>
      '<button type="button" class="inv-catalog-chip" data-add-catalog-item="' + idx + '" title="' + U.escapeHtml(item.description || '') + '">' +
        '+ ' + U.escapeHtml(item.label || item.description) +
      '</button>'
    ).join('');
  }

  function renderInvoiceBuilderItems() {
    const items = Api.HubState.invBuilderItems || [];
    document.getElementById('inv-b-items-list').innerHTML = items.map((it, idx) => {
      const lineTotal = Math.round((Number(it.qty) || 0) * (Number(it.unit_price) || 0));
      return '<div class="inv-item-card">' +
        '<div class="repeat-head" style="margin-bottom:8px;">' +
          '<strong>' + (isEn() ? 'Item #' : 'Item #') + (idx + 1) + '</strong>' +
          '<div class="actions-row">' +
            '<button type="button" class="btn btn-sm" data-dup-inv-item="' + idx + '">' + (isEn() ? 'Duplicate' : 'Duplikat') + '</button>' +
            (items.length > 1 ? '<button type="button" class="btn btn-sm btn-danger" data-rm-inv-item="' + idx + '">' + (isEn() ? 'Remove' : 'Hapus') + '</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="inv-item-grid">' +
          '<div class="field"><label for="ibi-d-' + idx + '">' + (isEn() ? 'Item / Service Description *' : 'Deskripsi Item / Layanan *') + '</label><input id="ibi-d-' + idx + '" type="text" value="' + U.escapeHtml(it.description || '') + '" placeholder="' + (isEn() ? 'e.g. Landing Page Design' : 'Mis. Desain & Pembuatan Halaman Utama') + '" data-ibi-idx="' + idx + '" data-ibi-key="description"></div>' +
          '<div class="field"><label for="ibi-q-' + idx + '">Qty</label><input id="ibi-q-' + idx + '" type="number" min="0" step="any" value="' + U.escapeHtml(it.qty !== undefined ? it.qty : 1) + '" data-ibi-idx="' + idx + '" data-ibi-key="qty"></div>' +
          '<div class="field"><label for="ibi-p-' + idx + '">' + (isEn() ? 'Unit Price (Rp)' : 'Harga Satuan (Rp)') + '</label><input id="ibi-p-' + idx + '" type="number" min="0" value="' + U.escapeHtml(it.unit_price !== undefined ? it.unit_price : 0) + '" data-ibi-idx="' + idx + '" data-ibi-key="unit_price"></div>' +
          '<div class="field"><span class="field-label">' + (isEn() ? 'Line Total' : 'Total Item') + '</span><div class="inv-item-total-box tabular-nums"><strong data-ibi-row-total="' + idx + '">' + U.escapeHtml(U.formatIdr(lineTotal)) + '</strong></div></div>' +
        '</div>' +
        '<div class="field" style="margin-top:8px;"><label for="ibi-n-' + idx + '">' + (isEn() ? 'Item Notes / Details (Optional)' : 'Keterangan Item (Opsional)') + '</label><input id="ibi-n-' + idx + '" type="text" value="' + U.escapeHtml(it.note || '') + '" placeholder="' + (isEn() ? 'Optional item scope or details...' : 'Mis. Rincian lingkup item, ukuran, atau keterangan tambahan...') + '" data-ibi-idx="' + idx + '" data-ibi-key="note"></div>' +
      '</div>';
    }).join('');
    recalcInvoiceBuilder();
  }

  function resetInvoiceBuilder() {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const builderCard = document.getElementById('dev-invoice-builder-card');
    if (builderCard) U.clearFieldErrors(builderCard);
    U.clearFormErrorSummary('invoice-builder-error');
    pendingInvoiceTermCode = '';
    document.getElementById('inv-builder-heading').textContent = isEn() ? 'Create New Invoice' : 'Buat Tagihan Baru';
    const noInput = document.getElementById('inv-b-no');
    noInput.value = '';
    noInput.readOnly = false;
    noInput.setAttribute('placeholder', isEn() ? 'Auto INV-YYYYMM-XXX' : 'Otomatis INV-YYYYMM-XXX');
    document.getElementById('inv-b-title').value = '';
    document.getElementById('inv-b-status').value = 'UNPAID';
    document.getElementById('inv-b-issue').value = U.formatDdMmYyyy(today);
    document.getElementById('inv-b-due').value = U.formatDdMmYyyy(U.addDaysIso(today, 7));
    document.getElementById('inv-b-discount').value = '0';
    document.getElementById('inv-b-tax').value = '0';
    document.getElementById('inv-b-admin-note').value = '';
    document.getElementById('inv-b-notify-client').checked = false;
    prefillInvoiceBuilderBank(getDeveloperBankDefault());
    Api.HubState.invBuilderItems = [{ description: isEn() ? 'Project Implementation' : 'Implementasi Proyek Sesuai Kesepakatan', note: '', qty: 1, unit_price: 0 }];
    renderInvoiceBuilderItems();
    renderInvoiceProjectBalance(document.getElementById('inv-b-project').value);
  }

  function applyInvoicePreset(kind) {
    const pid = document.getElementById('inv-b-project').value || document.getElementById('adm-project-select').value;
    const fin = getProjectFinanceSummary(pid);
    const proj = fin.proj || {};
    const com = proj.commercial || {};
    const agreed = fin.agreedTotal;
    const m = String(com.dp_percent || '50%').match(/(\d+)\s*%/);
    const dpPct = m ? Math.min(100, Math.max(1, Number(m[1]))) : 50;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const pcfg = proj.project_config || {};
    const cust = (C.getBlueprintCustomization && C.getBlueprintCustomization(proj.blueprint_id)) || {};
    const invModel = String(pcfg.invoice_model || cust.invoice_model || 'dp').toLowerCase();
    const famKey = String(pcfg.family || cust.family || '').toLowerCase();
    const isWebFam = famKey === 'web' || !famKey;

    document.getElementById('inv-builder-heading').textContent = isEn() ? 'Create Invoice (Payment Term)' : 'Buat Tagihan Baru (Termin Pembayaran)';
    const noInput = document.getElementById('inv-b-no');
    noInput.value = '';
    noInput.readOnly = false;
    document.getElementById('inv-b-project').value = pid;
    document.getElementById('inv-b-status').value = 'UNPAID';
    document.getElementById('inv-b-issue').value = U.formatDdMmYyyy(today);
    document.getElementById('inv-b-due').value = U.formatDdMmYyyy(U.addDaysIso(today, 7));
    document.getElementById('inv-b-discount').value = '0';
    document.getElementById('inv-b-tax').value = '0';

    if (kind === 'dp') {
      pendingInvoiceTermCode = 'DP' + dpPct;
      const amt = agreed > 0 ? Math.min(fin.unbilledTotal, Math.round(agreed * (dpPct / 100))) : 0;
      const dpTitle = invModel === 'event' ? 'DP Booking Tanggal ' : (invModel === 'batch' ? 'DP Evaluasi Batch ' : (invModel === 'recurring' ? 'Invoice Periode Berjalan ' : 'Termin Uang Muka DP '));
      document.getElementById('inv-b-title').value = dpTitle + dpPct + '% (' + (proj.client_name || pid) + ')';
      document.getElementById('inv-b-admin-note').value =
        invModel === 'event' ? ('DP booking ' + dpPct + '% untuk mengunci tanggal acara/pelatihan.')
        : invModel === 'batch' ? ('DP batch evaluasi ' + dpPct + '% setelah pilot disepakati.')
        : invModel === 'recurring' ? 'Invoice periode berjalan sesuai kesepakatan berkala.'
        : ('Pembayaran termin uang muka ' + dpPct + '% untuk memulai pengerjaan proyek.');
      Api.HubState.invBuilderItems = [{ description: dpTitle.trim() + ' ' + dpPct + '% (' + (com.sow_number || pid) + ')', note: '', qty: 1, unit_price: amt }];
    } else if (kind === 'mid') {
      pendingInvoiceTermCode = 'T30';
      const amt = agreed > 0 ? Math.min(fin.unbilledTotal, Math.round(agreed * 0.30)) : 0;
      document.getElementById('inv-b-title').value = (isEn() ? 'Progress Milestone Term (' : 'Termin Progres Pengerjaan (') + (proj.client_name || pid) + ')';
      document.getElementById('inv-b-admin-note').value =
        invModel === 'event' ? 'Termin progres persiapan materi dan rundown acara.'
        : invModel === 'batch' ? 'Termin progres evaluasi batch yang sedang berjalan.'
        : invModel === 'recurring' ? 'Invoice periode berikutnya sesuai laporan berkala.'
        : isWebFam ? 'Pembayaran termin progres setelah hasil rancangan & modul utama ditinjau.'
        : 'Pembayaran termin progres setelah hasil tahap ini ditinjau bersama.';
      Api.HubState.invBuilderItems = [{ description: (isEn() ? 'Progress Term 30% (' : 'Termin Progres 30% (') + (com.sow_number || pid) + ')', note: '', qty: 1, unit_price: amt }];
    } else if (kind === 'full') {
      pendingInvoiceTermCode = 'T100';
      const amt = agreed > 0 ? fin.unbilledTotal : 0;
      document.getElementById('inv-b-title').value = (isEn() ? 'Full Project Settlement (' : 'Tagihan Penuh 100% Proyek (') + (proj.client_name || pid) + ')';
      document.getElementById('inv-b-admin-note').value = isEn()
        ? 'Full one-time settlement for the agreed project package.'
        : 'Pembayaran penuh 100% untuk paket pekerjaan yang disepakati.';
      Api.HubState.invBuilderItems = [{ description: (isEn() ? 'Full Package (' : 'Paket Penuh 100% (') + (com.sow_number || pid) + ')', note: '', qty: 1, unit_price: amt }];
    } else {
      const remPct = Math.max(1, Math.min(99, 100 - dpPct));
      pendingInvoiceTermCode = agreed > 0 ? ('PL' + remPct) : 'PL';
      const remAmt = agreed > 0 ? fin.unbilledTotal : 0;
      document.getElementById('inv-b-title').value = (invModel === 'event' ? 'Pelunasan Acara (' : invModel === 'batch' ? 'Pelunasan & Serah Dataset (' : invModel === 'recurring' ? 'Pelunasan Periode (' : 'Termin Pelunasan Akhir (') + (proj.client_name || pid) + ')';
      document.getElementById('inv-b-admin-note').value =
        invModel === 'event' ? 'Pelunasan sisa tagihan acara sebelum hari-H / sesuai kesepakatan institusi.'
        : invModel === 'batch' ? 'Pelunasan setelah laporan temuan dan dataset diserahkan.'
        : invModel === 'recurring' ? 'Pelunasan periode berjalan setelah laporan berkala diterima.'
        : isWebFam ? 'Pelunasan sisa tagihan sebelum peluncuran website dan serah terima resmi.'
        : 'Pelunasan sisa tagihan sebelum serah terima hasil layanan resmi.';
      Api.HubState.invBuilderItems = [{ description: (isEn() ? 'Final Balance Settlement (' : 'Pelunasan Sisa Tagihan (') + (com.sow_number || pid) + ')', note: '', qty: 1, unit_price: remAmt }];
    }
    if (noInput && !noInput.readOnly && pendingInvoiceTermCode) {
      noInput.setAttribute('placeholder', (isEn() ? 'Auto INV-YYYYMM-XXX-' : 'Otomatis INV-YYYYMM-XXX-') + pendingInvoiceTermCode);
    }
    if (!document.getElementById('inv-b-bank').value) prefillInvoiceBuilderBank(getDeveloperBankDefault());
    renderInvoiceBuilderItems();
    renderInvoiceProjectBalance(pid);
    U.showToast((isEn() ? 'Payment term template applied for ' : 'Isian cepat termin diterapkan untuk ') + pid + '.');
  }

  function getDevInvoiceDueBadgeHtml(inv) {
    if (!inv || !inv.due_date || (inv.status !== 'UNPAID' && inv.status !== 'OVERDUE')) return '';
    const m = String(inv.due_date).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const dueUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const diffDays = Math.round((dueUtc - todayUtc) / 86400000);
    if (diffDays < 0) return '<br><span class="badge badge-err">Lewat ' + Math.abs(diffDays) + ' hr</span>';
    if (diffDays === 0) return '<br><span class="badge badge-warn">Jatuh tempo hari ini</span>';
    if (diffDays <= 3) return '<br><span class="badge badge-warn">H-' + diffDays + '</span>';
    return '';
  }

  function renderDevInvoicesTable() {
    const tbody = document.getElementById('adm-invoices-tbody');
    const ov = Api.HubState.adminOverview || {};
    const all = ov.invoices || [];
    const projects = ov.projects || [];
    const leads = ov.leads || [];
    const fProj = document.getElementById('inv-filter-project').value;
    const invSearchEl = document.getElementById('inv-search-input');
    const rawQ = invSearchEl ? invSearchEl.value.trim() : '';
    const qLower = rawQ.toLowerCase();
    const qDigits = normalizePhoneDigits(rawQ);
    const agreedByPid = {};
    projects.forEach(p => {
      agreedByPid[p.project_id] = U.isProjectPriceAgreed(p, all.filter(x => x.project_id === p.project_id));
    });
    let invoices = (fProj ? all.filter(x => x.project_id === fProj) : all);
    if (rawQ) {
      invoices = invoices.filter(inv => {
        const proj = projects.find(p => p.project_id === inv.project_id) || {};
        const clientWa = getResolvedProjectClientWa(proj, ov);
        return [
          inv.invoice_no, inv.title, inv.project_id, proj.client_name, clientWa
        ].some(c => matchesSearchField(c, qLower, qDigits));
      });
    }
    if (!invoices.length) {
      if (fProj && projects.some(p => p.project_id === fProj) && !agreedByPid[fProj]) {
        renderTableEmptyRow(tbody, 7, {
          title: isEn() ? 'Awaiting Price Agreement' : 'Kesepakatan Harga Belum Disetujui',
          desc: isEn()
            ? 'Confirm the project fee above first before creating or displaying invoices for this project.'
            : 'Sepakati informasi harga/biaya proyek pada panel di atas untuk memunculkan daftar & pembuatan invoice.'
        });
        return;
      }
      if ((fProj || rawQ) && all.length) {
        renderTableEmptyRow(tbody, 7, {
          title: 'Tidak ada invoice yang cocok',
          desc: 'Reset filter proyek/pencarian atau gunakan Preset DP di bawah untuk membuat tagihan.',
          actionLabel: 'Reset Filter',
          onAction: () => {
            document.getElementById('inv-filter-project').value = '';
            if (invSearchEl) invSearchEl.value = '';
            renderDevInvoicesTable();
          }
        });
      } else {
        renderTableEmptyRow(tbody, 7, {
          title: 'Belum ada tagihan invoice',
          desc: 'Gunakan Preset DP atau Invoice Builder di bawah untuk menerbitkan invoice pertama.'
        });
      }
      return;
    }
    // Stale dulu (bukti bayar belum diverifikasi >1 hari kerja / lewat
    // jatuh tempo), lalu yang paling mendesak jatuh temponya.
    invoices = invoices.slice().sort((a, b) => {
      const ia = invoiceStaleInfo(a); const ib = invoiceStaleInfo(b);
      if (ia.isStale !== ib.isStale) return ia.isStale ? -1 : 1;
      const ageDiff = (ib.age || 0) - (ia.age || 0);
      if (ia.isStale && ageDiff) return ageDiff;
      return String(a.due_date || '9999-12-31').localeCompare(String(b.due_date || '9999-12-31'));
    });
    tbody.innerHTML = invoices.map(inv => {
      const stCls = inv.status === 'PAID' ? 'badge-ok' : (inv.status === 'OVERDUE' ? 'badge-err' : (inv.status === 'DRAFT' || inv.status === 'VOID' ? 'badge-neutral' : 'badge-warn'));
      const proj = projects.find(p => p.project_id === inv.project_id) || {};
      const invUrl = (proj.access_token || proj.client_name) ? buildClientPortalUrl(proj, 'invoice', { invoice: inv.invoice_no }) : '';
      const safeProofUrl = U.sanitizeHttpUrl(inv.payment_proof_url, false);
      const proofHtml = safeProofUrl
        ? '<a href="' + U.escapeHtml(safeProofUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Buka Bukti</a><br>'
        : (inv.has_payment_proof
            ? '<span class="badge badge-ok">' + U.escapeHtml(inv.payment_proof_name || 'Bukti Terlampir') + '</span><br>'
            : '<span class="hint">Belum ada bukti</span><br>');

      return '<tr>' +
        '<td data-label="No. Invoice"><code class="tabular-nums">' + U.escapeHtml(inv.invoice_no) + '</code></td>' +
        '<td data-label="Proyek &amp; Judul"><strong>' + U.escapeHtml(inv.project_id) + '</strong><br>' + U.escapeHtml(inv.title) + '</td>' +
        '<td data-label="Jatuh Tempo" class="tabular-nums">' + U.escapeHtml(U.formatDateDisplay(inv.due_date, '-')) + getDevInvoiceDueBadgeHtml(inv) + '</td>' +
        '<td data-label="Total" class="tabular-nums"><strong>' + U.formatIdr(inv.grand_total) + '</strong></td>' +
        '<td data-label="Status"><span class="badge ' + stCls + '">' + U.escapeHtml(U.translateStatusLabel(inv.status)) + '</span>' + staleBadgeHtml(invoiceStaleInfo(inv)) + '</td>' +
        '<td data-label="Bukti">' + proofHtml +
          (inv.client_note ? '<span class="hint">' + U.escapeHtml(inv.client_note) + '</span>' : '') +
        '</td>' +
        '<td data-label="Aksi"><div class="actions-row">' +
          '<button type="button" class="btn btn-sm" data-inv-edit="' + U.escapeHtml(inv.invoice_no) + '">Ubah</button>' +
          (inv.status !== 'PAID' && inv.status !== 'VOID' ? '<button type="button" class="btn btn-sm btn-primary" data-inv-paid="' + U.escapeHtml(inv.invoice_no) + '">Tandai Lunas</button>' : '') +
          (invUrl ? '<button type="button" class="btn btn-sm" data-copy-url="' + U.escapeHtml(invUrl) + '" data-copy-lbl="Tautan Tagihan">Salin Tautan</button>' : '') +
          waBtnFor(invoiceWaTplKey(inv), getResolvedProjectClientWa(proj, ov), invoiceWaVars(inv, proj, ov),
            (inv.status === 'PAID' || inv.status === 'VOID' || !proj) ? null
              : magicCtxIfPageActive(proj, 'invoice', { invoice_no: inv.invoice_no })) +
          '<button type="button" class="btn btn-sm" data-inv-print="' + U.escapeHtml(inv.invoice_no) + '">' + U.escapeHtml(isEn() ? 'Invoice PDF' : 'Cetak PDF') + '</button>' +
          (inv.status === 'PAID' ? '<button type="button" class="btn btn-sm" data-inv-receipt="' + U.escapeHtml(inv.invoice_no) + '">' + U.escapeHtml(t('doc.kwitansi_btn', 'Kwitansi PDF')) + '</button>' : '') +
          '<button type="button" class="btn btn-sm btn-danger" data-inv-del="' + U.escapeHtml(inv.invoice_no) + '">Hapus</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');
  }

  async function printDevInvoiceSync(invNo, kind) {
    const ov = Api.HubState.adminOverview || {};
    const inv = (ov.invoices || []).find(x => x.invoice_no === invNo);
    if (!inv) { U.showToast(isEn() ? 'Invoice not found.' : 'Invoice tidak ditemukan.'); return; }
    const proj = (ov.projects || []).find(p => p.project_id === inv.project_id) || null;
    if (!proj) { U.showToast(isEn() ? 'Project not found.' : 'Proyek tidak ditemukan.'); return; }
    const doc = await fetchDevDocument(proj, { kind: kind === 'kwitansi' ? 'kwitansi' : 'invoice', invoice: inv });
    if (doc) U.openPrintDocumentPreview(doc);
  }

  function renderDevSubmissionsTable() {
    const ov = Api.HubState.adminOverview || {};
    const allSubs = ov.submissions || [];
    const fProj = document.getElementById('sub-filter-project').value;
    const fPage = document.getElementById('sub-filter-page').value;
    const fMode = document.getElementById('sub-filter-mode').value;
    // Review stale (proposal/data/lainnya menunggu >1 hari kerja) dulu,
    // lalu pending review tertua, baru sisanya.
    const list = allSubs.filter(s =>
      (!fProj || s.project_id === fProj) &&
      (!fPage || s.page_key === fPage) &&
      (!fMode || s.mode === fMode)
    ).slice().sort((a, b) => {
      const ia = submissionStaleInfo(a); const ib = submissionStaleInfo(b);
      if (ia.isStale !== ib.isStale) return ia.isStale ? -1 : 1;
      const ageDiff = (ib.age || 0) - (ia.age || 0);
      if (ageDiff && (ia.isStale || (a.review_status === 'PENDING_REVIEW' && b.review_status === 'PENDING_REVIEW'))) return ageDiff;
      return String(b.submitted_at || '').localeCompare(String(a.submitted_at || ''));
    });
    const tbody = document.getElementById('adm-submissions-tbody');
    if (!list.length) {
      if ((fProj || fPage || fMode) && allSubs.length) {
        renderTableEmptyRow(tbody, 6, {
          title: 'Tidak ada kiriman pada filter ini',
          desc: 'Reset filter untuk melihat seluruh kiriman dokumen dari klien.',
          actionLabel: 'Reset Filter',
          onAction: () => {
            document.getElementById('sub-filter-project').value = '';
            document.getElementById('sub-filter-page').value = '';
            document.getElementById('sub-filter-mode').value = '';
            renderDevSubmissionsTable();
          }
        });
      } else {
        renderTableEmptyRow(tbody, 6, {
          title: 'Belum ada kiriman dokumen klien',
          desc: 'Kiriman Proposal, Change Request, Form Data, UAT, Go-Live, dan BAST akan tampil di sini.'
        });
      }
      return;
    }
    const projectsList = (ov && ov.projects) || [];
    tbody.innerHTML = list.map(sub => {
      const rev = sub.review_status || '';
      const revBadge = rev === 'APPROVED' ? '<span class="badge badge-ok">Disetujui</span>' :
        (rev === 'REVISION_NEEDED' ? '<span class="badge badge-err">Perlu Penyesuaian</span>' : '<span class="badge badge-neutral">' + U.escapeHtml(U.translateStatusLabel(rev || sub.mode)) + '</span>');
      const pageMeta = C.PAGES.find(p => p.key === sub.page_key);
      const pageLabel = pageMeta ? pageMeta.label : sub.page_key;
      const modeLabel = sub.mode === 'SUBMIT' ? 'Terkirim' : 'Draf';
      const subProj = projectsList.find(p => p.project_id === sub.project_id);
      let brandDiffBadge = '';
      if (subProj && (sub.page_key === 'data' || sub.page_key === 'proposal') &&
          sub.client_name && normalizeBrandCompare(sub.client_name) !== normalizeBrandCompare(subProj.client_name)) {
        brandDiffBadge = subProj.brand_mismatch
          ? (' <span class="badge badge-warn">' + U.escapeHtml((isEn() ? 'Differs from Sheet: ' : 'Beda dgn Proyek: ') + (subProj.client_name || subProj.project_id)) + '</span>')
          : (' <span class="badge badge-neutral">' + U.escapeHtml((isEn() ? 'Project: ' : 'Proyek: ') + (subProj.client_name || subProj.project_id)) + '</span>');
      }
      return '<tr>' +
        '<td data-label="ID"><code class="tabular-nums">' + U.escapeHtml(sub.submission_id) + '</code></td>' +
        '<td data-label="Proyek &amp; Halaman"><strong>' + U.escapeHtml(sub.project_id) + '</strong><br>' + U.escapeHtml(pageLabel) + '</td>' +
        '<td data-label="Status"><span class="badge ' + (sub.mode === 'SUBMIT' ? 'badge-dark' : 'badge-neutral') + '">' + U.escapeHtml(modeLabel) + '</span> ' + revBadge + staleBadgeHtml(submissionStaleInfo(sub)) + '</td>' +
        '<td data-label="Klien &amp; Ringkasan"><strong>' + U.escapeHtml(sub.client_name || '-') + '</strong>' + brandDiffBadge + '<br><span class="hint">' + U.escapeHtml((sub.summary_text || '').slice(0, 130)) + '</span></td>' +
        '<td data-label="Waktu" class="tabular-nums">' + U.escapeHtml(sub.submitted_at) + '</td>' +
        '<td data-label="Aksi"><div class="actions-row">' +
          '<button type="button" class="btn btn-sm btn-dark" data-inspect-sub="' + U.escapeHtml(sub.submission_id) + '">Periksa &amp; Nilai</button>' +
          (subProj ? waBtnFor(sub.page_key === 'proposal' ? 'proposal_ready' : 'data_needed',
            getResolvedProjectClientWa(subProj, ov),
            Object.assign(projectWaVars(subProj, ov, sub.page_key), {
              nomor: sub.submission_id,
              tahap: pageLabelForProject(subProj, sub.page_key),
              status: U.translateStatusLabel(rev || sub.mode),
              sla: U.clientNumbers(ov.settings || {}).sla_review_business_days,
              aksi: rev === 'REVISION_NEEDED'
                ? (isEn() ? 'please fix the noted items and resubmit' : 'mohon perbaiki catatan review lalu kirim ulang')
                : (rev === 'APPROVED'
                  ? (isEn() ? 'approved, we continue to the next stage' : 'sudah disetujui, kami lanjutkan ke tahap berikutnya')
                  : (isEn() ? 'no action needed, we are reviewing it' : 'tidak perlu tindakan, sedang kami tinjau'))
            }),
            (rev === 'REVISION_NEEDED' && ['proposal','invoice','data','revisi','uat','golive','bast'].indexOf(sub.page_key) >= 0)
              ? magicCtxIfPageActive(subProj, sub.page_key, { submission_id: sub.submission_id }) : null) : '') +
          '<button type="button" class="btn btn-sm btn-danger" data-del-sub="' + U.escapeHtml(sub.submission_id) + '">' + U.escapeHtml(t('common.remove', 'Hapus')) + '</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');
  }

  function buildBpDataBlockItems(activeKeys, orderKeys) {
    const active = Array.isArray(activeKeys) ? activeKeys : ['brand_identity', 'visual_assets'];
    const order = Array.isArray(orderKeys) && orderKeys.length ? orderKeys : active;
    const map = {};
    C.DATA_BLOCK_CATALOG.forEach(b => {
      map[b.id] = { key: b.id, title: b.title, desc: b.desc || '', active: active.indexOf(b.id) !== -1 };
    });
    const seen = {};
    const items = [];
    order.forEach(k => {
      if (map[k] && !seen[k]) { items.push(map[k]); seen[k] = true; }
    });
    active.forEach(k => {
      if (map[k] && !seen[k]) { items.push(map[k]); seen[k] = true; }
    });
    C.DATA_BLOCK_CATALOG.forEach(b => {
      if (!seen[b.id]) { items.push(map[b.id]); seen[b.id] = true; }
    });
    return items;
  }

  function renderBlueprintDataBlocks() {
    const wrap = document.getElementById('bp-data-blocks');
    if (!wrap) return;
    const items = Array.isArray(Api.HubState.bpDataBlocks) ? Api.HubState.bpDataBlocks : [];
    wrap.innerHTML = items.map((item, idx) =>
      '<div class="switch-row stage-sortable" draggable="true" data-bp-idx="' + idx + '" data-bp-key="' + U.escapeHtml(item.key) + '">' +
        '<div style="display:flex; align-items:flex-start; gap:10px; flex:1 1 220px; min-width:0;">' +
          '<div class="stage-lead-controls">' +
            '<span class="stage-drag-handle" title="Seret untuk memindahkan urutan" aria-label="Seret untuk memindahkan urutan">&#x22EE;&#x22EE;</span>' +
            '<span class="stage-order-num">#' + (idx + 1) + '</span>' +
          '</div>' +
          '<div style="min-width:0;">' +
            '<strong>' + U.escapeHtml((idx + 1) + '. ' + U.stripOrderPrefix(item.title)) + '</strong>' +
            (item.desc ? '<div class="hint">' + U.escapeHtml(item.desc) + '</div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="actions-row">' +
          '<div class="stage-move-group" role="group" aria-label="Geser urutan bagian blueprint">' +
            '<button type="button" class="btn btn-sm stage-move-btn" data-bp-move="-1" data-bp-idx="' + idx + '" title="Geser naik" aria-label="Geser naik"' + (idx === 0 ? ' disabled' : '') + '>&#x2191;</button>' +
            '<button type="button" class="btn btn-sm stage-move-btn" data-bp-move="1" data-bp-idx="' + idx + '" title="Geser turun" aria-label="Geser turun"' + (idx === items.length - 1 ? ' disabled' : '') + '>&#x2193;</button>' +
          '</div>' +
          '<label class="check-label" for="bp-blk-' + U.escapeHtml(item.key) + '" style="min-width:118px;">' +
            '<input type="checkbox" id="bp-blk-' + U.escapeHtml(item.key) + '" data-bp-block="' + U.escapeHtml(item.key) + '"' + (item.active ? ' checked' : '') + '>' +
            '<span data-bp-db-label="' + U.escapeHtml(item.key) + '">' + (item.active ? 'Aktif' : 'Nonaktif') + '</span>' +
          '</label>' +
        '</div>' +
      '</div>'
    ).join('');
  }

  function moveBpDataBlock(fromIdx, toIdx) {
    const items = Api.HubState.bpDataBlocks;
    if (!Array.isArray(items)) return;
    if (fromIdx < 0 || fromIdx >= items.length || toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
    const moved = items.splice(fromIdx, 1)[0];
    items.splice(toIdx, 0, moved);
    renderBlueprintDataBlocks();
  }


  // --- Builder perjalanan kustom (r192) ---
  function journeyLinesToStages(raw) {
    return String(raw || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
      const parts = line.split('|').map(x => x.trim());
      return { title: parts[0] || '', page_key: (parts[1] || '').toLowerCase(),
        termin_badge: parts[2] || '', note: parts[3] || '' };
    });
  }
  function journeyLinesToDocuments(raw) {
    return String(raw || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
      const parts = line.split('|').map(x => x.trim());
      return { kind: (parts[0] || '').toLowerCase(), label: parts[1] || parts[0] || '', when: parts[2] || '' };
    });
  }
  function journeyLinesToPricing(raw) {
    return String(raw || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
      const parts = line.split('|').map(x => x.trim());
      const amount = Math.max(0, Math.round(Number(String(parts[1] || '0').replace(/[^0-9]/g, '')) || 0));
      return { label: parts[0] || '', amount, note: parts[2] || '' };
    }).filter(l => l.label);
  }
  function readJourneyEditor() {
    const enabledEl = document.getElementById('bp-journey-enabled');
    if (!enabledEl || !enabledEl.checked) return null;
    const val = id => (document.getElementById(id) || {}).value || '';
    const lines = id => val(id).split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const pageLabels = {};
    lines('bp-journey-page-labels').forEach(line => {
      const parts = line.split('|').map(x => x.trim());
      if (parts[0] && parts[1]) pageLabels[parts[0].toLowerCase()] = parts[1];
    });
    return C.normalizeCustomJourney({
      version: 1,
      visibility: val('bp-journey-visibility'),
      family: val('bp-journey-family'),
      family_label: val('bp-journey-family-label').trim(),
      invoice_model: 'custom',
      invoice_label: val('bp-journey-invoice-label').trim(),
      stages: journeyLinesToStages(val('bp-journey-stages')),
      documents: journeyLinesToDocuments(val('bp-journey-documents')),
      intake_fields: lines('bp-journey-intake'),
      routing_question: val('bp-journey-routing-q').trim(),
      routing_options: lines('bp-journey-routing-opts'),
      page_labels: pageLabels,
      pricing_lines: journeyLinesToPricing(val('bp-journey-pricing')),
      maintenance: {
        offered: Boolean((document.getElementById('bp-journey-maintenance') || {}).checked),
        label: val('bp-journey-maintenance-label').trim(),
        note: val('bp-journey-maintenance-note').trim()
      }
    });
  }
  function updateJourneyPreview() {
    const fields = document.getElementById('bp-journey-fields');
    const enabledEl = document.getElementById('bp-journey-enabled');
    if (fields && enabledEl) fields.classList.toggle('hidden', !enabledEl.checked);
    const preview = document.getElementById('bp-journey-preview');
    const totalEl = document.getElementById('bp-journey-pricing-total');
    const journey = readJourneyEditor();
    if (totalEl) {
      const total = journey ? C.pricingLinesTotal(journey.pricing_lines) : 0;
      totalEl.textContent = journey
        ? (total > 0 ? 'Total rincian terisi: ' + U.formatIdr(total) + ' (dipakai sebagai harga paket awal saat konversi lead, tetap bisa diubah).'
                     : 'Total rincian: belum ada nominal terisi — harga tetap ditentukan setelah discovery.')
        : '';
    }
    if (!preview) return;
    if (!journey) { preview.textContent = enabledEl && enabledEl.checked ? 'Isi minimal 3 tahap perjalanan.' : ''; return; }
    const err = C.validateCustomJourney(journey);
    preview.textContent = err
      ? 'Belum bisa disimpan: ' + err
      : 'Pratinjau perjalanan klien: ' + journey.stages.map(st => st.title).join(' \u2192 ') +
        ' | Dokumen wajib: ' + journey.documents.map(d => d.label).join(', ') +
        ' | ' + (journey.visibility === 'public' ? 'Tampil di formulir publik.' : 'Internal saja, tidak tampil di formulir publik.');
  }
  function populateJourneyEditor(journey) {
    const enabledEl = document.getElementById('bp-journey-enabled');
    if (!enabledEl) return;
    const j = journey ? C.normalizeCustomJourney(journey) : null;
    enabledEl.checked = Boolean(j);
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    const src = j || C.defaultCustomJourney();
    set('bp-journey-visibility', src.visibility);
    set('bp-journey-family', src.family);
    set('bp-journey-family-label', src.family_label);
    set('bp-journey-invoice-label', src.invoice_label);
    set('bp-journey-routing-q', src.routing_question);
    set('bp-journey-routing-opts', (src.routing_options || []).join('\n'));
    set('bp-journey-stages', (src.stages || []).map(st =>
      [st.title, st.page_key, st.termin_badge, st.note].join(' | ').replace(/( \| )+$/, '')).join('\n'));
    set('bp-journey-documents', (src.documents || []).map(d =>
      [d.kind, d.label, d.when].join(' | ').replace(/( \| )+$/, '')).join('\n'));
    set('bp-journey-intake', (src.intake_fields || []).join('\n'));
    set('bp-journey-page-labels', Object.keys(src.page_labels || {}).map(k => k + ' | ' + src.page_labels[k]).join('\n'));
    set('bp-journey-pricing', (src.pricing_lines || []).map(l =>
      [l.label, l.amount, l.note].join(' | ').replace(/( \| )+$/, '')).join('\n'));
    const maintEl = document.getElementById('bp-journey-maintenance');
    if (maintEl) maintEl.checked = Boolean(src.maintenance && src.maintenance.offered);
    set('bp-journey-maintenance-label', src.maintenance && src.maintenance.label);
    set('bp-journey-maintenance-note', src.maintenance && src.maintenance.note);
    updateJourneyPreview();
  }

  function populateBlueprintEditor(bpId) {
    const ov = Api.HubState.adminOverview || {};
    const list = ov.blueprints || C.DEFAULT_BLUEPRINTS;
    const bp = list.find(b => b.blueprint_id === bpId) || list[0];
    if (!bp) return;
    document.getElementById('bp-id').value = bp.blueprint_id;
    document.getElementById('bp-name').value = bp.name || '';
    document.getElementById('bp-category').value = bp.category || '';
    document.getElementById('bp-price').value = bp.default_price || '';
    document.getElementById('bp-dp').value = bp.default_dp_percent || '';
    document.getElementById('bp-timeline').value = bp.default_timeline || '';
    const scope = bp.scope || {};
    const chk = bp.checklists || {};
    document.getElementById('bp-in-scope').value = (scope.in_scope || []).join('\n');
    document.getElementById('bp-out-scope').value = (scope.out_scope || []).join('\n');
    document.getElementById('bp-deliverables').value = (scope.deliverables || []).map(d => (d.code ? d.code + ' | ' : '') + d.name).join('\n');
    document.getElementById('bp-uat').value = (chk.uat_cases || []).map(c => (c.id ? c.id + ' | ' : '') + c.label).join('\n');
    document.getElementById('bp-golive').value = (chk.golive || []).join('\n');
    document.getElementById('bp-bast').value = (chk.bast || []).join('\n');
    const blocks = Array.isArray(bp.data_blocks) ? bp.data_blocks : ['brand_identity', 'visual_assets'];
    const blockOrder = (scope && Array.isArray(scope.data_block_order)) ? scope.data_block_order : blocks;
    Api.HubState.bpDataBlocks = buildBpDataBlockItems(blocks, blockOrder);
    renderBlueprintDataBlocks();
    populateJourneyEditor(C.blueprintJourney ? C.blueprintJourney(bp) : null);

    const delBtn = document.getElementById('btn-bp-delete');
    if (delBtn) {
      const isProtected = PROTECTED_BLUEPRINTS.indexOf(bp.blueprint_id) !== -1;
      delBtn.disabled = isProtected;
      delBtn.title = isProtected ? 'Blueprint bawaan dilindungi dan tidak dapat dihapus.' : 'Hapus blueprint kustom ini';
    }
  }

  function renderSubmissionAssetsSection(assets) {
    const host = document.getElementById('sub-detail-assets');
    if (!host) return;
    currentInspectAssets = Array.isArray(assets) ? assets.slice() : [];
    const list = currentInspectAssets;
    if (!list.length) {
      host.innerHTML = '<div class="card-subtle" style="margin:0;"><strong>Aset Proyek Terunggah</strong><div class="hint" style="margin-top:4px;">Belum ada aset file diunggah untuk proyek ini.</div></div>';
      return;
    }
    const catChoices = ['general', 'logo', 'photo', 'document', 'brand_guideline', 'content', 'payment_proof', 'deliverable'];
    host.innerHTML = '<div class="card-subtle" style="margin:0;"><strong>Aset Proyek Terunggah (' + list.length + ')</strong><div style="margin-top:8px; display:flex; flex-direction:column; gap:6px;">' +
      list.map(a => {
        const safeUrl = U.sanitizeHttpUrl(a.view_url || a.file_url, false) || buildPrivateDriveUrl(a.drive_file_id);
        const isEditing = Boolean(editingDevAssetId && editingDevAssetId === a.asset_id);
        const editFormHtml = isEditing
          ? '<div class="inline-edit-panel">' +
              '<div class="grid-2" style="margin-bottom:8px;">' +
                '<div class="field"><label for="dev-ast-cat-' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(t('data.f_asset_cat', 'Kategori Berkas')) + '</label>' +
                  '<select id="dev-ast-cat-' + U.escapeHtml(a.asset_id) + '">' +
                    catChoices.map(c => '<option value="' + c + '"' + ((a.category || 'general') === c ? ' selected' : '') + '>' + U.escapeHtml(U.translateAssetCategory(c)) + '</option>').join('') +
                  '</select>' +
                '</div>' +
                '<div class="field"><label for="dev-ast-name-' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(isEn() ? 'File Name' : 'Nama Berkas') + '</label>' +
                  '<input type="text" id="dev-ast-name-' + U.escapeHtml(a.asset_id) + '" value="' + U.escapeHtml(a.file_name || '') + '" maxlength="120">' +
                '</div>' +
              '</div>' +
              '<div class="actions-row">' +
                '<button type="button" class="btn btn-sm btn-primary" data-dev-save-asset="' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(t('common.save_changes', 'Simpan Perubahan')) + '</button>' +
                '<button type="button" class="btn btn-sm" data-dev-cancel-asset="' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(t('common.cancel', 'Batal')) + '</button>' +
              '</div>' +
            '</div>'
          : '';
        return '<div class="switch-row" style="margin:0; padding:8px 10px; flex-wrap:wrap;">' +
          '<div><strong>' + U.escapeHtml(a.file_name || 'Berkas') + '</strong> <span class="badge badge-neutral">' + U.escapeHtml(U.translateAssetCategory(a.category)) + '</span>' +
          '<div class="hint">' + U.escapeHtml(a.uploaded_by || '-') + ' | ' + U.escapeHtml(a.uploaded_at || '-') + '</div></div>' +
          '<div class="actions-row">' +
            (safeUrl ? '<a href="' + U.escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Buka di Drive</a>' : '<span class="hint">Tersimpan di Drive</span>') +
            '<button type="button" class="btn btn-sm" data-dev-edit-asset="' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(t('common.edit', 'Edit')) + '</button>' +
            '<button type="button" class="btn btn-sm btn-danger" data-dev-del-asset="' + U.escapeHtml(a.asset_id) + '">' + U.escapeHtml(t('common.remove', 'Hapus')) + '</button>' +
          '</div>' +
          editFormHtml +
        '</div>';
      }).join('') +
    '</div></div>';
  }

  function sanitizeTemplateIdFromName(rawName, prefix) {
    const clean = String(rawName || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    const pfx = prefix ? (String(prefix).toUpperCase().replace(/[^A-Z0-9_]/g, '') + '_') : '';
    const candidate = (pfx + (clean || 'KUSTOM_' + Date.now().toString().slice(-4))).replace(/__+/g, '_').slice(0, 40);
    return candidate || ('CUSTOM_' + Date.now().toString().slice(-6));
  }

  function populateBlueprintEditorFromDraft(opts) {
    const o = opts || {};
    const blocks = Array.isArray(o.data_blocks) && o.data_blocks.length ? o.data_blocks : ['brand_identity', 'domain_hosting', 'sitemap_pages', 'copy_services', 'visual_assets', 'seo_tracking'];
    document.getElementById('bp-id').value = o.blueprint_id || '';
    document.getElementById('bp-name').value = o.name || '';
    document.getElementById('bp-category').value = o.category || 'Kustom';
    document.getElementById('bp-price').value = o.default_price || 'Ditentukan Setelah Discovery Brief';
    document.getElementById('bp-dp').value = o.default_dp_percent || 'DP 50% / Pelunasan 50%';
    document.getElementById('bp-timeline').value = o.default_timeline || 'Menyesuaikan Hasil Discovery Brief';
    document.getElementById('bp-in-scope').value = (o.in_scope || []).join('\n');
    document.getElementById('bp-out-scope').value = (o.out_scope || []).join('\n');
    document.getElementById('bp-deliverables').value = (o.deliverables || []).join('\n');
    document.getElementById('bp-uat').value = (o.uat || []).join('\n');
    document.getElementById('bp-golive').value = (o.golive || []).join('\n');
    document.getElementById('bp-bast').value = (o.bast || []).join('\n');
    Api.HubState.bpDataBlocks = buildBpDataBlockItems(blocks);
    renderBlueprintDataBlocks();
    populateJourneyEditor(o.custom_journey || C.defaultCustomJourney());
    const delBtn = document.getElementById('btn-bp-delete');
    if (delBtn) delBtn.disabled = true;
  }

  function openConvertLeadModal(leadId) {
    const lead = ((Api.HubState.adminOverview && Api.HubState.adminOverview.leads) || []).find(l => l.request_id === leadId);
    if (!lead) return;
    Api.HubState.convertingLeadId = lead.request_id;
    document.getElementById('conv-lead-summary').textContent = lead.request_id + ' | ' + (lead.company_name || lead.client_name) + ' (' + lead.project_type + ')';
    document.getElementById('conv-lead-bp').value = lead.blueprint_id || 'COMPANY_PROFILE';
    const bp = ((Api.HubState.adminOverview && Api.HubState.adminOverview.blueprints) || []).find(b => b.blueprint_id === document.getElementById('conv-lead-bp').value);
    const journeyTotal = bp && C.blueprintJourney(bp) ? C.pricingLinesTotal(C.blueprintJourney(bp).pricing_lines) : 0;
    const defPrice = journeyTotal > 0 ? U.formatIdr(journeyTotal)
      : ((bp && bp.default_price) || 'Ditentukan Setelah Discovery Brief');
    const priceInput = document.getElementById('conv-lead-price');
    priceInput.value = defPrice;
    priceInput.dataset.lastAutoPrice = defPrice;
    document.getElementById('conv-lead-custom-pid').value = '';
    const saveAsTplChk = document.getElementById('conv-save-as-template');
    const saveAsTplWrap = document.getElementById('conv-new-bp-wrap');
    const newBpNameEl = document.getElementById('conv-new-bp-name');
    const newBpIdEl = document.getElementById('conv-new-bp-id');
    if (saveAsTplChk) saveAsTplChk.checked = false;
    if (saveAsTplWrap) saveAsTplWrap.classList.add('hidden');
    if (newBpNameEl) newBpNameEl.value = lead.project_type || '';
    if (newBpIdEl) newBpIdEl.value = sanitizeTemplateIdFromName(lead.project_type || lead.company_name || 'LAYANAN', 'CUSTOM');
    U.openModalAccessible('convert-lead-modal', 'conv-lead-bp');
  }

  function renderReadablePayloadSummary(pObj) {
    if (!pObj || typeof pObj !== 'object') return '';
    const skipKeys = {
      signatureDataUrl: true,
      signatureDriveFileId: true,
      signatureStoredInDrive: true,
      signatureMode: true
    };
    const rows = [];
    const pushRow = (k, v) => {
      if (v === undefined || v === null || v === '') return;
      if (Array.isArray(v)) {
        if (!v.length) return;
        const preview = v.slice(0, 4).map(it => {
          if (typeof it === 'object' && it !== null) {
            return it.name || it.title || it.page || it.code || it.id || it.label || JSON.stringify(it);
          }
          return String(it);
        }).join(', ') + (v.length > 4 ? (' (+' + (v.length - 4) + ')') : '');
        rows.push({ k, v: preview });
      } else if (typeof v === 'object') {
        Object.keys(v).forEach(subK => {
          if (v[subK] !== undefined && v[subK] !== null && v[subK] !== '') {
            rows.push({ k: subK, v: String(v[subK]) });
          }
        });
      } else if (typeof v === 'boolean') {
        rows.push({ k, v: v ? (isEn() ? 'Yes' : 'Ya') : (isEn() ? 'No' : 'Tidak') });
      } else {
        rows.push({ k, v: String(v) });
      }
    };
    Object.keys(pObj).forEach(k => {
      if (!skipKeys[k]) pushRow(k, pObj[k]);
    });
    if (!rows.length) return '';
    return '<div class="payload-kv-grid">' +
      rows.slice(0, 14).map(r =>
        '<div class="payload-kv-item">' +
          '<div class="payload-kv-key">' + U.escapeHtml(r.k) + '</div>' +
          '<div class="payload-kv-val">' + U.escapeHtml(r.v) + '</div>' +
        '</div>'
      ).join('') +
    '</div>';
  }

  function setInviteEditMode(inv) {
    const submitBtn = document.getElementById('btn-create-invite');
    const cancelBtn = document.getElementById('btn-cancel-edit-invite');
    const hintEl = document.getElementById('inv-edit-mode-hint');
    if (!inv) {
      editingInviteCode = '';
      ['inv-create-name', 'inv-create-email', 'inv-create-wa', 'inv-create-note'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      if (submitBtn) submitBtn.textContent = t('dev.create_invite_btn', 'Buat & Salin Tautan Undangan');
      if (cancelBtn) cancelBtn.classList.add('hidden');
      if (hintEl) { hintEl.textContent = ''; hintEl.classList.add('hidden'); }
      return;
    }
    editingInviteCode = inv.invite_code || '';
    const nameEl = document.getElementById('inv-create-name');
    const waEl = document.getElementById('inv-create-wa');
    const emailEl = document.getElementById('inv-create-email');
    const bpEl = document.getElementById('inv-create-bp');
    const noteEl = document.getElementById('inv-create-note');
    if (nameEl) nameEl.value = inv.prospect_name || '';
    if (waEl) waEl.value = inv.prospect_wa || '';
    if (emailEl) emailEl.value = inv.prospect_email || '';
    if (bpEl && inv.preset_blueprint_id) bpEl.value = inv.preset_blueprint_id;
    if (noteEl) noteEl.value = inv.custom_note || '';
    if (submitBtn) submitBtn.textContent = isEn() ? ('Save Invite ' + editingInviteCode) : ('Simpan Perubahan ' + editingInviteCode);
    if (cancelBtn) cancelBtn.classList.remove('hidden');
    if (hintEl) {
      hintEl.textContent = isEn() ? ('Editing invite ' + editingInviteCode) : ('Sedang mengubah undangan ' + editingInviteCode);
      hintEl.classList.remove('hidden');
    }
    if (nameEl) {
      nameEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nameEl.focus();
    }
  }

  // Sumber lead (r191): tampil hanya bila payload.source ada isinya, jadi
  // lead lama tanpa atribusi tampil persis seperti sebelumnya.
  function leadSourceHtml(p) {
    const s = (p && p.source && typeof p.source === 'object' && !Array.isArray(p.source)) ? p.source : null;
    if (!s) return '';
    const clean = (v, n) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
    const parts = [];
    const layanan = clean(s.layanan, 80);
    if (layanan) parts.push((isEn() ? 'service page sigitadi.id/' : 'halaman layanan sigitadi.id/') + layanan);
    const utm = [clean(s.utm_source, 80), clean(s.utm_medium, 80), clean(s.utm_campaign, 80)].filter(Boolean);
    if (utm.length) parts.push((isEn() ? 'campaign: ' : 'kampanye: ') + utm.join(' / '));
    const refHost = clean(s.referrer_host, 120);
    if (refHost) parts.push((isEn() ? 'arrived from ' : 'datang dari ') + refHost);
    if (!parts.length) return '';
    return '<div class="hint" style="margin-top:6px;"><strong>' +
      U.escapeHtml(isEn() ? 'Lead source:' : 'Sumber lead:') + '</strong> ' +
      U.escapeHtml(parts.join(' \u00b7 ')) + '</div>';
  }

  function renderLeadDetailBody(lead) {
    if (!lead) return;
    const bodyEl = document.getElementById('lead-detail-body');
    const toggleBtn = document.getElementById('btn-lead-toggle-edit');
    if (!bodyEl) return;
    const p = lead.payload || {};
    if (toggleBtn) {
      toggleBtn.textContent = isEditingLeadDetail ? t('common.cancel_edit', 'Batal Ubah') : t('common.edit', 'Edit');
    }
    if (isEditingLeadDetail) {
      const ov = Api.HubState.adminOverview || {};
      const bps = ov.blueprints || C.DEFAULT_BLUEPRINTS;
      const bpOpts = bps.map(b => '<option value="' + U.escapeHtml(b.blueprint_id) + '"' + (b.blueprint_id === lead.blueprint_id ? ' selected' : '') + '>' + U.escapeHtml(b.name) + '</option>').join('');
      bodyEl.innerHTML =
        '<div class="grid-2" style="margin-bottom:10px;">' +
          '<div class="field"><label for="edit-lead-name">' + U.escapeHtml(isEn() ? 'Client Name *' : 'Nama Klien *') + '</label><input type="text" id="edit-lead-name" value="' + U.escapeHtml(lead.client_name || '') + '"></div>' +
          '<div class="field"><label for="edit-lead-company">' + U.escapeHtml(isEn() ? 'Brand / Company' : 'Nama Brand / Usaha') + '</label><input type="text" id="edit-lead-company" value="' + U.escapeHtml(lead.company_name || '') + '"></div>' +
          '<div class="field"><label for="edit-lead-wa">WhatsApp</label><input type="tel" id="edit-lead-wa" value="' + U.escapeHtml(lead.client_wa || '') + '"></div>' +
          '<div class="field"><label for="edit-lead-email">Email</label><input type="email" id="edit-lead-email" value="' + U.escapeHtml(lead.client_email || '') + '"></div>' +
          '<div class="field"><label for="edit-lead-bp">' + U.escapeHtml(isEn() ? 'Service Blueprint' : 'Paket Layanan') + '</label><select id="edit-lead-bp">' + bpOpts + '</select></div>' +
          '<div class="field"><label for="edit-lead-type">' + U.escapeHtml(isEn() ? 'Service / Project Type' : 'Jenis Layanan / Proyek') + '</label><input type="text" id="edit-lead-type" value="' + U.escapeHtml(lead.project_type || '') + '"></div>' +
          '<div class="field"><label for="edit-lead-deadline">' + U.escapeHtml(isEn() ? 'Target Date' : 'Target Tanggal') + '</label><input type="text" id="edit-lead-deadline" data-date-picker="1" placeholder="DD/MM/YYYY" maxlength="10" inputmode="numeric" autocomplete="off" value="' + U.escapeHtml(U.formatDdMmYyyy(lead.target_deadline)) + '"></div>' +
          '<div class="field"><label for="edit-lead-domain">' + U.escapeHtml(isEn() ? 'Existing Domain' : 'Website Saat Ini') + '</label><input type="text" id="edit-lead-domain" value="' + U.escapeHtml(p.existing_domain || '') + '"></div>' +
          '<div class="field col-span-2"><label for="edit-lead-brief">' + U.escapeHtml(isEn() ? 'Project Brief Summary *' : 'Ringkasan Kebutuhan Proyek *') + '</label><textarea id="edit-lead-brief" rows="4">' + U.escapeHtml(lead.brief_summary || '') + '</textarea></div>' +
          '<div class="field"><label for="edit-lead-goals">' + U.escapeHtml(isEn() ? 'Business Goals' : 'Tujuan Bisnis') + '</label><input type="text" id="edit-lead-goals" value="' + U.escapeHtml(p.goals || '') + '"></div>' +
          '<div class="field"><label for="edit-lead-refs">' + U.escapeHtml(isEn() ? 'Reference URLs' : 'Website Referensi') + '</label><input type="text" id="edit-lead-refs" value="' + U.escapeHtml(p.reference_urls || '') + '"></div>' +
        '</div>' +
        '<div class="actions-row" style="justify-content:flex-end;">' +
          '<button type="button" class="btn btn-sm" id="btn-cancel-edit-lead">' + U.escapeHtml(t('common.cancel', 'Batal')) + '</button>' +
          '<button type="button" class="btn btn-sm btn-primary" id="btn-save-edit-lead">' + U.escapeHtml(t('common.save_changes', 'Simpan Perubahan')) + '</button>' +
        '</div>';
      if (typeof U.initDatePickers === 'function') U.initDatePickers(bodyEl);
      return;
    }
    const atts = (lead.attachments || []).map(a => {
      const href = U.sanitizeHttpUrl(a.view_url || a.file_url, false) || buildPrivateDriveUrl(a.drive_file_id);
      return '<li style="margin-bottom:6px;">' +
        (href
          ? '<a href="' + U.escapeHtml(href) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm">' + U.escapeHtml(a.file_name || 'Lampiran') + '</a>'
          : '<span class="badge badge-neutral">' + U.escapeHtml(a.file_name || 'Lampiran') + '</span>') +
      '</li>';
    }).join('');
    const isCustomReq = lead.blueprint_id === 'CUSTOM_BLANK' || Boolean(p.is_custom_service);
    const qualDetail = leadQualification(lead);
    const staleDetail = leadStaleInfo(lead);
    bodyEl.innerHTML =
      '<div style="margin-bottom:10px;">' +
        '<span class="badge ' + (qualDetail.level === 'lengkap' ? 'badge-ok' : (qualDetail.level === 'cukup' ? 'badge-warn' : 'badge-err')) + '">' +
          U.escapeHtml((isEn() ? 'Form completeness ' : 'Kelengkapan isian ') + qualDetail.score + '% \u00b7 ' + (isEn() ? (qualDetail.level === 'lengkap' ? 'Complete' : (qualDetail.level === 'cukup' ? 'Fair' : 'Incomplete')) : (qualDetail.level === 'lengkap' ? 'Lengkap' : (qualDetail.level === 'cukup' ? 'Cukup' : 'Kurang')))) + '</span>' +
        staleBadgeHtml(staleDetail) +
        (qualDetail.expectedAnswers ? ' <span class="hint">' + U.escapeHtml((isEn() ? 'Service brief ' : 'Brief layanan ') + qualDetail.filledAnswers + '/' + qualDetail.expectedAnswers + (isEn() ? ' answered' : ' terjawab')) + '</span>' : '') +
        (qualDetail.missing.length ? '<div class="hint" style="margin-top:4px;">' + U.escapeHtml((isEn() ? 'Still missing: ' : 'Masih kurang: ') + qualDetail.missing.join(', ') + (isEn() ? '. Ask for these before sending the proposal.' : '. Minta ini sebelum kirim proposal.')) + '</div>' : '') +
      '</div>' +
      (isCustomReq ? '<div class="alert alert-info" style="margin-bottom:10px;"><strong>Permintaan Layanan Kustom:</strong> Calon klien menuliskan layanan ini secara mandiri. Anda dapat menyimpannya sebagai template baru di Tab 6 bila diperlukan.</div>' : '') +
      '<div class="grid-2" style="margin-bottom:12px;">' +
        '<div class="card-subtle" style="margin:0;"><strong>Nama:</strong> ' + U.escapeHtml(lead.client_name) + '<br><strong>Perusahaan:</strong> ' + U.escapeHtml(lead.company_name || '-') + '<br><strong>WA / Email:</strong> ' + U.escapeHtml(lead.client_wa) + ' / ' + U.escapeHtml(lead.client_email || '-') + '</div>' +
        '<div class="card-subtle" style="margin:0;"><strong>Layanan:</strong> ' + U.escapeHtml(lead.project_type) + ' (<code>' + U.escapeHtml(lead.blueprint_id) + '</code>)' + ((lead.category || p.family_label || p.category) ? ' <span class="badge badge-accent">' + U.escapeHtml(tl(lead.category || p.family_label || p.category)) + '</span>' : '') + '<br><strong>Target:</strong> ' + U.escapeHtml(U.formatDateDisplay(lead.target_deadline, 'Diskusi Discovery Brief')) + '</div>' +
      '</div>' +
      '<div class="card-subtle"><strong>Tujuan &amp; Ringkasan Brief:</strong><div style="white-space:pre-wrap; margin-top:6px;">' + U.escapeHtml(lead.brief_summary) + '</div>' +
        (p.goals ? '<div class="hint" style="margin-top:6px;">Tujuan Bisnis: ' + U.escapeHtml(p.goals) + '</div>' : '') +
        (p.reference_urls ? '<div class="hint">Referensi: ' + U.escapeHtml(p.reference_urls) + '</div>' : '') +
        (p.routing_question ? '<div class="hint" style="margin-top:6px;">' + U.escapeHtml(tl(p.routing_question)) + ' <strong>' + U.escapeHtml(p.routing_answer || '-') + '</strong></div>' : '') +
        leadSourceHtml(p) +
        ((p.brief_answers && Object.keys(p.brief_answers).length)
          ? '<div style="margin-top:8px;"><strong>Detail khusus layanan:</strong><ul style="margin:6px 0 0;padding-left:18px;">'
            + Object.keys(p.brief_answers).map(k => '<li>' + U.escapeHtml(k) + ': ' + U.escapeHtml(p.brief_answers[k]) + '</li>').join('')
            + '</ul></div>' : '') +
        (atts ? '<div style="margin-top:8px;"><strong>Lampiran Drive:</strong><ul style="margin:6px 0 0;padding-left:0;list-style:none;">' + atts + '</ul></div>' : '') +
      '</div>' +
      '<div class="wa-template-row" style="margin-top:12px;">' +
        waBtnFor('lead_response', lead.client_wa, leadWaVars(lead, Api.HubState.adminOverview || {})) +
      '</div>';
  }

  function performDeleteLead(requestId, triggerBtn, closeModalAfter) {
    if (!requestId) return;
    U.openConfirmModal({
      title: (isEn() ? 'Delete Request ' : 'Hapus Permintaan ') + requestId,
      desc: isEn()
        ? 'This permanently removes this project request from the inbox.'
        : 'Permintaan proyek ini akan dihapus permanen dari daftar masuk.',
      okLabel: t('common.remove', 'Hapus'),
      danger: true,
      onConfirm: async () => {
        await U.withButtonLock(triggerBtn, isEn() ? 'Deleting...' : 'Menghapus...', async () => {
          try {
            const res = await Api.apiCall('adminDeleteLead', { adminToken: Api.getAdminToken(), requestId }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) {
              if (closeModalAfter) U.closeModalAccessible('lead-detail-modal');
              await loadAdminOverview({ preserveForms: true });
              U.showToast((isEn() ? 'Request ' : 'Permintaan ') + requestId + (isEn() ? ' deleted.' : ' dihapus.'));
            } else {
              U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete request.' : 'Gagal menghapus permintaan.'));
            }
          } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
        });
      }
    });
  }

  function performDeleteSubmission(subId, triggerBtn, closeModalAfter) {
    if (!subId) return;
    U.openConfirmModal({
      title: (isEn() ? 'Delete Submission ' : 'Hapus Kiriman ') + subId,
      desc: isEn()
        ? 'Delete this submission record? If it was the latest entry for the page, the portal state reverts to the previous submission.'
        : 'Hapus catatan kiriman ini? Jika merupakan isian terbaru halaman tersebut, status portal akan menyesuaikan ke kiriman sebelumnya.',
      okLabel: t('common.remove', 'Hapus'),
      danger: true,
      onConfirm: async () => {
        await U.withButtonLock(triggerBtn, isEn() ? 'Deleting...' : 'Menghapus...', async () => {
          try {
            const res = await Api.apiCall('adminDeleteSubmission', { adminToken: Api.getAdminToken(), submissionId: subId }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) {
              if (closeModalAfter) U.closeModalAccessible('submission-detail-modal');
              await loadAdminOverview({ preserveForms: true });
              U.showToast((isEn() ? 'Submission ' : 'Kiriman ') + subId + (isEn() ? ' deleted.' : ' dihapus.'));
            } else {
              U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete submission.' : 'Gagal menghapus kiriman.'));
            }
          } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
        });
      }
    });
  }

  function bindDevEvents() {
    const setupForm = document.getElementById('form-dev-setup');
    if (setupForm) {
      setupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        U.clearFieldErrors(setupForm);
        U.clearFormErrorSummary('admin-setup-err');

        const agencyInput = document.getElementById('setup-agency-name');
        const emailInput = document.getElementById('setup-admin-email');
        const pwdInput = document.getElementById('setup-password');
        const confirmInput = document.getElementById('setup-password-confirm');
        const agencyName = agencyInput ? agencyInput.value.replace(/[\r\n]+/g, ' ').trim() : '';
        const adminEmail = emailInput ? emailInput.value.trim() : '';
        const pwd = pwdInput ? pwdInput.value : '';
        const confirmPwd = confirmInput ? confirmInput.value : '';

        if (agencyName.length > 60) {
          const msg = 'Nama studio maksimal 60 karakter.';
          U.setFieldError(agencyInput, msg);
          U.renderFormErrorSummary('admin-setup-err', msg);
          agencyInput.focus();
          return;
        }
        if (adminEmail) {
          const emailParts = adminEmail.split(/[,;]+/).map(x => x.trim()).filter(Boolean);
          const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
          if (emailParts.length > 5 || emailParts.some(p => !emailRe.test(p))) {
            const msg = 'Format email pengembang tidak valid (maksimal 5 email dipisah koma).';
            U.setFieldError(emailInput, msg);
            U.renderFormErrorSummary('admin-setup-err', msg);
            if (emailInput) emailInput.focus();
            return;
          }
        }
        if (pwd.length < 10) {
          const msg = 'Password pengembang minimal 10 karakter.';
          U.setFieldError(pwdInput, msg);
          U.renderFormErrorSummary('admin-setup-err', msg);
          pwdInput.focus();
          return;
        }
        if (pwd !== confirmPwd) {
          const msg = 'Konfirmasi password tidak cocok.';
          U.setFieldError(confirmInput, msg);
          U.renderFormErrorSummary('admin-setup-err', msg);
          confirmInput.focus();
          return;
        }

        await U.withButtonLock(document.getElementById('btn-admin-setup'), 'Menyimpan...', async () => {
          try {
            const res = await Api.apiCall('adminSetupPassword', { password: pwd, agencyName, adminEmail }, 'POST');
            if (!res || !res.ok) {
              U.renderFormErrorSummary('admin-setup-err', (res && res.error) ? res.error : 'Gagal menyimpan password.');
              return;
            }
            Api.setAdminToken(res.adminToken || '');
            pwdInput.value = '';
            confirmInput.value = '';
            if (res.agency_name) U.applyStudioBranding(res.agency_name, Api.HubState.agencyTagline);
            const ok = await loadAdminOverview();
            if (ok) enterDeveloperWorkspace();
          } catch (err) {
            U.renderFormErrorSummary('admin-setup-err', 'Kendala koneksi: ' + err.message);
          }
        });
      });
    }

    const loginForm = document.getElementById('form-dev-login');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        U.clearFieldErrors(loginForm);
        U.clearFormErrorSummary('admin-login-err');

        const pwdEl = document.getElementById('admin-pin-input');
        const password = pwdEl ? pwdEl.value : '';
        if (!password) {
          const msg = 'Masukkan password pengembang terlebih dahulu.';
          U.setFieldError(pwdEl, msg);
          U.renderFormErrorSummary('admin-login-err', msg);
          if (pwdEl) pwdEl.focus();
          return;
        }

        await U.withButtonLock(document.getElementById('btn-admin-login'), 'Memverifikasi...', async () => {
          try {
            const res = await Api.apiCall('adminLogin', { password }, 'POST');
            if (!res || !res.ok) {
              if (res && res.admin_configured === false) {
                showAuthModalMode(false);
                U.renderFormErrorSummary('admin-setup-err', res.error || 'Atur password admin terlebih dahulu.');
                return;
              }
              const errMsg = (res && res.locked)
                ? formatLockoutText(res.retry_after_sec, res.error)
                : ((res && res.error) ? res.error : 'Password pengembang tidak sesuai.');
              U.renderFormErrorSummary('admin-login-err', errMsg);
              if (pwdEl) pwdEl.focus();
              return;
            }
            Api.setAdminToken(res.adminToken || '');
            if (pwdEl) pwdEl.value = '';
            // Masuk workspace dulu (skeleton + progres), overview menyusul
            // dengan timeout panjang + retry: cold-start Apps Script tidak
            // lagi menggagalkan login sebagai timeout.
            enterDeveloperWorkspace();
            const ok = await loadAdminOverview();
            if (!ok && !Api.getAdminToken()) {
              document.getElementById('developer-workspace-view').classList.add('hidden');
            }
          } catch (err) {
            U.renderFormErrorSummary('admin-login-err', 'Gagal terhubung ke server: ' + err.message);
          }
        });
      });
    }

    document.getElementById('btn-close-dev-login').addEventListener('click', () => U.closeModalAccessible('dev-login-modal'));
    document.getElementById('btn-close-sub-detail').addEventListener('click', () => U.closeModalAccessible('submission-detail-modal'));
    document.getElementById('btn-close-lead-detail').addEventListener('click', () => U.closeModalAccessible('lead-detail-modal'));
    document.getElementById('btn-close-convert-lead').addEventListener('click', () => U.closeModalAccessible('convert-lead-modal'));

    document.getElementById('btn-dev-preview-client').addEventListener('click', previewAsClient);
    document.getElementById('btn-return-dev-workspace').addEventListener('click', returnToDeveloperWorkspace);
    const devLoginInstallBtn = document.getElementById('btn-dev-login-install-pwa');
    if (devLoginInstallBtn) {
      devLoginInstallBtn.addEventListener('click', () => {
        if (global.AgencyHubApp && typeof global.AgencyHubApp.promptDevPwaInstall === 'function') {
          global.AgencyHubApp.promptDevPwaInstall();
        }
      });
    }
    const closePwaGuideBtn = document.getElementById('btn-close-dev-pwa-guide');
    if (closePwaGuideBtn) {
      closePwaGuideBtn.addEventListener('click', () => U.closeModalAccessible('dev-pwa-guide-modal'));
    }
    const admSharedInput = document.getElementById('adm-shared-input');
    if (admSharedInput) admSharedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addSharedDeliverableDev(null, null); }
    });
    document.getElementById('btn-dev-refresh').addEventListener('click', async function () {
      await U.withButtonLock(this, 'Memuat...', async () => {
        const ok = await loadAdminOverview();
        if (ok) U.showToast('Data workspace diperbarui.');
      });
    });

    const retryOverviewBtn = document.getElementById('btn-retry-dev-overview');
    if (retryOverviewBtn) {
      retryOverviewBtn.addEventListener('click', async function () {
        await U.withButtonLock(this, 'Memuat...', async () => {
          await loadAdminOverview();
        });
      });
    }

    const jumpEmailBtn = document.getElementById('btn-jump-admin-email');
    if (jumpEmailBtn) {
      jumpEmailBtn.addEventListener('click', () => {
        switchDevTab('dev-settings');
        const emailField = document.getElementById('adm-admin-email');
        if (emailField) {
          emailField.focus();
          emailField.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }

    document.getElementById('btn-banner-open-gas-tab').addEventListener('click', () => {
      switchDevTab('dev-settings');
      document.getElementById('adm-gas-url').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    const devNavTabs = document.getElementById('dev-nav-tabs');
    devNavTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dev-tab]');
      if (btn) switchDevTab(btn.getAttribute('data-dev-tab'));
    });
    devNavTabs.addEventListener('keydown', (e) => {
      const tabs = Array.from(devNavTabs.querySelectorAll('[role="tab"]'));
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
        const nextTab = tabs[nextIdx];
        switchDevTab(nextTab.getAttribute('data-dev-tab'));
        nextTab.focus();
      }
    });

    const devMobileSelect = document.getElementById('dev-mobile-nav-select');
    if (devMobileSelect) {
      devMobileSelect.addEventListener('change', (e) => {
        if (e.target.value) switchDevTab(e.target.value);
      });
    }

    const queueSummary = document.getElementById('dev-queue-summary');
    if (queueSummary) {
      queueSummary.addEventListener('click', (e) => {
        const tile = e.target.closest('[data-jump-dev-queue]');
        if (!tile) return;
        const target = tile.getAttribute('data-jump-dev-queue');
        if (target === 'leads') {
          const filter = document.getElementById('lead-filter-status');
          if (filter) filter.value = 'NEW';
          renderLeadsAndInvitesTables();
          switchDevTab('dev-leads');
        } else if (target === 'invoices') {
          const invFilter = document.getElementById('inv-filter-project');
          if (invFilter) invFilter.value = '';
          renderDevInvoicesTable();
          switchDevTab('dev-invoices');
        } else if (target === 'submissions') {
          const modeFilter = document.getElementById('sub-filter-mode');
          if (modeFilter) modeFilter.value = 'SUBMIT';
          renderDevSubmissionsTable();
          switchDevTab('dev-submissions');
        }
      });
    }

    document.getElementById('developer-workspace-view').addEventListener('change', (e) => {
      if (e.target && e.target.id === 'adm-kerja-project') {
        const pid = e.target.value;
        if (pid) {
          devExplicitProjectId = pid;
          syncProjectDropdowns(pid);
          populateAdminProjectForm(pid);
          populateDevMilestonesForm(pid);
          renderDevKerja();
        }
        return;
      }
      if (e.target && e.target.getAttribute &&
          e.target.getAttribute('data-kerja-renewal-na')) {
        const key = e.target.getAttribute('data-kerja-renewal-na');
        const dateEl = document.getElementById('kerja-' + key + '-end');
        if (dateEl) {
          dateEl.disabled = e.target.checked;
          if (e.target.checked) dateEl.value = '';
        }
        return;
      }
      if (e.target && (e.target.id === 'adm-magic-validity' ||
          e.target.id === 'kerja-magic-validity')) {
        const projV = selectedDevProject();
        const pid = projV ? projV.project_id
          : ((document.getElementById('adm-project-select') || {}).value || '');
        setMagicValidity(pid, e.target.value);
        ['adm-magic-validity', 'kerja-magic-validity'].forEach(id => {
          const el = document.getElementById(id);
          if (el && el !== e.target) el.value = e.target.value;
        });
      }
      if (e.target && (e.target.id === 'adm-magic-wa-mode' ||
          e.target.id === 'kerja-magic-wa-mode')) {
        const projM = selectedDevProject();
        const pid = projM ? projM.project_id
          : ((document.getElementById('adm-project-select') || {}).value || '');
        setMagicWaMode(pid, e.target.value);
        const ov = Api.HubState.adminOverview || {};
        const proj = (ov.projects || []).find(x => x.project_id === pid);
        if (proj) renderProjectWaActions(proj);
        renderDevKerja();
      }
    });

    document.getElementById('developer-workspace-view').addEventListener('click', async (e) => {
      if (e.target.closest('#btn-kerja-panic')) { handleKerjaPanic(); return; }
      if (e.target.closest('#btn-return-kerja')) { handleKerjaReturn(); return; }
      const kerjaGuideAttach = e.target.closest('[data-kerja-guide-attach]');
      if (kerjaGuideAttach) { handleKerjaGuideAttach(kerjaGuideAttach); return; }
      const kerjaDecAdd = e.target.closest('#btn-kerja-dec-add');
      if (kerjaDecAdd) { handleKerjaDecisionAdd(kerjaDecAdd); return; }
      const kerjaDecide = e.target.closest('[data-kerja-decide]');
      if (kerjaDecide) { handleKerjaDecide(kerjaDecide); return; }
      if (e.target.closest('#btn-kerja-preview-client')) { previewAsClient(); return; }
      const kerjaWarrantyBtn = e.target.closest('#btn-kerja-warranty-save');
      if (kerjaWarrantyBtn) { handleKerjaWarrantySave(kerjaWarrantyBtn); return; }
      const kerjaNotifAck = e.target.closest('[data-kerja-notif-ack]');
      if (kerjaNotifAck) {
        handleKerjaPhase5Action(kerjaNotifAck, 'adminAckNotification',
          { notificationId: kerjaNotifAck.getAttribute('data-kerja-notif-ack') },
          isEn() ? 'Notification marked read.' : 'Notifikasi ditandai dibaca.');
        return;
      }
      const kerjaRenewalAck = e.target.closest('[data-kerja-renewal-ack]');
      if (kerjaRenewalAck) {
        const projAck = selectedDevProject();
        handleKerjaPhase5Action(kerjaRenewalAck, 'adminAckRenewal',
          { projectId: projAck && projAck.project_id,
            kind: kerjaRenewalAck.getAttribute('data-kerja-renewal-ack') },
          isEn() ? 'Renewal marked handled.' : 'Perpanjangan ditandai ditindaklanjuti.');
        return;
      }
      if (e.target.closest('#btn-kerja-language-save')) {
        const projLang = selectedDevProject();
        const selLang = document.getElementById('kerja-project-language');
        handleKerjaPhase5Action(e.target.closest('#btn-kerja-language-save'),
          'adminSetProjectLanguage',
          { projectId: projLang && projLang.project_id,
            language: selLang ? selLang.value : 'id' },
          isEn() ? 'Project language saved.' : 'Bahasa proyek tersimpan.');
        return;
      }
      if (e.target.closest('#btn-kerja-holiday-save') ||
          e.target.closest('#btn-kerja-holiday-off')) {
        const off = Boolean(e.target.closest('#btn-kerja-holiday-off'));
        const untilEl = document.getElementById('kerja-holiday-until');
        const holdEl = document.getElementById('kerja-holiday-hold-urgent');
        handleKerjaPhase5Action(
          e.target.closest('#btn-kerja-holiday-save') ||
            e.target.closest('#btn-kerja-holiday-off'),
          'adminSetHolidayMode',
          { until: off ? '' : (untilEl ? untilEl.value : ''),
            holdUrgent: Boolean(holdEl && holdEl.checked) },
          isEn() ? 'Holiday mode saved.' : 'Mode libur tersimpan.');
        return;
      }
      const kerjaNotifTriggersBtn = e.target.closest('#btn-kerja-notif-triggers');
      if (kerjaNotifTriggersBtn) {
        handleKerjaPhase5Action(kerjaNotifTriggersBtn,
          'adminInstallNotificationTriggers', {},
          isEn() ? 'Summary email schedule active (08:00 & 17:00 WIB, developer email only).'
                 : 'Jadwal email rangkuman aktif (08.00 & 17.00 WIB, hanya email developer).');
        return;
      }
      const kerjaNotifSummaryBtn = e.target.closest('#btn-kerja-notif-summary-now');
      if (kerjaNotifSummaryBtn) {
        U.openConfirmModal({
          title: isEn() ? 'Email the summary to the developer now?'
                        : 'Kirim rangkuman ke email developer sekarang?',
          desc: isEn()
            ? 'One structured summary email (waiting queue, renewal reminders, unread notifications) to the developer address only. Nothing is sent to any client.'
            : 'Satu email rangkuman terstruktur (antrean menunggu, pengingat perpanjangan, notifikasi belum dibaca) hanya ke alamat developer. Tidak ada kiriman ke klien mana pun.',
          okLabel: isEn() ? 'Send to My Email' : 'Kirim ke Email Saya',
          onConfirm: () => handleKerjaPhase5Action(kerjaNotifSummaryBtn,
            'adminSendDeveloperSummaryEmail', { period: 'morning' },
            isEn() ? 'Summary emailed to the developer address.'
                   : 'Rangkuman terkirim ke email developer.')
        });
        return;
      }
      const kerjaRenewalBtn = e.target.closest('#btn-kerja-renewal-save');
      if (kerjaRenewalBtn) { handleKerjaRenewalSave(kerjaRenewalBtn); return; }
      const kerjaAdvanceBtn = e.target.closest('#btn-kerja-stage-advance');
      if (kerjaAdvanceBtn) { handleKerjaAdvance(kerjaAdvanceBtn, false); return; }
      const kerjaOverrideBtn = e.target.closest('#btn-kerja-stage-override');
      if (kerjaOverrideBtn) { handleKerjaAdvance(kerjaOverrideBtn, true); return; }
      const kerjaBackBtn = e.target.closest('#btn-kerja-stage-back');
      if (kerjaBackBtn) { handleKerjaStageBack(kerjaBackBtn); return; }
      const kerjaFinalSyncBtn = e.target.closest('[data-kerja-final-sync]');
      if (kerjaFinalSyncBtn) { handleKerjaFinalSync(kerjaFinalSyncBtn); return; }
      const kerjaReviewApproveBtn = e.target.closest('[data-kerja-review-approve]');
      if (kerjaReviewApproveBtn) { handleKerjaReviewApprove(kerjaReviewApproveBtn); return; }
      const kerjaJump = e.target.closest('[data-kerja-jump]');
      if (kerjaJump) {
        const target = kerjaJump.getAttribute('data-kerja-jump');
        if (target === 'invoices') switchDevTab('dev-invoices');
        else if (target === 'submissions') switchDevTab('dev-submissions');
        else if (target === 'milestones') {
          switchDevTab('dev-projects');
          const msCard = document.getElementById('adm-milestones-card') ||
            document.getElementById('ms-url-staging');
          if (msCard) msCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (target === 'renewal') {
          const form = document.getElementById('kerja-renewal-form');
          if (form) {
            form.scrollIntoView({ behavior: 'smooth', block: 'center' });
            const firstEmpty = ['kerja-warranty-end', 'kerja-domain-end', 'kerja-hosting-end']
              .map(id => document.getElementById(id))
              .find(el => el && !el.value && !el.disabled);
            if (firstEmpty) firstEmpty.focus();
          }
        } else {
          switchDevTab('dev-projects');
          const docCard = document.getElementById('adm-doc-card');
          if (docCard) docCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      const copyBtn = e.target.closest('[data-copy-url]');
      if (copyBtn) { U.copyText(copyBtn.getAttribute('data-copy-url'), copyBtn.getAttribute('data-copy-lbl') || 'Tautan'); return; }

      const magicWaBtn = e.target.closest('[data-wa-magic]');
      if (magicWaBtn) { handleMagicWaClick(magicWaBtn); return; }

      if (e.target.closest('#btn-copy-magic-link')) {
        const pid = (document.getElementById('adm-project-select') || {}).value || '';
        const sess = sessionMagicLinks[pid];
        if (sess && sess.url) U.copyText(sess.url, t('dev.magic_link_lbl', 'Magic Link Portal'));
        return;
      }
      const createMagicBtn = e.target.closest('#btn-create-magic-link, #btn-kerja-create-magic');
      if (createMagicBtn) { handleCreateMagicLink(createMagicBtn); return; }
      const revokeMagicBtn = e.target.closest('#btn-revoke-magic-link, #btn-kerja-revoke-magic');
      if (revokeMagicBtn) { handleRevokeMagicLink(revokeMagicBtn); return; }
      if (e.target.closest('#btn-kerja-send-portal-wa')) { handleKerjaPortalWa(false); return; }
      if (e.target.closest('#btn-kerja-send-pin-wa')) { handleKerjaPortalWa(true); return; }
      const kerjaResetPinBtn = e.target.closest('#btn-kerja-reset-pin-random');
      if (kerjaResetPinBtn) {
        const projPin = selectedDevProject();
        handleResetClientPin(kerjaResetPinBtn, projPin && projPin.project_id, '', null);
        return;
      }
      const kerjaSetPinBtn = e.target.closest('#btn-kerja-set-pin-manual');
      if (kerjaSetPinBtn) {
        const projPin2 = selectedDevProject();
        const pinInput = document.getElementById('kerja-client-pin');
        const manualPin = pinInput ? pinInput.value.trim() : '';
        if (!manualPin || manualPin.length < 6) {
          const msgPin = isEn() ? 'Client portal PIN must be at least 6 characters.'
            : 'PIN portal klien minimal 6 karakter.';
          if (pinInput) { U.setFieldError(pinInput, msgPin); pinInput.focus(); }
          U.showToast(msgPin);
          return;
        }
        handleResetClientPin(kerjaSetPinBtn, projPin2 && projPin2.project_id,
          manualPin, pinInput);
        return;
      }
      const docPreviewBtn = e.target.closest('[data-doc-preview]');
      if (docPreviewBtn) { handleDevDocPreview(docPreviewBtn); return; }
      const docReviseBtn = e.target.closest('[data-doc-revise]');
      if (docReviseBtn) { handleDevDocRevise(docReviseBtn); return; }
      const docWaBtn = e.target.closest('[data-doc-wa]');
      if (docWaBtn) { handleDevDocWa(docWaBtn); return; }
      const handoverPrepareBtn = e.target.closest('[data-handover-prepare]');
      if (handoverPrepareBtn) { handleDevHandoverPrepare(handoverPrepareBtn); return; }
      const handoverWaBtn = e.target.closest('[data-handover-wa]');
      if (handoverWaBtn) { handleDevHandoverWa(handoverWaBtn); return; }
      const docRevokeBtn = e.target.closest('[data-doc-revoke]');
      if (docRevokeBtn) { handleDevDocRevoke(docRevokeBtn); return; }

      const jumpBtn = e.target.closest('[data-jump-project]');
      if (jumpBtn) {
        const jumpPid = jumpBtn.getAttribute('data-jump-project');
        devExplicitProjectId = jumpPid;
        syncProjectDropdowns(jumpPid);
        populateAdminProjectForm(jumpPid);
        populateDevMilestonesForm(jumpPid);
        switchDevTab('dev-projects');
        return;
      }

      const inspectLeadBtn = e.target.closest('[data-inspect-lead]');
      if (inspectLeadBtn) {
        const inspectLeadId = inspectLeadBtn.getAttribute('data-inspect-lead');
        const lead = ((Api.HubState.adminOverview && Api.HubState.adminOverview.leads) || []).find(l => l.request_id === inspectLeadId);
        if (!lead) return;
        isEditingLeadDetail = false;
        Api.HubState.currentInspectLeadObj = lead;
        document.getElementById('lead-detail-meta').textContent = lead.request_id + ' | ' + lead.created_at + ' | Status: ' + lead.status;
        renderLeadDetailBody(lead);
        document.getElementById('lead-status-select').value = lead.status || 'NEW';
        Api.HubState.currentInspectLeadId = lead.request_id;
        const modalConvBtn = document.getElementById('btn-lead-detail-convert');
        if (modalConvBtn) modalConvBtn.classList.toggle('hidden', Boolean(lead.converted_project_id));
        U.openModalAccessible('lead-detail-modal', 'lead-status-select');
        return;
      }

      const delLeadBtn = e.target.closest('[data-del-lead]');
      if (delLeadBtn) {
        performDeleteLead(delLeadBtn.getAttribute('data-del-lead'), delLeadBtn, false);
        return;
      }

      const editInviteBtn = e.target.closest('[data-edit-invite]');
      if (editInviteBtn) {
        const code = editInviteBtn.getAttribute('data-edit-invite');
        const inv = ((Api.HubState.adminOverview && Api.HubState.adminOverview.invites) || []).find(x => x.invite_code === code);
        if (inv) setInviteEditMode(inv);
        return;
      }

      const delInviteBtn = e.target.closest('[data-del-invite]');
      if (delInviteBtn) {
        const code = delInviteBtn.getAttribute('data-del-invite');
        U.openConfirmModal({
          title: (isEn() ? 'Delete Invite ' : 'Hapus Undangan ') + code,
          desc: isEn()
            ? 'This permanently removes this private invitation link.'
            : 'Tautan undangan privat ini akan dihapus permanen.',
          okLabel: t('common.remove', 'Hapus'),
          danger: true,
          onConfirm: async () => {
            await U.withButtonLock(delInviteBtn, isEn() ? 'Deleting...' : 'Menghapus...', async () => {
              try {
                const res = await Api.apiCall('adminDeleteInvite', { adminToken: Api.getAdminToken(), inviteCode: code }, 'POST');
                if (checkAuthExpiredResponse(res)) return;
                if (res && res.ok) {
                  if (editingInviteCode === code) setInviteEditMode(null);
                  await loadAdminOverview({ preserveForms: true });
                  U.showToast((isEn() ? 'Invite ' : 'Undangan ') + code + (isEn() ? ' deleted.' : ' dihapus.'));
                } else {
                  U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete invite.' : 'Gagal menghapus undangan.'));
                }
              } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
            });
          }
        });
        return;
      }

      const convLeadBtn = e.target.closest('[data-open-convert-lead]');
      if (convLeadBtn) {
        openConvertLeadModal(convLeadBtn.getAttribute('data-open-convert-lead'));
        return;
      }

      const addCatBtn = e.target.closest('[data-add-catalog-item]');
      if (addCatBtn) {
        const catIdx = parseInt(addCatBtn.getAttribute('data-add-catalog-item'), 10);
        const catItem = (C.INVOICE_ITEM_CATALOG || [])[catIdx];
        if (catItem) {
          const curItems = Api.HubState.invBuilderItems || [];
          if (curItems.length === 1 && !String(curItems[0].description || '').trim() && !(Number(curItems[0].unit_price) > 0)) {
            curItems[0] = {
              description: catItem.description || '',
              note: catItem.note || '',
              qty: Number(catItem.qty) || 1,
              unit_price: 0
            };
          } else {
            curItems.push({
              description: catItem.description || '',
              note: catItem.note || '',
              qty: Number(catItem.qty) || 1,
              unit_price: 0
            });
          }
          renderInvoiceBuilderItems();
          U.showToast((isEn() ? 'Added item: ' : 'Item ditambahkan: ') + (catItem.label || catItem.description));
        }
        return;
      }

      const addSharedBtn = e.target.closest('#btn-adm-add-shared-deliv');
      if (addSharedBtn) {
        await addSharedDeliverableDev(null, addSharedBtn);
        return;
      }

      const delSharedBtn = e.target.closest('[data-adm-shared-del]');
      if (delSharedBtn) {
        await deleteSharedDeliverableDev(delSharedBtn.getAttribute('data-adm-shared-del'), delSharedBtn);
        return;
      }

      const editNoteBtn = e.target.closest('[data-edit-proj-note]');
      if (editNoteBtn) {
        const pid = document.getElementById('adm-project-select').value;
        editingMarginNoteId = editNoteBtn.getAttribute('data-edit-proj-note') || '';
        renderDevMarginNotes(pid);
        const inp = document.getElementById('adm-note-edit-text-' + editingMarginNoteId);
        if (inp) inp.focus();
        return;
      }

      const cancelNoteBtn = e.target.closest('[data-cancel-proj-note]');
      if (cancelNoteBtn) {
        const pid = document.getElementById('adm-project-select').value;
        editingMarginNoteId = '';
        renderDevMarginNotes(pid);
        return;
      }

      const saveNoteBtn = e.target.closest('[data-save-proj-note]');
      if (saveNoteBtn) {
        const noteId = saveNoteBtn.getAttribute('data-save-proj-note') || '';
        const pid = document.getElementById('adm-project-select').value;
        const tagEl = document.getElementById('adm-note-edit-tag-' + noteId);
        const textEl = document.getElementById('adm-note-edit-text-' + noteId);
        const nextText = textEl ? textEl.value.trim() : '';
        if (!pid || !noteId) return;
        if (!nextText) {
          if (textEl) {
            U.setFieldError(textEl, isEn() ? 'Field note text is required.' : 'Isi catatan lapangan wajib diisi.');
            textEl.focus();
          }
          return;
        }
        await U.withButtonLock(saveNoteBtn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
          try {
            const res = await Api.apiCall('adminUpdateProjectNote', {
              adminToken: Api.getAdminToken(),
              projectId: pid,
              noteId,
              tag: tagEl ? tagEl.value : 'CATATAN',
              text: nextText
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) {
              editingMarginNoteId = '';
              await loadAdminOverview({ preserveForms: true });
              renderDevMarginNotes(pid);
              U.showToast(isEn() ? 'Field note updated.' : 'Catatan lapangan diperbarui.');
            } else {
              U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to update note.' : 'Gagal memperbarui catatan.'));
            }
          } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
        });
        return;
      }

      const delNoteBtn = e.target.closest('[data-del-proj-note]');
      if (delNoteBtn) {
        const noteId = delNoteBtn.getAttribute('data-del-proj-note');
        const pid = document.getElementById('adm-project-select').value;
        if (!pid || !noteId) return;
        U.openConfirmModal({
          title: isEn() ? 'Delete Field Note' : 'Hapus Catatan Lapangan',
          desc: isEn() ? 'Remove this field note from the project timeline?' : 'Hapus catatan lapangan ini dari proyek?',
          okLabel: t('common.remove', 'Hapus'),
          danger: true,
          onConfirm: async () => {
            await U.withButtonLock(delNoteBtn, 'Menghapus...', async () => {
              try {
                const res = await Api.apiCall('adminDeleteProjectNote', {
                  adminToken: Api.getAdminToken(),
                  projectId: pid,
                  noteId
                }, 'POST');
                if (checkAuthExpiredResponse(res)) return;
                if (res && res.ok) {
                  if (editingMarginNoteId === noteId) editingMarginNoteId = '';
                  await loadAdminOverview({ preserveForms: true });
                  renderDevMarginNotes(pid);
                  U.showToast('Catatan lapangan dihapus.');
                } else {
                  U.showToast((res && res.error) ? res.error : 'Gagal menghapus catatan.');
                }
              } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
            });
          }
        });
        return;
      }

      const dupInvBtn = e.target.closest('[data-dup-inv-item]');
      if (dupInvBtn) {
        const dupIdx = parseInt(dupInvBtn.getAttribute('data-dup-inv-item'), 10);
        const srcItem = Api.HubState.invBuilderItems[dupIdx];
        if (srcItem) {
          Api.HubState.invBuilderItems.splice(dupIdx + 1, 0, Object.assign({}, srcItem));
          renderInvoiceBuilderItems();
        }
        return;
      }

      const rmInvBtn = e.target.closest('[data-rm-inv-item]');
      if (rmInvBtn) {
        Api.HubState.invBuilderItems.splice(parseInt(rmInvBtn.getAttribute('data-rm-inv-item'), 10), 1);
        renderInvoiceBuilderItems();
        return;
      }

      const editInvBtn = e.target.closest('[data-inv-edit]');
      if (editInvBtn) {
        const editInv = editInvBtn.getAttribute('data-inv-edit');
        const inv = ((Api.HubState.adminOverview && Api.HubState.adminOverview.invoices) || []).find(x => x.invoice_no === editInv);
        if (!inv) return;
        const agreeSel = document.getElementById('inv-agree-project');
        if (agreeSel) agreeSel.value = inv.project_id;
        renderInvoiceCatalogChips();
        isDevInvoiceBuilderOpen = true;
        renderDevPriceAgreementPanel(inv.project_id, { preserveInputs: false });
        openDevInvoiceBuilder(true);
        document.getElementById('inv-builder-heading').textContent = 'Ubah Invoice ' + inv.invoice_no;
        const noInput = document.getElementById('inv-b-no');
        noInput.value = inv.invoice_no;
        noInput.readOnly = true;
        document.getElementById('inv-b-project').value = inv.project_id;
        document.getElementById('inv-b-title').value = inv.title || '';
        document.getElementById('inv-b-status').value = inv.status || 'UNPAID';
        document.getElementById('inv-b-issue').value = U.formatDdMmYyyy(inv.issue_date);
        document.getElementById('inv-b-due').value = U.formatDdMmYyyy(inv.due_date);
        document.getElementById('inv-b-discount').value = inv.discount || 0;
        document.getElementById('inv-b-tax').value = inv.tax_pct || 0;
        document.getElementById('inv-b-notify-client').checked = false;
        const pi = inv.payment_info || {};
        document.getElementById('inv-b-bank').value = pi.bank || '';
        document.getElementById('inv-b-acc').value = pi.account_no || '';
        document.getElementById('inv-b-holder').value = pi.holder_name || '';
        document.getElementById('inv-b-qris').value = pi.qris_url || '';
        document.getElementById('inv-b-pay-note').value = pi.notes || '';
        document.getElementById('inv-b-admin-note').value = inv.admin_note || '';
        const advDet = document.getElementById('inv-builder-advanced-details');
        if (advDet) advDet.open = Boolean((Number(inv.discount) || 0) > 0 || (Number(inv.tax_pct) || 0) > 0);
        Api.HubState.invBuilderItems = (Array.isArray(inv.items) && inv.items.length) ? inv.items.map(x => Object.assign({}, x)) : [{ description: '', qty: 1, unit_price: 0 }];
        renderInvoiceBuilderItems();
        renderInvoiceProjectBalance(inv.project_id);
        document.getElementById('dev-invoice-builder-card').scrollIntoView({ behavior: 'smooth' });
        return;
      }

      const paidInvBtn = e.target.closest('[data-inv-paid]');
      if (paidInvBtn) {
        const paidInv = paidInvBtn.getAttribute('data-inv-paid');
        const inv = ((Api.HubState.adminOverview && Api.HubState.adminOverview.invoices) || []).find(x => x.invoice_no === paidInv);
        if (!inv) return;
        await U.withButtonLock(paidInvBtn, 'Menyimpan...', async () => {
          try {
            const res = await Api.apiCall('adminSaveInvoice', {
              adminToken: Api.getAdminToken(),
              notifyClient: true,
              invoice: Object.assign({}, inv, { status: 'PAID' })
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) { await loadAdminOverview({ preserveForms: true }); U.showToast('Invoice ' + paidInv + ' ditandai Lunas.'); }
            else U.showToast((res && res.error) ? res.error : 'Gagal memperbarui invoice.');
          } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
        });
        return;
      }

      const printInvBtn = e.target.closest('[data-inv-print]');
      if (printInvBtn) { printDevInvoiceSync(printInvBtn.getAttribute('data-inv-print')); return; }
      const receiptInvBtn = e.target.closest('[data-inv-receipt]');
      if (receiptInvBtn) { printDevInvoiceSync(receiptInvBtn.getAttribute('data-inv-receipt'), 'kwitansi'); return; }

      const delInvBtn = e.target.closest('[data-inv-del]');
      if (delInvBtn) {
        const delInv = delInvBtn.getAttribute('data-inv-del');
        U.openConfirmModal({
          title: 'Hapus Invoice ' + delInv,
          desc: 'Invoice yang dihapus tidak dapat dikembalikan. Pastikan nomor ini belum dibayar oleh klien.',
          okLabel: 'Hapus Invoice',
          danger: true,
          onConfirm: async () => {
            await U.withButtonLock(delInvBtn, 'Menghapus...', async () => {
              try {
                const res = await Api.apiCall('adminDeleteInvoice', { adminToken: Api.getAdminToken(), invoiceNo: delInv }, 'POST');
                if (checkAuthExpiredResponse(res)) return;
                if (res && res.ok) { await loadAdminOverview({ preserveForms: true }); U.showToast('Invoice ' + delInv + ' dihapus.'); }
                else U.showToast((res && res.error) ? res.error : 'Gagal menghapus invoice.');
              } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
            });
          }
        });
        return;
      }

      const inspectSubBtn = e.target.closest('[data-inspect-sub]');
      if (inspectSubBtn) {
        const inspectSubId = inspectSubBtn.getAttribute('data-inspect-sub');
        await U.withButtonLock(inspectSubBtn, 'Memuat...', async () => {
          try {
            const res = await Api.apiCall('adminGetSubmissionDetail', { adminToken: Api.getAdminToken(), submissionId: inspectSubId }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (!res || !res.ok || !res.submission) { U.showToast((res && res.error) ? res.error : 'Gagal memuat kiriman.'); return; }
            const sub = res.submission;
            Api.HubState.currentInspectSubId = sub.submission_id;
            Api.HubState.currentInspectProjectId = sub.project_id;
            Api.HubState.currentInspectPageKey = sub.page_key;
            document.getElementById('sub-detail-meta').textContent = sub.submission_id + ' | ' + sub.project_id + ' | ' + sub.page_key + ' | ' + sub.submitted_at;
            document.getElementById('rev-modal-status').value = sub.review_status && sub.review_status !== 'DRAFT' ? sub.review_status : 'APPROVED';
            document.getElementById('rev-modal-note').value = sub.review_note || '';
            let pObj = {};
            try { pObj = JSON.parse(sub.payload_json || '{}'); } catch (err2) { }
            const sigDataUrl = U.sanitizeHttpUrl(pObj.signatureDataUrl || '', true);
            const sigDriveId = sub.signature_drive_file_id || pObj.signatureDriveFileId || '';
            const sigDriveUrl = sigDriveId ? buildPrivateDriveUrl(sigDriveId) : '';
            delete pObj.signatureDataUrl;

            let sigHtml = '';
            if (sigDataUrl && sigDataUrl.startsWith('data:image/')) {
              sigHtml = '<div class="card-subtle"><strong>Tanda Tangan Digital</strong><div style="margin-top:8px;background:#FFF;border:1px solid var(--line);padding:8px;"><img src="' + U.escapeHtml(sigDataUrl) + '" alt="Tanda tangan" style="max-height:130px;max-width:100%;"></div></div>';
            } else if (sigDriveUrl) {
              sigHtml = '<div class="card-subtle"><strong>Tanda Tangan Digital</strong><div class="actions-row" style="margin-top:8px;"><span class="badge badge-ok">Tersimpan di Drive Privat</span><a href="' + U.escapeHtml(sigDriveUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Buka Tanda Tangan di Drive</a></div></div>';
            } else if (pObj.signatureStoredInDrive) {
              sigHtml = '<div class="card-subtle"><strong>Tanda Tangan Digital</strong><div class="hint" style="margin-top:6px;">Tersimpan di Drive' + (pObj.signatureUpdatedAt ? ' pada ' + U.escapeHtml(pObj.signatureUpdatedAt) : '') + '.</div></div>';
            }

            const subOv = Api.HubState.adminOverview || {};
            const subProj = (subOv.projects || []).find(p => p.project_id === sub.project_id);
            let subBrandWarnHtml = '';
            if (subProj && subProj.brand_mismatch && subProj.submitted_brand_name && (sub.page_key === 'data' || sub.page_key === 'proposal')) {
              subBrandWarnHtml = '<div class="brand-mismatch-banner" style="margin-top:8px;">' +
                '<div class="brand-mismatch-head"><span class="badge badge-warn">' + U.escapeHtml(isEn() ? 'DIFFERENT BRAND' : 'NAMA BERBEDA') + '</span><strong>' + U.escapeHtml(t('dev.brand_mismatch_title', 'Klarifikasi Nama Klien vs Brand')) + '</strong></div>' +
                '<div class="brand-mismatch-body">' +
                  U.escapeHtml(isEn()
                    ? ('Spreadsheet project client_name is "' + (subProj.client_name || subProj.project_id) + '", while this submission uses "' + subProj.submitted_brand_name + '".')
                    : ('Spreadsheet proyek mencatat client_name "' + (subProj.client_name || subProj.project_id) + '", sedangkan kiriman ini menulis "' + subProj.submitted_brand_name + '".')) +
                '</div>' +
                '<div class="brand-mismatch-actions"><button type="button" class="btn btn-sm btn-dark" data-goto-brand-clarify="' + U.escapeHtml(subProj.project_id) + '">' + U.escapeHtml(isEn() ? 'Clarify in Tab 2 Project' : 'Klarifikasi di Tab 2 Proyek') + '</button></div>' +
              '</div>';
            }
            const summaryGridHtml = renderReadablePayloadSummary(pObj);
            document.getElementById('sub-detail-body').innerHTML =
              '<div class="card-subtle"><strong>' + U.escapeHtml(isEn() ? 'Client:' : 'Klien:') + '</strong> ' + U.escapeHtml(sub.client_name) + ' (' + U.escapeHtml(sub.client_email || '-') + ')<div style="white-space:pre-wrap; margin-top:6px;">' + U.escapeHtml(sub.summary_text) + '</div></div>' +
              subBrandWarnHtml +
              summaryGridHtml +
              sigHtml +
              '<details class="details-inline"><summary>' + U.escapeHtml(isEn() ? 'View Raw Form Payload (JSON)' : 'Lihat Rincian Data Lengkap (JSON)') + '</summary><div class="field" style="margin-top:8px;"><label for="sub-json-view">Data Isian</label><textarea id="sub-json-view" readonly style="min-height:160px;font-family:monospace;font-size:12px;">' + U.escapeHtml(JSON.stringify(pObj, null, 2)) + '</textarea></div></details>';
            editingDevAssetId = '';
            renderSubmissionAssetsSection(res.assets);
            U.openModalAccessible('submission-detail-modal', 'rev-modal-status');
          } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
        });
        return;
      }

      const delSubBtn = e.target.closest('[data-del-sub]');
      if (delSubBtn) {
        performDeleteSubmission(delSubBtn.getAttribute('data-del-sub'), delSubBtn, false);
        return;
      }
    });

    const leadModalEl = document.getElementById('lead-detail-modal');
    if (leadModalEl) {
      leadModalEl.addEventListener('click', async (e) => {
        if (e.target.closest('#btn-lead-toggle-edit')) {
          isEditingLeadDetail = !isEditingLeadDetail;
          renderLeadDetailBody(Api.HubState.currentInspectLeadObj);
          const nm = document.getElementById('edit-lead-name');
          if (isEditingLeadDetail && nm) nm.focus();
          return;
        }
        if (e.target.closest('#btn-cancel-edit-lead')) {
          isEditingLeadDetail = false;
          renderLeadDetailBody(Api.HubState.currentInspectLeadObj);
          return;
        }
        if (e.target.closest('#btn-lead-detail-delete')) {
          performDeleteLead(Api.HubState.currentInspectLeadId, e.target.closest('#btn-lead-detail-delete'), true);
          return;
        }
        const saveLeadBtn = e.target.closest('#btn-save-edit-lead');
        if (saveLeadBtn) {
          const lead = Api.HubState.currentInspectLeadObj;
          if (!lead) return;
          const nameEl = document.getElementById('edit-lead-name');
          const briefEl = document.getElementById('edit-lead-brief');
          const clientName = nameEl ? nameEl.value.trim() : '';
          const briefSummary = briefEl ? briefEl.value.trim() : '';
          if (!clientName) {
            if (nameEl) { U.setFieldError(nameEl, isEn() ? 'Client name is required.' : 'Nama klien wajib diisi.'); nameEl.focus(); }
            return;
          }
          if (!briefSummary) {
            if (briefEl) { U.setFieldError(briefEl, isEn() ? 'Brief summary is required.' : 'Ringkasan kebutuhan wajib diisi.'); briefEl.focus(); }
            return;
          }
          await U.withButtonLock(saveLeadBtn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
            try {
              const res = await Api.apiCall('adminUpdateLead', {
                adminToken: Api.getAdminToken(),
                requestId: lead.request_id,
                lead: {
                  client_name: clientName,
                  company_name: document.getElementById('edit-lead-company').value.trim(),
                  client_wa: document.getElementById('edit-lead-wa').value.trim(),
                  client_email: document.getElementById('edit-lead-email').value.trim(),
                  blueprint_id: document.getElementById('edit-lead-bp').value,
                  project_type: document.getElementById('edit-lead-type').value.trim(),
                  target_deadline: U.toDateInputIso(document.getElementById('edit-lead-deadline').value),
                  existing_domain: document.getElementById('edit-lead-domain').value.trim(),
                  brief_summary: briefSummary,
                  goals: document.getElementById('edit-lead-goals').value.trim(),
                  reference_urls: document.getElementById('edit-lead-refs').value.trim()
                }
              }, 'POST');
              if (checkAuthExpiredResponse(res)) return;
              if (res && res.ok) {
                isEditingLeadDetail = false;
                await loadAdminOverview({ preserveForms: true });
                const refreshed = ((Api.HubState.adminOverview && Api.HubState.adminOverview.leads) || []).find(l => l.request_id === lead.request_id) || res.lead || lead;
                Api.HubState.currentInspectLeadObj = refreshed;
                renderLeadDetailBody(refreshed);
                U.showToast(isEn() ? 'Request details updated.' : 'Detail permintaan diperbarui.');
              } else {
                U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to update request.' : 'Gagal memperbarui permintaan.'));
              }
            } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
          });
        }
      });
    }

    const subModalEl = document.getElementById('submission-detail-modal');
    if (subModalEl) {
      subModalEl.addEventListener('click', async (e) => {
        const clarifyJumpBtn = e.target.closest('[data-goto-brand-clarify]');
        if (clarifyJumpBtn) {
          const targetPid = clarifyJumpBtn.getAttribute('data-goto-brand-clarify') || '';
          U.closeModalAccessible('submission-detail-modal');
          if (targetPid) {
            syncProjectDropdowns(targetPid);
            populateAdminProjectForm(targetPid);
          }
          switchDevTab('dev-projects');
          const bEl = document.getElementById('adm-brand-mismatch-banner');
          if (bEl && !bEl.classList.contains('hidden')) {
            setTimeout(() => bEl.scrollIntoView({ behavior: 'smooth', block: 'center' }), 40);
          }
          return;
        }
        const delSubModalBtn = e.target.closest('#btn-delete-sub-modal');
        if (delSubModalBtn) {
          performDeleteSubmission(Api.HubState.currentInspectSubId, delSubModalBtn, true);
          return;
        }
        const editAstBtn = e.target.closest('[data-dev-edit-asset]');
        if (editAstBtn) {
          editingDevAssetId = editAstBtn.getAttribute('data-dev-edit-asset') || '';
          renderSubmissionAssetsSection(currentInspectAssets);
          const inp = document.getElementById('dev-ast-name-' + editingDevAssetId);
          if (inp) inp.focus();
          return;
        }
        const cancelAstBtn = e.target.closest('[data-dev-cancel-asset]');
        if (cancelAstBtn) {
          editingDevAssetId = '';
          renderSubmissionAssetsSection(currentInspectAssets);
          return;
        }
        const saveAstBtn = e.target.closest('[data-dev-save-asset]');
        if (saveAstBtn) {
          const assetId = saveAstBtn.getAttribute('data-dev-save-asset') || '';
          const catEl = document.getElementById('dev-ast-cat-' + assetId);
          const nameEl = document.getElementById('dev-ast-name-' + assetId);
          const nextName = nameEl ? nameEl.value.trim() : '';
          if (!nextName) {
            if (nameEl) { U.setFieldError(nameEl, isEn() ? 'File name is required.' : 'Nama berkas wajib diisi.'); nameEl.focus(); }
            return;
          }
          await U.withButtonLock(saveAstBtn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
            try {
              const res = await Api.apiCall('updateClientAsset', {
                adminToken: Api.getAdminToken(),
                projectId: Api.HubState.currentInspectProjectId,
                assetId,
                category: catEl ? catEl.value : '',
                fileName: nextName
              }, 'POST');
              if (checkAuthExpiredResponse(res)) return;
              if (res && res.ok) {
                if (res.asset) {
                  currentInspectAssets = currentInspectAssets.map(a => a.asset_id === assetId ? Object.assign({}, a, res.asset) : a);
                }
                editingDevAssetId = '';
                renderSubmissionAssetsSection(currentInspectAssets);
                await loadAdminOverview({ preserveForms: true });
                U.showToast(isEn() ? 'Project asset updated.' : 'Aset proyek berhasil diperbarui.');
              } else {
                U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to update asset.' : 'Gagal memperbarui aset.'));
              }
            } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
          });
          return;
        }
        const delAstBtn = e.target.closest('[data-dev-del-asset]');
        if (delAstBtn) {
          const assetId = delAstBtn.getAttribute('data-dev-del-asset') || '';
          const target = currentInspectAssets.find(a => a.asset_id === assetId);
          U.openConfirmModal({
            title: isEn() ? 'Delete Project Asset' : 'Hapus Aset Proyek',
            desc: (isEn() ? 'Delete "' : 'Hapus berkas "') + ((target && target.file_name) || assetId) + (isEn() ? '" from this project and Google Drive?' : '" dari proyek ini dan Google Drive?'),
            okLabel: t('common.remove', 'Hapus'),
            danger: true,
            onConfirm: async () => {
              await U.withButtonLock(delAstBtn, isEn() ? 'Deleting...' : 'Menghapus...', async () => {
                try {
                  const res = await Api.apiCall('deleteClientAsset', {
                    adminToken: Api.getAdminToken(),
                    projectId: Api.HubState.currentInspectProjectId,
                    assetId
                  }, 'POST');
                  if (checkAuthExpiredResponse(res)) return;
                  if (res && res.ok) {
                    currentInspectAssets = currentInspectAssets.filter(a => a.asset_id !== assetId);
                    if (editingDevAssetId === assetId) editingDevAssetId = '';
                    renderSubmissionAssetsSection(currentInspectAssets);
                    await loadAdminOverview({ preserveForms: true });
                    U.showToast(isEn() ? 'Project asset deleted.' : 'Aset proyek dihapus.');
                  } else {
                    U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete asset.' : 'Gagal menghapus aset.'));
                  }
                } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
              });
            }
          });
        }
      });
    }

    const cancelEditInviteBtn = document.getElementById('btn-cancel-edit-invite');
    if (cancelEditInviteBtn) {
      cancelEditInviteBtn.addEventListener('click', () => setInviteEditMode(null));
    }

    document.getElementById('btn-copy-public-req-url').addEventListener('click', () => {
      U.copyText(document.getElementById('adm-public-request-url').value, 'Link Permintaan Proyek Umum');
    });
    document.getElementById('lead-filter-status').addEventListener('change', renderLeadsAndInvitesTables);

    document.getElementById('btn-create-invite').addEventListener('click', async function () {
      const invitePayload = {
        prospect_name: document.getElementById('inv-create-name').value.trim(),
        prospect_email: document.getElementById('inv-create-email').value.trim(),
        prospect_wa: document.getElementById('inv-create-wa').value.trim(),
        preset_blueprint_id: document.getElementById('inv-create-bp').value,
        custom_note: document.getElementById('inv-create-note').value.trim()
      };
      if (editingInviteCode) {
        const targetCode = editingInviteCode;
        let didUpdateInvite = false;
        await U.withButtonLock(this, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
          try {
            const res = await Api.apiCall('adminUpdateInvite', {
              adminToken: Api.getAdminToken(),
              inviteCode: targetCode,
              invite: invitePayload
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) {
              didUpdateInvite = true;
              await loadAdminOverview({ preserveForms: true });
              U.showToast((isEn() ? 'Invite ' : 'Undangan ') + targetCode + (isEn() ? ' updated.' : ' diperbarui.'));
            } else {
              U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to update invite.' : 'Gagal memperbarui undangan.'));
            }
          } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
        });
        if (didUpdateInvite) setInviteEditMode(null);
        return;
      }
      await U.withButtonLock(this, 'Membuat...', async () => {
        try {
          const res = await Api.apiCall('adminCreateInvite', {
            adminToken: Api.getAdminToken(),
            invite: invitePayload
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            ['inv-create-name', 'inv-create-email', 'inv-create-wa', 'inv-create-note'].forEach(id => { document.getElementById(id).value = ''; });
            await loadAdminOverview({ preserveForms: true });
            const tok = res.invite_token || res.invite_code;
            const pinText = res.invite_pin ? (' (PIN: ' + res.invite_pin + ')') : '';
            U.copyText(buildUrl({ invite: tok, pin: res.invite_pin || '' }), 'Link Undangan ' + res.invite_code + pinText);
          } else {
            U.showToast((res && res.error) ? res.error : 'Gagal membuat link undangan.');
          }
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    document.getElementById('btn-update-lead-status').addEventListener('click', async function () {
      await U.withButtonLock(this, 'Menyimpan...', async () => {
        try {
          const res = await Api.apiCall('adminUpdateLeadStatus', {
            adminToken: Api.getAdminToken(),
            requestId: Api.HubState.currentInspectLeadId,
            status: document.getElementById('lead-status-select').value
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            U.closeModalAccessible('lead-detail-modal');
            await loadAdminOverview({ preserveForms: true });
            U.showToast('Status permintaan diperbarui.');
          } else U.showToast((res && res.error) ? res.error : 'Gagal memperbarui status.');
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    const saveLeadTplBtn = document.getElementById('btn-lead-save-as-template');
    if (saveLeadTplBtn) {
      saveLeadTplBtn.addEventListener('click', () => {
        const lead = Api.HubState.currentInspectLeadObj;
        if (!lead) return;
        const p = lead.payload || {};
        const customBp = C.DEFAULT_BLUEPRINTS.find(b => b.blueprint_id === 'CUSTOM_BLANK') || C.DEFAULT_BLUEPRINTS[0];
        const customScope = (customBp && customBp.scope) || {};
        const customChk = (customBp && customBp.checklists) || {};
        const inScope = [];
        if (lead.brief_summary) inScope.push(lead.brief_summary);
        if (p.goals) inScope.push('Tujuan: ' + p.goals);
        if (!inScope.length && Array.isArray(customScope.in_scope)) inScope.push.apply(inScope, customScope.in_scope);
        U.closeModalAccessible('lead-detail-modal');
        populateBlueprintEditorFromDraft({
          blueprint_id: sanitizeTemplateIdFromName(lead.project_type || lead.company_name || 'LAYANAN', 'CUSTOM'),
          name: lead.project_type || 'Layanan Kustom Baru',
          category: 'Kustom',
          default_price: 'Ditentukan Setelah Discovery Brief',
          default_dp_percent: 'DP 50% / Pelunasan 50%',
          default_timeline: 'Menyesuaikan Hasil Discovery Brief',
          in_scope: inScope,
          out_scope: customScope.out_scope || [],
          deliverables: (customScope.deliverables || []).map(d => (d.code ? d.code + ' | ' : '') + d.name),
          uat: (customChk.uat_cases || []).map(c => (c.id ? c.id + ' | ' : '') + c.label),
          golive: customChk.golive || [],
          bast: customChk.bast || [],
          data_blocks: customBp.data_blocks || [],
          custom_journey: (p && p.custom_journey) || C.defaultCustomJourney()
        });
        switchDevTab('dev-blueprints');
        const bpNameInput = document.getElementById('bp-name');
        if (bpNameInput) bpNameInput.focus();
        U.showToast('Detail permintaan disalin ke Editor Template (Tab 6). Periksa lalu klik Simpan Template.');
      });
    }

    const convSaveTplChk = document.getElementById('conv-save-as-template');
    if (convSaveTplChk) {
      convSaveTplChk.addEventListener('change', () => {
        const wrap = document.getElementById('conv-new-bp-wrap');
        if (wrap) wrap.classList.toggle('hidden', !convSaveTplChk.checked);
      });
    }

    document.getElementById('conv-lead-bp').addEventListener('change', (e) => {
      const bp = ((Api.HubState.adminOverview && Api.HubState.adminOverview.blueprints) || []).find(b => b.blueprint_id === e.target.value);
      const priceInput = document.getElementById('conv-lead-price');
      const journeyTotal = bp && C.blueprintJourney(bp) ? C.pricingLinesTotal(C.blueprintJourney(bp).pricing_lines) : 0;
      const nextPrice = journeyTotal > 0 ? U.formatIdr(journeyTotal)
        : ((bp && bp.default_price) || 'Ditentukan Setelah Discovery Brief');
      const curVal = priceInput.value.trim();
      if (!curVal || curVal === priceInput.dataset.lastAutoPrice) {
        priceInput.value = nextPrice;
      }
      priceInput.dataset.lastAutoPrice = nextPrice;
    });

    document.getElementById('btn-confirm-convert-lead').addEventListener('click', async function () {
      await U.withButtonLock(this, 'Mengonversi...', async () => {
        try {
          let targetBpId = document.getElementById('conv-lead-bp').value;
          const saveTplChk = document.getElementById('conv-save-as-template');
          if (saveTplChk && saveTplChk.checked) {
            const newBpName = (document.getElementById('conv-new-bp-name').value || '').trim();
            const rawBpId = (document.getElementById('conv-new-bp-id').value || '').trim();
            const newBpId = sanitizeTemplateIdFromName(rawBpId || newBpName || 'KUSTOM', '');
            if (!newBpName) {
              U.showToast('Isi nama template baru terlebih dahulu.');
              return;
            }
            const leadObj = ((Api.HubState.adminOverview && Api.HubState.adminOverview.leads) || []).find(l => l.request_id === Api.HubState.convertingLeadId) || {};
            const baseBp = ((Api.HubState.adminOverview && Api.HubState.adminOverview.blueprints) || []).find(b => b.blueprint_id === targetBpId) || C.DEFAULT_BLUEPRINTS[0];
            const tplScope = JSON.parse(JSON.stringify(baseBp.scope || {}));
            if (!tplScope.custom_journey) {
              tplScope.custom_journey = (leadObj.payload && leadObj.payload.custom_journey) || C.defaultCustomJourney();
            }
            if (leadObj.brief_summary) {
              tplScope.in_scope = [leadObj.brief_summary].concat(Array.isArray(tplScope.in_scope) ? tplScope.in_scope : []);
            }
            const tplRes = await Api.apiCall('adminSaveBlueprint', {
              adminToken: Api.getAdminToken(),
              blueprint: {
                blueprint_id: newBpId,
                name: newBpName,
                category: 'Kustom',
                default_price: 'Ditentukan Setelah Discovery Brief',
                default_dp_percent: baseBp.default_dp_percent || 'DP 50% / Pelunasan 50%',
                default_timeline: baseBp.default_timeline || 'Menyesuaikan Hasil Discovery Brief',
                scope: tplScope,
                data_blocks: baseBp.data_blocks || ['brand_identity', 'domain_hosting', 'sitemap_pages', 'visual_assets'],
                checklists: JSON.parse(JSON.stringify(baseBp.checklists || {}))
              }
            }, 'POST');
            if (checkAuthExpiredResponse(tplRes)) return;
            if (!tplRes || !tplRes.ok) {
              U.showToast((tplRes && tplRes.error) ? tplRes.error : 'Gagal menyimpan template baru.');
              return;
            }
            targetBpId = tplRes.blueprint_id || newBpId;
          }

          const res = await Api.apiCall('adminConvertLeadToProject', {
            adminToken: Api.getAdminToken(),
            requestId: Api.HubState.convertingLeadId,
            options: {
              project_id: document.getElementById('conv-lead-custom-pid').value.trim().toUpperCase(),
              blueprint_id: targetBpId,
              package_price: document.getElementById('conv-lead-price').value.trim(),
              active_pages: C.activePagesForBlueprint(targetBpId,
                ((Api.HubState.adminOverview && Api.HubState.adminOverview.blueprints) || []).find(b => b.blueprint_id === targetBpId)),
              project_language: U.normalizeProjectLanguage((document.getElementById('conv-lead-language') || {}).value)
            }
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            if (res.generated_client_pin) setSessionPin(res.project_id, res.generated_client_pin);
            devExplicitProjectId = res.project_id;
            U.closeModalAccessible('convert-lead-modal');
            await loadAdminOverview();
            syncProjectDropdowns(res.project_id);
            populateAdminProjectForm(res.project_id);
            populateDevMilestonesForm(res.project_id);
            renderDevInvoicesTable();
            renderDevSubmissionsTable();
            switchDevTab('dev-projects');
            showGeneratedClientPin(res.generated_client_pin || '', res.project_id);
            if (res.drive_warning) {
              U.showToast('Proyek dibuat, namun ada catatan Drive: ' + res.drive_warning);
            } else {
              U.showToast('Lead berhasil dikonversi menjadi Proyek ' + res.project_id + '.');
            }
          } else U.showToast((res && res.error) ? res.error : 'Gagal mengonversi lead.');
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    document.getElementById('adm-project-select').addEventListener('change', (e) => {
      const pid = e.target.value;
      devExplicitProjectId = pid || '';
      syncProjectDropdowns(pid);
      populateAdminProjectForm(pid);
      populateDevMilestonesForm(pid);
      renderDevInvoicesTable();
      renderDevSubmissionsTable();
    });

    const projFilterSel = document.getElementById('adm-proj-filter');
    if (projFilterSel) {
      projFilterSel.addEventListener('change', () => {
        const nextPid = refreshAdminProjectSelect('');
        populateAdminProjectForm(nextPid);
        populateDevMilestonesForm(nextPid);
        renderDevInvoicesTable();
        renderDevSubmissionsTable();
      });
    }

    const toggleArchBtn = document.getElementById('btn-toggle-archive-project');
    if (toggleArchBtn) {
      toggleArchBtn.addEventListener('click', async function () {
        const pid = document.getElementById('adm-project-select').value;
        if (!pid) { U.showToast('Pilih proyek terlebih dahulu.'); return; }
        const ov = Api.HubState.adminOverview || {};
        const proj = (ov.projects || []).find(p => p.project_id === pid);
        if (!proj) return;
        const nextArch = !proj.is_archived;
        U.openConfirmModal({
          title: (nextArch ? 'Arsipkan Proyek ' : 'Pulihkan Proyek ') + pid,
          desc: nextArch
            ? 'Proyek selesai yang diarsipkan menjadi mode hanya-baca di portal klien (catatan riwayat & unduhan ringkasan tetap aktif).'
            : 'Proyek akan dipulihkan kembali ke daftar proyek aktif dan formulir klien dapat diisi kembali.',
          okLabel: nextArch ? 'Ya, Arsipkan' : 'Ya, Pulihkan',
          danger: false,
          onConfirm: async () => {
            await U.withButtonLock(toggleArchBtn, 'Menyimpan...', async () => {
              try {
                const res = await Api.apiCall('adminSetProjectArchived', {
                  adminToken: Api.getAdminToken(),
                  projectId: pid,
                  archived: nextArch
                }, 'POST');
                if (checkAuthExpiredResponse(res)) return;
                if (res && res.ok) {
                  await loadAdminOverview({ preserveForms: true });
                  refreshAdminProjectSelect(pid);
                  populateAdminProjectForm(document.getElementById('adm-project-select').value);
                  U.showToast(nextArch ? ('Proyek ' + pid + ' diarsipkan.') : ('Proyek ' + pid + ' dipulihkan ke daftar aktif.'));
                } else {
                  U.showToast((res && res.error) ? res.error : 'Gagal mengubah status arsip.');
                }
              } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
            });
          }
        });
      });
    }

    const deleteProjBtn = document.getElementById('btn-delete-project');
    if (deleteProjBtn) {
      deleteProjBtn.addEventListener('click', () => {
        const pid = document.getElementById('adm-project-select').value;
        if (!pid) { U.showToast(isEn() ? 'Select a project first.' : 'Pilih proyek terlebih dahulu.'); return; }
        U.openConfirmModal({
          title: (isEn() ? 'Delete Project ' : 'Hapus Proyek ') + pid,
          desc: isEn()
            ? 'This permanently removes the project along with its submissions, invoices, and asset records from the database.'
            : 'Tindakan ini menghapus proyek beserta catatan kiriman, invoice, dan daftar asetnya secara permanen.',
          okLabel: isEn() ? 'Delete Permanently' : 'Ya, Hapus Proyek',
          danger: true,
          onConfirm: async () => {
            await U.withButtonLock(deleteProjBtn, isEn() ? 'Deleting...' : 'Menghapus...', async () => {
              try {
                const res = await Api.apiCall('adminDeleteProject', {
                  adminToken: Api.getAdminToken(),
                  projectId: pid
                }, 'POST');
                if (checkAuthExpiredResponse(res)) return;
                if (res && res.ok) {
                  clearSessionPin(pid);
                  clearSessionMagicLink(pid);
                  if (devExplicitProjectId === pid) devExplicitProjectId = '';
                  await loadAdminOverview();
                  const nextPid = refreshAdminProjectSelect('');
                  populateAdminProjectForm(nextPid);
                  populateDevMilestonesForm(nextPid);
                  renderDevInvoicesTable();
                  renderDevSubmissionsTable();
                  renderInvoiceProjectBalance(document.getElementById('inv-b-project').value || nextPid);
                  U.showToast((isEn() ? 'Project ' : 'Proyek ') + pid + (isEn() ? ' deleted.' : ' berhasil dihapus.'));
                } else {
                  U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to delete project.' : 'Gagal menghapus proyek.'));
                }
              } catch (err) { U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message); }
            });
          }
        });
      });
    }

    const addProjNoteBtn = document.getElementById('btn-add-project-note');
    if (addProjNoteBtn) {
      addProjNoteBtn.addEventListener('click', async function () {
        const pid = document.getElementById('adm-project-select').value;
        if (!pid) { U.showToast('Pilih proyek terlebih dahulu.'); return; }
        const tagEl = document.getElementById('adm-note-tag');
        const textEl = document.getElementById('adm-note-text');
        const textVal = textEl ? textEl.value.trim() : '';
        if (!textVal) {
          if (textEl) {
            U.setFieldError(textEl, 'Isi catatan lapangan wajib diisi.');
            textEl.focus();
          }
          return;
        }
        await U.withButtonLock(addProjNoteBtn, 'Menyimpan...', async () => {
          try {
            const res = await Api.apiCall('adminAddProjectNote', {
              adminToken: Api.getAdminToken(),
              projectId: pid,
              tag: tagEl ? tagEl.value : 'KEPUTUSAN',
              text: textVal,
              author: 'Studio'
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) {
              if (textEl) textEl.value = '';
              await loadAdminOverview({ preserveForms: true });
              renderDevMarginNotes(pid);
              U.showToast('Catatan lapangan ditambahkan.');
            } else {
              U.showToast((res && res.error) ? res.error : 'Gagal menyimpan catatan.');
            }
          } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
        });
      });
    }

    const exportBundleBtn = document.getElementById('btn-export-project-bundle');
    if (exportBundleBtn) {
      exportBundleBtn.addEventListener('click', () => {
        const pid = document.getElementById('adm-project-select').value;
        const ov = Api.HubState.adminOverview || {};
        const proj = (ov.projects || []).find(p => p.project_id === pid);
        if (!proj) { U.showToast(isEn() ? 'Select a project first.' : 'Pilih proyek terlebih dahulu.'); return; }
        const com = proj.commercial || {};
        const s = ov.settings || {};
        const agencyName = s.AGENCY_NAME || C.DEFAULT_AGENCY_NAME;
        const ms = proj.milestones || {};
        const phases = Array.isArray(ms.phases) ? ms.phases : [];
        const notes = Array.isArray(proj.margin_notes) ? proj.margin_notes : ((proj.project_config && proj.project_config.margin_notes) || []);
        const invs = (ov.invoices || []).filter(i => i.project_id === pid);
        const subs = (ov.submissions || []).filter(sb => sb.project_id === pid);
        const assets = (ov.assets || []).filter(a => a.project_id === pid);
        const lastUpdated = U.computeLatestProgressDate([
          proj.updated_at,
          proj.archived_at,
          ...phases.map(p => p.target_date),
          ...notes.map(n => n.created_at),
          ...subs.map(sb => sb.submitted_at),
          ...invs.map(i => i.updated_at)
        ]);
        const lblPhase = isEn() ? 'Phase' : 'Tahap';
        const lblTitle = isEn() ? 'Title' : 'Judul';
        const lblDue = isEn() ? 'Due' : 'Jatuh Tempo';
        const lblItems = isEn() ? 'Items' : 'Rincian Item';
        const lblNotes = isEn() ? 'Notes' : 'Keterangan';
        const lblPage = isEn() ? 'Page' : 'Halaman';
        const lblUpdated = isEn() ? 'Updated' : 'Waktu';
        const lblSummary = isEn() ? 'Summary' : 'Ringkasan';
        const expClientWa = getResolvedProjectClientWa(proj, ov);
        const bodyHtml =
          '<div class="summary-box">' +
            '<div><strong>' + U.escapeHtml(proj.client_name || '-') + '</strong> (' + U.escapeHtml(proj.project_id) + ')' + (hasDistinctProjectBrand(proj) ? (' | ' + U.escapeHtml(isEn() ? 'Website Brand:' : 'Brand Website:') + ' <strong>' + U.escapeHtml(getProjectEffectiveBrand(proj)) + '</strong>') : '') + ' | ' + U.escapeHtml(proj.client_email || '-') + (expClientWa ? (' | WA: ' + U.escapeHtml(expClientWa)) : '') + '</div>' +
            '<div>Template: <code>' + U.escapeHtml(proj.blueprint_id || '-') + '</code> | SOW: ' + U.escapeHtml(com.sow_number || '-') + ' | ' + U.escapeHtml(isEn() ? 'Price:' : 'Harga:') + ' ' + U.escapeHtml(U.formatPriceDisplay(com.package_price)) + ' | ' + U.escapeHtml(isEn() ? 'Payment schedule:' : 'Termin:') + ' ' + U.escapeHtml(tl(com.dp_percent || '-')) + '</div>' +
            (proj.is_archived ? '<div style="margin-top:6px;"><span class="badge">' + U.escapeHtml(isEn() ? 'ARCHIVED' : 'ARSIP SELESAI') + ' (' + U.escapeHtml(proj.archived_at || '-') + ')</span></div>' : '') +
          '</div>' +
          '<div class="summary-box"><h3>1. ' + U.escapeHtml(isEn() ? 'Milestones & Progress' : 'Tahapan & Progres') + ' (' + phases.length + ')</h3>' +
            '<div class="summary-table-wrap"><table class="summary-table"><colgroup><col style="width:16%"><col style="width:36%"><col style="width:16%"><col style="width:14%"><col style="width:18%"></colgroup><thead><tr><th>' + U.escapeHtml(lblPhase) + '</th><th>' + U.escapeHtml(lblTitle) + '</th><th>Target</th><th>Termin</th><th>Status</th></tr></thead><tbody>' +
            phases.map(ph => '<tr><td data-label="' + U.escapeHtml(lblPhase) + '">' + U.escapeHtml(ph.phase || '-') + '</td><td data-label="' + U.escapeHtml(lblTitle) + '">' + U.escapeHtml(ph.title || '-') + '</td><td data-label="Target">' + U.escapeHtml(U.formatDateDisplay(ph.target_date, '-')) + '</td><td data-label="Termin">' + U.escapeHtml(ph.termin_badge || '-') + '</td><td data-label="Status">' + U.escapeHtml(U.translateStatusLabel(ph.status)) + '</td></tr>').join('') +
            '</tbody></table></div></div>' +
          '<div class="summary-box"><h3>2. ' + U.escapeHtml(isEn() ? 'Field Notes' : 'Catatan Lapangan') + ' (' + notes.length + ')</h3>' +
            (notes.length
              ? '<ul>' + notes.map(n => '<li><strong>[' + U.escapeHtml(n.tag || 'CATATAN') + ']</strong> ' + U.escapeHtml(n.text || '') + ' <small>(' + U.escapeHtml(n.author || 'Studio') + ' | ' + U.escapeHtml(n.created_at || '-') + ')</small></li>').join('') + '</ul>'
              : '<p>' + U.escapeHtml(isEn() ? 'No field notes yet.' : 'Belum ada catatan lapangan.') + '</p>') +
          '</div>' +
          '<div class="summary-box"><h3>3. ' + U.escapeHtml(isEn() ? 'Invoices' : 'Riwayat Tagihan Invoice') + ' (' + invs.length + ')</h3>' +
            (invs.length
              ? '<div class="summary-table-wrap"><table class="summary-table"><colgroup><col style="width:13%"><col style="width:16%"><col style="width:11%"><col style="width:26%"><col style="width:13%"><col style="width:9%"><col style="width:12%"></colgroup><thead><tr><th>No. Invoice</th><th>' + U.escapeHtml(lblTitle) + '</th><th>' + U.escapeHtml(lblDue) + '</th><th>' + U.escapeHtml(lblItems) + '</th><th>Total</th><th>Status</th><th>' + U.escapeHtml(lblNotes) + '</th></tr></thead><tbody>' +
                invs.map(inv => {
                  const itList = Array.isArray(inv.items) ? inv.items.map(it => it.description + ' (' + it.qty + 'x ' + U.formatIdr(it.unit_price) + ')').join('; ') : '';
                  return '<tr><td data-label="No. Invoice">' + U.escapeHtml(inv.invoice_no) + '</td><td data-label="' + U.escapeHtml(lblTitle) + '">' + U.escapeHtml(inv.title) + '</td><td data-label="' + U.escapeHtml(lblDue) + '">' + U.escapeHtml(U.formatDateDisplay(inv.due_date, '-')) + '</td><td data-label="' + U.escapeHtml(lblItems) + '">' + U.escapeHtml(itList || '-') + '</td><td data-label="Total">' + U.escapeHtml(U.formatIdr(inv.grand_total)) + '</td><td data-label="Status">' + U.escapeHtml(U.translateStatusLabel(inv.status)) + '</td><td data-label="' + U.escapeHtml(lblNotes) + '">' + U.escapeHtml(inv.admin_note || '-') + '</td></tr>';
                }).join('') +
                '</tbody></table></div>'
              : '<p>' + U.escapeHtml(isEn() ? 'No invoices yet.' : 'Belum ada tagihan.') + '</p>') +
          '</div>' +
          '<div class="summary-box"><h3>4. ' + U.escapeHtml(isEn() ? 'Client Submissions' : 'Kiriman Dokumen Klien') + ' (' + subs.length + ')</h3>' +
            (subs.length
              ? '<div class="summary-table-wrap"><table class="summary-table"><colgroup><col style="width:17%"><col style="width:11%"><col style="width:15%"><col style="width:17%"><col style="width:40%"></colgroup><thead><tr><th>ID</th><th>' + U.escapeHtml(lblPage) + '</th><th>Status</th><th>' + U.escapeHtml(lblUpdated) + '</th><th>' + U.escapeHtml(lblSummary) + '</th></tr></thead><tbody>' +
                subs.map(sb => '<tr><td data-label="ID">' + U.escapeHtml(sb.submission_id) + '</td><td data-label="' + U.escapeHtml(lblPage) + '">' + U.escapeHtml(sb.page_key) + '</td><td data-label="Status">' + U.escapeHtml(U.translateStatusLabel(sb.review_status || sb.mode || '-')) + '</td><td data-label="' + U.escapeHtml(lblUpdated) + '">' + U.escapeHtml(sb.submitted_at || '-') + '</td><td data-label="' + U.escapeHtml(lblSummary) + '">' + U.escapeHtml(sb.summary_text || '-') + '</td></tr>').join('') +
                '</tbody></table></div>'
              : '<p>' + U.escapeHtml(isEn() ? 'No submissions yet.' : 'Belum ada kiriman dokumen.') + '</p>') +
          '</div>' +
          '<div class="summary-box"><h3>5. ' + U.escapeHtml(isEn() ? 'Drive Assets' : 'Berkas & Aset Drive') + ' (' + assets.length + ')</h3>' +
            (assets.length
              ? '<ul>' + assets.map(a => '<li>[' + U.escapeHtml(U.translateAssetCategory(a.category)) + '] ' + U.escapeHtml(a.file_name || '-') + ' (' + U.escapeHtml(a.uploaded_at || '-') + ')</li>').join('') + '</ul>'
              : '<p>' + U.escapeHtml(isEn() ? 'No assets uploaded yet.' : 'Belum ada berkas terunggah.') + '</p>') +
          '</div>';
        U.openProjectSummaryModal({
          agencyName,
          clientName: proj.client_name || '-',
          projectId: proj.project_id,
          backendVersion: ov.backend_version || C.APP_VERSION,
          syncVersion: Api.HubState.adminSyncVersion || '',
          lastUpdated,
          fileSlug: proj.project_id,
          bodyHtml
        });
      });
    }

    const scopeGridEl = document.getElementById('adm-scope-fields-grid');
    if (scopeGridEl) {
      refreshScopeFieldNumbers();
      scopeGridEl.addEventListener('click', (e) => {
        const moveBtn = e.target.closest('[data-scope-move]');
        if (moveBtn) {
          const card = moveBtn.closest('.scope-field-card');
          if (!card) return;
          const fid = card.getAttribute('data-scope-field-id');
          const delta = Number(moveBtn.getAttribute('data-scope-move'));
          moveScopeFieldCard(fid, delta, false);
          return;
        }
        const appendBtn = e.target.closest('[data-scope-append]');
        if (appendBtn) {
          const taId = appendBtn.getAttribute('data-scope-append');
          const ta = document.getElementById(taId);
          if (!ta) return;
          const cur = ta.value.replace(/\s+$/, '');
          const count = cur ? cur.split(/\r?\n/).length : 0;
          const nextNum = String(count + 1).padStart(2, '0');
          const sample = taId === 'adm-cfg-deliverables'
            ? ('MOD-' + nextNum + ' | ')
            : (taId === 'adm-cfg-uat' ? ('UAT-' + nextNum + ' | ') : '');
          ta.value = cur ? (cur + '\n' + sample) : sample;
          ta.focus();
          if (typeof ta.setSelectionRange === 'function') {
            const len = ta.value.length;
            ta.setSelectionRange(len, len);
          }
        }
      });
      scopeGridEl.addEventListener('dragstart', (e) => {
        const card = e.target.closest('.scope-field-card');
        if (!card || e.target.tagName === 'TEXTAREA') {
          if (e.target && e.target.tagName === 'TEXTAREA') e.preventDefault();
          return;
        }
        draggedScopeFieldId = card.getAttribute('data-scope-field-id') || '';
        card.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', draggedScopeFieldId);
        }
      });
      scopeGridEl.addEventListener('dragover', (e) => {
        const card = e.target.closest('.scope-field-card');
        if (!card || !draggedScopeFieldId) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        const cards = Array.from(scopeGridEl.querySelectorAll('.scope-field-card'));
        const fromIdx = cards.findIndex(c => c.getAttribute('data-scope-field-id') === draggedScopeFieldId);
        const toIdx = cards.indexOf(card);
        cards.forEach(c => c.classList.remove('drag-over-above', 'drag-over-below'));
        if (toIdx !== -1 && toIdx !== fromIdx) {
          card.classList.add(toIdx < fromIdx ? 'drag-over-above' : 'drag-over-below');
        }
      });
      scopeGridEl.addEventListener('dragleave', (e) => {
        const card = e.target.closest('.scope-field-card');
        if (card) card.classList.remove('drag-over-above', 'drag-over-below');
      });
      scopeGridEl.addEventListener('drop', (e) => {
        const card = e.target.closest('.scope-field-card');
        if (!card || !draggedScopeFieldId) return;
        e.preventDefault();
        const cards = Array.from(scopeGridEl.querySelectorAll('.scope-field-card'));
        const toIdx = cards.indexOf(card);
        const fid = draggedScopeFieldId;
        draggedScopeFieldId = '';
        cards.forEach(c => c.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below'));
        if (toIdx !== -1 && fid) moveScopeFieldCard(fid, toIdx, true);
      });
      scopeGridEl.addEventListener('dragend', () => {
        draggedScopeFieldId = '';
        scopeGridEl.querySelectorAll('.scope-field-card').forEach(c => c.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below'));
      });
    }

    const dbWrap = document.getElementById('adm-cfg-data-blocks');
    if (dbWrap) {
      dbWrap.addEventListener('change', (e) => {
        const key = e.target.getAttribute('data-adm-cfg-block');
        if (!key) return;
        const lbl = U.findByAttrValue(document, 'data-adm-db-label', key);
        if (lbl) lbl.textContent = e.target.checked ? 'Aktif' : 'Nonaktif';
        const match = (Api.HubState.devDataBlocks || []).find(x => x.key === key);
        if (match) match.active = Boolean(e.target.checked);
      });
      dbWrap.addEventListener('click', (e) => {
        const moveBtn = e.target.closest('[data-db-move]');
        if (moveBtn) {
          const idx = Number(moveBtn.getAttribute('data-db-idx'));
          const delta = Number(moveBtn.getAttribute('data-db-move'));
          moveDevDataBlock(idx, idx + delta);
          return;
        }
        const editDbBtn = e.target.closest('[data-adm-db-edit]');
        if (editDbBtn) {
          editingDevDataBlockKey = editDbBtn.getAttribute('data-adm-db-edit') || '';
          renderDevDataBlocks();
          const inp = document.getElementById('adm-db-edit-title-' + editingDevDataBlockKey);
          if (inp) inp.focus();
          return;
        }
        const cancelDbBtn = e.target.closest('[data-adm-db-cancel]');
        if (cancelDbBtn) {
          editingDevDataBlockKey = '';
          renderDevDataBlocks();
          return;
        }
        const saveDbBtn = e.target.closest('[data-adm-db-save]');
        if (saveDbBtn) {
          const dbKey = saveDbBtn.getAttribute('data-adm-db-save') || '';
          const tEl = document.getElementById('adm-db-edit-title-' + dbKey);
          const dEl = document.getElementById('adm-db-edit-desc-' + dbKey);
          const nextTitle = tEl ? tEl.value.trim() : '';
          if (!nextTitle) {
            if (tEl) { U.setFieldError(tEl, isEn() ? 'Section title is required.' : 'Judul bagian data wajib diisi.'); tEl.focus(); }
            return;
          }
          const targetBlk = (Api.HubState.devDataBlocks || []).find(x => x.key === dbKey);
          if (targetBlk) {
            targetBlk.title = nextTitle;
            targetBlk.desc = dEl ? dEl.value.trim() : '';
          }
          editingDevDataBlockKey = '';
          renderDevDataBlocks();
          U.showToast(isEn() ? 'Custom section updated. Click Save Project Settings to apply.' : 'Bagian kustom diperbarui. Klik Simpan Pengaturan Proyek untuk menyimpan.');
          return;
        }
        const delBtn = e.target.closest('[data-adm-db-delete]');
        if (delBtn) {
          const delKey = delBtn.getAttribute('data-adm-db-delete');
          if (editingDevDataBlockKey === delKey) editingDevDataBlockKey = '';
          Api.HubState.devDataBlocks = (Api.HubState.devDataBlocks || []).filter(x => x.key !== delKey);
          renderDevDataBlocks();
        }
      });
      dbWrap.addEventListener('dragstart', (e) => {
        const row = e.target.closest('.stage-sortable');
        if (!row) return;
        draggedDataBlockIndex = Number(row.getAttribute('data-db-idx'));
        row.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(draggedDataBlockIndex));
        }
      });
      dbWrap.addEventListener('dragover', (e) => {
        const row = e.target.closest('.stage-sortable');
        if (!row || draggedDataBlockIndex < 0) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        const targetIdx = Number(row.getAttribute('data-db-idx'));
        dbWrap.querySelectorAll('.stage-sortable').forEach(r => r.classList.remove('drag-over-above', 'drag-over-below'));
        if (targetIdx !== draggedDataBlockIndex) {
          row.classList.add(targetIdx < draggedDataBlockIndex ? 'drag-over-above' : 'drag-over-below');
        }
      });
      dbWrap.addEventListener('dragleave', (e) => {
        const row = e.target.closest('.stage-sortable');
        if (row) row.classList.remove('drag-over-above', 'drag-over-below');
      });
      dbWrap.addEventListener('drop', (e) => {
        const row = e.target.closest('.stage-sortable');
        if (!row || draggedDataBlockIndex < 0) return;
        e.preventDefault();
        const targetIdx = Number(row.getAttribute('data-db-idx'));
        const fromIdx = draggedDataBlockIndex;
        draggedDataBlockIndex = -1;
        dbWrap.querySelectorAll('.stage-sortable').forEach(r => r.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below'));
        if (!isNaN(fromIdx) && !isNaN(targetIdx) && fromIdx !== targetIdx) {
          moveDevDataBlock(fromIdx, targetIdx);
        }
      });
      dbWrap.addEventListener('dragend', () => {
        draggedDataBlockIndex = -1;
        dbWrap.querySelectorAll('.stage-sortable').forEach(r => r.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below'));
      });
    }

    const dbPresetEl = document.getElementById('adm-add-db-preset');
    if (dbPresetEl) {
      dbPresetEl.addEventListener('change', () => {
        const preset = CUSTOM_DATA_BLOCK_PRESETS[dbPresetEl.value];
        if (!preset) return;
        const titleEl = document.getElementById('adm-add-db-title');
        const descEl = document.getElementById('adm-add-db-desc');
        if (titleEl) titleEl.value = preset.title;
        if (descEl) descEl.value = preset.desc;
      });
    }
    const addDbBtn = document.getElementById('btn-adm-add-custom-data-block');
    if (addDbBtn) {
      addDbBtn.addEventListener('click', () => {
        const pid = document.getElementById('adm-project-select').value;
        if (!pid) { U.showToast('Pilih atau buat proyek terlebih dahulu.'); return; }
        const titleEl = document.getElementById('adm-add-db-title');
        const descEl = document.getElementById('adm-add-db-desc');
        const actEl = document.getElementById('adm-add-db-active');
        const presetEl = document.getElementById('adm-add-db-preset');
        const title = titleEl ? titleEl.value.trim() : '';
        const desc = descEl ? descEl.value.trim() : '';
        if (!title) {
          U.showToast('Masukkan judul bagian formulir data terlebih dahulu.');
          if (titleEl) titleEl.focus();
          return;
        }
        const items = Array.isArray(Api.HubState.devDataBlocks) ? Api.HubState.devDataBlocks : buildDevDataBlocksFromProject(null);
        const baseSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'bagian';
        let key = 'custom_db_' + baseSlug;
        let suffix = 2;
        while (items.some(x => x.key === key)) {
          key = 'custom_db_' + baseSlug + '_' + suffix;
          suffix++;
        }
        items.push({
          key: key,
          isCustom: true,
          title: title,
          desc: desc,
          active: actEl ? Boolean(actEl.checked) : true
        });
        Api.HubState.devDataBlocks = items;
        if (titleEl) titleEl.value = '';
        if (descEl) descEl.value = '';
        if (presetEl) presetEl.value = '';
        if (actEl) actEl.checked = true;
        renderDevDataBlocks();
        U.showToast('Bagian "' + title + '" ditambahkan ke Formulir Data Klien.');
      });
    }

    const jumpStagesBtn = document.getElementById('btn-jump-to-stages');
    if (jumpStagesBtn) {
      jumpStagesBtn.addEventListener('click', () => {
        switchDevTab('dev-milestones');
      });
    }

    document.getElementById('btn-apply-bp-to-project').addEventListener('click', () => {
      const bpId = document.getElementById('adm-proj-bp').value;
      const bp = ((Api.HubState.adminOverview && Api.HubState.adminOverview.blueprints) || []).find(b => b.blueprint_id === bpId);
      if (!bp) return;
      const scope = bp.scope || {};
      const chk = bp.checklists || {};
      Api.HubState.pendingProjectUatDesign = Array.isArray(chk.uat_design) ? chk.uat_design.map(x => Object.assign({}, x)) : null;
      document.getElementById('adm-cfg-in-scope').value = (scope.in_scope || []).join('\n');
      document.getElementById('adm-cfg-out-scope').value = (scope.out_scope || []).join('\n');
      document.getElementById('adm-cfg-deliverables').value = (scope.deliverables || []).map(d => (d.code ? d.code + ' | ' : '') + d.name).join('\n');
      document.getElementById('adm-cfg-uat').value = (chk.uat_cases || []).map(c => (c.id ? c.id + ' | ' : '') + c.label).join('\n');
      document.getElementById('adm-cfg-golive').value = (chk.golive || []).join('\n');
      document.getElementById('adm-cfg-bast').value = (chk.bast || []).join('\n');
      const blocks = Array.isArray(bp.data_blocks) ? bp.data_blocks : ['brand_identity', 'visual_assets'];
      const curDbItems = Array.isArray(Api.HubState.devDataBlocks) ? Api.HubState.devDataBlocks : buildDevDataBlocksFromProject(null);
      const customKeep = curDbItems.filter(x => x.isCustom);
      const byKey = {};
      curDbItems.forEach(item => { byKey[item.key] = item; });
      const reordered = [];
      const seenBp = {};
      blocks.forEach(k => {
        if (byKey[k] && !seenBp[k]) {
          byKey[k].active = true;
          reordered.push(byKey[k]);
          seenBp[k] = true;
        }
      });
      curDbItems.forEach(item => {
        if (!seenBp[item.key] && !item.isCustom) {
          item.active = false;
          reordered.push(item);
          seenBp[item.key] = true;
        }
      });
      customKeep.forEach(item => reordered.push(item));
      Api.HubState.devDataBlocks = reordered;
      renderDevDataBlocks();
      U.showToast('Template ' + bp.name + ' diterapkan ke form proyek. Klik Simpan Pengaturan Proyek.');
    });

    const projToTplBtn = document.getElementById('btn-project-to-template');
    if (projToTplBtn) {
      projToTplBtn.addEventListener('click', () => {
        const clientName = document.getElementById('adm-client-name').value.trim();
        const blocks = Array.from(document.querySelectorAll('[data-adm-cfg-block]:checked')).map(el => el.getAttribute('data-adm-cfg-block'));
        populateBlueprintEditorFromDraft({
          blueprint_id: sanitizeTemplateIdFromName(clientName || 'PAKET_BARU', 'TPL'),
          name: clientName ? ('Template Layanan (' + clientName + ')') : 'Template Layanan Baru',
          category: 'Kustom',
          default_price: 'Ditentukan Setelah Discovery Brief',
          default_dp_percent: document.getElementById('adm-dp-percent').value.trim() || 'DP 50% / Pelunasan 50%',
          default_timeline: 'Menyesuaikan Hasil Discovery Brief',
          in_scope: document.getElementById('adm-cfg-in-scope').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
          out_scope: document.getElementById('adm-cfg-out-scope').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
          deliverables: document.getElementById('adm-cfg-deliverables').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
          uat: document.getElementById('adm-cfg-uat').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
          golive: document.getElementById('adm-cfg-golive').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
          bast: document.getElementById('adm-cfg-bast').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
          data_blocks: blocks
        });
        switchDevTab('dev-blueprints');
        const bpNameInput = document.getElementById('bp-name');
        if (bpNameInput) bpNameInput.focus();
        U.showToast('Konfigurasi proyek disalin ke Editor Template (Tab 6). Beri nama lalu klik Simpan Template.');
      });
    }

    document.getElementById('btn-create-project').addEventListener('click', async function () {
      const projPanel = document.getElementById('dev-panel-projects');
      if (projPanel) U.clearFieldErrors(projPanel);
      U.clearFormErrorSummary('project-form-error');

      const rawInput = document.getElementById('adm-new-project-id');
      const rawId = rawInput.value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!rawId) {
        const msg = 'Masukkan kode proyek baru terlebih dahulu.';
        U.setFieldError(rawInput, msg);
        U.renderFormErrorSummary('project-form-error', msg);
        rawInput.focus();
        return;
      }
      const bpList = (Api.HubState.adminOverview && Api.HubState.adminOverview.blueprints) || C.DEFAULT_BLUEPRINTS;
      const chosenBpId = (document.getElementById('adm-new-project-blueprint') || {}).value || '';
      const bp = bpList.find(b => b.blueprint_id === chosenBpId) || bpList[0] || C.DEFAULT_BLUEPRINTS[0];
      const ov = Api.HubState.adminOverview || {};
      const agencyName = (ov.settings && ov.settings.AGENCY_NAME) || C.DEFAULT_AGENCY_NAME;
      const yearStr = new Date().getFullYear();

      await U.withButtonLock(this, 'Membuat...', async () => {
        try {
          const res = await Api.apiCall('adminSaveProject', {
            adminToken: Api.getAdminToken(),
            project: {
              project_id: rawId,
              blueprint_id: bp.blueprint_id,
              client_name: rawId,
              client_email: '',
              is_portal_active: true,
              active_pages: C.activePagesForBlueprint(bp.blueprint_id, bp),
              commercial: {
                sow_number: 'SOW/' + rawId + '/' + yearStr,
                package_price: (C.blueprintJourney(bp) && C.pricingLinesTotal(C.blueprintJourney(bp).pricing_lines) > 0)
                  ? U.formatIdr(C.pricingLinesTotal(C.blueprintJourney(bp).pricing_lines))
                  : (bp.default_price || 'Ditentukan Setelah Discovery Brief'),
                dp_percent: bp.default_dp_percent || 'DP 50% / Pelunasan 50%',
                timeline_note: bp.default_timeline || 'Menyesuaikan Hasil Discovery Brief',
                developer_name: (ov.settings && ov.settings.AGENCY_NAME) || document.getElementById('adm-agency-name').value || agencyName,
                developer_contact: (ov.settings && ov.settings.AGENCY_WHATSAPP) || document.getElementById('adm-agency-wa').value || '',
                payment_terms: U.getDefaultPaymentTerms(isEn() ? 'en' : 'id'),
                price_agreed: false
              },
              project_config: { project_language: U.normalizeProjectLanguage((document.getElementById('adm-new-project-language') || {}).value) },
              milestones: { urls: {}, phases: C.milestonesForBlueprint(bp.blueprint_id, bp) }
            }
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            if (res.generated_client_pin) setSessionPin(res.project_id, res.generated_client_pin);
            devExplicitProjectId = res.project_id;
            rawInput.value = '';
            await loadAdminOverview();
            syncProjectDropdowns(res.project_id);
            populateAdminProjectForm(res.project_id);
            populateDevMilestonesForm(res.project_id);
            renderDevInvoicesTable();
            renderDevSubmissionsTable();
            showGeneratedClientPin(res.generated_client_pin || '', res.project_id);
            U.showToast('Proyek ' + res.project_id + ' berhasil dibuat.');
          } else U.showToast((res && res.error) ? res.error : 'Gagal membuat proyek.');
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    const copyGenPinBtn = document.getElementById('btn-copy-generated-pin');
    if (copyGenPinBtn) {
      copyGenPinBtn.addEventListener('click', () => {
        const pinEl = document.getElementById('adm-generated-pin-display');
        const pinVal = (pinEl && pinEl.value.trim()) || '';
        if (pinVal) U.copyText(pinVal, isEn() ? 'Client PIN' : 'PIN Klien');
        else U.showToast(isEn() ? 'Click Reset Random PIN to generate a visible PIN.' : 'Klik Reset PIN Acak untuk membuat PIN baru.');
      });
    }

    const resetClientPinBtn = document.getElementById('btn-reset-client-pin');
    if (resetClientPinBtn) {
      resetClientPinBtn.addEventListener('click', () => {
        const pid = document.getElementById('adm-project-select').value;
        if (!pid) { U.showToast('Pilih proyek terlebih dahulu.'); return; }
        const customPinInput = document.getElementById('adm-client-pin');
        const customPin = customPinInput ? customPinInput.value.trim() : '';
        if (customPin && customPin.length < 6) {
          const msg = 'PIN portal klien minimal 6 karakter.';
          U.setFieldError(customPinInput, msg);
          U.renderFormErrorSummary('project-form-error', msg);
          customPinInput.focus();
          return;
        }
        handleResetClientPin(resetClientPinBtn, pid, customPin, customPinInput);
      });
    }

    document.getElementById('btn-save-project').addEventListener('click', async function () {
      const projPanel = document.getElementById('dev-panel-projects');
      if (projPanel) U.clearFieldErrors(projPanel);
      U.clearFormErrorSummary('project-form-error');

      const pid = document.getElementById('adm-project-select').value;
      if (!pid) { U.showToast('Pilih atau buat proyek terlebih dahulu.'); return; }

      const pinInput = document.getElementById('adm-client-pin');
      const newClientPin = pinInput ? pinInput.value.trim() : '';
      if (newClientPin && newClientPin.length < 6) {
        const msg = 'PIN portal klien minimal 6 karakter (kosongkan jika tidak ingin mengubah PIN).';
        U.setFieldError(pinInput, msg);
        U.renderFormErrorSummary('project-form-error', msg);
        pinInput.focus();
        return;
      }

      const driveFolderInput = document.getElementById('adm-drive-folder-id');
      const driveFolderRaw = driveFolderInput ? driveFolderInput.value.trim() : '';
      if (driveFolderRaw && !parseDriveFolderId(driveFolderRaw)) {
        const msg = isEn() ? 'Invalid Google Drive folder URL or ID format.' : 'Format link atau ID Folder Google Drive proyek tidak valid.';
        U.setFieldError(driveFolderInput, msg);
        U.renderFormErrorSummary('project-form-error', msg);
        driveFolderInput.focus();
        return;
      }

      const ov = Api.HubState.adminOverview || {};
      const existing = (ov.projects || []).find(p => p.project_id === pid) || {};
      const existingChk = (existing.project_config && existing.project_config.checklists) || {};
      const existingCom = existing.commercial || {};
      const unifiedStage = computeUnifiedStagePayloadFromState(existing);
      const activePages = unifiedStage.activePages;
      const customStagesPayload = unifiedStage.customStages;
      const devItemsOrder = unifiedStage.pageOrder;
      const dbItems = Array.isArray(Api.HubState.devDataBlocks) && Api.HubState.devDataBlocks.length
        ? Api.HubState.devDataBlocks
        : buildDevDataBlocksFromProject(existing);
      const dataBlocks = dbItems.filter(x => x.active).map(x => x.key);
      const customDataBlocksPayload = dbItems.filter(x => x.isCustom).map(x => ({
        key: x.key,
        title: x.title,
        desc: x.desc || '',
        active: Boolean(x.active)
      }));
      const scopeGridSave = document.getElementById('adm-scope-fields-grid');
      const scopeFieldOrder = scopeGridSave
        ? Array.from(scopeGridSave.querySelectorAll('.scope-field-card')).map(el => el.getAttribute('data-scope-field-id')).filter(Boolean)
        : [];
      const existingCfg = existing.project_config || {};
      const admBrandInput = document.getElementById('adm-brand-name');
      const brandNameVal = admBrandInput ? admBrandInput.value.trim() : (existingCfg.brand_name || '');
      let nextClarifiedFor = existingCfg.brand_clarified_for || '';
      if (brandNameVal || (existing.submitted_brand_name && normalizeBrandCompare(brandNameVal) === normalizeBrandCompare(existing.submitted_brand_name))) {
        nextClarifiedFor = existing.submitted_brand_name || brandNameVal;
      }
      const projectConfig = Object.assign({}, existingCfg, {
        in_scope: document.getElementById('adm-cfg-in-scope').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
        out_scope: document.getElementById('adm-cfg-out-scope').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
        deliverables: parseLinesToDeliverables(document.getElementById('adm-cfg-deliverables').value, 'MOD'),
        data_blocks: dataBlocks,
        data_block_order: dbItems.map(x => x.key),
        custom_data_blocks: customDataBlocksPayload,
        scope_field_order: scopeFieldOrder,
        page_order: devItemsOrder,
        custom_stages: customStagesPayload,
        dismissed_invoice_stages: unifiedStage.dismissedInvoiceStages,
        brand_name: brandNameVal,
        brand_clarified_for: nextClarifiedFor,
        addon_offer: (() => {
          const prevAddon = U.normalizeAddonOffer(existingCfg.addon_offer, ov.settings || {});
          const items = {};
          U.addonCatalog().forEach(def => {
            const cb = document.getElementById('adm-addon-offer-' + def.key);
            const pr = document.getElementById('adm-addon-price-p-' + def.key);
            items[def.key] = {
              offered: Boolean(cb && cb.checked),
              price: Math.max(0, Math.round(Number(pr && pr.value) || 0))
            };
          });
          const guideCb = document.getElementById('adm-addon-guide');
          return {
            configured: true,
            guide_included: Boolean(guideCb && guideCb.checked),
            items,
            // Pilihan klien yang sudah tercatat tidak ditimpa form.
            selected: prevAddon.selected.filter(k => items[k] && items[k].offered),
            selected_at: prevAddon.selected_at,
            selected_by: prevAddon.selected_by
          };
        })(),
        slug_aliases: Array.isArray(existingCfg.slug_aliases) ? existingCfg.slug_aliases.slice() : [],
        margin_notes: Array.isArray(existingCfg.margin_notes) ? existingCfg.margin_notes : [],
        is_archived: Boolean(existingCfg.is_archived || existing.is_archived),
        archived_at: existingCfg.archived_at || existing.archived_at || '',
        checklists: Object.assign({}, existingChk, {
          uat_design: Api.HubState.pendingProjectUatDesign || existingChk.uat_design || C.DEFAULT_BLUEPRINTS[0].checklists.uat_design,
          uat_cases: parseLinesToUatCases(document.getElementById('adm-cfg-uat').value),
          golive: document.getElementById('adm-cfg-golive').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
          bast: document.getElementById('adm-cfg-bast').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
        })
      });

      const ovSettings = (Api.HubState.adminOverview && Api.HubState.adminOverview.settings) || {};
      const fallbackDevName = String(ovSettings.AGENCY_NAME || document.getElementById('adm-agency-name').value || C.DEFAULT_AGENCY_NAME).trim();
      const fallbackDevContact = String(ovSettings.AGENCY_WHATSAPP || document.getElementById('adm-agency-wa').value || '').trim();
      const clientWaInput = document.getElementById('adm-client-wa');
      const clientWaVal = clientWaInput ? clientWaInput.value.trim() : '';
      const projectPayload = {
        project_id: pid,
        blueprint_id: document.getElementById('adm-proj-bp').value,
        client_name: document.getElementById('adm-client-name').value.trim(),
        client_wa: clientWaVal,
        client_email: document.getElementById('adm-client-email').value.trim(),
        drive_folder_id: driveFolderRaw,
        is_portal_active: document.getElementById('adm-portal-active').checked,
        active_pages: activePages,
        project_config: projectConfig,
        commercial: Object.assign({}, existingCom, {
          sow_number: document.getElementById('adm-sow-number').value.trim(),
          package_price: document.getElementById('adm-package-price').value.trim(),
          dp_percent: document.getElementById('adm-dp-percent').value.trim(),
          timeline_note: document.getElementById('adm-timeline').value.trim(),
          developer_name: document.getElementById('adm-dev-name').value.trim() || fallbackDevName,
          developer_contact: document.getElementById('adm-dev-contact').value.trim() || fallbackDevContact,
          client_wa: clientWaVal,
          payment_terms: document.getElementById('adm-payment-terms').value.trim(),
          brief_notes: existingCom.brief_notes || '',
          price_agreed: existingCom.price_agreed,
          price_agreed_at: existingCom.price_agreed_at || '',
          price_agreed_by: existingCom.price_agreed_by || ''
        })
      };
      if (newClientPin) projectPayload.access_pin = newClientPin;
      if (devMilestonesDirtyPid === pid && Array.isArray(Api.HubState.devMilestones) && Api.HubState.devMilestones.length) {
        const existingMs = existing.milestones || { urls: {} };
        const existingUrls = existingMs.urls || {};
        const msUrlDesignEl = document.getElementById('ms-url-design');
        const msUrlStagingEl = document.getElementById('ms-url-staging');
        const msUrlLiveEl = document.getElementById('ms-url-live');
        const msUrlAdminEl = document.getElementById('ms-url-admin');
        projectPayload.milestones = {
          urls: {
            design: msUrlDesignEl ? msUrlDesignEl.value.trim() : (existingUrls.design || ''),
            staging: msUrlStagingEl ? msUrlStagingEl.value.trim() : (existingUrls.staging || ''),
            live: msUrlLiveEl ? msUrlLiveEl.value.trim() : (existingUrls.live || ''),
            admin: msUrlAdminEl ? msUrlAdminEl.value.trim() : (existingUrls.admin || '')
          },
          phases: Api.HubState.devMilestones
        };
      }

      await U.withButtonLock(this, 'Menyimpan...', async () => {
        try {
          const res = await Api.apiCall('adminSaveProject', {
            adminToken: Api.getAdminToken(),
            project: projectPayload
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            devMilestonesDirtyPid = '';
            if (pinInput) pinInput.value = '';
            if (res.generated_client_pin || newClientPin) setSessionPin(pid, res.generated_client_pin || newClientPin);
            await loadAdminOverview({ preserveForms: true });
            const savedProj = ((Api.HubState.adminOverview && Api.HubState.adminOverview.projects) || []).find(p => p.project_id === pid);
            const persistedPages = res.active_pages || (savedProj && savedProj.active_pages) || {};
            const savedCfg = (res.project_config && typeof res.project_config === 'object')
              ? res.project_config
              : ((savedProj && savedProj.project_config) || {});
            const mismatch = C.PAGES.map(p => p.key).filter(k => Boolean(persistedPages[k]) !== Boolean(activePages[k]));
            const expectedPageOrder = devItemsOrder;
            const savedPageOrder = Array.isArray(savedCfg.page_order) ? savedCfg.page_order : [];
            const pageOrderMismatch = expectedPageOrder.length > 0 && JSON.stringify(savedPageOrder) !== JSON.stringify(expectedPageOrder);
            const savedScopeOrder = Array.isArray(savedCfg.scope_field_order) ? savedCfg.scope_field_order : [];
            const scopeOrderMismatch = scopeFieldOrder.length > 0 && JSON.stringify(savedScopeOrder) !== JSON.stringify(scopeFieldOrder);
            const expectedDbOrder = dbItems.map(x => x.key);
            const savedDbOrder = Array.isArray(savedCfg.data_block_order) ? savedCfg.data_block_order : [];
            const dbOrderMismatch = expectedDbOrder.length > 0 && JSON.stringify(savedDbOrder) !== JSON.stringify(expectedDbOrder);
            const missingRev = Api.HubState.isLiveApi && !res.backend_rev;

            if ((Api.HubState.isLiveApi && !res.backend_version) || mismatch.length || missingRev || pageOrderMismatch || scopeOrderMismatch || dbOrderMismatch) {
              document.getElementById('dev-backend-upgrade-banner').classList.remove('hidden');
              U.showToast('PERINGATAN: Backend Apps Script belum diperbarui ke versi terbaru, sehingga perubahan urutan tahapan/blok belum tersimpan di server GAS. Buka Pengaturan GAS & deploy ulang backend/agency-hub-backend.gs.');
            } else {
              populateAdminProjectForm(pid);
              if (projectPayload.milestones) populateDevMilestonesForm(pid);
              else renderDevMilestonesEditor(savedProj || existing);
              U.showToast('Pengaturan proyek ' + pid + ' disimpan & terverifikasi.');
            }
            showGeneratedClientPin(res.generated_client_pin || newClientPin || '', pid);
          } else {
            const msg = (res && res.error) ? res.error : 'Gagal menyimpan proyek.';
            U.renderFormErrorSummary('project-form-error', msg);
            U.showToast(msg);
          }
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    document.getElementById('btn-copy-full-portal').addEventListener('click', () => {
      const pid = document.getElementById('adm-project-select').value;
      if (!pid) { U.showToast('Pilih atau buat proyek terlebih dahulu.'); return; }
      const ov = Api.HubState.adminOverview || {};
      const proj = (ov.projects || []).find(p => p.project_id === pid);
      if (!proj || !proj.access_token) {
        U.showToast('Token akses proyek belum tersedia. Simpan atau muat ulang proyek.');
        return;
      }
      U.copyText(buildClientPortalUrl(proj), 'Link Portal Privat (' + (proj.client_name || pid) + ')');
    });

    const copyWaInviteBtn = document.getElementById('btn-copy-client-wa-invite');
    if (copyWaInviteBtn) {
      copyWaInviteBtn.addEventListener('click', () => {
        const pid = document.getElementById('adm-project-select').value;
        if (!pid) { U.showToast(isEn() ? 'Select or create a project first.' : 'Pilih atau buat proyek terlebih dahulu.'); return; }
        const ov = Api.HubState.adminOverview || {};
        const proj = (ov.projects || []).find(p => p.project_id === pid);
        if (!proj || !proj.access_token) {
          U.showToast(isEn() ? 'Project access link not ready yet.' : 'Token akses proyek belum tersedia.');
          return;
        }
        const oneLinerEl = document.getElementById('adm-access-one-liner');
        const pinVal = sessionPlainPins[pid] || '';
        const url = buildClientPortalUrl(proj);
        const msg = (oneLinerEl && oneLinerEl.value.trim()) || buildClientAccessOneLiner(proj, url, pinVal);
        U.copyText(msg, isEn() ? 'Access Message' : 'Kalimat Akses Klien');
      });
    }

    const admDriveFolderEl = document.getElementById('adm-drive-folder-id');
    if (admDriveFolderEl) {
      admDriveFolderEl.addEventListener('input', () => {
        updateProjectDriveFolderUI(admDriveFolderEl.value);
      });
    }

    const brandMismatchBannerEl = document.getElementById('adm-brand-mismatch-banner');
    if (brandMismatchBannerEl) {
      brandMismatchBannerEl.addEventListener('click', (e) => {
        const syncBtn = e.target.closest('#btn-brand-sync-to-submitted');
        if (syncBtn) {
          clarifyProjectBrandName('sync', syncBtn);
          return;
        }
        const keepBtn = e.target.closest('#btn-brand-keep-distinct');
        if (keepBtn) {
          clarifyProjectBrandName('keep', keepBtn);
        }
      });
    }

    const admClientWaEl = document.getElementById('adm-client-wa');
    if (admClientWaEl) {
      admClientWaEl.addEventListener('input', () => {
        const pid = document.getElementById('adm-project-select').value;
        const ov = Api.HubState.adminOverview || {};
        const proj = pid ? (ov.projects || []).find(p => p.project_id === pid) : null;
        if (proj) renderClientAccessCard(proj, admClientWaEl.value);
      });
    }

    const leadDetailConvertBtn = document.getElementById('btn-lead-detail-convert');
    if (leadDetailConvertBtn) {
      leadDetailConvertBtn.addEventListener('click', () => {
        const leadId = Api.HubState.currentInspectLeadId;
        U.closeModalAccessible('lead-detail-modal');
        if (leadId) openConvertLeadModal(leadId);
      });
    }

    ['ms-url-design', 'ms-url-staging', 'ms-url-live', 'ms-url-admin'].forEach(id => {
      const urlEl = document.getElementById(id);
      if (urlEl) urlEl.addEventListener('input', updateDevEnvLinksBadge);
    });

    const msEditorEl = document.getElementById('adm-milestones-editor');
    msEditorEl.addEventListener('input', (e) => {
      const idx = e.target.getAttribute('data-ms-idx');
      const key = e.target.getAttribute('data-ms-key');
      if (idx !== null && Api.HubState.devMilestones[idx]) {
        Api.HubState.devMilestones[idx][key] = key === 'target_date' ? U.toDateInputIso(e.target.value) : e.target.value;
        if (key === 'title') {
          const cardEl = e.target.closest('.ms-row-card');
          const strongEl = cardEl && cardEl.querySelector('.ms-row-titleline strong');
          if (strongEl) strongEl.textContent = e.target.value.trim() || (Api.HubState.devMilestones[idx].phase || ('Tahap ' + (Number(idx) + 1)));
        }
        const pid = document.getElementById('adm-project-select') ? document.getElementById('adm-project-select').value : '';
        if (pid) devMilestonesDirtyPid = pid;
      }
    });
    msEditorEl.addEventListener('change', (e) => {
      const stageTypeKey = e.target.getAttribute('data-ms-stage-type');
      if (stageTypeKey) {
        const pidSt = document.getElementById('adm-project-select') ? document.getElementById('adm-project-select').value : '';
        if (pidSt) devMilestonesDirtyPid = pidSt;
        const itemSt = (Api.HubState.devPageItems || []).find(x => x.key === stageTypeKey);
        if (itemSt) itemSt.stage_type = e.target.value === 'invoice' ? 'invoice' : 'info';
        const ovSt = Api.HubState.adminOverview || {};
        const projSt = (ovSt.projects || []).find(p => p.project_id === pidSt) || null;
        renderDevMilestonesEditor(projSt);
        return;
      }
      const idx = e.target.getAttribute('data-ms-idx');
      const key = e.target.getAttribute('data-ms-key');
      if (idx !== null && Api.HubState.devMilestones[idx]) {
        const curPh = Api.HubState.devMilestones[idx];
        curPh[key] = key === 'target_date'
          ? U.toDateInputIso(e.target.value)
          : (key === 'enabled' ? Boolean(e.target.checked) : e.target.value);
        const pid = document.getElementById('adm-project-select') ? document.getElementById('adm-project-select').value : '';
        if (pid) devMilestonesDirtyPid = pid;
        const pk = String(curPh.page_key || '').trim().toLowerCase();
        if (pk && Array.isArray(Api.HubState.devPageItems)) {
          const matchedItem = Api.HubState.devPageItems.find(x => x.key === pk);
          if (matchedItem) {
            if (key === 'enabled') {
              matchedItem.active = Api.HubState.devMilestones.some(m => m && String(m.page_key || '').trim().toLowerCase() === pk && m.enabled !== false);
            }
            if (key === 'status' && matchedItem.isCustom) matchedItem.done = (curPh.status === 'DONE');
          }
        }
        if (key === 'status' || key === 'enabled' || key === 'page_key') {
          const ov = Api.HubState.adminOverview || {};
          const proj = (ov.projects || []).find(p => p.project_id === pid) || null;
          if (key === 'page_key') syncDevPageItemsOrderToMilestones(Api.HubState.devMilestones);
          renderDevMilestonesEditor(proj);
        }
      }
    });
    const unlinkedStripEl = document.getElementById('adm-unlinked-modules-strip');
    if (unlinkedStripEl) {
      unlinkedStripEl.addEventListener('change', (e) => {
        const key = e.target.getAttribute('data-unlinked-toggle');
        if (!key) return;
        const pid = document.getElementById('adm-project-select') ? document.getElementById('adm-project-select').value : '';
        if (pid) devMilestonesDirtyPid = pid;
        const item = (Api.HubState.devPageItems || []).find(x => x.key === key);
        if (item) item.active = Boolean(e.target.checked);
        const ov = Api.HubState.adminOverview || {};
        const proj = (ov.projects || []).find(p => p.project_id === pid) || null;
        renderDevMilestonesEditor(proj);
      });
      unlinkedStripEl.addEventListener('click', (e) => {
        const promoBtn = e.target.closest('[data-unlinked-promote]');
        if (!promoBtn) return;
        const key = promoBtn.getAttribute('data-unlinked-promote');
        const pid = document.getElementById('adm-project-select') ? document.getElementById('adm-project-select').value : '';
        const item = (Api.HubState.devPageItems || []).find(x => x.key === key);
        if (!item) return;
        const list = Array.isArray(Api.HubState.devMilestones) ? Api.HubState.devMilestones : [];
        list.push({
          phase: 'Tahap ' + list.length,
          title: U.stripOrderPrefix(item.title),
          status: 'PENDING',
          termin_badge: '',
          target_date: '',
          notes: item.desc || '',
          enabled: Boolean(item.active),
          page_key: item.key
        });
        Api.HubState.devMilestones = list;
        syncDevMilestoneNumbers();
        expandedDevMilestoneIdx = list.length - 1;
        if (pid) devMilestonesDirtyPid = pid;
        const ov = Api.HubState.adminOverview || {};
        const proj = (ov.projects || []).find(p => p.project_id === pid) || null;
        renderDevMilestonesEditor(proj);
      });
    }
    msEditorEl.addEventListener('click', (e) => {
      const toggleEditBtn = e.target.closest('[data-ms-toggle-edit]');
      if (toggleEditBtn) {
        const idx = Number(toggleEditBtn.getAttribute('data-ms-toggle-edit'));
        expandedDevMilestoneIdx = (expandedDevMilestoneIdx === idx) ? -1 : idx;
        const pid = document.getElementById('adm-project-select') ? document.getElementById('adm-project-select').value : '';
        const ov = Api.HubState.adminOverview || {};
        const proj = (ov.projects || []).find(p => p.project_id === pid) || null;
        renderDevMilestonesEditor(proj);
        return;
      }
      const moveBtn = e.target.closest('[data-ms-move]');
      if (moveBtn) {
        const idx = Number(moveBtn.getAttribute('data-ms-idx'));
        const delta = Number(moveBtn.getAttribute('data-ms-move'));
        moveDevMilestoneItem(idx, idx + delta);
        return;
      }
      const delBtn = e.target.closest('[data-ms-delete]');
      if (delBtn) {
        const idx = Number(delBtn.getAttribute('data-ms-delete'));
        if (!isNaN(idx) && Array.isArray(Api.HubState.devMilestones) && Api.HubState.devMilestones.length > 1) {
          const removed = Api.HubState.devMilestones.splice(idx, 1)[0];
          const remInvNo = removed && String(removed.invoice_no || '').trim().toUpperCase();
          if (remInvNo) {
            if (!Array.isArray(Api.HubState.dismissedInvoiceStages)) Api.HubState.dismissedInvoiceStages = [];
            if (Api.HubState.dismissedInvoiceStages.indexOf(remInvNo) === -1) {
              Api.HubState.dismissedInvoiceStages.push(remInvNo);
            }
          }
          const remPk = removed && String(removed.page_key || '').trim().toLowerCase();
          if (remPk && !Api.HubState.devMilestones.some(x => String(x.page_key || '').trim().toLowerCase() === remPk)) {
            if (remPk.startsWith('custom_')) {
              Api.HubState.devPageItems = (Api.HubState.devPageItems || []).filter(x => x.key !== remPk);
            } else if (Array.isArray(Api.HubState.devPageItems)) {
              const unlinkedItem = Api.HubState.devPageItems.find(x => x.key === remPk);
              if (unlinkedItem) unlinkedItem.active = false;
            }
          }
          expandedDevMilestoneIdx = -1;
          syncDevMilestoneNumbers();
          const pid = document.getElementById('adm-project-select').value;
          if (pid) devMilestonesDirtyPid = pid;
          const ov = Api.HubState.adminOverview || {};
          const proj = (ov.projects || []).find(p => p.project_id === pid) || null;
          renderDevMilestonesEditor(proj);
        }
      }
    });
    msEditorEl.addEventListener('dragstart', (e) => {
      const card = e.target.closest('.ms-sortable-card');
      const tag = e.target && e.target.tagName;
      if (!card || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') e.preventDefault();
        return;
      }
      draggedMilestoneIndex = Number(card.getAttribute('data-ms-card-idx'));
      card.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(draggedMilestoneIndex));
      }
    });
    msEditorEl.addEventListener('dragover', (e) => {
      const card = e.target.closest('.ms-sortable-card');
      if (!card || draggedMilestoneIndex < 0) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const targetIdx = Number(card.getAttribute('data-ms-card-idx'));
      msEditorEl.querySelectorAll('.ms-sortable-card').forEach(c => c.classList.remove('drag-over-above', 'drag-over-below'));
      if (targetIdx !== draggedMilestoneIndex) {
        card.classList.add(targetIdx < draggedMilestoneIndex ? 'drag-over-above' : 'drag-over-below');
      }
    });
    msEditorEl.addEventListener('dragleave', (e) => {
      const card = e.target.closest('.ms-sortable-card');
      if (card) card.classList.remove('drag-over-above', 'drag-over-below');
    });
    msEditorEl.addEventListener('drop', (e) => {
      const card = e.target.closest('.ms-sortable-card');
      if (!card || draggedMilestoneIndex < 0) return;
      e.preventDefault();
      const targetIdx = Number(card.getAttribute('data-ms-card-idx'));
      const fromIdx = draggedMilestoneIndex;
      draggedMilestoneIndex = -1;
      msEditorEl.querySelectorAll('.ms-sortable-card').forEach(c => c.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below'));
      if (!isNaN(fromIdx) && !isNaN(targetIdx) && fromIdx !== targetIdx) {
        moveDevMilestoneItem(fromIdx, targetIdx);
      }
    });
    msEditorEl.addEventListener('dragend', () => {
      draggedMilestoneIndex = -1;
      msEditorEl.querySelectorAll('.ms-sortable-card').forEach(c => c.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below'));
    });

    const msPresetEl = document.getElementById('adm-add-ms-preset');
    const msTypeEl = document.getElementById('adm-add-ms-type');
    const msAddTitleEl = document.getElementById('adm-add-ms-title');
    if (msTypeEl) {
      msTypeEl.addEventListener('change', () => {
        msTypeEl.dataset.userPicked = '1';
      });
    }
    if (msAddTitleEl && msTypeEl) {
      msAddTitleEl.addEventListener('input', () => {
        if (msTypeEl.dataset.userPicked === '1') return;
        msTypeEl.value = /\b(tagihan|invoice|pembayaran|pelunasan|termin|dp|billing|payment)\b/i.test(msAddTitleEl.value) ? 'invoice' : 'info';
      });
    }
    if (msPresetEl) {
      msPresetEl.addEventListener('change', () => {
        const preset = MILESTONE_PRESETS[msPresetEl.value];
        if (!preset) return;
        const tEl = document.getElementById('adm-add-ms-title');
        const nEl = document.getElementById('adm-add-ms-notes');
        if (tEl) tEl.value = preset.title;
        if (nEl) nEl.value = preset.notes || '';
        if (msTypeEl) {
          msTypeEl.value = preset.stage_type || 'info';
          delete msTypeEl.dataset.userPicked;
        }
      });
    }
    const addMsBtn = document.getElementById('btn-adm-add-milestone');
    if (addMsBtn) {
      addMsBtn.addEventListener('click', () => {
        const pid = document.getElementById('adm-project-select').value;
        if (!pid) { U.showToast('Pilih atau buat proyek terlebih dahulu.'); return; }
        const tEl = document.getElementById('adm-add-ms-title');
        const nEl = document.getElementById('adm-add-ms-notes');
        const presetEl = document.getElementById('adm-add-ms-preset');
        const enEl = document.getElementById('adm-add-ms-enabled');
        const tabEl = document.getElementById('adm-add-ms-create-tab');
        const addBoxEl = document.getElementById('adm-add-ms-box');
        const title = tEl ? tEl.value.trim() : '';
        if (!title) {
          U.showToast('Masukkan judul tahapan terlebih dahulu.');
          if (tEl) tEl.focus();
          return;
        }
        const notesVal = nEl ? nEl.value.trim() : '';
        const isShown = enEl ? Boolean(enEl.checked) : true;
        const createPortalTab = tabEl ? Boolean(tabEl.checked) : true;
        const presetObj = presetEl && MILESTONE_PRESETS[presetEl.value] ? MILESTONE_PRESETS[presetEl.value] : null;
        const stageTypeVal = msTypeEl
          ? (msTypeEl.value === 'invoice' ? 'invoice' : 'info')
          : inferCustomStageType({ title: title });
        const list = Array.isArray(Api.HubState.devMilestones) ? Api.HubState.devMilestones : [];
        const pageItems = Array.isArray(Api.HubState.devPageItems) ? Api.HubState.devPageItems : [];
        let pageKeyVal = '';
        if (createPortalTab) {
          const baseSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'tahap';
          let ck = 'custom_' + baseSlug;
          let suffix = 2;
          while (pageItems.some(x => x.key === ck)) {
            ck = 'custom_' + baseSlug + '_' + suffix;
            suffix++;
          }
          pageItems.push({
            key: ck,
            isCustom: true,
            title: title,
            desc: notesVal,
            stage_type: stageTypeVal,
            active: isShown,
            done: false
          });
          Api.HubState.devPageItems = pageItems;
          pageKeyVal = ck;
        }
        const phaseLabel = 'Tahap ' + (list.length + 1);
        list.push({
          phase: phaseLabel,
          title: title,
          status: 'PENDING',
          termin_badge: (presetObj && presetObj.termin_badge) ? presetObj.termin_badge : '',
          target_date: '',
          notes: notesVal,
          enabled: isShown,
          page_key: pageKeyVal
        });
        Api.HubState.devMilestones = list;
        syncDevMilestoneNumbers();
        expandedDevMilestoneIdx = -1;
        devMilestonesDirtyPid = pid;
        if (tEl) tEl.value = '';
        if (nEl) nEl.value = '';
        if (presetEl) presetEl.value = '';
        if (msTypeEl) {
          msTypeEl.value = 'info';
          delete msTypeEl.dataset.userPicked;
        }
        if (enEl) enEl.checked = true;
        if (tabEl) tabEl.checked = true;
        if (addBoxEl) addBoxEl.open = false;
        const ov = Api.HubState.adminOverview || {};
        const proj = (ov.projects || []).find(p => p.project_id === pid) || null;
        renderDevMilestonesEditor(proj);
        U.showToast('Tahapan "' + title + '" ditambahkan. Klik Simpan Tahapan & Sinkronkan ke Klien.');
      });
    }

    const bpDbWrap = document.getElementById('bp-data-blocks');
    if (bpDbWrap) {
      bpDbWrap.addEventListener('change', (e) => {
        const key = e.target.getAttribute('data-bp-block');
        if (!key) return;
        const lbl = document.querySelector('[data-bp-db-label="' + key + '"]');
        if (lbl) lbl.textContent = e.target.checked ? 'Aktif' : 'Nonaktif';
        const match = (Api.HubState.bpDataBlocks || []).find(x => x.key === key);
        if (match) match.active = Boolean(e.target.checked);
      });
      bpDbWrap.addEventListener('click', (e) => {
        const moveBtn = e.target.closest('[data-bp-move]');
        if (!moveBtn) return;
        const idx = Number(moveBtn.getAttribute('data-bp-idx'));
        const delta = Number(moveBtn.getAttribute('data-bp-move'));
        moveBpDataBlock(idx, idx + delta);
      });
      bpDbWrap.addEventListener('dragstart', (e) => {
        const row = e.target.closest('.stage-sortable');
        if (!row) return;
        draggedBpBlockIndex = Number(row.getAttribute('data-bp-idx'));
        row.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(draggedBpBlockIndex));
        }
      });
      bpDbWrap.addEventListener('dragover', (e) => {
        const row = e.target.closest('.stage-sortable');
        if (!row || draggedBpBlockIndex < 0) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        const targetIdx = Number(row.getAttribute('data-bp-idx'));
        bpDbWrap.querySelectorAll('.stage-sortable').forEach(r => r.classList.remove('drag-over-above', 'drag-over-below'));
        if (targetIdx !== draggedBpBlockIndex) {
          row.classList.add(targetIdx < draggedBpBlockIndex ? 'drag-over-above' : 'drag-over-below');
        }
      });
      bpDbWrap.addEventListener('dragleave', (e) => {
        const row = e.target.closest('.stage-sortable');
        if (row) row.classList.remove('drag-over-above', 'drag-over-below');
      });
      bpDbWrap.addEventListener('drop', (e) => {
        const row = e.target.closest('.stage-sortable');
        if (!row || draggedBpBlockIndex < 0) return;
        e.preventDefault();
        const targetIdx = Number(row.getAttribute('data-bp-idx'));
        const fromIdx = draggedBpBlockIndex;
        draggedBpBlockIndex = -1;
        bpDbWrap.querySelectorAll('.stage-sortable').forEach(r => r.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below'));
        if (!isNaN(fromIdx) && !isNaN(targetIdx) && fromIdx !== targetIdx) {
          moveBpDataBlock(fromIdx, targetIdx);
        }
      });
      bpDbWrap.addEventListener('dragend', () => {
        draggedBpBlockIndex = -1;
        bpDbWrap.querySelectorAll('.stage-sortable').forEach(r => r.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below'));
      });
    }
    document.getElementById('btn-save-milestones').addEventListener('click', async function () {
      const pid = document.getElementById('adm-project-select').value;
      if (!pid) { U.showToast('Pilih atau buat proyek terlebih dahulu.'); return; }
      const ov = Api.HubState.adminOverview || {};
      const existing = (ov.projects || []).find(p => p.project_id === pid) || {};
      const unified = computeUnifiedStagePayloadFromState(existing);
      await U.withButtonLock(this, 'Menyimpan...', async () => {
        try {
          const res = await Api.apiCall('adminSaveMilestones', {
            adminToken: Api.getAdminToken(),
            projectId: pid,
            page_order: unified.pageOrder,
            active_pages: unified.activePages,
            custom_stages: unified.customStages,
            dismissed_invoice_stages: unified.dismissedInvoiceStages,
            milestones: {
              urls: {
                design: document.getElementById('ms-url-design').value.trim(),
                staging: document.getElementById('ms-url-staging').value.trim(),
                live: document.getElementById('ms-url-live').value.trim(),
                admin: document.getElementById('ms-url-admin').value.trim()
              },
              phases: Api.HubState.devMilestones
            }
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            devMilestonesDirtyPid = '';
            await loadAdminOverview({ preserveForms: true });
            const savedProj = ((Api.HubState.adminOverview && Api.HubState.adminOverview.projects) || []).find(p => p.project_id === pid) || null;
            const persistedOrder = (res.page_order && Array.isArray(res.page_order))
              ? res.page_order
              : ((savedProj && savedProj.project_config && Array.isArray(savedProj.project_config.page_order)) ? savedProj.project_config.page_order : []);
            const persistedPages = res.active_pages || (savedProj && savedProj.active_pages) || {};
            const msOrderMismatch = Api.HubState.isLiveApi && unified.pageOrder.length > 0 && JSON.stringify(persistedOrder) !== JSON.stringify(unified.pageOrder);
            const activePagesMismatch = Api.HubState.isLiveApi && C.PAGES.some(pg => Boolean(persistedPages[pg.key]) !== Boolean(unified.activePages[pg.key]));
            if (Api.HubState.isLiveApi && (!res.backend_rev || msOrderMismatch || activePagesMismatch)) {
              document.getElementById('dev-backend-upgrade-banner').classList.remove('hidden');
              U.showToast('Milestone disimpan, namun server GAS belum versi terbaru untuk sinkronisasi urutan tahapan & halaman portal ke Mode Klien.');
            } else {
              if (savedProj) {
                populateAdminProjectForm(pid);
                populateDevMilestonesForm(pid);
              }
              U.showToast('Tahapan, akses halaman, & tautan kerja proyek ' + pid + ' disimpan & disinkronkan ke Mode Klien.');
            }
          }
          else U.showToast((res && res.error) ? res.error : 'Gagal menyimpan milestone.');
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    const invFilterSel = document.getElementById('inv-filter-project');
    if (invFilterSel) {
      invFilterSel.addEventListener('change', (e) => {
        const pid = e.target.value;
        if (pid) {
          const agreeSel = document.getElementById('inv-agree-project');
          const builderProjSel = document.getElementById('inv-b-project');
          if (agreeSel) agreeSel.value = pid;
          if (builderProjSel) builderProjSel.value = pid;
          renderDevPriceAgreementPanel(pid);
          renderInvoiceProjectBalance(pid);
        }
        renderDevInvoicesTable();
      });
    }
    const checkOverdueBtn = document.getElementById('btn-check-overdue-invoices');
    if (checkOverdueBtn) {
      checkOverdueBtn.addEventListener('click', async function () {
        await U.withButtonLock(this, 'Memeriksa...', async () => {
          try {
            const res = await Api.apiCall('adminCheckOverdueInvoices', {
              adminToken: Api.getAdminToken(),
              notify: true
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) {
              await loadAdminOverview({ preserveForms: true });
              const cnt = Number(res.updated_count) || 0;
              U.showToast(cnt > 0
                ? (cnt + ' invoice melewati jatuh tempo ditandai Terlambat (Overdue).')
                : 'Semua tagihan aktif masih dalam batas jatuh tempo.');
            } else {
              U.showToast((res && res.error) ? res.error : 'Gagal memeriksa tagihan jatuh tempo.');
            }
          } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
        });
      });
    }
    const applyTermBtn = document.getElementById('btn-apply-inv-term');
    if (applyTermBtn) {
      applyTermBtn.addEventListener('click', () => {
        const termSel = document.getElementById('inv-preset-term-select');
        applyInvoicePreset(termSel ? termSel.value : 'dp');
      });
    }
    const invProjSel = document.getElementById('inv-b-project');
    if (invProjSel) {
      invProjSel.addEventListener('change', (e) => {
        const agreeSel = document.getElementById('inv-agree-project');
        if (agreeSel) agreeSel.value = e.target.value;
        renderDevPriceAgreementPanel(e.target.value);
        renderInvoiceProjectBalance(e.target.value);
      });
    }
    const invAgreeProjSel = document.getElementById('inv-agree-project');
    if (invAgreeProjSel) {
      invAgreeProjSel.addEventListener('change', (e) => {
        const pid = e.target.value;
        if (invProjSel) invProjSel.value = pid;
        if (invFilterSel && Array.from(invFilterSel.options).some(o => o.value === pid)) {
          invFilterSel.value = pid;
        }
        renderDevPriceAgreementPanel(pid);
        renderInvoiceProjectBalance(pid);
        renderDevInvoicesTable();
      });
    }
    const devAgreeCardRoot = document.getElementById('dev-price-agreement-card');
    if (devAgreeCardRoot) {
      devAgreeCardRoot.addEventListener('click', (e) => {
        const qBtn = e.target.closest('[data-quick-term]');
        if (!qBtn) return;
        const kind = qBtn.getAttribute('data-quick-term') || 'dp';
        const pid = (invAgreeProjSel && invAgreeProjSel.value) || (invProjSel && invProjSel.value) || '';
        if (invProjSel && pid) invProjSel.value = pid;
        const termSel = document.getElementById('inv-preset-term-select');
        if (termSel) termSel.value = kind;
        renderInvoiceCatalogChips();
        isDevInvoiceBuilderOpen = true;
        openDevInvoiceBuilder(true);
        resetInvoiceBuilder();
        applyInvoicePreset(kind);
        document.getElementById('dev-invoice-builder-card').scrollIntoView({ behavior: 'smooth' });
      });
    }
    async function saveDevPriceAgreement(agreedFlag, triggerBtn) {
      const agreeCardEl = document.getElementById('dev-price-agreement-card');
      if (agreeCardEl) U.clearFieldErrors(agreeCardEl);
      const pid = (document.getElementById('inv-agree-project') && document.getElementById('inv-agree-project').value) || (invProjSel && invProjSel.value) || '';
      if (!pid) { U.showToast(isEn() ? 'Select a project first.' : 'Pilih proyek terlebih dahulu.'); return; }
      const priceVal = (document.getElementById('inv-agree-price') && document.getElementById('inv-agree-price').value.trim()) || '';
      const dpVal = (document.getElementById('inv-agree-dp') && document.getElementById('inv-agree-dp').value.trim()) || 'DP 50% / Pelunasan 50%';
      const termsVal = (document.getElementById('inv-agree-terms') && document.getElementById('inv-agree-terms').value.trim()) || '';
      if (agreedFlag && !(U.parseIdrNumber(priceVal) > 0)) {
        const editDetails = document.getElementById('dev-agree-edit-details');
        if (editDetails) editDetails.open = true;
        const pEl = document.getElementById('inv-agree-price');
        if (pEl) {
          U.setFieldError(pEl, isEn() ? 'Enter a valid numeric project price (e.g. 6000000).' : 'Masukkan nominal harga/biaya proyek yang valid (mis. 6000000).');
          pEl.focus();
        }
        U.showToast(isEn() ? 'Enter agreed price before activating invoices.' : 'Isi nominal harga sebelum menyepakati.');
        return;
      }
      const ov = Api.HubState.adminOverview || {};
      const proj = (ov.projects || []).find(p => p.project_id === pid) || {};
      const curCom = Object.assign({}, proj.commercial || {});
      curCom.package_price = priceVal || curCom.package_price || '';
      curCom.dp_percent = dpVal;
      curCom.payment_terms = termsVal;
      curCom.price_agreed = Boolean(agreedFlag);
      curCom.price_agreement_revoked = !agreedFlag;
      if (agreedFlag) {
        const nowD = new Date();
        curCom.price_agreed_at = nowD.toISOString().slice(0, 10) + ' ' + String(nowD.getHours()).padStart(2, '0') + ':' + String(nowD.getMinutes()).padStart(2, '0');
        curCom.price_agreed_by = 'Studio';
      } else {
        curCom.price_agreed_at = '';
        curCom.price_agreed_by = '';
      }
      await U.withButtonLock(triggerBtn, isEn() ? 'Saving...' : 'Menyimpan...', async () => {
        try {
          const res = await Api.apiCall('adminSaveProject', {
            adminToken: Api.getAdminToken(),
            project: { project_id: pid, commercial: curCom }
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            await loadAdminOverview({ preserveForms: true });
            if (document.getElementById('adm-project-select') && document.getElementById('adm-project-select').value === pid) {
              populateAdminProjectForm(pid);
            }
            renderDevPriceAgreementPanel(pid);
            renderInvoiceProjectBalance(pid);
            renderDevInvoicesTable();
            U.showToast(agreedFlag
              ? (isEn() ? 'Price agreement saved. Invoice creation unlocked.' : 'Harga disepakati. Pembuatan & daftar invoice kini aktif.')
              : (isEn() ? 'Price agreement cancelled.' : 'Status kesepakatan harga dibatalkan.'));
          } else {
            U.showToast((res && res.error) ? res.error : 'Gagal menyimpan kesepakatan harga.');
          }
        } catch (err) {
          U.showToast('Kendala koneksi: ' + err.message);
        }
      });
    }
    const devAgreeBtn = document.getElementById('btn-dev-confirm-price-agreement');
    if (devAgreeBtn) {
      devAgreeBtn.addEventListener('click', function () { saveDevPriceAgreement(true, this); });
    }
    const devRevokeBtn = document.getElementById('btn-dev-revoke-price-agreement');
    if (devRevokeBtn) {
      devRevokeBtn.addEventListener('click', function () { saveDevPriceAgreement(false, this); });
    }
    document.getElementById('btn-new-invoice-form').addEventListener('click', () => {
      const pid = (invAgreeProjSel && invAgreeProjSel.value) || (invProjSel && invProjSel.value) || '';
      if (invProjSel && pid) invProjSel.value = pid;
      const ov = Api.HubState.adminOverview || {};
      const proj = (ov.projects || []).find(p => p.project_id === pid);
      const projInvs = (ov.invoices || []).filter(x => x.project_id === pid);
      if (proj && !U.isProjectPriceAgreed(proj, projInvs)) {
        const editDetails = document.getElementById('dev-agree-edit-details');
        if (editDetails) editDetails.open = true;
        const agreeCard = document.getElementById('dev-price-agreement-card');
        if (agreeCard) agreeCard.scrollIntoView({ behavior: 'smooth' });
        const priceEl = document.getElementById('inv-agree-price');
        if (priceEl) priceEl.focus();
        U.showToast(isEn() ? 'Agree on the project price above first.' : 'Sepakati harga/biaya proyek di atas terlebih dahulu sebelum membuat invoice.');
        return;
      }
      renderInvoiceCatalogChips();
      isDevInvoiceBuilderOpen = true;
      openDevInvoiceBuilder(true);
      resetInvoiceBuilder();
      const advDet = document.getElementById('inv-builder-advanced-details');
      if (advDet) advDet.open = false;
      document.getElementById('dev-invoice-builder-card').scrollIntoView({ behavior: 'smooth' });
      const titleEl = document.getElementById('inv-b-title');
      if (titleEl) setTimeout(() => titleEl.focus(), 120);
    });
    const closeBuilderBtn = document.getElementById('btn-close-invoice-builder');
    if (closeBuilderBtn) {
      closeBuilderBtn.addEventListener('click', () => openDevInvoiceBuilder(false));
    }
    document.getElementById('btn-reset-invoice-builder').addEventListener('click', resetInvoiceBuilder);
    document.getElementById('btn-inv-add-item').addEventListener('click', () => {
      Api.HubState.invBuilderItems.push({ description: '', note: '', qty: 1, unit_price: 0 });
      renderInvoiceBuilderItems();
    });
    const add3Btn = document.getElementById('btn-inv-add-3-items');
    if (add3Btn) {
      add3Btn.addEventListener('click', () => {
        for (let i = 0; i < 3; i++) {
          Api.HubState.invBuilderItems.push({ description: '', note: '', qty: 1, unit_price: 0 });
        }
        renderInvoiceBuilderItems();
      });
    }
    document.getElementById('inv-b-items-list').addEventListener('input', (e) => {
      const idx = e.target.getAttribute('data-ibi-idx');
      const key = e.target.getAttribute('data-ibi-key');
      if (idx !== null && Api.HubState.invBuilderItems[idx]) {
        const isStr = key === 'description' || key === 'note';
        Api.HubState.invBuilderItems[idx][key] = isStr ? e.target.value : Number(e.target.value);
        if (!isStr) recalcInvoiceBuilder();
      }
    });
    document.getElementById('inv-b-discount').addEventListener('input', recalcInvoiceBuilder);
    document.getElementById('inv-b-tax').addEventListener('input', recalcInvoiceBuilder);

    document.getElementById('btn-save-invoice').addEventListener('click', async function () {
      const builderCard = document.getElementById('dev-invoice-builder-card');
      if (builderCard) U.clearFieldErrors(builderCard);
      U.clearFormErrorSummary('invoice-builder-error');

      const projSel = document.getElementById('inv-b-project');
      const titleInput = document.getElementById('inv-b-title');
      const qrisInput = document.getElementById('inv-b-qris');
      const projId = projSel ? projSel.value : '';
      const title = titleInput ? titleInput.value.trim() : '';
      const qrisVal = qrisInput ? qrisInput.value.trim() : '';

      if (!projId) {
        const msg = 'Pilih kode proyek terlebih dahulu.';
        U.setFieldError(projSel, msg);
        U.renderFormErrorSummary('invoice-builder-error', msg);
        if (projSel) projSel.focus();
        return;
      }
      if (!title) {
        const msg = 'Judul tagihan invoice wajib diisi.';
        U.setFieldError(titleInput, msg);
        U.renderFormErrorSummary('invoice-builder-error', msg);
        if (titleInput) titleInput.focus();
        return;
      }
      if (qrisVal && !U.sanitizeHttpUrl(qrisVal, false)) {
        const advDet = document.getElementById('inv-builder-advanced-details');
        if (advDet) advDet.open = true;
        const msg = 'URL QRIS harus berupa tautan http:// atau https:// yang valid.';
        U.setFieldError(qrisInput, msg);
        U.renderFormErrorSummary('invoice-builder-error', msg);
        if (qrisInput) qrisInput.focus();
        return;
      }
      const validItems = (Api.HubState.invBuilderItems || []).filter(it => String(it.description || '').trim());
      if (!validItems.length) {
        const msg = 'Isi minimal satu rincian item tagihan.';
        U.renderFormErrorSummary('invoice-builder-error', msg);
        return;
      }

      await U.withButtonLock(this, 'Menyimpan...', async () => {
        try {
          const res = await Api.apiCall('adminSaveInvoice', {
            adminToken: Api.getAdminToken(),
            notifyClient: document.getElementById('inv-b-notify-client').checked,
            invoice: {
              invoice_no: document.getElementById('inv-b-no').value.trim(),
              term_code: pendingInvoiceTermCode,
              project_id: projId,
              title,
              issue_date: U.toDateInputIso(document.getElementById('inv-b-issue').value),
              due_date: U.toDateInputIso(document.getElementById('inv-b-due').value),
              items: validItems,
              discount: Number(document.getElementById('inv-b-discount').value) || 0,
              tax_pct: Number(document.getElementById('inv-b-tax').value) || 0,
              status: document.getElementById('inv-b-status').value,
              admin_note: document.getElementById('inv-b-admin-note').value.trim(),
              payment_info: {
                bank: document.getElementById('inv-b-bank').value.trim(),
                account_no: document.getElementById('inv-b-acc').value.trim(),
                holder_name: document.getElementById('inv-b-holder').value.trim(),
                qris_url: qrisVal,
                notes: document.getElementById('inv-b-pay-note').value.trim()
              }
            }
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            renderInvoiceCatalogChips();
            resetInvoiceBuilder();
            openDevInvoiceBuilder(false);
            await loadAdminOverview({ preserveForms: true });
            U.showToast('Invoice ' + res.invoice_no + ' berhasil disimpan.');
          } else {
            const msg = (res && res.error) ? res.error : 'Gagal menyimpan invoice.';
            U.renderFormErrorSummary('invoice-builder-error', msg);
            U.showToast(msg);
          }
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    ['sub-filter-project', 'sub-filter-page', 'sub-filter-mode'].forEach(id => {
      document.getElementById(id).addEventListener('change', renderDevSubmissionsTable);
    });
    document.getElementById('btn-refresh-submissions').addEventListener('click', async function () {
      await U.withButtonLock(this, 'Memuat...', async () => {
        const ok = await loadAdminOverview({ preserveForms: true });
        if (ok) U.showToast('Daftar kiriman diperbarui.');
      });
    });
    async function runSavePageReview(btn, overrideStatus) {
      const statusSel = document.getElementById('rev-modal-status');
      if (overrideStatus && statusSel) statusSel.value = overrideStatus;
      await U.withButtonLock(btn, t('common.saving', 'Menyimpan...'), async () => {
        try {
          const res = await Api.apiCall('adminSetPageReview', {
            adminToken: Api.getAdminToken(),
            projectId: Api.HubState.currentInspectProjectId,
            pageKey: Api.HubState.currentInspectPageKey,
            submissionId: Api.HubState.currentInspectSubId,
            reviewStatus: overrideStatus || (statusSel ? statusSel.value : 'APPROVED'),
            reviewNote: document.getElementById('rev-modal-note').value.trim(),
            notifyClient: document.getElementById('rev-modal-notify').checked
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            U.closeModalAccessible('submission-detail-modal');
            await loadAdminOverview({ preserveForms: true });
            U.showToast(isEn() ? 'Review status updated.' : 'Status peninjauan diperbarui.');
          } else {
            U.showToast((res && res.error) ? res.error : (isEn() ? 'Failed to update status.' : 'Gagal memperbarui status.'));
          }
        } catch (err) {
          U.showToast((isEn() ? 'Connection issue: ' : 'Kendala koneksi: ') + err.message);
        }
      });
    }

    document.getElementById('btn-save-page-review').addEventListener('click', function () {
      runSavePageReview(this, '');
    });

    const quickApproveBtn = document.getElementById('btn-quick-approve-sub');
    if (quickApproveBtn) {
      quickApproveBtn.addEventListener('click', function () {
        runSavePageReview(this, 'APPROVED');
      });
    }

    document.getElementById('bp-edit-select').addEventListener('change', (e) => populateBlueprintEditor(e.target.value));
    document.getElementById('btn-bp-new').addEventListener('click', () => {
      document.getElementById('bp-id').value = '';
      document.getElementById('bp-name').value = '';
      document.getElementById('bp-category').value = '';
      document.getElementById('bp-price').value = 'Ditentukan Setelah Discovery Brief';
      document.getElementById('bp-dp').value = 'DP 50% / Pelunasan 50%';
      document.getElementById('bp-timeline').value = 'Menyesuaikan Hasil Discovery Brief';
      document.getElementById('bp-in-scope').value = '';
      document.getElementById('bp-out-scope').value = '';
      document.getElementById('bp-deliverables').value = '';
      document.getElementById('bp-uat').value = '';
      document.getElementById('bp-golive').value = '';
      document.getElementById('bp-bast').value = '';
      populateJourneyEditor(C.defaultCustomJourney());
      const delBtn = document.getElementById('btn-bp-delete');
      if (delBtn) delBtn.disabled = true;
    });
    ['bp-journey-enabled', 'bp-journey-visibility', 'bp-journey-family', 'bp-journey-family-label',
     'bp-journey-invoice-label', 'bp-journey-routing-q', 'bp-journey-routing-opts', 'bp-journey-stages',
     'bp-journey-documents', 'bp-journey-intake', 'bp-journey-page-labels', 'bp-journey-pricing',
     'bp-journey-maintenance', 'bp-journey-maintenance-label', 'bp-journey-maintenance-note']
      .forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.addEventListener('input', updateJourneyPreview); el.addEventListener('change', updateJourneyPreview); }
      });

    const bpDeleteBtn = document.getElementById('btn-bp-delete');
    if (bpDeleteBtn) {
      bpDeleteBtn.addEventListener('click', () => {
        const bpId = document.getElementById('bp-edit-select').value || document.getElementById('bp-id').value.trim().toUpperCase();
        if (!bpId) { U.showToast('Pilih blueprint yang ingin dihapus.'); return; }
        if (PROTECTED_BLUEPRINTS.indexOf(bpId) !== -1) {
          U.showToast('Blueprint bawaan tidak dapat dihapus.');
          return;
        }
        U.openConfirmModal({
          title: 'Hapus Blueprint ' + bpId,
          desc: 'Blueprint kustom yang dihapus tidak dapat dipulihkan. Penghapusan ditolak bila masih dipakai oleh proyek aktif.',
          okLabel: 'Hapus Blueprint',
          danger: true,
          onConfirm: async () => {
            await U.withButtonLock(bpDeleteBtn, 'Menghapus...', async () => {
              try {
                const res = await Api.apiCall('adminDeleteBlueprint', {
                  adminToken: Api.getAdminToken(),
                  blueprintId: bpId
                }, 'POST');
                if (checkAuthExpiredResponse(res)) return;
                if (res && res.ok) {
                  await loadAdminOverview();
                  U.showToast('Blueprint ' + bpId + ' dihapus.');
                } else {
                  U.showToast((res && res.error) ? res.error : 'Gagal menghapus blueprint.');
                }
              } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
            });
          }
        });
      });
    }

    document.getElementById('btn-save-blueprint').addEventListener('click', async function () {
      const bpPanel = document.getElementById('dev-panel-blueprints');
      if (bpPanel) U.clearFieldErrors(bpPanel);

      const bpIdInput = document.getElementById('bp-id');
      const bpNameInput = document.getElementById('bp-name');
      const bpId = bpIdInput.value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const name = bpNameInput.value.trim();
      if (!bpId) {
        U.setFieldError(bpIdInput, 'Kode Blueprint (ID) wajib diisi.');
        U.showToast('ID Blueprint dan Nama Layanan wajib diisi.');
        bpIdInput.focus();
        return;
      }
      if (!name) {
        U.setFieldError(bpNameInput, 'Nama Layanan wajib diisi.');
        U.showToast('ID Blueprint dan Nama Layanan wajib diisi.');
        bpNameInput.focus();
        return;
      }

      const journey = readJourneyEditor();
      const journeyEnabled = Boolean((document.getElementById('bp-journey-enabled') || {}).checked);
      if (journeyEnabled) {
        const journeyErr = journey ? C.validateCustomJourney(journey)
          : 'Perjalanan kustom minimal 3 tahap, tiap tahap wajib ada judulnya.';
        if (journeyErr) { U.showToast('Belum bisa disimpan: ' + journeyErr); return; }
      }
      const blocks = Array.from(document.querySelectorAll('[data-bp-block]:checked')).map(el => el.getAttribute('data-bp-block'));
      const existingBp = ((Api.HubState.adminOverview && Api.HubState.adminOverview.blueprints) || []).find(b => b.blueprint_id === bpId);
      const existingUatDesign = existingBp && existingBp.checklists && Array.isArray(existingBp.checklists.uat_design)
        ? existingBp.checklists.uat_design
        : C.DEFAULT_BLUEPRINTS[0].checklists.uat_design;

      await U.withButtonLock(this, 'Menyimpan...', async () => {
        try {
          const res = await Api.apiCall('adminSaveBlueprint', {
            adminToken: Api.getAdminToken(),
            blueprint: {
              blueprint_id: bpId,
              name,
              category: document.getElementById('bp-category').value.trim() || 'Custom',
              default_price: document.getElementById('bp-price').value.trim(),
              default_dp_percent: document.getElementById('bp-dp').value.trim(),
              default_timeline: document.getElementById('bp-timeline').value.trim(),
              scope: {
                in_scope: document.getElementById('bp-in-scope').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
                out_scope: document.getElementById('bp-out-scope').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
                deliverables: parseLinesToDeliverables(document.getElementById('bp-deliverables').value, 'MOD'),
                data_block_order: Array.isArray(Api.HubState.bpDataBlocks) ? Api.HubState.bpDataBlocks.map(x => x.key) : blocks,
                custom_journey: journeyEnabled ? journey : undefined
              },
              data_blocks: blocks.length ? blocks : ['brand_identity', 'visual_assets'],
              checklists: {
                uat_design: existingUatDesign,
                uat_cases: parseLinesToUatCases(document.getElementById('bp-uat').value),
                golive: document.getElementById('bp-golive').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
                bast: document.getElementById('bp-bast').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
              }
            }
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            await loadAdminOverview();
            document.getElementById('bp-edit-select').value = res.blueprint_id;
            populateBlueprintEditor(res.blueprint_id);
            U.showToast('Blueprint ' + res.blueprint_id + ' disimpan.');
          } else U.showToast((res && res.error) ? res.error : 'Gagal menyimpan blueprint.');
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    document.getElementById('btn-save-settings').addEventListener('click', async function () {
      const settingsPanel = document.getElementById('dev-panel-settings');
      if (settingsPanel) U.clearFieldErrors(settingsPanel);

      const nameInput = document.getElementById('adm-agency-name');
      const agencyName = nameInput ? nameInput.value.replace(/[\r\n]+/g, ' ').trim() : '';
      if (!agencyName || agencyName.length > 60) {
        U.setFieldError(nameInput, 'Nama studio wajib diisi (maksimal 60 karakter).');
        U.showToast('Nama studio wajib diisi dan maksimal 60 karakter.');
        if (nameInput) nameInput.focus();
        return;
      }

      const newPasscode = document.getElementById('adm-public-req-passcode').value.trim();
      const clearPasscode = document.getElementById('adm-clear-passcode').checked;
      const newTgToken = document.getElementById('adm-tg-token').value.trim();
      const clearTgToken = document.getElementById('adm-clear-tg-token').checked;

      const numberFields = [
        ['adm-max-mb', 1, 15], ['adm-sla-response', 1, 30], ['adm-sla-review', 1, 30],
        ['adm-proposal-validity', 1, 90], ['adm-client-session-hours', 1, 72], ['adm-stale-threshold', 1, 30],
        ['adm-magic-link-days', 1, 30]
      ];
      for (const [fid, lo, hi] of numberFields) {
        const el = document.getElementById(fid);
        const val = Number(el && el.value);
        if (!el || el.value === '' || !Number.isFinite(val) || val < lo || val > hi) {
          U.setFieldError(el, 'Isi angka ' + lo + '-' + hi + '.');
          U.showToast('Angka pengaturan harus diisi dalam rentang yang tertera, tidak boleh kosong.');
          if (el) el.focus();
          return;
        }
      }
      const settingsPayload = {
        AGENCY_NAME: agencyName,
        AGENCY_TAGLINE: document.getElementById('adm-agency-tagline').value.trim(),
        AGENCY_WHATSAPP: document.getElementById('adm-agency-wa').value.trim(),
        SPREADSHEET_URL: document.getElementById('adm-spreadsheet-url') ? document.getElementById('adm-spreadsheet-url').value.trim() : '',
        CLIENT_DOCS_ROOT_FOLDER_ID: document.getElementById('adm-root-drive-id').value.trim(),
        PUBLIC_REQUEST_ENABLED: document.getElementById('adm-public-req-enabled').checked,
        CLEAR_PUBLIC_PASSCODE: clearPasscode,
        ADMIN_EMAIL: document.getElementById('adm-admin-email').value.trim(),
        EMAIL_ENABLED: document.getElementById('adm-email-enabled').checked,
        EMAIL_CLIENT_COPY: document.getElementById('adm-email-client-copy').checked,
        EMAIL_ON_DRAFT: document.getElementById('adm-email-on-draft').checked,
        TELEGRAM_ENABLED: document.getElementById('adm-tg-enabled').checked,
        CLEAR_TELEGRAM_TOKEN: clearTgToken,
        TELEGRAM_CHAT_ID: document.getElementById('adm-tg-chatid').value.trim(),
        TELEGRAM_ON_DRAFT: document.getElementById('adm-tg-on-draft').checked,
        MAX_UPLOAD_MB: document.getElementById('adm-max-mb').value || '15',
        SLA_RESPONSE_BUSINESS_DAYS: document.getElementById('adm-sla-response').value,
        SLA_REVIEW_BUSINESS_DAYS: document.getElementById('adm-sla-review').value,
        PROPOSAL_VALIDITY_DAYS: document.getElementById('adm-proposal-validity').value,
        CLIENT_SESSION_MAX_HOURS: document.getElementById('adm-client-session-hours').value,
        STALE_THRESHOLD_BUSINESS_DAYS: document.getElementById('adm-stale-threshold').value,
        MAGIC_LINK_VALIDITY_DAYS: document.getElementById('adm-magic-link-days').value,
        ADDON_PRICE_WORKSHOP_ONLINE: (document.getElementById('adm-addon-price-workshop_online') || {}).value || '0',
        ADDON_PRICE_WORKSHOP_OFFLINE: (document.getElementById('adm-addon-price-workshop_offline') || {}).value || '0',
        ADDON_PRICE_ASSISTANCE: (document.getElementById('adm-addon-price-assistance') || {}).value || '0',
        ADDON_PRICE_VIDEO_TUTORIALS: (document.getElementById('adm-addon-price-video_tutorials') || {}).value || '0',
        DOCUMENT_ABOUT_ID: (document.getElementById('adm-document-about-id') || {}).value || '',
        DOCUMENT_ABOUT_EN: (document.getElementById('adm-document-about-en') || {}).value || '',
        DOCUMENT_NUMBER_PREFIX: (document.getElementById('adm-document-prefix') || {}).value || 'SA',
        PAYMENT_SAFETY_ID: (document.getElementById('adm-payment-safety-id') || {}).value || '',
        PAYMENT_SAFETY_EN: (document.getElementById('adm-payment-safety-en') || {}).value || '',
        WA_GREETING_NAME_ID: (document.getElementById('adm-wa-greeting-id') || {}).value || '',
        WA_GREETING_NAME_EN: (document.getElementById('adm-wa-greeting-en') || {}).value || '',
        WA_TEMPLATES: collectWaTemplateSettings(),
        DEVELOPER_BANK_JSON: JSON.stringify({
          bank: document.getElementById('adm-bank-name').value.trim(),
          account_no: document.getElementById('adm-bank-acc').value.trim(),
          holder_name: document.getElementById('adm-bank-holder').value.trim(),
          qris_url: document.getElementById('adm-bank-qris').value.trim(),
          notes: document.getElementById('adm-bank-notes').value.trim()
        })
      };
      if (newPasscode && !clearPasscode) settingsPayload.PUBLIC_REQUEST_PASSCODE = newPasscode;
      if (newTgToken && !clearTgToken) settingsPayload.TELEGRAM_BOT_TOKEN = newTgToken;

      const prevOverviewSettings = (Api.HubState.adminOverview && Api.HubState.adminOverview.settings) || {};
      const prevStudioWa = String(prevOverviewSettings.AGENCY_WHATSAPP || '').trim();
      const prevProjectsSnapshot = ((Api.HubState.adminOverview && Api.HubState.adminOverview.projects) || []).slice();

      await U.withButtonLock(this, 'Menyimpan...', async () => {
        try {
          const res = await Api.apiCall('adminSaveSettings', {
            adminToken: Api.getAdminToken(),
            settings: settingsPayload
          }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          if (res && res.ok) {
            // Setting durasi global yang baru disimpan menang atas
            // pilihan per proyek lama, supaya tidak bingung dua kontrol.
            Object.keys(magicValidities).forEach(k => delete magicValidities[k]);
            try { localStorage.removeItem(DEV_MAGIC_VALIDITY_KEY); } catch (e) {}
            const validityEl = document.getElementById('adm-magic-validity');
            if (validityEl) delete validityEl.dataset.projectId;
            U.applyStudioBranding(res.agency_name || agencyName, settingsPayload.AGENCY_TAGLINE);
            const nextWa = String(settingsPayload.AGENCY_WHATSAPP || '').trim();
            if (!res.studio_wa_synced && nextWa && nextWa !== prevStudioWa) {
              for (let i = 0; i < prevProjectsSnapshot.length; i++) {
                const pr = prevProjectsSnapshot[i];
                const curCom = Object.assign({}, pr.commercial || {});
                const curWa = String(curCom.developer_contact || '').trim();
                if (!curWa || curWa === '6281234567890' || (prevStudioWa && curWa === prevStudioWa)) {
                  curCom.developer_contact = nextWa;
                  try {
                    await Api.apiCall('adminSaveProject', {
                      adminToken: Api.getAdminToken(),
                      project: { project_id: pr.project_id, commercial: curCom }
                    }, 'POST');
                  } catch (e) { }
                }
              }
            }
            await loadAdminOverview();
            U.showToast('Pengaturan studio disimpan.');
          } else U.showToast((res && res.error) ? res.error : 'Gagal menyimpan pengaturan.');
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    const changePwdBtn = document.getElementById('btn-change-admin-password');
    if (changePwdBtn) {
      changePwdBtn.addEventListener('click', async function () {
        const curEl = document.getElementById('adm-pwd-current');
        const newEl = document.getElementById('adm-pwd-new');
        const confEl = document.getElementById('adm-pwd-confirm');
        [curEl, newEl, confEl].forEach(el => {
          if (el && el.closest('.field')) U.clearFieldErrors(el.closest('.field'));
        });

        const curPwd = curEl ? curEl.value : '';
        const newPwd = newEl ? newEl.value : '';
        const confPwd = confEl ? confEl.value : '';

        if (!curPwd) {
          U.setFieldError(curEl, 'Password saat ini wajib diisi.');
          if (curEl) curEl.focus();
          return;
        }
        if (newPwd.length < 10) {
          U.setFieldError(newEl, 'Password baru minimal 10 karakter.');
          if (newEl) newEl.focus();
          return;
        }
        if (newPwd !== confPwd) {
          U.setFieldError(confEl, 'Konfirmasi password baru tidak cocok.');
          if (confEl) confEl.focus();
          return;
        }

        await U.withButtonLock(this, 'Memperbarui...', async () => {
          try {
            const res = await Api.apiCall('adminChangePassword', {
              adminToken: Api.getAdminToken(),
              currentPassword: curPwd,
              newPassword: newPwd
            }, 'POST');
            if (checkAuthExpiredResponse(res)) return;
            if (res && res.ok) {
              if (res.adminToken) Api.setAdminToken(res.adminToken);
              curEl.value = '';
              newEl.value = '';
              confEl.value = '';
              U.showToast('Password pengembang berhasil diperbarui.');
            } else {
              U.showToast((res && res.error) ? res.error : 'Gagal memperbarui password.');
            }
          } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
        });
      });
    }

    document.getElementById('btn-test-email').addEventListener('click', async function () {
      await U.withButtonLock(this, 'Mengirim...', async () => {
        try {
          const res = await Api.apiCall('adminTestNotification', { adminToken: Api.getAdminToken(), channel: 'email' }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          U.showToast(res && res.ok ? 'Email uji terkirim ke ' + (res.target || 'admin') : 'Status uji email: ' + ((res && res.status) || 'gagal'));
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    document.getElementById('btn-test-tg').addEventListener('click', async function () {
      await U.withButtonLock(this, 'Mengirim...', async () => {
        try {
          const res = await Api.apiCall('adminTestNotification', { adminToken: Api.getAdminToken(), channel: 'telegram' }, 'POST');
          if (checkAuthExpiredResponse(res)) return;
          U.showToast(res && res.ok ? 'Pesan uji Telegram berhasil dikirim.' : 'Status uji Telegram: ' + ((res && res.status) || 'gagal'));
        } catch (err) { U.showToast('Kendala koneksi: ' + err.message); }
      });
    });

    document.getElementById('btn-save-gas-url').addEventListener('click', async function () {
      const gasInput = document.getElementById('adm-gas-url');
      if (gasInput && gasInput.closest('.card-subtle')) U.clearFieldErrors(gasInput.closest('.card-subtle'));
      const val = gasInput ? gasInput.value.trim() : '';
      if (val && !Api.isValidGasUrl(val)) {
        U.setFieldError(gasInput, 'URL GAS harus diawali https://script.google.com/macros/s/ dan diakhiri /exec.');
        U.showToast('Format URL Web App GAS tidak valid.');
        if (gasInput) gasInput.focus();
        return;
      }
      const defGasUrl = String(C.DEFAULT_PORTAL_API_URL || '').trim();
      if (val && defGasUrl && val !== defGasUrl) {
        U.showToast('Endpoint GAS produksi dikunci oleh konfigurasi portal (config.js).');
        return;
      }
      if (val && val !== defGasUrl) {
        localStorage.setItem(C.LOCAL_API_URL_KEY, val);
      } else {
        localStorage.removeItem(C.LOCAL_API_URL_KEY);
      }
      await U.withButtonLock(this, 'Menguji...', async () => {
        try {
          const ping = await Api.apiCall('ping', {}, 'GET');
          if (Api.isForcedMockMode()) {
            U.showToast('URL disimpan, namun ?api=mock di alamat halaman sedang memaksa mode simulasi lokal.');
          } else if (ping && ping.ok) {
            U.showToast(Api.HubState.isLiveApi
              ? ('Koneksi GAS aktif (v' + (ping.backend_version || C.APP_VERSION) + ').')
              : 'Mode simulasi lokal aktif (URL GAS kosong).');
          } else {
            U.showToast('URL disimpan (mode lokal).');
          }
          await loadAdminOverview({ preserveForms: true });
        } catch (err) {
          U.showToast('Koneksi GAS gagal: ' + err.message);
        }
      });
    });

    renderInvoiceCatalogChips();
    resetInvoiceBuilder();

    const globalSearchEl = document.getElementById('dev-global-search-input');
    const clearSearchBtn = document.getElementById('btn-dev-search-clear');
    const globalResultsEl = document.getElementById('dev-global-search-results');
    if (globalSearchEl) {
      globalSearchEl.addEventListener('input', renderGlobalDevSearchResults);
    }
    if (clearSearchBtn && globalSearchEl) {
      clearSearchBtn.addEventListener('click', () => {
        globalSearchEl.value = '';
        renderGlobalDevSearchResults();
        globalSearchEl.focus();
      });
    }
    if (globalResultsEl) {
      globalResultsEl.addEventListener('click', (e) => {
        const hitBtn = e.target.closest('[data-search-type]');
        if (!hitBtn) return;
        const hitType = hitBtn.getAttribute('data-search-type');
        const hitId = hitBtn.getAttribute('data-search-id');
        const hitPid = hitBtn.getAttribute('data-search-pid');
        if (hitType === 'project') {
          const filterSel = document.getElementById('adm-proj-filter');
          if (filterSel) filterSel.value = 'ALL';
          const projSearch = document.getElementById('adm-proj-search');
          if (projSearch) projSearch.value = '';
          devExplicitProjectId = hitId;
          syncProjectDropdowns(hitId);
          populateAdminProjectForm(hitId);
          populateDevMilestonesForm(hitId);
          switchDevTab('dev-projects');
        } else if (hitType === 'invoice') {
          const invFilter = document.getElementById('inv-filter-project');
          if (invFilter) invFilter.value = hitPid || '';
          const invSearch = document.getElementById('inv-search-input');
          if (invSearch) invSearch.value = '';
          renderDevInvoicesTable();
          switchDevTab('dev-invoices');
          const editBtn = document.querySelector('[data-inv-edit="' + CSS.escape(hitId) + '"]');
          if (editBtn) editBtn.click();
        } else if (hitType === 'lead') {
          switchDevTab('dev-leads');
          const leadFilter = document.getElementById('lead-filter-status');
          if (leadFilter && leadFilter.value) {
            leadFilter.value = '';
            renderLeadsAndInvitesTables();
          }
          const inspBtn = document.querySelector('[data-inspect-lead="' + CSS.escape(hitId) + '"]');
          if (inspBtn) inspBtn.click();
        }
      });
    }

    const admProjSearchEl = document.getElementById('adm-proj-search');
    if (admProjSearchEl) {
      admProjSearchEl.addEventListener('input', () => {
        const nextPid = refreshAdminProjectSelect(devExplicitProjectId);
        populateAdminProjectForm(nextPid);
        populateDevMilestonesForm(nextPid);
      });
    }

    const invSearchEl = document.getElementById('inv-search-input');
    if (invSearchEl) {
      invSearchEl.addEventListener('input', renderDevInvoicesTable);
    }

    const refreshDevDynamic = () => {
      const devView = document.getElementById('developer-workspace-view');
      if (!devView || devView.classList.contains('hidden')) return;
      renderInvoiceCatalogChips();
      renderInvoiceBuilderItems();
      const invProjEl = document.getElementById('inv-b-project');
      renderInvoiceProjectBalance(invProjEl ? invProjEl.value : '');
      refreshAdminProjectSelect(devExplicitProjectId);
      const admProjEl = document.getElementById('adm-project-select');
      populateAdminProjectForm(admProjEl ? admProjEl.value : '');
      populateDevMilestonesForm(admProjEl ? admProjEl.value : '');
      if (Api.HubState.adminOverview) {
        renderGlobalDevSearchResults();
        renderQueueSummary();
        renderLeadsAndInvitesTables();
        renderDevInvoicesTable();
        renderDevSubmissionsTable();
        renderDevKerja();
      }
    };
    global.addEventListener('agencyhub:lang-changed', refreshDevDynamic);
    global.addEventListener('agencyhub:currency-changed', refreshDevDynamic);
  }

  global.AgencyHubDev = {
    openDevLoginModal,
    bindDevEvents
  };
})(window);
