---
title: "Panel v7 Cockpit & Guarded Script Bridge — Experience Contract"
status: final
updated: 2026-12-01
epic: epic-panel-v7-cockpit-script-bridge
covers: [R4, C1, C2, C3, C4, C5, OKR-2, OKR-3, OQ-2]
sources:
  - ../../../../planning-artifacts/ux-bmad-companion/DESIGN.md
  - ../../../../planning-artifacts/ux-bmad-companion/EXPERIENCE.md
  - ../epic-panel-v7-cockpit-script-bridge.md
  - ../../../arch-spine-bmad-v7/arch-spine-bmad-v7.md
  - ../../../prd-bmad-v7/prd-bmad-v7.md
  - ../../../../../assets/panel.html
---

# Panel v7 Cockpit & Guarded Script Bridge — Experience Contract (`E04`)

> Behavioral, state, microcopy, and accessibility contract for BMAD Companion's v7 cockpit additions (`R4`, `AD-22`–`AD-25`). Inherits the 3-tab shell (`work` / `queue` / `project`), Palette C tokens, unified `#overlayLayer` (`AD-17`), and 5s polling input guards (`AD-10`) from [the system EXPERIENCE.md](../../../../planning-artifacts/ux-bmad-companion/EXPERIENCE.md) and [the system DESIGN.md](../../../../planning-artifacts/ux-bmad-companion/DESIGN.md). **Spines win on any conflict with mockups.**

## Context and Inherited System

- **No new tabs, no new modals outside `#overlayLayer` (`C4`, `AD-17`):** All v7 structural controls (active-initiative switcher, setup/migration banners, lifecycle badges/filters, and script launch buttons) live inside the existing **Project** tab (`#tab-project`), with clean plain-language reflections in **Work** (`#tab-work`) and phase/status badges in **Queue** (`#tab-queue`).
- **One focal point per tab (`RD-5`):** On **Work**, `.rec-card.is-focal` + `.btn-primary` stays solely on the top recommended action. On **Project**, `#btnReconcileTrackers` takes `.btn-primary` only when tracker drift exists (`hasTrackerDrift`); all v7 setup, refresh, migration, walkthrough, code-review, and mark-done triggers in the Project column use neutral `.btn` (`{components.button-default}`) with a trailing `…` whenever a Tier-2 confirmation dialog will open.
- **Read-auto, confirm-to-mutate (`C1`, `AD-22`):** Tier-1 read-only actions (`setup-status`, `migrate-check`, `tickets-status`) execute directly on click and display inline results. Tier-2 mutating or external-sync actions (`setup-refresh`, `migrate-clean`, `tickets-mark`, `tickets-pull`, `tickets-mirror`) first request a `preview` (`ScanResult` untouched) and open `#overlayLayer` (`kind: "script-confirm"`), executing only upon explicit user confirmation with a server-verified `confirmationToken`.
- **v6 parity preserved (`C5`):** In `v6-legacy` workspaces without v7 `_bmad/config.toml` or v7 `tickets.toml` trees, `#v7ContextCard` stays hidden (unless a v6 migration candidate is detected alongside v7 skills) and existing `sprint-status.yaml` / `epics.md` workflows render identically to `0.6.0`.

## Screens and IA

