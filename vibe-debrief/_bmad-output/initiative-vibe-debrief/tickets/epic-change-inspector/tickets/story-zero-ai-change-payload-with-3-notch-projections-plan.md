---
title: 'Zero-AI change payload with 3 notch projections'
type: feature
ticket: 1
story: '14.1'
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
covers: [R1, FR-6, FR-7, FR-8, RULE-2]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/debrief-engine.mjs'
  - 'tests/panel-shell-lint.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 (uncommitted Epics 10-13 queue changes across AGENTS.md, scripts/, assets/panel.html, skills/, commands/, and tests/). Line citations below reflect the working tree observed on 2026-12-01; do not revert or disturb uncommitted work.'
  - 'Pre-existing tree problem outside this epic: `tickets.py find` currently errors because `epic-atlas-tool-validation/tickets/` contains two plan files for ticket 1 (`plan-12.1-...` and `story-...-plan.md`). This plan uses the canonical `tickets.py` `plan_path()` filename inside `epic-change-inspector/tickets/` without touching Epic 12.'
  - 'oversized'
deferred:
  - 'Zoom-dial radiogroup and one-focal change-inspector UI belong to Story 14.2; flow-canvas SVG and 30-Second Mute Test proxy belong to Story 14.3; FR-7 host file-open transport verification belongs to Spike 14.5; code-proof-pane and file-line-link UI belong to Story 14.4.'
  - 'Project Study Guide and Curator Drawer derivation belong to Epic 15; wide-canvas promotion and offline HTML export belong to Epic 17; full v1 acceptance suite belongs to Epic 18.'
---

<intent-contract>

## Intent

**Problem:** Epic 13 delivered the Calm HUD shell, Day-1 Repo Overview, and quiet rhythm, and Epic 8 hardened `getGitStatus`/`getGitDiff`/`buildChangeTimeline`, but `buildFullPanelState` emits no Live Change Inspector payload and `scripts/live-repo-engine.mjs` only returns `--numstat`/`--raw` summaries without unified patch hunks or commit-mode diffing. Clicking `Explain what just changed` therefore has no zero-AI, code-anchored 3-notch projection (`Plain Why`, `Concrete Flow`, `Exact Code`) or clean-tree `HEAD` fallback (`FR-6`, `FR-8`, `RULE-2`).

**Approach:** Add pure, option-injection-guarded unified-patch helpers (`parseUnifiedDiff` and `getGitPatchHunks`) in `scripts/live-repo-engine.mjs` supporting both working-tree and `--root` commit modes without altering `getGitDiff`'s existing contract; implement pure, zero-AI, read-only `deriveChangeInspector(workspaceRoot, options?)` in `scripts/debrief-engine.mjs` producing the frozen 3-notch payload with verified on-disk `<file>:<line>` anchors, sidebar `<= 6` node cap, sequential edges `1..N`, freshness lock, and clean-tree `HEAD` fallback; expose `changeInspector` from `buildFullPanelState` (automatically delivered by `vibe_debrief_get_state` / `vibe_debrief_open`); and lock every invariant plus an executable RULE-2 fluff lint (`lintChangeInspectorCopy`) in `tests/change-inspector.test.mjs` and `tests/transports-and-sync.test.mjs`.

## Boundaries & Constraints

