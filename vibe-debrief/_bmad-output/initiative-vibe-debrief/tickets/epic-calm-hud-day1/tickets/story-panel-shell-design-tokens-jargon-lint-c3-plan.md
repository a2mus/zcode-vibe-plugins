---
title: 'Panel shell, design tokens & jargon lint (C3)'
type: feature
ticket: 1
story: '13.1'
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
covers: [R1, C1, C3]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'assets/panel.html'
  - 'tests/helpers.mjs'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/theme-parity.test.mjs'
  - 'tests/panel-a11y.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
warnings:
  - 'WORKING TREE BASELINE (re-verified 2026-12-01, Planning Task #25): HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` plus uncommitted Epics 10-13 and Story 14.1 changes across `AGENTS.md`, `assets/panel.html`, `scripts/`, `skills/`, `commands/`, `tests/`, and epic plans. Full verification gate executed cleanly this session: `node --test "tests/*.test.mjs"` -> exit `0` (`624` tests across `99` suites: `622` pass, `0` fail, `2` skipped win32 filename fixtures, `0` todo); `node scripts/check-version-sync.mjs` -> exit `0` (all 4 version locations synced to `0.4.0`); `node ../scripts/validate.mjs` -> exit `0` (`vibe-debrief v0.4.0` validated, inline panel `<script>` parsed). Targeted run `node --test tests/panel-shell-lint.test.mjs tests/theme-parity.test.mjs tests/panel-a11y.test.mjs tests/cockpit-e2e.test.mjs` -> exit `0` (`78` tests across `16` suites: `78` pass, `0` fail).'
  - 'ALREADY LANDED & VERIFIED ON UNCOMMITTED WORKING TREE (Planning Task #25 audit, 2026-12-01): An earlier pass already implemented every Story 13.1 deliverable in `assets/panel.html` (`2,377` lines), created `tests/panel-shell-lint.test.mjs` (`197` lines), updated `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs`, and `tests/cockpit-e2e.test.mjs`, and marked `tickets.toml` entries `1`-`6` `status = "done"`. CRITICAL PRESERVATION GUARDRAIL: Stories 13.2 (`#day1OverviewView`, `#repoOverviewCard`, `#primaryActionStack`, `#resumeRecapSlot`, focal stubs) and 13.4 (`#milestoneBanner`, `#calmAmbientStrip`) ALREADY live inside `#calmFocalStage` in `assets/panel.html` (`:1007-1065+`), and Stories 13.3/13.5/13.6/14.1 also sit uncommitted in the working tree. The downstream build step MUST NOT overwrite, strip `#calmFocalStage`, or revert uncommitted work; it must audit every Story 13.1 acceptance criterion against the working tree, re-run the full deterministic gate, and only edit files if a genuine uncovered edge case or regression is found.'
  - 'oversized'
deferred:
  - 'Expand Canvas wide-stage promotion (>= 740px wide-canvas-shell) belongs to Epic 17 Stories 3 & 1; Story 13.1 renders the accessible calm-header trigger stub (`#btnExpandCanvas`) only.'
  - 'Export Offline HTML end-to-end wiring (trigger -> vibe_debrief_export_html -> artifact -> status-toast) belongs to Epic 17 Story 2; Story 13.1 renders `#gearExportHtmlBtn` inert-with-tooltip with a recorded cross-reference so it is never dead-on-arrival at release.'
  - 'Day-1 repo-overview-card, primary-action-stack, and server-side git branch derivation belong to Story 13.2 (already landed inside `#calmFocalStage` on the working tree — preserve intact).'
  - 'Full static UI chrome i18n is a post-v1 PM item (Epic Decision 2026-11-29); static chrome stays English-only in v1 while `#gearLanguageSelect` persists `state.language` via `savePersistedState` for engine-generated copy.'
  - 'Agent-facing skill/command rewrites, Stop-hook gating, and the v1 fate of `vibe_debrief_set_persona`/`vibe_debrief_generate_explainer` belong to Stories 13.5-13.6 (already landed on the working tree — preserve intact).'
---

<intent-contract>

## Intent

