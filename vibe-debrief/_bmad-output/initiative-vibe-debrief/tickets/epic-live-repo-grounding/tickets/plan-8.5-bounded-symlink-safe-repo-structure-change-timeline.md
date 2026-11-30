---
title: 'Bounded, symlink-safe repo structure & change timeline'
type: bugfix
ticket: 5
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
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-live-repo-grounding/epic-live-repo-grounding.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-live-repo-grounding/tickets/tickets.toml'
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Story 8.5 (`R5`) is only partly unimplemented at baseline, and the ticket describes repairs that already exist. Verified 2026-11-30 on HEAD `3477602` plus the uncommitted Story 8.1-8.4 edits: `buildChangeTimeline` already passes `--since=<n> days ago` as one argument-vector element (`scripts/live-repo-engine.mjs:508`, committed in `42dda18`), already caps commits (`:497-499`), and both of its `TODO:` tests already pass. What is actually wrong:

1. `deriveRepoStructure` classifies entries with `statSync` (`:591`), which follows links. A directory symlink or junction is listed and walked, its files are reported twice, and a link leaving the workspace reports outside names and sizes. Only the depth check (`:584`) stops a loop.
2. It has no entry caps (`:580-581`) and returns files in `readdir` order, which the filesystem chooses (alphabetical on the NTFS volume used here, not guaranteed elsewhere).
3. `/^\./` is applied to file names only (`:578`, `:598`), so `.github`, `.husky` and `.config` are listed and walked.
4. A `null`, `undefined` or non-string root throws at `:573`; an empty-string root silently scans `process.cwd()`.
5. `buildChangeTimeline`: `options: null` throws (`:497`); `maxCommits` has no ceiling (`1e9` builds `-1000000000`, and `Infinity` builds `-Infinity`, which git accepts while applying no limit at all: observed on git 2.56 as all 30 commits of a fixture, `:499-504`); `lastTouched` is compared as text (`:540`), so mixed UTC offsets pick the wrong latest commit (reproduced: reports `2026-01-06T09:00:00+01:00` when `2026-01-06T08:30:00Z` is later).
6. The JSDoc promises a `packages` field (`:570`) that is never returned (`:616`).

**Approach:** Rebuild the walker on `lstatSync` so links are never followed or listed, apply one name-skip rule to files and directories, add three lower-only caps with a `truncated` flag, sort the output and guard the root. Tighten `buildChangeTimeline` with an options guard, a hard `maxCommits` ceiling and a numeric `lastTouched` comparison. Replace the two stale `TODO:` tests with assertions that exercise these properties, including a trace-level proof that `--since` is a single argument.

## Boundaries & Constraints

**Always:**
- Zero external dependencies; keep the module stdio-pure and never read `process.cwd()`.
- Git only through `runGit` / `runGitFull` argument vectors; `--since=<n> days ago` stays one element.
- Keep the output shapes: `FileInfo` `{ relPath, name, ext, dir, size }`; `CommitEntry` `{ hash, author, email, date, subject, files }`; `FileTimelineEntry` `{ relPath, lastTouched, commitCount, authors }`.
- Keep the depth rule: entries are read from directories at depth 0-4 (root is 0); a directory at depth 5 is listed but not read; nothing deeper is listed.
- Links (file symlinks, directory symlinks, junctions) are never followed and never listed.
- Each cap is independent: hitting one never stops the others, and every cap can be lowered but never raised.

**Never:**
- Never add a `visited` / `realpath` set and never follow a link whose target is inside the workspace. That would promote the deferred realpath-containment work (`_bmad-output/initiative-vibe-debrief/deferred-work.md:3`). Loop safety comes from not following links.
- Never edit `scanImportGraph`, `readLiveFile`, `statRegularFile`, `isRegularFile`, `resolveWorkspacePath`, `batchGetBlobShas` or `detectFileChanges`. `scanImportGraph` calls `deriveRepoStructure` at `:823` and inherits the new rules without a code change.
- Never switch the timeline to `-z` or change its `--format` (follow-up candidate, see Design Notes).
- Never touch the three `TODO:` tests owned by Story 8.6 (`tests/live-repo-engine.test.mjs:1177`, `:1201`, `:1222`) and never weaken an existing passing assertion.
- No MCP tools, UI, `tickets.toml` or planning-document edits during implementation.
- A test link may only point at a directory the same test created under `tmpdir()`.

