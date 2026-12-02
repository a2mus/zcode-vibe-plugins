---
type: epic
title: Private Explain-this side-channel
parent: initiative-vibe-debrief
covers: [FR-12, FR-13, C4]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
companions:
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
after: [epic-calm-hud-day1, epic-study-guide]
refined: true
risk: high
---

# Private `Explain this` side-channel

## Description

Builds on Epic 13's shell/drawer layering (`13.1`) and Epic 15's `Ask about this →` handoff contract (`15.4`) to deliver the private, judgment-free Q&A drawer (AD-9): an FR-12 isolation contract **proven by integration test** — a question asked in the drawer leaves the main AI coding thread's context unchanged — with scoped context (active file, symbol, change, or AI reply reference); the `explain-drawer` UI per DESIGN.md tokens (Private badge, scoped artifact pill, starter chips, inline thinking indicator, `15,000ms` timeout keeping the question intact with `Retry` plus deterministic `file-line-link` anchors, honest no-key state per OQ-5); and zero-memorization click entry points from every confusing artifact with bounded atomic history (FR-13, C6). The mechanism tension between AD-9/AD-10 (delegate to the agent's model via `ui/message`) and EXPERIENCE.md (`explain-drawer` "**never** emits `ui/message` into the main coding AI thread") is recorded as an unknown for Architecture/PO — the FR-12 acceptance test adjudicates whichever transport is chosen. Hands off the finished pull surfaces to Epic 17.

## Outcome

Asking "why" never pollutes agent context and never embarrasses the asker: the drawer answers scoped questions in isolation, is reachable by direct click on any confusing artifact with nothing to memorize, and degrades honestly without keys (PRD Done-when check 6).

## Requirements

1. **R1 (parent FR-12)**: The isolation contract holds and is executable: across a full drawer Q&A round trip, the main coding thread's context is unchanged — no mutation of main-thread transcript/state (e.g. `lastAssistantMessage`, `agentPublishedThisTurn`, user-prompt injection paths) asserted byte-identical before/after; the scoped context carries only the referenced artifact (file/symbol/change/AI-reply quote); the chosen transport is documented in the epic decision log. **Reply-quote sourcing (resolves the SM-5 tension flagged at plan review):** an AI-reply quote is fetched ON CLICK — from the already-persisted `lastAssistantMessage` (the Stop hook stores it every turn, `scripts/hook-runner.mjs:258`) or from the drawer's transient in-memory session context — and is never re-embedded into routine/proactive `get_state` payloads; Epic 13's SM-5 structural rule constrains proactive surfaces only, so a user-pulled quote is scope, not an echo.
2. **R2 (parent FR-12, OQ-5)**: `explain-drawer` UI per DESIGN.md tokens: `Private · Never touches main chat` badge (EXPERIENCE.md copy table — the C3-approved phrasing), scoped artifact pill (`file-line-link` or quote), suggested starter chips (`Why is this needed?`, `Walk me through line by line`), answer cards with clickable `file-line-link` proof, single-line input + accent send, `role="complementary"`, Escape close with focus restore; subtle inline thinking indicator; on `15,000ms` timeout or offline error the question stays intact with `Retry` offered and deterministic structural facts + file links still surfaced; with no model key configured the drawer plainly says so and still answers from deterministic repo facts (EXPERIENCE.md zero-AI state).
3. **R3 (parent FR-13, C6)**: Every confusing artifact carries a direct click path into the drawer — AI reply quote action (sourced per R1), symbol chips, flow-canvas nodes, recent-change rows, curator-drawer handoff — with no slash command or tag anywhere (FR-13 met-when); side-channel Q&A history persists via atomic `savePersistedState` in a new bounded collection (C6) — history entries may retain the user-initiated quote as persisted user-owned content — and history text never echoes into main-thread surfaces or routine/proactive `get_state` payloads (SM-5 as scoped in R1 and Epic 13 R3).

## Constraints

- **C1, C3, C4, C6 (parent)**: Self-contained CSP-safe panel; plain copy (`Private to you — never sent to your main coding chat.` style per the EXPERIENCE.md voice table); pull-driven only — the drawer never opens itself and never blocks; state atomic and bounded.
- Model routing per AD-10: the panel runs no LLM itself; any synthesis path reuses the existing gated env-key convention with clean fallback.

## Done when

1. The isolation round-trip test passes with a stubbed transport: main-thread state byte-identical before/after a full question→answer cycle, and the scope payload contains only the referenced artifact.
2. Drawer state-machine unit tests cover loading/answer/timeout/retry/no-key paths; static contract asserts badge copy, chips, roles, tokens and focus restore; the jargon lint stays green.
3. A static enumeration test fails if any artifact class (reply, symbol, node, change row, curator handoff) loses its drawer trigger; history honors its cap and stays out of routine `get_state` output.
4. The full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green.

