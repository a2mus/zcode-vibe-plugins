---
title: 'Freshness payload plumbing across MCP & hooks (zero-AI)'
type: feature
ticket: 2
story: '9.2'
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
covers: [R2, FR-9, FR-6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-freshness-lock/epic-freshness-lock.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-freshness-lock/tickets/plan-9.1-freshness-lock-digest-detectfilechanges-contract.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/hook-runner.mjs'
  - 'tests/helpers.mjs'
  - 'tests/live-repo-engine.test.mjs'
  - 'tests/debrief-engine.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
warnings:
  - 'Working tree is dirty at planning time (uncommitted Epic 8.1-8.6 and Story 9.1 changes on top of HEAD 3477602bbc12855f3d9c18b2e9aa0294f43f438c). Every line number below was read from that working tree on 2026-11-30 and shifts if earlier files change.'
  - 'Epic-freshness-lock.md "Layer files" omits scripts/hook-runner.mjs and tests/debrief-engine.test.mjs; both are named or required by this story and are in scope.'
  - 'Measured on this machine (Node v26.12.1, git 2.56.0.windows.4): one git spawn costs 27-29 ms and buildFullPanelState takes about 2 ms today. Read-time assessment must stay at 2 git spawns for all surfaces; a per-surface loop would cost about 900 ms with 16 debriefs.'
  - 'With git unavailable the Story 9.1 primitives report a false stale (batchGetBlobShas returns an empty map, detectFileChanges says changed). A degraded state can only be told apart through the spawn errorCode inside scripts/live-repo-engine.mjs.'
  - 'tests/helpers.mjs runMcpServer does not blank the AI keys (only runHookRunner does). The stdio case must pass VIBE_DEBRIEF_OPENAI_KEY and OPENAI_API_KEY itself; an empty string reaches the child as an empty value, which the stop hook treats as unset (checked on Node v26.12.1).'
  - 'oversized'
deferred:
  - 'Panel freshness-pulse UI binding to freshness.status, changed, reason and detail belongs to Story 9.3.'
  - 'Epic 13 overview card and Epic 14 inspector frame build their own locks with captureFreshnessLock and assessFreshnessLocks and expose the same freshness shape; the mtime fallback for machines without git belongs to Epic 13.'
  - 'Diagram node file paths are not watched: they can be free text, may not exist, and the test fixture itself names .zcode/vibe-debrief-state.json, which would self-invalidate the lock on every state write.'
---

<intent-contract>

## Intent

**Problem:** Story 9.1 delivers the lock digest (`computeFreshnessLock`) and the change detector (`detectFileChanges`), but nothing carries a lock to the panel. `buildFullPanelState` (`scripts/debrief-engine.mjs:3639-3684`) returns no freshness fields, so `vibe_debrief_publish` and `vibe_debrief_get_state` cannot say whether a rendered debrief still matches disk, and no hook records what a debrief was rendered against. A debrief therefore keeps looking current after an out-of-band edit or a new commit (FR-9, RULE-1).

**Approach:** Stamp each rendered debrief (the `publish` tool and the `stop` hook) with a persisted git-hash lock over HEAD plus the working-tree SHAs of its `touchedFiles`. On every read `buildFullPanelState` re-assesses each carried lock from git and disk with at most two git spawns and reports `live`, `stale` or `degraded` per surface (the `currentDebrief` and every `history[]` entry), with zero AI calls. The payload fields are handed to Story 9.3 and Epic 13.

## Boundaries & Constraints

**Always:**
- Zero dependencies (`node:*` built-ins only). `scripts/live-repo-engine.mjs` and `scripts/debrief-engine.mjs` stay pure on stdio. Git runs only through `runGit`/`runGitFull` argument vectors; every watched path goes through `resolveWorkspacePath`.
- A lock is created only when a debrief is rendered. `user-prompt`, `post-tool` and the agent-published `stop` path never re-stamp it.
- `loadPersistedState`, `savePersistedState` and `ensureDebriefEnriched` never spawn git and carry `freshness` through unchanged.
- A surface reads `live` only when its carried `lock` equals the digest recomputed from disk. Every fail-safe direction reports `stale: true`.
- Keep the Story 9.1 contracts: `computeFreshnessLock` output format, the two-argument behavior of `detectFileChanges`, `checkFreshnessGate`, and `atlas.freshStatus`.
- MCP stdout carries JSON-RPC frames only; hook stdout stays one `{}` line; state writes go through `savePersistedState`.

**Never:**
- No panel or UI work (Story 9.3). No overview, inspector or guide surfaces (Epics 13-15). No mtime fallback. No new MCP tool or input field.
- Never gate freshness on a model call, an API key or `tryOptionalAiDebriefSynthesis`.
- Never watch diagram node `file` paths or anything under `.zcode/`.
- Never change `generateStandaloneHtmlArtifact` or its payload whitelist; export parity belongs to Epic 17.
- Never mark ticket `9.2` done in `tickets.toml` before the build verification passes.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Publish with touched files | Git repo; `recentTouchedFiles: ["src/a.mjs"]` | Persisted `currentDebrief.freshness = { lock: 8-hex, headSha: 40-hex, files: { "src/a.mjs": 40-hex }, lockedAt: ISO }`; `structuredContent.freshness.surfaces.currentDebrief.status === "live"` | No error expected |
| Out-of-band edit | The same state, then `src/a.mjs` rewritten on disk with no tool or hook | Next `get_state`: `status: "stale"`, `stale: true`, `changed: ["src/a.mjs"]`, `lock` unchanged, `currentLock !== lock`; text has `Edited on disk since render` | No error expected |
| HEAD moves, files identical | New commit after render | `status: "stale"`, `changed: []`, `headChanged: true` | No error expected |
| Watched file deleted | `src/a.mjs` removed | `status: "stale"` with the file in `changed` | No error expected |
| Nothing to watch | Publish with no touched files, or the welcome debrief | `lock: "empty"`, `files: {}`, `status: "live"`, zero git spawns | No error expected |
| Plugin state path touched | `recentTouchedFiles` includes `.zcode/vibe-debrief-state.json` | Excluded from `files`; can never flag the surface stale | No error expected |
| Legacy debrief, no lock, has touched files | v0.2.0-style fixture with `touchedFiles: ["src/feature.mjs"]` | `status: "degraded"`, `stale: true`, `reason: "unlocked"`; never `live` | No error expected |
| Git unavailable at read | `GIT_PATH` points at a missing binary | `status: "degraded"`, `stale: true`, `reason: "git-unavailable"`, `currentLock: null` | No throw; stdout and stderr stay protocol-clean |
| Git fails at read | `hash-object` exits non-zero without a spawn error | `status: "degraded"`, `reason: "git-failed"`, `detail` = git stderr up to 200 chars | No throw |
| Git unavailable at render | Publish or `stop` with an unusable git binary | Debrief persisted without `freshness`; the next read reports `unlocked` | Tool or hook still exits 0 |
| Non-git workspace | Plain directory with git installed | `headSha: null`; file edits still flip `live` to `stale` | No error expected |
| Hooks keep the lock | `user-prompt` and `post-tool` after a publish; `stop` with `agentPublishedThisTurn` | Persisted `currentDebrief.freshness` is identical to the publish-time lock | No error expected |
| Stop renders | No publish this turn (heuristic or AI-merged debrief) | `currentDebrief` and `history[0]` carry the same new lock | No error expected |
| Many surfaces | `currentDebrief` plus 15 history entries with files | Exactly two git spawns per `buildFullPanelState` (`hash-object --stdin-paths`, `rev-parse HEAD`) | No error expected |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 on the working tree (Node v26.12.1, git 2.56.0.windows.4):
- `node --test "tests/*.test.mjs"` -> exit `0`; `496` tests across `78` suites: `494` pass, `0` fail, `2` skipped (win32-only), `0` todo.
- `node scripts/check-version-sync.mjs` -> exit `0`; all 4 version locations synced to `0.4.0`.

- `scripts/live-repo-engine.mjs`:
  - `:48-96` `runGitFull` / `runGit` -- reuse. `errorCode` (spawn failure such as `ENOENT`) separates `git-unavailable`; a clean non-zero `status` is `git-failed`, and `rev-parse HEAD` failing that way outside a repo means `no-head`, not degraded.
  - `:104-116` `resolveWorkspacePath` -- the only path normalizer and containment guard for watched paths.
  - `:465-487` `batchGetBlobShas` -- move its body into an internal `hashPathsFull(workspaceRoot, relPaths)` returning `{ shas: Map, ok, errorCode, stderr }`; keep the public function, its signature and its result unchanged.
  - `:519-544` `computeFreshnessLock` -- reuse unchanged. Always pass `{ headSha }` so it never spawns.
  - `:563-583` `detectFileChanges` -- add an optional third argument `options.currentShas` (a `Map` from `hashPathsFull`) that skips its spawn. The two-argument behavior must not change.
  - New exports after `:583`: `captureFreshnessLock(workspaceRoot, relPaths)` and `assessFreshnessLocks(workspaceRoot, locks)`.
  - `:30-32` `gitPath()` -- tests force the degraded path by setting `GIT_PATH` to a missing binary.
- `scripts/debrief-engine.mjs`:
  - `:1-11` imports -- add `captureFreshnessLock` and `assessFreshnessLocks` from `./live-repo-engine.mjs`. That module imports only node built-ins, so no cycle forms.
  - `:1292-1421` `ensureDebriefEnriched` -- spreads `...debrief` at `:1399-1400`, so a persisted `freshness` survives. Add no git call here: this function runs on every state load.
  - `:1421` end of `ensureDebriefEnriched` -- add `withFreshnessLock(workspaceRoot, debrief)` right after it, as a sibling that both transports import.
  - `:3639-3684` `buildFullPanelState` -- add one batched assessment after `:3656`; attach the status to `currentDebrief` and each history entry and add the top-level `freshness` index.
  - `:203-217` `savePersistedState` -- unchanged and still the only state write path.
- `scripts/mcp-server.mjs`:
  - `:5-21` engine imports -- add `withFreshnessLock`. `computeFreshnessLock` at `:25` is imported but unused today; leave it.
  - `:63-158` `formatDebriefMarkdown` -- add one `> **Freshness:**` line after the Clarity line at `:75`.
  - `:192-213` `get_state` tool definition -- mention the freshness status in the description.
  - `:874-900` open and get_state -- no code change. `buildFullPanelState` at `:895` already rebuilds on every call, with or without `refresh`, which is the click-to-re-derive contract.
  - `:902-1065` publish -- stamp between `newDebrief` at `:1043` and `savePersistedState` at `:1046`.
- `scripts/hook-runner.mjs`:
  - `:3-17` imports -- add `withFreshnessLock`.
  - `:139-212` user-prompt and `:214-255` post-tool -- no code change. Their patches (`:149-155`, `:232-235`) never touch `currentDebrief`.
  - `:257-377` stop -- keep the agent-published early return at `:264-272`. Stamp `finalDebrief` once after the AI-merge block ends at `:365` and before `savePersistedState` at `:368`.
- `tests/helpers.mjs` -- add the exported `createTempGitWorkspace` and `ISOLATED_GIT_ENV` (move them from `tests/live-repo-engine.test.mjs:58-113`; `runGit` at `:66-73` is used only inside the helper).
- `tests/live-repo-engine.test.mjs` -- `:19-36` imports; `:1061-1131` is the `GIT_TRACE` spawn-count pattern to copy; `:1138-1609` is `live-repo-engine batch SHAs and freshness`, where the Story 9.1 cases end.
- `tests/debrief-engine.test.mjs` -- `:1953-2022` legacy v0.2.0 fixture (the `unlocked` case); `:2894-2897` stdio-purity guard that `debrief-engine.mjs` must keep passing.
- `tests/transports-and-sync.test.mjs` -- `:141-148` `mcpEnv` (does not blank AI keys); `:155-178` `callTool` (one fresh server process per call); `:1109-1137` publish-then-stop precedent; `:1334-1364` `startChatCompletionServer` (use it as the zero-AI tripwire). This file has no git-availability guard yet; copy `gitAvailable` / `needsGit` from `tests/vibecompass-transports.test.mjs:41-48`.
- `tests/vibecompass-transports.test.mjs:1073-1091` -- documents that `.zcode/vibe-debrief-state.json` can enter `recentTouchedFiles`. This is why the watched set must exclude `.zcode/`.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/live-repo-engine.mjs` -- add the two lock primitives and the spawn-free compare option:
  1. Extract `hashPathsFull` from `batchGetBlobShas` without changing that function.
  2. Let `detectFileChanges(workspaceRoot, sinceBlobShas, options = {})` take `options.currentShas` and skip its spawn when supplied.
  3. Add `captureFreshnessLock(workspaceRoot, relPaths)`: normalize and dedupe paths, keep only regular files, hash them in one spawn, resolve HEAD in one spawn, and return `{ lock, headSha, files, lockedAt }`. With no hashable path return `{ lock: "empty", headSha: null, files: {}, lockedAt }` with zero spawns. When hashing fails return `null`.
  4. Add `assessFreshnessLocks(workspaceRoot, locks)`: hash the union of all `files` keys in one spawn, resolve HEAD in one spawn, then per lock build the current snapshot (a vanished file hashes as `""`), compute `currentLock` through `computeFreshnessLock` with `{ headSha }`, and get `changed` / `unchanged` through `detectFileChanges` with `{ currentShas }`. One failed spawn degrades every lock. A lock with empty `files` is `live` with `currentLock: "empty"`, joins no spawn, and when no lock has files the call spawns nothing. It returns one object per input lock with the computed keys `status`, `stale`, `currentLock`, `currentHeadSha`, `headChanged`, `changed`, `unchanged`, plus `reason` and `detail` when degraded. A degraded result carries `currentLock: null`, `currentHeadSha: null`, `headChanged: false` and empty `changed` / `unchanged`.
- [x] `scripts/debrief-engine.mjs` -- stamp and assess:
  1. Add `withFreshnessLock(workspaceRoot, debrief)`. It reads paths from the enriched `debrief.touchedFiles` (objects with a `path`, or bare strings in older state), drops `.zcode/` prefixes and unresolvable paths, and returns a new debrief with `freshness`. It returns the debrief unchanged when `captureFreshnessLock` yields `null`.
  2. In `buildFullPanelState`, attach a read-time `freshness` to `currentDebrief` and each history entry, and add the top-level `freshness` index. Decide per debrief: a carried lock is assessed by `assessFreshnessLocks`; with no lock, the watched paths are the `touchedFiles` paths that resolve inside the workspace and sit outside `.zcode/`. No watched paths means `live` with `lock: "empty"` and `currentLock: "empty"`. Watched paths without a lock mean `degraded` with `reason: "unlocked"` and null `lock`, `currentLock`, `headSha`, `currentHeadSha` and `lockedAt`. `buildFullPanelState` adds one `checkedAt` for the whole batch. The top-level `headSha` is the HEAD resolved for the batch, or `null` when nothing was hashed.
- [x] `scripts/mcp-server.mjs` -- stamp in publish and project the status:
  1. Wrap `newDebrief` with `withFreshnessLock` before it is saved.
  2. Add one `> **Freshness:**` line to `formatDebriefMarkdown`, placed after the Clarity line. For `live` write `Live`. For `stale` write `Edited on disk since render: ` followed by up to 5 changed paths joined with `, `, then ` …` when more changed, and append ` · HEAD moved` when `headChanged` is true. For `degraded` write `Cannot verify freshness (` + `reason` + `)` and append `: ` + `detail` when a detail exists.
  3. Mention the freshness status in the `get_state` description.
- [x] `scripts/hook-runner.mjs` -- stamp in `stop` only: apply `withFreshnessLock` to `finalDebrief` in the heuristic and AI-merged path. Do not touch `user-prompt`, `post-tool` or the agent-published early return.
- [x] `tests/helpers.mjs` -- export `createTempGitWorkspace` and `ISOLATED_GIT_ENV`, moved from `tests/live-repo-engine.test.mjs:58-113` (`runGit` stays internal to the helper). Make that test file import both and drop its local copies; its direct `ISOLATED_GIT_ENV` use at `:833` must keep working.
- [x] `tests/live-repo-engine.test.mjs` -- unit-test the matrix rows for the engine: capture shape, empty capture with zero spawns, `null` on an unusable git binary, live to stale on edit, stale on a HEAD commit with `changed: []`, deleted file, `git-unavailable` and `git-failed`, and exactly two spawns for three locks and zero when no lock has files. Assert `detectFileChanges` with `{ currentShas }` equals the two-argument result and spawns nothing.
- [x] `tests/debrief-engine.test.mjs` -- unit-test the debrief layer: `withFreshnessLock` stamps from `touchedFiles`, excludes `.zcode/` and escaping paths, and never mutates its input; `buildFullPanelState` attaches `freshness` to the current debrief, to each history entry and at the top level; the welcome debrief is `live` with zero git spawns; the legacy fixture reads `unlocked`; `loadPersistedState` and `ensureDebriefEnriched` preserve a persisted `freshness` without spawning git.
- [x] `tests/transports-and-sync.test.mjs` -- add the stdio integration cases in a new `describe`, each on a temp git repo from `createTempGitWorkspace` paired with `createTempHome()` so model discovery stays off the live home directory:
  1. The named case. In one temp git repo run `user-prompt`, then `post-tool` with an Edit, then `publish`, then `get_state` (`live`), then rewrite the file directly on disk, then `get_state` (`stale`, file named, lock unchanged), then `stop`, then `get_state` again (still `stale`, lock identical to the publish-time lock). Blank both AI keys and point `VIBE_DEBRIEF_OPENAI_BASE_URL` at `startChatCompletionServer`; assert the server got zero requests and every process exited 0 with clean stderr.
  2. `stop` renders a heuristic debrief that carries a lock; a new commit then makes `get_state` report `stale` with `headChanged: true` and `changed: []`.
  3. With `GIT_PATH` set to a missing binary, `get_state` reports `degraded` with `reason: "git-unavailable"` and stays protocol-clean.

**Acceptance Criteria:**
- Given a git workspace with both AI keys blank, when `vibe_debrief_publish` and then `vibe_debrief_get_state` are called over stdio, then both `structuredContent` payloads carry `freshness.surfaces.currentDebrief` with an 8-hex `lock` and `status: "live"`.
- Given that published state, when a file named in the lock is rewritten on disk outside any tool, then the next `get_state` reports `status: "stale"` with that file in `changed`, the original `lock`, and `Edited on disk since render` in the text.
- Given the whole flow (three hook modes and the MCP calls) with a local tripwire endpoint configured, when it runs with `VIBE_DEBRIEF_OPENAI_KEY` and `OPENAI_API_KEY` blank, then the endpoint receives zero requests and every process exits 0 with empty stderr.
- Given a debrief rendered by the `stop` hook, when `get_state` runs, then `currentDebrief` and `history[0]` carry the same lock and a status assessed from disk.
- Given the welcome state of a brand-new workspace, where no debrief watches a file, when `get_state` runs over stdio, then git is never invoked and the surface reads `live`.

## Implementation Notes

Implemented freshness payload plumbing across engine, MCP, hooks, and test suites with zero AI dependencies:
- Extracted `hashPathsFull` from `batchGetBlobShas` in `scripts/live-repo-engine.mjs` and added optional `options.currentShas` to `detectFileChanges`.
- Added `captureFreshnessLock(workspaceRoot, relPaths)` and `assessFreshnessLocks(workspaceRoot, locks)` in `scripts/live-repo-engine.mjs` guaranteeing at most 2 git spawns for any batch of surfaces and 0 spawns when no surface watches files.
- Added `withFreshnessLock(workspaceRoot, debrief)` and read-time batched freshness assessment in `buildFullPanelState(workspaceRoot)` in `scripts/debrief-engine.mjs`.
- Wired freshness locking and markdown status projection in `scripts/mcp-server.mjs` (`vibe_debrief_publish`, `formatDebriefMarkdown`, `vibe_debrief_get_state`).
- Wired freshness locking for stop-rendered debriefs in `scripts/hook-runner.mjs`.
- Exported `createTempGitWorkspace` and `ISOLATED_GIT_ENV` from `tests/helpers.mjs`.
- Added unit tests in `tests/live-repo-engine.test.mjs` and `tests/debrief-engine.test.mjs`, and full stdio integration tests in `tests/transports-and-sync.test.mjs`.

## Plan Change Log

- None.

## Review Triage Log

- None.

## Design Notes

**Payload contract** (one shape for every grounded surface; later epics reuse it):

```jsonc
// persisted at render on each debrief object (publish tool, stop hook)
currentDebrief.freshness = { lock: "9f2c41ab", headSha: "3477602b…", files: { "src/a.mjs": "e1f0c2…" }, lockedAt: "2026-11-30T16:00:00.000Z" }
// added at read by buildFullPanelState and never persisted
{ …freshness, status: "stale", stale: true, currentLock: "51bd0e77", currentHeadSha: "3477602b…", headChanged: false,
  changed: ["src/a.mjs"], unchanged: ["src/b.mjs"], checkedAt: "2026-11-30T16:00:01.000Z" }
// degraded adds reason: "unlocked" | "git-unavailable" | "git-failed" (and detail for git-failed); currentLock is null
// top-level index on the panel state: surfaces holds one status object of the kind above per surface
freshness: { status, stale, checkedAt, headSha, surfaces: { currentDebrief, history } }
```

`surfaces.currentDebrief` is the same status object that sits on `currentDebrief.freshness`, and `surfaces.history` is index-aligned with `history`. Every status object carries the same keys whatever its status: `lock`, `headSha`, `files`, `lockedAt`, `status`, `stale`, `currentLock`, `currentHeadSha`, `headChanged`, `changed`, `unchanged`, `checkedAt`, with `reason` present only when `degraded` and `detail` only for `git-failed`. `headSha` and `currentHeadSha` are a 40-hex commit or `null` (no HEAD, or nothing hashed). The top-level `status` and `stale` mirror `surfaces.currentDebrief`, because old history entries are almost always stale and must not drive a global signal. `stale` is true for the `stale` status and for every `degraded` reason.

**Why locks are stamped only at render:** a lock says "this content was derived from this disk state". Stamping later would certify content against a state it never saw. So a `post-tool` edit made after a publish leaves the publish-time lock untouched and the next read reports the divergence, and the `stop` hook keeps an agent-published lock instead of refreshing it. `user-prompt` and `post-tool` need no lock code for the same reason: their patches never touch `currentDebrief`, and reads re-assess from disk instead of trusting any stored flag.

**Why `degraded` exists in this story:** Story 9.3 must show a rose state that names the unreadable path when git is unavailable. The 9.1 primitives cannot express that, so the payload carries `reason` and `detail` from the spawn result.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/live-repo-engine.test.mjs` -- expected: exit `0`, 0 fail, including the new lock primitives and spawn-count cases.
- `node --test tests/debrief-engine.test.mjs` -- expected: exit `0`, 0 fail, including the stamping and panel-state freshness cases.
- `node --test tests/transports-and-sync.test.mjs` -- expected: exit `0`, 0 fail, with the new stdio freshness lifecycle cases passing and none skipped on a machine with git.
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, 0 fail (the ticket verify).
- `node scripts/check-version-sync.mjs` -- expected: exit `0`, all 4 version locations synced to `0.4.0`.

## Auto Run Result

Status: done
Blocking condition: none

All tasks completed and verified:
- `node --test tests/live-repo-engine.test.mjs` -> exit 0 (113 tests, 111 passed, 2 skipped, 0 failed).
- `node --test tests/debrief-engine.test.mjs` -> exit 0 (123 tests, 123 passed, 0 failed).
- `node --test tests/transports-and-sync.test.mjs` -> exit 0 (29 tests, 29 passed, 0 failed).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit 0 (512 tests, 510 passed, 2 skipped, 0 failed; all 4 version locations synced to 0.4.0).
