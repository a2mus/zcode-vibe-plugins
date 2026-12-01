---
title: 'Agent-facing contract: rhythm-gated skills, commands & publish semantics'
type: feature
ticket: 5
story: '13.5'
created: '2026-12-01'
status: done
baseline_revision: '0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R4, FR-14, SM-5, SM-6, C3]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/story-quiet-by-default-rhythm-detection-milestone-cold-start-plan.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/tickets/story-milestone-banner-calm-ambient-strip-ui-plan.md'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/epic-vibecompass-release.md'
  - 'skills/vibe-debrief/SKILL.md'
  - 'skills/eli5/SKILL.md'
  - 'commands/vibe-debrief.md'
  - 'commands/eli5.md'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/hook-runner.mjs'
  - 'scripts/check-version-sync.mjs'
  - 'assets/panel.html'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1 (uncommitted Epics 10-12 and Stories 13.1-13.4 changes in AGENTS.md, scripts/, assets/panel.html, and tests/). Line citations below reflect the working tree observed on 2026-12-01.'
  - 'Legacy v0.4.0 tests in tests/transports-and-sync.test.mjs:871-875 (SessionStart Persona/STE-80 assertions) and :1040-1070 (skills/ OQ-5 + proofClaims/uncertaintyAudit/verificationChecklist assertions) directly enforce the pre-VibeCompass per-turn 4-card/persona contract and must be deliberately updated to the Story 13.5 rhythm-gated contract (Stop-hook synthesis assertions stay untouched until Story 13.6).'
  - 'PO/Architecture decision on vibe_debrief_set_persona and vibe_debrief_generate_explainer is grounded directly in the shipped Calm HUD codebase (assets/panel.html:2184,2209 already invoke vibe_debrief_set_persona for theme/language; zero UI paths invoke vibe_debrief_generate_explainer) and is recorded into epic-calm-hud-day1.md as part of this story while preserving AD-6 schema compatibility.'
deferred:
  - 'Gating Stop-hook heuristic/AI currentDebrief synthesis behind Story 13.3 rhythm signals (and deliberately updating legacy Stop-hook assertions in tests/transports-and-sync.test.mjs:906-907,1177,1241,1547) belongs to Story 13.6.'
  - 'Rendering stored diagram/concepts payloads inside full Live Change Inspector, Project Study Guide, Explain this side-channel, and Export Offline HTML views belongs to Epics 14-17.'
  - 'Full user-facing VibeCompass brand sweep, formatDebriefMarkdown copy changes, check-version-sync banner regex migration, and gated plugin/tool/URI identifier rename (vibe-debrief -> vibecompass) belong to Epic 18.'
---

<intent-contract>

## Intent

