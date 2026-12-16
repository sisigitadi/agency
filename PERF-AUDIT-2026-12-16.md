# Agency Hub Performance Audit — 16 Dec 2026

Measured from VM (curl, repeated) against live backend r107 / frontend r132.
Fixes implemented in this tree (agency-perf-r133), NOT deployed — parent PDF
retest was running concurrently. Tests: ALL_110_BACKEND_TESTS PASSED.

## Measured backend latency (the dominant cost)

Every Apps Script call costs ~2.4–5.1s regardless of payload:

| Call | Times (s) | Size |
|---|---|---|
| ping | 3.17 / 2.95 / 2.69 | 136 B |
| getAuthStatus | 3.98 / 3.78 / 3.25 | 178 B |
| getRequestConfig (new client) | 4.04 / 3.47 / 4.13 | 7.5 KB |
| getPortalMeta (bad token) | 5.06 / 4.20 | 178 B |
| adminGetOverview (bad token, auth fail only) | 2.41 / 2.88 | 148 B |
| adminGetSyncStatus (bad token) | 2.83 / 3.02 | 148 B |
| verifyDocument | 3.72 / 3.12 | 632 B |

- The 302 redirect to script.googleusercontent.com alone took 2.21s;
  total ping 2.76s. This is Apps Script platform overhead, not our code
  and not payload size. 3 parallel pings finished in 3.08s total, so
  calls do not serialize server-side: merging or parallelizing calls is
  the lever, trimming payload is not (yet).
- Frontend assets are fast: index 0.72s (37 KB gz), dev-workspace.js
  0.56s (88 KB gz), client-portal.js 0.63s (57 KB gz).

## Per-mode open path (before fix)

### Developer (Sigit's complaint)
1. index + shell JS/CSS (~197 KB HTML, ~700 KB JS raw / ~190 KB gz).
2. Lazy-load client-portal.js THEN dev-workspace.js sequentially
   (652 KB raw / 142 KB gz) before the password modal appears.
3. Intake view also booted behind the modal, firing getRequestConfig
   (a full ~3.9s Apps Script execution) for a hidden form.
4. getAuthStatus ~3.5s (modal already visible).
5. Password submit: adminLogin (~3s + lock + 2000-iter hash), THEN
   adminGetOverview as a second serial round-trip, and only after it
   returned did enterDeveloperWorkspace() paint the workspace.
   Overview handler reads ~9 full tables (settings, blueprints,
   invites, leads, projects, invoices, submissions, assets, overview
   meta), each helper re-opening the spreadsheet (openById) and
   re-reading header rows.
   Estimated password-to-workspace: ~8–12s. Matches the report.

### Client portal
Already well-built: session-cache stale-while-revalidate render,
magic-link and PIN verify bundle the portal payload in one call
(includePortal). First-ever open = getPortalMeta (~4.2–5.1s) then PIN
verify+portal in one call. Repeat opens paint instantly from cache.
Sync poll every 15s is a light status call, full state only on change;
but getPortalSyncStatus still full-scans the Projects sheet
(findProjectByAccessToken_) on every poll.

### New client (intake)
Provisional config renders the form immediately from bundled defaults +
cached public config; getRequestConfig (~3.9s) reconciles in background.
First meaningful paint is not blocked on the database. Good.

## Fixes implemented in this tree (not deployed)

1. **adminLogin includeOverview** (backend + mock parity + frontend):
   overview bundled into the login response, built after the script
   lock is released; frontend paints workspace immediately from it,
   falls back to adminGetOverview if absent. Saves one full Apps
   Script round-trip (~3s) after password submit.
2. **Enter workspace before overview load** on the fallback path too
   (skeleton first, like the existing-token path already did).
3. **Parallel lazy-load** of client-portal + dev-workspace modules.
4. **Skip intake boot in dev mode** (returnRoute preserved for logout):
   removes a competing ~3.9s backend execution + form render.
5. **Per-execution memoization**: spreadsheet handle (keyed by target
   id so adminSaveSettings spreadsheet switching stays correct) and
   header column maps (cleared by ensureSheet_ and on spreadsheet
   switch). Overview's ~9 openById + repeated header reads collapse.
6. **SW precache completeness**: currency.js + qrcode.js added (shell
   scripts that were missing; dev/client modules deliberately NOT
   precached so new clients don't download 142 KB gz they never use).

Expected feel after deploy: password submit → workspace in roughly
one backend round-trip (~4–7s incl. overview table reads, down from
~8–12s); password modal appears sooner (parallel modules, no intake
competition). Client/new-client unchanged (already SWR/provisional).

## Ranked remaining bottlenecks / next steps (not done)

1. Apps Script platform latency (~3s/call floor) is now the ceiling.
   Only structural fix is fewer calls (done for login) or moving the
   API off Apps Script — not recommended now.
2. adminGetOverview loads EVERYTHING upfront (all leads/projects/
   invoices/submissions/assets/blueprints/invites/settings) and
   renderDeveloperWorkspace renders all 7 tabs every sync. Fine at
   2 projects; will degrade linearly. Next: split overview into
   shell+counts first paint, lazy per-tab data; cap submissions
   (comment says last 100 but code reads all rows).
3. 15s sync polls (dev + client) each burn a ~3s Apps Script
   execution; client poll full-scans Projects. Consider 30s interval
   or CacheService sync-version short-circuit before project scan.
   Behaviour trade-off: shared-deliverable immediacy.
4. index.html is 197 KB (37 KB gz) — all modes' markup in one file.
   Acceptable; splitting risks the single-file architecture.
5. getSettingsMap_/getAllBlueprints_ full scans per call (34/6 call
   sites). CacheService TTL 60s + invalidate on save would help
   portal/intake handlers; deferred to avoid stale-settings risk
   during concurrent PDF work.

## Deploy note
Changes touch: backend/agency-hub-backend.gs (login + memoization),
assets/js/{app,api,dev-workspace}.js, sw.js, tests. No document
generation paths touched. Needs asset bump r132→r133 + backend rev
bump + clasp deploy same URL + GitHub push, after parent retest ends.