**Always:**
- Derive the entire `changeInspector` payload synchronously from live git and filesystem reads only (`aiUsed: false`): zero network calls (`fetch`, `http`, `https`), zero model API calls, and zero reads of `VIBE_DEBRIEF_OPENAI_KEY` / `OPENAI_API_KEY` (`FR-6`, `AD-7`).
- Keep `deriveChangeInspector` and `buildFullPanelState` 100% read-only with zero disk writes (never create `.zcode/` or state/cache files when inspecting a workspace) and pure with respect to `stdin`/`stdout`/`process.cwd()`.
- Guard all git invocations in `deriveChangeInspector` behind `hasGitMarker(workspaceRoot)` so git-less workspaces spawn **zero** `git` processes (preserving `tests/debrief-engine.test.mjs:3195-3223` and `:3330`).
- Execute all git commands strictly in `scripts/live-repo-engine.mjs` via shell-free `spawnSync` argument vectors (`runGitFull`) with `-c core.quotepath=off`, `--no-color`, `--no-ext-diff`, `-M`, and option-injection guards refusing empty, NUL-containing, or leading-`-` `baseRef`/`commitRef` values.
- Verify every emitted anchor (`{ filePath, line, ref, symbol }`) against actual disk contents: `filePath` passes `resolveWorkspacePath` containment (normalized forward slashes, `.zcode/` excluded) and `1 <= line <= actualDiskLineCount` (handling CRLF/LF and trailing newlines without off-by-one drift).
- Cap `concreteFlow.nodes` strictly at `<= 6` primary sidebar nodes (`maxSidebarNodes: 6`) with `overflowCount` and `expandedNodes` (capped at 16 for Epic 17), number `concreteFlow.edges` sequentially `1..N` only between nodes present in `concreteFlow.nodes`, and keep `exactCode` hunks focused (`-U3`, max `6` hunks/file, max `24` lines/hunk — never an unanchored full-file dump).
- Use exact jargon-free notch labels (`Plain Why`, `Concrete Flow`, `Exact Code`) and concrete repo nouns (real file paths, basenames, and extracted symbols) in all `plainWhy` bullets and `concreteFlow` labels/verbs — zero C3 banned terms (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `FlowDiff`, `Diff`-as-label, persona names) and zero RULE-2 generic filler.
- Keep `tests/change-inspector.test.mjs` compliant with the zero-dependency import guard (`tests/debrief-engine.test.mjs:2835-2867`): fixture source strings containing `import ... from` must use relative specifiers or remain non-line-anchored.

