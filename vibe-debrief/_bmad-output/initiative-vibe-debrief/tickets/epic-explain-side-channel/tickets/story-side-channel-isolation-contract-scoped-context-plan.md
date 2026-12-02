---
title: 'Side-channel isolation contract & scoped context'
type: feature
ticket: 1
story: '16.1'
created: '2026-12-02'
status: done
baseline_revision: '111f2e297ea73e3a7d57cfbf9b629802507a5c7f'
route: full
route_source: pinned
risk: high
review: none
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
followup_review_recommended: false
covers: [R1, FR-12, C1, C2, C3, C4, C6, OQ-5]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/tickets/tickets.toml'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-calm-hud-day1/epic-calm-hud-day1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/tickets/story-curator-drawer-tap-anywhere-museum-audio-guide-plan.md'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/hook-runner.mjs'
  - 'scripts/live-repo-engine.mjs'
  - 'assets/panel.html'
  - 'tests/helpers.mjs'
  - 'tests/helpers.test.mjs'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/agent-contract-lint.test.mjs'
  - 'tests/study-guide.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Epic 15 Stories 15.1-15.4 changes in assets/panel.html, scripts/debrief-engine.mjs, scripts/live-repo-engine.mjs, scripts/mcp-server.mjs, tests/, and epic-study-guide/tickets/, plus sibling ../bmad-companion/ edits). Line citations reflect the working tree observed on 2026-12-02; do not revert or disturb uncommitted work.'
  - 'Epic 16.md:29 and tickets.toml:9 cite scripts/hook-runner.mjs:258 for persisted lastAssistantMessage; in the current working tree, Stop-hook persistence of lastAssistantMessage lives at scripts/hook-runner.mjs:346,357,467.'
deferred:
  - 'explain-drawer UI markup, DESIGN.md tokens, starter chips, inline thinking indicator, 15,000ms Retry UI, honest no-key banner, Escape focus restore, and dual-theme/a11y/jargon tests belong to Story 16.2.'
  - 'Zero-memorization click entry points across all artifact classes in assets/panel.html (AI reply quote action, symbol chips, flow-canvas nodes, recent-change rows, curator-drawer handoff) and bounded atomic side-channel Q&A history persistence belong to Story 16.3.'
  - 'Wide On-Demand Canvas >= 740px / >= 960px anchored explain-drawer pane belongs to Epic 17.'
  - 'Final cross-epic PRD Done-when check 6 acceptance verification belongs to Epic 18.'
---

<intent-contract>

## Intent

**Problem:** Story 15.4 already hands off a scoped `explainHandoff` payload (`assets/panel.html:4484-4534,6607-6645`) with zero `ui/message` emissions, and `scripts/hook-runner.mjs:357,467` already persists `lastAssistantMessage` on disk while `buildFullPanelState` structurally omits it from routine `vibe_debrief_get_state` responses (`SM-5`). However, there is not yet an executable **FR-12 side-channel isolation contract**, a **scoped-context packer**, an **isolated server-side MCP round-trip route**, or a recorded **Architecture/PO transport decision** resolving the mechanism tension between `AD-9`/`AD-10` (`ui/message` delegation) and `EXPERIENCE.md:79` ("never emits `ui/message` into the main coding AI thread") before `explain-drawer` UI work starts in Story 16.2.

