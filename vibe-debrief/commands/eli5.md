---
description: Explain a change, file, symbol, or concept in plain language in the VibeCompass right-side panel on explicit user request
argument-hint: "[optional: <file, symbol, or topic to explain>]"
---

Answer the user's explanation request in plain language via `vibe_debrief_publish` with `moment: "user-pull"` (keeps the panel quiet with no unsolicited milestone banner):

- Use short active sentences (22 words or fewer), concrete verbs, and real `<file>:<line>` / symbol anchors.
- Ground the explanation in the actual workspace code instead of repeating chat prose.
- Include `responseType`, `tldrHeadline`, relevant `touchedFiles`, and optional `diagram` or `concepts` when they clarify the flow.
- Save a lesson via `vibe_debrief_confirm_lesson` only if the user confirms one.

User arguments: $ARGUMENTS
