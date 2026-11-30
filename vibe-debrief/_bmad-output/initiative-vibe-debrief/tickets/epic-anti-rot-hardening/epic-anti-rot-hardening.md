---
type: epic
title: Anti-rot engine hardening & test suite (shipped scaffold)
parent: initiative-vibe-debrief
covers: [C6, RULE-1]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
companions:
  - _bmad-output/initiative-vibe-debrief/brainstorm-wave2-anti-rot-engine/.memlog.md
after: [epic-atomic-state, epic-live-repo-grounding, epic-freshness-lock]
refined: true
risk: high
---

# Anti-rot engine hardening & test suite (shipped scaffold)

## Description

Builds on Epic 2's atomic sibling-tmp + `renameSync` write pattern and Epic 8's containment helpers to make the already-shipped `scripts/anti-rot-engine.mjs` scaffold correct, durable and safe **before anything surfaces on top of it**. The PRD parks Wave-2 anti-rot user-facing features (Lit-vs-Fogged Atlas UI, Guardrail Alchemy UX) at v1.1, but the engine, its three state files (`.zcode/vibe-debrief-index.json` volatile, `.zcode/vibe-debrief-atlas.json` durable, `.zcode/anti-rot-tolerance.json` durable, AD-4) and the two atlas MCP tools already ship in v0.4.0 — so v1 owns their correctness: Windows-safe directory creation and race-tolerant atomic writes, corruption-safe loads that never wipe durable atlas state, unconditional blast-radius reverse edges with normalized path keys, index-cache population per AD-3/AD-4, and honest provenance/Big-5 heuristics. Adopts and greens `tests/anti-rot-engine.test.mjs` — the suite appeared untracked during the 2026-11-29 slicing session (last observed: `72` tests, `53` pass, `19` `TODO:`-annotated red tests mapping 1:1 onto the findings below). Hands off the trustworthy engine to Epics 11–12 and any future v1.1 slice.

## Outcome

The shipped anti-rot scaffold never corrupts or silently resets durable state, never reports provably wrong analysis (fan-in 0 with a supplied graph, everything-stale freshness, misclassified provenance), and every exported behavior this epic touches is covered by an executable test.

## Requirements

