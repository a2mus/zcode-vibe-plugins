---
title: 'Index-cache population per AD-3/AD-4 & honest reuse detection'
type: feature
ticket: 4
story: '10.4'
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
covers: [R4, RULE-1]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/epic-anti-rot-hardening.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/tickets/plan-10.3-blast-radius-hot-ring-correctness-normalized-keys.md'
  - 'scripts/anti-rot-engine.mjs'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/hook-runner.mjs'
  - 'tests/anti-rot-engine.test.mjs'
  - 'tests/vibecompass-transports.test.mjs'
  - 'tests/debrief-engine.test.mjs'
  - 'tests/helpers.mjs'
warnings:
  - 'oversized'
  - 'Baseline is HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 PLUS uncommitted Story 10.1–10.3 working-tree changes (scripts/anti-rot-engine.mjs +606 lines vs HEAD, tests/anti-rot-engine.test.mjs +948 lines vs HEAD). Every line number in this plan refers to that working tree. Ticket line refs are stale (sliced against commit 1581348): detectReuseAndRegrets :324-365 -> :642-699, relPath lookup :336 -> :654-661, schema :94 -> :331-334, checkImmuneTolerance :803 -> :1336-1339, test 561 -> :648, 580 -> :666, 598 -> :683, 422 -> :500.'
  - 'Investigation finding (verified 2026-11-30): THREE of the ticket''s four listed reuse-detection defects are ALREADY FIXED in committed HEAD (commit 42dda18, landed during Epic 8/9 work): symmetric A->B/B->A de-dup (sorted hashStructuralPair + `reported` set, scripts/anti-rot-engine.mjs:662,:673-674,:682), the checkImmuneTolerance filter (:674), and the blobSha-keyed fingerprint lookup resolving through blobShaMap with relPath tolerance (:654-661). The three named TODO tests (:648, :666, :683) currently PASS (node --test tests/anti-rot-engine.test.mjs: 96/96 pass, 0 fail, 0 node:test todo) but still carry "TODO: " prefixes and stale pre-fix comments claiming the defects are live. The fourth listed todo ("compares the same SHA source on both sides of the gate", :500) was already fully converted by Story 9.1 (checkFreshnessGate kept and rewired onto detectFileChanges, engine :392-395) — no 10.4 work required beyond leaving it green. Story 10.4''s REMAINING live work is therefore: (a) the scan path that populates importGraph/blobShaMap/fingerprints (nothing populates them today — saveIndexCache''s only caller is still recordAttribution at :1380, verified by grep this session), (b) the token-count complexity floor, (c) converting the three tests, (d) deferral documentation.'
  - 'Reproduced live defect (this session, repro script against the working tree): detectReuseAndRegrets gates the complexity floor on the fingerprint-list length at :679 (`fpList.length >= complexityFloor`), but computeWinnowingFingerprints caps every list at 12 (:610). A twin pair with 30 normalized tokens and 7 fingerprints (over the 12-token floor, under the 12-fingerprint cap) returns [] with the default floor 12 — it must be caught. `git hash-object --stdin-paths` works outside any git repository (verified this session, exit 0 with a 40-hex SHA), so scan-driven end-to-end tests may use bare createTempWorkspace fixtures; still guard them with the suite''s existing `skip: gitAvailable ? false : "git binary is not available"` pattern (tests/anti-rot-engine.test.mjs:508) because the batch SHA step spawns git.'
  - 'HARD BOUNDARY — the shipped vibe_debrief_atlas_scan tool is contractually READ-ONLY: tests/vibecompass-transports.test.mjs:145 asserts `annotations.readOnlyHint === true` and :181-216 ("returns a full atlas payload for an empty workspace without writing state") asserts at :209-212 that a scan creates NO state file ("a scan must not create the index cache"). Story 10.4 therefore must NOT wire the new population export into scripts/mcp-server.mjs; changing the tool''s read-only contract or schemas belongs to Epic 12 (epic boundaries: "any change to the two tools'' external schemas beyond what Epic 12 owns" is out of scope). The population''s production-caller decision (panel-open Tier 0 per AD-3 vs an atlas_scan annotation change) is documented as deferred — see `deferred:` below.'
  - 'Adding the tokenCounts field to the index-cache defaults BREAKS the existing default-keys test (tests/anti-rot-engine.test.mjs:93-113 asserts the exact sorted key list ["attributionLedger","blobShaMap","fingerprints","importGraph","updatedAt","version"]) — it must be updated in the same change to include "tokenCounts". seedIndex (:69-78) needs no change (its spread carries any partial field; loadIndexCache fills defaults).'
  - 'Zero-dependency guard: tests/debrief-engine.test.mjs:2824-2830 line-anchors `import/export ... from "<spec>"` and rejects any specifier not starting with node:, ./ or ../. New scan-fixture strings containing import statements must use relative specifiers ("./helper.js", "../lib/util.js") or node:-prefixed built-ins, or share a line with other code so the ^[ \t]* anchor misses them (the suite already documents this trick at tests/anti-rot-engine.test.mjs:1975-1980).'
