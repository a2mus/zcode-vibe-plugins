---
epic: epic-dual-progress-reconciliation
date: 2026-12-02
verdict: accepted-with-open-items
criteria: declared
headless: true
---

# Retrospective — epic-dual-progress-reconciliation (Dual progress tracking & safe tracker reconciliation)

Run mode: headless, token-saving (`route=oneshot`, `review=none`). The `bmad-review` skill and Phase 3 team discussion were not run; diff-scope lenses were executed inline over the epic diff, plans, source, and test suite (narrowed scope, recorded under [Assumptions](#assumptions)).

## Epic summary

- **Epic:** `epic-dual-progress-reconciliation` (`id: 3`, [epic spec](./epic-dual-progress-reconciliation.md)), covering parent requirements `R5`, `R10`, `R11` and constraints `C1`, `C3`, `C8`, `C10`, `C12` ([initiative spec](../../initiative-bmad-companion.md)). Epic frontmatter records `status: done`, `refined: true`, `risk: high`.
- **Tickets (`tickets.py status`, `counts: { total: 5, done: 5 }`, `pending_tickets` empty):**
  1. `3.1` Dual-progress scan tracer (v6 YAML + v7 TOML fixture -> declared vs smart) — `done`, [plan-1](./tickets/plan-1-dual-progress-scan-tracer.md) (`baseline_revision: 3c50d56f79836df6604b0515bc0a6998d16241f8`, `route: oneshot`, `review: none`).
  2. `3.2` Smart evidence evaluator rules — `done`, [plan-2](./tickets/plan-2-smart-evidence-evaluator-rules.md) (`baseline_revision: 3c50d56f79836df6604b0515bc0a6998d16241f8`, `route: oneshot`, `review: none`).
  3. `3.3` Non-destructive reconcile + .bak + audit ledger — `done`, `risk: high`, [plan-3](./tickets/plan-3-non-destructive-reconcile-bak-audit-ledger.md) (`baseline_revision: 3c50d56f79836df6604b0515bc0a6998d16241f8`, `route: oneshot`, `review: none`).
  4. `3.4` Reconcile MCP tool contract (dryRun/target/backup) — `done`, [plan-4](./tickets/plan-4-reconcile-mcp-tool-contract.md) (`baseline_revision: 3c50d56f79836df6604b0515bc0a6998d16241f8`, `route: oneshot`, `review: none`).
  5. `3.5` Refactor sweep — `done`, [plan-5](./tickets/plan-5-refactor-sweep.md) (`baseline_revision: 3c50d56f79836df6604b0515bc0a6998d16241f8`, `route: oneshot`, `review: none`).
- **Tickets still at `built`:** none. **Pending tickets:** none.
- **Plan ranges & git evidence:**
  - All five plans share the identical `baseline_revision` (`3c50d56f79836df6604b0515bc0a6998d16241f8`, verified ancestor of `HEAD`), and all five plan files landed in a single mainline commit `abac6ecbcc3678c2878d8abca66131a4ada2bf53` (60 files across `bmad-companion` Epics 2–5 and `vibe-debrief` Epics 5–7, subject `Enhance theme parity tests and update transport functionality`).
  - `git_evidence.py` across `3c50d56f..abac6ec` (`commit_count: 1`, `merge_count: 0`, `merges_measured: 0`) measures `+1231 / -348` (net `+883`) in `scripts/bmad-engine.mjs`, `+85 / -250` (net `-165`) in `scripts/mcp-server.mjs`, `+83 / -1` in `tests/helpers.mjs`, `+1014 / -0` in `tests/reconciliation.test.mjs`, and `+335` lines across `plan-1`..`plan-5`. Because all five tickets share one commit and one baseline, per-story git diff attribution cannot be separated; the five plans share range `3c50d56f..abac6ec`.
  - Follow-on commits affecting Epic 3's artifacts: `206e242` reconciled [tickets.toml](./tickets/tickets.toml) (`+5` `status = "done"` lines), set `status: done` in [epic-dual-progress-reconciliation.md](./epic-dual-progress-reconciliation.md), added [plan-code-review-tickets-toml-reconciliation.md](./tickets/plan-code-review-tickets-toml-reconciliation.md), and added `+107` lines to [tests/reconciliation.test.mjs](../../../tests/reconciliation.test.mjs); `35b8f80` (Epic 7 Story 7.3) closed `OQ-C` and `OQ-F` in `reconcileWorkspaceTrackers` and added `+105` lines to [tests/reconciliation.test.mjs](../../../tests/reconciliation.test.mjs); `f0516a9` added [plan-code-review-engine-mcp-hooks-scripts.md](./tickets/plan-code-review-engine-mcp-hooks-scripts.md).
- **Evidence inventory:**
  - *Available:* [epic spec](./epic-dual-progress-reconciliation.md), [tickets.toml](./tickets/tickets.toml), five feature/chore plans (`plan-1`..`plan-5`), two deterministic code-review notes (`plan-code-review-*.md`), `git_evidence.py` metrics for `3c50d56f..abac6ec`, [scripts/bmad-engine.mjs](../../../scripts/bmad-engine.mjs), [scripts/mcp-server.mjs](../../../scripts/mcp-server.mjs), [tests/reconciliation.test.mjs](../../../tests/reconciliation.test.mjs), [tests/helpers.mjs](../../../tests/helpers.mjs), [tests/e2e-journeys.test.mjs](../../../tests/e2e-journeys.test.mjs), [previous retro](../epic-mcp-surface/epic-mcp-surface-retrospective.md), and live test/behavior runs in this session.
  - *Missing (narrowed scope):* separate story files (`file: null` for all 5 entries; requirements come from `tickets.toml` and plans), `<type>-*/` run folders (none present), session logs/transcripts (process-lesson analysis is narrowed to commit history, plan notes, and `tickets.py` diagnostics), and isolated per-story git commit ranges (all 5 plans landed in `abac6ec`).

## Findings

### Aggregate views

#### Architecture delta
- **Zero-dependency parser, evidence evaluator, and reconciler boundaries hold (`C1`, `C3`, `C8`) — checked and clean *(Disposition: accept)*:** [scripts/bmad-engine.mjs](../../../scripts/bmad-engine.mjs) parses YAML/TOML/frontmatter/reports with Node built-ins only (`parseFrontmatter` at `:1182`, `stripTomlInlineComment` at `:1209`, `parseTomlBlocks` at `:1239`, `parseSprintStatusYaml` at `:1275`, `parseTestReportSummary` at `:1329`). `bmad_reconcile_trackers` in [scripts/mcp-server.mjs](../../../scripts/mcp-server.mjs#L637-L658) delegates cleanly to `reconcileWorkspaceTrackersLocked` (`scripts/bmad-engine.mjs:4827`) and returns the flat `ReconcileResult` (`scripts/bmad-engine.mjs:4802-4824`).
- **Multi-epic batch commit on `main` (`abac6ec`) eliminated per-story git provenance *(Disposition: accept history; process lesson)*:** All five Epic 3 plans share `baseline_revision: 3c50d56f` and were committed together in `abac6ec` alongside `bmad-companion` Epics 2, 4, 5 and `vibe-debrief` Epics 5–7 under an unrelated commit message (`Enhance theme parity tests and update transport functionality`). No single-ticket review could detect the loss of per-story baseline progression.

#### Duplication map
- **Story 3.5 deduplication inside `bmad-engine.mjs` holds *(Disposition: checked and clean)*:** `matchStoryImplementationReport` (`scripts/bmad-engine.mjs:1856`) and `evaluateStorySmartStatus` (`scripts/bmad-engine.mjs:1887`) are single-sourced and shared by both the v7 `[[entry]]` loop (`:2100-2122`) and the v6 `sprint-status.yaml` loop (`:2640-2654`). `DEV_STATUS_SECTION_RE` (`:4314`) and `updateSummaryCommentHeaders` (`:4316`) are each defined once and reused across reconciler passes.
- **Minor path-confinement helper overlap (`isSubPath` vs `isConfinedTrackerFile`) *(Disposition: accept as-is)*:** `isSubPath` (`scripts/bmad-engine.mjs:1964`) permits `rel === ""`, whereas `isConfinedTrackerFile` (`scripts/bmad-engine.mjs:4373`) requires a non-empty relative path (correct for files inside `workspaceRoot`).
- **Note on post-Epic 3 TOML parser evolution *(Disposition: accept as-is)*:** [scripts/v7-catalog.mjs](../../../scripts/v7-catalog.mjs#L36) later introduced `parseTomlDocument` for full v7 parsing while leaving `parseTomlBlocks` (`scripts/bmad-engine.mjs:1239`) intact for legacy block parsing.

#### God-class / size growth
- **`scripts/bmad-engine.mjs` grew +883 net lines in `abac6ec` and now spans 6,502 lines, with `reconcileWorkspaceTrackers` alone at ~490 lines (`:4337-4825`) *(Disposition: defer)*:** `reconcileWorkspaceTrackers` mixes workspace walking, v6 YAML rewrite + header counters, v7 `plan-*.md` vs legacy `tickets.toml` rewrite, `.bak` writes, `reconciliation-log.json` appending, and `storyOverrides` clearing in one function. Extracting the v6 YAML and v7 TOML/plan reconciler strategies into focused helpers or a dedicated `scripts/reconcile.mjs` module would shrink change blast radius, though it is not required by Epic 3 criteria.

#### Pattern divergence
- **Asymmetric `development_status:` parsing between `parseSprintStatusYaml` (`:1275-1297`) and `reconcileWorkspaceTrackers` (`:4427-4436`) *(Disposition: defer)*:** `parseSprintStatusYaml` requires `/^development_status:\s*$/` (rejecting a trailing `# comment`) and never exits `inDevStatus` when a subsequent top-level column-0 key (such as `notes: keep-bottom-key`) appears after `development_status:`, whereas `reconcileWorkspaceTrackers` uses `DEV_STATUS_SECTION_RE` (`/^development_status:\s*(?:#.*)?$/`) and exits `inDevStatus` on top-level keys (`:4434`). `plan-5-refactor-sweep.md:35` intentionally kept `parseSprintStatusYaml` stricter, so any `sprint-status.yaml` with `development_status: # comment` is ignored by the scanner but matched by the reconciler.
- **`verify` strings in `tickets.toml` use bare `node --test tests/` (`tickets.toml:10,22,34,46,58`) instead of `AGENTS.md`'s quoted glob `node --test "tests/*.test.mjs"` *(Disposition: fix now — docs/tracker)*:** Passes on the local Node `v26.12.1`, but per `AGENTS.md`, CI's Node 22 fails on bare `tests/` directory arguments.
- **Orphaned code-review plan files in `tickets/` trigger `tickets.py status` `problems` *(Disposition: fix now — tracker hygiene)*:** [plan-code-review-engine-mcp-hooks-scripts.md](./tickets/plan-code-review-engine-mcp-hooks-scripts.md) and [plan-code-review-tickets-toml-reconciliation.md](./tickets/plan-code-review-tickets-toml-reconciliation.md) reside in `tickets/` without `[[entry]]` rows in [tickets.toml](./tickets/tickets.toml), causing `tickets.py status` to emit `problems` warnings on every run.

#### Spec-to-implementation reconciliation
- **Story 3.2 `normalizeStatus("built")` evolution *(Disposition: accept as-is — superseded by `AD-24`)*:** Story 3.2 (`plan-2-smart-evidence-evaluator-rules.md:51`) originally mapped `"built"` to `"done"` in `normalizeStatus`. Later Wave 2 work (`epic-fractal-tree-built-lifecycle`, `AD-24`) intentionally separated `"built"` into its own awaiting-sign-off state (`scripts/bmad-engine.mjs:1320`, `:1914-1930`), while keeping `"shipped"`, `"done"`, and `"completed"` mapped to `"done"`.
- **Additive `ReconcileResult` fields (`builtStories`, `skippedBuiltCount`) *(Disposition: accept as-is)*:** `reconcileWorkspaceTrackers` (`scripts/bmad-engine.mjs:4809-4810`) returns all 9 fields required by `R3` / `OQ-B` plus additive `builtStories` and `skippedBuiltCount` (non-breaking under `C13`).
- **`parseTestReportSummary` failing suite extraction limited to `Total: ...` format (`scripts/bmad-engine.mjs:1359-1363`) *(Disposition: defer)*:** `failingSuiteName` is only populated when `testSummaryMatch` (`Total: X, Passed: Y, Failed: Z`) is present, not when failures are declared solely via YAML frontmatter `failCount` (`:1337`).

### Lenses (inline, narrowed — `bmad-review` not invoked in `review=none` mode)

#### Verification-gap
1. **Story 3.5 reconciler error paths have zero test assertions *(Disposition: fix now — test coverage)*:** `plan-5-refactor-sweep.md:36,46` added the empty/non-string `workspaceRoot` guard (`scripts/bmad-engine.mjs:4338-4340`) and context-bearing `Failed to reconcile ...` / `Failed to append reconciliation audit log ...` write error wrappers (`:4509`, `:4577`, `:4730`, `:4764`). Searching `tests/*.mjs` found zero tests asserting these error paths.
2. **Legacy `tickets.toml` in-place `status` insertion (`:4698`) untested on multi-line TOML strings *(Disposition: defer)*:** When an `[[entry]]` lacks `status =` and `targetStatus !== "backlog"`, `reconcileWorkspaceTrackers` inserts `status = "..."` after `anchorLineIdx` (`title`/`v6_key`/`id`). Real v7 trees (`isV7Tree`) no longer mutate `tickets.toml` (`:4532`), and all legacy fixture entries are single-line, so risk is bounded to legacy fixtures with multi-line strings.

#### Adversarial / edge-case
1. **Single-slot `.bak` overwrite on repeated live reconciles (`scripts/bmad-engine.mjs:4505, 4726`) *(Disposition: accept as-is)*:** Each live reconcile overwrites `<tracker>.bak` with the pre-reconcile content of that run rather than rotating `.bak.1`/`.bak.2`. Matches `R2`/`C8` (`<tracker>.bak` before modifying any file).
2. **`reconcileWorkspaceTrackers` `dryRun: true` and path confinement verified *(Disposition: checked and clean)*:** `dryRun: true` skips `.zcode` creation, `.bak` creation, tracker writes, audit log writes, and `storyOverrides` clearing (`tests/reconciliation.test.mjs:678-712, 1221-1238`).

## Behavior verification

Executed directly in this session on `win32`, Node `v26.12.1`:

1. **Full automated verification gate:** `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` — **passed**: `tests 334, suites 71, pass 334, fail 0, cancelled 0, skipped 0`; `[check-version-sync] OK: all 3 versions match (0.6.0)`; `bmad-companion v0.6.0`, `vibe-debrief v0.5.0`, `project-colors v0.1.0` validated.
2. **End-to-end runtime exercise on isolated temp v6+v7 workspace (`scanBmadWorkspace` + `reconcileWorkspaceTrackers`):**
   - `scanBmadWorkspace` before reconcile: `declaredOverallPct: 0`, `smartOverallPct: 50`, `reconciledStoriesCount: 1`.
   - `reconcileWorkspaceTrackers(tmp, { dryRun: true })`: `changesCount: 2`, `.zcode` created: `false`.
   - `reconcileWorkspaceTrackers(tmp, { dryRun: false, target: "all", backup: true })`: `changesCount: 2`, updated both `_bmad-output/implementation-artifacts/sprint-status.yaml` and `_bmad-output/initiative-demo/tickets/epic-core/tickets/tickets.toml`, lifted `declaredOverallPct` from `0` to `50`, created both `.bak` files, appended 1 entry to `.zcode/bmad-companion/reconciliation-log.json`, and preserved `# keep me` inline YAML comments. (Temp directory deleted after check.)
3. **Read-only live workspace scan + dry-run reconcile:** `scanBmadWorkspace(process.cwd())` returned `v7Mode: "v7-configured"`, `activeInitiative: "initiative-bmad-v7"`, `totalStories: 6, declaredDoneStories: 4 (67%), smartDoneStories: 4 (67%), reconciledStoriesCount: 0`; `reconcileWorkspaceTrackers(process.cwd(), { dryRun: true, target: "all" })` returned `changesCount: 0, updatedFiles: []`.
4. **Tracker completeness check:** `uv run "_bmad/method/scripts/tickets.py" --project-root "." status "_bmad-output/initiative-bmad-companion/tickets/epic-dual-progress-reconciliation"` — `counts: { total: 5, done: 5 }`, `pending_tickets` empty, plus `problems` warnings for the two orphaned `plan-code-review-*.md` files.

## Previous-retro follow-through

Preceding epic retro: [epic-mcp-surface-retrospective.md](../epic-mcp-surface/epic-mcp-surface-retrospective.md) (and Epic 1 deferral to Epic 3 in [epic-verification-harness-retrospective.md](../epic-verification-harness/epic-verification-harness-retrospective.md)):

1. **[Epic 1 deferral to Epic 3] Resolve `normalizeStatus("built")` dead branch (`tests/helpers.mjs:180, 184`)** *(Owner: Dev)* — **Landed** in Story 3.2 ([plan-2](./tickets/plan-2-smart-evidence-evaluator-rules.md#L51)) and subsequently refined under `AD-24` (`scripts/bmad-engine.mjs:1320, 1914-1930`).
2. **[Epic 2 Fix now — HITL] Observe real clean-session launch on `win32` (`darwin`/`linux`)** *(Owner: repo owner)* — **No evidence found** in repository artifacts or git history.
3. **[Epic 2 Fix now — spec reconciliation] Update `C11` and ticket `2.3` to shipped darwin timeouts (`3000/6000ms`)** *(Owner: PO)* — **Not landed**; [epic-mcp-surface.md](../epic-mcp-surface/epic-mcp-surface.md#L37) and [epic-mcp-surface/tickets/tickets.toml](../epic-mcp-surface/tickets/tickets.toml#L33) still cite `8000/6000/2500ms`.
4. **[Epic 2 Fix now — docs] Change `verify` strings in `tickets.toml` to `node --test "tests/*.test.mjs"`** *(Owner: PO)* — **Not landed**; [epic-mcp-surface/tickets/tickets.toml](../epic-mcp-surface/tickets/tickets.toml#L10) and [epic-dual-progress-reconciliation/tickets/tickets.toml](./tickets/tickets.toml#L10) still use `node --test tests/`.
5. **[Epic 2 Defer] Add coarse latency smoke test or relax p95 wording** *(Owner: Dev)* — **No evidence found** for Epic 2 MCP tools (note: `tests/v7-fractal-tree.test.mjs` checks scan p95 <= 250ms).
6. **[Epic 2 Defer] Extract OS-launch automation from `scripts/bmad-engine.mjs`** *(Owner: Architect)* — **Not landed**; remains inside `scripts/bmad-engine.mjs`.
7. **[Epic 2 Process lesson] Mark HITL tickets as `built` rather than `done` until human check is recorded** *(Owner: PO/Dev)* — **Landed** as engine/tree capability in `initiative-bmad-v7/tickets/epic-fractal-tree-built-lifecycle` (`scripts/bmad-engine.mjs:1912-1930`).

## Action items

Proposed only; none applied by this retrospective:

1. **[Fix now — test coverage] Add tests in `tests/reconciliation.test.mjs` for Story 3.5 reconciler error paths** *(Owner: Dev / `bmad-build`)* — Assert `reconcileWorkspaceTrackers` rejects empty/non-string `workspaceRoot` (`scripts/bmad-engine.mjs:4338-4340`) and wraps failed tracker/audit-log writes with context-bearing errors (`:4509`, `:4730`, `:4764`).
2. **[Fix now — tracker hygiene] Resolve the two orphaned `plan-code-review-*.md` files in `tickets/`** *(Owner: PO / `bmad-agent-po`)* — Either add corresponding entries/move them to review run folders or rename/relocate them so `tickets.py status` reports zero `problems`.
3. **[Fix now — docs/tracker] Update `verify` strings in `tickets.toml` to `node --test "tests/*.test.mjs"`** *(Owner: PO / `bmad-agent-po`)* — Aligns ticket `verify` commands across `epic-dual-progress-reconciliation` and sibling Wave 1 epics with `AGENTS.md`'s Node 22 rule.
4. **[Defer] Align `parseSprintStatusYaml` section header/exit rules with `DEV_STATUS_SECTION_RE` (`scripts/bmad-engine.mjs:1279, 4314`) and guard legacy TOML multi-line insertion (`:4698`)** *(Owner: Dev)* — Ensures `development_status: # comment` and bottom keys behave identically between scan and reconcile.
5. **[Defer] Extract tracker reconciler passes out of `scripts/bmad-engine.mjs` (`:4337-4825`) into a focused module** *(Owner: Architect)* — Reduces `bmad-engine.mjs` (6,502 lines) complexity and isolates disk-mutating reconcilers.
6. **[Process lesson] Commit and baseline each story cleanly rather than batching multiple epics into one commit (`abac6ec`)** *(Owner: Repo owner / orchestrator)* — Shared baselines (`3c50d56f`) and multi-plugin batch commits erase per-ticket diff attribution for future retrospectives.

## Decision records

None proposed. All Epic 3 implementation choices either implement prior settled decisions (`OQ-B` flat `ReconcileResult` in [epic spec](./epic-dual-progress-reconciliation.md#L56) and [architecture spine](../../architecture-bmad-companion/architecture-bmad-companion.md)) or are local, reversible refactors (`matchStoryImplementationReport`, `evaluateStorySmartStatus`, `DEV_STATUS_SECTION_RE`). One earlier decision (`normalizeStatus("built") -> "done"` in `plan-2`) was cleanly superseded by `AD-24` in `epic-fractal-tree-built-lifecycle`.

## Acceptance verdict

- **Verdict:** `accepted-with-open-items`
- **Criteria basis:** `declared` ([epic-dual-progress-reconciliation.md](./epic-dual-progress-reconciliation.md) Requirements `R1`–`R3` and `Done when` `1`–`4`).
- **Evidence:** All 5 tickets (`3.1`–`3.5`) are `done` in [tickets.toml](./tickets/tickets.toml) with zero `pending_tickets`. All four `Done when` criteria are verified by [tests/reconciliation.test.mjs](../../../tests/reconciliation.test.mjs), [tests/e2e-journeys.test.mjs](../../../tests/e2e-journeys.test.mjs) (`UJ-2`), the full `334/334` test suite + `check-version-sync.mjs` + repo validator, and direct temp-workspace execution of `scanBmadWorkspace` and `reconcileWorkspaceTrackers` (covering `dryRun: true`, live `.bak` creation, comment/indentation preservation, header counter updates, `reconciliation-log.json`, `target` isolation, and `backup: false`). Held from clean `accepted` due to untested Story 3.5 error-wrapper branches, stale `node --test tests/` wording in `tickets.toml`, and the two orphaned `plan-code-review-*.md` files triggering `tickets.py status` warnings.

## Open questions

1. Should the two `plan-code-review-*.md` files in `epic-dual-progress-reconciliation/tickets/` be moved into run folders or registered so `tickets.py status` reports zero `problems`?
2. Should Story 3.5's error-path assertions be added to `tests/reconciliation.test.mjs` before archiving `initiative-bmad-companion`?

## Assumptions

- Epic reference `epic-dual-progress-reconciliation` resolved to `_bmad-output/initiative-bmad-companion/tickets/epic-dual-progress-reconciliation`; `pending_tickets` was empty (`5/5 done`).
- Running in headless token-saving mode (`route=oneshot`, `review=none`): `bmad-review` and Phase 3 team discussion were skipped; diff-scope lenses ran inline over `3c50d56f..abac6ec`, follow-on commits (`206e242`, `35b8f80`), plans, source, and tests.
- All proposed action items, decision-record evaluations, and the `accepted-with-open-items` verdict were recorded without interactive user confirmation.
