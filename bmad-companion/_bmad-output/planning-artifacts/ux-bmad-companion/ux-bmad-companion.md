---
title: BMAD Companion — UX Run
status: final
created: 2026-11-19
updated: 2026-12-01
slug: bmad-companion
sources:
  - ../prd-bmad-companion/prd-bmad-companion.md
  - ../../../assets/panel.html
  - ../../initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/ux-epic-v7-cockpit.md
---

# BMAD Companion — UX Run

UX & visual systems specification for the `bmad-companion` right-side cockpit (`v0.6.0`), distilled from the PRD (`FR-1`…`FR-22`, `RULE-1`…`RULE-10`, `UJ-1`…`UJ-4`) and `assets/panel.html`. A readability pass was decided with the owner on 2026-11-25, built across Epic 8 (Stories 8.1–8.10), and synchronized on 2026-11-30 across Story 8.1 (`9a3e18b`), 8.3–8.4 (`06676fe`), the Queue Plan→Build 2-model split (`fe214a6`), Story 8.2 (3-tab Work/Queue/Project shell, `RD-3`/`RD-4`/`RD-9`, `OQ-9`), Story 8.5 (Focus View + narrow-dock hardening), Story 8.6 (`AD-16` contrast/ARIA/guard test suite), Story 8.7 (refactor sweep + `.rec-card` `⤢` expand trigger + Host Default preservation), Story 8.8 (E2E Flows 1–4, 6, 7 + `v0.6.0` release sync + live ZCode Desktop dark/light theme check + 4 live-screenshot UX refinements), Story 8.9 (all-cards collapse + per-tab `Collapse All` / `Expand All` + scrollable latest-first whole-conversation Current Focus without arrows), Story 8.10 (E2E Flow 8 covering real hooks → MCP stdio → live panel multi-turn accumulation and per-tab collapse persistence, plus `#btnReviewArtifact` `RD-5` neutral `.btn` alignment and `[data-epic-toggle]` / `[data-phase-chips-toggle]` keyboard focus restoration), Epic 7 (`35b8f80`), Epic 8 (`epic-panel-readability-redesign.md`), and Architecture Spine (`AD-9` `OQ-6` closed, `AD-10`, `AD-17`, `AD-18`).

- [DESIGN.md](./DESIGN.md) — visual identity spine: light/dark CSS tokens (Palette C — Warm charcoal, shipped in Story 8.1), typography (closed larger ramp shipped in Story 8.1; overlay variables active in `.focus-hero` and `#overlayLayer`), spacing, shapes (`4px`/`50%` radii shipped in Story 8.1), layout anatomy, component visual specs (including Queue Plan→Build split box and Story 8.2–8.4 surfaces), and measured WCAG AA contrast.
- [EXPERIENCE.md](./EXPERIENCE.md) — experience spine: three-tab information architecture (Work, Queue, Project, built in Story 8.2) with a "Use it when…" line per tab (`RD-4`), voice (`RD-3`), component behavior, state patterns, the 5s polling form-focus + overlay guard contract, interaction primitives, accessibility floor, and key flows (Flows 1–4, 6–8).
- [ux-epic-v7-cockpit.md](../../initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/ux-epic-v7-cockpit.md) (+ [E04 DESIGN.md](../../initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/DESIGN.md) & [E04 EXPERIENCE.md](../../initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/EXPERIENCE.md)) — planned `E04` v7 cockpit extension (`AD-19`–`AD-25`): active-initiative switcher, Tier-1/Tier-2 guarded script bridge (`#overlayLayer` `script-confirm`), `built` vs `done` & `refined: false` & `blocked` & `HITL` states, `OQ-2` collapsed `Active Rules (N)` disclosure, and `Flows 9–11`.

Spines win on any conflict with mocks or the as-built implementation.

## What the pass changes

The owner's direction, in the owner's words: the interface feels cluttered and hard to read, the colors are too bright and the user does not know what to focus on, the font is small, and it is unclear when to use each tab.

