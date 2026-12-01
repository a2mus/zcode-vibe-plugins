---
title: 'milestone-banner & calm-ambient-strip UI'
type: feature
ticket: 4
story: '13.4'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: low
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R3, FR-14, SM-6, C1, C3, C4]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/story-quiet-by-default-rhythm-detection-milestone-cold-start-plan.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'assets/panel.html'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/theme-parity.test.mjs'
  - 'tests/panel-a11y.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 (uncommitted Epics 10-12 and Stories 13.1-13.3 changes in AGENTS.md, scripts/, assets/panel.html, and tests/). Line citations reflect the working tree observed on 2026-12-01.'
  - 'oversized'
deferred:
  - 'Rewriting skills/ and commands/ to rhythm-gated guidance and defining Calm HUD publish semantics belongs to Story 13.5.'
  - 'Gating Stop-hook heuristic/AI synthesis behind Story 13.3 rhythm signals belongs to Story 13.6.'
  - 'Full change-inspector / 3-notch zoom-dial / study-guide / explain-drawer / wide-canvas views belong to Epics 14-17; Story 13.4 wires milestone-banner CTA to the existing focal-view stub (#focalStubView) via openFocalStub("explain-changes", ...).'
  - 'Done-when check 6 cross-epic acceptance sweep belongs to Epic 18.'
---

<intent-contract>

## Intent

**Problem:** Story 13.3 added the quiet/milestone/cold-start rhythm engine (`state.rhythm`, `state.resumeRecap`) and consume-once `acknowledgeSignal` RPC (`scripts/debrief-engine.mjs:4252-4524`, `scripts/mcp-server.mjs:930-934`), but `assets/panel.html` only renders the Day-1 `#day1OverviewView` and has neither the resting `#calmAmbientStrip` nor the `#milestoneBanner` surface (`FR-14`, `SM-6`, `C4`). Routine turns therefore still open to the full overview card rather than resting quietly, and milestone checkpoints never surface or auto-clear in the HUD.

**Approach:** Add `#calmAmbientStrip` and `#milestoneBanner` inside `#calmFocalStage` in `assets/panel.html` styled strictly with `ux-vibecompass-v1/DESIGN.md` tokens and Epic 9's synchronous pulse contract, route routine quiet turns (`turnCount > 0` or prior inspected signal, no active signal/recap) to `#calmAmbientStrip`, render `#milestoneBanner` exclusively when `state.rhythm.activeSignal` holds a `milestone` (or bare `cold-start` without `resumeRecap`) signal, wire CTA/Dismiss to `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })`, and verify static, dual-theme, keyboard/a11y, and real-MCP E2E behavior.

## Boundaries & Constraints