**Problem:** Epic 13 Story 1 (`R1`, `C1`, `C3`) requires `assets/panel.html` to provide the VibeCompass Calm HUD chrome per `ux-vibecompass-v1/DESIGN.md` — a `44px` sticky `calm-header` (brand, truncated repo/branch pill, `Expand Canvas ↗` stub, `⚙` with `aria-expanded`), a `240px` 3-row `settings-popover` (Theme Auto/Night-Watch Dark/Field Desk Light, Language persisted via `state.language` / `savePersistedState`, inert-with-tooltip `Export Offline HTML` cross-referenced to Epic 17 Story 2; click/outside/Escape close returning focus to `⚙`), a `DESIGN.md`-styled `status-toast` (`aria-live="polite"`, ok/warn/risk borders), 1:1 CSS custom properties seeded from `ux-vibecompass-v1/DESIGN.md` frontmatter across both themes with host-theme + `prefers-color-scheme` sync, removal of the PRD Won't-Do fixed 4-card template and persona badges, and a static C1/C3 lint suite failing on banned jargon and CSP violations.

**Approach:** Direct codebase investigation on `2026-12-01` confirmed that every Story 13.1 deliverable (alongside downstream Stories 13.2-13.6 and 14.1) is already implemented and passing on the uncommitted working tree. This ready-for-dev plan anchors the exact file paths, verified line ranges, and Given/When/Then acceptance criteria so the downstream build step audits every R1/C1/C3 clause against `assets/panel.html` and the four panel test suites without disturbing Stories 13.2-13.6/14.1, fixes any uncovered edge case only if found, and verifies the full deterministic repository gate.

## Boundaries & Constraints

**Always:**
- Keep `assets/panel.html` 100% self-contained and CSP-safe (`C1`): zero external `<script>`, `<link>`, `@import`, `url(http...)`, `fetch`/`XMLHttpRequest`/`WebSocket`, zero `eval`/`new Function`, zero inline `on*=` attributes, zero `window.zcode`; bind events via `addEventListener`; escape every dynamic string with `escapeHtml()`.
- Keep the MCP Apps `window.parent.postMessage` JSON-RPC 2.0 bridge (`ui/initialize`, `ui/notifications/host-context-changed`, `ui/notifications/tool-result`, `ping`, `tools/call`), and preserve `appInfo: { name: "vibe-debrief", version: "0.4.0" }` verbatim (`assets/panel.html:2355`) so `scripts/check-version-sync.mjs` stays green.
- Seed CSS custom properties 1:1 from `ux-vibecompass-v1/DESIGN.md:6-150` frontmatter in `:root` (Night-Watch Dark, all 30 color keys + all 6 `rounded.*` + all 16 `spacing.*`, `assets/panel.html:8-89`) and in `body.theme-light, html[data-theme="light"]` (Field Desk Light, all 29 `-light` color keys, `assets/panel.html:91-140+`), plus preserve backward-compatible aliases (`--ok`, `--warn`, `--purple`, `--bg-primary`, `--bg-secondary`, `--bg-tertiary`, `--success`, `--warning`, `--danger`) mapped to the `DESIGN.md` tokens in both themes.
- Preserve theme precedence from Story 9.3: explicit popover choice (`dark`/`light`) > resolved host theme (`ui/initialize` / `host-context-changed`) > OS `prefers-color-scheme: light` (including live `matchMedia` change events) > Night-Watch Dark default (`assets/panel.html:1333-1347, :2345-2367`).
- Preserve Story 9.3's `freshness-pulse` component (`#freshnessPulseStatus`, `#freshnessPulse`, `#pulseDot`, `#pulseIcon`, `#pulseLabel`, `renderFreshnessPulse`, `handleFreshnessPulseActivate`, 1.5px solid/dashed + 0.78 opacity + icon encoding, no CSS transitions; `assets/panel.html:1051-1057, :1496-1608, :2323-2331`) and all already-landed Story 13.2/13.4 focal surfaces inside `#calmFocalStage` intact.
- Enforce `C3` across all user-facing panel copy (`<title>`, visible DOM text, `aria-label`, `title`, `placeholder`, `alt`, `<option>` labels, script UI sinks): zero occurrences of `STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff`/`FlowDiff` as a label, or any persona name/badge from `PERSONAS`.
- Keep the `44px` sticky `calm-header` single-row with zero off-screen wrapping or horizontal scroll at `320px`, `overflow-wrap: anywhere` on paths/chips, `:focus-visible` `2px solid var(--accent)` (`>= 3:1` on all 5 surfaces in both themes), and `@media (prefers-reduced-motion: reduce)`.
- Keep `#gearLanguageSelect` bound to the existing persisted `state.language` field via `vibe_debrief_set_persona({ language })` -> `savePersistedState` (`assets/panel.html:2201-2221`); keep static UI chrome English-only in v1 (Epic Decision 2026-11-29).
- Keep `#gearExportHtmlBtn` inert-with-tooltip (`aria-disabled="true"`, `data-inert="true"`, explicit `title="Offline HTML export connects in Epic 17 Story 2"`, click/keydown guard issuing zero RPCs; `assets/panel.html:985-995, :2224-2239`).

