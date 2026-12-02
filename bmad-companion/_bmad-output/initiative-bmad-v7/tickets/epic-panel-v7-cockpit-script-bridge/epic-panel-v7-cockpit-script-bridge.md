---
type: epic
title: "Panel v7 Cockpit & Guarded Script Bridge"
parent: initiative-bmad-v7
covers: [R4]
sources:
  - _bmad-output/initiative-bmad-v7/initiative-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md
  - _bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/DESIGN.md
companions:
  - _bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/ux-epic-v7-cockpit.md
  - _bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md
  - _bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/DESIGN.md
  - _bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/mockups/v7-cockpit-prototype.html
after: [epic-bmad-config-workspace-resolution, epic-fractal-tree-built-lifecycle]
risk: high
refined: true
---

# Panel v7 Cockpit & Guarded Script Bridge

## Description

PRD Epic map `E04`, owning parent `R4`. Adds the active-initiative switcher, `built` / `refined: false` / blocked badges and filters, v7 setup and migration banners, the Build → Walkthrough/Code Review → Mark Done workflow controls, and the guarded BMAD script runner (`read-auto`, `confirm-to-mutate` with preview) to `assets/panel.html` and `scripts/mcp-server.mjs`. Builds on `E02`'s config/script bridge primitives and `E03`'s lifecycle data model.

## Outcome

Users switch initiatives, inspect v7 lifecycle states, and safely preview and run BMAD scripts from the panel without leaving their flow or risking an unconfirmed change to their BMAD tree.

## Requirements

- R1 (parent R4, prd E04, `OKR-2`, `OQ-2`, ux-epic `EXPERIENCE.md#1` & `#oq-2`, arch-spine `AD-23`, `AD-25`): Render the active-initiative switcher (`#v7InitiativeSelect` with `<containerBadge> <title> · <done>/<total> done` summaries, `"🌐 All containers (unscoped)"`, empty state, worktree read-only note, `selectOpenUntil` 15s polling guard, and pure-Node `bmad_v7_action` `switch-initiative` with revert-on-error), topology pill (`v7` / `Worktree` / `Polyrepo` / `⚠️ Setup Needed` / `📦 v6 Migration`), `#projectSubtitle` leading with `🎯 <activeInitiative>`, and the collapsed `OQ-2` disclosure `#btnDisclosureActiveRules` (`▸ 📜 Active Rules (N)` revealing read-only `_bmad/custom/rules.toml` path-pattern labels when `activeRulesCount > 0`, omitted when `0`); verified by `node --test` switcher, rules-disclosure, and polling-guard checks.
- R2 (parent R4, prd E04, `OKR-2`, `OQ-1`, ux-epic `EXPERIENCE.md#3`, arch-spine `AD-24`): Render v7 lifecycle states in the panel without folding `built` into `done`: `#metricsBreakdown` (`🔨 Built (Sign-off): N`, `⛔ Blocked: N`), `#storyStatusFilter` (`built`, `blocked`, `unrefined`), `#epicsList` (`🧭 unrefined` pill + `🧭 Refine Epic` `/bmad-agent-po` swap on `refined: false` epics, container metadata, story rows & `story` Focus View with `🔨 built` + **🔎 Walkthrough** / **🛡️ Code Review** / **✓ Mark Done…** via Tier-2 `tickets-mark` preview-confirm, `⛔ blocked` reason, `👤 HITL` under the 2-colored-pill ceiling, read-only `🔗 <trackerId> · <trackerStatus>`, `🔍 Code Review: N open findings`), `#tab-queue` (`(unrefined — refine first)` picker + `built`/`blocked` indicators), and `#tab-work` plain-language reflections for `draftDocs[]` (`UJ-1`), `built` sign-off (`UJ-2`), and `refined: false` inception; verified by `node --test` lifecycle-UI and `v6-legacy` parity checks.
- R3 (parent R4, prd E04, `OKR-3`, `INV-1`, `INV-2`, ux-epic `EXPERIENCE.md#2` & `#4`, arch-spine `AD-22`, `AD-25`): Expose `bmad_v7_action` additively in `scripts/mcp-server.mjs` and wire `#v7NoticeBox`, Tier-1 read-auto scripts (`tickets-status`, `setup-status`, `migrate-check`, `resolve-config`, `knowledge-digest` under 8s timeout into `#v7Tier1Output`), and Tier-2 preview-confirm scripts (`setup-refresh`, `migrate-clean`, `tickets-mark`, `tickets-pull`, `tickets-mirror`, `tickets-move`, `tickets-add`, `tickets-note` under 30s timeout with SHA-256 `confirmationToken`, `.bak` pre-snapshots, `withWorkspaceMutationLock`, `#overlayLayer` `script-confirm` `K0 -> K3` + zero-spawn cancel, and non-spawning `unavailable-uv` fallback); verified by `node --test` script-bridge and no-`uv` tests.
- R4 (parent C4, C5, prd `INV-4`, `INV-5`, `AD-9`, `AD-10`, `AD-14`, `AD-17`): Preserve all 9 existing `bmad_*` MCP tool contracts unchanged, keep `#v7ContextCard` hidden in pure `v6-legacy` workspaces, keep `#btnReconcileTrackers` as sole `.btn-primary` on Project, enforce strict CSP (`unsafeEval: false`), `escapeHtml()` on all dynamic script/tracker text, Palette C tokens, WCAG AA contrast/focus restore, 5s polling guards (`0` dropped keystrokes), and `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` 100% green; verified by a11y, guard, MCP-surface, and version-sync tests.

