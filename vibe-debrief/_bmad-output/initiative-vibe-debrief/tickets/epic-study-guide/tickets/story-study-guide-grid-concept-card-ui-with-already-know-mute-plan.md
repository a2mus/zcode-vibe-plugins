---
title: 'study-guide-grid & concept-card UI with Already-know mute'
type: feature
ticket: 3
story: '15.3'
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
covers: [R3, FR-10, RULE-1, RULE-3, C1, C3, C5, C6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/epic-study-guide.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'assets/panel.html'
  - 'tests/atomic-state.test.mjs'
  - 'tests/theme-parity.test.mjs'
  - 'tests/panel-a11y.test.mjs'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/study-guide.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Stories 15.1 and 15.2 changes in scripts/debrief-engine.mjs, scripts/live-repo-engine.mjs, scripts/mcp-server.mjs, tests/helpers.mjs, tests/study-guide.test.mjs, and epic-study-guide/tickets/, plus sibling ../bmad-companion/ edits). Line citations reflect the working tree observed on 2026-12-02; do not revert or disturb uncommitted work.'
deferred:
  - 'curator-drawer UI, opt-in window.speechSynthesis Listen/Stop, Concept-beat jump wiring into #studyGuideGrid, and Escape focus restore belong to Story 15.4.'
  - 'explain-drawer receiving Explain-this queries belongs to Epic 16.'
  - 'Wide On-Demand Canvas promotion and embedding study-guide-grid into standalone offline HTML export belong to Epic 17.'
  - 'Cross-Project Concept Log and any skill scoring UI remain out of v1 scope per epic-study-guide.md Boundaries.'
---

<intent-contract>

## Intent

**Problem:** Story 15.1 delivers deterministic, disk-anchored Project Study Guide cards (`state.studyGuide`) in `buildFullPanelState`, but clicking `Learn the concepts used here` (`#actionLearnConcepts`) in `assets/panel.html` still opens the Story 13.2 placeholder (`#focalStubView`), and persisted workspace state has no bounded collection or atomic toggle path for the reversible `Already know this` card mute (`FR-10`, `R3`, `EXPERIENCE.md` OQ-1 proposal).

**Approach:** Add a bounded `mutedStudyConcepts` collection (`STATE_COLLECTION_LIMITS.mutedStudyConcepts = 50`, newest-first deduplicated strings) and atomic `toggleMutedStudyConcept` helper in `scripts/debrief-engine.mjs`, extend the existing repurposed `vibe_debrief_set_persona` tool in `scripts/mcp-server.mjs` with optional `muteConceptId` / `muted` parameters (preserving `TOOLS.length === 10` per `AD-6`), and replace the `"learn-concepts"` focal stub in `assets/panel.html` with `#studyGuideView` rendering `.study-guide-grid`, `.concept-card` (`{colors.guide-soft}` concept pill, `{typography.card-body}` summary, 1–3 embedded `.file-line-link` chips from Epic 14), reversible `Already know this` single-line reference pill collapse, full keyboard parity, and the exact Story 15.1 empty-state copy — locked across `tests/atomic-state.test.mjs`, `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/study-guide.test.mjs`, and `tests/cockpit-e2e.test.mjs`.

## Boundaries & Constraints