| Surface / Addition | Reached From | Purpose | Covers |
| --- | --- | --- | --- |
| **Global Subtitle Context** (`#projectTitle`, `#projectSubtitle`) | Top bar (all tabs) | `#projectTitle` retains `<projectName> · BMAD Companion v0.6.0`; `#projectSubtitle` leads with `🎯 <activeInitiative>` (before `<techStack> · <epics> Epics · <done>/<total> Stories · <branch>`) so narrow-dock ellipsis truncation never hides the active initiative. | `R2`, `R4` |
| **Active-Initiative & Workspace Card** (`#v7ContextCard`) | Top of `#tab-project` (above `#projectReconcileCard`) | Collapsible card (`#btnToggleV7Context`) lets users switch `core.active_initiative`, inspect `workspaceMode` / worktree / polyrepo topology, see `uv` availability, run Tier-1 `📊 Ticket Status`, inspect optional `OQ-2` `▸ 📜 Active Rules (N)`, and trigger setup/migration checks or previews. | `R4`, `C1`–`C3`, `OKR-2`, `OKR-3`, `OQ-2` |
| **Setup / Migration / `uv` Notice Box** (`#v7NoticeBox`) | Inline inside `#v7ContextCard` (when `v7-stale`, `v6-legacy` migration candidate, `workspaceLink` issue, or `uvAvailable === false`) | Surfaces stale `_bmad/` scripts, unanswered module questions, v6 migration readiness, or pure-Node fallback status with bounded Tier-1 check and Tier-2 preview actions. | `R2`, `R4`, `C1`, `C2` |
| **Lifecycle Badges, Blockers & Filters** (`#storyStatusFilter`, `#metricsBreakdown`, `#epicsList`) | `#tab-project` (plus `built` / `blocked` indicators in `#tab-queue` and story Focus View) | Separates `built` (awaiting sign-off) from `done`, flags `refined: false` Epic Inception gates, surfaces `after`/`blocks` blockers, `hitl`, `tracker_id`/`tracker_status`, `story-*-plan.md` review findings, and `AD-24` `.bak`-safe `plan-*.md` reconciliation. | `R3`, `R4`, `OKR-2`, `OQ-1` |
| **Build → Sign-off & Draft Action Clusters** | `built` story rows in `#epicsList`, `story` Focus View (`#overlayLayer`), `Work` action cards, and `Queue` item actions | Offers **🔎 Walkthrough**, **🛡️ Code Review**, and **✓ Mark Done…** (Tier-2 `tickets-mark` preview-confirm) on `built` stories; offers **🧭 Refine Epic** on `refined: false` epics instead of **➕ Queue Epic**; surfaces `draftDocs[]` (`status: draft`) continuation cards on **Work** (`UJ-1`). | `R3`, `R4`, `UJ-1`, `UJ-2`, `OKR-2` |
| **Guarded Script Confirmation Dialog** (`#overlayLayer`, `kind: "script-confirm"`) | Clicking any Tier-2 action (`🛠️ Refresh Setup…`, `🧹 Clean & Migrate v6…`, `✓ Mark Done…`, `🔄 Sync Tracker…`) | Shows plain summary, exact `uv run --no-cache` command, target paths, side-effects, `.bak` guarantee, and explicit **Confirm & Run** vs **Cancel** (or `unavailable-uv` fallback). | `R4`, `C1`, `C2`, `C4`, `UJ-3`, `OKR-3` |

### `OQ-2` UX Resolution (`_bmad/custom/rules.toml` surfacing — CLOSED `2026-12-01`)

- **Adopted resolution:** Keep `_bmad/custom/rules.toml` out of the main `#tab-project` flow by default to preserve `RD-8` anti-clutter and respect the PRD's `Later` deferral of a rules editor. When `v7Context.activeRulesCount > 0`, `#v7ContextCard` renders one collapsed neutral disclosure button (`#btnDisclosureActiveRules`, `▸ 📜 Active Rules (N)`, `expandedDisclosures` key `active-rules`) that reveals read-only path-pattern labels; when `0`, render nothing.

## Component Patterns

### 1. Active-Initiative Switcher (`#v7ContextCard` + `#v7InitiativeSelect`)

