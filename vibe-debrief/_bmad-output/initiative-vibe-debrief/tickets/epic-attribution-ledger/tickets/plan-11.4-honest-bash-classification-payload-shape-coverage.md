---
title: 'Honest Bash classification & payload-shape coverage'
type: fix
ticket: 4
story: '11.4'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: low
review: none
review_source: pinned
covers: [R4]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/epic-attribution-ledger.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/plan-11.1-guaranteed-frame-guarded-stdin-top-level-catch.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/plan-11.2-drive-aware-workspace-containment-in-post-tool.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/plan-11.3-ledger-integrity-validated-entries-latest-match-classifyedit-500-cap.md'
  - 'scripts/hook-runner.mjs'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/anti-rot-engine.mjs'
  - 'hooks/hooks.json'
  - 'AGENTS.md'
  - 'tests/vibecompass-transports.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
  - 'tests/helpers.mjs'
warnings:
  - 'STALE SLICE NUMBERS: tickets.toml:45 and epic-attribution-ledger.md:31 cite `scripts/hook-runner.mjs:205-250` and `:219-227`, `tests/transports-and-sync.test.mjs:1083,1096`, and `tests/vibecompass-transports.test.mjs:825`. In the current working tree (after Stories 11.1–11.3), the post-tool branch is at `scripts/hook-runner.mjs:217-263`, the Bash regex block is at `:231-239`, the existing Bash tests are at `tests/transports-and-sync.test.mjs:1091-1116`, and the TODO test `TODO: reads every documented tool_input alias before skipping the ledger` is at `tests/vibecompass-transports.test.mjs:840-864`.'
  - 'Working tree = HEAD `0b34f64` + uncommitted Epic 10 edits (`scripts/anti-rot-engine.mjs`, `tests/anti-rot-engine.test.mjs`, `scripts/live-repo-engine.mjs`, `tests/live-repo-engine.test.mjs`) + uncommitted Stories 11.1–11.3 edits (`scripts/hook-runner.mjs`, `tests/vibecompass-transports.test.mjs`, `tickets.toml`). Do not revert or touch any of those; build 11.4 cleanly on top of them. `tickets.toml` entry 4 already says `status = "ready-for-dev"`; move it to `done` only after build + full verification.'
  - 'RED BASELINE reproduced this session (spawned `scripts/hook-runner.mjs post-tool` against isolated temp dirs, zero repo writes): (P1) `{ tool_name: "Bash", tool_response: { stdout: "error: 0 problems", exit_code: 0 } }` → `lastCommandExitZero: false` (WRONG — `exit_code: 0` ignored, regex tripped on `"error: 0 problems"`); (P2) `{ tool_name: "Bash", exit_code: 0, tool_response: { stdout: "error: 0 problems" } }` → `lastCommandExitZero: false` (WRONG); (P3) `{ tool_name: "Bash", tool_response: { stdout: "all done", exit_code: 1 } }` → `lastCommandExitZero: true` (WRONG — `exit_code: 1` ignored); (P4) `{ tool_name: "Bash", exit_code: 1, tool_response: { stdout: "all done" } }` → `lastCommandExitZero: true` (WRONG); (P5) `{ tool_name: "Edit", tool_input: { notebook_path: f } }` → `recentTouchedFiles: ["nb.ipynb"], hasIndex: true` (WRONG — commit `42dda18` added `notebook_path`/`notebookPath` at `scripts/hook-runner.mjs:221`, directly contradicting Story 11.4''s explicit requirement "notebook paths explicitly ignored"); (P6) `{ toolName: "Edit", toolInput: { notebookPath: f } }` → `recentTouchedFiles: ["nb2.ipynb"], hasIndex: true` (WRONG); (P7) `{ toolName: "Edit", toolInput: { path: f } }` already passes (from `42dda18`), leaving `tests/vibecompass-transports.test.mjs:840` green while still carrying the `TODO: ` prefix and a stale review comment claiming `notebook_path` is missing; (P8) `{ tool_input: { file_path: 42 } }` already survives with `["{}"]`, exit `0`, empty touched files, no index; (P9) `{ tool_input: {}, toolInput: { path: f } }` leaves `recentTouchedFiles: []` because `payload?.tool_input || payload?.toolInput` stops at truthy empty `{}`.'
  - 'DUAL `exit_code` LOCATION CONTRACT: existing tests (`tests/transports-and-sync.test.mjs:1096,1109`, `tests/vibecompass-transports.test.mjs:877`) nest `exit_code` inside `tool_response: { stdout, exit_code }`, while Story 11.4''s verify clause writes top-level `{ exit_code: 0, tool_response: ... }` / `{ exit_code: 1, clean output }`. The extractor MUST check both nested (`tool_response.exit_code`, `tool_response.exitCode`, `toolResponse.exit_code`, `toolResponse.exitCode`) AND top-level (`payload.exit_code`, `payload.exitCode`), accepting the first finite number (`typeof v === "number" && Number.isFinite(v)`). When absent or non-numeric (`null`, `"0"`, `NaN`), fall back cleanly to the existing output regex so `tests/cockpit-e2e.test.mjs:903` (which sends `{ tool_name: "Bash", tool_response: { stderr: "Error: migration failed on column X" } }` with no `exit_code`) stays green.'
  - 'AGENTS.md MANAGED-BLOCK WARNING: `AGENTS.md:1-40` is wrapped in `<!-- bmad:context --> ... <!-- /bmad:context -->` with the explicit header "Managed by bmad-project-context; edits inside this block are replaced on refresh. Keep anything you want preserved outside the markers." Put the Story 11.4 AGENTS-facing boundary note in a dedicated section BELOW `<!-- /bmad:context -->` so future `bmad-project-context` refreshes preserve it.'
  - 'EPIC FILE ALREADY RECORDS v1.1 CANDIDATE: `epic-attribution-ledger.md:48` (Boundaries) and `:60` (Notes) already record the deferred `MultiEdit`/`NotebookEdit` matcher extension as a v1.1 candidate for the PO. Verify both lines stay intact during build; no redundant edit to the epic file is needed.'