deferred:
  - 'Production wiring of populateIndexCache (panel-open Tier 0 per AD-3, or making vibe_debrief_atlas_scan write and dropping its readOnlyHint): Epic 12 / v1.1 decision — the shipped tool is pinned read-only by tests/vibecompass-transports.test.mjs:145,:209-212, and the PRD parks Wave-2 surfacing at v1.1 (prd-vibecompass-v1.md "Deferred scope"). Recorded in the populateIndexCache JSDoc so the export is documented, never silently dead.'
  - 'Bare-specifier dependency edges: scanImportGraph records `node_modules:<spec>` pseudo-targets (scripts/live-repo-engine.mjs:1304); the v1 cached importGraph stores only workspace-internal relPath -> relPath[] edges (pseudo keys would leak into "full"-scope hot rings and atlas_scan blastRadii at scripts/mcp-server.mjs:1260-1263). Deferred alongside Story 10.5''s shadow-dependency-bloat decision (PRD Deferred scope, Wave 2 v1.1).'
  - 'Stale-entry pruning (files deleted or renamed since the last scan keep old blobShaMap/importGraph/fingerprints entries): not in v1. Old-SHA-keyed entries are harmless comparison baselines; a prune-on-full-scan pass is a v1.1 refinement. Documented in the populateIndexCache JSDoc.'
  - 'Story 10.5 (R5): provenance and Big-5 heuristic fixes, plus converting TODO tests at tests/anti-rot-engine.test.mjs:847, :860, :904, :914, :926.'
  - 'Epic 11 Story 3: classifyEdit newest-entry/timestamp fix, plus converting TODO test at tests/anti-rot-engine.test.mjs:307.'
  - 'Epic 12: MCP tool validation and the atlas/guardrail stdio integration suite, plus converting TODO tests at tests/anti-rot-engine.test.mjs:1230, :1451, :1471 and the remaining vibecompass-transports todo tests.'
---

<intent-contract>

## Intent

**Problem:** The shipped anti-rot Tier 0/1 pipeline (`scripts/anti-rot-engine.mjs`) reads a volatile index cache (`.zcode/vibe-debrief-index.json`, AD-4) that nothing populates, and the reuse gate measures the wrong size:

1. **No scan path writes the cache fields the shipped `vibe_debrief_atlas_scan` tool already reads.** `saveIndexCache` (:352-370) has exactly one caller — `recordAttribution` (:1380, fed by the PostToolUse hook at `scripts/hook-runner.mjs:244`) — which only appends to `attributionLedger`. `importGraph`, `blobShaMap` and `fingerprints` are therefore always empty in production, making `buildHotRing`'s 1-hop expansion, `detectReuseAndRegrets`, and `computeBlastRadius`'s cached-graph fallback dead in practice (review finding "unpopulated cache fields", scripts/anti-rot-engine.mjs:331 at slice time). Epic 8 already shipped the throw-free building blocks this needs: `scanImportGraph` (`scripts/live-repo-engine.mjs:1217-1312`), `batchGetBlobShas` (:532), `readLiveFile` (:437-466), `deriveRepoStructure` (:945+), and `computeWinnowingFingerprints`/`normalizeLexicalTokens` live in this module (:582-611, :526-576). Per the epic decision (epic doc "Notes", 2026-11-29): populate what the shipped tool already reads; document the rest as v1.1-deferred.
2. **The complexity floor gates on the 12-capped fingerprint count, not the normalized token count.** `detectReuseAndRegrets` (:642-699) checks `fpList.length >= complexityFloor` at :679 while `computeWinnowingFingerprints` caps every list at 12 (:610), so with the default `complexityFloor: 12` only files producing the full 12 fingerprints are ever catchable. Reproduced this session: a twin pair with 30 normalized tokens and 7 winnowing fingerprints returns `[]` (must be caught); the token count is the documented size signal ("minimum token count before flagging as duplicate", :646) but is recorded nowhere in the cache.
3. **The three Story 10.4 `TODO:` tests still carry stale pre-fix comments and prefixes** even though the engine defects they describe (symmetric double-catch, tolerance never consulted, relPath-keyed lookup contradicting the blobSha schema) were fixed in commit 42dda18: `reports a twin pair once, not once per direction` (:648-664), `skips pairs that were dismissed through immune tolerance` (:666-681), `reads fingerprints under the key documented by the cache schema` (:683-698). They must be converted (prefix dropped, comments updated to describe the pinned behavior) so the epic's "zero todo markers left except :307" Done-when can be met by 10.4+10.5.

