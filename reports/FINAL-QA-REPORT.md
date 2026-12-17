# Final QA Report — DIPHAS CCNA LAB (KUCHANA DIPHAS)

Date: 2026-12-17
Scope: final regression audit after Stage F (Stages A–F). Verdict: **PASS** for all required areas below.
Evidence: 12 executed test commands, **170 automated assertions + 1 headless render check, all PASS** (see `reports/STAGE-F-REPORT.md` §7). No failures were hidden or deferred.

## 1. Stage A — data integrity

| Area | Result | Evidence |
| --- | --- | --- |
| Dataset count / uniqueness | **PASS** | 1,795 questions, 1,795 unique IDs. |
| Verification status counts | **PASS** | 1,649 UNVERIFIED, 146 INCOMPLETE, 0 VERIFIED, 0 DISPUTED — unchanged from baseline. |
| Review flags retained | **PASS** | 885 retained flags (missingAnswer 146, lowConfidence 833, possibleDuplicate 56, ambiguous 774). |
| Source / supplementary separation | **PASS** | Dataset byte-identical to refined baseline; no silent mutation of `questions.json`, images or manifest. |
| Offline image manifest | **PASS** | 990 mapped entries, 990 image files. |

## 2. Stage B — profiles and storage

| Area | Result | Evidence |
| --- | --- | --- |
| Profile schema / IndexedDB | **PASS** | DB v2 stores `meta`/`profileData`/`examRecords`; profile schema v3; additive migration preserves existing fields. |
| Profile isolation | **PASS** | Stage E/F checks create separate profiles and verify independent attempts, exams, bookmarks, notes and XP. |
| Profile create / rename / delete / switch | **PASS** | Browser flows and Stage F restore test keep original and separate test profiles intact. |
| Backup export / import | **PASS** | Hardened v2 envelope, validation, safe restore, rollback (details in §5). |

## 3. Stage C — learning, library and exhibits

| Area | Result | Evidence |
| --- | --- | --- |
| Library / browse / filters | **PASS** | 23 browser assertions incl. live search, verification filter, 50 rendered rows, 12 dashboard cards. |
| Roadmap / domains / difficulty | **PASS** | 12 phases, 6 official domains, 5 difficulty levels rendered. |
| Revision / bookmarks / notes / mistakes | **PASS** | Queues rendered; Stage F exports verified these records are included with real values. |
| Interactive renderers | **PASS** | MCQ preserves original options; drag-and-drop, ordering and matching renderers work with source-derived bundles. |
| Exhibit viewer / 990 images | **PASS** | Viewer opens/zooms; all 990 images cached and served offline. |
| Ungradable honesty | **PASS** | UNVERIFIED MCQ recorded as ungradable, not definitively graded. |

## 4. Stage D — examinations

| Area | Result | Evidence |
| --- | --- | --- |
| Config validation / start / navigation / answers | **PASS** | 17 browser assertions incl. invalid config blocked, count honoured, answers persist/revisit, flags. |
| Refresh / crash recovery | **PASS** | Unfinished exam recovered, paused without counting closed-browser time, resumes with saved answers. |
| Pause / resume | **PASS** | Timer freezes on pause and resumes correctly. |
| Timer expiry | **PASS** | Prominent TIME EXPIRED at 00:00; exam remains active; candidate can keep answering. |
| Manual submit only | **PASS** | No auto-submit at expiry; manual submit produces result + history record (also re-checked in Stage F browser test). |
| Result / history honesty | **PASS** | Ungradable/percentage coverage shown; history preserves records and is profile-isolated. |

## 5. Stage E — gamification and learning intelligence

| Area | Result | Evidence |
| --- | --- | --- |
| XP rules / level / duplicate prevention | **PASS** | XP ledger, verified-only correctness XP, history, no duplicate awards after refresh. |
| Achievements | **PASS** | Rule-based unlocks, metadata, dates, progress, lock-to-unlock transitions. |
| Goals / streaks / Kampala boundaries | **PASS** | Daily/weekly goals saved per profile; Africa/Kampala date boundaries; genuine streaks only. |
| Learning intelligence | **PASS** | Weak/improving/strong/insufficient states; frequent verified misses; unattempted topics; ungradable excluded. |
| Revision recommendations | **PASS** | Rule-based recommendations start real one-question revision sessions. |
| Dashboard / analytics / calendar | **PASS** | Level/XP, goals, achievements, next activity, 28-day Kampala calendar and exam trends rendered. |
| No fabricated results | **PASS** | 0 VERIFIED in dataset; no invented historical awards or correctness. |

