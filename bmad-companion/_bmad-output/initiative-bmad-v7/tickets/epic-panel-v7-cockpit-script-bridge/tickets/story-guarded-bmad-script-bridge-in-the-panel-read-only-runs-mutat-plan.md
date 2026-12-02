---
title: 'Story 4.1 — Guarded BMAD script bridge in the panel: read-only runs, mutating asks first'
type: feature
ticket: '1'
container: epic-panel-v7-cockpit-script-bridge
created: '2026-12-02'
updated: '2026-12-02'
status: done
baseline_revision: '111f2e297ea73e3a7d57cfbf9b629802507a5c7f'
route: full
route_source: pinned
risk: high
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md'
  - '{project-root}/_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/epic-panel-v7-cockpit-script-bridge.md'
  - '{project-root}/_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md'
  - '{project-root}/_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/DESIGN.md'
  - '{project-root}/scripts/v7-workspace.mjs'
  - '{project-root}/scripts/mcp-server.mjs'
  - '{project-root}/assets/panel.html'
  - '{project-root}/.zcode/skills/bmad/scripts/setup.py'
  - '{project-root}/.zcode/skills/bmad/scripts/migrate_v6.py'
  - '{project-root}/_bmad/method/scripts/tickets.py'
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Although `scripts/v7-workspace.mjs` exposes an initial `runBmadScriptAction` primitive from E02, the panel (`assets/panel.html`) has no script-bridge surface, `scripts/mcp-server.mjs` does not yet expose the `bmad_v7_action` MCP tool (`AD-25`), and `BMAD_SCRIPT_REGISTRY` (`scripts/v7-workspace.mjs:510-517`) is incomplete and misaligned with the real v7 Python CLI contracts (`tickets.py` uses `status`/`next`/`pull`/`mirror`/`mark`/`move`/`add`/`note`, not `list`; `setup.py` requires `--skill <path>` and `--status` for read-only checks and does not accept `--refresh`; `migrate_v6.py` requires `--project-root` and `--skill`). In addition, `runBmadScriptAction` currently uses a flat 60s timeout without reporting `status: "timeout"`, omits rich preview metadata (`commandDisplay`, `summary`, `targetPaths`, `sideEffects`, `uvAvailable`, `fallbackMessage`), and omits `--no-cache` on `uv run`.

**Approach:** Complete the guarded Tier-1 (`read-auto`, 8s timeout) and Tier-2 (`preview` + server-verified `confirmationToken`, 30s timeout, `.bak` pre-snapshots, serialized `withWorkspaceMutationLock`) script bridge in `scripts/v7-workspace.mjs` aligned to the real v7 script CLIs; expose the additive `bmad_v7_action` MCP tool in `scripts/mcp-server.mjs` without altering any of the 9 existing `bmad_*` tools (`AD-14`, `AD-25`); and wire the Project-tab `#v7ContextCard` script runner, `#v7Tier1Output` disclosure, and unified `#overlayLayer` `kind: "script-confirm"` confirmation/no-`uv` dialog into `assets/panel.html` under existing Palette C tokens, `unsafeEval: false` CSP, and 5s polling guards (`AD-9`, `AD-10`, `AD-17`).

## Boundaries & Constraints

