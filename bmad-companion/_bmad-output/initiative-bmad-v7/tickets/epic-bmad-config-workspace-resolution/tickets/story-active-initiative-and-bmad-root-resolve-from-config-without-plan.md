---
title: 'Story 2.1 — Active initiative and _bmad/ root resolve from config without uv'
type: feature
ticket: '1'
container: epic-bmad-config-workspace-resolution
created: '2026-12-01'
status: done
baseline_revision: '111f2e297ea73e3a7d57cfbf9b629802507a5c7f'
route: full
route_source: pinned
risk: high
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md'
  - '{project-root}/_bmad/scripts/config_utils.py'
  - '{project-root}/_bmad/scripts/resolve_config.py'
  - '{project-root}/_bmad/scripts/setup_check.py'
  - '{project-root}/_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** In BMAD v7 workspaces the scanner only checks `<workspaceRoot>/_bmad/config.toml` for `project_name`, ignoring `_bmad/custom/*.toml`, `core.active_initiative`, `core.output_folder`, `core.standalone`, `modules.tea.test_artifacts`, Git worktree `commondir`, and polyrepo `bmad.workspace` roots. As a result, multi-initiative, worktree, and polyrepo setups miss their active scope, draft facilitated documents with open sections are not surfaced, and stale `_bmad/` scripts or v6 layouts raise no setup or migration notices.

**Approach:** Add pure-Node `_bmad/` root discovery, 4-layer TOML config resolution, active-initiative scoping, facilitated draft-doc detection, stale-script/v6-migration diagnostics, and `E02`'s initiative-writer and guarded script-bridge primitives inside the engine, exposing `ScanResult.v7Context` additively while keeping `scanBmadWorkspace` subprocess-free for `uv` and preserving `v6-legacy` scanning identically.

## Boundaries & Constraints

**Always:**
- Zero npm dependencies (`node:*` built-ins only); `shell: false` on all subprocesses; never spawn `uv` inside `scanBmadWorkspace` or any hook hot path.
- Enforce workspace confinement (`AD-20` §3 / `C3`): all resolved `_bmad/` roots, `output_folder`, artifact reads, `setActiveInitiative` writes, and script `cwd` stay inside `resolveAuthorizedRoots`; refuse symlinked `_bmad/custom/config.user.toml` targets; treat worktree main-checkout `config.user.toml` fallbacks as read-only.
- Preserve `v6-legacy` (`sprint-status.yaml`, `epics.md`, `_bmad/bmm/config.yaml`) scanning, existing 9 `bmad_*` MCP tool names/schemas, and `providerId/modelId` recommendation pairing (`C5`).
- Tier-2 mutating script actions (`setup-refresh`, `migrate-clean`, `tickets-*`) must require `confirmed === true` + valid `confirmationToken` from `preview`, hold `withWorkspaceMutationLock(effectiveRoot, fn)`, and never spawn `uv` when `uv` is unavailable (`C1`, `C2`).

