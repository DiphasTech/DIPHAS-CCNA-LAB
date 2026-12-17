# Stage D Plan (documented before code changes)

Date: 2026-12-16

## Inspection completed before changes
- Read Stage A/B/C reports and inspected current app architecture.
- Confirmed IndexedDB schema (`diphas-ccna-lab` v1, stores `meta` + `profileData`) and profile-scoped local data model.
- Confirmed question runtime dataset is `app/data/questions.json` (1,795 records; UNVERIFIED/INCOMPLETE only) and must remain unchanged.
- Confirmed existing practice session uses localStorage key `diphas-ccna-lab:active-session`; exam state will use a separate per-profile key.
- Confirmed grading rule: only `VERIFIED` + usable key may be graded definitively; others UNGRADABLE.

## Backup before migration
- Created `backups/stage-c-pre-stage-d/` containing copies of key Stage B/C files (`storage.js`, `profile-manager.js`, `app.js`, `index.html`, `sw.js`, `styles.css`) plus timestamp/readme.
- DB migration is additive only (v1 -> v2 adds `examRecords` store; no store deletion, no existing record deletion).

## Implementation
1. **Core engine** (`app/js/core/exam-engine.js`)
   - Config defaults/normalization/validation (mode/domain/phase/difficulty/format/source/count/order/verified-only/bookmarked-only/incorrect-only/unattempted-only/flagged-only/custom duration).
   - Pool selection from existing filters; random/sequential; count cap.
   - Exam state persisted to localStorage per profile; mirrored summary in profile data.
   - Timestamp-based timer (`durationMs`, `elapsedMs`, `runningSince`, `lastTickAt`) for pause/resume/refresh/restart accuracy.
   - Expiry computes remaining 0 but **never auto-submits/closes/locks**.
   - Recovery on load: interrupted active exam is paused and elapsed is preserved only up to last persisted tick.
   - Manual submit scores per question: VERIFIED+usable key => CORRECT/INCORRECT (strict multi-answer exact-set). UNVERIFIED/DISPUTED/INCOMPLETE/missing key/incomparable => UNGRADABLE with reason. Unanswered counted separately.
   - Result stored in profile `examinations[]`; active exam cleared; history never overwritten.

2. **UI** (`app/js/ui/exam-view.js`, `index.html`, `styles.css`)
   - Setup screen with validation feedback and sensible defaults.
   - Recovery card for unfinished exam (resume/discard).
   - Active exam: one question, prev/next, navigator grid, answered/unanswered/flagged indicators, flag toggle, clear answer, pause/resume, autosave after answer/navigation, elapsed/remaining timer, prominent TIME EXPIRED warning, manual submit confirmation.
   - Result page: correct/incorrect/unanswered/ungradable/total/percentage (gradable only), allocated/used/overtime, per-domain/difficulty/format/verification breakdown, per-question review with explanations.
   - History + comparison + JSON export.

3. **Integration/migration**
   - `storage.js` DB_VERSION 2 additive migration; `ensureProfileData` merges defaults and exam fields.
   - `profile-manager.js` backup import compatible with exam fields.
   - `app.js` routes examinations page, cleans up ticks, preserves Stage B/C flows.
   - `sw.js` v3 precaches exam modules.

4. **Tests**
   - Static/unit: config validation, selection, timer expiry math, no-auto-submit logic path, strict multiple-answer, ungradable rules, unanswered, recovery, comparison, schema defaults, SW/index wiring.
   - Browser (headless Firefox BiDi): setup/start, navigation, answer/edit, flagging, autosave + refresh recovery, pause/resume persistence, timer 00:00 no auto-submit + continue answering + manual submit after expiry, VERIFIED correct / UNVERIFIED ungradable / INCOMPLETE ungradable result, strict multiple-answer, history preserved, profile isolation, offline reload, Stage B/C regressions.