## I/O & Edge-Case Matrix

Paths in the `dirs` / `files` columns are the `relPath` values, always in code-unit sorted order.

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Plain tree | `docs/b.md`, `src/app.js` | `dirs: ["docs", "src"]`, `files: ["docs/b.md", "src/app.js"]`, `truncated: false`, `rootDir` is the resolved root | No error expected |
| Dot-directories | `.github/workflows/ci.yml`, `.husky/pre-commit`, `.config/x.json`, `.env`, `.gitignore`, `src/.hidden/a.js`, `src/app.js` | `dirs: ["src"]`, `files: ["src/app.js"]`; `node_modules`, `__pycache__`, `dist`, `build`, `coverage` stay skipped | No error expected |
| Directory-link loop | `a/x.js`, links `a/loop -> <root>` and `a/self -> <root>/a` | Returns; `dirs: ["a"]`, `files: ["a/x.js"]` | Link cannot be created: test reports skipped |
| Link leaving the workspace, file symlink | `README.md`, `docs/guide.md`, link `docs/ext -> <another temp dir>`, link `docs/readme.md -> ../README.md` | `dirs: ["docs"]`, `files: ["README.md", "docs/guide.md"]`; no outside name or size | Same as above |
| Depth | `l1/l2/l3/l4/edge.js`, `l1/l2/l3/l4/l5/deep.js` | `edge.js` (file at depth 5) and directory `l1/l2/l3/l4/l5` are listed; `deep.js` (depth 6) is absent | No error expected |
| File cap | Generated tree of Design Notes, `{ maxFiles: 10 }` | Exactly `pkg/d00/x.js` to `pkg/d09/x.js`; all 37 directories still listed; `truncated: true` | No error expected |
| Invalid cap values | Same tree, `{ maxFiles: 0 }`, `{ maxFiles: -1 }`, `{ maxFiles: NaN }`, `{ maxFiles: "9" }` | Each result deepEquals the default result (65 files, `truncated: false`) | No throw |
| Directory cap | Same tree, `{ maxDirs: 3 }` | `dirs: ["l1", "l1/l2", "l1/l2/l3"]`, `files: ["r0.txt", "r1.txt", "r2.txt", "r3.txt", "r4.txt"]`, `truncated: true` | No error expected |
| Per-directory cap | `a.txt`, `src/app.js`, `wide/f00.txt` to `wide/f29.txt`, `{ maxEntriesPerDir: 5 }` | 7 files: `a.txt`, `src/app.js`, `wide/f00.txt` to `wide/f04.txt`; `dirs: ["src", "wide"]`; `truncated: true` | No error expected |
| Default ceiling | `bulk/` holding 2001 files; default options, then `{ maxEntriesPerDir: 1e9 }` | Both results are equal and hold exactly `bulk/f0000.txt` to `bulk/f1999.txt`; `truncated: true` | No error expected |
| Invalid root | `null`, `undefined`, `""`, `123`, `{}` | `{ rootDir: null, dirs: [], files: [], truncated: false }`; the working directory is not read | No throw |
| Missing or non-directory root | An absent path; a regular file | `{ rootDir: <resolved input>, dirs: [], files: [], truncated: false }` | Caught, no throw |
| Timeline: every commit | 5 commits `c1` to `c5` (`c4` empty), `{ sinceDays: 3650 }` | Subjects `c5, c4, c3, c2, c1`; `c4.files` is `[]`; `commitCount` is `{ "a.js": 3, "b.js": 1, "c.js": 1, "d.js": 1 }` | No error expected |
| Timeline: commit cap | Same history, `{ maxCommits: 3 }`, `{ maxCommits: 1e9 }`, `{ maxCommits: Infinity }`, `{ maxCommits: -5 }` (each with `sinceDays: 3650`) | `c5, c4, c3` / all 5 / all 5 / `c5` | No throw |
| Timeline: vector `--since` | `GIT_TRACE2_EVENT` set; `{ maxCommits: 20, sinceDays: 30 }`, then `{ maxCommits: 1e9, sinceDays: 3650 }`, then `{ maxCommits: Infinity, sinceDays: 3650 }`, then `{ maxCommits: 20, sinceDays: 0 }` | Each call records one `start` event. The first argv holds exactly one element `--since=30 days ago` and `-20`; the second holds `-500` and exactly one element `--since=3650 days ago`; the third holds `-20` and no `-Infinity`; the fourth holds no element starting `--since`; no element in any argv contains a double quote | No error expected |
| Timeline: mixed UTC offsets | `a.js` touched at `2026-01-06T09:00:00+01:00`, then at `2026-01-06T08:30:00+00:00` | `commitCount: 2`; `lastTouched` starts with `2026-01-06T08:30:00` and equals the `date` of the later commit (git 2.56 prints `2026-01-06T08:30:00Z`; the prefix match tolerates another UTC suffix, as `:1338` already does) | No error expected |
| Timeline: null options | `buildChangeTimeline(root, null)` | deepEquals `buildChangeTimeline(root)` | No throw |
| Timeline: non-repository, unborn HEAD | A plain directory; `git init` without commits | `{ commits: [], fileTimeline: [] }` | No error expected |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 (Node `v26.12.1`, git `2.56.0.windows.4`, `win32`) on a working tree carrying Stories 8.1-8.4 uncommitted on top of HEAD `3477602bbc12855f3d9c18b2e9aa0294f43f438c`:
- `node --test tests/live-repo-engine.test.mjs` -> exit `0`; 83 tests across 10 suites: 82 pass, 0 fail, 1 skipped (`preserves embedded tabs in paths`, win32), 0 marked `todo`. Both Story 8.5 `TODO:` tests pass today.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; 475 tests across 78 suites: 474 pass, 0 fail, 1 skipped, 0 todo; all 4 version locations synced to `0.4.0`.
- `grep -c 'TODO:' tests/live-repo-engine.test.mjs` -> `5` (2 owned by Story 8.5, 3 by Story 8.6).
- CI is `ubuntu-latest` on Node 22 (`../.github/workflows/validate.yml:10-15`), so link tests run there; a win32 machine without link privilege needs the junction path.