**Always:**
- Match `DESIGN.md` tokens in both Night-Watch Dark and Field Desk Light with zero hardcoded hex, `rgb()`, or `rgba()` literals anywhere in Story 15.3 CSS, JS builders, or rendered HTML (`tests/theme-parity.test.mjs:1375-1377` scans from the Story 14.4 CSS marker to the end of `<style>`).
- Render `.study-guide-grid` as a single column at `320–460px` (`grid-template-columns: minmax(0, 1fr)`) and responsive 2-column at `>= 740px` (`@media (min-width: 740px)`) with `gap: var(--space-3)` and `border-radius: var(--rounded-md)` (`DESIGN.md:249-251`).
- Style `.concept-card` strictly via `DESIGN.md:252-262`: `background: var(--bg-card)`, hover `var(--bg-card-hover)`, `border: 1px solid var(--border)`, active/hover/focus border `var(--guide-border)`, concept pill background `var(--guide-soft)` with `var(--text-primary)` label text (honoring the `DESIGN.md:341` Light-Mode Semantic Wash rule for `>= 4.5:1` contrast in both themes), `padding: var(--card-padding)`, `border-radius: var(--rounded-md)`, `{typography.card-body}` (`12.5px / 400 / 1.5`), and `min-width: 0; overflow-wrap: anywhere` so `320px` sidebars never clip or scroll horizontally.
- Reuse Epic 14's `.file-line-link` component (`buildFileLineLinkHtml` + `handleFileLineLinkElActivate` in `assets/panel.html:3202, 3948`) for the 1–3 live `<file>:<line>` anchors embedded in each card; chip activation copies `<file>:<line>` with toast and zero extra RPCs (`stopPropagation` so clicking a chip does not trigger card-level selection).
- Enforce full keyboard parity and clear ARIA semantics:
  - Unmuted `.concept-card` (`<article class="concept-card" tabindex="0" aria-labelledby="...">`) is focusable with `2px solid var(--accent)` `:focus-visible` ring (`>= 3:1` contrast on all surfaces in both themes) and activates on `Enter`/`Space` when the card itself is focused.
  - The concept category/technique pill (`.concept-card-pill`) is a static semantic `<span>` (no `role="button"`).
  - `Already know this` (`.concept-mute-btn`) is a native `<button type="button" aria-pressed="false" aria-label="Already know this: <Title>">`; muting quietly collapses the card to a muted single-line reference pill (`<button type="button" class="concept-muted-pill" aria-expanded="false" aria-label="Show <Title> concept card again">`) and moves focus to that pill; activating the muted pill reverses the mute anytime and restores focus to the unmuted card.
- Persist `mutedStudyConcepts` atomically through `savePersistedState` (sibling `.tmp` + `renameSync` with Windows `EPERM`/`EACCES` retry) in `boundStateCollections` alongside the `15/15/50` family (`STATE_COLLECTION_LIMITS.mutedStudyConcepts = 50`, newest-first deduplicated normalized strings, non-array repaired to `[]`), with optimistic UI update + clean rollback on RPC error.
- Keep opening and rendering `#studyGuideView` 100% offline/local: zero `fetch()`, zero model keys, zero extra MCP tool calls on open, and zero `.zcode/` writes until the user explicitly toggles `Already know this` / `Show again`.
- Render the exact Story 15.1 / `EXPERIENCE.md` empty-state copy (`"No multi-file patterns detected yet — cards appear automatically as your codebase grows."`) when `studyGuide` is missing, `isEmpty === true`, or `cards.length === 0`, with `#studyGuideGrid` hidden and zero blank boxes.
- Escape every dynamic string (card title, category, summary, `inThisRepo`, IDs, slugs, anchor labels) with `escapeHtml()` before DOM interpolation, and include all new Study Guide classes in `@media (prefers-reduced-motion: reduce)`.
- Preserve `TOOLS.length === 10` in `scripts/mcp-server.mjs` (`AD-6`), keep `buildFullPanelState` pure/read-only without mutating cached objects in `studyGuideMemoryCache`, and keep `assets/panel.html` free of all C1 violations and C3 banned jargon (`tests/panel-shell-lint.test.mjs`).