**Approach:** Resolve the OQ-5 / AD-9-vs-EXPERIENCE.md transport unknown decisively in favor of **Candidate (c) — an isolated server-side MCP round trip over `vibe_debrief_get_state({ explainRequest })` paired with server-side gated env-key synthesis and deterministic offline fallback** (preserving `AD-6`'s 10-tool surface, `C1`'s zero-`fetch` CSP panel, and `EXPERIENCE.md:79`'s zero-`ui/message` guarantee). Implement pure, read-only `buildSideChannelScope`, `buildDeterministicSideChannelAnswer`, and async `answerSideChannelQuestion` (with injectable `transport` for stubbed tests and gated `VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY` OpenAI-compatible HTTP synthesis with `15,000ms` timeout and non-throwing deterministic fallback) in `scripts/debrief-engine.mjs`; wire an early isolated fast-path in `scripts/mcp-server.mjs`'s `vibe_debrief_get_state` handler (zero `savePersistedState`, zero `buildFullPanelState` side effects, zero `vibe_debrief_publish` or hook involvement); record the dated Architecture/PO decision note in `_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md`; add reusable main-thread state snapshot & anchor-verification helpers to `tests/helpers.mjs`; and prove FR-12 end-to-end in a new `tests/side-channel.test.mjs` suite (including real `hook-runner.mjs` -> real `mcp-server.mjs` -> local `node:http` stubbed transport round-trip byte-identity checks).

## Boundaries & Constraints

**Always:**
- **Transport decision (resolves `Unknown (recorded on Story 1)` & `OQ-5`):** Use **Candidate (c)** — isolated server-side MCP `tools/call` `vibe_debrief_get_state({ explainRequest })` with server-side gated env-key synthesis (`VIBE_DEBRIEF_OPENAI_KEY` / `OPENAI_API_KEY`, `VIBE_DEBRIEF_OPENAI_BASE_URL` default `https://api.openai.com/v1`, `VIBE_DEBRIEF_MODEL` default `gemini-2.5-flash`, default `timeoutMs: 15000`) and deterministic grounded fallback. Record this dated decision in `_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md` and remove the resolved `Unknown (recorded on Story 1)` line.
  - Why Candidate (a) (`ui/message`) is rejected: ZCode routes `ui/message` into the host main coding thread (firing `UserPromptSubmit`/`Stop` hooks and mutating main-thread state), violating `FR-12`, `EXPERIENCE.md:79`, and Story 15.4's zero-`ui/message` handoff contract (`tests/panel-a11y.test.mjs:3647`, `tests/cockpit-e2e.test.mjs:1621`).
  - Why Candidate (b) (direct panel `fetch()`) is rejected: `assets/panel.html` is a sandboxed CSP iframe (`unsafeEval: false`, `C1`); `tests/panel-shell-lint.test.mjs:43-45` bans `fetch()`, `XMLHttpRequest`, and `WebSocket` in `assets/panel.html`, and the iframe has no access to `process.env` API keys or disk files.
- **Byte-identical main-thread isolation (`FR-12`):** Across a full drawer question -> answer round trip (and `mode: "resolve-scope"`), `.zcode/vibe-debrief-state.json` (plus `.zcode/vibe-debrief-index.json` and `.zcode/vibe-debrief-atlas.json` if present) MUST remain **100% byte-identical** (`Buffer.compare === 0`), and every main-thread field (`lastAssistantMessage`, `lastUserPrompt`, `lastUserPromptAt`, `recentTouchedFiles`, `lastCommandExitZero`, `lastCommandSummary`, `agentPublishedThisTurn`, `turnCount`, `rhythm`, `resumeRecap`, `currentDebrief`, `history`, `confirmedLessons`, `lastSessionAt`, `updatedAt`) MUST be untouched.
- **Zero hook, publish, or `ui/message` observation:**
  - `scripts/hook-runner.mjs` MUST NOT import, reference, or trigger on any side-channel symbol or request.
  - `vibe_debrief_publish` in `scripts/mcp-server.mjs` MUST NOT observe, trigger on, or record any side-channel request.
  - `assets/panel.html` MUST remain free of `ui/message` emissions.
- **Strict scoped-context packing (zero main-thread or unrelated-file bleed):**
  - `buildSideChannelScope` MUST accept Story 15.4's `explainHandoff` payload verbatim (`{ schemaVersion: 1, source, scopeKind, filePath, symbol, anchorRef, cardId, commitHash, title }`) plus `"ai-reply"` (`{ scopeKind: "ai-reply", quote?, useLastAssistantMessage? }`), string path/ref targets, and `kind`/`path`/`file`/`line`/`subject` aliases.
  - Validate every file path via `resolveWorkspacePath` and `!ciIsInternalPath` BEFORE any disk read or git call; reject workspace-escaping or `.zcode/` targets cleanly (`ok: false, reason: "out-of-workspace"`) without throwing or invoking transport.
  - Pack into `scopedContext` **ONLY** the referenced artifact (`artifact`: `title`, `filePath`, `symbol`, `line`, `anchor`, `commitHash`, `subject`, `quote`, `quoteSource`) plus bounded deterministic repo facts strictly for that artifact (`snippet` capped at `<= 40` lines / `<= 2400` chars around the anchor, `symbols` `<= 12`, 1-hop `neighbors` `<= 6`, focused `hunkSummary` `<= 30` lines for that file behind `hasGitMarker`, matching `studyCard` or `null`, and disk-verified `anchors` `<= 8` via `ciVerifyAnchor`).
  - NEVER include `lastUserPrompt`, `history`, `currentDebrief`, `confirmedLessons`, `rhythm`, `resumeRecap`, `recentTouchedFiles`, `turnCount`, `agentPublishedThisTurn`, or unrelated workspace file contents in `scopedContext` or in the transport payload.
- **On-click AI-reply quote sourcing & SM-5 preservation:**
  - Only when `scopeKind === "ai-reply"` is explicitly requested ON CLICK: use bounded transient `scope.quote` (`quoteSource: "transient-context"`) if provided, else read `loadPersistedState(safeRoot).lastAssistantMessage` on disk (`quoteSource: "last-assistant-message"`), bounded to `SIDE_CHANNEL_LIMITS.maxQuoteChars` (`800` chars).
  - Extract and disk-verify only workspace-contained `<file>:<line>` or file path references actually mentioned inside that quote.
  - For every non-`ai-reply` scope (`file`, `symbol`, `node`, `edge`, `recent-change`), NEVER read or embed `lastAssistantMessage` (`quote: null, quoteSource: null`).
  - Routine `vibe_debrief_get_state({})` (no `explainRequest`) MUST continue to omit `lastAssistantMessage`, `lastUserPrompt`, and any side-channel output (`SM-5`).
- **Offline / no-key honesty & resilient fallback (`OQ-5`, `C2`, `C3`):**
  - Always derive the grounded deterministic answer first (`buildDeterministicSideChannelAnswer`), with every emitted anchor disk-verified via `ciVerifyAnchor` and zero C3 banned terms (`csHasC3Violation`).
  - When `options.transport` is not provided and neither `VIBE_DEBRIEF_OPENAI_KEY` nor `OPENAI_API_KEY` is set: make **zero** network calls (`fetch` never called), return `ok: true, isolated: true, aiKeyConfigured: false, aiUsed: false, aiFallback: false, retryable: false`, a plain C3-clean `statusNotice`, grounded `answer`, and disk-verified `anchors`.
  - When a key is set (or `options.transport` is injected): pass ONLY `{ question, scopedContext }` (minimal isolated serialization) to the transport; enforce `timeoutMs` (default `15000ms`, capped at `15000ms`); post-validate model text against C3 jargon rules; keep anchors immutable from disk-verified `scopedContext.facts.anchors`; on timeout, network error, HTTP non-2xx, malformed JSON, or C3 policy rejection, never throw — preserve `question` intact and return deterministic grounded facts + anchors with `ok: true, isolated: true, aiUsed: false, aiFallback: true, aiFallbackReason, timedOut, retryable: true`.
- **MCP surface & pure-module invariants:**
  - Preserve `TOOLS.length === 10` (`AD-6`, locked by `tests/helpers.test.mjs:212`, `tests/transports-and-sync.test.mjs:309`, `tests/study-guide.test.mjs:1134`) and `annotations: { readOnlyHint: true }` on `vibe_debrief_get_state`.
  - Keep `scripts/debrief-engine.mjs` pure with respect to `stdin`/`stdout`/`process.cwd()` and zero-git-spawn on git-less workspaces (`hasGitMarker` guard).
  - Keep `scripts/mcp-server.mjs` `stdout` strictly JSON-RPC 2.0 frames (zero `console.log`).

**Never:**
- Never add an 11th MCP tool (`AD-6`).
- Never emit `ui/message` into the main coding AI thread (`FR-12`, `EXPERIENCE.md:79`).
- Never call `savePersistedState`, `acknowledgeRhythmSignal`, `vibe_debrief_publish`, or `scripts/hook-runner.mjs` during a Story 16.1 side-channel round trip.
- Never embed `lastAssistantMessage`, `lastUserPrompt`, or side-channel Q&A text inside routine `buildFullPanelState` / `vibe_debrief_get_state({})` responses (`SM-5`).
- Never modify `assets/panel.html`, `scripts/hook-runner.mjs`, `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`, `skills/`, `commands/`, or `.zcode-plugin/plugin.json` in Story 16.1 (drawer UI and entry points belong to Stories 16.2 and 16.3).
- Never add `package.json`, external npm dependencies, or top-level external `import` strings in `tests/` (`tests/debrief-engine.test.mjs:2845-2867`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| File-scoped round trip with stubbed `transport` & populated main-thread state | Workspace with `src/backoff.mjs`, `src/retryQueue.mjs`, unrelated `src/unrelatedSecret.mjs` (`SECRET_UNRELATED_FILE_CONTENT`), persisted state carrying `SECRET_MAIN_THREAD_PROMPT`, `SECRET_MAIN_THREAD_ASSISTANT_REPLY`, `agentPublishedThisTurn: true`, `turnCount: 4`, `history`, `confirmedLessons`; call `answerSideChannelQuestion(root, { question: "Why is this needed?", scope: { scopeKind: "file", filePath: "src/backoff.mjs" } }, { transport: spy })` | `spy` receives ONLY `question` + `scopedContext` for `src/backoff.mjs` (bounded snippet, file symbols, 1-hop neighbor `src/retryQueue.mjs`, matching study card, disk-verified anchors); ZERO occurrence of `SECRET_MAIN_THREAD_PROMPT`, `SECRET_MAIN_THREAD_ASSISTANT_REPLY`, `SECRET_UNRELATED_FILE_CONTENT`, `history`, or `confirmedLessons`; result has `ok: true, isolated: true, aiUsed: true, transport: "mcp-server-isolated-get-state"`; `.zcode/vibe-debrief-state.json` is 100% byte-identical before/after | Anchors stay strictly disk-verified even if stub returns extra fake paths |
| Symbol, node/edge (Story 15.4 `explainHandoff`), and recent-change scopes | Story 15.4 handoff `{ schemaVersion: 1, source: "curator-drawer", scopeKind: "symbol" \| "node" \| "edge" \| "recent-change", filePath, symbol, anchorRef, cardId, commitHash, title }` + question | Resolves exact symbol declaration line / anchor / commit hunk (for that file only), packs ONLY that artifact + facts (`quote: null`), returns grounded answer + disk-verified anchors; zero `.zcode/` writes | Unresolvable commit hash falls back to `filePath` if present, else `ok: false, reason: "target-not-found"` |
| AI-reply quote ON CLICK from persisted `lastAssistantMessage` (SM-5 resolution) | Persisted state has `lastAssistantMessage: "Updated retryWithBackoff in src/backoff.mjs:1 to cap retries."` (plus `SECRET_MAIN_THREAD_PROMPT`); routine `buildFullPanelState(root)` runs first, then `answerSideChannelQuestion` runs with `{ mode: "resolve-scope", scope: { scopeKind: "ai-reply" } }` and `{ mode: "ask", question: "Why cap retries?", scope: { scopeKind: "ai-reply" } }` | Routine `buildFullPanelState` contains ZERO `lastAssistantMessage` text (`SM-5`); on-click `resolve-scope` makes zero transport calls and returns bounded quote (`quoteSource: "last-assistant-message"`) + disk-verified anchor `src/backoff.mjs:1`; on-click `ask` sends ONLY the bounded quote + referenced file facts (never `SECRET_MAIN_THREAD_PROMPT` or unrelated files); `.zcode/vibe-debrief-state.json` stays 100% byte-identical | Oversized `lastAssistantMessage` (> `800` chars) is cleanly truncated to `maxQuoteChars` |
| AI-reply quote from transient session context | `{ scopeKind: "ai-reply", quote: "Use timingSafeEqual in src/backoff.mjs:1." }` while persisted `lastAssistantMessage` holds a different `PERSISTED_OTHER_REPLY` | Uses transient `quote` (`quoteSource: "transient-context"`), NEVER reads or embeds `PERSISTED_OTHER_REPLY`, leaves persisted state byte-identical | Empty transient `quote` falls back to persisted `lastAssistantMessage`; if both empty -> `ok: true, scopeFound: false, reason: "no-reply-quote"`, zero transport calls |
| Offline / no-key honesty (`OQ-5`) | `VIBE_DEBRIEF_OPENAI_KEY` and `OPENAI_API_KEY` unset, `globalThis.fetch` instrumented to throw, valid file scope + `"Walk me through line by line"` | `fetch` called `0` times; returns `ok: true, isolated: true, aiKeyConfigured: false, aiUsed: false, aiFallback: false, retryable: false, statusNotice: "No AI model key is configured — showing local facts from your files."`, plain C3-clean deterministic answer + disk-verified `file:line` anchors | Never throws |
| Timeout (`15,000ms` contract), network error, HTTP 500, malformed JSON, C3-jargon rejection | Local `node:http` stub delaying > `timeoutMs` / unreachable port / returning `500` / returning `"{bad"` / returning `{"answer":"Apply STE-80 Rungs Decoder"}` with `VIBE_DEBRIEF_OPENAI_KEY: "test-key"` | Never throws; preserves `result.question === originalQuestion`; returns deterministic grounded answer + disk-verified `file:line` anchors with `ok: true, isolated: true, aiUsed: false, aiFallback: true, retryable: true, timedOut` (`true` on timeout, `false` otherwise) and exact `aiFallbackReason` (`"timeout"` / `"network-error"` / `"http-error"` / `"invalid-response"` / `"policy-rejected"`) | Clean deterministic fallback every time |
| Workspace containment, `.zcode/` rejection, missing target, empty question | `scope: { filePath: "../outside.mjs" }`, `".zcode/vibe-debrief-state.json"`, `"src/missing.mjs"`, or `question: "   "` on `mode: "ask"` | Returns `ok: false, isolated: true, reason` (`"out-of-workspace"` / `"target-not-found"` / `"invalid-scope"` / `"empty-question"`), `anchors: []`, `aiUsed: false`, zero `fetch`/transport calls, zero `.zcode/` writes | Never throws; MCP returns structured result without JSON-RPC error |
| Git-less workspace under `GIT_TRACE` | Temp non-git directory with linked `.mjs` files + `GIT_TRACE` log check | Zero `git` subprocesses spawned (`hasGitMarker` guard), file/symbol/ai-reply scopes resolve cleanly from disk with verified anchors | No git errors |
| Full MCP stdio + real `hook-runner.mjs` + local HTTP stub integration round trip (`FR-12` proof) | Run real `hook-runner.mjs` (`session-start` -> `user-prompt` -> `post-tool` Edit -> `stop`, plus separate `vibe_debrief_publish` turn leaving `agentPublishedThisTurn: true`); snapshot `.zcode/vibe-debrief-state.json` raw bytes + index/atlas bytes + routine `vibe_debrief_get_state({})`; call real `mcp-server.mjs` `tools/list` + `vibe_debrief_get_state({ explainRequest })` (file scope & on-click `ai-reply` scope) pointed at local `node:http` stub | `tools/list` returns `10` tools; HTTP stub receives ONLY scoped artifact + question; MCP returns `{ schemaVersion: 1, isolated: true, explainResult }` with `aiUsed: true` and resolving disk anchors; `.zcode/vibe-debrief-state.json` (and index/atlas) raw bytes are **100% byte-identical** before/after; routine `vibe_debrief_get_state({})` afterwards still contains zero side-channel text and zero `lastAssistantMessage`; subsequent `stop` hook on the `agentPublishedThisTurn: true` workspace preserves the agent-published debrief intact without seeing the drawer question | Non-zero exit or any byte mismatch fails test |
| Epic decision note & static isolation lint | Read `epic-explain-side-channel.md`, `scripts/hook-runner.mjs`, `scripts/mcp-server.mjs`, `assets/panel.html` | `epic-explain-side-channel.md` carries dated Story 16.1 Architecture/PO transport decision (`vibe_debrief_get_state` `explainRequest`, zero `ui/message`, gated env-key + deterministic fallback) and no longer contains `Unknown (recorded on Story 1)`; `scripts/hook-runner.mjs` never references side-channel symbols; `vibe_debrief_publish` never references `explainRequest`; `assets/panel.html` contains zero `ui/message` calls | Any regression fails deterministic test |

</intent-contract>

## Code Map

Baseline verified 2026-12-02 on the working tree (HEAD `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`):
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; `696` tests across `118` suites (`694` pass, `0` fail, `2` skipped win32-only, `0` todo); all 4 version locations synced to `0.4.0`.

Files to modify / create:
- `_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md`:
  - `:56-63` (`## Notes`) -- replace `Unknown (recorded on Story 1)` (`:59`) with a dated `Decision: 2026-12-02 (Architecture/PO, Story 16.1 — Side-channel isolation transport & SM-5 reply-quote sourcing, resolves OQ-5)` entry documenting:
    1. Why Candidate (a) (`ui/message`) and Candidate (b) (panel `fetch()`) are rejected against `FR-12`, `EXPERIENCE.md:79`, and `C1`.
    2. Selection of Candidate (c): isolated server-side MCP round trip over `vibe_debrief_get_state({ explainRequest })` (preserving `AD-6`'s 10-tool surface and `readOnlyHint: true`) + server-side gated env-key synthesis (`VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY`, `15,000ms` timeout, zero-key deterministic offline fallback), superseding the `ui/message` delegation wording in `AD-9`/`AD-10`.
    3. Confirmation of on-click `lastAssistantMessage` quote sourcing (`scripts/hook-runner.mjs:346,357,467`) without ever re-embedding chat text into routine `vibe_debrief_get_state({})` (`SM-5`).
    4. Keep `Unknown (recorded on Story 3)` (`:60`, history retention/cap) untouched for Story 16.3.
- `scripts/debrief-engine.mjs`:
  - Already imports from `./live-repo-engine.mjs` (`:13-25`): `buildChangeTimeline`, `deriveRepoStructure`, `extractFileSymbols`, `getGitPatchHunks`, `resolveWorkspacePath`, `scanImportGraph`.
  - Reusable internal helpers already in file: `loadPersistedState` (`:269`), `hasGitMarker` (`:3911`), `ciReadFileForAnchors` (`:4841`), `ciVerifyAnchor` (`:4887`), `ciIsInternalPath` (`:5382`), `sgExtractComments` (`:5749`), `sgBuildLineDeclarations` (`:5799`), `deriveStudyGuide` (`:6485`), `csHasC3Violation` (`:6887`), `csSanitizeSnippet` (`:6897`), `csParseAnchorRef` (`:6918`), `csFindSymbolLineInLines` (`:6995`), `csResolveSymbolAcrossRepo` (`:7017`), `csPlainRolePhrase` (`:7055`), `csMatchStudyGuideCard` (`:7065`).
  - Between `buildCuratorStory` (`:7871`) and `buildFullPanelState` (`:7873`) -- add `// Story 16.1 — Side-Channel Isolation Contract & Scoped Context (FR-12, OQ-5)` exporting:
    - `SIDE_CHANNEL_TRANSPORT_ID = "mcp-server-isolated-get-state"`
    - `SIDE_CHANNEL_SCOPE_KINDS = Object.freeze(["file", "symbol", "node", "edge", "recent-change", "ai-reply"])`
    - `SIDE_CHANNEL_STARTER_CHIPS = Object.freeze(["Why is this needed?", "Walk me through line by line"])`
    - `SIDE_CHANNEL_LIMITS` (`maxQuestionChars: 600`, `maxQuoteChars: 800`, `maxSnippetLines: 40`, `maxSnippetChars: 2400`, `maxSymbols: 12`, `maxNeighbors: 6`, `maxHunkLines: 30`, `maxAnchors: 8`, `maxAnswerChars: 2000`, `aiTimeoutMs: 15000`)
    - `buildSideChannelScope(workspaceRoot, scopeInput, options = {})` (pure read-only scoped artifact + deterministic facts packer; on-click `lastAssistantMessage` / transient `quote` sourcing exclusively for `scopeKind === "ai-reply"`; zero `.zcode/` writes; zero main-thread bleed)
    - `buildDeterministicSideChannelAnswer(workspaceRoot, request, options = {})` (pure read-only grounded deterministic answer synthesizer for `"ask"` and `"resolve-scope"` modes; C3-clean; disk-verified anchors)
    - `async answerSideChannelQuestion(workspaceRoot, request, options = {})` (orchestrates deterministic grounding + injectable `options.transport` OR gated `VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY` OpenAI-compatible HTTP call with `15,000ms` timeout, C3 post-validation, immutable disk-verified anchors, and non-throwing fallback preserving `question`)
  - Do NOT modify `buildFullPanelState` (`:7873-8029`) so routine state continues to structurally omit `lastAssistantMessage`, `lastUserPrompt`, and all side-channel data (`SM-5`).
- `scripts/mcp-server.mjs`:
  - `:5-28` imports from `./debrief-engine.mjs` -- add `answerSideChannelQuestion`.
  - `:224-266` `TOOLS` entry for `vibe_debrief_get_state` -- add optional `explainRequest` property inside `inputSchema.properties` (accepting `{ mode?: "ask" | "resolve-scope", question?: string, scope?: string | object, timeoutMs?: number }`), keeping `additionalProperties: false`, `annotations: { readOnlyHint: true }`, and `TOOLS.length === 10`.
  - `:974` inside `handleToolCall` (`if (name === "vibe_debrief_open" || name === "vibe_debrief_get_state")`) -- add an early isolated fast-path BEFORE `loadPersistedState`/`savePersistedState`/`acknowledgeRhythmSignal`/`buildFullPanelState`:
    - When `name === "vibe_debrief_get_state" && args.explainRequest !== undefined && args.explainRequest !== null`, await `answerSideChannelQuestion(workspaceRoot, args.explainRequest)` and return `{ content: [{ type: "text", text: explainResult.answer?.text || explainResult.statusNotice || "Side-channel explanation ready." }], structuredContent: { schemaVersion: 1, isolated: true, explainResult } }`.
- `tests/helpers.mjs`:
  - Below `assertCuratorStoryAnchorsResolve` (`:965`) -- export:
    - `MAIN_THREAD_STATE_KEYS` (canonical 14-key list: `lastAssistantMessage`, `lastUserPrompt`, `lastUserPromptAt`, `recentTouchedFiles`, `lastCommandExitZero`, `lastCommandSummary`, `agentPublishedThisTurn`, `turnCount`, `rhythm`, `resumeRecap`, `currentDebrief`, `history`, `confirmedLessons`, `lastSessionAt`)
    - `snapshotMainThreadState(workspaceRoot)` (captures raw `Buffer` bytes of `.zcode/vibe-debrief-state.json`, `.zcode/vibe-debrief-index.json`, `.zcode/vibe-debrief-atlas.json`, sorted `.zcode/` file listing, and canonical JSON slice of `MAIN_THREAD_STATE_KEYS`)
    - `assertMainThreadStateByteIdentical(before, after, label = "main-thread-state", options = {})` (asserts raw file byte equality when `strictStateFileBytes !== false`, index/atlas byte equality, `.zcode/` entry list equality when strict, and canonical `MAIN_THREAD_STATE_KEYS` JSON byte equality — reusable by Story 16.3 and Epic 18!)
    - `assertSideChannelAnchorsResolve(root, result, label = "side-channel")` (asserts every emitted anchor across `result.anchors`, `result.scopedContext.artifact.anchor`, `result.scopedContext.facts.anchors`, and `result.scopedContext.facts.neighbors[].anchor` stays inside `root`, excludes `.zcode/`, and resolves to a real 1-based line on disk)
- `tests/side-channel.test.mjs` (new file, zero external imports — `node:*`, `../scripts/debrief-engine.mjs`, `./helpers.mjs` only):
  - `describe("Story 16.1 — Side-channel transport decision & static isolation boundaries", ...)`
  - `describe("Story 16.1 — buildSideChannelScope & scoped-context leak prevention", ...)`
  - `describe("Story 16.1 — answerSideChannelQuestion offline, timeout, retry & stubbed transport", ...)`
  - `describe("Story 16.1 — FR-12 end-to-end MCP stdio + hook-runner round-trip isolation", ...)`

Read-only files (do NOT modify):
- `assets/panel.html` (Story 15.4 already hands off `explainHandoff` with zero `ui/message`; drawer UI belongs to Story 16.2 and entry points to Story 16.3).
- `scripts/hook-runner.mjs` (inspected & executed in tests; must remain completely unaware of side-channel queries).
- `scripts/live-repo-engine.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`.
- `skills/`, `commands/`, `.zcode-plugin/plugin.json`, `tests/panel-shell-lint.test.mjs`.

## Tasks & Acceptance

**Execution:**
- [ ] `_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md` -- Replace `Unknown (recorded on Story 1)` in `## Notes` with the dated `Decision: 2026-12-02 (Architecture/PO, Story 16.1)` note recording Candidate (c) (`vibe_debrief_get_state({ explainRequest })`, zero `ui/message`, server-side gated env-key synthesis with `15,000ms` timeout and deterministic offline fallback, on-click `lastAssistantMessage` quote sourcing preserving SM-5) -- closes the OQ-5 / AD-9-vs-EXPERIENCE.md unknown before implementation.
- [ ] `scripts/debrief-engine.mjs` -- Export `SIDE_CHANNEL_TRANSPORT_ID`, `SIDE_CHANNEL_SCOPE_KINDS`, `SIDE_CHANNEL_STARTER_CHIPS`, `SIDE_CHANNEL_LIMITS`, `buildSideChannelScope`, `buildDeterministicSideChannelAnswer`, and `async answerSideChannelQuestion` reusing existing workspace-containment (`resolveWorkspacePath`, `ciIsInternalPath`), disk-anchor (`ciReadFileForAnchors`, `ciVerifyAnchor`), symbol/import/git (`extractFileSymbols`, `scanImportGraph`, `getGitPatchHunks`, `buildChangeTimeline`, `hasGitMarker`), Study Guide (`deriveStudyGuide`, `csMatchStudyGuideCard`), and C3-policy (`csHasC3Violation`) helpers -- defines the pure, read-only, zero-bleed side-channel engine contract for Stories 16.2, 16.3, and Epic 18.
- [ ] `scripts/mcp-server.mjs` -- Import `answerSideChannelQuestion`, add optional `explainRequest` schema property to `vibe_debrief_get_state` (preserving `TOOLS.length === 10` and `readOnlyHint: true`), and add the early isolated fast-path in `handleToolCall` returning `{ schemaVersion: 1, isolated: true, explainResult }` with zero `savePersistedState`, zero `acknowledgeRhythmSignal`, and zero `buildFullPanelState` execution -- exposes the isolated transport over MCP stdio.
- [ ] `tests/helpers.mjs` -- Export `MAIN_THREAD_STATE_KEYS`, `snapshotMainThreadState`, `assertMainThreadStateByteIdentical`, and `assertSideChannelAnchorsResolve` in this test-free helper module -- gives Story 16.1, Story 16.3, and Epic 18 a single reusable FR-12 byte-identity and RULE-1 anchor verifier.
- [ ] `tests/side-channel.test.mjs` -- Add unit, static-boundary, and real-process MCP stdio + `hook-runner.mjs` + local `node:http` stubbed-transport integration tests covering every row of the I/O & Edge-Case Matrix (epic decision note presence, zero `ui/message` / hook / publish observation, canary leak-prevention across all 6 scope kinds including Story 15.4 `explainHandoff` and on-click `ai-reply` quote vs SM-5 routine `get_state`, workspace containment, git-less `GIT_TRACE`, zero-key honesty, timeout/500/network/bad-JSON/C3-rejection fallbacks, and byte-identical `.zcode/vibe-debrief-state.json` before/after full MCP round trip) -- proves FR-12 and every Story 16.1 verification clause.

**Acceptance Criteria:**
- Given `_bmad-output/initiative-vibe-debrief/tickets/epic-explain-side-channel/epic-explain-side-channel.md`, when the governance test runs, then it confirms the dated Story 16.1 Architecture/PO decision note recording Candidate (c) (`vibe_debrief_get_state({ explainRequest })`, zero `ui/message`, gated server-side env-key + deterministic fallback, on-click `lastAssistantMessage` quote sourcing) and confirms `Unknown (recorded on Story 1)` has been replaced.
- Given a real git fixture workspace populated by real `scripts/hook-runner.mjs` lifecycle runs (`session-start` -> `user-prompt` with canary prompt -> `post-tool` Edit -> `stop` with canary `lastAssistantMessage`, plus a `vibe_debrief_publish` turn setting `agentPublishedThisTurn: true`), when a full question -> answer round trip executes over real MCP stdio `vibe_debrief_get_state({ explainRequest })` against a local `node:http` stubbed transport (for both a file/symbol/change scope and an explicit on-click `ai-reply` scope), then:
  1. `.zcode/vibe-debrief-state.json` (plus `.zcode/vibe-debrief-index.json` and `.zcode/vibe-debrief-atlas.json` if present) is **100% byte-identical** before and after (`lastAssistantMessage`, `lastUserPrompt`, `agentPublishedThisTurn`, `recentTouchedFiles`, `turnCount`, `rhythm`, `currentDebrief`, `history`, `updatedAt` unchanged).
  2. The stubbed transport's captured request payload contains ONLY the referenced artifact + bounded deterministic facts for that artifact + the drawer's question — zero canary prompt, zero unrelated file contents, zero `history`/`currentDebrief`, and zero `lastAssistantMessage` on non-`ai-reply` scopes.
  3. Routine `vibe_debrief_get_state({})` before and after the round trip still omits `lastAssistantMessage` and contains zero side-channel question/answer text (`SM-5`), while `tools/list` still returns `10` tools (`AD-6`).
  4. A subsequent `stop` hook on the `agentPublishedThisTurn: true` workspace preserves the agent-published debrief without observing the drawer question.
- Given `VIBE_DEBRIEF_OPENAI_KEY` and `OPENAI_API_KEY` unset (with `globalThis.fetch` throwing), when `answerSideChannelQuestion` runs for any valid scope, then `fetch` is invoked `0` times and the function returns `ok: true, isolated: true, aiKeyConfigured: false, aiUsed: false`, a plain C3-clean `statusNotice`, grounded deterministic facts, and disk-verified `file:line` anchors.
- Given a keyed local `node:http` stub simulating timeout, HTTP 500, unreachable port, malformed JSON, or C3-jargon response, when `answerSideChannelQuestion` runs, then it resolves without throwing, preserves `result.question` intact, sets `aiUsed: false, aiFallback: true, retryable: true` (`timedOut: true` on timeout), and still surfaces deterministic facts + disk-verified `file:line` anchors.
- Given static boundary checks across `scripts/hook-runner.mjs`, `scripts/mcp-server.mjs`, and `assets/panel.html`, when the suite runs, then zero hook paths or `vibe_debrief_publish` paths observe `explainRequest` / side-channel symbols and `assets/panel.html` emits zero `ui/message` calls.
- Given the completed implementation, when `node --test "tests/*.test.mjs"`, `node scripts/check-version-sync.mjs`, and `node ../scripts/validate.mjs` run, then all exit `0` with zero failures, zero todo tests, and zero regressions across existing suites.

## Implementation Notes

- **Transport decision recorded:** Updated [epic-explain-side-channel.md](../epic-explain-side-channel.md) `## Notes` with the dated `2026-12-02` Architecture/PO decision selecting Candidate (c) (`vibe_debrief_get_state({ explainRequest })` with server-side gated env-key synthesis and deterministic offline fallback), rejecting Candidate (a) (`ui/message`) and Candidate (b) (panel `fetch()`), confirming on-click `lastAssistantMessage` quote sourcing (`SM-5`), and preserving `Unknown (recorded on Story 3)` for Story 16.3.
- **Files changed / added:**
  - [epic-explain-side-channel.md](../epic-explain-side-channel.md) — recorded Story 16.1 Architecture/PO transport decision and removed `Unknown (recorded on Story 1)`.
  - [debrief-engine.mjs](../../../../scripts/debrief-engine.mjs) — added `SIDE_CHANNEL_TRANSPORT_ID`, `SIDE_CHANNEL_SCOPE_KINDS`, `SIDE_CHANNEL_STARTER_CHIPS`, `SIDE_CHANNEL_LIMITS`, `buildSideChannelScope`, `buildDeterministicSideChannelAnswer`, and `answerSideChannelQuestion`.
  - [mcp-server.mjs](../../../../scripts/mcp-server.mjs) — added optional `explainRequest` schema to `vibe_debrief_get_state` (`TOOLS.length === 10`, `readOnlyHint: true`) and early isolated fast-path returning `{ schemaVersion: 1, isolated: true, explainResult }` with zero state writes.
  - [helpers.mjs](../../../../tests/helpers.mjs) — exported `MAIN_THREAD_STATE_KEYS`, `snapshotMainThreadState`, `assertMainThreadStateByteIdentical`, and `assertSideChannelAnchorsResolve`.
  - [side-channel.test.mjs](../../../../tests/side-channel.test.mjs) — created 13-test suite across 4 describe blocks proving all 10 I/O & Edge-Case Matrix rows (including real `hook-runner.mjs` -> `mcp-server.mjs` -> local `node:http` stubbed-transport round-trip byte identity and `GIT_TRACE` zero-spawn proof).
- **Concurrency surprise & resolution:** `scripts/mcp-server.mjs` dispatches `rl.on("line", async ...)` concurrently, so async HTTP-backed `vibe_debrief_get_state({ explainRequest })` requests can complete after a subsequent synchronous `vibe_debrief_get_state({})` call on the same stdio stream; [side-channel.test.mjs](../../../../tests/side-channel.test.mjs) matches JSON-RPC response frames by `id` (`frames.find((f) => f.id === ...)`) rather than array index.
- **Verification & Matrix Audit:** Verified `node --test "tests/*.test.mjs"` (`709` tests / `122` suites: `707` pass, `0` fail, `2` platform-skipped, `0` todo; `13/13` passing in `tests/side-channel.test.mjs`), `node scripts/check-version-sync.mjs` (4/4 synced to `0.4.0`), and `node ../scripts/validate.mjs` (all 3 plugins validated). Every row of the I/O & Edge-Case Matrix maps to executed, passing assertions.

## Plan Change Log

## Review Triage Log

## Design Notes

Frozen contracts handed off to Story 16.2 (`explain-drawer` UI), Story 16.3 (zero-memorization entry points & bounded history), and Epic 18 (PRD Done-when check 6):

1. **Chosen Transport & Isolation Architecture (Decision resolving `OQ-5` & `AD-9`/`AD-10` vs `EXPERIENCE.md`):**
   - **Panel -> Server RPC:** `callServerTool("vibe_debrief_get_state", { explainRequest })` over MCP `tools/call` (`TOOLS.length === 10`, `readOnlyHint: true`). Zero `ui/message` emissions (`EXPERIENCE.md:79`), zero browser `fetch()`/`XHR`/`WebSocket` (`C1`).
   - **Server Early Fast-Path (`scripts/mcp-server.mjs`):** `vibe_debrief_get_state` detects `args.explainRequest !== undefined && args.explainRequest !== null` before touching persisted state or `buildFullPanelState`, runs `await answerSideChannelQuestion(workspaceRoot, args.explainRequest)`, and returns:
     ```js
     {
       content: [{ type: "text", text: explainResult.answer?.text || explainResult.statusNotice || "Side-channel explanation ready." }],
       structuredContent: {
         schemaVersion: 1,
         isolated: true,
         explainResult
       }
     }
     ```
   - **Server -> Optional Model Transport:** Gated on `process.env.VIBE_DEBRIEF_OPENAI_KEY || process.env.OPENAI_API_KEY` (`VIBE_DEBRIEF_OPENAI_BASE_URL` default `https://api.openai.com/v1`, `VIBE_DEBRIEF_MODEL` default `gemini-2.5-flash`, `AbortSignal.timeout(timeoutMs)` default `15000ms`), sending strictly `{ question, scopedContext }` (never main-thread transcript/prompts/history). Injectable `options.transport` supports deterministic stubbing in unit tests, and local `node:http` stubbing covers full MCP stdio integration tests.

2. **`explainRequest` Input Schema (Compatible with Story 15.4 `explainHandoff`):**
   ```js
   {
     mode?: "ask" | "resolve-scope",   // default "ask"
     question?: string,                // required when mode === "ask", capped at 600 chars
     timeoutMs?: number,               // optional, clamped to 1..15000 (default 15000)
     scope?: string | {
       schemaVersion?: 1,
       source?: string,                // e.g. "curator-drawer" | "flow-canvas" | "code-proof" | "study-guide" | "ai-reply" | "recent-change" | "action-stack"
       scopeKind?: "file" | "symbol" | "node" | "edge" | "recent-change" | "ai-reply",
       kind?: string,                  // alias for scopeKind
       filePath?: string | null,
       path?: string | null,           // alias for filePath
       symbol?: string | null,
       line?: number | null,
       anchorRef?: string | null,      // "<filePath>:<line>"
       cardId?: string | null,
       commitHash?: string | null,
       subject?: string | null,
       title?: string | null,
       quote?: string | null,          // optional transient session quote for scopeKind === "ai-reply"
       useLastAssistantMessage?: boolean
     }
   }
   ```

3. **`scopedContext` & `explainResult` Response Contract (Consumed by Story 16.2 & Story 16.3):**
   ```js
   // explainResult
   {
     schemaVersion: 1,
     ok: boolean,
     isolated: true,
     mode: "ask" | "resolve-scope",
     transport: "mcp-server-isolated-get-state",
     reason: string | null,            // null | "out-of-workspace" | "invalid-scope" | "target-not-found" | "empty-question" | "no-reply-quote"
     scopeFound: boolean,
     question: string,                 // preserved verbatim (trimmed, capped) for Retry UX (Story 16.2)
     starterChips: ["Why is this needed?", "Walk me through line by line"],
     scopedContext: {
       schemaVersion: 1,
       scopeKind: "file" | "symbol" | "node" | "edge" | "recent-change" | "ai-reply",
       artifact: {
         title: string,
         filePath: string | null,
         symbol: string | null,
         line: number | null,
         anchor: { filePath: string, line: number, ref: string, symbol: string | null } | null,
         commitHash: string | null,
         subject: string | null,
         quote: string | null,         // ONLY populated when scopeKind === "ai-reply"
         quoteSource: "transient-context" | "last-assistant-message" | null
       },
       facts: {
         role: string | null,
         snippet: { startLine: number, endLine: number, text: string } | null,
         symbols: string[],            // capped at 12
         neighbors: [{ direction: "imports" | "imported-by", filePath: string, anchor: object }], // capped at 6
         hunkSummary: string | null,   // capped at 30 lines, target file only
         studyCard: { id: string, title: string, summary: string } | null,
         anchors: [{ filePath: string, line: number, ref: string, symbol: string | null }] // capped at 8, all disk-verified
       }
     },
     answer: {
       text: string,                   // plain C3-clean answer (AI-synthesized when aiUsed: true, deterministic facts otherwise)
       factsSummary: string,           // deterministic structural summary (always available even on timeout/no-key)
       anchors: [{ filePath: string, line: number, ref: string, symbol: string | null }]
     },
     anchors: [{ filePath: string, line: number, ref: string, symbol: string | null }],
     aiKeyConfigured: boolean,
     aiUsed: boolean,
     aiFallback: boolean,
     aiFallbackReason: null | "timeout" | "network-error" | "http-error" | "invalid-response" | "policy-rejected",
     timedOut: boolean,
     retryable: boolean,
     statusNotice: string | null,      // e.g. honest no-key notice or timeout/fallback notice (C3-clean)
     derivedAt: string
   }
   ```

4. **Forward Compatibility with Story 16.3 Bounded Side-Channel History (`C6`, `SM-5`):**
   - Story 16.1 is strictly read-only on `.zcode/vibe-debrief-state.json` (100% file-byte identical before/after).
   - `tests/helpers.mjs` exports `MAIN_THREAD_STATE_KEYS`, `snapshotMainThreadState`, and `assertMainThreadStateByteIdentical(before, after, label, { strictStateFileBytes })`. Story 16.1 runs with `strictStateFileBytes: true`; Story 16.3 (when adding a bounded `sideChannelHistory` collection via atomic `savePersistedState` or side-channel store) can pass `strictStateFileBytes: false` to keep asserting that every single field in `MAIN_THREAD_STATE_KEYS` remains 100% byte-identical and absent from routine `vibe_debrief_get_state({})`.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`; all suites pass including `tests/side-channel.test.mjs` (round-trip isolation with stubbed transport proves byte-identical main-thread state and single-artifact scope payload; epic decision note verified; zero hook/publish/`ui/message` observation; zero-key/timeout/retry/error fallbacks green; zero regressions across existing suites).
- `node scripts/check-version-sync.mjs` -- expected: exit `0`, all 4 internal version locations synced to `0.4.0`.
- `node ../scripts/validate.mjs` -- expected: exit `0`, marketplace/plugin JSON valid, all `scripts/*.mjs` pass `node --check`, and inline `<script>` in `assets/panel.html` parses cleanly.

## Auto Run Result

- **Summary:** Implemented Story 16.1 (FR-12 side-channel isolation contract & scoped context) using Candidate (c): an isolated server-side MCP round trip on `vibe_debrief_get_state({ explainRequest })` with read-only single-artifact scoped context packing, on-click `ai-reply` quote sourcing (`SM-5`), server-side gated OpenAI-compatible synthesis (`15,000ms` timeout), C3-clean deterministic fallback, and end-to-end FR-12 byte-identity proofs.
- **Files changed:**
  - [epic-explain-side-channel.md](../epic-explain-side-channel.md) — recorded dated `2026-12-02` Architecture/PO Candidate (c) transport decision and replaced `Unknown (recorded on Story 1)`.
  - [debrief-engine.mjs](../../../../scripts/debrief-engine.mjs) — exported `SIDE_CHANNEL_TRANSPORT_ID`, `SIDE_CHANNEL_SCOPE_KINDS`, `SIDE_CHANNEL_STARTER_CHIPS`, `SIDE_CHANNEL_LIMITS`, `buildSideChannelScope`, `buildDeterministicSideChannelAnswer`, and `answerSideChannelQuestion`.
  - [mcp-server.mjs](../../../../scripts/mcp-server.mjs) — added `explainRequest` schema and isolated fast-path in `vibe_debrief_get_state` (`TOOLS.length === 10`, `readOnlyHint: true`).
  - [helpers.mjs](../../../../tests/helpers.mjs) — exported `MAIN_THREAD_STATE_KEYS`, `snapshotMainThreadState`, `assertMainThreadStateByteIdentical`, and `assertSideChannelAnchorsResolve`.
  - [side-channel.test.mjs](../../../../tests/side-channel.test.mjs) — added 13 tests across 4 describe suites covering every row of the I/O & Edge-Case Matrix.
- **Review:** `none`, no review lenses launched (`route: oneshot`, `review: none`).
- **Verification:** `node --test "tests/*.test.mjs"` (pass), `node scripts/check-version-sync.mjs` (pass), and `node ../scripts/validate.mjs` (pass).
- **Residual risks:** Drawer UI (`explain-drawer` tokens, starter chips, Retry UX, no-key banner, Escape focus restore) and zero-memorization artifact triggers / bounded atomic side-channel history remain scoped to Stories 16.2 and 16.3. Changes remain uncommitted on top of the pre-existing dirty Epic 15 working tree per repository policy.