`scripts/live-repo-engine.mjs`:
- `:19` `node:fs` import -- add `lstatSync`; keep `statSync`, it is used by `statRegularFile`.
- `:48-96` `runGitFull`, `runGit` -- reuse unchanged; `buildChangeTimeline` keeps calling `runGit`.
- `:104-116` `resolveWorkspacePath` -- do not edit; its root guard at `:105` is the wording to copy.
- `:355-363` `DEFAULT_MAX_FILE_BYTES`, `normalizeMaxBytes` -- the clamp pattern to mirror for caps.
- `:492-561` `buildChangeTimeline` -- edit. JSDoc `:492-495`; options destructured at `:497`; `count` at `:499`; argument vector `:500-508`; empty-collections return `:511`; block parsing `:516-531`; `lastTouched` comparison `:540`.
- `:567-617` `deriveRepoStructure` -- rewrite. JSDoc `:567-571` (`:570` is the stale `packages` line); `resolve` at `:573`; `skipDirs` `:574-577` and `skipPatterns` `:578` (both kept as they are); `walk` `:583-613`; `statSync` `:591`; return `:616`.
- `:805-828` `scanImportGraph` -- do not edit; its default file list (`:820-828`) is built from `deriveRepoStructure`.

`tests/live-repo-engine.test.mjs`:
- `:4-13` `node:fs` imports -- add `unlinkSync`. `:34` `withEnv` from `./helpers.mjs`. `:77-111` `createTempGitWorkspace({ commit: false })` for repositories built commit by commit.
- `:1059-1115` `GIT_TRACE` process-count test -- the `withEnv` + trace-file pattern to reuse.
- `:1315-1422` suite `live-repo-engine buildChangeTimeline`. `:1346-1365` and `:1389-1421` are the two `TODO:` tests; their comments describe splitting the log on `"\n\n"`, a defect removed in `42dda18`, so delete those comments with the prefix. `:1370-1378` shows how dated commits are made.
- `:1428-1504` suite `live-repo-engine deriveRepoStructure`. `:1483-1494` is the junction-then-symlink sequence to extract into a helper.
- `:1177`, `:1201`, `:1222` -- Story 8.6's `TODO:` tests; do not touch.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/live-repo-engine.mjs` -- rebuild `deriveRepoStructure` (`:567-617`); this closes the structure half of `R5`:
  1. Add `lstatSync` to the `node:fs` import (`:19`).
  2. Beside `normalizeMaxBytes`, add `MAX_SCAN_DEPTH = 4`, `DEFAULT_MAX_FILES = 5000`, `DEFAULT_MAX_DIRS = 1000`, `DEFAULT_MAX_ENTRIES_PER_DIR = 2000` and `normalizeCap(value, ceiling)`: a positive safe integer returns `Math.min(value, ceiling)`, anything else returns `ceiling`.
  3. Change the signature to `deriveRepoStructure(workspaceRoot, options = {})`. A root that is not a non-empty string returns `{ rootDir: null, dirs: [], files: [], truncated: false }` without touching the filesystem. Read options as `options && typeof options === "object" ? options : {}` (the `readLiveFile` idiom at `:390`), so `null` and non-objects behave as `{}`.
  4. Use one name rule for every entry: skip a name that is in `skipDirs` or matches `skipPatterns`. Both stay as they are, so dot-directories are now skipped by the same `/^\./` that already skipped dot-files.
  5. In `walk(dirAbs, depth)`: call `readdirSync` inside `try/catch` (failure returns) and sort the names. For each name, in order: apply the name rule; stop the directory once `maxEntriesPerDir` entries were inspected and at least one remaining name passes the rule (set `truncated = true`); call `lstatSync` inside `try/catch` (failure skips the entry); skip `isSymbolicLink()`; for a directory, set `truncated = true` and skip when `dirs.size >= maxDirs`, otherwise add its forward-slash relative path and recurse only when `depth < MAX_SCAN_DEPTH`; for a file, set `truncated = true` and skip when `files.length >= maxFiles`, otherwise push the unchanged `FileInfo` shape.
  6. Return `{ rootDir: root, dirs: [...dirs].sort(), files: <sorted by relPath>, truncated }`.
  7. Rewrite the JSDoc (`:567-571`): drop `packages`; document the three options with their defaults and ceilings, the name rule, the link rule, the depth rule, that a directory's name list is read in full so it can be sorted, and that `truncated` is `true` only when a cap dropped an entry, never because of the depth rule.