**Problem:** Stories 13.1–13.4 rebuilt `assets/panel.html` into the Calm HUD (`#calmAmbientStrip`, `#milestoneBanner`, `#repoOverviewCard`, zero 4-card template, zero persona badges) and added the deterministic rhythm engine (`state.rhythm`, `state.resumeRecap`), but the **agent-facing instruction layer and `vibe_debrief_publish` contract** still drive the banned v0.4.0 per-turn 4-card/persona workflow (`prd-vibecompass-v1.md:129-133`):
1. `skills/vibe-debrief/SKILL.md:10-49`, `skills/eli5/SKILL.md:6-26`, `commands/vibe-debrief.md:3-14`, `commands/eli5.md:3-6`, and `scripts/hook-runner.mjs:185-195,237,267` still instruct agents on every turn to call `vibe_debrief_publish` with `persona`, `80% ASD-STE100`, 4 cards, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, and `explainerScenes`.
2. `scripts/mcp-server.mjs:250-667,943-1107` does not bind `vibe_debrief_publish` to Story 13.3's rhythm state (`state.rhythm`), has no schema fields (`moment`, `milestone`, `scopeSummary`, `touchedFiles`) to distinguish a routine publish (zero proactive HUD surface) from a milestone/cold-start publish (at most one calm surface), and leaves the publish→Calm HUD field contract undefined.
3. The v1 fate of `vibe_debrief_set_persona` and `vibe_debrief_generate_explainer` (repurpose vs. deprecate under `AD-6` vs. PRD Won't-Do) remains an unrecorded `Unknown` in `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md:63`.

**Approach:**
1. Rewrite all four agent-facing files (`skills/vibe-debrief/SKILL.md`, `skills/eli5/SKILL.md`, `commands/vibe-debrief.md`, `commands/eli5.md`) and align the `SessionStart` / `user-prompt` prompt injections in `scripts/hook-runner.mjs` (preserving `[Vibe Debrief v0.4.0` for `scripts/check-version-sync.mjs:67`) to rhythm-gated, jargon-free guidance per `EXPERIENCE.md:48-60` (publish only on Milestone Checkpoints, Cold-Start/Resume Recaps, or explicit user pull; zero persona or per-turn 4-card instructions; never repeat chat text).
2. Define and export `CALM_HUD_PUBLISH_CONTRACT` and pure `evaluatePublishRhythm(...)` in `scripts/debrief-engine.mjs`, wire them into `vibe_debrief_publish` in `scripts/mcp-server.mjs` with additive optional schema properties (`moment`, `milestone`, `scopeSummary`, `touchedFiles`), and keep `required: ["responseType", "tldrHeadline"]` plus all 10 `AD-6` tools and legacy fields schema-compatible.
3. Record the PO/Architecture v1 decision for `vibe_debrief_set_persona` (repurpose as workspace settings mutator), `vibe_debrief_generate_explainer` (soft-deprecate, kept schema-compatible under `AD-6`), and 4-card publish fields (soft-deprecate in instructions, ignored by Calm HUD) in `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md`.
4. Add a dedicated static lint & decision-note test suite (`tests/agent-contract-lint.test.mjs`) alongside unit (`tests/debrief-engine.test.mjs`), MCP stdio (`tests/transports-and-sync.test.mjs`), and real panel E2E (`tests/cockpit-e2e.test.mjs`) tests proving routine vs. milestone publish semantics and `tools/list` preservation.

## Boundaries & Constraints

**Always:**
- Enforce PRD Won't-Do and `C3` across all `skills/` and `commands/` files (and `SessionStart` `additionalContext`): zero instructions mentioning `persona`, persona names/IDs (`vibe-mentor`, `visual-mapper`, `indie-founder`, `eli5-storyteller`, `Vibe Mentor`, `Visual Mapper`, `Indie Founder`, `Pure ELI5`, `Vibe-Coder Buddy`), `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, `4 cards` / `4-card`, `STE-80` / `ASD-STE100` / `STE-100`, `Rungs` / `4-Rung`, `Decoder`, `bugReport`, `implementationReport`, `explainerScenes`, or per-turn auto-publish directives outside documented-history sections.
- Preserve `AD-6` (`tools/list` returns the exact 10 `EXPECTED_TOOL_NAMES` in `tests/transports-and-sync.test.mjs:41-52`, `vibe_debrief_publish.inputSchema.required` stays `["responseType", "tldrHeadline"]`, every tool keeps `description.length > 20` and valid `annotations`) and keep all existing backward-compatible MCP stdio round-trip tests (`tests/transports-and-sync.test.mjs:426-854, 1122-1155, 1431-1505`) green.
- Preserve `scripts/check-version-sync.mjs:67` (`/\[Vibe Debrief v(\d+\.\d+\.\d+...)/`) by keeping the leading `[Vibe Debrief v0.4.0` version token in `scripts/hook-runner.mjs` `session-start` `additionalContext` until Epic 18's brand/version sweep.
- Enforce routine-vs-milestone publish semantics structurally in `evaluatePublishRhythm` + `scripts/mcp-server.mjs`:
  - Routine publish (`moment: "routine"` or both `moment` and `milestone` omitted / `milestone: false`) writes `rhythm.mode = "quiet"`, `rhythm.activeSignal = null`, `resumeRecap = null` -> **zero** proactive HUD surface.
  - Explicit user-pull publish (`moment: "user-pull"`) writes `rhythm.mode = "quiet"`, `rhythm.activeSignal = null` -> answers the user without pushing an unsolicited proactive banner.
  - Milestone-flagged publish (`moment: "milestone"` or `milestone: true`) writes **at most one** calm signal (`rhythm.mode = "milestone"`, `rhythm.activeSignal = { id, kind: "milestone", createdAt, turnCount: nextTurnCount, fileCount, touchedFiles, scopeSummary, headline }`, `rhythm.lastMilestoneTurn = nextTurnCount`, `resumeRecap = null`), and repeated milestone publishes in the same turn overwrite the single `activeSignal` slot rather than stacking multiple surfaces.
  - Cold-start-flagged publish (`moment: "cold-start"`) writes **at most one** calm `cold-start` signal and preserves an existing `state.resumeRecap` if already derived by `session-start` (never emitting two simultaneous surfaces).
- Resolve any `args.touchedFiles` (accepting both string paths and `{ path | file }` objects for backward compatibility with `tests/cockpit-e2e.test.mjs:510` and `tests/transports-and-sync.test.mjs:1436`) strictly through `resolveWorkspacePath(workspaceRoot, candidate, { allowAbsolute: true })` (`scripts/mcp-server.mjs:28`), excluding `.zcode/` and escaping paths before freshness locking or milestone counting.
- Route all state persistence through atomic `savePersistedState` (`C6`), keep `scripts/debrief-engine.mjs` pure with respect to `stdin`/`stdout`, keep `scripts/mcp-server.mjs` and `scripts/hook-runner.mjs` stdout strictly protocol-only, and add zero external dependencies (`C1`).
- Document clearly in `epic-calm-hud-day1.md` the PO/Architecture decision resolving `vibe_debrief_set_persona`, `vibe_debrief_generate_explainer`, and the legacy 4-card `vibe_debrief_publish` fields, plus the deliberate update of legacy v0.4.0 assertions in `tests/transports-and-sync.test.mjs:871-875, 1040-1070`.

**Never:**
- Never hand-edit `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json` (repo policy in `AGENTS.md`).
- Never gate `synthesizeHeuristicDebrief` / `tryOptionalAiDebriefSynthesis` / `currentDebrief` persistence in `scripts/hook-runner.mjs` `stop` mode — Story 13.6 owns that behavioral change and the deliberate update of legacy Stop-hook assertions (`tests/transports-and-sync.test.mjs:906-907, 1177, 1241, 1547`).
- Never modify `assets/panel.html`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`, `.zcode-plugin/plugin.json`, or `../marketplace.json` in Story 13.5 — Stories 13.1–13.4 already implemented the Calm HUD shell and rhythm surfaces in `assets/panel.html`.
- Never remove any of the 10 tools from `TOOLS` in `scripts/mcp-server.mjs` or break `vibe_debrief_set_persona` (`themePreference`/`language` persistence used by `assets/panel.html:2184, 2209`).
- Never break `formatDebriefMarkdown` assertions in existing stdio tests (`tests/transports-and-sync.test.mjs:434-436, 460, 587, 660, 709, 1451, 1463, 1480, 1564, 1613`).
- Never mark ticket `13.5` done in `tickets.toml` before implementation and full verification pass.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Static lint on real `skills/` & `commands/` | Read `skills/vibe-debrief/SKILL.md`, `skills/eli5/SKILL.md`, `commands/vibe-debrief.md`, `commands/eli5.md` | Zero matches for `persona`, persona IDs/names, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, `4 cards`/`4-card`, `STE-80`/`STE-100`, `Rungs`, `Decoder`, `bugReport`, `implementationReport`, `explainerScenes` outside documented-history sections; all files document Milestone / Cold-Start / user-pull gating and plain-language voice rules | Fails test with file path + matched term on any violation |
| Static lint on hostile synthetic markdown | Synthetic skill/command containing `'persona'`, `'proofClaims'`, `'uncertaintyAudit'`, `'verificationChecklist'`, `'4 cards'`, `'STE-80'`, `'Vibe Mentor'` in active body vs inside `## Documented History` | Active body produces >= 1 violation for each banned term; identical terms placed strictly inside `## Documented History` / `## Changelog` are ignored until next equal-or-higher heading | Deterministic regex + heading-level scanner |
| Routine-turn `vibe_debrief_publish` (omitted `moment` or `moment: "routine"`) | `vibe_debrief_publish({ responseType: "implementation", tldrHeadline: "Fixed typo in helper." })` or with `moment: "routine"` | Persists `currentDebrief` + `history` + `agentPublishedThisTurn: true` + `lastSessionAt`; `structuredContent.rhythm.mode === "quiet"`, `structuredContent.rhythm.activeSignal === null`, `structuredContent.resumeRecap === null`; panel renders zero `#milestoneBanner` and zero toasts | Missing optional fields degrade cleanly |
| Milestone-flagged `vibe_debrief_publish` (`moment: "milestone"` or `milestone: true`) | `vibe_debrief_publish({ responseType: "implementation", tldrHeadline: "Added auth middleware.", moment: "milestone", scopeSummary: "3 files updated in auth", touchedFiles: ["src/auth/a.mjs", "src/auth/b.mjs", "src/auth/c.mjs"] })` | `structuredContent.rhythm.mode === "milestone"`, single `rhythm.activeSignal` (`kind: "milestone"`, `fileCount: 3`, `touchedFiles` length 3, `scopeSummary: "3 files updated in auth"`, `lastMilestoneTurn === (prevTurnCount + 1)`), `resumeRecap === null`; panel renders **exactly one** `#milestoneBanner` with CTA + Dismiss and zero toasts | Escaping/non-string/`.zcode/` paths stripped via `resolveWorkspacePath` before counting/locking |
| Repeated milestone-flagged publish in same turn | Two consecutive `vibe_debrief_publish({ ..., milestone: true })` calls before `stop` | Single nullable `rhythm.activeSignal` is updated in place (count = 1, never an array or duplicate banner); subsequent `stop` hook sees `lastMilestoneTurn === nextTurnCount` (`scripts/debrief-engine.mjs:4299`) and preserves that single signal without overwriting or duplicating it | Safe idempotent single-slot contract |
| Milestone publish followed by inspect & second read | Milestone publish -> `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })` -> `vibe_debrief_get_state({})` | First read returns active milestone signal; acknowledge clears `activeSignal = null`, `mode = "quiet"`; second read stays quiet | Mismatched `signalId` leaves newer signal intact |
| User-pull `vibe_debrief_publish` (`moment: "user-pull"`) | `vibe_debrief_publish({ responseType: "implementation", tldrHeadline: "Explained cache lock.", moment: "user-pull" })` | Updates `currentDebrief` and `agentPublishedThisTurn: true`, keeps `rhythm.mode === "quiet"`, `rhythm.activeSignal === null` (no unsolicited proactive banner pushed) | No error expected |
| Cold-start `vibe_debrief_publish` (`moment: "cold-start"`) | `vibe_debrief_publish({ responseType: "implementation", tldrHeadline: "Welcome back.", moment: "cold-start" })` with or without existing `state.resumeRecap` | `rhythm.mode === "cold-start"`, single `rhythm.activeSignal` (`kind: "cold-start"`); preserves existing `state.resumeRecap` if present (renders `#resumeRecapSlot` only, `#milestoneBanner` hidden) or `resumeRecap: null` (renders bare `#milestoneBanner` only) -> strictly at most 1 surface | Never renders two simultaneous surfaces |
| Legacy 4-card / persona payload sent to `vibe_debrief_publish` | Legacy caller passes `persona: "indie-founder"`, `bugReport`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, `explainerScenes`, OQ-5 fields | Accepted without error and persisted on `currentDebrief` for backward compatibility (`transports-and-sync.test.mjs:426-649`); `rhythm` remains quiet unless milestone-flagged; Calm HUD (`assets/panel.html`) ignores persona & 4-card fields and renders zero persona badges or 4-card sections | Zero schema breaks |
| `SessionStart` & `user-prompt` hook prompt injection | Run `hook-runner.mjs session-start` and `user-prompt` (`[Vibe Debrief — Clarify]` / `[Vibe Debrief — Deep Refresh]`) | `session-start` starts with `[Vibe Debrief v0.4.0` (`check-version-sync.mjs` passes), recommends `cheapestCandidate`, keeps `vibe_debrief_confirm_lesson` rule, contains zero `Persona:`, `STE-80`, `4 cards`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`; `user-prompt` delegation prompts stay plain-language and keep `CreateSession`/`vibe_debrief_publish` assertions green | Malformed stdin still emits valid single-line JSON |
| `tools/list` & epic decision note check | Call `tools/list` on `scripts/mcp-server.mjs`; read `epic-calm-hud-day1.md` | `tools/list` enumerates all 10 `EXPECTED_TOOL_NAMES` (`AD-6`), `vibe_debrief_publish` declares `moment`, `milestone`, `scopeSummary`, `touchedFiles` with `required: ["responseType", "tldrHeadline"]`; `epic-calm-hud-day1.md` contains recorded PO/Architecture decision covering both `vibe_debrief_set_persona` and `vibe_debrief_generate_explainer` | Static test fails if decision note or tool entry is missing |

</intent-contract>

## Code Map

Baseline verified 2026-12-01 on the working tree above HEAD `0b34f647dff3bcb1391b778c5e8e539bdc1a3cf1`:
- `node --test "tests/*.test.mjs"` -> exit `0`; `567` tests across `82` suites (`565` pass, `0` fail, `2` skipped win32-only).
- `node scripts/check-version-sync.mjs` -> exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` -> exit `0` (`✓ vibe-debrief v0.4.0 validated`).

Files to modify:
- `skills/vibe-debrief/SKILL.md` (`:1-50`) -- Full rewrite to rhythm-gated, jargon-free Calm HUD agent contract: publish ONLY at Milestone Checkpoints (`moment: "milestone"` / `milestone: true`), Cold-Start/Resume Recaps (`moment: "cold-start"`), or explicit user pull (`moment: "user-pull"`); never publish on routine turns (`SM-6`); never repeat or paraphrase chat prose (`SM-5`); follow `EXPERIENCE.md:48-60` plain active-voice rules (short active sentences `<= 22` words, real clickable file/symbol anchors untouched, zero plugin jargon `C3`); document active `vibe_debrief_publish` fields (`moment`, `milestone`, `scopeSummary`, `touchedFiles`, `tldrHeadline`, `responseType`, optional `diagram` / `concepts` / `lessonsLearned`), `vibe_debrief_confirm_lesson`, and `vibe_debrief_export_html`; zero mentions of personas, 4 cards, `STE-80`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, or `explainerScenes`.
- `skills/eli5/SKILL.md` (`:1-27`) -- Full rewrite to explicit user-pull (`moment: "user-pull"`), jargon-free plain-language explanation guidance: invoked only when the user asks to simplify/explain a change or concept, uses direct plain sentences and real `<file>:<line>` / symbol names, never pushes unsolicited milestone popups, never uses personas or 4-card oversight fields.
- `commands/vibe-debrief.md` (`:1-15`) -- Rewrite frontmatter `description` and `argument-hint` (`"[optional: milestone | export html | <topic or file>]"`, removing `persona name` and `animate`) plus body to match the rhythm-gated Calm HUD contract.
- `commands/eli5.md` (`:1-8`) -- Rewrite frontmatter `description` and `argument-hint` (`"[optional: <file, symbol, or topic to explain>]"` removing all 4 persona slugs) plus body to match plain-language user-pull guidance (`moment: "user-pull"`).
- `scripts/debrief-engine.mjs`:
  - `:4252-4280` `buildMilestoneScopeSummary(distinctFiles)` -- reuse inside new `evaluatePublishRhythm`.
  - `:4524` (immediately after `acknowledgeRhythmSignal`, before `buildFullPanelState`) -- export `CALM_HUD_PUBLISH_CONTRACT` (frozen declarative map of `activeFields`, `focalDeferredFields`, and `ignoredLegacyFields`) and pure `evaluatePublishRhythm({ moment, milestone, scopeSummary, tldrHeadline, touchedFiles, turnCount, rhythm, resumeRecap, lastSessionAt, nowMs })`:
    - Normalizes `moment` (`milestone === true` -> `"milestone"`; valid values `"routine" | "milestone" | "cold-start" | "user-pull"`; invalid/absent -> `"routine"`).
    - Deduplicates & filters `.zcode/` paths from `touchedFiles` (capped at `RHYTHM_THRESHOLDS.maxSignalTouchedFiles`).
    - For `"routine"` and `"user-pull"`: returns `{ moment, surfacesProactiveBanner: false, signal: null, rhythm: { ...prevRhythm, mode: "quiet", activeSignal: null }, clearResumeRecap: moment === "routine" }`.
    - For `"milestone"`: stamps `turnCount = prevTurnCount + 1`, computes plain `scopeSummary` (`explicit scopeSummary` -> else `buildMilestoneScopeSummary(distinctFiles)` if `distinctFiles.length > 0` -> else sanitized `tldrHeadline` -> else `"Recent workspace changes ready to inspect"`), returns `{ moment: "milestone", surfacesProactiveBanner: true, signal, rhythm: { ...prevRhythm, mode: "milestone", activeSignal: signal, lastMilestoneTurn: nextTurnCount }, clearResumeRecap: true }`.
    - For `"cold-start"`: preserves normalized `resumeRecap` if present, builds single `cold-start` signal, returns `{ moment: "cold-start", surfacesProactiveBanner: true, signal, rhythm: { ...prevRhythm, mode: "cold-start", activeSignal: signal, lastColdStartAt: nowIso }, clearResumeRecap: false }`.
- `scripts/mcp-server.mjs`:
  - `:5-23` imports from `./debrief-engine.mjs` -- import `CALM_HUD_PUBLISH_CONTRACT` and `evaluatePublishRhythm`.
  - `:188-260, 664-792` `TOOLS` array -- add optional `moment`, `milestone`, `scopeSummary`, and `touchedFiles` properties to `vibe_debrief_publish.inputSchema.properties` (keeping `required: ["responseType", "tldrHeadline"]` and `additionalProperties: false` intact, preserving all 10 `AD-6` tools and all legacy schema properties); update tool descriptions for `vibe_debrief_open`, `vibe_debrief_get_state`, `vibe_debrief_publish`, `vibe_debrief_set_persona` (repurposed workspace settings mutator), and `vibe_debrief_generate_explainer` (soft-deprecated legacy tool) cleanly (`description.length > 20`).
  - `:943-1107` `handleToolCall` for `vibe_debrief_publish` -- extract & workspace-contain `args.touchedFiles` (supporting string items and `{ path | file }` objects via `resolveWorkspacePath(workspaceRoot, raw, { allowAbsolute: true })?.rel`), merge deduplicated contained paths with `state.recentTouchedFiles` for `touchedFiles` / freshness lock, invoke `evaluatePublishRhythm(...)`, and persist `lastSessionAt: nowIso`, `rhythm: publishRhythm.rhythm`, and `...(publishRhythm.clearResumeRecap ? { resumeRecap: null } : {})` alongside existing `currentDebrief`, `history`, and `agentPublishedThisTurn: true` via atomic `savePersistedState`.
- `scripts/hook-runner.mjs`:
  - `:179-196` `session-start` branch -- remove unused persona lookup from banner text; keep the exact leading `[Vibe Debrief v0.4.0` token (required by `scripts/check-version-sync.mjs:67`, `tests/helpers.test.mjs:228`, `tests/transports-and-sync.test.mjs:1270`) as `[Vibe Debrief v0.4.0 — VibeCompass Calm HUD Active]`; replace `Persona:` / `STE-80:` / 4-card / `proofClaims` / `uncertaintyAudit` / `verificationChecklist` / `explainerScenes` instructions with concise rhythm-gated guidance (quiet on routine turns; publish only on Milestone Checkpoints with `moment: "milestone"`, Cold-Start recaps, or explicit user pull; plain direct sentences with real `<file>:<line>` anchors; keep `cheapestCandidate` cost-aware delegation note and `vibe_debrief_confirm_lesson` memory rule).
  - `:237, 267` `user-prompt` Clarify / Deep Refresh delegation strings -- strip `80% STE-100`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, `explainerScenes` and instruct plain-language `vibe_debrief_publish` with `moment: "user-pull"` while preserving every existing assertion (`MANDATORY COST-AWARE ACTION FOR [Vibe Debrief — Clarify|Deep Refresh]`, `CreateSession`, `vibe_debrief_publish`, `targetModel`, `active session model`, no hardcoded Argon).
- `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md` (`:63-69` `## Notes`) -- Record the dated PO/Architecture `Decision:` resolving the `Unknown (recorded on Story 5)` for `vibe_debrief_set_persona` (repurpose in v1 as workspace settings mutator for `themePreference`/`language`/`preferredModel`, keeping legacy args schema-compatible and unrendered), `vibe_debrief_generate_explainer` (soft-deprecate in v1, unadvertised in skills/commands and uninvoked by Calm HUD, kept schema-compatible under `AD-6` until post-v1 identifier migration / v2 step-through simulation), and legacy 4-card `vibe_debrief_publish` fields (soft-deprecate in agent instructions, schema-compatible, ignored by Calm HUD), plus a note recording the deliberate update of legacy v0.4.0 skill and SessionStart test assertions in `tests/transports-and-sync.test.mjs`.

Files to create:
- `tests/agent-contract-lint.test.mjs` -- Dedicated Story 13.5 static contract & governance test suite:
  1. Exports `stripDocumentedHistorySections(markdown)` and `lintAgentContractMarkdown(markdown, label)`.
  2. Scans every `.md` file in `skills/` and `commands/` and asserts **zero** violations for `'persona'`, persona IDs/names, `'proofClaims'`, `'uncertaintyAudit'`, `'verificationChecklist'`, `'4 cards'` / `'4-card'`, `'STE-80'` / `'STE-100'` / `'ASD-STE100'`, `'Rungs'`, `'Decoder'`, `'bugReport'`, `'implementationReport'`, `'explainerScenes'`, and per-turn auto-publish directives outside documented-history sections.
  3. Asserts positive rhythm-gating and plain-copy contract signals in `skills/vibe-debrief/SKILL.md`, `skills/eli5/SKILL.md`, `commands/vibe-debrief.md`, and `commands/eli5.md` (Milestone / Cold-Start / user-pull gating, quiet routine turns, `moment` / `milestone`, zero chat repetition).
  4. Tests hostile synthetic markdown fixtures to prove every banned term fails lint when active AND passes when strictly inside a `## Documented History` / `## Changelog` section (and fails again if a banned term appears in a subsequent non-history heading).
  5. Asserts the PO/Architecture decision note for `vibe_debrief_set_persona` and `vibe_debrief_generate_explainer` exists in `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md`.

Test files to update:
- `tests/debrief-engine.test.mjs` -- Add unit tests for `CALM_HUD_PUBLISH_CONTRACT` and `evaluatePublishRhythm` (omitted `moment` / `moment: "routine"` -> quiet & `activeSignal: null`; `moment: "user-pull"` -> quiet & `activeSignal: null`; `moment: "milestone"` & `milestone: true` -> single milestone signal, `scopeSummary` fallback chain from explicit `scopeSummary` -> `buildMilestoneScopeSummary(touchedFiles)` -> `tldrHeadline`, `.zcode/` filtering, `lastMilestoneTurn = prevTurnCount + 1`, repeated milestone publish stays single-slot; `moment: "cold-start"` -> single cold-start signal preserving `resumeRecap`).
- `tests/transports-and-sync.test.mjs`:
  - `:871-875` -- Deliberately update legacy `session-start` banner assertions to match the new rhythm-gated `[Vibe Debrief v0.4.0 — VibeCompass Calm HUD Active]` context and assert absence of `Persona:`, `STE-80`, `4 cards`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist` (while keeping `Vibe Debrief v0.4.0` and `new-provider/gemini-3.8-flash` assertions).
  - `:1040-1070` -- Deliberately replace legacy Story 5.x skill assertion (which required `proofClaims`/`uncertaintyAudit`/`verificationChecklist` in `SKILL.md`) with Story 13.5 rhythm-gated skill verification.
  - Append `describe("Story 13.5 — Agent-facing publish->panel contract over MCP stdio", ...)`:
    - Verifies `tools/list` still enumerates all 10 preserved `EXPECTED_TOOL_NAMES` (`AD-6`), `vibe_debrief_publish` keeps `required: ["responseType", "tldrHeadline"]`, and declares `moment`, `milestone`, `scopeSummary`, `touchedFiles`.
    - Verifies a routine-turn `vibe_debrief_publish` (both default omitted `moment` and explicit `moment: "routine"`) persists `currentDebrief` + `agentPublishedThisTurn: true` and produces **no proactive surface** (`rhythm.mode === "quiet"`, `rhythm.activeSignal === null`, `resumeRecap === null`).
    - Verifies a milestone-flagged `vibe_debrief_publish` (`moment: "milestone"` and `milestone: true`) produces **at most one** milestone signal (`rhythm.mode === "milestone"`, `rhythm.activeSignal.kind === "milestone"`, contained `touchedFiles`, plain `scopeSummary`, `resumeRecap === null`), stays at 1 signal across repeated calls and a subsequent `stop` hook on the same turn, and clears cleanly via `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })`.
    - Verifies `moment: "user-pull"` keeps `rhythm.mode === "quiet"` and `activeSignal === null`, and `moment: "cold-start"` produces a single cold-start signal without duplicating surfaces.
    - Verifies escaping/non-string `touchedFiles` passed to `vibe_debrief_publish` are rejected from both `rhythm.activeSignal.touchedFiles` and `currentDebrief.freshness`.
- `tests/cockpit-e2e.test.mjs` -- Append Story 13.5 real `assets/panel.html` <-> spawned `scripts/mcp-server.mjs` E2E test proving: (a) after a routine-turn `vibe_debrief_publish` (even if legacy `persona`/`bugReport`/`proofClaims` fields are included), the Calm HUD renders zero `#milestoneBanner`, zero persona/4-card elements, and zero toasts; (b) after a milestone-flagged `vibe_debrief_publish`, the Calm HUD renders **exactly one** `#milestoneBanner` showing the published `scopeSummary`, and clicking `Dismiss` clears it on disk via MCP.

