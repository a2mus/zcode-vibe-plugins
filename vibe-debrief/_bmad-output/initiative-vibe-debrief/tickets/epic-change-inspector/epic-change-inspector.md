---
type: epic
title: Live Change Inspector & 3-Notch Zoom Dial
parent: initiative-vibe-debrief
covers: [FR-4, FR-6, FR-7, FR-8, SM-2, RULE-2]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
companions:
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
after: [epic-live-repo-grounding, epic-freshness-lock, epic-calm-hud-day1]
refined: true
risk: medium
---

# Live Change Inspector & 3-Notch Zoom Dial

## Description

Builds on Epic 8's corrected `getGitDiff`/`buildChangeTimeline` payloads (`8.3`, `8.6`), Epic 9's freshness lock (`9.1`–`9.2`) and Epic 13's shell (`13.1`) to deliver `Explain what just changed` end to end: a zero-AI change payload with the three notch projections — **Plain Why** (purpose/problem/key-decision bullets extracted from commit messages, hunk headers and changed symbols; concrete repo nouns only, with banned-generic-filler assertions per RULE-2), **Concrete Flow** (a spatial graph of real files/symbols, `<= 6` primary sidebar nodes, numbered edges `1..N`), and **Exact Code** (focused hunks around changed lines, never an unanchored dump) — plus the clean-tree HEAD-commit fallback; the `zoom-dial` radiogroup with arrow-key glide and selection preserved across notches; the visuals-first `flow-canvas` with prose only on click and a 30-Second Mute Test structural proxy (SM-2); and the `code-proof-pane` with keyboard-accessible `file-line-link` chips whose anchors all resolve to real file+line on disk (FR-7). A dedicated spike (Story 5, built before Story 4) verifies whether the host bridge can open a file at a line — the only demonstrated bridge capability today is `ui/message` prompt dispatch (`assets/panel.html:2520-2527`) — and records the branch Story 4 implements: confirmed exact-position open, or a PO-signed restatement of FR-7 acceptance to the guaranteed copy+toast+anchor-resolution behavior. Hands off the inspector, flow-canvas and proof pane to Epics 15 and 17.

## Outcome

One change renders at all three notches — each concrete and code-anchored with no generic filler — works with the AI thread fully disabled, links every node/edge to its exact file+line, and reads by sight alone in a 30-second silent run (PRD Done-when check 3, SM-2).

## Requirements

1. **R1 (parent FR-6, FR-8, RULE-2)**: The change payload derives from git/fs only (test runs with `VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY` unset — FR-6 met-when): all three notch projections present and code-anchored; a clean working tree falls back to the most recent commit with message/hash badge instead of an empty dead-end (EXPERIENCE.md state table); a fluff-lint test fails on generic filler sentences (PRD: "Generic fluff is banned at all three notches").
2. **R2 (parent FR-8, FR-3)**: `zoom-dial` per DESIGN.md tokens: `role="radiogroup"`/`role="radio"` with `aria-checked`, click and `ArrowLeft`/`ArrowRight` glide, local notch switching with zero re-derivation, the selected node/file preserved across notches, `prefers-reduced-motion` disabling slide transitions; `change-inspector` hosts `Back`, the commit/working-tree label, the freshness-pulse and exactly one notch body at a time.
3. **R3 (parent FR-4, SM-2)**: `flow-canvas` renders visuals-first: `460px` sidebar viewBox with `<= 6` primary nodes, dot-grid grounding, live/stale frame bound to the freshness lock, numbered directional edges, risk-accent strokes; zero prose overlay before click — clicking a node/edge highlights its path and opens the curator-drawer (Epic 15) or code-proof-pane; a mute-test proxy renders the labels-stripped variant and asserts geometry alone (nodes, edges, numbering, frame state) still conveys the change.
4. **R4 (parent FR-7)**: Every node and edge resolves to a real on-disk `<file>:<line>` anchor (engine-side assertion — the FR-7 met-when, unconditional); `code-proof-pane` renders focused hunks with `{colors.fresh-soft}`/`{colors.risk-soft}` line washes; `file-line-link` chips are keyboard-activatable and wrap via `overflow-wrap: anywhere` at `320px` with zero horizontal scroll. Per the Story 5 spike decision (**Branch (b)**, recorded 2026-12-01 in `## Notes` with PO sign-off), v1 FR-7 chip activation implements 1-click copy of `<file>:<line>` + `status-toast` confirmation + the engine-side anchor-resolution guarantee, with a ZCode host feature request filed (`host-feature-request-fr7-file-open.md`) for future direct editor jump.

