# Stage D Report — Examination Engine

Date: 2026-12-16  
Scope: Stage D only (Examination Engine). Stage E not started.

## 1) Pre-change inspection and backup

Inspected before coding:
- `reports/STAGE-A-REPORT.md`, `reports/STAGE-B-REPORT.md`, `reports/STAGE-C-REPORT.md`
- App wiring/UI: `app/index.html`, `app/js/app.js`, `app/js/ui/*`, `app/css/styles.css`
- Core/data: `app/js/core/storage.js`, `profile-manager.js`, `question-loader.js`, `question-filters.js`, `grading.js`, `analytics.js`, `session-manager.js`
- Data/runtime assets: `app/data/questions.json` (unchanged), `image-corrections.json`, `interaction-bundles.json`
- Offline shell: `app/sw.js`, `app/manifest.webmanifest`
- Existing tests: `tests/stage-b-checks.mjs`, `tests/stage-c-checks.mjs`, `tests/stage-c-browser-check.mjs`

Backup before schema/engine changes:
- `backups/stage-c-pre-stage-d/` (copies of `storage.js`, `profile-manager.js`, `app.js`, `index.html`, `styles.css`, `sw.js`, plus `README.md` and `backup-timestamp.txt`)

Implementation plan documented before changes:
- `reports/STAGE-D-PLAN.md`

## 2) Stage D features implemented

### Examination setup (functional)
- Modes: **Full CCNA mixed**, **Domain-based**, **Phase-based**, **Custom**.
- Configuration: domain, phase, difficulty, format, source (original/supplementary/both), question count, random/sequential order, verification filter.
- Duration: **30 / 60 / 90 / 100 / 120 / 150 minutes + custom** (validated 1–600 minutes).
- Filters/toggles: **verified-only**, **bookmarked-only**, **previously incorrect only**, **unattempted only**, **flagged only**.
- Validation prevents impossible/empty configs (e.g. domain mode without domain, no matching pool, count out of range). Clear feedback shown before start.

### Timer / expiry (critical rule implemented)
- Remaining time is always visible in the active exam header.
- Timer is timestamp-based (`durationMs`, `elapsedMs`, `runningSince`, `lastTickAt`) so it remains correct across pause/resume and reload/restart recovery; UI tick is display-only.
- **At 00:00 the app DOES NOT auto-submit, DOES NOT auto-close, and DOES NOT lock the exam.**
- On expiry the UI shows a prominent **TIME EXPIRED** warning/banner, marks timer as expired/overtime, and keeps overtime visible.
- The candidate can continue answering, changing answers, navigating, flagging, and reviewing after expiry.
- Submission happens only when the candidate clicks **Submit Examination** and confirms.

### Exam interface
- One question at a time, previous/next, jump-to-question navigator.
- Question navigator shows current/answered/unanswered/flagged states.
- Flag/unflag for review.
- Answer can be changed before submit; answer can be cleared.
- Progress counters (answered/unanswered/flagged/elapsed/allocated).
- Uses existing question renderer for all supported formats present in the app (single/multiple MCQ, drag-and-drop, matching, ordering, exhibit/image questions; CLI/simulation-style rendered through the existing interactive/study renderers and bundle fallbacks).
- Existing exhibit/image zoom support remains available.
- Responsive layout for desktop/mobile (exam layout stacks on smaller screens).

### Autosave / pause / recovery
- Active exam persisted per profile in localStorage key `diphas-ccna-lab:active-exam:<profileId>`.
- Active exam also mirrored into profile data (`activeExam`) for backup/import compatibility.
- Autosave occurs on answer change, navigation, flag/clear actions, pause/resume, and periodic running sync.
- Manual Pause/Resume supported.
- If browser/app closes mid-exam, reload recovery pauses the interrupted exam, restores saved state, and preserves elapsed time only up to the last persisted running segment (it does **not** count time while the app was closed).
- Recovery presents a clear unfinished-exam card with Resume/Discard choice; unfinished exam is not silently discarded.
- Starting a new exam is blocked while an unfinished exam exists (must resume or abandon/discard).

