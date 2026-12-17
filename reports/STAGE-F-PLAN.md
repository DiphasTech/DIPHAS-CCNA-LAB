# STAGE F PLAN — Export Centre, Final QA, Reliability, Polish
**Project:** DIPHAS CCNA LAB (KUCHANA DIPHAS)  
**Stage:** F (final) — planning only, no implementation in this pass  
**Date:** 2026-12-17  
**Baseline:** Stage E approved/complete (Stages A–E preserved). Current working tree already contains uncommitted Stage A–E work; Stage F must remain additive and regression-safe.

## 1. Inspection scope completed (pre-implementation)
Inspected before planning:
- Reports/plans: `reports/STAGE-B-REPORT.md`, `reports/STAGE-C-REPORT.md`, `reports/STAGE-D-REPORT.md`, `reports/STAGE-E-REPORT.md`, `reports/STAGE-A-FIX-PLAN.md`, `reports/STAGE-B-PLAN.md`, `reports/STAGE-C-PLAN.md`, `reports/STAGE-D-PLAN.md`, `reports/STAGE-E-PLAN.md`, `reports/FINAL-STAGE-C-TEST-REPORT.md`, `reports/integrity-check-pre-stage-b.md`, `reports/stage-c-initial-test-report.md`, `reports/verification-workflow.md`.
- App shell/entry: `app/index.html`, `app/js/app.js`, `app/sw.js`, `app/manifest.webmanifest`, `app/css/styles.css`, `START_SERVER.sh`, `README.txt` (missing).
- Core: `app/js/core/storage.js`, `app/js/core/profile-manager.js`, `app/js/core/data-loader.js`, `app/js/core/analytics.js`, `app/js/core/exam-engine.js`, `app/js/core/learning-session.js`, `app/js/core/grading.js`, `app/js/core/question-filters.js`, `app/js/core/gamification.js`, `app/js/core/interaction-loader.js`, `app/js/core/theme.js`, `app/js/core/image-resolver.js`, `app/js/core/self-test.js`.
- UI: `app/js/ui/dashboard.js`, `app/js/ui/browse.js`, `app/js/ui/learning-view.js`, `app/js/ui/exam-view.js`, `app/js/ui/gamification-view.js`, `app/js/ui/question-details.js`, `app/js/ui/question-renderer.js`, `app/js/ui/exhibits.js`, `app/js/ui/common.js`.
- Data/offline: `app/data/questions.json` (1,795 records), `app/data/interaction-bundles.json`, `app/data/image-corrections.json`, `app/data/offline-image-manifest.json` (990 mapped exhibit images), `app/assets/images/questions/*` (990 files).
- Tests: `tests/stage-b-checks.mjs`, `tests/stage-c-checks.mjs`, `tests/stage-d-checks.mjs`, `tests/stage-e-checks.mjs`, `tests/stage-b-browser-check.mjs`, `tests/stage-c-browser-check.mjs`, `tests/stage-c-offline-check.mjs`, `tests/stage-d-browser-check.mjs`, `tests/stage-e-browser-check.mjs`.

## 2. Baseline facts to preserve (non-negotiable)
- Dataset: **1,795** questions total; **1649 UNVERIFIED, 146 INCOMPLETE, 0 VERIFIED, 0 DISPUTED**; all `ORIGINAL_DUMP`; 1,124 questions reference images; 990 unique mapped exhibit image refs/files/manifest entries. No silent dataset mutation.
- Exam behavior (Stage D): manual submit only; timer counts to 00:00 then enters explicit overtime/TIME EXPIRED state; **no auto-submit, no auto-lock**. Recovery pauses interrupted active exam without counting closed-browser time.
- Profile/storage (Stage B/E): IndexedDB `diphas-ccna-lab` DB version 2, stores `meta/profileData/examRecords` (additive). Active profile schema normalized to v3 with XP/gamification/goals/streaks/exams/sessions preserved.
- Offline (Stage C): SW cache `diphas-ccna-lab-v4`, local static assets only, offline-image manifest/status cached; local `python3 -m http.server` via `START_SERVER.sh`.
- Grading truth rules: only evidence-verified gradable answers may be definitive correct/incorrect; UNVERIFIED/DISPUTED/INCOMPLETE remain ungradable and must never be presented as correct/incorrect.
- Existing regression baseline passed 2026-12-16: Stage B/C/D/E static + browser + Stage C offline checks (per Stage E report / session context).

## 3. Gaps / technical debt / risks identified

