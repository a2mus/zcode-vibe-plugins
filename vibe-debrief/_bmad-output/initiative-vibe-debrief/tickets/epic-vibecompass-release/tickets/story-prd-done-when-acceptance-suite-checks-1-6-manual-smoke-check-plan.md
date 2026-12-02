---
title: 'PRD Done-when acceptance suite (checks 1-6) + manual smoke checklist'
type: feature
ticket: 1
story: '18.1'
created: '2026-12-02'
status: review
baseline_revision: '111f2e297ea73e3a7d57cfbf9b629802507a5c7f'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
hitl: true
covers: [R1, SM-1, SM-2, SM-3, SM-4, SM-5, SM-6, FR-1, FR-2, FR-3, FR-4, FR-5, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, FR-12, FR-13, FR-14, C1, C2, C3, C4, C5, C6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/epic-vibecompass-release.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/tickets/tickets.toml'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/epic-wide-canvas-export.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md'
  - 'tests/helpers.mjs'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/agent-contract-lint.test.mjs'
  - 'tests/study-guide.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
warnings:
  - 'oversized'
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Epics 15-17 work in scripts/, assets/panel.html, tests/, and _bmad-output/). Baseline gate verified 2026-12-02 on Node v26.12.1: `node --test "tests/*.test.mjs"` -> exit 0 (744 tests / 134 suites: 742 pass, 0 fail, 2 win32-skipped, 0 todo); `node scripts/check-version-sync.mjs` -> exit 0 (0.4.0); `node ../scripts/validate.mjs` -> exit 0. Do not revert or disturb uncommitted work.'
  - 'All prerequisite stories (`after = ["9.3", "12.3", "13.4", "14.4", "15.4", "16.3", "17.2"]`) are `done` as of 2026-12-02. Both spike branches are resolved and bound: Spike 14.5 -> **Branch (b)** (1-click `<file>:<line>` copy + `status-toast` + engine anchor verification, `epic-change-inspector.md:61-65`) and Spike 17.3 -> **Branch (b) Option A** (adaptive in-panel `#wideCanvasShell` + wired `#gearExportHtmlBtn` & `#wideShellExportHtmlBtn` offline HTML export, `epic-wide-canvas-export.md:58-64`).'
  - 'Story 18.2 boundary: Brand sweep (`hook-runner.mjs` SessionStart banner, any remaining legacy export strings, and release semver bump across the 4 internal sync locations + `../marketplace.json`) belongs to Story 18.2 (`after = [1]`). Story 18.1 MUST NOT bump versions or alter production runtime code; it proves PRD Done-when checks 1-6 and delivers the manual smoke checklist so Story 18.2 has a green acceptance gate.'
  - 'Zero-dependency import guard (`tests/debrief-engine.test.mjs:2845-2867`) scans all `tests/*.test.mjs` lines for top-level `import`/`export ... from "<pkg>"`. Keep any fixture code strings in `tests/vibecompass-acceptance.test.mjs` inside string arrays without line-leading `import` statements for external packages.'
deferred:
  - 'VibeCompass release brand sweep, version stamp across all 5 locations, and Node 22 CI verification belong to Story 18.2 (`after = [1]`).'
  - 'Human execution and initialing of the `PENDING` desktop smoke checklist rows (`~0.5s` pulse visual legibility, Branch (b) clipboard toast, Branch (b) Option A adaptive wide canvas + offline HTML export on live ZCode Desktop, Web Speech `Listen` audio, and Flows 1-5) happen during the HITL desktop smoke run (`hitl = true`).'
  - 'Direct ZCode host editor open-at-line (`host-feature-request-fr7-file-open.md`) remains deferred post-v1 per Spike 14.5 Branch (b).'
  - 'Programmatic ZCode sidebar-to-main-stage promotion RPC (`host-feature-request-fr3-main-stage-promotion.md`) remains deferred post-v1 per Spike 17.3 Branch (b) Option A.'
---

<intent-contract>

## Intent

**Problem:** Individual feature epics (Epics 8–17) have unit and component suites, but there is not yet a single 1:1 executable acceptance suite proving all six PRD `Done when` checks (`prd-vibecompass-v1.md:165-170`) end-to-end against real temp git repositories with model keys unset, nor a recorded manual desktop smoke checklist beside the suite (`SM-1`–`SM-6`, human-only signals, and spike-dependent branches) gating Story 18.2's release stamp.

