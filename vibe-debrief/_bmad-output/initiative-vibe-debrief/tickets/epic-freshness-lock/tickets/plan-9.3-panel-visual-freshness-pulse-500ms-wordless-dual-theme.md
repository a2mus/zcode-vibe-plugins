---
title: 'Panel Visual Freshness Pulse (<500ms, wordless, dual-theme)'
type: feature
ticket: 3
story: '9.3'
created: '2026-11-30'
status: done
baseline_revision: '3477602bbc12855f3d9c18b2e9aa0294f43f438c'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R3, FR-5, SM-3]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-freshness-lock/epic-freshness-lock.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-freshness-lock/tickets/plan-9.2-freshness-payload-plumbing-across-mcp-hooks-zero-ai.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'assets/panel.html'
  - 'tests/helpers.mjs'
  - 'tests/theme-parity.test.mjs'
  - 'tests/panel-a11y.test.mjs'
warnings:
  - 'Working tree is dirty at planning time (uncommitted Epic 8, Story 9.1 and 9.2 changes on top of HEAD 3477602bbc12855f3d9c18b2e9aa0294f43f438c). Every line number below was read from that working tree on 2026-11-30 and shifts if earlier files change.'
  - 'The governing token contract is ux-vibecompass-v1/DESIGN.md (the epic companion), not the legacy ux-vibe-debrief/DESIGN.md. Its fresh-stroke/stale-stroke alphas (0.44/0.52) differ from the panel''s existing --ok-border/--warn-border (0.36/0.38), which tests/theme-parity.test.mjs:379-467 pins to exact legacy values. Add new pulse variables; never retune the existing ones.'
  - 'The legacy cockpit copy still legitimately contains banned VibeCompass jargon (title "Vibe Debrief", STE-80 toggles). The jargon scan must cover only the new pulse markup and rendered copy, not the whole panel; the full-shell rename belongs to epic-calm-hud-day1.'
  - 'createPanelTestHarness (tests/theme-parity.test.mjs:39-369) exposes no window.matchMedia, so the prefers-color-scheme fallback needs an additive harness option; existing cases must keep defaulting to dark.'
  - 'oversized'
deferred:
  - 'Pulse hosts beyond the HUD radar area (calm-ambient-strip, repo-overview-card, change-inspector header, flow-canvas frame) belong to Epics 13 and 14; they reuse renderFreshnessPulse and the same payload shape.'
  - 'Standalone HTML export parity for the pulse belongs to Epic 17; generateStandaloneHtmlArtifact and its payload whitelist stay untouched.'
  - 'No polling or focus-triggered refresh is added: the <500ms budget runs from stale payload signal to visual flip (ticket wording). Out-of-band detection cadence is bounded by the host tool-result push / next read, per Story 9.2''s contract.'
  - 'mtime fallback for machines without git belongs to Epic 13; this story renders the degraded rose state instead.'
---

<intent-contract>

## Intent

**Problem:** Story 9.2 ships per-surface freshness status in every `get_state`/`publish` payload (`scripts/debrief-engine.mjs:3766-3780,3801`), but `assets/panel.html` has zero freshness rendering (no `freshness` reference anywhere in the file), so a rendered debrief keeps looking current after an out-of-band disk edit — FR-5/SM-3's wordless 0.5s staleness cue does not exist.

**Approach:** Add one self-contained `freshness-pulse` pill to the HUD that binds to the displayed debrief's `freshness` status object and encodes live / stale / degraded through stroke style + opacity + icon (never color alone), flips synchronously inside the existing `renderPanelState` pass (<500ms from payload arrival), re-derives from disk on click via `vibe_debrief_get_state { refresh: true }`, and re-themes through CSS variables under host-theme sync and a `prefers-color-scheme` fallback. Expose the renderer for Epics 13/14/17.

## Boundaries & Constraints

