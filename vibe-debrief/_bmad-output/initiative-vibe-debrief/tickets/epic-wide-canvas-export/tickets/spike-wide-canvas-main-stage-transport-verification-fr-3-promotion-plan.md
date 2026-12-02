---
title: 'Wide-canvas main-stage transport verification (FR-3 promotion)'
type: feature
ticket: '3'
created: '2026-12-02'
status: built
baseline_revision: '111f2e297ea73e3a7d57cfbf9b629802507a5c7f'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran:
  - quick
review_loop_iteration: 0
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/epic-wide-canvas-export.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `EXPERIENCE.md` defines the Wide On-Demand Canvas (`FR-3`) as a `>= 740px` ZCode main stage, while the panel opens in a `320–460px` sidebar iframe with no verified host promotion transport. Story 17.1 cannot be pulled until the mechanism or fallback is confirmed.

**Approach:** Record the ZCode Desktop MCP-App transport audit in `epic-wide-canvas-export.md` `## Notes` with protocol/host evidence, obtain PO sign-off on the decided branch, file a host feature request if Branch `(b)`, and update Story 17.1 (`tickets.toml` `id = 1`) before pull. Ship zero production code.

## Boundaries & Constraints

**Always:**
- Ship zero edits to `assets/panel.html`, `scripts/*.mjs`, `hooks/`, `skills/`, `commands/`, `.zcode-plugin/plugin.json`, or `tests/*.test.mjs`.
- Decide solely from verified ZCode host code, `@modelcontextprotocol/ext-apps` schemas, and plugin precedents.
- Record one branch (`(a)` or `(b)`) in `epic-wide-canvas-export.md` `## Notes` and align `R1`, `Done when` #1, and `tickets.toml` `id = 1` before Story 17.1 is pulled.
- Keep `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` and `node ../scripts/validate.mjs` green.

**Never:**
- Implement Story 17.1 (`wide-canvas-shell`, continuity state) or Story 17.2 (export) in this spike.
- Claim `ui/request-display-mode`, `ui/notifications/size-changed`, or `::visualize` promotes a sidebar MCP App to `>= 740px` main stage.

## I/O & Edge-Case Matrix

| Scenario | Verified Evidence | Branch | Required Updates |
| --- | --- | --- | --- |
| Main-stage promotion supported | Host RPC promotes `plugin-ui` iframe to `>= 740px` main stage | `(a)` | `epic-wide-canvas-export.md` Notes; `tickets.toml` `id = 1` |
| Main-stage promotion absent | Host limits MCP Apps to `inline`/`fullscreen` (side pane); `size-changed` ignores width; Side Pane Full View is shell-only | `(b)` | `epic-wide-canvas-export.md` (`## Notes`, `PO Sign-Off:`, `R1`, `Done when`); `host-feature-request-fr3-main-stage-promotion.md`; `deferred-work.md`; `tickets.toml` `id = 1, 3` (and handoff note on `id = 2`) |

