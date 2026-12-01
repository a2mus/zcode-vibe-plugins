
- source_plan: `_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md`
  summary: Harden containment with realpath (symlinks) and make blob-SHA batching tolerate one bad path.
  evidence: resolveWorkspacePath is lexical only; batchGetBlobShas returns an empty map if hash-object fails once.
- source_plan: `_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md`
  summary: Fix classifyEdit timestamp fallback, ledger-merge resurrection, and normalizePathKey relative-escape handling.
  evidence: Medium/low review findings 3, 5, 8, not required by the fixed tests.
- source_plan: `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/tickets/spike-host-bridge-file-open-capability-verification-fr-7-transport-plan.md`
  summary: Upgrade `file-line-link` chips from v1 copy+toast to direct host-editor jump once ZCode exposes an MCP-App `ui/open-file` bridge method.
  evidence: Epic 14 Story 5 spike (2026-12-01) confirmed Branch (b) — `@modelcontextprotocol/ext-apps` and ZCode host lack exact-line file-open RPC; feature request filed at `_bmad-output/initiative-vibe-debrief/tickets/epic-change-inspector/host-feature-request-fr7-file-open.md`.

