---
id: 3
type: story
title: "built sign-off controls, lifecycle badges/filters, and Work/Queue v7 reflections"
parent: epic-panel-v7-cockpit-script-bridge
covers: [R2, R4]
after: [2]
refined: true
hitl: false
risk: high
---

# built sign-off controls, lifecycle badges/filters, and Work/Queue v7 reflections

## Description

Across Project, Queue, and Work, users see `built` stories awaiting human sign-off separately from `done`, act on `refined: false` Epic Inception gates, `after`/`blocks` blockers, `hitl` flags, read-only `tracker_id`/`tracker_status`, and `## Code Review` findings, and advance `built` stories through Walkthrough, Code Review, and guarded Mark Done.

## Requirements

1. **Metrics breakdown and status filters distinguish `built`, `blocked`, and `unrefined`** (R2)
   **Given** a v7 workspace containing `done`, `built`, `blocked`, and `refined: false` epics/stories
   **When** the Project tab renders `#metricsBreakdown` and `#storyStatusFilter`
   **Then** `#metricsBreakdown` shows `✓ Done: N` and `🔨 Built (Sign-off): N` separately (never folding `built` into `done`) and displays `⛔ Blocked: N` when `blockedStories > 0`
   **And** `#storyStatusFilter` provides `all`, `open`, `built`, `blocked`, `unrefined`, `reconciled`, and `done` options that filter `#epicsList` accurately (including `built` inside `open`).

2. **`refined: false` epics and blocked dependencies surface gating actions** (R2)
   **Given** an epic with `refined: false` and a story blocked by `after` or `blocked_reason`
   **When** `#epicsList` and `#queueEpicPicker` render
   **Then** the unrefined epic header displays a `🧭 unrefined` warning pill, container metadata in neutral micro text, and swaps `➕ Queue Epic` for `🧭 Refine Epic` launching `/bmad-agent-po` instead of queueing coding tasks
   **And** `#queueEpicPicker` appends `"(unrefined — refine first)"` on unrefined epics and offers `🧭 Refine Epic` when selected
   **And** blocked story rows and Queue cards display `⛔ blocked` with the waiting-on dependency or blocker reason.

3. **`built` stories offer Walkthrough, Code Review, and guarded Mark Done** (R2, R4)
   **Given** a v7 story in `built` state (with optional `hitl`, read-only `tracker_id`/`tracker_status`, and open `## Code Review` findings)
   **When** the story row and `story` Focus View overlay render
   **Then** the row shows `🔨 built` (awaiting sign-off), at most two colored semantic pills (collapsing `👤 HITL` to inline text when two colored pills are present), neutral mono `🔗 <trackerId> · <trackerStatus>`, and `🔍 Code Review: N open findings` (itemized in `story` Focus View)
   **And** both the story row and `story` Focus View offer **🔎 Walkthrough** (`/bmad-walkthrough`), **🛡️ Code Review** (`/bmad-code-review`), and **✓ Mark Done…**
   **And** clicking **✓ Mark Done…** opens `#overlayLayer` (`kind: "script-confirm"`) previewing `tickets-mark` (`status: "done"` with `.bak` assurance), executing only upon explicit confirmation and never auto-promoting `built` to `done` on Cancel or `Escape`.

4. **Work and Queue cards reflect v7 states in plain language** (R2, R4)
   **Given** active `draftDocs[]` (`status: draft` with open sections), `built` stories awaiting sign-off, and `refined: false` epics
   **When** `#tab-work` and `#tab-queue` render
   **Then** `#tab-work` recommendations present plain-language titles and summaries (continuing open sections in draft docs, reviewing/signing off finished stories, or refining unrefined epics) without raw internal tokens on the card body, keeping valid installed v7 `/bmad-*` commands in the Action Window
   **And** `#tab-queue` cards and Queue Focus View render `🔨 BUILT` / `⛔ BLOCKED` / `👤 HITL` indicators cleanly while preserving queue controls.

5. **Pure v6 parity, Palette C compliance, and full verification gate pass** (R4)
   **Given** a pure `v6-legacy` workspace, Palette C light/dark themes, strict `unsafeEval: false` CSP, and 5s background polling
   **When** all panel rendering and automated tests run (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs`)
   **Then** pure `v6-legacy` workspaces preserve `0.6.0` rendering without v7 clutter, all dynamic metadata (`tracker_id`, `blockedReason`, `reviewFindings`, `draftDocs`) is HTML-escaped, focus traps/restores work in overlays, and 100% of tests and version-sync checks pass.

## Boundaries

- Must not replace BMAD's own facilitation (`bmad-facilitate`) or PO authoring (`bmad-agent-po`) inside the panel, nor write `tracker_id` / `tracker_status` back to files.
- Must not violate the two-colored-pill ceiling per card/row or change `#btnReconcileTrackers` as sole `.btn-primary` on Project when tracker drift exists.
- Must not auto-promote `built` to `done` without explicit user sign-off (`OKR-2`, `AD-24`).

## References

- parent — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/epic-panel-v7-cockpit-script-bridge.md`, Requirements `R2`, `R4`, Constraints `C1`, `C2`
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md`, Palette C — Warm charcoal; Components; Do's and Don'ts
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md#state-patterns`, State Patterns; Live Polling & Form-Focus Guards; Accessibility Floor
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/DESIGN.md`, `pill-built`, `pill-unrefined`, `pill-blocked`, `pill-hitl`, `tracker-meta-line`
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md#3-built-vs-done-badges-refined-false-gates-blockers--sign-off-controls`, Lifecycle Badges, Blockers, Filters & Sign-off Controls
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md#key-flows`, Flows 10 & 11
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/mockups/v7-cockpit-prototype.html`, `built` sign-off & epic gate prototype
- architecture — `_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md`, `AD-10`, `AD-17`, `AD-24`, `AD-25`

## Notes

- Risk reason (`high`): prematurely marking `built` stories as `done` or queueing coding on an unrefined epic breaks `OKR-2` and can trigger unreviewed `tickets-mark` mutations.
- Check beyond criteria: click **✓ Mark Done…** on a `built` story, dismiss the `script-confirm` dialog via `Escape` mid-preview, and confirm the story stays `built` with zero `tickets.py` spawns and zero file writes.