- **Visibility:** Rendered in `#tab-project` whenever `v7Context` indicates `workspaceMode !== "uninitialized"` and (`availableInitiatives.length > 0` or `workspaceMode !== "v6-legacy"` or `staleScripts.length > 0`). Hidden in pure `v6-legacy` workspaces so v6 UI stays unchanged.
- **Structure:**
  - Collapsible `.section-card` (`#v7ContextCard`, `#btnToggleV7Context` with `data-card-collapse="project-v7-context"` so `▸ Collapse All` / `▾ Expand All` on Project includes it).
  - Header: `🧭 Workspace & Initiative` on left; single status pill on right (`pill-accent` `v7` / `Worktree` / `Polyrepo` when healthy, `pill-warning` `⚠️ Setup Needed` when `v7-stale`, `pill-warning` `📦 v6 Migration` when migration candidate).
  - Control row: `<label for="v7InitiativeSelect" class="label-caps">🎯 Active Initiative</label>` paired with `<select id="v7InitiativeSelect" class="model-select" style="width:100%;">` listing all `availableInitiatives[]` formatted as `<containerBadge> <title> · <done>/<total> done` (e.g., `initiative-bmad-v7 · 0/4 done`, `program-core · 3/8 done`, `epic-auth (standalone)`, plus `🌐 All containers (unscoped)` as empty value `""` per `AD-23`).
  - **Utility action row & `OQ-2` disclosure:** Below `#v7InitiativeSelect` (or inside `#v7NoticeBox` when notices are active), a compact neutral `.btn` row offers **📊 Ticket Status** (Tier-1 `tickets-status`, auto-running `tickets.py status` with bounded output in `#v7Tier1Output`) and, when an external tracker integration (`trackerId` / `tickets.py pull|mirror`) is configured, **🔄 Sync Tracker…** (Tier-2 `tickets-pull` / `tickets-mirror` preview-confirm). When `v7Context.activeRulesCount > 0`, a collapsed neutral disclosure (`#btnDisclosureActiveRules`, `▸ 📜 Active Rules (N)`, `aria-expanded`) sits below to reveal read-only `_bmad/custom/rules.toml` patterns.
- **Interaction & Polling Guard (`AD-10`, `AD-23`):**
  - Opening or navigating `#v7InitiativeSelect` triggers the existing `selectOpenUntil` 15s guard so 5s background polls stash rather than resetting the dropdown mid-selection.
  - On `change`, the select temporarily sets `disabled = true` (`"Switching…"` subtitle) while calling `bmad_v7_action({ action: "switch-initiative", initiative })`.
  - Pure Node updates `<effectiveRoot>/_bmad/custom/config.user.toml` (`AD-23`) and immediately returns the re-scanned state; the panel clears `pendingWorkspaceState = null`, re-renders all 3 tabs scoped to the newly active initiative, updates `#projectSubtitle` to lead with `🎯 <activeInitiative>`, and shows toast `"🎯 Active initiative set to <name>"`.
  - On failure (e.g., symlinked `config.user.toml` or missing folder), `#v7InitiativeSelect` reverts to `v7Context.activeInitiative` and shows `.is-error` toast `"❌ Could not switch initiative: <message>"`.

### 2. Setup, Migration, Topology & `uv` Notices (`#v7NoticeBox`)

- **Visual geometry:** `{components.v7-notice-box}` (`bg-primary`, `3px solid` semantic left border, `0 6px 6px 0` radius, `8px 10px` padding).
- **Precedence (avoiding stacked banners):**
  1. **Workspace Link Error** (`workspaceLink` in `["missing", "missing_bmad", "invalid", "unreadable", "not_dir"]`): `--danger` left border, plain message naming the broken `bmad.workspace` or `commondir` path, neutral `↻ Retry Check` button.
  2. **Stale Scripts / Unanswered Questions** (`workspaceMode === "v7-stale"`): `--warning` left border, e.g., `"⚠️ 2 _bmad/ scripts differ from installed skills (1 setup question unanswered)."` + neutral `.btn` pair: `🔍 Check Setup` (Tier-1 `setup-status`) and `🛠️ Refresh Setup…` (Tier-2 `setup-refresh` preview).
  3. **v6 Migration Candidate** (`migrationCandidate === true`): `--warning` left border, `"📦 Legacy v6 _bmad/ artifacts can be cleaned up safely (.bak backup first)."` + `🔍 Check Migration` (`migrate-check`) and `🧹 Clean & Migrate v6…` (`migrate-clean` preview).
  4. **Missing `uv` Notice** (`uvAvailable === false`): Compact `{typography.micro}` line in `--text-secondary` (not an error box during passive scan, respecting `INV-2`): `"ℹ️ uv not detected — pure-Node scanning active; Python script actions require uv."`