### 3.1 Export Centre (missing / incomplete)
- **Only export today:** exam-result JSON in `app/js/ui/exam-view.js` (`exportExamResultJson`). No learning-progress export, no examination-report export beyond raw JSON, no revision/mistakes export, no CSV, no print-friendly report view, no Export Centre UI.
- No shared export utility (filename sanitization, timestamp/date formatting, KUCHANA DIPHAS branding block, CSV escaping, download helper, print rendering). Risk of inconsistent formats/filenames.
- Exam JSON export is useful but not a readable report; no PDF/printable report path for exam results/history/progress/revision.
- Dashboard/analytics/progress data exists (`analytics.js`, `gamification.js`) but is not exportable; users cannot back up readable progress evidence outside JSON profile backup.

### 3.2 Backup / restore hardening (data-loss risks)
- `exportActiveBackup()` produces minimal envelope (format/version/exportedAt/owner/profile/data) but omits explicit app/schema metadata and counts/checksums summary useful for validation.
- `importBackup()` validation is too weak: only checks format/version/profile.name/data presence. It does **not** validate schema shape/types, required arrays/objects, IDs, attempt/exam record structure, date/number sanity, or compatible schema versions/migration path.
- Import creates a new profile and switches to it (`create` semantics), but UX does not clearly present this as "restore as new profile (safe, non-overwriting)"; there is no explicit restore target choice (new profile vs replace selected existing profile). Current behavior avoids overwrite by accident but is ambiguous.
- No duplicate/merge guard beyond name collision suffix; no confirmation summary before applying import.
- Interrupted/failed import risk: profile is pushed/saved to profile list before `setProfileData`/`switchProfile` completes; on failure this can leave orphan profile metadata or partial state (not a full transactional restore).
- Malformed JSON is caught by `JSON.parse` in UI, but structural corruption/missing keys can still be imported and later normalized loosely, masking backup corruption.
- No clear success/failure report with what was restored (counts). No backup size/record-count preview.
- No multi-profile restore test; no invalid-backup rejection tests.

### 3.3 QA / functional completeness gaps
- Export Centre page/nav item absent from `index.html`/`app.js` routing.
- `README.txt` referenced by Stage B checks? (`tests/stage-b-checks.mjs` requires `START_SERVER.sh` and data files but not README; actual `README.txt` missing) — low risk but documentation gap.
- Self-test (`core/self-test.js`) is Stage C-oriented and uses `profile-kuchana-diphas` hardcoded switch; useful but stale/incomplete for Stage D/E/F regressions.
- Some actions use `confirm()`/`alert`-like browser dialogs only; destructive actions need consistent confirmation text (delete profile already confirms; exam abandon confirms; import has no preview/confirm).
- No visible focus style for many controls (`:focus-visible` absent in CSS except browser default); keyboard accessibility needs audit.
- No skip link / landmark hints beyond basic sections; nav is buttons (good) but active/focus/contrast should be verified.
- Print CSS hides nav/app chrome but there is no dedicated report layout/print header for export documents; printing arbitrary pages may be noisy.

### 3.4 Offline / service worker risks
- SW precache list is manual; any new Stage F JS/CSS/assets must be added or exports/offline page will fail offline.
- `tests/stage-c-offline-check.mjs` hardcodes cache name `diphas-ccna-lab-v4` and expects 990 images; if cache version is bumped (needed when adding files), test must be updated intentionally.
- Offline export: JSON/CSV/print/PDF-via-browser-print should work offline because data is local, but implementation must avoid remote fonts/libs/CDNs. PDF generation must use browser print / local code only (no external library CDN).
- `offline-image-status.json` is generated/used by SW; manifest has 990 entries and should remain consistent.

### 3.5 UX / visual / responsiveness gaps
- No Export Centre layout/cards.
- Long tables/lists (exam history, mistakes, revision queues, analytics tables) need print-friendly and small-screen behavior review.
- Focus indicators/keyboard operability for nav, modals, dropdowns, dynamic buttons, import file input need explicit styling/testing.
- Contrast in dark theme badges/overlays generally OK but needs verification for expired/error banners, muted text, badge-warn, recommendation cards.
- Mobile (390x844) needs verification for exam active layout, modals, tables, settings forms, dashboard cards.
- No loading/empty/error states for export generation; import feedback is toast-only.

