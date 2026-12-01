---
title: 'guardrail_action validation & honest responses'
type: fix
ticket: 2
story: '12.2'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: high
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R2, R3]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atlas-tool-validation/epic-atlas-tool-validation.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atlas-tool-validation/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atlas-tool-validation/tickets/plan-12.1-atlas-scan-validation-normalization-functional-scope.md'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - 'scripts/mcp-server.mjs'
  - 'scripts/anti-rot-engine.mjs'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/debrief-engine.mjs'
  - 'tests/vibecompass-transports.test.mjs'
  - 'tests/anti-rot-engine.test.mjs'
warnings:
  - 'STALE SLICE LINE NUMBERS: `tickets.toml:21` and `epic-atlas-tool-validation.md:29-30` cite pre-refactor lines. On the current 2026-12-01 working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Epic 10–13 work), actual locations are: `vibe_debrief_guardrail_action` schema `scripts/mcp-server.mjs:881-935` (`guardrailRule` at `:904-913`), handler `scripts/mcp-server.mjs:1393-1493` (post-action `buildFullPanelState` at `:1488`), `tools/call` error wrapper `:1554-1572`; engine `computeLitVsFogged` `scripts/anti-rot-engine.mjs:1568-1624` (null-SHA guard `:1600`), `autoClearFog` `:1632-1646`, `synthesizeGuardrailRule` `:1703-1728`, `saveGuardrailRule` `:1733-1771`, `writeGuardrailsToAgentsMd` `:1780-1798`; stdio tests `tests/vibecompass-transports.test.mjs:714-972`; engine tests `tests/anti-rot-engine.test.mjs:1667-1687, :1822-1860, :1896-1968`.'
  - 'ALREADY LANDED ON UNCOMMITTED WORKING TREE (verified 2026-12-01): An earlier pass on this working tree already implemented every R2/R3 fix in `scripts/mcp-server.mjs` and `scripts/anti-rot-engine.mjs`, converted all Story 12.2 tests in `tests/anti-rot-engine.test.mjs` and `tests/vibecompass-transports.test.mjs` (plus Story 12.3 tests), and updated `tickets.toml:20` to `status = "done"`. Direct inspection and full-suite execution on 2026-12-01 confirmed every verify clause passes (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> 589 tests across 88 suites, 587 pass, 0 fail, 2 skipped, 0 todo; `grep -rn "TODO" tests/` -> 0 matches; all 4 version locations synced to `0.4.0`). The downstream build step should audit every acceptance criterion against the working tree, re-run the deterministic verification gate, and only edit code/tests if an uncovered edge case or regression is found. Do not revert or disturb any uncommitted work.'
  - 'RECORDED DECISION — `destination: "agents"` (resolves `tickets.toml:27` `unknown`): KEEP THE IMPLEMENTED `AGENTS.md` MANAGED BLOCK. `writeGuardrailsToAgentsMd` (`scripts/anti-rot-engine.mjs:1780-1798`) atomically upserts `<!-- vibe-debrief:guardrails --> ... <!-- /vibe-debrief:guardrails -->` via `atomicWriteText`, preserves all prose outside markers, strips balanced and bare HTML comment tokens (`<!--`/`-->`), matches the schema at `scripts/mcp-server.mjs:914-918`, and passes both `tests/vibecompass-transports.test.mjs:857-903` and `tests/anti-rot-engine.test.mjs:1928-1968`. Because the block is fully auto-managed on explicit `save-guardrail` calls (identical to `<!-- bmad:context -->`), it introduces zero manual upkeep (consistent with PRD C5) and preserves v0.4.0 schema compatibility.'
  - 'EXISTING CONTRACT — `anchorPath` CONTAINMENT WITHOUT DISK-EXISTENCE GATE ON `save-guardrail`: Existing tests `tests/vibecompass-transports.test.mjs:563-590` (asserts `scan.guardrailStatus.brokenAnchor` contains `"lib/util.js"` after MCP `save-guardrail` without creating the file on disk), `:592-609` (`twinFileA`/`twinFileB` synthesis without files on disk), `:857-903` (`destination: "agents"` without `lib/util.js` on disk), and `tests/anti-rot-engine.test.mjs:1830-1860, :1928-1968` save guardrails whose `anchorPath` is not on disk. Enforcing `anchorPath` as a non-empty, contained, normalized workspace-relative path (`resolveWorkspacePath` / `normalizePathKey`) WITHOUT requiring `existsSync` preserves broken-anchor reporting while preventing traversal, absolute escapes, root-self `"."`, empty/non-string paths, and undefined anchors. By contrast, `ratify` and `clear-fog` MUST require an existing, hashable regular file on disk (40-char hex `blobSha`).'
