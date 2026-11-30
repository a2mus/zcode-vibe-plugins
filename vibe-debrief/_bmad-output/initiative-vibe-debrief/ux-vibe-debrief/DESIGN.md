---
name: Vibe Debrief
description: Zero-dependency ZCode right-side Cockpit HUD (MCP App) and standalone HTML explainer combining 10-second situational radar, X-Ray STE-80 dual coding, multi-grammar SVG diagrams, and 2-stage concept deep dives.
status: final
updated: 2026-11-30
colors:
  # Dark HUD defaults (:root in assets/panel.html & mockups/cockpit-hud.html)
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
  ok: '#34d399'
  ok-soft: '#34d39921'
  ok-subtle: '#34d3990d'
  ok-border: '#34d3995c'
  warn: '#fbbf24'
  warn-soft: '#fbbf2424'
  warn-border: '#fbbf2461'
  risk: '#fb7185'
  risk-soft: '#fb718524'
  risk-border: '#fb718561'
  purple: '#a78bfa'
  purple-soft: '#a78bfa24'
  purple-border: '#a78bfa59'
  teal: '#2dd4bf'
  teal-soft: '#2dd4bf24'
  teal-border: '#2dd4bf59'
  # Field Desk Light overrides (body.theme-light / html[data-theme="light"])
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
  ok-light: '#059669'
  ok-soft-light: '#0596691a'
  ok-border-light: '#05966957'
  warn-light: '#b45309'
  warn-soft-light: '#d977061f'
  warn-border-light: '#d977065c'
  risk-light: '#be123c'
  risk-soft-light: '#e11d481a'
  risk-border-light: '#e11d4857'
  purple-light: '#6d28d9'
  purple-soft-light: '#6d28d91a'
  purple-border-light: '#6d28d94d'
  teal-light: '#0d9488'
  teal-soft-light: '#0d94881a'
  teal-border-light: '#0d94884d'
  # Fixed media & external canvas stages
  brand-sky: '#0ea5e9'
  brand-indigo: '#6366f1'
  explainer-stage-bg: '#070b12'
  explainer-stage-bg-light: '#f1ece1'
  excalidraw-stage-bg: '#faf8f2'
  excalidraw-ink: '#1e293b'
  excalidraw-grid-dot: '#0f172a24'
  grid-dot: '#94a3b81f'
  grid-dot-light: '#1e293b1f'
  canvas-grid-line: '#38bdf814'
  canvas-grid-line-light: '#0284c714'
  telemetry-pill-bg: '#0c111ad6'
  white: '#ffffff'
typography:
  brand-title:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 13px
    fontWeight: '700'
    lineHeight: '1.3'
    letterSpacing: -0.01em
  radar-headline:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 12.8px
    fontWeight: '600'
    lineHeight: '1.48'
  body:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.45'
  block-body:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 12px
    fontWeight: '400'
    lineHeight: '1.48'
  stage2-title:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 15px
    fontWeight: '700'
    lineHeight: '1.3'
  control:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 11.5px
    fontWeight: '600'
    lineHeight: '1.3'
  pill:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 11px
    fontWeight: '700'
    lineHeight: '1.2'
  eyebrow:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 10px
    fontWeight: '700'
    lineHeight: '1.25'
    letterSpacing: 0.08em
  micro:
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: 10px
    fontWeight: '600'
    lineHeight: '1.2'
  code:
    fontFamily: '"JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: 11px
    fontWeight: '400'
    lineHeight: '1.45'
  code-chip:
    fontFamily: '"JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: 11px
    fontWeight: '600'
    lineHeight: '1.3'
  canvas-title:
    fontFamily: 'sans-serif'
    fontSize: 13px
    fontWeight: '700'
    lineHeight: '1.2'
  canvas-node:
    fontFamily: 'sans-serif'
    fontSize: 11px
    fontWeight: '700'
    lineHeight: '1.2'
rounded:
  xs: 5px
  sm: 7px
  md: 10px
  lg: 14px
  shell: 16px
  full: 999px
spacing:
  '1': 4px
  '2': 6px
  '3': 8px
  '4': 10px
  '5': 12px
  '6': 16px
  header-padding: '8px 12px'
  hud-padding: 12px
  card-padding: '10px 11px'
  radar-padding: '11px 12px'
  block-gap: 11px
  diagram-viewbox-width: 460px
  stage1-canvas-height: 104px
  stage2-canvas-height: 270px
  canvas-width: 600px
  canvas-height: 250px
  export-canvas-width: 880px
  export-canvas-height: 230px
