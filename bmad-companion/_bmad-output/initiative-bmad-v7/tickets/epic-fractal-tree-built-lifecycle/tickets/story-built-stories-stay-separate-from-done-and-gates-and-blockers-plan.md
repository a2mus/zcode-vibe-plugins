---
title: 'Story 3.1 — built stories stay separate from done and gates and blockers surface across the tree'
type: feature
ticket: '1'
container: epic-fractal-tree-built-lifecycle
created: '2026-12-02'
updated: '2026-12-02'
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
  - '{project-root}/_bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md'
  - '{project-root}/_bmad-output/initiative-bmad-v7/tickets/epic-fractal-tree-built-lifecycle/epic-fractal-tree-built-lifecycle.md'
  - '{project-root}/_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md'
  - '{project-root}/_bmad/method/scripts/tickets.py'
  - '{project-root}/.zcode/skills/bmad-code-review/step-05-present.md'
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** The scanner only traverses `initiative-*` folders (ignoring `program-*` `[[initiative]]` trees, standalone `epic-*` containers, and `backlog/` leaves), `normalizeStatus` (`scripts/bmad-engine.mjs:1298`) folds `built` directly into `done` (inflating completion metrics before human sign-off), leaf files (`story-*.md`) beside `story-*-plan.md` create phantom duplicate stories, and v7 lifecycle metadata — `refined: false` Epic Inception gates, `after`/`blocks` dependencies, `hitl` flags, `story-*-plan.md` `## Code Review` blocks, and read-only `tracker_id`/`tracker_status` — is dropped across scanning, recommendations, queue ordering, and reconciliation. Furthermore, `reconcileWorkspaceTrackers` currently injects `status = "..."` into v7 `tickets.toml` `[[entry]]` blocks, which violates `tickets.py` `ENTRY_KEYS` (`_bmad/method/scripts/tickets.py:2604`) and `AD-24`.

**Approach:** Extract a zero-dependency pure-Node `scripts/v7-tree.mjs` module (imported and re-exported by `scripts/bmad-engine.mjs`) that scans all four BMAD v7 altitudes (`program-*`, `initiative-*`, standalone `epic-*`, `backlog/`), keeps `built` distinct from `done` (awaiting sign-off), resolves `refined: false` gates, `after`/`blocks` dependency graphs, `hitl` flags, `## Code Review` findings, and read-only `tracker_id`/`tracker_status`, wires them into `metrics`, `buildRecommendations`, `manageBmadTaskQueue`, and `.bak`-safe v7 plan-frontmatter reconciliation (`AD-24`), while preserving v6 `sprint-status.yaml` / `epics.md` and legacy draft `tickets.toml` behavior identically (`C5`).

## Boundaries & Constraints

**Always:**
- Zero npm dependencies (`node:*` built-ins only); stay within `SCAN_LIMITS` (depth 4, 30KB heuristic reads, ≤ 250ms p95 scan on this repo) and never spawn `uv` during `scanBmadWorkspace` (`C2`, `AD-7`).
- Keep `built` strictly separate from `done` (`AD-24` §3, `OKR-2`): `built` maps to `smartStatus: "built"`, `lifecycleState: "review"`, `awaitingSignOff: true`, counted in `metrics.builtStories` and excluded from `declaredDoneStories` / `smartDoneStories` until explicitly signed off.
- Enforce `AD-24` single-writer ownership & `.bak` safety (`C3`): in v7 workspaces (`workspaceMode` is `"v7-configured"` or `"v7-stale"`), `reconcileWorkspaceTrackers` MUST NEVER inject `status = "..."` into `tickets.toml` `[[entry]]` blocks; it reconciles status in `plan-*.md` frontmatter (creating `<plan>.bak` unless `backup: false`), writes nothing on `dryRun: true`, and never auto-promotes `built` → `done` without explicit sign-off.
- Keep `reconcileWorkspaceTrackers` synchronous for existing callers and add `reconcileWorkspaceTrackersLocked` (wrapping `withWorkspaceMutationLock(effectiveRoot, ...)`) wired into `scripts/mcp-server.mjs`'s async `bmad_reconcile_trackers` handler (`AD-24` §2).
- Preserve 100% v6 `sprint-status.yaml` / `epics.md` and legacy (non-`_bmad/config.toml`) `tickets.toml` scanning and reconciliation (`C5`), plus all 9 existing `bmad_*` MCP tool names/schemas (`AD-14`).
- Treat `tracker_id` and `tracker_status` as strictly read-only metadata.

