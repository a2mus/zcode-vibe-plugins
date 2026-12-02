---
type: feature-request
target: ZCode Desktop Host (MCP-App postMessage bridge)
source_epic: epic-wide-canvas-export
source_story: '17.3'
covers: [FR-3, R1]
status: filed-locally
created: '2026-12-02'
---

# ZCode Host Feature Request: MCP-App Bridge Main-Stage / Wide-Pane Promotion

## Summary

Add a first-class MCP-App `window.parent.postMessage` JSON-RPC 2.0 capability and request (e.g., `hostCapabilities.wideStage` with `ui/request-display-mode` `"wide"`/`"main-stage"` or `ui/promote-panel`) so sandboxed ZCode right-sidebar panels (`text/html;profile=mcp-app`, constrained to `320–460px` by default) can request programmatic promotion onto a `>= 740px` ZCode workspace stage (and dock back on user command), with live viewport dimensions reflected via `ui/notifications/host-context-changed`.

## Motivation (VibeCompass FR-3)

VibeCompass (`vibe-debrief`) keeps routine turns quiet and compact inside the `320–460px` ZCode right sidebar, then offers an explicit user pull (`Expand Canvas ↗`) so developers can inspect the `760px`-viewBox spatial flow map side-by-side with the anchored `curator-drawer`, `code-proof-pane`, or `explain-drawer` (`_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md:19, 40, 81, 131-132, 178`, PRD `FR-3`).

During the Epic 17 Story 3 transport verification spike (`2026-12-02`), auditing ZCode Desktop's renderer bundle, `@modelcontextprotocol/ext-apps` schemas, installed official plugins, and sibling `bmad-companion` confirmed that no programmatic sidebar-to-main-stage promotion RPC exists today:

- **ZCode Desktop (`C:\Users\mus\AppData\Local\Programs\ZCode\resources\app.asar`, `out/renderer/assets/styles-CcuRr74i.js`, symbols `Spe`/`Cpe`/`cme`/`jrt`/`Fot`/`Xut`/`Yut`):** MCP Apps support only `"inline"` (chat card) and `"fullscreen"` (Right Side Pane `plugin-ui` tab); `"pip"` is rejected. When open in the Right Side Pane (`jrt`), `displayMode` is already `"fullscreen"` — calling `ui/request-display-mode("fullscreen")` is a no-op, and requesting `"inline"` closes the side-pane tab.
- **`ui/notifications/size-changed` (`cme`):** Ignores `width` completely and ignores `height` in side-pane `fill` mode.
- **Side Pane Full View (`Yut`/`Xut`):** `side-pane-full-view-toggle` widens the side pane strictly via ZCode Desktop shell state (`sidePaneFullViewByOwner`), with zero MCP-App RPC trigger available to panel code.
- **Official & sibling plugin precedents:** Official plugins under `C:\Users\mus\.zcode\cli\plugins\cache\zcode-plugins-official\*` contain zero `requestDisplayMode` calls (`zcode-site/0.5.1` uses CSS `@container` queries; `visualize/0.1.2` `::visualize` depends on AI chat + `window.zcode`, violating `FR-6` zero-AI capability and `_meta["zcode/csp"].unsafeEval: false`). Sibling `bmad-companion` (`assets/panel.html:1865-1962`, `#overlayLayer:2858-3149`, and `architecture-bmad-companion.md:108` `AD-9`/`OQ-6` closed 2026-11-25) confirms `displayMode: "fullscreen"` is the right sidebar and renders wide overlays inside the iframe.

As a result, VibeCompass v1 ships with the PO-signed **Branch (b) Option A** fallback: `Expand Canvas ↗`/`Dock to Sidebar` toggles an adaptive in-panel `wide-canvas-shell` (stacked at `320–460px` sidebar width, auto-unlocking `740–959px` stacked and `>= 960px` `~62/38` `760px`-viewBox split if the user widens ZCode's pane or toggles Side Pane Full View, plus an `Export Offline HTML` shortcut), backed by Story 17.2's standalone offline HTML export (`max-width: 1080px`).

## Proposed JSON-RPC 2.0 Contract

### Capability Advertisement (`ui/initialize` response)

```json
{
  "hostCapabilities": {
    "wideStage": {
      "supportsMainStagePromotion": true,
      "supportsSidePaneFullView": true,
      "minMainStageWidth": 740
    }
  }
}
```

### Request (`panel -> host`)

```json
{
  "jsonrpc": "2.0",
  "id": 73,
  "method": "ui/request-display-mode",
  "params": {
    "mode": "wide",
    "minWidth": 740,
    "preferredWidth": 1080
  }
}
```

Or to dock back to the `320–460px` sidebar:

```json
{
  "jsonrpc": "2.0",
  "id": 74,
  "method": "ui/request-display-mode",
  "params": {
    "mode": "fullscreen"
  }
}
```

### Response (`host -> panel`) & Context Notification

```json
{
  "jsonrpc": "2.0",
  "id": 73,
  "result": {
    "mode": "wide",
    "promoted": true,
    "viewportWidth": 1024
  }
}
```

Followed by `ui/notifications/host-context-changed` reflecting the updated `displayMode` (`"wide"` vs `"fullscreen"`) and container dimensions whenever the user resizes or docks via ZCode's native chrome (`side-pane-full-view-toggle` or dock controls).

## Security & UX Policy Requirements

1. Require an explicit user gesture (`click` / `Enter` / `Space`) before promoting a sidebar panel onto the main workspace stage — never allow unsolicited auto-promotion on routine turns.
2. Provide a deterministic host-level dock/escape affordance (`Dock to Sidebar` / `Escape`) alongside the panel's own dock button so keyboard focus returns cleanly to the sidebar trigger.
3. Preserve the existing iframe origin/CSP isolation (`text/html;profile=mcp-app`, `_meta["zcode/csp"].unsafeEval: false`) across promote/demote without reloading the document or dropping in-memory state.

## Follow-Up Integration Plan

Once ZCode exposes `hostCapabilities.wideStage` (or `availableDisplayModes` including `"wide"` / `"main-stage"`):
1. Feature-detect the capability during `ui/initialize` in `assets/panel.html`.
2. Upgrade `#btnExpandCanvas` (`Expand Canvas ↗` / `Dock to Sidebar`) to invoke the confirmed promotion/dock RPC while keeping the Branch (b) Option A adaptive `wide-canvas-shell` + `Export Offline HTML` fallback whenever the host lacks the capability.