- [x] `scripts/live-repo-engine.mjs` -- tighten `buildChangeTimeline` (`:492-561`); this makes the commit cap real and `lastTouched` correct:
  1. Add `DEFAULT_MAX_COMMITS = 20`, `MAX_COMMITS = 500` and `normalizeMaxCommits(value)`: with `n = Math.floor(Number(value))`, `0`, `NaN` and non-finite values return `20`; anything else returns `Math.min(MAX_COMMITS, Math.max(1, n))`. Only `Infinity` (no limit today), `-Infinity` (1 commit today) and values above 500 change behaviour; `0`, `NaN`, `"2"`, `2.9` and `-5` keep today's results.
  2. Guard `options` the same way as in task 1 step 3, then read `maxCommits` and `sinceDays` from the guarded object. Leave the argument vector (`:500-508`) exactly as it is; `--since` already needs no change.
  3. Replace the text comparison at `:540` with `Date.parse(commit.date) > Date.parse(existing.lastTouched)`.
  4. Rewrite the JSDoc (`:492-495`): document `maxCommits` (default 20, ceiling 500), `sinceDays` (default 30; only a finite value above 0 adds `--since=<n> days ago`, as one argument), the two entry shapes, that merge and empty commits carry `files: []`, and that a non-repository or failed git call yields empty collections.
