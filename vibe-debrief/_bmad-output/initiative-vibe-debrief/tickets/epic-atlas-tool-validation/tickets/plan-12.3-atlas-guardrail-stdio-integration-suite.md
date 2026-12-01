---
title: 'Atlas/guardrail stdio integration suite'
type: test
ticket: 3
story: '12.3'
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
covers: [R4]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atlas-tool-validation/epic-atlas-tool-validation.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atlas-tool-validation/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-atlas-tool-validation/tickets/plan-12.2-guardrail-action-validation-honest-responses.md'
  - 'tests/vibecompass-transports.test.mjs'
  - 'tests/helpers.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/anti-rot-engine.mjs'
  - 'scripts/live-repo-engine.mjs'
warnings:
  - oversized
  - 'STALE SLICE LINE NUMBERS: `tickets.toml:34` cites pre-refactor line `tests/vibecompass-transports.test.mjs:557` for the spaces-path TODO test. On the 2026-12-01 working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Epic 10, 11, 12.1, and 12.2 edits), the converted spaces-path test sits at `tests/vibecompass-transports.test.mjs:666-712` (no `TODO:` prefix, `{ skip: needsGit }` set).'
  - 'WORKING TREE BASELINE (re-verified 2026-12-01, Planning Task #23): HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` plus uncommitted Epic 10, 11, 12.1, and 12.2 changes. Full gate re-run this session: `node --test "tests/*.test.mjs"` -> exit 0, 589 tests across 88 suites (587 pass, 0 fail, 2 skipped, 0 node:test todo; the 2 skips are Windows filename-restriction fixtures in `tests/live-repo-engine.test.mjs:599` and `:1429`, unrelated to this story); `node scripts/check-version-sync.mjs` -> exit 0, all 4 version locations synced to `0.4.0`. Targeted `node --test tests/vibecompass-transports.test.mjs` -> exit 0, 49 tests across 5 suites (49 pass, 0 fail, 0 skipped — git binary present so every `{ skip: needsGit }` case ran). Do not revert or disturb any uncommitted work.'
  - 'ALREADY LANDED & VERIFIED (Planning Task #23 audit, 2026-12-01): every Story 12.3 deliverable is implemented and green on the working tree — an earlier pass converted the spaces-path test and added the full round-trip coverage. Verified by direct read plus full-suite execution this session: (1) zero `TODO` markers anywhere in `tests/` (`grep -rn "TODO" tests/` -> 0 matches; `grep -c "todo" tests/vibecompass-transports.test.mjs` -> 0); (2) spaces-path ratify/clear-fog round trip at `tests/vibecompass-transports.test.mjs:666-712` ratifies `sp ace.txt`, `sp ace.js`, and `dir with space/nested file.txt` in a `createVibeGitFixture` workspace with no pre-created `.zcode/`, asserting 40-char hex `blobSha` on the wire and on disk; (3) temp git workspace round trips at `:979-1128` (ratify->scan lit+fresh -> out-of-band edit -> stale; `populateIndexCache` -> twin catch -> `dismiss-twin` -> `.zcode/anti-rot-tolerance.json` on disk -> rescan `catches: []`; 14 `save-guardrail` calls -> 12-cap on disk + `guardrailStatus.valid`/`brokenAnchor`); (4) byte-identity test at `:1130-1212` pre-seeds all three `.zcode/` state files plus `AGENTS.md` and asserts `Buffer.compare === 0` plus zero `.tmp`/`.corrupt` strays across 32 invalid calls; (5) workspace-root precedence test at `:1214-1296` isolates all 4 tiers via `withEnv`. The downstream build step should audit every acceptance criterion against the working tree, re-run the deterministic verification gate, and only edit tests if an uncovered edge case or regression is found. Do not revert or disturb any uncommitted work.'
deferred:
  - 'Wave-2 UI surfaces (Lit-vs-Fogged Atlas panel UI, Guardrail Alchemy UX, `replayGuardrailsForHotRing` surfaces) — PRD Deferred scope (v1.1).'
  - 'Epic 18 acceptance suite.'
