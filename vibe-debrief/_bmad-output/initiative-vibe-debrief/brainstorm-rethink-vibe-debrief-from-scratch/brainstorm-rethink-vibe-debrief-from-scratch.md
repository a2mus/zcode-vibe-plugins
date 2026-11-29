---
topic: 'Rethink Vibe Debrief from scratch: what should a coding comprehension plugin actually do and feel like during real daily work?'
goal: 'Broad developer appeal: design something everyday developers immediately understand and keep enabled'
product_name: VibeCompass
former_name: Vibe Debrief
status: complete
date: 2026-11-29
source: .memlog.md
---

# VibeCompass (formerly Vibe Debrief) — vNext Intent Doc

> **Tagline:** *Closes the gap between AI speed and real human understanding — keeping you in calm ownership of your codebase from Day 1.*

## 1. Identity, Naming & First-2-Minute Onboarding

**Why "VibeCompass":** Replaces "Vibe Debrief" (which sounded like a mandatory post-turn lecture) and avoids misleading technical terms like "Decoder" (which evokes cryptography/encoding) or "Diff" in Day-1 UI. **VibeCompass** directly expresses the mission: **safe, healthy vibe-coding sessions** where you never lose orientation or ownership of your project.

**First-2-Minute Experience (Day-1 Hook, Zero Jargon):**
- Zero setup wizard, zero fake tutorials, zero plugin vocabulary.
- Opens directly to a **calm, 1-glance overview of the user's current project** paired with **3 plain-language action buttons**:
  1. **`Explain what just changed`** — opens the live change inspector (Why -> Flow -> Code).
  2. **`Learn the concepts used here`** — opens the living Project Study Guide for this repo.
  3. **`Explain this`** — opens the private, isolated Q&A side-channel without derailing the main AI chat.

---

## 2. North Star & Core Problem Statement

**North Star:** A **Mental Model Sync engine** (Project Field Guide + `Explain this` private side-channel) that closes the gap between AI code-generation speed and durable human understanding — keeping everyday developers in calm ownership of their codebase from Day 1, with zero setup and zero plugin jargon.

**Core Problem:** Coding agents optimize for passing tests fast in flat linear chat, not for keeping a human mental model synchronized with a spatial codebase. Developers scroll past 400 lines of unfamiliar symbols, glance at green tests, hit "continue," and quietly lose ownership while silent duplication and code rot accumulate.

**Four Structural Drivers:**
- Chat is flat linear text; codebases are spatial connected maps.
- AI ignores what the human already knows vs. what is unfamiliar.
- Generation speed broke the natural "learn while typing" loop.
- Green tests mask hidden architectural rot and duplicate logic.

**The "Useless Chasm" to Escape:** Comprehension tools get uninstalled immediately when they fall into either side of the chasm — **generic fluff** (rewriting chat in baby talk) or **raw gibberish** (unstructured technical dumps) — or when they show **stale state** out of sync with disk, destroying trust in seconds. Broad developer appeal requires concrete, code-verified clarity that stays invisible until needed and works even with zero AI chat (old code, PR reviews, unfamiliar repos).

---

## 3. Non-Negotiable Values & Product Oaths

**Bedrock Value (Living Project Learning):** In every project, the developer needs living learning material sufficient to genuinely grasp the concepts and techniques used to implement *that specific project* — turning the codebase itself into a personal, code-linked textbook (**Project Study Guide**).

**Bedrock Value (Human Agency over AI Speed):** Shipping fast means nothing if the developer stops understanding their own creation; the plugin must leave the developer stronger every week they use AI.

**Core Values:**
- Real ownership & sovereignty over the codebase
- Craft & zero silent architectural rot
- Grow smarter while building
- Radical honesty over polish

**Target Daily Feelings:** Calm ownership of the app; curiosity and genuine learning; confidence nothing is rotting behind the scenes.