deferred:
  - 'Extending `hooks/hooks.json:27` PostToolUse matcher to `MultiEdit`/`NotebookEdit` (v1.1 candidate already recorded at `epic-attribution-ledger.md:48,60`; explicitly out of scope for v1).'
  - 'Shell command parsing / AST inspection for Bash-driven file writes (`sed -i`, redirects, `git checkout`, formatters) — Bash payloads carry no structured file path; explicitly out of scope beyond honest documentation.'
  - 'Remaining `TODO:` tests in `tests/vibecompass-transports.test.mjs` (`:300`, `:324`, `:577`, `:602`, `:623`, `:651`, `:678`, `:725`) and `tests/anti-rot-engine.test.mjs` (`:1667`, `:1888`, `:1908`) — these belong to Epic 12 (`epic-atlas-tool-validation`), NOT Story 11.4.'
  - 'Human-vs-AI UI badges/tags (PRD Deferred scope).'
---

<intent-contract>

## Intent

**Problem:** Story 11.4 (`R4`, parent `RULE-1`) finishes the `PostToolUse` hook input contract in `scripts/hook-runner.mjs:217-263` and hands off clean, honest per-turn signals to Epic 13. Four concrete gaps remain live against the current working tree (HEAD `0b34f64` + uncommitted Epic 10 and Stories 11.1–11.3 edits):

1. **Numeric `exit_code` is ignored for Bash commands (P1–P4, red):** `scripts/hook-runner.mjs:231-239` never inspects `exit_code` / `exitCode` — it runs `/error|failed|exception/i` (minus `/0 error/i`) directly on `JSON.stringify(tool_response)`. Empirically reproduced this session:
   - `{ tool_name: "Bash", tool_response: { stdout: "error: 0 problems", exit_code: 0 } }` and `{ tool_name: "Bash", exit_code: 0, tool_response: { stdout: "error: 0 problems" } }` BOTH persist `lastCommandExitZero: false` (a successful linter/test command whose output mentions the word `"error"` is falsely marked failed).
   - `{ tool_name: "Bash", tool_response: { stdout: "all done", exit_code: 1 } }` and `{ tool_name: "Bash", exit_code: 1, tool_response: { stdout: "all done" } }` BOTH persist `lastCommandExitZero: true` (a failed command with quiet/clean output is falsely marked passed).
2. **`tool_input` alias handling accepts notebook keys and stops at empty `tool_input` (P5, P6, P9, red):**
   - Commit `42dda18` added `input.notebook_path` and `input.notebookPath` to `scripts/hook-runner.mjs:221`. Both currently land in `recentTouchedFiles` AND the attribution ledger, violating Story 11.4's explicit contract (`tickets.toml:45`: "file_path/path across tool_input and toolInput, notebook paths explicitly ignored"; `epic-attribution-ledger.md:48,60`: `NotebookEdit` deferred to v1.1).
   - `const input = payload?.tool_input || payload?.toolInput || {}` stops at a truthy empty `tool_input: {}` (or truthy non-object like `tool_input: 123`), never falling through to `toolInput` (P9).
   - `resolveWorkspacePath(workspaceRoot, fileCandidate, { allowAbsolute: true })` is still called with `""` when no string candidate exists, rather than short-circuiting before path resolution.
