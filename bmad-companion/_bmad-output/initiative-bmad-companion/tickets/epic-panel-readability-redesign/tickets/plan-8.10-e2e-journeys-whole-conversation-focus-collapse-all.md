---
title: 'Story 8.10 — Extend E2E Journeys for Whole-Conversation Focus & Collapse All'
type: qa
ticket: '10'
container: epic-panel-readability-redesign
created: '2026-11-30'
status: done
route: oneshot
route_source: pinned
risk: low
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
context:
  - _bmad-output/initiative-bmad-companion/tickets/epic-panel-readability-redesign/tickets/plan-8.9-collapsible-cards-whole-conversation-focus.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md
  - _bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Story 8.9 added whole-conversation multi-turn accumulation, scrollable Current Focus without arrow navigation, and individual + per-tab Collapse All / Expand All controls across Work, Queue, and Project, verified in unit/guard tests (`hooks-router`, `mcp-surface`, `panel-a11y`, `panel-guards`), but `tests/e2e-journeys.test.mjs` did not yet exercise the full hooks -> MCP stdio -> live panel E2E journey for these behaviors.

**Approach:**
1. Extended `tests/e2e-journeys.test.mjs` with `Flow 8 (RD-8, RD-9, AD-18)` driving:
   - Real `UserPromptSubmit` + `Stop` hook execution (`runHookRunner`) across 3 turns in one session, plus a live 4th turn picked up via the registered 5000ms background poll (`bmad_get_state` over MCP stdio).
   - Verification of latest-first paragraph-separated `#currentFocusText` rendering (`Latest:` -> `Turn 3:` -> `Turn 2:` -> `Turn 1:`), BMAD jargon/markdown stripping, absent arrow navigation (`#currentFocusNav`, `#btnFocusPrev`, `#btnFocusNext`, `#currentFocusCounter`), and `.focus-hero-text` scrollable CSS (`white-space: pre-line`, `max-height: 190px`, `overflow-y: auto`).
   - Individual card collapses (`#btnToggleFocusHero`, `#rec-collapse-0`, `#btnToggleQueueSpotlight`, `#q-collapse-0`, `#btnToggleProjectFiles`) and per-tab `▸ Collapse All` / `▾ Expand All` (`#btnCollapseAllWork`, `#btnCollapseAllQueue`, `#btnCollapseAllProject`) across Work, Queue, and Project, verifying no overlays open, collapse button focus survives re-renders, and collapsed state persists across real 5s background polls.
2. Updated `createLivePanelHarness` `<select>` parsing in `tests/e2e-journeys.test.mjs` to fall back to the first `<option>` value when no `selected` attribute is present (matching browser DOM behavior for `#storyStatusFilter`).

## Verification

- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`
- `node ../scripts/validate.mjs`

</intent-contract>
