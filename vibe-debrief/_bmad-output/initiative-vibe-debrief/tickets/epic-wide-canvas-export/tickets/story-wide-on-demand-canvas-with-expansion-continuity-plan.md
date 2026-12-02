---
title: 'Wide On-Demand Canvas with expansion continuity'
type: feature
ticket: 1
story: '17.1'
created: '2026-12-02'
status: done
baseline_revision: '111f2e297ea73e3a7d57cfbf9b629802507a5c7f'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R1, FR-3, FR-4, C1, C3, C6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/epic-wide-canvas-export.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/host-feature-request-fr3-main-stage-promotion.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'assets/panel.html'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/theme-parity.test.mjs'
  - 'tests/panel-a11y.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
  - 'tests/helpers.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Epic 15-16 and Spike 17.3 changes across assets/panel.html, scripts/, tests/, and _bmad-output/, plus sibling ../bmad-companion/ edits). Line citations reflect the working tree observed on 2026-12-02; do not revert or disturb uncommitted work.'
  - 'tests/theme-parity.test.mjs:2173-2179 slices from the "/* STORY 16.2 — explain-drawer (DESIGN.md) */" CSS marker to the end of <style> and forbids ANY hex (#...) or rgb()/rgba() color literals. All Story 17.1 CSS placed after Story 16.2 MUST use var(--...) custom properties exclusively.'
  - 'tests/panel-a11y.test.mjs:1263 and tests/cockpit-e2e.test.mjs:602 assert that PANEL_HTML renders id="btnExpandCanvas" with initial text "Expand Canvas ↗". Keep the initial DOM text "Expand Canvas ↗" with aria-pressed="false" and swap to "Dock to Sidebar" only when expanded.'
  - 'Keep #wideCanvasShell visually transparent when data-wide-mode="false" (shell header hidden, no outer border/radius/24px padding, .wide-canvas-aside stacked) so docked 320-460px HUD geometry matches Epic 13-16 assertions unchanged.'
  - 'Story 17.3 resolved Branch (b) Option A (ZCode Desktop lacks a sidebar-to-main-stage promotion RPC in v1). Do NOT emit or claim ui/request-display-mode or ui/notifications/size-changed main-stage promotion anywhere in assets/panel.html.'
deferred:
  - 'Wiring #wideShellExportHtmlBtn and #gearExportHtmlBtn end-to-end to vibe_debrief_export_html and the max-width 1080px standalone offline HTML mirror belongs to Story 17.2.'
  - 'Host-level main-stage promotion RPC upgrade once ZCode Desktop ships hostCapabilities.wideStage is tracked in host-feature-request-fr3-main-stage-promotion.md and _bmad-output/initiative-vibe-debrief/deferred-work.md.'
  - 'Cross-epic Done-when check 2 release verification belongs to Epic 18.'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Clicking `Expand Canvas ↗` (`#btnExpandCanvas`) in `assets/panel.html:9595-9600` only shows a placeholder toast, while `renderFlowCanvas` (`assets/panel.html:7652-7768`), `handleFlowNodeActivate` (`:7770-7838`), and `handleFlowEdgeActivate` (`:7840-7854`) leave `flow-canvas` locked to its `460px` sidebar viewBox (`<= 6` nodes) even when the user widens ZCode's side pane or toggles Side Pane Full View.

