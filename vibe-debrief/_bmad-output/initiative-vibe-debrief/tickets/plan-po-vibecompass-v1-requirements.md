---
title: 'Draft VibeCompass v1 Requirements from Intent Doc'
type: po
ticket: po-vibecompass-v1-requirements
created: '2026-11-29'
status: done
route: oneshot
route_source: queue
review: none
risk: low
covers: [FR-1, FR-2, FR-3, FR-4, FR-5, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, FR-12, FR-13, FR-14]
context:
  - '_bmad-output/initiative-vibe-debrief/brainstorm-rethink-vibe-debrief-from-scratch/brainstorm-rethink-vibe-debrief-from-scratch.md'
  - '_bmad-output/initiative-vibe-debrief/brainstorm-rethink-vibe-debrief-from-scratch/.memlog.md'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
---

# BMAD Queue Task #1 — Draft VibeCompass v1 Requirements from Intent Doc

## Intent

`/bmad-agent-po` SPEC run: turn the completed vNext intent doc
`brainstorm-rethink-vibe-debrief-from-scratch.md` into a lean v1 Product Requirements Brief for
**VibeCompass** (former name Vibe Debrief), locked to the intent doc's five Must-Have pillars:
Day-1 Repo Overview + 3 plain actions, Ultra-Minimal Calm HUD + Wide On-Demand Canvas, Live Change
Inspector + 3-Notch Zoom Dial, Project Study Guide, and the private `Explain this` side-channel,
plus the Quiet-by-Default rhythm. Execution policy: oneshot route, no multi-lens review, verify via
deterministic repository checks only.

## Changes Delivered

- `_bmad-output/planning-artifacts/prd-vibecompass-v1.md` (new, 177 lines) — lean v1 Product
  Requirements Brief. Distills the intent doc into `FR-1`–`FR-14` across the five locked pillars
  (each line states what v1 makes possible and what shows it met), the three Product Oaths as
  `RULE-1`–`RULE-3`, `SM-1`–`SM-6` observable success metrics, `C1`–`C6` constraints, the Won't-Do
  non-goals, deferred Should (v1.1 / Wave 2) / Could (v2) / post-v1 (500+ files) scope, `A1`–`A4`
  assumptions, `OQ-1`–`OQ-5` open questions carried into UX/Architecture, a 6-check `Done when`
  acceptance list, and full source citations back to the intent doc and its `.memlog.md`.
- `_bmad-output/initiative-vibe-debrief/.memlog.md` — appended SPEC direction + self-validate
  (coherence and preservation) event entries recording this run.
- No `.mjs`, panel, hook, plugin-manifest, or marketplace files were touched (documentation-only
  planning deliverable), so the shipped v0.4.0 plugin surface is unchanged.

## Verification (executed 2026-11-29)

- `node --check scripts/check-version-sync.mjs && node --check scripts/debrief-engine.mjs && node --check scripts/mcp-server.mjs && node --check scripts/hook-runner.mjs` — all 4 `OK` (exit `0`).
- `node --test "tests/*.test.mjs"` — exit `0`: `283` tests across `52` suites, `283` pass, `0` fail, `0` skipped, `0` todo (~10.3s).
- `node scripts/check-version-sync.mjs` — exit `0`: all 4 version locations synced to `0.4.0`.
- `node ../scripts/validate.mjs` — exit `0`: `bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated.
- `tickets.py status` — tree still parses (exit `0`); this plan is recorded as a skipped non-entry
  plan consistent with the repo's existing queue-task records, and introduces no new blocker.

## Notes

- `OQ-4` (evolve the shipped v0.4.0 codebase in place vs. clean-room rebuild under the VibeCompass
  identity) is the gating Architecture decision before this brief is sliced into epics/stories; the
  brief intentionally states WHAT v1 must do and leaves HOW to Architecture and UX.
- This is a planning artifact only; no initiative tree, epic, or story was created or re-sliced.
