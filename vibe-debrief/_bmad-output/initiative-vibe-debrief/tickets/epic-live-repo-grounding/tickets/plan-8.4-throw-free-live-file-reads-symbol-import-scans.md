---
title: 'Throw-free live file reads & symbol/import scans'
type: bugfix
ticket: 4
created: '2026-11-30'
status: done
baseline_revision: '3477602'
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

**Problem:** Story 8.4 (`R4`) is only partially repaired at baseline. Prior commit `42dda18` already added `isRegularFile` (`statSync().isFile()`) and `try/catch` to `readLiveFile`, removed the dead `hash-object --stdin` spawn from `readLiveFile` and `computeFreshnessLock`, hoisted `let m;` in `extractFileSymbols`, and switched `scanImportGraph` candidate checks to `isRegularFile`. Five concrete gaps remain:

1. `readLiveFile` (`scripts/live-repo-engine.mjs:351-363`) calls `readFileSync(target.abs, "utf8")` unconditionally — there is **no size cap** (large files load unbounded strings into memory) and **no binary (NUL-byte) detection** (binary files such as `blob.dat` at `tests/live-repo-engine.test.mjs:920` still undergo forced UTF-8 decoding into replacement-character strings instead of returning `content: null`).
2. `extractFileSymbols` (`:582`) and `scanImportGraph` (`:777`) call `readLiveFile(workspaceRoot, relPath)` without disabling SHA hashing, spawning an unused `git hash-object -- <rel>` subprocess for every scanned file and discarding `blobSha`.
3. `scanImportGraph` (`:741-814`) calls `resolve(workspaceRoot)` before checking `typeof workspaceRoot === "string" && workspaceRoot !== ""` (throwing `TypeError` on invalid roots), does not guard `options === null` or non-array `filePaths`, has **no per-file `try/catch`** in its scan loop (`:770-811`), drops dead `specRe` (`:765`) unused, and joins `relResolved + ext` (`:800`) directly — when `relResolved === ""` (e.g., `import "."` from a root file), `"" + "/index.js"` becomes `"/index.js"`, which `resolve(root, "/index.js")` resolves against filesystem root `/` instead of `<root>/index.js`.
4. `extractFileSymbols` (`:581-658`) has no outer `try/catch` or `options` guard, and records raw `relPath` instead of normalized `target.rel` in `imports[].source` (`:615`, `:642`).
5. `tests/live-repo-engine.test.mjs` still retains four `TODO:`-named tests owned by Story 8.4 (`:931`, `:1415`, `:1445`, `:1636`), lacks a `content === null` assertion on the binary test (`:916-929`), lacks oversized-file tests, lacks mixed-bad-input resilience and empty-dir non-match tests for `scanImportGraph`, and lacks a **process-count assertion** proving zero `--stdin` git spawns remain and unused SHA reads are dropped.

**Approach:** Harden `readLiveFile(workspaceRoot, relPath, options = {})` to stat once (`statSync`), enforce an explicit `DEFAULT_MAX_FILE_BYTES` (`1024 * 1024` = 1 MiB, lowerable via `options.maxBytes`), read raw bytes (`Buffer`) and reject NUL-byte buffers (`buf.includes(0)`) with `content: null` instead of forced UTF-8 decode, and honor `options.includeSha` (default `true`). Update `extractFileSymbols` and `scanImportGraph` to pass `{ includeSha: false }`, guard bad inputs and per-file exceptions, and route `scanImportGraph` index-candidate resolution through `resolveWorkspacePath`. Convert the four `TODO:` tests and add binary/oversized/unreadable/directory-import/process-count coverage using `GIT_TRACE`.

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; never add `package.json`).
- Keep `scripts/live-repo-engine.mjs` pure on stdio (no `stdin` reads, no `stdout`/`stderr` writes).
- Git runs only via `spawnSync` argument vectors (`runGitFull` / `runGit`); never introduce shell strings or `hash-object --stdin`.
- Preserve `readLiveFile`'s 3-property contract shape `{ content: string | null, blobSha: string | null, exists: boolean }`:
  - Missing, escaped/refused, invalid-root, directory, broken-symlink, or unreadable (`EACCES`/`EPERM`) inputs return `{ content: null, blobSha: null, exists: false }` with 0 git spawns.
  - Existing regular files that are binary (contain `0x00`) or oversized (`size > maxBytes`) return `{ content: null, blobSha: includeSha ? (sha || null) : null, exists: true }` without UTF-8 decoding.
  - Callers may lower `options.maxBytes` (positive safe integer), never raise it above `DEFAULT_MAX_FILE_BYTES`.