**Never:**
- Implement `E04` (`epic-panel-v7-cockpit-script-bridge`) UI or MCP tool additions: do NOT add `bmad_v7_action` to `scripts/mcp-server.mjs` and do NOT add badges, filters, or sign-off controls to `assets/panel.html`.
- Modify `E02` config/worktree/polyrepo resolution contracts except additive scoping support for standalone `epic-*` and `backlog/`.
- Mutate `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json` (`C4`).
- Write `tracker_id` or `tracker_status` into any file.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| `built` story awaiting sign-off | v7 epic entry with `plan-*.md` `status: built` (no explicit `done` sign-off) | `declaredStatus: "built"`, `smartStatus: "built"`, `lifecycleState: "review"`, `awaitingSignOff: true`; `metrics.builtStories = 1`, `smartDoneStories = 0`; rec offers `/bmad-walkthrough` or `/bmad-code-review` (not `/bmad-build`) | Never auto-promoted to `done` by scan or reconcile |
| `refined: false` epic | `epic-foo.md` has `refined: false` and a provisional `[[entry]]` | `epic.refined === false`; `metrics.unrefinedEpics = 1`; rec offers `/bmad-agent-po` Epic Inception instead of `/bmad-build`; `add-epic` queues Epic Inception task instead of coding tasks | Absent `refined` defaults to `true` (v6/legacy safe) |
| 4-altitude tree (`program-*`, `initiative-*`, `epic-*`, `backlog/`) | `_bmad-output/program-p/tickets/tickets.toml` (`[[initiative]]`), standalone `epic-solo/`, and `backlog/story-x.md` + `story-x-plan.md` | All containers appear in `initiatives` / `epics` / `allStories` with `containerType` (`program` / `initiative` / `epic` / `backlog`); leaf + companion plan join into 1 story (no phantom duplicate) | Missing/empty `backlog/` omitted cleanly; malformed TOML does not crash scan |
| `after` / `blocks` blockers | Story 2 has `after = [1]` (or cross-epic `after = ["1.1"]`, or epic `after = [{ epic = 1 }]`); Story 1 is `backlog` | Story 1 has `blocks: ["..."]`; Story 2 has `waitingOn: [...]`, `isBlocked: true`; `metrics.blockedStories` incremented; `add-epic` orders Story 1 before Story 2; `nextQueuedTask` skips blocked items when an unblocked queued item exists | Dependency cycle detected safely without infinite recursion |
| `hitl: true` ticket | Entry or leaf frontmatter has `hitl = true` (leaf overrides entry per `tickets.py:25`) | `story.hitl === true`; `metrics.hitlStories` incremented; recommendation carries `HITL Gate` badge/rationale; queue item propagates `hitl: true` | Absent `hitl` defaults to `false` |
| `story-*-plan.md` `## Code Review` block | Plan > 30KB or normal size containing `## Code Review` with `[Review][Decision]`, `[Review][Patch]`, and checked `[Review][Defer]` bullets | `story.reviewFindings = { hasCodeReviewSection: true, openCount: 2, decisionCount: 1, patchCount: 1, deferredCount: 1, items: [...] }`; `metrics.openReviewFindingsCount = 2`; surfaces in rec rationale & queue item | Missing `## Code Review` → `openCount: 0, items: []`; tail-read covers long plans |
| Read-only `tracker_id` / `tracker_status` | Leaf/epic frontmatter has `tracker_id: "LIN-142"`, `tracker_status: "review"` | Surfaced on `story.trackerId`, `story.trackerStatus` (and `epic.trackerId`, `epic.trackerStatus`); never written during reconcile | Absent → `""` |
| v7 `.bak`-safe reconciliation (`AD-24`) | `v7-configured` workspace with story `override` or verified sign-off (`done`) vs `built` story | `tickets.toml` is NOT modified (0 `status =` injected); `plan-*.md` frontmatter `status:` updated with `<plan>.bak` created (`backup !== false`); `dryRun: true` writes nothing; `built` story stays `built` | Plan outside authorized roots rejected; `backup: false` skips `.bak` |
| v6 `sprint-status.yaml` & `epics.md` + legacy fixtures | Existing v6 fixtures & `tests/reconciliation.test.mjs` fixtures without `_bmad/config.toml` | Scan metrics, recommendations, and reconciled file contents are 100% identical to `0.6.0` | All 317 baseline tests pass unchanged |

