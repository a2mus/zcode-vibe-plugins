---
name: VibeCompass
description: Calm HUD, Wide On-Demand Canvas, and Offline HTML visual specification for VibeCompass v1 — pairing Night-Watch Dark and Field Desk Light parity with 0.5s Visual Freshness Pulse and 3-Notch Zoom Dial clarity.
status: final
updated: '2026-11-29'
colors:
  # Night-Watch Dark (Default)
  bg-app: '#090d13'
  bg-surface: '#101620'
  bg-panel: '#121924'
  bg-card: '#182130'
  bg-card-hover: '#1e293b'
  bg-elevated: '#0d131c'
  border: '#94a3b824'
  border-strong: '#94a3b847'
  border-subtle: '#1e2738'
  text-primary: '#e7edf6'
  text-secondary: '#9aa9be'
  text-muted: '#69788e'
  text-on-accent: '#06121e'
  text-on-warn: '#140d00'
  accent: '#38bdf8'
  accent-soft: '#38bdf824'
  accent-border: '#38bdf85c'
  fresh: '#34d399'
  fresh-soft: '#34d3991f'
  fresh-stroke: '#34d39970'
  stale: '#fbbf24'
  stale-soft: '#fbbf241f'
  stale-stroke: '#fbbf2485'
  risk: '#fb7185'
  risk-soft: '#fb718524'
  risk-border: '#fb718561'
  guide: '#a78bfa'
  guide-soft: '#a78bfa24'
  guide-border: '#a78bfa59'
  grid-dot: '#94a3b81f'
  # Field Desk Light (Host-synced & prefers-color-scheme: light)
  bg-app-light: '#efeae0'
  bg-surface-light: '#f7f4ec'
  bg-panel-light: '#fbf9f4'
  bg-card-light: '#ffffff'
  bg-card-hover-light: '#f3efe6'
  bg-elevated-light: '#f1ece1'
  border-light: '#1e293b1f'
  border-strong-light: '#1e293b3d'
  border-subtle-light: '#e2dcd0'
  text-primary-light: '#17202e'
  text-secondary-light: '#4c5a6d'
  text-muted-light: '#768396'
  text-on-warn-light: '#ffffff'
  accent-light: '#0284c7'
  accent-soft-light: '#0284c71a'
  accent-border-light: '#0284c757'
  fresh-light: '#059669'
  fresh-soft-light: '#0596691a'
  fresh-stroke-light: '#05966970'
  stale-light: '#b45309'
  stale-soft-light: '#d977061f'
  stale-stroke-light: '#d9770685'
  risk-light: '#be123c'
  risk-soft-light: '#e11d481a'
  risk-border-light: '#e11d4857'
  guide-light: '#6d28d9'
  guide-soft-light: '#6d28d91a'
  guide-border-light: '#6d28d94d'
  grid-dot-light: '#1e293b1f'
typography:
  brand-title:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 13px
    fontWeight: '700'
    lineHeight: '1.3'
    letterSpacing: -0.01em
  overview-title:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 16px
    fontWeight: '700'
    lineHeight: '1.3'
    letterSpacing: -0.01em
  canvas-title:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 15px
    fontWeight: '700'
    lineHeight: '1.3'
  section-heading:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 13.5px
    fontWeight: '600'
    lineHeight: '1.4'
  body:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.5'
  card-body:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 12.5px
    fontWeight: '400'
    lineHeight: '1.5'
  control:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1.3'
  pill:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 11px
    fontWeight: '600'
    lineHeight: '1.2'
  eyebrow:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 10px
    fontWeight: '700'
    lineHeight: '1.25'
    letterSpacing: 0.08em
  code:
    fontFamily: '"JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: 11.5px
    fontWeight: '400'
    lineHeight: '1.48'
  code-chip:
    fontFamily: '"JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: 11px
    fontWeight: '600'
    lineHeight: '1.3'