- Preserve `extractFileSymbols`'s `{ exports: [], imports: [], functions: [], classes: [] }` and `scanImportGraph`'s `{ adjacency: Map, reverseEdges: Map }` contract shapes.

**Never:**
- Never alter `getGitStatus`, `parsePorcelain`, `getGitDiff`, `deriveRepoStructure`, `buildChangeTimeline`, `batchGetBlobShas`, `detectFileChanges`, or the five `TODO:`-named tests owned by Stories 8.5–8.6 (`tests/live-repo-engine.test.mjs:1009`, `:1033`, `:1054`, `:1178`, `:1221`).
- Never weaken or delete pre-existing passing assertions. (Note: `:916-929` checks `result.exists === true` on `blob.dat`; keep that assertion and add `assert.equal(result.content, null)`.)
- No new MCP tools, UI changes, `tickets.toml` edits, or planning-doc edits during implementation.
- No `chmod` test assertion that fails on Windows/root: gate `chmodSync(p, 0o000)` `EACCES` checks cleanly on POSIX non-root while running directory, missing, broken-symlink, binary, and oversized checks on all platforms.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Regular UTF-8 file | `readLiveFile(root, "notes.md")` | `{ content: "# Notes\n", blobSha: <40-hex or null>, exists: true }` | Spawns at most 1 git process (`hash-object -- notes.md`), 0 `--stdin` |
| Regular file with `includeSha: false` | `readLiveFile(root, "notes.md", { includeSha: false })` | `{ content: "# Notes\n", blobSha: null, exists: true }` | 0 git processes spawned |
| Directory path | `readLiveFile(root, "lib")`; `extractFileSymbols(root, "src")` | `{ content: null, blobSha: null, exists: false }`; `{ exports: [], imports: [], functions: [], classes: [] }` | `statRegularFile` returns `null`; no `EISDIR`, 0 git processes |
| Binary file (NUL byte) | `blob.dat` containing `[0x00, 0x83, 0xff, 0xfe, 0x0d, 0x0a]` or `abc\0def` | `readLiveFile` -> `{ content: null, blobSha: <40-hex or null>, exists: true }`; `extractFileSymbols` -> empty shape; `scanImportGraph` skips without matching | `buf.includes(0)` short-circuits before `toString("utf8")`; never throws |
| Oversized file (default & custom cap) | File > `1048576` bytes (or > `options.maxBytes`) | `readLiveFile` -> `{ content: null, blobSha: <40-hex or null>, exists: true }`; `extractFileSymbols` -> empty shape; `scanImportGraph` skips | Size checked from `statSync().size` before `readFileSync`; never decoded into string |
| Invalid `maxBytes` option | `{ maxBytes: 0 }`, `{ maxBytes: -5 }`, `{ maxBytes: NaN }`, `null` | Falls back to `DEFAULT_MAX_FILE_BYTES`; if > default, clamped to `DEFAULT_MAX_FILE_BYTES` | No throw |
| Unreadable file / broken symlink | POSIX `chmod 0o000` (`EACCES`); broken symlink on POSIX/win32 | `readLiveFile` -> `{ content: null, blobSha: null, exists: false }`; `extractFileSymbols` -> empty shape; `scanImportGraph` skips file and keeps scanning siblings | Caught inside `readLiveFile` / per-file `try/catch`; 0 git processes |
| Python & Go source files | `tools/script.py` (`def`, `class`, `import`, `from ... import`); `cmd/main.go` (`func`, receiver `func`) | Extracted `functions`, `classes`, `imports` with normalized `source` | No `ReferenceError`; never throws |
| `scanImportGraph` bare dir import | `src/index.js` imports `'./sub'`; `src/sub/index.js` exists (also `.mjs`, `.ts`, `./` -> `index.js`) | `adjacency.get("src/index.js")` contains `"src/sub/index.js"`, never `"src/sub"` | `isRegularFile` rejects directories; empty `relResolved` normalized inside `root` |
| `scanImportGraph` dir with no index | `src/index.js` imports `'./empty-dir'`; `src/empty-dir/` has no `index.*` | `"src/empty-dir"` is NOT added to `adjacency` or `reverseEdges` | Dropped cleanly |
| `scanImportGraph` mixed bad inputs & invalid root | `filePaths: ["src/index.js", "src", "blob.dat", "big.js", "../escape.js", null]`; or `workspaceRoot: null` | Valid `"src/index.js"` edges still produced; invalid `workspaceRoot` returns empty `{ adjacency: Map(0), reverseEdges: Map(0) }` | Per-file `try/catch`; 0 git processes spawned |
| Process-count verification | `GIT_TRACE` active across `readLiveFile`, `computeFreshnessLock`, `extractFileSymbols`, `scanImportGraph` | `readLiveFile` on regular file = 1 git call (`hash-object --`), 0 `--stdin`; `readLiveFile` on missing/dir = 0; `computeFreshnessLock`, `extractFileSymbols`, `scanImportGraph` = 0 | No dead `--stdin` spawns anywhere |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 (Node `v26.12.1`, git `2.56.0.windows.4`, `win32`) on a working tree carrying Stories 8.1–8.3 uncommitted edits on top of HEAD `3477602`:
- `node --test tests/live-repo-engine.test.mjs` -> 73 tests across 10 suites: 72 pass, 0 fail, 1 skipped (`preserves embedded tabs in paths` on win32), 0 marked `todo`.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> 465 tests across 78 suites: 464 pass, 0 fail, 1 skipped, 0 marked `todo`; all 4 version locations synced to `0.4.0`.
- `grep -c 'TODO:' tests/live-repo-engine.test.mjs` -> `9` (4 owned by Story 8.4; 5 owned by Stories 8.5–8.6).
- `grep -n -- '--stdin' scripts/live-repo-engine.mjs` -> only `--stdin-paths` at `:367` and `:380` (`batchGetBlobShas`); zero standalone `--stdin` occurrences remain.

