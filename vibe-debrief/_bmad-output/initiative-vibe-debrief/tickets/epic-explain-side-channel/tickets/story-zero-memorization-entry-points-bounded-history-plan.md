---
title: 'Zero-memorization entry points & bounded history'
type: feature
ticket: 3
story: '16.3'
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
covers: [R3, FR-13, FR-12, C1, C3, C4, C6, SM-5, SM-6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/tickets/story-side-channel-isolation-contract-scoped-context-plan.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/tickets/story-explain-drawer-ui-with-timeout-retry-no-key-honesty-plan.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'assets/panel.html'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/hook-runner.mjs'
  - 'tests/helpers.mjs'
  - 'tests/atomic-state.test.mjs'
  - 'tests/side-channel.test.mjs'
  - 'tests/panel-a11y.test.mjs'
  - 'tests/theme-parity.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
  - 'tests/panel-shell-lint.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Epic 15 Stories 15.1-15.4 and Epic 16 Stories 16.1-16.2 changes across assets/panel.html, scripts/debrief-engine.mjs, scripts/live-repo-engine.mjs, scripts/mcp-server.mjs, tests/, and epic-explain-side-channel/, plus sibling ../bmad-companion/ edits). Line citations reflect the working tree observed on 2026-12-02; do not revert or disturb uncommitted work.'
  - 'Story 16.1 tests/side-channel.test.mjs:194-198 currently asserts that "Unknown (recorded on Story 3)" remains in epic-explain-side-channel.md, and tests/side-channel.test.mjs:856,1095 plus tests/cockpit-e2e.test.mjs:1726-1730 currently assert zero .zcode/ writes / strictStateFileBytes: true for mode:"ask" side-channel calls because Story 16.3 persistence was not implemented yet. Update those assertions cleanly when Story 16.3 resolves Unknown 3 and enables sideChannelHistory persistence (preserving MAIN_THREAD_STATE_KEYS byte-identity via strictStateFileBytes: false as documented in Story 16.1 Design Note #4).'
  - 'Story 13.2 tests/panel-a11y.test.mjs:1606-1621 asserts #primaryActionStack contains exact 3 .primary-action-title items ("Explain what just changed", "Learn the concepts used here", "Explain this"). Place the AI-reply quote entry point (#btnExplainAiReply) outside #primaryActionStack (inside #explainReplyBar directly below </nav> in #day1OverviewView) so the 3-action contract stays intact.'
  - 'Story 15.4 tests/panel-a11y.test.mjs:2851-2884,3652-3775 and tests/cockpit-e2e.test.mjs:1542-1608 assert that clicking .flow-node, #flowSelectionSymbol, #codeProofSymbol_0, #conceptSymbol_*, #resumeRecapRow_0, and #inspectorBulletGuide0 opens #curatorDrawer. Add dedicated 1-click data-explain-trigger controls right alongside those artifacts rather than hijacking data-curator-trigger clicks, so Story 15.4 Museum Audio Guide flows and Story 16.3 direct side-channel triggers both pass.'
  - 'tests/theme-parity.test.mjs:1852-1859 and :2173-2179 slice from the Story 15.4 and Story 16.2 CSS markers to the end of <style> and forbid any hex or rgb()/rgba() literal; all Story 16.3 CSS must use var(--...) custom properties exclusively.'
deferred:
  - 'Wide On-Demand Canvas >= 740px / >= 960px 2-pane promotion docking #explainDrawer beside #flowCanvasStage belongs to Epic 17.'
  - 'Final cross-epic PRD Done-when check 6 acceptance verification belongs to Epic 18.'
---

<intent-contract>

## Intent

**Problem:** Story 16.1 proved FR-12 side-channel isolation over `vibe_debrief_get_state({ explainRequest })` (`scripts/debrief-engine.mjs:7874-9148`, `scripts/mcp-server.mjs:1013-1031`), and Story 16.2 built the `#explainDrawer` UI (`assets/panel.html:3192-3278`, `8240-8674`). However, two pieces of Epic 16 (`R3` / `FR-13` / `C6`) remain incomplete:
1. Only Day-1 `#actionExplainThis` (`assets/panel.html:2956-2964`) and `#curatorDrawer`'s **`Ask about this →`** (`assets/panel.html:3183-3187`) open `#explainDrawer` — there is no direct 1-click entry point for **AI reply quote action**, **symbol chips**, **flow-canvas nodes**, or **recent-change rows**, and no static enumeration test locking all 5 artifact classes (`FR-13`).
2. Side-channel Q&A pairs live only in volatile `uiState.explainDrawer.turns` in memory (`assets/panel.html:5366`), lost when the panel reloads; there is no bounded atomic `sideChannelHistory` collection (`C6`, cap 15 pairs) persisted via `savePersistedState` (`scripts/debrief-engine.mjs:386-400`), no isolated history query mode (`mode: "history"`), and no Story 16.3 resolution of `Unknown (recorded on Story 3)` in `epic-explain-side-channel.md:60`.

**Approach:** Complete FR-13 zero-memorization triggers and C6 bounded atomic history persistence on top of Stories 16.1 and 16.2 without breaking any Story 13.2, 15.4, 16.1, or 16.2 invariant:
1. Resolve `Unknown (recorded on Story 3)` in `_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md` by recording the dated Story 16.3 decision confirming `sideChannelHistory` persisted in `.zcode/vibe-debrief-state.json` via atomic `savePersistedState` (capped at `15` Q&A pairs newest-first, retaining user-initiated `ai-reply` quotes as user-owned content, omitted from `buildFullPanelState` and all main-thread/proactive surfaces).
2. Extend `scripts/debrief-engine.mjs` and `scripts/mcp-server.mjs` with `STATE_COLLECTION_LIMITS.sideChannelHistory = 15`, `normalizeSideChannelHistory`, `recordSideChannelHistoryEntry`, `listSideChannelHistory`, `mode: "history"` (read-only), and `persistHistory` support on `mode: "ask"` (default `true` over MCP, retaining `persistHistory: false` opt-out for strictly read-only callers), while keeping `buildFullPanelState` and `scripts/hook-runner.mjs` 100% blind to `sideChannelHistory` (`SM-5`, `SM-6`).
3. Add `EXPLAIN_ARTIFACT_TRIGGERS` and direct 1-click `data-explain-trigger` entry points in `assets/panel.html` for all 5 required artifact classes (`ai-reply`, `symbol-chip`, `flow-node`, `recent-change-row`, `curator-handoff`) plus a pull-only `"Past questions"` history viewer inside `#explainDrawer` (keeping `#actionExplainThis` / `#btnCuratorAskAbout` / symbol / node / recent-change opens zero-RPC, and sourcing `ai-reply` on click via `resolveScopeOnOpen: true`).
4. Lock all 4 verification clauses in `tests/atomic-state.test.mjs`, `tests/side-channel.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/theme-parity.test.mjs`, and `tests/cockpit-e2e.test.mjs`.

## Boundaries & Constraints

**Always:**
- **All 5 FR-13 artifact classes carry a direct 1-click entry point into `#explainDrawer` (`epic-explain-side-channel.md:31,42`, `tickets.toml:34`):**
  1. `ai-reply` (`data-explain-trigger="ai-reply"`, `#btnExplainAiReply` in `#explainReplyBar` inside `#day1OverviewView` below `#primaryActionStack`): opens `#explainDrawer` with `{ scopeKind: "ai-reply", title: "Latest AI reply", source: "ai-reply", useLastAssistantMessage: true }` and `{ triggerId: "btnExplainAiReply", triggerEl, resolveScopeOnOpen: true }` so `lastAssistantMessage` or transient session quote is fetched ON CLICK only (`mode: "resolve-scope"`), rendering `"Scoped to reply"` + `.explain-scope-quote` (or honest `"No recent AI reply is available yet for this session."` if none exists).
  2. `symbol-chip` (`data-explain-trigger="symbol-chip"`, `.explain-trigger-chip.explain-symbol-chip`): rendered directly beside symbol chips across `#codeProofPane` (`#codeProofSymbolExplain_${idx}`), `#flowSelectionTray` (`#flowSelectionSymbolExplain`), and `#studyGuideGrid` (`#conceptSymbolExplain_${safeDomId}_${idx}`). Clicking opens `#explainDrawer` directly in 1 click (zero RPCs on open) scoped to `{ scopeKind: "symbol", symbol, filePath, anchorRef, source: "symbol-chip" }`, rendering `"Scoped to symbol"` + symbol pill + `.file-line-link`.
  3. `flow-node` (`data-explain-trigger="flow-node"`, `#btnFlowExplainNode` inside `#flowSelectionTray` alongside `#btnFlowOpenCodeProof` and `#btnFlowOpenCurator`): opens `#explainDrawer` directly in 1 click (zero RPCs on open) scoped to `uiState.flowCanvas.activeTarget` (`scopeKind: activeTarget.kind === "edge" ? "edge" : "node"`), rendering `"Scoped to flow item"` (or `"Scoped to connection"` for an edge) + node label + `.file-line-link`.
  4. `recent-change-row` (`data-explain-trigger="recent-change-row"`, `.explain-trigger-chip.explain-change-btn`): rendered directly beside each commit row in `#resumeRecapSlot` (`#resumeRecapExplain_${idx}`) and each bullet row in `#plainWhyBullets` (`#inspectorBulletExplain${i}`). Clicking opens `#explainDrawer` directly in 1 click (zero RPCs on open) scoped to `{ scopeKind: "recent-change", filePath, anchorRef, commitHash, subject, title, source: "recent-change-row" }`, rendering `"Scoped to recent change"` + commit/file pill.
  5. `curator-handoff` (`data-explain-trigger="curator-handoff"`, `#btnCuratorAskAbout` `"Ask about this →"` inside `#curatorDrawer`): closes `#curatorDrawer` and opens `#explainDrawer` via `handoffToExplainDrawer` (zero RPCs on open) carrying `data-explain-handoff` and restoring focus on `Escape` to the visible outer trigger.
- **Zero memorized triggers or slash commands (`FR-13`):**
  - Never add slash commands (`/explain`, `/ask`, `/eli5`), `@` tags, or keyboard shortcut syntax hints anywhere in `assets/panel.html`.
  - Freeze `EXPLAIN_ARTIFACT_TRIGGERS` in `assets/panel.html` listing all 5 classes (`ai-reply`, `symbol-chip`, `flow-node`, `recent-change-row`, `curator-handoff`) and back it with a static enumeration test (`assertExplainTriggerEnumeration`) in `tests/panel-a11y.test.mjs` that fails if any class loses its `data-explain-trigger` markup or click/keyboard wiring.
- **Bounded atomic side-channel Q&A history (`C6`, `STATE_COLLECTION_LIMITS.sideChannelHistory = 15`):**
  - Add `sideChannelHistory: 15` to `STATE_COLLECTION_LIMITS` (`scripts/debrief-engine.mjs:69`), initialize `sideChannelHistory: []` in `createDefaultState`, and normalize/clamp newest-first (`slice(0, 15)`) in `boundStateCollections` via `normalizeSideChannelHistory(raw)`.
  - Route all writes exclusively through `savePersistedState` (atomic sibling `.tmp` + `renameSync` with Windows `EPERM`/`EACCES` retry).
  - Each normalized history entry stores bounded user-side Q&A fields: `{ id, createdAt, question (<= 600 chars), answer (<= 2000 chars), factsSummary (<= 2000 chars), anchors (<= 8), scope: { scopeKind, title, filePath, symbol, line, anchorRef, commitHash, subject, quote (<= 800 chars, retained ONLY when scopeKind === "ai-reply" as user-owned content), quoteSource }, aiUsed, aiKeyConfigured, sourceKind }`.
  - Corrupt or non-array `sideChannelHistory` degrades cleanly to `[]`; entries missing `question` or both `answer` and `factsSummary` are dropped cleanly.
- **Strict FR-12, SM-5 & SM-6 isolation invariants:**
  - `buildFullPanelState` (`scripts/debrief-engine.mjs:9150-9306`) MUST NOT read or emit `state.sideChannelHistory`. Routine `vibe_debrief_get_state({})`, `vibe_debrief_open`, `vibe_debrief_publish`, `vibe_debrief_set_persona`, `vibe_debrief_export_html`, `vibe_debrief_confirm_lesson`, `vibe_debrief_toggle_check`, `vibe_debrief_generate_explainer`, and all `scripts/hook-runner.mjs` modes MUST emit ZERO `sideChannelHistory` keys and ZERO side-channel Q&A / quote text.
  - Recording `sideChannelHistory` MUST leave all 14 `MAIN_THREAD_STATE_KEYS` (`lastAssistantMessage`, `lastUserPrompt`, `lastUserPromptAt`, `recentTouchedFiles`, `lastCommandExitZero`, `lastCommandSummary`, `agentPublishedThisTurn`, `turnCount`, `rhythm`, `resumeRecap`, `currentDebrief`, `history`, `confirmedLessons`, `lastSessionAt`) 100% byte-identical (`assertMainThreadStateByteIdentical(..., { strictStateFileBytes: false })`).
  - `mode: "resolve-scope"` and `mode: "history"` on `vibe_debrief_get_state({ explainRequest })` remain strictly read-only (zero `.zcode/` writes).
  - `answerSideChannelQuestion(workspaceRoot, request, options)` persists only when `options?.persistHistory === true || request?.persistHistory === true`; `scripts/mcp-server.mjs`'s `vibe_debrief_get_state` fast-path passes `persistHistory: args.explainRequest.persistHistory !== false` for `mode: "ask"` so MCP asks persist atomically by default while allowing read-only opt-out.
- **Zero-RPC open contract & pull-only `"Past questions"` history viewer inside `#explainDrawer`:**
  - Opening `#explainDrawer` from `#actionExplainThis`, `#btnCuratorAskAbout`, `.explain-symbol-chip`, `#btnFlowExplainNode`, or `.explain-change-btn` continues to emit **zero** MCP RPCs on open.
  - `#explainDrawer` adds a calm `"Past questions"` pull button (`#btnExplainHistory`, `aria-expanded="false"`, `aria-controls="explainSavedHistory"`) and `#explainSavedHistory` region that fetches `vibe_debrief_get_state({ explainRequest: { mode: "history" } })` on click (and syncs `explainResult.history` whenever `mode: "ask"` returns) so persisted Q&A pairs survive panel restarts without polluting initial `get_state` or emitting unrequested RPCs on open.
- **DESIGN.md tokens, C1 CSP, C3 jargon cleanliness & WCAG AA:**
  - Every new CSS selector (`.explain-reply-bar`, `.explain-reply-trigger`, `.explain-trigger-chip`, `.explain-symbol-chip`, `.explain-change-btn`, `.explain-node-btn`, `.explain-history-toggle`, `.explain-saved-history`, `.explain-history-card`) uses `var(--...)` tokens exclusively (zero `#...` or `rgb()/rgba()` literals), adds `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`, registers in `@media (prefers-reduced-motion: reduce)`, escapes dynamic text with `escapeHtml()`, passes `tests/panel-shell-lint.test.mjs`, and parses cleanly via `node ../scripts/validate.mjs`.

**Never:**
- Never echo `sideChannelHistory` or any side-channel Q&A / quote text into `buildFullPanelState`, routine `vibe_debrief_get_state({})`, `vibe_debrief_publish`, or `scripts/hook-runner.mjs` (`SM-5`, `SM-6`).
- Never mutate any field of `MAIN_THREAD_STATE_KEYS` when recording or reading `sideChannelHistory` (`FR-12`).
- Never break Story 13.2's exact 3 `.primary-action-title` buttons inside `#primaryActionStack` (`tests/panel-a11y.test.mjs:1609-1616`).
- Never break Story 15.4's `data-curator-trigger` clicks into `#curatorDrawer` (`tests/panel-a11y.test.mjs:2851-2884,3652-3775`, `tests/cockpit-e2e.test.mjs:1542-1608`).
- Never emit `ui/message` from `assets/panel.html`, never add an 11th MCP tool (`TOOLS.length === 10`), and never add `package.json` or external dependencies (`C1`, `AD-6`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Epic 16 governance decision for Story 3 | Inspect `_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md` | Dated `Decision: 2026-12-02 (Architecture/PO, Story 16.3)` replaces `Unknown (recorded on Story 3)`, confirming `sideChannelHistory` persisted atomically via `savePersistedState` capped at 15 Q&A pairs newest-first while staying excluded from `buildFullPanelState` / routine `get_state` / hooks | Fails `tests/side-channel.test.mjs` if missing |
| Atomic persistence & cap enforcement (`C6`) | Call `recordSideChannelHistoryEntry` / `savePersistedState` 20 times (`q1..q20`), including an `ai-reply` entry with `quote`, plus corrupt `{ bogus: true }` and malformed entry tests | `.zcode/vibe-debrief-state.json` written atomically via sibling `.tmp` + `renameSync` with zero `.tmp` leftovers; `sideChannelHistory.length === 15` (`q20..q6`, newest-first, `q1..q5` evicted); `ai-reply` entry retains bounded `quote` (`<= 800` chars) & `quoteSource`; corrupt non-array repairs to `[]`; all `MAIN_THREAD_STATE_KEYS` unchanged | Invalid/empty-question entries ignored without writing corrupt data |
| `SM-5` / `SM-6` / `FR-12` routine `get_state` & hook isolation | Populate `sideChannelHistory` with canary Q&A (`CANARY_SIDE_Q`, `CANARY_SIDE_A`, `CANARY_REPLY_QUOTE`); run `buildFullPanelState`, MCP `vibe_debrief_get_state({})`, `vibe_debrief_publish`, and `hook-runner.mjs` (`session-start`, `user-prompt`, `stop`) | `"sideChannelHistory" in panelState === false`; zero occurrences of `CANARY_SIDE_Q`, `CANARY_SIDE_A`, or `CANARY_REPLY_QUOTE` in routine `vibe_debrief_get_state({})`, publish output, or hook output; `vibe_debrief_get_state({ explainRequest: { mode: "history" } })` returns the persisted entries; `MAIN_THREAD_STATE_KEYS` remain 100% byte-identical (`strictStateFileBytes: false`) | Never leaks across realms or restarts |
| Static enumeration test (`FR-13`) | Run `assertExplainTriggerEnumeration(PANEL_HTML, scriptText)` plus negative mutation tests | Verifies `EXPLAIN_ARTIFACT_TRIGGERS` lists all 5 artifact classes (`ai-reply`, `symbol-chip`, `flow-node`, `recent-change-row`, `curator-handoff`), rendered markup emits `data-explain-trigger="<cls>"` for every class, script wires `openExplainDrawer`/`handoffToExplainDrawer` for every class, and zero slash commands exist; stripping ANY single class causes assertion to throw | Any missing trigger or wiring fails deterministically |
| Click `ai-reply` entry (`#btnExplainAiReply`) | Persisted `lastAssistantMessage: "Check retryWithBackoff in src/backoff.mjs:2."`, click or `Enter`/`Space` on `#btnExplainAiReply` | Opens `#explainDrawer`, triggers `mode: "resolve-scope"` ON CLICK, displays `"Scoped to reply"` pill + `.explain-scope-quote` + clickable `src/backoff.mjs:2` `.file-line-link`; zero `.zcode/` writes on `resolve-scope`; `Escape` restores focus to `#btnExplainAiReply` | When both transient quote and `lastAssistantMessage` are empty, shows honest `"No recent AI reply is available yet for this session."` without throwing |
| Click `symbol-chip` entry (`.explain-symbol-chip`) | Click `#codeProofSymbolExplain_0`, `#flowSelectionSymbolExplain`, or `#conceptSymbolExplain_*` in DOM/E2E harness | Opens `#explainDrawer` directly in 1 click with zero MCP RPCs on open; `#explainScopeBar` renders `"Scoped to symbol"` + symbol pill + `.file-line-link`; `Escape` closes drawer and restores focus to that chip; Story 15.4 `.symbol-chip` click still opens `#curatorDrawer` | Missing `anchorRef` still scopes cleanly by `symbol` + `filePath` |
| Click `flow-node` entry (`#btnFlowExplainNode`) | Select `#flowNode_n1` (or `#flowNode_n2`) then click `#btnFlowExplainNode` in `#flowSelectionTray` | Opens `#explainDrawer` directly in 1 click with zero MCP RPCs on open; `#explainScopeBar` renders `"Scoped to flow item"` + node label + `.file-line-link`; `Escape` restores focus to `#btnFlowExplainNode` | Works cleanly for selected edge (`"Scoped to connection"`) too |
| Click `recent-change-row` entry (`.explain-change-btn`) | Click `#resumeRecapExplain_0` in `#resumeRecapSlot` or `#inspectorBulletExplain0` in `#plainWhyBullets` | Opens `#explainDrawer` directly in 1 click with zero MCP RPCs on open; `#explainScopeBar` renders `"Scoped to recent change"` + commit/file pill; `Escape` restores focus to that button; Story 15.4 `.recent-change-row` click still opens `#curatorDrawer` | Missing `commitHash` falls back to `filePath` + `subject` cleanly |
| Click `curator-handoff` (`#btnCuratorAskAbout`) | Open `#curatorDrawer` on any artifact, click `#btnCuratorAskAbout` (`data-explain-trigger="curator-handoff"`) | Closes `#curatorDrawer`, writes `data-explain-handoff`, opens `#explainDrawer` with zero RPCs and matching scope pill; `Escape` restores focus to visible outer trigger | Matches Story 15.4/16.2 handoff contract |
| Restart persistence & `"Past questions"` pull in E2E | Panel session 1 clicks an entry point, asks `"Why is this needed?"` against real `mcp-server.mjs`; Panel session 2 boots fresh against same workspace | Session 1 persists `sideChannelHistory[0]` atomically via `savePersistedState` (`MAIN_THREAD_STATE_KEYS` unchanged); Session 2 initial `vibe_debrief_get_state({})` contains ZERO Q&A text (`SM-5`); opening `#explainDrawer` and clicking `#btnExplainHistory` calls `mode: "history"` and renders `.explain-history-card` with escaped Q&A text & clickable `.file-line-link` | Empty history shows `"No saved private questions yet."`; XSS payloads in saved Q&A/quotes escaped via `escapeHtml()` |

</intent-contract>

## Code Map

Baseline verified 2026-12-02 on the working tree (HEAD `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`):
- `node --test "tests/*.test.mjs"` -> ran twice: run 1 exited `1` due to a transient Windows `EPERM` rename flake in existing `tests/anti-rot-engine.test.mjs:2493` (`survives two waves of six concurrent spawned writers with a continuous reader`); run 2 exited `0` (`718` tests across `125` suites: `716` pass, `0` fail, `2` platform-skipped, `0` todo).
- `node scripts/check-version-sync.mjs` -> exit `0` (all 4 version locations synced to `0.4.0`).
- `node ../scripts/validate.mjs` -> exit `0` (`bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated).

Files to modify:
- `_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md`:
  - `:60` (`## Notes`) -- replace `Unknown (recorded on Story 3)` with a dated `Decision: 2026-12-02 (Architecture/PO, Story 16.3 — Side-channel history retention & cap)` entry confirming persisted `sideChannelHistory` in `.zcode/vibe-debrief-state.json` via atomic `savePersistedState`, capped at `15` Q&A pairs newest-first, retaining user-initiated `ai-reply` quotes as user-owned content, and excluded from `buildFullPanelState` / routine `vibe_debrief_get_state({})` / proactive surfaces / hooks (`C6`, `SM-5`, `SM-6`).

- `scripts/debrief-engine.mjs`:
  - `:69-76` `STATE_COLLECTION_LIMITS` -- add `sideChannelHistory: 15`.
  - `:236-257` `boundStateCollections` -- normalize & clamp `sideChannelHistory: normalizeSideChannelHistory(state.sideChannelHistory)` (newest-first, capped at `STATE_COLLECTION_LIMITS.sideChannelHistory`).
  - `:402-428` `createDefaultState` -- initialize `sideChannelHistory: []`.
  - Story 16.1/16.3 side-channel section (`:7873-9148`):
    - Export `normalizeSideChannelHistory(raw)` (enforces array, valid non-empty `question`, bounded `answer`/`factsSummary`/`anchors`/`scope`, retains `quote`/`quoteSource` only when `scopeKind === "ai-reply"`, caps at `15`).
    - Export `listSideChannelHistory(workspaceRoot)` (read-only helper returning `loadPersistedState(workspaceRoot).sideChannelHistory`).
    - Export `recordSideChannelHistoryEntry(workspaceRoot, explainResult, options = {})` (builds normalized entry from `explainResult`, writes atomically via `savePersistedState(workspaceRoot, { sideChannelHistory: ... }, options)` without touching any key of `MAIN_THREAD_STATE_KEYS`).
    - Update `answerSideChannelQuestion(workspaceRoot, request = {}, options = {})`:
      - Support `mode === "history"` (strictly read-only: returns `{ schemaVersion: 1, ok: true, isolated: true, mode: "history", transport: SIDE_CHANNEL_TRANSPORT_ID, history: listSideChannelHistory(workspaceRoot), derivedAt: checkedAt }` with zero `.zcode/` writes).
      - When `mode === "ask"` and `result.ok === true && result.scopeFound !== false` and `(options?.persistHistory === true || req.persistHistory === true)`: call `recordSideChannelHistoryEntry(workspaceRoot, result, options)` and attach `history` (bounded array) to the returned result.
  - Keep `buildFullPanelState` (`:9150-9306`) strictly untouched with respect to `sideChannelHistory` — NEVER read or return `sideChannelHistory` in routine state (`SM-5`, `FR-12`).

- `scripts/mcp-server.mjs`:
  - `:265-302` (`vibe_debrief_get_state` `inputSchema.properties.explainRequest.properties`) -- expand `mode` enum to `["ask", "resolve-scope", "history"]` and add optional `persistHistory: { type: "boolean" }`, keeping `TOOLS.length === 10` (`AD-6`) and `additionalProperties: false`.
  - `:1013-1031` (`handleToolCall` early `explainRequest` fast-path) -- pass `{ persistHistory: args.explainRequest.persistHistory !== false }` into `answerSideChannelQuestion(workspaceRoot, args.explainRequest, ...)`, and format clean text summary when `explainResult.mode === "history"` (still zero `buildFullPanelState` execution, zero `MAIN_THREAD_STATE_KEYS` mutation, zero `vibe_debrief_publish` or hook involvement).

- `assets/panel.html`:
  - CSS (after Story 16.2 styles, before `@media (prefers-reduced-motion: reduce)` at `:2758`), strictly using `var(--...)` custom properties (zero hex/rgb/rgba literals):
    - `.explain-reply-bar`, `.explain-reply-trigger` (`background: var(--bg-elevated)`, `border: 1px solid var(--border-strong)`, `color: var(--text-primary)`, `border-radius: var(--rounded-sm)`), `.explain-trigger-chip` (`background: var(--accent-soft)`, `border: 1px solid var(--accent-border)`, `color: var(--text-primary)`, `border-radius: var(--rounded-xs)`), `.explain-symbol-chip`, `.explain-change-btn`, `.explain-node-btn`, `.explain-history-bar`, `.explain-history-toggle`, `.explain-saved-history`, `.explain-history-card` (`background: var(--bg-card)`, `border: 1px solid var(--border)`, `border-radius: var(--rounded-md)`), `.explain-history-quote`, `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`.
  - `:2758-2800` `@media (prefers-reduced-motion: reduce)` -- include `.explain-reply-trigger`, `.explain-trigger-chip`, `.explain-history-toggle`, `.explain-history-card`.
  - Markup:
    - `:2965` inside `#day1OverviewView` directly after `</nav>` (`#primaryActionStack`) -- add `<div class="explain-reply-bar" id="explainReplyBar"><button type="button" class="explain-reply-trigger" id="btnExplainAiReply" data-explain-trigger="ai-reply" data-scope-kind="ai-reply">Ask privately about the latest AI reply</button></div>` (outside `#primaryActionStack` to keep exact 3 primary actions intact).
    - `:3035-3074` inside `#inspectorBulletItem0..4` -- right after `#inspectorBulletGuide${i}`, add `<button type="button" class="explain-trigger-chip explain-change-btn" id="inspectorBulletExplain${i}" data-explain-trigger="recent-change-row" data-bullet-index="${i}" data-file-path="" data-anchor-ref="" data-commit-hash="" style="display: none;" hidden>Ask</button>`.
    - `:3087` inside `#flowSelectionTray` -- right after `#flowSelectionSymbol`, add `<button type="button" class="explain-trigger-chip explain-symbol-chip flow-selection-symbol-explain" id="flowSelectionSymbolExplain" data-explain-trigger="symbol-chip" data-symbol="" data-file-path="" data-anchor-ref="" style="display: none;" hidden>Ask about symbol</button>`; and inside `.flow-selection-actions` (`:3091-3095`), add `<button type="button" class="flow-action-btn explain-node-btn" id="btnFlowExplainNode" data-explain-trigger="flow-node">Ask privately</button>`.
    - `:3185` `#btnCuratorAskAbout` -- add `data-explain-trigger="curator-handoff"`.
    - `:3215-3263` inside `#explainDrawer` -- add `<div class="explain-history-bar" id="explainHistoryBar"><button type="button" class="explain-history-toggle" id="btnExplainHistory" aria-expanded="false" aria-controls="explainSavedHistory">Past questions</button></div>` and `<div class="explain-saved-history" id="explainSavedHistory" role="region" aria-label="Saved private questions" style="display: none;" hidden></div>`.
  - Inline `<script>`:
    - Pure builders & registry (`:4619-6372`):
      - `buildCodeProofPaneHtml` (`:4708-4714`) -- emit `<button type="button" class="explain-trigger-chip explain-symbol-chip code-proof-symbol-explain" id="codeProofSymbolExplain_${symIdx}" data-explain-trigger="symbol-chip" ...>Ask</button>` alongside each `.code-proof-symbol-chip`.
      - `buildConceptCardHtml` (`:4880-4886`) -- emit `<button type="button" class="explain-trigger-chip explain-symbol-chip concept-card-symbol-explain" id="conceptSymbolExplain_${safeDomId}_${sIdx}" data-explain-trigger="symbol-chip" ...>Ask · ${symbol}</button>` alongside each `.concept-card-symbol`.
      - Near `CURATOR_ARTIFACT_TRIGGERS` (`:4941-4968`) -- define `EXPLAIN_ARTIFACT_TRIGGERS = Object.freeze({ "ai-reply": ..., "symbol-chip": ..., "flow-node": ..., "recent-change-row": ..., "curator-handoff": ... })`.
      - Pure explain-drawer state & builders (`:5357-6372`) -- extend `createExplainDrawerState` & `reduceExplainDrawerState` with `historyOpen`, `historyLoading`, `savedHistory` (capped at `EXPLAIN_DRAWER_MAX_TURNS = 15`), `"toggle-history"` / `"set-history"` actions, sync `explainResult.history` on `resolve-success`, surface `explainResult.statusNotice` on `sync-scope` when `reason === "no-reply-quote"`, and add pure `buildExplainSavedHistoryHtml(drawerState)` (escaped via `escapeHtml()`, zero color literals).
    - DOM renderers & wiring (`:6414-9383`):
      - `renderResumeRecapSlot` (`:6444-6486`) -- emit `#resumeRecapExplain_${idx}` (`data-explain-trigger="recent-change-row"`) beside `#resumeRecapRow_${idx}` and bind click/Enter/Space to `openExplainDrawer({ scopeKind: "recent-change", ... })`.
      - `renderCodeProofPane` (`:7082-7105`) -- bind `.explain-symbol-chip` click/Enter/Space to `openExplainDrawer({ scopeKind: "symbol", ... })`.
      - `renderFlowSelectionTray` (`:7135-7162`) -- sync `#flowSelectionSymbolExplain` (`data-symbol`, `data-file-path`, `data-anchor-ref`) visibility with `targetSymbol`.
      - `renderChangeInspector` (`:7534-7584`) -- sync `#inspectorBulletExplain${i}` attributes and visibility alongside `#inspectorBulletGuide${i}`.
      - `renderStudyGuide` (`:7708-7731`) -- bind `.explain-symbol-chip` click/Enter/Space to `openExplainDrawer({ scopeKind: "symbol", ... })`.
      - `renderExplainDrawer` & `openExplainDrawer` (`:8240-8443`) -- render `#explainSavedHistory` + `.file-line-link` chips when `historyOpen`, propagate `explainResult.statusNotice` when `sync-scope` resolves `no-reply-quote`, and sync `explainResult.history` on `resolve-success`.
      - Add `toggleExplainHistory()` / `loadExplainHistory()` calling `callServerTool("vibe_debrief_get_state", { explainRequest: { mode: "history" } })` when toggled open.
      - Static wiring (`:9101-9383`) -- bind `#btnExplainAiReply`, `#inspectorBulletExplain0..4`, `#flowSelectionSymbolExplain`, `#btnFlowExplainNode`, and `#btnExplainHistory` (click + Enter/Space).

- `tests/atomic-state.test.mjs`:
  - Add `describe("Story 16.3 — sideChannelHistory bounded atomic persistence", ...)`:
    - Verify `STATE_COLLECTION_LIMITS.sideChannelHistory === 15`.
    - Verify `recordSideChannelHistoryEntry` writes atomically with zero `.tmp` leftovers, enforces cap `15` newest-first, retains `ai-reply` `quote`/`quoteSource` as user-owned content, repairs corrupt non-array `sideChannelHistory` to `[]`, rejects empty-question entries, and leaves every key in `MAIN_THREAD_STATE_KEYS` untouched.

- `tests/side-channel.test.mjs`:
  - `:194-198` -- update governance test to assert the dated Story 16.3 `Decision` in `epic-explain-side-channel.md` and assert `Unknown (recorded on Story 3)` has been replaced.
  - `:794-839` (`GIT_TRACE` git-less test) -- pass `persistHistory: false` on its read-only probe so it continues asserting zero `.zcode` creation and zero git spawns.
  - `:1095` (`FR-12` MCP stdio + hook-runner round-trip test) -- pass `{ strictStateFileBytes: false }` to `assertMainThreadStateByteIdentical` (per Story 16.1 Design Note #4) and add assertions proving:
    1. `sideChannelHistory` persisted atomically in `.zcode/vibe-debrief-state.json` (`length === 2`, `ai-reply` entry retains bounded quote).
    2. Routine `vibe_debrief_get_state({})` (`routineAfterFrame`) contains zero `sideChannelHistory` property and zero Q&A / quote text (`SM-5`).
    3. `vibe_debrief_get_state({ explainRequest: { mode: "history" } })` in a fresh `runMcpServer` invocation returns the 2 persisted Q&A pairs across restart while leaving `MAIN_THREAD_STATE_KEYS` byte-identical.
    4. `hook-runner.mjs` `stop` never sees or mutates `sideChannelHistory`.

- `tests/panel-a11y.test.mjs`:
  - `:208-217, 399, 887-974` -- add `sideChannelHistory` to `createPanelDomEnvironment` mock store, handle `mode: "history"` and `mode: "resolve-scope"` in mock `vibe_debrief_get_state({ explainRequest })` (while keeping `buildMockPayload()` 100% free of `sideChannelHistory` and `lastAssistantMessage`), and add `explain-reply-trigger|explain-trigger-chip|explain-symbol-chip|explain-change-btn|explain-node-btn|explain-history-card` to `parseRenderedChildren`.
  - Add `describe("Story 16.3 — Zero-memorization entry points & bounded history", ...)`:
    1. Static enumeration test (`assertExplainTriggerEnumeration`) listing all 5 artifact classes (`ai-reply`, `symbol-chip`, `flow-node`, `recent-change-row`, `curator-handoff`), verifying rendered `data-explain-trigger` + wiring for every class, verifying zero slash commands or memorized triggers, and asserting negative failure when ANY single class loses its trigger.
    2. DOM entry-point matrix test: click each of the 5 artifact classes (`#btnExplainAiReply`, `.explain-symbol-chip` across Code Proof / Flow Tray / Study Guide, `#btnFlowExplainNode`, `#resumeRecapExplain_0` & `#inspectorBulletExplain0`, and `#btnCuratorAskAbout`) and assert `#explainDrawer` opens with the exact expected scope pill (`"Scoped to reply"` + `.explain-scope-quote`, `"Scoped to symbol"`, `"Scoped to flow item"`, `"Scoped to recent change"`, and handed-off pill) and `Escape` restores focus cleanly.
    3. Pure & DOM history test: `reduceExplainDrawerState` caps `savedHistory` at `15`, `"Past questions"` toggle pulls `mode: "history"` and renders escaped `.explain-history-card` entries with clickable `.file-line-link` chips (zero RPCs on copy), and `buildExplainSavedHistoryHtml` escapes hostile XSS.

- `tests/theme-parity.test.mjs`:
  - Extend Story 16.2 dual-theme parity suite (or add Story 16.3 assertions) verifying Story 16.3 CSS classes, `buildExplainSavedHistoryHtml`, and rendered HTML contain zero hardcoded hex/rgb/rgba literals, `:focus-visible` uses `var(--accent)`, reduced-motion includes the new selectors, and contrast ratios meet WCAG AA (`>= 4.5:1` text, `>= 3.0:1` focus rings) in both Dark HUD and Field Desk Light.

- `tests/cockpit-e2e.test.mjs`:
  - `:109` -- extend `parseRenderedChildren` regex with `explain-reply-trigger|explain-trigger-chip|explain-symbol-chip|explain-change-btn|explain-node-btn|explain-history-card`.
  - `:1726-1730` -- refine Story 16.2 E2E `.zcode` check to assert zero `.zcode/` writes before submitting a question (`openExplainDrawer`), and after asking `"Why is this needed?"`, assert `loadPersistedState(workspace.root).sideChannelHistory` has 1 persisted entry while `MAIN_THREAD_STATE_KEYS` stayed untouched and a subsequent routine `vibe_debrief_get_state({})` contains zero side-channel text.
  - Add `describe("Story 16.3 — Zero-memorization entry points & persisted side-channel history E2E <-> real MCP server", ...)`:
    - Real git temp workspace + `hook-runner.mjs` `stop` setting `lastAssistantMessage` (`"Check retryWithBackoff in src/backoff.mjs:2."`) + `resumeRecap` commits:
      1. Click each of the 5 artifact class triggers in the real E2E harness (`#btnExplainAiReply` -> hydrates `lastAssistantMessage` on click via `resolve-scope`, `#codeProofSymbolExplain_0` / `#conceptSymbolExplain_*`, `#btnFlowExplainNode`, `#resumeRecapExplain_0` / `#inspectorBulletExplain0`, `#btnCuratorAskAbout`) -> verify `#explainDrawer` opens with the exact scope pill every time.
      2. Ask a question on the `ai-reply` scope -> verify `sideChannelHistory` persisted atomically in `.zcode/vibe-debrief-state.json` retaining the user-initiated reply quote, `MAIN_THREAD_STATE_KEYS` unchanged, and routine `vibe_debrief_get_state({})` contains zero side-channel text or `lastAssistantMessage`.
      3. Boot a fresh Session 2 `createCockpitE2eHarness` on the same workspace -> verify initial panel load receives zero side-channel text (`SM-5`), open `#explainDrawer` and click `#btnExplainHistory` -> verify persisted Q&A pair loads via `mode: "history"` and renders clickable `.file-line-link`.

Read-only files (do NOT modify):
- `scripts/hook-runner.mjs` (must remain completely unaware of `sideChannelHistory` / `explainRequest`)
- `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`
- `skills/`, `commands/`, `.zcode-plugin/plugin.json`
- `tests/panel-shell-lint.test.mjs` (run as-is to verify C1 & C3 compliance)

## Tasks & Acceptance

**Execution:**
- [x] `_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md` -- Replace `Unknown (recorded on Story 3)` in `## Notes` with the dated `Decision: 2026-12-02 (Architecture/PO, Story 16.3)` confirming `sideChannelHistory` persisted atomically via `savePersistedState` (cap `15`, newest-first, user-owned `ai-reply` quote retained, omitted from `buildFullPanelState` / routine `get_state` / proactive surfaces / hooks) -- closes the Story 3 recorded unknown.
- [x] `scripts/debrief-engine.mjs` -- Add `STATE_COLLECTION_LIMITS.sideChannelHistory = 15`, `normalizeSideChannelHistory`, `listSideChannelHistory`, `recordSideChannelHistoryEntry`, `mode: "history"` and opt-in `persistHistory` in `answerSideChannelQuestion`, and clamp `sideChannelHistory` inside `boundStateCollections` & `createDefaultState` while keeping `buildFullPanelState` 100% blind to `sideChannelHistory` -- enforces C6 bounded atomic persistence and SM-5/FR-12 isolation.
- [x] `scripts/mcp-server.mjs` -- Extend `vibe_debrief_get_state` `explainRequest` schema (`mode: ["ask", "resolve-scope", "history"]`, `persistHistory`) keeping `TOOLS.length === 10` (`AD-6`), and persist `mode: "ask"` results atomically (when `persistHistory !== false` and `ok && scopeFound`) in the early isolated fast-path without touching `MAIN_THREAD_STATE_KEYS` or `buildFullPanelState` -- exposes persisted side-channel history across restarts over MCP stdio.
- [x] `assets/panel.html` -- Add `EXPLAIN_ARTIFACT_TRIGGERS`, direct 1-click `data-explain-trigger` entry points for `ai-reply` (`#btnExplainAiReply`), `symbol-chip` (`.explain-symbol-chip` in Code Proof, Flow Tray, Study Guide), `flow-node` (`#btnFlowExplainNode`), `recent-change-row` (`#resumeRecapExplain_*`, `#inspectorBulletExplain*`), and `curator-handoff` (`#btnCuratorAskAbout`), plus the pull-only `"Past questions"` (`#btnExplainHistory` / `#explainSavedHistory`) viewer using `DESIGN.md` `var(--...)` tokens, `escapeHtml()`, `:focus-visible`, and `prefers-reduced-motion` -- completes FR-13 zero-memorization entry points and C6 drawer history UX without breaking Story 13.2 or Story 15.4 interactions.
- [x] `tests/atomic-state.test.mjs` -- Add Story 16.3 tests asserting `STATE_COLLECTION_LIMITS.sideChannelHistory === 15`, atomic sibling `.tmp` + `renameSync` writes with zero `.tmp` leftovers, newest-first eviction at cap 15, user-owned `ai-reply` quote retention, corrupt array repair, and zero mutation of `MAIN_THREAD_STATE_KEYS` -- enforces the history cap in the state suite.
- [x] `tests/side-channel.test.mjs` -- Update governance check for Story 16.3's recorded decision, keep `GIT_TRACE` read-only (`persistHistory: false`), update the MCP stdio round-trip check to `{ strictStateFileBytes: false }` per Story 16.1 Design Note #4, and verify persisted `sideChannelHistory` survives across MCP restarts while remaining completely absent from routine `vibe_debrief_get_state({})` and `hook-runner.mjs` -- proves SM-5, SM-6, and FR-12 isolation with persistence enabled.
- [x] `tests/panel-a11y.test.mjs`, `tests/theme-parity.test.mjs` & `tests/cockpit-e2e.test.mjs` -- Add static `assertExplainTriggerEnumeration` (failing if any of the 5 artifact classes loses its trigger/wiring or if any slash command exists), pure/DOM/real-MCP E2E tests clicking each of the 5 artifact classes and verifying exact scope pills + `Escape` focus restore + restart history pull + routine `get_state` cleanliness, and dual-theme `var(--...)` / WCAG AA checks -- proves all Story 16.3 acceptance criteria end to end.

**Acceptance Criteria:**
- Given `tests/panel-a11y.test.mjs`, when `assertExplainTriggerEnumeration` runs, then it enumerates all 5 artifact classes (`ai-reply`, `symbol-chip`, `flow-node`, `recent-change-row`, `curator-handoff`), verifies rendered `data-explain-trigger` markup and `openExplainDrawer`/`handoffToExplainDrawer` wiring for each class, verifies zero slash commands/memorized triggers anywhere, and throws if any single artifact class is stripped.
- Given `tests/atomic-state.test.mjs`, when 20 side-channel Q&A entries (including `ai-reply` quotes) and corrupt payloads are written via `recordSideChannelHistoryEntry` / `savePersistedState`, then `sideChannelHistory` persists atomically with zero `.tmp` leftovers, caps at `15` entries newest-first, retains bounded user-initiated quotes, repairs corrupt arrays to `[]`, and leaves all `MAIN_THREAD_STATE_KEYS` unchanged.
- Given `tests/side-channel.test.mjs` and `tests/cockpit-e2e.test.mjs`, when Q&A entries exist in `sideChannelHistory`, then `buildFullPanelState` and routine `vibe_debrief_get_state({})` contain no `sideChannelHistory` field and zero side-channel Q&A / quote text (`SM-5`), `hook-runner.mjs` (`SM-6`) never emits or alters it, `MAIN_THREAD_STATE_KEYS` stay 100% byte-identical across MCP side-channel calls, and a restarted session can pull saved history via `mode: "history"`.
- Given DOM and real-MCP E2E harnesses in `tests/panel-a11y.test.mjs` and `tests/cockpit-e2e.test.mjs`, when each of the 5 artifact class triggers is clicked, then `#explainDrawer` opens with the matching scope pill (`"Scoped to reply"` with on-click `lastAssistantMessage`/transient quote, `"Scoped to symbol"`, `"Scoped to flow item"`, `"Scoped to recent change"`, or handed-off scope), emits zero `ui/message` frames, and restores focus on `Escape`.
- Given the completed changes, when `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` execute, then all exit `0` with zero test failures, zero todo tests, all 4 version locations synced, and inline `<script>` validated cleanly.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

Key contracts preserved and extended by Story 16.3 for Epic 17 (Wide On-Demand Canvas) and Epic 18 (PRD Done-when acceptance suite):

1. **`EXPLAIN_ARTIFACT_TRIGGERS` Enumeration Contract (`FR-13`):**
   - `ai-reply` -> `#btnExplainAiReply` (`#explainReplyBar` inside `#day1OverviewView`), calls `openExplainDrawer({ scopeKind: "ai-reply", title: "Latest AI reply", source: "ai-reply", useLastAssistantMessage: true }, { triggerId: "btnExplainAiReply", triggerEl, resolveScopeOnOpen: true })`.
   - `symbol-chip` -> `.explain-symbol-chip` alongside symbol chips in `#codeProofPane`, `#flowSelectionTray`, and `#studyGuideGrid`, calls `openExplainDrawer({ scopeKind: "symbol", symbol, filePath, anchorRef, source: "symbol-chip" }, ...)`.
   - `flow-node` -> `#btnFlowExplainNode` in `#flowSelectionTray`, calls `openExplainDrawer(uiState.flowCanvas.activeTarget, { triggerId: "btnFlowExplainNode", ... })`.
   - `recent-change-row` -> `#resumeRecapExplain_${idx}` in `#resumeRecapSlot` and `#inspectorBulletExplain${i}` in `#plainWhyBullets`, calls `openExplainDrawer({ scopeKind: "recent-change", ... }, ...)`.
   - `curator-handoff` -> `#btnCuratorAskAbout` (`Ask about this →`) in `#curatorDrawer`, calls `handoffToExplainDrawer(...)`.

2. **Bounded Atomic `sideChannelHistory` Contract (`C6`, `SM-5`):**
   - Persisted at `.zcode/vibe-debrief-state.json` under `sideChannelHistory` (capped at `STATE_COLLECTION_LIMITS.sideChannelHistory = 15`, newest-first).
   - Never exposed on `buildFullPanelState` or routine `vibe_debrief_get_state({})`; pulled explicitly via `vibe_debrief_get_state({ explainRequest: { mode: "history" } })` or returned alongside `mode: "ask"` responses.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`; `assertExplainTriggerEnumeration` lists every artifact class and its trigger wiring (and fails if any class is removed); `sideChannelHistory` cap `15` is enforced atomically in `tests/atomic-state.test.mjs`; routine `vibe_debrief_get_state({})` contains zero side-channel text in `tests/side-channel.test.mjs` and `tests/cockpit-e2e.test.mjs`; clicking each of the 5 artifact classes in the DOM & E2E harnesses opens `#explainDrawer` with the matching scope pill.
- `node scripts/check-version-sync.mjs` -- expected: exit `0`, all 4 internal version locations synced to `0.4.0`.
- `node ../scripts/validate.mjs` -- expected: exit `0`, marketplace/plugin JSON valid, all `scripts/*.mjs` pass `node --check`, and inline `<script>` in `assets/panel.html` parses cleanly.