**Product Oaths:**
1. **Never lie about the code** — every node, edge, and explanation is grounded in live git/files with 1-click file+line proof and instant staleness visibility.
2. **Never waste a read** — never repeat what chat already said; zero reading homework; zero generic filler.
3. **Leave you smarter than yesterday** — teach the real concepts and techniques used in this repo, tied straight to the lines implementing them.

---

## 4. Locked v1 Scope (MoSCoW)

### Must Have (v1 Core)
1. **Ultra-Minimal Calm HUD + Wide On-Demand Canvas:** One focal view at a time with generous breathing room; tiny/hidden during routine work, expanding wide on demand so visual maps are genuinely readable.
2. **Day-1 Project Overview & 3 Plain Actions:** Instant calm overview of the current repo on install with 3 jargon-free actions (`Explain what just changed`, `Learn the concepts used here`, `Explain this`).
3. **Live Change Inspector (`Explain what just changed`) + 3-Notch Zoom Dial:** 100% auto-derived from live git/files (zero AI chat required), clickable file+line proof on every node/edge, visual freshness lock against disk, and a smooth **3-Notch Zoom Dial** (`Plain Why` -> `Concrete Flow` -> `Exact Code`).
4. **Project Study Guide + Private `Explain this` Side-Channel:** Repo-anchored plain-language concept cards linked directly to demonstrating code, paired with an isolated judgment-free `Explain this` Q&A drawer and a **Museum Audio Guide** tap-to-inspect flow on any file, symbol, or recent change.
5. **Quiet-by-Default Rhythm:** Invisible on routine turns; surfaces calmly only on **Milestone Checkpoints**, **Cold-Start / Resume Recaps**, and **Pull-on-Confusion**.

### Should Have (v1.1 / Wave 2 — Deep-Dive Completed in `brainstorm-wave2-anti-rot-engine/`)
- **Lit vs. Fogged visual contrast / Fog-of-War Atlas:** Understood areas brightly lit with notes; fresh unreviewed AI-written areas softly fogged until skimmed.
- **Reuse & Regret / Blast-Radius Check + Human-vs-AI Tags + 1-Click Guardrails:** Flag helper reuse vs. duplicated logic, separate intentional human choices from AI guesses, and convert caught shortcuts into permanent project rules in one click.
- **Visual Stack-Trace Overlay:** Highlight where a cryptic error broke inside the visual flow.

### Could Have (v2)
- **Cross-Project Personal Concept / Skill Log:** Stop re-explaining known concepts, surface only genuinely new ones, and optionally feed human mental-model gaps back to the coding AI.
- **Optional 1-Question Memory Check:** Voluntary 5-second "Test my understanding" toggle to lock in tricky concepts.
- **Interactive Step-Through Simulation:** Step forward/backward, test sample inputs, or toggle "what if this fails?".
- **Auto-Generated 3-Minute Onboarding Tours:** Generated from the living project map for teammates or Future-You.

### Won't Do / Cut Forever (from v0.4.0)
- Fixed 4-card stacked turn template
- Personas (e.g., "Vibe Mentor") and internal framework/plugin jargon ("STE-80", "Rungs", "Diff", "Decoder") in user-facing UI
- Auto-runs on trivial or routine turns
- Repeating or paraphrasing what the chat already said
- Blocking pre-flight nag-gates that interrupt fast coding flow
- Any manual dashboard upkeep or reading homework

---

## 5. Core Daily Experience & Timing Rhythm

**Timing Rhythm (Quiet by Default + Milestones & Pull):**
- *Routine work:* Silent and out of the way; zero popups or double-reading.
- *Milestone Checkpoints:* Steps forward calmly when a full feature or multi-file fix lands — not on every chat turn.
- *Cold-Start / Resume Recaps:* Instant re-orientation when reopening a repo days or weeks later.
- *Pull-on-Confusion:* Zero-memorization triggers (no slash commands to remember) — click any confusing AI reply, file, symbol, or recent change to inspect immediately.