### 3.6 Performance / data integrity risks
- Exports must stream/build from existing in-memory records without mutating them; large JSON/CSV should use Blob download (already used) and avoid duplicating huge structures unnecessarily.
- `questionMap`/full question scans are repeated in places; acceptable for 1,795 records but export code should reuse existing helpers and avoid O(n^2) accidental loops.
- Need console-error/unhandled-rejection/SW-error audit during browser tests.
- Profile backup import currently normalizes/mutates imported data object in place before validation/save; should validate on a cloned/parsed structure and only commit after passing.

## 4. Stage F implementation plan (to execute only after this plan is accepted by workflow)

### Phase F0 — Safety backup (mandatory before any code edit)
1. Create `backups/stage-e-pre-stage-f/<timestamp>/` (include timestamp + short README listing purpose and restore notes).
2. Copy every file that will be modified into that backup, preserving relative paths. Minimum expected set (finalize after diffing during implementation):
   - `app/index.html`
   - `app/css/styles.css`
   - `app/js/app.js`
   - `app/js/core/profile-manager.js`
   - `app/js/core/storage.js` (only if backup schema/export metadata needs normalization support)
   - `app/js/core/analytics.js` / `app/js/core/gamification.js` (only if read-only helpers needed for export; avoid logic changes)
   - `app/js/ui/exam-view.js`
   - `app/js/ui/dashboard.js` (only if adding export entry points)
   - `app/js/ui/gamification-view.js` / `app/js/ui/browse.js` (only if adding export hooks)
   - `app/sw.js`
   - `tests/stage-c-offline-check.mjs` (if cache version assertion updated)
   - any new/updated test files and reports.
3. Do not touch `app/data/questions.json`, `app/data/offline-image-manifest.json`, images, or original dump/reference files.

### Phase F1 — Export Centre (additive)
**Goal:** new Export Centre page/section with local-only exports and consistent branding.
1. Add `export-center` nav item + page in `app/index.html` with clear cards/buttons:
   - Learning Progress export (JSON, CSV, printable/PDF via print)
   - Examination Report export (selected exam: JSON already exists + readable HTML/print/PDF; history CSV/JSON summary)
   - Revision/Mistakes export (CSV/JSON/printable)
   - Backup/profile export (existing JSON backup, clearly labeled)
2. Create `app/js/ui/export-center.js` (new) for UI wiring/rendering; keep logic small and use existing data sources.
3. Create `app/js/core/export-utils.js` (new) for:
   - safe filename builder (`diphas-ccna-lab-<type>-<profile>-<yyyy-mm-dd>.<ext>`)
   - downloadBlob/text/json/csv helpers
   - CSV escaping/serialization
   - date/time formatting (local display + ISO in data)
   - report metadata header: `KUCHANA DIPHAS`, `DIPHAS CCNA LAB`, report title, profile name, export timestamp, dataset/app version/cache version where relevant.
4. Learning Progress export contents (real data only):
   - profile name/id (safe), export timestamp
   - totals: available/original/supplementary, viewed, attempted, unattempted, correct/incorrect/ungradable, accuracy (or N/A)
   - domain/difficulty/phase breakdowns from `dashboardStats`
   - exam summary from `dashboardStats.examStats`
   - XP/level/streak/goals/achievements summary from `getGamificationSnapshot` (read-only)
   - verification-status note: UNVERIFIED/INCOMPLETE are not correctness evidence.
5. Examination Report export:
   - per exam: config, started/submitted timestamps, duration/elapsed/overtime, totals, raw score, gradable score, percentage or N/A, unanswered/ungradable counts, breakdown by domain/difficulty/format/verification, flagged count.
   - include question-level rows: question id, domain, difficulty, format, verification status, result (correct/incorrect/unanswered/ungradable), source-key mismatch flag only as non-definitive note, time spent if available.
   - never label ungradable as correct/incorrect.
   - support export for latest and selected historical exam; JSON + CSV + printable report.
6. Revision/Mistakes export:
   - sections/lists from real data: definitive mistakes, source-key mismatches (clearly labeled non-definitive), ungradable attempts, flagged, bookmarked, revision queue/recommendations.
   - include question id, number, domain, difficulty, format, verification, reason/status, timestamps where available.
7. Print/PDF:
   - implement printable report views using browser print (`window.print()`) with dedicated print container/class and `@media print` styles.
   - ensure page breaks (`break-inside`, `page-break-after`) for long tables/sections; include header/footer branding.
   - no external PDF libraries.

