---
title: 'deriveStudyGuide: auto-derived concept cards (zero upkeep)'
type: feature
ticket: 1
story: '15.1'
created: '2026-12-02'
status: done
route: oneshot
route_source: queue
risk: medium
review: none
review_source: pinned
covers: [R1, FR-10, RULE-3, C5]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/epic-study-guide.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
---

# Story 15.1 — `deriveStudyGuide`: auto-derived concept cards (zero upkeep)

## Delivered

1. **Deterministic 3-source Study Guide derivation (`scripts/debrief-engine.mjs`)**:
   - Exported `STUDY_GUIDE_EMPTY_STATE_COPY`, `STUDY_GUIDE_LIMITS`, and `deriveStudyGuide(workspaceRoot, options)`.
   - Draws strictly from git and filesystem signals across AD-8's three automated sources (`aiUsed: false`, zero network calls, zero model keys):
     - **Static repo signals:** `deriveRepoStructure`, `classifyProjectType`, config files (`package.json`, `tsconfig.json`, `AGENTS.md`, etc.).
     - **Git history signals:** `buildChangeTimeline` hotspots gated behind `hasGitMarker` (git-less workspaces spawn zero git processes).
     - **Live code signals:** `extractFileSymbols`, `scanImportGraph`, deterministic comment extraction, and declaration-aware line matching.
   - Synthesizes bounded concept cards (`maxCards: 8`, `1..3` anchors per card) verified on disk via `ciVerifyAnchor` (workspace-contained, `.zcode/` excluded, 1-based line within on-disk line count), using plain active C3-compliant copy.
   - Emits the exact `EXPERIENCE.md` empty-state contract (`"No multi-file patterns detected yet — cards appear automatically as your codebase grows."`) on empty, single-README, or trivial workspaces.
   - Refreshes lazily via Epic 9's freshness contract (`captureFreshnessLock` / `assessFreshnessLocks` + watched workspace signature) on guide open or detected change, never per turn.
2. **Panel state & MCP wiring (`scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`)**:
   - `buildFullPanelState` includes `studyGuide` read-only without writing `.zcode/` files.
   - `vibe_debrief_open` and `vibe_debrief_get_state` pass `studyGuideRefresh` on explicit refresh; `vibe_debrief_publish` passes `{ includeStudyGuide: false }` so turn publishes never trigger derivation; `scripts/hook-runner.mjs` never invokes `deriveStudyGuide`.
3. **ReDoS fix in `extractFileSymbols` (`scripts/live-repo-engine.mjs`)**:
   - Anchored the JS/TS import regex to statement boundaries with comma-delimited clauses, eliminating exponential backtracking on prose comments.
4. **Tests (`tests/study-guide.test.mjs`)**:
   - Added 8 unit/integration tests covering retry/backoff + atomic-rename fixtures, empty/single-README/trivial repos, zero-key/zero-network execution, zero git spawns on git-less workspaces, lazy freshness refresh after fixture edits, zero per-turn hook/publish invocation, real-repo smoke check, and negative anchor verification.

## Verification

- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` — exit `0` (662 tests, 109 suites: 660 pass, 2 skipped Windows filename tests, 0 fail; all 4 version locations synced to `0.4.0`).
