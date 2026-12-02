---
type: epic
title: VibeCompass v1 acceptance, brand sweep & release
parent: initiative-vibe-debrief
covers: [SM-1, SM-2, SM-3, SM-4, SM-5, SM-6, C3]
sources:
  - _bmad-output/planning-artifacts/prd-vibecompass-v1.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md
  - _bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/EXPERIENCE.md
companions:
  - _bmad-output/initiative-vibe-debrief/tickets/plan-arch-vibecompass-v1-live-repo-engine.md
after: [epic-freshness-lock, epic-atlas-tool-validation, epic-calm-hud-day1, epic-change-inspector, epic-study-guide, epic-explain-side-channel, epic-wide-canvas-export]
refined: true
risk: medium
---

# VibeCompass v1 acceptance, brand sweep & release

## Description

Builds on every VibeCompass epic to prove the PRD `Done when` checks 1–6 with one automated acceptance suite mapping 1:1 onto the six checks — zero-setup overview with the three exact actions and jargon scan (check 1), routine-quiet HUD plus single-pull wide expansion plus mute-test proxy (check 2), inspector breakdown with the AI thread disabled and every anchor resolving and all three notches fluff-free (check 3), pulse flip on out-of-band edits and git-hash lock divergence (check 4), auto-derived guide cards with live anchors and a bounded curator story (check 5), and drawer isolation with click-only entry points and the quiet rhythm (check 6) — plus a recorded manual desktop smoke checklist for the human-verifiable signals (`~0.5s` pulse legibility, real host-editor jumps, speech audio). Then lands the user-facing VibeCompass brand sweep (C3 lint green across panel/export/skills user-facing text) and the release version stamp across all four internal sync locations plus `../marketplace.json`, with the full repository gate green. The plugin identifier/resource-URI rename (DESIGN.md `ui://vibecompass/panel.html` vs the shipped `ui://vibe-debrief/panel.html`, state-file names, marketplace slug) is recorded as a gated unknown, not silently decided (AD-1 evolve-in-place is the default).

## Outcome

VibeCompass v1 is accepted against the PRD's own six checks on a real repository, ships under the VibeCompass brand with zero jargon, and passes the recorded verification gate (`node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs`) at the release version.

## Requirements

1. **R1 (parent Done-when 1–6, SM-1–SM-6)**: An automated acceptance suite maps each PRD Done-when check to executable assertions (running against temp git fixtures with model keys unset), and a manual desktop smoke checklist — stored beside the suite — records pass/fail with initials for the signals automation cannot verify (0.5s pulse perception, host-editor jump in a real ZCode desktop, speech audio); any failing check blocks the release story.
2. **R2 (parent C3, repo policy)**: User-facing rename to VibeCompass (brand title, panel/export copy, user-facing skill/command text) with the banned-term lint green (`STE-80`, `Rungs`, `Decoder`, `Debrief`, `Diff`-as-label, persona names); the release version stamped and synced across all four internal locations checked by `scripts/check-version-sync.mjs` (`.zcode-plugin/plugin.json`, `scripts/mcp-server.mjs` serverInfo, `assets/panel.html` appInfo, `scripts/hook-runner.mjs` SessionStart banner) plus `../marketplace.json`; the identifier/URI rename decision recorded with its migration scope.

## Constraints

- **C1–C6 (parent)**: The release must not weaken any constraint — zero dependencies, self-contained CSP-safe panel, grounding discipline, jargon ban, no blocking gates, no manual upkeep, atomic bounded state.
- Repo policy: never commit runtime state or exported artifacts under `.zcode/`; semver synchronized across all 4 internal locations plus `../marketplace.json` when releasing.

## Done when

1. `node --test "tests/*.test.mjs"` green including the acceptance suite; every PRD Done-when check has a named test or a checklist line.
2. The manual smoke checklist file exists with each SM-1–SM-6 row, and human-only rows are marked pending/pass with initials (hitl).
3. `node scripts/check-version-sync.mjs` and `node ../scripts/validate.mjs` exit `0` at the new release version in all five locations; the jargon lint passes across panel, export and user-facing skill text.
4. The identifier/URI rename decision (execute vs defer with migration plan) is recorded in this epic file before the version stamp lands.

## Boundaries

- Belongs to siblings: every feature epic supplies the behavior this epic proves; findings hardening (Epics 8, 10–12) supplies the safety story this epic's suite regression-locks.
- Not in scope: any new feature work, Wave-2 v1.1 UI (PRD Deferred scope), the 500+ file scaling backlog, and executing the identifier rename itself (a follow-up epic if the gated decision says yes).

## References

- PRD — `prd-vibecompass-v1.md`, `Done when` checks 1–6, `SM-1`–`SM-6`, `C3`
- repo policy — `AGENTS.md` (version-sync locations, verification gate, marketplace sync, `.zcode/` never committed)
- UX — `ux-vibecompass-v1/DESIGN.md` (brand & `ui://vibecompass/panel.html` reference), `EXPERIENCE.md` (Accessibility Floor for the human-verified signals)
- architecture — `plan-arch-vibecompass-v1-live-repo-engine.md`, `AD-1` (evolve in place)

## Notes