components:
  hud-header:
    background: '{colors.bg-surface}'
    borderBottom: '{colors.border}'
    padding: '{spacing.header-padding}'
    typography: '{typography.brand-title}'
  distill-btn:
    background: '{colors.accent-soft}'
    border: '{colors.accent-border}'
    foreground: '{colors.accent}'
    radius: '{rounded.sm}'
    typography: '{typography.pill}'
  gear-btn:
    background: '{colors.bg-card}'
    hoverBackground: '{colors.bg-card-hover}'
    border: '{colors.border}'
    hoverBorder: '{colors.border-strong}'
    foreground: '{colors.text-secondary}'
    hoverForeground: '{colors.text-primary}'
    radius: '{rounded.sm}'
    size: 28px
  xray-toggle:
    background: '{colors.bg-card}'
    border: '{colors.border-strong}'
    foreground: '{colors.text-secondary}'
    activeBackground: '{colors.accent-soft}'
    activeBorder: '{colors.accent-border}'
    activeForeground: '{colors.accent}'
    radius: '{rounded.full}'
    typography: '{typography.pill}'
  gear-popover:
    background: '{colors.bg-card}'
    border: '{colors.border-strong}'
    chipBackground: '{colors.bg-elevated}'
    chipBorder: '{colors.border}'
    radius: '{rounded.md}'
    width: 235px
    typography: '{typography.control}'
  view-switcher:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    activeBackground: '{colors.bg-card}'
    activeForeground: '{colors.text-primary}'
    inactiveForeground: '{colors.text-secondary}'
    radius: '{rounded.md}'
    buttonRadius: '{rounded.sm}'
    typography: '{typography.control}'
  radar-card:
    background: '{colors.bg-card}'
    border: '{colors.border}'
    symbolBackground: '{colors.accent-soft}'
    symbolBorder: '{colors.accent-border}'
    symbolForeground: '{colors.accent}'
    radius: '{rounded.md}'
    padding: '{spacing.radar-padding}'
    headlineTypography: '{typography.radar-headline}'
  waiting-badge:
    radius: '{rounded.full}'
    typography: '{typography.pill}'
    choiceBackground: '{colors.warn-soft}'
    choiceForeground: '{colors.warn}'
    choiceBorder: '{colors.warn-border}'
    actionBackground: '{colors.accent-soft}'
    actionForeground: '{colors.accent}'
    actionBorder: '{colors.accent-border}'
    replyBackground: '{colors.purple-soft}'
    replyForeground: '{colors.purple}'
    replyBorder: '{colors.purple-border}'
    blockedBackground: '{colors.risk-soft}'
    blockedForeground: '{colors.risk}'
    blockedBorder: '{colors.risk-border}'
    noneBackground: '{colors.ok-soft}'
    noneForeground: '{colors.ok}'
    noneBorder: '{colors.ok-border}'
  action-chip:
    background: '{colors.bg-elevated}'
    border: '{colors.border-strong}'
    foreground: '{colors.text-primary}'
    primaryBackground: '{colors.accent-soft}'
    primaryBorder: '{colors.accent-border}'
    primaryForeground: '{colors.accent}'
    selectedBackground: '{colors.ok-soft}'
    selectedBorder: '{colors.ok-border}'
    selectedForeground: '{colors.ok}'
    radius: '{rounded.sm}'
    typography: '{typography.control}'
  inline-reply-box:
    inputBackground: '{colors.bg-elevated}'
    inputBorder: '{colors.border-strong}'
    submitBackground: '{colors.accent}'
    submitForeground: '{colors.text-on-accent}'
    radius: '{rounded.xs}'
    typography: '{typography.control}'
  minimal-strip:
    background: '{colors.bg-card}'
    border: '{colors.ok-border}'
    badgeBackground: '{colors.ok-soft}'
    badgeForeground: '{colors.ok}'
    radius: '{rounded.md}'
    typography: '{typography.control}'
  choice-grid:
    gap: '{spacing.2}'
    itemBackground: '{colors.bg-elevated}'
    itemHoverBackground: '{colors.bg-card-hover}'
    itemBorder: '{colors.border}'
    itemHoverBorder: '{colors.accent-border}'
    itemPickedBackground: '{colors.ok-soft}'
    itemPickedBorder: '{colors.ok-border}'
    keyBackground: '{colors.bg-card}'
    barTrack: '{colors.border}'
    barFill: '{colors.accent}'
    radius: '{rounded.md}'
    typography: '{typography.block-body}'
  svg-stage:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    radius: '{rounded.md}'
    padding: '{spacing.2}'
    nodeFill: '{colors.bg-card}'
    nodeSelectedFill: '{colors.accent-soft}'
    nodeRiskStroke: '{colors.risk}'
    nodeWarnStroke: '{colors.warn}'
    nodeActiveStroke: '{colors.accent}'
    nodeOkStroke: '{colors.ok}'
    edgeStroke: '{colors.accent}'
    typography: '{typography.code-chip}'
  powerup-dock:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    activeBackground: '{colors.accent-soft}'
    activeBorder: '{colors.accent-border}'
    activeForeground: '{colors.accent}'
    radius: '{rounded.sm}'
    typography: '{typography.micro}'
  node-inspector:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    foreground: '{colors.text-secondary}'
    radius: '{rounded.sm}'
    padding: '{spacing.3}'
    typography: '{typography.block-body}'
  proof-pill:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    okBackground: '{colors.ok-soft}'
    okBorder: '{colors.ok-border}'
    okForeground: '{colors.ok}'
    riskBackground: '{colors.risk-soft}'
    riskBorder: '{colors.risk-border}'
    riskForeground: '{colors.risk}'
    infoForeground: '{colors.text-secondary}'
    detailBackground: '{colors.bg-elevated}'
    radius: '{rounded.sm}'
    typography: '{typography.pill}'
  audit-row:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    promoteBackground: '{colors.warn-soft}'
    promoteBorder: '{colors.warn-border}'
    promoteForeground: '{colors.warn}'
    checkAccent: '{colors.ok}'
    checkDoneColor: '{colors.text-muted}'
    radius: '{rounded.sm}'
    typography: '{typography.block-body}'
  check-row:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    accent: '{colors.ok}'
    doneForeground: '{colors.text-muted}'
    radius: '{rounded.sm}'
    typography: '{typography.block-body}'
  concept-pill:
    background: '{colors.bg-elevated}'
    border: '{colors.border-strong}'
    foreground: '{colors.text-primary}'
    activeBackground: '{colors.accent-soft}'
    activeBorder: '{colors.accent-border}'
    activeForeground: '{colors.accent}'
    radius: '{rounded.full}'
    typography: '{typography.control}'
  stage1-drawer:
    background: '{colors.bg-elevated}'
    border: '{colors.accent-border}'
    analogyBackground: '{colors.bg-card}'
    analogyBorder: '{colors.accent}'
    canvasBackground: '{colors.bg-panel}'
    ctaBackground: '{colors.accent}'
    ctaForeground: '{colors.text-on-accent}'
    targetTagBackground: '{colors.purple-soft}'
    targetTagForeground: '{colors.purple}'
    targetTagBorder: '{colors.purple-border}'
    radius: '{rounded.md}'
    typography: '{typography.block-body}'
  stage2-popout:
    background: '{colors.bg-surface}'
    headerBackground: '{colors.bg-card}'
    border: '{colors.border-strong}'
    viewportBackground: '{colors.bg-elevated}'
    excalidrawBackground: '{colors.excalidraw-stage-bg}'
    excalidrawInk: '{colors.excalidraw-ink}'
    excalidrawGridDot: '{colors.excalidraw-grid-dot}'
    gridDot: '{colors.grid-dot}'
    telemetryBackground: '{colors.telemetry-pill-bg}'
    telemetryForeground: '#e7edf6'
    radius: '{rounded.shell}'
    titleTypography: '{typography.stage2-title}'
  stage2-toolbar:
    background: '{colors.bg-card}'
    borderBottom: '{colors.border}'
    buttonBackground: '{colors.bg-elevated}'
    buttonBorder: '{colors.border}'
    buttonForeground: '{colors.text-secondary}'
    activeBackground: '{colors.accent-soft}'
    activeBorder: '{colors.accent-border}'
    activeForeground: '{colors.accent}'
    radius: '{rounded.sm}'
    typography: '{typography.pill}'
  stage2-deep-card:
    background: '{colors.bg-card}'
    border: '{colors.border}'
    titleForeground: '{colors.text-muted}'
    bodyForeground: '{colors.text-secondary}'
    radius: '{rounded.md}'
    padding: '{spacing.card-padding}'
    typography: '{typography.block-body}'
  missing-banner:
    background: '{colors.warn-soft}'
    border: '{colors.warn-border}'
    foreground: '{colors.text-primary}'
    highlightForeground: '{colors.warn}'
    ctaBackground: '{colors.warn}'
    ctaForeground: '{colors.text-on-warn}'
    ctaLightForeground: '{colors.text-on-warn-light}'
    radius: '{rounded.md}'
    typography: '{typography.block-body}'
  unclear-box:
    background: '{colors.warn-soft}'
    border: '{colors.warn-border}'
    titleForeground: '{colors.warn}'
    quoteBackground: '{colors.bg-elevated}'
    radius: '{rounded.md}'
    typography: '{typography.block-body}'
  explainer-stage:
    background: '{colors.explainer-stage-bg}'
    lightBackground: '{colors.explainer-stage-bg-light}'
    border: '{colors.border-strong}'
    gridColor: '{colors.canvas-grid-line}'
    lightGridColor: '{colors.canvas-grid-line-light}'
    pulseColor: '{colors.accent}'
    radius: '{rounded.md}'
    titleTypography: '{typography.canvas-title}'
    nodeTypography: '{typography.canvas-node}'
  lesson-card:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    confirmedBackground: '{colors.ok-subtle}'
    confirmedBorder: '{colors.ok-border}'
    radius: '{rounded.md}'
    typography: '{typography.block-body}'
  lesson-form:
    background: '{colors.bg-elevated}'
    border: '{colors.border-strong}'
    inputBackground: '{colors.bg-card}'
    focusBorder: '{colors.accent}'
    radius: '{rounded.md}'
    typography: '{typography.block-body}'
  memory-code-box:
    background: '{colors.bg-elevated}'
    border: '{colors.border}'
    radius: '{rounded.md}'
    typography: '{typography.code}'
  history-item:
    background: '{colors.bg-card}'
    border: '{colors.border}'
    hoverBorder: '{colors.accent-border}'
    activeBackground: '{colors.accent-soft}'
    activeBorder: '{colors.accent-border}'
    radius: '{rounded.md}'
    typography: '{typography.control}'
  snapshot-banner:
    background: '{colors.warn-soft}'
    border: '{colors.warn-border}'
    foreground: '{colors.text-primary}'
    actionBackground: '{colors.bg-card}'
    actionBorder: '{colors.border-strong}'
    radius: '{rounded.sm}'
    typography: '{typography.control}'
  hud-toast:
    background: '{colors.ok-soft}'
    border: '{colors.ok-border}'
    foreground: '{colors.text-primary}'
    iconOk: '{colors.ok}'
    warnBackground: '{colors.warn-soft}'
    warnBorder: '{colors.warn-border}'
    warnForeground: '{colors.text-primary}'
    iconWarn: '{colors.warn}'
    riskBackground: '{colors.risk-soft}'
    riskBorder: '{colors.risk-border}'
    riskForeground: '{colors.text-primary}'
    iconRisk: '{colors.risk}'
    radius: '{rounded.sm}'
    typography: '{typography.control}'
