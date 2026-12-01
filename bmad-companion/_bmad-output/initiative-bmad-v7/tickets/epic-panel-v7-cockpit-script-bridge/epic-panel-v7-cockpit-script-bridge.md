---
type: epic
title: "Panel v7 Cockpit & Guarded Script Bridge"
parent: initiative-bmad-v7
covers: [R4]
sources: []
companions:
  - _bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/ux-epic-v7-cockpit.md
  - _bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md
  - _bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/DESIGN.md
after: [epic-bmad-config-workspace-resolution, epic-fractal-tree-built-lifecycle]
risk: high
refined: false
---

# Panel v7 Cockpit & Guarded Script Bridge

## Description

PRD Epic map `E04`, owning parent `R4`. Adds the active-initiative switcher, `built` / `refined: false` / blocked badges and filters, v7 setup and migration banners, the Build → Walkthrough/Code Review → Mark Done workflow controls, and the guarded BMAD script runner (`read-auto`, `confirm-to-mutate` with preview) to `assets/panel.html` and `scripts/mcp-server.mjs`. Builds on `E02`'s config/script bridge primitives and `E03`'s lifecycle data model.

## Outcome

Users switch initiatives, inspect v7 lifecycle states, and safely preview and run BMAD scripts from the panel without leaving their flow or risking an unconfirmed change to their BMAD tree.

## Done when

Target band: `OKR-2`, `OKR-3` Passable (ship floor; Good/Excellent targets confirmed in finalized PRD).

1. A user switches the active initiative from the Project tab and the scan follows.
2. `built`, `refined: false`, and blocked badges and filters, setup and migration banners, and the Build → Walkthrough/Code Review → Mark Done controls render the lifecycle data.
3. A read-only script runs on click under a bounded timeout; a mutating or external-sync script shows a preview and runs only on confirmation; a missing `uv` shows a clear fallback message and spawns nothing (`C1`, `C2`).
4. Strict CSP (`unsafeEval: false`) and the 5s polling input guards hold — zero dropped keystrokes (`C4`).
5. `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` stays green with script-bridge and no-`uv` coverage for check 3.

## Boundaries

- Belongs to sibling `E02` (epic-bmad-config-workspace-resolution): `_bmad/` config parsing and workspace-root resolution; belongs to sibling `E03` (epic-fractal-tree-built-lifecycle): the lifecycle states and reconciliation logic this epic only renders and triggers.
- Belongs to sibling `E01` (epic-v7-skill-catalog-routing): the v7 command and label text in recommendation cards.
- Must not change: the existing 9 `bmad_*` tool names and core schemas — the switch and script actions are additive; the 3-tab Work/Queue/Project layout and Palette C tokens; the MCP Apps `window.parent.postMessage` bridge (`window.zcode` is never used); the `isUserInteractingWithForm` and `userEditedPrompts` guards.
- Out: PO authoring and facilitation inside the panel (prd Never).

## References

- parent — `_bmad-output/initiative-bmad-v7/initiative-bmad-v7.md`, Requirements `R4`, Constraints `C1`, `C2`, `C3`, `C4`
- prd — `_bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md`, Epic map `E04`; OKRs `OKR-2`, `OKR-3`; Shared nouns and seams (Script Action); Journeys `UJ-2`, `UJ-3`; Deferred decisions and risks `OQ-1`, `OQ-2`
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md`, Palette C — Warm charcoal; Components; Do's and Don'ts
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md`, State Patterns; Live Polling & Form-Focus Guards; Interaction Primitives; Accessibility Floor
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md`, active-initiative switcher, setup/migration banners, `built` vs `done` & `refined: false` badges/filters, and `#overlayLayer` `script-confirm` dialog (`DESIGN.md` delta & `mockups/v7-cockpit-prototype.html`)

## Notes

- Decision: 2026-12-01 — Taken verbatim from the PRD Epic map, last in build order.
- Decision: 2026-12-01 — Entry 1 is a provisional starter on the riskiest path, the guarded script runner; the switcher, badges, banners, and lifecycle controls are sliced when this epic is refined.
- Decision: 2026-12-01 — `ux-epic-v7-cockpit` completed and adopted (`ux-epic-v7-cockpit/EXPERIENCE.md`, `ux-epic-v7-cockpit/DESIGN.md`, `ux-epic-v7-cockpit/mockups/v7-cockpit-prototype.html`): inherits Palette C dark/light tokens, closed type ramp, 3-tab IA, and `#overlayLayer` (`AD-17`) / 5s polling (`AD-10`) guards.
- Decision: 2026-12-01 — `OQ-1` (prd) closed by `arch-spine-bmad-v7.md` (`AD-24`) and recorded in `prd-bmad-v7.md`.
- Decision: 2026-12-01 — `OQ-2` (prd) closed per `ux-epic-v7-cockpit/EXPERIENCE.md#oq-2-ux-resolution-_bmadcustomrulestoml-surfacing` and recorded in `prd-bmad-v7.md` (omit `rules.toml` by default; show at most a collapsed `▸ 📜 Active Rules (N)` disclosure inside `#v7ContextCard` when `activeRulesCount > 0`, and nothing when `0`).
- Waits on epic-bmad-config-workspace-resolution because: the bridge primitives and `_bmad/` resolution it calls are delivered there (PRD: "Depends on E02 config/script bridge primitives").
- Waits on epic-fractal-tree-built-lifecycle because: the badges, filters, and lifecycle controls render that epic's data model (PRD: "Depends on E03 lifecycle data model").
- Risk reason (`high`): entry 1 can start a script that rewrites the user's BMAD tree; skipping the confirmation breaks `C1`. Check beyond its `verify`: with a mutating script primed, dismiss the panel mid-preview and confirm no process was spawned and no file changed.