- Risk reason (`medium`): release-wide sweep across panel copy, skills and five version locations; risk is regression-shaped, mitigated by running the full gate plus validate.mjs, exactly as Wave 2's v0.4.0 stamp did (epic-concept-deep-dive pattern).
- Decision (PO / Architecture): 2026-12-02 — **DEFER** plugin identifier and resource-URI rename (`vibe-debrief` → `vibecompass`) to a migration-scoped follow-up epic; ship v1 (`v0.5.0`) as a **brand-copy-only** release per AD-1 evolve-in-place (`plan-arch-vibecompass-v1-live-repo-engine.md`).
  - **Fixed in v1 (`v0.5.0`):** user-facing titles, descriptions, and copy brand as **VibeCompass**, while internal compatibility anchors remain `vibe-debrief` (`plugin.json` `name`, `../marketplace.json` `name` & `source`, `ui://vibe-debrief/panel.html` resource URI, `serverInfo.name`/`appInfo.name`, `vibe_debrief_*` MCP tool names, `.zcode/vibe-debrief-state.json` & `.zcode/vibe-debrief-artifacts/` paths, `hooks/hooks.json`, and `.mcp.json`).
  - **Deferred follow-up migration scope:** renaming `ui://vibe-debrief/panel.html` → `ui://vibecompass/panel.html`, state/artifact paths `.zcode/vibe-debrief-*.json` → `.zcode/vibecompass-*.json` (with automatic state migration), `hooks/hooks.json` & `.mcp.json` server wiring, MCP tool prefixes, and the `../marketplace.json` slug (`1.0.0` major bump when executed).
- Decision: 2026-11-29 — Story 1 (acceptance) precedes Story 2 (brand/version stamp) so the release stamp is the last edit and the gate run at stamp time is the recorded release evidence.
- Node-version caveat (verified at plan review): slice-time baselines were observed on Node `v26.12.1` (`node --version`); AGENTS.md targets Node 20+ and CI (`../.github/workflows/validate.yml`) runs Node 22. Story 2 re-runs the full gate on Node 22 and records both results — the release is not stamped on a Node-26-only green.
- Note (plan review 2026-11-30): the tracked gate was RED at slice time — the zero-dependency guard (`tests/debrief-engine.test.mjs:2810-2828`) failed on fixture strings in untracked `tests/anti-rot-engine.test.mjs` (reproduced: `anti-rot-engine.test.mjs must not import external module express`); Epic 8 Story 1 repairs the guard before any acceptance run, and Story 1 here re-asserts the whole Done-when chain against the repaired gate.
- Waits on all feature epics because: the acceptance suite asserts behaviors delivered by epics 9, 12–17 and the hardened engines behind them; running it earlier would only re-report known-red stories.
- Layer files: `tests/vibecompass-acceptance.test.mjs` (new), `assets/panel.html`, `scripts/mcp-server.mjs`, `scripts/hook-runner.mjs`, `.zcode-plugin/plugin.json`, `../marketplace.json`, `skills/*/SKILL.md`, `commands/*.md` (user-facing text only).

## Release Notes (v0.5.0)

- **Release Date:** 2026-12-02
- **Release Stamp (`0.5.0`):** Synchronized across all 5 locations:
  1. `.zcode-plugin/plugin.json` (`"version": "0.5.0"`, author & surface titles `"VibeCompass"`)
  2. `scripts/mcp-server.mjs` (`serverInfo.version: "0.5.0"`, `resources/list` title `"VibeCompass"`)
  3. `assets/panel.html` (`appInfo.version: "0.5.0"`)
  4. `scripts/hook-runner.mjs` (`SessionStart` banner `[VibeCompass v0.5.0 — Calm HUD Active]`)
  5. `../marketplace.json` (`vibe-debrief` entry `"version": "0.5.0"`, `displayName: "VibeCompass"`)
- **AD-1 Compatibility Anchor Policy:** Brand-copy-only release (`VibeCompass` on all user-facing titles, copy, exports, and manifests); `vibe-debrief` slug, `ui://vibe-debrief/panel.html`, `.zcode/vibe-debrief-*.json`, `vibe_debrief_*` tools, `hooks/hooks.json`, and `.mcp.json` remain unchanged until a migration-scoped follow-up.
- **Verification Gate — Local Node (`v26.12.1`):**
  - Command: `node --version && node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs`
  - Result: **exit 0** — `753` tests across `136` suites (`751` pass, `0` fail, `2` win32 POSIX-permission skipped, `0` todo, `99992.1187ms`); `check-version-sync.mjs` reported `OK: all 4 version locations synced to 0.5.0`; `../scripts/validate.mjs` validated `bmad-companion v0.6.0`, `vibe-debrief v0.5.0`, `project-colors v0.1.0`.
- **Verification Gate — CI Node (`v22.23.5` via `fnm exec --using=22`):**
  - Command: `fnm exec --using=22 bash -c 'node --version && node --test "tests/*.test.mjs" && node scripts/check-version-sync.mjs && node ../scripts/validate.mjs'`
  - Result: **exit 0** — `753` tests across `136` suites (`751` pass, `0` fail, `2` win32 POSIX-permission skipped, `0` todo, `105757.5508ms`); `check-version-sync.mjs` reported `OK: all 4 version locations synced to 0.5.0`; `../scripts/validate.mjs` validated `bmad-companion v0.6.0`, `vibe-debrief v0.5.0`, `project-colors v0.1.0`.
- **Manual Desktop Smoke Status:** Story 18.1 `tests/vibecompass-smoke-checklist.md` human-only desktop rows remain `PENDING` (no forged initials) for HITL desktop verification prior to tag/publish.