**Always:**
- Panel stays 100% self-contained and CSP-safe: no external refs, no `eval`/`new Function`, no inline `onclick=`; bind with `addEventListener`; escape every dynamic path/detail with `escapeHtml()` (`assets/panel.html:2803`).
- State is encoded by stroke style (solid vs dashed) + opacity (0.78 stale) + icon (steady dot vs refresh vs warning), in both themes; color is never the only signal (EXPERIENCE.md:114).
- The pulse carries `role="status"` + `aria-live="polite"`; it is a real `<button type="button">` with Enter/Space parity and the global `:focus-visible` ring.
- The flip is a synchronous class/text swap in the render pass — no `setTimeout`, debounce, or transition may gate the state change; the global reduced-motion block (`assets/panel.html:144-155`) already kills animations.
- Pulse colors come only from CSS variables defined in `:root` and the light block; new variables mirror `ux-vibecompass-v1/DESIGN.md` token names and exact values.
- Fail-safe direction: a surface is shown `live` only when its payload status is `live`; missing freshness signal hides the pulse rather than claiming live.
- Keep all existing theme-parity token values, legacy aliases, and harness behavior unchanged; harness edits are additive options only.

**Never:**
- No engine, MCP, or hook changes — the payload contract is frozen by Story 9.2. No new MCP tool or argument.
- No polling loop, no AI call, no git spawn from the panel; re-derivation happens server-side through the existing `refreshState` path.
- No `generateStandaloneHtmlArtifact` / export changes (Epic 17). No calm-HUD shell rebuild, persona removal, or whole-panel jargon rename (epic-calm-hud-day1).
- No banned jargon (`Debrief`, `Decoder`, `Diff`, `STE-80`, `Rungs`) in any new pulse copy, label, title, or aria string.
- Never mark ticket `9.3` done in `tickets.toml` before the build verification passes.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Live surface | `freshness.status: "live"` (incl. `lock: "empty"` welcome) | Pill `is-live`: 1.5px solid fresh-stroke, steady dot, label `Live` | No error expected |
| Stale, files edited | `status: "stale"`, `changed: ["src/a.mjs"]` | Pill `is-stale`: 1.5px dashed stale-stroke, opacity 0.78, refresh icon, label `Edited on disk`; aria/title name up to 3 changed paths | No error expected |
| Stale, HEAD only | `status: "stale"`, `changed: []`, `headChanged: true` | Same dashed/refresh encoding, label `HEAD moved` | No error expected |
| Flip latency | Live pill rendered, then stale payload pushed via `ui/notifications/tool-result` | Class/icon/label swap completes in the same render pass (test flush 15ms ≪ 500ms), no user action | No error expected |
| Degraded, git unavailable | `status: "degraded"`, `reason: "git-unavailable"`, `files` keys present | Pill `is-degraded`: dashed risk-border rose, warning icon, label `Can't verify`, names first unreadable path (aria up to 3) | No throw |
| Degraded, unlocked legacy | `reason: "unlocked"`, `files: {}` | Rose dashed + warning icon, `Can't verify` (no path known); never `live` | No error expected |
| Degraded, git failed | `reason: "git-failed"`, `detail` = stderr | Rose state; escaped detail (≤120 chars) in title/aria only | No error expected |
| No freshness signal | Fixture/legacy payload without `freshness` on debrief or top level | Pulse hidden (`display: none`); no live claim fabricated | No error expected |
| Click re-derive | Any visible state, click or Enter/Space | `tools/call vibe_debrief_get_state { refresh: true }`; busy state via `setButtonBusy`; pill re-renders from response; `viewingHistoryIdx` resets to latest | RPC failure → risk toast, pill keeps last state |
| Host theme toggle | `host-context-changed` light↔dark | Pill re-themes via CSS vars instantly; state class and icon unchanged | No error expected |
| OS light, no host signal | `themePreference: "auto"`, `ui/initialize` omits theme, `matchMedia("(prefers-color-scheme: light)")` matches | Light tokens apply; explicit host or gear preference always wins over OS | matchMedia absent → dark default |
| History snapshot | Viewing `history[i]` with its own `freshness` | Pulse reflects that entry's status; click re-derives latest | No error expected |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 on the working tree (Node v26.12.1, git 2.56.0.windows.4):
- `node --test "tests/*.test.mjs"` -> exit `0`; `512` tests across `80` suites: `510` pass, `0` fail, `2` skipped (win32-only), `0` todo.
- `node scripts/check-version-sync.mjs` -> exit `0`; all 4 version locations synced to `0.4.0`.

