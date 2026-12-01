---
type: epic
title: "`_bmad/` Config, Active Initiative & Worktree/Polyrepo Resolution"
parent: initiative-bmad-v7
covers: [R2]
sources: []
companions: []
after: [epic-v7-skill-catalog-routing]
risk: high
refined: false
---

# `_bmad/` Config, Active Initiative & Worktree/Polyrepo Resolution

## Description

PRD Epic map `E02`, owning parent `R2`. Parses `_bmad/config.toml` and `_bmad/custom/*.toml` / `*.user.toml`; resolves `core.active_initiative`, `core.output_folder`, `core.standalone`, and `modules.tea.test_artifacts`; detects `status: draft` facilitated documents with open sections; resolves Git worktree `commondir` and polyrepo `bmad.workspace` roots; and detects stale `_bmad/` scripts or v6 migration candidates — all in pure Node, with full v6 fallback preserved. Builds on `E01`'s skill/module catalog alignment. Hands the resolved workspace context and the script-bridge primitives to `E03` and `E04`.

## Outcome

Users with worktree or multi-repo setups, and anyone whose `uv` is missing, get metrics and recommendations scoped to the initiative they are actually working in, without editing TOML by hand.

## Done when

Target band: `OKR-1`, `OKR-2`, `OKR-3` Passable (ship floor; Good/Excellent targets confirmed in finalized PRD).

1. The scanner scopes metrics and recommendations to `core.active_initiative`.
2. Worktree (`commondir`) and polyrepo (`bmad.workspace`) `_bmad/` layouts resolve and scan cleanly.
3. A facilitated document with `status: draft` and open sections is detected and recommended for continuation, and stale `_bmad/` scripts or a v6 layout raise a setup or migration notice.
4. Checks 1–3 run in pure Node with `uv` absent, with 0 crashes, and a v6 workspace reads exactly as before.
5. `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` stays green with fixture coverage for checks 1–4.

## Boundaries

- Belongs to sibling `E01` (epic-v7-skill-catalog-routing): the skill/module catalog and `knowledge.py` routing this epic consumes.
- Belongs to sibling `E03` (epic-fractal-tree-built-lifecycle): the ticket-tree scan, lifecycle states, and reconciliation.
- Belongs to sibling `E04` (epic-panel-v7-cockpit-script-bridge): the panel switcher, banners, and the guarded script runner; this epic delivers only the resolution logic and bridge primitives they call.
- Must not change: v6 `sprint-status.yaml` / `epics.md` discovery (`C5`); workspace confinement — every resolved root stays inside the authorized `workspaceRoot` (`C3`); the existing `project_name` read from `_bmad/config.toml`.

## References

- parent — `_bmad-output/initiative-bmad-v7/initiative-bmad-v7.md`, Requirements `R2`, Constraints `C1`–`C5`
- prd — `_bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md`, Epic map `E02`; OKRs `OKR-1`, `OKR-2`, `OKR-3`; Shared nouns and seams (Workspace Context, Active Initiative / Container); Journeys `UJ-1`, `UJ-3`

## Notes

- Decision: 2026-12-01 — Taken verbatim from the PRD Epic map, second in build order.
- Decision: 2026-12-01 — Entry 1 is a provisional starter: this epic is thin, so its stories are planned and `covers` assigned when it is refined.
- Source conflict: PRD "Problem and users" vs code — the PRD says the scanner ignores `_bmad/config.toml`; the engine already reads `project_name` from it (`scripts/bmad-engine.mjs:1098`), and only the `core.*` / `modules.*` keys and `_bmad/custom/*.toml` are unread. Scope is unchanged; word the requirement as "resolve the listed keys", not "start reading the file".
- Assumption: the script-bridge primitives that `E04` waits on (running a read-only BMAD script under a bounded timeout, and telling whether `uv` is on `PATH`) are delivered by this epic, as the PRD's `E04` "Depends on" line states, although this epic's own map description does not name them; confirm at refine.
- Waits on epic-v7-skill-catalog-routing because: the module catalog and routing this epic's recommendations depend on are aligned there first (PRD: "Depends on E01 skill/module catalog alignment").
- Risk reason (`high`): entry 1 decides which `_bmad/` root and initiative every later read — and any reconcile write — is scoped to; a wrong root breaks confinement (`C3`). Check beyond its `verify`: run the engine on this repository with `uv` and Python removed from `PATH` and confirm the active initiative still resolves.
