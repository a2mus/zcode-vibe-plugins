---
title: 'Refine & Synchronize UX Design Specifications (v0.4.0 Views, Flows & Mockup Consistency)'
type: ux
ticket: ux-refine-sync-v0.4.0
created: '2026-11-29'
updated: '2026-11-30'
status: done
route: oneshot
route_source: queue
review: none
risk: low
covers: [R10, R11, R14, R15, R16, R17, R18]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-cockpit-hud-core/tickets/plan-ux-enhance-views-flows-v0.4.0.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/ux-vibe-debrief.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/.memlog.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/mockups/cockpit-hud.html'
---

# BMAD Queue Task #4 — Refine & Synchronize UX Design Specifications

## Intent

Synchronize the `v0.4.0` UX specifications (`ux-vibe-debrief.md`, `EXPERIENCE.md`, `DESIGN.md`, `.memlog.md`, and `mockups/cockpit-hud.html`) with `plan-ux-enhance-views-flows-v0.4.0.md` and the current `scripts/debrief-engine.mjs` / `assets/panel.html` implementation without modifying or colliding with the separate `ux-vibecompass-v1` v1 UX spines created in Queue Task #2.

## Changes Delivered

- `_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/mockups/cockpit-hud.html`
  - Extended the `html[data-theme="light"]` semantic wash `color: var(--text-primary)` contrast overrides to `.radar-summary .sym`, `.pop-chip:hover`, `.wait-badge.question`, `.action-chip:hover`, and `.concept-pill:hover` so the interactive prototype matches `assets/panel.html` and `DESIGN.md`.
- `_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/EXPERIENCE.md`
  - Updated `updated: 2026-11-29` and aligned the low-confidence `Clarify` model discovery reference in `State Patterns` to `discoverCheapestEnabledModels` (retaining `discoverLightweightGeminiModels` as the compatibility alias per `scripts/debrief-engine.mjs:3259,3394`).
- `_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/ux-vibe-debrief.md`
  - Updated `updated: 2026-11-29`, linked `plan-ux-enhance-views-flows-v0.4.0.md` in `UX Audit & Sync Plans`, and added a clear lineage note pointing to `../ux-vibecompass-v1/ux-vibecompass-v1.md` as the separate next-generation `VibeCompass v1` track.
- `_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/.memlog.md`
  - Appended synchronization decision and event entries (38 total entries) via `_bmad/scripts/memlog.py`.

## Verification (executed 2026-11-29)

- Python token cross-reference check across `ux-vibe-debrief/{DESIGN.md,EXPERIENCE.md,ux-vibe-debrief.md}`: `511` `{...}` references checked, `0` missing.
- `node --check scripts/check-version-sync.mjs && node --check scripts/debrief-engine.mjs && node --check scripts/mcp-server.mjs && node --check scripts/hook-runner.mjs && node --check scripts/live-repo-engine.mjs && node --check scripts/anti-rot-engine.mjs` — exit `0`.
- `node --test "tests/*.test.mjs"` — exit `0` (`283` tests across `52` suites: `283` pass, `0` fail, `0` skipped, `0` todo).
- `node scripts/check-version-sync.mjs` — exit `0` (`0.4.0` synced across all 4 canonical locations).
- `node ../scripts/validate.mjs` — exit `0` (`bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated).

## 2026-11-30 Synchronization & Light-Cascade Parity Pass (Queue Task #1)

### Additional Changes Delivered

- `scripts/debrief-engine.mjs` (`generateStandaloneHtmlArtifact`)
  - Moved the `@media (prefers-color-scheme: light)` semantic wash `color: var(--text-primary)` overrides to the end of `<style>` (after all base rules) so CSS cascade no longer shadows them in light mode, and added `.sym` plus `.wait-badge.none`, `.wait-badge.blocked`, `.wait-badge.choice`, `.wait-badge.action`, `.wait-badge.reply`.
- `assets/panel.html`
  - Updated `#btnDismissMissingBanner` click handler to restore keyboard focus to `#tabBtnHud` (matching `Escape` dismissal behavior).
- `_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/mockups/cockpit-hud.html`
  - Added `html[data-theme="light"] .sym` alongside `.radar-summary .sym` for light-mode contrast parity.
- `_bmad-output/initiative-vibe-debrief/ux-vibe-debrief/{DESIGN.md,EXPERIENCE.md,ux-vibe-debrief.md,.memlog.md}`
  - Updated `updated: 2026-11-30`, linked `../ux-vibecompass-v1/DESIGN.md` lineage in `DESIGN.md` and `plan-ux-refine-sync-v0.4.0.md` in `ux-vibe-debrief.md`, documented the CSS cascade rule for `generateStandaloneHtmlArtifact` (`@media (prefers-color-scheme: light)` after base rules, including `.sym` and `.wait-badge.*`) and `×`/`Escape` `missing-banner` focus return to `#tabBtnHud`, and appended entries 39–40 to `.memlog.md` via `_bmad/scripts/memlog.py`.
- `tests/export-parity.test.mjs` & `tests/panel-a11y.test.mjs`
  - Asserted light-mode semantic wash cascade placement (after base `.wait-badge.none` and `.sym` rules, including `.sym` and `.wait-badge.*`) and `#btnDismissMissingBanner` `×` click focus restoration to `#tabBtnHud`.

### Verification (executed 2026-11-30)

- Token cross-reference check across `ux-vibe-debrief/{DESIGN.md,EXPERIENCE.md,ux-vibe-debrief.md}`: `146` tokens, `517` `{...}` refs checked, `0` missing.
- `node --check scripts/check-version-sync.mjs && node --check scripts/debrief-engine.mjs && node --check scripts/mcp-server.mjs && node --check scripts/hook-runner.mjs && node --check scripts/live-repo-engine.mjs && node --check scripts/anti-rot-engine.mjs` — exit `0`.
- `node --test "tests/*.test.mjs"` — exit `0` (`445` tests across `78` suites: `445` pass, `0` fail, `0` skipped, `0` todo).
- `node scripts/check-version-sync.mjs` — exit `0` (`0.4.0` synced across all 4 canonical locations).
- `node ../scripts/validate.mjs` — exit `0` (`bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated).
