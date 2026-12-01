---
title: 'Host bridge file-open capability verification (FR-7 transport)'
type: spike
ticket: 5
story: '14.5'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: low
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R4, FR-7]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/deferred-work.md'
  - 'assets/panel.html'
warnings:
  - oversized
  - 'Working tree is dirty at planning time on top of HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 (uncommitted Epics 10-14.3 changes across AGENTS.md, scripts/, assets/panel.html, skills/, commands/, tests/, and epic plans). Baseline gate executed 2026-12-01: `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit 0 (`643` tests across `104` suites: `641` pass, `0` fail, `2` skipped win32-only, `0` todo; all 4 version locations synced to `0.4.0`); `node ../scripts/validate.mjs` -> exit 0. Do not revert or disturb uncommitted work.'
  - 'Pre-existing tree problem outside this epic: `tickets.py find` errors tree-wide because `epic-atlas-tool-validation/tickets/` holds two plan files for ticket 1. This plan sits at the canonical `tickets.py plan_path()` filename inside `epic-change-inspector/tickets/` without touching Epic 12; `epic-change-inspector/tickets/tickets.toml` entry `id = 5` remains `status = "ready-for-dev"` until build completion.'
  - 'Slice-time line citation drift: `tickets.toml:45` and `epic-change-inspector.md:21` cite `assets/panel.html:2520-2527` (`sendUiMessage -> sendRpcRequest("ui/message", ...)`). That helper existed in `0b34f64:assets/panel.html:2627-2632` prior to the Epic 13 Calm HUD rewrite; in the current working tree `assets/panel.html` uses `sendRpcRequest` (`:1773-1785`) and `sendRpcNotification` (`:1787-1789`) only for `ui/initialize` (`:4295`), `ui/notifications/initialized` (`:4306`), and `tools/call` (`:1998`).'
deferred:
  - 'Implementing `code-proof-pane` and `file-line-link` chips belongs to Story 14.4 (`after = [3, 5]`), gated on this spike updating Story 4 acceptance text first.'
  - 'Wide-stage promotion capability verification belongs to Epic 17 Story 3; manual desktop jump checks belong to Epic 18 Story 1.'
---

<intent-contract>

## Intent

**Problem:** `EXPERIENCE.md:76,152` states that clicking a `file-line-link` (`<file>:<line>`) chip opens the exact file and line in the host editor (`FR-7`), yet `assets/panel.html` only uses `ui/initialize`, `ui/notifications/initialized`, and `tools/call` over `window.parent.postMessage` (`PROTOCOL_VERSION = "2026-01-26"`), and no file-open-at-line host bridge transport has been verified. Until Story 14.5 verifies whether ZCode's MCP-App host bridge supports opening a file at a specific line, Story 14.4 (`code-proof-pane` & `file-line-link`) cannot be pulled or implemented without risking an ungrounded FR-7 acceptance claim.

**Approach:** Execute a time-boxed, zero-production-code verification spike covering: (1) the `@modelcontextprotocol/ext-apps` JSON-RPC schema bundled in installed official ZCode plugins (`documents`/`deckcraft`), `zcode-guide` docs, and sibling `../bmad-companion` host-bridge/editor-open precedents (`bmad_open_artifact_file`, `OQ-6`); (2) ZCode host runtime capability evidence (`hostContext`/`hostCapabilities` or `ui/open-link` behavior, plus live host prototype check if accessible); and (3) recording **exactly one** decided branch (`(a)` confirmed exact-line host transport, or `(b)` capability absent -> PO-signed restatement of FR-7 acceptance to 1-click `<file>:<line>` copy + `status-toast` + engine-side on-disk anchor guarantee, plus a filed host feature request) in `epic-change-inspector.md` `## Notes` and updating `epic-change-inspector/tickets/tickets.toml` entry `id = 4` BEFORE Story 14.4 is pulled.

## Boundaries & Constraints

