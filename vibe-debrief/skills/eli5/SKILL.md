---
name: eli5
description: On-demand plain-language explanation for a change, file, symbol, or concept in the VibeCompass right-side panel. User-pulled only; stays quiet on routine turns.
---

# Plain-Language Explanation (User-Pull Only)

Use this skill only when the user explicitly asks to simplify or explain a change, file, concept, or recent reply.

## Rhythm & Grounding Rules

- **User-pull only:** Always publish with `moment: "user-pull"` so the panel answers the request without pushing an unsolicited milestone banner.
- **Quiet on routine turns:** Never trigger this skill automatically after routine edits.
- **Do not repeat chat prose:** Ground the explanation in real files, symbols, and concrete behavior instead of echoing the chat transcript.

## Voice & Copy Rules

- Use short active sentences (22 words or fewer), plain verbs, and concrete nouns.
- Keep real file paths (`src/auth/login.mjs:18`) and code symbols exact and clickable.
- Skip filler, hype, and plugin jargon.

## Tool Execution

1. Load `vibe_debrief_publish` (and `vibe_debrief_confirm_lesson` if the user confirms a lesson) via `LocalToolSearch` if deferred.
2. Call `vibe_debrief_publish` with:
   - `moment: "user-pull"`
   - `responseType`: `"bug"` or `"implementation"`
   - `tldrHeadline`: one short active takeaway sentence
   - `touchedFiles`: workspace-relative files relevant to the explanation
   - Optional `diagram` (real file/component nodes + numbered edges) or `concepts` when helpful for visual clarity
3. Call `vibe_debrief_confirm_lesson` only if the user explicitly confirms a lesson to store in ZCode Memory.
