---
type: epic
title: "`_bmad/` Config, Active Initiative & Worktree/Polyrepo Resolution"
parent: initiative-bmad-v7
covers: [R2]
sources:
  - _bmad-output/initiative-bmad-v7/initiative-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md
companions:
  - _bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md
after: [epic-v7-skill-catalog-routing]
status: done
risk: high
refined: true
---

# `_bmad/` Config, Active Initiative & Worktree/Polyrepo Resolution

## Description

PRD Epic map `E02`, owning parent `R2`. Parses `_bmad/config.toml` and `_bmad/custom/*.toml` / `*.user.toml`; resolves `core.active_initiative`, `core.output_folder`, `core.standalone`, and `modules.tea.test_artifacts`; detects `status: draft` facilitated documents with open sections; resolves Git worktree `commondir` and polyrepo `bmad.workspace` roots; and detects stale `_bmad/` scripts or v6 migration candidates — all in pure Node, with full v6 fallback preserved. Builds on `E01`'s skill/module catalog alignment. Hands the resolved workspace context and the script-bridge primitives to `E03` and `E04`.

## Outcome

Users with worktree or multi-repo setups, and anyone whose `uv` is missing, get metrics and recommendations scoped to the initiative they are actually working in, without editing TOML by hand.

## Requirements

- R1 (parent R2, prd E02, arch-spine AD-20): Resolve `_bmad/` roots across single-repo, Git worktree (`commondir`), and polyrepo (`bmad.workspace`) layouts in pure Node via `fs` reads without `git` subprocesses in the scan hot path, enforcing `resolveAuthorizedRoots` confinement and read-only main-checkout `config.user.toml` inheritance; verified by `node --test` root and confinement fixtures.
- R2 (parent R2, prd E02, arch-spine AD-21, AD-23): Merge `[bmod.config_defaults]` → `_bmad/config.toml` → `_bmad/custom/config.toml` → `_bmad/custom/config.user.toml` in pure Node (anchoring `{project-root}` and path fields to owning roots), resolve `core.active_initiative`, `core.output_folder`, `core.standalone`, and `modules.tea.test_artifacts`, scope progress and recommendations to the active initiative, and provide atomic symlink-safe `setActiveInitiative`; verified by `node --test` multi-layer and active-initiative fixtures with `uv` absent.
- R3 (parent R2, prd E02, arch-spine AD-19, AD-21): Detect facilitated `status: draft` documents with open sections (`<!-- open -->`, `Open question:`, `Unknown:`) inside the active initiative for v7 continuation recommendations, detect stale `_bmad/` scripts, unanswered `bmod.config_questions`, and v6 leftovers (`workspaceMode`: `v7-configured` | `v7-stale` | `v6-legacy` | `uninitialized`), and preserve `v6-legacy` scanning identically; verified by `node --test` draft-doc, stale-script, and v6-parity fixtures.
- R4 (parent R2, prd E02, `OKR-3`, arch-spine AD-22, AD-25): Expose `ScanResult.v7Context` additively and deliver `ScriptBridge` primitives (`probeUvAvailability`, `BMAD_SCRIPT_REGISTRY`, `withWorkspaceMutationLock`, `runBmadScriptAction` with Tier-1 auto-run, Tier-2 SHA-256 `confirmationToken` preview/confirm, and non-spawning `unavailable-uv` fallback) for `E04`, keeping `scanBmadWorkspace` `<= 250ms` p95 with 0 crashes when `uv` is absent; verified by `node --test` no-`uv` and latency checks.

## Constraints

- C1 (parent C1, C2, prd INV-1, INV-2) Pure-Node resilience and script safety: never spawn `uv` inside `scanBmadWorkspace` or when `uv` is absent, and enforce `confirmationToken` on Tier-2 primitives.
- C2 (parent C3, prd INV-3) Workspace confinement: all resolved `_bmad/` roots, `output_folder`, artifact reads, `setActiveInitiative` writes, and script `cwd` stay inside `resolveAuthorizedRoots`; refuse symlinks.
- C3 (parent C4, C5, prd INV-4, INV-5) Compatibility and immutability: zero npm deps, upstream skill immutability, full v6 `sprint-status.yaml` / `epics.md` fallback, and existing `project_name` read preserved.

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
- architecture — `_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md`, `AD-6`, `AD-7`, `AD-20`, `AD-21`, `AD-22`, `AD-23`, `AD-25`

## Notes

- Decision: 2026-12-01 — Taken verbatim from the PRD Epic map, second in build order.
- Decision: 2026-12-02 — Refined `E02` (`refined: true`) against `prd-bmad-v7.md` (`E02`, `OKR-1`–`OKR-3`) and `arch-spine-bmad-v7.md` (`AD-20`–`AD-23`), confirmed Story 2.1 (`covers = ["R1", "R2", "R3", "R4"]`) satisfies all `E02` Done-when checks without additional stories, and confirmed `ScriptBridge` primitives belong to `E02`.
- Source conflict: PRD "Problem and users" vs code — the PRD says the scanner ignores `_bmad/config.toml`; the engine already reads `project_name` from it (`scripts/bmad-engine.mjs:1098`), and only the `core.*` / `modules.*` keys and `_bmad/custom/*.toml` are unread. Scope is unchanged; `R2` above words it as resolving the listed keys while preserving `project_name`.
- Waits on epic-v7-skill-catalog-routing because: the module catalog and routing this epic's recommendations depend on are aligned there first (PRD: "Depends on E01 skill/module catalog alignment").
- Risk reason (`high`): entry 1 decides which `_bmad/` root and initiative every later read — and any reconcile write — is scoped to; a wrong root breaks confinement (`C3`). Check beyond its `verify`: run the engine on this repository with `uv` and Python removed from `PATH` and confirm the active initiative still resolves.