| Item | What changes | Decided by | State |
|---|---|---|---|
| `RD-1` | Type ramp closed; nine off-ramp sizes mapped to documented roles; zero inline `font-size` across 48 sites (dead `.model-reason` removed in Story 8.7) | Owner (cleanup scope) | Built in Story 8.1 (`9a3e18b`) & Story 8.7 |
| `RD-2` | `--on-primary` variable routes white labels; `4px` focus radius and `50%` dot radius join the scale | Owner (cleanup scope) | Built in Story 8.1 (`9a3e18b`) |
| `RD-3` | Headings say the task in plain words; on Work they also hide BMAD terms (plus Markdown stripping + non-generic Code Review copy) | Owner (direction); wording `[ASSUMPTION]` | Built across Story 8.4 (Work), Story 8.2 (Queue & Project), & Story 8.8 polish |
| `RD-4` | Every tab states its job ("Use it when…") as tooltip, accessible description (`aria-describedby`), and `.tab-purpose` subtitle under each heading | Owner | Built in Story 8.2 |
| `RD-5` | Palette C — Warm charcoal replaces the GitHub palette; one focal accent per tab | Owner | Built across Story 8.1 (`9a3e18b`, tokens), Story 8.4 (`06676fe`, Work first-card focal), Story 8.2 (Project drift-only `#btnReconcileTrackers`), and post-8.5 UX audit (Queue & Project per-row `.btn` + dynamic Run/Retry focal gating) |
| `RD-6` | Full text rise: normal text 14px, nothing below 12px; Work hero at 15px; overlay reading roles at 19 / 16.5 / 15.5 / 14.5 / 13.5px with taller 5-row prompt box | Owner | Built across Story 8.1 (`9a3e18b`), Stories 8.3–8.5, & post-8.8 overlay scale-up |
| `RD-7` | Cards, rows and sections open the unified in-iframe Focus View (`AD-17`) with bigger text and more details; buttons, tabs and status labels keep their normal click | Owner | Built across Story 8.3 (`06676fe`), Story 8.4 (Work Action Window), Story 8.5 (Queue & Project click wiring, `⤢` buttons, click guard, live sync), and Story 8.7 (`.rec-card` `#rec-expand-*` `⤢` button) |
| `RD-8` | Three blocks collapse by default behind counted disclosures (`expandedDisclosures`): AI notes and Models & providers on Work; More actions in cards / action window; plus `>4` phase chips (`▸ +N more`, `expandedPhaseChips`) on Project, and (2026-11-30) every card across Work/Queue/Project is individually collapsible (`collapsedCards`, `collapsedRecCards`, `collapsedQueueItems`, `expandedPhases`, `expandedEpics`) with a top-of-tab `▸ Collapse All` / `▾ Expand All` toggle button | Owner | Built in Story 8.4 (`06676fe`), post-8.8 live polish, & 2026-11-30 collapsible cards pass |
| `RD-9` | Five tabs become three (`work`, `queue`, `project`): Work (scrollable whole-conversation focus hero without arrows from Epic 7 `AD-18` + 2026-11-30 update, next actions + Action Window, collapsed disclosures), Queue (including Plan→Build 2-model split from `fe214a6` & bottom-aligned concise controls), Project (changed files & flat phases with disambiguated chips); skills & specialist agents removed from UI | Owner | Engine payload built in Epic 7 (`35b8f80`); Work hero + Action Window built in Story 8.4 (`06676fe`); 3-tab shell, `OQ-9` removal & Project consolidation built in Story 8.2; live polish in Story 8.8; whole-conversation hero & all-cards collapse 2026-11-30 |
| Icons | Emoji stay the icon system | Owner (single-color icons shown and not chosen) | No change |
| Theme | The panel follows the system theme and sits one step greyer than the conversation, so the conversation keeps the focus | Owner (direction) | Palette C built in Story 8.1 (`9a3e18b`); live ZCode Desktop dark/light check passed in Story 8.8 (`hitl`) |

Code pointers in both spines were re-verified against `assets/panel.html` (`v0.6.0`) on 2026-11-30 (covering Stories 8.1–8.10 and the 2026-11-30 collapsible cards + whole-conversation focus updates), and Palette C contrast ratios (`CD-1`–`CD-5`, lowest text pairing 4.72:1), 3-tab ARIA, overlay guards, Story 8.1 ramp/radius/on-primary guards, Story 8.9 collapse/scrollable-hero guards, and Flows 1–4, 6, 7, 8 E2E journeys are continuously enforced by `tests/panel-a11y.test.mjs`, `tests/panel-guards.test.mjs`, `tests/mcp-surface.test.mjs`, and `tests/e2e-journeys.test.mjs`.