**PO Decision (2026-12-02):** Confirmed **Branch (b) Option A (Adaptive `wide-canvas-shell` + Export HTML Fallback)**. Restate v1 `FR-3` so `Expand Canvas ↗`/`Dock to Sidebar` toggles an in-panel `wide-canvas-shell` (stacked at `320–460px` sidebar width; auto-unlocking `740–959px` stacked / `>= 960px` `~62/38` `760px`-viewBox split if the user widens ZCode's pane or toggles Side Pane Full View, plus an Export Offline HTML shortcut), backed by Story 17.2's standalone HTML export (`max-width: 1080px`). Record a Story 17.2 handoff note clarifying what offline-browser interactions/feedback actions work locally (local zoom/flow/proof/study-guide toggles, `<file>:<line>` copy/scroll, and optional local feedback notes + copy-prompt-back-to-ZCode) vs. live ZCode-only writes.

</frozen-after-approval>

## Code Map

Baseline (`111f2e297ea73e3a7d57cfbf9b629802507a5c7f`): `726` tests (`724` pass, `2` skipped, `0` fail); version sync (`0.4.0`) and `../scripts/validate.mjs` exit `0`.

Audit findings (read-only):
- `C:\Users\mus\AppData\Local\Programs\ZCode\resources\app.asar` (`out/renderer/assets/styles-CcuRr74i.js`, `Spe`/`Cpe`/`cme`/`jrt`/`Fot`/`Xut`/`Yut`): MCP Apps support only `"inline"` (chat card) and `"fullscreen"` (Right Side Pane `plugin-ui` tab); `"pip"` is rejected. In side pane (`jrt`), `displayMode` is already `"fullscreen"` (`ui/request-display-mode("fullscreen")` = no-op; `"inline"` closes tab). `ui/notifications/size-changed` (`cme`) ignores `width` and ignores `height` in side-pane `fill` mode. `side-pane-full-view-toggle` (`Yut`/`Xut`) widens the pane via desktop UI only (`sidePaneFullViewByOwner`), with zero MCP-App RPC trigger.
- `C:\Users\mus\.zcode\cli\plugins\cache\zcode-plugins-official\*`: zero `requestDisplayMode` calls; `zcode-site/0.5.1` uses `@container` queries; `visualize/0.1.2` (`::visualize`) needs AI chat + `window.zcode`, violating `FR-6` and CSP.
- `../bmad-companion/assets/panel.html` (`1865-1962`, `#overlayLayer` `2858-3149`) & `architecture-bmad-companion.md:108` (`AD-9`/`OQ-6`): confirms `displayMode: "fullscreen"` = right sidebar; uses in-iframe overlays.
- `assets/panel.html` (`62-64`, `1694-1698`, `3018-3020`, `9595-9600`, `10178-10197`): defines `--wide-canvas-min-width: 740px`, `--wide-diagram-viewbox-width: 760px`, `#btnExpandCanvas` stub, and `availableDisplayModes: ["inline", "fullscreen"]`.

Files to update (under `_bmad-output/initiative-vibe-debrief/`):
- `tickets/epic-wide-canvas-export/epic-wide-canvas-export.md`
- `tickets/epic-wide-canvas-export/tickets/tickets.toml`
- `tickets/epic-wide-canvas-export/host-feature-request-fr3-main-stage-promotion.md`
- `deferred-work.md`

## Tasks & Acceptance

**Execution:**
- [x] `epic-wide-canvas-export.md` -- Record Branch `(b)`, host/plugin citations, `PO Sign-Off:` FR-3 restatement, `EXPERIENCE.md` deviation, and feature-request link in `## Notes`; align `R1` and `Done when` #1 -- satisfies Done-when #1.
- [x] `host-feature-request-fr3-main-stage-promotion.md` & `deferred-work.md` -- File ZCode host feature request for wide/main-stage promotion RPC and log in `deferred-work.md` -- completes Branch `(b)` handoff.
- [x] `epic-wide-canvas-export/tickets/tickets.toml` -- Restrict `id = 1` (`description`, `verify`) to PO-signed Branch `(b)` and confirm Epic 18 `id = 1` aligns -- unblocks Story 17.1.
- [x] Gate -- Verify `git diff -- assets/panel.html scripts/ tests/ hooks/ skills/ commands/` is empty and run `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs`.

**Acceptance Criteria:**
- Given `epic-wide-canvas-export.md` `## Notes`, when read, then Branch `(b)` is recorded with Electron/plugin evidence, `PO Sign-Off:`, `EXPERIENCE.md` deviation, and links to the feature request and `deferred-work.md`.
- Given `tickets.toml` `id = 1`, when read, then `description` and `verify` match only the PO-signed Branch `(b)` contract.
- Given the repo after the spike, when `git diff` and the verification gate run, then zero runtime/test files changed and all commands exit `0`.

## Implementation Notes

- Recorded **Branch (b) Option A** (ZCode lacks sidebar-to-main-stage promotion RPC in v1) with verified ZCode Desktop `app.asar` (`styles-CcuRr74i.js`), official plugin, `bmad-companion`, and `assets/panel.html` evidence, `PO Sign-Off:`, `EXPERIENCE.md` deviation, and Story 17.2 offline-vs-live boundary in `epic-wide-canvas-export.md`.
- Filed `host-feature-request-fr3-main-stage-promotion.md` and appended the follow-up item to `deferred-work.md`.
- Marked `tickets.toml` `id = 3` `status = "done"`, updated `id = 1` and `id = 2` (plus `epic-wide-canvas-export.md` `## Description`, `R1`, `R2`, `Done when` #1/#3) after the Quick review patches so Story 17.1 renders the shell's `Export Offline HTML` shortcut inert-with-tooltip and Story 17.2 wires & e2e-tests both export triggers.
- Zero runtime, hook, skill, command, manifest, or test files were modified by this spike; `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` all exited `0` after the final patches.

## Plan Change Log

## Review Triage Log

- `[quick]` **medium -> patch** — `tickets/tickets.toml` (`id = 1`, `id = 2`) & `epic-wide-canvas-export.md` (`R1`, `R2`, `Done when` #3): Story 17.1 (`id = 1`) introduces an `Export Offline HTML` shortcut inside `wide-canvas-shell` before Story 17.2 runs (`after = [1, "15.1"]`) without defining wiring ownership, while Story 17.2 (`id = 2`, `R2`, `Done when` #3) only covers the `settings-popover` `'Export Offline HTML'` control. Verified against `epic-calm-hud-day1/tickets/tickets.toml:11` and `assets/panel.html:3050-3060,9576-9592`; patch clarifies Story 17.1 renders the shell shortcut inert-with-tooltip and Story 17.2 wires & e2e-tests both controls.
- `[quick]` **medium -> patch** — `epic-wide-canvas-export.md` (`## Description`, line 21): Pre-spike wording ("A story-3 spike runs FIRST and records how — or whether — the sidebar MCP-App is promoted onto the host's >= 740px main stage" and "and inspector expand triggers") contradicts `R1`, `Done when` #1, `PO Sign-Off`, and `tickets.toml` `id = 1`. Verified at `epic-wide-canvas-export.md:21` vs `:29,39,62`; patch aligns `## Description` with the resolved Branch `(b)` Option A contract.
- `[quick]` **low -> rejected** — `spike-wide-canvas-main-stage-transport-verification-fr-3-promotion-plan.md` (`## Tasks & Acceptance`, `## Implementation Notes`, `## Verification`): Execution checkboxes were still `- [ ]` and `## Implementation Notes` was empty while `tickets.toml` `id = 3` was marked `done`. Verified; rejected from triage patching per review rule ("Reject any finding whose fix is to edit this build's plan").

## Verification

**Commands:**
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -- exit `0`, `0` failures, `0.4.0` synced.
- `node ../scripts/validate.mjs` -- exit `0`.

**Manual checks:**
- Confirm `epic-wide-canvas-export.md`, `host-feature-request-fr3-main-stage-promotion.md`, `deferred-work.md`, and `tickets.toml` (`id = 1`) match Branch `(b)` with zero code edits.
