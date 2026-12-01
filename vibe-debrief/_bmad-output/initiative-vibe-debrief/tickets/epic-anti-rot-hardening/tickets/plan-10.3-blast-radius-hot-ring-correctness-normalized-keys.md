---
title: 'Blast radius & hot ring correctness with normalized keys'
type: feature
ticket: 3
story: '10.3'
created: '2026-11-30'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
covers: [R3, RULE-1]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/epic-anti-rot-hardening.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - 'scripts/anti-rot-engine.mjs'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'tests/anti-rot-engine.test.mjs'
  - 'tests/vibecompass-transports.test.mjs'
warnings:
  - 'Baseline is HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 PLUS uncommitted Story 10.1 and Story 10.2 working-tree changes (scripts/anti-rot-engine.mjs +327 lines, tests/anti-rot-engine.test.mjs +693 lines; plan-10.1 and plan-10.2 record status done while tickets.toml still shows Story 10.2 in-progress). Every line number in this plan refers to that working tree. Ticket line refs (scripts/anti-rot-engine.mjs:145-180, :377-414, :383; tests/anti-rot-engine.test.mjs:666) are stale (now :378-422, :635-672, and test :671).'
  - 'Investigation finding: two parts of R3 partially landed before HEAD — the `if (!importGraph)` guard in computeBlastRadius (:635-672) is already gone, and buildHotRing (:378-422) already normalizes touchedFiles via a local normalizePathKey (:263-273) and honors scope "touched" vs "1-hop". Both Story 10.3 TODO tests (:378, :671) currently PASS (node --test tests/anti-rot-engine.test.mjs: 93/93 pass, 0 fail, 0 node:test todo), but still carry "TODO: " prefixes, stale pre-fix comments, and incomplete assertions. Seven live Story 10.3 defects remain and were reproduced against the working tree on 2026-11-30: (1) buildHotRing ignores scope "full" (returns identical files and scope "1-hop"); (2) normalizePathKey (:263-273) does not build on Epic 8.1 resolveWorkspacePath — escaping relative paths ("../outside.js"), internal ".." ("src/sub/../a.js"), symlinks, NUL bytes, leading "-", and "." are neither collapsed nor refused; (3) buildHotRing (:399-418) does not normalize cache.importGraph keys/targets or cache.blobShaMap keys, silently missing backslash-keyed importers and utility files; (4) computeBlastRadius (:635-672) only replaces "\\" on filePath and leaves graph entries raw, so absolute paths, "./" prefixes, internal "..", and backslash/absolute graph keys all yield fanIn 0, escaping paths are not refused, and reverseEdges uses a plain {} vulnerable to prototype keys; (5) computeLitVsFogged (:957-994) performs zero path normalization — backslash/absolute/"./" hotRing entries miss atlas.litFiles/provenanceLedger and duplicate in output arrays; (6) autoClearFog (:999-1011) stores raw backslash/absolute/escaping keys; (7) updateFogLedger (:916-951) and reconcileFogForRebase (:1017-1032) use raw keys so AI edits on "src/a.js" fail to un-lit "src\\a.js" and rebase misses non-canonical keys.'
  - 'Contract clarification on `crossModule`: tickets.toml:33-34 prose says "crossModule false" / "crossModule true" informally, whereas scripts/anti-rot-engine.mjs:655-671 and all three existing blast-radius tests (tests/anti-rot-engine.test.mjs:629, :644, :688) define `crossModule` as a non-negative integer count of cross-directory importers (0 local-only; 2 for { "x/b.js": ["lib/a.js"], "y/c.js": ["lib/a.js"] }; escalated via crossModule >= 3 -> 2 rings, >= 5 -> 3 rings). Keep `crossModule` as a numeric count (truthy 2 > 0 for the findings fixture, 0 for local-only); NEVER change its type to boolean.'
  - 'Cross-platform POSIX/CI normalization pitfall: on Linux/macOS (where CI runs Node 22), path.resolve treats "\\" as a literal filename character rather than a separator. Relative candidates must convert "\\" to "/" BEFORE delegating to resolveWorkspacePath so "..\\outside.js" is refused and "src\\sub\\..\\a.js" collapses to "src/a.js" identically on Linux CI and Windows.'
deferred:
  - 'Story 10.4 (R4): Index-cache population (importGraph/blobShaMap/fingerprints) and detectReuseAndRegrets fixes, plus converting TODO tests at tests/anti-rot-engine.test.mjs:569, :587, :604.'
  - 'Story 10.5 (R5): Provenance and Big-5 heuristic fixes, plus converting TODO tests at tests/anti-rot-engine.test.mjs:724, :737, :781, :791, :803.'
  - 'Epic 11 Story 3: classifyEdit newest-entry/timestamp fix, plus converting TODO test at tests/anti-rot-engine.test.mjs:307.'
  - 'Epic 12 (epic-atlas-tool-validation): MCP tool-layer validation tests (tests/vibecompass-transports.test.mjs:299, :323) and remaining engine/tool TODO tests at tests/anti-rot-engine.test.mjs:1107, :1250, :1270.'
  - 'extractLitBlobShas (scripts/anti-rot-engine.mjs:893-908): intentionally untouched; Story 9.1 preserves raw caller key spellings for detectFileChanges stale reporting.'
---

<intent-contract>

