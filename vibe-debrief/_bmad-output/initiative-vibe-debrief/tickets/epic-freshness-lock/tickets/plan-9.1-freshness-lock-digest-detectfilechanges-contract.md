---
title: 'Freshness lock digest & detectFileChanges contract'
type: feature
ticket: 1
story: '9.1'
created: '2026-11-30'
status: done
baseline_revision: '3477602bbc12855f3d9c18b2e9aa0294f43f438c'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
covers: [R1, FR-9]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-freshness-lock/epic-freshness-lock.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-freshness-lock/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-live-repo-grounding/tickets/plan-8.6-unified-working-tree-blob-sha-semantics-for-freshness.md'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/anti-rot-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'tests/live-repo-engine.test.mjs'
  - 'tests/anti-rot-engine.test.mjs'
  - 'tests/vibecompass-transports.test.mjs'
warnings:
  - 'Line numbers in tickets.toml and epic-freshness-lock.md come from commit 3c2353f and are shifted in the current working tree (carrying uncommitted Epic 8.1-8.6 changes on top of 3477602): `computeFreshnessLock` is at `scripts/live-repo-engine.mjs:499-510` (not `:245+`), `detectFileChanges` call site is at `scripts/mcp-server.mjs:1242` (not `:1232`), `checkFreshnessGate` is at `scripts/anti-rot-engine.mjs:185-196` (not `:122-133`), and its TODO test is at `tests/anti-rot-engine.test.mjs:418-442` (not `:422`).'
  - '`tests/live-repo-engine.test.mjs:1098` currently includes `computeFreshnessLock(workspace.root, { "a.txt": "deadbeef" })` inside `readLiveFile`’s zero-git-spawn `GIT_TRACE` block (added in Story 8.4 when `computeFreshnessLock` ignored `workspaceRoot`). Once `computeFreshnessLock` incorporates git `HEAD` via `runGit(workspaceRoot, ["rev-parse", "HEAD"])`, that call spawns `rev-parse HEAD` in a git repo; move it to its own `GIT_TRACE` assertion right below `:1102` (verifying 1 `rev-parse HEAD` spawn, 0 `--stdin` spawns, and 0 spawns when `options.headSha` is provided or `fileShas` is empty).'
deferred:
  - 'Per-surface freshness lock payload plumbing (`buildFullPanelState`, `get_state`, `publish`, hooks) belongs to Story 9.2.'
  - 'Panel `freshness-pulse` UI component belongs to Story 9.3.'
---

<intent-contract>

## Intent

**Problem:** Story 9.1 (`R1`, `FR-9`) closes four concrete freshness-contract defects remaining after Epic 8 (`8.6`):

1. **`computeFreshnessLock` ignores git `HEAD` and path normalization (`scripts/live-repo-engine.mjs:499-510`):** It hashes only `Object.keys(fileShas).sort()` with `:`/`\n` delimiters via FNV-1a and completely ignores `workspaceRoot`. A commit/checkout/rebase that changes `HEAD` without changing the watched subset's working-tree SHAs produces the exact same digest, and equivalent key spellings (`"./a.js"` vs `"a.js"`) produce different digests.
2. **`scripts/mcp-server.mjs:1242` breaks the `detectFileChanges` contract:** `vibe_debrief_atlas_scan` passes `atlasState.litFiles || {}` — whose values are objects `{ blobSha, litAtMs, inspectedSymbols, aiChurnSinceLit }` (`scripts/anti-rot-engine.mjs:665`) — directly to `detectFileChanges(workspaceRoot, sinceBlobShas)` (`scripts/live-repo-engine.mjs:529`), which requires `Record<relPath, string>`. Because `curSha !== prevSha` compares a 40-hex string to an object, every lit file is flagged changed and `freshStatus.stale` is always `true`.
3. **`checkFreshnessGate` duplicates `detectFileChanges` without containment (`scripts/anti-rot-engine.mjs:185-196`):** It has zero production callers today, calls `batchGetBlobShas` directly, and normalizes lookup keys with naive `String(relPath).replace(/\\/g, "/")` instead of `resolveWorkspacePath`. Its twin test at `tests/anti-rot-engine.test.mjs:418-442` still carries a `TODO:` marker and a stale comment describing the pre-8.6 `ls-files -s` mismatch.
4. **Missing Story 9.1 freshness verification coverage:** `tests/live-repo-engine.test.mjs` does not test `computeFreshnessLock` across an out-of-band working-tree edit or a git `HEAD` commit change, nor `extractLitBlobShas` + `detectFileChanges` on `atlas_scan`-style `litFiles` input; `tests/vibecompass-transports.test.mjs:365-396` (`ratify` -> `atlas_scan`) never checks `atlas.freshStatus` (which currently reports the newly ratified file stale).

