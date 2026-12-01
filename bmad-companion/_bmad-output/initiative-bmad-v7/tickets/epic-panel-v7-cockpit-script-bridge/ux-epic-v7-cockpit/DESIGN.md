---
name: BMAD Companion — v7 Cockpit UX Delta
description: Epic E04 component-token delta inheriting Palette C (warm charcoal) dark/light colors, closed type ramp, radii, and elevation rules read-only from the system DESIGN.md.
status: final
updated: 2026-12-01
inherits: ../../../../planning-artifacts/ux-bmad-companion/DESIGN.md
sources:
  - ../../../../planning-artifacts/ux-bmad-companion/DESIGN.md
  - ../epic-panel-v7-cockpit-script-bridge.md
  - ../../../arch-spine-bmad-v7/arch-spine-bmad-v7.md
  - ../../../../../assets/panel.html
components:
  v7-context-card: # Compact top-of-Project card for active-initiative switching, workspace topology, and setup/migration notices
    background: '{colors.bg-secondary}'
    border: '{colors.border}'
    radius: '{rounded.DEFAULT}'
    padding: '{spacing.card-padding}'
    margin-bottom: '{spacing.5}'
    select-background: '{colors.bg-primary}'
    select-border: '{colors.border}'
    select-focus-border: '{colors.purple}'
  v7-notice-box: # Inset warning/info banner inside v7-context-card (mirrors turn-box geometry with semantic warning/accent/danger left rule)
    background: '{colors.bg-primary}'
    border-left-warning: '3px solid {colors.warning}'
    border-left-danger: '3px solid {colors.danger}'
    border-left-accent: '3px solid {colors.accent}'
    radius: '0 {rounded.lg} {rounded.lg} 0'
    padding: 8px 10px
    text-typography: '{typography.caption}'
  pill-built: # Distinct awaiting-sign-off lifecycle pill (never folded into pill-success)
    background: '{colors.warning-soft}'
    foreground: '{colors.warning}'
    radius: '{rounded.full}'
    padding: 1.5px 6px
    typography: '{typography.pill}'
  pill-unrefined: # Epic Inception Gate (refined: false) badge
    background: '{colors.warning-soft}'
    foreground: '{colors.warning}'
    radius: '{rounded.full}'
    padding: 1.5px 6px
    typography: '{typography.pill}'
  pill-blocked: # Unresolved after/blocks dependency or explicit blocked_reason badge
    background: '{colors.danger-soft}'
    foreground: '{colors.danger}'
    radius: '{rounded.full}'
    padding: 1.5px 6px
    typography: '{typography.pill}'
  pill-hitl: # Human-in-the-loop gate badge
    background: '{colors.purple-soft}'
    foreground: '{colors.purple}'
    radius: '{rounded.full}'
    padding: 1.5px 6px
    typography: '{typography.pill}'
  tracker-meta-line: # Read-only external tracker_id / tracker_status metadata (neutral ink, not a 3rd colored pill)
    foreground: '{colors.text-secondary}'
    typography: '{typography.micro}'
    fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace'
  script-confirm-dialog: # Tier-2 mutating / external-sync confirmation view inside #overlayLayer (AD-17, AD-25)
    backdrop: 'color-mix(in srgb, {colors.bg-primary} 72%, transparent)'
    background: '{colors.bg-secondary}'
    border: '{colors.border}'
    radius: '{rounded.DEFAULT}'
    padding: 16px 18px
    title-typography: '{typography.overlay-title}'
    body-typography: '{typography.overlay-body}'
    command-background: '{colors.bg-primary}'
    command-border: '{colors.border-subtle}'
    command-radius: '{rounded.lg}'
    command-typography: '{typography.overlay-command}'
    targets-max-height: 140px
    confirm-button: 'button-primary'
    cancel-button: 'button-default'
---

# BMAD Companion — v7 Cockpit Visual Delta (`E04`)

> Inherits all colors, dark/light surfaces, closed type ramp, radii, spacing, elevation, and Do's/Don'ts **read-only** from [the system DESIGN.md](../../../../planning-artifacts/ux-bmad-companion/DESIGN.md) (`Palette C — Warm charcoal`). Zero new hex literals or font sizes are introduced for `E04`.

## Visual Token Inheritance & Contrast Guarantees

1. **Zero new palette colors (`Palette C` strict):** All four v7 additions (`#v7ContextCard`, `built` vs `done` badges, `refined: false` / `blocked` / `hitl` flags, and `#overlayLayer` `script-confirm` dialogs) map exclusively onto existing `--bg-*`, `--text-*`, `--border*`, `--accent*`, `--success*`, `--warning*`, `--purple*`, and `--danger*` variables (`assets/panel.html:9-71`).
2. **Closed type ramp preserved (`RD-1`, `RD-6`):** Panel column elements use only `{typography.body}` (`14px`), `{typography.section-title}` (`14px`), `{typography.story-title}` (`13px`), `{typography.control}` (`12.5px`), `{typography.caption}` (`12.5px`), `{typography.mono-meta}` (`12.5px`), `{typography.pill}` (`12px`), `{typography.label-caps}` (`12px`), and `{typography.micro}` (`12px`). The `script-confirm` overlay uses `{typography.overlay-*}` (`19 / 16.5 / 15.5 / 14.5 / 13.5px`).
3. **WCAG AA parity inherited (`CD-1`–`CD-5`):** Every `pill-built`, `pill-unrefined`, `pill-blocked`, and `pill-hitl` pairing reuses the already-measured `warning/warning-soft` (`6.26:1` dark / `4.74:1` light), `danger/danger-soft` (`5.12:1` dark / `4.75:1` light), and `purple/purple-soft` (`5.88:1` dark / `4.72:1` light) pairs over `bg-secondary`.
4. **Two-hue card ceiling (`RD-5`):** Story rows and epic headers never show more than two semantic pill hues at once. `tracker_id` / `tracker_status` renders in neutral `{typography.micro}` mono (`{components.tracker-meta-line}`), and `v7` Tier-2 script triggers (`🔄 Sync…`, `🛠️ Refresh Setup…`, `✓ Mark Done…`) use `{components.button-default}` in the Project column so `#btnReconcileTrackers` stays the sole `{components.button-primary}` when tracker drift exists. Inside `#overlayLayer` `script-confirm`, `{components.button-primary}` marks the single explicit confirmation CTA.