---

# Vibe Debrief — Design Specification (`DESIGN.md`)

> Visual identity and token contract for `assets/panel.html` (`ui://vibe-debrief/panel.html`) and standalone offline HTML exports (`generateStandaloneHtmlArtifact`), reflecting the shipped **Cockpit HUD (`v0.4.0`)** architecture while preserving `v0.3.0` theme-parity and CSP hardening (`R10`, `R11`). Behavioral rules, IA, and journeys live in [EXPERIENCE.md](./EXPERIENCE.md); the separate next-generation **VibeCompass v1** track lives in [../ux-vibecompass-v1/DESIGN.md](../ux-vibecompass-v1/DESIGN.md).

## Brand & Style

Vibe Debrief is a **10-second developer cockpit HUD** built for ZCode's narrow right-side panel (`320–460px`). Its aesthetic posture balances two complementary moods:
1. **Night-Watch Telemetry (Default Dark HUD):** Deep obsidian slate surfaces (`#090d13` → `#182130`) with hairline translucent borders, subtle dot-matrix diagram backdrops, and crisp electric-sky (`{colors.accent}`) callouts so signal cuts through immediately.
2. **Field Desk Light (Synced Light Theme):** Warm archival paper surfaces (`#efeae0` → `#fbf9f4` → `#ffffff`) tuned for daylight reading without sterile glare, paired with darkened ink-grade semantic accents (`#0284c7`, `#059669`, `#b45309`, `#be123c`).