**Approach:**
1. Upgrade `computeFreshnessLock(workspaceRoot, fileShas, options = {})` (`scripts/live-repo-engine.mjs:499-510`) to compute an order-stable, delimiter-safe (`\0`-separated) 8-char hex FNV-1a digest over git `HEAD` (`runGit(workspaceRoot, ["rev-parse", "HEAD"])` or `options.headSha` when supplied, defaulting to `"no-head"` outside git repos / unborn HEAD) plus `resolveWorkspacePath`-normalized sorted `[relPath, sha]` pairs, keeping `"empty"` when `fileShas` is null/non-object/empty.
2. Export `extractLitBlobShas(litFiles)` from `scripts/anti-rot-engine.mjs` to map `atlasState.litFiles` entries (`{ blobSha, ... }` or legacy strings) into a strict `Record<relPath, string>` (mapping missing/null `blobSha` to `""` so corrupt entries still classify fail-safe as changed), and update `scripts/mcp-server.mjs:1242` to pass `extractLitBlobShas(atlasState.litFiles)` into `detectFileChanges` — keeping `detectFileChanges` itself strict (`Record<relPath, string>`).
3. **Decision on `checkFreshnessGate` (`scripts/anti-rot-engine.mjs:185-196`):** **Rewire onto `detectFileChanges`** (`const { changed, stale } = detectFileChanges(workspaceRoot, fileShas); return { fresh: !stale, stale: changed };`) and replace the unused `batchGetBlobShas` import at `:22` with `detectFileChanges`. Record this decision in `_bmad-output/initiative-vibe-debrief/tickets/epic-freshness-lock/epic-freshness-lock.md` (`## Notes`). Rewiring preserves the `plan-arch-vibecompass-v1-live-repo-engine.md:142` Tier 0 contract for Epic 12, eliminates duplicated SHA-comparison logic, inherits `resolveWorkspacePath` containment/normalization, and discharges `tests/anti-rot-engine.test.mjs:418` cleanly.
4. Add unit and transport tests covering out-of-band edit digest changes, `HEAD` commit digest changes, key-reordering and `./` spelling stability, `extractLitBlobShas` + `detectFileChanges` on `atlas_scan`-style `litFiles` input, stdio `vibe_debrief_atlas_scan` `freshStatus` (fresh after ratify, stale after out-of-band edit), and convert `tests/anti-rot-engine.test.mjs:418` from `TODO:` to a passing test.

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; never add `package.json`).
- Keep `scripts/live-repo-engine.mjs` and `scripts/anti-rot-engine.mjs` pure on stdio (no `stdin` reads, no `stdout`/`stderr` writes, no `process.cwd()`).
- Keep `computeFreshnessLock` output format as `"empty"` (empty/null snapshot) or 8-char lowercase hex (`/^[0-9a-f]{8}$/`) so existing assertion `tests/live-repo-engine.test.mjs:1458` stays intact.
- Keep `detectFileChanges` strictly typed to `Record<relPath, string>`: any non-string value (including raw `{ blobSha }` objects), refused path, deleted file, or mismatched SHA must classify as `changed` (`stale: true`).
- Keep `checkFreshnessGate` return shape `{ fresh: boolean, stale: string[] }`.
- Keep all git execution via `runGit`/`runGitFull` argument vectors (`spawnSync`, never shell strings, never `hash-object --stdin`).