**Never:**
- Never revert, strip, or overwrite already-landed Story 13.2 (`#day1OverviewView`, `#repoOverviewCard`, `#primaryActionStack`, `#resumeRecapSlot`, focal stubs), Story 13.4 (`#milestoneBanner`, `#calmAmbientStrip`), Stories 13.3/13.5/13.6, or Story 14.1 code/tests on the working tree.
- Never modify `scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `skills/`, `commands/`, or `tests/export-parity.test.mjs` for Story 13.1 — engine persistence (`state.language`, `themePreference`, `savePersistedState`), MCP tools, and HTML export stay read-only in Story 13.1.
- Never reintroduce the legacy 4-card templates (`#bugStoryboardSection`, `#implStoryboardSection`), persona badges/dropdown (`#activePersonaPill`, `#gearPersonaSelect`, `.pill-persona`), `STE-80` toggle (`#gearSteToggleBtn`), `X-Ray` button (`#btnXrayToggle`), `Distill` button (`#btnDistill`), or 3-tab `view-switcher` (`#tabsNav`) in `assets/panel.html`.
- Never wire `Export Offline HTML` to call `vibe_debrief_export_html` in Story 13.1 (Epic 17 Story 2 owns end-to-end export wiring) and never wire `Expand Canvas ↗` to a speculative host transport (Epic 17 owns wide-stage promotion).
- Never add `package.json`, external npm dependencies, or runtime files under `.zcode/`.
- Never create a second plan file with `ticket: 1` inside `epic-calm-hud-day1/tickets/` (`tickets.py` rejects duplicate plans for the same ticket id).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Default open (Night-Watch Dark) | `ui/initialize` omits `hostContext.theme`, `matchMedia` absent or dark, `themePreference: "auto"` | `data-theme="dark"`, `body.theme-light` absent; `44px` sticky `calm-header` (`assets/panel.html:942-962`) shows `VibeCompass`, truncated repo/branch pill, `Expand Canvas ↗`, `⚙` (`aria-expanded="false"`) | No error expected |
| Host light theme & live toggle | `ui/initialize` sends `hostContext.theme: "light"` or `ui/notifications/host-context-changed` toggles `light` <-> `dark` | `body.theme-light` and `html[data-theme="light"]` toggle immediately; all 29 Field Desk Light tokens apply; `resolveThemeTokens()` reflects the active theme | No error expected |
| OS `prefers-color-scheme: light` fallback | `themePreference: "auto"`, `ui/initialize` omits theme, `matchMedia("(prefers-color-scheme: light)")` matches or flips mid-session | Field Desk Light applies automatically; explicit host theme or explicit popover choice (`dark`/`light`) always overrides OS preference | Missing/throwing `matchMedia` falls back safely to dark |
| Repo / branch pill truncation | `state.projectName` + optional `state.repoOverview?.branch \|\| state.gitBranch \|\| state.branch` (including 80+ char names at `320px`) | Displays `${projectName} · ${branch}` (or `${projectName}` if branch absent) with `text-overflow: ellipsis`, full value in `title`, zero horizontal scroll; hides pill when both empty (`assets/panel.html:1613-1639`) | Escaped via `textContent` / `setAttribute`, never raw HTML |
| Settings popover open/close & focus return | Click `⚙` -> click outside -> re-open -> press `Escape` (inside popover or on window) | Open sets `.open`, `aria-expanded="true"`, `aria-hidden="false"`; outside click closes without stealing focus; `Escape` prevents default, closes popover, and returns focus to `#btnGearSettings` (`assets/panel.html:1422-1436, :2127-2171`) | No error expected |
| Theme selection persistence | Change `#gearThemeSelect` to `"light"` (`Night-Watch Dark` / `Field Desk Light` / `Auto`) | Optimistically applies theme, calls `vibe_debrief_set_persona({ themePreference: "light" })`, persists via `savePersistedState`, shows `"ok"` `status-toast`; persists across panel reload even if host sends `"dark"` (`assets/panel.html:2174-2198`) | RPC failure rolls back select + effective theme and shows `"risk"` `status-toast` |
| Language selection persistence & custom code | Change `#gearLanguageSelect` to `"fr"` (or reload with persisted custom code `"ja"`) | Calls `vibe_debrief_set_persona({ language: "fr" })` -> `savePersistedState`; reload via `vibe_debrief_get_state` restores `value === "fr"`; custom persisted codes append escaped `<option>` without `STE-80` suffix; static chrome stays English (`assets/panel.html:1650-1665, :2201-2221`) | RPC failure rolls back `#gearLanguageSelect.value` and shows `"risk"` `status-toast` |
| Inert Export Offline HTML control | Focus or click `#gearExportHtmlBtn` inside `#settingsPopover` | Control has `aria-disabled="true"`, `data-inert="true"`, tooltip `title="Offline HTML export connects in Epic 17 Story 2"`; clicking or pressing Enter/Space prevents default and issues zero `vibe_debrief_export_html` RPC calls (`assets/panel.html:985-995, :2224-2239`) | No throw; never dispatches broken export |
| Status toast variants | `showToast(msg, "ok" \| "warn" \| "risk")` | `#toastBanner` (`role="status"`, `aria-live="polite"`, `aria-atomic="true"`) sets `#toastText.textContent`, swaps `.toast-ok` (`--fresh-stroke`) / `.toast-warn` (`--stale-stroke`) / `.toast-risk` (`--risk-border`), sets `.visible`, auto-clears after timeout (`assets/panel.html:1002-1004, :1400-1420`) | Defaults unknown/omitted variant cleanly to `"ok"` |
| Freshness pulse continuity | `tool-result` or `get_state` carries `live` / `stale` / `degraded` / missing `freshness` | Story 9.3 pulse flips synchronously (`is-live` / `is-stale` / `is-degraded`), hides on missing signal, re-derives on click/Enter via `vibe_debrief_get_state({ refresh: true })` (`assets/panel.html:1496-1608, :2323-2331`) | RPC failure raises `"risk"` toast and keeps prior pulse state |
| Banned jargon or C1 violation (lint self-test) | Synthetic HTML containing `STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff`, `FlowDiff`, persona names/badges, `eval(`, `new Function`, `onclick=`, or external `<script src>` / `<link href>` / `@import` / `fetch(` | `lintPanelShell()` (`tests/panel-shell-lint.test.mjs:113-142`) detects and fails on every violation class while returning `[]` on production `assets/panel.html` | Throws clear assertion error naming the offending pattern/match |