**Always:**
- Enforce the read-auto / confirm-to-mutate boundary (`C1`, `INV-1`, `AD-22`) server-side in `scripts/v7-workspace.mjs`: Tier-2 actions (`setup-refresh`, `migrate-clean`, `tickets-mark`, `tickets-pull`, `tickets-mirror`, `tickets-move`, `tickets-add`, `tickets-note`) MUST reject `mode: "execute"` with `status: "confirmation-required"` unless `confirmed === true` and `confirmationToken` matches the SHA-256 digest of `[resolve(effectiveRoot), action, cleanArgs]`.
- Invoke scripts solely from the closed `BMAD_SCRIPT_REGISTRY` allowlist via `spawn("uv", ["run", "--no-cache", scriptPath, ...fullArgs], { cwd: effectiveRoot, shell: false, windowsHide: true })` with `scriptPath` and `cwd` verified inside `resolveAuthorizedRoots` (`C3`, `AD-20`, `AD-22`).
- Never spawn `uv` when `probeUvAvailability()` returns `false` (or `BMAD_COMPANION_DISABLE_UV=1` or empty `PATH`); return `{ ok: false, status: "unavailable-uv", actionId, fallbackMessage, ... }` cleanly (`C2`, `INV-2`, `OKR-3`).
- Enforce bounded timeouts (`8000ms` Tier-1, `30000ms` Tier-2, with capped `timeoutMs` option for deterministic tests) and bounded stdout/stderr capture (64KB cap) with explicit `status: "timeout"` when killed.
- Serialize Tier-2 mutations per `effectiveRoot` via `withWorkspaceMutationLock` and create `.bak` pre-snapshots before mutating `tickets.toml` / `plan-*.md` (and `_bmad/config.toml` on setup/migrate) unless `backup === false` (`C3`, `AD-24`).
- Keep all 9 existing `bmad_*` MCP tool names, schemas, and return shapes 100% unchanged; add `bmad_v7_action` strictly additively with `additionalProperties: false` (`C5`, `AD-14`, `AD-25`).
- In `assets/panel.html`, use only `window.parent.postMessage` JSON-RPC `tools/call` (never `window.zcode`), strict inline JS (`unsafeEval: false`), `escapeHtml()` on all dynamic script output/paths/errors, existing Palette C CSS variables (zero new hex literals, ≥ 12px font floor), and the single `#overlayLayer` controller (`isOverlayOpen()`, `isUserInteractingWithForm()`, `pendingWorkspaceState`, focus trap + restore) (`C4`, `AD-9`, `AD-10`, `AD-17`).
- Keep `#v7ContextCard` hidden in pure `v6-legacy` workspaces (no v7 config and `migrationCandidate === false`) so v6 panel behavior stays identical to `0.6.0` (`C5`).

