---
type: epic
title: "v7 Skill Catalog, Routing & Recommendation Engine Fixes"
parent: initiative-bmad-v7
covers: [R1]
sources: []
companions: []
after: []
risk: high
refined: false
---

# v7 Skill Catalog, Routing & Recommendation Engine Fixes

## Description

PRD Epic map `E01`, owning parent `R1`. Replaces the retired v6 commands still emitted by the engine, the MCP tool descriptions, the hook synthesis prompts, the panel actions, and the plugin skill text with BMAD v7 skills; discovers installed modules dynamically from their `bmod.toml` records; queries BMAD v7 routing (`knowledge.py`) when `uv` is available, with a pure-Node fallback; keeps `.agents/skills/` and `.zcode/skills/` out of git change triggers; and fixes the path mangling of names such as `initiative-bmad-v7` in plain copy. Taken first because dead v6 prompts and wrong recommendations affect every user immediately. Hands the aligned skill/module catalog to `E02` and the valid v7 command text to `E03` and `E04`.

## Outcome

Users on BMAD v7.0.0–v7.1.0 get `/bmad-*` prompts that launch skills which actually exist, so a clean-session launch or queued task never invokes a retired skill.

## Done when

Target band: `OKR-1` Passable (ship floor; Good/Excellent targets confirmed in finalized PRD).

1. In a v7 workspace fixture and in a live workspace scan, zero retired v6 commands (`/bmad-prd`, `/bmad-ux`, `/bmad-architecture`, `/bmad-sprint-planning`, `/bmad-help`, `/bmad-testarch-*`) are emitted and every recommended command names an installed v7 skill.
2. Recommendations for the live `initiative-bmad-v7` point to the active draft or the next v7 step, with the folder name shown intact.
3. Changes under `.agents/skills/` or `.zcode/skills/` produce no recommendation.
4. `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` stays green with fixture coverage for checks 1–3.

## Boundaries

- Belongs to sibling `E02` (epic-bmad-config-workspace-resolution): reading `_bmad/` config and `core.active_initiative`, worktree and polyrepo roots, and draft-document detection.
- Belongs to sibling `E04` (epic-panel-v7-cockpit-script-bridge): panel controls and the script bridge; this epic changes only command text and labels in `assets/panel.html`.
- Must not change: the existing 9 `bmad_*` tool names and core schemas (additive only); the `providerId/modelId` pairing on every recommendation; behavior in v6 workspaces (`C5`).

## References

- parent — `_bmad-output/initiative-bmad-v7/initiative-bmad-v7.md`, Requirements `R1`, Constraints `C1`–`C5`
- prd — `_bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md`, Epic map `E01`; OKRs `OKR-1`; Shared nouns and seams (Installed Module); Journeys `UJ-1`

## Notes

- Decision: 2026-12-01 — Taken verbatim from the PRD Epic map as the opening epic; the map names it first because dead v6 prompts and wrong recommendations affect every user immediately.
- Decision: 2026-12-01 — Entry 1 is a provisional starter: this epic is thin, so its stories are planned and `covers` assigned when it is refined.
- Assumption: six further command names the runtime emits match no installed v7 skill in this workspace (`/bmad-product-brief`, `/bmad-spec`, `/bmad-create-epics-and-stories`, `/bmad-prfaq`, `/bmad-correct-course`, `/bmad-pm`) and count as retired under the zero-retired rule; the PRD lists only the six named in check 1.
- Risk reason (`high`): entry 1 decides which commands every v7 user is told to run; a wrong catalog ships invalid prompts to everyone. Check beyond its `verify`: a live scan of this repository with every recommended skill resolving to an installed `SKILL.md`.
