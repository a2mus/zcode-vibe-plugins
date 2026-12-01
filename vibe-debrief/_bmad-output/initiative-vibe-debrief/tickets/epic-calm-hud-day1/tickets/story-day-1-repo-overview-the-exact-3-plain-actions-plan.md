---
title: 'Day-1 Repo Overview & the exact 3 plain actions'
type: feature
ticket: 2
story: '13.2'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R2, FR-1, FR-2, SM-1]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/story-panel-shell-design-tokens-jargon-lint-c3-plan.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'assets/panel.html'
  - 'tests/debrief-engine.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
  - 'tests/panel-a11y.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
  - 'tests/panel-shell-lint.test.mjs'
warnings:
  - 'WORKING TREE BASELINE (re-verified 2026-12-01, Planning Task #27): HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` plus uncommitted Epics 10-13 and Story 14.1 changes across `AGENTS.md`, `assets/panel.html`, `scripts/`, `skills/`, `commands/`, `tests/`, and epic plans. Full verification gate executed cleanly this session: `node --test "tests/*.test.mjs"` -> exit `0` (`624` tests across `99` suites: `622` pass, `0` fail, `2` skipped win32 filename fixtures, `0` todo); `node scripts/check-version-sync.mjs` -> exit `0` (all 4 version locations synced to `0.4.0`); `node ../scripts/validate.mjs` -> exit `0` (`vibe-debrief v0.4.0` validated, inline panel `<script>` parsed). Targeted Story 13.2 run `node --test tests/debrief-engine.test.mjs tests/transports-and-sync.test.mjs tests/panel-a11y.test.mjs tests/cockpit-e2e.test.mjs tests/panel-shell-lint.test.mjs` -> exit `0` (`239` tests across `47` suites: `239` pass, `0` fail).'
  - 'ALREADY LANDED & VERIFIED ON UNCOMMITTED WORKING TREE (Planning Task #27 audit, 2026-12-01): An earlier queue pass already implemented every Story 13.2 deliverable — `deriveRepoOverview` plus `repoOverview`/`resumeRecap` wiring in `scripts/debrief-engine.mjs` (`:3889-4252`, `:5749-5791`), the `#day1OverviewView` / `#repoOverviewCard` / `#primaryActionStack` / `#resumeRecapSlot` / `#focalStubView` surfaces in `assets/panel.html` (`:719-906`, `:1042-1109`, `:1683-1789`, `:2059-2279`), and Story 13.2 suites in `tests/debrief-engine.test.mjs` (`:3270-3425`), `tests/transports-and-sync.test.mjs` (`:1658-1740`), `tests/panel-a11y.test.mjs` (`:1142-1302`), and `tests/cockpit-e2e.test.mjs` (`:658-769`) — and `tickets.toml` entry `2` already reads `status = "done"`. CRITICAL PRESERVATION GUARDRAIL: Stories 13.1 (shell), 13.3 (`rhythm` / `resumeRecap` state), 13.4 (`#milestoneBanner`, `#calmAmbientStrip`), 13.5-13.6, and 14.1 (`changeInspector`) all live inside the same uncommitted files. The downstream build step MUST NOT overwrite, strip, or revert any of it; it must audit every Story 13.2 acceptance criterion against the working tree, re-run the full deterministic gate, and only edit files if a genuine uncovered edge case or regression is found.'
  - 'oversized'
deferred:
  - 'Deriving resumeRecap from lastSessionAt and milestone/cold-start rhythm detection belongs to Story 13.3 (landed on the working tree — preserve intact); Story 13.2 renders the #resumeRecapSlot conditionally from state.resumeRecap (inert/hidden when null).'
  - 'calm-ambient-strip and milestone-banner UI belong to Story 13.4 (landed on the working tree — preserve intact).'
  - 'Live Change Inspector (3-Notch Zoom Dial + flow-canvas + code-proof-pane), Project Study Guide, and Private Explain-this drawer belong to Epics 14-16 (Story 14.1 landed on the working tree — preserve intact); Story 13.2 wires the 3 primary actions to clean focal-view stubs with back navigation.'
---

<intent-contract>

## Intent