## Constraints

- **C1, C2, C3, C4 (parent)**: Self-contained CSP-safe panel (no eval/new Function/inline onclick/external refs); every claim grounded in live git/files with 1-click proof (RULE-1); no jargon in notch labels or copy (`Plain Why`/`Concrete Flow`/`Exact Code` exactly); nothing blocks the coding flow — the inspector is pull-opened and dismissible.
- Sidebar node cap `<= 6` (EXPERIENCE.md responsive rule); expanded layouts belong to Epic 17's wide canvas.

## Done when

1. A multi-file fixture commit yields a payload with all three projections whose every file:line anchor resolves on disk, derived with model keys unset and zero network calls.
2. A clean-tree fixture yields HEAD-commit mode with message/hash badge; the fluff lint passes on all notch copy.
3. Panel suites assert the radiogroup roles/keys, reduced-motion query, node cap, edge numbering, frame-state binding, stripped-label geometry (mute-test proxy), chip focusability and wrap rule.
4. The Story 5 spike decision (**Branch (b)**, capability absent — PO-signed copy+toast+anchor-resolution + filed host feature request) is recorded in this file's `## Notes` with evidence (2026-12-01) BEFORE Story 4 is pulled; Story 4 implements Branch (b).
5. The full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green.

## Boundaries

- Belongs to siblings: diff/status/timeline engine correctness (`epic-live-repo-grounding`), freshness frame semantics (`epic-freshness-lock`), shell/tokens (`epic-calm-hud-day1`), curator-drawer that node clicks open (`epic-study-guide`), wide-stage promotion of the inspector (`epic-wide-canvas-export`).
- Not in scope: Study Guide derivation, side-channel entry points from inspector artifacts (Epic 16 wires the explain trigger; this epic exposes the click targets), and the `>= 740px` layouts (Epic 17).

## References

- PRD — `prd-vibecompass-v1.md`, `FR-4`, `FR-6`–`FR-8`, `SM-2`, `RULE-1`, `RULE-2`
- UX — `ux-vibecompass-v1/DESIGN.md` (zoom-dial, change-inspector, flow-canvas, code-proof-pane, file-line-link), `EXPERIENCE.md` (Interaction Primitives, Flow 2 — Marcus)
- architecture — `plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-7` (deterministic, zero-AI), `AD-10`

## Notes

