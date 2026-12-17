# Stage F Report — Export Centre, Backup Hardening, Final QA & Polish

Date: 2026-12-17
Status: **COMPLETE — IMPLEMENTED AND STOPPED FOR REVIEW (NO STAGE G)**
Baseline: approved Stage E (Stages A–E preserved; no redesign, no new features outside Stage F).

## 1. Scope and preservation

Stage F was implemented on top of the approved Stage E build using the approved plan in `reports/STAGE-F-PLAN.md`. Before the first edit, all files scheduled for modification were copied to `backups/stage-e-pre-stage-f/20261217-190030/` with a `README.txt` restore note, and the copied data was verified by copying it to a temp location and running `diff -qr` successfully.

Non-negotiable baseline facts, re-verified after implementation:

- `app/data/questions.json`: **1,795** unique records — **1,649 UNVERIFIED**, **146 INCOMPLETE**, **0 VERIFIED**, **0 DISPUTED**. No dataset mutation.
- `app/data/offline-image-manifest.json`: **990** mapped exhibit entries; `app/assets/images/questions/`: **990** files. No asset/manifest mutation.
- IndexedDB `diphas-ccna-lab` remains DB version **2** with `meta`, `profileData`, `examRecords` stores; profile schema remains **v3**.
- Grading truth rules unchanged: UNVERIFIED / DISPUTED / INCOMPLETE are ungradable and are never presented as correct/incorrect.
- Exam behavior unchanged: manual submit only; at 00:00 the timer enters an explicit TIME EXPIRED/overtime state with no auto-submit and no auto-lock.
- No cloud, account, CDN, remote API, or external library was added. All exports are local-only (Blob download + browser print).

## 2. Export Centre (delivered)

A new **Export Centre** page/nav item was added to `app/index.html` and wired in `app/js/app.js`. It groups four report cards:

1. **Learning Progress Report** — JSON, CSV, and printable/PDF.
   - Real totals, domain / difficulty / phase breakdowns, exam summary, XP/level, streaks, daily/weekly goals, achievements and rule-based recommendations.
   - Uses `dashboardStats()` and `getGamificationSnapshot()` read-only; includes an explicit note that UNVERIFIED/INCOMPLETE records are not correctness evidence.
2. **Examination Report** — selected exam or history: JSON, CSV, printable/PDF, plus a full **history CSV**.
   - Config, timestamps, duration/elapsed/overtime, totals, raw and gradable score displays, percentage (or `N/A`), unanswered/ungradable counts, breakdowns, flags and per-question rows.
   - Per-question rows carry verification status, result grade, `definitive` flag, non-definitive source-key-mismatch note and time spent. Ungradable items are never labelled correct/incorrect.
3. **Revision / Mistakes Report** — JSON, CSV, printable/PDF.
   - Definitive mistakes, source-key mismatches (explicitly non-definitive), ungradable attempts, flagged, bookmarked, personal notes and recommendations, with counts.
4. **Backup Snapshot** — full profile backup JSON (existing hardened backup) with a link to Profiles for safe restore.

Supporting new local-only module `app/js/core/export-utils.js` provides: ISO/file/date stamps, safe filename builder (`diphas-ccna-lab-<type>-<profile>-<yyyy-mm-dd>.<ext>`), Blob/JSON/CSV download helpers, RFC-style CSV escaping (with UTF-8 BOM), HTML escaping, branded report metadata (`KUCHANA DIPHAS` · `DIPHAS CCNA LAB`), printable report HTML with page-break rules and print/close controls, and a download fallback when pop-up printing is blocked.

`app/js/ui/export-center.js` builds all export payloads from in-memory/local records and wires the buttons; it never mutates question or profile data. Filenames include the profile name and date; printable reports include title, profile, export timestamp, branding and a "generated from real stored records" footer.

## 3. Backup / restore hardening (delivered)

`app/js/core/profile-manager.js` now uses a **v2 backup envelope** (`format: diphas-ccna-lab-profile-backup`, `version: 2`, `app`, `schemaVersion: 3`, `exportedAt`, `owner`, `profile`, `summary`, `data`) while still accepting legacy **v1** backups that can be safely normalized to schema v3.

- `validateBackup()` strictly checks format, supported version (`1`/`2`), profile name, and all required collections/types (`bookmarks`, `flags`, `attempts`, `examinations`, `sessions`, `notes`, `achievements`, `preferences`, `mastery`, `dailyActivity`, `streaks`, `gamification`, `activeExam`). It rejects malformed records (missing attempt `questionId`, missing exam `id`) with meaningful messages and returns a **normalized clone** plus a record-count summary — the original parsed object is not mutated.
- `backupSummary()` reports attempts, examinations, bookmarks, notes, unlocked achievements, XP, goals, streak, sessions and revision history.
- `importBackup()` supports **restore-to-new-profile only** (no overwrite path): it validates first, chooses a collision-free profile name, persists the new profile's data **before** committing it to the profile list, and rolls back profile list/data/active profile on any failure. Failed imports cannot leave an orphan profile or partially overwrite existing data.
- UI (`app/js/app.js`): export and import use consistent filenames/status; import shows a confirmation preview (backup profile, exported timestamp, all record counts) stating that existing profiles will **not** be overwritten, disables the input during restore, and reports clear success/failure/rollback messages through an `aria-live` backup status region.

## 4. QA, UX, accessibility and performance fixes