Note on stale ticket line references: `tickets.toml:45-46` cites older pre-hardening line numbers (`readLiveFile` `:196-208`, `computeFreshnessLock` `:250`, `extractFileSymbols` `:421+`, `scanImportGraph` `:581+`/`:634`, tests `469`/`888`/`919`/`1081`). Verified actual locations at baseline:

- `scripts/live-repo-engine.mjs`
  - `:118-124` `isRegularFile(abs)` — currently discards the `Stats` object (`statSync(abs).isFile()`). Replace/augment with `statRegularFile(abs)` returning `Stats | null` so `readLiveFile` checks `isFile()` and `size` in one `statSync` call.
  - `:345-363` `readLiveFile(workspaceRoot, relPath)` — add `DEFAULT_MAX_FILE_BYTES = 1024 * 1024` and `options = {}` (`maxBytes`, `includeSha = true`); check `stat.size > maxBytes`, read raw `Buffer` (`readFileSync(target.abs)`), check `buf.length > maxBytes || buf.includes(0)` before UTF-8 conversion (`buf.toString("utf8")`), and skip `runGit` when `includeSha === false`. Update JSDoc (`:346-350`) to document binary, oversized, and `options`.
  - `:400-411` `computeFreshnessLock` — already pure JS FNV-1a (0 git spawns); no code change needed.
  - `:581-658` `extractFileSymbols(workspaceRoot, relPath, options = {})` — resolve via `resolveWorkspacePath` so `imports[].source` uses normalized `target.rel`, call `readLiveFile(workspaceRoot, target.rel, { includeSha: false })`, guard `options`, and wrap body in `try/catch` returning `{ exports: [], imports: [], functions: [], classes: [] }`.
  - `:741-814` `scanImportGraph(workspaceRoot, options = {})` — guard `workspaceRoot` before `resolve(workspaceRoot)`, guard `options`/`filePaths`, remove dead `specRe` (`:765`), reset `lastIndex` per file, wrap per-file scan in `try/catch`, pass `{ includeSha: false }` to `readLiveFile`, add `/index.jsx` and `/index.tsx` to `extensions`, and handle `relResolved === ""` via `resolveWorkspacePath(root, candidate)` so `./` never becomes `/index.js`.
- `tests/live-repo-engine.test.mjs`
  - `:916-929` `does not throw when reading a binary file and still reports it exists` — add `assert.equal(result.content, null)` (and verify a NUL byte mid-file also yields `content: null`).
  - `:931-947` `TODO: returns a null-content read instead of throwing on a directory` — convert (drop `TODO:` and stale comment; assert `deepEqual` `{ content: null, blobSha: null, exists: false }`).
  - `:1415-1443` `TODO: extracts Python and Go symbols without throwing` — convert (drop `TODO:` and stale comment).
  - `:1445-1457` `TODO: skips an unreadable path instead of aborting symbol extraction` — convert (drop `TODO:` and stale comment; expand with binary, oversized, broken-symlink, and POSIX `chmod 0o000` cases).
  - `:1636-1657` `TODO: resolves a bare directory import to its index file` — convert (drop `TODO:` and stale comment; add `.mjs`/`.ts`, `./` root index, and empty-dir non-match cases).