**Approach:**
1. **Share pure lint/harness helpers without double-running suites (`tests/helpers.mjs`):** Move/expose the pure C1/C3 lint (`lintPanelShell`, `extractUserFacingCopy`), agent-contract lint (`lintAgentContractMarkdown`, `stripDocumentedHistorySections`), Study Guide lint/anchor checks (`lintStudyGuideCopy`, `assertStudyGuideAnchorsResolve`), and the E2E panel/MCP harness (`callRealMcpTool`, `createCockpitE2eHarness`) in `tests/helpers.mjs` (which registers zero `node:test` blocks), keeping `tests/panel-shell-lint.test.mjs`, `tests/agent-contract-lint.test.mjs`, `tests/study-guide.test.mjs`, and `tests/cockpit-e2e.test.mjs` green by re-importing from `./helpers.mjs`.
2. **Create `tests/vibecompass-acceptance.test.mjs` mapping 1:1 onto PRD Done-when checks 1–6:** Exercise the outermost real surfaces (spawned `scripts/mcp-server.mjs`, spawned `scripts/hook-runner.mjs`, `assets/panel.html` via `createCockpitE2eHarness`, `generateStandaloneHtmlArtifact`, `skills/` + `commands/`) on disposable `createTempGitWorkspace` + `createTempHome` fixtures with `VIBE_DEBRIEF_OPENAI_KEY: ""` and `OPENAI_API_KEY: ""` (and guarded network). Include one named test per Done-when check (Checks 1–6), incorporating Epic 12.3 atlas/guardrail stdio safety, Epic 13.5/13.6 agent-contract guarantees, Spike 14.5 Branch (b) copy+toast proof jump, and Spike 17.3 Branch (b) Option A adaptive `#wideCanvasShell` + wired offline HTML export acceptance.
3. **Create `tests/vibecompass-smoke-checklist.md` beside the suite:** Provide a structured desktop smoke checklist containing `SM-1`–`SM-6` rows, Spike 14.5 Branch (b) (`host-feature-request-fr7-file-open.md`), Spike 17.3 Branch (b) Option A (`host-feature-request-fr3-main-stage-promotion.md`), opt-in Web Speech (`Listen`/`Stop`), and Day-30-facing flow walkthroughs (Elena, Marcus, Samira, Devon, Priya), marking every human-only desktop check explicitly `PENDING` with blank `Initials` / `Date` fields until signed off on a real ZCode Desktop.

## Boundaries & Constraints

**Always:**
- Keep `tests/vibecompass-acceptance.test.mjs` 100% zero-dependency (`node:*` built-ins, `../scripts/*.mjs`, `./helpers.mjs` only) and compliant with `tests/debrief-engine.test.mjs:2845-2867` (no top-level or line-leading `import ... from "<external>"`).
- Run every acceptance check against fresh temp workspaces (`createTempGitWorkspace` / `createTempWorkspace` + `createTempHome` with `ZCODE_HOME_DIR`) and clean up in `try/finally`, leaving zero `.zcode/` runtime files or exported artifacts in the repository working tree.
- Keep `VIBE_DEBRIEF_OPENAI_KEY` and `OPENAI_API_KEY` unset (`""`) across Checks 1–6 (using a local `node:http` stub only for the Check 6 FR-12 stubbed-transport round trip, and keeping `globalThis.fetch` uncalled for zero-AI checks).
- Anchor Check 3 (`FR-7`) to **Spike 14.5 Branch (b)** (`epic-change-inspector.md:61-65`, PO-signed 2026-12-01): assert engine-side `assertChangeInspectorAnchorsResolve` across every node, edge, bullet, hunk, and file + 1-click `<file>:<line>` copy + `status-toast` confirmation + graceful fallback toast when clipboard is unavailable (zero outbound RPCs).
- Anchor Check 2 (`FR-3` wide expansion) to **Spike 17.3 Branch (b) Option A** (`epic-wide-canvas-export.md:58-64`, PO-signed 2026-12-02): assert `Expand Canvas ↗` (`#btnExpandCanvas`) / `Dock to Sidebar` toggles the adaptive in-panel `#wideCanvasShell` (stacked at `320–460px`, auto-unlocking `740–959px` stacked and `>= 960px` `~62/38` split with `760px`-viewBox `flow-canvas` when widened) with notch, selection, and open drawer preserved across promote/demote and zero fabricated `ui/request-display-mode` / `ui/notifications/size-changed` promotion claims; AND assert both wired export triggers (`#gearExportHtmlBtn` and `#wideShellExportHtmlBtn`) produce the `max-width: 1080px` standalone offline HTML snapshot under `ZCODE_VISUALIZATION_DIR` with zero external requests (`C1`), `<` -> `\u003c` escaping in `payloadJson`, dark/light `prefers-color-scheme` parity, and error-toast selection preservation.
- Never double-register `node:test` suites by importing a `*.test.mjs` file into another `*.test.mjs` file; share reusable lint/harness functions strictly through `tests/helpers.mjs`.
- Mark every human-only verification row in `tests/vibecompass-smoke-checklist.md` as `PENDING` (never `PASS` or fabricated initials) so Story 18.1 remains honestly `hitl = true` until a human runs the ZCode Desktop smoke pass.

