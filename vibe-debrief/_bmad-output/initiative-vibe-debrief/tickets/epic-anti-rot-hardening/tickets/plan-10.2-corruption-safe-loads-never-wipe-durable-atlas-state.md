---
title: 'Corruption-safe loads that never wipe durable atlas state'
type: feature
ticket: 2
story: '10.2'
created: '2026-11-30'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
covers: [R2, C6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/epic-anti-rot-hardening.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - 'scripts/anti-rot-engine.mjs'
  - 'tests/anti-rot-engine.test.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/hook-runner.mjs'
warnings:
  - 'oversized'
  - 'Baseline is HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 PLUS the uncommitted Story 10.1 build in the working tree (git status: scripts/anti-rot-engine.mjs and tests/anti-rot-engine.test.mjs modified, +598 lines; plan-10.1 records status done but no commit landed). Every line number in this plan refers to that working tree. The ticket line refs (:58-65, :91-100, :574-584, :600-633, :641+, :683-692) and plan-10.1 refs (:896, :916) are stale.'
  - 'Investigation finding: the merge-over-defaults half of R2 already ships — loadIndexCache (scripts/anti-rot-engine.mjs:186-203) and loadAtlasState (:719-742) merge parsed content over per-key defaults at HEAD, so a {} or partial atlas does NOT TypeError in autoClearFog/updateFogLedger today (reproduced 2026-11-30). Do not re-implement the merge. The live baseline defects (all reproduced via a temp-workspace script importing the working-tree engine): (1) checkImmuneTolerance TypeError on a {} tolerance file (:1025-1028, "in" operator on undefined); (2) recordImmuneTolerance TypeError on a {} tolerance file (:1033-1047, set on undefined); (3) computeLitVsFogged TypeError on a caller-passed partial {} atlasState (:830-839, read of undefined); (4) zero quarantine anywhere — an unparseable atlas/tolerance is silently overwritten by the next mutator save, corrupt bytes gone with no evidence file; (5) no reset is logged in any load result.'
  - 'The two Story 10.2 TODO tests currently PASS (node --test tests/anti-rot-engine.test.mjs: 88 tests / 13 suites, 88 pass, 0 fail, 0 node:test todo); their comment blocks (:891-898, :911-916) describe pre-merge behavior that no longer reproduces. Convert by dropping the "TODO: " prefix, refreshing the stale comments, and extending the bodies with the quarantine/partial-field/report assertions — the current assertions alone do not prove the ticket.'
deferred:
  - 'tests/anti-rot-engine.test.mjs:1004 "never marks a file that cannot be hashed as Lit" (null-SHA lit semantics, not load safety) — stays TODO; owner per plan-10.1 deferred list (Stories 10.3-10.5 / Epic 11-12 leftovers).'
  - 'Quarantine retention: .corrupt-<ts> files accumulate one per corruption event with no prune policy. Deferred as a deliberate product decision; normal operation produces none (pinned by tests/anti-rot-engine.test.mjs:1747-1748).'
  - 'Epic 12 hands off durable-state safety at the MCP tool level (vibe_debrief_atlas_scan / vibe_debrief_guardrail_action against corrupt workspaces), per the ticket text.'
  - 'Remaining 14 "TODO: "-titled tests (:299, :370, :561, :579, :596, :663, :716, :729, :773, :783, :795, :1004, :1147, :1167) belong to Stories 10.3-10.5 and Epic 11/12.'
---

<intent-contract>

## Intent

**Problem:** Durable anti-rot state loads are not corruption-safe. An unparseable `.zcode/vibe-debrief-atlas.json` or `.zcode/anti-rot-tolerance.json` is silently replaced by defaults on the next mutator save — wiping durable human decisions (lit files, ratified provenance, dismissed pairs, guardrails) with no evidence file and no logged reset. Parseable-but-partial state still TypeErrors in three places: `checkImmuneTolerance`/`recordImmuneTolerance` on a `{}` (or wrong-typed `pairs`) tolerance file, and `computeLitVsFogged` on a caller-passed partial `atlasState` (the path `scripts/mcp-server.mjs:1255-1256` exercises every atlas scan). The volatile index load is already silent-rebuild safe and must stay that way (AD-4).

**Approach:** Add a durable-read path to `scripts/anti-rot-engine.mjs`: `tryReadJsonFile` (missing/ok/corrupt), `quarantineCorruptFile` (best-effort rename to `<path>.corrupt-<timestamp>`, never throws), and `readDurableJson` (quarantine the unusable main file, then recover from `.bak` when supplied, else defaults — returning a report). `loadAtlasState` uses it, shares an extracted `mergeAtlasState` helper with `computeLitVsFogged` (fixing the caller-supplied partial-state TypeError), and attaches a non-enumerable `__corruptionReport` to its return — "the reset is logged in the load result" — which `JSON.stringify`/`Object.keys`/saves skip so the persisted 7-key schema is untouched. A new internal `loadToleranceState` merges `{ pairs: {} }` over partial content and backs both tolerance functions. The volatile index (`loadIndexCache`/`saveIndexCache`) is not modified: corrupt index keeps its silent-rebuild contract with zero quarantine files. Convert the two Story 10.2 TODO tests and extend the corrupt-atlas, corrupt-index and corrupt-tolerance tests to prove the ticket's four confirmations.

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; no `package.json`), and the engine stays stdio-pure — quarantine uses `renameSync` only, never `console`.
- Loads never throw on corrupt, partial, wrong-shape or missing state; every failure path returns merged defaults or `.bak` recovery.
- Quarantine happens BEFORE any defaults-derived state can be saved over corrupt bytes: rename the unusable durable file to a `<basename>.json.corrupt-<timestamp>` sibling inside `.zcode/`. Best-effort: name collisions get a suffix, transient `EPERM`/`EACCES` retries via the existing `sleepSyncMs` schedule, and a persistently failing rename records `quarantinePath: null` in the report without throwing.
- `loadAtlasState` always attaches a non-enumerable `__corruptionReport` with shape `{ quarantines: [{ filePath, quarantinePath, reason }], recoveredFrom, reset }`; it never appears in `Object.keys`, never survives `JSON.stringify`, and is never persisted.
- Parseable-but-partial durable files merge over defaults (a `{}` atlas survives every mutator; provided fields survive saves; wrong-typed fields sanitize like missing ones). Only a failed parse or a non-plain-object top level counts as corruption and quarantines.
- `.bak` recovery order for the atlas: main unusable → quarantine main → try `.bak` (a corrupt `.bak` quarantines too) → defaults with `reset: true`. A missing main file means fresh defaults: `reset: false`, no quarantine, `.bak` not consulted.
- The volatile index keeps its AD-4 contract: silent rebuild, corrupt file untouched by the load, zero quarantine files, zero reports.
- Keep every existing export name and positional signature unchanged (`checkImmuneTolerance` returns a boolean, `recordImmuneTolerance` returns nothing, `loadAtlasState` returns the state object).
- Keep `saveAtlasState`'s `{ backup: true }` (plan-10.1 constraint carried forward) and all collection bounds (ledger 500, pairs 200, guardrails 12).

