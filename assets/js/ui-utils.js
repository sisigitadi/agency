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

  // Angka klien aktif (SLA, masa berlaku proposal, sesi, stale) dari
  // pengaturan pengembang; sumber bisa payload client_numbers atau
  // settings overview. Selalu clamp + fallback default config.
  function clientNumbers(source) {
    const C = global.AgencyHubConfig || {};
    const d = C.DEFAULT_CLIENT_NUMBERS || {};
    const src = (source && (source.client_numbers || source)) || {};
    const pick = (snake, upper, fallback, min, max) => {
      const raw = src[snake] !== undefined ? src[snake] : src[upper];
      const n = Math.round(Number(raw));
      if (!Number.isFinite(n) || (n === 0 && min > 0)) return fallback;
      return Math.max(min, Math.min(max, n));
    };
    return {
      sla_response_business_days: pick('sla_response_business_days', 'SLA_RESPONSE_BUSINESS_DAYS', d.sla_response_business_days || 1, 1, 30),
      sla_review_business_days: pick('sla_review_business_days', 'SLA_REVIEW_BUSINESS_DAYS', d.sla_review_business_days || 1, 1, 30),
      proposal_validity_days: pick('proposal_validity_days', 'PROPOSAL_VALIDITY_DAYS', d.proposal_validity_days || 14, 1, 90),
      client_session_max_hours: pick('client_session_max_hours', 'CLIENT_SESSION_MAX_HOURS', d.client_session_max_hours || 12, 1, 72),
      stale_threshold_business_days: pick('stale_threshold_business_days', 'STALE_THRESHOLD_BUSINESS_DAYS', d.stale_threshold_business_days ?? 1, 0, 30),
      magic_link_validity_days: pick('magic_link_validity_days', 'MAGIC_LINK_VALIDITY_DAYS', d.magic_link_validity_days || 2, 1, 30)
    };
  }


  // --- Paket panduan & add-on (r190) ---
  function addonCatalog() {
    const C = global.AgencyHubConfig || {};
    return Array.isArray(C.ADDON_CATALOG) ? C.ADDON_CATALOG : [];
  }
  function normalizeAddonOffer(raw, settings) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const items = {};
    addonCatalog().forEach(def => {
      const it = (src.items && src.items[def.key]) || {};
      const price = Math.max(0, Math.round(Number(it.price) ||
        Number(settings && settings[def.setting]) || 0));
      items[def.key] = { offered: Boolean(it.offered), price };
    });
    const selected = (Array.isArray(src.selected) ? src.selected : [])
      .filter(k => items[k] && items[k].offered);
    return {
      // Proyek lama tanpa addon_offer: tidak ditawarkan, tidak ada
      // utang tahap (Croosfaith tidak berubah). Developer menyalakan
      // per proyek; proyek baru form-nya tercentang panduan gratis.
      configured: Boolean(src.configured),
      guide_included: Boolean(src.guide_included),
      items, selected,
      selected_at: String(src.selected_at || ''),
      selected_by: String(src.selected_by || '')
    };
  }
  function addonSelectedTotal(offer) {
    const o = normalizeAddonOffer(offer);
    return o.selected.reduce((sum, k) => sum + (o.items[k] ? o.items[k].price : 0), 0);
  }
  function addonChecklistItems(offer, en) {
    const o = normalizeAddonOffer(offer);
    if (!o.configured) return [];
    const out = [];
    if (o.guide_included) out.push(en
      ? 'Basic staff guide received (infographic + per-role handbook)'
      : 'Panduan dasar staff diterima (infografis + handbook per peran)');
    addonCatalog().forEach(def => {
      if (o.selected.includes(def.key)) out.push(en
        ? (def.label_en + ' delivered as agreed')
        : (def.label_id + ' terlaksana sesuai kesepakatan'));
    });
    return out;
  }

  // --- Template WhatsApp: normalisasi nomor, gabung default+tersimpan,
  // isi placeholder, bangun tautan wa.me (prefilled, tidak auto-kirim).
  function normalizeWaDigits(raw) {
    let digits = String(raw === undefined || raw === null ? '' : raw).replace(/[^\d]/g, '');
    if (!digits) return '';
    if (digits.startsWith('0')) digits = '62' + digits.slice(1);
    else if (digits.startsWith('8') && digits.length >= 9) digits = '62' + digits;
    return digits;
  }

  function waTemplateHash(text) {
    let h = 0x811c9dc5;
    const str = String(text || '').trim();
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function resolveWaTemplates(saved) {
    const C = global.AgencyHubConfig || {};
    const defaults = C.WA_TEMPLATES_DEFAULT || {};
    const legacyHashes = C.WA_LEGACY_TEMPLATE_HASHES || {};
    let src = saved;
    if (typeof src === 'string') {
      try { src = JSON.parse(src); } catch (e) { src = null; }
    }
    if (!src || typeof src !== 'object' || Array.isArray(src)) src = {};
    const out = {};
    Object.keys(defaults).forEach(key => {
      const d = defaults[key] || {};
      const s = (src[key] && typeof src[key] === 'object') ? src[key] : {};
      const clean = (txt) => String(txt || '')
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
        .replace(/\r\n?/g, '\n').trim().slice(0, 1200);
      const pick = (raw, lang) => {
        const text = clean(raw);
        if (!text) return d[lang] || '';
        // Default lama yang tersimpan ikut format personal baru;
        // teks kustom pengembang tetap dipertahankan.
        const legacy = (legacyHashes[key] && legacyHashes[key][lang]) || [];
        if (legacy.indexOf(waTemplateHash(text)) >= 0) return d[lang] || '';
        return text;
      };
      out[key] = { id: pick(s.id, 'id'), en: pick(s.en, 'en') };
    });
    return out;
  }

  // Nama sapaan WA: nama asli bila ada; bila kosong pakai setup
  // pengembang, lalu bawaan Bapak/Ibu (ID) / Mr/Mrs (EN).
  function waGreetingName(name, en, settings) {
    const clean = (v) => String(v || '').replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    const actual = clean(name);
    if (actual) return actual;
    const src = settings || {};
    const configured = clean(en
      ? (src.WA_GREETING_NAME_EN || src.wa_greeting_name_en || src.en)
      : (src.WA_GREETING_NAME_ID || src.wa_greeting_name_id || src.id));
    return configured || (en ? 'Mr/Mrs' : 'Bapak/Ibu');
  }

  // Template WA selalu mengikuti setting bahasa aktif: teks bahasa lain
  // tidak dipakai sebagai fallback; bahasa kosong kembali ke bawaan
  // bahasa yang sama lewat resolveWaTemplates.
  function waTemplateText(templates, key, en) {
    const resolved = resolveWaTemplates(templates);
    const tpl = resolved[key] || {};
    return en ? (tpl.en || '') : (tpl.id || '');
  }

  // Format WhatsApp personal: tanpa judul tebal, ringkasan, atau
  // bullet. Tiap info jadi paragraf sendiri; label link tetap
  // berpasangan dengan URL-nya. Template lama ikut dirapikan.
  function formatWaMessage(message) {
    const urlRe = /https?:\/\/[^\s]+/i;
    const isBoldLine = (line) => /^\*[^*\n]+\*$/.test(line || '');
    const isUrl = (line) => /^https?:\/\/\S+$/i.test(line || '');
    const isExpiry = (line) => /^_?(Link khusus untuk Anda|Link portalnya|This link is for you only|The portal link)\b/i.test(line || '');
    const isSection = (line) => /^[A-Za-zÀ-ÿ][^:\n]{1,58}:$/.test(line || '');
    const isDroppedSection = (line) =>
      /^(ringkasan|summary|rincian|details|yang dibutuhkan|what is needed|langkah berikutnya|next step):$/i.test(line || '');
    const cleanLabel = (label) => String(label || '').replace(/^\*+|\*+$/g, '').replace(/:$/, '').trim();
    const stripMarks = (line) => String(line || '')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/^_([^_\n]+)_$/, '$1').trim();
    const plainLine = (label, value) => cleanLabel(label) + ': ' + stripMarks(value);

    const rawLines = String(message || '').replace(/\r\n?/g, '\n').split('\n')
      .map(line => String(line || '').trim());
    const hasBodyAfterTitle = rawLines.some((line, idx) => idx > 0 && line);
    const expanded = [];
    rawLines.forEach((line, idx) => {
      if (!line) return;
      if (isExpiry(line)) { expanded.push(stripMarks(line)); return; }
      if (isBoldLine(line)) {
        // Judul formal di awal dibuang; sapaan personal sudah cukup.
        if (idx === 0 && hasBodyAfterTitle) return;
        expanded.push(cleanLabel(line) + ':');
        return;
      }
      if (isUrl(line)) { expanded.push(line); return; }
      if (isSection(line)) {
        if (!isDroppedSection(line)) expanded.push(cleanLabel(line) + ':');
        return;
      }

      const bullet = line.match(/^•\s+\*([^*]+?)\*:?\s+(.+)$/) || line.match(/^•\s+([^:]{1,60}):\s*(.+)$/);
      if (bullet) {
        const label = bullet[1];
        const value = bullet[2].trim();
        if (isUrl(value)) expanded.push(cleanLabel(label) + ':', value);
        else expanded.push(plainLine(label, value));
        return;
      }
      if (/^•\s+/.test(line)) { expanded.push(stripMarks(line.replace(/^•\s+/, ''))); return; }

      const labelled = line.match(/^([^:\n]{2,60}):\s+(.+)$/);
      if (labelled && !/^(halo|hi|hello)\b/i.test(labelled[1])) {
        const label = labelled[1].trim();
        const value = labelled[2].trim();
        if (isUrl(value)) expanded.push(cleanLabel(label) + ':', value);
        else if (isDroppedSection(cleanLabel(label) + ':')) expanded.push(stripMarks(value));
        else if (!/[.!?]$/.test(label)) expanded.push(plainLine(label, value));
        else expanded.push(stripMarks(line));
        return;
      }

      const urlMatch = line.match(urlRe);
      if (urlMatch) {
        const before = line.slice(0, urlMatch.index).trim().replace(/[:\-–—]\s*$/, '').trim();
        const after = line.slice(urlMatch.index + urlMatch[0].length).trim();
        if (before) expanded.push(before.length <= 60 && !/[.!?]$/.test(before) ? cleanLabel(before) + ':' : stripMarks(before));
        expanded.push(urlMatch[0]);
        if (after) expanded.push(stripMarks(after));
        return;
      }
      expanded.push(stripMarks(line));
    });

    // Buang label yatim (mis. label link yang URL-nya kosong),
    // kecuali prompt pertanyaan di akhir yang menunggu ketikan user.
    const pruned = expanded.filter((line, idx) => {
      if (!isSection(line)) return true;
      const next = expanded[idx + 1] || '';
      if (!next) return /pertanyaan|question/i.test(line);
      if (isSection(next)) return false;
      if (!isUrl(next) && /(portal|dokumen|document|link|brief|formulir|form|pembayaran|payment|proposal|pdf)/i.test(line)) return false;
      if (isExpiry(next) && /(portal|dokumen|document|link|buka|open|unduh|download|pdf)/i.test(line)) return false;
      return true;
    });

    // Tiap info paragraf sendiri. Label + URL (dan label PIN + nilai)
    // tetap satu paragraf supaya link mudah dikenali.
    const paragraphs = [];
    for (let i = 0; i < pruned.length; i++) {
      let text = pruned[i];
      if (!isUrl(text)) text = text.replace(/^[a-zà-ÿ]/, ch => ch.toUpperCase());
      const next = pruned[i + 1] || '';
      if (isSection(text) && next && (isUrl(next) || /pin/i.test(text))) {
        paragraphs.push(text + '\n' + next);
        i++;
      } else {
        paragraphs.push(text);
      }
    }
    return paragraphs.join('\n\n').trim();
  }


  // Layout WA dokumen yang disetujui Sigit (r161), persis empat
  // paragraf: (1) sapaan + dokumen siap + total, (2) label PDF +
  // link sebaris, (3) label portal + link sebaris, (4) masa berlaku
  // + ajakan chat. Template tersimpan lama/kustom dan fallback
  // appendDocumentWaLines dinormalisasi ke urutan yang sama.
  function formatDocumentWaMessage(message) {
    const clean = (line) => String(line || '').trim()
      .replace(/^•\s+/, '')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/^_([^_]+)_$/, '$1')
      .replace(/\s+/g, ' ').trim();
    const isUrl = (line) => /^https?:\/\/\S+$/i.test(line || '');
    const isLabel = (line) => /^[^:\n]{2,60}:$/.test(line || '');
    const isExpiry = (line) => /^(link portalnya|link khusus untuk anda|the portal link|this link is for you only)\b/i.test(line || '');
    const isInvite = (line) => /^(kalau ada yang mau ditanyakan, chat aja ya\.|just message me here if you have any questions\.)$/i.test(line || '');
    const isTotal = (line) => /^(totalnya|the total is|the total was)\b/i.test(line || '');
    const isPdf = (line) => /^(pdf\b[^:\n]*|[^:\n]{2,60}\bpdf\b[^:\n]*):\s*https?:\/\//i.test(line || '') ||
      /^https?:\/\/drive\.google\.com\//i.test(line || '');
    const isPortal = (line) => /^(portal\b|project portal\b|buka portal\b|open (the )?portal\b)[^:\n]*:\s*https?:\/\//i.test(line || '');

    let blocks = String(message || '').replace(/\r\n?/g, '\n')
      .split(/\n\s*\n/)
      .map(block => block.split('\n').map(clean).filter(Boolean))
      .filter(lines => lines.length)
      .map(lines => {
        const out = [];
        lines.forEach(line => {
          if (isUrl(line) && out.length && isLabel(out[out.length - 1])) {
            out[out.length - 1] += ' ' + line;
          } else out.push(line);
        });
        return out.join(' ');
      })
      .map(block => block
        .replace(/\s*(Totalnya|The total is|The total was)\s*\.(?=\s|$)/gi, '')
        .replace(/\s+/g, ' ').trim())
      .filter(block => block && !/^(pdf\b|portal\b|project portal\b|document pdf\b|dokumen pdf\b)[^:\n]*:$/i.test(block));

    // Gabung blok yang memang satu paragraf pada layout final.
    const merged = [];
    blocks.forEach(block => {
      const prev = merged[merged.length - 1] || '';
      if (prev && ((isLabel(prev) && isUrl(block)) ||
          (isTotal(block) && /^(halo|hi)\b/i.test(prev)) ||
          (isInvite(block) && isExpiry(prev)))) {
        merged[merged.length - 1] = prev + ' ' + block;
      } else merged.push(block);
    });
    blocks = merged;

    // Fallback lama bisa menempelkan PDF/masa berlaku setelah ajakan
    // chat; susun ulang hanya blok dokumen yang dikenali.
    const pdf = blocks.filter(isPdf);
    const portal = blocks.filter(isPortal);
    if (pdf.length || portal.length) {
      let expiry = '';
      let invite = '';
      const rest = [];
      blocks.forEach(block => {
        if (isPdf(block) || isPortal(block)) return;
        if (isExpiry(block) && isInvite(block.replace(/^.*?(Kalau ada yang mau ditanyakan|Just message me here)/i, '$1'))) {
          const m = block.match(/^(.*?)\s+(Kalau ada yang mau ditanyakan, chat aja ya\.|Just message me here if you have any questions\.)$/i);
          if (m) { expiry = m[1].trim(); invite = m[2].trim(); return; }
        }
        if (isExpiry(block)) { expiry = block; return; }
        if (isInvite(block)) { invite = block; return; }
        rest.push(block);
      });
      const closing = [expiry, invite].filter(Boolean).join(' ');
      blocks = rest.slice(0, 1).concat(pdf, portal, rest.slice(1), closing ? [closing] : []);
    }
    return blocks.join('\n\n').replace(/\bRp(?=\d)/g, 'Rp ').trim();
  }

  // Pesan WA dokumen dibangun deterministik dari data (r164), bukan
  // dari template tersimpan: template lama/kustom yang rusak tidak
  // boleh mengubah layout persis yang disetujui Sigit.
  function buildDocumentWaMessage(vars, en) {
    const v = vars || {};
    const clean = (x) => String(x || '').replace(/\s+/g, ' ').trim();
    const nama = clean(v.nama) || (en ? 'Mr/Mrs' : 'Bapak/Ibu');
    const dokumen = clean(v.dokumen) || (en ? 'Document' : 'Dokumen');
    const proyek = clean(v.proyek);
    const total = clean(v.total).replace(/\bRp(?=\d)/g, 'Rp ');
    const drive = clean(v.drive);
    const portal = clean(v.portal);
    const berlaku = clean(v.berlaku);
    const first = en
      ? 'Hi ' + nama + ', the ' + (proyek ? proyek + ' ' : '') + dokumen + ' is ready.' + (total ? ' The total is ' + total + '.' : '')
      : 'Halo ' + nama + ', ' + dokumen + (proyek ? ' ' + proyek : '') + ' sudah siap.' + (total ? ' Totalnya ' + total + '.' : '');
    const closing = [berlaku, en ? 'Just message me here if you have any questions.' : 'Kalau ada yang mau ditanyakan, chat aja ya.']
      .filter(Boolean).join(' ');
    return [first,
      drive ? (en ? dokumen + ' PDF: ' : 'PDF ' + dokumen + ': ') + drive : '',
      portal ? (en ? 'Project portal: ' : 'Portal proyek: ') + portal : '',
      closing].filter(Boolean).join('\n\n');
  }


  /* --- Serah terima dokumen final (r165) ---
     Satu sumber logika checklist untuk UI pengembang + mock demo.
     Backend Apps Script menegakkan aturan yang sama sebelum folder final
     dibuat, jadi tombol aktif di UI tidak pernah jadi satu-satunya pagar. */
  function evaluateDocumentHandover(input) {
    const inp = input || {};
    const proj = inp.project || {};
    const cfg = proj.project_config || {};
    const docs = Array.isArray(cfg.generated_documents) ? cfg.generated_documents : [];
    const invoices = (Array.isArray(inp.invoices) ? inp.invoices : [])
      .filter(x => x && String(x.status || '').toUpperCase() !== 'VOID');
    const issued = invoices.filter(x => String(x.status || '').toUpperCase() !== 'DRAFT');
    const paid = issued.filter(x => String(x.status || '').toUpperCase() === 'PAID');
    const unpaid = invoices.filter(x => String(x.status || '').toUpperCase() !== 'PAID');
    const review = proj.review_status || {};
    const states = inp.latestStates || proj.latest_states || {};
    const subs = Array.isArray(inp.submissions) ? inp.submissions : [];
    const latestFor = (kind, invoiceNo) => docs
      .filter(d => d && d.kind === kind &&
        (!invoiceNo || d.invoice_no === invoiceNo || d.doc_no === invoiceNo))
      .slice().sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0))[0] || null;
    const latestInvoice = issued.slice().sort((a, b) =>
      String(b.issue_date || b.created_at || '').localeCompare(String(a.issue_date || a.created_at || '')))[0] || null;
    const latestPaid = paid.slice().sort((a, b) =>
      String(b.paid_at || b.issue_date || '').localeCompare(String(a.paid_at || a.issue_date || '')))[0] || null;
    const pageDone = (page) => {
      const rev = String(((review[page] || {}).status) || '').toUpperCase();
      if (rev === 'APPROVED') return true;
      if (rev === 'REVISION_NEEDED') return false;
      const st = states[page] || {};
      if (String(st.mode || '').toUpperCase() === 'SUBMIT' &&
          String(st.review_status || '').toUpperCase() !== 'REVISION_NEEDED') return true;
      return subs.some(x => x && x.project_id === proj.project_id && x.page_key === page &&
        String(x.mode || '').toUpperCase() === 'SUBMIT' &&
        String(x.review_status || '').toUpperCase() !== 'REVISION_NEEDED');
    };
    const chk = cfg.checklists || {};
    const uatApplicable = (proj.active_pages && proj.active_pages.uat === true) ||
      (Array.isArray(chk.uat_cases) && chk.uat_cases.length > 0) ||
      (Array.isArray(chk.uat_design) && chk.uat_design.length > 0);
    // Invoice + kwitansi SEMUA termin masuk paket final, bukan hanya
    // termin terakhir: antrean/gerbang membandingkan paket terhadap
    // versi terbaru per kind|invoice_no, jadi paket satu termin akan
    // selamanya terlihat basi di proyek multi-termin (dan invoice DP
    // tanpa PDF adalah kejadian asal 20 Des).
    const invoiceDefs = issued.length ? issued.map(inv => ({
      kind: 'invoice', invoice_no: inv.invoice_no,
      doc: latestFor('invoice', inv.invoice_no),
      gate: unpaid.length ? 'unpaid' : ''
    })) : [{ kind: 'invoice', invoice_no: '', doc: null, gate: 'no_invoice' }];
    const kwitansiDefs = paid.length ? paid.map(inv => ({
      kind: 'kwitansi', invoice_no: inv.invoice_no,
      doc: latestFor('kwitansi', inv.invoice_no), gate: ''
    })) : [{ kind: 'kwitansi', invoice_no: '', doc: null, gate: 'unpaid' }];
    const defs = [
      { kind: 'proposal', doc: latestFor('proposal'),
        gate: (inp.proposalFinalized === true || proj.proposal_finalized === true || pageDone('proposal'))
          ? '' : 'not_approved' },
      ...invoiceDefs,
      ...kwitansiDefs,
      { kind: 'sla', doc: latestFor('sla'), gate: '' },
      { kind: 'bast', doc: latestFor('bast'), gate: pageDone('bast') ? '' : 'not_approved' },
      { kind: 'summary', doc: latestFor('summary'), gate: '' },
      { kind: 'onesheet', doc: latestFor('onesheet'),
        applicable: Boolean(latestFor('onesheet') || pageDone('bast') || cfg.document_handover),
        gate: '' },
      { kind: 'uat', doc: latestFor('uat'), applicable: uatApplicable,
        gate: !uatApplicable ? '' : (pageDone('uat') ? '' : 'not_approved') }
    ];
    const items = defs.map(def => {
      let status = 'safe';
      if (def.applicable === false) status = 'not_applicable';
      else if (!def.doc) status = 'not_made';
      else if (def.gate) status = def.gate;
      else if (def.doc.pending_resend) status = 'pending_resend';
      else if (!def.doc.drive_file_id || !def.doc.drive_url) status = 'missing_link';
      else if (def.doc.sharing === 'private') status = 'private';
      return {
        kind: def.kind,
        status,
        safe: status === 'safe' || status === 'not_applicable',
        document: def.doc || null,
        invoice_no: def.invoice_no || ''
      };
    });
    const documents = items.filter(x => x.status === 'safe' && x.document).map(x => x.document);
    return {
      items,
      documents,
      allSafe: items.every(x => x.safe) && documents.length >= 6,
      safeCount: items.filter(x => x.safe).length,
      totalCount: items.length,
      blockers: items.filter(x => !x.safe).map(x => ({ kind: x.kind, status: x.status }))
    };
  }

/* --- Kunci tahap + templat per keluarga layanan fase 3 (r171,
     rencana 3 + 8). Status gerbang DIHITUNG dari data asli setiap
     kali dievaluasi, tidak pernah disimpan; yang disimpan hanya
     snapshot templat proyek (stage_template, supaya perubahan
     templat tidak mengubah proyek berjalan diam-diam), alasan
     terobos kunci lunak (gate_overrides) dan riwayat pindah tahap
     (stage_history). Kunci keras penuh: serah terima sebelum UAT
     lolos + kirim dokumen final sebelum semua ditandatangani,
     haram diterobos. Kunci keras sebagian: go-live domain resmi
     sebelum pelunasan terkunci, staging tetap boleh. Kunci lunak:
     mulai kerja sebelum DP boleh diterobos dengan alasan tercatat,
     penanda kuning + pengingat harian sampai checklist DP hijau.
     Mundur tahap selalu boleh. --- */
  const STAGE_TEMPLATE_VERSION = 1;
  const STAGE_FAMILY_TEMPLATES = {
    web: { label: 'Website & Aplikasi',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'sla', 'bast', 'summary', 'onesheet', 'uat'],
      renewal_dates: ['warranty', 'domain', 'hosting'], staging_required: true },
    ai_data: { label: 'AI & Data',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'sla', 'bast', 'summary', 'onesheet', 'uat'],
      renewal_dates: ['warranty'], staging_required: true },
    keamanan: { label: 'Keamanan Siber',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    acara: { label: 'Acara & Pelatihan',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    visibilitas: { label: 'Visibilitas & Pertumbuhan',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    retainer: { label: 'Retainer & Pendampingan',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'sla', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    konten: { label: 'Konten & Multimedia',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false },
    generic: { label: 'Kustom',
      required_documents: ['proposal', 'invoice', 'kwitansi', 'summary'],
      renewal_dates: ['warranty'], staging_required: false }
  };
  function stageChecklistCodesFor(pageKey, isFirstInvoice, isLastInvoice, familyTpl, hasUat) {
    const page = String(pageKey || '').trim().toLowerCase();
    if (page === 'kickoff') return ['intake_recorded'];
    if (page === 'proposal') return ['proposal_pdf', 'proposal_approved'];
    if (page === 'invoice') {
      const p = isFirstInvoice ? 'dp' : (isLastInvoice ? 'final' : 'invoice');
      return [p + '_invoice_issued', p + '_invoice_pdf', p + '_paid', p + '_kwitansi'];
    }
    if (page === 'data') return ['data_submitted'];
    if (page === 'revisi') return ['revisi_closed'];
    if (page === 'uat') return ['uat_pass'];
    if (page === 'golive') return ['golive_full_payment', 'live_url'];
    if (page === 'bast') {
      const codes = [];
      if (hasUat) codes.push('uat_pass');
      codes.push('proposal_approved', 'bast_signed');
      if (hasUat) codes.push('uat_signed');
      (familyTpl.required_documents || []).forEach(kind => {
        if (kind === 'invoice') codes.push('final_invoice_pdf');
        else if (kind === 'kwitansi') codes.push('final_kwitansi');
        else codes.push('doc_' + kind);
      });
      codes.push('final_package');
      (familyTpl.renewal_dates || []).forEach(k => codes.push('renewal_' + k));
      codes.push('handover_receipt');
      return codes.filter((c, i) => codes.indexOf(c) === i);
    }
    // Tahap kerja utama (page_key kosong) keluarga web/AI wajib staging;
    // tahap kustom cukup progres tercatat.
    if (!page) return [familyTpl.staging_required ? 'staging_url' : 'progress_recorded'];
    return ['progress_recorded'];
  }
  function buildStageTemplate(input) {
    const inp = input || {};
    const family = STAGE_FAMILY_TEMPLATES[inp.family] ? inp.family : 'generic';
    const tpl = STAGE_FAMILY_TEMPLATES[family];
    const stagesIn = (Array.isArray(inp.stages) ? inp.stages : [])
      .filter(st => st && st.enabled !== false);
    const hasUat = stagesIn.some(st => String(st.page_key || '').toLowerCase() === 'uat');
    const hasBast = stagesIn.some(st => String(st.page_key || '').toLowerCase() === 'bast');
    const hasGolive = stagesIn.some(st => String(st.page_key || '').toLowerCase() === 'golive');
    const customRequired = Array.isArray(inp.required_documents) && inp.required_documents.length
      ? inp.required_documents.filter(k => ['proposal','invoice','kwitansi','sla','bast','summary','onesheet','uat','guide_infographic','guide_handbook'].indexOf(k) >= 0)
      : null;
    const required = customRequired ? customRequired.slice() : tpl.required_documents.slice();
    ['proposal', 'invoice', 'kwitansi'].forEach(k => { if (required.indexOf(k) < 0) required.push(k); });
    // Dokumen wajib mengikuti tahap yang benar-benar ada di layanan ini:
    // audit keamanan tanpa UAT/BAST tidak dipaksa dokumen UAT/BAST,
    // Wazuh dengan UAT/BAST wajib SLA+BAST+UAT+ringkasan satu halaman.
    if (!customRequired && hasUat && required.indexOf('uat') < 0) required.push('uat');
    if (!customRequired && hasBast) ['sla', 'bast', 'onesheet'].forEach(k => {
      if (required.indexOf(k) < 0) required.push(k);
    });
    if (!customRequired && !hasUat) {
      const i = required.indexOf('uat'); if (i >= 0) required.splice(i, 1);
    }
    if (!customRequired && !hasBast) {
      ['bast', 'onesheet'].forEach(k => {
        const i = required.indexOf(k); if (i >= 0) required.splice(i, 1);
      });
    }
    const renewal = tpl.renewal_dates.slice();
    if (hasGolive && family !== 'web') {
      ['domain', 'hosting'].forEach(k => { if (renewal.indexOf(k) < 0) renewal.push(k); });
    }
    const familyTpl = { required_documents: required, renewal_dates: renewal,
      staging_required: tpl.staging_required };
    const invoiceIdx = stagesIn.map((st, i) =>
      String(st.page_key || '').toLowerCase() === 'invoice' ? i : -1).filter(i => i >= 0);
    const stages = stagesIn.map((st, i) => {
      const page = String(st.page_key || '').trim().toLowerCase();
      const isFirstInvoice = invoiceIdx.length > 0 && i === invoiceIdx[0];
      const isLastInvoice = invoiceIdx.length > 0 && i === invoiceIdx[invoiceIdx.length - 1];
      const gateType = page === 'bast' ? 'hard_full'
        : page === 'golive' ? 'hard_partial'
        : (page === 'invoice' && isFirstInvoice) ? 'soft_dp' : 'standard';
      return {
        key: (page || 'work') + '-' + i,
        title: String(st.title || st.phase || ('Tahap ' + i)),
        page_key: page,
        termin_badge: String(st.termin_badge || ''),
        gate_type: gateType,
        checklist: stageChecklistCodesFor(page, isFirstInvoice, isLastInvoice, familyTpl, hasUat)
      };
    });
    return {
      version: STAGE_TEMPLATE_VERSION,
      family, family_label: String(inp.family_label || tpl.label),
      blueprint_id: String(inp.blueprint_id || ''),
      required_documents: required,
      renewal_dates: renewal,
      staging_required: tpl.staging_required,
      stages
    };
  }
  const STAGE_CHECK_LABELS = {
    intake_recorded: ['Pengajuan & kebutuhan awal tercatat', 'Initial request & needs recorded', ''],
    proposal_pdf: ['PDF Proposal & SOW terbit', 'Proposal & SOW PDF issued', 'doc_issue:proposal'],
    proposal_approved: ['Proposal disetujui/ditandatangani klien', 'Proposal approved/signed by client', 'submissions'],
    dp_invoice_issued: ['Invoice DP terbit', 'DP invoice issued', 'invoices'],
    dp_invoice_pdf: ['PDF invoice DP dibuat', 'DP invoice PDF generated', 'doc_issue:invoice:dp'],
    dp_paid: ['DP sudah masuk (invoice DP PAID)', 'DP received (DP invoice PAID)', 'invoices'],
    dp_kwitansi: ['Kwitansi DP terbit', 'DP receipt issued', 'doc_issue:kwitansi:dp'],
    final_invoice_issued: ['Invoice pelunasan terbit', 'Final invoice issued', 'invoices'],
    final_invoice_pdf: ['PDF invoice pelunasan dibuat', 'Final invoice PDF generated', 'doc_issue:invoice:final'],
    final_paid: ['Pelunasan sudah masuk (PAID)', 'Final payment received (PAID)', 'invoices'],
    final_kwitansi: ['Kwitansi pelunasan terbit', 'Final receipt issued', 'doc_issue:kwitansi:final'],
    invoice_invoice_issued: ['Invoice termin terbit', 'Term invoice issued', 'invoices'],
    invoice_invoice_pdf: ['PDF invoice termin dibuat', 'Term invoice PDF generated', 'doc_issue:invoice:invoice'],
    invoice_paid: ['Invoice termin lunas (PAID)', 'Term invoice paid (PAID)', 'invoices'],
    invoice_kwitansi: ['Kwitansi termin terbit', 'Term receipt issued', 'doc_issue:kwitansi:invoice'],
    data_submitted: ['Data & materi klien terkirim', 'Client data & materials submitted', 'submissions'],
    staging_url: ['Tautan staging terisi', 'Staging link filled in', 'milestones'],
    progress_recorded: ['Progres tahap tercatat (catatan/target tahap)', 'Stage progress recorded (stage note/target)', 'milestones'],
    revisi_closed: ['Revisi klien ditutup/disetujui', 'Client revisions closed/approved', 'submissions'],
    uat_pass: ['UAT lolos (semua kasus PASS, disetujui klien)', 'UAT passed (all cases PASS, client approved)', 'submissions'],
    uat_signed: ['Persetujuan UAT ditandatangani klien', 'UAT sign-off signed by client', 'submissions'],
    bast_signed: ['BAST ditandatangani klien', 'Handover certificate (BAST) signed by client', 'submissions'],
    golive_full_payment: ['Pelunasan penuh masuk sebelum go-live domain resmi', 'Full payment received before official domain go-live', 'invoices'],
    live_url: ['Tautan live/domain resmi terisi', 'Live/official domain link filled in', 'milestones'],
    doc_proposal: ['Dokumen Proposal & SOW terbit', 'Proposal & SOW document issued', 'doc_issue:proposal'],
    doc_sla: ['Dokumen SLA terbit', 'SLA document issued', 'doc_issue:sla'],
    doc_bast: ['Dokumen BAST terbit', 'BAST document issued', 'doc_issue:bast'],
    doc_summary: ['Dokumen Ringkasan Progres terbit', 'Progress summary issued', 'doc_issue:summary'],
    doc_onesheet: ['Ringkasan Proyek Satu Halaman terbit', 'One-page project summary issued', 'doc_issue:onesheet'],
    doc_uat: ['Dokumen Persetujuan UAT terbit', 'UAT sign-off document issued', 'doc_issue:uat'],
    final_package: ['Folder final lengkap & versi terbaru', 'Final folder complete with latest versions', 'final_sync'],
    renewal_warranty: ['Tanggal akhir garansi tercatat / tidak berlaku', 'Warranty end date recorded / not applicable', 'renewal_dates'],
    renewal_domain: ['Tanggal akhir domain tercatat / tidak berlaku', 'Domain end date recorded / not applicable', 'renewal_dates'],
    renewal_hosting: ['Tanggal akhir hosting tercatat / tidak berlaku', 'Hosting end date recorded / not applicable', 'renewal_dates'],
    handover_receipt: ['Konfirmasi terima paket final dari klien', 'Client confirmed receipt of final package', '']
  };
  // Tidak berlaku (N/A) per tanggal akhir: renewal_na =
  // { hosting: { by, at } }, mis. hosting GitHub Pages tanpa
  // kedaluwarsa. Tanggal tercatat selalu menang atas N/A.
  function normalizeRenewalNa(raw, cfgWithDates) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    ['warranty', 'domain', 'hosting'].forEach(k => {
      const entry = raw[k];
      if (!entry || typeof entry !== 'object') return;
      const date = cfgWithDates
        ? String(cfgWithDates[k + '_end_date'] || '').trim() : '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      out[k] = {
        by: String(entry.by || 'Sigit').trim().slice(0, 80) || 'Sigit',
        at: String(entry.at || '').trim().slice(0, 40)
      };
    });
    return out;
  }
  function evaluateStageGates(input) {
    const inp = input || {};
    const proj = inp.project || {};
    const cfg = proj.project_config || {};
    const docs = Array.isArray(cfg.generated_documents) ? cfg.generated_documents : [];
    const invoicesAll = (Array.isArray(inp.invoices) ? inp.invoices : [])
      .filter(x => x && String(x.status || '').toUpperCase() !== 'VOID')
      .slice().sort((a, b) =>
        String(a.issue_date || a.created_at || '').localeCompare(String(b.issue_date || b.created_at || '')) ||
        String(a.invoice_no || '').localeCompare(String(b.invoice_no || '')));
    const subs = (Array.isArray(inp.submissions) ? inp.submissions : [])
      .filter(x => x && (!proj.project_id || x.project_id === proj.project_id));
    const states = inp.latestStates || proj.latest_states || {};
    const review = proj.review_status || {};
    const phases = ((proj.milestones && Array.isArray(proj.milestones.phases))
      ? proj.milestones.phases : []).filter(ph => ph && ph.enabled !== false);
    const urls = (proj.milestones && proj.milestones.urls) || {};
    const ho = cfg.document_handover || null;
    const archived = Boolean(proj.is_archived || cfg.is_archived);
    const snapshot = cfg.stage_template && Array.isArray(cfg.stage_template.stages) &&
      cfg.stage_template.stages.length ? cfg.stage_template : null;
    const template = snapshot || buildStageTemplate({
      family: cfg.family || '', family_label: cfg.family_label || '',
      blueprint_id: proj.blueprint_id || '',
      stages: phases.length ? phases : (cfg.workflow_stages || []),
      required_documents: Array.isArray(cfg.documents_plan) && cfg.documents_plan.length
        ? cfg.documents_plan.map(d => d && d.kind).filter(Boolean) : null
    });
    const latestFor = (kind, invoiceNo) => docs
      .filter(d => d && d.kind === kind &&
        (!invoiceNo || d.invoice_no === invoiceNo || d.doc_no === invoiceNo))
      .slice().sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0))[0] || null;
    const pageApproved = (page) => {
      const rev = String(((review[page] || {}).status) || '').toUpperCase();
      if (rev === 'APPROVED') return true;
      if (rev === 'REVISION_NEEDED') return false;
      const st = states[page] || {};
      if (String(st.mode || '').toUpperCase() === 'SUBMIT' &&
          String(st.review_status || '').toUpperCase() === 'APPROVED') return true;
      return subs.some(x => x.page_key === page &&
        String(x.mode || '').toUpperCase() === 'SUBMIT' &&
        String(x.review_status || '').toUpperCase() === 'APPROVED');
    };
    const pageSubmitted = (page) => pageApproved(page) ||
      String(((states[page] || {}).mode) || '').toUpperCase() === 'SUBMIT' ||
      subs.some(x => x.page_key === page &&
        String(x.mode || '').toUpperCase() === 'SUBMIT');
    const uatCases = (() => {
      const payload = (states.uat && states.uat.payload) || {};
      const cases = payload.cases || payload.uat_cases || payload.results || null;
      return Array.isArray(cases) ? cases : null;
    })();
    const uatPass = pageApproved('uat') &&
      (!uatCases || !uatCases.length ||
        uatCases.every(c => String((c && c.status) || '').toUpperCase() === 'PASS'));
    const issued = invoicesAll.filter(x => String(x.status || '').toUpperCase() !== 'DRAFT');
    const dpInvoice = issued[0] || invoicesAll[0] || null;
    const finalInvoice = issued[issued.length - 1] || invoicesAll[invoicesAll.length - 1] || null;
    const fullPayment = invoicesAll.length > 0 &&
      invoicesAll.every(x => String(x.status || '').toUpperCase() === 'PAID');
    const renewal = {
      warranty: String(cfg.warranty_end_date || '').trim(),
      domain: String(cfg.domain_end_date || '').trim(),
      hosting: String(cfg.hosting_end_date || '').trim()
    };
    const renewalNa = normalizeRenewalNa(cfg.renewal_na, cfg);
    // Folder final segar hanya bila isinya sama persis dengan versi
    // TERBARU tiap jenis/invoice di metadata (audit Edelweiss 20 Des:
    // summary v3 + onesheet v2 auto-update tidak tersinkron ke paket
    // v2/v1 dan tidak terlaporkan). Bandingkan dari SEMUA
    // generated_documents per kind|invoice_no, bukan hanya dokumen
    // yang kebetulan terhubung invoice aktif, dan sync_pending dari
    // backend (salinan gagal diperbarui) ikut membuat paket basi.
    const packageFresh = (() => {
      if (!ho || !ho.folder_url || !Array.isArray(ho.documents) || !ho.documents.length) return false;
      if (Array.isArray(ho.sync_pending) && ho.sync_pending.length) return false;
      const keyOf = (kind, invoiceNo) => kind + '|' +
        ((kind === 'invoice' || kind === 'kwitansi') ? String(invoiceNo || '') : '');
      const inPackage = {};
      ho.documents.forEach(d => {
        inPackage[keyOf(d.kind, d.invoice_no)] = Number(d.version) || 1;
      });
      const activeInvoiceNos = {};
      invoicesAll.forEach(inv => { activeInvoiceNos[inv.invoice_no] = true; });
      const expected = {};
      docs.forEach(d => {
        if (!d || !d.kind) return;
        const k = keyOf(d.kind, d.invoice_no);
        // Dokumen invoice/kwitansi yatim (invoice_no tidak ada di
        // daftar invoice proyek dan tidak di paket) tidak membuat
        // paket basi selamanya; yang di paket tetap dibandingkan.
        if ((d.kind === 'invoice' || d.kind === 'kwitansi') &&
            !activeInvoiceNos[d.invoice_no] && inPackage[k] === undefined) return;
        expected[k] = Math.max(expected[k] || 0, Number(d.version) || 1);
      });
      return Object.keys(expected).every(k => inPackage[k] === expected[k]) &&
        Object.keys(inPackage).every(k => expected[k] !== undefined);
    })();
    const invoiceFor = (which) => which === 'dp' ? dpInvoice
      : which === 'final' ? finalInvoice : (issued[1] || finalInvoice);
    const checkOk = (code, stageIdx) => {
      if (code === 'intake_recorded') {
        return Boolean(String(proj.client_name || '').trim() &&
          (proj.blueprint_id || cfg.family || template.family));
      }
      if (code === 'proposal_pdf' || code === 'doc_proposal') {
        const d = latestFor('proposal'); return Boolean(d && d.drive_url);
      }
      if (code === 'proposal_approved') {
        return inp.proposalFinalized === true || pageApproved('proposal');
      }
      const invMatch = /^(dp|final|invoice)_(invoice_issued|invoice_pdf|paid|kwitansi)$/.exec(code);
      if (invMatch) {
        const inv = invoiceFor(invMatch[1]);
        if (invMatch[2] === 'invoice_issued') {
          return Boolean(inv && String(inv.status || '').toUpperCase() !== 'DRAFT');
        }
        if (!inv) return false;
        if (invMatch[2] === 'invoice_pdf') {
          const d = latestFor('invoice', inv.invoice_no);
          return Boolean(d && d.drive_url);
        }
        if (invMatch[2] === 'paid') return String(inv.status || '').toUpperCase() === 'PAID';
        const kw = latestFor('kwitansi', inv.invoice_no);
        return Boolean(kw && kw.drive_url);
      }
      if (code === 'data_submitted') return pageSubmitted('data');
      if (code === 'staging_url') return Boolean(String(urls.staging || '').trim());
      if (code === 'progress_recorded') {
        const ph = phases[stageIdx] || {};
        return Boolean(String(ph.notes || '').trim() || String(ph.target_date || '').trim());
      }
      if (code === 'revisi_closed') return pageApproved('revisi');
      if (code === 'uat_pass') return uatPass;
      if (code === 'uat_signed') return pageApproved('uat');
      if (code === 'bast_signed') return pageApproved('bast');
      if (code === 'golive_full_payment') return fullPayment;
      if (code === 'live_url') return Boolean(String(urls.live || cfg.live_url || '').trim());
      if (code.indexOf('doc_') === 0) {
        const d = latestFor(code.slice(4)); return Boolean(d && d.drive_url);
      }
      if (code === 'final_package') return packageFresh;
      if (code.indexOf('renewal_') === 0) {
        const rk = code.slice(8);
        return /^\d{4}-\d{2}-\d{2}$/.test(renewal[rk] || '') ||
          Boolean(renewalNa[rk]);
      }
      if (code === 'handover_receipt') return Boolean(ho && ho.status === 'received');
      return false;
    };
    const stages = template.stages.map((tst, i) => {
      const ph = phases[i] || {};
      const checklist = (tst.checklist || []).map(code => {
        const label = STAGE_CHECK_LABELS[code] || [code, code, ''];
        const actionParts = String(label[2] || '').split(':');
        const which = actionParts[2] || '';
        const inv = which ? invoiceFor(which) : null;
        return {
          code, label_id: label[0], label_en: label[1],
          ok: checkOk(code, i),
          action: actionParts[0] || '',
          kind: actionParts[1] || '',
          invoice_no: inv ? (inv.invoice_no || '') : ''
        };
      });
      const missing = checklist.filter(c => !c.ok);
      return {
        index: i, key: tst.key, title: tst.title, page_key: tst.page_key,
        termin_badge: tst.termin_badge || '', gate_type: tst.gate_type || 'standard',
        status: String(ph.status || 'PENDING').toUpperCase(),
        checklist, missing, green: missing.length === 0
      };
    });
    let currentIdx = stages.findIndex(s => s.status === 'IN_PROGRESS');
    if (currentIdx < 0) currentIdx = stages.findIndex(s => s.status === 'PENDING');
    if (currentIdx < 0) currentIdx = stages.length - 1;
    const allDone = stages.length > 0 && stages.every(s => s.status === 'DONE');
    stages.forEach((s, i) => {
      const blockers = stages.slice(0, i).filter(p => !p.green);
      s.entry_locked = !archived && i > currentIdx && blockers.length > 0;
      s.entry_missing = blockers.flatMap(p => p.missing.map(m =>
        Object.assign({ stage_index: p.index, stage_title: p.title, gate_type: p.gate_type }, m)));
      s.lock_type = !s.entry_locked ? 'none'
        : blockers.some(p => p.gate_type === 'hard_full') ? 'hard_full'
        : blockers.some(p => p.gate_type === 'hard_partial') ? 'hard_partial'
        : blockers.every(p => p.gate_type === 'soft_dp') ? 'soft_dp' : 'standard';
    });
    const cur = currentIdx >= 0 ? stages[currentIdx] : null;
    const advanceMissing = cur && !allDone
      ? cur.missing.map(m => Object.assign(
          { stage_index: cur.index, stage_title: cur.title, gate_type: cur.gate_type }, m))
      : [];
    const advanceLock = archived ? 'archived'
      : allDone ? 'done'
      : !advanceMissing.length ? 'none'
      : cur.gate_type === 'hard_full' ? 'hard_full'
      : cur.gate_type === 'hard_partial' ? 'hard_partial'
      : cur.gate_type === 'soft_dp' ? 'soft_dp' : 'standard';
    const dpStage = stages.find(s => s.gate_type === 'soft_dp') || null;
    const overrides = Array.isArray(cfg.gate_overrides) ? cfg.gate_overrides : [];
    const dpOverride = overrides.some(o => o && o.gate_type === 'soft_dp');
    const workStarted = Boolean(dpStage && (currentIdx > dpStage.index ||
      stages.some(s => s.index > dpStage.index &&
        (s.status === 'IN_PROGRESS' || s.status === 'DONE')) || dpOverride));
    const dpPaid = Boolean(dpInvoice &&
      String(dpInvoice.status || '').toUpperCase() === 'PAID');
    const dpGreen = dpStage ? dpStage.green : true;
    const yellowFlag = Boolean(!archived && dpStage && workStarted && !dpGreen);
    const hasUat = stages.some(s => s.page_key === 'uat');
    const hasBast = stages.some(s => s.page_key === 'bast');
    const hasGolive = stages.some(s => s.page_key === 'golive');
    const signedMissing = [];
    if (!(inp.proposalFinalized === true || pageApproved('proposal'))) {
      signedMissing.push('proposal_approved');
    }
    if (hasBast && !pageApproved('bast')) signedMissing.push('bast_signed');
    if (hasUat && !pageApproved('uat')) signedMissing.push('uat_signed');
    // Inkonsistensi review (audit Edelweiss 20 Des): tahap sudah DONE /
    // dokumen FINAL tetapi review pengembang halaman itu masih
    // PENDING_REVIEW. Gerbang menandainya eksplisit supaya tidak
    // tersembunyi di balik milestone yang terlihat selesai.
    const reviewInconsistencies = [];
    stages.forEach(stg => {
      const page = String(stg.page_key || '').toLowerCase();
      if (!page) return;
      const rev = String(((review[page] || {}).status) || '').toUpperCase();
      const subPending = subs.some(x => x.page_key === page &&
        String(x.mode || '').toUpperCase() === 'SUBMIT' &&
        String(x.review_status || '').toUpperCase() === 'PENDING_REVIEW');
      stg.review_pending = rev === 'PENDING_REVIEW' || subPending;
      if (stg.review_pending && stg.status === 'DONE') {
        reviewInconsistencies.push({
          page, stage_index: stg.index, stage_title: stg.title,
          stage_status: stg.status, review_status: 'PENDING_REVIEW'
        });
      }
    });
    return {
      template, template_source: snapshot ? 'snapshot' : 'derived',
      stages, current_index: currentIdx,
      next_index: allDone ? -1 : currentIdx + 1,
      all_done: allDone, archived,
      can_advance: !archived && !allDone && advanceMissing.length === 0,
      can_override_advance: !archived && advanceLock === 'soft_dp',
      advance_lock: advanceLock, advance_missing: advanceMissing,
      can_go_back: !archived && currentIdx > 0,
      dp: {
        stage_index: dpStage ? dpStage.index : -1,
        invoice_no: dpInvoice ? (dpInvoice.invoice_no || '') : '',
        paid: dpPaid, green: dpGreen, work_started: workStarted,
        override_recorded: dpOverride, yellow_flag: yellowFlag,
        daily_reminder: Boolean(yellowFlag && !dpPaid)
      },
      golive: {
        applicable: hasGolive, full_payment: fullPayment,
        locked: Boolean(hasGolive && !fullPayment),
        staging_allowed: true,
        live_url: String(urls.live || cfg.live_url || '').trim(),
        staging_url: String(urls.staging || '').trim()
      },
      handover: {
        applicable: hasBast, uat_applicable: hasUat, uat_pass: uatPass,
        all_signed: signedMissing.length === 0, signed_missing: signedMissing,
        can_send_final: signedMissing.length === 0 && (!hasUat || uatPass) && packageFresh,
        package_fresh: packageFresh
      },
      renewal: Object.assign({}, renewal, {
        na: {
          warranty: Boolean(renewalNa.warranty),
          domain: Boolean(renewalNa.domain),
          hosting: Boolean(renewalNa.hosting)
        },
        na_audit: renewalNa,
        required: template.renewal_dates || [],
        missing: (template.renewal_dates || []).filter(k =>
          !/^\d{4}-\d{2}-\d{2}$/.test(renewal[k] || '') && !renewalNa[k])
      }),
      overrides,
      review_inconsistencies: reviewInconsistencies
    };
  }