## Constraints

- C1 (parent C1, C2, prd INV-1, INV-2) Read-auto, confirm-to-mutate and pure-Node fallback: Tier-2 scripts never spawn without `confirmationToken`, and missing `uv` spawns zero processes while returning `unavailable-uv`.
- C2 (parent C3, C4, C5, prd INV-3–INV-5) Confinement, CSP, and v6 parity: `.bak` pre-snapshots, upstream skill immutability, zero npm deps, strict CSP `unsafeEval: false`, 3-tab IA + Palette C + 5s polling guards, and 100% `v6-legacy` parity.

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
- architecture — `_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md`, `AD-9`, `AD-10`, `AD-14`, `AD-17`, `AD-22`, `AD-23`, `AD-24`, `AD-25`
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md`, Palette C — Warm charcoal; Components; Do's and Don'ts
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md`, State Patterns; Live Polling & Form-Focus Guards; Interaction Primitives; Accessibility Floor
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md`, active-initiative switcher, setup/migration banners, `built` vs `done` & `refined: false` badges/filters, and `#overlayLayer` `script-confirm` dialog (`DESIGN.md` delta & `mockups/v7-cockpit-prototype.html`)

## Notes

- Decision: 2026-12-01 — Taken verbatim from the PRD Epic map, last in build order.
- Decision: 2026-12-01 — Entry 1 is a provisional starter on the riskiest path, the guarded script runner; the switcher, badges, banners, and lifecycle controls are sliced when this epic is refined.
- Decision: 2026-12-01 — `ux-epic-v7-cockpit` completed and adopted (`ux-epic-v7-cockpit/EXPERIENCE.md`, `ux-epic-v7-cockpit/DESIGN.md`, `ux-epic-v7-cockpit/mockups/v7-cockpit-prototype.html`): inherits Palette C dark/light tokens, closed type ramp, 3-tab IA, and `#overlayLayer` (`AD-17`) / 5s polling (`AD-10`) guards.
- Decision: 2026-12-01 — `OQ-1` (prd) closed by `arch-spine-bmad-v7.md` (`AD-24`) and recorded in `prd-bmad-v7.md`.
- Decision: 2026-12-01 — `OQ-2` (prd) closed per `ux-epic-v7-cockpit/EXPERIENCE.md#oq-2-ux-resolution-_bmadcustomrulestoml-surfacing` and recorded in `prd-bmad-v7.md` (omit `rules.toml` by default; show at most a collapsed `▸ 📜 Active Rules (N)` disclosure inside `#v7ContextCard` when `activeRulesCount > 0`, and nothing when `0`).
- Decision: 2026-12-02 — Refined `E04` (`refined: true`) after Story 4.1 (`covers = ["R3", "R4"]`) delivered the guarded script bridge; sliced two sequential follow-up stories (`4.2` active-initiative switcher + `OQ-2` rules disclosure, `4.3` `built` sign-off controls + lifecycle badges/filters + Work/Queue v7 reflections) chained `4.1 -> 4.2 -> 4.3` via `after` because all three edit `assets/panel.html`.
- Waits on epic-bmad-config-workspace-resolution because: the bridge primitives and `_bmad/` resolution it calls are delivered there (PRD: "Depends on E02 config/script bridge primitives").
- Waits on epic-fractal-tree-built-lifecycle because: the badges, filters, and lifecycle controls render that epic's data model (PRD: "Depends on E03 lifecycle data model").
- Risk reason (`high`): entry 1 can start a script that rewrites the user's BMAD tree; skipping the confirmation breaks `C1`. Check beyond its `verify`: with a mutating script primed, dismiss the panel mid-preview and confirm no process was spawned and no file changed.
