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
4. **R4 (parent FR-7)**: Every node and edge resolves to a real on-disk `<file>:<line>` anchor (engine-side assertion — the FR-7 met-when, unconditional in every branch); `code-proof-pane` renders focused hunks with `{colors.fresh-soft}`/`{colors.risk-soft}` line washes; `file-line-link` chips are keyboard-activatable and wrap via `overflow-wrap: anywhere` at `320px` with zero horizontal scroll. Chip activation follows the Story 5 spike's recorded decision: branch (a) a confirmed host transport opens the exact file+line position, or branch (b) v1 acceptance is restated — with PO sign-off — to the guaranteed behavior (1-click copy of `<file>:<line>` + `status-toast` confirmation + the engine-side anchor guarantee), with a host feature request filed; the copy+toast path is the mandatory runtime fallback in both branches.

## Constraints

- **C1, C2, C3, C4 (parent)**: Self-contained CSP-safe panel (no eval/new Function/inline onclick/external refs); every claim grounded in live git/files with 1-click proof (RULE-1); no jargon in notch labels or copy (`Plain Why`/`Concrete Flow`/`Exact Code` exactly); nothing blocks the coding flow — the inspector is pull-opened and dismissible.
- Sidebar node cap `<= 6` (EXPERIENCE.md responsive rule); expanded layouts belong to Epic 17's wide canvas.

## Done when

1. A multi-file fixture commit yields a payload with all three projections whose every file:line anchor resolves on disk, derived with model keys unset and zero network calls.
2. A clean-tree fixture yields HEAD-commit mode with message/hash badge; the fluff lint passes on all notch copy.
3. Panel suites assert the radiogroup roles/keys, reduced-motion query, node cap, edge numbering, frame-state binding, stripped-label geometry (mute-test proxy), chip focusability and wrap rule.
4. The Story 5 spike decision is recorded in this file's Notes with evidence BEFORE Story 4 is pulled; Story 4's implemented branch matches the decision (exact-position open, or PO-signed restated acceptance + filed host feature request).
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
- Decision: 2026-11-30 (plan review) — FR-7's host-transport question moved from an open `unknown` on Story 4 to a dedicated time-boxed SPIKE (Story 5, `type: spike`), placed before Story 4 in build order. The spike must record exactly one outcome in these Notes before Story 4 is pulled: (a) confirmed host file-open capability (evidence: protocol reference/prototype transcript), or (b) PO-signed restatement of FR-7 acceptance to copy+toast+anchor-resolution, plus a filed host feature request. Until the spike lands, FR-7's literal 'opens the exact file+line' is UNVERIFIED and must not be claimed as met.
- Decision: 2026-11-29 — Payload first (Story 1), then dial (Story 2), canvas (Story 3), spike (Story 5), proof pane (Story 4): each story binds one component family to the frozen payload shape, keeping the panel file edits sequential as in Wave 2; table order in the breakdown reflects this (ids stay permanent, order carries the sequence).
- Waits on epic-live-repo-grounding (renames/numstat correctness is the payload's input), epic-freshness-lock (frame binding) and epic-calm-hud-day1 (shell, tokens, one-focal-view layout).
- Layer files: `assets/panel.html`, `scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/live-repo-engine.mjs` (read-only consumer), `tests/panel-a11y.test.mjs`, `tests/theme-parity.test.mjs`, `tests/cockpit-e2e.test.mjs` (pattern), new inspector suite.