**Never:**
- Never modify production source files (`scripts/*.mjs`, `assets/panel.html`, `.zcode-plugin/plugin.json`, `skills/`, `commands/`, `../marketplace.json`) in Story 18.1 — unless a genuine bug surfaced by the acceptance suite blocks a Done-when check, in which case resolve or escalate cleanly before touching release metadata.
- Never bump the plugin version or execute the Story 18.2 brand sweep in Story 18.1 (`hook-runner.mjs` SessionStart banner stays `Vibe Debrief` until Story 18.2, per `tests/helpers.test.mjs:228`).
- Never mark `epic-vibecompass-release/tickets/tickets.toml` entry `id = 1` done or forge human initials in `tests/vibecompass-smoke-checklist.md`.
- Never commit `.zcode/` runtime state or generated HTML export artifacts under the repo root.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Check 1 (`Done when #1`): Day-1 zero-setup overview + 3 plain actions + C3 lint | Fresh `createTempGitWorkspace` (no `.zcode/` dir, keys unset) opened in `createCockpitE2eHarness` backed by real `mcp-server.mjs` | Opens directly to `#day1OverviewView` / `#repoOverviewCard` (repo name, `branch · short-hash`, live `#freshnessPulse`, deterministic 2-sentence summary, zero setup wizard); `#primaryActionStack` renders `"Explain what just changed"`, `"Learn the concepts used here"`, `"Explain this"` in exact order; clicking each opens `#changeInspectorView`, `#studyGuideView`, `#explainDrawer`; `lintPanelShell(PANEL_HTML)` and `lintAgentContractMarkdown` on `skills/` + `commands/` return `[]` | Any C3 banned term or missing action fails Check 1 |
| Check 2 (`Done when #2`): Quiet routine HUD + single-pull wide expansion (Spike 17.3 Branch (b) Option A) + Mute Test proxy + offline HTML | Routine 1-file `post-tool` + `stop` hook turn -> open panel; then single-pull `#btnExpandCanvas` -> `#wideCanvasShell` + `#wideShellExportHtmlBtn` / `#gearExportHtmlBtn`; then `buildFlowCanvasSvg(..., { muteLabels: true })` | Routine turn rests in `#calmAmbientStrip` (`Live on disk · Quiet`, zero `#milestoneBanner`, zero unsolicited toast); `#btnExpandCanvas` / `Dock to Sidebar` toggles `#wideCanvasShell` preserving zoom notch, selected node/file, and open drawer with zero fabricated host promotion RPCs, and both `#wideShellExportHtmlBtn` & `#gearExportHtmlBtn` write the `max-width: 1080px` offline HTML artifact under `ZCODE_VISUALIZATION_DIR` with zero external URLs/requests (`C1`); `muteLabels: true` strips `.flow-node-label`/`.flow-node-sublabel` while retaining `<= 6` `.flow-node-rect`, numbered `1..N` `.flow-edge-path`, 20px dot grid, and live/stale border encoding (`SM-2`) | Any continuity loss, fabricated promotion RPC, or network/script leak fails Check 2 |
| Check 3 (`Done when #3`): Zero-AI Live Change Inspector + 3 notches + FR-7 anchors + Spike 14.5 Branch (b) | Multi-file fixture repo with uncommitted edits AND clean-tree HEAD commit fixture; `VIBE_DEBRIEF_OPENAI_KEY=""`, `OPENAI_API_KEY=""`, `turnCount: 0`, `lastAssistantMessage: ""` | `Explain what just changed` opens `#changeInspectorView` with concrete `Plain Why`, `Concrete Flow`, `Exact Code` notches (`zoom-dial` glides via click & `ArrowLeft`/`ArrowRight` keeping selection; clean tree falls back to `HEAD` commit badge); `assertChangeInspectorAnchorsResolve` passes on 100% of bullets/nodes/edges/files/hunks; `lintChangeInspectorCopy` returns `[]` (no fluff/jargon); activating `.file-line-link` chips copies `<file>:<line>` + shows polite `"Copied <file>:<line>"` `status-toast` (and `"Copy unavailable — open <file>:<line>"` fallback when clipboard absent) with zero outbound RPCs | Any unanchored node/edge, fluff word, or outbound RPC fails Check 3 |
| Check 4 (`Done when #4`): Freshness pulse flip + git-hash lock divergence + Atlas/Guardrail stdio contract | Live git workspace -> `vibe_debrief_get_state` (`live`) -> out-of-band `workspace.write(...)` -> refresh `vibe_debrief_get_state` (`stale`); plus `vibe_debrief_atlas_scan` / `vibe_debrief_guardrail_action` ratify-then-edit round trip | Initial `#freshnessPulse` has `.is-live` (`freshness.stale === false`); after out-of-band disk edit, `vibe_debrief_get_state` flags `freshness.stale === true` with edited path in `changed` and new `currentLock !== lock`, `#freshnessPulse` flips to `.is-stale` (`dashed` stroke, `0.78` opacity, refresh icon — non-color cue) and refreshes cleanly on click; `atlas_scan` flags only the edited ratified file stale while rejecting invalid inputs without mutating `.zcode/` | Stale edit returning `live` or invalid input mutating state fails Check 4 |
| Check 5 (`Done when #5`): Auto-derived Study Guide + bounded ~20s Curator Story + zero upkeep | Multi-file repo with retry/backoff + atomic-rename patterns (keys unset), trivial single-README repo, and arbitrary file/node tap | `deriveStudyGuide` / `vibe_debrief_get_state` derives repo-anchored concept cards with 100% disk-verified anchors (`assertStudyGuideAnchorsResolve`), C3-clean copy (`lintStudyGuideCopy === []`), zero manual curation controls, exact `STUDY_GUIDE_EMPTY_STATE_COPY` on trivial README repo, and reversible atomic `Already know this` mute; `buildCuratorStory` / `curator-drawer` yields 3-beat story (`whyItExists`, `conceptTechnique` linked to real card, `connectsTo`) passing `lintCuratorStory === []` (`<= 22` words/sent, `<= 66` total words, `estimatedReadSeconds <= 22`) and `assertCuratorStoryAnchorsResolve` with opt-in `Listen` | Unanchored card, over-budget story, or auto-playing speech fails Check 5 |
| Check 6 (`Done when #6`): Side-channel isolation, click-only triggers, quiet rhythm + Epic 13 agent contract | Real `hook-runner.mjs` lifecycle (canary prompt + `lastAssistantMessage` + 1-file routine vs 3-file milestone vs `>=24h` cold-start) + real `mcp-server.mjs` `vibe_debrief_get_state({ explainRequest })` (no-key & local `node:http` stub) + `vibe_debrief_publish` + `skills/`/`commands/` lint | `assertMainThreadStateByteIdentical` passes (`14` `MAIN_THREAD_STATE_KEYS` + index/atlas untouched before/after drawer Q&A, strict file bytes identical when `persistHistory: false`), `assertSideChannelAnchorsResolve` passes, zero `ui/message` emissions, zero side-channel/`lastAssistantMessage` leak in routine `vibe_debrief_get_state({})` (`SM-5`); all 5 click entry-point classes present (`FR-13`); `lintAgentContractMarkdown` passes on `skills/`/`commands/`; routine `vibe_debrief_publish` and 1-file `stop` write zero proactive surface (`currentDebrief` untouched, `agentPublishedThisTurn` preserved); milestone (`>=3` files) and cold-start (`>=24h`) each surface at most one calm signal | Any main-thread mutation, `ui/message` frame, or routine popup fails Check 6 |
| Manual Smoke Checklist (`tests/vibecompass-smoke-checklist.md`) | File on disk beside `tests/vibecompass-acceptance.test.mjs` | Contains table rows for `SM-1`–`SM-6`, Spike 14.5 Branch (b) copy+toast, Spike 17.3 Branch (b) Option A adaptive wide canvas + offline HTML export, Web Speech `Listen`/`Stop`, and Flows 1–5 (Elena/Marcus/Samira/Devon/Priya); every human-only row explicitly marked `PENDING` with empty `Initials` and `Date` columns | Missing SM row or pre-filled `PASS` on human-only row fails |

