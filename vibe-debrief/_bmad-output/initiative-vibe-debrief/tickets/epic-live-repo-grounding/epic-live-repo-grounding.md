---
type: epic
title: Live repo grounding engine hardening & test suite
parent: initiative-vibe-debrief
covers: [FR-6, FR-7, FR-9, RULE-1, C2]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
companions:
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
after: [epic-test-suite]
refined: true
risk: high
---

# Live repo grounding engine hardening & test suite

## Description

Builds on Epic 1's node:test harness and temp-workspace fixtures plus the new `tests/live-repo-engine.test.mjs` suite (untracked in git as sliced and actively extended during the slicing session; last observed run 2026-11-29 23:05: `54` tests, `40` pass, `0` fail, `14` `TODO:`-annotated red tests each mapped to a code-review finding) to make `scripts/live-repo-engine.mjs` a trustworthy RULE-1 grounding layer: no shell-interpolated git execution, engine-side workspace containment, correct `--porcelain -z` rename/copy parsing, NUL-safe diff parsing with a `baseRef` option-injection guard, throw-free file reads with size/binary caps, bounded symlink-safe structure/timeline scans, and one working-tree blob-SHA semantics shared by the single-file and batch paths. Hands off the safe `runGit` + containment helpers and a green suite to Epics 9–12 and 14–15.

## Outcome

Every git/file read backing `Explain what just changed`, the freshness lock, and the Study Guide is injection-safe, path-contained, correctly parsed, and covered by an executable test suite — so the product can honor "Never lie about the code" (RULE-1).

## Requirements

1. **R1 (parent FR-6, RULE-1, C2)**: All git execution uses argument-vector spawns (`spawnSync`, the existing `runGitFull` pattern at `scripts/live-repo-engine.mjs:54-72`) with an explicit `maxBuffer`; no call site interpolates paths, refs, or `--since` values into a shell string (`runGit` at `:35-48` today), and command failures remain distinguishable from empty output.
2. **R2 (parent FR-6)**: `getGitStatus` parses `--porcelain=v1 -z` per git's real `XY to\0from` layout — new path first, the original-path chunk consumed rather than re-emitted as a phantom entry, copies and worktree-side ` R`/` C` handled, index-based chunk walking — and reports unborn-HEAD repos with their real branch name while distinguishing "not a git repo" from buffer overflow.
3. **R3 (parent FR-7, FR-8)**: `getGitDiff` never mixes `--numstat` and `--raw` lines in one parse, returns renames as one structured `{old,new}` entry with correct counts, parses NUL-safe/unquoted output for non-ASCII names, rejects or `--`-guards a leading-dash `baseRef` (e.g. `--output=<file>`), and defines behavior for repos with no commits.
4. **R4 (parent FR-10, C1)**: `readLiveFile`/`extractFileSymbols`/`scanImportGraph` never throw on directories, unreadable, binary, or oversized inputs (isFile guard, size cap, NUL-byte detection, per-file try/catch), resolve `./dir` imports to `dir/index.*` instead of the directory, and spawn no dead `hash-object --stdin` processes (`:202-204`, `:250`).
5. **R5 (parent FR-1, FR-10)**: `deriveRepoStructure`/`buildChangeTimeline` are bounded (entry caps, depth, commit cap), never follow symlink loops (lstat + visited guard), apply dot-directory skipping consistently with the file rules, and pass `--since` as a vector element.
6. **R6 (parent FR-5, FR-9)**: One working-tree blob-SHA semantics: `batchGetBlobShas` agrees with `getFileBlobSha` for tracked-unstaged and untracked files, parses `-z` output keyed by full paths (spaces, non-ASCII), and `detectFileChanges` keeps its documented `Record<relPath, string>` contract.
7. **R7 (parent RULE-1, C2)**: Engine-side containment: every path-taking export normalizes input to forward-slash workspace-relative form and rejects absolute, `..`-escaping, cross-drive, UNC, and leading-dash inputs instead of resolving them against disk.

## Constraints