/* --- Tab Kerja fase 1 (r167): daftar Menunggu kamu / Menunggu Klien
     diturunkan dari data asli, bukan centang manual. Fungsi murni ini
     satu sumber logika untuk UI pengembang + tes; ia hanya membaca
     metadata yang sudah ada (invoice, generated_documents, kiriman,
     status review, paket final) dan tidak mengubah apa pun.
     Kejadian 20 Des yang wajib tertangkap: invoice termin lama tanpa
     PDF, invoice lunas tanpa kwitansi, kwitansi/dokumen tidak masuk
     paket final, paket final basi (versi beda dari metadata terbaru),
     dokumen siap tapi belum disiapkan kirim / belum ditandatangani. */
  function evaluateWorkQueue(input) {
    const inp = input || {};
    const proj = inp.project || {};
    const cfg = proj.project_config || {};
    const docs = Array.isArray(cfg.generated_documents) ? cfg.generated_documents : [];
    const invoicesAll = (Array.isArray(inp.invoices) ? inp.invoices : [])
      .filter(x => x && String(x.status || '').toUpperCase() !== 'VOID')
      .slice().sort((a, b) =>
        String(a.issue_date || a.created_at || '').localeCompare(String(b.issue_date || b.created_at || '')) ||
        String(a.invoice_no || '').localeCompare(String(b.invoice_no || '')));
    const subs = (Array.isArray(inp.submissions) ? inp.submissions : [])
      .filter(x => x && (!proj.project_id || x.project_id === proj.project_id));
    const review = proj.review_status || {};
    const ho = cfg.document_handover || null;
    const liveUrl = String(((proj.milestones || {}).urls || {}).live || cfg.live_url || '').trim();
    const warrantyEnd = String(cfg.warranty_end_date || '').trim();
    const warrantyNa = Boolean(normalizeRenewalNa(cfg.renewal_na, cfg).warranty);
    const warrantyOk = Boolean(warrantyEnd) || warrantyNa;
    const archived = Boolean(proj.is_archived || cfg.is_archived);
    const latestFor = (kind, invoiceNo) => docs
      .filter(d => d && d.kind === kind &&
        (!invoiceNo || d.invoice_no === invoiceNo || d.doc_no === invoiceNo))
      .slice().sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0))[0] || null;
    const pageApproved = (page) => {
      const rev = String(((review[page] || {}).status) || '').toUpperCase();
      if (rev === 'APPROVED') return true;
      if (rev === 'REVISION_NEEDED') return false;
      return subs.some(x => x.page_key === page &&
        String(x.mode || '').toUpperCase() === 'SUBMIT' &&
        String(x.review_status || '').toUpperCase() === 'APPROVED');
    };
    const phases = ((proj.milestones && Array.isArray(proj.milestones.phases))
      ? proj.milestones.phases : []).filter(ph => ph && ph.enabled !== false);
    const currentIdx = phases.findIndex(ph => ph.status === 'IN_PROGRESS');
    const pendingIdx = phases.findIndex(ph => ph.status === 'PENDING');
    const curIdx = currentIdx >= 0 ? currentIdx
      : (pendingIdx >= 0 ? pendingIdx : phases.length - 1);
    const currentStage = curIdx >= 0 ? phases[curIdx] : null;
    const nextStage = curIdx >= 0 && curIdx + 1 < phases.length ? phases[curIdx + 1] : null;
    const allDone = phases.length > 0 && phases.every(ph => ph.status === 'DONE');

    const dev = [];
    const client = [];
    const addDev = (code, textId, textEn, extra) =>
      dev.push(Object.assign({ code, text_id: textId, text_en: textEn }, extra || {}));
    const addClient = (code, textId, textEn, extra) =>
      client.push(Object.assign({ code, text_id: textId, text_en: textEn }, extra || {}));

    const invoiceRows = invoicesAll.map(inv => ({
      invoice: inv,
      invoice_doc: latestFor('invoice', inv.invoice_no),
      kwitansi_doc: latestFor('kwitansi', inv.invoice_no)
    }));
    const docKinds = ['proposal', 'sla', 'bast', 'summary', 'onesheet', 'uat'];
    const documents = docKinds.map(kind => ({ kind, document: latestFor(kind) }));

    if (!archived) {
      // Per termin: PDF invoice + kwitansi invoice lunas (termasuk termin lama).
      invoiceRows.forEach(row => {
        const inv = row.invoice;
        const st = String(inv.status || '').toUpperCase();
        const no = inv.invoice_no || '-';
        if (st === 'DRAFT') {
          addDev('invoice_draft',
            'Invoice ' + no + ' masih Draf — tinjau lalu terbitkan.',
            'Invoice ' + no + ' is still a draft — review and issue it.',
            { kind: 'invoice', invoice_no: no, action: 'invoices' });
          return;
        }
        if (!row.invoice_doc || !row.invoice_doc.drive_url) {
          addDev('invoice_pdf_missing',
            'Siap Pratinjau: PDF invoice ' + no + ' belum diterbitkan. Sistem sudah menyiapkan datanya; pratinjau lalu terbitkan satu klik.',
            'Ready to Preview: invoice ' + no + ' PDF is not issued yet. Preview it and issue in one click.',
            { kind: 'invoice', invoice_no: no, action: 'doc_issue', ready_preview: true });
        } else if (st === 'PAID' && row.invoice_doc.status_label &&
            ['LUNAS', 'PAID'].indexOf(String(row.invoice_doc.status_label).toUpperCase()) < 0) {
          addDev('doc_status_stale',
            'Siap Pratinjau: PDF invoice ' + no + ' masih berstatus ' + row.invoice_doc.status_label +
              ' padahal sudah lunas. Terbitkan versi terbaru dari pratinjau.',
            'Ready to Preview: invoice ' + no + ' PDF still says ' + row.invoice_doc.status_label +
              ' although it is paid. Issue the latest version from preview.',
            { kind: 'invoice', invoice_no: no, action: 'doc_issue', ready_preview: true });
        }
        if (st === 'PAID' && (!row.kwitansi_doc || !row.kwitansi_doc.drive_url)) {
          addDev('kwitansi_missing',
            'Siap Pratinjau: invoice ' + no + ' sudah lunas, kwitansinya sudah disiapkan sistem. Pratinjau lalu terbitkan satu klik.',
            'Ready to Preview: invoice ' + no + ' is paid and its receipt is prepared. Preview it and issue in one click.',
            { kind: 'kwitansi', invoice_no: no, action: 'doc_issue', ready_preview: true });
        } else if (st === 'PAID' && row.kwitansi_doc && row.kwitansi_doc.status_label &&
            ['LUNAS', 'PAID'].indexOf(String(row.kwitansi_doc.status_label).toUpperCase()) < 0) {
          addDev('doc_status_stale',
            'Siap Pratinjau: kwitansi invoice ' + no + ' masih berstatus ' + row.kwitansi_doc.status_label +
              '. Terbitkan ulang dari pratinjau agar sesuai standar.',
            'Ready to Preview: receipt for invoice ' + no + ' still says ' + row.kwitansi_doc.status_label +
              '. Re-issue it from preview to meet the standard.',
            { kind: 'kwitansi', invoice_no: no, action: 'doc_issue', ready_preview: true });
        }
        if (st !== 'PAID' && (inv.has_payment_proof || inv.payment_proof_url)) {
          addDev('payment_proof_review',
            'Bukti bayar invoice ' + no + ' menunggu verifikasi kamu.',
            'Payment proof for invoice ' + no + ' is waiting for your verification.',
            { kind: 'invoice', invoice_no: no, action: 'invoices' });
        } else if (st !== 'PAID') {
          addClient('invoice_unpaid',
            'Pembayaran invoice ' + no + (st === 'OVERDUE' ? ' (lewat jatuh tempo)' : '') + ' menunggu klien.',
            'Payment for invoice ' + no + (st === 'OVERDUE' ? ' (overdue)' : '') + ' is waiting on the client.',
            { kind: 'invoice', invoice_no: no });
        }
      });

      // Dokumen non-invoice yang tahapnya sudah menuntut.
      const bastApproved = pageApproved('bast');
      documents.forEach(row => {
        const kind = row.kind;
        const doc = row.document;
        const label = { proposal: 'Proposal & SOW', sla: 'SLA', bast: 'BAST',
          summary: 'Ringkasan Progres', onesheet: 'Ringkasan Proyek Satu Halaman',
          uat: 'Persetujuan UAT' }[kind] || kind;
        const demanded = (kind === 'proposal' && (inp.proposalFinalized === true || pageApproved('proposal'))) ||
          (kind === 'bast' && bastApproved) ||
          (kind === 'uat' && pageApproved('uat')) ||
          ((kind === 'sla' || kind === 'summary' || kind === 'onesheet') && (bastApproved || Boolean(ho)));
        if (!doc && demanded) {
          const missingBits = kind === 'onesheet'
            ? [!liveUrl ? 'tautan live kosong' : '', !warrantyOk ? 'tanggal akhir garansi kosong' : ''].filter(Boolean)
            : [];
          addDev('doc_pdf_missing',
            'Siap Pratinjau: ' + label + ' sudah disiapkan sistem dan belum diterbitkan.' +
              (missingBits.length ? ' Terbit terblokir sampai ' + missingBits.join(' dan ') + ' diisi.' : ' Pratinjau lalu terbitkan satu klik.'),
            'Ready to Preview: ' + label + ' is prepared and not issued yet.' +
              (missingBits.length ? ' Issuing is blocked until the live link and warranty end date are filled in.' : ' Preview it and issue in one click.'),
            { kind, action: 'doc_issue', ready_preview: true });
        }
        // Sudah ditandatangani/disetujui tapi PDF masih DRAF: versi FINAL
        // disiapkan sistem, tinggal pratinjau + satu klik terbit.
        const signedKind = kind === 'proposal' ? (inp.proposalFinalized === true || pageApproved('proposal'))
          : (kind === 'bast' ? bastApproved : (kind === 'uat' ? pageApproved('uat') : false));
        if (doc && signedKind && doc.status_label &&
            String(doc.status_label).toUpperCase() !== 'FINAL') {
          addDev('doc_final_missing',
            'Siap Pratinjau: ' + label + ' sudah ditandatangani/disetujui tapi PDF v' + (doc.version || 1) +
              ' masih ' + doc.status_label + '. Versi FINAL sudah disiapkan; pratinjau lalu terbitkan satu klik.',
            'Ready to Preview: ' + label + ' is signed/approved but PDF v' + (doc.version || 1) +
              ' still says ' + doc.status_label + '. The FINAL version is prepared; preview and issue in one click.',
            { kind, action: 'doc_issue', ready_preview: true });
        }
        if (kind === 'onesheet' && doc && (!liveUrl || !warrantyOk)) {
          addDev('onesheet_data_missing',
            'Ringkasan Proyek Satu Halaman sudah terbit tapi ' +
              [!liveUrl ? 'tautan live' : '', !warrantyOk ? 'tanggal akhir garansi' : ''].filter(Boolean).join(' dan ') +
              ' sekarang kosong. Isi dulu, lalu terbitkan ulang dari pratinjau.',
            'The one-page project summary is issued but the live link and/or warranty end date is now empty. Fill them in, then re-issue from preview.',
            { kind, action: 'doc_issue', ready_preview: true });
        }
        if (doc && (kind === 'proposal' || kind === 'bast' || kind === 'uat') &&
            !pageApproved(kind === 'proposal' ? 'proposal' : kind)) {
          if (!doc.send_prepared_at && !doc.pending_resend) {
            addDev('doc_ready_unsent',
              label + ' v' + (doc.version || 1) + ' siap tapi belum disiapkan kirim ke klien.',
              label + ' v' + (doc.version || 1) + ' is ready but has not been prepared to send to the client.',
              { kind, action: 'doc_wa' });
          } else {
            addClient('doc_unsigned',
              'Tanda tangan/persetujuan ' + label + ' menunggu klien.',
              label + ' signature/approval is waiting on the client.',
              { kind });
          }
        }
      });

      // Panduan dasar gratis termasuk: lampiran infografis + handbook
      // wajib ada sebelum paket final dikirim (r190). Tanpa pilihan
      // panduan tidak ada item ini (bukan utang tahap).
      const addonOfferQ = normalizeAddonOffer(cfg.addon_offer);
      if (addonOfferQ.configured && addonOfferQ.guide_included && (bastApproved || ho)) {
        const missingGuides = ['guide_infographic', 'guide_handbook']
          .filter(k => !latestFor(k) || !latestFor(k).drive_url);
        if (missingGuides.length) {
          addDev('guide_attachment_missing',
            'Panduan dasar staff termasuk gratis, tapi lampiran ' +
              missingGuides.map(k => k === 'guide_infographic' ? 'infografis' : 'handbook').join(' + ') +
              ' belum terdaftar. Daftarkan tautan Drive-nya di panel Panduan & Add-on tab Kerja supaya portal dan folder final sama isinya.',
            'The free basic staff guide is included, but its ' +
              missingGuides.map(k => k === 'guide_infographic' ? 'infographic' : 'handbook').join(' + ') +
              ' attachment is not registered yet. Register its Drive link in the Guide & Add-ons panel so portal and final folder match.',
            { kind: missingGuides[0], action: 'guide_attach' });
        }
      }

      // Proyek kustom (r192): rincian harga belum diisi developer dan
      // tawaran maintenance tanpa harga tidak boleh diam-diam macet.
      const pricingLinesQ = Array.isArray(cfg.pricing_lines) ? cfg.pricing_lines : [];
      const unpricedLines = pricingLinesQ.filter(l => l && !(Number(l.amount) > 0));
      if (pricingLinesQ.length && unpricedLines.length && !pageApproved('proposal')) {
        addDev('custom_pricing_unfilled',
          'Rincian harga proyek kustom belum lengkap: ' + unpricedLines.map(l => l.label).join(', ') +
            ' nominalnya masih kosong. Isi di tab Template / proyek sebelum proposal dikirim; sistem tidak mengarang harga.',
          'Custom project pricing is incomplete: ' + unpricedLines.map(l => l.label).join(', ') +
            ' still has no amount. Fill it in before sending the proposal; the system never invents prices.',
          { action: 'documents' });
      }
      if (cfg.maintenance_plan && cfg.maintenance_plan.offered &&
          !(addonOfferQ.items && addonOfferQ.items.assistance && addonOfferQ.items.assistance.price > 0)) {
        addDev('custom_maintenance_price_unset',
          'Pendampingan/maintenance ditawarkan untuk proyek kustom ini, tapi harganya belum diatur. Atur di Pengaturan (harga add-on pendampingan) atau per proyek sebelum ditawarkan ke klien.',
          'Assistance/maintenance is offered for this custom project but its price is not set. Set it in Settings or per project before offering it to the client.',
          { action: 'documents' });
      }

      // Metadata dokumen terbaru yang bermasalah: versi baru belum
      // dikonfirmasi kirim ulang, link hilang/privat, versi tergantikan.
      const latestDocs = documents.map(r => r.document).filter(Boolean)
        .concat(invoiceRows.flatMap(r => [r.invoice_doc, r.kwitansi_doc].filter(Boolean)));
      const seenDoc = {};
      latestDocs.forEach(doc => {
        const key = doc.kind + '|' + (doc.invoice_no || doc.doc_no || '');
        if (seenDoc[key]) return;
        seenDoc[key] = true;
        const label = (doc.title || doc.kind) + (doc.invoice_no ? ' ' + doc.invoice_no : '');
        const stampMissing = doc.has_stamp === false ||
          (doc.snapshot && doc.snapshot.has_stamp === false);
        if (stampMissing) {
          addDev('doc_standard_outdated',
            'Siap Pratinjau: ' + label + ' v' + (doc.version || 1) +
              ' tidak memenuhi standar dokumen sekarang (stempel/tanda tangan penanggung jawab tidak ada). Generate ulang lewat pratinjau yang sama.',
            'Ready to Preview: ' + label + ' v' + (doc.version || 1) +
              ' does not meet the current document standard (responsible-party stamp/signature missing). Regenerate it through the same preview.',
            { kind: doc.kind, invoice_no: doc.invoice_no || '', action: 'doc_issue', ready_preview: true });
        }
        if (doc.pending_resend) {
          addDev('doc_pending_resend',
            label + ' v' + (doc.version || 1) + ' versi baru siap, belum dikonfirmasi kirim ulang.',
            label + ' v' + (doc.version || 1) + ' new version is ready, resend not confirmed yet.',
            { kind: doc.kind, invoice_no: doc.invoice_no || '', action: 'documents' });
        } else if (doc.superseded_by) {
          addDev('doc_superseded_latest',
            label + ' versi terbaru tercatat tergantikan v' + doc.superseded_by + ' — periksa metadata dokumen.',
            label + ' latest version is marked superseded by v' + doc.superseded_by + ' — check document metadata.',
            { kind: doc.kind, invoice_no: doc.invoice_no || '', action: 'documents' });
        } else if (!doc.drive_url || doc.sharing === 'private') {
          addDev('doc_link_private',
            label + ' v' + (doc.version || 1) + ' link Drive-nya ' +
              (doc.drive_url ? 'masih privat' : 'belum ada') + '.',
            label + ' v' + (doc.version || 1) + ' Drive link is ' +
              (doc.drive_url ? 'still private' : 'missing') + '.',
            { kind: doc.kind, invoice_no: doc.invoice_no || '', action: 'documents' });
        }
      });

      // Revisi klien selesai: dokumen terdampak masuk Siap Pratinjau,
      // versi baru satu klik terbit, versi lama dicabut oleh alur terbit.
      const revisionDocsByPage = { proposal: ['proposal', 'sla'], bast: ['bast', 'summary', 'onesheet'],
        uat: ['uat', 'summary'], golive: ['summary', 'onesheet'], data: ['summary'],
        revisi: ['proposal', 'summary'] };
      (Array.isArray(cfg.decision_log) ? cfg.decision_log : [])
        .filter(d => d && d.recorded_by === 'Klien' && d.revision_status === 'DONE' && d.revision_done_at)
        .forEach(d => {
          (revisionDocsByPage[d.page_key] || ['summary']).forEach(kind => {
            const doc = latestFor(kind);
            const issuedAt = doc ? String(doc.created_at || doc.issued_at || '') : '';
            if (doc && issuedAt && issuedAt >= d.revision_done_at) return;
            const label = { proposal: 'Proposal & SOW', sla: 'SLA', bast: 'BAST',
              summary: 'Ringkasan Progres', onesheet: 'Ringkasan Proyek Satu Halaman',
              uat: 'Persetujuan UAT' }[kind] || kind;
            addDev('doc_revision_pending',
              'Siap Pratinjau: revisi klien selesai, ' + label + ' terdampak. Terbitkan versi baru satu klik; versi lama otomatis tergantikan dan dicabut.',
              'Ready to Preview: client revision done, ' + label + ' is affected. Issue the new version in one click; the old version is superseded and revoked.',
              { kind, action: 'doc_issue', ready_preview: true });
          });
        });

      // Paket/folder final belum terbarui terhadap metadata terbaru. Bandingkan
      // isi paket dengan versi TERBARU tiap kind|invoice_no dari
      // SEMUA generated_documents (audit Edelweiss 20 Des: summary v3
      // + onesheet v2 hasil auto-update tidak masuk paket v2/v1 dan
      // tidak terlaporkan karena perbandingan lama hanya melihat
      // dokumen yang terhubung invoice/kind aktif saat itu).
      if (ho && Array.isArray(ho.documents)) {
        const keyOf = (kind, invoiceNo) => kind + '|' +
          ((kind === 'invoice' || kind === 'kwitansi') ? String(invoiceNo || '') : '');
        const inPackage = {};
        ho.documents.forEach(d => {
          inPackage[keyOf(d.kind, d.invoice_no)] = Number(d.version) || 1;
        });
        const activeInvoiceNos = {};
        invoicesAll.forEach(inv => { activeInvoiceNos[inv.invoice_no] = true; });
        const expected = {};
        docs.forEach(doc => {
          if (!doc || !doc.kind) return;
          const k = keyOf(doc.kind, doc.invoice_no);
          if ((doc.kind === 'invoice' || doc.kind === 'kwitansi') &&
              !activeInvoiceNos[doc.invoice_no] && inPackage[k] === undefined) return;
          expected[k] = Math.max(expected[k] || 0, Number(doc.version) || 1);
        });
        (Array.isArray(ho.sync_pending) ? ho.sync_pending : []).forEach(sp => {
          if (sp && sp.kind) {
            const k = keyOf(sp.kind, sp.invoice_no);
            if (inPackage[k] === expected[k]) inPackage[k] = (expected[k] || 1) - 1;
          }
        });
        const mismatches = [];
        Object.keys(expected).forEach(k => {
          if (inPackage[k] === undefined) mismatches.push(k.split('|')[0] + ' belum masuk paket final');
          else if (inPackage[k] !== expected[k]) {
            mismatches.push(k.split('|')[0] + ' di paket v' + inPackage[k] + ', terbaru v' + expected[k]);
          }
        });
        Object.keys(inPackage).forEach(k => {
          if (expected[k] === undefined) mismatches.push(k.split('|')[0] + ' di paket tidak ada di metadata terbaru');
        });
        if (mismatches.length) {
          addDev('final_package_stale',
            'Siap Pratinjau: folder final belum terbarui (' + mismatches.join('; ') +
              '). Sinkronisasi paket sudah disiapkan; pratinjau isinya lalu sinkronkan satu klik agar folder final dan portal sama persis versi terbaru.',
            'Ready to Preview: final folder is outdated (' + mismatches.join('; ') +
              '). Package sync is prepared; preview its contents and sync in one click so the final folder and portal hold identical latest versions.',
            { action: 'final_sync', ready_preview: true });
        }
        if (ho.sharing === 'private' || !ho.folder_url) {
          addDev('final_package_private',
            'Folder final ' + (ho.folder_url ? 'berbaginya masih privat' : 'link-nya belum ada') + '.',
            'Final folder ' + (ho.folder_url ? 'sharing is still private' : 'link is missing') + '.',
            { action: 'handover' });
        }
        if (ho.status !== 'received' && ho.folder_url) {
          addClient('handover_receipt',
            'Konfirmasi terima paket dokumen final menunggu klien.',
            'Final document package receipt confirmation is waiting on the client.',
            {});
        }
      }

      // Review pengembang menunggu (satu baris per halaman) dari DUA
      // sumber: kiriman PENDING_REVIEW dan review_status per halaman.
      // Audit Edelweiss 20 Des: uat/golive/bast PENDING_REVIEW sejak
      // 11:15 tidak terlihat karena antrean lama hanya membaca
      // kiriman, padahal milestone sudah DONE dan dokumen FINAL.
      // Item ini membawa aksi Setujui langsung di Menunggu kamu.
      const pendingPages = {};
      subs.forEach(s => {
        if (String(s.mode || '').toUpperCase() === 'SUBMIT' &&
            String(s.review_status || '').toUpperCase() === 'PENDING_REVIEW') {
          const pg = String(s.page_key || '').toLowerCase();
          if (pg && !pendingPages[pg]) {
            pendingPages[pg] = { submission_id: s.submission_id || '' };
          }
        }
      });
      Object.keys(review).forEach(page => {
        const pg = String(page || '').toLowerCase();
        if (pg && String(((review[page] || {}).status) || '').toUpperCase() === 'PENDING_REVIEW' &&
            !pendingPages[pg]) {
          pendingPages[pg] = { submission_id: '' };
        }
      });
      Object.keys(pendingPages).forEach(page => {
        const stage = phases.find(ph =>
          String(ph.page_key || '').toLowerCase() === page) || null;
        const stageDone = Boolean(stage && stage.status === 'DONE');
        addDev('submission_review',
          'Review halaman ' + page + ' masih PENDING_REVIEW menunggu persetujuanmu.' +
            (stageDone
              ? ' Inkonsisten: tahap ' + (stage.title || page) + ' sudah DONE, jadi review ini nyangkut tidak terlihat.'
              : ''),
          'Page ' + page + ' review is still PENDING_REVIEW waiting for your approval.' +
            (stageDone
              ? ' Inconsistent: stage ' + (stage.title || page) + ' is already DONE, so this review was stuck invisibly.'
              : ''),
          { page, action: 'review_approve',
            submission_id: pendingPages[page].submission_id || '',
            stage_done: stageDone, inconsistent: stageDone });
      });

      // Giliran klien pada tahap berjalan / revisi yang diminta.
      Object.keys(review).forEach(page => {
        if (String(((review[page] || {}).status) || '').toUpperCase() === 'REVISION_NEEDED' &&
            (!proj.active_pages || proj.active_pages[page] !== false)) {
          addClient('page_revision_needed',
            'Perbaikan halaman ' + page + ' menunggu klien.',
            'Fixes on page ' + page + ' are waiting on the client.',
            { page });
        }
      });
      const curPage = currentStage && String(currentStage.page_key || '').trim().toLowerCase();
      if (currentStage && currentStage.status === 'IN_PROGRESS' &&
          (curPage === 'data' || curPage === 'revisi') &&
          !pendingPages[curPage] && !pageApproved(curPage) &&
          !client.some(x => x.page === curPage)) {
        addClient('stage_client_turn',
          'Tahap ' + (currentStage.title || curPage) + ' menunggu isian/tindakan klien.',
          'Stage ' + (currentStage.title || curPage) + ' is waiting on client input/action.',
          { page: curPage });
      }
    }

    // Fase 3: gerbang tahap dihitung dari data yang sama; kerja yang
    // sudah jalan sebelum DP hijau = penanda kuning + pengingat harian
    // di Menunggu kamu sampai checklist DP beres (rencana 3.2).
    const stageGates = evaluateStageGates({
      project: proj, invoices: invoicesAll, submissions: subs,
      latestStates: inp.latestStates, proposalFinalized: inp.proposalFinalized
    });
    if (!archived && stageGates.dp.daily_reminder) {
      const today = String(inp.today || new Date().toISOString().slice(0, 10));
      dev.unshift({
        code: 'dp_daily_reminder',
        text_id: 'Pengingat harian ' + today + ': kerja sudah jalan tapi DP' +
          (stageGates.dp.invoice_no ? ' (invoice ' + stageGates.dp.invoice_no + ')' : '') +
          ' belum masuk. Penanda kuning tetap tampil sampai checklist DP hijau.',
        text_en: 'Daily reminder ' + today + ': work has started but the DP' +
          (stageGates.dp.invoice_no ? ' (invoice ' + stageGates.dp.invoice_no + ')' : '') +
          ' has not been received. The yellow flag stays until the DP checklist is green.',
        kind: 'invoice', invoice_no: stageGates.dp.invoice_no,
        action: 'invoices', yellow_flag: true, reminder_date: today
      });
    }

    // Fase 5 (rencana 8): pengingat perpanjangan garansi/domain/hosting
    // masuk Menunggu kamu developer saja, 1 bulan sebelum berakhir lalu
    // diulang lebih dekat (7 hari / lewat) bila belum ditindaklanjuti.
    // N/A dihormati; tidak ada pesan otomatis ke klien.
    evaluateRenewalReminders([proj], inp.today).forEach(rem => {
      addDev('renewal_' + rem.kind + '_reminder',
        'Pengingat perpanjangan: ' + rem.label_id + ' berakhir ' + rem.end_date +
          ' (' + (rem.days_left < 0 ? 'sudah lewat ' + Math.abs(rem.days_left) + ' hari'
            : rem.days_left === 0 ? 'hari ini' : rem.days_left + ' hari lagi') +
          '). Sumber: ' + rem.source + '. Penawaran ke klien keputusanmu, tidak otomatis.',
        'Renewal reminder: ' + rem.label_en + ' ends ' + rem.end_date +
          ' (' + (rem.days_left < 0 ? Math.abs(rem.days_left) + ' day(s) overdue'
            : rem.days_left === 0 ? 'today' : rem.days_left + ' day(s) left') +
          '). Source: ' + rem.source + '. Offering renewal to the client is your call, never automatic.',
        { action: 'renewal', renewal_kind: rem.kind, end_date: rem.end_date,
          days_left: rem.days_left, renewal_level: rem.level });
    });

    const gate = archived ? 'archived'
      : dev.length ? 'blocked_dev'
      : client.length ? 'waiting_client'
      : allDone ? 'done' : 'ready';
    return {
      dev, client, gate,
      current_stage: currentStage, next_stage: nextStage, phases,
      invoices: invoiceRows, documents, stage_gates: stageGates,
      dev_count: dev.length, client_count: client.length
    };
  }


  /* --- Fase 5 portal simple + notifikasi (r175, rencana 7 + 8) ---
     Fungsi murni bersama UI/mock/tes; backend punya cerminnya.
     Portal: tiga hal utama + peta perjalanan, link mendarat menurut
     prioritas tindakan > progres berjalan/terakhir > ringkasan final.
     Bahasa per proyek dipilih di awal (bawaan ID untuk proyek lama),
     dokumen + portal hanya bahasa itu, glosarium ID/EN berpasangan.
     Notifikasi hanya ke developer: tanda tangan + pembayaran cair
     langsung dengan langkah berikutnya + tautan pratinjau; sisanya
     rangkuman pagi/sore (sore hanya bila berubah / menunggu >1 hari).
     Pengingat perpanjangan 1 bulan lalu 7 hari, N/A dihormati.
     Mode libur/sakit: portal jujur tidak aktif sampai tanggalnya,
     non-mendesak ditahan, tanda tangan/pembayaran tetap langsung
     kecuali developer memilih menahannya juga; berakhir otomatis. */
  const PORTAL_GLOSSARY = {
    progress: ['Progres', 'Progress'],
    documents: ['Dokumen', 'Documents'],
    help: ['Bantuan', 'Help'],
    current_stage: ['Tahap sekarang', 'Current stage'],
    your_action: ['Yang perlu Anda lakukan', 'What you need to do'],
    journey: ['Perjalanan proyek', 'Project journey'],
    done: ['Selesai', 'Done'],
    running: ['Sedang dikerjakan', 'In progress'],
    upcoming: ['Menyusul', 'Coming up'],
    download: ['Unduh', 'Download'],
    paid: ['Lunas', 'Paid'],
    due_date: ['Jatuh tempo', 'Due date'],
    sign: ['Tanda tangan', 'Sign'],
    pay: ['Bayar', 'Pay'],
    warranty_until: ['Garansi sampai', 'Warranty until'],
    final_summary: ['Ringkasan & dokumen final', 'Final summary & documents'],
    waiting_payment: ['Menyusul setelah pembayaran diterima', 'Coming up after payment is received'],
    waiting_previous: ['Menyusul setelah yang sedang dikerjakan selesai', 'Coming up after the current work is finished'],
    waiting_review: ['Menunggu peninjauan', 'Waiting for review']
  };
  function portalTerm(key, en) {
    const pair = PORTAL_GLOSSARY[key];
    return pair ? pair[en ? 1 : 0] : key;
  }
  function normalizeProjectLanguage(raw) {
    return String(raw || '').trim().toLowerCase() === 'en' ? 'en' : 'id';
  }
  function projectLanguageOf(project) {
    const p = project || {};
    const cfg = p.project_config || {};
    return normalizeProjectLanguage(
      cfg.project_language || p.project_language || cfg.language || '');
  }
  // Prioritas link portal (keputusan 13): tindakan klien menunggu dulu,
  // lalu progres berjalan/terakhir diperbarui, lalu ringkasan final.
  function resolvePortalLanding(input) {
    const inp = input || {};
    const actions = (Array.isArray(inp.actionPages) ? inp.actionPages : [])
      .filter(Boolean);
    if (actions.length) return { page: actions[0], reason: 'action' };
    if (inp.allDone) {
      return { page: inp.documentsPage || 'dokumen', reason: 'final' };
    }
    const current = String(inp.currentPage || '').trim();
    if (current) return { page: current, reason: 'progress' };
    const latest = String(inp.latestPage || '').trim();
    if (latest) return { page: latest, reason: 'progress' };
    return { page: inp.progressPage || 'progres', reason: 'progress' };
  }
  // Peta perjalanan klien (keputusan 22, 20 Des 2026): ringkasan
  // status manusiawi saja — Selesai / Sedang dikerjakan / Menyusul.
  // Tanpa daftar langkah internal, tanpa nama tahap teknis, tanpa
  // kosakata terkunci; alasan menyusul kalimat manusia.
  function buildJourneyMap(stages, ctx) {
    const list = Array.isArray(stages) ? stages : [];
    const c = ctx || {};
    if (!list.length) return [];
    const doneCount = list.filter(s => s && s.done).length;
    const allDone = doneCount === list.length;
    const out = [];
    if (doneCount > 0) out.push({ state: 'done', count: doneCount,
      label_id: portalTerm('done', false), label_en: portalTerm('done', true),
      reason_id: '', reason_en: '' });
    if (allDone) return out;
    out.push({ state: 'current',
      label_id: portalTerm('running', false),
      label_en: portalTerm('running', true), reason_id: '', reason_en: '' });
    const rest = list.filter(s => s && !s.done);
    if (rest.length > 1) {
      const payGate = c.unpaid && rest.slice(1).some(s =>
        ['golive', 'bast', 'handover'].indexOf(String(s.key || '')) !== -1);
      out.push({ state: 'upcoming',
        label_id: portalTerm('upcoming', false),
        label_en: portalTerm('upcoming', true),
        reason_id: portalTerm(payGate ? 'waiting_payment' : 'waiting_previous', false),
        reason_en: portalTerm(payGate ? 'waiting_payment' : 'waiting_previous', true) });
    }
    return out;
  }
  const RENEWAL_LABELS = {
    warranty: ['garansi', 'warranty'],
    domain: ['domain', 'domain'],
    hosting: ['hosting', 'hosting']
  };
  function daysBetweenIso(fromIso, toIso) {
    const a = Date.parse(String(fromIso || '').slice(0, 10) + 'T00:00:00Z');
    const b = Date.parse(String(toIso || '').slice(0, 10) + 'T00:00:00Z');
    if (!isFinite(a) || !isFinite(b)) return null;
    return Math.round((b - a) / 86400000);
  }
  // Pengingat perpanjangan developer saja: <=30 hari (sebulan), diulang
  // <=7 hari dan saat lewat, selama belum ditindaklanjuti (renewal_ack
  // untuk tanggal berakhir yang sama). N/A dan tanggal kosong dilewati.
  function evaluateRenewalReminders(projects, todayIso) {
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(todayIso || '').trim())
      ? String(todayIso).trim()
      : new Date().toISOString().slice(0, 10);
    const out = [];
    (Array.isArray(projects) ? projects : []).forEach(proj => {
      if (!proj) return;
      const cfg = proj.project_config || {};
      const na = normalizeRenewalNa(cfg.renewal_na, cfg);
      const ack = (cfg.renewal_ack && typeof cfg.renewal_ack === 'object')
        ? cfg.renewal_ack : {};
      ['warranty', 'domain', 'hosting'].forEach(kind => {
        if (na[kind]) return;
        const end = String(cfg[kind + '_end_date'] || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return;
        const days = daysBetweenIso(today, end);
        if (days === null || days > 30) return;
        const ackEntry = ack[kind];
        if (ackEntry && String(ackEntry.end_date || '') === end) return;
        const by = String(cfg.renewal_updated_by || cfg.warranty_updated_by || '').trim();
        const at = String(cfg.renewal_updated_at || cfg.warranty_updated_at || '').trim();
        out.push({
          project_id: String(proj.project_id || ''),
          project_name: String(proj.brand_name || proj.client_name || proj.project_id || ''),
          kind, label_id: RENEWAL_LABELS[kind][0], label_en: RENEWAL_LABELS[kind][1],
          end_date: end, days_left: days,
          level: days < 0 ? 'overdue' : (days <= 7 ? 'week' : 'month'),
          source: 'tanggal akhir ' + RENEWAL_LABELS[kind][0] + ' tercatat di proyek' +
            (by ? ' oleh ' + by : '') + (at ? ' pada ' + at : ''),
          developer_only: true, client_message: false
        });
      });
    });
    return out.sort((a, b) => a.days_left - b.days_left ||
      String(a.project_id).localeCompare(String(b.project_id)));
  }
  function holidayModeState(raw, todayIso) {
    const h = (raw && typeof raw === 'object') ? raw : {};
    const until = /^\d{4}-\d{2}-\d{2}$/.test(String(h.until || '').trim())
      ? String(h.until).trim() : '';
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(todayIso || '').trim())
      ? String(todayIso).trim() : new Date().toISOString().slice(0, 10);
    const active = Boolean(until) && today <= until;
    const holdUrgent = h.hold_urgent === true;
    const untilId = until ? formatDateDisplay(until, until) : '';
    return {
      active, until, expired: Boolean(until) && !active,
      hold_urgent: holdUrgent,
      hold_non_urgent: active,
      urgent_immediate: !active || !holdUrgent,
      notice_id: active
        ? 'Sedang tidak aktif sampai ' + untilId +
          '. Portal dan pembayaran tetap bisa dilakukan; pesan tetap diterima dan dibalas setelah tanggal tersebut.'
        : '',
      notice_en: active
        ? 'Currently inactive until ' + untilId +
          '. The portal and payments still work; messages are received and answered after that date.'
        : '',
      developer_reminder: active && daysBetweenIso(today, until) !== null &&
        daysBetweenIso(today, until) <= 1
    };
  }
  // Peristiwa notifikasi developer: langkah berikutnya + tautan
  // pratinjau (tab Kerja antrean Siap Pratinjau proyek itu).
  function notificationEventModel(type, project, extra) {
    const p = project || {};
    const pid = String(p.project_id || (extra && extra.project_id) || '');
    const name = String(p.brand_name || p.client_name || pid || '');
    const page = String((extra && extra.page_key) || '');
    const invoiceNo = String((extra && extra.invoice_no) || '');
    const isSig = type === 'signature_received';
    return {
      type: isSig ? 'signature_received' : 'payment_received',
      project_id: pid, project_name: name,
      page_key: page, invoice_no: invoiceNo,
      immediate: true, developer_only: true,
      next_step_id: isSig
        ? 'Periksa tanda tangan' + (page ? ' halaman ' + page : '') +
          ', lalu terbitkan versi FINAL dokumennya dari antrean Siap Pratinjau.'
        : 'Pembayaran' + (invoiceNo ? ' invoice ' + invoiceNo : '') +
          ' cair. Periksa lalu terbitkan kwitansi + versi LUNAS dari antrean Siap Pratinjau.',
      next_step_en: isSig
        ? 'Review the signature' + (page ? ' on page ' + page : '') +
          ', then issue the FINAL document version from the Ready to Preview queue.'
        : 'Payment' + (invoiceNo ? ' for invoice ' + invoiceNo : '') +
          ' received. Review it, then issue the receipt + PAID version from the Ready to Preview queue.',
      preview_link: '?developer=1&tab=kerja' +
        (pid ? '&project=' + encodeURIComponent(pid) : '') + '#siap-pratinjau'
    };
  }
  // Rangkuman pagi/sore Menunggu kamu. Sore hanya dikirim bila berubah
  // sejak pagi atau ada yang menunggu >1 hari; mode libur menahan
  // non-mendesak (digabung sesudah mode berakhir).
  function evaluateNotificationSummary(input) {
    const inp = input || {};
    const queue = Array.isArray(inp.queue) ? inp.queue : [];
    const renewal = Array.isArray(inp.renewal) ? inp.renewal : [];
    const events = Array.isArray(inp.events) ? inp.events : [];
    const holiday = inp.holiday && typeof inp.holiday === 'object'
      ? inp.holiday : holidayModeState(null);
    const nowMs = inp.now ? Date.parse(inp.now) : Date.now();
    const fingerprint = queue.map(q => String(q.code || '') + ':' +
      String(q.project_id || '') + ':' + String(q.invoice_no || q.kind || ''))
      .concat(renewal.map(r => 'renewal:' + r.project_id + ':' + r.kind + ':' + r.end_date))
      .sort().join('|');
    const waitingOverDay = queue.some(q => {
      const since = q && (q.since || q.created_at || q.updated_at);
      const t = since ? Date.parse(since) : NaN;
      return isFinite(t) && isFinite(nowMs) && (nowMs - t) > 86400000;
    });
    const period = inp.period === 'evening' ? 'evening' : 'morning';
    let send = queue.length > 0 || renewal.length > 0;
    let reason = send ? 'waiting_items' : 'nothing_waiting';
    if (period === 'evening' && send) {
      const changed = String(inp.morningFingerprint || '') !== fingerprint;
      if (!changed && !waitingOverDay) { send = false; reason = 'unchanged_since_morning'; }
      else reason = changed ? 'changed_since_morning' : 'waiting_over_a_day';
    }
    const held = Boolean(holiday.active) && send;
    if (held) { send = false; reason = 'holiday_hold'; }
    return {
      period, send, held, reason, fingerprint,
      waiting_count: queue.length, renewal_count: renewal.length,
      waiting_over_day: waitingOverDay,
      urgent_events: events.filter(e => e && e.immediate &&
        (!holiday.active || holiday.urgent_immediate)),
      held_events: events.filter(e => e && e.immediate &&
        holiday.active && !holiday.urgent_immediate),
      developer_only: true, client_message: false,
      delivery: 'developer_email_and_in_app'
    };
  }

  /* --- Gerbang validasi dokumen fase 2 (r170, rencana 5 + 6.6) ---
     Blokir keras hanya yang pasti salah: nama klien kosong, total tidak
     cocok rincian, kwitansi invoice belum lunas, FINAL tanpa tanda
     tangan, ringkasan satu halaman tanpa tautan live/akhir garansi.
     Sisanya peringatan kuning yang boleh dilewati dengan alasan
     tercatat. Pratinjau menonjolkan field berisiko/berubah: nama
     klien, nominal, tanggal, status tanda tangan, stempel, tautan
     live + garansi. Snapshot disimpan di metadata saat terbit supaya
     revisi berikutnya bisa menunjukkan persis apa yang berubah. */
  const DOC_STANDARD_VERSION = 3;
  // Versi templat dokumen (fase 4, rencana 6.8): dicatat di footer PDF
  // dan metadata generated_documents. Mengubah templat tidak mengubah
  // dokumen yang sudah terbit; perbaikan berlaku penerbitan berikutnya.
  const DOC_TEMPLATE_VERSION = 'v5-2026-12-20';
  function evaluateDocumentGate(input) {
    const inp = input || {};
    const kind = String(inp.kind || '').toLowerCase();
    const proj = inp.project || {};
    const cfg = proj.project_config || {};
    const inv = inp.invoice || null;
    const doc = inp.doc || null;
    const meta = inp.meta || null;
    const states = inp.latestStates || proj.latest_states || {};
    const errors = [];
    const warnings = [];
    const err = (code, id, en) => errors.push({ code, text_id: id, text_en: en });
    const warnG = (code, id, en) => warnings.push({ code, text_id: id, text_en: en });
    const clientName = String(inp.clientName !== undefined ? inp.clientName : (proj.client_name || '')).trim();
    if (!clientName) err('client_empty', 'Nama klien kosong — dokumen tidak boleh terbit.', 'Client name is empty — the document must not be issued.');

    const items = inv && Array.isArray(inv.items) ? inv.items : [];
    const itemSubtotal = items.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unit_price) || 0), 0);
    const subtotal = Number(inv && inv.subtotal) || itemSubtotal;
    const discount = Number(inv && inv.discount) || 0;
    const tax = Math.max(0, subtotal - discount) * (Number(inv && inv.tax_pct) || 0) / 100;
    const computedTotal = Math.max(0, subtotal - discount + tax);
    const statedTotal = Number(inv && inv.grand_total) || 0;
    const total = statedTotal || computedTotal;
    if ((kind === 'invoice' || kind === 'kwitansi')) {
      if (!inv) err('invoice_missing', 'Invoice belum dipilih.', 'No invoice selected.');
      else {
        if (!String(inv.invoice_no || '').trim()) err('invoice_no_empty', 'Nomor invoice kosong.', 'Invoice number is empty.');
        if (!(total > 0)) err('amount_empty', 'Nominal harus lebih dari Rp0.', 'Amount must be more than Rp0.');
        if (items.length && statedTotal && Math.abs(computedTotal - statedTotal) > 1) {
          err('total_mismatch',
            'Total tidak cocok dengan rincian: rincian ' + formatIdr(computedTotal) + ', total tercatat ' + formatIdr(statedTotal) + '. Perbaiki invoice dulu.',
            'Total does not match the line items: items ' + formatIdr(computedTotal) + ', recorded total ' + formatIdr(statedTotal) + '. Fix the invoice first.');
        }
        if (kind === 'kwitansi' && String(inv.status || '').toUpperCase() !== 'PAID') {
          err('kwitansi_unpaid', 'Kwitansi hanya untuk invoice yang sudah lunas (PAID).', 'A receipt can only be issued for a paid invoice.');
        }
        if (kind === 'invoice' && !inv.due_date) warnG('due_empty', 'Tanggal jatuh tempo invoice belum diisi.', 'Invoice due date is empty.');
        if (kind === 'kwitansi' && !inv.paid_at) warnG('paid_date_empty', 'Tanggal lunas belum tercatat.', 'Paid date is not recorded.');
      }
    }

    const pageForKind = { proposal: 'proposal', sla: 'proposal', bast: 'bast', uat: 'uat' }[kind] || '';
    const st = pageForKind ? (states[pageForKind] || {}) : {};
    const payload = st.payload || {};
    const signer = String(payload.signatureTypedName || st.signature_name || payload.picName ||
      payload.receiverName || payload.testerName || '').trim();
    const reviewApproved = pageForKind &&
      String(((proj.review_status || {})[pageForKind] || {}).status || '').toUpperCase() === 'APPROVED';
    const signed = Boolean(signer || payload.signatureStoredInDrive || payload.signatureDataUrl ||
      payload.agreed || reviewApproved || inp.signed === true);
    const wantsFinal = inp.requireFinal === true ||
      (doc && String(doc.statusLabel || '').toUpperCase() === 'FINAL');
    if (pageForKind && wantsFinal && !signed) {
      err('final_unsigned', 'Dokumen FINAL tidak boleh terbit tanpa tanda tangan/persetujuan klien tercatat.',
        'A FINAL document must not be issued without a recorded client signature/approval.');
    } else if (pageForKind && !signed) {
      warnG('unsigned', 'Tanda tangan klien belum tercatat; dokumen terbit sebagai DRAF yang jujur.',
        'Client signature is not recorded yet; the document issues as an honest DRAFT.');
    }

    const liveUrl = String(inp.liveUrl !== undefined ? inp.liveUrl
      : (((proj.milestones || {}).urls || {}).live || cfg.live_url || '')).trim();
    const warrantyEnd = String(inp.warrantyEnd !== undefined ? inp.warrantyEnd
      : (cfg.warranty_end_date || '')).trim();
    const warrantyNa = !warrantyEnd && Boolean(inp.warrantyNa !== undefined
      ? inp.warrantyNa
      : normalizeRenewalNa(cfg.renewal_na, cfg).warranty);
    if (kind === 'onesheet') {
      if (!liveUrl) err('live_empty', 'Tautan live kosong — ringkasan satu halaman tidak boleh terbit.', 'Live link is empty — the one-page summary must not be issued.');
      if (!warrantyEnd && !warrantyNa) err('warranty_empty', 'Tanggal akhir garansi kosong — ringkasan satu halaman tidak boleh terbit.', 'Warranty end date is empty — the one-page summary must not be issued.');
    }

    // Fase 4 (rencana 6.5/6.6): syarat FINAL BAST/UAT + urutan tanggal.
    const cfgGate = cfg || {};
    const chkGate = cfgGate.checklists || {};
    const bastPayload = ((states.bast || {}).payload) || {};
    const uatPayload = ((states.uat || {}).payload) || {};
    const bastItems = Array.isArray(chkGate.bast) ? chkGate.bast : [];
    const bastChecks = Array.isArray(bastPayload.checks) ? bastPayload.checks : [];
    const bastChecklistOk = bastItems.length > 0 && bastChecks.length >= bastItems.length &&
      bastChecks.slice(0, bastItems.length).every(Boolean);
    const bastReceiverOk = Boolean(String(bastPayload.receiverName || '').trim() &&
      String(bastPayload.receiverRole || '').trim());
    const uatCasesCfg = Array.isArray(chkGate.uat_cases) ? chkGate.uat_cases : [];
    const uatCases = Array.isArray(uatPayload.cases) ? uatPayload.cases : [];
    const uatAllPass = uatCasesCfg.length > 0 && uatCases.length >= uatCasesCfg.length &&
      uatCases.slice(0, uatCasesCfg.length).every(x => String((x && x.status) || '').toUpperCase() === 'PASS');
    if (kind === 'bast' && wantsFinal && (!bastReceiverOk || !bastChecklistOk)) {
      err('bast_final_incomplete',
        'BAST FINAL ditolak: nama/jabatan penerima dan daftar periksa serah terima harus lengkap dulu. Tanpa itu dokumen hanya bisa jadi DRAF yang jujur.',
        'FINAL BAST rejected: receiver name/role and the handover checklist must be complete first. Without them the document can only be an honest DRAFT.');
    }
    if (kind === 'uat' && wantsFinal && !uatAllPass) {
      err('uat_not_all_pass',
        'UAT FINAL ditolak: belum semua kasus uji PASS. Dokumen hanya bisa jadi DRAF yang menyatakan belum diterima dan perlu perbaikan serta uji ulang.',
        'FINAL UAT rejected: not all test cases PASS yet. The document can only be a DRAFT stating it is not yet accepted and needs fixes and retesting.');
    }
    if (inv) {
      const dIssue = String(inv.issue_date || '').slice(0, 10);
      const dDue = String(inv.due_date || '').slice(0, 10);
      const dPaid = String(inv.paid_at || '').slice(0, 10);
      if (dIssue && dDue && dDue < dIssue) warnG('due_before_issue',
        'Jatuh tempo lebih awal dari tanggal terbit invoice — periksa tanggalnya.',
        'Due date is earlier than the invoice issue date — check the dates.');
      if (dIssue && dPaid && dPaid < dIssue) warnG('paid_before_issue',
        'Tanggal lunas lebih awal dari tanggal terbit invoice — periksa tanggalnya.',
        'Paid date is earlier than the invoice issue date — check the dates.');
    }
    // Checklist legal per jenis (rencana 6.5) untuk pratinjau: yang
    // kurang jadi peringatan kuning kecuali sudah blokir keras di atas.
    const comGate = proj.commercial || {};
    const deliverablesGate = Array.isArray(cfgGate.deliverables) ? cfgGate.deliverables : [];
    const bankGate = Object.assign({}, proj.developer_bank || proj.bank || {}, (inv && inv.payment_info) || {});
    const bankOk = Boolean(String(bankGate.bank || '').trim() &&
      String(bankGate.account_no || '').trim() && String(bankGate.holder_name || '').trim());
    const checklist = [];
    const chk = (code, ok, id, en2) => checklist.push({ code, ok: Boolean(ok), label_id: id, label_en: en2 });
    chk('client_name', clientName, 'Nama klien terisi', 'Client name filled');
    if (kind === 'proposal') {
      chk('package_value', parseIdrNumber(comGate.package_price) > 0, 'Nilai paket terisi', 'Package value filled');
      chk('payment_schedule', String(comGate.dp_percent || '').trim(), 'Tahap pembayaran terisi', 'Payment schedule filled');
      chk('timeline', String(comGate.timeline_note || '').trim(), 'Estimasi pengerjaan terisi', 'Timeline filled');
      chk('scope', (cfgGate.in_scope || []).length, 'Ruang lingkup terisi', 'Scope filled');
      chk('deliverables', deliverablesGate.length, 'Hasil pekerjaan terisi', 'Deliverables filled');
      chk('out_scope', (cfgGate.out_scope || []).length, 'Di luar ruang lingkup terisi', 'Out of scope filled');
    } else if (kind === 'invoice' || kind === 'kwitansi') {
      chk('invoice_no', inv && String(inv.invoice_no || '').trim(), 'Nomor invoice terisi', 'Invoice number filled');
      chk('items', items.length, 'Rincian item terisi', 'Line items filled');
      chk('total_matches', !(items.length && statedTotal && Math.abs(computedTotal - statedTotal) > 1),
        'Total cocok dengan rincian', 'Total matches line items');
      if (kind === 'invoice') {
        chk('due_date', inv && inv.due_date, 'Jatuh tempo terisi', 'Due date filled');
        chk('bank', bankOk, 'Data rekening + nama pemilik lengkap', 'Bank account + holder complete');
      } else {
        chk('paid', inv && String(inv.status || '').toUpperCase() === 'PAID', 'Invoice berstatus PAID', 'Invoice is PAID');
        chk('paid_date', inv && inv.paid_at, 'Tanggal lunas tercatat', 'Paid date recorded');
      }
    } else if (kind === 'sla') {
      chk('contact', String(comGate.developer_contact || proj.agency_whatsapp || '').trim(),
        'Kontak studio/eskalasi terisi', 'Studio/escalation contact filled');
      chk('deliverables', deliverablesGate.length, 'Hasil pekerjaan terisi', 'Deliverables filled');
    } else if (kind === 'bast') {
      chk('receiver', bastReceiverOk, 'Nama + jabatan penerima terisi', 'Receiver name + role filled');
      chk('handover_checklist', bastChecklistOk, 'Daftar periksa serah terima lengkap', 'Handover checklist complete');
      chk('signed', signed, 'Tanda tangan penerima tercatat', 'Receiver signature recorded');
    } else if (kind === 'uat') {
      chk('tester', String(uatPayload.testerName || '').trim(), 'Nama penguji terisi', 'Tester name filled');
      chk('cases_pass', uatAllPass, 'Semua kasus uji PASS', 'All test cases PASS');
      chk('signed', signed, 'Tanda tangan penguji tercatat', 'Tester signature recorded');
    } else if (kind === 'onesheet') {
      chk('live_url', liveUrl, 'Tautan live terisi', 'Live link filled');
      chk('warranty', warrantyEnd || warrantyNa, 'Akhir garansi tercatat / tidak berlaku', 'Warranty end recorded / not applicable');
    } else if (kind === 'summary') {
      chk('milestones', ((proj.milestones || {}).phases || []).length, 'Tahapan proyek terisi', 'Project stages filled');
    }
    checklist.forEach(c => {
      if (!c.ok && !errors.some(e => e.code === c.code)) {
        warnG('checklist_' + c.code, 'Checklist dokumen belum lengkap: ' + c.label_id + '.',
          'Document checklist incomplete: ' + c.label_en + '.');
      }
    });

    (doc && Array.isArray(doc.warnings) ? doc.warnings : []).forEach(w =>
      warnG('field_empty', 'Field kosong tercetak "-": ' + w, 'Empty field prints as "-": ' + w));

    const snapshot = {
      client_name: clientName,
      total: (kind === 'invoice' || kind === 'kwitansi') ? Math.round(total) : 0,
      issue_date: String((inv && inv.issue_date) || ''),
      due_date: String((inv && inv.due_date) || ''),
      paid_at: String((inv && inv.paid_at) || ''),
      signed: signed,
      has_stamp: true,
      status_label: doc ? String(doc.statusLabel || '') : '',
      live_url: kind === 'onesheet' ? liveUrl : '',
      warranty_end_date: kind === 'onesheet' ? warrantyEnd : '',
      warranty_na: kind === 'onesheet' ? warrantyNa : false,
      template_version: DOC_TEMPLATE_VERSION,
      standard_version: DOC_STANDARD_VERSION
    };
    const prev = meta && meta.snapshot && typeof meta.snapshot === 'object' ? meta.snapshot : null;
    const changed = (key) => !meta ? 'new' : (!prev ? 'risk' : (String(prev[key]) !== String(snapshot[key]) ? 'changed' : 'same'));
    const highlights = [];
    const hl = (key, labelId, labelEn, value, state) =>
      highlights.push({ key, label_id: labelId, label_en: labelEn, value: String(value || '-'), state: state || changed(key) });
    hl('client_name', 'Nama klien', 'Client name', clientName || '(kosong)', clientName ? changed('client_name') : 'error');
    if (kind === 'invoice' || kind === 'kwitansi') {
      hl('total', 'Nominal total', 'Total amount', formatIdr(total) +
        (items.length && statedTotal && Math.abs(computedTotal - statedTotal) > 1 ? ' ≠ rincian ' + formatIdr(computedTotal) : ''),
        errors.some(e => e.code === 'total_mismatch') ? 'error' : changed('total'));
      hl('issue_date', 'Tanggal terbit', 'Issue date', (inv && inv.issue_date) || '-');
      if (kind === 'invoice') hl('due_date', 'Jatuh tempo', 'Due date', (inv && inv.due_date) || '-', inv && inv.due_date ? changed('due_date') : 'warn');
      if (kind === 'kwitansi') hl('paid_at', 'Tanggal lunas', 'Paid date', (inv && inv.paid_at) || '-', inv && inv.paid_at ? changed('paid_at') : 'warn');
    }
    if (kind === 'onesheet') {
      hl('live_url', 'Tautan live', 'Live link', liveUrl || '(kosong)', liveUrl ? changed('live_url') : 'error');
      hl('warranty_end_date', 'Garansi sampai', 'Warranty until',
        warrantyEnd || (warrantyNa ? 'Tidak berlaku' : '(kosong)'),
        (warrantyEnd || warrantyNa) ? changed('warranty_end_date') : 'error');
    }
    if (pageForKind) {
      hl('signed', 'Tanda tangan klien', 'Client signature',
        signed ? ('Sudah ditandatangani' + (signer ? ' · ' + signer : '')) : 'Belum ditandatangani',
        signed ? changed('signed') : (wantsFinal ? 'error' : 'warn'));
    }
    hl('has_stamp', 'Stempel + tanda tangan penanggung jawab', 'Responsible-party stamp + signature',
      'Ada di dokumen ini' + (meta && (meta.has_stamp === false || (prev && prev.has_stamp === false)) ? ' (versi lama tidak ada)' : ''),
      meta && (meta.has_stamp === false || (prev && prev.has_stamp === false)) ? 'changed' : changed('has_stamp'));
    hl('status_label', 'Status dokumen', 'Document status', snapshot.status_label || '-', changed('status_label'));

    return { errors, warnings, highlights, snapshot, checklist, can_issue: errors.length === 0,
      standard_version: DOC_STANDARD_VERSION, template_version: DOC_TEMPLATE_VERSION };
  }

  // WA serah terima: personal, singkat, satu folder + satu portal.
  function buildHandoverWaMessage(vars, en) {
    const v = vars || {};
    const clean = (x) => String(x || '').replace(/\s+/g, ' ').trim();
    const nama = clean(v.nama) || (en ? 'Mr/Mrs' : 'Bapak/Ibu');
    const proyek = clean(v.proyek);
    const folder = clean(v.folder);
    const portal = clean(v.portal);
    const berlaku = clean(v.berlaku);
    const first = en
      ? 'Hi ' + nama + ', all final documents for ' + (proyek || 'your project') + ' are ready in one folder.'
      : 'Halo ' + nama + ', semua dokumen final ' + (proyek || 'proyek Anda') + ' sudah siap dalam satu folder.';
    const closing = [berlaku,
      en ? 'Please confirm receipt in the portal. Just message me here if you have any questions.'
         : 'Mohon konfirmasi penerimaannya di portal ya. Kalau ada yang mau ditanyakan, chat aja ya.']
      .filter(Boolean).join(' ');
    return [first,
      folder ? (en ? 'Final documents folder: ' : 'Folder dokumen final: ') + folder : '',
      portal ? (en ? 'Project portal: ' : 'Portal proyek: ') + portal : '',
      closing].filter(Boolean).join('\n\n');
  }

  function fillWaTemplate(text, vars) {
    const v = vars || {};
    const lines = String(text || '').split(/\r?\n/).map(line => {
      let drop = false;
      const filled = line.replace(/\{([a-z_]+)\}/gi, (m, name) => {
        const key = String(name).toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(v, key)) return m;
        const val = String(v[key] === undefined || v[key] === null ? '' : v[key]).trim();
        // Baris info dibuang utuh bila nilainya kosong, supaya tidak
        // ada label/kalimat menggantung seperti "Totalnya ."
        if (!val && /^\s*(?:•\s*)?\*?[^:{}]{1,60}:\*?\s*\{[a-z_]+\}\s*$/i.test(line)) drop = true;
        if (!val && /^\s*\{[a-z_]+\}\s*$/i.test(line)) drop = true;
        if (!val && /^\s*(totalnya|the total is|the total was|pelunasannya|the final payment is)\s+\{[a-z_]+\}\.?\s*$/i.test(line)) drop = true;
        if (!val && /^\s*(pdf|portal|link)\b[^:{}]*:\s*$/i.test(line)) drop = true;
        return val;
      });
      return drop ? null : filled;
    }).filter(line => line !== null);
    const filled = lines.join('\n');
    // Template dokumen memakai layout empat paragraf r161; template
    // WA lain tetap format personal per info seperti sebelumnya.
    return /\{(?:dokumen|drive)\}/i.test(String(text || ''))
      ? formatDocumentWaMessage(filled)
      : formatWaMessage(filled);
  }

  function buildWaHref(rawNumber, message) {
    const digits = normalizeWaDigits(rawNumber);
    if (digits.length < 9 || digits.length > 15) return '';
    return sanitizeHttpUrl(
      'https://wa.me/' + digits + '?text=' + encodeURIComponent(String(message || '')), false);
  }

  function tr(key, fallback) {
    if (global.AgencyHubI18n && typeof global.AgencyHubI18n.t === 'function') {
      return global.AgencyHubI18n.t(key, fallback);
    }
    return fallback !== undefined ? fallback : key;
  }

  function translateStatusLabel(status) {
    const key = String(status || '').trim().toUpperCase();
    if (!key) return '-';
    const dictKey = 'status.' + key;
    const translated = tr(dictKey, '');
    if (translated && translated !== dictKey) return translated;
    return String(status || '-');
  }

  function translateAssetCategory(category) {
    const key = String(category || '').trim().toLowerCase() || 'general';
    const dictKey = 'cat.' + key;
    const translated = tr(dictKey, '');
    if (translated && translated !== dictKey) return translated;
    return tr('cat.general', 'Berkas Umum');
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
    if (!file) return { ok: false, error: tr('upload.err_empty', 'Pilih berkas untuk diunggah terlebih dahulu.') };
    const name = String(file.name || '').toLowerCase();
    const blockedExts = ['.exe', '.bat', '.cmd', '.sh', '.ps1', '.vbs', '.js', '.mjs', '.html', '.htm', '.svg', '.php'];
    if (blockedExts.some(ext => name.endsWith(ext))) {
      return { ok: false, error: tr('upload.err_type', 'Jenis berkas tersebut tidak diizinkan demi keamanan.') };
    }
    let mime = String(file.type || '').toLowerCase();
    if (!mime || mime === 'application/octet-stream') {
      if (name.endsWith('.png')) mime = 'image/png';
      else if (name.endsWith('.jpg') || name.endsWith('.jpeg')) mime = 'image/jpeg';
      else if (name.endsWith('.webp')) mime = 'image/webp';
      else if (name.endsWith('.gif')) mime = 'image/gif';
      else if (name.endsWith('.pdf')) mime = 'application/pdf';
      else if (name.endsWith('.mp4') || name.endsWith('.m4v')) mime = 'video/mp4';
      else if (name.endsWith('.webm')) mime = 'video/webm';
      else if (name.endsWith('.mov')) mime = 'video/quicktime';
      else if (name.endsWith('.avi')) mime = 'video/x-msvideo';
      else if (name.endsWith('.mkv')) mime = 'video/x-matroska';
      else if (name.endsWith('.mp3')) mime = 'audio/mpeg';
      else if (name.endsWith('.wav')) mime = 'audio/wav';
      else if (name.endsWith('.ogg')) mime = 'audio/ogg';
      else if (name.endsWith('.m4a')) mime = 'audio/mp4';
      else if (name.endsWith('.aac')) mime = 'audio/aac';
      else if (name.endsWith('.flac')) mime = 'audio/flac';
      else if (name.endsWith('.doc')) mime = 'application/msword';
      else if (name.endsWith('.docx')) mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      else if (name.endsWith('.xls')) mime = 'application/vnd.ms-excel';
      else if (name.endsWith('.xlsx')) mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      else if (name.endsWith('.zip')) mime = 'application/zip';
      else if (name.endsWith('.csv')) mime = 'text/csv';
      else if (name.endsWith('.txt')) mime = 'text/plain';
      else mime = 'application/octet-stream';
    }
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (mime === 'image/svg+xml' || mime === 'text/html' || mime.includes('javascript')) {
      return { ok: false, error: tr('upload.err_type', 'Jenis berkas tersebut tidak diizinkan demi keamanan.') };
    }
    const limitMb = Math.max(1, Math.min(100, Number(maxMb || 100) || 100));
    const maxBytes = limitMb * 1024 * 1024;
    const isCompressibleImage = (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp');
    if (!isCompressibleImage && file.size > maxBytes) {
      return { ok: false, error: tr('upload.err_size', 'Ukuran berkas melebihi batas ') + limitMb + ' MB.' };
    }
    if (isCompressibleImage && file.size > Math.max(maxBytes * 2, 100 * 1024 * 1024)) {
      return { ok: false, error: tr('upload.err_size', 'Ukuran berkas melebihi batas ') + limitMb + ' MB.' };
    }
    return { ok: true, mimeType: mime, limitMb };
  }

  function formatIdr(num, opts) {
    if (global.AgencyHubCurrency && typeof global.AgencyHubCurrency.formatAmount === 'function') {
      return global.AgencyHubCurrency.formatAmount(num, opts);
    }
    const n = Math.round(Number(num) || 0);
    const absStr = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '-Rp ' : 'Rp ') + absStr;
  }

  function parseIdrNumber(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val) : 0;
    let s = String(val || '').trim();
    if (!s) return 0;
    s = s.replace(/,[0-9]{1,2}$/, '');
    if (/,/.test(s)) s = s.replace(/\.[0-9]{1,2}$/, '');
    const digits = s.replace(/[^0-9]/g, '');
    return digits ? Number(digits) : 0;
  }

  function formatPriceDisplay(val, opts) {
    const s = String(val || '').trim();
    const isEnLang = global.AgencyHubI18n && typeof global.AgencyHubI18n.getLang === 'function' && global.AgencyHubI18n.getLang() === 'en';
    if (!s) return isEnLang ? 'Per SOW Quotation' : 'Sesuai Penawaran SOW';
    if (/^(?:(?:rp|idr)\.?\s*)?[0-9][0-9.,\s]*$/i.test(s)) {
      const n = parseIdrNumber(s);
      return n >= 0 ? formatIdr(n, opts) : s;
    }
    return s;
  }

  function addDaysIso(dateStr, days) {
    const base = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
    if (isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
    base.setDate(base.getDate() + (Number(days) || 0));
    return base.toISOString().slice(0, 10);
  }

  function showToast(msg, opts) {
    const el = document.getElementById('toast');
    if (!el) return;
    const o = opts || {};
    el.textContent = '';
    const span = document.createElement('span');
    span.textContent = String(msg || '');
    el.appendChild(span);
    if (o.actionLabel && typeof o.onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action-btn';
      btn.textContent = String(o.actionLabel);
      btn.addEventListener('click', () => {
        el.classList.remove('show');
        clearTimeout(el._t);
        o.onAction();
      });
      el.appendChild(btn);
    }
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), Number(o.durationMs) > 0 ? Number(o.durationMs) : 4000);
  }

  // Label daftar hasil pekerjaan bersama menyesuaikan family layanan:
  // itemnya hasil yang sudah disepakati tetapi belum tertulis di form.
  function familyDeliverableLabel(family, en) {
    const map = {
      acara: ['Hasil Acara & Materi', 'Event & Material Deliverables'],
      keamanan: ['Hasil Audit & Keamanan', 'Security Audit Deliverables'],
      ai_data: ['Hasil AI & Data', 'AI & Data Deliverables'],
      web: ['Hasil Pekerjaan', 'Deliverables'],
      visibilitas: ['Hasil Audit Visibilitas', 'Visibility Audit Deliverables'],
      retainer: ['Hasil Pendampingan Periode Ini', 'This Period\'s Support Deliverables'],
      konten: ['Hasil Konten', 'Content Deliverables'],
      generic: ['Hasil Pekerjaan', 'Deliverables']
    };
    const pair = map[String(family || '').trim()] || map.generic;
    return en ? pair[1] : pair[0];
  }

  function familyDeliverablePlaceholder(family, en) {
    const map = {
      acara: ['Contoh: Materi presentasi final untuk peserta', 'Example: Final presentation deck for attendees'],
      keamanan: ['Contoh: Laporan temuan dan rekomendasi perbaikan', 'Example: Findings and remediation report'],
      ai_data: ['Contoh: Dataset hasil anotasi siap pakai', 'Example: Ready-to-use annotated dataset'],
      web: ['Contoh: Halaman katalog produk', 'Example: Product catalog page'],
      visibilitas: ['Contoh: Laporan audit SEO dan rekomendasi prioritas', 'Example: SEO audit report with priority fixes'],
      retainer: ['Contoh: Laporan pemeliharaan bulan ini', 'Example: This month\'s maintenance report'],
      konten: ['Contoh: Video explainer versi final', 'Example: Final explainer video'],
      generic: ['Contoh: Hasil akhir yang sudah disepakati', 'Example: Agreed final deliverable']
    };
    const pair = map[String(family || '').trim()] || map.generic;
    return en ? pair[1] : pair[0];
  }

  async function withButtonLock(btn, busyText, fn) {
    if (!btn) return fn();
    if (btn.classList && btn.classList.contains('btn-icon-only')) {
      const prevAria = btn.getAttribute('aria-label');
      const prevTitle = btn.getAttribute('title');
      btn.disabled = true;
      btn.classList.add('is-busy');
      if (busyText) {
        btn.setAttribute('aria-label', busyText);
        btn.setAttribute('title', busyText);
      }
      try {
        return await fn();
      } finally {
        btn.disabled = false;
        btn.classList.remove('is-busy');
        if (prevAria !== null) btn.setAttribute('aria-label', prevAria);
        else btn.removeAttribute('aria-label');
        if (prevTitle !== null) btn.setAttribute('title', prevTitle);
        else btn.removeAttribute('title');
      }
    }
    const prevNodes = Array.from(btn.childNodes);
    btn.disabled = true;
    btn.textContent = busyText;
    try {
      return await fn();
    } finally {
      btn.disabled = false;
      btn.replaceChildren(...prevNodes);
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
      const isImage = check.mimeType === 'image/png' || check.mimeType === 'image/jpeg' || check.mimeType === 'image/webp';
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

  const SYNC_KEY_LEGACY_MAP = {
    'Memuat...': 'sync.loading',
    'Menyimpan...': 'sync.saving',
    'Terhubung': 'sync.connected',
    'Tersimpan': 'sync.saved',
    'Mode Simulasi Lokal': 'sync.local',
    'Mode Pratinjau Lokal': 'sync.local',
    'Pratinjau Pengembang': 'sync.preview',
    'Terkunci PIN': 'sync.locked',
    'Tertutup': 'sync.closed',
    'Tautan Kedaluwarsa': 'sync.expired',
    'Koneksi Gagal': 'sync.error',
    'Koneksi Bermasalah': 'sync.error',
    'Gagal Menyimpan': 'sync.error'
  };

  let lastSyncState = { keyOrText: 'sync.loading', cls: 'sync-local' };

  function buildSyncIconSvg(cls) {
    if (cls === 'sync-live') {
      return '<svg class="sync-icon-svg" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
        '<circle cx="8" cy="8" r="6.25" stroke="currentColor" stroke-width="1.5"/>' +
        '<path d="M5.2 8.2L7.1 10.1L10.9 6.1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
    }
    if (cls === 'sync-saving') {
      return '<svg class="sync-icon-svg sync-spin" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
        '<path d="M8 2.25A5.75 5.75 0 1 1 2.55 9.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '</svg>';
    }
    if (cls === 'sync-err' || cls === 'sync-warn') {
      return '<svg class="sync-icon-svg" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
        '<path d="M8 2.2L14 13H2L8 2.2Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
        '<line x1="8" y1="6.2" x2="8" y2="9.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
        '<circle cx="8" cy="11.3" r="0.8" fill="currentColor"/>' +
      '</svg>';
    }
    return '<svg class="sync-icon-svg" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
      '<rect x="2.2" y="3" width="11.6" height="8" rx="1.5" stroke="currentColor" stroke-width="1.5"/>' +
      '<line x1="5" y1="13" x2="11" y2="13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';
  }

  function setSyncBadge(textOrKey, cls) {
    lastSyncState = { keyOrText: textOrKey || 'sync.connected', cls: cls || 'sync-local' };
    const mappedKey = SYNC_KEY_LEGACY_MAP[textOrKey] || textOrKey;
    const label = (mappedKey && String(mappedKey).startsWith('sync.'))
      ? tr(mappedKey, textOrKey)
      : String(textOrKey || '');
    const badges = [
      document.getElementById('dev-sync-badge')
    ];
    const iconHtml = buildSyncIconSvg(cls);
    badges.forEach(b => {
      if (!b) return;
      b.className = 'sync-badge sync-icon-badge ' + (cls || 'sync-local');
      b.setAttribute('title', label);
      b.setAttribute('aria-label', label);
      b.innerHTML = iconHtml + '<span class="sr-only">' + escapeHtml(label) + '</span>';
    });
  }

  function refreshSyncBadgeLang() {
    setSyncBadge(lastSyncState.keyOrText, lastSyncState.cls);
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

  const greetingNames = { intake: '', client: '', dev: '' };
  let greetingTimer = null;

  function renderOneGreetingBar(elId, name, subKey, subFallback) {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(elId);
    if (!el) return;
    const lang = (global.AgencyHubI18n && typeof global.AgencyHubI18n.getLang === 'function') ? global.AgencyHubI18n.getLang() : 'id';
    let info;
    if (global.AgencyHubCurrency && typeof global.AgencyHubCurrency.getGreetingInfo === 'function') {
      info = global.AgencyHubCurrency.getGreetingInfo(lang);
    } else {
      const d = new Date();
      const h = d.getHours();
      const sal = lang === 'en'
        ? (h >= 4 && h < 12 ? 'Good Morning' : (h >= 12 && h < 17 ? 'Good Afternoon' : 'Good Evening'))
        : (h >= 4 && h < 11 ? 'Selamat Pagi' : (h >= 11 && h < 15 ? 'Selamat Siang' : (h >= 15 && h < 18 ? 'Selamat Sore' : 'Selamat Malam')));
      let fallbackClock = String(h).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      try {
        fallbackClock = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      } catch (e) { }
      const fallbackMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      let fallbackDate = d.getDate() + ' ' + fallbackMonths[d.getMonth()] + ' ' + d.getFullYear();
      try {
        fallbackDate = d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
      } catch (e) { }
      info = {
        salutation: sal,
        dateStr: fallbackDate,
        clockStr: fallbackClock,
        locationLabel: (Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local')
      };
    }
    const cleanName = String(name || '').trim();
    const headline = info.salutation + (cleanName ? (', ' + cleanName) : '') + '!';
    const subText = tr(subKey, subFallback);
    el.innerHTML =
      '<div class="greeting-main">' +
        '<strong class="greeting-title">' + escapeHtml(headline) + '</strong>' +
        '<span class="greeting-sub">' + escapeHtml(subText) + '</span>' +
      '</div>' +
      '<div class="greeting-meta tabular-nums">' +
        (info.dateStr ? ('<span>' + escapeHtml(info.dateStr) + '</span><span aria-hidden="true">|</span>') : '') +
        '<span>' + escapeHtml(info.clockStr) + '</span>' +
        '<span aria-hidden="true">|</span>' +
        '<span>' + escapeHtml(info.locationLabel) + '</span>' +
      '</div>';
  }

  function updateLiveGreetings(namesPatch) {
    if (namesPatch && typeof namesPatch === 'object') {
      if (namesPatch.intake !== undefined) greetingNames.intake = String(namesPatch.intake || '');
      if (namesPatch.client !== undefined) greetingNames.client = String(namesPatch.client || '');
      if (namesPatch.dev !== undefined) greetingNames.dev = String(namesPatch.dev || '');
    }
    renderOneGreetingBar('intake-greeting-bar', greetingNames.intake, 'greet.intake_sub', 'Silakan ceritakan kebutuhan proyek Anda pada catatan di bawah ini.');
    renderOneGreetingBar('client-greeting-bar', greetingNames.client, 'greet.client_sub', 'Pantau perkembangan, dokumen persetujuan, dan tagihan proyek Anda di sini.');
    renderOneGreetingBar('dev-greeting-bar', greetingNames.dev || 'Developer', 'greet.dev_sub', 'Kelola antrean permintaan, proyek aktif, dan penagihan hari ini.');
    if (!greetingTimer && typeof setInterval === 'function' && typeof document !== 'undefined') {
      greetingTimer = setInterval(() => updateLiveGreetings(), 60000);
    }
  }

  let activeOgMode = 'client';
  let activeOgClientBrand = '';
  const PREBUILT_CLIENT_OG_SLUGS = { 'nusantara-arch-studio': true };

  function stripOrderPrefix(text) {
    return String(text || '').replace(/^\s*\d+\.\s*/, '').trim();
  }

  function renumberPhaseLabel(rawPhase, seqNum, defaultPrefix) {
    const raw = String(rawPhase || '').trim();
    const num = Number(seqNum);
    if (!raw) return (defaultPrefix || 'Tahap') + ' ' + num;
    const prefixNum = raw.match(/^(Tahap|Fase|Stage|Phase|Langkah|Step)\s+\d+(.*)$/i);
    if (prefixNum) {
      return prefixNum[1] + ' ' + num + (prefixNum[2] || '');
    }
    const prefixWord = raw.match(/^(Tahap|Fase|Stage|Phase|Langkah|Step)\s+(.+)$/i);
    if (prefixWord) {
      const rest = prefixWord[2].trim();
      if (/^(Tambahan|Kustom|Baru|Custom|Extra)$/i.test(rest)) {
        return prefixWord[1] + ' ' + num;
      }
      return prefixWord[1] + ' ' + num + ' - ' + rest;
    }
    const numDot = raw.match(/^\d+\.\s*(.*)$/);
    if (numDot) {
      return numDot[1] ? (num + '. ' + numDot[1]) : String(num);
    }
    if (/^\d+$/.test(raw)) {
      return String(num);
    }
    return num + '. ' + raw;
  }

  function formatSlugToBrand(rawSlug) {
    const clean = String(rawSlug || '').trim();
    if (!clean || /^[a-f0-9]{16,}$/i.test(clean) || /^prj[-_]/i.test(clean)) return '';
    return clean.split(/[-_]+/).filter(Boolean).map(w => {
      const low = w.toLowerCase();
      if (low === 'pt' || low === 'cv' || low === 'ud' || low === 'tbk' || low === 'umkm') return low.toUpperCase();
      return low.charAt(0).toUpperCase() + low.slice(1);
    }).join(' ');
  }

  function slugifyClientOgBrand(name) {
    return String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function setMetaTagContent(attrName, attrVal, content) {
    if (typeof document === 'undefined' || !document.head) return;
    let el = document.head.querySelector('meta[' + attrName + '="' + attrVal + '"]');
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attrName, attrVal);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  }

  function updateModeOgMeta(modeKey, opts) {
    const o = opts || {};
    const normMode = (modeKey === 'dev' || modeKey === 'client') ? modeKey : activeOgMode;
    activeOgMode = normMode;
    if (normMode === 'dev') {
      activeOgClientBrand = '';
    } else if (o.clientBrand !== undefined) {
      activeOgClientBrand = String(o.clientBrand || '').trim();
    }
    const C = global.AgencyHubConfig || {};
    const name = String(o.agencyName || (global.AgencyHubApi && global.AgencyHubApi.HubState && global.AgencyHubApi.HubState.agencyName) || C.DEFAULT_AGENCY_NAME || 'Agency Hub Studio').trim();
    const isEnLang = (global.AgencyHubI18n && typeof global.AgencyHubI18n.getLang === 'function')
      ? global.AgencyHubI18n.getLang() === 'en'
      : false;
    const brand = normMode === 'client' ? activeOgClientBrand : '';
    const brandSlug = slugifyClientOgBrand(brand);
    const clientImg = (brandSlug && PREBUILT_CLIENT_OG_SLUGS[brandSlug])
      ? ('assets/img/og-client-' + brandSlug + '.png')
      : 'assets/img/og-client.png';

    const modeDefs = {
      dev: {
        siteName: name,
        title: isEnLang ? (name + ' | Developer Mode - Studio Admin Workspace') : (name + ' | Mode Pengembang - Workspace Admin Studio'),
        desc: isEnLang
          ? 'Manage project request queues, draft SOW proposals, issue official invoices, and monitor client revisions. Supported by sigitadi.id'
          : 'Kelola antrean permintaan proyek, susun proposal SOW, terbitkan invoice resmi, dan pantau revisi klien. Portal by sigitadi.id',
        img: 'assets/img/og-dev.png',
        route: 'dev/'
      },
      client: brand
        ? {
            siteName: brand + ' | ' + name,
            title: isEnLang ? (brand + ' | Client Project Portal') : (brand + ' | Portal Proyek Klien'),
            desc: isEnLang
              ? ('Track ' + brand + ' milestone progress in real time, review SOW proposals, download invoices, and sign BAST. Supported by sigitadi.id')
              : ('Pantau progres proyek ' + brand + ', tinjau proposal SOW, unduh invoice resmi, dan tandatangani BAST. Portal by sigitadi.id'),
            img: clientImg,
            route: '?' + encodeURIComponent(brandSlug || '')
          }
        : {
            siteName: name,
            title: isEnLang ? (name + ' | Client Project & Request Portal') : (name + ' | Portal Proyek & Permintaan Klien'),
            desc: isEnLang
              ? 'Submit project briefs or track milestone progress, review SOW proposals, download invoices, and sign BAST. Supported by sigitadi.id'
              : 'Kirim permintaan proyek atau pantau progres milestone, tinjau proposal SOW, unduh invoice resmi, dan tandatangani BAST. Portal by sigitadi.id',
            img: 'assets/img/og-client.png',
            route: ''
          }
    };
    const meta = modeDefs[normMode] || modeDefs.client;
    if (typeof document === 'undefined') return meta;
    document.title = meta.title;
    let absImg = meta.img;
    let absUrl = meta.route;
    try {
      if (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
        const baseDir = window.location.pathname.endsWith('/')
          ? window.location.pathname
          : window.location.pathname.replace(/[^/]*$/, '');
        const baseHref = window.location.origin + baseDir;
        absImg = new URL(meta.img, baseHref).toString();
        absUrl = new URL(meta.route, baseHref).toString();
      }
    } catch (e) {}
    setMetaTagContent('name', 'description', meta.desc);
    setMetaTagContent('property', 'og:site_name', meta.siteName);
    setMetaTagContent('property', 'og:title', meta.title);
    setMetaTagContent('property', 'og:description', meta.desc);
    setMetaTagContent('property', 'og:image', absImg);
    setMetaTagContent('property', 'og:image:secure_url', absImg);
    setMetaTagContent('property', 'og:url', absUrl);
    setMetaTagContent('name', 'twitter:title', meta.title);
    setMetaTagContent('name', 'twitter:description', meta.desc);
    setMetaTagContent('name', 'twitter:image', absImg);
    return meta;
  }

  function applyStudioBranding(agencyName, agencyTagline) {
    const C = global.AgencyHubConfig || {};
    const hub = global.AgencyHubApi && global.AgencyHubApi.HubState;
    if (hub && agencyName) hub.agencyName = String(agencyName).trim();
    if (hub && agencyTagline) hub.agencyTagline = String(agencyTagline).trim();
    const name = String(agencyName || (hub && hub.agencyName) || C.DEFAULT_AGENCY_NAME || 'Agency Hub Studio').trim();
    const defaultTag = tr('app.tagline', C.DEFAULT_AGENCY_TAGLINE || 'Portal Permintaan & Pengelolaan Proyek Klien');
    const suppliedTag = String(agencyTagline || (hub && hub.agencyTagline) || '').trim();
    const isDefaultTag = !suppliedTag
      || suppliedTag === 'Portal Permintaan & Pengelolaan Proyek Klien'
      || suppliedTag === 'Client Project Request & Management Portal' || suppliedTag === 'Client Request & Project Delivery Portal';
    const tagline = isDefaultTag ? defaultTag : suppliedTag;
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
    ['intake-hdr-tagline', 'hdr-agency-tagline'].forEach(id => {
      const tagEl = document.getElementById(id);
      if (tagEl) {
        tagEl.textContent = tagline;
        tagEl.removeAttribute('aria-busy');
      }
    });
    updateModeOgMeta(activeOgMode, { agencyName: name });
    document.querySelectorAll('.brand-logo').forEach(img => {
      if (img.hasAttribute('data-brand-alt')) img.setAttribute('alt', name);
    });
  }

  function formatPrintTimestamp(isEnLang) {
    try {
      const now = new Date();
      return now.toLocaleString(isEnLang ? 'en-US' : 'id-ID', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return new Date().toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function computeLatestProgressDate(sources) {
    const candidates = [];
    (sources || []).forEach(v => {
      const s = String(v || '').trim();
      if (s && s !== '-') candidates.push(s);
    });
    if (!candidates.length) return '-';
    let best = candidates[0];
    let bestMs = Date.parse(best.replace(' WIB', '')) || 0;
    for (let i = 1; i < candidates.length; i++) {
      const raw = candidates[i];
      const ms = Date.parse(raw.replace(' WIB', '')) || 0;
      if (ms > bestMs || (ms === bestMs && raw > best)) {
        best = raw;
        bestMs = ms;
      }
    }
    return best;
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('beforeprint', () => {
      const modal = document.getElementById('project-summary-modal');
      const hasPrintingCls = Array.from(document.body.classList).some(c => c.startsWith('printing-'));
      if (modal && modal.classList.contains('open') && !hasPrintingCls) {
        document.body.classList.add('printing-summary');
        document.body.dataset.autoSummaryPrint = '1';
      }
    });
    window.addEventListener('afterprint', () => {
      if (document.body.dataset.autoSummaryPrint === '1') {
        delete document.body.dataset.autoSummaryPrint;
        document.body.classList.remove('printing-summary');
      }
    });
  }


  // --- Dokumen klien cetak/PDF (r128): satu builder untuk pratinjau,
  // cetak browser, dan HTML yang dikirim ke backend untuk PDF Drive.
  // Hanya memakai data existing; field kosong jadi peringatan, bukan
  // karangan. Tidak pernah mencetak undefined/null/NaN.
  const PRINT_DOC_KINDS = ['proposal', 'invoice', 'kwitansi', 'sla', 'bast', 'summary', 'onesheet', 'uat'];
  const PRINT_DOC_FOLDER = {
    proposal: '01_Brief_&_Proposal', sla: '01_Brief_&_Proposal',
    invoice: '03_Invoices_&_Payments', kwitansi: '03_Invoices_&_Payments',
    bast: '05_Deliverables_BAST', summary: '05_Deliverables_BAST', onesheet: '05_Deliverables_BAST', uat: '05_Deliverables_BAST'
  };
  const PRINT_DOC_PAGE = {
    proposal: 'proposal', invoice: 'invoice', kwitansi: 'invoice',
    sla: 'bast', bast: 'bast', summary: 'kickoff', onesheet: 'bast', uat: 'uat'
  };
  function docText(v) {
    const s = String(v === undefined || v === null ? '' : v).trim();
    return (!s || s === 'undefined' || s === 'null' || s === 'NaN') ? '' : s;
  }
  function docSlug(v) {
    return docText(v).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'Dokumen';
  }
  function docDate(v, en) {
    const s = docText(v);
    if (!s) return '-';
    const iso = toDateInputIso(s.slice(0, 10));
    if (!iso) return s.slice(0, 40);
    const p = iso.split('-');
    const monthsId = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const monthsEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return Number(p[2]) + ' ' + (en ? monthsEn : monthsId)[Number(p[1]) - 1] + ' ' + p[0];
  }
  function docNum(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  function terbilangId(n) {
    const units = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
    const conv = (x) => {
      x = Math.floor(Math.abs(x));
      if (x < 12) return units[x];
      if (x < 20) return conv(x - 10) + ' belas';
      if (x < 100) return conv(Math.floor(x / 10)) + ' puluh' + (x % 10 ? ' ' + conv(x % 10) : '');
      if (x < 200) return 'seratus' + (x % 100 ? ' ' + conv(x % 100) : '');
      if (x < 1000) return conv(Math.floor(x / 100)) + ' ratus' + (x % 100 ? ' ' + conv(x % 100) : '');
      if (x < 2000) return 'seribu' + (x % 1000 ? ' ' + conv(x % 1000) : '');
      if (x < 1000000) return conv(Math.floor(x / 1000)) + ' ribu' + (x % 1000 ? ' ' + conv(x % 1000) : '');
      if (x < 1000000000) return conv(Math.floor(x / 1000000)) + ' juta' + (x % 1000000 ? ' ' + conv(x % 1000000) : '');
      if (x < 1000000000000) return conv(Math.floor(x / 1000000000)) + ' miliar' + (x % 1000000000 ? ' ' + conv(x % 1000000000) : '');
      return conv(Math.floor(x / 1000000000000)) + ' triliun' + (x % 1000000000000 ? ' ' + conv(x % 1000000000000) : '');
    };
    const v = Math.round(Math.abs(docNum(n)));
    if (!v) return 'nol rupiah';
    const words = conv(v).replace(/\s+/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1) + ' rupiah';
  }
  function amountInWordsEn(n) {
    const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
      'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
      'eighteen', 'nineteen'];
    const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    const under1000 = (x) => {
      const parts = [];
      if (x >= 100) { parts.push(ones[Math.floor(x / 100)] + ' hundred'); x %= 100; }
      if (x >= 20) { parts.push(tens[Math.floor(x / 10)] + (x % 10 ? '-' + ones[x % 10] : '')); }
      else if (x > 0) parts.push(ones[x]);
      return parts.join(' ');
    };
    const scales = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
    const conv = (x) => {
      for (const [v, name] of scales) {
        if (x >= v) return under1000(Math.floor(x / v)) + ' ' + name +
          (x % v ? ' ' + conv(x % v) : '');
      }
      return under1000(x);
    };
    const v = Math.round(Math.abs(docNum(n)));
    if (!v) return 'Zero rupiah';
    const words = conv(v).replace(/\s+/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1) + ' rupiah';
  }
  // Terbilang total akhir dihitung sistem dari angka, tidak pernah
  // diketik manual (fase 4, rencana 6.4), ID dan EN sama-sama kata.
  function terbilangAmount(n, en) { return en ? amountInWordsEn(n) : terbilangId(n); }
  // Nomor dokumen beridentitas pembuat: PREFIX/JENIS/NOMOR/BULAN-ROMAWI/TAHUN.
  // Invoice yang sudah terbit TIDAK diubah nomornya (rujukan pembayaran).
  // Nomor SOW lama (com.sow_number) hanya referensi, bukan nomor dokumen.
  function documentNumberFor(kind, projectId, prefix, dateRaw, invoiceNo) {
    const kindCode = { proposal: 'PROP', sla: 'SLA', bast: 'BAST', kwitansi: 'KWT', uat: 'UAT', summary: 'RKP', onesheet: 'RSH' }[kind] || '';
    if (!kindCode) return '';
    const cleanPrefix = (docText(prefix) || 'SA').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || 'SA';
    const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    const seqOf = (raw) => {
      const groups = String(raw || '').match(/\d+/g) || [];
      let pick = '';
      for (let i = 0; i < groups.length; i++) {
        if (groups[i].length === 6 && groups[i + 1]) { pick = groups[i + 1]; break; }
      }
      if (!pick) pick = groups.length ? groups[groups.length - 1] : '';
      return pick ? String(parseInt(pick, 10)).padStart(3, '0') : '001';
    };
    const d = new Date(dateRaw || Date.now());
    const valid = !isNaN(d.getTime());
    const roman = romanMonths[valid ? d.getMonth() : new Date().getMonth()];
    const year = valid ? d.getFullYear() : new Date().getFullYear();
    const seq = kind === 'kwitansi' ? seqOf(invoiceNo) : seqOf(projectId);
    return cleanPrefix + '/' + kindCode + '/' + seq + '/' + roman + '/' + year;
  }
  // Logo kop ditanam data URI supaya PDF Drive tidak bergantung
  // path relatif (fase 4); sumber assets/img/logo-192.png 112px.
  const PRINT_DOC_LOGO_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHAAAABwCAYAAADG4PRLAABEkElEQVR42o292Zcl13Xe+TtDRNwh58ya58JEDAQJAgQHiaRJWnKTEiW1bGstyd3La7X/DD63/4vu1U/95HZ7SbKtXhbZbdHiCBIEiKlQc1ZVVlZlVY53jOGcfjgnIk7EvVlwYQGovHlv3Igz7LP3t7/9bfE//PN//RQhO9YarLUgBAAIEAjAIoWk/GMBIQQWwFqkFMEv3AeFEEjA+M8odxn3GUAIicUggMKCtFAIi7BgywsJi7XukiL4rLG2vD13v1iM/6W1pvoe6X9vqveVv3ffYAuLsBYh3OvGup8t0v3e5v4ZQWCxCKxxN2SNxVKAle5nazC28Dcpqu8on8YYU94gxhp3b+V9WXf/1j+7NaZ8uuqe3W2b+jPVWJiJtlZ0pRTdcuCrCSznA+lex42kqKbVT1Y5sdL9JARI4QZBivod1lr/OYG1gF8U0t02EomVbuKrBxXu22y5FCwov2CEEBjjFp0S7vpWKDcS5YMKgbQW6wddCOWuZQFZT7ZFusmVshpIrEAKUU2QAKyw1RxJoaqJcQtWUj5huQ/KsRainFThNoMNRk9YhDXVz1YIgjmqFjPBuFfXBaGtMLZa3giwot47QlQrtPy9EM1VEEyzu7gBI9ywlBNvsW6Aq48Iv0fcB2z1QNXadLvUAKKcPFGtSCFEsKuCe2m9ZsuVXy6g1r27RSbAGmclhPAr3fqvs1jrJ9Waeif5rwrvQQjqXROYm/IebDDGwUj4ya5NlEUgvPWx1lb/lt/TfG7h9o0Ndh00pr/xIbzJmv2dqM1dda16kIWQ/gFkbf6McbMtZGV23cKpVxuiXMruf43brGx248VqxbvrifregkkP15H1O0NIFSyu2fGon0VUzy0aNyQa39/aQ4GtonHfwbz7ia0XQXmd8Hq1NXS7WlKuQv8xIWw1AI3Jq2w2Mxdz76NaqdYGu7XcW+UAlauuGhg3wY3dbf0qFbYxNs17ofqemZ0YbvRqUTDzLNa6M9WCO0fnXCNcEFLK1gJp/n3efXhjVC3ucuK9dQ6eg9Y4C575x8+FtNZWZ0m41cMVFz5IOanOMojKkRClnQ4dHisb73GDKardaG29/NzkicrBqTYg4X2FO0ses+tovD/cGUoppJSNhRea+SJwLIRQCCEbE1Vam3DRtE35jHl3TgGmcTYa5wjZ6oBpXaPcVLMLpbo/dxC7UTTBjczbeXhPKnzPPJNUHehStMwdwcqrb8oNZnvAbbU6RXCgCyEQsrXbQrMqaA3mcebe/T2cSCll7dWK1kVnFsnsMTPvOWsDbKszUojWNSsLUEcAzUVoGuPfMC3+2JRuwFVlHtqTEv7cXLl29sLY4LAvzbHbebUD4Z5ESll5pu3d07xeOfCFdzD8wFtTT5Ko3fD252fPpdnvKp9RCdE6x5smOHAejh2j9tcLG96Ht1alQ+ZMjLc6reuL5sKbb6YtsnqjMdUum+f1hDuu/rtFKRW81wROiwjMpWh8aXVIy9CBsjNnVel8lHGnDIZOSAHG1HEj1PGqCM/l9uDXr88sHP899XO3J0YEZysNizL3LBQ+9AiOJeEPBeEnSTRN0Fzz3j5zpawnXFpjsUXeuNVZu09w9s1OsoBjJt22QgDrYyoXgxnjnAdjjZ/8crVLmtGBDWJPQwk6CCldAOrPhdrtrgGH9oCEE9NY2QE4IVrfE17XxcXzTKfbAKGjUodEfjH6cXALd/boobVh5nm0zR0o0KWHGB6kzfhGVB7ivHPPG8jq97U3K7xTIihssPqsDTxOg/CmlBAFIoyZ3NazJjD/M668mDHnYs7ZfPxxUEfdVvgA3lIdBTWCZBte47zrNZwRBLYM3I111sbaIERoRPvHhCfzz9dyIXpnRxzrbba9rhmzQRmnhQ5HHafZakJlIxYqQxJbmCqArQfENOM8KyqTPPswdtbpsvPDhnkDUv1rTAXbmTC2Fe34dnaAw0XU9Gw9OuX/cbEvrUmo/4SO1XGTZwMoEQTaYXXFzJZtrlhzrDcXBuplPAcCYyxSOgjLQyp+MuXMZqsnX1Tf5ybMthyaVthB02MuHaNwN86bxIaZ8xio8eNgy7Db2sq5ELaoTN6znIq5zoylwlAFAqGkR59CmHE2nGhHA03TXFsEXSIRJUQ16/Yff9P1zyYIAeovKk1QPei1p2tM7Vpba1qxVf1QTecptLSyERs2zypbTWb73uf9jBAOMBf1Qqn2kMdSTeAxz5u09g6ZcWY8OFzFcbaFeQbrNRzD46yIsxoWLaUIEAE719ucC+W0dmt9aJvAWwt3lsHaovF6Oy4LgQR3OdFcJELgQld77Ll2nAdd/jvjhJWnnBRgpENjq680AWw//yzlWa/begHUxqXc2bYRK37WmVc6SI2zXngkph2stz801+UucUbmDWAYUgQOiQ2/w5mM8mdjCozxXqoIjj9rakw0gLSE8GeKzxBUcWUAMoQTN29CSw/Rpa5M5UiUGRGkmEGHn7kjZnZjHdKVO88Gu7I++0QjVXcsFj0zuRLtMyc+40UQu9HYSbOojEDKOq3THix8Tq0J3oqZVTTr5pcmNdhlhoYTFJrUKrgwYcZEthATe8zOEXUuzDtDUgjvxJhmbOaD/DYiNQ8pqb5L0AyprMPuy/PdisrFq/OX1vJZf0qnyVqDNGGME8QuIRIy74+bvFmXfPbbQpTdfgY+axtoiRCz8WXjO4Rw5/fMijUtJ0keMwizAXkYHlmfXdNK+QGejS9hvutfQWfV2JRxpvAYbxCcB6mk47Ddud4RIK1lTiA8i/q3z5q24zDPI6uyFxVKY6rV2gDQCXeUCNCd+ZBV9XC2dfoHGZXSooTn7bzjojRpwtbDV8Wl1uUohZANJsDsMTcvdhNVEIFt+Rk0k+YVsG05dqHNC+ytBe3wStkYpDBt0jR39plAdj1xIojRnMfoQpU6EG9cw1TkA4SQKKUoCjM31zbrKPiAuQLb/MQYiCINwGSaebNqGkC4s5SmvrptLQS/iIwp0SHzDKvRdDyKopi5zzLpbYQP7G2IVHmQTQiMp4bM83ZNmCC2Fi1mUvjzXOJ5OUIZJGGbXlLtiZpG2scYg1KqsZPc4Nhqx9XmePZ726Y6DFXqFaqwtvBAcdNcuesHu8DTNubFtqCqe6itxeyRUu0s/wxKKUxhaupJGVIF+Ko9zreoJnS+k9RGYZzDJY5HKWglHEMcMcwytHdUlfOqErxu9ymt5nnZaK0IOTmC5k49DqqqH0p5K2KrBSU9/6RObZmZfKcUAgHPPB+ttf7+vNkPiEo2CEOKoqAoDHEcBd7tXBekcqqbYYSd+/4wbm141v4fjXGgsA28wtnYLwyiZQVqu4vJGa9sXmxmrSVWmiwvWikoDzMFyU5jPZnIVFldJHLGOlQ5QhPCftZHAAJTuJ1YwpEt4L/NrZiLgJQLrNtdxBSWyWRarf4yuC+MmzilFFmaBphKnQ8skZgmJyfwPcTxOG377K5OWCHQYg5aMT/OmR+XhJ9tOzbKJ0oroBbbQHzcIjBIqd0K9/mzPLcVZigI6YazXqPBIqT1YLeo4ipTOKDcOTTF/KA/BAmlm+XS+Esp/f1Zn0FXVVxaOUXVrmkNdAkDlqZagHHZ2/q8DpwW4dEDY81cR9Aei+1atD0mAz8b9LbdcvvMw3yeyZMB9heayBqZD81OMChVSCFmkqtVykq0co/C81w8kI41cyGqGYA4SF2VZ7S1gsFwSFEUDTzWOSrupqfTFIBet9Mm5VSeuJCeW9rwzURlRMOYuh0nhwmAmmvkz0DB/PNmHhb32VS3wHu1lqI0tQHO2SYWtc9FrXUjPKgdLTuTg6tpiaJ6X+m0CFlnAeYhMSH6L1oMGmsNzhkPV5WYk+VvcVaMM99a6QaG0UgC+0G3YUaptYnmxYDlONZOjkAbv62NMVX4EN70fIDWzCRLm06PY2xXj2uoYruQzlfl2KrFKFqZdOlJwnauVRDCmTkqso8/WbwXVBSFy+IL6XaLd6hMYTytwzECwvSPTz+gtEJLRV4YhKTylkVAd2icVTgTKKRAx5o0TRt+hSgpzMLWjPeKoScq1OaZoMgcS6nLrHNt80XjwJ9hGPvz4Xj3tv6skpLSD5ESOp2kDqypHaE40ghb5w+1VigBQipEi1ZYrmBjDUVRkESxi51KTNUaptOMNE25euk8BwdHPHm6R9JJiHTsmdnOa8zyDAlkWUocx0Q6BmEZj8f0Oz2mWUonjoijGBLTcEiMMY6GYqsthJSSbjdhOByTxHEVCxe5JU2z1gIQDYz0OEJZI6PS5rdaixYFCCWemdOqWNfzkP9G/CcIR9yUSVsryPIC5R+iMIbCmAppUdOMLM9rprQQpFmOlCagoJdeWICYYClM7X1mWc5gNGRtaZE//+Mf8I3f/zrvvvcB//jTn/HBR58wtP6MKjk2UiMApSzpNGU8HgOQxBGjyZg0KypKfJ5nGO99t5EmWy7EWDMajpmMJ1gsvV6XXrfLzs5ugxdab3dRlxu0YszQYxUt3yj0DXQDWiI8D0tA3vMZ2lu7dC7C16SYs+Xro8BYQ5YVxHFEMU0bALYx7npWgFKeT+ofQtCEnyrU3idLszxnMpmwtrrMH//BN/nWN38fpRP+09/9P2w/fMxbb73FK6++zO9+9yE3btxhkqYkcYxULnxSUiEigTAKrCHLc0ajMXGcNMxrk6Vec3WUUuhIMxlPiOKoql8wxjgT3HBWbAOUnyF7hRBk48wpr2B8LtVdQzu+iXe5bV3DYIz1VUWmSuOEMFszbC5ZyM2QwjS44wKExFKQZhlxFPldZyq+p/MWqTwtTEAbDBwA63d3mqbkec7ayhLf++43+fa3vsbKyiq/+MVv+N/+9/+Dn/7kJ0Ra8vk33+S7f/Bd3n77LV584Xk+/uQat+9sMhlNiCKF0g51yfOcbpIwzSzdXp8iz8mylE4nnvEGoygiTVMQAqUVk+m0wTITQJbmWDuuktfMoYBYTHUutlkEBtusZLF1bUW1O7/zJ385xNIrv7TwFyk9NAGO/eUHrQaS7UyurO2et73aOI4qd1tJidKKwhiSKGIyTZ1TbKHbjZlmOcLHRlICQmGNpShyptMUJQVXLp7jG19/my+98ToqivnVr97l3/9f/56f/uS/oXt9Xv+zP2Wcwa3/8neY0SHPvfQ5vvLVr3Lx0gWyNOX27U1u3r7N7u4eWkcYkyOVQilNmcwrihwh3JlZ5hyNsURak+UZWnuHxT93HEekk9Q5hco942QyrSiPpsRehadyWjM37js2UVAdSxZr7UjbvN4BjToJH9SWJVrHeZ3zKAbzqXDNmNBYiy2MP+xd8lt4jKkGANwgpllOOh2jlOTE+gqvvfwGb33pC1y9cpnhaMw//vyX/PV/+Ft+/o8/gyTm9e9/j3OvvULHSCaFIPmf/hd2r33CzZ//V65//BHPvfASb7z5BufOn+f8hbM8efKUrYfbPHjwkMlkwnSSEscapRRKKZIk5vDwgCzLSJIO4CYzSRImk0nTXxBlXUcrNUWQmQlYvwLxzEl7Jtnagvgn3/+LoVSqFwZkVgQhjGxyNGdxz9kJnMeuklK6nZamFehcAiCdJGGaZhjjvMhIK8bjKUIJIqXZWF/l+SsX+fwrn+P55y6jdczdzfv8f//wE3789z/m5vUb9DY2eOmb3+DESy9ysPmAx799lyvnzmGtZfPRDp3PfR65cZbBzZvsvv8LJk+32Thzmhdeeonnrl5hPJ4Q6QhjLY8eP2Z//4CjwZAsz5w3bYzfhYIkSdDKmc0SVsR71p0kZjKeYoTDWrXWZGlWcVjqeNbWZXcB5/ZZSExz9wGWkfgn3/+LoZCy1+ZGlmda6bGJgA4Ps5n4eR5qO2naTWKmWeaqcgkLR9wzFYVzcNbXljh96hQvPn+FSxfOs7a6CkJyf2uL3/3uQ375s1/y3nvvcXB0xPrVq1z9vd9j7cJ5Bnc2efrhR8g8x0jBm2++gckL3v/dh5BnZCpCXnwR1s4x3dnm4L2fMN59zNtf+Qp3725y+cplzp47y8rKMmAZDMfs7+9zcHDA4GjEdDJmMBgilaTT67gFF+Q1AeJIO7zUx5ndTofJeEKaZi0LZhrQ2VxwxJtrKpqjCUINN4HacS4D54N6m5eplsozbZ17InBcbIAUaCnRWiOlS84WHmyOdOkwuBuTSjMajjh35hRf/fKXWF9bYWl5iW63i8XBVw8fPubvf/QP/PY37/LxRx+xt/uUpdNnufTVr/HWq69ilWL32qfcfve3aCHp9fsgFbHy6SIJvX6fLDdEtiC98zHprY9QJy7QW1jmteevMBiO2d5+yL17d+n3e6xvnOTkqZOsrq6zsNDj4vnzSCmZpinT6ZTCFNzdvM9wMCCOE6y1ZGWIJAuyLHXnZBxRFAWTyaTKb0ZRhA0H0NSl243dV+P4zZxFAPVZa9ElVujMgK0clvKckoFXFRZg2JAOTjPyd+FCjo4U/X6fp7t7zssqpCN6lYCAgSzNeO7yJc6dO8f2o0d8evMum/c2uXXrNg8277O7u0tuobeyzPm3vsYXX34F2emSPX3M3m/fp9jfRyvFytIKSEme5yghmEymCGCaFoxGI5JuhyKHTn+BrrVMd++ztrpIt7fA9Vu3+MJrv8/ptee5fe8T7m1d497dXwE5i0vLrKys0ev36XW7LCwusbDYw+SGg909Vtc3kNKjOiUALyVJpEniBJOXSWrRqhSuMdKAx9jAZU2jpGA2bygE6KrS05vEElITrYkyQYl0VWErhK8vt1UIaK2lsAAFEZqiyINSKUVeoj1YpA9Cojji/sNH/Nv/9d8yODrCIlBKopVGxQkXX3qFy1/4EifPnGW8fZ/DT94nMZaNlSX0iXVKtlCnEzMcTbizeQ8DPHr0hCzLEFJSZAUXzp+mm8SMx1Os2SBLU67fukF/YYlYd7m19R5Jssprz38Hi2A03Wd37wFPHt1jPL5Hnk+48vzzfP7118nSjP29XZJul263G4QPEi01cRSTZRlRFCEQSCUrBMn6zIs1wpWQS1rl2y5zQTD+80oaXBxo7RxSUIsIewz3sc4G2Bbtwf0/rXJjospWK1NXCIkyr+jTPnmeoeOYpeVlup0uSmkslmxnm5s/+k/c1RqlI6TWFLlLoFY1e1Kg45jnL13g4vmz3Ly96c8M6RyoOCKJIt75ze/cjkFUYYCwlq296wgpOZw8okhzlExIolW6/TUuLZxjYXGNJ3vXmUzvYqwLg/J0zPDogCiK0JFGKlHnBTPnuGRZRm5yJBLlHbdaqaB55lUQpa3xYfsM0jDWM7OPr4koTWJNQ5dhIWQFbLdLyMp8W8C/lIIoUhXNwvhE8lQ7mOqnP/05R4dHfP/73+Of/49/AhK0n0BrDFlROwtpmjOeTplOp6RphlKKra1tfvaLX3Hn/kNOrq1gTUFRWIwtSNOUS+fPsPVoh7WVFf7qr/4Fk+nUB9qG995/n5/97JesrK4i4i5WFZi84Gh0H2MN6WTCSnaJtbUXGT646RLFErSOEFKQdBKHxmhFf6HP0eHA7TwBWZb5nagc8mMDT1TMLwuwbWUKO0v9Ff41HVLfjqtCDXdjETowoUdU5ziq6h4rbIMqP01zD+oqkAJhQEnN3/zH/8x77/6WH/zR9/g3/+ZfM56kRLEmjrRLLVlLXuRkac54nGLNkDyFXDgznKc5Z8+d5MtvfoGf/+LXbG6NMUVBFGmmaYHwVTwPt7b5iz//AefOnGHz/n0Uhu1HTxkNRyRxzNHBAUvLSyT9PukkZXlpmeXlJQ6P9nm6NyEvcqT1ZAYpPUaac3CwT7fTo9vrcDQ4YjQaew8ddBTR7XSrXKCnMzeUO+aVI4RyB56QOluV5XZgk9tYpYKCXRXWKJkWe636nDE1NoptgrGCIItdF/hjDVa4s+qf/eE/5V/9z/+Kg6MB0/GEDz655mx8pKvEap4VTKYp03RKXuSYwpDnOcv9LufPnubMmdO88cbn+dnPfknS7ZKmU8aTKWurKzx8tMPS0gJvful1jM0ZDUe89+EnTEZHGCznzp/n2scfcebUKVZWV9l6uEV/oYcxBZ2kQ5EPXKmYlARSL0ipKPKchcU+WZpV8aK11tfk+zEsglAhgNysx6BNq86yjY+KFoDiEB2BtsbMgtDzClisbZ50wZaviiK9aS2sRYqglLgRE9a5hDx35u3b3/km3/vDP2D/YECWTvjlO+9y9vnnEFqVS8EhNYUBY9CFW8HGixHc3HzIwce3ePnFy1y+dIlIKX7+i19xNBgwnaZcuXiB9z/6hD/89jeI44TRYMA7N++wvbTBwa07PH9imfX1ZRYWFrlz5w5XpGBvb4/9/X0+/9qrXLt2ByE6Pr0lXQwb7JOVlRWGRwOwgqSXtMaNRkHPPPJnIzQIq3WbOPdcREabiupgG8zo5kKwMyQga02lyDTLJhazBKEARShXUJbnrCwt8off/TaDwZDhcMgv3vkNb779ZdaX+n5nW4rCrWrnJecURU7hpbKMKTj98lV+9O417I07vPbiVZ67epl7m/e4e+8BJzfW2dvbZ7HX4+tf/QppmnLj9iajJOLUaI/BmQuMDh6xnHQ4d/4cv3nnHSaTMSdOnODJkx329/fJ85wojpyTIWpYzFroJB3SNGcyHrG4uDRT92CCyl0pfb0M82Ez0XJc5tU6Nj4jfEIXZimBJUUh5Hs2zGbAvZIlQci0StR8KbVDdApH/wuY2UoqFvp9BsMJxhS88+67vPbaq3QjzdHRgGuffMrR0aCiRDiei6kWg7GWCxcvsra0yLdee47/9pvf8eTpE86cPU9RGMbDIf3Ll7j26Q3+4DvfYmVtmb3dfX599x4ag3n0iPUzlznYf8qKNaytr7K8ssr2w21e+txL7Ow8cQG49VIhYZLba8g51MUB4FmWIrX092YCTk3AGmjHewHPp4rFg3TVs2sRQIsZ7uGs/T2ufqEmttqWygJNDp+1WCE9GmE8pcG9NzfGnWl5QZoZYiUoTMGP/v7H/Oe//dsqJs1NgVLKhRxe6SHLcy5cusxf/dVfstAXnE5gMJy4knFrGQ2HPNjaJo4i3n7rDQaDIXc37/HUQnfnMVIpVrIRh+snGQ936CwscOHiRT768AMebz9yO8WYEhQmLyVQSkkun5UXUiCVIMsyuv3eXL5nmPdz8FidarPGVooVtiU49FlJAl06H/+9hNJ2akNI2aioaasuVPUHxiAj7cxhnqLjDoXJMcZBT9M0Iy1y5wAYy6effIzWmv7CAkjF4sICaZpSmKLOiRWG0WiI1tInTi2RjqpJHw0H7O/v8ftfe5vl1RX29w54b/MBHQHFYETS7yOHByytn2N37xHnEZw6dZLbt7o82tlhcXGR9Y119vd3yY0lN7lLNleKhbXFEVJhfGwacoOOzcpgay6vqPN8padoOb4kPITG9LNrHWZJpW09mSpZGVTFN5hnXndJePNRFAYhnWeJAVsUTKdTJmlOkRtMUWCKjDhOiOKEuNvj9JnTvPLyy4xHI97/4AOkcjirNRYlBVEScXg0YGFxgW6nizEFSrlY05qct7/8JkeDIffu3+eRsawMDphKQV7kdLRmKR1yd3GVbDqm0+tz8eIlPv7wQ65eucLBwSFLS4s8ORLkNifSuiINl6V5Vfm0AFPk9bFhxGfovBAI6wXk7DLkmJE7Ca5h3H+kFS2Ms5FVb1ayzi84NC1aQAthoAYGTGHIsswRqDwinxvDdJqSec5Jlrl4TylNbg06ikg6HUbDEb1ej1dffYW1tVWSpEtvYZEoSXj//d/x4Qcf8ujhNrdv3eKdd37N7u4eFssLz1+lu9Dn6OCQjx48Iok0YjJmOBrx7m/eIep0ScYDFjbWeDIcIwVcuHSexcUFHu88xhjDwd4BIkqwNieOIrDOXCJsTe2wFqU008nUQWWlj2DbnmgTMjPhGM1zbERdBxnqCJTrQZfVGY2zK5Cqaoi7zpjagBpYhgw0WW2VWlEpeFOpBRRYHHw2zVJMYRHGUJiC8XTKH//ZD3jjwRbXb9xgZ2ePo8MB1sLiQp/Tp07Q7XbZ3T9k6+FDfvzj/8pkMMB6pprFUR463R5f/9pXODg4ZHdnlx0E64MjjBBs3r3L/Xv32NvdY31lkRPCcKuzRDFN6fY6XLx8mWuffExuLMLkLJ1YYppNieKEwhqKPA8RjSomzLK0Csuq6l9fWj1PyqXWaqlB7VlGvGghoDXdTM54O35nFIWpVkfp3pYB6izNW7QKYUSLnGw9lc/4VWsrT9YYQ57lFHlBagQPHjwkT1O01rz04vP86R//EX/6g+9x8eIFlFIcHg25ffcBt+5sgjU8f/USX3j9C5w+e56kt8Diyior6xvopMsrL3+OjRMnmAxHfLS5SRTHyPGQ/f1DHj3cor+wwPVrnyKjDr3BAatnz7I/noKxnDlzFikVxhToKEJ1+hTpkKQTk+c503RaO32B1UriuOGkmcIhK6ZK6M7xJ/wxVCFsc2r95yoaCoM6f+XlH4KN6lVhnJcn6hr/eRn42QLQJl+0XJ2R0uR54VWV8BwX2dj1G6urZOmUzvIq9/cOefBwG5NOiQQUxpJ0Eq5evcJLL71Av9/jaDjgcDjiaDBkMBiBkGycWGNtbZ0k7hAlCTqK+O53vwNYhoeHfDrOWc6mMJ3y6bVrDI4OOH/pCtsPH3Lm9GkWeh06/T5bhyOWbY6KY7JpzpPHj4njiIVzLzN4cp+Tyx1A8eDBPbJ0Spx0iXSEksoB1kqR5Vm1eJWQpGleh2e2ysUjTC1BMk9k4tkVxBasydSFqy/+EGxUaaKI5i6SQs6tViodmONULCossCrWFFhTNEWFBORZxpOdHRYXF4jJWeknLK5tsJ9a7m495mDvKREC7cHiU6dO8uILV1lfXyWdTNnbO+BoMGI4GqOVYnlpgfF0yrmzZ3jt1ZcZDobc2trGrqzS2X3E4XDEtQ8/QCvNytoaw9EIieDK1cuYwRH7vRWKJ4/o9bp0u322HmxhjGHh8uscbn7E2VPrpLnl3qazAEnSIYpjxyuSDvrL8tQF7sIltPM8pyEaHlIuAwrhcc5kKPnSQHMsmW5ou/jg1MzZsu16hpn6+Ll1W+FniqrAIySvGmu5desmd27f5AtffIPTp0+hi0NWLSyuL3OYGj58uMPCox3OrK+wvrqCUprVxSXefOuLPLd/wIMHWzza3nE78/CIwhhe//xrDIcjxkeH3M8sZ6YDlFDcv3uX6WTCqTNnWVtbYzSa8PjJEw4OB0RKsNHVbJqItTSjk0ScO3OeOw/ukpucYnpEFMeMjiZk0ylae1pIJSg1v4wsZGTXOjHzT7VnqUvVVc9l4axAXbjy0g+FEFF5KSVVZbNLxGGeDFcIl82GEzV5VUpFnhf+2qLid7TgAvJ0yrVPPuHx48dYpMux2YKYnKV+Dzo9Hg0mPNzeYXh4AMZl/a01rG+scvbcaXrdHqPJhPFwSK8TsdBf4O72I9KVdRb2nzBJMz54/7eA4Oz5i0ghWFxaZH//gOlkwrnzZ5HTMQf9dcTTbXSk6Hb6PNi6z+ToKYnNOHPmLPuHA7YfbBJFEXHSQSrlCmmEQEvl+KLU9fWpzw3WEJydK102G7g3FRelrEu33YYzmaa1baUUSKVR/rW89LbCiiDEzE0kiW5QMkp6gZQCrZVTepCQ5UVjAmMp6Xb7fO2rX8Faw//97/4d21tb9BcWuXDpMpevXGFJCHR+xKqQ5Et99sYZ92/fo6dgbWWBJEnITEG/1+XtL3+Je1vb/PhHf8+Xv/RFJqcvsm6n2KLg7t07pJMpnd4CR0cDLl++zKc3btDtucB9MpmijeFET/PQRlzKMqJEc2LtBLfvfMjzL73iyE6DAVjjGANKE2mN8vk/ISCOY5wUp3b0d+0mWFKWlLs84XHlfGFO1uVQA3FAEVhAC+rclRd/KARRadS0Ui2x0VJlyWu1CNvQK3OTbp3HVtWei0qFtlw1SrkcWplFb6wq48Rcn7v6HDev33CkJiG4c+smW1v3GYzGRJ0eWmmK8QCVT1hY6GOTDo92D3n86BE2z0niiOHgiMXlZYzq8MH773Hh9TfoHD5hMk357Tu/osgNSbePsZAXGYPDAQDT6ZQ8zzl16jR2MmDQXcXs7SAk9DpLPNi6z4UL5+n2ety7d4/B0T5Jr0fUSVw23h8NSqqarackCOt4OsgqgVtVSxEIbZT6NLYZppXpqFJeLPPnqUBirMm0MXml2O52l1tVk8nEIy8q0EMxDYWjciUY47Lk7tsLT1GpWdlZXpDnBVEUkWd5g6pvfQ3h7u4eUgpOnDzJ5uYmL778Muvr6+zs7HDr+nXu3LrFytoJzl+6zMbqKnI8wGQpC1phVlYYTnOe3rrHmZOrpFnGhQsX2bx1k2LzBmaxz4P791lbXeXP/+Iv0VqSFYZ0mpJ7zs5oNHaokYBieMTS6jJbqeWcnNLt97lw7gqbm5v0F9YYHB4ENR0uJ1lNmoHpZAJKIguJ1o5ekQcNQULubKPyyDYLz42wpFmGAJIkceNfeqo+vFMXrrz4QyAqZ14rjSkKX5hZyckEZk82FCRcMqr+XSiAo6RASe1WmynLzSzMEbQ5Ohyw8/gxBwf7DIZD8iJnaXmFc+fO0esvkKYZh7tPeLR1n6e7e6RWoeMuWgLphCRRyCjhyZNdlhb6IODh9jaLnQgdJXzy4Qf8yZ/9KWdPnUIIQ6wl2IIsyxgNjpiMR0yGA46OjrCAKlJ2BjnZ06d0uglryye5fv1Dos4CT3ceopQgTjroOG7IskRakweSZVq6CWzrw4XeqJjryJQl2rJJb8mLylmUVmQ6bAUS8lcoHGvKUQFc7g8haOpl1pidkKIyEWX1jLFhNt4ljm1BDdEJiS0M3W4XCsP9e/extuDkqdNkRc7Ozg47CJYWF3juuedI05SnT5+w93SX6797l6jT4/yVFzh/7gzZdEQkBCrukhdQpAMwhk6ny872NnmaMU0Nv3nvA7frjKEwlsl0ynQ88QWgrgYCIZiM7nF27QKnX/4q16//lgunFzi5fp4bn7zrGHNx4kFzz+uUzDCoRVlabcUzS9JnwRE7g0Vrqav6fBFUu+iyV0+jHh1Ra4obL2Zl67yYbV280kNpaV5a4/Nh2Fb9m7uFIi9YW17krS9/ickkRQpJFCmKouCv//qv6ff76ChmNBwxHj+h2+1y7tx5NjZOMBmPGY+G3P7oPRZ7CevrK+TTiTPZRU6Wppg8J1KaB/fu8oU33yJTy8heBzuekuU5whoiXSCSjCLLXUm4dOex6CyRTyV7T3aRwjJNx1y++ALbT+6i4xgVxQipvWyIqKxQI6fXKE59tpxLU7mjBZgFdHwRCqjbkhfakn7K8xxrioaESNVDyDbV5uubCNlrnushZWUK3E165fkAfk/zjOvXb1JkOUknoShyxpMJ4+GIdJo5WMyzvNMsZ3v7EZ1ul/X1dYadhMHRkEhCJCWpKSgKQZbm5HmBBTY3b5N0Onz17Tc5ONjHxAWpSBmPJ4yyIeN0QpampFlOnmfOyfLhT6ROsLeXUeSu2mhpeYlT6+d5eriN1glKaYdaydp7NKX8SLtcXLg6k3KCQ4JvOzlQ1kZKU1S7rVS6cr5IKc1iXEZe+I5d5VhrpUjTzAv0tFSSygRnS2qjrO0rCz1EIEdZXqc8C5wwjy+vKozLCRYZu9v79HsdlHYUvMHhASsbJymKHCkjlJIo1WE6Tdnb2/fiQZqk4w54dy3HFDO+EOXTT6/x+he+yM2bdzk42K+KJ/PCMB2P3USX3rbRjkUtJHGcMBg9INKrZOMOaTohjrpcufg5dt5/WHdfCSQ2Hfu8CLDKQHnRM6FmGO42zDSEGZ1AhN0jWo7JEKp3WHRta41P+RSB0u4xirSWFkmp1ZKnUpAQreyyASudrkvQMs4UGWmWs7+3R6TW6Oo+SmsGg0Os07inKIqKSqeUZDAculA5jimsJff3bY2gyFLPgIak0+XatWt8+MEHjlHnVSSEksRaMx6NPLHYFaBKTwU5f/oFTp8/yWCyR5yc5vDokCTpsbq6xuriCUbpgCiOMASKTyXbzCv8qrKVXVVDUsxkGEoVq4YyY5Xwq1WEU18yUAvrlrURtizbNbXUlZxVFBKVN1rzQ6WUgaZNoDtWOTGGkDIqhMTkBcpTHpzQgQsx0mmZbYcsTXnhpZcYHh0xHg5YWl1jsPfUmSzvOHQ7Xaw1rKwtce7Cee7duo01BcZIcgMmz7DWsLi0jBWC6XjE6TNnKfKCR9sPAbhw6SKHBwd1WZdngh0dHbC9c5tTp86ihCRKcob7ijybkqsJly+8xHuf/NSFWahZOWcfeNcTGrQ2MDYIyTz8ZlsswM8oniUgduuQlGv9ZFq8Eq5pU+2LBqxWVNWmohLWadPBRVDFpHXEcDxBRzFVNbUQFFmOLXLipMvR4QHLK6sIU/Ct73wXpX35hrnkAAIZVMt7CsW9O3dIpxOG4zGd089hDra9GTUoIYiSLpGOSeKEzmLCYDCkMAXdbseB2YULtsui0jjpMWXCzs4jTp1bZ5Id0OmucXg0RMsO66snWOgskWUTVKQb/QBVpMjzzFdy2Sr74BgIoqFmXGvaPIM+750Y6UXeHb9IVBkMbRsCAqahpRk6MU3lwtqRaaSVmE36WmPRkXaiAlJRmJxuJ6YwBik7PH3yGGUMWkqWej2e7O2T7+ywcWKD3Z1tp0JhnPtcVBqfttIZM7lbVJNJijpxBcb7pJMjdH+d6WRMHEk6SpHmBVEcczQcYaWgk/TIs4LxJEMrzfLSMgeHR0ymY9ZWztHprPFg8zdcuHCRMQfoOOdoN2NpISWyGRfOPsfHt39LknSxXssm9jGhnavNeoySVaP3hdskIVe0FHIoCuNQmValmDZljBeYAK0jhJBkad6SdRQzlImGkAxNmn55vXSakk5TkiRxch6BAkRhLJv3H3D5wgVMOmZ5sc/h0ZidJ7sorT15yAexJbemLfFqDJ2LL6KG+wx2t9FLG9zfvMtwf5eFM2cwRYHS2rGmTYGOEtchzOclT25ssNDr0O11uL/1kDMnX+Xa9X8gtzn7+3v0lpcYT49QUcJgMEAqzamN09y8l5BOJoiuRGldFbWEUkll9qEwNtDgmScKKGdlwEpNUM9JbXNIEbj6wLDIAmPJTOYgr0Ax10FjtgrKqz5FpmqON7d6yZT9dbyjYAKh06Io6HS6TMcTbt68wfmLF5CmYHmlC7LrBBeEdGi/klgpnccsQoUlAVpRHD1lsvuYZOU09+7cZufBLU6cPEPS6TIYj4mjDgv9BcaTCVhDnHQcMmQtxuQopRgOj3j+8ts83LrG6nqHq6uvc+3DT3j9829j7RFRkpPlgmmaEne7nDt5mTtbn6LjxIvUFnNbIDQTAe01LwKwek6sKARpmqKjqCaUYXwzFJwXWh++XmFJSDLTkl9saV6Xagt1s49Z1lrNrM7BSsaTgiiOGI8yptMpWmustXQ6HUaDI+7dvcvlK1cx6YQ8H2JMUSEaplRWLUMT0xY+F6j+Gg827/Fk6y4bp86wsLjE4dERUsecPLHGZDzk8PCIfq/H5UsX+PiTT+l2Oiz2+3z86TVOnXoeJRIOh3f5xpe/xeade6T5mKc7Oyyu99jff8p0mnIwesra0gkunL3Mg0e3SacTkjghTZ3i07xejPWk1UawZrFTmc6m0E8t1RUK5YaTrNueTWGNa1tbxjGN1mmijvFExUmrVAjLyVbaFWdqGVGY3Ol9KuGyDAZsx51lSZRgcIKqUp1icLjP5r27rK5t+M4vytVaGONBBIGMXI5NyBrQtYBQige3b/B0+x4nT51hZWWVnad7KK05c2oDJQW37myytLzMpYvnuX79FiB4/splrn16jSRZ4uTK87z7/n/km9/6Ok93njLYH2CKnEdP7tPvv4DINZF1QfX+/i5axCz2ltkf7SGkQCkd6H1TZW6EmFXPb05o62Tznb1N65ioJ1dWfkDDiSnhLlOqKQRdW8rri0anZtEgqdZFK6Yq8IyiGKkUeZYzlSlZ6miFeZZR5E6CWSqJjiJ6C0vsPt3hxrWPvVqg9rvfECnteksUFqFcOsbFcxpT5J5AlLG6ts7i4hJPdvdYXFpifX0VJeHm7U36/QXOnz3DtWvXKYzhxRde4P6DeyAjXnrum7zz67/h1ddeIM0KjnaHPNy+DwLSYsKHn/6abJqWZXsA3L77MUJKFpZWGI+HJB1nlutJUYH43zw+rTgGSrPtpkNVseqs2J2xGNHM0SntiTmWlraXbarReiJT9YrXvM7zzDkqSYzWMWmWOlTdNtvd5EVGZjISEg8IKxYWV9z5OJ1UmOZCr8dbX/k6Qgh+++t32N3bY/30qwz2b4ItWD91nsl0glKSTtLh6d4+SafDudMnSToJ12/eotPtcPH8We7cvctomnJ6Y43bd28zzXLeeO2P+e1v/gsXL51gdf0EW3fu8/DBfQajA3r9BVfYohyYb4oiaDWnvIhDQZ5mSKmRIsOjZQhhqtCr3QF7JileqlAcI3Zelgu0K8bUyXOXfyiEiEoMU2tHgWgTUNuSiLPNE6nSH0Ion+SU6Eg7tS6fLC5xQqkEWZH52nwvymocytLp9byKL0Rx4rTLhkOWV1ZZXlnh6HAPYxVnX/oWk8E23VizuLTMaDRiPEnpdDqeUOSU5g8GAxb7fYZHA0aTKUkcs3+4hykEn3/l+3z0wU9YWYUXX36Fe7c22d3ZYfvJA+JOB61jkm4XHcV0uj2kUmgdobWuXhPCPZv7na5ITKX4QZ7nc9V227FeLdA5X7tVCLw/4St4hc3UKT+BlQaY0kgtZ6gUoak+Vm6ycpzqtjpKaR8kOwWmEm1xve+UM6VFji0MSko63Q5CODOu4pgoiomTDoPBgPFoyOrKKqdOnWZ/d4vRaMT5V7/Nk4e3IBuzsXGqkgqzPuk5HI1JpzmdJKEoXElbUaT0+6u8+Pw/5aPf/b8srRZ8/vUvcufmbY52D9l8eIc4iYniDlGcIKQm6XRZWFggLwp31mlNd2HBA9rSC/RZlFRukEWtrTMzlhzTTs7SOJrCHRhFERZTjaWPMbJKtb7U7DKmcMLd4VYNWMPMUxYyFt8CmplWOMZWonW2yuRbd5b5VEyR5WAtcRyRFzl5URAlMUmSkHS6JJ0eC0sr7B8c8GDrASB58aVX0NkTHnzyj1x46wfkvXV2trc4sb7OYr9fq2sUHgTwidA8n7K8dIbLF77B++/9HRsnNZ97+TWuf3qDw91D7ty/gYo0OkrQUYKKYpfkNo4J1un20ElCt7dAJ+kCEhVFIDVIhWFOpVaZcTde/7uE22wT1D6uxKHi0JQ9MkRZog1+B9YZ+Vpxwdn33A9uqNh0XG+J2msVlQCq1po8yyszk3uHIwyGpFAgLFIpx/kIVq+QsmofEEURB3u7TKYTFvtLbJw4yWj/Mdu3P+TMl/8Zqr/A9qfvs9DvuSSxNRS5IS8KL3qQce7cF1nsXeG99/4Dn3v5EhcvXuHO9TsMD464e+8GUiuipEscud2vdOTJS65RdNLpsLq65moDx1NHVpKu7E1KSRQ5RoOwLhxTUlaLp5qckonoyraY3/zAOylauznxIVdeZNSelM1kqUlSi4o6HsZ4PGY6nsx0r5zJUDTa5FYdlasbrETrhK0LPgTB5En6/T5CSYajYdWavKyjKPWvlVZEccLC0ip7T3e5u3mHLMu5ePkqp1YXuPuj/xPT6XPyD/8lj46GHO48ZmlxCQRk6RiL4vLV7zAdw8cf/w2/93tvs7K6we3rdzjcO+DuvRvVd8RR7PBaP2lKSz+QGimkY51ZqkWulPLvke4IktInvuu+icKDDyacvKCQc54+WpmCm4wnXraEmaJQdfLspeoMBHdTFS3CIzDtHudV36KwVo0AtLW1ikWJUJQSk0UpDOcrbKMorsxBnmfkeUbkB6juWu47PkvhJRw1hwe7DI4O6S0ssri0xMJin0cf/JLxcMypb/0RNo54cuNjjMk5fe511jde49pH/0iWb/KNb3yTw8GAJw93eLqzw9bju6goIopcSVsUJUitfBmb9LKTjpRVFAVHh4cUvtR7Op34EvC8Kjkrstyd9d5Lz/OsbpEgRN2Y1oqWnnrTgQlqWKqFXeR5OPuZeO2tbw6FEL1SXLTjMcppls5N/VeYnJlV6a00nX1sKZSTZJxOp5U5qA70HKIkwghTqfkJBGk6QUm3E9q9Iipd7LxgOplwdLCLEHDh4hUW+n0MhkdbW+wPJ6x89dvES2usPDhgsPuErXvv8OLnrnL6zHnu371HPs55+PA++0dPiOME6ScwjhwshjebpbcdRRELCwvs7e35EKCoKH+5l4sW4JqbeCJv+bny+a0QiFCk3ecDCVqVu1Z49YCWQX8UuT02Ho+DrgBmJF598/eHCNkrt2Q37lAYJwhOq/Nl2AKgFPyxMjwCfQfoMqMsoNvt+G4njvDqHCSIo9hpquVZoLUpPUdz4m46TmY83TLjX+Q50+mUwdE+2WTMqTNn2dg4QRInjCdj7t2+xVh3Ic05sd7hjTfe4uDgiEcPtklHKQ8e3mFaTIh0jI4SojhGq8iRmpXTsSl3X7fbRSqFKQrG43FdWWUNURQ5kNyf88p7ndZbjiiK/FHkW4/PDSdskLAIa/NM9fbyDK4Wg8NWR9riICobdEiJoogsz2YclWbnaJoNDgNNmbABQ8lErrS/jEVrp6GW5XmjVqKUX4yThCzNmE7GFZLTLnpUShHHCQuLy0yVZntri8HRgDNnz9LpdLj84ouMBgNOntyg21/g7q27TEYpe0+esLP70GmRxh0iHbuyMxX5GnzlREx9+XS/vwDAYDgkiWPvfJkqDVQWrFbxrJLVblNaOnWmEkazYtZDDRRBSpqEmCMOUmKhjaSvBW0KULIpJJPlmWNaF0VlKssGaZhAkCbkcQRFHWV7mYr86vs0mMLR0a21lWfqriOqEKMU3VNaIQtI0ylKabSOCLPGQgjnMdoY+g5SGw8OufHpJ6xtnGRjY4Ol5WXGk5RHW3cZDQbs7GwxzSZo7bxLFWmiKEErjfC7rqxxkEo78dbJiGmaV+aSQM+6BNSzPHfMMeuIWz7V4mLFpMPwaOgRK1OhUc5VMDVYZsSxwhLz1EJKuopuF3iGmfR5fZHa6ZJ2zVr5e5dTdLRtrV13sV6v54TKs5w4iX2jDFmdybWeSmmGJEnSoSiZz15nu6Z5WCLdIS5iOkmHTpIwHg7YffKIweEeGyfPIKzgyaNtjoaHRFrT6XRRUYSOYqIoQsm4Ur+QWiBl5DvHGI+gGJJIYxFEWiGJXPGrKSqTKKQEn0rSOnJnoFdSmnrkx5GnQPgW6yUhqj6a5jfaPLYZiAdLdBiChHVoTmmQRoY9dCTCiZRSNmgZjvPpdlju82Bx5NIt0+nEuVVVusrMOkpBv71SUd8KQZalCF80UjYFqZEdkFqT9HoIJZlOJjzYvIspMqwXI3cISozS2sVu1IU41lgwrklknuc+cC6dNTeRuRJkWY4oCcABriuquC2qoTNf0SyFaLVaD4QKPI3KlnkzO58zWsaB4YQK1zei2TLHdZM2QatQO1fgoC01XJ3HwrPbwrYz/qxwILBjZ5W5rrDfe3Wtluis9YtB6QhMQZEXGJs3KO3WOiBA2ZgYgRSKSEdkntOppPJ0xQjlg25rZSMLg6k1U0vhDxGIEBTGO12FmduM0gatEEIcs7CmoUEg2j0bGw2tmMvYzvO80b6olG3W1hSYoFmVxfo3ZlV8VskXhAJ4wcWLonAxmpBBIUyz9qEwBVJF2OwZzbNCp6iljF+GOcIKZNmUOEhjleKMUkpEFIOQaB0RFa6m3d2fQAhVWRlZsgx8j3pj8rkdzaz3IG1gFZRSzV7wtikdWS4Ed6YGEKM1Lcb2HLnlOWdguQPbDpC2rexvKe1Ys6dEo3tXc7cIZNAbz8rZMuxygq1siqTnfleZEC/0cJ0txXzmMLVsi4NauuuiLAMIGpQIJdFWI3zBZSkNXTIJbKtLaMhjEWX7Ve+Q1TFoXkt9WFH1/pVSURQ2qGB2TU4sRWWqjxXuEcyF08LnzjKni9rg39qK2GurrG/dACvwkIKq2rY7X15olhJnaggp6C+0vr5OnucunhIeVTc0OkiX+tN1m5061WG8OED7eU254IyXwbLOeTLGoOMo0Furz4+GXCZ1t19jLdKWxXLuc7Fvziy7vQoVMbZUoDD0ugvEUczh4VFVoSu96O2MnPKc/g+IZ8uiNTulUXU91daYyoTOTXcEMM+MFLP3wERJd7PMBKBlHFiu4p2dnWaXZzGrhNEg/sggIxLwRQjPjEA5P6zDiCKXRUjTtKE/PePlzRmkEiqsWgP4UjGM7zQq6gYe1liK7Kjqt2sxjTMtdPaaxa3y2V1agueTVUPnZs5e14mB5pkWmruwu0hj1fruZYTUirK7smzGLkKIShC1yRuti0ftDGWfuj9ug7Fsq61ZiQYEfXCrdJc1gcS/mBUqqtI6tt1eJjgDZSmC7CfUtoJsd83cS2wZmze21LN6As4989ryyh78MIWZDSuoWGmz2zWKI88oa4r7NMIIaFh3a/OZRiDGUJUfly5/097bZo1FS2utLiBhrrZ3W83WepTEegKyQ3pkQCyqB1XOiC20RP6ae96VDABWlHnQoFZE2rpxM892Sub9Tlga6sjl7xysN78VrletL0+QerbBIgoC7E40mzB6Xndoguzcgv06dizFUstajHlCCbUlEA0xhYrMI0r5aM/08miEaXi0vjU6AlO0vbk6411BgmZ2kCvAvkGrJMz/0OCli1k6UjUZc0CSxlFh58gZtjLyIQMi3M3GWtfFulKKNbVg+TSb+npOWZkwGyQhGzQ5SUMkqBls1sUcBKXZYUF/PVnlJBYVRthQZyh7DAZVwPXE2MYOdqy2kjRrW3127QwX9jjvrymfUszRArVhK5w55lLMVegVAU0lnPQ29uz60xd0Op0ZZExCGUYEFIigzDgU4bbGHuMuhaCsqZpa1Q9gGpMU1jHaui4moM21S43FfHMkfP94EQjONayCrycXzf68whOIZssVRDAhNOpF7PwYgHltVWYbdMwSmJ6lyGtnzlgqFnvZPbzuAAcaa6pOmaHdLTn+ITNbBA2YGtvZ+DSWDRUM5wnXtLmOQbBvyx7tthXGzD8DG9rSlsb7K4CqMn2iFklsSVs1nKqAOomVVXbgWAfEPmv3NrMNoZc8q+R0nF5MM5Cvpc3CMxCvZR32hiiK2QuG2fE5jLTaJNiKRmHDdua00k7huWJnsb/6fghKvK3fuS0N6pZMcQUpirrtaRWGeCZAu1jEdb825RfV9XvPkD2eVwsyn0of1rqLZ8pphZIuYT1mmbZq+jHWmdCym0rFxZ/ThsA2+q2L5mHtB1G2zJ0JkA1JWJItGqZCtnpUzAt4ZQPeEoFAaotj0qjLcH0pKr1TG57Vsyq6Nii8LKts5w12I7nMca3aQy0CWwuhI47Vvz4uFi8dqzk+DtqVApcHdF3v7SAgX/ltxQzVm0ovWs6127UclG2WyHm9NFk6kb4ARgS6pO1SmrJIpq7XCGSOg9iw0Sg57HLZVh329Qq2YXCFPwdMg3h73C6blcV6xhkYLLwa6CiLgmq4spT7JODXNnFlE5Q1uM9rYa1DYmzN3XRqEiFBUDRik9CkVQNvwQpfXmUCj9UE+UTRHFhbucOttJUVrvTYX0O2Ch4NnooXery2BornBc62pYXTkP6wzec6LoabaX0T7LB5AXvJcqBVpRRKKFs7T7OwnZF3c1ImlWvzL+r2czWw6gi2Urr8mzU0PB8hywGTAQVA1srrtqUEK1y4b8y8gaBq89MoOy7B6RJRaQSx3hwbOwdcP4b17NEklwQtEIiWZltBOy867094NpfmU9Yttmd8dNFyQGe711AdXbVZDxeb8sePU72yLYqnlxlpJgitMUx9QlPKuhZbVB1LShyykvP1wnbUZjXk+lbeVDOzUeKoQW/gIAfYRPBrMN0G1wlddOt7/drgzJENMD50pNoJ6QbPZ65DcrwZtc18VgsYmDXrs705xEw82/TEXcCe567DdnsxzO0fWMNh5XY3tRtunFxW3ZneNGreqv4H1W6sO5nVa080YkPRLqWifL3x+N7tl03dbSkC5KY8G2tECdFqpzfHPM6brOMwzHYH70p1NxSLt83nnPVaS4fR0CSGitZOrXsaizn1KCIM5J/lCTWL0k0jxHaFmKIheOMVuerdIGzj9yZMT1EQgnHOT5FB/s5UO9nY+cjG3J4Mws7EpHMxSDGboOaYrMX81I5oFMKGHvqzY0RbYbSzz1GiUqae2jklDd68zsfqjkMJKmp8cJNah5WpQf+DsJgl0GKxnuPRLIZsKV7YpnKQsabxvuN2RViPrrX2AbB59jM9Y0e2/9/+e8kUP+4z875PKeUY6TPvaYMeoqk1MOfZZZuPX3IQww+WA1Cyg9utQ9tnc7gIQurBTLNIMXvuWGvRvtOnpWiI57hFUbRyaCaoS7dz26K3c27hs3zWZM17f7stUcVUN80dVn1mhj/UbNlgrah2XRQlFfPbBlyaBmASXEOH7cPDm0uSpM4JSul5ILpljqj6FIEhiROvzqsakiWlaREyyEz4+LHT7VLkua9QAlMU6EhVmQwhXE2hlorUNxV23yGrXgxaR86Uex/dmMJPqrvJbqdLYXIfO9GYkDJALklDpVBBkRdIJevFqyP/XYqi7L4WKFMknYQibz678vpmMtZukoLFIaWk0+m4UvEAFSphM6XqzmfN9qytZPTF514eCiF65cS47R1V8VzVfaQkk1bKFE1UoPZUi5rjYVUd82Bmz5AK9qqreKq25oH9tLbuaY8oWdMWa2Qg0RF0B/Piem5Z+sNfFA1sMQwNnn3mh1l/d7abRoxsZ+I8O6eNQNXsqsRfBQ2P/bhwqCqY9Z5opRnnqB8j3bbReZ47l1XUCobNpJWoD+pqAkXNzKZWW68ynE4UjBlpp5IYK2QQEoiGcxC2aStTD+2QBhsCC63Auvre42PFeSq6IR3+ODBbzA3B7dzk88zPLRGJ45pjNXlJ5eap2w7ocNDCEKLRdqCdQa8YyTWS4Io3bEW2CeOcutYviCcFAZXQ5x0xMw/ZoBEIgsURLCwRIBat1jYWcyz6X7LP5robgaTmvHO1DRTYhmSW/WyvXsxag3lebrVphJjDYHA6MeL4Zo+yGWM1ktLC0/I8EG6qwvsWNUCUqf1KT62q461WugPHakyznFmajRFD1x3hu2S2dlMAoH8WnaFcqJZmjtEJyjV3X5s71ERobCMIPw7O4zOSx/9dr1fVtBYsQhvsWFhrRbATCQm9opnRri8jvTSIl2MuDaitm3nYMKap1qZpsK5LsxCeYWE5TZX9L1nUwiDLc83LWdZZJVt1yp41P/M1bWyAnkBdw44Ns+6icb8zZ2So1Ng6Bz9rAs0zJ3B+17JyPLF28v8DEj4nCYRlDLkAAAAASUVORK5CYII=';
  const STUDIO_SEAL_DATA_URI = 'data:image/png;base64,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';
  function buildPrintDocument(kind, model) {
    const m = model || {};
    const en = Boolean(m.en || m.lang === 'en');
    // Glosarium ID/EN satu tabel label (fase 4, rencana 6.3): satu
    // konsep satu kata di semua dokumen; label baru masuk tabel ini dulu.
    const DOC_GLOSSARY = {
      proposal: ["Proposal & Kesepakatan Kerja (SOW)", "Proposal & Statement of Work"],
      invoice: ["Tagihan / Invoice", "Invoice"],
      kwitansi: ["Kwitansi Pembayaran", "Payment Receipt"],
      sla: ["Perjanjian Tingkat Layanan (SLA)", "Service Level Agreement (SLA)"],
      bast: ["Berita Acara Serah Terima (BAST)", "Handover Report (BAST)"],
      summary: ["Ringkasan Progres Proyek", "Project Progress Summary"],
      onesheet: ["Ringkasan Proyek Satu Halaman", "One-Page Project Summary"],
      uat: ["Ringkasan Persetujuan UAT", "UAT Sign-off Summary"],
      docNo: ["Nomor Dokumen", "Document No."],
      date: ["Tanggal", "Date"],
      client: ["Klien", "Client"],
      brand: ["Brand / Proyek", "Brand / Project"],
      project: ["Proyek", "Project"],
      studio: ["Studio", "Studio"],
      contact: ["Kontak", "Contact"],
      status: ["Status", "Status"],
      scopeIn: ["Pekerjaan yang Termasuk", "Included Work"],
      scopeOut: ["Di Luar Ruang Lingkup", "Out of Scope"],
      deliverables: ["Hasil Pekerjaan", "Deliverables"],
      shared: ["Pekerjaan yang sudah disepakati, belum tertulis di form", "Agreed work not yet written in the form"],
      milestones: ["Tahapan & Jadwal", "Stages & Timeline"],
      commercial: ["Ketentuan Komersial", "Commercial Terms"],
      price: ["Nilai Paket", "Package Value"],
      schedule: ["Tahap Pembayaran", "Payment Schedule"],
      timeline: ["Estimasi Pengerjaan", "Estimated Timeline"],
      validity: ["Masa Berlaku Proposal", "Proposal Validity"],
      days: ["hari sejak diterbitkan", "days from issue"],
      terms: ["Ketentuan Pembayaran & Perubahan", "Payment & Change Terms"],
      pic: ["Penanggung Jawab Klien", "Client Representative"],
      company: ["Perusahaan / Brand", "Company / Brand"],
      agreed: ["Persetujuan", "Agreement"],
      signed: ["Sudah ditandatangani", "Signed"],
      notSigned: ["Belum ditandatangani", "Not signed yet"],
      signature: ["Tanda Tangan", "Signature"],
      items: ["Deskripsi", "Description"],
      receiptProof: ["Bukti Pembayaran", "Proof of Payment"],
      receiverParty: ["Pihak Penerima", "Receiving Party"],
      testerData: ["Data Penguji", "Tester Details"],
      checklistItem: ["Item", "Item"],
      qty: ["Jml", "Qty"],
      unit: ["Harga Satuan", "Unit Price"],
      subtotal: ["Subtotal", "Subtotal"],
      discount: ["Diskon", "Discount"],
      tax: ["Pajak", "Tax"],
      total: ["Total", "Total"],
      due: ["Jatuh Tempo", "Due Date"],
      issued: ["Terbit", "Issued"],
      billTo: ["Ditagihkan Kepada", "Billed To"],
      bank: ["Transfer Pembayaran", "Payment Transfer"],
      account: ["No. Rekening", "Account"],
      holder: ["Atas Nama", "Account Holder"],
      notes: ["Catatan", "Notes"],
      paidAt: ["Tanggal Lunas", "Paid On"],
      receivedFrom: ["Telah Diterima Dari", "Received From"],
      amount: ["Jumlah", "Amount"],
      inWords: ["Terbilang", "In Words"],
      forPayment: ["Untuk Pembayaran", "For Payment Of"],
      response: ["Respons Awal", "Initial Response"],
      review: ["Peninjauan / Verifikasi", "Review / Verification"],
      businessDays: ["hari kerja", "business day(s)"],
      session: ["Sesi Portal", "Portal Session"],
      hours: ["jam", "hours"],
      magic: ["Masa Berlaku Link Portal WhatsApp", "WhatsApp Portal Link Validity"],
      slaIntro: ["SLA ini merangkum komitmen layanan yang tercatat untuk proyek ini di portal klien.", "This SLA summarises the service commitments recorded for this project in the client portal."],
      receiver: ["Penerima Resmi", "Official Receiver"],
      role: ["Jabatan", "Role"],
      email: ["Email", "Email"],
      handoverItems: ["Daftar Periksa Serah Terima", "Handover Checklist"],
      checked: ["Sudah dicek", "Checked"],
      unchecked: ["Belum dicek", "Not checked"],
      warranty: ["Garansi / Dukungan", "Warranty / Support"],
      progress: ["Progres", "Progress"],
      invoices: ["Tagihan", "Invoices"],
      paid: ["Sudah Dibayar", "Paid"],
      remaining: ["Sisa Tagihan Terbit", "Outstanding Invoices"],
      reviewStatus: ["Status Peninjauan Dokumen", "Document Review Status"],
      fieldNotes: ["Catatan Lapangan", "Field Notes"],
      assets: ["Berkas & Aset", "Files & Assets"],
      tester: ["Penguji", "Tester"],
      design: ["Peninjauan Desain", "Design Review"],
      cases: ["Kasus Uji", "Test Cases"],
      result: ["Hasil", "Result"],
      page: ["Halaman", "Page"],
      updated: ["Pembaruan", "Updated"],
      target: ["Target", "Target"],
      stage: ["Tahap", "Stage"],
      title: ["Judul", "Title"],
      footer: ["Dibuat dari data proyek Agency Hub", "Generated from Agency Hub project data"],
      printDate: ["Dicetak", "Printed"],
      portfolio: ["Portofolio", "Portfolio"],
      aboutStudio: ["Tentang", "About"],
      issuedBy: ["Diterbitkan oleh", "Issued by"],
      verifyTitle: ["Verifikasi Keaslian Dokumen", "Verify Document Authenticity"],
      verifyHint: ["Pindai kode QR atau buka tautan di bawah untuk memeriksa nomor, jenis, tanggal terbit, dan status dokumen ini. Verifikasi aktif setelah PDF diterbitkan studio.", "Scan the QR code or open the link below to check this document number, type, issue date, and status. Verification is active once the studio has issued the PDF."],
      safetyTitle: ["Keamanan Pembayaran", "Payment Safety"],
      warnClient: ["nama klien kosong", "client name is empty"],
      warnBrand: ["nama brand/proyek kosong", "brand/project name is empty"],
      warnSow: ["nomor dokumen proposal kosong", "proposal document number is empty"],
      warnPrice: ["nilai paket kosong", "package value is empty"],
      warnSchedule: ["tahap pembayaran kosong", "payment schedule is empty"],
      warnTimeline: ["estimasi pengerjaan kosong", "timeline is empty"],
      warnDeliverables: ["daftar hasil pekerjaan kosong", "deliverables list is empty"],
      warnInvoice: ["belum ada invoice dipilih", "no invoice selected"],
      warnItems: ["rincian invoice kosong", "invoice items are empty"],
      warnBank: ["data rekening bank belum lengkap", "bank account details are incomplete"],
      warnDue: ["jatuh tempo invoice kosong", "invoice due date is empty"],
      warnPaid: ["tanggal lunas kosong", "paid date is empty"],
      warnReceiver: ["nama/jabatan penerima kosong", "receiver name/role is empty"],
      warnChecks: ["daftar periksa serah terima belum lengkap", "handover checklist is incomplete"],
      warnBastSig: ["tanda tangan BAST belum tercatat", "BAST signature is not recorded"],
      warnTester: ["nama penguji kosong", "tester name is empty"],
      warnCases: ["kasus uji UAT kosong atau belum semua PASS", "UAT test cases are empty or not all PASS"],
      warnUatSig: ["tanda tangan UAT belum tercatat", "UAT signature is not recorded"],
      warnStudioContact: ["kontak studio kosong", "studio contact is empty"],
      warnMilestones: ["tahapan proyek kosong", "milestones are empty"],
      storedDrive: ["tanda tangan digital tersimpan di Drive", "digital signature stored in Drive"],
      typedSig: ["tanda tangan digital ketik nama", "typed digital signature"],
      party1: ["Pihak Pertama (Penyedia Jasa)", "First Party (Provider)"],
      party2: ["Pihak Kedua (Klien)", "Second Party (Client)"],
      picStudio: ["Penanggung Jawab", "Person in Charge"],
      signDate: ["Tanggal", "Date"],
      generalTerms: ["Ketentuan Umum", "General Terms"],
      acceptance: ["Pernyataan Penerimaan", "Acceptance Statement"],
      preparedBy: ["Disiapkan oleh", "Prepared by"],
      receivedBy: ["Penerima", "Received by"],
      nextStep: ["Langkah Berikutnya", "Next Step"],
      workDone: ["Pekerjaan yang Sudah Dikerjakan", "Work Completed"],
      liveLink: ["Tautan Live", "Live Link"],
      warrantyUntil: ["Garansi Sampai", "Warranty Until"],
      contactUs: ["Cara Menghubungi", "Contact"],
      warnLive: ["tautan live kosong", "live link is empty"],
      warnWarranty: ["tanggal akhir garansi kosong", "warranty end date is empty"],
      payRef: ["Mohon cantumkan nomor invoice pada berita/keterangan transfer.", "Please quote the invoice number in the transfer reference."],
      templateVersion: ["Versi templat", "Template version"],
      inWordsRemaining: ["Terbilang sisa tagihan", "Outstanding amount in words"],
      code: ["Kode", "Code"],
      bankName: ["Bank", "Bank"],
      receivedAccess: ["Alamat / Akses yang Diterima", "Received Address / Access"],
      sowReference: ["Referensi SOW", "SOW Reference"],
      agreedShort: ["Disepakati", "Agreed"],
      handedOver: ["Sudah diserahterimakan", "Handed over"],
      notApplicable: ["Tidak berlaku", "Not applicable"]
    };
    const L = {};
    Object.keys(DOC_GLOSSARY).forEach(key => { L[key] = DOC_GLOSSARY[key][en ? 1 : 0]; });
    const k = PRINT_DOC_KINDS.indexOf(kind) >= 0 ? kind : 'summary';
    const cfg = m.project_config || m.config || {};
    const com = m.commercial || {};
    const nums = clientNumbers(m.client_numbers || m.settings || {});
    // Identitas penerbit dokumen resmi selalu Agency Hub Portal, tanpa
    // nama pribadi dan bukan agency_name portal (bisa berisi nama domain).
    const agency = 'Agency Hub Portal';
    // Pengecualian identitas: urusan tanda tangan & penanggung jawab selalu
    // nama lengkap + gelar; branding dokumen tetap Agency Hub Portal.
    const signerName = 'Sigit Adi Irianto, S.Kom.';
    const signerRole = en ? 'Person in Charge, Agency Hub Portal' : 'Penanggung Jawab, Agency Hub Portal';
    const client = docText(m.client_name || m.clientName);
    const brand = docText(m.brand_name || m.brandName || cfg.brand_name) || client;
    const projectId = docText(m.project_id || m.projectId);
    const inv = m.invoice || null;
    const invoices = Array.isArray(m.invoices) ? m.invoices : (inv ? [inv] : []);
    const states = m.latest_states || m.latestStates || {};
    const warnings = [];
    const warn = (cond, msg) => { if (cond && warnings.indexOf(msg) < 0) warnings.push(msg); };
    warn(!client, L.warnClient);
    warn(!brand, L.warnBrand);
    const today = docDate(m.generated_at || m.generatedAt || new Date().toISOString(), en);
    const issueDateRaw = (k === 'kwitansi' && inv && inv.paid_at) || (inv && inv.issue_date) ||
      m.generated_at || m.generatedAt || new Date().toISOString();
    let docNo = documentNumberFor(k, projectId,
      m.document_number_prefix || m.documentNumberPrefix, issueDateRaw, inv && inv.invoice_no) || projectId || '-';
    if (k === 'invoice' && inv) docNo = docText(inv.invoice_no) || '-';
    // Nomor SOW lama tetap ditampilkan sebagai referensi proyek, bukan nomor dokumen.
    const sowReference = (k === 'proposal' || k === 'sla') ? docText(com.sow_number) : '';
    const esc = escapeHtml;
    const val = (v) => esc(docText(v) || '-');
    const list = (arr) => (Array.isArray(arr) ? arr : []).map(x => docText(typeof x === 'string' ? x : (x && (x.name || x.label || x.title)))).filter(Boolean);
    const deliverables = (Array.isArray(cfg.deliverables) ? cfg.deliverables : []).map(d =>
      typeof d === 'string' ? { code: '', name: d } : { code: docText(d && d.code), name: docText(d && (d.name || d.label)) }
    ).filter(d => d.name);
    const shared = (Array.isArray(cfg.shared_deliverables) ? cfg.shared_deliverables : [])
      .map(x => docText(x && x.name)).filter(Boolean);
    const phases = (m.milestones && Array.isArray(m.milestones.phases)) ? m.milestones.phases : [];
    const statePayload = (page) => (states[page] && states[page].payload) || {};
    const sigLine = (page) => {
      const st = states[page] || {};
      const p = st.payload || {};
      const name = docText(p.signatureTypedName || st.signature_name || p.picName || p.receiverName || p.testerName);
      const when = docText(p.signatureUpdatedAt || st.updated_at);
      if (!name && !p.signatureStoredInDrive && !p.signatureDataUrl && !p.agreed) return L.notSigned;
      const how = p.signatureStoredInDrive ? L.storedDrive : (p.signatureMode === 'type' ? L.typedSig : L.signed);
      return [name, how, when ? docDate(when, en) : ''].filter(Boolean).join(' · ');
    };
    const section = (title, body, cls) => body ? '<section class="print-doc-section' + (cls ? ' ' + cls : '') + '"><h2>' + esc(title) + '</h2>' + body + '</section>' : '';
    const terbilangLine = (amount, label) => docNum(amount) > 0
      ? '<p class="print-doc-terbilang"><em>' + esc(label || L.inWords) + ': ' +
        esc(terbilangAmount(amount, en)) + '</em></p>' : '';
    const ul = (items) => items.length ? '<ul class="print-doc-list">' + items.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '';
    const kv = (pairs) => '<table class="print-doc-kv"><tbody>' + pairs.filter(p => p && p[1] !== undefined && p[1] !== null && String(p[1]) !== '')
      .map(p => '<tr><th>' + esc(p[0]) + '</th><td>' + p[1] + '</td></tr>').join('') + '</tbody></table>';
    // Blok identitas ringkas dua kolom pasangan label-nilai supaya
    // ringkasan satu halaman benar-benar satu halaman (fase 4).
    const identityTable = (pairs) => {
      const rows = pairs.filter(p2 => p2 && p2[1] !== undefined && p2[1] !== null && String(p2[1]) !== '');
      let out = '<table class="print-doc-kv print-doc-identity-table"><tbody>';
      for (let i = 0; i < rows.length; i += 2) {
        out += '<tr><th>' + esc(rows[i][0]) + '</th><td>' + rows[i][1] + '</td>' +
          (rows[i + 1]
            ? '<th>' + esc(rows[i + 1][0]) + '</th><td>' + rows[i + 1][1] + '</td>'
            : '<th></th><td></td>') + '</tr>';
      }
      return out + '</tbody></table>';
    };
    const table = (heads, rows) => rows.length
      ? '<table class="print-doc-table"><thead><tr>' + heads.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
        rows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table>' : '';
    const deliverableRows = deliverables.map(d => [esc(d.code || '-'), esc(d.name)])
      .concat(shared.map(name => [esc(L.agreedShort), esc(name) + ' <span class="print-doc-note">(' + esc(L.shared) + ')</span>']));
    const milestoneRows = phases.filter(ph => ph && ph.enabled !== false).map(ph => [
      esc(docText(ph.phase) || '-'), esc(docText(ph.title) || '-'),
      esc(docDate(ph.target_date, en)), esc(translateStatusLabel(ph.status || '-'))
    ]);
    const invoiceTotals = (invoice) => {
      const items = invoice && Array.isArray(invoice.items) ? invoice.items : [];
      const itemSubtotal = items.reduce((s, it) => s + docNum(it.qty) * docNum(it.unit_price), 0);
      const subtotal = docNum(invoice && invoice.subtotal) || itemSubtotal;
      const discount = docNum(invoice && invoice.discount);
      const taxPct = docNum(invoice && invoice.tax_pct);
      const tax = Math.max(0, subtotal - discount) * taxPct / 100;
      const total = docNum(invoice && invoice.grand_total) || Math.max(0, subtotal - discount + tax);
      return { items, subtotal, discount, taxPct, tax, total };
    };
    let body = '';
    let stamp = '';
    if (k === 'proposal') {
      const p = statePayload('proposal');
      warn(!docText(com.sow_number), L.warnSow);
      warn(!docText(com.package_price), L.warnPrice);
      warn(!docText(com.dp_percent), L.warnSchedule);
      warn(!docText(com.timeline_note), L.warnTimeline);
      warn(!deliverables.length && !shared.length, L.warnDeliverables);
      body += section(L.commercial, kv([
        [L.price, esc(formatPriceDisplay(com.package_price))],
        [L.schedule, val(com.dp_percent)], [L.timeline, val(com.timeline_note)],
        [L.validity, esc(nums.proposal_validity_days + ' ' + L.days)],
        [L.company, val(p.company || brand)],
        [L.pic, val([p.picName, p.picRole].filter(Boolean).join(' · '))],
        [L.agreed, esc(p.agreed ? L.signed : L.notSigned)]
      ]) + terbilangLine(parseIdrNumber(com.package_price)));
      const addonDoc = normalizeAddonOffer(cfg.addon_offer);
      if (addonDoc.configured && (addonDoc.guide_included || addonDoc.selected.length)) {
        const addonRows = [];
        if (addonDoc.guide_included) addonRows.push([
          esc(en ? 'Basic staff guide (infographic + per-role handbook)' : 'Panduan dasar staff (infografis + handbook per peran)'),
          esc(en ? 'Free, included at handover' : 'Gratis, termasuk saat serah terima')]);
        addonCatalog().forEach(def => {
          if (addonDoc.selected.includes(def.key)) addonRows.push([
            esc(en ? def.label_en : def.label_id), esc(formatIdr(addonDoc.items[def.key].price))]);
        });
        body += section(en ? 'Guide Package & Selected Add-ons' : 'Paket Panduan & Add-on Terpilih',
          table([en ? 'Item' : 'Item', en ? 'Price' : 'Harga'], addonRows));
      }
      body += section(L.scopeIn, ul(list(cfg.in_scope)));
      body += section(L.deliverables, table([L.code, L.title], deliverableRows));
      body += section(L.scopeOut, ul(list(cfg.out_scope)));
      body += section(L.milestones, table([L.stage, L.title, L.target, L.status], milestoneRows));
      const documentsPlan = Array.isArray(cfg.documents_plan) ? cfg.documents_plan : [];
      if (documentsPlan.length) {
        body += section(en ? 'Documents You Will Receive' : 'Dokumen yang Anda Terima',
          table([en ? 'Document' : 'Dokumen', en ? 'When' : 'Kapan'],
            documentsPlan.map(d => [esc(d.label || d.kind), esc(d.when || '-')])));
      }
      if (cfg.maintenance_plan && cfg.maintenance_plan.offered) {
        body += section(en ? 'Optional Assistance After Handover' : 'Pendampingan Opsional Setelah Serah Terima',
          '<p>' + esc((cfg.maintenance_plan.label || (en ? 'Assistance & maintenance' : 'Pendampingan & maintenance')) +
            (cfg.maintenance_plan.note ? ' \u2014 ' + cfg.maintenance_plan.note : '') +
            (en ? '. This is optional; its price is confirmed in writing before you decide.'
                : '. Layanan ini opsional; harganya dikonfirmasi tertulis sebelum Anda memutuskan.')) + '</p>');
      }
      body += section(L.terms, renderPaymentTermsHtml(com.payment_terms || '', en ? 'en' : 'id'));
      body += section(L.generalTerms, '<ol class="terms-list">' + (en ? [
        'By approving this proposal in the client portal, the Second Party agrees to the scope, deliverables, schedule, and commercial terms stated in this document.',
        'Work outside the scope above is carried out only after a written agreement through a change request, including any effect on price and schedule.',
        'Rights to the final deliverables transfer to the Second Party after full payment is received and handover (BAST) is completed. Third-party assets, licences, and open-source components remain subject to their respective licence terms.',
        'Each party keeps the other party\'s non-public information confidential and uses it only to carry out this project.',
        'This proposal is valid for ' + nums.proposal_validity_days + ' days from issue; after that, price and schedule may be reconfirmed in writing.'
      ] : [
        'Dengan menyetujui proposal ini melalui portal klien, Pihak Kedua menyetujui ruang lingkup, hasil pekerjaan, jadwal, dan ketentuan komersial yang tercantum dalam dokumen ini.',
        'Pekerjaan di luar ruang lingkup di atas hanya dilaksanakan setelah disepakati tertulis melalui permintaan perubahan, termasuk pengaruhnya terhadap nilai dan jadwal.',
        'Hak atas hasil pekerjaan akhir beralih kepada Pihak Kedua setelah pembayaran lunas diterima dan serah terima (BAST) selesai. Aset pihak ketiga, lisensi, dan komponen open-source tetap tunduk pada ketentuan lisensinya masing-masing.',
        'Masing-masing pihak menjaga kerahasiaan informasi non-publik pihak lainnya dan hanya menggunakannya untuk melaksanakan proyek ini.',
        'Proposal ini berlaku ' + nums.proposal_validity_days + ' hari sejak diterbitkan; setelah masa itu, nilai dan jadwal dapat dikonfirmasi ulang secara tertulis.'
      ]).map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>');
      if (docText(p.notes)) body += section(L.notes, '<p>' + esc(p.notes) + '</p>');
    } else if (k === 'invoice' || k === 'kwitansi') {
      warn(!inv, L.warnInvoice);
      const t = invoiceTotals(inv);
      const bank = Object.assign({}, m.developer_bank || m.bank || {}, (inv && inv.payment_info) || {});
      warn(inv && !t.items.length, L.warnItems);
      warn(inv && (!docText(bank.bank) || !docText(bank.account_no) || !docText(bank.holder_name)), L.warnBank);
      warn(inv && k === 'invoice' && !docText(inv.due_date), L.warnDue);
      warn(inv && k === 'kwitansi' && !docText(inv.paid_at), L.warnPaid);
      const docStatusLabel = (rawSt) => {
        const up = String(rawSt || '').trim().toUpperCase();
        const map = {
          PAID: en ? 'PAID' : 'LUNAS',
          UNPAID: en ? 'UNPAID' : 'BELUM DIBAYAR',
          VERIFYING: en ? 'VERIFYING' : 'MENUNGGU VERIFIKASI',
          OVERDUE: en ? 'OVERDUE' : 'LEWAT JATUH TEMPO',
          DRAFT: en ? 'DRAFT' : 'DRAF',
          VOID: en ? 'VOID' : 'DIBATALKAN'
        };
        return map[up] || translateStatusLabel(rawSt || '-');
      };
      if (inv) {
        const invStUp = String(inv.status || 'UNPAID').trim().toUpperCase();
        const stampCls = invStUp === 'PAID' ? ''
          : (invStUp === 'VERIFYING' ? ' is-verifying'
            : ((invStUp === 'DRAFT' || invStUp === 'VOID') ? ' is-neutral' : ' is-unpaid'));
        stamp = '<div class="print-doc-stamp' + stampCls + '">' + esc(docStatusLabel(invStUp)) +
          (invStUp === 'PAID' && inv.paid_at ? '<span>' + esc(docDate(inv.paid_at, en)) + '</span>' : '') + '</div>';
      }
      if (k === 'kwitansi') {
        body += section(L.receiptProof, kv([
          [L.receivedFrom, val(client)], [L.brand, val(brand)],
          [L.amount, '<strong>' + esc(formatIdr(t.total)) + '</strong>'],
          [L.forPayment, val([inv && inv.title, inv && inv.invoice_no ? (en ? 'Invoice No. ' : 'Invoice No. ') + inv.invoice_no : ''].filter(Boolean).join(' · '))], [L.paidAt, esc(docDate(inv && inv.paid_at, en))],
          [L.status, esc(docStatusLabel((inv && inv.status) || '-'))]
        ]));
      } else {
        body += section(L.billTo, kv([
          [L.client, val(client)], [L.brand, val(brand)],
          [L.title, val(inv && inv.title)], [L.issued, esc(docDate(inv && inv.issue_date, en))],
          [L.due, esc(docDate(inv && inv.due_date, en))],
          [L.status, esc(docStatusLabel((inv && inv.status) || '-'))]
        ]));
      }
      body += section(L.items, table([L.items, L.qty, L.unit, L.subtotal],
        t.items.map(it => [
          '<strong>' + esc(docText(it.description) || '-') + '</strong>' +
            (docText(it.note) ? '<div class="print-doc-note">' + esc(it.note) + '</div>' : ''),
          '<span class="print-doc-num">' + esc(docText(it.qty) || '0') + '</span>',
          '<span class="print-doc-num">' + esc(formatIdr(it.unit_price)) + '</span>',
          '<span class="print-doc-num"><strong>' + esc(formatIdr(docNum(it.qty) * docNum(it.unit_price))) + '</strong></span>'
        ])));
      body += section(L.total, kv([
        [L.subtotal, esc(formatIdr(t.subtotal))],
        t.discount > 0 ? [L.discount, esc('-' + formatIdr(t.discount))] : null,
        t.taxPct > 0 ? [L.tax + ' (' + t.taxPct + '%)', esc(formatIdr(t.tax))] : null,
        [L.total, '<strong>' + esc(formatIdr(t.total)) + '</strong>']
      ]) + terbilangLine(t.total), 'print-doc-totals');
      if (k === 'kwitansi') {
        body += '<p class="print-doc-statement">' + esc(en
          ? 'This receipt is valid proof of payment for the invoice stated above, received in full on the date shown.'
          : 'Kwitansi ini merupakan bukti pembayaran yang sah atas invoice tersebut di atas, yang telah diterima lunas pada tanggal yang tercantum.') + '</p>';
      } else {
        body += '<p class="print-doc-note">' + esc(L.payRef) + '</p>';
      }
      if (k === 'invoice') {
        body += section(L.bank, kv([
          [L.bankName, val(bank.bank)], [L.account, val(bank.account_no)],
          [L.holder, val(bank.holder_name)], docText(bank.notes) ? [L.notes, val(bank.notes)] : null
        ]));
      }
      if (inv && docText(inv.admin_note)) body += section(L.notes, '<p>' + esc(inv.admin_note) + '</p>');
      const safetyHolder = docText(bank.holder_name);
      if (k === 'invoice') {
      const safetyTpl = docText(en ? (m.payment_safety_en || m.paymentSafetyEn) : (m.payment_safety_id || m.paymentSafetyId)) ||
        (en ? 'Payments must go only to the account in the name of {holder}. If anyone asks you to change the destination account, confirm first at x@sigitadi.id before transferring.'
            : 'Pembayaran hanya ke rekening atas nama {holder}. Bila ada permintaan ganti rekening, konfirmasi dulu ke x@sigitadi.id sebelum transfer.');
      const safetyText = safetyHolder ? safetyTpl.replace(/\{holder\}/g, safetyHolder)
        : (en ? 'Payments must go only to the account stated on this document. If anyone asks you to change the destination account, confirm first at x@sigitadi.id before transferring.'
              : 'Pembayaran hanya ke rekening yang tercantum pada dokumen ini. Bila ada permintaan ganti rekening, konfirmasi dulu ke x@sigitadi.id sebelum transfer.');
      body += '<aside class="print-doc-safety"><div class="print-doc-safety-title">' + esc(L.safetyTitle) + '</div><p>' +
        esc(safetyText)
          .replace('x@sigitadi.id', '<a href="mailto:x@sigitadi.id">x@sigitadi.id</a>') + '</p></aside>';
      }
    } else if (k === 'sla') {
      warn(!docText(com.developer_contact || m.agency_whatsapp), L.warnStudioContact);
      warn(!deliverables.length && !shared.length, L.warnDeliverables);
      body += '<p class="print-doc-intro">' + esc(L.slaIntro) + '</p>';
      body += section('SLA', kv([
        [L.response, esc(nums.sla_response_business_days + ' ' + L.businessDays)],
        [L.review, esc(nums.sla_review_business_days + ' ' + L.businessDays)],
        [L.timeline, val(com.timeline_note)],
        [L.contact, val(com.developer_contact || m.agency_whatsapp)]
      ]));
      body += section(L.deliverables, table([L.code, L.title], deliverableRows));
      body += section(L.milestones, table([L.stage, L.title, L.target, L.status], milestoneRows));
      body += section(L.generalTerms, '<ol class="terms-list">' + (en ? [
        'Response time means the first substantive reply on business days, not a guaranteed resolution time; resolution depends on the issue and is communicated through the client portal.',
        'The clock pauses while waiting for information, materials, access, or approval from the Second Party.',
        'This SLA does not cover outages of third-party services, force majeure, or changes made by parties other than the First Party without written agreement.',
        'Escalation is submitted through the client portal or the studio contact stated in this document, quoting the project name and document number.',
        'This SLA applies from proposal approval until handover (BAST) and the end of any warranty period recorded in the BAST.'
      ] : [
        'Waktu respons berarti balasan substantif pertama pada hari kerja, bukan jaminan waktu penyelesaian; penyelesaian bergantung pada jenis kendala dan dikomunikasikan melalui portal klien.',
        'Perhitungan waktu berhenti sementara selama menunggu informasi, materi, akses, atau persetujuan dari Pihak Kedua.',
        'SLA ini tidak mencakup gangguan layanan pihak ketiga, keadaan kahar (force majeure), atau perubahan yang dilakukan pihak selain Pihak Pertama tanpa persetujuan tertulis.',
        'Eskalasi disampaikan melalui portal klien atau kontak studio yang tercantum dalam dokumen ini, dengan menyebut nama proyek dan nomor dokumen.',
        'SLA ini berlaku sejak proposal disetujui sampai serah terima (BAST) dan berakhirnya masa garansi yang tercatat pada BAST.'
      ]).map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>');
      body += section(L.terms, renderPaymentTermsHtml(com.payment_terms || '', en ? 'en' : 'id'));
    } else if (k === 'bast') {
      const p = statePayload('bast');
      const items = list((cfg.checklists || {}).bast).concat(addonChecklistItems(cfg.addon_offer, en));
      const checks = Array.isArray(p.checks) ? p.checks : [];
      warn(!docText(p.receiverName) || !docText(p.receiverRole), L.warnReceiver);
      warn(!items.length || checks.length < items.length || !checks.every(Boolean), L.warnChecks);
      warn(sigLine('bast') === L.notSigned, L.warnBastSig);
      warn(!deliverables.length && !shared.length, L.warnDeliverables);
      const warranty = items.filter(x => /garansi|warranty|dukungan|support/i.test(x));
      body += section(L.receiverParty, kv([
        [L.receiver, val(p.receiverName)], [L.role, val(p.receiverRole)],
        [L.email, val(p.receiverEmail || m.client_email)],
        [L.receivedAccess, val(p.storeUrl)],
        [L.signature, esc(sigLine('bast'))]
      ]));
      body += section(L.handoverItems, table([L.checklistItem, L.status],
        items.map((item, i) => [esc(item), esc(checks[i] ? L.checked : L.unchecked)])));
      body += section(L.deliverables, table([L.code, L.title], deliverableRows));
      if (warranty.length) body += section(L.warranty, ul(warranty));
      body += section(L.acceptance, '<p class="print-doc-statement">' + esc(en
        ? 'By signing this report, the Second Party states that the deliverables listed above have been received and checked, and accepts the handover as recorded in this document. Any warranty applies as stated in the handover checklist. This document may be stamped with duty (materai) if required by the parties.'
        : 'Dengan menandatangani berita acara ini, Pihak Kedua menyatakan hasil pekerjaan yang tercantum di atas telah diterima dan diperiksa, serta menerima serah terima sebagaimana tercatat dalam dokumen ini. Garansi berlaku sebagaimana tercantum pada daftar periksa serah terima. Dokumen ini dapat dibubuhi materai apabila diperlukan para pihak.') + '</p>');
    } else if (k === 'uat') {
      const p = statePayload('uat');
      const chk = cfg.checklists || {};
      const designCfg = Array.isArray(chk.uat_design) ? chk.uat_design : [];
      const casesCfg = Array.isArray(chk.uat_cases) ? chk.uat_cases : [];
      const design = Array.isArray(p.design) ? p.design : [];
      const cases = Array.isArray(p.cases) ? p.cases : [];
      warn(!docText(p.testerName), L.warnTester);
      warn(!casesCfg.length || cases.length < casesCfg.length || !cases.every(x => String(x.status || '').toUpperCase() === 'PASS'), L.warnCases);
      warn(sigLine('uat') === L.notSigned, L.warnUatSig);
      const mergeRows = (defs, vals) => defs.map((d, i) => {
        const v = vals.find(x => x && x.id === d.id) || vals[i] || {};
        return [esc(docText(d.id) || '-'), esc(docText(d.label) || '-'),
          esc(translateStatusLabel(v.status || '-')), esc(docText(v.note) || '-')];
      });
      body += section(L.testerData, kv([
        [L.tester, val(p.testerName)], [L.email, val(p.testerEmail || m.client_email)],
        [L.signature, esc(sigLine('uat'))]
      ]));
      body += section(L.design, table([en ? 'Code' : 'Kode', L.title, L.result, L.notes], mergeRows(designCfg, design)));
      body += section(L.cases, table([en ? 'Code' : 'Kode', L.title, L.result, L.notes], mergeRows(casesCfg, cases)));
      const uatAllPass = casesCfg.length > 0 && cases.length >= casesCfg.length &&
        cases.every(x => String(x.status || '').toUpperCase() === 'PASS');
      body += section(L.acceptance, '<p class="print-doc-statement">' + esc(uatAllPass
        ? (en ? 'Based on the test results above, the work is accepted as meeting the agreed test cases. Items outside the test cases above follow the proposal scope and change-request process.'
              : 'Berdasarkan hasil pengujian di atas, hasil pekerjaan dinyatakan diterima dan memenuhi kasus uji yang disepakati. Hal di luar kasus uji di atas mengikuti ruang lingkup proposal dan proses permintaan perubahan.')
        : (en ? 'The work is not yet declared accepted because not all test cases have passed. Fixes follow the notes above and will be retested.'
              : 'Hasil pekerjaan belum dinyatakan diterima karena belum semua kasus uji dinyatakan lulus. Perbaikan mengikuti catatan di atas dan akan diuji ulang.')) + '</p>');
    } else if (k === 'onesheet') {
      // Ringkasan satu halaman untuk klien (fase 2): pekerjaan selesai,
      // tautan live, akhir garansi, cara menghubungi. Hanya dari data
      // tercatat; live/garansi kosong = peringatan + gerbang memblokir.
      const liveUrl = docText(m.live_url || m.liveUrl ||
        ((m.milestones && m.milestones.urls) || {}).live || cfg.live_url ||
        statePayload('bast').storeUrl);
      const warrantyEnd = docText(m.warranty_end_date || m.warrantyEnd || cfg.warranty_end_date);
      const warrantyNa = !warrantyEnd && Boolean(m.warranty_na ||
        normalizeRenewalNa(cfg.renewal_na, cfg).warranty);
      warn(!liveUrl, L.warnLive);
      warn(!warrantyEnd && !warrantyNa, L.warnWarranty);
      const donePhases = phases.filter(ph => ph && ph.enabled !== false &&
        String(ph.status || '').toUpperCase() === 'DONE')
        .map(ph => docText(ph.title)).filter(Boolean);
      const workItems = deliverables.map(d => d.name).concat(shared);
      body += '<p class="print-doc-intro">' + esc(en
        ? 'One page to keep: what was done, where to open it, how long the warranty runs, and how to reach us.'
        : 'Satu halaman untuk disimpan: pekerjaan yang sudah dikerjakan, tautan live-nya, masa garansi sampai kapan, dan cara menghubungi kami.') + '</p>';
      body += section(L.workDone, ul(workItems.length ? workItems : donePhases));
      body += section(L.liveLink + ' & ' + L.warranty + ' & ' + L.contactUs, kv([
        [L.liveLink, liveUrl
          ? '<a href="' + esc(liveUrl) + '">' + esc(liveUrl) + '</a>' : val('')],
        [L.warrantyUntil, esc(warrantyNa
          ? L.notApplicable
          : docDate(warrantyEnd, en))],
        [L.status, esc(L.handedOver)],
        [L.contact, val(com.developer_contact || m.agency_whatsapp)],
        [L.email, val('x@sigitadi.id')]
      ]));
      body += '<p class="print-doc-note">' + esc(en
        ? 'Warranty covers fixes for issues in the delivered work until the date above; new features follow a written change request.'
        : 'Garansi mencakup perbaikan kendala pada hasil pekerjaan yang diserahkan sampai tanggal di atas; fitur baru mengikuti permintaan perubahan tertulis.') + '</p>';
    } else {
      warn(!phases.length, L.warnMilestones);
      const paidTotal = invoices.filter(x => String(x.status || '').toUpperCase() === 'PAID')
        .reduce((s, x) => s + invoiceTotals(x).total, 0);
      const openTotal = invoices.filter(x => ['PAID', 'VOID'].indexOf(String(x.status || '').toUpperCase()) < 0)
        .reduce((s, x) => s + invoiceTotals(x).total, 0);
      const nextPhase = phases.find(ph => ph && ph.enabled !== false &&
        String(ph.status || '').toUpperCase() !== 'DONE');
      body += section(L.commercial, kv([
        [L.price, esc(formatPriceDisplay(com.package_price))], [L.schedule, val(com.dp_percent)],
        [L.timeline, val(com.timeline_note)], [L.paid, esc(formatIdr(paidTotal))],
        [L.remaining, esc(formatIdr(openTotal))], [L.updated, esc(docDate(m.updated_at, en))],
        [L.nextStep, nextPhase
          ? esc([docText(nextPhase.phase), docText(nextPhase.title),
              docText(nextPhase.target_date) ? (en ? 'target ' : 'target ') + docDate(nextPhase.target_date, en) : '']
              .filter(Boolean).join(' · '))
          : esc(en ? 'All recorded stages are complete.' : 'Seluruh tahapan yang tercatat telah selesai.')]
      ]) + terbilangLine(openTotal, L.inWordsRemaining));
      body += '<p class="print-doc-note">' + esc(en
        ? 'This summary reflects the project data recorded in the client portal as of the issue date of this document.'
        : 'Ringkasan ini mencerminkan data proyek yang tercatat di portal klien per tanggal dokumen ini diterbitkan.') + '</p>';
      body += section(L.milestones, table([L.stage, L.title, L.target, L.status], milestoneRows));
      body += section(L.deliverables, table([L.code, L.title], deliverableRows));
      body += section(L.invoices, table([L.docNo, L.title, L.due, L.total, L.status],
        invoices.map(x => [esc(docText(x.invoice_no) || '-'), esc(docText(x.title) || '-'),
          esc(docDate(x.due_date, en)), '<span class="print-doc-num">' + esc(formatIdr(invoiceTotals(x).total)) + '</span>',
          esc(translateStatusLabel(x.status || '-'))])));
      const rev = m.review_status || {};
      const revRows = Object.keys(rev).map(page => [esc(page), esc(translateStatusLabel((rev[page] && rev[page].status) || '-')),
        esc(docDate(rev[page] && rev[page].updated_at, en))]);
      body += section(L.reviewStatus, table([L.page, L.status, L.updated], revRows));
      const notes = Array.isArray(m.margin_notes) ? m.margin_notes : (Array.isArray(cfg.margin_notes) ? cfg.margin_notes : []);
      body += section(L.fieldNotes, ul(notes.map(n => '[' + docText(n.tag || 'CATATAN') + '] ' + docText(n.text))));
      const assets = Array.isArray(m.assets) ? m.assets : [];
      body += section(L.assets, ul(assets.map(a => docText(a.file_name || a.name))));
    }
    const studioName = agency;
    const propP = statePayload('proposal');
    const bastP = statePayload('bast');
    const uatP = statePayload('uat');
    const clientSigner = k === 'bast'
      ? { name: docText(bastP.receiverName) || client, role: docText(bastP.receiverRole), org: brand }
      : k === 'uat'
        ? { name: docText(uatP.testerName) || client, role: en ? 'Tester' : 'Penguji', org: brand }
        : { name: docText(propP.picName) || client, role: docText(propP.picRole), org: docText(propP.company) || brand };
    const sigStatus = sigLine(k === 'sla' ? 'proposal' : k);
    const sigBlock = (partyLabel, name, roleLine, statusLine, stampUri) =>
      '<div class="print-doc-sig">' +
        '<div class="print-doc-sig-party">' + esc(partyLabel) + '</div>' +
        (roleLine ? '<div class="print-doc-note">' + esc(roleLine) + '</div>' : '') +
        '<div class="print-doc-sig-space' + (stampUri ? ' has-stamp' : '') + '">' +
          (stampUri ? '<img class="print-doc-sig-stamp" src="' + stampUri + '" alt="' + esc(name || '') + '">' : '') +
        '</div>' +
        '<div class="print-doc-sig-name">' + esc(name || '-') + '</div>' +
        (statusLine ? '<div class="print-doc-note">' + esc(statusLine) + '</div>' : '') +
      '</div>';
    let signatures = '';
    if (k === 'invoice') {
      signatures = '<div class="print-doc-signatures is-single">' +
        sigBlock(L.issuedBy + ':', signerName, signerRole, '', STUDIO_SEAL_DATA_URI) + '</div>';
    } else if (k === 'kwitansi') {
      signatures = '<div class="print-doc-signatures is-single">' +
        sigBlock(L.receivedBy + ',', signerName, signerRole, '', STUDIO_SEAL_DATA_URI) + '</div>';
    } else if (k === 'summary' || k === 'onesheet') {
      signatures = '<div class="print-doc-signatures is-single">' +
        sigBlock(L.preparedBy + ':', signerName, signerRole, '', STUDIO_SEAL_DATA_URI) + '</div>';
    } else {
      signatures = '<div class="print-doc-sign-date">' + esc(L.signDate) + ': ' + esc(today) + '</div>' +
        '<div class="print-doc-signatures">' +
          sigBlock(L.party1, signerName, signerRole, '', STUDIO_SEAL_DATA_URI) +
          sigBlock(L.party2, clientSigner.name,
            [clientSigner.role, clientSigner.org].filter(Boolean).join(', '), sigStatus, '') +
        '</div>';
    }
    const aboutDefaults = {
      id: 'Agency Hub Portal membantu UMKM, profesional, dan organisasi membangun website, aplikasi, otomasi AI, dan sistem digital yang rapi dan terukur.',
      en: 'Agency Hub Portal helps small businesses, professionals, and organizations build websites, applications, AI automation, and digital systems that are tidy and measurable.'
    };
    const aboutText = docText(en ? (m.document_about_en || m.documentAboutEn) : (m.document_about_id || m.documentAboutId)) ||
      (en ? aboutDefaults.en : aboutDefaults.id);
    // Link portofolio hanya sekali di footer: URL di teks tentang (termasuk
    // teks kustom tersimpan) tidak dirender ulang di blok ini; setting
    // tersimpan sendiri tidak diubah.
    const aboutClean = aboutText
      .replace(/\s*(Portofolio|Portfolio):\s*sigitadi\.id\s*[—-]\s*(mulai proyek Anda di|start your project at)\s*agency\.sigitadi\.id\.?/gi, '')
      .replace(/Agency Hub Studio/g, 'Agency Hub Portal')
      .replace(/\s+/g, ' ').trim();
    const aboutBlock = '<aside class="print-doc-about"><div class="print-doc-about-title">' +
      esc(L.aboutStudio) + ' ' + esc(agency) + '</div><p>' + esc(aboutClean) + '</p></aside>';
    // Watermark status: tidak pernah LUNAS/FINAL tanpa data pendukung.
    const invStatus = String((inv && inv.status) || '').toUpperCase();
    const proposalAgreed = Boolean(statePayload('proposal').agreed) || sigLine('proposal') !== L.notSigned;
    let watermarkId = 'DRAFT'; let watermarkEn = 'DRAFT';
    if (k === 'invoice') {
      if (invStatus === 'PAID') { watermarkId = 'LUNAS'; watermarkEn = 'PAID'; }
      else if (invStatus === 'DRAFT' || invStatus === 'VOID') { watermarkId = invStatus; watermarkEn = invStatus; }
      else { watermarkId = 'BELUM LUNAS'; watermarkEn = 'UNPAID'; }
    } else if (k === 'kwitansi') {
      if (invStatus === 'PAID') { watermarkId = 'LUNAS'; watermarkEn = 'PAID'; }
    } else if (k === 'proposal' || k === 'sla') {
      if (proposalAgreed) { watermarkId = 'FINAL'; watermarkEn = 'FINAL'; }
    } else if (k === 'bast') {
      if (sigLine('bast') !== L.notSigned) { watermarkId = 'FINAL'; watermarkEn = 'FINAL'; }
    } else if (k === 'uat') {
      const uatCases = Array.isArray(statePayload('uat').cases) ? statePayload('uat').cases : [];
      if (sigLine('uat') !== L.notSigned && uatCases.length && uatCases.every(x => String(x.status || '').toUpperCase() === 'PASS')) {
        watermarkId = 'FINAL'; watermarkEn = 'FINAL';
      }
    } else if (k === 'summary') { watermarkId = 'FINAL'; watermarkEn = 'FINAL'; }
    else if (k === 'onesheet') {
      const liveOk = docText(m.live_url || m.liveUrl || ((m.milestones && m.milestones.urls) || {}).live || cfg.live_url || statePayload('bast').storeUrl);
      const warrOk = docText(m.warranty_end_date || m.warrantyEnd || cfg.warranty_end_date) ||
        (m.warranty_na || normalizeRenewalNa(cfg.renewal_na, cfg).warranty
          ? 'na' : '');
      if (liveOk && warrOk) { watermarkId = 'FINAL'; watermarkEn = 'FINAL'; }
    }
    const watermark = en ? watermarkEn : watermarkId;
    const statusLabelId = watermarkId;
    const statusLabelEn = watermarkEn;
    // Token verifikasi acak (unguessable); backend hanya menyimpan hash-nya
    // saat PDF diterbitkan, jadi nomor dokumen saja tidak bisa ditebak/dienumerasi.
    const verifyToken = docText(m.verify_token || m.verifyToken) || (() => {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
      let out = '';
      try {
        const buf = new Uint8Array(24);
        (global.crypto || window.crypto).getRandomValues(buf);
        buf.forEach(b => { out += chars[b % chars.length]; });
      } catch (e) {
        for (let i = 0; i < 24; i++) out += chars[Math.floor(Math.random() * chars.length)];
      }
      return out;
    })();
    const verifyUrl = 'https://agency.sigitadi.id/?verify=' + verifyToken;
    let qrImg = '';
    try {
      const qrFn = global.qrcode || (typeof qrcode !== 'undefined' ? qrcode : null);
      if (qrFn) {
        const qr = qrFn(0, 'M');
        qr.addData(verifyUrl);
        qr.make();
        qrImg = qr.createImgTag(4, 8).replace('<img ', '<img class="print-doc-qr" width="96" height="96" alt="QR" ');
      }
    } catch (e) { qrImg = ''; }
    const verifyBlock = '<aside class="print-doc-verify">' + qrImg +
      '<div class="print-doc-verify-main"><div class="print-doc-verify-title">' + esc(L.verifyTitle) + '</div>' +
      '<p>' + esc(L.verifyHint) + '</p>' +
      '<p><a href="' + esc(verifyUrl) + '">' + esc(verifyUrl) + '</a></p>' +
      '<p class="print-doc-note">' + esc(L.docNo) + ': <strong>' + esc(docNo) + '</strong> · ' + esc(L.status) + ': ' + esc(watermark) + '</p></div></aside>';
    const title = L[k];
    // Nama file memuat nama proyek secara jelas agar gampang dicari di Drive:
    // Proposal-SA-PROP-003-XII-2026-<Nama-Proyek>-vN.pdf (versi ditambah backend).
    const projectName = brand || client || projectId || 'Proyek';
    const kindFileLabel = { proposal: 'Proposal', invoice: 'Invoice', kwitansi: 'Kwitansi',
      sla: 'SLA', bast: 'BAST', summary: 'Ringkasan-Progres', onesheet: 'Ringkasan-Satu-Halaman', uat: 'Persetujuan-UAT' }[k] || 'Dokumen';
    const filename = (kindFileLabel + '-' + docSlug(docNo) + '-' +
      docSlug(projectName).slice(0, 48).replace(/-+$/, '')).slice(0, 120).replace(/-+$/, '');
    // Stempel status satu posisi/ukuran/warna di semua jenis (6.2):
    // invoice/kwitansi sudah punya stempel status bayar; jenis lain
    // memakai stempel FINAL/DRAF yang sama di kop kanan.
    if (!stamp) {
      const stampCls2 = watermarkId === 'FINAL' ? '' : ' is-neutral';
      stamp = '<div class="print-doc-stamp' + stampCls2 + '">' + esc(watermark) + '</div>';
    }
    const wmClass = (watermarkId === 'LUNAS' ? ' is-paid'
      : ((watermarkId === 'BELUM LUNAS' || watermarkId === 'VOID') ? ' is-unpaid' : '')) +
      // Watermark ~setengah halaman proporsional: ukuran mengikuti
      // panjang kata supaya lebar diagonalnya seragam antar status.
      (watermark.length <= 4 ? ' wm-xl' : watermark.length <= 5 ? ' wm-lg'
        : watermark.length <= 6 ? ' wm-md' : ' wm-long');
    const html =
      '<article class="print-doc" data-doc-kind="' + esc(k) +
        '" data-template-version="' + esc(DOC_TEMPLATE_VERSION) + '">' +
        '<div class="print-doc-watermark' + wmClass + '" aria-hidden="true">' + esc(watermark) + '</div>' +
        '<header class="print-doc-head">' +
          '<img class="print-doc-logo" src="' + PRINT_DOC_LOGO_DATA_URI + '" alt="" width="56" height="56">' +
          '<div class="print-doc-head-main"><div class="print-doc-agency">' + esc(agency) + '</div>' +
            '<h1>' + esc(title) + '</h1><div class="print-doc-project-name">' + esc(projectName) + '</div></div>' +
          '<div class="print-doc-head-meta">' + stamp + '</div>' +
        '</header>' +
        '<section class="print-doc-identity">' + identityTable([
          [L.docNo, '<strong>' + esc(docNo) + '</strong>'],
          [L.date, esc(today)],
          [L.client, val(client)], [L.brand, val(brand)],
          [L.project, esc(projectName) + (projectId ? ' (' + esc(projectId) + ')' : '')],
          [L.picStudio, val(signerName)],
          [L.status, esc(watermark)],
          // Ringkasan satu halaman: kontak ada di bagiannya sendiri,
          // tidak didobel di identitas supaya benar-benar satu halaman.
          k === 'onesheet' ? null : [L.email, val(m.client_email || m.clientEmail)],
          k === 'onesheet' ? null : [L.studio, val(studioName)],
          k === 'onesheet' ? null : [L.contact, val(com.developer_contact || m.agency_whatsapp)],
          sowReference && sowReference !== docNo
            ? [L.sowReference, val(sowReference)] : null
        ]) + '</section>' + body + signatures + verifyBlock + aboutBlock +
        '<footer class="print-doc-footer">' +
          '<div class="print-doc-footer-line print-doc-footer-main"><span>' + esc(docNo) + '</span>' +
            '<span>' + esc(projectName) + (projectId ? ' (' + esc(projectId) + ')' : '') + '</span>' +
            '<span>' + esc(L.status) + ': ' + esc(watermark) + '</span></div>' +
          '<div class="print-doc-footer-line"><span>' + esc(L.issuedBy) + ' ' + esc(agency) + '</span>' +
            '<span>' + esc(L.portfolio) + ': <a href="https://sigitadi.id">sigitadi.id</a></span>' +
            '<span><a href="https://agency.sigitadi.id">agency.sigitadi.id</a></span></div>' +
          '<div class="print-doc-footer-line print-doc-footer-note"><span>' + esc(L.footer) + '</span>' +
            '<span>' + esc(L.printDate) + ' ' + esc(today) + '</span>' +
            '<span>' + esc(L.verifyTitle) + ': ' + esc(docNo) + '</span>' +
            '<span>' + esc(L.templateVersion) + ' ' + esc(DOC_TEMPLATE_VERSION) + '</span></div>' +
        '</footer>' +
      '</article>';
    return {
      kind: k, title: title, docNo: docNo, filename: filename, projectName: projectName,
      verifyToken: verifyToken, verifyUrl: verifyUrl,
      statusLabel: statusLabelId, statusLabelEn: statusLabelEn, watermark: watermark,
      folder: PRINT_DOC_FOLDER[k], page: PRINT_DOC_PAGE[k],
      warnings: warnings, html: html,
      templateVersion: DOC_TEMPLATE_VERSION, standardVersion: DOC_STANDARD_VERSION,
      standaloneHtml: buildStandalonePrintHtml(title, html,
        { en: en, docNo: docNo, projectName: projectName })
    };
  }
  function buildStandalonePrintHtml(title, bodyHtml, opts) {
    const o = opts || {};
    const cssPage = (s2) => String(s2 || '').replace(/["\\]/g, ' ').slice(0, 90);
    const pageLabel = o.en ? 'Page ' : 'Halaman ';
    const pageOf = o.en ? ' of ' : ' dari ';
    const css = [
      // Footer tiap halaman + nomor halaman x/y (rencana 6.2): halaman
      // lepas tetap dikenali dari nomor dokumen + nama proyeknya.
      '@page{size:A4;margin:14mm 12mm 18mm;' +
        '@bottom-left{content:"' + cssPage(o.docNo) +
          (o.projectName ? ' · ' + cssPage(o.projectName) : '') +
          '";font-family:Arial,Helvetica,sans-serif;font-size:8pt;color:#5A4E42}' +
        '@bottom-right{content:"' + pageLabel + '" counter(page) "' + pageOf +
          '" counter(pages);font-family:Arial,Helvetica,sans-serif;font-size:8pt;color:#5A4E42}}',
      // Satu layout tetap A4 (r185): ukuran pt/px tetap, tanpa unit
      // viewport dan tanpa media lebar layar, supaya pratinjau lembar
      // A4, cetak browser, dan PDF Drive menghasilkan susunan sama.
      'body{font-family:Arial,Helvetica,sans-serif;color:#1B1712;font-size:11pt;line-height:1.45;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
      '.print-doc{position:relative;overflow:hidden;box-sizing:border-box;width:100%}' +
      '.print-doc-head{display:flex;flex-wrap:nowrap;gap:14px;align-items:flex-start;border-bottom:2px solid #1B1712;padding-bottom:10px;margin-bottom:14px;break-inside:avoid;page-break-inside:avoid}',
      '.print-doc-logo{width:56px;height:56px;flex:none}.print-doc-head-main{flex:1;min-width:0}.print-doc-agency{font-size:18pt;font-weight:700}',
      '.print-doc h1,.print-doc h2{font-family:Arial,Helvetica,sans-serif}',
      '.print-doc h1{font-size:16pt;margin:4px 0 0;overflow-wrap:anywhere}.print-doc-project-name{font-size:13pt;font-weight:700;color:#7C4A12;margin-top:2px;overflow-wrap:anywhere}.print-doc h2{font-size:12pt;margin:13px 0 6px;break-after:avoid;page-break-after:avoid}',
      '.print-doc-head-meta{text-align:right;font-size:9.5pt;flex-shrink:0}.print-doc-note{color:#5A4E42;font-size:9pt}',
      '.print-doc-links{font-size:9.5pt;margin-top:2px}.print-doc a{color:#7C4A12;text-decoration:underline}',
      '.print-doc-about{border-top:1px solid #C8BFB3;margin-top:14px;padding-top:8px;font-size:9.5pt;color:#5A4E42;break-inside:avoid;page-break-inside:avoid}',
      '.print-doc-about-title{font-weight:700;color:#1B1712;margin-bottom:3px}.print-doc-about p{margin:0}',
      '.print-doc-watermark{position:absolute;top:122mm;left:0;right:0;text-align:center;font-size:96pt;font-weight:800;letter-spacing:6px;line-height:1;white-space:nowrap;color:rgba(150,108,52,0.11);transform:rotate(-24deg);z-index:3;pointer-events:none}',
      '.print-doc-watermark.wm-xl{font-size:108pt}.print-doc-watermark.wm-md{font-size:84pt}.print-doc-watermark.wm-long{font-size:60pt;letter-spacing:4px}',
      '.print-doc-watermark.is-paid{color:rgba(22,101,52,0.10)}.print-doc-watermark.is-unpaid{color:rgba(154,52,18,0.11)}',
      '.print-doc-safety{border:1.5px solid #9A3412;background:#FFF7ED;padding:10px 12px;margin:14px 0;break-inside:avoid;page-break-inside:avoid}',
      '.print-doc-safety-title{font-weight:800;color:#9A3412;margin-bottom:3px}.print-doc-safety p{margin:0}',
      '.print-doc-verify{display:flex;flex-wrap:nowrap;gap:14px;border:1px solid #C8BFB3;background:#FAF6EC;padding:10px 12px;margin-top:14px;break-inside:avoid;page-break-inside:avoid;font-size:9.5pt}',
      '.print-doc-qr{width:96px;height:96px;flex:none}.print-doc-verify-main{flex:1;min-width:0}.print-doc-verify-title{font-weight:700;margin-bottom:3px}.print-doc-verify p{margin:0 0 4px;overflow-wrap:anywhere}',
      '.print-doc-kv,.print-doc-table{width:100%;border-collapse:collapse;margin:4px 0 10px}',
      '.print-doc-kv th,.print-doc-kv td,.print-doc-table th,.print-doc-table td{border:1px solid #C8BFB3;padding:6px 8px;text-align:left;vertical-align:top}',
      '.print-doc-kv th{width:28%;background:#FAF6EC}.print-doc-table th{background:#EFE6D5}',
      '.print-doc-table thead{display:table-header-group}.print-doc-table tr,.print-doc-kv tr{break-inside:avoid;page-break-inside:avoid}',
      '.print-doc-identity{break-inside:avoid;page-break-inside:avoid}.print-doc p{orphans:3;widows:3}',
      '.print-doc-list{margin:4px 0 10px;padding-left:20px}.print-doc-list li{margin:3px 0}',
      '.print-doc-stamp{display:inline-block;margin-top:8px;border:2px solid #166534;border-radius:3px;color:#166534;background:#F0FDF4;padding:4px 12px;font-size:9.5pt;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;transform:rotate(-3deg);text-align:center;line-height:1.25}',
      '.print-doc-stamp span{display:block;font-size:7.5pt;font-weight:700;letter-spacing:0.03em;margin-top:1px}',
      '.print-doc-stamp.is-unpaid{border-color:#9A3412;color:#9A3412;background:#FFF7ED}',
      '.print-doc-stamp.is-verifying{border-color:#B45309;color:#B45309;background:#FFFBEB}',
      '.print-doc-stamp.is-neutral{border-color:#5A4E42;color:#5A4E42;background:#FAF6EC}',
      '.print-doc-signatures{display:flex;flex-wrap:nowrap;gap:48px;margin-top:16px;break-inside:avoid;page-break-inside:avoid}.print-doc-signatures>div{flex:1;min-width:0}',
      '.print-doc-sig-space{height:64px;border-bottom:1px solid #1B1712;margin-bottom:6px;display:flex;align-items:flex-end}',
      '.print-doc-sig-stamp{display:block;max-height:62px;width:auto;max-width:100%;object-fit:contain;margin-bottom:2px}',
      '.print-doc-footer{border-top:2px solid #1B1712;margin-top:14px;padding-top:7px;font-size:8.5pt;color:#5A4E42;break-inside:avoid;page-break-inside:avoid}',
      '.print-doc-footer-line{display:flex;flex-wrap:wrap;gap:4px 10px;line-height:1.5}',
      '.print-doc-footer-main{font-weight:700;color:#1B1712;font-size:9pt}',
      '.print-doc-footer-note{color:#8A7B68;font-size:8pt}',
      '.print-doc-statement{border-left:3px solid #7C4A12;background:#FAF6EC;padding:9px 12px;margin:10px 0;break-inside:avoid;page-break-inside:avoid}',
      '.print-doc-sign-date{text-align:right;margin-top:16px;font-size:10pt;break-after:avoid;page-break-after:avoid}',
      '.print-doc-sig-party{font-weight:700}.print-doc-sig-name{font-weight:800;text-decoration:underline}',
      '.print-doc-signatures.is-single{justify-content:flex-end}.print-doc-signatures.is-single>div{flex:0 1 46%}',
      '.terms-list{margin:4px 0 10px;padding-left:20px}.terms-para{margin:4px 0}',
      // Standar fase 4: total+terbilang tidak terbelah, angka rata
      // kanan, terbilang satu baris miring kecil di bawah total.
      '.print-doc-totals{break-inside:avoid;page-break-inside:avoid}.print-doc-totals .print-doc-kv td{text-align:right}',
      '.print-doc-num{display:block;text-align:right;white-space:nowrap}',
      '.print-doc-terbilang{font-size:9.5pt;color:#5A4E42;margin:2px 0 10px;overflow-wrap:anywhere}',
      '.print-doc-identity-table th{width:16%}.print-doc-identity-table td{width:34%}',
      '.print-doc[data-doc-kind="onesheet"]{font-size:10pt;line-height:1.38}' +
      '.print-doc[data-doc-kind="onesheet"] h2{margin:9px 0 4px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-kv th,.print-doc[data-doc-kind="onesheet"] .print-doc-kv td{padding:4px 7px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-sig-space{height:44px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-sig-stamp{max-height:42px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-qr{width:76px;height:76px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-verify{margin-top:10px;padding:8px 10px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-about{margin-top:9px;padding-top:6px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-footer{margin-top:9px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-signatures{margin-top:10px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-about{font-size:8.5pt}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-footer{font-size:7.5pt}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-logo{width:44px;height:44px}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-agency{font-size:16pt}' +
      '.print-doc[data-doc-kind="onesheet"] h1{font-size:14pt}' +
      '.print-doc[data-doc-kind="onesheet"] .print-doc-head{padding-bottom:7px;margin-bottom:9px}',
      '.print-doc-kv td,.print-doc-table td{overflow-wrap:anywhere}',
      '.print-doc-sig-name{overflow-wrap:anywhere}'
    ].join('\n');
    return '<!doctype html><html lang="' + (o.en ? 'en' : 'id') +
      '"><head><meta charset="utf-8">' +
      '<meta name="agency-template-version" content="' + escapeHtml(DOC_TEMPLATE_VERSION) + '">' +
      '<title>' + escapeHtml(title || 'Dokumen') +
      '</title><style>' + css + '</style></head><body>' + String(bodyHtml || '') + '</body></html>';
  }
  let currentPrintDoc = null;
  let printPreviewZoomActual = false;
  // Pratinjau = lembar A4 yang sama persis dengan hasil cetak/PDF
  // Drive (r185): dokumen standalone dirender di iframe selebar
  // 210mm dengan margin cetak 14/12/18mm, lalu diskalakan utuh ke
  // lebar modal. Layout tidak menyesuaikan viewport; di ponsel
  // lembar mengecil proporsional dan tombol Ukuran Asli membuka
  // skala 100% dengan geser samping untuk membaca detail.
  // Garis batas halaman digambar tiap 265mm isi (297-14-18).
  function printPreviewHtml(doc) {
    const sheetCss = '<style>@media screen{' +
      'html{background:#E7DCC8}body{margin:0;padding:16px 0 24px}' +
      '.print-doc{width:210mm;min-height:297mm;margin:0 auto;background:#fff;' +
      'padding:14mm 12mm 18mm;box-shadow:0 2px 14px rgba(27,23,18,0.25);' +
      'background-image:repeating-linear-gradient(to bottom,transparent 0,' +
      'transparent calc(265mm - 1px),#C8BFB3 calc(265mm - 1px),#C8BFB3 265mm);' +
      'background-size:100% 265mm;background-position:0 14mm}' +
      '.print-doc-watermark{top:136mm}}</style>';
    const html = String(doc.standaloneHtml || '');
    return html.indexOf('</head>') >= 0
      ? html.replace('</head>', sheetCss + '</head>')
      : html;
  }
  function fitPrintPreview() {
    const viewport = document.getElementById('print-preview-viewport');
    const scaler = document.getElementById('print-preview-scaler');
    const frame = document.getElementById('print-preview-frame');
    if (!viewport || !scaler || !frame) return;
    const sheetW = 794; // 210mm pada 96dpi
    let sheetH = 1123; // 297mm
    try {
      const body = frame.contentDocument && frame.contentDocument.body;
      if (body) sheetH = Math.max(sheetH, body.scrollHeight);
    } catch (e) { /* iframe belum siap */ }
    frame.style.width = sheetW + 'px';
    frame.style.height = sheetH + 'px';
    const avail = viewport.clientWidth || sheetW;
    const scale = printPreviewZoomActual ? 1 : Math.min(1, avail / sheetW);
    scaler.style.width = Math.round(sheetW * scale) + 'px';
    scaler.style.height = Math.round(sheetH * scale) + 'px';
    frame.style.transform = 'scale(' + scale + ')';
    viewport.classList.toggle('is-actual', printPreviewZoomActual);
  }
  function printCurrentDocument() {
    const doc = currentPrintDoc;
    const frame = document.getElementById('print-preview-frame');
    // Cetak dari iframe dokumen: HTML+CSS yang sama persis dengan
    // PDF Drive, termasuk @page A4 dan footer nomor halaman.
    if (doc && frame && frame.contentWindow) {
      try {
        if (frame.contentDocument) frame.contentDocument.title = doc.filename || doc.title;
        frame.contentWindow.focus();
        frame.contentWindow.print();
        return;
      } catch (e) { /* jatuh ke cetak modal di bawah */ }
    }
    // Cadangan: cetak isi dokumen langsung dari modal, lalu
    // pulihkan pratinjau lembar A4 sesudah dialog cetak selesai.
    const sheetEl = document.getElementById('project-summary-sheet');
    if (doc && sheetEl) {
      sheetEl.innerHTML = doc.html;
      const restore = () => {
        window.removeEventListener('afterprint', restore);
        if (currentPrintDoc === doc) openPrintDocumentPreview(doc);
      };
      window.addEventListener('afterprint', restore);
      setTimeout(restore, 4000);
    }
    runIsolatedPrint('printing-doc', { title: doc && doc.filename });
  }
  function openPrintDocumentPreview(doc) {
    if (!doc || !doc.html) return;
    currentPrintDoc = doc;
    printPreviewZoomActual = false;
    const titleEl = document.getElementById('project-summary-title');
    const metaEl = document.getElementById('project-summary-meta');
    const sheetEl = document.getElementById('project-summary-sheet');
    if (!sheetEl) return;
    const en = global.AgencyHubI18n && typeof global.AgencyHubI18n.getLang === 'function' &&
      global.AgencyHubI18n.getLang() === 'en';
    if (titleEl) titleEl.textContent = (en ? 'Print Preview: ' : 'Pratinjau Dokumen: ') + doc.title;
    if (metaEl) {
      metaEl.innerHTML = '<span class="badge badge-neutral">' + escapeHtml(doc.docNo || '-') + '</span>' +
        (doc.warnings && doc.warnings.length
          ? ' <span class="badge badge-warn">' + escapeHtml(en ? 'Check missing fields' : 'Periksa field kosong') + '</span>' : '');
    }
    const warnHtml = doc.warnings && doc.warnings.length
      ? '<div class="alert alert-warn no-print" role="alert"><strong>' +
        escapeHtml(en ? 'Some fields are still empty:' : 'Ada field yang masih kosong:') + '</strong><ul>' +
        doc.warnings.map(w => '<li>' + escapeHtml(w) + '</li>').join('') + '</ul>' +
        escapeHtml(en ? 'You will be asked to confirm before printing.' : 'Anda akan diminta konfirmasi sebelum mencetak.') + '</div>'
      : '';
    const toolbarHtml = '<div class="print-preview-toolbar no-print">' +
      '<span class="hint">' + escapeHtml(en
        ? 'A4 sheet exactly as printed / PDF. Lines mark page breaks.'
        : 'Lembar A4 persis seperti hasil cetak / PDF. Garis menandai batas halaman.') + '</span>' +
      '<button type="button" class="btn btn-sm" id="btn-print-preview-zoom" aria-pressed="false">' +
      escapeHtml(en ? 'Actual size' : 'Ukuran Asli') + '</button></div>';
    sheetEl.innerHTML = warnHtml + toolbarHtml +
      '<div class="print-preview-viewport" id="print-preview-viewport">' +
      '<div class="print-preview-scaler" id="print-preview-scaler">' +
      '<iframe class="print-preview-frame" id="print-preview-frame" title="' +
      escapeHtml((en ? 'A4 preview: ' : 'Pratinjau A4: ') + doc.title) + '"></iframe>' +
      '</div></div>';
    const frame = document.getElementById('print-preview-frame');
    if (frame) {
      frame.addEventListener('load', fitPrintPreview);
      frame.srcdoc = printPreviewHtml(doc);
    }
    const zoomBtn = document.getElementById('btn-print-preview-zoom');
    if (zoomBtn) {
      zoomBtn.addEventListener('click', () => {
        printPreviewZoomActual = !printPreviewZoomActual;
        zoomBtn.setAttribute('aria-pressed', printPreviewZoomActual ? 'true' : 'false');
        zoomBtn.textContent = printPreviewZoomActual
          ? (en ? 'Fit width' : 'Pas Lebar') : (en ? 'Actual size' : 'Ukuran Asli');
        fitPrintPreview();
      });
    }
    bindPrintPreviewButtons();
    openModalAccessible('project-summary-modal', 'btn-summary-download-pdf');
    setTimeout(fitPrintPreview, 60);
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', () => {
      const modal = document.getElementById('project-summary-modal');
      if (modal && modal.classList.contains('open') && currentPrintDoc) fitPrintPreview();
    });
  }
  function bindPrintPreviewButtons() {
    const btnPdf = document.getElementById('btn-summary-download-pdf');
    if (btnPdf && !btnPdf.dataset.bound) {
      btnPdf.dataset.bound = '1';
      btnPdf.addEventListener('click', () => {
        const doc = currentPrintDoc;
        if (!doc) { runIsolatedPrint('printing-summary'); return; }
        const doPrint = () => printCurrentDocument();
        if (doc.warnings && doc.warnings.length) {
          const en = global.AgencyHubI18n && typeof global.AgencyHubI18n.getLang === 'function' &&
            global.AgencyHubI18n.getLang() === 'en';
          openConfirmModal({
            title: en ? 'Print with empty fields?' : 'Cetak dengan field kosong?',
            desc: (en ? 'Still empty: ' : 'Masih kosong: ') + doc.warnings.join('; ') +
              (en ? '. Empty fields print as "-".' : '. Field kosong tercetak sebagai "-".'),
            okLabel: en ? 'Print anyway' : 'Tetap Cetak',
            onConfirm: doPrint
          });
        } else doPrint();
      });
    }
    const btnClose = document.getElementById('btn-close-summary-modal');
    if (btnClose && !btnClose.dataset.bound) {
      btnClose.dataset.bound = '1';
      btnClose.addEventListener('click', () => closeModalAccessible('project-summary-modal'));
    }
  }
  function appendDocumentWaLines(message, templateText, driveLine, berlaku, portalLine) {
    let msg = String(message || '').trim();
    const tpl = String(templateText || '');
    const drive = String(driveLine || '').trim();
    // Template tersimpan lama bisa kehilangan label link (editor lama
    // membuang label yatim); pulihkan label PDF/portal di baris link
    // telanjang supaya layout tetap persis yang disetujui.
    const driveUrl = (drive.match(/https?:\/\/\S+/) || [''])[0];
    if (drive && driveUrl && msg.split('\n').some(line => line.trim() === driveUrl)) {
      msg = msg.split('\n').map(line => line.trim() === driveUrl ? drive : line).join('\n');
    } else if (drive && !/\{drive\}/i.test(tpl) && msg.indexOf(drive) < 0) {
      msg = msg ? msg + '\n\n' + drive : drive;
    }
    const portal = String(portalLine || '').trim();
    const portalUrl = (portal.match(/https?:\/\/\S+/) || [''])[0];
    if (portal && portalUrl && msg.split('\n').some(line => line.trim() === portalUrl)) {
      msg = msg.split('\n').map(line => line.trim() === portalUrl ? portal : line).join('\n');
    }
    if (berlaku && !/\{berlaku\}/i.test(tpl) && msg.indexOf(String(berlaku).trim()) < 0) {
      msg = msg ? msg + '\n\n' + String(berlaku).trim() : String(berlaku).trim();
    }
    return formatDocumentWaMessage(msg);
  }

  function runIsolatedPrint(bodyClass, opts) {
    if (!bodyClass) return;
    document.body.classList.add(bodyClass);
    const prevTitle = document.title;
    if (opts && opts.title) document.title = String(opts.title);
    let cleaned = false;
    const mql = typeof window.matchMedia === 'function' ? window.matchMedia('print') : null;
    const onMediaChange = (ev) => {
      if (!ev.matches) cleanup();
    };
    const onFocusCleanup = () => {
      setTimeout(cleanup, 300);
    };
    const cleanup = () => {
      if (cleaned) return;
      if (mql && mql.matches) return;
      cleaned = true;
      document.body.classList.remove(bodyClass);
      if (opts && opts.title) document.title = prevTitle;
      window.removeEventListener('afterprint', cleanup);
      window.removeEventListener('focus', onFocusCleanup);
      if (mql && typeof mql.removeEventListener === 'function') mql.removeEventListener('change', onMediaChange);
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    if (mql && typeof mql.addEventListener === 'function') mql.addEventListener('change', onMediaChange);
    window.addEventListener('focus', onFocusCleanup, { once: true });
    setTimeout(() => {
      try {
        window.print();
      } catch (e) {
        cleanup();
      }
    }, 60);
  }

  function openProjectSummaryModal(opts) {
    const o = opts || {};
    const titleEl = document.getElementById('project-summary-title');
    const metaEl = document.getElementById('project-summary-meta');
    const sheetEl = document.getElementById('project-summary-sheet');
    if (!sheetEl) return;

    const isEnLang = global.AgencyHubI18n && typeof global.AgencyHubI18n.getLang === 'function' && global.AgencyHubI18n.getLang() === 'en';
    const agencyName = o.agencyName || (global.AgencyHubConfig && global.AgencyHubConfig.DEFAULT_AGENCY_NAME) || 'Agency Hub Studio';
    const clientName = o.clientName || '-';
    const projectCode = o.projectId || '-';
    const versionText = (o.backendVersion ? ('v' + String(o.backendVersion).replace(/^v/i, '')) : 'v2.0.0') +
      (o.syncVersion ? (' (Rev. #' + String(o.syncVersion) + ')') : '');
    const lastUpdated = o.lastUpdated || '-';
    const printDate = formatPrintTimestamp(isEnLang);

    if (titleEl) {
      titleEl.textContent = isEnLang
        ? 'Print Preview: Project Summary'
        : 'Pratinjau Dokumen Ringkasan';
    }
    if (metaEl) {
      metaEl.innerHTML = '';
    }

    const printHeadHtml =
      '<div class="summary-box summary-print-head">' +
        '<div class="summary-print-top">' +
          '<div>' +
            '<div class="summary-print-studio">' + escapeHtml(agencyName) + '</div>' +
            '<h3>' + escapeHtml(isEnLang ? ('Project Progress Summary - ' + clientName) : ('Ringkasan Progres Proyek - ' + clientName)) + '</h3>' +
          '</div>' +
          '<div class="summary-print-badges">' +
            '<span class="badge badge-dark">' + escapeHtml(isEnLang ? 'Version: ' : 'Versi: ') + escapeHtml(versionText) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="summary-print-meta">' +
          '<span><strong>' + escapeHtml(isEnLang ? 'Client:' : 'Klien:') + '</strong> ' + escapeHtml(clientName) + ' (' + escapeHtml(projectCode) + ')</span>' +
          '<span><strong>' + escapeHtml(isEnLang ? 'Last Progress Update:' : 'Update Progres Terakhir:') + '</strong> ' + escapeHtml(lastUpdated) + '</span>' +
          '<span><strong>' + escapeHtml(isEnLang ? 'PDF Print Date:' : 'Tanggal Cetak PDF:') + '</strong> ' + escapeHtml(printDate) + '</span>' +
        '</div>' +
      '</div>';

    currentPrintDoc = null;
    sheetEl.innerHTML = printHeadHtml + (o.bodyHtml || '');

    bindPrintPreviewButtons();

    openModalAccessible('project-summary-modal', 'btn-summary-download-pdf');
  }

  const DEFAULT_PAYMENT_TERMS_ID = [
    '1. Pembayaran dilakukan sesuai tahapan dan nominal resmi pada halaman Tagihan & Invoice.',
    '2. Pengerjaan proyek dimulai setelah tahap Uang Muka (DP) terverifikasi.',
    '3. Penambahan fitur besar atau perubahan di luar ruang lingkup proposal dicatat melalui halaman Permintaan Perubahan dan disepakati bersama terlebih dahulu.',
    '4. Pelunasan wajib diselesaikan sebelum serah terima akhir (BAST) dan peluncuran resmi.'
  ].join('\n');

  const DEFAULT_PAYMENT_TERMS_EN = [
    '1. Payments follow the official stages and amounts listed on the Invoices & Payments page.',
    '2. Project execution begins once the initial Down Payment (DP) is verified.',
    '3. Major feature additions or changes outside the agreed proposal scope will be logged on the Change Request page and agreed separately.',
    '4. Final balance must be settled prior to final handover (BAST) and official launch.'
  ].join('\n');

  function getDefaultPaymentTerms(lang) {
    const clean = String(lang || '').toLowerCase();
    const isEnLang = clean ? clean === 'en' : Boolean(global.AgencyHubI18n && typeof global.AgencyHubI18n.getLang === 'function' && global.AgencyHubI18n.getLang() === 'en');
    return isEnLang ? DEFAULT_PAYMENT_TERMS_EN : DEFAULT_PAYMENT_TERMS_ID;
  }

  function renderPaymentTermsHtml(rawText, lang) {
    const text = String(rawText || '').trim() || getDefaultPaymentTerms(lang);
    const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (!lines.length) return '';
    const isNumLine = s => /^\d+[\.)]\s+/.test(s);
    const isBulletLine = s => /^[-*•]\s+/.test(s);
    if (lines.every(isNumLine)) {
      return '<ol class="terms-list">' + lines.map(s => '<li>' + escapeHtml(s.replace(/^\d+[\.)]\s+/, '')) + '</li>').join('') + '</ol>';
    }
    if (lines.every(isBulletLine)) {
      return '<ul class="terms-list">' + lines.map(s => '<li>' + escapeHtml(s.replace(/^[-*•]\s+/, '')) + '</li>').join('') + '</ul>';
    }
    return lines.map(s => '<p class="terms-para">' + escapeHtml(s) + '</p>').join('');
  }

  function isProjectPriceAgreed(proj, invoicesOpt) {
    if (!proj || typeof proj !== 'object') return false;
    const com = proj.commercial || {};
    if (com.price_agreement_revoked === true) return false;
    if (com.price_agreed === true) return true;
    if (proj.proposal_agreed_for_contact === true || proj.proposal_finalized === true) return true;
    const revMap = proj.review_status || {};
    const propRev = revMap.proposal && String(revMap.proposal.status || '').toUpperCase();
    if (propRev === 'APPROVED') return true;
    const statesMap = proj.latest_states || {};
    if (statesMap.proposal && String(statesMap.proposal.mode || '').toUpperCase() === 'SUBMIT' && propRev !== 'REVISION_NEEDED') {
      return true;
    }
    const invList = Array.isArray(invoicesOpt) ? invoicesOpt : (Array.isArray(proj.invoices) ? proj.invoices : []);
    if (invList.some(inv => inv && ['UNPAID','VERIFYING','OVERDUE','PAID'].indexOf(String(inv.status || '').toUpperCase()) !== -1)) return true;
    return false;
  }

  function resolveStudioCommercial(com, agencyName, agencyWa) {
    const out = Object.assign({}, com || {});
    const studioWa = String(agencyWa || '').trim();
    const studioName = String(agencyName || '').trim();
    const curWa = String(out.developer_contact || '').trim();
    if ((!curWa || (studioWa && studioWa !== '6281234567890' && curWa === '6281234567890')) && studioWa) {
      out.developer_contact = studioWa;
    }
    if (!String(out.developer_name || '').trim() && studioName) {
      out.developer_name = studioName;
    }
    return out;
  }

  function toDateInputIso(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    let y = 0;
    let m = 0;
    let d = 0;
    const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[\sT])/);
    if (isoMatch) {
      y = Number(isoMatch[1]);
      m = Number(isoMatch[2]);
      d = Number(isoMatch[3]);
    } else {
      const dmMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (!dmMatch) return '';
      d = Number(dmMatch[1]);
      m = Number(dmMatch[2]);
      y = Number(dmMatch[3]);
    }
    if (!y || m < 1 || m > 12 || d < 1 || d > 31) return '';
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return '';
    return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  function formatDdMmYyyy(raw) {
    const iso = toDateInputIso(raw);
    if (!iso) return '';
    const parts = iso.split('-');
    return parts[2] + '/' + parts[1] + '/' + parts[0];
  }

  function formatDateDisplay(raw, emptyFallback) {
    const fallback = emptyFallback !== undefined ? String(emptyFallback) : '-';
    const iso = toDateInputIso(raw);
    if (!iso) {
      const s = String(raw || '').trim();
      return s || fallback;
    }
    const parts = iso.split('-');
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const en = Boolean(global.AgencyHubI18n && typeof global.AgencyHubI18n.getLang === 'function' &&
      global.AgencyHubI18n.getLang() === 'en');
    const fallbackMonths = en
      ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      : ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    let out = d.getDate() + ' ' + fallbackMonths[d.getMonth()] + ' ' + d.getFullYear();
    try {
      out = d.toLocaleDateString(en ? 'en-GB' : 'id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) { }
    return out;
  }

  // --- Magic link WhatsApp: halaman tahap, giliran klien, teks berlaku ---
  const MAGIC_CLIENT_PAGES = ['proposal', 'invoice', 'data', 'revisi', 'uat', 'golive', 'bast'];
  function magicPageForStage(stage) {
    const page = String((stage && stage.page_key) || '').trim().toLowerCase();
    if (MAGIC_CLIENT_PAGES.indexOf(page) >= 0 || page === 'kickoff') return page;
    return 'kickoff';
  }
  function isMagicClientTurn(proj, stage) {
    if (!stage || stage.enabled === false) return false;
    const page = magicPageForStage(stage);
    if (MAGIC_CLIENT_PAGES.indexOf(page) < 0) return false;
    if (String(stage.status || '').toUpperCase() === 'DONE') return false;
    if (proj && proj.active_pages && proj.active_pages[page] === false) return false;
    const rev = proj && proj.review_status && proj.review_status[page];
    const revStatus = String((rev && rev.status) || '').toUpperCase();
    if (revStatus === 'PENDING_REVIEW' || revStatus === 'APPROVED') return false;
    return true;
  }
  function formatDateTimeWib(ms, en) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return '';
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta', day: 'numeric', month: 'numeric', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).formatToParts(new Date(n));
      const get = (type) => (parts.find(x => x.type === type) || {}).value || '';
      const monthsId = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const monthsEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const month = (en ? monthsEn : monthsId)[Number(get('month')) - 1] || '';
      const date = get('day') + ' ' + month + ' ' + get('year');
      return en
        ? date + ' at ' + get('hour') + ':' + get('minute') + ' WIB'
        : date + ' pukul ' + get('hour') + '.' + get('minute') + ' WIB';
    } catch (e) { return ''; }
  }
  function magicExpiryLine(expiresAtMs, en) {
    const when = formatDateTimeWib(expiresAtMs, en);
    if (!when) return '';
    return en
      ? 'The portal link is valid until ' + when + '.'
      : 'Link portalnya berlaku sampai ' + when + ' ya.';
  }
  // Template tersimpan pengembang bisa belum punya {berlaku}; baris masa
  // berlaku tetap ditempel agar klien tahu link-nya kedaluwarsa kapan.
  function appendMagicExpiryLine(message, templateText, berlaku) {
    const msg = String(message || '').trim();
    const line = String(berlaku || '').trim();
    if (!line || /\{berlaku\}/i.test(String(templateText || ''))) return formatWaMessage(msg);
    return formatWaMessage(msg ? msg + '\n\n' + line : line);
  }

  let activeDateInput = null;
  let datePopYear = new Date().getFullYear();
  let datePopMonth = new Date().getMonth();
  let datePickerGlobalBound = false;

  function isDatePickerEn() {
    return Boolean(global.AgencyHubI18n && typeof global.AgencyHubI18n.getLang === 'function' && global.AgencyHubI18n.getLang() === 'en');
  }

  function ensureDatePopoverEl() {
    if (typeof document === 'undefined') return null;
    let pop = document.getElementById('ah-date-popover');
    if (pop) return pop;
    pop = document.createElement('div');
    pop.id = 'ah-date-popover';
    pop.className = 'ah-date-popover no-print hidden';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', isDatePickerEn() ? 'Calendar' : 'Kalender');
    document.body.appendChild(pop);
    return pop;
  }

  function closeDatePopover() {
    if (typeof document === 'undefined') return;
    const pop = document.getElementById('ah-date-popover');
    if (pop) pop.classList.add('hidden');
    activeDateInput = null;
  }

  function positionDatePopover(pop, anchorEl) {
    if (!pop || !anchorEl || typeof anchorEl.getBoundingClientRect !== 'function') return;
    const rect = anchorEl.getBoundingClientRect();
    const popW = 284;
    const estH = 310;
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    let left = rect.left;
    if (left + popW > vw - 8) left = Math.max(8, vw - popW - 8);
    if (left < 8) left = 8;
    let top = rect.bottom + 6;
    if (top + estH > vh - 8 && rect.top > estH + 8) {
      top = Math.max(8, rect.top - estH - 6);
    }
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function setDateInputAndNotify(inp, ddMmYyyy) {
    if (!inp) return;
    inp.value = ddMmYyyy;
    try {
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) { }
  }

  function renderDatePopover() {
    const pop = ensureDatePopoverEl();
    if (!pop || !activeDateInput) return;
    const en = isDatePickerEn();
    const months = en
      ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
      : ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const wk = en
      ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      : ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

    const selectedIso = toDateInputIso(activeDateInput.value);
    const now = new Date();
    const todayIso = String(now.getFullYear()).padStart(4, '0') + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

    const minYear = Math.min(datePopYear - 5, now.getFullYear() - 5);
    const maxYear = Math.max(datePopYear + 5, now.getFullYear() + 10);
    let yearOpts = '';
    for (let y = minYear; y <= maxYear; y++) {
      yearOpts += '<option value="' + y + '"' + (y === datePopYear ? ' selected' : '') + '>' + y + '</option>';
    }
    const monthOpts = months.map((mName, idx) =>
      '<option value="' + idx + '"' + (idx === datePopMonth ? ' selected' : '') + '>' + escapeHtml(mName) + '</option>'
    ).join('');

    const firstDay = new Date(datePopYear, datePopMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const gridStart = new Date(datePopYear, datePopMonth, 1 - startOffset);

    let cellsHtml = '';
    for (let i = 0; i < 42; i++) {
      const cDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const cIso = String(cDate.getFullYear()).padStart(4, '0') + '-' + String(cDate.getMonth() + 1).padStart(2, '0') + '-' + String(cDate.getDate()).padStart(2, '0');
      const outside = cDate.getMonth() !== datePopMonth;
      const cls = ['ah-date-cell'];
      if (outside) cls.push('is-outside');
      if (cIso === todayIso) cls.push('is-today');
      if (cIso === selectedIso) cls.push('is-selected');
      cellsHtml += '<button type="button" class="' + cls.join(' ') + '" data-cal-iso="' + cIso + '">' + cDate.getDate() + '</button>';
    }

    pop.setAttribute('aria-label', en ? 'Calendar' : 'Kalender');
    pop.innerHTML =
      '<div class="ah-date-head">' +
        '<button type="button" class="ah-date-nav" data-cal-nav="-1" aria-label="' + (en ? 'Previous month' : 'Bulan sebelumnya') + '">&#8249;</button>' +
        '<div class="ah-date-ym">' +
          '<select aria-label="' + (en ? 'Month' : 'Bulan') + '" data-cal-sel="month">' + monthOpts + '</select>' +
          '<select aria-label="' + (en ? 'Year' : 'Tahun') + '" data-cal-sel="year">' + yearOpts + '</select>' +
        '</div>' +
        '<button type="button" class="ah-date-nav" data-cal-nav="1" aria-label="' + (en ? 'Next month' : 'Bulan berikutnya') + '">&#8250;</button>' +
      '</div>' +
      '<div class="ah-date-weekdays">' + wk.map(w => '<span>' + w + '</span>').join('') + '</div>' +
      '<div class="ah-date-grid">' + cellsHtml + '</div>' +
      '<div class="ah-date-foot">' +
        '<button type="button" class="btn btn-sm" data-cal-action="clear">' + (en ? 'Clear' : 'Kosongkan') + '</button>' +
        '<button type="button" class="btn btn-sm btn-dark" data-cal-action="today">' + (en ? 'Today' : 'Hari Ini') + '</button>' +
      '</div>';

    pop.classList.remove('hidden');
    positionDatePopover(pop, activeDateInput.closest('.ah-date-wrap') || activeDateInput);
  }

  function openDatePopoverFor(inp) {
    if (!inp || inp.disabled || inp.readOnly) return;
    activeDateInput = inp;
    const iso = toDateInputIso(inp.value);
    if (iso) {
      const parts = iso.split('-');
      datePopYear = Number(parts[0]);
      datePopMonth = Number(parts[1]) - 1;
    } else {
      const now = new Date();
      datePopYear = now.getFullYear();
      datePopMonth = now.getMonth();
    }
    renderDatePopover();
  }

  function applyDdMmYyyyMask(val) {
    const digits = String(val || '').replace(/[^\d]/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return digits.slice(0, 2) + '/' + digits.slice(2);
    return digits.slice(0, 2) + '/' + digits.slice(2, 4) + '/' + digits.slice(4);
  }

  function bindGlobalDatePopoverEvents() {
    if (datePickerGlobalBound || typeof document === 'undefined') return;
    datePickerGlobalBound = true;

    document.addEventListener('click', (e) => {
      const pop = document.getElementById('ah-date-popover');
      if (!pop || pop.classList.contains('hidden')) return;
      if (pop.contains(e.target)) {
        const navBtn = e.target.closest('[data-cal-nav]');
        if (navBtn) {
          const delta = Number(navBtn.getAttribute('data-cal-nav')) || 0;
          const d = new Date(datePopYear, datePopMonth + delta, 1);
          datePopYear = d.getFullYear();
          datePopMonth = d.getMonth();
          renderDatePopover();
          return;
        }
        const dayBtn = e.target.closest('[data-cal-iso]');
        if (dayBtn && activeDateInput) {
          const iso = dayBtn.getAttribute('data-cal-iso');
          setDateInputAndNotify(activeDateInput, formatDdMmYyyy(iso));
          closeDatePopover();
          return;
        }
        const actBtn = e.target.closest('[data-cal-action]');
        if (actBtn && activeDateInput) {
          const act = actBtn.getAttribute('data-cal-action');
          if (act === 'clear') {
            setDateInputAndNotify(activeDateInput, '');
          } else if (act === 'today') {
            const now = new Date();
            const todayIso = String(now.getFullYear()).padStart(4, '0') + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
            setDateInputAndNotify(activeDateInput, formatDdMmYyyy(todayIso));
          }
          closeDatePopover();
          return;
        }
        return;
      }
      if (e.target.closest('.ah-date-wrap')) return;
      closeDatePopover();
    });

    document.addEventListener('change', (e) => {
      const pop = document.getElementById('ah-date-popover');
      if (!pop || !pop.contains(e.target)) return;
      const selKind = e.target.getAttribute('data-cal-sel');
      if (selKind === 'month') {
        datePopMonth = Number(e.target.value) || 0;
        renderDatePopover();
      } else if (selKind === 'year') {
        datePopYear = Number(e.target.value) || datePopYear;
        renderDatePopover();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDatePopover();
    });

    global.addEventListener('resize', () => {
      const pop = document.getElementById('ah-date-popover');
      if (pop && !pop.classList.contains('hidden') && activeDateInput) {
        positionDatePopover(pop, activeDateInput.closest('.ah-date-wrap') || activeDateInput);
      }
    });
  }

  function initDatePickers(root) {
    if (typeof document === 'undefined') return;
    bindGlobalDatePopoverEvents();
    const scope = root || document;
    if (typeof scope.querySelectorAll !== 'function') return;
    scope.querySelectorAll('input[data-date-picker="1"]').forEach(inp => {
      if (inp.value) {
        const formatted = formatDdMmYyyy(inp.value);
        if (formatted) inp.value = formatted;
      }
      if (inp.dataset.ahDateBound === '1') return;
      inp.dataset.ahDateBound = '1';

      const parent = inp.parentElement;
      if (parent && !parent.classList.contains('ah-date-wrap')) {
        const wrap = document.createElement('div');
        wrap.className = 'ah-date-wrap';
        parent.insertBefore(wrap, inp);
        wrap.appendChild(inp);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ah-date-btn no-print';
        btn.setAttribute('aria-label', isDatePickerEn() ? 'Open calendar' : 'Buka kalender');
        btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
        wrap.appendChild(btn);

        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const pop = document.getElementById('ah-date-popover');
          if (pop && !pop.classList.contains('hidden') && activeDateInput === inp) {
            closeDatePopover();
          } else {
            openDatePopoverFor(inp);
          }
        });
      }

      inp.addEventListener('click', () => {
        openDatePopoverFor(inp);
      });
      inp.addEventListener('input', (e) => {
        if (e.inputType === 'deleteContentBackward' && inp.value.endsWith('/')) {
          return;
        }
        const masked = applyDdMmYyyyMask(inp.value);
        if (inp.value !== masked) inp.value = masked;
      });
      inp.addEventListener('blur', () => {
        const canonical = formatDdMmYyyy(inp.value);
        if (canonical && inp.value !== canonical) inp.value = canonical;
      });
    });
  }

  if (typeof document !== 'undefined') {
    initDatePickers(document);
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
    toDateInputIso,
    formatDdMmYyyy,
    initDatePickers,
    formatDateDisplay,
    showToast,
    familyDeliverableLabel,
    familyDeliverablePlaceholder,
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
    refreshSyncBadgeLang,
    updateModeOgMeta,
    formatSlugToBrand,
    stripOrderPrefix,
    renumberPhaseLabel,
    applyStudioBranding,
    getDefaultPaymentTerms,
    renderPaymentTermsHtml,
    isProjectPriceAgreed,
    resolveStudioCommercial,
    updateLiveGreetings,
    computeLatestProgressDate,
    runIsolatedPrint,
    openProjectSummaryModal,
    clientNumbers, addonCatalog, normalizeAddonOffer, addonSelectedTotal, addonChecklistItems,
    normalizeWaDigits,
    resolveWaTemplates,
    waGreetingName,
    waTemplateText,
    fillWaTemplate,
    formatWaMessage,
    buildWaHref,
    magicPageForStage,
    isMagicClientTurn,
    formatDateTimeWib,
    magicExpiryLine,
    appendMagicExpiryLine,
    buildPrintDocument,
    documentNumberFor,
    buildStandalonePrintHtml,
    openPrintDocumentPreview,
    printPreviewHtml,
    printCurrentDocument,
    appendDocumentWaLines,
    formatDocumentWaMessage,
    buildDocumentWaMessage,
    evaluateDocumentHandover,
    evaluateWorkQueue,
    evaluateDocumentGate,
    buildStageTemplate,
    evaluateStageGates,
    normalizeRenewalNa,
    PORTAL_GLOSSARY,
    portalTerm,
    normalizeProjectLanguage,
    projectLanguageOf,
    resolvePortalLanding,
    buildJourneyMap,
    evaluateRenewalReminders,
    holidayModeState,
    notificationEventModel,
    evaluateNotificationSummary,
    STAGE_TEMPLATE_VERSION,
    STAGE_FAMILY_TEMPLATES,
    DOC_STANDARD_VERSION,
    DOC_TEMPLATE_VERSION,
    buildHandoverWaMessage,
    terbilangId,
    amountInWordsEn,
    terbilangAmount,
    PRINT_DOC_KINDS,
    PRINT_DOC_FOLDER,
    PRINT_DOC_PAGE
  };
})(window);
