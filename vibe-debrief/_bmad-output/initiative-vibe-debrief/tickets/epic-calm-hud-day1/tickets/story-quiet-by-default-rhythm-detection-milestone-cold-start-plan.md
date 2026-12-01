---
title: 'Quiet-by-default rhythm detection (milestone & cold-start)'
type: feature
ticket: 3
story: '13.3'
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
covers: [R3, FR-14, SM-5, SM-6, C4, C6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/story-day-1-repo-overview-the-exact-3-plain-actions-plan.md'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/hook-runner.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/live-repo-engine.mjs'
  - 'assets/panel.html'
  - 'tests/atomic-state.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 (uncommitted Epics 10-12 and Stories 13.1-13.2 changes in AGENTS.md, scripts/, assets/panel.html, and tests/). Line citations below reflect the working tree observed on 2026-12-01.'
  - 'PRD A4 unknown: exact milestone file-count and cold-start gap thresholds are not fixed in PRD/UX. Proposed defaults (milestoneMinFiles = 3 distinct files per turn window; coldStartGapMs = 24h) are centralized in RHYTHM_THRESHOLDS and overrideable via options so PO sign-off can tune them without re-slicing.'
deferred:
  - 'Rendering milestone-banner and calm-ambient-strip UI in assets/panel.html (and wiring banner CTA/Dismiss to vibe_debrief_get_state({ acknowledgeSignal: true })) belongs to Story 13.4.'
  - 'Rewriting skills/ and commands/ to rhythm-gated guidance and defining the Calm HUD publish->panel contract belongs to Story 13.5.'
  - 'Gating Stop-hook heuristic/AI currentDebrief synthesis behind Story 13.3 rhythm signals (and deliberately updating legacy stop-mode assertions in tests/transports-and-sync.test.mjs) belongs to Story 13.6.'
  - 'User-pulled Explain this drawer reading persisted lastAssistantMessage on click belongs to Epic 16.'
---

<intent-contract>

## Intent

**Problem:** Story 13.2 delivered the Day-1 `repo-overview-card` with a conditional `#resumeRecapSlot` (`assets/panel.html:826-833, 1469-1504`), and Epic 11.3 validated per-turn touched-file containment in `scripts/hook-runner.mjs:267-306`, but the hook/state layer has no quiet-by-default rhythm engine (`FR-14`, `SM-5`, `SM-6`). Routine 1-file turns and multi-file turns are indistinguishable in state, `lastSessionAt` is never tracked to detect Cold-Start/Resume gaps or derive `resumeRecap`, there is no consume-once inspect acknowledgement to auto-clear surfaced signals, and `buildFullPanelState` still embeds `lastAssistantMessage` and `lastUserPrompt` (`scripts/debrief-engine.mjs:4226-4227`) in routine `vibe_debrief_get_state` payloads.

**Approach:** Add a pure, deterministic, zero-AI rhythm engine in `scripts/debrief-engine.mjs` (`RHYTHM_THRESHOLDS`, `evaluateMilestoneRhythm`, `deriveResumeRecap`, `evaluateColdStartRhythm`, `acknowledgeRhythmSignal`) backed by bounded atomic state fields (`lastSessionAt`, `rhythm`, `resumeRecap`) normalized inside `boundStateCollections` (`C6`); strip `lastAssistantMessage` and `lastUserPrompt` from `buildFullPanelState` while keeping `state.lastAssistantMessage` persisted on disk for Epic 16's user-pulled drawer (`SM-5` epic decision 2026-11-29); wire Cold-Start detection into `session-start`, turn-window timestamps into `user-prompt`, and Milestone evaluation into both `stop` save branches in `scripts/hook-runner.mjs`; and expose consume-once inspect acknowledgement via optional `acknowledgeSignal`/`signalId` arguments on `vibe_debrief_get_state` in `scripts/mcp-server.mjs` (preserving the exact 10-tool `AD-6` surface and Story 13.2's zero-write default read).

## Boundaries & Constraints

