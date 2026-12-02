---
id: 2
type: story
title: "Active-initiative switcher and active-rules disclosure in Project tab"
parent: epic-panel-v7-cockpit-script-bridge
covers: [R1, R4]
after: [1]
refined: true
hitl: false
risk: high
---

# Active-initiative switcher and active-rules disclosure in Project tab

## Description

From the Project tab a user switches `core.active_initiative` via a guarded dropdown inside `#v7ContextCard` (`<containerBadge> <title> · <done>/<total> done` or unscoped `"🌐 All containers (unscoped)"`), sees `#v7ModePill` reflect worktree or polyrepo topology, and re-scopes all three tabs in pure Node even when `uv` is absent. When `_bmad/custom/rules.toml` or `rules.user.toml` defines active rules, a collapsed neutral disclosure reveals their read-only path patterns without cluttering the Project flow.

## Requirements

1. **Initiative dropdown renders containers and topology cleanly** (R1)
   **Given** a BMAD v7 workspace with multiple top-level containers (`program-*`, `initiative-*`, standalone `epic-*`) and `core.active_initiative` set
   **When** the Project tab renders `#v7ContextCard`
   **Then** `#v7InitiativeSelect` (paired with `<label for="v7InitiativeSelect">`) lists every discovered container formatted with its container type, title, and `<done>/<total> done` summary plus `"🌐 All containers (unscoped)"` (`value=""`)
   **And** `#v7ModePill` displays `v7`, `v7 · Worktree`, or `v7 · Polyrepo` when healthy, and a read-only personal-config caption appears when `configUserReadOnly` is true
   **And** when no containers exist, `#v7InitiativeSelect` is disabled with `"No containers found under _bmad-output"`.

2. **Switching active initiative works in pure Node and re-scopes all tabs** (R1, R4)
   **Given** a multi-initiative v7 workspace with `uv` absent
   **When** the user selects a different initiative (or `"🌐 All containers (unscoped)"`) in `#v7InitiativeSelect`
   **Then** the panel sends `bmad_v7_action` (`switch-initiative`), disables the select with `"Switching…"` while in flight, clears `pendingWorkspaceState`, and re-renders Work, Queue, and Project scoped to the newly selected initiative
   **And** `#projectSubtitle` updates to lead with `🎯 <activeInitiative>` and a status toast confirms the switch
   **And** if `switch-initiative` fails (such as a symlinked `config.user.toml`), the dropdown reverts to the prior `activeInitiative` and announces an error toast.

3. **5-second polling never drops or resets an open switcher** (R4)
   **Given** the user opens or focuses `#v7InitiativeSelect`
   **When** a background 5s poll returns updated workspace state while the select interaction window (`selectOpenUntil`) is active
   **Then** the poll update stashes into `pendingWorkspaceState` without resetting the `<select>` value or closing focus
   **And** flushes within `100ms` once selection commits or focus leaves.

4. **Collapsed Active Rules disclosure satisfies `OQ-2` without clutter** (R1, R4)
   **Given** a v7 workspace with `_bmad/custom/rules.toml` or `rules.user.toml`
   **When** `activeRulesCount > 0`
   **Then** `#v7ContextCard` renders `#btnDisclosureActiveRules` (`▸ 📜 Active Rules (N)`) collapsed by default (`aria-expanded="false"`) and reveals read-only path-pattern labels when toggled
   **And** when `activeRulesCount === 0`, no rules disclosure element is rendered.

5. **Pure v6 parity, CSP, and verification gate pass** (R4)
   **Given** a pure `v6-legacy` workspace (no v7 config and not a migration candidate) and the full automated test suite
   **When** the panel renders and `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` runs
   **Then** `#v7ContextCard` remains hidden in pure `v6-legacy`, all dynamic labels/patterns are HTML-escaped under `unsafeEval: false` CSP with zero new hex colors, all 9 existing `bmad_*` MCP tools remain unchanged, and 100% of tests and version-sync checks pass.

## Boundaries

- Must not add a visual editor for `_bmad/custom/rules.toml` (explicitly deferred in PRD `Later`).
- Must not alter the 3-tab Work/Queue/Project layout, Palette C tokens, `window.parent.postMessage` bridge, or `#btnReconcileTrackers` as sole `.btn-primary` on Project.
- Must not mutate `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json`.

## References

- parent — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/epic-panel-v7-cockpit-script-bridge.md`, Requirements `R1`, `R4`, Constraints `C1`, `C2`
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/DESIGN.md`, Palette C — Warm charcoal; Components
- design — `_bmad-output/planning-artifacts/ux-bmad-companion/EXPERIENCE.md#live-polling--form-focus-guards`, Live Polling & Form-Focus Guards; Accessibility Floor
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/DESIGN.md`, `v7-context-card`; `active-rules-disclosure`
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md#1-active-initiative-switcher-v7contextcard--v7initiativeselect`, Active-Initiative Switcher
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md#oq-2-ux-resolution-_bmadcustomrulestoml-surfacing`, `OQ-2` UX Resolution
- ux-epic — `_bmad-output/initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/mockups/v7-cockpit-prototype.html`, `#v7ContextCard` & `#v7InitiativeSelect` prototype
- architecture — `_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md`, `AD-10`, `AD-20`, `AD-23`, `AD-25`

## Notes

- Risk reason (`high`): switching the active initiative writes `_bmad/custom/config.user.toml` and re-scopes all panel progress and queue targets; a bad write or dropped poll guard could lose user edits or target the wrong container.
- Check beyond criteria: switch initiatives back and forth twice on a copy of a multi-initiative fixture containing comments and extra keys in `_bmad/custom/config.user.toml`, then diff `_bmad/custom/config.user.toml` to confirm unrelated keys and comments stay intact.
