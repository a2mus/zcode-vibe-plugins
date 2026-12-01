---
title: 'Stop-hook synthesis gated behind the milestone rhythm'
type: feature
ticket: 6
story: '13.6'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: high
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R5, FR-14, SM-6, C4, C6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/story-quiet-by-default-rhythm-detection-milestone-cold-start-plan.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/story-agent-facing-contract-rhythm-gated-skills-commands-publish-semantics-plan.md'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/hook-runner.mjs'
  - 'assets/panel.html'
  - 'tests/debrief-engine.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
  - 'tests/atomic-state.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 (uncommitted Epics 10-12 and Stories 13.1-13.5 changes in AGENTS.md, scripts/, skills/, commands/, assets/panel.html, and tests/). Line citations below reflect the working tree observed on 2026-12-01.'
  - 'Deliberate legacy test updates required: tests/transports-and-sync.test.mjs:906-908 (1-file routine stop expecting new debrief), :1150-1182 (AI failure fallback with 0 touched files), :1184-1257 (AI synthesis merge with 0 touched files), and :1528 (Story 9.2 stop-lock test with only 1 touched file) assert pre-VibeCompass unconditional per-turn Stop synthesis. They must be deliberately updated to the Story 13.6 rhythm contract and the test migration recorded in epic-calm-hud-day1.md ## Notes.'
  - 'Wave-1/2 epic directories (_bmad-output/initiative-vibe-debrief/tickets/epic-atomic-state/, epic-cockpit-contract/, etc.) and tests/debrief-engine.test.mjs unit tests that call synthesizeHeuristicDebrief directly remain untouched.'
deferred:
  - 'Full user-facing VibeCompass brand sweep, formatDebriefMarkdown wording cleanup, and gated plugin/tool/URI identifier migration belong to Epic 18.'
  - 'Replacing the #focalStubView placeholder opened by #btnMilestoneExplain with the live Change Inspector / 3-notch zoom dial / Study Guide / Explain drawer belongs to Epics 14-16.'
---

<intent-contract>

## Intent

**Problem:** Stories 13.3–13.5 delivered the quiet-by-default rhythm engine (`evaluateMilestoneRhythm`, `evaluateColdStartRhythm`, `evaluatePublishRhythm`), the Calm HUD surfaces (`#calmAmbientStrip`, `#milestoneBanner`, `#resumeRecapSlot`), and rhythm-gated agent instructions (`skills/`, `commands/`, `SessionStart`), but `scripts/hook-runner.mjs` `stop` mode (`:344-478`) still executes `synthesizeHeuristicDebrief`, `tryOptionalAiDebriefSynthesis`, `withFreshnessLock`, and `currentDebrief` + `history` persistence **unconditionally on every turn** whenever `!state.agentPublishedThisTurn` — violating the PRD Won't-Do ban on *"Auto-runs on trivial or routine turns"* (`FR-14`, `SM-6`, `C4`). In addition, `stop` mode does not evaluate `evaluateColdStartRhythm` (`scripts/debrief-engine.mjs:4422-4476`) when an aged `lastSessionAt` exists without a prior `session-start` reset.

