---
title: 'Story 1.1 — Recommendations name only installed v7 skills in a v7 workspace'
type: feature
ticket: '1'
container: epic-v7-skill-catalog-routing
created: '2026-12-01'
updated: '2026-12-02'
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
context:
  - '{project-root}/_bmad-output/initiative-bmad-v7/arch-spine-bmad-v7/arch-spine-bmad-v7.md'
  - '{project-root}/_bmad/scripts/bmod_utils.py'
warnings: []
deferred: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In a BMAD v7 workspace the companion still emits retired v6 commands (live on this repo: 2 of 5 recommendations are `/bmad-ux` and `/bmad-sprint-planning`; 14 of the 26 static catalog names are dead), deletes folder names such as `initiative-bmad-v7` and `bmad-companion` from plain copy, and recommends code reviews for upstream skill installs.

**Approach:** Discover installed modules in pure Node from `bmod.toml` / `retired.toml` / `help/routing.toml` (mirroring BMAD's own scanner), emit only installed skills in v7 workspaces, add an off-hot-path cached `knowledge.py --digest` enrichment with identical fallback, filter skill-install paths from change triggers, and make the jargon filter path-safe. Workspaces without v7 signals keep today's recommendations, catalog, and command text.

## Boundaries & Constraints

**Always:**
- Zero npm dependencies; `parseTomlBlocks`, `parseFrontmatter`, and `safeReadText` keep their current behavior.
- Without v7 signals (no `_bmad/config.toml`, no discovered module), recommendations, `skillsCatalog`, and phase summaries are unchanged — `/bmad-ux` advisor overrides included.
- `providerId/modelId` pairing on every recommendation; the 9 `bmad_*` tool names and input schemas unchanged; result changes additive.
- Never spawn `uv` inside `scanBmadWorkspace` or a hook hot path; `shell: false` only.
- Never write under `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json`.
- The jargon fix and the skill-install filter apply in every workspace kind.

**Never:**
- Read `_bmad/config.toml` values, `core.active_initiative`, worktree/polyrepo roots, or `workspaceMode` (story 2.1 / E02); separate `built` from `done` (E03); add `v7Context`, catalog UI, or script-bridge controls to the panel (E04). In `assets/panel.html` change only `PANEL_BMAD_JARGON_RE` and command/label text.
- Fix the phantom "1.2 done" story (`bmad-engine.mjs:2011-2036` treats the v7 story file as an orphan plan; E03).
- Change two-word product-name handling (`BMAD Companion`) or README tier lines — follow-ups.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| v7, no `uv` | v7 fixture, `BMAD_COMPANION_DISABLE_UV=1` | Every command names an installed skill; 0 retired | `knowledge.status = "disabled"` |
| v7, `uv` ok | Fake digest listing 40 skills | Emitted commands identical to the no-`uv` run | `status = "enriched"`, `skillDiff = []` |
| v7, `uv` hangs | Injected 50ms timeout | Identical commands, no crash | `status = "timeout"`; no respawn for 60s |
| v7 advisor override | `skill: "/bmad-ux"` | Remapped to `/bmad-agent-ux-designer`; `/bmad-ux` gone from command, title, rationale | Successor not installed → rec dropped |
| v7, nothing installed | `_bmad/config.toml`, no `bmod.toml` | `recommendations: []`, command-free summaries | `smartInsights` install hint |
| Symlinked skill folder | `.zcode/skills/x -> .agents/skills/x` | One entry; first root wins the name | Unreadable or malformed manifest → `problems[]`, scan continues |
| Plain copy | `initiative-bmad-v7`, `bmad-companion`, `scripts/bmad-engine.mjs` | Verbatim; `before bmad-build after` → `before after` | — |
| Skill-install noise | Git-modified `.agents/skills/**`, `skills-lock.json`; untracked `.zcode/skills/**` | Listed in `git.skillInstallChanges` only; no review rec | `src/**` changes unaffected |

</frozen-after-approval>

## Code Map

- `scripts/v7-catalog.mjs` (new sibling module imported and re-exported at `scripts/bmad-engine.mjs:5-12, 38-51`) — owns `parseTomlDocument` (`:262`), `discoverSkillRoots` (`:297`), `discoverModuleCatalog` (`:346`), `V7_SUCCESSORS` (`:477`), `V7_SKILL_PROFILES` (`:491`), `v7ProfileForSkill` (`:503`), `mapToInstalledSkill` (`:510`), `resolveInstalledCommand` (`:523`), `sanitizeV7Text` (`:533`), `buildSynthesisSkillConstraint` (`:540`), `isUpstreamSkillInstallPath` (`:551` — currently matches `.agents/skills`, `.zcode/skills`, `skills-lock.json`; still needs `.claude/skills` per R4), and `refreshKnowledgeDigest` (`:612`).
- `scripts/bmad-engine.mjs:53-86` `BMAD_PHASES`, `:88-413` `BMAD_SKILLS_CATALOG` — static v6 data; kept as the non-v7 source, never emitted in v7.
- `scripts/bmad-engine.mjs:1029` `recommendModelForBmadSkill` — checks `v7ProfileForSkill` before the regex fallback.
- `scripts/bmad-engine.mjs:1364-1404` `runGitInfo` — classifies skill-install paths into `skillInstallChanges` (`:1387-1402`; add `.claude/` directory expansion alongside `.agents` / `.zcode`).
- `scripts/bmad-engine.mjs:1875` `scanBmadWorkspace(workspaceRoot, { homeDir })` — phases & `keySkills` (`:2596-2654`), `install-hint` (`:2733`), `skillsWithPrompts` & `agentsWithModels` (`:2785-2820`), `aiSummaryHeadline` sanitization (`:2856-2860`), return shape with `moduleCatalog` (`:2871`).
- `scripts/bmad-engine.mjs:2905-2919` `buildSessionStartContext` (example `/bmad-code-review` at `:2917` — resolve against installed skills in v7), `:3031-3049` `buildTurnHeadline`, `:3058` `BMAD_JARGON_PATTERN`, `:3355-3618` `buildRecommendations` (`addRec` remap/allowlist `:3373-3384`, `touchedFiles` filter `:3513`), `:4339-4353` `resolveQueueSplitModels` (still passes `"bmad-architecture"` at `:4342` — switch to `"bmad-agent-architect"`).
- `scripts/hook-runner.mjs:106-113` synthesis system prompt (`/bmad-code-review` example + `buildSynthesisSkillConstraint(scan)`).
- `scripts/mcp-server.mjs:156-159` `bmad_update_advisor` schema examples; `:550-556` `bmad_get_state` fire-and-forget `refreshKnowledgeDigest`; `:603-639` `bmad_recommend_next`.
- `assets/panel.html:2038-2039` `PANEL_BMAD_JARGON_RE`; `:2311-2313, 2759-2760, 3529, 5066, 5189` story/artifact `/bmad-review` and `/bmad-build-auto` strings (guard with `installedSkills` in partial v7 workspaces); `:5130` empty state (`/bmad-agent-po` when `moduleCatalog.isV7`).
- `skills/bmad-companion/SKILL.md:12-18` (replaced `/bmad-ux` with `/bmad-agent-ux-designer` + `skillsCatalog` rule).
- Upstream to mirror: `_bmad/scripts/bmod_utils.py:616-690` (scan), `config_utils.py:28-50` (root lists), `knowledge.py:114` (`VALID_PHASES`), `:198,234` (`--digest` prints Markdown).
- Tests pinning behavior: `tests/helpers.mjs:654-702` (`seedV7SkillRoots`, `seedV7Workspace`), `tests/v7-skill-catalog.test.mjs`, `tests/mcp-surface.test.mjs:223-229, 1406, 1509-1557` (must pass unchanged), `tests/hooks-router.test.mjs:24-60` `startStubLlmServer`, `tests/panel-a11y.test.mjs:1668-1690` (forbids catalog markup in the panel).

## Tasks & Acceptance

**Execution:**
- [x] `scripts/v7-catalog.mjs` (`bmad-engine.mjs` re-export) -- `parseTomlDocument(text) -> { ok, data, error? }`: comments, bare/quoted/dotted keys, `[a.b]`, `[[a.b]]`, inline tables/arrays (multi-line, trailing commas), `'''`/`"""` strings, basic escapes, datetimes as strings; no throw path -- R1.
- [x] `scripts/v7-catalog.mjs` (`bmad-engine.mjs` re-export) -- `discoverSkillRoots` and `discoverModuleCatalog(workspaceRoot, { homeDir })` mirroring `bmod_utils.py:627-690`; expose `moduleCatalog` on the scan -- R1.
- [x] `scripts/v7-catalog.mjs`, `scripts/bmad-engine.mjs` -- `isUpstreamSkillInstallPath` and `runGitInfo` (`skillInstallChanges`) + `buildRecommendations` (`recentTouchedFiles`) filter `.agents/skills/`, `.zcode/skills/`, and `skills-lock.json`, and MUST also include `.claude/skills/` (both file paths in `isUpstreamSkillInstallPath` and untracked `.claude/` expansion in `runGitInfo:1389`) -- R4.
- [x] `scripts/v7-catalog.mjs`, `scripts/bmad-engine.mjs` -- `V7_SKILL_PROFILES`, `V7_SUCCESSORS`, `sanitizeV7Text`, `resolveInstalledCommand`, `skillsCatalog`, `agentsCatalog`, phase `keySkills`, summaries, headline, and advisor override sanitization are wired; finish by updating `resolveQueueSplitModels` (`bmad-engine.mjs:4342`) from `"bmad-architecture"` to `"bmad-agent-architect"` and resolving the `buildSessionStartContext` example command (`bmad-engine.mjs:2917`) via `resolveInstalledCommand` when `isV7` so partial v7 workspaces never emit an uninstalled example -- R3.
- [x] `scripts/v7-catalog.mjs`, `scripts/mcp-server.mjs:550-556` -- async `refreshKnowledgeDigest(workspaceRoot, { deps })` with in-process cache + negative retry cache; `scanBmadWorkspace` only reads cache -- R2.
- [x] `scripts/bmad-engine.mjs:3058`, `assets/panel.html:2038-2039` -- path-safe `BMAD_JARGON_PATTERN` and `PANEL_BMAD_JARGON_RE` in parity -- R4.
- [x] `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `skills/bmad-companion/SKILL.md`, `assets/panel.html` -- v7-valid text applied; also guard `assets/panel.html` story/review commands (`:2311-2313, 2759-2760, 3529, 5066, 5189`) against `currentState?.moduleCatalog?.installedSkills` when `isV7` so partial v7 installs fall back to an installed skill (`/bmad-code-review` / `/bmad-build`) -- R3.
- [x] `tests/helpers.mjs:654-702` -- `seedV7SkillRoots` and `seedV7Workspace` added.
- [x] `tests/v7-skill-catalog.test.mjs` -- expand existing 225-line suite to also cover: (a) `.claude/skills/` git filtering, (b) MCP `tools/list` and `bmad_recommend_next` v7 assertions, (c) `SessionStart` hook output via `runHookRunner` and `Stop`-hook LLM synthesis system prompt via `startStubLlmServer`, (d) `assets/panel.html` and `skills/bmad-companion/SKILL.md` zero-retired-command checks, and (e) live repo scan (`40` installed skills, zero retired commands, `p95 <= 250ms`) -- R1–R5.
- [x] Latency gate (R5): 24 timed `scanBmadWorkspace('.')` runs measured `min: 148.4ms, median: 174.9ms, p95: 222.1ms` (`<= 250ms`).

**Acceptance Criteria:**
- Given a v7 fixture without `uv`, when `bmad_get_state` runs, then every `recommendations[].fullCommand` and `skillsCatalog[].contextualCommand` names a skill with a `SKILL.md` in the fixture, and none of the 12 retired commands appears in any emitted string.
- Given the same fixture and a fake digest, when the scan runs after `refreshKnowledgeDigest`, then the emitted command set equals the no-`uv` run and `moduleCatalog.knowledge.status` is `"enriched"`.
- Given a v7 fixture, when the SessionStart hook output, `bmad_recommend_next`, `tools/list`, and the Stop-hook system prompt are captured, then no retired command appears in any of them.
- Given a v6-legacy fixture with a `/bmad-ux` advisor override, when `bmad_get_state` runs, then that recommendation is kept and the 279 baseline tests pass unchanged.
- Given Work copy containing `initiative-bmad-v7` and `bmad-companion`, when the panel hero and `plainTitle`/`plainSummary` render, then both names appear verbatim.
- Given only skill-install changes in git, when the scan runs, then `git.skillInstallChanges.length > 0` and no recommendation mentions them.

## Implementation Notes

## Plan Change Log

- **2026-12-02 (Planning audit against working tree & Epic/Story specs):** Verified `baseline_revision` (`111f2e29...`) and current uncommitted working-tree implementation (`scripts/v7-catalog.mjs`, `scripts/bmad-engine.mjs`, `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `assets/panel.html`, `skills/bmad-companion/SKILL.md`, `tests/helpers.mjs`, `tests/v7-skill-catalog.test.mjs`). Updated Code Map to reflect `scripts/v7-catalog.mjs` and current line numbers; verified `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` (313/313 pass) and 24-scan latency (`p95: 222.1ms`). Flagged four remaining gaps for completion before closing Story 1.1: (1) include `.claude/skills/` in `isUpstreamSkillInstallPath` and `runGitInfo`; (2) replace `"bmad-architecture"` in `resolveQueueSplitModels` and resolve `buildSessionStartContext` example against installed skills in v7; (3) guard `assets/panel.html` story/review commands against `installedSkills` in partial v7 workspaces; and (4) add missing `tests/v7-skill-catalog.test.mjs` assertions for `.claude/skills/`, `bmad_recommend_next`, `tools/list`, `SessionStart` hook, `Stop` hook LLM system prompt, `panel.html`/`SKILL.md` retired-command absence, and live-repo scan.