**Approach:**

1. **New engine export `populateIndexCache(workspaceRoot, options = {})`** (placed at the end of the Tier 0 section, after `buildHotRing` at :498) — the AD-3/AD-4 scan path for the volatile cache. Never throws; returns `{ files, hashed, fingerprinted, truncated, saved }`:
   - Guard non-string/empty `workspaceRoot` → return `{ files: 0, hashed: 0, fingerprinted: 0, truncated: false, saved: false }` without any disk write (mirroring `scanImportGraph`'s `empty()` guard, live-repo-engine :1220-1225; `resolve("")` would otherwise point at the process cwd).
   - Derive the scan set: `options.filePaths` when supplied (validated as an array of strings, deduplicated through `resolveWorkspacePath`), else `deriveRepoStructure(workspaceRoot)` filtered to the JS-family extensions exactly like `scanImportGraph` does (live-repo-engine :1240). Record `structure.truncated` (or list-capped-by-maxFiles) in the result.
   - **importGraph**: `scanImportGraph(workspaceRoot, { filePaths: scanSet, maxFiles: options.maxFiles })` → convert `adjacency` to a plain `relPath -> string[]` object, dropping `node_modules:` pseudo-targets (live-repo-engine :1304). Keys are already forward-slash workspace-relative.
   - **blobShaMap**: `batchGetBlobShas(workspaceRoot, fileSet)` where fileSet = scanSet plus every adjacency source and target (so import-resolved files and isolated files both get SHAs). One git spawn.
   - **fingerprints + tokenCounts**: per file with a batch SHA, `readLiveFile(workspaceRoot, relPath, { includeSha: false })` → `normalizeLexicalTokens(content, language)` (language by extension map: `.js`/`.mjs`→javascript, `.ts`→typescript, `.jsx`→jsx, `.tsx`→tsx, `.py`→python, `.go`→go, `.rs`→rust; unmapped extensions hash but do not fingerprint) → `computeWinnowingFingerprints(tokens)`; write `fingerprints[sha]` (only when non-empty) and `tokenCounts[sha] = tokens.length`. No relPath-keyed fallback when a file has no batch SHA or no readable content — "keyed by blobSha everywhere".
   - **Merge, never replace**: start from `loadIndexCache(workspaceRoot)` (10.2 merge-over-defaults pattern), overlay the freshly scanned entries, keep every attributionLedger entry (saveIndexCache re-merges the on-disk ledger, :352-367), then `saveIndexCache`. A partial explicit-file scan must not wipe the rest of the cache.
2. **Schema: add `tokenCounts: {}`** (`blobSha -> normalized token count`, relPath keys tolerated like fingerprints) to the `loadIndexCache` defaults (:328-345): add to the defaults object, to the `isPlainObject` normalization loop (:340), and to the schema comment (:331). Update the default-keys test (:93-113) in the same change.
3. **Honest complexity floor in `detectReuseAndRegrets` (:642-699)**: resolve per-path token counts with the same path→sha→key resolution as fingerprints (extend the :654-661 block to also map `cache.tokenCounts`), then gate with `const gateCount = tokenCountsByPath.get(relPath) ?? fpList.length;` at :679 — `similarity >= 0.75 && gateCount >= complexityFloor`. Update the option comment (:646) and the function JSDoc: the floor is the normalized token count, falling back to the fingerprint-list length for caches with no recorded token counts (legacy/pre-scan seeds keep their behavior).
4. **Convert the three `TODO:` tests** (:648, :666, :683): drop the `"TODO: "` prefix, replace the stale "Requires engine fix" comments with comments describing the pinned behavior (sorted `hashStructuralPair` + `reported` set dedups before the `maxCatches` slice; `checkImmuneTolerance` filters at :674; blobSha-keyed resolution honors the :331 schema with relPath tolerance), keep the assertions.
5. **New tests** proving the verify gate end-to-end (see Tasks & Acceptance): scan round-trip (non-empty importGraph/blobShaMap, forward-slash keys, `getCachedFingerprints(blobSha)` round-trip, tokenCounts recorded), scan-driven near-twin caught exactly once, tolerance suppression after a scan, and the token-count floor test (over-floor tokens + under-floor fingerprints still caught; under-floor tokens still skipped; no-tokenCounts fallback preserved).

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; no `package.json`), and `scripts/anti-rot-engine.mjs` stays pure with respect to stdio (zero `stdout`/`stderr` writes, no `console.log`).
- `populateIndexCache` never throws — every sub-step (structure derivation, import scan, batch SHA, file read, fingerprint, save) is individually guarded; a failing step degrades that step only (Epic 8.4 throw-free contract).
- Every persisted key is a forward-slash workspace-relative path (`scanImportGraph`/`batchGetBlobShas`/`readLiveFile`/`resolveWorkspacePath` already normalize; no re-normalization needed in the engine).
- Fingerprints and tokenCounts are written under blobSha keys only; relPath tolerance stays read-side only (:654-661).
- Merge-over-existing on populate: attributionLedger entries survive (on-disk merge in saveIndexCache :352-367); entries for files outside the scan set survive.
- Bounded work: `deriveRepoStructure` caps, `scanImportGraph` `maxFiles` (default 200, hard ceiling 2000 — live-repo-engine :405-406), `readLiveFile` 1 MiB max-bytes cap. Population is the AD-4 bootstrap/rebuild path, not the <40ms Tier 0/1 hot path (AD-3) — the hot-path budget continues to apply to `buildHotRing`/`detectReuseAndRegrets` reads of the populated cache.
- Keep every existing export name and positional parameter signature unchanged; `populateIndexCache` is a new export only.
- Keep all existing passing tests green except the default-keys schema test (:93-113), updated for `tokenCounts`.
- Guard new git-dependent tests with the suite's `skip: gitAvailable ? false : "git binary is not available"` pattern (:508).

