---
title: 'VibeCompass brand sweep, version stamp & full gate'
type: feature
ticket: 2
story: '18.2'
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
hitl: false
covers: [R2, C1, C2, C3, C4, C5, C6]
context:
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/epic-vibecompass-release.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/tickets/tickets.toml'
  - '_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/tickets/story-prd-done-when-acceptance-suite-checks-1-6-manual-smoke-check-plan.md'
  - '_bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md'
  - '_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md'
  - 'AGENTS.md'
  - 'scripts/check-version-sync.mjs'
  - 'scripts/hook-runner.mjs'
  - 'scripts/mcp-server.mjs'
  - 'scripts/debrief-engine.mjs'
  - 'assets/panel.html'
  - '.zcode-plugin/plugin.json'
  - '../marketplace.json'
  - '../scripts/validate.mjs'
  - 'README.md'
  - 'skills/vibe-debrief/SKILL.md'
  - 'skills/eli5/SKILL.md'
  - 'commands/vibe-debrief.md'
  - 'commands/eli5.md'
  - 'tests/helpers.mjs'
  - 'tests/helpers.test.mjs'
  - 'tests/transports-and-sync.test.mjs'
  - 'tests/panel-shell-lint.test.mjs'
  - 'tests/agent-contract-lint.test.mjs'
  - 'tests/vibecompass-acceptance.test.mjs'
warnings:
  - 'Working tree is dirty at planning time on top of HEAD 111f2e297ea73e3a7d57cfbf9b629802507a5c7f (uncommitted Epics 15-18.1 work in scripts/, assets/panel.html, tests/, and _bmad-output/). Baseline verified 2026-12-02 on Node v26.12.1: `node --test "tests/*.test.mjs"` -> exit 0 (750 tests / 135 suites: 748 pass, 0 fail, 2 win32-skipped, 0 todo); `node scripts/check-version-sync.mjs` -> exit 0 (0.4.0); `node ../scripts/validate.mjs` -> exit 0; `git status --short -- .zcode` -> empty. Do not revert or disturb uncommitted work.'
  - 'Story 18.1 (`after = [1]`) automated acceptance suite (`tests/vibecompass-acceptance.test.mjs`) is green on disk, while `tickets.toml` entry `id = 1` remains `status = "review"` (`hitl = true`) until the human desktop smoke rows in `tests/vibecompass-smoke-checklist.md` are initialed on a real ZCode Desktop. Keep those human rows `PENDING` — never forge initials.'
  - 'Recommended release version is `0.5.0` (following `0.2.0 -> 0.3.0 -> 0.4.0 -> 0.5.0` under AD-1 evolve-in-place, preserving `1.0.0` for any future breaking identifier/URI migration). All 5 version locations and `check-version-sync.mjs` assertions are cleanly parameterized if the PO explicitly requests `1.0.0` instead.'
  - 'Node 22 CI gate requirement: system Node is `v26.12.1`, while `AGENTS.md` targets Node 20+ and `../.github/workflows/validate.yml` runs Node 22. `fnm` is installed on this machine (`fnm list` shows `v24.22.3` and `system`); run `fnm install 22` and execute the full gate via `fnm exec --using=22` to capture real Node 22 evidence. Never report Node 22 as passed unless executed on an actual Node 22 runtime.'
  - 'Internal compatibility anchors MUST stay unchanged during the brand sweep: plugin slug `vibe-debrief`, resource URI `ui://vibe-debrief/panel.html`, `serverInfo.name` / `appInfo.name` (`"vibe-debrief"`), MCP tool names (`vibe_debrief_*`), `.zcode/vibe-debrief-*.json` state paths, `computeSte100Metrics().grade` (`"STE-80"`), `buildDefaultWelcomeDebrief().id` (`"welcome-debrief"`), and `[Vibe Debrief — Clarify]` / `[Vibe Debrief — Deep Refresh]` prompt triggers.'