- **Tier-1 Output Disclosure (`#v7Tier1Output`):** Running `setup-status`, `migrate-check`, or `tickets-status` updates a compact collapsible `#v7Tier1Output` inset (`{components.v7-tier1-output}`, `max-height: 160px`, with `✕ Dismiss` restoring focus to the triggering check button). If `uvAvailable === false`, Tier-1 script buttons display the calm `unavailable-uv` message inline inside `#v7Tier1Output` (or open `unavailable-uv` guidance) without spawning `uv`.

### 3. `built` vs. `done` Badges, `refined: false` Gates, Blockers & Sign-Off Controls

- **Status Badge Mapping (max 2 colored pills per card/row, always text-labeled):**
  - `done` → `.pill-success` `✓ done`
  - `built` → `.pill-warning` `🔨 built` (with subtle caption/tooltip `"Built — awaiting walkthrough or code review before marking done"`)
  - `in-review` → `.pill-warning` `👁 in-review`
  - `in-progress` → `.pill-accent` `⚙ in-progress`
  - `ready-for-dev` / `planned` / `draft` → `.pill-purple` `📋 ready` / `📝 draft`
  - `blocked` → `.pill-danger` `⛔ blocked` (accompanied by plain caption `"Blocked by: <after/blocked_reason>"`)
- **Epic Header (`refined: false` Gate):**
  - When `epic.refined === false`, the epic header renders `.pill-warning` `🧭 unrefined` beside its progress pill, and swaps the `➕ Queue Epic (N)` button for `🧭 Refine Epic` (`.btn`, launches `/bmad-agent-po "Refine epic <epic.slug> under <activeInitiative>: run the PRD judgment gate, write Requirements, and plan its stories"`).
  - Container type metadata (`program-*`, `standalone`, `backlog/`) renders in neutral `{typography.micro}` text under the epic title alongside story count (never adding a 3rd colored pill).
- **Story Row Metadata & `built` Workflow Controls:**
  - `hitl: true` shows `👤 HITL` (`pill-purple`, or suppressed to inline text `"· 👤 HITL check"` when 2 colored pills are already present on that row).
  - `tracker_id` / `tracker_status` (read-only) renders as neutral mono `{components.tracker-meta-line}`: `🔗 LIN-142 · In Review` (zero extra pill hue).
  - `story-*-plan.md` `## Code Review` unresolved findings render as a single compact warning line (`"🔍 Code Review: 2 open findings"`) inside the story row and full itemized list inside the `story` Focus View overlay.
  - When `s.smartStatus === "built"` (or `s.rawStatus === "built"`): action row displays neutral `.btn` buttons **🔎 Walkthrough** (`/bmad-walkthrough`), **🛡️ Code Review** (`/bmad-code-review`), and **✓ Mark Done…** (Tier-2 `tickets-mark` preview-confirm with `{ ref, status: "done" }`).
- **Project Metrics Strip, Reconciliation & Filter (`#metricsBreakdown`, `#projectReconcileCard`, `#storyStatusFilter`):**
  - `#metricsBreakdown` shows `✓ Done: N` (`pill-success`), `🔨 Built (Sign-off): N` (`pill-warning`), `👁 In Review: N` (`pill-warning`), `⚙ In Progress: N` (`pill-accent`), `📋 Backlog: N` (`pill-purple`), and `⛔ Blocked: N` (`pill-danger`, shown when `> 0`).
  - `#projectReconcileCard`: `#btnReconcileTrackers` remains the sole `.btn-primary` when `hasTrackerDrift` (`RD-5`). In v7 workspaces (`AD-24`, `OQ-1` closed), reconciling updates `plan-<id>-*.md` frontmatter (never injecting `status` into `tickets.toml` `[[entry]]` blocks) with `.bak` pre-snapshots under `workspaceMutationLock`, and `#reconciliationDiffCard` previews exact `plan-<id>-*.md` status transitions.
  - `#storyStatusFilter` includes: `all`, `open` (`!done`), `built` (`built` only), `blocked`, `unrefined` (epics/stories with `refined: false`), `reconciled`, and `done`.
