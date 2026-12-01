---
title: "BMAD Companion v7 Compatibility & Enhancement — Architecture Spine"
template: arch-spine
label: "Architecture Spine"
version: 1.0.0
category: delivery
status: final
altitude: initiative
paradigm: functional core / imperative shell (shared-kernel engine + thin adapters)
created: "2026-12-01"
updated: "2026-12-01"
binds: [R1, R2, R3, R4, C1, C2, C3, C4, C5, OKR-1, OKR-2, OKR-3, OQ-1]
sources:
  - _bmad-output/initiative-bmad-v7/initiative-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md
  - _bmad-output/initiative-bmad-companion/architecture-bmad-companion/architecture-bmad-companion.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md
  - scripts/bmad-engine.mjs
  - scripts/mcp-server.mjs
  - scripts/hook-runner.mjs
  - assets/panel.html
  - _bmad/scripts/config_utils.py
  - _bmad/scripts/resolve_config.py
  - _bmad/scripts/knowledge.py
  - _bmad/scripts/bmod_utils.py
  - _bmad/scripts/setup_check.py
  - _bmad/method/scripts/tickets.py
---

# BMAD Companion v7 Compatibility & Enhancement — Architecture Spine

Initiative-altitude consistency contract for BMAD Companion's v7 compatibility delta (`E01`–`E04`), covering dynamic `bmod.toml` module discovery, `_bmad/` TOML layer resolution, linked-worktree (`commondir`) and polyrepo (`bmad.workspace`) root lookup, `built`-vs-`done` lifecycle separation, and the guarded BMAD v7 script runner. Brownfield: inherits the shipped `0.6.0` baseline spine (`AD-1`–`AD-18`) without renumbering and allocates new cross-epic invariants starting at `AD-19`.

## Table of Contents