### Submission / scoring / results
- Manual submit only, with confirmation dialog showing answered/unanswered/flagged/timer status.
- Result includes: correct, incorrect, unanswered, ungradable, total, score + percentage (gradable only), raw coverage, time allocated, time used, overtime, per-question recorded time (where available).
- Performance breakdowns: domain, difficulty, format, verification coverage.
- Per-question review includes grading status, ungradable reason, selected response, and explanation/feedback where available.
- Ungradable questions are explicitly labeled and never counted as correct/incorrect.

### History / progress integration
- Submitted exam records are stored in profile data (`examinations[]`) and never overwritten.
- Exam history UI lists attempts, supports review of past result, compare latest/previous (and row compare), and JSON export of a result.
- Dashboard exam cards now read Stage D exam records (including elapsed time).
- Profile backup/import/reset keeps exam history/active-exam fields compatible.

## 3) Verification/scoring rules (enforced)

- Verification statuses used: `VERIFIED`, `DISPUTED`, `UNVERIFIED`, `INCOMPLETE`.
- **Only `VERIFIED` questions with a usable answer key and comparable response can be graded definitively** (`CORRECT`/`INCORRECT`).
- `DISPUTED`, `UNVERIFIED`, and `INCOMPLETE` are **never assumed correct** and **never awarded/deducted as established**. They are marked **UNGRADABLE** with reason.
- Unanswered questions are counted as **Unanswered** (not correct/incorrect). If also not evidence-verifiable, the result notes the verification/key limitation.
- Multiple-answer questions are scored with **strict all-correct rule** by default (exact answer set). No partial credit in exam mode.
- No score is fabricated from unverified answers. Result shows raw coverage and gradable-only percentage separately.

## 4) Data/storage/offline safety

- IndexedDB migration is additive only: `DB_VERSION` 1 -> 2 adds `examRecords` store; existing `meta`/`profileData` stores and records are preserved.
- `ensureProfileData()` merges defaults/missing fields (including `examinations`, `activeExam`, `schemaVersion`) for older profile records.
- Profile isolation preserved (active exam key and history are profile-scoped).
- Existing bookmarks/notes/mistakes/revisions/achievements/learning records remain in profile data.
- Fully local/offline: no external APIs/CDNs/cloud dependencies added.
- Service worker updated (`diphas-ccna-lab-v3`) to precache Stage D modules (`core/exam-engine.js`, `ui/exam-view.js`).

## 5) Files changed / added (Stage D)

### Added
- `app/js/core/exam-engine.js` — exam config/validation/selection, timer state, persistence/recovery, grading, submission/history/compare.
- `app/js/ui/exam-view.js` — exam setup/active/recovery/result/history UI.
- `tests/stage-d-checks.mjs` — static/unit Stage D checks.
- `tests/stage-d-browser-check.mjs` — browser behavior checks (Firefox BiDi).
- `reports/STAGE-D-PLAN.md` — pre-change implementation plan.
- `reports/STAGE-D-REPORT.md` — this report.
- `backups/stage-c-pre-stage-d/*` — pre-Stage-D backup.

### Changed
- `app/index.html` — replaced examinations placeholder with Stage D containers.
- `app/js/app.js` — exam page wiring, handlers, debug hooks, cleanup/reset integration.
- `app/js/core/storage.js` — additive DB v2 migration + exam fields/defaults.
- `app/js/core/profile-manager.js` — backup import compatible with exam fields.
- `app/js/core/analytics.js` — dashboard exam-time compatibility with `elapsedMs`.
- `app/css/styles.css` — Stage D layout/timer/expired/nav/result/responsive styles.
- `app/sw.js` — cache bump and Stage D precache entries.
- `tests/stage-c-checks.mjs` — updated expected SW cache version (v3) for regression check.

## 6) Tests run

