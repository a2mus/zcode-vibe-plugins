---
title: 'Drive-aware workspace containment in post-tool'
type: fix
ticket: 2
story: '11.2'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
covers: [R2]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/epic-attribution-ledger.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-attribution-ledger/tickets/plan-11.1-guaranteed-frame-guarded-stdin-top-level-catch.md'
  - 'scripts/live-repo-engine.mjs'
  - 'scripts/hook-runner.mjs'
  - 'tests/live-repo-engine.test.mjs'
  - 'tests/vibecompass-transports.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
  - 'tests/helpers.mjs'
warnings:
  - 'Baseline reconciliation against HEAD 0b34f64 + uncommitted working-tree Story 11.1 edits: when Story 11.2 was sliced (2026-11-29), scripts/hook-runner.mjs had two separate `!rel.startsWith("..")` checks (old :213-217 and :236-238). Commit 42dda18 (2026-11-30) partially replaced them with a local lexical helper `toWorkspaceRel` (scripts/hook-runner.mjs:22-28) feeding both post-tool sites (:232-233 and :250-262). As a result, `..weird.mjs` and win32 drive-absolute cross-drive `C:\Windows\win.ini` from a D: workspace are already handled lexically, and `tests/vibecompass-transports.test.mjs:999` (`TODO: tracks a legitimate in-workspace file whose name starts with two dots`, ticket cites :990) currently passes while still carrying its `TODO:` prefix, stale review comment, and missing ledger assertion.'
  - 'Six live Story 11.2 defects remain and were empirically reproduced this session against scripts/hook-runner.mjs: (1) `toWorkspaceRel` (:23-28) duplicates lexical containment instead of reusing Epic 8.1 `resolveWorkspacePath` (scripts/live-repo-engine.mjs:103-144), violating R2 and epic-attribution-ledger.md:29,:61; (2) drive-relative paths on the workspace drive (`C:drive-relative.txt` when workspace is on `C:`) bypass `isAbsolute(rel)` and enter `recentTouchedFiles` as `"drive-relative.txt"` (reproduced via spawned hook); (3) escaping symlinks (`workspace/escape-link.mjs -> ../outside/secret.mjs`) enter `recentTouchedFiles` because `toWorkspaceRel` does no `realpathSync` check, diverging from `getFileBlobSha` / `resolveWorkspacePath` (reproduced via spawned hook); (4) NUL-byte paths (`"src/bad\0null.mjs"`) and leading-dash paths (`"-dash.txt"`) enter `recentTouchedFiles` while `resolveWorkspacePath` refuses them (reproduced via spawned hook); (5) on POSIX (Linux/macOS CI), `toWorkspaceRel` accepts Windows cross-drive paths (`"C:\\Windows\\win.ini"`, `"C:/Windows/win.ini"`), backslash UNC (`"\\\\server\\share\\file.txt"`), and backslash traversal (`"a\\..\\..\\outside.txt"`) — emitting `"C:/Windows/win.ini"`, `"//server/share/file.txt"`, and `"a/../../outside.txt"` into `recentTouchedFiles` (reproduced via `path.posix` probe); (6) there is zero test coverage for cross-drive rejection (including a win32 `D:` workspace with `C:\Windows\win.ini`), drive-relative rejection, UNC rejection, backslash traversal, symlink escape rejection, or `..foo.txt` attribution ledger entries.'
  - 'Why `resolveWorkspacePath` needs an opt-in `{ allowAbsolute: true }` option rather than changing its default: Epic 8.1 (`tests/live-repo-engine.test.mjs:801-805,:823`) explicitly mandates that 2-argument `resolveWorkspacePath(workspaceRoot, relPath)` refuses absolute paths (MCP callers pass relative paths). By contrast, ZCode/Claude `PostToolUse` hook payloads send absolute `tool_input.file_path` values (e.g. `D:\repo\src\app.mjs` or `/tmp/ws/src/app.mjs`) as well as relative paths. Adding `options = {}` with `{ allowAbsolute = false }` preserves 100% backwards compatibility for all existing callers while letting `scripts/hook-runner.mjs` call `resolveWorkspacePath(workspaceRoot, fileCandidate, { allowAbsolute: true })` directly with zero duplicated containment logic.'
  - 'Temp-workspace drive note on win32: `tests/helpers.mjs` creates disposable workspaces under `os.tmpdir()`, which on this machine is on `C:` while `REPO_ROOT` is on `D:`. Passing `"C:\\Windows\\win.ini"` against a `C:` temp workspace only tests same-drive parent traversal (`..\\..\\..\\Windows\\win.ini`), NOT cross-drive! The spawned-hook test MUST target a drive different from `workspace.root[0]` (e.g. `otherDrive = wsDrive === "C" ? "D" : "C"` plus a real existing file on `REPO_ROOT` when `REPO_ROOT[0] !== wsDrive`), AND the unit test of `resolveWorkspacePath(..., { allowAbsolute: true })` MUST directly test `"D:\\workspace"` against `"C:\\Windows\\win.ini"` and `"C:/Windows/win.ini"` without creating temp directories outside `os.tmpdir()`.'
  - 'The working tree carries uncommitted Epic 10 edits (`scripts/anti-rot-engine.mjs`, `tests/anti-rot-engine.test.mjs`) and Story 11.1 edits (`scripts/hook-runner.mjs`, `tests/vibecompass-transports.test.mjs`). The full gate is GREEN (581 tests, 579 pass, 0 fail, 2 skipped, 0 todo). Story 11.2 does NOT touch `scripts/anti-rot-engine.mjs` or `tests/anti-rot-engine.test.mjs`; do not revert or modify those unrelated edits.'