rounded:
  xs: 5px
  sm: 8px
  md: 12px
  lg: 16px
  shell: 18px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  hud-padding: 16px
  canvas-padding: 24px
  card-padding: 16px
  section-gap: 16px
  header-height: 44px
  sidebar-min-width: 320px
  sidebar-max-width: 460px
  wide-canvas-min-width: 740px
  diagram-viewbox-width: 460px
  wide-diagram-viewbox-width: 760px
components:
  calm-header:
    background: '{colors.bg-surface}'
    borderBottom: '{colors.border}'
    height: '{spacing.header-height}'
    padding: '8px 14px'
    typography: '{typography.brand-title}'
  calm-ambient-strip:
    background: '{colors.bg-card}'
    border: '{colors.fresh-stroke}'
    foreground: '{colors.text-secondary}'
    badgeBackground: '{colors.fresh-soft}'
    badgeForeground: '{colors.text-primary}'
    radius: '{rounded.full}'
    typography: '{typography.control}'
  repo-overview-card:
    background: '{colors.bg-card}'
    border: '{colors.border}'
    radius: '{rounded.md}'
    padding: '{spacing.card-padding}'
    titleTypography: '{typography.overview-title}'
    bodyTypography: '{typography.body}'
  primary-action-stack:
    gap: '{spacing.2}'
    itemBackground: '{colors.bg-elevated}'
    itemHoverBackground: '{colors.bg-card-hover}'
    itemBorder: '{colors.border-strong}'
    itemHoverBorder: '{colors.accent-border}'
    leadBackground: '{colors.accent-soft}'
    leadBorder: '{colors.accent-border}'
    foreground: '{colors.text-primary}'
    subtextForeground: '{colors.text-secondary}'
    radius: '{rounded.md}'
    typography: '{typography.control}'
  freshness-pulse:
    liveBackground: '{colors.fresh-soft}'
    liveBorder: '{colors.fresh-stroke}'
    liveDot: '{colors.fresh}'
    staleBackground: '{colors.stale-soft}'
    staleBorder: '{colors.stale-stroke}'
    staleDot: '{colors.stale}'
    foreground: '{colors.text-primary}'
    radius: '{rounded.full}'
    typography: '{typography.pill}'
  zoom-dial:
    trackBackground: '{colors.bg-elevated}'
    trackBorder: '{colors.border}'
    activeBackground: '{colors.bg-card}'
    activeBorder: '{colors.accent-border}'
    activeForeground: '{colors.text-primary}'
    inactiveForeground: '{colors.text-secondary}'
    radius: '{rounded.full}'
    buttonRadius: '{rounded.full}'
    typography: '{typography.control}'
  change-inspector:
    background: '{colors.bg-panel}'
    border: '{colors.border}'
    radius: '{rounded.md}'
    padding: '{spacing.card-padding}'
    gap: '{spacing.3}'
  flow-canvas:
    background: '{colors.bg-elevated}'
    gridDot: '{colors.grid-dot}'
    liveFrameBorder: '{colors.fresh-stroke}'
    staleFrameBorder: '{colors.stale-stroke}'
    nodeFill: '{colors.bg-card}'
    nodeSelectedFill: '{colors.accent-soft}'
    nodeBorder: '{colors.border-strong}'
    nodeActiveBorder: '{colors.accent}'
    nodeRiskBorder: '{colors.risk}'
    edgeStroke: '{colors.accent}'
    radius: '{rounded.md}'
    typography: '{typography.code-chip}'
  code-proof-pane:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    addedWash: '{colors.fresh-soft}'
    removedWash: '{colors.risk-soft}'
    radius: '{rounded.md}'
    padding: '{spacing.3}'
    typography: '{typography.code}'
  file-line-link:
    background: '{colors.bg-card}'
    hoverBackground: '{colors.accent-soft}'
    border: '{colors.border-strong}'
    hoverBorder: '{colors.accent-border}'
    foreground: '{colors.text-primary}'
    radius: '{rounded.xs}'
    typography: '{typography.code-chip}'
  curator-drawer:
    background: '{colors.bg-card}'
    border: '{colors.accent-border}'
    beatBorder: '{colors.border-subtle}'
    foreground: '{colors.text-primary}'
    secondaryForeground: '{colors.text-secondary}'
    radius: '{rounded.md}'
    padding: '{spacing.card-padding}'
    typography: '{typography.card-body}'
  study-guide-grid:
    gap: '{spacing.3}'
    radius: '{rounded.md}'
  concept-card:
    background: '{colors.bg-card}'
    hoverBackground: '{colors.bg-card-hover}'
    border: '{colors.border}'
    activeBorder: '{colors.guide-border}'
    badgeBackground: '{colors.guide-soft}'
    foreground: '{colors.text-primary}'
    secondaryForeground: '{colors.text-secondary}'
    radius: '{rounded.md}'
    padding: '{spacing.card-padding}'
    typography: '{typography.card-body}'
  explain-drawer:
    background: '{colors.bg-surface}'
    border: '{colors.border-strong}'
    scopeBackground: '{colors.bg-elevated}'
    inputBackground: '{colors.bg-elevated}'
    inputBorder: '{colors.border-strong}'
    submitBackground: '{colors.accent}'
    submitForeground: '{colors.text-on-accent}'
    bubbleBackground: '{colors.bg-card}'
    radius: '{rounded.md}'
    padding: '{spacing.card-padding}'
    typography: '{typography.card-body}'
  milestone-banner:
    background: '{colors.bg-card}'
    border: '{colors.accent-border}'
    foreground: '{colors.text-primary}'
    secondaryForeground: '{colors.text-secondary}'
    radius: '{rounded.md}'
    padding: '{spacing.3}'
    typography: '{typography.card-body}'
  wide-canvas-shell:
    background: '{colors.bg-app}'
    surfaceBackground: '{colors.bg-surface}'
    border: '{colors.border-strong}'
    radius: '{rounded.shell}'
    padding: '{spacing.canvas-padding}'
    titleTypography: '{typography.canvas-title}'
  settings-popover:
    background: '{colors.bg-card}'
    border: '{colors.border-strong}'
    chipBackground: '{colors.bg-elevated}'
    chipBorder: '{colors.border}'
    radius: '{rounded.md}'
    width: 240px
    typography: '{typography.control}'
  status-toast:
    background: '{colors.bg-card}'
    okBorder: '{colors.fresh-stroke}'
    warnBorder: '{colors.stale-stroke}'
    riskBorder: '{colors.risk-border}'
    foreground: '{colors.text-primary}'
    radius: '{rounded.sm}'
    typography: '{typography.control}'