deferred:
  - 'Plugin identifier and resource-URI rename (`vibe-debrief` -> `vibecompass`, `ui://vibecompass/panel.html`, `.zcode/vibecompass-*.json` state-file migration, hooks/.mcp.json wiring, marketplace slug) — deferred to a migration-scoped follow-up epic per AD-1 evolve-in-place.'
  - 'Human sign-off of `PENDING` desktop smoke rows in `tests/vibecompass-smoke-checklist.md` (owned by Story 18.1 HITL gate before final git tag/publish).'
---

<intent-contract>

## Intent

**Problem:** Story 18.1's automated PRD `Done when` acceptance suite (`tests/vibecompass-acceptance.test.mjs`) is green, `assets/panel.html` already displays `VibeCompass` with zero C1/C3 lint violations, and `skills/` + `commands/` already pass `lintAgentContractMarkdown`. However, the release cannot ship cleanly yet because:
1. The gated unknown in `epic-vibecompass-release.md` (plugin identifier & `ui://` resource-URI rename vs AD-1 evolve-in-place) has not yet been recorded as a dated PO/Architecture decision.
2. Legacy `Vibe Debrief` and C3-banned jargon (`STE-80`, `STE-100`, `3b1b`, `Debrief`, persona badges) still appear in user-facing surfaces: `.zcode-plugin/plugin.json` (title/descriptions/author), `../marketplace.json` (displayName/descriptions), `scripts/hook-runner.mjs` (SessionStart banner), `scripts/mcp-server.mjs` (resource title), `scripts/debrief-engine.mjs` (standalone HTML export `<title>`, telemetry pill, X-Ray tooltip, persona/grade pills, welcome seed copy), and `README.md`.
3. All five release version locations still declare `0.4.0`, `scripts/check-version-sync.mjs:67` only recognizes `[Vibe Debrief v...]`, and the full release gate has not yet been recorded on both local Node `v26.12.1` and CI Node `22.x`.

**Approach:**
1. **Record the AD-1 Identifier/URI Decision in `epic-vibecompass-release.md`:** Replace the `Unknown (recorded on Story 2)` note with a dated PO/Architecture decision (`Decision: 2026-12-02 — DEFER plugin identifier & resource-URI rename to a migration-scoped follow-up; execute brand-copy-only rename for v1 per AD-1 evolve-in-place`), enumerating both what stays fixed in v1 and the exact deferred migration scope.
2. **Execute the User-Facing VibeCompass Brand Sweep & C3 Jargon Cleanup:**
   - `.zcode-plugin/plugin.json` and `../marketplace.json`: update user-facing `displayName` / `ui.surfaces[0].title`, `author.name`, and `description` / `description_i18n` (`en`, `fr`, `zh-CN`) to plain **VibeCompass** copy free of C3 banned terms (`STE-80`, `STE-100`, `Rungs`, `Decoder`, `Debrief`, `Diff`-as-label, `3b1b`, `ELI5`, persona names), keeping `"name": "vibe-debrief"`, `"source": "./vibe-debrief"`, `server`, `id`, and `resourceUri: "ui://vibe-debrief/panel.html"` intact per AD-1.
   - `scripts/debrief-engine.mjs`: clean `generateStandaloneHtmlArtifact` (`<title>`, `#stage2TelemetryPill`, `#btnXrayToggle` `title`, radar meta row persona/grade pills) and `buildDefaultWelcomeDebrief` user-facing prose so exported standalone HTML passes `lintPanelShell(exportHtml)` with `[]` violations while preserving internal schema fields (`id: "welcome-debrief"`, `computeSte100Metrics().grade: "STE-80"`).
   - `scripts/hook-runner.mjs` & `scripts/mcp-server.mjs`: update the SessionStart banner to `[VibeCompass v0.5.0 — Calm HUD Active]` and `resources/list` `title` to `"VibeCompass"`. Keep internal prompt triggers (`[Vibe Debrief — Clarify]`, `[Vibe Debrief — Deep Refresh]`) and `serverInfo.name: "vibe-debrief"` intact.
   - `README.md`: refresh from legacy `v0.3.0` 4-rung copy to concise, C3-clean **VibeCompass (`v0.5.0`)** documentation.
