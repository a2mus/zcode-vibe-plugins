---
type: feature-request
target: ZCode Desktop Host (MCP-App postMessage bridge)
source_epic: epic-change-inspector
source_story: '14.5'
covers: [FR-7, R4]
status: filed-locally
created: '2026-12-01'
---

# ZCode Host Feature Request: MCP-App Bridge File-Open at Exact Line (`ui/open-file`)

## Summary

Add a first-class MCP-App `window.parent.postMessage` JSON-RPC 2.0 request (e.g., `ui/open-file`) and matching `hostCapabilities.openFile` advertisement so sandboxed ZCode right-side panels (`text/html;profile=mcp-app`) can ask the ZCode host to open a workspace-confined file at an exact `line` (and optional `column`) in the host editor.

## Motivation (VibeCompass FR-7)

VibeCompass (`vibe-debrief`) renders clickable `<file>:<line>` proof chips (`file-line-link`) on every flow node, edge, hunk header, and Plain Why bullet (`_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md:76,152`, PRD `FR-7`). Users expect clicking a proof chip to jump straight to that file and line in the host editor.

During the Epic 14 Story 5 verification spike (`2026-12-01`), auditing the MCP-App protocol and ZCode host surface confirmed that no exact-line file-open bridge transport exists today:

- `@modelcontextprotocol/ext-apps` (verified in official ZCode plugins `documents/0.2.10/dist/ui/panel.html` and `deckcraft/0.2.4/dist/panel.html`) exposes only `ui/initialize`, `ui/message`, `ui/update-model-context`, `ui/open-link`, `ui/download-file`, `ui/request-display-mode`, and `ui/resource-teardown`.
- `ui/open-link` accepts only `{ url: string }` (`"URL to open in the host's browser"`, gated by `hostCapabilities.openLinks: "Host supports opening external URLs."`). It targets the external browser, not the host editor, and carries no line/column contract.
- Sibling plugin `bmad-companion` (`scripts/bmad-engine.mjs:3507-3539`, `openWorkspaceArtifactExternally`) works around the absence of a host editor bridge by shelling out to OS launchers (`cmd.exe /c start`, `open`, `xdg-open`), which open the OS default application without `:line` positioning and break editor focus.

As a result, VibeCompass v1 ships with the PO-signed Branch (b) fallback: 1-click copy of `<file>:<line>` + `status-toast` confirmation + engine-side verification that every anchor resolves to a real on-disk line.

## Proposed JSON-RPC 2.0 Contract

### Capability Advertisement (`ui/initialize` response)

```json
{
  "hostCapabilities": {
    "openFile": {
      "supportsLine": true,
      "supportsColumn": true
    }
  }
}
```

### Request (`panel -> host`)

```json
{
  "jsonrpc": "2.0",
  "id": 42,
  "method": "ui/open-file",
  "params": {
    "path": "scripts/debrief-engine.mjs",
    "line": 124,
    "column": 1,
    "focus": true
  }
}
```

- `path` (string, required): Workspace-relative POSIX path (preferred) or absolute path strictly inside the active workspace root.
- `line` (integer >= 1, optional): 1-based line number to reveal and position the cursor on.
- `column` (integer >= 1, optional): 1-based column number (defaults to `1`).
- `focus` (boolean, optional): Whether to move keyboard focus to the editor tab (defaults to `true`).

### Response (`host -> panel`)

```json
{
  "jsonrpc": "2.0",
  "id": 42,
  "result": {
    "opened": true,
    "resolvedPath": "scripts/debrief-engine.mjs",
    "line": 124
  }
}
```

On denial, missing file, or out-of-workspace path:

```json
{
  "jsonrpc": "2.0",
  "id": 42,
  "result": {
    "opened": false,
    "isError": true,
    "reason": "Path outside active workspace or file not found"
  }
}
```

## Security & Confinement Requirements

1. Resolve `path` via canonical realpath against the host's active workspace root; reject path traversal (`..`), symlink escapes outside workspace root, and non-regular files.
2. Require explicit user gesture or rate-limiting if needed by host policy, consistent with `ui/open-link`.
3. Never execute shell commands or OS default file launchers for unknown extensions; open strictly in ZCode's editor surface (or configured IDE integration).

## Follow-Up Integration Plan

Once ZCode ships `hostCapabilities.openFile` and `ui/open-file`:
1. Feature-detect `res.hostCapabilities?.openFile` during `ui/initialize` in `assets/panel.html`.
2. Upgrade `file-line-link` chip activation to call `sendRpcRequest("ui/open-file", { path, line })` when supported, retaining the v1 1-click copy + `status-toast` path as the automatic runtime fallback.