---

# VibeCompass v1 — Design Specification (`DESIGN.md`)

> Visual identity and token contract for VibeCompass (`ui://vibecompass/panel.html`, Wide On-Demand Canvas, and Standalone Offline HTML Export). Behavioral architecture, states, and user journeys live in [EXPERIENCE.md](./EXPERIENCE.md).

## Brand & Style

VibeCompass is a **calm field atlas and quiet developer HUD**, not a noisy post-turn lecture panel. Its visual posture replaces cramped multi-card stacks with generous breathing room, one focal view at a time, and instant spatial honesty:

1. **Night-Watch Dark (Default):** Deep slate obsidian surfaces (`{colors.bg-app}` → `{colors.bg-card}`) with hairline borders and crisp sky (`{colors.accent}`) directional cues so maps and code links stand out calmly without visual fatigue.
2. **Field Desk Light (Host-Synced):** Warm archival paper (`{colors.bg-app-light}` → `{colors.bg-card-light}`) tuned for daylight review without sterile glare, paired with ink-grade accents (`{colors.accent-light}`, `{colors.fresh-light}`, `{colors.stale-light}`, `{colors.risk-light}`, `{colors.guide-light}`).

Every visual choice honors two engineering invariants (`C1`, `C3`): zero external CSS/font/icon CDNs (`unsafeEval: false`), and zero internal framework jargon anywhere on screen.

## Colors