**Never:**
- Implement `E03` (`epic-fractal-tree-built-lifecycle`) work: separating `built` from `done` in `normalizeStatus`, `refined: false` Epic Inception gates, `after`/`blocks` blockers, `backlog/` leaves, `story-*-plan.md` Code Review parsing, or v7 `reconcileWorkspaceTrackers` writes.
- Implement `E04` (`epic-panel-v7-cockpit-script-bridge`) UI or MCP wiring: adding `bmad_v7_action` to `scripts/mcp-server.mjs` or adding switcher, notice, or `script-confirm` UI markup to `assets/panel.html`.
- Mutate `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json` (`C4`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Single repo, no `uv` | `_bmad/config.toml` + `custom/config.user.toml` setting `active_initiative`, `uv` & Python stripped from `PATH` | `v7Context.workspaceMode = "v7-configured"`, `activeInitiative` resolved, metrics/epics/recs scoped to it | `uvAvailable = false`, 0 crashes |
| Linked worktree (`commondir`) | Worktree `.git` file → `gitdir` → `commondir`; `_bmad/` + `config.user.toml` only in main checkout | `effectiveRoot` resolves to main checkout; `configUserReadOnly = true`; active initiative scoped | Submodule `.git` without `commondir` skipped cleanly |
| Polyrepo (`bmad.workspace`) | Child `.git/config` `[bmad] workspace = ../ws`; outer `_bmad/` + inner `_bmad/` (`standalone` unset) | `bmadRoots = [outerRoot, innerRoot]`, outer `{project-root}` anchored to outer root; `standalone = true` drops outer | Broken/missing target → `workspaceLink.status` (`missing` / `missing_bmad` / `invalid` / `not_dir`), scan continues |
| Facilitated `draft` doc | Markdown under active initiative with `status: draft` and `<!-- open -->` or `Open question:` | `v7Context.draftDocs[]` lists doc + `openSectionCount`; `recommendations` includes continuation with installed v7 skill | Non-draft or `status: final` docs excluded |
| Stale scripts / unanswered questions | `_bmad/scripts/resolve_config.py` byte mismatch or missing `bmod.config_questions` answer | `workspaceMode = "v7-stale"`, `staleScripts` / `unansweredQuestions` populated, setup `smartInsight` emitted | Missing packaged script source ignored without throwing |
| v6 layout alongside v7 | `_bmad/bmm/config.yaml` / `_config/manifest.yaml` or `sprint-status.yaml` with v7 skills or config | `v6Leftovers` / `migrationCandidate = true`, migration `smartInsight` emitted; pure v6-only repo scans identically to 0.6.0 | Malformed TOML in `_bmad/` recorded in problems, no crash |
| `setActiveInitiative` & ScriptBridge | Valid container path vs symlinked `config.user.toml`; Tier-2 `execute` without token or with `uv` absent | Valid switch atomically updates `[core].active_initiative` and returns scoped scan; Tier-2 without token errors | Symlink target rejected; absent `uv` returns `unavailable-uv` with 0 spawns |

</intent-contract>

## Code Map

- `scripts/v7-workspace.mjs` -- new pure-Node module (imported & re-exported by `scripts/bmad-engine.mjs`) for `resolveBmadRoots`, `resolveAuthorizedRoots`, `resolveBmadConfig`, `detectWorkspaceDiagnostics`, `detectDraftDocs`, `setActiveInitiative`, `probeUvAvailability`, `BMAD_SCRIPT_REGISTRY`, `runBmadScriptAction`, and `withWorkspaceMutationLock`.
- `scripts/v7-catalog.mjs:297-443, 598-628` -- extend `discoverSkillRoots`, `discoverModuleCatalog`, and `refreshKnowledgeDigest` to accept `bmadRoots` and `effectiveRoot` (resolving skills across inner → outer roots and `_bmad/config.toml` at `effectiveRoot`).
- `scripts/bmad-engine.mjs:14-27` (exports), `:1088-1134` (`detectWorkspaceProfile`), `:1832-1902` (`scanBmadWorkspace`), `:2148-2236` (v6 fallback — keep intact), `:2513-2676` (`smartInsights`, `buildRecommendations`), `:2717-2766` (`ScanResult` return shape — add `v7Context`), `:3225-3474` (`buildRecommendations` draft-doc continuation), `:3476-3522` (`resolveWorkspaceArtifactPath` authorized-root check).
- `scripts/mcp-server.mjs:541-551` -- warm `probeUvAvailability()` non-blocking beside `refreshKnowledgeDigest` in `bmad_get_state` (no new tools or schema edits).
- Upstream contracts mirrored in pure Node: `_bmad/scripts/config_utils.py:136-262, 302-666, 668-1295`; `_bmad/scripts/setup_check.py:44-125`; `.zcode/skills/bmad/scripts/startup_check.py:434-481`; `.zcode/skills/bmad/scripts/setup.py:186-199, 2275-2302`; `.zcode/skills/bmad/scripts/migrate_v6.py:73-97`; `.zcode/skills/bmad/references/initiative.md:1-10`.
- `tests/helpers.mjs`, `tests/v7-workspace-config.test.mjs` -- new fixture builders and unit/integration suite covering single-repo, worktree, polyrepo, no-`uv`, draft docs, stale/migration notices, `setActiveInitiative`, and `ScriptBridge` invariants.

## Tasks & Acceptance

**Execution:**
- [ ] `scripts/v7-workspace.mjs` -- implement pure-Node `resolveBmadRoots(workspaceRoot)` (local walk-up, worktree `.git`/`commondir`, INI `[bmad] workspace`, `core.standalone`, `workspaceLink` diagnostics) and `resolveAuthorizedRoots` -- delivers `AD-20` root resolution and confinement.
- [ ] `scripts/v7-workspace.mjs` -- implement `resolveBmadConfig` (4-layer merge: `[bmod.config_defaults]` → `_bmad/config.toml` → `_bmad/custom/config.toml` → `_bmad/custom/config.user.toml` or read-only worktree fallback, `{project-root}` + path-field anchoring, worktree fallbacks, `rules.toml` / `rules.user.toml` counting) and `availableInitiatives` discovery -- delivers `AD-21` pure-Node config resolution.
- [ ] `scripts/v7-workspace.mjs` -- implement `detectWorkspaceDiagnostics` (shared `SHARED_SCRIPTS` & module script byte comparison, `unansweredQuestions`, `LEGACY_LEFTOVERS` / `V6_KEYS` migration check, `workspaceMode`) and `detectDraftDocs` (`status: draft` with `<!-- open -->` / `Open question:` / `Unknown:`) -- surfaces setup, migration, and draft continuation signals.
- [ ] `scripts/v7-workspace.mjs` -- implement `setActiveInitiative`, `probeUvAvailability`, `BMAD_SCRIPT_REGISTRY`, `withWorkspaceMutationLock`, and `runBmadScriptAction` (Tier-1 auto, Tier-2 SHA-256 `confirmationToken` preview/execute, `unavailable-uv` non-spawning fallback) -- delivers `AD-22` and `AD-23` primitives for `E04`.
- [ ] `scripts/v7-catalog.mjs`, `scripts/bmad-engine.mjs`, `scripts/mcp-server.mjs` -- wire root/config/catalog resolution, active-initiative scoping (`initiativeDirs` + artifacts/recs), draft-doc & setup/migration insights, authorized-root artifact checks, `ScanResult.v7Context`, and non-blocking `uv` cache warm-up while keeping `v6-legacy` untouched.
- [ ] `tests/helpers.mjs`, `tests/v7-workspace-config.test.mjs` -- add single-repo, linked-worktree, polyrepo, draft-doc, stale-script, v6-migration, `setActiveInitiative`, `ScriptBridge` preview/confirm, and `PATH`-stripped no-`uv` tests; verify `scanBmadWorkspace` stays ≤ 250ms p95 on this repo.

**Acceptance Criteria:**
- Given single-repo, linked-worktree (`commondir`), and polyrepo (`bmad.workspace`) fixtures with `uv` and `python` removed from `PATH`, when `scanBmadWorkspace` runs on each, then each resolves the expected `v7Context.effectiveRoot`, `v7Context.bmadRoots`, `v7Context.activeInitiative`, `v7Context.uvAvailable === false`, and scoped `epics`/`metrics`/`recommendations` with 0 subprocess crashes.
- Given a v7 workspace with multiple initiatives and `core.active_initiative` pointing to one of them, when `bmad_get_state` runs before and after `setActiveInitiative` switches to the second initiative, then `metrics` and `recommendations` re-scope to the newly selected initiative and `_bmad/custom/config.user.toml` preserves existing comments/keys.
- Given a facilitated Markdown artifact with frontmatter `status: draft` and `<!-- open -->` sections inside the active initiative, when `scanBmadWorkspace` or `bmad_recommend_next` runs, then `v7Context.draftDocs` lists it with `openSectionCount > 0` and `recommendations` includes a valid installed v7 continuation prompt.
- Given a v7 workspace with stale `_bmad/scripts/` or unanswered `bmod.config_questions`, and a workspace with v6 `_bmad/bmm/config.yaml` or `_config/` leftovers, when `scanBmadWorkspace` runs, then `v7Context.workspaceMode === "v7-stale"` / `migrationCandidate === true` and `smartInsights` raises the corresponding setup or migration notice.
- Given a Tier-2 action (`setup-refresh` or `tickets-mark`) passed to `runBmadScriptAction`, when executed without a matching `confirmationToken` from `preview` or with `uv` absent, then zero child processes spawn and a structured error or `unavailable-uv` response is returned; when run on an existing `v6-legacy` fixture, `ScanResult` and v6 reconciliation match `0.6.0`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

- **2026-12-02 (Queue Task 5 runtime code review):** Fixed p95 scan latency regressions (from 268.94ms/804ms to ~130ms p95 on live repo) by consolidating `runGitInfo` to `git status --short --branch` (and skipping `git log` on non-git dirs), pruning other initiatives inside `walkFiles`, and capping `detectDraftDocs` reads to 30KB (`readTextPrefix`); fixed `findModuleSkillDir` (`scripts/v7-workspace.mjs`) to follow symlinked module directories via `statSync`; anchored polyrepo/worktree `planPath`/`leafPath`/`epic.relPath` to `relBase` and fallback `authorizedRoots` in `reconcileWorkspaceTrackers`; tightened `activeInitiative` filtering for `detectDraftDocs`; added partial-install fallback for `draftDocs` recommendation; and added regression tests in `tests/v7-workspace-config.test.mjs`. Verified `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` (333/333 pass).

## Design Notes

**Module split & scan pipeline:** Keep `scripts/bmad-engine.mjs` maintainable by placing `E02` logic in `scripts/v7-workspace.mjs` and re-exporting public functions (`resolveBmadRoots`, `resolveBmadConfig`, `setActiveInitiative`, `probeUvAvailability`, `runBmadScriptAction`, `withWorkspaceMutationLock`, `BMAD_SCRIPT_REGISTRY`) from `scripts/bmad-engine.mjs` (matching `E01`'s `scripts/v7-catalog.mjs` split). Inside `scanBmadWorkspace`, execute in strict spine order: (1) `resolveBmadRoots(workspaceRoot)`, (2) `discoverModuleCatalog` with `bmadRoots` & `effectiveRoot`, (3) `resolveBmadConfig` across the 4 TOML layers, (4) `detectWorkspaceDiagnostics` + `detectDraftDocs`, (5) initiative/v6 tree scan scoped to `activeInitiative` when valid, (6) recommendations + `v7Context` assembly with `scanDurationMs`.

**Pure-Node `uv` check & latency budget:** `scanBmadWorkspace` must never spawn `uv` synchronously (`≤ 250ms` p95). `probeUvAvailabilitySyncHint()` checks `BMAD_COMPANION_DISABLE_UV === "1"` first, then the cached `probeUvAvailability()` boolean, and on a cold cache checks `PATH` entries via `existsSync` (`uv` / `uv.exe` on `win32`) in `< 0.2ms` without spawning. `probeUvAvailability()` (async, 1500ms timeout) runs in `runBmadScriptAction` and fire-and-forget in `bmad_get_state`.

**Worktree & polyrepo `outputFolder` scoping:** When `core.output_folder` resolves outside `workspaceRoot` (e.g. an outer polyrepo root `_bmad-output` or main-checkout fallback), `walkFiles` scans `outputFolder` with `relative(effectiveRoot, full)` normalized to `/` and `resolveWorkspaceArtifactPath` checks `resolveAuthorizedRoots(workspaceRoot, resolved)` so legitimate outer/configured artifacts open cleanly while `..` escapes outside all authorized roots still throw.

## Verification

**Commands:**
- `node --test tests/v7-workspace-config.test.mjs` -- expected: all pass (run both normally and with `PATH` stripped of `uv`/`python`)
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -- expected: 0 failures, exit 0
- `node -e "import('./scripts/bmad-engine.mjs').then(m=>{const s=m.scanBmadWorkspace('.');console.log(JSON.stringify({mode:s.v7Context.workspaceMode,active:s.v7Context.activeInitiative,roots:s.v7Context.bmadRoots.length,drafts:s.v7Context.draftDocs.length,stale:s.v7Context.staleScripts.length}))})"` -- expected on this repo: `v7-configured`, `initiative-bmad-v7`, `1` root, `0` stale scripts

**Manual checks (if no CLI):**
- Time 24 `scanBmadWorkspace('.')` calls on this repo; confirm p95 ≤ 250ms.

## Auto Run Result

Status: done
