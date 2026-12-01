---
type: epic
title: "4-Altitude Fractal Tree, `built` Lifecycle & Dependency Reconciliation"
parent: initiative-bmad-v7
covers: [R3]
sources: []
companions: []
after: [epic-bmad-config-workspace-resolution]
risk: high
refined: false
---

# 4-Altitude Fractal Tree, `built` Lifecycle & Dependency Reconciliation

## Description

PRD Epic map `E03`, owning parent `R3`. Scans `program-*` (`[[initiative]]`), standalone `epic-*`, and `backlog/` containers beside `initiative-*`; separates `built` from `done`; and surfaces `refined: false` Epic Inception gates, `after`/`blocks` blockers, `hitl` flags, `story-*-plan.md` `## Code Review` blocks, and read-only `tracker_id`/`tracker_status` metadata across scanning, queue ordering, and `.bak`-safe reconciliation. Builds on `E02`'s active-container and config resolution. Hands the lifecycle data model to `E04`.

## Outcome

Builders and tech leads see what is truly finished — a story the builder marked `built` reads as awaiting sign-off, and an unrefined epic asks for inception instead of coding — while v6 workspaces keep reconciling exactly as on `0.6.0`.

## Done when

Target band: `OKR-2` Passable (ship floor; Good/Excellent targets confirmed in finalized PRD).

1. `built` stories stay distinct from `done` until signed off.
2. `refined: false` epics trigger inception instead of coding, and `after`/`blocks` blockers, `hitl` flags, and Code Review blocks surface in the scan, the queue order, and reconciliation.
3. `program-*`, standalone `epic-*`, and `backlog/` containers appear in the tree.
4. v6 YAML reconciliation remains 100% intact: the existing v6 tests pass and a v6 fixture reconciles as on `0.6.0`.
5. `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` stays green with fixture coverage for checks 1–3.

## Boundaries

- Belongs to sibling `E02` (epic-bmad-config-workspace-resolution): config parsing and workspace-root resolution this scan consumes.
- Belongs to sibling `E04` (epic-panel-v7-cockpit-script-bridge): the badges, filters, and Walkthrough / Code Review / Mark Done controls that render these states.
- Must not change: tracker writes without `.bak` unless `backup: false`, and nothing written on `dryRun: true` (`C3`); v6 `sprint-status.yaml` / `epics.md` discovery and reconciliation (`C5`).
- Out: writing `tracker_id` / `tracker_status` — they are read-only metadata here.

## References

- parent — `_bmad-output/initiative-bmad-v7/initiative-bmad-v7.md`, Requirements `R3`, Constraints `C3`, `C5`
- prd — `_bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md`, Epic map `E03`; OKRs `OKR-2`; Shared nouns and seams (Active Initiative / Container, Ticket / Entry); Journeys `UJ-2`

## Notes

- Decision: 2026-12-01 — Taken verbatim from the PRD Epic map, third in build order.
- Decision: 2026-12-01 — Entry 1 is a provisional starter: this epic is thin, so its stories are planned and `covers` assigned when it is refined.
- Waits on epic-bmad-config-workspace-resolution because: the tree scan is scoped to the active container and `_bmad/` root that epic resolves (PRD: "Depends on E02 active-container and config resolution").
- Risk reason (`high`): entry 1 changes how every story's status is read and then written back into trackers; a wrong mapping overstates progress in the user's own files. Check beyond its `verify`: reconcile a copy of a real v6 `sprint-status.yaml` workspace before and after the change and diff the results.