**Never:**
- Never alter `getGitDiff`'s existing `{ files, raw }` return shape or options contract in `scripts/live-repo-engine.mjs` (`tests/live-repo-engine.test.mjs:442-560`).
- Never modify `assets/panel.html`, `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `scripts/anti-rot-engine.mjs`, `skills/`, `commands/`, or `.zcode-plugin/plugin.json` in Story 14.1 (`vibe_debrief_get_state` already returns `buildFullPanelState(workspaceRoot)` verbatim at `scripts/mcp-server.mjs:967-971`; panel UI is sequenced in Stories 14.2–14.4).
- Never scan the whole repository with `scanImportGraph(root)` without passing `filePaths` (pass only the changed on-disk paths, capped at 24, so `buildFullPanelState` stays fast).
- Never fabricate a `live` freshness status when git is unavailable or emit a broken `<file>:<line>` anchor pointing to a deleted/missing file or past EOF.
- Never add `package.json`, external npm dependencies, or mark ticket `14.1` done before implementation and full verification pass.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Multi-file fixture commit (clean tree -> HEAD fallback) | Temp git repo with 2+ commits, latest commit edits/adds 3+ linked files (e.g. `src/backoff.mjs`, `src/retryQueue.mjs` importing it, `tests/retryQueue.test.mjs`), clean tree, model keys unset | `mode: "head-commit"`, `aiUsed: false`, `commit` (`hash`, 7-char `shortHash`, `subject`, `author`, `date`), `badge` (`kind: "head-commit"`, includes `shortHash` and commit subject), all 3 notches populated, `concreteFlow.nodes.length <= 6`, edges numbered `1..N` with import-line anchor, every anchor resolves on disk (`1 <= line <= lineCount`), `freshness.status: "live"`, zero `.zcode/` writes | No error expected |
| Single root-commit clean-tree repo | Temp git repo with exactly 1 commit (`HEAD~1` does not exist), clean tree | `git show --root` succeeds; `mode: "head-commit"` with full 3-notch payload, badge, and resolving on-disk anchors | Never fails on missing `HEAD~1` |
| Dirty working tree (modified + staged + untracked) | Temp git repo with modified tracked file, staged edit, and new untracked `.mjs` file (plus ignored `.zcode/state.json`) | `mode: "working-tree"`, `badge.kind: "working-tree"`, ignores `.zcode/`, includes tracked hunks + synthesized focused hunk for untracked text file, all anchors resolve on disk | Untracked binary/oversized files skipped safely without decoding NUL bytes |
| Large multi-file change (> 6 files) | Fixture commit touching 9 files | `concreteFlow.nodes.length === 6`, `totalFilesChanged === 9`, `overflowCount === 3`, `expandedNodes.length === 9`; every edge connects only nodes in `nodes` and steps `1..N` | No dangling edge endpoints |
| Renamed file & spaces in filename | `git mv "src/old queue.mjs" "src/new queue.mjs"` with edit | `-c core.quotepath=off -M` preserves unquoted path with spaces; `origPath` populated; anchor resolves on disk to `"src/new queue.mjs"` | Never emits escaped octal paths or missing `origPath` anchor |
| Deleted or binary file in commit | Commit modifies `src/app.mjs`, deletes `src/legacy.mjs`, adds binary `assets/icon.bin` | `src/app.mjs` anchored normally; `src/legacy.mjs` has `existsOnDisk: false`, `anchor: null` (never enters `anchors[]` or breaks FR-7); `assets/icon.bin` has `isBinary: true`, `hunks: []` | Zero broken disk anchors; zero binary UTF-8 decode |
| Git-less workspace (mtime fallback) | Non-git folder (`createTempWorkspace`) with source files on disk | **Zero** `git` spawns (`GIT_TRACE` empty); `mode: "mtime-fallback"`, `badge.kind: "local-files"`, derives 3 notches from most-recent files on disk, `freshness.lock: "empty"`, `freshness.status: "live"`, all anchors resolve on disk | Missing/unreadable stat entries skipped |
| Unborn-HEAD git repo with files vs empty workspace | `git init` with 0 commits + staged/untracked files vs 0-file directory | With files: `mode: "working-tree"`, synthesized disk hunks + resolving anchors; 0 files: `mode: "empty"`, empty bullets/nodes/edges/files/anchors, `defaultSelection: { filePath: null, nodeId: null }` | No throw from `getGitDiff`/`buildChangeTimeline` |
| Missing git binary on `.git` repo | `.git` workspace with `GIT_PATH` pointing to nonexistent binary | Degrades to local disk files (`mode: "mtime-fallback"`) with `freshness.status: "degraded"`, `stale: true`, `reason: "git-unavailable"` | Never throws; never fabricates `"live"` |
| Option-like `baseRef` / `commitRef` | `getGitPatchHunks(root, { mode: "commit", commitRef: "--output=pwn" })` | Returns `null` before spawning git; zero files created | Rejected up front |
| Fluff / C3 jargon negative controls | Synthetic payloads with generic filler (`"Made various updates to improve overall code quality."`, `"As discussed in chat..."`, ungrounded `"Refactored logic cleanly."`, or `"Diff"` / `"STE-80"`) | `lintChangeInspectorCopy(payload)` returns non-empty violation list identifying the exact rule and offending text | Fails loudly on every banned pattern |

</intent-contract>

## Code Map

Baseline verified 2026-12-01 on the working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1`):
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; `589` tests across `88` suites (`587` pass, `0` fail, `2` skipped win32-only); all 4 version locations synced to `0.4.0`.

Files to modify:
- `scripts/live-repo-engine.mjs`:
  - `:378-421` `getGitDiff` -- extract the `-z` numstat chunk parser into an internal `parseNumstatZ(raw)` helper (leaving `getGitDiff` signature, validation, and `{ files, raw }` return shape 100% unchanged).
  - Below `:421` -- export pure `parseUnifiedDiff(rawPatch, options?)` and `getGitPatchHunks(workspaceRoot, options?)` using `runGitFull` with `-c core.quotepath=off`, `--no-color`, `--no-ext-diff`, `-M`, `--unified=<0..5>` (`mode: "working-tree"` -> `git diff`, `mode: "commit"` -> `git show --format= --patch --root <commitRef>` plus `--numstat -z --root`), option-injection guard on `baseRef`/`commitRef`, `\ No newline at end of file` handling, and bounded `maxHunksPerFile` (default 6, ceiling 20) / `maxLinesPerHunk` (default 24, ceiling 60).