Visual chrome stays razor-thin: a single compact top strip (`{components.hud-header}`) paired with a 3-segment `{components.view-switcher}` replaces stacked control bars, freeing ~85% of the above-the-fold panel for situational radar, kinetic SVG topology, proof chips, and clickable concepts. See [mockups/cockpit-hud.html](./mockups/cockpit-hud.html) for the interactive visual composition baseline (covering `hud-header`, 4-row prototype `gear-popover`, `radar-card`, `choice-grid`, `svg-stage`, `concept-pill` + `stage1-drawer`, `stage2-popout`, and `missing-banner`); `DESIGN.md` and `EXPERIENCE.md` win on any conflict (including the full 6-row `gear-popover`, `view-switcher`, and Field Desk Light canvas stage tokens).

Two hard engineering constraints govern every visual choice:
1. **Zero external dependencies:** All styles, inline SVGs, and `<canvas>` visuals render with system UI/mono fonts and pure CSS/SVG/2D Canvas — zero external CSS frameworks, icon fonts, or CDNs.
2. **CSP `unsafeEval: false` & host-theme sync:** The panel runs in an isolated MCP App iframe (`text/html;profile=mcp-app`) and switches dynamically between dark (`:root`) and Field Desk Light (`body.theme-light` / `html[data-theme="light"]`) via host context notifications.

## Colors

Vibe Debrief is **dark-first** with a complete **Field Desk Light** override table. Alpha tints (`-soft`, `-border`, dot grids) use `rgba()` in CSS and 8-digit hex equivalents in frontmatter.

| Role | Dark HUD Token | Field Desk Light Token | Purpose & Boundary |
| --- | --- | --- | --- |
| App / shell canvas | `{colors.bg-app}` (`#090d13`), `{colors.bg-panel}` (`#121924`) | `{colors.bg-app-light}` (`#efeae0`), `{colors.bg-panel-light}` (`#fbf9f4`) | Outer viewport, panel container, Stage 1 inline canvas wrap. |
| Header & Stage 2 chrome | `{colors.bg-surface}` (`#101620`) | `{colors.bg-surface-light}` (`#f7f4ec`) | Pinned 1-strip header, Stage 2 external pop-out frame. |
| Card & interactive tile | `{colors.bg-card}` (`#182130`), `{colors.bg-card-hover}` (`#1e293b`) | `{colors.bg-card-light}` (`#ffffff`), `{colors.bg-card-hover-light}` (`#f3efe6`) | `radar-card`, composable micro-blocks, `gear-popover`, SVG nodes. |
| Inset / elevated well | `{colors.bg-elevated}` (`#0d131c`) | `{colors.bg-elevated-light}` (`#f1ece1`) | Segmented track, SVG/diagram stage, `action-chip`, `stage1-drawer`, `proof-detail`. |
| Translucent hairline borders | `{colors.border}` (`rgba(148,163,184,0.14)`), `{colors.border-strong}` (`0.28`) | `{colors.border-light}` (`rgba(30,41,59,0.12)`), `{colors.border-strong-light}` (`0.24`) | Card containment (`border`) and clickable chip/popover edges (`border-strong`). |
| Text hierarchy | `{colors.text-primary}` (`#e7edf6`), `{colors.text-secondary}` (`#9aa9be`), `{colors.text-muted}` (`#69788e`) | `{colors.text-primary-light}` (`#17202e`), `{colors.text-secondary-light}` (`#4c5a6d`), `{colors.text-muted-light}` (`#768396`) | Primary headlines/claims, descriptions, uppercase eyebrows/timestamps. |
| Sky accent (`Tech` / Active / Flow) | `{colors.accent}` (`#38bdf8`), `{colors.accent-soft}`, `{colors.accent-border}` | `{colors.accent-light}` (`#0284c7`), `{colors.accent-soft-light}`, `{colors.accent-border-light}` | X-Ray `Tech` active state, symbol pills, SVG flow arrows, `Action` waiting state, primary CTA (`{colors.text-on-accent}` `#06121e` text). |
| Emerald (`Verified` / `None` / `Confirmed`) | `{colors.ok}` (`#34d399`), `{colors.ok-soft}`, `{colors.ok-border}` | `{colors.ok-light}` (`#059669`), `{colors.ok-soft-light}`, `{colors.ok-border-light}` | `ok` semantic accents/borders, `All Clear` waiting badge, `Minimal Mode` badge, picked choice, confirmed `MEMORY.md` lessons, `hud-toast` ok variant. |
| Amber (`Choice` / `Unclear` / `Missing Plugin`) | `{colors.warn}` (`#fbbf24`), `{colors.warn-soft}`, `{colors.warn-border}` | `{colors.warn-light}` (`#b45309`), `{colors.warn-soft-light}`, `{colors.warn-border-light}` | `Pick a Choice` waiting badge, `unclear-box`, `missing-banner` + install CTA (`{colors.text-on-warn}` `#140d00` dark / `{colors.text-on-warn-light}` `#ffffff` light), `💡→Rule` promote pill. |
| Rose (`Blocked` / `High Risk`) | `{colors.risk}` (`#fb7185`), `{colors.risk-soft}`, `{colors.risk-border}` | `{colors.risk-light}` (`#be123c`), `{colors.risk-soft-light}`, `{colors.risk-border-light}` | `Blocked` waiting badge, high-risk SVG nodes, unverified/failing `proof-pill.risk`. |
| Violet (`Reply` / `Target Tag`) | `{colors.purple}` (`#a78bfa`), `{colors.purple-soft}`, `{colors.purple-border}` | `{colors.purple-light}` (`#6d28d9`), `{colors.purple-soft-light}`, `{colors.purple-border-light}` | `Answer Question` waiting badge, Stage 1 target plugin tag (`Excalidraw`, `Visualize`, `VectorCraft`). |
| Teal (`STE-80` Clarity Guard) | `{colors.teal}` (`#2dd4bf`), `{colors.teal-soft}`, `{colors.teal-border}` | `{colors.teal-light}` (`#0d9488`), `{colors.teal-soft-light}`, `{colors.teal-border-light}` | `STE-80 Active` clarity status indicator and language badge. |
| Special canvas stages | `{colors.explainer-stage-bg}` (`#070b12`), `{colors.canvas-grid-line}` (`#38bdf814`), `{colors.excalidraw-stage-bg}` (`#faf8f2`), `{colors.telemetry-pill-bg}` | `{colors.explainer-stage-bg-light}` (`#f1ece1`), `{colors.canvas-grid-line-light}` (`#0284c714`), `{colors.excalidraw-stage-bg}` (`#faf8f2`) | 3b1b blueprint stage (`#070b12` dark / `#f1ece1` light with accent blueprint grid), Excalidraw warm whiteboard (`#faf8f2` with `{colors.excalidraw-ink}` + `{colors.excalidraw-grid-dot}`), Stage 2 floating telemetry pill. |