deferred:
  - 'Story 11.3 (R3): ledger integrity (validated entries, latest-match classifyEdit, 500 cap), converts `attributes an Edit whose path contains a space` (tests/vibecompass-transports.test.mjs:971) and `uses the newest matching ledger entry and honors the timestamp argument` (tests/anti-rot-engine.test.mjs).'
  - 'Story 11.4 (R4): exit_code-first Bash classification, consistent `tool_input` alias handling (ignoring notebook paths), and Bash-write boundary documentation; converts `reads every documented tool_input alias before skipping the ledger` (tests/vibecompass-transports.test.mjs:836).'
  - 'Unifying `normalizePathKey` in `scripts/anti-rot-engine.mjs:273-302` onto `resolveWorkspacePath(..., { allowAbsolute: true })` is out of scope for Story 11.2 to avoid colliding with uncommitted Epic 10 edits.'
---

<intent-contract>

## Intent

**Problem:** Story 11.2 (`R2`, parent `C2` & `RULE-1`) hardens workspace containment in the `post-tool` branch of `scripts/hook-runner.mjs` so every candidate path entering `recentTouchedFiles` and the Hook-Window Attribution Ledger (`getFileBlobSha` → `recordAttribution`) is validated through Epic 8.1's shared containment helper (`resolveWorkspacePath` in `scripts/live-repo-engine.mjs:103-144`) rather than a duplicate lexical check.

