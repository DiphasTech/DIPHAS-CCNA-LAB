# Stage A Refinement Report

This report consolidates the Stage A refinement pass acknowledged by the owner.

## Summary

- Initial extraction and audit backups preserved:
  - `data/questions.original.stage-a-initial.json`
  - `reports/stage-a-audit.initial.json`
- Refined working dataset: `data/questions.stage-a-refined.json`
- Page-aware image mapping: 436 of 437 exhibit-referenced questions mapped at page level; DUMP-Q1213 uses inline/config text with no separate non-banner image object.
- Missing-answer visual inspection: 146 records; all have mapped page-level images; no answers guessed or transcribed.
- Manual review queue: 1346 entries / 893 unique questions.
- Classification reconciliation: 833 low-confidence (<0.6), 774 ambiguity-flagged; 774 are a strict subset of 833; 59 low-confidence-only.
- Duplicate investigation: 56 possible duplicate-content records retained as unresolved pending manual side-by-side review; no records deleted.
- Verification workflow: `reports/verification-workflow.md`; no answers marked VERIFIED.
- Updated machine-readable audit: `reports/stage-a-audit.refined.json`.

Outstanding limitations are explicitly retained: image-only answers not transcribed, page-level image mapping not exact crop-level, 833 low-confidence classifications, 56 unresolved possible duplicates, and no evidence-based verification completed yet.
