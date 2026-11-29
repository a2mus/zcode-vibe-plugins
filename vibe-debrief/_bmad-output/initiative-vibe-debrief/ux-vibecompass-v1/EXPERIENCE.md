---
name: VibeCompass
status: final
sources:
  - ../../../planning-artifacts/prd-vibecompass-v1.md
  - ../brainstorm-rethink-vibe-debrief-from-scratch/brainstorm-rethink-vibe-debrief-from-scratch.md
updated: 2026-11-29
---

# VibeCompass v1 — Experience Spine

> Information architecture, interaction model, state machine, accessibility, and user journeys for VibeCompass v1 (`FR-1`–`FR-14`). Visual tokens and component appearance live in [DESIGN.md](./DESIGN.md).

## Foundation

Multi-surface developer comprehension system embedded in ZCode (`C1`–`C6`):

1. **Primary Surface — Ultra-Minimal Calm HUD (`320–460px` sidebar):** Isolated MCP App iframe (`text/html;profile=mcp-app`, `_meta["zcode/csp"].unsafeEval: false`) communicating exclusively via `window.parent.postMessage` JSON-RPC 2.0. Quiet/collapsed on routine edits; presents one focal view at a time with generous breathing room.
2. **Expanded Surface — Wide On-Demand Canvas (`>= 740px` ZCode main stage):** Expands on a single user pull (`Expand Canvas ↗` or clicking any map/inspector action) into a breathable 2-pane spatial workspace (`flow-canvas` + anchored drawer/code proof).
3. **Offline Surface — Standalone HTML Export:** Self-contained `.html` snapshot readable in any desktop browser with zero external requests, carrying the 3-Notch Zoom Dial, interactive flow map, Study Guide cards, and live-resolved Dark/Light styling.

[DESIGN.md](./DESIGN.md) owns all visual tokens (`{colors.*}`, `{typography.*}`, `{rounded.*}`, `{spacing.*}`, `{components.*}`). Night-Watch Dark is the default; Field Desk Light syncs automatically via host theme notifications and `prefers-color-scheme: light`.

Governing UX invariants (`prd-vibecompass-v1.md` `RULE-1`–`RULE-3`, `C1`–`C6`):
- **Never lie about the code (`RULE-1`):** Every node, edge, and concept link anchors directly to live git/files on disk (`<file>:<line>`), stamped with a git-hash freshness lock.
- **Never waste a read (`RULE-2`):** Zero paraphrasing of what the AI chat already said, zero blocking pre-flight nags, and zero routine-turn popups.
- **Leave you smarter than yesterday (`RULE-3`):** Repo-anchored Study Guide cards and 20-second Museum Audio Guide exhibits teach the real techniques inside *this* project with zero manual upkeep.
- **Zero-AI-Chat Capability (`FR-6`):** Repo Overview, Live Change Inspector, and Project Study Guide derive directly from git and disk files even when no AI chat is active.

## Information Architecture

| Surface | Reached From | Purpose | Requirements Covered |
| --- | --- | --- | --- |
| **Day-1 Repo Overview** | Fresh install open / `Home` / Cold-Start Recap | Calm 1-glance orientation of the current repo + `{components.primary-action-stack}` (`Explain what just changed`, `Learn the concepts used here`, `Explain this`) | `FR-1`, `FR-2`, `FR-14` |
| **Quiet Ambient HUD** | Routine edits / dismissing milestone or focal view | Minimal collapsed `{components.calm-ambient-strip}` staying out of the way until a Milestone, Cold-Start, or user Pull occurs | `FR-3`, `FR-5`, `FR-14` |
| **Live Change Inspector** | `Explain what just changed` / `{components.milestone-banner}` | Live git/file change breakdown with `{components.zoom-dial}` (`Plain Why` → `Concrete Flow` → `Exact Code`), 1-click `{components.file-line-link}` proof, and `{components.freshness-pulse}` | `FR-4`, `FR-5`, `FR-6`, `FR-7`, `FR-8`, `FR-9` |
| **Project Study Guide** | `Learn the concepts used here` / link inside `{components.curator-drawer}` | Living repo-anchored `{components.study-guide-grid}` of `{components.concept-card}`s tied straight to live demonstrating `<file>:<line>` code | `FR-10`, `FR-11` |
| **Museum Audio Guide Drawer** | Tap any file, symbol, node, or recent change (`Pull-on-Confusion`) | Anchored 20-second 3-beat curator card (`{components.curator-drawer}`): why it exists, underlying concept, connections + optional speech toggle | `FR-4`, `FR-11`, `FR-13` |
| **Private `Explain this` Side-Channel** | `Explain this` button / click any confusing AI reply, symbol, or node | Isolated Q&A `{components.explain-drawer}` scoped to the active artifact; completely detached from main AI coding thread | `FR-12`, `FR-13` |
| **Wide On-Demand Canvas** | `Expand Canvas ↗` in `{components.calm-header}` or inspector expand trigger | Spacious `>= 740px` 2-pane `{components.wide-canvas-shell}` rendering full `{components.flow-canvas}` side-by-side with `{components.curator-drawer}`, `{components.code-proof-pane}`, or `{components.explain-drawer}` | `FR-3`, `FR-4`, `FR-8` |
| **Settings & Export Popover** | `⚙` in `{components.calm-header}` | Compact `{components.settings-popover}` for Theme, Language, and `Export Offline HTML` | `C1`, `C6` |

