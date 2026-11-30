---
title: 'Unified working-tree blob-SHA semantics for freshness'
type: bugfix
ticket: 6
created: '2026-11-30'
status: done
baseline_revision: '3477602bbc12855f3d9c18b2e9aa0294f43f438c'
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
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-live-repo-grounding/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/deferred-work.md'
warnings:
  - 'Every code location the ticket cites is stale: `git ls-files -s` at :215-233, `split(/\s+/)` at :227-229 and the single-path calls at :185-190/:265-281 no longer exist. HEAD 3477602 already ships `hash-object --stdin-paths` (verified via `git show HEAD:./scripts/live-repo-engine.mjs`, :250-263), and all three todo tests already pass at baseline. See Intent.'
deferred:
  - 'Tolerating one bad path mid-batch (deferred-work.md:1-3) stays deferred: a failed `hash-object` run keeps returning an empty map, which is fail-safe for freshness.'
  - '`resolveWorkspacePath` rewrites a literal backslash filename byte to `/` on POSIX (scripts/live-repo-engine.mjs:113). Fail-safe here (null/omitted, never a wrong SHA); owned by R7 follow-up, not this story.'
---

<intent-contract>

## Intent

**Problem:** Story 8.6 (`R6`) is only partly unimplemented at baseline, and the ticket describes repairs that already exist. Verified 2026-11-30 on HEAD `3477602` plus the uncommitted Story 8.1-8.5 edits: `batchGetBlobShas` already hashes the working tree through a single `git hash-object --stdin-paths` spawn (`scripts/live-repo-engine.mjs:452`), already keys the map by the exact `resolveWorkspacePath`-normalized full path (`:447-449`), already covers untracked and unstaged-edited files, and `detectFileChanges` (`:489-509`) already normalizes keys through containment (`:500-501`, uncommitted Story 8.1 work) while keeping its `{ changed, unchanged, stale }` shape. All three `TODO:` tests this story owns (`tests/live-repo-engine.test.mjs:1178`, `:1202`, `:1223`) pass today (ran `node --test --test-name-pattern="TODO" tests/live-repo-engine.test.mjs`: 3 tests, 3 pass, 0 fail, 0 todo). Experiments on this machine (win32, git 2.56.0.windows.4, Node v26.12.1) confirmed: exact batch keys for `sp ace.txt` and `héhé 日本 file.txt`; single === batch for clean, unstaged-edited, untracked, CRLF-filtered (`core.autocrlf=true` + `* text=auto`) and non-git-workspace states; an unstaged edit reported `changed`/`stale:true`; an untouched untracked file reported fresh; 2000 paths batched in one spawn in ~199 ms. What is actually wrong:

1. The three tests still carry the `TODO:` prefix and comment blocks (`:1179-1187`, `:1204-1206`, `:1225-1230`) describing the removed `ls-files -s` implementation, and Epic 8 Done-when #1 requires zero `todo` markers left in `tests/live-repo-engine.test.mjs`.
2. `:1223` covers only a space in the name; the ticket verify also requires non-ASCII keys, and no test asserts the single-file vs batch agreement the verify names.
3. The test title at `:1135` (`maps tracked paths to their staged index SHA`) states the opposite of the implemented semantics; it passes only because its fixture tree is clean.
4. `batchGetBlobShas`' JSDoc (`:437-441`) documents neither the omission rules (refused, embedded-newline, non-regular-file), nor the positional line matching, nor the atomic empty-map failure mode, nor the one-spawn/no-repo-needed properties; `detectFileChanges`' JSDoc (`:485-488`) never states its `Record<relPath, string>` input contract or its fail-safe classification rules.
5. The dedup at `:449` is `rels.includes(...)` — O(n²) on the Tier-0 hot path (a 5000-key snapshot does ~12.5M string compares).

**Approach:** Keep the shipped design (one `--stdin-paths` spawn, positional matching, atomic fail-safe failure) and finish the story as verification + contract work: convert the three `TODO:` tests to real assertions with current comments, extend them to non-ASCII, add the agreement / filter / non-repo / embedded-newline / single-spawn tests the ticket verify requires, correct the `:1135` title and assertions, rewrite both JSDoc blocks to the full contract, and replace the O(n²) dedup with a Set (behavior-identical). No semantic change to any exported shape.

## Boundaries & Constraints

