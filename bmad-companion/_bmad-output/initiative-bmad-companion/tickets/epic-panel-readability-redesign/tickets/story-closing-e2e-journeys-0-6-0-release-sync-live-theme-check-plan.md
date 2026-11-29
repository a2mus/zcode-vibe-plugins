---
title: 'Story 8.8 — Closing E2E journeys (Flows 1-4, 6, 7), 0.6.0 release sync & live theme check'
type: feature
ticket: '8'
container: epic-panel-readability-redesign
created: '2026-11-27'
status: done
baseline_revision: 'f0516a91240df91ccb749a867f54797049759e45'
route: full
route_source: pinned
risk: medium
hitl: true
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
context:
  - _bmad-output/initiative-bmad-companion/architecture-bmad-companion/architecture-bmad-companion.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md
  - _bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/epic-panel-readability-redesign.md
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Story 8.8's automated implementation deliverables are already built and passing in the working tree: `tests/e2e-journeys.test.mjs` covers UJ-1–UJ-4, Flow 6, Flow 7, and the `0.6.0` release-sync check; version `0.6.0` is synchronized across `.zcode-plugin/plugin.json`, `../marketplace.json`, `scripts/mcp-server.mjs`, and `assets/panel.html`; live ZCode Desktop screenshots of `v0.6.0` across Work, Queue, and Project in dark and light host themes were inspected (confirming Palette C contrast, 3-tab shell, and version sync); and the 4 minor UX polish items noted during screenshot review were addressed in Task #1 (`tests/mcp-surface.test.mjs:1590`, `tests/panel-guards.test.mjs:4684`). Story 8.8 (`tickets.toml:92`) remains in `status = "review"` and Epic 8 (`epic-panel-readability-redesign.md`) lacks `status: done`, leaving the workspace at `47/48` stories (`98%`) and `7/8` epics complete.