- `assets/panel.html` (6001 lines; the only production file this story touches):
  - `:8-70` `:root` dark tokens, `:72-125` `body.theme-light, html[data-theme="light"]` block -- add the new pulse variables here (both blocks). Existing `--ok`/`--warn`/`--risk` already equal DESIGN.md `fresh`/`stale`/`risk` dots and risk-border/soft exactly; reuse them.
  - `:144-155` global reduced-motion block -- reuse, no change.
  - `:685-693` `.pill` base -- pattern reference only; the pulse gets its own class (DESIGN `typography.pill` is 11px/600/1.2, not the legacy 10.5px/700).
  - `:2125-2131` `minimalStrip` ends at `:2129`, radar card starts at `:2132` -- insert the pulse button between them so it stays visible when the radar card collapses in minimal mode (`renderMinimalStrip` hides `radarCard` at `:4059`).
  - `:2445-2459` `uiState` -- add `hostThemeResolved: false` (set true in `applyHostTheme`).
  - `:2461-2470` `prefersReducedMotion()` -- the guarded `window.matchMedia` pattern to copy for the color-scheme fallback.
  - `:2672-2699` `resolveEffectiveTheme` / `applyEffectiveTheme` / `applyHostTheme` -- extend `resolveEffectiveTheme`: explicit pref wins, then resolved host theme, then guarded `matchMedia("(prefers-color-scheme: light)")`, else dark. `applyEffectiveTheme` already runs on every render and host change; CSS-var pulse needs no re-render hook.
  - `:2701-2736` message handler -- `tool-result` with `structuredContent.currentDebrief` calls `renderPanelState`; no change needed.
  - `:2803` `escapeHtml`, `:2472-2489` `setButtonBusy`, `:2751-2767` `showToast` -- reuse.
  - `:2925-2940` `refreshState({ silent })` -- the click path: calls `vibe_debrief_get_state { refresh: true }`, resets `viewingHistoryIdx`, re-renders. Reuse unchanged.
  - `:3064-3115` `renderPanelState` -- add one `renderFreshnessPulse(...)` call after `renderMissingBanner()` at `:3094`.
  - `:5283-5298` `loadHistoryEntry` swaps `currentState.currentDebrief` to the history item (which carries its own `freshness` per 9.2) -- binding to the displayed debrief covers snapshots for free.
  - `:5978-5995` `initMcpApp` -- only call `applyHostTheme(theme)` when `res.hostContext.theme` is present; keep the catch-branch `applyHostTheme("dark")`. Omitted-theme case then falls through to the OS preference (dark in both vm harnesses, which lack matchMedia).
- `scripts/debrief-engine.mjs:3766-3780,3801` -- payload source of truth: `currentDebrief.freshness`, index-aligned `history[i].freshness`, top-level `freshness.surfaces`. Read-only; do not change.
- `scripts/live-repo-engine.mjs:705-727` -- degraded results keep `files` (the unreadable watched paths) and add `reason`/`detail`; this is where the rose state's path names come from. Read-only.
- `tests/helpers.mjs:197-263` `buildDebriefFixture`, `:315-355` style/script/var parsers -- reuse; add one exported freshness-status fixture builder.
- `tests/theme-parity.test.mjs`:
  - `:39-369` `createPanelTestHarness` -- `panelStatePayload` (`:255-268`) has no top-level `freshness`; pass status via `buildDebriefFixture({ freshness })` through the `debrief` option. Add an additive `osLight` option installing a `window.matchMedia` stub (matches only `prefers-color-scheme: light`); default keeps today's behavior.
  - `:371-546` token assertions pin exact legacy values -- extend with new pulse variables, never edit existing expectations. `:509-545` contrast floors use 6-digit hex only; assert pulse stroke contrast against the composited surface separately or via the solid dot tokens.
  - `:630-696` host-sync cases -- the pattern for light/dark toggle assertions.