3. **Update Version Sync Gate & Stamp `0.5.0` Across All 5 Locations:**
   - Update `scripts/check-version-sync.mjs:9,67` to match `/\[VibeCompass v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/` so the sync gate enforces the VibeCompass banner going forward.
   - Stamp `"0.5.0"` in all 5 canonical locations: `.zcode-plugin/plugin.json`, `scripts/mcp-server.mjs` (`serverInfo.version`), `assets/panel.html` (`appInfo.version`), `scripts/hook-runner.mjs` (`SessionStart` banner), and `../marketplace.json`.
4. **Lock Release Governance & C3 Export/Manifest Parity in Tests:**
   - Update version and banner assertions in `tests/transports-and-sync.test.mjs` (`0.4.0` -> `0.5.0`, `/VibeCompass v0\.5\.0/`) and `tests/helpers.test.mjs:228` (`/VibeCompass/`).
   - Add automated release-guard assertions (in `tests/vibecompass-acceptance.test.mjs` or `tests/panel-shell-lint.test.mjs` / `tests/transports-and-sync.test.mjs`) verifying: (a) `lintPanelShell(exportHtml)` returns `[]` on `generateStandaloneHtmlArtifact(...)` (both default and Stage 2 fallback), (b) `.zcode-plugin/plugin.json` and `../marketplace.json` user-facing fields are C3-clean and branded `VibeCompass`, and (c) `epic-vibecompass-release.md` contains the dated identifier/URI rename decision note with no unresolved `Unknown (recorded on Story 2)` line.
5. **Run Full Gate on Both Local Node (`v26.12.1`) and CI Node (`22.x`) & Record Release Evidence:**
   - Run `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` on local Node `v26.12.1`.
   - Install/invoke Node 22 via `fnm` (`fnm install 22` then `fnm exec --using=22`) and re-run the exact same three-command gate on Node 22.
   - Record both exact outputs (Node version, test/suite counts, exit codes) in `epic-vibecompass-release.md` under a `## Release Notes (v0.5.0)` section, and confirm `git status --short -- .zcode` is empty.

## Boundaries & Constraints

**Always:**
- Enforce AD-1 evolve-in-place: keep `vibe-debrief` slug, `ui://vibe-debrief/panel.html`, `.zcode/vibe-debrief-*.json`, `serverInfo.name: "vibe-debrief"`, `appInfo.name: "vibe-debrief"`, all 10 `vibe_debrief_*` tool names, `hooks/hooks.json`, and `.mcp.json` unchanged.
- Keep all 4 internal version locations checked by `scripts/check-version-sync.mjs` plus `../marketplace.json` synchronized to the exact same semver (`0.5.0`).
- Ensure C3 banned-term lint (`STE-80`, `STE-100`, `Rungs`, `Decoder`, `Debrief`, `Diff`-as-label, `FlowDiff`, `Vibe Mentor`, `Vibe-Coder Buddy`, `Visual Mapper`, `Indie Founder`, `Pure ELI5`) passes with `0` violations across `assets/panel.html`, `generateStandaloneHtmlArtifact(...)` HTML output, `skills/*/SKILL.md`, `commands/*.md`, `.zcode-plugin/plugin.json` user-facing fields, and `../marketplace.json` user-facing fields.
- Keep `assets/panel.html` 100% self-contained (`C1`, zero external `<script>`/`<link>`/`fetch`, zero `eval`/`new Function`/inline `onclick=`) and keep all scripts zero-dependency Node 20+ ESM (`node:*` built-ins only).
- Record exact gate results from BOTH Node `v26.12.1` and CI Node `22.x` in `epic-vibecompass-release.md`; if Node 22 cannot be installed/executed in the current environment, escalate instead of faking a Node 22 pass.
- Verify `git status --short -- .zcode` is empty before completing.