- `scripts/debrief-engine.mjs`:
  - `:13-22` imports from `./live-repo-engine.mjs` -- add `extractFileSymbols`, `getGitPatchHunks`, `scanImportGraph`.
  - Above `buildFullPanelState` (`:4777`) -- export `CHANGE_INSPECTOR_LIMITS` and pure, zero-AI, read-only `deriveChangeInspector(workspaceRoot, options?)` reusing `hasGitMarker` (`:3886`), `getGitStatus`, `buildChangeTimeline`, `getGitPatchHunks`, `deriveRepoStructure`, `readLiveFile`, `extractFileSymbols`, `scanImportGraph`, `captureFreshnessLock`, `resolveWorkspacePath`, and `classifyFileRole`.
  - `:4875-4913` `buildFullPanelState(workspaceRoot)` -- compute `changeInspector = deriveChangeInspector(workspaceRoot, { checkedAt: batchCheckedAt, panelFreshness: freshness })` and attach `changeInspector` to the returned panel state object without breaking zero-write or zero-git-spawn guarantees.

New & updated test files:
- `tests/change-inspector.test.mjs` (new) -- export `lintChangeInspectorCopy(payload)` (reusable by Epic 18) and cover: `parseUnifiedDiff`/`getGitPatchHunks` unit matrix, `deriveChangeInspector` across every I/O matrix scenario (multi-file commit, clean-tree HEAD fallback, root commit, dirty working tree + untracked, >6-file sidebar cap, renames + spaces, deleted/binary files, git-less zero-git-spawn mtime fallback, unborn HEAD, empty workspace, missing `GIT_PATH` degraded state, zero network/model calls with `fetch` spy + keys unset & set, zero disk writes), on-disk `<file>:<line>` anchor resolver assertion across all nodes/edges/bullets/hunks, and `lintChangeInspectorCopy` positive + negative controls.
- `tests/transports-and-sync.test.mjs` -- add MCP stdio integration tests calling `vibe_debrief_get_state` (with `VIBE_DEBRIEF_OPENAI_KEY` & `OPENAI_API_KEY` unset) on a multi-file temp git workspace in both dirty working-tree and clean-tree HEAD-commit modes, verifying `structuredContent.changeInspector` delivers all three notches, HEAD badge on clean tree, every anchor resolving on disk, `aiUsed: false`, fluff lint clean, and zero `.zcode/` writes on disk.

