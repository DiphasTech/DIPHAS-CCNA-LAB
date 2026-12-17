# Stage C Report — Learning Experience

Date: 2026-12-15

## Scope status

Stage C is complete and ready for owner review. Stage D has **not** been started.

The Stage A and Stage B outputs remain preserved. The runtime dataset `app/data/questions.json` is byte-for-byte identical to `data/questions.stage-a-refined.json` (verified by SHA-256 comparison). No source PDF content was re-extracted, overwritten or silently changed.

## Implemented features

### 1. Question Library

- Full-library search over wording, ID, source number, options, domain, difficulty, format, status and secondary tags.
- Filters for source, official domain, difficulty, format, verification status, roadmap phase, personal flags, missing answers, low-confidence classification, possible duplicates, unattempted questions, source-key mismatches and bookmarks.
- Paginated results (50 per page) with live result summary and “Load more”.
- Every result shows source namespace, verification status, domain, difficulty, format and preservation flags.
- Question details modal shows original wording, original options, source answer record, explanation, refined notes where present, exhibits and per-profile study controls.

### 2. Six official CCNA 200-301 v1.1 domains

- Domain browsing cards with official exam weights (15 / 20 / 25 / 10 / 15 / 15).
- Available, attempted, accuracy and mastered counts come only from the local dataset and local recorded activity.
- Direct “Browse questions” and “Practise domain” actions.

### 3. Complete 12-phase roadmap

- All 12 phases from the Stage B constants are rendered as interactive cards with objectives.
- Phase-related question counts and locally attempted counts are shown.
- Each phase supports browse and study actions.
- Phase matching is derived from preserved question wording and remains an educational aid, not an official Cisco classification.

### 4. Difficulty-level browsing

- Five levels: Beginner, Easy, Intermediate, Advanced and Expert.
- Each level shows available/attempted counts and accuracy from local attempts only.
- Notes state that these are estimated educational levels from refinement, not official Cisco ratings.

### 5. Question-by-question learning experience

- Configurable practice sessions with filters, question count, mode and session name.
- Session state is saved locally and can be resumed, discarded or finished.
- Previous/next navigation, progress indicator, per-question submitted state and session summary.
- Feedback shows the original explanation, refined explanation/reviewer notes where present, and the source answer record.
- Viewing a question is tracked separately from attempting it.
- Bookmark, review-flag and personal-note controls are available in both details and session views.

### 6. Interactive renderers

Implemented genuine renderers, not MCQ conversions:

- MCQ: single-answer and multiple-answer choices, with original or optional shuffled display order. Source answer letters remain attached to their original options.
- Drag-and-drop: draggable item pool and drop targets, plus tap-to-select/tap-to-place mobile interaction and tap-to-remove.
- Matching: two-target assignment workspace using preserved answer-key bundles.
- Ordering: draggable ordered list plus tap-to-place, up/down and remove controls.
- CLI interpretation/configuration: CLI-looking lines are rendered in styled, monospace `<pre><code>` blocks without changing the text.
- Simulation/scenario/image-only items without structured options remain exhibit-study items and are recorded as ungradable. They are **not** converted into ordinary MCQs.

Seven source-derived interaction bundles are supplied in `app/data/interaction-bundles.json`:

| Question | Type | Basis |
|---|---|---|
| DUMP-Q0015 | Drag-and-drop | OCR-derived from source exhibit answer area |
| DUMP-Q0016 | Drag-and-drop | OCR-derived from source exhibit answer area |
| DUMP-Q0019 | Drag-and-drop | OCR-derived from source exhibit answer area |
| DUMP-Q0020 | Drag-and-drop | OCR-derived from source exhibit answer area |
| DUMP-Q0470 | Ordering | OCR-derived from source configuration exhibit |
| DUMP-Q0560 | Matching | Mechanical matching from preserved source answer key AD |
| DUMP-Q0955 | Matching | Mechanical matching from preserved source answer key B |