VibeCompass uses a restrained semantic palette across both themes. Alpha washes (`-soft`, `-stroke`, `-border`, dot grids) map to `rgba()` in CSS and 8-digit hex values in frontmatter.

| Role | Night-Watch Dark | Field Desk Light | Purpose & Boundary |
| --- | --- | --- | --- |
| App & panel canvas | `{colors.bg-app}` (`#090d13`), `{colors.bg-panel}` (`#121924`) | `{colors.bg-app-light}` (`#efeae0`), `{colors.bg-panel-light}` (`#fbf9f4`) | Outer viewport, Wide Canvas shell, Calm HUD body. |
| Surface & chrome | `{colors.bg-surface}` (`#101620`) | `{colors.bg-surface-light}` (`#f7f4ec`) | Pinned `{components.calm-header}` and `{components.explain-drawer}` backdrop. |
| Card & interactive tile | `{colors.bg-card}` (`#182130`), `{colors.bg-card-hover}` (`#1e293b`) | `{colors.bg-card-light}` (`#ffffff`), `{colors.bg-card-hover-light}` (`#f3efe6`) | Overview cards, Concept cards, SVG nodes, `settings-popover`. |
| Inset well | `{colors.bg-elevated}` (`#0d131c`) | `{colors.bg-elevated-light}` (`#f1ece1`) | `{components.flow-canvas}` stage, `{components.zoom-dial}` track, `{components.code-proof-pane}`. |
| Hairline borders | `{colors.border}`, `{colors.border-strong}`, `{colors.border-subtle}` | `{colors.border-light}`, `{colors.border-strong-light}`, `{colors.border-subtle-light}` | Soft card framing (`border`), interactive controls (`border-strong`), internal dividers (`border-subtle`). |
| Text hierarchy | `{colors.text-primary}` (`#e7edf6`), `{colors.text-secondary}` (`#9aa9be`), `{colors.text-muted}` (`#69788e`) | `{colors.text-primary-light}` (`#17202e`), `{colors.text-secondary-light}` (`#4c5a6d`), `{colors.text-muted-light}` (`#768396`) | Primary titles/prose, supporting descriptions, non-essential eyebrows/timestamps only. |
| Compass Sky (Active / Flow / Focus) | `{colors.accent}` (`#38bdf8`), `{colors.accent-soft}`, `{colors.accent-border}` | `{colors.accent-light}` (`#0284c7`), `{colors.accent-soft-light}`, `{colors.accent-border-light}` | Active zoom notch, directional flow arrows, selected node ring, primary CTA (`{colors.text-on-accent}`). |
| Freshness Emerald (`Live on disk`) | `{colors.fresh}` (`#34d399`), `{colors.fresh-soft}`, `{colors.fresh-stroke}` | `{colors.fresh-light}` (`#059669`), `{colors.fresh-soft-light}`, `{colors.fresh-stroke-light}` | Verified-live solid border (`{components.freshness-pulse}`), steady live dot, added lines wash. |
| Freshness Amber (`Edited on disk / Stale`) | `{colors.stale}` (`#fbbf24`), `{colors.stale-soft}`, `{colors.stale-stroke}` | `{colors.stale-light}` (`#b45309`), `{colors.stale-soft-light}`, `{colors.stale-stroke-light}` | Dashed dimmed stale outline (`{components.freshness-pulse}`), refresh prompt, caution notice (`{colors.text-on-warn}` dark / `{colors.text-on-warn-light}` light on solid fills). |
| Risk Rose (`Unverified / Breaking`) | `{colors.risk}` (`#fb7185`), `{colors.risk-soft}`, `{colors.risk-border}` | `{colors.risk-light}` (`#be123c`), `{colors.risk-soft-light}`, `{colors.risk-border-light}` | High-risk flow nodes, removed lines wash, error toasts. |
| Study Violet (`Concept / Technique`) | `{colors.guide}` (`#a78bfa`), `{colors.guide-soft}`, `{colors.guide-border}` | `{colors.guide-light}` (`#6d28d9`), `{colors.guide-soft-light}`, `{colors.guide-border-light}` | Active `{components.concept-card}` accent and study tag tint. |

