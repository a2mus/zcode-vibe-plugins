---
title: 'Argument-vector git execution & engine-side path containment'
type: feature
ticket: 1
created: '2026-11-30'
status: done
route: full
route_source: queue
review: none
risk: high
covers: [R1, R7]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-live-repo-grounding/epic-live-repo-grounding.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-live-repo-grounding/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md'
  - '_bmad-output/initiative-vibe-debrief/deferred-work.md'
---

# Plan: Story 8.1 — Argument-Vector Git Execution & Engine-Side Path Containment

## Intent & Baseline Reconciliation

Complete and verify Story 8.1 (`epic-live-repo-grounding` entry `1`, covering `R1` and `R7` from `FR-6`, `FR-7`, `FR-9`, `RULE-1`, `C2`):
1. Ensure all git subprocess execution in `scripts/live-repo-engine.mjs` uses shell-free `spawnSync` argument vectors with explicit `maxBuffer` and distinguishable failure metadata.
2. Ensure engine-side workspace containment (`resolveWorkspacePath`) normalizes relative paths to forward slashes, rejects escapes (`..`, absolute, cross-drive, UNC, NUL, leading-dash), uses `--` separators on `git hash-object`, and is consistently enforced across every path-taking export.
3. Ensure `tests/debrief-engine.test.mjs` (`zero-dependency engine guarantees`) ignores fixture strings while failing on genuine external imports, and `tests/live-repo-engine.test.mjs` explicitly verifies all Story 8.1 acceptance edge cases (`'sp ace & x.txt'`, cross-drive, UNC, leading-dash, `extractFileSymbols` containment).

### Observed Pre-Plan Baseline (2026-11-30)

Prior commits `1581348` and `42dda18` (`_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md`) already committed `tests/live-repo-engine.test.mjs`, `tests/anti-rot-engine.test.mjs`, and `tests/vibecompass-transports.test.mjs` and resolved several defects originally listed in the 2026-11-29 slice:
- `node --test tests/live-repo-engine.test.mjs` -> `54` tests across `10` suites, `54` pass, `0` fail, `0` todo.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> `445` tests across `78` suites, `445` pass, `0` fail, `0` todo (including `anti-rot-engine.test.mjs:165`); all `4` version locations synced to `0.4.0`.
- `node --check scripts/*.mjs` -> exits `0`.
- `scripts/live-repo-engine.mjs` already replaced `execSync` with `spawnSync` (`runGitFull` at `:35-55`, `runGit` at `:61-64`), added `resolveWorkspacePath` (`:72-83`), and passed `--` to `hash-object` (`:224, :244`).
- `tests/debrief-engine.test.mjs:2816` already narrowed the guard regex to `/^[ \t]*(?:(?:import|export)\b[^;\n]*?|\}[ \t]*)\bfrom\s+["']([^"']+)["']/gm`.

### Remaining Story 8.1 Gaps to Close

1. **Stale JSDoc & indistinguishable spawn errors (`scripts/live-repo-engine.mjs:23-55`)**:
   - Line `:25` still states `` `execSync` uses the shell so shell-builtin resolution applies. ``
   - `runGitFull` (`:46-54`) drops `result.error` and `result.signal`, and only checks `result.status === 0`. `ENOBUFS` (`maxBuffer`), `ENOENT`, and `ETIMEDOUT` cannot be distinguished from generic failures or clean non-zero exits (needed for `R1` and downstream Story 8.2).
2. **Incomplete containment normalization in sibling path-taking exports (`scripts/live-repo-engine.mjs:72-83, 300-316, 620-687`)**:
   - `resolveWorkspacePath(workspaceRoot, relPath)` (`:76`) calls `resolve(workspaceRoot)` without guarding `typeof workspaceRoot !== "string" || !workspaceRoot`, throwing `TypeError` on invalid root args.
   - `detectFileChanges` (`:308`) looks up `currentShas.get(String(relPath).replace(/\\/g, "/"))` instead of `resolveWorkspacePath(workspaceRoot, relPath)?.rel`, causing `"./a.txt"` to mismatch `batchGetBlobShas`'s `"a.txt"` key.
   - `scanImportGraph` (`:649-684`) passes raw `relPath` from `options.filePaths` into `addEdge(relPath, candidate)` instead of `target.rel` normalized via `resolveWorkspacePath`, allowing unnormalized keys (`"src\\index.js"`, `"./src/index.js"`) in `adjacency`/`reverseEdges`.