- [x] `tests/live-repo-engine.test.mjs` -- structure suite (`:1428-1504`). Add `unlinkSync` to the imports. Add a local `linkDirectory(target, linkPath)` that reuses the junction-then-symlink sequence from `:1483-1494` and returns whether a link was created. Add a local `generateTree(workspace)` that writes the tree described under Design Notes. Remove created links with `unlinkSync` in `finally` before `workspace.cleanup()`; when a link cannot be created call `t.skip(...)` instead of passing silently. Then:
  1. Extend `skips ignored directories and normalizes separators` (`:1429`) with `structure.truncated === false` and `Object.keys(structure).sort()` deepEqual `["dirs", "files", "rootDir", "truncated"]`.
  2. Extend `bounds the walk at four directory levels` (`:1467`) with the Depth row of the matrix.
  3. Replace `:1480` with `never follows directory links: a loop terminates without duplicate entries` (row "Directory-link loop").
  4. Add `never reports entries reached through a link that leaves the workspace or through a file symlink` (row "Link leaving the workspace, file symlink").
  5. Add `skips dot-directories with the same rule as dot-files` (row "Dot-directories").
  6. Add `caps files in sorted depth-first order, keeps listing every directory, and ignores invalid cap values` (rows "File cap", "Invalid cap values"); also assert two default calls are deepEqual and both lists are sorted.
  7. Add `caps directories and does not walk the ones it stops listing` (row "Directory cap").
  8. Add `caps entries per directory without hiding sibling directories` (row "Per-directory cap").
  9. Add `holds the default per-directory ceiling and refuses to raise it` (row "Default ceiling").
  10. Add `returns an empty structure for an invalid, missing or non-directory root without scanning the working directory` (rows "Invalid root", "Missing or non-directory root").
- [x] `tests/live-repo-engine.test.mjs` -- timeline suite (`:1315-1422`). Add a local `commitHistory(repo, steps)` that, per `{ subject, stamp, files }`, writes the files, runs `add -A`, and commits with `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE` set to `stamp`, adding `--allow-empty` when `files` is empty. Then:
  1. Replace `:1346` with `attaches each commit's changed files and aggregates the file timeline`: drop `TODO:` and the stale comment; assert `commits[0].files` and a `deepEqual` of both `fileTimeline` entries, each with `commitCount: 1`, `authors: ["Vibe Debrief Tests"]` and `lastTouched` equal to `commits[0].date`.
  2. Replace `:1389` with `reports every commit in a multi-commit history within the default cap`: five-commit fixture (`c1` at `2026-01-05T10:00:00+00:00` writes `a.js`, `b.js`; `c2` at `11:00` edits `a.js`; `c3` at `12:00` edits `a.js`, adds `c.js`; `c4` at `13:00` is empty; `c5` at `14:00` adds `d.js`); assert the row "Timeline: every commit", the per-commit files, and that no `relPath` contains `\0`.
  3. Add `keeps lastTouched on the real latest touch across UTC offsets` (row "Timeline: mixed UTC offsets"; the earlier commit has committer date `2026-01-06T08:00:00+00:00`, the later one `2026-01-06T08:30:00+00:00`).
  4. Add `clamps maxCommits to a hard ceiling and treats non-finite values as the default` (row "Timeline: commit cap").
  5. Add `passes --since and the commit cap as single argv elements` (row "Timeline: vector `--since`"): wrap each call in `withEnv({ GIT_TRACE2_EVENT: tracePath }, ...)`, read the file line containing `"event":"start"`, and assert on its parsed `argv`.
  6. Add `treats null and non-object options as the default without throwing` (row "Timeline: null options", plus `undefined` and `42`).

**Acceptance Criteria:**
- Given a workspace whose subdirectory holds a directory link pointing back at an ancestor, when `deriveRepoStructure` runs, then it returns and no `dirs` or `files` entry contains a path through that link.
- Given the generated tree of 65 files and 37 directories, when `deriveRepoStructure` runs with `{ maxFiles: 10 }`, then exactly 10 files come back, every directory is still listed and `truncated` is `true`.
- Given a directory holding 2001 files, when `deriveRepoStructure` runs with default options and again with a larger `maxEntriesPerDir`, then both results are equal and hold exactly 2000 files.
- Given `.github/workflows/ci.yml` and `src/app.js`, when `deriveRepoStructure` runs, then `dirs` equals `["src"]` and `files` holds only `src/app.js`.
- Given any valid workspace, when `deriveRepoStructure` runs twice, then the results are equal and both lists are sorted; given `null`, `""` or a non-string root, then it returns `{ rootDir: null, dirs: [], files: [], truncated: false }` without reading the working directory.
- Given five commits including an empty one, when `buildChangeTimeline` runs with `{ sinceDays: 3650 }`, then all five come back newest-first with their files and `fileTimeline` reports `commitCount` 3 for `a.js` and 1 for every other file.
- Given the same history, when `buildChangeTimeline` runs with `{ maxCommits: 3 }`, then the newest three commits come back; when it runs with `{ maxCommits: 1e9 }` or `{ maxCommits: Infinity }`, then all five come back.
- Given `GIT_TRACE2_EVENT` pointing at a file, when `buildChangeTimeline` runs with `{ maxCommits: 1e9, sinceDays: 3650 }`, then the recorded `git log` argv contains `-500`, exactly one element equal to `--since=3650 days ago`, and no element containing a double quote; when it runs with `{ maxCommits: Infinity, sinceDays: 3650 }`, then the argv contains `-20` and no `-Infinity`.
- Given a file touched by a commit dated `2026-01-06T09:00:00+01:00` and afterwards by one dated `2026-01-06T08:30:00+00:00`, when `buildChangeTimeline` runs, then that file's `lastTouched` starts with `2026-01-06T08:30:00` and equals the later commit's `date`.
- Given the engine and test edits of this story, when `node --test tests/live-repo-engine.test.mjs` runs, then it exits `0` with `0` fail, `0` todo and 94 tests (83 today plus 11 new), and `grep -c 'TODO:' tests/live-repo-engine.test.mjs` prints `3`.
- Given the same edits, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then it exits `0` with all four version locations synced to `0.4.0`.

