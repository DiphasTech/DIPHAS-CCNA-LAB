# Stage E Plan

Date: 2026-12-16

## Inspection before changes
- Reviewed A–D reports and existing app structure (`app/js/core`, `app/js/ui`, `app/index.html`, tests).
- Inspected IndexedDB storage/profile model (`DB_VERSION` 2), attempts/examinations/analytics, learning-session integration, dashboard placeholders for Achievements and Analytics.
- Confirmed current dataset has 0 VERIFIED records; no correctness claims may be fabricated from unverified attempts.
- Backed up affected Stage D files before changes to `backups/stage-d-pre-stage-e/` (timestamp + readme included).

## Migration strategy
- Keep IndexedDB store structure unchanged (`meta`, `profileData`, `examRecords`) — additive profile-data schema update only (`schemaVersion` 2 -> 3).
- Merge missing Stage E fields into existing profile data on `ensureProfileData`: `gamification` ledger (XP total/events/awarded keys/goals), Kampala streak metadata, defaults for goals.
- Backup export/import accepts older backups and preserves Stage E fields when present.

## Implementation plan
1. `core/gamification.js`: Kampala date helpers, transparent XP rules and idempotent XP ledger, levels, daily/weekly goals, streaks/calendar, achievement definitions/evaluation, learning intelligence classification, revision recommendation engine.
2. `core/learning-session.js`: persist completed sessions into profile data for genuine session-completion XP.
3. `ui/learning-view.js`: record session completion through shared helper and refresh gamification.
4. `core/profile-manager.js` + `core/storage.js`: safe defaults/migration/import compatibility.
5. `ui/dashboard.js`: add compact Level & Daily Goal, recent achievements, next recommended activity; preserve existing cards and avoid overcrowding.
6. `ui/gamification-view.js`: replace Achievements and Analytics placeholders with real profile-specific views, classification explanations, calendar, exam trends and revision recommendations with direct revision-session start.
7. `app.js`: wire page rendering, gamification refresh and recommendation start; offline assets added to SW (`v4`).
8. Tests: static unit checks plus real headless Firefox browser checks and B/C/D regressions.