</intent-contract>

## Code Map

Baseline verified `2026-12-02` (working tree on top of `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`, Node `v26.12.1`):
- `node --test "tests/*.test.mjs"` -> exit `0` (`744` tests across `134` suites: `742` pass, `0` fail, `2` win32-skipped, `0` todo).
- `node scripts/check-version-sync.mjs` -> exit `0` (`0.4.0` synced across 4 internal locations).
- `node ../scripts/validate.mjs` -> exit `0` (`bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated).

Files to inspect before editing (read-only verification):
- `_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/epic-wide-canvas-export.md` (`:58-64`) -- confirmed Spike 17.3 **Branch (b) Option A** decision (adaptive in-panel `#wideCanvasShell` + wired `#gearExportHtmlBtn` & `#wideShellExportHtmlBtn` standalone offline HTML export; `host-feature-request-fr3-main-stage-promotion.md`; Stories `17.3`, `17.1`, `17.2` all `done`).
- `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md` (`:61-65`) -- confirmed Spike 14.5 **Branch (b)** decision (copy+toast + `assertChangeInspectorAnchorsResolve`; `host-feature-request-fr7-file-open.md`).
- `_bmad-output/planning-artifacts/prd-vibecompass-v1.md` (`:109-115` `SM-1`–`SM-6`, `:161-171` `Done when` checks 1–6).
- `scripts/debrief-engine.mjs` -- key exports used by acceptance suite: `loadPersistedState` (`:271`), `generateStandaloneHtmlArtifact` (`:2332`), `saveStandaloneHtmlArtifact` (`:4236`), `deriveRepoOverview` (`:4992`), `evaluatePublishRhythm` (`:5510`), `evaluateStopRhythm` (`:5631`), `deriveChangeInspector` (`:6550`), `STUDY_GUIDE_EMPTY_STATE_COPY` (`:6598`), `deriveStudyGuide` (`:7406`), `toggleMutedStudyConcept` (`:7696`), `buildCuratorStory` (`:8764`), `answerSideChannelQuestion` (`:10236`), `buildFullPanelState` (`:10305`).
- `scripts/live-repo-engine.mjs` -- `detectFileChanges` (`:1074`), `assessFreshnessLocks` (`:1165`).
- `scripts/mcp-server.mjs` -- `vibe_debrief_open`, `vibe_debrief_get_state` (including `explainRequest`, `refresh`, `acknowledgeSignal`, `curatorTarget` at `:1018-1078`), `vibe_debrief_export_html` (`:1430`), `vibe_debrief_publish`, `vibe_debrief_set_persona`, `vibe_debrief_atlas_scan`, `vibe_debrief_guardrail_action`.
- `scripts/hook-runner.mjs` -- 4 lifecycle modes (`session-start`, `user-prompt`, `post-tool` at `:273`, `stop` at `:344`).
- `assets/panel.html` -- Calm HUD & Wide Canvas IDs (`#day1OverviewView`, `#repoOverviewCard`, `#primaryActionStack`, `#actionExplainChanges`, `#actionLearnConcepts`, `#actionExplainThis`, `#resumeRecapSlot`, `#calmAmbientStrip`, `#milestoneBanner`, `#freshnessPulse`, `#changeInspectorView`, `#zoomDial`, `#flowCanvasStage`, `#codeProofPane`, `#studyGuideView`, `#studyGuideGrid`, `#curatorDrawer`, `#explainDrawer`, `#btnExpandCanvas` `:3157`, `#gearExportHtmlBtn` `:3197`, `#wideCanvasShell` `:3216`, `#wideShellExportHtmlBtn` `:3221`, `buildFlowCanvasSvg` `:5001`).

Files to modify / create:
- `tests/helpers.mjs`:
  - Export shared pure lint & anchor helpers (moved from test files so importing them never double-runs `node:test` suites):
    - `lintPanelShell`, `extractUserFacingCopy` (from `tests/panel-shell-lint.test.mjs:60-142`)
    - `lintAgentContractMarkdown`, `stripDocumentedHistorySections` (from `tests/agent-contract-lint.test.mjs:46-85`)
    - `lintStudyGuideCopy`, `assertStudyGuideAnchorsResolve` (from `tests/study-guide.test.mjs:145-215`)
  - Export `callRealMcpTool` and `createCockpitE2eHarness` (from `tests/cockpit-e2e.test.mjs:37-518`, plus any Epic 17 wide-canvas/export DOM/postMessage hooks landed in `17.1`/`17.2`) so both `tests/cockpit-e2e.test.mjs` and `tests/vibecompass-acceptance.test.mjs` share one canonical real-server panel harness.
- `tests/panel-shell-lint.test.mjs`, `tests/agent-contract-lint.test.mjs`, `tests/study-guide.test.mjs`, `tests/cockpit-e2e.test.mjs`:
  - Import the shared helpers from `./helpers.mjs` and re-export where needed so all existing tests stay 100% intact with zero behavior or count drift.
- `tests/vibecompass-acceptance.test.mjs` (new file):
  - `describe("VibeCompass v1 PRD Done-when acceptance suite (checks 1-6)", ...)` with 6 explicitly named `it(...)` / `describe(...)` tests mapping 1:1 onto PRD `Done when` checks 1–6 (`#1`–`#6`), running against temp git fixtures with model keys unset.
- `tests/vibecompass-smoke-checklist.md` (new file, stored beside `tests/vibecompass-acceptance.test.mjs`):
  - Human-executable ZCode Desktop verification checklist with explicit `SM-1`–`SM-6` rows, Spike 14.5 Branch (b) proof-jump check, Spike 17.3 Branch (b) Option A adaptive wide-canvas + offline HTML export check, `Listen`/`Stop` Web Speech check, and Flows 1–5 walkthroughs (Elena, Marcus, Samira, Devon, Priya), with every human-only row status set to `PENDING` and blank `Initials` / `Date` columns.

Read-only files (do NOT modify in Story 18.1):
- `scripts/debrief-engine.mjs`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `scripts/check-version-sync.mjs`.
- `assets/panel.html`, `.zcode-plugin/plugin.json`, `../marketplace.json`, `skills/*/SKILL.md`, `commands/*.md`.
- `tests/debrief-engine.test.mjs`, `tests/vibecompass-transports.test.mjs`, `tests/transports-and-sync.test.mjs`, `tests/wide-canvas.test.mjs`, `tests/export-parity.test.mjs`, `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs`.

## Tasks & Acceptance

**Execution:**
- [x] `tests/helpers.mjs` (and import updates in `tests/panel-shell-lint.test.mjs`, `tests/agent-contract-lint.test.mjs`, `tests/study-guide.test.mjs`, `tests/cockpit-e2e.test.mjs`) -- Move/export `lintPanelShell`, `extractUserFacingCopy`, `lintAgentContractMarkdown`, `stripDocumentedHistorySections`, `lintStudyGuideCopy`, `assertStudyGuideAnchorsResolve`, `callRealMcpTool`, and `createCockpitE2eHarness` into `tests/helpers.mjs` and re-export/import cleanly from existing suites -- prevents double-executing `node:test` blocks when `tests/vibecompass-acceptance.test.mjs` imports them.
- [x] `tests/vibecompass-acceptance.test.mjs` -- Implement the 6-check PRD `Done when` acceptance suite (`Check 1`..`Check 6`) against fresh `createTempGitWorkspace` + `createTempHome` fixtures with `VIBE_DEBRIEF_OPENAI_KEY=""` and `OPENAI_API_KEY=""`, covering all 6 rows of the I/O & Edge-Case Matrix (including Spike 14.5 Branch (b), Spike 17.3 Branch (b) Option A adaptive `#wideCanvasShell` + wired `#gearExportHtmlBtn`/`#wideShellExportHtmlBtn` export, Epic 12.3 atlas/guardrail stdio sanity, and Epic 13.5/13.6 agent-contract & Stop-hook rhythm guarantees) and adhering to the zero-dependency import guard -- proves PRD `Done when` 1–6 deterministically.
- [x] `tests/vibecompass-smoke-checklist.md` -- Create the manual desktop smoke checklist beside `tests/vibecompass-acceptance.test.mjs` containing an explicit `SM-1`–`SM-6` table, Spike 14.5 Branch (b) copy+toast row, Spike 17.3 Branch (b) Option A adaptive wide-canvas + offline HTML export row, `Listen`/`Stop` Web Speech audio row, and Elena/Marcus/Samira/Devon/Priya desktop flow walkthroughs, with every human-only row marked `PENDING` and empty `Initials` / `Date` cells -- satisfies Epic 18 `R1` and HITL verification gate before Story 18.2.
- [x] `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` -- Execute the full automated suite, version-sync check, and repo-root validator, and confirm `git status` shows zero `.zcode/` runtime files or HTML export artifacts staged -- verifies Story 18.1 green gate.

**Acceptance Criteria:**
- Given a fresh `createTempGitWorkspace` with zero `.zcode/` config and model keys unset, when Check 1 runs against `assets/panel.html` and real `scripts/mcp-server.mjs`, then the panel opens straight to `#day1OverviewView` (`#repoOverviewCard` visible, zero setup wizard), `#primaryActionStack` exposes `"Explain what just changed"`, `"Learn the concepts used here"`, and `"Explain this"` in exact order (each opening its named view), and `lintPanelShell` + `lintAgentContractMarkdown` pass with zero C3 banned terms across panel, `skills/`, and `commands/`.
- Given a routine 1-file `post-tool` + `stop` hook turn, an interactive flow map, and the Epic 17 wide-canvas/export surface, when Check 2 runs, then the routine HUD rests on `#calmAmbientStrip` (`Live on disk · Quiet`, zero `#milestoneBanner`), `buildFlowCanvasSvg(..., { muteLabels: true })` preserves geometry/numbering/live-stale frame without node labels (`SM-2`), `#btnExpandCanvas` / `Dock to Sidebar` toggles `#wideCanvasShell` preserving notch/selection/open drawer with zero fabricated promotion RPCs per Spike 17.3 Branch (b) Option A (`epic-wide-canvas-export.md:58-64`), and both `#gearExportHtmlBtn` and `#wideShellExportHtmlBtn` produce the zero-external-request `max-width: 1080px` offline HTML export under `ZCODE_VISUALIZATION_DIR`.
- Given a multi-file repo with `VIBE_DEBRIEF_OPENAI_KEY` and `OPENAI_API_KEY` unset and zero AI chat history (plus a clean-tree HEAD fallback repo), when Check 3 runs, then `Explain what just changed` produces concrete `Plain Why`, `Concrete Flow`, and `Exact Code` notches passing `lintChangeInspectorCopy`, `assertChangeInspectorAnchorsResolve` passes for 100% of bullets, nodes, edges, files, and hunks, and activating `.file-line-link` chips executes Spike 14.5 Branch (b) (`Copied <file>:<line>` toast with graceful fallback toast and zero outbound RPCs).
- Given a live workspace rendered via `vibe_debrief_get_state` followed by an out-of-band disk edit (plus an atlas ratify-then-edit round trip), when Check 4 runs with model keys unset, then `freshness.stale` flips to `true` (`currentLock !== lock`, edited file in `changed`), `#freshnessPulse` transitions from `.is-live` to `.is-stale` (`dashed` stroke, `0.78` opacity, refresh icon) and refreshes on click, and `vibe_debrief_atlas_scan` / `vibe_debrief_guardrail_action` honor input validation without mutating state on error.
- Given a multi-pattern fixture repo and a trivial single-README repo with model keys unset, when Check 5 runs, then `deriveStudyGuide` produces C3-clean concept cards whose every anchor resolves on disk with zero manual curation UI (and exact `STUDY_GUIDE_EMPTY_STATE_COPY` on the trivial repo, plus reversible atomic mute), and `buildCuratorStory` produces a 3-beat story (`whyItExists`, `conceptTechnique` linked to a real card, `connectsTo`) passing `lintCuratorStory` (`<= 22` words/sentence, `<= 66` total words, `estimatedReadSeconds <= 22`) and `assertCuratorStoryAnchorsResolve` with strictly opt-in `Listen`.
- Given real `hook-runner.mjs` turns (routine 1-file, milestone `>= 3` files, cold-start `>= 24h`, and canary `lastUserPrompt`/`lastAssistantMessage`) and real `mcp-server.mjs` `vibe_debrief_get_state({ explainRequest })` + `vibe_debrief_publish` calls, when Check 6 runs, then `assertMainThreadStateByteIdentical` proves main-thread state stays unchanged across drawer Q&A, zero `ui/message` frames emit, all 5 click entry-point classes exist (`FR-13`), routine `vibe_debrief_publish` and 1-file `stop` hooks produce zero proactive surface and preserve `agentPublishedThisTurn`, and milestone/cold-start each surface at most one calm signal.
- Given `tests/vibecompass-smoke-checklist.md`, when inspected, then it sits beside `tests/vibecompass-acceptance.test.mjs`, includes an explicit row for each `SM-1`–`SM-6` plus Spike 14.5 Branch (b), Spike 17.3 Branch (b) Option A, speech audio, and Flows 1–5 (Elena/Marcus/Samira/Devon/Priya), and marks every human-only row `PENDING` with empty `Initials`/`Date` columns.
- Given the completed suite and checklist, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` runs, then all commands exit `0` with `0` failures, `0` todo tests, and zero `.zcode/` runtime artifacts staged in git.

## Implementation Notes

- **2026-12-02 (Automated Delivery Complete — Awaiting HITL Desktop Smoke Sign-Off):**
  - Exported shared pure lint/anchor helpers (`extractUserFacingCopy`, `lintPanelShell`, `stripDocumentedHistorySections`, `lintAgentContractMarkdown`, `lintStudyGuideCopy`, `assertStudyGuideAnchorsResolve`) and E2E panel harness (`mcpEnv`, `callRealMcpTool`, `createCockpitE2eHarness`, `runStandaloneExportOffline`) from `tests/helpers.mjs`, updating `tests/panel-shell-lint.test.mjs`, `tests/agent-contract-lint.test.mjs`, `tests/study-guide.test.mjs`, and `tests/cockpit-e2e.test.mjs` to import from `./helpers.mjs` with zero double-registered `node:test` suites.
  - Added `tests/vibecompass-acceptance.test.mjs` with 6 named tests mapping 1:1 onto PRD `Done when` checks 1–6 (`Check 1`–`Check 6`), running against fresh `createTempGitWorkspace` + `createTempHome` fixtures with model keys unset (`VIBE_DEBRIEF_OPENAI_KEY=""`, `OPENAI_API_KEY=""`).
  - Created `tests/vibecompass-smoke-checklist.md` beside `tests/vibecompass-acceptance.test.mjs` covering `SM-1`–`SM-6`, Spike 14.5 Branch (b), Spike 17.3 Branch (b) Option A, Web Speech `Listen`/`Stop`, and Flows 1–5 (Elena, Marcus, Samira, Devon, Priya), with every human-only desktop row explicitly marked `PENDING` and blank `Initials`/`Date` columns.
  - Verified full gate on Node `v26.12.1`: `node --test "tests/*.test.mjs"` -> exit `0` (`750` tests / `135` suites: `748` pass, `0` fail, `2` win32-skipped, `0` todo); `node scripts/check-version-sync.mjs` -> exit `0` (`0.4.0`); `node ../scripts/validate.mjs` -> exit `0`; `git status --short -- .zcode` -> empty. Left `epic-vibecompass-release/tickets/tickets.toml` entry `id = 1` non-`done` (`status = "review"`, `hitl = true`) until human desktop smoke sign-off.

## Plan Change Log

- **2026-12-02 (post-Epic-17 plan refresh):** Epic 17 (`17.3` Spike, `17.1` Wide On-Demand Canvas, `17.2` Standalone offline HTML export) completed. Bound Check 2 and the manual smoke checklist directly to Spike 17.3's resolved **Branch (b) Option A** decision (`epic-wide-canvas-export.md:58-64`), refreshed Code Map line numbers (`scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`, `assets/panel.html`, `tests/debrief-engine.test.mjs`), removed the pre-Epic-17 ordering blocker, and recorded the fresh baseline (`744` tests / `134` suites green on Node `v26.12.1`).

## Review Triage Log

## Design Notes

Mapping of the 6 named tests in `tests/vibecompass-acceptance.test.mjs` to PRD `Done when` checks (`prd-vibecompass-v1.md:165-170`):

1. **`Check 1 (FR-1, FR-2, SM-1, C3) — fresh install opens to zero-setup overview with 3 exact plain actions and zero jargon`** -> exercises `createCockpitE2eHarness` + real `mcp-server.mjs`, verifies `#day1OverviewView` / `#primaryActionStack` labels & navigation, and runs `lintPanelShell(PANEL_HTML)` + `lintAgentContractMarkdown` on `skills/` & `commands/`.
2. **`Check 2 (FR-3, FR-4, SM-2, SM-6) — routine HUD stays quiet, single-pull wide expansion (Spike 17.3 Branch (b) Option A) preserves continuity, offline HTML export works end-to-end, and 30-Second Mute Test proxy holds`** -> verifies routine 1-file hook + `#calmAmbientStrip`, `buildFlowCanvasSvg(..., { muteLabels: true })` geometry/frame parity, `#btnExpandCanvas` / `Dock to Sidebar` `#wideCanvasShell` continuity with zero fabricated promotion RPCs, and both `#gearExportHtmlBtn` & `#wideShellExportHtmlBtn` producing the zero-external-ref offline HTML export.
3. **`Check 3 (FR-6, FR-7, FR-8, RULE-1, RULE-2) — Change Inspector works with AI thread disabled, 100% anchors resolve, 3 notches are fluff-free, and Spike 14.5 Branch (b) copy+toast holds`** -> runs `deriveChangeInspector` + `#changeInspectorView` with keys unset (`assertChangeInspectorAnchorsResolve`, `lintChangeInspectorCopy`, clean-tree HEAD fallback, `zoom-dial` keyboard glide, and `.file-line-link` copy+toast + clipboard-unavailable fallback with zero RPCs).
4. **`Check 4 (FR-5, FR-9, SM-3) — out-of-band edit flips freshness pulse stale and git-hash lock flags divergence alongside validated atlas/guardrail tools`** -> runs real `mcp-server.mjs` `vibe_debrief_get_state` + panel `#freshnessPulse` before/after out-of-band disk edit, plus `vibe_debrief_atlas_scan` / `vibe_debrief_guardrail_action` ratify-then-edit + validation error cases.
5. **`Check 5 (FR-10, FR-11, SM-4, RULE-3, C5) — auto-derived Study Guide links to live code with zero upkeep and Curator Story stays bounded ~20s`** -> runs `deriveStudyGuide` + `#studyGuideGrid` (multi-pattern repo, trivial README empty state, `Already know this` atomic mute) + `buildCuratorStory` (`lintCuratorStory`, `assertCuratorStoryAnchorsResolve`, opt-in `Listen`).
6. **`Check 6 (FR-12, FR-13, FR-14, SM-5, SM-6) — side-channel isolates main thread, all entry points are click-only, quiet rhythm & Epic 13 agent-contract hold`** -> runs `hook-runner.mjs` lifecycle + real `mcp-server.mjs` `explainRequest` (no-key & local HTTP stub) with `assertMainThreadStateByteIdentical` & `assertSideChannelAnchorsResolve`, checks all 5 click entry points, and verifies routine `vibe_debrief_publish` / routine `stop` silence vs milestone & cold-start single-surface surfacing.

## Verification

**Commands:**
- `node --test tests/vibecompass-acceptance.test.mjs` -- expected: exit `0`; 6 named tests (`Check 1`..`Check 6`) pass with `0` fail, `0` skipped, `0` todo.
- `node --test "tests/*.test.mjs"` -- expected: exit `0`; full suite green with `0` fail, `0` todo, zero double-run suites, and zero-dependency import guard passing.
- `node scripts/check-version-sync.mjs` -- expected: exit `0`; all 4 internal version locations still synced (`0.4.0` until Story 18.2).
- `node ../scripts/validate.mjs` -- expected: exit `0`; all plugins validated including inline `assets/panel.html` script.
- `git status --short -- .zcode` -- expected: empty output (no `.zcode/` runtime state or HTML export artifacts tracked/staged).

**Manual checks (if no CLI):**
- Inspect `tests/vibecompass-smoke-checklist.md` and verify every `SM-1`–`SM-6` row exists, Spike 14.5 Branch (b) and Spike 17.3 Branch (b) Option A match the epic decision logs, and every human-only desktop row is explicitly marked `PENDING` with blank `Initials` and `Date` columns until executed in the HITL desktop smoke run.