**Never:**
- Never add an 11th MCP tool (`AD-6`; `tests/transports-and-sync.test.mjs:1961` locks 10 tools).
- Never render quizzes, visible skill scores, mastery counters (`"2/6 known"`), or any manual Study Guide add/edit/delete curation surface (`C5`, `EXPERIENCE.md` OQ-1 & Banned Patterns).
- Never use `eval`, `new Function`, inline `on*=` attributes, external `<script>`/`<link>`/`@import`, `fetch()`, `window.zcode`, or hardcoded hex/rgb/rgba colors in `assets/panel.html`.
- Never mutate `deriveStudyGuide`'s `studyGuideMemoryCache` entry in place when attaching `mutedConceptIds` in `buildFullPanelState`.
- Never modify `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/hook-runner.mjs`, `skills/`, `commands/`, or `.zcode-plugin/plugin.json` in Story 15.3.
- Never add `package.json` or external npm dependencies.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Populated Study Guide open | Click / `Enter` / `Space` on `#actionLearnConcepts` with `state.studyGuide.cards` (2+ cards, `mutedStudyConcepts: []`) | Hides `#day1OverviewView` / `#focalStubView` / `#changeInspectorView`, shows `#studyGuideView` + `#studyGuideGrid`, hides `#studyGuideEmptyNote`, renders `.concept-card` per card with `{colors.guide-soft}` pill, plain summary, `inThisRepo`, 1–3 `.file-line-link` chips, and `Already know this` button; focuses `#btnStudyGuideBack`; emits zero extra RPCs and zero `.zcode/` writes | Missing optional `inThisRepo` or empty `category` omits the empty sub-element cleanly without blank gaps |
| Empty / trivial / missing Study Guide | `state.studyGuide` is `null`, `{ isEmpty: true, cards: [], emptyMessage: STUDY_GUIDE_EMPTY_STATE_COPY }`, or `{ cards: [] }` | Hides `#studyGuideGrid` (`display: none; hidden`), shows `#studyGuideEmptyNote` with exact copy `"No multi-file patterns detected yet — cards appear automatically as your codebase grows."`, renders zero blank boxes or placeholder cards | Never throws on `null`/`undefined`/malformed `studyGuide` |
| Responsive layout contract | Viewport `320–460px` vs `>= 740px` | Single-column (`minmax(0, 1fr)`) by default with `overflow-wrap: anywhere` on cards/paths/chips; `@media (min-width: 740px)` switches `.study-guide-grid` to `repeat(2, minmax(0, 1fr))` | Long file paths (`a/very/deep/path/file.mjs:420`) wrap without horizontal overflow |
| Embedded `file-line-link` chip activation | Click or `Enter`/`Space` on `.file-line-link.concept-card-anchor` inside a `.concept-card` | Calls `handleFileLineLinkElActivate(chip)` (`activateFileLineLink`), copies exact `<file>:<line>`, shows `"Copied <ref>"` toast, emits zero MCP RPCs and zero `.zcode/` writes, stops propagation so card toggle is not triggered | Unavailable/rejected clipboard falls back to `"Copy <ref>"` toast without throwing |
| Mute card (`Already know this`) | Click or `Enter`/`Space` on `.concept-mute-btn` for `"concept-atomic-file-rename"` | Optimistically collapses card into single-line `.concept-muted-pill` (`data-muted="true"`, `aria-expanded="false"`, `"Show again"`), moves focus to `.concept-muted-pill`, persists via `vibe_debrief_set_persona({ muteConceptId, muted: true })` → atomic `savePersistedState`; survives fresh `vibe_debrief_get_state` cycles and new panel/server instances | On RPC error, rolls back `currentState.mutedStudyConcepts`, restores full `.concept-card`, shows polite risk toast |
| Reverse mute (`Show again`) | Click or `Enter`/`Space` on `.concept-muted-pill` for `"concept-atomic-file-rename"` | Optimistically expands back to full `.concept-card` (`data-muted="false"`), restores focus to `#conceptCard-<id>`, persists via `vibe_debrief_set_persona({ muteConceptId, muted: false })`; fresh `vibe_debrief_get_state` confirms ID removed | On RPC error, rolls back to muted pill and shows polite risk toast |
| Cap enforcement & corrupt state repair | `savePersistedState` or `toggleMutedStudyConcept` with `> 50` distinct concept IDs (e.g., 60), duplicates, blank strings, non-strings, or corrupt `mutedStudyConcepts: { bogus: true }` | `boundStateCollections` keeps at most `STATE_COLLECTION_LIMITS.mutedStudyConcepts` (`50`) unique trimmed non-empty strings (`<= 128` chars), newest-first (head kept); non-array degrades cleanly to `[]`; blank/invalid `muteConceptId` is a no-op with zero disk writes | Never throws; atomic sibling `.tmp` + `renameSync` leaves zero `.tmp` files |
| Card keyboard focus & navigation | `Tab` onto `.concept-card`, press `Enter`/`Space`; press `Back` (`#btnStudyGuideBack`) or `Escape` | Card receives `:focus-visible` ring (`>= 3:1` in both themes), `Enter`/`Space` directly on card marks it active (`is-active`, `var(--guide-border)`) without misfiring when inner buttons are pressed; `Back` or `Escape` closes `#studyGuideView` and restores focus to `#actionLearnConcepts` | Preserves `activeFocalView === "learn-concepts"` across async state updates (e.g., after mute RPC resolves) |
| Hostile XSS strings in card payload | Card `title`, `category`, `summary`, `inThisRepo`, `id`, or anchor path containing `<img onerror=1> " & '>` | All interpolated values escaped via `escapeHtml()`; zero unescaped tags or inline event handlers in rendered HTML | Sanitized ID attributes safe for DOM lookup |
| Dual-theme & reduced motion | Night-Watch Dark & Field Desk Light (`body.theme-light` / `html[data-theme="light"]`) + `prefers-reduced-motion: reduce` | Zero hardcoded color literals; WCAG AA `>= 4.5:1` text/pill contrast and `>= 3:1` focus-ring contrast in both themes; transitions disabled under `prefers-reduced-motion: reduce` | Theme switch while `#studyGuideView` is open updates tokens live without losing active focal view or mute state |

