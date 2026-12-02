---
type: initiative
title: BMAD Companion v7 Compatibility & Enhancement
parent: none
sources:
  - _bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/brainstorm-v7-options/ideas.md
companions:
  - _bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md
risk: high
---

# BMAD Companion v7 Compatibility & Enhancement

## Description

BMAD Companion `0.6.0` was built around BMAD v6 conventions and early v7 drafts. With BMAD v7.0.0–v7.1.0 live it still recommends retired v6 commands, cannot see `_bmad/` config, multi-container trees, or the `built` lifecycle state, and cannot run BMAD's own scripts. This initiative lifts the PRD's Epic map (`E01`–`E04`) into four epics (`R1`–`R4`) bounded by its five invariants (`C1`–`C5`), so the companion becomes a trustworthy daily cockpit for v7 workspaces while v6 workspaces keep working exactly as before.

## Outcome

Solo builders and tech leads on BMAD v7.0.0–v7.1.0 get accurate `/bmad-*` prompts, correct active-initiative and lifecycle tracking, and safe panel-run BMAD scripts without v6 regressions, measured by `OKR-1`–`OKR-3`: 100% valid installed v7 skills with 0 retired v6 commands, `built` kept distinct from `done`, 0 crashes without `uv`, and the existing v6 checks staying green.

## Requirements

- R1 (prd E01): In a BMAD v7 workspace every `/bmad-*` command the companion emits names an installed v7 skill — modules discovered from installed `bmod.toml` records and routed through `knowledge.py` when `uv` is on `PATH`, with a pure-Node fallback — while changes under `.agents/skills/` and `.zcode/skills/` no longer trigger recommendations and folder paths such as `initiative-bmad-v7` appear unmangled in plain copy; shown by `OKR-1` (100% valid installed skills, 0 retired v6 commands) in `node --test` fixture checks and a live workspace scan at release.
- R2 (prd E02): The companion resolves the `_bmad/` root and `core.active_initiative` from `_bmad/config.toml` and `_bmad/custom/*.toml` (also `core.output_folder`, `core.standalone`, `modules.tea.test_artifacts`) across single-repo, Git-worktree (`commondir`), and polyrepo (`bmad.workspace`) layouts, detects `status: draft` facilitated documents with open sections and stale `_bmad/` scripts or v6 migration candidates, and scopes progress and recommendations to the active initiative in pure Node without `uv`; shown by `OKR-1`, `OKR-2`, `OKR-3` (`active_initiative` respected, clean worktree and polyrepo switching, 0 crashes without `uv`) in engine tests run with and without `uv` on `PATH`.
- R3 (prd E03): The tree covers `program-*`, `initiative-*`, standalone `epic-*`, and `backlog/` containers and keeps `built` (awaiting sign-off) distinct from `done`, surfaces `refined: false` Epic Inception gates, `after`/`blocks` blockers, `hitl` flags, `story-*-plan.md` Code Review blocks, and read-only `tracker_id`/`tracker_status` across scanning, queue ordering, and `.bak`-safe reconciliation, while v6 `sprint-status.yaml` and `epics.md` discovery and reconciliation stay exactly as they are; shown by `OKR-2` (`built` distinct from `done`, gates and blockers surfaced, 100% of existing v6 tests passing) in engine, reconcile, and panel tests.
- R4 (prd E04): From the panel a user switches the active initiative, reads `built`, `refined: false`, and blocked badges and filters and setup or migration banners, walks Build to Walkthrough or Code Review to Mark Done, and runs BMAD v7 scripts through a guarded bridge where read-only scripts run automatically under a bounded timeout, mutating or external-sync scripts show a preview and wait for explicit confirmation, and a missing `uv` yields a clear fallback message; shown by `OKR-2` and `OKR-3` in script-bridge and no-`uv` tests plus a manual panel check.

## Constraints

- C1 (prd INV-1) Read-auto, confirm-to-mutate: read-only BMAD scripts (`tickets.py status`, `resolve_config.py`, `knowledge.py`) may run automatically under bounded timeouts; any mutating or external-sync script (`bmad setup`, `bmad migrate`, `tickets.py pull/mirror/mark/move`) shows a preview and requires explicit user confirmation before it runs.
- C2 (prd INV-2) Pure-Node resilience without `uv`: scanning, `_bmad/` TOML and YAML config and tracker parsing, active-initiative scoping, and v7 skill routing work in zero-dependency Node when `uv` or Python is unavailable.
- C3 (prd INV-3) Workspace confinement and `.bak` integrity: every file read, config edit (`_bmad/custom/config.user.toml`), script working directory, and tracker reconciliation stays inside the resolved `workspaceRoot` (or an authorized worktree or polyrepo `_bmad/` root), and tracker writes always create `<file>.bak` unless `backup: false`.
- C4 (prd INV-4) Upstream skill immutability and zero-eval CSP: the companion never modifies `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json`, adds zero npm dependencies, and keeps `assets/panel.html` under `unsafeEval: false` with the 5s polling input guards.
- C5 (prd INV-5) Full v6 backward compatibility: existing v6 `sprint-status.yaml` and `epics.md` discovery, reconciliation, and the existing MCP tool contracts stay intact alongside v7.