**Problem:** Story 13.2 (`R2`, parent `FR-1`, `FR-2`, `SM-1`) requires the zero-setup Day-1 first screen of the VibeCompass Calm HUD: a `repo-overview-card` carrying the repo name in `{typography.overview-title}` (`16px/700`), a `branch · short-hash` anchor from `getGitStatus` (file-mtime anchor when git is absent, per `EXPERIENCE.md` Flow 1 fallback), the embedded Epic 9 `freshness-pulse`, and a 2-sentence deterministic summary derived from README / entry files / `classifyProjectType` / git log with zero AI calls (`A2`/`AD-7`); a `primary-action-stack` rendering the exact three plain labels — `Explain what just changed`, `Learn the concepts used here`, `Explain this` — in vertical stack order, each with a one-line subtitle, keyboard-activatable (`Enter`/`Space`) with a `>= 3:1` `:focus-visible` ring; honest empty/trivial-repo copy per the `EXPERIENCE.md` state table; and a Cold-Start Resume Recap slot inside the card rendered only when `state.resumeRecap` carries content.

**Approach:** Direct codebase investigation on `2026-12-01` (Planning Task #27) confirmed that every Story 13.2 deliverable is already implemented and passing on the uncommitted working tree (landed by the earlier queue pass alongside Stories 13.1, 13.3-13.6, and 14.1; see warnings). This ready-for-dev plan anchors the exact file paths, verified line ranges, and Given/When/Then acceptance criteria so the downstream build step audits every `R2` clause against `scripts/debrief-engine.mjs`, `assets/panel.html`, and the four Story 13.2 test suites without disturbing sibling-story work, fixes any uncovered edge case only if found, and re-verifies the full deterministic repository gate.

## Boundaries & Constraints

**Always:**
- Keep `deriveRepoOverview` and `buildFullPanelState` 100% read-only with zero disk writes (calling `vibe_debrief_get_state` with no args on a brand-new temp workspace must never create `.zcode/` or any config/state file — `scripts/mcp-server.mjs:941-972` persists only when optional `persona`/`responseType` args are passed or the opt-in `acknowledgeSignal` fires) and zero AI/network calls (`A2`/`AD-7`).
- Keep `scripts/debrief-engine.mjs` pure with respect to `stdin`/`stdout` and free of `process.cwd()`/`process.env` lookups inside `deriveRepoOverview` (all git invocation goes through `scripts/live-repo-engine.mjs`).
- Guard every git call behind `hasGitMarker` (ancestor `.git` walk, `scripts/debrief-engine.mjs:3889-3896`) so non-git workspaces spawn **zero** `git` processes (asserted via `GIT_TRACE` at `tests/debrief-engine.test.mjs:3335`) while `panelState.freshness` (`status: "live"`, `currentDebrief.freshness.lock: "empty"`) stays intact.
- Anchor git-less or unborn-HEAD workspaces to bounded file `mtime` metadata (`scanLatestFileMtime`, `scripts/debrief-engine.mjs:4007`) and keep all three `primary-action-stack` buttons active (`EXPERIENCE.md` Flow 1 fallback).
- Render `primary-action-stack` with the exact three labels in vertical stack order — `1. Explain what just changed` (lead tint), `2. Learn the concepts used here`, `3. Explain this` — each with a one-line subtitle, clickable and keyboard-activatable (`Enter`/`Space` with `preventDefault`), and carrying a `>= 3:1` `:focus-visible` ring.
- Render honest empty/trivial-repo copy when a workspace has 0 files or 1-2 starter files (`EXPERIENCE.md` State Patterns), and render `#resumeRecapSlot` inside `#repoOverviewCard` only when `state.resumeRecap` carries recap content.
- Keep `assets/panel.html` 100% compliant with `tests/panel-shell-lint.test.mjs` (`C1` CSP safety + `C3` zero banned jargon: no `STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff`, `FlowDiff`, or persona names in any user-facing markup, attributes, or JS UI strings), `escapeHtml()` every dynamic string, and preserve all Story 9.3 `#freshnessPulseStatus`/`#freshnessPulse` IDs, classes, and ARIA attributes intact inside the overview card.

**Never:**
- Never revert, strip, or overwrite already-landed Story 13.1 shell, 13.3 (`rhythm`/`normalizeResumeRecap`), 13.4 (`#milestoneBanner`/`#calmAmbientStrip`), 13.5-13.6, or 14.1 (`changeInspector`) code or tests on the working tree.
- Never modify `scripts/live-repo-engine.mjs`, `scripts/mcp-server.mjs` (`vibe_debrief_get_state` already calls `buildFullPanelState` at `:967`), `scripts/hook-runner.mjs`, `scripts/anti-rot-engine.mjs`, `skills/`, or `commands/` for Story 13.2.
- Never populate `resumeRecap` or implement milestone/cold-start rhythm detection in `hook-runner.mjs` inside Story 13.2 (Story 13.3 owns it and has already landed it — preserve).
- Never build the full Change Inspector / 3-Notch Zoom Dial (Epic 14), Study Guide grid (Epic 15), or live side-channel RPC (Epic 16) — Story 13.2 ships focal-view stubs only.
- Never add `package.json`, external dependencies, or write runtime artifacts under `.zcode/`.
- Never create a second plan file with `ticket: 2` inside `epic-calm-hud-day1/tickets/` (duplicate plans for the same ticket id are rejected), and never mark ticket `13.2` done in `tickets.toml` before the build-step audit and verification pass (entry `2` already reads `status = "done"` from the earlier pass — preserve it untouched; the build step re-confirms and restores this file's frontmatter to `done`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Brand-new git repo (zero config writes) | Temp git repo with `README.md`, `package.json`, `src/index.mjs`, 1+ commits, no `.zcode/` dir | `vibe_debrief_get_state` writes zero files on disk; `repoOverview` has `repoName`, `hasGit: true`, `branch`, 7-char `shortHash`, `anchorLabel: "<branch> · <hash>"`, 2-sentence `summary`, `freshness.status: "live"`; panel renders `#repoOverviewCard` + 3 actions | No error expected |
| Git-less workspace (mtime fallback) | Non-git folder (`createTempWorkspace`) with `README.md` + `src/app.js` + `src/helper.js` (3 files) | Zero `git` processes spawned (proven via `GIT_TRACE`); `repoOverview` has `hasGit: false`, `anchorMode: "mtime"`, `branch: null`, `shortHash: null`, `latestModifiedAt` ISO string, `latestFile`, `fileCount: 3`, 2-sentence summary; all 3 actions stay enabled and activatable | Missing/unreadable stat entries skipped cleanly |
| Git repo with unborn HEAD | `git init` with files on disk, 0 commits | `hasGit: true`, `branch` populated, `shortHash: null`, `anchorMode: "mtime"`, `anchorLabel` reflects branch + disk files, 2-sentence summary notes no commits yet | No throw from `buildChangeTimeline` |
| Git binary missing on `.git` repo | Workspace with `.git`, `GIT_PATH` pointing to nonexistent binary | `deriveRepoOverview` falls back to mtime anchor (`anchorMode: "mtime"`, `gitUnavailable: true`), `repoOverview.freshness.status: "degraded"` (`reason: "git-unavailable"`), never fabricates `"live"` | No throw; MCP/panel stay protocol-clean |
| Empty workspace (0 files) | Brand-new empty directory | `isEmpty: true`, `stateKind: "empty"`, honest 2-sentence summary (`no project files yet`), `#overviewHonestyNote` visible, zero blank boxes, all 3 actions still keyboard-operable | Zero git spawns |
| Trivial repo (1 README or 1-2 files) | Directory with only `README.md` (or 1-2 small files) | `isTrivial: true`, `stateKind: "trivial"`, honest 2-sentence summary + `#overviewHonestyNote` noting patterns appear as the codebase grows | No throw |
| Cold-Start Resume Recap slot | `state.resumeRecap` absent vs `{ headline, summary, commits: [{ shortHash, subject }] }` | Hidden (`display: none`, `hidden`) when `resumeRecap` is absent/empty; visible inside `#repoOverviewCard` with escaped commit list when present | Missing/non-array `commits` degrades safely |
| 3 primary actions & stub navigation | Click, `Enter`, or `Space` on each of the 3 buttons + `← Back` / `Escape` | Opens `#focalStubView` for the selected action (`Explain what just changed`, `Learn the concepts used here`, `Explain this`), hides `#day1OverviewView`; `← Back` or `Escape` restores overview and focuses triggering button | Zero RPC errors; no C3 jargon |
| Minimal legacy/unit pushState payload | `env.pushState({ projectName: "demo", currentDebrief })` without `repoOverview` | `renderRepoOverview` falls back gracefully using `state.projectName` and `state.gitBranch` without throwing; existing Story 9.3/13.1 DOM tests stay green | Missing nested keys tolerated |

</intent-contract>

## Code Map

Baseline verified `2026-12-01` on the current working tree (Planning Task #27; HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Epics 10-13 & Story 14.1 work):
- `node --test "tests/*.test.mjs"` -> exit `0`; `624` tests across `99` suites (`622` pass, `0` fail, `2` skipped win32 filename fixtures, `0` todo).
- `node --test tests/debrief-engine.test.mjs tests/transports-and-sync.test.mjs tests/panel-a11y.test.mjs tests/cockpit-e2e.test.mjs tests/panel-shell-lint.test.mjs` -> exit `0`; `239` tests across `47` suites (`239` pass, `0` fail).
- `node scripts/check-version-sync.mjs` -> exit `0`; all 4 version locations synced to `0.4.0`.
- `node ../scripts/validate.mjs` -> exit `0`; `vibe-debrief v0.4.0` validated (inline panel `<script>` parsed).

Production files (already landed on the working tree — audit in place, edit only if a gap or regression is found):
- `scripts/debrief-engine.mjs` (`5,791` lines):
  - `:13-24` imports `buildChangeTimeline`, `classifyProjectType`, `deriveRepoStructure`, `getGitStatus`, `readLiveFile` (plus `captureFreshnessLock`, `extractFileSymbols`, `getGitPatchHunks`, `resolveWorkspacePath`, `scanImportGraph`) from `./live-repo-engine.mjs` — reused unchanged.
  - `:3889-3896` `hasGitMarker` — ancestor `.git` marker walk guarding every git spawn in the overview path (supports nested subdirectories and worktrees).
  - `:3900-4047` overview helpers: `normalizeOverviewSentence` (`:3900`, one-sentence clamp), `extractReadmeLeadSentence` (`:3919`), `readPackageMetadata` (`:3961`), `detectEntryFiles` (`:3991`), `scanLatestFileMtime` (`:4007`, bounded to 200 files), `formatStackLabel` (`:4029`).
  - `:4049-4252` `deriveRepoOverview(workspaceRoot, options = {})` — pure, zero-AI, zero-write: `repoName` fallback chain, `hasGit`/`gitUnavailable`, `anchorMode` `"git"` vs `"mtime"`, 7-char `shortHash`, `anchorLabel` variants (`<branch> · <shortHash>` / `Local folder · updated <date> (<file>)` / `<branch> · disk files (no commits yet)` / `Local files · git unavailable`), `latestModifiedAt`/`latestFile`/`fileCount`, `topLevelDirs` (max 6), `entryFiles`, `projectType`, `recentCommits` (max 5 via `buildChangeTimeline`), `isEmpty`/`isTrivial`/`stateKind` (`"empty"`/`"trivial"`/`"ready"`), `honestyNote`, exactly-2-sentence `summary`, `freshness` (`live`, or `degraded` with `reason: "git-unavailable"`).
  - `:5650-5791` `buildFullPanelState(workspaceRoot)` — calls `deriveRepoOverview` at `:5749` with `{ projectName, checkedAt, panelFreshness }` and returns the intact Epic 9 `freshness` surfaces shape (`:5737-5746`, `:5780`) plus `repoOverview` (`:5781`), `changeInspector` (`:5782`), and `resumeRecap` via `normalizeResumeRecap(state.resumeRecap)` (`:5755`, `:5783`).
- `scripts/mcp-server.mjs` (read-only for Story 13.2):
  - `:941-972` `vibe_debrief_open` / `vibe_debrief_get_state` — persists only when `args.persona` or `args.responseType` are passed (`:955-960`) or on the opt-in `acknowledgeSignal` path (`:961-965`); the no-args `get_state` path writes zero files and returns `buildFullPanelState(workspaceRoot)` as `structuredContent` (`:967-971`).
- `assets/panel.html` (`2,377` lines):
  - `:719-906` CSS: `.day1-overview` (`:719`), `.repo-overview-card` (`:726`), `.overview-header-row` (`:738`), `.overview-title` (`:755`, `16px/700`), `.overview-anchor` (`:765`), `.overview-summary` (`:773`), `.overview-honesty-note` (`:781`), `.resume-recap-slot` (`:793`), `.primary-action-stack` (`:838`, `flex-direction: column`), `.primary-action-btn` (`:845`) + `.is-lead` accent tint (`:868`), `.focal-stub-card` (`:891`); `button:focus-visible` `2px solid var(--accent)` ring; all wrapping safely at `320px` with `overflow-wrap: anywhere`.
  - `:1042-1109` markup: `#day1OverviewView` (`:1043`), `#repoOverviewCard` (`:1044`, `aria-labelledby="overviewRepoName"`), `.overview-header-row` with `#overviewRepoName` (`:1047`), `#overviewAnchor` (`:1048`) and the Story 9.3 `#freshnessPulseStatus`/`#freshnessPulse` block embedded verbatim (`:1051-1057`), `#overviewSummary` (`:1060`), `#overviewHonestyNote` (`:1061`, hidden), conditional `#resumeRecapSlot` (`:1064-1070`, hidden by default), `#primaryActionStack` (`:1073`) with the three `<button type="button">` in stack order — `#actionExplainChanges` `Explain what just changed` (`:1077-1082`), `#actionLearnConcepts` `Learn the concepts used here` (`:1086-1091`), `#actionExplainThis` `Explain this` (`:1095-1100`), each with a one-line `.primary-action-subtitle` — and `#focalStubView` (`:1105-1109`) with `#btnFocalStubBack` (`← Back to overview`), `#focalStubTitle`, `#focalStubBody`.
  - `:1122-1127` `uiState { activeFocalView: "overview", lastActionTriggerId: null }`; `:1683-1695` `FOCAL_ACTION_STUBS` with the exact three titles and Epic 14/15/16 cross-reference bodies.
  - `:1709-1744` `renderResumeRecapSlot` — hides + empties `#resumeRecapSlot` when the recap is absent/empty; otherwise renders the escaped headline/summary plus a capped 5-commit list (`escapeHtml` on every string, `&lt;script&gt;`-safe).
  - `:1746-1789` `renderRepoOverview` — tolerates missing `state.repoOverview` by falling back to `state.projectName` / `state.gitBranch || state.branch` and a plain summary (keeps Story 9.3/13.1 mock-state DOM tests green); writes via `textContent` only; re-enables all three action buttons (`:1778-1786`); binds the recap slot (`:1788`).
  - `:2059-2082` `openFocalStub` (records `lastActionTriggerId`, hides overview/strip/banner, shows `#focalStubView`, focuses `#btnFocalStubBack`); `:2084-2114` `closeFocalStub({ restoreFocus })` returning focus to the triggering button (or `#actionExplainChanges`).
  - `:2116-2121` `renderPanelState` calls `renderRepoOverview(currentState)` on every state push.
  - `:2160-2169` window `Escape` — closes the `#settingsPopover` first (Story 13.1), otherwise closes the focal stub with focus return (no interference).
  - `:2250-2266` `primaryActionWiring` — `click` + `keydown` (`Enter`/`Space` with `preventDefault`) on the three action buttons; `:2268-2279` `#btnFocalStubBack` `click` + `Enter`/`Space` with `restoreFocus: true`.

Story 13.2 test files (already implemented and passing on the working tree — audit in place, edit only if a gap or regression is found):
- `tests/debrief-engine.test.mjs` (`4,017` lines):
  - `:3270-3425` `describe("Story 13.2 — Day-1 Repo Overview (deriveRepoOverview & buildFullPanelState)")`: `:3271` brand-new git repo — asserts no `.zcode/` before AND after `buildFullPanelState`, `repoName`, `hasGit: true`, `anchorMode: "git"`, 7-hex `shortHash`, `anchorLabel: "<branch> · <hash>"`, `stateKind: "ready"`, live `repoOverview.freshness` + `panelState.freshness`, `resumeRecap: null`, and an exactly-2-sentence summary; `:3312` git-less workspace — `GIT_TRACE` proves zero git spawns (`:3335`), `anchorMode: "mtime"`, null `branch`/`shortHash`, `fileCount: 3`, ISO `latestModifiedAt`, `latestFile`, `Local folder` anchor, live freshness; `:3353` unborn-HEAD repo without throwing, mtime anchor; `:3378` `GIT_PATH` to a nonexistent binary — `gitUnavailable: true`, `anchorMode: "mtime"`, `freshness: "degraded"` (`reason: "git-unavailable"`); `:3402` empty (`stateKind: "empty"`) + trivial (`stateKind: "trivial"`) honesty and `resumeRecap` pass-through (`savePersistedState` then `deepEqual` through `buildFullPanelState`).
  - `:3217`, `:3261`, `:3565-3583` pre-existing zero-git-spawn / `GIT_PATH`-degradation invariants that must stay green.
- `tests/transports-and-sync.test.mjs` (`2,532` lines):
  - `:1658-1740` `describe("Story 13.2 — Day-1 Repo Overview over MCP stdio")`: `:1659` `vibe_debrief_get_state` on a brand-new temp git workspace — zero `.zcode/` writes asserted on disk before and after the call, `structuredContent.repoOverview` with `repoName`/`branch`/7-hex `shortHash`/`anchorLabel "<branch> · <hash>"`/live `freshness` and an exactly-2-sentence summary; `:1703` `vibe_debrief_get_state` on a git-less temp workspace — zero `.zcode/` writes, `anchorMode: "mtime"`, null `branch`/`shortHash`, `fileCount: 3`, `latestModifiedAt`/`latestFile`, `Local folder` anchor, live freshness.
- `tests/panel-a11y.test.mjs` (`1,616` lines):
  - `:1142-1302` `describe("Story 13.2 — Day-1 Repo Overview, exact 3 plain actions & conditional recap slot")`: `:1143` static contract — `.overview-title` `16px/700`, `.primary-action-stack` `flex-direction: column`, `button:focus-visible` `2px solid var(--accent)`, `#freshnessPulseStatus` and `#resumeRecapSlot` nested inside `#repoOverviewCard`, `#resumeRecapSlot` ships `hidden`, `deepEqual` titles `["Explain what just changed", "Learn the concepts used here", "Explain this"]` (`:1163-1167`), 3 one-line subtitles, `.is-lead` on `#actionExplainChanges`; `:1175` DOM interaction — `click` opens the stub and focuses `#btnFocalStubBack`, `Enter`/`Space` keydowns are `preventDefault`-ed and open the matching stub titles, `← Back` and `Escape` restore `#day1OverviewView` and return focus to the triggering button; `:1224` no-git mtime card rendering with all 3 actions enabled (no `aria-disabled`), trivial-repo honesty note visible, and the conditional `#resumeRecapSlot` (hidden + empty when `state.resumeRecap` is null; populated and `&lt;script&gt;`-escaped when present).
- `tests/cockpit-e2e.test.mjs` (`1,124` lines):
  - `:658-769` `describe("Story 13.2 — Day-1 Repo Overview E2E <-> real MCP server")`: `:659` fresh-install open on a real temp git repo — zero `.zcode/` writes on disk, populated `#overviewRepoName`, `#overviewAnchor` matching `/^.+ · [0-9a-f]{7}$/`, repo-derived summary, live `#freshnessPulse`, hidden `#resumeRecapSlot`, working 3-action stub open/back; `:695` git-less temp repo — `Local folder` mtime anchor, summary, all 3 actions active; `:729` dated-gap commits render inside `#resumeRecapSlot` after a session-start cold-start and the slot hides on the second read after inspect (Story 13.3 integration).
- `tests/panel-shell-lint.test.mjs` (`197` lines) — C1/C3 guard, run unchanged: zero banned jargon in any user-facing copy (including the three action labels and the mtime anchor strings) and zero `eval`/`new Function`/inline `on*=`/external references in `assets/panel.html`.

## Tasks & Acceptance

**Execution (audit-first on the already-landed working tree; edit only if an uncovered edge case or regression is found):**
- [ ] `scripts/debrief-engine.mjs` -- Audit `deriveRepoOverview` (`:4049-4252`) and its `buildFullPanelState` wiring (`:5749`, `:5781`, `:5783`) against every I/O matrix row: zero disk writes on the get_state path, ancestor `.git` guard with zero git spawns on git-less workspaces, `branch · shortHash` anchor on brand-new git repos, mtime fallback on git-less/unborn-HEAD/missing-binary workspaces, empty/trivial honesty, and `resumeRecap` pass-through. Edit only if a defect is found.
- [ ] `assets/panel.html` -- Audit the Day-1 surfaces: `repo-overview-card` (`overview-title` `16px/700` typography, anchor, embedded Story 9.3 pulse verbatim, 2-sentence summary, honesty note), conditional `#resumeRecapSlot` binding, `primary-action-stack` with the exact three labels in stack order + one-line subtitles + `click`/`Enter`/`Space` wiring + `>= 3:1` focus-visible ring, and `#focalStubView` `← Back`/`Escape` focus return; confirm zero C1/C3 violations and clean `320px` rendering in both themes. Edit only if a defect is found.
- [ ] `tests/debrief-engine.test.mjs` -- Audit the Story 13.2 suite (`:3270-3425`) for full I/O matrix coverage (git repo zero-writes, git-less zero-spawn mtime fallback, unborn HEAD, missing `GIT_PATH`, empty/trivial honesty, `resumeRecap` pass-through). Extend only if a gap is found.
- [ ] `tests/transports-and-sync.test.mjs` -- Audit the stdio assertions (`:1659` brand-new git workspace: zero `.zcode/` writes + `repoOverview`/`freshness` fields; `:1703` git-less workspace: mtime-fallback card data). Extend only if a gap is found.
- [ ] `tests/panel-a11y.test.mjs` -- Audit the static contract (`:1143` exact labels, stack order, typography, focus ring, pulse + recap-slot embedding) and the DOM interaction assertions (`:1175` keyboard stub navigation + focus return; `:1224` no-git card + conditional recap slot). Extend only if a gap is found.
- [ ] `tests/cockpit-e2e.test.mjs` -- Audit the real-MCP E2E cases (`:659` fresh-install git repo with zero config writes; `:695` git-less mtime fallback; `:729` recap slot population/clear). Extend only if a gap is found.
- [ ] Verification gate -- Run `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` and confirm exit `0` across all three commands without disturbing any uncommitted work; then restore this file's frontmatter `status` to `done` (tickets.toml entry `2` is already `done`).

**Acceptance Criteria:**
- Given a brand-new git repository workspace with no `.zcode/` directory and no AI keys configured, when `vibe_debrief_get_state` runs over MCP stdio, then zero files or directories are written under `.zcode/` and `structuredContent` carries `repoOverview` (`repoName`, `branch`, `shortHash`, `anchorLabel` in `branch · short-hash` format, 2-sentence `summary`) and `freshness` (`status: "live"`).
- Given a git-less directory containing source files on disk, when `vibe_debrief_get_state` runs over MCP stdio and mounts in the Calm HUD panel, then zero `git` subprocesses are spawned, `repoOverview` carries file-mtime fallback metadata (`anchorMode: "mtime"`, `latestModifiedAt`, `latestFile`), the card renders that anchor and 2-sentence summary, and all three primary action buttons remain enabled and activatable.
- Given a mounted Calm HUD panel, when the Day-1 overview renders, then `#repoOverviewCard` displays the repo name in `16px/700` `overview-title` typography, `branch · short-hash` (or mtime anchor), `#freshnessPulse`, and the 2-sentence summary; `#primaryActionStack` renders the exact labels `Explain what just changed`, `Learn the concepts used here`, and `Explain this` in that vertical order; and activating any of the three via `Enter`, `Space`, or `click` opens its focal-view stub with `>= 3:1` `:focus-visible` outlines and `Escape`/`← Back` focus return.
- Given an empty (0-file) or trivial (single README) workspace, when the Day-1 overview renders, then `#overviewSummary` and `#overviewHonestyNote` state honestly that no multi-file patterns exist yet without blank placeholder boxes.
- Given a panel state without `resumeRecap` versus one carrying `resumeRecap` commits, when `renderPanelState` runs, then `#resumeRecapSlot` stays hidden when absent and renders the escaped recap commits inside `#repoOverviewCard` when present.
- Given the completed changes, when `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` run, then all suites pass (including `tests/panel-shell-lint.test.mjs` C1/C3 lint with 0 violations), all 4 version locations stay synced to `0.4.0`, and the inline panel script validates cleanly.

## Implementation Notes

- 2026-12-01 (earlier queue pass; superseded task list): Implemented `deriveRepoOverview` and wired `repoOverview` + `resumeRecap` pass-through into `buildFullPanelState` in `scripts/debrief-engine.mjs`; added `#repoOverviewCard`, `#primaryActionStack` (exact 3 plain labels), conditional `#resumeRecapSlot`, and `#focalStubView` with keyboard/focus return in `assets/panel.html`; added unit, stdio, a11y/DOM, and E2E tests across `tests/debrief-engine.test.mjs`, `tests/transports-and-sync.test.mjs`, `tests/panel-a11y.test.mjs`, and `tests/cockpit-e2e.test.mjs`. Verified green at that point with `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` (545 tests: 543 pass, 0 fail, 2 skipped; 4/4 versions synced to `0.4.0`; `vibe-debrief v0.4.0 validated`).
- 2026-12-01 (Build Task #28, audit-first build step): Audited every acceptance criterion against the live working tree without editing any production or test file. Gate-named assertions re-confirmed in place: brand-new-git zero-write get_state + repo/branch·hash/summary/freshness at `tests/transports-and-sync.test.mjs:1659-1701`; git-less mtime-fallback card data at `:1703-1738`; static exact-3-labels/stack-order/recap-slot contract at `tests/panel-a11y.test.mjs:1256-1286`; keyboard wiring (click/Enter/Space preventDefault + Back/Escape focus return) at `:1288-1337`; conditional recap slot hidden-null vs escaped-render at `:1339-1411`. Verification: `node --test "tests/*.test.mjs"` -> exit `0` (643 tests / 641 pass / 0 fail / 2 skipped win32 fixtures; one prior invocation hit a transient timing flake in the Epic 2 `<= 50ms` Stop-hook latency budget check — 53.52ms under load — clean on re-run); targeted Story 13.2 suites (`debrief-engine`, `transports-and-sync`, `panel-a11y`, `cockpit-e2e`, `panel-shell-lint`) -> exit `0` (250 tests / 250 pass, jargon lint green); `node scripts/check-version-sync.mjs` -> exit `0` (0.4.0 x4); `node ../scripts/validate.mjs` -> exit `0`. Frontmatter restored to `done`; `tickets.toml` entry `2` confirmed `status = "done"`.
- Verified 2026-12-01 (Planning Task #27): All Story 13.2 production and test deliverables re-confirmed present and green on the uncommitted working tree (full gate: `624` tests / `622` pass / `0` fail / `2` skipped; targeted Story 13.2 suites: `239` pass / `0` fail), alongside Stories 13.1, 13.3-13.6, and 14.1. No production or test files were modified by this planning task. Preserved `tickets.toml` (entry `2` `status = "done"`) untouched per planning-only policy; this file's frontmatter was raised to `ready-for-dev` for queue handoff only — the build step re-audits and restores `done`.

## Plan Change Log

- 2026-12-01 (Planning Task #27): Re-audited the plan against the live working tree after the queue amendment: converted the execution tasks to audit-first form, refreshed every Code Map citation to current working-tree line numbers (the later Story 13.3-13.6/14.1 landings moved the Day-1 markup to `assets/panel.html:1042-1109` and the overview engine block to `scripts/debrief-engine.mjs:3889-4252`/`:5749-5791`), recorded the re-verified baseline (full gate `624` tests / `622` pass / `0` fail / `2` skipped; targeted `239` pass / `0` fail; version sync `0.4.0` x4; validate green), set frontmatter `status: ready-for-dev` for queue handoff (same convention as Planning Task #25 on the already-landed Story 13.1), and added an explicit preservation guardrail preventing the downstream build step from overwriting already-landed Stories 13.1/13.3-13.6/14.1 work.

## Review Triage Log

## Design Notes

- **Zero-git-spawn guard (`hasGitMarker`):** Walking `resolve(workspaceRoot)` upward to filesystem root for `existsSync(join(dir, ".git"))` before invoking `getGitStatus` / `buildChangeTimeline` keeps git-less directories at 0 spawns while supporting nested workspace subdirectories and git worktrees (`scripts/debrief-engine.mjs:3889-3896`). The invariant is asserted via `GIT_TRACE` at `tests/debrief-engine.test.mjs:3335` (Story 13.2 suite) in addition to the pre-existing `:3217`/`:3261`/`:3565-3583` zero-spawn and `GIT_PATH`-degradation tests.
- **Preserving `#freshnessPulseStatus` inside `#repoOverviewCard`:** Placing the existing `#freshnessPulseStatus` / `#freshnessPulse` markup verbatim inside `#repoOverviewCard`'s `.overview-header-row` satisfies `DESIGN.md:399` (`repo-overview-card` embeds `freshness-pulse`) while keeping every Story 9.3 static regex and DOM test green — asserted structurally at `tests/panel-a11y.test.mjs:1153`.
- **Graceful fallback for partial mock states:** Existing Story 9.3 and 13.1 DOM tests push minimal `{ projectName, currentDebrief }` objects without `repoOverview`. `renderRepoOverview(state)` (`assets/panel.html:1746-1762`) tolerates missing `state.repoOverview` by falling back cleanly to `state.projectName`, `state.gitBranch || state.branch`, and a plain fallback summary.
- **`resumeRecap` slot is render-only in 13.2:** `buildFullPanelState` passes `state.resumeRecap` through `normalizeResumeRecap` (`scripts/debrief-engine.mjs:5755`) without deriving it; Story 13.3 (already landed) populates the field, and `renderResumeRecapSlot` (`assets/panel.html:1709-1744`) only renders what arrives, hidden when empty — keeping the two stories decoupled.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, 0 failures (proves `debrief-engine.test.mjs`, `transports-and-sync.test.mjs`, `panel-a11y.test.mjs`, `cockpit-e2e.test.mjs`, `theme-parity.test.mjs`, and `panel-shell-lint.test.mjs` all green; observed 2026-12-01: `624` tests / `622` pass / `0` fail / `2` skipped win32-only).
- `node scripts/check-version-sync.mjs` -- expected: exit `0` (`OK: all 4 version locations synced to 0.4.0`; observed 2026-12-01).
- `node ../scripts/validate.mjs` -- expected: exit `0` (`✓ vibe-debrief v0.4.0 validated`; observed 2026-12-01, inline panel `<script>` parsed).