## Review Triage Log

- **2026-12-02 (Queue Task 5 runtime code review):** Fixed `sanitizeV7Text` (`scripts/v7-catalog.mjs`) so file paths like `scripts/bmad-engine.mjs` and `_bmad-output/initiative-a/bmad-draft.md` are preserved verbatim while `/bmad-*` commands remap cleanly; added TOML prototype-pollution key guards (`__proto__`/`constructor`/`prototype`) in `parseTomlText`; normalized `refreshKnowledgeDigest`/`discoverModuleCatalog` cache keys via `resolve()`; eliminated redundant `stat` syscalls in `readManifest`; and added regression tests in `tests/v7-skill-catalog.test.mjs`. Verified `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` (333/333 pass).

## Design Notes

**Catalog** (mirrors `bmod_utils.py:627-690`). Roots in precedence order under the workspace, then under `homeDir` (default `homedir()`): `.zcode/skills, .agents/skills, .claude/skills, .agent/skills, .cline/skills, .codex/skills, .cursor/skills, .windsurf/skills, .bob/skills, .adal/skills, skills` (home omits `skills`). Dedupe roots by `realpathSync`. Per root take name-sorted dirs that are skills (`SKILL.md` or `bmod.toml`) or their 1-level children; the first root wins a folder name. Test with `statSync().isDirectory()`, not `Dirent.isDirectory()`, which is false for symlinks (30 of the 46 entries in this repo's `.zcode/skills`). A folder is a module record when its TOML has `[bmod].code`; the first `code` wins. A folder is an installed skill only with a `[skill]` table and a `SKILL.md`; record-only `bmod-*` folders ("Never invoke this skill") are never skills. Merge `renamed`/`removed` across `retired.toml`. `isV7 = exists(_bmad/config.toml) || modules.length > 0`. Payload: `{ isV7, roots[{rel, kind}], modules[{code, version, skills, scripts, configDefaults, configQuestions, routing{source, routes}}], skills[{skill, module, phase, persona, when, notWhen, after}], installedSkills, retired, problems, knowledge }`; omit install messages and tour text. Measured cost here: ~2ms discovery plus ~5.5ms for 56 manifests (largest 4.3KB, under the 30KB cap).

**v7 names.** Phase map: `analyze→1-analysis`, `plan→2-planning`, `implement|validate→4-implementation`, missing or `anytime→anytime` (12 tea and loop skills carry no phase). Successors: `bmad-prd|bmad-spec→bmad-agent-pm`, `bmad-ux→bmad-agent-ux-designer`, `bmad-architecture→bmad-agent-architect`, `bmad-sprint-planning|bmad-create-epics-and-stories|bmad-correct-course|bmad-pm→bmad-agent-po`, `bmad-product-brief|bmad-prfaq→bmad-agent-analyst`, `bmad-help→bmad`, `bmad-testarch-*→bmad-tea-test-design`; a `renamed.from` entry from `retired.toml` wins. Profile lookup: static catalog entry, then `V7_SKILL_PROFILES`, then the regex. `V7_SKILL_PROFILES`: deep-reasoning for `bmad-agent-pm`, `bmad-agent-architect`, `bmad-agent-po`, `bmad-tea`, `bmad-tea-test-design`, `bmad-tea-test-review`, `bmad-tea-trace`, `bmad-tea-nfr`, `bmad-tea-evaluate`, `bmad-founder-agent-advisor`; creative-ux for `bmad-agent-ux-designer`, `bmad-creative-agent-director`; agentic-coding for `bmad-agent-dev`, `bmad-tea-automate`, `bmad-tea-framework`, `bmad-loop-setup`, `bmad-loop-resolve`, `bmad-loop-sweep`, `bmad-toolsmith`; planning-fast for the rest. `resolveInstalledCommand(catalog, ...candidates)` returns `/name` or `""`.

**Digest.** `uv run <root>/_bmad/scripts/knowledge.py --root <r>… --project-root <root> --digest` through `runCommandAsync`, 2500ms timeout. It prints Markdown and costs ~750ms warm here, so `bmad_get_state` launches it fire-and-forget and never blocks a response. Skip without spawning when `BMAD_COMPANION_DISABLE_UV=1` (`"disabled"`) or the script is absent (`"unavailable"`); a missing `uv` is `"unavailable"`, a timeout `"timeout"`, a fresh result `"enriched"`, never attempted `"idle"`. After a timeout or miss, wait `KNOWLEDGE_DIGEST_RETRY_MS = 60000` before trying again. The digest only cross-checks the pure-Node skill list (`skillDiff`) and adds telemetry; it never adds or removes an emitted command.

**Jargon source** (verified on 40+ cases; applied to both engine and panel):
`\/bmad-[a-z0-9-]+(?![\/\w-]|\.\w)|\$bmad(?:-[a-z0-9-]+)?\b|(?<![\w\-./\\])(?!bmad-companion\b)bmad(?:-[a-z0-9-]+)?\b|(?<![\w\-./\\])[1-4]-(?:analysis|planning|solutioning|implementation)\b|\bsprint-status\.ya?ml\b|\btickets\.toml\b|\bskills-lock\.json\b|\b[a-z0-9-]+#[a-z0-9.]+\b`
The left boundary departs from AD-19's literal `(?:^|(?<=\s))`: that form stops stripping `(bmad-sprint-planning)`, a regression against today's `\b`. `bmad-companion` is carved out by name because it is this plugin's own name and never a BMAD skill.

**Text.** `mcp-server.mjs:154,157` and the Stop prompt example use `/bmad-code-review` (valid in v6 and v7). The Stop prompt appends engine-built `buildSynthesisSkillConstraint(scan)`, which names the installed skills when v7. The panel empty state names `/bmad-agent-po` when `moduleCatalog.isV7` and no command otherwise. SKILL.md keeps `/bmad-code-review` and `/bmad-build`, drops the `/bmad-ux` example, and tells the agent to take names from `skillsCatalog`.

## Verification

**Commands:**
- `node --test tests/v7-skill-catalog.test.mjs` -- expected: all pass
- `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs` -- expected: 0 failures, exit 0 (baseline 279/279)
- `node -e "import('./scripts/bmad-engine.mjs').then(m=>{const s=m.scanBmadWorkspace('.');console.log(s.moduleCatalog.installedSkills.length,s.moduleCatalog.knowledge.status,JSON.stringify(s.recommendations.map(r=>r.skill)))})"` -- expected on this repo: 40 installed skills; no `/bmad-ux` or `/bmad-sprint-planning`
- `uv run _bmad/scripts/knowledge.py --root .zcode/skills --root .agents/skills --project-root . --json` -- expected: its `skills[].skill` set equals `moduleCatalog.installedSkills` (40 names, 0 problems)

**Manual checks (if no CLI):**
- Latency: 24 timed `scanBmadWorkspace` runs on this repo; expected p95 at or below 250ms (baseline 245.7ms) with catalog cost at or below 10ms.
- Open the panel on this repo: the hero shows `initiative-bmad-v7` intact and no retired command appears in Work, Queue, or Project copy.