- **Story Focus View (`#overlayLayer`, `targetType: "story"`):**
  - Extends existing `story` Focus View (`assets/panel.html:3494-3577`) with `built` sign-off buttons (**🔎 Walkthrough**, **🛡️ Code Review**, **✓ Mark Done…**), `⛔ blocked` dependency details, `👤 HITL` indicator, read-only `🔗 <tracker_id> · <tracker_status>`, and an itemized list of open `## Code Review` findings from `story-*-plan.md` when present.
- **Work & Queue Reflection (`RD-3`, `RD-9`):**
  - **Work (`#tab-work`):** Speaks pure human language. For a facilitated document with `status: draft` and open sections (`v7Context.draftDocs[]`, `UJ-1`), recommends `"Finish the open sections in <doc title>"` (with valid v7 `/bmad-*` skill in the Action Window). For a `built` story, recommends `"Review and sign off on <story title>"` (hiding raw `built` / `tickets.py` terms on the card; `Action Window` shows `/bmad-walkthrough` or `/bmad-code-review` + `Technical details`). For `refined: false` epic, recommends `"Plan and refine <epic title> before building"`.
  - **Queue (`#tab-queue`):** `#queueEpicPicker` labels unrefined epics `"(unrefined — refine first)"` so selecting one offers **🧭 Refine Epic** (`/bmad-agent-po`) instead of queueing unrefined coding tasks. Completed build steps for v7 stories mark `built` (`🔨 BUILT` `pill-warning`) instead of `done` until signed off; blocked tasks show `⛔ BLOCKED` (`pill-danger`) with prerequisite name and pause auto-advance if an unblocked prerequisite is missing. Queue Focus View (`queue-item` / `active-spotlight`) surfaces `built` / `blocked` / `hitl` context and sign-off prompts cleanly.

### 4. Guarded Script Confirmation Dialog (`#overlayLayer`, `kind: "script-confirm"`)