- [Context and inherited invariants](#context-and-inherited-invariants)
- [Coupling radar](#coupling-radar)
- [Design paradigm and boundaries](#design-paradigm-and-boundaries)
- [AI and probabilistic boundaries](#ai-and-probabilistic-boundaries)
- [Invariants and decisions](#invariants-and-decisions)
- [Consistency conventions](#consistency-conventions)
- [Stack](#stack)
- [Structural seed and operations](#structural-seed-and-operations)
- [Contract index](#contract-index)
- [Capability map](#capability-map)
- [Explicitly deferred decisions](#explicitly-deferred-decisions)
- [Open questions](#open-questions)

## Context and inherited invariants

This spine binds [the v7 initiative](../initiative-bmad-v7.md) (`R1`–`R4`, `C1`–`C5`) and [the v7 PRD](../prd-bmad-v7/prd-bmad-v7.md) (`E01`–`E04`, `OKR-1`–`OKR-3`, `INV-1`–`INV-5`, `OQ-1`–`OQ-2`) over the shipped `0.6.0` runtime (`scripts/bmad-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `assets/panel.html`).

### Target OKRs & Hard Invariants

| ID | Threshold / Rule | Spine Check |
| --- | --- | --- |
| `OKR-1` (Passable) | 100% valid installed v7 skills; 0 retired v6 commands; `.agents/skills/` & `.zcode/skills/` excluded from change triggers; paths (`initiative-bmad-v7`) preserved verbatim | `AD-19`, `AD-21` |
| `OKR-2` (Passable) | `core.active_initiative` respected; `built` distinct from `done`; `refined: false` and blockers surfaced; 100% existing v6 tests pass | `AD-20`, `AD-21`, `AD-24`, `AD-25` |
| `OKR-3` (Passable) | Read-only scripts auto-run; mutating/external-sync scripts confirm with preview; pure-Node fallback runs with 0 crashes without `uv` | `AD-19`–`AD-23` |
| Counter-metrics | `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` 100% green; workspace scan ≤ 250ms p95; 0 dropped keystrokes under 5s polling | `AD-7`, `AD-10`, `AD-16`, `AD-20` |
| `INV-1` / `C1` | Read-auto, confirm-to-mutate script boundary | `AD-22` |
| `INV-2` / `C2` | Pure-Node resilience without `uv` | `AD-19`, `AD-20`, `AD-21`, `AD-23` |
| `INV-3` / `C3` | Workspace confinement & `.bak` integrity | `AD-6`, `AD-20`, `AD-22`, `AD-24` |
| `INV-4` / `C4` | Upstream skill immutability, zero npm deps, `unsafeEval: false` CSP, 5s polling guards | `AD-1`, `AD-9`, `AD-10`, `AD-19`, `AD-25` |
| `INV-5` / `C5` | Full v6 `sprint-status.yaml` / `epics.md` & existing 9 MCP tool backward compatibility | `AD-14`, `AD-21`, `AD-24`, `AD-25` |

### Inherited Baseline Invariants (`AD-1`–`AD-18`)

Inherited from [the baseline architecture spine](../../initiative-bmad-companion/architecture-bmad-companion/architecture-bmad-companion.md) (read-only handles; IDs preserved without renumbering):

| ID | Short Title | Status Under v7 |
| --- | --- | --- |
| `AD-1` | Zero-dependency functional core (`node:*` only, hand-rolled parsers, single-file panel) | **Inherited as-is**; extends hand-rolled TOML parser for `[section]` & multi-line strings (`AD-19`, `AD-21`) |
| `AD-2` | Dependency direction: adapters → core, never reverse | **Inherited as-is** |
| `AD-3` | Single state gateway (`savePersistedState` / `loadPersistedState`) | **Inherited as-is**; `config.user.toml` edits sit beside `state.json` via dedicated `setActiveInitiative` (`AD-23`) |
| `AD-4` | Read-only scan, explicit reconcile, `.bak` backup + dry-run + audit ledger | **Extended by `AD-24`** (`OQ-1` settlement: v7 status writes vs `tickets.toml` ownership) |
| `AD-5` | Evidence-gated smart status; deterministic primary, optional LLM secondary | **Extended by `AD-24`** (`built` awaits sign-off instead of collapsing to `done`) |
| `AD-6` | Workspace path confinement with normalized `/` `relPath`s | **Extended by `AD-20`** (authorized worktree/polyrepo root allowlist) |
| `AD-7` | Bounded scan envelope (`SCAN_LIMITS`: depth 4, 30KB reads, 2500ms git timeout) | **Inherited as-is**; `_bmad/` config & `bmod.toml` reads use direct `fs` stat/read without unbounded walks (`AD-19`, `AD-20`) |
| `AD-8` | Recommendation regex, `plainTitle`/`plainSummary`, 4-profile model scoring | **Extended by `AD-19`** (skills validated against v7 `bmod.toml` catalog; path-safe jargon filter) |
| `AD-9` | MCP Apps `postMessage` bridge & `unsafeEval: false` CSP | **Inherited as-is** |
| `AD-10` | 5s polling non-interference state machine & draft preservation | **Inherited as-is**; script confirmation dialogs share `isOverlayOpen()` guard (`AD-25`) |
| `AD-11` | Queue ledger ownership & 15-action lifecycle (`manageBmadTaskQueue`) | **Extended by `AD-24`** (queue completion respects `built` vs `done` story sign-off semantics) |
| `AD-12` | Standalone generated workflow artifacts (`.dwf.ts` + `queue-step-updater.mjs`) | **Inherited as-is** |
| `AD-13` | Hook stdout isolation (single JSON line) & root resolution | **Inherited as-is**; `buildSessionStartContext` emits v7-valid prompts (`AD-19`) |
| `AD-14` | Additive MCP envelope & version tri-sync (`check-version-sync.mjs`) | **Extended by `AD-25`** (additive `v7Context` fields + `bmad_v7_action` tool) |
| `AD-15` | OS automation fallback ladder (clipboard → keystrokes) | **Inherited as-is** |
| `AD-16` | One-command deterministic verification (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`) | **Inherited as-is**; extended with `uv`-present, no-`uv`, worktree, polyrepo, and script-bridge fixtures |
| `AD-17` | Unified in-iframe overlay controller & 3-tab IDs (`work` / `queue` / `project`) | **Extended by `AD-25`** (`script-confirm` overlay kind) |
| `AD-18` | Rolling 3-conversation memory & jargon-free focus hero | **Inherited as-is** |

## Coupling radar

Cross-epic dependencies swept from `initiative-bmad-v7.md` and `prd-bmad-v7.md`:

1. **Shared `bmad-engine.mjs` scan pipeline (`E01` → `E02` → `E03` → `E04`):** `E01`–`E03` all modify `scanBmadWorkspace` (`scripts/bmad-engine.mjs:1805`). Without a fixed internal pipeline order — (1) resolve `_bmad/` roots (`AD-20`), (2) resolve `_bmad/` TOML config (`AD-21`), (3) discover installed `bmod.toml` skills/modules (`AD-19`), (4) scan active container fractal tree (`E03` / `AD-24`), (5) synthesize v7-valid recommendations (`E01` / `AD-8`) — parallel or sequential edits would re-introduce retired v6 fallbacks or scan the wrong container.
2. **Optional `uv` vs pure-Node parity (`E01`, `E02`, `E04`):** `knowledge.py`, `resolve_config.py`, `tickets.py`, `setup.py`, and `migrate_v6.py` require `uv` + Python ≥ 3.11 (`# /// script`), whereas `scanBmadWorkspace` MUST stay ≤ 250ms p95 and crash-free with zero `uv` (`OKR-3`, `INV-2`). Therefore `scanBmadWorkspace` uses pure-Node parsers as its hot path (`AD-19`–`AD-21`), invoking `uv` only via bounded/cached `knowledge.py` enrichment when available or explicit `bmad_v7_action` calls (`AD-22`).
3. **`tickets.py` vs `reconcileWorkspaceTrackers` write collision (`E03`, `E04`, `OQ-1`):** Code inspection reveals `_bmad/method/scripts/tickets.py:2313-2351` writes story `status` to `plan-<id>-*.md` frontmatter and rejects unknown `status` keys in `tickets.toml` (`ENTRY_KEYS` at `tickets.py:2604`), whereas `bmad-engine.mjs:3748-3902` currently writes `status = "..."` directly inside `tickets.toml` `[[entry]]` blocks. Resolved in `AD-24`.
4. **Shared panel overlay & polling safety (`E04`, `AD-10`, `AD-17`):** Script confirmation previews and active-initiative switches MUST run inside `assets/panel.html`'s existing `openOverlay` controller and `pendingWorkspaceState` guards so 5s polling never drops inputs or overwrites an open confirmation dialog (`AD-25`).

## Design paradigm and boundaries

**Functional core / imperative shell** (`AD-2`): `scripts/bmad-engine.mjs` owns all v7 discovery, TOML/YAML/frontmatter parsing, root confinement, tree scanning, recommendation routing, reconciliation, and guarded script execution. Adapters (`scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `assets/panel.html`) remain stateless translators with zero domain logic.

Inside `scripts/bmad-engine.mjs`, v7 adds five cohesive internal boundaries (pure modules/functions inside the single zero-dep ESM engine or sibling `scripts/*.mjs` helpers imported only by `bmad-engine.mjs`):

| Subsystem | Responsibility | System of Record / Inputs |
| --- | --- | --- |
| `WorkspaceResolver` (`AD-20`) | Resolve `effectiveRoot`, linked-worktree `commondir`, polyrepo `bmad.workspace`, and authorized confinement allowlist | `.git` file, `commondir`, `<commonGitDir>/config`, `_bmad/` ancestry |
| `BmadConfigResolver` (`AD-21`) | Merge `[bmod.config_defaults]` → `_bmad/config.toml` → `_bmad/custom/config*.toml` → `config.user.toml`; classify `workspaceMode`; detect draft docs | `_bmad/config.toml`, `_bmad/custom/*.toml`, `{output_folder}/` |
| `ModuleCatalog` (`AD-19`) | Discover installed `bmod.toml` modules, `retired.toml`, `help/routing.toml`, optional cached `knowledge.py --digest`, stale-script drift | `{skills-root}/**/bmod.toml`, `_bmad/<mod>/scripts/` |
| `FractalTreeScanner` (`AD-24`, `E03`) | Walk `program-*`, `initiative-*`, `epic-*`, `backlog/` scoped to `active_initiative`; keep `built` distinct from `done`; surface `refined`, `after`/`blocks`, `hitl`, `tracker_id` | `tickets.toml`, `*-plan.md`, `story-*.md`, `sprint-status.yaml` (v6) |
| `ScriptBridge` (`AD-22`, `AD-23`) | Enforce Tier-1 read-auto vs Tier-2 preview-confirm token protocol, bounded `uv` spawn, no-`uv` fallback, `.bak` pre-snapshots, serialized workspace lock | `BMAD_SCRIPT_REGISTRY`, `uv`, `_bmad/` & `bmad` skill scripts |

```mermaid
flowchart LR
  Panel["assets/panel.html (3 tabs + overlay)"] -->|"postMessage JSON-RPC (tools/call)"| Host["ZCode Desktop Host"]
  Host -->|"stdio JSON-RPC"| Mcp["scripts/mcp-server.mjs (9 tools + bmad_v7_action)"]
  Hooks["hooks/hooks.json (4 events)"] --> Runner["scripts/hook-runner.mjs"]
  Mcp --> Engine["scripts/bmad-engine.mjs (Core)"]
  Runner --> Engine
  Engine --> WR["WorkspaceResolver (worktree / polyrepo / confinement)"]
  Engine --> CR["BmadConfigResolver (pure-Node TOML layers + drafts)"]
  Engine --> MC["ModuleCatalog (bmod.toml + routing.toml + retired.toml)"]
  Engine --> FT["FractalTreeScanner + Reconciler (.bak + lock)"]
  Engine --> SB["ScriptBridge (Tier 1 auto / Tier 2 token-confirmed)"]
  SB -->|"uv available + allowlisted"| UvScripts["uv run (_bmad/scripts & bmad/scripts)"]
  SB -.->|"uv absent (INV-2)"| PureFallback["Pure-Node fallback / unavailable-uv response"]
```

## AI and probabilistic boundaries

1. **Deterministic primary, probabilistic secondary (`AD-5`, `INV-2`):** All root resolution, TOML merging, module catalog discovery, skill validation, `built`/`done` status evaluation, blocker resolution, and script safety classification are 100% deterministic in Node. The only LLM calls remain (a) optional `Stop`-hook `tryOptionalAiTurnSynthesis` (`hook-runner.mjs:97`, bounded at `4500ms`) and (b) explicit `bmad_update_advisor` calls from the host agent.
2. **Dynamic skill & routing grounding (`AD-19`):** Neither `tryOptionalAiTurnSynthesis` nor `bmad_update_advisor` may force retired v6 skill names onto a v7 workspace. In `v7-configured` / `v7-stale` workspaces, `buildRecommendations` validates `skill` against the discovered installed v7 catalog (`ModuleCatalog`) + `retired.toml` map, rejecting or remapping retired v6 commands before emitting recommendations (`OKR-1`).
3. **Least-privilege script execution & prompt-injection guardrail (`AD-22`, `INV-1`):** An LLM-generated recommendation or `Stop` synthesis CANNOT trigger a Tier-2 mutating script (`setup.py`, `migrate_v6.py --clean`, `tickets.py mark/pull/mirror/add/move`). Only explicit user interaction in `assets/panel.html` follows the two-step `preview` → human confirmation → `execute` with matching `confirmationToken` flow. No arbitrary CLI flags or paths outside `BMAD_SCRIPT_REGISTRY` are accepted.
4. **Telemetry & verification gates:** Deterministic `node --test` fixtures verify zero retired commands (`OKR-1`), zero `uv` crashes (`OKR-3`), and Tier-2 refusal without confirmation (`INV-1`). `scanBmadWorkspace` records `scanDurationMs` and `uvAvailable` in `v7Context` to audit the ≤ 250ms p95 latency counter-metric.

## Invariants and decisions

### AD-19 — Installed Module & Skill Catalog Discovery (`bmod.toml` + `knowledge.py` / Pure-Node Fallback) [ADOPTED]

- **Binds:** `E01`, `E02`; `R1`; `C2`, `C4`, `C5`; `OKR-1`
- **Prevents:** Retired v6 commands (`/bmad-ux`, `/bmad-architecture`, `/bmad-prd`, `/bmad-sprint-planning`, `/bmad-help`, `/bmad-testarch-*`, `/bmad-product-brief`, `/bmad-spec`, `/bmad-create-epics-and-stories`, `/bmad-prfaq`, `/bmad-correct-course`, `/bmad-pm`) leaking into v7 workspaces; upstream `.agents/skills/` / `.zcode/skills/` updates triggering code-change recommendations; `BMAD_JARGON_STRIP_RE` mangling folder paths such as `initiative-bmad-v7`.
- **Rule:**
  1. **Skills root discovery:** `discoverSkillRoots(workspaceRoot, resolvedBmadRoots)` scans candidate directories in precedence order matching `_bmad/scripts/config_utils.py:28-50, 912-941` — project-local roots (`.zcode/skills`, `.agents/skills`, `.claude/skills`, `.agent/skills`, `.codex/skills`, `.cursor/skills`, `.windsurf/skills`, `skills` under inner → outer `_bmad/` roots) followed by `homedir()` equivalents, deduplicated via `realpathSync`. Supports flat (`<root>/<skill>/`) and 1-level grouped (`<root>/<module>/<skill>/`) trees. First root owning a skill folder wins.
  2. **Pure-Node manifest & routing parsing:** Extend `scripts/bmad-engine.mjs`'s zero-dep TOML parser with `parseTomlDocument(text)` supporting `[table]` headers, `[a.b]` nested tables, `[[array_of_tables]]`, dotted keys (`"a.b"`), inline tables (`{ ... }`), inline arrays (`[ ... ]`), and multi-line strings (`'''...'''`, `"""..."""`). Parse `[bmod]` (`code`, `version`, `skills`, `scripts`, `config_defaults`, `config_questions`), `[skill]` (`bmod`, `help.{persona,phase,when,not_when,writes,after}`), `retired.toml` (`renamed`, `removed`), and `help/routing.toml` (`[[routes]]`).
  3. **Optional `knowledge.py` enrichment:** When `uv` is available (`AD-22`), `bmad-engine.mjs` may query `_bmad/scripts/knowledge.py --digest` (bounded `2500ms`, cached by `{roots, maxMtime}` so repeat 5s panel polls stay ≤ 5ms overhead and total scan stays ≤ 250ms p95). When `uv` is absent or times out, pure-Node `bmod.toml` + `routing.toml` data supplies 100% of installed skills, module metadata, and routing (`INV-2`).
  4. **Stale-script & unmet-question detection (`setup_check.py` parity):** Compare each module's declared `scripts` in `bmod.toml` against `<effectiveRoot>/_bmad/<bmod.code>/scripts/` (byte/size match) and check `bmod.config_questions` against merged `_bmad/` config (`AD-21`) to flag `staleScripts` / `unansweredQuestions` in `v7Context` (`R2`).
  5. **Skills-folder git noise filter & path-safe jargon strip:** `runGitInfo` (`scripts/bmad-engine.mjs:1313`) classifies changes under `.agents/skills/`, `.zcode/skills/`, `.claude/skills/`, and `skills-lock.json` separately from product/code changes so `buildRecommendations` ignores upstream skill installs (`R1`). `BMAD_JARGON_STRIP_RE` (`scripts/bmad-engine.mjs:2855-2865`) MUST use start/whitespace boundaries (`(?:^|(?<=\s))` rather than `\b`) for bare `bmad-*` tokens so hyphenated path segments like `initiative-bmad-v7` or `bmad-companion` are preserved verbatim (`OKR-1`).
- **Why:** Replicating `config_utils.py`'s discovery order and parsing `bmod.toml` in pure Node eliminates retired v6 commands immediately while keeping scans ≤ 250ms and resilient without `uv`.

### AD-20 — Worktree (`commondir`) & Polyrepo (`bmad.workspace`) `_bmad/` Root Resolution [ADOPTED]

- **Binds:** `E02`, `E03`, `E04`; `R2`; `C2`, `C3`, `C5`; `OKR-1`, `OKR-2`, `OKR-3`
- **Prevents:** Linked git worktrees missing `_bmad/` or `config.user.toml`; polyrepo child repos ignoring shared workspace `_bmad/` config; spawning slow `git` subprocesses on every 5s poll; `..` traversal escaping workspace confinement (`C3`).
- **Rule:**
  1. **Three-phase `_bmad/` discovery (pure `fs`, zero `git` subprocesses in hot path):** Replicate `_bmad/scripts/config_utils.py:136-180, 403-665` in `resolveBmadRoots(workspaceRoot)`:
     - **Phase 1 (Local walk-up):** Walk `(start, *parents)` for `_bmad/`. When resolving standalone/inner repo root, stop at enclosing linked-worktree or `.git` boundary.
     - **Phase 2 (Linked worktree `commondir`):** If `<candidate>/.git` is a regular file starting with `gitdir:`, resolve `gitdir`; if `<gitdir>/commondir` exists (skipping submodules which lack `commondir`), resolve `commonGitDir`, map `mainRoot = dirname(commonGitDir)` + relative subpath, and walk up from `mainRoot` for `_bmad/`.
     - **Phase 3 (Polyrepo `bmad.workspace`):** Read `[bmad] workspace = ...` directly from `<commonGitDir>/config` (or `.git/config`) using a pure-Node INI helper (mirroring `config_utils.py:403-554`) to resolve the linked workspace root and produce `workspaceLink` diagnostics (`ok | missing | missing_bmad | invalid | unreadable | not_dir`).
  2. **Outer/inner inheritance order:** If the innermost `_bmad/` sets `core.standalone = true`, `bmadRoots = [innerRoot]`. Otherwise, if an outer workspace `_bmad/` exists (linked `bmad.workspace` or ancestor `_bmad/`), `bmadRoots = [outerRoot, innerRoot]`. `effectiveRoot = bmadRoots[bmadRoots.length - 1]`.
  3. **Authorized confinement allowlist (`INV-3`):** `resolveAuthorizedRoots(workspaceRoot)` returns `[workspaceRoot, ...bmadRoots, resolvedOutputFolder]` (canonicalized with `realpathSync`). Every artifact read, config read, and script `cwd` must resolve inside one of these verified roots; `..` traversal outside them is rejected (`AD-6`). Cross-boundary personal overrides (`config.user.toml`) from a linked worktree's main checkout are **read-only** (`config_utils.py:784-797`).
- **Why:** Reading `.git` / `commondir` / `.git/config` directly via `node:fs` takes < 2ms, guarantees zero crashes without `uv`, and satisfies `C3` confinement across worktrees and polyrepos.

### AD-21 — `_bmad/` Central TOML Layer Precedence & Pure-Node Config Resolver [ADOPTED]

- **Binds:** `E02`, `E03`, `E04`; `R2`; `C2`, `C3`, `C5`; `OKR-2`, `OKR-3`
- **Prevents:** Divergence between `resolve_config.py` and Node config resolution; `core.active_initiative` being ignored; scanning inactive initiatives in multi-initiative repos; breaking v6 `_bmad/bmm/config.yaml` repos.
- **Rule:**
  1. **Exact layer merge precedence (lowest → highest, matching `config_utils.py:1130-1178`):**
     1. Installed module `[bmod.config_defaults]` (`modules.<code>.<key>`)
     2. `<root>/_bmad/config.toml` (outer → inner)
     3. `<root>/_bmad/custom/config.toml` (team overrides, outer → inner)
     4. `<root>/_bmad/custom/config.user.toml` (personal overrides, or read-only main-checkout fallback in a linked worktree when missing locally, outer → inner)
  2. **Structural merge & `{project-root}` expansion:** Tables merge recursively; keyed arrays-of-tables (`code` / `id`) merge by identity; other arrays append (`config_utils.py:871-909`). Outer-layer `{project-root}` and relative path fields (`output_folder`, `*_folder`, `*_dir`, `*_path`, `*_file`, `design_system`) anchor to their owning root; inner-layer `{project-root}` resolves to `effectiveRoot`.
  3. **Resolved fields & workspace classification:** Resolve `core.project_name`, `core.output_folder` (fallback `<effectiveRoot>/_bmad-output`), `core.active_initiative` (relative to `output_folder`), `core.standalone`, `modules.tea.test_artifacts`, `modules.method.repo_topology`, `[core.models]`, `[core.capabilities]`. Classify `workspaceMode`:
     - `"v7-configured"`: `_bmad/config.toml` exists and no stale scripts / unanswered questions.
     - `"v7-stale"`: `_bmad/config.toml` exists with `staleScripts.length > 0` or `unansweredQuestions.length > 0`.
     - `"v6-legacy"`: No v7 `_bmad/config.toml`, but v6 `sprint-status.yaml`, `epics.md`, or `_bmad/bmm/config.yaml` exists (or pre-`tickets/` v7 layout needing `bmad migrate`).
     - `"uninitialized"`: Neither v7 `_bmad/config.toml` nor v6 artifacts found.
  4. **Active-initiative scoping & draft detection:** When `core.active_initiative` is set and exists under `output_folder`, metrics, `epics`, `stories`, and `recommendations` prioritize/scope to that active container (while listing all top-level containers in `availableInitiatives[]` for switching). Scan `{output_folder}/{active_initiative}` (or `{output_folder}`) for facilitated Markdown docs with frontmatter `status: draft` containing open section markers (`<!-- open -->`, `Open question:`, `Unknown:`), emitting `draftDocs[]` so `buildRecommendations` offers continuing/finalizing them (`R2`, `UJ-1`).
  5. **v6 preservation (`INV-5`):** In `v6-legacy` workspaces, `detectWorkspaceProfile`, `sprint-status.yaml`, and `epics.md` scanning run identically to `0.6.0`.
- **Why:** Matching `resolve_config.py` layer-for-layer in Node ensures identical behavior with or without `uv` (`OKR-2`, `OKR-3`).

### AD-22 — Guarded BMAD Script Bridge: Tiered Safety & Preview-Confirm Protocol [ADOPTED]

- **Binds:** `E01`, `E02`, `E04`; `R1`, `R2`, `R4`; `C1`, `C2`, `C3`; `OKR-3`
- **Prevents:** Unconfirmed mutating or external-sync scripts rewriting `_bmad/`, `tickets.toml`, or external trackers; command injection via arbitrary script paths/flags; crashes when `uv` is missing from `PATH`.
- **Rule:**
  1. **Closed allowlist (`BMAD_SCRIPT_REGISTRY`):** Only named script actions defined in `scripts/bmad-engine.mjs` may execute, always via `execFile` / `spawn` with `shell: false`, `cwd = effectiveRoot` (verified inside `resolveAuthorizedRoots`), and `uv run --no-cache <resolvedScriptPath>`:
     - **Tier 1 (`read-only`, auto-run permitted, timeout `8000ms`):**
       - `resolve-config`: `_bmad/scripts/resolve_config.py` (`--project-root`, `--key`, `--check`)
       - `knowledge-digest` / `knowledge-search`: `_bmad/scripts/knowledge.py` (`--digest` / `--search` / `--templates`)
       - `tickets-status` / `tickets-next`: `_bmad/method/scripts/tickets.py` (`status` / `next` / `find`)
       - `setup-status`: `<bmad-skill>/scripts/setup.py` (`--status` / `--list-config-questions`)
       - `migrate-check`: `<bmad-skill>/scripts/migrate_v6.py` (without `--clean`)
     - **Tier 2 (`mutating` / `external-sync`, preview + explicit confirmation REQUIRED, timeout `30000ms`):**
       - `setup-refresh`: `<bmad-skill>/scripts/setup.py` (refreshes `_bmad/` scripts & module defaults; supports `--module`, `--module-answers`, `--remove-retired`, `--remove-copies`)
       - `migrate-clean`: `<bmad-skill>/scripts/migrate_v6.py --clean` (backs up `_bmad/` and cleans v6 leftovers)
       - `tickets-mark`: `_bmad/method/scripts/tickets.py mark` (updates `plan-*.md` status/assignee/blocked)
       - `tickets-pull` / `tickets-mirror` / `tickets-add` / `tickets-move` / `tickets-note`: `_bmad/method/scripts/tickets.py` mutating/sync subcommands
  2. **Two-phase Preview-Confirm Token Protocol (`INV-1`):**
     - Tier-2 actions called with `mode: "preview"` spawn **zero mutating processes** (using deterministic Node inspection or read-only `--status`/dry discovery only) and return a `ScriptPreview` (`{ ok: true, tier: "mutating", actionId, commandDisplay, summary, targetPaths, sideEffects, confirmationToken }`). `confirmationToken` is an HMAC/SHA-256 digest over `{ actionId, normalizedArgs, effectiveRoot, issuedAtBucket }` verified server-side.
     - Tier-2 actions called with `mode: "execute"` MUST fail with a structured error (`isError` / `{ ok: false, error }`) unless `confirmed === true` and `confirmationToken` matches the exact `{ actionId, normalizedArgs, effectiveRoot }`. Canceling or closing the preview overlay spawns zero processes and touches zero files.
  3. **No-`uv` fallback (`INV-2`, `OKR-3`):** `probeUvAvailability()` checks `uv --version` (timeout `1500ms`, cached per process/TTL, honoring `BMAD_COMPANION_DISABLE_UV=1` for deterministic tests). When `uv` is unavailable:
     - Background scan callers silently use pure-Node equivalents (`AD-19`–`AD-21`).
     - Explicit panel script-bridge calls return `{ ok: false, status: "unavailable-uv", actionId, fallbackMessage: "uv is required to run BMAD v7 Python scripts. Pure-Node scanning remains active; install uv (https://docs.astral.sh/uv/) and retry.", pureNodeAvailable: ... }` **without spawning `uv`**.
- **Why:** Enforcing the Tier-1/Tier-2 split and server-verified `confirmationToken` in `bmad-engine.mjs` (never solely in panel JS) guarantees `INV-1` holds for both panel clicks and direct MCP callers.

### AD-23 — Active Initiative Switching & Surgical `config.user.toml` Writer [ADOPTED]

- **Binds:** `E02`, `E04`; `R2`, `R4`; `C2`, `C3`, `C4`; `OKR-2`, `OKR-3`
- **Prevents:** Initiative switching failing when `uv` is absent; clobbering unrelated settings/comments in `_bmad/custom/config.user.toml`; path-traversal writes outside `{output_folder}`.
- **Rule:**
  1. `setActiveInitiative(workspaceRoot, initiativeRelPath)` runs in pure Node (`uv` not required, `C2`).
  2. When `initiativeRelPath` is non-empty, validate that it resolves inside `resolvedOutputFolder` (`AD-20`) to an existing container directory (`program-*`, `initiative-*`, `epic-*`, or `program-*/tickets/initiative-*`). Normalize path separators to `/`. Empty string `""` clears `active_initiative`.
  3. Target file is strictly `<effectiveRoot>/_bmad/custom/config.user.toml`. Refuse symlinked targets (`lstatSync().isSymbolicLink()`). Read existing text (preserving EOL and comments), update or insert `active_initiative = "..."` inside `[core]` (or delete the line when clearing), creating `_bmad/custom/` and `[core]` if absent — matching `.zcode/skills/bmad/references/initiative.md:8`. Write atomically via temp file + rename.
  4. Immediately re-scan via `scanBmadWorkspace(workspaceRoot)` so the caller receives updated `v7Context`, metrics, and recommendations in the same response (`UJ-3`).
- **Why:** Personal initiative selection is a frequent daily cockpit action; keeping it pure-Node, surgical, and atomic guarantees zero-latency switching with or without `uv`.

### AD-24 — `OQ-1` Settlement: `tickets.py` Write Ownership vs. `reconcileWorkspaceTrackers` Split & Concurrency [ADOPTED; CLOSES OQ-1]

- **Binds:** `E03`, `E04`; `R3`, `R4`; `C3`, `C5`; `OKR-2`, `OQ-1`
- **Prevents:** `reconcileWorkspaceTrackers` injecting invalid `status` keys into v7 `tickets.toml` (`[[entry]]`) that break `tickets.py`; concurrent panel `tickets.py` writes and tracker reconciliation interleaving corrupt edits; `built` stories inflating `done` counts before sign-off.
- **Ground truth from `_bmad/method/scripts/tickets.py`:** `tickets.py mark` (`tickets.py:2313-2351`) writes `status`, `assignee`, `blocked_at`, `blocked_reason` exclusively to `plan-<id>-*.md` frontmatter. `tickets.py` `ENTRY_KEYS` (`tickets.py:2604`) forbids `status` in `tickets.toml` `[[entry]]` blocks, while `tickets.py add` / `move` rewrite `tickets.toml` structural entries and `next_id`.
- **Rule (closes `OQ-1`):**
  1. **Single-writer file ownership in v7 trees:**
     - **Structural tree (`tickets.toml`):** Owned by `tickets.py` (`add`/`move`) in `v7-configured` / `v7-stale` workspaces. `reconcileWorkspaceTrackers` MUST NOT inject `status = "..."` into `tickets.toml` `[[entry]]` blocks when `_bmad/config.toml` or a v7 `tickets.py` tree (plan/leaf files with `ticket:`/`id:` or no `v6_key`) is active. Legacy `v6_key`-style draft `tickets.toml` reconciliation remains supported only when no v7 `tickets.py` tree conventions apply (`C5`).
     - **Execution status (`plan-<id>-*.md`):** Reconciling a v7 ticket's verified status updates its `plan-*.md` frontmatter (`status: built | done | in-review | blocked`) — creating `<plan>.bak` first when `backup !== false` — or delegates to `tickets.py mark` when triggered as an explicit Tier-2 action (`AD-22`).
     - **v6 trackers (`sprint-status.yaml` / `sprint-status.yml`):** Unchanged (`AD-4`, `C5`).
  2. **Serialized workspace mutation lock + `.bak` pre-snapshots:** All Tier-2 `ScriptBridge` mutations (`tickets.py mark/pull/mirror/add/move`, `setup.py`, `migrate_v6.py`) and `reconcileWorkspaceTrackers` serialize per resolved `effectiveRoot` through a shared in-process mutex (`withWorkspaceMutationLock(effectiveRoot, fn)`). Before spawning any Tier-2 `tickets.py` command that targets `tickets.toml` or `plan-*.md`, `ScriptBridge` writes `<file>.bak` snapshots of existing target files when `backup !== false` (`INV-3`).
  3. **`built` vs. `done` lifecycle separation (`OKR-2`):** `normalizeStatus` (`scripts/bmad-engine.mjs:1247-1254`) MUST NOT fold `"built"` into `"done"`. `built` maps to a distinct awaiting-sign-off state (`status: "built"`, `state: "review"`, counted separately as `builtStories`, excluded from `doneStories` / `smartDoneStories`). Promotion from `built` → `done` occurs only upon explicit sign-off (`tickets.py mark <ref> done`, `bmad-walkthrough` / `bmad-code-review` approval, or `bmad-retrospective` + verified completion evidence).
- **Why:** Aligning `reconcileWorkspaceTrackers` with `tickets.py`'s actual schema eliminates format corruption while the shared lock + `.bak` snapshot guarantees `INV-3` regardless of whether a user clicks Reconcile or triggers `tickets.py` from the cockpit.

### AD-25 — Additive MCP Tool Surface & Panel Bridge Contract [ADOPTED]

- **Binds:** `E02`, `E04`; `R2`, `R4`; `C1`, `C4`, `C5`; `AD-9`, `AD-10`, `AD-14`, `AD-17`
- **Prevents:** Breaking existing callers of the 9 `bmad_*` tools (`C5`, `AD-14`); duplicating overlay/polling logic in `assets/panel.html` (`AD-10`, `AD-17`); CSP violations (`C4`).
- **Rule:**
  1. **Zero breaking changes to existing 9 tools (`AD-14`, `C5`):** `bmad_open_companion`, `bmad_get_state`, `bmad_update_advisor`, `bmad_prepare_new_session`, `bmad_reconcile_trackers`, `bmad_recommend_next`, `bmad_inspect_artifact`, `bmad_open_artifact_file`, and `bmad_queue_manage` retain their names, required parameters, and existing `structuredContent` keys.
  2. **Additive `ScanResult.v7Context`:** `scanBmadWorkspace` appends `v7Context`: `{ workspaceMode, effectiveRoot, bmadRoots, workspaceLink, outputFolder, activeInitiative, availableInitiatives, installedModules, staleScripts, unansweredQuestions, draftDocs, uvAvailable, scanDurationMs }`. Epics/stories gain additive fields (`containerType`, `rawStatus`, `refined`, `after`, `blocks`, `hitl`, `trackerId`, `trackerStatus`, `reviewFindings`).
  3. **New `bmad_v7_action` MCP tool:** Add one additive tool in `scripts/mcp-server.mjs` with `additionalProperties: false` supporting `action: "switch-initiative" | "preview-script" | "run-script"` (`actionId`, `args`, `initiative`, `confirmed`, `confirmationToken`, `backup`). Returns `{ content, structuredContent: { ...ScanResult, v7ActionResult } }`, matching `bmad_queue_manage`'s envelope (`AD-14`).
  4. **Panel overlay & polling integration (`AD-9`, `AD-10`, `AD-17`):** `assets/panel.html` invokes `bmad_v7_action` solely through `window.parent.postMessage` `tools/call`. Script previews open inside the single `openOverlay({ kind: "script-confirm", ... })` dialog (`overlay-*` IDs, `escapeHtml()` on all script output/paths, `isOverlayOpen()` pausing background 5s polls, `Escape` closing without spawning, explicit Confirm clearing `pendingWorkspaceState` and re-rendering).
- **Why:** Isolating new v7 mutations in `bmad_v7_action` while enriching `ScanResult` additively preserves 100% compatibility for existing agents and tests while keeping the panel under one overlay/polling state machine.

## Consistency conventions

| Concern | Convention |
| --- | --- |
| Naming | Story `overrideKey` = `<epic-slug>#<story-id>` (supporting alphanumeric IDs like `6a` as well as numeric IDs per `tickets.py:76`); container dirs `program-*`, `initiative-*`, `epic-*`, `backlog/`; all `relPath` use `/` |
| Data & formats | Story statuses: `draft`, `ready-for-dev`, `in-progress`, `in-review`, `built`, `done`, `blocked`, `dropped`; `built` never counts as `done`; `active_initiative` stored as `/` path relative to `core.output_folder`; `confirmationToken` bound to `{ actionId, normalizedArgs, effectiveRoot }` |
| Confinement & writes | Read-only scans never write; cross-boundary worktree `config.user.toml` fallback is read-only; `setActiveInitiative` refuses symlinks and writes atomically; tracker/Tier-2 mutations hold `workspaceMutationLock` and create `<file>.bak` (unless `backup: false`) |
| Script invocation | Closed `BMAD_SCRIPT_REGISTRY` only; `shell: false`; `cwd = effectiveRoot`; `uv` absent returns `unavailable-uv` cleanly with zero child processes spawned |
| Upstream skills | `.agents/skills/`, `.zcode/skills/`, `skills-lock.json` are never edited by companion runtime code (`C4`), and changes inside them never trigger code/UX recommendations (`R1`) |
| Panel UX & CSP | Single-file inline `assets/panel.html`, `unsafeEval: false`, `escapeHtml()` on all dynamic text/script output, 3-tab `work`/`queue`/`project` layout, `isUserInteractingWithForm()` & `isOverlayOpen()` poll guards |

## Stack

Verified against live workspace tools on `2026-12-01`:

| Name | Version / Constraint | Notes |
| --- | --- | --- |
| Node.js (ESM, `node:*` built-ins only) | ≥ 18 floor (CI runs Node 22); local verified `v26.12.1` | Zero `package.json` / zero npm dependencies (`AD-1`) |
| `bmad-companion` plugin | `0.6.0` (tri-synced across `.zcode-plugin/plugin.json`, `../marketplace.json`, `scripts/mcp-server.mjs`) | Verified via `node scripts/check-version-sync.mjs` |
| BMAD-METHOD modules (`bmod.toml`) | `core-tools` `7.1.0`, `method` `7.1.0`, `tea` `4.7.0`, `bmad-loop` `0.13.2` | Live-inspected in `.zcode/skills/bmod-*/bmod.toml` |
| `uv` + Python (optional runtime seam) | Local verified `uv 0.13.8`; scripts declare `requires-python = ">=3.11"` | Optional at runtime: Tier-1 scans fall back to pure Node (`AD-19`–`AD-21`); explicit bridge calls degrade to `unavailable-uv` (`AD-22`) |
| Test harness | `node:test` built-in (`node --test "tests/*.test.mjs"`) | Zero external test framework (`AD-16`) |

## Structural seed and operations

### Latency, Timeout & Fallback Envelope

| Operation | Budget / Timeout | Behavior on Timeout / Missing `uv` |
| --- | --- | --- |
| `scanBmadWorkspace` (pure-Node hot path) | ≤ 250ms p95 (`OKR` counter-metric) | Pure `fs` + in-memory caches; zero blocking `uv` calls required |
| `probeUvAvailability` | ≤ 1500ms (cached) | Marks `uvAvailable: false`; skips `uv` spawns |
| Tier-1 read-only script (`knowledge.py --digest` / `tickets.py status` / `setup.py --status`) | ≤ 8000ms (`knowledge.py` scan cache ≤ 2500ms) | Falls back to pure-Node `bmod.toml` / `routing.toml` / `tickets.toml` (`scan`) or returns `unavailable-uv` (`bridge`) |
| Tier-2 confirmed mutating script (`setup.py`, `migrate_v6.py --clean`, `tickets.py mark/pull/mirror/add/move`) | ≤ 30000ms | Refused without `confirmationToken`; returns `unavailable-uv` without spawning when `uv` absent |
| `setActiveInitiative` (`config.user.toml`) | ≤ 20ms (pure Node) | Atomic temp + rename; works with or without `uv` |
| Deterministic hooks (`SessionStart`, `UserPromptSubmit`, `PostToolUse`) | ≤ 350ms p95 (`AD-13`) | Never spawns `uv` synchronously in hook hot path; swallows errors to `{}` |

### Core Entity Model (v7 Additions)

```mermaid
erDiagram
  WORKSPACE_CONTEXT ||--o{ BMAD_ROOT : resolves
  WORKSPACE_CONTEXT ||--o{ INSTALLED_MODULE : discovers
  WORKSPACE_CONTEXT ||--o{ INITIATIVE_CONTAINER : scopes
  WORKSPACE_CONTEXT ||--o{ SCRIPT_ACTION : dispatches
  INSTALLED_MODULE ||--o{ INSTALLED_SKILL : exports
  INITIATIVE_CONTAINER ||--o{ EPIC_CONTAINER : contains
  EPIC_CONTAINER ||--o{ TICKET_ENTRY : tracks
  TICKET_ENTRY ||--o| PLAN_ARTIFACT : "status in frontmatter"
  SCRIPT_ACTION ||--o| CONFIRMATION_PREVIEW : "requires if Tier-2"
```

### Verification Gates (Ship Floor across `E01`–`E04`)

1. **Existing + v7 Regression Gate:** `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` stays 100% green (`AD-16`, `C5`).
2. **No-`uv` Gate (`INV-2`, `OKR-3`):** Tests strip `uv` / `python` from `PATH` (or set `BMAD_COMPANION_DISABLE_UV=1`) and run `scanBmadWorkspace`, `setActiveInitiative`, worktree (`commondir`), polyrepo (`bmad.workspace`), and `bmad_v7_action` preview/execute, asserting 0 crashes and 0 spawns on missing `uv`.
3. **Preview-Confirm Gate (`INV-1`):** Tests assert Tier-2 script execution fails without a matching `confirmationToken` from `preview`, and canceling a preview produces zero filesystem changes.
4. **v6 Parity Gate (`INV-5`):** Existing v6 `sprint-status.yaml` and `epics.md` scan + `.bak` reconciliation fixtures remain byte-identical to `0.6.0`.

## Contract index

Cross-epic contracts owned under `initiative-bmad-v7` (payload schemas live in owning `arch-epic` / implementation files, not duplicated here):

| Contract | Status | Owning Epic | Canonical Path |
| --- | --- | --- | --- |
| v7 `bmod.toml` + `routing.toml` + `retired.toml` parser & skill catalog | Defined (`AD-19`) | `E01` (`epic-v7-skill-catalog-routing`) | `scripts/bmad-engine.mjs` |
| `resolveBmadRoots` + `resolveBmadConfig` + `setActiveInitiative` | Defined (`AD-20`, `AD-21`, `AD-23`) | `E02` (`epic-bmad-config-workspace-resolution`) | `scripts/bmad-engine.mjs` |
| `BMAD_SCRIPT_REGISTRY` + `runBmadScriptAction` preview/confirm bridge | Defined (`AD-22`) | `E02` (primitives) → `E04` (wiring) | `scripts/bmad-engine.mjs` |
| 4-altitude container scan + `built` vs `done` + v7 `reconcileWorkspaceTrackers` | Defined (`AD-24`) | `E03` (`epic-fractal-tree-built-lifecycle`) | `scripts/bmad-engine.mjs` |
| `ScanResult.v7Context` + `bmad_v7_action` MCP schema + `script-confirm` overlay | Defined (`AD-25`) | `E04` (`epic-panel-v7-cockpit-script-bridge`) | `scripts/mcp-server.mjs`, `assets/panel.html` |

## Capability map

| Requirement / Epic / Constraint | Lives in | Governed by |
| --- | --- | --- |
| `R1` / `E01` v7 skill catalog, `bmod.toml`, `knowledge.py`, git noise filter, path-safe jargon strip | `scripts/bmad-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `assets/panel.html`, `skills/bmad-companion/SKILL.md` | `AD-1`, `AD-8`, `AD-13`, `AD-19` |
| `R2` / `E02` `_bmad/` config layers, `active_initiative`, worktree `commondir`, polyrepo `bmad.workspace`, draft docs, script bridge primitives | `scripts/bmad-engine.mjs` | `AD-6`, `AD-7`, `AD-20`, `AD-21`, `AD-22`, `AD-23` |
| `R3` / `E03` `program-*` / `epic-*` / `backlog/` tree, `built` vs `done`, `refined: false`, `after`/`blocks`, `hitl`, `tracker_id` | `scripts/bmad-engine.mjs` | `AD-4`, `AD-5`, `AD-11`, `AD-24` |
| `R4` / `E04` initiative switcher, v7 badges/filters, setup/migration banners, guarded script runner UI & `bmad_v7_action` | `scripts/mcp-server.mjs`, `assets/panel.html` | `AD-9`, `AD-10`, `AD-14`, `AD-17`, `AD-22`, `AD-23`, `AD-25` |
| `C1` (`INV-1`) Read-auto, confirm-to-mutate | `BMAD_SCRIPT_REGISTRY` + `confirmationToken` (`scripts/bmad-engine.mjs`) | `AD-22` |
| `C2` (`INV-2`) Pure-Node fallback without `uv` | Pure-Node TOML/INI/FS resolvers (`scripts/bmad-engine.mjs`) | `AD-19`, `AD-20`, `AD-21`, `AD-23` |
| `C3` (`INV-3`) Confinement & `.bak` integrity | `resolveAuthorizedRoots`, `workspaceMutationLock`, `.bak` snapshots (`scripts/bmad-engine.mjs`) | `AD-6`, `AD-20`, `AD-23`, `AD-24` |
| `C4` (`INV-4`) Upstream immutability & CSP | Read-only `.agents/skills/` & `.zcode/skills/`; inline `assets/panel.html` | `AD-1`, `AD-9`, `AD-10`, `AD-19` |
| `C5` (`INV-5`) v6 backward compatibility | `sprint-status.yaml` / `epics.md` + 9 existing MCP tools | `AD-14`, `AD-21`, `AD-24`, `AD-25` |

## Explicitly deferred decisions

| Item | Deferred Scope | Owning Epic | Trigger to Revisit |
| --- | --- | --- | --- |
| Exact `knowledge.py --digest` JSON/Markdown cache TTL and fallback rank weights | Tuning cache invalidation and recommendation tie-breakers | `E01` (`epic-v7-skill-catalog-routing`) | During `E01` story refinement / `arch-epic` |
| Concrete `v7Context` UI layout, badge copy, setup banner thresholds, and preview modal markup | Visual layout, Palette C tokens, filter state persistence | `E04` (`epic-panel-v7-cockpit-script-bridge`) | UX design task (`bmad-agent-ux-designer`) + `E04` inception |
| Exact `story-*-plan.md` `## Code Review` finding extraction regexes & blocker sort heuristics | Parsing details for `after`/`blocks`/`hitl` queue ordering | `E03` (`epic-fractal-tree-built-lifecycle`) | During `E03` refinement |
| Visual editor for `_bmad/custom/rules.toml` and direct Jira/Linear/GitHub REST clients | Explicitly `Later` in PRD (external sync delegates to `tickets.py`) | Post-v7 | Only if pulled into scope via PRD change |

## Open questions

- **`OQ-1` (`tickets.py` write concurrency & ownership):** **CLOSED (`2026-12-01`)** by `AD-24` and recorded in `prd-bmad-v7.md` (file-ownership split: `tickets.py` owns `tickets.toml` structural mutations while `plan-*.md` owns story execution status; shared `workspaceMutationLock` + `.bak` pre-snapshots serialize concurrent writes).
- **`OQ-2` (`rules.toml` surfacing in Project tab):** **CLOSED (`2026-12-01`)** per `ux-epic-v7-cockpit/EXPERIENCE.md` and recorded in `prd-bmad-v7.md` (keep `rules.toml` out of the main Project flow by default; show at most a collapsed read-only `▸ Active Rules (N)` disclosure inside `#v7ContextCard` when `activeRulesCount > 0`, and nothing when `0`).
- **`OKR` Good/Excellent bands & PRD `status: final` confirmation:** **CLOSED (`2026-12-01`)** — Passable (ship floor), Good (target), and Excellent (stretch) OKR bands confirmed and `prd-bmad-v7.md` marked `status: final`.