## Tasks & Acceptance

**Execution:**
- [ ] `scripts/live-repo-engine.mjs` — Harden `readLiveFile`, `extractFileSymbols`, and `scanImportGraph`:
  1. Add `DEFAULT_MAX_FILE_BYTES = 1024 * 1024` and `statRegularFile(abs)` (keep `isRegularFile(abs)` delegating to `Boolean(statRegularFile(abs))`).
  2. Update `readLiveFile(workspaceRoot, relPath, options = {})`:
     - Validate `target = resolveWorkspacePath(workspaceRoot, relPath)` and `stat = statRegularFile(target.abs)`; return `missing` (`{ content: null, blobSha: null, exists: false }`) if either fails.
     - Normalize `includeSha = options?.includeSha !== false` and `maxBytes` (clamped to `(0, DEFAULT_MAX_FILE_BYTES]` when positive safe integer, else `DEFAULT_MAX_FILE_BYTES`).
     - If `stat.size > maxBytes`, do not call `readFileSync`; compute `blobSha` only if `includeSha` and return `{ content: null, blobSha, exists: true }`.
     - Read `buf = readFileSync(target.abs)` inside `try/catch` (returning `missing` on read error).
     - If `buf.length > maxBytes || buf.includes(0)`, set `content = null`; else `content = buf.toString("utf8")`.
     - Compute `blobSha = includeSha ? (runGit(workspaceRoot, ["hash-object", "--", target.rel]) || null) : null` and return `{ content, blobSha, exists: true }`.
     - Update JSDoc for `readLiveFile`.
  3. Update `extractFileSymbols(workspaceRoot, relPath, options = {})`:
     - Define `empty = () => ({ exports: [], imports: [], functions: [], classes: [] })`.
     - Wrap body in `try/catch` returning `empty()`.
     - Normalize `target = resolveWorkspacePath(workspaceRoot, relPath)`; if `!target`, return `empty()`.
     - Read via `readLiveFile(workspaceRoot, target.rel, { includeSha: false }).content`; if `!content`, return `empty()`.
     - Detect language via `extname(target.rel).toLowerCase()` and emit `source: target.rel` in `imports`.
  4. Update `scanImportGraph(workspaceRoot, options = {})`:
     - Return empty `{ adjacency: new Map(), reverseEdges: new Map() }` immediately if `typeof workspaceRoot !== "string" || workspaceRoot === ""`.
     - Guard `options`: `const opts = options && typeof options === "object" ? options : {};` and if `filePaths !== null && !Array.isArray(filePaths)`, return empty maps.
     - Remove unused `specRe` (`:765`).
     - Inside `for (const filePath of files)`: wrap the iteration in `try { ... } catch { continue; }`; reset `importFromRe.lastIndex = 0` and `requireRe.lastIndex = 0`; call `readLiveFile(root, relPath, { includeSha: false })`.
     - In relative-specifier resolution: include `"/index.jsx"`, `"/index.tsx"` alongside `"/index.js"`, `"/index.mjs"`, `"/index.ts"`; construct `candidate = relResolved ? `${relResolved}${ext}` : ext.replace(/^\//, "")`; skip empty `candidate`; verify `resolvedCandidate = resolveWorkspacePath(root, candidate)` and `isRegularFile(resolvedCandidate.abs)` before `addEdge(relPath, resolvedCandidate.rel)`.

