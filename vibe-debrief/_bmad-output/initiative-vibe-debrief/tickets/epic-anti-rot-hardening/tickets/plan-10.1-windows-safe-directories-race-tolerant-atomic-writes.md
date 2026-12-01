---
title: 'Windows-safe directories & race-tolerant atomic writes'
type: feature
ticket: 1
story: '10.1'
created: '2026-11-30'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: high
review: none
review_source: pinned
covers: [R1, C6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/epic-anti-rot-hardening.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atomic-state/tickets/story-temp-file-renamesync-atomic-savepersistedstate-tracer-plan.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atomic-state/tickets/story-concurrent-mcp-hook-race-stress-suite-50ms-stop-latency-chec-plan.md'
  - '_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md'
  - 'scripts/anti-rot-engine.mjs'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/hook-runner.mjs'
  - 'scripts/mcp-server.mjs'
  - 'tests/anti-rot-engine.test.mjs'
  - 'tests/atomic-state.test.mjs'
  - 'tests/debrief-engine.test.mjs'
warnings:
  - 'Baseline reconciliation against HEAD 0b34f64: commit 42dda18 (plan-fix-review-defects-live-repo-anti-rot-hook.md) already tracked tests/anti-rot-engine.test.mjs, replaced ensureDir lastIndexOf("/") with path.dirname, added buildUniqueTmpPath and saveIndexCache ledger merging, and stripped { todo: true } options while leaving "TODO: " prefixes in test titles. Line numbers shifted relative to tickets.toml: interleaved-writer test is at tests/anti-rot-engine.test.mjs:277 (not :278), and fixture strings express/zod/@acme/thing are at :760, :794, :796 (not :761, :797, :799).'
  - 'Four Story 10.1 (R1) defects remain live in scripts/anti-rot-engine.mjs:28-77: (1) lines :62-64 still perform an unsafe unlinkSync(filePath) + renameSync(tmp, filePath) last resort that deletes durable state on persistent EPERM/EACCES and opens an ENOENT window for concurrent readers; (2) writeFileSync(tmp, text, "utf8") at :46 executes outside try and tmp cleanup at :66 sits in catch rather than finally, leaking .tmp on partial write failures (ENOSPC/EIO); (3) buildUniqueTmpPath (:38-41) uses an unbounded counter and "." delimiter instead of debrief-engine.mjs buildSiblingTempPath (<basename>.<pid>.<timestamp>-<seq>.tmp with modulo 1_000_000_000), uses a short 2x12ms retry budget with no SharedArrayBuffer spin fallback, lacks EXDEV-only direct-write fallback, and accepts no injectable options ({ fs, sleepSync, retryDelaysMs }) for deterministic fault-injection testing; (4) ensureDir (:33-36) uses global existsSync/mkdirSync outside try instead of fsOps.mkdirSync(dirname(filePath), { recursive: true }) inside try.'
  - 'saveAtlasState (:690-693) currently writes with { backup: true } so Story 10.2 test tests/anti-rot-engine.test.mjs:916 stays green. Keep { backup: true } intact in Story 10.1. In fault-injection unit tests for saveAtlasState, main write failure throws before .bak is touched (preserving both atlas.json and atlas.json.bak); on transient recovery where main succeeds, filter assertions by toPath === workspace.atlasPath because .bak performs a second best-effort atomic write.'
  - 'Child-process stress tests in tests/anti-rot-engine.test.mjs must load ../scripts/anti-rot-engine.mjs in spawned workers via dynamic import (e.g., await import(process.argv[1]) with pathToFileURL) rather than a line-start static import ... from inside a template literal, so tests/debrief-engine.test.mjs:2824 (GUARD_FROM_RE) stays green without weakening zero-dependency detection.'
deferred:
  - 'Story 10.2 (R2): Quarantine (.corrupt-<timestamp>) for unparseable durable atlas/tolerance files, reset logging in load results, and converting tests/anti-rot-engine.test.mjs:896 and :916.'
  - 'Stories 10.3-10.5 and Epic 11/12: Remaining 16 "TODO: "-titled tests in tests/anti-rot-engine.test.mjs (:304, :375, :566, :584, :601, :668, :721, :734, :778, :788, :800, :896, :916, :1009, :1152, :1172).'
---

<intent-contract>

## Intent

**Problem:** Story 10.1 (`R1`, `C6`) hardens the directory-creation and atomic-write durability layer under all three anti-rot state files (`.zcode/vibe-debrief-index.json`, `.zcode/vibe-debrief-atlas.json`, `.zcode/anti-rot-tolerance.json`, plus `AGENTS.md` guardrail upserts via `atomicWriteText`). While commit `42dda18` already landed `dirname` in `ensureDir`, tracked `tests/anti-rot-engine.test.mjs`, and added a basic unique-tmp helper + `saveIndexCache` ledger merge, four high-risk write-path defects and missing verifications remain at HEAD `0b34f64`:

1. **Destructive unlink-then-rename last resort (`scripts/anti-rot-engine.mjs:62-64`):** After 3 rename attempts, `atomicWriteText` runs `try { unlinkSync(filePath); } catch {}` followed by `renameSync(tmp, filePath)`. On persistent Windows `EPERM`/`EACCES`, this deletes the prior target file before the final rename fails and throws — wiping durable atlas/tolerance/index state — and under normal concurrent reads it opens an `ENOENT` disappearance window.
2. **Non-guaranteed `.tmp` cleanup (`scripts/anti-rot-engine.mjs:45-68`):** `ensureDir(filePath)` and `writeFileSync(tmp, text, "utf8")` run *before* the `try` block, and `unlinkSync(tmp)` lives in `catch` rather than `finally`. A partial-write failure (`ENOSPC`, `EIO`) leaves an orphaned `.tmp` file behind.
3. **Divergence from `debrief-engine.mjs`'s proven atomic-write contract (`scripts/anti-rot-engine.mjs:28-77` vs `scripts/debrief-engine.mjs:111-206`):**
   - `buildUniqueTmpPath` uses `${filePath}.${process.pid}.${Date.now()}.${tmpSequence}.tmp` with an unbounded counter instead of `buildSiblingTempPath` (`join(dirname(targetPath), `${basename(targetPath)}.${process.pid}.${Date.now()}-${seq}.tmp`)` with `seq = (seq + 1) % 1_000_000_000`).
   - Retry backoff is only 2 retries x 12ms (`24ms` total) without the `[2, 5, 10, 15, 25, 40]` ms schedule proven in Epic 2 Story 2.2 on Windows, without a bounded spin fallback if `SharedArrayBuffer` is unavailable, and without `EXDEV`-only direct-write fallback.
   - `atomicWriteText`, `atomicWriteJson`, `saveIndexCache`, `saveAtlasState`, `recordImmuneTolerance`, and `recordAttribution` accept no injectable `options` (`{ fs, sleepSync, retryDelaysMs }`), making deterministic fault-injection testing impossible.
4. **Unconverted Story 10.1 test markers and missing stress/fault-injection verification (`tests/anti-rot-engine.test.mjs`):**
   - Lines `:165` (`TODO: writes state into a workspace that has no .zcode directory yet`) and `:277` (`TODO: merges both attributions when two writers interleave their updates`) still carry `TODO:` prefixes and stale pre-fix comments, and the header comment at `:46-49` still claims `ensureDir()` fails on Windows.
   - There are no fault-injection unit tests verifying sibling `.tmp` naming, transient `EPERM`/`EACCES` recovery, persistent `EPERM`/`EACCES` preservation of the prior file (across index, atlas, and tolerance), `EXDEV` fallback, or partial-write `.tmp` cleanup in `finally`.
   - There is no Epic-2.2-style parallel spawned-process concurrency stress test against `.zcode/vibe-debrief-index.json` (N concurrent spawned `recordAttribution` processes) and `.zcode/vibe-debrief-atlas.json` with a continuous reader loop verifying zero JSON parse errors, zero post-creation `ENOENT`, and zero leftover `.tmp`/`.corrupt*` orphans.

**Approach:**
1. Refactor `scripts/anti-rot-engine.mjs:18-77` (`ensureDir`, `sleepSyncMs`, `buildSiblingTempPath`, `atomicWriteText`, `atomicWriteJson`) to match `scripts/debrief-engine.mjs:111-206`:
   - Import `basename` from `node:path`.
   - Use `buildSiblingTempPath(targetPath)` producing `<basename>.<pid>.<timestamp>-<seq>.tmp` in `dirname(targetPath)` with modulo `1_000_000_000` sequence counter.
   - Wrap `ensureDir(filePath, fsOps)` (`fsOps.mkdirSync(dirname(filePath), { recursive: true })`), `fsOps.writeFileSync(tempPath, text, "utf8")`, and the rename retry loop inside `try`, with `if (!renamed) { try { fsOps.unlinkSync(tempPath); } catch {} }` in `finally`.
   - Retry transient Windows `EPERM`/`EACCES` across `[2, 5, 10, 15, 25, 40]` ms via `sleepSyncMs` (`Atomics.wait` with bounded spin fallback).
   - Remove the `unlinkSync(filePath)` + `renameSync` last resort completely. Fall back to direct `fsOps.writeFileSync(filePath, text, "utf8")` **only** on `EXDEV` (leaving `renamed = false` so `finally` deletes `tempPath`). On persistent `EPERM`/`EACCES` or any other rename error, throw the error without unlinking or overwriting `filePath`, preserving the prior file intact.
   - Accept optional trailing `options = {}` (`{ fs, sleepSync, retryDelaysMs }`) on `atomicWriteText`, `atomicWriteJson`, `saveIndexCache`, `saveAtlasState`, `recordImmuneTolerance`, and `recordAttribution`, keeping every existing call signature backward compatible.
2. Convert the two Story 10.1 `TODO:` tests in `tests/anti-rot-engine.test.mjs` (`:165` and `:277`), refresh the stale header comment (`:46-49`), and add deterministic unit tests (independent no-`.zcode` first-write per state file on win32 backslash paths, sibling `.tmp` pattern + sequential uniqueness, transient `EPERM`/`EACCES` retry, persistent `EPERM`/`EACCES` preservation for index/atlas/tolerance, `EXDEV` fallback, partial-write `ENOSPC` and fatal `EIO` cleanup) plus an Epic-2.2-style parallel spawned-process stress test against `.zcode/vibe-debrief-index.json` (`recordAttribution`) and `.zcode/vibe-debrief-atlas.json` (`autoClearFog`) with a continuous reader loop.
3. Verify the full gate (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`) and grep invariants, confirming Epic 8 Story 1's zero-dependency guard (`tests/debrief-engine.test.mjs:2824-2894`) remains green for all fixture strings (`express`, `zod`, `@acme/thing`) and new test code.

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; never add `package.json` or `node_modules`).
- Keep `scripts/anti-rot-engine.mjs` pure with respect to stdio (no `stdin` reads, no `stdout`/`stderr` writes) and decoupled from `scripts/debrief-engine.mjs` (keep atomic helpers local to `scripts/anti-rot-engine.mjs`).
- Keep all existing export names and positional call signatures unchanged (`options = {}` is strictly optional).
- Preserve bounded collections (attribution ledger capped at `500`, active guardrails at `12`, immune tolerance pairs at `200`).
- Preserve `saveAtlasState`'s `{ backup: true }` behavior so Story 10.2's durability baseline (`tests/anti-rot-engine.test.mjs:916`) stays intact until Story 10.2 adds quarantine semantics.
- Keep `recordAttribution` callers (`scripts/hook-runner.mjs:241-251`) best-effort and MCP callers (`scripts/mcp-server.mjs:1315-1349`) throwing on unrecoverable persistence errors (by throwing from `atomicWriteText` after preserving the prior file and cleaning `.tmp`).

**Never:**
- Never call `unlinkSync(filePath)` on the target state file before or after `renameSync`.
- Never fall back to non-atomic `writeFileSync(filePath, ...)` on `EPERM`/`EACCES` (only on `EXDEV`).
- Never implement Story 10.2 quarantine (`.corrupt-<ts>`), Story 10.3 blast-radius/hot-ring changes, Story 10.4 cache population/reuse fixes, or Story 10.5 provenance/Big-5 fixes in this story.
- Never alter or remove `TODO:` markers belonging to Stories 10.2–10.5 or Epic 11/12 (`tests/anti-rot-engine.test.mjs:304,375,566,584,601,668,721,734,778,788,800,896,916,1009,1152,1172`).
- Never mark ticket `10.1` done in `tickets.toml` during planning; only after build and verification succeed.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| First write in fresh workspace without `.zcode/` (win32 backslash path) | `saveIndexCache`, `saveAtlasState`/`autoClearFog`, and `recordImmuneTolerance` each invoked against separate fresh `createTempWorkspace` roots with no `.zcode` dir | `ensureDir` uses `dirname(filePath)` + `mkdirSync(..., { recursive: true })`; target JSON file created and parseable; zero `.tmp` files remain | No throw; works with win32 `\` and POSIX `/` paths |
| Sibling temp path naming & sequential uniqueness | Rapid consecutive `saveIndexCache` calls with tracking `fs.writeFileSync` | Each write targets `<workspace>/.zcode/vibe-debrief-index.json.<pid>.<ts>-<seq>.tmp` with strictly distinct filenames and atomic `renameSync(tmp, targetPath)` | Zero `.tmp` files left after rename |
| Transient Windows `EPERM` / `EACCES` on `renameSync` | First rename attempt throws `EPERM` or `EACCES`, second succeeds (`retryDelaysMs: [1, 2]`) | Retries after `sleepSync(1)`, succeeds atomically via `renameSync`, 0 direct writes to target path, 0 `unlinkSync(targetPath)` calls, 0 `.tmp` orphans | Recovers transparently without throwing |
| Persistent Windows `EPERM` / `EACCES` on `renameSync` (index, atlas, tolerance) | Baseline file exists; every `renameSync` throws `EPERM` or `EACCES` (`retryDelaysMs: [1, 2]`) | Attempts initial rename + 2 retries (`3` total), calls `sleepSync` with `[1, 2]`, never calls `unlinkSync(targetPath)` or `writeFileSync(targetPath, ...)`; prior target file (and `.bak` for atlas) stays byte-for-byte intact; `.tmp` removed in `finally` | Throws `EPERM`/`EACCES` to caller |
| Cross-device `EXDEV` on `renameSync` | `renameSync` throws `EXDEV` | No retry sleep (`delays: []`); falls back once to `writeFileSync(targetPath, text, "utf8")`; `finally` unlinks `.tmp`; new content persisted | Succeeds without throwing; 0 `.tmp` orphans |
| Partial temp write (`ENOSPC`) or fatal rename (`EIO`) | `writeFileSync(tmp)` writes partial bytes then throws `ENOSPC`, or `renameSync` throws `EIO` | Prior target file untouched; `finally` unlinks `.tmp` even when `writeFileSync` threw; zero `.tmp` orphans | Rethrows `ENOSPC` / `EIO` |
| Deterministic interleaved ledger writers | `writerA = loadIndexCache`, `writerB = loadIndexCache`, both push distinct attributions and call `saveIndexCache` | Both `"src/a.mjs"` and `"src/b.mjs"` survive in `attributionLedger` (discharges `tests/anti-rot-engine.test.mjs:277`) | Deduplicated & capped at `500` |
| Parallel spawned-process stress + continuous reader (Epic 2.2 pattern) | 2 waves x 6 concurrent spawned Node processes running `recordAttribution` (index) and `autoClearFog` (atlas) against one fresh workspace while `setImmediate` reader parses both JSON files continuously | All child processes exit `0`; zero JSON parse errors; zero post-creation `ENOENT` disappearances; final index (`attributionLedger` valid & `<= 500`) and atlas (`litFiles`/`provenanceLedger` valid) parse cleanly; zero `.tmp` or `.corrupt*` files remain in `.zcode/` | Reader allows `ENOENT` only before first observed read of each file; any parse error or post-creation `ENOENT` fails the test |
| Zero-dependency guard against `tests/anti-rot-engine.test.mjs` | Full suite runs `tests/debrief-engine.test.mjs:2834-2894` across all `tests/*.mjs` | Fixture strings `'express'` (`:760`), `'zod'` (`:794`), `'@acme/thing'` (`:796`) and new stress-test worker code pass; real external imports (`import x from 'left-pad'`) still fail | Zero regression in guard precision |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 on clean plugin tree at HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` (with unrelated pre-existing uncommitted edits in sibling `../bmad-companion/`):
- `node --test tests/anti-rot-engine.test.mjs` -> exit `0`; `72` tests across `12` suites: `72` pass, `0` fail, `0` skipped, `0` `node:test` todo (`18` tests still have `"TODO: "` title prefixes, of which only `:165` and `:277` belong to Story 10.1).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; `538` tests across `82` suites: `536` pass, `0` fail, `2` skipped (win32-only tab/newline filename skips in `tests/live-repo-engine.test.mjs`), `0` todo; all `4` version locations synced to `0.4.0`.
- `grep -n "unlinkSync\|writeFileSync\|renameSync\|lastIndexOf\|\.tmp" scripts/anti-rot-engine.mjs` -> confirmed `lastIndexOf("/")` is already gone, but `writeFileSync(tmp)` sits outside `try` at `:46`, `unlinkSync(filePath)` last resort is still live at `:63-64`, and `unlinkSync(tmp)` is in `catch` at `:66` instead of `finally`.

Files to modify during build:
- `scripts/anti-rot-engine.mjs`:
  - `:19` `node:path` import -> add `basename`.
  - `:24-77` atomic write helpers -> replace `ATOMIC_WRITE_RETRIES`, `ATOMIC_WRITE_RETRY_DELAY_MS`, `ensureDir`, `buildUniqueTmpPath`, `atomicWriteText`, `atomicWriteJson` with the `debrief-engine.mjs` pattern: `DEFAULT_ATOMIC_RETRY_DELAYS_MS = [2, 5, 10, 15, 25, 40]`, `DEFAULT_FS_OPS`, `sleepSyncMs`, `isWindowsTransientRenameError`, `isRenameFallbackError`, `buildSiblingTempPath`, `ensureDir(filePath, fsOps)`, `atomicWriteText(filePath, text, options = {})` (with `try ... finally` guaranteed `.tmp` cleanup, `EXDEV`-only fallback, zero `unlinkSync(filePath)`), and `atomicWriteJson(filePath, data, { backup = false, ...writeOptions } = {})`.
  - `:153-171` `saveIndexCache(workspaceRoot, cache, options = {})` -> forward `options` to `atomicWriteJson`.
  - `:690-693` `saveAtlasState(workspaceRoot, state, options = {})` -> forward `{ ...options, backup: true }` to `atomicWriteJson`.
  - `:976-990` `recordImmuneTolerance(workspaceRoot, pairHash, whyNote = "", options = {})` -> forward `options` to `atomicWriteJson`.
  - `:1000-1013` `recordAttribution(workspaceRoot, entry, options = {})` -> forward `options` to `saveIndexCache`.
- `tests/anti-rot-engine.test.mjs`:
  - `:2-5` imports -> add `spawn` from `node:child_process`, `renameSync`/`unlinkSync` from `node:fs`, `dirname` from `node:path`, `pathToFileURL` from `node:url` as needed for fault-injection and spawned-process stress tests.
  - `:46-49` helper comment -> update stale note about Windows `ensureDir` bug (now fixed via `path.dirname`).
  - `:165-188` `TODO: writes state into a workspace that has no .zcode directory yet` -> drop `"TODO: "` prefix and stale comment options block; keep assertions verifying `.zcode/` creation and all 3 state files.
  - `:277-302` `TODO: merges both attributions when two writers interleave their updates` -> drop `"TODO: "` prefix and stale comment options block.
  - New `describe("anti-rot-engine atomic writes and concurrency", ...)` suite (placed after index/ledger or near purity guard) covering:
    1. Independent no-`.zcode/` first writes on fresh win32-style backslash workspaces for each of `saveIndexCache`, `saveAtlasState`, and `recordImmuneTolerance` with zero `.tmp` orphans.
    2. Sibling temp path format (`<basename>.<pid>.<ts>-<seq>.tmp`) and distinct sequential names across rapid saves.
    3. Transient `EPERM` and `EACCES` retry recovery (succeeds atomically via `renameSync`, 0 direct writes, 0 `unlinkSync(targetPath)`, 0 `.tmp` orphans).
    4. Persistent `EPERM` and `EACCES` on all three state files (`saveIndexCache`, `saveAtlasState`, `recordImmuneTolerance`): throws `EPERM`/`EACCES`, preserves prior file (and `.bak` for atlas) byte-for-byte, zero `unlinkSync(targetPath)` calls, zero direct `writeFileSync(targetPath)` calls, zero `.tmp` orphans.
    5. `EXDEV` fallback writes target safely without retrying and deletes `.tmp` in `finally`.
    6. Partial `writeFileSync` (`ENOSPC`) and fatal `renameSync` (`EIO`) preserve prior file intact and clean up `.tmp` in `finally`.
    7. Parallel spawned-process concurrency stress (`recordAttribution` -> `.zcode/vibe-debrief-index.json` + `autoClearFog` -> `.zcode/vibe-debrief-atlas.json`, 2 waves x 6 writers, dynamic `await import(process.argv[1])`) paired with a continuous `setImmediate` reader loop asserting all children exit `0`, zero JSON parse errors, zero post-creation `ENOENT`, valid bounded final JSON, and zero leftover `.tmp` or `.corrupt*` files.

Read-only references (do not modify unless a genuine defect surfaces during build):
- `scripts/debrief-engine.mjs:111-206` — reference implementation for `sleepSyncMs`, `buildSiblingTempPath`, `atomicWriteStateFileSync`.
- `scripts/hook-runner.mjs:240-252` — confirms `recordAttribution` is already wrapped in best-effort `try/catch`.
- `scripts/mcp-server.mjs:1313-1350` — confirms guardrail/ratify/tolerance handlers propagate persistence failures cleanly.
- `tests/atomic-state.test.mjs:47-299, 444-555` — reference pattern for fault-injection and continuous-reader stress tests.
- `tests/debrief-engine.test.mjs:2817-2894` — Story 8.1 zero-dependency guard and fixture-string tests.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/anti-rot-engine.mjs` — Harden `ensureDir`, `buildSiblingTempPath`, `atomicWriteText`, and `atomicWriteJson` (`:18-77`):
  1. Add `basename` to the `node:path` import (`:19`).
  2. Implement `sleepSyncMs(ms)` (`Atomics.wait` on `SharedArrayBuffer` with bounded spin fallback), `buildSiblingTempPath(targetPath)` (`join(dirname(targetPath), `${basename(targetPath)}.${process.pid}.${Date.now()}-${tmpSequence}.tmp`)` with `tmpSequence = (tmpSequence + 1) % 1_000_000_000`), `isWindowsTransientRenameError`, `isRenameFallbackError`, `DEFAULT_ATOMIC_RETRY_DELAYS_MS = [2, 5, 10, 15, 25, 40]`, and `DEFAULT_FS_OPS`.
  3. Update `ensureDir(filePath, fsOps = DEFAULT_FS_OPS)` to call `const dir = dirname(filePath); if (dir) fsOps.mkdirSync(dir, { recursive: true });`.
  4. Rewrite `atomicWriteText(filePath, text, options = {})` to match `scripts/debrief-engine.mjs:156-206`:
     - Place `ensureDir(filePath, fsOps)`, `fsOps.writeFileSync(tempPath, text, "utf8")`, and the rename retry loop inside `try`.
     - Retry `EPERM`/`EACCES` across `retryDelaysMs` via `sleepFn`.
     - Remove the `unlinkSync(filePath)` + `renameSync` last resort completely.
     - On `!renamed`: fall back to `fsOps.writeFileSync(filePath, text, "utf8")` **only** when `isRenameFallbackError(renameErr)` (`EXDEV`); otherwise `throw renameErr`.
     - In `finally`: if `!renamed`, `try { fsOps.unlinkSync(tempPath); } catch { /* ignore */ }`.
  5. Update `atomicWriteJson(filePath, data, { backup = false, ...writeOptions } = {})` to pass `writeOptions` to `atomicWriteText` for the main write and (when `backup` is true and main succeeded) best-effort `.bak` write.
  6. Forward optional trailing `options = {}` from `saveIndexCache` (`:153`), `saveAtlasState` (`:690`), `recordImmuneTolerance` (`:976`), and `recordAttribution` (`:1000`) into `atomicWriteJson` without altering any existing positional signatures.
- [x] `tests/anti-rot-engine.test.mjs` — Convert Story 10.1 `TODO:` tests and add atomic-write + concurrent-stress coverage:
  1. Update the stale Windows `ensureDir` comment at `:46-49`.
  2. Convert `:165` (`"writes state into a workspace that has no .zcode directory yet"`) and `:277` (`"merges both attributions when two writers interleave their updates"`) by removing the `"TODO: "` prefixes and stale pre-fix comment option objects. Leave all 16 other `"TODO: "` tests untouched.
  3. Add unit tests for independent no-`.zcode/` creation per state file on win32-style paths, sibling `.tmp` naming (`<basename>.<pid>.<ts>-<seq>.tmp`) and sequential uniqueness, transient `EPERM`/`EACCES` retry recovery, persistent `EPERM`/`EACCES` prior-file preservation across `saveIndexCache`/`saveAtlasState`/`recordImmuneTolerance` (0 `unlinkSync(target)` calls, 0 direct target writes, 0 `.tmp` orphans), `EXDEV` fallback + `.tmp` cleanup, and partial `ENOSPC` / fatal `EIO` cleanup in `finally`.
  4. Add an Epic-2.2-style parallel spawned-process stress test spawning concurrent `recordAttribution` (writing `.zcode/vibe-debrief-index.json`) and `autoClearFog` (writing `.zcode/vibe-debrief-atlas.json`) workers (loading the engine via `await import(process.argv[1])` + `pathToFileURL`) with a continuous `setImmediate` reader loop asserting all processes exit `0`, zero JSON parse errors, zero post-creation `ENOENT`, valid bounded final JSON, and zero leftover `.tmp` or `.corrupt*` files.
- [x] Run all verification checks and confirm zero regressions across the full suite, zero-dependency guard, and version-sync check.

**Acceptance Criteria:**
- Given a fresh workspace with no `.zcode/` directory and a win32 backslash path, when `saveIndexCache`, `saveAtlasState` (`autoClearFog`), or `recordImmuneTolerance` writes state for the first time, then `.zcode/` is created via `path.dirname`, the target JSON file is valid, and zero `.tmp` files remain (`tests/anti-rot-engine.test.mjs:165` passes without `TODO:`).
- Given two interleaved `loadIndexCache` -> append -> `saveIndexCache` writers, when both save, then both attribution entries are preserved (`tests/anti-rot-engine.test.mjs:277` passes without `TODO:`).
- Given an existing `vibe-debrief-index.json`, `vibe-debrief-atlas.json`, or `anti-rot-tolerance.json`, when `renameSync` fails persistently with `EPERM` or `EACCES` (or `writeFileSync` throws `ENOSPC` mid-write, or `renameSync` throws `EIO`), then the prior file is preserved byte-for-byte untouched, `unlinkSync` is never called on the target file, no direct overwrite of the target occurs, and the sibling `.tmp` file is deleted in `finally`.
- Given N concurrent spawned `recordAttribution` and `autoClearFog` processes writing to a shared workspace while a continuous reader loop parses `.zcode/vibe-debrief-index.json` and `.zcode/vibe-debrief-atlas.json`, then all processes exit `0`, zero JSON parse errors and zero post-creation `ENOENT` errors occur, and zero `.tmp` or `.corrupt*` files remain after quiescence.
- Given `scripts/anti-rot-engine.mjs`, when inspected via grep, then zero `lastIndexOf("/")` path splits, zero fixed `filePath + ".tmp"` names, and zero `unlinkSync(filePath)` calls on target files exist.
- Given the full suite `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`, when executed, then all tests pass (including `zero-dependency engine guarantees` with `tests/anti-rot-engine.test.mjs` fixture strings `express`/`zod`/`@acme/thing` and real external import detection intact) and all 4 version locations remain synced.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/anti-rot-engine.test.mjs` -> exit `0`, 0 fail, `writes state into a workspace that has no .zcode directory yet` and `merges both attributions when two writers interleave their updates` passing without `TODO:`, fault-injection tests green, and concurrent spawned-process stress green.
- `grep -n "lastIndexOf(\"/\")\|+ \"\\.tmp\"\|unlinkSync(filePath)" scripts/anti-rot-engine.mjs` -> no matches (exit `1`).
- `node --check scripts/anti-rot-engine.mjs` -> exit `0`.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`, 0 fail, zero-dependency guard green, all 4 version locations synced to `0.4.0`.