**Approach:** Implement Spike 17.3's PO-signed **Branch (b) Option A** decision (`epic-wide-canvas-export.md:58-64`) in `assets/panel.html` and lock all contracts in `tests/wide-canvas.test.mjs`:
1. Turn `#btnExpandCanvas` (`Expand Canvas ↗` ↔ `Dock to Sidebar`, `aria-pressed="false"` ↔ `"true"`, `aria-controls="wideCanvasShell"`) into a single-pull toggle for an adaptive in-panel `#wideCanvasShell` styled with `DESIGN.md` `wide-canvas-shell` tokens (`--rounded-shell: 18px`, `--canvas-padding: 24px`, `15px / 700 / 1.3` canvas title, `var(--bg-app)`, `var(--bg-surface)`, `var(--border-strong)`) in both Night-Watch Dark and Field Desk Light.
2. Adapt layout cleanly across all three `EXPERIENCE.md` viewport tiers (`320–460px` sidebar stacked with `460px` viewBox / `<= 6` nodes; `740–959px` wide stacked with `24px` padding and `760px` viewBox / `<= 16` nodes; `>= 960px` `~62/38` spatial split placing `flow-canvas` / `code-proof-pane` on the left and anchored `curator-drawer` / `explain-drawer` on the right) while holding the visuals-first rule at every width (prose drawers hidden until clicked; right rail collapsed when no drawer is open).
3. Preserve active focal view, zoom notch, node/file/edge selection, and open drawer state seamlessly across promote and demote via one pure, JSON-serializable view-state object (`createWideCanvasViewState`, `captureWideCanvasViewState`, `reduceWideCanvasViewState`, `applyWideCanvasViewState`, `resolveWideCanvasLayoutMode`).
4. Render `#wideShellExportHtmlBtn` (`Export Offline HTML`) inside `#wideCanvasShellHeader` inert-with-tooltip (`aria-disabled="true"`, `data-inert="true"`, matching `#gearExportHtmlBtn` in `assets/panel.html:3050-3060, 9577-9592`) for Story 17.2 to wire end-to-end.

## Boundaries & Constraints

**Always:**
- **Branch (b) Option A adaptive shell & breakpoints (`epic-wide-canvas-export.md:29, 61-62`, `ux-vibecompass-v1/DESIGN.md:283-289, 369-372`, `EXPERIENCE.md:128-132`):**
  - `< 740px` (`320–460px` sidebar width, `data-layout-tier="sidebar-stacked"`): single-column stacked layout, compact padding (`var(--space-3)`), `flow-canvas` `viewBoxWidth: 460`, `maxNodes: 6`, zero horizontal overflow (`overflow-x: hidden`).
  - `740–959px` (`@media (min-width: 740px)`, `data-layout-tier="wide-stacked"`): `padding: var(--canvas-padding)` (`24px`), `border-radius: var(--rounded-shell)` (`18px`), `background: var(--bg-app)`, `border: 1px solid var(--border-strong)`, full-width `flow-canvas` with `viewBoxWidth: 760`, `maxNodes: 16`, anchored drawer stacked cleanly underneath.
  - `>= 960px` (`@media (min-width: 960px)`, `data-layout-tier="wide-split"`): 2-pane spatial split (`grid-template-columns: minmax(0, 62fr) minmax(0, 38fr)` when `.has-anchored-pane` is active), `flow-canvas` / `code-proof-pane` left (`~62%`), anchored `curator-drawer` or `explain-drawer` right (`~38%`), `viewBoxWidth: 760`, `maxNodes: 16`.
- **Single serializable view-state object (`epic-wide-canvas-export.md:66`, `EXPERIENCE.md:45`):**
  - Pure, JSON-serializable shape: `{ expanded, focalView, notchId, selection: { filePath, nodeId }, activeEdgeId, openDrawer, drawerTarget, explainScope }` where `openDrawer` is strictly `"curator" | "explain" | null`.
  - Promoting (`Expand Canvas ↗`) and demoting (`Dock to Sidebar`) preserve active `focalView`, `notchId` (`plain-why` | `concrete-flow` | `exact-code`), `selection` (`filePath`, `nodeId`), `activeEdgeId`, `trayOpen`/`activeTarget`, and open drawer (`curator` or `explain`) unchanged with zero data loss or unsolicited RPCs.
- **Visuals-first rule at every width (`DESIGN.md:372`, `EXPERIENCE.md:74`):**
  - `flow-canvas` renders node titles and numbered edges only until clicked — zero pre-loaded prose overlays at `460px` or `760px`.
  - When neither `#curatorDrawer` nor `#explainDrawer` is open, `.wide-canvas-aside` is hidden (`display: none`), `.has-anchored-pane` is `false`, and `.wide-canvas-primary` occupies full width (`1fr`).