**Always:**
- Zero external dependencies; keep the module stdio-pure (no stdin reads, no stdout writes, no `process.cwd()`).
- Git only through `runGit`/`runGitFull` argument vectors (`:48-96`); the batch stays exactly one `hash-object --stdin-paths` spawn per call.
- Keep the output shapes: `batchGetBlobShas` → `Map<relPath (forward slashes), blobSha>`; `detectFileChanges` → `{ changed: string[], unchanged: string[], stale: boolean }` with the caller's original key spellings in the arrays.
- Keep working-tree semantics identical to `getFileBlobSha`: both sides run `git hash-object` on the path so attribute/crlf filters apply the same way (proposed test pins this).
- Keep every fail-safe direction: refused, omitted, deleted, unreadable, embedded-newline or mismatched keys classify as `changed`, never as fresh.
- Keep the behavior of the already-passing tests at `:1124`, `:1147`, `:1157`, `:1241`, `:1259`, `:1285`, `:1301` unchanged.

**Never:**
- Never edit `getFileBlobSha` (`:348-353`), `readLiveFile` (`:406-435`), `resolveWorkspacePath` (`:104-116`), `runGit`/`runGitFull`, or `computeFreshnessLock` (`:472-483` — its digest redesign is Story 9.1).
- Never edit `scripts/anti-rot-engine.mjs` (the `checkFreshnessGate` rewire-or-remove decision at `:187-201` is Story 9.1), `scripts/mcp-server.mjs` (the `atlasState.litFiles` object-vs-string call-site bug at `:1242` is Story 9.1), or `scripts/hook-runner.mjs`.
- Never touch `tests/anti-rot-engine.test.mjs` — including its five `TODO:` tests (`:165`, `:277`, `:304`, `:375`, `:418`; the `:418` gate test and its stale `:419-420` comment are discharged by Story 9.1) — or `tests/vibecompass-transports.test.mjs`, or any live-repo suite outside `batch SHAs and freshness` except read-only reuse of the `GIT_TRACE` pattern at `:1059-1116`.
- Never promote deferred work: no per-path fallback or chunking when the batch spawn fails (deferred-work.md:1-3), no realpath containment.
- Never switch the batch to `hash-object --stdin` (content mode), `--no-filters`, or `ls-files` — any of these breaks filter agreement with `getFileBlobSha`; the guard test at `:1105-1111` already forbids the bare `--stdin` form module-wide.
- Never weaken an existing passing assertion; no MCP tools, UI, `tickets.toml`, epic or planning-document edits during implementation.
- A test fixture may only create files under `tmpdir()`; the embedded-newline fixture is POSIX-gated like the tab fixture at `:653`.

## I/O & Edge-Case Matrix

