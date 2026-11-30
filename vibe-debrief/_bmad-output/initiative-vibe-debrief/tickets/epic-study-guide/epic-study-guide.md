---
type: epic
title: Project Study Guide & Museum Audio Guide
parent: initiative-vibe-debrief
covers: [FR-10, FR-11, FR-13, SM-4, RULE-3, C5]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
companions:
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
after: [epic-live-repo-grounding, epic-calm-hud-day1, epic-change-inspector]
refined: true
risk: medium
---

# Project Study Guide & Museum Audio Guide

## Description

Builds on Epic 8's throw-free `extractFileSymbols`/`scanImportGraph`/`buildChangeTimeline` (`8.4`, `8.5`), Epic 13's shell (`13.1`) and Epic 14's canvas tap targets (`14.3`) to deliver the repo-anchored teaching layer (AD-8, RULE-3): `deriveStudyGuide` synthesizes concept cards from the three automated sources — static repo signals (structure/`classifyProjectType`/config files), git history signals (hotspots from `buildChangeTimeline`), and live code signals (symbols, import graph, comment extraction) — each card naming one real technique used in *this* repo with 1–3 `file:line` anchors verified to exist at derivation time, lazily refreshed, with the honest EXPERIENCE.md empty state and zero manual-maintenance surface anywhere (FR-10, C5); `buildCuratorStory` yields bounded ~20-second 3-beat Museum Audio Guide stories (Why it exists / Concept-Technique cross-linked into the guide / Connects to) for any file, symbol or recent change, deterministic with zero keys and optionally AI-polished only when `VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY` is set (AD-10, FR-11, SM-4); the `study-guide-grid`/`concept-card` UI with the reversible `Already know this` mute persisted atomically (the OQ-1 UX proposal — no quizzes, no visible scores); and the `curator-drawer` opening from any file/symbol/node/change tap with opt-in `Listen` audio and the `Ask about this →` handoff (FR-13). Hands off the guide data and drawer handoff contract to Epics 16 and 17.

## Outcome

`Learn the concepts used here` shows auto-derived concept cards that each link to live demonstrating lines and stay accurate as the repo evolves with no user upkeep, and tapping an arbitrary file/symbol/change produces a bounded plain-English 3-beat curator story (PRD Done-when check 5, SM-4).

## Requirements

1. **R1 (parent FR-10, RULE-3, C5)**: `deriveStudyGuide` is deterministic (git/fs only), draws from AD-8's three sources, produces cards whose every `file:line` anchor resolves on disk at derivation time, refreshes lazily (on guide open or detected change — never per turn), degrades to the exact EXPERIENCE.md empty-state copy on trivial repos, and exposes no manual curation surface.
2. **R2 (parent FR-11, SM-4)**: `buildCuratorStory` covers the three beats for any file/symbol/recent-change target, bounded to a ~20-second read (per-beat sentence caps asserted), cross-links the Concept beat into the matching study-guide card, always available deterministically (zero keys), with optional AI polish gated on the existing Stop-hook key env vars and a clean fallback on timeout/error (AD-10).
3. **R3 (parent FR-10, OQ-1 proposal)**: `study-guide-grid`/`concept-card` UI per DESIGN.md tokens — single column `320–460px`, responsive 2-column `>= 740px`, `{colors.guide-soft}` concept pills, embedded `file-line-link` chips, keyboard parity — with `Already know this` collapsing a card to a muted single-line pill, reversible anytime, persisted through atomic `savePersistedState` in a new bounded collection (C6).
4. **R4 (parent FR-11, FR-13)**: `curator-drawer` opens from tapping any file, symbol, flow-canvas node/edge or recent change (zero memorized triggers), renders the 3-beat card with `{components.curator-drawer}` treatment, offers strictly opt-in `Listen`/`Stop` via `window.speechSynthesis` (never auto-plays, mirrors the visible text), hands off to the explain-drawer via `Ask about this →` carrying scope, and closes on Escape restoring focus to the trigger.

## Constraints

- **C1, C2, C3, C5 (parent)**: Self-contained CSP-safe panel; every card/story claim grounded with 1-click proof (RULE-1); plain language, no jargon (`C3` copy table); zero manual upkeep and zero reading homework (C5, RULE-2 — cards teach what the repo already does, never paraphrase chat).
- AI usage strictly optional and gated (AD-10): with no keys set, every feature in this epic still works deterministically.

## Done when

1. A fixture repo with recognizable patterns (retry/backoff, atomic rename) yields cards whose anchors all resolve; a single-README repo yields the exact empty-state copy; derivation reads git/fs only.
2. A curator story for an arbitrary fixture file covers the 3 beats within the length bound with resolving anchors, both with keys unset and against a failing keyed stub (graceful fallback).
3. Panel suites assert grid/card tokens in both themes, mute persistence + cap + reversibility, drawer trigger coverage, speechSynthesis user-gesture gating, handoff payload shape and focus restore.
4. The full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green.

## Boundaries

- Belongs to siblings: symbol/scan robustness (`epic-live-repo-grounding`), shell/tokens (`epic-calm-hud-day1`), canvas tap targets (`epic-change-inspector`), explain-drawer receiving the handoff (`epic-explain-side-channel`), export embedding cards (`epic-wide-canvas-export`).
- Not in scope: the explain-drawer itself (Epic 16), Cross-Project Concept Log and skill scoring (PRD Could/post-v1), and any visible skill-inference UI beyond the OQ-1 mute proposal.

## References

- PRD — `prd-vibecompass-v1.md`, `FR-10`, `FR-11`, `FR-13`, `SM-4`, `RULE-3`, `C5`, `OQ-1`, `A2`
- UX — `ux-vibecompass-v1/DESIGN.md` (study-guide-grid, concept-card, curator-drawer), `EXPERIENCE.md` (Flow 3 — Samira, Component Patterns, State Patterns empty repo)
- architecture — `plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-8` (three derivation sources), `AD-10` (model/cost routing)

## Notes

- Risk reason (`medium`): derivation quality is the product's teaching promise (RULE-3); mitigated by anchor-resolution assertions and honest empty states rather than generated filler.
- Decision: 2026-11-29 — The `Already know this` mute is sliced per EXPERIENCE.md's OQ-1 proposal (marked `[ASSUMPTION]` there, awaiting PM/Architecture sign-off); it is reversible, invisible to any score, and the only personalization in v1 — if the PO rejects it at refinement, Story 3 drops the toggle without affecting Stories 1–2/4.
- Decision: 2026-11-29 — Curator-story AI polish reuses the existing gated synthesis path (env keys, short timeout, heuristic fallback) rather than a new model channel, per AD-10 and the AGENTS.md convention for `tryOptionalAiDebriefSynthesis`.
- Waits on epic-live-repo-grounding (throw-free scans are the derivation's input), epic-calm-hud-day1 (shell/tokens) and epic-change-inspector (the node/edge tap targets the drawer answers).
- Layer files: `scripts/live-repo-engine.mjs` (consumers), `scripts/debrief-engine.mjs` (derivation + state), `scripts/mcp-server.mjs` (payload), `assets/panel.html`, new study-guide suite + panel/theme suites.