- [ ] `tests/live-repo-engine.test.mjs` — Convert Story 8.4's 4 `TODO:` tests and close remaining R4 test gaps:
  1. Strengthen `:916-929` (`does not throw when reading a binary file and still reports it exists`) to assert `result.content === null` (plus a second test for mid-file NUL bytes returning `{ content: null, exists: true }` without forced UTF-8 decode).
  2. Convert `:931-947` to `"returns { content: null, blobSha: null, exists: false } without throwing on a directory"`, asserting `deepEqual`.
  3. Add tests under `"live-repo-engine blob SHAs and file reads"` for:
     - Oversized file (`> 1024 * 1024` bytes default cap, and custom `{ maxBytes: 32 }` cap) returning `{ content: null, exists: true }` without throwing.
     - Unreadable input: broken symlink (all platforms where symlink creation succeeds) and `chmodSync(file, 0o000)` on POSIX non-root (`process.platform !== "win32" && process.getuid?.() !== 0`), asserting `{ content: null, blobSha: null, exists: false }` without throwing.
     - `GIT_TRACE` process-count test (`{ skip: needsGit }`): `readLiveFile(ws, "a.txt")` spawns exactly `1` git process (`hash-object --`) and `0` `--stdin` spawns; `readLiveFile(ws, "a.txt", { includeSha: false })`, `readLiveFile(ws, "dir")`, `readLiveFile(ws, "missing.txt")`, `computeFreshnessLock`, `extractFileSymbols`, and `scanImportGraph` each spawn `0` git processes.
  4. Convert `:1415-1443` to `"extracts Python and Go symbols without throwing"` and `:1445-1457` to `"skips unreadable, directory, binary and oversized paths without aborting symbol extraction"` (testing directory, binary, oversized, and invalid `workspaceRoot`).
  5. Convert `:1636-1657` to `"resolves a bare directory import to its index file"` and add tests under `"live-repo-engine scanImportGraph"` for:
     - Resolving `./sub` -> `src/sub/index.mjs` / `src/sub/index.ts`, `./` -> `index.js` (never `/index.js`), and ignoring an empty directory with no `index.*` file (never matching the directory itself).
     - Resilient mixed scan: `filePaths` containing a directory, binary file, oversized file, missing file, escaping path, `null`, and a valid JS file does not throw and records edges for the valid JS file.
     - Invalid `workspaceRoot` / `null` options / non-array `filePaths` returning empty maps without throwing.

**Acceptance Criteria:**
- Given any directory, binary, oversized (`> 1 MiB` or `> maxBytes`), broken-symlink, or unreadable input, when `readLiveFile`, `extractFileSymbols`, or `scanImportGraph` runs, then none throws and each returns its contract-shaped result (`content: null` for binary/oversized/directory/unreadable).
- Given a `GIT_TRACE` log over `readLiveFile`, `computeFreshnessLock`, `extractFileSymbols`, and `scanImportGraph`, then `readLiveFile` on a regular file spawns at most `1` git process (`hash-object --`), `0` `--stdin` spawns occur anywhere, and `scanImportGraph` / `extractFileSymbols` / `computeFreshnessLock` spawn `0` git processes.
- Given `./sub` with `src/sub/index.js`, when `scanImportGraph` runs, then `adjacency.get("src/index.js")` resolves to `["src/sub/index.js"]`, and a directory without an index file never enters `adjacency`.
- Given `node --test tests/live-repo-engine.test.mjs`, then it exits `0` with `0` fail, `0` marked `todo`, and `grep -c 'TODO:' tests/live-repo-engine.test.mjs` drops from `9` to `5` (only Stories 8.5–8.6 retain `TODO:` tests).
- Given `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`, then the full suite exits `0` with all version locations synced to `0.4.0`.

## Implementation Notes