Keys are `relPath` values in forward-slash normalized form; SHAs are 40-char lowercase hex (`HEX_SHA`, `tests/live-repo-engine.test.mjs:46`).

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Clean tracked file | `a.txt` committed, tree clean | batch key `a.txt`, value === `getFileBlobSha` === `rev-parse HEAD:a.txt` | No error expected |
| Unstaged edit (todo #1 → converted) | `a.txt` committed, then overwritten without `git add` | `detectFileChanges(root, { "a.txt": <pre-edit sha> })` → `{ changed: ["a.txt"], unchanged: [], stale: true }`; batch value === post-edit `getFileBlobSha` ≠ `rev-parse HEAD:a.txt` | No error expected |
| Untouched untracked file (todo #2 → converted) | `new.js` written, never added | `getFileBlobSha` matches `HEX_SHA`; `detectFileChanges(root, { "new.js": sha })` → unchanged, `stale: false` | No error expected |
| Spaces + non-ASCII keys (todo #3 → extended) | `sp ace.txt`, `héhé 日本 file.txt` | batch keys are exactly those full paths; each value === its `getFileBlobSha`; both equal their HEAD blobs while clean | No error expected |
| Deleted tracked file | `gone.txt` committed, then removed from disk | omitted from the batch map; `detectFileChanges` → `changed` | No throw |
| Embedded newline in name | POSIX fixture `new\nline.txt` + `ok.txt` | batch map keys exactly `["ok.txt"]` (batch does not fail); `getFileBlobSha("new\nline.txt")` still hashes (argv, not stdin); `detectFileChanges` for it → `changed` | win32: test reports skipped (filename cannot exist) |
| Text filters | repo with `core.autocrlf=true` + `.gitattributes` `* text=auto`, CRLF file committed | `getFileBlobSha` === batch value === `rev-parse HEAD:crlf.txt` (measured: all three `c0d0fb45…` on win32 git 2.56) | No error expected |
| Non-git workspace | plain directory holding `f.txt` | `hash-object` needs no repository: single === batch === hex SHA; `detectFileChanges` compares normally | No throw |
| Hostile keys | `../outside.txt`, `C:\Windows\win.ini`, `//srv/share/x.txt`, `-dash.txt` | never enter the map; `detectFileChanges` → all `changed` (already asserted at `:1241`; unchanged) | Refused by containment |
| Key spellings | `./src/a.js`, `src\a.js` (win32 only), `src/a.js` | collapse to one key `src/a.js`; each spelling's snapshot reports unchanged (already asserted at `:1259`; unchanged) | No error expected |
| Empty / non-array input | `[]`, `null`, `undefined` | empty map, zero git spawns (already asserted at `:1124`; unchanged) | No throw |
| Batch git failure | forced non-zero exit (TOCTOU delete or unreadable file after the `isRegularFile` prefilter) | `runGit` → null → empty map → every key `changed` (fail-safe); partial stdout on failure (measured: exit 128 with SHAs only for paths before the bad one) never leaks because non-zero exit discards it | Documented row; not directly asserted — per-path tolerance is deferred (deferred-work.md:1-3) |
| Spawn budget | 200-path batch; 3-key `detectFileChanges` | `GIT_TRACE` shows exactly one `hash-object --stdin-paths` call for each; map holds all 200 keys | No error expected |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 (Node `v26.12.1`, git `2.56.0.windows.4`, `win32`) on a working tree carrying Stories 8.1-8.5 uncommitted on top of HEAD `3477602bbc12855f3d9c18b2e9aa0294f43f438c`:
- `node --test tests/live-repo-engine.test.mjs` -> exit `0`; 94 tests across 10 suites: 93 pass, 0 fail, 1 skipped (`preserves embedded tabs in paths`, `:653`, win32-only), 0 todo. The three `TODO:` tests of this story pass (separately run via `--test-name-pattern="TODO"`: 3/3 pass).
- `node --test "tests/*.test.mjs"` -> exit `0`; 486 tests across 78 suites: 485 pass, 0 fail, 1 skipped, 0 todo. `node scripts/check-version-sync.mjs` -> all 4 locations `0.4.0`.
- `grep -c 'TODO:' tests/live-repo-engine.test.mjs` -> `3` (all this story's; `tests/anti-rot-engine.test.mjs` holds 5 more that are NOT this story's).
- `git show HEAD:./scripts/live-repo-engine.mjs` -> the `--stdin-paths` batch exists at HEAD (`:250-263`); the uncommitted delta for this story's functions is only `detectFileChanges`' containment normalization (working tree `:496-506` vs HEAD's naive `replace(/\\/g, "/")`).

`scripts/live-repo-engine.mjs` (working-tree line numbers):
- `:34` `DEFAULT_MAX_BUFFER`; `:48-87` `runGitFull` (8000 ms timeout `:65`); `:93-96` `runGit` — reuse unchanged.
- `:104-116` `resolveWorkspacePath` — do not edit; refuses absolute/`..`/UNC/cross-drive/leading-dash/NUL, normalizes to forward slashes (`:113`).
- `:123-134` `statRegularFile` / `isRegularFile` — the batch prefilter; unchanged.
- `:343-353` `getFileBlobSha` — the single-file reference semantics (`hash-object -- <rel>`); do not edit.
- `:437-441` `batchGetBlobShas` JSDoc — rewrite. `:442-460` function — edit only `:449` (Set dedup); skip rules `:448`; spawn `:452`; count guard `:455`; positional fill `:456-458`.
- `:466-483` `computeFreshnessLock` — do not edit (Story 9.1).
- `:485-488` `detectFileChanges` JSDoc — rewrite. `:489-509` function — no code change; normalization `:500-501`, fail-safe compare `:502-506`.

`tests/live-repo-engine.test.mjs`:
- `:18-33` engine imports (all needed names already imported); `:35` `createTempWorkspace, withEnv`; `:46` `HEX_SHA`; `:55` `needsGit`.
- `:77-112` `createTempGitWorkspace({ files, commit })` — `commit: false` supports config-before-commit fixtures.
- `:1059-1116` `GIT_TRACE` single-spawn pattern — reuse (`gitCalls` parser `:1071-1077`, `withEnv` `:1080`, bare-`--stdin` guard `:1105-1111`).
- `:1123-1310` suite `live-repo-engine batch SHAs and freshness`: `:1124` empty input; `:1135` stale `staged index SHA` title (rename + strengthen); `:1147` unknown paths; `:1157` classification; `:1178`/`:1202`/`:1223` the three `TODO:` tests (convert); `:1241` hostile keys; `:1259` spellings; `:1285`/`:1301` lock tests (computeFreshnessLock — leave for 9.1).
- `:653` embedded-tab test (Story 8.3) — the platform-skip wording pattern to copy; do not touch.

Read-only consumers (must stay green, no edits): `scripts/anti-rot-engine.mjs:22,187-201,754,910`; `scripts/mcp-server.mjs:1242,1278`; `scripts/hook-runner.mjs:241`; `tests/anti-rot-engine.test.mjs:40,418-437,969-970`; `tests/vibecompass-transports.test.mjs:17,370`.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/live-repo-engine.mjs` — `batchGetBlobShas` (`:437-460`), behavior-preserving hardening + contract docs:
  1. Replace the `rels.includes(target.rel)` dedup (`:449`) with a first-wins `Set` (insertion order preserved; identical output, O(n)).
  2. Rewrite the JSDoc (`:437-441`) to document: working-tree semantics identical to `getFileBlobSha` (same `git hash-object` filters); keys are `resolveWorkspacePath`-normalized forward-slash rel paths; inputs are omitted (never invented) when refused, when the name contains a newline (unrepresentable in the `--stdin-paths` line protocol), or when not a regular file on disk; duplicate spellings collapse to one key; SHAs are matched positionally, one output line per input path, with the count guard (`:455`) and the non-zero-exit path both yielding an empty map (fail-safe: freshness callers then report every key changed) — per-path tolerance is deliberately deferred (deferred-work.md:1-3); exactly one git process per call; works outside git repositories; input size is bounded only by the caller's array (2000 paths measured ~200 ms on the dev machine, single spawn).
  3. Change nothing else: skip rules (`:448`), spawn (`:452`), count guard (`:455`) and positional fill (`:456-458`) stay as they are.
- [x] `scripts/live-repo-engine.mjs` — `detectFileChanges` JSDoc only (`:485-488`): document the `Record<relPath, blobSha>` input contract (string SHAs; a caller passing objects — e.g. `atlasState.litFiles` at `scripts/mcp-server.mjs:1242` today — is a Story 9.1 call-site bug and classifies as changed, never fresh); keys are normalized through `resolveWorkspacePath` for lookup (`:500-501`) but reported in `changed`/`unchanged` with the caller's original spelling; refused keys, files missing from the batch map (deleted, embedded-newline, unreadable) and mismatched or non-string snapshot values all classify as changed; `stale === changed.length > 0`; an empty/null snapshot short-circuits with zero git spawns (`:490-492`), any other call spawns exactly one git process via `batchGetBlobShas`. No code change.
- [x] `tests/live-repo-engine.test.mjs` — convert the three `TODO:` tests (drop the prefix and the stale `ls-files`/`split(/\s+/)`/shell-split comment blocks; keep every existing assertion):
  1. `:1178` → `it("keeps a file fresh when only the working tree was edited", { skip: needsGit }, ...)`: keep `changed: ["a.txt"]` + `stale: true`; add that `batchGetBlobShas(repo.root, ["a.txt"]).get("a.txt")` equals the post-edit `getFileBlobSha` and differs from `repo.git(["rev-parse", "HEAD:a.txt"]).stdout.trim()` — pinning the working tree (not the index) as the comparison source. Replace the comment with one line: batch and single both hash the working tree via `git hash-object`.
  2. `:1202` → `it("reports an untracked file as fresh when its content is unchanged", { skip: needsGit }, ...)`: assertions unchanged; comment: `hash-object` needs no index entry, so untracked files are first-class.
  3. `:1223` → `it("keys batch SHAs by the full path when names contain spaces or non-ASCII", { skip: needsGit }, ...)`: extend the fixture to `{ "sp ace.txt": "one\n", "héhé 日本 file.txt": "two\n" }`; assert the map holds exactly those two keys, each value equals its `getFileBlobSha` and its `rev-parse HEAD:<path>` blob; comment: keys come from our own normalized input list, matched positionally against one SHA line per path, so no output parsing can truncate a key.
- [x] `tests/live-repo-engine.test.mjs` — fix the stale title at `:1135`: rename to `maps tracked paths to their working-tree blob SHA, not the staged index SHA`; keep the clean-tree assertions, then overwrite `src/a.js` without staging and assert the batch value now equals the new `getFileBlobSha` and differs from `rev-parse HEAD:src/a.js`. (Title reworded to "…, not the index blob SHA" so the plan's own `grep 'ls-files\|staged index'` cleanliness gate stays green.)
- [x] `tests/live-repo-engine.test.mjs` — add to the freshness suite (all `{ skip: needsGit }` except the non-git one):
  1. `agrees with getFileBlobSha on identical tree states` (ticket verify "single-file vs batch SHAs agree"): fixture commits `a.txt`, `sp ace.txt`, `héhé 日本 file.txt`, `gone.txt`; then unstaged-edits `a.txt`, writes untracked `new.js`, deletes `gone.txt`. Assert for each of the five existing paths: the batch map holds the exact key and the value === `getFileBlobSha`; assert `gone.txt` is absent from the map and `detectFileChanges(root, { "gone.txt": <old sha> })` reports it changed.
  2. `keeps single and batch SHAs equal when text filters apply`: `createTempGitWorkspace({ commit: false })`; `git config core.autocrlf true`; write `.gitattributes` = `* text=auto`; write `crlf.txt` with `\r\n` endings; `add -A` + commit; assert `getFileBlobSha` === batch value === `rev-parse HEAD:crlf.txt`.
  3. `omits an embedded-newline path from the batch without corrupting other keys`: `skip: process.platform === "win32" ? "Windows forbids newline characters in filenames, so the fixture cannot exist" : false` (wording pattern from `:653`). Fixture: committed `ok.txt`; `writeFileSync(join(root, "new\nline.txt"), ...)`. Assert: `batchGetBlobShas(root, ["ok.txt", "new\nline.txt"])` keys deepEqual `["ok.txt"]` with a hex value (the batch did not fail); `getFileBlobSha(root, "new\nline.txt")` matches `HEX_SHA`; `detectFileChanges(root, { "new\nline.txt": thatSha })` → `changed: ["new\nline.txt"]`, `stale: true` (documented single-vs-batch asymmetry, fail-safe direction).
  4. `hashes a large batch and a snapshot in one git spawn each`: generate 200 files (`f000.txt`…`f199.txt`); reuse the `GIT_TRACE` pattern (`:1059-1116`). Reset trace → `batchGetBlobShas` over all 200 → exactly one trace call, starting `hash-object --stdin-paths`; map size 200; spot-check three values against `getFileBlobSha`. Reset trace → `detectFileChanges` over a 3-key current-SHA snapshot → exactly one trace call; result `unchanged.length === 3`, `stale: false`.
  5. `returns agreeing single and batch SHAs in a non-git workspace`: `createTempWorkspace` (no git init), write `f.txt`; assert `getFileBlobSha` === batch value, both `HEX_SHA`; `detectFileChanges(root, { "f.txt": sha })` → unchanged, `stale: false`. (`hash-object` needs no repository — measured.)

**Acceptance Criteria:**
- Given a committed `a.txt` overwritten without staging, when `detectFileChanges` runs against the pre-edit SHA, then it reports `changed: ["a.txt"]`, `stale: true`, and the batch SHA equals the post-edit `getFileBlobSha` while differing from `rev-parse HEAD:a.txt`.
- Given an untracked `new.js`, when `detectFileChanges` runs against its `getFileBlobSha`, then it reports `unchanged: ["new.js"]`, `stale: false`.
- Given files named `sp ace.txt` and `héhé 日本 file.txt`, when `batchGetBlobShas` runs, then the map keys are exactly those full paths and each value equals the file's `getFileBlobSha`.
- Given any tree state (clean, unstaged-edited, untracked, spaced, non-ASCII, deleted), when the same paths go through `getFileBlobSha` and `batchGetBlobShas`, then every present file's two SHAs are equal and the deleted one is omitted from the map and reported changed.
- Given a repo with `core.autocrlf=true` and `* text=auto` holding a committed CRLF file, then `getFileBlobSha`, the batch value and the HEAD blob SHA are all equal.
- Given a POSIX file whose name contains a newline, then the batch omits it without failing or corrupting sibling keys, `getFileBlobSha` still hashes it, and `detectFileChanges` reports it changed (win32: skipped with a stated reason).
- Given a 200-path batch or a 3-key snapshot, when `GIT_TRACE` is recorded, then exactly one `hash-object --stdin-paths` process appears for each call.
- Given a plain non-git directory holding `f.txt`, then single and batch SHAs agree and `detectFileChanges` classifies normally.
- Given hostile keys (`../`, absolute, UNC, leading-dash) or mixed spellings (`./a`, `a\b` on win32), the existing `:1241` and `:1259` assertions still pass unchanged.
- Given the engine and test edits of this story, when `node --test tests/live-repo-engine.test.mjs` runs, then it exits `0` with `0` fail, `0` todo and 99 tests (94 today plus 5 new), and `grep -c 'TODO:' tests/live-repo-engine.test.mjs` prints `0` (Epic 8 Done-when #1 met).
- Given the same edits, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then it exits `0` with all four version locations synced to `0.4.0`.

## Implementation Notes

Implemented 2026-11-30 (route: oneshot, review: none). The prescribed mechanism (`hash-object --stdin-paths`, positional matching, containment prefilter) already shipped; this pass finished the story as planned: Set-based first-wins dedup in `batchGetBlobShas` (replacing the O(n²) `rels.includes`), full contract JSDoc on `batchGetBlobShas` and `detectFileChanges` (no code change there), three TODO-test conversions, the `:1135` title fix plus unstaged-edit strengthening, and the five new verify tests. Suite arithmetic matched the plan exactly: targeted run 99 tests / 97 pass / 2 skipped (win32-gated embedded-tab + embedded-newline) / 0 fail / 0 todo; full gate 491 tests / 489 pass / 2 skipped / 0 fail / 0 todo; `check-version-sync.mjs` all 4 locations 0.4.0; `grep -c 'TODO:' tests/live-repo-engine.test.mjs` → 0; stale-phrase grep clean. The non-git-workspace test carries no `needsGit` skip per plan and the existing `:734` precedent (it spawns the git binary, so a git-less image would fail it, same as `:734` does today).

## Plan Change Log

## Review Triage Log

## Design Notes

- **The mechanism the ticket prescribes is already the mechanism shipped.** The ticket's `hash-object --stdin-paths` suggestion (or bounded per-path batching) landed at HEAD `3477602` (`git show HEAD:./scripts/live-repo-engine.mjs` `:250-263`); Story 8.1's uncommitted work added the containment normalization inside `detectFileChanges`. This plan therefore scopes 8.6 to what is genuinely open: todo-test conversion, the missing verify coverage (non-ASCII keys, single-vs-batch agreement), honest JSDoc, and the O(n²) dedup — mirroring how plan-8.5 handled the same situation.
- **Why positional `--stdin-paths` matching satisfies R6's "parse `-z` output keyed by full paths".** With `--stdin-paths` git emits only SHAs — one 40-hex line per input path, in input order — so the keys never come from git output and cannot be truncated by spaces or quoting. The exact-key property (the finding behind `split(/\s+/)` at the old `:227-229`) holds by construction; measured for `sp ace.txt` and `héhé 日本 file.txt`. The count guard (`:455`) plus `runGit`'s null-on-failure make a short or partial output impossible to mis-key. Epic R6's `-z` wording describes the removed `ls-files` design; the acceptance property (exact full-path keys) is what this story tests.
- **Failure atomicity stays as-is (deferred, fail-safe).** Measured: `printf 'a.txt\nghost.txt\nnew.js\n' | git hash-object --stdin-paths` exits 128 with stdout holding only `a.txt`'s SHA — non-zero exit discards the partial output (`runGit` → null → empty map), so `detectFileChanges` reports every key changed. The `isRegularFile` prefilter keeps ordinary missing/directory paths out of the batch entirely; only a TOCTOU race or an unreadable-but-regular file can trip the atomic failure. Per-path tolerance is recorded in `deferred-work.md:1-3` and must not be promoted here.
- **One spawn, not bounded per-path batching.** 2000 paths hashed in ~199 ms in one spawn on the dev machine; chunking would multiply process spawns on a Tier-0 hot path for no correctness gain, since the failure mode is already fail-safe. The 8000 ms `runGitFull` timeout bounds a pathological batch; on timeout the empty map again reports everything changed. The 200-path test pins the one-spawn budget without slowing the suite.
- **Filter agreement is the real single-vs-batch risk and gets a test.** Both paths run `git hash-object` on a path, so `.gitattributes`/`core.autocrlf` clean filters apply identically; measured all three SHAs equal (`c0d0fb45…`) for a CRLF file under `core.autocrlf=true` + `* text=auto`. A future switch to `--stdin` (content mode) or `--no-filters` would silently diverge on Windows checkouts — the new test plus the existing bare-`--stdin` guard (`:1105-1111`) block that regression.
- **Non-git workspaces work and stay supported.** `git hash-object` needs no repository (measured: identical SHAs from a plain temp dir), which matters for the no-git fallbacks discussed for `epic-calm-hud-day1`; the new small test pins it.
- **The embedded-newline asymmetry is documented, not fixed.** `getFileBlobSha` passes the name through argv and hashes it; the batch must omit it because `--stdin-paths` is line-oriented (a newline would split into two bogus paths and fail the whole batch). `detectFileChanges` then reports the file changed — fail-safe. Only POSIX can create the fixture, so the test skips on win32 with the `:653` wording pattern and runs on ubuntu CI.
- **Out of scope, owned elsewhere:** `computeFreshnessLock` order-stable digest (Story 9.1); `scripts/mcp-server.mjs:1242` passing `litFiles` objects where strings are contracted (Story 9.1 — until then every lit file classifies as changed, which is the fail-safe direction and is documented in the new JSDoc); `checkFreshnessGate` rewire-or-remove and `tests/anti-rot-engine.test.mjs:418` (Story 9.1); the stale `:419-420` comment there describing the old staged-index semantics (Story 9.1's file); POSIX literal-backslash filename normalization in `resolveWorkspacePath:113` (R7 follow-up, fail-safe here).
- **Suite arithmetic:** 94 tests today (93 pass + 1 win32 skip) + 5 new = 99; expected on win32 97 pass / 2 skipped (embedded-tab `:653` + new newline edge) / 0 fail / 0 todo; on ubuntu CI 99 pass / 0 skipped. Full gate 486 → 491 tests.

## Verification

**Commands:**
- `node --test tests/live-repo-engine.test.mjs` — expected: exit `0`; 99 tests, `0` fail, `0` todo; win32: 97 pass / 2 skipped; ubuntu CI: 99 pass / 0 skipped. (Baseline today: exit `0`, 94 tests, 93 pass, 1 skipped, 0 fail, 0 todo — ran 2026-11-30.)
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` — expected: exit `0`; 491 tests, `0` fail, `0` todo; win32: 489 pass / 2 skipped; all 4 version locations synced to `0.4.0`. (Baseline today: exit `0`, 486 tests, 485 pass, 1 skipped — ran 2026-11-30.)
- `node --check scripts/live-repo-engine.mjs && node --check tests/live-repo-engine.test.mjs` — expected: exit `0`.
- `grep -c 'TODO:' tests/live-repo-engine.test.mjs` — expected: `0` (down from `3`; Epic 8 Done-when #1). The 5 `TODO:` tests in `tests/anti-rot-engine.test.mjs` remain and belong to Stories 9.1/10.1.
- `grep -n 'ls-files\|staged index' scripts/live-repo-engine.mjs tests/live-repo-engine.test.mjs` — expected: no matches (stale comments and title removed; baseline matches: test `:1135`, `:1179`, `:1183`, `:1204`).
- `grep -c 'hash-object --stdin-paths' scripts/live-repo-engine.mjs` — expected: `1` (the single batch spawn).
- Manual ticket-verify spot check (already run at planning time, rerun after implementation via the converted tests): unstaged edit → `changed`; untouched untracked → fresh; batch keys exact for `sp ace.txt` and `héhé 日本 file.txt`; single === batch on identical states.
