---
type: epic
title: Calm HUD shell, Day-1 Repo Overview & quiet-by-default rhythm
parent: initiative-vibe-debrief
covers: [FR-1, FR-2, FR-3, FR-14, SM-1, SM-5, SM-6, C3]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
companions:
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
after: [epic-theme-parity, epic-panel-a11y, epic-live-repo-grounding, epic-freshness-lock, epic-attribution-ledger]
refined: true
risk: medium
---

# Calm HUD shell, Day-1 Repo Overview & quiet-by-default rhythm

## Description

Builds on Epic 8's corrected `getGitStatus`/`deriveRepoStructure`/`classifyProjectType` (`8.2`, `8.5`), Epic 9's `freshness-pulse` component (`9.3`) and Epic 11's per-turn touched-file/attribution signals (`11.3`) to restructure `assets/panel.html` into the VibeCompass Calm HUD per the normative UX contract (DESIGN.md tokens + EXPERIENCE.md behavior): the `44px` `calm-header`, `settings-popover`, `status-toast`, full Night-Watch Dark / Field Desk Light token parity with a banned-jargon lint (`C3`) and removal of the legacy 4-card template and persona badges (PRD Won't Do); the zero-setup Day-1 `repo-overview-card` + `primary-action-stack` with the three exact plain labels (`FR-1`, `FR-2`, `SM-1`) including the no-git mtime fallback; and the quiet-by-default rhythm (`FR-14`, `SM-5`, `SM-6`) where routine turns rest on the `calm-ambient-strip` with zero popups and never repeat chat text, while Milestone Checkpoints and Cold-Start/Resume Recaps each surface at most one calm non-blocking surface — the `milestone-banner`, plus the Flow-5 Resume Recap (recent commits since the last session) rendered inside the overview card. Stories 5–6 realign the **agent-facing contract** so the PRD Won't-Do bans (personas, fixed 4-card per-turn template, auto-runs on routine turns) are enforced at runtime: `skills/vibe-debrief/SKILL.md` and `commands/*.md` stop instructing per-turn 4-card/persona publishing (as sliced, SKILL.md:12,36,40-41 still do), the `publish`→panel contract is defined for the Calm HUD, and the Stop-hook synthesis is gated behind the rhythm signals. Hands off the shell, token baseline, rhythm signals and realigned agent contract to Epics 14–18.

## Outcome

A fresh install on a real repo opens — with zero configuration steps and zero plugin jargon — to a calm one-glance overview carrying the three exact plain actions, stays invisible on routine turns, and surfaces calmly at most once per named moment (PRD Done-when check 1 and part of check 6).

## Requirements

