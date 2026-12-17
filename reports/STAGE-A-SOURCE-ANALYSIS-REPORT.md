# STAGE A — Source Analysis & Classification Report
## DIPHAS CCNA LAB (KUCHANA DIPHAS) — "LEARN. PRACTISE. VERIFY. EXCEL."

**Date:** 2026-12-15  
**Stage:** A (Source analysis and classification) — COMPLETE (initial extraction/classification/audit pass)  
**Scope:** Original CCNA dump only. No application UI built in this stage.

---

## 1) Source located and inspected (read-only)

**Authoritative source identified (only matching PDF in Documents/CCNA):**
- Path: `/home/diphastech/Documents/CCNA/pass-lead dump.pdf`
- Size: 50,944,133 bytes (~48.6 MB)
- Pages: 1009
- PDF metadata: Author/Creator/Producer "Raymond" / "Microsoft® Word LTSC"; Created 2026-02-10; PDF 1.7; tagged; encrypted (print allowed, copy/change restricted)
- Source integrity: **NOT modified, NOT deleted, NOT renamed.** All work performed on derived files.

**Other files present in `/home/diphastech/Documents/CCNA` (untouched):** `MY CCNA BOOK (4).pdf`, `CCNAV3*` folders/zips. These were not used as question source.

---

## 2) Extraction performed (actual)

**Method (reproducible, local):**
- Text extraction: `pdftotext -layout "pass-lead dump.pdf" /tmp/opencode/pass-lead-dump.txt` (38,290 lines)
- Image inventory: `pdfimages -list` (4012 image objects total); images also extracted to `/tmp/opencode/ccna_extract/` for inspection (derived copies only)
- Structured parse/classification: `tools/extract_dump.py` (Python, rule-based parser)
- Outputs (derived, application-ready):
  - `data/questions.original.json` — 1795 extracted question records
  - `reports/stage-a-audit.json` — machine-readable audit
  - `reports/image-manifest.json` — page-level non-banner image manifest
  - `reports/STAGE-A-SOURCE-ANALYSIS-REPORT.md` — this report

**Important limitation (honest):** Extraction is text-layer based (`pdftotext`). This is good for the text content, but **image-based answer keys (common for drag-and-drop) and some visual layout are not fully captured as structured answers**. Page-to-question image association is not fully resolved yet (see Section 6).

---

## 3) Question-bank totals (evidence-based)

| Metric | Value |
|---|---:|
| PDF pages | 1009 |
| QUESTION markers found in text | 1795 |
| Unique question numbers present | 1794 |
| Question number range | 1–1795 |
| Missing question numbers | **[813]** (1 missing) |
| Duplicate question numbers in source | **913 appears twice** (different content) |
| Total extracted records | 1795 |
| Unique stable IDs assigned | 1795 (`DUMP-Q0001` … `DUMP-Q1795`, with duplicate handled) |
| Possible duplicate content (normalized text hash) | 56 records flagged (needs manual review) |