**Never:**
- Never rename `vibe-debrief` identifiers, `ui://vibe-debrief/panel.html`, `.zcode/vibe-debrief-*.json`, or `../marketplace.json` `"name": "vibe-debrief"` in Story 18.2 (requires a separate migration-scoped follow-up epic).
- Never break internal unit-test contracts: keep `computeSte100Metrics().grade === "STE-80"` (`tests/debrief-engine.test.mjs:114,132,681`), `buildDefaultWelcomeDebrief().id === "welcome-debrief"` (`tests/debrief-engine.test.mjs:773,789`), `[Vibe Debrief — Clarify]` / `[Vibe Debrief — Deep Refresh]` prompt triggers (`tests/transports-and-sync.test.mjs:950-1039`), and `# Vibe Debrief` markdown headers in `formatDebriefMarkdown` (`scripts/mcp-server.mjs:103`) unless every coupled assertion in `tests/transports-and-sync.test.mjs:436,462,589,662,711` is intentionally updated together.
- Never hand-edit `.agents/skills/`, `.zcode/skills/`, or `skills-lock.json`.
- Never commit `.zcode/` runtime state or generated HTML export artifacts.
- Never alter `tests/vibecompass-smoke-checklist.md` `PENDING` statuses or forge human initials.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Version sync across all 5 locations | `.zcode-plugin/plugin.json`, `scripts/mcp-server.mjs`, `assets/panel.html`, `scripts/hook-runner.mjs`, `../marketplace.json` stamped to `0.5.0` | `node scripts/check-version-sync.mjs` and `node scripts/check-version-sync.mjs 0.5.0` exit `0` reporting all 4 internal locations synced to `0.5.0`; `node ../scripts/validate.mjs` exits `0` confirming `vibe-debrief v0.5.0 validated` | Any single stale `0.4.0` location fails `check-version-sync.mjs` or `validate.mjs` with exit `1` |
| SessionStart banner brand sweep | `scripts/hook-runner.mjs` run in `session-start` mode | Emits single JSON line whose `additionalContext` starts with `[VibeCompass v0.5.0 — Calm HUD Active]`, zero banned C3 terms, and passes `check-version-sync.mjs` extractor | Legacy `[Vibe Debrief v...]` banner fails `check-version-sync.mjs` and `tests/transports-and-sync.test.mjs` |
| Standalone HTML export C3 lint | `generateStandaloneHtmlArtifact(panelState)` for default workspace, welcome debrief, and Stage 2 fallback | HTML `<title>` is `VibeCompass Snapshot · <project>`, radar/telemetry pills use `VibeCompass` and plain `Clarity`/`Clear` labels (never `STE-80` or persona badges), `lintPanelShell(exportHtml)` returns `[]`, and all existing `tests/export-parity.test.mjs` & `tests/debrief-engine.test.mjs` tests remain green | Any leaked `Debrief`, `STE-80`, or persona badge fails C3 lint |
| Manifest & marketplace C3 lint | `.zcode-plugin/plugin.json` and `../marketplace.json` (`vibe-debrief` entry) | `ui.surfaces[0].title`, `displayName`, `displayName_i18n`, `author.name` brand as `VibeCompass`; `description` / `description_i18n` contain zero C3 banned terms (`STE-80`, `STE-100`, `Rungs`, `Decoder`, `Debrief`, `Diff`, `3b1b`); internal IDs (`name`, `source`, `id`, `server`, `resourceUri`) remain `vibe-debrief` / `ui://vibe-debrief/panel.html` | Slug mismatch fails `../scripts/validate.mjs:39`; jargon fails release manifest lint |
| Identifier-rename decision governance | `_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/epic-vibecompass-release.md` | Dated `Decision: 2026-12-02` records AD-1 defer + migration-scoped follow-up; `Unknown (recorded on Story 2)` line is replaced; release governance test asserts presence | Missing decision note or lingering unresolved `Unknown (recorded on Story 2)` fails test |
| Dual-Node verification gate | Local Node `v26.12.1` AND CI Node `22.x` (`fnm exec --using=22`) | Both runtimes execute `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` with exit `0`, `0` fail, `0` todo; both outputs recorded in `epic-vibecompass-release.md` Release Notes | If Node 22 fails or cannot be invoked locally, stop and escalate (never mark done on Node-26-only evidence) |

</intent-contract>

## Code Map

Baseline verified `2026-12-02` (working tree on top of `111f2e297ea73e3a7d57cfbf9b629802507a5c7f`, Node `v26.12.1`):
- `node --test "tests/*.test.mjs"` -> exit `0` (`750` tests across `135` suites: `748` pass, `0` fail, `2` win32-skipped, `0` todo).
- `node scripts/check-version-sync.mjs` -> exit `0` (`0.4.0` synced across 4 internal locations).
- `node ../scripts/validate.mjs` -> exit `0` (`bmad-companion v0.6.0`, `vibe-debrief v0.4.0`, `project-colors v0.1.0` validated).
- `git status --short -- .zcode` -> empty (zero `.zcode/` runtime files tracked or staged).

