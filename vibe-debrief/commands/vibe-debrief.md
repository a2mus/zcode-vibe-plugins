---
description: Open the VibeCompass right-side panel or publish a rhythm-gated plain-language update at a milestone, cold-start recap, or explicit user pull
argument-hint: "[optional: milestone | export html | <topic or file>]"
---

Open or update the right-side **VibeCompass** panel with plain, file-grounded language:

- **Quiet by default:** Do not push proactive banners on routine turns and never repeat chat prose.
- **Rhythm gating:** Use `vibe_debrief_publish` with `moment: "milestone"` (or `milestone: true`, `scopeSummary`, and `touchedFiles`) only when a multi-file milestone just landed, `moment: "cold-start"` for a session-gap recap, or `moment: "user-pull"` when answering an explicit request.
- **Plain voice:** Write short active sentences (22 words or fewer), use concrete verbs, and keep real file/symbol names untouched.
- **Optional actions:** Call `vibe_debrief_open` to focus the panel, `vibe_debrief_export_html` only if the user asks to export offline HTML, and `vibe_debrief_confirm_lesson` only when the user confirms a lesson for ZCode Memory.

User arguments: $ARGUMENTS