3. **The Bash-driven-write attribution limitation is undocumented:** neither `scripts/hook-runner.mjs:245-259` nor `AGENTS.md` explains the known v1 boundary that Bash-driven file writes (`sed -i`, shell redirects, `git checkout`, formatters) classify as `human` because `hooks/hooks.json:27-30` Bash payloads carry no file path (and that `MultiEdit`/`NotebookEdit` matcher extension is a v1.1 candidate).
4. **Test coverage & TODO conversion:** `tests/vibecompass-transports.test.mjs:840-864` still carries `TODO: reads every documented tool_input alias before skipping the ledger` with a stale review comment claiming `toolInput.path` and `notebook_path` are missing; no test covers `exit_code`-first Bash classification (nested or top-level), regex fallback on absent/non-numeric `exit_code`, explicit rejection of `notebook_path`/`notebookPath`, or non-object `tool_input` containers.

**Already green (preserve untouched):**
- Story 11.1's `readStdinJson` non-object coercion, `cwd` string guard, `emitLifecycleFrame`, and top-level `main().catch(...)` (`scripts/hook-runner.mjs:22-38`, `:110-116`, `:396-407`).
- Story 11.2's shared containment helper `resolveWorkspacePath(workspaceRoot, fileCandidate, { allowAbsolute: true })` (`scripts/hook-runner.mjs:229`).
- Story 11.3's validated `recordAttribution` ledger path and best-effort catch (`scripts/hook-runner.mjs:245-259`).
- Existing non-string/empty-input survival test (`tests/vibecompass-transports.test.mjs:948-973`) and `cockpit-e2e` regex-fallback Bash test (`tests/cockpit-e2e.test.mjs:901-906`).
- `epic-attribution-ledger.md:48,60` already records the deferred `MultiEdit`/`NotebookEdit` v1.1 candidate note.

**Approach:**

1. **`scripts/hook-runner.mjs` — add three tiny pure helpers beside `readStdinJson` (`:22-31`) and reuse `isPlainObject` in `readStdinJson`:**
   - `isPlainObject(value)`: `return value !== null && typeof value === "object" && !Array.isArray(value);`.
   - `extractPostToolName(payload)`: returns the first non-empty string among `[payload.tool_name, payload.toolName]` (else `""`).
   - `extractPostToolFileCandidate(payload)`:
     - Collects plain-object containers `[payload.tool_input, payload.toolInput].filter(isPlainObject)` (so `tool_input: {}` or non-object `tool_input: 123` never masks a valid `toolInput`, and non-object inputs never crash).
     - Inspects `[input.file_path, input.filePath, input.path]` in order across those containers and returns the first value satisfying `typeof candidate === "string" && candidate.length > 0`; otherwise returns `null`.
     - **Explicitly ignores `notebook_path` and `notebookPath`** (removed from the candidate list, with a doc comment noting `NotebookEdit` matcher support is deferred to v1.1).
     - Non-string candidates (`123`, `["a"]`, `{}` , `true`, `null`) are rejected here **before** `resolveWorkspacePath` / `resolve()` is ever called.
   - `extractBashExitCode(payload)`:
     - Inspects numeric exit-code fields in order:
       1. `payload.tool_response.exit_code`, `payload.tool_response.exitCode` (when `isPlainObject(payload.tool_response)`)
       2. `payload.toolResponse.exit_code`, `payload.toolResponse.exitCode` (when `isPlainObject(payload.toolResponse)`)
       3. `payload.exit_code`, `payload.exitCode`
     - Returns the first value satisfying `typeof code === "number" && Number.isFinite(code)`; otherwise `null`.
