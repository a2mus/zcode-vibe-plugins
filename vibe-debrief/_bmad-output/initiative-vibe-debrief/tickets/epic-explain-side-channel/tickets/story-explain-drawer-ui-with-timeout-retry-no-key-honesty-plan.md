---
title: 'explain-drawer UI with timeout, retry & no-key honesty'
type: feature
ticket: 2
story: '16.2'
created: '2026-12-02'
status: done
baseline_revision: '111f2e297ea73e3a7d57cfbf9b629802507a5c7f'
route: full
route_source: pinned
risk: medium
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R2, FR-12, OQ-5, C1, C3, C4]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/tickets/story-side-channel-isolation-contract-scoped-context-plan.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/tickets/story-curator-drawer-tap-anywhere-museum-audio-guide-plan.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - 'assets/panel.html'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'tests/panel-a11y.test.mjs'
  - 'tests/theme-parity.test.mjs'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/cockpit-e2e.test.mjs'
  - 'tests/side-channel.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Epic 15 Stories 15.1-15.4 and Epic 16 Story 16.1 changes across assets/panel.html, scripts/debrief-engine.mjs, scripts/live-repo-engine.mjs, scripts/mcp-server.mjs, tests/, and epic-explain-side-channel/, plus sibling ../bmad-companion/ edits). Line citations reflect the working tree observed on 2026-12-02; do not revert or disturb uncommitted work.'
  - 'EXPERIENCE.md:79 mentions "Private · Isolated from main chat", whereas DESIGN.md:409, epic-explain-side-channel.md:30, and tickets.toml:22 explicitly prescribe the C3-approved badge text "Private · Never touches main chat". Use "Private · Never touches main chat" verbatim.'
  - 'tests/theme-parity.test.mjs:1816-1821 slices from the Story 15.4 CSS marker to the end of <style> and forbids any hex or rgb()/rgba() literal; all Story 16.2 CSS must use var(--...) custom properties exclusively.'
deferred:
  - 'Zero-memorization click entry points across every artifact class (AI reply quote action, symbol chips, flow-canvas nodes, recent-change rows) and bounded atomic side-channel Q&A history persistence belong to Story 16.3.'
  - 'Wide On-Demand Canvas >= 740px / >= 960px 2-pane promotion docking #explainDrawer beside #flowCanvasStage belongs to Epic 17.'
  - 'Final cross-epic PRD Done-when check 6 acceptance verification belongs to Epic 18.'
---

<intent-contract>

## Intent

**Problem:** Story 16.1 (`status: done`) already proves and exposes the FR-12 isolated side-channel contract over read-only `vibe_debrief_get_state({ explainRequest })` (`scripts/debrief-engine.mjs:7874-9148`, `scripts/mcp-server.mjs:1013-1031`), and Story 15.4 already builds and hands off the scoped `explainHandoff` payload (`assets/panel.html:4484-4534, 6607-6645`). However, clicking Day-1 Overview's **`Explain this`** (`#actionExplainThis`) or `#curatorDrawer`'s **`Ask about this →`** (`#btnCuratorAskAbout`) still lands on the temporary Story 13.2 placeholder `#focalStubView` (`assets/panel.html:2487-2491, 6634, 6741-6767`): `assets/panel.html` has no `#explainDrawer` UI, no `DESIGN.md`-tokenized private badge / scoped artifact pill / starter chips / answer cards / single-line input + accent send control, no inline thinking indicator, no `15,000ms` timeout & `Retry` state machine preserving the user's question alongside deterministic repo facts, and no honest zero-key notice (`OQ-5`).

