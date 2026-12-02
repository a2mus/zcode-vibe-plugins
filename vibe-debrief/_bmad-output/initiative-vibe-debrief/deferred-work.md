
- source_plan: `_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md`
  summary: Harden containment with realpath (symlinks) and make blob-SHA batching tolerate one bad path.
  evidence: resolveWorkspacePath is lexical only; batchGetBlobShas returns an empty map if hash-object fails once.
- source_plan: `_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md`
  summary: Fix classifyEdit timestamp fallback, ledger-merge resurrection, and normalizePathKey relative-escape handling.
  evidence: Medium/low review findings 3, 5, 8, not required by the fixed tests.
- source_plan: `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/tickets/spike-host-bridge-file-open-capability-verification-fr-7-transport-plan.md`
  summary: Upgrade `file-line-link` chips from v1 copy+toast to direct host-editor jump once ZCode exposes an MCP-App `ui/open-file` bridge method.
  evidence: Epic 14 Story 5 spike (2026-12-01) confirmed Branch (b) — `@modelcontextprotocol/ext-apps` and ZCode host lack exact-line file-open RPC; feature request filed at `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/host-feature-request-fr7-file-open.md`.
- source_plan: `_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/tickets/spike-wide-canvas-main-stage-transport-verification-fr-3-promotion-plan.md`
  summary: Upgrade `Expand Canvas ↗` / `Dock to Sidebar` from v1 Branch (b) Option A (adaptive in-panel `wide-canvas-shell` + `Export Offline HTML` fallback) to programmatic ZCode main-stage (`>= 740px`) promotion once ZCode exposes a sidebar-to-main-stage MCP-App bridge RPC.
  evidence: Epic 17 Story 3 spike (2026-12-02) confirmed Branch (b) — ZCode Desktop (`app.asar` `Spe`/`Cpe`/`cme`/`jrt`/`Fot`/`Xut`/`Yut`) limits MCP Apps to `inline`/`fullscreen` (already active in side pane), `ui/notifications/size-changed` ignores width, and Side Pane Full View has no MCP-App RPC trigger; feature request filed at `_bmad-output/initiative-vibe-debrief/tickets/epic-wide-canvas-export/host-feature-request-fr3-main-stage-promotion.md`.