</intent-contract>

## Code Map

- `scripts/v7-tree.mjs` -- **new** pure-Node module (imported and re-exported by `scripts/bmad-engine.mjs`) owning:
  - `statusToLifecycleState(status)` (mirrors `_bmad/method/scripts/tickets.py:61-71` `STATE_OF`)
  - `parseCodeReviewBlock(planText, fullPath?)` (mirrors `.zcode/skills/bmad-code-review/step-05-present.md:31-41`; reads tail safely when file > 30KB)
  - `discoverV7Containers(bmadOutputDir, activeInitiative)` (`program-*` with `[[initiative]]`, `initiative-*`, standalone `epic-*`, `backlog/`)
  - `matchLeafAndPlanFiles(entries, candidateFiles, epicSpec)` (distinguishes leaf `^(story|spike|bug)-.+\.md$` from `*-plan.md` / `plan-*.md`, supports alphanumeric IDs like `6a` per `tickets.py:76`, eliminates phantom duplicate leaf stories)
  - `resolveDependencyGraph(epics, allStories)` (resolves epic & story `after`, computes reverse `blocks` and `waitingOn`, flags `isBlocked`, handles cycles safely, provides `sortStoriesByDependencies(stories)`)
  - `reconcileV7PlanFrontmatter(planPath, targetStatus, { dryRun, makeBackup })` (surgical frontmatter `status:` update with `.bak` backup, preserving EOL, comments, and body)
- `scripts/bmad-engine.mjs`:
  - `:1-52` -- import & re-export public helpers from `./v7-tree.mjs` (`statusToLifecycleState`, `parseCodeReviewBlock`, `sortStoriesByDependencies`, `reconcileWorkspaceTrackersLocked`)
  - `:1296-1303` -- `normalizeStatus`: separate `"built"` from `"done"`, recognize `"blocked"` and `"dropped"`
  - `:1702-1721` -- `ALLOWED_STORY_STATUS_INPUTS`: add `"built"`, `"blocked"`, `"dropped"`
  - `:1839-1869` -- `evaluateStorySmartStatus`: preserve `"built"` (awaiting sign-off) and `"blocked"`, never auto-promote `"built"` to `"done"` without explicit sign-off
  - `:1897-1905` -- `inOtherInitiative`: include `epic-` in top-level container scoping regex and never filter out `backlog/`
  - `:1936-2225` -- `scanBmadWorkspace` v7 tree scan: consume `discoverV7Containers`, `parseTomlDocument`, `matchLeafAndPlanFiles`, `parseCodeReviewBlock`, `resolveDependencyGraph`; populate additive `containerType`, `rawStatus`, `lifecycleState`, `awaitingSignOff`, `refined`, `after`, `blocks`, `waitingOn`, `isBlocked`, `blockedReason`, `hitl`, `trackerId`, `trackerStatus`, `reviewFindings` on epics and stories
  - `:2582-2635, 2834-2846` -- `metrics`: add `builtStories`, `blockedStories`, `unrefinedEpics`, `hitlStories`, `openReviewFindingsCount`; keep `built` excluded from `declaredDoneStories` / `smartDoneStories`; gate Phase 4 `"done"` on `builtStories === 0 && blockedStories === 0`
  - `:2657-2769` -- `templateContext` & `smartInsights`: surface `built-signoff`, `epic-gate` (`refined: false`), and `blockers` insights
  - `:3367-3600` -- `buildRecommendations`: surface `refined: false` Epic Inception (`/bmad-agent-po`), `built` sign-off (`/bmad-walkthrough` / `/bmad-code-review`), deprioritize blocked stories, and tag `hitl` stories (v7-aware, v6-safe)
  - `:3820-4245` -- `reconcileWorkspaceTrackers` + new `reconcileWorkspaceTrackersLocked`: keep v6 YAML and non-v7 legacy `tickets.toml` untouched; in `v7-configured` / `v7-stale` workspaces, never inject `status` into `tickets.toml` and instead reconcile `plan-*.md` frontmatter with `.bak` safety; include `builtStories` / `skippedBuiltCount` in result
  - `:4274` -- `VALID_STORY_STATUSES`: add `"built"`, `"blocked"`, `"dropped"`
  - `:4516-4628` -- `buildTaskQueueView`: propagate `storyStatus`, `awaitingSignOff`, `isBlocked`, `blockedBy`, `hitl`, `reviewFindingsCount`; never auto-complete a queued item on `built`; prefer unblocked item for `nextQueuedTask`
  - `:5199-5301` -- `manageBmadTaskQueue` (`add-epic`): gate `refined: false` epics to Epic Inception task, skip `built` stories unless `includeBuilt`, topologically order stories by `after`/`blocks`
  - `:5468-5535` -- `manageBmadTaskQueue` (`complete-task`): default completed v7 build step override to `"built"` (not `"done"`) unless `options.storyStatus` is explicitly provided; preserve `"done"` default for non-v7/v6 workspaces