**Approach:**
1. Extract a pure, deterministic Stop-hook rhythm decision helper `evaluateStopRhythm(workspaceRoot, state, options)` in `scripts/debrief-engine.mjs` that arbitrates `agentPublishedThisTurn`, `evaluateMilestoneRhythm`, and `evaluateColdStartRhythm` so routine turns return `{ shouldSynthesize: false, reason: "routine" }`, agent-published turns return `{ shouldSynthesize: false, reason: "agent-published" }`, and only Milestone (`N >= 3` distinct non-`.zcode/` files, guarded by `lastMilestoneTurn`) or Cold-Start (`lastSessionAt` gap `>= 24h`) turns authorize synthesis (`shouldSynthesize: true`), emitting at most one calm surface (`milestone` supersedes `cold-start` to guarantee single-surface arbitration).
2. Gate `scripts/hook-runner.mjs` `stop` mode (`:344-478`) behind `evaluateStopRhythm`:
   - Routine stops perform **bookkeeping only** (`lastAssistantMessage`, `turnCount`, `agentPublishedThisTurn: false`, `lastSessionAt`, `rhythm`, `resumeRecap` clear when applicable) — writing **no** synthesized `currentDebrief` or `history` entry and making **zero** calls to `synthesizeHeuristicDebrief`, `tryOptionalAiDebriefSynthesis`, or `withFreshnessLock`.
   - Agent-published stops preserve `currentDebrief` and `history` intact, reset `agentPublishedThisTurn: false`, and preserve same-turn `milestone-publish-` / `cold-start-publish-` signals while updating bookkeeping.
   - Milestone or Cold-Start stops perform **at most one** synthesis (heuristic + gated optional AI fallback + `withFreshnessLock`) and persist the resulting `rhythm` signal (and `resumeRecap` on Cold-Start) so `assets/panel.html` renders the Story 4 `#milestoneBanner` or Flow-5 `#resumeRecapSlot`.
3. Deliberately update the legacy unconditional Stop-hook tests in `tests/transports-and-sync.test.mjs`, expand unit/transport/latency/E2E tests across `tests/debrief-engine.test.mjs`, `tests/transports-and-sync.test.mjs`, `tests/atomic-state.test.mjs`, and `tests/cockpit-e2e.test.mjs`, and record the Story 13.6 test-migration decision in `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md`.

## Boundaries & Constraints

**Always:**
- Enforce `FR-14` / `SM-6` / PRD Won't-Do at the hook boundary: a routine stop (`!agentPublished`, `< 3` distinct non-`.zcode/` files, non-cold-start) must NEVER invoke `synthesizeHeuristicDebrief`, NEVER invoke `tryOptionalAiDebriefSynthesis` (even when `VIBE_DEBRIEF_OPENAI_KEY` / `OPENAI_API_KEY` is set — zero network requests), NEVER call `withFreshnessLock`, and NEVER overwrite `currentDebrief` or append to `history`.
- Preserve prior `currentDebrief` when skipping synthesis on routine stops: omit `currentDebrief` and `history` from the `savePersistedState` bookkeeping patch rather than writing `currentDebrief: null`, so:
  - on a fresh workspace where `state.currentDebrief` is `"welcome-debrief"` (or seeded `null`), `persisted.currentDebrief` and `persisted.history` remain unchanged (no routine synthesis written);
  - concurrent stress snapshot validation (`tests/atomic-state.test.mjs:451-452`, `currentDebrief !== null`) and `buildFullPanelState` fallback remain intact;
  - `assets/panel.html` (`renderRhythmSurfaces` at `:1909-1990`) reads `turnCount >= 1` + `rhythm.mode === "quiet"` and rests on `#calmAmbientStrip` with zero popups/banners.