## Intent

**Problem:** Graph analysis, hot-ring construction, and lit/fog atlas operations in `scripts/anti-rot-engine.mjs` do not consistently normalize and contain workspace paths through Epic 8.1's `resolveWorkspacePath`, and `buildHotRing` ignores `scope: "full"`. Specifically:
1. `normalizePathKey` (`scripts/anti-rot-engine.mjs:263-273`) does not delegate to `resolveWorkspacePath` (`scripts/live-repo-engine.mjs:103-144`), allowing relative escapes (`../outside.js`, `..\outside.js`), uncollapsed `..` segments (`src/sub/../a.js`), escaping symlinks, NUL bytes, leading `-`, and `.` through unchecked.
2. `buildHotRing` (`:378-422`) treats `scope: "full"` identically to `"1-hop"` (returning the exact same `files` and even misreporting `scope: "1-hop"`), failing the requirement that `"touched"`, `"1-hop"`, and `"full"` each visibly change `hotRing.files`. It also leaves `cache.importGraph` keys/targets and `cache.blobShaMap` keys unnormalized, silently missing backslash-keyed importers and utility files.
3. `computeBlastRadius` (`:635-672`) only runs `.replace(/\\/g, "/")` on `filePath` and never normalizes `filePath` or `graph` keys/targets through `normalizePathKey`: absolute paths (`join(root, "lib", "a.js")`), `./lib/a.js`, internal `..`, and backslash/absolute graph entries all yield `fanIn: 0`; escaping paths are not refused; duplicate spellings of the same importer double-count `fanIn`; and `reverseEdges` uses a plain `{}` vulnerable to prototype keys.
4. Lit/fog lookups and mutators (`computeLitVsFogged` `:957-994`, `autoClearFog` `:999-1011`, `updateFogLedger` `:916-951`, `reconcileFogForRebase` `:1017-1032`) perform zero path normalization, so `src\a.js`, `./src/a.js`, or absolute paths inside `workspaceRoot` silently miss forward-slash atlas keys, fail to roll fog back, or create duplicate ring/atlas entries.
5. Both Story 10.3 `TODO:` tests (`tests/anti-rot-engine.test.mjs:378` and `:671`) still carry `"TODO: "` prefixes, stale pre-fix comments, and incomplete assertions that do not verify absolute paths, cached-vs-explicit graph parity, all three hot-ring scopes, or lit/fog key normalization.

