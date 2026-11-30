---
title: 'Porcelain status parsing: renames, copies, unborn HEAD, buffer limits'
type: bugfix
ticket: 2
created: '2026-11-30'
status: done
baseline_revision: ''
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** `getGitStatus` misreports two repository states and cannot explain a failed read. An unborn repository is labelled `"HEAD"` instead of its real branch name, a status read that overflows `maxBuffer` returns `null` (indistinguishable from "not a git repository"), and the branch name is pasted into the `rev-list` argument. The rename/copy parser is already correct, but its only test is still named `TODO:` and nothing covers copies, spaces, non-ASCII names, or overflow (epic R2).

**Approach:** Keep the corrected parser and harden it. Make `getGitStatus` resolve the real branch name, track upstream through the literal `HEAD...@{upstream}`, and answer an overflow with a tagged `errorCode` result instead of `null`. Prove every behavior with real-git fixtures.

## Boundaries & Constraints

**Always:**
- Zero dependencies (`node:*` only); git runs only through `runGitFull` argument vectors; the engine never throws and never touches stdin/stdout.
- `null` keeps its meaning: no status available.
- Success keeps `{ porcelain, files, branch, ahead, behind }` and adds `errorCode: null`.
- Keep the existing suppression of an untracked entry sitting at a rename/copy origin (fix-plan triage row 13); the `rm --cached` fixture depends on it.

**Never:**
- No shell strings, no branch name inside any git argument, and never parse truncated output.
- No change to `getGitDiff`, `batchGetBlobShas`, or the `TODO:`-named tests owned by Stories 8.3-8.6.
- No new MCP tool, UI change, tracker edit, or planning-document edit. A caller may lower the 64 MiB default cap, never raise it.
- Timeouts, other git failures, a missing git binary, and non-repositories keep returning `null`; classifying them further is out of scope.
- Never weaken or delete a passing test. Exactly one pre-existing assertion may change, required by R2: the unborn label (`"HEAD"` becomes the real branch name). Assertions may be added elsewhere, never removed or altered.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Staged rename | `old.txt` renamed to `new.txt`, staged by `git mv` or by `rm --cached` plus `add` | `files` is exactly `[{ xy: "R ", relPath: "new.txt", origPath: "old.txt" }]` | none |
| Awkward names | Staged renames of `my old name.txt`, ` lead.txt`, `héllo-日本語.txt`; untracked `sp ace & x.txt` and `ünïcödé untracked.txt` | One entry per path; names verbatim, never split or quoted | none |
| Origin that looks like a record | Staged renames whose origins are `M  x` and `UU y` | Exactly two `R ` entries; no `M ` or `UU` entry is manufactured from an origin | none |
| Copies and worktree-side records | Staged copy, worktree move, worktree copy (recipes in Design Notes) | `C `, ` R`, and ` C` each yield one `{ relPath: new, origPath: origin }` entry | none |
| Unborn HEAD | Repository initialised on `feature/unborn`, no commit | `branch === "feature/unborn"`; untracked files listed; `ahead === behind === 0` | none |
| Detached HEAD | Committed repository, detached | `branch === "HEAD"` | none |
| Upstream tracking | Branch 1 ahead of its upstream, then reset 1 behind | `ahead`/`behind` is `1`/`0`, then `0`/`1` | no upstream configured gives `0`/`0` |
| Output-buffer overflow | Real repository whose status exceeds `options.maxBuffer` | Non-null `{ porcelain: null, files: null, branch, ahead, behind, errorCode: "ENOBUFS" }` | no partial status, no throw |
| Not a git repository | Plain temp directory, with the default cap and with the same small cap | `null` | no throw |
| Git not executable | `GIT_PATH` points at a missing file | `null` | no throw |
| Malformed porcelain stream | `parsePorcelain` given `""`, a misaligned chunk, a rename record with no origin chunk, or a stream without its trailing NUL | Empty, misaligned, and truncated input yields `[]`; a missing trailing NUL changes nothing | skipped, never emitted as an entry |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 (Node v26.12.1, git 2.56.0.windows.4, win32) on a working tree that still carries Story 8.1's uncommitted edits on top of HEAD `3477602bbc12855f3d9c18b2e9aa0294f43f438c`: `node --test tests/live-repo-engine.test.mjs` gave 61 tests, 61 pass, 0 fail, 0 todo; the full gate gave 453 pass. The rename test already passes. Twelve tests in this file are named `TODO:` although none is marked todo.

- `scripts/live-repo-engine.mjs`
  - `:41-70` `runGitFull` already returns `{ ok, stdout, stderr, status, errorCode, signal }` with a 64 MiB `maxBuffer`. Add an optional limits argument.
  - `:118-140` `parsePorcelain` already walks `XY <new>\0<origin>\0` records by index (corrected in commit `42dda185ec41eb816c48e813415601523bc19a82`). Do not rewrite the walk.
  - `:147-181` `getGitStatus` holds every remaining gap: `:155` collapses all failures to `null`, `:157-158` labels an unborn HEAD `"HEAD"`, `:166` interpolates `${branch}`.