- `scripts/mcp-server.mjs:580-585` -- call `await reconcileWorkspaceTrackersLocked(workspaceRoot, args)` inside `bmad_reconcile_trackers` (`AD-24` §2; zero tool schema changes).
- `scripts/v7-workspace.mjs:550-563` -- before spawning Tier-2 `tickets-*` scripts in `runBmadScriptAction`, snapshot existing target `tickets.toml` / `plan-*.md` files to `.bak` when `backup !== false` (`AD-24` §2).
- `tests/helpers.mjs`, `tests/v7-fractal-tree.test.mjs` -- new fixture helpers and comprehensive test suite covering `program-*`, `initiative-*`, standalone `epic-*`, `backlog/`, `built` vs `done`, `refined: false`, `after`/`blocks`, `hitl`, `## Code Review`, `tracker_id`/`tracker_status`, queue ordering/completion, v7 `.bak` plan reconciliation, and v6 byte-parity check.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/v7-tree.mjs` -- implement `statusToLifecycleState`, `parseCodeReviewBlock` (head/tail safe for >30KB plans), `discoverV7Containers` (`program-*`, `initiative-*`, standalone `epic-*`, `backlog/`), `matchLeafAndPlanFiles` (leaf vs plan separation, alphanumeric IDs, zero phantom duplicates), `resolveDependencyGraph` + `sortStoriesByDependencies`, and `reconcileV7PlanFrontmatter` (`.bak`-safe, EOL-preserving).
- [x] `scripts/bmad-engine.mjs` -- update `normalizeStatus`, `ALLOWED_STORY_STATUS_INPUTS`, `VALID_STORY_STATUSES`, and `evaluateStorySmartStatus` so `built` stays distinct from `done` (awaiting sign-off) and `blocked`/`dropped` are preserved.
- [x] `scripts/bmad-engine.mjs` -- wire `scripts/v7-tree.mjs` into `scanBmadWorkspace`, `metrics`, `smartInsights`, and `buildRecommendations` so all 4 container altitudes, `built` sign-off, `refined: false` Epic Inception gates, `after`/`blocks` blockers, `hitl` flags, `## Code Review` findings, and read-only `tracker_id`/`tracker_status` surface cleanly without breaking v6 workspaces.
- [x] `scripts/bmad-engine.mjs` -- update `buildTaskQueueView` and `manageBmadTaskQueue` (`add-epic`, `complete-task`) for `refined: false` inception gating, `after`/`blocks` topological ordering, `hitl`/blocker/review metadata propagation, unblocked `nextQueuedTask` selection, and v7 `built`-on-build-complete semantics.
- [x] `scripts/bmad-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/v7-workspace.mjs` -- enforce `AD-24` in `reconcileWorkspaceTrackers` (plan-frontmatter reconciliation in v7, zero `status` writes into v7 `tickets.toml`, `.bak` pre-snapshots, v6 & legacy `tickets.toml` preserved), add `reconcileWorkspaceTrackersLocked` wired into `bmad_reconcile_trackers`, and add `.bak` pre-snapshots for Tier-2 `tickets-*` in `runBmadScriptAction`.
- [x] `tests/helpers.mjs`, `tests/v7-fractal-tree.test.mjs` -- add full unit/integration coverage for all v7 tree altitudes, lifecycle states, gates, blockers, queue ordering, v7 plan reconciliation, and a v6 before/after reconciliation diff check; run `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` and verify scan p95 ≤ 250ms.