**Always:**
- Bind `#milestoneBanner` strictly to an active `milestone` signal (or a `cold-start` signal when `state.resumeRecap` is absent so Flow 5 never renders two surfaces simultaneously); keep zero render paths from routine/quiet state (`mode === "quiet"` or missing `activeSignal`) to `#milestoneBanner`.
- Style `#milestoneBanner` per `ux-vibecompass-v1/DESIGN.md:275-282`: `background: var(--bg-card)`, `border: 1px solid var(--accent-border)` (sky), `color: var(--text-primary)`, secondary text `var(--text-secondary)`, `border-radius: var(--rounded-md)`, `padding: var(--space-3)`, `card-body` typography (`12.5px`, `line-height: 1.5`), non-blocking `<section role="region" aria-label="Milestone update">` (`C4`: never modal or `alertdialog`), `overflow-wrap: anywhere` for `320px` sidebars.
- Populate `#milestoneBanner` scope summary from `activeSignal.scopeSummary || activeSignal.headline` via `.textContent` (never raw HTML interpolation, never assistant chat text `SM-5`), alongside keyboard-activatable `<button type="button">` controls for `Explain what just changed` (`#btnMilestoneExplain`) and `Dismiss` (`#btnMilestoneDismiss`).
- Style `#calmAmbientStrip` as a `<button type="button">` per `ux-vibecompass-v1/DESIGN.md:158-165`: `background: var(--bg-card)`, `color: var(--text-secondary)`, `border-radius: var(--rounded-full)`, `control` typography (`12px`, `600`, `1.3`), inner status badge (`--fresh-soft` / `--stale-soft` / `--risk-soft`, `color: var(--text-primary)`), and bind its `is-live` / `is-stale` / `is-degraded` classes to Epic 9 pulse tokens (`1.5px solid var(--fresh-stroke)` vs `1.5px dashed var(--stale-stroke)` at `opacity: 0.78` vs `1.5px dashed var(--risk-border)`) with **no CSS `transition` on border or opacity** so state flips are synchronous in `<500ms`.
- Keep both `#calmAmbientStrip` (`Live on disk · Quiet` when live, `Edited on disk · Quiet` when stale, `Can't verify · Quiet` when degraded, `Quiet` when no freshness signal exists without fabricating `live`) and `#milestoneBanner` buttons keyboard-operable (`click`, `Enter`, `Space` with `preventDefault`) with `>= 3:1` `:focus-visible` outlines (`2px solid var(--accent)`).
- Enforce consume-once inspect auto-clear: clicking `#btnMilestoneExplain` opens `openFocalStub("explain-changes", "calmAmbientStrip")` synchronously and calls `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })`; clicking `#btnMilestoneDismiss` transitions calmly to `#calmAmbientStrip`, focuses it, and calls `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })` with zero unsolicited `showToast()` calls (`SM-6`).
- Preserve Day-1 fresh-install (`turnCount === 0`, no `lastInspectedAt`, no active signal) opening directly to `#day1OverviewView`, preserve Story 13.3's `#resumeRecapSlot` Flow-5 behavior inside `#repoOverviewCard`, preserve `uiState.activeFocalView !== "overview"` when async RPC updates arrive, and keep `assets/panel.html` 100% compliant with `tests/panel-shell-lint.test.mjs` (`C1` + `C3` zero banned jargon).

