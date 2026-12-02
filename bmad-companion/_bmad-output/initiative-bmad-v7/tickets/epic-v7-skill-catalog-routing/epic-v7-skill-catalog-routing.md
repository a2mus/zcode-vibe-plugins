---
type: epic
title: "v7 Skill Catalog, Routing & Recommendation Engine Fixes"
parent: initiative-bmad-v7
covers: [R1]
sources:
  - _bmad-output/initiative-bmad-v7/initiative-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md
companions:
  - _bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md
  - _bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md
after: []
status: done
risk: high
refined: true
---

# v7 Skill Catalog, Routing & Recommendation Engine Fixes

## Description

PRD Epic map `E01`, owning parent `R1`. Replaces the retired v6 commands still emitted by the engine, the MCP tool descriptions, the hook synthesis prompts, the panel actions, and the plugin skill text with BMAD v7 skills; discovers installed modules dynamically from their `bmod.toml` records; queries BMAD v7 routing (`knowledge.py`) when `uv` is available, with a pure-Node fallback; keeps `.agents/skills/` and `.zcode/skills/` out of git change triggers; and fixes the path mangling of names such as `initiative-bmad-v7` in plain copy. Taken first because dead v6 prompts and wrong recommendations affect every user immediately. Hands the aligned skill/module catalog to `E02` and the valid v7 command text to `E03` and `E04`.

## Outcome

Users on BMAD v7.0.0–v7.1.0 get `/bmad-*` prompts that launch skills which actually exist, so a clean-session launch or queued task never invokes a retired skill.

## Requirements