</intent-contract>

## Code Map

Baseline verified `2026-12-01` on the current working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Epics 10-13 & Story 14.1 work):
- `node --test "tests/*.test.mjs"` -> exit `0`; `624` tests across `99` suites (`622` pass, `0` fail, `2` skipped win32 filename fixtures, `0` todo).
- `node --test tests/panel-shell-lint.test.mjs tests/theme-parity.test.mjs tests/panel-a11y.test.mjs tests/cockpit-e2e.test.mjs` -> exit `0`; `78` tests across `16` suites (`78` pass, `0` fail).
- `node scripts/check-version-sync.mjs` -> exit `0`; all 4 version locations synced to `0.4.0`.
- `node ../scripts/validate.mjs` -> exit `0`; `bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated (inline panel `<script>` parsed).

Primary production file (already restructured on the working tree — audit in place, edit only if a gap or regression is found):
- `assets/panel.html` (`2,377` lines):
  - `:6` `<title>VibeCompass</title>` (zero banned jargon).
  - `:8-140+` CSS `:root` (Night-Watch Dark: 30 `DESIGN.md` color tokens, 6 `rounded.*`, 16 `spacing.*`, legacy aliases) and `body.theme-light, html[data-theme="light"]` (Field Desk Light: 29 `-light` color tokens + re-evaluated legacy aliases).
  - `:196-310` `.calm-header` (`44px` sticky), `.calm-header-brand`, `.calm-header-actions`, and `@media (max-width: 320px)` narrow-viewport guards.
  - `:942-998` `<header class="calm-header" id="calmHeader" role="banner">`, `#panelTitle`, `#panelRepoPill`, `#btnExpandCanvas`, `#btnGearSettings` (`aria-expanded="false"`, `aria-controls="settingsPopover"`, `aria-haspopup="dialog"`), and 3-row `#settingsPopover` (`role="dialog"`, `aria-hidden="true"`, `#gearThemeSelect`, `#gearLanguageSelect`, inert `#gearExportHtmlBtn` with `aria-disabled="true"` / `data-inert="true"` / Epic 17 Story 2 tooltip).
  - `:1001-1058` `<main class="calm-main" id="calmMain">`, `#toastBanner` (`role="status"`, `aria-live="polite"`, `aria-atomic="true"`), `#calmFocalStage` (hosting Story 13.4 `#milestoneBanner` / `#calmAmbientStrip`, Story 13.2 `#day1OverviewView` / `#repoOverviewCard` / `#primaryActionStack` / `#resumeRecapSlot`, and Story 9.3 `#freshnessPulseStatus` / `#freshnessPulse`).
  - `:1259-1677` `resolveThemeTokens`, `applyEffectiveTheme`, `showToast`, `setSettingsPopoverOpen`, `renderFreshnessPulse`, `handleFreshnessPulseActivate`, `renderHeaderMeta`, popover sync (`gearThemeSelect` / `gearLanguageSelect`), and RPC sync error toasts.
  - `:2118-2367` Event wiring (popover open/close, outside click, `Escape` focus return to `#btnGearSettings`, persisted Theme & Language selects with rollback on RPC error, inert `#gearExportHtmlBtn` click/keydown guard, `#btnExpandCanvas` stub toast, Story 9.3 `#freshnessPulse` click/Enter, `matchMedia` change sync, and `ui/initialize` with `appInfo: { name: "vibe-debrief", version: "0.4.0" }`).