## Implementation Notes

- Built 2026-11-30 on win32 (Node v26.12.1, git 2.56.0.windows.4).
- Engine edits (`scripts/live-repo-engine.mjs`):
  1. Rebuilt `deriveRepoStructure`: imported `lstatSync`; added `MAX_SCAN_DEPTH = 4`, `DEFAULT_MAX_FILES = 5000`, `DEFAULT_MAX_DIRS = 1000`, `DEFAULT_MAX_ENTRIES_PER_DIR = 2000`, and `normalizeCap(value, ceiling)`.
  2. Bounded traversal via `lstatSync` skipping all symbolic links and junctions so loops and workspace-escaping links are impossible.
  3. Unified name-skip rule applied to both files and directories, consistently skipping dot-directories (e.g. `.github`, `.husky`, `.config`) via `/^\./`.
  4. Added lower-only entry caps (`maxFiles`, `maxDirs`, `maxEntriesPerDir`) with a deterministic `truncated: boolean` flag, and sorted `files` by `relPath`.
  5. Guarded `workspaceRoot` against non-string/empty input and handled missing/file roots without throwing or reading `process.cwd()`.
  6. Tightened `buildChangeTimeline`: added `DEFAULT_MAX_COMMITS = 20`, `MAX_COMMITS = 500`, and `normalizeMaxCommits` (capping at 500, handling non-finite/0 values as 20); guarded options object; updated `lastTouched` comparison to numeric `Date.parse(commit.date) > Date.parse(existing.lastTouched)`.
- Test updates (`tests/live-repo-engine.test.mjs`):
  1. Converted both `TODO:` tests in `buildChangeTimeline` (`attaches each commit's changed files...` and `reports every commit in a multi-commit history...`).
  2. Added tests for UTC offset parsing, commit cap ceiling / non-finite handling, single-element `--since` via `GIT_TRACE2_EVENT`, and null/non-object options.
  3. Extended structure tests with `truncated: false`, 4-level directory bounding with depth 5 dir listing, loop termination on symlinks/junctions, workspace-escaping link and file symlink exclusion, dot-directory exclusion, file cap, dir cap, per-dir cap, default ceiling refusal, and invalid/missing root handling.
- Verification executed:
  1. `node --test tests/live-repo-engine.test.mjs` passed 93/94 tests (1 skipped due to win32 embedded tab), 0 failed, 0 todo.
  2. Full suite `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` passed 485/486 tests (1 skipped), 0 failed, 0 todo; all 4 version locations synced to 0.4.0.
  3. `node --check scripts/live-repo-engine.mjs && node --check tests/live-repo-engine.test.mjs` exited 0.
  4. `grep -c 'TODO:' tests/live-repo-engine.test.mjs` prints `3` (the remaining 3 belong to Story 8.6).
  5. `grep -nE '\bstatSync\(' scripts/live-repo-engine.mjs` matches exactly one call at line 125 (`statRegularFile`).

## Plan Change Log

## Review Triage Log

## Design Notes