Files to modify:
- `_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/epic-vibecompass-release.md`:
  - Replace `Unknown (recorded on Story 2)` (`:59`) with a dated `Decision: 2026-12-02` recording AD-1 defer of plugin identifier/URI rename (`vibe-debrief` -> `vibecompass`, `ui://vibecompass/panel.html`, `.zcode/vibecompass-*.json`, marketplace slug) to a migration-scoped follow-up epic.
  - Append `## Release Notes (v0.5.0)` capturing both local Node `v26.12.1` and CI Node `22.x` gate outputs.
- `.zcode-plugin/plugin.json`:
  - `:3` `"version": "0.4.0"` -> `"0.5.0"`
  - `:4-9` `"description"` & `"description_i18n"` (`en`, `fr`, `zh-CN`) -> plain VibeCompass copy (zero `STE-100`/`STE-80`/`3b1b`/`Debrief`)
  - `:11` `"author": { "name": "Vibe Debrief" }` -> `"VibeCompass"`
  - `:22-26` `ui.surfaces[0].title` (`en-US`, `fr-FR`, `zh-CN`) -> `"VibeCompass"`
  - Keep `:2` `"name": "vibe-debrief"`, `:21` `"id": "vibe-debrief"`, `:28` `"server": "vibe-debrief"`, `:29` `"resourceUri": "ui://vibe-debrief/panel.html"` unchanged.
- `../marketplace.json`:
  - `:20` `"version": "0.4.0"` -> `"0.5.0"`
  - `:21-28` `"description"`, `"displayName"`, `"displayName_i18n"`, `"description_i18n"` -> match `.zcode-plugin/plugin.json` VibeCompass copy (zero `STE-100`/`STE-80`/`3b1b`/`ELI5`/`Vibe Debrief`).
  - Keep `:18-19` `"name": "vibe-debrief"` and `"source": "./vibe-debrief"` unchanged.
- `assets/panel.html`:
  - `:10757` `appInfo: { name: "vibe-debrief", version: "0.4.0" }` -> `version: "0.5.0"` (keep `name: "vibe-debrief"`; header/title already `VibeCompass` and C1/C3 lint already `[]`).
- `scripts/mcp-server.mjs`:
  - `:1709` `serverInfo: { name: "vibe-debrief", version: "0.4.0" }` -> `version: "0.5.0"` (keep `name: "vibe-debrief"`).
  - `:1751` resource `title: "Vibe Debrief (Visual ELI5)"` -> `title: "VibeCompass"`.
- `scripts/hook-runner.mjs`:
  - `:185` `` `[Vibe Debrief v0.4.0 — VibeCompass Calm HUD Active]` `` -> `` `[VibeCompass v0.5.0 — Calm HUD Active]` ``.
  - Keep `:216,237,246,259` internal prompt triggers (`[Vibe Debrief — Clarify]` / `[Vibe Debrief — Deep Refresh]`) unchanged for backward compatibility.
- `scripts/check-version-sync.mjs`:
  - `:9` doc comment -> `SessionStart banner "[VibeCompass vX.Y.Z ...]"`
  - `:67` regex -> `/\[VibeCompass v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/`
- `scripts/debrief-engine.mjs`:
  - `:439-483` (`buildDefaultWelcomeDebrief`) -> replace user-facing `Vibe Debrief`, `STE-100`, `STE-80`, `Debrief Diagram`, `file diffs`, and `3b1b` strings with plain VibeCompass prose while keeping `id: "welcome-debrief"` and `persona: personaId || "vibe-mentor"`.
  - `:2429` (`stage2TelemetryPill`) -> replace `STE-80 ${metrics.score}%` with `Clarity ${metrics.score}%`.
  - `:2748` (`generateStandaloneHtmlArtifact` `<title>`) -> `<title>VibeCompass Snapshot · ${escapeHtml(panelState?.projectName || "Workspace")}</title>`.
  - `:3036` (`#btnXrayToggle` `title`) -> `title="Swap Plain and Technical labels locally (no network)"`.
  - `:3045-3046` (export radar meta row) -> replace `${escapeHtml(personaObj.badge)}` with `VibeCompass` and map `metrics.grade === "STE-80"` to `"Clear"` at the HTML display boundary (leaving `computeSte100Metrics().grade === "STE-80"` untouched for unit tests).
