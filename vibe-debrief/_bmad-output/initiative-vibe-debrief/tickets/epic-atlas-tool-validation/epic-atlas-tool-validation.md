---
type: epic
title: Atlas & guardrail MCP tool validation + integration tests
parent: initiative-vibe-debrief
covers: [RULE-1, C6]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
companions:
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
after: [epic-test-suite, epic-live-repo-grounding, epic-freshness-lock, epic-anti-rot-hardening, epic-attribution-ledger]
refined: true
risk: high
---

# Atlas & guardrail MCP tool validation + integration tests

## Description

Builds on Epic 8's containment helpers (`8.1`), Epic 9's `detectFileChanges` string-SHA contract (`9.1`) and Epic 10's corrected engine behavior (`10.1`–`10.4`) so the two v0.4.0-shipped Wave-2 tools — `vibe_debrief_atlas_scan` and `vibe_debrief_guardrail_action` (`scripts/mcp-server.mjs:1205-1298`, AD-6) — validate every input and never lie (RULE-1): string/contained/normalized `filePaths` with the `scope` enum enforced and actually wired into `buildHotRing` (today it is echoed into the header text only), `guardrailRule` shape validation with no undefined-anchored rules or `undefined === undefined` dedupe, honest `destination` semantics, no permanent-lit for missing files (`null === null` in `computeLitVsFogged`), and `structuredContent` rebuilt after the action. Adopts, commits and greens the stdio integration suite `tests/vibecompass-transports.test.mjs` — untracked at slice time (it appeared during the 2026-11-29 slicing session with `vibe_debrief_atlas_scan over stdio`, `vibe_debrief_guardrail_action over stdio` and `PostToolUse attribution ledger` describes plus `TODO:` red tests mapped below); before it, the only test references to either tool were the `tools/list` names at `tests/transports-and-sync.test.mjs:29,34`. No new user-facing Wave-2 UI (PRD Deferred scope); this epic makes the shipped tool surface safe and truthful for v1 and v1.1 alike.

## Outcome

An MCP caller — agent, panel, or hostile client skipping schema validation — can never crash a handler with a TypeError, store an out-of-workspace or nonexistent path as lit/ratified, persist a malformed guardrail rule, or receive a success response for a write that did not happen; every behavior is covered by an executable stdio test.

## Requirements