2. **`scripts/hook-runner.mjs` — wire the helpers into `mode === "post-tool"` (`:217-263`):**
   - `const toolName = extractPostToolName(payload);`
   - `const fileCandidate = extractPostToolFileCandidate(payload);`
   - Short-circuit before `resolveWorkspacePath`:
     `const fileRel = fileCandidate ? resolveWorkspacePath(workspaceRoot, fileCandidate, { allowAbsolute: true })?.rel || null : null;`
   - Honest `exit_code`-first Bash classification when `toolName === "Bash"`:
     - Compute `const exitCode = extractBashExitCode(payload);`.
     - If `exitCode !== null`: `lastCommandExitZero = exitCode === 0;` (numeric exit code decides BEFORE the output regex — regex never runs).
     - Else (no finite numeric exit code in payload/response): fall back to the existing regex heuristic over `JSON.stringify(payload.tool_response ?? payload.toolResponse ?? "")` (`if (/error|failed|exception/i.test(out) && !/0 error/i.test(out)) lastCommandExitZero = false; else lastCommandExitZero = true;`).
   - Attribution ledger guard (`toolName === "Edit" || toolName === "Write"`): unchanged behavior, now preceded by the required **v1 limitation doc-comment** documenting:
     - Known v1 boundary: Bash-driven writes (`sed -i`, shell redirects, `git checkout`, formatters) are NOT attributed to AI and classify as `"human"` via `classifyEdit`, because `hooks/hooks.json` (`PostToolUse` matcher `Edit|Write|Bash`) Bash payloads carry no structured file path — never guess from command text or silently misclassify them.
     - Only `Edit` and `Write` record `source: "ai"` entries; notebook paths (`notebook_path`/`notebookPath`) are explicitly ignored; extending the matcher to `MultiEdit`/`NotebookEdit` is a deferred v1.1 candidate recorded in `epic-attribution-ledger.md`.
3. **`AGENTS.md` — add the AGENTS-facing v1 boundary note OUTSIDE the managed block (below `<!-- /bmad:context -->` at line 40):**
   - Concise `## Known v1 Boundaries (PostToolUse Hook & Attribution Ledger)` section documenting:
     - Bash-driven file writes (`sed -i`, redirects, `git checkout`, formatters) classify as `human` because `hooks/hooks.json` (`Edit|Write|Bash`) payloads carry no file path (known v1 boundary; not parsed from shell strings).
     - `PostToolUse` reads `file_path` / `filePath` / `path` across `tool_input` and `toolInput`, rejects non-string candidates before path resolution, and explicitly ignores `notebook_path` / `notebookPath` (`MultiEdit`/`NotebookEdit` matcher extension is a v1.1 candidate).
     - Numeric `exit_code` / `exitCode` (nested in `tool_response`/`toolResponse` or top-level) decides Bash `lastCommandExitZero` before falling back to the output regex heuristic.