**Always:**
- Keep this spike strictly non-code: ship **zero** production changes to `assets/panel.html`, `scripts/*.mjs`, `hooks/`, `skills/`, `commands/`, or `.zcode-plugin/plugin.json` (any experimental probe used to test a live host round trip must stay outside shipped files or be discarded before completion).
- Base the branch decision strictly on verified protocol schemas, installed plugin/host evidence, or a recorded prototype transcript — never assume or guess a ZCode host RPC method.
- Record **exactly one** outcome (`(a)` or `(b)`) in `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md` `## Notes` with explicit evidence citations.
- If outcome `(b)` is chosen: include a formal `PO Sign-Off:` line in `epic-change-inspector.md` `## Notes` restating v1 FR-7 acceptance to the guaranteed behavior (1-click copy of `<file>:<line>` + `status-toast` confirmation + engine-side guarantee that every anchor resolves to a real on-disk line), create a concrete host feature request artifact (`_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/host-feature-request-fr7-file-open.md`), log it in `_bmad-output/initiative-vibe-debrief/deferred-work.md`, and reference both in `epic-change-inspector.md` `## Notes`.
- Update `epic-change-inspector/tickets/tickets.toml` entry `id = 4` (`description` and `verify`) to reflect ONLY the single chosen branch BEFORE Story 14.4 is pulled.
- Preserve all Story 14.1–14.3 invariants and keep `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` and `node ../scripts/validate.mjs` green.

**Never:**
- Never implement Story 14.4 (`code-proof-pane`, `file-line-link`, clipboard wiring, or host RPC calls) inside this spike.
- Never claim `ui/open-link` (`{ url }`) or OS-level `cmd /c start`/`open`/`xdg-open` satisfies exact `:line` editor positioning without verified line-jump proof (preliminary inspection shows `ui/open-link` opens browser URLs and `../bmad-companion`'s `openWorkspaceArtifactExternally` launches OS default apps with no line argument).
- Never modify `tests/*.test.mjs`, `scripts/*.mjs`, or `assets/panel.html` to chase a spike probe, and never touch `epic-atlas-tool-validation` or mark Story 14.4 done.

## I/O & Edge-Case Matrix

| Scenario | Evidence Observed | Branch Selected | Required Artifacts Updated |
| --- | --- | --- | --- |
| Host bridge confirms exact-line file open | Protocol schema/host docs or live `postMessage` round-trip transcript proves an RPC method opens `<file>` at `<line>` in ZCode's editor | Branch `(a)` | `epic-change-inspector.md` `## Notes` (protocol/transcript evidence); `tickets.toml` entry `4` updated to wire that RPC + mandatory copy+toast fallback |
| Host bridge lacks exact-line file open | `@modelcontextprotocol/ext-apps` exposes only `ui/initialize`, `ui/message`, `ui/update-model-context`, `ui/open-link` (browser URL), `ui/download-file`, `ui/request-display-mode`, `ui/resource-teardown`; ZCode plugins (`bmad-companion`) use OS `start`/`open`/`xdg-open` without `:line`; no ZCode editor-jump bridge exists | Branch `(b)` | `epic-change-inspector.md` `## Notes` (evidence + `PO Sign-Off:` line + feature-request ref); `host-feature-request-fr7-file-open.md`; `deferred-work.md`; `tickets.toml` entry `4` restated to copy+toast+anchor-resolution |

</intent-contract>

## Code Map

Baseline verified 2026-12-01 (`git rev-parse HEAD` = `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1`):
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0` (`643` tests / `104` suites: `641` pass, `0` fail, `2` skipped win32-only, `0` todo; version `0.4.0` synced across 4 files).
- `node ../scripts/validate.mjs` -> exit `0` (`bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated).