**Navigation & Surface Closure:**
- Every `FR-1`–`FR-14` requirement lands in a single-depth surface reachable in `<= 1` click from Day-1 Overview or direct artifact click — zero nested tab bars, zero modal stacks deeper than one popover/drawer, and zero memorized slash commands (`FR-13`).
- Switching into **Wide On-Demand Canvas** preserves active `{components.zoom-dial}` notch, selected node/file, and open `{components.explain-drawer}` state seamlessly.
- Note on visual references: `ux-vibecompass-v1` is a clean-slate v1 UX specification derived directly from the intent doc and PRD; no legacy v0.4.0 mockups apply, and `DESIGN.md` + `EXPERIENCE.md` are the sole normative contract.

## Voice and Tone

All copy uses plain, direct active sentences free of plugin or framework jargon (`C3`). Technical identifiers (`file.mjs:42`, symbol names) appear untouched as clickable code anchors — never disguised or rewritten into vague metaphors.

| Do (VibeCompass Copy) | Don't (Banned in v1) |
| --- | --- |
| `Explain what just changed` | `View X-Ray Diff Debrief` |
| `Learn the concepts used here` | `Open STE-80 Pedagogical Rungs` |
| `Explain this` | `Ask the Decoder / Vibe Mentor` |
| `Live on disk · commit a4ae3d5` | `Telemetry Synced (Score: 4/5)` |
| `Files edited on disk — click to refresh` | `Stale state warning: git tree hash mismatch` |
| `Private to you — never sent to your main coding chat.` | `Isolated ephemeral LLM context channel active.` |

## Component Patterns