</intent-contract>

## Code Map

Baseline verified 2026-12-02 on the working tree (HEAD `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`):
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; `672` tests across `110` suites (`670` pass, `0` fail, `2` skipped win32-only, `0` todo); all 4 version locations synced to `0.4.0`.

Files to modify:
- `scripts/debrief-engine.mjs`:
  - `:69-75` `STATE_COLLECTION_LIMITS` -- export `STATE_COLLECTION_LIMITS` and add `mutedStudyConcepts: 50` alongside `history: 15`, `recentTouchedFiles: 15`, `confirmedLessons: 50` (`C6`).
  - `:214-240` `boundStateCollections` -- add `normalizeMutedStudyConcepts(raw)` helper (non-array -> `[]`, trimmed non-empty strings `<= 128` chars, deduplicated preserving newest-first order, head-sliced to `STATE_COLLECTION_LIMITS.mutedStudyConcepts`) and apply it in `boundStateCollections`.
  - `:385-410` `createDefaultState` -- initialize `mutedStudyConcepts: []`.
  - Below `deriveStudyGuide` (`:6755`, before Story 15.2 section at `:6757`) -- export `toggleMutedStudyConcept(workspaceRoot, conceptId, muted?)` persisting atomically via `savePersistedState` (no-op with zero writes when `conceptId` is blank/non-string).
  - `:7932-7970` `buildFullPanelState` -- include top-level `mutedStudyConcepts: [...(state.mutedStudyConcepts || [])]` and, when `studyGuide` is non-null, return a shallow copy `{ ...studyGuide, mutedConceptIds: [...mutedList] }` without mutating `studyGuideMemoryCache`.
- `scripts/mcp-server.mjs`:
  - `:1-50` imports from `./debrief-engine.mjs` -- import `STATE_COLLECTION_LIMITS` (if helpful) and `toggleMutedStudyConcept` (or `normalizeMutedStudyConcepts`).
  - `:733-772` `TOOLS` entry for `vibe_debrief_set_persona` -- add optional `muteConceptId` (`type: "string"`) and `muted` (`type: "boolean"`) properties, keeping `TOOLS.length === 10`, `annotations: { readOnlyHint: false }`, and `additionalProperties: false`.
  - `:1220-1273` `handleToolCall` (`vibe_debrief_set_persona` branch) -- when `typeof args.muteConceptId === "string" && args.muteConceptId.trim()`, compute the updated `mutedStudyConcepts` (newest-first, deduplicated, capped at `STATE_COLLECTION_LIMITS.mutedStudyConcepts`) and persist in the single atomic `savePersistedState` write (or route through `toggleMutedStudyConcept` when only mute arguments are supplied), returning fresh `buildFullPanelState(workspaceRoot)` as `structuredContent`.