- Preserve the existing `AGENTS.md` `agentPublishedThisTurn` invariant: when `state.agentPublishedThisTurn && state.currentDebrief` is true, `stop` NEVER runs synthesis and NEVER overwrites `currentDebrief` or duplicates `history` (even on a 3+ file milestone turn or with an AI key configured), resets `agentPublishedThisTurn: false`, updates `lastAssistantMessage` / `turnCount` / `lastSessionAt`, and preserves a same-turn `milestone` (`lastMilestoneTurn === nextTurnCount`) or `cold-start-publish-` signal.
- Guarantee single-surface arbitration on `stop` (`C4`, `SM-6`): Milestone takes precedence over Cold-Start if both would trigger simultaneously (`resumeRecap: null`, `#milestoneBanner` only); Cold-Start without Milestone sets `rhythm.mode = "cold-start"` and `resumeRecap = coldStart.resumeRecap` (rendering `#resumeRecapSlot` inside `#repoOverviewCard` when present, or `#milestoneBanner` when `resumeRecap` is absent); at most one `currentDebrief` + `history` entry is produced per Milestone or Cold-Start stop.
- Retain `lastAssistantMessage` persistence on disk on every `stop` (routine, agent-published, milestone, and cold-start) so Epic 16's user-pulled `Explain this` quote continues to work while `buildFullPanelState` (`scripts/debrief-engine.mjs:4792-4820`) continues to omit `lastAssistantMessage` and `lastUserPrompt` (`SM-5`).
- Keep `<= 50ms` Stop-hook heuristic + atomic `savePersistedState` p95 and max latency (`C6`, `tests/atomic-state.test.mjs:630-733`) on both the routine bookkeeping-only path and the milestone synthesis path.
- Keep `scripts/debrief-engine.mjs` pure with respect to `stdin`/`stdout`, keep `scripts/hook-runner.mjs` `stdout` strictly a single `{}\n` JSON line with exit code `0` and clean `stderr`, and add zero external dependencies (`C1`).
- Record the deliberate Story 13.6 test-migration update in `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md` under `## Notes`.