- **C1, C2 (parent)**: Zero-dependency Node ESM (`node:*` only), pure with respect to stdio (no stdin reads, no stdout writes), explicit `workspaceRoot` parameters per the AD-2 module contract.
- Shell side effects only via `child_process.spawnSync` argument vectors scoped to `workspaceRoot` through `cwd`.
- **The full gate is RED at slice time and Story 1 must repair it before any other story's verify step can mean anything**: the tracked zero-dependency guard `imports only node: built-ins and relative modules from tests` (`tests/debrief-engine.test.mjs:2810-2828`) applies `/\bfrom\s+["']([^"']+)["']/g` to the raw source of every `tests/*.mjs`, so fixture STRING literals inside the untracked `tests/anti-rot-engine.test.mjs` (`import express from 'express'` at `:761`, `zod` at `:797`, `@acme/thing` at `:799`) fail the guard — verified by running `node --test "tests/*.test.mjs"` on 2026-11-29 (exit 1, 445 tests / 399 pass / 1 fail: `anti-rot-engine.test.mjs must not import external module express`, thrown at `:2820`). Story 1 scopes the guard to real import statements (or excludes fixture-string content) so the guard keeps its zero-dependency intent without matching string literals; the untracked engine suites are committed as this epic's red-test baseline in the same step. All other tracked assertions must stay green throughout.

## Done when

1. `node --test tests/live-repo-engine.test.mjs` exits `0` with zero `todo` markers left: every `TODO:`-annotated test (14 at last observation, including the staged-rename phantom-entry case) is converted to a passing assertion.
2. No git call site in `scripts/live-repo-engine.mjs` builds a shell string (grep acceptance: zero `execSync` with joined args); `maxBuffer` is explicit.
3. Containment tests prove `../`, absolute, cross-drive and leading-dash inputs are rejected by `getFileBlobSha`, `readLiveFile`, and `extractFileSymbols`, and a file named `sp ace & x.txt` hashes identically to `git hash-object -- 'sp ace & x.txt'`.
4. The full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green — including the zero-dependency guard, now scoped to real import statements so untracked-suite fixture strings (`express`/`zod`/`@acme/thing`) no longer trip it while a genuine external import in any `tests/*.mjs` still fails.

## Boundaries

- Belongs to siblings: freshness product layer (`epic-freshness-lock`), anti-rot engine fixes (`epic-anti-rot-hardening`), MCP tool validation (`epic-atlas-tool-validation`), UI consumers (`epic-change-inspector`, `epic-study-guide`).
- Not in scope: any UI work, any new MCP tool, freshness payload semantics (Epic 9), and Wave-2 user-facing features (PRD Deferred scope).

## References

- PRD — `_bmad-output/planning-artifacts/prd-vibecompass-v1.md`, `FR-6`–`FR-9`, `RULE-1`, `C1`–`C2`
- architecture — `tickets/plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-2`, `AD-7`, module contract `scripts/live-repo-engine.mjs`
- code-review findings 2026-11-29 — `scripts/live-repo-engine.mjs:35-48` (shell-join, high), `:150-157` (baseRef injection, high), `:185-208`/`:421-423` (containment, high), `:215-233`/`:265-281` (index-vs-worktree SHAs + `-z` parsing, high), `:83-103` (rename order + phantom entries, medium), `:150-172` (numstat/raw duplication, medium), `:196-208`/`:363-408`/`:610-612` (read/scan edge cases, medium), `:37-47`/`:56-62`/`:120-121` (maxBuffer/unborn/symlinks/caps, medium)

## Notes

- Risk reason (`high`): rewrites the execution and parsing foundation every v1 surface reads; two findings are injection-class (shell-join, `--output=` option injection).
- Baseline (ran 2026-11-29, twice — the suite is untracked and was being extended concurrently during slicing): first run `53` tests, `39` pass, `1` fail, `13` todo; final run 23:05 `54` tests, `40` pass, `0` fail, `14` todo. The interim failure output `[{"xy":"R ","relPath":"old.txt","origPath":"new.txt"},{"xy":"ol","relPath":".txt"},...]` reproduced the swapped-rename + phantom-entry finding exactly before the test was re-marked `TODO:` at line `187`. `git status --short tests/` shows `?? tests/live-repo-engine.test.mjs` (plus `?? tests/anti-rot-engine.test.mjs`, `?? tests/vibecompass-transports.test.mjs` → Epics 10/12); Story 1 commits the suite unchanged as the red baseline, re-verifying current todo line numbers at pull time (they shifted once already during slicing — stories cite test names as the stable reference).
- Gate state at slice time (ran `node --test "tests/*.test.mjs"` on 2026-11-29, Node `v26.12.1`): exit `1` — `445` tests, `399` pass, `1` fail, `45` todo. The counted fail is the tracked zero-dependency guard (`tests/debrief-engine.test.mjs:2810`) tripping on anti-rot fixture strings (see Constraints); the todo detail block also lists `tests/anti-rot-engine.test.mjs:165` (the `ensureDir` Windows finding, Epic 10 Story 1). The "283 green" baseline claimed by plan-arch no longer holds while the untracked suites sit in `tests/` — Story 1's guard fix restores a green gate.
- Node-version caveat: slice-time baselines were observed on Node `v26.12.1`; AGENTS.md targets Node 20+ and CI runs Node 22. Epic 18 Story 2 re-runs the full gate on the CI Node version and records both results.
- Decision: 2026-11-29 — Story order puts the safe-execution + containment tracer (8.1) first because every other story's fixes route through `runGit`/path resolution; parsing stories (8.2–8.6) then convert their annotated todo tests independently.
- Waits on epic-test-suite because: needs the spawned-process harness, `createTempWorkspace` git fixtures (`tests/live-repo-engine.test.mjs:52-92` already builds on them), and the recorded verification gate.
- Layer files: `scripts/live-repo-engine.mjs`, `tests/live-repo-engine.test.mjs`.
