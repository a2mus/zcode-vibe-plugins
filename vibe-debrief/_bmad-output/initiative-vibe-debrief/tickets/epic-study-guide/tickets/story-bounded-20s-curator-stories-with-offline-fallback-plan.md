---
title: 'Bounded ~20s curator stories with offline fallback'
type: feature
ticket: 2
story: '15.2'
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
covers: [R2, FR-11, SM-4, RULE-3]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/epic-study-guide.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-study-guide/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - 'scripts/debrief-engine.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/hook-runner.mjs'
  - 'tests/study-guide.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Story 15.1 changes in scripts/debrief-engine.mjs, scripts/live-repo-engine.mjs, scripts/mcp-server.mjs, tests/study-guide.test.mjs, and epic-study-guide/tickets/, plus sibling ../bmad-companion/ edits). Line citations reflect the working tree observed on 2026-12-02; do not revert or disturb uncommitted work.'
  - 'oversized'
deferred:
  - 'study-guide-grid / concept-card UI and reversible Already-know-this mute belong to Story 15.3.'
  - 'curator-drawer UI, opt-in window.speechSynthesis Listen/Stop, Escape focus restore, and artifact trigger coverage belong to Story 15.4.'
  - 'explain-drawer receiving the explainHandoff scope payload belongs to Epic 16; full PRD Done-when acceptance suite (SM-4 check) belongs to Epic 18.'
---

<intent-contract>

## Intent

**Problem:** Story 15.1 added deterministic Study Guide concept cards (`deriveStudyGuide`), and Story 14.3 planted `data-curator-target` tap hooks on the Change Inspector flow canvas, but the engine has no `buildCuratorStory` function to produce a bounded ~20-second 3-beat Museum Audio Guide story (`Why it exists`, `Concept / Technique`, `Connects to`) for any tapped file, symbol, or recent change with guaranteed zero-key deterministic output and graceful fallback when optional AI polish fails (`FR-11`, `SM-4`, `AD-10`).

**Approach:** Add pure deterministic `buildDeterministicCuratorStory` and async `buildCuratorStory` (plus `CURATOR_STORY_LIMITS`) in `scripts/debrief-engine.mjs` deriving grounded 3-beat stories from symbols, comments, git history, the import graph, and `deriveStudyGuide` cards — with optional OpenAI-compatible prose polish gated on `VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY` (short timeout, strict post-validation, clean fallback) — expose an optional `curatorTarget` parameter on `vibe_debrief_get_state` in `scripts/mcp-server.mjs` (preserving the 10-tool contract), and lock length bounds, C3 voice rules, disk-verified anchors, real card cross-links, and unreachable-endpoint fallback in `tests/helpers.mjs` and `tests/study-guide.test.mjs`.

## Boundaries & Constraints

