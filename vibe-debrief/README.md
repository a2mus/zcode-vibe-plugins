# VibeCompass (`v0.5.0`) — Calm Right-Side Comprehension HUD

A zero-dependency ZCode right-side panel plugin that helps you understand any repository and track real code changes without noise or manual upkeep.

## Key Capabilities

1. **Zero-Setup Repo Overview (`Day-1` Ready)**
   - Opens immediately to your project name, active Git branch and short commit hash, a live freshness pulse, a two-sentence deterministic summary, and three plain actions:
     - **Explain what just changed**
     - **Learn the concepts used here**
     - **Explain this**
2. **Quiet-by-Default Rhythm**
   - Stays quiet during routine single-file edits so the side panel never competes with your chat.
   - Surfaces at most one calm banner at multi-file milestones or after an extended gap between sessions.
3. **Live Change Inspector (`3-Notch` Zoom Dial)**
   - Runs directly from your working tree and Git history even with no model key configured:
     - **Plain Why**: short active-voice bullets anchored to real `<file>:<line>` locations.
     - **Concrete Flow**: interactive SVG flow canvas (up to 6 nodes in the sidebar, with numbered flow steps and live/stale encoding).
     - **Exact Code**: line-accurate hunks and 1-click `<file>:<line>` copy with polite status confirmation.
4. **Freshness Pulse & Git-Hash Lock**
   - Monitors disk state against your active Git snapshot (`Live on disk`, `Edited on disk`, or `Can't verify`) with both color and shape/motion cues so stale explanations never mislead you.
5. **Auto-Derived Study Guide & Curator Audio Guide**
   - Derives concept cards directly from patterns present in your repository (zero manual curation), supports reversible `Already know this` muting, and opens a short 3-beat Curator Story with optional Web Speech playback.
6. **Isolated Side-Channel Q&A (`Explain this`)**
   - Answers follow-up questions in a scoped drawer without mutating main-thread state or injecting messages into your coding chat.
7. **On-Demand Wide Canvas & Standalone Offline HTML Export**
   - Expands inside the panel (`Expand Canvas ↗`) while preserving your active notch, selection, and drawer, and exports a self-contained offline HTML snapshot under `.zcode/vibe-debrief-artifacts/`.
8. **ZCode Memory Loop (`MEMORY.md`)**
   - Saves confirmed lessons directly into your ZCode project memory when you click to confirm them.

## Verification

Target runtime: Node 20+ ESM (zero external npm dependencies; CI runs Node 22).

```bash
node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs
```

## Compatibility Note

Under `AD-1` evolve-in-place, user-facing surfaces brand as **VibeCompass** (`v0.5.0`), while internal plugin identifiers (`vibe-debrief`, `ui://vibe-debrief/panel.html`, `.zcode/vibe-debrief-state.json`, and `vibe_debrief_*` tool names) remain stable until a dedicated migration-scoped follow-up.