- `assets/panel.html`:
  - After Story 14.4 CSS (`:1615`, before `@media (prefers-reduced-motion: reduce)` at `:1616`) -- add `/* STORY 15.3 — study-guide-grid & concept-card (DESIGN.md) */` CSS using strictly `var(--...)` custom properties (zero hex/rgb/rgba literals): `.study-guide-view`, `.study-guide-header-row`, `.study-guide-back`, `.study-guide-heading`, `.study-guide-subtitle`, `.study-guide-grid` (`minmax(0, 1fr)` default + `@media (min-width: 740px)` `repeat(2, minmax(0, 1fr))`), `.concept-card`, `.concept-card:hover`, `.concept-card.is-active`, `.concept-card:focus-visible`, `.concept-card-head`, `.concept-card-pill` (`background: var(--guide-soft); border: 1px solid var(--guide-border); color: var(--text-primary); border-radius: var(--rounded-full)`), `.concept-card-title`, `.concept-card-summary`, `.concept-card-repo-note`, `.concept-card-anchors`, `.concept-card-footer`, `.concept-mute-btn`, `.concept-card.is-muted`, `.concept-muted-pill`, `.study-guide-empty`.
  - `:1616-1633` `@media (prefers-reduced-motion: reduce)` -- add `.study-guide-view`, `.study-guide-grid`, `.concept-card`, `.concept-mute-btn`, `.concept-muted-pill`, `.study-guide-back`.
  - After `#changeInspectorView` (`:1932`, inside `#calmFocalStage` / `#calmMain`) -- add `<section class="study-guide-view" id="studyGuideView" aria-labelledby="studyGuideHeading" style="display: none;" hidden>` containing `#btnStudyGuideBack`, `#studyGuideHeading`, `#studyGuideSubtitle`, `#studyGuideGrid` (`role="region" aria-label="Project study guide cards"`), and `#studyGuideEmptyNote` (exact Story 15.1 empty copy).
  - `:1945-1963` `uiState` -- add `studyGuide: { activeConceptId: null, pendingMuteIds: [] }`.
  - `:2530-2539` `FOCAL_ACTION_STUBS` -- remove `"learn-concepts"` (keep `"explain-this"` for Epic 16).
  - Near Story 14.4 pure builders (`:3358`, after `buildCodeProofPaneHtml`) -- add pure, self-contained Study Guide builders & constants (`STUDY_GUIDE_EMPTY_STATE_COPY`, `STUDY_GUIDE_MUTED_LIMIT = 50`, `normalizeMutedConceptList`, `sanitizeConceptDomId`, `buildConceptCardHtml`, `buildStudyGuideGridHtml`) reusing `escapeHtml` and `buildFileLineLinkHtml` (hands off directly to Epic 17 export).
  - Near `renderChangeInspector` / `openChangeInspector` (`:4411-4517`) -- add `renderStudyGuide(state, options)`, `openStudyGuide(triggerId, options)` (supports `{ focusConceptId }` handoff for Story 15.4), `toggleConceptMute(conceptId, explicitMuted)`, wire `openFocalStub` (`actionKey === "learn-concepts"` -> `openStudyGuide(triggerId)`), update `openChangeInspector` / `openFocalStub` / `closeFocalStub` to hide `#studyGuideView`, and call `renderStudyGuide(currentState)` in `renderPanelState`.
  - Near `#btnInspectorBack` wiring (`:4675-4688`) -- wire `#btnStudyGuideBack` click + `Enter`/`Space` to `closeFocalStub({ restoreFocus: true })`.
- `tests/atomic-state.test.mjs`:
  - Add bounded collection tests confirming `mutedStudyConcepts` writes atomically via sibling `.tmp` + `renameSync` (zero leftover `.tmp` files), enforces cap `50` (`STATE_COLLECTION_LIMITS.mutedStudyConcepts`), deduplicates newest-first, repairs non-array values to `[]`, and reverses cleanly via `toggleMutedStudyConcept`.
- `tests/theme-parity.test.mjs`:
  - Add `describe("Story 15.3 — study-guide-grid & concept-card dual-theme token parity", ...)` asserting `DESIGN.md` tokens for `.study-guide-grid` (single-col + `@media (min-width: 740px)` 2-col, `var(--space-3)`, `var(--rounded-md)`), `.concept-card` (`var(--bg-card)`, `var(--bg-card-hover)`, `var(--border)`, `var(--guide-border)`, `var(--card-padding)`, `12.5px`, `line-height: 1.5`, `overflow-wrap: anywhere`), `.concept-card-pill` (`var(--guide-soft)`, `var(--text-primary)`, `var(--rounded-full)`), `.concept-muted-pill`, zero hardcoded hex/rgb/rgba literals across CSS + JS builders + rendered HTML, and WCAG AA contrast floors (`>= 4.5:1` text & pill washes, `>= 3:1` focus rings) in both Dark HUD and Field Desk Light.