Files to investigate (read-only):
- `assets/panel.html:1718,1773-1789,1960-2007,4293-4312` — current `PROTOCOL_VERSION = "2026-01-26"` `window.parent.postMessage` JSON-RPC bridge (`ui/initialize`, `ui/notifications/initialized`, `tools/call`; no `ui/open-link` or file-open call).
- `../bmad-companion/assets/panel.html:1623,1769-1950` & `../bmad-companion/scripts/bmad-engine.mjs:3507-3539` — sibling plugin bridge (`ui/initialize`, `tools/call`, `ui/message`, `ui/update-model-context`) and `openWorkspaceArtifactExternally` (OS `cmd.exe /c start` / `open` / `xdg-open`, file-only, no `:line` positioning).
- `../bmad-companion/_bmad-output/initiative-bmad-companion/architecture-bmad-companion/architecture-bmad-companion.md:108` — recorded live ZCode Desktop host capability audit (`OQ-6` closed 2026-11-25).
- `C:\Users\mus\.zcode\cli\plugins\cache\zcode-plugins-official\documents\0.2.10\dist\ui\panel.html:107` (and `deckcraft\0.2.4\dist\panel.html`) — bundled `@modelcontextprotocol/ext-apps` Zod schemas (`ui/open-link`, `ui/download-file`, `ui/request-display-mode`, `ui/message`, `ui/update-model-context`, `ui/initialize`, `ui/resource-teardown` — none defining file-at-line opening).
- `C:\Users\mus\.zcode\cli\log\zcode-*.jsonl` — local ZCode runtime logs for any `hostContext` / `hostCapabilities` / MCP-App RPC clues if present.

Files to update during execution:
- `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md` — `## Notes` (`:58-65`), plus `## Requirements` (`:32` R4) & `## Done when` (`:44`) alignment if needed to drop "Until the spike lands... UNVERIFIED" and name the decided branch.
- `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/tickets/tickets.toml` — `[[entry]]` `id = 4` (`:52-62`, `description` and `verify` fields) updated to the chosen branch.
- `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/host-feature-request-fr7-file-open.md` (new, branch `(b)` only) — self-contained ZCode host feature request specifying desired MCP-App `postMessage` file+line open method, params (`{ path, line, column? }`), security confinement, and why `ui/open-link` / OS `start` fall short.
- `_bmad-output/initiative-vibe-debrief/deferred-work.md` (`:1-8`, branch `(b)` only) — append tracked reference to `host-feature-request-fr7-file-open.md`.
- `_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/tickets/tickets.toml` (`:9`, read-only verification) — confirm Epic 18 Story 1's `Epic 14 Story 5 branch a/b` reference aligns cleanly with the recorded outcome.

## Tasks & Acceptance

**Execution:**
- [x] `assets/panel.html`, `../bmad-companion/`, official ZCode plugin cache (`documents`/`deckcraft`), and `~/.zcode/cli/log/` -- Audit the MCP-App `postMessage` protocol schemas (`@modelcontextprotocol/ext-apps`), sibling plugin file-open precedents, and ZCode host surface/logs (plus an optional non-committed live panel probe if ZCode Desktop is exercised) -- establishes verifiable evidence for whether ZCode's host bridge exposes an `open-file-at-line` transport.
- [x] `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md` -- Record the single decided branch (`(a)` or `(b)`) in `## Notes` with explicit evidence citations (protocol schemas, precedent paths, or prototype transcript); if branch `(b)`, record the formal `PO Sign-Off:` line restating v1 FR-7 acceptance (1-click copy of `<file>:<line>` + `status-toast` + engine-side on-disk anchor guarantee) and reference the filed host feature request, and update `R4` / `Done when` wording to remove the pre-spike `UNVERIFIED` caveat -- discharges Epic 14 Done-when criterion 4 before Story 4 starts.
- [x] `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/host-feature-request-fr7-file-open.md` & `_bmad-output/initiative-vibe-debrief/deferred-work.md` -- (Branch `(b)` only) Write the ZCode host bridge file-open feature request specification and append a reference entry to `deferred-work.md` -- satisfies the `filed host feature request` deliverable without touching external repositories.
- [x] `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/tickets/tickets.toml` -- Update `[[entry]]` `id = 4` (`description` and `verify`) to specify ONLY the decided branch (`(a)` confirmed RPC + copy+toast fallback, or `(b)` PO-signed copy+toast + engine-side anchor resolution guarantee) and verify Epic 18 Story 1's handoff line aligns -- ensures Story 14.4 implements the verified contract.
- [x] Repository verification gate -- Confirm `git diff -- scripts/ assets/panel.html tests/` shows zero spike-introduced production/test changes and run `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` plus `node ../scripts/validate.mjs` -- proves zero regressions and zero shipped code from the spike.