deferred:
  - 'Wave-2 UI surfaces (Lit-vs-Fogged Atlas panel UI, Guardrail Alchemy UX, `replayGuardrailsForHotRing` surfaces) — PRD Deferred scope (v1.1).'
  - 'Epic 18 acceptance checks.'
---

<intent-contract>

## Intent

**Problem:** Story 12.2 (`R2`, `R3`, parent `RULE-1` & `C6`) requires `vibe_debrief_guardrail_action` (`scripts/mcp-server.mjs:1393-1493`) and its backing engine helpers (`scripts/anti-rot-engine.mjs:1632-1798`) to validate every input across all four action branches (`ratify`, `clear-fog`, `dismiss-twin`, `save-guardrail`), refuse nonexistent/escaping/malformed targets without touching durable state, never anchor rules at `undefined` or `"unknown"`, enforce honest `destination` semantics (`memory` vs `agents`), and rebuild `structuredContent` AFTER the action mutates state.

**Current State Audit (2026-12-01):** All six Story 12.2 defect areas were audited directly against the current working tree (`HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Epic 10–13 edits) and verified passing:
1. **`ratify` / `clear-fog` containment & non-null SHA (`scripts/mcp-server.mjs:1399-1413, :1479-1484`; `scripts/anti-rot-engine.mjs:1600, :1632-1646`):** `resolveGuardrailTarget` requires a non-empty string contained via `resolveWorkspacePath` and a non-null hex `blobSha` from `getFileBlobSha`. `autoClearFog` refuses empty/non-string `blobSha` and invalid paths; `computeLitVsFogged` guards `currentSha && litEntry.blobSha && currentSha === litEntry.blobSha` (no `null === null`).
2. **`dismiss-twin` validation & normalization (`scripts/mcp-server.mjs:1413-1435`):** Requires non-empty string `twinFileA` and `twinFileB` contained via `resolveWorkspacePath`, validates optional `whyNote` as string when provided, and hashes canonical POSIX keys via `hashStructuralPair(fileA, fileB)`.
3. **`save-guardrail` handler & schema enforcement (`scripts/mcp-server.mjs:904-913, :1436-1479`):** `guardrailRule` schema declares `required: ["anchorPath", "anchorSymbol", "rule"]`. Handler validates `destination` (`"memory" | "agents"`), separates `args.guardrailRule !== undefined` (rejecting `null`, arrays, primitives, `{}` instead of falling through) from twin synthesis (requiring contained non-empty `twinFileA`/`twinFileB`), validates contained `anchorPath`, non-empty trimmed `anchorSymbol`, and non-empty trimmed `rule`, and passes a non-mutated copy to `saveGuardrailRule`.
4. **Engine-level `synthesizeGuardrailRule` & `saveGuardrailRule` hardening (`scripts/anti-rot-engine.mjs:1703-1771`):** `synthesizeGuardrailRule` throws when `regretCatch` is non-object or `newFile`/`existingFile` is missing/blank (never anchors at `"unknown"`). `saveGuardrailRule` validates `destination`, `isPlainObject(rule)`, canonical contained `anchorPath` via `normalizePathKey`, and non-empty trimmed `anchorSymbol`/`rule`; deduplicates strictly on defined canonical `(anchorPath, anchorSymbol)` (immune to `undefined === undefined` and Windows `\\` vs POSIX `/` mismatch); preserves the 12-rule cap and atomic `saveAtlasState`.
5. **Honest `destination: "agents"` managed block (`scripts/anti-rot-engine.mjs:1769, :1780-1798`):** `writeGuardrailsToAgentsMd` atomically writes `<!-- vibe-debrief:guardrails --> ... <!-- /vibe-debrief:guardrails -->` in `<workspace>/AGENTS.md` via `atomicWriteText`, preserves all surrounding prose across updates, and strips both balanced `<!--...-->` comments and bare `<!--`/`-->` tokens.
6. **Post-action `structuredContent` rebuild (`scripts/mcp-server.mjs:1488-1492`):** `buildFullPanelState(workspaceRoot)` executes AFTER the action `if/else if` chain, so Epic 9 freshness fields reflect post-action disk state (e.g., `AGENTS.md` writes flip freshness to `"stale"`).

**Approach (for the build step):**
- Confirm no regressions or uncovered edge cases exist across all R2/R3 clauses in `scripts/mcp-server.mjs` and `scripts/anti-rot-engine.mjs` (no production or test edits are expected unless a gap surfaces during build verification).
- Re-run the full verification gate (`node --test tests/anti-rot-engine.test.mjs tests/vibecompass-transports.test.mjs`, `grep -rn "TODO" tests/`, and `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`) to verify every Story 12.2 acceptance criterion over spawned stdio and direct engine calls.

## Boundaries & Constraints

**Always:**
- Preserve the MCP transport rejection contract pinned by the suite: handler throws inside `handleToolCall` map to MCP tool-result frames with `isError: true` via `scripts/mcp-server.mjs:1554-1572`, asserted by `callTools` (`tests/vibecompass-transports.test.mjs:78`, zero JSON-RPC `error` frames) and `assertToolError` (`:106`).
- Route all durable writes through Epic 10.1's atomic path (`saveAtlasState`, `recordImmuneTolerance`, `atomicWriteText` for `AGENTS.md`).
- Gate any stdio or engine test requiring the `git` binary with `{ skip: needsGit }` (`tests/vibecompass-transports.test.mjs:55`).
- Maintain zero external dependencies, reserve `stdout` strictly for JSON-RPC 2.0 frames, and pass the full AGENTS.md verification gate (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`).