**Contrast & Freshness Legibility Rules:**
- **WCAG AA Floor:** Load-bearing text (`{colors.text-primary}` and `{colors.text-secondary}`) maintains `>= 4.5:1` contrast on every surface in both themes; interactive outlines, active rings, and solid-vs-dashed freshness borders maintain `>= 3:1`.
- **Light-Mode Semantic Wash:** Soft-tinted pills, banners, and active cards in Field Desk Light render labels in `{colors.text-primary-light}` (`#17202e`, `>= 13.3:1`) rather than pale colored text.
- **Dynamic SVG Resolution:** Inline SVG nodes, edges, and exported HTML graphics resolve CSS custom properties at render time so Dark and Light themes remain 100% legible. `{colors.text-muted}` / `{colors.text-muted-light}` are reserved strictly for non-essential eyebrows and timestamps.

## Typography

Two native zero-latency font stacks handle plain explanations and exact code evidence:
- **UI Sans:** `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
- **Code & File+Line Mono:** `"JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`

| Role | Token | Spec | Usage |
| --- | --- | --- | --- |
| Overview Headline | `{typography.overview-title}` | `16px / 700 / 1.3` (`-0.01em`) | Day-1 repo title and Cold-Start recap heading. |
| Wide Canvas Title | `{typography.canvas-title}` | `15px / 700 / 1.3` | Expanded Wide On-Demand Canvas header. |
| Section Heading | `{typography.section-heading}` | `13.5px / 600 / 1.4` | Active focal section (`Why`, `Concept Card`, `Curator Story`). |
| Brand Title | `{typography.brand-title}` | `13px / 700 / 1.3` | `{components.calm-header}` title. |
| Body & Card Prose | `{typography.body}`, `{typography.card-body}` | `13px` / `12.5px` (`1.5` line height) | Plain-English summaries, Museum Audio Guide beats, Study Guide explanations. |
| Controls & Pills | `{typography.control}`, `{typography.pill}` | `12px` / `11px` (`600`) | Action stack buttons, `{components.zoom-dial}`, freshness and status pills. |
| Eyebrows | `{typography.eyebrow}` | `10px / 700` uppercase (`0.08em`) | Section kickers (`OVERVIEW`, `WHY IT EXISTS`, `IN THIS CODE`). |
| Code & Proof Anchors | `{typography.code}`, `{typography.code-chip}` | `11.5px` (`400`) / `11px` (`600`) | `{components.code-proof-pane}` snippets and clickable `{components.file-line-link}` chips. |

## Layout & Spacing

VibeCompass deliberately separates **calm ambient awareness** in the sidebar from **spatial breathing room** on the Wide Canvas:

1. **Ultra-Minimal Calm HUD (`{spacing.sidebar-min-width}` `320px` – `{spacing.sidebar-max-width}` `460px`):**
   - **Header (`{spacing.header-height}` `44px`):** Single strip only — `VibeCompass` mark + subtle repo name on the left; `Expand Canvas ↗` + `⚙` on the right. Never stacks a second navigation row or persona bar above the fold.
   - **One Focal View at a Time:** Shows either the collapsed `{components.calm-ambient-strip}`, the Day-1 `{components.repo-overview-card}` + `{components.primary-action-stack}`, the active `{components.change-inspector}`, the `{components.study-guide-grid}`, or the `{components.explain-drawer}` — never four stacked walls of cards.
   - **Generous Breathing Room:** `16px` outer gutter (`{spacing.hud-padding}`), `16px` internal card padding (`{spacing.card-padding}`), and `16px` vertical rhythm (`{spacing.section-gap}`), with `overflow-wrap: anywhere` on file paths and symbol chips so `320px` sidebars never clip or scroll horizontally.