- `tests/panel-a11y.test.mjs`:
  - `:383` `parseRenderedChildren` -- add `article` tag and classes `concept-card|concept-card-pill|concept-mute-btn|concept-muted-pill|concept-card-anchor`.
  - `:199-215, 536-550, 665-679` `createPanelDomEnvironment` -- support `mutedStudyConcepts` and `studyGuide` fixtures + `muteConceptId`/`muted` handling in the mock `vibe_debrief_set_persona` responder.
  - `:1339-1388` Story 13.2 primary-action test -- update the `btn2` (`#actionLearnConcepts`) branch so `Enter` opens `#studyGuideView` and focuses `#btnStudyGuideBack`, and `Escape` closes `#studyGuideView` and restores focus to `#actionLearnConcepts` (mirroring how Story 14.2 updated `btn1`).
  - Append `describe("Story 15.3 — study-guide-grid, concept-card keyboard parity & Already-know mute", ...)` verifying static markup & reduced motion, card focusability (`tabindex="0"`, `Enter`/`Space` activation), non-button semantics on `.concept-card-pill`, native button + `aria-pressed` / `aria-expanded` pill semantics on `.concept-mute-btn` and `.concept-muted-pill`, embedded `.file-line-link` chips (1–3 per card, copy with zero RPCs), exact empty-state copy with zero blank boxes, zero quizzes / skill scores / curation forms, XSS escaping, optimistic mute + unmute focus transitions, and RPC failure rollback.
- `tests/study-guide.test.mjs`:
  - Append `describe("Story 15.3 — mutedStudyConcepts persistence, cap & MCP get_state round-trip", ...)` verifying atomic `toggleMutedStudyConcept`, cap enforcement at `50`, blank/invalid ID no-op with zero `.zcode/` writes, `buildFullPanelState` non-mutation of `studyGuideMemoryCache`, and MCP stdio cycle (`vibe_debrief_get_state` -> `vibe_debrief_set_persona({ muteConceptId, muted: true })` -> `vibe_debrief_get_state` -> `vibe_debrief_set_persona({ muteConceptId, muted: false })` -> `vibe_debrief_get_state`) with `TOOLS.length === 10` and zero network/model keys.
- `tests/cockpit-e2e.test.mjs`:
  - `:106` `parseRenderedChildren` -- add `article` tag and classes `concept-card|concept-card-pill|concept-mute-btn|concept-muted-pill|concept-card-anchor`.
  - Append `describe("Story 15.3 — Project Study Guide grid & Already-know mute E2E <-> real MCP server", ...)` covering real fixture git repo open (zero extra RPCs, zero `.zcode/` writes), embedded `.file-line-link` copy, clicking `Already know this` -> persisted muted pill across fresh panel reload (`get_state`), clicking muted pill -> reversed back to full card, and single-README empty-state fixture rendering exact Story 15.1 copy.

Read-only files (do NOT modify):
- `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/hook-runner.mjs`, `scripts/check-version-sync.mjs`.
- `skills/`, `commands/`, `.zcode-plugin/plugin.json`, `tests/panel-shell-lint.test.mjs` (runs as-is to gate C1/C3 compliance on the updated `assets/panel.html`).

## Tasks & Acceptance