Behavioral rules for every component defined in [DESIGN.md](./DESIGN.md#components):

| Component | Surface | Behavioral Rules |
| --- | --- | --- |
| `calm-header` | Global (HUD & Wide) | Sticky `44px` strip with brand title, truncated repo/branch pill, `Expand Canvas ↗` (or `Dock to Sidebar` when expanded), and `⚙` (`aria-expanded`). Never wraps controls off-screen at `320px`. |
| `calm-ambient-strip` | Calm HUD | Default resting state during routine turns; displays live/stale dot + short status (`Live on disk · Quiet`). Clicking expands Day-1 Overview or latest Milestone; zero unsolicited toast/popup. |
| `repo-overview-card` | Day-1 / Cold-Start | Renders immediately on fresh install with zero setup (`FR-1`): repo name, active branch/commit, `{components.freshness-pulse}`, and a 2-sentence auto-derived project summary from disk (`README`/entry files/git). |
| `primary-action-stack` | Day-1 Overview | Renders the exact 3 actions (`Explain what just changed`, `Learn the concepts used here`, `Explain this`) in vertical stack order (`Enter`/`Space`/click opens the target focal view). |
| `freshness-pulse` | Global (Cards & Maps) | Computes digest against live git HEAD + working-tree mtime/hash. Flips border from crisp `solid` (`Live`) to `dashed` dimmed (`Edited on disk`) in `<500ms` on out-of-band disk edits; clicking stale pill re-derives immediately (`FR-5`, `FR-9`). |
| `zoom-dial` | Live Change Inspector & Wide Canvas | 3-notch segmented control (`Plain Why` \| `Concrete Flow` \| `Exact Code`) supporting click and `ArrowLeft`/`ArrowRight` keys (`FR-8`). Switches views locally without re-running AI; preserves currently selected node/file across notches. |
| `change-inspector` | Calm HUD & Wide Canvas | Hosts `{components.zoom-dial}`, back navigation to Overview, `{components.freshness-pulse}`, and active notch body. Works 100% offline/without AI chat by reading git status, commits, and working-tree files (`FR-6`). |
| `flow-canvas` | `Concrete Flow` & Wide Canvas | Visuals-first spatial SVG (`FR-4`): renders crisp nodes (capped at `<= 6` primary nodes in `320–460px` sidebar, expanded cleanly on `>= 740px` Wide Canvas) and numbered directional arrows (`1..N`). Clicking a node or arrow highlights its path and opens `{components.curator-drawer}` or `{components.code-proof-pane}` — zero prose overlay before click. |
| `code-proof-pane` | `Exact Code` & Wide Canvas | Renders focused hunks around the changed lines for the selected node or active change (never an unanchored 500-line dump) with `{components.file-line-link}` jump buttons. |
| `file-line-link` | Global (Inspector, Study Guide, Curator, Explain) | Clickable monospace `<file>:<line>` pill (`FR-7`). Activating opens the exact file and line in the host editor (or copies/scrolls to snippet in Standalone HTML Export). |
| `curator-drawer` | Museum Audio Guide (Overlay / Split Pane) | Triggered by tapping any file, symbol, node, or recent change (`FR-11`). Displays bounded ~20-second plain-English summary in 3 beats: **Why it exists**, **Concept / Technique** (links directly into `{components.study-guide-grid}`), and **Connects to** (clickable neighbor links + `{components.file-line-link}`). Includes user-triggered `Listen` audio toggle (`window.speechSynthesis`, never auto-plays) and `Ask about this →` handoff to `{components.explain-drawer}`. |
| `study-guide-grid`, `concept-card` | Project Study Guide | Auto-derived from codebase imports, patterns, and git history with zero manual upkeep (`FR-10`). Each `{components.concept-card}` names one real technique used in *this* repo, explains it plainly, and embeds 1–3 live `{components.file-line-link}` anchors. Quietly offers `Already know this` (collapses card to a muted single-line reference pill, reversible anytime — `OQ-1` proposal). |
| `explain-drawer` | Private Side-Channel | Scoped to active file, symbol, node, or confusing AI reply (`FR-12`). Sends queries solely to the side-channel handler — **never** emits `ui/message` into the main coding AI thread. Displays `Private · Isolated from main chat` header, suggested starter chips (`Why is this needed?`, `Walk me through line by line`), answer with clickable `{components.file-line-link}` proof, and free-text input. |
| `milestone-banner` | Calm HUD | Appears only on **Milestone Checkpoints** (multi-file feature/fix completion) or **Cold-Start / Resume Recaps** (`FR-14`). Offers `Explain what just changed` and `Dismiss`; auto-clears once inspected. |
| `wide-canvas-shell` | Main ZCode Stage / Export | `>= 740px` layout placing `{components.flow-canvas}` beside an anchored right pane (`{components.curator-drawer}`, `{components.code-proof-pane}`, or `{components.explain-drawer}`) so developers read map + proof side-by-side without scrolling back and forth. |
| `settings-popover` | Header `⚙` | Opens/closes on click, outside click, or `Escape` (returning focus to `⚙`). Contains Theme (`Auto` / `Night-Watch Dark` / `Field Desk Light`), Language, and `Export Offline HTML`. |
| `status-toast` | Global | Polite `aria-live="polite"` status pill confirming `Exported HTML`, `Refreshed from disk`, or actionable `Retry` on side-channel timeout (`15,000ms`). |

## State Patterns

| State | Surface | Treatment |
| --- | --- | --- |
| **Fresh install / Day-1 cold open** | Day-1 Repo Overview | Opens straight to `{components.repo-overview-card}` + 3 `{components.primary-action-stack}` buttons derived from disk (`FR-1`, `FR-2`). Zero wizard, zero modal gate. |
| **Routine small edit** | Quiet Ambient HUD | Collapses to `{components.calm-ambient-strip}` (`Live on disk · Quiet`). Zero popups, zero chat summary echo (`FR-14`, `SM-5`, `SM-6`). |
| **Milestone Checkpoint landed** | Calm HUD | Surfaces single calm `{components.milestone-banner}` summarizing scope (`4 files updated across auth flow`) with `Explain what just changed` CTA. |
| **Cold-Start / Repo Resume** | Day-1 Overview / Banner | Detects elapsed gap since last session; surfaces calm recap of recent commits + `{components.primary-action-stack}` (`FR-14`). |
| **Out-of-band disk edit (Stale)** | Any Map or Inspector | `{components.freshness-pulse}` border flips from solid emerald to dashed dimmed amber (`0.78` opacity) within `500ms`; clicking `Refresh` re-parses git/disk (`FR-5`, `FR-9`). |
| **Zero-AI-Chat / Legacy repo / PR review** | Live Change Inspector & Study Guide | Runs 100% from git log, diff, and AST/file scan (`FR-6`, `FR-10`). `Explain this` clearly states if no AI model key is configured and still offers deterministic structural facts + file links (`OQ-5`). |
| **Clean working tree (no uncommitted changes)** | Live Change Inspector | Automatically inspects the most recent git commit (`HEAD`) with commit message/hash badge instead of showing an empty "no changes" dead-end. |
| **Empty / trivial repo (single README)** | Study Guide / Overview | `{components.study-guide-grid}` shows `"No multi-file patterns detected yet — cards appear automatically as your codebase grows."` with zero blank boxes. |
| **`Explain this` loading / error / timeout** | `explain-drawer` | Shows subtle inline thinking indicator inside the drawer; on `15,000ms` timeout or offline error, keeps user prompt intact and offers `Retry` + clickable deterministic `{components.file-line-link}` anchors. |
| **Reduced motion (`prefers-reduced-motion: reduce`)** | Global | Disables edge-flow pulse animations, zoom-dial slide transitions, and drawer fades; switches state immediately. |
| **Light / Dark theme switch** | Global | Host notification or `settings-popover` toggle updates CSS variables, SVG node/edge strokes, and canvas dots instantaneously. |

## Interaction Primitives

- **3-Notch Zoom Dial (`zoom-dial`):** One horizontal gesture or `ArrowLeft`/`ArrowRight` glides across `Plain Why` → `Concrete Flow` → `Exact Code` without losing the selected file/node context.
- **Visuals-First, Prose-on-Click (`flow-canvas` → `curator-drawer`):** Maps never pre-load walls of text; tapping any node, edge, file, or symbol opens its 20-second Museum Audio Guide drawer.
- **Zero-Memorization Pull (`FR-13`):** Every confusing artifact (AI message, changed file, map node, symbol chip) carries a direct click path into `{components.curator-drawer}` or `{components.explain-drawer}` — no `/commands` or special syntax required.
- **One-Click Wide Expansion (`FR-3`):** `Expand Canvas ↗` promotes the narrow sidebar view onto the wide workspace stage (`>= 740px`), preserving full continuity.
- **Keyboard Navigation:** Logical `Tab` order top-to-bottom; `Enter`/`Space` activate actions, nodes, `{components.file-line-link}` chips, and `{components.concept-card}`s; `ArrowLeft`/`ArrowRight` operate `{components.zoom-dial}`; `Escape` closes `{components.explain-drawer}`, `{components.curator-drawer}`, or `{components.settings-popover}` and restores focus to the trigger.
- **Explicitly Banned Patterns:** Fixed 4-card per-turn template, personas, internal framework jargon (`STE-80`, `Rungs`, `Diff`, `Decoder`, `Debrief`), blocking pre-flight nag-gates, repeating chat prose, manual Study Guide curation forms, and `eval`/`new Function`/inline `onclick=`.

## Accessibility Floor

- **Landmarks & Live Regions:** `<header>` for `{components.calm-header}`, `<main>` for active focal surface, `role="radiogroup"` / `role="radio"` (`aria-checked`) on `{components.zoom-dial}`, `role="complementary"` on `{components.explain-drawer}`, `role="status"` (`aria-live="polite"`) on `{components.freshness-pulse}` transitions and `{components.status-toast}`.
- **Full Keyboard Parity (HUD, Wide Canvas, Offline HTML):** Every SVG node/edge, `{components.file-line-link}`, `{components.concept-card}`, and action button is keyboard focusable (`<button>` or `tabindex="0"` + `role="button"`), supports `Enter`/`Space`, and shows a `>= 3:1` `:focus-visible` ring.
- **Color-Blind & Wordless Legibility (`SM-2`, `SM-3`):** `{components.freshness-pulse}` encodes Live vs. Stale through **stroke style + opacity + icon** (`1.5px solid` + steady circle vs. `1.5px dashed` + `0.78` opacity + refresh icon), never color alone.
- **Audio Optionality:** Museum Audio Guide Web Speech narration is strictly opt-in per click (`Listen` / `Stop`) and mirrors the visible 3-beat text card.

## Inspiration & Anti-patterns

Lifted directly from `brainstorm-rethink-vibe-debrief-from-scratch.md`:
- **Lifted from Museum Audio Guide:** Tap any exhibit (file, symbol, node) for a crisp 20-second plain-English curator story (*why it exists, underlying concept, what it connects to*) without reading an entire textbook.
- **Lifted from Car Windshield HUD:** Stays invisible during smooth driving; projects calm, glanceable signals only when conditions change or the driver looks.
- **Lifted from Illustrated Field Guide:** Anchored permanently to the codebase rather than ephemeral chat turns, auto-updating as the repo grows.
- **Rejected — Legacy v0.4.0 Cockpit Bloat:** Fixed 4-card stacked layout, persona badges (`Vibe Mentor`), framework jargon (`STE-80`, `Rungs`), and auto-firing turn recaps on trivial edits (`C3`, Won't Do).
- **Rejected — Pre-Flight Nag-Gates:** Blocking a developer before AI writes code interrupts flow; VibeCompass stays quiet-by-default and pull-first (`C4`).

## Responsive & Platform

| Surface Envelope | Width | Layout Rules |
| --- | --- | --- |
| **Calm HUD Sidebar** | `320px–460px` | Single-column vertical flow, `16px` padding, `<= 6` nodes in `{components.flow-canvas}` (`460px` viewBox), drawers stack smoothly below active map; `file-line-link` chips wrap cleanly with `overflow-wrap: anywhere` (zero horizontal scroll). |
| **Wide On-Demand Canvas** | `740px–959px` | Top header + `{components.zoom-dial}`, full-width `{components.flow-canvas}` (`760px` viewBox) with anchored drawer stacked directly underneath at generous width. |
| **Wide On-Demand Canvas (Split)** | `>= 960px` | 2-pane spatial split: `~62%` `{components.flow-canvas}` / `code-proof-pane` on the left, `~38%` anchored `{components.curator-drawer}` or `{components.explain-drawer}` on the right. |
| **Standalone Offline HTML** | Desktop browser (`max-width: 1080px`) | Mirrors Wide Canvas split layout with local `zoom-dial`, `flow-canvas`, `study-guide-grid`, and `prefers-color-scheme` dark/light parity. |

## Key Flows

### Flow 1 — Elena: Day-1 Zero-Setup Orientation & 3 Plain Actions (`FR-1`, `FR-2`, `SM-1`)
*Protagonist:* Elena, an everyday full-stack developer installing VibeCompass for the first time on an unfamiliar TypeScript API repo. *Goal:* Understand the repo and inspect the latest commit in under 60 seconds with zero setup.

1. Elena installs VibeCompass and opens the ZCode side panel. No setup wizard, API-key nag, or tutorial modal appears.
2. **Day-1 Repo Overview** opens immediately: `{components.repo-overview-card}` displays the repo name (`orders-api`), branch (`main · 8f2c11d`), solid green `{components.freshness-pulse}` (`Live on disk`), and a 2-sentence plain summary derived from `package.json`, entrypoints, and recent git history.
3. Below the overview, `{components.primary-action-stack}` offers exactly three plain buttons: **`Explain what just changed`**, **`Learn the concepts used here`**, and **`Explain this`**.
4. **Climax beat:** Elena clicks **`Explain what just changed`** and immediately sees the last commit broken down at the `Plain Why` notch, clicks `Expand Canvas ↗` to inspect the 4-node flow map on the wide workspace stage, and opens `src/routes/checkout.ts:38` in one click — achieving clarity with zero plugin jargon on screen.
- *Failure / fallback path:* If the folder has no git history yet, `{components.repo-overview-card}` anchors to file mtimes on disk and keeps `Learn the concepts used here` and `Explain this` fully active.

### Flow 2 — Marcus: Live Change Inspector, 3-Notch Zoom Dial & 0.5s Freshness Pulse (`FR-3`–`FR-9`, `SM-2`, `SM-3`)
*Protagonist:* Marcus, a skeptical senior engineer reviewing a 5-file PR branch locally with AI chat closed. *Goal:* Verify what changed, trace data flow, inspect exact lines, and catch an out-of-band edit immediately.

1. With the AI chat closed, Marcus opens VibeCompass and clicks **`Explain what just changed`** (`FR-6`).
2. `{components.change-inspector}` opens at **`Plain Why`** showing two concrete bullet decisions tied to `retryQueue.ts` and `dbPool.ts` (zero filler).
3. Marcus slides `{components.zoom-dial}` to **`Concrete Flow`**: `{components.flow-canvas}` renders a 5-node spatial diagram with numbered edges (`1` → `5`) and zero overlaid prose (`FR-4`, `SM-2`). He clicks node `3` (`backoffPolicy`), opening `{components.curator-drawer}` on the right of `{components.wide-canvas-shell}` (`FR-3`).
4. Marcus slides `{components.zoom-dial}` to **`Exact Code`**, verifies the 12 changed lines in `{components.code-proof-pane}`, and clicks `{components.file-line-link}` (`src/queue/backoff.ts:64`) to jump directly to his editor (`FR-7`, `FR-8`).
5. **Climax beat:** Marcus tweaks line `67` manually in his IDE. Within half a second, `{components.freshness-pulse}` and the `{components.flow-canvas}` border flip from solid emerald to **dashed dimmed amber** (`FR-5`, `FR-9`, `SM-3`). Marcus sees the map is stale in 0.5s without reading a word, clicks the dashed pulse pill, and the flow updates to match disk.
- *Failure / fallback path:* If git CLI is unavailable or a file becomes unreadable, `{components.freshness-pulse}` switches to a rose warning state naming the unreadable path rather than displaying cached data as live.

### Flow 3 — Samira: Project Study Guide & Museum Audio Guide (`FR-10`, `FR-11`, `SM-4`)
*Protagonist:* Samira, a solo product developer adding background job workers to her app for the first time. *Goal:* Grasp the underlying concurrency patterns in her own project without getting lost in generic web docs.

1. After her coding agent wires up an idempotency key and exponential backoff, Samira clicks **`Learn the concepts used here`**.
2. `{components.study-guide-grid}` displays auto-derived `{components.concept-card}`s for *this* repository (`Idempotency Key`, `Exponential Backoff`, `Atomic File Rename`), each embedding clickable `{components.file-line-link}` proof lines directly in Samira's files (`FR-10`).
3. **Climax beat:** Samira returns to the flow map and taps `workerLock.ts` — opening the **Museum Audio Guide** (`{components.curator-drawer}`) with a 20-second 3-beat card (`FR-11`, `SM-4`): *Why it exists* (prevents two workers claiming the same invoice), *Concept / Technique* (links straight to `Idempotency Key` in her Study Guide), and *Connects to* (`claimJob` → `markPaid`). She taps `Listen` briefly while scanning the code, then taps `Already know this` on `Atomic File Rename` to quietly tuck it away (`OQ-1`).
- *Failure / fallback path:* On a brand-new 1-file repo with no distinct patterns yet, `{components.study-guide-grid}` shows an honest empty note explaining that concept cards appear automatically as patterns land.

### Flow 4 — Devon: Private `Explain this` Side-Channel & Quiet-by-Default Rhythm (`FR-12`, `FR-13`, `FR-14`, `SM-5`, `SM-6`)
*Protagonist:* Devon, a developer deep in flow fixing CSS layout and unit tests while an AI agent assists. *Goal:* Stay undisturbed on routine turns, then privately ask a "basic" question without polluting the agent's context.

1. Devon runs four rapid single-file test and CSS edits with the agent. VibeCompass stays collapsed in `{components.calm-ambient-strip}` (`Live on disk · Quiet`) — zero popups, zero chat repeats (`FR-14`, `SM-5`, `SM-6`).
2. On turn 5, a 4-file auth middleware refactor lands. `{components.milestone-banner}` surfaces calmly once in the HUD (`Auth middleware updated across 4 files · Explain what just changed`).
3. Devon sees a confusing `crypto.timingSafeEqual` call in the AI's reply. Without typing any slash command (`FR-13`), Devon clicks **`Explain this`** directly on the symbol/reply.
4. **Climax beat:** `{components.explain-drawer}` opens with the badge `Private · Isolated from main chat` (`FR-12`). Devon asks *"Why can't I just use `===` on two token strings?"* and receives a 4-line plain explanation with a link to `src/auth/verify.ts:29`. The main coding AI thread stays completely untouched and ready for the next build prompt.
- *Failure / fallback path:* If the side-channel model request times out (`15,000ms`) or lacks an API key, `{components.explain-drawer}` keeps Devon's question intact, offers `Retry`, and still surfaces the local `{components.file-line-link}` references (`OQ-5`).

### Flow 5 — Priya: Wide On-Demand Canvas & Cold-Start Resume Recap (`FR-3`, `FR-14`)
*Protagonist:* Priya, returning to a service repository after two weeks away to ship a release. *Goal:* Re-orient across recent teammate commits and export a shareable offline walkthrough.

1. Priya reopens the repo after 14 days. VibeCompass detects the cold start (`FR-14`) and surfaces a calm **Resume Recap** inside `{components.repo-overview-card}` summarizing the 3 commits merged while she was away.
2. Priya clicks **`Explain what just changed`** and hits **`Expand Canvas ↗`**.
3. **Climax beat:** `{components.wide-canvas-shell}` opens across the wide main stage (`>= 960px`, `FR-3`), rendering the 6-node cross-service flow map on the left with generous breathing room and `{components.curator-drawer}` + `{components.code-proof-pane}` anchored side-by-side on the right. Priya verifies each node against `{components.file-line-link}`, opens `⚙` → `Export Offline HTML`, and saves a zero-dependency `.html` review brief.
- *Failure / fallback path:* If the export destination directory is unwritable, `{components.status-toast}` reports the exact path error without losing her active canvas selection.

## Open Questions & Unvalidated Assumptions

Carried from `prd-vibecompass-v1.md` (`OQ-1`–`OQ-5`) and headless UX inference (`headless.md`):
- **`OQ-1` (Silent skill inference — UX proposal `[ASSUMPTION]`):** VibeCompass proposes inferring familiarity passively from opened Study Guide cards and a reversible `Already know this` mute link on `{components.concept-card}` (zero onboarding quizzes, zero visible skill scores). Awaits PM/Architecture sign-off.
- **`OQ-2` (Day-30 retention):** UX anchors repeat value to zero-upkeep utility (Cold-Start Resume Recaps, PR/commit `Concrete Flow` maps, living Study Guide growth); numeric retention targets remain owned by PM.
- **`OQ-3` (Edits outside chat):** UX commits to the 0.5-second `{components.freshness-pulse}` visual transition (solid vs. dashed dimmed) and 1-click refresh; filesystem/git polling mechanism is owned by Architecture.
- **`OQ-4` (Evolve vs. rebuild):** UX spines are agnostic to whether `assets/panel.html` and `scripts/debrief-engine.mjs` evolve in place or rebuild cleanly, provided `C1`–`C6` hold.
- **`OQ-5` (Model & cost routing for `Explain this` / curator text):** UX specifies graceful offline/no-key deterministic fallback inside `{components.explain-drawer}` and `{components.curator-drawer}`; model selection and budget caps are owned by Architecture.
- **Unvalidated UX `[ASSUMPTION]`:** Capping `{components.flow-canvas}` at `<= 6` primary nodes in the `320–460px` sidebar while unlocking expanded multi-node layouts only inside `{components.wide-canvas-shell}` (`>= 740px`) balances readability without scrolling — to be validated once prototype screens are tested on real multi-file repos (< 500 files).