**Never:**
- Never emit a JSON-RPC `error` frame (`-32602`/`-32603`) for `tools/call` validation failures — `callTools` and `assertToolError` require `isError: true` tool-result frames.
- Never require `anchorPath` (on `save-guardrail`) or `twinFileA`/`twinFileB` (on `dismiss-twin`) to exist on disk — existing tests (`tests/vibecompass-transports.test.mjs:563-609, :857-903`) rely on lexical workspace containment so `checkGuardrailAnchors` can report `brokenAnchor` and twin pairs can be dismissed regardless of disk presence.
- Never drop `destination: "agents"` or return `status: "saved"` for an unwritten destination.
- Never revert or disturb uncommitted Epic 10–13 work on the working tree.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling & Disk Invariant |
|---|---|---|---|
| `ratify` / `clear-fog` missing file | `{ action: "ratify" \| "clear-fog", filePath: "no/such/file.js" }` | `isError: true`, text matches `/not found\|does not exist\|unhashable/i` | `.zcode/vibe-debrief-atlas.json` untouched / absent; never stores `blobSha: null` (`tests/vibecompass-transports.test.mjs:714-728`) |
| `ratify` / `clear-fog` escaping, absolute, root-self, or non-string path | `filePath: "../vibe-debrief-outside-target.js"`, absolute outside path, `"."`, `123` | `isError: true`, text matches `/outside\|containment\|escapes\|filePath required/i` | Atlas untouched / absent (`tests/vibecompass-transports.test.mjs:730-751`) |
| `ratify` / `clear-fog` Windows separators | `"src/lib/util.js"` then `"src\\lib\\util.js"` (existing file) | Success; single canonical key `["src/lib/util.js"]` in `atlas.litFiles` with 40-char hex `blobSha` | Atomic write via `saveAtlasState` (`tests/vibecompass-transports.test.mjs:753-772`) |
| `dismiss-twin` valid POSIX / Windows paths | `{ twinFileA: "src\\a.js", twinFileB: "src\\b.js", whyNote: "mirror" }` | Success; `fileA: "src/a.js"`, `fileB: "src/b.js"`, `pairHash === hashStructuralPair("src/a.js", "src/b.js")`, `status: "immune-tolerated"` | Writes `.zcode/anti-rot-tolerance.json` atomically (`tests/vibecompass-transports.test.mjs:921-933`) |
| `dismiss-twin` non-string or escaping paths / bad `whyNote` | `twinFileA: 123, twinFileB: {}`, `twinFileA: "../outside.js"`, `twinFileA: "."`, `whyNote: 42` | `isError: true`, message names required strings / workspace root / string `whyNote` | Tolerance file untouched / absent (`tests/vibecompass-transports.test.mjs:905-919`) |
| `save-guardrail` malformed `guardrailRule` | `{}`, `null`, missing `anchorSymbol`, blank `rule`, escaping `anchorPath: "../outside.js"`, root-self `"."` | `isError: true`, text matches `/anchorPath\|anchorSymbol\|invalid guardrailRule/i` | Atlas & `AGENTS.md` untouched / absent; follow-up `atlas_scan` stays usable (`tests/vibecompass-transports.test.mjs:774-808, :837-855`) |
| `save-guardrail` no rule & missing/escaping twins | `{ action: "save-guardrail" }`, `{ action: "save-guardrail", twinFileA: "../outside.js", twinFileB: "lib/util.js" }` | `isError: true`; `synthesizeGuardrailRule` throws instead of anchoring at `"unknown"` | Atlas untouched / absent (`tests/vibecompass-transports.test.mjs:793-807`) |
| `save-guardrail` valid twin synthesis | `{ action: "save-guardrail", twinFileA: "src/new.js", twinFileB: "src/existing.js" }` | Success; synthesized `anchorPath: "src/existing.js"`, `anchorSymbol: "helper"`, non-empty `rule`, `destination: "memory"` | Stored under canonical POSIX `anchorPath` (`tests/vibecompass-transports.test.mjs:592-609`) |
| `save-guardrail` duplicate defined rules + 12-cap | Same `(anchorPath, anchorSymbol)` via `"lib/util.js"` and `"lib\\util.js"`; 14 distinct rules | Deduplicates to 1 entry in `activeGuardrails`; 14 rules cap at 12 (oldest evicted) | Never matches `undefined === undefined` even if legacy corrupt entry exists (`tests/vibecompass-transports.test.mjs:810-831`; `tests/anti-rot-engine.test.mjs:1830-1860`) |
| `save-guardrail` `destination: "agents"` & invalid destination | Valid rules + existing `AGENTS.md` prose + rule containing `-->`; then `destination: "bogus"` | Valid saves return `status: "saved"`, `destination: "agents"`, upsert single `<!-- vibe-debrief:guardrails --> ... <!-- /vibe-debrief:guardrails -->` block preserving user prose and stripping `<!--`/`-->`; `"bogus"` returns `isError: true` | `AGENTS.md` written atomically; `"bogus"` leaves atlas & `AGENTS.md` untouched (`tests/vibecompass-transports.test.mjs:857-903`; `tests/anti-rot-engine.test.mjs:1928-1968`) |
| Post-action `structuredContent` snapshot | Persisted debrief freshness-locked on `AGENTS.md`, then `save-guardrail` (`destination: "agents"`) mutates `AGENTS.md` | `structuredContent.guardrailAction.status === "saved"`, `structuredContent.freshness.status === "stale"`, `structuredContent.currentDebrief.freshness.changed` includes `"AGENTS.md"` | Proves `buildFullPanelState` runs AFTER the action (`scripts/mcp-server.mjs:1488`; `tests/vibecompass-transports.test.mjs:939-971`) |
| Direct engine `synthesizeGuardrailRule` / `saveGuardrailRule` | `synthesizeGuardrailRule({})/null`; `saveGuardrailRule(root, {})/null/escaping/missing-symbol/blank`; `destination: "bogus"` | Each throws clear `Error`; atlas untouched / absent | `checkGuardrailAnchors` still tolerates legacy corrupt entries seeded via `saveAtlasState` (`tests/anti-rot-engine.test.mjs:1822-1828, :1896-1926`) |