- R1 (parent R1, prd E01, arch-spine AD-19): Discover installed BMAD modules and skills dynamically in pure Node from `bmod.toml`, `retired.toml`, and `help/routing.toml` across project-local and user-home skills roots (flat and 1-level grouped, symlink-deduplicated via `realpathSync`), extending the zero-dependency TOML parser for `[table]`, `[a.b]`, `[[a.b]]`, dotted keys, inline tables/arrays, and multi-line strings while exposing `scripts` and `config_questions` metadata for `E02`; verified by `node --test` fixture checks.
- R2 (parent R1, prd E01, arch-spine AD-19): Query `_bmad/scripts/knowledge.py --digest` when `uv` is on `PATH` (bounded `2500ms` timeout, cached by `{roots, maxMtime}` so repeat 5s polls add `<= 5ms`) and fall back identically to pure-Node `bmod.toml` + `help/routing.toml` routing when `uv` is absent or times out; verified by `node --test` checks run both with and without `uv` on `PATH`.
- R3 (parent R1, prd E01, arch-spine AD-19): Replace all retired v6 skills and commands across `BMAD_PHASES`, `BMAD_SKILLS_CATALOG`, `recommendModelForBmadSkill` profile scoring, `phases` summaries, `buildRecommendations`, `buildSessionStartContext`, `buildTurnHeadline`, `resolveQueueSplitModels`, MCP tool descriptions, `Stop`-hook LLM synthesis prompts, panel copy, and `bmad-companion` skill docs with installed v7 skills (validating/remapping retired v6 suggestions in `v7-configured` / `v7-stale` workspaces against `ModuleCatalog` + `retired.toml`), emitting zero retired v6 commands (`/bmad-prd`, `/bmad-ux`, `/bmad-architecture`, `/bmad-sprint-planning`, `/bmad-help`, `/bmad-testarch-*`, `/bmad-product-brief`, `/bmad-spec`, `/bmad-create-epics-and-stories`, `/bmad-prfaq`, `/bmad-correct-course`, `/bmad-pm`) while preserving `v6-legacy` behavior and `providerId/modelId` pairing; verified by `node --test` v7 fixtures and a live workspace scan.
- R4 (parent R1, prd E01, arch-spine AD-19): Classify `.agents/skills/`, `.zcode/skills/`, `.claude/skills/`, and `skills-lock.json` separately in `runGitInfo` so upstream skill installs do not pollute `modifiedFiles`/`untrackedFiles` or trigger recommendations, and fix `BMAD_JARGON_STRIP_RE` (and `assets/panel.html`'s `PANEL_BMAD_JARGON_RE`) to use start/whitespace/punctuation boundaries instead of `\b` for bare `bmad-*` tokens so hyphenated path segments such as `initiative-bmad-v7` and `bmad-companion` appear unmangled in plain copy; verified by `node --test` git-filter and plain-copy checks.
- R5 (prd OKR-1, arch-spine AD-16, AD-19): Meet the `OKR-1` Passable ship floor in v7 workspaces (100% of recommended commands resolve to an installed `SKILL.md` across skills roots, 0 retired v6 commands emitted, scan `<= 250ms` p95, and `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` 100% green); verified by automated fixture, live-repo scan, and version-sync checks.

## Constraints

- C1 (parent C2, prd INV-2) Pure-Node resilience without `uv`: module discovery, TOML parsing, `routing.toml` routing, and skill validation run in zero-dependency Node 18+ ESM when `uv` or Python is absent.
- C2 (parent C4, prd INV-4) Upstream skill immutability and zero-eval CSP: never modify `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json`; add zero npm dependencies; keep `assets/panel.html` inline under `unsafeEval: false` with 5s polling guards.
- C3 (parent C5, prd INV-5) Full v6 backward compatibility: preserve existing 9 `bmad_*` MCP tool names/schemas, `providerId/modelId` pairing on every recommendation, and existing `v6-legacy` `sprint-status.yaml` / `epics.md` / advisor override behavior.
- C4 (arch-spine AD-7, AD-13) Bounded scan and hook budgets: keep `scanBmadWorkspace` `<= 250ms` p95 and never spawn `uv` synchronously inside deterministic hook hot paths (`<= 350ms` p95).

## Done when

Target band: `OKR-1` Passable (ship floor; Good/Excellent targets confirmed in finalized PRD).

1. In a v7 workspace fixture and in a live workspace scan, zero retired v6 commands (`/bmad-prd`, `/bmad-ux`, `/bmad-architecture`, `/bmad-sprint-planning`, `/bmad-help`, `/bmad-testarch-*`, `/bmad-product-brief`, `/bmad-spec`, `/bmad-create-epics-and-stories`, `/bmad-prfaq`, `/bmad-correct-course`, `/bmad-pm`) are emitted and every recommended command names an installed v7 skill with a `SKILL.md` across skills roots.
2. Pure-Node `bmod.toml` / `retired.toml` / `help/routing.toml` discovery and routing run with zero crashes and identical v7 command validity both with `uv` on `PATH` (`knowledge.py --digest` cached) and with `uv` absent.
3. Recommendations for the live `initiative-bmad-v7` point to the active draft or the next v7 step, with hyphenated paths (`initiative-bmad-v7`, `bmad-companion`) shown intact in plain copy.
4. Changes under `.agents/skills/`, `.zcode/skills/`, `.claude/skills/`, or `skills-lock.json` produce no code/UX recommendation.
5. `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` stays 100% green with fixture coverage for checks 1–4 and scan latency `<= 250ms` p95.

## Boundaries

- Belongs to sibling `E02` (epic-bmad-config-workspace-resolution): reading `_bmad/` config and `core.active_initiative`, worktree and polyrepo roots, stale-script/unanswered-question comparison against `_bmad/` config, and draft-document detection.
- Belongs to sibling `E04` (epic-panel-v7-cockpit-script-bridge): panel controls, `v7Context` UI/MCP surface, and the script bridge; this epic changes only command text, labels, and `PANEL_BMAD_JARGON_RE` in `assets/panel.html`.
- Must not change: the existing 9 `bmad_*` tool names and core schemas (additive only); the `providerId/modelId` pairing on every recommendation; behavior in `v6-legacy` workspaces (`C3` / `INV-5`).

## References

- parent — `_bmad-output/initiative-bmad-v7/initiative-bmad-v7.md`, Requirements `R1`, Constraints `C1`–`C5`
- prd — `_bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md`, Epic map `E01`; OKRs `OKR-1`; Invariants `INV-2`, `INV-4`, `INV-5`; Shared nouns and seams (Installed Module); Journeys `UJ-1`
- architecture — `_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md`, `AD-1`, `AD-7`, `AD-8`, `AD-13`, `AD-16`, `AD-19`

## Notes

- Decision: 2026-12-01 — Taken verbatim from the PRD Epic map as the opening epic; the map names it first because dead v6 prompts and wrong recommendations affect every user immediately.
- Decision: 2026-12-01 — Confirmed all six additional emitted commands (`/bmad-product-brief`, `/bmad-spec`, `/bmad-create-epics-and-stories`, `/bmad-prfaq`, `/bmad-correct-course` in `bmod-method/retired.toml`, plus `/bmad-pm` in `assets/panel.html:5026`) count as retired under the zero-retired v7 rule.
- Decision: 2026-12-01 — Refined Epic 1 without separate `prd-epic`, `ux-epic`, or `arch-epic` runs because `prd-bmad-v7.md` (`E01`, `OKR-1`) and `arch-spine-bmad-v7.md` (`AD-19`) settle product rules, caching, and schemas, and `E01` adds no new UI controls.
- Decision: 2026-12-01 — Kept Story 1.1 as one cohesive end-to-end story covering `R1`–`R5` (`covers = ["R1", "R2", "R3", "R4", "R5"]`) because all five requirements modify the shared scan/recommendation pipeline in `scripts/bmad-engine.mjs` and verify together under `OKR-1`.
- Risk reason (`high`): entry 1 decides which commands every v7 user is told to run; a wrong catalog ships invalid prompts to everyone. Check beyond its `verify`: a live scan of this repository with every recommended skill resolving to an installed `SKILL.md`.