4. **Tests (`tests/vibecompass-transports.test.mjs`, keeping `tests/transports-and-sync.test.mjs` and `tests/cockpit-e2e.test.mjs` untouched and green):**
   - **CONVERT `:840-864`** `TODO: reads every documented tool_input alias before skipping the ledger` → drop the `TODO: ` prefix and stale review comment; use `{ skip: needsGit }`; assert all six documented alias spellings (`tool_input.file_path`, `tool_input.filePath`, `tool_input.path`, `toolInput.file_path`, `toolInput.filePath`, `toolInput.path`) plus mixed fallback (`{ tool_input: {}, toolInput: { path } }` and `{ tool_input: { file_path: 123, path } }`) each emit `["{}"]`, exit `0`, append to `recentTouchedFiles`, and record validated entries in `attributionLedger`.
   - **ADD** `explicitly ignores notebook_path and notebookPath payload keys`: send both `{ tool_name: "Edit", tool_input: { notebook_path: nb1 } }` and `{ toolName: "Write", toolInput: { notebookPath: nb2 } }` (files exist inside workspace) → both emit `["{}"]`, exit `0`, leave `recentTouchedFiles === []`, and write NO `.zcode/vibe-debrief-index.json`.
   - **EXTEND `:948-973`** `survives a non-string file_path and a payload with no path at all`: add non-object `tool_input` (`123`, `"src/x.mjs"`, `["a"]`) and non-string alias values (`{ path: { nested: 1 } }`, `{ filePath: true }`), asserting `["{}"]`, exit `0`, `recentTouchedFiles === []`, and no ledger file.
   - **ADD** `classifies Bash success/failure from numeric exit_code before output regex`:
     - `{ exit_code: 0, tool_response: { stdout: "error: 0 problems" } }` (top-level) → `lastCommandExitZero === true`.
     - `{ tool_response: { stdout: "error: 0 problems", exit_code: 0 } }` (nested) → `lastCommandExitZero === true`.
     - `{ toolName: "Bash", toolResponse: { stdout: "0 failed, exception handled", exitCode: 0 } }` (camelCase) → `lastCommandExitZero === true`.
     - `{ exit_code: 1, tool_response: { stdout: "all done" } }` (top-level, clean output) → `lastCommandExitZero === false`.
     - `{ tool_response: { stdout: "all done", exit_code: 1 } }` (nested, clean output) → `lastCommandExitZero === false`.
     - `{ tool_name: "Bash", exit_code: 127, tool_response: "" }` (non-1 failure) → `lastCommandExitZero === false`.
     - Fallback when `exit_code` is absent or non-numeric (`null`, `"0"`): `{ stderr: "Error: boom" }` → `false`, `{ stderr: "Error: boom", exit_code: "0" }` → `false` (proving string `"0"` does NOT masquerade as numeric `0`), `{ stdout: "0 errors, ok" }` → `true`, `{ stdout: "clean" }` → `true`.
     - Every case asserts `exitCode === 0`, `splitLines(stdout)` equals `["{}"]`, and no ledger file written.
   - **ADD** `leaves Bash-driven file writes unattributed (v1 boundary: classifies as human)` (`{ skip: needsGit }`): write a real workspace file `src/via-bash.mjs`, run a realistic Bash post-tool payload `{ cwd, tool_name: "Bash", tool_input: { command: "sed -i 's/1/2/' src/via-bash.mjs" }, tool_response: { stdout: "", exit_code: 0 } }` (no `file_path`), assert `["{}"]`, exit `0`, `lastCommandExitZero === true`, `recentTouchedFiles === []`, no ledger file, and `classifyEdit(workspace.root, "src/via-bash.mjs", getFileBlobSha(workspace.root, "src/via-bash.mjs")) === "human"`.

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; never add `package.json` or `node_modules`).
- Keep stdout strictly the single lifecycle JSON line (`{}` or `{ additionalContext }`); never write diagnostics to stdout.
- Keep `scripts/hook-runner.mjs`'s Story 11.1 (`readStdinJson` coercion, `cwd` string guard, `emitLifecycleFrame`, `main().catch`) and Story 11.2 (`resolveWorkspacePath(..., { allowAbsolute: true })`) invariants intact.
- Keep the SessionStart banner version string (`[Vibe Debrief v0.4.0 ...]`) untouched so `scripts/check-version-sync.mjs` stays green.
- Keep `AGENTS.md` additions strictly OUTSIDE `<!-- bmad:context --> ... <!-- /bmad:context -->`.
- Keep all test fixtures strictly inside `os.tmpdir()` via `tests/helpers.mjs`.