**Never:**
- Spawn any mutating process during `mode: "preview"`, on overlay cancel/dismiss (`Escape`, `✕`, backdrop click, `Cancel`, or `switchTab()`), or when `uv` is unavailable.
- Implement sibling E04 stories that belong to epic refinement: do NOT add the `#v7InitiativeSelect` dropdown switcher UI, `built`/`refined: false`/`blocked` badges & `#storyStatusFilter` options, or Build → Walkthrough/Code Review → Mark Done story-row controls in this story (only wire `switch-initiative` in `bmad_v7_action` if needed for schema stability per `AD-25` §3).
- Modify `.agents/skills/`, `.zcode/skills/`, `skills-lock.json`, or add npm dependencies / `package.json` (`C4`, `AD-1`).
- Use `.btn-primary` on Project-tab script launch buttons (`#btnReconcileTrackers` stays sole `.btn-primary` on Project per `RD-5`; `.btn-primary` is used inside `#overlayLayer` only on `#overlay-btn-script-confirm`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Tier-1 read-only script (`uv` available) | User clicks `📊 Ticket Status` (`tickets-status`) or `🔍 Check Setup` (`setup-status`) | Calls `bmad_v7_action({ action: "run-script", actionId })`; executes `uv run --no-cache` under 8s timeout; prints escaped output inside `#v7Tier1Output` | Non-zero exit or timeout renders bounded error/stderr in `#v7Tier1Output`; focus preserved |
| Tier-1 timeout | Tier-1 script exceeds `timeoutMs` (default 8000ms; e.g. 150ms in test) | Child process killed; returns `{ ok: false, status: "timeout", timedOut: true, timeoutMs, stdout, stderr }` | Never hangs MCP server or panel; toast + `#v7Tier1Output` show timeout message |
| Tier-2 preview (`uv` available) | User clicks `🛠️ Refresh Setup…` (`setup-refresh`) or `🧹 Clean & Migrate v6…` (`migrate-clean`) or `🔄 Sync Tracker…` (`tickets-mirror`) | Opens `#overlayLayer` (`kind: "script-confirm"`) in loading state; calls `bmad_v7_action({ action: "preview-script", actionId })` spawning **0** mutating processes; renders summary, `uv run --no-cache …` command, `targetPaths`, `sideEffects`, `.bak` assurance, `✓ Confirm & Run`, and `✕ Cancel` | Unknown action or missing script renders error box with `Close` button; no Confirm button |
| Tier-2 dismissed mid-preview (High-risk check) | Preview open in `#overlayLayer`; user presses `Escape`, clicks `✕` / `Cancel` / backdrop, or calls `switchTab()` | Overlay closes; cached `confirmationToken` discarded; **0** `run-script` calls; **0** processes spawned; **0** files changed; `pendingWorkspaceState` flushes; focus returns to trigger button | Background 5s polls stay stashed while overlay is open and flush cleanly on close |
| Tier-2 confirmed execute (`uv` available) | User clicks `✓ Confirm & Run` in `script-confirm` overlay | Disables Confirm (`⏳ Running…`), calls `bmad_v7_action({ action: "run-script", actionId, args, confirmed: true, confirmationToken, backup: true })`; runs under `withWorkspaceMutationLock` with `.bak` pre-snapshots and 30s timeout; re-scans workspace, updates UI, shows toast or bounded output | Double-click ignored while in flight; failure/timeout keeps overlay open with `role="alert"` error box |
| Tier-2 direct execute without valid token | Direct MCP `bmad_v7_action({ action: "run-script", actionId: "setup-refresh" })` with `confirmed: false` or wrong `confirmationToken` | Rejected server-side with `{ ok: false, status: "confirmation-required", error: "..." }`; **0** processes spawned | Never falls through to `spawn` |
| `uv` missing from `PATH` or `BMAD_COMPANION_DISABLE_UV=1` | User clicks Tier-1 or Tier-2 script button (or calls MCP `bmad_v7_action`) | Returns `{ ok: false, status: "unavailable-uv", actionId, fallbackMessage }` (or preview with `uvAvailable: false`); **0** processes spawned; Tier-1 prints fallback in `#v7Tier1Output`; Tier-2 renders `unavailable-uv` notice + copyable `https://docs.astral.sh/uv/` URL in `#overlayLayer` with NO Confirm button | Passive `scanBmadWorkspace` never errors (`INV-2`); pure-Node scanning remains active |
| Malicious/HTML output from script | Script prints `<img src=x onerror=alert(1)>` in stdout/stderr | Rendered via `escapeHtml()` in `#v7Tier1Output` and `#overlayBody`; zero unescaped HTML tags | Output capped at 64KB with explicit truncation marker |
| Pure `v6-legacy` workspace | No `_bmad/config.toml` and `migrationCandidate === false` | `#v7ContextCard` stays `display: none`; existing v6 Project tab & 9 MCP tools behave identically to `0.6.0` | All 324 baseline tests + `check-version-sync.mjs` stay green |

</intent-contract>

## Code Map

- `scripts/v7-workspace.mjs`:
  - `:429-475` (`setActiveInitiative`) -- allow `initiativeId === ""` to remove `active_initiative` from `[core]` in `_bmad/custom/config.user.toml` per `AD-23` §2 (retaining symlink/confinement guards).
  - `:510-517` (`BMAD_SCRIPT_REGISTRY`) -- expand registry to cover all `AD-22` Tier-1 (`tickets-status`, `tickets-next`, `setup-status`, `setup-check`, `resolve-config`, `migrate-check`, `knowledge-digest`, plus `tickets-list` compatibility alias) and Tier-2 (`setup-refresh`, `migrate-clean`, `tickets-mark`, `tickets-pull`, `tickets-mirror`, `tickets-move`, `tickets-add`, `tickets-note`) actions with accurate CLI flags (`--project-root`, `--skill`, `--status`, `--clean`, `status`/`next`/`mark`/`pull`/`mirror`/`move`/`add`/`note`), `externalSync`, `timeoutMs` (`8000` / `30000`), `title`, `summary`, and `sideEffects`.
  - `:523-568` (`resolveRegistryScript`, `snapshotTier2TicketTargets`) -- add `buildScriptInvocation(root, info, entry, cleanArgs)` that resolves the script path and computes auto-injected `--project-root <root>` / `--skill <dirname(dirname(scriptPath))>` flags plus deterministic `targetPaths[]` for preview; extend `.bak` pre-snapshot helper to also snapshot `_bmad/config.toml` when present for `setup-refresh` / `migrate-clean`.
  - `:574-604` (`runBmadScriptAction`) -- return rich `ScriptPreview` on `mode: "preview"` (with `uvAvailable`, `fallbackMessage`, `commandDisplay`, `summary`, `targetPaths`, `sideEffects`, `externalSync`, `backupGuaranteed`, `confirmationToken`) without spawning `uv`; spawn `uv run --no-cache <scriptPath> ...` on `execute`; enforce `8000ms` / `30000ms` bounded timeout with explicit `status: "timeout"` and 64KB output cap; return `unavailable-uv` with `fallbackMessage` and zero spawns when `uv` is absent.
- `scripts/bmad-engine.mjs`:
  - `:45-58` -- confirm `BMAD_SCRIPT_REGISTRY`, `runBmadScriptAction`, `setActiveInitiative`, `probeUvAvailability` remain re-exported cleanly for `scripts/mcp-server.mjs`.
- `scripts/mcp-server.mjs`:
  - `:5-17` -- import `runBmadScriptAction` and `setActiveInitiative` from `./bmad-engine.mjs`.
  - `:520` (`TOOLS`) -- append additive `bmad_v7_action` tool definition (`action: "switch-initiative" | "preview-script" | "run-script"`, `actionId`, `args`, `initiative`, `confirmed`, `confirmationToken`, `backup`, `timeoutMs`, `additionalProperties: false`, `_meta.ui` matching existing tools).
  - `:694` (`handleToolCall`) -- handle `bmad_v7_action`, returning `toolResult(markdownSummary, { ...scan, v7ActionResult })` for `preview-script`, `run-script`, and `switch-initiative` (and `toolErrorResult` on unknown `action`).
- `assets/panel.html`:
  - CSS (`<style>` block, using Palette C variables only) -- add `.v7-notice-box`, `.v7-tier1-output`, `.v7-script-actions`, `.overlay-script-command`, `.overlay-script-targets` rules matching `ux-epic-v7-cockpit/DESIGN.md` (zero new hex literals, ≥ 12px font floor).
  - `:1514-1550` (`#tab-project`) -- insert collapsible `#v7ContextCard` (`data-card-collapse="project-v7-context"`, `#btnToggleV7Context`, `#v7ModePill`, `#v7NoticeBox`, script action buttons, `#v7Tier1Output` with `#btnDismissV7Tier1Output`) immediately above `#projectReconcileCard`, defaulting to `style="display: none;"`.
  - `:2360-2425` (`STATIC_CARD_COLLAPSE`, `isTabAnyCardExpanded`) -- register `project-v7-context` so `#btnCollapseAllProject` includes `#v7ContextCard` when visible.
  - `:2621-2691` (`renderWorkspaceState`) -- call `renderV7ContextCard(state)`.
  - `:3073-3869` (`resolveOverlayTarget`, `renderOverlayContent`, `openOverlay`, `closeOverlay`, `reconcileActiveOverlay`) -- support `kind: "script-confirm"` (`targetType: "v7-script"`) with `K0` (loading) → `K1` (preview) → `K2` (running) → `K3` (settled/error) and `unavailable-uv` states, keeping overlay open across background `reconcileActiveOverlay` refreshes, preventing double-submit, discarding `confirmationToken` on cancel/close/tab-switch, and restoring focus.
  - `:5850-5915` (`window.__BMAD_PANEL_TEST_HOOKS__`) -- expose `renderV7ContextCard`, `triggerV7ScriptAction`, `getV7Tier1OutputState` for deterministic guard tests.
- `tests/v7-script-bridge.test.mjs` -- **new** dedicated test suite covering Tier-1 auto-run + timeout, Tier-2 preview/token/confirm/cancel/lock/`.bak`, no-`uv` fallback with spawn-count assertion, `bmad_v7_action` MCP stdio surface + 9-tool preservation, and in-iframe panel `script-confirm` overlay + polling/Escape/XSS/v6-parity guards.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/v7-workspace.mjs` -- update `BMAD_SCRIPT_REGISTRY` to match real v7 script CLIs (`tickets-status`, `tickets-next`, `setup-status`, `setup-check`, `resolve-config`, `migrate-check`, `knowledge-digest`, `tickets-list` alias; Tier-2 `setup-refresh`, `migrate-clean`, `tickets-mark`, `tickets-pull`, `tickets-mirror`, `tickets-move`, `tickets-add`, `tickets-note`), implement `buildScriptInvocation` (`--project-root`, `--skill`, `targetPaths`), enrich `mode: "preview"` with full `ScriptPreview` metadata + `uvAvailable`/`fallbackMessage`, update `execute` to use `uv run --no-cache`, enforce 8s/30s bounded timeouts with `status: "timeout"`, cap output at 64KB, preserve `.bak` snapshots under `withWorkspaceMutationLock`, and allow empty-string clear in `setActiveInitiative`.
- [x] `scripts/mcp-server.mjs` -- import `runBmadScriptAction` & `setActiveInitiative`, add additive `bmad_v7_action` tool schema (`additionalProperties: false`) to `TOOLS`, and implement its `handleToolCall` handler returning `{ ...scan, v7ActionResult }` without altering any of the 9 existing `bmad_*` tools.
- [x] `assets/panel.html` -- add Palette-C-compliant styles and `#v7ContextCard` markup (`#v7ModePill`, `#v7NoticeBox`, Tier-1 & Tier-2 neutral `.btn` triggers, `#v7Tier1Output`) above `#projectReconcileCard`, register `project-v7-context` in Project collapse-all logic, implement `renderV7ContextCard` (hidden in pure `v6-legacy`), implement `triggerV7ScriptAction`, and extend `#overlayLayer` (`resolveOverlayTarget`, `renderOverlayContent`, `openOverlay`, `closeOverlay`) for `kind: "script-confirm"` (`K0`–`K3` + `unavailable-uv` + cancel/Escape/tab-switch cleanup + XSS escaping + polling guard).
- [x] `tests/v7-script-bridge.test.mjs` -- add comprehensive unit, MCP stdio, and panel DOM tests covering read-only auto-run & bounded timeout, Tier-2 preview/confirm/cancel/high-risk dismiss mid-preview, missing-`uv` fallback with zero spawns, `.bak` pre-snapshots, XSS escaping, 5s polling non-interference, and v6 parity; run `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`.

**Acceptance Criteria:**
- Given a v7 workspace with `uv` on `PATH`, when a user triggers a Tier-1 read-only script (`tickets-status` / `setup-status` / `migrate-check`) from `#v7ContextCard` or via `bmad_v7_action`, then it executes automatically via `uv run --no-cache` under the 8s bounded timeout and renders escaped output in `#v7Tier1Output`; if it exceeds `timeoutMs`, the process is killed and `status: "timeout"` is reported cleanly.
- Given a v7 workspace with `uv` on `PATH`, when a user clicks a Tier-2 mutating or external-sync action (`🛠️ Refresh Setup…`, `🧹 Clean & Migrate v6…`, `🔄 Sync Tracker…`, or `tickets-mark` / `tickets-pull` / `tickets-mirror` / `tickets-move`), then `#overlayLayer` (`kind: "script-confirm"`) shows the exact command, target paths, side effects, and `.bak` assurance while spawning **zero** mutating processes; dismissing via `Cancel`, `✕`, `Escape`, backdrop click, or tab switch spawns **zero** processes, changes **zero** files, flushes stashed poll state, and restores focus; clicking `✓ Confirm & Run` executes with the server-verified `confirmationToken`, creates `.bak` snapshots, and refreshes workspace state.
- Given direct `bmad_v7_action({ action: "run-script", actionId: "setup-refresh" })` without `confirmed: true` or with an invalid/missing `confirmationToken`, then the server refuses with `status: "confirmation-required"` and spawns **zero** processes.
- Given `uv` removed from `PATH` or `BMAD_COMPANION_DISABLE_UV=1`, when any Tier-1 or Tier-2 script action is triggered from the panel or MCP, then `status: "unavailable-uv"` with a clear fallback explanation is shown, the `script-confirm` dialog omits the Confirm button, and **zero** processes are spawned.
- Given strict CSP (`unsafeEval: false`), Palette C contrast/font checks, 5s polling while `script-confirm` is open, and a pure `v6-legacy` workspace, then zero keystrokes/states are lost, `#v7ContextCard` stays hidden in pure v6, all 9 existing `bmad_*` tools are unchanged, and `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` passes with 0 failures.

## Implementation Notes

## Plan Change Log

## Review Triage Log

- **2026-12-02 (Code Review — Task 1):**
  - Fixed Tier-1 flag-injection & pinned-root bypass in `scripts/v7-workspace.mjs` (`validateScriptArgs` rejects `--project-root`/`-p`/`--skill`/`--root`/`--no-workspace`, NUL bytes, Tier-1 mutating flags like `--clean`/`--fold-specs`/`--remove-retired`/`--remove-copies`/`--module-answers`, and `--remove-retired`/`--remove-copies` on `setup-refresh`).
  - Fixed `probeUvAvailability({ force: true })` ignoring cached `uvCache === false`, expanded `collectTicketTargetFiles` depth (`> 8`), authorized-root base check, leaf file `.bak` snapshots, symlink-safe `.bak` writes, and UTF-8 byte-boundary output truncation.
  - Fixed `assets/panel.html` clearing stale `pendingWorkspaceState` when `bmad_v7_action` returns a fresh scan so stashed pre-mutation polls cannot overwrite post-mutation UI on `closeOverlay()`.
  - Expanded `tests/v7-script-bridge.test.mjs` to cover argument security boundaries, `force` uv re-probe, deep `program-*` leaf `.bak` snapshots, MCP error/clear paths, and panel `done`/`error`/`Cancel`/XSS/stale-poll-clear flows.

## Design Notes

**Real v7 CLI alignment (verified against live scripts in this repo):**
- `.zcode/skills/bmad/scripts/setup.py`: requires `--skill <path>` (the `bmad` skill folder containing `scripts/setup.py`, i.e. `dirname(dirname(scriptPath))`) and accepts `--project-root <path>`. Read-only status uses `--status` (`setup-status`); refreshing `_bmad/` runs `setup.py --project-root <effectiveRoot> --skill <bmadSkillDir>` (`setup-refresh`) — there is NO `--refresh` flag.
- `.zcode/skills/bmad/scripts/migrate_v6.py`: requires both `--project-root <path>` and `--skill <path>`. Running without `--clean` is read-only (`migrate-check`); running with `--clean` backs up `_bmad/` and removes v6 leftovers (`migrate-clean`).
- `_bmad/method/scripts/tickets.py`: supports read-only `status`, `next`, `find`, `body` and mutating/external-sync `mark`, `pull`, `mirror`, `note`, `add`, `move`, all accepting optional `--project-root <effectiveRoot>`. Keep `"tickets-list"` as a Tier-1 compatibility alias mapped to `tickets.py status` so E02 callers never break.

**Server-verified token & preview contract (`AD-22`):**
- `confirmationToken` = `sha256(JSON.stringify([resolve(effectiveRoot), actionId, cleanArgs]))`. Preview returns `confirmationToken` only for Tier-2 actions and spawns zero processes.
- `bmad_v7_action` returns `{ content, structuredContent: { ...scan, v7ActionResult } }` (consistent with `bmad_queue_manage`) so the panel receives structured `v7ActionResult.status` (`preview | ok | confirmation-required | unavailable-uv | timeout | failed | script-missing | unknown-action`) and fresh `ScanResult` in one round-trip.

**Overlay & polling contract (`AD-10`, `AD-17`, `AD-25`):**
- `openOverlay({ kind: "script-confirm", targetType: "v7-script", targetKey: actionId, scriptState, triggerEl, triggerSelector })` reuses `#overlayLayer` (`isOverlayOpen() === true`), which automatically pauses 5s background polls via `isUserInteractingWithForm()`.
- `resolveOverlayTarget` returns `overlay.scriptState` for `kind === "script-confirm"` so `reconcileActiveOverlay` never dismisses a user's pending confirmation on background state updates.
- All dynamic script output (`stdout`, `stderr`, `commandDisplay`, `targetPaths`, `sideEffects`, `fallbackMessage`) MUST pass through `escapeHtml()`.

## Verification

**Commands:**
- `node --test tests/v7-script-bridge.test.mjs` -- expected: all new Story 4.1 script-bridge, no-`uv`, MCP `bmad_v7_action`, and panel `script-confirm` overlay/guard tests pass
- `node --test tests/v7-workspace-config.test.mjs tests/panel-a11y.test.mjs tests/panel-guards.test.mjs tests/mcp-surface.test.mjs` -- expected: 100% pass (zero regressions in E02, Palette C / a11y, polling/overlay guards, or existing 9 MCP tools)
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -- expected: 0 failures, exit 0, versions synced (`0.6.0`)

**Manual / Risk check (from epic high-risk note & ticket `verify`):**
- In ZCode Desktop panel with `uv` on `PATH`: click `📊 Ticket Status` and verify bounded output appears in `#v7Tier1Output`; click `🛠️ Refresh Setup…`, verify preview appears with zero files changed, press `Escape` / `Cancel` (and also test closing/switching tabs mid-preview) and confirm zero processes spawned and zero files changed; click `✓ Confirm & Run` and verify refresh succeeds.
- Repeat with `uv` removed from `PATH` (or `BMAD_COMPANION_DISABLE_UV=1`) and confirm calm fallback message is shown and zero processes are spawned.
