/**
 * Stage 0: Project Request & Discovery Brief (Hybrid Access: Public Link + Private Invite).
 */

(function (global) {
  const C = global.AgencyHubConfig;
  const U = global.AgencyHubUtils;
  const Api = global.AgencyHubApi;

  const DRAFT_PREFIX = 'agency_hub_intake_draft_';

  function getIntakeDraftKey() {
    return DRAFT_PREFIX + (Api.HubState.inviteToken || Api.HubState.inviteCode || 'PUBLIC');
  }

  function showIntakeFormError(msg) {
    if (msg) U.renderFormErrorSummary('intake-form-error', msg);
    else U.clearFormErrorSummary('intake-form-error');
  }

  function renderIntakeStep() {
    const step = Api.HubState.intakeStep || 1;
    document.querySelectorAll('[data-intake-step]').forEach(btn => {
      const s = parseInt(btn.getAttribute('data-intake-step'), 10);
      const active = s === step;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.setAttribute('tabindex', active ? '0' : '-1');
    });
    document.querySelectorAll('.intake-step-panel').forEach(panel => {
      const s = parseInt(panel.getAttribute('data-intake-panel'), 10);
      panel.classList.toggle('hidden', s !== step);
    });
    const prevBtn = document.getElementById('btn-intake-prev');
    const nextBtn = document.getElementById('btn-intake-next');
    const submitBtn = document.getElementById('btn-intake-submit');
    if (prevBtn) prevBtn.classList.toggle('hidden', step <= 1);
    if (nextBtn) nextBtn.classList.toggle('hidden', step >= 3);
    if (submitBtn) submitBtn.classList.toggle('hidden', step < 3);
  }

  function renderAttachmentsList() {
    const wrap = document.getElementById('intake-attachments-list');
    if (!wrap) return;
    const list = Api.HubState.intakeAttachments || [];
    if (!list.length) {
      U.renderEmptyState(wrap, {
        illus: 'empty',
        title: 'Belum ada lampiran pendukung',
        desc: 'Unggah dokumen penjelasan, sketsa, atau PDF pendukung bila diperlukan.'
      });
      return;
    }
    wrap.innerHTML = list.map((att, idx) =>
      '<div class="switch-row" style="margin-bottom:6px;">' +
        '<div><strong>' + U.escapeHtml(att.file_name || 'Lampiran') + '</strong>' +
          '<div class="hint">' + U.escapeHtml(att.mime_type || '-') +
          (att.uploaded_at ? ' | ' + U.escapeHtml(att.uploaded_at) : '') +
          ' | Status: Tersimpan di Drive</div>' +
        '</div>' +
        '<div class="actions-row">' +
          '<button type="button" class="btn btn-sm btn-danger" data-rm-intake-att="' + idx + '">Hapus</button>' +
        '</div>' +
      '</div>'
    ).join('');
  }

  function renderBlueprintsSelect(blueprints, selectedId) {
    const sel = document.getElementById('req-blueprint-id');
    const hintEl = document.getElementById('req-blueprint-hint');
    if (!sel) return;
    const list = Array.isArray(blueprints) && blueprints.length ? blueprints : C.DEFAULT_BLUEPRINTS;
    sel.innerHTML = list.map(bp =>
      '<option value="' + U.escapeHtml(bp.blueprint_id) + '">' + U.escapeHtml(bp.name) + ' (' + U.escapeHtml(bp.default_price) + ')</option>'
    ).join('');
    if (selectedId && list.some(b => b.blueprint_id === selectedId)) sel.value = selectedId;

    const updateHint = () => {
      const cur = list.find(b => b.blueprint_id === sel.value);
      if (hintEl && cur) {
        hintEl.textContent = 'Perkiraan biaya paket: ' + cur.default_price + ' | Perkiraan waktu: ' + cur.default_timeline;
      }
    };
    sel.onchange = updateHint;
    updateHint();
  }

  function collectIntakeFields() {
    const bpSel = document.getElementById('req-blueprint-id');
    const optText = bpSel && bpSel.selectedOptions[0] ? bpSel.selectedOptions[0].textContent : '';
    return {
      clientName: document.getElementById('req-client-name').value.trim(),
      companyName: document.getElementById('req-company-name').value.trim(),
      clientEmail: document.getElementById('req-client-email').value.trim(),
      clientWa: document.getElementById('req-client-wa').value.trim(),
      blueprintId: bpSel ? bpSel.value : 'COMPANY_PROFILE',
      projectType: document.getElementById('req-project-type').value.trim() || optText,
      industry: document.getElementById('req-industry').value.trim(),
      goals: document.getElementById('req-goals').value.trim(),
      briefSummary: document.getElementById('req-brief-summary').value.trim(),
      budgetRange: document.getElementById('req-budget-range').value,
      targetDeadline: document.getElementById('req-target-deadline').value.trim(),
      referenceUrls: document.getElementById('req-reference-urls').value.trim(),
      existingDomain: document.getElementById('req-existing-domain').value.trim()
    };
  }

  function applyIntakeDraft(d) {
    if (!d || typeof d !== 'object') return;
    const map = {
      'req-client-name': d.clientName,
      'req-company-name': d.companyName,
      'req-client-email': d.clientEmail,
      'req-client-wa': d.clientWa,
      'req-project-type': d.projectType,
      'req-industry': d.industry,
      'req-goals': d.goals,
      'req-brief-summary': d.briefSummary,
      'req-budget-range': d.budgetRange,
      'req-target-deadline': d.targetDeadline,
      'req-reference-urls': d.referenceUrls,
      'req-existing-domain': d.existingDomain
    };
    Object.keys(map).forEach(id => {
      const el = document.getElementById(id);
      if (el && map[id] !== undefined && map[id] !== '') el.value = map[id];
    });
    if (d.blueprintId) {
      const bpEl = document.getElementById('req-blueprint-id');
      if (bpEl && Array.from(bpEl.options).some(o => o.value === d.blueprintId)) {
        bpEl.value = d.blueprintId;
        bpEl.dispatchEvent(new Event('change'));
      }
    }
    if (Array.isArray(d.attachments)) {
      Api.HubState.intakeAttachments = d.attachments;
      renderAttachmentsList();
    }
  }

  let draftTimer = null;
  function scheduleIntakeDraftSave() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try {
        const data = Object.assign(collectIntakeFields(), { attachments: Api.HubState.intakeAttachments });
        sessionStorage.setItem(getIntakeDraftKey(), JSON.stringify(data));
      } catch (e) { }
    }, 500);
  }

  function validateStepOne() {
    const form = document.getElementById('project-request-form');
    U.clearFieldErrors(form);
    showIntakeFormError('');
    const f = collectIntakeFields();
    let firstBad = null;
    if (!f.clientName) {
      firstBad = U.setFieldError('req-client-name', 'Nama lengkap penanggung jawab wajib diisi.');
    }
    if (!f.clientWa) {
      const el = U.setFieldError('req-client-wa', 'Nomor WhatsApp aktif wajib diisi.');
      if (!firstBad) firstBad = el;
    }
    if (firstBad) {
      showIntakeFormError('Lengkapi identitas dan kontak wajib pada Langkah 1 sebelum melanjutkan.');
      if (typeof firstBad.focus === 'function') firstBad.focus();
      return false;
    }
    return true;
  }

  function showIntakeGate(illusName, title, desc, showRetry) {
    U.cloneIllusTemplate(illusName, 'intake-gate-illus');
    document.getElementById('intake-gate-box').classList.remove('hidden');
    document.getElementById('intake-gate-title').textContent = title;
    document.getElementById('intake-gate-desc').textContent = desc;
    const retryBtn = document.getElementById('btn-retry-intake');
    if (retryBtn) retryBtn.classList.toggle('hidden', !showRetry);
  }

  async function loadIntakeView(inviteToken) {
    Api.HubState.inviteToken = String(inviteToken || '').trim();
    Api.HubState.inviteCode = '';
    document.getElementById('intake-request-view').classList.remove('hidden');
    document.getElementById('client-workspace-view').classList.add('hidden');
    document.getElementById('developer-workspace-view').classList.add('hidden');
    document.getElementById('dev-preview-return-bar').classList.add('hidden');

    document.getElementById('intake-loading').classList.remove('hidden');
    document.getElementById('intake-form-card').classList.add('hidden');
    document.getElementById('intake-gate-box').classList.add('hidden');
    document.getElementById('intake-passcode-box').classList.add('hidden');
    document.getElementById('intake-invite-banner').classList.add('hidden');
    document.getElementById('intake-success-card').classList.add('hidden');
    U.clearFormErrorSummary('intake-passcode-err');
    showIntakeFormError('');
    U.setSyncBadge('Memuat...', 'sync-saving');

    try {
      const res = await Api.apiCall('getRequestConfig', {
        inviteToken: Api.HubState.inviteToken,
        intakeToken: Api.getIntakeToken()
      }, 'POST');
      document.getElementById('intake-loading').classList.add('hidden');

      if (!res || !res.ok) {
        if (res && res.authExpired) Api.setIntakeToken('');
        U.applyStudioBranding(res && res.agency_name, res && res.agency_tagline);
        const title = (res && res.inviteUsed)
          ? 'Undangan Sudah Digunakan'
          : ((res && res.inviteInvalid) ? 'Undangan Tidak Berlaku' : 'Formulir Tidak Tersedia');
        const desc = (res && res.error) ? res.error : 'Halaman permintaan proyek sedang ditutup.';
        showIntakeGate('error', title, desc, false);
        U.setSyncBadge('Tertutup', 'sync-warn');
        return;
      }

      Api.HubState.requestConfig = res;
      U.applyStudioBranding(res.agency_name, res.agency_tagline);
      U.setSyncBadge(Api.HubState.isLiveApi ? 'Terhubung' : 'Mode Simulasi Lokal', Api.HubState.isLiveApi ? 'sync-live' : 'sync-local');

      if (!res.public_request_enabled && !res.invite) {
        showIntakeGate(
          'empty',
          'Formulir Permintaan Ditutup Sementara',
          'Silakan hubungi tim pengembang untuk mendapatkan link undangan khusus proyek Anda.',
          false
        );
        return;
      }

      if (res.requires_passcode && !res.passcode_verified) {
        if (res.authExpired) {
          Api.setIntakeToken('');
          U.renderFormErrorSummary('intake-passcode-err', 'Sesi kode akses telah berakhir. Masukkan ulang kode akses formulir.');
        }
        document.getElementById('intake-passcode-box').classList.remove('hidden');
        document.getElementById('intake-form-card').classList.add('hidden');
        return;
      }

      document.getElementById('intake-passcode-box').classList.add('hidden');
      document.getElementById('intake-form-card').classList.remove('hidden');

      const invBanner = document.getElementById('intake-invite-banner');
      if (res.invite) {
        Api.HubState.inviteCode = res.invite.invite_code || '';
        invBanner.classList.remove('hidden');
        document.getElementById('intake-invite-meta').textContent =
          'Undangan untuk ' + (res.invite.prospect_name || 'Calon Klien') +
          (res.invite.custom_note ? ' | Catatan: ' + res.invite.custom_note : '');
        if (res.invite.prospect_name && !document.getElementById('req-client-name').value) {
          document.getElementById('req-client-name').value = res.invite.prospect_name;
        }
        if (res.invite.prospect_email && !document.getElementById('req-client-email').value) {
          document.getElementById('req-client-email').value = res.invite.prospect_email;
        }
        if (res.invite.prospect_wa && !document.getElementById('req-client-wa').value) {
          document.getElementById('req-client-wa').value = res.invite.prospect_wa;
        }
      } else {
        invBanner.classList.add('hidden');
      }

      const selectedBp = (res.invite && res.invite.preset_blueprint_id) ? res.invite.preset_blueprint_id : 'COMPANY_PROFILE';
      renderBlueprintsSelect(res.blueprints, selectedBp);

      try {
        const savedDraft = sessionStorage.getItem(getIntakeDraftKey());
        if (savedDraft) applyIntakeDraft(JSON.parse(savedDraft));
      } catch (e) { }

      Api.HubState.intakeStep = 1;
      renderIntakeStep();
      renderAttachmentsList();
    } catch (err) {
      document.getElementById('intake-loading').classList.add('hidden');
      U.applyStudioBranding();
      showIntakeGate(
        'error',
        'Koneksi Gagal',
        'Gagal memuat konfigurasi formulir (' + err.message + ').',
        true
      );
      U.setSyncBadge('Koneksi Gagal', 'sync-err');
    }
  }

  function bindIntakeEvents() {
    const form = document.getElementById('project-request-form');
    if (!form) return;

    form.addEventListener('input', (e) => {
      if (e.target && e.target.getAttribute('aria-invalid') === 'true') {
        e.target.removeAttribute('aria-invalid');
        const wrap = e.target.closest('.field');
        const err = wrap && wrap.querySelector('.field-error');
        if (err) err.remove();
      }
      scheduleIntakeDraftSave();
    });
    form.addEventListener('change', scheduleIntakeDraftSave);

    const stepperWrap = document.querySelector('.stepper-wrap');
    if (stepperWrap) {
      stepperWrap.addEventListener('keydown', (e) => {
        const tabs = Array.from(stepperWrap.querySelectorAll('[data-intake-step]'));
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
          const targetStep = parseInt(tabs[nextIdx].getAttribute('data-intake-step'), 10) || 1;
          if (targetStep > 1 && Api.HubState.intakeStep === 1 && !validateStepOne()) return;
          Api.HubState.intakeStep = targetStep;
          renderIntakeStep();
          tabs[nextIdx].focus();
        }
      });
    }

    document.querySelectorAll('[data-intake-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetStep = parseInt(btn.getAttribute('data-intake-step'), 10) || 1;
        if (targetStep > 1 && Api.HubState.intakeStep === 1 && !validateStepOne()) return;
        Api.HubState.intakeStep = targetStep;
        renderIntakeStep();
      });
    });

    document.getElementById('btn-intake-prev').addEventListener('click', () => {
      if (Api.HubState.intakeStep > 1) {
        Api.HubState.intakeStep--;
        renderIntakeStep();
      }
    });

    document.getElementById('btn-intake-next').addEventListener('click', () => {
      if (Api.HubState.intakeStep === 1 && !validateStepOne()) return;
      if (Api.HubState.intakeStep < 3) {
        Api.HubState.intakeStep++;
        renderIntakeStep();
      }
    });

    const retryBtn = document.getElementById('btn-retry-intake');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => loadIntakeView(Api.HubState.inviteToken));
    }

    const passcodeForm = document.getElementById('form-intake-passcode');
    if (passcodeForm) {
      passcodeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        U.clearFieldErrors(passcodeForm);
        U.clearFormErrorSummary('intake-passcode-err');

        const inputEl = document.getElementById('input-intake-passcode');
        const code = inputEl ? inputEl.value.trim() : '';
        if (!code) {
          const bad = U.setFieldError('input-intake-passcode', 'Masukkan kode akses terlebih dahulu.');
          if (bad && typeof bad.focus === 'function') bad.focus();
          return;
        }

        const unlockBtn = document.getElementById('btn-unlock-intake-passcode');
        await U.withButtonLock(unlockBtn, 'Memverifikasi...', async () => {
          try {
            const res = await Api.apiCall('verifyRequestPasscode', { passcode: code }, 'POST');
            if (!res || !res.ok) {
              U.renderFormErrorSummary('intake-passcode-err', (res && res.error) ? res.error : 'Kode akses formulir tidak sesuai.');
              return;
            }
            Api.setIntakeToken(res.intakeToken || '');
            if (inputEl) inputEl.value = '';
            await loadIntakeView(Api.HubState.inviteToken);
          } catch (err) {
            U.renderFormErrorSummary('intake-passcode-err', 'Gagal memverifikasi kode akses: ' + err.message);
          }
        });
      });
    }

    document.getElementById('btn-upload-req-attachment').addEventListener('click', async function () {
      const input = document.getElementById('req-attachment-file');
      const file = input.files && input.files[0];
      const maxMb = (Api.HubState.requestConfig && Api.HubState.requestConfig.max_upload_mb) || 5;
      const check = U.validateFileForUpload(file, maxMb);
      if (!check.ok) {
        U.showToast(check.error);
        return;
      }

      const submitBtn = document.getElementById('btn-intake-submit');
      if (submitBtn) submitBtn.disabled = true;
      try {
        await U.withButtonLock(this, 'Mengunggah...', async () => {
          try {
            const compressed = await U.compressFileForUpload(file, 1200, maxMb);
            const f = collectIntakeFields();
            const res = await Api.apiCall('uploadRequestAttachment', {
              inviteToken: Api.HubState.inviteToken,
              intakeToken: Api.getIntakeToken(),
              clientName: f.companyName || f.clientName || 'Prospek',
              fileName: compressed.fileName,
              mimeType: compressed.mimeType,
              base64Data: compressed.base64Data
            }, 'POST');
            if (!res || !res.ok) {
              if (res && res.authExpired) {
                Api.setIntakeToken('');
                U.showToast(res.error || 'Sesi formulir berakhir. Masukkan ulang kode akses.');
                await loadIntakeView(Api.HubState.inviteToken);
                return;
              }
              U.showToast((res && res.error) ? res.error : 'Gagal mengunggah berkas.');
              return;
            }
            Api.HubState.intakeAttachments.push({
              drive_file_id: res.drive_file_id || '',
              file_name: res.file_name || compressed.fileName,
              mime_type: res.mime_type || compressed.mimeType,
              uploaded_at: res.uploaded_at || ''
            });
            input.value = '';
            renderAttachmentsList();
            scheduleIntakeDraftSave();
            U.showToast('Lampiran disimpan ke Google Drive.');
          } catch (err) {
            U.showToast('Kendala unggah lampiran: ' + err.message);
          }
        });
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    document.getElementById('intake-attachments-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rm-intake-att]');
      if (!btn) return;
      const idx = parseInt(btn.getAttribute('data-rm-intake-att'), 10);
      Api.HubState.intakeAttachments.splice(idx, 1);
      renderAttachmentsList();
      scheduleIntakeDraftSave();
    });

    document.getElementById('btn-intake-submit').addEventListener('click', async function () {
      U.clearFieldErrors(form);
      showIntakeFormError('');
      const f = collectIntakeFields();
      let errStep = 0;
      let firstBad = null;

      if (!f.clientName) {
        firstBad = U.setFieldError('req-client-name', 'Nama lengkap penanggung jawab wajib diisi.');
        errStep = 1;
      }
      if (!f.clientWa) {
        const el = U.setFieldError('req-client-wa', 'Nomor WhatsApp aktif wajib diisi.');
        if (!firstBad) { firstBad = el; errStep = 1; }
      }
      if (!f.briefSummary) {
        const el = U.setFieldError('req-brief-summary', 'Ringkasan kebutuhan proyek wajib diisi.');
        if (!firstBad) { firstBad = el; errStep = 2; }
      }

      if (firstBad) {
        if (errStep && Api.HubState.intakeStep !== errStep) {
          Api.HubState.intakeStep = errStep;
          renderIntakeStep();
        }
        showIntakeFormError('Mohon lengkapi kolom wajib yang ditandai sebelum mengirim permintaan.');
        if (typeof firstBad.focus === 'function') firstBad.focus();
        return;
      }

      const uploadBtn = document.getElementById('btn-upload-req-attachment');
      if (uploadBtn) uploadBtn.disabled = true;
      try {
        await U.withButtonLock(this, 'Mengirim...', async () => {
          try {
            const res = await Api.apiCall('submitProjectRequest', {
              inviteToken: Api.HubState.inviteToken,
              intakeToken: Api.getIntakeToken(),
              clientName: f.clientName,
              companyName: f.companyName,
              clientEmail: f.clientEmail,
              clientWa: f.clientWa,
              blueprintId: f.blueprintId,
              projectType: f.projectType,
              budgetRange: f.budgetRange,
              targetDeadline: f.targetDeadline,
              briefSummary: f.briefSummary,
              attachments: Api.HubState.intakeAttachments,
              payload: {
                industry: f.industry,
                goals: f.goals,
                reference_urls: f.referenceUrls,
                existing_domain: f.existingDomain
              }
            }, 'POST');

            if (!res || !res.ok) {
              if (res && res.authExpired) {
                Api.setIntakeToken('');
                U.showToast(res.error || 'Sesi kode akses berakhir. Masukkan ulang kode akses.');
                await loadIntakeView(Api.HubState.inviteToken);
                return;
              }
              showIntakeFormError((res && res.error) ? res.error : 'Gagal mengirim permintaan proyek.');
              return;
            }

            clearTimeout(draftTimer);
            try { sessionStorage.removeItem(getIntakeDraftKey()); } catch (e) { }
            U.cloneIllusTemplate('success', 'intake-success-illus');
            document.getElementById('intake-form-card').classList.add('hidden');
            document.getElementById('intake-success-card').classList.remove('hidden');
            document.getElementById('intake-ticket-id').textContent = res.request_id;
            document.getElementById('intake-ticket-summary').textContent =
              'Layanan: ' + f.projectType + ' | Perkiraan Anggaran: ' + (f.budgetRange || '-') + ' | Target: ' + (f.targetDeadline || '-');

            const studioName = res.agency_name || (Api.HubState.requestConfig && Api.HubState.requestConfig.agency_name) || C.DEFAULT_AGENCY_NAME;
            const waBtn = document.getElementById('btn-intake-wa-confirm');
            const devWa = String(res.agency_whatsapp || (Api.HubState.requestConfig && Api.HubState.requestConfig.agency_whatsapp) || '').replace(/[^0-9]/g, '');
            const waMsg = 'Halo ' + studioName + ', saya ' + f.clientName + (f.companyName ? ' (' + f.companyName + ')' : '') + ' baru saja mengirim permintaan proyek (' + res.request_id + ') untuk layanan ' + f.projectType + '. Mohon ditindaklanjuti ya.';
            const waHref = devWa ? ('https://wa.me/' + devWa + '?text=' + encodeURIComponent(waMsg)) : ('https://wa.me/?text=' + encodeURIComponent(waMsg));
            waBtn.href = U.sanitizeHttpUrl(waHref) || '#';
            U.showToast('Permintaan proyek ' + res.request_id + ' berhasil dikirim.');
          } catch (err) {
            showIntakeFormError('Kendala koneksi saat mengirim: ' + err.message);
          }
        });
      } finally {
        if (uploadBtn) uploadBtn.disabled = false;
      }
    });

    document.getElementById('btn-intake-new-another').addEventListener('click', () => {
      clearTimeout(draftTimer);
      try { sessionStorage.removeItem(getIntakeDraftKey()); } catch (e) { }
      document.getElementById('project-request-form').reset();
      Api.HubState.inviteToken = '';
      Api.HubState.inviteCode = '';
      Api.HubState.intakeAttachments = [];
      Api.HubState.intakeStep = 1;
      document.getElementById('intake-invite-banner').classList.add('hidden');
      loadIntakeView('');
    });
  }

  global.AgencyHubIntake = {
    loadIntakeView,
    bindIntakeEvents
  };
})(window);