1. **R1 (parent C6)**: `ensureDir` uses `path.dirname` (the `lastIndexOf("/")` split at `scripts/anti-rot-engine.mjs:30-33` never creates `.zcode/` on Windows → ENOENT on first atlas/index/tolerance write), and `atomicWriteJson` (`:35-56`) adopts the debrief-engine pattern: unique sibling tmp (`<pid>.<timestamp>-<seq>`), guaranteed cleanup in `finally`, no unlink-then-rename last resort that can leave the target deleted, prior state preserved on persistent `EPERM`/`EACCES`.
2. **R2 (parent C6)**: Corrupt or partial state files never throw and never silently wipe durable data: loads merge parsed content over defaults (`{}` cannot TypeError in `updateFogLedger`/`autoClearFog`/`computeLitVsFogged`), an unparseable durable atlas is quarantined (`.corrupt-<ts>`) rather than replaced by defaults on next save, and the volatile index keeps its silent-rebuild contract (AD-4).
3. **R3 (parent RULE-1)**: `computeBlastRadius` (`:377-414`) builds reverse edges unconditionally from the resolved graph (the `if (!importGraph)` guard at `:383` yields fanIn 0 / contourRings 1 whenever a graph is passed), and all path keys are normalized to forward-slash workspace-relative form at `buildHotRing`/`computeBlastRadius`/lit-fog lookups so `src\a.js` or absolute inputs cannot silently miss; hot-ring scope (`touched|1-hop|full`) is honored.
4. **R4 (parent RULE-1, AD-3/AD-4)**: The scan path populates `importGraph`/`blobShaMap` (via Epic 8's `scanImportGraph` + batch SHAs) and `fingerprints` keyed by blobSha everywhere (fixing the relPath-keyed lookup in `detectReuseAndRegrets` `:324-365` that contradicts the `:94` schema); reuse detection de-duplicates symmetric pairs before the `maxCatches` slice, compares token counts — not the 12-capped fingerprint count — against `complexityFloor`, and filters pairs through `checkImmuneTolerance` (`:803`, currently no call site). Anything left unpopulated in v1 is documented as deferred, not silently dead.
5. **R5 (parent RULE-1)**: Provenance and Big-5 heuristics classify per documented intent: `classifyProvenance` grounding uses whole-word matches of informative prompt tokens with a sound ratio denominator (the substring match at `:442-447` lets `the` ground everything and mislabels AI code human-decided), human-marker regex covers `#`/`//`/`--` comment styles, the dead `source === "ide"` branch (`:431`) is wired or removed with a note; `detectBigFiveAiGuesses` (`:476-531`) excludes `node:` built-ins, matches short/scoped packages (`zod`, `@scope/pkg`), flags `authorization` only with relaxation context, bounds the silent-fallback regex across nested blocks, and scopes the timeout regex; `detectShadowDependencyBloat` (`:533`) gains its Tier-1 implementation or is documented as a deferred stub — never a silent `[]`.

## Constraints

- **C1, C6 (parent)**: Zero-dependency Node ESM, pure with respect to stdio; all writes via the atomic path with bounded collections (ledger 500, guardrails 12).
- No new user-facing Wave-2 features (PRD Deferred scope); this epic only corrects and tests what already ships.

## Done when

1. `tests/anti-rot-engine.test.mjs` is committed and green with zero `todo` markers left **except** `uses the newest matching ledger entry and honors the timestamp argument` (line `306`, `classifyEdit`), which is explicitly handed to Epic 11 Story 3 and may remain `todo` at this epic's completion (Epic 11 runs after this one); covering: first write with no `.zcode/` on a win32-style path, concurrent-writer stress (zero corrupt JSON, zero orphaned `.tmp`), corrupt/`{}`/partial loads for all three state files, the fan-in graph example from the review findings, cache population round-trips, tolerance suppression, and every corrected heuristic with its finding's false-positive fixture.
2. `grep` acceptance: no `lastIndexOf("/")` path split, no fixed `filePath + ".tmp"` name, no `if (!importGraph)` guard remains.
3. The full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green.

## Boundaries

- Belongs to siblings: ledger/hook behavior (`epic-attribution-ledger`), MCP tool validation (`epic-atlas-tool-validation`), engine SHA semantics (`epic-live-repo-grounding`).
- Not in scope: Lit-vs-Fogged Atlas UI, Guardrail Alchemy UX, Visual Stack-Trace Overlay (PRD Deferred scope → v1.1), and any change to the two tools' external schemas beyond what Epic 12 owns.

## References

- PRD — `prd-vibecompass-v1.md`, `C6`, `RULE-1`, Deferred scope (Should Have v1.1)
- architecture — `plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-3`, `AD-4`, `AD-5`, anti-rot module contract
- code-review findings 2026-11-29 — `scripts/anti-rot-engine.mjs:30` (ensureDir Windows, high), `:122` (freshness gate mismatch, high), `:383` (blast-radius guard, medium), `:331` (unpopulated cache fields/key contradiction, medium), `:58` (corrupt-state merge/tmp/unlink, medium), `:497` (Big-5 heuristics, medium), `:428` (provenance misclassification, medium)

## Notes

- Risk reason (`high`): rewrites the durability layer under three persisted state files that concurrent hooks and MCP processes write on Windows; a regression here loses durable human decisions (ratifications, tolerances, guardrails).
- High-risk check beyond criteria: rerun the Epic-2-style parallel spawned-process stress against `.zcode/vibe-debrief-index.json` and `.zcode/vibe-debrief-atlas.json` with a continuous reader loop asserting zero parse errors and zero leftover `.tmp`/`.corrupt` orphans after quiescence.
- Decision: 2026-11-29 — Story 1 (write path) lands before Story 2 (read path) because quarantine/merge semantics depend on safe writes; Story 4's populate-vs-document choice follows AD-3/AD-4 (populate what the shipped atlas_scan tool already reads; document the rest as v1.1-deferred).
- Baseline (observed 2026-11-29 during slicing; the file is untracked and was still being extended): `node --test tests/anti-rot-engine.test.mjs` → `72` tests, `53` pass, `0` fail, `19` todo. One earlier full-gate run caught the `writes state into a workspace that has no .zcode directory yet` todo (line `165`) failing outright before it was re-marked. Todo→story map: `165`/`278` (no-.zcode write, interleaved writers) → Story 1; `378`/`666` (backslash normalization, explicit import graph) → Story 3; `422` (same SHA source both sides of the gate) → Story 4 jointly with Epic 9 Story 1's keep-or-remove decision; `561`/`580`/`598` (twin once, tolerance skip, fingerprint key) → Story 4; `720`/`734`/`779`/`790`+ (short-token grounding, hash-comment markers, node built-ins, short/scoped packages) → Story 5; `306` (newest ledger entry) → Epic 11 Story 3. Line numbers shift as the suite is extended — stories cite test names as the stable reference.
- Waits on epic-atomic-state because: R1 aligns `atomicWriteJson` with the proven `buildSiblingTempPath` + retry/fallback pattern instead of reinventing it. Waits on epic-live-repo-grounding because: containment/normalization helpers (`8.1`) and batch SHA semantics (`8.6`) are inputs to R3/R4, and `8.1` repairs the zero-dependency guard that this epic's committed suite would otherwise trip (fixture strings `express`/`zod`/`@acme/thing` at `tests/anti-rot-engine.test.mjs:761,797,799` — verified gate failure 2026-11-29). Waits on epic-freshness-lock because: Story 4's shared todo `compares the same SHA source on both sides of the gate` (`:422`) can only be converted after `9.1` records the `checkFreshnessGate` keep-or-remove decision.
- Layer files: `scripts/anti-rot-engine.mjs`, `tests/anti-rot-engine.test.mjs` (untracked at slice time — Story 1 commits it as the red baseline).