**Never:**
- Never modify `hooks/hooks.json` (`MultiEdit`/`NotebookEdit` matcher extension is explicitly deferred to v1.1).
- Never attempt to parse Bash `command` strings (`sed -i`, redirects, etc.) to guess file paths.
- Never accept `notebook_path` or `notebookPath` in `extractPostToolFileCandidate`.
- Never treat string `"0"`, `null`, `false`, `NaN`, or `Infinity` as a numeric `exit_code`.
- Never touch `scripts/anti-rot-engine.mjs`, `scripts/live-repo-engine.mjs`, `scripts/debrief-engine.mjs`, `tests/anti-rot-engine.test.mjs`, or Epic 12's unrelated `TODO:` tests in `tests/vibecompass-transports.test.mjs` (`:300`, `:324`, `:577`, `:602`, `:623`, `:651`, `:678`, `:725`).
- Never mark ticket `11.4` done in `tickets.toml` during planning; it moves to `done` only after build + full verification.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Bash numeric `exit_code: 0` with "error" text (top-level or nested) | `{ tool_name: "Bash", exit_code: 0, tool_response: { stdout: "error: 0 problems" } }` or `{ tool_name: "Bash", tool_response: { stdout: "error: 0 problems", exit_code: 0 } }` | `lastCommandExitZero = true`; regex never runs; stdout `["{}"]`, exit `0`, no ledger entry | Numeric `exit_code` short-circuits regex |
| Bash numeric `exitCode: 0` (camelCase) | `{ toolName: "Bash", toolResponse: { stdout: "0 failed, exception test", exitCode: 0 } }` or top-level `exitCode: 0` | `lastCommandExitZero = true`; stdout `["{}"]`, exit `0` | Same `extractBashExitCode` path |
| Bash numeric `exit_code: 1` (or `127`) with clean output (top-level or nested) | `{ tool_name: "Bash", exit_code: 1, tool_response: { stdout: "all done" } }` or `{ tool_name: "Bash", tool_response: { stdout: "all done", exit_code: 1 } }` | `lastCommandExitZero = false`; regex never runs; stdout `["{}"]`, exit `0`, no ledger entry | Any non-zero finite number → `false` |
| Bash with absent `exit_code` | `{ tool_name: "Bash", tool_response: { stderr: "Error: migration failed on column X" } }` or `{ stdout: "0 errors, ok" }` | Falls back to `/error\|failed\|exception/i && !/0 error/i` → `false` / `true`; preserves `tests/cockpit-e2e.test.mjs:903` | Safe fallback for hosts omitting `exit_code` |
| Bash with non-numeric `exit_code` | `exit_code: "0"`, `null`, `NaN`, `Infinity`, `false` + `{ stderr: "Error: boom" }` | Ignored by numeric check (`extractBashExitCode` returns `null`); falls back to regex → `false` | Never coerces strings/nulls to `0` |
| Documented `tool_input` / `toolInput` file aliases | `file_path`, `filePath`, `path` on either `tool_input` or `toolInput`; plus `{ tool_input: {}, toolInput: { path } }` and `{ tool_input: { file_path: 123, path } }` | Candidate extracted, contained via `resolveWorkspacePath`, added to `recentTouchedFiles` and (for Edit/Write) `attributionLedger`; stdout `["{}"]`, exit `0` | Non-string values skipped before `resolve()` |
| Notebook path keys | `{ tool_name: "Edit", tool_input: { notebook_path: nb } }` and `{ toolName: "Write", toolInput: { notebookPath: nb } }` | Explicitly ignored: `fileCandidate = null`; `recentTouchedFiles = []`; no index file created; stdout `["{}"]`, exit `0` | NotebookEdit is deferred to v1.1 |
| Empty or non-string / non-object `tool_input` | `tool_input: {}`, `tool_input: { file_path: 123 }`, `{ file_path: ["a"] }`, `{ path: {} }`, `tool_input: 123`, `tool_input: "x"`, `tool_input: null` | `extractPostToolFileCandidate` returns `null`; `resolveWorkspacePath` never called; `recentTouchedFiles = []`; no index file; stdout `["{}"]`, exit `0` | Rejected before path resolution; no throw |
| Realistic Bash-driven file write (`sed -i`, redirect, `git checkout`, formatter) | `{ tool_name: "Bash", tool_input: { command: "sed -i 's/1/2/' src/via-bash.mjs" }, tool_response: { stdout: "", exit_code: 0 } }` (no `file_path`) | `lastCommandExitZero = true`; `recentTouchedFiles = []`; no ledger entry; `classifyEdit` returns `"human"` | Documented v1 boundary in code comment + `AGENTS.md` |
| Documentation & grep acceptance | `scripts/hook-runner.mjs`, `AGENTS.md`, `epic-attribution-ledger.md` | Limitation doc-comment exists in `scripts/hook-runner.mjs`; boundary section exists below `<!-- /bmad:context -->` in `AGENTS.md`; v1.1 MultiEdit/NotebookEdit note intact in `epic-attribution-ledger.md` | Verified by grep acceptance |

</intent-contract>

## Code Map

Baseline observed 2026-12-01 on the working tree at HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` + uncommitted Epic 10 and Stories 11.1–11.3 edits:
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → exit `0`; `591` tests across `84` suites: `589` pass, `0` fail, `2` skipped (win32 control-char filename skips), `0` todo; duration `~34.2s`; all 4 version locations synced to `0.4.0`.
- Post-tool hook probe (isolated temp dirs, this session):
  - P1–P4 RED: both nested and top-level `exit_code: 0` with `"error: 0 problems"` set `lastCommandExitZero: false`; both nested and top-level `exit_code: 1` with `"all done"` set `lastCommandExitZero: true`.
  - P5–P6 RED: `notebook_path` and `notebookPath` enter `recentTouchedFiles` and `attributionLedger`.
  - P7 GREEN (TODO unconverted): `toolInput.path` passes at `tests/vibecompass-transports.test.mjs:840` but retains `TODO:` prefix and stale comment.
  - P8 GREEN: non-string `file_path: 42` survives with `{}` and no touched file.
  - P9 RED: `{ tool_input: {}, toolInput: { path } }` leaves `recentTouchedFiles: []`.

Files to modify during build:
- `scripts/hook-runner.mjs`:
  - `:22-31` — extract `isPlainObject(value)` (reused by `readStdinJson`), plus pure helpers `extractPostToolName(payload)`, `extractPostToolFileCandidate(payload)` (`file_path`/`filePath`/`path` across `tool_input` and `toolInput`, non-string rejected before `resolve()`, `notebook_path`/`notebookPath` explicitly ignored), and `extractBashExitCode(payload)` (finite numeric `exit_code`/`exitCode` from `tool_response`/`toolResponse` or top-level `payload`).
  - `:217-263` (`mode === "post-tool"`) — use the three helpers; short-circuit `resolveWorkspacePath` when `fileCandidate` is `null`; evaluate numeric `exitCode !== null` BEFORE the `/error|failed|exception/i` output regex; add the v1 Bash-driven-write attribution limitation doc-comment (`sed -i`, redirects, `git checkout`, formatters → `human` because `hooks/hooks.json:27-30` carries no file path; `MultiEdit`/`NotebookEdit` deferred to v1.1).
- `AGENTS.md`:
  - Below `<!-- /bmad:context -->` (`:40`) — append `## Known v1 Boundaries (PostToolUse Hook & Attribution Ledger)` documenting the Bash-driven-write limitation, `tool_input` alias/notebook-ignore contract, and `exit_code`-first Bash classification.
