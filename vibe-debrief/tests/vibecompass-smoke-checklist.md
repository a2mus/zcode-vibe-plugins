# VibeCompass v1 Manual Desktop Smoke Checklist

> **Paired Acceptance Suite:** [`tests/vibecompass-acceptance.test.mjs`](./vibecompass-acceptance.test.mjs) (`Check 1`–`Check 6`)
> **PRD Source:** [`_bmad-output/planning-artifacts/prd-vibecompass-v1.md`](../_bmad-output/planning-artifacts/prd-vibecompass-v1.md) (`Done when` checks 1–6, `SM-1`–`SM-6`)
> **HITL Gate:** Story `18.1` is `hitl = true`. All human-only desktop rows below **must remain `PENDING`** with blank `Initials` and `Date` until verified and initialed on a real ZCode Desktop session. Do not mark `PASS` from headless/CLI test runs alone.

---

## Recorded Spike Branch Decisions (v1 Acceptance Basis)

1. **Spike 14.5 (`FR-7` File+Line Proof Jump) — Branch (b) PO-Signed (`2026-12-01`):**
   - Source: `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/epic-change-inspector.md:61-65` & `host-feature-request-fr7-file-open.md`.
   - Accepted v1 behavior: 1-click `.file-line-link` copies `<file>:<line>` to clipboard and displays polite `status-toast` `"Copied <file>:<line>"` (or `"Copy unavailable — open <file>:<line>"` fallback), paired with engine-side verification that 100% of anchors resolve on disk. Literal ZCode host-editor jump RPC remains deferred post-v1.