**Always:**
- Derive the complete 3-beat story deterministically first from live disk files, `extractFileSymbols`, `scanImportGraph`, comment extraction, `deriveStudyGuide` cards, and (when `hasGitMarker(safeRoot)` is true) `buildChangeTimeline`; with `VIBE_DEBRIEF_OPENAI_KEY` and `OPENAI_API_KEY` unset, make **zero** network calls (`fetch` never invoked) and set `aiUsed: false`.
- Enforce the SM-4 ~20-second read bound and C3 voice rules on both deterministic and AI-polished stories: `1..2` sentences per beat (`CURATOR_STORY_LIMITS.maxSentencesPerBeat: 2`), `<= 22` words per sentence (`maxWordsPerSentence: 22`), `<= 66` total prose words across the 3 beats (`maxTotalWords: 66`, `estimatedReadSeconds <= 22`), plain active sentences, and zero C3 banned terms (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `FlowDiff`, `ELI5`, `Diff`, persona names) or generic filler (`as discussed in chat`, `various updates`, `placeholder`) outside untouched file/symbol identifiers.
- Verify every emitted anchor (`target.anchor`, every beat's `anchors[]`, every neighbor's `anchor`, and flat `anchors[]`) via `ciVerifyAnchor`: workspace-contained relative forward-slash path, `.zcode/` excluded, and `1 <= line <= actualDiskLineCount`.
- Cross-link Beat 2 (`conceptTechnique.cardId`) strictly to an actual `card.id` present in `deriveStudyGuide`'s `cards[]` (or `null` when no card matches / guide is empty — never fabricate a card ID).
- Gate optional AI polish on `process.env.VIBE_DEBRIEF_OPENAI_KEY || process.env.OPENAI_API_KEY` using the exact `tryOptionalAiDebriefSynthesis` env convention (`VIBE_DEBRIEF_OPENAI_BASE_URL` default `https://api.openai.com/v1`, `VIBE_DEBRIEF_MODEL` default `gemini-2.5-flash`, `AbortSignal.timeout(timeoutMs)` default `3500ms`), restrict AI to polishing beat prose only (never mutating anchors, `cardId`, `neighbors`, or `explainHandoff`), and fall back cleanly to the deterministic story with `aiUsed: false`, `aiFallback: true`, and `aiFallbackReason` on any network error, timeout, non-2xx HTTP status, malformed JSON, or C3/length policy violation — never throwing.
- Keep `buildDeterministicCuratorStory` and `buildCuratorStory` 100% read-only (zero `.zcode/` writes), pure with respect to `stdin`/`stdout`/`process.cwd()`, and zero-git-spawn on git-less workspaces (`hasGitMarker` guard).
- Keep `buildFullPanelState` synchronous and `TOOLS.length === 10` in `scripts/mcp-server.mjs` (AD-6); only compute `curatorStory` inside async `handleToolCall` when `vibe_debrief_get_state` receives `args.curatorTarget`.

