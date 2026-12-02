---
id: 1
type: story
title: "Recommendations name only installed v7 skills in a v7 workspace"
parent: epic-v7-skill-catalog-routing
covers: [R1, R2, R3, R4, R5]
after: []
refined: true
hitl: false
risk: high
---

# Recommendations name only installed v7 skills in a v7 workspace

## Description

Delivers `E01` end to end so every `/bmad-*` command emitted by the companion in a BMAD v7 workspace resolves to an installed v7 skill discovered from `bmod.toml` records and routed through `knowledge.py` when `uv` is available (with a pure-Node fallback otherwise). Eliminates retired v6 command leaks across engine recommendations, model profiles, MCP schemas, hook prompts, panel copy, and skill docs, filters upstream skill-folder git noise, and preserves hyphenated folder paths such as `initiative-bmad-v7` in plain copy.

## Requirements

1. **Dynamic `bmod.toml` catalog and pure-Node TOML parsing** (R1)
   **Given** a workspace and user home with BMAD v7 modules installed in flat or 1-level grouped skills directories (including symlinked skills roots) containing `bmod.toml`, `retired.toml`, and `help/routing.toml`
   **When** the companion discovers installed modules and parses their TOML manifests in pure Node
   **Then** `[table]`, `[a.b]`, `[[a.b]]`, dotted keys, inline tables/arrays, and multi-line strings parse accurately without external dependencies, symlinked roots deduplicate cleanly (project-local precedence over user home), and each discovered module exposes its `code`, `version`, `skills`, `scripts`, `config_defaults`, `config_questions`, `retired` mappings, and `routes` metadata for downstream `E02` checks.

2. **`knowledge.py` routing with cached pure-Node fallback** (R2)
   **Given** a BMAD v7 workspace with `_bmad/scripts/knowledge.py` and installed modules
   **When** the companion resolves v7 skill routing both with `uv` on `PATH` and with `uv` absent (`BMAD_COMPANION_DISABLE_UV=1` or stripped `PATH`) or timing out past `2500ms`
   **Then** `knowledge.py --digest` enriches routing when `uv` is available and caches by `{roots, maxMtime}` so repeat 5s polls add `<= 5ms` overhead, while missing or timed-out `uv` falls back silently to pure-Node `bmod.toml` + `help/routing.toml` routing with zero crashes and 100% valid installed v7 skills.

3. **Zero retired v6 commands and aligned v7 model profiles** (R3)
   **Given** a BMAD v7 workspace (including empty/onboarding, active draft, code-change, review, and live `initiative-bmad-v7` states) and companion surfaces (engine phase summaries, skills catalog, model profile scorer, queue planner/builder defaults, SessionStart context, turn headline, recommendations, MCP tool descriptions, Stop-hook LLM synthesis prompts, panel empty-state/audit copy, and plugin `SKILL.md`)
   **When** recommendations, catalogs, prompts, or `bmad_update_advisor` overrides are generated or evaluated in a v7 workspace
   **Then** zero retired v6 commands (`/bmad-prd`, `/bmad-ux`, `/bmad-architecture`, `/bmad-sprint-planning`, `/bmad-help`, `/bmad-testarch-*`, `/bmad-product-brief`, `/bmad-spec`, `/bmad-create-epics-and-stories`, `/bmad-prfaq`, `/bmad-correct-course`, `/bmad-pm`) appear anywhere, retired suggestions in v7 advisor overrides are remapped via `retired.toml` or rejected before emission, every v7 skill (`bmad-agent-*`, `bmad-tea-*`, `bmad-toolsmith`, `bmad-eval`, `bmad-facilitate`, `bmad-deep-recon`, `bmad-forge-idea`, `bmad`) receives an accurate model profile and valid `providerId/modelId` pairing, and every recommended command names an installed v7 skill with a `SKILL.md`.

4. **Upstream skills-folder git filter and path-safe plain copy** (R4)
   **Given** uncommitted or untracked changes under `.agents/skills/`, `.zcode/skills/`, `.claude/skills/`, or `skills-lock.json`, and plain-language Work text containing hyphenated folder names such as `initiative-bmad-v7` or `bmad-companion` alongside standalone BMAD jargon tokens
   **When** the workspace scanner inspects git status and derives `currentFocus`, `plainTitle`, and `plainSummary` in both the engine and the panel
   **Then** upstream skill-install files are excluded from code/UX change recommendations, standalone jargon tokens are stripped cleanly, and hyphenated path segments such as `initiative-bmad-v7` and `bmad-companion` remain intact verbatim in plain copy.

5. **`OKR-1` release floor, v6 compatibility, and deterministic test gate** (R5)
   **Given** both v7 workspace fixtures (with and without `uv`), a live scan of this repository, and existing `v6-legacy` fixtures (`sprint-status.yaml`, `epics.md`, and legacy advisor overrides)
   **When** `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` executes
   **Then** 100% of v7 recommended commands resolve to an installed `SKILL.md` with 0 retired v6 commands, workspace scans complete in `<= 250ms` p95 (hooks `<= 350ms` p95 without synchronous `uv`), all `v6-legacy` tests pass unchanged, and the full test and version-sync suite exits 0.

## Boundaries

- Must not change: behavior in `v6-legacy` workspaces (`sprint-status.yaml`, `epics.md`, and advisor overrides when no v7 `_bmad/config.toml` or v7 `bmod.toml` workspace is active), the existing 9 `bmad_*` tool names/schemas, `providerId/modelId` pairing, upstream `.agents/skills/` / `.zcode/skills/` / `skills-lock.json` files, zero-npm-dependency constraint, or `assets/panel.html` CSP `unsafeEval: false` and 5s polling guards.
- Out of scope for this story: reading `_bmad/config.toml` `core.active_initiative` or worktree/polyrepo roots (`E02`), separating `built` from `done` (`E03`), and adding `v7Context` UI/script-bridge controls (`E04`).

## References

- parent — `_bmad-output/initiative-bmad-v7/tickets/epic-v7-skill-catalog-routing/epic-v7-skill-catalog-routing.md`, Requirements `R1`–`R5`, Constraints `C1`–`C4`
- prd — `_bmad-output/initiative-bmad-v7/prd-bmad-v7/prd-bmad-v7.md`, Epic map `E01` & `OKR-1`
- architecture — `_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md`, `AD-1`, `AD-7`, `AD-8`, `AD-13`, `AD-16`, `AD-19`

## Notes

- Decision: 2026-12-01 — Both `BMAD_JARGON_STRIP_RE` (`scripts/bmad-engine.mjs`) and `PANEL_BMAD_JARGON_RE` (`assets/panel.html`) carry the `\b` boundary bug; fix both in tandem so browser rendering and engine tests agree.
- Decision: 2026-12-01 — Existing `v6-legacy` tests in `tests/mcp-surface.test.mjs` pass `/bmad-ux` via `bmad_update_advisor` on workspaces without `_bmad/config.toml`; scope strict v7 `retired.toml` remapping/rejection to v7 workspaces so `C5` holds.
- Risk reason (`high`): decides every `/bmad-*` prompt users launch across v7 workspaces. Check beyond criteria: run a live scan of this repository verifying every emitted recommendation resolves to an installed `SKILL.md` under `.zcode/skills/` or `.agents/skills/`.