**Acceptance Criteria:**
- Given a v7 fixture with `program-*` (`[[initiative]]`), `initiative-*`, standalone `epic-*`, and `backlog/` containers, when `scanBmadWorkspace` runs, then all four altitudes appear in `initiatives`/`epics`/`allStories` with accurate `containerType` and zero duplicate stories from paired leaf + plan files.
- Given a v7 fixture containing a `built` story, a `refined: false` epic, a story blocked via `after` (and an epic blocked via `after`), a `hitl: true` story, a story with `tracker_id`/`tracker_status`, and a `story-*-plan.md` with open `## Code Review` Decision/Patch findings and a checked Defer finding, when `scanBmadWorkspace` runs, then each shows its own state, none counts in `declaredDoneStories` or `smartDoneStories`, `metrics.builtStories`/`blockedStories`/`unrefinedEpics`/`hitlStories`/`openReviewFindingsCount` reflect exact counts, and `buildRecommendations` offers Epic Inception (`/bmad-agent-po`) for the unrefined epic and sign-off (`/bmad-walkthrough` or `/bmad-code-review`) for the `built` story.
- Given the same v7 fixture, when `manageBmadTaskQueue` runs `add-epic` on a refined epic with `after`/`blocks` dependencies and `complete-task` on a build step, then prerequisite stories are queued before dependents, `nextQueuedTask` prefers unblocked items, `add-epic` on a `refined: false` epic queues Epic Inception instead of coding, and `complete-task` marks the v7 story `built` rather than `done`.
- Given a `v7-configured` fixture reconciled via `reconcileWorkspaceTrackers` (both `dryRun: true` and `dryRun: false`), then `tickets.toml` is never modified with `status = "..."`, eligible `plan-*.md` files update `status:` with `.bak` created (unless `backup: false`), `built` stories are not auto-promoted to `done`, and `tracker_id`/`tracker_status` are never written.
- Given existing v6 `sprint-status.yaml` / `epics.md` fixtures and all 317 baseline tests, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then v6 reconciliation output is identical to `0.6.0` and 100% of tests + version sync pass.

## Implementation Notes

## Plan Change Log

## Review Triage Log

- **2026-12-02 (Code Review — Task 1):**
  - Fixed `parseTypedFrontmatter` in `scripts/v7-tree.mjs` so inline `#` stripping does not truncate quoted values containing `" #"`, and guarded `reconcileV7PlanFrontmatter` against symlinked `.bak` paths.
  - Added realpath confinement verification inside `reconcileWorkspaceTrackers` (`scripts/bmad-engine.mjs`) for v7 `plan-*.md` reconciliation targets.
  - Added frontmatter `" #"` preservation test in `tests/v7-fractal-tree.test.mjs`.

## Design Notes

**Module split & pipeline placement:** Keep `scripts/bmad-engine.mjs` maintainable by placing E03's tree, dependency, Code Review, and v7 plan-reconciliation helpers in `scripts/v7-tree.mjs` (parallel to E01's `scripts/v7-catalog.mjs` and E02's `scripts/v7-workspace.mjs`). All TOML parsing for v7 `tickets.toml` (`[[initiative]]`, `[[epic]]`, `[[entry]]`) uses `parseTomlDocument` from `scripts/v7-catalog.mjs` so inline tables (`after = [{ epic = 1, needs = "..." }]`), multi-line arrays, and dotted keys parse faithfully without breaking `parseTomlBlocks` for legacy callers.