- `tests/panel-a11y.test.mjs`:
  - `:198-595` `createPanelDomEnvironment` -- auto-registers static markup ids (`:349-359`); `parseRenderedChildren` (`:243-266`) only parses listed classes, so assert pulse state via the element's own attributes/`textContent` (the button is a static id, always present). `buildMockPayload` (`:393-429`) reads `initialPersistedState.currentDebrief` at call time -- hold that object in the test and mutate its `freshness` between calls to simulate disk divergence on click. `toolCalls` (`:490`) records the refresh argument.
  - `:98-116` live-region static assertions and `:2284-2302` token-contract style assertions -- the patterns to copy.
- `../scripts/validate.mjs:71-75` (repo root) -- CI parses every inline `<script>`; the vm harnesses also parse it on every run.

## Tasks & Acceptance

**Execution:**
- [ ] `assets/panel.html` -- add the pulse component (CSS + markup + renderer + theme fallback):
  1. Define in `:root` and the light block: `--fresh-stroke`, `--stale-stroke`, `--fresh-soft`, `--stale-soft` with the exact rgba values in Design Notes. Add `.freshness-pulse` base (inline-flex, gap 4px, padding 2px 8px, radius 9999px, 11px/600/1.2, `color: var(--text-primary)`, `border: 1.5px solid transparent`, cursor pointer) and state rules: `.is-live` solid `var(--fresh-stroke)` + `var(--fresh-soft)` bg; `.is-stale` dashed `var(--stale-stroke)` + `var(--stale-soft)` bg + `opacity: 0.78`; `.is-degraded` dashed `var(--risk-border)` + `var(--risk-soft)` bg. Dot span uses `var(--ok)` (live) / `var(--warn)` (stale); icons are aria-hidden text glyphs (`↻` stale, `⚠` degraded) — no external assets. No transition on border/opacity.
  2. Insert `<button type="button" class="freshness-pulse" id="freshnessPulse" role="status" aria-live="polite" style="display: none;">` between `minimalStrip` (`:2129`) and the radar card, with child spans `pulse-dot`, `pulse-icon` (aria-hidden), `pulse-label`.
  3. Add `renderFreshnessPulse(freshness)` near `renderMissingBanner`: resolve the signal as `displayedDebrief.freshness || state.freshness?.surfaces?.currentDebrief`; hide when absent; otherwise swap `is-live|is-stale|is-degraded` class, dot/icon visibility, short label (`Live` / `Edited on disk` / `HEAD moved` / `Can't verify`), and an `aria-label` naming state + up to 3 escaped paths (changed paths when stale, `files` keys when degraded) + the re-check action; degraded appends the first path to the visible label and puts escaped `detail` (≤120 chars) in `title` when present. Bind one click listener (idempotent, bound once at init) calling `refreshState({ silent: false })` with `setButtonBusy`.
  4. Call it from `renderPanelState` after `renderMissingBanner()`; add the `prefers-color-scheme` fallback and `hostThemeResolved` flag per Code Map, plus a guarded matchMedia change listener that re-applies the effective theme only when pref is auto and no host theme was resolved.