All bundles are explicitly labelled `...UNVERIFIED`, are never written into the question dataset, and are excluded from definitive grading.

### 7. Image and exhibit viewing

- All 990 distinct image references in the refined dataset are available locally.
- Thumbnail grid with expandable modal, previous/next navigation, keyboard navigation (Escape, arrow keys) and zoom from 50% to 300%.
- Source page numbers are displayed with each exhibit.
- A runtime image correction map (`app/data/image-corrections.json`) fixes a filename-alignment problem found during Stage C. Stage A assigned extracted image filenames in lexicographic order, while `pdfimages` object numbers were numeric; 965 of the 990 referenced filenames were shifted. The correction map resolves the dataset’s original references to the correct extracted files **without modifying the dataset**.
- Exact figure-crop-to-question mapping remains unresolved; page-level mapping and corrected file identity are the current best available state.

### 8. Verification-aware grading and feedback

Definitive `CORRECT` / `INCORRECT` grading occurs **only** when:

1. `verificationStatus === 'VERIFIED'`;
2. a usable answer key exists; and
3. the question format has a structured comparison method.

Current data has 1,649 `UNVERIFIED` and 146 `INCOMPLETE` records, and zero `VERIFIED` records. Therefore every recorded attempt is `UNGRADABLE`. For those attempts the app may show a clearly labelled “matches source key / does not match source key” study comparison, but never a definitive correctness claim.

`DISPUTED` records keep the original answer, show any proposed correction separately, and are also ungradable.

### 9. Bookmarks, Revision Centre and Mistake Notebook

- Bookmarks are profile-scoped, persist in IndexedDB and can be added/removed from library, details and session views.
- Revision Centre includes separate queues for missing answers, low-confidence classifications, possible duplicates, incomplete records, disputed records, personal flags, source-key mismatches and definitive mistakes.
- Mistake Notebook separates:
  - definitive mistakes (only verified questions);
  - source-key mismatches (explicitly not definitive);
  - ungradable attempts.
- No placeholder or fabricated performance statistics are displayed.

### 10. Offline operation and persistence

- IndexedDB continues to hold profile-scoped data (attempts, bookmarks, flags, notes, mastery, activity, streaks, preferences, exams and revisions).
- Active session state is stored in localStorage and restored on load. Switching profiles clears the active session to avoid cross-profile contamination.
- Service worker cache version advanced to `diphas-ccna-lab-v2`.
- Core shell, all Stage C modules, all data files, the icon and all 990 mapped exhibit images are cached.
- Runtime cache-first fetching covers any same-origin asset not already precached.
- No remote APIs, CDNs, fonts or runtime network dependencies were introduced.
- Print/export branding `KUCHANA DIPHAS` now appears in a fixed print footer on printed pages.

## Files created

- `app/js/core/grading.js`
- `app/js/core/image-resolver.js`
- `app/js/core/interaction-loader.js`
- `app/js/core/learning-session.js`
- `app/js/core/question-filters.js`
- `app/js/core/self-test.js`
- `app/js/ui/browse.js`
- `app/js/ui/common.js`
- `app/js/ui/exhibits.js`
- `app/js/ui/learning-view.js`
- `app/js/ui/question-details.js`
- `app/js/ui/question-renderer.js`
- `app/data/image-corrections.json`
- `app/data/interaction-bundles.json`
- `app/data/offline-image-manifest.json`
- `data/image-corrections.json`
- `app/assets/images/questions/` — 990 resolved exhibit images
- `tests/stage-c-checks.mjs`
- `tests/stage-c-browser-check.mjs`
- `tests/stage-c-offline-check.mjs`
- `reports/STAGE-C-REPORT.md`

## Files modified

