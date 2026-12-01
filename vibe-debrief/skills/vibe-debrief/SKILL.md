---
name: vibe-debrief
description: Rhythm-gated right-side comprehension HUD for VibeCompass. Stays quiet on routine turns and publishes plain-language summaries only at Milestone Checkpoints, Cold-Start recaps, or explicit user pulls.
---

# VibeCompass Calm HUD Skill

Use this skill to keep the right-side panel calm, grounded in real workspace files, and free of unsolicited noise.

## Quiet-by-Default Rhythm Rules

The right-side panel stays quiet during routine turns. Do **not** auto-publish after routine single-file edits, small fixes, or normal back-and-forth chat.

Call `vibe_debrief_publish` **only** at one of these three moments:

1. **Milestone Checkpoint (`moment: "milestone"` or `milestone: true`)** — A multi-file feature or fix just landed in one turn window. Surface at most one calm banner summarizing what changed.
2. **Cold-Start / Resume Recap (`moment: "cold-start"`)** — The user returned after an extended gap and needs a brief, grounded recap of recent workspace commits.
3. **Explicit User Pull (`moment: "user-pull"`)** — The user explicitly asked to explain a change, file, concept, or reply. Keep the panel quiet (no unsolicited proactive banner).

If `moment` is omitted or set to `"routine"`, `vibe_debrief_publish` updates stored state quietly with zero proactive surface.

## Plain-Language Voice Rules

- Write short active sentences (22 words or fewer) using concrete everyday verbs (`use`, `update`, `check`, `remove`).
- Anchor every claim to real workspace paths and symbols (`path/to/file.mjs:42`, `functionName`), leaving identifiers untouched.
- Never repeat or paraphrase what the chat already said on proactive surfaces; focus on file-grounded structure and scope.
- Avoid internal workflow jargon, theatrical labels, or synthetic tone switches.

## Active Tool Contract

1. Load MCP tools via `LocalToolSearch` (`select:mcp__plugin_vibe-debrief_vibe-debrief__vibe_debrief_publish,mcp__plugin_vibe-debrief_vibe-debrief__vibe_debrief_open,mcp__plugin_vibe-debrief_vibe-debrief__vibe_debrief_confirm_lesson,mcp__plugin_vibe-debrief_vibe-debrief__vibe_debrief_export_html`) if deferred.
2. Call `vibe_debrief_publish` with the active Calm HUD fields:
   - `responseType`: `"implementation"` or `"bug"`.
   - `tldrHeadline`: one short active sentence naming the workspace change or answer.
   - `moment`: `"milestone"`, `"cold-start"`, or `"user-pull"` (or `milestone: true` shorthand).
   - `scopeSummary`: plain one-line milestone scope (for example, `"3 files updated in auth"`).
   - `touchedFiles`: workspace-relative paths touched in the milestone (never include `.zcode/` or outside-repo paths).
   - Optional focal fields stored for on-demand inspection: `diagram` (real file/component nodes + numbered edges), `concepts`, and `lessonsLearned`.
3. Call `vibe_debrief_confirm_lesson` only when the user confirms a reusable lesson to save in ZCode Memory (`<slug>.md` + `MEMORY.md`).
4. Call `vibe_debrief_export_html` only when the user asks to export a standalone offline HTML file.