</intent-contract>

## Code Map

Baseline verified 2026-12-01 (`HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Epic 10–13 edits):
- Full gate: `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit 0, **589 tests across 88 suites (587 pass, 0 fail, 2 skipped, 0 todo)**; all 4 version locations synced to `0.4.0`.
- Targeted suites: `node --test tests/vibecompass-transports.test.mjs tests/anti-rot-engine.test.mjs` -> exit 0, **167 tests across 19 suites (167 pass, 0 fail, 0 skipped, 0 todo)**.
- Remaining `TODO` markers in `tests/`: `grep -rn "TODO" tests/` -> **0 matches**.

Implementation & test locations (already landed on working tree; audit during build step):
- `scripts/anti-rot-engine.mjs`:
  - `:273` `normalizePathKey(workspaceRoot, value)` — canonical POSIX workspace-relative key or `null` on escaping/empty/root-self/NUL/non-string input.
  - `:1568-1624` `computeLitVsFogged` — `:1600` guards `currentSha && litEntry.blobSha && currentSha === litEntry.blobSha`.
  - `:1632-1646` `autoClearFog` — rejects non-string/empty `blobSha` and invalid/escaping paths.
  - `:1703-1728` `synthesizeGuardrailRule(regretCatch)` — throws on non-object `regretCatch` or missing/blank `newFile`/`existingFile`.
  - `:1733-1771` `saveGuardrailRule(workspaceRoot, rule, destination = "memory")` — validates `destination`, `isPlainObject(rule)`, canonical `anchorPath` via `normalizePathKey`, non-empty trimmed `anchorSymbol`/`rule`; dedupes strictly on defined canonical `(anchorPath, anchorSymbol)`; enforces 12-rule cap and atomic `saveAtlasState`; invokes `writeGuardrailsToAgentsMd` when `destination === "agents"`.
  - `:1780-1798` `writeGuardrailsToAgentsMd(workspaceRoot, guardrails)` — strips `<!--...-->` and bare `<!--`/`-->` tokens, upserts marker-bounded block via `atomicWriteText`, preserves all surrounding prose.
- `scripts/mcp-server.mjs`:
  - `:881-935` `vibe_debrief_guardrail_action` tool definition — `:904-913` declares `guardrailRule.required: ["anchorPath", "anchorSymbol", "rule"]`; `:914-918` declares `destination` enum `["memory", "agents"]`.
  - `:1393-1493` `vibe_debrief_guardrail_action` handler:
    - `:1399-1406` `resolveGuardrailTarget` — string check, `resolveWorkspacePath`, non-null `getFileBlobSha`.
    - `:1408-1412` & `:1479-1483` `ratify` & `clear-fog` — use `resolveGuardrailTarget` + `autoClearFog`.
    - `:1413-1435` `dismiss-twin` — validates `twinFileA`/`twinFileB` as non-empty contained strings, optional string `whyNote`, hashes normalized POSIX keys.
    - `:1436-1478` `save-guardrail` — validates `destination`, branches explicitly on `args.guardrailRule !== undefined`, validates contained `twinFileA`/`twinFileB` before synthesis, enforces contained `anchorPath`, non-empty trimmed `anchorSymbol`, and non-empty trimmed `rule` on a non-mutated copy before `saveGuardrailRule`.
    - `:1488-1492` post-action `const panelState = buildFullPanelState(workspaceRoot);` and `structuredContent: { ...panelState, guardrailAction: details }`.
  - `:1554-1572` `tools/call` wrapper mapping handler throws to `{ isError: true, content: [...] }`.
- `tests/anti-rot-engine.test.mjs`:
  - `:1667-1687` null-SHA guard (`computeLitVsFogged` + `autoClearFog`).
  - `:1822-1828` `synthesizeGuardrailRule` rejects missing/blank `newFile`/`existingFile` instead of `"unknown"`.
  - `:1830-1860` canonical dedupe (POSIX + Windows), 12-rule cap, and immunity to legacy corrupt entries.
  - `:1896-1926` `saveGuardrailRule` rejects malformed/escaping rules without creating atlas while `checkGuardrailAnchors` tolerates legacy corrupt entries.
  - `:1928-1968` `destination: "agents"` managed block, prose preservation, marker sanitization, and unknown-destination rejection.
- `tests/vibecompass-transports.test.mjs`:
  - `:513-536` post-action panel snapshot + action details in `structuredContent`.
  - `:714-728` refuses `ratify`/`clear-fog` on nonexistent path with untouched atlas.
  - `:730-751` refuses escaping `../`, absolute outside, `"."`, and non-string `filePath` with untouched atlas.
  - `:753-772` normalizes Windows separators to one Lit entry (`{ skip: needsGit }`).
  - `:774-855` validates `guardrailRule` (`{}`, `null`, missing `anchorSymbol`, blank `rule`, escaping `anchorPath`, twin-less synthesis, escaping `twinFileA`), dedupes POSIX/Windows anchors, keeps protocol clean.
  - `:857-903` `destination: "agents"` managed block, prose preservation, `-->` stripping, and `"bogus"` destination rejection.
  - `:905-937` `dismiss-twin` input validation and Windows separator normalization.
  - `:939-971` post-action `structuredContent` freshness rebuild proving `AGENTS.md` write flips freshness to `"stale"` (`{ skip: needsGit }`).

Read-only anchors (do not modify):
- `scripts/live-repo-engine.mjs:140-200` (`resolveWorkspacePath`), `:432` (`getFileBlobSha`).
- `scripts/debrief-engine.mjs:1618` (`withFreshnessLock`), `:4777` (`buildFullPanelState`).

## Tasks & Acceptance

**Execution (for the build step):**
- [ ] Audit `scripts/anti-rot-engine.mjs:1568-1798` (`computeLitVsFogged`, `autoClearFog`, `synthesizeGuardrailRule`, `saveGuardrailRule`, `writeGuardrailsToAgentsMd`) against every R2/R3 invariant; patch only if an uncovered edge case is found.
- [ ] Audit `scripts/mcp-server.mjs:881-935` and `:1393-1493` (`vibe_debrief_guardrail_action` schema and all four action branches + post-action `buildFullPanelState` at `:1488`); patch only if an uncovered edge case is found.
- [ ] Audit Story 12.2 coverage in `tests/anti-rot-engine.test.mjs` (`:1667-1687`, `:1822-1860`, `:1896-1968`) and `tests/vibecompass-transports.test.mjs` (`:714-971`) against every verify clause in `tickets.toml:22`; add tests only if a gap is found.
- [ ] Execute the Verification commands and confirm zero failures, zero `TODO` markers, and 4-file version sync.

**Acceptance Criteria:**
- Given a nonexistent path (`no/such/file.js`) or an escaping/absolute/root-self/non-string path (`../outside`, absolute outside path, `.`, `123`), when `vibe_debrief_guardrail_action` runs `ratify` or `clear-fog` over stdio, then each returns `isError: true` with a clear message and leaves `.zcode/vibe-debrief-atlas.json` untouched/absent.
- Given `src/lib/util.js` on disk, when `ratify` runs with `"src/lib/util.js"` and `clear-fog` runs with `"src\\lib\\util.js"`, then `.zcode/vibe-debrief-atlas.json` holds exactly one `litFiles` entry keyed `"src/lib/util.js"` with a 40-char hex `blobSha`.
- Given non-string (`123`, `{}`), escaping (`../outside.js`), or root-self (`.`) `twinFileA`/`twinFileB`, or non-string `whyNote`, when `dismiss-twin` runs over stdio, then each returns `isError: true` and leaves `.zcode/anti-rot-tolerance.json` untouched/absent; given `"src\\a.js"` and `"src\\b.js"`, `pairHash` equals `hashStructuralPair("src/a.js", "src/b.js")`.
- Given `{}`, `null`, missing `anchorSymbol`, blank `rule`, escaping `anchorPath`, or no `guardrailRule` and no twins, when `save-guardrail` runs over stdio (or when `saveGuardrailRule`/`synthesizeGuardrailRule` is called directly), then each rejects with a clear error, never stores an undefined or `"unknown"` anchor, and leaves the atlas file untouched/absent; duplicate defined rules (including `lib\\util.js` vs `lib/util.js`) dedupe to 1 entry while preserving the 12-rule cap.
- Given `destination: "agents"` with valid rules, `save-guardrail` writes `<workspace>/AGENTS.md` atomically with a single `<!-- vibe-debrief:guardrails --> ... <!-- /vibe-debrief:guardrails -->` managed block, preserves existing content outside the markers across repeated saves, strips `<!--`/`-->` tokens, and rejects unknown destinations (`"bogus"`) without touching atlas or `AGENTS.md`.
- Given a persisted debrief freshness-locked on `AGENTS.md`, when `save-guardrail` with `destination: "agents"` updates `AGENTS.md`, then the response's `structuredContent.freshness.status` is `"stale"` and `structuredContent.currentDebrief.freshness.changed` includes `"AGENTS.md"` (proving post-action `buildFullPanelState` rebuild).
- Given the full repo gate, `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` exits `0` with `0` failures, `0` `TODO` markers in `tests/`, and all 4 version locations synced to `0.4.0`.

## Implementation Notes

- Prior 2026-12-01 working-tree edits already landed the Story 12.2 implementation and tests across `scripts/anti-rot-engine.mjs`, `scripts/mcp-server.mjs`, `tests/anti-rot-engine.test.mjs`, and `tests/vibecompass-transports.test.mjs`. Re-verified during this planning pass on 2026-12-01; no code changes were made during planning.

## Plan Change Log

- **2026-12-01 (Build Task #22, route oneshot/review none):** Audited every acceptance criterion against the working tree per the `ALREADY LANDED` warning — `scripts/mcp-server.mjs:1399-1492` (`resolveGuardrailTarget`, all four action branches, post-action `buildFullPanelState`), `scripts/anti-rot-engine.mjs:273-302, :1568-1624, :1632-1646, :1703-1798` (`normalizePathKey`, null-SHA guard, `autoClearFog`, `synthesizeGuardrailRule`, `saveGuardrailRule` dedupe + 12-cap, `writeGuardrailsToAgentsMd` managed block) — and found no uncovered edge case; zero code or test edits made. Re-ran the gate: `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit 0, 589 tests / 88 suites (587 pass, 0 fail, 2 skipped, 0 todo), all 4 versions synced to 0.4.0; targeted `node --test tests/vibecompass-transports.test.mjs tests/anti-rot-engine.test.mjs` -> exit 0, 167/167 pass; `grep -rn "TODO" tests/` -> 0 matches. All 12 named stdio/engine cases confirmed passing in gate output. Frontmatter `status: done`; `tickets.toml:20` already `done` (left untouched).
- **2026-12-01 (Planning Task #21 refresh):** Re-audited against the current uncommitted working tree (post Epic 10–13 changes). Updated all drifted line numbers (`scripts/mcp-server.mjs:881-935, :1393-1493, :1554-1572`, `scripts/anti-rot-engine.mjs:1703-1798`, `tests/vibecompass-transports.test.mjs:714-971`, `tests/anti-rot-engine.test.mjs:1667-1968`), recorded that all R2/R3 fixes and tests are already landed and passing on the working tree (589 tests across 88 suites, 587 pass, 0 fail, 2 skipped, 0 todo; 0 `TODO` matches in `tests/`), and reset frontmatter `status: ready-for-dev` for the build verification pass.

## Review Triage Log

## Design Notes

- **Recorded decision on `destination: "agents"` (`tickets.toml:27` `unknown`):** Keep the `AGENTS.md` managed-block implementation (`scripts/anti-rot-engine.mjs:1780-1798`). Rationale: (1) it writes atomically via Epic 10.1's `atomicWriteText`, preserves all user content outside `<!-- vibe-debrief:guardrails --> ... <!-- /vibe-debrief:guardrails -->`, and passes both `tests/vibecompass-transports.test.mjs:857-903` and `tests/anti-rot-engine.test.mjs:1928-1968`; (2) because the block is fully auto-managed on explicit `save-guardrail` calls (identical to `<!-- bmad:context -->`), it requires zero manual user upkeep (consistent with PRD C5); (3) dropping the enum value would break shipped v0.4.0 schema compatibility.
- **Why `anchorPath` enforces containment + normalization without `existsSync`:** `save-guardrail` intentionally supports rules whose anchor file may be flagged as `brokenAnchor` by `checkGuardrailAnchors` — pinned by `tests/vibecompass-transports.test.mjs:563-609, :857-903` and `tests/anti-rot-engine.test.mjs:1830-1860, :1928-1968`. By contrast, `ratify` and `clear-fog` MUST hash a real file via `getFileBlobSha` so `blobSha` is always a 40-char hex string and never `null`.
- **Why `buildFullPanelState` runs post-action (`scripts/mcp-server.mjs:1488`):** Epic 9 (`0b34f64`) added live `assessFreshnessLocks` to `buildFullPanelState` (`scripts/debrief-engine.mjs:4777`). Running it after the action guarantees `structuredContent.freshness` reflects post-action mutations (such as `destination: "agents"` updating `AGENTS.md`) and avoids wasted work on rejected calls, matching every other mutating MCP tool in `scripts/mcp-server.mjs`.
- **Transport rejection contract (`isError: true`):** Consistent with Story 12.1 (`plan-12.1-atlas-scan-validation-normalization-functional-scope.md:74`), `callTools` (`tests/vibecompass-transports.test.mjs:78`) asserts zero JSON-RPC `error` frames and `assertToolError` (`:106`) pins `isError: true` tool-result frames routed via `scripts/mcp-server.mjs:1554-1572`.
- **Engine + handler defense-in-depth:** Validating `rule` in BOTH `scripts/mcp-server.mjs:1436-1476` and `saveGuardrailRule` (`scripts/anti-rot-engine.mjs:1733-1771`), and rejecting twin-less synthesis in `synthesizeGuardrailRule` (`:1703-1728`), guarantees neither MCP callers nor direct engine callers can persist `{}` / `undefined` / `"unknown"` anchors.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/anti-rot-engine.test.mjs tests/vibecompass-transports.test.mjs` — expected: exit 0, 0 fail.
- `grep -rn "TODO" tests/` — expected: zero matches across `tests/`.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` — expected: exit 0, 0 fail, all 4 version locations synced to `0.4.0` (matches `tickets.toml:22` verify and `AGENTS.md` gate).
