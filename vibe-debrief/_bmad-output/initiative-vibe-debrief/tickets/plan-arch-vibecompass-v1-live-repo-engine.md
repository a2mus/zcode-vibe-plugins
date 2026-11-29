---
title: 'Architect VibeCompass Live-Repo Engine & Wave 2 Hooks'
type: architecture
ticket: arch-vibecompass-v1-live-repo-engine
created: '2026-11-29'
status: done
route: oneshot
route_source: queue
review: none
risk: medium
covers: [FR-3, FR-5, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, FR-12, FR-13, FR-14]
context:
  - '_bmad-output/initiative-vibe-debrief/brainstorm-rethink-vibe-debrief-from-scratch/brainstorm-rethink-vibe-debrief-from-scratch.md'
  - '_bmad-output/initiative-vibe-debrief/brainstorm-wave2-anti-rot-engine/.memlog.md'
  - '_bmad-output/planning-artifacts/prd-vibecompass-v1.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-po-vibecompass-v1-requirements.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-ux-vibecompass-v1-calm-hud-canvas.md'
---

# BMAD Queue Task #3 — Architect VibeCompass Live-Repo Engine & Wave 2 Hooks

## Intent

`/bmad-architecture` run: design the **VibeCompass v1** engine architecture from the completed intent doc and Wave 2 anti-rot deep-dive. Covers the four architectural pillars — **live git/file grounding**, **zero stale state**, **auto-derived Project Study Guide**, and **isolated `Explain this` side-channel** — plus the Wave 2 **Anti-Rot Engine** (Tier 0/1 local analyzer, Hook-Window Attribution Ledger, 3-state Provenance, Lit-vs-Fogged Atlas, Proof-First Reuse detection, 1-Click Guardrail Alchemy). Resolves open architecture questions `OQ-3`, `OQ-4`, and `OQ-5`.

Execution policy: oneshot route, no multi-lens LLM review, verify via deterministic repository checks only.

## Architectural Decisions

### AD-1: Evolve the v0.4.0 Codebase, Don't Rebuild (resolves OQ-4)

**Decision:** VibeCompass v1 evolves the shipped v0.4.0 zero-dependency Node ESM + self-contained MCP-App panel architecture in place rather than doing a clean-room rebuild. The four lifecycle hooks (`SessionStart`, `UserPromptSubmit`, `PostToolUse`, `Stop`) and the existing `scripts/debrief-engine.mjs` / `scripts/mcp-server.mjs` / `assets/panel.html` substrate are preserved. New engine modules are additive.

**Rationale:** PRD `A1` confirms reuse of the existing stack. The intent doc specifies product behavior, not stack. Four waves of hardening (v0.3.0–v0.4.0) have already proven the substrate. A clean-room rebuild would discard the battle-tested atomic-state, version-sync, and test-suite foundations.

### AD-2: Two New Engine Modules, Pure-Function Architecture

**Decision:** Two new zero-dependency ESM modules house the new capabilities:
- `scripts/live-repo-engine.mjs` — Live git/file grounding engine (v1 core)
- `scripts/anti-rot-engine.mjs` — Wave 2 Anti-Rot engine (Tier 0/1 local analyzer)