2. **Wide On-Demand Canvas (`>= {spacing.wide-canvas-min-width}` `740px`):**
   - Triggered on one pull (`Expand Canvas ↗` or opening a map/inspector on main stage).
   - Uses `24px` outer padding (`{spacing.canvas-padding}`) and a **2-pane spatial split** (`~62%` breathable `{components.flow-canvas}` with `760px` logical viewBox on the left, `~38%` anchored `{components.curator-drawer}` / `{components.code-proof-pane}` / `{components.explain-drawer}` on the right) above `960px`, stacking cleanly between `740–959px`.
   - **Visuals-First Canvas Rule:** The spatial map opens clean with node titles and numbered edges only; prose drawers stay tucked until a node, edge, or file is clicked.

## Elevation & Depth

Depth relies on **tonal surface stepping + semantic border contrast**, avoiding heavy drop shadows:
- **Tonal Steps:** `bg-app` → `bg-surface` → `bg-panel` → `bg-card` → `bg-elevated` wells.
- **Dot-Matrix Canvas Grounding:** `{components.flow-canvas}` uses a subtle `1px` dot grid (`20px × 20px`, `{colors.grid-dot}`) to distinguish interactive maps from reading cards.
- **Visual Freshness Cue (0.5s Recognition):** Live maps carry a crisp `1.5px solid {colors.fresh-stroke}` frame; stale maps switch immediately to `1.5px dashed {colors.stale-stroke}` at `0.78` frame opacity so divergence is unmistakable without reading a word.
- **Focus & Floating Layering:** Only `{components.settings-popover}` and `{components.explain-drawer}` overlays lift with subtle shadow (`0 12px 32px rgba(0,0,0,0.45)` dark / `0 10px 28px rgba(30,41,59,0.10)` light). Every keyboard focus target renders a `2px solid {colors.accent}` (`{colors.accent-light}` in light) outline with `2px` offset.

## Shapes

Clean geometric radii (`{rounded.*}`) reinforce calm clarity:
- `{rounded.shell}` (`18px`): Outer `{components.wide-canvas-shell}` frame.
- `{rounded.md}` (`12px`): Cards, drawers, `{components.flow-canvas}`, `{components.code-proof-pane}`, `{components.primary-action-stack}` items, `{components.settings-popover}`.
- `{rounded.sm}` (`8px`): `{components.status-toast}` and inline buttons.
- `{rounded.xs}` (`5px`): `{components.file-line-link}` chips and inline code spans.
- `{rounded.full}` (`9999px`): `{components.calm-ambient-strip}`, `{components.freshness-pulse}`, `{components.zoom-dial}` track and notch pills.

## Components