## Boundaries

- Belongs to siblings: shell/layering (`epic-calm-hud-day1`), curator handoff (`epic-study-guide`), canvas click targets (`epic-change-inspector`), wide-stage anchored drawer pane (`epic-wide-canvas-export`).
- Not in scope: the curator drawer itself (Epic 15), any main-thread agent behavior changes, optional Memory Check quizzes (PRD Could v2), and the transport decision itself (recorded unknown — Architecture/PO own it before Story 1 is pulled).

## References

- PRD — `prd-vibecompass-v1.md`, `FR-12`, `FR-13`, `C4`, `C6`, `OQ-5`, Done-when check 6
- UX — `ux-vibecompass-v1/DESIGN.md` (explain-drawer tokens), `EXPERIENCE.md` (Component Patterns `explain-drawer`, State Patterns loading/error/timeout, Flow 4 — Devon, Interaction Primitives zero-memorization pull)
- architecture — `plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-9` (isolated side-channel), `AD-10` (model & cost routing)

## Notes

- Risk reason (`high`): FR-12's isolation promise is the feature's entire value, and the two normative sources disagree on transport (AD-9/AD-10 `ui/message` delegation vs EXPERIENCE.md's explicit "never emits ui/message into the main coding AI thread"). The epic makes the acceptance test — not the mechanism — the contract, and blocks Story 1's pull on the recorded decision.
- Decision: 2026-12-02 (Architecture/PO, Story 16.1 — Side-channel isolation transport & SM-5 reply-quote sourcing, resolves OQ-5): Select **Candidate (c)** — an isolated server-side MCP round trip over `vibe_debrief_get_state({ explainRequest })` (preserving `AD-6`'s 10-tool surface and `readOnlyHint: true`, returning `{ schemaVersion: 1, isolated: true, explainResult }` without touching `savePersistedState`, `buildFullPanelState`, `vibe_debrief_publish`, or hooks) paired with server-side gated env-key synthesis (`VIBE_DEBRIEF_OPENAI_KEY` / `OPENAI_API_KEY`, `15,000ms` timeout, deterministic offline repo-fact fallback when unconfigured or on error), superseding the `ui/message` delegation wording in `AD-9`/`AD-10`. Candidate (a) (`ui/message`) is rejected because ZCode routes `ui/message` into the main coding thread (`UserPromptSubmit`/`Stop` hooks and main-thread state mutation, violating `FR-12` and `EXPERIENCE.md:79` zero-`ui/message`). Candidate (b) (direct panel `fetch()`) is rejected because `assets/panel.html` is a sandboxed CSP iframe (`unsafeEval: false`, `C1`, zero `fetch()`/`XHR`/`WebSocket`, zero access to `process.env` keys or disk files). On-click AI-reply quote sourcing is confirmed: `scopeKind: "ai-reply"` reads transient session `quote` or on-disk `lastAssistantMessage` (`scripts/hook-runner.mjs:346,357,467`) ONLY on explicit user click and never re-embeds chat text into routine `vibe_debrief_get_state({})` (`SM-5`).
- Decision: 2026-12-02 (Architecture/PO, Story 16.3 — Side-channel history retention & cap, resolves Story 3 recorded unknown): Persist side-channel Q&A pairs atomically via `savePersistedState` in `.zcode/vibe-debrief-state.json` under `sideChannelHistory`, bounded newest-first at `15` pairs (`STATE_COLLECTION_LIMITS.sideChannelHistory = 15`, `C6`), consistent with `history` (`15`). History entries may retain user-initiated `ai-reply` quotes (bounded at `800` chars) as user-owned content, but `sideChannelHistory` and side-channel Q&A / quote text NEVER enter `buildFullPanelState`, routine `vibe_debrief_get_state({})`, `vibe_debrief_publish`, or `scripts/hook-runner.mjs` (`SM-5`, `SM-6`, `FR-12`) and are only retrieved on explicit user pull via `vibe_debrief_get_state({ explainRequest: { mode: "history" } })` (or returned alongside `mode: "ask"` responses). Recording `sideChannelHistory` never mutates any key in `MAIN_THREAD_STATE_KEYS`.
- Waits on epic-calm-hud-day1 (drawer/popover layering, focus management) and epic-study-guide (the `Ask about this →` handoff contract from `15.4`).
- Layer files: `assets/panel.html`, `scripts/mcp-server.mjs`, `scripts/debrief-engine.mjs` (state), new side-channel suite + panel suites.