- `tests/vibecompass-transports.test.mjs`:
  - `:840-864` — convert `TODO: reads every documented tool_input alias before skipping the ledger` (drop `TODO: ` prefix and stale comment; add `{ skip: needsGit }`; assert all six `tool_input`/`toolInput` × `file_path`/`filePath`/`path` aliases plus mixed `{ tool_input: {}, toolInput: { path } }` and non-string skip fallback).
  - After `:864` — add `explicitly ignores notebook_path and notebookPath payload keys`.
  - `:948-973` — extend `survives a non-string file_path and a payload with no path at all` with non-object `tool_input` containers and non-string `path`/`filePath` values.
  - Inside `PostToolUse attribution ledger` describe (before closing `});` at `:1251`) — add `classifies Bash success/failure from numeric exit_code before output regex` (top-level + nested + camelCase + non-zero + absent/non-numeric fallback) and `leaves Bash-driven file writes unattributed (v1 boundary: classifies as human)`.

Read-only references (do not modify):
- `hooks/hooks.json:25-36` (`PostToolUse` matcher `Edit|Write|Bash`).
- `_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/epic-attribution-ledger.md:48,60` (already records the v1.1 `MultiEdit`/`NotebookEdit` matcher candidate).
- `scripts/live-repo-engine.mjs:92-190` (`resolveWorkspacePath` with `{ allowAbsolute: true }`, `getFileBlobSha`).
- `scripts/anti-rot-engine.mjs:1177-1190` (existing v1 boundary comment style), `:1839-1873` (`recordAttribution`, `classifyEdit`).
- `tests/transports-and-sync.test.mjs:1072-1120` (existing post-tool Bash tests — stay green untouched).
- `tests/cockpit-e2e.test.mjs:901-906` (Bash regex fallback with no `exit_code` — stays green untouched).
- `tests/vibecompass-transports.test.mjs:818-838` (existing alias test), `:866-893` (non-Edit/Write + Bash ledger skip test — stays green untouched), `:300,:324,:577,:602,:623,:651,:678,:725` (Epic 12 `TODO:` tests — do not touch).

## Tasks & Acceptance