Every visual component in VibeCompass v1 (paired with behavioral specs in [EXPERIENCE.md](./EXPERIENCE.md#component-patterns)):

| Component | Token Spec | Visual Anatomy & States |
| --- | --- | --- |
| `calm-header` | `{components.calm-header}` | Single `44px` sticky strip: compass mark + repo label (truncated safely), `Expand Canvas ↗` icon/button, and `⚙` button (`settings-popover` trigger). |
| `calm-ambient-strip` | `{components.calm-ambient-strip}` | Compact `9999px` quiet bar shown on routine turns (`Live on disk · Quiet`); solid emerald border when live, dashed amber when stale, expands on click. |
| `repo-overview-card` | `{components.repo-overview-card}` | Day-1 / Cold-Start calm hero card: repo name (`{typography.overview-title}`), branch/commit anchor, `{components.freshness-pulse}`, and 2-line plain summary of what this codebase does. |
| `primary-action-stack` | `{components.primary-action-stack}` | Vertical stack of **3 exact plain actions**: `Explain what just changed` (soft sky lead tint), `Learn the concepts used here`, and `Explain this` — each with 1-line subtitle and subtle hover border shift. |
| `freshness-pulse` | `{components.freshness-pulse}` | Word-optional `9999px` status cue: crisp `1.5px solid {colors.fresh-stroke}` + steady dot (`Live`) vs. `1.5px dashed {colors.stale-stroke}` + amber dot + refresh icon (`Files edited on disk`). |
| `zoom-dial` | `{components.zoom-dial}` | Smooth 3-notch segmented pill (`Plain Why` \| `Concrete Flow` \| `Exact Code`); active notch lifts onto `{colors.bg-card}` with `{colors.accent-border}` ring and `{colors.text-primary}` text. |
| `change-inspector` | `{components.change-inspector}` | Single-focus container holding header (`Back`, commit/working-tree label, `{components.freshness-pulse}`), `{components.zoom-dial}`, and the active notch surface. |
| `flow-canvas` | `{components.flow-canvas}` | Dot-grid SVG topology (`460px` sidebar viewBox, `<= 6` nodes; `760px` Wide Canvas viewBox) wrapped in a solid/dashed freshness border; numbered directional arrows (`1..N`), risk-accented node strokes (`{colors.risk}`), zero prose overlay until clicked. |
| `code-proof-pane` | `{components.code-proof-pane}` | Focused monospace snippet well for `Exact Code` notch; subtle emerald/rose line washes (`{colors.fresh-soft}` / `{colors.risk-soft}`), paired with `{components.file-line-link}` header. |
| `file-line-link` | `{components.file-line-link}` | Clickable `{rounded.xs}` monospace chip (`src/auth.mjs:42`) with subtle border and sky hover highlight; opens exact disk location in 1 click. |
| `curator-drawer` | `{components.curator-drawer}` | Museum Audio Guide 20-second card (`{colors.accent-border}` left or full outline) holding 3 crisp sections (`Why it exists`, `Concept / Technique`, `Connects to`), optional user-triggered audio button, and `file-line-link` chips. |
| `study-guide-grid`, `concept-card` | `{components.study-guide-grid}`, `{components.concept-card}` | Single-column (`320–460px`) or responsive 2-column (`>= 740px`) grid of repo-anchored concept cards with `{colors.guide-soft}` concept pill, plain-language summary, live `{components.file-line-link}` anchors, and quiet `Already know this` toggle. |
| `explain-drawer` | `{components.explain-drawer}` | Isolated Q&A side-channel drawer (`Private · Never touches main chat` badge), scoped artifact pill (`{components.file-line-link}` or quote), concise answer cards with code links, and single-line input + accent send button. |
| `milestone-banner` | `{components.milestone-banner}` | Calm non-blocking sky-bordered notice (`{colors.accent-border}`) surfacing on Milestone Checkpoints or Cold-Start Recaps with `Inspect change` and `Dismiss`. |
| `wide-canvas-shell` | `{components.wide-canvas-shell}` | Main-stage / offline HTML container (`>= 740px`, `{rounded.shell}`) pairing header + `{components.zoom-dial}` across the top and 2-pane spatial map + anchored drawer below. |
| `settings-popover` | `{components.settings-popover}` | `240px` floating menu (`Theme: Auto / Dark / Light`, `Language`, `Export Offline HTML`) anchored cleanly below `{components.calm-header}`. |
| `status-toast` | `{components.status-toast}` | Compact non-blocking live-region toast (`ok` emerald, `warn` amber, `risk` rose borders with `{colors.text-primary}` text for high light-mode contrast). |

## Do's and Don'ts

- **Do** keep one focal view active with generous padding (`16px` HUD, `24px` Wide Canvas) so VibeCompass feels like a calm compass, not a second dashboard.
- **Do** preserve the 0.5-second Visual Freshness Pulse (crisp solid = verified live on disk; dashed dimmed = edited on disk) on every map and overview card.
- **Do** pair every color state (`fresh`, `stale`, `risk`) with geometry/iconography (solid vs. dashed border, dot vs. refresh icon) for color-blind accessibility.
- **Don't** render stacked 4-card turn templates, persona avatars/badges (`Vibe Mentor`), or banned jargon (`Debrief`, `Decoder`, `Diff`, `STE-80`, `Rungs`) anywhere in the UI.
- **Don't** dump unclicked prose over spatial maps — keep `flow-canvas` clean until a node, edge, or file is tapped.
- **Don't** introduce external stylesheets, icon fonts, `eval`, or inline `onclick=` attributes (`unsafeEval: false`).