- **Inert-with-tooltip shell export shortcut (`tickets.toml:21-22`, matching `#gearExportHtmlBtn`):**
  - `#wideShellExportHtmlBtn` sits in `#wideCanvasShellHeader` with `aria-disabled="true"`, `data-inert="true"`, `title="Offline HTML export connects in Epic 17 Story 2"`, `aria-label="Export Offline HTML (connects in Epic 17 Story 2)"`, text `Export Offline HTML`, keyboard-focusable (`<button type="button">`) with `:focus-visible` ring, and `click` + `Enter`/`Space` handlers calling `preventDefault()` with zero `vibe_debrief_export_html` RPCs.
- **Theme parity, accessibility, reduced motion, C1 CSP, and C3 jargon cleanliness:**
  - All Story 17.1 CSS uses `var(--...)` custom properties exclusively (zero `#...` or `rgb()/rgba()` literals — required by `tests/theme-parity.test.mjs:2173-2179`).
  - `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }` on `#btnExpandCanvas` and `#wideShellExportHtmlBtn`.
  - Register `.wide-canvas-shell`, `.wide-canvas-shell-header`, `.wide-canvas-grid`, `.wide-canvas-aside`, `.wide-export-btn` in `@media (prefers-reduced-motion: reduce)` (`assets/panel.html:2955-3001`).
  - Escape any dynamic shell title text via `escapeHtml()` or `.textContent`; zero C1 CSP violations (`eval`, `new Function`, inline `on*=`, external links, `window.zcode`) and zero C3 banned jargon (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `FlowDiff`, `Diff`, persona names/badges).

