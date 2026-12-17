# Evidence-Based Technical Verification Workflow

## Purpose

Define how answers become `VERIFIED` without fabricating evidence or silently changing original dump content.

## Status meanings

- `UNVERIFIED`: Original answer present but no sufficient evidence recorded yet.
- `INCOMPLETE`: Answer text not captured (often image-based in source) or otherwise incomplete.
- `DISPUTED`: Evidence conflicts with the original answer; original answer preserved.
- `VERIFIED`: Answer confirmed by sufficient authoritative evidence and reviewer note.

## Required evidence

Acceptable development-time evidence:
- Cisco official CCNA 200-301 v1.1 exam topics and official documentation/configuration guides.
- Relevant RFCs/standards.
- Official CLI command references.
- Reputable technical documentation only where Cisco/RFC material is unavailable, and never as sole verification for a disputed correction.

Record for each question:
- `originalAnswer` (never changed by verification)
- `proposedCorrectedAnswer` (nullable)
- `verifiedAnswer` (nullable until VERIFIED)
- `verificationEvidence` (array of source titles/URLs/objective references recorded during development)
- `originalExplanation`
- `improvedExplanation`
- `reviewerNotes`

## Rules

1. Never mark `VERIFIED` merely because an answer seems plausible.
2. Never silently replace an original answer.
3. Preserve INCOMPLETE questions until visual answer extraction is completed.
4. If evidence conflicts, set `DISPUTED`, preserve original answer, and record proposed correction separately.
5. Only `VERIFIED` answers contribute to definitive correctness scores. Other statuses are graded `UNGRADABLE`.
6. Runtime application performs no live web requests; evidence is a development-time artifact stored locally.

## Batch order

1. P1: image-only/missing answers, duplicate source number, exhibit mapping failures.
2. High-use domains: Network Fundamentals, Network Access, IP Connectivity.
3. Remaining domains and supplementary questions.
4. Final spot-audit of VERIFIED questions.