1. **R1 (parent C1, C3)**: Panel chrome matches the DESIGN.md contract: `calm-header` (44px sticky — brand, truncated repo/branch pill, `Expand Canvas ↗`, `⚙` with `aria-expanded`), `settings-popover` (Theme Auto/Night-Watch Dark/Field Desk Light, Language, Export Offline HTML; click/outside/Escape close returning focus to `⚙`), `status-toast` (`aria-live="polite"`, ok/warn/risk borders); CSS custom properties seeded 1:1 from the DESIGN.md frontmatter tokens with host-theme + `prefers-color-scheme` sync; a static lint test fails on banned user-facing terms (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff` as a label, persona names) and on `eval`/`new Function`/inline `onclick`/external references; the legacy fixed 4-card template and persona badges are removed.
2. **R2 (parent FR-1, FR-2, SM-1)**: First open on a fresh install renders `repo-overview-card` with zero configuration: repo name, `branch · short-hash` from `getGitStatus`, the Epic 9 freshness-pulse, and a 2-sentence deterministic summary derived from README/entry files/`classifyProjectType`/git log (no AI call — A2/AD-7); the no-git fallback anchors to file mtimes and keeps all actions active (EXPERIENCE.md Flow 1 fallback); `primary-action-stack` renders the exact labels `Explain what just changed`, `Learn the concepts used here`, `Explain this` in that order, each with a one-line subtitle, keyboard-activatable (Enter/Space) with a `>= 3:1` focus ring; empty/trivial-repo honesty per the EXPERIENCE.md state table; and the card carries a Cold-Start Resume Recap slot (rendered when Story 3's `resumeRecap` state field is present) showing the calm recent-commits-since-last-session recap per EXPERIENCE.md Flow 5 (Priya) — the overview card is where the recap lives, not only the banner.
3. **R3 (parent FR-14, SM-5, SM-6)**: The rhythm engine detects the three surfacing moments from git/turn signals: routine turns mark state quiet (panel rests on `calm-ambient-strip` — `Live on disk · Quiet` — zero popups, and routine/proactive state never embeds last-assistant chat text, enforcing SM-5 structurally; SM-5 constrains proactive surfaces only — the user-pulled `Explain this` reply quote sourced on click per Epic 16 R1 is exempt by definition, since inspection is pulled, never pushed); a Milestone Checkpoint fires when a multi-file feature/fix lands in one turn window; a Cold-Start/Resume fires when the session gap crosses a threshold and derives `resumeRecap` (recent commits since `lastSessionAt` via `buildChangeTimeline`, capped, zero-AI); each moment yields at most one calm non-blocking surface (`milestone-banner` with `Explain what just changed` CTA + `Dismiss`, or the Flow-5 recap in the overview card) that auto-clears once inspected.
4. **R4 (parent FR-14, SM-5, SM-6, C3, Won't-Do)**: The agent-facing contract is realigned so the PRD Won't-Do bans hold at runtime, not only in panel markup: `skills/vibe-debrief/SKILL.md` (+ `commands/vibe-debrief.md`, and `skills/eli5/` equivalents where applicable) no longer instruct per-turn `vibe_debrief_publish` with the 4-card payload (`responseType`/`proofClaims`/`uncertaintyAudit`/`verificationChecklist`/`explainerScenes` at SKILL.md:12,36,40-41 as sliced) or personas; instructions become rhythm-gated (publish only at Milestone / Cold-Start / user-pull moments), jargon-free (C3) and aligned with the STE-80→plain-copy rename; the `publish`→panel contract for the Calm HUD is defined and tested (which payload fields feed the milestone signal/focal content vs are ignored); the v1 fate of `set_persona`/`generate_explainer` (repurpose vs deprecate — AD-6 preserves the 8+2-tool surface while the PRD bans personas) is a recorded PO/Architecture decision, never a silent keep.
5. **R5 (parent FR-14, C4)**: The Stop-hook per-turn debrief synthesis (heuristic and AI fallback in `scripts/hook-runner.mjs` stop mode) is gated behind Story 3's rhythm signals: routine turns perform bookkeeping only (`turnCount`, `lastAssistantMessage`) with no proactive debrief surface; Milestone/Cold-Start produce at most one calm synthesis; `agentPublishedThisTurn` preservation and the `<= 50ms` heuristic budget (Epic 2 inheritance) hold; existing stop-mode test assertions are deliberately updated to the new rhythm contract and the change is recorded in the epic decision log (PRD Won't-Do: "Auto-runs on trivial or routine turns").

## Constraints

- **C1, C3, C4, C6 (parent)**: 100% self-contained CSP-safe panel (zero external `<script>`/`<link>`/fetch, no eval/new Function/inline onclick); no jargon or personas on screen; no blocking gates — every surface is dismissible and non-modal; new persisted rhythm/mute state goes through atomic `savePersistedState` with bounded collections.
- `44px` header never wraps controls off-screen at `320px`; `overflow-wrap: anywhere` on paths/chips (zero horizontal scroll).

## Done when

1. Static contract tests assert every DESIGN.md token name in both themes, the jargon lint finds zero banned strings, and the three exact action labels appear in stack order.
2. `get_state` on a brand-new temp workspace (no config writes) carries overview fields (repo name, branch·hash, summary, freshness); a git-less fixture workspace still yields card data via the mtime fallback.
3. Hook/state fixtures prove: a 1-file routine turn produces no milestone flag and no chat-text echo; an N-file turn window produces exactly one milestone signal; an aged `lastSessionAt` produces a cold-start signal whose `resumeRecap` lists the commits made during the gap and renders inside the overview card; a second read after inspect clears it.
4. Agent-facing contract tests pass: `skills/`/`commands/` text contains no per-turn 4-card/persona publish instruction (static lint), a routine-turn `vibe_debrief_publish` produces no proactive surface, a stop-hook routine turn performs bookkeeping only (no `currentDebrief`), a milestone stop produces exactly one synthesis, and the `set_persona`/`generate_explainer` decision is recorded in this file.
5. The full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green (existing stop-mode assertions updated to the rhythm contract per Story 6) and `node ../scripts/validate.mjs` still validates the inline panel script.

## Boundaries

- Belongs to siblings: pulse component (`epic-freshness-lock`), inspector/zoom surfaces the actions open (`epic-change-inspector`), guide/drawer surfaces (`epic-study-guide`, `epic-explain-side-channel`), wide expansion of the shell (`epic-wide-canvas-export`).
- Not in scope: the three notch views and flow canvas (Epic 14), Study Guide derivation (Epic 15), side-channel transport (Epic 16), and the `Expand Canvas` wide-stage behavior itself (Epic 17 — this epic only renders the header trigger).

## References

- PRD — `prd-vibecompass-v1.md`, `FR-1`, `FR-2`, `FR-3`, `FR-14`, `SM-1`, `SM-5`, `SM-6`, `C3`, `C4`, `A4`, Won't Do list
- UX — `ux-vibecompass-v1/DESIGN.md` (components: calm-header, calm-ambient-strip, repo-overview-card, primary-action-stack, milestone-banner, settings-popover, status-toast), `EXPERIENCE.md` (Information Architecture, State Patterns, Flows 1/4/5)
- architecture — `plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-1` (evolve in place), `AD-7` (zero-AI derivation)

## Notes

- Risk reason (`medium`): a large `assets/panel.html` restructure (5999 lines as sliced) with removals (4-card template, personas) that must not regress the Wave-1/2 accessibility, theme-parity or export suites; every story keeps the full gate green.
- Unknown (recorded on Story 3): exact milestone file-count and cold-start gap thresholds — PRD `A4` leaves the heuristics to UX/Architecture and neither fixes numbers. Proposed defaults for PO sign-off at refinement: milestone = `>= 3` distinct files edited within one turn window; cold-start = `>= 24h` session gap. Story acceptance is written against the PRD met-when (routine = zero surfaces; each named moment = at most one), so the thresholds tune without re-slicing.
- Unknown (recorded on Story 5): v1 fate of `set_persona` / `generate_explainer` / the 4-card publish payload fields — AD-6 preserves the 8+2-tool surface while the PRD Won't-Do bans personas and the fixed 4-card template; PO/Architecture must choose repurpose-vs-deprecate before Story 5 is pulled. Until decided, the tools stay schema-compatible and the panel simply does not render persona/4-card surfaces (Epic 13 Story 1 removal).
- Decision: 2026-11-29 — `settings-popover` **Language** control (rendered per DESIGN.md but undefined in PRD/UX): for v1 it binds to the existing persisted `state.language` field that already drives synthesis-copy language in `scripts/debrief-engine.mjs` (v0.4.0 X-Ray inheritance); acceptance = the choice persists via `savePersistedState` and round-trips on reopen, and applies to generated (AI/heuristic) copy where the engine supports it. Static UI chrome stays English-only in v1 — full chrome i18n is recorded as a post-v1 PM item, not invented here.
- Decision: 2026-11-29 — The `settings-popover` **Export Offline HTML** control is rendered by Story 1 but WIRED by Epic 17 Story 2 (trigger → `vibe_debrief_export_html` → artifact → `status-toast`); Story 1 renders it inert-with-tooltip until then so it is never dead-on-arrival at release.
- Decision: 2026-11-29 — SM-5 scope: "never repeats or paraphrases what the chat already said" constrains PROACTIVE/routine surfaces. The user-pulled `Explain this` reply quote (Epic 16, sourced on click from the already-persisted `lastAssistantMessage` — `scripts/hook-runner.mjs:258` — or transient drawer context) is user-initiated scope, not a proactive echo, and is exempt; routine `get_state` payloads still never embed chat text.
- Decision: 2026-11-29 — Shell/tokens first (Story 1) so the overview (Story 2), rhythm engine (Story 3) and banner/strip (Story 4) each land once into a stable layout, echoing the Wave-2 "edit the same file once" ordering discipline.
- Waits on epic-theme-parity and epic-panel-a11y (the shell extends their token-parity suites and ARIA/keyboard/focus baseline in `assets/panel.html` — Story 1 references `3.1`/`4.1`), epic-live-repo-grounding (overview data must be correct and contained), epic-freshness-lock (the pulse the overview card embeds) and epic-attribution-ledger (milestone detection consumes the validated per-turn touched-file signals).
- Layer files: `assets/panel.html`, `scripts/debrief-engine.mjs`, `scripts/hook-runner.mjs`, `scripts/mcp-server.mjs`, `skills/vibe-debrief/SKILL.md`, `skills/eli5/SKILL.md`, `commands/vibe-debrief.md`, `commands/eli5.md`, `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs`, `tests/transports-and-sync.test.mjs`, `tests/debrief-engine.test.mjs` (stop-mode assertions updated per Story 6).