- `README.md`:
  - Refresh from legacy `v0.3.0` 4-rung/STE-80/3b1b copy to concise, C3-clean **VibeCompass (`v0.5.0`)** documentation.
- `tests/transports-and-sync.test.mjs`:
  - `:873,1302` update `/Vibe Debrief v0\.4\.0/` -> `/VibeCompass v0\.5\.0/`.
  - `:1310-1337` update `0.4.0` version-sync gate assertions -> `0.5.0`.
- `tests/helpers.test.mjs`:
  - `:228` update `/Vibe Debrief/` -> `/VibeCompass/`.
- `tests/vibecompass-acceptance.test.mjs` (or `tests/transports-and-sync.test.mjs` / `tests/panel-shell-lint.test.mjs`):
  - Add release-gate assertions verifying:
    1. `lintPanelShell(generateStandaloneHtmlArtifact(...))` returns `[]` (default + Stage 2 fallback).
    2. `.zcode-plugin/plugin.json` and `../marketplace.json` (`vibe-debrief` entry) user-facing strings contain `VibeCompass` and zero C3 banned terms while preserving AD-1 identifiers (`vibe-debrief`, `ui://vibe-debrief/panel.html`).
    3. `epic-vibecompass-release.md` carries the dated identifier/URI rename decision note and no unresolved `Unknown (recorded on Story 2)` line.

Read-only / already clean (verify, do not regress):
- `skills/vibe-debrief/SKILL.md`, `skills/eli5/SKILL.md`, `commands/vibe-debrief.md`, `commands/eli5.md` (already VibeCompass-branded and passing `lintAgentContractMarkdown`).
- `hooks/hooks.json`, `.mcp.json` (AD-1 evolve-in-place wiring unchanged).
- `tests/vibecompass-smoke-checklist.md` (Story 18.1 HITL checklist; keep human rows `PENDING`).
- `.agents/skills/`, `.zcode/skills/`, `skills-lock.json` (upstream BMAD-METHOD; never hand-edit).

## Tasks & Acceptance

**Execution:**
- [ ] `_bmad-output/initiative-vibe-debrief/tickets/epic-vibecompass-release/epic-vibecompass-release.md` -- Record the dated PO/Architecture decision (`Decision: 2026-12-02`) deferring the plugin identifier/resource-URI rename (`vibe-debrief` -> `vibecompass`, `ui://vibecompass/panel.html`, `.zcode/vibecompass-*.json`, marketplace slug) to a migration-scoped follow-up per AD-1 evolve-in-place, and replace the `Unknown (recorded on Story 2)` bullet -- satisfies Epic 18 Done when #4 before stamping the version.
- [ ] `.zcode-plugin/plugin.json` and `../marketplace.json` -- Sweep user-facing titles (`VibeCompass`), author (`VibeCompass`), and `en`/`fr`/`zh-CN` descriptions to C3-clean VibeCompass copy, and stamp `"version": "0.5.0"` while keeping AD-1 identifiers (`"name": "vibe-debrief"`, `"source": "./vibe-debrief"`, `"resourceUri": "ui://vibe-debrief/panel.html"`) intact -- aligns marketplace and ZCode sidebar metadata with the VibeCompass brand.
- [ ] `scripts/debrief-engine.mjs` and `README.md` -- Clean remaining `Vibe Debrief` / `STE-80` / `STE-100` / `3b1b` / persona-badge strings in `generateStandaloneHtmlArtifact` (`:2429,2748,3036,3045-3046`), `buildDefaultWelcomeDebrief` (`:439-483`), and `README.md` without breaking internal unit-test contracts (`computeSte100Metrics().grade`, `welcome-debrief` id) -- ensures standalone HTML exports and user-facing docs pass the C3 jargon lint.
- [ ] `scripts/hook-runner.mjs`, `scripts/mcp-server.mjs`, `assets/panel.html`, and `scripts/check-version-sync.mjs` -- Update SessionStart banner to `[VibeCompass v0.5.0 — Calm HUD Active]`, resource `title` to `"VibeCompass"`, `serverInfo.version` and `appInfo.version` to `"0.5.0"`, and `check-version-sync.mjs:67` banner regex to `/\[VibeCompass v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/` -- completes the 4-location internal version stamp and enforces VibeCompass branding in the sync gate.
- [ ] `tests/transports-and-sync.test.mjs`, `tests/helpers.test.mjs`, and `tests/vibecompass-acceptance.test.mjs` (or `tests/panel-shell-lint.test.mjs`) -- Update version/banner assertions to `0.5.0` / `VibeCompass`, and add regression tests asserting C3-clean standalone HTML export (`lintPanelShell`), C3-clean manifest/marketplace copy, and the recorded identifier-rename decision note in `epic-vibecompass-release.md` -- locks Story 18.2 acceptance criteria into the automated suite.
- [ ] Dual-Node verification gate & release notes -- Run `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` on local Node `v26.12.1`, then install/invoke Node 22 via `fnm` (`fnm install 22` + `fnm exec --using=22`) and re-run the exact same gate on Node 22; record both exact gate results in `epic-vibecompass-release.md` under `## Release Notes (v0.5.0)`, and verify `git status --short -- .zcode` is empty.

