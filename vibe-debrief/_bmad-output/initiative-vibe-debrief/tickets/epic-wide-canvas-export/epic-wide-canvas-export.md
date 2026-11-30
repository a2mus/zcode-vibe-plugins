---
type: epic
title: Wide On-Demand Canvas & standalone offline HTML export
parent: initiative-vibe-debrief
covers: [FR-3, FR-4, C1, C6]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
companions:
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
after: [epic-calm-hud-day1, epic-change-inspector, epic-study-guide, epic-explain-side-channel]
refined: true
risk: medium
---

# Wide On-Demand Canvas & standalone offline HTML export

## Description

Builds on Epic 14's inspector/zoom-dial/flow-canvas (`14.2`–`14.4`), Epic 15's study-guide cards (`15.3`) and Epic 16's explain-drawer state (`16.2`) to deliver the expanded surface (FR-3 "expands wide on demand so visual maps are genuinely readable"). A story-3 spike runs FIRST and records how — or whether — the sidebar MCP-App is promoted onto the host's `>= 740px` main stage (unverified as sliced; EXPERIENCE.md Foundation assumes it, DESIGN.md constrains the sidebar to `320–460px`), with a PO-signed fallback (wide layout via the offline HTML export) when the host lacks the capability. On the decided branch: `Expand Canvas ↗` in the `calm-header` (and inspector expand triggers) promotes the active view on a single user pull to the `>= 740px` `wide-canvas-shell` — stacked `740–959px`, 2-pane `~62/38` spatial split `>= 960px` with the `760px`-viewBox `flow-canvas` beside the anchored `curator-drawer`/`code-proof-pane`/`explain-drawer` — with active zoom notch, selected node/file and open drawer state preserved seamlessly across the transition, and `Dock to Sidebar` to return; plus `generateStandaloneHtmlArtifact` extended to a zero-external-request offline snapshot mirroring the wide split (local zoom-dial, interactive flow map, study-guide cards, code proof, in-browser copy/scroll-to-snippet file anchors) with `prefers-color-scheme` parity, the existing `payloadJson` `<`→`\u003c` escaping discipline, `ZCODE_VISUALIZATION_DIR` honored, and export-failure toasts that keep the active selection (EXPERIENCE.md Flow 5 fallback). Hands off the export surface to Epic 18.

## Outcome

One pull expands the tiny HUD into a breathable wide canvas showing one focal view with map + proof side by side, and the same experience survives as a self-contained `.html` review brief readable in any desktop browser with zero external requests (PRD Done-when check 2 wide-canvas half; Flow 5 — Priya).

## Requirements

1. **R1 (parent FR-3, FR-4)**: Single-pull expansion and continuity, on a **verified host transport**: the Story 3 spike records, before Story 1 is pulled, either (a) a confirmed mechanism promoting the `320–460px` sidebar MCP-App onto the host's `>= 740px` main stage, or (b) a PO-signed v1 fallback (the wide layout ships as the standalone HTML export surface plus the widest-supported-sidebar stacked adaptation, the EXPERIENCE.md Foundation surface-2 deviation documented, and a host feature request filed). On the chosen branch: `Expand Canvas ↗`/`Dock to Sidebar` promote/demote into the `wide-canvas-shell` (`{rounded.shell}` 18px, `{spacing.canvas-padding}` 24px, `{typography.canvas-title}`); `740–959px` stacks flow-canvas over the anchored pane, `>= 960px` splits `~62/38`; the `760px` viewBox flow-canvas unlocks the expanded node layout; active notch, selection and open drawers survive the transition unchanged (EXPERIENCE.md navigation rule); the visuals-first rule holds at every width (prose only on click).
2. **R2 (parent FR-4, C1, C6)**: The standalone offline HTML mirrors the wide split (`max-width: 1080px`) with a working local zoom-dial, interactive flow map, study-guide cards, code proof and file anchors that copy/scroll-to-snippet in-browser; zero external requests/scripts/fonts/stylesheets (C1); `<` escaped as `\u003c` inside embedded `payloadJson` (existing convention); `escapeHtml()` on all dynamic interpolation; dark/light parity from the same token set via `prefers-color-scheme`; `ZCODE_VISUALIZATION_DIR` honored with the documented default path; an unwritable destination surfaces a `status-toast` with the exact path error and preserves the active canvas selection; and the `settings-popover` **Export Offline HTML** control (rendered by Epic 13 Story 1) is wired end to end — UI trigger → `vibe_debrief_export_html` → artifact → confirmation/error toast — proven by an e2e-style test, so no control ships dead.

