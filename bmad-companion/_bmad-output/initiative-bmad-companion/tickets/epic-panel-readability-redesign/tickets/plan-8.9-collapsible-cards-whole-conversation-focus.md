---
title: 'Story 8.9 — Collapsible cards, per-tab Collapse All / Expand All & whole-conversation Current Focus'
type: feature
ticket: '8.9'
container: epic-panel-readability-redesign
created: '2026-11-30'
status: done
baseline_revision: '3477602bbc12855f3d9c18b2e9aa0294f43f438c'
route: oneshot
route_source: pinned
risk: medium
review: none
review_source: pinned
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

**Problem:** Owner picks (2026-11-30, recorded in `ux-bmad-companion/.memlog.md`): (1) Current Focus showed only the last turn / last 3 prompts via prev/next arrow navigation, losing whole-conversation context and forcing extra clicks; (2) no card on Work/Queue/Project could be individually collapsed, and there was no one-click per-tab collapse, so long tabs stayed visually noisy.

**Approach:**
1. `scripts/bmad-engine.mjs` — accumulate full-conversation turn logs: `CONVERSATION_LIMITS.maxTurnsPerConversation = 50`, new `turns[]` per `recentConversations` entry merged via `applyTurnEvents` (appendTurn/completeTurn events with append dedupe against the last incomplete turn), new `sessionlessTurns[]` accumulation when no sessionId is known (cleared on next session prompt), `cleanFocusText` rewritten to preserve paragraph breaks (no first-two-sentences cap, 1200/4000-char ellipsis-only fallback), and `buildCurrentFocus` emitting latest-first whole-conversation summaries (`Latest: …` / `Turn N: …`).
2. `scripts/hook-runner.mjs` — UserPromptSubmit appends `appendTurn` (or `appendSessionlessTurn`), Stop appends `completeTurn` (or `completeSessionlessTurn`) with outcome snippet + touchedCount; Stop synthesis prompt now requests a whole-conversation focusSummary (latest status first, earlier milestones after).
3. `scripts/mcp-server.mjs` — `bmad_update_advisor.focusSummary` description updated to the whole-conversation contract.
4. `assets/panel.html` — `collapsedCards`/`collapsedRecCards`/`collapsedQueueItems` state Sets with native `aria-expanded`/`aria-controls` collapse buttons on the focus hero, queue controls, active-task spotlight, artifact preview, recently-changed files, reconciliation card, every recommendation card and queue item; per-tab top `▸ Collapse All` / `▾ Expand All` toggles (`btnCollapseAllWork/Queue/Project`) driven by `isTabAnyCardExpanded` across cards + disclosures + phases + epics; arrow navigation (`#currentFocusNav`, `#btnFocusPrev`, `#btnFocusNext`, `#currentFocusCounter`) removed; `.focus-hero-text` becomes `white-space: pre-line` with a 190px scroll region; collapse state survives the 5s poll (signature diffing) and stale keys are pruned on re-render; button focus is preserved across collapse re-renders.
5. Tests — `tests/hooks-router.test.mjs` (5-turn accumulation within one session, latest-first currentFocus), `tests/mcp-surface.test.mjs` (no 2-sentence truncation on override + deterministic paths, multi-turn latest-first summary), `tests/panel-a11y.test.mjs` (Collapse All buttons, static-card aria-expanded/aria-controls, dynamic collapse buttons, no arrow nav, scrollable pre-line hero), `tests/panel-guards.test.mjs` (whole-conversation hero rendering, per-card + per-tab collapse/expand flows, focus retention, 5s-poll persistence, no overlay opened by collapse clicks).

**Review fix (this pass):** removed dead `firstTwoSentences` helper from `scripts/bmad-engine.mjs` (superseded by the no-truncation `cleanFocusText` path; only its definition remained).

## Verification

- `node ../scripts/validate.mjs` → `✓ bmad-companion v0.6.0 validated` (+ vibe-debrief v0.4.0, project-colors v0.1.0)
- `node --test "tests/*.test.mjs"` → 277 tests, 63 suites, 0 failures (16.4s)
- `node scripts/check-version-sync.mjs` → `[check-version-sync] OK: all 3 versions match (0.6.0)`

## Boundaries & Constraints

- Zero external npm dependencies; strict `unsafeEval: false` inline script (`AD-1`, `AD-9`).
- Preserve `isUserInteractingWithForm` and `userEditedPrompts` guards; route `state.json` writes through `savePersistedState` with workspaceRoot path confinement.
- Existing non-empty snippets are never blanked by partial merges (AD-3/AD-18 field-preserving gateway).
- Version stays at the synced `0.6.0` (no release in this pass).