- `app/index.html` — replaced Stage C placeholders with functional library, roadmap, domains, practice, difficulty, revision, mistakes, bookmarks and session containers; added print footer.
- `app/css/styles.css` — Stage C component styles, interactive workspaces, modals, CLI formatting, responsive rules and print footer.
- `app/js/app.js` — Stage C module wiring, handlers, session orchestration, grading bridge and test hooks.
- `app/sw.js` — v2 cache with all Stage C modules/data and 990-image precache.
- `app/js/data/constants.js` — added official domain weights and difficulty notes.

## Files deliberately unchanged

- `Documents/CCNA/pass-lead dump.pdf`
- `data/questions.original.stage-a-initial.json`
- `data/questions.stage-a-refined.json`
- `app/data/questions.json` — verified byte-identical to the refined dataset
- All Stage A and Stage B reports

## Tests actually run and results

### Static and unit checks

- `node --check` on every app JS module, service worker and test script — **PASS**.
- `python3 -m json.tool` on manifest, question data, correction map, interaction bundles and offline image manifest — **PASS**.
- `node tests/stage-b-checks.mjs` — **PASS** (Stage B functionality preserved).
- `node tests/stage-c-checks.mjs` — **PASS**:
  - 1,795 questions; 1,795 unique IDs.
  - Runtime dataset byte-identical to refined dataset.
  - Statuses: `UNVERIFIED` 1,649, `INCOMPLETE` 146.
  - Retained flags: missing answer 146, low confidence 833, possible duplicate 56, ambiguous 774.
  - 990 resolved images and 990 offline-manifest entries; no missing files.
  - Seven interaction bundles valid and labelled unverified.
  - Grading unit checks: verified correct/incorrect grade correctly; unverified and incomplete grade `UNGRADABLE`; incomplete has no usable key.
  - Filter engine, shell elements, renderers, responsive CSS, print footer and service worker entries verified.

### Browser interaction checks

`node tests/stage-c-browser-check.mjs` — **PASS** in headless Firefox via WebDriver BiDi. Completed checks:

- app bootstrap, dashboard and library rendering;
- 14 navigation sections, 12 roadmap phases, six domains, five difficulty levels and revision queues;
- verification badges visible;
- print footer branding present;
- live library search and verification-status filtering;
- question details modal;
- MCQ renderer preserves four original options;
- unverified MCQ submission recorded as `UNGRADABLE`, not definitively graded;
- drag-and-drop tap placement with derived bundle;
- ordering placement and controls;
- matching targets/items;
- exhibit overlay opens and zoom reaches 125%;
- theme toggle persists locally;
- 390px mobile viewport: menu visible, sidebar collapses, no horizontal overflow;
- zero runtime JavaScript errors.

### Offline checks

`node tests/stage-c-offline-check.mjs` — **PASS**:

- service worker `diphas-ccna-lab-v2` registered and active;
- 990 / 990 mapped exhibit images cached with 0 failures;
- local test server stopped;
- app reloaded from cache with dashboard and library fully rendered;
- 1,795 question records loaded from cached dataset;
- cached exhibit image response verified.

### Preservation checks

- `node tests/stage-b-browser-check.mjs` — **PASS**; Stage B dashboard still renders in headless Firefox.
- Existing Stage A/B data-quality artifacts remain in place and unchanged.

## Outstanding limitations

- 146 image-only/missing answers remain untranscribed.
- 833 low-confidence classifications, 774 ambiguity flags and 56 possible duplicates remain unresolved.
- No answers are evidence-verified, so no definitive accuracy or definitive mistake count is possible yet.
- Only seven interactive questions have structured derived bundles. The remaining drag-and-drop/ordering items use exhibit-study workspaces because the source has no structured option fields; they are not converted to MCQs.
- Exact figure-crop-to-question mapping remains unresolved despite corrected image filenames.
- Mobile behaviour was tested at a 390px viewport in headless Firefox; physical-device inspection is still recommended.
- Stage D (Examinations) and Stage E (Achievements / detailed analytics) placeholders remain by design.

## Next step

Await owner review and acceptance of Stage C. Stage D will not begin until acceptance is explicitly given.