2. **Spike 17.3 (`FR-3` Wide On-Demand Canvas) — Branch (b) Option A PO-Signed (`2026-12-02`):**
   - Source: `_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/epic-wide-canvas-export.md:58-64` & `host-feature-request-fr3-main-stage-promotion.md`.
   - Accepted v1 behavior: `Expand Canvas ↗` / `Dock to Sidebar` toggles the adaptive in-panel `#wideCanvasShell` (stacked at `320–460px` sidebar width, auto-unlocking `740–959px` stacked and `>= 960px` `~62/38` split with `760px`-viewBox `flow-canvas` when the user widens ZCode's pane or enables Side Pane Full View), plus wired `Export Offline HTML` (`#wideShellExportHtmlBtn` and `#gearExportHtmlBtn`) opening the `max-width: 1080px` standalone HTML brief in a desktop browser. Programmatic sidebar-to-main-stage promotion RPC remains deferred post-v1.

---

## 1. Success Metrics (`SM-1`–`SM-6`)

| ID | Metric / Signal | Automated Check in Suite | Human Desktop Verification Steps (ZCode Desktop) | Status | Initials | Date |
|---|---|---|---|---|---|---|
| **SM-1** | **Day-1 zero-setup & zero jargon** (`FR-1`, `FR-2`, `C3`) | `Check 1` (zero `.zcode/` writes, 3 exact actions, C1/C3 lint) | Fresh-open a git repo in ZCode Desktop panel: confirm `#day1OverviewView` opens directly with no wizard, 3 plain buttons in exact order (`Explain what just changed`, `Learn the concepts used here`, `Explain this`), and zero jargon anywhere on screen. | `PENDING` | | |
| **SM-2** | **30-Second Mute Test** (`FR-4`, `FR-3`) | `Check 2` (`buildFlowCanvasSvg({ muteLabels: true })` geometry, numbered edges `1..N`, dot grid, live/stale frame) | Look at `Concrete Flow` silently for 30 seconds (mentally ignoring labels / squinting): confirm node boxes, directional numbered arrows (`1..N`), risk diamond, and frame boundary read clearly by spatial layout alone. | `PENDING` | | |
| **SM-3** | **~0.5s freshness legibility without words** (`FR-5`, `FR-9`) | `Check 4` (`freshnessPulse` `.is-live` -> `.is-stale`, CSS dashed border + `0.78` opacity + git-hash lock) | Edit a watched file in your IDE/terminal outside AI chat; glance at the panel freshness indicator and flow border without reading text. Confirm solid->dashed/dimmed transition is legible in ~0.5 seconds, then click pulse to refresh live. | `PENDING` | | |
| **SM-4** | **~20s bounded Museum Audio Guide** (`FR-11`) | `Check 5` (`lintCuratorStory` <= 22 words/sentence, <= 66 words, <= 22s, opt-in speech hook) | Click any file chip or flow node to open `#curatorDrawer`; read all 3 beats (*Why it exists*, *Concept / Technique*, *Connects to*) at normal reading pace and confirm it finishes in ~20 seconds with clear anchors. | `PENDING` | | |
| **SM-5** | **No double-reading / zero chat paraphrase** (`FR-12`, `RULE-2`) | `Check 3` (`lintChangeInspectorCopy`) & `Check 6` (canary `lastAssistantMessage` never leaked into routine `get_state`) | After an AI turn, open the panel and compare against chat: confirm VibeCompass never repeats or paraphrases chat prose, and private side-channel answers stay scoped to the clicked artifact. | `PENDING` | | |
| **SM-6** | **Quiet-by-default rhythm** (`FR-14`) | `Check 2` & `Check 6` (routine 1-file turn rests on `#calmAmbientStrip`, milestone/cold-start single signal) | Run a routine 1-file edit turn in ZCode: confirm the panel stays quietly collapsed in `Live on disk · Quiet` (`#calmAmbientStrip`) with zero popups or banners; run a >= 3-file turn and confirm at most one calm `#milestoneBanner`. | `PENDING` | | |

---

## 2. Spike-Dependent & Desktop Hardware/Audio Checks

| Check ID | Capability & Branch | Automated Check in Suite | Human Desktop Verification Steps | Status | Initials | Date |
|---|---|---|---|---|---|---|
| **SP-14.5** | **1-Click File+Line Proof Copy** (Spike 14.5 **Branch (b)**) | `Check 3` (`.file-line-link` copies `<file>:<line>`, `"Copied <file>:<line>"` toast, fallback toast, zero outbound RPCs) | Click any `.file-line-link` chip in `Plain Why`, `Exact Code`, `Study Guide`, or `Curator Drawer`: confirm `"Copied <file>:<line>"` toast appears and pasting into ZCode Quick Open (`Ctrl+P` / `Cmd+P`) jumps straight to the file and line. | `PENDING` | | |
| **SP-17.3a** | **Adaptive Wide On-Demand Canvas** (Spike 17.3 **Branch (b) Option A**) | `Check 2` (`#btnExpandCanvas` / `Dock to Sidebar`, `460->800->1040px` tiers, notch/selection/drawer continuity) | Click `Expand Canvas ↗` in the ZCode side panel, then widen the ZCode side pane or toggle Side Pane Full View (`>= 740px` stacked, `>= 960px` split): confirm smooth expansion preserving selected node, zoom notch, and open drawer, then click `Dock to Sidebar`. | `PENDING` | | |
| **SP-17.3b** | **Standalone Offline HTML Wide Brief** (Spike 17.3 **Branch (b) Option A**) | `Check 2` (`#wideShellExportHtmlBtn` & `#gearExportHtmlBtn`, `max-width: 1080px`, Dark/Light parity, offline `vm`) | Click `Export Offline HTML` (both in wide header and `⚙` popover), open the generated `.html` file in a desktop browser with network offline (or DevTools Offline): confirm `max-width: 1080px` wide brief, Light & Dark theme parity, working local Zoom Dial / SVG / Study Guide mute, and zero console/network errors. | `PENDING` | | |
| **AUDIO-1** | **Web Speech `Listen` / `Stop`** (`FR-11`) | `Check 5` (`speechSynthesis.speak` / `cancel` on `#btnCuratorListen`, strictly opt-in) | In `#curatorDrawer`, confirm zero audio plays automatically on open; click `Listen` and verify audible OS speech reads the 3 beats clearly; click `Stop` (or press `Escape`) and verify audio halts immediately. | `PENDING` | | |

---

## 3. Day-30-Facing User Flow Walkthroughs (`EXPERIENCE.md` Flows 1–5)

| Flow | Persona & Scenario | Branch-Adjusted Desktop Walkthrough Steps | Status | Initials | Date |
|---|---|---|---|---|---|
| **Flow 1** | **Elena** — Day-1 Zero-Setup Orientation & 3 Plain Actions (`FR-1`, `FR-2`, `SM-1`) | Open fresh repo in ZCode -> zero setup wizard -> click `Explain what just changed` -> inspect `Plain Why` -> click `Expand Canvas ↗` -> click `<file>:<line>` chip (`Copied <file>:<line>` toast -> paste into editor quick-open) -> confirm zero jargon (`STE-80`, `Rungs`, `Decoder`, `Debrief`). | `PENDING` | | |
| **Flow 2** | **Marcus** — Live Change Inspector, 3-Notch Dial & 0.5s Pulse (`FR-3`–`FR-9`, `SM-2`, `SM-3`) | Close/ignore AI chat -> open `Explain what just changed` -> glide `Plain Why` -> `Concrete Flow` (silent map + node tap opening Curator) -> `Exact Code` (copy `<file>:<line>` per Branch (b)) -> edit file outside chat -> confirm ~0.5s dashed/dimmed stale pulse -> click pulse to refresh live. | `PENDING` | | |
| **Flow 3** | **Samira** — Project Study Guide & Museum Audio Guide (`FR-10`, `FR-11`, `SM-4`) | Click `Learn the concepts used here` -> verify repo-anchored cards & live `<file>:<line>` chips -> tap a file/node to open Museum Audio Guide (~20s 3-beat card) -> test `Listen`/`Stop` -> click `Already know this` on one card -> reload panel and confirm muted state persists cleanly. | `PENDING` | | |
| **Flow 4** | **Devon** — Private `Explain this` Side-Channel & Quiet Rhythm (`FR-12`, `FR-13`, `SM-5`, `SM-6`) | Run routine 1-file edits -> confirm `#calmAmbientStrip` (`Live on disk · Quiet`) with zero popups -> click `Explain this` / `Ask privately about the latest AI reply` / symbol chip without slash commands -> ask a question in `#explainDrawer` -> verify main AI coding thread context stays untouched. | `PENDING` | | |
| **Flow 5** | **Priya** — Wide On-Demand Canvas & Cold-Start Resume Recap (`FR-3`, `FR-14`) | Reopen a repo after `>= 24h` gap with new commits -> confirm calm Resume Recap inside `#repoOverviewCard` -> open `Explain what just changed` -> click `Expand Canvas ↗` (plus Side Pane Full View `>= 960px` split per Branch (b) Option A) -> export standalone offline HTML via `⚙` or wide-shell `Export Offline HTML` and open in browser. | `PENDING` | | |

---

## Desktop Smoke Run Sign-Off

- **Automated Gate Status:** Verified via `node --test "tests/*.test.mjs"` (`tests/vibecompass-acceptance.test.mjs` Checks 1–6 green).
- **Desktop HITL Sign-Off Status:** `PENDING` (awaiting human execution & initials on ZCode Desktop before marking Story `18.1` complete for Story `18.2` release stamp).
- **Reviewer Initials:** ____________ &nbsp;&nbsp; **ZCode Desktop Version:** ____________ &nbsp;&nbsp; **Date:** ____________
