---
title: 'Guaranteed {} frame: guarded stdin & top-level catch'
type: fix
ticket: 1
story: '11.1'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: high
review: none
review_source: pinned
covers: [R1]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/epic-attribution-ledger.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-fix-review-defects-live-repo-anti-rot-hook.md'
  - 'scripts/hook-runner.mjs'
  - 'scripts/debrief-engine.mjs'
  - 'hooks/hooks.json'
  - 'tests/helpers.mjs'
  - 'tests/vibecompass-transports.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
warnings:
  - 'Baseline reconciliation against HEAD 0b34f64: the ticket was sliced 2026-11-29, but commit 42dda18 (2026-11-30) already landed two of its clauses. (1) readStdinJson (scripts/hook-runner.mjs:30-39) already coerces non-object parses to {} (`null`, `1`, `"x"`, `[]` all exit 0 with one frame and empty stderr in all four modes — reproduced this session), so that clause is DONE, not to-do. (2) tests/vibecompass-transports.test.mjs is already tracked (added in 1581348), so "commits the untracked test file" is already satisfied; the remaining test work is converting the TODO title and extending the case matrix. Line numbers shifted: readStdinJson is :30-39 (ticket says :21-29), payload.cwd access is :109-114 (ticket says :98-104), the main() invocation is :385 (ticket says :381), the todo test is at tests/vibecompass-transports.test.mjs:1033 (ticket says :1025).'
  - 'The LIVE defect at HEAD is narrower than the ticket text: only non-string cwd (`{"cwd":123}`) crashes. Reproduced this session: `echo {"cwd":123} | node scripts/hook-runner.mjs <mode>` exits 1 with EMPTY stdout and `TypeError [ERR_INVALID_ARG_TYPE]: The "paths[0]" argument must be of type string` in every one of the four modes, because `payload.cwd ||` (scripts/hook-runner.mjs:109-114) passes the number 123 to resolve(). `main();` (scripts/hook-runner.mjs:385) is also still a bare async call — no top-level catch — so any rejection is an unhandled rejection (Node >= 15 default mode crashes the process with a non-zero exit and no frame).'
  - 'Honest testing limitation: after the cwd guard lands, no external payload can force main() to throw — loadPersistedState (scripts/debrief-engine.mjs:91-109) and savePersistedState (:208-222) swallow all errors, discoverCheapestEnabledModels (:3317+) and tryOptionalAiDebriefSynthesis (scripts/hook-runner.mjs:41-104) are fully try/caught, and the ledger call is best-effort (scripts/hook-runner.mjs:241-251). The top-level catch is therefore defense-in-depth against future regressions and unforeseen runtime errors (EPIPE, ENOSPC at OS level); it cannot be exercised by a spawned hostile-input case and is verified structurally (the frame-flag helper) plus grep acceptance instead. Do not fake a catch-path test with a test-only backdoor.'
  - 'The working tree at this baseline carries in-flight Epic 10 edits (scripts/anti-rot-engine.mjs and tests/anti-rot-engine.test.mjs modified, plan-10.x files untracked). The full gate is GREEN with them (581 tests, 579 pass, 0 fail, 2 skipped, 0 todo). Story 11.1 touches neither file; do not commit, revert, or "fix" those unrelated edits from this story.'
deferred:
  - 'Story 11.2 (R2): drive-aware containment, converts the todo test `tracks a legitimate in-workspace file whose name starts with two dots` (tests/vibecompass-transports.test.mjs:999).'
  - 'Story 11.3 (R3): ledger integrity (validated entries, latest-match classifyEdit, 500 cap), converts `attributes an Edit whose path contains a space` (:971).'
  - 'Story 11.4 (R4): exit_code-first Bash classification and alias coverage, converts `reads every documented tool_input alias before skipping the ledger` (:836).'
---

<intent-contract>

## Intent

**Problem:** Story 11.1 (`R1`, parent `C6`) makes the lifecycle hook contract unbreakable: every invocation of `scripts/hook-runner.mjs` in any of the four modes (`session-start`, `user-prompt`, `post-tool`, `stop`, wired in `hooks/hooks.json:3-47`) must emit exactly one lifecycle JSON line on stdout, exit with the contract code (`0`), and never leak an unhandled rejection — regardless of payload shape. Commit `42dda18` already fixed the `readStdinJson` half of the ticket (non-object parses coerce to `{}`, `scripts/hook-runner.mjs:30-39`), but two defects remain live at HEAD `0b34f64`:

1. **Non-string `cwd` crashes every mode (`scripts/hook-runner.mjs:109-114`):** `resolve(payload.cwd || process.env.ZCODE_PROJECT_DIR || ...)` forwards a numeric `cwd` straight into `node:path.resolve`, which throws `TypeError [ERR_INVALID_ARG_TYPE]`. Reproduced this session: `{"cwd":123}` on stdin → exit `1`, EMPTY stdout, stack trace on stderr, in all four modes. The host receives no lifecycle frame at all — the exact contract violation the epic calls high-risk.
2. **`main()` has no top-level catch (`scripts/hook-runner.mjs:385`):** `main();` is a bare call to an `async` function. Any rejection becomes an unhandled promise rejection — Node >= 15 default `--unhandled-rejections=throw` crashes the process with a non-zero exit and no frame. There is also no structural guarantee of "exactly one frame": the eight direct `process.stdout.write` call sites (`:136`, `:184`, `:207`, `:211`, `:254`, `:271`, `:378`, `:382`) mean a future mid-branch regression could double-emit or skip the frame with nothing to stop it.
3. **The story's test is still a TODO with a narrower matrix than the ticket's verify clause (`tests/vibecompass-transports.test.mjs:1033-1057`):** `TODO: emits the required {} frame for valid non-object JSON stdin` feeds only `null`, `123`, `"a string"`; it never covers `[]` for all four modes (`[]` is covered only for `post-tool` at `:1022`) and covers `{"cwd":123}` nowhere. Its comment block still describes the pre-`42dda18` crash as live.

**Approach:**
1. **Guard `cwd` as a string before `resolve()` (`scripts/hook-runner.mjs:109-114`):** keep the existing fallback chain untouched, but only accept `payload.cwd` when `typeof payload.cwd === "string"`; every other shape (number, boolean, object, array, null) falls through to `ZCODE_PROJECT_DIR` → `CLAUDE_PROJECT_DIR` → `process.cwd()` exactly like an absent `cwd`:
   ```js
   const payloadCwd = typeof payload.cwd === "string" ? payload.cwd : "";
   const workspaceRoot = resolve(
     payloadCwd ||
       process.env.ZCODE_PROJECT_DIR ||
       process.env.CLAUDE_PROJECT_DIR ||
       process.cwd()
   );
   ```
2. **Structural single-frame guarantee (`scripts/hook-runner.mjs`):** add a module-level flag plus one helper, and route ALL eight stdout write sites through it so "exactly one lifecycle line" becomes structural rather than incidental:
   ```js
   let lifecycleFrameEmitted = false;
   /** Emit the single lifecycle JSON line the host contract allows on stdout. */
   function emitLifecycleFrame(line) {
     process.stdout.write(line);
     lifecycleFrameEmitted = true;
   }
   ```