**Contrast & Theme Parity Floor (`R10`):**
- Load-bearing body text (`{colors.text-primary}` / `{colors.text-secondary}` on `{colors.bg-app}`, `{colors.bg-surface}`, `{colors.bg-panel}`, `{colors.bg-card}`, `{colors.bg-elevated}`) satisfies WCAG 2.1 AA (`>= 4.5:1`), and interactive strokes/accents/focus rings satisfy `>= 3:1` in both Dark HUD and Field Desk Light.
- **Field Desk Light Semantic Wash Rule:** Soft-filled semantic banners, toasts, active chips/tabs, and confirmation buttons use `{colors.text-primary}` (`#17202e` in light, `>= 13.3:1` contrast) for readable `10–13px` labels and copy rather than `#059669` (`3.18:1` on `ok-soft-light`), `#0284c7`, or `#b45309` (`4.21:1` on `warn-soft-light`). In `assets/panel.html`, this covers `.hud-toast`, `.status-banner`, `.btn-success`, `.distill-btn`, `.xray-toggle[data-mode="tech"]`, `.pop-chip[aria-pressed="true"]`/`:hover`, `.view-tab.active`, `.action-chip.primary`/`.selected`/`:hover`, `.concept-pill.active`/`:hover`, `.target-tag`, `.proof-pill.ok`/`.risk`, `.powerup-btn.active`/`.complex-pulse`, `.node-inspector code`, `.pill-bug`/`.pill-impl`/`.pill-persona`/`.pill-success`/`.pill-warning`/`.pill-teal`, `.wait-badge`, `.sym`, `.analogy-title`, `.mini-promote-btn`, `.minimal-badge`, `.unclear-title`, `.missing-artifact-link`, `.lesson-form-title`, and `#explainerSceneTitle`. In `generateStandaloneHtmlArtifact` (`@media (prefers-color-scheme: light)` placed **after** base rules in `<style>` so CSS cascade never shadows it), it covers `.pill.bug`, `.pill.impl`, `.pill.ste`, `.pill.ok`, `.pill.warn`, `.script-summary`, `.sym`, `.action-chip.primary`/`.selected`/`:hover`, `.proof-pill.ok`/`.risk`, `.choice-item.picked`, `.xray-toggle[data-mode="tech"]`, `.scene-pill.active`, `.wait-badge` (including `.none`/`.blocked`/`.choice`/`.action`/`.reply`), `.pill.grammar`, `.missing-banner strong`, and `.unclear-title`. Solid amber CTAs pair `{colors.warn-light}` with `{colors.text-on-warn-light}` (`#ffffff`, `5.02:1` vs. `3.85:1` for `#140d00`).
- **v0.3.0 → vNext Parity Rule:** SVG nodes, SVG edge labels, and inline `<canvas>` frames read resolved CSS custom properties (`getComputedStyle(document.documentElement)`) rather than hardcoded dark hexes, guaranteeing crisp legibility under `body.theme-light`, `html[data-theme="light"]`, and standalone `@media (prefers-color-scheme: light)` exports. `{colors.text-muted}` (`#69788e` dark / `#768396` light, `>= 3:1` UI/large-text contrast) is restricted strictly to non-essential uppercase eyebrows, timestamps, and completed strikethroughs — never load-bearing copy.

## Typography

Two native font stacks ensure zero-latency rendering and crisp identifier legibility across Plain (`STE-80`) and Technical (`X-Ray`) modes:
- **UI Sans (`--font-sans`):** `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
- **Code & X-Ray Mono (`--font-mono`):** `"JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`

**Type Ramp:**
- **Stage 2 Header (`{typography.stage2-title}`):** `15px` / `700` / `1.3` — popped-out visual canvas title.
- **Brand Title (`{typography.brand-title}`):** `13px` / `700` / `1.3` (`-0.01em` tracking).
- **10s Radar Headline (`{typography.radar-headline}`):** `12.8px` / `600` / `1.48` — concise 1-sentence summary with inline `{typography.code-chip}` symbol pills.
- **Body & Micro-Block Copy (`{typography.body}`, `{typography.block-body}`):** `13px` shell base (`1.45`); `12px` / `1.48` inside choices, Stage 1 drawer, missing-plugin banner, and audit rows.
- **Controls & Pills (`{typography.control}`, `{typography.pill}`):** `11.5px` / `600` for action chips, tabs, and popover controls; `11px` / `700` for waiting badges, X-Ray pill, and proof pills.
- **Eyebrows & Micro (`{typography.eyebrow}`, `{typography.micro}`):** `10px` / `700` uppercase (`0.08em` tracking) for block kickers (`WHAT JUST HAPPENED`, `WAITING ON YOU`); `10px` / `600` for trade-off bars and power-up dock tags.
- **Monospace Evidence (`{typography.code}`, `{typography.code-chip}`):** `11px` for `proof-detail`, raw unclear quote, `MEMORY.md` preview, and inline symbol tags.