**Never:**
- Never touch `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, or `tests/vibecompass-transports.test.mjs` — the shipped `vibe_debrief_atlas_scan` is contractually read-only (readOnlyHint asserted at tests/vibecompass-transports.test.mjs:145; "a scan must not create the index cache" asserted at :209-212), Epic 12 owns the tool surface, and wiring population into the tool would break those committed assertions.
- Never convert or touch the other stories' `TODO:` tests (tests/anti-rot-engine.test.mjs:307 → Epic 11 Story 3; :847, :860, :904, :914, :926 → Story 10.5; :1230, :1451, :1471 → Epic 12).
- Never write `node_modules:<spec>` pseudo-targets into the cached `importGraph` (schema is workspace `relPath -> workspace relPath[]`; phantom keys would surface in "full"-scope hot rings and `atlas.blastRadii`).
- Never key fingerprints or tokenCounts by relPath from the scan path, and never reintroduce a relPath-keyed write anywhere.
- Never let `populateIndexCache` write outside the resolved workspace root (non-string/empty root returns `saved: false` with no disk write; `getIndexPath` resolves the root).
- Never change the external schemas of the two MCP tools, the persisted state file names, or the `hashStructuralPair`/`checkImmuneTolerance`/`recordImmuneTolerance` contracts.
- Never mark ticket `10.4` done in `tickets.toml` during planning; planning halts at `ready-for-dev`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Full scan of a fixture workspace | `lib/util.js` imports `./helper.js`; near-twin pair `src/alpha.js`/`src/beta.js` (~30 normalized tokens, <12 fingerprints); isolated `island.js`; tiny `tiny.js` (<7 tokens); `node_modules/x.js` present | `populateIndexCache(root)` → `{ files >= 5, hashed >= 5, fingerprinted >= 4, truncated: false, saved: true }`; `importGraph` contains `{ "lib/util.js": ["lib/helper.js"] }`, zero `node_modules:` keys; every `blobShaMap` key is forward-slash and every value matches `/^[0-9a-f]{40}$/`; `getCachedFingerprints(root, blobShaMap["src/alpha.js"])` equals recomputed winnowing fingerprints; `tokenCounts[blobShaMap["src/alpha.js"]] >= 12`; `tiny.js` hashed but not fingerprinted; `node_modules/x.js` absent everywhere | Never throws |
| Near-twin detection after a scan | Same fixture, then `detectReuseAndRegrets(root, { files: ["src/alpha.js", "src/beta.js"] })` with default options | Exactly 1 catch (`sharedFingerprints >= 1`, confidence >= 0.82) — the sorted `hashStructuralPair` + `reported` set suppress the reverse direction before the `maxCatches` slice | Never throws |
| Tolerance suppression after a scan | `recordImmuneTolerance(root, hashStructuralPair("src/alpha.js", "src/beta.js"), "intentional")` then detect again | `[]` — `checkImmuneTolerance` filters the pair at :674 | Never throws |
| Token-count floor gate (the reproduced defect) | Seeded cache: 7 fingerprints per file (under floor 12), `tokenCounts: { "sha-a": 30, "sha-b": 30 }` | Exactly 1 catch with the default floor 12 (today returns `[]`) | Never throws |
| Under-floor token count | Seeded cache: `tokenCounts: { "sha-a": 6, "sha-b": 6 }` with fingerprints present | No catch — the floor honestly measures the code size | Never throws |
| Legacy cache without tokenCounts | Seeded cache: fingerprints only (no `tokenCounts`), 3-fingerprint lists | No catch with floor 12 (falls back to `fpList.length`, preserving :618-628 behavior); catch with `complexityFloor: 3` (preserving :630-646) | Never throws |
| Partial explicit scan merges | Full scan, then `populateIndexCache(root, { filePaths: ["lib/util.js"] })` | `src/alpha.js` blobShaMap/fingerprints entries from the first scan survive; `lib/util.js`/`lib/helper.js` entries refreshed; attributionLedger preserved | Never throws |
| Empty / invalid workspace root | Bare empty temp dir; `""`; `null`; non-string | Empty dir: `{ files: 0, ..., saved: true }` (valid empty cache written); non-string/empty root: `{ files: 0, ..., saved: false }` and zero disk writes | Never throws |
| Batch SHA failure | git spawn fails / returns mismatched count → empty `shas` map (live-repo-engine :484-490) | `blobShaMap` and `fingerprints`/`tokenCounts` unchanged for that run; no relPath-keyed fallback; `importGraph` still populated; `saved: true` | Never throws |
| Binary / oversized / unreadable file | Content is null (NUL byte, >1 MiB, EACCES) | File keeps its blobShaMap entry; no fingerprints/tokenCounts entry | Never throws |
| Corrupt index cache before scan | `{ truncated` written into `.zcode/vibe-debrief-index.json` | `loadIndexCache` silently returns defaults (AD-4 volatile rebuild; :141-161 behavior), scan repopulates and overwrites with valid JSON | Never throws; no quarantine file for the volatile index |
| Zero-dependency guard | Fixture sources embed import statements | Specifiers are relative (`./helper.js`, `../lib/util.js`) or `node:`-prefixed, or the string shares a line with other code — guard regex (tests/debrief-engine.test.mjs:2824-2830) stays green | n/a |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 on the working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Story 10.1–10.3 edits):
- `node --test tests/anti-rot-engine.test.mjs` → exit `0`; `96` tests across `13` suites: `96` pass, `0` fail, `0` skipped, `0` node:test todo (`12` tests still carry `"TODO: "` title prefixes; `:648`, `:666`, `:683` are Story 10.4's and all three currently pass).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → exit `0`: `562` tests across `83` suites (`560` pass, `0` fail, `2` skipped, `0` todo), all 4 version locations synced to `0.4.0`.
- Repro executed against the working-tree engine (session 2026-11-30): a 30-token twin pair with 7 fingerprints returns `[]` under the default floor 12; `git hash-object --stdin-paths` works outside any git repo (exit 0, 40-hex SHA).
- `grep -n "saveIndexCache" scripts/anti-rot-engine.mjs` → exactly 2 hits: the export (:352) and `recordAttribution`'s call (:1380).

Files to modify during build:
- `scripts/anti-rot-engine.mjs`:
  - `:22` — extend the live-repo-engine import to `import { getFileBlobSha, detectFileChanges, resolveWorkspacePath, scanImportGraph, batchGetBlobShas, readLiveFile, deriveRepoStructure } from "./live-repo-engine.mjs";`.
  - `:328-345` `loadIndexCache` — add `tokenCounts: {},` (after `fingerprints`, schema comment `blobSha -> normalized token count (relPath keys are also tolerated)`), add `"tokenCounts"` to the `isPlainObject` normalization loop at `:340`.
  - NEW `populateIndexCache(workspaceRoot, options = {})` placed after `buildHotRing` (end of the Tier 0 section, ~:499), with a JSDoc that: states it is the AD-3/AD-4 volatile-cache bootstrap/rebuild scan; documents the blobSha-only keying and the merge-not-replace contract; and records the three deferral notes (production caller wiring → Epic 12/v1.1; bare-specifier dependency edges → 10.5/v1.1; stale-entry pruning → v1.1) so nothing is silently dead.
  - `:642-699` `detectReuseAndRegrets` — extend the resolution block (:654-661) with a `tokenCountsByPath` Map built the same way (path→sha→`cache.tokenCounts[sha]`, direct relPath keys tolerated); replace the `:679` gate with `const gateCount = tokenCountsByPath.get(relPath) ?? fpList.length;` and `similarity >= 0.75 && gateCount >= complexityFloor`; update the `complexityFloor` option comment (:646) and the function JSDoc.
  - No changes to `getCachedFingerprints` (:375-378), `hashStructuralPair` (:1303-1306), `checkImmuneTolerance` (:1336-1339), `recordImmuneTolerance`, `recordAttribution` (:1368-1381), or any blast-radius/hot-ring/atlas code (10.3's).
- `tests/anti-rot-engine.test.mjs`:
  - `:8-39` — import `populateIndexCache`.
  - `:93-113` — default-keys test: add `"tokenCounts"` to the expected sorted key list and `assert.deepEqual(cache.tokenCounts, {})`.
  - `:648-664`, `:666-681`, `:683-698` — convert the three Story 10.4 TODO tests (drop `"TODO: "`, rewrite the stale comments to describe the pinned engine behavior at :654-682, keep the assertions).
  - NEW suite `"anti-rot-engine index-cache population"` (after the index-cache suite, ~:196) with the four scan tests from the I/O matrix (round-trip incl. `getCachedFingerprints(blobSha)`; near-twin-once + tolerance end-to-end; partial-scan merge incl. attributionLedger preservation; empty/invalid roots).
  - NEW test in the reuse suite (~:699): `"gates the complexity floor on cached token counts, not the fingerprint cap"` covering the over-floor-token/under-floor-fingerprint catch, the under-floor-token skip, and the legacy no-tokenCounts fallback.
  - Fixture sources use relative or `node:`-prefixed specifiers only (zero-dependency guard, tests/debrief-engine.test.mjs:2824-2830).
- Read-only references (do not modify):
  - `scripts/live-repo-engine.mjs:103-144` resolveWorkspacePath; `:405-406` scan caps (200 default / 2000 hard); `:437-466` readLiveFile (includeSha:false, 1 MiB cap, binary guard); `:484-490` batch fail-safe; `:532-534` batchGetBlobShas; `:945-1043` deriveRepoStructure (skipDirs `.git`/`node_modules`/`.zcode`/hidden at :956-964); `:1217-1312` scanImportGraph (adjacency Map, `node_modules:` pseudo-targets at :1304, throw-free guards :1220-1225).
  - `scripts/mcp-server.mjs:1234-1294` atlas_scan handler (reads the cache via buildHotRing/detectReuseAndRegrets/computeBlastRadius; blastRadii per hotRing.files :1260-1263) — read-only today and pinned that way by tests/vibecompass-transports.test.mjs:145, :181-216.
  - `scripts/hook-runner.mjs:235-253` PostToolUse attribution writer (the cache's only production writer today).
  - `tests/vibecompass-transports.test.mjs:218-233` — the pattern Epic 12 uses to validate the tool against a seeded cache (no population needed tool-side).

## Tasks & Acceptance

**Execution:**
- [x] `scripts/anti-rot-engine.mjs` — extend the live-repo-engine import (:22) with `scanImportGraph`, `batchGetBlobShas`, `readLiveFile`, `deriveRepoStructure`.
- [x] `scripts/anti-rot-engine.mjs` — add `tokenCounts` to the `loadIndexCache` defaults and normalization loop (:328-345) with an updated schema comment.
- [x] `scripts/anti-rot-engine.mjs` — add `populateIndexCache(workspaceRoot, options = {})` (after :498): throw-free, blobSha-keyed, merged-over-existing, bounded scan writing `importGraph` (workspace-internal edges only), `blobShaMap` (one batch spawn), `fingerprints` and `tokenCounts` (per-file content read → lexical tokens → winnowing); JSDoc records the three deferral notes.
- [x] `scripts/anti-rot-engine.mjs` — re-gate `detectReuseAndRegrets` (:642-699) on cached normalized token counts (`tokenCountsByPath.get(relPath) ?? fpList.length >= complexityFloor`) and update the option/JSDoc comments.
- [x] `tests/anti-rot-engine.test.mjs` — update the default-keys test (:93-113) for `tokenCounts`; convert the three TODO tests (:648, :666, :683); add the four population tests and the token-floor gate test per the I/O matrix.
- [x] Run the Verification commands and confirm zero regressions across the full gate and version-sync check.

**Acceptance Criteria:**
- Given a fixture workspace containing an importing pair, a near-twin pair (~30 normalized tokens, fewer than 12 fingerprints), an isolated file, a tiny file, and a `node_modules/` file, when `populateIndexCache` runs, then `loadIndexCache` holds a non-empty `importGraph` with forward-slash workspace-relative keys and zero `node_modules:` targets, a non-empty `blobShaMap` of forward-slash keys to 40-hex SHAs, fingerprints and tokenCounts keyed by blobSha, and `getCachedFingerprints(root, blobShaMap[relPath])` returns the recomputed winnowing fingerprints (verify-gate items 1 and 4).
- Given the scanned near-twin pair, when `detectReuseAndRegrets` runs over both files, then exactly one catch is returned (symmetric dedup before the `maxCatches` slice), and after `recordImmuneTolerance(root, hashStructuralPair(a, b), note)` the same detection returns `[]` (verify-gate items 2 and 3).
- Given a seeded pair whose token counts are over `complexityFloor` but whose fingerprint lists are under it, when `detectReuseAndRegrets` runs with default options, then the pair is caught (the reproduced defect is fixed); under-floor token counts are still skipped; caches without tokenCounts keep the fingerprint-length fallback so :618-628 and :630-646 stay green (verify-gate item 5).
- Given the same fixture, when `populateIndexCache` runs a second time with `filePaths: ["lib/util.js"]`, then every previously scanned file's cache entries and all attributionLedger entries survive (merge, never replace).
- Given `""`, `null`, or a non-string root, when `populateIndexCache` runs, then it returns `saved: false` and writes nothing; given an empty workspace, then it writes a valid empty cache without throwing.
- Given `tests/anti-rot-engine.test.mjs`, the three Story 10.4 tests pass with no `"TODO: "` prefix and comments matching current engine behavior, and none of the nine other-story `"TODO: "` tests (:307, :847, :860, :904, :914, :926, :1230, :1451, :1471) are altered.
- Given the full gate, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then all tests pass (zero-dependency guard green with the new fixture strings) and all 4 version locations stay synced to `0.4.0`.

## Implementation Notes

## Design Notes

- **Why `tokenCounts` is a parallel field, not a shape change of `fingerprints`:** the documented schema (:331) and every existing test seed `fingerprints` as `blobSha -> Fingerprint[]` arrays; a parallel `blobSha -> number` map keeps the array contract, every persisted cache, and every seeded test valid. Read-side resolution mirrors the fingerprints resolution (:654-661) so both fields follow identical path→sha→key semantics with relPath tolerance.
- **Why the floor falls back to `fpList.length` when no token count is cached:** caches written before this story (and tests that seed fingerprints directly) carry no token counts; the fallback preserves their exact behavior (existing tests :618-628, :630-646) while the scan path guarantees real usage always has token counts. The fallback is fail-safe: it can only skip a catch, never invent one.
- **Why the file set is the union of the derived/scan list and adjacency sources+targets:** `scanImportGraph` only records files that have at least one edge, so isolated helper files — the classic unimported near-twin regret — would otherwise never receive a blob SHA or fingerprints. Hashing the union guarantees every scanned file participates in pair comparison.
- **Why `node_modules:` pseudo-targets are dropped from the cached graph:** the cache schema and all consumers (`buildHotRing` "full" scope :475-494, `computeBlastRadius` :730-740, `atlas.blastRadii` at mcp-server.mjs:1260-1263) treat graph nodes as workspace files; a `node_modules:express` key would normalize into a phantom ring file and a junk blast-radius entry. Bare-specifier tracking is deferred with 10.5's shadow-dependency decision rather than silently discarded.
- **Why population merges and never throws:** the volatile cache is concurrently written by the PostToolUse attribution hook (hook-runner.mjs:244); saveIndexCache's on-disk ledger merge (:352-367) plus merge-over-existing fields mean a partial or racing scan can lose at most rebuildable data (AD-4: "100% rebuildable, silently rebuilt on corruption"), never ledger entries.
- **Why `readLiveFile(..., { includeSha: false })` instead of per-file `getFileBlobSha`:** SHAs come from one `batchGetBlobShas` spawn; per-file content reads then avoid N extra git spawns, keeping the bootstrap bounded (AD-3's <40ms budget belongs to the Tier 0/1 reads of the populated cache, not to this rebuild path).
- **Tiering note (AD-3):** after this story the shipped `vibe_debrief_atlas_scan` reads a cache that CAN be populated; the population's production trigger (panel-open Tier 0, or an explicit rebuild command, or an atlas_scan contract change) is the Epic 12/v1.1 wiring decision recorded in the deferred notes and the export's JSDoc — the engine capability is delivered, tested, and documented, never silently dead.
- **Fixture determinism:** `normalizeLexicalTokens` slots local identifiers, so two files differing only in identifier names produce identical token streams (similarity 1.0 → "duplicate"); a near-twin (0.75–0.95) fixture must differ in structure or literals (e.g., one changed numeric literal / extra statement). When writing the fixture, assert the intended `type` only after observing the computed similarity; otherwise assert on `sharedFingerprints >= 1` and exactly-one-catch, which is what the verify gate requires.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/anti-rot-engine.test.mjs` → exit `0`, 0 fail, 0 node:test todo; and confirm the verify-gate behaviors by their test names: after a scan the index cache holds non-empty `importGraph` and `blobShaMap` with forward-slash keys; the fixture near-twin pair is caught exactly once; a recorded immune tolerance suppresses the catch; fingerprints round-trip via `getCachedFingerprints(blobSha)`; and an over-floor token fixture with an under-floor fingerprint count passes the complexity gate (while an under-floor token count does not).
- `node --check scripts/anti-rot-engine.mjs` → exit `0`.
- `grep -n "saveIndexCache(workspaceRoot" scripts/anti-rot-engine.mjs` → exactly 3 matches (baseline today: 2 — the definition at :352 and `recordAttribution`'s call at :1380): after the build, `populateIndexCache` is the second call site — the "saveIndexCache's only caller appends to attributionLedger" finding resolved at the engine level.
- `grep -c 'it("TODO: ' tests/anti-rot-engine.test.mjs` → `9` (down from 12; the three 10.4 tests converted, the nine other-story tests untouched).
- `grep -n "node_modules:" scripts/anti-rot-engine.mjs` → zero matches in executable code (no pseudo-targets stored; if the JSDoc deferral note spells the literal, restrict this check to code by also confirming the population round-trip test asserts `Object.keys(cache.importGraph)` contain no `node_modules:` keys).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → exit `0`, 0 fail (zero-dependency guard green with the new fixture strings; vibecompass-transports untouched and green), all 4 version locations synced to `0.4.0`.
