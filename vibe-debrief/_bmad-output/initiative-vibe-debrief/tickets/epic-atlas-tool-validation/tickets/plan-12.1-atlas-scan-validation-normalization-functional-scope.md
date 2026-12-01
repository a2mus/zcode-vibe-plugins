---
title: 'atlas_scan validation, normalization & functional scope'
type: fix
ticket: 1
story: '12.1'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: oneshot
route_source: pinned
risk: medium
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R1]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atlas-tool-validation/epic-atlas-tool-validation.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atlas-tool-validation/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atlas-tool-validation/tickets/story-atlas-scan-validation-normalization-functional-scope-plan.md'
  - 'scripts/mcp-server.mjs'
  - 'scripts/anti-rot-engine.mjs'
  - 'scripts/live-repo-engine.mjs'
  - 'tests/vibecompass-transports.test.mjs'
warnings:
  - 'BUILD-ON-LANDING RECORD (oneshot dispatch 2026-12-01): every R1 clause was already implemented and test-locked on the working tree before this session — scope-enum throw + non-string filePaths filter + containment map + scope passed into buildHotRing landed in 42dda18 (now `scripts/mcp-server.mjs:1330-1348`), `extractLitBlobShas` wiring into `detectFileChanges` landed in 0b34f64 / Story 9.1 (`scripts/mcp-server.mjs:1368`, helper at `scripts/anti-rot-engine.mjs:1488`), and Story 10.3 made `buildHotRing` honor touched/1-hop/full over normalized keys (`scripts/anti-rot-engine.mjs:445-531`). The two sliced TODO tests are converted with extended assertions (`tests/vibecompass-transports.test.mjs:356` and `:385`) and the git-gated freshness test exists at `:417`. This session re-ran the full deterministic gate and confirmed every verify clause; no production or test edit was required, so none was made.'
  - 'WORKING TREE BASELINE: HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` plus uncommitted Epic 10-12 queue builds (scripts/anti-rot-engine.mjs, scripts/live-repo-engine.mjs, scripts/hook-runner.mjs, scripts/mcp-server.mjs, scripts/debrief-engine.mjs, tests/*). Do not revert or disturb uncommitted work.'
deferred:
  - 'Wave-2 UI surfaces (Lit-vs-Fogged Atlas panel UI, Guardrail Alchemy UX) and Epic 18 acceptance checks — PRD Deferred scope / later epic.'
---

<intent-contract>

## Intent

**Problem:** Story 12.1 (epic-12 R1, parent RULE-1 & C6) requires `vibe_debrief_atlas_scan` to validate `filePaths` elements as contained normalized strings, enforce the `scope` enum (`touched|1-hop|full`) and actually wire it into `buildHotRing`, and feed `detectFileChanges` string SHAs extracted from `atlasState.litFiles` (Story 9.1 contract) — with invalid input rejected as a structured tool error that leaves state files untouched, and the two sliced TODO tests converted to lock all of it in.

**Approach (as executed):** The planning probe (`story-atlas-scan-validation-normalization-functional-scope-plan.md`) verified all three sliced defects were already fixed in flight (42dda18, 0b34f64, Story 10.3) and scoped the build as test conversion + assertion extension with no expected production change. This oneshot build session verified the converted tests exist with the full assertion matrix and re-ran the complete deterministic verification gate over stdio. All clauses held; no code edit was needed.

## Boundaries & Constraints

**Always:**
- Keep the rejection form settled by the suite: `isError: true` tool-result frames via the tools/call catch (`scripts/mcp-server.mjs:1557-1570`), never a JSON-RPC `-32602`/`-32603` error frame from a tools/call rejection.
- Keep the pre-existing lenient defaults (`scope` null/undefined → "1-hop", non-array `filePaths` treated as absent, non-string entries dropped) — backward compatible for valid callers.

**Never:**
- Never widen validation beyond the verify's named cases in a oneshot pass.
- Never mark done without re-running the full repo gate.

## I/O & Edge-Case Matrix (verified over spawned stdio)