**Never:**
- Never touch Wave-1/2 epic directories (`_bmad-output/initiative-vibe-debrief/tickets/epic-atomic-state/`, `epic-cockpit-contract/`, etc.), `.agents/skills/`, `.zcode/skills/`, `skills-lock.json`, `scripts/check-version-sync.mjs`, `.zcode-plugin/plugin.json`, or `../marketplace.json`.
- Never remove or break `synthesizeHeuristicDebrief` itself — direct unit tests (`tests/debrief-engine.test.mjs:658-751`) and `tests/atomic-state.test.mjs:684` call it directly.
- Never alter `assets/panel.html`, `scripts/mcp-server.mjs`, `skills/`, or `commands/` in Story 13.6 — Stories 13.1–13.5 already completed those layers.
- Never mark ticket `13.6` done in `tickets.toml` during planning or before implementation and full verification pass.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Routine 0/1/2-file stop (fresh or active workspace) | `user-prompt` -> `0`, `1`, or `2` distinct `post-tool` Edits (or repeated edits to 1 file, or `.zcode/` edits) -> `stop` with `last_assistant_message` | Bookkeeping only: `turnCount` increments, `lastAssistantMessage` and `lastSessionAt` updated, `agentPublishedThisTurn: false`, `rhythm: { mode: "quiet", activeSignal: null }`, `resumeRecap: null`. `currentDebrief` is NOT synthesized/overwritten (`id` remains `"welcome-debrief"` or seeded `null`/prior id), `history` length unchanged (`0` on fresh workspace), `tryOptionalAiDebriefSynthesis` receives `0` HTTP requests even with API key set | Missing/malformed stdin emits `{}\n` and exits `0` |
| Agent-published turn followed by routine stop | `vibe_debrief_publish` (`agentPublishedThisTurn: true`, `currentDebrief.id = X`) -> `stop` (0 or 1 file) | Published `currentDebrief` (`id === X`) survives untouched, `history` does not duplicate, `agentPublishedThisTurn` resets to `false`, `turnCount` increments, `lastAssistantMessage` saved, `rhythm` stays quiet (or preserves same-turn `cold-start-publish-` signal) | No error expected |
| Agent-published turn followed by milestone-sized file edits + stop | `vibe_debrief_publish` -> 3 `post-tool` Edits -> `stop` | Published `currentDebrief` survives untouched (never overwritten by heuristic/AI synthesis), `agentPublishedThisTurn` resets to `false`, `rhythm` reflects single milestone signal if not already published for this turn | Never double-synthesizes |
| Milestone-flagged stop (`>= 3` distinct non-`.zcode/` files) | `user-prompt` -> 3+ distinct `post-tool` Edits -> `stop` (no prior agent publish this turn) | `evaluateStopRhythm` returns `shouldSynthesize: true, reason: "milestone"`; runs exactly ONE synthesis (`synthesizeHeuristicDebrief` + gated `tryOptionalAiDebriefSynthesis` + `withFreshnessLock`); writes `currentDebrief` (with `freshness.lock` when git repo), prepends to `history`, sets `rhythm.mode = "milestone"`, single `rhythm.activeSignal`, `lastMilestoneTurn = nextTurnCount`, `resumeRecap = null`; panel renders `#milestoneBanner` | AI failure (HTTP 500/timeout) falls back cleanly to heuristic debrief |
| Cold-start stop (`lastSessionAt >= 24h` ago, `< 3` files) | Persisted `lastSessionAt = T - 48h` on git repo with gap commits (no `session-start`/`user-prompt` reset before `stop`) -> `stop` | `evaluateStopRhythm` returns `shouldSynthesize: true, reason: "cold-start"`; runs exactly ONE synthesis; writes `currentDebrief` + `history`, sets `rhythm.mode = "cold-start"`, single `rhythm.activeSignal`, `resumeRecap` listing gap commits (capped at 5), `lastSessionAt = nowIso`; panel renders Flow-5 `#resumeRecapSlot` inside `#repoOverviewCard` | Git-less workspace produces 0-commit `resumeRecap` with zero git spawns; invalid `GIT_PATH` degrades cleanly |
| Both aged `lastSessionAt` (`>= 24h`) AND `>= 3` files edited on `stop` | `lastSessionAt = T - 48h` + 3 distinct files in `recentTouchedFiles` -> `stop` | Milestone wins single-surface arbitration (`reason: "milestone"`, `rhythm.mode = "milestone"`, `resumeRecap: null`), producing exactly one synthesis and one surface (`#milestoneBanner`) | Never emits two simultaneous surfaces |
| Cold-start stop followed by subsequent routine stop | Turn 1 cold-start `stop` -> Turn 2 `user-prompt` -> 1-file `post-tool` -> `stop` | Turn 1 `stop` updates `lastSessionAt` to `nowIso` and surfaces `cold-start` + `resumeRecap`; Turn 2 routine `stop` sees `< 24h` gap and `< 3` files -> bookkeeping only, clears `resumeRecap = null`, returns `rhythm.mode = "quiet"` | No error expected |
| Duplicate stop call on same turn after milestone | `rhythm.lastMilestoneTurn === nextTurnCount` (e.g., same-turn `vibe_debrief_publish({ moment: "milestone" })` before `stop`) | `evaluateMilestoneRhythm` guard triggers: `shouldSynthesize: false`, existing milestone signal preserved without duplicating | Safe idempotent guard |
| Stop-hook latency budget (`<= 50ms`) | 20 iterations of routine bookkeeping cycle and 20 iterations of milestone synthesis cycle (`C6`) | Both routine and milestone p95 and max latencies stay `<= 50ms` with zero leftover `.tmp` files and bounded collections (`15/15/50/15/5`) | Fails test if p95 or max > 50ms |

</intent-contract>

## Code Map

Baseline verified 2026-12-01 on working tree above HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1`:
- `node --test "tests/*.test.mjs"` -> exit `0`; `580` tests across `86` suites (`578` pass, `0` fail, `2` skipped win32-only).
- `node scripts/check-version-sync.mjs` -> exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` -> exit `0` (`✓ vibe-debrief v0.4.0 validated`).