- Built 2026-11-30 on win32 (Node v26.12.1, git 2.56.0.windows.4). Engine edits: `statRegularFile` beside `isRegularFile`; `readLiveFile` gained `DEFAULT_MAX_FILE_BYTES`/`normalizeMaxBytes`, a pre-read `stat.size` check, raw-buffer read with `buf.includes(0)` binary rejection, and `options.includeSha`; `extractFileSymbols` now resolves through `resolveWorkspacePath`, passes `includeSha: false`, emits `source: target.rel`, and wraps its body in `try/catch`; `scanImportGraph` guards root/options/filePaths before `resolve`, removed the dead `specRe`, resets both regex `lastIndex` per file, wraps each file in `try/catch`, reads with `includeSha: false`, adds `/index.jsx` and `/index.tsx`, and resolves bare directory imports (including `./` -> `index.js`) through `resolveWorkspacePath` + `isRegularFile` so a directory can never be an edge.
- Tests: converted the four Story 8.4 `TODO:` tests, strengthened the binary test with `content === null`, and added mid-file-NUL, regular-read/`includeSha`/`null` options, default+custom+clamped `maxBytes`, invalid `maxBytes`, broken symlink, POSIX `chmod 0o000`, `GIT_TRACE` process-count, Python/Go `source`, directory/binary/oversized/invalid-root symbol extraction, directory-index extension, empty-directory non-match, mixed-bad-input, and invalid-root/options/filePaths scan tests.
- Verification actually run: `node --test tests/live-repo-engine.test.mjs` -> exit 0, 83 tests, 82 pass, 0 fail, 1 skipped (pre-existing win32 tab-path skip), 0 todo; the new `GIT_TRACE` test ran (not skipped) and asserts 1 `hash-object -- a.txt` spawn per read, 0 spawns for `includeSha:false`/directory/missing/`computeFreshnessLock`/`extractFileSymbols`/`scanImportGraph`, and 0 `--stdin` calls anywhere. Full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> 475 tests, 474 pass, 0 fail, 1 skipped, 0 todo, all 4 version locations synced to 0.4.0. `node --check` both files -> exit 0. `grep -c 'TODO:'` -> 5. `grep -nE -- '--stdin([^-\w]|$)'` -> no matches (only `--stdin-paths` in `batchGetBlobShas`).
- **Deviation — `null` options:** `scanImportGraph(root, null)` is treated as default options (`{}`), so it scans the repo structure as `scanImportGraph(root)` does; only an invalid `workspaceRoot` or a non-array, non-null `filePaths` returns empty maps. The plan's task bullet grouped "null options" with empty-map cases, which contradicts its own step 4 guard (`const opts = options && typeof options === "object" ? options : {}`); the step-4 semantics won, and the test asserts non-throwing Map-shaped output rather than emptiness.
- **Deviation — `maxFiles`:** a non-positive or non-integer `maxFiles` falls back to the documented `200` default instead of reaching `Array.prototype.slice` (which would treat `NaN`/`0` as no files). No observable change for valid callers.
- **Not performed:** no commit was created; Stories 8.1–8.4 remain uncommitted in the shared working tree, matching the pre-existing session state. The POSIX `chmod 0o000` case is a no-op on this win32 run (early return) and will execute on Linux CI.

## Plan Change Log

## Review Triage Log

## Design Notes

- **Why keep `{ content, blobSha, exists }` without extra flags:** `tests/live-repo-engine.test.mjs:736`, `:770`, `:900` assert exact 3-key `deepEqual` on `{ content: null, blobSha: null, exists: false }`, and `:925` asserts `exists === true` on `blob.dat`. Returning `{ content: null, blobSha, exists: true }` for binary/oversized regular files preserves the documented 3-key contract while ensuring `extractFileSymbols` (`if (!content)`) and `scanImportGraph` (`if (!exists || !content)`) skip them automatically.
- **Why `DEFAULT_MAX_FILE_BYTES = 1024 * 1024` (1 MiB):** Large enough for any normal source file in symbol/import scans, small enough to prevent unbounded UTF-8 string allocations and regex catastrophic backtracking on multi-megabyte assets or bundles.
- **Why `buf.includes(0)` instead of partial-chunk probing:** `Buffer.prototype.includes(0)` uses native `memchr` on a buffer already bounded to `<= 1 MiB` (~0.05 ms), catching NUL bytes anywhere in the file rather than only the first few kilobytes.
- **Why `GIT_TRACE` for the process-count assertion:** `runGitFull` spawns `gitPath()` directly via `spawnSync` (`shell: false`), which cannot invoke `.cmd` wrappers on Windows without `shell: true` and cannot be intercepted via ESM `child_process` monkey-patching. Setting `GIT_TRACE=<temp-log>` via `withEnv` records every `trace: built-in: git <cmd>` invocation deterministically on both Windows and POSIX.
- **Why `includeSha: false` for symbol/import scans:** Neither `extractFileSymbols` nor `scanImportGraph` reads `blobSha`; skipping `git hash-object` in those two callers eliminates N subprocess spawns per scan while keeping `readLiveFile`'s default `includeSha: true` contract intact for direct callers.

## Verification

**Commands:**
- `node --test tests/live-repo-engine.test.mjs` — expected: exit `0`; `0` fail, `0` todo; all converted Story 8.4 tests plus binary/oversized/unreadable/directory-import/`GIT_TRACE` process-count tests pass.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` — expected: exit `0`; `0` fail, `0` todo; all 4 version locations synced to `0.4.0`.
- `node --check scripts/live-repo-engine.mjs && node --check tests/live-repo-engine.test.mjs` — expected: exit `0`.
- `grep -c 'TODO:' tests/live-repo-engine.test.mjs` — expected: `5` (down from `9`; remaining 5 belong to Stories 8.5–8.6).
- `grep -nE -- '--stdin([^-\w]|$)' scripts/live-repo-engine.mjs` — expected: no matches (only `--stdin-paths` in `batchGetBlobShas` exists).