1. **R1 (parent RULE-1, C6)**: `atlas_scan` validates `filePaths` elements as contained, normalized strings (non-strings today reach `computeBlastRadius`'s `.split` and throw a TypeError surfaced as `-32603`), enforces the `scope` enum (`touched|1-hop|full`) and passes it into `buildHotRing` so it changes the scan, and feeds `detectFileChanges` string SHAs extracted from `atlasState.litFiles` per Epic 9's contract.
2. **R2 (parent RULE-1)**: `guardrail_action` validates every input: `filePath`/`twinFileA`/`twinFileB` as contained, existing, normalized paths; `ratify`/`clear-fog` refuse a null blob SHA so a missing file can never be stored lit-forever (`autoClearFog` persists `blobSha:null` today and `computeLitVsFogged`'s `null===null` keeps it lit); `guardrailRule` is shape-enforced (non-empty rule text, contained existing `anchorPath`, string `anchorSymbol`) — a `{}` rule is currently stored and a second `{}` deduped via `undefined === undefined`; `synthesizeGuardrailRule` without twins errors instead of anchoring at the string `"unknown"` (`scripts/anti-rot-engine.mjs:723-727`); the response never claims a write that did not happen; `structuredContent` is rebuilt after the action (the pre-action snapshot at `scripts/mcp-server.mjs:1259` is returned unchanged — unconfirmed finding, fixed structurally with a test either way).
3. **R3 (parent RULE-1, C6)**: `saveGuardrailRule` (`scripts/anti-rot-engine.mjs:742-757`) and the tool's `destination` parameter agree on truth: either `destination:"agents"` writes the AGENTS.md managed block the schema promises (`scripts/mcp-server.mjs:836-849`) or the enum value is removed/reported honestly as unsupported — decided via the recorded unknown, never a `status:"saved"` response for an unwritten destination. Dedup only on defined `anchorPath`+`anchorSymbol`; the 12-rule cap preserved.
4. **R4 (parent RULE-1)**: The stdio integration suite `tests/vibecompass-transports.test.mjs` (untracked at slice time — committed by Epic 11 Story 1, completed here; NOT a new `tests/mcp-atlas-tools.test.mjs` file) exercises both tools end to end in temp git workspaces: happy paths with on-disk state assertions (`.zcode/vibe-debrief-atlas.json` litFiles/activeGuardrails, `.zcode/anti-rot-tolerance.json`), every validation error, unknown action, workspace-root resolution order (`ZCODE_WORKSPACE_ROOT` → `ZCODE_PROJECT_DIR` → `CLAUDE_PROJECT_DIR` → cwd), and an end-to-end path-with-spaces regression proving the MCP→`getFileBlobSha` chain ratifies `sp ace.txt` with a real hex SHA.

## Constraints

- **C1, C2, C6 (parent)**: Zero dependencies; `stdout` reserved for JSON-RPC 2.0 frames; input validation errors return proper JSON-RPC errors (invalid params), not `-32603` TypeErrors; state via Epic 10's atomic path.
- The existing 8+2-tool surface and schemas stay backward compatible for valid callers; only invalid-input behavior changes.

## Done when

1. Every R1–R3 rejection case returns a structured JSON-RPC error with a clear message and leaves state files untouched (asserted by reading them after the call).
2. A ratify→scan round trip shows the file lit with a hex blobSha; an out-of-bounds edit flips it stale via Epic 9's contract (no everything-stale regression).
3. `tests/vibecompass-transports.test.mjs` is committed with zero `todo` markers left in the atlas/guardrail describes, covering happy paths, all validation errors, unknown action, env-based workspace resolution, and the spaces-path regression; the full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green.

## Boundaries

- Belongs to siblings: engine-level containment (`epic-live-repo-grounding`), atlas state durability (`epic-anti-rot-hardening`), ledger writes (`epic-attribution-ledger`).
- Not in scope: Lit-vs-Fogged Atlas panel UI, Guardrail Alchemy UX flows, replayGuardrailsForHotRing product surfaces (PRD Deferred scope → v1.1), and any new tool.

## References

- PRD — `prd-vibecompass-v1.md`, `RULE-1`, `C2`, `C6`, Deferred scope
- architecture — `plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-6` (two tools), `AD-4` (state files)
- code-review findings 2026-11-29 — `scripts/mcp-server.mjs:1262` (no path validation, medium), `:1257-1290` (twin/anchor containment, high), `:1278-1282`+`anti-rot-engine.mjs:742-757` (save-guardrail validation/destination, medium), `:1205-1226` (filePaths/scope, medium), `:1205-1226`+anti-rot (windows normalization, medium), `:1257-1262,1290-1293` (pre-action panelState, medium, UNCONFIRMED), `tests/transports-and-sync.test.mjs:29-34` (tool test gap, medium), live-repo `:35-45` via mcp (spaces/injection through tools, high)

## Notes

- Risk reason (`high`): these handlers accept caller-controlled paths into git and durable state; the review found containment, injection and honesty defects on every action branch.
- Decision: 2026-11-29 — The `destination:"agents"` question (implement the AGENTS.md managed block vs drop the enum value) is recorded as an `unknown` on Story 2 for PO decision at refinement; default recommendation is drop-or-honest-error for v1 because PRD `C5` forbids manual-upkeep surfaces and no v1 UI consumes AGENTS.md blocks. Note: the concurrently-authored suite contains a todo test `honors destination=agents by writing an AGENTS.md managed block` (`tests/vibecompass-transports.test.mjs:712`), i.e. the test author's working assumption is *implement* — the PO decision must reconcile with that test (keep, or replace it with an honest-error assertion).
- Decision: 2026-11-29 — The pre-action `panelState` finding is marked UNCONFIRMED by the reviewer (buildFullPanelState carries no atlas fields today); Story 2 still rebuilds after the action and adds the assertion, because Epic 9 adds freshness fields to panel state and the pre-action snapshot would go stale the moment it does.
- Waits on epic-test-suite (spawned-process MCP harness `1.3` for the stdio suite), epic-live-repo-grounding (containment helper `8.1`), epic-freshness-lock (litFiles string-SHA contract `9.1`), epic-anti-rot-hardening (atomic writes `10.1`, blast-radius/hot-ring `10.3`, tolerance `10.4`) and epic-attribution-ledger (`11.1` commits the shared `tests/vibecompass-transports.test.mjs` baseline that Story 3 completes) because every validation and honesty fix routes through those corrected layers.
- Layer files: `scripts/mcp-server.mjs`, `scripts/anti-rot-engine.mjs`, `tests/vibecompass-transports.test.mjs` (untracked at slice time — committed by Epic 11 Story 1, extended here).