**Always:**
- Enforce `SM-5` structurally: `buildFullPanelState` must never include `lastAssistantMessage` or `lastUserPrompt`, and neither `rhythm` nor `resumeRecap` may ever embed chat text (their copy derives exclusively from workspace-contained file paths and git commit metadata). Keep `state.lastAssistantMessage` persisted inside `.zcode/vibe-debrief-state.json` on `stop` so Epic 16's user-pulled `Explain this` drawer and existing `tests/transports-and-sync.test.mjs:904,1143` stay intact.
- Enforce `C6` state safety: route all writes through atomic `savePersistedState` (sibling `.tmp` + `renameSync` with Windows retry) and bound all new collections inside `boundStateCollections` (`rhythm.activeSignal.touchedFiles <= 15`, `resumeRecap.commits <= 5`) alongside the existing `15/15/50` caps (`history`, `recentTouchedFiles`, `confirmedLessons`).
- Keep `scripts/debrief-engine.mjs` pure with respect to `stdin`/`stdout` and guard every git invocation in `deriveResumeRecap` behind `hasGitMarker(workspaceRoot)` (`scripts/debrief-engine.mjs:3734-3743`) so git-less workspaces spawn **zero** `git` subprocesses.
- Call `buildChangeTimeline(workspaceRoot, { maxCommits: 50, sinceDays: 0 })` (`scripts/live-repo-engine.mjs:897-963`) inside `deriveResumeRecap` and filter commits deterministically in JS by `commitMs > sinceMs && commitMs <= nowMs` so multi-month gaps (> 30 days) and fixture repos with dated `GIT_AUTHOR_DATE` commits match exact gap boundaries with zero AI calls (`A2`/`AD-7`).
- Guarantee at most one calm, non-blocking active signal (`rhythm.activeSignal` is a single nullable object, never an unbounded queue; a new milestone supersedes any uninspected cold-start recap and clears `resumeRecap`, while a routine turn resets `rhythm.mode = "quiet"` and `rhythm.activeSignal = null`).
- Guarantee consume-once auto-clear on inspect: `acknowledgeRhythmSignal(workspaceRoot, { signalId })` and `vibe_debrief_get_state({ acknowledgeSignal: true })` atomically clear `rhythm.activeSignal = null`, set `rhythm.mode = "quiet"`, clear `resumeRecap = null`, record `lastInspectedSignalId`/`lastInspectedAt`, and advance `lastSessionAt` so a second read returns quiet state; when already quiet (no active signal and no `resumeRecap`), `acknowledgeRhythmSignal` is a zero-write idempotent no-op.
- Preserve Story 13.2's zero-config-writes invariant: calling `vibe_debrief_get_state({})` or `vibe_debrief_get_state({ refresh: true })` on a brand-new workspace writes zero files under `.zcode/`.
- Preserve `AD-6` (exact 10-tool MCP surface in `scripts/mcp-server.mjs` verified by `tests/transports-and-sync.test.mjs:41-52,311`), the `<= 50ms` Stop-hook heuristic p95 latency budget (`tests/atomic-state.test.mjs:661-664`), and all 4 hook lifecycle single-JSON-line stdout contracts (`tests/vibecompass-transports.test.mjs:1730-1765`).
- Keep all generated `scopeSummary`, `headline`, and `summary` strings free of `C3` banned jargon (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff`, persona names) so Story 13.2's `#resumeRecapSlot` and Story 13.4's `milestone-banner` never display banned terms.

**Never:**
- Never modify `assets/panel.html` in Story 13.3 — Story 13.2's `#resumeRecapSlot` (`assets/panel.html:826-833, 1469-1504`) already renders `state.resumeRecap` verbatim (`headline`, `summary`, `commits[].shortHash`, `commits[].subject`), and Story 13.4 owns `milestone-banner` and `calm-ambient-strip` UI edits.
- Never gate `synthesizeHeuristicDebrief` / `tryOptionalAiDebriefSynthesis` / `currentDebrief` persistence in `scripts/hook-runner.mjs` `stop` mode yet — Story 13.6 owns that behavioral change and the deliberate update of legacy stop-mode assertions in `tests/transports-and-sync.test.mjs:906-907, 1177, 1241, 1547`.
- Never modify `skills/`, `commands/`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, or `scripts/check-version-sync.mjs`.
- Never add an 11th MCP tool (`AD-6`) or any external dependency / `package.json`.
- Never mark ticket `13.3` done in `tickets.toml` before implementation and full verification pass.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| 1-file routine turn | `user-prompt` -> 1x `post-tool` Edit (`src/a.mjs`) -> `stop` with `last_assistant_message: "Secret chat text"` -> `vibe_debrief_get_state({})` | `rhythm.mode === "quiet"`, `rhythm.activeSignal === null`, `resumeRecap === null`; `"lastAssistantMessage" in panelState === false`, `"lastUserPrompt" in panelState === false`; serialized `rhythm`/`resumeRecap` contain zero chat text; `.zcode/vibe-debrief-state.json` still retains `lastAssistantMessage` for Epic 16 | No error expected |
| Same file edited 4x in one turn | `user-prompt` -> 4x `post-tool` Edit (`src/a.mjs`) -> `stop` | Deduplicated distinct count is `1` (`< 3`) -> `rhythm.mode === "quiet"`, `rhythm.activeSignal === null` | No error expected |
| 2-file turn or `.zcode/` internal writes | `user-prompt` -> `post-tool` Edit `src/a.mjs`, `src/b.mjs`, `.zcode/vibe-debrief-state.json` -> `stop` | `.zcode/` paths ignored for milestone counting -> distinct count is `2` (`< 3`) -> `rhythm.mode === "quiet"`, `rhythm.activeSignal === null` | No error expected |
| Multi-file milestone turn window (N >= 3 distinct files) | `user-prompt` -> `post-tool` Edit `src/auth/login.mjs`, `src/auth/verify.mjs`, `src/routes/session.mjs` -> `stop` | Exactly one milestone signal: `rhythm.mode === "milestone"`, `rhythm.activeSignal.kind === "milestone"`, `fileCount === 3`, `touchedFiles` has the 3 contained rel paths, `scopeSummary` derived only from file paths (no chat text), `lastMilestoneTurn === turnCount`, `resumeRecap === null` | Escaping/non-string paths already rejected by Epic 11.3 |
| Duplicate milestone evaluation on same turn | `evaluateMilestoneRhythm` invoked again with `rhythm.lastMilestoneTurn === turnCount` | Returns `triggered: false` without emitting a duplicate signal | Safe idempotent guard |
| Agent-published turn (`agentPublishedThisTurn: true`) on `stop` | `vibe_debrief_publish` -> `stop` with 1 file vs 3+ files | Existing `currentDebrief` preserved (AGENTS.md invariant), `agentPublishedThisTurn` reset to `false`, AND `rhythm` + `lastSessionAt` still updated accurately (quiet for 1 file, milestone for 3+ files) | No error expected |
| Aged `lastSessionAt` (>= 24h) on git repo with dated commits | Fixture git repo with commit C1 at `T-72h`, `lastSessionAt = T-48h`, commits C2 at `T-20h` and C3 at `T-4h`; run `session-start` at `T` | `rhythm.mode === "cold-start"`, `rhythm.activeSignal.kind === "cold-start"`, `commitCount === 2`, `resumeRecap.commits` lists ONLY `[C3, C2]` (exact hash, 7-char `shortHash`, `subject`, `date`; excludes C1); `lastSessionAt` advances to `T`; renders inside Story 2 `#resumeRecapSlot` | No throw; zero AI calls |
| Aged `lastSessionAt` with > 5 commits during gap | 8 commits dated inside `(lastSessionAt, nowMs]` | `resumeRecap.commitCount === 8`, `resumeRecap.commits.length === 5` (5 newest), summary states `Showing the 5 newest of 8 commits merged while you were away.` | Capped at persistence and derivation |
| Aged `lastSessionAt` with 0 commits during gap or git-less workspace | Non-git folder (or git repo with only pre-session commits) and `lastSessionAt = T-48h` | Zero `git` spawns on git-less workspace (`hasGitMarker` false); `rhythm.mode === "cold-start"`, `commitCount === 0`, `resumeRecap: { headline: "Welcome back", summary: "No new commits since your last session.", since, generatedAt, commitCount: 0, commits: [] }` | Missing `GIT_PATH` degrades to 0 commits without throwing |
| Fresh / absent / corrupt / future `lastSessionAt` on `session-start` | `lastSessionAt` is `null`, `"not-a-date"`, 10 min ago, or 1h in the future | Cold-start does NOT fire; `lastSessionAt` updates to `nowIso`; any existing uninspected signal is not duplicated; brand-new workspace stays `rhythm.mode === "quiet"`, `activeSignal: null`, `resumeRecap: null` | Invalid timestamps coerced to `null` |
| Inspect & auto-clear (consume-once) | Active milestone or cold-start signal -> Read 1 (`vibe_debrief_get_state({})`) -> Inspect (`vibe_debrief_get_state({ acknowledgeSignal: true })`) -> Read 2 (`vibe_debrief_get_state({})`) | Read 1 returns active signal (+ `resumeRecap` for cold-start); Inspect clears `rhythm.activeSignal = null`, `rhythm.mode = "quiet"`, `resumeRecap = null`, stamps `lastInspectedSignalId`/`lastInspectedAt`, advances `lastSessionAt`; Read 2 returns quiet state (`activeSignal: null`, `resumeRecap: null`) and `#resumeRecapSlot` hides in panel | Mismatched `signalId` leaves newer signal intact; inspecting when quiet writes zero disk files |
| Atomic save & collection bounds (`C6`) | `savePersistedState` with 25 `rhythm.activeSignal.touchedFiles`, 12 `resumeRecap.commits`, 18 `history`, 18 `recentTouchedFiles`, 55 `confirmedLessons`, plus corrupt `rhythm: "bad"` / `resumeRecap: []` | Sibling `.tmp` + `renameSync` leaves zero `.tmp` files; bounds enforced (`touchedFiles <= 15`, `commits <= 5`, `history <= 15`, `recentTouchedFiles <= 15`, `confirmedLessons <= 50`); corrupt `rhythm` coerces to default quiet object and corrupt `resumeRecap` coerces to `null` | Read-only workspace errors swallowed cleanly |

</intent-contract>

## Code Map

Baseline verified 2026-12-01 on the working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1`):
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; `545` tests across `76` suites (`543` pass, `0` fail, `2` skipped win32-only); all 4 version locations synced to `0.4.0`.
- `node ../scripts/validate.mjs` -> exit `0` (`vibe-debrief v0.4.0 validated`).

Files to modify:
- `scripts/debrief-engine.mjs`:
  - `:59-85` `STATE_COLLECTION_LIMITS` & `boundStateCollections(state)` -- add `rhythmTouchedFiles: 15` and `resumeRecapCommits: 5` caps; add `RHYTHM_THRESHOLDS` (`milestoneMinFiles: 3`, `coldStartGapMs: 24 * 60 * 60 * 1000`, `maxResumeCommits: 5`, `maxSignalTouchedFiles: 15`), `createDefaultRhythmState()`, `normalizeIsoTimestamp(value)`, `normalizeRhythmState(raw)`, and `normalizeResumeRecap(raw)`; invoke them inside `boundStateCollections` so every `loadPersistedState` / `savePersistedState` enforces `C6` bounds, single-signal invariants (`mode: "quiet"` whenever `activeSignal === null`), and structural `SM-5` chat-key stripping.
  - `:230-251` `createDefaultState(workspaceRoot)` -- add `lastSessionAt: null`, `rhythm: createDefaultRhythmState()`, and `resumeRecap: null`.
  - `:4098-4100` (between `deriveRepoOverview` and `buildFullPanelState`) -- export pure rhythm engine functions:
    - `evaluateMilestoneRhythm({ touchedFiles, turnCount, rhythm, nowMs, milestoneMinFiles })` (with helper `buildMilestoneScopeSummary(distinctFiles)` producing plain, jargon-free directory summaries from workspace-contained paths only, ignoring `.zcode/` paths).
    - `deriveResumeRecap(workspaceRoot, lastSessionAt, options?)` (reuses `hasGitMarker` at `:3734-3743` and `buildChangeTimeline(workspaceRoot, { maxCommits: 50, sinceDays: 0 })` imported at `:16`, filters `commitMs > sinceMs && commitMs <= nowMs`, caps `commits` to `maxResumeCommits`, zero AI calls).
    - `evaluateColdStartRhythm(workspaceRoot, state, options?)` (compares `nowMs - lastSessionMs >= coldStartGapMs`, invokes `deriveResumeRecap`, builds single `cold-start` signal + `resumeRecap`).
    - `acknowledgeRhythmSignal(workspaceRoot, options?)` (atomic consume-once clear via `savePersistedState`; zero-write no-op when already quiet or when `signalId` guard does not match).
  - `:4100-4238` `buildFullPanelState(workspaceRoot)` -- omit `lastUserPrompt` (`:4226`) and `lastAssistantMessage` (`:4227`) to enforce `SM-5` structurally on routine/proactive `get_state` payloads; include `rhythm: normalizeRhythmState(state.rhythm)`, `resumeRecap: normalizeResumeRecap(state.resumeRecap)`, and `lastSessionAt: normalizeIsoTimestamp(state.lastSessionAt)`.
- `scripts/hook-runner.mjs`:
  - `:3-18` imports from `./debrief-engine.mjs` -- import `evaluateColdStartRhythm` and `evaluateMilestoneRhythm`.
  - `:168-190` `session-start` branch -- call `evaluateColdStartRhythm(workspaceRoot, state)`; persist `{ lastSessionAt: coldStart.lastSessionAt, ...(coldStart.triggered ? { rhythm: coldStart.rhythm, resumeRecap: coldStart.resumeRecap } : {}) }` via `savePersistedState`; preserve the existing `{ additionalContext }` single-line frame unchanged.
  - `:202-208` `user-prompt` branch -- add `lastSessionAt: new Date().toISOString()` to the existing `savePersistedState` patch.
  - `:338-460` `stop` branch -- compute `milestone = evaluateMilestoneRhythm({ touchedFiles: state.recentTouchedFiles || [], turnCount: nextTurnCount, rhythm: state.rhythm })` before the `agentPublishedThisTurn` check at `:345`; persist `rhythm: milestone.rhythm`, `lastSessionAt: nowIso`, and `...(milestone.clearResumeRecap ? { resumeRecap: null } : {})` in BOTH save paths (`:346-350` and `:451-456`), while leaving existing `lastAssistantMessage`, `currentDebrief`, and `history` behavior intact until Story 13.6.
- `scripts/mcp-server.mjs`:
  - `:10-28` imports from `./debrief-engine.mjs` -- import `acknowledgeRhythmSignal`.
  - `:218-239` `vibe_debrief_get_state` tool `inputSchema.properties` -- add optional `acknowledgeSignal` (`boolean`) and `signalId` (`string`) properties (keeping `additionalProperties: false` and the exact 10-tool `AD-6` surface).
  - `:901-927` `handleToolCall` for `vibe_debrief_open` / `vibe_debrief_get_state` -- when `args.acknowledgeSignal === true`, call `acknowledgeRhythmSignal(workspaceRoot, { signalId: typeof args.signalId === "string" && args.signalId.trim() ? args.signalId.trim() : undefined })` before calling `buildFullPanelState(workspaceRoot)`.

Read-only files (do NOT modify):
- `assets/panel.html` -- Story 13.2's `#resumeRecapSlot` (`:826-833`) and `renderResumeRecapSlot` (`:1469-1504`) already render `state.resumeRecap` and hide it when `null`; Story 13.4 owns `milestone-banner` and `calm-ambient-strip`.
- `scripts/live-repo-engine.mjs` -- reuse exported `buildChangeTimeline` (`:897-963`) unchanged.
- `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`, `skills/`, `commands/`, `tests/panel-shell-lint.test.mjs`, `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs` -- untouched in Story 13.3.

Test files to update / expand:
- `tests/debrief-engine.test.mjs` -- unit tests for `RHYTHM_THRESHOLDS`, `evaluateMilestoneRhythm` (0/1/2 files quiet, repeated single-file edits quiet, `.zcode/` ignored, N>=3 distinct files single milestone + jargon-free `scopeSummary`, duplicate turn guard), `deriveResumeRecap` & `evaluateColdStartRhythm` (dated commits strictly filtered to `(lastSessionAt, nowMs]`, cap at 5 commits, 0 commits in gap, git-less zero-git-spawn check via `GIT_TRACE`, missing `GIT_PATH` graceful fallback, absent/fresh/corrupt/future `lastSessionAt`), `acknowledgeRhythmSignal` (consume-once, `signalId` guard, idempotent no-op with zero disk writes when quiet), and `buildFullPanelState` `SM-5` structural enforcement (no `lastAssistantMessage` or `lastUserPrompt` keys; `rhythm` + `resumeRecap` exposed).
- `tests/transports-and-sync.test.mjs` -- hook + MCP stdio fixture tests covering: (a) 1-file routine turn (`user-prompt` -> 1x `post-tool` -> `stop` -> `vibe_debrief_get_state`) producing no milestone flag and no chat-text echo in `get_state` payload; (b) N-file (>= 3 distinct files) turn window producing exactly one milestone signal, cleared on inspect (`acknowledgeSignal: true`) and staying quiet on a second read; (c) aged `lastSessionAt` on a fixture git repo with dated commits (`GIT_AUTHOR_DATE` / `GIT_COMMITTER_DATE`) where `session-start` produces a cold-start signal whose `resumeRecap` lists ONLY commits made during the gap, and a second read after inspect clears both `activeSignal` and `resumeRecap`.
- `tests/atomic-state.test.mjs` -- extend atomic persistence and collection-bounds coverage (`:357-400`) to assert `rhythm.activeSignal.touchedFiles` (cap 15), `resumeRecap.commits` (cap 5), `lastSessionAt`, and corrupt-field normalization survive atomic sibling-`.tmp` + `renameSync` writes with zero leftover `.tmp` files and without regressing the `<= 50ms` Stop-hook heuristic budget.
- `tests/cockpit-e2e.test.mjs` -- real `assets/panel.html` <-> spawned `scripts/mcp-server.mjs` E2E test proving that after `session-start` with an aged `lastSessionAt` on a dated-commit fixture repo, `#resumeRecapSlot` inside `#repoOverviewCard` renders the exact gap commits (and omits pre-session commits), and after inspect (`vibe_debrief_get_state({ acknowledgeSignal: true })`) a second read clears the signal and hides `#resumeRecapSlot`.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/debrief-engine.mjs` -- Add `RHYTHM_THRESHOLDS`, bounded state defaults/normalizers (`lastSessionAt`, `rhythm`, `resumeRecap` in `createDefaultState` + `boundStateCollections`), pure rhythm functions (`evaluateMilestoneRhythm`, `deriveResumeRecap`, `evaluateColdStartRhythm`, `acknowledgeRhythmSignal`), and `SM-5` structural cleanup + `rhythm` exposure in `buildFullPanelState` -- delivers deterministic, zero-AI, bounded rhythm detection and consume-once inspect clearing.
- [x] `scripts/hook-runner.mjs` -- Wire `evaluateColdStartRhythm` in `session-start`, `lastSessionAt` stamping in `user-prompt`, and `evaluateMilestoneRhythm` across both `stop` save branches -- connects lifecycle hooks to quiet/milestone/cold-start rhythm state without breaking existing `stop` synthesis tests (Story 13.6) or single-line stdout contracts.
- [x] `scripts/mcp-server.mjs` -- Add optional `acknowledgeSignal` and `signalId` arguments to `vibe_debrief_get_state` and invoke `acknowledgeRhythmSignal` when `acknowledgeSignal === true` -- enables consume-once clearing over MCP stdio while preserving `AD-6`'s 10-tool surface and Story 13.2's zero-write default read.
- [x] `tests/debrief-engine.test.mjs` -- Add unit tests for milestone thresholds/dedup/turn-guard, cold-start dated-commit filtering/capping/zero-git-spawn/missing-git-fallback, consume-once `acknowledgeRhythmSignal`, and `SM-5` structural absence of chat text in `buildFullPanelState` -- verifies every engine edge case deterministically.
- [x] `tests/transports-and-sync.test.mjs` -- Add hook + MCP stdio integration fixtures for 1-file routine turn, N-file milestone turn window, aged `lastSessionAt` dated-commit cold-start recap, and inspect + second-read auto-clear -- proves end-to-end hook-to-MCP rhythm behavior.
- [x] `tests/atomic-state.test.mjs` -- Add atomic-write and bounds assertions for `rhythm` (`touchedFiles <= 15`), `resumeRecap` (`commits <= 5`), `lastSessionAt`, and corrupt-field coercion -- proves `C6` state safety and `<= 50ms` Stop-hook latency retention.
- [x] `tests/cockpit-e2e.test.mjs` -- Add real panel-to-MCP E2E test showing `session-start` cold-start `resumeRecap` commits rendering inside Story 2's `#resumeRecapSlot` and hiding cleanly on a second read after inspect -- proves the Story 2 overview-card slot integration end to end.

**Acceptance Criteria:**
- Given a 1-file routine turn (`user-prompt` -> 1x `post-tool` Edit -> `stop` with an assistant reply), when `vibe_debrief_get_state({})` runs, then `rhythm.mode === "quiet"`, `rhythm.activeSignal === null`, `resumeRecap === null`, neither `lastAssistantMessage` nor `lastUserPrompt` appears on the `get_state` payload (`SM-5`), and no assistant chat text appears inside `rhythm` or `resumeRecap` (while `.zcode/vibe-debrief-state.json` still retains `lastAssistantMessage` for Epic 16).
- Given a multi-file turn window touching `N >= 3` distinct workspace-contained files (`user-prompt` -> N `post-tool` Edits -> `stop`), when `vibe_debrief_get_state({})` runs, then `rhythm.mode === "milestone"` and `rhythm.activeSignal` holds exactly one milestone signal (`kind: "milestone"`, `fileCount: N`, bounded `touchedFiles`, jargon-free `scopeSummary`, zero chat text); and a routine 1-file turn or repeated edits to 1 file never fires a milestone signal.
- Given a fixture git repository with commits dated before and during an elapsed gap (`>= 24h`) after persisted `lastSessionAt`, when `session-start` runs and the panel mounts against `scripts/mcp-server.mjs`, then `rhythm.mode === "cold-start"`, `rhythm.activeSignal.kind === "cold-start"`, `resumeRecap.commits` lists **only** the commits made during the gap (capped at 5, zero AI calls, `shortHash` + `subject`), and Story 2's `#resumeRecapSlot` inside `#repoOverviewCard` renders those exact commits.
- Given an active milestone or cold-start signal, when the consumer inspects it via `vibe_debrief_get_state({ acknowledgeSignal: true })` (or `acknowledgeRhythmSignal`) and then performs a second `vibe_debrief_get_state({})` read, then the second read returns `rhythm.mode === "quiet"`, `rhythm.activeSignal === null`, and `resumeRecap === null`, and `#resumeRecapSlot` hides in the panel.
- Given oversized or corrupt `rhythm` and `resumeRecap` payloads written through `savePersistedState`, when atomic persistence and reload run, then sibling-`.tmp` + `renameSync` leaves zero `.tmp` files, `rhythm.activeSignal.touchedFiles` is capped at `15`, `resumeRecap.commits` is capped at `5`, existing `15/15/50` caps hold, and the `<= 50ms` Stop-hook heuristic budget still passes.
- Given the completed changes, when `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` run, then all test suites exit `0` with `0` failures, all 4 version locations stay synced to `0.4.0`, and repo validation passes.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

- **Configurable thresholds for PRD A4 (`RHYTHM_THRESHOLDS`):** PRD `A4` leaves exact milestone and cold-start thresholds open for PO sign-off. Centralizing `RHYTHM_THRESHOLDS = Object.freeze({ milestoneMinFiles: 3, coldStartGapMs: 24 * 60 * 60 * 1000, maxResumeCommits: 5, maxSignalTouchedFiles: 15 })` in `scripts/debrief-engine.mjs` and accepting optional overrides (`milestoneMinFiles`, `coldStartGapMs`, `maxCommits`, `nowMs`) in the pure evaluators lets thresholds tune later with a one-line constant change and zero test or story re-slicing.
- **SM-5 structural boundary vs. Epic 16:** Per the 2026-11-29 epic decision (`epic-calm-hud-day1.md:66`), `SM-5` constrains proactive/routine state only. Persisting `state.lastAssistantMessage` in `.zcode/vibe-debrief-state.json` preserves Epic 16's on-click `Explain this` quote source and `tests/transports-and-sync.test.mjs:904,1143`, while removing `lastAssistantMessage` and `lastUserPrompt` from `buildFullPanelState` (`scripts/debrief-engine.mjs:4226-4227`) and stripping chat fields in `normalizeRhythmState`/`normalizeResumeRecap` structurally guarantees zero chat text in routine `get_state` payloads. (Grep verified zero callers in `assets/panel.html`, `scripts/mcp-server.mjs`, or `tests/` read `panelState.lastAssistantMessage` or `panelState.lastUserPrompt`.)
- **AD-6 tool-surface preservation:** Adding optional `acknowledgeSignal` and `signalId` args to `vibe_debrief_get_state` instead of introducing an 11th tool preserves `AD-6` (`EXPECTED_TOOL_NAMES` at `tests/transports-and-sync.test.mjs:41-52`), keeps default `{}` / `{ refresh: true }` reads 100% write-free (Story 13.2 Day-1 guarantee), and gives Story 13.4's `milestone-banner` CTA and `Dismiss` button a ready-made consume-once RPC call.
- **Date-window accuracy in `deriveResumeRecap`:** `buildChangeTimeline` (`scripts/live-repo-engine.mjs:897-911`) defaults to `sinceDays = 30` and formats commit author dates as `%aI`. Passing `{ maxCommits: 50, sinceDays: 0 }` disables git's `--since` 30-day cutoff so multi-week/multi-month cold starts work accurately and lets JS compare `Date.parse(commit.date) > lastSessionMs && Date.parse(commit.date) <= nowMs` deterministically; fixture repos set both `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE` via `workspace.git(..., env)` (`tests/helpers.mjs:89-91, 106-109`).
- **Story 13.3 vs. Story 13.6 Stop-hook boundary:** Story 13.3 wires milestone detection and `lastSessionAt` bookkeeping into `scripts/hook-runner.mjs` `stop` mode (both early-return and normal branches) without yet suppressing `synthesizeHeuristicDebrief` / `currentDebrief`. Story 13.6 (`after = [3, 5]`) explicitly owns gating Stop-hook debrief synthesis behind `rhythm` and updating the legacy stop-mode assertions in `tests/transports-and-sync.test.mjs`.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, 0 failures (proves new Story 13.3 rhythm unit, hook/MCP stdio, atomic-state bounds, and panel E2E tests pass alongside all existing 545 tests).
- `node scripts/check-version-sync.mjs` -- expected: exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` -- expected: exit `0` (`✓ vibe-debrief v0.4.0 validated`).