Read-only files (do NOT modify):
- `assets/panel.html` -- Stories 13.1–13.4 already render `#calmAmbientStrip`, `#milestoneBanner`, `#repoOverviewCard`, and `#resumeRecapSlot` strictly from `state.rhythm` / `state.resumeRecap` / `state.freshness` and ignore legacy persona / 4-card fields.
- `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`, `.zcode-plugin/plugin.json`, `../marketplace.json`, `.agents/skills/`, `.zcode/skills/`, `skills-lock.json`.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/debrief-engine.mjs` -- Export `CALM_HUD_PUBLISH_CONTRACT` and pure `evaluatePublishRhythm(...)` implementing routine/user-pull quiet semantics and single-surface milestone/cold-start signaling with `.zcode/` filtering and plain `scopeSummary` fallback -- establishes the deterministic publish→rhythm domain contract.
- [x] `scripts/mcp-server.mjs` -- Extend `vibe_debrief_publish` input schema with optional `moment`, `milestone`, `scopeSummary`, and `touchedFiles` (preserving `required: ["responseType", "tldrHeadline"]` and all 10 `AD-6` tools), update tool descriptions to reflect the Calm HUD contract and tool decisions, resolve contained `args.touchedFiles`, and wire `evaluatePublishRhythm` into `handleToolCall("vibe_debrief_publish")` -- enforces routine-quiet vs single-milestone publish semantics over MCP stdio while preserving backward compatibility.
- [x] `skills/vibe-debrief/SKILL.md`, `skills/eli5/SKILL.md`, `commands/vibe-debrief.md`, `commands/eli5.md` -- Rewrite all four files to rhythm-gated (Milestone / Cold-Start / explicit user-pull), jargon-free plain-copy guidance per `EXPERIENCE.md:48-60`, removing all persona, 4-card, `STE-80`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, `explainerScenes`, and per-turn auto-publish instructions -- aligns agent instructions with PRD Won't-Do and `C3`.
- [x] `scripts/hook-runner.mjs` -- Update `session-start` `additionalContext` (preserving leading `[Vibe Debrief v0.4.0` for `check-version-sync.mjs:67`) and `user-prompt` Clarify/Deep Refresh delegation prompts to rhythm-gated, jargon-free guidance without touching Stop-hook synthesis (Story 13.6) -- closes the runtime SessionStart prompt-injection gap.
- [x] `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md` -- Record the dated PO/Architecture `Decision:` note on `vibe_debrief_set_persona` (repurpose as settings mutator), `vibe_debrief_generate_explainer` (soft-deprecate under `AD-6`), legacy 4-card publish fields (soft-deprecate in instructions, ignored by Calm HUD), and deliberate update of legacy v0.4.0 skill/SessionStart test assertions -- satisfies governance requirement in verify criteria.
- [x] `tests/agent-contract-lint.test.mjs` -- Create static lint suite scanning `skills/` and `commands/` outside documented-history sections, verifying hostile-fixture rejection and history-section exclusion, verifying positive rhythm-gating instructions, and asserting the `set_persona`/`generate_explainer` decision note exists in `epic-calm-hud-day1.md` -- locks the agent-facing contract statically.
- [x] `tests/debrief-engine.test.mjs`, `tests/transports-and-sync.test.mjs`, `tests/cockpit-e2e.test.mjs` -- Add unit tests for `evaluatePublishRhythm` and `CALM_HUD_PUBLISH_CONTRACT`, deliberately update legacy assertions at `tests/transports-and-sync.test.mjs:871-875, 1040-1070`, add MCP stdio tests for routine vs milestone/user-pull/cold-start publish semantics and preserved 10-tool `tools/list`, and add a real panel E2E test confirming routine publish renders zero proactive surface while milestone publish renders exactly one `#milestoneBanner` -- proves runtime end-to-end compliance.

**Acceptance Criteria:**
- Given all `.md` files under `skills/` and `commands/`, when `tests/agent-contract-lint.test.mjs` runs, then zero banned persona or per-turn 4-card terms (`persona`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, `4 cards`/`4-card`, `STE-80`/`STE-100`, `Rungs`, `Decoder`, persona names/IDs) appear outside documented-history sections, and hostile synthetic fixtures fail for every banned term.
- Given a routine-turn `vibe_debrief_publish` call over MCP stdio (default omitted `moment` or explicit `moment: "routine"`, even when legacy `persona`/`bugReport`/`proofClaims` fields are included), when `vibe_debrief_publish` and `vibe_debrief_get_state` return and `assets/panel.html` renders, then `rhythm.mode === "quiet"`, `rhythm.activeSignal === null`, `resumeRecap === null`, `#milestoneBanner` stays hidden, and zero unsolicited toasts appear (`FR-14`, `SM-6`).
- Given a milestone-flagged `vibe_debrief_publish` call over MCP stdio (`moment: "milestone"` or `milestone: true`), when `vibe_debrief_publish` returns (even if called twice in the same turn or followed by a `stop` hook) and `assets/panel.html` renders, then `rhythm.mode === "milestone"`, `rhythm.activeSignal` holds **at most one** milestone signal with a plain `scopeSummary`, `assets/panel.html` renders **exactly one** `#milestoneBanner` (and zero toasts), and acknowledging via `vibe_debrief_get_state({ acknowledgeSignal: true, signalId })` clears it to quiet.
- Given `tools/list` on `scripts/mcp-server.mjs`, when queried over MCP stdio, then all 10 `EXPECTED_TOOL_NAMES` remain enumerated (`AD-6`), `vibe_debrief_publish` preserves `required: ["responseType", "tldrHeadline"]` while declaring optional `moment`, `milestone`, `scopeSummary`, and `touchedFiles`, and existing `set_persona` (`themePreference`/`language`) and `generate_explainer` round-trip tests remain green.
- Given `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md`, when inspected by `tests/agent-contract-lint.test.mjs`, then the dated PO/Architecture decision note documenting the v1 fate of both `vibe_debrief_set_persona` and `vibe_debrief_generate_explainer` exists in `## Notes`.
- Given the completed implementation, when `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` run, then all suites exit `0` with `0` failures, all 4 version locations stay synced to `0.4.0`, and repo validation passes.

## Implementation Notes

- Implemented 2026-12-01 (route: oneshot, review: none).
- Exported `CALM_HUD_PUBLISH_CONTRACT` and `evaluatePublishRhythm` in `scripts/debrief-engine.mjs`; wired contained `touchedFiles` and rhythm evaluation into `vibe_debrief_publish` in `scripts/mcp-server.mjs` while preserving all 10 `AD-6` tools and `required: ["responseType", "tldrHeadline"]`.
- Rewrote `skills/vibe-debrief/SKILL.md`, `skills/eli5/SKILL.md`, `commands/vibe-debrief.md`, `commands/eli5.md`, and aligned `session-start` / `user-prompt` prompt injections in `scripts/hook-runner.mjs` (Stop-hook synthesis untouched for Story 13.6).
- Recorded the PO/Architecture decision for `vibe_debrief_set_persona` (repurpose) and `vibe_debrief_generate_explainer` (soft-deprecate) in `epic-calm-hud-day1.md`.
- Verified via `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` (580 tests across 86 suites: 578 pass, 0 fail, 2 skipped; all 4 version locations synced to 0.4.0; plugin validated).

## Plan Change Log

## Review Triage Log

## Design Notes

### 1. Calm HUD `publish` → Panel Field Contract (`CALM_HUD_PUBLISH_CONTRACT`)

| Payload Field(s) | Calm HUD Role in v1 | Runtime Behavior |
| --- | --- | --- |
| `moment`, `milestone` | **Active (rhythm gate)** | `routine` (default) & `user-pull` -> quiet (`activeSignal: null`, zero proactive surface); `milestone` / `milestone: true` -> single `milestone` signal (`#milestoneBanner`); `cold-start` -> single `cold-start` signal (`#resumeRecapSlot` or bare `#milestoneBanner`). |
| `scopeSummary`, `touchedFiles` | **Active (banner copy & freshness lock)** | `touchedFiles` validated via `resolveWorkspacePath` (excluding `.zcode/`), merged with `state.recentTouchedFiles` for `withFreshnessLock` (`#freshnessPulse` & `#calmAmbientStrip`) and milestone file count/scope; `scopeSummary` feeds `#milestoneBanner` (`#milestoneScope`). |
| `tldrHeadline`, `responseType` | **Active (required schema & fallback)** | `required: ["responseType", "tldrHeadline"]` preserved (`transports-and-sync.test.mjs:320`); `tldrHeadline` serves as milestone scope fallback when neither `scopeSummary` nor `touchedFiles` are supplied and feeds focal/export metadata. |
| `diagram`, `diagramSpec`, `concepts`, `lessonsLearned` | **Stored for focal/export/memory consumers** | Persisted on `currentDebrief` (and confirmed lessons saved via `confirmAndSaveLessonToZCodeMemory`); NOT rendered proactively in the Calm HUD shell; consumed by Epics 14–17 (`flow-canvas`, `study-guide-grid`, `Export Offline HTML`). |
| `persona`, `ste100Mode`, `bugReport`, `implementationReport`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, `explainerScenes`, `complexityOverride`, `realWorldAnalogy`, `visualFlow`, `verdict`, `waitingOnYou`, `choices`, `xray`, `microBlocks`, `minimalMode`, `heuristicConfidence`, `rawQuote` | **Ignored by Calm HUD renderer (schema-compatible legacy)** | Accepted without error and stored on `currentDebrief` so existing transport/export tests remain green; **never rendered** in `assets/panel.html` (4-card sections & persona badges removed in Story 13.1) and **never instructed** in `skills/`, `commands/`, or `SessionStart`. |

### 2. PO/Architecture Decision: v1 Fate of `vibe_debrief_set_persona` & `vibe_debrief_generate_explainer`

To be recorded verbatim (dated) in `_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md` under `## Notes`:
- **`vibe_debrief_set_persona` — REPURPOSE (workspace settings mutator, schema-compatible under `AD-6`):** `assets/panel.html:2184, 2209` already invoke `vibe_debrief_set_persona` from `settings-popover` to persist `themePreference` and `language` (verified by `tests/panel-a11y.test.mjs:705-720` and `tests/cockpit-e2e.test.mjs:545-576`). In v1, `vibe_debrief_set_persona` is officially repurposed as the internal workspace preferences setter (`themePreference`, `language`, `preferredModel`). Legacy `persona` / `ste100Enabled` / `responseType` parameters remain schema-compatible for legacy callers/tests, are never rendered in the Calm HUD (`C3`, PRD Won't-Do), and are omitted from `skills/` and `commands/`. Any tool-identifier rename is deferred to Epic 18's gated identifier-migration scope (`vibe-debrief` → `vibecompass`).
- **`vibe_debrief_generate_explainer` — SOFT-DEPRECATE (preserved under `AD-6`, unadvertised in v1):** Zero Calm HUD paths invoke `vibe_debrief_generate_explainer`, and Interactive Step-Through Simulation is deferred to v2 (`prd-vibecompass-v1.md:141`). In v1, the tool stays registered and working in `scripts/mcp-server.mjs` for `AD-6` 10-tool surface preservation and legacy/export tests (`tests/transports-and-sync.test.mjs:739-751`), is marked legacy/soft-deprecated in its tool description, is omitted from `skills/` and `commands/`, and is slated for removal or v2 repurposing in the post-v1 migration wave.
- **4-card `vibe_debrief_publish` fields — SOFT-DEPRECATE in instructions, KEEP schema-compatible, IGNORED by Calm HUD:** Agent instructions never request `persona`, `bugReport`, `implementationReport`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, or `explainerScenes`; `scripts/mcp-server.mjs` keeps them optional for backward compatibility while `assets/panel.html` never renders them.

### 3. Coordinating `vibe_debrief_publish` Milestones with Story 13.3's `Stop`-Hook Duplicate Guard

In `scripts/hook-runner.mjs:351-357`, the `stop` hook increments `nextTurnCount = (state.turnCount || 0) + 1` and passes `turnCount: nextTurnCount` to `evaluateMilestoneRhythm`. Because `evaluateMilestoneRhythm` (`scripts/debrief-engine.mjs:4299`) already returns `{ triggered: false, signal: prevRhythm.activeSignal, rhythm: prevRhythm, clearResumeRecap: false }` whenever `prevRhythm.lastMilestoneTurn === turnCount`, stamping `lastMilestoneTurn = (state.turnCount || 0) + 1` inside `evaluatePublishRhythm` when `moment === "milestone"` automatically guarantees that when `stop` runs at the end of that same turn:
1. An agent-flagged milestone is NOT erased by a `< 3` file heuristic check on `stop`.
2. A `>= 3` file `stop` hook does NOT emit a second duplicate milestone signal for the same turn.
3. On the next turn (`nextTurnCount + 1`), normal rhythm evaluation resumes cleanly.

### 4. `SessionStart` Banner Alignment vs `check-version-sync.mjs`

`scripts/check-version-sync.mjs:67` extracts the 4th synced version location via `/\[Vibe Debrief v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/` against `scripts/hook-runner.mjs`, and `tests/helpers.test.mjs:228` + `tests/transports-and-sync.test.mjs:1270` check for `Vibe Debrief v0.4.0`. Keeping `[Vibe Debrief v0.4.0 — VibeCompass Calm HUD Active]` as line 1 of `session-start` `additionalContext` keeps all 4 version-sync gates green while completely eliminating the runtime `Persona: Vibe Mentor`, `STE-80: ON`, `4 cards`, `proofClaims`, `uncertaintyAudit`, `verificationChecklist`, and `explainerScenes` prompt injection. Full banner brand-token migration remains owned by Epic 18 Story 2.

### 5. Documented-History Exclusion in `tests/agent-contract-lint.test.mjs`

The static linter strips markdown sections whose heading matches `/^#{1,6}\s+(?:documented\s+)?(?:history|changelog|legacy\s+history|migration\s+history)\b/i` through the next heading of equal or higher level (`#` count `<=` opening heading's `#` count) or EOF. The rewritten `skills/` and `commands/` files will be clean with zero history sections needed, and synthetic unit tests prove both rejection in active sections and safe exclusion inside documented-history sections.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, 0 failures (proves `tests/agent-contract-lint.test.mjs`, `tests/debrief-engine.test.mjs`, `tests/transports-and-sync.test.mjs`, `tests/cockpit-e2e.test.mjs`, `tests/panel-shell-lint.test.mjs`, and all existing suites pass).
- `node scripts/check-version-sync.mjs` -- expected: exit `0` (`OK: all 4 version locations synced to 0.4.0`).
- `node ../scripts/validate.mjs` -- expected: exit `0` (`✓ vibe-debrief v0.4.0 validated`).
