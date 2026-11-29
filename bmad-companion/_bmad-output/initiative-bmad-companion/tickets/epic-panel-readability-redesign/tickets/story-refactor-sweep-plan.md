---
title: 'Story 8.7 — Refactor sweep'
type: feature
ticket: '7'
container: epic-panel-readability-redesign
created: '2026-11-27'
status: done
baseline_revision: 'f0516a91240df91ccb749a867f54797049759e45'
route: quick
route_source: auto
risk: low
review: none
review_source: auto
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
context:
  - _bmad-output/initiative-bmad-companion/architecture-bmad-companion/architecture-bmad-companion.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** After Stories 8.1–8.6 landed the Palette C warm-charcoal redesign, 3-tab shell (`work`/`queue`/`project`), unified in-iframe overlay controller, Work hero/Action Window/RD-8 disclosures, Focus View across all canonical targets, and the `AD-16` automated test suite, `assets/panel.html` and the test DOM harnesses still carried dead legacy inline-editor/CSS artifacts (`.model-reason`, `readCmdEditor`, `readModelEditor`, dead `rec-cmd-*`/`rec-model-*` `wireUserEditTracking`, `tagName` mutations), duplicated overlay/disclosure rendering blocks, brittle attribute-order test regexes, and 9 verified edge-case/security/a11y bugs surfaced during code review (`postMessage` source/origin validation, ancestor visibility without `getComputedStyle`, out-of-order `bmad_inspect_artifact` response races, `refreshState` explicit sync dropping + stale `bmad_get_state` overwrites, `.queue-cb` uncheck delay + Action Window enqueue focus drop, `#overlay-q-launch` empty-prompt fallback + `suppressNextOverlayMissingToast` sticky flag, `rec-card` ARIA/focusability + missing host-default option in `buildModelSelectOptions`, and test stub `getElementById`/`innerHTML`/bubbling faithfulness).

**Approach:**
1. Remove remaining dead CSS/JS (`assets/panel.html`: `.model-reason`, `readCmdEditor`, `readModelEditor`, `rec-cmd-*`/`rec-model-*` `wireUserEditTracking` call, `tagName` mutations).
2. Deduplicate overlay and disclosure rendering helpers in `assets/panel.html` (`disclosureCaret`, `syncDisclosureControl`, `renderMoreActionsDisclosure`, `renderOverlayPromptEditorHtml`, `renderOverlayModelBarHtml`, `renderQueueItemControlsHtml`, `buildChildOverlaySpec`, `renderOverlayBackButtonHtml`, `wireOverlayBackButton`, `formatReconciliationTitle`, `renderReconciliationChangesHtml`, `setArtifactModeButtons`, `collectAttributeTargets`, `parseOverlayTargetAttr`, `syncWorkspaceNow`, `triggerDeepAudit`, `launchArtifactReview`).
3. Audit `escapeHtml` / `escapeAttrValue` / numeric width clamping across all Work, Overlay, and Project dynamic strings.
4. Fix all 9 verified code review findings across `assets/panel.html`, `tests/panel-guards.test.mjs`, `tests/panel-a11y.test.mjs`, and `tests/e2e-journeys.test.mjs`, while keeping the synced plugin version at `0.5.4`.

## Boundaries & Constraints

- Zero external npm dependencies; strict `unsafeEval: false` inline script (`AD-1`, `AD-9`).
- Keep version at `0.5.4` across `.zcode-plugin/plugin.json`, `../marketplace.json`, `scripts/mcp-server.mjs`, and `assets/panel.html` (version bump to `0.6.0` belongs to Story 8.8).
- Preserve all existing behaviors outside the verified bug fixes and dead-code cleanup.

</intent-contract>

## Tasks & Acceptance

- [x] `assets/panel.html` — Remove dead `.model-reason`, `readCmdEditor`, `readModelEditor`, `rec-cmd-*`/`rec-model-*` wiring, and `tagName` mutations; deduplicate overlay/disclosure/artifact/reconciliation helpers; complete `escapeHtml` / `escapeAttrValue` / progress-width clamping audit.
- [x] `assets/panel.html` — Fix verified review findings: `postMessage` `event.source`/`event.origin` pinning + `"null"` sandbox fallback, unconditional ancestor visibility walk in `isElementVisibleForFocus`, `artifactLoadToken` + `selectedArtifactPath` race guard in `loadArtifactPreview`, explicit `refreshState` queueing + monotonic `stateRenderEpoch`, immediate `.queue-cb` reset + `focusActiveTabHeading()` on `#overlay-btn-queue`, `#overlay-q-launch` empty-prompt guard + `try/finally` reset for `suppressNextOverlayMissingToast`, `rec-card` `tabindex="-1"` + `#rec-expand-*` `⤢` button, and `<option value="">🤖 Host Default Model</option>` in `buildModelSelectOptions` without duplicating `buildSplitRoleSelectOptions` `autoOption`.
- [x] `tests/panel-guards.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/e2e-journeys.test.mjs` — Return `null` for missing `getElementById`, add parent bubbling to `panel-a11y`, reset `checked` and parse `disabled` cleanly without stale element reuse on `innerHTML`, replace exact attribute-order regexes with order-independent attribute assertions, update tests targeting phantom `rec-cmd-0`/`rec-model-0`, and add Story 8.7 regression tests.
- [x] Full verification gate — `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` passes all 261 tests across 61 suites with version `0.5.4`.

## Verification

- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` — 261/261 passing across 61 suites; `[check-version-sync] OK: all 3 versions match (0.5.4)`.