---

<intent-contract>

## Intent

**Problem:** Story 12.3 (`R4`, parent `RULE-1`) closes the remaining stdio integration test gaps in `tests/vibecompass-transports.test.mjs` after Stories 12.1 and 12.2 hardened `vibe_debrief_atlas_scan` and `vibe_debrief_guardrail_action`. At slice time the suite carried a `TODO:` spaces-path test and lacked five coverage requirements against `tickets.toml:34-35` and `epic-atlas-tool-validation.md:31`: temp-git-workspace round trips without pre-created `.zcode/`, a `dismiss-twin` catch-suppression rescan, a `save-guardrail` 12-cap over stdio, a byte-identity check on pre-seeded state files, and a workspace-root resolution precedence test.

**Current state (Planning Task #23 audit, 2026-12-01):** every gap is already closed on the working tree and the full gate is green. The suite now has 49 tests across 5 describes (all passing): the converted spaces-path test (`:666-712`), the guardrail round trips (`:458-511`, `:513-537`, `:538-561`, `:563-590`, `:592-609`), the new `VibeCompass stdio round trips & workspace resolution` describe (`:978-1297`) with the temp-git round trip (`:979-1128`), the pre-seeded byte-identity test (`:1130-1212`), and the workspace-root precedence test (`:1214-1296`). Zero `TODO` markers remain in `tests/`.

**Approach:** The downstream build step is a verification pass: audit every acceptance criterion against the working tree, re-run the deterministic gate (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`), confirm zero `TODO` markers in the atlas/guardrail describes, and edit tests only if the audit uncovers a real gap or regression. No production code changes are expected: `getFileBlobSha` (`scripts/live-repo-engine.mjs:432-437`) already runs shell-free `runGit(workspaceRoot, ["hash-object", "--", target.rel])`, `saveGuardrailRule` already enforces the 12-cap (`scripts/anti-rot-engine.mjs:1763-1766`), and `getWorkspaceRoot` already resolves in the documented order (`scripts/mcp-server.mjs:57-61`).

## Boundaries & Constraints

**Always:**
- Keep every existing passing test green across all 5 describes in `tests/vibecompass-transports.test.mjs` (`:188-231`, `:237-451`, `:457-974`, `:978-1297`, `:1303-1923`) and across `tests/*.test.mjs`.
- Use the existing stdio harness in `tests/vibecompass-transports.test.mjs`: `callTools` (asserting exit code 0, empty `stderr`, 1:1 JSON-RPC 2.0 response frames, zero JSON-RPC `error` frames at `:78-103`), `assertToolError` (`isError: true`, `:106-109`), `createVibeGitFixture` (`:124-138`), `snapshotStateFiles` / `assertStateFilesByteIdentical` (`:140-170`), plus `createTempGitWorkspace`, `createTempHome`, and `withEnv` from `tests/helpers.mjs`.
- Gate every test requiring the `git` binary (`ratify`, `clear-fog`, `getFileBlobSha`, `populateIndexCache`) with `{ skip: needsGit }` (`tests/vibecompass-transports.test.mjs:48-55`).
- Isolate `ZCODE_WORKSPACE_ROOT`, `ZCODE_PROJECT_DIR`, and `CLAUDE_PROJECT_DIR` using `withEnv({ ZCODE_WORKSPACE_ROOT: undefined, ZCODE_PROJECT_DIR: undefined, CLAUDE_PROJECT_DIR: undefined }, ...)` (`tests/helpers.mjs:311-332`) when testing workspace-root resolution order, because `runNodeProcess` merges `{ ...process.env, ...env }` (`tests/helpers.mjs:431-499`).
- Zero external dependencies; keep `stdout` strictly JSON-RPC 2.0; pass the full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`.

**Never:**
- Never create a separate `tests/mcp-atlas-tools.test.mjs` file — `epic-atlas-tool-validation.md:31` explicitly requires completing `tests/vibecompass-transports.test.mjs`.
- Never leave any `TODO` marker anywhere in `tests/vibecompass-transports.test.mjs` (nor in `tests/*.test.mjs`).
- Never depend on host `~/.zcode` or ambient env vars — always pass `ZCODE_HOME_DIR` via `createTempHome` (`tests/helpers.mjs:119-157`).
- Never expect JSON-RPC `error` frames (`-32602`/`-32603`) for `tools/call` validation errors — `scripts/mcp-server.mjs:1554-1572` maps handler throws to MCP tool-result `{ isError: true, content: [...] }`.
- Never modify production code unless an actual bug is exposed by the audit; never modify `tickets.toml` status during this planning step.

## I/O & Edge-Case Matrix

| Scenario | Input / Setup | Expected Stdio Output | On-Disk State Invariant |
|---|---|---|---|
| Path-with-spaces `ratify` + `clear-fog` (`{ skip: needsGit }`, locked at `tests/vibecompass-transports.test.mjs:666-712`) | Temp git workspace via `createVibeGitFixture` (no pre-created `.zcode/`); files `"sp ace.txt"`, `"sp ace.js"`, `"dir with space/nested file.txt"` | `ratify` returns `status: "ratified"` with 40-char hex `blobSha` matching `getFileBlobSha`; `clear-fog` returns `status: "cleared"` with 40-char hex `blobSha`; follow-up `atlas_scan` lists all 3 in `litFogged.lit` and `freshStatus.stale === false` | `.zcode/vibe-debrief-atlas.json` auto-created; `litFiles["sp ace.txt"].blobSha` and `litFiles["dir with space/nested file.txt"].blobSha` store exact hex SHAs; `provenanceLedger` records `human-decided` |
| `ratify` -> `atlas_scan` in temp git workspace (`{ skip: needsGit }`, locked at `:458-511` fixture-based and `:979-1043` git-workspace round trip) | Committed file in `createTempGitWorkspace` (no pre-created `.zcode/`) | `ratify` returns 40-char hex `blobSha`; `atlas_scan` shows file in `litFogged.lit` and `freshStatus: { changed: [], unchanged: [file], stale: false }`; after out-of-band edit, `atlas_scan` flips `freshStatus.stale === true` and the file moves to `fogged` | `.zcode/vibe-debrief-atlas.json` records `litFiles[file].blobSha` and `provenanceLedger[file] === "human-decided"`; read-only `ratify`+`atlas_scan` never create `.zcode/anti-rot-tolerance.json` or `.zcode/vibe-debrief-index.json` |
| `dismiss-twin` -> rescan suppression (`{ skip: needsGit }`, locked at `:1045-1084`; engine-readable pair at `:538-561`) | Temp git workspace with two near-twin JS/MJS files (`>= 12` normalized tokens), indexed via `populateIndexCache` | Initial `atlas_scan` returns `catches.length >= 1` for the pair; `dismiss-twin` returns `status: "immune-tolerated"` with `pairHash`; second `atlas_scan` returns `catches: []` | `.zcode/vibe-debrief-index.json` holds `blobShaMap`/`fingerprints`; `.zcode/anti-rot-tolerance.json` holds `pairs[pairHash]` with `whyNote` & numeric `atMs` |
| `save-guardrail` validated rules & 12-cap (locked at `:1086-1123`; single-rule dedupe at `:563-590`) | 14 distinct valid `guardrailRule` calls over stdio (`rule-01`..`rule-14`), with rule 03 anchored at existing `src/core.mjs` and others at missing `lib/missing-*.js` | Each call returns `status: "saved"`; final `atlas_scan` returns `activeGuardrails.length === 12`, with existing-file rule in `guardrailStatus.valid` and missing-file rules in `guardrailStatus.brokenAnchor` (11) | `.zcode/vibe-debrief-atlas.json` `activeGuardrails` has length `12`; oldest 2 rules evicted, newest 12 preserved in order (engine cap at `scripts/anti-rot-engine.mjs:1763-1766`) |
| Every invalid call leaves all 3 state files byte-identical (locked at `:1130-1212`) | Pre-seed `.zcode/vibe-debrief-atlas.json`, `.zcode/anti-rot-tolerance.json`, `.zcode/vibe-debrief-index.json`, and `AGENTS.md`; snapshot raw `Buffer` bytes; send 32 invalid `atlas_scan` (`scope: "bogus"`/`42`/`""`, uncontained + non-string `filePaths`) and `guardrail_action` calls (missing/unknown/numeric action, invalid `ratify`/`clear-fog`/`dismiss-twin`/`save-guardrail` inputs, invalid `destination`) | Every call returns `isError: true` with descriptive message; zero JSON-RPC error frames; server exits `0` with clean `stderr` | Raw bytes of all 3 `.zcode/` JSON files and `AGENTS.md` are **byte-identical** (`Buffer.compare === 0` via `assertStateFilesByteIdentical`) after the full batch; zero `.tmp` or `.corrupt` files created |
| Workspace-root resolution order (locked at `:1214-1296`) | 4 distinct temp workspaces (`wsRoot`, `wsProject`, `wsClaude`, `wsCwd`) with `cwd: wsCwd.root`; `withEnv` clears host `ZCODE_WORKSPACE_ROOT`/`ZCODE_PROJECT_DIR`/`CLAUDE_PROJECT_DIR` | 1) All 3 set -> `wsRoot` receives write; 2) only `ZCODE_PROJECT_DIR` + `CLAUDE_PROJECT_DIR` -> `wsProject` receives write; 3) only `CLAUDE_PROJECT_DIR` -> `wsClaude` receives write; 4) none set -> `wsCwd` receives write | Only the single winning workspace writes `.zcode/vibe-debrief-atlas.json`; the other 3 workspaces remain untouched (resolution at `scripts/mcp-server.mjs:57-61`) |

</intent-contract>

## Code Map

Baseline observed 2026-12-01, Planning Task #23 (`git rev-parse HEAD` -> `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Epic 10, 11, 12.1, and 12.2 work; all line numbers re-verified this session):
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`: exit 0 — 589 tests across 88 suites (587 pass, 0 fail, 2 skipped, 0 node:test todo; the 2 skips are Windows filename-restriction fixtures in `tests/live-repo-engine.test.mjs:599` and `:1429`); version sync OK (`0.4.0` x4).
- `node --test tests/vibecompass-transports.test.mjs`: exit 0 — 49 tests across 5 describes (49 pass, 0 fail, 0 skipped, 0 todo; file is 1923 lines).
- `grep -rn "TODO" tests/`: zero matches across the entire `tests/` directory (`grep -c "todo" tests/vibecompass-transports.test.mjs` -> 0).

File to audit (edit only if the audit exposes a real gap):
- `tests/vibecompass-transports.test.mjs` (1923 lines, 49 tests, 5 describes):
  - `:8-32` imports (`populateIndexCache` + engine loaders, `getFileBlobSha`, `createTempGitWorkspace`, `createTempHome`, `withEnv`); `:43` `HEX_SHA` (`/^[0-9a-f]{40}$/`); `:48-55` `needsGit`; `:57-59` state-file path helpers; `:61-71` `toolEnv`; `:78-103` `callTools`; `:106-109` `assertToolError`; `:111-118` `createVibeFixture`; `:124-138` `createVibeGitFixture` (temp git repo, no pre-created `.zcode/`); `:140-152` `snapshotStateFiles`; `:154-170` `assertStateFilesByteIdentical` (Buffer.compare + zero `.tmp`/`.corrupt` strays); `:173-182` `seedIndex`.
  - `:188-231` tool-surface describe; `:237-451` atlas_scan describe (scope enum applied `:385-416`, git-gated freshness `:417-450`); `:457-974` guardrail_action describe (ratify->scan round trip `:458-511`, dismiss-twin `:538-561`, save-guardrail dedupe `:563-590`, twin synthesis `:592-609`, unknown/missing actions `:611-635`, hostile paths `:637-664`, spaces-path regression `:666-712`, nonexistent ratify/clear-fog `:714-729`, escape `:730-752`, Windows separators `:753-773`, rule validation `:774-836`, no-anchor protocol-clean `:837-856`, destination=agents `:857-904`, dismiss-twin validation `:905-938`, post-action structuredContent rebuild `:939-974`).
  - `:978-1297` `VibeCompass stdio round trips & workspace resolution` describe: temp-git round trip (`:979-1128` — ratify->scan lit+fresh `:1015-1033`, out-of-band edit stale `:1035-1043`, populateIndexCache + twin catch `:1045-1060`, dismiss-twin + rescan suppression `:1062-1084`, save-guardrail 14->12 cap `:1086-1123`), pre-seeded byte-identity (`:1130-1212`), workspace-root precedence (`:1214-1296`).
  - `:1303-1923` PostToolUse attribution ledger describe (Epic 11 territory — keep green, do not rewrite).

Read-only anchors (do not modify unless the audit reveals a defect):
- `scripts/mcp-server.mjs:57-61` (`getWorkspaceRoot` resolution order), `:852-880` (atlas_scan schema), `:881-935` (guardrail_action schema incl. `destination` at `:914-918`), `:1330-1397` (`vibe_debrief_atlas_scan` handler), `:1393-1493` (`vibe_debrief_guardrail_action` handler: `resolveGuardrailTarget` `:1399`, post-action `buildFullPanelState` `:1488`), `:1554-1572` (`tools/call` error mapping to `isError: true`).
- `scripts/anti-rot-engine.mjs:69-72` (`ensureDir`), `:584-729` (`populateIndexCache`), `:1632-1646` (`autoClearFog`), `:1703-1728` (`synthesizeGuardrailRule`), `:1733-1771` (`saveGuardrailRule`, 12-cap at `:1763-1766`), `:1780-1798` (`writeGuardrailsToAgentsMd`), `:1869-1891` (`checkImmuneTolerance` / `recordImmuneTolerance`).
- `scripts/live-repo-engine.mjs:140-200` (`resolveWorkspacePath`), `:432-437` (`getFileBlobSha` — shell-free `runGit(workspaceRoot, ["hash-object", "--", target.rel])`).
- `tests/helpers.mjs:82-113` (`createTempGitWorkspace` — `git init` + fixed-identity commit), `:119-157` (`createTempHome`), `:164-178` (`createTempFixture`), `:311-332` (`withEnv`), `:431-499` (`runNodeProcess` — merges `{ ...process.env, ...env }`), `:502+` (`runMcpServer`).

## Tasks & Acceptance

**Execution:**
- [x] `tests/vibecompass-transports.test.mjs:666-712` -- Audit the spaces-path regression test (`"sp ace.txt"`, `"sp ace.js"`, `"dir with space/nested file.txt"` through `ratify` + `clear-fog` + follow-up `atlas_scan` in a `createVibeGitFixture` workspace with no pre-created `.zcode/`) against `tickets.toml:35` verify clause 4; patch only if an uncovered edge case is found.
- [x] `tests/vibecompass-transports.test.mjs:979-1128` -- Audit the temp-git-workspace round-trip test (ratify->scan lit+fresh hex SHA, out-of-band edit -> stale, `populateIndexCache` + near-twin catch -> `dismiss-twin` -> tolerance file on disk -> rescan `catches: []`, 14 `save-guardrail` calls -> 12-cap on disk + `guardrailStatus.valid`/`brokenAnchor`) against verify clauses 1-3; patch only if an uncovered edge case is found.
- [x] `tests/vibecompass-transports.test.mjs:1130-1212` -- Audit the pre-seeded byte-identity test (all three `.zcode/` state files + `AGENTS.md` byte-identical after all 32 invalid calls, zero `.tmp`/`.corrupt` strays) against verify clause 5 and every Story 12.1 & 12.2 validation error; add cases only if a validation branch is missing.
- [x] `tests/vibecompass-transports.test.mjs:1214-1296` -- Audit the workspace-root resolution precedence test (`ZCODE_WORKSPACE_ROOT` -> `ZCODE_PROJECT_DIR` -> `CLAUDE_PROJECT_DIR` -> `cwd`, isolated via `withEnv` across 4 distinct temp workspaces) against verify clause "workspace-root resolution order"; patch only if a precedence tier is wrong.
- [x] `tests/vibecompass-transports.test.mjs` -- Audit the whole file plus `tests/` for zero `TODO` markers in the atlas/guardrail describes, then execute the Verification commands and confirm zero failures across the entire repository suite.

**Acceptance Criteria:**
- Given `grep -rn "TODO" tests/`, then zero matches remain in `tests/vibecompass-transports.test.mjs` (and across `tests/`).
- Given a temp git workspace with `"sp ace.txt"` and no pre-created `.zcode/`, when `ratify` runs over stdio, then a 40-char hex `blobSha` persists in `.zcode/vibe-debrief-atlas.json` and a follow-up `atlas_scan` reports the file lit and fresh (`stale: false`).
- Given two near-twin files indexed in `.zcode/vibe-debrief-index.json`, when `atlas_scan` then `dismiss-twin` then `atlas_scan` run over stdio, then the first scan reports the twin catch, `dismiss-twin` writes `.zcode/anti-rot-tolerance.json`, and the rescan returns `catches: []`.
- Given 14 distinct valid `save-guardrail` calls over stdio, then `.zcode/vibe-debrief-atlas.json` retains the newest 12 rules in `activeGuardrails`, and `atlas_scan` classifies existing-file anchors in `guardrailStatus.valid` and missing-file anchors in `guardrailStatus.brokenAnchor`.
- Given pre-seeded `.zcode/vibe-debrief-atlas.json`, `.zcode/anti-rot-tolerance.json`, `.zcode/vibe-debrief-index.json`, and `AGENTS.md`, when every invalid `atlas_scan` and `guardrail_action` call runs over stdio, then each returns `isError: true` and all four files stay byte-identical.
- Given 4 distinct temp workspaces and isolated env vars via `withEnv`, when `vibe_debrief_guardrail_action` resolves workspace root, then the strict order `ZCODE_WORKSPACE_ROOT` -> `ZCODE_PROJECT_DIR` -> `CLAUDE_PROJECT_DIR` -> `cwd` holds and only the winning workspace receives the write.
- Given the full repo verification gate, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then it exits `0` with `0` failures and all 4 version locations synced to `0.4.0`.

## Implementation Notes

- **2026-12-01 (Build Task 1 — Story 12.3 verification & tracker sync):** Audited `tests/vibecompass-transports.test.mjs` (`:666-712` spaces-path ratify/clear-fog, `:979-1128` temp git workspace round trips, `:1130-1212` 34 invalid calls with byte-identity across all three `.zcode/` state files + `AGENTS.md`, `:1214-1296` workspace-root resolution order) against all R4 acceptance criteria and `scripts/mcp-server.mjs:1330-1493` validation branches. Zero code or test gaps found; zero `TODO`/`todo:` markers in `tests/`. Ran `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` (654 tests across 108 suites: 652 pass, 0 fail, 2 skipped unrelated Windows filename-restriction fixtures, 0 todo; all 4 version locations synced to `0.4.0`) and `node --test tests/vibecompass-transports.test.mjs` (49 tests across 5 suites: 49 pass, 0 fail, 0 skipped, 0 todo). Note: `tickets.py status` could not be used to inspect/mark because of a pre-existing duplicate plan file for ticket 1 (`story-atlas-scan-validation-normalization-functional-scope-plan.md`), so `plan-12.3-atlas-guardrail-stdio-integration-suite.md` was updated directly (`tickets.toml` already had `status = "done"`).

## Plan Change Log

- **2026-12-01 (Planning Task #23 refresh):** Re-audited against the current uncommitted working tree (HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + Epic 10/11/12.1/12.2 edits). Found every Story 12.3 deliverable already implemented and passing — an earlier pass had converted the spaces-path TODO test and added the `VibeCompass stdio round trips & workspace resolution` describe (round trips, byte-identity, workspace precedence) plus the `createVibeGitFixture` / `snapshotStateFiles` / `assertStateFilesByteIdentical` helpers, and had marked this plan `status: done` with checked execution boxes ahead of the queue's build dispatch. This refresh: updated all drifted line numbers (spaces-path test now `tests/vibecompass-transports.test.mjs:666-712`; round-trip describe `:978-1297`; engine 12-cap `scripts/anti-rot-engine.mjs:1763-1766`; `tools/call` error mapping `scripts/mcp-server.mjs:1554-1572`), replaced the "remaining gaps" warning with the verified landed-state record, refreshed baseline gate numbers (589 tests / 88 suites / 587 pass / 0 fail / 2 unrelated Windows-filename skips / 0 todo; targeted suite 49 tests / 5 describes / 49 pass), converted the execution checkboxes into audit-style tasks for the build verification pass, and reset frontmatter `status: ready-for-dev` without touching code or `tickets.toml`. KEEP: the six I/O matrix rows — they are the acceptance surface the build step audits against, and each row now carries its locked test location.

## Review Triage Log

## Design Notes

- **Why keep `createVibeFixture` alongside `createVibeGitFixture`:** Existing tests in `tests/vibecompass-transports.test.mjs` call `createVibeFixture()` cleanly for non-git scenarios; adding `createVibeGitFixture()` (using `createTempGitWorkspace` + `createTempHome` without pre-creating `.zcode/`) lets all new git-backed round trips test real `.git` repositories and prove Epic 10.1's `ensureDir` auto-creation of `.zcode/` through MCP stdio without rewriting unaffected tests.
- **Why `withEnv` is required for the workspace-root resolution test:** `runNodeProcess` (`tests/helpers.mjs:441`) merges `{ ...process.env, ...env }`, so if the host process defines `ZCODE_WORKSPACE_ROOT`, `ZCODE_PROJECT_DIR`, or `CLAUDE_PROJECT_DIR`, merely omitting those keys from `extraEnv` would leak the host environment into the child MCP server. Wrapping the test in `withEnv({ ZCODE_WORKSPACE_ROOT: undefined, ZCODE_PROJECT_DIR: undefined, CLAUDE_PROJECT_DIR: undefined }, ...)` guarantees clean isolation across all 4 precedence levels (tests in one file run serially by default).
- **Why pre-seeding all 3 state files matters for the byte-identity check:** Testing invalid calls only on an empty workspace proves files are not created, not that existing durable state is uncorrupted. Snapshotting raw `Buffer` bytes of pre-populated `.zcode/vibe-debrief-atlas.json`, `.zcode/anti-rot-tolerance.json`, `.zcode/vibe-debrief-index.json`, and `AGENTS.md` closes that gap directly.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/vibecompass-transports.test.mjs` — expected: exit 0, 49 tests across 5 describes, 0 failures, 0 todo (verified 2026-12-01: 49/49 pass, 0 skipped with the git binary present).
- `grep -rn "TODO" tests/` — expected: exit 1 / zero matches across `tests/` (verified 2026-12-01: zero matches).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` — expected: exit 0, 0 failures, all 4 version locations synced to `0.4.0` (verified 2026-12-01: 589 tests / 88 suites, 587 pass, 0 fail, 2 skipped Windows-filename fixtures in `tests/live-repo-engine.test.mjs:599`/`:1429`, 0 todo; matches `tickets.toml:35` verify and `AGENTS.md` gate).