**Approach:**
1. Import `resolveWorkspacePath` from `./live-repo-engine.mjs` (alongside `getFileBlobSha` and `detectFileChanges` at `scripts/anti-rot-engine.mjs:22`) and `realpathSync` from `node:fs` (`:18`). Rework internal `normalizePathKey(workspaceRoot, value)` (`:263-273`) so it handles both workspace-relative inputs (converting `\` → `/` before calling `resolveWorkspacePath` for cross-platform POSIX/win32 safety) and absolute paths inside `workspaceRoot` (converting via `relative(resolve(workspaceRoot), resolve(value))`, with a `realpathSync(root)` fallback for symlinked temp roots, then delegating to `resolveWorkspacePath`). Any non-string, empty string, NUL byte, leading `-`, root itself, foreign drive letter on POSIX, or escaping path/symlink returns `null`.
2. Update `buildHotRing` (`:378-422`):
   - Validate/normalize `ringScope` to `"touched" | "1-hop" | "full"` (unknown values fall back to `"1-hop"`).
   - Normalize all `touchedFiles` via `normalizePathKey`, deduplicating into `ring`.
   - Normalize every `srcPath` and target in `cache.importGraph` and every `relPath` in `cache.blobShaMap` via `normalizePathKey` when expanding the ring.
   - Honor all three scopes distinctly:
     - `"touched"`: normalized `touchedFiles` only.
     - `"1-hop"` (default): normalized `touchedFiles` + normalized 1-hop importers from `cache.importGraph` + normalized `includeDirs` files from `cache.blobShaMap` whose top directory is not in `touchedTopDirs`.
     - `"full"`: normalized `touchedFiles` + 1-hop importers + utility `includeDirs` + all remaining normalized workspace files present in `cache.blobShaMap` and `cache.importGraph` (both sources and targets), in priority order up to `maxScan`.
   - Return `scope: ring.size >= maxScan ? "partial" : normalizedScope` (preserving existing `maxScan` cap behavior while accurately reporting `"touched"`, `"1-hop"`, or `"full"` when under budget).
3. Update `computeBlastRadius` (`:635-672`):
   - Keep unconditional reverse-edge construction from `graph = importGraph || cache.importGraph` (never reintroduce `if (!importGraph)`).
   - Normalize `filePath` via `normalizePathKey(workspaceRoot, filePath)`. If `null` (missing, non-string, or escaping workspace), return `{ fanIn: 0, crossModule: 0, repoWide: false, contourRings: 1 }` without throwing.
   - Use `new Map()` for `reverseEdges` (prototype-safe), normalizing every `src` and `tgt` via `normalizePathKey(workspaceRoot, ...)` and skipping invalid/escaping entries.
   - Keep `crossModule` as a numeric count of cross-directory importers (`impDir !== fileDir`) and keep existing `contourRings` (`1 | 2 | 3`) and `repoWide` (`fanIn >= 10`) thresholds unchanged.
4. Normalize path keys across the lit/fog lookups and mutators:
   - `computeLitVsFogged` (`:957-994`): build prototype-safe normalized lookup maps (`Map`) over `atlas.litFiles` and `atlas.provenanceLedger` (preferring canonical forward-slash keys if both canonical and legacy raw spellings coexist), normalize and deduplicate `hotRing.files` via `normalizePathKey`, and populate `lit`, `fogged`, `neutral`, and `map` with canonical posix keys.
   - `autoClearFog` (`:999-1011`): normalize `relPath` via `normalizePathKey`; return `false` if `null` (escaping/invalid path refuses mutation); write under the canonical key.
   - `updateFogLedger` (`:916-951`): normalize each `changedFiles` entry's `relPath` via `normalizePathKey`; skip entries that normalize to `null`; on `source === "ai"`, also delete any legacy unnormalized key in `atlas.litFiles` whose `normalizePathKey` equals `key` so fog always rolls back cleanly.
   - `reconcileFogForRebase` (`:1017-1032`): normalize `oldBlobShas` and `newBlobShas` keys via `normalizePathKey` and match against normalized `atlas.litFiles` entries (migrating any matched legacy key to canonical key or updating in place).
5. Convert the two Story 10.3 `TODO:` tests in `tests/anti-rot-engine.test.mjs` (`:378` and `:671`), refresh their stale comments, and add targeted tests covering all three hot-ring scopes, cached-vs-explicit blast radius parity, backslash/absolute/`./`/escaping/prototype-key inputs across `buildHotRing`, `computeBlastRadius`, and lit/fog functions.

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; no `package.json`), and `scripts/anti-rot-engine.mjs` stays pure with respect to stdio (zero `stdout`/`stderr` writes).
- Delegate containment and canonical forward-slash normalization to Epic 8.1's `resolveWorkspacePath` (`scripts/live-repo-engine.mjs:103-144`); never duplicate ad-hoc symlink or `..` checks.
- Convert `\` → `/` on relative candidates BEFORE calling `resolveWorkspacePath` so behavior is identical on Windows and Linux CI.
- Build reverse edges in `computeBlastRadius` unconditionally from the resolved graph (`importGraph || cache.importGraph`) — never guard on `if (!importGraph)`.
- Keep `crossModule` in `computeBlastRadius` as a non-negative integer count (matching existing engine `:655-671` and tests `:629, :644, :688`).
- Keep every existing export name and positional parameter signature unchanged.
- Ensure every path key emitted in `buildHotRing().files`, `computeLitVsFogged().{lit,fogged,neutral,map}`, and persisted by `autoClearFog`/`updateFogLedger`/`reconcileFogForRebase` is forward-slash workspace-relative and deduplicated.
- Keep all existing passing tests green (including `tests/anti-rot-engine.test.mjs:333-376`, `:622-669`, `:1042-1170` and `tests/vibecompass-transports.test.mjs`).

**Never:**
- Never change `crossModule` from a numeric count to a boolean.
- Never allow an escaping path (`../outside.js`, `..\outside.js`, absolute path outside `workspaceRoot`, or symlink escaping `workspaceRoot`) into `hotRing.files`, `reverseEdges`, `atlas.litFiles`, `atlas.humanDecided`, or `atlas.provenanceLedger`.
- Never mutate or break `extractLitBlobShas` (`scripts/anti-rot-engine.mjs:893-908`) — it is Story 9.1's raw-key mapper for `detectFileChanges`.
- Never touch `scripts/mcp-server.mjs` or `tests/vibecompass-transports.test.mjs` in this story (Epic 12 owns MCP tool validation tests; `mcp-server.mjs:1235-1263` already passes `scope` to `buildHotRing`).
- Never convert or touch the 12 `TODO:` tests owned by other stories (`tests/anti-rot-engine.test.mjs:307, :569, :587, :604, :724, :737, :781, :791, :803, :1107, :1250, :1270`).
- Never implement Story 10.4 cache population/reuse fixes or Story 10.5 provenance/Big-5 fixes in this story.
- Never mark ticket `10.3` done in `tickets.toml` during planning; planning halts at `ready-for-dev`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| `normalizePathKey` relative spellings | `"src\\a.js"`, `"./src/a.js"`, `"src/sub/../a.js"`, `"src\\sub\\..\\a.js"`, `"src//a.js"` | All return `"src/a.js"` on both win32 and POSIX | Never throws |
| `normalizePathKey` absolute inside workspace | `join(root, "lib", "a.js")` (and symlinked-root realpath variant) | Returns `"lib/a.js"` | Never throws |
| `normalizePathKey` escaping / hostile / invalid | `"../outside.js"`, `"..\\outside.js"`, `join(dirname(root), "out.js")`, `"/etc/passwd"`, `"C:\\outside\\x.js"`, symlink pointing outside `root`, `"."`, `""`, `"-flag"`, `"a\0b"`, `42`, `null`, `{}` | All return `null` | Never throws |
| `buildHotRing` scope `"touched"` | Cache has 1-hop importer `src/app.js`, 2-hop `src/entry.js`, utility `utils/h.js`, sibling `lib/other.js`, unrelated `feat/x.js`; `touchedFiles: ["lib/util.js"]`, `scope: "touched"` | `{ files: ["lib/util.js"], scope: "touched" }` | Never throws |
| `buildHotRing` scope `"1-hop"` (default) | Same cache & `touchedFiles: ["lib/util.js"]`, `scope: "1-hop"` (or omitted) | `{ files: ["lib/util.js", "src/app.js", "utils/h.js"], scope: "1-hop" }` — includes 1-hop importers and non-touched `includeDirs`, excludes 2-hop / same-top-dir / unrelated | Never throws |
| `buildHotRing` scope `"full"` | Same cache & `touchedFiles: ["lib/util.js"]`, `scope: "full"` | `files` includes touched + 1-hop + utility + all remaining indexed files (`lib/other.js`, `src/entry.js`, `feat/x.js`, graph targets), `scope: "full"` (or `"partial"` if capped at `maxScan`); strictly larger than `"1-hop"` | Never throws |
| `buildHotRing` mixed duplicate & backslash inputs | `touchedFiles: ["lib\\util.js", join(root, "lib", "util.js"), "./lib/util.js", "../outside.js"]`; cache has `{ "src\\app.js": ["lib\\util.js"] }` and `blobShaMap` has `{ "utils\\h.js": "s" }` | Deduplicated canonical `["lib/util.js", "src/app.js", "utils/h.js"]`; zero duplicates, zero backslashes, zero escapes | Escapes silently dropped |
| `buildHotRing` `maxScan` cap | Any scope when `ring.size >= maxScan` | `files.length <= maxScan`, `scope: "partial"` | Preserves `:351-360` |
| `computeBlastRadius` findings fixture (explicit & cached) | `{ "x/b.js": ["lib/a.js"], "y/c.js": ["lib/a.js"] }`, target `"lib/a.js"`, `"lib\\a.js"`, `"./lib/a.js"`, `join(root, "lib", "a.js")` | Both explicit argument and cached `importGraph` return `{ fanIn: 2, crossModule: 2, repoWide: false, contourRings: 1 }` (`crossModule > 0` truthy) | Never throws |
| `computeBlastRadius` backslash / duplicate graph entries | `{ "x\\b.js": ["lib\\a.js"], "x/b.js": ["./lib/a.js"], "y/c.js": [join(root, "lib", "a.js")] }` | `"x\\b.js"` and `"x/b.js"` collapse to one importer `"x/b.js"` → `fanIn: 2, crossModule: 2` | Never throws |
| `computeBlastRadius` escaping / invalid / prototype key | `filePath`: `"../outside.js"`, `""`, `null`, `42`, or `"constructor"` / `"toString"` | Escaping/invalid returns `{ fanIn: 0, crossModule: 0, repoWide: false, contourRings: 1 }`; prototype-named files work safely via `Map` without colliding with `Object.prototype` | Never throws |
| `computeLitVsFogged` backslash / absolute / duplicate ring inputs | Atlas has `litFiles["src/a.js"]` (matching disk SHA) and `provenanceLedger["src/b.js"] = "ai-proposed"`; `hotRing.files` has `["src\\a.js", join(root, "src", "a.js"), "./src/b.js", "../outside.js"]` | `lit: ["src/a.js"]`, `fogged: ["src/b.js"]`, `neutral: []`, `map: { "src/a.js": "lit", "src/b.js": "fogged" }` — zero misses, zero duplicates, escape dropped | Never throws |
| `computeLitVsFogged` legacy backslash key in atlas | Caller passes `atlasState` with `provenanceLedger: { "src\\a.js": "human-decided" }`; `hotRing.files: ["src/a.js"]` | Matches via normalized lookup → `lit: ["src/a.js"]` | Never throws |
| `autoClearFog` normalized & escaping inputs | `autoClearFog(root, "src\\a.js", "sha-1")`, `autoClearFog(root, join(root, "src", "b.js"), "sha-2")`, `autoClearFog(root, "../outside.js", "sha-3")` | First two return `true` and store under `"src/a.js"` and `"src/b.js"`; third returns `false` without mutating atlas | Never throws |
| `updateFogLedger` normalized AI rollback & human writes | Atlas has `"src/a.js"` (or legacy `"src\\a.js"`) lit; `updateFogLedger` receives `{ relPath: "src\\a.js", blobSha: "new", source: "ai" }` and `{ relPath: join(root, "src", "h.js"), blobSha: "h1", source: "ide" }` | `"src/a.js"` (and any legacy `"src\\a.js"`) removed from `litFiles`, `provenanceLedger["src/a.js"] === "ai-proposed"`; `"src/h.js"` stored under canonical key in `litFiles`/`humanDecided`/`provenanceLedger` | Escaping items skipped |
| `reconcileFogForRebase` normalized keys | Atlas has `"src/moved.js"` with `"old-1"`; `oldBlobShas: { "src\\moved.js": "old-1" }`, `newBlobShas: { "./src/moved.js": "new-1" }` | `atlas.litFiles["src/moved.js"].blobSha === "new-1"` | Never throws |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 on the working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Story 10.1 & Story 10.2 edits):
- `node --test tests/anti-rot-engine.test.mjs` → exit `0`; `93` tests across `13` suites: `93` pass, `0` fail, `0` skipped, `0` node:test todo (`14` tests still carry `"TODO: "` title prefixes; `:378` and `:671` are Story 10.3's and both currently pass).
- Temp-workspace repro script executed against the working-tree engine confirmed all 7 live defects:
  - `buildHotRing` `scope: "full"` returned `{ files: ['lib/util.js', 'src/app.js'], scope: '1-hop' }` (identical to `scope: "1-hop"`).
  - `buildHotRing` `touchedFiles: ["../outside.js", "src/sub/../a.js", join(root, "lib", "util.js")]` returned `['../outside.js', 'src/sub/../a.js', 'lib/util.js']` (escape not refused, `..` not collapsed).
  - `buildHotRing` with `importGraph: { "win\\importer.js": ["src\\a.js"] }` and `blobShaMap: { "utils\\helper.js": "s7" }` missed both `"win/importer.js"` and `"utils/helper.js"`.
  - `computeBlastRadius` with `join(root, "lib", "a.js")`, `"./lib/a.js"`, or backslash graph `{ "x\\b.js": ["lib\\a.js"], "y/c.js": ["./lib/a.js"] }` returned `fanIn: 0, crossModule: 0`; `"../outside.js"` returned `fanIn: 1`.
  - `computeLitVsFogged` with `["src\\a.js", join(root, "src", "a.js"), "./src/a.js"]` missed `provenanceLedger["src/a.js"]` and returned 3 duplicate neutral entries.
  - `autoClearFog(root, "src\\a.js", "sha-win")` wrote `litFiles["src\\a.js"]`, and `updateFogLedger` on `"src/a.js"` (`source: "ai"`) failed to clear it.

Files to modify during build:
- `scripts/anti-rot-engine.mjs`:
  - `:18` — add `realpathSync` to the `node:fs` import (used only for the symlinked-`workspaceRoot` absolute-path fallback inside `normalizePathKey`).
  - `:22` — import `resolveWorkspacePath` from `./live-repo-engine.mjs` alongside `getFileBlobSha` and `detectFileChanges`.
  - `:263-273` `normalizePathKey(workspaceRoot, value)` — rewrite to compose directly on Epic 8.1's `resolveWorkspacePath`:
    - Guard non-string/empty `workspaceRoot` or `value` and NUL bytes (`\0`).
    - Detect absolute-looking inputs (`isAbsolute(value) || /^[a-zA-Z]:/.test(value) || /^[\\/]/.test(value)`). On non-win32, immediately return `null` for drive-letter paths (`/^[a-zA-Z]:/`). Otherwise compute `rel = relative(resolve(workspaceRoot), resolve(value))`, falling back once to `relative(realpathSync(resolve(workspaceRoot)), resolve(value))` when `rel` is empty/absolute/`..` (handles macOS `/var` → `/private/var` temp dirs). Reject if still empty/absolute/`..`.
    - Convert `\` → `/` on the relative candidate BEFORE calling `resolveWorkspacePath(workspaceRoot, candidate)` so `..\\outside.js` is refused and `src\\sub\\..\\a.js` collapses cleanly on both Linux CI and Windows.
    - Return `resolveWorkspacePath(workspaceRoot, candidate)?.rel || null`.
  - `:378-422` `buildHotRing(workspaceRoot, options = {})`:
    - Normalize `ringScope`: `const requestedScope = ringScope === "touched" || ringScope === "1-hop" || ringScope === "full" ? ringScope : "1-hop";`.
    - Normalize `touchedFiles` via `normalizePathKey` (already deduplicated into `touched` / `ring`).
    - When `requestedScope !== "touched"`:
      - Build normalized 1-hop reverse lookup while iterating `cache.importGraph`: normalize `srcPath` and each `imp` in `imports` via `normalizePathKey`; if `imp` is in `touchedSet`, add normalized `srcPath` to `ring` (respecting `maxScan`).
      - For `cache.blobShaMap`: normalize each `relPath` via `normalizePathKey`; add if `parts.length > 1 && includeDirs.includes(parts[0]) && !touchedTopDirs.has(parts[0])` (respecting `maxScan`).
    - When `requestedScope === "full"` and `ring.size < maxScan`:
      - Add every remaining normalized key from `cache.blobShaMap` up to `maxScan`.
      - If still under `maxScan`, add every remaining normalized `srcPath` and normalized target from `cache.importGraph` up to `maxScan`.
    - Compute `const scope = ring.size >= maxScan ? "partial" : requestedScope;` and return `{ files: [...ring].slice(0, maxScan), scope }`.
  - `:635-672` `computeBlastRadius(workspaceRoot, filePath, importGraph)`:
    - Normalize target first: `const targetKey = normalizePathKey(workspaceRoot, filePath);`. If `!targetKey`, immediately return `{ fanIn: 0, crossModule: 0, repoWide: false, contourRings: 1 }`.
    - Resolve `graph = importGraph || cache.importGraph` (load cache only if `importGraph` is omitted/falsy, or keep existing resolution — skipping `loadIndexCache` when `importGraph` is explicitly supplied is even cleaner and avoids unnecessary disk I/O while keeping identical behavior).
    - Build `const reverseEdges = new Map()` unconditionally from `Object.entries(graph || {})`: normalize `src` via `normalizePathKey(workspaceRoot, rawSrc)` (skip if `null`); for each `rawTgt` in `targets`, normalize via `normalizePathKey(workspaceRoot, rawTgt)` (skip if `null`) and add `src` to `reverseEdges.get(tgt)`.
    - Look up `importers = reverseEdges.get(targetKey) || new Set()`, compute `fanIn = importers.size`, numeric `crossModule` (`impDir !== fileDir`), `repoWide: fanIn >= 10`, and `contourRings` (`1 | 2 | 3`).
  - `:916-951` `updateFogLedger(workspaceRoot, changedFiles, attributionLedger = [])`:
    - Iterate `for (const item of Array.isArray(changedFiles) ? changedFiles : [])`, compute `const key = normalizePathKey(workspaceRoot, item?.relPath); if (!key) continue;`.
    - For `source === "ai"`: delete `atlas.litFiles[key]` and also remove any legacy key in `atlas.litFiles` where `normalizePathKey(workspaceRoot, k) === key`; set `atlas.provenanceLedger[key] = "ai-proposed"`.
    - For `source === "human" || source === "ide"`: write `atlas.litFiles[key]`, `atlas.humanDecided[key]`, and `atlas.provenanceLedger[key]`.
  - `:957-994` `computeLitVsFogged(workspaceRoot, atlasState, hotRing)`:
    - Build normalized lookup maps (`litByKey = new Map()`, `provByKey = new Map()`) from `atlas.litFiles` and `atlas.provenanceLedger` (mapping each key via `normalizePathKey(workspaceRoot, rawKey)`, preferring an exact canonical key `rawKey === normalized` over a legacy raw spelling if both exist).
    - Iterate `hotRing?.files || []`: normalize via `normalizePathKey(workspaceRoot, rawPath)`; skip if `null` or already in `seen` (`Set`); look up `litByKey.get(key)` and `provByKey.get(key)` and call `getFileBlobSha(workspaceRoot, key)`.
    - Record canonical `key` in `lit` / `fogged` / `neutral` and `map[key]`.
  - `:999-1011` `autoClearFog(workspaceRoot, relPath, blobSha)`:
    - Validate `blobSha` is a non-empty string, normalize `const key = normalizePathKey(workspaceRoot, relPath); if (!key) return false;`, store under `atlas.litFiles[key]` and `atlas.provenanceLedger[key]`.
  - `:1017-1032` `reconcileFogForRebase(workspaceRoot, oldBlobShas = {}, newBlobShas = {})`:
    - Build normalized maps for `oldShas` and `newShas` via `normalizePathKey(workspaceRoot, rawKey)`.
    - Index `atlas.litFiles` by normalized key (preferring canonical) so a rebase match updates the canonical `atlas.litFiles[key]` entry (migrating any legacy raw key to `key` if matched).
- `tests/anti-rot-engine.test.mjs`:
  - `:378-398` `"TODO: normalizes backslash and absolute paths to the indexed posix key"` → convert: drop `"TODO: "`, update the stale comment, keep the `"lib\\util.js"` assertion, and extend to assert:
    - absolute path `join(workspace.root, "lib", "util.js")` resolves to the identical `["lib/util.js", "src/app.js"]`;
    - mixed duplicate inputs (`"lib\\util.js"`, `join(workspace.root, "lib", "util.js")`, `"./lib/util.js"`, `"lib/sub/../util.js"`) deduplicate to one `"lib/util.js"`;
    - escaping inputs (`"../outside.js"`, `"..\\outside.js"`, `join(dirname(workspace.root), "outside.js")`) are excluded;
    - backslash keys inside cached `importGraph` and `blobShaMap` normalize and match.
  - NEW test in `"anti-rot-engine hot ring and freshness gate"` suite: `"honors touched, 1-hop, and full scope values with distinct file sets"` — seeds a multi-hop cache (touched `lib/util.js`, 1-hop `src/app.js`, 2-hop `src/entry.js`, utility `utils/helpers.mjs`, sibling `lib/other.js`, unrelated `features/dash.js`) and verifies:
    - `scope: "touched"` → `["lib/util.js"]`, `ring.scope === "touched"`;
    - `scope: "1-hop"` → includes `"lib/util.js"`, `"src/app.js"`, `"utils/helpers.mjs"`, excludes `"src/entry.js"`, `"lib/other.js"`, `"features/dash.js"`, `ring.scope === "1-hop"`;
    - `scope: "full"` → includes all indexed files (`"src/entry.js"`, `"lib/other.js"`, `"features/dash.js"` in addition to 1-hop), `ring.scope === "full"`;
    - `touched.files.length < oneHop.files.length < full.files.length` (each scope visibly changes `hotRing.files`), plus `maxScan` still caps `scope: "full"` to `scope: "partial"`.
  - `:671-692` `"TODO: honors an explicitly supplied import graph"` → convert: drop `"TODO: "`, update the stale comment, verify the findings fixture `{ "x/b.js": ["lib/a.js"], "y/c.js": ["lib/a.js"] }` returns `{ fanIn: 2, crossModule: 2, repoWide: false, contourRings: 1 }` BOTH when passed explicitly AND when loaded from cache, and verify `"lib\\a.js"`, `"./lib/a.js"`, and `join(workspace.root, "lib", "a.js")` produce the exact same result.
  - NEW test in `"anti-rot-engine blast radius"` suite: `"normalizes backslash/absolute graph keys, deduplicates importer spellings, and refuses escaping paths"` — tests `{ "x\\b.js": ["lib\\a.js"], "x/b.js": ["./lib/a.js"], "y/c.js": [join(workspace.root, "lib", "a.js")] }` → `fanIn: 2, crossModule: 2`; escaping `"../outside.js"` and non-string inputs return zero blast radius; `"constructor"`/`"toString"` filenames work safely.
  - NEW test in `"anti-rot-engine atlas state"` suite: `"normalizes backslash and absolute paths across lit/fog lookups and mutators"` — verifies:
    - `autoClearFog(root, "src\\a.js", sha)` writes canonical `"src/a.js"` and refuses `"../outside.js"` (returns `false`);
    - `computeLitVsFogged` with `hotRing.files: ["src\\a.js", join(root, "src", "a.js"), "./src/a.js", "../outside.js"]` matches canonical `"src/a.js"` once with zero duplicates and drops the escape;
    - `computeLitVsFogged` matches a legacy backslash key in caller-supplied `atlasState`;
    - `updateFogLedger` with `"src\\a.js"` (`source: "ai"`) rolls fog back on canonical `"src/a.js"` (and vice versa);
    - `reconcileFogForRebase` matches `"src\\moved.js"` / `"./src/moved.js"` against canonical `"src/moved.js"`.
- Read-only references (do not modify):
  - `scripts/live-repo-engine.mjs:103-144` — Epic 8.1 `resolveWorkspacePath` containment & symlink-safe normalization contract.
  - `scripts/mcp-server.mjs:1234-1264` — `vibe_debrief_atlas_scan` caller passing `scope` into `buildHotRing`, then `computeLitVsFogged` and `computeBlastRadius`.
  - `tests/vibecompass-transports.test.mjs:323-357` — MCP-level scope test (Epic 12).
  - `_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/epic-anti-rot-hardening.md:30` — R3 requirement text.

## Tasks & Acceptance

**Execution:**
- [ ] `scripts/anti-rot-engine.mjs` — import `realpathSync` (`:18`) and `resolveWorkspacePath` from `./live-repo-engine.mjs` (`:22`); replace `normalizePathKey` (`:263-273`) to delegate containment and canonical forward-slash normalization to `resolveWorkspacePath` (handling absolute paths inside `workspaceRoot` and converting `\` → `/` before `resolveWorkspacePath` for POSIX/win32 parity).
- [ ] `scripts/anti-rot-engine.mjs` — update `buildHotRing` (`:378-422`) to normalize `cache.importGraph` and `cache.blobShaMap` keys/targets via `normalizePathKey` and honor all three scopes (`"touched"`, `"1-hop"`, `"full"`, plus `"partial"` on `maxScan` cap).
- [ ] `scripts/anti-rot-engine.mjs` — update `computeBlastRadius` (`:635-672`) to normalize `filePath` and every graph source/target via `normalizePathKey`, use a prototype-safe `Map` for `reverseEdges`, build reverse edges unconditionally, return zero blast radius for invalid/escaping paths, and preserve numeric `crossModule`.
- [ ] `scripts/anti-rot-engine.mjs` — normalize path keys via `normalizePathKey` across `updateFogLedger` (`:916-951`), `computeLitVsFogged` (`:957-994`), `autoClearFog` (`:999-1011`), and `reconcileFogForRebase` (`:1017-1032`), deduplicating `computeLitVsFogged` outputs and refusing escaping paths.
- [ ] `tests/anti-rot-engine.test.mjs` — convert `:378` and `:671` (drop `"TODO: "`, update stale comments, expand assertions) and add the three new tests covering all three hot-ring scopes, blast-radius normalization/containment/Map safety, and lit/fog path normalization.
- [ ] Run the Verification commands and confirm zero regressions across the full gate and version-sync check.

**Acceptance Criteria:**
- Given the findings fixture `{ "x/b.js": ["lib/a.js"], "y/c.js": ["lib/a.js"] }`, when `computeBlastRadius` is called for `"lib/a.js"`, `"lib\\a.js"`, `"./lib/a.js"`, or `join(root, "lib", "a.js")` — both with the graph passed explicitly AND with the graph cached in the index — then every call returns `{ fanIn: 2, crossModule: 2, repoWide: false, contourRings: 1 }` (`fanIn === 2`, `crossModule > 0`).
- Given a graph containing backslash, `./`, absolute, or duplicate-spelling importer keys (`"x\\b.js"` and `"x/b.js"`), when `computeBlastRadius` runs, then keys normalize to canonical posix form, duplicate importer spellings are counted once, escaping targets return zero blast radius, and prototype-named keys (`"constructor"`, `"toString"`) do not throw or miscount.
- Given a seeded cache with touched, 1-hop, 2-hop, utility, sibling, and unrelated files, when `buildHotRing` runs with `scope: "touched"`, `scope: "1-hop"`, and `scope: "full"`, then each scope returns a visibly distinct `hotRing.files` array (`touched ⊂ 1-hop ⊂ full`) and reports the matching `ring.scope` (or `"partial"` when `ring.size >= maxScan`).
- Given backslash (`"src\\a.js"`, `"lib\\util.js"`), `./`, internal `..`, and absolute caller paths inside `workspaceRoot`, when passed to `buildHotRing`, `autoClearFog`, `computeLitVsFogged`, `updateFogLedger`, or `reconcileFogForRebase`, then all resolve to the single canonical forward-slash key with zero missed lookups and zero duplicate ring entries.
- Given escaping paths (`"../outside.js"`, `"..\\outside.js"`, absolute paths outside `workspaceRoot`, or escaping symlinks), when passed to `buildHotRing`, `computeBlastRadius`, `computeLitVsFogged`, `autoClearFog`, `updateFogLedger`, or `reconcileFogForRebase`, then they are refused (`autoClearFog` returns `false`; ring/atlas never record them; `computeBlastRadius` returns zero blast radius).
- Given `tests/anti-rot-engine.test.mjs`, the two Story 10.3 tests (`normalizes backslash and absolute paths to the indexed posix key` and `honors an explicitly supplied import graph`) pass with no `"TODO: "` prefix, and none of the 12 other-story `"TODO: "` tests are altered.
- Given the full gate, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then all tests pass (including `tests/vibecompass-transports.test.mjs` and the zero-dependency guard) and all 4 version locations stay synced.

## Implementation Notes

## Design Notes

- **Composing `normalizePathKey` on top of Epic 8.1's `resolveWorkspacePath`:** `resolveWorkspacePath` (`scripts/live-repo-engine.mjs:103-144`) intentionally rejects absolute paths for external tool security, whereas Story 10.3 explicitly requires `buildHotRing`, `computeBlastRadius`, and lit/fog functions to accept absolute paths *inside* `workspaceRoot` and map them to canonical forward-slash workspace-relative keys (while still rejecting any path outside `workspaceRoot`). Converting an absolute input inside `workspaceRoot` via `relative(resolve(workspaceRoot), resolve(value))` (with a `realpathSync(root)` fallback for symlinked temp dirs) and then handing the resulting relative path to `resolveWorkspacePath` reuses Epic 8.1's symlink containment, NUL-byte, leading-dash, and `..` rejection with zero duplicated security logic.
- **Why `\` → `/` must precede `resolveWorkspacePath`:** On Linux/macOS, Node's `path.resolve("/tmp/ws", "..\\outside.js")` treats `\` as a filename character, leaving `relative` as `"..\\outside.js"`, which `resolveWorkspacePath`'s final `rel.replace(/\\/g, "/")` would turn into `"../outside.js"` after the `..` check already ran. Normalizing `\` → `/` on relative candidates BEFORE calling `resolveWorkspacePath` closes this cross-platform gap so CI (Ubuntu Node 22) and Windows enforce identical containment and normalization.
- **Hot-ring `scope: "full"` expansion order:** Expanding in priority order (1) normalized `touchedFiles`, (2) 1-hop importers, (3) non-touched `includeDirs`, (4) remaining `cache.blobShaMap` keys, (5) remaining `cache.importGraph` sources and targets ensures that if `maxScan` caps a `"full"` scan to `"partial"`, the highest-signal files (touched and 1-hop importers) are never evicted by unrelated files.
- **Why `crossModule` stays a numeric count:** `scripts/anti-rot-engine.mjs:655-671` increments `crossModule` per cross-directory importer and uses `crossModule >= 3` / `crossModule >= 5` to escalate `contourRings` to `2` / `3`. All three existing tests (`:629`, `:644`, `:688`) assert exact integers (`0`, `2`, `2`). Changing `crossModule` to a boolean would break the existing contract and tests; keeping it as an integer satisfies both the existing assertions (`2`) and truthiness (`Boolean(2) === true`).
- **Avoiding redundant index reads in `computeBlastRadius`:** When `importGraph` is explicitly passed as a plain object, `computeBlastRadius` does not even need to read the disk cache (`const graph = importGraph || loadIndexCache(workspaceRoot).importGraph`), keeping explicit-graph calls pure and fast while preserving identical fallback to the cached graph when `importGraph` is omitted.
- **Legacy backslash keys in durable atlas state:** Users who already persisted a `"src\\a.js"` key before Story 10.3 should not silently lose lit status or fail to roll back fog. Normalizing lookup maps in `computeLitVsFogged` and `reconcileFogForRebase` (preferring canonical keys if both exist) and deleting matching legacy keys on AI edits in `updateFogLedger` heals existing atlases transparently on read/write without a separate migration pass.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/anti-rot-engine.test.mjs` → exit `0`, 0 fail; `normalizes backslash and absolute paths to the indexed posix key` and `honors an explicitly supplied import graph` pass without `"TODO: "` prefixes; findings fixture `{ "x/b.js": ["lib/a.js"], "y/c.js": ["lib/a.js"] }` returns `fanIn: 2` / `crossModule: 2` (truthy) both explicitly and cached; `"src\\a.js"` matches the forward-slash key across hot ring, blast radius, and lit/fog; `"touched"`, `"1-hop"`, and `"full"` each visibly change `hotRing.files`.
- `node --check scripts/anti-rot-engine.mjs` → exit `0`.
- `grep -n "if (!importGraph)" scripts/anti-rot-engine.mjs` → zero matches (exit `1`, confirming unconditional reverse-edge build).
- `grep -n "resolveWorkspacePath" scripts/anti-rot-engine.mjs` → confirms Epic 8.1 helper is imported and used in `normalizePathKey` (exit `0`).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → exit `0`, 0 fail, zero-dependency guard green, all 4 version locations synced.