**Spatial & Visual Physics (Wide On-Demand Canvas):**
- Replaces the cramped always-on sidebar with an ultra-minimal HUD that expands into a wide, breathable canvas when pulled.
- **Visuals-first, prose on click (30-Second Mute Test):** Clean spatial map first; explanations appear only when clicking a specific node or arrow.
- **Visual Freshness Pulse:** Crisp solid border = verified live against current git/files; dashed dimmed outline = files changed on disk since rendered (understood in 0.5 seconds without words).

**Product Feel (Project Field Guide + Museum Audio Guide):**
- *Project Field Guide:* Anchored to repo/features rather than throwaway chat turns; 100% auto-derived from git and code so every project automatically builds a living, always-accurate study guide to its architecture, patterns, and techniques.
- *Museum Audio Guide:* Click any file, symbol, or change like standing in front of an exhibit for a 20-second plain-English curator story — why it exists, the underlying concept/technique, and what it connects to.

**3-Notch Zoom Dial:**
1. **Plain Why** — purpose, problem solved, and key decision.
2. **Concrete Flow** — real file/symbol names with plain verbs in a clickable flow map.
3. **Exact Code** — live changed lines on disk.
*(Concrete at every notch; generic fluff is banned at all three levels.)*

**Live Repo Grounding (Zero AI Chat Required):** Reads actual files, commits, and changes directly from disk with 1-click file+line proof. Equally valuable for PR reviews, legacy code, and unfamiliar open-source repos.

**Private `Explain this` Side-Channel:** Built-in side drawer scoped to the active code, change, or AI reply, completely isolated from the main coding thread — solves both senior devs' fear of polluting agent context and solo devs' hesitation to ask basic domain questions.

---

## 6. Key Design Tensions Resolved & Remaining Open Questions

### Resolved Tensions
| Tension | Resolution |
|---|---|
| Teach-before-code vs. interrupting fast flow | Cut blocking pre-flight nags; use Quiet-by-default + Milestones, Cold-Start Recaps, and Pull-on-Confusion. |
| Throwaway per-turn cards vs. weeks-later memory | Anchor understanding to the repo, git history, and features (Project Study Guide / Field Guide), not chat turns. |
| Cramped sidebar vs. readable diagrams | Ultra-minimal Calm HUD that expands into a Wide On-Demand Canvas with one focal view at a time. |
| "Useless chasm" (fluff vs. gibberish) & stale distrust | Combine 3-Notch Zoom Dial + Git-Hash Freshness Lock + clickable file+line code proof. |
| Risk of building a second bloated dashboard | Lock v1 strictly to the Must-Have pillars; park Fog-of-War Atlas, Reuse/Regret checks, and Guardrails into Wave 2. |
| Asking "why" derailing AI context / embarrassment | Isolated private `Explain this` side-channel detached from the main coding thread. |
| Misleading jargon in branding/UI ("Debrief", "Decoder", "Diff") | Rebrand to **VibeCompass** with plain-language Day-1 actions (`Explain what just changed`, `Learn the concepts used here`, `Explain this`). |

### Open Design Questions (Carry into UX / Architecture / PM)
1. **Silently learning user skill level:** How does the plugin infer which concepts a developer already knows vs. needs taught without intrusive onboarding quizzes or condescending guesses?
2. **Day-30 retention:** What makes the plugin habit-forming a month in — beyond Day-1 novelty — without introducing manual maintenance?
3. **Edits outside chat:** How do freshness detection and the living guide stay seamlessly synced when code changes via IDE edits, terminal commands, rebases, or teammates outside AI chat?

### Deferred to Later Version (Post-v1 Backlog)
- **Surviving 500-file codebases:** Scaling visual maps, change breakdowns, and the Project Study Guide cleanly and rapidly across large 500+ file repositories (explicitly saved for a later version so v1 stays lean and focused).
