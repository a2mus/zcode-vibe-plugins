---
title: 'curator-drawer: tap-anywhere Museum Audio Guide'
type: feature
ticket: 4
story: '15.4'
created: '2026-12-02'
status: done
baseline_revision: '111f2e297ea73e3a7d57cfbf9b629802507a5c7f'
route: full
route_source: pinned
risk: low
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R4, FR-11, FR-13, RULE-1, RULE-3, C1, C3, C4]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/epic-study-guide.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/tickets/story-bounded-20s-curator-stories-with-offline-fallback-plan.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/tickets/story-study-guide-grid-concept-card-ui-with-already-know-mute-plan.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/epic-wide-canvas-export.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'assets/panel.html'
  - 'tests/theme-parity.test.mjs'
  - 'tests/panel-a11y.test.mjs'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Stories 15.1, 15.2, and 15.3 changes in assets/panel.html, scripts/debrief-engine.mjs, scripts/live-repo-engine.mjs, scripts/mcp-server.mjs, tests/, and epic-study-guide/tickets/, plus sibling ../bmad-companion/ edits). Line citations reflect the working tree observed on 2026-12-02; do not revert or disturb uncommitted work.'
deferred:
  - 'explain-drawer receiving end, FR-12 isolation transport, starter chips, 15,000ms timeout/retry, and bounded Q&A history belong to Epic 16.'
  - 'Wide On-Demand Canvas >= 740px / >= 960px 2-pane promotion docking #curatorDrawer beside #flowCanvasStage and standalone HTML export embedding belong to Epic 17.'
  - 'Final SM-4 acceptance suite across all epics belongs to Epic 18.'
---

<intent-contract>

## Intent

**Problem:** Story 15.2 already delivers bounded ~20-second 3-beat curator stories over `vibe_debrief_get_state({ curatorTarget })` (`scripts/debrief-engine.mjs:7843`, `scripts/mcp-server.mjs:1003`) and Story 15.3 delivers `#studyGuideView` with `openStudyGuide(triggerId, { focusConceptId })` (`assets/panel.html:5057`), but `assets/panel.html` still runs Story 14.3's placeholder `openCuratorDrawerHook` toast (`assets/panel.html:4713-4726`), lacks `#curatorDrawer` markup/styles, lacks direct tap-anywhere triggers across all 5 artifact classes (`file-chip`, `symbol-chip`, `flow-node`, `flow-edge`, `recent-change-row`), has no opt-in `window.speechSynthesis` `Listen`/`Stop` narration, and does not yet carry the drawer scope into Epic 16's `explain-drawer` handoff contract (`FR-11`, `FR-13`, `R4`).