## Layout & Spacing

Designed for a **narrow vertical ZCode sidebar (`320–460px`, default prototype `380px`)** with optional Stage 2 external pop-out on the main workspace canvas:

- **Pinned Header Stack (`{components.hud-header}` + `{components.view-switcher}`):** A single top bar (`padding: {spacing.header-padding}`) holds Brand mark + `{components.distill-btn}` on the left and `{components.xray-toggle}` + `{components.gear-btn}` on the right, paired directly beneath with the compact 3-segment `{components.view-switcher}` (`HUD` | `Visual` | `Memory & History`) inside one sticky `{colors.bg-surface}` chrome (~72px total height) — keeping >85% of the initial viewport free for the 10s Radar and Visual Centerpiece while preventing wrapping on `320px` panels. Above `390px`, `{components.view-switcher}` allocates proportional column tracks (`minmax(0, 0.78fr) minmax(0, 0.82fr) minmax(0, 1.4fr)`) with `.view-tab-label` ellipsis on `Memory & History (N)`; at `<= 390px`, it switches to `auto auto minmax(0, 1fr)` with compact tab padding (`4px 6px`, `11px` font) so tab labels never clip at `320–360px` or stretch parentheses at `460px`. At `<= 340px`, `.hud-header-strip` wraps cleanly onto two lines, hiding `.brand-workspace` and right-aligning `.hud-controls` (`margin-left: auto`).
- **Scrollable HUD Body (`padding: {spacing.hud-padding}; gap: {spacing.block-gap}`):** Stacks `radar-card` (or `minimal-strip`) followed by composed Micro-Blocks (`11px` vertical rhythm, `{spacing.card-padding}` internal padding).
- **Gear Popover (`{components.gear-popover}`):** Anchored `top: 46px; right: 10px; width: 235px` above the HUD body (and dropping to `top: 72px` inside `@media (max-width: 340px)` after the base rule so it clears the wrapped 2-row header without overlapping `{components.gear-btn}`) so theme, language, persona, clarity guard, model preference, and HTML export never clutter the header strip.
- **SVG Multi-Grammar Stage (`viewBox="0 0 {spacing.diagram-viewbox-width} H"`):** Scales fluidly (`width: 100%; height: auto`) with grammar-appropriate layouts (`Sequence`, `FlowDiff`, `Subway Layer Map`, `Before/After Split`, `Decision Tree`) capped at 6 primary nodes so labels remain readable at `320px`.
- **Stage 1 vs Stage 2 Spatial Boundary:** Stage 1 inline micro-visuals stay bounded at `height: {spacing.stage1-canvas-height}` (`104px`) inside the panel; Stage 2 full interactive canvases (`height: {spacing.stage2-canvas-height}` `270px+` viewport + 3-column `{components.stage2-deep-card}` grid `repeat(auto-fit, minmax(200px, 1fr))` on `>= 740px`) always pop out onto the main ZCode stage or a standalone browser window.
- **Narrow-Panel Wrapping Guard (`320px` Floor):** Headlines (`.tldr-headline`), Stage 1 drawer prose (`.stage1-title`, `.stage1-copy`, `.stage1-analogy`), artifact links (`.missing-artifact-link`), wrapped action/proof/concept/file chips (`.action-chip`, `.proof-pill`, `.concept-pill`, `.file-badge` with `max-width: 100%; text-align: left`), `.node-inspector` (`flex-wrap: wrap; overflow-wrap: anywhere`), memory directory labels (`#memoryDirPathLabel` and its wrapper), lesson titles (`.lesson-title`), history rows (`.history-item`), and `{components.hud-toast}` apply `word-break: break-word` / `overflow-wrap: anywhere` and `flex-wrap: wrap`, while `.lesson-title-row` uses `flex-wrap: wrap` with single-line truncated `.pill` badges (`white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis`) so long identifiers, memory paths, or `.md` slug pills never squish or force horizontal scrollbars at `320px`.

**6-View Spatial Matrix (Panel, Popover, Main Stage & Offline Export):**

| View / Surface | Container Envelope | Primary Visual Stack |
| --- | --- | --- |
| `HUD` (Default) | `320–460px` scrollable body (`padding: {spacing.hud-padding}`, `gap: {spacing.block-gap}`) | Optional `{components.snapshot-banner}` + inline `{components.missing-banner}` → `{components.radar-card}` (or `{components.minimal-strip}`) → composed `.micro-block`s (`choice-grid`, `unclear-box`, `concept-pill` + `stage1-drawer`, `svg-stage` + `touchedFilesStrip` + `node-inspector` + `powerup-dock`, `proof-pill` + `audit-row` + `check-row`, `lesson-card` + `lesson-form`). |
| `Visual` (Curator Tour) | `320–460px` scrollable body | `{components.explainer-stage}` (`600×250` `<canvas>`, `width: 100%; height: auto`) + transport row + wrapping `scene-pill` strip + active caption box + copyable `script-box` (or centered `visual-empty-prompt` on minimal/empty-scene turns). |
| `Memory & History` | `320–460px` scrollable body | Confirmed Lesson Bank card (`<= 50` emerald-washed `{components.lesson-card}`s) + live `MEMORY.md` `{components.memory-code-box}` (`max-height: 260px`) + 15-turn `{components.history-item}` list (`.active-snapshot` highlights active replay). |
| `Settings & Export` | `235px` floating `{components.gear-popover}` (`top: 46px; right: 10px`) | 6 compact label + `{colors.bg-elevated}` chip rows (`Surface Theme`, `Language`, `Persona`, `Clarity Guard`, `Model`, `Export HTML`). |
| `Stage 2 Pop-Out` | Main ZCode stage / desktop `>= 740px` (`{rounded.shell}`) | `stage2-header` → optional `{components.missing-banner}` → `{components.stage2-toolbar}` + `270px+` stage (`grid-dot` or `#faf8f2` Excalidraw paper) with floating `{colors.telemetry-pill-bg}` pill → 3-column `{components.stage2-deep-card}` grid. |
| `Standalone HTML Export` | Desktop browser (`max-width: 960px`, `padding: 24px`) | Auto-themed `@media (prefers-color-scheme: light)` container with `10s Radar` + local `X-Ray` toggle, optional Stage 2 3-column fallback + `missing-banner`, optional `unclear-box`, `choice-grid`, `460px` viewBox 5-grammar SVG + `#fileChips` + `nodeInspector`, 2-col storyboard/oversight grids, `880×230` Canvas tour with `scene-pill` keyboard strip, and checklist/script verification. |