**Execution:**
- [ ] `scripts/hook-runner.mjs` — Add `isPlainObject`, `extractPostToolName`, `extractPostToolFileCandidate` (`file_path`/`filePath`/`path` across `tool_input`/`toolInput`; non-strings rejected before `resolveWorkspacePath`; `notebook_path`/`notebookPath` explicitly ignored), and `extractBashExitCode` (finite numeric `exit_code`/`exitCode` from `tool_response`/`toolResponse` or top-level `payload`). Update `mode === "post-tool"` so numeric `exit_code` decides `lastCommandExitZero` before the `/error|failed|exception/i` regex fallback, short-circuit `resolveWorkspacePath` on `null` candidates, and add the v1 Bash-driven-write attribution limitation doc-comment (`sed -i`, redirects, `git checkout`, formatters, `hooks/hooks.json`, `MultiEdit`/`NotebookEdit` v1.1 candidate).
- [ ] `AGENTS.md` — Add the `## Known v1 Boundaries (PostToolUse Hook & Attribution Ledger)` section strictly below `<!-- /bmad:context -->` documenting the Bash-driven-write boundary, `tool_input` alias/notebook-ignore behavior, and `exit_code`-first Bash classification.
- [ ] `tests/vibecompass-transports.test.mjs` — Convert `TODO: reads every documented tool_input alias before skipping the ledger` (drop `TODO:` prefix + stale comment; expand to all six alias combinations + mixed fallbacks); add `explicitly ignores notebook_path and notebookPath payload keys`; extend `survives a non-string file_path and a payload with no path at all` with non-object `tool_input` and non-string `path`/`filePath`; add `classifies Bash success/failure from numeric exit_code before output regex` and `leaves Bash-driven file writes unattributed (v1 boundary: classifies as human)`.
- [ ] Run syntax check, grep acceptance checks (limitation doc-comment, `AGENTS.md` boundary note, `epic-attribution-ledger.md` v1.1 note, zero remaining `TODO:` in `PostToolUse attribution ledger`), and the full verification gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`.

**Acceptance Criteria:**
- Given a Bash post-tool payload `{ exit_code: 0, tool_response: { stdout: "error: 0 problems" } }` (or nested `tool_response.exit_code: 0` or camelCase `exitCode: 0`), when the hook runs, then stdout is `["{}"]`, exit code is `0`, `lastCommandExitZero` is `true`, and no ledger entry is written.
- Given a Bash post-tool payload `{ exit_code: 1, tool_response: { stdout: "all done" } }` (or nested `tool_response.exit_code: 1` or non-zero `127`), when the hook runs, then stdout is `["{}"]`, exit code is `0`, and `lastCommandExitZero` is `false`.
- Given a Bash post-tool payload with no `exit_code` or a non-numeric `exit_code` (`"0"`, `null`), when the hook runs, then the `/error|failed|exception/i` (minus `/0 error/i`) output regex decides `lastCommandExitZero` cleanly (preserving `tests/cockpit-e2e.test.mjs:903`).
- Given any of the six documented file-path aliases (`file_path`, `filePath`, `path` in either `tool_input` or `toolInput`, including `{ tool_input: {}, toolInput: { path } }`), when an Edit/Write post-tool hook runs, then stdout is `["{}"]`, exit code is `0`, the normalized path lands in `recentTouchedFiles`, and (when git is available) a validated entry lands in `.zcode/vibe-debrief-index.json`.
- Given `notebook_path` or `notebookPath` in `tool_input`/`toolInput`, when the hook runs, then it is explicitly ignored: stdout is `["{}"]`, exit code is `0`, `recentTouchedFiles` stays `[]`, and no ledger file is created.
- Given `tool_input: {}`, non-object `tool_input`, or a non-string `file_path`/`filePath`/`path`, when the hook runs, then non-string candidates are rejected before `resolveWorkspacePath`/`resolve()`, stdout is exactly `["{}"]`, exit code is `0`, `recentTouchedFiles` stays `[]`, and no ledger file is created.
- Given a realistic Bash-driven write payload (`sed -i`, no `file_path`), when the hook runs, then no ledger entry is created and `classifyEdit` classifies the file as `"human"`; the limitation doc-comment exists in `scripts/hook-runner.mjs`, the AGENTS-facing note exists outside `<!-- /bmad:context -->` in `AGENTS.md`, and the v1.1 `MultiEdit`/`NotebookEdit` note remains in `epic-attribution-ledger.md`.
- Given the full gate, when executed, then `node --test "tests/*.test.mjs"` exits `0` with `0` fail and `0` todo (only the 2 pre-existing win32 skips), `node scripts/check-version-sync.mjs` exits `0`, and `grep -rn "TODO: reads every documented tool_input alias" tests/` returns no matches.

## Verification

**Commands (to execute during the build step):**
- `node --check scripts/hook-runner.mjs` → exit `0`.
- `node --test tests/vibecompass-transports.test.mjs tests/transports-and-sync.test.mjs tests/cockpit-e2e.test.mjs` → exit `0`, `0` fail; converted alias test and new Bash/notebook/boundary tests all pass.
- `grep -n "sed -i\|redirects\|git checkout\|formatters\|MultiEdit\|NotebookEdit" scripts/hook-runner.mjs AGENTS.md _bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/epic-attribution-ledger.md` → matches in all three files (limitation doc-comment + AGENTS-facing note + epic v1.1 candidate note).
- `grep -n "notebook_path\|notebookPath" scripts/hook-runner.mjs` → matches ONLY comments (zero runtime reads of notebook keys).
- `grep -rn "TODO: reads every documented tool_input alias" tests/` → zero matches (exit `1`).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → exit `0`; `594+` tests, `0` fail, `2` skipped (win32 control-char skips), `0` todo; all 4 version locations synced to `0.4.0`.