### Phase F2 — Backup / restore hardening
**Goal:** safe, explicit, validated backup/restore with no partial corruption.
1. Extend backup envelope (v2 envelope, backward-readable if safe):
   - `format: 'diphas-ccna-lab-profile-backup'`
   - `version: 2` (or compatible), `app: 'DIPHAS-CCNA-LAB'`, `schemaVersion`, `exportedAt`, `owner`
   - `profile` metadata
   - `data` payload
   - `summary` counts (attempts, exams, bookmarks, flags, notes, achievements/xp events/sessions) for confirmation.
2. Add `validateBackup()` in `profile-manager.js` (or dedicated core helper):
   - strict structural checks; reject malformed/incompatible payloads with meaningful errors.
   - accept legacy v1 only if it can be safely normalized to schema v3; otherwise reject with clear message.
   - verify required types: arrays/objects/strings/numbers; sanitize/normalize clone, not original object.
3. Make import transactional/safe:
   - validate fully before mutating profile list.
   - build normalized data candidate and profile record.
   - persist data first (or use rollback strategy): if any step fails, do not leave orphan profile entry; rollback profile list/data.
   - keep import default as **restore as new profile** (non-overwriting). Add explicit confirmation showing backup summary and destination mode.
   - optional safe enhancement: allow restoring into a newly created profile only (no overwrite existing) unless explicitly selected; if overwrite is implemented, require typed/explicit confirmation and keep pre-restore snapshot backup. Prefer no-overwrite default for lowest risk.
4. UI feedback:
   - show validation/restore summary (profile name, counts, exportedAt, schema/version).
   - success/failure messages with actionable reason.
   - disable import controls during restore.
5. Multi-profile support:
   - ensure restored profile appears in selector and switch works; exports/imports operate on active profile only.

### Phase F3 — Final QA fixes (A–E regression audit)
Audit/fix only as needed:
- **A/Data:** confirm no mutation to `questions.json`/images/manifest; preserve 1795 and verification counts.
- **B/Profile:** profile switching keeps isolated data; backup/export/import works across profiles.
- **C/Learning:** library/practice/bookmarks/notes/revision/mistakes flows still work; exports use real records.
- **D/Exams:** config/start/pause/resume/save/refresh recovery/submit/review/history work; timeout remains non-auto-submit and manual submit remains available; expired state visible.
- **E/Gamification:** XP/achievements/goals/streak/calendar/recommendations remain rule-based and real; no fake historical awards.
- Fix any discovered broken links/buttons/empty states/console errors with smallest safe change.

### Phase F4 — Offline, UX, performance, accessibility polish
1. **Offline:**
   - update `sw.js` precache for new Stage F modules/assets; bump cache version only if required and update offline test/constants consistently.
   - ensure Export Centre and report generation work offline (local data/Blob/print only).
   - verify cached shell + question dataset + 990 images + navigation.
2. **UX/accessibility:**
   - add visible `:focus-visible` styles, skip-to-content link, better button labels/aria where needed.
   - consistent empty/loading/error states for export/import/report panels.
   - confirmation dialogs/messages for destructive/restore actions.
   - keep premium KUCHANA DIPHAS visual language; no clutter/animation bloat.
   - responsive/table overflow handling at 1920x1080, 1366x768, tablet, 390x844.
3. **Performance/data integrity:**
   - avoid duplicate heavy computations in export generation; reuse aggregates.
   - guard against null/missing records.
   - no console errors/unhandled promise rejections.

## 5. File-by-file planned change list (expected)
**New files (planned):**
- `app/js/core/export-utils.js` — local export helpers (CSV/JSON/download/filename/print support).
- `app/js/ui/export-center.js` — Export Centre UI/render/actions.
- `tests/stage-f-checks.mjs` — static/data/export/backup validation checks.
- `tests/stage-f-browser-check.mjs` — browser flow for exports, backup import/export/invalid rejection, responsive smoke, regression checks.
- `reports/STAGE-F-REPORT.md`, `reports/FINAL-QA-REPORT.md`, `reports/FINAL-PROJECT-STATUS.md` (after implementation).