Files to modify:
- `scripts/debrief-engine.mjs`:
  - `:4683` (immediately after `evaluatePublishRhythm`, before `buildFullPanelState` at `:4685`) -- export pure `evaluateStopRhythm(workspaceRoot, state, options = {})`:
    - Accepts `{ nextTurnCount, nowMs }` (defaulting `nextTurnCount = (state?.turnCount || 0) + 1`, `nowMs = Date.now()`).
    - Evaluates `agentPublished = Boolean(state?.agentPublishedThisTurn && state?.currentDebrief)`.
    - Calls `evaluateMilestoneRhythm({ touchedFiles: state?.recentTouchedFiles || [], turnCount: nextTurnCount, rhythm: state?.rhythm, nowMs })`.
    - Calls `coldStart = !milestone.triggered ? evaluateColdStartRhythm(workspaceRoot, state, { nowMs }) : { triggered: false }`.
    - Preserves same-turn `cold-start-publish-` signal when `agentPublished && !milestone.triggered && state?.rhythm?.mode === "cold-start" && state?.rhythm?.activeSignal?.id?.startsWith("cold-start-publish-")`.
    - Sets `shouldSynthesize = !agentPublished && (milestone.triggered || coldStart.triggered)` and `reason` (`"agent-published" | "milestone" | "cold-start" | "routine"`).
    - Returns `{ shouldSynthesize, reason, agentPublished, milestone, coldStart, rhythm, resumeRecapPatch }` where `resumeRecapPatch` is `{ resumeRecap: null }` for milestone or routine clear, `{ resumeRecap: coldStart.resumeRecap }` for cold-start, or `{}` when preserving an active same-turn signal.
- `scripts/hook-runner.mjs`:
  - `:3-20` imports from `./debrief-engine.mjs` -- replace unused/superseded `evaluateMilestoneRhythm` import (or keep if needed, add `evaluateStopRhythm`).
  - `:344-478` `stop` branch:
    - Load `state`, extract `assistantMsg`, compute `nextTurnCount` and `nowIso`, call `const stopDecision = evaluateStopRhythm(workspaceRoot, state, { nextTurnCount })`.
    - When `!stopDecision.shouldSynthesize` (covers BOTH `agentPublishedThisTurn` preservation AND routine bookkeeping-only stops):
      - Call `savePersistedState(workspaceRoot, { lastAssistantMessage: assistantMsg, turnCount: nextTurnCount, agentPublishedThisTurn: false, lastSessionAt: nowIso, rhythm: stopDecision.rhythm, ...stopDecision.resumeRecapPatch })` — omitting `currentDebrief` and `history` completely!
      - Emit `"{}\n"` and return immediately (`synthesizeHeuristicDebrief`, `tryOptionalAiDebriefSynthesis`, and `withFreshnessLock` are never invoked).
    - When `stopDecision.shouldSynthesize` (Milestone or Cold-Start):
      - Move `steOn` / `polish` computation inside this branch; run `synthesizeHeuristicDebrief`, `tryOptionalAiDebriefSynthesis`, optional AI merge, and `withFreshnessLock` once; persist `{ lastAssistantMessage: assistantMsg, turnCount: nextTurnCount, agentPublishedThisTurn: false, lastSessionAt: nowIso, rhythm: stopDecision.rhythm, ...stopDecision.resumeRecapPatch, currentDebrief: finalDebrief, history: [finalDebrief, ...prevHistory.filter((h) => h.id !== finalDebrief.id)].slice(0, 15) }`; emit `"{}\n"` and return.
- `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md` (`:63-74` `## Notes`):
  - Add a dated `Decision: 2026-12-01 (Story 13.6 — Stop-hook rhythm gating & test migration)` note recording the deliberate update of legacy unconditional Stop-hook assertions in `tests/transports-and-sync.test.mjs:906-908, 1150-1257, 1528` to the Story 13.6 milestone/cold-start rhythm contract.