**Never:**
- Never add an 11th MCP tool (`tests/helpers.test.mjs:212` and `tests/transports-and-sync.test.mjs:309` lock 10 tools; AD-6 forbids new tools).
- Never modify `assets/panel.html`, `scripts/hook-runner.mjs`, `scripts/anti-rot-engine.mjs`, `scripts/live-repo-engine.mjs`, `skills/`, `commands/`, or `.zcode-plugin/plugin.json` in Story 15.2.
- Never invoke `buildCuratorStory` per turn in `scripts/hook-runner.mjs` or `vibe_debrief_publish`.
- Never let AI-returned text inject unverified anchors, fabricated `cardId`s, banned C3 jargon, or multi-paragraph prose exceeding SM-4 bounds.
- Never add `package.json`, external npm dependencies, or physical top-level `import` fixture lines that violate the zero-dependency guard (`tests/debrief-engine.test.mjs:2835-2867`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Arbitrary fixture file, keys unset | `buildCuratorStory(repo.root, { kind: "file", filePath: "src/backoff.mjs" })` (or string `"src/backoff.mjs"`), `VIBE_DEBRIEF_OPENAI_KEY` & `OPENAI_API_KEY` unset, `globalThis.fetch` throwing spy | `ok: true`, `aiUsed: false`, `aiFallback: false`, 3 beats populated (`whyItExists`, `conceptTechnique`, `connectsTo`), `conceptTechnique.cardId === "concept-retry-backoff"` (exists in `deriveStudyGuide().cards`), `connectsTo.neighbors` links `src/retryQueue.mjs`, all anchors resolve on disk, `lintCuratorStory` returns `[]`, `metrics.withinBound === true`, zero `.zcode/` writes | Zero `fetch` calls |
| Symbol target (with and without `filePath`) | `{ kind: "symbol", symbol: "writeAtomically" }` and `{ kind: "symbol", filePath: "src/backoff.mjs", symbol: "retryWithBackoff" }`, keys unset | Locates declaring file + exact declaration line on disk, populates `target.symbol` and `target.anchor` at declaration line, cross-links matching study-guide card (`concept-atomic-file-rename` / `concept-retry-backoff`), all anchors resolve | Missing symbol degrades to `ok: false`, `reason: "target-not-found"` without throwing |
| Recent-change target & Story 14.3 node/edge target | `{ kind: "recent-change", commitHash: headHash }` and `{ kind: "node", filePath: "src/retryQueue.mjs", anchorRef: "src/retryQueue.mjs:4" }`, keys unset | Resolves primary on-disk file from commit or `anchorRef`, surfaces commit subject in `whyItExists`, populates `connectsTo.neighbors` from import graph, returns `explainHandoff` carrying target scope + `cardId` | Unresolvable commit hash falls back to `filePath` if present, else `ok: false`, no throw |
| File with no matching Study Guide card | Arbitrary file `src/math.mjs` in a repo where `deriveStudyGuide` yields cards for other files or is empty | `ok: true`, all 3 beats populated within SM-4 length bound with resolving disk anchors, `conceptTechnique.cardId === null`, `cardSlug === null`, `cardTitle === null` (never invents a card ID) | No error expected |
| Standalone leaf file (zero local import neighbors) | `src/solo.mjs` with no local imports and no local importers | `beats.connectsTo.neighbors` is `[]`, `beats.connectsTo.text` plainly states standalone status within cap, anchored to `src/solo.mjs:1` (resolves on disk) | No empty/unanchored beat |
| Git-less workspace | Non-git folder with linked source files under `GIT_TRACE` | Zero `git` subprocesses spawned, `ok: true`, 3 beats populated from symbols/comments/imports/study-guide cards, all anchors resolve on disk | No git failure |
| Invalid, missing, `.zcode/`, or escaping target | `""`, `null`, `"../outside.mjs"`, `".zcode/vibe-debrief-state.json"`, `"src/missing.mjs"` | Returns structured payload with `ok: false`, `found: false`, `reason` (`"invalid-target"` / `"out-of-workspace"` / `"target-not-found"`), `anchors: []`, `aiUsed: false`, bounded C3-clean fallback beats; never calls `fetch` | Never throws |
| Keyed stub pointed at unreachable base URL | `VIBE_DEBRIEF_OPENAI_KEY: "test-key"`, `VIBE_DEBRIEF_OPENAI_BASE_URL: "http://127.0.0.1:<closed-port>"`, `timeoutMs: 800` | Attempts AI polish, catches connection failure cleanly, returns identical grounded deterministic 3-beat story with `ok: true`, `aiUsed: false`, `aiFallback: true`, `aiFallbackReason: "network-error"`, all anchors & `cardId` intact | Graceful fallback, no throw |
| Keyed stub returning timeout, HTTP 500, or malformed JSON | Local `node:http` stub delaying beyond `timeoutMs` / returning `500` / returning `"{bad json"` | Aborts or rejects cleanly, returns deterministic 3-beat story with `aiUsed: false`, `aiFallback: true`, `aiFallbackReason` (`"timeout"` / `"http-error"` / `"invalid-response"`) | Graceful fallback, no throw |
| Keyed stub returning C3-banned jargon or over-cap prose | Local `node:http` stub returning 200 JSON containing `"STE-80 Rungs"` or 5 sentences in one beat | Post-validation rejects AI prose, returns deterministic 3-beat story with `aiUsed: false`, `aiFallback: true`, `aiFallbackReason: "policy-rejected"` | Deterministic beats preserved |
| Keyed stub returning valid C3-compliant 3-beat JSON | Local `node:http` stub returning 200 JSON with crisp 1-sentence active beats (attempting to override `cardId` / `anchors` is ignored) | Returns polished beat prose with `aiUsed: true`, `aiFallback: false`, `metrics.withinBound === true`, while preserving exact disk-verified `anchors`, `cardId`, `neighbors`, and `explainHandoff` | Anchors & cross-links immutable |
| MCP stdio `vibe_debrief_get_state` with `curatorTarget` | JSON-RPC `tools/call` `vibe_debrief_get_state` with `{ curatorTarget: { kind: "file", filePath: "src/backoff.mjs" } }`, keys unset | Returns `structuredContent.curatorStory` with 3 bounded beats, resolving anchors, real `cardId` matching `structuredContent.studyGuide.cards`, `aiUsed: false`, zero `.zcode/` writes; `tools/list` still returns `10` tools | Invalid `curatorTarget` returns `ok: false` story without JSON-RPC error |

</intent-contract>

## Code Map

Baseline verified 2026-12-02 on the working tree (HEAD `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`):
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -> exit `0`; `662` tests across `109` suites (`660` pass, `0` fail, `2` skipped win32-only, `0` todo); all 4 version locations synced to `0.4.0`.

Files to modify:
- `scripts/debrief-engine.mjs`:
  - `:13-25` -- already imports `buildChangeTimeline`, `deriveRepoStructure`, `extractFileSymbols`, `resolveWorkspacePath`, `scanImportGraph` from `./live-repo-engine.mjs`.
  - Reusable internal helpers already in file: `applySte100Polish` (`:521`), `classifyFileRole` (`:594`), `hasGitMarker` (`:3893`), `ciReadFileForAnchors` (`:4823`), `ciVerifyAnchor` (`:4869`), `ciFindImportLine` (`:4953`), `ciIsInternalPath` (`:5364`), `sgExtractComments` (`:5731`), `sgBuildLineDeclarations` (`:5781`), `sgFindEnclosingSymbol` (`:5797`), `sgCollectAnchors` (`:5838`), `deriveStudyGuide` (`:6467`).
  - Below `deriveStudyGuide` (`:6755`, before `buildFullPanelState` at `:6757`) -- export `CURATOR_STORY_LIMITS`, `buildDeterministicCuratorStory(workspaceRoot, target, options?)`, and `async buildCuratorStory(workspaceRoot, target, options?)`, plus internal target resolver, Study Guide card matcher, import-graph neighbor collector, SM-4 sentence/word bounder + C3 validator, and optional AI polish (`tryOptionalAiCuratorPolish`) matching `scripts/hook-runner.mjs:92-155` env vars.
- `scripts/mcp-server.mjs`:
  - `:221-241` `TOOLS` entry for `vibe_debrief_get_state` -- add optional `curatorTarget` property (accepting string or object `{ kind, id, filePath, path, symbol, line, anchorRef, commitHash, subject }`) while keeping `TOOLS.length === 10`.
  - `:1-50` imports from `./debrief-engine.mjs` -- add `buildCuratorStory`.
  - `:941-974` `handleToolCall` (`vibe_debrief_get_state` branch) -- when `args.curatorTarget` is present, await `buildCuratorStory(workspaceRoot, args.curatorTarget, { studyGuide: panelState.studyGuide })` and attach `curatorStory` to `panelState` before returning `structuredContent`.
- `tests/helpers.mjs`:
  - Below `assertChangeInspectorAnchorsResolve` (end of file) -- export `lintCuratorStory(story, guide?)` and `assertCuratorStoryAnchorsResolve(root, story, label?)` in this test-free module so both `tests/study-guide.test.mjs` and Epic 18's `tests/vibecompass-acceptance.test.mjs` can import them without double-registering test suites.
- `tests/study-guide.test.mjs`:
  - Append `describe("Story 15.2 — buildCuratorStory: bounded ~20s curator stories with offline fallback", ...)` covering all I/O matrix scenarios (including a local `node:http` stub server and a guaranteed-unreachable closed localhost port for fallback verification) and MCP stdio `vibe_debrief_get_state` with `curatorTarget`.

Read-only files (do NOT modify):
- `scripts/live-repo-engine.mjs` -- all needed git/symbol/import helpers are already exported and imported by `scripts/debrief-engine.mjs`.
- `scripts/hook-runner.mjs` -- reference only (`:92-155` for `tryOptionalAiDebriefSynthesis` env-var convention); must never invoke `buildCuratorStory`.
- `assets/panel.html` -- Story 14.3's `openCuratorDrawerHook` (`:4273-4286`) informs the accepted `curatorTarget` shape; drawer UI lands in Story 15.4.
- `scripts/anti-rot-engine.mjs`, `scripts/check-version-sync.mjs`, `skills/`, `commands/`, `.zcode-plugin/plugin.json`.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/debrief-engine.mjs` -- Export `CURATOR_STORY_LIMITS`, pure synchronous `buildDeterministicCuratorStory(workspaceRoot, target, options?)`, and `async buildCuratorStory(workspaceRoot, target, options?)` implementing target normalization (`file`/`symbol`/`recent-change`/`node`/`edge`), disk-verified anchors via `ciVerifyAnchor`, 3-beat deterministic synthesis (`whyItExists`, `conceptTechnique` cross-linked to real `deriveStudyGuide` card IDs, `connectsTo` via `scanImportGraph`), SM-4 sentence/word caps + C3 voice rules, `spokenText` + `explainHandoff` handoff fields, and optional `VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY` AI polish with short timeout, strict post-validation, and non-throwing fallback -- delivers FR-11, SM-4, AD-10, and the payload contract for Story 15.4 and Epic 18.
- [x] `scripts/mcp-server.mjs` -- Import `buildCuratorStory`, add optional `curatorTarget` to `vibe_debrief_get_state`'s `inputSchema` (preserving `TOOLS.length === 10`), and attach `panelState.curatorStory` in `handleToolCall` only when `args.curatorTarget` is supplied -- exposes curator stories over MCP stdio for Story 15.4's drawer without adding a new tool or making `buildFullPanelState` async.
- [x] `tests/helpers.mjs` -- Export `lintCuratorStory(story, guide?)` (enforcing per-beat sentence cap `<= 2`, `<= 22` words/sentence, `<= 66` total words, `estimatedReadSeconds <= 22`, C3 banned-jargon/filler checks, and real `cardId` membership in `guide.cards`) and `assertCuratorStoryAnchorsResolve(root, story, label?)` -- creates reusable SM-4 and RULE-1 assertions for both Story 15.2 and Epic 18 without double-registering test suites.
- [x] `tests/study-guide.test.mjs` -- Add Story 15.2 unit and MCP stdio integration tests covering every row of the I/O & Edge-Case Matrix (file/symbol/recent-change/node targets with keys unset + `fetch` spy, card cross-link verification + null-card unmatched file, standalone leaf file, git-less `GIT_TRACE` zero-git-spawn check, invalid/escaping/`.zcode/` target non-throw, keyed unreachable base URL fallback, keyed timeout/500/bad-JSON/policy-rejected fallback, keyed valid AI polish preserving grounded anchors and `cardId`, `lintCuratorStory` negative controls, and MCP stdio `vibe_debrief_get_state` with `curatorTarget` verifying 10 tools and zero `.zcode/` writes) -- proves FR-11, SM-4, and AD-10 end-to-end.

**Acceptance Criteria:**
- Given a multi-file fixture git repository with recognizable patterns (e.g., retry/backoff and atomic rename) and `VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY` unset (with `globalThis.fetch` instrumented to throw), when `buildCuratorStory` runs for an arbitrary file, symbol, or recent-change target, then it resolves with `ok: true`, `aiUsed: false`, all three beats (`whyItExists`, `conceptTechnique`, `connectsTo`) within the SM-4 length bound (`<= 2` sentences/beat, `<= 22` words/sentence, `<= 66` total words, `estimatedReadSeconds <= 22`), zero C3 jargon/filler violations, every non-null `conceptTechnique.cardId` matching an actual `id` in `deriveStudyGuide(root).cards`, every emitted `file:line` anchor resolving to an existing file and valid 1-based line on disk, and zero `.zcode/` writes.
- Given `VIBE_DEBRIEF_OPENAI_KEY` set and `VIBE_DEBRIEF_OPENAI_BASE_URL` pointed at an unreachable local port (or a stub returning HTTP 500, timeout, malformed JSON, or C3-violating text), when `buildCuratorStory` runs, then it resolves without throwing to the grounded deterministic 3-beat story with `ok: true`, `aiUsed: false`, `aiFallback: true`, a specific `aiFallbackReason`, intact disk-verified anchors, and intact real `cardId` cross-links.
- Given `VIBE_DEBRIEF_OPENAI_KEY` set and `VIBE_DEBRIEF_OPENAI_BASE_URL` pointed at a local stub returning valid C3-compliant 3-beat JSON, when `buildCuratorStory` runs, then it returns `aiUsed: true`, `aiFallback: false`, polished prose within SM-4 bounds, and unmodified disk-verified `anchors`, `cardId`, and `neighbors`.
- Given a multi-file fixture git repository with keys unset, when `vibe_debrief_get_state` is called over MCP stdio with `curatorTarget`, then `tools/list` still reports exactly `10` tools, `structuredContent.curatorStory` delivers the bounded 3-beat story with resolving on-disk anchors and a real `cardId` present in `structuredContent.studyGuide.cards`, and zero `.zcode/` files are created.
- Given the completed implementation, when `node --test "tests/*.test.mjs"` and `node scripts/check-version-sync.mjs` run, then both exit `0` with zero failures, zero todo tests, and all 4 version locations synced to `0.4.0`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

Frozen `CURATOR_STORY_LIMITS` and story payload contract handed off to Story 15.4 (`curator-drawer`) and Epic 18 (SM-4 check):

```js
export const CURATOR_STORY_LIMITS = Object.freeze({
  maxSentencesPerBeat: 2,
  maxWordsPerSentence: 22,
  maxTotalWords: 66,      // ~20s at 3.0–3.3 words/sec (SM-4)
  maxReadSeconds: 22,
  maxAnchorsPerBeat: 3,
  maxNeighbors: 4,
  aiTimeoutMs: 3500
});
```

Payload fields:
- `schemaVersion: 1`, `ok`, `found`, `reason`, `derivedAt`
- `target: { kind, filePath, symbol, line, anchor, commitHash }`, `title`
- `beats: { whyItExists, conceptTechnique, connectsTo }` — each beat carries `{ id, label, text, sentences, anchors }`; `conceptTechnique` adds `{ cardId, cardSlug, cardTitle, cardCategory }`; `connectsTo` adds `{ neighbors: [{ direction, filePath, label, anchor }] }`
- `anchors` (deduplicated flat list of verified anchors), `spokenText` (joined 3-beat plain text for opt-in `window.speechSynthesis`), `explainHandoff: { scopeKind, filePath, symbol, anchorRef, cardId, title }`
- `metrics: { totalWords, estimatedReadSeconds, sentencesPerBeat, withinBound }`
- `aiUsed`, `aiFallback`, `aiFallbackReason` (`null | "timeout" | "network-error" | "http-error" | "invalid-response" | "policy-rejected"`)

Optional AI polish request sends only compact deterministic context (`title`, `target`, deterministic beat drafts, matched card title, neighbor names) to `${baseUrl}/chat/completions` asking for strict JSON `{ "whyItExists": "...", "conceptTechnique": "...", "connectsTo": "..." }`. Anchors, `cardId`, `neighbors`, and `explainHandoff` always originate from disk/git derivation and are never overwritten by model output.

## Verification

**Commands:**
- `node --test "tests/*.test.mjs"` -- expected: exit `0`, all suites pass including Story 15.2 tests in `tests/study-guide.test.mjs`, zero failures, zero todo tests.
- `node scripts/check-version-sync.mjs` -- expected: exit `0`, all 4 internal version locations synced to `0.4.0`.
- `node --check scripts/debrief-engine.mjs && node --check scripts/mcp-server.mjs` -- expected: exit `0`.

## Auto Run Result

- **Status:** `done`
- **Date:** `2026-12-02`
- **Route:** `oneshot` (`queue`), **Review:** `none` (`pinned`), **Risk:** `medium`
- **Verification:** `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` exited `0` (`672` tests across `110` suites: `670` pass, `2` skipped win32-only, `0` fail, `0` todo; all 4 version locations synced to `0.4.0`).