3. **Top-level catch (`scripts/hook-runner.mjs:385`):** replace `main();` with `main().catch(...)`: write a one-line diagnostic to stderr (never stdout, never a stack trace), emit the fallback `{}` frame ONLY when no frame was emitted yet (the flag prevents a second line), and set `process.exitCode = 0`. Use `process.exitCode`, never `process.exit()` — `process.exit()` can truncate pending stdout writes on Windows pipes, and this repo is Windows-first.
4. **Convert and extend the story's test (`tests/vibecompass-transports.test.mjs:1033-1057`):** drop the `TODO:` prefix and the stale comment block, extend the matrix to the ticket's exact five inputs — `null`, `1`, `"x"`, `[]`, `{"cwd":123}` — across all four modes (20 spawned runs through the existing `runHookRunner` harness, `tests/helpers.mjs:513-535`), and assert per run: exit code `0`, exactly one stdout line, that line parses as JSON, and stderr is empty (exit `0` + empty stderr jointly prove "no unhandled rejection": a rejection would crash Node non-zero with stderr output). Also retitle the adjacent `:1059` test, whose "when non-object stdin crashes" wording describes the pre-fix behavior (assertions unchanged).
5. Run the full gate and confirm zero regressions: the 20 `runHookRunner` call sites in `tests/transports-and-sync.test.mjs` (including the malformed-stdin case at `:1265`) assert frame behavior against the same write sites and must stay green byte-for-byte.

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; never add `package.json` or `node_modules`).
- Keep stdout strictly the single lifecycle JSON line (`{}` or `{ additionalContext }`) per the AGENTS.md hook contract; diagnostics from the catch go to stderr as a single line.
- Keep the env fallback chain for the workspace root EXACTLY as is (`ZCODE_PROJECT_DIR` → `CLAUDE_PROJECT_DIR` → `process.cwd()` at `scripts/hook-runner.mjs:109-114`). The documented `ZCODE_WORKSPACE_ROOT`-first order is the `scripts/mcp-server.mjs` contract (AGENTS.md); reordering the hook's chain is out of scope for this story.
- Set `process.exitCode = 0` in the catch and let the event loop drain naturally (Windows pipe truncation risk with `process.exit()`).
- Keep the stop-hook synthesis budget (`<= 50ms` heuristic path), the session-start banner text, and `agentPublishedThisTurn` preservation untouched.
- Run every spawned case through the existing harness (`runHookRunner`, `tests/helpers.mjs:513-535`) with the temp-workspace env (`toolEnv`: `ZCODE_WORKSPACE_ROOT`/`ZCODE_PROJECT_DIR`/`CLAUDE_PROJECT_DIR` pointing at the disposable fixture and empty AI keys), so fallback roots never resolve to the live repo and stop-mode stays hermetic.

**Never:**
- Never add a test-only error-injection backdoor (env var, magic payload) to force the catch path — see the honest-limitation warning; the catch is verified structurally plus grep acceptance.
- Never touch the sibling `TODO:` tests that belong to Stories 11.2–11.4 (`tests/vibecompass-transports.test.mjs:836`, `:971`, `:999`) or any test in `tests/anti-rot-engine.test.mjs` (in-flight Epic 10 work).
- Never change the Bash success/failure classification (`:225-232`), containment logic (`:22-28`, `:222-223`), or ledger recording (`:240-251`) — those are Stories 11.2–11.4.
- Never write to stderr on the happy path; the 20 converted cases assert `stderr === ""` because after the fix these inputs take fully guarded paths where nothing may log.
- Never mark ticket `11.1` done in `tickets.toml` during planning; only after build and verification succeed.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| `null` / `1` / `"x"` / `[]` stdin, each of the 4 modes | `runHookRunner(mode, "null" \| "1" \| "\"x\"" \| "[]")` with temp-workspace env | `readStdinJson` coerces to `{}` (already fixed, `:30-39`); cwd falls back to env; exactly one stdout line (`{additionalContext}` for session-start, `{}` otherwise); exit `0`; stderr `""` | No throw anywhere; baseline already green |
| `{"cwd":123}` stdin, each of the 4 modes | `runHookRunner(mode, '{"cwd":123}')` | Today: exit `1`, empty stdout, `ERR_INVALID_ARG_TYPE` (reproduced in all 4 modes). After fix: cwd rejected as non-string, env fallback used; exactly one JSON frame; exit `0`; stderr `""` | Guard at source; `resolve()` never sees a non-string |
| Empty-string cwd (`{"cwd":""}`) | Empty string is typeof string but falsy | Falls through the `||` chain to env fallback; one frame; exit `0` | Same as absent cwd |
| No stdin at all (empty pipe) | `readFileSync(0)` returns empty | `readStdinJson` returns `{}` (`:33`); one frame; exit `0` | Existing behavior, unchanged |
| Malformed JSON (`{oops`) | Parse throws | `readStdinJson` catch returns `{}` (`:36-38`); one frame; exit `0` | Existing behavior; already covered at `tests/transports-and-sync.test.mjs:1265` |
| Unexpected error escapes `main()` (future regression, EPIPE, unforeseen runtime error) | Any throw/rejection inside `main()` | Catch writes one stderr diagnostic line, emits `{}` ONLY if `lifecycleFrameEmitted === false`, exit code stays `0` | Never a second frame, never stdout diagnostics, never a non-zero exit |
| Frame already emitted before a late error (future regression) | Error after a successful `emitLifecycleFrame` | Flag is `true` → catch writes NO second line; stderr diagnostic only; exit `0` | Exactly-one-line invariant holds structurally |
| Full gate regression | 20 existing `runHookRunner` sites in `tests/transports-and-sync.test.mjs` + the whole suite | All frames byte-identical through the new helper; `581` tests, `0` fail, `2` skipped (win32 filename skips), version sync `0.4.0` | Zero regressions |