**Never:**
- Never emit, call, or claim `ui/request-display-mode` or `ui/notifications/size-changed` host main-stage promotion in `assets/panel.html`.
- Never wire live `vibe_debrief_export_html` RPCs in Story 17.1 (Story 17.2 scope) or emit `ui/message`.
- Never mutate initial `#btnExpandCanvas` HTML text (`Expand Canvas ↗`), `#gearExportHtmlBtn` inert contract, `#primaryActionStack` 3-action contract, or existing `Escape` priority order (`settingsPopover` → `explainDrawer` → `curatorDrawer` → `activeFocalView !== "overview"` → wide-shell dock).
- Never add `package.json`, external dependencies, or extra MCP tools.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Promote & demote continuity | `activeFocalView: "explain-changes"`, `notchId: "concrete-flow"`, `selection: { filePath: "src/b.mjs", nodeId: "n2" }`, `curatorDrawer.open: true` → promote → demote | `expanded` flips `false` → `true` → `false`; `#btnExpandCanvas` toggles `Expand Canvas ↗` ↔ `Dock to Sidebar` and `aria-pressed="false"` ↔ `"true"`; notch, selection, and open drawer survive unchanged; `JSON.parse(JSON.stringify(viewState))` round-trips cleanly | Invalid/unknown `openDrawer` or `notchId` normalizes to `null` / `"plain-why"` without throwing |
| Explain drawer continuity | `activeFocalView: "explain-changes"`, `notchId: "exact-code"`, `explainDrawer.open: true` with active scope & turns → promote → demote | `#explainDrawer` stays open inside `.wide-canvas-aside` (right rail at `>= 960px`, stacked below at `< 960px`), preserving scope and turns; `.has-anchored-pane` stays `true` | Closing drawer removes `.has-anchored-pane` and collapses `.wide-canvas-aside` |
| Adaptive breakpoints & `460px` → `760px` viewBox swap | `expanded: true` at viewport widths `380px`, `740px`, `959px`, `960px`, `1120px` (and dynamic `resize` events) | `380px` → `sidebar-stacked` (`460px` viewBox, `<= 6` nodes); `740px` & `959px` → `wide-stacked` (`760px` viewBox, `<= 16` nodes, `24px` padding); `960px` & `1120px` → `wide-split` (`~62/38` when `.has-anchored-pane`, `760px` viewBox, `<= 16` nodes) | Non-finite or missing `window.innerWidth` defaults safely to `460` (`sidebar-stacked`) |
| Wide-mode node/edge click (`n7`..`n16`) | `expanded: true` at `960px` with 8-node `concreteFlow`; click/activate `#flowNode_n7` | `handleFlowNodeActivate` & `handleFlowEdgeActivate` compute layout with `resolveWideCanvasFlowOptions()` (`760px`, `maxNodes: 16`) so nodes beyond #6 resolve, highlight, and open `#curatorDrawer` | Missing node/edge ID returns cleanly without throwing |
| Visuals-first rule at all widths | `expanded: true` at `380px`, `800px`, `1040px` on `concrete-flow` before any node click | `flow-canvas` SVG contains node titles and numbered edges only (zero prose overlay); `.wide-canvas-aside` is hidden (`display: none`) and `#wideCanvasShell` lacks `.has-anchored-pane` | Opening a drawer shows `.wide-canvas-aside` and adds `.has-anchored-pane` |
| Inert shell export shortcut | Click, `Enter`, or `Space` on `#wideShellExportHtmlBtn` | `aria-disabled="true"`, `data-inert="true"`, tooltip readable, `preventDefault()` called, zero `vibe_debrief_export_html` RPCs emitted | Active focal view, notch, and selection remain untouched |
| Keyboard toggle & `Escape` precedence | `Enter`/`Space` on `#btnExpandCanvas`; `Escape` with popover/drawer/focal view/expanded shell open | `Enter`/`Space` toggles expand/dock; `Escape` closes `settingsPopover` → `explainDrawer` → `curatorDrawer` → `activeFocalView !== "overview"` first, then docks `#wideCanvasShell` and restores focus to `#btnExpandCanvas` | When already docked on overview, `Escape` is a safe no-op |
| No fabricated promotion RPCs | Inspect `assets/panel.html` & `postMessage` frames during promote/demote | Zero `ui/request-display-mode` and zero `ui/notifications/size-changed` calls or strings; promote/demote emits zero host RPCs | Static contract test fails if either string appears |

</frozen-after-approval>

## Code Map