**Leaf-vs-plan join (eliminating phantom duplicates):** In BMAD v7 (`_bmad/method/scripts/tickets.py:24-25, 75, 2074-2095`), an epic's `tickets/` directory can hold both a leaf file (`story-<slug>.md`, `spike-<slug>.md`, `bug-<slug>.md`) AND its companion plan (`story-<slug>-plan.md` or `plan-<id>-*.md`). Classify any file ending in `-plan.md` or starting with `plan-` as a **plan**, and any `^(story|spike|bug)-.+\.md$` not ending in `-plan.md` as a **leaf**. Join leaves to `[[entry]]` by `fm.id === entry.id` (string-normalized so alphanumeric IDs like `6a` match) or stem match, merge leaf overrides (`after`, `hitl`, `tracker_id`, `tracker_status`, `refined`) onto the entry, and then join plans by `fm.ticket` (matching entry `id` or leaf stem) or filename prefix. Only create standalone leaf stories for leaves in `backlog/` or truly unlisted leaves that have no `[[entry]]` match — never emit an orphan story for a leaf already paired with an entry.

**Tail-safe `## Code Review` parsing:** `.zcode/skills/bmad-code-review/step-05-present.md:31` appends `## Code Review` at the end of the plan file. Because `bmad-engine.mjs:2073` currently reads only the first 2000 bytes of a plan file, `parseCodeReviewBlock` must inspect the plan text up to `SCAN_LIMITS.heuristicReadBytes` (30KB) — and when `statSync(fullPath).size > SCAN_LIMITS.heuristicReadBytes`, read the last `SCAN_LIMITS.heuristicReadBytes` bytes via `openSync`/`readSync`/`closeSync` so `## Code Review` at the end of a large plan is never truncated while staying strictly inside the 30KB read envelope.

**v7 vs. legacy `tickets.toml` reconciliation boundary (`AD-24` + `C5`):** Existing `tests/reconciliation.test.mjs:837-873` tests a legacy pre-v7 fixture (`initiative-preserve`, no `_bmad/config.toml`) where `tickets.toml` explicitly contains `status = "backlog"` lines and expects `reconcileWorkspaceTrackers` to update `status = "done"` in `tickets.toml`. In real BMAD v7 workspaces (`v7Context.workspaceMode === "v7-configured" || v7Context.workspaceMode === "v7-stale"`), `_bmad/config.toml` is present and `tickets.py` owns `tickets.toml` (`ENTRY_KEYS` rejects `status`). Gate the new plan-frontmatter reconciler on `isV7Tree` (`workspaceMode === "v7-configured" || workspaceMode === "v7-stale"`), leaving v6 YAML and non-v7 legacy `tickets.toml` reconciliation 100% unchanged. Keep `reconcileWorkspaceTrackers` synchronous and expose `reconcileWorkspaceTrackersLocked` (using `withWorkspaceMutationLock`) for `scripts/mcp-server.mjs`.

## Verification

**Commands:**
- `node --test tests/v7-fractal-tree.test.mjs` -- expected: all new E03 tests pass
- `node --test tests/reconciliation.test.mjs tests/execution-queue.test.mjs` -- expected: 100% pass (zero v6/legacy/queue regressions)
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -- expected: 0 failures, exit 0, versions synced (`0.6.0`)
- `node -e "import('./scripts/bmad-engine.mjs').then(m=>{const s=m.scanBmadWorkspace('.');console.log(JSON.stringify({mode:s.v7Context.workspaceMode,active:s.v7Context.activeInitiative,epics:s.epics.map(e=>({slug:e.slug,refined:e.refined,after:e.after,stories:e.stories.length})),metrics:s.metrics}))})"` -- expected on this repo: `epic-fractal-tree-built-lifecycle` shows `refined: false`, `after` includes `epic-bmad-config-workspace-resolution`, and `epic-v7-skill-catalog-routing` has 1 story (no phantom duplicate)

**Manual / Risk check (from epic high-risk note):**
- Reconcile a copy of a v6 `sprint-status.yaml` + `epics.md` fixture before and after the change and confirm byte-identical output.
- Time 24 `scanBmadWorkspace('.')` runs on this repo and confirm p95 ≤ 250ms.

## Auto Run Result

Status: done
Verification: `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` (324/324 passing across 70 suites, versions synced at 0.6.0)