- Risk reason (`medium`): the payload derivation is new deterministic code over the freshly hardened engine; the UI stories extend — not rewrite — the Epic 13 shell, and RULE-2 (no fluff) is enforced by an executable lint rather than review taste.
- Decision: 2026-12-01 (Story 14.5 SPIKE RESOLVED — **Branch (b): capability ABSENT**): Audited the MCP-App `postMessage` protocol, official ZCode plugin bundles, sibling plugin precedents, `zcode-guide` docs, and local ZCode runtime logs; confirmed that no host-editor exact-line file-open bridge transport exists in ZCode today.
  - **Evidence (protocol & host schemas):** `@modelcontextprotocol/ext-apps` bundled in official ZCode plugins `C:\Users\mus\.zcode\cli\plugins\cache\zcode-plugins-official\documents\0.2.10\dist\ui\panel.html` and `deckcraft\0.2.4\dist\panel.html` defines only `ui/initialize`, `ui/message`, `ui/update-model-context`, `ui/open-link`, `ui/download-file`, `ui/request-display-mode`, `ui/resource-teardown`, and host->app `ui/notifications/*`. `ui/open-link` accepts only `{ url: string }` (`"URL to open in the host's browser"`, gated by `hostCapabilities.openLinks: "Host supports opening external URLs."`); `hostCapabilities` defines only `experimental`, `openLinks`, `downloadFile`, `serverTools`, `serverResources`, `logging`, `sandbox`, `updateModelContext`, `message`, `sampling` — no `openFile` or line-jump method exists.
  - **Evidence (plugin & host precedents):** Current `assets/panel.html` uses `PROTOCOL_VERSION = "2026-01-26"` (`:1718`) with `sendRpcRequest`/`sendRpcNotification` (`:1773-1789`) only for `ui/initialize` (`:4295`), `ui/notifications/initialized` (`:4306`), and `tools/call` (`:1998`). Sibling `../bmad-companion/assets/panel.html` uses only `ui/initialize` (`:1858`), `tools/call` (`:1876`), `ui/message` (`:1930`), and `ui/update-model-context` (`:1950`); its `bmad_open_artifact_file` (`../bmad-companion/scripts/bmad-engine.mjs:3507-3539`, `openWorkspaceArtifactExternally`) shells out to OS launchers (`cmd.exe /c start`, `open`, `xdg-open`) with no `:line` positioning. Live ZCode Desktop audit in `../bmad-companion/_bmad-output/initiative-bmad-companion/architecture-bmad-companion/architecture-bmad-companion.md:108` (`AD-9`, `OQ-6` closed 2026-11-25) confirms this exact bridge surface. `zcode-guide\0.3.0\` docs and `~/.zcode/cli/log/zcode-*.jsonl` contain zero host file-open-at-line RPCs.
  - **PO Sign-Off:** `PO Sign-Off (2026-12-01, Branch (b)):` Because ZCode's MCP-App host bridge does not expose a file-open-at-line RPC, v1 `FR-7` acceptance is formally restated to the guaranteed deterministic behavior — **1-click copy of `<file>:<line>` + `status-toast` confirmation + engine-side verification that every node, edge, hunk, and Plain Why anchor resolves to a real on-disk file and line** — which satisfies `FR-7`'s 1-click proof intent without ungrounded host assumptions. Story 14.4 (`tickets.toml` `id = 4`) is updated to Branch (b) before pull; Epic 18 Story 1's smoke checklist asserts this restated Branch (b) behavior.
  - **Filed Host Feature Request:** `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/host-feature-request-fr7-file-open.md` (proposing `ui/open-file` + `hostCapabilities.openFile`), tracked in `_bmad-output/initiative-vibe-debrief/deferred-work.md`.
- Decision: 2026-11-30 (plan review — superseded by 2026-12-01 Story 14.5 resolution above) — FR-7's host-transport question was moved from an open `unknown` on Story 4 to a dedicated time-boxed SPIKE (Story 5, `type: spike`), placed before Story 4 in build order.
- Decision: 2026-11-29 — Payload first (Story 1), then dial (Story 2), canvas (Story 3), spike (Story 5), proof pane (Story 4): each story binds one component family to the frozen payload shape, keeping the panel file edits sequential as in Wave 2; table order in the breakdown reflects this (ids stay permanent, order carries the sequence).
- Waits on epic-live-repo-grounding (renames/numstat correctness is the payload's input), epic-freshness-lock (frame binding) and epic-calm-hud-day1 (shell, tokens, one-focal-view layout).
- Layer files: `assets/panel.html`, `scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/live-repo-engine.mjs` (read-only consumer), `tests/panel-a11y.test.mjs`, `tests/theme-parity.test.mjs`, `tests/cockpit-e2e.test.mjs` (pattern), new inspector suite.