| Scenario | Input / State | Verified Behavior |
|---|---|---|
| Mixed valid + non-string filePaths | `["lib/util.js", 42, null, {}]` | Success; `hotRing.files` includes `lib/util.js` (`tests/vibecompass-transports.test.mjs:368-370`) |
| All-uncontained filePaths | `[123, null, "../x", "C:\\abs"]` | `isError: true`, text /inside the workspace/i, zero error frames, `atlasPath`/`indexPath`/`tolerancePath` all absent after (`:372-375`) |
| Non-strings only | `[123, null]` | Success on fallback ring; `hotRing` deepEqual `{ files: [], scope: "1-hop" }` (`:377-379`) |
| scope `touched` vs `1-hop` vs `full` | seeded import graph + `docs/guide.md` in blobShaMap | `touched` deepEqual `["lib/util.js"]`; `1-hop`/`full` include `src/app.js`; `full` includes `docs/guide.md` and differs from `touched` (`:402-410`) |
| scope `bogus` | `{ scope: "bogus" }` | `isError: true`, text /scope/i (`:411`) |
| Untouched lit file | litFiles entry stores current blobSha | `freshStatus` deepEqual `{ changed: [], unchanged: ["src/stable.js"], stale: false }`; header /All fresh/ (`:417-449`, git-gated) |

## Tasks & Acceptance

**Execution:**
- [x] Verified conversion of `TODO: ignores non-string filePaths entries instead of failing the whole scan` → `tests/vibecompass-transports.test.mjs:356` "ignores non-string filePaths entries and rejects all-uncontained filePaths" (mixed-input success + all-uncontained `assertToolError` + state-file absence + non-strings-only fallback).
- [x] Verified conversion of `TODO: enforces the declared scope enum and applies scope to the scan` → `tests/vibecompass-transports.test.mjs:385` (touched deepEqual, 1-hop/full importer pull-in, full includes `docs/guide.md`, `notDeepEqual(full, touched)`, bogus rejected).
- [x] Verified git-gated freshness test `tests/vibecompass-transports.test.mjs:417` "reports freshStatus.stale === false for an untouched lit file after the 9.1 contract fix" (`getFileBlobSha` → `saveAtlasState` seed → scan → deepEqual freshStatus + /All fresh/).
- [x] Re-ran the full deterministic verification gate (see Verification) — all green, zero failures, zero todo.

**Acceptance Criteria:** all satisfied as asserted by the passing tests above and the gate runs recorded in this session (2026-12-01).

## Design Notes

- **Rejection form:** handler throws land as `isError: true` tool results through `scripts/mcp-server.mjs:1557-1570`; `callTools` asserts one result frame per call and zero JSON-RPC error frames, and `assertToolError` (`tests/vibecompass-transports.test.mjs:106-109`) pins the form. This is the epic's "structured JSON-RPC invalid-params error" as realized by the suite.
- **Scope is functional, not cosmetic:** `buildHotRing` (`scripts/anti-rot-engine.mjs:445-531`) honors `touched` (skips importer/dir/full expansion), `1-hop` (reverse import edges only) and `full` (expands to all indexed files under the maxScan cap), so the enum visibly changes `hotRing.files`.
- **Freshness honesty:** `extractLitBlobShas` (`scripts/anti-rot-engine.mjs:1488`) maps `{ blobSha, ... }` litFiles entries to the `Record<relPath, string>` shape `detectFileChanges` requires, so an untouched lit file is never flagged stale.

## Verification

**Commands executed this session (2026-12-01):**
- `node --test "tests/*.test.mjs"` — exit 0: **580 tests, 578 pass, 0 fail, 2 skipped, 0 todo** (skips are the two Windows-impossible filename fixtures: embedded tab / embedded newline; unrelated to this story).
- `node --test "tests/vibecompass-transports.test.mjs"` — atlas describe fully green, including all four story verify clauses (filePaths `[123, null, "../x", "C:\\abs"]` rejected as structured tool error, scope `bogus` rejected, `touched` vs `full` visibly different `hotRing.files`, `freshStatus.stale === false` for the untouched lit file).
- `node scripts/check-version-sync.mjs` — exit 0, all 4 version locations synced to 0.4.0 (AGENTS.md gate).
- `grep -rn "TODO" tests/` — zero matches (12.1's two atlas TODOs and the six guardrail TODOs all converted by stories 12.1-12.3).

**Result:** Gate green. Tracker (`tickets.toml` entry 1) status `done` confirmed; this record is the build evidence.
