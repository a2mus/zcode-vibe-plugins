---
title: 'Standalone offline HTML export parity'
type: feature
ticket: 2
story: '17.2'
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
covers: [R2, FR-4, C1, C3, C6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/epic-wide-canvas-export.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/tickets/story-wide-on-demand-canvas-with-expansion-continuity-plan.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'assets/panel.html'
  - 'tests/export-parity.test.mjs'
  - 'tests/debrief-engine.test.mjs'
  - 'tests/theme-parity.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
  - 'tests/panel-a11y.test.mjs'
  - 'tests/wide-canvas.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Epic 15-16, Spike 17.3, and Story 17.1 changes across assets/panel.html, scripts/, tests/, and _bmad-output/, plus sibling ../bmad-companion/ edits). Line citations reflect the working tree observed on 2026-12-02; do not revert or disturb uncommitted work.'
  - 'tests/export-parity.test.mjs:756-764 slices from styleBlock.lastIndexOf("@media (prefers-color-scheme: light)") and asserts that the trailing light-mode block contains .sym, .wait-badge.none, .wait-badge.blocked, .wait-badge.choice, .wait-badge.action, and .wait-badge.reply. Place any new light-mode overrides inside that existing trailing @media (prefers-color-scheme: light) block (scripts/debrief-engine.mjs:2475-2500) rather than appending a second trailing media block.'
  - 'tests/debrief-engine.test.mjs:1325-1332 scans the export inline <script> for hardcoded dark-only hex/rgba literals (DARK_ONLY, #070b12, rgba(56,189,248)). Keep all new export inline JS free of hardcoded color literals — resolve SVG/canvas colors from getComputedStyle(document.documentElement) or CSS var(--...) classes.'
  - 'tests/theme-parity.test.mjs:2173-2179 and tests/wide-canvas.test.mjs:745-750 forbid ANY hex (#...) or rgb()/rgba() literals in assets/panel.html CSS placed after Story 16.2 / Story 17.1 markers. Any new panel CSS for active export buttons MUST use var(--...) tokens exclusively.'
  - 'Three existing test suites assert the temporary Story 13.1 / 17.1 inert placeholder state for #gearExportHtmlBtn and #wideShellExportHtmlBtn (tests/cockpit-e2e.test.mjs:636-655, tests/panel-a11y.test.mjs:1293-1312, tests/wide-canvas.test.mjs:710-713 and :894-916). Story 17.2 intentionally replaces those inert-placeholder assertions with live wired end-to-end export assertions.'
  - 'Keep ALL Story 6.6 and Story 7.3 export DOM IDs, 5-grammar 460px #diagramSvg, X-Ray toggle (#btnXrayToggle), microBlocks, Stage 2 fallback (#stage2Popout), and var DATA = keys intact so existing export-parity and debrief-engine suites stay 100% green.'
deferred:
  - 'Epic 18 cross-epic release verification and Done-when check 2 smoke checklist (consumes Story 17.2 export artifact and both wired triggers).'
  - 'Post-v1 500+ file scaling of wide flow maps and offline HTML exports (PRD post-v1 backlog).'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Today, `generateStandaloneHtmlArtifact` (`scripts/debrief-engine.mjs:2102-3322`) still renders the legacy `max-width: 960px` Cockpit export without the VibeCompass v1 wide-canvas spatial split (`max-width: 1080px`), local 3-Notch Zoom Dial (`Plain Why` | `Concrete Flow` | `Exact Code`), wide interactive `flow-canvas`, `code-proof-pane` with `<file>:<line>` copy/scroll-to-snippet anchors, Epic 15 `study-guide-grid` concept cards (`Already know this` local toggle), or optional local feedback notes + copy-prompt-back-to-ZCode. Meanwhile, BOTH UI export triggers in `assets/panel.html` — `#gearExportHtmlBtn` (`:3187-3197`, settings popover) and `#wideShellExportHtmlBtn` (`:3213-3221`, wide-canvas shell) — are still inert placeholders (`aria-disabled="true"`, `data-inert="true"`), and `saveStandaloneHtmlArtifact` (`scripts/debrief-engine.mjs:3324-3333`) does not normalize unwritable-destination errors into an exact-path message for the panel's failure-path `status-toast`.

**Approach:** Extend the offline HTML export engine, MCP export tool, and panel UI triggers end to end while preserving every Story 6.6 / Story 7.3 / Wave-2 escaping and theme invariant:
1. **Engine (`scripts/debrief-engine.mjs`):** Upgrade `generateStandaloneHtmlArtifact(panelState, options)` to `max-width: 1080px` and embed the VibeCompass Wide-Stage Brief (`#vcWideBrief`, mirroring Story 17.1's `>= 960px` `~62/38` split) powered by `panelState.changeInspector`, `panelState.studyGuide`, `panelState.repoOverview`, and optional `options.viewState`:
   - Working client-side 3-Notch Zoom Dial (`Plain Why` | `Concrete Flow` | `Exact Code`, click + `ArrowLeft`/`ArrowRight`/`Home`/`End`), preserving selected node/file across notches.
   - Visuals-first wide `flow-canvas` (`760px` viewBox, up to 16 nodes, numbered edges, click + `Enter`/`Space` inspection — zero prose overlay before click).
   - Focused `code-proof-pane` and clickable `<file>:<line>` anchors across bullets, flow inspector, code hunks, and Study Guide cards that copy `<file>:<line>` (when clipboard is available) and scroll to the matching code snippet in-browser (`scrollIntoView`), confirming via an offline local status toast.
   - Repo-anchored `study-guide-grid` (`panelState.studyGuide` from Epic 15.1) with working local `Already know this` card collapse/restore (`aria-pressed`, zero persistence/RPC).
   - Anchored right rail with node/file inspector + optional local feedback note textarea & `Copy prompt for ZCode` button + explicit read-only notice of the Story 17.2 ZCode-only boundary (`vibe_debrief_confirm_lesson`, live disk freshness refresh, live `explain-drawer` AI queries, and `.zcode/` writes require live ZCode).
   - Complete `DESIGN.md` Night-Watch Dark (`:root`) & Field Desk Light (`@media (prefers-color-scheme: light)`) token parity, zero external URLs/scripts/fonts/stylesheets (`C1`), `escapeHtml()` on all dynamic interpolation, `<` escaped as `\u003c` inside `var DATA =`, and zero hardcoded dark-only colors in inline `<script>`.
   - Harden `saveStandaloneHtmlArtifact(workspaceRoot, panelState, options)` so unwritable `ZCODE_VISUALIZATION_DIR` / destination errors throw an `Error` containing the exact destination path.
2. **MCP Server (`scripts/mcp-server.mjs`):** Extend `vibe_debrief_export_html` `inputSchema` and handler (`:852-878`, `:1426-1446`) to accept optional `viewState` (Story 17.1's serializable view-state shape) and forward it cleanly to `saveStandaloneHtmlArtifact`, while letting exact-path write errors propagate as `{ isError: true, content: [{ type: "text", text: err.message }] }` (`:1723-1733`).
3. **Panel UI (`assets/panel.html`):** Wire BOTH `#gearExportHtmlBtn` (settings popover) and `#wideShellExportHtmlBtn` (wide-canvas shell) end to end via a shared `exportOfflineHtml(triggerId)` handler: remove inert attributes/classes, call `vibe_debrief_export_html` with `captureWideCanvasViewState()`, close the settings popover when triggered from `#gearExportHtmlBtn`, show `Exported HTML — <fileName>` (`toast-ok`) on success or the exact path error (`toast-risk`) on failure, and preserve the active canvas selection (`focalView`, `notchId`, `selection`, `expanded`, open drawer) across both success and failure.
4. **Tests (`tests/export-parity.test.mjs`, `tests/cockpit-e2e.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/wide-canvas.test.mjs`):** Extend `tests/export-parity.test.mjs` with Story 17.2 offline-parity, theme, escaping, script-parseability, failure-path toast, and dual-trigger e2e tests; update the three inert-placeholder assertions in `cockpit-e2e`, `panel-a11y`, and `wide-canvas` to assert the live wired triggers.

## Boundaries & Constraints

**Always:**
- **Wide-stage browser brief parity (`epic-wide-canvas-export.md:30, 63`, `EXPERIENCE.md:20, 133, 178`):**
  - Primary container `.wrap` uses `max-width: 1080px` with `.vc-wide-grid` rendering a `~62/38` (`minmax(0, 62fr) minmax(0, 38fr)`) spatial split at `>= 960px` and clean single-column stack below `960px`.
  - Story 17.2 handoff boundary is honored explicitly:
    - **Local offline-browser actions (work client-side, zero network/RPC):** 3-notch `zoom-dial` switching (`Plain Why` / `Concrete Flow` / `Exact Code`), interactive `flow-canvas` node/edge inspection, `code-proof-pane` & `study-guide-grid` toggles including local `Already know this` state, `<file>:<line>` copy/scroll-to-snippet anchors, and optional local feedback notes + `Copy prompt for ZCode`.
    - **Live ZCode-only actions (clearly labeled as ZCode-only, never faked offline):** `vibe_debrief_confirm_lesson`, live `vibe_debrief_get_state` disk freshness refresh, live `explain-drawer` AI queries, and persistent `.zcode/` state mutations.
- **Zero external requests & strict CSP/escaping discipline (`C1`, `AGENTS.md`):**
  - Zero `http://` or `https://` URLs, zero `<script src=...>`, zero `<link ...>`, zero `fetch(`, zero `XMLHttpRequest`, zero `sendBeacon`, zero `eval(`, zero `new Function`, zero inline `on*=` attributes.
  - Every dynamic string interpolated into HTML/SVG markup passes through `escapeHtml()` (server-side) or `esc()` (client-side); `payloadJson` escapes every `<` as `\u003c`.
  - Inline `<script>` in the generated artifact parses cleanly with `new vm.Script(scriptSource)` and runs in a network-free `node:vm` sandbox.
- **Dual-theme parity (`DESIGN.md` Night-Watch Dark & Field Desk Light):**
  - Embed complete `DESIGN.md` Dark HUD tokens in `:root` and Field Desk Light tokens in `@media (prefers-color-scheme: light) { :root { ... } }` (including `--fresh`, `--fresh-soft`, `--fresh-stroke`, `--stale`, `--stale-soft`, `--stale-stroke`, `--guide`, `--guide-soft`, `--guide-border`, `--text-on-accent`, `--rounded-*`, `--canvas-padding`, `--card-padding`).
  - Keep the existing trailing `@media (prefers-color-scheme: light)` semantic wash block (`scripts/debrief-engine.mjs:2475-2500`) as the final `@media (prefers-color-scheme: light)` block in `<style>` so `tests/export-parity.test.mjs:756-764` remains green.
  - Keep inline `<script>` free of hardcoded dark-only color literals (`tests/debrief-engine.test.mjs:1325-1332`).
- **Artifact destination & failure-path resilience (`C6`, `EXPERIENCE.md:179`, `AGENTS.md`):**
  - Honor `ZCODE_VISUALIZATION_DIR`; default to `<workspaceRoot>/.zcode/vibe-debrief-artifacts/vibe-debrief-<timestamp>.html` (never committed).
  - Unwritable destination throws an error naming the exact target path; `assets/panel.html` surfaces `status-toast` (`toast-risk`) with that exact path error and preserves active canvas selection (`focalView`, `notchId`, `selection`, `expanded`, open drawer).
- **Both export triggers wired end to end (`tickets.toml:33-34`):**
  - `#gearExportHtmlBtn` (settings popover) and `#wideShellExportHtmlBtn` (wide-canvas shell) both invoke `vibe_debrief_export_html` on click, `Enter`, and `Space`, write the artifact under `ZCODE_VISUALIZATION_DIR`, and surface the `Exported HTML` confirmation toast (`toast-ok`) or exact path-error toast (`toast-risk`).
- **Plain copy & panel token discipline (`C3`, `tests/theme-parity.test.mjs`):**
  - New VibeCompass wide-brief headings/labels and panel export button/toast copy contain zero banned jargon (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `FlowDiff`, `Diff`, persona names/badges).
  - Any CSS added in `assets/panel.html` uses `var(--...)` custom properties exclusively (zero `#...` or `rgb()/rgba()` literals).

**Never:**
- Never break backward compatibility with existing Story 6.6 (`#btnXrayToggle`, 5-grammar `460px` `#diagramSvg`, `#choiceGrid`, `#proofPillRow`, `#waitingChipsRow`, `#explainerScenePills`, `#sceneCanvas`, `#microBlockUnclear`) or Story 7.3 (`#stage2Popout`, `#missingBanner`, `#btnInstallPluginExport`, `#stage2TelemetryPill`) export contracts.
- Never commit exported `.html` artifacts or `.zcode/` files into the repository; tests must write only to disposable temp directories (`mkdtempSync` / `createTempWorkspace`).
- Never emit `ui/message` or fabricated `ui/request-display-mode` / `ui/notifications/size-changed` frames from `assets/panel.html` or the offline export.
- Never add `package.json`, external npm packages, or new MCP tools.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Wide-stage offline HTML brief | `panelState` with `changeInspector`, `studyGuide`, `repoOverview`, `viewState: { notchId: "concrete-flow", selection: { filePath: "src/a.mjs", nodeId: "n1" } }` | `.wrap` has `max-width: 1080px`; `#vcWideBrief` renders `>= 960px` `62fr/38fr` split, 3-notch `#vcZoomDial` starting on `Concrete Flow`, `760px` `#vcFlowCanvasSvg`, `#vcCodeProofPane`, `#vcStudyGuideSection`, and right-rail `#vcNodeDetailCard` + `#vcLocalFeedbackCard` | Missing `changeInspector` or `studyGuide` falls back cleanly to synthesized/empty plain-language sections without throwing |
| Local 3-notch Zoom Dial | Click or `ArrowRight`/`ArrowLeft`/`Home`/`End` on `#vcZoomDial` offline | Switches active notch (`Plain Why` ↔ `Concrete Flow` ↔ `Exact Code`), updates `aria-checked` and `tabindex`, shows matching notch panel, preserves selected `filePath`/`nodeId` | Unknown `viewState.notchId` normalizes to `"plain-why"` |
| Interactive wide `flow-canvas` | Click or `Enter`/`Space` on a `.vc-flow-node` or `.vc-flow-edge` in `#vcFlowCanvasSvg` | Highlights active node/edge (`aria-pressed="true"`), updates `#vcNodeDetailCard` with role, connections, and clickable `<file>:<line>` anchor; zero prose overlay before click | Empty nodes array renders clean empty-state note without throwing |
| `<file>:<line>` copy & scroll-to-snippet | Click or `Enter`/`Space` on any `.vc-file-link[data-file-ref]` in bullets, inspector, code proof, or study guide | Switches to `Exact Code` notch if needed, scrolls matching `#vcSnippet_<id>` into view (`scrollIntoView`), attempts `navigator.clipboard.writeText(ref)`, updates `#vcOfflineToast` | Missing clipboard API or missing snippet falls back cleanly to local toast showing the exact `<file>:<line>` ref |
| Study Guide & local `Already know this` | `studyGuide.cards` with 2+ cards; click `.vc-mute-btn` on card 0 | Collapses card 0 into muted single-line reference pill (`aria-pressed="true"`, `.is-muted`), restores on second click; zero network/storage RPCs | Empty `studyGuide.cards` renders `"No multi-file patterns detected yet — cards appear automatically as your codebase grows."` |
| Local feedback note & ZCode-only boundary | Type note in `#vcLocalNoteInput`, click `#vcCopyPromptBtn` | Builds plain follow-up prompt referencing active file/node + note, copies to clipboard if available, renders prompt in `#vcPromptPreview`, and shows `#vcOfflineToast`; `#vcZcodeOnlyNote` explicitly lists ZCode-only writes | Empty note still builds a valid prompt from active file/node selection |
| Hostile XSS input escaping | `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>` in `changeInspector` bullets/nodes/hunks, `studyGuide` cards, `repoOverview`, `viewState` | `var DATA =` contains zero raw `<` characters (escaped as `\u003c`); zero unescaped `<script>`/`<img>` tags in static HTML or client-rendered DOM/SVG | `JSON.parse` of embedded `DATA` succeeds and renders safely escaped text |
| Theme parity (`prefers-color-scheme`) | Open artifact in dark mode, then flip `prefers-color-scheme: light` at runtime | Both palettes embed full `DESIGN.md` tokens passing WCAG AA; SVG & Canvas re-render immediately with Field Desk Light tokens and zero dark-only leaks | Missing `matchMedia` or `getComputedStyle` keeps CSS var styling intact without throwing |
| Settings popover trigger (`#gearExportHtmlBtn`) | Open `⚙` popover, activate `#gearExportHtmlBtn` (click, `Enter`, or `Space`) with `ZCODE_VISUALIZATION_DIR` set | Calls `vibe_debrief_export_html` with `viewState`, writes `.html` file inside `ZCODE_VISUALIZATION_DIR`, closes `#settingsPopover`, shows `Exported HTML` `toast-ok`, preserves active canvas selection | Re-enables button in `finally`; concurrent clicks ignored while `exportInFlight` |
| Wide-shell shortcut (`#wideShellExportHtmlBtn`) | Expand wide canvas, select `Concrete Flow` + node `n1`, activate `#wideShellExportHtmlBtn` (click, `Enter`, or `Space`) | Calls `vibe_debrief_export_html` with `viewState`, writes `.html` file inside `ZCODE_VISUALIZATION_DIR`, shows `Exported HTML` `toast-ok`, keeps wide shell expanded and `n1` selected | Re-enables button in `finally`; zero unsolicited `ui/message` frames |
| Unwritable export destination | Set `ZCODE_VISUALIZATION_DIR` to an existing regular file path (unwritable as directory) and trigger export from either button | `saveStandaloneHtmlArtifact` throws error containing the exact unwritable path; MCP returns `isError: true`; panel shows `toast-risk` with the exact path error and preserves `expanded`, `focalView`, `notchId`, and selected `filePath`/`nodeId` | Never clears active canvas selection or crashes panel state |

</frozen-after-approval>

## Code Map

Baseline verified on 2026-12-02 against working tree on top of HEAD `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`:
- `node --test "tests/*.test.mjs"` → exit `0` (`739` tests across `133` suites: `737` pass, `0` fail, `2` platform-skipped, `0` todo).
- `node scripts/check-version-sync.mjs` → exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` → exit `0` (`bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated).

Files to modify:
- `scripts/debrief-engine.mjs` (`:2102-3333`) —
  - `generateStandaloneHtmlArtifact(panelState, options = {})` (`:2102-3322`):
    - Normalize optional `options.viewState` (`expanded`, `focalView`, `notchId`, `selection`, `activeEdgeId`), `panelState.changeInspector`, `panelState.studyGuide`, and `panelState.repoOverview`.
    - Extend `payloadJson` (`:2133-2138`) with `repoOverview`, `changeInspector`, `studyGuide`, and `viewState` (preserving `diagram`, `scenes`, `touchedFiles`, `waiting` and `.replace(/</g, "\\u003c")`).
    - Expand `:root` and `@media (prefers-color-scheme: light) { :root { ... } }` (`:2321-2350`) with the full `DESIGN.md` token set (`--fresh`, `--fresh-soft`, `--fresh-stroke`, `--stale`, `--stale-soft`, `--stale-stroke`, `--guide`, `--guide-soft`, `--guide-border`, `--text-on-accent`, `--rounded-xs`..`--rounded-full`, `--canvas-padding`, `--card-padding`).
    - Update `.wrap` (`:2357`) from `max-width: 960px` to `max-width: 1080px` and add `.vc-wide-shell` / `.vc-wide-grid` (`>= 960px` `minmax(0, 62fr) minmax(0, 38fr)`), `.vc-zoom-dial`, `.vc-flow-canvas`, `.vc-code-proof`, `.vc-file-link`, `.vc-study-guide-grid`, `.vc-concept-card`, `.vc-feedback-card`, and `.vc-offline-toast` styles BEFORE the trailing `@media (prefers-color-scheme: light)` block (`:2475-2500`), adding any light-mode ink overrides inside that existing trailing block.
    - Render `#vcWideBrief` inside `.wrap` (with `#vcZoomDial`, `#vcNotchPlainWhy`, `#vcNotchConcreteFlow`, `#vcNotchExactCode`, `#vcFlowCanvasSvg`, `#vcCodeProofPane`, `#vcNodeDetailCard`, `#vcLocalFeedbackCard`, `#vcLocalNoteInput`, `#vcCopyPromptBtn`, `#vcPromptPreview`, `#vcZcodeOnlyNote`, `#vcStudyGuideSection`, `#vcOfflineToast`), preserving all Story 6.6 & Story 7.3 markup below it.
    - Extend the inline `<script>` (`:2606-3319`) with ES5-compatible, zero-hardcoded-color client logic for: local 3-notch `zoom-dial` switching (click + `ArrowLeft`/`ArrowRight`/`Home`/`End`), `760px` wide `flow-canvas` rendering & keyboard/click node/edge inspection, `<file>:<line>` copy + scroll-to-snippet navigation, `study-guide-grid` local `Already know this` toggle, local feedback note + `Copy prompt for ZCode`, and `prefers-color-scheme` re-render hookup.
  - `saveStandaloneHtmlArtifact(workspaceRoot, panelState, options = {})` (`:3324-3333`):
    - Wrap `mkdirSync` / `writeFileSync` in `try/catch` and rethrow `new Error(\`Export failed: cannot write HTML artifact to \${targetPath} (\${err?.code || err?.message || "write error"})\`)` so the exact destination path is always surfaced on unwritable targets.
- `scripts/mcp-server.mjs` (`:852-878`, `:1426-1446`) —
  - Add optional `viewState` object property to `vibe_debrief_export_html` `inputSchema.properties` (allowing `{ expanded, focalView, notchId, selection, activeEdgeId, openDrawer }` while keeping `additionalProperties: false` at top level).
  - Pass `viewState: args.viewState && typeof args.viewState === "object" ? args.viewState : null` inside `exportOptions` to `saveStandaloneHtmlArtifact(workspaceRoot, panelState, exportOptions)`.
- `assets/panel.html` (`:3027`, `:3187-3197`, `:3213-3221`, `:10101-10140`) —
  - Remove `is-inert`, `aria-disabled="true"`, `data-inert="true"` from `#gearExportHtmlBtn` (`:3187-3197`) and `#wideShellExportHtmlBtn` (`:3213-3221`); update `title` to `"Save a standalone offline HTML brief"` and `aria-label` to `"Export Offline HTML"`.
  - Add active `.wide-export-btn` styling (`cursor: pointer; opacity: 1;` + hover using `var(--accent-soft)` / `var(--accent-border)` / `var(--text-primary)` and `[disabled]` / `[aria-busy="true"]` state) strictly using `var(--...)` custom properties.
  - Replace the inert guards (`:10101-10139`) with a shared `exportOfflineHtml(triggerId)` async handler calling `callServerTool("vibe_debrief_export_html", { viewState: captureWideCanvasViewState() })`: closes `#settingsPopover` when triggered from `#gearExportHtmlBtn`, shows `showToast("Exported HTML — " + fileName, "ok")` on success or `showToast(err.message, "risk")` on error, and preserves active canvas selection (`expanded`, `focalView`, `notchId`, `selection`, open drawer) in all cases.
- `tests/export-parity.test.mjs` —
  - Extend with a `describe("Story 17.2 — Standalone offline HTML export parity & wired triggers", ...)` suite covering: zero external URLs/scripts/links/network APIs, both `DESIGN.md` dark/light token sets + runtime `prefers-color-scheme` flip, escaping regression on hostile `changeInspector`/`studyGuide`/`repoOverview`/`viewState` payloads, `vm.Script` inline script parseability, `max-width: 1080px` & `>= 960px` `62/38` split CSS, local 3-notch `zoom-dial`, interactive `760px` `flow-canvas`, `code-proof-pane` + `<file>:<line>` copy/scroll-to-snippet, `study-guide-grid` + local `Already know this` toggle, local feedback note + `Copy prompt for ZCode` + ZCode-only boundary note, unwritable `ZCODE_VISUALIZATION_DIR` exact-path error toast keeping active selection, and e2e-style harness cases activating BOTH `#gearExportHtmlBtn` and `#wideShellExportHtmlBtn` verifying the artifact exists on disk under `ZCODE_VISUALIZATION_DIR` + confirmation toast.
- `tests/cockpit-e2e.test.mjs` (`:636-655`), `tests/panel-a11y.test.mjs` (`:1293-1312`), `tests/wide-canvas.test.mjs` (`:710-713`, `:894-916`) —
  - Update the Story 13.1 / 17.1 inert-placeholder tests for `#gearExportHtmlBtn` and `#wideShellExportHtmlBtn` to assert the live wired Story 17.2 behavior (active button attributes, `vibe_debrief_export_html` RPC invocation on click/`Enter`/`Space`, confirmation toast, and selection preservation).

## Tasks & Acceptance

**Execution:**
- [x] **Task 1 — `scripts/debrief-engine.mjs` (Tokens, Wide-Split Layout & Escaped Payload):**
  - Extend `generateStandaloneHtmlArtifact(panelState, options = {})` to normalize `options.viewState`, `panelState.changeInspector`, `panelState.studyGuide`, and `panelState.repoOverview`, and include them in `payloadJson` with `.replace(/</g, "\\u003c")` while preserving `diagram`, `scenes`, `touchedFiles`, and `waiting`.
  - Expand `:root` and `@media (prefers-color-scheme: light) { :root { ... } }` with the full `DESIGN.md` token set (`--fresh*`, `--stale*`, `--guide*`, `--text-on-accent`, `--rounded-*`, `--canvas-padding`, `--card-padding`).
  - Update `.wrap` to `max-width: 1080px`, add VibeCompass wide-brief CSS (`.vc-wide-shell`, `.vc-wide-grid` `62fr/38fr` at `@media (min-width: 960px)`, `.vc-zoom-dial`, `.vc-flow-canvas`, `.vc-code-proof`, `.vc-file-link`, `.vc-study-guide-grid`, `.vc-concept-card`, `.vc-feedback-card`, `.vc-offline-toast`) BEFORE the trailing `@media (prefers-color-scheme: light)` wash block (`:2475-2500`), and place any light-mode ink overrides inside that existing trailing block.
  - Harden `saveStandaloneHtmlArtifact` (`:3324-3333`) so unwritable destination errors always include the exact destination path (`outDir` / `filePath`).
- [x] **Task 2 — `scripts/debrief-engine.mjs` (Offline Wide Brief Markup & Client-Side Interactivity):**
  - Render `#vcWideBrief` inside `.wrap` with `escapeHtml()` on every dynamic string: header (repo/branch, freshness pill, offline snapshot badge), 3-notch `#vcZoomDial` (`role="radiogroup"`), primary left pane (`#vcNotchPanelPlainWhy`, `#vcNotchPanelConcreteFlow` with `760px` `#vcFlowCanvasSvg`, `#vcNotchPanelExactCode` with `#vcCodeProofPane` and `#vcSnippet_*` anchors), right anchored rail (`#vcNodeDetailCard`, `#vcLocalFeedbackCard` with `#vcLocalNoteInput`, `#vcCopyPromptBtn`, `#vcPromptPreview`, and `#vcZcodeOnlyNote`), `#vcStudyGuideSection` (`.vc-study-guide-grid` with `.vc-concept-card` and local `.vc-mute-btn` `Already know this` toggles), and `#vcOfflineToast` (`role="status" aria-live="polite"`).
  - Keep all Story 6.6 & Story 7.3 sections intact below `#vcWideBrief` so existing export-parity and debrief-engine suites stay green.
  - Extend the inline `<script>` (zero hardcoded dark-only color literals, zero `fetch`/XHR/`eval`/`new Function`/inline `on*=`) to wire: `zoom-dial` click + `ArrowLeft`/`ArrowRight`/`Home`/`End`; `760px` `flow-canvas` SVG render + click/`Enter`/`Space` node & edge inspection; `<file>:<line>` copy + switch-to-Exact-Code + `scrollIntoView`; `Already know this` local card collapse/restore; local feedback note + `Copy prompt for ZCode`; and `prefers-color-scheme` re-render.
- [x] **Task 3 — `scripts/mcp-server.mjs` (`vibe_debrief_export_html` `viewState` Plumbing):**
  - Add optional `viewState` object schema to `vibe_debrief_export_html` (`:852-878`) and forward sanitized `viewState` into `saveStandaloneHtmlArtifact(workspaceRoot, panelState, exportOptions)` (`:1426-1446`).
  - Confirm unwritable-destination errors propagate cleanly through `handleToolCall` catch (`:1723-1733`) as `{ isError: true, content: [{ type: "text", text: err.message }] }`.
- [x] **Task 4 — `assets/panel.html` (Wire Both Export Triggers End-to-End):**
  - Remove `is-inert`, `aria-disabled="true"`, and `data-inert="true"` from `#gearExportHtmlBtn` (`:3187-3197`) and `#wideShellExportHtmlBtn` (`:3213-3221`), updating their `title` and `aria-label` to plain copy (`Save a standalone offline HTML brief` / `Export Offline HTML`).
  - Update `.wide-export-btn` CSS using `var(--...)` custom properties exclusively (zero hex or `rgb()/rgba()` literals).
  - Implement `exportOfflineHtml(triggerId)` and bind both `#gearExportHtmlBtn` and `#wideShellExportHtmlBtn` on `click` and `keydown` (`Enter`/`Space` with `preventDefault()`): call `vibe_debrief_export_html` with `{ viewState: captureWideCanvasViewState() }`, close `#settingsPopover` when triggered from `#gearExportHtmlBtn`, show `Exported HTML — <fileName>` (`toast-ok`) on success or the exact path error (`toast-risk`) on failure, and keep active canvas selection (`expanded`, `focalView`, `notchId`, `selection`, open drawer) untouched.
- [x] **Task 5 — `tests/export-parity.test.mjs` (Extend Story 17.2 Parity, Failure-Path & Dual-Trigger E2E Suite):**
  - Add Story 17.2 unit + offline-DOM + e2e-style tests asserting:
    - Zero external URLs, scripts, fonts, stylesheets, `fetch`, XHR, `sendBeacon`, `eval`, `new Function`, or inline `on*=`.
    - Both Night-Watch Dark and Field Desk Light `DESIGN.md` token sets present, WCAG AA compliant, and runtime `prefers-color-scheme` flip updates SVG/Canvas without dark-only leaks.
    - Hostile XSS payloads across `changeInspector`, `studyGuide`, `repoOverview`, and `viewState` remain escaped (`escapeHtml()` + `\u003c` in `var DATA =`).
    - Inline script parses via `new vm.Script(scriptSource)` and runs locally offline: `max-width: 1080px` & `62/38` wide split CSS, 3-notch `zoom-dial` click & keyboard, `760px` interactive `flow-canvas`, `code-proof-pane`, `<file>:<line>` copy/scroll-to-snippet, `study-guide-grid` + local `Already know this` toggle, local feedback note + `Copy prompt for ZCode`, and explicit ZCode-only boundary note.
    - Unwritable `ZCODE_VISUALIZATION_DIR` returns exact-path error, triggers `toast-risk` with the exact path, and preserves active canvas selection (`expanded`, `focalView`, `notchId`, `selectedNodeId`, `selectedFilePath`).
    - E2E-style harness activates BOTH `#gearExportHtmlBtn` (settings popover) AND `#wideShellExportHtmlBtn` (wide-canvas shell), verifies the exported `.html` file exists on disk under the honored `ZCODE_VISUALIZATION_DIR`, and asserts the `Exported HTML` confirmation toast.
- [x] **Task 6 — Update Legacy Inert-Placeholder Tests & Run Full Verification Gate:**
  - Update `tests/cockpit-e2e.test.mjs:636-655`, `tests/panel-a11y.test.mjs:1293-1312`, and `tests/wide-canvas.test.mjs:710-713, 894-916` to assert the wired Story 17.2 controls instead of the temporary Story 13.1/17.1 inert placeholders.
  - Run `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` and confirm all pass with exit `0`.

**Acceptance Criteria:**
- Given a `panelState` with `changeInspector`, `studyGuide`, `repoOverview`, and optional `viewState`, when `generateStandaloneHtmlArtifact` renders the offline HTML, then it has `max-width: 1080px`, `>= 960px` `62/38` wide split, zero external URLs/scripts/links/network APIs (`C1`), both `DESIGN.md` Dark & Light token sets via `prefers-color-scheme`, strict `escapeHtml()` + `\u003c` escaping on hostile payloads, a parseable inline `<script>`, and working local interactions (3-notch `zoom-dial`, `760px` `flow-canvas`, `code-proof-pane`, `<file>:<line>` copy/scroll-to-snippet, `study-guide-grid` + local `Already know this`, local feedback note + `Copy prompt for ZCode`, plus explicit ZCode-only boundary note).
- Given `ZCODE_VISUALIZATION_DIR` set to a writable temp directory, when a user activates EITHER `#gearExportHtmlBtn` (in `#settingsPopover`) OR `#wideShellExportHtmlBtn` (in `#wideCanvasShellHeader`) via click, `Enter`, or `Space`, then `vibe_debrief_export_html` writes the timestamped `.html` artifact inside `ZCODE_VISUALIZATION_DIR`, the panel displays the `Exported HTML` `status-toast` (`toast-ok`), and active canvas selection remains intact.
- Given `ZCODE_VISUALIZATION_DIR` set to an unwritable path (e.g., an existing file path), when export is triggered from either control, then the panel displays a `status-toast` (`toast-risk`) containing the exact destination path error and preserves the active canvas selection (`expanded`, `focalView`, `notchId`, selected `filePath`/`nodeId`).
- Given the full repository test and validation gate (`node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, `node ../scripts/validate.mjs`), when executed after implementation, then every existing suite (including Story 6.6, Story 7.3, theme-parity, wide-canvas, cockpit-e2e, panel-a11y) and every new Story 17.2 test passes with exit `0`.

## Implementation Notes

- Delivered Story 17.2 across `scripts/debrief-engine.mjs` (`generateStandaloneHtmlArtifact` extended to `max-width: 1080px` + `#vcWideBrief` 62/38 split, local 3-notch zoom-dial, `760px` interactive flow-canvas, code-proof `<file>:<line>` copy/scroll-to-snippet, Study Guide `Already know this` local toggle, local feedback note + prompt copy, ZCode-only boundary note, full Dark/Light `DESIGN.md` tokens, escaping invariants; `saveStandaloneHtmlArtifact` exact-path error propagation), `scripts/mcp-server.mjs` (`vibe_debrief_export_html` `viewState` schema + forwarding), `assets/panel.html` (both `#gearExportHtmlBtn` and `#wideShellExportHtmlBtn` wired end-to-end via `exportOfflineHtml` preserving active canvas selection on success and failure), and tests (`tests/export-parity.test.mjs`, `tests/cockpit-e2e.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/wide-canvas.test.mjs`).

## Plan Change Log

- **2026-12-02:** Created initial `ready-for-dev` plan for Story 17.2 (`Standalone offline HTML export parity`) after auditing `scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`, `assets/panel.html`, `tests/export-parity.test.mjs`, `tests/debrief-engine.test.mjs`, `tests/theme-parity.test.mjs`, `tests/cockpit-e2e.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/wide-canvas.test.mjs`, `epic-wide-canvas-export.md`, `tickets.toml`, and `ux-vibecompass-v1/EXPERIENCE.md`. Documented baseline (`739` tests, `737` pass, `0` fail, `2` skipped; version sync & validator green) and flagged the trailing `@media (prefers-color-scheme: light)` slice constraint (`export-parity.test.mjs:756-764`), no-hardcoded-color inline script constraint (`debrief-engine.test.mjs:1325-1332`), and the three legacy inert-placeholder test updates.

## Review Triage Log

## Design Notes

- **Additive wide brief preserves legacy parity:** Mounting `#vcWideBrief` cleanly at the top of `.wrap` (1080px) while retaining the existing Story 6.6 Radar/5-grammar/microBlocks and Story 7.3 Stage-2 sections below guarantees zero regressions in `tests/export-parity.test.mjs` and `tests/debrief-engine.test.mjs` while delivering the full VibeCompass v1 wide-stage browser brief as the primary top-of-page surface.
- **No-jargon offline surface:** All new `#vcWideBrief` headings, notch labels (`Plain Why`, `Concrete Flow`, `Exact Code`), study-guide controls (`Already know this`), and panel export button/toast copy use plain active English matching `EXPERIENCE.md` Voice & Tone (`C3`).
- **Deterministic unwritable-path testing cross-platform:** On Windows and POSIX alike, pointing `ZCODE_VISUALIZATION_DIR` at an existing regular file (e.g., `join(tempDir, "blocked-file")` created via `writeFileSync`) reliably triggers `EEXIST`/`ENOTDIR` from `mkdirSync(outDir, { recursive: true })` without requiring root/chmod quirks, making failure-path toast tests 100% deterministic across CI platforms.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` — expected: exit `0`, zero failures across all existing suites plus extended Story 17.2 export-parity, failure-path toast, and dual-trigger (`#gearExportHtmlBtn` + `#wideShellExportHtmlBtn`) e2e cases.
- `node scripts/check-version-sync.mjs` — expected: exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` — expected: exit `0` (marketplace/plugin version sync, JSON validity, script syntax, and inline panel `<script>` parseable).