**Execution:**
- [x] `scripts/debrief-engine.mjs` -- Export `STATE_COLLECTION_LIMITS` with `mutedStudyConcepts: 50`, add `normalizeMutedStudyConcepts` inside `boundStateCollections`, initialize `mutedStudyConcepts: []` in `createDefaultState`, export atomic `toggleMutedStudyConcept(workspaceRoot, conceptId, muted?)` using `savePersistedState`, and expose `mutedStudyConcepts` (plus shallow-cloned `studyGuide.mutedConceptIds` without mutating `studyGuideMemoryCache`) in `buildFullPanelState` -- delivers C6 bounded atomic persistence for reversible card muting.
- [x] `scripts/mcp-server.mjs` -- Add optional `muteConceptId` and `muted` properties to `vibe_debrief_set_persona` (`TOOLS.length === 10` preserved per `AD-6`) and handle them inside `handleToolCall` with atomic `savePersistedState`, returning updated `buildFullPanelState(workspaceRoot)` -- wires mute persistence and reversal across `get_state` cycles with zero new MCP tools.
- [x] `assets/panel.html` -- Add `/* STORY 15.3 — study-guide-grid & concept-card (DESIGN.md) */` CSS (token-only, 1-col at `320–460px` / 2-col at `>= 740px`, reduced-motion coverage), `#studyGuideView` static markup (`#btnStudyGuideBack`, `#studyGuideGrid`, `#studyGuideEmptyNote`), pure `buildConceptCardHtml` / `buildStudyGuideGridHtml` builders reusing `buildFileLineLinkHtml` and `escapeHtml`, interactive `renderStudyGuide` / `openStudyGuide` / `toggleConceptMute` handlers with full keyboard parity (`Enter`/`Space`, focus transfer on mute/unmute, `Back`/`Escape` focus return to `#actionLearnConcepts`), optimistic persistence + rollback, and zero extra RPCs on open -- delivers FR-10 UI, OQ-1 reversible mute, and the grid/card handoff for Story 15.4 and Epic 17.
- [x] `tests/atomic-state.test.mjs` & `tests/study-guide.test.mjs` -- Add atomic persistence, cap (`50`), corrupt-state repair, cache-immutability, and MCP stdio `get_state` <-> `set_persona` mute/reverse round-trip tests (verifying `TOOLS.length === 10` and zero network/model keys) -- proves durable persistence, cap enforcement, and reversibility.
- [x] `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs` & `tests/cockpit-e2e.test.mjs` -- Extend `parseRenderedChildren` and `createPanelDomEnvironment` for Study Guide markup, update the Story 13.2 `actionLearnConcepts` transition assertion (`tests/panel-a11y.test.mjs:1339-1388`), and add dual-theme token/contrast parity tests, keyboard focusability & pill-semantics a11y tests (including empty-state, XSS, rollback, and zero quizzes/scores), and real-MCP E2E tests (including reload persistence and empty-repo rendering) -- locks every clause of the Story 15.3 verify gate.

**Acceptance Criteria:**
- Given `assets/panel.html`, when `tests/theme-parity.test.mjs` and `tests/panel-shell-lint.test.mjs` run, then `.study-guide-grid` (1-col `320–460px`, 2-col `>= 740px`, `var(--space-3)` gap, `var(--rounded-md)`), `.concept-card` (`var(--bg-card)`, `var(--bg-card-hover)`, `var(--border)`, `var(--guide-border)`, `var(--card-padding)`, `12.5px / 1.5`), `.concept-card-pill` (`var(--guide-soft)`, `var(--text-primary)`, `var(--rounded-full)`), and `.concept-muted-pill` match `DESIGN.md` with zero hardcoded color literals, zero C1/C3 violations, `>= 4.5:1` text/pill contrast, and `>= 3:1` `:focus-visible` contrast in both Dark HUD and Field Desk Light.
- Given a multi-file fixture repo with derived concept cards and zero model keys / network access, when a user opens `Learn the concepts used here`, then `#studyGuideView` renders `.concept-card`s with 1–3 embedded `.file-line-link` chips (activating copies `<file>:<line>` with toast and zero RPCs) and emits zero extra MCP RPCs and zero `.zcode/` writes; on a single-README fixture repo, `#studyGuideGrid` stays hidden and `#studyGuideEmptyNote` displays the exact copy `"No multi-file patterns detected yet — cards appear automatically as your codebase grows."` with zero blank boxes.
- Given a rendered concept card, when the user activates `Already know this` (click, `Enter`, or `Space`), then the card quietly collapses to a single-line muted reference pill (`.concept-muted-pill`, `aria-expanded="false"`), focus moves to that pill, `mutedStudyConcepts` persists atomically via `savePersistedState` (`STATE_COLLECTION_LIMITS.mutedStudyConcepts === 50`, zero leftover `.tmp` files), survives subsequent `vibe_debrief_get_state` calls and panel reloads, and reverses back to the full `.concept-card` with focus restored when the muted pill is activated again; zero quizzes, visible skill scores, or manual curation controls appear anywhere.
- Given `> 50` muted concept IDs written via `savePersistedState` or `toggleMutedStudyConcept`, when persisted and reloaded, then `mutedStudyConcepts` retains exactly the 50 most recently muted unique IDs, corrupt non-array inputs repair to `[]`, and `tools/list` still enumerates exactly `10` MCP tools.
- Given the completed implementation, when `node --test "tests/*.test.mjs"` and `node scripts/check-version-sync.mjs` run, then both exit `0` with zero failures, zero todo tests, and all 4 version locations synced to `0.4.0`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