</intent-contract>

## Code Map

Baseline observed 2026-12-01 on the plugin tree at HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` (with unrelated in-flight Epic 10 edits in `scripts/anti-rot-engine.mjs` / `tests/anti-rot-engine.test.mjs`, both green):
- `node --test "tests/*.test.mjs"` -> exit `0`; `581` tests across `84` suites: `579` pass, `0` fail, `2` skipped, `0` todo; duration ~27.8s.
- `node scripts/check-version-sync.mjs` -> exit `0`; all 4 version locations synced to `0.4.0`.
- `echo '{"cwd":123}' | node scripts/hook-runner.mjs <mode>` for mode in session-start/user-prompt/post-tool/stop -> ALL exit `1` with empty stdout and `TypeError [ERR_INVALID_ARG_TYPE]: The "paths[0]" argument must be of type string` on stderr (run with `ZCODE_PROJECT_DIR` pointed at a temp dir; session-start also writes its banner into the temp root when it succeeds).
- `echo 'null' | node scripts/hook-runner.mjs <mode>` (and `1`, `"x"`, `[]`) -> exit `0`, exactly one JSON frame, empty stderr in all four modes — the `readStdinJson` half of the ticket is already fixed by `42dda18`.
- `grep -n "process.stdout.write\|^main();" scripts/hook-runner.mjs` -> 8 write sites (`:136`, `:184`, `:207`, `:211`, `:254`, `:271`, `:378`, `:382`) plus bare `main();` at `:385` with no catch.

Files to modify during build:
- `scripts/hook-runner.mjs`:
  - After `readStdinJson` (around `:40`): add `let lifecycleFrameEmitted = false;` and `function emitLifecycleFrame(line) { process.stdout.write(line); lifecycleFrameEmitted = true; }` with the contract doc comment.
  - `:109-114` `workspaceRoot` resolution -> insert the `typeof payload.cwd === "string"` guard so `resolve()` never receives a non-string.
  - `:136`, `:184`, `:207`, `:211`, `:254`, `:271`, `:378`, `:382` -> replace each `process.stdout.write(...)` with `emitLifecycleFrame(...)` (same bytes: `JSON.stringify({ additionalContext }) + "\n"` or `"{}\n"`).
  - `:385` `main();` -> `main().catch((error) => { ... })` per the Approach: one-line stderr diagnostic inside `try/catch`, fallback `"{}\n"` frame only when `!lifecycleFrameEmitted`, then `process.exitCode = 0`. No `process.exit()`.
- `tests/vibecompass-transports.test.mjs`:
  - `:1033-1057` `TODO: emits the required {} frame for valid non-object JSON stdin` -> drop the `TODO: ` prefix and the stale comment options object (it documents the pre-`42dda18` crash as live); extend the input matrix to exactly `["null", "1", "\"x\"", "[]", "{\"cwd":123}"]` across all four modes; per run assert `exitCode === 0`, `splitLines(result.stdout).length === 1`, `JSON.parse` of that line succeeds, and `result.stderr === ""`.
  - `:1059-1071` `keeps stdout free of malformed frames when non-object stdin crashes` -> retitle to describe current behavior (e.g. `keeps stdout free of malformed frames for non-object stdin`); assertions unchanged.

