---
type: epic
title: Attribution ledger & PostToolUse hook hardening
parent: initiative-vibe-debrief
covers: [C6, FR-9]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
companions:
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
after: [epic-test-suite, epic-live-repo-grounding, epic-anti-rot-hardening]
refined: true
risk: high
---

# Attribution ledger & PostToolUse hook hardening

## Description

Builds on Epic 8's containment helpers (`8.1`) and Epic 10's race-tolerant atomic index writes (`10.1`) so the Hook-Window Attribution Ledger (AD-5, the architecture's answer to OQ-3 "edits outside chat") never crashes a hook, never loses the guaranteed `{}` frame, and never records a wrong or uncontained entry: guarded stdin parsing plus a top-level catch across all four hook modes, drive-aware workspace containment in the post-tool path, validated `recordAttribution` entries with the 500 cap, timestamp-aware latest-match `classifyEdit`, `exit_code`-first Bash classification, consistent `tool_input` alias handling, and the Bash-driven-write attribution limitation documented honestly instead of silently misclassified as human. Adopts and greens the `PostToolUse attribution ledger` describe of the untracked `tests/vibecompass-transports.test.mjs` (appeared during the 2026-11-29 slicing session; its `TODO:` tests cover the `{}`-frame guarantee, `..`-prefixed filenames, tool_input aliases and paths with spaces), discharging the recorded finding that the shipped post-tool tests assert only `recentTouchedFiles`/`lastCommandExitZero`/`{}` and no test reads `.zcode/vibe-debrief-index.json`. Hands off the reliable provenance ledger to Epic 12 and Epic 13's rhythm detection.

## Outcome

Every hook invocation emits exactly one lifecycle JSON line and exits per contract regardless of payload shape; every AI Edit/Write inside the workspace lands a validated, contained, race-tolerant ledger entry; and human-vs-AI classification reads the latest evidence rather than the oldest.

## Requirements

1. **R1 (parent C6, AGENTS.md hook contract)**: Valid-but-non-object stdin (`null`, `1`, `"x"`, `[]`) and non-string `cwd` cannot crash any hook mode: `readStdinJson` (`scripts/hook-runner.mjs:21-29`) coerces to `{}`, payload access is guarded (`:98-104`), and `main()` gains a top-level catch (`:381`) that still emits the single lifecycle JSON line — today `null` stdin exits `1` with empty stdout in every mode.
2. **R2 (parent C2, RULE-1)**: Post-tool containment rejects what `!rel.startsWith("..")` wrongly accepts or rejects (`:213-217`, `:236-238`): cross-drive targets (Windows `relative()` returns an absolute path for another drive, currently accepted), UNC paths, and `..`-escaping inputs are refused, while legitimate in-repo names starting with `..` (e.g. `..foo.txt`) are accepted — via Epic 8's shared helper.
3. **R3 (parent C6)**: Ledger integrity: `recordAttribution` (`scripts/anti-rot-engine.mjs:835-848`) validates entry shape (string forward-slash relPath, hex blobSha, finite timestampMs), refreshes an existing relPath+blobSha entry instead of duplicating it, and keeps the 500 cap; `classifyEdit` (`:853-866`) uses its timestamp argument and returns the latest match (today `find` returns the oldest); a forced ledger write error still yields exactly one `{}` line from the hook.
4. **R4 (parent RULE-1)**: Honest Bash handling: a numeric `exit_code` in the payload decides success/failure before the `/error|failed|exception/i` output regex (`scripts/hook-runner.mjs:219-227` currently ignores the `exit_code` that tests already supply); `tool_input` aliases (`file_path`/`path` across `tool_input`/`toolInput`) are handled consistently and non-string candidates are rejected before `resolve()`; the Bash-driven-write limitation (`sed -i`, redirects, formatters classify as human because `hooks/hooks.json:27-30` payloads carry no file path) is documented in code and AGENTS-facing notes as a known v1 boundary.

## Constraints

- **C1, C6 (parent)**: Zero dependencies; hook stdout stays strictly the single lifecycle JSON line; ledger writes only via Epic 10's atomic path with the 500-entry bound.
- No behavior change to the `session-start` banner, `stop`-hook synthesis budget (`<= 50ms` heuristic path), or `agentPublishedThisTurn` preservation.

## Done when

1. Spawned-hook tests feed `null`, `1`, `"x"`, `[]`, `{"cwd":123}` to all four modes: exactly one JSON line on stdout, contract exit code, no unhandled rejection.
2. On win32, a cross-drive candidate (`C:\Windows\win.ini` from a `D:` workspace) never enters `recentTouchedFiles` nor the ledger; `..foo.txt` inside the repo does.
3. Ledger tests pass: an Edit post-tool payload writes a validated entry to `.zcode/vibe-debrief-index.json`; 600 writes cap at 500 keeping the newest; `classifyEdit` picks the latest of two same-path entries; a forced write error still emits `{}`.
4. The full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green.

## Boundaries

- Belongs to siblings: index write durability (`epic-anti-rot-hardening`), tool-level validation (`epic-atlas-tool-validation`), milestone detection consuming per-turn signals (`epic-calm-hud-day1`).
- Not in scope: MultiEdit/NotebookEdit matcher extension in `hooks/hooks.json` (recorded as a v1.1 candidate in Notes), Human-vs-AI UI tags (PRD Deferred scope), and any change to Bash write attribution beyond documentation (payloads carry no file path).

## References

- PRD — `prd-vibecompass-v1.md`, `C6`, `OQ-3`, `RULE-1`
- architecture — `plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-5` (Hook-Window Attribution Ledger), `AD-4` (volatile index)
- code-review findings 2026-11-29 — `scripts/hook-runner.mjs:98-104,381` (non-object stdin crash, high), `:213-217,236-238` (cross-drive containment, medium), `:233-250` (ledger test gap, medium), `:235`+`hooks/hooks.json:30` (Bash writes unattributed, medium), `:208-212,220,235` (payload aliases/exit_code, low), `scripts/anti-rot-engine.mjs:35-38,835-847` (concurrent ledger writes, medium), `:851-866` (classifyEdit oldest match, low)

## Notes

- Risk reason (`high`): the hook runs on every tool call in every session; a regression here breaks the host contract (missing `{}` frame) or silently loses provenance data that Epic 12 and future v1.1 features read.
- Decision: 2026-11-29 — `classifyEdit` latest-match lives here (ledger mechanics) while `classifyProvenance` grounding lives in Epic 10 (`10.5`); the two findings overlap but the fix sites are distinct (`anti-rot-engine.mjs:853-866` vs `:428-474`).
- Decision: 2026-11-29 — Extending the PostToolUse matcher to MultiEdit/NotebookEdit is NOT sliced into v1: the review finding records it as a deliberate limitation of the current payload contract; Story 4 documents it, and a v1.1 candidate note is left here for the PO.
- Waits on epic-test-suite because: Story 1's guaranteed-frame tests drive the hook through the spawned-process harness (`1.3`). Waits on epic-live-repo-grounding because: R2 reuses the `8.1` containment helper rather than duplicating path logic in the hook. Waits on epic-anti-rot-hardening because: R3's race tolerance depends on the `10.1` unique-tmp atomic write path.
- Baseline (observed 2026-11-29 during slicing): untracked `tests/vibecompass-transports.test.mjs` carries the ledger todo tests `emits the required {} frame for valid non-object JSON stdin` (line `1025`), `tracks a legitimate in-workspace file whose name starts with two dots` (`990`), `attributes an Edit whose path contains a space` (`961`), `reads every documented tool_input alias before skipping the ledger` (`825`); untracked `tests/anti-rot-engine.test.mjs` carries `uses the newest matching ledger entry and honors the timestamp argument` (`306`). Line numbers shift as the suites are extended — stories cite test names as the stable reference.
- Layer files: `scripts/hook-runner.mjs`, `scripts/anti-rot-engine.mjs`, `tests/transports-and-sync.test.mjs`, `tests/vibecompass-transports.test.mjs` (untracked at slice time — Story 1 commits it), `tests/anti-rot-engine.test.mjs`.