**Never:**
- Never implement Story 9.2 (`buildFullPanelState`, `get_state`/`publish` payload fields, `scripts/hook-runner.mjs`) or Story 9.3 (`assets/panel.html` UI pulse).
- Never make `detectFileChanges` silently unwrap `{ blobSha }` objects — callers must pass `Record<relPath, string>` per `epic-freshness-lock.md` R1.
- Never alter `tests/anti-rot-engine.test.mjs` `TODO:` tests other than `:418` (`:165`, `:277`, `:304`, `:375`, `:556`, `:574`, `:591`, `:658`, `:711`, `:724`, `:768`, `:778`, `:790`, `:886`, `:906`, `:999`, `:1142`, `:1162` belong to Epic 10/12), nor any `TODO:` tests in `tests/vibecompass-transports.test.mjs` (Epic 11/12).
- Never mark ticket `9.1` done in `tickets.toml` during planning; only during the build step after verification passes.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Empty / null snapshot (`computeFreshnessLock`) | `fileShas` is `null`, `undefined`, `{}`, `[]`, or non-object | Returns `"empty"`, 0 git spawns | No throw |
| Order-independent keys (`computeFreshnessLock`) | `{ "a.js": shaA, "b.js": shaB }` vs `{ "b.js": shaB, "a.js": shaA }` | Identical 8-hex digest (`/^[0-9a-f]{8}$/`) | No throw |
| Equivalent key spellings (`computeFreshnessLock`) | `{ "./src/a.js": shaA }` vs `{ "src/a.js": shaA }` (and `"src\\a.js"` on win32) | Identical digest via `resolveWorkspacePath` normalization | Escaping keys fall back to raw string key |
| Out-of-band working-tree edit | `shas1 = Object.fromEntries(batchGetBlobShas(root, files))`, edit `a.txt` on disk, `shas2 = Object.fromEntries(batchGetBlobShas(root, files))` | `computeFreshnessLock(root, shas1) !== computeFreshnessLock(root, shas2)` | No throw |
| Git `HEAD` advances with same `fileShas` | New commit on `HEAD` while `shas1` map passed unchanged | `computeFreshnessLock(root, shas1)` after commit differs from before commit | Unborn HEAD and non-git dir both use `"no-head"` |
| Non-git vs absent `workspaceRoot` | Non-git `createTempWorkspace` vs `join(tmpdir(), "vibe-debrief-absent-root")` with `{ "a.js": "deadbeef" }` | Identical digest (both resolve `HEAD` -> `"no-head"`) | `runGit` returns `null`, never throws |
| Pre-resolved `options.headSha` | `computeFreshnessLock(root, { "a.js": "1111" }, { headSha: "0".repeat(40) })` | 0 git spawns (`GIT_TRACE`), deterministic digest using provided `headSha` | No throw |
| `extractLitBlobShas` on `litFiles` | `{ "a.js": { blobSha: shaA, litAtMs: 1 }, "ghost.js": { blobSha: null }, "legacy.js": shaL }` | `{ "a.js": shaA, "ghost.js": "", "legacy.js": shaL }`; `null`/`{}` -> `{}` | Corrupt entry maps to `""` -> `detectFileChanges` marks `changed` |
| `detectFileChanges` given raw object | `detectFileChanges(root, { "a.js": { blobSha: shaA } })` | `{ changed: ["a.js"], unchanged: [], stale: true }` (contract preserved) | Fail-safe stale |
| `vibe_debrief_atlas_scan` after `ratify` then edit | Ratify `"src/panel-view.mjs"`, scan -> edit file on disk -> scan | Scan 1: `freshStatus: { changed: [], unchanged: ["src/panel-view.mjs"], stale: false }`, text `"All fresh"`; Scan 2: `changed: ["src/panel-view.mjs"], stale: true` | Contained over stdio |
| `checkFreshnessGate` rewired | `checkFreshnessGate(root, { "a.txt": before })` after unstaged edit, or `{"./a.txt": sha}` when clean | Unstaged edit -> `{ fresh: false, stale: ["a.txt"] }`; `./a.txt` clean -> `{ fresh: true, stale: [] }` | Inherits `resolveWorkspacePath` containment |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 on working tree (uncommitted Epic 8.1-8.6 changes on top of HEAD `3477602bbc12855f3d9c18b2e9aa0294f43f438c`):
- `node --test tests/live-repo-engine.test.mjs` -> exit `0`; `99` tests across `10` suites: `97` pass, `0` fail, `2` skipped (win32-only tab/newline filename skips), `0` todo.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; `491` tests across `78` suites: `489` pass, `0` fail, `2` skipped, `0` todo (`node --test` `todo` option count; `grep -n "TODO:" tests/*.test.mjs` still finds 19 in `tests/anti-rot-engine.test.mjs` and 12 in `tests/vibecompass-transports.test.mjs`, of which only `tests/anti-rot-engine.test.mjs:418` belongs to Story 9.1); all 4 version locations synced to `0.4.0`.

