---
title: "VibeCompass v1 — Product Requirements Brief"
template: prd
product: VibeCompass
former_product: Vibe Debrief
version: 0.1.0
status: draft
created: "2026-11-29"
updated: "2026-11-29"
source: "_bmad-output/initiative-vibe-debrief/brainstorm-rethink-vibe-debrief-from-scratch/brainstorm-rethink-vibe-debrief-from-scratch.md"
companions:
  - "_bmad-output/initiative-vibe-debrief/brainstorm-rethink-vibe-debrief-from-scratch/.memlog.md"
  - "_bmad-output/initiative-vibe-debrief/brainstorm-wave2-anti-rot-engine/.memlog.md"
---

# VibeCompass v1 — Product Requirements Brief

> **Tagline:** *Closes the gap between AI speed and real human understanding — keeping you in calm ownership of your codebase from Day 1.*

## Table of Contents

- [Document purpose](#document-purpose) — what this brief is, its input, and its altitude
- [Identity & positioning](#identity--positioning) — why "VibeCompass", the "useless chasm" it escapes
- [North star & core problem](#north-star--core-problem) — Mental Model Sync and the four structural drivers
- [Users](#users) — who v1 serves and who it does not
- [Product oaths (rules)](#product-oaths-rules) — the three non-negotiable invariants
- [v1 requirements](#v1-requirements) — `FR-1`–`FR-14` across the five locked Must-Have pillars
- [Success metrics](#success-metrics) — `SM-1`–`SM-6`, observable and checkable
- [Constraints](#constraints) — `C1`–`C6` carried from repo policy and the intent doc
- [Non-goals (Won't Do)](#non-goals-wont-do) — cut from v1 and cut forever
- [Deferred scope](#deferred-scope) — Should (v1.1), Could (v2), and post-v1 backlog
- [Assumptions](#assumptions) — unconfirmed inferences awaiting validation
- [Open questions](#open-questions) — `OQ-1`–`OQ-5` carried into UX / Architecture
- [Done when](#done-when) — the v1 acceptance checks
- [Sources](#sources)

## Document purpose

This brief distills the completed **VibeCompass vNext Intent Doc** ([brainstorm-rethink-vibe-debrief-from-scratch.md](_bmad-output/initiative-vibe-debrief/brainstorm-rethink-vibe-debrief-from-scratch/brainstorm-rethink-vibe-debrief-from-scratch.md)) into a lean, buildable **v1** requirements set. It states WHAT v1 must do and how each requirement is shown met; it deliberately leaves HOW (stack, schema, rendering) to Architecture and UX. Scope is locked strictly to the intent doc's five **Must Have (v1 Core)** pillars; everything the intent doc parks as Should/Could/post-v1 stays out (see [Deferred scope](#deferred-scope)). Requirement ids are `FR-1`–`FR-14`; they are never reused or renumbered.

## Identity & positioning

**VibeCompass** replaces the former name **Vibe Debrief** (which read as a mandatory post-turn lecture) and bans misleading technical terms — `Decoder` (evokes cryptography), `Diff`, `Debrief`, `STE-80`, `Rungs` — from all user-facing UI. The name states the mission directly: **safe, healthy vibe-coding sessions** where the developer never loses orientation or ownership of the project. *(Intent §1, §4 Won't Do.)*

v1 exists to escape the **"Useless Chasm"**: comprehension tools get uninstalled within seconds when they fall into **generic fluff** (rewriting chat in baby talk), **raw gibberish** (unstructured technical dumps), or **stale state** (out of sync with disk). Broad developer appeal therefore requires **concrete, code-verified clarity** that stays **invisible until needed** and **works even with zero AI chat** (old code, PR reviews, unfamiliar repos). *(Intent §2.)*

## North star & core problem

**North Star — a Mental Model Sync engine:** a Project Field Guide plus a private `Explain this` side-channel that closes the gap between AI code-generation speed and durable human understanding, keeping everyday developers in calm ownership from Day 1 with zero setup and zero plugin jargon. *(Intent §2.)*

**Core problem:** coding agents optimize for passing tests fast in flat linear chat, not for keeping a human mental model synchronized with a spatial codebase. Developers scroll past unfamiliar symbols, glance at green tests, hit "continue," and quietly lose ownership while silent duplication and rot accumulate. **Four structural drivers:** (1) chat is flat linear text while codebases are spatial connected maps; (2) AI ignores what the human already knows vs. what is unfamiliar; (3) generation speed broke the natural "learn while typing" loop; (4) green tests mask hidden architectural rot and duplicate logic. *(Intent §2.)*

## Users

- **Everyday / broad-appeal developers** who must immediately understand the tool with zero onboarding and keep it enabled — the explicit goal of the rethink. *(Intent front-matter `goal`.)*
- **Solo developers crossing unfamiliar domains** who want the "why" and purpose first, not a raw technical dump, and who hesitate to ask "basic" questions in the main thread. *(Intent §5, memlog Empathy Map.)*
- **Skeptical senior developers on a routine bugfix** who want zero reading homework, silent invisibility until something risky or multi-file lands, and instant diff-level proof. *(memlog Role Playing.)*
- **Future-You / returning developers and teammate reviewers** who reopen a repo weeks later and need instant re-orientation and a short walkthrough rather than an alphabetical wall of changed files. *(Intent §5, memlog Role Playing.)*
- **Non-users (v1):** repositories of **500+ files** needing full-scale visual maps and change breakdowns — explicitly deferred to post-v1 so v1 stays lean. *(Intent §6 Deferred.)*

## Product oaths (rules)

These three invariants bend every design decision and are enforceable at review. *(Intent §3.)*

- **RULE-1 — Never lie about the code.** Every node, edge, and explanation is grounded in live git/files, carries 1-click file+line proof, and shows staleness instantly. *(Oath 1.)*
- **RULE-2 — Never waste a read.** Never repeat or paraphrase what the chat already said; zero reading homework; zero generic filler. *(Oath 2.)*
- **RULE-3 — Leave you smarter than yesterday.** Teach the real concepts and techniques used in *this* repo, tied straight to the lines implementing them. *(Oath 3, Bedrock Value: Living Project Learning.)*

## v1 requirements

Each line states what v1 makes possible and what shows it was met. The five pillars are the intent doc's locked **Must Have (v1 Core)** set. *(Intent §4.)*

### Pillar A — Day-1 Project Overview & 3 Plain Actions

- **FR-1 (Day-1 hook, zero setup):** On install, VibeCompass opens directly to a calm, one-glance overview of the user's current project — no setup wizard, no fake tutorial, no plugin vocabulary. *Met when:* a fresh install on a real repo renders the project overview as the first screen with zero configuration steps. *(Intent §1, §4 Must-2.)*
- **FR-2 (3 plain-language actions):** The overview pairs with exactly three jargon-free actions — **`Explain what just changed`** (opens the Live Change Inspector), **`Learn the concepts used here`** (opens the Project Study Guide), and **`Explain this`** (opens the private side-channel). *Met when:* all three actions are present with these exact plain labels and each opens its named surface. *(Intent §1, §4 Must-2.)*

### Pillar B — Ultra-Minimal Calm HUD + Wide On-Demand Canvas

- **FR-3 (calm HUD, wide on demand):** One focal view at a time with generous breathing room; the surface stays tiny or hidden during routine work and expands wide on demand so visual maps are genuinely readable. *Met when:* routine turns keep the HUD minimal/hidden and a single user pull expands it to a wide canvas showing one focal view. *(Intent §4 Must-1, §5.)*
- **FR-4 (visuals-first, prose on click — 30-Second Mute Test):** A clean spatial map renders first; explanations appear only when the user clicks a specific node or arrow. *Met when:* stripping all labels/copy, a 30-second silent run is still intuitively readable and trustworthy by sight alone. *(Intent §5.)*
- **FR-5 (Visual Freshness Pulse):** Freshness is legible in 0.5 seconds without words — a crisp solid border means verified-live against current git/files; a dashed dimmed outline means files changed on disk since render. *Met when:* a rendered map flips from solid to dashed-dimmed after an out-of-band disk edit, with no text needed to convey staleness. *(Intent §5.)*

### Pillar C — Live Change Inspector + 3-Notch Zoom Dial

- **FR-6 (live, zero-AI-chat grounding):** `Explain what just changed` is 100% auto-derived from live git/files and requires no AI chat, so it is equally valuable for PR reviews, legacy code, and unfamiliar open-source repos. *Met when:* the inspector produces a correct change breakdown on a repo with the AI thread disabled. *(Intent §4 Must-3, §5.)*
- **FR-7 (clickable file+line proof):** Every node and edge in the change view links directly to a real file and line so the developer can verify truth in one click. *Met when:* clicking any node or edge opens the exact file+line it represents. *(Intent §3 Oath-1, §5.)*
- **FR-8 (3-Notch Zoom Dial):** A smooth dial glides across three concrete notches — **Plain Why** (purpose, problem solved, key decision) → **Concrete Flow** (real file/symbol names with plain verbs in a clickable flow map) → **Exact Code** (the live changed lines on disk). Generic fluff is banned at all three notches. *Met when:* one change renders at all three notches, each concrete and code-anchored, with no generic filler. *(Intent §4 Must-3, §5.)*
- **FR-9 (visual freshness lock):** The change view carries a git-hash-based freshness lock with instant staleness visibility, so it never silently shows state out of sync with disk. *Met when:* a change rendered against one git hash visibly flags or refreshes once the working tree diverges. *(Intent §4 Must-3, §6 Resolved.)*

### Pillar D — Project Study Guide (Field Guide + Museum Audio Guide)

- **FR-10 (repo-anchored Study Guide):** A living Project Study Guide holds plain-language concept cards for the real techniques and patterns used in *this* project, each linked directly to the code demonstrating it — turning the codebase into a personal, code-linked textbook. It is anchored to the repo/features (not throwaway chat turns) and 100% auto-derived from git and code with zero manual maintenance. *Met when:* `Learn the concepts used here` shows concept cards that each link to live demonstrating lines and stay accurate as the repo evolves, with no user upkeep. *(Intent §3 Bedrock, §4 Must-4, §5.)*
- **FR-11 (Museum Audio Guide tap-to-inspect):** Clicking any file, symbol, or recent change yields a ~20-second plain-English curator story — why it exists, the underlying concept/technique, and what it connects to. *Met when:* tapping an arbitrary file/symbol/change produces a bounded plain-English story covering those three beats. *(Intent §4 Must-4, §5.)*

### Pillar E — Private `Explain this` Side-Channel

- **FR-12 (isolated side-channel):** `Explain this` opens a private, judgment-free Q&A drawer scoped to the active code, change, or AI reply, completely isolated from the main coding thread — so asking "why" never pollutes agent context and never embarrasses the asker. *Met when:* a question asked in the drawer leaves the main AI coding thread's context unchanged. *(Intent §4 Must-4, §5, §6 Resolved.)*
- **FR-13 (zero-memorization triggers):** Inspection is pulled, never commanded — the user clicks any confusing AI reply, file, symbol, or recent change to inspect immediately, with no slash commands or tags to remember. *Met when:* every entry point to the side-channel and inspector is a direct click on the confusing artifact, requiring no memorized trigger. *(Intent §5, memlog Reverse Brainstorming.)*

### Pillar F — Quiet-by-Default Rhythm

- **FR-14 (quiet by default):** VibeCompass is invisible on routine turns (zero popups, zero double-reading) and surfaces calmly only on **Milestone Checkpoints** (a full feature or multi-file fix lands, not every turn), **Cold-Start / Resume Recaps** (reopening a repo days or weeks later), and **Pull-on-Confusion** (the user asks). *Met when:* routine turns produce no surface, and each of the three named moments produces at most one calm, non-blocking prompt. *(Intent §4 Must-5, §5, §6 Resolved.)*

## Success metrics

Observable, checkable signals that v1 escapes the "useless chasm" and stays enabled. Numeric retention targets are not fixed by the intent doc and are tracked as `OQ-2`.

- **SM-1 (Day-1 zero-setup):** A fresh install reaches a useful, code-verified clarity moment with **zero** configuration steps and **zero** plugin jargon on screen.
- **SM-2 (30-Second Mute Test):** With labels/copy stripped, a 30-second silent run is still intuitively readable and trusted by sight alone.
- **SM-3 (0.5s freshness legibility):** Staleness-vs-live is understood in **≈0.5 seconds** without words (Visual Freshness Pulse).
- **SM-4 (20-second curator story):** Any file/symbol/change yields a bounded **≈20-second** plain-English Museum Audio Guide story.
- **SM-5 (no double-reading):** VibeCompass never repeats or paraphrases what the chat already said (RULE-2) on any surfaced turn.
- **SM-6 (quiet rhythm):** Routine/trivial turns produce **zero** proactive surfaces; only the three named moments surface.

## Constraints

- **C1 (repo policy — zero dependencies):** v1 stays zero-dependency Node ESM (`node:*` built-ins only) with a 100% self-contained, CSP-safe panel (no `eval`, `new Function`, inline `onclick`, external `<script>`/`<link>`/fetch). *(AGENTS.md; carried forward unless Architecture supersedes — see `OQ-4`.)*
- **C2 (grounding discipline):** Every explanation is grounded in live git/files with 1-click file+line proof; unrun/unverified claims never present as verified (RULE-1). *(Intent §3 Oath-1; AGENTS.md proof discipline.)*
- **C3 (jargon ban):** No internal framework or plugin jargon (`STE-80`, `Rungs`, `Diff`, `Decoder`, `Debrief`) and no personas appear in user-facing UI. *(Intent §4 Won't Do.)*
- **C4 (no blocking gates):** No pre-flight nag-gate may interrupt fast coding flow; teaching is quiet-by-default and pull-driven (FR-14). *(Intent §4 Won't Do, §6 Resolved.)*
- **C5 (no manual upkeep):** No feature may require manual dashboard maintenance or reading homework; the Guide and maps are auto-derived (FR-10, RULE-2). *(Intent §3, §4 Won't Do.)*
- **C6 (state safety):** Any persisted state (confirmed notes, side-channel history) uses the existing atomic-write path and bounded collections; runtime state/artifacts stay out of version control. *(AGENTS.md.)*

## Non-goals (Won't Do)

Cut from v1 and cut forever (from v0.4.0). *(Intent §4 Won't Do.)*

- The fixed 4-card stacked per-turn template.
- Personas (e.g., "Vibe Mentor") and internal framework/plugin jargon in user-facing UI.
- Auto-runs on trivial or routine turns.
- Repeating or paraphrasing what the chat already said.
- Blocking pre-flight nag-gates that interrupt fast coding flow.
- Any manual dashboard upkeep or reading homework.

## Deferred scope

Explicitly out of v1; recorded so the boundary is defensible and not re-litigated.

- **Should Have (v1.1 / Wave 2 — deep-dive completed in [brainstorm-wave2-anti-rot-engine](_bmad-output/initiative-vibe-debrief/brainstorm-wave2-anti-rot-engine/)):** Lit-vs-Fogged contrast / Fog-of-War Atlas; Reuse & Regret / Blast-Radius Check + Human-vs-AI tags + 1-Click Guardrails; Visual Stack-Trace Overlay. *(Intent §4 Should.)*
- **Could Have (v2):** Cross-Project Personal Concept/Skill Log; optional 1-Question Memory Check; Interactive Step-Through Simulation; Auto-Generated 3-Minute Onboarding Tours. *(Intent §4 Could.)*
- **Post-v1 backlog:** Surviving 500+ file codebases (scaling maps, change breakdowns, and the Study Guide cleanly and rapidly). *(Intent §6 Deferred.)*

## Assumptions

- **A1:** v1 reuses the existing zero-dependency Node ESM + self-contained MCP-App panel architecture and the four lifecycle hooks as its substrate, evolving rather than discarding them; the intent doc specifies product behavior, not stack. *(Inferred from AGENTS.md + Intent §4 "from v0.4.0"; confirm at Architecture — see `OQ-4`.)*
- **A2:** The Live Change Inspector and Study Guide derivation are deterministic (git/file parsing) and run with zero AI chat; only the `Explain this` side-channel Q&A and optional curator-story synthesis may call a model. *(Inferred from Intent §5 "zero AI chat required" for the inspector.)*
- **A3:** Existing constraints — atomic state writes, bounded collections, 4-location version sync, `escapeHtml` XSS discipline, memory isolation via `ZCODE_HOME_DIR` — carry into v1 unchanged. *(AGENTS.md.)*
- **A4:** "Milestone Checkpoint," "Cold-Start/Resume," and "confusion" are detectable from git/file/turn signals without user-configured thresholds; the exact heuristics are a UX/Architecture decision. *(Intent §5.)*

## Open questions

Carried into UX / Architecture / PM; none blocks writing this brief, and each gates a downstream decision. *(Intent §6.)*

- **OQ-1 (skill inference):** How does v1 silently infer which concepts a developer already knows vs. needs taught — without intrusive onboarding quizzes or condescending guesses? *(Owner: UX/PM; gates Study Guide personalization.)*
- **OQ-2 (Day-30 retention):** What makes v1 habit-forming a month in — beyond Day-1 novelty — without introducing manual maintenance? *(Owner: PM; gates SM numeric targets.)*
- **OQ-3 (edits outside chat):** How do freshness detection and the living Guide stay seamlessly synced when code changes via IDE edits, terminal commands, rebases, or teammates outside AI chat? *(Owner: Architecture; gates FR-5/FR-9 reliability.)*
- **OQ-4 (evolve vs. rebuild):** Does v1 evolve the shipped v0.4.0 codebase in place, or is it a clean-room rebuild under the VibeCompass identity? *(Owner: Architecture; gates C1/A1 and the whole build plan.)*
- **OQ-5 (model & cost routing):** Which model(s) power the `Explain this` side-channel and any curator-story synthesis, under what cost budget, and with what offline/zero-key fallback? *(Owner: Architecture; gates A2 and FR-11/FR-12 delivery.)*

## Done when

v1 is accepted when all six checks hold on a real repository.

1. A fresh install with zero setup opens to a calm project overview carrying the three exact plain actions (`FR-1`, `FR-2`), and no jargon appears anywhere in the UI (`C3`).
2. The HUD stays minimal/hidden on routine turns and expands to a wide, single-focal canvas on demand (`FR-3`); a stripped 30-second silent run is still readable (`FR-4`, `SM-2`).
3. `Explain what just changed` renders a correct breakdown with the AI thread disabled (`FR-6`), every node/edge opens its exact file+line (`FR-7`), and all three zoom notches are concrete with no fluff (`FR-8`).
4. Freshness is legible without words in ≈0.5s (`FR-5`, `SM-3`) and the git-hash lock flags or refreshes on divergence (`FR-9`).
5. The Project Study Guide shows auto-derived concept cards linked to live demonstrating code with zero upkeep (`FR-10`), and tapping any file/symbol/change yields a bounded ≈20-second curator story (`FR-11`, `SM-4`).
6. `Explain this` answers in an isolated drawer that leaves the main thread context unchanged (`FR-12`), reachable by direct click with no memorized trigger (`FR-13`); routine turns stay silent and only the three named moments surface (`FR-14`, `SM-6`).

## Sources

- **Intent doc (primary):** `_bmad-output/initiative-vibe-debrief/brainstorm-rethink-vibe-debrief-from-scratch/brainstorm-rethink-vibe-debrief-from-scratch.md` — Identity §1; North Star & Problem §2; Values & Oaths §3; Locked v1 Scope (MoSCoW) §4; Daily Experience & Rhythm §5; Resolved Tensions & Open Questions §6.
- **Intent memlog (derivation trail):** `_bmad-output/initiative-vibe-debrief/brainstorm-rethink-vibe-debrief-from-scratch/.memlog.md` — role-playing, SCAMPER, Six Hats, Empathy Map, Reverse Brainstorming, MoSCoW convergence, and the naming/onboarding lock.
- **Wave 2 deep-dive (Should-Have source):** `_bmad-output/initiative-vibe-debrief/brainstorm-wave2-anti-rot-engine/.memlog.md`.
- **Repo policy (constraints):** `AGENTS.md` — zero-dependency Node ESM, self-contained CSP-safe panel, atomic state writes, version sync, proof discipline.
