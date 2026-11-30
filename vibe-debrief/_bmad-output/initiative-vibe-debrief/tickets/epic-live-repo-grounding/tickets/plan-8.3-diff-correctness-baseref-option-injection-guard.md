---
title: 'Diff correctness & baseRef option-injection guard'
type: bugfix
ticket: 3
created: '2026-11-30'
status: done
baseline_revision: '3477602'
route: full
route_source: pinned
risk: high
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-live-repo-grounding/epic-live-repo-grounding.md'
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** `getGitDiff` (epic R3) is already partly repaired at the baseline — the leading-dash `baseRef` guard, the `--` separator, and the separate NUL-delimited `--numstat -z` parse all exist and both `TODO:`-named diff tests already pass. What remains: a rename entry carries only the new path (`{added, deleted, path}`), so a consumer cannot see the old path the ticket's `{old,new}` requirement asks for; the `raw` field is still produced without `-z`, so non-ASCII paths arrive octal-quoted there; binary files silently report `0/0` counts with no documented convention; and the unborn-HEAD (no-commit) result is `null` only by accident of a failed git call, nowhere documented. The two diff tests still carry `TODO:` names and stale comments describing bugs that no longer exist.

**Approach:** Keep the existing guard and chunk walk. Add `origPath` (old path) to rename/copy entries, switch the `--raw` call to `-z` so both outputs are NUL-safe and unquoted, document the binary-count and unborn-HEAD conventions in JSDoc, and convert the two `TODO:` tests into strengthened passing tests plus new fixtures for counts, non-ASCII, binary, tabs, and copies. Prove every behavior with real-git fixtures.

## Boundaries & Constraints

**Always:**
- Zero dependencies (`node:*` only); git runs only through `runGitFull` argument vectors; the engine never throws and never touches stdin/stdout.
- `null` keeps its meaning: no diff available (non-repository, git failure, unresolvable ref, option-like/invalid `baseRef`, unborn HEAD).
- Non-rename entries keep the exact shape `{ added, deleted, path }` — the test at `tests/live-repo-engine.test.mjs:504` pins it with `deepEqual`.
- Rename/copy entries are `{ added, deleted, path: <new>, origPath: <old> }` — one entry per record, `path` stays the new path (the existing rename test at `:576` pins `paths === ["src/c.txt"]`), `origPath` uses the same field name as `parsePorcelain`.
- The `baseRef` guard runs before any spawn: non-string, empty, leading-dash, or NUL-containing values return `null` without running git.

