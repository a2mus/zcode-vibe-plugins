---
type: epic
title: Zero-stale-state freshness lock & Visual Freshness Pulse
parent: initiative-vibe-debrief
covers: [FR-5, FR-9, SM-3]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
companions:
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
after: [epic-live-repo-grounding]
refined: true
risk: medium
---

# Zero-stale-state freshness lock & Visual Freshness Pulse

## Description

Builds on Epic 8's unified working-tree blob-SHA semantics (`8.6`) and containment helpers (`8.1`) so every rendered surface carries a git-hash freshness lock and staleness is legible in ~0.5s without words: `computeFreshnessLock`/`detectFileChanges` contract fixes (including the `scripts/mcp-server.mjs:1232` bug that passes `atlasState.litFiles` objects where string SHAs are expected, flagging every lit file changed), freshness fields plumbed through MCP panel state and hooks with zero AI calls, and the `freshness-pulse` panel component per the DESIGN.md token contract (solid `{colors.fresh-stroke}` live vs dashed `0.78`-opacity `{colors.stale-stroke}` + refresh icon, click-to-refresh, degraded rose state). Hands off the freshness payload contract and pulse component to Epics 13, 14 and 17.

## Outcome

A rendered map or overview flips from verified-live to visibly stale within 500ms of an out-of-band disk edit, and no surface ever silently shows state out of sync with disk (FR-5, FR-9, SM-3, RULE-1).

## Requirements

1. **R1 (parent FR-9)**: `computeFreshnessLock` produces an order-stable digest over git HEAD + per-file working-tree SHAs (dead `hash-object --stdin` spawn removed by Epic 8), and `detectFileChanges` callers pass its documented `Record<relPath, string>` contract — `scripts/mcp-server.mjs:1232` extracts string SHAs from `litFiles` entries; `checkFreshnessGate` (`scripts/anti-rot-engine.mjs:122-133`) is either rewired onto the same working-tree semantics or removed as dead code with the decision recorded.
2. **R2 (parent FR-9, FR-6)**: Panel-state payloads (`get_state`/`publish` structuredContent) carry per-surface freshness locks computed with zero AI calls, and the hook lifecycle refreshes or flags locks so divergence since render is visible on the next read — proven by a stdio integration test with no model key configured.
3. **R3 (parent FR-5, SM-3)**: The `freshness-pulse` component flips solid→dashed-dim within `<500ms` of a stale payload signal, encodes state via stroke style + opacity + icon (never color alone — EXPERIENCE.md Accessibility Floor), re-derives on click, shows the rose degraded state naming the unreadable path when git is unavailable (EXPERIENCE.md Flow 2 fallback), carries `role="status"`/`aria-live="polite"`, and renders in both themes from the DESIGN.md tokens.

## Constraints

- **C1, C2, C6 (parent)**: Zero-dependency, self-contained CSP-safe panel (no eval/new Function/inline onclick/external refs); grounding only from live git/files; state changes via the atomic `savePersistedState` path.
- Freshness derivation is deterministic — never gated on a model call (AD-7, A2).

## Done when

1. Freshness unit tests pass: digest changes on any out-of-band edit, stable under key reordering, and a `litFiles`-shaped input no longer reports everything stale through `atlas_scan`.
2. A stdio integration test (transports style) shows: render state → external file edit → next `get_state` reports stale, with `VIBE_DEBRIEF_OPENAI_KEY`/`OPENAI_API_KEY` unset.
3. Theme-parity and panel-a11y style suites assert both pulse states in both themes, non-color encoding, and the aria-live contract; the full gate `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` is green.

## Boundaries

- Belongs to siblings: engine SHA semantics (`epic-live-repo-grounding`), HUD shell hosting the pulse (`epic-calm-hud-day1`), inspector frame binding (`epic-change-inspector`), export parity (`epic-wide-canvas-export`).
- Not in scope: milestone/cold-start rhythm (Epic 13), fog/atlas durability semantics (Epic 10), any Wave-2 Lit-vs-Fogged UI (PRD Deferred scope).

## References

- PRD — `prd-vibecompass-v1.md`, `FR-5`, `FR-9`, `SM-3`, `RULE-1`, `OQ-3`
- architecture — `plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-3`, `AD-7`
- UX — `ux-vibecompass-v1/DESIGN.md` (`freshness-pulse` tokens, Elevation & Depth), `EXPERIENCE.md` (Component Patterns, State Patterns, Flow 2 climax beat)
- code-review findings 2026-11-29 — `scripts/anti-rot-engine.mjs:122` (checkFreshnessGate index-vs-worktree, no caller, litFiles object compare, high), `scripts/live-repo-engine.mjs:215-233`/`:265-281` (batch semantics, high)

## Notes

- Risk reason (`medium`): touches the MCP payload contract consumed by the panel and two engines, but each story has an executable acceptance test and no latency-budget surface changes.
- Decision: 2026-11-29 — Story 1 fixes the contract engine-side first so Story 2's plumbing and Story 3's UI bind to one stable shape; `checkFreshnessGate` keep-or-remove is decided in Story 1 and recorded here (no caller exists today per the review findings).
- Decision (Story 9.1, built 2026-11-30): keep-or-remove resolved as **rewire, not remove** — `checkFreshnessGate` (`scripts/anti-rot-engine.mjs`) now delegates to `detectFileChanges`, so both sides of the gate compare unified working-tree blob SHAs (8.6) through `resolveWorkspacePath` containment (8.1) and the duplicated SHA-comparison loop is gone. Removal was rejected because the Tier 0 contract in `plan-arch-vibecompass-v1-live-repo-engine.md` still names the gate for Epic 12, and rewiring discharges the former `TODO:` test `compares the working-tree SHA source on both sides of the gate` (`tests/anti-rot-engine.test.mjs`) cleanly. Same story: `computeFreshnessLock` folds git `HEAD` + normalized sorted `[relPath, blobSha]` pairs into an order-stable 8-hex digest, and `vibe_debrief_atlas_scan` extracts string SHAs via the new `extractLitBlobShas` before calling `detectFileChanges`, so lit files are no longer all flagged stale.
- Waits on epic-live-repo-grounding because: freshness comparisons are only as correct as the unified working-tree SHA semantics from `8.6` and the containment helper from `8.1`.
- Layer files: `scripts/live-repo-engine.mjs`, `scripts/debrief-engine.mjs`, `scripts/mcp-server.mjs`, `assets/panel.html`, `tests/live-repo-engine.test.mjs`, `tests/transports-and-sync.test.mjs`, `tests/theme-parity.test.mjs`, `tests/panel-a11y.test.mjs`.