Read-only references (do not modify unless a genuine defect surfaces during build):
- `tests/helpers.mjs:513-535` — `runHookRunner` harness (raw-string payloads pass through verbatim, `:518`; hermetic AI-key defaults, `:529-530`); `:399-403` `splitLines`; `:431-499` `runNodeProcess` (spawned stdin/stdout/stderr capture, EPIPE-tolerant stdin close).
- `tests/vibecompass-transports.test.mjs:54-64` — `toolEnv` temp-workspace env contract for spawned hook cases.
- `tests/transports-and-sync.test.mjs:866-1265` — 20 `runHookRunner` sites asserting frame behavior against the same write sites; `:1265` already covers malformed-stdin coercion.
- `scripts/debrief-engine.mjs:91-109` (`loadPersistedState` swallows all errors), `:208-222` (`savePersistedState` swallows write errors), `:3317+` (`discoverCheapestEnabledModels` defensive) — the reason no external input can force `main()` to throw post-fix.
- `hooks/hooks.json:3-47` — the four lifecycle modes this contract protects.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/hook-runner.mjs` — Guard the payload cwd (`:109-114`): accept `payload.cwd` only when `typeof payload.cwd === "string"`, keeping the `ZCODE_PROJECT_DIR` → `CLAUDE_PROJECT_DIR` → `process.cwd()` fallback chain unchanged.
- [x] `scripts/hook-runner.mjs` — Add the `lifecycleFrameEmitted` flag + `emitLifecycleFrame` helper and route all 8 stdout write sites (`:136`, `:184`, `:207`, `:211`, `:254`, `:271`, `:378`, `:382`) through it, byte-identical output.
- [x] `scripts/hook-runner.mjs` — Replace `main();` (`:385`) with `main().catch(...)`: single-line stderr diagnostic (wrapped in its own `try/catch`), fallback `{}` frame only when `!lifecycleFrameEmitted`, `process.exitCode = 0`; never `process.exit()`.
- [x] `tests/vibecompass-transports.test.mjs` — Convert `:1033` (drop `TODO: ` prefix and stale comment; extend inputs to `null`, `1`, `"x"`, `[]`, `{"cwd":123}` x 4 modes; assert exit `0`, one parseable stdout line, empty stderr per run) and retitle `:1059` (assertions unchanged). Do not touch the `TODO:` tests at `:836`, `:971`, `:999`.
- [x] Run all verification checks and confirm zero regressions (full gate + version sync + grep/code-level invariants).

**Acceptance Criteria:**
- Given `{"cwd":123}` on stdin, when any of the four hook modes runs, then the process exits `0` with exactly one lifecycle JSON line on stdout and empty stderr — not exit `1` with an empty stdout and an `ERR_INVALID_ARG_TYPE` stack (the reproduced red baseline).
- Given `null`, `1`, `"x"`, or `[]` on stdin, when any of the four modes runs, then behavior is unchanged from the green baseline: exit `0`, exactly one JSON line, empty stderr.
- Given any error that escapes `main()` (throw or rejection), when the top-level catch runs, then stdout carries at most the already-emitted frame plus, if none was emitted, one `{}` line — never two lines, never diagnostics on stdout — stderr carries at most one diagnostic line, and the exit code stays `0`.
- Given the converted test, when `node --test tests/vibecompass-transports.test.mjs` runs, then `emits the required {} frame for valid non-object JSON stdin` passes with no `TODO:` prefix, exercising 20 spawned cases (5 inputs x 4 modes).
- Given the full suite, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs, then all tests pass (`0` fail; the 2 known win32 skips remain) and all 4 version locations stay synced to `0.4.0`.
- Given `scripts/hook-runner.mjs`, when inspected via grep, then `process.stdout.write` appears exactly once (inside `emitLifecycleFrame`), `main().catch(` appears exactly once, and no bare `main();` line remains.

## Verification

**Commands (to execute during the build step):**
- `node --test tests/vibecompass-transports.test.mjs` -> exit `0`; `36+` tests, `0` fail; the converted non-object-stdin test passes without `TODO:`; the three sibling `TODO:` tests at `:836`, `:971`, `:999` are untouched.
- `node --check scripts/hook-runner.mjs` -> exit `0`.
- `grep -n "process.stdout.write" scripts/hook-runner.mjs` -> exactly one match, inside `emitLifecycleFrame`.
- `grep -n "^main();" scripts/hook-runner.mjs` -> no matches (exit `1`); `grep -n "main().catch" scripts/hook-runner.mjs` -> exactly one match.
- Direct probe (mirrors the reproduced red baseline): for each mode in session-start user-prompt post-tool stop, `printf '{"cwd":123}' | ZCODE_PROJECT_DIR=<temp> node scripts/hook-runner.mjs <mode>` -> exit `0`, exactly one JSON line on stdout, empty stderr.
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; `581+` tests, `0` fail, `2` skipped, `0` todo; all 4 version locations synced to `0.4.0`.