**Modified files (planned, minimal):**
- `app/index.html` — add Export Centre nav/page, backup/restore UI affordances, skip link/accessibility hooks.
- `app/js/app.js` — wire Export Centre page, hardened import flow/feedback, export actions; keep existing handlers intact.
- `app/css/styles.css` — Export Centre/report cards, focus-visible, responsive/table/print styles, small accessibility/contrast fixes.
- `app/js/core/profile-manager.js` — backup schema/versioning, strict validation, safe restore/import transaction/rollback, summary metadata.
- `app/js/ui/exam-view.js` — reuse exam report export actions (CSV/print/readable report) without changing exam engine behavior.
- `app/js/ui/dashboard.js` / `app/js/ui/gamification-view.js` / `app/js/ui/browse.js` — optional small export entry points only if needed; no logic rewrites.
- `app/sw.js` — precache new Stage F files; bump cache version only if necessary.
- `tests/stage-c-offline-check.mjs` — only if SW cache version changes (must remain aligned).
- Existing tests only for compatibility updates if Stage F intentionally changes cache version/markup; prefer additive assertions in new Stage F tests.

**Must not change (except evidence of no-op):**
- `app/data/questions.json`, `app/data/questions.normalized.json` (if present), `app/data/offline-image-manifest.json`, `app/assets/images/questions/*`, `Original_*` reference files.
- `app/js/core/exam-engine.js` timing/auto-submit behavior (unless a defect is proven; currently compliant).
- Grading/verification rules.

## 6. Test plan (must run / add)
**Existing regression commands (run after implementation):**
- `node tests/stage-b-checks.mjs`
- `node tests/stage-c-checks.mjs`
- `node tests/stage-d-checks.mjs`
- `node tests/stage-e-checks.mjs`
- `node tests/stage-b-browser-check.mjs`
- `node tests/stage-c-browser-check.mjs`
- `node tests/stage-d-browser-check.mjs`
- `node tests/stage-e-browser-check.mjs`
- `node tests/stage-c-offline-check.mjs`

**New Stage F checks (add):**
- `tests/stage-f-checks.mjs`:
  - export functions/modules exist and are wired.
  - backup validation rejects malformed/incompatible/partial payloads.
  - backup envelope includes required metadata.
  - CSV/JSON export helpers produce escaped/output-safe content.
  - no external CDN/remote API introduced; SW precache includes new files.
  - question dataset counts unchanged (1795 / 1649 UNVERIFIED / 146 INCOMPLETE).
- `tests/stage-f-browser-check.mjs`:
  - create activity in profile A (attempt/bookmark/note/exam/result as applicable), export progress JSON/CSV and exam report; verify downloaded content contains real records and branding/date/profile.
  - export revision/mistakes report and verify sections/counts.
  - backup export then restore as new profile; verify multi-profile data present and original profile unchanged.
  - invalid backup import rejection (bad format/version/malformed JSON/partial schema) shows clear error and leaves existing data intact.
  - print/report view renders (print stylesheet hooks / report DOM) for long content.
  - offline-capable flows where applicable (reuse local server/start-stop pattern as needed) or verify no network fetches required for export generation.
  - responsive smoke via viewport sizes 1920x1080, 1366x768, tablet-ish, 390x844.
  - regression smoke: exam timer expiry still shows TIME EXPIRED and does not auto-submit.

**Execution rule:** do not claim pass/fail without running commands and capturing results.

## 7. Reports to produce after implementation
- `reports/STAGE-F-PLAN.md` (this document) — complete before implementation.
- `reports/STAGE-F-REPORT.md` — files modified, export centre, backup/restore hardening, QA fixes, offline verification, test results, remaining limits.
- `reports/FINAL-QA-REPORT.md` — PASS/FAIL per required area (A–E modules, exports, backup/restore, offline, responsiveness, performance, data integrity, known issues).
- `reports/FINAL-PROJECT-STATUS.md` — final readiness statement, confirmed working, remaining limitations, dataset counts preserved, local run instructions.

## 8. Implementation stop conditions / risk controls
- Stop and report if any required export requires unverifiable correctness claims or would mutate dataset/profile records.
- Do not add cloud sync, accounts, external libraries/CDNs, or Stage G features.
- If SW cache version changes, update offline test and verify all 990 images still cache.
- Keep changes additive; prefer new modules over rewrites.
- Before first code edit: create `backups/stage-e-pre-stage-f/` and copy every file to be modified.

## 9. Ready-for-implementation checklist
- [x] Stage B/C/D/E reports read
- [x] Prior plans/test reports inspected
- [x] App modules/core/UI/SW/storage/backup/export paths inspected
- [x] Dataset/offline manifest counts verified
- [x] Gaps and risks documented
- [x] Stage F plan written
- [ ] Pre-implementation backup folder created (next step before coding)
- [ ] Implementation started (blocked until backup + user flow proceeds)