- **Unified Overlay Integration (`AD-17`, `AD-25`):**
  - Triggered by `openOverlay({ kind: "script-confirm", targetType: "v7-script", targetKey: actionId, previewPayload, triggerEl, triggerSelector })`.
  - Uses existing `#overlayLayer` (`role="dialog" aria-modal="true" aria-labelledby="overlayTitle"`) and `.overlay-card.is-action`.
  - `isOverlayOpen()` returns `true` for `kind === "script-confirm"`, freezing 5s background polls into `pendingWorkspaceState` (`AD-10`).
  - `reconcileActiveOverlay()` leaves `kind === "script-confirm"` open across background state refreshes (never auto-closing a user's pending confirmation).
  - Pressing `Escape`, clicking `✕`, clicking backdrop, or switching tabs (`switchTab`) cancels cleanly: **zero** mutating processes spawned, **zero** files modified, cached `confirmationToken` discarded, focus restored to `triggerEl` → `triggerSelector` → `#projectTabHeading`.
- **Dialog Anatomy (top to bottom):**
  1. **Header:** `#overlayTitle` (e.g., `Confirm: Refresh BMAD Setup`) + `#overlayCloseBtn` (`✕`, `aria-label="Cancel and close confirmation"`).
  2. **Safety Badge + Summary:** `{components.pill-warning}` (`⚠️ Mutates Workspace Files` or `🌐 External Tracker Sync`) + `#overlay-script-summary` in `{typography.overlay-body}`.
  3. **Exact Command Preview:** Label `Command to Execute` + read-only mono inset (`#overlay-script-command`) showing `uv run --no-cache <script> <args>` and `Working dir: <effectiveRoot>` (escaped via `escapeHtml()`).
  4. **Target Paths & Side Effects:** Scrollable inset (`max-height: 140px`) listing `targetPaths[]` and `sideEffects[]` + explicit `.bak` assurance line (`"🛡️ Pre-mutation .bak snapshots will be saved before writing tracker or plan files"`).
  5. **Action Row:**
     - `#overlay-btn-script-confirm` (`.btn.btn-primary`): `✓ Confirm & Run` (dispatches `bmad_v7_action({ action: "run-script", actionId, args, confirmed: true, confirmationToken, backup: true })`).
     - `#overlay-btn-script-cancel` (`.btn`): `✕ Cancel`.
- **`unavailable-uv` Variant inside `#overlayLayer`:**
  - When `uvAvailable === false` (returned by `preview-script` or `run-script` without spawning `uv`):
    - Renders `--warning` notice box inside `#overlayBody`: `"uv is required to run BMAD v7 Python scripts. Pure-Node scanning and initiative switching remain active."`
    - Shows copyable install hint (`https://docs.astral.sh/uv/`) with `📋 Copy Install URL` button (`.btn`) and `Close` button (`.btn`). Confirm button is omitted.

## State Patterns

| State | Surface | Visual & Behavioral Treatment |
| --- | --- | --- |
| **Pure v6 workspace (`v6-legacy`, no migration)** | `#tab-project`, `#tab-work` | `#v7ContextCard` omitted; `#storyStatusFilter` hides v7-only options or keeps standard v6 filter; 100% parity with `0.6.0` (`C5`). |
| **Cold / initial v7 scan** | `#v7ContextCard` | Renders `"Loading initiatives…"` only before first `currentState`; once loaded, populates `#v7InitiativeSelect`. |
| **No initiatives (`availableInitiatives: []`)** | `#v7ContextCard` | `#v7InitiativeSelect` shows `"No containers found under _bmad-output"` (disabled) + hint `"Run /bmad-agent-po or /bmad-build to start an initiative"`. |
| **Initiative switching (in flight)** | `#v7InitiativeSelect` | Disabled during `bmad_v7_action`; `selectOpenUntil` cleared on `change`; immediate scan replaces `pendingWorkspaceState` on completion. |
| **Worktree read-only personal config** | `#v7ContextCard` | Displays `"Linked worktree · personal config inherited read-only from main checkout"` when `configUserReadOnly === true`. |
| **Background poll while `<select>` or `script-confirm` open** | `#v7InitiativeSelect` / `#overlayLayer` | `isUserInteractingWithForm()` returns `true` (`selectOpenUntil` or `isOverlayOpen()`), stashing updates in `pendingWorkspaceState`; flushed on close/commit (`<= 100ms`). |
| **Preview loading (`K0 -> K1`)** | `#overlayLayer` | Clicking `…` button opens `#overlayLayer` immediately with `"🔍 Preparing script preview…"` + `Cancel` button (non-blocking), transitioning smoothly to preview details once `preview-script` resolves. |
| **Preview dismissed (`Escape` / `✕` / `Cancel`)** | `#overlayLayer` | Zero mutating calls made; `pendingWorkspaceState` flushes cleanly; focus returns to originating trigger button. |
| **Executing Tier-2 script (`K2`)** | `#overlayLayer` | `#overlay-btn-script-confirm` disabled (`"⏳ Running…"`), `#overlayCloseBtn` and `Escape` guarded or warn while subprocess is active, preventing double-submit. |
| **Script execution success (`K3-ok`)** | `#overlayLayer` + Toast | If `output` is empty/short, closes overlay, refreshes workspace state, restores focus, and shows `"✅ <action> completed"`. If multi-line report exists, shows bounded output view with `✓ Done` close button. |
| **Script execution error (`K3-err`)** | `#overlayLayer` | Keeps overlay open with `--danger` `role="alert"` error box showing bounded message/stderr; state stays consistent; `Close` dismisses safely. |
| **`uv` missing (`unavailable-uv`)** | `#v7ContextCard` + `#overlayLayer` | Passive scans never error (`INV-2`); explicit script trigger displays calm `unavailable-uv` guidance with zero `uv` subprocess spawned (`OKR-3`). |

### Keyframe Storyboard: Tier-2 Script Preview-Confirm (`K0` -> `K1` -> `K2` -> `K3`)

- **`K0` (User clicks `🛠️ Refresh Setup…`):** Button records `triggerEl`; `#overlayLayer` opens immediately in `Preparing Preview` state (`Cancel` focused/enabled); `bmad_v7_action({ action: "preview-script", actionId: "setup-refresh" })` runs with zero writes.
- **`K1` (Preview Ready):** `#overlayBody` renders summary, `uv run --no-cache` command, `targetPaths`, `.bak` assurance, `✓ Confirm & Run` (`.btn-primary`), and `✕ Cancel` (`.btn`); `getOverlayFocusableElements()` traps Tab; background 5s polls stash.
- **`K2` (User clicks `✓ Confirm & Run`):** Confirm button disables (`⏳ Running…`); `bmad_v7_action({ action: "run-script", actionId: "setup-refresh", confirmed: true, confirmationToken, backup: true })` executes under `workspaceMutationLock` (`AD-24`).
- **`K3` (Settled):** Fresh `ScanResult` arrives, `pendingWorkspaceState = null`, stale banner clears if scripts now match, overlay closes (or shows output summary with `✓ Done`), focus restores to `#v7ContextCard`, and toast confirms `"✅ BMAD setup refreshed"`.

## Microcopy and Accessibility

| Do (v7 Cockpit Voice) | Don't |
| --- | --- |
| `🔨 built · awaiting sign-off` | Fold `built` into `✓ done` or write `"status=built"` |
| `🧭 unrefined` + `🧭 Refine Epic` | Show `➕ Queue Epic` on an unrefined epic or emit `/bmad-build` |
| `🛠️ Refresh BMAD Setup…` (trailing ellipsis for confirm modal) | Run `setup.py` silently on click without preview (`INV-1`) |
| `"uv not found — pure-Node scanning active; install uv to run BMAD Python scripts."` | Crash or show red fatal error when `uv` is absent (`INV-2`) |
| `"Review and sign off on <story title>"` (on **Work**) | Expose `tickets.py mark` or `refined: false` tokens on **Work** (`RD-3`) |

- **Keyboard & Focus:** `#v7InitiativeSelect` uses native `<select>` with `<label for="v7InitiativeSelect">`. Every badge is non-interactive text (`<span>`), never clickable except inside card focus triggers where `isInteractiveDescendantClick` protects buttons/selects. Every action button is a native `<button type="button">` with `aria-label` when concise. `script-confirm` inherits `#overlayLayer`'s `role="dialog"`, `aria-modal="true"`, `aria-labelledby="overlayTitle"`, visible-only Tab trap, capture-phase `Escape` close, and focus restoration (`AD-17`).
- **Live Announcements:** Initiative switch success/error, Tier-1 check completion, and Tier-2 completion/failure announce via `#toastBanner` (`role="status"` / `role="alert"`).
- **Reduced Motion:** No new animations introduced; inherits `@media (prefers-reduced-motion: reduce)`.

## Key Flows

### Flow 9 — `UJ-3`: Maya switches active initiative and refreshes stale scripts safely

1. In **Project**, Maya opens `#v7InitiativeSelect` inside `#v7ContextCard` (`selectOpenUntil` holds 5s background polls at bay). She picks `initiative-bmad-v7`.
2. `bmad_v7_action({ action: "switch-initiative", initiative: "initiative-bmad-v7" })` writes `active_initiative = "initiative-bmad-v7"` to `_bmad/custom/config.user.toml` in pure Node (`AD-23`) and re-scans. All three tabs update to `initiative-bmad-v7`, and `#projectSubtitle` leads with `🎯 initiative-bmad-v7 · …` so narrow docks never truncate the initiative name.
3. `#v7NoticeBox` flags `⚠️ 2 _bmad/ scripts differ from installed skills`. Maya clicks **🔍 Check Setup** (Tier-1 `setup-status`, printing bounded output in `#v7Tier1Output`), then clicks **🛠️ Refresh Setup…**.
4. `#overlayLayer` (`kind: "script-confirm"`) opens with the exact `uv run --no-cache` command, target `_bmad/scripts/` paths, `.bak` assurance, and **✓ Confirm & Run**.
5. **Climax:** Maya clicks **✓ Confirm & Run** (with `confirmationToken`). `setup.py` refreshes `_bmad/`, the stale notice clears, `#v7ModePill` turns `pill-accent` (`v7 · Worktree`), and a toast confirms `"✅ BMAD setup refreshed"`.
   - *Failure / Cancel:* Pressing `Escape` or **Cancel** mid-preview spawns zero processes and leaves `_bmad/` untouched. If `uv` is missing, the dialog renders the calm `unavailable-uv` guidance while initiative switching continues working in pure Node.

### Flow 10 — `UJ-2`: Devon walks a `built` story through sign-off without inflating `done`

1. A builder finishes story `1.2` via `/bmad-build`; `plan-1-2-*.md` frontmatter reads `status: built`.
2. In **Project**, `#metricsBreakdown` shows `✓ Done: 0` and `🔨 Built (Sign-off): 1` (`pill-warning`), keeping Smart AI Progress at `0%` delivered until sign-off (`OKR-2`).
3. Devon expands the epic and sees `1.2` badged `🔨 built` with three neutral buttons: **🔎 Walkthrough**, **🛡️ Code Review**, and **✓ Mark Done…**. (Meanwhile, **Work** proposes `"Review and sign off on Story 1.2"` in plain words.)
4. Devon runs **🔎 Walkthrough** or **🛡️ Code Review** in a clean session, verifies everything passes, and clicks **✓ Mark Done…**.
5. **Climax:** `#overlayLayer` (`script-confirm`) previews `tickets.py mark 1.2 done` (`plan-1-2-*.md: built → done` + `.bak` pre-snapshot). Devon clicks **✓ Confirm & Run**, `1.2` transitions to `✓ done` (`pill-success`), and Smart AI Progress advances cleanly.
   - *Failure:* If `uv` is absent when clicking **✓ Mark Done…**, the dialog presents the `unavailable-uv` fallback with zero processes spawned; Devon can still use **⚡ Reconcile Trackers** (`bmad_reconcile_trackers`) in pure Node (`AD-24`).

### Flow 11 — Sofia & Alex handle an unrefined (`refined: false`) epic & blocked dependency

1. In **Project**, `epic-panel-v7-cockpit-script-bridge` has `refined: false` and `after: [epic-bmad-config-workspace-resolution, epic-fractal-tree-built-lifecycle]`.
2. Its epic header displays `🧭 unrefined` (`pill-warning`), its action button reads **🧭 Refine Epic** instead of **➕ Queue Epic**, and its gated starter story `4.1` carries `⛔ blocked` (`"Waiting on: epic-bmad-config-workspace-resolution, epic-fractal-tree-built-lifecycle"`).
3. **Climax:** Clicking **🧭 Refine Epic** launches `/bmad-agent-po` in a new session to refine requirements and slice stories before any build prompt is ever queued (`OKR-2`).

## Mockups and Visual References

- Interactive Prototype (Palette C Dark & Light toggle, all 4 additions + `unavailable-uv` & `script-confirm` overlay): [v7-cockpit-prototype.html](./mockups/v7-cockpit-prototype.html)

> **Spines win on conflict:** This `EXPERIENCE.md` and the inherited `DESIGN.md` win over any visual approximation in `mockups/v7-cockpit-prototype.html`.