Story 13.1 test files (already implemented and passing on the working tree — audit in place, edit only if a gap or regression is found):
- `tests/panel-shell-lint.test.mjs` (`197` lines):
  - `:8-58` `BANNED_JARGON_PATTERNS` (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `FlowDiff`, `Diff`, and all `PERSONAS` names/badges), `C1_VIOLATION_PATTERNS` (11 CSP/security checks), and `REMOVED_LEGACY_IDS` (8 legacy v0.4.0 Cockpit IDs).
  - `:60-142` `extractUserFacingCopy()` and `lintPanelShell()`.
  - `:144-197` `describe("Story 13.1 — Panel shell C1 & C3 static lint")` (passes on `assets/panel.html`, rejects every banned C3 term and every C1 violation in synthetic hostile fixtures).
- `tests/theme-parity.test.mjs` (`1,019` lines):
  - `:420-637` `DESIGN.md` Dark HUD tokens, Field Desk Light tokens, 100% `ux-vibecompass-v1/DESIGN.md` frontmatter coverage parser (`:525`), legacy aliases, hardcoded hex ban, and WCAG 2.1 AA contrast floors.
  - `:638-689` Calm HUD CSP static safety, host theme sync, OS `prefers-color-scheme: light` fallback, and `resolveThemeTokens()` empty-style fallback.
  - `:690-890` Story 9.3 `freshness-pulse` dual-theme parity (plus `:891-966` Story 13.4 parity — preserve intact).
- `tests/panel-a11y.test.mjs` (`1,616` lines):
  - `:73-140` Story 4.1 & 13.1 landmarks (`role="banner"`, `44px` sticky, `320px` overflow/wrap guard, `#btnGearSettings` / `240px` `#settingsPopover`, `#toastBanner` live region & border tokens, `prefers-reduced-motion`, legacy ID removal).
  - `:142-176` `:focus-visible` `2px solid var(--accent)` and `>= 3:1` contrast across all 5 surfaces in both themes.
  - `:634-776` Interactive Calm HUD popover toggle, outside-click close, `Escape` focus return, truncated repo/branch pill, `status-toast` variants, Language persistence + round-trip + English static chrome, RPC rollback, and inert `Export Offline HTML` tooltip + zero-RPC guard.
  - `:777-1141` Story 9.3 `freshness-pulse` ARIA/keyboard suite (plus `:1142-1616` Stories 13.2 & 13.4 suites — preserve intact).
- `tests/cockpit-e2e.test.mjs` (`1,124` lines):
  - `:488-657` Story 13.1 E2E Calm HUD <-> real spawned `scripts/mcp-server.mjs`: `ui/initialize` handshake + repo pill + live pulse + click re-derive (`:489`), Language selection persisted via real MCP `savePersistedState` to `.zcode/vibe-debrief-state.json` and round-tripped on reopen (`:545`), Theme preference disk round-trip overriding host theme (`:576`), inert `Export Offline HTML` with zero MCP export calls (`:604`), and v0.2.0/v0.3.0 snapshot backward compatibility (`:625`) (plus `:658-1124` Stories 13.2-13.6 E2E suites — preserve intact).

