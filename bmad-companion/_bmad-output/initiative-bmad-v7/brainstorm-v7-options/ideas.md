---
topic: BMAD Companion v7 Options & Decisions
goal: Resolve the 5 live suggestion bugs, script-execution safety rules, success targets, and high-leverage v7 enhancements for a public marketplace release
mode: partner
created: 2026-12-01T12:26
status: complete
---

- (technique) started Assumption Reversal
- (idea by coach) Assumption Reversal: stop guessing next prompts from a hardcoded catalog or chat keywords; read BMAD v7's own knowledge digest and active ticket tree directly when present
- (decision by user) Prompt fixes: use BMAD v7 routing directly (with pure-Node fallback when uv is absent), scope recommendations to active_initiative and draft docs with open sections, ignore .agents/skills and .zcode/skills git noise, and preserve folder/file paths in plain-text cleaning
- (decision by user) Script safety rule: read-only BMAD scripts auto-run; mutating or external-sync scripts require preview and confirmation plus .bak safety
- (decision by user) Release success bar: zero dead v6 prompts in v7 repos, accurate active-initiative switching plus built-vs-done and refined:false states, full v6 fallback intact, and pure-Node operation without uv