**Never:**
- Never quarantine, report on, or throw for the volatile index file (AD-4).
- Never delete/unlink a corrupt durable file — quarantine is rename only, so the corrupt bytes are preserved whenever the OS allows it.
- Never attach the report as an enumerable field: it would break the 7-key `Object.keys` assertion (tests/anti-rot-engine.test.mjs:856-864) and leak into durable JSON.
- Never convert or touch the TODO tests owned by other stories (:299, :370, :561, :579, :596, :663, :716, :729, :773, :783, :795, :1004, :1147, :1167).
- Never implement Story 10.3 blast-radius/hot-ring fixes, 10.4 cache population, or 10.5 provenance/Big-5 fixes in this story.
- Never mark ticket `10.2` done in `tickets.toml` until build verification passes; planning halts at `ready-for-dev`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Corrupt durable atlas, no `.bak` | Atlas file contains invalid JSON (e.g. `}{ nope`); `loadAtlasState` | Defaults returned without throwing; sibling `<atlas>.corrupt-<ts>` exists holding the original corrupt bytes; original path holds nothing until the next save; report: `quarantines[0].reason === "unparseable"`, `recoveredFrom === null`, `reset === true` | No throw |
| Corrupt atlas + good `.bak` | `saveAtlasState` then truncate the main file; run a mutator (`autoClearFog`) | Durable litFiles/guardrails survive via `.bak`; truncated main is quarantined to `.corrupt-<ts>` before the new save overwrites the path; report `recoveredFrom === atlasPath + ".bak"`, `reset === false` | No throw |
| Corrupt atlas + corrupt `.bak` | Both files unparseable | Both quarantined; defaults load; report `reset === true`, `quarantines.length === 2` | No throw |
| Parseable top-level non-object durable file | Atlas or tolerance file is `[]` / `"x"` / `42` | Treated as corruption (`reason: "invalid-top-level-type"`) → quarantined → `.bak`/defaults | No throw |
| `{}` atlas through all mutators | `{}` written to the atlas path; `autoClearFog`, `updateFogLedger`, `reconcileFogForRebase`, `saveGuardrailRule`, and `computeLitVsFogged(workspaceRoot, {}, hotRing)` | None throws; lit/provenance writes persist; ring classifies the file neutral (discharges the tests/anti-rot-engine.test.mjs:891 contract plus the caller-supplied-partial case) | No throw |
| Partial atlas keeps provided fields | File with only `litFiles` + `activeGuardrails`; `autoClearFog`; reload | Provided fields survive the save; missing fields are persisted as defaults (`humanDecided: {}` etc.) | No throw |
| Partial tolerance | `{}` or `{"pairs": 5}` tolerance file | `checkImmuneTolerance` returns `false` without throwing; `recordImmuneTolerance` saves and round-trips; `pairs` sanitized to `{}` — field-level garbage merges, never quarantines, never TypeErrors | No throw |
| Corrupt tolerance | Invalid JSON tolerance file; `recordImmuneTolerance` | Corrupt bytes quarantined to `.corrupt-<ts>` first; fresh pair set saved with the new pair | No throw |
| Corrupt volatile index | Invalid JSON index file; `loadIndexCache` then `recordAttribution` | Defaults returned silently; the load creates no `.corrupt-` file; the corrupt bytes are replaced only by the rebuild save, which is valid JSON | No throw |
| Missing state files | Fresh workspace, no `.zcode` state | Defaults; `reset: false`; no quarantine; `.bak` not consulted | No throw |
| Concurrent quarantine race | Two processes load the same corrupt atlas | Winner's rename succeeds; loser's rename fails (source gone) → its report records `quarantinePath: null`; both recover identically from `.bak`/defaults | No throw |
| Quarantine rename fails persistently | Windows `EPERM`/`EACCES` survives the retry schedule | `quarantinePath: null` in the report; the load still returns `.bak`/defaults and never throws | No throw |
| Report hygiene | Any load result, then `saveAtlasState` | `JSON.stringify` of the load result shows only the 7 atlas schema keys; `Object.keys` excludes `__corruptionReport`; the saved file never contains it (also keeps scripts/mcp-server.mjs structuredContent unchanged) | No throw |