- Added a **skip-to-content link** and visible `:focus-visible` styles for nav/buttons/inputs/selects (keyboard accessibility).
- Added backup status styling (good/warn/bad), pill-row layout and a screen-reader-only utility class.
- Added print styles that hide app chrome and avoid breaking report sections across pages; existing print-footer branding is preserved.
- Fixed a real responsive defect found by the new tests: long examination option labels forced the single-column dashboard grid wider than a 390px viewport. Grid children now use `min-width:0`, `#exportExamSelect` uses `width:100%; min-width:0`, and the narrow grid uses `minmax(0,1fr)`.
- No logic rewrites to Stages A–E modules: `exam-engine.js`, `grading.js`, `analytics.js`, `gamification.js`, `storage.js`, `exam-view.js`, `dashboard.js`, `browse.js`, `gamification-view.js` and all data/reference files were left unchanged.

## 5. Offline / service worker

- `app/sw.js` cache bumped `diphas-ccna-lab-v4` → **`diphas-ccna-lab-v5`**, with `./js/core/export-utils.js` and `./js/ui/export-center.js` added to `CORE_PRECACHE`.
- Offline test expectations aligned in `tests/stage-c-checks.mjs`, `stage-d-checks.mjs`, `stage-e-checks.mjs` and `tests/stage-c-offline-check.mjs`.
- Verified after the SW update: the shell, dataset, 990 mapped exhibit images, navigation and both new export modules load from cache with the server stopped; Export Centre JSON/CSV generation works fully offline.

## 6. Files changed / added

**Added**
- `app/js/core/export-utils.js` — local export helpers (CSV/JSON/download/print/filenames).
- `app/js/ui/export-center.js` — Export Centre data builders, render and action wiring.
- `tests/stage-f-checks.mjs` — data/export/backup/SW/no-remote static checks.
- `tests/stage-f-browser-check.mjs` — export content, backup export/restore, invalid/malformed/interrupted import, responsive and exam-timeout regression checks.
- `tests/stage-f-offline-check.mjs` — SW v5 + Stage F modules + offline export verification.
- `reports/STAGE-F-REPORT.md`, `reports/FINAL-QA-REPORT.md`, `reports/FINAL-PROJECT-STATUS.md`.

**Modified (minimal)**
- `app/index.html` — Export Centre nav/page, skip link, backup status/safer restore messaging.
- `app/js/app.js` — Export Centre wiring, hardened import/export handlers and status feedback.
- `app/css/styles.css` — Export Centre/backup polish, focus-visible, skip link, print/responsive fixes.
- `app/js/core/profile-manager.js` — v2 envelope, validation/summary, transactional no-overwrite restore and rollback.
- `app/sw.js` — v5 cache + new module precache.
- `tests/stage-c-checks.mjs`, `tests/stage-d-checks.mjs`, `tests/stage-e-checks.mjs`, `tests/stage-c-offline-check.mjs` — cache-version alignment (`v5`).
- `tests/stage-c-browser-check.mjs` — navigation count updated for the new Export Centre item (14 → 15).

**Not changed:** `app/data/questions.json`, offline image manifest/assets, all original/reference data files, and Stages A–E core logic and exam timing rules.

## 7. Test results (executed 2026-12-17, all PASS)

| Command | Result | Assertions |
| --- | --- | --- |
| `node tests/stage-b-checks.mjs` | PASS | 7 |
| `node tests/stage-c-checks.mjs` | PASS | 14 |
| `node tests/stage-d-checks.mjs` | PASS | 13 |
| `node tests/stage-e-checks.mjs` | PASS | 10 |
| `node tests/stage-f-checks.mjs` | PASS | 10 |
| `node tests/stage-b-browser-check.mjs` | PASS | headless render screenshot (270,215 bytes) |
| `node tests/stage-c-browser-check.mjs` | PASS | 23 |
| `node tests/stage-d-browser-check.mjs` | PASS | 17 |
| `node tests/stage-e-browser-check.mjs` | PASS | 16 |
| `node tests/stage-f-browser-check.mjs` | PASS | 48 |
| `node tests/stage-c-offline-check.mjs` | PASS | 5 |
| `node tests/stage-f-offline-check.mjs` | PASS | 7 |

**Total: 170 automated assertions + 1 headless render check, all passing.** Stage F browser coverage verified that exported JSON/CSV contain the seeded real attempt/exam/bookmark/note records, that printable HTML carries branding and those same records, that restore creates a *new* profile while preserving both the separate test profile and the original, that invalid/malformed/interrupted imports are rejected or rolled back without changing data, that the Export Centre renders without horizontal overflow at 1920×1080, 1366×768, tablet 820×1180 and 390×844, and that an expired exam still shows TIME EXPIRED with manual submit available and no auto-submit.

## 8. Remaining limits / notes

- "PDF" is produced through the browser's **Print / Save as PDF** action on a self-contained printable HTML report; no third-party PDF library is bundled (intentional, to stay local-only).
- The source dataset still contains **0 VERIFIED** questions. Progress/accuracy/achievement evidence therefore remains limited to what real local records can support; the app never fabricates verification or correctness.
- Visual pixel inspection of screenshots is not performed by this environment; browser checks assert DOM/behavior, layout overflow and absence of runtime JS errors instead.
- All changes are uncommitted in the working tree; no push or Stage G work was performed. Review and commit/merge decisions are left to the user.