Both modules export pure functions with explicit workspace-root parameters, never touching stdin/stdout. They may be imported by `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, and `scripts/debrief-engine.mjs`.

### AD-3: Three-Tier Latency Architecture (from Wave 2)

**Decision:** Adopt the Wave 2 three-tier split:
- **Tier 0** (<10ms): Git status + blob SHA + Hot Ring cache check — runs on panel open
- **Tier 1** (<35ms): Winnowing clones + call-signature match + reverse-import blast radius + Big-5 AI-guess regex — runs locally on milestones/pull
- **Tier 2** (on-demand): Cheap Flash LLM verifier — runs ONLY when the human clicks Explain Trade-off or Merge Plan

Combined Tier 0+1 deadline: <40ms Hot Ring scan.

### AD-4: Split Volatile Cache from Durable Human Intent

**Decision:** Three state files replace the single `.zcode/vibe-debrief-state.json`:
- `.zcode/vibe-debrief-state.json` — **Durable** (existing): debriefs, lessons, persona prefs, history — survives cache rebuilds
- `.zcode/vibe-debrief-index.json` — **Volatile** (new): Winnowing fingerprints, import adjacency graph, blob-SHA cache — 100% rebuildable, silently rebuilt on corruption
- `.zcode/vibe-debrief-atlas.json` — **Durable** (new): Lit blob SHAs, ratified decisions (`Human-Decided` markers), immune-tolerance pairs (dismissed duplicates), active guardrails

All three use the existing atomic sibling-`.tmp` + `renameSync` with Windows `EPERM`/`EACCES` retry path.

### AD-5: Hook-Window Attribution Ledger (resolves OQ-3)

**Decision:** The PostToolUse hook records a minimal attribution entry `{ relPath, blobSha, timestampMs }` in the volatile index cache. Any file modification on disk whose hash does NOT match a PostToolUse output hash is classified as **Human-Edited** (IDE/terminal). Combined with prompt-to-diff lexical grounding (token overlap) and git-commit forensics, this yields the 3-state provenance taxonomy:
1. **Human-Decided** — direct edit, prompt-anchored, or git-commit confirmed
2. **AI-Proposed / Unconfirmed** — standard AI scaffolding aligned with repo patterns
3. **AI-Guessed Assumption** — unprompted magic value, fallback, or new pattern

### AD-6: Two New MCP Tools (Minimal Surface Expansion)

**Decision:** Add exactly two focused MCP tools:
- `vibe_debrief_atlas_scan` — On-demand Tier 0/1 local scan, returns Lit-vs-Fogged atlas + active regret catches
- `vibe_debrief_guardrail_action` — Ratify/dismiss/save-guardrail/clear-fog action dispatcher

No other tools are added; the existing 8-tool surface (`open`, `get_state`, `publish`, `set_persona`, `toggle_check`, `export_html`, `generate_explainer`, `confirm_lesson`) is preserved.

### AD-7: Live Repo Grounding — Zero AI Chat Required

**Decision:** The Live Change Inspector (`Explain what just changed`) is 100% deterministic — it reads git status, diffs, and file contents directly from disk. The core functions (`getGitStatus`, `getGitDiff`, `getFileBlobSha`, `computeFreshnessLock`) run with zero AI calls, satisfying FR-6 and the "equally valuable for PR reviews, legacy code, unfamiliar repos" requirement.

### AD-8: Auto-Derived Project Study Guide

**Decision:** The Project Study Guide is built from three automated sources:
1. **Static repo signals** — directory structure, package.json dependencies, config files, AGENTS.md rules
2. **Git history signals** — most-edited files, commit message patterns, co-author forensics
3. **Live code signals** — exported symbols, import graphs, JSDoc/comment extraction

These are synthesized into concept cards keyed by technique/pattern and linked to demonstrating lines. Cards refresh lazily (on Study Guide open or file change) — never on every turn.

### AD-9: Isolated `Explain this` Side-Channel

**Decision:** The `Explain this` drawer is a private Q&A surface in the panel that accepts a scoped context (active file, change, or AI reply) and sends a `ui/message` to the agent for a judgment-free explanation. The drawer's question is sent via a focused context window, NOT appended to the main coding thread. The MCP `vibe_debrief_atlas_scan` can enrich the context with Lit-vs-Fogged awareness (gentler explanations for fogged symbols, concise for lit modules).

### AD-10: Model & Cost Routing (resolves OQ-5)

**Decision:**
- **Live Change Inspector / Study Guide derivation:** Deterministic, zero AI cost.
- **Museum Audio Guide curator story:** Optional AI synthesis via `VIBE_DEBRIEF_OPENAI_KEY` (same path as existing Stop-hook AI synthesis), with heuristic fallback using extracted symbols + git-log context.
- **`Explain this` Q&A:** Delegated to the agent's main model via `ui/message`; the panel does NOT run its own LLM.
- **Tier 2 Reuse verification (Flash LLM):** On-demand only, uses cheapest available model discovered via `discoverCheapestEnabledModels`, with zero hot-path tokens.

## Module Contract: `scripts/live-repo-engine.mjs`

### Exports (public API)

```
getGitStatus(workspaceRoot, options?) → { porcelain, files[], branch, ahead, behind }
getGitDiff(workspaceRoot, options?) → { files[], hunks[], stats }
getFileBlobSha(workspaceRoot, relPath) → string | null
readLiveFile(workspaceRoot, relPath) → { content, blobSha, exists }
computeFreshnessLock(workspaceRoot, fileShas) → string
buildChangeTimeline(workspaceRoot, options?) → { commits[], fileTimeline[] }
deriveRepoStructure(workspaceRoot) → { rootDir, dirs[], files[], packages }
extractFileSymbols(workspaceRoot, relPath, options?) → { exports[], imports[], functions[], classes[] }
scanImportGraph(workspaceRoot, options?) → { adjacency, reverseEdges }
detectFileChanges(workspaceRoot, sinceBlobShas) → { changed[], unchanged[], stale[] }
classifyProjectType(workspaceRoot) → { language, framework, buildTool, packageManager }
```

### Internal Helpers

```
runGitCommand(workspaceRoot, args) → string | null
parsePorcelainStatus(raw) → FileEntry[]
parseGitDiffRaw(raw) → DiffEntry[]
tokenizeSourceForSymbols(content, language) → Symbol[]
resolveImportSpecifier(fromFile, specifier) → string | null
```

### Pure-Function Constraint

Every exported function accepts an explicit `workspaceRoot` parameter. No function reads `process.cwd()`, `process.env`, or global state. Shell calls (`child_process.execSync` or `spawnSync`) are the only side effects, and they are scoped to `workspaceRoot` via the `cwd` option.

## Module Contract: `scripts/anti-rot-engine.mjs`

### Tier 0 — Cache & Fast Path (<10ms)

```
loadIndexCache(workspaceRoot) → IndexCache
saveIndexCache(workspaceRoot, cache) → void
getCachedFingerprints(workspaceRoot, blobSha) → Fingerprint[] | null
checkFreshnessGate(workspaceRoot, fileShas) → { fresh: boolean, stale: string[] }
buildHotRing(workspaceRoot, options?) → { files[], scope: 'touched' | '1-hop' | 'partial' }
```

### Tier 1 — Deterministic Analysis (<35ms)

```
normalizeLexicalTokens(source, language) → Token[]
computeWinnowingFingerprints(tokens) → Fingerprint[]
detectReuseAndRegrets(workspaceRoot, hotRing, options?) → RegretCatch[]
computeBlastRadius(workspaceRoot, filePath, importGraph?) → BlastRadius
classifyProvenance(filePath, diffHunks, promptTokens, attributionLedger) → Provenance
detectBigFiveAiGuesses(diffHunks, promptTokens) → AiGuess[]
computeCognitiveUnfamiliarity(filePath, stats) → CognitiveScore
detectShadowDependencyBloat(workspaceRoot) → ShadowDep[]
computeCyclomaticComplexityDelta(diffHunks) → ComplexityDelta
```

### Fog Ledger & Atlas

```
loadAtlasState(workspaceRoot) → AtlasState
saveAtlasState(workspaceRoot, state) → void
updateFogLedger(workspaceRoot, changedFiles, attributionLedger) → AtlasState
autoClearFog(filePath, blobSha) → void
reconcileFogForRebase(workspaceRoot, oldBlobShas, newBlobShas) → AtlasState
computeLitVsFogged(workspaceRoot, atlasState, hotRing) → LitFoggedMap
```

### Guardrail Alchemy

```
synthesizeGuardrailRule(regretCatch) → GuardrailRule
saveGuardrailRule(workspaceRoot, rule, destination) → void
loadActiveGuardrails(workspaceRoot) → GuardrailRule[]
checkGuardrailAnchors(workspaceRoot) → { valid[], brokenAnchor[] }
replayGuardrailsForHotRing(workspaceRoot, hotRing) → GuardrailRule[]
```

### Immune Tolerance

```
hashStructuralPair(funcA, funcB) → string
checkImmuneTolerance(workspaceRoot, pairHash) → boolean
recordImmuneTolerance(workspaceRoot, pairHash, whyNote) → void
```

### Attribution Ledger

```
recordAttribution(workspaceRoot, entry) → void
classifyEdit(workspaceRoot, relPath, blobSha, timestamp) → 'human' | 'ai'
detectHumanOverride(workspaceRoot, relPath, previousAiBlobSha, newBlobSha) → boolean
detectAiReversion(workspaceRoot, relPath, humanBlobSha, newBlobSha) → AiReversion | null
```

## Changes Delivered

### New Files

- `_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md` (this file) — Architecture decision record & module contracts
- `scripts/live-repo-engine.mjs` — Live git/file grounding engine scaffold with core function implementations
- `scripts/anti-rot-engine.mjs` — Wave 2 Anti-Rot engine scaffold with function signatures, Tier 0 cache layer, and structural contracts

### Modified Files

- `scripts/mcp-server.mjs` — Added `vibe_debrief_atlas_scan` and `vibe_debrief_guardrail_action` tool definitions + handler stubs (TOOLS array + handleToolCall)
- `scripts/hook-runner.mjs` — Added PostToolUse attribution ledger entry (records `{ relPath, blobSha, timestampMs }` on Write/Edit)

### Unchanged

- `scripts/debrief-engine.mjs` — Kept pure; imports from new modules are deferred to implementation epics
- `assets/panel.html` — No changes; UI wiring is a separate UX implementation task
- `hooks/hooks.json` — No changes; existing matchers already cover Edit|Write|Bash
- `tests/*.test.mjs` — All 283 tests pass unchanged
- `.zcode-plugin/plugin.json`, `../marketplace.json` — Version remains `0.4.0`

## Verification (executed 2026-11-29)

- `node --check scripts/live-repo-engine.mjs` — exit `0`
- `node --check scripts/anti-rot-engine.mjs` — exit `0`
- `node --check scripts/mcp-server.mjs` — exit `0`
- `node --check scripts/hook-runner.mjs` — exit `0`
- `node --check scripts/debrief-engine.mjs` — exit `0`
- `node --test "tests/*.test.mjs"` — exit `0`, all 283 tests pass
- `node scripts/check-version-sync.mjs` — exit `0`, all 4 version locations synced to `0.4.0`

## Architecture Spine Handoff

The architecture decisions and module contracts in this document enable these downstream implementation epics:

| Epic | Modules Touched | Key ADs |
|------|----------------|---------|
| Epic 8 — Live Repo Grounding | `live-repo-engine.mjs`, `mcp-server.mjs` | AD-2, AD-7 |
| Epic 9 — Zero-Stale-State Freshness Lock | `live-repo-engine.mjs`, `debrief-engine.mjs`, `panel.html` | AD-3, AD-7 |
| Epic 10 — Project Study Guide | `live-repo-engine.mjs`, `debrief-engine.mjs`, `panel.html` | AD-8 |
| Epic 11 — Explain-this Side-Channel | `mcp-server.mjs`, `panel.html` | AD-6, AD-9 |
| Epic 12 — Wave 2 Anti-Rot Tier 0/1 | `anti-rot-engine.mjs`, `mcp-server.mjs` | AD-3, AD-4 |
| Epic 13 — Attribution Ledger + Provenance | `anti-rot-engine.mjs`, `hook-runner.mjs` | AD-5 |
| Epic 14 — Lit-vs-Fogged Atlas | `anti-rot-engine.mjs`, `panel.html` | AD-4 |
| Epic 15 — 1-Click Guardrail Alchemy | `anti-rot-engine.mjs`, `mcp-server.mjs` | AD-6 |

## Notes

- This architecture resolves `OQ-3` (edits outside chat) via the Hook-Window Attribution Ledger (AD-5), `OQ-4` (evolve vs rebuild) via AD-1, and `OQ-5` (model/cost routing) via AD-10.
- `OQ-1` (skill inference) and `OQ-2` (Day-30 retention) remain UX/PM questions; the architecture supplies the `computeCognitiveUnfamiliarity` signal that can feed silent skill inference later.
- The `live-repo-engine.mjs` scaffold includes real implementations of the git-command wrappers since they're needed for deterministic testing of the other modules.
- All new engine functions follow the existing convention: pure with respect to stdio, explicit workspace-root parameters, zero npm dependencies.

## Sources

- **Intent doc:** `brainstorm-rethink-vibe-debrief-from-scratch.md` — §1 Identity, §2 North Star, §4 Must-Have v1 Core, §5 Daily Experience & Rhythm, §6 Resolved Tensions
- **Wave 2 deep-dive:** `brainstorm-wave2-anti-rot-engine/.memlog.md` — 3-Tier architecture, Anti-Annoyance Inversions, Provenance Forensics, Guardrail Alchemy, Failure Mode Defenses
- **PRD:** `prd-vibecompass-v1.md` — FR-1..FR-14, RULE-1..3, C1..C6, OQ-1..OQ-5
- **UX spines:** `ux-vibecompass-v1/DESIGN.md`, `EXPERIENCE.md`
- **Repo policy:** `AGENTS.md` — zero-dependency ESM, CSP-safe panel, atomic writes, version sync