---
title: "Panel v7 Cockpit & Guarded Script Bridge — UX Design"
template: ux-epic
label: "Epic UX Design"
version: 1.0.0
category: ux-product
description: "Epic UX design for E04: active-initiative switcher, built vs done badges, refined:false flags, setup/migration notices, and guarded script confirmation dialogs matching DESIGN.md Palette C."
agents: [bmad-agent-ux-designer]
companions:
  - EXPERIENCE.md
  - DESIGN.md
sources:
  - ../epic-panel-v7-cockpit-script-bridge.md
  - ../../../arch-spine-bmad-v7/arch-spine-bmad-v7.md
  - ../../../prd-bmad-v7/prd-bmad-v7.md
  - ../../../../planning-artifacts/ux-bmad-companion/DESIGN.md
  - ../../../../planning-artifacts/ux-bmad-companion/EXPERIENCE.md
status: final
created: "2026-12-01"
updated: "2026-12-01"
---

# Panel v7 Cockpit & Guarded Script Bridge — UX Design (`E04`)

## Table of Contents

- [Context and inherited system](#context-and-inherited-system)
- [Screens and IA](#screens-and-ia)
- [Flows and journeys](#flows-and-journeys)
- [States and edge cases](#states-and-edge-cases)
- [Component and visual deltas](#component-and-visual-deltas)
- [Microcopy and accessibility](#microcopy-and-accessibility)
- [Mockups and visual references](#mockups-and-visual-references)
- [System impact and deferred](#system-impact-and-deferred)
- [Open questions](#open-questions)

## Context and inherited system

This `ux-epic` design settles the UI/UX additions for **E04 (`epic-panel-v7-cockpit-script-bridge`)** covering Requirement `R4`, Constraints `C1`–`C4`, `OKR-2`, `OKR-3`, and `OQ-2`, aligned with Architecture Decisions `AD-19`–`AD-25` in [arch-spine-bmad-v7.md](../../../arch-spine-bmad-v7/arch-spine-bmad-v7.md).

- **Inherited visual & behavioral system (read-only):** [System DESIGN.md](../../../../planning-artifacts/ux-bmad-companion/DESIGN.md) (`Palette C — Warm charcoal`, closed type ramp `{19..12}px`, `4px`/`50%`/`8px`/`999px` radii, WCAG AA contrast `CD-1`–`CD-5`) and [System EXPERIENCE.md](../../../../planning-artifacts/ux-bmad-companion/EXPERIENCE.md) (3-tab `work`/`queue`/`project` IA, `RD-5` one-focal-point rule, `AD-17` unified `#overlayLayer` controller, `AD-10` 5s polling guards).
- **Local delta:** [DESIGN.md](./DESIGN.md) adds only the `E04` component specs (`v7-context-card`, `v7-notice-box`, `pill-built`, `pill-unrefined`, `pill-blocked`, `pill-hitl`, `tracker-meta-line`, `script-confirm-dialog`) referencing inherited `{colors.*}` / `{typography.*}` tokens with zero new palette hexes.
- **Full behavioral contract:** [EXPERIENCE.md](./EXPERIENCE.md).

## Screens and IA

All v7 cockpit controls integrate cleanly into the existing 3-tab column (`#tab-work`, `#tab-queue`, `#tab-project`) and unified `#overlayLayer` without adding tabs or secondary modal systems (`C4`). See [EXPERIENCE.md#screens-and-ia](./EXPERIENCE.md#screens-and-ia):

1. **`#projectSubtitle` (Global top bar):** Appends `· <activeInitiative>` when set.
2. **`#v7ContextCard` (`#tab-project` top):** Active-initiative `<select>`, workspace mode/topology pill (`v7` / `Worktree` / `Polyrepo` / `⚠️ Setup Needed`), and `#v7NoticeBox` for stale scripts, v6 migration candidates, `workspaceLink` errors, and passive `uvAvailable: false` status. Hidden in pure `v6-legacy` workspaces (`C5`).
3. **`#metricsBreakdown`, `#storyStatusFilter`, `#epicsList` (`#tab-project`):** Separate `🔨 built` (`{components.pill-built}`) from `✓ done` (`{components.pill-success}`), flag `🧭 unrefined` (`refined: false`) epics with **🧭 Refine Epic**, surface `⛔ blocked` (`after`/`blocks`) and `👤 HITL` gates, show read-only `tracker_id`/`tracker_status` as neutral mono ink, and offer **🔎 Walkthrough** / **🛡️ Code Review** / **✓ Mark Done…** on `built` stories.
4. **`#overlayLayer` (`kind: "script-confirm"`):** Tier-2 preview-confirm dialog (`AD-22`, `AD-25`) showing summary, exact `uv run --no-cache` command, target paths, `.bak` backup guarantee, and **✓ Confirm & Run** vs **✕ Cancel** (or calm `unavailable-uv` fallback).

## Flows and journeys

Detailed numbered journeys in [EXPERIENCE.md#key-flows](./EXPERIENCE.md#key-flows):

- **Flow 9 (`UJ-3`):** Switching `core.active_initiative` via `#v7InitiativeSelect` (pure Node, polling-guarded), inspecting a stale-scripts notice, and confirming `setup-refresh` safely inside `#overlayLayer`.
- **Flow 10 (`UJ-2`):** Walking a `built` story (`🔨 built`) through Walkthrough / Code Review and explicit Tier-2 `tickets-mark` confirmation before `done` advances.
- **Flow 11:** Encountering a `refined: false` epic (`🧭 unrefined` + **🧭 Refine Epic**) and gated `⛔ blocked` story without accidentally queuing unrefined work.

## States and edge cases

Full state matrix and `K0 -> K1 -> K2 -> K3` Tier-2 Preview-Confirm storyboard in [EXPERIENCE.md#state-patterns](./EXPERIENCE.md#state-patterns): covers pure v6 parity, cold load, empty containers, in-flight initiative switching, linked-worktree read-only `config.user.toml`, 5s polling stash while `<select>` or `script-confirm` is open, preview cancellation (`Escape` / `✕` / backdrop / tab switch with zero spawned processes), script failure `role="alert"` retention, and `unavailable-uv` graceful fallback.

## Component and visual deltas

- Visual specs: [DESIGN.md](./DESIGN.md) (`{components.v7-context-card}`, `{components.v7-notice-box}`, `{components.pill-built}`, `{components.pill-unrefined}`, `{components.pill-blocked}`, `{components.pill-hitl}`, `{components.tracker-meta-line}`, `{components.script-confirm-dialog}`).
- Behavioral rules: [EXPERIENCE.md#component-patterns](./EXPERIENCE.md#component-patterns).

## Microcopy and accessibility

Defined in [EXPERIENCE.md#microcopy-and-accessibility](./EXPERIENCE.md#microcopy-and-accessibility): plain-word Work cards (`RD-3`, zero raw tracker/script jargon on Work), trailing `…` on all Tier-2 confirmation triggers, max 2 semantic pill hues per card (`RD-5`), WCAG AA Palette C compliance (`>= 4.5:1` text, `>= 3:1` focus), native `<button>`/`<select>`/`<label>` wiring, `role="dialog"` visible-only Tab trap, and `#toastBanner` live announcements.

## Mockups and visual references

- [v7-cockpit-prototype.html](./mockups/v7-cockpit-prototype.html) — Self-contained interactive Palette C prototype (dark/light toggle) demonstrating `#v7ContextCard`, active-initiative switching, stale/migration/no-`uv` notices, `built` vs `done` & `refined: false` & `blocked` & `HITL` badges/filters, and the `#overlayLayer` `script-confirm` dialog (`K0 -> K1 -> K2 -> K3` + `unavailable-uv`). Linked in [EXPERIENCE.md#mockups-and-visual-references](./EXPERIENCE.md#mockups-and-visual-references); spines win on conflict.

## System impact and deferred

- **Parent UX system impact (`planning-artifacts/ux-bmad-companion/`):** Non-breaking additive extension to `Project` tab and `#overlayLayer` (`kind: "script-confirm"`); recommended to fold `v7Context` tokens/flows into system `DESIGN.md` and `EXPERIENCE.md` when `E04` ships.
- **Deferred (per PRD Later):** Visual editor for `_bmad/custom/rules.toml` glob rules and direct Jira/Linear/GitHub OAuth clients.

## Open questions

- **`OQ-2` (`_bmad/custom/rules.toml` surfacing in Project tab):** **CLOSED (`2026-12-01`)** — UX resolution in [EXPERIENCE.md#oq-2-ux-resolution-_bmadcustomrulestoml-surfacing](./EXPERIENCE.md#oq-2-ux-resolution-_bmadcustomrulestoml-surfacing) adopted and recorded in [prd-bmad-v7.md](../../../prd-bmad-v7/prd-bmad-v7.md): omit from the main Project flow when empty and expose at most a collapsed read-only `▸ 📜 Active Rules (N)` disclosure inside `#v7ContextCard` when `activeRulesCount > 0`.