## Done when

1. **OKR-1 (Passable):** In v7 workspaces 100% of recommended commands name installed v7 skills, 0 retired v6 commands are emitted, `.agents/skills/` changes trigger no recommendation, and paths are preserved verbatim in plain copy — proven by `node --test` fixture checks and one live scan of this workspace at release (`R1`, `R2`).
2. **OKR-2 (Passable):** `core.active_initiative` is respected, `built` stays distinct from `done`, `refined: false` and blockers are surfaced, and 100% of the existing v6 tests pass — proven by engine, reconcile, and panel tests and a live ZCode Desktop panel check at release (`R2`, `R3`, `R4`).
3. **OKR-3 (Passable):** Read-only BMAD scripts run automatically, mutating and external-sync scripts always confirm with a preview, and the scan works with 0 crashes when `uv` is absent — proven by script-bridge and no-`uv` tests run with and without `uv` on `PATH`, plus a manual panel check (`R2`, `R4`).
4. **Backward-compatibility guard:** `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` stays 100% green, and an existing v6 `sprint-status.yaml` / `epics.md` fixture reads and reconciles exactly as on `0.6.0` (`C5`).
5. **Latency and polling guard:** The workspace scan stays ≤250ms p95 (excluding explicit user-triggered mutating scripts) and 5s panel polling continues to drop zero keystrokes (`C4`).

## Boundaries

- Out (prd Later): a visual editor for `_bmad/custom/rules.toml` glob rules in the panel; built-in OAuth/REST clients for Jira, Linear, GitHub, Notion, Trello, or Shortcut — external trackers are reached through BMAD's `tickets.py` via the guarded script bridge.
- Out (prd Never): replacing BMAD's own facilitation (`bmad-facilitate`) or PO authoring (`bmad-agent-po`) in the panel; npm dependencies or a build step in runtime `scripts/*.mjs` or `assets/panel.html`; hand-editing upstream `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json` from companion runtime code.
- Touch point: BMAD v7 read-only scripts and `uv` (`_bmad/scripts/knowledge.py`, `_bmad/scripts/resolve_config.py`, `_bmad/method/scripts/tickets.py status`) — queried when `uv` is on `PATH`, replaced by pure-Node parsing otherwise; owner: epic-v7-skill-catalog-routing (routing), epic-bmad-config-workspace-resolution (config), epic-panel-v7-cockpit-script-bridge (bridge).
- Touch point: mutating BMAD scripts (`bmad setup`, `bmad migrate`, `tickets.py pull/mirror/mark/move`) — run only after a panel preview and confirmation; owner: epic-panel-v7-cockpit-script-bridge.
- Touch point: `git` (`git status`, worktree `commondir`, `git config bmad.workspace`) — read-only, bounded subprocesses; owner: epic-v7-skill-catalog-routing (skills-folder noise filter) and epic-bmad-config-workspace-resolution (worktree and polyrepo roots).
- Touch point: installed module records (`bmod.toml` under the skills roots) and `_bmad/custom/config.user.toml` — read for routing and workspace resolution, written only by the panel's initiative switcher (`core.active_initiative`); owner: epic-v7-skill-catalog-routing (read), epic-bmad-config-workspace-resolution (read), epic-panel-v7-cockpit-script-bridge (switch).
- Touch point: BMAD v6 tracker files (`sprint-status.yaml`, `epics.md`) and v7 `tickets.toml` trees in target workspaces — read on scan, written only by reconcile with `.bak`; owner: epic-fractal-tree-built-lifecycle.
- Touch point: ZCode host and MCP App bridge (`window.parent.postMessage`, `ListModels`, `CreateSession`) — consumed by the panel and clean-session launch; owner: epic-panel-v7-cockpit-script-bridge.
- Must not change: the existing 9 `bmad_*` MCP tool names and core schemas (additive only); the 3-tab Work/Queue/Project layout, Palette C tokens, and 5s polling guards; strict CSP `unsafeEval: false`.
- Tracer path: epic-v7-skill-catalog-routing (`E01`) → epic-bmad-config-workspace-resolution (`E02`) → epic-fractal-tree-built-lifecycle (`E03`) → epic-panel-v7-cockpit-script-bridge (`E04`); journeys: `UJ-1` (`E01`, `E02`), `UJ-2` (`E03`, `E04`), `UJ-3` (`E02`, `E04`).

## References