- `tests/live-repo-engine.test.mjs`
  - `:66-100` `createTempGitWorkspace`: add an optional `branch` (default `"main"`).
  - `:152-165` unborn test asserts the old `"HEAD"` label: rewrite. `:188-210` rename test passes but keeps a `TODO:` name and a comment describing the old bug: convert.
  - `:107-114` and `:212-222` cover the non-repository and missing-git rows: keep them.
  - `tests/helpers.mjs:231` `withEnv`: reuse for `GIT_PATH` and `GIT_CEILING_DIRECTORIES`.
- No test pins the engine's export list, and `getGitStatus` has no caller outside this test file (`scripts/mcp-server.mjs:23` imports it unused), so only this plan constrains the return contract.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/live-repo-engine.mjs` -- Three edits. (1) `parsePorcelain`: add `export`; skip any record whose two-character code is not a real git code (`/^(?:[ MTADRCU][ MTADRCU]|\?\?)$/`); skip a rename/copy record whose origin chunk is missing or empty; describe the `XY <new>\0<origin>\0` layout in its JSDoc. (2) `runGitFull`: accept an optional `{ maxBuffer }`, honored only when it is a positive safe integer and clamped to the 64 MiB default. (3) `getGitStatus`: pass `options.maxBuffer` to the status call only, and run that call through `runGitFull`; return the tagged overflow result of the matrix when `errorCode === "ENOBUFS"` and `rev-parse --git-dir` succeeds, and `null` on any other failure; resolve the branch with `branch --show-current` (empty output gives `"HEAD"`; a failed call falls back to `rev-parse --abbrev-ref HEAD`); track with the literal `HEAD...@{upstream}`; add `errorCode: null` to success; update its JSDoc. -- closes the R2 gaps; the export enables direct parser tests.
- [x] `tests/live-repo-engine.test.mjs` -- Add `assertNoPhantomEntries(root, files)`: every `xy` matches the whitelist, every path is a non-empty NUL-free string, `origPath` is present exactly for `R`/`C` codes, and every non-deleted path exists on disk. Convert `:188-210` to "maps a staged rename to one entry with the new path first and no phantom entry", keeping its existing assertions and adding the helper. Rewrite `:152-165` as "reports the real branch name for an unborn repository". Add "parses renames and copies with spaces, leading spaces and non-ASCII names as single verbatim entries"; "never re-emits a rename or copy origin as an entry, even when it looks like a status record"; "consumes staged-copy, worktree-side rename and worktree-side copy records"; "reports HEAD for a detached HEAD and keeps ahead/behind against the upstream"; "distinguishes an output-buffer overflow from a non-repository" (three untracked files and `maxBuffer: 16`; the plain directory gets `GIT_CEILING_DIRECTORIES` set to `tmpdir()`); "parsePorcelain ignores empty, misaligned and truncated streams". -- every matrix row gets a running test.

**Acceptance Criteria:**
- Given a machine with git, when `node --test tests/live-repo-engine.test.mjs` runs, then it exits 0 with 0 fail, 0 skipped, and 0 todo, and no test in its `getGitStatus` suite is named `TODO:`.
- Given the ticket's `verify` sentence, when each clause is checked against that run, then every clause is demonstrated by one of the passing tests named above.
- Given the full gate, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then it exits 0 with 0 fail and 0 todo.
- Given the resulting diff, when pre-existing assertions are compared to their baseline, then none was removed and exactly one was altered (the unborn label), and the other 11 `TODO:`-named tests are untouched.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

- **Why `files: null` on overflow:** an empty array would claim a clean tree. Callers must check `errorCode` before reading `files`.
- **Why a positive probe:** under a small cap a non-repository also raises `ENOBUFS`, because its error text exceeds the cap, so the error code alone cannot classify. `rev-parse --git-dir` exits 0 inside a repository and 128 outside. At the default cap only a real repository can overflow.
- **Why `branch --show-current`:** one call covers unborn, attached, and detached HEADs. `rev-parse --abbrev-ref HEAD` fails on an unborn HEAD and prints `heads/v1.0` when a tag shadows the branch. The option exists since git 2.22 (git's bundled release notes). A git too old for it takes the fallback, where an unborn HEAD still reads `"HEAD"` as today.
- **Real-git recipes, verified on git 2.56:** staged copy: modify and stage the source, add an identical copy, set `status.renames` to `copies`; output `C  copy.txt\0orig.txt\0M  orig.txt\0`. Worktree-side rename: move the file, then `git add -N <new>`; output ` R new\0old\0`. Worktree-side copy: copy the file, `git add -N <copy>`, modify the source in the worktree, set `status.renames` to `copies`; output ` C copy\0orig\0 M orig\0`. Upstream: add a second temp repository as `origin`, then `checkout -b feature/x origin/main`.

## Verification

**Commands:**
- `node --test tests/live-repo-engine.test.mjs` -- expected: exit 0, 0 fail, 0 skipped, 0 todo; the eight tests named in Tasks pass.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -- expected: exit 0, all suites pass, all 4 version locations synced to 0.4.0.
- `node --check scripts/live-repo-engine.mjs && node --check tests/live-repo-engine.test.mjs` -- expected: exit 0.
- `grep -c 'TODO:' tests/live-repo-engine.test.mjs` -- expected: `11`.
- `grep -n 'execSync\|\${branch}' scripts/live-repo-engine.mjs` -- expected: no matches.