Files to inspect/modify during build:
- `scripts/live-repo-engine.mjs`:
  - `:93-96` `runGit(workspaceRoot, args, input)` — reuse for `["rev-parse", "HEAD"]`.
  - `:104-116` `resolveWorkspacePath(workspaceRoot, relPath)` — reuse for key normalization in `computeFreshnessLock`.
  - `:499-510` `computeFreshnessLock(workspaceRoot, fileShas, options = {})` — update implementation and JSDoc.
  - `:529-549` `detectFileChanges(workspaceRoot, sinceBlobShas)` — keep strict `Record<relPath, string>` behavior unchanged.
- `scripts/anti-rot-engine.mjs`:
  - `:22` import `{ getFileBlobSha, batchGetBlobShas } from "./live-repo-engine.mjs"` -> replace `batchGetBlobShas` with `detectFileChanges`.
  - `:185-196` `checkFreshnessGate(workspaceRoot, fileShas)` — rewire onto `detectFileChanges(workspaceRoot, fileShas)`.
  - `:659-694` (near `loadAtlasState` / `computeLitVsFogged`) — add & export `extractLitBlobShas(litFiles)`.
- `scripts/mcp-server.mjs`:
  - `:29-44` imports from `./anti-rot-engine.mjs` — add `extractLitBlobShas`.
  - `:1242` `const freshStatus = detectFileChanges(workspaceRoot, atlasState.litFiles || {});` -> `const freshStatus = detectFileChanges(workspaceRoot, extractLitBlobShas(atlasState.litFiles));`.
- `tests/live-repo-engine.test.mjs`:
  - `:19-35` imports — add `extractLitBlobShas` from `../scripts/anti-rot-engine.mjs`.
  - `:1095-1103` `GIT_TRACE` block — move `computeFreshnessLock` out of the `directory/missing/scans` 0-spawn group into its own trace checks right below `:1102`.
  - `:1450-1475` `live-repo-engine batch SHAs and freshness` lock tests — keep `:1450` and `:1466` passing; add new cases for out-of-band edit digest change, `HEAD` commit digest change, real-repo key reordering & `./` spelling stability, raw non-string rejection in `detectFileChanges`, and `extractLitBlobShas` + `detectFileChanges` on `atlas_scan`-style `litFiles` input.
- `tests/anti-rot-engine.test.mjs`:
  - `:418-442` `TODO: compares the same SHA source on both sides of the gate` — drop `TODO:` prefix, update stale `:419-425` comment, and add a normalization/containment assertion (`./a.txt` unchanged when clean, `../outside.txt` stale) confirming the rewire onto `detectFileChanges`.
- `tests/vibecompass-transports.test.mjs`:
  - `:365-396` (and/or a new test in `vibe_debrief_atlas_scan over stdio`) — assert `atlas.freshStatus` is `{ changed: [], unchanged: [file], stale: false }` after `ratify` (and text matches `All fresh`), and becomes `{ changed: [file], unchanged: [], stale: true }` after an out-of-band edit on disk.