## 6. Stage F — exports

| Area | Result | Evidence |
| --- | --- | --- |
| Export Centre UI | **PASS** | New nav/page with progress, exam, revision and backup cards; buttons present at all tested viewports. |
| Learning progress JSON/CSV/print | **PASS** | Seeded profile exported with real totals (available 1795), attempt count, profile name, branding and per-domain/difficulty data. |
| Examination report JSON/CSV/print/history | **PASS** | Correct exam ID (`exam-seeded-1`), 2 per-question rows, grade `UNGRADABLE` retained, history CSV contains the exam. |
| Revision / mistakes JSON/CSV/print | **PASS** | Bookmark count 1, personal note text present, mismatch/ungradable sections labelled non-definitive. |
| Formatting / filenames / branding | **PASS** | `diphas-ccna-lab-<type>-<profile>-<date>.<ext>`; KUCHANA DIPHAS branding, profile, export timestamp in every report; CSV escaping verified. |
| Completeness / no truncation | **PASS** | All seeded real records appear in JSON, CSV and printable HTML; no invented performance values. |

## 7. Stage F — backup create / restore / rejection

| Area | Result | Evidence |
| --- | --- | --- |
| Backup completeness | **PASS** | v2 envelope contains attempts, exams, bookmarks, notes, achievements, XP, goals, streaks, revision history plus record-count summary. |
| Separate test profile first | **PASS** | `STAGE F RESTORE TEST` created with zero attempts before any restore; no existing user profile was touched. |
| Safe restore to new profile | **PASS** | Restore created/switched to a new `KUCHANA DIPHAS` profile with correct records; original and test profiles both still exist. |
| Invalid / incompatible backups | **PASS** | Bad format, unsupported version, missing name, wrong collection types, missing IDs rejected with meaningful errors — before confirmation. |
| Malformed JSON | **PASS** | Clear "not valid JSON" failure; no profile created; data unchanged. |
| Interrupted / failed import | **PASS** | Simulated failure while switching active profile rolled back profile list and active data; clear rollback message. |
| Overwrite prevention | **PASS** | Only `new-profile` mode supported; existing profiles are never overwritten. |

## 8. Offline, responsiveness, accessibility and performance

| Area | Result | Evidence |
| --- | --- | --- |
| Service worker after update | **PASS** | Cache `diphas-ccna-lab-v5` installs, new modules precached, no failed fetches. |
| Offline after SW update | **PASS** | With server stopped: shell, dataset (1795), 990 exhibit images, Export Centre and JSON/CSV export generation all work. |
| Responsive 1920×1080 / 1366×768 / tablet 820×1180 / 390×844 | **PASS** | Export Centre renders without horizontal overflow at all four viewports; mobile nav/collapse verified in Stage C. |
| Keyboard / focus / contrast | **PASS** | Skip link, focus-visible styles, aria-live backup status; badges/banners remain legible; a real 390px overflow defect was found and fixed. |
| Empty / error / loading states | **PASS** | Empty exam selector and export/import status messages; disabled input during restore. |
| Performance / data integrity | **PASS** | Exports build from in-memory records without mutation; no remote URLs in app files; no runtime JS errors (0 in browser checks). |

## 9. Known limitations (not defects)

- PDF is delivered via the browser's Print / Save as PDF on a self-contained printable report; no external PDF library (keeps the app fully local/offline).
- The dataset has 0 VERIFIED questions, so correctness-based progress/accuracy/achievement evidence is inherently limited; the app reports this honestly and never invents verification.
- Screenshot-based visual pixel inspection is not performed in this environment; behavior, DOM state and layout overflow are asserted programmatically.
- All work is uncommitted in the working tree; no push or Stage G work was done.