## Constraints

- **C1, C3, C6 (parent)**: Self-contained CSP-safe panel and artifact; no jargon in wide-stage copy or export headers; export artifacts stay under `.zcode/vibe-debrief-artifacts/` (never committed — AGENTS.md policy).
- The existing export-parity and theme-parity suites must stay green; the Wave-2 `generateStandaloneHtmlArtifact` escaping invariants are preserved, not relaxed.

## Done when

1. The Story 3 spike decision is recorded in Notes with evidence BEFORE Story 1 is pulled (branch (a) confirmed main-stage transport, or branch (b) PO-signed export-based fallback + documented EXPERIENCE.md deviation + filed host feature request); Story 1's implemented branch matches the decision.
2. View-state unit tests prove notch/selection/drawer preservation across promote and demote, and static contract asserts the breakpoint rules, viewBox swap and shell tokens in both themes.
3. The export-parity suite extended: artifact contains no external references, carries both theme token sets, escaping regression green, zoom-dial/flow-map/guide-card structures present, failure path toasts the exact error and keeps the selection, AND an e2e-style case proves the settings-popover `Export Offline HTML` control produces the artifact + confirmation toast end to end.
4. The full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green and `node ../scripts/validate.mjs` passes.

## Boundaries

- Belongs to siblings: inspector/notch/canvas components (`epic-change-inspector`), guide cards (`epic-study-guide`), drawer state (`epic-explain-side-channel`), header trigger chrome (`epic-calm-hud-day1`).
- Not in scope: the notch payloads themselves (Epic 14), card derivation (Epic 15), and post-v1 500+ file scaling of maps/exports (PRD post-v1 backlog).

## References

- PRD — `prd-vibecompass-v1.md`, `FR-3`, `FR-4`, `C1`, `C6`, Done-when check 2
- UX — `ux-vibecompass-v1/DESIGN.md` (wide-canvas-shell, Layout & Spacing §2), `EXPERIENCE.md` (Foundation surface 2-3, Responsive & Platform table, Flow 5 — Priya)
- repo policy — `AGENTS.md` (`generateStandaloneHtmlArtifact` escaping conventions, `ZCODE_VISUALIZATION_DIR`, artifact paths never committed)

## Notes

- Risk reason (`medium`): touches the shared export template that three existing suites (export-parity, theme-parity, cockpit-e2e) regress against; continuity state is new but pure and unit-testable.
- Decision: 2026-11-30 (plan review) — Added Story 3 (`type: spike`, first in build order) to verify the main-stage promotion transport before any wide-canvas code is written; reviewer gap: EXPERIENCE.md Foundation surface 2 assumes a `>= 740px ZCode main stage` while the panel is a `320–460px` sidebar iframe and no sliced story had verified the host capability, leaving FR-3's "single user pull expands it to a wide canvas" untestable. The spike records exactly one outcome in these Notes: (a) confirmed transport (evidence: protocol reference/prototype transcript), or (b) PO-signed fallback — wide layout delivered via the Story 2 standalone HTML export plus widest-supported-sidebar stacked adaptation, deviation from EXPERIENCE.md documented, host feature request filed. Until the spike lands, FR-3's wide-stage half is UNVERIFIED and must not be claimed as met (Epic 18's checklist inherits this branch).
- Decision: 2026-11-29 — Expansion continuity is implemented as panel view-state (one serializable object: notch, selection, open drawer) so promote/demote and the export snapshot consume the same shape; this also feeds Epic 17→18 acceptance for "single user pull" evidence.
- Decision: 2026-11-29 — The settings-popover `Export Offline HTML` control is rendered (inert-with-tooltip) by Epic 13 Story 1 and wired end to end by Story 2 of this epic (trigger → `vibe_debrief_export_html` → artifact → toast), closing the reviewer-found dead-control gap; Story 2's verify carries the e2e assertion.
- Waits on epic-calm-hud-day1 (the `calm-header` Expand Canvas trigger and shell chrome the wide stage docks to — Story 1 references `13.1`), epic-change-inspector, epic-study-guide and epic-explain-side-channel because the wide shell and the export embed their finished components; promoting stubs would double-edit the export template.
- Layer files: `assets/panel.html`, `scripts/debrief-engine.mjs` (generateStandaloneHtmlArtifact), `scripts/mcp-server.mjs` (export_html), `tests/export-parity.test.mjs`, `tests/theme-parity.test.mjs`.