## Elevation & Depth

Depth comes from **tonal surface stepping + crisp `1px` borders** rather than heavy shadows:
- **Flat Tonal Hierarchy:** `bg-app` → `bg-surface` → `bg-panel` → `bg-card` → `bg-elevated` wells, separated by `{colors.border}` and `{colors.border-strong}`.
- **Subtle Dot-Matrix Texture:** Diagram and Stage 2 viewports use a `1px` radial dot grid (`18px × 18px`, `{colors.grid-dot}`) to visually separate spatial canvases from prose blocks.
- **Restrained Floating Shadows:** Only the HUD shell frame (`0 18px 48px rgba(0,0,0,0.45)` dark / `0 12px 32px rgba(30,41,59,0.10)` light) and `gear-popover` (`0 12px 32px rgba(0,0,0,0.55)`) carry elevation shadows so floating controls clearly detach from cards beneath them.
- **Keyboard Focus Elevation (`R11`):** Interactive buttons, tabs, SVG nodes, concept pills, and history cards render a `2px solid` `:focus-visible` outline (`{colors.accent}` dark / `{colors.accent-light}` light, `2px` offset) meeting `>= 3:1` contrast across every surface.

## Shapes

A crisp **5px–16px** geometric scale (`{rounded.*}`):
- `{rounded.shell}` (`16px`): Outer HUD panel shell and Stage 2 external frame.
- `{rounded.lg}` (`14px`): Large Stage 2 viewport / outer workspace cards.
- `{rounded.md}` (`10px`): `radar-card`, composable `.micro-block`, `gear-popover`, `svg-stage`, `stage1-drawer`, `missing-banner`, `lesson-card`, `history-item`.
- `{rounded.sm}` (`7px`): `action-chip`, `proof-pill`, `popout-btn`, `stage1-canvas-wrap`, `powerup-dock` buttons, `view-switcher` segments, `snapshot-banner`, `hud-toast`.
- `{rounded.xs}` (`5px`): `choice-key` badges, inline symbol `.sym` tags, `inline-reply-box` controls.
- `{rounded.full}` (`999px`): `xray-toggle`, `waiting-badge`, `concept-pill`, `target-tag`, status pills.

## Components