- [ ] `tests/helpers.mjs` -- export `buildFreshnessStatusFixture(overrides)` returning the full 9.2 status shape (`lock`, `headSha`, `files`, `lockedAt`, `status`, `stale`, `currentLock`, `currentHeadSha`, `headChanged`, `changed`, `unchanged`, `checkedAt`, live defaults) so both suites build live/stale/degraded variants without duplicating the contract.
- [ ] `tests/theme-parity.test.mjs` -- add a `Story 9.3 — freshness-pulse dual-theme parity` describe: assert the four new variables equal the Design Notes values in both blocks; assert `.is-live`/`.is-stale`/`.is-degraded` CSS rules use 1.5px solid/dashed with the right vars and 0.78 stale opacity (regex on `extractStyleContent`, pattern of `:2296-2299` in panel-a11y); render live and stale fixtures under `initTheme: "light"` and `"dark"` and after `notifyHostTheme` toggles, asserting the state class survives and the pulse builder source contains zero hardcoded hex/rgba literals (`extractFunctionSource` pattern at `:18-37`); with the new `osLight` option + `omitInitTheme`, assert light applies, and explicit `initTheme: "dark"` + `osLight` stays dark.
- [ ] `tests/panel-a11y.test.mjs` -- add a `Story 9.3 — freshness-pulse ARIA, wordless encoding & click re-derive` describe: static markup asserts `role="status"` + `aria-live="polite"` on `#freshnessPulse` and no inline `onclick`; behavior cases via `createPanelDomEnvironment` + `pushState` cover every matrix row (live, stale-files, stale-HEAD, degraded×3, hidden-when-absent, history snapshot); flip case asserts the stale class/icon/label after one 15ms flush; click case mutates the held fixture's `freshness` to stale, dispatches click, asserts `toolCalls` contains `vibe_debrief_get_state` with `{ refresh: true }` and the pill re-renders stale; keyboard case dispatches Enter; jargon scan asserts `/\b(STE-80|Rungs|Diff|Decoder|Debrief)\b/i` matches nothing in the pulse's static markup, rendered `textContent`, `aria-label`, and `title` across all three states.

**Acceptance Criteria:**
- Given a rendered live HUD in either theme, when a stale payload arrives via a `tool-result` push, then within the same render pass (no timer, no user action) the pulse shows the dashed dimmed stroke and refresh icon, and the change is announced through a polite status region.
- Given any visible pulse state, when a keyboard user focuses it and presses Enter or Space, then the panel issues `vibe_debrief_get_state` with `refresh: true` and re-renders the pill from the returned disk truth.
- Given the pulse in live, stale, and degraded states in both themes, when its markup and copy are inspected, then every state pair differs by stroke style and icon (not color alone), and no banned jargon term appears in any new label, title, or aria string.
- Given a host theme toggle, or an OS light preference with no host signal and theme preference auto, when the panel renders, then the pulse colors resolve to the DESIGN.md token values of the active theme with zero hardcoded color literals in the pulse code.

## Implementation Notes

## Plan Change Log

- 2026-11-30 (build): Dynamic pulse paths/detail are written through `textContent`/`setAttribute` instead of `escapeHtml()` + `innerHTML` interpolation. Same XSS guarantee (no HTML interpolation anywhere in `renderFreshnessPulse`), without double-encoding entities inside accessible names read by screen readers; matches the repo convention "escape dynamic strings before DOM/SVG/HTML interpolation" (setAttribute/textContent are not HTML interpolation). The only `innerHTML` write in the renderer is the static child-span rebuild after `setButtonBusy` clobbers the pill's text.
- 2026-11-30 (build): `setButtonBusy(pill, …)` restores idle text via `textContent`, destroying the pulse's child spans; `renderFreshnessPulse` now detects missing `#pulseDot`/`#pulseIcon`/`#pulseLabel` ids and rebuilds the static span markup before re-applying state. Verified by the click re-derive test (pill re-renders stale after busy clears).
- 2026-11-30 (build): Verified `node --test tests/theme-parity.test.mjs` (29 pass, incl. 8 new pulse cases), `node --test tests/panel-a11y.test.mjs` (88 pass, incl. 14 new pulse cases), `node --test "tests/*.test.mjs"` (534 tests: 532 pass / 0 fail / 2 pre-existing win32 skips), `node scripts/check-version-sync.mjs` (all 4 locations 0.4.0), `node ../scripts/validate.mjs` (repo-root CI parity incl. inline panel script parse).