### Passed
- `node --check app/js/core/exam-engine.js app/js/ui/exam-view.js app/js/app.js app/js/core/storage.js app/js/core/profile-manager.js app/sw.js`
- `node --check tests/stage-d-checks.mjs`
- `node tests/stage-d-checks.mjs` — PASS
- `timeout 300 node tests/stage-d-browser-check.mjs` — PASS
- `node tests/stage-b-checks.mjs` — PASS
- `node tests/stage-c-checks.mjs` — PASS
- `timeout 300 node tests/stage-c-browser-check.mjs` — PASS

### What the automated tests covered
- Stage D static/unit: config validation, bookmarked-only/verified-only normalization, filtering/selection, timer expiry math (no auto-submit logic path), unanswered handling, UNVERIFIED/INCOMPLETE ungradable scoring, strict multiple-answer scoring, crash/refresh recovery elapsed preservation, exam comparison, profile schema defaults, SW precache/index wiring.
- Stage D browser (real headless Firefox): invalid config rejection, exam start, next/previous navigation, answer selection/edit persistence, flagging, autosave + refresh recovery, recovered exam resume, pause/resume freezing timer, forced 00:00 expiry showing TIME EXPIRED, **no auto-submit after expiry**, continued answering after expiry, manual submit confirmation after expiry, result/history rendering, stored-result history preservation, profile isolation, no runtime JS errors.
- Regressions: Stage B/C static checks and Stage C browser checks still pass.

### Not fully automated / limitations
- Browser test did not manually exercise every question format inside a single exam run (MCQ + review/ungradable paths were exercised in Stage D; drag-drop/matching/ordering/exhibit zoom/CLI-style interaction rendering remain covered by Stage C browser/static checks and existing renderers, but not as a dedicated Stage D end-to-end per-format exam submission matrix).
- The local Node runtime prints an experimental `localStorage` warning during some Node-run tests; the app itself uses browser localStorage and passed browser checks.
- No automated “power loss” simulation beyond browser reload/crash-style recovery (reload + recovery logic). Timer state is timestamp-based and persisted to support restart recovery.
- Current dataset has **0 VERIFIED** records (`UNVERIFIED: 1649`, `INCOMPLETE: 146`), so real definitive exam correctness/percentages cannot be produced from current data except UNGRADABLE/unanswered outcomes unless verified records are added later.

## 7) Explicit confirmation: 00:00 no-auto-submit

**Confirmed:** when the exam timer reaches `00:00`, the application does **not** auto-submit, does **not** auto-close, and does **not** lock questions/navigation. It shows a prominent `TIME EXPIRED` / overtime warning and continues to allow answering, navigation, review, flagging, and pause/resume state handling. The exam is submitted only by explicit manual user action (`Submit Examination` + confirmation).

## 8) Launch / test instructions

From project root (`/home/diphastech/Documents/CCNA/DIPHAS-CCNA-LAB`):

1. Start local static server:
   - `cd app && python3 -m http.server 8000 --bind 127.0.0.1`
2. Open:
   - `http://127.0.0.1:8000/index.html`
3. Manual Stage D checks:
   - Go to **Examinations**.
   - Validate an invalid config (e.g. Domain mode with no domain) and a valid config.
   - Start exam; answer, flag, navigate, refresh page; confirm recovery card appears and state is preserved.
   - Pause/resume and confirm timer stops/resumes.
   - For expiry test, use a short custom duration or (for dev) run in console: `window.__diphasExamDebug.forceExpire()` then wait 1s.
   - Confirm `TIME EXPIRED` appears but exam remains usable; continue answering/navigating.
   - Click **Submit Examination** and confirm manual submission.
   - Review result/history, export JSON, switch profile to confirm isolation.

Automated checks:
- `node --check app/js/core/exam-engine.js app/js/ui/exam-view.js app/js/app.js app/js/core/storage.js app/js/core/profile-manager.js app/sw.js`
- `node tests/stage-d-checks.mjs`
- `node tests/stage-b-checks.mjs`
- `node tests/stage-c-checks.mjs`
- `node tests/stage-c-browser-check.mjs`
- `node tests/stage-d-browser-check.mjs`