**Approach:** Wire the complete `#curatorDrawer` Museum Audio Guide in `assets/panel.html` strictly using `DESIGN.md` tokens (`{colors.accent-border}` treatment, `var(--bg-card)`, `var(--border-subtle)` beat dividers, `{typography.card-body}`, zero hardcoded hex/rgb/rgba literals): mount `<aside class="curator-drawer" id="curatorDrawer">` inside `#calmFocalStage` (stacking calmly below the active view at `320–460px` and ready to dock as Epic 17's right pane at `>= 960px`); register and wire explicit zero-memorization triggers (`CURATOR_ARTIFACT_TRIGGERS`) across all 5 artifact classes without disturbing Story 14.4/15.3's zero-RPC `.file-line-link` copy contract; fetch authoritative 3-beat stories via read-only `vibe_debrief_get_state({ curatorTarget })` with instant local fallback preview and stale-request sequence guards; bind strictly opt-in `Listen`/`Stop` narration via `window.speechSynthesis` inside a single user-gesture handler that mirrors the visible 3 beats verbatim; wire Concept-beat jumps into `openStudyGuide(triggerId, { focusConceptId })`, neighbor pivots preserving outer trigger focus, `Ask about this →` carrying Epic 16's scoped `explainHandoff` contract (zero `ui/message`), and `Escape` close restoring focus to the exact trigger element — locked across `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/panel-shell-lint.test.mjs`, and `tests/cockpit-e2e.test.mjs`.

## Boundaries & Constraints

**Always:**
- Style `#curatorDrawer` and all Story 15.4 trigger chips strictly with `DESIGN.md` CSS custom properties (`DESIGN.md:240-248, 407`): `background: var(--bg-card)`, `border: 1px solid var(--accent-border)`, beat section dividers `border-top: 1px solid var(--border-subtle)`, `color: var(--text-primary)`, secondary `var(--text-secondary)`, `border-radius: var(--rounded-md)`, `padding: var(--card-padding)`, `{typography.card-body}` (`font-family: var(--font-sans); font-size: 12.5px; font-weight: 400; line-height: 1.5`), Concept-beat jump pill wash `var(--guide-soft)` + `var(--guide-border)` + `var(--text-primary)` (honoring `DESIGN.md:341` Light-Mode Semantic Wash), `min-width: 0; overflow-wrap: anywhere` for `320px` sidebars, and `2px solid var(--accent)` `:focus-visible` outlines (`>= 3:1` in both themes).
- Keep Story 15.4 CSS, pure JS builders, and rendered HTML 100% free of hardcoded hex (`#...`) and `rgb()`/`rgba()` literals (`tests/theme-parity.test.mjs:1375-1377, 1601-1606` scan to the end of `<style>`), and add all new interactive classes to `@media (prefers-reduced-motion: reduce)` (`assets/panel.html:1906-1929`).
- Provide zero-memorization click + keyboard (`Enter`/`Space`) curator triggers across EVERY artifact class in `CURATOR_ARTIFACT_TRIGGERS` (`FR-13`):
  1. `flow-node` — `.flow-node[data-curator-trigger="flow-node"]` inside `#flowCanvasStage` (plus `#btnFlowOpenCurator` re-open hook in `#flowSelectionTray`).
  2. `flow-edge` — `.flow-edge[data-curator-trigger="flow-edge"]` inside `#flowCanvasStage`.
  3. `file-chip` — `.curator-file-chip[data-curator-trigger="file-chip"]` on on-disk file rows in `#codeProofPane`, `#studyGuideGrid` concept cards, and Beat 3 `Connects to` neighbor chips inside `#curatorDrawer`.
  4. `symbol-chip` — `.symbol-chip[data-curator-trigger="symbol-chip"]` in `#codeProofPane` hunks (when symbol/context exists), `#flowSelectionTray` (`#flowSelectionSymbol` when `node.symbol` exists), and `#studyGuideGrid` concept cards (when `anchor.symbol` exists).
  5. `recent-change-row` — `.recent-change-row[data-curator-trigger="recent-change-row"]` on `#resumeRecapSlot` commit rows and `#plainWhyBullets` change rows (`#inspectorBulletGuide0..4`).
- Preserve Story 14.4 and Story 15.3's Branch (b) `.file-line-link` contract verbatim: activating any `.file-line-link` chip (including those inside `#curatorDrawer` beats) still copies `<file>:<line>` to clipboard, shows `"Copied <ref>"` toast, preserves focus on the chip, and emits **zero** MCP RPCs and **zero** `.zcode/` writes.
- Keep `window.speechSynthesis` strictly opt-in per explicit user gesture (`Accessibility Floor` audio optionality):
  - `window.speechSynthesis.speak(...)` may appear in **exactly one** function (`handleCuratorListenUserGesture`), invoked **only** from `#btnCuratorListen`'s `click` and `Enter`/`Space` `keydown` handlers.
  - Opening, loading, re-rendering, or pivoting `#curatorDrawer` MUST NEVER auto-play audio (`speechSynthesis.speak` call count === `0`).
  - Spoken text (`buildCuratorSpokenText(story)`) MUST mirror the visible 3-beat text (`whyItExists`, `conceptTechnique`, `connectsTo`).
  - Clicking `Stop`, closing `#curatorDrawer`, switching targets, or leaving the panel cancels active playback cleanly ONLY if speech is active; missing `window.speechSynthesis` degrades gracefully with a calm warn toast without throwing.
- Enforce Epic 16's `explain-drawer` handoff contract on **`Ask about this →`** (`#btnCuratorAskAbout`):
  - `buildExplainHandoffPayload(story, fallbackTarget)` emits `{ schemaVersion: 1, source: "curator-drawer", scopeKind, filePath, symbol, anchorRef, cardId, commitHash, title }` carrying ONLY the active artifact scope (aligned with `scripts/debrief-engine.mjs:7660-7667` and `epic-explain-side-channel.md:29`).
  - Stores the serialized handoff on `uiState.explainHandoff`, `#curatorDrawer[data-explain-handoff]`, `#calmFocalStage[data-explain-handoff]`, and `#focalStubView[data-explain-handoff]`, calls `handoffToExplainDrawer(handoff, opts)`, emits **zero** `ui/message` frames and **zero** MCP RPCs, and never leaks `lastAssistantMessage` or chat transcript prose.
- Wire Beat 2 (`Concept / Technique`) jump button (`#btnCuratorConceptJump`, rendered only when `beats.conceptTechnique.cardId` is non-null) to close `#curatorDrawer` (stopping speech if active) and call Story 15.3's `openStudyGuide("actionLearnConcepts", { focusConceptId: cardId })`, landing focus directly on `#conceptCard-<safeDomId>` (or `#conceptMutedPill-<safeDomId>` if muted).
- Enforce `Escape` layering priority (`settingsPopoverOpen` -> `curatorDrawer.open` -> `activeFocalView !== "overview"`), closing `#curatorDrawer` without closing the underlying focal view and restoring focus to the exact trigger element (`document.getElementById(triggerId)` with `triggerEl` fallback). Preserve the outer external `triggerId` when pivoting internally via Beat 3 neighbor chips so `Escape` always returns focus to a live external control.
- Guard async `vibe_debrief_get_state({ curatorTarget })` fetches with a monotonic `requestSeq` counter so rapid target switches or early `Escape` closes ignore stale responses; never write to `.zcode/` (read-only tool call); escape every dynamic string with `escapeHtml()`; bind dynamic handlers using simple class selectors (`.className`) compatible with the lightweight DOM harness in `tests/panel-a11y.test.mjs` and `tests/cockpit-e2e.test.mjs`.
- Keep `assets/panel.html` 100% C1 CSP-safe and C3 jargon-free (`tests/panel-shell-lint.test.mjs`) and preserve `TOOLS.length === 10` in `scripts/mcp-server.mjs`.

**Never:**
- Never auto-play `window.speechSynthesis.speak()` on drawer open, state push, focus, or target switch.
- Never emit `ui/message` from `#curatorDrawer` or `Ask about this →` (`epic-explain-side-channel.md` FR-12 isolation boundary).
- Never render a slash command, memorized shortcut syntax, quiz, skill score, or manual curation control (`FR-13`, `C5`).
- Never use `eval`, `new Function`, inline `on*=` attributes, external `<script>`/`<link>`/`@import`, `fetch()`, `window.zcode`, or hardcoded hex/rgb/rgba colors in `assets/panel.html`.
- Never modify `scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/hook-runner.mjs`, `skills/`, `commands/`, or `.zcode-plugin/plugin.json` in Story 15.4 (the engine and MCP `curatorTarget` contract already shipped in Story 15.2).
- Never add `package.json` or external npm dependencies.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Flow-canvas node click -> Escape | Open `Explain what just changed` -> `Concrete Flow` -> click or `Enter`/`Space` on `#flowNode_<id>` | Selects node & highlights path, shows `#flowSelectionTray`, opens `#curatorDrawer` (`data-drawer-open="true"`), moves focus to `#btnCuratorClose`, requests `vibe_debrief_get_state({ curatorTarget: { kind: "node", ... } })`, renders 3 crisp beats (`Why it exists`, `Concept / Technique`, `Connects to`) with disk anchors, zero `.zcode/` writes, `speechSynthesis.speak` called `0` times; pressing `Escape` hides `#curatorDrawer`, leaves `#changeInspectorView` open, and restores focus to `#flowNode_<id>` | If RPC rejects or returns no `curatorStory`, renders local 3-beat fallback with calm inline status note; never throws |
| Flow-canvas edge tap -> Escape | Click or `Enter`/`Space` on `#flowEdge_<id>` | Selects edge & highlights connected nodes, opens `#curatorDrawer` with `{ kind: "edge", id, filePath, anchorRef }`, renders 3 beats; `Escape` closes drawer and restores focus to `#flowEdge_<id>` | Stale target / missing file degrades to honest fallback beats |
| File chip tap (Code Proof, Study Guide, Curator neighbor) | Click or `Enter`/`Space` on `.curator-file-chip` (`#codeProofFileChip_<idx>`, `#conceptFileChip_<safe>_<idx>`, `#curatorNeighbor_<idx>`) | Opens/updates `#curatorDrawer` with `{ kind: "file", filePath, anchorRef }` without triggering parent card toggle or `.file-line-link` copy; external file chips restore focus to themselves on `Escape`; internal `#curatorNeighbor_<idx>` pivot keeps the outer external `triggerId` so `Escape` never lands on a detached element | Deleted files in `#codeProofPane` omit `.curator-file-chip` cleanly |
| Symbol chip tap (Code Proof, Flow tray, Study Guide) | Click or `Enter`/`Space` on `.symbol-chip` (`#codeProofSymbol_<idx>`, `#flowSelectionSymbol`, `#conceptSymbol_<safe>_<idx>`) | Opens `#curatorDrawer` with `{ kind: "symbol", symbol, filePath, anchorRef }`, displays symbol-scoped 3-beat story, restores focus to the symbol chip on `Escape` | Empty/missing symbol omits chip cleanly (no blank button) |
| Recent-change row tap (Resume Recap & Plain Why) | Click or `Enter`/`Space` on `.recent-change-row` (`#resumeRecapRow_<idx>` in `#resumeRecapSlot` or `#inspectorBulletGuide0..4` in `#plainWhyBullets`) | Opens `#curatorDrawer` with `{ kind: "recent-change", commitHash, subject, filePath, anchorRef }`, renders 3 beats grounded in that commit/change, restores focus to the tapped row/trigger on `Escape` | Missing commit hash falls back to `filePath` cleanly |
| Opt-in `Listen` / `Stop` narration | Drawer open with 3-beat story; click or `Enter`/`Space` on `#btnCuratorListen` | Before click: `speechSynthesis.speak` count === `0`. First click: calls `speechSynthesis.speak(utterance)` once with `utterance.text === buildCuratorSpokenText(story)` (exact visible 3 beats), button flips to `"Stop"` (`aria-pressed="true"`). Second click or `Escape` close or `utterance.onend`: calls `speechSynthesis.cancel()` (when active) and resets button to `"Listen"` (`aria-pressed="false"`) | When `window.speechSynthesis` is unavailable, shows warn toast `"Audio playback is unavailable in this environment."` and never throws |
| Concept beat link jump | Drawer open where `beats.conceptTechnique.cardId` matches a Study Guide card; click or `Enter`/`Space` on `#btnCuratorConceptJump` | Stops speech if active, closes `#curatorDrawer`, opens `#studyGuideView` via `openStudyGuide("actionLearnConcepts", { focusConceptId: cardId })`, marks card `.is-active`, focuses `#conceptCard-<safeDomId>` (or `#conceptMutedPill-<safeDomId>` if muted) | When `cardId === null`, `#btnCuratorConceptJump` is omitted (zero dead buttons) |
| `Ask about this →` Epic 16 handoff | Drawer open for any artifact; click or `Enter`/`Space` on `#btnCuratorAskAbout` | Builds `{ schemaVersion: 1, source: "curator-drawer", scopeKind, filePath, symbol, anchorRef, cardId, commitHash, title }`, writes `data-explain-handoff` onto `#curatorDrawer`, `#calmFocalStage`, `#actionExplainThis`, and `#focalStubView`, stops speech if active, opens the `"explain-this"` handoff stub showing the carried scope, emits **zero** `ui/message` frames and **zero** MCP RPCs | Missing optional fields (`symbol`, `cardId`, `commitHash`, `anchorRef`) normalize cleanly to `null` |
| Rapid target switching & early Escape (race guard) | Click `#flowNode_n1`, immediately click `#flowNode_n2` (or press `Escape`) before request 1 resolves | Monotonic `requestSeq` drops late response for request 1 so UI never reverts to stale story or reopens a closed drawer | Never throws on out-of-order rejection |
| Embedded `.file-line-link` chips inside `#curatorDrawer` | Click or `Enter`/`Space` on `#curatorDrawerAnchor` or beat anchor `.file-line-link` chips | Copies `<file>:<line>` via `handleFileLineLinkElActivate`, shows `"Copied <ref>"` toast, emits zero MCP RPCs and zero `.zcode/` writes, does not close drawer | Clipboard unavailable falls back to warn toast |
| Hostile XSS strings in story / trigger payloads | Story `title`, beat text, `cardTitle`, neighbor labels, symbol names, or commit subjects containing `<img onerror=1> " & '>` | All values escaped via `escapeHtml()` before DOM interpolation; zero unescaped tags or `on*=` attributes | Sanitized DOM IDs safe for `getElementById` |
| Dual-theme & reduced motion | Night-Watch Dark & Field Desk Light (`body.theme-light` / `html[data-theme="light"]`) + `prefers-reduced-motion: reduce` | Zero hardcoded color literals; `>= 4.5:1` text/pill contrast and `>= 3:1` `:focus-visible` contrast in both themes; transitions disabled under reduced motion; open `#curatorDrawer` stays open and readable across live host theme switches | Theme change does not reset drawer open state or `explainHandoff` |

</intent-contract>

## Code Map

Baseline verified 2026-12-02 on the working tree (HEAD `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`):
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; `686` tests across `115` suites (`684` pass, `0` fail, `2` skipped win32-only, `0` todo); all 4 version locations synced to `0.4.0`.

Files to modify:
- `assets/panel.html`:
  - After Story 15.3 CSS (`:1905`, before `@media (prefers-reduced-motion: reduce)` at `:1906`) -- add `/* STORY 15.4 — curator-drawer (DESIGN.md) */` CSS using strictly `var(--...)` custom properties (zero hex/rgb/rgba literals): `.curator-drawer` (`background: var(--bg-card)`, `border: 1px solid var(--accent-border)`, `border-radius: var(--rounded-md)`, `padding: var(--card-padding)`, `color: var(--text-primary)`, `font-family: var(--font-sans)`, `font-size: 12.5px`, `font-weight: 400`, `line-height: 1.5`, `min-width: 0`, `overflow-wrap: anywhere`), `.curator-drawer-header`, `.curator-drawer-eyebrow`, `.curator-drawer-title`, `.curator-drawer-controls`, `.curator-listen-btn` (with `.is-speaking` accent treatment), `.curator-drawer-close`, `.curator-drawer-status`, `.curator-drawer-beats`, `.curator-beat` (`border-top: 1px solid var(--border-subtle)`), `.curator-beat-eyebrow`, `.curator-beat-text`, `.curator-beat-anchors`, `.curator-concept-jump` (`background: var(--guide-soft); border: 1px solid var(--guide-border); color: var(--text-primary)`), `.curator-neighbors`, `.curator-neighbor-link`, `.curator-drawer-footer`, `.curator-ask-btn`, `.curator-file-chip`, `.symbol-chip`, `.recent-change-row`, `.curator-row-guide-btn`, and `:focus-visible` (`outline: 2px solid var(--accent); outline-offset: 2px`) on every interactive control.
  - `:1906-1929` `@media (prefers-reduced-motion: reduce)` -- add `.curator-drawer`, `.curator-listen-btn`, `.curator-drawer-close`, `.curator-concept-jump`, `.curator-neighbor-link`, `.curator-ask-btn`, `.curator-file-chip`, `.symbol-chip`, `.recent-change-row`, `.curator-row-guide-btn`.
  - `:2164-2199` `#plainWhyBullets` (`#inspectorBulletItem0..4`) -- add compact hidden-by-default `<button type="button" class="curator-row-guide-btn" id="inspectorBulletGuide0..4" data-curator-trigger="recent-change-row" data-bullet-index="0..4" data-file-path="" data-anchor-ref="" data-commit-hash="" style="display: none;" hidden>Guide</button>` beside `#inspectorBulletProof0..4`.
  - `:2208-2219` `#flowSelectionTray` -- add `<button type="button" class="symbol-chip flow-selection-symbol" id="flowSelectionSymbol" data-curator-trigger="symbol-chip" data-symbol="" data-file-path="" data-anchor-ref="" style="display: none;" hidden></button>` inside `.flow-selection-head`.
  - After `#studyGuideView` (`:2252`, directly inside `#calmFocalStage`) -- add `<aside class="curator-drawer" id="curatorDrawer" role="region" aria-labelledby="curatorDrawerTitle" data-drawer-open="false" style="display: none;" hidden>` containing header (`#curatorDrawerEyebrow`, `#curatorDrawerTitle`, `#curatorDrawerAnchor` `.file-line-link`, `#btnCuratorListen`, `#btnCuratorClose`), `#curatorDrawerStatus` (`role="status" aria-live="polite"`), `#curatorDrawerBody` (3-beat container), and footer (`#btnCuratorAskAbout` `"Ask about this →"`).
  - `:2265-2287` `uiState` -- add `curatorDrawer: { open: false, loading: false, target: null, story: null, triggerId: null, triggerEl: null, speaking: false, activeUtterance: null, requestSeq: 0 }` and `explainHandoff: null`.
  - `:3343-3455` `buildFlowCanvasSvg` -- add `data-curator-trigger="flow-edge"` on `.flow-edge` `<g>` elements and `data-curator-trigger="flow-node"` (+ `data-symbol="..."`) on `.flow-node` `<g>` elements.
  - `:3557-3678` `buildCodeProofPaneHtml` -- emit clickable `.curator-file-chip` (`data-curator-trigger="file-chip"`) on non-deleted file headers (never on deleted files) and clickable `.symbol-chip.code-proof-symbol-chip` (`data-curator-trigger="symbol-chip"`) on hunks that carry a symbol (`hunk.anchor.symbol` or extracted symbol identifier from `hunk.context`).
  - `:3708-3782` `buildConceptCardHtml` -- emit clickable `.curator-file-chip.concept-card-file-guide` (`data-curator-trigger="file-chip"`) and unique `.symbol-chip.concept-card-symbol` (`data-curator-trigger="symbol-chip"`) chips when anchors carry `filePath` / `symbol`, keeping `.concept-card-anchor` (`.file-line-link`) untouched.
  - After Story 15.3 pure builders (`:3799`) -- add `/* STORY 15.4 — Pure Curator Drawer Builders, Trigger Registry, Speech Text & Epic 16 Handoff */`: `CURATOR_ARTIFACT_TRIGGERS`, `EXPLAIN_HANDOFF_SCHEMA_VERSION = 1`, `normalizeCuratorTriggerTarget`, `buildCuratorSpokenText`, `buildExplainHandoffPayload`, `buildCuratorLocalFallbackStory`, and `buildCuratorDrawerBodyHtml` (3 crisp `<section class="curator-beat">` elements reusing `escapeHtml` and `buildFileLineLinkHtml`).
  - `:3840-3875` `renderResumeRecapSlot` -- render each commit item inside `<button type="button" class="recent-change-row resume-recap-row" id="resumeRecapRow_<idx>" data-curator-trigger="recent-change-row" data-commit-hash="..." data-subject="...">` and bind click + `Enter`/`Space` to `openCuratorDrawer`.
  - `:4407-4475` `renderCodeProofPane` & `renderFlowSelectionTray` -- bind `.curator-file-chip` and `.symbol-chip` inside `#codeProofPane` to `openCuratorDrawer`, and populate `#flowSelectionSymbol` when `target.symbol` is present.
  - `:4595-4726` `handleFlowNodeActivate`, `handleFlowEdgeActivate`, `openCuratorDrawerHook` -- wire node/edge activation to open `#curatorDrawer` (triggerId `"flowNode_" + safeId` / `"flowEdge_" + safeId`), replace the Story 14.3 placeholder toast in `openCuratorDrawerHook` with `openCuratorDrawer(target, { triggerId })` while preserving `data-curator-target` on `#flowSelectionTray` and `#changeInspectorView`.
  - `:4760-4850` `renderChangeInspector` -- populate `#inspectorBulletGuide0..4` attributes/visibility alongside each visible bullet.
  - `:4863-4972` `renderStudyGuide` -- bind `.curator-file-chip` and `.symbol-chip` inside `#studyGuideGrid` (with `e.stopPropagation()`) to `openCuratorDrawer`.
  - Below `renderStudyGuide` / near `openStudyGuide` (`:5056`) -- add `isSpeechSynthesisAvailable`, `stopCuratorSpeech`, `handleCuratorListenUserGesture` (sole call site of `window.speechSynthesis.speak`), `renderCuratorDrawer`, `openCuratorDrawer`, `closeCuratorDrawer`, and `handoffToExplainDrawer`.
  - `:5057-5206` `openStudyGuide`, `openChangeInspector`, `openFocalStub`, `closeFocalStub` -- close `#curatorDrawer` (`restoreFocus: false`) on focal view transitions so drawers never linger across views.
  - `:5254-5264` `window.addEventListener("keydown", ...)` -- insert `uiState.curatorDrawer.open` as Priority 2 between `settingsPopoverOpen` and `activeFocalView !== "overview"`.
  - `:5434-5505` static control wiring -- wire `#inspectorBulletGuide0..4`, `#flowSelectionSymbol`, `#btnCuratorListen` (sole binding to `handleCuratorListenUserGesture`), `#btnCuratorClose`, `#btnCuratorAskAbout`, and `pagehide` speech cleanup.
- `tests/theme-parity.test.mjs`:
  - After Story 15.3 suite (`:1531+`) -- add `describe("Story 15.4 — curator-drawer dual-theme token parity", ...)` asserting `DESIGN.md` tokens for `.curator-drawer` (`var(--bg-card)`, `var(--accent-border)`, `var(--rounded-md)`, `var(--card-padding)`, `12.5px`, `line-height: 1.5`, `overflow-wrap: anywhere`), `.curator-beat` (`var(--border-subtle)`), `.curator-concept-jump` (`var(--guide-soft)`, `var(--guide-border)`, `var(--text-primary)`), `:focus-visible` (`var(--accent)`), zero hardcoded hex/rgb/rgba literals across CSS + pure Story 15.4 builders + rendered drawer HTML, WCAG AA contrast (`>= 4.5:1` prose & Concept pill wash, `>= 3:1` accent border/focus ring) in both Dark HUD and Field Desk Light, and open drawer preservation across host theme toggles.
- `tests/panel-a11y.test.mjs`:
  - `:388-411` `parseRenderedChildren` -- add `section` tag and classes `curator-file-chip|symbol-chip|recent-change-row|curator-concept-jump|curator-neighbor-link|curator-beat`.
  - `:199-230, 620-768` `createPanelDomEnvironment` -- add optional `speechMode` (`"ok"` | `"unavailable"`, installing a `window.speechSynthesis` spy + `SpeechSynthesisUtterance` class tracking `spokenUtterances` & `cancelCount` and exposing `triggerSpeechEnd()`), optional `curatorStoryResolver` / `failCuratorStory` handling when `vibe_debrief_get_state` receives `args.curatorTarget`, and `pagehide` / `keydown` helpers.
  - `:2550-2610` Story 14.3 flow-canvas interaction test -- update the Epic 15 placeholder hook assertions: close `#curatorDrawer` via `Escape` after node/edge activation to verify focus returns to `flowNode_n2` / `flowEdge_e1`, assert `btnFlowOpenCurator` opens `#curatorDrawer` (removing the stale `"Curator guide connects in Epic 15"` toast check), and verify zoom-dial/clear still emit zero RPCs while canvas/guide opens emit only read-only `vibe_debrief_get_state({ curatorTarget })`.
  - `:2767-2823` Story 14.4 proof-chip test -- snapshot `callsBefore` / `msgsBefore` immediately before each `.file-line-link` chip activation so the zero-RPC proof-chip invariant stays strictly enforced alongside node/edge curator drawer opens.
  - Append `describe("Story 15.4 — curator-drawer: tap-anywhere Museum Audio Guide", ...)` covering:
    1. Static enumeration contract failing if ANY of the 5 artifact classes (`file-chip`, `symbol-chip`, `flow-node`, `flow-edge`, `recent-change-row`) loses its `data-curator-trigger` markup or click/keydown wiring.
    2. Static `window.speechSynthesis` user-gesture gating check asserting `.speak(` appears ONLY inside `handleCuratorListenUserGesture`, invoked ONLY from `#btnCuratorListen` click/keydown listeners, and never in open/render/init functions.
    3. Static & pure unit check of `buildExplainHandoffPayload` asserting exact Epic 16 contract shape (`schemaVersion: 1`, `source: "curator-drawer"`, `scopeKind`, `filePath`, `symbol`, `anchorRef`, `cardId`, `commitHash`, `title`) with zero chat-prose fields.
    4. Static markup & reduced-motion check for `#curatorDrawer` (`role="region"`, `aria-labelledby="curatorDrawerTitle"`, `#btnCuratorListen`, `#btnCuratorClose`, `#btnCuratorAskAbout`, focus-restore wiring in `closeCuratorDrawer` & `window` `Escape` handler).
    5. Runtime interactive tests across all 5 artifact classes (canvas node, canvas edge, file chip, symbol chip, recent-change row): opt-in `Listen`/`Stop` mirroring the 3 beats + unavailable fallback, Concept beat jump into `#studyGuideView` focusing `#conceptCard-<id>` (and muted pill when muted), Beat 3 neighbor pivot preserving outer `triggerId` on `Escape`, `Ask about this →` handoff with zero `ui/message` and zero RPCs, rapid switch / early `Escape` stale-RPC race guard, RPC failure local fallback, and XSS escaping.
- `tests/cockpit-e2e.test.mjs`:
  - `:104-129` `parseRenderedChildren` -- add `section` tag and classes `curator-file-chip|symbol-chip|recent-change-row|curator-concept-jump|curator-neighbor-link|curator-beat`.
  - `:248-365` `createCockpitE2eHarness` -- expose `getActiveElement: () => activeElement`, `dispatchWindowKeydown(evt)`, and a `window.speechSynthesis` spy (`spokenUtterances`, `speechCancelCount`).
  - `:1218-1270` Story 14.4 E2E proof-chip test -- snapshot `callsBefore` / `msgsBefore` immediately before each `.file-line-link` chip activation so Story 14.4's zero-RPC chip invariant remains verified alongside Story 15.4's canvas-node drawer open.
  - Append `describe("Story 15.4 — curator-drawer E2E <-> real MCP server", ...)` running against a real multi-file git fixture repo (`src/backoff.mjs`, `src/atomicStore.mjs`, `src/retryQueue.mjs`) with zero API keys and verifying:
    1. Clicking a `#flowCanvasStage` `.flow-node` opens `#curatorDrawer`, fetches real `buildCuratorStory` over MCP `vibe_debrief_get_state({ curatorTarget })`, renders all 3 beats with disk-verifying `file-line-link` anchors, writes zero `.zcode/` files, and invokes `speechSynthesis.speak` `0` times (never auto-plays).
    2. Clicking `#btnCuratorListen` speaks the exact visible 3-beat text; clicking `#btnCuratorListen` again (`Stop`) cancels playback.
    3. Pressing `Escape` closes `#curatorDrawer`, leaves `#changeInspectorView` open, and restores focus directly to the clicked `#flowNode_<id>`.
    4. Re-opening via `#btnFlowOpenCurator` (or symbol/file chip), clicking Beat 2's Concept link (`#btnCuratorConceptJump`) jumps straight to `#studyGuideView` with the matching `#conceptCard-<id>` active and focused.
    5. Clicking `Ask about this →` (`#btnCuratorAskAbout`) carries the exact Epic 16 handoff payload (`scopeKind`, `filePath`, `symbol`, `anchorRef`, `cardId`, `title`) onto `#focalStubView[data-explain-handoff]` with zero `ui/message` emissions.

Read-only files (do NOT modify):
- `scripts/debrief-engine.mjs` (`buildCuratorStory`, `CURATOR_STORY_LIMITS`, `explainHandoff` already shipped in Story 15.2).
- `scripts/mcp-server.mjs` (`vibe_debrief_get_state` `curatorTarget` support and `TOOLS.length === 10` already shipped in Story 15.2).
- `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/hook-runner.mjs`, `scripts/check-version-sync.mjs`.
- `skills/`, `commands/`, `.zcode-plugin/plugin.json`, `tests/panel-shell-lint.test.mjs` (runs as-is to gate C1/C3 compliance).

## Tasks & Acceptance

**Execution:**
- [x] `assets/panel.html` (CSS & static markup) -- Add `/* STORY 15.4 — curator-drawer (DESIGN.md) */` token-only styles (zero hex/rgb/rgba literals) and reduced-motion rules; mount `<aside class="curator-drawer" id="curatorDrawer">` inside `#calmFocalStage`; add `#flowSelectionSymbol` in `#flowSelectionTray` and `#inspectorBulletGuide0..4` in `#plainWhyBullets` -- establishes the `DESIGN.md` drawer shell and wide-stage right-pane DOM handoff for Epic 17.
- [x] `assets/panel.html` (pure helpers & artifact triggers) -- Add `CURATOR_ARTIFACT_TRIGGERS`, `EXPLAIN_HANDOFF_SCHEMA_VERSION`, `normalizeCuratorTriggerTarget`, `buildCuratorSpokenText`, `buildExplainHandoffPayload`, `buildCuratorLocalFallbackStory`, and `buildCuratorDrawerBodyHtml`; stamp `data-curator-trigger` and deterministic IDs across all 5 artifact classes (`flow-node`, `flow-edge`, `file-chip`, `symbol-chip`, `recent-change-row`) in `buildFlowCanvasSvg`, `buildCodeProofPaneHtml`, `buildConceptCardHtml`, and `renderResumeRecapSlot` -- delivers FR-13 zero-memorization trigger coverage while preserving `.file-line-link` zero-RPC copy semantics.
- [x] `assets/panel.html` (drawer controller, speechSynthesis, Concept jump, Epic 16 handoff & Escape) -- Wire `openCuratorDrawer` (instant local preview + `requestSeq`-guarded `vibe_debrief_get_state({ curatorTarget })`), `closeCuratorDrawer` (focus restore to trigger + speech cancel), `handleCuratorListenUserGesture` (sole `window.speechSynthesis.speak` site, bound exclusively to `#btnCuratorListen`), Beat 2 jump into `openStudyGuide(..., { focusConceptId })`, Beat 3 neighbor pivot preserving outer `triggerId`, `handoffToExplainDrawer` (Epic 16 contract, zero `ui/message`), and Priority-2 `Escape` handling -- delivers FR-11/FR-13 interactivity, audio optionality, and Epic 16 handoff.
- [x] `tests/theme-parity.test.mjs` -- Add `describe("Story 15.4 — curator-drawer dual-theme token parity", ...)` asserting `DESIGN.md` tokens, zero hardcoded color literals across CSS + pure builders + rendered HTML, WCAG AA contrast in Night-Watch Dark & Field Desk Light, and open-drawer theme-switch continuity -- proves dual-theme parity.
- [x] `tests/panel-a11y.test.mjs` -- Extend `parseRenderedChildren` and `createPanelDomEnvironment` (`speechSynthesis` spy, `curatorTarget` mock responder), update Story 14.3's Epic-15 placeholder assertions and Story 14.4's per-chip RPC snapshot, and add Story 15.4 static enumeration, user-gesture `speechSynthesis` gating, Epic 16 handoff shape, focus-restore, Concept-beat jump, neighbor pivot, race-guard, fallback, and XSS tests -- locks every static and interactive contract clause.
- [x] `tests/cockpit-e2e.test.mjs` -- Extend `parseRenderedChildren` and `createCockpitE2eHarness` (`getActiveElement`, `speechSynthesis` spy), update Story 14.4's per-chip RPC snapshot, and add the Story 15.4 E2E suite against the real MCP server verifying canvas-node click -> `#curatorDrawer` 3-beat render -> opt-in `Listen`/`Stop` -> `Escape` close + focus restore -> Concept-beat jump into `#studyGuideView` -> `Ask about this →` Epic 16 handoff with zero `.zcode/` writes -- locks end-to-end Story 15.4 verification.

**Acceptance Criteria:**
- Given `assets/panel.html`, when the Story 15.4 static enumeration contract runs in `tests/panel-a11y.test.mjs`, then every artifact class in `CURATOR_ARTIFACT_TRIGGERS` (`file-chip`, `symbol-chip`, `flow-node`, `flow-edge`, `recent-change-row`) has live markup (`data-curator-trigger="<class>"`) and click/keyboard wiring into `openCuratorDrawer`; removing any artifact class's trigger causes the test to fail.
- Given `assets/panel.html`, when the static & runtime `speechSynthesis` checks run, then `window.speechSynthesis.speak(` appears exclusively inside `handleCuratorListenUserGesture` bound only to `#btnCuratorListen`, opening `#curatorDrawer` invokes `speak` `0` times, activating `Listen` speaks the exact visible 3-beat text, activating `Stop` or closing the drawer cancels speech, and missing `speechSynthesis` shows a calm toast without throwing.
- Given any open `#curatorDrawer`, when `Ask about this →` (`#btnCuratorAskAbout`) is activated, then `buildExplainHandoffPayload` emits `{ schemaVersion: 1, source: "curator-drawer", scopeKind, filePath, symbol, anchorRef, cardId, commitHash, title }` matching Epic 16's scoped-artifact contract, persists it on `uiState.explainHandoff` and `[data-explain-handoff]`, carries zero main-thread chat prose, and emits zero `ui/message` frames or MCP RPCs.
- Given a real multi-file git fixture repo in `tests/cockpit-e2e.test.mjs` with zero API keys, when the user clicks a `#flowCanvasStage` `.flow-node`, then `#curatorDrawer` opens with the real 3-beat `buildCuratorStory` (`Why it exists`, `Concept / Technique`, `Connects to`), moves focus into the drawer, writes zero `.zcode/` files, jumps cleanly into `#studyGuideView` with `#conceptCard-<id>` focused when the Concept beat link is activated, and closes on `Escape` restoring focus directly to `#flowNode_<id>`.
- Given the completed implementation, when `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` run, then all exit `0` with zero failures, zero todo tests, zero C1/C3 lint violations (`tests/panel-shell-lint.test.mjs`), zero hardcoded color literals (`tests/theme-parity.test.mjs`), and `TOOLS.length === 10`.

## Implementation Notes

- Implemented Story 15.4 directly in `assets/panel.html` without touching read-only engine, MCP, hook, skill, command, or manifest files.
- Verified `node --test "tests/*.test.mjs"` (696 tests across 118 suites: 694 pass, 0 fail, 2 skipped, 0 todo), `node scripts/check-version-sync.mjs` (4/4 locations synced to `0.4.0`), and `node ../scripts/validate.mjs` (exit `0`).

## Plan Change Log

## Review Triage Log

## Design Notes

Frozen contracts handed off to Epic 16 (`explain-drawer`) and Epic 17 (Wide On-Demand Canvas & Offline Export):

1. **Artifact Trigger Registry (`assets/panel.html`):**
   ```js
   const CURATOR_ARTIFACT_TRIGGERS = Object.freeze({
     "file-chip": {
       className: "curator-file-chip",
       targetKind: "file",
       surfaces: ["code-proof-pane", "study-guide", "curator-drawer"]
     },
     "symbol-chip": {
       className: "symbol-chip",
       targetKind: "symbol",
       surfaces: ["code-proof-pane", "flow-tray", "study-guide"]
     },
     "flow-node": {
       className: "flow-node",
       targetKind: "node",
       surfaces: ["flow-canvas"]
     },
     "flow-edge": {
       className: "flow-edge",
       targetKind: "edge",
       surfaces: ["flow-canvas"]
     },
     "recent-change-row": {
       className: "recent-change-row",
       targetKind: "recent-change",
       surfaces: ["resume-recap", "plain-why"]
     }
   });
   ```
   Every trigger button/SVG group carries `data-curator-trigger="<artifactClass>"`, a deterministic `id` for reliable `Escape` focus return, and keyboard parity (`click` + `Enter`/`Space`). Branch (b) `.file-line-link` chips retain their Story 14.4/15.3 zero-RPC copy+toast behavior verbatim.

2. **Curator Drawer DOM & Wide-Stage Handoff Contract (Epic 17):**
   - Mounted directly inside `#calmFocalStage` as `<aside class="curator-drawer" id="curatorDrawer" role="region" aria-labelledby="curatorDrawerTitle" data-drawer-open="false" hidden>` so it stacks below the active focal view at `320–460px` and docks directly as Epic 17's `~38%` right pane at `>= 960px` with zero DOM re-parenting.
   - Contains 3 `<section class="curator-beat" data-beat-id="whyItExists|conceptTechnique|connectsTo">` blocks separated by `1px solid var(--border-subtle)`:
     - Beat 1 (`whyItExists`): plain prose + optional `.file-line-link` anchors.
     - Beat 2 (`conceptTechnique`): plain prose + optional `#btnCuratorConceptJump` (`data-concept-id="<cardId>"`) calling `openStudyGuide("actionLearnConcepts", { focusConceptId: cardId })`.
     - Beat 3 (`connectsTo`): plain prose + clickable `.curator-neighbor-link.curator-file-chip` neighbor buttons (pivoting drawer in place while preserving outer `triggerId`) + `.file-line-link` anchors.
   - Serializable continuity slice on `uiState.curatorDrawer` (`open`, `target`, `story`, `triggerId`) supports Epic 17's promote/demote view-state preservation.

3. **Opt-In `window.speechSynthesis` Invariant (`Accessibility Floor`):**
   - Sole call site of `window.speechSynthesis.speak(...)` is `handleCuratorListenUserGesture()`, bound exclusively to `#btnCuratorListen`'s `click` and `Enter`/`Space` `keydown` handlers.
   - `buildCuratorSpokenText(story)` joins the exact visible text of the 3 beats (`whyItExists.text`, `conceptTechnique.text`, `connectsTo.text`), falling back to `story.spokenText` only if beat fields are absent.
   - `stopCuratorSpeech()` calls `window.speechSynthesis.cancel()` only when `uiState.curatorDrawer.speaking === true`, resetting `#btnCuratorListen` to `"Listen"` (`aria-pressed="false"`).

4. **Explain-Drawer Handoff Contract (Epic 16):**
   ```js
   {
     schemaVersion: 1,
     source: "curator-drawer",
     scopeKind: "file" | "symbol" | "node" | "edge" | "recent-change",
     filePath: string | null,
     symbol: string | null,
     anchorRef: string | null,   // "<filePath>:<line>"
     cardId: string | null,      // real deriveStudyGuide card.id when matched
     commitHash: string | null,  // populated for recent-change targets
     title: string
   }
   ```
   - Exposed via `buildExplainHandoffPayload(story, fallbackTarget)` and `handoffToExplainDrawer(handoff, opts)`.
   - Stored on `uiState.explainHandoff` and serialized as JSON on `[data-explain-handoff]` (`#curatorDrawer`, `#calmFocalStage`, `#actionExplainThis`, `#focalStubView`).
   - Epic 16 swaps `handoffToExplainDrawer` from opening `#focalStubView` to opening `#explainDrawer` pre-scoped to `handoff` without changing any Story 15.4 caller or payload field.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, all suites pass including Story 15.4 static trigger enumeration, `speechSynthesis` user-gesture gating, Epic 16 handoff shape, focus-restore, dual-theme parity, C1/C3 shell lint, and canvas-node -> Escape E2E harness case; zero failures, zero todo tests.
- `node scripts/check-version-sync.mjs` -- expected: exit `0`, all 4 internal version locations synced to `0.4.0`.
- `node ../scripts/validate.mjs` -- expected: exit `0`, marketplace/plugin JSON valid and inline `<script>` in `assets/panel.html` parses cleanly.