## Review Triage Log

- None.

## Design Notes

**Token mapping** (ux-vibecompass-v1/DESIGN.md frontmatter → panel CSS; 8-digit hex alpha = round(byte/255, 2)):

| Variable | Night-Watch Dark | Field Desk Light | Source token |
|---|---|---|---|
| `--fresh-stroke` | `rgba(52, 211, 153, 0.44)` | `rgba(5, 150, 105, 0.44)` | `fresh-stroke` `#34d39970` / `#05966970` |
| `--stale-stroke` | `rgba(251, 191, 36, 0.52)` | `rgba(217, 119, 6, 0.52)` | `stale-stroke` `#fbbf2485` / `#d9770685` |
| `--fresh-soft` | `rgba(52, 211, 153, 0.12)` | `rgba(5, 150, 105, 0.1)` | `fresh-soft` `#34d3991f` / `#0596691a` |
| `--stale-soft` | `rgba(251, 191, 36, 0.12)` | `rgba(217, 119, 6, 0.12)` | `stale-soft` `#fbbf241f` / `#d977061f` |

Dots reuse `--ok`/`--warn` (exact matches for `fresh`/`fresh-light`/`stale`/`stale-light`); degraded reuses `--risk-border`/`--risk-soft` (exact matches for `risk-border` `#fb718561`→0.38 / `#e11d4857`→0.34 and `risk-soft`). DESIGN.md defines no degraded stroke for the pulse; dashed rose + warning icon is chosen so degraded stays distinguishable from stale by icon alone (Accessibility Floor) and never reads as live.

**State encoding** (word-optional per DESIGN.md:401): live = solid + steady dot + `Live`; stale = dashed + 0.78 opacity + `↻` + `Edited on disk` (or `HEAD moved` when only HEAD changed); degraded = dashed rose + `⚠` + `Can't verify · <path>`. Labels stay ≤22 words (STE-80) and jargon-free; paths/detail are the only dynamic strings and go through `escapeHtml`.

**Binding rule:** the pulse reads the *displayed* debrief's `freshness` (which `loadHistoryEntry` swaps for snapshots), falling back to the top-level `freshness.surfaces.currentDebrief` mirror. Story 9.2 guarantees both carry the same shape, so one renderer serves every future host: `renderFreshnessPulse(statusObject)` is the handoff API for Epics 13/14/17 — they mount their own instance and pass their own surface status; nothing in it is radar-card-specific.

**Latency contract:** <500ms is measured from payload arrival to visual flip (ticket wording). The flip is a synchronous DOM swap inside `renderPanelState`; the only async path is the user-initiated click re-derive. No polling is added — quiet-by-default and zero ambient git spawns win; detection cadence between reads is the host push rhythm fixed by Story 9.2.

**Theme precedence:** explicit gear preference > resolved host theme > OS `prefers-color-scheme` > dark. `initMcpApp` must stop treating an omitted `hostContext.theme` as an explicit dark signal, otherwise the OS fallback can never win; both vm harnesses lack a matching matchMedia, so all existing dark-default cases stay green.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/theme-parity.test.mjs` -- expected: exit `0`, 0 fail, including the new pulse token/state/theme cases.
- `node --test tests/panel-a11y.test.mjs` -- expected: exit `0`, 0 fail, including the ARIA, encoding, flip, click, and jargon-scan cases.
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, 0 fail (the ticket verify; baseline 512 tests / 510 pass / 2 skipped grows with the new cases).
- `node scripts/check-version-sync.mjs` -- expected: exit `0`, all 4 version locations synced to `0.4.0` (no version bump in this story).
- `node ../scripts/validate.mjs` (repo root, CI parity) -- expected: exit `0`, including the inline panel `<script>` parse check.