- **Links are skipped, not guarded.** The ticket and `R5` suggest "lstat + visited/realpath guard". Once links are never followed, the walk descends only real directory entries, so a directory is reachable by exactly one path and a visited set can never fire. Adding one would cost a `realpathSync` per directory and imply that links are followed. Skipping links also closes the leak in which a link leaving the workspace reports outside names and sizes, without promoting the deferred realpath work. Measured at baseline: `mirror -> real` produced `mirror/x.js` beside `real/x.js`, and `lstatSync` reports junctions, directory symlinks and file symlinks as `isSymbolicLink()` on win32.
- **Why these caps.** Baseline scans of this checkout returned 551 files / 236 directories and 402 / 350 for the parent monorepo, with at most 26 files in one directory. 5000 / 1000 / 2000 leaves several times that headroom, and a 2001-file directory scans in 48 ms. Lower-only makes each default the real bound, the same rule Story 8.4 used for `maxBytes`.
- **Why sorted and flagged.** `readdir` order is whatever the filesystem returns (alphabetical on the NTFS volume used here) and is not guaranteed to match on another platform, so an unsorted cap could keep a different subset on each platform. Sorting the names in each directory makes the kept subset identical everywhere. `truncated` lets Epic 13's overview card say "first N" instead of presenting a capped list as the whole repository (RULE-1).
- **Generated tree used by the cap tests.** `generateTree` writes `r0.txt` to `r4.txt`, `pkg/d00/x.js` to `pkg/d29/x.js`, `wide/f00.txt` to `wide/f29.txt` and `l1/l2/l3/l4/l5/l6/deep.txt`: 65 files, 37 directories, `truncated: false`. Sorted depth-first order reaches `pkg` before the root files, so `{ maxFiles: 10 }` keeps `pkg/d00/x.js` to `pkg/d09/x.js`; `{ maxDirs: 3 }` lists `l1`, `l1/l2`, `l1/l2/l3` and therefore returns nothing from `pkg/` or `wide/`.
- **Why `Date.parse` for `lastTouched`.** `%aI` is strict ISO 8601 with an explicit offset, so `Date.parse` compares instants without touching the git format. A malformed date yields `NaN`, the comparison is false, and the first-seen value stands, which is git's newest-first order.
- **`--since` needs no code change.** It has been one argument-vector element since `42dda18`. `GIT_TRACE2_EVENT` is the first check that proves it: its `start` event records `argv` as a JSON array, whereas `GIT_TRACE` only prints a space-joined line.
- **Known limits, deliberately out of scope:**
  - `git log --name-only` output is expected to be C-quoted for paths containing `"`, `\` or control bytes (possible on POSIX only). This was neither reproduced nor verifiable on win32. The `-z` layout that would fix it was captured on git 2.56 for a follow-up: `\x02hash\x01author\x01email\x01date\x01subject\0`, then `\nfile\0` per file.
  - Merge commits carry `files: []` (git's default for `--name-only`). Verified, not changed.
  - `readdirSync` still reads a directory's whole name list so it can sort it; only the per-entry `lstat` work is capped.
  - `scanImportGraph`'s default list now excludes dot-directories and links, like every other consumer of the structure.
  - `FileInfo` carries `size` only. `epic-calm-hud-day1` story 2 mentions file mtimes for its no-git fallback; this story does not add `mtime`.
  - Stale references left untouched: `plan-arch-vibecompass-v1-live-repo-engine.md:113` still promises `packages`, and `epic-change-inspector` cites Story 8.6 for `buildChangeTimeline`, which this story owns.

## Verification

**Commands:**
- `node --test tests/live-repo-engine.test.mjs` -- expected: exit `0`; 94 tests, `0` fail, `0` todo. On this win32 machine the two link tests run (junctions and symlinks can be created here); on a machine without link privilege they report as skipped; Linux CI (`ubuntu-latest`) is expected to run them, which was not verifiable here.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -- expected: exit `0`; 506 tests, `0` fail, `0` todo; all 4 version locations synced to `0.4.0`.
- `node --check scripts/live-repo-engine.mjs && node --check tests/live-repo-engine.test.mjs` -- expected: exit `0`.
- `grep -c 'TODO:' tests/live-repo-engine.test.mjs` -- expected: `3` (down from `5`; the remaining 3 belong to Story 8.6).
- `grep -nE 'statSync\(' scripts/live-repo-engine.mjs` -- expected: exactly one line, the `statSync(abs)` call in `statRegularFile` (`:125` today; today the command also prints the walker's `:591`).