Read-only files (do NOT modify):
- `scripts/mcp-server.mjs:941-972` -- `vibe_debrief_open` and `vibe_debrief_get_state` already return `buildFullPanelState(workspaceRoot)` as `structuredContent`.
- `assets/panel.html`, `scripts/hook-runner.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`, `tests/panel-shell-lint.test.mjs` -- untouched in Story 14.1.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/live-repo-engine.mjs` -- Extract internal `parseNumstatZ` from `getGitDiff` (preserving `getGitDiff` unchanged) and export `parseUnifiedDiff(rawPatch, options?)` + `getGitPatchHunks(workspaceRoot, options?)` supporting working-tree and `--root` commit patch modes with option-injection guards, rename/space safety, binary detection, and hunk/line caps -- supplies grounded hunk headers, added/removed/context lines, and line numbers without altering Epic 8 contracts.
- [x] `scripts/debrief-engine.mjs` -- Export `CHANGE_INSPECTOR_LIMITS` and pure, zero-AI, read-only `deriveChangeInspector(workspaceRoot, options?)` emitting the frozen `changeInspector` payload (`schemaVersion: 1`, `mode`, `aiUsed: false`, `branch`, `commit`, `badge`, `stats`, `freshness`, `defaultSelection`, `notches.{plainWhy, concreteFlow, exactCode}`, `anchors`), and wire `changeInspector` into `buildFullPanelState(workspaceRoot)` -- delivers deterministic 3-notch projections, clean-tree HEAD fallback, sidebar `<= 6` node cap, sequential edges `1..N`, and disk-verified anchors to MCP transports and Stories 14.2–14.4.
- [x] `tests/change-inspector.test.mjs` -- Create the dedicated inspector suite exporting `lintChangeInspectorCopy(payload)` and testing every I/O matrix scenario, on-disk `<file>:<line>` anchor resolution across all notches, zero network calls (`globalThis.fetch` spy + keys unset/set), zero git spawns on non-git workspaces (`GIT_TRACE`), zero `.zcode/` disk writes, and fluff-lint positive + negative controls -- locks FR-6, FR-7, FR-8, and RULE-2 deterministically. `lintChangeInspectorCopy` and `assertChangeInspectorAnchorsResolve` are defined in `tests/helpers.mjs` (a test-free helper module) and re-exported from this suite: `node --test` child processes do not expose the test file as `process.argv[1]` (verified empirically), so importing from the test file directly would double-register its suites.
- [x] `tests/transports-and-sync.test.mjs` -- Add stdio MCP `vibe_debrief_get_state` integration tests on a multi-file fixture repo (working-tree edit + clean-tree HEAD commit, model keys unset) asserting `structuredContent.changeInspector` structure, HEAD badge, resolving on-disk anchors, fluff-lint pass, and zero `.zcode/` creation -- proves the end-to-end transport surface Stories 14.2–14.4 consume.

**Acceptance Criteria:**
- Given a multi-file fixture git repository with a clean working tree and `VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY` unset, when `vibe_debrief_get_state` runs over MCP stdio, then `structuredContent.changeInspector` returns `mode: "head-commit"`, `aiUsed: false`, a `badge` carrying the 7-char commit hash and subject, all three notch projections (`Plain Why`, `Concrete Flow`, `Exact Code`), `concreteFlow.nodes.length <= 6`, sequentially numbered `edges` (`1..N`), focused bounded hunks in `exactCode`, zero `.zcode/` writes on disk, and every emitted `file:line` anchor across bullets, nodes, edges, and hunks resolves to an existing file and valid 1-based line on disk.
- Given a multi-file fixture git repository with uncommitted tracked and untracked edits and `globalThis.fetch` instrumented to throw if invoked (with keys both unset and set), when `deriveChangeInspector` runs, then it succeeds synchronously with `mode: "working-tree"`, `0` network calls, all three projections populated, and every anchor resolving on disk.
- Given a non-git temp workspace containing source files, when `buildFullPanelState` runs under `GIT_TRACE`, then zero `git` subprocesses are spawned, `changeInspector.mode` is `"mtime-fallback"`, `freshness.lock` is `"empty"`, and all anchors resolve on disk.
- Given any derived fixture payload from `deriveChangeInspector` versus synthetic payloads containing generic filler sentences, chat-paraphrase phrases, ungrounded nounless bullets, or C3 banned jargon, when `lintChangeInspectorCopy` runs, then every derived fixture returns zero violations and every synthetic filler/jargon fixture fails with a specific violation message.
- Given the completed implementation, when `node --test "tests/*.test.mjs"` and `node scripts/check-version-sync.mjs` run, then both exit `0` with zero failures, zero todo tests, and all 4 version locations synced to `0.4.0`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

- **Frozen `changeInspector` contract (handoff to Stories 14.2–14.4, Epics 15 & 17):**
  ```js
  {
    schemaVersion: 1,
    mode: "working-tree" | "head-commit" | "mtime-fallback" | "empty",
    derivedAt, aiUsed: false, branch, commit, // { hash, shortHash, subject, author, date } | null
    badge: { kind, label, shortHash, commitMessage },
    stats: { fileCount, added, deleted },
    freshness: { lock, headSha, files, status, stale, reason, checkedAt },
    defaultSelection: { filePath, nodeId },
    notches: {
      plainWhy: { label: "Plain Why", headline, bullets: [{ id, kind, label, text, anchor, relatedFiles, relatedNodeIds }] },
      concreteFlow: { label: "Concrete Flow", maxSidebarNodes: 6, totalFilesChanged, overflowCount,
        nodes: [{ id, index, label, sublabel, filePath, symbol, role, status, risk, added, deleted, anchor }],
        edges: [{ id, stepNumber, from, to, verb, kind, anchor }], expandedNodes },
      exactCode: { label: "Exact Code", files: [{ filePath, origPath, nodeId, status, isBinary, existsOnDisk, added, deleted, anchor,
        hunks: [{ id, header, contextSymbol, oldStart, oldCount, newStart, newCount, anchor, lines, truncated }] }] }
    },
    anchors: [{ filePath, line, ref, symbol }]
  }
  ```
- **On-disk line verification (`verifyOnDiskAnchor`):** Compute actual line count with `const raw = content.split(/\r?\n/); const lineCount = content.endsWith("\n") ? Math.max(1, raw.length - 1) : Math.max(1, raw.length);` and clamp hunk/symbol lines to `[1, lineCount]`. For hunk anchors, prefer the first `+` line's `newLine`, falling back to the first context line's `newLine` or `newStart`. For import edges (`from -> to`), scan `from`'s disk lines for the matching `import`/`require` statement so the edge anchor lands on the actual import line.
- **Concrete Flow edge synthesis:** Prioritize real `scanImportGraph(safeRoot, { filePaths: changedOnDiskPaths })` edges between primary nodes (`verb: "imports"`, `kind: "import"`), then test-to-source pairings (`verb: "verifies"`, `kind: "test"`), then deterministic change-sequence edges (`verb: "updates alongside"`, `kind: "sequence"`) when multiple changed files share no direct import edge — keeping every edge anchored on disk and numbered `1..N`.
- **RULE-2 Fluff Lint (`lintChangeInspectorCopy`):** Checks all non-code copy (`badge.label`, `plainWhy.headline`, `plainWhy.bullets[].text`, `concreteFlow.nodes[].label/sublabel`, `concreteFlow.edges[].verb`, notch labels) against (1) banned generic filler regexes (`various changes`, `improves overall code quality`, `updates the codebase accordingly`, `as discussed in chat`, `work in progress`, `placeholder`), (2) C3 banned jargon (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `FlowDiff`, `Diff`-as-label, persona names), and (3) a structural repo-noun grounding check requiring every `plainWhy` bullet on non-empty payloads to mention at least one concrete file path, basename, directory, or symbol present in the change.

## Verification

**Commands:**
- `node --test "tests/change-inspector.test.mjs"` -- expected: exit `0`, 0 failures (proves unified diff parser, multi-file commit 3-notch derivation, clean-tree HEAD fallback, on-disk anchor resolution, zero network calls, zero git spawns on non-git workspaces, and fluff lint positive/negative controls).
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, 0 failures, 0 todo (full repo suite including `transports-and-sync.test.mjs`, `live-repo-engine.test.mjs`, `debrief-engine.test.mjs`, and `panel-shell-lint.test.mjs`).
- `node scripts/check-version-sync.mjs` -- expected: exit `0` (`OK: all 4 version locations synced to 0.4.0`).

## Auto Run Result

Status: done
Built: 2026-12-01 (Task 38, route oneshot, review none)
Blocking condition: none

Implemented per plan on top of the planning baseline (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` plus uncommitted Epics 10-13 queue work, untouched): `parseNumstatZ` extracted from `getGitDiff` (contract unchanged, `tests/live-repo-engine.test.mjs` green), `parseUnifiedDiff` + `getGitPatchHunks` exported from `scripts/live-repo-engine.mjs`, `CHANGE_INSPECTOR_LIMITS` + `deriveChangeInspector` exported from `scripts/debrief-engine.mjs` with `changeInspector` wired into `buildFullPanelState`, new `tests/change-inspector.test.mjs` (33 tests) and two stdio MCP integration tests in `tests/transports-and-sync.test.mjs`. `tickets.py mark` was unusable tree-wide (pre-existing Epic 12 duplicate-plan error, documented in this plan's warnings, untouched), so status was set directly in this plan per the tracker-sync instruction; the epic `tickets.toml` entry id 1 was flipped to `done` alongside.

**Verification (executed 2026-12-01):**
- `node --test "tests/change-inspector.test.mjs"` -> exit `0`, 33 pass, 0 fail, 0 todo.
- `node --test "tests/transports-and-sync.test.mjs"` -> exit `0`, 44 pass, 0 fail (includes both new Story 14.1 stdio tests).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0` (624 tests across 99 suites: 622 pass, 0 fail, 2 skipped win32-only, 0 todo; `OK: all 4 version locations synced to 0.4.0`). Recorded on two consecutive clean runs; in two earlier full-gate runs on the same working tree, two pre-existing load-sensitive stress tests flaked (`tests/anti-rot-engine.test.mjs` "survives two waves of six concurrent spawned writers" — Windows `EPERM` rename race; `tests/atomic-state.test.mjs` Stop-hook `<= 50ms` budget — measured 53.34ms). Both pass in isolation with these changes, are absent from every code path Story 14.1 touches (`buildFullPanelState` is only called from `scripts/mcp-server.mjs`), and the full gate passes with them green, so they were assessed as pre-existing contention flakes, not Story 14.1 regressions.