Read-only files (do NOT modify for Story 13.1):
- `scripts/debrief-engine.mjs` -- persists `language` and `themePreference` via atomic `savePersistedState` and returns them in `buildFullPanelState`.
- `scripts/mcp-server.mjs` -- `vibe_debrief_set_persona` validates and persists `language` and `themePreference` and returns `structuredContent: buildFullPanelState(workspaceRoot)`.
- `scripts/check-version-sync.mjs` -- verifies `appInfo.version` in `assets/panel.html` matches the other 3 locations (`0.4.0`).
- `../scripts/validate.mjs` -- validates manifest JSONs, version sync, script syntax, and inline `<script>` parseability in `assets/panel.html`.
- `tests/export-parity.test.mjs`, `tests/transports-and-sync.test.mjs`, `tests/debrief-engine.test.mjs`, `tests/atomic-state.test.mjs`, `tests/live-repo-engine.test.mjs`, `tests/anti-rot-engine.test.mjs`, `tests/vibecompass-transports.test.mjs`, `tests/agent-contract-lint.test.mjs`, `tests/change-inspector.test.mjs` -- do not touch; all must stay green.

## Tasks & Acceptance

**Execution (audit-first on already-landed working tree; edit only if an uncovered edge case or regression is found):**
- [ ] `assets/panel.html` -- Audit the Calm HUD shell against `ux-vibecompass-v1/DESIGN.md` and `epic-calm-hud-day1.md` R1/C1/C3: confirm all 30 Dark + 29 Light color tokens, 6 `rounded.*`, 16 `spacing.*`, and legacy aliases (`:8-140+`), `44px` sticky `calm-header` (`:942-962`), `240px` 3-row `#settingsPopover` with persisted Theme/Language and inert-with-tooltip `#gearExportHtmlBtn` (`:965-997, :2174-2239`), `#toastBanner` `aria-live="polite"` with ok/warn/risk borders (`:1002-1004, :1400-1420`), `Escape` focus return to `#btnGearSettings` (`:2140-2171`), preserved Story 9.3 `freshness-pulse` (`:1051-1057, :1496-1608, :2323-2331`), preserved `appInfo: { name: "vibe-debrief", version: "0.4.0" }` (`:2355`), and zero disturbance to Stories 13.2/13.4 markup inside `#calmFocalStage`. Edit only if a defect is found.
- [ ] `tests/panel-shell-lint.test.mjs` -- Audit the C1/C3 static linter (`:1-197`) to verify it scans `<title>`, visible DOM text (including `<option>` labels), user-facing attributes (`aria-label`, `title`, `placeholder`, `alt`), and script UI sinks against all banned jargon (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff`/`FlowDiff`, all `PERSONAS` names/badges), all C1 CSP/external-resource violations, and all 8 removed legacy Cockpit IDs, with negative fixture tests for each class. Extend only if a gap is found.
- [ ] `tests/theme-parity.test.mjs` -- Audit token-parity coverage (`:420-890`) to confirm 100% of `ux-vibecompass-v1/DESIGN.md` frontmatter color, rounded, and spacing token names are asserted in both Dark HUD and Field Desk Light, WCAG AA contrast floors pass on all 5 surfaces, host-theme and `prefers-color-scheme` sync pass, and Story 9.3 `freshness-pulse` parity tests remain intact. Edit only if a gap is found.
- [ ] `tests/panel-a11y.test.mjs` -- Audit Calm HUD a11y assertions (`:73-176, :634-1141`) confirming `<header role="banner">`, `320px` narrow-viewport guards, `#btnGearSettings` `aria-expanded`, `#settingsPopover` outside-click close and `Escape` focus return, `#toastBanner` `aria-live="polite"` ok/warn/risk borders, Language persistence + rollback + English chrome, inert `Export Offline HTML` zero-RPC guard, `:focus-visible` `>= 3:1` rings, `prefers-reduced-motion`, and Story 9.3 pulse parity. Edit only if a gap is found.
- [ ] `tests/cockpit-e2e.test.mjs` -- Audit real-MCP E2E tests (`:488-657`) confirming `ui/initialize` handshake + repo pill + live pulse click re-derive, Language selection persisted to `.zcode/vibe-debrief-state.json` via `savePersistedState` and round-tripped on reopen, Theme preference disk round-trip overriding host theme, inert `Export Offline HTML` zero-RPC behavior, and v0.2.0/v0.3.0 snapshot compatibility. Edit only if a gap is found.
- [ ] Verification gate -- Run `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` and confirm exit `0` across all three commands without disturbing any uncommitted work.

**Acceptance Criteria:**
- Given `assets/panel.html` and `ux-vibecompass-v1/DESIGN.md`, when `node --test tests/theme-parity.test.mjs` runs, then every frontmatter color token (30 Dark, 29 Light), rounded token (6), and spacing token (16) matches 1:1 in `:root` and `body.theme-light, html[data-theme="light"]`, WCAG AA contrast floors (`>= 4.5:1` text, `>= 3:1` focus/accents) pass on all five surfaces in both themes, and both host-theme notifications and `prefers-color-scheme: light` switch themes cleanly.
- Given `assets/panel.html`, when `node --test tests/panel-shell-lint.test.mjs` runs, then zero banned user-facing terms (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff`/`FlowDiff` as labels, or persona names/badges) appear in panel copy, zero legacy 4-card or persona badge elements exist, zero `eval`/`new Function`/inline `on*=`/external references exist, and synthetic hostile snippets cause the lint to fail.
- Given the mounted Calm HUD panel, when `node --test tests/panel-a11y.test.mjs` opens `⚙`, clicks outside, re-opens `⚙`, and presses `Escape`, then `aria-expanded` and `aria-hidden` track open/closed state accurately, `Escape` returns focus to `#btnGearSettings`, and `#toastBanner` announces status updates through `role="status"` + `aria-live="polite"` with ok/warn/risk border classes.
- Given the mounted Calm HUD panel connected to the real MCP server in an isolated temp workspace, when `node --test tests/cockpit-e2e.test.mjs` selects `"fr"` in the Language dropdown and reopens the panel, then `.zcode/vibe-debrief-state.json` persists `language: "fr"` via `savePersistedState`, the reloaded panel restores `"fr"` in `#gearLanguageSelect`, and static UI chrome stays in English.
- Given the `settings-popover` `Export Offline HTML` item (`#gearExportHtmlBtn`), when inspected and activated via click, Enter, or Space in Story 13.1, then it exposes a tooltip referencing Epic 17 Story 2, carries `aria-disabled="true"` and `data-inert="true"`, and issues zero `vibe_debrief_export_html` RPC calls.
- Given the full repository gates, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` runs, then every test suite passes (0 failures), all 4 version locations remain synced to `0.4.0`, and `../scripts/validate.mjs` parses the inline panel `<script>` cleanly.

## Implementation Notes

- Verified `2026-12-01` (Planning Task #25): All Story 13.1 production and test deliverables are already present and green on the uncommitted working tree (`assets/panel.html`, `tests/panel-shell-lint.test.mjs`, `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/cockpit-e2e.test.mjs`), alongside downstream Stories 13.2-13.6 and 14.1. Preserved `tickets.toml` (`status = "done"`) untouched per planning-only policy.

## Plan Change Log

- `2026-12-01` (Build Task #26, oneshot/no-review): Audit-first build pass completed with zero production edits needed — every R1/C1/C3 clause verified in place on the working tree (`assets/panel.html` token blocks `:8-145`, `calm-header` `:942-998`, `#settingsPopover` 3 rows incl. inert `#gearExportHtmlBtn`, `#toastBanner` `:1002-1004`, `appInfo` `:2355`; Stories 13.2/13.4 markup inside `#calmFocalStage` preserved intact). Full deterministic gate re-run and green: `node --test "tests/*.test.mjs"` exit `0` (`624` tests / `99` suites / `622` pass / `0` fail / `2` skipped win32 fixtures at `tests/live-repo-engine.test.mjs:600,1430`); targeted Story 13.1 suites exit `0` (`78` pass); named gate assertions verified passing (`aria-expanded`/Escape focus return `tests/panel-a11y.test.mjs:635`, toast live region `:111` + `:689`, Language persist/round-trip `tests/cockpit-e2e.test.mjs:545` + `tests/panel-a11y.test.mjs` set_persona round-trip, 100% DESIGN.md frontmatter coverage `tests/theme-parity.test.mjs:525`, banned-C3 fixture rejection `tests/panel-shell-lint.test.mjs`); `node scripts/check-version-sync.mjs` exit `0` (`0.4.0` x4); `node ../scripts/validate.mjs` exit `0` (inline panel `<script>` parsed). Tracker synced: `tickets.toml` entry 1 already `status = "done"` (untouched); frontmatter `status` raised `ready-for-dev` -> `done`.
- `2026-12-01` (Planning Task #25): Re-audited plan against the live working tree, updated frontmatter `status: ready-for-dev` for queue handoff without creating a duplicate `ticket: 1` plan file, refreshed all Code Map file sizes and line citations (`assets/panel.html` `2,377` lines vs pre-refactor `6,368` lines), recorded the already-landed verification baseline (`624` tests, `622` pass, `0` fail, `2` skipped), and added an explicit preservation guardrail preventing the downstream build step from overwriting already-landed Stories 13.2-13.6 and 14.1 work.

## Review Triage Log

## Design Notes

- **1:1 `DESIGN.md` token conversion:** `ux-vibecompass-v1/DESIGN.md` encodes alpha washes as 8-digit hex (`#rrggbbaa`) while CSS uses `rgba(r, g, b, a)` with 2-decimal alpha (`Math.round(byte / 255 * 100) / 100`, matching Story 9.3's convention). `--ok`, `--warn`, `--purple`, and legacy aliases map to `--fresh`, `--stale`, `--guide`, and surface tokens in both `:root` and `body.theme-light, html[data-theme="light"]` (`assets/panel.html:67-84, :128-140+`) so Story 9.3's pulse assertions remain green without churn.
- **C3 jargon lint boundary vs internal protocol identifiers:** Internal MCP tool names (`"vibe_debrief_get_state"`, `"vibe_debrief_set_persona"`), `appInfo: { name: "vibe-debrief", version: "0.4.0" }`, and JS state keys (`currentDebrief`, `debrief`) are preserved by `AD-1`/`AD-6` and `scripts/check-version-sync.mjs`. `extractUserFacingCopy()` (`tests/panel-shell-lint.test.mjs:60-111`) scans `<title>`, visible HTML text nodes, user-facing HTML attributes (`aria-label`, `title`, `placeholder`, `alt`), and script UI string sinks (`showToast`, `setButtonBusy`, `.textContent`, `.innerHTML`, `setAttribute("aria-label"|"title"|"placeholder", ...)`, `visibleLabel`/`ariaLabel`), catching every user-visible leak without false positives on protocol identifiers.
- **Inert-with-tooltip `Export Offline HTML` accessibility:** `#gearExportHtmlBtn` uses `aria-disabled="true"` + `data-inert="true"` + `.is-inert` styling + `title="Offline HTML export connects in Epic 17 Story 2"` + click/keydown early-return guard (`assets/panel.html:985-995, :2224-2239`) instead of native `disabled`, allowing keyboard and screen-reader users to focus the control and read its tooltip while issuing zero `vibe_debrief_export_html` RPCs.
- **Legacy Cockpit test realignment boundary:** `tests/panel-a11y.test.mjs`, `tests/theme-parity.test.mjs`, and `tests/cockpit-e2e.test.mjs` were realigned from removed v0.4.0 Cockpit HUD widgets (`#bugStoryboardSection`, `#implStoryboardSection`, `#activePersonaPill`, `#gearPersonaSelect`, `#gearSteToggleBtn`, `#tabsNav`, active `#gearExportHtmlBtn`) to the Calm HUD shell while preserving every Epic 3/4/9.3 invariant and keeping Stories 13.2-13.6 suites green.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, `0` failures (`tests/theme-parity.test.mjs` proves 1:1 `DESIGN.md` token parity in both themes, `tests/panel-shell-lint.test.mjs` finds `0` banned C3 terms and `0` C1 violations, `tests/panel-a11y.test.mjs` proves gear `aria-expanded`, popover focus return, toast live region, inert Export, and Story 9.3 pulse parity, and `tests/cockpit-e2e.test.mjs` proves Language persistence and round-trip against real `scripts/mcp-server.mjs`).
- `node scripts/check-version-sync.mjs` -- expected: exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` -- expected: exit `0` (`vibe-debrief v0.4.0 validated`, confirming the inline `<script>` in `assets/panel.html` parses cleanly).