Test files to update:
- `tests/debrief-engine.test.mjs`:
  - Import `evaluateStopRhythm` and add a `describe("Story 13.6 — evaluateStopRhythm (stop-hook gating)", ...)` suite proving:
    - routine 0/1/2-file state returns `shouldSynthesize: false, reason: "routine", rhythm.mode: "quiet"`;
    - `agentPublishedThisTurn: true` with `currentDebrief` returns `shouldSynthesize: false, reason: "agent-published"` even when 3+ files are in `recentTouchedFiles` or `lastSessionAt` is aged;
    - milestone (`>= 3` distinct non-`.zcode/` files) returns `shouldSynthesize: true, reason: "milestone", rhythm.mode: "milestone", resumeRecapPatch: { resumeRecap: null }` and guards duplicate turn (`lastMilestoneTurn === nextTurnCount`);
    - cold-start (`lastSessionAt >= 24h`, `< 3` files) returns `shouldSynthesize: true, reason: "cold-start", rhythm.mode: "cold-start", resumeRecapPatch.resumeRecap` with gap commits;
    - milestone supersedes cold-start when both conditions hold simultaneously (single-surface invariant).
- `tests/transports-and-sync.test.mjs`:
  - `:903-909` (`emits exactly one protocol JSON line in every lifecycle mode`) -- update legacy routine-stop assertions (`1` touched file `scripts/transport.mjs`) to assert routine bookkeeping contract: `persisted.turnCount === 1`, `persisted.lastAssistantMessage === "Implemented the transport suite. Tests pass."`, `persisted.rhythm.mode === "quiet"`, `persisted.rhythm.activeSignal === null`, `persisted.currentDebrief.id === "welcome-debrief"` (no routine synthesis), `persisted.history.length === 0`.
  - `:1120-1148` (`preserves an agent-published debrief on stop`) -- retain existing routine-stop survival assertions and add an explicit check (or companion case) confirming `agentPublishedThisTurn` also survives a milestone-sized stop without overwriting `currentDebrief`.
  - `:1150-1182` (`falls back to the heuristic debrief when AI synthesis fails`) -- update fixture to seed 3 distinct `recentTouchedFiles` (milestone stop) so AI fallback is legitimately invoked and falls back to heuristic debrief (`rhythm.mode === "milestone"`, `history.length === 1`).
  - `:1184-1257` (`merges OpenAI-compatible AI synthesis into the stop debrief`) -- update fixture to seed 3 distinct `recentTouchedFiles` (milestone stop) so AI merge runs once and updates `currentDebrief` + `rhythm.mode === "milestone"`.
  - `:1526-1538` (`Story 9.2 — stop hook renders heuristic debrief with freshness lock, and advancing HEAD flags stale`) -- update `recentTouchedFiles` from 1 file (`["src/engine.mjs"]`) to 3 distinct files (`["src/engine.mjs", "src/routes.mjs", "src/store.mjs"]`) so the Story 9.2 stop-hook lock test executes on a genuine milestone stop.
  - Append `describe("Story 13.6 — Stop-hook synthesis gated behind milestone/cold-start rhythm", ...)`:
    - Routine stop fixture (1 edited file, even with `VIBE_DEBRIEF_OPENAI_KEY` + mock HTTP server running): writes no new `currentDebrief` (`id` remains `"welcome-debrief"`, or `null` when seeded `null`), `history` stays empty, `turnCount` increments, `lastAssistantMessage` persists, `rhythm.mode === "quiet"`, and the mock AI server receives **0** HTTP requests.
    - Milestone stop fixture (3 distinct files via `post-tool` -> `stop`): produces **exactly one** synthesis (`currentDebrief.id` starts with `"debrief-"`, `history.length === 1`, `rhythm.mode === "milestone"`, `rhythm.activeSignal.scopeSummary` populated).
    - Cold-start stop fixture (aged `lastSessionAt` on a dated-commit git repo -> `stop`): produces **exactly one** synthesis and surfaces `rhythm.mode === "cold-start"`, `rhythm.activeSignal.kind === "cold-start"`, and `resumeRecap` listing only the gap commits.
    - `agentPublishedThisTurn` survival fixture: agent publishes `currentDebrief`, then routine stop runs -> published `currentDebrief` survives, `agentPublishedThisTurn` resets to `false`, `rhythm` stays quiet, `history.length === 1`, 0 AI requests.