At the current baseline (HEAD `0b34f64` + uncommitted Story 11.1 edits), `scripts/hook-runner.mjs:22-28` carries a standalone `toWorkspaceRel(workspaceRoot, candidate)` helper that only checks `!rel || isAbsolute(rel) || /^\.\.(?:[\\/]|$)/.test(rel)`. That leaves six concrete defects:
1. **No reuse of Epic 8.1's shared helper:** `scripts/hook-runner.mjs` duplicates path logic (`isAbsolute`, `relative`, `resolve`) instead of delegating to `resolveWorkspacePath` (`scripts/live-repo-engine.mjs:103-144`).
2. **Drive-relative paths leak on Windows:** when `workspaceRoot` is on `C:` (or `D:`) and the hook runs with `cwd: workspaceRoot`, a drive-relative candidate like `"C:drive-relative.txt"` resolves against that drive's CWD inside `workspaceRoot`, returning `rel = "drive-relative.txt"` and entering `recentTouchedFiles` (reproduced this session).
3. **Escaping symlinks leak into `recentTouchedFiles`:** a symlink inside the workspace targeting an external file (`workspace/escape-link.mjs -> ../outside/secret.mjs`) passes lexical `toWorkspaceRel` and enters `recentTouchedFiles`, while `getFileBlobSha` (via `resolveWorkspacePath`'s `realpathSync` check) refuses it (reproduced this session). Conversely, on symlinked workspace roots (e.g. macOS `/var` → `/private/var`), a realpath-spelled absolute candidate can look like a lexical escape unless retried against `realpathSync(workspaceRoot)`.
4. **NUL bytes and leading-dash paths leak into `recentTouchedFiles`:** `"src/bad\0null.mjs"` and `"-dash.txt"` (or `join(workspaceRoot, "-dash.txt")`) pass `toWorkspaceRel` into `recentTouchedFiles` while `resolveWorkspacePath` / `getFileBlobSha` refuse them (reproduced this session).
5. **POSIX/CI misses Windows drive, UNC, and backslash-traversal inputs:** on POSIX (`ubuntu-latest`), `toWorkspaceRel` accepts `"C:\\Windows\\win.ini"`, `"C:/Windows/win.ini"`, `"\\\\server\\share\\file.txt"`, and `"a\\..\\..\\outside.txt"`, normalizing them into `"C:/Windows/win.ini"`, `"//server/share/file.txt"`, and `"a/../../outside.txt"` inside `recentTouchedFiles` (reproduced via `path.posix` probe).
6. **Story test is still a `TODO:` with missing cross-drive/UNC/symlink/ledger assertions:** `tests/vibecompass-transports.test.mjs:999` still carries `TODO: tracks a legitimate in-workspace file whose name starts with two dots` with a stale pre-`42dda18` comment and asserts only `recentTouchedFiles` (not the attribution ledger), and no test covers cross-drive rejection on `win32`, drive-relative rejection, UNC rejection, backslash traversal, symlink escape rejection, or `resolveWorkspacePath(..., { allowAbsolute: true })`.

**Approach:**
1. **Extend Epic 8.1's shared `resolveWorkspacePath` in `scripts/live-repo-engine.mjs:92-144` with an opt-in `{ allowAbsolute = false }` option (default `false`):**
   - Extract two tiny internal helpers right beside `resolveWorkspacePath`:
     - `getCachedRealpathRoot(root)` — reuses the existing `realpathRootCache` (`Map`, capped at 64 entries) so both the symlinked-root retry and the symlink-containment check share one cached lookup.
     - `isEscapingRel(rel)` — `return !rel || isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || /^\.\.(?:[\\/]|$)/.test(rel);`.
   - Keep default 2-argument `resolveWorkspacePath(workspaceRoot, relPath)` 100% backwards-compatible (`allowAbsolute = false` refuses all absolute paths, drive-letter paths, leading slashes, leading dashes, NUL bytes, `..` escapes, and escaping symlinks).
   - Guard NUL bytes in both `workspaceRoot` and `relPath`.
   - Unconditionally refuse on **every** platform (even when `allowAbsolute: true`):
     - Windows drive-relative paths (`/^[a-zA-Z]:(?![\\/])/` — e.g. `"C:win.ini"`, `"D:foo.txt"`), because they depend on hidden per-drive CWD state on Windows and are foreign strings on POSIX.
     - UNC / network-share / extended-device prefixes (`/^(?:\\\\|\/\/)/` — e.g. `"\\\\server\\share\\file.txt"`, `"//server/share/file.txt"`, `"\\\\?\\C:\\Windows\\win.ini"`).
   - When `allowAbsolute: true`:
     - Classify platform-appropriate absolute inputs without relying on `process.cwd()`'s drive on Windows:
       - On `win32`: refuse drive-less leading-slash/backslash inputs (`relPath.startsWith("/") || relPath.startsWith("\\")`, such as `"/etc/passwd"` or `"\\Windows\\win.ini"`); treat drive-qualified paths (`/^[a-zA-Z]:[\\/]/`) as absolute.
       - On POSIX (`process.platform !== "win32"`): refuse foreign Windows drive-qualified paths (`/^[a-zA-Z]:[\\/]/`) and leading-backslash paths (`relPath.startsWith("\\")`); treat leading-`/` paths (non-UNC) as absolute.
     - For an accepted absolute input: compute `abs = resolve(relPath)` and `rel = relative(root, abs)`. If `isEscapingRel(rel)`, retry once against `realRoot = getCachedRealpathRoot(root)` when `realRoot && realRoot !== root` (handles symlinked workspace roots such as macOS `/var` → `/private/var`). If still `isEscapingRel(rel)` (including cross-drive results like `"C:\\Windows\\win.ini"` from a `D:` workspace, workspace root itself `""`, or `..`-escaping paths), return `null`.
     - For a relative input: refuse leading `-`, convert `\` → `/` BEFORE `resolve(root, candidate)` (so `"..\\outside.txt"` and `"a\\..\\..\\outside.txt"` collapse and are refused identically on POSIX and win32 while `"..foo.txt"` and `"src\\..bar.mjs"` stay accepted), and check `isEscapingRel(rel)`.
   - Run the existing symlink-safe `realpathSync(abs)` containment check against `getCachedRealpathRoot(root)` (missing paths keep lexical resolution via the existing `catch`), normalize `rel` to forward slashes (`rel.replace(/\\/g, "/")`), refuse `normalized.startsWith("-")`, and return `{ rel: normalized, abs: finalAbs }`.
2. **Replace `toWorkspaceRel` in `scripts/hook-runner.mjs` with the shared helper:**
   - Import `resolveWorkspacePath` alongside `getFileBlobSha` from `./live-repo-engine.mjs` (`scripts/hook-runner.mjs:19`).
   - Drop unused `isAbsolute` and `relative` from the `node:path` import (`scripts/hook-runner.mjs:2` keeps only `resolve`).
   - Delete the duplicate `toWorkspaceRel` function (`scripts/hook-runner.mjs:22-28`).
   - In the `post-tool` branch (`scripts/hook-runner.mjs:232`), compute `const fileRel = resolveWorkspacePath(workspaceRoot, fileCandidate, { allowAbsolute: true })?.rel || null;` so **both** post-tool sites (`touched.add(fileRel)` at `:233` and `getFileBlobSha` / `recordAttribution` at `:250-262`) consume the exact same contained, forward-slash-normalized workspace-relative path.
3. **Convert Story 11.2's `TODO:` test and add comprehensive containment coverage:**
   - In `tests/vibecompass-transports.test.mjs`:
     - Convert `:999` (`TODO: tracks a legitimate in-workspace file whose name starts with two dots` → drop `TODO: ` prefix and stale comment; verify both `"..weird.mjs"` and `"..foo.txt"` — absolute and relative — plus nested `"src/..bar.mjs"` enter `recentTouchedFiles` AND, when git is available, land validated entries in `.zcode/vibe-debrief-index.json`'s `attributionLedger`).
     - Add spawned `post-tool` containment tests covering:
       - Cross-drive rejection on `win32` (both synthetic `${otherDrive}:\\Windows\\win.ini` / `${otherDrive}:/Windows/win.ini` AND a real existing file on `REPO_ROOT` when `REPO_ROOT` is on a different drive from `workspace.root`), plus drive-relative (`${wsDrive}:drive-relative.txt`, `${otherDrive}:win.ini`), UNC (`\\\\server\\share\\file.txt`, `//server/share/file.txt`), relative escapes (`../outside.txt`, `..\\outside.txt`, `a\\..\\..\\outside.txt`, `..`), workspace root itself (`.` and `workspace.root`), POSIX absolute escape (`/etc/passwd`), NUL byte (`"src/a.mjs\0bad"`), and leading-dash (`"-dash.txt"`, `join(workspace.root, "-dash.txt")`): every case emits `["{}"]`, exits `0`, leaves `recentTouchedFiles` empty `[]`, and writes no `.zcode/vibe-debrief-index.json`.
       - Symlink escape rejection: an in-workspace symlink targeting an outside file (skipped gracefully only if the OS refuses `symlinkSync` without privilege, e.g. `EPERM`/`EACCES`) leaves both `recentTouchedFiles` and the attribution ledger empty while emitting `["{}"]` with exit `0`.
   - In `tests/live-repo-engine.test.mjs`:
     - Add unit tests for `resolveWorkspacePath(workspaceRoot, candidate, { allowAbsolute: true })`:
       - Literal win32 cross-drive check: `resolveWorkspacePath("D:\\workspace", "C:\\Windows\\win.ini", { allowAbsolute: true }) === null` and `"C:/Windows/win.ini"` → `null` (holds on both win32 and POSIX; plus on win32, `"D:\\workspace\\..foo.txt"` → `{ rel: "..foo.txt", ... }` and `"d:/workspace/src/..bar.mjs"` → `{ rel: "src/..bar.mjs", ... }` and `"D:\\workspace-other\\secret.txt"` → `null`).
       - Default 2-arg `resolveWorkspacePath(workspace.root, join(workspace.root, "src", "a.mjs"))` still returns `null` (proves zero regression to Epic 8.1's relative-only default contract).
       - Absolute-inside-workspace acceptance (`join(workspace.root, "..foo.txt")`, `join(workspace.root, "src", "app.mjs")`), drive-relative/UNC/backslash-traversal/NUL/leading-dash/root-self/symlink-escape rejection, and POSIX fixture parity.

## Boundaries & Constraints

**Always:**
- Zero external dependencies (`node:*` built-ins only; never add `package.json` or `node_modules`).
- Keep `scripts/live-repo-engine.mjs` pure with respect to stdio (no `stdin`/`stdout`/`stderr` access, no `process.cwd()`).
- Keep 2-argument `resolveWorkspacePath(workspaceRoot, relPath)` (without `{ allowAbsolute: true }`) 100% backwards-compatible with Epic 8.1 — absolute paths MUST continue returning `null` by default.
- Route BOTH post-tool consumption sites in `scripts/hook-runner.mjs` (`recentTouchedFiles` and `getFileBlobSha`/`recordAttribution`) through `resolveWorkspacePath(workspaceRoot, fileCandidate, { allowAbsolute: true })`, with zero duplicated containment logic left in `scripts/hook-runner.mjs`.
- Normalize all accepted paths to forward slashes (`/`).
- Preserve Story 11.1's `emitLifecycleFrame` single-frame guarantee, `cwd` string guard, and top-level `main().catch(...)` untouched.
- Keep all test fixtures strictly inside `os.tmpdir()` via `tests/helpers.mjs` — never create temp directories in `REPO_ROOT`, parent directories, or drive roots.

**Never:**
- Never touch `scripts/anti-rot-engine.mjs` or `tests/anti-rot-engine.test.mjs` (contains uncommitted Epic 10 edits and Story 11.3's ledger work).
- Never modify `tool_input` alias extraction (`scripts/hook-runner.mjs:228-231`), Bash `exit_code`/output classification (`:235-242`), or the `recordAttribution` call contract — those belong to Stories 11.3 and 11.4.
- Never touch the sibling `TODO:` tests belonging to Stories 11.3 and 11.4 (`tests/vibecompass-transports.test.mjs:836` and `:971`).
- Never relax leading-dash, NUL-byte, UNC, drive-relative, or symlink containment checks in `resolveWorkspacePath`.
- Never mark ticket `11.2` done in `tickets.toml` during planning; only after build and verification succeed.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Cross-drive target from `D:` workspace (win32) | `workspaceRoot = "D:\\workspace"`, `candidate = "C:\\Windows\\win.ini"` or `"C:/Windows/win.ini"` or `"c:\\Windows\\win.ini"` | `resolveWorkspacePath(..., { allowAbsolute: true })` returns `null`; in spawned `post-tool`, `recentTouchedFiles === []`, no index file written, stdout `["{}"]`, exit `0` | Rejected before any disk/git probe |
| Cross-drive real file from `tmpdir()` workspace (win32) | `workspace.root` on `C:`, `candidate = "D:\\Windows\\win.ini"` and `join(REPO_ROOT, "scripts", "hook-runner.mjs")` (on `D:`) | Both return `null`; `recentTouchedFiles === []`; no `.zcode/vibe-debrief-index.json`; stdout `["{}"]`; exit `0` | Never reaches `getFileBlobSha` or `recordAttribution` |
| Drive-relative path (same or other drive) | `"C:drive-relative.txt"`, `"D:foo.txt"`, `"C:win.ini"` on win32 or POSIX | Unconditionally refused (`null`) on every platform; never enters `recentTouchedFiles` or ledger | Refused by `/^[a-zA-Z]:(?![\\/])/` before `resolve()` |
| UNC / extended-length paths | `"\\\\server\\share\\file.txt"`, `"//server/share/file.txt"`, `"\\\\?\\C:\\Windows\\win.ini"` | Unconditionally refused (`null`) on win32 and POSIX | Refused by `/^(?:\\\\|\/\/)/` before `resolve()` |
| Windows drive paths on POSIX | `"C:\\Windows\\win.ini"`, `"C:/Windows/win.ini"`, `"\\Windows\\win.ini"` when `process.platform !== "win32"` | Refused (`null`); never treated as relative filenames on Linux/macOS CI | Platform guard refuses before `resolve()` |
| Drive-less leading slash on win32 | `"/etc/passwd"`, `"\\Windows\\win.ini"` when `process.platform === "win32"` | Refused (`null`) without depending on `process.cwd()`'s drive | Platform guard refuses before `resolve()` |
| In-workspace `..`-prefixed filenames (relative & absolute) | `"..foo.txt"`, `"..weird.mjs"`, `"src/..bar.mjs"`, `join(workspace.root, "..foo.txt")`, `join(workspace.root, "src", "..bar.mjs")` | Accepted as `"..foo.txt"`, `"..weird.mjs"`, `"src/..bar.mjs"` in BOTH `recentTouchedFiles` and `attributionLedger` (with valid 40-hex `blobSha` when git is available) | Normalized to forward slashes |
| Parent traversal (`..`) variants | `".."`, `"../outside.txt"`, `"..\\outside.txt"`, `"a/../../outside.txt"`, `"a\\..\\..\\outside.txt"`, `join(workspace.root, "..", "outside.txt")` | Refused (`null`) identically on win32 and POSIX; `recentTouchedFiles === []`, no ledger entry | Relative `\` → `/` conversion before `resolve()` closes POSIX bypass |
| Prefix-sibling directory | `workspaceRoot = "D:\\ws"`, `candidate = "D:\\ws-other\\secret.txt"` (or `/tmp/ws` vs `/tmp/ws-other/secret.txt`) | `relative` starts with `..` → refused (`null`) | Caught by `isEscapingRel` |
| Workspace root itself | `candidate = "."` or `workspace.root` or `workspace.root + sep` | `relative` is `""` → refused (`null`) | Caught by `!rel` |
| Escaping symlink inside workspace | `workspace/escape-link.mjs` → `../outside/secret.mjs` | Lexical check sees `"escape-link.mjs"`, `realpathSync` resolves outside `realRoot` → refused (`null`); enters neither `recentTouchedFiles` nor ledger | Caught by `realpathSync` check |
| Symlinked workspace root (e.g. macOS `/var` → `/private/var`) | `workspaceRoot` via symlink, `candidate` via realpath inside same workspace | Lexical `relative(root, abs)` escapes; single retry against `getCachedRealpathRoot(root)` recovers canonical `rel` | Graceful fallback on `realpathSync` errors |
| NUL bytes & leading-dash paths | `"src/bad\0null.mjs"`, `"-dash.txt"`, `"./-dash.txt"`, `join(workspace.root, "-dash.txt")` | Refused (`null`); enters neither `recentTouchedFiles` nor ledger | Matches Epic 8.1 contract |
| Case-insensitive drive/folder on win32 | `workspaceRoot = "D:\\ws"`, `candidate = "d:/ws/src/a.mjs"` | `path.win32.relative` returns `"src\\a.mjs"` → `{ rel: "src/a.mjs", abs }` | Handled natively by `path.win32` |
| Default 2-arg `resolveWorkspacePath` | `resolveWorkspacePath(workspace.root, join(workspace.root, "src", "a.mjs"))` (no options) | Still returns `null` (relative-only default preserved) | Zero regression to Epic 8.1 tests |
| Non-string / empty inputs | `""`, `null`, `undefined`, `123`, `{}` for `workspaceRoot` or `candidate` | Returns `null` without throwing | Early type guard |

</intent-contract>

## Code Map

Baseline observed 2026-12-01 on the working tree at HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1` (with uncommitted Story 11.1 edits in `scripts/hook-runner.mjs` / `tests/vibecompass-transports.test.mjs` and uncommitted Epic 10 edits in `scripts/anti-rot-engine.mjs` / `tests/anti-rot-engine.test.mjs`):
- `node --test "tests/*.test.mjs"` → exit `0`; `581` tests across `84` suites: `579` pass, `0` fail, `2` skipped (win32 control-char filename skips), `0` todo; duration ~33.9s.
- `node scripts/check-version-sync.mjs` → exit `0`; all 4 version locations synced to `0.4.0`.
- Live spawned-hook reproduction against `scripts/hook-runner.mjs` in a disposable temp workspace (`C:\Users\...\vibe-11-2-probe-*`):
  - `recentTouchedFiles` accepted `['drive-relative.txt', '-dash.txt', 'src/bad\x00null.mjs', 'escape-link.mjs']` while `indexExists: false` — proving drive-relative leak, leading-dash/NUL leak, and symlink-escape divergence between `toWorkspaceRel` and `resolveWorkspacePath`.
- `path.posix` probe against `toWorkspaceRel`'s logic confirmed POSIX accepts `"C:\\Windows\\win.ini"`, `"C:/Windows/win.ini"`, `"\\\\server\\share\\file.txt"`, and `"a\\..\\..\\outside.txt"`.

Files to modify during build:
- `scripts/live-repo-engine.mjs`:
  - `:92-144` — update `resolveWorkspacePath(workspaceRoot, relPath, options = {})` (plus small internal `getCachedRealpathRoot` and `isEscapingRel` helpers) per the Approach: default `allowAbsolute = false` keeps 2-arg behavior identical; `allowAbsolute: true` accepts absolute paths strictly inside `workspaceRoot` (with symlinked-root realpath retry), refuses cross-drive, drive-relative, UNC, foreign-platform drive/slash, NUL bytes, leading-dash, workspace-root-self, `..`-escaping (both `/` and `\` on all platforms), and escaping symlinks, and normalizes `rel` to forward slashes.
- `scripts/hook-runner.mjs`:
  - `:2` — drop unused `isAbsolute` and `relative` imports; keep `import { resolve } from "node:path";`.
  - `:19` — import `resolveWorkspacePath` alongside `getFileBlobSha` from `./live-repo-engine.mjs`.
  - `:22-28` — delete the duplicate `toWorkspaceRel` helper.
  - `:232` — replace `toWorkspaceRel(workspaceRoot, fileCandidate)` with `resolveWorkspacePath(workspaceRoot, fileCandidate, { allowAbsolute: true })?.rel || null;` so both `touched.add(fileRel)` (`:233`) and the attribution ledger block (`:250-262`) consume the shared helper's output.
- `tests/live-repo-engine.test.mjs`:
  - Around `:830-861` (adjacent to existing `resolveWorkspacePath` containment tests) — add focused unit tests for `resolveWorkspacePath(..., { allowAbsolute: true })` covering win32 `D:\workspace` vs `C:\Windows\win.ini` / `C:/Windows/win.ini`, win32 in-workspace `D:\workspace\..foo.txt` & case-insensitive `d:/workspace/src/..bar.mjs` & sibling `D:\workspace-other\secret.txt`, drive-relative/UNC/backslash-traversal/NUL/leading-dash/root-self/symlink-escape rejection, POSIX fixture acceptance, and 2-arg default rejection of absolute paths.
- `tests/vibecompass-transports.test.mjs`:
  - `:999-1020` — convert `TODO: tracks a legitimate in-workspace file whose name starts with two dots`: remove `TODO: ` prefix and stale review comment, assert both `..weird.mjs` and `..foo.txt` (absolute and relative) plus nested `src/..bar.mjs` appear in `recentTouchedFiles` AND (when git is available) in `.zcode/vibe-debrief-index.json`'s `attributionLedger` with valid `HEX_SHA`.
  - Directly after `:1020` (inside `describe("PostToolUse attribution ledger", ...)`) — add spawned `post-tool` containment tests:
    - Cross-drive (dynamically choosing the drive opposite `workspace.root[0]` on `win32`, plus a real existing file on `REPO_ROOT` when `REPO_ROOT` is on another drive), drive-relative (`${wsDrive}:drive-relative.txt`, `${otherDrive}:win.ini`), UNC (`\\\\server\\share\\file.txt`, `//server/share/file.txt`), relative escapes (`../outside.txt`, `..\\outside.txt`, `a\\..\\..\\outside.txt`, `..`), workspace root itself (`.`, `workspace.root`), POSIX absolute escape (`/etc/passwd`), NUL byte, and leading-dash (`-dash.txt`, `join(workspace.root, "-dash.txt")`) — all emit `["{}"]`, exit `0`, leave `recentTouchedFiles: []`, and create no ledger file.
    - Escaping symlink inside workspace (`escape-link.mjs -> outside/secret.mjs`, skipped only if `symlinkSync` throws `EPERM`/`EACCES`) — emits `["{}"]`, exits `0`, leaves `recentTouchedFiles: []`, and creates no ledger file.

Read-only references (do not modify):
- `scripts/live-repo-engine.mjs:376-381` (`getFileBlobSha` already calls 2-arg `resolveWorkspacePath` with `fileRel`).
- `scripts/hook-runner.mjs:30-46,113-125,399-410` (Story 11.1 guarded stdin, cwd string guard, `emitLifecycleFrame`, top-level catch — must stay intact).
- `tests/vibecompass-transports.test.mjs:836` (Story 11.4 `TODO:`), `:971` (Story 11.3 `TODO:`), `:891-909` (existing outside-workspace edit test — stays green).
- `tests/transports-and-sync.test.mjs:1072-1120` (existing `post-tool` edit & Bash tests — stay green).
- `tests/helpers.mjs:513-535` (`runHookRunner`), `:10` (`REPO_ROOT`).

## Tasks & Acceptance

**Execution:**
- [x] `scripts/live-repo-engine.mjs` — Extend `resolveWorkspacePath(workspaceRoot, relPath, options = {})` (`:92-144`) with opt-in `{ allowAbsolute = false }`, shared `getCachedRealpathRoot` and `isEscapingRel` helpers, unconditional drive-relative & UNC rejection, platform-pure absolute handling, cross-platform relative `\` → `/` normalization, and existing `realpathSync` symlink containment. Keep default 2-arg behavior 100% backwards-compatible.
- [x] `scripts/hook-runner.mjs` — Import `resolveWorkspacePath` from `./live-repo-engine.mjs`, remove unused `isAbsolute`/`relative` imports (`:2`), delete duplicate `toWorkspaceRel` (`:22-28`), and route post-tool containment (`:232`) through `resolveWorkspacePath(workspaceRoot, fileCandidate, { allowAbsolute: true })?.rel || null` for both `recentTouchedFiles` and the attribution ledger.
- [x] `tests/live-repo-engine.test.mjs` — Add unit tests for `resolveWorkspacePath(..., { allowAbsolute: true })` covering win32 `D:\workspace` vs `C:\Windows\win.ini` / `C:/Windows\win.ini`, `..foo.txt` (relative & absolute), drive-relative, UNC, backslash traversal, prefix-sibling, root-self, NUL byte, leading-dash, symlink escape, POSIX fixture parity, and 2-arg default refusal of absolute paths.
- [x] `tests/vibecompass-transports.test.mjs` — Convert `:999` (`tracks a legitimate in-workspace file whose name starts with two dots`, dropping `TODO: ` and asserting both `recentTouchedFiles` and the attribution ledger for `..weird.mjs`, `..foo.txt`, and `src/..bar.mjs`), and add spawned `post-tool` tests for cross-drive, drive-relative, UNC, `../outside.txt` / `..\outside.txt` / `a\..\..\outside.txt`, root-self, NUL byte, leading-dash, and escaping symlink rejection. Leave `:836` and `:971` `TODO:` tests untouched.
- [x] Run full verification gate (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`), syntax checks, and grep invariants; confirm zero regressions.

**Build outcome (2026-12-01, HEAD 0b34f64 + working tree):** all five execution items done. Verification evidence: `node --check` on the four edited files → exit 0; `node --test tests/live-repo-engine.test.mjs tests/vibecompass-transports.test.mjs` → 155 tests, 153 pass, 0 fail, 2 pre-existing win32 skips; grep invariants (`resolveWorkspacePath` import+call site present, no `toWorkspaceRel` / `startsWith("..")` / bare `relative(` in `scripts/hook-runner.mjs`) hold; full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → 587 tests, 585 pass, 0 fail, 2 skipped, 0 todo, all 4 version locations synced to 0.4.0. The symlink-escape spawned test ran (not skipped) on this win32 host.

**Acceptance Criteria:**
- Given a `D:` workspace on `win32` and a cross-drive candidate (`C:\Windows\win.ini` or `C:/Windows/win.ini`), or any spawned `post-tool` workspace and an opposite-drive candidate (including a real existing file on the opposite drive), when containment runs, then the candidate is rejected (`null`), never enters `recentTouchedFiles`, never reaches `getFileBlobSha`, and never writes an entry to `.zcode/vibe-debrief-index.json`.
- Given an in-workspace file whose name starts with two dots (`..foo.txt`, `..weird.mjs`, `src/..bar.mjs`), supplied as either an absolute or relative path, when `post-tool` runs, then it is accepted with forward-slash normalization into `recentTouchedFiles` AND (when git is available) recorded in `attributionLedger` with a valid 40-hex `blobSha`.
- Given `../outside.txt`, `..\outside.txt`, `a\..\..\outside.txt`, `..`, `.`, drive-relative (`C:win.ini`, `D:foo.txt`), UNC (`\\server\share\file.txt`, `//server/share/file.txt`), escaping symlinks, NUL-byte paths, or leading-dash paths, when `post-tool` or `resolveWorkspacePath(..., { allowAbsolute: true })` runs on win32 or POSIX, then every one is rejected (`null`), `post-tool` emits `["{}"]` with exit `0`, and neither `recentTouchedFiles` nor the ledger records it.
- Given POSIX fixtures and 2-argument `resolveWorkspacePath(workspaceRoot, relPath)` callers, when the full test suite runs, then all existing Epic 8.1, Epic 10, and transport tests stay green with zero behavior regressions.
- Given `scripts/hook-runner.mjs`, when inspected via grep, then `resolveWorkspacePath` is imported from `./live-repo-engine.mjs`, `toWorkspaceRel` does not exist, and neither `relative(` nor `startsWith("..")` appears anywhere in `scripts/hook-runner.mjs`.

## Verification

**Commands (to execute during the build step):**
- `node --check scripts/live-repo-engine.mjs scripts/hook-runner.mjs` → exit `0`.
- `node --test tests/live-repo-engine.test.mjs tests/vibecompass-transports.test.mjs` → exit `0`; `0` fail; `tracks a legitimate in-workspace file whose name starts with two dots` passes without `TODO: `; new cross-drive, drive-relative, UNC, `../outside.txt`, symlink-escape, and `allowAbsolute` cases all pass; sibling `TODO:` tests at `:836` and `:971` untouched.
- `grep -n "resolveWorkspacePath" scripts/hook-runner.mjs` → matches import and post-tool call site.
- `grep -n "toWorkspaceRel\|startsWith(\"..\")\|\brelative(" scripts/hook-runner.mjs` → no matches (exit `1`).
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` → exit `0`; `581+` tests, `0` fail, `2` skipped (win32 control-char skips), `0` todo; all 4 version locations synced to `0.4.0`.