</intent-contract>

## Code Map

Baseline observed 2026-11-30 on the working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Story 10.1 build):
- `node --test tests/anti-rot-engine.test.mjs` → exit `0`; `88` tests across `13` suites: `88` pass, `0` fail, `0` skipped, `0` node:test todo (`16` tests still carry `"TODO: "` title prefixes; `:891` and `:911` are Story 10.2's and both already pass).
- Executed temp-workspace repro (engine imported from the working tree): `checkImmuneTolerance` on a `{}` tolerance file → `TypeError: Cannot use 'in' operator`; `recordImmuneTolerance` on `{}` → `TypeError: Cannot set properties of undefined`; `computeLitVsFogged(ws, {}, {files:[...]})` → `TypeError: Cannot read properties of undefined`; corrupt atlas (no `.bak`) + `autoClearFog` → corrupt bytes silently overwritten, no quarantine; corrupt tolerance + `recordImmuneTolerance` → silently overwritten. `{}`/partial atlas through `autoClearFog`/`updateFogLedger` and partial-atlas field survival after save: already correct.
- `grep -n "corrupt" scripts/anti-rot-engine.mjs` → no quarantine implementation exists (only doc comments).

Files to modify during build:
- `scripts/anti-rot-engine.mjs`:
  - `:136-143` `atomicReadJson` — unchanged; stays the silent volatile read (used by `loadIndexCache` `:195` and `saveIndexCache` `:211`).
  - NEW internal helpers, placed right after `isPlainObject` (`:145-147`): `tryReadJsonFile(filePath)` → `{ status: "missing"|"ok"|"corrupt", value }` (read or parse failure = corrupt); `quarantineCorruptFile(filePath)` → `string|null` (rename to `${filePath}.corrupt-${Date.now()}`, collision-suffixed, transient-retried, never throws); `readDurableJson(filePath, fallback, { backupPath = null } = {})` → `{ value, report }` implementing quarantine → `.bak` recovery → defaults with the report shape above. Reuse `sleepSyncMs` (`:30-40`) and `isWindowsTransientRenameError` (`:59-61`); `renameSync`/`existsSync` are already imported (`:18`).
  - `:719-742` `loadAtlasState` — extract the defaults object + per-key sanitize (`:720-728`, `:736-741`) into a shared internal `mergeAtlasState(stored)` (non-plain-object input → fresh defaults); read stored state via `readDurableJson(getAtlasPath(root), null, { backupPath: path + ".bak" })`; attach the non-enumerable `__corruptionReport` (`Object.defineProperty`) to the merged result.
  - `:830-839` `computeLitVsFogged` — resolve the atlas as `mergeAtlasState(atlasState || loadAtlasState(workspaceRoot))` so a caller-passed partial `{}` cannot TypeError (`mcp-server.mjs:1255-1256` is the real caller).
  - `:1025-1047` tolerance — NEW internal `loadToleranceState(workspaceRoot)`: `readDurableJson(getTolerancePath(root), ...)` + merge over `{ pairs: {} }` + `pairs` plain-object sanitize + non-enumerable report. `checkImmuneTolerance` (`:1025-1028`) and `recordImmuneTolerance` (`:1033-1047`) delegate to it; signatures, returns, 200-pair pruning unchanged.
  - Unchanged on purpose: `:186-203` `loadIndexCache`, `:210-228` `saveIndexCache`, `:747-750` `saveAtlasState` (`backup: true`), all atomic write helpers `:28-134`, every other mutator (`:789-824` `updateFogLedger`, `:872-884` `autoClearFog`, `:890-903` `reconcileFogForRebase`, `:933-952` `saveGuardrailRule`) — they already load through the sanitizing path.
- `tests/anti-rot-engine.test.mjs` (titles are the stable identifiers; line numbers shift as tests are added):
  - `:891-909` `"TODO: merges a structurally incomplete atlas with the defaults"` → convert: drop the `"TODO: "` prefix, replace the stale comment (the TypeError it describes no longer reproduces), extend the body to run every mutator against the `{}` atlas (`autoClearFog`, `updateFogLedger`, `reconcileFogForRebase`, `saveGuardrailRule`) plus `computeLitVsFogged(workspaceRoot, {}, { files: [...] })` without throwing and with the y.js write persisted.
  - `:911-937` `"TODO: keeps durable atlas data when the stored file is unparseable"` → convert: refresh the comment (recovery now goes through quarantine + `.bak`), keep the durable-survival assertions, add: a `.corrupt-<ts>` file exists in `.zcode/` containing the truncated bytes, and a direct `loadAtlasState` call after truncation reports `recoveredFrom` ending in `.bak`.
  - `:879-889` `"falls back to the default atlas when the stored file is not JSON"` → extend: assert the quarantine file exists holding the `}{ nope` bytes, the original path no longer holds the corrupt JSON, and the load result's `__corruptionReport` shows `reset: true`, `recoveredFrom: null`, with `quarantines[0].quarantinePath` matching the on-disk file (rename the test to say "quarantines" if clearer).
  - `:852-877` `"returns the documented default atlas and round-trips writes"` → add one assertion: `fresh.__corruptionReport` exists with `reset === false` (pins the always-attached, never-persisted contract).
  - `:141-153` `"falls back to the default cache when the stored JSON is corrupt"` → extend: assert zero `.corrupt-` files in `.zcode/` after the corrupt-index load, and that `recordAttribution` rebuilds valid JSON (silent-rebuild, no quarantine — AD-4).
  - `:1209-1219` `"treats an unreadable tolerance file as an empty pair set"` → extend: assert the corrupt tolerance bytes were quarantined to `.corrupt-<ts>` before the fresh pair set was saved.
  - NEW sibling tests: (1) a structurally incomplete tolerance file (`{}` and `{"pairs": 5}`) through `checkImmuneTolerance`/`recordImmuneTolerance` without throwing; (2) a partial atlas (only `litFiles` + `activeGuardrails`) keeps its provided fields across an `autoClearFog` save while missing fields fill with defaults; (3) a corrupt main + corrupt `.bak` quarantines both and loads defaults; (4) report hygiene — `Object.keys` of a load result excludes `__corruptionReport` and the saved file's JSON keys are exactly the 7 schema keys.
- Read-only references (do not modify):
  - `_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md:53-60` — AD-4: index volatile ("silently rebuilt on corruption"), atlas durable.
  - `_bmad-output/initiative-vibe-debrief/tickets/epic-anti-rot-hardening/epic-anti-rot-hardening.md:29` — R2 requirement text (parent C6).
  - `scripts/mcp-server.mjs:1255-1272` — atlas_scan consumes `loadAtlasState` → `computeLitVsFogged`; JSON serialization of structuredContent skips the non-enumerable report.
  - `scripts/hook-runner.mjs:240-252` — `recordAttribution` best-effort wrap (unchanged).
  - `tests/anti-rot-engine.test.mjs:1737-1748` — concurrency stress already asserts zero stray `.corrupt*` files after quiescence; keep it green (atomic sibling-tmp writes mean readers never see partial files, so healthy concurrency cannot trigger false quarantines).
  - `tests/anti-rot-engine.test.mjs:1227-1259` — purity guard: state functions must not write stdio; quarantine is rename-only, so it stays green.

## Tasks & Acceptance

**Execution:**
- [ ] `scripts/anti-rot-engine.mjs` — add `tryReadJsonFile`, `quarantineCorruptFile`, and `readDurableJson` after `isPlainObject` (`:145-147`) — durable corruption primitives: missing/ok/corrupt status, best-effort `.corrupt-<ts>` rename, `.bak` recovery, report shape.
- [ ] `scripts/anti-rot-engine.mjs` — refactor `loadAtlasState` (`:719-742`) onto `readDurableJson` + extracted `mergeAtlasState`, attach the non-enumerable `__corruptionReport`; point `computeLitVsFogged` (`:831`) at `mergeAtlasState` — fixes the caller-supplied partial-state TypeError and logs resets in the load result.
- [ ] `scripts/anti-rot-engine.mjs` — add internal `loadToleranceState` and delegate `checkImmuneTolerance`/`recordImmuneTolerance` (`:1025-1047`) — fixes both tolerance TypeErrors and adds tolerance quarantine, signatures unchanged.
- [ ] `tests/anti-rot-engine.test.mjs` — convert `:891` and `:911` (drop `"TODO: "`, refresh stale comments, extend bodies); extend `:879`, `:852`, `:141`, `:1209`; add the four new sibling tests — proves all four ticket confirmations plus the report-hygiene and `.bak` edges.
- [ ] Run the Verification commands and confirm zero regressions across the full gate and the zero-dependency guard.

**Acceptance Criteria:**
- Given an atlas file containing invalid JSON with no `.bak` present, when `loadAtlasState` runs, then it returns the documented defaults without throwing, a sibling `<atlas>.corrupt-<ts>` file exists holding the original corrupt bytes, and the returned object's `__corruptionReport` shows `reset: true` with the quarantine path.
- Given a saved durable atlas whose main file is truncated (valid `.bak` present), when `autoClearFog` runs, then the prior litFiles and guardrails survive the save and the truncated bytes are preserved in a `.corrupt-<ts>` file rather than silently overwritten.
- Given an atlas file containing `{}`, when each of `autoClearFog`, `updateFogLedger`, `reconcileFogForRebase`, `saveGuardrailRule` and `computeLitVsFogged(workspaceRoot, {}, hotRing)` runs, then none throws and each persists or reads state normally.
- Given a partial atlas providing only `litFiles` and `activeGuardrails`, when `autoClearFog` runs and the file is re-read, then the provided fields survive and the previously missing fields are saved with their defaults.
- Given a tolerance file containing `{}` or a non-object `pairs` value, when `checkImmuneTolerance` and then `recordImmuneTolerance` run, then neither throws, check returns `false`, and the recorded pair round-trips from disk.
- Given a tolerance file containing invalid JSON, when `recordImmuneTolerance` runs, then the corrupt bytes are quarantined to a `.corrupt-<ts>` sibling before the fresh pair set is saved.
- Given an index file containing invalid JSON, when `loadIndexCache` and `recordAttribution` run, then defaults load silently, no `.corrupt-` file is created anywhere in `.zcode/`, and the rebuilt index parses as valid JSON.
- Given any `loadAtlasState` result, when it is saved via `saveAtlasState` and the file is parsed, then the persisted JSON contains exactly the seven schema keys and no `__corruptionReport`, and `Object.keys` of the load result also excludes it.
- Given the full gate, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then all tests pass and all 4 version locations remain synced.

## Implementation Notes

## Design Notes

- **Why a non-enumerable report instead of a schema field:** `Object.keys`, `JSON.stringify`, `assert.deepEqual` and object spread all ignore non-enumerable properties, so the report rides on the load result (the ticket's "the reset is logged in the load result") without breaking the 7-key schema test (`tests/anti-rot-engine.test.mjs:856-864`) or leaking into the durable file or the MCP `structuredContent`. A plain field would need stripping in every save path — one miss and it persists forever.
- **Quarantine line:** only a failed read/parse or a non-plain-object top level quarantines (the file is not the promised document). A parseable file with missing or wrong-typed fields merges/sanitizes over defaults per the ticket's first clause — `{}` and `{"pairs": 5}` never quarantine.
- **`.bak` consulted only when the main file exists but is unusable:** a missing main file is a fresh workspace, not a corruption event (`reset: false`); resurrecting state from `.bak` after a deliberate delete would be surprising. A corrupt `.bak` quarantines too, so its bytes are never overwritten by the next best-effort backup write.
- **False-quarantine safety:** Story 10.1's sibling-tmp + atomic `renameSync` writes mean concurrent readers never observe partial files, so the concurrency test's zero-`.corrupt*` assertion (`:1747-1748`) stays valid. The only non-atomic write path (`EXDEV` direct fallback, `:114-115`) is unreachable for `.zcode` state files because the tmp sibling lives in the same directory/volume.
- **Tolerance report observability:** `checkImmuneTolerance` returns a boolean and `recordImmuneTolerance` returns nothing, so for tolerance the report lives on the internal `loadToleranceState` result; the observable contract surface is the quarantine file plus the no-throw/no-wipe behavior. Exporting `loadToleranceState` is unnecessary for this story (Epic 12 tests the tools, not the internal loader).
- Report shape golden example:
  ```js
  atlas.__corruptionReport === {
    quarantines: [{ filePath: "<atlas>", quarantinePath: "<atlas>.corrupt-1730000000000", reason: "unparseable" }],
    recoveredFrom: null,
    reset: true
  }
  ```

## Verification

**Commands (to execute during the build step):**
- `node --test tests/anti-rot-engine.test.mjs` → exit `0`, 0 fail; `merges a structurally incomplete atlas with the defaults` and `keeps durable atlas data when the stored file is unparseable` pass without `"TODO: "` prefixes; all new quarantine/partial/report tests green; ticket confirmations: corrupt atlas JSON produces a `.corrupt-<ts>` quarantine file and a defaults load without throwing; a `{}` atlas survives all mutators; a partial atlas keeps provided fields after save; corrupt index rebuilds silently with no quarantine.
- `node --check scripts/anti-rot-engine.mjs` → exit `0`.
- `grep -c "\.corrupt-" scripts/anti-rot-engine.mjs` → at least the quarantine helper present (exit `0`).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → exit `0`, 0 fail, zero-dependency guard green (no new fixture strings resembling external imports), all 4 version locations synced to `0.4.0`.