**Approach:** Build the complete, self-contained `explain-drawer` UI in `assets/panel.html` on top of Story 16.1's `vibe_debrief_get_state({ explainRequest })` isolation contract strictly using `DESIGN.md` CSS custom properties (`bg-surface`, `border-strong`, `bg-elevated`, `accent`, `text-on-accent`, `bg-card`, `rounded-md`, `card-padding`, `{typography.card-body}`, zero hardcoded hex/rgb/rgba literals):
1. Mount `<aside class="explain-drawer" id="explainDrawer" role="complementary" aria-labelledby="explainDrawerTitle" ...>` directly inside `#calmFocalStage` (sibling to `#curatorDrawer`, stacking calmly at `320–460px` and ready for Epic 17's `>= 960px` wide split).
2. Implement pure, side-effect-free drawer state-machine and HTML-builder functions (`createExplainDrawerState`, `normalizeExplainDrawerScope`, `buildExplainLocalFacts`, `reduceExplainDrawerState`, `buildExplainScopePillHtml`, `buildExplainDrawerAnswersHtml`) covering `idle` -> `loading` -> `answer` / `no-key` / `timeout` / `error` -> `retry` transitions with exact question preservation, stale-request `pendingRequestSeq` guards, and deterministic local facts + clickable `.file-line-link` proof anchors even on client or server timeout/offline failure.
3. Wire `openExplainDrawer(scopeInput, options)`, `closeExplainDrawer({ restoreFocus })`, `submitExplainDrawerQuestion(question)`, and `retryExplainDrawerQuestion()` to replace the `"explain-this"` `#focalStubView` path from `#actionExplainThis` and `handoffToExplainDrawer` (emitting zero `ui/message` frames, preserving zero-RPC open on handoff, preserving `.file-line-link` zero-RPC clipboard copy, and enforcing `Escape` close with exact trigger focus restore).
4. Lock the drawer state machine, static markup/copy/role/focus-restore contract, dual-theme WCAG AA contrast parity, C1/C3 lint, inline script parseability (`node ../scripts/validate.mjs`), and real MCP stdio E2E round trips (answer, no-key honesty, timeout/retry) across `tests/panel-a11y.test.mjs`, `tests/theme-parity.test.mjs`, `tests/cockpit-e2e.test.mjs`, and `tests/panel-shell-lint.test.mjs`.

## Boundaries & Constraints

**Always:**
- **Exact `DESIGN.md` token mapping (`ux-vibecompass-v1/DESIGN.md:263-274, 341, 380, 409`):**
  - `.explain-drawer`: `background: var(--bg-surface)`, `border: 1px solid var(--border-strong)`, `border-radius: var(--rounded-md)`, `padding: var(--card-padding)`, `box-shadow: var(--shadow-pop)`, `color: var(--text-primary)`, `{typography.card-body}` (`font-family: var(--font-sans); font-size: 12.5px; font-weight: 400; line-height: 1.5`), `min-width: 0; overflow-wrap: anywhere`.
  - `.explain-scope-bar`: `background: var(--bg-elevated)`, `border: 1px solid var(--border)`, `border-radius: var(--rounded-sm)`.
  - `.explain-input`: `background: var(--bg-elevated)`, `border: 1px solid var(--border-strong)`, `border-radius: var(--rounded-sm)`, `color: var(--text-primary)`.
  - `.explain-send-btn`: `background: var(--accent)`, `border: 1px solid var(--accent)`, `color: var(--text-on-accent)` (verified WCAG AA contrast: `8.81:1` in Night-Watch Dark `#06121e` on `#38bdf8`; `4.61:1` in Field Desk Light `#06121e` on `#0284c7`), `border-radius: var(--rounded-sm)`.
  - `.explain-answer-card`: `background: var(--bg-card)`, `border: 1px solid var(--border)`, `border-radius: var(--rounded-md)`, `color: var(--text-primary)`.
  - `.explain-private-badge`: `background: var(--fresh-soft)`, `border: 1px solid var(--fresh-stroke)`, `color: var(--text-primary)` (honoring `DESIGN.md:341` Light-Mode Semantic Wash), `border-radius: var(--rounded-full)`.
  - `.explain-notice.is-no-key`, `.explain-notice.is-timeout`: `background: var(--stale-soft)`, `border: 1px solid var(--stale-stroke)`, `color: var(--text-primary)`.
  - `.explain-notice.is-error`: `background: var(--risk-soft)`, `border: 1px solid var(--risk-border)`, `color: var(--text-primary)`.
  - `.explain-retry-btn`, `.explain-starter-chip`: `background: var(--accent-soft)` (retry) / `var(--bg-elevated)` (starter chip), `border: 1px solid var(--accent-border)` / `var(--border-strong)`, `color: var(--text-primary)`.
  - Every interactive control (`.explain-drawer-close`, `.explain-starter-chip`, `.explain-input`, `.explain-send-btn`, `.explain-retry-btn`) declares `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }` (`8.47:1` dark / `3.73:1` light on `bg-surface`, `>= 3:1` WCAG AA).
  - Add `.explain-drawer`, `.explain-drawer-close`, `.explain-starter-chip`, `.explain-input`, `.explain-send-btn`, `.explain-retry-btn`, `.explain-thinking`, `.explain-thinking-dot`, `.explain-answer-card` to `@media (prefers-reduced-motion: reduce)` (`assets/panel.html:2285-2318`) with `transition: none !important; animation: none !important;`.
- **Zero hardcoded color literals:** Keep ALL Story 16.2 CSS (placed after Story 15.4's CSS marker and before `@media (prefers-reduced-motion: reduce)`), pure JS builders, and rendered HTML 100% free of `#...` hex and `rgb()`/`rgba()` literals (`tests/theme-parity.test.mjs:1816-1821` enforces this to the end of `<style>`).
- **Exact required UI copy, ARIA semantics & C3 jargon cleanliness (`epic-explain-side-channel.md:30`, `tickets.toml:22`, `EXPERIENCE.md:79,112`):**
  - Container landmark: `<aside class="explain-drawer" id="explainDrawer" role="complementary" aria-labelledby="explainDrawerTitle" ...>`.
  - Privacy badge verbatim text: `"Private · Never touches main chat"`.
  - Suggested starter chips verbatim text: `"Why is this needed?"` (`#explainStarterWhy`) and `"Walk me through line by line"` (`#explainStarterWalkthrough`).
  - Honest no-key notice (`OQ-5`): `"No AI model key is configured — showing local facts from your files."` (exact match with `scripts/debrief-engine.mjs:7906-7907`).
  - Timeout (`15,000ms`) notice: `"Answer timed out after 15 seconds — showing local facts from your files. Your question is kept below so you can retry."` (or server `explainResult.statusNotice`).
  - Offline / error notice: `"Could not reach a model answer right now — showing local facts from your files. Your question is kept below so you can retry."` (or server `explainResult.statusNotice`).
  - Inline thinking indicator during load: `#explainDrawerThinking` (`role="status" aria-live="polite"`, `"Thinking privately…"`).
  - Zero banned C3 jargon (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff`, `FlowDiff`, persona names/badges) anywhere in markup, attributes, or JS UI sinks (`tests/panel-shell-lint.test.mjs`).
- **Pure, unit-testable drawer state machine (`tickets.toml:23`):**
  - Implement pure, side-effect-free functions inside `assets/panel.html`'s inline `<script>` extractable via `extractFunctionSource(scriptText, fnName)` and runnable in `vm.createContext(...)`:
    - `createExplainDrawerState(overrides)`
    - `normalizeExplainDrawerScope(scopeInput, fallbackState)`
    - `buildExplainLocalFacts(scope, panelState)`
    - `reduceExplainDrawerState(prevState, action)`
    - `buildExplainScopePillHtml(scope)`
    - `buildExplainDrawerAnswersHtml(drawerState)`
  - Every transition (`open`, `input`, `submit`, `resolve-success` [normal answer, `no-key`, server `timeout`, server `aiFallback` error, `ok: false`], `resolve-timeout`, `resolve-error`, `retry`, `close`) MUST be deterministic, immutable, and preserve `draftQuestion` and `preservedQuestion` verbatim on timeout and error until a subsequent answer succeeds or the user edits/switches scope.
- **FR-12 side-channel isolation & RPC contract:**
  - All side-channel questions route exclusively through `callServerTool("vibe_debrief_get_state", { explainRequest: { mode: "ask", question, scope, timeoutMs: EXPLAIN_DRAWER_TIMEOUT_MS } })` (`EXPLAIN_DRAWER_TIMEOUT_MS = 15000`).
  - **Zero** `ui/message` calls anywhere in `assets/panel.html`.
  - Opening `#explainDrawer` from `#actionExplainThis` or `handoffToExplainDrawer` (Story 15.4 `Ask about this →`) stays instant and zero-RPC (renders scope pill + local deterministic facts immediately; only invokes `vibe_debrief_get_state({ explainRequest })` when a question/starter chip/Retry is submitted, or when `opts.resolveScopeOnOpen === true` for Story 16.3's on-click `ai-reply` quote hydration).
  - Preserve Story 14.4/15.3/15.4's zero-RPC `.file-line-link` clipboard copy contract on every `.file-line-link` inside `#explainScopeBar` and `#explainDrawerAnswers` (copies `<file>:<line>`, shows `"Copied <ref>"` toast, keeps `#explainDrawer` open, emits zero MCP RPCs and zero `.zcode/` writes).
- **Focus management & `Escape` layering:**
  - Opening `#explainDrawer` closes `#curatorDrawer({ restoreFocus: false })` if open (mutually exclusive drawers) and focuses `#explainQuestionInput` so the user can type immediately.
  - `Escape` layering priority in `window` `keydown` (`assets/panel.html:6856-6869`):
    1. `uiState.settingsPopoverOpen` -> close settings popover (`restoreFocus: true`)
    2. `uiState.explainDrawer && uiState.explainDrawer.open` -> `closeExplainDrawer({ restoreFocus: true })`
    3. `uiState.curatorDrawer && uiState.curatorDrawer.open` -> `closeCuratorDrawer({ restoreFocus: true })`
    4. `uiState.activeFocalView !== "overview"` -> `closeFocalStub({ restoreFocus: true })`
  - Pressing `Escape` inside `#explainQuestionInput` or anywhere in `#explainDrawer` or clicking `#btnExplainClose` closes `#explainDrawer` (without closing the underlying focal view), bumps `pendingRequestSeq` to drop any in-flight response, and restores focus to `document.getElementById(triggerId) || triggerEl`.
  - When handed off from `#curatorDrawer` (`Ask about this →`), `handoffToExplainDrawer` resolves the return trigger to the visible outer trigger that opened `#curatorDrawer` (or falls back to `"actionExplainThis"` if none is visible) so `Escape` never tries to focus hidden `#btnCuratorAskAbout`.
- **XSS safety & lightweight DOM harness compatibility:**
  - Escape every dynamic string (`title`, `quote`, `symbol`, `filePath`, `question`, `answerText`, `factsSummary`, `statusNotice`) via `escapeHtml()` before DOM interpolation.
  - Bind dynamic `.file-line-link` chips inside `#explainScopeBar` and `#explainDrawerAnswers` using simple single-class selectors (`container.querySelectorAll(".file-line-link")`) compatible with the lightweight DOM harnesses in `tests/panel-a11y.test.mjs`, `tests/theme-parity.test.mjs`, and `tests/cockpit-e2e.test.mjs`.
  - Keep `assets/panel.html` 100% C1 CSP-safe (`unsafeEval: false`, zero `fetch()`, zero `eval`, zero `new Function`, zero inline `on*=` attributes, zero external links/scripts) and parseable by `node ../scripts/validate.mjs`.

**Never:**
- Never emit `ui/message` from `#explainDrawer` or anywhere in `assets/panel.html` (`FR-12`, `EXPERIENCE.md:79`).
- Never call `fetch()`, `XMLHttpRequest`, `WebSocket`, `eval()`, `new Function`, or `window.zcode` inside `assets/panel.html` (`C1`).
- Never clear the user's question from `#explainQuestionInput` or state on `15,000ms` timeout or offline/RPC error.
- Never show a `Retry` button for the `no-key` state (no-key is an honest zero-AI state where deterministic local facts are already shown — retrying cannot invent an API key; `Retry` appears strictly when `retryable === true`, i.e., `timeout` or transient `error`).
- Never render a slash command, memorized trigger, or banned C3 jargon term (`FR-13`, `C3`).
- Never modify `scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`, `skills/`, `commands/`, or `.zcode-plugin/plugin.json` in Story 16.2 (the engine and MCP `explainRequest` contract already shipped in Story 16.1).
- Never implement Story 16.3's full artifact-class trigger expansion or persisted bounded side-channel history in Story 16.2 (keep Story 16.2 strictly scoped to the `explain-drawer` UI, Day-1 `#actionExplainThis` entry, and Story 15.4 `handoffToExplainDrawer` receiver, while exposing `openExplainDrawer(scopeInput, options)` for Story 16.3).
- Never add `package.json` or external npm dependencies.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Pure reducer: `open` -> `submit` -> `answer` | `createExplainDrawerState()` -> `{ type: "open", scope }` -> `{ type: "submit", question: "Why is this needed?", requestSeq: 1 }` -> `{ type: "resolve-success", requestSeq: 1, explainResult: { ok: true, aiKeyConfigured: true, aiUsed: true, aiFallback: false, timedOut: false, retryable: false, question: "Why is this needed?", answer: { text: "...", factsSummary: "...", anchors: [a1] }, anchors: [a1] } }` | Transitions `idle` -> `loading` (`activeQuestion` & `preservedQuestion` set) -> `answer` (`turns.length === 1`, `draftQuestion === ""`, `preservedQuestion === ""`, `retryable === false`, `statusNotice === ""`, `anchors` preserved) | Empty/whitespace `submit` stays in current non-loading phase with calm hint `"Type a question or pick a starter prompt."` |
| Pure reducer: `loading` -> server `15,000ms` timeout -> `retry` -> `answer` | `submit` `"Why cap retries?"` -> `resolve-success` with `{ ok: true, aiKeyConfigured: true, aiUsed: false, aiFallback: true, timedOut: true, retryable: true, question: "Why cap retries?", statusNotice: "...", answer: { text: "Local facts...", factsSummary: "...", anchors: [a1] }, anchors: [a1] }` -> `{ type: "retry", requestSeq: 2 }` -> `resolve-success` with `aiUsed: true` | On timeout: `phase === "timeout"`, `timedOut === true`, `retryable === true`, **`draftQuestion === "Why cap retries?"` AND `preservedQuestion === "Why cap retries?"`**, deterministic local facts + clickable `a1` anchor surfaced on card; on `retry`: re-enters `loading` with `"Why cap retries?"`; on second resolve: `phase === "answer"`, `retryable === false`, `draftQuestion === ""` | Stale `requestSeq` on late response is ignored without mutating state |
| Pure reducer: `loading` -> client RPC `15,000ms` timeout / offline error -> `retry` | `open` with `localFacts: { summary, anchors: [a1] }` -> `submit` `"Walk me through line by line"` -> `{ type: "resolve-timeout", requestSeq: 1 }` (or `resolve-error`) -> `{ type: "retry", requestSeq: 2 }` | `phase === "timeout"` (or `"error"`), `retryable === true`, **question preserved verbatim** in `draftQuestion` & `preservedQuestion`, fallback card surfaces `localFacts.summary` + clickable `a1` anchor even though RPC never returned a body; `retry` re-submits exact preserved question | Missing `localFacts` still renders clean scoped summary without throwing |
| Pure reducer: `no-key` honesty (`OQ-5`, zero-AI state) | `submit` `"Why is this needed?"` -> `resolve-success` with `{ ok: true, aiKeyConfigured: false, aiUsed: false, aiFallback: false, timedOut: false, retryable: false, statusNotice: "No AI model key is configured — showing local facts from your files.", answer: { text: "...", factsSummary: "...", anchors: [a1] }, anchors: [a1] }` | `phase === "no-key"`, `aiKeyConfigured === false`, `retryable === false`, `statusNotice` plainly states no AI model key is configured, answer card renders deterministic repo facts + clickable `a1` anchor, input clears and remains usable for follow-up local-fact questions | Never shows `Retry` on `no-key` |
| Pure reducer: stale response after `close` or scope switch | `submit` (`seq: 1`) -> `close` (bumps `seq: 2`) -> late `resolve-success` / `resolve-timeout` / `resolve-error` with `requestSeq: 1` | Completely ignored; drawer remains `open: false, phase: "idle"` and turns remain untouched | Never throws or reopens closed drawer |
| Static DOM & ARIA contract | Inspect `assets/panel.html` markup + CSS | `<aside class="explain-drawer" id="explainDrawer" role="complementary" aria-labelledby="explainDrawerTitle">`, badge text `"Private · Never touches main chat"`, starter chips `"Why is this needed?"` and `"Walk me through line by line"`, `#explainScopeBar`, `#explainDrawerThinking`, `#explainDrawerNotice` + `#btnExplainRetry`, `#explainDrawerAnswers`, single-line `<input type="text" id="explainQuestionInput">` + accent `#btnExplainSend`, `#btnExplainClose`; all DESIGN.md CSS tokens used with zero hardcoded hex/rgb/rgba literals | C1/C3 lint (`tests/panel-shell-lint.test.mjs`) and `node ../scripts/validate.mjs` fail on any regression |
| Day-1 `#actionExplainThis` open -> starter chip -> answer -> `.file-line-link` copy -> `Escape` | Click or `Enter`/`Space` on `#actionExplainThis` in DOM harness | Opens `#explainDrawer` (`data-drawer-open="true"`, `style.display === "flex"`, `#focalStubView` stays `"none"`), focuses `#explainQuestionInput`, renders scoped artifact pill + starter chips, zero RPCs on open; clicking `"Why is this needed?"` enters `loading` (thinking indicator visible, send & chips disabled) -> calls `vibe_debrief_get_state({ explainRequest })` -> renders answer card with clickable `.file-line-link` (clicking anchor copies ref with zero RPCs and keeps drawer open); pressing `Escape` hides `#explainDrawer` and restores focus to `#actionExplainThis`; zero `ui/message` frames | Empty Enter submit shows calm hint and keeps focus on `#explainQuestionInput` with zero RPCs |
| Story 15.4 `Ask about this →` handoff into `#explainDrawer` | Open `#curatorDrawer` on symbol/file -> click `#btnCuratorAskAbout` | Closes `#curatorDrawer`, writes `data-explain-handoff` onto `#curatorDrawer`, `#calmFocalStage`, `#actionExplainThis`, and `#explainDrawer`, opens `#explainDrawer` scoped to that exact symbol/file/anchor with clickable `.file-line-link` scope pill, emits **zero** MCP RPCs and **zero** `ui/message` frames on handoff; pressing `Escape` closes `#explainDrawer` and restores focus to the visible outer trigger (never hidden `#btnCuratorAskAbout`) | Missing `anchorRef` falls back to title/file scope pill cleanly |
| `ai-reply` quote scope pill rendering | `openExplainDrawer({ scopeKind: "ai-reply", title: "Recent AI reply", quote: "Use timingSafeEqual in src/auth.mjs:29.", anchorRef: "src/auth.mjs:29", filePath: "src/auth.mjs" })` | `#explainScopeBar` renders escaped `.explain-scope-quote` pill showing bounded quote text AND clickable `.file-line-link` chip for `src/auth.mjs:29` | Oversized quotes (> 180 display chars) truncate cleanly with `…` and `overflow-wrap: anywhere` |
| Client-side `15,000ms` RPC timeout -> question preserved -> `Retry` succeeds | Submit custom question `"Why use exponential backoff?"` while mock MCP never replies -> trigger `15000ms` timeout timer -> click `#btnExplainRetry` when mock MCP now resolves | Timeout sets `data-phase="timeout"`, shows `#explainDrawerNotice` + `#btnExplainRetry`, **`#explainQuestionInput.value === "Why use exponential backoff?"`** stays intact, fallback card surfaces deterministic local facts + clickable `.file-line-link` anchors; clicking `Retry` re-sends exact same question via `vibe_debrief_get_state({ explainRequest })` and resolves to `data-phase="answer"` | Never loses user text across repeated timeouts |
| Real MCP stdio E2E (`tests/cockpit-e2e.test.mjs`) no-key honesty & isolation | Real temp git workspace (`src/backoff.mjs`, `src/retryQueue.mjs`), NO `VIBE_DEBRIEF_OPENAI_KEY` / `OPENAI_API_KEY`, click `#actionExplainThis` or `Ask about this →`, click `"Why is this needed?"` | Calls real `scripts/mcp-server.mjs` `vibe_debrief_get_state({ explainRequest })`, receives `aiKeyConfigured: false` + real disk-verified `src/backoff.mjs:1` anchors, renders honest no-key banner (`"No AI model key is configured — showing local facts from your files."`) + grounded deterministic answer + clickable `.file-line-link` proof, hides `#btnExplainRetry`, writes **zero** files under `.zcode/`, emits **zero** `ui/message` frames | Real `.zcode/` absence / byte-identity preserved |
| Hostile XSS strings & Dual-theme + Reduced Motion | Scope `title`/`quote`, user `question`, and server `answer.text`/`statusNotice` carrying `<img src=x onerror=alert(1)> " & '`; test Dark HUD & Field Desk Light host toggles + `prefers-reduced-motion: reduce` | All strings escaped via `escapeHtml()`, zero unescaped tags/handlers; WCAG AA `>= 4.5:1` text/badge/button/notice contrast and `>= 3.0:1` `:focus-visible` contrast in both themes; open `#explainDrawer` with rendered answers & preserved draft survives live Dark <-> Light host toggles; reduced motion disables `.explain-thinking-dot` animation and all drawer transitions | Never loses draft question or open state on theme toggle |

</intent-contract>

## Code Map

Baseline verified 2026-12-02 on the working tree (HEAD `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`):
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` -> exit `0`; `709` tests across `122` suites (`707` pass, `0` fail, `2` platform-skipped, `0` todo); all 4 version locations synced to `0.4.0`; `bmad-companion`, `vibe-debrief`, and `project-colors` validated.

Files to modify:
- `assets/panel.html`:
  - After Story 15.4 CSS (after `:2283`, before `@media (prefers-reduced-motion: reduce)` at `:2285`) -- add `/* STORY 16.2 — explain-drawer (DESIGN.md) */` CSS strictly using `var(--...)` custom properties (zero hex/rgb/rgba literals):
    - `.explain-drawer` (`background: var(--bg-surface)`, `border: 1px solid var(--border-strong)`, `border-radius: var(--rounded-md)`, `padding: var(--card-padding)`, `box-shadow: var(--shadow-pop)`, `color: var(--text-primary)`, `font-family: var(--font-sans)`, `font-size: 12.5px`, `font-weight: 400`, `line-height: 1.5`, `display: flex`, `flex-direction: column`, `gap: var(--space-3)`, `min-width: 0`, `overflow-wrap: anywhere`)
    - `.explain-drawer-header`, `.explain-drawer-heading`, `.explain-private-badge` (`background: var(--fresh-soft)`, `border: 1px solid var(--fresh-stroke)`, `color: var(--text-primary)`, `border-radius: var(--rounded-full)`, `font-size: 11px`, `font-weight: 600`), `.explain-drawer-title`, `.explain-drawer-close`
    - `.explain-scope-bar` (`background: var(--bg-elevated)`, `border: 1px solid var(--border)`, `border-radius: var(--rounded-sm)`, `padding: var(--space-2) var(--space-3)`), `.explain-scope-label`, `.explain-scope-quote`, `.explain-scope-pill`
    - `.explain-notice` (`.is-no-key`, `.is-timeout` using `var(--stale-soft)` / `var(--stale-stroke)` / `var(--text-primary)`; `.is-error` using `var(--risk-soft)` / `var(--risk-border)` / `var(--text-primary)`), `.explain-notice-text`, `.explain-retry-btn` (`background: var(--accent-soft)`, `border: 1px solid var(--accent-border)`, `color: var(--text-primary)`, `border-radius: var(--rounded-sm)`)
    - `.explain-starter-row`, `.explain-starter-chip` (`background: var(--bg-elevated)`, `border: 1px solid var(--border-strong)`, `color: var(--text-primary)`, `border-radius: var(--rounded-full)`, `:hover` -> `var(--accent-soft)` / `var(--accent-border)`, `:disabled` opacity)
    - `.explain-thinking` (`background: var(--bg-elevated)`, `border: 1px solid var(--border)`, `color: var(--text-secondary)`), `.explain-thinking-dot` (`background: var(--accent)`, `@keyframes explain-thinking-pulse`)
    - `.explain-drawer-answers`, `.explain-empty-hint`, `.explain-answer-card` (`background: var(--bg-card)`, `border: 1px solid var(--border)`, `border-radius: var(--rounded-md)`, `padding: var(--space-3)`), `.explain-answer-head`, `.explain-answer-question`, `.explain-answer-tag`, `.explain-answer-text`, `.explain-answer-facts`, `.explain-answer-anchors`
    - `.explain-input-row`, `.explain-input` (`background: var(--bg-elevated)`, `border: 1px solid var(--border-strong)`, `border-radius: var(--rounded-sm)`, `color: var(--text-primary)`), `.explain-send-btn` (`background: var(--accent)`, `border: 1px solid var(--accent)`, `color: var(--text-on-accent)`, `border-radius: var(--rounded-sm)`)
    - `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }` on `.explain-drawer-close`, `.explain-starter-chip`, `.explain-input`, `.explain-send-btn`, `.explain-retry-btn`.
  - `:2285-2318` `@media (prefers-reduced-motion: reduce)` -- add `.explain-drawer`, `.explain-drawer-close`, `.explain-starter-chip`, `.explain-input`, `.explain-send-btn`, `.explain-retry-btn`, `.explain-thinking`, `.explain-thinking-dot`, `.explain-answer-card`.
  - After `#curatorDrawer` (`:2707`, directly inside `#calmFocalStage`) -- add `<aside class="explain-drawer" id="explainDrawer" role="complementary" aria-labelledby="explainDrawerTitle" data-drawer-open="false" data-phase="idle" style="display: none;" hidden>` with `#explainPrivateBadge` (`"Private · Never touches main chat"`), `#explainDrawerTitle`, `#btnExplainClose`, `#explainScopeBar`, `#explainDrawerNotice` (`#explainDrawerNoticeText` + `#btnExplainRetry`), `#explainStarterRow` (`#explainStarterWhy` `"Why is this needed?"`, `#explainStarterWalkthrough` `"Walk me through line by line"`), `#explainDrawerThinking` (`#explainDrawerThinkingLabel`), `#explainDrawerAnswers`, and `#explainInputRow` (`#explainQuestionInput` + `#btnExplainSend`).
  - `:2720-2755` `uiState` -- add `explainDrawer: createExplainDrawerState()` (plus `explainDrawerTriggerEl: null` kept outside the serializable pure state object so `reduceExplainDrawerState` stays 100% pure/serializable).
  - After Story 15.4 pure builders (around `:4715`, before DOM renderers) -- add `/* STORY 16.2 — Pure Explain-Drawer State Machine & HTML Builders (FR-12, OQ-5) */`:
    - Constants: `EXPLAIN_DRAWER_BADGE_TEXT`, `EXPLAIN_DRAWER_STARTER_CHIPS`, `EXPLAIN_DRAWER_TIMEOUT_MS = 15000`, `EXPLAIN_DRAWER_NO_KEY_NOTICE`, `EXPLAIN_DRAWER_TIMEOUT_NOTICE`, `EXPLAIN_DRAWER_ERROR_NOTICE`.
    - Pure functions: `createExplainDrawerState`, `normalizeExplainDrawerScope`, `buildExplainLocalFacts`, `reduceExplainDrawerState`, `buildExplainScopePillHtml`, `buildExplainDrawerAnswersHtml`.
  - Around `:6500-6645` (`openCuratorDrawer`, `closeCuratorDrawer`, `handoffToExplainDrawer`) -- ensure `openCuratorDrawer` closes `#explainDrawer({ restoreFocus: false })` when open; add `renderExplainDrawer()`, `openExplainDrawer(scopeInput, options)`, `closeExplainDrawer(options)`, `submitExplainDrawerQuestion(rawQuestion)`, `retryExplainDrawerQuestion()`; update `handoffToExplainDrawer(handoffInput, options)` to persist `data-explain-handoff` on `#curatorDrawer`, `#calmFocalStage`, `#actionExplainThis`, and `#explainDrawer` (plus `#focalStubView` if present), resolve the visible outer trigger for focus return, close `#curatorDrawer({ restoreFocus: false })`, and call `openExplainDrawer(handoff, { triggerId: resolvedTriggerId, triggerEl: resolvedTriggerEl })` with zero MCP RPCs and zero `ui/message` frames.
  - `:6647-6807` (`openStudyGuide`, `openChangeInspector`, `openFocalStub`, `closeFocalStub`) -- route `openFocalStub("explain-this", triggerId)` directly to `openExplainDrawer(normalizeExplainDrawerScope(uiState.explainHandoff, currentState), { triggerId: triggerId || "actionExplainThis" })`; close `#explainDrawer({ restoreFocus: false })` when navigating into `#studyGuideView`, `#changeInspectorView`, or `closeFocalStub`.
  - `:6809-6819` (`renderPanelState`) -- if `uiState.explainDrawer && uiState.explainDrawer.open`, keep `#explainDrawer` open and refresh local facts cleanly without clobbering `draftQuestion`, `preservedQuestion`, or active turns.
  - `:6856-6869` (`window` `keydown` `Escape` handler) -- add `else if (uiState.explainDrawer && uiState.explainDrawer.open) { e.preventDefault(); closeExplainDrawer({ restoreFocus: true }); }` right after `uiState.settingsPopoverOpen` and before `uiState.curatorDrawer.open`.
  - After Story 15.4 static control wiring (`:7215`) -- wire `#btnExplainClose` (click + `Enter`/`Space`), `#explainStarterWhy` & `#explainStarterWalkthrough` (click + `Enter`/`Space`), `#explainQuestionInput` (`input` updates `draftQuestion`; `keydown` `Enter` submits, `Escape` stops propagation & closes with focus restore), `#btnExplainSend` (click + `Enter`/`Space`), and `#btnExplainRetry` (click + `Enter`/`Space`).

- `tests/panel-a11y.test.mjs`:
  - `:394` `parseRenderedChildren` -- add `explain-answer-card|explain-scope-quote|explain-scope-anchor|explain-starter-chip|explain-retry-btn` to the class regex so dynamic children inside `#explainScopeBar` and `#explainDrawerAnswers` are indexed cleanly.
  - `:178-962` `createPanelDomEnvironment` -- add optional `explainResolver` / `hangExplainRequests` and timer capture (`scheduledTimers`, `triggerScheduledTimeouts(minMs)`) so tests can drive answer, `no-key`, server `timedOut: true`, client `15,000ms` RPC timeout, offline error, and `Retry` deterministically in `<15ms`; handle `args.explainRequest !== undefined && args.explainRequest !== null` inside `vibe_debrief_get_state`.
  - `:1552-1556` (Story 13.2 test) -- update the 3rd primary action assertion (`#actionExplainThis`) to verify `#explainDrawer` opens (`data-drawer-open="true"`, `style.display === "flex"`, `#focalStubView` stays `"none"`), focuses `#explainQuestionInput`, and `Escape` restores focus to `#actionExplainThis`.
  - `:3643-3657` (Story 15.4 test) -- update `Ask about this →` assertion to verify `#explainDrawer` opens (`data-drawer-open="true"`, `style.display === "flex"`) carrying `data-explain-handoff`, still emitting zero MCP RPCs and zero `ui/message` frames.
  - Add new `describe("Story 16.2 — explain-drawer state machine, timeout/retry, no-key honesty & a11y", ...)` covering:
    1. Pure panel state-machine unit tests (in `vm.createContext`) for `createExplainDrawerState`, `normalizeExplainDrawerScope`, `buildExplainLocalFacts`, `reduceExplainDrawerState`, `buildExplainScopePillHtml`, `buildExplainDrawerAnswersHtml`: `open`, `input`, empty-question rejection, `loading`, `answer`, `no-key`, server `timeout` + question preservation, client `timeout` + local-facts fallback + question preservation, offline `error` + question preservation, `retry` -> `loading` -> `answer`, stale `requestSeq` rejection after `close` or scope change, and XSS escaping.
    2. Static contract test: `role="complementary"`, badge `"Private · Never touches main chat"`, starter chips `"Why is this needed?"` and `"Walk me through line by line"`, single-line `<input type="text">` + `#btnExplainSend`, `#explainDrawerThinking`, `#btnExplainRetry`, reduced-motion guard, zero `ui/message` calls.
    3. DOM integration test: `#actionExplainThis` -> `#explainDrawer` open & focus -> starter chip `loading` (thinking indicator, busy/disabled controls) -> `answer` with clickable `.file-line-link` (zero-RPC copy keeping drawer open) -> `no-key` honest banner (`retryable: false`, retry hidden, deterministic facts + anchors rendered) -> `15,000ms` client timeout (question intact in `#explainQuestionInput.value`, `#btnExplainRetry` visible, deterministic facts + `.file-line-link` surfaced) -> `Retry` succeeds -> `ai-reply` quote pill rendering -> `Escape` restores focus to `#actionExplainThis` (and for `Ask about this →` handoff, restores focus to visible outer trigger).

- `tests/theme-parity.test.mjs`:
  - Add `describe("Story 16.2 — explain-drawer dual-theme token parity", ...)` covering:
    1. Static CSS token assertions for `.explain-drawer`, `.explain-private-badge`, `.explain-scope-bar`, `.explain-input`, `.explain-send-btn`, `.explain-answer-card`, `.explain-notice.is-no-key`/`.is-timeout`/`.is-error`, `.explain-retry-btn`, `.explain-starter-chip`, and `:focus-visible` (`outline: 2px solid var(--accent)`).
    2. Zero hardcoded hex/rgb/rgba literals across Story 16.2 CSS, extracted pure JS builders, and rendered scope/answer HTML.
    3. WCAG AA contrast assertions in both Dark HUD and Field Desk Light (`>= 4.5:1` for primary/secondary text on `bg-surface` & `bg-card`, `text-on-accent` on `accent` Send button, `text-primary` on `fresh-soft` / `stale-soft` / `risk-soft` / `accent-soft` / `bg-elevated`; `>= 3.0:1` for `accent` `:focus-visible` ring vs `bg-surface`, `bg-card`, and `bg-elevated`).
    4. Live Dark <-> Light host theme toggle preservation test: open `#explainDrawer` with rendered answer card, notice, and preserved draft question stays open and intact across theme flips.

- `tests/cockpit-e2e.test.mjs`:
  - `:109` `parseRenderedChildren` -- add `explain-answer-card|explain-scope-quote|explain-scope-anchor|explain-starter-chip|explain-retry-btn`.
  - `:752-754` (Story 13.2 git-less Day-1 E2E) -- update `#actionExplainThis` click assertion to verify `#explainDrawer` opens (`data-drawer-open="true"`, `style.display === "flex"`, badge `"Private · Never touches main chat"`).
  - `:1616-1632` (Story 15.4 E2E) -- update `Ask about this →` assertion to verify `#explainDrawer` opens (`data-drawer-open="true"`, `style.display === "flex"`) with `data-explain-handoff`, still emitting zero MCP RPCs, zero `ui/message`, and zero `.zcode/` writes.
  - Add `describe("Story 16.2 — explain-drawer E2E <-> real MCP server (no-key honesty, anchors & FR-12 isolation)", ...)`:
    - Real temp git workspace (`src/backoff.mjs`, `src/retryQueue.mjs`), `VIBE_DEBRIEF_OPENAI_KEY` & `OPENAI_API_KEY` unset: open `#explainDrawer` from `#actionExplainThis` (or `Ask about this →`), activate `"Why is this needed?"` starter chip, verify real MCP `vibe_debrief_get_state({ explainRequest })` returns honest no-key notice (`"No AI model key is configured — showing local facts from your files."`), grounded deterministic answer, and real clickable `.file-line-link` proof anchor (`src/backoff.mjs:1`), `#btnExplainRetry` stays hidden, `.zcode/` stays completely untouched (zero files written), and `Escape` restores focus to the trigger.

Read-only files (do NOT modify):
- `scripts/debrief-engine.mjs` (Story 16.1 side-channel engine already complete and verified)
- `scripts/mcp-server.mjs` (Story 16.1 isolated `vibe_debrief_get_state({ explainRequest })` fast-path already complete; `TOOLS.length === 10` locked)
- `scripts/hook-runner.mjs`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`
- `tests/panel-shell-lint.test.mjs` (run as-is to verify C1 & C3 compliance), `tests/side-channel.test.mjs` (run as-is to verify FR-12 isolation invariants)
- `skills/`, `commands/`, `.zcode-plugin/plugin.json`

## Tasks & Acceptance

**Execution:**
- [x] `assets/panel.html` (CSS) -- Add `/* STORY 16.2 — explain-drawer (DESIGN.md) */` styles strictly using `var(--...)` custom properties (zero hex/rgb/rgba literals) for `.explain-drawer`, `.explain-private-badge`, `.explain-scope-bar`, `.explain-notice`, `.explain-retry-btn`, `.explain-starter-chip`, `.explain-thinking`, `.explain-thinking-dot`, `.explain-answer-card`, `.explain-input`, `.explain-send-btn`, and `:focus-visible`, and register all animated/interactive drawer selectors in `@media (prefers-reduced-motion: reduce)` -- establishes visual and WCAG AA contrast parity across Dark HUD and Field Desk Light.
- [x] `assets/panel.html` (Markup) -- Mount `<aside class="explain-drawer" id="explainDrawer" role="complementary" aria-labelledby="explainDrawerTitle" ...>` inside `#calmFocalStage` right after `#curatorDrawer`, with `"Private · Never touches main chat"` badge, `#explainScopeBar`, `#explainDrawerNotice` + `#btnExplainRetry`, `"Why is this needed?"` and `"Walk me through line by line"` starter chips, `#explainDrawerThinking`, `#explainDrawerAnswers`, and `#explainQuestionInput` + `#btnExplainSend` -- fulfills all Story 16.2 structural, copy, and ARIA requirements and prepares Epic 17's wide split pane.
- [x] `assets/panel.html` (Pure State Machine & Builders) -- Implement pure, `vm`-extractable functions `createExplainDrawerState`, `normalizeExplainDrawerScope`, `buildExplainLocalFacts`, `reduceExplainDrawerState`, `buildExplainScopePillHtml`, and `buildExplainDrawerAnswersHtml` covering `idle`/`loading`/`answer`/`no-key`/`timeout`/`error`/`retry`/`close` transitions, exact question preservation on timeout/error, stale `requestSeq` dropping, deterministic local-facts fallback, and `escapeHtml()` XSS protection -- makes the drawer state machine deterministically unit-testable.
- [x] `assets/panel.html` (Wiring & Focus Management) -- Wire `openExplainDrawer`, `closeExplainDrawer`, `renderExplainDrawer`, `submitExplainDrawerQuestion`, and `retryExplainDrawerQuestion` over `callServerTool("vibe_debrief_get_state", { explainRequest })` (zero `ui/message`), replace `"explain-this"` `#focalStubView` routing from `#actionExplainThis` and `handoffToExplainDrawer`, preserve zero-RPC `.file-line-link` clipboard copy inside the drawer, and wire `Escape` layering priority with exact trigger focus restore -- delivers interactive end-to-end drawer UX ready for Story 16.3.
- [x] `tests/panel-a11y.test.mjs` -- Extend `parseRenderedChildren` and `createPanelDomEnvironment` (`explainResolver` + deterministic timer trigger), update the 2 former `"explain-this"` `#focalStubView` assertions (`:1552-1556`, `:3643-3657`), and add Story 16.2 unit + static + DOM tests covering every pure state-machine transition (including question preservation), badge copy, starter chips, `role="complementary"`, thinking indicator, `15,000ms` timeout + `Retry` + deterministic facts/anchors, `no-key` honesty, `ai-reply` quote pill, XSS escaping, and `Escape` focus restore -- proves Story 16.2 behavior and accessibility.
- [x] `tests/theme-parity.test.mjs` -- Add Story 16.2 dual-theme parity suite asserting `DESIGN.md` token usage, zero hardcoded color literals in CSS/JS/rendered HTML, WCAG AA contrast floors in Dark HUD and Field Desk Light (including `text-on-accent` on `accent` Send button and `:focus-visible` rings), and live theme-toggle state preservation -- proves dual-theme parity.
- [x] `tests/cockpit-e2e.test.mjs` -- Extend `parseRenderedChildren`, update the 2 former `"explain-this"` `#focalStubView` assertions (`:752-754`, `:1616-1632`), and add a real-MCP Story 16.2 E2E test verifying `#explainDrawer` no-key honesty, disk-verified `.file-line-link` proof anchors, zero `.zcode/` writes, zero `ui/message` emissions, and `Escape` focus restore against `scripts/mcp-server.mjs` -- proves live server integration.

**Acceptance Criteria:**
- Given pure drawer state-machine unit tests extracted from `assets/panel.html`, when `reduceExplainDrawerState` runs through `open` -> `submit` -> `loading` -> `answer`, `no-key`, server `timeout`, client `15,000ms` `timeout`, offline `error`, `retry` -> `answer`, and stale `requestSeq` after `close`, then every transition matches the I/O & Edge-Case Matrix, `draftQuestion` and `preservedQuestion` remain intact on timeout and error, deterministic structural facts + clickable `file-line-link` anchors stay surfaced on timeout/error/no-key, and `Retry` is offered on timeout/error and omitted on `no-key`.
- Given static and dual-theme checks on `assets/panel.html`, when `tests/panel-a11y.test.mjs`, `tests/theme-parity.test.mjs`, and `tests/panel-shell-lint.test.mjs` run, then `#explainDrawer` declares `role="complementary"`, renders `"Private · Never touches main chat"`, renders starter chips `"Why is this needed?"` and `"Walk me through line by line"`, uses `DESIGN.md` CSS custom properties with zero hardcoded hex/rgb/rgba literals, passes WCAG AA contrast (`>= 4.5:1` text/buttons/notices, `>= 3.0:1` focus rings) in both Dark HUD and Field Desk Light, preserves open state across theme toggles, emits zero `ui/message` calls, and passes the C1/C3 jargon lint with zero violations.
- Given DOM and real-MCP E2E tests in `tests/panel-a11y.test.mjs` and `tests/cockpit-e2e.test.mjs`, when a user opens `#explainDrawer` via `#actionExplainThis` or `Ask about this →`, submits a question or starter chip, observes inline thinking -> answer / timeout+Retry / no-key honesty, clicks a `.file-line-link` proof chip, and presses `Escape`, then `.file-line-link` copies with zero RPCs, `Escape` closes only `#explainDrawer` and restores focus to the visible trigger, and zero `.zcode/` writes or `ui/message` frames occur.
- Given the completed changes, when `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` execute, then all exit `0` with zero test failures, zero todo tests, all 4 version locations synced, and inline `<script>` validated cleanly.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

Contracts handed off to Story 16.3 (zero-memorization entry points & bounded history) and Epic 17 (Wide On-Demand Canvas split):

1. **Story 16.3 Entry-Point API (`openExplainDrawer`):**
   ```js
   openExplainDrawer(scopeInput, {
     triggerId?: string,          // DOM element id to restore focus to on Escape / Close
     triggerEl?: object | null,   // fallback element reference for focus restore
     resolveScopeOnOpen?: boolean,// true for Story 16.3's on-click ai-reply quote hydration via mode: "resolve-scope"
     initialQuestion?: string     // optional prefilled draft question
   })
   ```
   - Accepts Story 15.4's `explainHandoff` verbatim (`{ schemaVersion: 1, source, scopeKind, filePath, symbol, anchorRef, cardId, commitHash, title }`), Story 16.3's `ai-reply` quote scope (`{ scopeKind: "ai-reply", quote?, useLastAssistantMessage? }`), file/symbol/node/edge/recent-change target objects, or a `<file>:<line>` string.
   - Always normalizes scope via `normalizeExplainDrawerScope` and caches `buildExplainLocalFacts(scope, currentState)` so timeout/offline fallback works immediately.

2. **Epic 17 Wide Split Compatibility:**
   - `#explainDrawer` (`<aside class="explain-drawer" id="explainDrawer" role="complementary">`) is mounted directly inside `#calmFocalStage` as a sibling to `#changeInspectorView`, `#studyGuideView`, and `#curatorDrawer`, and does not hide `#changeInspectorView` or `#studyGuideView` when opened — allowing Epic 17's `>= 740px` / `>= 960px` wide CSS layout to dock `#explainDrawer` beside `#flowCanvasStage` cleanly with zero DOM restructuring.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"`
- `node scripts/check-version-sync.mjs`
- `node ../scripts/validate.mjs`