- prd — `_bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md` (Problem and users; OKRs `OKR-1`–`OKR-3` and counter-metrics; Scope and non-goals; Invariants `INV-1`–`INV-5`; Shared nouns and seams; Journeys `UJ-1`–`UJ-3`; Epic map `E01`–`E04`; Deferred decisions and risks `OQ-1`, `OQ-2`)
- arch-spine — `_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md` (v7 Architecture Spine: `AD-19`–`AD-25` covering `bmod.toml` catalog, worktree/polyrepo lookup, `_bmad/` TOML layers, guarded script bridge, `OQ-1` closure, and `bmad_v7_action` MCP surface)
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md` (Palette C warm charcoal tokens, closed type ramp, Components, Do's and Don'ts — the panel's existing visual system)
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md` (Information Architecture, State Patterns, Live Polling & Form-Focus Guards, Accessibility Floor)
- brainstorm — `_bmad-output/initiative-bmad-v7/brainstorm-v7-options/ideas.md` (owner decisions: prompt fixes, script safety rule, release success bar)

## Notes

- Decision: 2026-12-01 — Confirmed `prd-bmad-v7.md` as finalized (`status: final`, all `<!-- open -->` markers closed) and adopted its Passable (ship floor), Good (target), and Excellent (stretch) OKR bands for `OKR-1`–`OKR-3`; `Done when` above enforces the Passable ship floor.
- Assumption: the brainstorm log is listed as a source, not a companion, because the PRD distills the owner decisions recorded in it.
- Assumption: the existing `DESIGN.md` and `EXPERIENCE.md` are adopted as companions because the PRD keeps the 3-tab layout, Palette C tokens, and polling guards as-is; the E04 v7 cockpit additions are specified in `epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/`.
- Assumption: starter entries carry no `plan_checkpoint` or `done_checkpoint` because the queue runs oneshot without review; add `plan_checkpoint` to the high-risk starters if a person should review each plan first.
- Decision: 2026-12-01 — Closed `OQ-1` in `arch-spine-bmad-v7.md` (`AD-24`) and recorded in `prd-bmad-v7.md`: `tickets.py` owns `tickets.toml` structural writes while story execution status lives in `plan-*.md` frontmatter, serialized with `reconcileWorkspaceTrackers` via `workspaceMutationLock` and `.bak` pre-snapshots.
- Decision: 2026-12-01 — Closed `OQ-2` from `ux-epic-v7-cockpit/EXPERIENCE.md` and recorded in `prd-bmad-v7.md`: keep `_bmad/custom/rules.toml` out of the main Project flow by default, showing at most a collapsed read-only `▸ Active Rules (N)` disclosure inside `#v7ContextCard` when `activeRulesCount > 0` (and nothing when `0`).
- Decision: 2026-12-01 — Adopted the PRD Epic map verbatim: `E01`–`E04` as epics 1–4 in the map's order, `after` from the map's "Depends on" lines, no renames or scope moves.
- Decision: 2026-12-01 — Epics written thin (`refined: false`, no Requirements), each with one provisional starter entry, per the request; stories are planned and `covers` assigned when each epic is refined.
- Decision: 2026-12-01 — Epic-level `after` is a whole-epic gate: `E01`–`E03` all edit `scripts/bmad-engine.mjs`, and the PRD states each depends on the one before.
- Source conflict: PRD "Problem and users" vs code — the PRD says the scanner ignores `_bmad/config.toml`; the engine already reads `project_name` from it (`scripts/bmad-engine.mjs:1098`), and only the `core.*` / `modules.*` keys and `_bmad/custom/*.toml` are unread. `R2` scope is unchanged; word it as "resolve the listed keys" at refine.
- Decision: 2026-12-02 — OKR Audit after Stories 1.1–4.1 against `prd-bmad-v7.md` (`OKR-1`–`OKR-3`): `E01` (`OKR-1`), `E02` (`OKR-1`–`OKR-3` engine/config/primitives), and `E03` (`OKR-2` tree/lifecycle/reconcile) satisfy all epic Done-when checks with zero extra stories needed (refined `E02` and `E03` to `refined: true` and mapped `covers`). `E04` Story 4.1 delivered `OKR-3` (guarded script bridge + `bmad_v7_action` + `#overlayLayer` `script-confirm` + `unavailable-uv`), leaving `OKR-2` cockpit UI gaps; refined `E04` (`refined: true`) and planned + refined two sequential follow-up stories in `epic-panel-v7-cockpit-script-bridge`: Story `4.2` (active-initiative switcher `#v7InitiativeSelect` + `OQ-2` `#btnDisclosureActiveRules`) and Story `4.3` (`built` sign-off controls, lifecycle badges/filters, and Work/Queue v7 reflections).
- Risk reason (`high`): each epic's riskiest path is user-facing and hard to undo — invalid prompts for every v7 user, wrong workspace roots, overstated progress in trackers, and mutating scripts run from the panel — so every epic and starter is proposed `high`.
