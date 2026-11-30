
- source_plan: `_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md`
  summary: Harden containment with realpath (symlinks) and make blob-SHA batching tolerate one bad path.
  evidence: resolveWorkspacePath is lexical only; batchGetBlobShas returns an empty map if hash-object fails once.
- source_plan: `_bmad-output/initiative-vibe-debrief/plan-fix-review-defects-live-repo-anti-rot-hook.md`
  summary: Fix classifyEdit timestamp fallback, ledger-merge resurrection, and normalizePathKey relative-escape handling.
  evidence: Medium/low review findings 3, 5, 8, not required by the fixed tests.