**Never:**
- No shell strings; `baseRef` is always one argument-vector element followed by `--`.
- No change to `getGitStatus`, `parsePorcelain`, `batchGetBlobShas`, or the nine `TODO:`-named tests owned by Stories 8.4-8.6.
- No new MCP tool, UI change, tracker edit, or planning-document edit. No `package.json`.
- Never weaken or delete a passing test. No pre-existing assertion changes: the unborn `null` assertion at `:531` stays (this plan documents `null` as the intentional unborn result rather than changing it). Assertions may be added, never removed or altered.
- Do not add `--find-copies-harder`, `-M<threshold>`, or any rename-detection tuning flag; default git detection is the contract.
- Timeouts, buffer overflow classification, and missing-git handling for diff are out of scope (Story 8.2 owns overflow for status; diff keeps `null` on any failed call).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Option-like baseRef | `{ baseRef: "--output=injected-diff.txt" }`, also `"--output"`, `"-o"`, with `staged: true` and `false` | `null`; git never spawned; no file created in the workspace | rejected before spawn |
| Invalid baseRef | `""`, non-string, NUL-containing, `"refs/nope/nope"` | `null` | pre-spawn guard for the first three; failed git call for the last |
| Working-tree edit | tracked `a.txt`, one line appended, unstaged | `files: [{ added: 1, deleted: 0, path: "a.txt" }]` | none |
| Staged rename, no content change | `git mv src/b.txt src/c.txt`, identical content | exactly one entry `{ added: 0, deleted: 0, path: "src/c.txt", origPath: "src/b.txt" }` | none |
| Staged rename with edit | multi-line file renamed, one line appended (similarity stays >= 50%) | exactly one entry with `origPath` = old, `path` = new, real counts (probe: `1`/`0`) | none |
| Non-ASCII rename | `git mv 'héllo-日本語.txt' 'héllo-日本語-new.txt'` | one entry, both paths verbatim UTF-8, never octal-quoted, in `files` and in `raw` | none |
| Binary change | tracked file containing NUL bytes, edited and staged | one entry `{ added: 0, deleted: 0, path: "bin.dat" }` (git emits `-`/`-`; convention: `-` maps to `0`) | none |
| Tab in path | file whose name contains a literal tab, edited and staged | one entry, path verbatim including the tab (parser rejoins `parts.slice(2)` with `\t`) | none |
| Detected copy | committed source modified AND identical copy added, `diff.renames=copies` | one `{ added: 0, deleted: 0, path: copy, origPath: source }` entry plus the source's own edit entry | copy from an *unmodified* source is not detected by default git; it appears as a plain add — documented, not a bug |
| Clean tree | committed repo, no changes | `{ files: [], raw: "" }` | none |
| Unborn HEAD (no commits) | fresh repo, default options, and `{ staged: true }` | `null` — documented: no HEAD means no diff baseline; staged adds are visible via `getGitStatus`, not `getGitDiff` | no throw |
| Not a git repository / git missing | plain temp dir; `GIT_PATH` at a missing file | `null` | no throw |
| Truncated rename record | numstat stream ending mid-record (defensive parser row) | record skipped, never emitted with an empty path | skipped |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 (Node v26.12.1, git 2.56.0.windows.4, win32) on a working tree carrying Stories 8.1-8.2's uncommitted edits on top of HEAD `3477602`: `node --test tests/live-repo-engine.test.mjs` gave 67 tests, 67 pass, 0 fail, 0 todo, 0 skipped; the full gate `node --test "tests/*.test.mjs"` gave 459 pass and `node scripts/check-version-sync.mjs` passed. Both `TODO:`-named diff tests already pass at baseline; eleven tests in the file carry `TODO:` names, two of them owned by this story.

- `scripts/live-repo-engine.mjs`
  - `:265-304` `getGitDiff` — the only function this story edits. `:267-269` baseRef guard (keep as-is), `:270-275` arg builder with `--` separator (keep), `:277-300` numstat `-z` chunk walk (extend the rename branch at `:290-293` to capture `origPath`), `:302-303` the `--raw` call (add `-z`). JSDoc at `:261-264` is stale ("Get `git diff --numstat --raw`") — rewrite.
  - `:48-87` `runGitFull` — do not edit. Note: its `trimEnd()` does not strip NUL (NUL is not JS whitespace), so `-z` streams survive intact; verified by the passing baseline parser.
  - `:150-175` `parsePorcelain` — source of the `origPath` field-name convention; do not edit.
- `tests/live-repo-engine.test.mjs`
  - `:485-581` `getGitDiff` suite. `:486-536` four passing tests keep every assertion. `:538-559` option-like baseRef TODO test: convert (rename, drop stale comment, add `null` assertion and more variants). `:561-580` rename TODO test: convert (rename, keep `paths` assertion, add `origPath`/counts/length assertions).
  - `:67-101` `createTempGitWorkspace` — reuse as-is (`commit: false` gives the unborn fixture; `write()` creates parent dirs). `:46-52` `ISOLATED_GIT_ENV` already isolates global/system config.
  - `tests/helpers.mjs` `withEnv` — reuse for the `GIT_PATH` missing-binary row.
- No production caller: `getGitDiff` is imported only by this test file (grep over `scripts/`, `assets/` found no other use; `scripts/mcp-server.mjs` does not import it). Only this plan and the tests constrain the return contract. The architecture plan's aspirational `{ files[], hunks[], stats }` shape (`plan-arch-vibecompass-v1-live-repo-engine.md:108`) is NOT the implemented contract; keep `{ files, raw }`.
- Ticket line references are stale: the ask cites engine `:150-174` and todo tests `282`/`306`; actual locations are engine `:265-304` and tests `:538`/`:561` (verified by reading the current files).

## Tasks & Acceptance

