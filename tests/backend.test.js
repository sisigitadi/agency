const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const gsCode = fs.readFileSync(path.join(ROOT, 'backend', 'agency-hub-backend.gs'), 'utf8');

function toSignedBytes(buf) {
  return Array.from(buf, b => (b > 127 ? b - 256 : b));
}

function fromSignedBytes(arr) {
  return Buffer.from(arr.map(b => (b < 0 ? b + 256 : b)));
}

function createSheet(name, rows) {
  const data = (rows || []).map(r => r.slice());
  return {
    getName: () => name,
    getLastRow: () => data.length,
    getLastColumn: () => data.reduce((m, r) => Math.max(m, r.length), 0),
    insertRowBefore: (pos) => {
      data.splice(Math.max(0, pos - 1), 0, []);
    },
    getRange: (r, c, numR, numC) => {
      const rr = numR || 1;
      const cc = numC || 1;
      const rng = {
        getValues: () => Array.from({ length: rr }, (_, i) => Array.from({ length: cc }, (_, j) => (data[r - 1 + i] && data[r - 1 + i][c - 1 + j] !== undefined) ? data[r - 1 + i][c - 1 + j] : '')),
        getDisplayValues: () => Array.from({ length: rr }, (_, i) => Array.from({ length: cc }, (_, j) => {
          const val = (data[r - 1 + i] && data[r - 1 + i][c - 1 + j] !== undefined) ? data[r - 1 + i][c - 1 + j] : '';
          if (val === true) return 'BENAR';
          if (val === false) return 'SALAH';
          if (typeof val === 'number') return val.toLocaleString('en-US');
          return String(val);
        })),
        setValue: (v) => {
          while (data.length < r) data.push([]);
          while (data[r - 1].length < c) data[r - 1].push('');
          data[r - 1][c - 1] = v;
          return rng;
        },
        setValues: (vals) => {
          vals.forEach((rowVals, i) => {
            while (data.length < r + i) data.push([]);
            rowVals.forEach((v, j) => {
              while (data[r - 1 + i].length < c + j) data[r - 1 + i].push('');
              data[r - 1 + i][c - 1 + j] = v;
            });
          });
          return rng;
        },
        setFontWeight: () => rng
      };
      return rng;
    },
    getDataRange: () => ({
      // Simulate Indonesian locale display formatting to prove backend reads via getValues()
      getDisplayValues: () => data.map(r => r.map(v => {
        if (v === undefined || v === null) return '';
        if (v === true || v === 'TRUE') return 'BENAR';
        if (v === false || v === 'FALSE') return 'SALAH';
        if (typeof v === 'number') return v.toLocaleString('en-US');
        return String(v);
      })),
      getValues: () => data.map(r => r.map(v => {
        if (v === 'TRUE') return true;
        if (v === 'FALSE') return false;
        return v;
      }))
    }),
    appendRow: (row) => data.push(row.slice()),
    deleteRow: (r) => data.splice(r - 1, 1),
    setFrozenRows: () => {},
    _data: data
  };
}

function makeFolder(id, name, registry) {
  const f = {
    id,
    name,
    children: [],
    files: [],
    getId: () => f.id,
    getName: () => f.name,
    parent: null,
    getParents: () => {
      const ps = f.parent ? [f.parent] : [];
      let idx = 0;
      return { hasNext: () => idx < ps.length, next: () => ps[idx++] };
    },
    getOwner: () => ({ getEmail: () => 'si.sigitadi@gmail.com' }),
    addFile: (fileObj) => { if (!f.files.includes(fileObj)) f.files.push(fileObj); },
    removeFile: (fileObj) => { f.files = f.files.filter(x => x.id !== fileObj.id); },
    setName: (n) => { f.name = String(n || ''); },
    sharing: null, trashed: false, viewers: [],
    setSharing: (acc, perm) => { f.sharing = { acc, perm }; },
    addViewer: (email) => { const e = String(email || '').trim().toLowerCase(); if (e && !f.viewers.includes(e)) f.viewers.push(e); },
    getViewers: () => f.viewers.map(v => ({ getEmail: () => v })),
    removeViewer: (u) => { const e = String((u && typeof u.getEmail === 'function') ? u.getEmail() : (u || '')).trim().toLowerCase(); f.viewers = f.viewers.filter(v => v !== e); },
    setTrashed: (t) => { f.trashed = Boolean(t); },
    getUrl: () => 'https://drive.google.com/drive/folders/' + f.id,
    getFoldersByName: (n) => {
      const matches = f.children.filter(c => c.name === n);
      let idx = 0;
      return { hasNext: () => idx < matches.length, next: () => matches[idx++] };
    },
    createFolder: (n) => {
      const child = makeFolder('fld_' + String(registry.nextId++).padStart(7, '0'), n, registry);
      child.parent = f;
      f.children.push(child);
      registry.folders[child.id] = child;
      return child;
    },
    createFile: (blob) => {
      const fid = 'fil_' + (registry.nextId++);
      const fileObj = {
        id: fid,
        name: blob.name,
        blob: blob,
        parent: f,
        sharing: null,
        trashed: false,
        viewers: [],
        setSharing: (acc, perm) => { fileObj.sharing = { acc, perm }; },
        addViewer: (email) => {
          const e = String(email || '').trim().toLowerCase();
          if (e && !fileObj.viewers.includes(e)) fileObj.viewers.push(e);
        },
        getViewers: () => (fileObj.viewers || []).map(v => ({ getEmail: () => v })),
        removeViewer: (u) => {
          const e = String((u && typeof u.getEmail === 'function') ? u.getEmail() : (u || '')).trim().toLowerCase();
          fileObj.viewers = (fileObj.viewers || []).filter(v => v !== e);
        },
        setName: (n) => { fileObj.name = n; },
        getName: () => fileObj.name,
        setTrashed: (t) => { fileObj.trashed = Boolean(t); },
        isTrashed: () => Boolean(fileObj.trashed),
        getId: () => fid,
        getOwner: () => ({ getEmail: () => 'si.sigitadi@gmail.com' }),
        getUrl: () => 'https://drive.google.com/file/d/' + fid + '/view',
        getBlob: () => fileObj.blob,
        makeCopy: (name, dest) => {
          const copyId = 'fil_' + (registry.nextId++);
          const copy = Object.assign({}, fileObj, {
            id: copyId, name: String(name || fileObj.name), parent: dest,
            sharing: null, trashed: false, viewers: [],
            getId: () => copyId,
            getName: () => copy.name,
            setName: (n) => { copy.name = n; },
            setSharing: (acc, perm) => { copy.sharing = { acc, perm }; },
            addViewer: (email) => { const e = String(email || '').trim().toLowerCase(); if (e && !copy.viewers.includes(e)) copy.viewers.push(e); },
            getViewers: () => copy.viewers.map(v => ({ getEmail: () => v })),
            removeViewer: (u) => { const e = String((u && typeof u.getEmail === 'function') ? u.getEmail() : (u || '')).trim().toLowerCase(); copy.viewers = copy.viewers.filter(v => v !== e); },
            setTrashed: (t) => { copy.trashed = Boolean(t); },
            isTrashed: () => Boolean(copy.trashed),
            getUrl: () => 'https://drive.google.com/file/d/' + copyId + '/view'
          });
          dest.files.push(copy);
          registry.files[copyId] = copy;
          return copy;
        },
        moveTo: (dest) => {
          fileObj.parent.files = fileObj.parent.files.filter(x => x.id !== fid);
          dest.files.push(fileObj);
          fileObj.parent = dest;
        }
      };
      f.files.push(fileObj);
      registry.files[fid] = fileObj;
      return fileObj;
    }
  };
  return f;
}

const registry = { nextId: 1, folders: {}, files: {} };
const rootDrive = makeFolder('1VGmPryh-6vOveD7knxisdwwh2QeiIiaY', 'Agency Hub Portal Root', registry);
registry.folders[rootDrive.id] = rootDrive;
const ownerRootDrive = makeFolder('owner-root', 'My Drive (pemilik script)', registry);
registry.folders[ownerRootDrive.id] = ownerRootDrive;

const sheets = {};
const ssObj = {
  getSheetByName: (n) => sheets[n] || null,
  insertSheet: (n) => { sheets[n] = createSheet(n, []); return sheets[n]; },
  getUrl: () => 'https://docs.google.com/spreadsheets/d/mock-agency-hub/edit',
  getId: () => 'mock-agency-hub'
};

const altSheets = {};
const altSsObj = {
  getSheetByName: (n) => altSheets[n] || null,
  insertSheet: (n) => { altSheets[n] = createSheet(n, []); return altSheets[n]; },
  getUrl: () => 'https://docs.google.com/spreadsheets/d/1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk/edit?gid=0#gid=0',
  getId: () => '1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk'
};

const scriptProps = {};
const scriptCache = {};
const lockState = { held: false, acquisitions: 0, releases: 0 };
const sentEmails = [];
const scriptTriggers = [];
const sentTelegram = [];
const logs = [];

const ctx = {
  console, JSON, Math, Date, Object, Array, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
  Logger: { log: (m) => logs.push(String(m)) },
  SpreadsheetApp: {
    getActiveSpreadsheet: () => ssObj,
    openById: (id) => {
      if (id === 'mock-agency-hub') return ssObj;
      if (id === '1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk') return altSsObj;
      throw new Error('Spreadsheet not found: ' + id);
    },
    getUi: () => ({ createMenu: () => ({ addItem: function () { return this; }, addToUi: function () {} }), alert: () => {} }),
    flush: () => {}
  },
  Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@agencyhub.id' }) },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => (Object.prototype.hasOwnProperty.call(scriptProps, k) ? scriptProps[k] : null),
      setProperty: (k, v) => { scriptProps[k] = String(v); },
      deleteProperty: (k) => { delete scriptProps[k]; },
      getProperties: () => Object.assign({}, scriptProps)
    })
  },
  CacheService: {
    getScriptCache: () => ({
      get: (k) => {
        const entry = scriptCache[k];
        if (!entry) return null;
        if (entry.expiresAt && Date.now() >= entry.expiresAt) {
          delete scriptCache[k];
          return null;
        }
        return entry.val;
      },
      put: (k, v, ttlSec) => {
        scriptCache[k] = { val: String(v), expiresAt: Date.now() + ((ttlSec || 600) * 1000) };
      },
      remove: (k) => { delete scriptCache[k]; }
    })
  },
  LockService: {
    getScriptLock: () => ({
      waitLock: () => {
        if (lockState.held) throw new Error('Re-entrant lock detected');
        lockState.held = true;
        lockState.acquisitions += 1;
      },
      releaseLock: () => {
        lockState.held = false;
        lockState.releases += 1;
      }
    })
  },
  MailApp: { sendEmail: (opts) => sentEmails.push(opts) },
  DriveApp: {
    getFolderById: (id) => {
      if (!registry.folders[id]) throw new Error('Folder not found: ' + id);
      return registry.folders[id];
    },
    getFileById: (id) => {
      if (!registry.files[id]) throw new Error('File not found: ' + id);
      return registry.files[id];
    },
    getFoldersByName: (n) => {
      const matches = Object.values(registry.folders).filter(f => f.name === n);
      let idx = 0;
      return { hasNext: () => idx < matches.length, next: () => matches[idx++] };
    },
    createFolder: (n) => ownerRootDrive.createFolder(n),
    getRootFolder: () => ownerRootDrive,
    createFile: (a, b, c) => ownerRootDrive.createFile(
      typeof a === 'string' ? { name: a, content: b, mimeType: c } : a),
    Access: { ANYONE_WITH_LINK: 'ANYONE', PRIVATE: 'PRIVATE' },
    Permission: { VIEW: 'VIEW', NONE: 'NONE' }
  },
  ScriptApp: {
    getOAuthToken: () => 'mock-oauth-token',
    getProjectTriggers: () => scriptTriggers.slice(),
    deleteTrigger: (tr) => {
      const i = scriptTriggers.indexOf(tr);
      if (i >= 0) scriptTriggers.splice(i, 1);
    },
    newTrigger: (handler) => {
      const builder = {
        forSpreadsheet: () => builder, onEdit: () => builder,
        timeBased: () => builder, everyDays: () => builder,
        atHour: () => builder, nearMinute: () => builder,
        create: () => {
          const tr = { getHandlerFunction: () => handler };
          scriptTriggers.push(tr);
          return tr;
        }
      };
      return builder;
    }
  },
  UrlFetchApp: {
    fetch: (url, opts) => {
      const driveUp = String(url).match(/upload\/drive\/v3\/files\/([^?]+)/);
      if (driveUp) {
        const fid = decodeURIComponent(driveUp[1]);
        sentTelegram.push({ url, driveReplaceId: fid, method: opts.method });
        if (registry.files[fid]) registry.files[fid].blob = { mimeType: 'application/pdf', replaced: true };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ id: fid }) };
      }
      sentTelegram.push({ url, payload: JSON.parse(opts.payload) });
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true }) };
    }
  },
  ContentService: {
    createTextOutput: (t) => ({ _t: t, setMimeType: function () { return this; }, getContent: function () { return this._t; } }),
    MimeType: { JSON: 'application/json' }
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    computeDigest: (_alg, input) => {
      const h = crypto.createHash('sha256').update(String(input), 'utf8').digest();
      return toSignedBytes(h);
    },
    getUuid: () => crypto.randomUUID(),
    formatDate: (d, _tz, fmt) => {
      const dt = d instanceof Date ? d : new Date(d);
      const y = String(dt.getFullYear());
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const day = String(dt.getDate()).padStart(2, '0');
      if (fmt === 'yyyyMM') return y + m;
      if (fmt === 'yyyyMMdd') return y + m + day;
      if (fmt === 'yyyy-MM-dd') return y + '-' + m + '-' + day;
      if (fmt === 'yyyy') return y;
      return y + '-' + m + '-' + day + ' 13:05:00';
    },
    base64Decode: (s) => {
      if (!/^[A-Za-z0-9+/=\s]+$/.test(String(s || ''))) throw new Error('Invalid base64');
      return toSignedBytes(Buffer.from(String(s).replace(/\s+/g, ''), 'base64'));
    },
    base64Encode: (bytes) => fromSignedBytes(bytes).toString('base64'),
    newBlob: (b, m, n) => {
      const blob = {
        _bytes: b,
        mimeType: m,
        name: n,
        getBytes: () => b,
        getContentType: () => blob.mimeType,
        setName: (nn) => { blob.name = nn; return blob; },
        getAs: (mime) => {
          if (mime !== 'application/pdf') throw new Error('unsupported conversion');
          return ctx.Utilities.newBlob('%PDF-mock', 'application/pdf', String(blob.name || 'doc').replace(/\.html$/i, '.pdf'));
        }
      };
      return blob;
    }
  }
};

vm.createContext(ctx);
vm.runInContext(gsCode, ctx);

function callGet(params) {
  return JSON.parse(ctx.doGet({ parameter: params }).getContent());
}
function callPost(body) {
  const res = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  assert.strictEqual(lockState.held, false, 'Lock must never remain held after doPost');
  return res;
}

const PNG_B64 = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00]).toString('base64');
const PDF_B64 = Buffer.from('%PDF-1.4\n%test\n').toString('base64');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

// 01-05: Setup, Blueprints, Drive, Ping, Routing
test('01. Setup 9 sheets & remove default PIN', () => {
  const res = ctx.setupAgencyHubDatabase();
  global.__setupToken = res.setup_token;
  assert.strictEqual(res.ok, true);
  assert.strictEqual(Object.keys(sheets).length, 9);
  assert.strictEqual(sheets.Settings._data.some(r => r[0] === 'ADMIN_PIN'), false);
});

test('02. Blueprints seeded & ROOT_DRIVE_FOLDER_ID present', () => {
  assert.strictEqual(sheets.Blueprints._data.length, 24);
  const sRow = sheets.Settings._data.find(r => r[0] === 'ROOT_DRIVE_FOLDER_ID');
  assert.strictEqual(sRow[1], '1VGmPryh-6vOveD7knxisdwwh2QeiIiaY');
});

test('03. Client docs root outside development folder with subfolders', () => {
  const docsRoot = ownerRootDrive.children.find(c => c.name.includes('Proyek & Dokumen Klien'));
  assert(docsRoot, 'standalone client docs root created in owner My Drive');
  const names = docsRoot.children.map(c => c.name);
  assert(names.includes('01_Incoming_Requests'));
  assert(names.includes('02_Active_Projects'));
  assert.strictEqual(rootDrive.children.length, 0, 'development folder untouched');
  const idRow = sheets.Settings._data.find(r => r[0] === 'CLIENT_DOCS_ROOT_FOLDER_ID');
  assert(idRow && idRow[1] === docsRoot.id, 'client docs root id persisted in settings');
});

test('04. ping returns v2.0.0 on GET & POST', () => {
  const p1 = callGet({ action: 'ping' });
  const p2 = callPost({ action: 'ping' });
  assert.strictEqual(p1.backend_version, '2.0.0');
  assert.strictEqual(p2.backend_version, '2.0.0');
});

test('05. doGet rejects non-ping actions', () => {
  const gBad = callGet({ action: 'getPortalState' });
  assert.strictEqual(gBad.ok, false);
});

test('06. doPost rejects malformed, array, null, and unknown actions', () => {
  const pBadJson = JSON.parse(ctx.doPost({ postData: { contents: '{bad' } }).getContent());
  assert.strictEqual(pBadJson.error_code, 'VALIDATION');
  const pNull = callPost(null);
  assert.strictEqual(pNull.error_code, 'VALIDATION');
  const pArr = callPost([1, 2]);
  assert.strictEqual(pArr.error_code, 'VALIDATION');
  const pUnknown = callPost({ action: 'nope' });
  assert.strictEqual(pUnknown.error_code, 'VALIDATION');
});

// 07-12: Admin Auth, Setup, Lockout, Change Password, Logout
let adminToken = '';
test('07. getAuthStatus reports unconfigured & blocks early login', () => {
  const st0 = callPost({ action: 'getAuthStatus' });
  assert.strictEqual(st0.ok, true);
  assert.strictEqual(st0.admin_configured, false);
  const loginEarly = callPost({ action: 'adminLogin', password: 'somepassword' });
  assert.strictEqual(loginEarly.ok, false);
});

test('08. adminSetupPassword rejects short password and accepts valid setup with agencyName', () => {
  const shortPass = callPost({ action: 'adminSetupPassword', password: 'short' });
  assert.strictEqual(shortPass.ok, false);
  const setupOk = callPost({ action: 'adminSetupPassword', password: 'StudioKuat!2026', agencyName: 'Karsa Studio', setupToken: global.__setupToken });
  assert.strictEqual(setupOk.ok, true);
  assert.strictEqual(setupOk.agency_name, 'Karsa Studio');
  adminToken = setupOk.adminToken;
  const st1 = callPost({ action: 'getAuthStatus' });
  assert.strictEqual(st1.admin_configured, true);
  assert.strictEqual(st1.agency_name, 'Karsa Studio');
});

test('09. adminSetupPassword blocks duplicate setup with CONFLICT', () => {
  const conflict = callPost({ action: 'adminSetupPassword', password: 'AnotherStrongPassword1!' });
  assert.strictEqual(conflict.ok, false);
  assert.strictEqual(conflict.error_code, 'CONFLICT');
});

test('10. adminLogin triggers 15-min lockout after 5 failures & onOpen resets lockout', () => {
  for (let i = 0; i < 4; i++) {
    const fail = callPost({ action: 'adminLogin', password: 'WrongPassword!' });
    assert.strictEqual(fail.ok, false);
    assert.strictEqual(fail.locked, undefined);
  }
  const fifth = callPost({ action: 'adminLogin', password: 'WrongPassword!' });
  assert.strictEqual(fifth.ok, false);
  assert.strictEqual(fifth.locked, true);
  assert(fifth.retry_after_sec > 0);
  const blocked = callPost({ action: 'adminLogin', password: 'StudioKuat!2026' });
  assert.strictEqual(blocked.locked, true);

  ctx.resetAdminLoginLockout();
  const ok = callPost({ action: 'adminLogin', password: 'StudioKuat!2026', includeOverview: true });
  assert(ok.overview && ok.overview.ok, 'adminLogin includeOverview must bundle overview payload');
  assert(Array.isArray(ok.overview.projects), 'bundled overview must carry projects');
  assert.strictEqual(ok.ok, true);
  adminToken = ok.adminToken;
});

test('11. adminChangePassword validates currentPassword & rotates token', () => {
  const badCur = callPost({ action: 'adminChangePassword', adminToken, currentPassword: 'wrong', newPassword: 'NewStrongPass!2026' });
  assert.strictEqual(badCur.ok, false);
  const chg = callPost({ action: 'adminChangePassword', adminToken, currentPassword: 'StudioKuat!2026', newPassword: 'NewStrongPass!2026' });
  assert.strictEqual(chg.ok, true);
  assert.notStrictEqual(chg.adminToken, adminToken);
  const oldRejected = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(oldRejected.authExpired, true);
  adminToken = chg.adminToken;
});

test('12. adminLogout invalidates admin session', () => {
  const logoutRes = callPost({ action: 'adminLogout', adminToken });
  assert.strictEqual(logoutRes.ok, true);
  const afterLogout = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(afterLogout.authExpired, true);
  const reLogin = callPost({ action: 'adminLogin', password: 'NewStrongPass!2026' });
  assert.strictEqual(reLogin.ok, true);
  adminToken = reLogin.adminToken;
});

// 13-20: Stage 0 Invites, Attachments, Lead Submit, Passcode, Throttle
let inviteObj;
let inviteSessionToken = '';
test('13. adminCreateInvite generates invite_code + 32-hex invite_token', () => {
  inviteObj = callPost({
    action: 'adminCreateInvite',
    adminToken,
    invite: { prospect_name: 'PT Berkah Mandiri', prospect_email: 'berkah@example.id', prospect_wa: '6281200011122', preset_blueprint_id: 'COMPANY_PROFILE', custom_note: 'Undangan VIP' }
  });
  assert.strictEqual(inviteObj.ok, true);
  assert(inviteObj.invite_code.startsWith('INVREQ-'));
  assert.strictEqual(inviteObj.invite_token.length, 32);
});

test('14. getRequestConfig rejects sequential invite code & accepts inviteToken', () => {
  const seqAttempt = callPost({ action: 'getRequestConfig', inviteToken: inviteObj.invite_code });
  assert.strictEqual(seqAttempt.ok, false);
  assert.strictEqual(seqAttempt.inviteInvalid, true);
  const noPinAttempt = callPost({ action: 'getRequestConfig', inviteToken: inviteObj.invite_token });
  assert.strictEqual(noPinAttempt.requires_invite_pin, true);
  assert.strictEqual(noPinAttempt.invite, null);
  const tokAttempt = callPost({ action: 'getRequestConfig', inviteToken: inviteObj.invite_token, invitePin: inviteObj.invite_pin, checkInvitePin: true });
  assert.strictEqual(tokAttempt.ok, true);
  assert.strictEqual(tokAttempt.invite_pin_verified, true);
  assert(tokAttempt.inviteSessionToken, 'PIN verify issues an invite session');
  inviteSessionToken = tokAttempt.inviteSessionToken;
  assert.strictEqual(tokAttempt.invite.prospect_name, 'PT Berkah Mandiri');
  assert.strictEqual(tokAttempt.blueprints.length, 18, 'blueprint internal tidak tampil di intake');
  assert(tokAttempt.blueprints[0].default_price, 'public config carries admin price text');
  assert(tokAttempt.blueprints[0].default_timeline, 'public config carries admin timeline text');
});

test('15. uploadRequestAttachment rejects spoofed magic bytes & invalid base64', () => {
  const fakePng = callPost({
    action: 'uploadRequestAttachment',
    inviteToken: inviteObj.invite_token,
    inviteSessionToken,
    fileName: 'evil.png',
    mimeType: 'image/png',
    base64Data: PDF_B64
  });
  assert.strictEqual(fakePng.ok, false);
  const badB64 = callPost({
    action: 'uploadRequestAttachment',
    inviteToken: inviteObj.invite_token,
    inviteSessionToken,
    fileName: 'bad.pdf',
    mimeType: 'application/pdf',
    base64Data: '!!!notbase64!!!'
  });
  assert.strictEqual(badB64.ok, false);
});

let uploadedAtt;
test('16. uploadRequestAttachment sanitizes filename & saves file PRIVATE', () => {
  uploadedAtt = callPost({
    action: 'uploadRequestAttachment',
    inviteToken: inviteObj.invite_token,
    inviteSessionToken,
    fileName: '../brief-awal.pdf',
    mimeType: 'application/pdf',
    base64Data: PDF_B64
  });
  assert.strictEqual(uploadedAtt.ok, true);
  assert.strictEqual(uploadedAtt.file_name, 'brief-awal.pdf');
  const fObj = registry.files[uploadedAtt.drive_file_id];
  assert.strictEqual(fObj.sharing.acc, 'PRIVATE');
});

let leadSubmit;
test('17. submitProjectRequest saves Lead, escapes formula, strips XSS URLs & emails', () => {
  leadSubmit = callPost({
    action: 'submitProjectRequest',
    inviteToken: inviteObj.invite_token,
    inviteSessionToken,
    clientName: '=IMPORTXML("https://evil.test","//a")',
    companyName: 'PT Berkah Mandiri',
    clientEmail: 'berkah@example.id',
    clientWa: '6281200011122',
    blueprintId: 'COMPANY_PROFILE',
    projectType: 'Website Company Profile',
    budgetRange: 'Rp 5 Juta - Rp 10 Juta',
    targetDeadline: '2 Minggu',
    briefSummary: 'Company profile modern.',
    attachments: [
      uploadedAtt,
      { file_name: 'xss.pdf', file_url: 'javascript:alert(1)', view_url: 'javascript:alert(1)' }
    ]
  });
  assert.strictEqual(leadSubmit.ok, true);
  assert(leadSubmit.request_id.startsWith('REQ-'));
  const leadRow = sheets.Leads._data[sheets.Leads._data.length - 1];
  assert(leadRow[2].startsWith("'="), 'Formula prefix must be escaped');
  const storedAtts = JSON.parse(leadRow[12]);
  assert.strictEqual(storedAtts.length, 1, 'javascript: attachment must be stripped');
  assert(sentEmails.some(e => e.to === 'owner@agencyhub.id'));
  assert(sentEmails.some(e => e.to === 'berkah@example.id'));
});

test('18. USED invite replay rejected across getRequestConfig, upload & submit', () => {
  const cfg = callPost({ action: 'getRequestConfig', inviteToken: inviteObj.invite_token });
  assert.strictEqual(cfg.ok, false);
  assert.strictEqual(cfg.inviteUsed, true);
  const up = callPost({
    action: 'uploadRequestAttachment',
    inviteToken: inviteObj.invite_token,
    fileName: 'a.pdf',
    mimeType: 'application/pdf',
    base64Data: PDF_B64
  });
  assert.strictEqual(up.ok, false);
  const sub = callPost({
    action: 'submitProjectRequest',
    inviteToken: inviteObj.invite_token,
    clientName: 'Replay',
    clientWa: '628111'
  });
  assert.strictEqual(sub.ok, false);
  assert.strictEqual(sub.inviteUsed, true);
});

test('19. Stage 0 passcode gate hides blueprints & locks after 5 wrong tries', () => {
  const saveSet = callPost({ action: 'adminSaveSettings', adminToken, settings: { PUBLIC_REQUEST_PASSCODE: 'HUB2026' } });
  assert.strictEqual(saveSet.ok, true);

  const cfgLocked = callPost({ action: 'getRequestConfig' });
  assert.strictEqual(cfgLocked.requires_passcode, true);
  assert.strictEqual(cfgLocked.passcode_verified, false);
  assert.strictEqual(cfgLocked.blueprints.length, 0);

  const rejSub = callPost({ action: 'submitProjectRequest', clientName: 'X', clientWa: '628111' });
  assert.strictEqual(rejSub.authExpired, true);

  for (let i = 0; i < 4; i++) {
    assert.strictEqual(callPost({ action: 'verifyRequestPasscode', passcode: 'BAD' }).ok, false);
  }
  assert.strictEqual(callPost({ action: 'verifyRequestPasscode', passcode: 'BAD' }).locked, true);
});

test('20. verifyRequestPasscode unlocks config & PUBLIC_REQUEST_ENABLED=false blocks public', () => {
  delete scriptCache.lock_passcode;
  const okPass = callPost({ action: 'verifyRequestPasscode', passcode: 'HUB2026' });
  assert.strictEqual(okPass.ok, true);
  assert(okPass.intakeToken);

  const cfgOpen = callPost({ action: 'getRequestConfig', intakeToken: okPass.intakeToken });
  assert.strictEqual(cfgOpen.passcode_verified, true);
  assert.strictEqual(cfgOpen.blueprints.length, 18, 'publik hanya blueprint publik');
  assert(cfgOpen.blueprints[0].default_price, 'public price text present');
  assert(cfgOpen.blueprints[0].default_timeline, 'public timeline text present');

  callPost({ action: 'adminSaveSettings', adminToken, settings: { PUBLIC_REQUEST_ENABLED: false } });
  const pubOff = callPost({ action: 'submitProjectRequest', intakeToken: okPass.intakeToken, clientName: 'X', clientWa: '628111' });
  assert.strictEqual(pubOff.ok, false);
  callPost({ action: 'adminSaveSettings', adminToken, settings: { PUBLIC_REQUEST_ENABLED: true, CLEAR_PUBLIC_PASSCODE: true } });
});

test('21. Stage 0 per-email throttle limits 3 requests/hour', () => {
  for (let i = 0; i < 3; i++) {
    const r = callPost({ action: 'submitProjectRequest', clientName: 'Lead ' + i, clientEmail: 'spam@example.id', clientWa: '6281222', blueprintId: 'NARASUMBER_AI_CYBER', briefSummary: 'Butuh narasumber AI' });
    assert.strictEqual(r.ok, true);
  }
  const fourth = callPost({ action: 'submitProjectRequest', clientName: 'Lead 4', clientEmail: 'spam@example.id', clientWa: '6281222', blueprintId: 'NARASUMBER_AI_CYBER', briefSummary: 'Butuh narasumber AI' });
  assert.strictEqual(fourth.ok, false);
  assert.strictEqual(fourth.error_code, 'RATE_LIMITED');
});

// 22-27: Lead Management, Conversion, Overview Secret Masking
test('22. adminUpdateLeadStatus validates whitelist & blocks manual CONVERTED', () => {
  const bad = callPost({ action: 'adminUpdateLeadStatus', adminToken, requestId: leadSubmit.request_id, status: 'INVALID' });
  assert.strictEqual(bad.ok, false);
  const convBlock = callPost({ action: 'adminUpdateLeadStatus', adminToken, requestId: leadSubmit.request_id, status: 'CONVERTED' });
  assert.strictEqual(convBlock.ok, false);
  const ok = callPost({ action: 'adminUpdateLeadStatus', adminToken, requestId: leadSubmit.request_id, status: 'FOLLOW_UP' });
  assert.strictEqual(ok.status, 'FOLLOW_UP');
});

let convRes;
let clientPin;
test('23. adminConvertLeadToProject creates project, access_token, generated PIN & Drive tree', () => {
  convRes = callPost({
    action: 'adminConvertLeadToProject',
    adminToken,
    requestId: leadSubmit.request_id,
    options: { blueprint_id: 'COMPANY_PROFILE', package_price: 'Rp 6.000.000' }
  });
  assert.strictEqual(convRes.ok, true);
  assert(convRes.project_id.startsWith('PRJ-'));
  assert.strictEqual(convRes.access_token.length, 32);
  assert.strictEqual(convRes.generated_client_pin.length, 6);
  clientPin = convRes.generated_client_pin;
  const projTreeRoot = registry.folders[convRes.drive_folder_id];
  const briefSub = projTreeRoot.children.find(c => c.name === '01_Brief_&_Proposal');
  assert(briefSub.files.some(f => f.id === uploadedAtt.drive_file_id));
});

test('24. Repeat conversion is idempotent & converted lead cannot revert status', () => {
  const repeat = callPost({ action: 'adminConvertLeadToProject', adminToken, requestId: leadSubmit.request_id });
  assert.strictEqual(repeat.already_converted, true);
  assert.strictEqual(repeat.project_id, convRes.project_id);
  const revLead = callPost({ action: 'adminUpdateLeadStatus', adminToken, requestId: leadSubmit.request_id, status: 'NEW' });
  assert.strictEqual(revLead.ok, false);
});

test('25. adminConvertLeadToProject rejects duplicate custom project_id with CONFLICT', () => {
  const extraLead = callPost({ action: 'submitProjectRequest', clientName: 'Other', clientEmail: 'other@example.id', clientWa: '6281999', blueprintId: 'WEB_APP_MVP', briefSummary: 'Butuh web app' });
  const dupConv = callPost({
    action: 'adminConvertLeadToProject',
    adminToken,
    requestId: extraLead.request_id,
    options: { project_id: convRes.project_id }
  });
  assert.strictEqual(dupConv.ok, false);
  assert.strictEqual(dupConv.error_code, 'CONFLICT');
});

test('26. adminGetOverview masks secrets & project PIN hashes', () => {
  callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { TELEGRAM_BOT_TOKEN: '123456789:SECRET_TOKEN_1234567890abcd', TELEGRAM_CHAT_ID: '998877', TELEGRAM_ENABLED: true }
  });
  const ov = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ov.ok, true);
  assert.strictEqual(ov.settings.has_telegram_token, true);
  assert.strictEqual(ov.settings.TELEGRAM_BOT_TOKEN, undefined);
  assert.strictEqual(ov.settings.PUBLIC_REQUEST_PASSCODE, undefined);
  assert.strictEqual(ov.settings.ADMIN_PIN, undefined);

  const p = ov.projects.find(x => x.project_id === convRes.project_id);
  assert.strictEqual(p.has_access_pin, true);
  assert.strictEqual(p.access_pin, undefined);
  assert.strictEqual(p.access_pin_hash, undefined);
  assert.strictEqual(p.access_pin_salt, undefined);
  assert.strictEqual(p.access_token, convRes.access_token);
});

test('27. adminSaveSettings preserves blank Telegram token & validates AGENCY_NAME', () => {
  callPost({ action: 'adminSaveSettings', adminToken, settings: { TELEGRAM_BOT_TOKEN: '' } });
  assert.strictEqual(scriptProps.TELEGRAM_BOT_TOKEN, '123456789:SECRET_TOKEN_1234567890abcd');
  const nameRes = callPost({ action: 'adminSaveSettings', adminToken, settings: { AGENCY_NAME: 'Karsa\nStudio\r\n' + 'X'.repeat(70) } });
  assert.strictEqual(nameRes.ok, true);
  assert(nameRes.agency_name.length <= 60);
  assert(!nameRes.agency_name.includes('\n'));
  callPost({ action: 'adminSaveSettings', adminToken, settings: { AGENCY_NAME: 'Karsa Studio' } });
});

// 28-33: Client Portal Meta, PIN Lockout, Reset PIN, Save Project, Preview, Milestones
let clientToken = '';
test('28. getPortalMeta rejects sequential PRJ-... & accepts accessToken', () => {
  const seqMeta = callPost({ action: 'getPortalMeta', accessToken: convRes.project_id });
  assert.strictEqual(seqMeta.notFound, true);
  const meta = callPost({ action: 'getPortalMeta', accessToken: convRes.access_token });
  assert.strictEqual(meta.ok, true);
  assert.strictEqual(meta.requiresClientPin, true);
  assert.strictEqual(meta.project_id, convRes.project_id);
  assert.strictEqual(meta.agency_name, 'Karsa Studio');
});

test('29. verifyClientPin enforces 5-attempt lockout & adminResetClientPin clears it', () => {
  for (let i = 0; i < 4; i++) {
    assert.strictEqual(callPost({ action: 'verifyClientPin', accessToken: convRes.access_token, clientPin: '000000' }).pinInvalid, true);
  }
  const locked = callPost({ action: 'verifyClientPin', accessToken: convRes.access_token, clientPin: '000000' });
  assert.strictEqual(locked.locked, true);

  const resetRes = callPost({ action: 'adminResetClientPin', adminToken, projectId: convRes.project_id });
  assert.strictEqual(resetRes.ok, true);
  clientPin = resetRes.generated_client_pin;

  const okVerify = callPost({ action: 'verifyClientPin', accessToken: convRes.access_token, clientPin });
  assert.strictEqual(okVerify.ok, true);
  clientToken = okVerify.clientToken;
});

test('30. getPortalState rejects expired/invalid clientToken with authExpired', () => {
  const badTok = callPost({ action: 'getPortalState', clientToken: 'nonexistent-token' });
  assert.strictEqual(badTok.ok, false);
  assert.strictEqual(badTok.authExpired, true);
});

test('31. adminSaveProject rejects empty project_id & preserves is_portal_active=false', () => {
  const emptyErr = callPost({ action: 'adminSaveProject', adminToken, project: { project_id: '' } });
  assert.strictEqual(emptyErr.ok, false);

  callPost({ action: 'adminSaveProject', adminToken, project: { project_id: convRes.project_id, is_portal_active: false } });
  assert.strictEqual(callPost({ action: 'getPortalMeta', accessToken: convRes.access_token }).portalDisabled, true);

  callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: convRes.project_id,
      active_pages: { kickoff: true, proposal: true, revisi: true, data: true, invoice: true, uat: true, golive: false, bast: false }
    }
  });
  assert.strictEqual(callPost({ action: 'getPortalMeta', accessToken: convRes.access_token }).portalDisabled, true);
  callPost({ action: 'adminSaveProject', adminToken, project: { project_id: convRes.project_id, is_portal_active: true } });
});

test('32. adminPreviewPortal returns preview:true state', () => {
  const prev = callPost({ action: 'adminPreviewPortal', adminToken, projectId: convRes.project_id });
  assert.strictEqual(prev.ok, true);
  assert.strictEqual(prev.preview, true);
});

test('33. adminSaveMilestones sanitizes javascript: URLs', () => {
  const msRes = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: convRes.project_id,
    milestones: {
      urls: { staging: 'https://staging.example.id', live: 'javascript:alert(1)', design: '', admin: '' },
      phases: []
    }
  });
  assert.strictEqual(msRes.ok, true);
  const portal = callPost({ action: 'getPortalState', clientToken });
  assert.strictEqual(portal.milestones.urls.staging, 'https://staging.example.id');
  assert.strictEqual(portal.milestones.urls.live, '');
});

// 34-35: Blueprint Protection
test('34. adminSaveBlueprint rejects empty ID & adminDeleteBlueprint protects defaults', () => {
  assert.strictEqual(callPost({ action: 'adminSaveBlueprint', adminToken, blueprint: { blueprint_id: '' } }).ok, false);
  assert.strictEqual(callPost({ action: 'adminDeleteBlueprint', adminToken, blueprintId: 'COMPANY_PROFILE' }).ok, false);
  assert.strictEqual(callPost({ action: 'adminDeleteBlueprint', adminToken, blueprintId: 'LANDING_PAGE' }).ok, false);
  assert.strictEqual(callPost({ action: 'adminDeleteBlueprint', adminToken, blueprintId: 'CUSTOM_BLANK' }).ok, false);
});

test('35. adminDeleteBlueprint rejects custom blueprint in use (with count) & deletes unused', () => {
  const bpSave = callPost({
    action: 'adminSaveBlueprint',
    adminToken,
    blueprint: { blueprint_id: 'SAAS_MVP', name: 'SaaS MVP', category: 'Web App', default_price: 'Rp 15.000.000' }
  });
  assert.strictEqual(bpSave.ok, true);
  const newProj = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: { project_id: 'PRJ-SAAS-TEST', blueprint_id: 'SAAS_MVP', client_name: 'PT SaaS' }
  });
  assert.strictEqual(newProj.ok, true);

  const delInUse = callPost({ action: 'adminDeleteBlueprint', adminToken, blueprintId: 'SAAS_MVP' });
  assert.strictEqual(delInUse.ok, false);
  assert(delInUse.error.includes('1 proyek'));

  callPost({ action: 'adminSaveBlueprint', adminToken, blueprint: { blueprint_id: 'TEMP_BP', name: 'Temp' } });
  const delOk = callPost({ action: 'adminDeleteBlueprint', adminToken, blueprintId: 'TEMP_BP' });
  assert.strictEqual(delOk.ok, true);
});

// 36-39: Invoices, Assets, Payment Proof Privacy & Transitions
let invUnpaid;
let invDraft;
test('36. adminSaveInvoice validates items, status whitelist & discount clamp', () => {
  assert.strictEqual(callPost({ action: 'adminSaveInvoice', adminToken, invoice: { project_id: convRes.project_id, title: 'Empty', items: [] } }).ok, false);
  assert.strictEqual(callPost({ action: 'adminSaveInvoice', adminToken, invoice: { project_id: convRes.project_id, title: 'Bad', status: 'BOGUS', items: [{ description: 'X', qty: 1, unit_price: 1000 }] } }).ok, false);

  invUnpaid = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    notifyClient: true,
    invoice: {
      project_id: convRes.project_id,
      title: 'DP 50%',
      issue_date: new Date('2026-12-07T00:00:00Z'),
      due_date: '2026-12-14',
      status: 'UNPAID',
      discount: 99999999,
      items: [{ description: 'DP 50%', qty: 1, unit_price: 3000000 }],
      payment_info: { bank: 'BCA', account_no: '88776655', holder_name: 'Karsa Studio' }
    }
  });
  assert.strictEqual(invUnpaid.ok, true);
  assert.strictEqual(invUnpaid.grand_total, 0);

  invUnpaid = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    notifyClient: true,
    invoice: {
      invoice_no: invUnpaid.invoice_no,
      project_id: convRes.project_id,
      title: 'DP 50% Final',
      status: 'UNPAID',
      discount: 0,
      tax_pct: 10,
      items: [{ description: 'DP 50%', qty: 1, unit_price: 3000000 }],
      payment_info: { bank: 'BCA', account_no: '88776655', holder_name: 'Karsa Studio' }
    }
  });
  assert.strictEqual(invUnpaid.grand_total, 3300000);
});

test('37. adminSaveInvoice rejects cross-project edit & adminDeleteInvoice never reuses ID', () => {
  const crossEdit = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { invoice_no: invUnpaid.invoice_no, project_id: 'PRJ-SAAS-TEST', title: 'Hijack', items: [{ description: 'X', qty: 1, unit_price: 100 }] }
  });
  assert.strictEqual(crossEdit.ok, false);

  invDraft = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { project_id: convRes.project_id, title: 'Draft', status: 'DRAFT', items: [{ description: 'Pelunasan', qty: 1, unit_price: 3000000 }] }
  });
  const delInv = callPost({ action: 'adminDeleteInvoice', adminToken, invoiceNo: invDraft.invoice_no });
  assert.strictEqual(delInv.ok, true);

  const nextInv = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { project_id: convRes.project_id, title: 'Termin 2', status: 'DRAFT', items: [{ description: 'Pelunasan', qty: 1, unit_price: 3000000 }] }
  });
  assert.notStrictEqual(nextInv.invoice_no, invDraft.invoice_no);
  invDraft = nextInv;
});

let proofAsset;
test('38. uploadClientAsset enforces category RBAC & keeps client Drive URLs private', () => {
  const badCat = callPost({
    action: 'uploadClientAsset',
    clientToken,
    category: 'deliverable',
    fileName: 'final.pdf',
    mimeType: 'application/pdf',
    base64Data: PDF_B64
  });
  assert.strictEqual(badCat.ok, false);

  proofAsset = callPost({
    action: 'uploadClientAsset',
    clientToken,
    category: 'payment_proof',
    fileName: 'bukti-dp.png',
    mimeType: 'image/png',
    base64Data: PNG_B64
  });
  assert.strictEqual(proofAsset.ok, true);
  assert.strictEqual(proofAsset.file_url, undefined);

  const adminDeliv = callPost({
    action: 'uploadClientAsset',
    adminToken,
    projectId: convRes.project_id,
    category: 'deliverable',
    fileName: 'handover.pdf',
    mimeType: 'application/pdf',
    base64Data: PDF_B64
  });
  assert.strictEqual(adminDeliv.ok, true);
  assert(adminDeliv.view_url, 'Admin upload receives Drive view_url');
});

test('39. submitInvoicePayment transitions UNPAID->VERIFYING, masks proof in getPortalState, & clears paid_at on VOID', () => {
  assert.strictEqual(callPost({ action: 'submitInvoicePayment', clientToken, invoiceNo: invDraft.invoice_no, paymentProofAssetId: proofAsset.asset_id }).ok, false);
  assert.strictEqual(callPost({ action: 'submitInvoicePayment', clientToken, invoiceNo: invUnpaid.invoice_no, paymentProofUrl: 'javascript:alert(1)' }).ok, false);

  const ov39 = callPost({ action: 'adminGetOverview', adminToken });
  const prj39 = ov39.projects.find(x => x.project_id === convRes.project_id);
  callPost({ action: 'adminSaveProject', adminToken, project: { project_id: convRes.project_id, commercial: Object.assign({}, prj39.commercial, { package_price: 'Rp 6.600.000' }) } });
  assert.strictEqual(callPost({ action: 'confirmClientPriceAgreement', clientToken, clientName: 'Klien Uji' }).ok, true);
  const payOk = callPost({
    action: 'submitInvoicePayment',
    clientToken,
    invoiceNo: invUnpaid.invoice_no,
    paymentProofAssetId: proofAsset.asset_id,
    clientNote: 'Sudah transfer'
  });
  assert.strictEqual(payOk.ok, true);
  assert.strictEqual(payOk.status, 'VERIFYING');

  const portal = callPost({ action: 'getPortalState', clientToken, page: 'invoice' });
  assert.strictEqual(portal.invoices.length, 1);
  assert.strictEqual(portal.invoices[0].grand_total, 3300000);
  assert.strictEqual(portal.invoices[0].has_payment_proof, true);
  assert.strictEqual(portal.invoices[0].payment_proof_url, '');
  assert.strictEqual(portal.assets[0].file_url, undefined);

  callPost({ action: 'adminSaveInvoice', adminToken, invoice: { invoice_no: invUnpaid.invoice_no, project_id: convRes.project_id, title: 'DP 50%', status: 'PAID', items: [{ description: 'DP', qty: 1, unit_price: 3300000 }] } });
  assert.strictEqual(callPost({ action: 'submitInvoicePayment', clientToken, invoiceNo: invUnpaid.invoice_no, paymentProofAssetId: proofAsset.asset_id }).ok, false);

  callPost({ action: 'adminSaveInvoice', adminToken, invoice: { invoice_no: invUnpaid.invoice_no, project_id: convRes.project_id, title: 'DP 50%', status: 'VOID', items: [{ description: 'DP', qty: 1, unit_price: 3300000 }] } });
  const invRow = sheets.Invoices._data.find(r => r[0] === invUnpaid.invoice_no);
  assert.strictEqual(invRow[15], '');
});

// 40-43: Submission, Signature Inline/Drive Offload, Review Sync & Cell Limit
let subSmall;
let subBig;
test('40. saveSubmission keeps inline signature <= 40,000 chars & syncs REVISION_NEEDED on DRAFT', () => {
  subSmall = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    summaryText: 'Setuju SOW',
    signatureName: 'Andi',
    payload: { agreed: true, signatureDataUrl: 'data:image/png;base64,' + PNG_B64 }
  });
  assert.strictEqual(subSmall.ok, true);
  assert.strictEqual(subSmall.signature_stored_in_drive, false);

  const revNeed = callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: convRes.project_id,
    pageKey: 'proposal',
    submissionId: subSmall.submission_id,
    reviewStatus: 'REVISION_NEEDED',
    reviewNote: 'Lengkapi nama jabatan'
  });
  assert.strictEqual(revNeed.ok, true);

  const draftAfterRev = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'proposal',
    mode: 'DRAFT',
    payload: { agreed: true, note: 'drafting' }
  });
  assert.strictEqual(draftAfterRev.review_status, 'REVISION_NEEDED');
});

test('41. saveSubmission offloads >40,000 char signature to private Drive & masks URL for client', () => {
  const bigPad = 'A'.repeat(40500);
  const bigPng = 'data:image/png;base64,' + PNG_B64;
  subBig = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    summaryText: 'Setuju SOW v2',
    payload: { agreed: true, signatureTypedName: 'Klien Uji', notes: bigPad, signatureDataUrl: bigPng }
  });
  assert.strictEqual(subBig.ok, true);
  assert.strictEqual(subBig.signature_stored_in_drive, true);

  const portal = callPost({ action: 'getPortalState', clientToken, page: 'proposal' });
  assert.strictEqual(portal.latest_states.proposal.payload.signatureStoredInDrive, true);
  assert.strictEqual(portal.latest_states.proposal.payload.signatureDataUrl, undefined);
});

test('42. adminGetSubmissionDetail returns signature_preview_data_url & adminSetPageReview locks APPROVED', () => {
  const detail = callPost({ action: 'adminGetSubmissionDetail', adminToken, submissionId: subBig.submission_id });
  assert.strictEqual(detail.ok, true);
  assert(detail.submission.signature_preview_data_url.startsWith('data:image/png;base64,'));

  const badRev = callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: 'PRJ-SAAS-TEST',
    pageKey: 'proposal',
    submissionId: subBig.submission_id,
    reviewStatus: 'APPROVED'
  });
  assert.strictEqual(badRev.ok, false);

  const appRes = callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: convRes.project_id,
    pageKey: 'proposal',
    submissionId: subBig.submission_id,
    reviewStatus: 'APPROVED',
    reviewNote: 'Siap lanjut DP',
    notifyClient: true
  });
  assert.strictEqual(appRes.ok, true);

  const lockedSub = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    payload: { agreed: false }
  });
  assert.strictEqual(lockedSub.ok, false);
});

test('43. saveSubmission rejects payload exceeding 48,000 cell limit cleanly', () => {
  const tooBig = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'data',
    mode: 'DRAFT',
    payload: { text: 'X'.repeat(48500) }
  });
  assert.strictEqual(tooBig.ok, false);
  assert.strictEqual(tooBig.error_code, 'VALIDATION');
});

// 44-45: Notifications & Non-destructive Migration
test('44. adminTestNotification triggers email & Telegram fetch', () => {
  const tgBefore = sentTelegram.length;
  const resTg = callPost({ action: 'adminTestNotification', adminToken, channel: 'telegram' });
  assert.strictEqual(resTg.ok, true);
  assert.strictEqual(sentTelegram.length, tgBefore + 1);
  assert(sentTelegram[sentTelegram.length - 1].url.includes('123456789:SECRET_TOKEN_1234567890abcd'));

  const resEm = callPost({ action: 'adminTestNotification', adminToken, channel: 'email' });
  assert.strictEqual(resEm.ok, true);
  assert.strictEqual(resEm.status, 'SENT');
});

test('45. Non-destructive setupAgencyHubDatabase migration & right-side ensureSheet_ columns', () => {
  sheets.Projects._data.push([
    'PRJ-LEGACY-01', '', 'COMPANY_PROFILE', 'Legacy Client', 'old@client.id',
    '998877', 'TRUE', '{}', '{}', '{}', '{}', '{}', '', '2026-01-01 10:00:00'
  ]);
  const legacyRowIdx = sheets.Projects._data.length - 1;
  sheets.Settings._data.push(['ADMIN_PIN', '123456', 'old pin']);
  sheets.Settings._data.push(['CUSTOM_AGENCY_KEY', 'KEEP_ME', 'custom']);

  const migRes = ctx.setupAgencyHubDatabase();
  assert.strictEqual(migRes.ok, true);

  const migProj = sheets.Projects._data[legacyRowIdx];
  assert.strictEqual(migProj[5], '', 'Plaintext access_pin must be cleared');
  assert.strictEqual(migProj[14].length, 32, 'access_token must be generated');
  assert(migProj[15] && migProj[16], 'access_pin_salt & hash must be populated');

  const customRow = sheets.Settings._data.find(r => r[0] === 'CUSTOM_AGENCY_KEY');
  assert.strictEqual(customRow[1], 'KEEP_ME');
  const oldPinRow = sheets.Settings._data.find(r => r[0] === 'ADMIN_PIN');
  assert.strictEqual(oldPinRow[1], '[PINDAHKAN_KE_SCRIPT_PROPERTIES]');

  const verLegacy = callPost({ action: 'verifyClientPin', accessToken: migProj[14], clientPin: '998877' });
  assert.strictEqual(verLegacy.ok, true);

  const testSheet = ctx.ensureSheet_(ssObj, 'Projects', sheets.Projects._data[0].concat(['new_future_col']));
  const hdrs = testSheet._data[0];
  assert.strictEqual(hdrs[hdrs.length - 1], 'new_future_col');
  assert(testSheet._data.length > 2, 'Existing rows preserved');
});

test('45b. Setup seed updates existing blueprint categories to new labels only', () => {
  const bpRows = sheets.Blueprints._data;
  const bpById = (id) => bpRows.find(r => r[0] === id);
  // Simulate rows seeded before the family rename, with admin edits that
  // setup must not overwrite.
  bpById('NARASUMBER_AI_CYBER')[2] = 'Narasumber & Pelatihan';
  bpById('MATERI_PRESENTASI')[2] = 'Narasumber & Pelatihan';
  bpById('AUDIT_KEAMANAN_WEBSITE')[2] = 'Cybersecurity';
  bpById('CHATBOT_WHATSAPP_AI')[2] = 'Aplikasi Web & Chatbot';
  bpById('AI_TRAINER_LLM')[2] = '';
  bpById('NARASUMBER_AI_CYBER')[1] = 'Nama Kustom Admin';
  bpById('NARASUMBER_AI_CYBER')[3] = 'Rp9.999.999';
  bpRows.push(['CUSTOM_X', 'Blueprint Saya', 'Kategori Saya', 'Rp1', 'DP 50%', '-', '{}', '[]', '{}', '2026-01-01']);
  const rowsBefore = bpRows.length;

  const res = ctx.setupAgencyHubDatabase();
  assert.strictEqual(res.ok, true);
  assert.strictEqual(bpRows.length, rowsBefore, 'setup must not duplicate existing blueprints');
  assert.strictEqual(bpById('NARASUMBER_AI_CYBER')[2], 'Acara & Pelatihan');
  assert.strictEqual(bpById('MATERI_PRESENTASI')[2], 'Acara & Pelatihan');
  assert.strictEqual(bpById('AUDIT_KEAMANAN_WEBSITE')[2], 'Keamanan Siber');
  assert.strictEqual(bpById('CHATBOT_WHATSAPP_AI')[2], 'AI & Data', 'chatbot category follows AI & Data taxonomy');
  assert.strictEqual(bpById('AI_TRAINER_LLM')[2], 'AI & Data');
  assert.strictEqual(bpById('NARASUMBER_AI_CYBER')[1], 'Nama Kustom Admin', 'admin-edited name preserved');
  assert.strictEqual(bpById('NARASUMBER_AI_CYBER')[3], 'Rp9.999.999', 'admin-edited price preserved');
  assert.strictEqual(bpById('CUSTOM_X')[2], 'Kategori Saya', 'non-seed blueprint untouched');

  // Idempotent: a second setup run changes nothing further.
  const snapshot = JSON.stringify(bpRows);
  assert.strictEqual(ctx.setupAgencyHubDatabase().ok, true);
  assert.strictEqual(JSON.stringify(bpRows), snapshot);
});

test('46. saveSubmission rejects invalid <=40k signatureDataUrl & blocks signatureDriveFileId spoofing', () => {
  const svgSig = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'revisi',
    mode: 'DRAFT',
    payload: { signatureDataUrl: 'data:image/svg+xml;base64,' + Buffer.from('<svg/>').toString('base64') }
  });
  assert.strictEqual(svgSig.ok, false);

  const jsSig = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'revisi',
    mode: 'DRAFT',
    payload: { signatureDataUrl: 'javascript:alert(1)' }
  });
  assert.strictEqual(jsSig.ok, false);

  // Attempt spoofing signatureDriveFileId to steal an arbitrary file ID
  const spoofSig = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'revisi',
    mode: 'SUBMIT',
    summaryText: 'Spoof test',
    payload: { signatureStoredInDrive: true, signatureDriveFileId: uploadedAtt.drive_file_id }
  });
  assert.strictEqual(spoofSig.ok, true);
  assert.strictEqual(spoofSig.signature_stored_in_drive, false);

  const det = callPost({ action: 'adminGetSubmissionDetail', adminToken, submissionId: spoofSig.submission_id });
  assert.strictEqual(det.ok, true);
  const parsedDet = JSON.parse(det.submission.payload_json);
  assert.strictEqual(parsedDet.signatureDriveFileId, undefined);
  assert.strictEqual(parsedDet.signatureStoredInDrive, undefined);
  assert.strictEqual(det.submission.signature_preview_data_url, '');
});

test('47. adminSaveSettings parses Google Sheets & Drive URLs and switches target spreadsheet safely', () => {
  const badSheet = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { SPREADSHEET_URL: 'not-a-valid-sheet' }
  });
  assert.strictEqual(badSheet.ok, false);

  const missingSheet = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { SPREADSHEET_URL: 'https://docs.google.com/spreadsheets/d/nonexistentSheetId12345/edit' }
  });
  assert.strictEqual(missingSheet.ok, false);
  assert(!scriptProps.TARGET_SPREADSHEET_ID, 'Failed openById must not overwrite TARGET_SPREADSHEET_ID');

  const badDrive = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { ROOT_DRIVE_FOLDER_ID: 'bad!' }
  });
  assert.strictEqual(badDrive.ok, false);

  const okSwitch = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: {
      SPREADSHEET_URL: 'https://docs.google.com/spreadsheets/d/1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk/edit?gid=0#gid=0',
      ROOT_DRIVE_FOLDER_ID: 'https://drive.google.com/drive/folders/1VGmPryh-6vOveD7knxisdwwh2QeiIiaY'
    }
  });
  assert.strictEqual(okSwitch.ok, true);
  assert.strictEqual(scriptProps.TARGET_SPREADSHEET_ID, '1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk');
  assert(altSheets.Settings && altSheets.Projects && altSheets.Blueprints, 'New spreadsheet must be initialized with portal tabs');
  const altDriveRow = altSheets.Settings._data.find(r => r[0] === 'ROOT_DRIVE_FOLDER_ID');
  assert.strictEqual(altDriveRow[1], '1VGmPryh-6vOveD7knxisdwwh2QeiIiaY');

  const ovAlt = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ovAlt.ok, true);
  assert.strictEqual(ovAlt.settings.SPREADSHEET_ID, '1lhNvGJajzoDgKyyUM8AGN9Nsoy60wmiT-lyVogHW3zk');

  ctx.resetTargetSpreadsheet();
  assert.strictEqual(scriptProps.TARGET_SPREADSHEET_ID, undefined);
});

test('48. Multi-email ADMIN_EMAIL validation, setup adminEmail & Stage 0 email delivery with replyTo', () => {
  const badList = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { ADMIN_EMAIL: 'ok@studio.id, bad-email' }
  });
  assert.strictEqual(badList.ok, false);

  const tooMany = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { ADMIN_EMAIL: 'a@x.id, b@x.id, c@x.id, d@x.id, e@x.id, f@x.id' }
  });
  assert.strictEqual(tooMany.ok, false);

  const okList = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { ADMIN_EMAIL: 'lead1@studio.id, lead2@studio.id; lead1@studio.id', EMAIL_ENABLED: true }
  });
  assert.strictEqual(okList.ok, true);

  const ovCheck = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ovCheck.resolved_admin_email, 'lead1@studio.id, lead2@studio.id');

  const beforeMailCount = sentEmails.length;
  const subLead = callPost({
    action: 'submitProjectRequest',
    clientName: 'Calon Klien Baru',
    clientEmail: 'prospek.baru@example.id',
    clientWa: '6281999888777',
    blueprintId: 'COMPANY_PROFILE',
    briefSummary: 'Butuh website company profile.'
  });
  assert.strictEqual(subLead.ok, true);
  assert.strictEqual(subLead.email_status, 'SENT');
  const adminNotification = sentEmails[beforeMailCount];
  assert.strictEqual(adminNotification.to, 'lead1@studio.id, lead2@studio.id');
  assert.strictEqual(adminNotification.replyTo, 'prospek.baru@example.id');

  const testMailRes = callPost({ action: 'adminTestNotification', adminToken, channel: 'email' });
  assert.strictEqual(testMailRes.ok, true);
  assert.strictEqual(testMailRes.target, 'lead1@studio.id, lead2@studio.id');

  // Verify adminSetupPassword accepts optional adminEmail when reset
  const resetRes = ctx.resetAdminPassword();
  const setupWithEmail = callPost({
    action: 'adminSetupPassword',
    password: 'StrongPassword#2026',
    agencyName: 'Studio Sigit',
    adminEmail: 'owner@sigitadi.id, sales@sigitadi.id',
    setupToken: resetRes.setup_token
  });
  assert.strictEqual(setupWithEmail.ok, true);
  adminToken = setupWithEmail.adminToken;
  const ovAfterSetup = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ovAfterSetup.resolved_admin_email, 'owner@sigitadi.id, sales@sigitadi.id');
});

test('49. Smart Auto-Sync endpoints (adminGetSyncStatus, getPortalSyncStatus), version bumps & token rejection', () => {
  const badAdminSync = callPost({ action: 'adminGetSyncStatus', adminToken: 'expired-admin-token' });
  assert.strictEqual(badAdminSync.ok, false);
  assert.strictEqual(badAdminSync.authExpired, true);
  assert.strictEqual(badAdminSync.error_code, 'AUTH_EXPIRED');

  const badClientSync = callPost({ action: 'getPortalSyncStatus', clientToken: 'expired-client-token' });
  assert.strictEqual(badClientSync.ok, false);
  assert.strictEqual(badClientSync.authExpired, true);
  assert.strictEqual(badClientSync.error_code, 'AUTH_EXPIRED');

  const ov0 = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ov0.ok, true);
  assert(ov0.sync_version, 'adminGetOverview must include sync_version');
  const admSync0 = callPost({ action: 'adminGetSyncStatus', adminToken });
  assert.strictEqual(admSync0.ok, true);
  assert.strictEqual(admSync0.sync_version, ov0.sync_version);
  assert(admSync0.server_time, 'adminGetSyncStatus must include server_time');

  const portal0 = callPost({ action: 'getPortalState', clientToken });
  assert.strictEqual(portal0.ok, true);
  assert(portal0.sync_version, 'getPortalState must include sync_version');
  const cliSync0 = callPost({ action: 'getPortalSyncStatus', clientToken });
  assert.strictEqual(cliSync0.ok, true);
  assert.strictEqual(cliSync0.sync_version, portal0.sync_version);

  // Stage 0 lead submission bumps admin sync_version without disturbing unrelated client sync_version
  const leadRes = callPost({
    action: 'submitProjectRequest',
    clientName: 'Prospek Sync',
    clientEmail: 'sync@example.id',
    clientWa: '6281222333444',
    blueprintId: 'COMPANY_PROFILE',
    briefSummary: 'Tes kenaikan sync_version dari Stage 0.'
  });
  assert.strictEqual(leadRes.ok, true);
  const admSync1 = callPost({ action: 'adminGetSyncStatus', adminToken });
  assert.notStrictEqual(admSync1.sync_version, admSync0.sync_version);
  const cliSyncAfterLead = callPost({ action: 'getPortalSyncStatus', clientToken });
  assert.strictEqual(cliSyncAfterLead.sync_version, cliSync0.sync_version);

  // Client submission bumps both client and admin sync_version
  const subRes = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'data',
    mode: 'DRAFT',
    clientName: 'Klien Sync',
    payload: { fields: { BRAND_NAME: 'Brand Sync' } }
  });
  assert.strictEqual(subRes.ok, true);
  assert(subRes.sync_version);
  const cliSync1 = callPost({ action: 'getPortalSyncStatus', clientToken });
  assert.notStrictEqual(cliSync1.sync_version, cliSync0.sync_version);
  assert.strictEqual(cliSync1.sync_version, subRes.sync_version);
  const admSync2 = callPost({ action: 'adminGetSyncStatus', adminToken });
  assert.notStrictEqual(admSync2.sync_version, admSync1.sync_version);

  // Admin milestone save bumps both admin and target project client sync_version
  const msRes = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: convRes.project_id,
    milestones: { urls: { staging: 'https://staging.example.id' }, phases: [] }
  });
  assert.strictEqual(msRes.ok, true);
  const cliSync2 = callPost({ action: 'getPortalSyncStatus', clientToken });
  assert.notStrictEqual(cliSync2.sync_version, cliSync1.sync_version);
  const admSync3 = callPost({ action: 'adminGetSyncStatus', adminToken });
  assert.notStrictEqual(admSync3.sync_version, admSync2.sync_version);

  // Admin settings save & direct sheet edit trigger bump global + admin sync_version
  const setRes = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { AGENCY_TAGLINE: 'Updated Sync Tagline' }
  });
  assert.strictEqual(setRes.ok, true);
  const cliSync3 = callPost({ action: 'getPortalSyncStatus', clientToken });
  assert.notStrictEqual(cliSync3.sync_version, cliSync2.sync_version);

  ctx.onSheetEditBumpSync_({});
  const cliSync4 = callPost({ action: 'getPortalSyncStatus', clientToken });
  assert.notStrictEqual(cliSync4.sync_version, cliSync3.sync_version);
  const admSync4 = callPost({ action: 'adminGetSyncStatus', adminToken });
  assert.notStrictEqual(admSync4.sync_version, admSync3.sync_version);
});

test('50. Multi-item adminSaveInvoice persists item notes, line totals and admin_note', () => {
  const res = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: convRes.project_id,
      title: 'Paket Multi-Item Lengkap',
      status: 'UNPAID',
      discount: 250000,
      tax_pct: 10,
      admin_note: 'Termin pembayaran fleksibel.\nTermasuk domain & SSL tahun pertama.',
      items: [
        { description: 'Desain Landing Page', note: 'Responsif mobile & desktop', qty: 1, unit_price: 2500000 },
        { description: 'Halaman Tambahan', note: 'Tentang Kami & Layanan', qty: 3, unit_price: 500000 },
        { description: 'Setup Domain .com', qty: 1, unit_price: 250000 }
      ]
    }
  });
  assert.strictEqual(res.ok, true);
  // Subtotal = 2,500,000 + 1,500,000 + 250,000 = 4,250,000; - 250,000 = 4,000,000; + 10% tax = 4,400,000
  assert.strictEqual(res.grand_total, 4400000);

  const ov = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ov.ok, true);
  const savedInv = (ov.invoices || []).find(i => i.invoice_no === res.invoice_no);
  assert(savedInv);
  assert.strictEqual(savedInv.items.length, 3);
  assert.strictEqual(savedInv.items[0].note, 'Responsif mobile & desktop');
  assert.strictEqual(savedInv.items[1].qty, 3);
  assert.strictEqual(savedInv.items[2].note, undefined);
  assert(savedInv.admin_note.includes('Termin pembayaran fleksibel.'));
});

test('51. Project margin notes add/delete & archived read-only block', () => {
  const addNote = callPost({
    action: 'adminAddProjectNote',
    adminToken,
    projectId: convRes.project_id,
    tag: 'KEPUTUSAN',
    text: 'Klien menyetujui palet Kraft dan navigasi katalog toko online.',
    author: 'Studio'
  });
  assert.strictEqual(addNote.ok, true);
  assert.strictEqual(addNote.margin_notes.length, 1);
  const noteId = addNote.note.id;

  const archRes = callPost({
    action: 'adminSetProjectArchived',
    adminToken,
    projectId: convRes.project_id,
    archived: true
  });
  assert.strictEqual(archRes.ok, true);
  assert.strictEqual(archRes.is_archived, true);

  const pState = callPost({ action: 'getPortalState', clientToken });
  assert.strictEqual(pState.ok, true);
  assert.strictEqual(pState.is_archived, true);
  assert.strictEqual(pState.margin_notes.length, 1);

  const blockedSave = callPost({
    action: 'saveSubmission',
    clientToken,
    pageKey: 'proposal',
    mode: 'DRAFT',
    summaryText: 'Harus ditolak saat arsip',
    payload: { company: 'Archived Co' }
  });
  assert.strictEqual(blockedSave.ok, false);

  const unarchRes = callPost({
    action: 'adminSetProjectArchived',
    adminToken,
    projectId: convRes.project_id,
    archived: false
  });
  assert.strictEqual(unarchRes.ok, true);
  assert.strictEqual(unarchRes.is_archived, false);

  const delNote = callPost({
    action: 'adminDeleteProjectNote',
    adminToken,
    projectId: convRes.project_id,
    noteId
  });
  assert.strictEqual(delNote.ok, true);
  assert.strictEqual(delNote.margin_notes.length, 0);
});

test('52. adminCheckOverdueInvoices transitions past-due UNPAID invoice to OVERDUE', () => {
  const pastInv = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: convRes.project_id,
      title: 'Invoice Lewat Jatuh Tempo',
      issue_date: '2025-01-01',
      due_date: '2025-01-10',
      status: 'UNPAID',
      items: [{ description: 'Test Overdue Item', qty: 1, unit_price: 500000 }]
    }
  });
  assert.strictEqual(pastInv.ok, true);

  const sweep = callPost({
    action: 'adminCheckOverdueInvoices',
    adminToken,
    notify: false
  });
  assert.strictEqual(sweep.ok, true);
  assert(sweep.updated_count >= 1);
  assert(sweep.overdue_invoices.some(x => x.invoice_no === pastInv.invoice_no));

  const ovAfter = callPost({ action: 'adminGetOverview', adminToken });
  const updatedInv = (ovAfter.invoices || []).find(i => i.invoice_no === pastInv.invoice_no);
  assert(updatedInv);
  assert.strictEqual(updatedInv.status, 'OVERDUE');
});

test('53. uploadClientAsset accepts video/audio & adminSaveSettings clamps MAX_UPLOAD_MB to 15', () => {
  const save100 = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { MAX_UPLOAD_MB: 100 }
  });
  assert.strictEqual(save100.ok, true);
  const ovCheck = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(Number(ovCheck.settings.MAX_UPLOAD_MB), 15);
  const portalCheck = callPost({ action: 'getPortalState', clientToken });
  assert.strictEqual(Number(portalCheck.max_upload_mb), 15);

  const mp4B64 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]).toString('base64');
  const upVid = callPost({
    action: 'uploadClientAsset',
    clientToken,
    category: 'content',
    fileName: 'promo-clip.mp4',
    mimeType: 'video/mp4',
    base64Data: mp4B64
  });
  assert.strictEqual(upVid.ok, true);
  assert.strictEqual(upVid.mime_type, 'video/mp4');

  const mp3B64 = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10]).toString('base64');
  const upAud = callPost({
    action: 'uploadClientAsset',
    clientToken,
    category: 'content',
    fileName: 'voiceover.mp3',
    mimeType: 'audio/mpeg',
    base64Data: mp3B64
  });
  assert.strictEqual(upAud.ok, true);
  assert.strictEqual(upAud.mime_type, 'audio/mpeg');
});

test('54. adminDeleteProject cascades deletion of project, submissions, invoices & assets', () => {
  const tempRes = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-2026-DELTEST',
      client_name: 'Delete Target Co',
      blueprint_id: 'COMPANY_PROFILE'
    }
  });
  assert.strictEqual(tempRes.ok, true);

  const tempInv = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: 'PRJ-2026-DELTEST',
      title: 'Temp Invoice Before Delete',
      items: [{ description: 'Item', qty: 1, unit_price: 250000 }]
    }
  });
  assert.strictEqual(tempInv.ok, true);

  const delRes = callPost({
    action: 'adminDeleteProject',
    adminToken,
    projectId: 'PRJ-2026-DELTEST'
  });
  assert.strictEqual(delRes.ok, true);
  assert.strictEqual(delRes.deleted_project_id, 'PRJ-2026-DELTEST');

  const ov = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual((ov.projects || []).some(p => p.project_id === 'PRJ-2026-DELTEST'), false);
  assert.strictEqual((ov.invoices || []).some(i => i.project_id === 'PRJ-2026-DELTEST'), false);
});

test('55. getPortalMeta exposes client_name & verifyClientPin includePortal returns full portal in 1 round-trip', () => {
  const metaRes = callPost({ action: 'getPortalMeta', accessToken: convRes.access_token });
  assert.strictEqual(metaRes.ok, true);
  assert.strictEqual(metaRes.client_name, 'PT Berkah Mandiri');
  assert(typeof metaRes.agency_tagline === 'string');

  ctx.resetAdminLoginLockout();
  const oneCall = callPost({
    action: 'verifyClientPin',
    accessToken: convRes.access_token,
    clientPin,
    includePortal: true,
    page: 'kickoff'
  });
  assert.strictEqual(oneCall.ok, true);
  assert(oneCall.clientToken && oneCall.clientToken.length === 64);
  assert(oneCall.portal && oneCall.portal.ok === true);
  assert.strictEqual(oneCall.portal.project_id, convRes.project_id);
  assert.strictEqual(oneCall.portal.client_name, 'PT Berkah Mandiri');
  assert(typeof oneCall.portal.updated_at === 'string');
});

test('56. Readable brand-slug portal links & invite PIN enforcement work without weakening PRJ rejection', () => {
  assert.strictEqual(ctx.slugifyClientBrand_('PT Berkah Mandiri'), 'pt-berkah-mandiri');

  const slugMeta = callPost({ action: 'getPortalMeta', accessToken: 'pt-berkah-mandiri' });
  assert.strictEqual(slugMeta.ok, true);
  assert.strictEqual(slugMeta.client_name, 'PT Berkah Mandiri');

  const seqReject = callPost({ action: 'getPortalMeta', accessToken: convRes.project_id });
  assert.strictEqual(seqReject.ok, false);

  ctx.resetAdminLoginLockout();
  const slugUnlock = callPost({
    action: 'verifyClientPin',
    accessToken: 'pt-berkah-mandiri',
    clientPin,
    includePortal: true
  });
  assert.strictEqual(slugUnlock.ok, true);
  assert(slugUnlock.portal && slugUnlock.portal.project_id === convRes.project_id);

  const pinInv = callPost({
    action: 'adminCreateInvite',
    adminToken,
    invite: {
      prospect_name: 'Klien Undangan PIN',
      prospect_email: 'pin-invite@example.com',
      preset_blueprint_id: 'COMPANY_PROFILE'
    }
  });
  assert.strictEqual(pinInv.ok, true);
  assert(typeof pinInv.invite_pin === 'string' && /^\d{6}$/.test(pinInv.invite_pin));

  const missingPinCfg = callPost({
    action: 'getRequestConfig',
    inviteToken: pinInv.invite_token,
    checkInvitePin: true
  });
  assert.strictEqual(missingPinCfg.ok, true);
  assert.strictEqual(missingPinCfg.requires_invite_pin, true);
  assert.strictEqual(missingPinCfg.invite_pin_verified, false);
  assert.strictEqual(missingPinCfg.invite, null);

  const wrongPinCfg = callPost({
    action: 'getRequestConfig',
    inviteToken: pinInv.invite_token,
    invitePin: '000000',
    checkInvitePin: true
  });
  assert.strictEqual(wrongPinCfg.requires_invite_pin, true);
  assert.strictEqual(wrongPinCfg.invite_pin_verified, false);
  assert.strictEqual(wrongPinCfg.pinInvalid, true);

  const validPinCfg = callPost({
    action: 'getRequestConfig',
    inviteToken: pinInv.invite_token,
    invitePin: pinInv.invite_pin,
    checkInvitePin: true
  });
  assert.strictEqual(validPinCfg.ok, true);
  assert.strictEqual(validPinCfg.invite_pin_verified, true);
  assert(validPinCfg.invite && validPinCfg.invite.invite_code === pinInv.invite_code);
});

test('57. Auto invoice numbers include DP/termin code suffixes cleanly', () => {
  assert(/-DP50$/.test(invUnpaid.invoice_no), 'Expected DP50 suffix on DP invoice_no, got: ' + invUnpaid.invoice_no);
  const t30Inv = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: convRes.project_id,
      term_code: 'T30',
      title: 'Termin Progres Pengerjaan',
      items: [{ description: 'Progres 30%', qty: 1, unit_price: 1800000 }]
    }
  });
  assert.strictEqual(t30Inv.ok, true);
  assert(/-T30$/.test(t30Inv.invoice_no), 'Expected T30 suffix, got: ' + t30Inv.invoice_no);

  const plInv = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: convRes.project_id,
      title: 'Termin Pelunasan Akhir',
      items: [{ description: 'Pelunasan Sisa Tagihan', qty: 1, unit_price: 1200000 }]
    }
  });
  assert.strictEqual(plInv.ok, true);
  assert(/-PL$/.test(plInv.invoice_no), 'Expected PL suffix, got: ' + plInv.invoice_no);
});

test('58. Updating AGENCY_WHATSAPP in Settings syncs non-overridden project commercial.developer_contact', () => {
  const newProj = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-WA-GAS',
      client_name: 'Klien WA Test',
      commercial: { sow_number: 'SOW/WA/1', developer_contact: '' }
    }
  });
  assert.strictEqual(newProj.ok, true);

  const customProj = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-WA-CUSTOM',
      client_name: 'Klien WA Custom',
      commercial: { sow_number: 'SOW/WA/2', developer_contact: '628999777666' }
    }
  });
  assert.strictEqual(customProj.ok, true);

  const updSet = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { AGENCY_WHATSAPP: '6285711112222' }
  });
  assert.strictEqual(updSet.ok, true);
  assert.strictEqual(updSet.studio_wa_synced, true);

  let ov = callPost({ action: 'adminGetOverview', adminToken });
  let pSync = ov.projects.find(p => p.project_id === 'PRJ-WA-GAS');
  let pCust = ov.projects.find(p => p.project_id === 'PRJ-WA-CUSTOM');
  assert.strictEqual(pSync.commercial.developer_contact, '6285711112222');
  assert.strictEqual(pCust.commercial.developer_contact, '628999777666');

  const updSet2 = callPost({
    action: 'adminSaveSettings',
    adminToken,
    settings: { AGENCY_WHATSAPP: '6285733334444' }
  });
  assert.strictEqual(updSet2.ok, true);
  ov = callPost({ action: 'adminGetOverview', adminToken });
  pSync = ov.projects.find(p => p.project_id === 'PRJ-WA-GAS');
  pCust = ov.projects.find(p => p.project_id === 'PRJ-WA-CUSTOM');
  assert.strictEqual(pSync.commercial.developer_contact, '6285733334444');
  assert.strictEqual(pCust.commercial.developer_contact, '628999777666');
});

test('59. Project preserves & exposes client_wa from initial request and manual adminSaveProject edits', () => {
  const ov = callPost({ action: 'adminGetOverview', adminToken });
  const convertedProj = ov.projects.find(p => p.project_id === convRes.project_id);
  assert(convertedProj && convertedProj.client_wa, 'Converted project must expose client_wa from lead');

  const manualProj = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-CLIENT-WA',
      client_name: 'Klien Manual WA',
      client_wa: '081299988877',
      commercial: { sow_number: 'SOW/CWA/1' }
    }
  });
  assert.strictEqual(manualProj.ok, true);
  const ovAfter = callPost({ action: 'adminGetOverview', adminToken });
  const savedManual = ovAfter.projects.find(p => p.project_id === 'PRJ-CLIENT-WA');
  assert.strictEqual(savedManual.client_wa, '081299988877');
  assert.strictEqual(savedManual.commercial.client_wa, '081299988877');
});

test('60. Realtime sync_version return values, client_wa in getPortalState, & contact backfill on SUBMIT', () => {
  const portalSt = callPost({ action: 'getPortalState', clientToken, page: 'proposal' });
  assert.strictEqual(portalSt.ok, true);
  assert(portalSt.client_wa && portalSt.commercial && portalSt.commercial.client_wa, 'Client portal must receive resolved client_wa');

  const noteRes = callPost({
    action: 'adminAddProjectNote',
    adminToken,
    projectId: convRes.project_id,
    tag: 'SYNC',
    text: 'Cek realtime sync_version'
  });
  assert.strictEqual(noteRes.ok, true);
  assert(typeof noteRes.sync_version === 'string' && noteRes.sync_version.includes(':'), 'bumpSyncVersion_ must return project sync_version string');

  const blankRes = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-BACKFILL',
      client_name: 'Backfill Client',
      client_email: '',
      client_wa: '',
      access_pin: '654321',
      active_pages: { kickoff: true, proposal: true, data: true }
    }
  });
  assert.strictEqual(blankRes.ok, true);
  const bfLogin = callPost({ action: 'verifyClientPin', accessToken: blankRes.access_token, pin: '654321' });
  assert.strictEqual(bfLogin.ok, true);

  const subBf = callPost({
    action: 'saveSubmission',
    clientToken: bfLogin.clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    clientName: 'Backfill Client',
    clientEmail: 'backfill@client.id',
    signatureName: 'Budi',
    summaryText: 'OK',
    payload: { company: 'Backfill Co', picName: 'Budi', email: 'backfill@client.id', wa: '628111222333', agreed: true, signatureMode: 'type', signatureTypedName: 'Budi' }
  });
  assert.strictEqual(subBf.ok, true);

  const ovAfterBf = callPost({ action: 'adminGetOverview', adminToken });
  const bfProj = ovAfterBf.projects.find(p => p.project_id === 'PRJ-BACKFILL');
  assert.strictEqual(bfProj.client_email, 'backfill@client.id');
  assert.strictEqual(bfProj.client_wa, '628111222333');
});

test('61. Converted projects start with price_agreed:false and confirmClientPriceAgreement unlocks it once priced', () => {
  const lead2 = callPost({
    action: 'submitProjectRequest',
    clientName: 'Negosiasi Co',
    clientEmail: 'nego@co.id',
    clientWa: '628123456000',
    blueprintId: 'COMPANY_PROFILE',
    briefSummary: 'Butuh website company profile'
  });
  assert.strictEqual(lead2.ok, true);
  const conv2 = callPost({
    action: 'adminConvertLeadToProject',
    adminToken,
    requestId: lead2.request_id,
    options: { project_id: 'PRJ-AGREE-01', access_pin: '112233', package_price: 'Ditentukan Setelah Discovery Brief' }
  });
  assert.strictEqual(conv2.ok, true);

  let ov = callPost({ action: 'adminGetOverview', adminToken });
  let prj = ov.projects.find(p => p.project_id === 'PRJ-AGREE-01');
  assert.strictEqual(prj.commercial.price_agreed, false);

  const login2 = callPost({ action: 'verifyClientPin', accessToken: conv2.access_token, clientPin: '112233' });
  assert.strictEqual(login2.ok, true);

  const rejectEmpty = callPost({ action: 'confirmClientPriceAgreement', clientToken: login2.clientToken });
  assert.strictEqual(rejectEmpty.ok, false);

  const setPrice = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-AGREE-01',
      commercial: Object.assign({}, prj.commercial, { package_price: 'Rp 7.500.000' })
    }
  });
  assert.strictEqual(setPrice.ok, true);

  const okAgree = callPost({ action: 'confirmClientPriceAgreement', clientToken: login2.clientToken, clientName: 'Andi Negosiasi' });
  assert.strictEqual(okAgree.ok, true);
  assert.strictEqual(okAgree.commercial.price_agreed, true);
  assert.strictEqual(okAgree.commercial.price_agreed_by, 'Andi Negosiasi');
  assert(okAgree.sync_version && okAgree.sync_version.includes(':'));
});

test('62. Approving proposal review automatically marks commercial.price_agreed true', () => {
  const conv3 = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-AGREE-PROP',
      client_name: 'Prop Agree Co',
      access_pin: '223344',
      commercial: { sow_number: 'SOW/PROP/1', package_price: 'Rp 9.000.000', price_agreed: false },
      active_pages: { kickoff: true, proposal: true, invoice: true }
    }
  });
  assert.strictEqual(conv3.ok, true);
  const cli3 = callPost({ action: 'verifyClientPin', accessToken: conv3.access_token, clientPin: '223344' });
  const subProp = callPost({
    action: 'saveSubmission',
    clientToken: cli3.clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    clientName: 'Prop Agree Co',
    payload: { agreed: true, signatureMode: 'type', signatureTypedName: 'PIC' }
  });
  assert.strictEqual(subProp.ok, true);

  const rev = callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: 'PRJ-AGREE-PROP',
    pageKey: 'proposal',
    submissionId: subProp.submission_id,
    reviewStatus: 'APPROVED'
  });
  assert.strictEqual(rev.ok, true);

  const ov = callPost({ action: 'adminGetOverview', adminToken });
  const prj3 = ov.projects.find(p => p.project_id === 'PRJ-AGREE-PROP');
  assert.strictEqual(prj3.commercial.price_agreed, true);
});

test('63. PDP guard hides developer WhatsApp & uses official email until client agrees to Proposal', () => {
  callPost({ action: 'adminSaveSettings', adminToken, settings: { AGENCY_WHATSAPP: '6285788889999', ADMIN_EMAIL: 'official@studio.id' } });

  const pubCfg = callPost({ action: 'getRequestConfig' });
  assert.strictEqual(pubCfg.ok, true);
  assert.strictEqual(pubCfg.agency_whatsapp, '');
  assert.strictEqual(pubCfg.agency_email, 'official@studio.id');

  const leadPdp = callPost({
    action: 'submitProjectRequest',
    clientName: 'Klien PDP',
    clientEmail: 'pdp@client.id',
    clientWa: '628123450001',
    blueprintId: 'COMPANY_PROFILE',
    briefSummary: 'Cek proteksi PDP nomor WA pengembang'
  });
  assert.strictEqual(leadPdp.ok, true);
  assert.strictEqual(leadPdp.agency_whatsapp, '');
  assert.strictEqual(leadPdp.agency_email, 'official@studio.id');

  const convPdp = callPost({
    action: 'adminConvertLeadToProject',
    adminToken,
    requestId: leadPdp.request_id,
    options: { project_id: 'PRJ-PDP-01', access_pin: '778899' }
  });
  assert.strictEqual(convPdp.ok, true);

  const cliSess = callPost({ action: 'verifyClientPin', accessToken: convPdp.access_token, clientPin: '778899' });
  assert.strictEqual(cliSess.ok, true);

  // Before Proposal submission: WA must be hidden; official email visible
  const preState = callPost({ action: 'getPortalState', clientToken: cliSess.clientToken, page: 'proposal' });
  assert.strictEqual(preState.ok, true);
  assert.strictEqual(preState.proposal_agreed_for_contact, false);
  assert.strictEqual(preState.agency_whatsapp, '');
  assert.strictEqual(preState.commercial.developer_contact, '');
  assert.strictEqual(preState.agency_email, 'official@studio.id');

  // After Client submits signed Proposal agreement: WA unlocks alongside official email
  const propSub = callPost({
    action: 'saveSubmission',
    clientToken: cliSess.clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    clientName: 'Klien PDP',
    clientEmail: 'pdp@client.id',
    payload: { agreed: true, picName: 'Klien PDP', signatureMode: 'type', signatureTypedName: 'Klien PDP' }
  });
  assert.strictEqual(propSub.ok, true);
  assert.strictEqual(propSub.proposal_agreed_for_contact, true);
  assert.strictEqual(propSub.agency_whatsapp, '6285788889999');
  assert.strictEqual(propSub.developer_contact, '6285788889999');
  assert.strictEqual(propSub.agency_email, 'official@studio.id');

  const postState = callPost({ action: 'getPortalState', clientToken: cliSess.clientToken, page: 'proposal' });
  assert.strictEqual(postState.proposal_agreed_for_contact, true);
  assert.strictEqual(postState.agency_whatsapp, '6285788889999');
  assert.strictEqual(postState.commercial.developer_contact, '6285788889999');
  assert.strictEqual(postState.agency_email, 'official@studio.id');

  // Revision requested -> re-masks WA until re-agreed/approved
  callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: 'PRJ-PDP-01',
    pageKey: 'proposal',
    submissionId: propSub.submission_id,
    reviewStatus: 'REVISION_NEEDED',
    reviewNote: 'Revisi PIC'
  });
  const revState = callPost({ action: 'getPortalState', clientToken: cliSess.clientToken, page: 'proposal' });
  assert.strictEqual(revState.proposal_agreed_for_contact, false);
  assert.strictEqual(revState.agency_whatsapp, '');
  assert.strictEqual(revState.commercial.developer_contact, '');

  // Approved -> WA visible alongside email
  callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: 'PRJ-PDP-01',
    pageKey: 'proposal',
    submissionId: propSub.submission_id,
    reviewStatus: 'APPROVED'
  });
  const appState = callPost({ action: 'getPortalState', clientToken: cliSess.clientToken, page: 'proposal' });
  assert.strictEqual(appState.proposal_agreed_for_contact, true);
  assert.strictEqual(appState.agency_whatsapp, '6285788889999');
  assert.strictEqual(appState.commercial.developer_contact, '6285788889999');
  assert.strictEqual(appState.agency_email, 'official@studio.id');
});

test('64. Finalized/approved proposal locks client resubmission & developer offer edits until REVISION_NEEDED', () => {
  const mk = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-PROP-LOCK',
      client_name: 'Lock Proposal Co',
      access_pin: '667788',
      commercial: {
        sow_number: 'SOW/LOCK/01',
        package_price: 'Rp 10.000.000',
        dp_percent: 'DP 50% / Pelunasan 50%',
        timeline_note: '14 Hari Kerja',
        payment_terms: 'Sesuai SOW'
      },
      active_pages: { kickoff: true, proposal: true, data: true, invoice: true, uat: false },
      project_config: {
        in_scope: ['Halaman Profil', 'Formulir Kontak'],
        out_scope: ['Aplikasi Mobile'],
        deliverables: [{ code: 'MOD-01', name: 'Website Utama' }],
        data_blocks: ['brand_identity', 'visual_assets']
      }
    }
  });
  assert.strictEqual(mk.ok, true);

  const cli = callPost({ action: 'verifyClientPin', accessToken: mk.access_token, clientPin: '667788' });
  assert.strictEqual(cli.ok, true);

  const subFinal = callPost({
    action: 'saveSubmission',
    clientToken: cli.clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    clientName: 'Lock Proposal Co',
    payload: { agreed: true, signatureMode: 'type', signatureTypedName: 'Direktur Lock' }
  });
  assert.strictEqual(subFinal.ok, true);

  // Immediately locked after SUBMIT: client cannot re-save DRAFT or re-SUBMIT
  const reDraft = callPost({
    action: 'saveSubmission',
    clientToken: cli.clientToken,
    pageKey: 'proposal',
    mode: 'DRAFT',
    payload: { agreed: false }
  });
  assert.strictEqual(reDraft.ok, false);
  assert.strictEqual(reDraft.error_code, 'VALIDATION');

  const reSub = callPost({
    action: 'saveSubmission',
    clientToken: cli.clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    payload: { agreed: true, notes: 'ubah lagi' }
  });
  assert.strictEqual(reSub.ok, false);

  // Overview & Portal expose proposal_finalized = true
  const ovLocked = callPost({ action: 'adminGetOverview', adminToken });
  const prjLocked = ovLocked.projects.find(p => p.project_id === 'PRJ-PROP-LOCK');
  assert.strictEqual(prjLocked.proposal_finalized, true);
  assert(ovLocked.backend_rev);
  const portLocked = callPost({ action: 'getPortalState', clientToken: cli.clientToken, page: 'proposal' });
  assert.strictEqual(portLocked.proposal_finalized, true);

  // Developer cannot mutate locked commercial price or proposal in_scope
  const badPriceEdit = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-PROP-LOCK',
      commercial: Object.assign({}, prjLocked.commercial, { package_price: 'Rp 99.000.000' })
    }
  });
  assert.strictEqual(badPriceEdit.ok, false);
  assert.strictEqual(badPriceEdit.error_code, 'VALIDATION');

  const badScopeEdit = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-PROP-LOCK',
      project_config: Object.assign({}, prjLocked.project_config, { in_scope: ['Diubah Sepihak'] })
    }
  });
  assert.strictEqual(badScopeEdit.ok, false);
  assert.strictEqual(badScopeEdit.error_code, 'VALIDATION');

  // Developer CAN still toggle downstream pages & stage order without touching proposal offer
  const okStageSave = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-PROP-LOCK',
      active_pages: Object.assign({}, prjLocked.active_pages, { uat: true }),
      project_config: Object.assign({}, prjLocked.project_config, {
        page_order: ['proposal', 'kickoff', 'invoice', 'data', 'uat', 'revisi', 'golive', 'bast']
      })
    }
  });
  assert.strictEqual(okStageSave.ok, true);
  assert.deepStrictEqual(okStageSave.project_config.page_order.slice(0, 3), ['proposal', 'kickoff', 'invoice']);

  // Reopen as REVISION_NEEDED -> unlocks both client & developer
  const revOpen = callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: 'PRJ-PROP-LOCK',
    pageKey: 'proposal',
    submissionId: subFinal.submission_id,
    reviewStatus: 'REVISION_NEEDED',
    reviewNote: 'Buka untuk penyesuaian harga'
  });
  assert.strictEqual(revOpen.ok, true);

  const okEditDuringRev = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-PROP-LOCK',
      commercial: Object.assign({}, prjLocked.commercial, { package_price: 'Rp 11.500.000' })
    }
  });
  assert.strictEqual(okEditDuringRev.ok, true);
});

test('65. Shifted page_order, custom_stages, scope_field_order, data_block_order, and milestones persist across save & overview reload', () => {
  const mkOrd = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-ORDER-01',
      client_name: 'Order Check Studio',
      access_pin: '113355',
      active_pages: { kickoff: true, proposal: true, revisi: true, data: true, invoice: true, uat: true, golive: false, bast: false },
      project_config: {
        in_scope: ['Item A'],
        out_scope: ['Item B'],
        deliverables: [{ code: 'D-01', name: 'Mod A' }],
        data_blocks: ['visual_assets', 'brand_identity'],
        page_order: ['proposal', 'custom_wireframe', 'kickoff', 'data', 'invoice', 'uat', 'revisi', 'golive', 'bast'],
        custom_stages: [{ key: 'custom_wireframe', title: 'Wireframe Awal', desc: 'Konsep UI', active: true, done: false }],
        scope_field_order: ['adm-cfg-out-scope', 'adm-cfg-in-scope', 'adm-cfg-uat', 'adm-cfg-deliverables', 'adm-cfg-golive', 'adm-cfg-bast'],
        data_block_order: ['visual_assets', 'brand_identity', 'custom_db_sosmed', 'domain_hosting', 'sitemap_pages', 'copy_services', 'seo_tracking'],
        custom_data_blocks: [{ key: 'custom_db_sosmed', title: 'Akun Sosial Media', desc: 'IG/TikTok', active: true }]
      }
    }
  });
  assert.strictEqual(mkOrd.ok, true);
  assert(mkOrd.backend_rev);
  assert.deepStrictEqual(mkOrd.project_config.page_order.slice(0, 3), ['proposal', 'custom_wireframe', 'kickoff']);
  assert.deepStrictEqual(mkOrd.project_config.scope_field_order.slice(0, 2), ['adm-cfg-out-scope', 'adm-cfg-in-scope']);
  assert.deepStrictEqual(mkOrd.project_config.data_block_order.slice(0, 3), ['visual_assets', 'brand_identity', 'custom_db_sosmed']);

  const shiftedPhases = [
    { phase: 'Tahap 0', title: 'Proposal Lebih Dulu', status: 'IN_PROGRESS', page_key: 'proposal', enabled: true },
    { phase: 'Tahap 1', title: 'Kickoff Setelahnya', status: 'DONE', page_key: 'kickoff', enabled: true }
  ];
  const msRes = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: 'PRJ-ORDER-01',
    milestones: { urls: { staging: 'https://staging.example.com' }, phases: shiftedPhases }
  });
  assert.strictEqual(msRes.ok, true);
  assert(msRes.backend_rev);

  const ov = callPost({ action: 'adminGetOverview', adminToken });
  const reloaded = ov.projects.find(p => p.project_id === 'PRJ-ORDER-01');
  assert.deepStrictEqual(reloaded.project_config.page_order.slice(0, 3), ['proposal', 'custom_wireframe', 'kickoff']);
  assert.strictEqual(reloaded.project_config.custom_stages[0].key, 'custom_wireframe');
  assert.deepStrictEqual(reloaded.project_config.scope_field_order.slice(0, 2), ['adm-cfg-out-scope', 'adm-cfg-in-scope']);
  assert.deepStrictEqual(reloaded.project_config.data_block_order.slice(0, 3), ['visual_assets', 'brand_identity', 'custom_db_sosmed']);
  assert.strictEqual(reloaded.milestones.phases[0].title, 'Proposal Lebih Dulu');
  assert.strictEqual(reloaded.milestones.phases[1].title, 'Kickoff Setelahnya');
});

test('66. End-to-end milestone status sync & zero-deadlock progression with adminSaveMilestones page_order, PAID invoice, and APPROVED review', () => {
  const mkE2E = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-E2E-FLOW',
      client_name: 'E2E Smooth Co',
      access_pin: '445566',
      commercial: {
        sow_number: 'SOW/E2E/01',
        package_price: 'Rp 12.000.000',
        dp_percent: 'DP 50% / Pelunasan 50%',
        timeline_note: '14 Hari Kerja'
      },
      active_pages: { kickoff: true, proposal: true, revisi: true, data: true, invoice: true, uat: true, golive: true, bast: true }
    }
  });
  assert.strictEqual(mkE2E.ok, true);

  // Shifted phases + page_order saved from Tab 3 adminSaveMilestones persists atomically to project_config.page_order too
  const msSync = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: 'PRJ-E2E-FLOW',
    page_order: ['kickoff', 'proposal', 'invoice', 'data', 'revisi', 'uat', 'golive', 'bast'],
    milestones: {
      urls: { staging: 'https://staging-e2e.example.com' },
      phases: [
        { phase: 'Tahap 0', title: 'Kickoff', status: 'DONE', page_key: 'kickoff', enabled: true },
        { phase: 'Tahap 1', title: 'Proposal', status: 'IN_PROGRESS', page_key: 'proposal', enabled: true },
        { phase: 'Tahap 2', title: 'Tagihan DP', status: 'PENDING', page_key: 'invoice', enabled: true },
        { phase: 'Tahap 3', title: 'Form Data', status: 'PENDING', page_key: 'data', enabled: true },
        { phase: 'Tahap 4', title: 'Revisi', status: 'PENDING', page_key: 'revisi', enabled: true },
        { phase: 'Tahap 5', title: 'UAT', status: 'PENDING', page_key: 'uat', enabled: true },
        { phase: 'Tahap 6', title: 'Go-Live', status: 'PENDING', page_key: 'golive', enabled: true },
        { phase: 'Tahap 7', title: 'BAST', status: 'PENDING', page_key: 'bast', enabled: true }
      ]
    }
  });
  assert.strictEqual(msSync.ok, true);
  assert.deepStrictEqual(msSync.page_order, ['kickoff', 'proposal', 'invoice', 'data', 'revisi', 'uat', 'golive', 'bast']);

  const cliE2E = callPost({ action: 'verifyClientPin', accessToken: mkE2E.access_token, clientPin: '445566' });
  const subP = callPost({
    action: 'saveSubmission',
    clientToken: cliE2E.clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    clientName: 'E2E Smooth Co',
    payload: { agreed: true, signatureMode: 'type', signatureTypedName: 'CEO E2E' }
  });
  assert.strictEqual(subP.ok, true);

  // Approving proposal marks linked milestone 'proposal' -> DONE and advances next active milestone ('invoice') to IN_PROGRESS
  const appP = callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: 'PRJ-E2E-FLOW',
    pageKey: 'proposal',
    submissionId: subP.submission_id,
    reviewStatus: 'APPROVED'
  });
  assert.strictEqual(appP.ok, true);

  let ovFlow = callPost({ action: 'adminGetOverview', adminToken });
  let prjFlow = ovFlow.projects.find(p => p.project_id === 'PRJ-E2E-FLOW');
  assert.strictEqual(prjFlow.milestones.phases[1].status, 'DONE');
  assert.strictEqual(prjFlow.milestones.phases[2].status, 'IN_PROGRESS');

  // Create DP (PAID) and Pelunasan (UNPAID) invoices; marking DP PAID marks invoice milestone DONE & advances data to IN_PROGRESS
  const invDp = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: 'PRJ-E2E-FLOW',
      title: 'DP 50%',
      status: 'PAID',
      items: [{ description: 'Termin DP', qty: 1, unit_price: 6000000 }]
    }
  });
  assert.strictEqual(invDp.ok, true);

  const invFinal = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: 'PRJ-E2E-FLOW',
      title: 'Pelunasan 50%',
      status: 'UNPAID',
      items: [{ description: 'Pelunasan', qty: 1, unit_price: 6000000 }]
    }
  });
  assert.strictEqual(invFinal.ok, true);

  ovFlow = callPost({ action: 'adminGetOverview', adminToken });
  prjFlow = ovFlow.projects.find(p => p.project_id === 'PRJ-E2E-FLOW');
  assert.strictEqual(prjFlow.milestones.phases[2].status, 'DONE');
  assert.strictEqual(prjFlow.milestones.phases[3].status, 'IN_PROGRESS');
  const finalStage = (prjFlow.project_config.custom_stages || []).find(s => s.invoice_no === invFinal.invoice_no);
  assert(finalStage && finalStage.stage_type === 'invoice', 'Pelunasan invoice gets its own dedicated stage');
  assert.deepStrictEqual(prjFlow.project_config.page_order, ['kickoff', 'proposal', 'invoice', 'data', 'revisi', 'uat', finalStage.key, 'golive', 'bast']);
});

test('67. Unified Tab 3 adminSaveMilestones updates milestones, page_order, active_pages, and custom_stages together', () => {
  const unifiedSave = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: 'PRJ-E2E-FLOW',
    page_order: ['kickoff', 'proposal', 'custom_wireframe_unified', 'invoice', 'data', 'revisi', 'uat', 'golive', 'bast'],
    active_pages: { kickoff: true, proposal: true, invoice: true, data: true, revisi: false, uat: true, golive: false, bast: false },
    custom_stages: [
      { key: 'custom_wireframe_unified', title: 'Wireframe Terpadu', desc: 'Tinjau tata letak awal', active: true, done: false }
    ],
    milestones: {
      urls: { design: 'https://figma.com/file/unified' },
      phases: [
        { phase: 'Tahap 0', title: 'Kickoff', status: 'DONE', page_key: 'kickoff', enabled: true },
        { phase: 'Tahap 1', title: 'Proposal', status: 'DONE', page_key: 'proposal', enabled: true },
        { phase: 'Tahap 2', title: 'Wireframe Terpadu', status: 'IN_PROGRESS', page_key: 'custom_wireframe_unified', enabled: true }
      ]
    }
  });
  assert.strictEqual(unifiedSave.ok, true);
  assert.deepStrictEqual(unifiedSave.page_order.slice(0, 3), ['kickoff', 'proposal', 'custom_wireframe_unified']);
  assert.strictEqual(unifiedSave.active_pages.revisi, false);
  assert.strictEqual(unifiedSave.active_pages.uat, true);
  assert.strictEqual(unifiedSave.project_config.custom_stages[0].key, 'custom_wireframe_unified');

  const ovUnified = callPost({ action: 'adminGetOverview', adminToken });
  const prjUnified = ovUnified.projects.find(p => p.project_id === 'PRJ-E2E-FLOW');
  assert.strictEqual(prjUnified.active_pages.uat, true);
  assert.strictEqual(prjUnified.active_pages.golive, false);
  assert.strictEqual(prjUnified.project_config.custom_stages[0].title, 'Wireframe Terpadu');
  assert.strictEqual(prjUnified.milestones.phases[2].page_key, 'custom_wireframe_unified');
});

test('68. Default milestones include invoice phase right after proposal and syncMilestoneStatusForPage_ handles 9-phase and legacy 8-phase projects', () => {
  const created = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-INV-PHASE',
      client_name: 'Invoice Stage Client',
      access_pin: '112233',
      commercial: {
        package_price: 'Rp 3.000.000',
        price_agreed: true,
        price_agreed_at: '2026-12-08T10:00:00Z'
      }
    }
  });
  assert.strictEqual(created.ok, true);
  const ovCreated = callPost({ action: 'adminGetOverview', adminToken });
  const prjCreated = ovCreated.projects.find(p => p.project_id === 'PRJ-INV-PHASE');
  assert(prjCreated, 'New project PRJ-INV-PHASE must exist');
  assert.strictEqual(prjCreated.milestones.phases.length, 9);
  assert.strictEqual(prjCreated.milestones.phases[1].page_key, 'proposal');
  assert.strictEqual(prjCreated.milestones.phases[2].page_key, 'invoice');
  assert.strictEqual(prjCreated.milestones.phases[2].enabled, true);

  const paid = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: 'PRJ-INV-PHASE',
      title: 'DP 50%',
      status: 'PAID',
      items: [{ description: 'Termin DP', qty: 1, unit_price: 1500000 }]
    }
  });
  assert.strictEqual(paid.ok, true);
  const ov = callPost({ action: 'adminGetOverview', adminToken });
  const prj9 = ov.projects.find(p => p.project_id === 'PRJ-INV-PHASE');
  assert.strictEqual(prj9.milestones.phases[2].status, 'DONE');

  // Legacy 8-phase project fallback mapping (index 3 -> revisi, index 4 -> data)
  const legacyMs = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: 'PRJ-E2E-FLOW',
    milestones: {
      phases: [
        { phase: 'Tahap 0', title: 'Kickoff', status: 'DONE' },
        { phase: 'Tahap 1', title: 'Proposal', status: 'DONE' },
        { phase: 'Tahap 2', title: 'Data & Materi', status: 'IN_PROGRESS' },
        { phase: 'Tahap 3', title: 'Build', status: 'PENDING' },
        { phase: 'Tahap 4', title: 'Revisi', status: 'PENDING' },
        { phase: 'Tahap 5', title: 'UAT', status: 'PENDING' },
        { phase: 'Tahap 6', title: 'Go-Live', status: 'PENDING' },
        { phase: 'Tahap 7', title: 'BAST', status: 'PENDING' }
      ]
    }
  });
  assert.strictEqual(legacyMs.ok, true);
  const revLegacy = callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: 'PRJ-E2E-FLOW',
    pageKey: 'uat',
    reviewStatus: 'APPROVED',
    note: 'Legacy 8-phase UAT ok'
  });
  assert.strictEqual(revLegacy.ok, true);
  const ovLegacy = callPost({ action: 'adminGetOverview', adminToken });
  const prj8 = ovLegacy.projects.find(p => p.project_id === 'PRJ-E2E-FLOW');
  assert.strictEqual(prj8.milestones.phases[5].status, 'DONE');
});

test('69. Enabling Tampil in adminSaveMilestones exposes checked tabs & custom stages to client getPortalState and adminPreviewPortal', () => {
  const ovBefore = callPost({ action: 'adminGetOverview', adminToken });
  const prjBefore = ovBefore.projects.find(p => p.project_id === 'PRJ-INV-PHASE');
  assert(prjBefore, 'PRJ-INV-PHASE must exist');

  const saveTampil = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: 'PRJ-INV-PHASE',
    page_order: ['kickoff', 'proposal', 'invoice', 'data', 'revisi', 'uat', 'golive', 'bast', 'custom_demo'],
    active_pages: { kickoff: true, proposal: true, invoice: true, data: true, revisi: true, uat: true, golive: true, bast: true },
    custom_stages: [{ key: 'custom_demo', title: 'Demo Fitur', desc: 'Cek demo', active: true, done: false }],
    milestones: {
      urls: {},
      phases: [
        { phase: 'Tahap 0', title: 'Kickoff', status: 'DONE', page_key: 'kickoff', enabled: true },
        { phase: 'Tahap 1', title: 'Proposal', status: 'IN_PROGRESS', page_key: 'proposal', enabled: true },
        { phase: 'Tahap 2', title: 'Tagihan', status: 'PENDING', page_key: 'invoice', enabled: true },
        { phase: 'Tahap 3', title: 'Data', status: 'PENDING', page_key: 'data', enabled: true },
        { phase: 'Tahap 4', title: 'Revisi', status: 'PENDING', page_key: 'revisi', enabled: true },
        { phase: 'Tahap 5', title: 'UAT', status: 'PENDING', page_key: 'uat', enabled: true },
        { phase: 'Tahap 6', title: 'Go-Live', status: 'PENDING', page_key: 'golive', enabled: true },
        { phase: 'Tahap 7', title: 'BAST', status: 'PENDING', page_key: 'bast', enabled: true },
        { phase: 'Tahap 8', title: 'Demo Fitur', status: 'PENDING', page_key: 'custom_demo', enabled: true }
      ]
    }
  });
  assert.strictEqual(saveTampil.ok, true);
  assert.strictEqual(saveTampil.active_pages.revisi, true);
  assert.strictEqual(saveTampil.active_pages.uat, true);
  assert.strictEqual(saveTampil.active_pages.golive, true);
  assert.strictEqual(saveTampil.active_pages.bast, true);

  const previewRes = callPost({ action: 'adminPreviewPortal', adminToken, projectId: 'PRJ-INV-PHASE' });
  assert.strictEqual(previewRes.ok, true);
  assert.strictEqual(previewRes.active_pages.revisi, true);
  assert.strictEqual(previewRes.active_pages.uat, true);
  assert.strictEqual(previewRes.project_config.custom_stages[0].active, true);

  const pinVerify = callPost({ action: 'verifyClientPin', accessToken: prjBefore.access_token, pin: '112233', includePortal: true });
  assert.strictEqual(pinVerify.ok, true);
  assert.strictEqual(pinVerify.portal.active_pages.revisi, true);
  assert.strictEqual(pinVerify.portal.active_pages.uat, true);
  assert.strictEqual(pinVerify.portal.active_pages.golive, true);
  assert.strictEqual(pinVerify.portal.active_pages.bast, true);
  assert.strictEqual(pinVerify.portal.project_config.custom_stages[0].active, true);
});

test('70. Custom billing stage (stage_type: invoice) exposes full invoices and allows payment proof / confirmation / PAID sync even when built-in invoice tab is disabled', () => {
  callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-CUST-INV',
      client_name: 'Custom Billing Client',
      access_pin: '246810',
      commercial: {
        package_price: 'Rp 5.000.000',
        price_agreed: false
      }
    }
  });
  const saveCust = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: 'PRJ-CUST-INV',
    page_order: ['kickoff', 'proposal', 'custom_pelunasan_akhir'],
    active_pages: { kickoff: true, proposal: true, invoice: false, data: false, revisi: false, uat: false, golive: false, bast: false },
    custom_stages: [
      { key: 'custom_pelunasan_akhir', title: 'Pelunasan Akhir Proyek', desc: 'Tagihan pelunasan 50%', stage_type: 'invoice', active: true, done: false }
    ],
    milestones: {
      urls: {},
      phases: [
        { phase: 'Tahap 0', title: 'Kickoff', status: 'DONE', page_key: 'kickoff', enabled: true },
        { phase: 'Tahap 1', title: 'Proposal', status: 'DONE', page_key: 'proposal', enabled: true },
        { phase: 'Tahap 2', title: 'Pelunasan Akhir Proyek', status: 'IN_PROGRESS', termin_badge: 'Pelunasan', page_key: 'custom_pelunasan_akhir', enabled: true }
      ]
    }
  });
  assert.strictEqual(saveCust.ok, true);
  assert.strictEqual(saveCust.project_config.custom_stages[0].stage_type, 'invoice');

  const invCust = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: 'PRJ-CUST-INV',
      title: 'Tagihan Pelunasan 50%',
      status: 'UNPAID',
      items: [{ description: 'Pelunasan Website', qty: 1, unit_price: 2500000 }]
    }
  });
  assert.strictEqual(invCust.ok, true);

  const ovCust = callPost({ action: 'adminGetOverview', adminToken });
  const prjCust = ovCust.projects.find(p => p.project_id === 'PRJ-CUST-INV');
  const pinCust = callPost({ action: 'verifyClientPin', accessToken: prjCust.access_token, pin: '246810', includePortal: true });
  assert.strictEqual(pinCust.ok, true);
  assert.strictEqual(pinCust.portal.invoices.length, 1);
  assert.strictEqual(pinCust.portal.invoices[0].invoice_no, invCust.invoice_no);

  const agreeCust = callPost({
    action: 'confirmClientPriceAgreement',
    clientToken: pinCust.clientToken,
    clientName: 'Custom Billing Client'
  });
  assert.strictEqual(agreeCust.ok, true);
  assert.strictEqual(agreeCust.commercial.price_agreed, true);

  const payCust = callPost({
    action: 'submitInvoicePayment',
    clientToken: pinCust.clientToken,
    invoiceNo: invCust.invoice_no,
    paymentProofUrl: 'https://example.com/bukti-pelunasan.jpg',
    clientNote: 'Transfer pelunasan via custom billing tab'
  });
  assert.strictEqual(payCust.ok, true);
  assert.strictEqual(payCust.status, 'VERIFYING');

  const paidCust = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      invoice_no: invCust.invoice_no,
      project_id: 'PRJ-CUST-INV',
      title: 'Tagihan Pelunasan 50%',
      status: 'PAID',
      items: [{ description: 'Pelunasan Website', qty: 1, unit_price: 2500000 }]
    }
  });
  assert.strictEqual(paidCust.ok, true);
  const ovAfterPaid = callPost({ action: 'adminGetOverview', adminToken });
  const prjAfterPaid = ovAfterPaid.projects.find(p => p.project_id === 'PRJ-CUST-INV');
  assert.strictEqual(prjAfterPaid.milestones.phases[2].status, 'DONE');
});

test('71. Submitting proposal automatically sets commercial.price_agreed across all multi-termin billing stages', () => {
  callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-MULTI-TERM',
      client_name: 'PT Multi Termin',
      access_pin: '135790',
      active_pages: { kickoff: true, proposal: true, invoice: true, data: true, revisi: false, uat: false, golive: false, bast: false },
      commercial: {
        package_price: 'Rp 9.000.000',
        dp_percent: 'DP 40% / Termin 30% / Pelunasan 30%',
        price_agreed: false
      }
    }
  });
  const ovMulti = callPost({ action: 'adminGetOverview', adminToken });
  const prjMulti = ovMulti.projects.find(p => p.project_id === 'PRJ-MULTI-TERM');
  const pinMulti = callPost({ action: 'verifyClientPin', accessToken: prjMulti.access_token, pin: '135790', includePortal: true });
  assert.strictEqual(pinMulti.ok, true);
  assert.strictEqual(pinMulti.portal.commercial.price_agreed, false);

  const subProp = callPost({
    action: 'saveSubmission',
    clientToken: pinMulti.clientToken,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    clientName: 'Budi Santoso',
    clientEmail: 'budi@multitermin.co.id',
    signatureName: 'Budi Santoso',
    summaryText: 'Setuju proposal dan 3 termin pembayaran',
    payload: { agreed: true, signatureDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }
  });
  assert.strictEqual(subProp.ok, true);

  const stateAfterProp = callPost({ action: 'getPortalState', clientToken: pinMulti.clientToken });
  assert.strictEqual(stateAfterProp.ok, true);
  assert.strictEqual(stateAfterProp.commercial.price_agreed, true);
  assert.strictEqual(stateAfterProp.commercial.price_agreed_by, 'Budi Santoso');
  assert(Boolean(stateAfterProp.commercial.price_agreed_at), 'price_agreed_at should be recorded from proposal submission');

  const invDpMt = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { project_id: 'PRJ-MULTI-TERM', term_code: 'DP', title: 'DP 50%', status: 'UNPAID', items: [{ description: 'DP 50%', qty: 1, unit_price: 4500000 }] }
  });
  const invPlMt = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { project_id: 'PRJ-MULTI-TERM', term_code: 'PL', title: 'Pelunasan 50%', status: 'UNPAID', items: [{ description: 'Pelunasan 50%', qty: 1, unit_price: 4500000 }] }
  });
  assert.strictEqual(invDpMt.ok, true);
  assert.strictEqual(invPlMt.ok, true);

  callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { invoice_no: invDpMt.invoice_no, project_id: 'PRJ-MULTI-TERM', title: 'DP 50%', status: 'PAID', items: [{ description: 'DP 50%', qty: 1, unit_price: 4500000 }] }
  });
  const ovMidMt = callPost({ action: 'adminGetOverview', adminToken });
  const prjMidMt = ovMidMt.projects.find(p => p.project_id === 'PRJ-MULTI-TERM');
  const dpPhaseMid = prjMidMt.milestones.phases.find(ph => ph.invoice_no === invDpMt.invoice_no);
  const plPhaseMid = prjMidMt.milestones.phases.find(ph => ph.invoice_no === invPlMt.invoice_no);
  assert(dpPhaseMid && dpPhaseMid.status === 'DONE', 'Paid DP stage card should become DONE');
  assert(plPhaseMid && plPhaseMid.status === 'IN_PROGRESS', 'Unpaid Pelunasan stage card should stay IN_PROGRESS');
  assert.strictEqual(prjMidMt.milestones.phases[3].status, 'IN_PROGRESS');

  callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { invoice_no: invPlMt.invoice_no, project_id: 'PRJ-MULTI-TERM', title: 'Pelunasan 50%', status: 'PAID', items: [{ description: 'Pelunasan 50%', qty: 1, unit_price: 4500000 }] }
  });
  const ovEndMt = callPost({ action: 'adminGetOverview', adminToken });
  const prjEndMt = ovEndMt.projects.find(p => p.project_id === 'PRJ-MULTI-TERM');
  const plPhaseEnd = prjEndMt.milestones.phases.find(ph => ph.invoice_no === invPlMt.invoice_no);
  assert(plPhaseEnd && plPhaseEnd.status === 'DONE', 'Paid Pelunasan stage card should become DONE');
});

test('72. Creating, updating, paying, and deleting invoices automatically syncs dedicated stage cards without manual custom stages', () => {
  const mkAuto = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-AUTO-STAGE',
      client_name: 'Auto Stage Sync Co',
      access_pin: '246810',
      commercial: { package_price: 'Rp 10.000.000', dp_percent: 'DP 50% / Progres 30% / Pelunasan 20%', price_agreed: true },
      active_pages: { kickoff: true, proposal: true, invoice: true, data: true, revisi: true, uat: true, golive: true, bast: true }
    }
  });
  assert.strictEqual(mkAuto.ok, true);

  const invDp = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { project_id: 'PRJ-AUTO-STAGE', term_code: 'DP50', title: 'Termin DP 50%', due_date: '2026-12-12', status: 'UNPAID', items: [{ description: 'DP 50%', qty: 1, unit_price: 5000000 }] }
  });
  const invMid = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { project_id: 'PRJ-AUTO-STAGE', term_code: 'T30', title: 'Termin Progres 30%', due_date: '2026-12-18', status: 'UNPAID', items: [{ description: 'Progres 30%', qty: 1, unit_price: 3000000 }] }
  });
  const invPl = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { project_id: 'PRJ-AUTO-STAGE', term_code: 'PL20', title: 'Termin Pelunasan Akhir', due_date: '2026-12-25', status: 'DRAFT', items: [{ description: 'Pelunasan 20%', qty: 1, unit_price: 2000000 }] }
  });
  assert(invDp.ok && invMid.ok && invPl.ok);

  let ov = callPost({ action: 'adminGetOverview', adminToken });
  let prj = ov.projects.find(p => p.project_id === 'PRJ-AUTO-STAGE');
  let phases = prj.milestones.phases;
  // Total = 9 defaults + 2 auto-created dedicated billing stages = 11 phases
  assert.strictEqual(phases.length, 11);
  const customStages = prj.project_config.custom_stages || [];
  assert.strictEqual(customStages.length, 2);
  const cstMid = customStages.find(c => c.invoice_no === invMid.invoice_no);
  const cstPl = customStages.find(c => c.invoice_no === invPl.invoice_no);
  assert(cstMid && cstMid.stage_type === 'invoice' && cstMid.active === true);
  assert(cstPl && cstPl.stage_type === 'invoice' && cstPl.active === false);
  const dpIdx = phases.findIndex(p => p.invoice_no === invDp.invoice_no);
  const midIdx = phases.findIndex(p => p.invoice_no === invMid.invoice_no);
  const plIdx = phases.findIndex(p => p.invoice_no === invPl.invoice_no);
  const goIdx = phases.findIndex(p => p.page_key === 'golive');
  assert.strictEqual(dpIdx, 2);
  assert.strictEqual(phases[dpIdx].page_key, 'invoice');
  assert.strictEqual(phases[midIdx].page_key, cstMid.key);
  assert.strictEqual(phases[plIdx].page_key, cstPl.key);
  assert(midIdx > 2 && midIdx < plIdx, 'Progress invoice stage should sit between DP and Pelunasan');
  assert.strictEqual(plIdx, goIdx - 1, 'Pelunasan invoice stage should sit right before Go-Live');
  assert(prj.project_config.page_order.indexOf(cstMid.key) !== -1);
  assert.strictEqual(prj.project_config.page_order.indexOf(cstPl.key), prj.project_config.page_order.indexOf('golive') - 1);
  assert.strictEqual(phases[dpIdx].termin_badge, 'DP 50%');
  assert.strictEqual(phases[dpIdx].target_date, '2026-12-12');
  assert.strictEqual(phases[dpIdx].enabled, true);
  assert.strictEqual(phases[plIdx].enabled, false, 'DRAFT invoice stage starts hidden until published');

  // Publishing DRAFT invoice enables both its stage card and its dedicated client tab automatically
  const pubPl = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { invoice_no: invPl.invoice_no, project_id: 'PRJ-AUTO-STAGE', title: 'Termin Pelunasan Akhir', status: 'UNPAID', items: [{ description: 'Pelunasan 20%', qty: 1, unit_price: 2000000 }] }
  });
  assert.strictEqual(pubPl.ok, true);
  ov = callPost({ action: 'adminGetOverview', adminToken });
  prj = ov.projects.find(p => p.project_id === 'PRJ-AUTO-STAGE');
  const publishedPl = prj.milestones.phases.find(p => p.invoice_no === invPl.invoice_no);
  const publishedCstPl = (prj.project_config.custom_stages || []).find(c => c.invoice_no === invPl.invoice_no);
  assert.strictEqual(publishedPl.enabled, true);
  assert.strictEqual(publishedPl.status, 'IN_PROGRESS');
  assert.strictEqual(publishedCstPl.active, true);

  // Client submits proof -> stage stays IN_PROGRESS
  const cli = callPost({ action: 'verifyClientPin', accessToken: mkAuto.access_token, pin: '246810' });
  const proofRes = callPost({
    action: 'submitInvoicePayment',
    clientToken: cli.clientToken,
    invoiceNo: invDp.invoice_no,
    paymentProofUrl: 'https://example.com/proof-dp.jpg',
    clientNote: 'Transfer DP 50%'
  });
  assert.strictEqual(proofRes.ok, true);
  assert.strictEqual(proofRes.status, 'VERIFYING');

  // Deleting extra invoices removes their stage card, custom_stages entry, and page_order slot; deleting last invoice restores generic placeholder
  callPost({ action: 'adminDeleteInvoice', adminToken, invoiceNo: invMid.invoice_no });
  callPost({ action: 'adminDeleteInvoice', adminToken, invoiceNo: invPl.invoice_no });
  ov = callPost({ action: 'adminGetOverview', adminToken });
  prj = ov.projects.find(p => p.project_id === 'PRJ-AUTO-STAGE');
  assert.strictEqual(prj.milestones.phases.length, 9);
  assert.strictEqual((prj.project_config.custom_stages || []).length, 0);
  assert.strictEqual(prj.project_config.page_order.indexOf(cstMid.key), -1);
  assert.strictEqual(prj.project_config.page_order.indexOf(cstPl.key), -1);
  assert.strictEqual(prj.milestones.phases.some(p => p.invoice_no === invMid.invoice_no), false);

  callPost({ action: 'adminDeleteInvoice', adminToken, invoiceNo: invDp.invoice_no });
  ov = callPost({ action: 'adminGetOverview', adminToken });
  prj = ov.projects.find(p => p.project_id === 'PRJ-AUTO-STAGE');
  assert.strictEqual(prj.milestones.phases.length, 9);
  const restored = prj.milestones.phases[2];
  assert.strictEqual(restored.page_key, 'invoice');
  assert(!restored.invoice_no, 'Deleting final invoice must restore unclaimed placeholder');
});

test('73. Existing/legacy PAID invoice never disappears from stages when overview loads or when a new invoice is created', () => {
  const mkLeg = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-LEGACY-PAID',
      client_name: 'Legacy Paid Client',
      access_pin: '554433',
      commercial: { package_price: 'Rp 8.000.000', price_agreed: true },
      active_pages: { kickoff: true, proposal: true, invoice: true, data: true, revisi: false, uat: false, golive: true, bast: false }
    }
  });
  assert.strictEqual(mkLeg.ok, true);

  const paidOld = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { project_id: 'PRJ-LEGACY-PAID', term_code: 'DP50', title: 'DP Awal Lunas', status: 'PAID', items: [{ description: 'DP 50%', qty: 1, unit_price: 4000000 }] }
  });
  assert.strictEqual(paidOld.ok, true);

  // Simulate pre-R-083 unclaimed placeholder on disk (no invoice_no saved on milestones yet)
  callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: 'PRJ-LEGACY-PAID',
    milestones: {
      urls: {},
      phases: ctx.defaultMilestones_().phases
    }
  });

  // Overview & Client Portal read views reconcile missing legacy PAID invoice automatically
  const ovRec = callPost({ action: 'adminGetOverview', adminToken });
  const prjRec = ovRec.projects.find(p => p.project_id === 'PRJ-LEGACY-PAID');
  const paidCardOnRead = prjRec.milestones.phases.find(p => p.invoice_no === paidOld.invoice_no);
  assert(paidCardOnRead && paidCardOnRead.status === 'DONE' && paidCardOnRead.enabled === true, 'Legacy PAID invoice must reconcile on overview read');

  // Adding a 2nd invoice preserves legacy PAID invoice on stage 2 and creates a separate stage for the 2nd invoice
  const newTerm2 = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: { project_id: 'PRJ-LEGACY-PAID', term_code: 'PL50', title: 'Pelunasan Akhir', status: 'UNPAID', items: [{ description: 'Pelunasan', qty: 1, unit_price: 4000000 }] }
  });
  assert.strictEqual(newTerm2.ok, true);

  const ovAfter2 = callPost({ action: 'adminGetOverview', adminToken });
  const prjAfter2 = ovAfter2.projects.find(p => p.project_id === 'PRJ-LEGACY-PAID');
  const paidStillThere = prjAfter2.milestones.phases.find(p => p.invoice_no === paidOld.invoice_no);
  const term2Card = prjAfter2.milestones.phases.find(p => p.invoice_no === newTerm2.invoice_no);
  assert(paidStillThere && paidStillThere.status === 'DONE' && paidStillThere.enabled === true, 'PAID invoice must remain visible after 2nd invoice created');
  assert(term2Card && term2Card.page_key !== paidStillThere.page_key, '2nd invoice gets its own separate stage card & tab');
});

test('74. Frontend Client Portal milestone status respects PENDING / IN_PROGRESS / DONE from Developer Mode Tab 3 (Edelweiss regression)', () => {
  const noop = () => {};
  const makeDummyEl = () => ({
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute: noop,
    getAttribute: () => '',
    addEventListener: noop,
    querySelectorAll: () => [],
    querySelector: () => null,
    innerHTML: '',
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    style: {}
  });
  const winStub = {
    location: { search: '', href: 'https://agency.sigitadi.id/', origin: 'https://agency.sigitadi.id', pathname: '/' },
    addEventListener: noop,
    dispatchEvent: noop,
    navigator: { language: 'id-ID' },
    sessionStorage: { getItem: () => '', setItem: noop, removeItem: noop },
    localStorage: { getItem: () => '', setItem: noop, removeItem: noop },
    URL: URL
  };
  winStub.window = winStub;
  winStub.document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noop,
    documentElement: { lang: 'id' },
    createElement: makeDummyEl
  };

  const clientSandbox = vm.createContext({
    window: winStub,
    document: winStub.document,
    navigator: winStub.navigator,
    sessionStorage: winStub.sessionStorage,
    localStorage: winStub.localStorage,
    URL: URL,
    CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
    console: console,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval
  });

  ['config.js', 'currency.js', 'i18n.js', 'qrcode.js', 'ui-utils.js', 'api.js', 'client-portal.js'].forEach((fname) => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', fname), 'utf8');
    vm.runInContext(src, clientSandbox, { filename: fname });
  });

  const Client = clientSandbox.window.AgencyHubClient;
  assert(Client && typeof Client.getVisibleClientMilestones === 'function', 'AgencyHubClient helpers exported');

  // Reproduce Edelweiss scenario: Developer explicitly set stages to IN_PROGRESS / PENDING in Tab 3
  // even though proposal price_agreed = true, kickoff was touched, or client submitted data/uat/custom stage had stale done=true
  const edelweissData = {
    project_id: 'PRJ-EDELWEISS',
    client_name: 'Edelweiss',
    proposal_agreed_for_contact: true,
    commercial: { package_price: 'Rp 0', price_agreed: true },
    active_pages: {
      kickoff: true,
      proposal: true,
      invoice: true,
      data: true,
      revisi: true,
      uat: true,
      golive: true,
      bast: true,
      custom_1: true
    },
    project_config: {
      page_order: ['kickoff', 'proposal', 'invoice', 'data', 'custom_1', 'revisi', 'uat', 'golive', 'bast'],
      custom_stages: [
        { key: 'custom_1', title: 'Setup Katalog', stage_type: 'info', active: true, done: true }
      ]
    },
    review_status: {
      proposal: { status: 'APPROVED' }
    },
    latest_states: {
      proposal: { mode: 'SUBMIT' },
      data: { mode: 'SUBMIT' },
      uat: { mode: 'SUBMIT' }
    },
    invoices: [
      { invoice_no: 'INV-EDEL-01', title: 'DP 50%', status: 'UNPAID', grand_total: 2500000 }
    ],
    milestones: {
      urls: {},
      phases: [
        { phase: 'Tahap 0', title: 'Kickoff & Panduan Portal', status: 'IN_PROGRESS', page_key: 'kickoff', enabled: true },
        { phase: 'Tahap 1', title: 'Proposal & Scope Kerja', status: 'IN_PROGRESS', page_key: 'proposal', enabled: true },
        { phase: 'Tahap 2', title: 'Tagihan DP 50%', status: 'PENDING', page_key: 'invoice', invoice_no: 'INV-EDEL-01', enabled: true },
        { phase: 'Tahap 3', title: 'Data & Aset Bisnis', status: 'IN_PROGRESS', page_key: 'data', enabled: true },
        { phase: 'Tahap 4', title: 'Setup Katalog', status: 'IN_PROGRESS', page_key: 'custom_1', enabled: true },
        { phase: 'Tahap 5', title: 'Uji Coba (UAT)', status: 'PENDING', page_key: 'uat', enabled: true },
        { phase: 'Tahap 6', title: 'Peluncuran Live', status: 'DONE', page_key: 'golive', enabled: true }
      ]
    }
  };

  const vis = Client.getVisibleClientMilestones(edelweissData).visible;
  const byKey = {};
  vis.forEach((item) => { byKey[item.linkedKey] = item; });

  assert.strictEqual(byKey.kickoff.isDone, false, 'kickoff IN_PROGRESS must NOT show DONE');
  assert.strictEqual(byKey.kickoff.isInProgress, true, 'kickoff IN_PROGRESS must show IN_PROGRESS');

  assert.strictEqual(byKey.proposal.isDone, false, 'proposal IN_PROGRESS must NOT be overridden to DONE by price_agreed/SUBMIT/APPROVED');
  assert.strictEqual(byKey.proposal.isInProgress, true, 'proposal IN_PROGRESS must show IN_PROGRESS');

  assert.strictEqual(byKey.invoice.isDone, false, 'invoice explicitly PENDING must NOT show DONE');
  assert.strictEqual(byKey.invoice.isInProgress, false, 'invoice explicitly PENDING must stay PENDING (Terjadwal), not forced IN_PROGRESS');

  assert.strictEqual(byKey.data.isDone, false, 'data SUBMIT with IN_PROGRESS must NOT show DONE');
  assert.strictEqual(byKey.data.isInProgress, true, 'data SUBMIT with IN_PROGRESS must show IN_PROGRESS');

  assert.strictEqual(byKey.custom_1.isDone, false, 'custom stage IN_PROGRESS must NOT be overridden by stale custom.done=true');
  assert.strictEqual(byKey.custom_1.isInProgress, true, 'custom stage IN_PROGRESS must show IN_PROGRESS');
  assert.strictEqual(Client.getCustomStageEffectiveStatus(edelweissData.project_config.custom_stages[0], edelweissData), 'IN_PROGRESS');

  assert.strictEqual(byKey.uat.isDone, false, 'uat SUBMIT with PENDING must stay PENDING');
  assert.strictEqual(byKey.uat.isInProgress, false, 'uat PENDING must NOT show IN_PROGRESS or DONE');

  assert.strictEqual(byKey.golive.isDone, true, 'golive DONE must show DONE');
  assert.strictEqual(byKey.golive.isInProgress, false, 'golive DONE has isInProgress=false');

  assert.strictEqual(Client.isClientPageStageDone('kickoff', edelweissData), false);
  assert.strictEqual(Client.isClientPageStageDone('proposal', edelweissData), false);
  assert.strictEqual(Client.isClientPageStageDone('data', edelweissData), false);
  assert.strictEqual(Client.isClientPageStageDone('golive', edelweissData), true);
});

test('75. Backend adminSaveMilestones & adminSetPageReview keep custom_stages.done synchronized with milestone status', () => {
  const mk = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-SYNC-STAT',
      client_name: 'Sync Status Studio',
      access_pin: '667788',
      project_config: {
        page_order: ['kickoff', 'proposal', 'custom_design', 'bast'],
        custom_stages: [
          { key: 'custom_design', title: 'Mockup UI/UX', stage_type: 'info', active: true, done: true }
        ]
      }
    }
  });
  assert.strictEqual(mk.ok, true);

  const saveMs = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: 'PRJ-SYNC-STAT',
    milestones: {
      urls: {},
      phases: [
        { phase: 'Tahap 0', title: 'Kickoff', status: 'IN_PROGRESS', page_key: 'kickoff', enabled: true },
        { phase: 'Tahap 1', title: 'Proposal', status: 'PENDING', page_key: 'proposal', enabled: true },
        { phase: 'Tahap 2', title: 'Mockup UI/UX', status: 'IN_PROGRESS', page_key: 'custom_design', enabled: true },
        { phase: 'Tahap 3', title: 'BAST', status: 'PENDING', page_key: 'bast', enabled: true }
      ]
    }
  });
  assert.strictEqual(saveMs.ok, true);
  assert.strictEqual(saveMs.project_config.custom_stages[0].done, false, 'custom_stages.done flips false when phase set IN_PROGRESS');

  // Fase 3: menyelesaikan tahap desain mensyaratkan checklist tahap
  // sebelumnya hijau (proposal terbit + disetujui), jadi penuhi dulu
  // secara sah sebelum menyimpan status DONE.
  const genPropSync = callPost({ action: 'adminGenerateDocumentPdf', adminToken,
    projectId: 'PRJ-SYNC-STAT', kind: 'proposal', title: 'Proposal & SOW',
    docNo: 'SA/PRP/SYNC', filename: 'Proposal-Sync-Stat', sharing: 'link_view',
    html: '<!doctype html><html><body><article class="print-doc">Proposal</article></body></html>',
    snapshot: { client_name: 'Sync Status Studio', has_stamp: true }, standardVersion: 2 });
  assert.strictEqual(genPropSync.ok, true, JSON.stringify(genPropSync));
  const revPropSync = callPost({ action: 'adminSetPageReview', adminToken,
    projectId: 'PRJ-SYNC-STAT', pageKey: 'proposal', reviewStatus: 'APPROVED',
    reviewNote: 'Disetujui', notifyClient: false });
  assert.strictEqual(revPropSync.ok, true, JSON.stringify(revPropSync));

  const saveMsDone = callPost({
    action: 'adminSaveMilestones',
    adminToken,
    projectId: 'PRJ-SYNC-STAT',
    milestones: {
      urls: {},
      phases: [
        { phase: 'Tahap 0', title: 'Kickoff', status: 'DONE', page_key: 'kickoff', enabled: true },
        { phase: 'Tahap 1', title: 'Proposal', status: 'IN_PROGRESS', page_key: 'proposal', enabled: true },
        { phase: 'Tahap 2', title: 'Mockup UI/UX', status: 'DONE', page_key: 'custom_design', enabled: true, notes: 'Mockup selesai' },
        { phase: 'Tahap 3', title: 'BAST', status: 'PENDING', page_key: 'bast', enabled: true }
      ]
    }
  });
  assert.strictEqual(saveMsDone.ok, true);
  assert.strictEqual(saveMsDone.project_config.custom_stages[0].done, true, 'custom_stages.done flips true when phase set DONE');

  const revApp = callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: 'PRJ-SYNC-STAT',
    pageKey: 'proposal',
    reviewStatus: 'APPROVED',
    reviewNote: 'Disetujui',
    notifyClient: false
  });
  assert.strictEqual(revApp.ok, true);

  const ovCheck = callPost({ action: 'adminGetOverview', adminToken });
  const prjCheck = ovCheck.projects.find(p => p.project_id === 'PRJ-SYNC-STAT');
  const propAfterApp = prjCheck.milestones.phases.find(p => p.page_key === 'proposal');
  assert.strictEqual(propAfterApp.status, 'DONE', 'proposal milestone becomes DONE after APPROVED review');

  const revRev = callPost({
    action: 'adminSetPageReview',
    adminToken,
    projectId: 'PRJ-SYNC-STAT',
    pageKey: 'proposal',
    reviewStatus: 'REVISION_NEEDED',
    reviewNote: 'Revisi rincian',
    notifyClient: false
  });
  assert.strictEqual(revRev.ok, true);
  const ovAfterRev = callPost({ action: 'adminGetOverview', adminToken });
  const prjAfterRev = ovAfterRev.projects.find(p => p.project_id === 'PRJ-SYNC-STAT');
  const propAfterRev = prjAfterRev.milestones.phases.find(p => p.page_key === 'proposal');
  assert.strictEqual(propAfterRev.status, 'IN_PROGRESS', 'proposal milestone reverts to IN_PROGRESS when REVISION_NEEDED');
});

test('76. Developer Mode PWA manifest, service worker, icons, and GitHub Pages workflow consistency', () => {
  const rootDir = path.join(__dirname, '..');
  const devManifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest-dev.webmanifest'), 'utf8'));
  assert.strictEqual(devManifest.id, './?developer=1');
  assert.strictEqual(devManifest.start_url, './?developer=1');
  assert.strictEqual(devManifest.scope, './');
  assert.strictEqual(devManifest.display, 'standalone');
  assert(Array.isArray(devManifest.icons) && devManifest.icons.length >= 2, 'Developer manifest defines PWA icons');
  devManifest.icons.forEach((ic) => {
    assert(fs.existsSync(path.join(rootDir, ic.src.split('?')[0])), 'Icon asset exists: ' + ic.src);
  });
  assert(Array.isArray(devManifest.shortcuts) && devManifest.shortcuts.length >= 3, 'Developer manifest defines OS shortcuts');

  const swSrc = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
  new vm.Script(swSrc, { filename: 'sw.js' });
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  assert(indexHtml.includes('manifest-dev.webmanifest'), 'index.html switches to manifest-dev.webmanifest for developer mode');
  assert(indexHtml.includes('btn-dev-login-install-pwa'), 'index.html renders Developer PWA install button in login dialog');
  assert(!indexHtml.includes('btn-dev-install-pwa'), 'Developer header keeps clean toolbar without PWA icon');
  assert(!indexHtml.includes('btn-dev-logout'), 'Developer header keeps clean toolbar without logout icon');
  assert(swSrc.includes('manifest-dev.webmanifest'), 'sw.js precaches manifest-dev.webmanifest');
  assert(swSrc.includes('assets/img/logo-192.png?v=20261218r147'), 'sw.js precaches unified favicon');
  // r126: one favicon (SA logo) on intake, client, and developer pages.
  const faviconFiles = ['index.html', 'dev/index.html', 'client/index.html',
    'client/nusantara-arch-studio/index.html', 'assets/js/app.js',
    'manifest.webmanifest', 'manifest-dev.webmanifest', 'sw.js'];
  faviconFiles.forEach((rel) => {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert(!src.includes('dev-icon'), rel + ' no longer uses the separate developer icon');
    assert(src.includes('logo-192.png?v=20261218r147'), rel + ' uses the unified cache-busted favicon');
  });

  // r126: root favicon/logo files are generated into _site at deploy time.
  ['favicon.ico', 'favicon.png', 'favicon.svg', 'logo.png', 'logo.svg', 'apple-touch-icon.png', 'manifest.json'].forEach((name) => {
    assert(swSrc.includes("'" + name + "'"), 'sw.js precaches root ' + name);
  });
  const clientManifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
  assert(clientManifest.icons.some((ic) => ic.src === 'favicon.png'), 'manifest.json uses root favicon.png');
  assert(clientManifest.icons.some((ic) => ic.src === 'logo.png'), 'manifest.json uses root logo.png');
  assert(fs.existsSync(path.join(rootDir, 'scripts/generate-root-icons.py')), 'root icon generator script exists');

  const verMatch = indexHtml.match(/assets\/styles\.css\?v=([A-Za-z0-9]+)/);
  assert(verMatch && swSrc.includes(verMatch[1]), 'sw.js cache version stays synced with index.html asset cache buster');
});

// 77-86: Edit & Delete CRUD endpoints for saved inputs and uploaded files
let crudProjId = '';
let crudAccessTok = '';
let crudCliTok = '';
let crudInviteCode = '';
let crudLeadId = '';
let crudAssetId = '';
let crudDelivAssetId = '';

test('77. updateRequestAttachment & deleteRequestAttachment rename, trash, and guard Drive IDs & owner token', () => {
  const up = callPost({
    action: 'uploadRequestAttachment',
    clientName: 'CRUD Prospect',
    fileName: 'brief-awal.pdf',
    mimeType: 'application/pdf',
    base64Data: PDF_B64
  });
  assert.strictEqual(up.ok, true);
  assert(up.drive_file_id);
  assert(up.upload_owner_token);

  const unauthUpd = callPost({
    action: 'updateRequestAttachment',
    driveFileId: up.drive_file_id,
    fileName: 'hijack.pdf'
  });
  assert.strictEqual(unauthUpd.ok, false);
  assert.strictEqual(unauthUpd.error_code, 'FORBIDDEN');

  const unauthDel = callPost({
    action: 'deleteRequestAttachment',
    driveFileId: up.drive_file_id,
    uploadOwnerToken: 'wrong-owner-token'
  });
  assert.strictEqual(unauthDel.ok, false);
  assert.strictEqual(unauthDel.error_code, 'FORBIDDEN');

  const upd = callPost({
    action: 'updateRequestAttachment',
    driveFileId: up.drive_file_id,
    uploadOwnerToken: up.upload_owner_token,
    fileName: 'brief-revisi'
  });
  assert.strictEqual(upd.ok, true);
  assert.strictEqual(upd.file_name, 'brief-revisi.pdf');
  assert.strictEqual(registry.files[up.drive_file_id].getName(), 'brief-revisi.pdf');

  const tamper = callPost({
    action: 'updateRequestAttachment',
    driveFileId: 'unknown_drive_id_999',
    uploadOwnerToken: up.upload_owner_token,
    fileName: 'hacked.pdf'
  });
  assert.strictEqual(tamper.ok, false);
  assert.strictEqual(tamper.error_code, 'NOT_FOUND');

  const del = callPost({
    action: 'deleteRequestAttachment',
    driveFileId: up.drive_file_id,
    uploadOwnerToken: up.upload_owner_token
  });
  assert.strictEqual(del.ok, true);
  assert.strictEqual(registry.files[up.drive_file_id].isTrashed(), true);

  const delAgain = callPost({
    action: 'deleteRequestAttachment',
    driveFileId: up.drive_file_id,
    uploadOwnerToken: up.upload_owner_token
  });
  assert.strictEqual(delAgain.ok, false);
  assert.strictEqual(delAgain.error_code, 'NOT_FOUND');
});

test('78. updateClientAsset & deleteClientAsset by clientToken rename, recategorize, trash, and enforce scope', () => {
  const mk = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-CRUD-01',
      client_name: 'Studio CRUD',
      client_email: 'crud@example.com',
      access_pin: '654321',
      is_portal_active: true,
      active_pages: { kickoff: true, proposal: true, revisi: true, data: true, invoice: true, uat: true, golive: true, bast: true },
      commercial: { package_price: 'Rp 5.000.000', price_agreed: true }
    }
  });
  assert.strictEqual(mk.ok, true);
  crudProjId = mk.project_id;
  crudAccessTok = mk.access_token;

  const pinRes = callPost({ action: 'verifyClientPin', accessToken: crudAccessTok, clientPin: '654321' });
  assert.strictEqual(pinRes.ok, true);
  crudCliTok = pinRes.clientToken;

  const upCli = callPost({
    action: 'uploadClientAsset',
    clientToken: crudCliTok,
    category: 'logo',
    fileName: 'logo-v1.png',
    mimeType: 'image/png',
    base64Data: PNG_B64
  });
  assert.strictEqual(upCli.ok, true);
  crudAssetId = upCli.asset_id;

  const upDeliv = callPost({
    action: 'uploadClientAsset',
    adminToken,
    projectId: crudProjId,
    category: 'deliverable',
    fileName: 'handoff.pdf',
    mimeType: 'application/pdf',
    base64Data: PDF_B64
  });
  assert.strictEqual(upDeliv.ok, true);
  crudDelivAssetId = upDeliv.asset_id;

  const updCli = callPost({
    action: 'updateClientAsset',
    clientToken: crudCliTok,
    assetId: crudAssetId,
    category: 'document',
    fileName: 'logo-final'
  });
  assert.strictEqual(updCli.ok, true);
  assert.strictEqual(updCli.asset.category, 'document');
  assert.strictEqual(updCli.asset.file_name, 'logo-final.png');
  assert.strictEqual(updCli.asset.drive_file_id, undefined, 'Client response must not expose drive_file_id');

  const blockDelivEdit = callPost({
    action: 'updateClientAsset',
    clientToken: crudCliTok,
    assetId: crudDelivAssetId,
    fileName: 'stolen.pdf'
  });
  assert.strictEqual(blockDelivEdit.ok, false);

  const blockDelivDel = callPost({
    action: 'deleteClientAsset',
    clientToken: crudCliTok,
    assetId: crudDelivAssetId
  });
  assert.strictEqual(blockDelivDel.ok, false);

  const stBeforeDel = callPost({ action: 'getPortalState', clientToken: crudCliTok });
  assert.strictEqual(stBeforeDel.assets.find(a => a.asset_id === crudAssetId).file_name, 'logo-final.png');

  const delCli = callPost({
    action: 'deleteClientAsset',
    clientToken: crudCliTok,
    assetId: crudAssetId
  });
  assert.strictEqual(delCli.ok, true);

  const stAfterDel = callPost({ action: 'getPortalState', clientToken: crudCliTok });
  assert.strictEqual(stAfterDel.assets.some(a => a.asset_id === crudAssetId), false);
});

test('79. adminToken can update & delete deliverable client assets with Drive sync', () => {
  const updAdm = callPost({
    action: 'updateClientAsset',
    adminToken,
    projectId: crudProjId,
    assetId: crudDelivAssetId,
    category: 'deliverable',
    fileName: 'handoff-v2.pdf'
  });
  assert.strictEqual(updAdm.ok, true);
  assert.strictEqual(updAdm.asset.file_name, 'handoff-v2.pdf');
  assert(updAdm.asset.drive_file_id);
  assert.strictEqual(registry.files[updAdm.asset.drive_file_id].getName(), crudDelivAssetId + '-handoff-v2.pdf');

  const delAdm = callPost({
    action: 'deleteClientAsset',
    adminToken,
    projectId: crudProjId,
    assetId: crudDelivAssetId
  });
  assert.strictEqual(delAdm.ok, true);
  assert.strictEqual(registry.files[updAdm.asset.drive_file_id].isTrashed(), true);
});

test('80. submitInvoicePayment keepExistingProof & deleteInvoicePaymentProof revert status and clean proof', () => {
  const invRes = callPost({
    action: 'adminSaveInvoice',
    adminToken,
    invoice: {
      project_id: crudProjId,
      title: 'Termin DP CRUD',
      issue_date: '2026-12-10',
      due_date: '2099-12-20',
      items: [{ description: 'DP 50%', qty: 1, unit_price: 2500000 }],
      status: 'UNPAID'
    }
  });
  assert.strictEqual(invRes.ok, true);
  const invNo = invRes.invoice_no;

  const proofUp = callPost({
    action: 'uploadClientAsset',
    clientToken: crudCliTok,
    category: 'payment_proof',
    fileName: 'bukti-dp.png',
    mimeType: 'image/png',
    base64Data: PNG_B64
  });
  assert.strictEqual(proofUp.ok, true);

  const pay1 = callPost({
    action: 'submitInvoicePayment',
    clientToken: crudCliTok,
    invoiceNo: invNo,
    paymentProofAssetId: proofUp.asset_id,
    clientNote: 'Transfer pertama'
  });
  assert.strictEqual(pay1.ok, true);
  assert.strictEqual(pay1.status, 'VERIFYING');

  const payEdit = callPost({
    action: 'submitInvoicePayment',
    clientToken: crudCliTok,
    invoiceNo: invNo,
    keepExistingProof: true,
    clientNote: 'Catatan revisi transfer BCA'
  });
  assert.strictEqual(payEdit.ok, true);
  assert.strictEqual(payEdit.status, 'VERIFYING');

  const delProof = callPost({
    action: 'deleteInvoicePaymentProof',
    clientToken: crudCliTok,
    invoiceNo: invNo
  });
  assert.strictEqual(delProof.ok, true);
  assert.strictEqual(delProof.status, 'UNPAID');
  assert.strictEqual(delProof.has_payment_proof, false);

  const stAfter = callPost({ action: 'getPortalState', clientToken: crudCliTok });
  const invAfter = stAfter.invoices.find(i => i.invoice_no === invNo);
  assert.strictEqual(invAfter.status, 'UNPAID');
  assert.strictEqual(invAfter.has_payment_proof, false);
  assert.strictEqual(invAfter.client_note, '');
});

test('81. deleteClientDraft removes draft, restores prior SUBMIT if any, and blocks locked pages', () => {
  const draft1 = callPost({
    action: 'saveSubmission',
    clientToken: crudCliTok,
    pageKey: 'data',
    mode: 'DRAFT',
    clientName: 'Studio CRUD',
    summaryText: 'Draf awal',
    payload: { fields: { BRAND_NAME: 'Draft Brand' } }
  });
  assert.strictEqual(draft1.ok, true);

  const delDraft1 = callPost({
    action: 'deleteClientDraft',
    clientToken: crudCliTok,
    pageKey: 'data'
  });
  assert.strictEqual(delDraft1.ok, true);
  assert.strictEqual(delDraft1.restored_state, null);

  const sub1 = callPost({
    action: 'saveSubmission',
    clientToken: crudCliTok,
    pageKey: 'data',
    mode: 'SUBMIT',
    clientName: 'Studio CRUD',
    summaryText: 'Final 1',
    payload: { fields: { BRAND_NAME: 'Submitted Brand' } }
  });
  assert.strictEqual(sub1.ok, true);

  const blockSubDel = callPost({
    action: 'deleteClientDraft',
    clientToken: crudCliTok,
    pageKey: 'data'
  });
  assert.strictEqual(blockSubDel.ok, false);

  const draft2 = callPost({
    action: 'saveSubmission',
    clientToken: crudCliTok,
    pageKey: 'data',
    mode: 'DRAFT',
    clientName: 'Studio CRUD',
    summaryText: 'Draf lanjutan',
    payload: { fields: { BRAND_NAME: 'Newer Draft' } }
  });
  assert.strictEqual(draft2.ok, true);

  const delDraft2 = callPost({
    action: 'deleteClientDraft',
    clientToken: crudCliTok,
    pageKey: 'data'
  });
  assert.strictEqual(delDraft2.ok, true);
  assert(delDraft2.restored_state);
  assert.strictEqual(delDraft2.restored_state.mode, 'SUBMIT');
  assert.strictEqual(delDraft2.restored_state.payload.fields.BRAND_NAME, 'Submitted Brand');
});

test('82. adminUpdateProjectNote edits margin note tag and text', () => {
  const addNote = callPost({
    action: 'adminAddProjectNote',
    adminToken,
    projectId: crudProjId,
    tag: 'CATATAN',
    text: 'Catatan awal'
  });
  assert.strictEqual(addNote.ok, true);
  const noteId = addNote.note.id;

  const updNote = callPost({
    action: 'adminUpdateProjectNote',
    adminToken,
    projectId: crudProjId,
    noteId,
    tag: 'REVISI',
    text: 'Catatan sudah diperbarui'
  });
  assert.strictEqual(updNote.ok, true);
  assert.strictEqual(updNote.note.tag, 'REVISI');
  assert.strictEqual(updNote.note.text, 'Catatan sudah diperbarui');
});

test('83. adminUpdateInvite & adminDeleteInvite modify and remove invitations', () => {
  const cr = callPost({
    action: 'adminCreateInvite',
    adminToken,
    invite: { prospect_name: 'Calon A', prospect_wa: '628111', preset_blueprint_id: 'COMPANY_PROFILE', custom_note: 'Halo' }
  });
  assert.strictEqual(cr.ok, true);
  crudInviteCode = cr.invite_code;

  const upd = callPost({
    action: 'adminUpdateInvite',
    adminToken,
    inviteCode: crudInviteCode,
    invite: { prospect_name: 'Calon A Edit', prospect_email: 'edit@example.com', custom_note: 'Catatan Baru', status: 'EXPIRED' }
  });
  assert.strictEqual(upd.ok, true);
  assert.strictEqual(upd.status, 'EXPIRED');

  const ov1 = callPost({ action: 'adminGetOverview', adminToken });
  const iv = ov1.invites.find(x => x.invite_code === crudInviteCode);
  assert.strictEqual(iv.prospect_name, 'Calon A Edit');
  assert.strictEqual(iv.custom_note, 'Catatan Baru');

  const del = callPost({ action: 'adminDeleteInvite', adminToken, inviteCode: crudInviteCode });
  assert.strictEqual(del.ok, true);
  const ov2 = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ov2.invites.some(x => x.invite_code === crudInviteCode), false);
});

test('84. adminUpdateLead & adminDeleteLead edit prospect details and delete request', () => {
  const req = callPost({
    action: 'submitProjectRequest',
    clientName: 'Prospek Awal', clientEmail: 'prospek.awal@example.id',
    companyName: 'CV Awal',
    clientWa: '6281234',
    blueprintId: 'COMPANY_PROFILE',
    projectType: 'Company Profile',
    briefSummary: 'Butuh website awal'
  });
  assert.strictEqual(req.ok, true);
  crudLeadId = req.request_id;

  const upd = callPost({
    action: 'adminUpdateLead',
    adminToken,
    requestId: crudLeadId,
    lead: {
      client_name: 'Prospek Diedit',
      company_name: 'PT Diedit',
      brief_summary: 'Ringkasan diperbarui',
      goals: 'Konversi WA'
    }
  });
  assert.strictEqual(upd.ok, true);
  assert.strictEqual(upd.lead.client_name, 'Prospek Diedit');
  assert.strictEqual(upd.lead.payload.goals, 'Konversi WA');

  const del = callPost({ action: 'adminDeleteLead', adminToken, requestId: crudLeadId });
  assert.strictEqual(del.ok, true);
  const ov = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ov.leads.some(l => l.request_id === crudLeadId), false);
});

test('85. adminDeleteSubmission removes submission and recalculates LatestState', () => {
  const s1 = callPost({
    action: 'saveSubmission',
    clientToken: crudCliTok,
    pageKey: 'revisi',
    mode: 'SUBMIT',
    clientName: 'Studio CRUD',
    summaryText: 'Revisi 1',
    payload: { clientName: 'Revisi 1' }
  });
  assert.strictEqual(s1.ok, true);

  const s2 = callPost({
    action: 'saveSubmission',
    clientToken: crudCliTok,
    pageKey: 'revisi',
    mode: 'SUBMIT',
    clientName: 'Studio CRUD',
    summaryText: 'Revisi 2',
    payload: { clientName: 'Revisi 2' }
  });
  assert.strictEqual(s2.ok, true);

  const del2 = callPost({ action: 'adminDeleteSubmission', adminToken, submissionId: s2.submission_id });
  assert.strictEqual(del2.ok, true);

  const st1 = callPost({ action: 'getPortalState', clientToken: crudCliTok });
  assert.strictEqual(st1.latest_states.revisi.payload.clientName, 'Revisi 1', 'LatestState reverts to s1 after deleting s2');

  const del1 = callPost({ action: 'adminDeleteSubmission', adminToken, submissionId: s1.submission_id });
  assert.strictEqual(del1.ok, true);

  const st2 = callPost({ action: 'getPortalState', clientToken: crudCliTok });
  assert.strictEqual(st2.latest_states.revisi, undefined, 'LatestState cleared after deleting last submission');
});

test('86. api.js MockDB parity & revision alignment', () => {
  const apiSrc = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'api.js'), 'utf8');
  [
    'updateRequestAttachment',
    'deleteRequestAttachment',
    'deleteClientDraft',
    'updateClientAsset',
    'deleteClientAsset',
    'deleteInvoicePaymentProof',
    'adminUpdateInvite',
    'adminDeleteInvite',
    'adminUpdateLead',
    'adminDeleteLead',
    'adminDeleteSubmission',
    'adminUpdateProjectNote'
  ].forEach(act => {
    assert(apiSrc.includes("action === '" + act + "'"), 'api.js handles mock action: ' + act);
  });
  assert(apiSrc.includes('2026-12-16-r103'), 'api.js mock backend_rev aligned');
});

test('87. Frontend getClientBrandDisplayName & formatClientHeaderIdentity read payload.fields.BRAND_NAME (Edelweiss vs Croosfaith Devotion)', () => {
  const noop = () => {};
  const mem = {};
  const winStub = {
    location: { search: '', href: 'https://agency.sigitadi.id/', origin: 'https://agency.sigitadi.id', pathname: '/' },
    addEventListener: noop,
    dispatchEvent: noop,
    navigator: { language: 'id-ID' },
    sessionStorage: { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } },
    localStorage: { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } },
    URL: URL
  };
  winStub.window = winStub;
  winStub.document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noop,
    documentElement: { lang: 'id' },
    createElement: () => ({ classList: { add: noop, remove: noop, toggle: noop }, setAttribute: noop, style: {} })
  };
  const sb = vm.createContext({
    window: winStub,
    document: winStub.document,
    navigator: winStub.navigator,
    sessionStorage: winStub.sessionStorage,
    localStorage: winStub.localStorage,
    URL: URL,
    CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
    console, setTimeout, clearTimeout, setInterval, clearInterval
  });
  ['config.js', 'currency.js', 'i18n.js', 'qrcode.js', 'ui-utils.js', 'api.js', 'client-portal.js'].forEach((fname) => {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', fname), 'utf8'), sb, { filename: fname });
  });
  const Client = sb.window.AgencyHubClient;
  const dataObj = {
    project_id: 'PRJ-EDELWEISS-1',
    client_name: 'Edelweiss',
    latest_states: {
      data: {
        mode: 'SUBMIT',
        payload: {
          fields: { BRAND_NAME: 'Croosfaith Devotion', WA_NUMBER: '628111222333' }
        }
      }
    }
  };
  assert.strictEqual(Client.getClientBrandDisplayName(dataObj), 'Croosfaith Devotion');
  assert.strictEqual(Client.formatClientHeaderIdentity(dataObj), 'Croosfaith Devotion (Edelweiss)');

  const confirmedObj = Object.assign({}, dataObj, { brand_name: 'Crossfaith Devotion Official' });
  assert.strictEqual(Client.getClientBrandDisplayName(confirmedObj), 'Crossfaith Devotion Official');
  assert.strictEqual(Client.formatClientHeaderIdentity(confirmedObj), 'Crossfaith Devotion Official (Edelweiss)');
});

let brandProjId = 'PRJ-EDELWEISS-AUDIT';
let brandCliTok = '';

test('88. GAS Backend detects client_name (Edelweiss) vs Form Data BRAND_NAME (Croosfaith Devotion) mismatch', () => {
  const mk = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: brandProjId,
      client_name: 'Edelweiss',
      client_email: 'edelweiss@example.com',
      blueprint_id: 'COMPANY_PROFILE',
      is_portal_active: true,
      access_pin: '888999',
      active_pages: { kickoff: true, proposal: true, data: true, invoice: true },
      commercial: { sow_number: 'SOW/EDEL-01', package_price: 'Rp 5.000.000' }
    }
  });
  assert.strictEqual(mk.ok, true);

  const vPin = callPost({ action: 'verifyClientPin', accessToken: 'edelweiss', clientPin: '888999' });
  assert.strictEqual(vPin.ok, true);
  brandCliTok = vPin.clientToken;

  const subProp = callPost({
    action: 'saveSubmission',
    clientToken: brandCliTok,
    pageKey: 'proposal',
    mode: 'SUBMIT',
    clientName: 'Edelweiss',
    signatureName: 'Edelweiss',
    summaryText: 'Proposal approved',
    payload: { company: 'Edelweiss', picName: 'PIC', agreed: true, signatureDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' }
  });
  assert.strictEqual(subProp.ok, true);

  const subData = callPost({
    action: 'saveSubmission',
    clientToken: brandCliTok,
    pageKey: 'data',
    mode: 'SUBMIT',
    clientName: 'Croosfaith Devotion',
    summaryText: 'Brand: Croosfaith Devotion',
    payload: { fields: { BRAND_NAME: 'Croosfaith Devotion', WA_NUMBER: '628123456789' }, sitemapRows: [], copyServices: [] }
  });
  assert.strictEqual(subData.ok, true);

  const ov = callPost({ action: 'adminGetOverview', adminToken });
  const proj = ov.projects.find(p => p.project_id === brandProjId);
  assert(proj, 'Edelweiss audit project exists');
  assert.strictEqual(proj.client_name, 'Edelweiss');
  assert.strictEqual(proj.submitted_brand_name, 'Croosfaith Devotion');
  assert.strictEqual(proj.submitted_brand_source, 'data');
  assert.strictEqual(proj.brand_mismatch, true);

  const portal = callPost({ action: 'getPortalState', clientToken: brandCliTok });
  assert.strictEqual(portal.ok, true);
  assert.strictEqual(portal.brand_mismatch, true);
  assert.strictEqual(portal.submitted_brand_name, 'Croosfaith Devotion');
});

test('89. GAS Backend Keep Distinct clarification clears mismatch even when Proposal is finalized', () => {
  const ov1 = callPost({ action: 'adminGetOverview', adminToken });
  const proj = ov1.projects.find(p => p.project_id === brandProjId);
  const nextCfg = Object.assign({}, proj.project_config, {
    brand_name: 'Croosfaith Devotion',
    brand_clarified_for: 'Croosfaith Devotion'
  });

  const keepRes = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: brandProjId,
      blueprint_id: proj.blueprint_id,
      client_name: 'Edelweiss',
      client_email: proj.client_email,
      is_portal_active: true,
      active_pages: proj.active_pages,
      project_config: nextCfg,
      commercial: proj.commercial
    }
  });
  assert.strictEqual(keepRes.ok, true);

  const ov2 = callPost({ action: 'adminGetOverview', adminToken });
  const updated = ov2.projects.find(p => p.project_id === brandProjId);
  assert.strictEqual(updated.client_name, 'Edelweiss');
  assert.strictEqual(updated.brand_name, 'Croosfaith Devotion');
  assert.strictEqual(updated.brand_mismatch, false);

  const portal = callPost({ action: 'getPortalState', clientToken: brandCliTok });
  assert.strictEqual(portal.brand_name, 'Croosfaith Devotion');
  assert.strictEqual(portal.brand_mismatch, false);
});

test('90. GAS Backend & MockDB Unify rename stores legacy slug_aliases so old ?edelweiss URL remains valid', () => {
  const ov1 = callPost({ action: 'adminGetOverview', adminToken });
  const proj = ov1.projects.find(p => p.project_id === brandProjId);
  const syncCfg = Object.assign({}, proj.project_config, {
    brand_name: '',
    brand_clarified_for: 'Croosfaith Devotion'
  });

  const syncRes = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: brandProjId,
      blueprint_id: proj.blueprint_id,
      client_name: 'Croosfaith Devotion',
      client_email: proj.client_email,
      is_portal_active: true,
      active_pages: proj.active_pages,
      project_config: syncCfg,
      commercial: proj.commercial
    }
  });
  assert.strictEqual(syncRes.ok, true);
  assert(syncRes.project_config.slug_aliases.includes('edelweiss'), 'GAS adds edelweiss to slug_aliases on rename');

  const metaOld = callPost({ action: 'getPortalMeta', accessToken: 'edelweiss' });
  assert.strictEqual(metaOld.ok, true);
  assert.strictEqual(metaOld.project_id, brandProjId);
  assert.strictEqual(metaOld.client_name, 'Croosfaith Devotion');

  const metaNew = callPost({ action: 'getPortalMeta', accessToken: 'croosfaith-devotion' });
  assert.strictEqual(metaNew.ok, true);
  assert.strictEqual(metaNew.project_id, brandProjId);
});

test('91. GAS Backend adminSaveProject supports custom Google Drive folder URL/ID & routes uploads into it', () => {
  const customFldId = '1CustomProjDriveFolder91';
  const customFld = makeFolder(customFldId, 'Client Custom Drive Folder', registry);
  registry.folders[customFldId] = customFld;

  const badSave = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-DRV-CUST',
      client_name: 'Drive Custom',
      blueprint_id: 'COMPANY_PROFILE',
      drive_folder_id: 'bad'
    }
  });
  assert.strictEqual(badSave.ok, false);

  const okSave = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-DRV-CUST',
      client_name: 'Drive Custom',
      blueprint_id: 'COMPANY_PROFILE',
      access_pin: '777888',
      drive_folder_id: 'https://drive.google.com/drive/folders/' + customFldId + '?usp=sharing',
      active_pages: { kickoff: true, data: true }
    }
  });
  assert.strictEqual(okSave.ok, true);
  assert.strictEqual(okSave.drive_folder_id, customFldId);

  const vPin = callPost({ action: 'verifyClientPin', accessToken: 'drive-custom', clientPin: '777888' });
  assert.strictEqual(vPin.ok, true);

  const up = callPost({
    action: 'uploadClientAsset',
    clientToken: vPin.clientToken,
    category: 'logo',
    fileName: 'logo-custom.png',
    mimeType: 'image/png',
    base64Data: PNG_B64
  });
  assert.strictEqual(up.ok, true);

  const assetsSub = customFld.children.find(c => c.name === '02_Client_Assets');
  assert(assetsSub, 'Custom Drive folder has 02_Client_Assets subfolder');
  assert(assetsSub.files.some(f => String(f.name || '').endsWith('logo-custom.png')), 'Uploaded file saved inside custom Drive folder 02_Client_Assets');
});

test('92. GAS Backend auto-renames portal-created folder on client_name change without touching custom folders', () => {
  const autoSave = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-DRV-AUTO',
      client_name: 'PRJ-DRV-AUTO',
      blueprint_id: 'COMPANY_PROFILE',
      access_pin: '666777'
    }
  });
  assert.strictEqual(autoSave.ok, true);
  const autoFldId = autoSave.drive_folder_id;
  assert(autoFldId && registry.folders[autoFldId], 'Auto Drive folder created');
  assert.strictEqual(registry.folders[autoFldId].getName(), 'PRJ-DRV-AUTO_PRJ-DRV-AUTO');

  const renameSave = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-DRV-AUTO',
      client_name: 'Brand Baru',
      drive_folder_id: autoFldId
    }
  });
  assert.strictEqual(renameSave.ok, true);
  assert.strictEqual(registry.folders[autoFldId].getName(), 'PRJ-DRV-AUTO_Brand_Baru');

  // Custom folder from test 91 must keep its exact user-defined name even when client_name changes
  const customFld = registry.folders['1CustomProjDriveFolder91'];
  const customRename = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-DRV-CUST',
      client_name: 'Drive Custom Updated',
      drive_folder_id: '1CustomProjDriveFolder91'
    }
  });
  assert.strictEqual(customRename.ok, true);
  assert.strictEqual(customFld.getName(), 'Client Custom Drive Folder');
});

test('93. QA-01 canonical client PIN lockout blocks case-variant slug brute-force and resets via adminResetClientPin', () => {
  const saveLockPrj = callPost({
    action: 'adminSaveProject',
    adminToken,
    project: {
      project_id: 'PRJ-QA-LOCK',
      client_name: 'LockTest Studio',
      blueprint_id: 'COMPANY_PROFILE',
      access_pin: '246810'
    }
  });
  assert.strictEqual(saveLockPrj.ok, true);

  for (let i = 0; i < 3; i++) {
    const r = callPost({ action: 'verifyClientPin', accessToken: 'locktest-studio', clientPin: '000000' });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.pinInvalid, true);
  }
  const fourth = callPost({ action: 'verifyClientPin', accessToken: 'LOCKTEST-STUDIO', clientPin: '111111' });
  assert.strictEqual(fourth.ok, false);
  assert.strictEqual(fourth.pinInvalid, true);

  const fifth = callPost({ action: 'verifyClientPin', accessToken: 'LockTest-Studio', clientPin: '222222' });
  assert.strictEqual(fifth.ok, false);
  assert.strictEqual(fifth.locked, true);

  const blockedEvenCorrect = callPost({ action: 'verifyClientPin', accessToken: saveLockPrj.access_token, clientPin: '246810' });
  assert.strictEqual(blockedEvenCorrect.ok, false);
  assert.strictEqual(blockedEvenCorrect.locked, true);

  const resetRes = callPost({ action: 'adminResetClientPin', adminToken, projectId: 'PRJ-QA-LOCK', newPin: '135790' });
  assert.strictEqual(resetRes.ok, true);

  const okAfterReset = callPost({ action: 'verifyClientPin', accessToken: 'locktest-studio', clientPin: '135790' });
  assert.strictEqual(okAfterReset.ok, true);
});

test('94. QA-05 app.js extractAccessTokenFromInput parses modern ?<slug>, ?client=<slug>, and /client/<slug>/ URLs', () => {
  const noop = () => {};
  const appWin = {
    location: { search: '', href: 'https://agency.sigitadi.id/', origin: 'https://agency.sigitadi.id', pathname: '/' },
    addEventListener: noop,
    dispatchEvent: noop,
    AgencyHubUtils: {},
    AgencyHubApi: { HubState: {} },
    AgencyHubI18n: {}
  };
  appWin.window = appWin;
  const appDoc = {
    readyState: 'loading',
    addEventListener: noop,
    querySelectorAll: () => [],
    getElementById: () => null
  };
  const appSb = vm.createContext({ window: appWin, document: appDoc, URL, URLSearchParams, console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'app.js'), 'utf8'), appSb, { filename: 'app.js' });
  const ext = (v) => Object.assign({}, appSb.window.AgencyHubApp.extractAccessTokenFromInput(v));
  assert.deepStrictEqual(ext('https://agency.sigitadi.id/?edelweiss'), { token: 'edelweiss', isLegacy: false });
  assert.deepStrictEqual(ext('https://agency.sigitadi.id/?client=edelweiss'), { token: 'edelweiss', isLegacy: false });
  assert.deepStrictEqual(ext('https://agency.sigitadi.id/client/nusantara-arch-studio/'), { token: 'nusantara-arch-studio', isLegacy: false });
  assert.deepStrictEqual(ext('/client/Croosfaith-Devotion'), { token: 'croosfaith-devotion', isLegacy: false });
  assert.deepStrictEqual(ext('https://agency.sigitadi.id/?p=abc123def'), { token: 'abc123def', isLegacy: false });
  assert.deepStrictEqual(ext('PRJ-202612-001'), { token: '', isLegacy: true });
  assert.deepStrictEqual(ext('https://agency.sigitadi.id/?project=PRJ-202612-001'), { token: '', isLegacy: true });
});

test('95. QA-06 Stage 0 attachment cache prevents cross-caller file hijacking on submitProjectRequest', () => {
  delete scriptCache.throttle_req_global;
  const upVictim = callPost({
    action: 'uploadRequestAttachment',
    clientName: 'Victim Lead',
    fileName: 'secret-brief.pdf',
    mimeType: 'application/pdf',
    base64Data: PDF_B64
  });
  assert.strictEqual(upVictim.ok, true);
  assert(upVictim.upload_owner_token);

  const subHijack = callPost({
    action: 'submitProjectRequest',
    clientName: 'Hijacker',
    clientEmail: 'hijacker@example.com',
    clientWa: '628999888777',
    blueprintId: 'COMPANY_PROFILE',
    briefSummary: 'Hijack attempt test',
    attachments: [{ drive_file_id: upVictim.drive_file_id, file_name: 'secret-brief.pdf' }]
  });
  assert.strictEqual(subHijack.ok, true);
  const lastLead = sheets.Leads._data[sheets.Leads._data.length - 1];
  assert.strictEqual(JSON.parse(lastLead[12]).length, 0, 'Unowned cached attachment must not be attached by another caller');
});

(async () => {
  // Verify MockDB parity in api.js
  const noop = () => {};
  const lsMem = {};
  const mWin = {
    location: { search: '?api=mock', href: 'http://127.0.0.1/?api=mock', origin: 'http://127.0.0.1', pathname: '/' },
    addEventListener: noop,
    dispatchEvent: noop,
    navigator: { language: 'id-ID' },
    sessionStorage: { getItem: k => lsMem[k] || null, setItem: (k, v) => { lsMem[k] = String(v); }, removeItem: k => { delete lsMem[k]; } },
    localStorage: { getItem: k => lsMem[k] || null, setItem: (k, v) => { lsMem[k] = String(v); }, removeItem: k => { delete lsMem[k]; } },
    URL: URL,
    URLSearchParams: URLSearchParams
  };
  mWin.window = mWin;
  mWin.document = {
    documentElement: { lang: 'id' },
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noop,
    createElement: () => ({ classList: { add: noop, remove: noop, toggle: noop }, setAttribute: noop, style: {} })
  };
  const mSb = vm.createContext({
    window: mWin, document: mWin.document, navigator: mWin.navigator,
    sessionStorage: mWin.sessionStorage, localStorage: mWin.localStorage,
    URL: URL, URLSearchParams: URLSearchParams, AbortController: AbortController, TextEncoder: TextEncoder,
    CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
    console, setTimeout, clearTimeout, crypto: require('crypto').webcrypto
  });
  ['config.js', 'currency.js', 'i18n.js', 'qrcode.js', 'ui-utils.js', 'api.js'].forEach((fname) => {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', fname), 'utf8'), mSb, { filename: fname });
  });
  const MockApi = mSb.window.AgencyHubApi;
  const setupRes = await MockApi.apiCall('adminSetupPassword', { password: 'AdminMockPassword99', agencyName: 'Studio Test' }, 'POST');
  assert.strictEqual(setupRes.ok, true);
  const aTok = setupRes.adminToken;
  const saveInit = await MockApi.apiCall('adminSaveProject', {
    adminToken: aTok,
    project: { project_id: 'PRJ-M-EDEL', client_name: 'Edelweiss', blueprint_id: 'COMPANY_PROFILE', access_pin: '654321' }
  }, 'POST');
  assert.strictEqual(saveInit.ok, true);
  const vRes = await MockApi.apiCall('verifyClientPin', { accessToken: 'edelweiss', clientPin: '654321' }, 'POST');
  assert.strictEqual(vRes.ok, true);
  await MockApi.apiCall('saveSubmission', {
    clientToken: vRes.clientToken,
    pageKey: 'data',
    mode: 'SUBMIT',
    clientName: 'Croosfaith Devotion',
    summaryText: 'Brand: Croosfaith Devotion',
    payload: { fields: { BRAND_NAME: 'Croosfaith Devotion', WA_NUMBER: '628111' }, sitemapRows: [], copyServices: [] }
  }, 'POST');
  const mOv1 = await MockApi.apiCall('adminGetOverview', { adminToken: aTok }, 'POST');
  const mp1 = mOv1.projects.find(x => x.project_id === 'PRJ-M-EDEL');
  assert.strictEqual(mp1.brand_mismatch, true);
  assert.strictEqual(mp1.submitted_brand_name, 'Croosfaith Devotion');

  const mSync = await MockApi.apiCall('adminSaveProject', {
    adminToken: aTok,
    project: { project_id: 'PRJ-M-EDEL', client_name: 'Croosfaith Devotion', project_config: Object.assign({}, mp1.project_config, { brand_name: '', brand_clarified_for: 'Croosfaith Devotion' }) }
  }, 'POST');
  assert.strictEqual(mSync.ok, true);
  assert(mSync.project_config.slug_aliases.includes('edelweiss'), 'MockDB saves legacy slug alias');

  const mMetaOld = await MockApi.apiCall('getPortalMeta', { accessToken: 'edelweiss' }, 'POST');
  assert.strictEqual(mMetaOld.ok, true);
  assert.strictEqual(mMetaOld.project_id, 'PRJ-M-EDEL');
  assert.strictEqual(mMetaOld.client_name, 'Croosfaith Devotion');

  const mDriveBad = await MockApi.apiCall('adminSaveProject', {
    adminToken: aTok,
    project: { project_id: 'PRJ-M-EDEL', drive_folder_id: 'bad' }
  }, 'POST');
  assert.strictEqual(mDriveBad.ok, false);

  const mDriveOk = await MockApi.apiCall('adminSaveProject', {
    adminToken: aTok,
    project: { project_id: 'PRJ-M-EDEL', drive_folder_id: 'https://drive.google.com/drive/folders/1MockCustomDriveFolder91?usp=sharing' }
  }, 'POST');
  assert.strictEqual(mDriveOk.ok, true);
  assert.strictEqual(mDriveOk.drive_folder_id, '1MockCustomDriveFolder91');
  passed += 1;

  // Intake customization must be visibly per-service, not one generic template:
  // full-width family panel, real brief inputs, answers in the lead payload.
  const intakeJs = fs.readFileSync(path.join(ROOT, 'assets/js/intake.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(indexHtml.includes('<section id="intake-family-panel"'), 'family panel is a full-width section');
  assert(intakeJs.includes('data-brief-field'), 'per-service brief fields render as real inputs');
  assert(intakeJs.includes('brief_answers'), 'brief answers are sent in the lead payload');
  assert(intakeJs.includes('family-stage-chips'), 'workflow stages render as visible chips');
  assert(intakeJs.includes('family-menu-chips'), 'portal menus preview per service');
  assert(intakeJs.includes('BRIEF_FIELD_EXAMPLES'), 'brief fields have example placeholders');
  assert(intakeJs.includes("'Contoh: '"), 'examples are labelled in Indonesian');
  const briefFields = [...(fs.readFileSync(path.join(ROOT, 'assets/js/config.js'), 'utf8')).matchAll(/"intake_fields": \[([\s\S]*?)\]/g)]
    .flatMap(m => [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]));
  assert(briefFields.length >= 70, 'all service brief fields collected');
  briefFields.forEach(f => assert(intakeJs.includes("'" + f + "':"), 'example placeholder for field: ' + f));
  // Category/family consistency: stale or empty DB categories must not make
  // chatbot, web app, AI trainer, integrasi or evaluasi disagree between
  // dropdown group, banner and family panel.
  assert(intakeJs.includes('normalizeBlueprint'), 'blueprint display metadata is normalized');
  assert(intakeJs.includes('cust.family_label) || bp.category'), 'family label wins over stale DB category');
  const configJs = fs.readFileSync(path.join(ROOT, 'assets/js/config.js'), 'utf8');
  const backendGs = fs.readFileSync(path.join(ROOT, 'backend/agency-hub-backend.gs'), 'utf8');
  [configJs, backendGs].forEach((rawSrc) => {
    const src = rawSrc.replace(/\r\n/g, '\n');
    assert(src.includes('name: "Chatbot WhatsApp AI untuk UMKM",\n          category: "AI & Data"'), 'chatbot category is AI & Data');
    assert(!src.includes('category: "Aplikasi Web & Chatbot"') && !src.includes('"family_label": "Aplikasi Web & Chatbot"'), 'old mixed family label only in legacy resolvers');
    assert(src.includes('"Pembuatan Aplikasi Web"') || src.includes("'Pembuatan Aplikasi Web'"), 'aplikasi web service named without MVP');
    assert(!src.includes('name: "Pembuatan Web App & MVP"'), 'MVP no longer in service name (legacy resolver excepted)');
    assert(!src.includes('category: "Cybersecurity"'), 'no stale English cybersecurity category');
    assert(!src.includes('category: "Narasumber & Pelatihan"'), 'no stale narasumber category');
  });
  // Unknown ?layanan= slug must warn, never claim the fallback was selected.
  assert(intakeJs.includes('invalidSlugPending'), 'invalid slug state is tracked');
  assert(intakeJs.includes('Tautan layanan tidak dikenali'), 'invalid slug shows an honest warning');
  // ...and truly selects nothing: no Web App default, no family panel,
  // placeholder option, draft cannot resurrect a selection, submit blocked.
  assert(intakeJs.includes("(invalidSlug ? '' : 'WEB_APP_MVP')"), 'invalid slug gets no default blueprint');
  assert(intakeJs.includes('Pilih jenis layanan'), 'invalid slug shows a choose-service placeholder');
  assert(intakeJs.includes("else if (invalidSlug) sel.value = '';"), 'select value is emptied on invalid slug');
  assert(intakeJs.includes('Boolean(topicBp || invalidSlug)'), 'saved draft cannot overwrite the empty selection');
  assert(intakeJs.includes('Pilih jenis layanan terlebih dahulu'), 'submit requires choosing a service');
  // Direct slug load and dropdown switch render the same expanded panel.
  assert(intakeJs.includes('family-panel-expanded'), 'family panel renders expanded on every path');
  // Taxonomy 16 Dec: Website vs Aplikasi distinct, chatbot in AI & Data.
  assert(configJs.includes("'pembuatan-website': 'COMPANY_PROFILE'"), 'website slug alias');
  assert(configJs.includes("'pembuatan-aplikasi-web': 'WEB_APP_MVP'"), 'aplikasi slug alias');
  assert(configJs.includes("'chatbot': 'CHATBOT_WHATSAPP_AI'"), 'chatbot slug alias');
  assert(configJs.includes("'pembuatan-web-app': 'WEB_APP_MVP'"), 'old web-app slug still lands on aplikasi');
  assert(configJs.includes("name: 'Pembuatan Website'"), 'website service public name');
  assert(!/INTERNAL_BLUEPRINT_IDS: \[[^\]]*'COMPANY_PROFILE'/.test(configJs), 'website service is public, not internal');
  assert(configJs.includes('Paket MVP (versi pertama ramping'), 'MVP is a package level');
  assert(configJs.includes('"family_label": "Website & Aplikasi"'), 'website & aplikasi family label');
  assert(backendGs.includes('"family": "ai_data"'), 'backend chatbot family ai_data present');
  assert(intakeJs.includes("panel.dataset.expanded = 'true'"), 'expanded panel state is explicit');
  passed += 1;

  // Portal/dev consistency: family labels, billing model, brief forwarding,
  // per-family data/checklist labels, termin templates, manual blueprint choice.
  const clientJs = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
  const devJs = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
  assert(clientJs.includes("famLabels[pageKey] || t('page.' + pageKey + '.short'"), 'mobile short label uses family page_labels');
  assert(clientJs.includes('client-family-invoice-badges'), 'client billing shows family/invoice badges');
  assert(clientJs.includes('FAMILY_DATA_TITLES') && clientJs.includes('FAMILY_CHECKLISTS'), 'data blocks and checklists are family-aware');
  assert(clientJs.includes('data-brief-answers'), 'intake brief answers shown on data page');
  assert(devJs.includes('adm-proj-family-invoice'), 'dev project form shows family/invoice labels');
  assert(devJs.includes("invModel === 'event'") && devJs.includes("invModel === 'recurring'") && devJs.includes("invModel === 'batch'"), 'termin templates follow invoice model');
  assert(!devJs.includes("invModel === 'event' ? 'Pelunasan sisa tagihan sebelum peluncuran website"), 'event termin never uses website launch text');
  assert(indexHtml.includes('adm-new-project-blueprint'), 'manual project offers blueprint choice');
  assert(devJs.includes('chosenBpId'), 'manual project uses chosen blueprint, not the first');
  assert(backendGs.includes('projectConfig.brief_answers = forwardedBrief'), 'lead conversion forwards brief answers');
  assert(backendGs.includes('brief_answers: briefAnswers'), 'normalize preserves brief answers');
  assert(backendGs.includes('invoice_label: sanitizeSingleLine_(parsed.invoice_label'), 'normalize preserves invoice label');
  const stylesCss = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8').replace(/\r\n/g, '\n');
  assert(stylesCss.includes('background: #14532D;\n  color: #FFFFFF;'), 'workflow step numbers use high-contrast white on dark green');
  assert(indexHtml.includes('20261218r147'), 'assets bumped to r147');
  // Affordance r121: dropdown berchevron tegas, isian teks bercekungan.
  assert(stylesCss.includes('Affordance kontrol r121'), 'affordance block present');
  assert(stylesCss.includes('select {\n  appearance: none;'), 'select uses custom chevron, not faint native arrow');
  assert(stylesCss.includes("stroke='%231B1712'"), 'chevron drawn in ink');
  assert(stylesCss.includes('padding-right: 48px;'), 'select text never runs under chevron');
  assert(stylesCss.includes('select:has(> option[value=""]:checked)'), 'unselected placeholder option is muted');
  assert(stylesCss.includes('box-shadow: inset 2px 2px 0 rgba(166, 124, 82, 0.32)'), 'text inputs look fillable (paper inset)');
  assert(stylesCss.includes('@media (hover: hover) and (pointer: fine)'), 'hover effect only on hover-capable devices');
  assert(stylesCss.includes('select:focus {'), 'select focus effect present');
  assert(stylesCss.includes('outline: 3px solid var(--accent);'), 'focus outline stays visible');
  assert(stylesCss.includes('.currency-select {\n  appearance: none;'), 'currency dropdown also gets a chevron');
  assert(stylesCss.includes('@media (forced-colors: active)'), 'forced-colors mode hands control back to system');
  assert(stylesCss.includes('input:disabled, select:disabled, textarea:disabled'), 'disabled controls do not look fillable');
  assert(stylesCss.includes('.sync-icon-badge,\n.btn-icon-only { width: 44px;'), 'icon controls are 44px tap targets');
  assert(stylesCss.includes('.ah-date-cell { height: 44px; }'), 'date cells are 44px tap targets');
  assert(stylesCss.includes('img, svg, video, canvas { max-width: 100%; }'), 'media never overflows its container');
  assert(stylesCss.includes('@media (max-width: 639px)'), 'mobile rules present');
  assert(stylesCss.includes('.brief-field textarea {'), 'brief spacing rules present');
  const i18nTagSrc = fs.readFileSync(path.join(ROOT, 'assets/js/i18n.js'), 'utf8');
  assert(i18nTagSrc.includes("'app.tagline': 'Portal Permintaan & Pengelolaan Proyek Klien'"), 'ID header tagline present');
  assert(i18nTagSrc.includes("'app.tagline': 'Client Project Request & Management Portal'"), 'EN header tagline present');
  const uiUtilsSrc = fs.readFileSync(path.join(ROOT, 'assets/js/ui-utils.js'), 'utf8');
  assert(uiUtilsSrc.includes('isDefaultTag ? defaultTag : suppliedTag'), 'default header tagline follows language, custom tagline preserved');
  passed += 1;


  // Session hardening r93: 12h client cap, pin_ver invalidation, admin epoch,
  // invite session + PINV2 storage. Brief forwarding asserted above stays.
  const sha = (x) => crypto.createHash('sha256').update(String(x), 'utf8').digest('hex');
  assert(backendGs.includes('const DEFAULT_CLIENT_SESSION_MAX_HOURS = 12'), 'session hours default 12, editable in settings');
  assert(backendGs.includes("const BACKEND_REVISION = '2026-12-23-r142'"));
  const devWsSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
  const clientPortalSrc = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
  assert(devWsSrc.includes('Serahkan Semua Dokumen') || devWsSrc.includes('dev.handover_btn'), 'handover dev button wired');
  assert(devWsSrc.includes('data-handover-prepare') && devWsSrc.includes('data-handover-wa'), 'handover dev actions wired');
  assert(clientPortalSrc.includes('data-handover-confirm') && clientPortalSrc.includes('confirmDocumentHandoverReceipt'), 'handover client receipt wired');
  assert(backendGs.includes('adminPrepareDocumentHandover') && backendGs.includes('06_Serah_Terima_Final'), 'handover backend wired');
  assert(backendGs.includes('function authorizeAgencyHubDriveSharing()'), 'drive sharing auth helper present');
  assert(backendGs.includes('sharingErrorMessage_(err, diag)'), 'clear sharing-denied message with diagnostics');
  assert(backendGs.includes('DriveApp.createFile(pdfBlob)'), 'PDF created in script owner root before sharing');
  assert(backendGs.includes('file.moveTo(folder)'), 'PDF moved into project folder after sharing');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'backend/appsscript.json'), 'utf8'));
  ['https://www.googleapis.com/auth/drive','https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/script.send_mail','https://www.googleapis.com/auth/script.external_request','https://www.googleapis.com/auth/script.scriptapp','https://www.googleapis.com/auth/userinfo.email']
    .forEach((sc) => assert(manifest.oauthScopes.includes(sc), 'manifest scope ' + sc));
  assert.strictEqual(manifest.webapp.executeAs, 'USER_DEPLOYING');
  assert.strictEqual(manifest.webapp.access, 'ANYONE_ANONYMOUS');
  assert(!backendGs.includes('"category": "Narasumber & Pelatihan"'), 'seed materi category uses new family label');
  assert((backendGs.match(/validateClientPinVersion_\(/g) || []).length >= 10, 'definition + client call sites');
  // Legacy client session (no pin_ver/max_expires_ms) is rejected.
  scriptCache['cli_sess_' + sha('legacy-client-token')] = {
    val: JSON.stringify({ project_id: convRes.project_id, access_token: convRes.access_token }),
    expiresAt: Date.now() + 7200 * 1000
  };
  assert.strictEqual(callPost({ action: 'getPortalState', clientToken: 'legacy-client-token' }).authExpired, true);
  // Over-cap record is rejected even with a pin_ver present.
  scriptCache['cli_sess_' + sha('overcap-client-token')] = {
    val: JSON.stringify({
      project_id: convRes.project_id, access_token: convRes.access_token, pin_ver: 'x',
      created_at_ms: Date.now() - 73 * 60 * 60 * 1000, max_expires_ms: Date.now() + 60 * 60 * 1000
    }),
    expiresAt: Date.now() + 7200 * 1000
  };
  assert.strictEqual(callPost({ action: 'getPortalState', clientToken: 'overcap-client-token' }).authExpired, true);
  // PIN reset rotates pin_ver and invalidates the previously issued session.
  const preReset = callPost({ action: 'verifyClientPin', accessToken: convRes.access_token, clientPin });
  assert.strictEqual(preReset.ok, true);
  assert.strictEqual(callPost({ action: 'getPortalState', clientToken: preReset.clientToken }).ok, true);
  const pinReset2 = callPost({ action: 'adminResetClientPin', adminToken, projectId: convRes.project_id });
  assert.strictEqual(pinReset2.ok, true);
  clientPin = pinReset2.generated_client_pin;
  assert.strictEqual(callPost({ action: 'getPortalState', clientToken: preReset.clientToken }).authExpired, true);
  const postReset = callPost({ action: 'verifyClientPin', accessToken: convRes.access_token, clientPin });
  assert.strictEqual(postReset.ok, true);
  clientToken = postReset.clientToken;
  // Legacy admin session without epoch is rejected; password change rotates
  // the epoch and invalidates other admin sessions.
  scriptCache['admin_sess_' + sha('legacy-admin-token')] = {
    val: JSON.stringify({ created_at_ms: Date.now(), max_expires_ms: Date.now() + 3600 * 1000 }),
    expiresAt: Date.now() + 1800 * 1000
  };
  assert.strictEqual(callPost({ action: 'adminGetOverview', adminToken: 'legacy-admin-token' }).authExpired, true);
  ctx.resetAdminLoginLockout();
  const secondAdmin = callPost({ action: 'adminLogin', password: 'StrongPassword#2026' });
  assert.strictEqual(secondAdmin.ok, true, JSON.stringify(secondAdmin));
  const epochChange = callPost({ action: 'adminChangePassword', adminToken, currentPassword: 'StrongPassword#2026', newPassword: 'EpochStrong!2026' });
  assert.strictEqual(epochChange.ok, true);
  assert.strictEqual(callPost({ action: 'adminGetOverview', adminToken: secondAdmin.adminToken }).authExpired, true);
  adminToken = epochChange.adminToken;
  assert.strictEqual(callPost({ action: 'adminGetOverview', adminToken }).ok, true);
  // Invite PINs are stored as PINV2 hashes, never exposed in overview, and
  // submit requires the invite session (or PIN), not just the invite token.
  const inv2 = callPost({
    action: 'adminCreateInvite', adminToken,
    invite: { prospect_name: 'Klien PINV2', prospect_email: 'pinv2@example.com', preset_blueprint_id: 'COMPANY_PROFILE' }
  });
  assert.strictEqual(inv2.ok, true);
  const invRow = sheets.RequestInvites._data.find(r => r[0] === inv2.invite_code);
  assert(String(invRow[10]).startsWith('PINV2:'), 'invite PIN stored hashed');
  assert(!String(invRow[10]).includes(inv2.invite_pin));
  const ov2 = callPost({ action: 'adminGetOverview', adminToken });
  const ovInv = ov2.invites.find(iv => iv.invite_code === inv2.invite_code);
  assert.strictEqual(ovInv.has_invite_pin, true);
  assert.strictEqual(ovInv.invite_pin, undefined);
  delete scriptCache.throttle_req_global;
  const bypassSubmit = callPost({
    action: 'submitProjectRequest', inviteToken: inv2.invite_token,
    clientName: 'Bypass', clientWa: '628111222333', clientEmail: 'bypass-pinv2@example.com'
  });
  assert.strictEqual(bypassSubmit.ok, false);
  assert.strictEqual(bypassSubmit.authExpired, true, JSON.stringify(bypassSubmit));
  const inv2Cfg = callPost({ action: 'getRequestConfig', inviteToken: inv2.invite_token, invitePin: inv2.invite_pin, checkInvitePin: true });
  assert.strictEqual(inv2Cfg.invite_pin_verified, true);
  assert(inv2Cfg.inviteSessionToken);
  delete scriptCache.throttle_req_global;
  const inv2Submit = callPost({
    action: 'submitProjectRequest', inviteToken: inv2.invite_token, inviteSessionToken: inv2Cfg.inviteSessionToken,
    clientName: 'Klien PINV2', clientWa: '628111222333', clientEmail: 'pinv2-submit@example.com',
    blueprintId: 'COMPANY_PROFILE', briefSummary: 'Sesi undangan',
    payload: { brief_answers: { topik: 'Sesi undangan' }, routing_answer: 'Ya' }
  });
  assert.strictEqual(inv2Submit.ok, true);
  const inv2Lead = sheets.Leads._data.find(r => r[0] === inv2Submit.request_id);
  assert(JSON.parse(inv2Lead[11]).brief_answers.topik === 'Sesi undangan', 'brief answers preserved through invite session submit');
  passed += 1;

  // Client-facing numbers are developer settings with defaults, not
  // hardcoded text: save non-defaults, read them back everywhere, clamp
  // out-of-range input, then restore defaults.
  const numSave = callPost({ action: 'adminSaveSettings', adminToken, settings: {
    SLA_RESPONSE_BUSINESS_DAYS: 3, SLA_REVIEW_BUSINESS_DAYS: 2,
    PROPOSAL_VALIDITY_DAYS: 21, CLIENT_SESSION_MAX_HOURS: 24,
    STALE_THRESHOLD_BUSINESS_DAYS: 5, MAGIC_LINK_VALIDITY_DAYS: 3
  } });
  assert.strictEqual(numSave.ok, true, JSON.stringify(numSave));
  const ovNums = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ovNums.settings.SLA_RESPONSE_BUSINESS_DAYS, 3);
  assert.strictEqual(ovNums.settings.SLA_REVIEW_BUSINESS_DAYS, 2);
  assert.strictEqual(ovNums.settings.PROPOSAL_VALIDITY_DAYS, 21);
  assert.strictEqual(ovNums.settings.CLIENT_SESSION_MAX_HOURS, 24);
  assert.strictEqual(ovNums.settings.STALE_THRESHOLD_BUSINESS_DAYS, 5);
  assert.strictEqual(ovNums.settings.MAGIC_LINK_VALIDITY_DAYS, 3);
  assert.strictEqual(ovNums.stale_queue.threshold_business_days, 5);
  const cfgNums = callPost({ action: 'getRequestConfig' });
  assert.deepStrictEqual(cfgNums.client_numbers, {
    sla_response_business_days: 3, sla_review_business_days: 2,
    proposal_validity_days: 21, client_session_max_hours: 24,
    stale_threshold_business_days: 5, magic_link_validity_days: 3
  });
  const metaNums = callPost({ action: 'getPortalMeta', accessToken: convRes.access_token });
  assert.strictEqual(metaNums.client_numbers.client_session_max_hours, 24);
  // Session length follows the setting (24h, beyond the old 12h cap).
  const sess24 = callPost({ action: 'verifyClientPin', accessToken: convRes.access_token, clientPin });
  assert.strictEqual(sess24.ok, true, JSON.stringify(sess24));
  const sessRec = JSON.parse(scriptCache['cli_sess_' + sha(sess24.clientToken)].val);
  assert(Math.abs((sessRec.max_expires_ms - sessRec.created_at_ms) - 24 * 3600 * 1000) < 5000, 'session max follows setting');
  assert.strictEqual(callPost({ action: 'getPortalState', clientToken: sess24.clientToken }).client_numbers.proposal_validity_days, 21);
  // Out-of-range values clamp instead of breaking client text.
  callPost({ action: 'adminSaveSettings', adminToken, settings: {
    SLA_RESPONSE_BUSINESS_DAYS: 999, PROPOSAL_VALIDITY_DAYS: 0, CLIENT_SESSION_MAX_HOURS: 999, MAGIC_LINK_VALIDITY_DAYS: 999
  } });
  const ovClamp = callPost({ action: 'adminGetOverview', adminToken });
  assert.strictEqual(ovClamp.settings.SLA_RESPONSE_BUSINESS_DAYS, 30);
  assert.strictEqual(ovClamp.settings.PROPOSAL_VALIDITY_DAYS, 14);
  assert.strictEqual(ovClamp.settings.CLIENT_SESSION_MAX_HOURS, 72);
  assert.strictEqual(ovClamp.settings.MAGIC_LINK_VALIDITY_DAYS, 30);
  // Restore defaults so later runs/manual checks see current values.
  callPost({ action: 'adminSaveSettings', adminToken, settings: {
    SLA_RESPONSE_BUSINESS_DAYS: 1, SLA_REVIEW_BUSINESS_DAYS: 1,
    PROPOSAL_VALIDITY_DAYS: 14, CLIENT_SESSION_MAX_HOURS: 12,
    STALE_THRESHOLD_BUSINESS_DAYS: 1, MAGIC_LINK_VALIDITY_DAYS: 2
  } });
  const cfgDefault = callPost({ action: 'getRequestConfig' });
  assert.deepStrictEqual(cfgDefault.client_numbers, {
    sla_response_business_days: 1, sla_review_business_days: 1,
    proposal_validity_days: 14, client_session_max_hours: 12,
    stale_threshold_business_days: 1, magic_link_validity_days: 2
  });
  // Frontend renders numbers from settings, with editable dev inputs.
  const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ['adm-sla-response', 'adm-sla-review', 'adm-proposal-validity', 'adm-client-session-hours', 'adm-stale-threshold', 'adm-magic-link-days']
    .forEach(id => assert(idxHtml.includes('id="' + id + '"'), 'dev setting input ' + id));
  const intakeSrc = fs.readFileSync(path.join(ROOT, 'assets/js/intake.js'), 'utf8');
  assert(intakeSrc.includes('renderIntakeClientNumbers'), 'intake renders SLA from settings');
  assert(!intakeSrc.includes('maks. 1 hari kerja'), 'no hardcoded SLA in intake');
  const portalSrc = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
  assert(portalSrc.includes('clientNumbers'), 'portal renders numbers from settings');
  assert(!portalSrc.includes('14 hari sejak') && !portalSrc.includes('maks. 12 jam'), 'no hardcoded proposal/session numbers in portal');
  passed += 1;

  // i18n audit: dictionary parity + dynamic label coverage + EN examples.
  {
    const i18nSrc = fs.readFileSync(path.join(ROOT, 'assets/js/i18n.js'), 'utf8');
    const enPart = i18nSrc.split('\n    en: {')[1];
    const idPart = i18nSrc.split('\n    en: {')[0];
    const keysOf = s => new Set([...s.matchAll(/'([\w.\-]+)':\s*'/g)].map(m => m[1]));
    const idKeys = keysOf(idPart); const enKeys = keysOf(enPart);
    assert.deepStrictEqual([...idKeys].filter(k => !enKeys.has(k)), [], 'no ID keys missing EN');
    assert.deepStrictEqual([...enKeys].filter(k => !idKeys.has(k)), [], 'no EN keys missing ID');
    assert(i18nSrc.includes('function trLabel'), 'trLabel label translation layer exists');
    const cfgSrc = fs.readFileSync(path.join(ROOT, 'assets/js/config.js'), 'utf8');
    const labelEnBlock = i18nSrc.split('const LABEL_EN = {')[1].split('\n  };')[0];
    const covered = new Set([...labelEnBlock.matchAll(/"((?:[^"\\]|\\.)*)":/g)].map(m => JSON.parse('"' + m[1] + '"')));
    const custBlock = cfgSrc.split('BLUEPRINT_CUSTOMIZATION')[1] || '';
    const dynLabels = new Set();
    [...custBlock.matchAll(/"(?:family_label|invoice_label|title|termin_badge|routing_question)":\s*"([^"]+)"/g)]
      .forEach(m => dynLabels.add(m[1]));
    // Payment-scheme values (default_dp_percent) render as "Payment scheme: ..."
    // in EN intake and as dp_percent in portal/dev summaries: cover every variant.
    [...cfgSrc.matchAll(/["']?default_dp_percent["']?\s*:\s*["']([^"']+)["']/g)]
      .forEach(m => dynLabels.add(m[1]));
    assert(covered.has('DP booking tanggal / pelunasan acara'), 'event payment scheme has EN translation');
    const portalSrc2 = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
    assert(portalSrc2.includes("tl(com.dp_percent || 'DP 50% / Pelunasan 50%')"), 'portal payment scheme display translated');
    const devSrc2 = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    assert(devSrc2.includes("tl(com.dp_percent || 'DP 50% / Pelunasan 50%')"), 'dev payment scheme summary translated');
    [...custBlock.matchAll(/"(?:intake_fields|routing_options)":\s*\[([^\]]*)\]/g)]
      .forEach(m => [...m[1].matchAll(/"([^"]+)"/g)].forEach(x => dynLabels.add(x[1])));
    const missingLabels = [...dynLabels].filter(l => l && !covered.has(l));
    assert.deepStrictEqual(missingLabels, [], 'every dynamic family label has an EN translation');
    const intakeSrc2 = fs.readFileSync(path.join(ROOT, 'assets/js/intake.js'), 'utf8');
    assert(intakeSrc2.includes('BRIEF_FIELD_EXAMPLES_EN'), 'EN placeholder examples exist');
    const exKeys = s => new Set([...s.matchAll(/(?:'([^']+)'|"([^"]+)"):/g)].map(m => m[1] || m[2]));
    const idEx = exKeys(intakeSrc2.split('BRIEF_FIELD_EXAMPLES = {')[1].split('};')[0]);
    const enEx = exKeys(intakeSrc2.split('BRIEF_FIELD_EXAMPLES_EN = {')[1].split('};')[0]);
    assert.deepStrictEqual([...idEx].filter(k => !enEx.has(k)), [], 'every ID example has an EN example');
    passed += 1;
  }

  // Light only: no dark/system toggle, stored preference reset, visibility kept.
  {
    const idx2 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert(!idx2.includes('data-toggle-theme') && !idx2.includes('theme-toggle'), 'no display-mode toggle in any header');
    assert(idx2.includes('<meta name="color-scheme" content="light">'), 'color-scheme light only');
    assert(idx2.includes("localStorage.removeItem('agency-display-mode')"), 'stored dark/system preference reset on load');
    assert(idx2.includes("setAttribute('data-theme', 'light')"), 'light forced before paint');
    assert(!idx2.includes('prefers-color-scheme'), 'OS dark preference ignored');
    const i18n2 = fs.readFileSync(path.join(ROOT, 'assets/js/i18n.js'), 'utf8');
    assert(!i18n2.includes('hdr.theme_') && !i18n2.includes('applyTheme') && !i18n2.includes('getThemePref'), 'theme toggle logic and labels removed');
    assert(i18n2.includes('function forceLightTheme') && i18n2.includes("removeItem('agency-display-mode')"), 'light reset in i18n boot');
    const css2 = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8').replace(/\r\n/g, '\n');
    assert(css2.includes('color-scheme: light') && !css2.includes('color-scheme: dark'), 'CSS light scheme only');
    assert(!css2.includes('html[data-theme="dark"]') && !css2.includes('.theme-toggle-btn'), 'dark palette and toggle styles removed');
    assert(css2.includes('input::placeholder, textarea::placeholder { color: #665B4D; opacity: 1; }'), 'placeholder contrast explicit');
    assert(css2.includes('#intake-request-view .portal-header { position: sticky;'), 'mobile intake header sticky compact');
    assert(css2.includes('#developer-workspace-view .nav-strip { position: sticky;'), 'mobile dev nav sticky, header not eating viewport');
    assert(css2.includes('.header-tools { flex: 1 1 100%; justify-content: flex-start;'), 'mobile header tools wrap full width');
    assert(css2.includes('.lang-toggle-btn,\n.currency-switch-wrap { min-height: 44px; }'), 'remaining header controls 44px tap target');
    passed += 1;
  }


  // Perf + optional-details sync: lazy modules stay, accordion follows service.
  {
    const idx3 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const appSrc3 = fs.readFileSync(path.join(ROOT, 'assets/js/app.js'), 'utf8');
    const intake3 = fs.readFileSync(path.join(ROOT, 'assets/js/intake.js'), 'utf8');
    const sw3 = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert(!idx3.includes('<script defer src="assets/js/client-portal.js'), 'client portal not in initial scripts');
    assert(!idx3.includes('<script defer src="assets/js/dev-workspace.js'), 'dev workspace not in initial scripts');
    assert(appSrc3.includes('ensureClient') && appSrc3.includes('ensureDev'), 'lazy module loaders exist');
    assert(intake3.includes('provisionalConfig') && intake3.includes('awaitConfigReady'), 'form paints before config, submit waits for config');
    assert(sw3.includes('isVersionedAsset') && !sw3.includes('dev-workspace.js?v='), 'SW cache-first versioned assets, slim precache');
    ['req-existing-domain-wrap','req-reference-urls-wrap','intake-extra-summary','intake-upload-hint'].forEach(id =>
      assert(idx3.includes('id="' + id + '"'), 'optional accordion element: ' + id));
    assert(intake3.includes('OPTIONAL_FIELD_COPY') && intake3.includes('syncOptionalDetails(cust,'), 'optional accordion syncs per service family');
    ['acara','keamanan','ai_data','web','visibilitas','retainer','konten'].forEach(f =>
      assert(intake3.includes(f + ': { webFields:'), 'optional copy for family: ' + f));
    assert(idx3.includes('class="field hidden" id="req-existing-domain-wrap"') && idx3.includes('class="field hidden" id="req-reference-urls-wrap"'), 'website fields hidden by default until service sync');
    assert(intake3.includes('acara: { webFields: false') && intake3.includes('web: { webFields: true'), 'event hides website fields, web shows them');
    assert(intake3.includes('Tanggal Acara / Target Pelaksanaan') && intake3.includes('Event Date / Target Date'), 'event optional labels ID+EN');
    assert(intake3.includes('Website Kompetitor / Pembanding') && intake3.includes('Competitor / Comparison Websites'), 'visibility reference labels ID+EN');
    assert(intake3.includes('routingAnswersByBlueprint'), 'routing answer preserved per blueprint');
    assert(intake3.includes("w.classList.contains('hidden')) ? ''"), 'hidden website fields not submitted for other families');
    const css3 = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8').replace(/\r\n/g, '\n');
    assert(css3.includes('.family-stage-chips li .badge {\n  flex: 0 0 auto; width: max-content; min-width: max-content; max-width: none;'), 'termin badge PELUNASAN keeps intrinsic width, never breaks per letter');
    assert(css3.includes('.family-stage-title {\n  flex: 1 1 auto; min-width: 0;'), 'stage title shrinks/wraps beside badge at 390px');
    assert(intake3.includes('class=\"family-stage-title\"'), 'stage title wrapped in flexible span');
    assert(css3.includes('flex-wrap: nowrap; overflow-wrap: break-word;'), 'stage chip keeps badge inline, uniform with other chips');
    assert(css3.includes('min-height: 34px;') && css3.includes('padding: 2px 7px; font-size: 10px;'), 'stage chip and termin badge uniform compact size');
    // Semua label workflow: badge terpanjang harus muat utuh di panel 390px
    // (panel ~330px setelah padding); estimasi kasar 11px Jost + letter-spacing.
    const cfg3 = fs.readFileSync(path.join(ROOT, 'assets/js/config.js'), 'utf8');
    const badges3 = [...cfg3.matchAll(/termin_badge:\s*["']([^"']+)["']/g)].map(m => m[1]);
    assert(badges3.length > 0 && badges3.some(b => b.toUpperCase() === 'PELUNASAN'), 'workflow termin badges present incl PELUNASAN');
    badges3.forEach(b => assert(b.length * 8.5 + 22 < 330, 'badge fits 390px panel unwrapped: ' + b));
    assert(!css3.includes('.badge, .project-pill'), 'badge not forced overflow-wrap anywhere');
    passed += 1;
  }


  // Comprehensive audit r118 regressions.
  {
    const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
    const idx = read('index.html'), css = read('assets/styles.css'), intake = read('assets/js/intake.js');
    const portal = read('assets/js/client-portal.js'), dev = read('assets/js/dev-workspace.js');
    const api = read('assets/js/api.js'), cfg = read('assets/js/config.js'), backend = read('backend/agency-hub-backend.gs');
    assert(!idx.includes('100 MB') && !api.includes('MAX_UPLOAD_MB: 100'), 'upload limit 15MB consistent');
    assert(css.includes('--line-strong:') && css.includes('--shadow-sm:') && css.includes('--ink-muted:'), 'CSS vars defined');
    assert(intake.includes('lastBlueprintArgs') && intake.includes('extraTitle'), 'language rerender + draft title separation');
    assert(cfg.includes('family: internal ?') && cfg.includes("'Kustom'"), 'custom/legacy customization fallback');
    assert(dev.includes('active_pages: C.activePagesForBlueprint(targetBpId,'), 'convert keeps family/custom journey pages');
    assert(dev.includes('Object.assign({}, existingCfg') && dev.includes('Object.assign({}, existingCom'), 'dev save preserves brief/commercial');
    assert(backend.includes('blueprintExists_') && backend.includes('Hanya kiriman final terbaru'), 'backend validation + latest review');
    const plainTerms = portal.slice(portal.indexOf('function renderProposalPlainTerms'), portal.indexOf('function renderPinGateHint')); assert(plainTerms.includes('const validityDays') && plainTerms.includes('validityDays +') && !plainTerms.includes('nums.'), 'proposal plain terms validity defined (nums regression)');
    assert(api.includes('Alamat email aktif wajib') && api.includes('C.activePagesForBlueprint(bpId, bp)'), 'mock parity');
    passed += 1;
  }


  // WhatsApp templates r119: editable ID/EN defaults persisted in
  // Settings (backend + mock), wa.me prefilled buttons dev->client and
  // client->studio, no auto-send.
  {
    const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
    const cfgSrc = read('assets/js/config.js');
    const devSrc = read('assets/js/dev-workspace.js');
    const portalSrc = read('assets/js/client-portal.js');
    const idxSrc = read('index.html');
    const cssSrc = read('assets/styles.css');
    const WA_KEYS = ['lead_response', 'proposal_ready', 'dp_invoice', 'payment_verified',
      'data_needed', 'progress_milestone', 'completion', 'event_reminder', 'document_ready',
      'client_proposal_question', 'client_payment_proof', 'client_data_submitted',
      'client_progress_question', 'client_completion_confirmation', 'client_magic_link_request'];
    WA_KEYS.forEach(k => assert(cfgSrc.includes('"' + k + '"'), 'WA template default: ' + k));
    // Config defaults and backend defaults must not drift apart.
    const cfgDefaults = mSb.window.AgencyHubConfig.WA_TEMPLATES_DEFAULT;
    assert.deepStrictEqual(Object.keys(cfgDefaults).sort(), WA_KEYS.slice().sort());
    const backendDefaults = ctx.resolveWaTemplates_(null);
    WA_KEYS.forEach(k => {
      assert.strictEqual(backendDefaults[k].id, cfgDefaults[k].id, 'backend ID default matches config: ' + k);
      assert.strictEqual(backendDefaults[k].en, cfgDefaults[k].en, 'backend EN default matches config: ' + k);
      assert(cfgDefaults[k].id.includes('{nama}') || cfgDefaults[k].id.includes('{studio}'), 'placeholder in ID: ' + k);
    });
    // Seeded into Settings sheet on setup.
    assert(sheets.Settings._data.some(r => r[0] === 'WA_TEMPLATES_JSON'), 'WA templates seeded in Settings');
    // Save custom text; unknown keys dropped, overlong text capped,
    // blank language falls back to default.
    const waSave = callPost({ action: 'adminSaveSettings', adminToken, settings: {
      WA_TEMPLATES: {
        lead_response: { id: 'Halo {nama}, lead {nomor} diterima.', en: '' },
        client_payment_proof: { id: 'Bukti {nomor} {total} terkirim.', en: 'Proof {nomor} sent.' },
        bogus_key: { id: 'x', en: 'y' },
        dp_invoice: { id: 'x'.repeat(5000), en: 'Invoice {nomor}' }
      }
    } });
    assert.strictEqual(waSave.ok, true, JSON.stringify(waSave));
    const ovWa = callPost({ action: 'adminGetOverview', adminToken });
    assert.strictEqual(ovWa.settings.WA_TEMPLATES.lead_response.id, 'Halo {nama}, lead {nomor} diterima.');
    assert.strictEqual(ovWa.settings.WA_TEMPLATES.lead_response.en, cfgDefaults.lead_response.en, 'blank EN falls back to default');
    assert.strictEqual(ovWa.settings.WA_TEMPLATES.bogus_key, undefined, 'unknown template key dropped');
    assert.strictEqual(ovWa.settings.WA_TEMPLATES.dp_invoice.id.length, 1200, 'template text capped');
    assert.strictEqual(ovWa.settings.WA_TEMPLATES.event_reminder.id, cfgDefaults.event_reminder.id, 'unsaved template keeps default');
    // Portal state exposes only the client->studio templates.
    const portalWa = callPost({ action: 'getPortalState', clientToken });
    assert.strictEqual(portalWa.ok, true, JSON.stringify(portalWa));
    assert.deepStrictEqual(Object.keys(portalWa.wa_templates).sort(),
      WA_KEYS.filter(k => k.startsWith('client_')).sort(), 'portal gets client templates only');
    assert.strictEqual(portalWa.wa_templates.client_payment_proof.id, 'Bukti {nomor} {total} terkirim.');
    // Restore defaults for later/manual checks.
    callPost({ action: 'adminSaveSettings', adminToken, settings: { WA_TEMPLATES: {} } });
    const ovWa2 = callPost({ action: 'adminGetOverview', adminToken });
    assert.strictEqual(ovWa2.settings.WA_TEMPLATES.lead_response.id, cfgDefaults.lead_response.id);
    // Mock parity: save + overview + portal subset.
    const mockWaSave = await MockApi.apiCall('adminSaveSettings', {
      adminToken: aTok,
      settings: { WA_TEMPLATES: { progress_milestone: { id: 'Progres {tahap} {status}', en: 'Progress {tahap}' } } }
    }, 'POST');
    assert.strictEqual(mockWaSave.ok, true, JSON.stringify(mockWaSave));
    const mockOvWa = await MockApi.apiCall('adminGetOverview', { adminToken: aTok }, 'POST');
    assert.strictEqual(mockOvWa.settings.WA_TEMPLATES.progress_milestone.id, 'Progres {tahap} {status}');
    assert.strictEqual(mockOvWa.settings.WA_TEMPLATES.lead_response.id, cfgDefaults.lead_response.id, 'mock defaults parity');
    const mockPortalWa = await MockApi.apiCall('getPortalState', { clientToken: vRes.clientToken }, 'POST');
    assert(mockPortalWa.wa_templates && mockPortalWa.wa_templates.client_proposal_question, 'mock portal client templates');
    assert.strictEqual(mockPortalWa.wa_templates.lead_response, undefined, 'mock portal hides dev templates');
    // Fill/normalize/build helpers.
    const U2 = mSb.window.AgencyHubUtils;
    assert.strictEqual(U2.normalizeWaDigits('0812-3456-7890'), '6281234567890');
    assert.strictEqual(U2.normalizeWaDigits('+62 812 3456 7890'), '6281234567890');
    assert.strictEqual(U2.normalizeWaDigits('81234567890'), '6281234567890');
    const filled = U2.fillWaTemplate('Halo {nama}\nPortal: {portal}\nStatus: {status}',
      { nama: 'Budi', portal: '', status: 'Baru' });
    assert.strictEqual(filled, 'Halo Budi\n\nStatus: Baru', 'empty labelled line dropped + paragraph spacing');
    // Sapaan WA: kosong -> Bapak/Ibu (ID) / Mr/Mrs (EN), bisa diatur,
    // nama asli selalu menang; template ketat mengikuti bahasa aktif.
    assert.strictEqual(U2.waGreetingName('', false), 'Bapak/Ibu');
    assert.strictEqual(U2.waGreetingName('  ', true), 'Mr/Mrs');
    assert.strictEqual(U2.waGreetingName('Budi', true), 'Budi');
    assert.strictEqual(U2.waGreetingName('', false, { WA_GREETING_NAME_ID: 'Kak' }), 'Kak');
    assert.strictEqual(U2.waGreetingName('', true, { en: 'Sir/Madam' }), 'Sir/Madam');
    assert.strictEqual(U2.waTemplateText({ lead_response: { id: 'Halo ID', en: '' } }, 'lead_response', true),
      cfgDefaults.lead_response.en, 'EN kosong -> bawaan EN, bukan ID');
    assert.strictEqual(U2.waTemplateText({ lead_response: { id: '', en: 'Hi EN' } }, 'lead_response', false),
      cfgDefaults.lead_response.id, 'ID kosong -> bawaan ID, bukan EN');
    assert(!devSrc.includes('tpl.en || tpl.id') && !portalSrc.includes('tpl.en || tpl.id'),
      'tidak ada fallback template lintas bahasa');
    assert(idxSrc.includes('id="adm-wa-greeting-id"') && idxSrc.includes('id="adm-wa-greeting-en"'),
      'setup sapaan WA ID/EN');
    const greetSave = callPost({ action: 'adminSaveSettings', adminToken, settings: {
      WA_GREETING_NAME_ID: 'Kak', WA_GREETING_NAME_EN: 'Sir/Madam' } });
    assert.strictEqual(greetSave.ok, true, JSON.stringify(greetSave));
    const ovGreet = callPost({ action: 'adminGetOverview', adminToken });
    assert.strictEqual(ovGreet.settings.WA_GREETING_NAME_ID, 'Kak');
    assert.strictEqual(ovGreet.settings.WA_GREETING_NAME_EN, 'Sir/Madam');
    const portalGreet = callPost({ action: 'getPortalState', clientToken });
    assert.strictEqual(portalGreet.wa_greeting_names.id, 'Kak');
    assert.strictEqual(portalGreet.wa_greeting_names.en, 'Sir/Madam');
    callPost({ action: 'adminSaveSettings', adminToken, settings: {
      WA_GREETING_NAME_ID: '', WA_GREETING_NAME_EN: '' } });
    const ovGreet2 = callPost({ action: 'adminGetOverview', adminToken });
    assert.strictEqual(ovGreet2.settings.WA_GREETING_NAME_ID, 'Bapak/Ibu', 'kosong kembali bawaan ID');
    assert.strictEqual(ovGreet2.settings.WA_GREETING_NAME_EN, 'Mr/Mrs', 'kosong kembali bawaan EN');
    const mockGreetSave = await MockApi.apiCall('adminSaveSettings', {
      adminToken: aTok, settings: { WA_GREETING_NAME_ID: 'Kak', WA_GREETING_NAME_EN: 'Sir/Madam' } }, 'POST');
    assert.strictEqual(mockGreetSave.ok, true, JSON.stringify(mockGreetSave));
    const mockOvGreet = await MockApi.apiCall('adminGetOverview', { adminToken: aTok }, 'POST');
    assert.strictEqual(mockOvGreet.settings.WA_GREETING_NAME_ID, 'Kak');
    assert.strictEqual(mockOvGreet.settings.WA_GREETING_NAME_EN, 'Sir/Madam');
    const mockPortalGreet = await MockApi.apiCall('getPortalState', { clientToken: vRes.clientToken }, 'POST');
    assert.strictEqual(mockPortalGreet.wa_greeting_names.id, 'Kak');
    assert.strictEqual(mockPortalGreet.wa_greeting_names.en, 'Sir/Madam');
    await MockApi.apiCall('adminSaveSettings', {
      adminToken: aTok, settings: { WA_GREETING_NAME_ID: '', WA_GREETING_NAME_EN: '' } }, 'POST');
    assert(U2.buildWaHref('081234567890', 'Halo dunia').startsWith('https://wa.me/6281234567890?text=Halo%20dunia'));
    assert.strictEqual(U2.buildWaHref('123', 'x'), '', 'invalid number yields no link');
    // WA formatting r158/r161: personal and short — no bold title,
    // summary, or bullets. Document WA uses Sigit's exact four-
    // paragraph layout (greeting+total, PDF link, portal link,
    // expiry+chat invitation).
    const waVars = { nama: 'Budi', studio: 'Agency Hub Studio', proyek: 'Croosfaith Devotion',
      nomor: 'INV-202612-007-PL50', tahap: 'Tagihan & Pembayaran', status: 'Menunggu pembayaran',
      total: 'Rp1.000.000', batas: '23 Des 2026', bank: 'BCA 1234567890 a.n. Sigit',
      aksi: 'silakan transfer lalu unggah bukti bayar di portal',
      portal: 'https://agency.sigitadi.id/?croosfaith&k=abc', sla: 1, validitas: 14,
      dokumen: 'Invoice', drive: 'https://drive.google.com/file/d/x/view',
      berlaku: 'Link portalnya berlaku sampai 21 Des 2026 pukul 09.00 WIB ya.' };
    WA_KEYS.forEach(k => {
      ['id', 'en'].forEach(lang => {
        const msg = U2.fillWaTemplate(cfgDefaults[k][lang], waVars);
        assert(/^(Halo|Hi) /.test(msg), 'WA personal greeting: ' + k + ' ' + lang);
        assert(msg.includes('\n\n'), 'WA paragraph blocks: ' + k + ' ' + lang);
        assert(!msg.includes('•') && !/^(Ringkasan|Summary|Rincian|Details):/m.test(msg),
          'WA no summary/bullets: ' + k + ' ' + lang);
        assert(!msg.includes('*'), 'WA no bold title: ' + k + ' ' + lang);
        if (!k.startsWith('client_') && k !== 'event_reminder') {
          assert(msg.includes(lang === 'id' ? 'chat aja ya' : 'message me here'),
            'WA invite chat: ' + k + ' ' + lang);
        }
        msg.split('\n\n').forEach(block => {
          const lines = block.split('\n');
          assert(lines.length === 1 || (lines.length === 2 && /^https?:\/\//.test(lines[1])),
            'WA each info own paragraph: ' + k + ' ' + lang + ' ' + block);
        });
        assert(msg.length < 520, 'WA concise one-read: ' + k + ' ' + lang + ' ' + msg.length);
        assert(!msg.includes('_Link khusus') && !msg.includes('_This link'), 'WA expiry plain: ' + k + ' ' + lang);
        assert(!/\n{3,}/.test(msg), 'WA no stacked blanks: ' + k + ' ' + lang);
        assert(!/\{[a-z_]+\}/.test(msg), 'WA placeholders filled: ' + k + ' ' + lang);
        msg.split('\n').forEach(line => {
          if (line.includes('http') && k !== 'document_ready') {
            assert(/^https?:\/\/\S+$/.test(line), 'WA link stands alone: ' + k + ' ' + lang + ' ' + line);
          }
          if (line.includes('http') && k === 'document_ready') {
            assert(/^[^:\n]+: https?:\/\/\S+$/.test(line),
              'WA document label + link same line: ' + lang + ' ' + line);
          }
        });
      });
    });
    const oldDense = U2.fillWaTemplate(
      'Halo {nama}, berikut tagihan {proyek}.\nTahap: {tahap}\nTotal: {total}\nYang dibutuhkan: {aksi}\nBuka halaman: {portal}\n{berlaku}', waVars);
    assert(oldDense.includes('\n\nTahap:') && oldDense.includes('\n\nBuka halaman:\nhttps://'),
      'saved dense template auto-formatted as paragraphs');
    assert(!oldDense.includes('*') && !oldDense.includes('•') && !oldDense.includes('Yang dibutuhkan'),
      'saved dense template formal marks stripped');
    assert(oldDense.includes('\n\nLink portalnya berlaku'), 'expiry note separated plain');
    const docMsg = U2.fillWaTemplate(cfgDefaults.document_ready.id, waVars);
    assert.strictEqual(docMsg,
      'Halo Budi, Invoice Croosfaith Devotion sudah siap. Totalnya Rp 1.000.000.\n\n' +
      'PDF Invoice: https://drive.google.com/file/d/x/view\n\n' +
      'Portal proyek: https://agency.sigitadi.id/?croosfaith&k=abc\n\n' +
      'Link portalnya berlaku sampai 21 Des 2026 pukul 09.00 WIB ya. Kalau ada yang mau ditanyakan, chat aja ya.',
      'exact approved document WA layout ID');
    const docMsgEn = U2.fillWaTemplate(cfgDefaults.document_ready.en,
      Object.assign({}, waVars, { berlaku: 'The portal link is valid until 21 Dec 2026 at 09:00 WIB.' }));
    assert.strictEqual(docMsgEn,
      'Hi Budi, the Croosfaith Devotion Invoice is ready. The total is Rp 1.000.000.\n\n' +
      'Invoice PDF: https://drive.google.com/file/d/x/view\n\n' +
      'Project portal: https://agency.sigitadi.id/?croosfaith&k=abc\n\n' +
      'The portal link is valid until 21 Dec 2026 at 09:00 WIB. Just message me here if you have any questions.',
      'exact approved document WA layout EN');
    assert.strictEqual(U2.buildDocumentWaMessage(Object.assign({}, waVars, { nama: 'Edelweiss' }), false),
      'Halo Edelweiss, Invoice Croosfaith Devotion sudah siap. Totalnya Rp 1.000.000.\n\n' +
      'PDF Invoice: https://drive.google.com/file/d/x/view\n\n' +
      'Portal proyek: https://agency.sigitadi.id/?croosfaith&k=abc\n\n' +
      'Link portalnya berlaku sampai 21 Des 2026 pukul 09.00 WIB ya. Kalau ada yang mau ditanyakan, chat aja ya.',
      'builder exact user example character-level');
    const docNoTotal = U2.fillWaTemplate(cfgDefaults.document_ready.id,
      Object.assign({}, waVars, { total: '' }));
    assert(docNoTotal.startsWith('Halo Budi, Invoice Croosfaith Devotion sudah siap.\n\nPDF Invoice: https://'),
      'document WA empty total sentence removed');
    const previousDocId = 'Halo {nama}, {dokumen} {proyek} sudah siap.\n\nTotalnya {total}.\n\nPDF {dokumen}:\n{drive}\n\nPortal proyek:\n{portal}\n\n{berlaku}\n\nKalau ada yang mau ditanyakan, chat aja ya.';
    const previousDocEn = 'Hi {nama}, the {proyek} {dokumen} is ready.\n\nThe total is {total}.\n\n{dokumen} PDF:\n{drive}\n\nProject portal:\n{portal}\n\n{berlaku}\n\nJust message me here if you have any questions.';
    assert.strictEqual(U2.resolveWaTemplates({ document_ready: { id: previousDocId, en: previousDocEn } }).document_ready.id,
      cfgDefaults.document_ready.id, 'r158 document default migrates frontend');
    assert.strictEqual(ctx.resolveWaTemplates_(JSON.stringify({ document_ready: { id: previousDocId, en: previousDocEn } })).document_ready.en,
      cfgDefaults.document_ready.en, 'r158 document default migrates backend');
    // r162: template tersimpan yang label PDF/Portal-nya terbuang
    // editor lama tetap termigrasi, dan label dipulihkan saat kirim.
    const mangledDocId = 'Halo {nama}, {dokumen} {proyek} sudah siap.\n\nTotalnya {total}.\n\n{drive}\n\n{portal}\n\n{berlaku}\n\nKalau ada yang mau ditanyakan, chat aja ya.';
    assert.strictEqual(U2.resolveWaTemplates({ document_ready: { id: mangledDocId } }).document_ready.id,
      cfgDefaults.document_ready.id, 'editor-mangled document template migrates frontend');
    assert.strictEqual(ctx.resolveWaTemplates_(JSON.stringify({ document_ready: { id: mangledDocId } })).document_ready.id,
      cfgDefaults.document_ready.id, 'editor-mangled document template migrates backend');
    assert.strictEqual(U2.appendDocumentWaLines(U2.fillWaTemplate(mangledDocId, waVars), mangledDocId,
      'PDF Invoice: ' + waVars.drive, waVars.berlaku, 'Portal proyek: ' + waVars.portal), docMsg,
      'bare PDF/portal links regain labels in exact layout');
    assert.strictEqual(U2.appendDocumentWaLines(
      'Halo Budi, Invoice Croosfaith Devotion sudah siap. Totalnya Rp 1.000.000.\n\n' +
      'Portal proyek: https://agency.sigitadi.id/?croosfaith&k=abc\n\nKalau ada yang mau ditanyakan, chat aja ya.',
      'Halo {nama}', 'PDF Invoice: https://drive.google.com/file/d/x/view', waVars.berlaku), docMsg,
      'document WA fallback reorders to exact layout');
    // Saved exact legacy defaults migrate; custom text is preserved.
    const legacyDoc = '*Dokumen {dokumen} Siap*\nHalo {nama}, dokumen {proyek} sudah siap.\n\nRingkasan:\n• Nomor: {nomor}\n• Total: {total}\n• Batas: {batas}\n\nYang dibutuhkan:\n{aksi}\n\nUnduh PDF:\n{drive}\n\nBuka portal:\n{portal}\n\n{berlaku}';
    assert.strictEqual(U2.resolveWaTemplates({ document_ready: { id: legacyDoc } }).document_ready.id,
      cfgDefaults.document_ready.id, 'frontend legacy default migrates');
    assert.strictEqual(ctx.resolveWaTemplates_(JSON.stringify({ document_ready: { id: legacyDoc } })).document_ready.id,
      cfgDefaults.document_ready.id, 'backend legacy default migrates');
    assert.strictEqual(U2.resolveWaTemplates({ document_ready: { id: 'Halo {nama}, ini teks kustom saya.' } }).document_ready.id,
      'Halo {nama}, ini teks kustom saya.', 'custom WA text preserved');
    const emptyLink = U2.fillWaTemplate(cfgDefaults.lead_response.id,
      Object.assign({}, waVars, { portal: '', batas: '' }));
    assert(!emptyLink.includes('Portal proyek'),
      'empty link heading removed');
    assert(devSrc.includes('U.formatWaMessage([') && portalSrc.includes('U.formatWaMessage(['),
      'access/invite/client-contact WA messages formatted');
    assert(devSrc.includes('rows="10" maxlength="1200" data-wa-tpl-key'), 'WA template editor tall enough');
    assert(!devSrc.includes('U.formatWaMessage(tpl.id)') && devSrc.includes(': tpl.id;') && devSrc.includes(': tpl.en;'), 'WA template editor shows raw text (no destructive reformat)');
    // Placements: lead detail, project/proposal rows, invoice row,
    // submissions, milestone stage, settings editor, client pages.
    assert(devSrc.includes("waBtnFor('lead_response'"), 'lead detail WA button');
    assert(idxSrc.includes('id="adm-wa-project-actions"') && idxSrc.includes('id="adm-wa-proposal-actions"'), 'project/proposal WA rows');
    assert(devSrc.includes('invoiceWaTplKey(inv)'), 'invoice WA follows status (DP/verified/completion)');
    assert(!devSrc.includes('data-inv-wa'), 'hardcoded invoice WA handler removed');
    assert(devSrc.includes("sub.page_key === 'proposal' ? 'proposal_ready' : 'data_needed'"), 'submission WA button');
    assert(devSrc.includes("waBtnFor('progress_milestone'") && devSrc.includes("waBtnFor('event_reminder'"), 'milestone progress/event WA');
    assert(idxSrc.includes('id="adm-wa-templates"') && devSrc.includes('collectWaTemplateSettings()'), 'editable templates in settings');
    assert(devSrc.includes('WA_TEMPLATES: collectWaTemplateSettings()'), 'templates saved with settings');
    assert(portalSrc.includes('renderClientWaButtons') && portalSrc.includes('proposal_agreed_for_contact'), 'client WA buttons respect PDP unlock');
    ['client_proposal_question', 'client_payment_proof', 'client_data_submitted',
     'client_progress_question', 'client_completion_confirmation', 'client_magic_link_request']
      .forEach(k => assert(portalSrc.includes(k), 'client WA placement: ' + k));
    assert(cssSrc.includes('.wa-template-row .wa-tpl-btn') && cssSrc.includes('min-height: 44px'), 'WA buttons 44px wrap-safe');
    assert(idxSrc.includes('{nama} {proyek} {nomor} {status} {aksi} {batas} {portal}') && idxSrc.includes('{berlaku}'), 'placeholders documented in settings incl berlaku');
    passed += 1;
  }

  // r123: approved data -> design stage named as Sigit's turn; next client
  // page auto-opens when its milestone becomes IN_PROGRESS.
  {
    const portalSrc2 = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
    assert(portalSrc2.includes('currentMilestoneInfo'), 'current milestone helper present');
    assert(portalSrc2.includes('Sedang dikerjakan') && !portalSrc2.includes('Tahap akhir'), 'pager human status, no final-step vocab');
    assert(portalSrc2.includes('Menyusul') && portalSrc2.includes('Selesai'), 'hidden next page human coming-up/done');
    // r183: pager centre status follows the VIEWED stage/project,
    // not pager position — viewing a previous completed stage (or a
    // fully completed project) reads Done/archive, never In progress.
    assert(portalSrc2.includes('viewedDone') && portalSrc2.includes('Selesai \\u2713 \\u00b7 arsip'), 'pager viewed-stage done archive status');
    assert(portalSrc2.includes('portalAllDone(Api.HubState.portalData)'), 'pager all-done status');
    assert(portalSrc2.includes('allDoneBar'), 'next-action bar all-done not being-worked-on');
    const devSrc183 = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    assert(devSrc183.includes('Kelengkapan isian ') && !devSrc183.includes("'Minim'"), 'lead completeness human label no minim jargon');
    assert(devSrc183.includes("score >= 80 ? 'lengkap' : (score >= 50 ? 'cukup' : 'kurang')"), 'completeness thresholds match labels');
    assert(gsCode.includes('activateInProgressMilestonePages_'), 'backend auto-activates in-progress milestone page');
    const convN = callPost({
      action: 'adminSaveProject', adminToken,
      project: {
        project_id: 'PRJ-NEXT-STEP', client_name: 'Next Step Co', access_pin: '334455',
        commercial: { sow_number: 'SOW/NS/1', package_price: 'Rp 2.000.000', price_agreed: true },
        active_pages: { kickoff: true, proposal: true, invoice: true, data: true, revisi: false, uat: false, golive: false, bast: false },
        milestones: { urls: {}, phases: [
          { phase: 'Tahap 1', title: 'Progres & Panduan', page_key: 'kickoff', status: 'DONE', enabled: true },
          { phase: 'Tahap 2', title: 'Proposal & Kesepakatan', page_key: 'proposal', status: 'DONE', enabled: true },
          { phase: 'Tahap 3', title: 'Pengumpulan Data & Materi', page_key: 'data', status: 'IN_PROGRESS', enabled: true },
          { phase: 'Tahap 4', title: 'Desain UI & Pengembangan', page_key: '', status: 'PENDING', enabled: true },
          { phase: 'Tahap 5', title: 'Revisi & Penyesuaian', page_key: 'revisi', status: 'PENDING', enabled: true }
        ] }
      }
    });
    assert.strictEqual(convN.ok, true, 'next-step project saved');
    const cliN = callPost({ action: 'verifyClientPin', accessToken: convN.access_token, clientPin: '334455' });
    const subN = callPost({ action: 'saveSubmission', clientToken: cliN.clientToken, pageKey: 'data', mode: 'SUBMIT', clientName: 'Next Step Co', payload: { fields: { BRAND_NAME: 'Next Step' } } });
    assert.strictEqual(subN.ok, true, 'data submitted');
    const revN = callPost({ action: 'adminSetPageReview', adminToken, projectId: 'PRJ-NEXT-STEP', pageKey: 'data', submissionId: subN.submission_id, reviewStatus: 'APPROVED' });
    assert.strictEqual(revN.ok, true, 'data approved');
    const ovN = callPost({ action: 'adminGetOverview', adminToken });
    const prjN = ovN.projects.find(p => p.project_id === 'PRJ-NEXT-STEP');
    const phN = prjN.milestones.phases;
    assert.strictEqual(phN[2].status, 'DONE', 'data milestone done after approval');
    assert.strictEqual(phN[3].status, 'IN_PROGRESS', 'design milestone advanced');
    assert.strictEqual(prjN.active_pages.revisi, false, 'revisi stays closed during design');
    const saveN = callPost({
      action: 'adminSaveMilestones', adminToken, projectId: 'PRJ-NEXT-STEP',
      milestones: { urls: {}, phases: phN.map((ph, i) => Object.assign({}, ph, { status: i === 3 ? 'DONE' : (i === 4 ? 'IN_PROGRESS' : ph.status) })) },
      active_pages: { kickoff: true, proposal: true, invoice: true, data: true, revisi: false, uat: false, golive: false, bast: false }
    });
    assert.strictEqual(saveN.ok, true, 'milestones saved');
    assert.strictEqual(saveN.active_pages.revisi, true, 'revisi page auto-opens when its milestone starts');
    passed += 1;
  }


  // r124: shared deliverables list (developer + client) on the change
  // request page, all families, auto-sync notifications, own-delete only.
  {
    const portalSrc3 = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
    const devSrc3 = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    const idxSrc3 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const utilsSrc3 = fs.readFileSync(path.join(ROOT, 'assets/js/ui-utils.js'), 'utf8');
    assert(idxSrc3.includes('id="btn-add-shared-deliv"') && idxSrc3.includes('id="btn-adm-add-shared-deliv"'), 'add buttons both sides');
    assert(portalSrc3.includes('Belum tertulis di form') && devSrc3.includes('Belum tertulis di form'), 'unwritten label both sides, not tambahan');
    assert(portalSrc3.includes('Ditambah tim kami') && portalSrc3.includes('Ditambah klien') && !portalSrc3.includes('Ditambah Sigit'), 'added-by labels client side');
    assert(devSrc3.includes('Ditambah klien') && devSrc3.includes('Ditambah Sigit'), 'added-by labels dev side');
    assert(utilsSrc3.includes('familyDeliverableLabel') && utilsSrc3.includes('Hasil Acara & Materi') && utilsSrc3.includes('Hasil Audit & Keamanan') && utilsSrc3.includes('Hasil Konten'), 'family labels adapt');
    assert(portalSrc3.includes('CLIENT_SYNC_INTERVAL_MS = 15000'), 'client auto-refresh polling 15s');
    assert(portalSrc3.includes('snapshotFocusAndScroll') && portalSrc3.includes('restoreFocusAndScroll'), 'auto-refresh preserves focus/scroll/inputs');
    assert(portalSrc3.includes('notifySharedDeliverableDiff'), 'client notified of Sigit additions');
    assert(devSrc3.includes('Klien menambahkan hasil pekerjaan yang belum tertulis di form'), 'developer notified of client additions');
    assert(portalSrc3.includes("actionLabel: isEn() ? 'Undo' : 'Urungkan'") && devSrc3.includes("actionLabel: isEn() ? 'Undo' : 'Urungkan'"), 'delete undo both sides');
    assert(gsCode.includes('handleAddSharedDeliverable_') && gsCode.includes('handleDeleteSharedDeliverable_'), 'backend handlers');
    assert(gsCode.includes('Hanya pihak yang menambahkan item ini yang dapat menghapusnya'), 'own-delete enforced backend');

    const convS = callPost({
      action: 'adminSaveProject', adminToken,
      project: {
        project_id: 'PRJ-SHARED-DELIV', client_name: 'Shared Co', client_email: 'shared@example.com',
        blueprint_id: 'NARASUMBER_AI_CYBER', access_pin: '445566',
        active_pages: { kickoff: true, proposal: true, invoice: true, data: true, revisi: true, uat: false, golive: false, bast: false }
      }
    });
    assert.strictEqual(convS.ok, true, 'shared project saved');
    const cliS = callPost({ action: 'verifyClientPin', accessToken: convS.access_token, clientPin: '445566' });
    assert.strictEqual(cliS.ok, true, 'client pin ok');

    const addDev = callPost({ action: 'addSharedDeliverable', adminToken, projectId: 'PRJ-SHARED-DELIV', name: 'Materi presentasi final peserta' });
    assert.strictEqual(addDev.ok, true, 'developer adds shared item');
    assert.strictEqual(addDev.item.added_by, 'developer');
    assert.strictEqual(addDev.item.added_by_name, 'Sigit');

    const addCli = callPost({ action: 'addSharedDeliverable', clientToken: cliS.clientToken, name: 'Sertifikat peserta digital' });
    assert.strictEqual(addCli.ok, true, 'client adds shared item');
    assert.strictEqual(addCli.item.added_by, 'client');
    assert.strictEqual(addCli.shared_deliverables.length, 2, 'both sides in one list');

    const dup = callPost({ action: 'addSharedDeliverable', clientToken: cliS.clientToken, name: 'materi presentasi final peserta' });
    assert.strictEqual(dup.ok, false, 'duplicate rejected');

    const portalS = callPost({ action: 'getPortalState', clientToken: cliS.clientToken });
    assert.strictEqual(portalS.project_config.shared_deliverables.length, 2, 'client sees developer item');
    assert.strictEqual(portalS.project_config.family, 'acara', 'family carried for labels');
    const ovS = callPost({ action: 'adminGetOverview', adminToken });
    const prjS = ovS.projects.find(x => x.project_id === 'PRJ-SHARED-DELIV');
    assert.strictEqual(prjS.project_config.shared_deliverables.length, 2, 'developer sees client item');

    const delOther = callPost({ action: 'deleteSharedDeliverable', clientToken: cliS.clientToken, itemId: addDev.item.id });
    assert.strictEqual(delOther.ok, false, 'client cannot delete developer item');
    const delOtherDev = callPost({ action: 'deleteSharedDeliverable', adminToken, projectId: 'PRJ-SHARED-DELIV', itemId: addCli.item.id });
    assert.strictEqual(delOtherDev.ok, false, 'developer cannot delete client item');

    const delOwn = callPost({ action: 'deleteSharedDeliverable', clientToken: cliS.clientToken, itemId: addCli.item.id });
    assert.strictEqual(delOwn.ok, true, 'client deletes own item');
    assert.strictEqual(delOwn.shared_deliverables.length, 1);
    const undo = callPost({ action: 'addSharedDeliverable', clientToken: cliS.clientToken, name: addCli.item.name, restoreId: addCli.item.id });
    assert.strictEqual(undo.ok, true, 'undo restores deleted item');
    assert.strictEqual(undo.item.id, addCli.item.id, 'undo keeps same id');

    // Ordinary project save must not wipe/resurrect the shared list.
    const saveAgain = callPost({
      action: 'adminSaveProject', adminToken,
      project: { project_id: 'PRJ-SHARED-DELIV', client_name: 'Shared Co', project_config: Object.assign({}, prjS.project_config, { shared_deliverables: [] }) }
    });
    assert.strictEqual(saveAgain.ok, true, 'project re-save ok');
    const ovS2 = callPost({ action: 'adminGetOverview', adminToken });
    const prjS2 = ovS2.projects.find(x => x.project_id === 'PRJ-SHARED-DELIV');
    assert.strictEqual(prjS2.project_config.shared_deliverables.length, 2, 'shared list preserved across project save');

    const noAuth = callPost({ action: 'addSharedDeliverable', name: 'Tanpa token sama sekali' });
    assert.strictEqual(noAuth.ok, false, 'unauthenticated add rejected');

    // Mock parity on the mock Edelweiss project.
    const mAddDev = await MockApi.apiCall('addSharedDeliverable', { adminToken: aTok, projectId: 'PRJ-M-EDEL', name: 'Halaman katalog produk' }, 'POST');
    assert.strictEqual(mAddDev.ok, true, 'mock developer adds');
    let mCliTok = vRes.clientToken;
    const mProbe = await MockApi.apiCall('getPortalState', { clientToken: mCliTok }, 'POST');
    if (!mProbe.ok) {
      const mRePin = await MockApi.apiCall('verifyClientPin', { accessToken: 'edelweiss', clientPin: '654321' }, 'POST');
      assert.strictEqual(mRePin.ok, true, 'mock client re-login');
      mCliTok = mRePin.clientToken;
    }
    const mAddCli = await MockApi.apiCall('addSharedDeliverable', { clientToken: mCliTok, name: 'Halaman testimoni pelanggan' }, 'POST');
    assert.strictEqual(mAddCli.ok, true, 'mock client adds');
    assert.strictEqual(mAddCli.shared_deliverables.length, 2, 'mock one shared list');
    const mDelOther = await MockApi.apiCall('deleteSharedDeliverable', { clientToken: mCliTok, itemId: mAddDev.item.id }, 'POST');
    assert.strictEqual(mDelOther.ok, false, 'mock own-delete enforced');
    const mPortal = await MockApi.apiCall('getPortalState', { clientToken: mCliTok }, 'POST');
    assert.strictEqual(mPortal.project_config.shared_deliverables.length, 2, 'mock client sees both');
    const mOvS = await MockApi.apiCall('adminGetOverview', { adminToken: aTok }, 'POST');
    const mPrjS = mOvS.projects.find(x => x.project_id === 'PRJ-M-EDEL');
    assert.strictEqual(mPrjS.project_config.shared_deliverables.length, 2, 'mock developer sees both');
    passed += 1;
  }


  // r127: WhatsApp magic link (2-day default, editable setting) backend,
  // mock parity, template expiry line, stage->page/client-turn mapping.
  {
    const sha256 = (x) => crypto.createHash('sha256').update(String(x), 'utf8').digest('hex');
    const gen1 = callPost({ action: 'adminGenerateMagicLink', adminToken, projectId: convRes.project_id, page: 'revisi' });
    assert.strictEqual(gen1.ok, true, JSON.stringify(gen1));
    assert(/^[a-f0-9]{64}$/.test(gen1.magic_token), 'magic token is 64 hex');
    assert.strictEqual(gen1.magic_link_validity_days, 2, 'default validity 2 days');
    assert(Math.abs((gen1.magic_link_expires_at_ms - gen1.magic_link_created_at_ms) - 2 * 24 * 3600 * 1000) < 5000, 'expiry = created + 48h');
    assert.strictEqual(gen1.magic_link.magic_link_active, true);
    assert.strictEqual(gen1.magic_link.magic_link_page, 'revisi');
    // Stored only as hash; overview exposes status, never token/hash.
    const hdr = sheets.Projects._data[0];
    const magicCol = hdr.indexOf('magic_link_json');
    assert(magicCol >= 0, 'magic_link_json column appended');
    const projRow = sheets.Projects._data.find(r => r[0] === convRes.project_id);
    const storedRec = JSON.parse(projRow[magicCol]);
    assert.strictEqual(storedRec.links[storedRec.links.length - 1].hash, sha256(gen1.magic_token), 'only token hash stored');
    assert(!projRow[magicCol].includes(gen1.magic_token), 'plaintext token not in sheet');
    const ovMagic = callPost({ action: 'adminGetOverview', adminToken });
    const ovProj = ovMagic.projects.find(x => x.project_id === convRes.project_id);
    assert.strictEqual(ovProj.magic_link.magic_link_active, true, 'overview magic status');
    assert(!JSON.stringify(ovProj).includes(gen1.magic_token), 'overview hides magic token');
    assert(!JSON.stringify(ovProj).includes(storedRec.links[0].hash), 'overview hides magic hash');
    assert.strictEqual(ovProj.magic_link_json, undefined, 'overview hides raw magic column');

    // Wrong token rejected without studio number; PIN unaffected.
    const wrong = callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: 'a'.repeat(64) });
    assert.strictEqual(wrong.ok, false);
    assert.strictEqual(wrong.magicInvalid, true);
    assert.strictEqual(wrong.agency_whatsapp, undefined, 'wrong token gets no studio WA');
    assert.strictEqual(wrong.authExpired, undefined, 'magic failure is not authExpired');
    const pinStill = callPost({ action: 'verifyClientPin', accessToken: convRes.access_token, clientPin });
    assert.strictEqual(pinStill.ok, true, 'PIN still works after magic generate/wrong token');

    // Verify succeeds, reusable, lands on stored page, proper session.
    const ver1 = callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: gen1.magic_token, includePortal: true });
    assert.strictEqual(ver1.ok, true, JSON.stringify(ver1));
    assert.strictEqual(ver1.magic_link_page, 'revisi');
    assert(ver1.portal && ver1.portal.ok, 'magic verify returns portal payload');
    const ver1b = callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: gen1.magic_token });
    assert.strictEqual(ver1b.ok, true, 'magic link reusable inside window');
    assert.strictEqual(callPost({ action: 'getPortalState', clientToken: ver1.clientToken }).ok, true, 'magic session opens portal');

    // New link does NOT kill the earlier sent link or its session.
    const gen2 = callPost({ action: 'adminGenerateMagicLink', adminToken, projectId: convRes.project_id, page: 'data' });
    assert.strictEqual(gen2.ok, true);
    assert.notStrictEqual(gen2.magic_token, gen1.magic_token);
    assert.strictEqual(gen2.magic_link.magic_link_active_count, 2, 'two links active together');
    const oldTok = callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: gen1.magic_token });
    assert.strictEqual(oldTok.ok, true, 'earlier link still works after new link created');
    assert.strictEqual(oldTok.magic_link_page, 'revisi', 'earlier link keeps its page');
    assert.strictEqual(callPost({ action: 'getPortalState', clientToken: ver1.clientToken }).ok, true, 'earlier link session survives');
    const ver2 = callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: gen2.magic_token });
    assert.strictEqual(ver2.ok, true, 'new link works');

    // Revoke kills link + session; expired-style response carries studio
    // WA + request template; undo restore revives link (not old session).
    const rev = callPost({ action: 'adminRevokeMagicLink', adminToken, projectId: convRes.project_id });
    assert.strictEqual(rev.ok, true);
    assert.strictEqual(rev.magic_link.magic_link_revoked, true);
    assert(rev.magic_link_ver, 'revoke returns ver for undo');
    const verRevoked = callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: gen2.magic_token });
    assert.strictEqual(verRevoked.ok, false);
    assert.strictEqual(verRevoked.magicExpired, true, 'revoked matched token = expired page data');
    assert(verRevoked.agency_whatsapp, 'expired page can request new link via studio WA');
    assert(verRevoked.wa_templates && verRevoked.wa_templates.client_magic_link_request, 'request-link template supplied');
    assert.strictEqual(callPost({ action: 'getPortalState', clientToken: ver2.clientToken }).ok, false, 'revoke cuts magic session');
    assert.strictEqual(callPost({ action: 'verifyClientPin', accessToken: convRes.access_token, clientPin }).ok, true, 'PIN survives revoke');
    const restoreBad = callPost({ action: 'adminRestoreMagicLink', adminToken, projectId: convRes.project_id, magicLinkVer: 'deadbeefdead' });
    assert.strictEqual(restoreBad.ok, false, 'restore with wrong ver rejected');
    const restore = callPost({ action: 'adminRestoreMagicLink', adminToken, projectId: convRes.project_id, magicLinkVer: rev.magic_link_ver });
    assert.strictEqual(restore.ok, true, 'undo restore works');
    assert.strictEqual(callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: gen2.magic_token }).ok, true, 'restored link works again');

    // Manual setup: custom 1-hour duration + replace mode revokes earlier
    // active links, returns undo ver; undo restores them alongside the new.
    const genManual = callPost({ action: 'adminGenerateMagicLink', adminToken, projectId: convRes.project_id,
      page: 'invoice', validityHours: 1, replaceExisting: true });
    assert.strictEqual(genManual.ok, true, JSON.stringify(genManual));
    assert.strictEqual(genManual.magic_link_validity_hours, 1, 'manual 1h duration');
    assert(Math.abs((genManual.magic_link_expires_at_ms - genManual.magic_link_created_at_ms) - 3600 * 1000) < 5000, 'manual expiry = created + 1h');
    assert.strictEqual(genManual.magic_link_mode, 'replace', 'manual replace mode');
    assert.strictEqual(genManual.magic_link.magic_link_active_count, 1, 'replace leaves one active');
    assert(genManual.replaced_magic_link_count >= 1 && genManual.replaced_magic_link_ver, 'replace returns undo ver');
    assert.strictEqual(callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: gen2.magic_token }).ok, false, 'replace revokes earlier link');
    assert.strictEqual(callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: genManual.magic_token }).magic_link_page, 'invoice', 'manual link page');
    const undoReplace = callPost({ action: 'adminRestoreMagicLink', adminToken, projectId: convRes.project_id, magicLinkVer: genManual.replaced_magic_link_ver });
    assert.strictEqual(undoReplace.ok, true, 'undo replace restores earlier links');
    assert.strictEqual(callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: gen2.magic_token }).ok, true, 'earlier link back after undo replace');
    // Duration clamped server-side: 9999h -> 720h (30 days max), add mode
    // keeps existing links active.
    const genClamp = callPost({ action: 'adminGenerateMagicLink', adminToken, projectId: convRes.project_id,
      page: 'kickoff', validityHours: 9999 });
    assert.strictEqual(genClamp.magic_link_validity_hours, 720, 'manual duration clamped to 30 days');
    assert.strictEqual(genClamp.magic_link_mode, 'add', 'add mode default');
    assert(genClamp.magic_link.magic_link_active_count >= 2, 'add mode keeps earlier links');

    // Expired matched token: same expired-page contract; restore refused.
    const recNow = JSON.parse(projRow[magicCol]);
    recNow.links.forEach(l => { l.expires_at_ms = Date.now() - 1000; });
    projRow[magicCol] = JSON.stringify(recNow);
    const verExpired = callPost({ action: 'verifyMagicLink', accessToken: convRes.access_token, magicToken: gen2.magic_token });
    assert.strictEqual(verExpired.ok, false);
    assert.strictEqual(verExpired.magicExpired, true, 'expired matched token flagged');
    assert(verExpired.wa_templates.client_magic_link_request, 'expired carries request template');
    const ovExpired = callPost({ action: 'adminGetOverview', adminToken });
    assert.strictEqual(ovExpired.projects.find(x => x.project_id === convRes.project_id).magic_link.magic_link_active, false, 'overview shows inactive after expiry');
    // Admin auth required for generate/revoke.
    assert.strictEqual(callPost({ action: 'adminGenerateMagicLink', projectId: convRes.project_id }).ok, false, 'generate needs admin');
    assert.strictEqual(callPost({ action: 'adminRevokeMagicLink', projectId: convRes.project_id }).ok, false, 'revoke needs admin');
    passed += 1;
  }
  {
    // Mock parity lifecycle.
    const mGen = await MockApi.apiCall('adminGenerateMagicLink', { adminToken: aTok, projectId: 'PRJ-M-EDEL', page: 'uat' }, 'POST');
    assert.strictEqual(mGen.ok, true, JSON.stringify(mGen));
    assert(/^[a-f0-9]{64}$/.test(mGen.magic_token), 'mock token 64 hex');
    assert.strictEqual(mGen.magic_link_validity_days, 2, 'mock default 2 days');
    const mOv = await MockApi.apiCall('adminGetOverview', { adminToken: aTok }, 'POST');
    const mProj = mOv.projects.find(x => x.project_id === 'PRJ-M-EDEL');
    assert.strictEqual(mProj.magic_link.magic_link_active, true, 'mock overview status');
    assert.strictEqual(mProj.magic_link_record, undefined, 'mock overview hides record/hash');
    assert(!JSON.stringify(mProj).includes(mGen.magic_token), 'mock overview hides token');
    assert.strictEqual(mOv.settings.MAGIC_LINK_VALIDITY_DAYS, 2, 'mock overview setting');
    const mWrong = await MockApi.apiCall('verifyMagicLink', { accessToken: 'edelweiss', magicToken: 'b'.repeat(64) }, 'POST');
    assert.strictEqual(mWrong.magicInvalid, true, 'mock wrong token rejected');
    assert.strictEqual(mWrong.agency_whatsapp, undefined, 'mock wrong token no studio WA');
    const mVer = await MockApi.apiCall('verifyMagicLink', { accessToken: 'edelweiss', magicToken: mGen.magic_token, includePortal: true }, 'POST');
    assert.strictEqual(mVer.ok, true, 'mock verify ok');
    assert.strictEqual(mVer.magic_link_page, 'uat');
    assert(mVer.portal && mVer.portal.ok, 'mock portal payload');
    assert.strictEqual((await MockApi.apiCall('getPortalState', { clientToken: mVer.clientToken }, 'POST')).ok, true, 'mock magic session');
    const mGen2 = await MockApi.apiCall('adminGenerateMagicLink', { adminToken: aTok, projectId: 'PRJ-M-EDEL', page: 'invoice' }, 'POST');
    assert.strictEqual(mGen2.magic_link.magic_link_active_count, 2, 'mock two links active');
    assert.strictEqual((await MockApi.apiCall('verifyMagicLink', { accessToken: 'edelweiss', magicToken: mGen.magic_token }, 'POST')).ok, true, 'mock earlier link still works');
    const mRev = await MockApi.apiCall('adminRevokeMagicLink', { adminToken: aTok, projectId: 'PRJ-M-EDEL' }, 'POST');
    assert.strictEqual(mRev.ok, true);
    const mVer2 = await MockApi.apiCall('verifyMagicLink', { accessToken: 'edelweiss', magicToken: mGen.magic_token }, 'POST');
    assert.strictEqual(mVer2.magicExpired, true, 'mock revoked = expired contract');
    assert(mVer2.wa_templates.client_magic_link_request, 'mock expired template');
    assert.strictEqual((await MockApi.apiCall('getPortalState', { clientToken: mVer.clientToken }, 'POST')).ok, false, 'mock revoke cuts session');
    const mRestore = await MockApi.apiCall('adminRestoreMagicLink', { adminToken: aTok, projectId: 'PRJ-M-EDEL', magicLinkVer: mRev.magic_link_ver }, 'POST');
    assert.strictEqual(mRestore.ok, true, 'mock undo restore');
    assert.strictEqual((await MockApi.apiCall('verifyMagicLink', { accessToken: 'edelweiss', magicToken: mGen.magic_token }, 'POST')).ok, true, 'mock restored link works');
    const mManual = await MockApi.apiCall('adminGenerateMagicLink', { adminToken: aTok, projectId: 'PRJ-M-EDEL',
      page: 'data', validityHours: 6, replaceExisting: true }, 'POST');
    assert.strictEqual(mManual.ok, true, JSON.stringify(mManual));
    assert.strictEqual(mManual.magic_link_validity_hours, 6, 'mock manual 6h duration');
    assert.strictEqual(mManual.magic_link.magic_link_active_count, 1, 'mock replace leaves one active');
    assert.strictEqual((await MockApi.apiCall('verifyMagicLink', { accessToken: 'edelweiss', magicToken: mGen.magic_token }, 'POST')).ok, false, 'mock replace revokes earlier');
    const mUndoReplace = await MockApi.apiCall('adminRestoreMagicLink', { adminToken: aTok, projectId: 'PRJ-M-EDEL', magicLinkVer: mManual.replaced_magic_link_ver }, 'POST');
    assert.strictEqual(mUndoReplace.ok, true, 'mock undo replace');
    assert.strictEqual((await MockApi.apiCall('verifyMagicLink', { accessToken: 'edelweiss', magicToken: mGen.magic_token }, 'POST')).ok, true, 'mock earlier back after undo');
    const mClamp = await MockApi.apiCall('adminGenerateMagicLink', { adminToken: aTok, projectId: 'PRJ-M-EDEL', validityHours: 0 }, 'POST');
    assert.strictEqual(mClamp.magic_link_validity_hours, 1, 'mock duration clamped min 1h');
    assert.strictEqual((await MockApi.apiCall('verifyClientPin', { accessToken: 'edelweiss', clientPin: '654321' }, 'POST')).ok, true, 'mock PIN still works');
    passed += 1;
  }

  {
    // Dokumen PDF Drive backend: folder mapping, versioning, sharing,
    // metadata, revoke; file lama tidak ditimpa.
    const docHtml = '<!doctype html><html><head><title>Invoice</title></head><body><article class="print-doc">Invoice demo</article><script>alert(1)</script></body></html>';
    const genDoc = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'invoice', title: 'Tagihan / Invoice', docNo: 'INV-TEST-001',
      filename: 'Invoice-INV-TEST-001-Demo', invoiceNo: 'INV-TEST-001',
      sharing: 'link_view', html: docHtml,
      verifyToken: 'TestVerifyToken123456789', statusLabel: 'LUNAS', statusLabelEn: 'PAID' });
    assert.strictEqual(genDoc.ok, true, JSON.stringify(genDoc));
    assert(genDoc.document.verify_hash && genDoc.document.verify_hash !== 'TestVerifyToken123456789', 'only hash stored');
    const verifyOk = callPost({ action: 'verifyDocument', code: 'TestVerifyToken123456789' });
    assert.strictEqual(verifyOk.found, true, 'verify valid token');
    assert.strictEqual(verifyOk.document.status_label, 'LUNAS', 'verify status');
    assert(!JSON.stringify(verifyOk).match(/client_name|grand_total|account_no|access_token|pin/i), 'verify exposes no sensitive fields');
    assert.strictEqual(callPost({ action: 'verifyDocument', code: 'WrongToken1234567890' }).found, false, 'verify invalid token');
    assert.strictEqual(callPost({ action: 'verifyDocument', code: 'INV-TEST-001' }).found, false, 'doc number alone cannot verify');
    assert.strictEqual(genDoc.document.version, 1);
    assert.strictEqual(genDoc.document.file_name, 'Invoice-INV-TEST-001-Demo-v1.pdf');
    assert.strictEqual(genDoc.document.folder_name, '03_Invoices_&_Payments');
    assert.strictEqual(genDoc.document.sharing, 'link_view');
    const driveFile = registry.files[genDoc.document.drive_file_id];
    assert(driveFile, 'drive file created');
    assert.strictEqual(driveFile.parent.name, '03_Invoices_&_Payments', 'invoice folder mapping');
    assert.strictEqual(driveFile.sharing.acc, 'ANYONE', 'anyone-with-link view');
    assert.strictEqual(driveFile.sharing.perm, 'VIEW');
    assert.strictEqual(driveFile.blob.mimeType, 'application/pdf', 'real PDF blob');
    const genNoReason = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'invoice', title: 'Tagihan / Invoice', docNo: 'INV-TEST-001',
      filename: 'Invoice-INV-TEST-001-Demo', invoiceNo: 'INV-TEST-001',
      sharing: 'private', html: docHtml });
    assert.strictEqual(genNoReason.ok, false, 'revision without reason rejected');
    const genDoc2 = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'invoice', title: 'Tagihan / Invoice', docNo: 'INV-TEST-001',
      filename: 'Invoice-INV-TEST-001-Demo', invoiceNo: 'INV-TEST-001',
      sharing: 'private', html: docHtml,
      revisionReason: 'Koreksi tanggal jatuh tempo', revokePrevious: true });
    assert.strictEqual(genDoc2.document.version, 2, 'regenerate versions');
    assert.strictEqual(genDoc2.document.revision_reason, 'Koreksi tanggal jatuh tempo', 'reason stored');
    assert.strictEqual(genDoc2.superseded_versions.join(','), '1', 'v1 superseded');
    assert.strictEqual(genDoc2.revoked_versions.join(','), '1', 'v1 link revoked');
    const v1Meta = genDoc2.generated_documents.find(d => d.version === 1 && d.kind === 'invoice');
    assert.strictEqual(v1Meta.superseded_by, 2, 'v1 marked superseded_by v2');
    assert.strictEqual(v1Meta.sharing, 'private', 'v1 sharing private after revoke');
    assert.strictEqual(driveFile.sharing.acc, 'PRIVATE', 'v1 drive link revoked');
    const verifyOld = callPost({ action: 'verifyDocument', code: 'TestVerifyToken123456789' });
    assert.strictEqual(verifyOld.found, true, 'old version still verifiable');
    assert.strictEqual(verifyOld.document.superseded, true, 'verify flags superseded');
    assert.strictEqual(verifyOld.document.superseded_by, 2, 'verify superseded_by');
    assert.strictEqual(genDoc2.document.file_name, 'Invoice-INV-TEST-001-Demo-v2.pdf');
    assert.notStrictEqual(genDoc2.document.drive_file_id, genDoc.document.drive_file_id, 'old file kept');
    assert.strictEqual(registry.files[genDoc.document.drive_file_id].trashed, false, 'v1 not trashed');
    const genSla = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'sla', title: 'SLA', docNo: 'SOW/TEST', filename: 'SLA-SOW-TEST-Demo',
      sharing: 'link_view', html: docHtml.replace('Invoice demo', 'SLA demo') });
    assert.strictEqual(genSla.document.folder_name, '01_Brief_&_Proposal', 'sla folder mapping');
    const genBast = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'bast', title: 'BAST', docNo: 'BAST/TEST', filename: 'BAST-BAST-TEST-Demo',
      sharing: 'link_view', html: docHtml.replace('Invoice demo', 'BAST demo') });
    assert.strictEqual(genBast.document.folder_name, '05_Deliverables_BAST', 'bast folder mapping');
    const ovDoc = callPost({ action: 'adminGetOverview', adminToken });
    const projDoc = ovDoc.projects.find(x => x.project_id === convRes.project_id);
    assert.strictEqual(projDoc.project_config.generated_documents.length, 4, 'metadata in overview');
    const revokeDoc = callPost({ action: 'adminSetDocumentSharing', adminToken, projectId: convRes.project_id,
      documentId: genDoc2.document.id, sharing: 'private' });
    assert.strictEqual(revokeDoc.ok, true, JSON.stringify(revokeDoc));
    assert.strictEqual(revokeDoc.document.sharing, 'private', 'revoke sharing');
    assert.strictEqual(callPost({ action: 'adminGenerateDocumentPdf', projectId: convRes.project_id,
      kind: 'invoice', html: docHtml }).ok, false, 'generate doc needs admin');
    assert.strictEqual(callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'bogus', html: docHtml }).ok, false, 'unknown kind rejected');
    const hashA = 'a'.repeat(64); const hashB = 'b'.repeat(64); const hashC = 'c'.repeat(64);
    const autoUnsent = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'sla', title: 'SLA', docNo: 'SOW/TEST', filename: 'SLA-SOW-TEST-Demo',
      sharing: 'link_view', html: docHtml, autoUpdate: true, sourceHash: hashA,
      revisionReason: 'Auto-update setelah data sumber berubah (adminSaveProject)', revokePrevious: true });
    assert.strictEqual(autoUnsent.ok, true, JSON.stringify(autoUnsent));
    assert.strictEqual(autoUnsent.auto_policy, 'unsent_auto', 'unsent auto policy');
    assert.strictEqual(autoUnsent.document.pending_resend, false, 'unsent no pending resend');
    assert.strictEqual(autoUnsent.document.source_hash, hashA, 'source hash stored');
    const autoSame = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'sla', title: 'SLA', docNo: 'SOW/TEST', filename: 'SLA-SOW-TEST-Demo',
      sharing: 'link_view', html: docHtml, autoUpdate: true, sourceHash: hashA,
      revisionReason: 'Auto-update setelah data sumber berubah (adminSaveProject)' });
    assert.strictEqual(autoSame.auto_skipped, true, 'unchanged hash skipped');
    assert.strictEqual(autoSame.document.version, autoUnsent.document.version, 'unchanged no new version');
    const markSent = callPost({ action: 'adminMarkDocumentSendPrepared', adminToken,
      projectId: convRes.project_id, documentId: autoUnsent.document.id });
    assert.strictEqual(markSent.ok, true, JSON.stringify(markSent));
    assert(markSent.document.send_prepared_at, 'send prepared recorded');
    const autoSent = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'sla', title: 'SLA', docNo: 'SOW/TEST', filename: 'SLA-SOW-TEST-Demo',
      sharing: 'link_view', html: docHtml, autoUpdate: true, sourceHash: hashB,
      revisionReason: 'Auto-update setelah data sumber berubah (adminSaveSettings)', revokePrevious: false });
    assert.strictEqual(autoSent.auto_policy, 'sent_pending_resend', 'sent auto policy');
    assert.strictEqual(autoSent.document.pending_resend, true, 'sent pending resend');
    assert.strictEqual(autoSent.generated_documents.find(d => d.kind === 'sla' && d.version === autoUnsent.document.version).sharing,
      'link_view', 'sent old link stays active');
    // Gerbang fase 2: kwitansi invoice belum lunas/tidak ada diblokir keras.
    const genReceiptBlocked = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'kwitansi', title: 'Kwitansi', docNo: 'INV-TEST-001', filename: 'Kwitansi-INV-TEST-001-Demo',
      invoiceNo: 'INV-TEST-001', sharing: 'private', html: docHtml });
    assert.strictEqual(genReceiptBlocked.ok, false, 'kwitansi unpaid blocked');
    assert.strictEqual(genReceiptBlocked.error_code, 'DOC_GATE', 'kwitansi gate code');
    const ovReceipt = callPost({ action: 'adminGetOverview', adminToken });
    const invReceipt = (ovReceipt.invoices || []).find(i => i.project_id === convRes.project_id && i.status !== 'VOID');
    assert(invReceipt, 'conv invoice for receipt');
    const payReceipt = callPost({ action: 'adminSaveInvoice', adminToken, invoice: {
      invoice_no: invReceipt.invoice_no, project_id: convRes.project_id,
      title: invReceipt.title || 'Invoice', status: 'PAID',
      items: (invReceipt.items && invReceipt.items.length) ? invReceipt.items
        : [{ description: 'Layanan', qty: 1, unit_price: 1000000 }] } });
    assert.strictEqual(payReceipt.ok, true, JSON.stringify(payReceipt));
    const genReceipt = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'kwitansi', title: 'Kwitansi', docNo: 'KWT-TEST-001', filename: 'Kwitansi-TEST-Demo',
      invoiceNo: invReceipt.invoice_no, sharing: 'private', html: docHtml });
    assert.strictEqual(genReceipt.ok, true, JSON.stringify(genReceipt));
    const autoLocked = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'kwitansi', title: 'Kwitansi', docNo: 'KWT-TEST-001', filename: 'Kwitansi-TEST-Demo',
      invoiceNo: invReceipt.invoice_no, sharing: 'private', html: docHtml, autoUpdate: true, sourceHash: hashC,
      revisionReason: 'Auto-update setelah data sumber berubah (adminSaveInvoice)' });
    assert.strictEqual(autoLocked.ok, false, 'receipt auto locked');
    assert.strictEqual(autoLocked.error_code, 'DOC_LOCKED', 'locked code');
    // Perbarui file yang sama: stempel+TTD masuk, link/ID/versi/nama tetap.
    const beforeReplace = genDoc2.document;
    const replaced = callPost({ action: 'adminGenerateDocumentPdf', adminToken, projectId: convRes.project_id,
      kind: 'invoice', title: 'Tagihan / Invoice', docNo: 'INV-TEST-001',
      filename: 'Invoice-INV-TEST-001-Demo', invoiceNo: 'INV-TEST-001',
      sharing: 'link_view', html: docHtml.replace('Invoice demo', 'Invoice demo print-doc-sig-stamp'),
      revisionReason: 'Pasang stempel dan tanda tangan', replaceInPlace: true,
      replaceDocumentId: beforeReplace.id,
      verifyToken: 'ReplaceVerifyToken123456', statusLabel: 'BELUM DIBAYAR', statusLabelEn: 'UNPAID' });
    assert.strictEqual(replaced.ok, true, JSON.stringify(replaced));
    assert.strictEqual(replaced.replaced_in_place, true, 'replaced in place flag');
    assert.strictEqual(replaced.document.drive_file_id, beforeReplace.drive_file_id, 'drive file id unchanged');
    assert.strictEqual(replaced.document.drive_url, beforeReplace.drive_url, 'drive link unchanged');
    assert.strictEqual(replaced.document.version, beforeReplace.version, 'version unchanged');
    assert.strictEqual(replaced.document.file_name, beforeReplace.file_name, 'file name unchanged');
    assert.strictEqual(replaced.document.sharing, beforeReplace.sharing, 'sharing unchanged');
    assert.strictEqual(replaced.superseded_versions.length, 0, 'nothing superseded');
    assert.strictEqual(replaced.revoked_versions.length, 0, 'nothing revoked');
    assert.strictEqual(replaced.document.in_place_revisions, 1, 'in-place revision counted');
    assert(replaced.document.replaced_in_place_at, 'replaced timestamp recorded');
    assert.strictEqual(registry.files[beforeReplace.drive_file_id].blob.replaced, true, 'drive content replaced');
    assert.strictEqual(callPost({ action: 'verifyDocument', code: 'ReplaceVerifyToken123456' }).found, true, 'new verify token works');
    passed += 1;
  }
  {
    // Mock parity dokumen Drive + template document_ready.
    const mDoc = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'proposal', title: 'Proposal & SOW', docNo: 'SOW/MOCK',
      filename: 'Proposal-SOW-MOCK-Demo', sharing: 'link_view',
      html: '<article class="print-doc">Proposal</article>' }, 'POST');
    assert.strictEqual(mDoc.ok, true, JSON.stringify(mDoc));
    assert.strictEqual(mDoc.document.folder_name, '01_Brief_&_Proposal');
    assert.strictEqual(mDoc.document.file_name, 'Proposal-SOW-MOCK-Demo-v1.pdf');
    const mNoReason = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'proposal', title: 'Proposal & SOW', docNo: 'SOW/MOCK',
      filename: 'Proposal-SOW-MOCK-Demo', sharing: 'link_view',
      html: '<article class="print-doc">Proposal</article>' }, 'POST');
    assert.strictEqual(mNoReason.ok, false, 'mock revision without reason rejected');
    const mDoc2 = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'proposal', title: 'Proposal & SOW', docNo: 'SOW/MOCK',
      filename: 'Proposal-SOW-MOCK-Demo', sharing: 'link_view',
      html: '<article class="print-doc">Proposal</article>',
      revisionReason: 'Koreksi ruang lingkup', revokePrevious: true }, 'POST');
    assert.strictEqual(mDoc2.document.version, 2, 'mock versioning');
    assert.strictEqual(mDoc2.superseded_versions.join(','), '1', 'mock v1 superseded');
    assert.strictEqual(mDoc2.revoked_versions.join(','), '1', 'mock v1 link revoked');
    assert.strictEqual(mDoc2.generated_documents.find(d => d.version === 1).sharing, 'private', 'mock v1 private');
    const mVerify = await MockApi.apiCall('verifyDocument', { code: 'NopeNopeNope123456' }, 'POST');
    assert.strictEqual(mVerify.found, false, 'mock verify invalid');
    const mRevoke = await MockApi.apiCall('adminSetDocumentSharing', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', documentId: mDoc2.document.id, sharing: 'private' }, 'POST');
    assert.strictEqual(mRevoke.document.sharing, 'private', 'mock revoke');
    const mOvDoc = await MockApi.apiCall('adminGetOverview', { adminToken: aTok }, 'POST');
    assert(mOvDoc.settings.WA_TEMPLATES.document_ready.id.includes('{drive}'), 'mock document template');
    assert(mOvDoc.settings.WA_TEMPLATES.document_ready.id.includes('{dokumen}'), 'mock dokumen placeholder');
    const mSla = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'sla', title: 'SLA', docNo: 'SOW/MOCK',
      filename: 'SLA-SOW-MOCK-Demo', sharing: 'link_view',
      html: '<article class="print-doc">SLA</article>' }, 'POST');
    const mAuto = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'sla', title: 'SLA', docNo: 'SOW/MOCK',
      filename: 'SLA-SOW-MOCK-Demo', sharing: 'link_view', autoUpdate: true,
      sourceHash: 'd'.repeat(64), revisionReason: 'Auto-update setelah data sumber berubah (adminSaveProject)',
      revokePrevious: true, html: '<article class="print-doc">SLA</article>' }, 'POST');
    assert.strictEqual(mAuto.auto_policy, 'unsent_auto', 'mock unsent auto');
    const mMark = await MockApi.apiCall('adminMarkDocumentSendPrepared', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', documentId: mAuto.document.id }, 'POST');
    assert(mMark.document.send_prepared_at, 'mock send prepared');
    const mAutoSent = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'sla', title: 'SLA', docNo: 'SOW/MOCK',
      filename: 'SLA-SOW-MOCK-Demo', sharing: 'link_view', autoUpdate: true,
      sourceHash: 'e'.repeat(64), revisionReason: 'Auto-update setelah data sumber berubah (adminSaveSettings)',
      html: '<article class="print-doc">SLA</article>' }, 'POST');
    assert.strictEqual(mAutoSent.document.pending_resend, true, 'mock pending resend');
    const mReplaced = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'proposal', title: 'Proposal & SOW', docNo: 'SOW/MOCK',
      filename: 'Proposal-SOW-MOCK-Demo', sharing: 'link_view',
      html: '<article class="print-doc">Proposal print-doc-sig-stamp</article>',
      revisionReason: 'Pasang stempel dan tanda tangan', replaceInPlace: true,
      replaceDocumentId: mDoc2.document.id }, 'POST');
    assert.strictEqual(mReplaced.ok, true, JSON.stringify(mReplaced));
    assert.strictEqual(mReplaced.replaced_in_place, true, 'mock replaced flag');
    assert.strictEqual(mReplaced.document.drive_file_id, mDoc2.document.drive_file_id, 'mock drive id unchanged');
    assert.strictEqual(mReplaced.document.drive_url, mDoc2.document.drive_url, 'mock drive link unchanged');
    assert.strictEqual(mReplaced.document.version, 2, 'mock version unchanged');
    passed += 1;
  }

  {
    // Serah terima final: checklist, folder salinan versi terbaru, WA,
    // konfirmasi terima klien, idempotensi, mock parity.
    const Uh = mSb.window.AgencyHubUtils;
    const mkDoc = (kind, version, extra) => Object.assign({
      id: 'doc-' + kind + '-v' + version, kind, version, title: kind,
      file_name: kind + '-v' + version + '.pdf',
      drive_file_id: 'file-' + kind + '-v' + version,
      drive_url: 'https://drive.google.com/file/d/file-' + kind + '/view',
      sharing: 'link_view', pending_resend: false, created_at: '2026-12-19 10:00:00'
    }, extra || {});
    const safeInput = {
      project: { project_id: 'PRJ-HO', active_pages: { uat: true },
        project_config: { generated_documents: [
          mkDoc('proposal', 1), mkDoc('proposal', 2), mkDoc('invoice', 3, { invoice_no: 'INV-HO-1' }),
          mkDoc('kwitansi', 1, { invoice_no: 'INV-HO-1' }), mkDoc('sla', 1),
          mkDoc('bast', 1), mkDoc('summary', 1), mkDoc('onesheet', 1), mkDoc('uat', 1)
        ] , checklists: { uat_cases: [{ id: 'u1', label: 'UAT' }] } } },
      invoices: [{ invoice_no: 'INV-HO-1', status: 'PAID' }],
      submissions: [
        { project_id: 'PRJ-HO', page_key: 'proposal', mode: 'SUBMIT', review_status: 'APPROVED' },
        { project_id: 'PRJ-HO', page_key: 'bast', mode: 'SUBMIT', review_status: 'APPROVED' },
        { project_id: 'PRJ-HO', page_key: 'uat', mode: 'SUBMIT', review_status: 'PENDING_REVIEW' }
      ],
      proposalFinalized: true
    };
    const safeCheck = Uh.evaluateDocumentHandover(safeInput);
    assert.strictEqual(safeCheck.allSafe, true, JSON.stringify(safeCheck.items));
    assert.strictEqual(safeCheck.documents.length, 8, 'eight latest docs incl onesheet');
    assert.strictEqual(safeCheck.documents[0].version, 2, 'proposal latest only');
    const unpaidCheck = Uh.evaluateDocumentHandover(Object.assign({}, safeInput, {
      invoices: [{ invoice_no: 'INV-HO-1', status: 'PAID' }, { invoice_no: 'INV-HO-2', status: 'DRAFT' }]
    }));
    assert.strictEqual(unpaidCheck.allSafe, false, 'draft invoice blocks');
    assert.strictEqual(unpaidCheck.items.find(i => i.kind === 'invoice').status, 'unpaid');
    const pendingCheck = Uh.evaluateDocumentHandover(Object.assign({}, safeInput, {
      project: JSON.parse(JSON.stringify(safeInput.project))
    }));
    pendingCheck.items; // shape sanity
    const waHo = Uh.buildHandoverWaMessage({
      nama: 'Edelweiss', proyek: 'Croosfaith Devotion',
      folder: 'https://drive.google.com/drive/folders/ABC',
      portal: 'https://agency.sigitadi.id/?k=tok',
      berlaku: 'Link portalnya berlaku sampai 21 Des 2026 pukul 12.00 WIB ya.'
    }, false);
    assert.strictEqual(waHo,
      'Halo Edelweiss, semua dokumen final Croosfaith Devotion sudah siap dalam satu folder.\n\n' +
      'Folder dokumen final: https://drive.google.com/drive/folders/ABC\n\n' +
      'Portal proyek: https://agency.sigitadi.id/?k=tok\n\n' +
      'Link portalnya berlaku sampai 21 Des 2026 pukul 12.00 WIB ya. Mohon konfirmasi penerimaannya di portal ya. Kalau ada yang mau ditanyakan, chat aja ya.',
      'handover WA exact layout');

    // Backend: blocked before safe + auth.
    assert.strictEqual(callPost({ action: 'adminPrepareDocumentHandover', projectId: convRes.project_id }).ok, false,
      'handover needs admin');
    const blockedHo = callPost({ action: 'adminPrepareDocumentHandover', adminToken,
      projectId: convRes.project_id, sharing: 'link_view' });
    assert.strictEqual(blockedHo.ok, false, 'blocked checklist rejected');
    assert.strictEqual(blockedHo.error_code, 'HANDOVER_NOT_READY');
    assert(Array.isArray(blockedHo.blockers) && blockedHo.blockers.length >= 1, 'blockers returned');

    // Make conv project safe: all invoices PAID, final submissions, latest
    // PDFs link_view for every kind.
    const ovHo = callPost({ action: 'adminGetOverview', adminToken });
    const projHo = ovHo.projects.find(x => x.project_id === convRes.project_id);
    const invsHo = (ovHo.invoices || []).filter(i => i.project_id === convRes.project_id && i.status !== 'VOID');
    assert(invsHo.length >= 1, 'conv invoices exist');
    invsHo.forEach(inv => {
      const saved = callPost({ action: 'adminSaveInvoice', adminToken, invoice: {
        invoice_no: inv.invoice_no, project_id: convRes.project_id,
        title: inv.title || 'Invoice', status: 'PAID',
        items: (inv.items && inv.items.length) ? inv.items : [{ description: 'Layanan', qty: 1, unit_price: 1000000 }]
      } });
      assert.strictEqual(saved.ok, true, JSON.stringify(saved));
    });
    const latestPaidNo = invsHo.slice().sort((a,b)=>String(b.issue_date||b.created_at||'').localeCompare(String(a.issue_date||a.created_at||'')))[0].invoice_no;
    ['proposal', 'bast', 'uat'].forEach((pageKey, idx) => {
      const row = new Array(15).fill('');
      row[0] = 'SUB-HO-' + idx; row[1] = convRes.project_id; row[2] = pageKey;
      row[3] = 'SUBMIT'; row[9] = '2026-12-19 11:00:00'; row[12] = 'APPROVED';
      sheets.Submissions._data.push(row);
      const lrow = new Array(9).fill('');
      lrow[0] = convRes.project_id + ':' + pageKey; lrow[1] = convRes.project_id;
      lrow[2] = pageKey; lrow[3] = 'SUBMIT'; lrow[4] = '{}';
      lrow[5] = '2026-12-19 11:00:00'; lrow[6] = 'APPROVED';
      if (sheets.LatestState) sheets.LatestState._data.push(lrow);
    });
    // Ensure UAT applicable + proposal finalized flags on project config.
    const cfgHo = JSON.parse(JSON.stringify(projHo.project_config || {}));
    cfgHo.checklists = Object.assign({}, cfgHo.checklists || {}, { uat_cases: [{ id: 'uat-ho-1', label: 'UAT' }] });
    const saveCfgHo = callPost({ action: 'adminSaveProject', adminToken, project: {
      project_id: convRes.project_id, project_config: cfgHo,
      active_pages: Object.assign({}, projHo.active_pages || {}, { proposal: true, bast: true, uat: true })
    } });
    assert.strictEqual(saveCfgHo.ok, true, JSON.stringify(saveCfgHo));
    const docHtmlHo = '<!doctype html><html><body><article class="print-doc">Final</article></body></html>';
    // Paket final memuat invoice + kwitansi SEMUA termin (r173),
    // bukan hanya termin terakhir.
    const hoDocDefs = [['proposal', 'Proposal & SOW', '']];
    invsHo.forEach(inv => {
      hoDocDefs.push(['invoice', 'Invoice', inv.invoice_no]);
      hoDocDefs.push(['kwitansi', 'Kwitansi', inv.invoice_no]);
    });
    hoDocDefs.push(['sla', 'SLA', ''], ['bast', 'BAST', ''],
      ['summary', 'Ringkasan', ''], ['onesheet', 'Ringkasan Satu Halaman', ''], ['uat', 'UAT', '']);
    hoDocDefs.forEach(([kind, title, invoiceNo]) => {
      const gen = callPost({ action: 'adminGenerateDocumentPdf', adminToken,
        projectId: convRes.project_id, kind, title, docNo: 'HO/' + kind,
        filename: title.replace(/\s+/g, '-') + '-HO-Final', invoiceNo,
        sharing: 'link_view', html: docHtmlHo,
        snapshot: kind === 'onesheet'
          ? { client_name: 'Klien Uji', live_url: 'https://contoh.id', warranty_end_date: '2027-01-20', has_stamp: true, status_label: 'FINAL' }
          : { client_name: 'Klien Uji', has_stamp: true },
        standardVersion: 2,
        revisionReason: 'Versi final serah terima', revokePrevious: false });
      assert.strictEqual(gen.ok, true, kind + ' ' + JSON.stringify(gen));
    });
    // Fase 3: tanggal akhir garansi/domain/hosting wajib tercatat di
    // checklist serah terima sebelum paket final disiapkan.
    const renewalHo = callPost({ action: 'adminSetRenewalDates', adminToken,
      projectId: convRes.project_id, warrantyEndDate: '2027-01-20',
      domainEndDate: '2027-12-20', hostingEndDate: '2027-12-20' });
    assert.strictEqual(renewalHo.ok, true, JSON.stringify(renewalHo));
    const prepHo = callPost({ action: 'adminPrepareDocumentHandover', adminToken,
      projectId: convRes.project_id, sharing: 'link_view' });
    assert.strictEqual(prepHo.ok, true, JSON.stringify(prepHo));
    assert.strictEqual(prepHo.handover.documents.length, 6 + invsHo.length * 2, 'package all termin docs incl onesheet');
    assert(prepHo.handover.folder_url.includes('/drive/folders/'), 'folder url');
    const hoFolder = registry.folders[prepHo.handover.folder_id];
    assert(hoFolder, 'handover folder in Drive');
    assert.strictEqual(hoFolder.name, '06_Serah_Terima_Final');
    assert.strictEqual(hoFolder.files.length, 6 + invsHo.length * 2, 'copies only latest');
    assert.strictEqual(hoFolder.sharing.acc, 'ANYONE', 'folder link view');
    assert(hoFolder.files.every(f => f.sharing && f.sharing.acc === 'ANYONE'), 'copies link view');
    assert(hoFolder.files[0].name.startsWith('01-'), 'numbered copy names');
    const prepAgain = callPost({ action: 'adminPrepareDocumentHandover', adminToken,
      projectId: convRes.project_id, sharing: 'link_view' });
    assert.strictEqual(prepAgain.already_prepared, true, 'idempotent prepare');
    assert.strictEqual(hoFolder.files.length, 6 + invsHo.length * 2, 'no duplicate copies');
    const markHo = callPost({ action: 'adminMarkHandoverSendPrepared', adminToken, projectId: convRes.project_id });
    assert.strictEqual(markHo.ok, true, JSON.stringify(markHo));
    assert(markHo.handover.send_prepared_at, 'send prepared recorded');
    assert(markHo.handover.history.some(h => h.event === 'send_prepared'), 'history send');
    // Client receipt via portal token (clientToken from PIN verify flow).
    const pinHo = { client_token: clientToken };
    const confirmHo = callPost({ action: 'confirmDocumentHandoverReceipt',
      clientToken: pinHo.client_token, receivedByName: 'Penerima Uji' });
    assert.strictEqual(confirmHo.ok, true, JSON.stringify(confirmHo));
    assert.strictEqual(confirmHo.handover.status, 'received');
    assert.strictEqual(confirmHo.handover.received_by_name, 'Penerima Uji');
    const confirmAgain = callPost({ action: 'confirmDocumentHandoverReceipt',
      clientToken: pinHo.client_token, receivedByName: 'Nama Lain' });
    assert.strictEqual(confirmAgain.already_received, true, 'receipt idempotent');
    assert.strictEqual(confirmAgain.handover.received_by_name, 'Penerima Uji', 'first receipt kept');
    assert.strictEqual(callPost({ action: 'confirmDocumentHandoverReceipt', clientToken: 'bogus' }).ok, false,
      'receipt needs client auth');

    // Mock parity: blocked, then safe package + receipt on demo project.
    const mBlocked = await MockApi.apiCall('adminPrepareDocumentHandover',
      { adminToken: aTok, projectId: 'PRJ-M-EDEL', sharing: 'link_view' }, 'POST');
    assert.strictEqual(mBlocked.ok, false, 'mock blocked checklist');
    assert.strictEqual(mBlocked.error_code, 'HANDOVER_NOT_READY');
    passed += 1;
  }
  {
    // Tab Kerja fase 1 (r167): antrean Menunggu Lo/Klien dari data asli,
    // skenario 20 Des, catatan keputusan, tombol panik, paritas mock.
    const Uk = mSb.window.AgencyHubUtils;
    const mkKDoc = (kind, version, extra) => Object.assign({
      id: 'kdoc-' + kind + '-v' + version, kind, version, title: kind,
      file_name: kind + '-v' + version + '.pdf',
      drive_file_id: 'kfile-' + kind + '-v' + version,
      drive_url: 'https://drive.google.com/file/d/kfile-' + kind + '/view',
      sharing: 'link_view', pending_resend: false
    }, extra || {});
    // Ulangi kejadian 20 Des: invoice DP (termin lama) tanpa PDF + lunas
    // tanpa kwitansi, kwitansi pelunasan tidak masuk paket final, paket
    // final berisi invoice versi basi, BAST siap belum dikirim.
    const replay = Uk.evaluateWorkQueue({
      project: { project_id: 'PRJ-KERJA', active_pages: { bast: true },
        milestones: { phases: [
          { title: 'DP', page_key: 'invoice', status: 'DONE' },
          { title: 'Serah Terima', page_key: 'bast', status: 'IN_PROGRESS' },
          { title: 'Garansi', page_key: 'bast', status: 'PENDING' }
        ] },
        review_status: {},
        project_config: {
          generated_documents: [
            mkKDoc('invoice', 2, { invoice_no: 'INV-K-2' }),
            mkKDoc('kwitansi', 1, { invoice_no: 'INV-K-2' }),
            mkKDoc('bast', 1)
          ],
          document_handover: { status: 'prepared', sharing: 'link_view',
            folder_url: 'https://drive.google.com/drive/folders/final',
            documents: [
              { kind: 'invoice', invoice_no: 'INV-K-2', version: 1 },
              { kind: 'bast', invoice_no: '', version: 1 }
            ] }
        } },
      invoices: [
        { invoice_no: 'INV-K-1', status: 'PAID', issue_date: '2026-12-01' },
        { invoice_no: 'INV-K-2', status: 'PAID', issue_date: '2026-12-15' }
      ],
      submissions: []
    });
    const replayCodes = replay.dev.map(d => d.code + ':' + (d.invoice_no || d.kind || ''));
    assert(replayCodes.includes('invoice_pdf_missing:INV-K-1'), 'termin lama tanpa PDF tertangkap: ' + replayCodes.join(','));
    assert(replayCodes.includes('kwitansi_missing:INV-K-1'), 'lunas tanpa kwitansi tertangkap');
    assert(replay.dev.some(d => d.code === 'final_package_stale' && /kwitansi belum masuk/.test(d.text_id)),
      'kwitansi nyangkut dari paket final tertangkap');
    assert(replay.dev.some(d => d.code === 'final_package_stale' && /invoice di paket v1, terbaru v2/.test(d.text_id)),
      'paket final basi tertangkap');
    assert(replay.dev.some(d => d.code === 'doc_ready_unsent' && d.kind === 'bast'),
      'dokumen siap belum dikirim tertangkap');
    assert.strictEqual(replay.gate, 'blocked_dev');
    assert.strictEqual(replay.current_stage.title, 'Serah Terima');
    assert(replay.client.some(c => c.code === 'handover_receipt'), 'konfirmasi terima menunggu klien');

    // Keadaan beres: semua PDF ada, paket final sama persis, sudah diterima.
    const doneQ = Uk.evaluateWorkQueue({
      project: { project_id: 'PRJ-KERJA-OK', active_pages: {},
        milestones: { urls: { live: 'https://contoh.id' },
          phases: [{ title: 'Serah Terima', page_key: 'bast', status: 'DONE' }] },
        review_status: { proposal: { status: 'APPROVED' }, bast: { status: 'APPROVED' }, uat: { status: 'APPROVED' } },
        project_config: {
          generated_documents: [
            mkKDoc('proposal', 1, { send_prepared_at: '2026-12-20 10:00:00' }),
            mkKDoc('invoice', 1, { invoice_no: 'INV-OK-1' }),
            mkKDoc('kwitansi', 1, { invoice_no: 'INV-OK-1' }),
            mkKDoc('sla', 1), mkKDoc('bast', 1, { send_prepared_at: '2026-12-20 10:00:00' }),
            mkKDoc('summary', 1), mkKDoc('onesheet', 1),
            mkKDoc('uat', 1, { send_prepared_at: '2026-12-20 10:00:00' })
          ],
          warranty_end_date: '2028-01-20',
          document_handover: { status: 'received', sharing: 'link_view',
            folder_url: 'https://drive.google.com/drive/folders/final',
            documents: [
              { kind: 'proposal', invoice_no: '', version: 1 },
              { kind: 'invoice', invoice_no: 'INV-OK-1', version: 1 },
              { kind: 'kwitansi', invoice_no: 'INV-OK-1', version: 1 },
              { kind: 'sla', invoice_no: '', version: 1 },
              { kind: 'bast', invoice_no: '', version: 1 },
              { kind: 'summary', invoice_no: '', version: 1 },
              { kind: 'onesheet', invoice_no: '', version: 1 },
              { kind: 'uat', invoice_no: '', version: 1 }
            ] }
        } },
      invoices: [{ invoice_no: 'INV-OK-1', status: 'PAID', issue_date: '2026-12-01' }],
      submissions: [], proposalFinalized: true
    });
    assert.strictEqual(doneQ.dev_count, 0, 'Menunggu Lo kosong saat beres: ' + JSON.stringify(doneQ.dev));
    assert.strictEqual(doneQ.client_count, 0, 'Menunggu Klien kosong saat beres');
    assert.strictEqual(doneQ.gate, 'done');

    // Backend: catatan keputusan + panik tercatat, tidak terlihat klien,
    // tidak tertimpa simpan proyek biasa, wajib alasan + auth.
    const kerjaPid = convRes.project_id;
    assert.strictEqual(callPost({ action: 'adminAddDecisionLog', adminToken: 'bogus',
      projectId: kerjaPid, request: 'Tambah halaman', requester: 'Klien' }).ok, false, 'decision log needs admin');
    assert.strictEqual(callPost({ action: 'adminAddDecisionLog', adminToken,
      projectId: kerjaPid, request: 'Tambah halaman', requester: 'Klien',
      decision: 'APPROVED' }).ok, false, 'approved needs reason');
    const decAdd = callPost({ action: 'adminAddDecisionLog', adminToken,
      projectId: kerjaPid, date: '2026-12-20', request: 'Tambah halaman galeri',
      requester: 'Klien Uji', decision: 'PENDING' });
    assert.strictEqual(decAdd.ok, true, JSON.stringify(decAdd));
    assert.strictEqual(decAdd.entry.recorded_by, 'Sigit');
    assert(decAdd.entry.recorded_at, 'recorded_at audit');
    const decUpd = callPost({ action: 'adminUpdateDecisionLog', adminToken,
      projectId: kerjaPid, entryId: decAdd.entry.id, decision: 'REJECTED',
      reason: 'Di luar ruang lingkup, perlu addendum' });
    assert.strictEqual(decUpd.ok, true, JSON.stringify(decUpd));
    assert.strictEqual(decUpd.entry.decision, 'REJECTED');
    assert(decUpd.entry.updated_at, 'updated_at audit');
    const panicRes = callPost({ action: 'adminRecordDevViewEvent', adminToken,
      projectId: kerjaPid, event: 'panic_to_old', fromTab: 'dev-kerja' });
    assert.strictEqual(panicRes.ok, true, JSON.stringify(panicRes));
    assert.strictEqual(panicRes.entry.actor, 'Sigit');
    assert(panicRes.entry.at, 'panic timestamp');
    assert.strictEqual(callPost({ action: 'adminRecordDevViewEvent', adminToken,
      projectId: kerjaPid, event: 'bogus' }).ok, false, 'unknown view event rejected');
    const ovKerja = callPost({ action: 'adminGetOverview', adminToken });
    const projKerja = ovKerja.projects.find(p => p.project_id === kerjaPid);
    assert.strictEqual(projKerja.project_config.decision_log.length, 1, 'overview carries decision log');
    assert.strictEqual(projKerja.project_config.dev_view_events.length, 1, 'overview carries panic record');
    const portalKerja = callPost({ action: 'getPortalState', clientToken });
    assert.strictEqual(portalKerja.ok, true, JSON.stringify(portalKerja));
    assert.strictEqual(portalKerja.project_config.decision_log, undefined, 'decision log hidden from client');
    assert.strictEqual(portalKerja.project_config.dev_view_events, undefined, 'panic record hidden from client');
    const saveKeep = callPost({ action: 'adminSaveProject', adminToken, project: {
      project_id: kerjaPid, client_name: projKerja.client_name,
      blueprint_id: projKerja.blueprint_id,
      project_config: { decision_log: [], dev_view_events: [] }
    } });
    assert.strictEqual(saveKeep.ok, true, JSON.stringify(saveKeep));
    const ovKerja2 = callPost({ action: 'adminGetOverview', adminToken });
    const projKerja2 = ovKerja2.projects.find(p => p.project_id === kerjaPid);
    assert.strictEqual(projKerja2.project_config.decision_log.length, 1, 'save project cannot wipe decision log');
    assert.strictEqual(projKerja2.project_config.dev_view_events.length, 1, 'save project cannot wipe panic record');

    // Mock parity: tambah/ubah keputusan, panik, sembunyi dari klien.
    const mDec = await MockApi.apiCall('adminAddDecisionLog', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', date: '2026-12-20', request: 'Ganti warna tombol',
      requester: 'Klien Demo', decision: 'APPROVED', reason: 'Kecil, masih dalam lingkup' }, 'POST');
    assert.strictEqual(mDec.ok, true, JSON.stringify(mDec));
    const mPanic = await MockApi.apiCall('adminRecordDevViewEvent', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', event: 'return_to_kerja', fromTab: 'dev-projects' }, 'POST');
    assert.strictEqual(mPanic.ok, true, JSON.stringify(mPanic));
    const mPortalKerja = await MockApi.apiCall('getPortalState', { clientToken: vRes.clientToken }, 'POST');
    assert.strictEqual(mPortalKerja.project_config.decision_log, undefined, 'mock decision log hidden from client');
    assert.strictEqual(mPortalKerja.project_config.dev_view_events, undefined, 'mock panic record hidden from client');

    // Statis UI: tab Kerja di samping tab lama, panik + kembali, per-invoice.
    const idxKerja = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert(idxKerja.includes('data-dev-tab="dev-kerja"'), 'tab Kerja ada');
    assert(idxKerja.includes('id="dev-panel-kerja"'), 'panel Kerja ada');
    assert(idxKerja.includes('id="btn-return-kerja"'), 'tombol kembali dari panik ada');
    assert(idxKerja.includes('data-dev-tab="dev-leads"') && idxKerja.includes('data-dev-tab="dev-settings"'),
      'tab lama tidak dihapus');
    assert(idxKerja.includes('20261223r192'), 'aset r176');
    const clientLangSrc = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
    assert(clientLangSrc.includes('Sedang kami kerjakan') && clientLangSrc.includes('Our team is on it'), 'status klien POV tim');
    assert(!clientLangSrc.includes('Menunggu Sigit') && !clientLangSrc.includes('Waiting on Sigit'), 'tanpa nama pribadi di status klien');
    assert(!/Sigit (sees|shares|still|melihat|masih)/.test(clientLangSrc), 'tanpa nama pribadi di pesan klien');
    assert(clientLangSrc.includes('Minta Perubahan') && clientLangSrc.includes('arsip hanya-baca'), 'arsip selesai + minta perubahan');
    assert(gsCode.includes('isCompletedStageOnServer_') && gsCode.includes('handleClientRequestChange_'), 'backend tolak edit tahap selesai + catat revisi');
    const devKerjaSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    assert(devKerjaSrc.includes('Menunggu kamu') && devKerjaSrc.includes('Menunggu Klien'), 'urutan antrean Kerja');
    assert(devKerjaSrc.includes('data-doc-invoice'), 'tombol PDF per invoice termin');
    assert(devKerjaSrc.includes('adminAddDecisionLog') && devKerjaSrc.includes('adminRecordDevViewEvent'),
      'aksi keputusan + panik terhubung');
    const cssKerja = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
    assert(cssKerja.includes('.kerja-item') && cssKerja.includes('overflow-wrap: anywhere'),
      'CSS Kerja anti geser menyamping');
    passed += 1;
  }
  {
    // Fase 2 (r170): antrean Siap Pratinjau, gerbang validasi, ringkasan
    // satu halaman, standar dokumen lama, folder final anti-basi.
    // Ulangi kejadian 20 Des: invoice DP tanpa PDF, kwitansi nyangkut di
    // luar paket final, folder final basi, klien sudah tanda tangan tapi
    // PDF masih DRAF, kwitansi lama tanpa stempel.
    const U2 = mSb.window.AgencyHubUtils;
    const mk2 = (kind, version, extra) => Object.assign({
      id: 'f2-' + kind + '-v' + version, kind, version, title: kind,
      file_name: kind + '-v' + version + '.pdf',
      drive_file_id: 'f2file-' + kind + '-v' + version,
      drive_url: 'https://drive.google.com/file/d/f2-' + kind + '/view',
      sharing: 'link_view', pending_resend: false
    }, extra || {});
    const replay2 = U2.evaluateWorkQueue({
      project: { project_id: 'PRJ-FASE2', client_name: 'Klien Uji', active_pages: { bast: true },
        milestones: { urls: { live: '' }, phases: [
          { title: 'Serah Terima', page_key: 'bast', status: 'IN_PROGRESS' } ] },
        review_status: { bast: { status: 'APPROVED' } },
        project_config: {
          generated_documents: [
            mk2('invoice', 1, { invoice_no: 'INV-F2-2', status_label: 'BELUM LUNAS' }),
            mk2('kwitansi', 1, { invoice_no: 'INV-F2-2', status_label: 'LUNAS', has_stamp: false }),
            mk2('bast', 1, { status_label: 'DRAFT', send_prepared_at: '2026-12-20 09:00:00' })
          ],
          document_handover: { status: 'prepared', sharing: 'link_view',
            folder_url: 'https://drive.google.com/drive/folders/final2',
            documents: [
              { kind: 'invoice', invoice_no: 'INV-F2-2', version: 1 },
              { kind: 'bast', invoice_no: '', version: 1 }
            ] }
        } },
      invoices: [
        { invoice_no: 'INV-F2-1', status: 'PAID', issue_date: '2026-12-01' },
        { invoice_no: 'INV-F2-2', status: 'PAID', issue_date: '2026-12-15' }
      ],
      submissions: []
    });
    const ready = replay2.dev.filter(d => d.ready_preview);
    assert(ready.some(d => d.code === 'invoice_pdf_missing' && d.invoice_no === 'INV-F2-1' &&
      d.action === 'doc_issue' && /Siap Pratinjau/.test(d.text_id)), 'DP tanpa PDF siap pratinjau');
    assert(ready.some(d => d.code === 'kwitansi_missing' && d.invoice_no === 'INV-F2-1'),
      'kwitansi DP disiapkan');
    assert(ready.some(d => d.code === 'doc_status_stale' && d.kind === 'invoice'),
      'PDF invoice lunas masih BELUM LUNAS tertangkap');
    assert(ready.some(d => d.code === 'doc_standard_outdated' && d.kind === 'kwitansi' &&
      /stempel/.test(d.text_id)), 'kwitansi lama tanpa stempel ditandai + generate ulang');
    assert(ready.some(d => d.code === 'doc_final_missing' && d.kind === 'bast'),
      'sudah tanda tangan tapi PDF DRAF -> FINAL siap pratinjau');
    assert(ready.some(d => d.code === 'final_package_stale' && d.action === 'final_sync' &&
      /kwitansi belum masuk/.test(d.text_id)), 'kwitansi nyangkut + sinkron final siap pratinjau');
    assert(ready.some(d => d.code === 'doc_pdf_missing' && d.kind === 'onesheet' &&
      /terblokir/.test(d.text_id)), 'onesheet disiapkan, terblokir live/garansi kosong');

    // Gerbang: blokir keras vs peringatan kuning + sorotan berisiko/berubah.
    const gateProj = { project_id: 'PRJ-FASE2', client_name: '', project_config: {},
      milestones: { urls: {} }, review_status: {} };
    const invBad = { invoice_no: 'INV-F2-9', status: 'UNPAID', issue_date: '2026-12-20',
      items: [{ description: 'A', qty: 1, unit_price: 1000000 }], grand_total: 2000000 };
    const gateBad = U2.evaluateDocumentGate({ kind: 'kwitansi', project: gateProj, invoice: invBad, doc: {} });
    assert.strictEqual(gateBad.can_issue, false, 'gate blocks');
    ['client_empty', 'total_mismatch', 'kwitansi_unpaid'].forEach(code =>
      assert(gateBad.errors.some(e => e.code === code), 'hard block ' + code));
    assert(gateBad.highlights.some(h => h.key === 'client_name' && h.state === 'error'), 'highlight client');
    assert(gateBad.highlights.some(h => h.key === 'total' && h.state === 'error'), 'highlight total');
    assert(gateBad.highlights.some(h => h.key === 'has_stamp'), 'highlight stamp');
    const gateFinal = U2.evaluateDocumentGate({ kind: 'bast',
      project: Object.assign({}, gateProj, { client_name: 'Klien' }),
      doc: { statusLabel: 'FINAL' }, requireFinal: true });
    assert(gateFinal.errors.some(e => e.code === 'final_unsigned'), 'FINAL unsigned blocked');
    const gateYellow = U2.evaluateDocumentGate({ kind: 'invoice',
      project: Object.assign({}, gateProj, { client_name: 'Klien' }),
      invoice: { invoice_no: 'INV-F2-10', status: 'UNPAID', issue_date: '2026-12-20',
        items: [{ description: 'A', qty: 1, unit_price: 1000000 }], grand_total: 1000000 },
      doc: { statusLabel: 'BELUM LUNAS' } });
    assert.strictEqual(gateYellow.can_issue, true, 'yellow warnings do not block');
    assert(gateYellow.warnings.some(w => w.code === 'due_empty'), 'due date yellow');
    const gateChanged = U2.evaluateDocumentGate({ kind: 'invoice',
      project: Object.assign({}, gateProj, { client_name: 'Nama Baru' }),
      invoice: { invoice_no: 'INV-F2-10', status: 'PAID', issue_date: '2026-12-20', due_date: '2026-12-27',
        items: [{ description: 'A', qty: 1, unit_price: 1500000 }], grand_total: 1500000 },
      doc: { statusLabel: 'LUNAS' },
      meta: { version: 1, snapshot: { client_name: 'Nama Lama', total: 1000000,
        issue_date: '2026-12-20', due_date: '2026-12-27', has_stamp: false, status_label: 'BELUM LUNAS' } } });
    assert(gateChanged.highlights.some(h => h.key === 'client_name' && h.state === 'changed'), 'changed client highlighted');
    assert(gateChanged.highlights.some(h => h.key === 'total' && h.state === 'changed'), 'changed total highlighted');
    assert(gateChanged.highlights.some(h => h.key === 'has_stamp' && h.state === 'changed'), 'stamp fixed highlighted');

    // Ringkasan satu halaman: builder ID/EN, nomor SA, FINAL hanya bila
    // live + garansi ada, branding + stempel penanggung jawab tetap.
    const oneModel = {
      project_id: 'PRJ-202612-099', client_name: 'Klien Uji', brand_name: 'Brand Uji',
      client_email: 'klien@contoh.id', agency_whatsapp: '6281200000000',
      commercial: { developer_contact: '6281200000000' },
      project_config: { deliverables: [{ code: 'D1', name: 'Website company profile' }],
        shared_deliverables: [{ name: 'Formulir kontak' }], warranty_end_date: '2027-01-20' },
      milestones: { urls: { live: 'https://branduji.id' }, phases: [
        { title: 'Serah Terima', status: 'DONE', enabled: true } ] },
      generated_at: '2026-12-20T03:00:00.000Z'
    };
    const oneDoc = U2.buildPrintDocument('onesheet', oneModel);
    assert.strictEqual(oneDoc.title, 'Ringkasan Proyek Satu Halaman');
    assert(/^SA\/RSH\/099\/XII\/2026$/.test(oneDoc.docNo), 'SA numbering onesheet: ' + oneDoc.docNo);
    assert.strictEqual(oneDoc.statusLabel, 'FINAL');
    assert(oneDoc.html.includes('https://branduji.id'), 'live link in onesheet');
    assert(oneDoc.html.includes('20 Jan 2027'), 'warranty end in onesheet');
    assert(oneDoc.html.includes('Website company profile'), 'work done in onesheet');
    assert(oneDoc.html.includes('6281200000000'), 'contact in onesheet');
    assert(oneDoc.html.includes('Agency Hub Portal') && oneDoc.html.includes('Sigit Adi Irianto, S.Kom.'),
      'branding rules kept');
    assert(oneDoc.html.includes('print-doc-sig-stamp'), 'stamp in onesheet');
    const oneEn = U2.buildPrintDocument('onesheet', Object.assign({}, oneModel, { en: true }));
    assert.strictEqual(oneEn.title, 'One-Page Project Summary');
    const oneBlocked = U2.buildPrintDocument('onesheet', Object.assign({}, oneModel, {
      milestones: { urls: {}, phases: [] },
      project_config: { deliverables: [], warranty_end_date: '' } }));
    assert.strictEqual(oneBlocked.statusLabel, 'DRAFT', 'onesheet draft without live/warranty');
    assert(oneBlocked.warnings.length >= 2, 'onesheet warnings live+warranty');
    const gateOne = U2.evaluateDocumentGate({ kind: 'onesheet',
      project: { client_name: 'Klien', project_config: {}, milestones: { urls: {} } }, doc: oneBlocked });
    assert(gateOne.errors.some(e => e.code === 'live_empty') &&
      gateOne.errors.some(e => e.code === 'warranty_empty'), 'onesheet gate blocks empty live/warranty');
    assert(gateOne.highlights.some(h => h.key === 'live_url' && h.state === 'error'), 'highlight live');
    assert(gateOne.highlights.some(h => h.key === 'warranty_end_date' && h.state === 'error'), 'highlight warranty');

    // Backend proyek tes: garansi tersimpan + tidak tertimpa simpan proyek,
    // revisi dokumen -> paket final sinkron versi terbaru (anti-basi),
    // daftar portal sama persis sumbernya dengan paket final.
    const warr = callPost({ action: 'adminSetWarrantyEndDate', adminToken,
      projectId: convRes.project_id, warrantyEndDate: '2027-01-20' });
    assert.strictEqual(warr.ok, true, JSON.stringify(warr));
    assert.strictEqual(callPost({ action: 'adminSetWarrantyEndDate', adminToken: 'bogus',
      projectId: convRes.project_id, warrantyEndDate: '2027-01-20' }).ok, false, 'warranty needs admin');
    assert.strictEqual(callPost({ action: 'adminSetWarrantyEndDate', adminToken,
      projectId: convRes.project_id, warrantyEndDate: '20-01-2027' }).ok, false, 'warranty date format');
    const revSummary = callPost({ action: 'adminGenerateDocumentPdf', adminToken,
      projectId: convRes.project_id, kind: 'summary', title: 'Ringkasan Progres',
      docNo: 'SA/RKP/001/XII/2026', filename: 'Ringkasan-Progres-Fase2',
      sharing: 'link_view',
      html: '<!doctype html><html><body><article class="print-doc">Ringkasan v2</article></body></html>',
      snapshot: { client_name: 'Klien Uji', has_stamp: true, status_label: 'FINAL' },
      standardVersion: 2,
      revisionReason: 'Revisi fase 2 uji anti-basi', revokePrevious: false });
    assert.strictEqual(revSummary.ok, true, JSON.stringify(revSummary));
    assert.strictEqual(revSummary.document.has_stamp, true, 'stamp recorded');
    assert.strictEqual(revSummary.document.standard_version, 2, 'standard version recorded');
    assert(revSummary.document.snapshot && revSummary.document.snapshot.client_name, 'snapshot recorded');
    const syncHo = callPost({ action: 'adminPrepareDocumentHandover', adminToken,
      projectId: convRes.project_id, sharing: 'link_view' });
    assert.strictEqual(syncHo.ok, true, JSON.stringify(syncHo));
    const pkgSummary = syncHo.handover.documents.find(d => d.kind === 'summary');
    assert.strictEqual(pkgSummary.version, revSummary.document.version, 'final package synced to latest summary');
    assert(syncHo.handover.documents.some(d => d.kind === 'onesheet'), 'onesheet joins final package');
    const portalF2 = callPost({ action: 'getPortalState', clientToken });
    assert.strictEqual(portalF2.ok, true, JSON.stringify(portalF2));
    assert.strictEqual(portalF2.project_config.warranty_end_date, '2027-01-20', 'warranty survives');
    const portalHo = portalF2.project_config.document_handover;
    assert(portalHo && portalHo.documents.length === syncHo.handover.documents.length,
      'portal package list identical source');
    assert(portalHo.documents.every((d, i) =>
      d.kind === syncHo.handover.documents[i].kind &&
      Number(d.version) === Number(syncHo.handover.documents[i].version)),
      'portal versions identical to final folder');
    assert((portalF2.project_config.generated_documents || []).some(d => d.kind === 'onesheet'),
      'onesheet joins portal document list');

    // Mock parity: gerbang onesheet + garansi.
    const mOneBlocked = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'onesheet', title: 'Ringkasan Proyek Satu Halaman',
      docNo: 'SA/RSH/001/XII/2026', filename: 'Ringkasan-Satu-Halaman-Demo',
      sharing: 'link_view',
      html: '<article class="print-doc">Ringkasan</article>',
      snapshot: { client_name: 'Klien Demo', live_url: '', warranty_end_date: '', has_stamp: true } }, 'POST');
    assert.strictEqual(mOneBlocked.ok, false, 'mock onesheet gate');
    assert.strictEqual(mOneBlocked.error_code, 'DOC_GATE');
    const mWarr = await MockApi.apiCall('adminSetWarrantyEndDate', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', warrantyEndDate: '2027-01-20' }, 'POST');
    assert.strictEqual(mWarr.ok, true, JSON.stringify(mWarr));
    const mOne = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'onesheet', title: 'Ringkasan Proyek Satu Halaman',
      docNo: 'SA/RSH/001/XII/2026', filename: 'Ringkasan-Satu-Halaman-Demo',
      sharing: 'link_view',
      html: '<article class="print-doc">Ringkasan</article>',
      snapshot: { client_name: 'Klien Demo', live_url: 'https://contoh.id',
        warranty_end_date: '2027-01-20', has_stamp: true, status_label: 'FINAL' },
      standardVersion: 2, revisionReason: 'Terbit ringkasan satu halaman' }, 'POST');
    assert.strictEqual(mOne.ok, true, JSON.stringify(mOne));
    assert.strictEqual(mOne.document.has_stamp, true, 'mock stamp recorded');

    // Statis UI fase 2.
    const devF2 = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    assert(devF2.includes('Pratinjau & Terbitkan') && devF2.includes('doc-gate-highlights'),
      'preview-issue + highlights wired');
    assert(devF2.includes('adminSetWarrantyEndDate') && devF2.includes('data-kerja-final-sync'),
      'warranty + final sync wired');
    assert(devF2.includes('Ringkasan Proyek Satu Halaman'), 'onesheet label dev');
    const cssF2 = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
    assert(cssF2.includes('.doc-gate-highlights'), 'highlight CSS');
    passed += 1;
  }
  {
    // Frontend helpers: stage mapping, client turn, WIB expiry, template
    // {berlaku} fill + saved-template fallback, settings clamp.
    const U3 = mSb.window.AgencyHubUtils;
    assert.strictEqual(U3.magicPageForStage({ page_key: 'revisi' }), 'revisi');
    assert.strictEqual(U3.magicPageForStage({ page_key: 'uat' }), 'uat');
    assert.strictEqual(U3.magicPageForStage({ page_key: '' }), 'kickoff', 'internal stage -> kickoff');
    assert.strictEqual(U3.magicPageForStage({ page_key: 'custom_abc' }), 'kickoff', 'custom stage -> kickoff');
    assert.strictEqual(U3.isMagicClientTurn({ active_pages: { revisi: true } }, { page_key: 'revisi', status: 'IN_PROGRESS', enabled: true }), true);
    assert.strictEqual(U3.isMagicClientTurn({}, { page_key: 'revisi', status: 'DONE', enabled: true }), false, 'done stage not client turn');
    assert.strictEqual(U3.isMagicClientTurn({}, { page_key: '', status: 'IN_PROGRESS', enabled: true }), false, 'internal stage not client turn');
    assert.strictEqual(U3.isMagicClientTurn({ active_pages: { revisi: false } }, { page_key: 'revisi', status: 'IN_PROGRESS', enabled: true }), false, 'inactive page not client turn');
    assert.strictEqual(U3.isMagicClientTurn({ review_status: { data: { status: 'PENDING_REVIEW' } } }, { page_key: 'data', status: 'IN_PROGRESS', enabled: true }), false, 'pending review is studio turn');
    assert.strictEqual(U3.isMagicClientTurn({ review_status: { data: { status: 'REVISION_NEEDED' } } }, { page_key: 'data', status: 'IN_PROGRESS', enabled: true }), true, 'revision needed is client turn');
    const expMs = Date.UTC(2026, 11, 18, 2, 0, 0); // 09.00 WIB
    assert.strictEqual(U3.formatDateTimeWib(expMs, false), '18 Des 2026 pukul 09.00 WIB');
    assert.strictEqual(U3.formatDateTimeWib(expMs, true), '18 Dec 2026 at 09:00 WIB');
    assert.strictEqual(U3.magicExpiryLine(expMs, false), 'Link portalnya berlaku sampai 18 Des 2026 pukul 09.00 WIB ya.');
    assert(U3.magicExpiryLine(expMs, true).includes('valid until 18 Dec 2026 at 09:00 WIB'));
    const tplWith = 'Halo {nama}\nBuka: {portal}\n{berlaku}';
    const filledWith = U3.fillWaTemplate(tplWith, { nama: 'Budi', portal: 'https://x/?k=1', berlaku: U3.magicExpiryLine(expMs, false) });
    assert(filledWith.includes('berlaku sampai 18 Des 2026'), 'berlaku filled in template');
    assert.strictEqual(U3.appendMagicExpiryLine(filledWith, tplWith, U3.magicExpiryLine(expMs, false)), filledWith, 'no double expiry line');
    const tplSavedOld = 'Halo {nama}, buka {portal}';
    const appended = U3.appendMagicExpiryLine('Halo Budi, buka https://x/', tplSavedOld, U3.magicExpiryLine(expMs, false));
    assert(appended.endsWith('WIB ya.') && appended.includes('\n\nLink portalnya'), 'saved template without berlaku gets separated plain expiry appended');
    assert.strictEqual(U3.clientNumbers({}).magic_link_validity_days, 2, 'frontend default 2');
    assert.strictEqual(U3.clientNumbers({ MAGIC_LINK_VALIDITY_DAYS: 999 }).magic_link_validity_days, 30, 'frontend clamp 30');
    assert.strictEqual(U3.clientNumbers({ magic_link_validity_days: 0 }).magic_link_validity_days, 2, 'frontend invalid -> default');

    // Document builder: totals, stamp, terbilang, SLA settings, BAST,
    // warnings, filename, ID/EN, WA drive fallback.
    const docModel = {
      agency_name: 'Agency Hub Studio', project_id: 'PRJ-TEST-001',
      client_name: 'Budi', brand_name: 'Demo Brand', client_email: 'budi@example.com',
      commercial: { sow_number: 'SOW/TEST/001', package_price: 'Rp 5.000.000',
        dp_percent: 'DP 50% / Pelunasan 50%', timeline_note: '14 hari kerja',
        developer_name: 'Sigit', developer_contact: '6281200000000' },
      project_config: {
        in_scope: ['Halaman utama'], out_scope: ['Iklan berbayar'],
        deliverables: [{ code: 'D1', name: 'Website demo' }],
        shared_deliverables: [{ id: 'S1', name: 'Halaman promo disepakati' }],
        checklists: { bast: ['Akses diserahkan', 'Masa garansi 30 hari'],
          uat_design: [{ id: 'U1', label: 'Tampilan utama' }],
          uat_cases: [{ id: 'C1', label: 'Form terkirim' }] }
      },
      milestones: { phases: [{ phase: 'Fase 1', title: 'Desain', status: 'DONE', target_date: '2026-12-20', enabled: true }] },
      latest_states: {
        proposal: { payload: { company: 'Demo', picName: 'Budi', picRole: 'Owner', agreed: true,
          signatureTypedName: 'Budi', signatureMode: 'type', signatureUpdatedAt: '2026-12-16' } },
        bast: { payload: { receiverName: 'Budi', receiverRole: 'Owner', checks: [true, true],
          signatureTypedName: 'Budi', signatureMode: 'type' } },
        uat: { payload: { testerName: 'Budi', design: [{ id: 'U1', status: 'PASS', note: '' }],
          cases: [{ id: 'C1', status: 'PASS', note: '' }], signatureTypedName: 'Budi', signatureMode: 'type' } }
      },
      invoices: [],
      invoice: { invoice_no: 'INV-TEST-001', title: 'DP Demo', status: 'PAID',
        issue_date: '2026-12-16', due_date: '2026-12-23', paid_at: '2026-12-16',
        items: [{ description: 'DP', qty: 1, unit_price: 2500000 }],
        subtotal: 2500000, discount: 0, tax_pct: 0, grand_total: 2500000 },
      developer_bank: { bank: 'BCA', account_no: '123', holder_name: 'Sigit' },
      client_numbers: { sla_response_business_days: 2, sla_review_business_days: 3,
        proposal_validity_days: 14, client_session_max_hours: 12, magic_link_validity_days: 2 },
      review_status: {}, assets: [], margin_notes: [], updated_at: '2026-12-16'
    };
    const invDoc = U3.buildPrintDocument('invoice', docModel);
    assert.strictEqual(invDoc.filename, 'Invoice-INV-TEST-001-Demo-Brand', 'filename kind+number+project name');
    const propFileDoc = U3.buildPrintDocument('proposal', Object.assign({}, docModel, { generated_at: '2026-12-16T02:00:00Z' }));
    assert.strictEqual(propFileDoc.filename, 'Proposal-SA-PROP-001-XII-2026-Demo-Brand', 'proposal filename kind+number+project');
    assert(propFileDoc.html.includes('print-doc-project-name') && propFileDoc.html.includes('>Demo Brand</div>'), 'project name prominent in document title');
    assert.strictEqual(propFileDoc.projectName, 'Demo Brand', 'builder returns projectName');
    assert(invDoc.html.includes('LUNAS') && invDoc.html.includes('Rp 2.500.000'), 'invoice stamp + total');
    assert.strictEqual(U3.terbilangId(2500000), 'Dua juta lima ratus ribu rupiah');
    const kwDoc = U3.buildPrintDocument('kwitansi', docModel);
    assert(kwDoc.html.includes('Dua juta lima ratus ribu rupiah'), 'kwitansi terbilang');
    assert.strictEqual(kwDoc.folder, '03_Invoices_&_Payments');
    const slaDoc = U3.buildPrintDocument('sla', docModel);
    assert(slaDoc.html.includes('2 hari kerja') && slaDoc.html.includes('3 hari kerja'), 'SLA numbers from settings');
    assert.strictEqual(slaDoc.folder, '01_Brief_&_Proposal');
    const bastDoc = U3.buildPrintDocument('bast', docModel);
    assert(bastDoc.html.includes('Website demo') && bastDoc.html.includes('Halaman promo disepakati'), 'BAST deliverables + shared');
    assert.strictEqual(bastDoc.warnings.length, 0, 'BAST complete no warnings: ' + bastDoc.warnings.join(','));
    const propDoc = U3.buildPrintDocument('proposal', docModel);
    assert(propDoc.docNo.startsWith('SA/PROP/001/') && !propDoc.html.includes('harga awal'), 'proposal SA number, no harga awal');
    assert(propDoc.html.includes('Referensi SOW') && propDoc.html.includes('SOW/TEST/001'), 'old SOW number shown as reference only');
    assert.strictEqual(U3.documentNumberFor('proposal', 'PRJ-202612-003', 'SA', '2026-12-16', ''), 'SA/PROP/003/XII/2026', 'documentNumberFor proposal');
    const sumDoc = U3.buildPrintDocument('summary', Object.assign({}, docModel, { invoices: [docModel.invoice] }));
    assert(sumDoc.html.includes('Sudah Dibayar'), 'summary paid total label');
    const uatDoc = U3.buildPrintDocument('uat', docModel);
    assert(uatDoc.html.includes('Form terkirim') && uatDoc.warnings.length === 0, 'UAT complete');
    const emptyDoc = U3.buildPrintDocument('invoice', { project_id: 'PRJ-X' });
    assert(emptyDoc.warnings.length >= 3, 'missing data warnings');
    assert(!/\b(undefined|null|NaN|lorem)\b/i.test(emptyDoc.html.replace(/data:image\/gif;base64,[A-Za-z0-9+/=]+/g, '').split(emptyDoc.verifyToken).join('')), 'no undefined/null/NaN/lorem');
    const enDoc = U3.buildPrintDocument('sla', Object.assign({}, docModel, { en: true }));
    assert(enDoc.html.includes('Service Level Agreement') && enDoc.html.includes('business day'), 'EN labels');
    assert(invDoc.standaloneHtml.includes('@page{size:A4'), 'standalone A4 for Drive PDF');
    assert.strictEqual((invDoc.html.match(/href="https:\/\/sigitadi\.id"/g) || []).length, 1, 'portfolio link exactly once');
    assert(invDoc.html.includes('Portofolio: <a href="https://sigitadi.id">sigitadi.id</a>'), 'portfolio link in footer');
    assert(!invDoc.html.split('print-doc-footer')[0].includes('href="https://sigitadi.id"'), 'no portfolio link before footer');
    assert(invDoc.html.slice(invDoc.html.indexOf('<footer')).includes('<a href="https://agency.sigitadi.id">agency.sigitadi.id</a>'), 'agency link in footer');
    assert(!invDoc.html.split('print-doc-safety')[0].includes('mailto:x@sigitadi.id'), 'no email link repetition in letterhead');
    assert(invDoc.standaloneHtml.includes('href="https://sigitadi.id"'), 'portfolio link survives into Drive PDF html');
    assert(enDoc.html.includes('Portfolio: <a href="https://sigitadi.id">sigitadi.id</a>'), 'EN portfolio label');
    ['proposal','invoice','kwitansi','sla','bast','summary','uat'].forEach(kind2 => {
      const d2 = U3.buildPrintDocument(kind2, docModel);
      assert(d2.html.includes('print-doc-about') && d2.html.includes('Tentang Agency Hub Portal'), kind2 + ' about block');
      assert(d2.html.includes('Sigit Adi Irianto, S.Kom.'), kind2 + ' signer full name + title');
      assert(d2.html.includes('print-doc-sig-stamp') && d2.html.includes('data:image/png;base64,'), kind2 + ' studio seal + signature stamp');
      assert(d2.standaloneHtml.includes('print-doc-sig-stamp'), kind2 + ' studio seal survives into Drive PDF html');
      assert(d2.html.includes('Penanggung Jawab'), kind2 + ' penanggung jawab label');
      assert(!d2.html.split('print-doc-about')[1].split('print-doc-footer')[0].includes('Sigit Adi'), kind2 + ' about block no personal name');
      assert(d2.html.includes('print-doc-footer-main') && d2.html.includes('print-doc-footer-note'), kind2 + ' structured footer lines');
      assert.strictEqual((d2.html.match(/href="https:\/\/sigitadi\.id"/g) || []).length, 1, kind2 + ' portfolio once');
      assert(!d2.html.split('print-doc-about')[1].split('print-doc-footer')[0].includes('sigitadi.id'), kind2 + ' about block has no links');
      assert(d2.standaloneHtml.includes('print-doc-about'), kind2 + ' about in Drive PDF html');
    });
    const aboutOverride = U3.buildPrintDocument('invoice', Object.assign({}, docModel, { document_about_id: 'Studio uji untuk calon klien, lihat sigitadi.id ya.' }));
    assert(aboutOverride.html.includes('Studio uji untuk calon klien, lihat sigitadi.id ya.'), 'about custom text preserved');
    assert.strictEqual((aboutOverride.html.match(/href="https:\/\/sigitadi\.id"/g) || []).length, 1, 'custom about does not repeat portfolio link');
    const dated = Object.assign({}, docModel, { generated_at: '2026-12-16T02:00:00Z' });
    assert.strictEqual(U3.buildPrintDocument('bast', dated).docNo, 'SA/BAST/001/XII/2026', 'BAST SA number roman month');
    assert.strictEqual(U3.buildPrintDocument('sla', dated).docNo, 'SA/SLA/001/XII/2026', 'SLA SA number');
    assert.strictEqual(U3.buildPrintDocument('summary', dated).docNo, 'SA/RKP/001/XII/2026', 'summary SA number');
    assert.strictEqual(U3.buildPrintDocument('uat', dated).docNo, 'SA/UAT/001/XII/2026', 'UAT SA number');
    const kwtDated = U3.buildPrintDocument('kwitansi', Object.assign({}, dated, {
      invoice: Object.assign({}, docModel.invoice, { invoice_no: 'INV-202612-007-PL50' }) }));
    assert.strictEqual(kwtDated.docNo, 'SA/KWT/007/XII/2026', 'kwitansi SA number from invoice sequence');
    assert.strictEqual(U3.buildPrintDocument('invoice', dated).docNo, 'INV-TEST-001', 'issued invoice number unchanged');
    assert.strictEqual(U3.buildPrintDocument('bast', Object.assign({}, dated, { document_number_prefix: 'AH' })).docNo,
      'AH/BAST/001/XII/2026', 'prefix setting override');
    assert(invDoc.html.includes('print-doc-safety') && invDoc.html.includes('Pembayaran hanya ke rekening atas nama Sigit'), 'safety box holder from bank');
    assert(invDoc.html.includes('konfirmasi dulu ke <a href="mailto:x@sigitadi.id">x@sigitadi.id</a>'), 'safety box email link');
    assert(!kwDoc.html.includes('print-doc-safety'), 'no payment safety box on paid receipt');
    assert(kwDoc.html.includes('bukti pembayaran yang sah') && kwDoc.html.includes('Invoice No. INV-TEST-001'), 'kwitansi proof + invoice reference');
    assert(kwDoc.html.includes('Penerima,') && kwDoc.html.includes('Sigit Adi Irianto, S.Kom.'), 'kwitansi receiver signer');
    assert(invDoc.html.includes('Diterbitkan oleh:') && invDoc.html.includes('cantumkan nomor invoice'), 'invoice issued-by + payment reference');
    assert(!invDoc.html.includes('Pajak (0%)') && !invDoc.html.includes('Diskon'), 'invoice no invented tax/discount rows');
    assert(slaDoc.html.includes('bukan jaminan waktu penyelesaian') && slaDoc.html.includes('keadaan kahar'), 'SLA response definition + exclusions');
    assert(!slaDoc.html.includes('Sesi Portal'), 'SLA no irrelevant session row');
    assert(bastDoc.html.includes('Pernyataan Penerimaan') && bastDoc.html.includes('dapat dibubuhi materai apabila diperlukan'), 'BAST acceptance + optional materai');
    assert(uatDoc.html.includes('dinyatakan diterima'), 'UAT acceptance statement');
    assert(sumDoc.html.includes('Langkah Berikutnya') && sumDoc.html.includes('Disiapkan oleh:'), 'summary next step + prepared by');
    const enBast = U3.buildPrintDocument('bast', Object.assign({}, docModel, { en: true }));
    assert(enBast.html.includes('First Party (Provider)') && enBast.html.includes('Person in Charge, Agency Hub Portal'), 'EN parties + signer role');
    assert(enBast.html.includes('Acceptance Statement'), 'EN BAST acceptance');
    assert.strictEqual(invDoc.watermark, 'LUNAS', 'paid invoice watermark');
    const unpaidDoc = U3.buildPrintDocument('invoice', Object.assign({}, docModel, {
      invoice: Object.assign({}, docModel.invoice, { status: 'UNPAID', paid_at: '' }) }));
    assert.strictEqual(unpaidDoc.watermark, 'BELUM LUNAS', 'unpaid invoice watermark');
    assert.strictEqual(U3.buildPrintDocument('kwitansi', Object.assign({}, docModel, {
      invoice: Object.assign({}, docModel.invoice, { status: 'UNPAID', paid_at: '' }) })).watermark, 'DRAFT', 'kwitansi unpaid never LUNAS');
    assert.strictEqual(propDoc.watermark, 'FINAL', 'agreed proposal FINAL');
    assert.strictEqual(U3.buildPrintDocument('proposal', Object.assign({}, docModel, { latest_states: {} })).watermark, 'DRAFT', 'unsigned proposal DRAFT');
    assert.strictEqual(bastDoc.watermark, 'FINAL', 'signed BAST FINAL');
    assert(invDoc.html.includes('<div class="print-doc-agency">Agency Hub Portal</div>'), 'letterhead identity Agency Hub Portal only');
    const domainNamed = U3.buildPrintDocument('proposal', Object.assign({}, docModel, { agency_name: 'sigitadi.id' }));
    assert(domainNamed.html.includes('<div class="print-doc-agency">Agency Hub Portal</div>'), 'letterhead ignores domain agency_name');
    assert(!domainNamed.html.includes('Agency Hub Studio'), 'no old studio identity');
    assert(domainNamed.html.includes('Pihak Pertama (Penyedia Jasa)') && domainNamed.html.includes('Pihak Kedua (Klien)'), 'proposal parties labelled');
    assert(domainNamed.html.includes('Hak atas hasil pekerjaan akhir beralih'), 'proposal IP transfer clause');
    assert(domainNamed.html.includes('menjaga kerahasiaan'), 'proposal confidentiality clause');
    assert(domainNamed.html.includes('Tentang Agency Hub Portal'), 'about heading Agency Hub Portal');
    assert(domainNamed.standaloneHtml.includes('rgba(150,108,52,0.11)') && domainNamed.standaloneHtml.includes('z-index:3'), 'clean visible watermark in standalone PDF CSS');
    assert(unpaidDoc.html.includes('BELUM DIBAYAR') && unpaidDoc.html.includes('print-doc-head-meta'), 'unpaid invoice stamp translated and nested cleanly in header meta');
    assert(backendGs.includes('CLIENT_DOCS_ROOT_FOLDER_NAME') && backendGs.includes('getClientDocsRootFolder_'), 'standalone client docs root');
    assert(backendGs.includes('folderIsUnderRoot_(existing, root)'), 'legacy project folder not reused');
    assert(backendGs.includes('file.moveTo(DriveApp.getRootFolder())'), 'legacy revoke moves file to owner root first');
    assert(backendGs.includes('resolveClientDocsRootIdForOverview_'), 'overview resolves archive root id');
    assert(backendGs.includes('dev_drive_url'), 'overview separates dev folder url');
    assert(backendGs.includes('client_docs_root_url: docsRootId'), 'generate returns archive root url');
    assert(backendGs.includes('admin_overview_') && backendGs.includes('CacheService.getScriptCache().put(overviewCacheKey'), 'overview short cache keyed by sync version');
    assert(invDoc.html.includes('Diterbitkan oleh Agency Hub Portal'), 'footer issued-by');
    assert(/^[A-Za-z0-9]{24}$/.test(invDoc.verifyToken), 'verify token unguessable length');
    assert(invDoc.verifyUrl === 'https://agency.sigitadi.id/?verify=' + invDoc.verifyToken, 'verify url');
    assert(invDoc.html.includes('print-doc-verify') && invDoc.html.includes(invDoc.verifyUrl), 'verify block + url text');
    assert(invDoc.html.includes('data:image/gif;base64,'), 'QR img embedded offline');
    assert(enDoc.html.includes('About Agency Hub Portal') && enDoc.html.includes('Agency Hub Portal helps small businesses'), 'EN about block');
    const waDocTpl = 'Halo {nama}, dokumen {dokumen}: {drive}\n{berlaku}';
    const waDocMsg = U3.fillWaTemplate(waDocTpl, { nama: 'Budi', dokumen: 'Invoice', drive: 'https://drive/x', berlaku: 'Link portal berlaku 2 hari.' });
    assert(waDocMsg.includes('https://drive/x'), 'drive placeholder filled');
    const waSaved = U3.appendDocumentWaLines('Halo Budi', 'Halo {nama}', 'Dokumen PDF: https://drive/x', 'Link portal berlaku 2 hari.');
    assert(waSaved.includes('Dokumen PDF: https://drive/x') && waSaved.includes('Link portal berlaku'), 'saved template drive label + link same line + expiry appended');
    // Source wiring: app parses k + reserved, portal strips + expired UI,
    // dev async WA + access card + settings field.
    const read3 = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
    const appSrc = read3('assets/js/app.js');
    assert(appSrc.includes("qs.get('k')") && appSrc.includes("'pin', 'k'"), 'app parses k and reserves it');
    const portalSrc3 = read3('assets/js/client-portal.js');
    assert(portalSrc3.includes('verifyMagicLink') && portalSrc3.includes('replaceState'), 'portal consumes + strips token');
    assert(portalSrc3.includes('showMagicNotice') && portalSrc3.includes('btn-magic-request-wa'), 'expired notice + WA request');
    const devSrc3 = read3('assets/js/dev-workspace.js');
    assert(devSrc3.includes('data-wa-magic') && devSrc3.includes('adminGenerateMagicLink'), 'dev async magic WA buttons');
    assert(devSrc3.includes('renderMagicLinkCard') && devSrc3.includes('adminRevokeMagicLink') && devSrc3.includes('adminRestoreMagicLink'), 'dev status/revoke/undo');
    assert(devSrc3.includes("window.open('about:blank'") || devSrc3.includes('about:blank'), 'popup-safe wa.me open');
    const idx3 = read3('index.html');
    assert(idx3.includes('id="adm-magic-link-display"') && idx3.includes('id="btn-revoke-magic-link"'), 'access card magic controls');
    assert(idx3.includes('id="btn-create-magic-link"') && idx3.includes('id="adm-magic-validity"') &&
      idx3.includes('id="adm-magic-page"') && idx3.includes('id="adm-magic-mode"') &&
      idx3.includes('id="adm-magic-wa-mode"'), 'manual magic link setup controls');
    assert(devSrc3.includes('handleCreateMagicLink') && devSrc3.includes('obtainMagicLinkForWa') &&
      devSrc3.includes('validityHours') && devSrc3.includes('replaceExisting') &&
      devSrc3.includes("magicWaMode") && devSrc3.includes('dev.magic_manual_needed'), 'manual magic link wiring + WA manual mode');
    assert(devSrc3.includes('magicValidityHours(proj.project_id)') &&
      devSrc3.includes('agency_hub_magic_validity_v1') &&
      devSrc3.includes("e.target.id === 'adm-magic-validity'"),
      'chosen duration persists per project and WA auto link uses it (1 day stays 1 day)');
    assert(!devSrc3.includes('U.formatWaMessage(tpl.id)') && devSrc3.includes(': tpl.id;'),
      'template editor shows raw text, no destructive reformat on save');
    assert(idx3.includes('id="gate-magic-notice"') && idx3.includes('id="btn-magic-request-wa"'), 'gate expired notice markup');
    assert(idx3.includes('id="adm-magic-link-days"'), 'settings validity field');
    assert(devSrc3.includes('renderDevDocumentActions') && devSrc3.includes('adminGenerateDocumentPdf') && devSrc3.includes('adminSetDocumentSharing'), 'dev document centre wiring');
    assert(devSrc3.includes('scheduleDocumentAutoUpdate') && devSrc3.includes('DOC_AUTO_SOURCE_ACTIONS') && devSrc3.includes('adminMarkDocumentSendPrepared') && devSrc3.includes('pending_resend'), 'doc auto-update hybrid wiring');
    assert(devSrc3.includes('renderDocVersionHistory') && devSrc3.includes('generatedDocsFor'), 'per-version history + revoke wiring');
    assert(devSrc3.includes('client_docs_root_url') && devSrc3.includes('adm-open-dev-drive-link'), 'settings archive link wiring');
    assert(!devSrc3.includes("adminLogin', { password, includeOverview: true }"), 'login split from overview (cold-start timeout)');
    const apiSrc3 = read3('assets/js/api.js');
    assert(apiSrc3.includes('adminGetOverview: 90000') && apiSrc3.includes('adminLogin: 60000'), 'per-action timeouts');
    assert(devSrc3.includes('Server sedang bangun, mencoba lagi'), 'overview auto-retry on timeout');
    assert(devSrc3.includes('buildDocumentWaMessage(vars, isEn())'), 'dev document WA deterministic exact layout wiring');
    assert(devSrc3.includes('vars.dokumen =') && devSrc3.includes('[def.kind]') && !devSrc3.includes('}[kind]'), 'doc WA dokumen var uses def.kind (no kind is not defined)');
    assert(portalSrc3.includes('renderClientDocuments') && portalSrc3.includes('openClientDocument'), 'client document list + builder wiring');
    assert(idx3.includes('id="adm-doc-actions"') && idx3.includes('id="client-doc-list"') && idx3.includes('id="btn-print-sla"'), 'document markup');
    const css3 = read3('assets/styles.css');
    assert(css3.includes('size: A4') && css3.includes('body.printing-doc') && css3.includes('.print-doc-table'), 'A4 print CSS');
    passed += 1;
  }

  {
    // R-112 MockDB parity checks (QA-02 invite PIN lockout, QA-04 archived guards, QA-06 upload_owner_token)
    const noop = () => {};
    const lsMem = {};
    const mWin = {
      location: { search: '?api=mock', href: 'http://127.0.0.1/?api=mock', origin: 'http://127.0.0.1', pathname: '/' },
      addEventListener: noop,
      dispatchEvent: noop,
      navigator: { language: 'id-ID' },
      sessionStorage: { getItem: k => lsMem[k] || null, setItem: (k, v) => { lsMem[k] = String(v); }, removeItem: k => { delete lsMem[k]; } },
      localStorage: { getItem: k => lsMem[k] || null, setItem: (k, v) => { lsMem[k] = String(v); }, removeItem: k => { delete lsMem[k]; } },
      URL, URLSearchParams
    };
    mWin.window = mWin;
    mWin.document = {
      documentElement: { lang: 'id' },
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: noop,
      createElement: () => ({ classList: { add: noop, remove: noop, toggle: noop }, setAttribute: noop, style: {} })
    };
    const mSb = vm.createContext({
      window: mWin, document: mWin.document, navigator: mWin.navigator,
      sessionStorage: mWin.sessionStorage, localStorage: mWin.localStorage,
      URL, URLSearchParams, AbortController, TextEncoder,
      CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
      console, setTimeout, clearTimeout, crypto: require('crypto').webcrypto
    });
    ['config.js', 'currency.js', 'i18n.js', 'ui-utils.js', 'api.js'].forEach((fname) => {
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', fname), 'utf8'), mSb, { filename: fname });
    });
    const MockApi = mSb.window.AgencyHubApi;
    const setupRes = await MockApi.apiCall('adminSetupPassword', { password: 'AdminMockPassword99', agencyName: 'Studio Test' }, 'POST');
    assert.strictEqual(setupRes.ok, true);
    const aTok = setupRes.adminToken;

    const mInv = await MockApi.apiCall('adminCreateInvite', {
      adminToken: aTok,
      invite: { prospect_name: 'Mock Lockout Prospect', preset_blueprint_id: 'COMPANY_PROFILE' }
    }, 'POST');
    assert.strictEqual(mInv.ok, true);
    for (let i = 0; i < 4; i++) {
      const w = await MockApi.apiCall('getRequestConfig', { inviteToken: mInv.invite_token, invitePin: '000000' }, 'POST');
      assert.strictEqual(w.invite_pin_verified, false);
      assert.strictEqual(w.pinInvalid, true);
    }
    const lockedInv = await MockApi.apiCall('getRequestConfig', { inviteToken: mInv.invite_token, invitePin: '000000' }, 'POST');
    assert.strictEqual(lockedInv.ok, false);
    assert.strictEqual(lockedInv.locked, true);

    await MockApi.apiCall('adminSaveProject', {
      adminToken: aTok,
      project: { project_id: 'PRJ-M-QA04', client_name: 'Mock Archive', blueprint_id: 'COMPANY_PROFILE', access_pin: '654321', commercial: { package_price: 'Rp 2.000.000' }, active_pages: { kickoff: true, proposal: true, invoice: true, data: true } }
    }, 'POST');
    const mCli = await MockApi.apiCall('verifyClientPin', { accessToken: 'mock-archive', clientPin: '654321' }, 'POST');
    assert.strictEqual(mCli.ok, true);
    await MockApi.apiCall('adminSetProjectArchived', { adminToken: aTok, projectId: 'PRJ-M-QA04', archived: true }, 'POST');
    const mArchUp = await MockApi.apiCall('uploadClientAsset', {
      clientToken: mCli.clientToken, category: 'general', fileName: 'a.png', mimeType: 'image/png', base64Data: PNG_B64
    }, 'POST');
    assert.strictEqual(mArchUp.ok, false);
    const mArchAgree = await MockApi.apiCall('confirmClientPriceAgreement', { clientToken: mCli.clientToken, clientName: 'Client' }, 'POST');
    assert.strictEqual(mArchAgree.ok, false);

    const mAtt = await MockApi.apiCall('uploadRequestAttachment', {
      clientName: 'Mock Att', fileName: 'doc.pdf', mimeType: 'application/pdf', base64Data: PDF_B64
    }, 'POST');
    assert.strictEqual(mAtt.ok, true);
    assert(mAtt.upload_owner_token);
    const mAttForbid = await MockApi.apiCall('deleteRequestAttachment', { driveFileId: mAtt.drive_file_id }, 'POST');
    assert.strictEqual(mAttForbid.ok, false);
    assert.strictEqual(mAttForbid.error_code, 'FORBIDDEN');
    const mAttDel = await MockApi.apiCall('deleteRequestAttachment', { driveFileId: mAtt.drive_file_id, uploadOwnerToken: mAtt.upload_owner_token }, 'POST');
    assert.strictEqual(mAttDel.ok, true);
    passed += 1;
  }

  {
    // R-113 Comprehensive Security Review Regressions (SEC-01 .. SEC-21)
    // SEC-03: oversized password / PIN / passcode rejected immediately before lock/hash
    const hugePwd = 'A'.repeat(250);
    assert.strictEqual(callPost({ action: 'adminLogin', password: hugePwd }).error_code, 'VALIDATION');
    assert.strictEqual(callPost({ action: 'verifyClientPin', accessToken: convRes.access_token, clientPin: '1'.repeat(64) }).error_code, 'VALIDATION');
    assert.strictEqual(callPost({ action: 'verifyRequestPasscode', passcode: 'P'.repeat(200) }).error_code, 'VALIDATION');

    // SEC-01: Invite PIN lockout enforced on attachment & submit endpoints too
    const invSec = callPost({
      action: 'adminCreateInvite',
      adminToken,
      invite: { prospect_name: 'Lockout SEC01', prospect_email: 'sec01@example.com', preset_blueprint_id: 'COMPANY_PROFILE' }
    });
    assert.strictEqual(invSec.ok, true);
    for (let i = 0; i < 4; i++) {
      const attFail = callPost({ action: 'updateRequestAttachment', inviteToken: invSec.invite_token, invitePin: '999999', driveFileId: 'none', fileName: 'x.pdf' });
      assert.strictEqual(attFail.ok, false);
      assert.strictEqual(attFail.pinInvalid, true);
    }
    const attLocked = callPost({ action: 'submitProjectRequest', inviteToken: invSec.invite_token, invitePin: '999999', clientName: 'X', clientEmail: 'x@example.com', clientWa: '62811', briefSummary: 'test' });
    assert.strictEqual(attLocked.locked, true);
    delete scriptCache['lock_inv_' + invSec.invite_code];

    // SEC-06: After submitProjectRequest binds attachment, update/delete attachment is rejected (req_att_ purged)
    const invClean = callPost({
      action: 'adminCreateInvite',
      adminToken,
      invite: { prospect_name: 'Clean SEC06', prospect_email: 'sec06@example.com', preset_blueprint_id: 'COMPANY_PROFILE' }
    });
    const invCfgOk = callPost({ action: 'getRequestConfig', inviteToken: invClean.invite_token, invitePin: invClean.invite_pin });
    const invAttUp = callPost({
      action: 'uploadRequestAttachment',
      inviteToken: invClean.invite_token,
      inviteSessionToken: invCfgOk.inviteSessionToken,
      clientName: 'Clean SEC06',
      fileName: 'brief.pdf',
      mimeType: 'application/pdf',
      base64Data: PDF_B64
    });
    assert.strictEqual(invAttUp.ok, true);
    const invSubOk = callPost({
      action: 'submitProjectRequest',
      inviteToken: invClean.invite_token,
      inviteSessionToken: invCfgOk.inviteSessionToken,
      clientName: 'Clean SEC06',
      clientEmail: 'sec06@example.com',
      clientWa: '62812345',
      blueprintId: 'COMPANY_PROFILE',
      briefSummary: 'Brief terikat aman',
      attachments: [{ drive_file_id: invAttUp.drive_file_id }]
    });
    assert.strictEqual(invSubOk.ok, true);
    assert.strictEqual(scriptCache['req_att_' + invAttUp.drive_file_id], undefined, 'req_att_ removed post-submit');
    passed += 1;

    // SEC-04: Global open attachment upload throttling
    delete scriptCache.throttle_att_global;
    ctx.CacheService.getScriptCache().put('throttle_att_global', JSON.stringify({ window_start_ms: Date.now(), count: 25 }), 600);
    const overUpload = callPost({
      action: 'uploadRequestAttachment',
      clientName: 'Flood',
      fileName: 'flood.pdf',
      mimeType: 'application/pdf',
      base64Data: PDF_B64
    });
    assert.strictEqual(overUpload.error_code, 'RATE_LIMITED');
    delete scriptCache.throttle_att_global;

    // SEC-02 & SEC-13 & SEC-07 & SEC-08 & SEC-17: Drive viewer revoke, multi-pass HTML sanitize, client doc filtering, verifyDoc throttle
    const pSec = callPost({
      action: 'adminSaveProject',
      adminToken,
      project: {
        project_id: 'PRJ-SEC-DOC',
        client_name: 'Sec Doc Studio',
        client_email: 'viewer-sec@example.com',
        blueprint_id: 'COMPANY_PROFILE',
        access_pin: '654987',
        active_pages: { kickoff: true, proposal: true, invoice: true, data: true, revisi: true, uat: true, golive: true, bast: true }
      }
    });
    assert.strictEqual(pSec.ok, true);
    const pSecRow = sheets.Projects._data.find(r => r[0] === 'PRJ-SEC-DOC');
    assert(String(pSecRow[16]).startsWith('PEP1:'), 'new client PIN uses PEP1 peppered hash');
    const secHtmlDirty = '<div class="print-doc"><svg onload=alert(1)><script>alert(1)</script></svg><link rel="stylesheet" href="https://evil.tld/x.css"><style>@import url(https://evil.tld/y.css);</style><scr<script>ipt>bad</script><img src="https://evil.tld/track.png"><a href="javascript:alert(2)">ok</a></div>';
    const cleanedHtml = ctx.sanitizeDocumentHtml_(secHtmlDirty);
    assert(!/<script|<svg|<link|@import|onerror|onload|javascript:|evil\.tld/i.test(cleanedHtml), 'multi-pass HTML sanitizer strips dangerous tags and external refs');

    const docEmail = callPost({
      action: 'adminGenerateDocumentPdf',
      adminToken,
      projectId: 'PRJ-SEC-DOC',
      kind: 'proposal',
      title: 'Proposal SEC',
      docNo: 'SA/PROP/SEC01',
      filename: 'Proposal-SEC',
      sharing: 'client_email',
      html: '<article class="print-doc">Proposal SEC</article>'
    });
    assert.strictEqual(docEmail.ok, true);
    const secDriveFile = registry.files[docEmail.document.drive_file_id];
    assert.strictEqual(secDriveFile.getViewers().length, 1, 'viewer added on client_email');
    const revokeEmailDoc = callPost({
      action: 'adminSetDocumentSharing',
      adminToken,
      projectId: 'PRJ-SEC-DOC',
      documentId: docEmail.document.id,
      sharing: 'private'
    });
    assert.strictEqual(revokeEmailDoc.ok, true);
    assert.strictEqual(secDriveFile.getViewers().length, 0, 'SEC-02: explicit Drive viewers removed on revoke to private');

    // SEC-07: Client portal filters out private document URLs & verify_hash
    const cliSecLogin = callPost({ action: 'verifyClientPin', accessToken: pSec.access_token, clientPin: '654987', includePortal: true });
    assert.strictEqual(cliSecLogin.ok, true);
    const cliGenDocs = cliSecLogin.portal.project_config.generated_documents || [];
    assert.strictEqual(cliGenDocs.length, 1);
    assert.strictEqual(cliGenDocs[0].drive_url, '', 'SEC-07: private doc drive_url masked for client');
    assert.strictEqual(cliGenDocs[0].verify_hash, undefined, 'SEC-07: verify_hash masked for client');

    // SEC-13: deleting project revokes and trashes its generated PDFs
    const delSecProj = callPost({ action: 'adminDeleteProject', adminToken, projectId: 'PRJ-SEC-DOC' });
    assert.strictEqual(delSecProj.ok, true);
    assert.strictEqual(secDriveFile.isTrashed(), true, 'SEC-13: project deletion trashes generated PDFs');

    // SEC-05 & SEC-16: canonical magic link lockout & auto-purge dead magic session (prevents restore resurrection)
    const pMagicSec = callPost({
      action: 'adminSaveProject',
      adminToken,
      project: {
        project_id: 'PRJ-MAG-SEC',
        client_name: 'Magic Sec Co',
        client_email: 'magicsec@example.com',
        blueprint_id: 'COMPANY_PROFILE',
        access_pin: '112233',
        active_pages: { kickoff: true, proposal: true, invoice: true, data: true }
      }
    });
    assert.strictEqual(pMagicSec.ok, true);
    const mgGen = callPost({ action: 'adminGenerateMagicLink', adminToken, projectId: 'PRJ-MAG-SEC', page: 'proposal' });
    const mgSess = callPost({ action: 'verifyMagicLink', accessToken: 'magic-sec-co', magicToken: mgGen.magic_token });
    assert.strictEqual(mgSess.ok, true);
    const mgRev = callPost({ action: 'adminRevokeMagicLink', adminToken, projectId: 'PRJ-MAG-SEC' });
    assert.strictEqual(callPost({ action: 'getPortalState', clientToken: mgSess.clientToken }).authExpired, true);
    callPost({ action: 'adminRestoreMagicLink', adminToken, projectId: 'PRJ-MAG-SEC', magicLinkVer: mgRev.magic_link_ver });
    assert.strictEqual(callPost({ action: 'getPortalState', clientToken: mgSess.clientToken }).authExpired, true, 'SEC-16: revoked magic session never resurrects after restore');
    for (let m = 0; m < 5; m++) {
      const slugVar = m % 3 === 0 ? 'magic-sec-co' : (m % 3 === 1 ? 'Magic-Sec-Co' : pMagicSec.access_token);
      callPost({ action: 'verifyMagicLink', accessToken: slugVar, magicToken: 'c'.repeat(64) });
    }
    const mgLock = callPost({ action: 'verifyMagicLink', accessToken: 'MAGIC-SEC-CO', magicToken: mgGen.magic_token });
    assert.strictEqual(mgLock.locked, true, 'SEC-05: magic link lockout keys canonically on project_id');

    // SEC-12: passcode rotation revokes existing intakeToken
    callPost({ action: 'adminSaveSettings', adminToken, settings: { PUBLIC_REQUEST_PASSCODE: 'PASS_OLD_123' } });
    const tkOld = callPost({ action: 'verifyRequestPasscode', passcode: 'PASS_OLD_123' }).intakeToken;
    assert.strictEqual(callPost({ action: 'getRequestConfig', intakeToken: tkOld }).passcode_verified, true);
    callPost({ action: 'adminSaveSettings', adminToken, settings: { PUBLIC_REQUEST_PASSCODE: 'PASS_NEW_456' } });
    assert.strictEqual(callPost({ action: 'getRequestConfig', intakeToken: tkOld }).authExpired, true, 'SEC-12: rotating passcode revokes prior intakeToken');
    callPost({ action: 'adminSaveSettings', adminToken, settings: { CLEAR_PUBLIC_PASSCODE: true } });

    // SEC-18: saveSubmission rejects kickoff & invoice
    const cliMagLogin = callPost({ action: 'verifyClientPin', accessToken: pMagicSec.access_token, clientPin: '112233' });
    assert.strictEqual(callPost({ action: 'saveSubmission', clientToken: cliMagLogin.clientToken, pageKey: 'kickoff', mode: 'DRAFT', payload: {} }).error_code, 'VALIDATION');
    assert.strictEqual(callPost({ action: 'saveSubmission', clientToken: cliMagLogin.clientToken, pageKey: 'invoice', mode: 'DRAFT', payload: {} }).error_code, 'VALIDATION');

    // SEC-14, SEC-19, SEC-20, SEC-21 static verification checks
    const idxSec = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert(idxSec.includes('name="referrer" content="no-referrer"'), 'index.html has no-referrer meta');
    assert(idxSec.includes('http-equiv="Content-Security-Policy"'), 'index.html has CSP meta');
    assert(!idxSec.includes('onsubmit="return false;"'), 'index.html has no inline onsubmit handlers');
    assert(!fs.existsSync(path.join(ROOT, 'assets/js/demo.js')), 'dead assets/js/demo.js removed');
    assert(!fs.existsSync(path.join(ROOT, 'assets/demo.css')), 'dead assets/demo.css removed');
    const cliJsSec = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
    assert(cliJsSec.includes('const safeDocUrl = U.sanitizeHttpUrl(doc.drive_url'), 'client-portal sanitizes doc.drive_url');
    assert(cliJsSec.includes('clearClientPortalCaches'), 'client-portal clears cached payloads on expiry');
    const devJsSec = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    assert(devJsSec.includes('clearAllDevSessionSecrets'), 'dev-workspace wipes both pins and magic links on logout/expiry');
    const serveJsSec = fs.readFileSync(path.join(ROOT, 'serve.js'), 'utf8');
    assert(serveJsSec.includes('X-Content-Type-Options') && serveJsSec.includes('catch (e)'), 'serve.js sets nosniff and catches malformed URI');
    const cfgJsSec = fs.readFileSync(path.join(ROOT, 'assets/js/config.js'), 'utf8');
    assert(cfgJsSec.includes("LOCAL_API_URL_KEY = 'agency_hub_demo_gas_url_v1'"), 'demo isolates LOCAL_API_URL_KEY');
    passed += 1;
  }

  {
    // Fase 3 (r171/r128): kunci tahap + templat per keluarga layanan.
    // Uji penerimaan 1, 3, 4, 18, 28 + ulangan kejadian 20 Des.
    const U3 = mSb.window.AgencyHubUtils;

    // 28: templat website toko (web) vs aplikasi web (ai_data) vs acara
    // berbeda checklist + dokumen wajibnya.
    const webStages = [
      { title: 'Discovery', page_key: 'kickoff' }, { title: 'Proposal', page_key: 'proposal' },
      { title: 'DP', page_key: 'invoice', termin_badge: 'DP 50%' }, { title: 'Data', page_key: 'data' },
      { title: 'Bangun Toko', page_key: '' }, { title: 'Revisi', page_key: 'revisi' },
      { title: 'UAT', page_key: 'uat' }, { title: 'Pelunasan & Go-Live', page_key: 'golive' },
      { title: 'Serah Terima', page_key: 'bast' }
    ];
    const tplWeb = U3.buildStageTemplate({ family: 'web', blueprint_id: 'ECOMMERCE_STORE', stages: webStages });
    const tplApp = U3.buildStageTemplate({ family: 'ai_data', blueprint_id: 'WEB_APP_MVP',
      stages: webStages.filter(s => s.page_key !== 'golive') });
    const tplAcara = U3.buildStageTemplate({ family: 'acara', blueprint_id: 'NARASUMBER_AI_CYBER',
      stages: [
        { title: 'Discovery', page_key: 'kickoff' }, { title: 'Proposal', page_key: 'proposal' },
        { title: 'DP Booking', page_key: 'invoice', termin_badge: 'DP 50%' },
        { title: 'Materi', page_key: 'data' }, { title: 'Hari-H', page_key: '' },
        { title: 'Dokumentasi', page_key: 'revisi' },
        { title: 'Pelunasan', page_key: 'invoice', termin_badge: 'Pelunasan' }
      ] });
    assert(tplWeb.required_documents.includes('uat') && tplWeb.required_documents.includes('onesheet'),
      'web wajib UAT + onesheet');
    assert.strictEqual(tplWeb.renewal_dates.join(','), 'warranty,domain,hosting',
      'web wajib tanggal garansi/domain/hosting');
    assert(tplApp.required_documents.includes('uat') && !tplApp.renewal_dates.includes('domain'),
      'aplikasi web tanpa golive tidak wajib tanggal domain');
    assert(!tplAcara.required_documents.includes('uat') && !tplAcara.required_documents.includes('bast'),
      'acara tidak dipaksa dokumen UAT/BAST');
    assert.strictEqual(tplWeb.stages[2].gate_type, 'soft_dp', 'DP kunci lunak');
    assert.strictEqual(tplWeb.stages[7].gate_type, 'hard_partial', 'golive kunci keras sebagian');
    assert.strictEqual(tplWeb.stages[8].gate_type, 'hard_full', 'serah terima kunci keras penuh');
    assert(tplWeb.stages[8].checklist.includes('renewal_domain') &&
      tplWeb.stages[8].checklist.includes('uat_pass') &&
      tplWeb.stages[8].checklist.includes('final_package'),
      'checklist serah terima web lengkap');
    assert(!tplAcara.stages.some(s => s.gate_type === 'hard_full'),
      'acara tanpa tahap serah terima keras');

    // 28 lanjutan: snapshot templat proyek berjalan tidak berubah
    // walau definisi keluarga di config berubah sesudahnya.
    const snapProj = { project_id: 'PRJ-SNAP', client_name: 'Klien Snap', blueprint_id: 'X',
      milestones: { urls: {}, phases: webStages.map((s, i) =>
        Object.assign({}, s, { status: i === 0 ? 'DONE' : 'PENDING', enabled: true })) },
      review_status: {},
      project_config: { family: 'acara', family_label: 'Acara & Pelatihan',
        stage_template: tplWeb, generated_documents: [], gate_overrides: [] } };
    const snapGates = U3.evaluateStageGates({ project: snapProj, invoices: [], submissions: [] });
    assert.strictEqual(snapGates.template_source, 'snapshot', 'snapshot dipakai');
    assert.strictEqual(snapGates.template.family, 'web',
      'perubahan templat tidak mengubah proyek berjalan');

    // Ulangan 20 Des di gerbang serah terima: DP lunas tanpa PDF/
    // kwitansi, paket final basi, tanggal akhir belum tercatat ->
    // tahap serah terima terkunci keras dengan daftar kurang persis.
    const mk3 = (kind, version, extra) => Object.assign({
      id: 'f3-' + kind + '-v' + version, kind, version, title: kind,
      file_name: kind + '-v' + version + '.pdf',
      drive_file_id: 'f3file-' + kind, drive_url: 'https://drive.google.com/file/d/f3-' + kind + '/view',
      sharing: 'link_view', pending_resend: false
    }, extra || {});
    const replay3 = U3.evaluateStageGates({
      project: { project_id: 'PRJ-FASE3-REPLAY', client_name: 'Klien Uji', blueprint_id: 'COMPANY_PROFILE',
        milestones: { urls: { staging: 'https://staging.contoh.id', live: 'https://contoh.id' },
          phases: webStages.map((s, i) => Object.assign({}, s, {
            status: i < 8 ? 'DONE' : 'IN_PROGRESS', enabled: true })) },
        review_status: { proposal: { status: 'APPROVED' }, uat: { status: 'APPROVED' },
          bast: { status: 'APPROVED' }, revisi: { status: 'APPROVED' } },
        project_config: { family: 'web', generated_documents: [
            mk3('proposal', 1), mk3('invoice', 2, { invoice_no: 'INV-F3-2' }),
            mk3('kwitansi', 1, { invoice_no: 'INV-F3-2' }), mk3('sla', 1),
            mk3('bast', 1), mk3('summary', 1), mk3('uat', 1)
          ],
          document_handover: { status: 'prepared', sharing: 'link_view',
            folder_url: 'https://drive.google.com/drive/folders/final3',
            documents: [{ kind: 'invoice', invoice_no: 'INV-F3-2', version: 1 }] } } },
      invoices: [
        { invoice_no: 'INV-F3-1', status: 'PAID', issue_date: '2026-12-01' },
        { invoice_no: 'INV-F3-2', status: 'PAID', issue_date: '2026-12-15' }
      ],
      submissions: [{ project_id: 'PRJ-FASE3-REPLAY', page_key: 'data', mode: 'SUBMIT',
        review_status: 'APPROVED' }],
      proposalFinalized: true
    });
    const bastStage3 = replay3.stages[8];
    assert.strictEqual(bastStage3.green, false, 'serah terima belum hijau');
    ['final_package', 'renewal_warranty', 'renewal_domain', 'renewal_hosting',
     'doc_onesheet', 'handover_receipt'].forEach(code =>
      assert(bastStage3.missing.some(m => m.code === code),
        'kurang persis tercatat: ' + code));
    assert.strictEqual(replay3.advance_lock, 'hard_full', 'maju dari serah terima kunci keras');
    assert.strictEqual(replay3.can_override_advance, false, 'keras penuh tanpa terobos');
    assert.strictEqual(replay3.handover.can_send_final, false,
      'kirim final terblokir paket basi');
    assert.strictEqual(replay3.dp.yellow_flag, true,
      'DP lunas tapi PDF/kwitansi hilang: penanda kuning sampai checklist DP hijau');
    assert.strictEqual(replay3.dp.daily_reminder, false,
      'pengingat harian berhenti begitu DP masuk');

    // Proyek tes backend: snapshot templat sejak dibuat.
    const mkGate = callPost({ action: 'adminSaveProject', adminToken, project: {
      project_id: 'PRJ-GATE-3', client_name: 'Klien Gerbang', access_pin: '445566',
      blueprint_id: 'COMPANY_PROFILE' } });
    assert.strictEqual(mkGate.ok, true, JSON.stringify(mkGate));
    const gates0 = callPost({ action: 'adminEvaluateStageGates', adminToken, projectId: 'PRJ-GATE-3' });
    assert.strictEqual(gates0.ok, true, JSON.stringify(gates0));
    assert.strictEqual(gates0.stage_gates.template_source, 'snapshot',
      'proyek baru langsung kena snapshot templat');
    assert.strictEqual(gates0.stage_gates.template.family, 'web', 'keluarga web');
    assert(gates0.stage_gates.template.required_documents.includes('onesheet'),
      'dokumen wajib web tercatat');
    assert.strictEqual(callPost({ action: 'adminEvaluateStageGates', adminToken: 'bogus',
      projectId: 'PRJ-GATE-3' }).ok, false, 'evaluasi gerbang butuh admin');

    // Maju sebelum checklist hijau ditolak dengan daftar kurang persis;
    // mundur selalu boleh, maju lagi setelah checklist hijau.
    const advBlocked = callPost({ action: 'adminAdvanceStage', adminToken,
      projectId: 'PRJ-GATE-3', direction: 'forward' });
    assert.strictEqual(advBlocked.ok, false, 'maju terkunci sebelum proposal beres');
    assert.strictEqual(advBlocked.error_code, 'STAGE_GATE_LOCKED');
    assert(advBlocked.missing.some(m => m.code === 'proposal_pdf'), 'kurang PDF proposal persis');
    assert(advBlocked.missing.some(m => m.code === 'proposal_approved'), 'kurang persetujuan persis');
    const backOk = callPost({ action: 'adminAdvanceStage', adminToken,
      projectId: 'PRJ-GATE-3', direction: 'back' });
    assert.strictEqual(backOk.ok, true, 'mundur selalu boleh: ' + JSON.stringify(backOk));
    const fwdOk = callPost({ action: 'adminAdvanceStage', adminToken,
      projectId: 'PRJ-GATE-3', direction: 'forward' });
    assert.strictEqual(fwdOk.ok, true, 'maju setelah kickoff hijau: ' + JSON.stringify(fwdOk));

    // Penuhi proposal secara sah, lalu ke tahap DP.
    const genProp3 = callPost({ action: 'adminGenerateDocumentPdf', adminToken,
      projectId: 'PRJ-GATE-3', kind: 'proposal', title: 'Proposal & SOW',
      docNo: 'SA/PRP/GATE3', filename: 'Proposal-Gate-3', sharing: 'link_view',
      html: '<!doctype html><html><body><article class="print-doc">Proposal</article></body></html>',
      snapshot: { client_name: 'Klien Gerbang', has_stamp: true }, standardVersion: 2 });
    assert.strictEqual(genProp3.ok, true, JSON.stringify(genProp3));
    assert.strictEqual(callPost({ action: 'adminSetPageReview', adminToken,
      projectId: 'PRJ-GATE-3', pageKey: 'proposal', reviewStatus: 'APPROVED',
      reviewNote: 'Disetujui', notifyClient: false }).ok, true);
    let gatesNow = callPost({ action: 'adminEvaluateStageGates', adminToken,
      projectId: 'PRJ-GATE-3' }).stage_gates;
    if (gatesNow.stages[gatesNow.current_index].page_key === 'proposal') {
      assert.strictEqual(gatesNow.can_advance, true, 'proposal hijau bisa lanjut');
      assert.strictEqual(callPost({ action: 'adminAdvanceStage', adminToken,
        projectId: 'PRJ-GATE-3', direction: 'forward' }).ok, true, 'lanjut ke DP');
      gatesNow = callPost({ action: 'adminEvaluateStageGates', adminToken,
        projectId: 'PRJ-GATE-3' }).stage_gates;
    }
    assert.strictEqual(gatesNow.stages[gatesNow.current_index].gate_type, 'soft_dp',
      'sekarang di tahap DP kunci lunak');

    // 1 + 4 + 18: mulai kerja sebelum DP = kunci lunak; tanpa alasan
    // ditolak, dengan alasan tercatat tahap terbuka + penanda kuning +
    // pengingat harian selama DP belum masuk.
    const dpNoReason = callPost({ action: 'adminAdvanceStage', adminToken,
      projectId: 'PRJ-GATE-3', direction: 'forward' });
    assert.strictEqual(dpNoReason.ok, false, 'terobos DP tanpa alasan ditolak');
    assert.strictEqual(dpNoReason.lock_type, 'soft_dp');
    assert(dpNoReason.missing.some(m => m.code === 'dp_paid'), 'kurang DP masuk persis');
    const dpOverride = callPost({ action: 'adminAdvanceStage', adminToken,
      projectId: 'PRJ-GATE-3', direction: 'forward',
      overrideReason: 'Klien minta mulai duluan, transfer DP sedang diproses' });
    assert.strictEqual(dpOverride.ok, true, 'terobos DP dengan alasan: ' + JSON.stringify(dpOverride));
    assert(dpOverride.override && dpOverride.override.reason.includes('mulai duluan'),
      'alasan terobos tercatat');
    assert.strictEqual(dpOverride.stage_gates.dp.yellow_flag, true,
      'penanda kuning tampil sampai checklist DP hijau');
    assert.strictEqual(dpOverride.stage_gates.dp.daily_reminder, true,
      'pengingat harian aktif selama DP belum masuk');
    const ovGate = callPost({ action: 'adminGetOverview', adminToken });
    const projGate = ovGate.projects.find(p => p.project_id === 'PRJ-GATE-3');
    assert.strictEqual(projGate.project_config.gate_overrides.length, 1,
      'audit terobos tersimpan');
    assert(projGate.project_config.stage_history.length >= 3, 'riwayat tahap tercatat');
    const queueGate = U3.evaluateWorkQueue({
      project: projGate,
      invoices: (ovGate.invoices || []).filter(x => x.project_id === 'PRJ-GATE-3'),
      submissions: ovGate.submissions || [], today: '2026-12-21'
    });
    assert(queueGate.dev.some(d => d.code === 'dp_daily_reminder' && d.yellow_flag &&
      d.reminder_date === '2026-12-21'), 'pengingat harian DP di Menunggu Lo');

    // 18: go-live domain resmi sebelum pelunasan terkunci keras
    // sebagian; staging tetap boleh dibuka.
    const phasesGate = projGate.milestones.phases;
    const goliveBlocked = callPost({ action: 'adminSaveMilestones', adminToken,
      projectId: 'PRJ-GATE-3',
      milestones: { urls: { staging: 'https://staging.gerbang.id', live: 'https://gerbang.id',
          design: '', admin: '' }, phases: phasesGate } });
    assert.strictEqual(goliveBlocked.ok, false, 'go-live sebelum pelunasan terkunci');
    assert.strictEqual(goliveBlocked.lock_type, 'hard_partial');
    const stagingOk = callPost({ action: 'adminSaveMilestones', adminToken,
      projectId: 'PRJ-GATE-3',
      milestones: { urls: { staging: 'https://staging.gerbang.id', live: '',
          design: '', admin: '' }, phases: phasesGate } });
    assert.strictEqual(stagingOk.ok, true, 'staging tetap boleh: ' + JSON.stringify(stagingOk));

    // 3: serah terima sebelum UAT lolos + kirim final sebelum semua
    // ditandatangani = kunci keras penuh, alasan apa pun ditolak.
    const bastIdx = gatesNow.stages.findIndex(s => s.page_key === 'bast');
    const jumpBast = callPost({ action: 'adminAdvanceStage', adminToken,
      projectId: 'PRJ-GATE-3', toIndex: bastIdx,
      overrideReason: 'Alasan darurat apa pun' });
    assert.strictEqual(jumpBast.ok, false, 'lompat ke serah terima sebelum UAT ditolak');
    assert(jumpBast.missing.some(m => m.code === 'uat_pass'), 'kurang UAT lolos persis');
    const prepBlocked3 = callPost({ action: 'adminPrepareDocumentHandover', adminToken,
      projectId: 'PRJ-GATE-3', sharing: 'link_view' });
    assert.strictEqual(prepBlocked3.ok, false, 'paket final sebelum UAT/tanda tangan ditolak');
    const sendBlocked3 = callPost({ action: 'adminMarkHandoverSendPrepared', adminToken,
      projectId: 'PRJ-GATE-3' });
    assert.strictEqual(sendBlocked3.ok, false, 'kirim final sebelum semua tanda tangan ditolak');

    // Tanggal akhir garansi/domain/hosting: validasi + tersimpan +
    // tidak tertimpa simpan proyek biasa + audit tidak terlihat klien.
    assert.strictEqual(callPost({ action: 'adminSetRenewalDates', adminToken,
      projectId: 'PRJ-GATE-3', domainEndDate: '20-12-2027' }).ok, false,
      'format tanggal akhir divalidasi');
    const renewal3 = callPost({ action: 'adminSetRenewalDates', adminToken,
      projectId: 'PRJ-GATE-3', warrantyEndDate: '2027-01-20',
      domainEndDate: '2027-12-20', hostingEndDate: '2027-12-20' });
    assert.strictEqual(renewal3.ok, true, JSON.stringify(renewal3));
    const saveKeep3 = callPost({ action: 'adminSaveProject', adminToken, project: {
      project_id: 'PRJ-GATE-3', client_name: 'Klien Gerbang',
      project_config: { gate_overrides: [], stage_history: [], stage_template: null } } });
    assert.strictEqual(saveKeep3.ok, true, JSON.stringify(saveKeep3));
    const ovGate2 = callPost({ action: 'adminGetOverview', adminToken });
    const projGate2 = ovGate2.projects.find(p => p.project_id === 'PRJ-GATE-3');
    assert.strictEqual(projGate2.project_config.gate_overrides.length, 1,
      'simpan proyek tidak menghapus audit terobos');
    assert(projGate2.project_config.stage_template &&
      projGate2.project_config.stage_template.family === 'web',
      'snapshot templat tidak tertimpa simpan proyek');
    assert.strictEqual(projGate2.project_config.domain_end_date, '2027-12-20',
      'tanggal domain tidak tertimpa');
    const portalGate = callPost({ action: 'getPortalState', clientToken });
    assert.strictEqual(portalGate.project_config.gate_overrides, undefined,
      'audit terobos tidak terlihat klien');
    assert.strictEqual(portalGate.project_config.stage_history, undefined,
      'riwayat tahap tidak terlihat klien');

    // Proyek selesai contoh (pengganti Edelweiss di tes): gerbang
    // serah terima terpenuhi — UAT lolos, semua ditandatangani,
    // tanggal akhir tercatat, paket final segar.
    const gatesDone = callPost({ action: 'adminEvaluateStageGates', adminToken,
      projectId: convRes.project_id }).stage_gates;
    assert.strictEqual(gatesDone.handover.uat_pass, true, 'proyek selesai UAT lolos');
    assert.strictEqual(gatesDone.handover.all_signed, true, 'proyek selesai semua ditandatangani');
    assert.strictEqual(gatesDone.renewal.missing.length, 0, 'tanggal akhir lengkap');
    assert.strictEqual(gatesDone.handover.package_fresh, true, 'paket final segar');
    assert.strictEqual(gatesDone.handover.can_send_final, true, 'kirim final terbuka sah');

    // Paritas mock: evaluasi, tanggal akhir, maju terkunci, mundur.
    const mGates = await MockApi.apiCall('adminEvaluateStageGates',
      { adminToken: aTok, projectId: 'PRJ-M-EDEL' }, 'POST');
    assert.strictEqual(mGates.ok, true, JSON.stringify(mGates));
    assert(mGates.stage_gates.template && mGates.stage_gates.stages.length,
      'mock templat + tahap');
    const mRenewal = await MockApi.apiCall('adminSetRenewalDates',
      { adminToken: aTok, projectId: 'PRJ-M-EDEL', warrantyEndDate: '2027-01-20',
        domainEndDate: '2027-12-20', hostingEndDate: '2027-12-20' }, 'POST');
    assert.strictEqual(mRenewal.ok, true, JSON.stringify(mRenewal));
    const mBack = await MockApi.apiCall('adminAdvanceStage',
      { adminToken: aTok, projectId: 'PRJ-M-EDEL', direction: 'back' }, 'POST');
    assert.strictEqual(mBack.ok, true, 'mock mundur selalu boleh: ' + JSON.stringify(mBack));
    const mPortalGate = await MockApi.apiCall('getPortalState',
      { clientToken: vRes.clientToken }, 'POST');
    assert.strictEqual(mPortalGate.project_config.gate_overrides, undefined,
      'mock audit terobos tidak terlihat klien');

    // Statis UI fase 3.
    const idx3 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert(idx3.includes('20261223r192'), 'aset r176');
    const dev3 = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    ['btn-kerja-stage-advance', 'btn-kerja-stage-override', 'btn-kerja-stage-back',
     'kerja-override-reason', 'kerja-domain-end', 'kerja-hosting-end',
     'adminAdvanceStage', 'adminSetRenewalDates', 'kerja-stage-locked',
     'Penanda kuning'].forEach(needle =>
      assert(dev3.includes(needle), 'UI fase 3: ' + needle));
    const css3 = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
    assert(css3.includes('.kerja-stage-locked') && css3.includes('.kerja-check-missing') &&
      css3.includes('.kerja-yellow-flag'), 'CSS kunci tahap + penanda kuning');
    passed += 1;
  }


  {
    // Fase 3 kelengkapan (r172/r129): tidak berlaku (N/A) per tanggal
    // akhir garansi/domain/hosting, mis. hosting GitHub Pages tanpa
    // kedaluwarsa. Gerbang menganggap N/A terpenuhi, audit siapa/kapan
    // tercatat, tanggal + N/A sekaligus ditolak, tanggal tercatat
    // membatalkan N/A, audit tidak terlihat klien.
    const U4 = mSb.window.AgencyHubUtils;
    const naProj = { project_id: 'PRJ-NA', client_name: 'Klien NA', blueprint_id: 'X',
      milestones: { urls: { live: 'https://contoh.id' }, phases: [
        { title: 'Serah Terima', page_key: 'bast', status: 'IN_PROGRESS', enabled: true } ] },
      review_status: {},
      project_config: { family: 'web', generated_documents: [],
        warranty_end_date: '2027-01-20', domain_end_date: '2027-12-09',
        hosting_end_date: '',
        renewal_na: { hosting: { by: 'Sigit', at: '2026-12-20 17:20:00' } } } };
    const naGates = U4.evaluateStageGates({ project: naProj, invoices: [], submissions: [] });
    assert.strictEqual(naGates.renewal.missing.length, 0,
      'hosting N/A: renewal tidak kurang');
    assert.strictEqual(naGates.renewal.na.hosting, true, 'hosting ditandai N/A');
    assert.strictEqual(naGates.renewal.na_audit.hosting.by, 'Sigit', 'audit N/A siapa');
    assert(!naGates.stages[0].missing.some(m => m.code === 'renewal_hosting'),
      'checklist serah terima tidak menandai renewal_hosting');
    // Tanggal tercatat menang atas N/A basi.
    const naStale = U4.normalizeRenewalNa(
      { hosting: { by: 'Sigit', at: 'x' } }, { hosting_end_date: '2027-12-09' });
    assert.strictEqual(naStale.hosting, undefined, 'tanggal menang atas N/A');
    // Gerbang dokumen onesheet: garansi N/A terpenuhi.
    const naDocGate = U4.evaluateDocumentGate({ kind: 'onesheet',
      project: { client_name: 'Klien NA', milestones: { urls: { live: 'https://contoh.id' } },
        project_config: { renewal_na: { warranty: { by: 'Sigit', at: 'x' } } } },
      doc: { warnings: [] } });
    assert(!naDocGate.errors.some(e => e.code === 'warranty_empty'),
      'onesheet garansi N/A tidak terblokir');
    assert.strictEqual(naDocGate.snapshot.warranty_na, true, 'snapshot warranty_na');

    // Backend: tandai hosting N/A pada proyek contoh selesai.
    const naSet = callPost({ action: 'adminSetRenewalDates', adminToken,
      projectId: convRes.project_id, hostingEndDate: '',
      renewalNa: { hosting: true }, actor: 'Sigit' });
    assert.strictEqual(naSet.ok, true, JSON.stringify(naSet));
    assert.strictEqual(naSet.hosting_end_date, '', 'N/A mengosongkan tanggal hosting');
    assert(naSet.renewal_na.hosting && naSet.renewal_na.hosting.by === 'Sigit' &&
      naSet.renewal_na.hosting.at, 'audit N/A backend siapa/kapan');
    const naGatesBe = callPost({ action: 'adminEvaluateStageGates', adminToken,
      projectId: convRes.project_id }).stage_gates;
    assert(!naGatesBe.renewal.missing.includes('hosting'),
      'gerbang backend: hosting N/A tidak kurang');
    assert.strictEqual(naGatesBe.renewal.na.hosting, true, 'backend renewal.na.hosting');
    // Tanggal + N/A sekaligus ditolak.
    const naConflict = callPost({ action: 'adminSetRenewalDates', adminToken,
      projectId: convRes.project_id, hostingEndDate: '2027-12-20',
      renewalNa: { hosting: true } });
    assert.strictEqual(naConflict.ok, false, 'tanggal + N/A sekaligus ditolak');
    // Tanggal tercatat membatalkan N/A.
    const naClear = callPost({ action: 'adminSetRenewalDates', adminToken,
      projectId: convRes.project_id, hostingEndDate: '2027-12-20' });
    assert.strictEqual(naClear.ok, true, JSON.stringify(naClear));
    assert.strictEqual(naClear.renewal_na.hosting, undefined,
      'tanggal hosting membatalkan N/A');
    // Audit N/A tidak terlihat klien (backend + mock).
    const naAgain = callPost({ action: 'adminSetRenewalDates', adminToken,
      projectId: convRes.project_id, hostingEndDate: '',
      renewalNa: { hosting: true }, actor: 'Sigit' });
    assert.strictEqual(naAgain.ok, true, JSON.stringify(naAgain));
    const portalNa = callPost({ action: 'getPortalState',
      clientToken: clientToken });
    if (portalNa && portalNa.project_config) {
      assert.strictEqual(portalNa.project_config.renewal_na, undefined,
        'audit N/A tidak terlihat klien');
    }

    // Paritas mock: N/A hosting, konflik ditolak, gerbang bersih.
    const mNa = await MockApi.apiCall('adminSetRenewalDates',
      { adminToken: aTok, projectId: 'PRJ-M-EDEL', hostingEndDate: '',
        renewalNa: { hosting: true }, actor: 'Sigit' }, 'POST');
    assert.strictEqual(mNa.ok, true, JSON.stringify(mNa));
    assert(mNa.renewal_na.hosting && mNa.renewal_na.hosting.by === 'Sigit',
      'mock audit N/A');
    const mNaConflict = await MockApi.apiCall('adminSetRenewalDates',
      { adminToken: aTok, projectId: 'PRJ-M-EDEL', hostingEndDate: '2027-12-20',
        renewalNa: { hosting: true } }, 'POST');
    assert.strictEqual(mNaConflict.ok, false, 'mock tanggal + N/A ditolak');
    const mNaGates = await MockApi.apiCall('adminEvaluateStageGates',
      { adminToken: aTok, projectId: 'PRJ-M-EDEL' }, 'POST');
    assert(!mNaGates.stage_gates.renewal.missing.includes('hosting'),
      'mock gerbang hosting N/A tidak kurang');
    const mPortalNa = await MockApi.apiCall('getPortalState',
      { clientToken: vRes.clientToken }, 'POST');
    assert.strictEqual(mPortalNa.project_config.renewal_na, undefined,
      'mock audit N/A tidak terlihat klien');

    // Statis UI N/A.
    const dev4 = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    ['data-kerja-renewal-na', 'Tidak berlaku (tanpa tanggal akhir)',
     'Ditandai tidak berlaku oleh', 'renewalNa'].forEach(needle =>
      assert(dev4.includes(needle), 'UI N/A: ' + needle));
    const css4 = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
    assert(css4.includes('.kerja-renewal-na'), 'CSS toggle N/A');
    passed += 1;
  }


  {
    // Audit Edelweiss 20 Des 17:19-17:27 (r173/r130) — ulangi tiga
    // celah yang membuat proyek nyangkut diam-diam:
    // 1) summary v3 + onesheet v2 auto-generated sesudah paket final
    //    disiapkan, paket tetap v2/v1 tanpa laporan;
    // 2) review uat/golive/bast PENDING_REVIEW sejak 11:15 tidak
    //    terlihat padahal milestone DONE + dokumen FINAL;
    // 3) invoice BELUM LUNAS versi lama tetap link_view +
    //    superseded_by 0 sesudah versi LUNAS baru terbit.
    const U5 = mSb.window.AgencyHubUtils;
    const mk5 = (kind, version, extra) => Object.assign({
      id: 'edel-' + kind + '-v' + version, kind, version, title: kind,
      file_name: kind + '-v' + version + '.pdf',
      drive_file_id: 'edel-file-' + kind + '-v' + version,
      drive_url: 'https://drive.google.com/file/d/edel-' + kind + '/view',
      sharing: 'link_view', pending_resend: false, status_label: 'FINAL'
    }, extra || {});
    const edelProj = {
      project_id: 'PRJ-EDEL-REPLAY', client_name: 'Edelweiss',
      active_pages: { uat: true, golive: true, bast: true },
      milestones: { urls: { live: 'https://croosfaithdevotion.com' }, phases: [
        { title: 'UAT', page_key: 'uat', status: 'DONE', enabled: true },
        { title: 'Go-Live', page_key: 'golive', status: 'DONE', enabled: true },
        { title: 'Serah Terima', page_key: 'bast', status: 'DONE', enabled: true } ] },
      review_status: {
        uat: { status: 'PENDING_REVIEW', reviewed_at: '' },
        golive: { status: 'PENDING_REVIEW', reviewed_at: '' },
        bast: { status: 'PENDING_REVIEW', reviewed_at: '' } },
      project_config: {
        family: 'web', warranty_end_date: '2027-01-20',
        generated_documents: [
          mk5('proposal', 1), mk5('sla', 1), mk5('bast', 1), mk5('uat', 1),
          mk5('summary', 2), mk5('summary', 3, { auto_generated: true }),
          mk5('onesheet', 1), mk5('onesheet', 2, { auto_generated: true }),
          mk5('invoice', 3, { invoice_no: 'INV-EDEL-2', status_label: 'LUNAS' }),
          mk5('kwitansi', 1, { invoice_no: 'INV-EDEL-2', status_label: 'LUNAS' })
        ],
        document_handover: { status: 'prepared', sharing: 'link_view',
          folder_url: 'https://drive.google.com/drive/folders/edel-final',
          prepared_at: '2026-12-20 17:08:00',
          documents: [
            { kind: 'proposal', invoice_no: '', version: 1 },
            { kind: 'sla', invoice_no: '', version: 1 },
            { kind: 'bast', invoice_no: '', version: 1 },
            { kind: 'uat', invoice_no: '', version: 1 },
            { kind: 'summary', invoice_no: '', version: 2 },
            { kind: 'onesheet', invoice_no: '', version: 1 },
            { kind: 'invoice', invoice_no: 'INV-EDEL-2', version: 3 },
            { kind: 'kwitansi', invoice_no: 'INV-EDEL-2', version: 1 }
          ] }
      } };
    const edelInvoices = [{ invoice_no: 'INV-EDEL-2', status: 'PAID', issue_date: '2026-12-15' }];
    const edelQ = U5.evaluateWorkQueue({
      project: edelProj, invoices: edelInvoices, submissions: [] });
    const staleItem = edelQ.dev.find(d => d.code === 'final_package_stale');
    assert(staleItem && staleItem.action === 'final_sync',
      'folder final basi tertangkap antrean: ' + JSON.stringify(edelQ.dev.map(d => d.code)));
    assert(/summary di paket v2, terbaru v3/.test(staleItem.text_id),
      'basi summary v2 vs v3 persis: ' + staleItem.text_id);
    assert(/onesheet di paket v1, terbaru v2/.test(staleItem.text_id),
      'basi onesheet v1 vs v2 persis: ' + staleItem.text_id);
    ['uat', 'golive', 'bast'].forEach(page => {
      const item = edelQ.dev.find(d => d.code === 'submission_review' && d.page === page);
      assert(item, 'review ' + page + ' PENDING_REVIEW tampil di Menunggu Lo');
      assert.strictEqual(item.action, 'review_approve', 'aksi Setujui langsung ' + page);
      assert.strictEqual(item.inconsistent, true, 'inkonsistensi DONE vs pending ' + page);
      assert(/PENDING_REVIEW/.test(item.text_id) && /DONE/.test(item.text_id),
        'teks inkonsistensi ' + page);
    });
    const edelGates = U5.evaluateStageGates({
      project: edelProj, invoices: edelInvoices, submissions: [] });
    assert.strictEqual(edelGates.handover.package_fresh, false,
      'gerbang: paket basi tidak segar');
    assert.strictEqual(
      edelGates.review_inconsistencies.map(x => x.page).sort().join(','),
      'bast,golive,uat',
      'gerbang menandai inkonsistensi review DONE vs PENDING_REVIEW');
    assert(edelGates.stages.every(stg => stg.review_pending),
      'tiap tahap DONE berflag review_pending');

    // Backend: versi dokumen baru menyinkronkan paket final di aksi
    // generate yang sama (salinan folder + daftar), tanpa percobaan
    // frontend terpisah.
    const ovEdel = callPost({ action: 'adminGetOverview', adminToken });
    const projEdel = ovEdel.projects.find(x => x.project_id === convRes.project_id);
    const hoBefore = projEdel.project_config.document_handover;
    assert(hoBefore && hoBefore.folder_id, 'paket final contoh ada');
    const folderBefore = registry.folders[hoBefore.folder_id];
    const filesBefore = folderBefore.files.filter(f => !f.trashed).length;
    const summaryBefore = hoBefore.documents.find(d => d.kind === 'summary');
    const genSummary5 = callPost({ action: 'adminGenerateDocumentPdf', adminToken,
      projectId: convRes.project_id, kind: 'summary', title: 'Ringkasan Progres',
      docNo: 'SA/RKP/001/XII/2026', filename: 'Ringkasan-Progres-EdelReplay',
      sharing: 'link_view',
      html: '<!doctype html><html><body><article class="print-doc">Ringkasan terbaru</article></body></html>',
      snapshot: { client_name: 'Klien Uji', has_stamp: true, status_label: 'FINAL' },
      standardVersion: 2,
      revisionReason: 'Auto-update setelah review (replay audit Edelweiss)' });
    assert.strictEqual(genSummary5.ok, true, JSON.stringify(genSummary5));
    assert.strictEqual(genSummary5.handover_synced, true,
      'paket final tersinkron di aksi generate: ' + JSON.stringify(genSummary5.handover_sync_warning));
    const pkgSummary5 = genSummary5.handover.documents.find(d => d.kind === 'summary');
    assert.strictEqual(pkgSummary5.version, genSummary5.document.version,
      'daftar paket menunjuk summary versi terbaru');
    assert(pkgSummary5.version > summaryBefore.version, 'versi paket naik');
    assert.strictEqual(folderBefore.files.filter(f => !f.trashed).length, filesBefore,
      'salinan lama diganti (trashed), bukan menumpuk');
    assert(folderBefore.files.some(f => f.trashed &&
      f.id === summaryBefore.copied_file_id), 'salinan summary lama di-trash');
    assert(folderBefore.files.some(f => f.name.includes('Ringkasan-Progres-EdelReplay')),
      'salinan folder final berisi file terbaru');
    assert(!genSummary5.handover.sync_pending.length, 'tidak ada sync_pending');
    assert(genSummary5.handover.history.some(h => h.event === 'auto_synced'),
      'riwayat auto_synced tercatat');
    // Versi summary lama: superseded + berbagi dicabut secara bawaan
    // (tanpa revokePrevious di payload).
    const oldSummary5 = genSummary5.generated_documents
      .filter(d => d.kind === 'summary' && d.version < genSummary5.document.version)
      .sort((a, b) => b.version - a.version)[0];
    assert.strictEqual(oldSummary5.superseded_by, genSummary5.document.version,
      'summary lama resmi digantikan');
    assert.strictEqual(oldSummary5.sharing, 'private',
      'berbagi summary lama dicabut secara bawaan');

    // Backend gap 3 persis: invoice versi lama BELUM LUNAS (tersimpan
    // hanya doc_no, tanpa invoice_no) lalu versi LUNAS baru terbit
    // tanpa revokePrevious -> lama superseded + private.
    const invEdel = (ovEdel.invoices || [])
      .find(i => i.project_id === convRes.project_id && i.status === 'PAID');
    assert(invEdel, 'invoice lunas contoh ada');
    const genInvOld = callPost({ action: 'adminGenerateDocumentPdf', adminToken,
      projectId: convRes.project_id, kind: 'invoice', title: 'Invoice',
      docNo: invEdel.invoice_no, filename: 'Invoice-EdelReplay',
      sharing: 'link_view',
      html: '<!doctype html><html><body><article class="print-doc">BELUM LUNAS</article></body></html>',
      statusLabel: 'BELUM LUNAS',
      revisionReason: 'Replay versi lama belum lunas', revokePrevious: false });
    assert.strictEqual(genInvOld.ok, true, JSON.stringify(genInvOld));
    const genInvNew = callPost({ action: 'adminGenerateDocumentPdf', adminToken,
      projectId: convRes.project_id, kind: 'invoice', title: 'Invoice',
      docNo: 'SA/INV/REPLAY/XII/2026', invoiceNo: invEdel.invoice_no,
      filename: 'Invoice-EdelReplay',
      sharing: 'link_view',
      html: '<!doctype html><html><body><article class="print-doc">LUNAS</article></body></html>',
      statusLabel: 'LUNAS',
      revisionReason: 'Replay versi lunas terbaru' });
    assert.strictEqual(genInvNew.ok, true, JSON.stringify(genInvNew));
    const oldInvDoc = genInvNew.generated_documents
      .find(d => d.id === genInvOld.document.id);
    assert.strictEqual(oldInvDoc.superseded_by, genInvNew.document.version,
      'invoice BELUM LUNAS lama resmi digantikan versi LUNAS');
    assert.strictEqual(oldInvDoc.sharing, 'private',
      'link invoice BELUM LUNAS lama dicabut secara bawaan');
    assert(genInvNew.revoked_versions.includes(genInvOld.document.version),
      'versi lama tercatat dicabut');
    assert.strictEqual(genInvNew.handover_synced, true,
      'paket final ikut tersinkron versi invoice terbaru');
    assert.strictEqual(
      genInvNew.handover.documents.find(d =>
        d.kind === 'invoice' && d.invoice_no === invEdel.invoice_no).version,
      genInvNew.document.version, 'paket menunjuk invoice LUNAS terbaru');

    // Backend gap 2: review PENDING pada tahap DONE terflag gerbang,
    // lalu persetujuan membersihkannya.
    const pendBast = callPost({ action: 'adminSetPageReview', adminToken,
      projectId: convRes.project_id, pageKey: 'uat',
      reviewStatus: 'PENDING_REVIEW', reviewNote: 'Replay audit Edelweiss' });
    assert.strictEqual(pendBast.ok, true, JSON.stringify(pendBast));
    const gatesPend = callPost({ action: 'adminEvaluateStageGates', adminToken,
      projectId: convRes.project_id }).stage_gates;
    assert(gatesPend.review_inconsistencies.some(x => x.page === 'uat'),
      'gerbang backend menandai uat DONE vs PENDING_REVIEW: ' +
        JSON.stringify(gatesPend.review_inconsistencies) + ' stages=' +
        JSON.stringify(gatesPend.stages.map(x => x.page_key + ':' + x.status + ':' + x.review_pending)));
    const apprBast = callPost({ action: 'adminSetPageReview', adminToken,
      projectId: convRes.project_id, pageKey: 'uat',
      reviewStatus: 'APPROVED', reviewNote: 'Disetujui dari Menunggu Lo (replay)' });
    assert.strictEqual(apprBast.ok, true, JSON.stringify(apprBast));
    const gatesAppr = callPost({ action: 'adminEvaluateStageGates', adminToken,
      projectId: convRes.project_id }).stage_gates;
    assert(!gatesAppr.review_inconsistencies.some(x => x.page === 'uat'),
      'persetujuan membersihkan inkonsistensi uat');

    // Paritas mock: sinkron paket + cabut bawaan.
    const mGen5 = await MockApi.apiCall('adminGenerateDocumentPdf', { adminToken: aTok,
      projectId: 'PRJ-M-EDEL', kind: 'summary', title: 'Ringkasan Progres',
      docNo: 'SA/RKP/001/XII/2026', filename: 'Ringkasan-Progres-MockReplay',
      sharing: 'link_view',
      html: '<article class="print-doc">Ringkasan mock terbaru</article>',
      revisionReason: 'Replay audit Edelweiss mock' }, 'POST');
    assert.strictEqual(mGen5.ok, true, JSON.stringify(mGen5));
    if (mGen5.handover) {
      assert.strictEqual(mGen5.handover_synced, true, 'mock paket tersinkron');
      assert.strictEqual(
        mGen5.handover.documents.find(d => d.kind === 'summary').version,
        mGen5.document.version, 'mock daftar paket versi terbaru');
    }
    const mOldSummary = mGen5.generated_documents
      .filter(d => d.kind === 'summary' && d.version < mGen5.document.version)
      .sort((a, b) => b.version - a.version)[0];
    if (mOldSummary) {
      assert.strictEqual(mOldSummary.superseded_by, mGen5.document.version,
        'mock summary lama digantikan');
      assert.strictEqual(mOldSummary.sharing, 'private',
        'mock berbagi lama dicabut bawaan');
    }

    // Statis UI: tombol Setujui Review + render antrean pasca auto-update.
    const dev5 = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    ['data-kerja-review-approve', 'handleKerjaReviewApprove', 'Setujui Review',
     'handover_synced'].forEach(needle =>
      assert(dev5.includes(needle), 'UI replay Edelweiss: ' + needle));
    passed += 1;
  }

  {
    // Fase 4 standar dokumen (r174/r131, rencana 6 + uji 11-16):
    // satu sistem desain 8 jenis ID/EN, glosarium satu tabel,
    // terbilang total semua dokumen bernominal, gerbang BAST/UAT
    // FINAL, checklist legal, versi templat tercatat.
    const noop4 = () => {};
    const ls4 = {};
    const win4 = {
      location: { search: '?api=mock', href: 'http://127.0.0.1/?api=mock', origin: 'http://127.0.0.1', pathname: '/' },
      addEventListener: noop4, dispatchEvent: noop4, navigator: { language: 'id-ID' },
      sessionStorage: { getItem: k => ls4[k] || null, setItem: (k, v) => { ls4[k] = String(v); }, removeItem: k => { delete ls4[k]; } },
      localStorage: { getItem: k => ls4[k] || null, setItem: (k, v) => { ls4[k] = String(v); }, removeItem: k => { delete ls4[k]; } },
      URL, URLSearchParams
    };
    win4.window = win4;
    win4.document = { documentElement: { lang: 'id' }, getElementById: () => null,
      querySelector: () => null, querySelectorAll: () => [], addEventListener: noop4,
      createElement: () => ({ classList: { add: noop4, remove: noop4, toggle: noop4 }, setAttribute: noop4, style: {} }) };
    const sb4 = vm.createContext({ window: win4, document: win4.document, navigator: win4.navigator,
      sessionStorage: win4.sessionStorage, localStorage: win4.localStorage,
      URL, URLSearchParams, AbortController, TextEncoder,
      CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
      console, setTimeout, clearTimeout, crypto: require('crypto').webcrypto });
    ['config.js', 'currency.js', 'i18n.js', 'ui-utils.js', 'api.js'].forEach((fname) => {
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', fname), 'utf8'), sb4, { filename: fname });
    });
    const U4 = sb4.window.AgencyHubUtils;
    assert.strictEqual(U4.DOC_STANDARD_VERSION, 3, 'standard v3');
    assert(U4.DOC_TEMPLATE_VERSION.includes('v5'), 'template version');
    // Terbilang EN kata, bukan angka; ID tetap.
    assert.strictEqual(U4.amountInWordsEn(2500000), 'Two million five hundred thousand rupiah');
    assert.strictEqual(U4.amountInWordsEn(1000001), 'One million one rupiah');
    assert.strictEqual(U4.amountInWordsEn(0), 'Zero rupiah');
    assert.strictEqual(U4.terbilangAmount(1500000, true), 'One million five hundred thousand rupiah');
    assert.strictEqual(U4.terbilangAmount(1500000, false), 'Satu juta lima ratus ribu rupiah');

    const model4 = {
      project_id: 'PRJ-202612-099', client_name: 'PT Contoh Klien Dengan Nama Sangat Panjang Sekali',
      brand_name: 'Brand Contoh Panjang', client_email: 'klien@example.com',
      commercial: { sow_number: 'SOW/099', package_price: 'Rp 12.500.000',
        dp_percent: 'DP 50% / Pelunasan 50%', timeline_note: '21 hari kerja',
        developer_contact: '6281200000000' },
      project_config: {
        in_scope: ['Website'], out_scope: ['Iklan'],
        deliverables: [{ code: 'D1', name: 'Website' }], shared_deliverables: [],
        checklists: { bast: ['Akses diserahkan', 'Garansi 30 hari'],
          uat_design: [{ id: 'U1', label: 'Tampilan' }],
          uat_cases: [{ id: 'C1', label: 'Form' }, { id: 'C2', label: 'Login' }] },
        warranty_end_date: '2027-01-20'
      },
      milestones: { urls: { live: 'https://contoh.example.com' },
        phases: [{ phase: 'Fase 1', title: 'Desain', status: 'DONE', target_date: '2026-12-20', enabled: true }] },
      latest_states: {
        proposal: { payload: { picName: 'Klien', picRole: 'Owner', agreed: true, signatureTypedName: 'Klien' } },
        bast: { payload: { receiverName: 'Klien', receiverRole: 'Owner', checks: [true, true], signatureTypedName: 'Klien' } },
        uat: { payload: { testerName: 'Klien', design: [{ id: 'U1', status: 'PASS' }],
          cases: [{ id: 'C1', status: 'PASS' }, { id: 'C2', status: 'PASS' }], signatureTypedName: 'Klien' } }
      },
      invoices: [{ invoice_no: 'INV-099-2', title: 'Pelunasan', status: 'UNPAID',
        issue_date: '2026-12-20', due_date: '2026-12-27', items: [{ description: 'Sisa', qty: 1, unit_price: 6250000 }],
        subtotal: 6250000, discount: 0, tax_pct: 0, grand_total: 6250000 }],
      invoice: { invoice_no: 'INV-099-1', title: 'DP', status: 'PAID',
        issue_date: '2026-12-13', due_date: '2026-12-20', paid_at: '2026-12-14',
        items: [{ description: 'DP', qty: 1, unit_price: 6250000 }],
        subtotal: 6250000, discount: 0, tax_pct: 0, grand_total: 6250000 },
      developer_bank: { bank: 'BCA', account_no: '123', holder_name: 'Sigit Adi Irianto' },
      generated_at: '2026-12-20T02:00:00Z'
    };
    const kinds4 = ['proposal', 'invoice', 'kwitansi', 'sla', 'bast', 'summary', 'onesheet', 'uat'];
    kinds4.forEach(kind => {
      [false, true].forEach(en => {
        const d = U4.buildPrintDocument(kind, Object.assign({}, model4, { en }));
        const tag = kind + (en ? ' EN' : ' ID');
        // Urutan blok tetap: kop -> identitas -> isi -> tanda tangan -> QR -> Tentang -> footer.
        const order = ['print-doc-head', 'print-doc-identity', 'print-doc-signatures',
          'print-doc-verify', 'print-doc-about', 'print-doc-footer']
          .map(c => d.html.indexOf(c));
        assert(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), tag + ' block order');
        assert(d.html.includes('print-doc-stamp'), tag + ' status stamp same position');
        assert(d.html.includes('data-template-version="' + U4.DOC_TEMPLATE_VERSION + '"'), tag + ' template version attr');
        assert(d.html.includes(U4.DOC_TEMPLATE_VERSION), tag + ' template version footer');
        assert.strictEqual(d.templateVersion, U4.DOC_TEMPLATE_VERSION, tag + ' templateVersion return');
        // Identitas urutan tetap: nomor, tanggal, klien, brand, proyek, PIC, status.
        const idHtml = d.html.split('<section class="print-doc-identity">')[1].split('</section>')[0];
        const labels = en ? ['Document No.', 'Date', 'Client', 'Brand / Project', 'Project', 'Person in Charge', 'Status']
          : ['Nomor Dokumen', 'Tanggal', 'Klien', 'Brand / Proyek', 'Proyek', 'Penanggung Jawab', 'Status'];
        const pos = labels.map(l => idHtml.indexOf('>' + l + '<'));
        assert(pos.every((v, i) => v >= 0 && (i === 0 || v > pos[i - 1])), tag + ' identity order ' + pos.join(','));
        // Nomor halaman x/y + footer per halaman di standalone.
        assert(d.standaloneHtml.includes('counter(page)') && d.standaloneHtml.includes('counter(pages)'),
          tag + ' page x/y');
        assert(d.standaloneHtml.includes('@bottom-left'), tag + ' per-page footer');
        assert(d.standaloneHtml.includes('agency-template-version'), tag + ' template meta');
        assert(!d.standaloneHtml.includes('@media (max-width'), tag + ' no viewport-adaptive css');
        assert(d.standaloneHtml.includes('table-header-group'), tag + ' thead repeat');
        assert(!/<h2>[^<]*<\/h2>\s*<h2>/.test(d.html), tag + ' no double heading');
      });
    });
    // Terbilang total akhir satu baris miring: proposal/invoice/kwitansi/summary, ID+EN.
    const prop4 = U4.buildPrintDocument('proposal', model4);
    assert(prop4.html.includes('print-doc-terbilang') &&
      prop4.html.includes('Dua belas juta lima ratus ribu rupiah'), 'proposal terbilang ID');
    const prop4en = U4.buildPrintDocument('proposal', Object.assign({}, model4, { en: true }));
    assert(prop4en.html.includes('Twelve million five hundred thousand rupiah'), 'proposal terbilang EN words');
    const inv4en = U4.buildPrintDocument('invoice', Object.assign({}, model4, { en: true }));
    assert(inv4en.html.includes('Six million two hundred fifty thousand rupiah'), 'invoice terbilang EN');
    assert.strictEqual((inv4en.html.match(/print-doc-terbilang/g) || []).length, 1, 'invoice one terbilang line');
    const kw4 = U4.buildPrintDocument('kwitansi', model4);
    assert.strictEqual((kw4.html.match(/Enam juta dua ratus lima puluh ribu rupiah/g) || []).length, 1,
      'kwitansi terbilang exactly once');
    const sum4 = U4.buildPrintDocument('summary', model4);
    assert(sum4.html.includes('Terbilang sisa tagihan') &&
      sum4.html.includes('Enam juta dua ratus lima puluh ribu rupiah'), 'summary terbilang sisa');
    assert(!inv4en.html.includes('In Words</th><td>Rp'), 'EN terbilang not duplicate amount');

    // Gerbang fase 4: BAST/UAT FINAL ditolak, DRAF jujur boleh (uji 13).
    const proj4 = { project_id: 'PRJ-202612-099', client_name: 'Klien',
      commercial: model4.commercial, project_config: model4.project_config,
      milestones: model4.milestones, latest_states: JSON.parse(JSON.stringify(model4.latest_states)) };
    proj4.latest_states.bast.payload.receiverName = '';
    proj4.latest_states.bast.payload.checks = [true, false];
    const gateBast = U4.evaluateDocumentGate({ kind: 'bast', project: proj4,
      doc: { statusLabel: 'FINAL' }, requireFinal: true });
    assert(gateBast.errors.some(e => e.code === 'bast_final_incomplete'), 'BAST final incomplete blocked');
    assert.strictEqual(gateBast.can_issue, false, 'BAST final cannot issue');
    const gateBastDraft = U4.evaluateDocumentGate({ kind: 'bast', project: proj4,
      doc: { statusLabel: 'DRAFT' } });
    assert(!gateBastDraft.errors.some(e => e.code === 'bast_final_incomplete'), 'BAST draft allowed');
    assert(gateBastDraft.warnings.length > 0, 'BAST draft yellow warnings');
    assert(gateBastDraft.checklist.some(c => c.code === 'receiver' && !c.ok), 'checklist receiver missing');
    proj4.latest_states.uat.payload.cases = [{ id: 'C1', status: 'PASS' }, { id: 'C2', status: 'FAIL' }];
    const gateUat = U4.evaluateDocumentGate({ kind: 'uat', project: proj4,
      doc: { statusLabel: 'FINAL' }, requireFinal: true });
    assert(gateUat.errors.some(e => e.code === 'uat_not_all_pass'), 'UAT final non-PASS blocked');
    const uatDraftDoc = U4.buildPrintDocument('uat', Object.assign({}, model4, {
      latest_states: proj4.latest_states }));
    assert.strictEqual(uatDraftDoc.watermark, 'DRAFT', 'UAT non-PASS honest DRAFT');
    assert(uatDraftDoc.html.includes('belum dinyatakan diterima'), 'UAT draft statement honest');
    // Urutan tanggal kuning + checklist legal invoice.
    const gateDates = U4.evaluateDocumentGate({ kind: 'invoice',
      project: Object.assign({}, proj4, { developer_bank: model4.developer_bank }),
      invoice: { invoice_no: 'INV-X', status: 'UNPAID', issue_date: '2026-12-20',
        due_date: '2026-12-19', items: [{ description: 'A', qty: 1, unit_price: 1000 }],
        grand_total: 1000 }, doc: { statusLabel: 'BELUM LUNAS' } });
    assert(gateDates.warnings.some(w => w.code === 'due_before_issue'), 'due before issue yellow');
    assert(gateDates.checklist.some(c => c.code === 'bank'), 'invoice checklist bank');
    assert.strictEqual(gateDates.template_version, U4.DOC_TEMPLATE_VERSION, 'gate template version');
    assert.strictEqual(gateDates.snapshot.template_version, U4.DOC_TEMPLATE_VERSION, 'snapshot template version');

    // Backend + mock: metadata versi templat + alasan override tercatat,
    // BAST FINAL tanpa syarat ditolak server (uji 11/13/15).
    const backend4 = fs.readFileSync(path.join(ROOT, 'backend', 'agency-hub-backend.gs'), 'utf8');
    assert(backend4.includes('template_version') && backend4.includes('gate_override'),
      'backend stores template version + override');
    assert(backend4.includes('BAST FINAL ditolak') && backend4.includes('UAT FINAL ditolak'),
      'backend BAST/UAT final gate');
    const api4 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'api.js'), 'utf8');
    assert(api4.includes('template_version') && api4.includes('BAST FINAL ditolak'),
      'mock parity template + gate');
    const ui4 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'ui-utils.js'), 'utf8');
    assert(ui4.includes('const DOC_GLOSSARY = {'), 'single glossary label table');
    const dev4 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'dev-workspace.js'), 'utf8');
    assert(dev4.includes('Checklist valid/legal dokumen') && dev4.includes('gateOverrideReason'),
      'preview checklist + override reason wired');
    const css4 = fs.readFileSync(path.join(ROOT, 'assets', 'styles.css'), 'utf8');
    assert(css4.includes('.print-doc-terbilang') && css4.includes('counter(pages)'),
      'css terbilang + page numbers');
    passed += 1;
  }

  {
    // Fase 5 portal simple + notifikasi (r175/r132, rencana 7+8,
    // uji penerimaan 7, 19, 20, 22, 27, 30).
    const noop5 = () => {};
    const ls5 = {};
    const win5 = {
      location: { search: '?api=mock', href: 'http://127.0.0.1/?api=mock', origin: 'http://127.0.0.1', pathname: '/' },
      addEventListener: noop5, dispatchEvent: noop5, navigator: { language: 'id-ID' },
      sessionStorage: { getItem: k => ls5[k] || null, setItem: (k, v) => { ls5[k] = String(v); }, removeItem: k => { delete ls5[k]; } },
      localStorage: { getItem: k => ls5[k] || null, setItem: (k, v) => { ls5[k] = String(v); }, removeItem: k => { delete ls5[k]; } },
      URL, URLSearchParams
    };
    win5.window = win5;
    win5.document = { documentElement: { lang: 'id' }, getElementById: () => null,
      querySelector: () => null, querySelectorAll: () => [], addEventListener: noop5,
      createElement: () => ({ classList: { add: noop5, remove: noop5, toggle: noop5 }, setAttribute: noop5, style: {} }) };
    const sb5 = vm.createContext({ window: win5, document: win5.document, navigator: win5.navigator,
      sessionStorage: win5.sessionStorage, localStorage: win5.localStorage,
      URL, URLSearchParams, AbortController, TextEncoder,
      CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
      console, setTimeout, clearTimeout, crypto: require('crypto').webcrypto });
    ['config.js', 'currency.js', 'i18n.js', 'ui-utils.js', 'api.js'].forEach((fname) => {
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', fname), 'utf8'), sb5, { filename: fname });
    });
    const U5 = sb5.window.AgencyHubUtils;
    const Mock5 = sb5.window.AgencyHubApi;

    // Uji 22: prioritas link portal tindakan > progres > final.
    const landA5 = U5.resolvePortalLanding({ actionPages: ['bast'], allDone: true, currentPage: 'uat' });
    assert.strictEqual(landA5.page, 'bast', 'landing action first');
    assert.strictEqual(landA5.reason, 'action');
    const landP5 = U5.resolvePortalLanding({ actionPages: [], currentPage: 'data', latestPage: 'proposal' });
    assert.strictEqual(landP5.page, 'data', 'landing running progress');
    const landF5 = U5.resolvePortalLanding({ actionPages: [], allDone: true, currentPage: 'bast' });
    assert.strictEqual(landF5.page, 'dokumen', 'landing final summary');
    assert.strictEqual(landF5.reason, 'final');
    // Uji 7: peta perjalanan selesai/sekarang/terkunci + alasan.
    const journey5 = U5.buildJourneyMap([
      { key: 'proposal', title: 'Proposal', done: true },
      { key: 'invoice', title: 'Tagihan', current: true },
      { key: 'golive', title: 'Go-Live' },
      { key: 'bast', title: 'Serah Terima' }
    ], { unpaid: true });
    assert.deepStrictEqual(Array.from(journey5.map(x => x.state)),
      ['done', 'current', 'upcoming'], 'journey human summary states');
    assert.deepStrictEqual(Array.from(journey5.map(x => x.label_id)),
      ['Selesai', 'Sedang dikerjakan', 'Menyusul'], 'journey human labels');
    assert.strictEqual(journey5[2].reason_id,
      'Menyusul setelah pembayaran diterima', 'journey upcoming reason');
    assert(!JSON.stringify(journey5).includes('Go-Live') &&
      !JSON.stringify(journey5).toLowerCase().includes('terkunci'),
      'journey no stage names or locked vocabulary');
    const journeyAllDone5 = U5.buildJourneyMap(
      [{ key: 'bast', title: 'Serah Terima', done: true }], {});
    assert.deepStrictEqual(Array.from(journeyAllDone5.map(x => x.state)),
      ['done'], 'journey all done only');
    // Uji 20: bahasa per proyek, bawaan ID, glosarium berpasangan.
    assert.strictEqual(U5.projectLanguageOf({ project_config: {} }), 'id', 'default ID');
    assert.strictEqual(U5.projectLanguageOf({ project_config: { project_language: 'en' } }), 'en');
    assert.strictEqual(U5.portalTerm('documents', true), 'Documents');
    assert.strictEqual(U5.portalTerm('documents', false), 'Dokumen');
    // Uji 27: renewal sebulan/7 hari, N/A dihormati, ack menghentikan,
    // khusus developer tanpa pesan klien.
    const inDays = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    const rem5 = U5.evaluateRenewalReminders([{
      project_id: 'PRJ-T5', client_name: 'Tes',
      project_config: { domain_end_date: inDays(20), hosting_end_date: '',
        warranty_end_date: inDays(5),
        renewal_na: { hosting: { by: 'Sigit', at: '2026-12-20' } },
        renewal_updated_by: 'Sigit', renewal_updated_at: '2026-12-20' }
    }]);
    assert.strictEqual(rem5.length, 2, 'renewal month+week, NA skipped');
    assert.strictEqual(rem5[0].level, 'week');
    assert(rem5.every(r => r.developer_only && r.client_message === false && r.source.includes('Sigit')),
      'renewal developer only with source');
    const remAck5 = U5.evaluateRenewalReminders([{
      project_id: 'PRJ-T5',
      project_config: { domain_end_date: inDays(20),
        renewal_ack: { domain: { end_date: inDays(20), by: 'Sigit', at: 'x' } } }
    }]);
    assert.strictEqual(remAck5.length, 0, 'renewal ack stops reminder');
    const queue5 = U5.evaluateWorkQueue({
      project: { project_id: 'PRJ-T5', project_config: {
        domain_end_date: inDays(10), generated_documents: [] },
        milestones: { phases: [] }, review_status: {} },
      invoices: [], submissions: [] });
    assert(queue5.dev.some(x => x.code === 'renewal_domain_reminder'),
      'renewal surfaces in Menunggu Lo');
    // Uji 19: notifikasi langsung + rangkuman sore diam bila tak berubah.
    const ev5 = U5.notificationEventModel('payment_received',
      { project_id: 'PRJ-T5', client_name: 'Tes' }, { invoice_no: 'INV-5' });
    assert(ev5.immediate && ev5.next_step_id.includes('kwitansi') &&
      ev5.preview_link.includes('tab=kerja') && ev5.preview_link.includes('PRJ-T5'),
      'payment event next step + preview link');
    const morning5 = U5.evaluateNotificationSummary({
      period: 'morning', queue: [{ code: 'review_pending', project_id: 'PRJ-T5', kind: 'uat' }] });
    assert.strictEqual(morning5.send, true, 'morning summary sends');
    const eveningSame5 = U5.evaluateNotificationSummary({
      period: 'evening', queue: [{ code: 'review_pending', project_id: 'PRJ-T5', kind: 'uat' }],
      morningFingerprint: morning5.fingerprint });
    assert.strictEqual(eveningSame5.send, false, 'evening silent when unchanged');
    const eveningOld5 = U5.evaluateNotificationSummary({
      period: 'evening',
      queue: [{ code: 'review_pending', project_id: 'PRJ-T5', kind: 'uat',
        since: new Date(Date.now() - 2 * 86400000).toISOString() }],
      morningFingerprint: morning5.fingerprint });
    assert.strictEqual(eveningOld5.send, true, 'evening sends when waiting >1 day');
    // Uji 30: mode libur jujur, non-mendesak ditahan, urgensi tetap
    // langsung secara bawaan, berakhir otomatis.
    const hol5 = U5.holidayModeState({ until: inDays(3) });
    assert(hol5.active && hol5.hold_non_urgent && hol5.urgent_immediate &&
      hol5.notice_id.includes('Portal dan pembayaran tetap bisa dilakukan'),
      'holiday notice + urgent immediate');
    assert.strictEqual(U5.holidayModeState({ until: inDays(-1) }).active, false,
      'holiday auto-expires');
    const held5 = U5.evaluateNotificationSummary({
      period: 'morning', queue: [{ code: 'x', project_id: 'PRJ-T5' }],
      holiday: hol5, events: [ev5] });
    assert(held5.held && !held5.send && held5.urgent_events.length === 1,
      'holiday holds summary, urgent still immediate');

    // Backend: bahasa proyek, holiday, notifikasi pembayaran cair.
    const ov5 = callPost({ action: 'adminGetOverview', adminToken });
    assert.strictEqual(ov5.ok, true, JSON.stringify(ov5).slice(0, 200));
    assert(Array.isArray(ov5.developer_notifications) && ov5.holiday_mode &&
      Array.isArray(ov5.renewal_reminders) && ov5.notification_summary,
      'overview phase5 fields');
    const proj5 = (ov5.projects || [])[0];
    assert(proj5, 'backend project exists');
    const lang5 = callPost({ action: 'adminSetProjectLanguage', adminToken,
      projectId: proj5.project_id, language: 'en' });
    assert.strictEqual(lang5.project_language, 'en', 'backend set language EN');
    const langBack5 = callPost({ action: 'adminSetProjectLanguage', adminToken,
      projectId: proj5.project_id, language: 'id' });
    assert.strictEqual(langBack5.project_language, 'id', 'backend language restored ID');
    const holSet5 = callPost({ action: 'adminSetHolidayMode', adminToken,
      until: inDays(2), holdUrgent: false });
    assert(holSet5.holiday.active && holSet5.holiday.urgent_immediate,
      'backend holiday active');
    const holOff5 = callPost({ action: 'adminSetHolidayMode', adminToken, until: '' });
    assert.strictEqual(holOff5.holiday.active, false, 'backend holiday off');
    const inv5 = callPost({ action: 'adminSaveInvoice', adminToken, invoice: {
      project_id: proj5.project_id, title: 'Fase 5 tes notifikasi',
      items: [{ description: 'Tes', qty: 1, unit_price: 1000 }],
      status: 'UNPAID' } });
    assert.strictEqual(inv5.ok, true, JSON.stringify(inv5).slice(0, 200));
    const paid5 = callPost({ action: 'adminSaveInvoice', adminToken, invoice: {
      project_id: proj5.project_id, invoice_no: inv5.invoice_no,
      title: 'Fase 5 tes notifikasi',
      items: [{ description: 'Tes', qty: 1, unit_price: 1000 }],
      status: 'PAID' } });
    assert.strictEqual(paid5.ok, true, JSON.stringify(paid5).slice(0, 200));
    const notif5 = callPost({ action: 'adminGetNotifications', adminToken });
    const payEv5 = (notif5.notifications || []).find(n =>
      n.type === 'payment_received' && n.invoice_no === inv5.invoice_no);
    assert(payEv5 && payEv5.next_step_id.includes('kwitansi') &&
      payEv5.preview_link.includes('tab=kerja'),
      'backend payment notification recorded');
    const ack5 = callPost({ action: 'adminAckNotification', adminToken,
      notificationId: payEv5.id });
    assert(ack5.ok && ack5.notification.read_at, 'backend notification ack');

    // Mock paritas: proyek EN, portal bahasa EN + holiday, pembayaran.
    const setup5 = await Mock5.apiCall('adminSetupPassword',
      { password: 'AdminMockPassword95', agencyName: 'Studio Test' }, 'POST');
    const aTok5 = setup5.adminToken;
    await Mock5.apiCall('adminSaveProject', { adminToken: aTok5, project: {
      project_id: 'PRJ-M-P5', client_name: 'Mock Phase Five',
      blueprint_id: 'COMPANY_PROFILE', access_pin: '654321',
      commercial: { package_price: 'Rp 2.000.000' },
      active_pages: { kickoff: true, proposal: true, invoice: true, data: true },
      project_config: { project_language: 'en',
        domain_end_date: inDays(15), renewal_updated_by: 'Sigit' }
    } }, 'POST');
    await Mock5.apiCall('adminSetHolidayMode',
      { adminToken: aTok5, until: inDays(2) }, 'POST');
    const cli5 = await Mock5.apiCall('verifyClientPin',
      { accessToken: 'mock-phase-five', clientPin: '654321', includePortal: true }, 'POST');
    assert.strictEqual(cli5.ok, true, JSON.stringify(cli5).slice(0, 200));
    assert.strictEqual(cli5.portal.project_language, 'en', 'mock portal EN');
    assert(cli5.portal.holiday_mode.active &&
      cli5.portal.holiday_mode.notice_en.includes('portal and payments still work'),
      'mock portal holiday notice EN');
    assert(!cli5.portal.project_config.renewal_ack, 'mock dev fields filtered');
    const mInv5 = await Mock5.apiCall('adminSaveInvoice', { adminToken: aTok5,
      invoice: { project_id: 'PRJ-M-P5', title: 'Phase five',
        items: [{ description: 'Tes', qty: 1, unit_price: 1000 }],
        status: 'PAID' } }, 'POST');
    assert.strictEqual(mInv5.ok, true, JSON.stringify(mInv5).slice(0, 200));
    const mNotif5 = await Mock5.apiCall('adminGetNotifications',
      { adminToken: aTok5 }, 'POST');
    assert((mNotif5.notifications || []).some(n =>
      n.type === 'payment_received' && n.project_id === 'PRJ-M-P5'),
      'mock payment notification');
    assert(mNotif5.summary_morning.held === true,
      'mock summary held during holiday');
    const mOv5 = await Mock5.apiCall('adminGetOverview',
      { adminToken: aTok5 }, 'POST');
    assert((mOv5.renewal_reminders || []).some(r =>
      r.project_id === 'PRJ-M-P5' && r.kind === 'domain'),
      'mock renewal reminder in overview');
    const mAck5 = await Mock5.apiCall('adminAckRenewal',
      { adminToken: aTok5, projectId: 'PRJ-M-P5', kind: 'domain' }, 'POST');
    assert.strictEqual(mAck5.ok, true, 'mock renewal ack');
    await Mock5.apiCall('adminSetHolidayMode',
      { adminToken: aTok5, until: '' }, 'POST');

    // Statis UI portal simple + developer.
    const portal5 = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
    ['portal-home-wrap', 'your_action', 'renderPortalHome',
     'portalLandingPage', 'applyProjectLanguage', 'renderHolidayBanner',
     "'progres', 'dokumen', 'bantuan'", 'arsip hanya-baca']
      .forEach(needle => assert(portal5.includes(needle), 'portal UI: ' + needle));
    const html5 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    ['page-dokumen', 'page-bantuan', 'portal-home-wrap',
     'portal-holiday-banner', 'adm-new-project-language', 'conv-lead-language',
     '20261223r192'].forEach(needle =>
      assert(html5.includes(needle), 'html phase5: ' + needle));
    const dev5b = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    ['kerjaPhase5SectionHtml', 'adminSetHolidayMode', 'adminSetProjectLanguage',
     'data-kerja-notif-ack', 'data-kerja-renewal-ack',
     'U.projectLanguageOf(proj)'].forEach(needle =>
      assert(dev5b.includes(needle), 'dev UI phase5: ' + needle));
    const css5 = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
    assert(css5.includes('.portal-journey-item.is-upcoming') &&
      css5.includes('@media (max-width: 520px)'), 'portal css mobile');
    passed += 1;
  }


  {
    // Kirim ke Klien di tab Kerja (r176): opsi kirim yang dulu
    // terkubur di tab lama kini satu seksi; tidak ada kiriman WA
    // otomatis, portal/PIN lewat pratinjau pesan persis.
    const dev6 = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    const html6 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const css6 = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
    const sw6 = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    // Seksi + urutan: sesudah Menunggu Klien, sebelum fase 5.
    assert(dev6.includes('function kerjaSendSectionHtml(proj)'), 'kerja send section');
    const wrap6 = dev6.slice(dev6.indexOf("clientList + '</section>'"));
    assert(wrap6.indexOf('kerjaSendSectionHtml(proj)') >= 0 &&
      wrap6.indexOf('kerjaSendSectionHtml(proj)') < wrap6.indexOf('kerjaPhase5SectionHtml(proj)'),
      'send section after Menunggu Klien, before phase5');
    // Portal: salin + WA pratinjau; PIN: status/reset acak/manual/WA.
    ['kerja-portal-link', 'btn-kerja-send-portal-wa', 'handleKerjaPortalWa(false)',
     'btn-kerja-send-pin-wa', 'handleKerjaPortalWa(true)',
     'btn-kerja-reset-pin-random', 'btn-kerja-set-pin-manual',
     'kerja-client-pin', 'kerja-generated-pin', 'handleResetClientPin',
     "'adminResetClientPin'"].forEach(needle =>
      assert(dev6.includes(needle), 'kerja send portal/pin: ' + needle));
    // Pratinjau persis sebelum wa.me dibuka; tidak auto-send.
    const portalWa6 = dev6.slice(dev6.indexOf('function handleKerjaPortalWa'),
      dev6.indexOf('function handleResetClientPin'));
    assert(portalWa6.includes('U.openConfirmModal') &&
      portalWa6.indexOf('U.openConfirmModal') < portalWa6.indexOf('window.open(href'),
      'preview modal before wa.me opens');
    assert(portalWa6.includes('buildClientAccessOneLiner(proj, portalUrl, pinVal)'),
      'exact message previewed');
    assert(portalWa6.includes("sessionPlainPins[proj.project_id]"),
      'PIN WA only from session PIN');
    // Magic/approval: halaman+durasi+mode+wa-mode, buat/salin/cabut
    // memakai API lama; handler Kerja membaca proyek terpilih.
    ['kerja-magic-page', 'kerja-magic-validity', 'kerja-magic-mode',
     'kerja-magic-wa-mode', 'btn-kerja-create-magic', 'btn-kerja-revoke-magic',
     "'adminGenerateMagicLink'", "'adminRevokeMagicLink'",
     "'adminRestoreMagicLink'", 'sessionMagicLinks',
     "btn.id === 'btn-kerja-create-magic'",
     "btn.id === 'btn-kerja-revoke-magic'"].forEach(needle =>
      assert(dev6.includes(needle), 'kerja send magic: ' + needle));
    // Template WA persetujuan memakai builder yang sama dgn tab lama.
    assert(dev6.includes('function projectWaButtonsHtml(proj, includeEvent)'),
      'shared WA buttons builder');
    assert(dev6.includes('projectWaButtonsHtml(proj, false)'),
      'kerja WA buttons without event');
    assert(dev6.includes('projectWaButtonsHtml(proj, true)'),
      'old tab WA buttons keep event');
    ["waBtnFor('proposal_ready'", "waBtnFor('data_needed'",
     "waBtnFor('progress_milestone'", "waBtnFor('completion'"].forEach(needle =>
      assert(dev6.includes(needle), 'approval WA template: ' + needle));
    // Folder final: buka/salin/WA, mati jujur bila paket belum siap.
    assert(dev6.includes('data-handover-wa="1"') &&
      dev6.includes('Paket final belum siap'), 'final folder honest disabled');
    assert(dev6.includes('periksa, lalu kirim manual') ||
      dev6.includes('periksa pesan di WhatsApp, lalu kirim manual'),
      'manual-send note');
    // Dokumen + invoice per termin: Kirim WA + Salin Link.
    assert(dev6.includes("data-doc-wa=\"' + row.kind"), 'doc rows WA button');
    assert(dev6.includes('data-doc-wa="invoice" data-doc-invoice='),
      'invoice rows WA button with invoice no');
    assert(dev6.includes('data-doc-wa="kwitansi" data-doc-invoice='),
      'kwitansi rows WA button with invoice no');
    assert(dev6.includes('Salin Link Invoice') && dev6.includes('Salin Link Kwitansi'),
      'invoice/kwitansi copy link');
    assert(dev6.includes('kerjaDocDefFromButton(btn, \'data-doc-wa\')'),
      'doc WA handler resolves invoice def');
    // ID kontrol Kerja tidak bentrok dengan tab lama di index.html.
    ['kerja-portal-link', 'kerja-magic-page', 'kerja-magic-validity',
     'kerja-client-pin', 'btn-kerja-create-magic', 'btn-kerja-revoke-magic',
     'btn-kerja-send-portal-wa', 'btn-kerja-send-pin-wa'].forEach(id => {
      assert(!html6.includes('id="' + id + '"'), 'no duplicate id in index: ' + id);
      assert(dev6.split('id="' + id + '"').length === 2,
        'kerja id defined once: ' + id);
    });
    // Versi aset r176 + CSS pratinjau/blok kirim.
    assert(html6.includes('20261223r192') && !html6.includes('20261220r175'),
      'index r176');
    assert(sw6.includes('20261223r192') && !sw6.includes('20261220r175'), 'sw r176');
    assert(css6.includes('.kerja-send-block') &&
      css6.includes('#confirm-modal-desc { white-space: pre-wrap'),
      'send css + preview pre-wrap');
    passed += 1;
  }


  {
    // Notifikasi developer email + popup/badge (r176/r133, keputusan
    // Sigit 18:50 WIB): tanpa WA otomatis, email hanya ke developer.
    const backend6 = fs.readFileSync(path.join(ROOT, 'backend/agency-hub-backend.gs'), 'utf8');
    assert(backend6.includes("BACKEND_REVISION = '2026-12-23-r142'"), 'backend r135');
    ['sendDeveloperNotificationEmail_', 'sendDeveloperSummaryEmail_',
     'sendDeveloperMorningSummaryEmail', 'sendDeveloperEveningSummaryEmail',
     'installDeveloperNotificationTriggers', 'developer_email_and_in_app',
     'ALREADY_SENT_TODAY', 'renewal_emailed', 'HELD_HOLIDAY',
     'VIA_SUBMISSION_EMAIL'].forEach(needle =>
      assert(backend6.includes(needle), 'backend notif email: ' + needle));
    assert(!backend6.includes('existing_whatsapp_reporting'),
      'no WA auto delivery in backend');
    // Email pembayaran cair fase 5 terkirim ke developer saja.
    const payMail6 = sentEmails.filter(e =>
      String(e.subject || '').includes('Pembayaran cair'));
    assert(payMail6.length >= 1, 'payment developer email sent');
    assert(payMail6.every(e => !String(e.to || '').includes('example.id')),
      'payment email never to client');
    assert(payMail6.some(e => String(e.body || '').includes('tab=kerja') &&
      String(e.body || '').includes('Langkah berikutnya')),
      'payment email structured with next step + Kerja link');
    // Rangkuman manual developer: terkirim + tercatat anti-dobel.
    const mailBefore6 = sentEmails.length;
    const sum6 = callPost({ action: 'adminSendDeveloperSummaryEmail',
      adminToken, period: 'morning' });
    assert.strictEqual(sum6.status, 'SENT', JSON.stringify(sum6).slice(0, 200));
    assert(sentEmails.slice(mailBefore6).some(e =>
      String(e.subject || '').includes('Rangkuman pagi') &&
      String(e.body || '').includes('khusus developer')),
      'summary email to developer');
    // Pasang jadwal trigger pagi/sore + status di overview.
    const trig6 = callPost({ action: 'adminInstallNotificationTriggers', adminToken });
    assert.strictEqual(trig6.ok, true, JSON.stringify(trig6).slice(0, 200));
    assert(trig6.triggers.installed, 'triggers installed');
    const ov6 = callPost({ action: 'adminGetOverview', adminToken });
    assert(ov6.developer_notification_triggers &&
      ov6.developer_notification_triggers.installed,
      'overview trigger status');
    assert.strictEqual(ov6.notification_summary.delivery,
      'developer_email_and_in_app', 'summary delivery email+in-app');
    const payNotif6 = (ov6.developer_notifications || []).find(n =>
      n.type === 'payment_received');
    assert(payNotif6 && payNotif6.email_status === 'SENT',
      'payment notification email_status SENT');
    // Frontend: popup sekali per sesi + badge tab Kerja + tombol jadwal.
    const dev6b = fs.readFileSync(path.join(ROOT, 'assets/js/dev-workspace.js'), 'utf8');
    ['maybeShowDeveloperNotificationPopup', 'updateKerjaNotifBadge',
     'dev-kerja-notif-badge', 'btn-kerja-notif-triggers',
     'btn-kerja-notif-summary-now', 'adminInstallNotificationTriggers',
     'adminSendDeveloperSummaryEmail', 'Tanpa WhatsApp otomatis',
     'belum dibaca'].forEach(needle =>
      assert(dev6b.includes(needle), 'frontend notif: ' + needle));
    assert(!dev6b.includes('laporan WhatsApp'), 'no WA reporting text in UI');
    const html6b = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert(html6b.includes('id="dev-kerja-notif-badge"'), 'tab badge in index');
    const api6 = fs.readFileSync(path.join(ROOT, 'assets/js/api.js'), 'utf8');
    assert(api6.includes('developer_email_and_in_app') &&
      api6.includes('MOCK_NO_EMAIL') &&
      !api6.includes('existing_whatsapp_reporting'),
      'mock parity email delivery, no real mail');
    passed += 1;
  }


  {
    // r180: kontrol portal klien koheren. Tombol Hapus Draf Lokal
    // hilang (autosave browser urusan dapur), tahap selesai mengunci
    // checklist + kanvas tanda tangan + semua tombol ubah bersama,
    // backend membuka lagi tahap REVISION_NEEDED walau milestone DONE.
    const html180 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const portal180 = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
    const i18n180 = fs.readFileSync(path.join(ROOT, 'assets/js/i18n.js'), 'utf8');
    assert(!html180.includes('data-clear-local-draft'), 'tanpa tombol hapus draf lokal');
    assert(!html180.includes('Hapus Draf Lokal') && !portal180.includes('clearPageLocalDraft') &&
      !i18n180.includes('common.clear_draft'), 'tanpa label/handler draf lokal');
    assert(portal180.includes('Isian terakhir Anda dipulihkan otomatis') &&
      portal180.includes('Your last entries were restored automatically'),
      'autosave dijelaskan manusiawi ID/EN');
    ['CLIENT_MUTATING_SELECTORS', 'isClientPageReadOnly',
     'applyClientPageReadOnly', 'applyAllClientReadOnlyStates',
     "'[data-clear-sig]'", "'[data-sig-mode]'", "'[data-sig-resign]'",
     "'#btn-bast-check-all'", "'#btn-golive-check-all'",
     "'#btn-uat-pass-all'", "'[data-delete-server-draft]'",
     "canvas.style.pointerEvents = (readOnly && !(openRev && openRev.scope_part === 'signature')) ? 'none' : 'auto'",
     "sec.setAttribute('data-readonly'"].forEach(needle =>
      assert(portal180.includes(needle), 'read-only terpadu: ' + needle));
    assert(html180.includes('20261223r192'), 'aset r180');
    const css180 = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
    assert(css180.includes('.portal-page[data-readonly="1"] .sig-canvas'), 'kanvas redup saat hanya-baca');
    // Backend: selesai vs dibuka-revisi.
    const projDone = { review_status: { bast: { status: 'APPROVED' } },
      milestones: { phases: [{ page_key: 'bast', status: 'DONE', enabled: true }] } };
    assert.strictEqual(ctx.isCompletedStageOnServer_(projDone, 'bast'), true, 'BAST selesai terkunci backend');
    const projReopen = { review_status: { bast: { status: 'REVISION_NEEDED' } },
      milestones: { phases: [{ page_key: 'bast', status: 'DONE', enabled: true }] } };
    assert.strictEqual(ctx.isCompletedStageOnServer_(projReopen, 'bast'), false,
      'REVISION_NEEDED membuka lagi walau milestone DONE');
    const projMs = { review_status: {},
      milestones: { phases: [{ page_key: 'data', status: 'DONE', enabled: true }] } };
    assert.strictEqual(ctx.isCompletedStageOnServer_(projMs, 'data'), true, 'milestone DONE = selesai');
    assert(gsCode.includes("isCompletedStageOnServer_(project, 'data')") &&
      gsCode.includes("isCompletedStageOnServer_(project, 'revisi')"),
      'backend jaga unggah aset + daftar bersama tahap selesai');
    passed += 1;
  }


  {
    // r181: Minta Perubahan form modal rapi, bukan window.prompt.
    const html181 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const portal181 = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
    const css181 = fs.readFileSync(path.join(ROOT, 'assets/styles.css'), 'utf8');
    assert(html181.includes('id="change-request-modal"') &&
      html181.includes('id="change-request-what"') &&
      html181.includes('id="change-request-reason"') &&
      html181.includes('id="change-request-urgency"') &&
      html181.includes('id="change-request-confirm-step"') &&
      html181.includes('id="btn-change-request-back"'),
      'modal minta perubahan lengkap');
    assert(!portal181.includes('window.prompt('), 'tanpa window.prompt');
    assert(portal181.includes('openChangeRequestModal') &&
      portal181.includes('Apa yang perlu diubah?') &&
      portal181.includes('Alasan perubahan') &&
      portal181.includes('Urgensi (opsional)') &&
      portal181.includes('Periksa sekali lagi sebelum dikirim') &&
      portal181.includes("actionLabel: L.undo"),
      'label jelas + konfirmasi + urungkan');
    assert(css181.includes('.change-request-summary') &&
      css181.includes('.change-request-actions'),
      'gaya field-note minta perubahan');
    assert(gsCode.includes('handleClientCancelChangeRequest_') &&
      gsCode.includes("e.recorded_by === 'Klien' && e.decision === 'PENDING'"),
      'urungkan hanya permintaan sendiri yang menunggu');
    assert(html181.includes('20261223r192'), 'aset r181');
    passed += 1;
  }


  {
    // r182: revisi disetujui membuka bagian diminta saja.
    const portal182 = fs.readFileSync(path.join(ROOT, 'assets/js/client-portal.js'), 'utf8');
    const html182 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const ui182 = fs.readFileSync(path.join(ROOT, 'assets/js/ui-utils.js'), 'utf8');
    assert(html182.includes('id="change-request-scope"'), 'pilih bagian yang diubah');
    assert(portal182.includes('Revisi disetujui') &&
      portal182.includes('Isi sebelumnya (sebagai pembanding)') &&
      portal182.includes('belum disetujui') &&
      portal182.includes('revisionScopeOfEl(el) === openRev.scope_part'),
      'penanda revisi + pembanding + kunci cakupan UI');
    assert(gsCode.includes('enforceRevisionScope_') &&
      gsCode.includes('openRevisionForPage_') &&
      gsCode.includes("log[idx].revision_status = 'DONE'") &&
      gsCode.includes('client_change_requests'),
      'backend tegakkan cakupan + kunci ulang + status ke klien');
    assert(ui182.includes('doc_revision_pending'), 'dokumen terdampak masuk Siap Pratinjau');
    assert.strictEqual(ctx.enforceRevisionScope_({ company: 'A', notes: 'x' },
      { company: 'B', notes: 'x' }, 'identity'), '', 'dalam cakupan lolos');
    assert.strictEqual(ctx.enforceRevisionScope_({ company: 'A', notes: 'x' },
      { company: 'A', notes: 'y' }, 'identity'), 'notes', 'luar cakupan ditolak');
    passed += 1;
  }

  {
    // Audit cetak r185: satu builder, satu layout tetap A4 di semua
    // permukaan (pratinjau developer/klien, cetak browser, PDF Drive).
    const noop185 = () => {};
    const ls185 = {};
    const win185 = {
      location: { search: '', href: 'http://127.0.0.1/', origin: 'http://127.0.0.1', pathname: '/' },
      addEventListener: noop185, dispatchEvent: noop185, navigator: { language: 'id-ID' },
      sessionStorage: { getItem: k => ls185[k] || null, setItem: (k, v) => { ls185[k] = String(v); }, removeItem: k => { delete ls185[k]; } },
      localStorage: { getItem: k => ls185[k] || null, setItem: (k, v) => { ls185[k] = String(v); }, removeItem: k => { delete ls185[k]; } }
    };
    win185.window = win185;
    win185.document = { documentElement: { lang: 'id' }, getElementById: () => null,
      querySelector: () => null, querySelectorAll: () => [], addEventListener: noop185,
      createElement: () => ({ classList: { add: noop185, remove: noop185, toggle: noop185 }, setAttribute: noop185, style: {} }) };
    const sb185 = vm.createContext({ window: win185, document: win185.document, navigator: win185.navigator,
      sessionStorage: win185.sessionStorage, localStorage: win185.localStorage,
      URL, URLSearchParams, AbortController, TextEncoder,
      CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
      console, setTimeout, clearTimeout, crypto: require('crypto').webcrypto });
    ['config.js', 'currency.js', 'i18n.js', 'ui-utils.js', 'api.js'].forEach((fname) => {
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', fname), 'utf8'), sb185, { filename: fname });
    });
    const U185 = sb185.window.AgencyHubUtils;
    assert.strictEqual(U185.DOC_TEMPLATE_VERSION, 'v5-2026-12-20', 'template v5 watermark setengah halaman');
    const model185 = {
      project_id: 'PRJ-202612-099', client_name: 'PT Contoh Klien Panjang',
      brand_name: 'Brand Contoh', client_email: 'klien@example.com',
      commercial: { sow_number: 'SOW/099', package_price: 'Rp 12.500.000',
        dp_percent: 'DP 50% / Pelunasan 50%', timeline_note: '21 hari kerja',
        developer_contact: '6281200000000' },
      project_config: { in_scope: ['Website'], out_scope: ['Iklan'],
        deliverables: [{ code: 'D1', name: 'Website' }], shared_deliverables: [],
        checklists: { bast: ['Akses diserahkan'], uat_design: [{ id: 'U1', label: 'Tampilan' }],
          uat_cases: [{ id: 'C1', label: 'Form' }] }, warranty_end_date: '2027-01-20' },
      milestones: { urls: { live: 'https://contoh.example.com' },
        phases: [{ phase: 'Fase 1', title: 'Desain', status: 'DONE', target_date: '2026-12-20', enabled: true }] },
      latest_states: {
        proposal: { payload: { picName: 'Klien', picRole: 'Owner', agreed: true, signatureTypedName: 'Klien' } },
        bast: { payload: { receiverName: 'Klien', receiverRole: 'Owner', checks: [true], signatureTypedName: 'Klien' } },
        uat: { payload: { testerName: 'Klien', design: [{ id: 'U1', status: 'PASS' }],
          cases: [{ id: 'C1', status: 'PASS' }], signatureTypedName: 'Klien' } } },
      invoices: [],
      invoice: { invoice_no: 'INV-099-1', title: 'DP', status: 'PAID',
        issue_date: '2026-12-13', due_date: '2026-12-20', paid_at: '2026-12-14',
        items: [{ description: 'DP', qty: 1, unit_price: 6250000 }],
        subtotal: 6250000, discount: 0, tax_pct: 0, grand_total: 6250000 },
      developer_bank: { bank: 'BCA', account_no: '123', holder_name: 'Sigit Adi Irianto' },
      generated_at: '2026-12-20T02:00:00Z'
    };
    U185.PRINT_DOC_KINDS.forEach(kind => {
      [false, true].forEach(en => {
        const d = U185.buildPrintDocument(kind, Object.assign({}, model185, { en }));
        const tag = kind + (en ? ' EN' : ' ID');
        const html = d.standaloneHtml;
        assert(html.includes('@page{size:A4;margin:14mm 12mm 18mm;'), tag + ' @page A4 tetap');
        assert(html.includes('@bottom-left') && html.includes('counter(pages)'), tag + ' footer halaman');
        assert(!/@media \(max-width/.test(html), tag + ' tanpa media lebar layar');
        assert(!/[:\s(]\d+(\.\d+)?vw\b|clamp\(/.test(html), tag + ' tanpa unit viewport');
        assert(!html.includes('name="viewport"'), tag + ' tanpa meta viewport');
        assert(html.includes('.print-doc-watermark{position:absolute;top:122mm'), tag + ' watermark posisi tetap');
        assert(html.includes('font-size:96pt') && html.includes('.print-doc-watermark.wm-long{font-size:60pt'), tag + ' watermark setengah halaman proporsional');
        assert(/print-doc-watermark[^\"]*wm-(xl|lg|md|long)/.test(html), tag + ' kelas ukuran watermark');
        assert(html.includes('font-size:11pt') && html.includes('Arial,Helvetica,sans-serif'), tag + ' font tetap');
        assert(html.includes('table-header-group') && html.includes('page-break-inside:avoid'), tag + ' patah halaman aman');
        assert(html.includes('print-doc-stamp') && html.includes('print-doc-qr') &&
          html.includes('print-doc-sig-stamp'), tag + ' stempel status + QR + stempel TTD');
        // Pratinjau = standalone yang sama + lembar A4 layar saja;
        // CSS cetak di dalamnya tidak berubah.
        const prev = U185.printPreviewHtml(d);
        assert(prev.includes('width:210mm') && prev.includes('padding:14mm 12mm 18mm'),
          tag + ' pratinjau lembar A4');
        assert(prev.includes('@media screen{') && prev.includes('@page{size:A4'),
          tag + ' pratinjau mempertahankan CSS cetak');
        assert.strictEqual(prev.replace(/<style>@media screen\{[\s\S]*?<\/style>/, ''), html,
          tag + ' pratinjau identik standalone selain lembar layar');
      });
    });
    const ui185 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'ui-utils.js'), 'utf8');
    assert(ui185.includes('print-preview-frame') && ui185.includes('frame.srcdoc = printPreviewHtml(doc)'),
      'pratinjau iframe lembar A4');
    assert(ui185.includes('frame.contentWindow.print()'), 'cetak browser dari dokumen standalone');
    assert(!ui185.includes("sheetEl.innerHTML = warnHtml + doc.html"),
      'pratinjau tidak lagi HTML responsif modal');
    const css185 = fs.readFileSync(path.join(ROOT, 'assets', 'styles.css'), 'utf8');
    assert(!css185.includes('clamp(34px, 8.5vw'), 'watermark tanpa clamp vw');
    assert(css185.includes('.print-preview-viewport') && css185.includes('width: 210mm'),
      'css lembar A4 pratinjau');
    assert(css185.includes('@bottom-center { content: none; }'),
      'nomor halaman tidak dobel di cetak modal');
    const idx185 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert(idx185.includes('20261223r192'), 'aset r185');
    passed += 1;
  }


  // r190: paket panduan gratis + add-on berbayar pilihan klien.
  {
    const cfg190 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'config.js'), 'utf8');
    const ui190 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'ui-utils.js'), 'utf8');
    const dev190 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'dev-workspace.js'), 'utf8');
    const cli190 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'client-portal.js'), 'utf8');
    const idx190 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const be190 = fs.readFileSync(path.join(ROOT, 'backend', 'agency-hub-backend.gs'), 'utf8');
    ['workshop_online', 'workshop_offline', 'assistance', 'video_tutorials'].forEach(k => {
      assert(cfg190.includes(k) && be190.includes(k) && idx190.includes('adm-addon-price-' + k),
        'katalog+pengaturan add-on ' + k);
    });
    assert(idx190.includes('adm-addon-guide') && idx190.includes('Panduan dasar staff gratis'),
      'form developer panduan gratis');
    assert(dev190.includes('kerjaAddonSectionHtml') && dev190.includes('adminRegisterAttachment'),
      'panel Panduan & Add-on tab Kerja');
    assert(cli190.includes('renderClientAddonChoices') && cli190.includes('addon_selected'),
      'pilihan add-on portal klien');
    assert(ui190.includes('guide_attachment_missing') && ui190.includes('addonChecklistItems'),
      'antrean lampiran panduan + checklist menyesuaikan');
    assert(be190.includes('guide_infographic') && be190.includes('handleAdminRegisterAttachment_'),
      'lampiran resmi non-QR backend');
    assert(be190.includes('ADDON_PRICE_WORKSHOP_ONLINE') && !cfg190.includes('workshop_online: 1'),
      'harga add-on dari pengaturan, tidak ditanam');
    passed += 1;
  }

  // r191: atribusi sumber lead (layanan/UTM/host perujuk) frontend saja.
  {
    const intake191 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'intake.js'), 'utf8');
    const dev191 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'dev-workspace.js'), 'utf8');
    const app191 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'app.js'), 'utf8');
    const idx191 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const sw191 = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert(intake191.includes('source: captureLeadSource()'), 'payload.source terkirim');
    assert(dev191.includes('leadSourceHtml(p)') && dev191.includes('Sumber lead:'),
      'sumber lead tampil di detail developer');
    assert(app191.includes("'layanan'"), '?layanan bukan slug klien');
    assert(idx191.includes('20261223r192') && sw191.includes('20261223r192'), 'aset r191');
    // Fungsional: jalankan intake.js di VM dengan URL/perujuk contoh.
    const run191 = (search, referrer) => {
      const win = {
        location: { search, hostname: 'agency.sigitadi.id' },
        document: { referrer }
      };
      const ctx = vm.createContext({ window: win, URLSearchParams, URL, console });
      vm.runInContext(intake191, ctx);
      return win.AgencyHubIntake.captureLeadSource();
    };
    const src191 = run191(
      '?layanan=/Website-Company-Profile/&utm_source=linkedin&utm_medium=social&utm_campaign=desember',
      'https://sigitadi.id/website-company-profile?rahasia=1');
    assert(src191.layanan === 'website-company-profile', 'slug layanan bersih');
    assert(src191.utm_source === 'linkedin' && src191.utm_medium === 'social' &&
      src191.utm_campaign === 'desember', 'UTM tertangkap');
    assert(src191.referrer_host === 'sigitadi.id', 'host perujuk saja, tanpa path/query');
    const kosong191 = run191('', 'https://agency.sigitadi.id/?developer=1');
    assert(Object.keys(kosong191).length === 0, 'tanpa parameter & perujuk sendiri = kosong');
    const kotor191 = run191(
      '?layanan=' + encodeURIComponent('<script>alert(1)</script>') +
      '&utm_source=' + 'x'.repeat(200), 'bukan-url');
    assert(!kotor191.layanan, 'slug tidak sah dibuang');
    assert(kotor191.utm_source.length === 80, 'UTM dibatasi 80 karakter');
    assert(!kotor191.referrer_host, 'perujuk tidak sah dibuang');
    passed += 1;
  }


  // r192: blueprint/proyek kustom (builder perjalanan, dokumen,
  // rincian harga developer, intake publik vs internal, konversi).
  {
    const idx192 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const sw192 = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const dev192 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'dev-workspace.js'), 'utf8');
    const intake192 = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'intake.js'), 'utf8');
    assert(idx192.includes('20261223r192') && sw192.includes('20261223r192'), 'aset r192');
    ['bp-journey-enabled', 'bp-journey-stages', 'bp-journey-documents', 'bp-journey-pricing',
     'bp-journey-visibility', 'bp-journey-maintenance'].forEach(id => {
      assert(idx192.includes('id="' + id + '"'), 'builder field ' + id);
    });
    assert(dev192.includes('populateJourneyEditor') && dev192.includes('readJourneyEditor'), 'builder developer');
    assert(intake192.includes('cust.documents') && intake192.includes('blueprintVisibility'), 'intake journey + internal tersembunyi');
    assert(!/\\blo\\b|\\bgue\\b/i.test(idx192.slice(idx192.indexOf('Perjalanan Proyek Kustom'), idx192.indexOf('btn-save-blueprint'))),
      'builder tanpa lo/gue');

    const login192 = callPost({ action: 'adminLogin', password: 'EpochStrong!2026' });
    assert.strictEqual(login192.ok, true, 'login admin r192');
    const tok192 = login192.adminToken;
    const journey192 = {
      version: 1, visibility: 'public', family: 'generic', family_label: 'Kustom Uji',
      invoice_model: 'custom', invoice_label: 'DP sesuai proposal / pelunasan sebelum serah terima',
      stages: [
        { title: 'Pengajuan & Diskusi', page_key: 'kickoff', termin_badge: '', note: '' },
        { title: 'Proposal Kustom', page_key: 'proposal', termin_badge: '', note: '' },
        { title: 'DP Kustom', page_key: 'invoice', termin_badge: 'DP', note: '' },
        { title: 'Pengerjaan Kustom', page_key: 'revisi', termin_badge: '', note: '' },
        { title: 'Uji Coba Kustom', page_key: 'uat', termin_badge: '', note: '' },
        { title: 'Serah Terima Kustom', page_key: 'bast', termin_badge: 'Pelunasan', note: '' },
        { title: 'Pendampingan Kustom', page_key: '', termin_badge: '', note: 'Opsional' }
      ],
      page_labels: { revisi: 'Peninjauan Kustom' },
      intake_fields: ['Hasil akhir yang diharapkan', 'Target waktu'],
      routing_question: 'Seberapa jelas kebutuhan Anda?',
      routing_options: ['Sudah jelas', 'Perlu diskusi'],
      documents: [
        { kind: 'proposal', label: 'Proposal & SOW', when: 'Sebelum DP' },
        { kind: 'invoice', label: 'Invoice', when: 'Tiap pembayaran' },
        { kind: 'kwitansi', label: 'Kwitansi', when: 'Setelah bayar' },
        { kind: 'uat', label: 'Persetujuan UAT', when: 'Sebelum serah terima' },
        { kind: 'bast', label: 'BAST', when: 'Serah terima' }
      ],
      pricing_lines: [
        { label: 'Pengerjaan utama', amount: 4000000, note: '' },
        { label: 'Pendampingan awal', amount: 1000000, note: '' }
      ],
      maintenance: { offered: true, label: 'Pendampingan & Maintenance', note: 'Bulanan, opsional' }
    };
    const bp192 = {
      blueprint_id: 'CUSTOM_UJI_R192', name: 'Layanan Kustom Uji', category: 'Kustom Uji',
      default_price: 'Ditentukan Setelah Discovery Brief', default_dp_percent: 'DP sesuai proposal',
      default_timeline: 'Menyesuaikan Hasil Discovery Brief',
      scope: { in_scope: ['Pekerjaan kustom uji'], out_scope: ['Di luar kesepakatan'],
        deliverables: [{ code: 'MOD-01', name: 'Hasil kustom' }], custom_journey: journey192 },
      data_blocks: ['brand_identity'],
      checklists: { uat_design: [], uat_cases: [{ id: 'UAT-01', label: 'Alur utama normal' }], golive: [], bast: ['Hasil diserahkan'] }
    };
    // Gerbang tidak bisa dilonggarkan dari builder.
    const badOrder = JSON.parse(JSON.stringify(bp192));
    badOrder.blueprint_id = 'CUSTOM_BAD_R192';
    badOrder.scope.custom_journey.stages = [
      { title: 'DP dulu', page_key: 'invoice' }, { title: 'Proposal belakangan', page_key: 'proposal' },
      { title: 'Serah terima', page_key: 'bast' }];
    const badRes = callPost({ action: 'adminSaveBlueprint', adminToken: tok192, blueprint: badOrder });
    assert.strictEqual(badRes.ok, false, 'invoice sebelum proposal ditolak');
    const badDocs = JSON.parse(JSON.stringify(bp192));
    badDocs.blueprint_id = 'CUSTOM_BAD2_R192';
    badDocs.scope.custom_journey.documents = [{ kind: 'proposal', label: 'Proposal', when: '' }];
    assert.strictEqual(callPost({ action: 'adminSaveBlueprint', adminToken: tok192, blueprint: badDocs }).ok, false,
      'dokumen inti tidak bisa dihilangkan');

    assert.strictEqual(callPost({ action: 'adminSaveBlueprint', adminToken: tok192, blueprint: bp192 }).ok, true,
      'simpan blueprint kustom publik');
    const cfg192 = callPost({ action: 'getRequestConfig' });
    const pub192 = (cfg192.blueprints || []).find(b => b.blueprint_id === 'CUSTOM_UJI_R192');
    assert(pub192 && pub192.custom_journey, 'journey publik tampil di intake');
    assert.strictEqual(pub192.custom_journey.pricing_lines, undefined, 'rincian harga internal tidak ke publik');
    assert(!(cfg192.blueprints || []).some(b => b.blueprint_id === 'LANDING_PAGE'), 'blueprint internal tidak ke publik');

    // Internal: tidak tampil publik, tidak bisa diajukan publik.
    const internal192 = JSON.parse(JSON.stringify(bp192));
    internal192.blueprint_id = 'CUSTOM_INTERNAL_R192';
    internal192.scope.custom_journey.visibility = 'internal';
    assert.strictEqual(callPost({ action: 'adminSaveBlueprint', adminToken: tok192, blueprint: internal192 }).ok, true);
    const cfg192b = callPost({ action: 'getRequestConfig' });
    assert(!(cfg192b.blueprints || []).some(b => b.blueprint_id === 'CUSTOM_INTERNAL_R192'), 'kustom internal tersembunyi');
    const submitInternal = callPost({ action: 'submitProjectRequest', clientName: 'Uji Internal',
      clientEmail: 'uji-internal@example.id', clientWa: '6281200000192', blueprintId: 'CUSTOM_INTERNAL_R192',
      projectType: 'Layanan Kustom Uji', briefSummary: 'Coba ajukan internal dari publik' });
    assert.strictEqual(submitInternal.ok, false, 'submit internal dari publik ditolak');

    // Lead publik -> konversi: snapshot journey, tahap, harga dari rincian developer.
    const lead192 = callPost({ action: 'submitProjectRequest', clientName: 'Uji Kustom',
      companyName: 'PT Uji Kustom', clientEmail: 'uji-kustom@example.id', clientWa: '6281200000193',
      blueprintId: 'CUSTOM_UJI_R192', projectType: 'Layanan Kustom Uji',
      briefSummary: 'Butuh layanan kustom uji', payload: { brief_answers: {}, custom_journey: { stages: [] } } });
    assert.strictEqual(lead192.ok, true, 'lead kustom masuk: ' + JSON.stringify(lead192));
    const conv192 = callPost({ action: 'adminConvertLeadToProject', adminToken: tok192,
      requestId: lead192.request_id, options: { blueprint_id: 'CUSTOM_UJI_R192',
        package_price: 'Ditentukan Setelah Discovery Brief', active_pages: { uat: false, bast: false } } });
    assert.strictEqual(conv192.ok, true, 'konversi lead kustom: ' + JSON.stringify(conv192));
    assert.strictEqual(conv192.active_pages.uat, true, 'active_pages dari journey server, bukan kiriman');
    assert.strictEqual(conv192.active_pages.bast, true, 'bast aktif dari journey');
    const ov192 = callPost({ action: 'adminGetOverview', adminToken: tok192 });
    const proj192 = (ov192.projects || []).find(p => p.project_id === conv192.project_id);
    assert(proj192, 'proyek kustom di overview');
    assert.strictEqual(proj192.commercial.package_price, 'Rp 5.000.000', 'harga = total rincian developer');
    assert.strictEqual(proj192.project_config.custom_journey.family_label, 'Kustom Uji', 'snapshot journey');
    assert.strictEqual(proj192.project_config.documents_plan.length, 5, 'rencana dokumen snapshot');
    assert.strictEqual(proj192.project_config.pricing_lines.length, 2, 'rincian harga developer tersimpan');
    assert.strictEqual(proj192.project_config.maintenance_plan.offered, true, 'maintenance ditawarkan');
    assert.strictEqual(proj192.project_config.addon_offer.items.assistance.offered, true, 'maintenance masuk add-on pendampingan');
    assert.strictEqual(proj192.milestones.phases[1].title, 'Proposal Kustom', 'milestone dari journey');
    assert.strictEqual(proj192.milestones.phases.length, 7, 'jumlah tahap journey');
    const leadRow192 = (ov192.leads || []).find(l => l.request_id === lead192.request_id);
    assert(leadRow192 && leadRow192.payload.custom_journey &&
      leadRow192.payload.custom_journey.stages.length === 7, 'snapshot journey lead dari server');
    assert.strictEqual(leadRow192.payload.custom_journey.pricing_lines, undefined, 'lead tanpa rincian harga internal');

    // Harga belum diisi = tetap teks discovery, tidak dikarang.
    const noPrice192 = JSON.parse(JSON.stringify(bp192));
    noPrice192.blueprint_id = 'CUSTOM_NOPRICE_R192';
    noPrice192.scope.custom_journey.pricing_lines = [{ label: 'Pengerjaan', amount: 0, note: '' }];
    noPrice192.scope.custom_journey.maintenance = { offered: false, label: '', note: '' };
    assert.strictEqual(callPost({ action: 'adminSaveBlueprint', adminToken: tok192, blueprint: noPrice192 }).ok, true);
    const lead192b = callPost({ action: 'submitProjectRequest', clientName: 'Uji Tanpa Harga',
      clientEmail: 'uji-noprice@example.id', clientWa: '6281200000194', blueprintId: 'CUSTOM_NOPRICE_R192',
      projectType: 'Layanan Kustom Uji', briefSummary: 'Harga belum diisi developer' });
    assert.strictEqual(lead192b.ok, true);
    const conv192b = callPost({ action: 'adminConvertLeadToProject', adminToken: tok192,
      requestId: lead192b.request_id, options: { blueprint_id: 'CUSTOM_NOPRICE_R192' } });
    assert.strictEqual(conv192b.ok, true);
    const ov192b = callPost({ action: 'adminGetOverview', adminToken: tok192 });
    const proj192b = (ov192b.projects || []).find(p => p.project_id === conv192b.project_id);
    assert.strictEqual(proj192b.commercial.package_price, 'Ditentukan Setelah Discovery Brief',
      'harga kosong tidak dikarang');

    // Payload portal klien tanpa rincian harga internal.
    const portal192 = ctx.buildPortalPayload_(ctx.getSettingsMap_(),
      ctx.findProjectRow_(conv192.project_id), 'proposal', false);
    assert.strictEqual(portal192.project_config.pricing_lines, undefined, 'portal klien tanpa pricing_lines');
    assert.strictEqual(portal192.project_config.custom_journey.pricing_lines, undefined,
      'journey portal tanpa rincian harga');
    assert.strictEqual(portal192.project_config.documents_plan.length, 5, 'portal tahu rencana dokumen');
    passed += 1;
  }

  assert(passed >= 102, 'At least 102 backend & parity checks must execute');
  console.log('ALL_' + passed + '_BACKEND_TESTS: PASSED');
})().catch((err) => {
  console.error('ASYNC_TEST_FAILED:', err);
  process.exit(1);
});

// Demo publik (?demo=1): suite isolasi dijalankan sekalian agar CI yang
// menjalankan berkas ini ikut membuktikan demo tidak menyentuh backend.
// (Workflow tidak diubah dari sini karena izin workflows GitHub App terbatas.)
require('./demo.test.js');