- `_bmad-output/initiative-vibe-debrief/tickets/epic-freshness-lock/epic-freshness-lock.md`:
  - `## Notes` (`:56-62`) — record the `checkFreshnessGate` rewire decision (`rewired onto detectFileChanges` rather than removed, preserving the Tier 0 contract while unifying on working-tree + containment semantics).

## Tasks & Acceptance

**Execution:**
- [x] `scripts/live-repo-engine.mjs` — Redesign `computeFreshnessLock(workspaceRoot, fileShas, options = {})` (`:499-510`):
  1. Guard empty/non-plain-object snapshots (`!fileShas || typeof fileShas !== "object" || Array.isArray(fileShas) || Object.keys(fileShas).length === 0`) -> return `"empty"`.
  2. Resolve git `HEAD`: if `options && typeof options === "object" && "headSha" in options`, use `options.headSha`; otherwise if `typeof workspaceRoot === "string" && workspaceRoot !== ""`, call `runGit(workspaceRoot, ["rev-parse", "HEAD"])` (returns 40-hex commit SHA or `null` for unborn/non-git/absent dirs). Normalize falsy/non-string to `"no-head"`.
  3. Normalize each `[rawKey, rawVal]` in `Object.entries(fileShas)`: `const target = resolveWorkspacePath(workspaceRoot, rawKey); const key = target ? target.rel : String(rawKey); const sha = typeof rawVal === "string" ? rawVal : "";`.
  4. Sort `[key, sha]` pairs deterministically by `key` then `sha` (code-unit order: `a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0`), build NUL-delimited payload `` `head\0${head}\0${pairs.map(([k, v]) => `${k}\0${v}`).join("\0")}` ``, and hash with the existing 32-bit FNV-1a fold returning `h.toString(16).padStart(8, "0")`.
  5. Update JSDoc on `computeFreshnessLock` documenting git `HEAD` + normalized `Record<relPath, string>` working-tree SHA digest, `"empty"` sentinel, `"no-head"` fallback, and `options.headSha`.
- [x] `scripts/anti-rot-engine.mjs` — Rewire `checkFreshnessGate` (`:185-196`) & add `extractLitBlobShas`:
  1. Replace `batchGetBlobShas` with `detectFileChanges` in the `./live-repo-engine.mjs` import (`:22`).
  2. Rewire `checkFreshnessGate(workspaceRoot, fileShas)` to `{ const { changed, stale } = detectFileChanges(workspaceRoot, fileShas); return { fresh: !stale, stale: changed }; }` and update its JSDoc to document unified working-tree + containment semantics.
  3. Export `extractLitBlobShas(litFiles)` near `loadAtlasState`/`computeLitVsFogged` (`:659+`): converts `Record<relPath, { blobSha, ... } | string>` into `Record<relPath, string>`, mapping entries without a string `blobSha` to `""` so fail-safe freshness callers still flag them changed.
- [x] `scripts/mcp-server.mjs` — Fix `atlas_scan` freshness input (`:29-44`, `:1242`):
  1. Import `extractLitBlobShas` from `./anti-rot-engine.mjs`.
  2. Change `:1242` from `detectFileChanges(workspaceRoot, atlasState.litFiles || {})` to `detectFileChanges(workspaceRoot, extractLitBlobShas(atlasState.litFiles))`.