- `tests/atomic-state.test.mjs`:
  - `:630-733` (`keeps Stop-hook heuristic synthesis + atomic savePersistedState within <= 50ms (C6)`) -- incorporate `evaluateStopRhythm` into the milestone cycle AND add a 20-iteration routine bookkeeping-only Stop-hook cycle benchmark asserting both p95 and max `<= 50ms` with zero leftover `.tmp` files.
- `tests/cockpit-e2e.test.mjs`:
  - Append a Story 13.6 E2E test verifying: (a) a routine stop leaves `#calmAmbientStrip` resting (`Live on disk · Quiet`) with zero `#milestoneBanner` and zero routine `history` synthesis; (b) a cold-start `stop` (aged `lastSessionAt` on dated-commit git repo) renders `#resumeRecapSlot` inside `#repoOverviewCard` with the gap commits and zero duplicate `#milestoneBanner`.

Read-only files (do NOT modify):
- `assets/panel.html`, `scripts/mcp-server.mjs`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`, `skills/`, `commands/`, `.zcode-plugin/plugin.json`, `../marketplace.json`, `.agents/skills/`, `.zcode/skills/`, `skills-lock.json`, and all Wave-1/2 epic folders.

## Tasks & Acceptance

**Execution:**
- [ ] `scripts/debrief-engine.mjs` -- Export pure `evaluateStopRhythm(workspaceRoot, state, options)` implementing routine vs agent-published vs milestone vs cold-start gating and single-surface arbitration (`milestone` > `cold-start`) -- centralizes Stop-hook gating logic cleanly for unit and transport testing.
- [ ] `scripts/hook-runner.mjs` -- Wire `evaluateStopRhythm` into `stop` mode so routine stops perform bookkeeping only (`lastAssistantMessage`, `turnCount`, `agentPublishedThisTurn: false`, `lastSessionAt`, `rhythm`, optional `resumeRecap: null`) without calling synthesis or writing `currentDebrief`/`history`, agent-published stops preserve `currentDebrief` intact, and only Milestone or Cold-Start stops perform one synthesis -- enforces `FR-14` / `SM-6` / PRD Won't-Do at the hook boundary.
- [ ] `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md` -- Record the dated `Decision: 2026-12-01 (Story 13.6)` note documenting the deliberate migration of legacy unconditional Stop-hook assertions in `tests/transports-and-sync.test.mjs` -- satisfies epic governance and traceability.
- [ ] `tests/debrief-engine.test.mjs` & `tests/atomic-state.test.mjs` -- Add `evaluateStopRhythm` unit tests (routine, agent-published, milestone, cold-start, precedence, duplicate-turn guard) and extend the `<= 50ms` Stop-hook latency suite (`C6`) to cover both routine bookkeeping and milestone synthesis cycles -- locks pure engine gating and performance budget.
- [ ] `tests/transports-and-sync.test.mjs` & `tests/cockpit-e2e.test.mjs` -- Deliberately update legacy unconditional Stop-hook fixtures (`:903-909`, `:1150-1182`, `:1184-1257`, `:1528`), add Story 13.6 stdio hook fixtures (routine quiet + 0 AI requests, milestone single synthesis, cold-start recap surface, `agentPublishedThisTurn` survival), and add a Story 13.6 panel E2E test for cold-start stop recap rendering -- proves end-to-end compliance across hooks, MCP, and Calm HUD.

**Acceptance Criteria:**
- Given a routine stop (`0`, `1`, or `2` distinct non-`.zcode/` files touched, recent `lastSessionAt`, `agentPublishedThisTurn: false`), when `scripts/hook-runner.mjs stop` runs (even with `VIBE_DEBRIEF_OPENAI_KEY` configured), then `currentDebrief` is NOT synthesized or overwritten, `history` is unchanged, `turnCount` increments, `lastAssistantMessage` persists on disk, `rhythm.mode === "quiet"`, `rhythm.activeSignal === null`, and any configured AI endpoint receives `0` requests.
- Given a milestone stop (`>= 3` distinct non-`.zcode/` files touched via `post-tool` or `recentTouchedFiles`, `agentPublishedThisTurn: false`, not already published for `nextTurnCount`), when `scripts/hook-runner.mjs stop` runs, then **exactly one** synthesis runs, `currentDebrief` and `history` update once, `rhythm.mode === "milestone"`, `rhythm.activeSignal.kind === "milestone"`, `resumeRecap === null`, and `assets/panel.html` surfaces `#milestoneBanner`.
- Given a cold-start stop (persisted `lastSessionAt >= 24h` old on a git repo with commits in the gap, `< 3` files touched, `agentPublishedThisTurn: false`), when `scripts/hook-runner.mjs stop` runs, then **exactly one** synthesis runs, `rhythm.mode === "cold-start"`, `rhythm.activeSignal.kind === "cold-start"`, `resumeRecap.commits` holds the gap commits, and `assets/panel.html` renders `#resumeRecapSlot` inside `#repoOverviewCard` with zero duplicate banner.
- Given an agent-published turn (`agentPublishedThisTurn: true` and `currentDebrief` present), when a routine or milestone `stop` hook runs, then the agent-published `currentDebrief` survives intact without duplicate `history`, `agentPublishedThisTurn` resets to `false`, and `0` AI synthesis requests occur.
- Given the `<= 50ms` Stop-hook latency check (`tests/atomic-state.test.mjs`) and the full verification gate (`node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, `node ../scripts/validate.mjs`), when all checks execute, then p95 and max Stop-hook latencies remain `<= 50ms`, updated legacy assertions pass, and the full suite exits `0` with `0` failures.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

- **Pure `evaluateStopRhythm` helper vs inline `stop` logic:** Extracting `evaluateStopRhythm(workspaceRoot, state, options)` in `scripts/debrief-engine.mjs` mirrors Story 13.5's `evaluatePublishRhythm` pattern (`scripts/debrief-engine.mjs:4564-4683`), enables fast deterministic unit testing of every precedence edge case in `tests/debrief-engine.test.mjs`, and keeps `scripts/hook-runner.mjs` `stop` mode concise and easy to audit.
- **Omitting `currentDebrief` on routine stops rather than writing `null`:** `savePersistedState` (`scripts/debrief-engine.mjs:363-377`) merges patches over `loadPersistedState(workspaceRoot)`. Omitting `currentDebrief` and `history` from the routine bookkeeping patch avoids creating fake routine debriefs, preserves `welcome-debrief` (or any prior/seeded `null` or published `currentDebrief`), satisfies `validateParsedStateSnapshot` (`tests/atomic-state.test.mjs:451-452`), and ensures `assets/panel.html` (`renderRhythmSurfaces` at `:1909-1990`) enters the resting `#calmAmbientStrip` branch (`turnCount >= 1`, `rhythm.mode === "quiet"`, `activeSignal === null`, `resumeRecap === null`).
- **Milestone > Cold-Start precedence on `stop`:** If a workspace simultaneously has `lastSessionAt >= 24h` and `>= 3` files edited in the turn window, `milestone.triggered` takes precedence and sets `resumeRecap: null` so the Calm HUD obeys single-surface arbitration (`C4`, `SM-6`). Cold-start evaluation only executes when `!milestone.triggered`.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, 0 failures (proves routine stop writes no `currentDebrief` and leaves state quiet, milestone stop produces one synthesis, cold-start stop produces the recap surface, `agentPublishedThisTurn` survives a routine stop, `<= 50ms` Stop-hook latency holds, and all updated legacy assertions pass).
- `node scripts/check-version-sync.mjs` -- expected: exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` -- expected: exit `0` (`✓ vibe-debrief v0.4.0 validated`).