**Acceptance Criteria:**
- Given the completed spike in `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md`, when `## Notes` is inspected, then **exactly one** FR-7 transport decision (`(a)` capability exists or `(b)` capability absent) is recorded with concrete protocol, plugin-precedent, or prototype-transcript evidence.
- Given branch `(b)` is recorded, when `epic-change-inspector.md` `## Notes` is read, then it contains a `PO Sign-Off:` line formally restating v1 FR-7 acceptance to 1-click copy of `<file>:<line>` + `status-toast` confirmation + engine-side on-disk anchor resolution, AND references both `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/host-feature-request-fr7-file-open.md` and `_bmad-output/initiative-vibe-debrief/deferred-work.md` which exist on disk.
- Given `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/tickets/tickets.toml`, when `[[entry]]` `id = 4` is read, then its `description` and `verify` clauses reflect ONLY the chosen branch (`(a)` or `(b)`) with zero unresolved branch ambiguity before Story 4 is pulled.
- Given the working tree before and after the spike, when `assets/panel.html`, `scripts/*.mjs`, `hooks/`, `skills/`, `commands/`, and `.zcode-plugin/plugin.json` are checked, then zero production code or runtime state files were modified or added by this spike.
- Given the completed spike artifacts, when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` and `node ../scripts/validate.mjs` run, then both exit `0` with `0` test failures, `0` todo tests, and all 4 version locations synced to `0.4.0`.

## Implementation Notes

- **2026-12-01 (Branch (b) resolved):** Verified `@modelcontextprotocol/ext-apps` bundled in official ZCode plugins `documents/0.2.10/dist/ui/panel.html` and `deckcraft/0.2.4/dist/panel.html`, `assets/panel.html` (`:1718`, `:1773-1789`, `:1998`, `:4295`, `:4306`), sibling `../bmad-companion/assets/panel.html` (`:1858`, `:1876`, `:1930`, `:1950`, `:4682`), `../bmad-companion/scripts/bmad-engine.mjs:3507-3539`, `../bmad-companion/_bmad-output/initiative-bmad-companion/architecture-bmad-companion/architecture-bmad-companion.md:108` (`AD-9` / `OQ-6`), `zcode-guide/0.3.0/`, and `~/.zcode/cli/log/zcode-*.jsonl`.
- Confirmed zero exact-line host file-open MCP-App RPC exists (`ui/open-link` opens browser URLs via `{ url }` only; `hostCapabilities` has no `openFile`).
- Recorded Branch (b) decision, evidence, formal `PO Sign-Off:` line, and feature-request references in `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md` (`R4`, `Done when` #4, `## Notes`).
- Created `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/host-feature-request-fr7-file-open.md` and appended tracking entry to `_bmad-output/initiative-vibe-debrief/deferred-work.md`.
- Updated `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/tickets/tickets.toml` (`id = 5` -> `status = "done"`; `id = 4` `description` and `verify` restricted to Branch (b)). Confirmed Epic 18 Story 1 (`_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/tickets/tickets.toml:9`) already supports Branch (b) cleanly.
- Zero production code or test files were modified by this spike.

## Plan Change Log

## Review Triage Log

## Verification

**Commands:**
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` — expected: exit `0`, `0` failures, `0` todo, all 4 version locations synced to `0.4.0`.
- `node ../scripts/validate.mjs` — expected: exit `0` (`vibe-debrief v0.4.0 validated`).

**Manual checks (artifact inspection):**
- Verify `epic-change-inspector.md` `## Notes` names exactly one branch (`(a)` or `(b)`) with cited evidence (and `PO Sign-Off:` + feature request path if `(b)`), `tickets.toml` entry `id = 4` matches that single branch, and `git status` shows no spike edits to `scripts/*.mjs` or `assets/panel.html`.