## Handed off to architecture

All UX and architecture host-capability questions for this pass are settled:

| # | Question | Resolution |
|---|---|---|
| OQ-6 | Can ZCode present the panel larger? | **Closed (2026-11-25, Architecture `AD-9` & `AD-17`)** — verified against ZCode Desktop that right-side MCP App panes already run in `displayMode: "fullscreen"` with no host-managed wider popup; Focus View (`RD-7`) and Work Action Window (`RD-9`) render inside `assets/panel.html` via one unified in-iframe overlay controller. |

## Still marked as assumptions in the spines

- At most two semantic hues visible inside any single card.

*(Previously assumed items now built in `assets/panel.html` across Stories 8.1–8.5 and the post-8.5 UX audit: tab IDs `work`/`queue`/`project`, plain headings `RD-3`, Work Action Window layout, Queue/Project `RD-5` focal-accent rules, `72%` overlay backdrop + `14px 16px`/`16px 18px` paddings + `12px` hero padding, single-overlay + `switchTab` close + missing-item toast/focus fallback, and polling-guarded `currentFocus` updates.)*

## Earlier decisions this pass touches

- "Never introduce a size above 13px" — the limit is now 14px in the panel column (built in Story 8.1), `.focus-hero` uses 15px, and `#overlayLayer` uses larger reading type (`19 / 16.5 / 15.5 / 14.5 / 13.5px`).
- "No nested scroll regions without a spine update" — the unified overlay (`AD-17`) is that update.
- "Five tabs, one visible section" (`LD-1`) — superseded in Story 8.2 by three tabs (`work`, `queue`, `project`; `RD-9`).
- The GitHub Primer palette shipped until v0.5.4 — replaced in Story 8.1 (`9a3e18b`) by Palette C; the previous values are kept in DESIGN.md → Colors as historical reference.
- "Keep emoji prefixes … they are the icon system" — confirmed by the owner; unchanged.
- "No mockups are promoted in this run" — two palette impressions are in `mockups/`.

## Mock coverage

| Surface | Mock-up | Shows |
|---|---|---|
| Palette | [palette-options-dark.jpg](./mockups/palette-options-dark.jpg), [palette-options-light.jpg](./mockups/palette-options-light.jpg) | Options A, B and C, left to right; C was chosen |
| v7 Cockpit (`E04` planned) | [v7-cockpit-prototype.html](../../initiative-bmad-v7/tickets/epic-panel-v7-cockpit-script-bridge/ux-epic-v7-cockpit/mockups/v7-cockpit-prototype.html) | Interactive Palette C dark/light prototype of `#v7ContextCard`, `OQ-2` Active Rules, Tier-1 output, `built`/`unrefined`/`blocked`/`HITL` badges & filters, Work/Queue reflections, and `#overlayLayer` `script-confirm` (`uv` on/off) |
| All baseline screens | None | Two key-screen images made for an earlier draft showed a layout the owner did not choose and were removed |

The palette impressions were rendered with the image tool: approximate colors, simplified layout, no text. The spines win on conflict.

## Parked findings

Found in the audit of 2026-11-25 and offered to the owner; not selected for this pass. Recorded so they are not lost.
- No confirmation or undo on Clear All, Clear Done and per-task remove (`panel.html:4216, 4310-4317, 5570-5576`).
- Every toast disappears after 4 seconds, including errors and multi-step instructions (`panel.html:1990`).
- The failed-scan subtitle says "Ready" (`panel.html:2267-2268`), against the voice rule "It never invents success".
- Queue changes are not announced to assistive technology; the toast banner is the only live region (`panel.html:1329`).
- No behavior for narrow panel widths beyond `overflow-wrap: anywhere`, `overflow-x: hidden`, `flex-wrap: wrap`, and `minmax(0, ...)` Queue grid clamping (no media-query breakpoints; the sibling Vibe Debrief has guards for 320–460px).
*(Resolved 2026-12-02: keyboard focus retention now covers non-overlay Queue item actions, Live Banner buttons, disabled/hidden Queue control-bar buttons, and Project Queue Epic/Story buttons in addition to card collapse/chip toggles and filter-clear buttons.)*

## Working files

- `.memlog.md` — the decision log for this pass (append-only).
- `.working/color-options.md` — the three measured palette candidates, dark and light, with every pairing; C was chosen.