**Execution:**
- [ ] `scripts/live-repo-engine.mjs` — Three edits inside `getGitDiff` only. (1) Rename branch: when the path field is empty (git's rename/copy layout `added\tdeleted\t\0old\0new\0`), read `old = chunks[i + 1]`, `new = chunks[i + 2]`, advance `i += 2`; skip the record when either chunk is missing or empty; push `{ added, deleted, path: new, origPath: old }`. Non-rename entries stay byte-identical in shape. (2) Raw call: `build(["--raw", "-z"])` so `raw` is NUL-delimited and unquoted; keep `raw: ""` when that call fails. (3) Rewrite the JSDoc: document the entry shapes (rename/copy carry `origPath`), the `-`→`0` binary convention, the NUL-delimited unquoted `raw` format, the pre-spawn baseRef rejection, and `null` for unborn HEAD / unresolvable refs / non-repositories. — closes R3's `{old,new}`, NUL-safe/unquoted, and documented-empty-repo gaps; the guard and `--` separator already satisfy the injection clause and stay untouched.
- [ ] `tests/live-repo-engine.test.mjs` — Convert the two TODO tests and add six fixtures; every matrix row gets a running test. Convert `:538` to "rejects an option-like baseRef before git runs and creates no file": keep the existing no-file assertion, add `assert.equal(result, null)`, loop variants `["--output=injected-diff.txt", "--output", "-o"]` across `staged: false/true`, assert no variant creates any new file in the workspace root. Convert `:561` to "reports a staged rename once with old and new paths and real counts": keep `paths === ["src/c.txt"]`, switch the fixture to a 4-line file with one line appended after `git mv` (probe-verified similarity keeps rename detection), assert `files.length === 1`, `origPath === "src/b.txt"`, `added === 1`, `deleted === 0`. Add: "reports a pure rename with zero counts and both paths" (identical-content `git mv`); "round-trips non-ASCII rename paths unquoted in files and raw" (`héllo-日本語.txt` → `héllo-日本語-new.txt`; assert both paths verbatim in the entry and that `raw` contains the literal UTF-8 name, no `\\3` octal escapes); "reports binary changes with zero counts" (NUL-byte file, edit, stage); "preserves embedded tabs in paths" (create the name with `writeFileSync` and a literal `\t` — not shell printf); "reports a detected copy once with origPath" (commit source, modify AND stage source, add identical copy, `git config diff.renames copies`; assert the copy entry `{ added: 0, deleted: 0, path: copy, origPath: source }` plus the source edit entry — recipe probe-verified); "returns null for a staged diff in an unborn repository (documented)" (`commit: false`, stage a file, `getGitDiff(root, { staged: true }) === null`). Keep the four existing passing tests and all their assertions untouched.

**Acceptance Criteria:**
- Given a machine with git, when `node --test tests/live-repo-engine.test.mjs` runs, then it exits 0 with 73 tests, 73 pass, 0 fail, 0 skipped, 0 todo, and no test in the `getGitDiff` suite is named `TODO:`.
- Given the ticket's `verify` sentence, when each clause is checked against that run, then: the option-like-baseRef test proves rejection with no file created; the rename test proves exactly one entry with old/new paths and real counts; the non-ASCII test proves unquoted round-trip; the unborn tests (`:526` kept + new staged-unborn test) plus the JSDoc prove the documented no-commit result.
- Given the full gate, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then it exits 0 with 465 pass, 0 fail, 0 todo, and all 4 version locations synced to 0.4.0.
- Given the resulting diff, when pre-existing assertions are compared to the baseline, then none was removed or altered, and exactly the two diff `TODO:` names were converted (nine `TODO:` names remain, owned by Stories 8.4-8.6).

## Implementation Notes

- Built 2026-11-30 on win32 (Node v26.12.1, git 2.56). All edits landed as planned inside `getGitDiff` + its suite; the baseRef guard and `--` separator were kept untouched as the plan required. Verification: `node --test tests/live-repo-engine.test.mjs` → 73 tests, 72 pass, 0 fail, 0 todo, 1 skipped (see tab note); full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → 465 tests, 464 pass, 0 fail, 0 todo, 1 skipped, versions synced at 0.4.0; `grep -c 'TODO:'` → 9; `grep -n '"--raw"\]'` → no matches; live probe `getGitDiff(root, { baseRef: "--output=pwned.txt" })` → `null`, no file created, workspace entry set unchanged.
- **Deviation — tab fixture cannot exist on win32:** the plan's fixture note ("create tab-named fixtures with Node `writeFileSync` so the byte is a real 0x09") does not hold on Windows. Probed this session: `writeFileSync(join(root, "tab\tname.txt"), ...)` fails with ENOENT, and the `\\?\`-prefixed extended-path variant fails identically — Win32 refuses control characters (0x01–0x31) in filenames, so neither Node nor `git add` can materialize the fixture. The "preserves embedded tabs in paths" test therefore ships with `skip` on `process.platform === "win32"` (documented in the skip reason); it runs for real on POSIX (CI Linux), where the matrix row holds. Everything else in the plan (rename `origPath`, `--raw -z`, non-ASCII unquoted, binary `-`→`0`, copy detection, staged-unborn `null`) verified passing on win32.

## Plan Change Log

## Review Triage Log

## Design Notes

- **Why `origPath` instead of literal `{old, new}` fields:** R3 asks for "one structured `{old,new}` entry"; the engine already speaks `origPath` in `parsePorcelain` (`scripts/live-repo-engine.mjs:166`) and `path` in diff entries pinned by `deepEqual` at test `:504`. `{ added, deleted, path: new, origPath: old }` delivers both paths with zero breaking shape changes. The ticket's verify clause ("old/new paths") is satisfied by asserting `origPath` and `path`.
- **Why keep `null` for unborn HEAD:** the current code already returns `null` cleanly (no crash — Story 8.1's `runGitFull` removed that). Probe on git 2.56: `git diff --numstat -z HEAD --` exits 128 "bad revision 'HEAD'" on an unborn repo. Making staged adds visible would require empty-tree fallback logic and would alter the passing assertion at test `:531`; the epic convention forbids altering passing assertions unless the story requires it, and R3 only requires *defined* behavior. `null` is therefore documented as the intentional result; `getGitStatus` (Story 8.2) already surfaces unborn-repo files.
- **Why `-z` on raw:** probe confirmed `git diff --raw` without `-z` octal-quotes non-ASCII (`"h\303\251llo-..."`), while `--raw -z` emits verbatim UTF-8 NUL-delimited records (`:100644 100644 <sha> <sha> R100\0old\0new\0`). With no production consumer of `raw`, switching to `-z` is safe and makes both outputs unquoted. `runGitFull`'s `trimEnd()` preserves the trailing NUL.
- **Rename-detection threshold:** default `diff.renames=true` detects renames at >= 50% similarity. Probe: a 1-line file renamed plus one line appended falls below the threshold and arrives as delete+add; a 4-line file plus one appended line stays a rename with counts `1\t0`. Fixtures must use multi-line content. Do not add `-M` tuning flags.
- **Copy detection:** probe confirmed a copy is detected only when its source is also modified in the same diff (or with `--find-copies-harder`, out of scope). numstat then emits the same empty-path layout (`0\t0\t\0source\0copy\0`) and raw emits `C100`; the rename branch handles both identically. A copy from an unmodified source arrives as a plain add — documented behavior, not a parser bug.
- **Binary convention:** git numstat emits `-\t-\tpath` for binary files (probe-verified). The existing parser maps `-` to `0`; keep it and document it rather than inventing a `binary: true` field no consumer reads.
- **Tab fixture warning:** Git Bash `printf 'tab\tname.txt'` produced a mangled name (U+F009) in the probe; create tab-named fixtures with Node `writeFileSync(join(root, "tab\tname.txt"), ...)` so the byte is a real 0x09. The parser's `parts.slice(2).join("\t")` already preserves embedded tabs.
- **Injection guard status:** verified live this session — `getGitDiff(repoRoot, { baseRef: "--output=pwned.txt" })` returned `null` and created no file. The guard (`:267-269`) and the `--` separator (`:273`) predate this story; the work here is test conversion and strengthening, not a new guard.

## Verification

**Commands:**
- `node --test tests/live-repo-engine.test.mjs` — expected: exit 0; 73 tests, 73 pass, 0 fail, 0 skipped, 0 todo; the eight converted/added tests named in Tasks pass.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` — expected: exit 0; 465 pass, 0 fail, 0 todo; all 4 version locations synced to 0.4.0.
- `node --check scripts/live-repo-engine.mjs && node --check tests/live-repo-engine.test.mjs` — expected: exit 0.
- `grep -c 'TODO:' tests/live-repo-engine.test.mjs` — expected: `9`.
- `grep -n '"--raw"\]' scripts/live-repo-engine.mjs` — expected: no matches (the raw call now passes `["--raw", "-z"]`, never `["--raw"]` alone).