### Duplicate-number handling (preserved, not discarded)
- `DUMP-Q0913A` (original #913, occurrence A): "A switch has 48 ports and 4 VLANs..." Answer: B
- `DUMP-Q0913B` (original #913, occurrence B): OSPF neighbor exhibit question. Answer: D
- Both kept as separate records; flagged `duplicateOriginalNumber=true`. **No source content deleted.**

---

## 4) Classification (initial heuristic pass) — requires manual review

> **Classification confidence is heuristic/rule-based (not authoritative).** 833/1795 records have confidence < 0.6 and are flagged `needs-manual-review`. This is an initial pass to enable Stage B/C structure; it must be refined.

### 4.1 Official CCNA domain distribution (primary domain, CCNA 200-301 v1.1 mapping target)

| Official Domain | Count |
|---|---:|
| 1. Network Fundamentals | 593 |
| 2. Network Access | 420 |
| 3. IP Connectivity | 233 |
| 4. IP Services | 224 |
| 5. Security Fundamentals | 177 |
| 6. Automation and Programmability | 148 |
| **Total** | **1795** |

*Note:* Distribution reflects keyword-based classification; some items (especially general exhibit/CLI questions) may be misassigned and are flagged for review.

### 4.2 Difficulty distribution (estimated; NOT an official Cisco designation)

| Difficulty | Count |
|---|---:|
| Beginner | 883 |
| Easy | 620 |
| Intermediate | 185 |
| Advanced | 92 |
| Expert | 15 |
| **Total** | **1795** |

*Note:* Difficulty is an **estimated educational classification** recorded per question (`difficultyNote` field). It is not a Cisco designation.

### 4.3 Question format distribution (detected)

| Format | Count |
|---|---:|
| Single-answer MCQ | 1188 |
| Multiple-answer MCQ | 229 |
| Drag-and-drop | 156 |
| CLI interpretation | 131 |
| Simulation | 76 |
| Scenario-based | 10 |
| Ordering/sequencing | 3 |
| Matching | 2 |
| **Total** | **1795** |

*Detection is heuristic.* Some "drag-and-drop" items may be matching/ordering; simulation items are labeled as simulation-style/scenario in source (not a real Cisco simulator).

### 4.4 Verification status distribution

| Status | Count |
|---|---:|
| UNVERIFIED | 1649 |
| INCOMPLETE | 146 |
| VERIFIED | 0 |
| DISPUTED | 0 |

**No answers were marked VERIFIED.** Per rules, answers are only verifiable with sufficient technical evidence; this stage did not perform full external verification of each answer. Original answer keys were preserved as `originalAnswer`/`answerKey` and left unverified.

---

## 5) Integrity / quality findings (issues requiring attention)

| Finding | Count | Notes |
|---|---:|---|
| Missing answer (text not captured) | 146 | Mostly drag-and-drop (134), simulation (9), ordering (3) — likely image-only answers in PDF |
| Missing explanation (text not captured) | 908 | Common in this dump; explanation field left empty/null |
| Missing options for MCQ | 0 | MCQ option parsing found options where MCQ detected |
| Exhibit-reference questions ("refer to the exhibit") | 437 | Images must be mapped for full usability |
| Needs manual review (low-confidence/ambiguous classification) | 774 | Classification confidence/ambiguity flag |
| Possible duplicate content (normalized hash) | 56 | Flagged; not removed |
| Answer may be image-only | 146 | Flagged for manual/visual extraction |
| Duplicate source question number | 1 number (913), 2 records | Both preserved |

### Known structural anomalies
- **Q813 missing** from source sequence (812 -> 914 in text neighborhood / 813 absent globally).
- **Q913 duplicated** with different content (collision/broadcast vs OSPF exhibit). Preserved as `DUMP-Q0913A/B`.
- Footer noise ("Get Latest & Actual..." / passleader.com / page numbers) was stripped in *presentation* fields during parsing; original PDF remains untouched.

---

## 6) Images / diagrams audit (initial)

From `pdfimages -list` (full PDF):
- Total image objects: **4012**
- Recurring banner/logo images (excluded as question assets): 320x79 and 91x40 (repeated across pages)
- Non-banner image objects: **990**
- Pages containing non-banner images: **696**

**Status:** Image inventory/manifest created (`reports/image-manifest.json`). **Page-to-question mapping is NOT complete** in this stage because the text extraction does not carry page coordinates. This is a required follow-up (Stage A refinement / Stage B data pipeline) to attach the correct exhibit images to each question record.

**Risk:** 437 questions reference exhibits; until mapping is completed, those questions will miss visual context in the app.

---

## 7) Original vs. presentation vs. verification (data model enforced)

Each extracted record includes (separate fields):
- `originalWording` / `presentationWording` (cleaned)
- `originalAnswer` / `answerKey` / `proposedCorrectedAnswer` / `verifiedAnswer`
- `originalExplanation` / `improvedExplanation`
- `verificationStatus` (`VERIFIED|DISPUTED|UNVERIFIED|INCOMPLETE`)
- `verificationEvidence`, `reviewerNotes`
- `sourceReference` (file + original number)
- classification metadata (domain, confidence, tags, difficulty + difficulty note, format)
- flags (missing answer/explanation/options, duplicate, ambiguous)

**No original answer was changed. No question was deleted.**

---

## 8) Supplementary question policy (Stage A decision)

- **No supplementary questions created in Stage A.**
- Future supplementary questions (if added) will use `SUP-Q0001` namespace, include `source: SUPPLEMENTARY`, domain/objective/difficulty/format/answer/explanation/verification evidence, and be clearly labeled in UI/filters.
- Original dump and supplementary bank will be reported and filterable separately.
- No fabricated questions will be presented as original dump questions.

---

## 9) What was NOT completed in Stage A (transparent)

- Full manual technical verification of all 1795 answers against Cisco docs/RFCs (not done; would require per-question review).
- Full page-to-question image association for 990 non-banner images / 437 exhibit-referenced questions.
- Complete objective/sub-objective mapping for every question (only heuristic hints/tags partially present).
- Human review of 774 low-confidence classifications and 56 possible duplicates.
- Extraction of image-only drag/drop answers (146 flagged).
- Any UI/application code (intentionally deferred until Stage A foundation reported).

---

## 10) Recommended next actions (Stage A refinement before/alongside Stage B)

1. **Build page-aware mapping** (use `pdftohtml -xml` or `pdfplumber` coordinates, or `pdftoppm` per-page + heuristic) to attach exhibit images to question IDs.
2. **Manual/visual pass for image-only answers** (146 records) — capture correct drag-drop/matching/ordering answers from source images; keep as `originalAnswer` evidence.
3. **Review duplicate-number Q913A/B** and the 56 possible content duplicates; mark true duplicates carefully (never delete source).
4. **Manual domain/objective review** for low-confidence records (priority: Network Fundamentals over-classified bucket).
5. **Verification pass** in batches by domain using authoritative Cisco/RFC references; only then promote to VERIFIED with evidence.
6. Add resumable checkpointing to extraction pipeline for future re-runs.

---

## 11) Stage A exit summary

- Source dump located and preserved: **YES**
- Full dump inspected/extracted (all markers 1–1795 found, missing 813 noted): **YES**
- Structured data model created: **YES** (`data/questions.original.json`)
- Audit produced: **YES** (`reports/stage-a-audit.json` + this report)
- Classification performed (heuristic, flagged): **YES (initial, needs review)**
- Verification completed: **NO** (all UNVERIFIED/INCOMPLETE; no fabricated verification)
- Image mapping completed: **PARTIAL** (manifest only)

**Stage A deliverable is this report + the derived data/audit files.** Ready to proceed to **Stage B (application foundation)** after acknowledging the noted data-quality gaps (especially image mapping and manual review queue).