**Acceptance Criteria:**
- Given `epic-vibecompass-release.md`, when inspected, then a dated PO/Architecture decision records the AD-1 evolve-in-place defer of the plugin identifier/resource-URI rename (with its migration-scoped follow-up criteria) and no unresolved `Unknown (recorded on Story 2)` line remains.
- Given `assets/panel.html`, `generateStandaloneHtmlArtifact(...)` (default and Stage 2 fallback), `skills/*/SKILL.md`, `commands/*.md`, `.zcode-plugin/plugin.json`, and `../marketplace.json`, when the C3 jargon lint runs, then zero banned terms (`STE-80`, `STE-100`, `Rungs`, `Decoder`, `Debrief`, `Diff`-as-label, `FlowDiff`, persona names) appear in any user-facing surface and brand titles read `VibeCompass`.
- Given all five version locations (`.zcode-plugin/plugin.json`, `scripts/mcp-server.mjs`, `assets/panel.html`, `scripts/hook-runner.mjs`, `../marketplace.json`), when `node scripts/check-version-sync.mjs 0.5.0 && node ../scripts/validate.mjs` runs, then both exit `0` at `0.5.0` while AD-1 identifiers (`vibe-debrief`, `ui://vibe-debrief/panel.html`) remain intact.
- Given both local Node (`v26.12.1`) and CI Node (`22.x` via `fnm`), when `node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` runs on each runtime, then both exit `0` with `0` failures and `0` todo tests, and both results are recorded verbatim in `epic-vibecompass-release.md` Release Notes.
- Given the workspace after all checks, when `git status --short -- .zcode` runs, then output is empty (zero `.zcode/` runtime state or HTML export artifacts staged or tracked).

## Verification

**Commands (local Node `v26.12.1`):**
- `node --version && node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs` -- expected: exit `0`; all tests pass (`0` fail, `0` todo), all 4 internal version locations synced to `0.5.0`, and marketplace validation passes for `vibe-debrief v0.5.0`.
- `node scripts/check-version-sync.mjs 0.5.0` -- expected: exit `0`; confirms exact `0.5.0` stamp.

**Commands (CI Node `22.x` via `fnm`):**
- `fnm install 22 && fnm exec --using=22 bash -c 'node --version && node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs'` -- expected: exit `0` on `v22.x`; record exact Node version, pass/skip counts, and exit codes alongside the Node `v26.12.1` run in `epic-vibecompass-release.md`.

**Git hygiene check:**
- `git status --short -- .zcode` -- expected: empty output (no `.zcode/` runtime files or exported HTML artifacts staged or tracked).