- [x] `tests/live-repo-engine.test.mjs` — Update trace check & add Story 9.1 freshness tests:
  1. Import `extractLitBlobShas` from `../scripts/anti-rot-engine.mjs`.
  2. Update `:1098` in the `GIT_TRACE` test: keep `readLiveFile("dir")`, `readLiveFile("missing.txt")`, `extractFileSymbols`, `scanImportGraph` at 0 git spawns, and add separate trace assertions for `computeFreshnessLock` (1 `rev-parse HEAD` spawn by default, 0 spawns with `options.headSha`, 0 spawns for `{}`).
  3. Add new tests in `live-repo-engine batch SHAs and freshness` (`:1450+`):
     - Digest changes after an out-of-band working-tree edit (`batchGetBlobShas` -> `computeFreshnessLock` before vs after `repo.write(...)`).
     - Digest changes when git `HEAD` advances via commit even with identical `fileShas`.
     - Digest is stable under key reordering in a real git repo and under `./` vs plain relative spellings.
     - `detectFileChanges` continues to flag raw `{ blobSha }` objects as `changed`/`stale: true`, while `extractLitBlobShas` + `detectFileChanges` on an `atlas_scan`-style `litFiles` map reports unmodified lit files as `unchanged`/`stale: false`, flags an out-of-band-edited lit file as `changed`/`stale: true`, and flags `{ blobSha: null }` fail-safe as `changed`/`stale: true`.
- [x] `tests/anti-rot-engine.test.mjs` — Discharge `:418` (`TODO: compares the same SHA source on both sides of the gate`):
  1. Remove `TODO:` from the title (`"compares the same working-tree SHA source on both sides of the gate"`), update the stale `:419-425` comment to cite the rewire onto `detectFileChanges`, and assert `./a.txt` normalization + `../outside.txt` refusal.
- [x] `tests/vibecompass-transports.test.mjs` — Verify `vibe_debrief_atlas_scan` `freshStatus` over stdio:
  1. Assert in `ratifies a real file, persists it as Lit, and the next scan sees it` (`:365-396`) or a dedicated stdio test that `atlas_scan` on a newly ratified/lit file reports `atlas.freshStatus` as `{ changed: [], unchanged: ["src/panel-view.mjs"], stale: false }` and text matching `All fresh`, and after an out-of-band disk edit reports `changed: ["src/panel-view.mjs"]`, `stale: true`, and text matching `1 stale files`.
- [x] `_bmad-output/initiative-vibe-debrief/tickets/epic-freshness-lock/epic-freshness-lock.md` — Record the `checkFreshnessGate` rewire decision in `## Notes` (`:59`).

**Acceptance Criteria:**
- Given a git repository with tracked files, when an out-of-band working-tree edit occurs and `batchGetBlobShas` + `computeFreshnessLock` re-run, then the digest changes.
- Given a git repository where a new commit advances `HEAD` while the watched `fileShas` map is unchanged, when `computeFreshnessLock` runs, then the digest changes.
- Given two snapshots with identical keys/SHAs in reversed insertion order (or `./path` vs `path`), when `computeFreshnessLock` runs, then both produce the exact same 8-char hex digest.
- Given an `atlas_scan`-style `litFiles` map (`{ [path]: { blobSha, litAtMs, inspectedSymbols, aiChurnSinceLit } }`), when `vibe_debrief_atlas_scan` runs over stdio (or `extractLitBlobShas` feeds `detectFileChanges`), then unmodified lit files are `unchanged` (`stale: false`), and an out-of-band-edited lit file is `changed` (`stale: true`).
- Given `checkFreshnessGate`, when called on an unstaged working-tree edit or normalized/escaping keys, then it delegates to `detectFileChanges` and returns `{ fresh, stale }` consistently, with `tests/anti-rot-engine.test.mjs:418` no longer marked `TODO:`.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/live-repo-engine.test.mjs` -> exit `0`, 0 fail, 0 todo, including new out-of-band edit, `HEAD` commit, key-reordering, and `atlas_scan`-style `litFiles` freshness tests.
- `node --test tests/anti-rot-engine.test.mjs` -> exit `0`, 0 fail, `compares the same working-tree SHA source on both sides of the gate` passing without `TODO:`.
- `node --test tests/vibecompass-transports.test.mjs` -> exit `0`, 0 fail, `atlas_scan` `freshStatus` verified fresh after `ratify` and stale after out-of-band edit.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`, 0 fail, all 4 version locations synced to `0.4.0`.