Baseline verified on 2026-12-02 against working tree on top of HEAD `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`:
- `node --test "tests/*.test.mjs"` → exit `0` (`726` tests across `130` suites: `724` pass, `0` fail, `2` platform-skipped, `0` todo).
- `node scripts/check-version-sync.mjs` → exit `0` (all 4 version locations synced to `0.4.0`).
- `node ../scripts/validate.mjs` → exit `0` (`bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated).

Files to modify / create:
- `assets/panel.html` (`:42-64`, `:91-146`) — Existing `:root` & `body.theme-light` / `html[data-theme="light"]` tokens (`--rounded-shell: 18px`, `--canvas-padding: 24px`, `--wide-canvas-min-width: 740px`, `--diagram-viewbox-width: 460px`, `--wide-diagram-viewbox-width: 760px`, `--bg-app`, `--bg-surface`, `--border-strong`, `--accent`, `--text-primary`, `--text-secondary`). Reuse verbatim; do not alter existing values.
- `assets/panel.html` (`:262-285`, `:2955-3002`) — `.expand-canvas-btn` styling (add `.expand-canvas-btn[aria-pressed="true"]` active tint using `var(--accent-soft)` / `var(--accent-border)`) and `@media (prefers-reduced-motion: reduce)` list; append `/* STORY 17.1 — wide-canvas-shell (DESIGN.md, Branch (b) Option A) */` CSS block strictly using `var(--...)` tokens (zero hex / `rgb()` / `rgba()` literals).
- `assets/panel.html` (`:3017-3027`, `:3071-3516`) — `#btnExpandCanvas` (add `aria-pressed="false"` and `aria-controls="wideCanvasShell"`, update `title` to plain Branch (b) Option A copy while keeping exact initial text `Expand Canvas ↗`), and wrap `#calmFocalStage` children inside `#wideCanvasShell` (`data-wide-mode="false"`, `data-layout-tier="docked"`):
  - `#wideCanvasShellHeader` (`.wide-canvas-shell-header`, hidden when docked) containing `#wideCanvasTitle` (`.wide-canvas-title`, `15px / 700 / 1.3`) and inert `#wideShellExportHtmlBtn` (`.wide-export-btn.is-inert`, `aria-disabled="true"`, `data-inert="true"`, `title="Offline HTML export connects in Epic 17 Story 2"`).
  - `#wideCanvasGrid` (`.wide-canvas-grid`) containing:
    - `#wideCanvasPrimary` (`.wide-canvas-primary`): `#milestoneBanner`, `#calmAmbientStrip`, `#day1OverviewView`, `#focalStubView`, `#changeInspectorView`, `#studyGuideView`.
    - `#wideCanvasAside` (`.wide-canvas-aside`, hidden when no drawer is open): `#curatorDrawer`, `#explainDrawer`.
- `assets/panel.html` (`:3545-3583`) — Add `wideCanvas: createWideCanvasViewState()` to `uiState`.
- `assets/panel.html` (`:4306-4665`) — Existing `computeFlowCanvasLayout(concreteFlow, { viewBoxWidth, maxNodes })` (already supports `viewBoxWidth >= 700` 3-column layout and `maxNodes` up to `16`) and `buildFlowCanvasSvg(concreteFlow, options)` — reuse without breaking existing `460px` defaults.
- `assets/panel.html` (`:7652-7854`) — Update `renderFlowCanvas`, `handleFlowNodeActivate`, and `handleFlowEdgeActivate` to pass `resolveWideCanvasFlowOptions()` (`{ viewBoxWidth, maxNodes }`) into `computeFlowCanvasLayout` and `buildFlowCanvasSvg`.
- `assets/panel.html` (`:8625-8759`, `:8781-9024`) — Call `syncWideCanvasAnchoredPane()` inside `renderCuratorDrawer`, `closeCuratorDrawer`, `renderExplainDrawer`, and `closeExplainDrawer` so `.has-anchored-pane` and `#wideCanvasAside` visibility stay synchronized.
- `assets/panel.html` (`:9345-9601`) — Update `openFocalStub`/`closeFocalStub`/`renderPanelState` to keep `#wideCanvasTitle` and shell state synced; replace `#btnExpandCanvas` click stub (`:9595-9600`) with `setWideCanvasExpanded(!uiState.wideCanvas.expanded)` + `keydown` (`Enter`/`Space`); wire `#wideShellExportHtmlBtn` inert guards; wire `window.addEventListener("resize", handleWideCanvasResize)`; extend `window` `Escape` handler (`:9504-9520`) with wide-shell dock fallback after focal-view close.
- `tests/wide-canvas.test.mjs` (new file) — Comprehensive Story 17.1 unit, static-contract, theme-parity, visuals-first, keyboard/a11y, inert-shortcut, and Branch (b) Option A fallback suite.

## Tasks & Acceptance

**Execution:**
- [x] **Task 1 — `assets/panel.html` (CSS):** Append `/* STORY 17.1 — wide-canvas-shell (DESIGN.md, Branch (b) Option A) */` using `var(--...)` custom properties exclusively (zero `#...` or `rgb()/rgba()` literals):
  - `.expand-canvas-btn[aria-pressed="true"]` (`background: var(--accent-soft); border-color: var(--accent-border); color: var(--text-primary);`) and `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`.
  - `.wide-canvas-shell` (transparent/unpadded wrapper when `data-wide-mode="false"`), `.wide-canvas-shell[data-wide-mode="true"]` (`background: var(--bg-app); border: 1px solid var(--border-strong); border-radius: var(--rounded-shell); padding: var(--space-3); display: flex; flex-direction: column; gap: var(--space-3);`), `.wide-canvas-shell-header` (`background: var(--bg-surface); border-bottom: 1px solid var(--border); padding: var(--space-2) var(--space-3); border-radius: var(--rounded-md); display: flex; align-items: center; justify-content: space-between; gap: var(--space-2);`), `.wide-canvas-title` (`margin: 0; font-size: 15px; font-weight: 700; line-height: 1.3; color: var(--text-primary);`), `.wide-export-btn.is-inert` (`opacity: 0.68; cursor: not-allowed; border: 1px solid var(--border); background: var(--bg-elevated); color: var(--text-secondary); border-radius: var(--rounded-sm); padding: 4px 10px; font-size: 11.5px; font-weight: 600;` + `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`).
  - `.wide-canvas-grid` (`display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); align-items: start;`), `.wide-canvas-primary` (`min-width: 0; display: flex; flex-direction: column; gap: var(--section-gap);`), `.wide-canvas-aside` (`min-width: 0; display: flex; flex-direction: column; gap: var(--space-3);`).
  - `@media (min-width: 740px)` rules for `.wide-canvas-shell[data-wide-mode="true"]` applying `padding: var(--canvas-padding); gap: var(--space-4);` (stacked `1fr`, `760px` viewBox).
  - `@media (min-width: 960px)` rules for `.wide-canvas-shell[data-wide-mode="true"].has-anchored-pane .wide-canvas-grid` applying `grid-template-columns: minmax(0, 62fr) minmax(0, 38fr); gap: var(--space-4);`.
  - Add `.wide-canvas-shell`, `.wide-canvas-shell-header`, `.wide-canvas-grid`, `.wide-canvas-aside`, `.wide-export-btn` to `@media (prefers-reduced-motion: reduce)` (`assets/panel.html:2955-3001`).
- [x] **Task 2 — `assets/panel.html` (DOM):**
  - Update `#btnExpandCanvas` (`assets/panel.html:3018-3020`) to add `aria-pressed="false"`, `aria-controls="wideCanvasShell"`, and `title="Toggle wide workspace canvas"` while preserving exact initial label `Expand Canvas ↗`.
  - Wrap `#calmFocalStage` contents (`assets/panel.html:3072-3516`) in `<div class="wide-canvas-shell" id="wideCanvasShell" data-wide-mode="false" data-layout-tier="docked">` containing:
    - `<div class="wide-canvas-shell-header" id="wideCanvasShellHeader" style="display: none;" hidden>` with `<h2 class="wide-canvas-title" id="wideCanvasTitle">Workspace canvas</h2>` and inert `<button class="wide-export-btn is-inert" id="wideShellExportHtmlBtn" type="button" aria-disabled="true" data-inert="true" title="Offline HTML export connects in Epic 17 Story 2" aria-label="Export Offline HTML (connects in Epic 17 Story 2)">Export Offline HTML</button>`.
    - `<div class="wide-canvas-grid" id="wideCanvasGrid">` splitting primary focal views (`#wideCanvasPrimary`) and drawers (`#wideCanvasAside` holding `#curatorDrawer` and `#explainDrawer`, initially `style="display: none;" hidden`).
- [x] **Task 3 — `assets/panel.html` (JS view-state, adaptive viewBox & wiring):**
  - Add pure, `vm`-extractable functions:
    - `resolveWideCanvasLayoutMode(expanded, viewportWidth)` (`< 740` → `sidebar-stacked` / `460` / `6`; `740..959` → `wide-stacked` / `760` / `16`; `>= 960` → `wide-split` / `760` / `16`; `!expanded` → `docked` / `460` / `6`).
    - `createWideCanvasViewState(initial)` returning a plain JSON-serializable object `{ expanded, focalView, notchId, selection: { filePath, nodeId }, activeEdgeId, openDrawer, drawerTarget, explainScope }`.
    - `captureWideCanvasViewState(stateSnapshot)` reading current `activeFocalView`, `inspectorView.notchId`, `inspectorView.selection`, `flowCanvas.activeEdgeId`, and open drawer (`curator` / `explain` / `null`).
    - `reduceWideCanvasViewState(state, action)` handling `promote`, `demote`, `toggle`, and `sync` purely while preserving notch, selection, and open drawer.
    - `applyWideCanvasViewState(viewState, targetUiState)` restoring the serializable state cleanly onto `uiState`.
  - Add DOM controllers: `getViewportWidth()`, `resolveWideCanvasFlowOptions()`, `syncWideCanvasAnchoredPane()`, `syncWideCanvasShellDom()`, `setWideCanvasExpanded(nextExpanded, options)`, and `handleWideCanvasResize()`.
  - Pass `resolveWideCanvasFlowOptions()` into `computeFlowCanvasLayout` and `buildFlowCanvasSvg` inside `renderFlowCanvas`, `handleFlowNodeActivate`, and `handleFlowEdgeActivate`.
  - Call `syncWideCanvasAnchoredPane()` when `#curatorDrawer` or `#explainDrawer` opens/closes, and call `syncWideCanvasShellDom()` in `renderPanelState`, `openFocalStub`, and `closeFocalStub`.
  - Wire `#btnExpandCanvas` (`click` + `Enter`/`Space`), `#wideShellExportHtmlBtn` inert guards (`click` + `Enter`/`Space`), `window.addEventListener("resize", handleWideCanvasResize)`, and `Escape` dock fallback returning focus to `#btnExpandCanvas`.
- [x] **Task 4 — `tests/wide-canvas.test.mjs`:**
  - Unit tests (`extractFunctionSource` in `vm`): view-state creation, JSON round-trip, promote/demote continuity across all notches/selections/drawers (`curator`, `explain`, `null`), invalid input normalization, `resolveWideCanvasLayoutMode` at `320`, `460`, `739`, `740`, `959`, `960`, `1280`, and `computeFlowCanvasLayout`/`buildFlowCanvasSvg` `460px` → `760px` swap unlocking 3-column layout and `> 6` nodes with zero pre-click prose.
  - Static contracts: `@media (min-width: 740px)` stacked `var(--canvas-padding)`, `@media (min-width: 960px)` `minmax(0, 62fr) minmax(0, 38fr)` split, `var(--rounded-shell)`, `15px`/`700`/`1.3` title, Dark & Light theme token parity with zero hex/`rgb()`/`rgba()` literals in Story 17.1 CSS, reduced-motion entries, zero `ui/request-display-mode` and zero `ui/notifications/size-changed` claims in `assets/panel.html`, C1 CSP & C3 jargon cleanliness.
  - Interactive DOM/a11y tests: promote/demote via click and `Enter`/`Space` preserving notch/selection/open drawer; dynamic viewport resize `380` → `800` → `1040` swapping `460` → `760` SVG viewBox and `data-layout-tier`; visuals-first check (`.wide-canvas-aside` hidden & no `.has-anchored-pane` until drawer opens); inert `#wideShellExportHtmlBtn` (zero export RPCs on click/`Enter`/`Space`, tooltip intact); `Escape` priority order and focus return to `#btnExpandCanvas`.

**Acceptance Criteria:**
- Given any focal view, active zoom notch (`Plain Why` / `Concrete Flow` / `Exact Code`), selected node/file, and open drawer (`curator-drawer` or `explain-drawer`), when the user toggles `Expand Canvas ↗` and `Dock to Sidebar` (via click or `Enter`/`Space`), then `#btnExpandCanvas` label, `aria-pressed`, and `#wideCanvasShell` `data-wide-mode` toggle while active notch, selection, and open drawer survive unchanged with zero host/MCP RPCs.
- Given `#wideCanvasShell` expanded at `320–460px`, `740–959px`, and `>= 960px`, when layout and `flow-canvas` render, then `320–460px` stacks with a `460px` viewBox (`<= 6` nodes), `740–959px` stacks with `24px` padding and a `760px` viewBox (`<= 16` nodes), `>= 960px` renders the `~62/38` split when a drawer is open, and zero prose overlays appear in `flow-canvas` or the right rail before click.
- Given `#wideShellExportHtmlBtn` inside `#wideCanvasShellHeader`, when inspected or activated via click, `Enter`, or `Space`, then it remains inert-with-tooltip (`aria-disabled="true"`, `data-inert="true"`), issues zero `vibe_debrief_export_html` RPCs, and preserves active selection.
- Given `assets/panel.html`, when checked statically and at runtime, then zero `ui/request-display-mode` or `ui/notifications/size-changed` main-stage promotion calls/claims exist, both Dark HUD and Field Desk Light tokens resolve cleanly with zero hardcoded color literals in Story 17.1 CSS, and `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` all pass with zero C1/C3 lint violations.

## Implementation Notes

- Delivered Branch (b) Option A adaptive `#wideCanvasShell` in `assets/panel.html` (CSS tokens/breakpoints `740px` stacked / `960px` `62fr/38fr` split, DOM wrapper + inert `#wideShellExportHtmlBtn`, pure serializable view-state helpers, adaptive `460px`→`760px` `flow-canvas` viewBox swap, drawer anchored-pane sync, `resize` listener, and `Escape` dock precedence) and `tests/wide-canvas.test.mjs`.

## Plan Change Log

- **2026-12-02:** Upgraded plan from `draft` to `ready-for-dev` after verifying working-tree line citations in `assets/panel.html`, `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/cockpit-e2e.test.mjs`, `tests/panel-shell-lint.test.mjs`, `ux-vibecompass-v1/DESIGN.md`, `ux-vibecompass-v1/EXPERIENCE.md`, and running full baseline verification (`726` tests, `0` failures; version sync & repo validation green). Added explicit `warnings` for the Story 16.2 no-hardcoded-color CSS slice rule (`tests/theme-parity.test.mjs:2173-2179`) and initial `#btnExpandCanvas` text assertions (`panel-a11y:1263`, `cockpit-e2e:602`).

## Review Triage Log

## Design Notes

- Keep `#wideCanvasShell` visually transparent when `expanded === false` (`data-wide-mode="false"`, header hidden, no shell border/radius/`24px` padding, `.wide-canvas-aside` hidden when no drawer is open) so docked `320–460px` HUD geometry matches Epic 13–16 tests pixel-for-pixel.
- Toggle `.has-anchored-pane` explicitly via JS (`syncWideCanvasAnchoredPane`) when `#curatorDrawer` or `#explainDrawer` opens/closes instead of relying on CSS `:has()`, keeping headless DOM tests (`createPanelDomEnvironment`) and all webview renderers deterministic.
- Resolve `viewportWidth` safely via `typeof window !== "undefined" && Number.isFinite(Number(window.innerWidth)) && Number(window.innerWidth) > 0 ? Number(window.innerWidth) : 460` so headless environments that do not set `window.innerWidth` default predictably to sidebar width (`460px`), while tests can set `window.innerWidth` and dispatch `"resize"` to verify `740px` and `960px` transitions.
- Reuse the serializable `wideCanvasViewState` shape cleanly so Story 17.2's offline HTML export mirror can consume the exact same notch/selection/drawer state without schema translation.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` — expected: exit `0`, zero failures across all existing suites plus new `tests/wide-canvas.test.mjs` (unit view-state continuity, breakpoint & `460`→`760` viewBox contracts, theme parity, visuals-first, keyboard/inert shortcut, zero fabricated promotion RPCs, jargon lint).
- `node scripts/check-version-sync.mjs` — expected: exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` — expected: exit `0` (plugin JSON, script syntax, and inline panel `<script>` parseable).