Every visual component in the Cockpit HUD contract (paired with behavioral contracts in [EXPERIENCE.md](./EXPERIENCE.md#component-patterns)):

| Component | Token Spec | Visual Anatomy & States |
| --- | --- | --- |
| `hud-header`, `distill-btn`, `gear-btn` | `{components.hud-header}`, `{components.distill-btn}`, `{components.gear-btn}` | Single compact top bar (`8px 12px`) with brand clock/spark icon, workspace title, compact `Distill` refresh button, `xray-toggle`, and `28×28px` `gear-btn`. |
| `xray-toggle` | `{components.xray-toggle}` | `999px` pill displaying `X-Ray: Plain ↔ Tech`; shifts to `{colors.accent-soft}` fill and `{colors.accent-border}` stroke when `data-mode="tech"`. |
| `gear-popover` | `{components.gear-popover}` | `235px` floating menu triggered by `28×28px` `gear-btn` (`top: 46px; right: 10px`, dropping to `top: 72px` at `<= 340px` below the wrapped 2-row header); stacks 6 compact key/chip rows (`Surface Theme`, `Language`, `Persona`, `Clarity Guard`, `Model`, `Export HTML`). |
| `view-switcher` | `{components.view-switcher}` | Compact 3-segment tablist (`HUD` \| `Visual` \| `Memory & History`) pinned directly below `hud-header` (`margin: 0 12px 8px`) on `{colors.bg-surface}` using proportional `minmax` columns (`0.78fr / 0.82fr / 1.4fr`) and `<= 390px` `auto auto minmax(0, 1fr)` (`4px 6px`, `11px`) + `.view-tab-label` ellipsis to prevent clipping at `320–360px`. |
| `radar-card` | `{components.radar-card}` | Top hero card pairing `WHAT JUST HAPPENED` eyebrow, verdict pill, verification confidence pill, clickable `complexityPill` (`🧩 Complex · ▶ Visual`), <=14-word headline (with inline `.sym` code badges in Tech mode), `radar-meta-row`, collapsible `analogy-box`, and dashed-top `WAITING ON YOU` footer. |
| `waiting-badge` & `action-chip` | `{components.waiting-badge}`, `{components.action-chip}` | Semantic pill with `6px` status dot (`Choice` amber, `Action` sky, `Reply` violet, `Blocked` rose, `None` emerald) + wrapping `action-chip` quick-reply buttons (`.primary`, `.selected`). |
| `inline-reply-box` | `{components.inline-reply-box}` | Single-line input + accent submit button appearing inside `radar-card` when state is `Reply`. |
| `minimal-strip` | `{components.minimal-strip}` | Collapsed 1-line bar (`{colors.ok-border}`) for trivial turns showing verified badge, 1-line label, and `Expand` link. |
| `choice-grid` & `choice-item` | `{components.choice-grid}` | Vertical stack of selectable cards; each has `20×20px` monospace key (`A`/`B`), bold title, subtext, optional `34×4px` trade-off bars, and emerald `.picked` state. |
| `svg-stage`, `node-inspector`, `powerup-dock` | `{components.svg-stage}`, `{components.node-inspector}`, `{components.powerup-dock}` | Inset `1px`-bordered diagram stage (`460px` viewBox) with risk-coded nodes (`stroke-width: 2.4` on hover/focus-visible in panel and `2.6` in offline HTML exports for white light-card legibility), numbered edges, kinetic `.dash-flow` dashed pulse, synchronized `touchedFilesStrip` chips (matched + unmatched `.selected` state), click-to-inspect `node-inspector` bar (`role`, `risk`, `file`), and `powerup-dock` pill row (`[SVG]`, `[Excalidraw]`, `[Interactive Gen UI]`, `[VectorCraft]`, `[Animate]`). |
| `proof-pill`, `audit-row`, `check-row` | `{components.proof-pill}`, `{components.audit-row}`, `{components.check-row}` | Compact inline badges (`ok` emerald, `risk` rose, `info` neutral) toggling monospace `proof-detail` drawer, paired with `audit-row` (`💡→Rule` promote pill) and emerald `check-row` verification checkboxes. |
| `concept-pill` & `stage1-drawer` | `{components.concept-pill}`, `{components.stage1-drawer}` | Wrapping `999px` technical term pills; active pill opens `{colors.accent-border}` inline drawer with target-plugin `target-tag`, `×` close button, `STE-80` explanation (`overflow-wrap: anywhere`), left-accented analogy box, `104px` micro-SVG stage, and full-width `Deep Dive & Pop Out ↗` CTA. |
| `stage2-popout`, `stage2-toolbar`, `stage2-deep-card`, `missing-banner` | `{components.stage2-popout}`, `{components.stage2-toolbar}`, `{components.stage2-deep-card}`, `{components.missing-banner}` | Main-stage visual shell with `stage2-toolbar`, `270px+` dot-grid or Excalidraw `#faf8f2` canvas, floating `{colors.telemetry-pill-bg}` telemetry bar (`#e7edf6` ink), and 3-column `stage2-deep-card` grid (`How It Works`, `Key Trade-off`, `In Your Codebase`). Missing plugins render an amber `missing-banner` (`Install <plugin>` CTA, clickable `.missing-artifact-link`, and `×` dismiss) both inline inside `HUD` (persisting across same-turn `tool-result` pushes) and above the Stage 2 built-in HTML fallback. |
| `unclear-box` | `{components.unclear-box}` | Amber-bordered fallback card showing honest uncertainty notice, monospace `raw-quote` snippet, and `Clarify (Fast / Cheapest Model)` + `Show Raw Reply` buttons (and rendered in offline exports when confidence < 0.55 or `rawQuote` exists). |
| `explainer-stage` | `{components.explainer-stage}` | `600×250` (`880×230` in offline exports) theme-resolved blueprint `<canvas>` curator tour (`#070b12` dark / `#f1ece1` light, `30px` grid, `▶`/`⏸`, `⏮`/`⏭`, speed, voice toggle, keyboard-navigable `scene-pill`s, and copyable `script-box`), unlockable anytime via `Visual` or `[Animate]`. |
| `lesson-card`, `lesson-form`, `memory-code-box` | `{components.lesson-card}`, `{components.lesson-form}`, `{components.memory-code-box}` | Rule cards (emerald wash when confirmed in `MEMORY.md`, `.lesson-title-row` `flex-wrap: wrap` + single-line truncated `.pill` badges so `.md` slugs never squish at `320px`), inline `➕ Add Lesson` form (`lesson-form-title`, `54px` textarea), `#memoryDirPathLabel` (`overflow-wrap: anywhere`), and scrollable monospace `MEMORY.md` preview. |
| `snapshot-banner`, `history-item` & `hud-toast` | `{components.snapshot-banner}`, `{components.history-item}`, `{components.hud-toast}` | Amber-tinted `snapshot-banner` pinned above `radar-card` during history replay (`Viewing Turn Snapshot · Return to Latest`), clickable `.active-snapshot`-highlighted turn rows, and wrapping `hud-toast` (`text-primary` ink over `ok`/`warn`/`risk` semantic border & soft wash for `>= 13:1` light-mode contrast). |

## Do's and Don'ts

- **Do** preserve semantic color discipline: emerald (`{colors.ok}`) = verified/clear/saved, amber (`{colors.warn}`) = choice/unclear/missing-plugin/rule-promote, rose (`{colors.risk}`) = blocked/high-risk, sky (`{colors.accent}`) = active/technical X-Ray/flow, violet (`{colors.purple}`) = reply/external plugin target.
- **Do** bind SVG, inline `<canvas>`, and standalone exports to resolved CSS variables so Dark HUD and Field Desk Light achieve full contrast parity (`R10`).
- **Do** keep the 320–460px sidebar visually uncluttered — pop full interactive whiteboards, simulations, and vector graphics out to Stage 2 rather than shrinking controls into unreadable scrollbars.
- **Don't** stack multi-row headers, persona chip bars, or full-file code diffs inside the top chrome.
- **Don't** introduce external fonts, CDN CSS/JS, inline `onclick=` attributes, or `eval` (`unsafeEval: false` / `C3`).
- **Don't** hide unverified claims behind celebratory green styling or exceed 6 primary nodes in the inline SVG diagram.