**Approach:** Execute a minimal, tracker-only closure pass for Story 8.8 and Epic 8:
1. Mark Story 8.8 (`[[entry]]` `id = 8`) `status = "done"` in `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/tickets/tickets.toml:92` without altering comments, formatting, or entries `1`–`7`.
2. Add `status: done` to the YAML frontmatter of `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/epic-panel-readability-redesign.md` (between `after:` at line `15` and `refined: true` at line `16`, matching Epics 1–7) so `scripts/bmad-engine.mjs:1932-1936` resolves both `epic-8.declaredStatus` and `epic-8.smartStatus` to `"done"`.
3. Update this plan file (`story-closing-e2e-journeys-0-6-0-release-sync-live-theme-check-plan.md`) to `status: done`, clear `warnings: []`, check off the HITL and closure tasks, and append a `## Verification` section with exact executed commands and observed outputs.
4. Re-run the full verification gate (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`), repo-root validator (`node ../scripts/validate.mjs`), and a live `scanBmadWorkspace` + dry-run `reconcileWorkspaceTrackers` check confirming `8/8` epics (`100%`), `48/48` stories (`100%` declared and smart), `0` stories in `review`, and `0` pending tracker drift items.

## Boundaries & Constraints

**Always:**
- Preserve exact TOML key order, comments, quoting, and existing `done` entries (`id = 1..7`) in `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/tickets/tickets.toml`.
- Add `status: done` in `epic-panel-readability-redesign.md` frontmatter matching the exact placement and format of Epics 1–7 (`epic-focus-hero-engine.md:13`, `epic-panel-polling-safety.md:14`, `epic-hooks-model-router.md:10`, etc.).
- Update this existing Story 8.8 plan file in place (`ticket: '8'`, `container: epic-panel-readability-redesign`) rather than creating a second plan file, so `bmad-engine.mjs:1837-1853` matches it cleanly and `bmad-engine.mjs:1902-1927` does not synthesize a phantom 9th story in Epic 8.
- Confirm version `0.6.0` remains synchronized across all 4 release surfaces (`.zcode-plugin/plugin.json:3`, `../marketplace.json:7`, `scripts/mcp-server.mjs:729`, `assets/panel.html:1743,2310`).
- Execute and record the exact verification commands: `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`, `node ../scripts/validate.mjs`, and `scanBmadWorkspace` / `reconcileWorkspaceTrackers({ dryRun: true })`.

**Never:**
- Never modify runtime source files (`scripts/*.mjs`, `assets/panel.html`, `hooks/*`), test files (`tests/*.test.mjs`), or version manifests (`.zcode-plugin/plugin.json`, `../marketplace.json`) during this closure step unless a verification gate regression is discovered.
- Never hand-edit `.zcode/bmad-companion/state.json` directly (`C4` / `AD-3`: all state writes belong to `savePersistedState` and the workflow step updater).
- Never modify upstream BMAD skills (`.agents/skills/`, `.zcode/skills/`, `skills-lock.json`) (`C5`).
- Never modify UX spine docs (`DESIGN.md`, `EXPERIENCE.md`) or `initiative-bmad-companion.md` in this step — UX spec synchronization is owned by Queue Task #4, and initiative-level status / reconciliation is owned by Queue Task #8.
- Never create an extra `plan-*.md` or `story-*.md` file in `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/tickets/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Story 8.8 status transition in `tickets.toml` | `[[entry]]` `id = 8` has `status = "review"` (`tickets.toml:92`); entries `1`–`7` have `status = "done"` | Entry `8` changes to `status = "done"`; `parseTomlBlocks` parses all 8 entries as `done`; comments and other fields unchanged | If `parseTomlBlocks` returns `< 8` entries or any non-`done` entry, halt and fix TOML syntax before proceeding |
| Epic 8 frontmatter closure | `epic-panel-readability-redesign.md:1-18` omits `status:` (causes `bmad-engine.mjs:1932` fallback to `"in-progress"`) | `status: done` inserted between `after:` (`15`) and `refined: true` (`16`); `scanBmadWorkspace` reports `epic-8.declaredStatus === "done"` and `epic-8.smartStatus === "done"` | Verify via `parseFrontmatter` / `scanBmadWorkspace` that `declaredStatus` is `"done"`, not `"in-progress"` |
| Plan file finalization & single-file invariant | Existing `story-closing-e2e-journeys-0-6-0-release-sync-live-theme-check-plan.md` has `ticket: '8'`, `container: epic-panel-readability-redesign`, `status: ready-for-dev` | Updated in place to `status: done`, `warnings: []`, all acceptance checkboxes `[x]`, `## Verification` populated; `epic-8.stories.length === 8` and `metrics.totalStories === 48` | If `totalStories !== 48` or `epic-8.stories.length !== 8`, check for stray unmatched `plan-*.md`/`story-*.md` files |
| Dual progress & tracker drift parity | Post-edit `scanBmadWorkspace(process.cwd())` and `reconcileWorkspaceTrackers(process.cwd(), { dryRun: true })` | `completedEpics: 8/8`, `declaredDoneStories: 48/48` (`100%`), `smartDoneStories: 48/48` (`100%`), `reviewStories: 0`, `reconciledStoriesCount: 0`, dry-run `changes.length === 0` | Any non-zero drift or `reviewStories > 0` fails acceptance and must be diagnosed before reporting done |
| Release sync & full automated gate | `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` and `node ../scripts/validate.mjs` | Exit code `0`; all tests pass (`>= 266/266` across `61` suites); `[check-version-sync] OK: all 3 versions match (0.6.0)`; repo-root validator confirms `bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` | Any test failure or version mismatch blocks closure |

</intent-contract>

## Code Map

### Files to Edit in Build Step (Closure Only)
- `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/tickets/tickets.toml` (`99` lines):
  - Entries `1`–`7` (`lines 4-86`) already have `status = "done"`.
  - Entry `8` (`lines 88-98`): update `line 92` from `status = "review"` to `status = "done"`.
- `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/epic-panel-readability-redesign.md` (`68` lines):
  - Frontmatter `lines 1-18`: insert `status: done` between `line 15` (`after: [epic-panel-polling-safety, epic-focus-hero-engine]`) and `line 16` (`refined: true`), matching all 7 previously closed epics (e.g. `epic-focus-hero-engine.md:13`, `epic-panel-polling-safety.md:14`).
- `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/tickets/story-closing-e2e-journeys-0-6-0-release-sync-live-theme-check-plan.md` (this file):
  - Update frontmatter `status: ready-for-dev` → `status: done` and `warnings: []`.
  - Check off the remaining Build closure items in `## Tasks & Acceptance` and append `## Verification` with the exact commands and observed outputs.

### Already-Completed & Read-Only Verification Surfaces (Do Not Edit)
- `.zcode-plugin/plugin.json:3` — `"version": "0.6.0"` (already bumped).
- `../marketplace.json:7` — `"version": "0.6.0"` for `bmad-companion` (already bumped).
- `scripts/mcp-server.mjs:729` — `serverInfo.version: "0.6.0"` (already bumped).
- `assets/panel.html:1743,2310` — `appInfo.version: "0.6.0"` and `#projectTitle` banner `· BMAD Companion v0.6.0` (already bumped; 4 live-screenshot UX polish items completed in Task #1).
- `tests/e2e-journeys.test.mjs:862-1558+` — covers strict zero-eval inline script parse (`863`), `0.6.0` 4-surface release sync (`868`), `UJ-1` (`893`), `UJ-2` (`1082`), `UJ-3` (`1189`), `UJ-4` (`1322`), `Flow 6` (`1388`), and `Flow 7` (`1558`).
- `tests/mcp-surface.test.mjs:1590` and `tests/panel-guards.test.mjs:4684` — regression coverage for the 4 live `v0.6.0` screenshot polish fixes landed in Task #1.
- `scripts/bmad-engine.mjs:1831-1955` — v7 `tickets.toml` / plan-file matcher (`1837-1853`), unmatched plan-file fallback (`1902-1927`), and epic status aggregation (`1932-1952`: `epicDeclaredStatus` reads `epicMeta.status || "in-progress"`, `epicSmartStatus` resolves `"done"` when `doneSmart === epicStories.length`).
- `scripts/check-version-sync.mjs` and `../scripts/validate.mjs` — version tri-sync and repo-root plugin validation CLIs.

## Tasks & Acceptance

**Already Delivered & Verified in Working Tree (Baseline Confirmed 2026-11-27):**
- [x] `tests/e2e-journeys.test.mjs` — Extended with `0.6.0` release-sync check, Flow 6 (Focus View on long queued task across 5s poll, interactive-descendant guard, in-place model edit + reconcile, capture-phase `Escape` restore, missing-item toast), and Flow 7 (new-user Work hero → Action Window → Queue → Project) alongside `UJ-1`–`UJ-4`.
- [x] `.zcode-plugin/plugin.json`, `../marketplace.json`, `scripts/mcp-server.mjs`, `assets/panel.html` — Bumped version `0.5.4` → `0.6.0` across all 4 release surfaces.
- [x] **HITL Live Visual Inspection & Polish** — Live ZCode Desktop screenshots of `v0.6.0` in dark and light host themes were inspected across Work, Queue, and Project (confirming Palette C canvas softness, contrast, 3-tab shell, and version sync), and the 4 minor UX polish items spotted in the screenshots were implemented and test-covered in Task #1.
- [x] Baseline automated gate — `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` passed (`266/266` tests across `61` suites, `[check-version-sync] OK: all 3 versions match (0.6.0)`, `bmad-companion v0.6.0 validated`).

**Pending Closure Execution (For Build Step):**
- [x] `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/tickets/tickets.toml` (`line 92`) — Change `[[entry]]` `id = 8` from `status = "review"` to `status = "done"`, preserving all comments, formatting, and entries `1`–`7` (`status = "done"`).
- [x] `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/epic-panel-readability-redesign.md` (`lines 15-17`) — Insert `status: done` in frontmatter between `after:` and `refined: true` (matching Epics 1–7) so Epic 8's declared and smart statuses both resolve to `"done"`.
- [x] `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/tickets/story-closing-e2e-journeys-0-6-0-release-sync-live-theme-check-plan.md` — Update frontmatter to `status: done` and `warnings: []`, check off all Build closure tasks, and add `## Verification` recording the executed verification commands and outputs.
- [x] Post-closure verification gate — Run:
  1. `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`
  2. `node ../scripts/validate.mjs`
  3. Live engine & dry-run reconciler check: `node -e 'import("./scripts/bmad-engine.mjs").then(m => { const s = m.scanBmadWorkspace(process.cwd()); const r = m.reconcileWorkspaceTrackers(process.cwd(), { dryRun: true }); const e8 = s.epics.find(e => e.slug === "epic-panel-readability-redesign"); console.log(JSON.stringify({ metrics: s.metrics, epic8: { declaredStatus: e8?.declaredStatus, smartStatus: e8?.smartStatus, total: e8?.stories.length }, dryRunChanges: r.changes.length }, null, 2)); })'`
  and confirm exit code `0`, `266/266` (or more) tests passing, `v0.6.0` synced, `8/8` epics (`epic-8` `declaredStatus: "done"`, `smartStatus: "done"`, `8` stories), `48/48` stories (`100%` declared and smart, `0` review, `0` reconciled drift), and `dryRunChanges === 0`.

**Acceptance Criteria:**
- Given `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/tickets/tickets.toml`, when Story 8.8 (`id = 8`) is updated to `status = "done"`, then all 8 entries (`1`–`8`) parse cleanly with `status = "done"` and zero unrelated lines or comments are altered.
- Given `_bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/epic-panel-readability-redesign.md`, when `status: done` is added to its frontmatter, then `scanBmadWorkspace(process.cwd())` reports `epic-8` with `declaredStatus === "done"`, `smartStatus === "done"`, `declaredProgressPct === 100`, `smartProgressPct === 100`, and `stories.length === 8`.
- Given this plan file updated in place to `status: done` with `warnings: []` and recorded `## Verification`, when `scanBmadWorkspace(process.cwd())` and `reconcileWorkspaceTrackers(process.cwd(), { dryRun: true })` run, then `metrics` reports `totalEpics: 8`, `completedEpics: 8`, `totalStories: 48`, `declaredDoneStories: 48`, `smartDoneStories: 48`, `reviewStories: 0`, `declaredOverallPct: 100`, `smartOverallPct: 100`, and `dryRun` reports `0` pending tracker changes.
- Given the completed closure, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` and `node ../scripts/validate.mjs` are executed, then both exit with code `0`, all tests pass with zero failures/skips, and version `0.6.0` is validated across all release surfaces.

## Verification

- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` — exit `0`: `266` tests across `61` suites (`266` pass, `0` fail, `0` skipped, `duration_ms 18276.5056`), followed by `[check-version-sync] OK: all 3 versions match (0.6.0)` and repo-root validation (`✓ bmad-companion v0.6.0 validated`, `✓ vibe-debrief v0.4.0 validated`, `✓ project-colors v0.1.0 validated`).
- `node -e 'import("./scripts/bmad-engine.mjs")...'` (live `scanBmadWorkspace` + `reconcileWorkspaceTrackers({ dryRun: true })`) — exit `0`:
  - `metrics`: `totalEpics: 8`, `completedEpics: 8`, `totalStories: 48`, `declaredDoneStories: 48`, `smartDoneStories: 48`, `reviewStories: 0`, `inProgressStories: 0`, `backlogStories: 0`, `reconciledStoriesCount: 0`, `declaredOverallPct: 100`, `smartOverallPct: 100`
  - `epic8`: `declaredStatus: "done"`, `smartStatus: "done"`, `declaredProgressPct: 100`, `smartProgressPct: 100`, `total: 8`
  - `dryRunChanges`: `0`
