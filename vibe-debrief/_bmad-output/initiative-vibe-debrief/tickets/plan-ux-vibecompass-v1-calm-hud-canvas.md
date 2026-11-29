---
title: 'Design VibeCompass Calm HUD, Wide Canvas & Day-1 Flow'
type: ux
ticket: ux-vibecompass-v1-calm-hud-canvas
created: '2026-11-29'
status: done
route: oneshot
route_source: queue
review: none
risk: low
covers: [FR-1, FR-2, FR-3, FR-4, FR-5, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, FR-12, FR-13, FR-14]
context:
  - '_bmad-output/initiative-vibe-debrief/brainstorm-rethink-vibe-debrief-from-scratch/brainstorm-rethink-vibe-debrief-from-scratch.md'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
---

# BMAD Queue Task #2 — Design VibeCompass Calm HUD, Wide Canvas & Day-1 Flow

## Intent

`/bmad-ux` run (headless/oneshot, skip multi-lens LLM review, deterministic verification only): produce the complete **VibeCompass v1** UX spines (`DESIGN.md` + `EXPERIENCE.md` + `ux-vibecompass-v1.md`) from `brainstorm-rethink-vibe-debrief-from-scratch.md` and `prd-vibecompass-v1.md`, covering Day-1 Repo Overview with 3 plain actions (`Explain what just changed`, `Learn the concepts used here`, `Explain this`), Ultra-Minimal Calm HUD, Wide On-Demand Canvas, 0.5s Visual Freshness Pulse, 3-Notch Zoom Dial (`Plain Why` / `Concrete Flow` / `Exact Code`), Project Study Guide + 20-second Museum Audio Guide, isolated `Explain this` side-channel, and Quiet-by-Default rhythm.

## Changes Delivered

- `_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md` (new) — Google Labs spec-compliant visual identity and token contract (`colors`, `typography`, `rounded`, `spacing`, `components`) covering Night-Watch Dark and Field Desk Light parity, `calm-header`, `calm-ambient-strip`, `repo-overview-card`, `primary-action-stack`, `freshness-pulse`, `zoom-dial`, `change-inspector`, `flow-canvas`, `code-proof-pane`, `file-line-link`, `curator-drawer`, `study-guide-grid`, `concept-card`, `explain-drawer`, `milestone-banner`, `wide-canvas-shell`, `settings-popover`, and `status-toast`.
- `_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md` (new) — Experience spine covering multi-surface Foundation (`320–460px` Calm HUD, `>= 740px` Wide On-Demand Canvas, Standalone Offline HTML), Information Architecture covering `FR-1`–`FR-14`, jargon-free Voice and Tone (`C3`), 1-to-1 Component Patterns, State Patterns, Interaction Primitives, Accessibility Floor, Inspiration & Anti-patterns, Responsive & Platform rules, 5 named-protagonist Key Flows (Elena, Marcus, Samira, Devon, Priya), and `OQ-1`–`OQ-5` handoffs.
- `_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/ux-vibecompass-v1.md` (new) — UX specification index linking both spines.
- `_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/.memlog.md` (new) — 7 structured decision, assumption, and finalization entries via `memlog.py`.
- `_bmad-output/initiative-vibe-debrief/.memlog.md` (updated) — appended UX spine finalization direction entry.
- Legacy `_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/` and all `.mjs`, panel, hook, and manifest files were left untouched.

## Verification (executed 2026-11-29)

- Python frontmatter token cross-reference check across `ux-vibecompass-v1/DESIGN.md` and `EXPERIENCE.md`: `102` unique `{...}` token references checked, `0` missing.
- `node --check scripts/check-version-sync.mjs && node --check scripts/debrief-engine.mjs && node --check scripts/mcp-server.mjs && node --check scripts/hook-runner.mjs` — exit `0`.
- `node --test "tests/*.test.mjs"` — exit `0`: `283` tests across `52` suites, `283` pass, `0` fail, `0` skipped, `0` todo.
- `node scripts/check-version-sync.mjs` — exit `0`: all 4 version locations synced to `0.4.0`.
- `node ../scripts/validate.mjs` — exit `0`: `bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated.
- `uv run _bmad/method/scripts/tickets.py status` — parses cleanly (exit `0`).
