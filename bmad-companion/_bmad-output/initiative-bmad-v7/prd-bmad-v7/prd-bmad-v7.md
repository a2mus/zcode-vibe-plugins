---
title: "BMAD Companion v7 Compatibility & Enhancement"
template: prd
version: 1.4.0
status: final
created: "2026-12-01"
updated: "2026-12-01"
sources:
  - "https://github.com/bmad-code-org/BMAD-METHOD/releases"
  - "AGENTS.md"
  - "scripts/bmad-engine.mjs"
  - "scripts/mcp-server.mjs"
  - "scripts/hook-runner.mjs"
  - "assets/panel.html"
  - "_bmad-output/initiative-bmad-companion/initiative-bmad-companion.md"
  - "_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md"
  - "_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md"
---

# BMAD Companion v7 Compatibility & Enhancement

## Table of Contents

- [Problem and users](#problem-and-users)
- [OKRs](#okrs)
- [Scope and non-goals](#scope-and-non-goals)
- [Invariants](#invariants)
- [Shared nouns and seams](#shared-nouns-and-seams)
- [Journeys](#journeys)
- [Epic map](#epic-map)
- [Deferred decisions and risks](#deferred-decisions-and-risks)

## Problem and users
*Inputs:* [BMAD-METHOD Releases](https://github.com/bmad-code-org/BMAD-METHOD/releases), [AGENTS.md](../../../AGENTS.md), [scripts/bmad-engine.mjs](../../../scripts/bmad-engine.mjs), [scripts/mcp-server.mjs](../../../scripts/mcp-server.mjs), [scripts/hook-runner.mjs](../../../scripts/hook-runner.mjs), [assets/panel.html](../../../assets/panel.html), and [the v0.6.0 baseline initiative](../../initiative-bmad-companion/initiative-bmad-companion.md). *Audience:* Public ZCode plugin users running BMAD-METHOD v7 (v7.0.0–v7.1.0) or maintaining existing v6 workspaces.

BMAD Companion (`0.6.0`) was built around BMAD v6 conventions and early v7 `initiative-*/tickets.toml` drafts. With BMAD v7.0.0–v7.1.0 live, users who adopt v7 face immediate friction:
- **Broken command recommendations:** The plugin still emits retired v6 commands (`/bmad-prd`, `/bmad-ux`, `/bmad-architecture`, `/bmad-sprint-planning`, `/bmad-help`, `/bmad-testarch-*`), causing clean-session launches and queued tasks to invoke skills that no longer exist in v7.
- **Blind to `_bmad/` config & multi-container trees:** The scanner ignores `_bmad/config.toml`, `_bmad/custom/*.toml`, `core.active_initiative`, `bmod.toml` module records, Git worktree `commondir`, polyrepo `bmad.workspace` setups, `program-*` containers, standalone `epic-*`, and `backlog/` leaves.
- **Lifecycle state conflation:** `normalizeStatus` collapses `built` into `done`, skips `refined: false` Epic Inception gates, ignores `after`/`blocks` dependencies and `hitl` flags, and cannot trigger BMAD's own setup/ticket scripts from the panel.

### Who this serves
- **Solo builders & vibe-coders in ZCode:** Need accurate `/bmad-*` prompts, active-initiative tracking, and one-click clean-session launches without memorizing v7's 40+ skill names or editing TOML by hand.
- **Tech leads & multi-repo / worktree teams:** Need the companion to respect `_bmad/` config, shared polyrepo/worktree roots, `built` vs. `done` sign-off boundaries, and external tracker status (`tracker_id` / `tracker_status`).
- **Non-users (explicitly out of scope):** Users running non-ZCode harnesses without MCP Apps / ZCode hooks, or teams expecting BMAD Companion to replace `bmad-agent-po` / `bmad-facilitate` authoring.

## OKRs
*Objective:* Make BMAD Companion a trustworthy, zero-regression daily cockpit for BMAD v7 workspaces while preserving full v6 compatibility. *Confirmed (2026-12-01): Passable (ship floor), Good (target), and Excellent (stretch) bands below are adopted as final.*

| ID | Measure | Current baseline | Passable (Ship floor) | Good (Target) | Excellent (Stretch) | Measurement & timing | Epics |
|---|---|---|---|---|---|---|---|
| **OKR-1 — v7 Prompt Accuracy** | Share of recommended commands in v7 repos that match installed v7 skills without `.agents/skills/` noise or path mangling | ~25% (emits retired `/bmad-ux`, `/bmad-sprint-planning`, and `/bmad-testarch-*`; mangles `initiative-bmad-v7`) | 100% valid installed v7 skills; 0 retired v6 commands in v7 repos; `.agents/skills/` excluded from change triggers | Active initiative + `status: draft` doc detection drives recommendations; paths preserved verbatim in plain focus copy | Dynamic `bmod.toml` + `knowledge.py` routing adapts automatically to any newly installed BMAD module | Automated `node --test` fixture checks + live ZCode workspace scan at release | E01, E02 |
| **OKR-2 — Tree & State Fidelity** | Accurate representation of active initiative, 4-altitude containers, `built` vs. `done`, and `refined: false` gates | Ignores `active_initiative`, `program-*`, `backlog/`, `refined: false`; conflates `built` with `done` | `active_initiative` respected; `built` distinct from `done`; `refined: false` and blockers surfaced; 100% existing v6 tests pass | `program-*`, standalone `epic-*`, `backlog/`, worktree `commondir`, and polyrepo `bmad.workspace` switch and scan cleanly | Full Build → Walkthrough/Code Review → Mark Done loop runs seamlessly in panel and queue | Automated engine/reconcile/panel tests + live ZCode Desktop panel verification | E02, E03, E04 |
| **OKR-3 — Script Safety & Fallback** | Guarded BMAD script execution and resilience when `uv` is missing | Panel cannot run BMAD scripts | Read-only scripts auto-run; mutating/external scripts always confirm with preview; pure-Node fallback works with 0 crashes when `uv` is absent | Clear script output, `.bak` guarantees, and actionable setup/migration prompts in panel | One-click `bmad setup` refresh and `tickets.py` sync verified in tests with and without `uv` on `PATH` | Automated script-bridge & no-`uv` tests + manual panel check | E02, E04 |

### Counter-metrics
- **Backward-compatibility guard (guards OKR-1, OKR-2):** 100% of existing v0.6.0 `node --test "tests/*.test.mjs"` and `check-version-sync.mjs` checks remain green; existing v6 `sprint-status.yaml` / `epics.md` repos incur zero regressions.
- **Latency & polling guard (guards OKR-2, OKR-3):** Workspace scan stays ≤250ms p95 (excluding explicit user-triggered mutating scripts) and 5s panel polling continues dropping zero keystrokes.

## Scope and non-goals
### In now
- **v7 Skill & Recommendation Engine (E01):** Migrate all catalogs, model-scoring profiles, MCP tool descriptions, hook synthesis prompts, and panel actions to BMAD v7 skills; read installed `bmod.toml` records dynamically; query BMAD v7 routing (`knowledge.py` / `tickets.py`) when available with pure-Node fallback; ignore `.agents/skills/` and `.zcode/skills/` git noise; fix path mangling (`initiative-bmad-v7`) in `BMAD_JARGON_STRIP_RE`.
- **v7 Config & Workspace Resolution (E02):** Read `_bmad/config.toml` and `_bmad/custom/{config,rules}.toml` + `*.user.toml`, resolve `core.active_initiative`, `core.output_folder`, `core.standalone`, `modules.tea.test_artifacts`, Git worktree `commondir`, and polyrepo `bmad.workspace`, and detect `status: draft` facilitated docs with open sections.
- **Full 4-Altitude Fractal Tree & Lifecycle States (E03):** Scan `program-*`, `initiative-*`, standalone `epic-*`, and `backlog/`; separate `built` (awaiting human review/walkthrough) from `done`; surface `refined: false` Epic Inception gates, `after`/`blocks` blockers, `hitl` flags, `story-*-plan.md` review blocks, and `tracker_id`/`tracker_status`.
- **Panel v7 Cockpit & Guarded Script Bridge (E04):** Add an active-initiative switcher, v7 status badges/filters (`built`, `refined: false`, blocked), setup/migration banners, and safe panel-triggered execution of BMAD v7 scripts (read-only auto, mutating/external with preview + confirmation).
- **Full v6 Fallback:** Keep existing BMAD v6 `sprint-status.yaml` and `epics.md` scanning and `.bak`-backed reconciliation working alongside v7.

### Later (deferred unless pulled in)
- Visual editor for `_bmad/custom/rules.toml` glob rules inside the panel UI.
- Built-in OAuth/REST clients for Jira, Linear, GitHub, Notion, Trello, or Shortcut inside `bmad-engine.mjs` (handled by BMAD's `tickets.py` via the guarded script bridge).

### Never (non-goals)
- Replacing BMAD-METHOD's own facilitation (`bmad-facilitate`) or PO authoring (`bmad-agent-po`) inside the companion panel.
- Adding npm/external dependencies or a build step (`package.json`) to runtime `scripts/*.mjs` or `assets/panel.html`.
- Hand-editing upstream `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json` from companion runtime code.

### Existing product boundary (v0.6.0 → v7)
| Area | Stays as-is | Changes | Added | Must not change |
|---|---|---|---|---|
| **Runtime & CSP** | Zero-dependency Node 18+ ESM; inline HTML/JS under `unsafeEval: false` | — | Guarded `uv` / BMAD script bridge with pure-Node fallback when `uv` is absent | Zero external npm packages; `escapeHtml()` on all dynamic DOM |
| **MCP Tools** | Existing 9 `bmad_*` tool names and core schemas | Updated v7 skill examples, `active_initiative`-scoped scan, `.agents/skills/` git filter, path-safe jargon cleaner | Additive initiative-switch / guarded script-action tool or actions | Existing callers of `bmad_get_state` / `bmad_update_advisor` / `bmad_queue_manage` never break |
| **Trackers & Backups** | v6 `sprint-status.yaml` / `epics.md` scan & `.bak` reconcile | `built` vs `done` separation; `tickets.toml` v7 fields | `program-*`, `backlog/`, `refined: false`, `after`/`blocks`, `tracker_id` | Never overwrite trackers without `.bak` (unless `backup: false`) or `dryRun: true` fidelity |
| **Panel UI** | 3-tab Work/Queue/Project layout, Palette C tokens, 5s poll guards | Skill labels/commands updated to v7 | Initiative switcher, `built`/`refined`/blocked badges, read-auto/confirm-mutate script triggers | Zero dropped keystrokes during 5s polling; WCAG AA contrast & focus restore |

## Invariants
- **INV-1 — Read-auto, confirm-to-mutate script boundary:** Read-only BMAD scripts (`tickets.py status`, `resolve_config.py`, `knowledge.py`) may run automatically with bounded timeouts; any mutating or external-sync script (`bmad setup`, `bmad migrate`, `tickets.py pull/mirror/mark/move`) MUST present a preview and require explicit user confirmation before execution.
- **INV-2 — Pure-Node resilience without `uv`:** All core scanning, `_bmad/` TOML/YAML config & tracker parsing, active-initiative scoping, and v7 skill routing MUST function cleanly in zero-dependency Node when `uv` or Python is unavailable.
- **INV-3 — Workspace confinement & `.bak` backup integrity:** All file reads, config edits (`_bmad/custom/config.user.toml`), script working directories, and tracker reconciliations remain strictly confined to the resolved `workspaceRoot` (or authorized worktree/polyrepo `_bmad/` root), and tracker writes always create `<file>.bak` backups unless `backup: false`.
- **INV-4 — Upstream skill immutability & zero-eval CSP:** Companion runtime never modifies `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json`, adds zero npm dependencies, and keeps `assets/panel.html` strictly compliant with `unsafeEval: false` and 5s polling input guards.
- **INV-5 — Full v6 backward compatibility:** Existing v6 `sprint-status.yaml` / `epics.md` discovery, reconciliation, and existing MCP tool contracts stay intact alongside v7 (`OKR-1`–`OKR-2` counter-metric).

## Shared nouns and seams
| Noun | What it is | Major states | System of record |
|---|---|---|---|
| **Installed Module (`bmod`)** | A BMAD v7 module discovered from `bmod.toml` (e.g., `method`, `core-tools`, `tea`, `founder`, `creative`, `toolsmith`) | `current`, `stale-scripts`, `missing` | `{skills-root}/bmod-*/bmod.toml` + `_bmad/` |
| **Workspace Context** | Resolved `_bmad/` config root (single repo, Git worktree `commondir`, or polyrepo `bmad.workspace`) | `v7-configured`, `v7-stale`, `v6-legacy`, `uninitialized` | `_bmad/config.toml` + `_bmad/custom/*.toml` |
| **Active Initiative / Container** | The currently focused `program-*`, `initiative-*`, or standalone `epic-*` folder | `draft`, `in-progress`, `built`, `done` | `_bmad/custom/config.user.toml` (`core.active_initiative`) |
| **Ticket / Entry** | A unit in `tickets.toml` (`[[initiative]]`, `[[epic]]`, `[[entry]]`) or `backlog/` | `backlog`, `refined: false` (epic), `ready`, `in-progress`, `built`, `done`, `blocked` | `tickets/tickets.toml` + `story-*-plan.md` |
| **Script Action** | A guarded invocation of a BMAD v7 helper script from MCP or panel | `read-only` (auto), `mutating-preview` (pending confirm), `executed`, `unavailable-uv` | `scripts/bmad-engine.mjs` script bridge |

### External seams
- **BMAD v7 Skills & Scripts (`_bmad/scripts/`, `_bmad/method/scripts/tickets.py`, `uv`):** Companion queries read-only scripts when `uv` is available and dispatches mutating scripts only after panel confirmation; falls back to pure-Node parsers when `uv` is absent.
- **ZCode Host & MCP App Bridge (`window.parent.postMessage`, `ListModels`, `CreateSession`):** Panel communicates exclusively via MCP Apps JSON-RPC; clean-session launches and queued sessions pass valid v7 `/bmad-*` commands and `providerId/modelId` selections.
- **Git & Multi-Repo Workspaces (`git status`, `commondir`, `git config bmad.workspace`):** Bounded `git` subprocesses resolve worktree/polyrepo roots and exclude `.agents/skills/` and `.zcode/skills/` noise from code-change triggers.

## Journeys
- **UJ-1 — Active v7 Workspace Orientation (Solo builder):** User opens ZCode in a BMAD v7 repo with `initiative-bmad-v7` active and a draft PRD open; companion reads `active_initiative`, excludes `.agents/skills/` noise, and recommends continuing the PRD or slicing with Sofia (`bmad-agent-po`) using valid v7 commands (E01, E02).
- **UJ-2 — Build → Sign-off Lifecycle (`built` vs. `done`):** Builder finishes coding a ticket via `bmad-build`; story transitions to `built` (awaiting sign-off) instead of `done`; panel surfaces Walkthrough / Code Review actions and only marks `done` after explicit sign-off or orchestrator confirmation (E03, E04).
- **UJ-3 — Guarded Script & Initiative Switching from Panel:** User switches active initiative from `initiative-bmad-companion` to `initiative-bmad-v7` in the Project tab, sees a stale-scripts notice, clicks Refresh Setup, reviews the preview confirmation, and runs `setup.py` safely (or gets a clear fallback message if `uv` is missing) (E02, E04).

## Epic map
### E01 — v7 Skill Catalog, Routing & Recommendation Engine Fixes
Replace all retired v6 commands across `bmad-engine.mjs`, `mcp-server.mjs`, `hook-runner.mjs`, `panel.html`, and `skills/bmad-companion/SKILL.md` with BMAD v7 skills; discover installed `bmod.toml` modules dynamically; query BMAD v7 routing (`knowledge.py`) when `uv` is available with pure-Node fallback; filter `.agents/skills/` and `.zcode/skills/` out of git change triggers; and fix `BMAD_JARGON_STRIP_RE` path mangling.
- *Outcome checked when done:* Zero retired v6 commands emitted in v7 workspaces; live `initiative-bmad-v7` recommendations point to the active draft/next v7 step without path mangling (`OKR-1`).
- *Depends on:* None (take this epic first because dead v6 prompts and wrong recommendations affect every user immediately).

### E02 — `_bmad/` Config, Active Initiative & Worktree/Polyrepo Resolution
Parse `_bmad/config.toml` and `_bmad/custom/*.toml` / `*.user.toml`, resolve `core.active_initiative`, `core.output_folder`, `core.standalone`, and `modules.tea.test_artifacts`, detect `status: draft` facilitated documents with open sections, resolve Git worktree `commondir` and polyrepo `bmad.workspace` roots, and detect stale `_bmad/` scripts or v6 migration candidates (preserving full v6 fallback).
- *Outcome checked when done:* Scanner scopes metrics and recommendations to `active_initiative`, resolves worktree/polyrepo `_bmad/` layouts, and works in pure Node even without `uv` (`OKR-1`, `OKR-2`, `OKR-3`).
- *Depends on:* E01 skill/module catalog alignment.

### E03 — 4-Altitude Fractal Tree, `built` Lifecycle & Dependency Reconciliation
Scan `program-*` (`[[initiative]]`), standalone `epic-*`, and `backlog/` containers; separate `built` from `done`; surface `refined: false` Epic Inception gates, `after`/`blocks` blockers, `hitl` flags, `story-*-plan.md` `## Code Review` blocks, and read-only `tracker_id`/`tracker_status` metadata across scanning, queue ordering, and `.bak`-safe reconciliation.
- *Outcome checked when done:* `built` stories stay distinct from `done` until signed off, `refined: false` epics trigger inception instead of coding, and v6 YAML reconciliation remains 100% intact (`OKR-2`).
- *Depends on:* E02 active-container and config resolution.

### E04 — Panel v7 Cockpit & Guarded Script Bridge
Add the active-initiative switcher, `built` / `refined: false` / blocked badges and filters, v7 setup/migration banners, Build → Walkthrough/Review → Mark Done workflow controls, and the guarded BMAD script runner (`read-auto`, `confirm-to-mutate` with preview) in `assets/panel.html` and `mcp-server.mjs`.
- *Outcome checked when done:* Users can switch initiatives, inspect v7 lifecycle states, and safely preview/run BMAD scripts from the panel under strict CSP and polling guards (`OKR-2`, `OKR-3`).
- *Depends on:* E02 config/script bridge primitives and E03 lifecycle data model.

*First epic recommended:* **E01** (fixes broken v6 commands and wrong live prompt suggestions immediately).

## Deferred decisions and risks
| ID | Decision / Risk | Status / Resolution | Owner | Reference |
|---|---|---|---|---|
| **OQ-1 — `tickets.py` write concurrency** | Whether panel-triggered `tickets.py` mutations and `reconcileWorkspaceTrackers` share a lock or `.bak` convention when both touch `tickets.toml` | **Resolved (2026-12-01, `AD-24`):** Single-writer split — `tickets.py` owns `tickets.toml` structural writes (`add`/`move`) while story execution status (`built`, `done`, `in-review`, `blocked`) lives in `plan-<id>-*.md` frontmatter (`reconcileWorkspaceTrackers` never injects `status` into v7 `tickets.toml` `[[entry]]` blocks). Both serialize per `effectiveRoot` via `workspaceMutationLock` with `.bak` pre-snapshots unless `backup: false`. | Winston (`bmad-agent-architect`) | [arch-spine-bmad-v7.md](../arch-spine-bmad-v7/arch-spine-bmad-v7.md) (`AD-24`) |
| **OQ-2 — `rules.toml` surfacing** | Whether `E02` displays active `_bmad/custom/rules.toml` matches read-only in the Project tab or keeps them internal to hook/context injection | **Resolved (2026-12-01, E04 UX):** Keep `_bmad/custom/rules.toml` out of the main Project flow by default (preserving anti-clutter and the `Later` deferral of a rules editor). When `v7Context.activeRulesCount > 0`, show at most one collapsed neutral disclosure (`▸ Active Rules (N)`) inside `#v7ContextCard` revealing read-only path-pattern labels; render nothing when `0`. | Sally (`bmad-agent-ux-designer`) / Sofia (`bmad-agent-po`) | [ux-epic-v7-cockpit/EXPERIENCE.md](../tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md) |
| **Risk — `uv` absent on user machines** | Public users may have Node without Python/`uv`; pure-Node fallback (`INV-2`) prevents hard failures while degrading script-bridge actions cleanly | **Active Risk (Mitigated by `INV-2`, `AD-22`):** Pure-Node scanning and initiative switching run with zero `uv` dependency; explicit script actions return structured `unavailable-uv` guidance without spawning processes. | E02, E04 | Before E02 closes |