Frozen persistence, MCP, and DOM contracts handed off to Story 15.4 (`curator-drawer` Concept-beat card jumps) and Epic 17 (Standalone HTML export embedding `study-guide-grid`):

1. **Bounded Persistence Contract (`scripts/debrief-engine.mjs`):**
   ```js
   export const STATE_COLLECTION_LIMITS = Object.freeze({
     history: 15,
     recentTouchedFiles: 15,
     confirmedLessons: 50,
     mutedStudyConcepts: 50,
     rhythmTouchedFiles: RHYTHM_THRESHOLDS.maxSignalTouchedFiles,
     resumeRecapCommits: RHYTHM_THRESHOLDS.maxResumeCommits
   });
   ```
   - `state.mutedStudyConcepts`: newest-first deduplicated array of normalized concept card ID strings (`<= 128` chars each, max `50`).
   - `buildFullPanelState` emits `mutedStudyConcepts` at top-level and `studyGuide.mutedConceptIds` on a shallow copy of `studyGuide` (leaving `studyGuideMemoryCache` immutable).

2. **MCP Mutation Contract (`scripts/mcp-server.mjs`, `TOOLS.length === 10`):**
   - Extends `vibe_debrief_set_persona.inputSchema.properties` with:
     - `muteConceptId` (`type: "string"`): concept card ID (`card.id`) to mute or unmute.
     - `muted` (`type: "boolean"`): explicit target mute state; toggles if omitted.

3. **DOM & Handoff Contract (`assets/panel.html`):**
   - View root: `<section class="study-guide-view" id="studyGuideView" aria-labelledby="studyGuideHeading" hidden>` inside `#calmFocalStage`.
   - Grid root: `<div class="study-guide-grid" id="studyGuideGrid" role="region" aria-label="Project study guide cards" hidden>`.
   - Empty note: `<p class="study-guide-empty" id="studyGuideEmptyNote" hidden>No multi-file patterns detected yet — cards appear automatically as your codebase grows.</p>`.
   - Unmuted card: `<article class="concept-card" id="conceptCard-<safeId>" tabindex="0" data-concept-id="<id>" data-concept-slug="<slug>" data-muted="false" aria-labelledby="conceptTitle-<safeId>">` containing:
     - `<span class="concept-card-pill">` (non-interactive label pill, `{colors.guide-soft}` + `var(--text-primary)`)
     - `<h3 class="concept-card-title" id="conceptTitle-<safeId>">`
     - `<p class="concept-card-summary">` (`{typography.card-body}`)
     - optional `<p class="concept-card-repo-note">` (`card.inThisRepo`)
     - 1–3 `<button type="button" class="file-line-link concept-card-anchor" data-proof-source="study-guide" ...>` chips via `buildFileLineLinkHtml`
     - `<button type="button" class="concept-mute-btn" data-concept-id="<id>" data-mute-action="mute" aria-pressed="false" aria-label="Already know this: <title>">Already know this</button>`
   - Muted card (single-line reference pill): `<article class="concept-card is-muted" id="conceptCard-<safeId>" data-concept-id="<id>" data-concept-slug="<slug>" data-muted="true">` containing:
     - `<button type="button" class="concept-muted-pill" id="conceptMutedPill-<safeId>" data-concept-id="<id>" data-mute-action="unmute" aria-expanded="false" aria-label="Show <title> concept card again"><span class="concept-muted-pill-label"><title></span><span class="concept-muted-pill-action">Show again</span></button>`
   - Story 15.4 jump hook: `openStudyGuide(triggerId, { focusConceptId })` opens `#studyGuideView`, highlights/focuses `#conceptCard-<safeId>` (or `#conceptMutedPill-<safeId>` if muted), and keeps `Escape` / `Back` focus restoration intact.
   - Epic 17 export hook: pure `buildStudyGuideGridHtml(studyGuide, mutedConceptIds, options)` returns self-contained token-driven HTML matching the panel markup.