**Never:**
- Never trigger `showToast(...)` or any popup/modal on routine turns, banner renders, banner dismissals, or strip clicks (`SM-6`).
- Never modify `scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`, `skills/`, or `commands/`.
- Never alter Story 9.3's `#freshnessPulse` markup, classes, or `renderFreshnessPulse` invariants, or break Story 13.1/13.2/13.3 tests.
- Never use `eval`, `new Function`, inline `on*=` attributes, external `<link>`/`<script>`, or `C3` banned words (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff`, personas).
- Never mark ticket `13.4` done in `tickets.toml` before implementation and full verification pass.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Fresh install / Day-1 cold open | `turnCount === 0`, `rhythm.mode === "quiet"`, `activeSignal === null`, `lastInspectedAt === null` | `#day1OverviewView` visible with 3 actions; `#calmAmbientStrip` hidden; `#milestoneBanner` hidden; zero toasts | Missing `rhythm` treated as quiet Day-1 |
| Routine small edit (resting HUD) | `turnCount >= 1`, `rhythm.mode === "quiet"`, `activeSignal === null`, `freshness.status === "live"` | `#calmAmbientStrip` visible (`is-live`, `Live on disk · Quiet`); `#milestoneBanner` hidden; `#day1OverviewView` hidden; `#toastBanner` not `.visible` | Missing `freshness` shows `Quiet` without `is-live` |
| Stale or degraded routine resting state | Routine quiet state with `freshness.status === "stale"` or `"degraded"` | Strip switches synchronously to `is-stale` (`dashed --stale-stroke`, `0.78` opacity, `Edited on disk · Quiet`, `↻`) or `is-degraded` (`dashed --risk-border`, `Can't verify · Quiet`, `⚠`) | Never fabricates `live` |
| Expand resting strip | Click, `Enter`, or `Space` on `#calmAmbientStrip` | `uiState.ambientExpanded = true`; `#calmAmbientStrip` hides, `#day1OverviewView` displays, focus moves to `#actionExplainChanges`; resets on next higher `turnCount` or new `signal.id` | No error expected |
| Milestone Checkpoint surfaced | `rhythm.mode === "milestone"`, `activeSignal: { id, kind: "milestone", scopeSummary: "4 files updated across auth flow" }` | Exactly one banner surface: `#milestoneBanner` visible with sky `--accent-border` and scope summary, `#btnMilestoneExplain` (`Explain what just changed`), `#btnMilestoneDismiss` (`Dismiss`); `#calmAmbientStrip` and `#day1OverviewView` hidden; zero toasts | Empty `scopeSummary` falls back to `headline` or `"Recent workspace changes ready to inspect"` |
| Cold-Start signal with `resumeRecap` vs bare | `activeSignal.kind === "cold-start"` with `resumeRecap` vs without `resumeRecap` | With `resumeRecap`: `#day1OverviewView` + `#resumeRecapSlot` render (Flow 5, `#milestoneBanner` hidden — 1 surface). Without `resumeRecap`: `#milestoneBanner` renders (1 surface) | No duplicate surfaces |
| Inspect milestone CTA (`Explain what just changed`) | Click, `Enter`, or `Space` on `#btnMilestoneExplain` | Calls `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })`, clears active signal, opens `#focalStubView` (`#btnFocalStubBack` focused); pressing `← Back` / `Escape` returns to resting `#calmAmbientStrip` and focuses it | RPC error surfaces `"risk"` toast without blocking focal view |
| Dismiss milestone (`Dismiss`) | Click, `Enter`, or `Space` on `#btnMilestoneDismiss` | Calls `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })`, hides `#milestoneBanner`, transitions to `#calmAmbientStrip` (focus moved to `#calmAmbientStrip`), zero unsolicited toasts | RPC error surfaces `"risk"` toast while keeping banner dismissed locally |

</intent-contract>

## Code Map

Baseline verified 2026-12-01 on working tree above HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1`:
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` -> exit `0`; `556` tests across `79` suites (`554` pass, `0` fail, `2` skipped win32-only); all 4 versions synced to `0.4.0`; `vibe-debrief v0.4.0 validated`.

Production file to modify:
- `assets/panel.html`:
  - `:507-520` CSS (above `.day1-overview`) -- add `DESIGN.md` styles for `.calm-ambient-strip` (including `.is-live`, `.is-stale`, `.is-degraded`, `.ambient-dot`, `.ambient-icon`, `.ambient-badge`, `.ambient-hint`, zero `transition` on border/opacity) and `.milestone-banner` (`.milestone-eyebrow`, `.milestone-scope`, `.milestone-actions`, `.milestone-cta-btn`, `.milestone-dismiss-btn`, `overflow-wrap: anywhere` for `320px`).
  - `:803-866` HTML inside `#calmFocalStage` -- add `#milestoneBanner` (`<section class="milestone-banner" id="milestoneBanner" role="region" aria-label="Milestone update" style="display: none;" hidden>` with `#milestoneScope`, `#btnMilestoneExplain`, `#btnMilestoneDismiss`) and `#calmAmbientStrip` (`<button type="button" class="calm-ambient-strip" id="calmAmbientStrip" style="display: none;" hidden>` with `#ambientDot`, `#ambientIcon`, `#ambientLabel`, `#ambientHint`) above `#day1OverviewView`.
  - `:885-892` `uiState` -- add `ambientExpanded: false`, `lastObservedTurnCount: null`, `lastObservedSignalId: null`.
  - `:1551-1593` focal navigation & `renderPanelState` -- add `resolveAmbientFreshnessSignal(state)`, `renderCalmAmbientStrip(state)`, `renderMilestoneBanner(signal, showBanner)`, `renderRhythmSurfaces(state)`, `expandAmbientStrip()`, `acknowledgeActiveSignal(signalId)`, `handleMilestoneExplain()`, and `handleMilestoneDismiss()`; update `openFocalStub` / `closeFocalStub` so returning from a milestone CTA restores focus to `#calmAmbientStrip` (or `#actionExplainChanges` if expanded/Day-1) rather than a hidden button; invoke `renderRhythmSurfaces(currentState)` in `renderPanelState`.
  - `:1718-1750` event wiring -- attach `click` + `keydown` (`Enter`/`Space` with `preventDefault`) listeners to `#calmAmbientStrip`, `#btnMilestoneExplain`, and `#btnMilestoneDismiss`.

Read-only dependencies (do NOT modify):
- `scripts/debrief-engine.mjs:4252-4524, 4643-4655` -- already exposes `turnCount`, `rhythm`, `resumeRecap`, `freshness`, `repoOverview`, and `acknowledgeRhythmSignal`.
- `scripts/mcp-server.mjs:930-934` -- already handles `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })`.
- `tests/panel-shell-lint.test.mjs` -- C1/C3 lint gate (verify unchanged).

Test files to update:
- `tests/theme-parity.test.mjs` -- add static token parity tests verifying `.calm-ambient-strip` maps to `--bg-card`, `--text-secondary`, `--text-primary`, `--rounded-full`, and Epic 9 pulse tokens (`--fresh-stroke`, `--fresh-soft`, `--stale-stroke`, `--stale-soft`, `--risk-border`, `--risk-soft`) with zero transitions, `.milestone-banner` maps to `--bg-card`, `--accent-border`, `--text-primary`, `--text-secondary`, `--rounded-md`, and strip/banner render cleanly across Dark HUD and Field Desk Light host toggles.
- `tests/panel-a11y.test.mjs` -- add Story 13.4 static contract + interactive DOM tests asserting `#milestoneBanner` binds exclusively to active milestone/bare-cold-start signals (no render path for routine quiet state), non-blocking `role="region"`, keyboard activation (`click`, `Enter`, `Space`) with `:focus-visible` rings on `#calmAmbientStrip`, `#btnMilestoneExplain`, `#btnMilestoneDismiss`, consume-once `acknowledgeSignal` RPC + focus management on CTA/Dismiss/Back, and zero unsolicited toasts on routine turns.
- `tests/cockpit-e2e.test.mjs` -- add Story 13.4 E2E suite against real spawned `scripts/mcp-server.mjs` and `scripts/hook-runner.mjs` simulating a 1-file routine turn (`#calmAmbientStrip` resting `Live on disk · Quiet`, `.is-live` -> `.is-stale` on disk edit, click expands overview, zero popups/toasts) vs a 3-file milestone turn (exactly one `#milestoneBanner` surface with scope summary, `Explain what just changed` CTA clears signal on disk via MCP and opens focal view, `Dismiss` clears signal on disk and rests on `#calmAmbientStrip` with zero popups).

## Tasks & Acceptance

**Execution:**
- [x] `assets/panel.html` -- Add `DESIGN.md`-tokenized CSS, accessible markup, state rendering, and keyboard/click event wiring for `#calmAmbientStrip` and `#milestoneBanner` inside `#calmFocalStage` -- delivers the quiet-by-default resting strip, milestone-only banner, and consume-once inspect/dismiss integration with zero unsolicited routine popups or C1/C3 violations.
- [x] `tests/theme-parity.test.mjs` -- Add dual-theme token parity and host-toggle tests for `.calm-ambient-strip` (pulse token mapping + zero CSS transitions) and `.milestone-banner` (`--accent-border`, `--bg-card`, `--rounded-md`) -- proves both surfaces honor Night-Watch Dark and Field Desk Light parity.
- [x] `tests/panel-a11y.test.mjs` -- Add static contract and DOM interaction tests for milestone-only banner binding, strip pulse states, `Enter`/`Space`/`click` activation, `:focus-visible` focus rings, focus restoration on Dismiss/CTA/Back, and zero routine-turn toasts -- verifies accessibility and behavioral edges.
- [x] `tests/cockpit-e2e.test.mjs` -- Add real hook-to-MCP-to-panel E2E tests comparing a 1-file routine turn and a 3-file milestone turn, asserting exactly one banner surface on milestone, zero popups/toasts on routine turns, strip expansion, and disk-persisted auto-clear via CTA and Dismiss -- proves end-to-end HUD rhythm.

**Acceptance Criteria:**
- Given a completed routine 1-file turn (`user-prompt` -> `post-tool` -> `stop` -> panel mount via real `scripts/mcp-server.mjs`), when the panel renders, then `#calmAmbientStrip` is the resting surface (`Live on disk · Quiet`, `is-live`), `#milestoneBanner` and `#day1OverviewView` remain hidden, and `#toastBanner` has no `.visible` class (zero popups on routine turns).
- Given a resting `#calmAmbientStrip` when a tracked file on disk is edited and state refreshes, then the strip flips synchronously without CSS transitions to `is-stale` (`dashed --stale-stroke`, `0.78` opacity, `Edited on disk · Quiet`); activating the strip via `click`, `Enter`, or `Space` expands `#day1OverviewView` with focus on `#actionExplainChanges`.
- Given a multi-file milestone turn (`>= 3` distinct files -> `stop` -> panel mount), when the panel renders, then **exactly one** `#milestoneBanner` surface appears with sky `--accent-border` and the touched-file scope summary, while `#calmAmbientStrip` and `#day1OverviewView` stay hidden and zero toasts appear.
- Given a visible `#milestoneBanner`, when the user activates `Explain what just changed` or `Dismiss` via `click`, `Enter`, or `Space`, then `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })` clears the signal on disk, CTA opens `#focalStubView` (and returning via `← Back`/`Escape` focuses `#calmAmbientStrip`), Dismiss transitions to `#calmAmbientStrip` with focus and zero toasts, and a fresh panel reopen remains quiet.
- Given `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs`, when all verification checks run, then all suites exit `0` with `0` failures, `tests/panel-shell-lint.test.mjs` passes with `0` C1/C3 violations, and all 4 version locations remain synced to `0.4.0`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

- **Single-surface arbitration across Day-1, Cold-Start Flow 5, Milestone, and Routine:** Fresh installs (`turnCount === 0` and no `lastInspectedAt`) open directly to `#day1OverviewView` per `EXPERIENCE.md:89` (preserving Story 13.2 E2E). Cold-starts with `state.resumeRecap` render `#day1OverviewView` + `#resumeRecapSlot` per `EXPERIENCE.md:176` and Story 13.3 E2E without duplicating `#milestoneBanner`; `#milestoneBanner` renders on `milestone` signals (or bare `cold-start` signals lacking `resumeRecap`). Routine turns (`turnCount > 0` or post-inspect, no active signal) collapse to `#calmAmbientStrip` unless expanded by user click (`uiState.ambientExpanded`), resetting automatically on a newer `turnCount` or `activeSignal.id`.
- **No-transition pulse parity on `#calmAmbientStrip`:** Mirroring Story 9.3 (`assets/panel.html:432-435`), `.calm-ambient-strip` omits CSS `transition` on border/opacity so live/stale/degraded swaps complete synchronously in the render pass (`<500ms`), and uses static child elements updated via `.textContent` to avoid listener loss or raw HTML interpolation.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, 0 failures (proves `panel-shell-lint.test.mjs`, `theme-parity.test.mjs`, `panel-a11y.test.mjs`, `cockpit-e2e.test.mjs`, and all backend/transport suites pass).
- `node scripts/check-version-sync.mjs` -- expected: exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` -- expected: exit `0` (`✓ vibe-debrief v0.4.0 validated`).