3. **Missing Story 8.1 verification tests (`tests/live-repo-engine.test.mjs`, `tests/debrief-engine.test.mjs`)**:
   - `tests/live-repo-engine.test.mjs:402-412` tests `'sp ace.txt'` but not `'sp ace & x.txt'` (required by Epic 8 Done-When #3 and Story 8.1 `verify` to prove `&` shell metacharacters are safe).
   - `tests/live-repo-engine.test.mjs:379-391` (`-dash.txt`) allows `sha === null || HEX_SHA.test(sha)` instead of asserting strict refusal (`null` / `exists: false` / empty symbols).
   - `tests/live-repo-engine.test.mjs:414-436` tests `../outside-secret.txt` and an absolute path on `getFileBlobSha`/`readLiveFile`, but lacks tests for cross-drive (`D:outside.txt`), UNC (`\\\\server\\share\\file.txt`, `//server/share/file.txt`), and `extractFileSymbols` / `batchGetBlobShas` / `scanImportGraph` containment refusal.
   - `tests/debrief-engine.test.mjs:2810-2828` has no automated positive/negative unit test proving fixture strings pass while a real `import x from 'left-pad'` (or side-effect `import 'left-pad'`) fails the guard.

## Boundaries & Constraints

- **Always:**
  - Zero external dependencies (`node:*` built-ins only; never add `package.json` or `node_modules`).
  - Keep `scripts/live-repo-engine.mjs` pure on stdio (no `stdin` reads, no `stdout`/`stderr` writes).
  - Execute git strictly via `spawnSync(gitPath(), args, { ..., windowsHide: true, maxBuffer: 64 * 1024 * 1024 })` with `shell: false` (default).
  - Preserve lexical containment scope per `deferred-work.md:2-4` (symlink `realpathSync` containment is tracked separately in `deferred-work.md`, not silently expanded here unless explicitly promoted).
- **Never:**
  - Re-introduce `execSync` or shell-joined command strings anywhere in `scripts/`.
  - Weakening or deleting existing passing tests in `tests/*.test.mjs`.
  - Hand-editing `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json`.

## I/O & Edge-Case Matrix

| Scenario | Input | Expected Output | Error Handling |
|---|---|---|---|
| Space + shell metacharacter filename | `getFileBlobSha(ws, "sp ace & x.txt")`, `readLiveFile(ws, "sp ace & x.txt")` | Exact 40-hex SHA matching `git hash-object -- 'sp ace & x.txt'` | No shell interpretation; `&` treated as literal char |
| Path traversal (`..`) | `"../secret.txt"`, `"a/../../secret.txt"`, `"..\\secret.txt"` | `getFileBlobSha` -> `null`; `readLiveFile` -> `{ content: null, blobSha: null, exists: false }`; `extractFileSymbols` -> empty `{ exports: [], imports: [], functions: [], classes: [] }` | Refused in `resolveWorkspacePath` before FS/git calls |
| Legitimate dot-prefixed filename | `"..foo.txt"`, `"src/..bar.js"` | Allowed & resolved inside workspace | Not confused with `..` traversal |
| Absolute, cross-drive, UNC paths | `"/etc/passwd"`, `"C:\\x.txt"`, `"D:x.txt"`, `"\\\\srv\\share\\x.txt"`, `"//srv/share/x.txt"` | `resolveWorkspacePath` -> `null`; path-taking exports refuse safely | No disk probe or git spawn |
| Leading-dash path / option injection | `"-dash.txt"`, `"./-dash.txt"`, `"--output=injected.txt"` | `resolveWorkspacePath` -> `null`; no file created on disk | Refused before `spawnSync`; `--` still passed to `hash-object` |
| Relative `./` or backslash input | `"./src/a.js"`, `"src\\a.js"` | Normalized to `"src/a.js"` across `resolveWorkspacePath`, `detectFileChanges`, `scanImportGraph` | Consistent Map keys |
| Invalid `workspaceRoot` | `null`, `""`, `undefined` | `resolveWorkspacePath` -> `null` (no throw) | Defensive type guard |
| Git spawn failure (`ENOENT` / `ENOBUFS` / `ETIMEDOUT`) | Missing `GIT_PATH` or oversized output | `runGitFull` returns `{ ok: false, stdout, stderr, status, errorCode, signal }`; `runGit` returns `null` | Never throws; `errorCode` distinguishes spawn/buffer failure from exit code |
| Zero-dependency guard vs fixtures | Fixture strings (`"import express from 'express';"`), real `import x from 'left-pad'`, multi-line `} from 'left-pad'`, side-effect `import 'left-pad'` | Fixture strings ignored; genuine external imports flagged | Fails test if external specifier is imported in `tests/*.mjs` |

## Code Map

- `scripts/live-repo-engine.mjs`:
  - `:23-29` (`gitPath`) — fix stale `execSync` JSDoc comment.
  - `:35-64` (`runGitFull`, `runGit`) — check `!result.error && result.status === 0` and include `errorCode: result.error?.code || null`, `signal: result.signal || null`.
  - `:72-83` (`resolveWorkspacePath`) — add `typeof workspaceRoot !== "string" || !workspaceRoot` guard.
  - `:300-316` (`detectFileChanges`) — normalize keys through `resolveWorkspacePath(workspaceRoot, relPath)?.rel` before `currentShas.get(...)`.
  - `:620-687` (`scanImportGraph`) — normalize `filePaths` through `resolveWorkspacePath` so invalid/escaping paths are skipped and graph keys are forward-slash relative paths.
- `tests/live-repo-engine.test.mjs`:
  - `:379-436` — tighten `-dash.txt` assertion to strict refusal (`null`), add `"sp ace & x.txt"` parity check against `git hash-object -- 'sp ace & x.txt'`, and cover cross-drive, UNC, `extractFileSymbols`, `batchGetBlobShas`, `detectFileChanges`, and `scanImportGraph` containment + invalid `workspaceRoot`.
- `tests/debrief-engine.test.mjs`:
  - `:2810-2828` — extract `findExternalTestImportSpecifiers(source)` (matching line-anchored `import`/`export ... from` and side-effect `import '...'`), run it across `tests/*.mjs`, and add a unit test verifying fixture strings pass while `import x from 'left-pad'` (and multi-line / side-effect variants) fail.

## Ordered Implementation Tasks & Acceptance Criteria

1. **Harden `scripts/live-repo-engine.mjs` execution metadata & containment (`R1`, `R7`)**:
   - Update `gitPath()` JSDoc (`:23-26`) to remove the stale `execSync` claim.
   - Update `runGitFull` (`:35-55`) to set `ok: !result.error && result.status === 0` and return `errorCode: result.error?.code || null` and `signal: result.signal || null`.
   - Guard `resolveWorkspacePath(workspaceRoot, relPath)` (`:72-83`) against non-string/empty `workspaceRoot`.
   - Update `detectFileChanges` (`:300-316`) and `scanImportGraph` (`:649-684`) to normalize relative keys via `resolveWorkspacePath(workspaceRoot, relPath)`.
   - **AC:** `grep -rn "execSync" scripts/` returns zero code occurrences; all path-taking exports normalize forward slashes and reject `..`, absolute, cross-drive, UNC, NUL, and leading-dash inputs without throwing.
2. **Add Story 8.1 edge-case & containment tests in `tests/live-repo-engine.test.mjs`**:
   - Add test coverage for `"sp ace & x.txt"` matching `git hash-object -- 'sp ace & x.txt'`.
   - Assert strict `null` / `exists: false` / empty-symbol refusal for `"-dash.txt"`, `"./-dash.txt"`, `"--output=injected.txt"`, `../` traversal, absolute paths, cross-drive (`"D:outside.txt"`), and UNC (`"\\\\server\\share\\file.txt"`, `"//server/share/file.txt"`) across `getFileBlobSha`, `readLiveFile`, `batchGetBlobShas`, `detectFileChanges`, `extractFileSymbols`, and `scanImportGraph`.
   - Verify `./` and `\\` relative inputs normalize cleanly in `detectFileChanges` and `scanImportGraph`.
   - **AC:** `node --test tests/live-repo-engine.test.mjs` exits `0` with `0` fail and `0` todo.
3. **Add guard regression test in `tests/debrief-engine.test.mjs`**:
   - Extract `findTestImportSpecifiers(source)` inside `"zero-dependency engine guarantees"` (`:2810-2828`), include line-anchored side-effect `import "..."` in addition to `from "..."`, and add an assertion test verifying fixture strings (`import express from 'express'`, `zod`, `@acme/thing`) return `[]` while genuine external imports (`import x from 'left-pad'`, multi-line `import {\n  x\n} from 'left-pad'`, `import 'left-pad'`) are detected.
   - **AC:** `node --test "tests/*.test.mjs"` exits `0` (`0` fail, `0` todo), and a temporary scratch file check with `import x from 'left-pad'` fails the guard before the scratch file is deleted.

## Verification Plan

Execute and record all checks after implementation:
1. `node --test tests/live-repo-engine.test.mjs` -> exit `0`, `0` fail, `0` todo; `'sp ace & x.txt'`, strict leading-dash, cross-drive, UNC, `../`, absolute, and `extractFileSymbols` containment tests pass.
2. `grep -rnE "execSync|exec\(" scripts/` -> zero shell-string execution in `scripts/`.
3. `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node --check scripts/*.mjs` -> exit `0`, all suites pass (`0` fail, `0` todo), all 4 version locations synced to `0.4.0`.
4. Scratch-file negative guard check: temporarily create `tests/__scratch_ext_import__.mjs` containing `import x from 'left-pad';`, run `node --test tests/debrief-engine.test.mjs` (confirm it fails with `__scratch_ext_import__.mjs must not import external module left-pad`), then delete the scratch file and re-run `node --test tests/debrief-engine.test.mjs` (confirm exit `0`).
