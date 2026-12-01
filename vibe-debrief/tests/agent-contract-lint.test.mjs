import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

import { PERSONAS } from "../scripts/debrief-engine.mjs";
import { REPO_ROOT } from "./helpers.mjs";

const HISTORY_HEADING_RE =
  /^(#{1,6})\s+(?:documented\s+)?(?:history|changelog|legacy\s+history|migration\s+history)\b/i;

const BANNED_AGENT_CONTRACT_PATTERNS = [
  { name: "persona", pattern: /\bpersonas?\b/i },
  { name: "proofClaims", pattern: /\bproofClaims\b/i },
  { name: "uncertaintyAudit", pattern: /\buncertaintyAudit\b/i },
  { name: "verificationChecklist", pattern: /\bverificationChecklist\b/i },
  { name: "4 cards / 4-card", pattern: /\b(?:4|four)[\s-]+cards?\b/i },
  { name: "STE-80 / STE-100 / ASD-STE100", pattern: /\b(?:asd-)?ste-?(?:80|100)\b/i },
  { name: "Rungs / 4-Rung", pattern: /\b(?:4-)?rungs?\b/i },
  { name: "Decoder", pattern: /\bdecoder\b/i },
  { name: "bugReport", pattern: /\bbugReport\b/ },
  { name: "implementationReport", pattern: /\bimplementationReport\b/ },
  { name: "explainerScenes", pattern: /\bexplainerScenes\b/ },
  {
    name: "per-turn auto-publish directive",
    pattern: /\b(?:every\s+single\s+`?vibe_debrief_publish`?|after\s+answering\s+a\s+bug\/error\s+or\s+completing\s+an\s+implementation)\b/i
  },
  ...PERSONAS.flatMap((persona) => {
    const escapedId = persona.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedName = persona.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const cleanBadge = String(persona.badge || "")
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .trim();
    const list = [
      { name: `persona id (${persona.id})`, pattern: new RegExp(`\\b${escapedId}\\b`, "i") },
      { name: `persona name (${persona.name})`, pattern: new RegExp(`\\b${escapedName}\\b`, "i") }
    ];
    if (cleanBadge) {
      const escapedBadge = cleanBadge.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      list.push({ name: `persona badge (${cleanBadge})`, pattern: new RegExp(`\\b${escapedBadge}\\b`, "i") });
    }
    return list;
  })
];

export function stripDocumentedHistorySections(markdown) {
  const lines = String(markdown || "").split(/\r?\n/);
  const kept = [];
  let skipLevel = null;

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,6})\s+/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      if (skipLevel !== null && level <= skipLevel) {
        skipLevel = null;
      }
      if (skipLevel === null && HISTORY_HEADING_RE.test(line)) {
        skipLevel = level;
        continue;
      }
    }
    if (skipLevel === null) {
      kept.push(line);
    }
  }

  return kept.join("\n");
}

export function lintAgentContractMarkdown(markdown, label = "<inline>") {
  const activeBody = stripDocumentedHistorySections(markdown);
  const violations = [];
  for (const rule of BANNED_AGENT_CONTRACT_PATTERNS) {
    const match = activeBody.match(rule.pattern);
    if (match) {
      violations.push({
        label,
        rule: rule.name,
        matched: match[0]
      });
    }
  }
  return violations;
}

function collectMarkdownFiles(dirPath) {
  const results = [];
  for (const entry of readdirSync(dirPath)) {
    const full = join(dirPath, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectMarkdownFiles(full));
    } else if (entry.toLowerCase().endsWith(".md")) {
      results.push(full);
    }
  }
  return results.sort();
}

describe("Story 13.5 — Agent-facing contract static lint & governance", () => {
  it("finds zero banned persona or per-turn 4-card publish instructions across all skills/ and commands/ files", () => {
    const files = [
      ...collectMarkdownFiles(join(REPO_ROOT, "skills")),
      ...collectMarkdownFiles(join(REPO_ROOT, "commands"))
    ];
    assert.ok(files.length >= 4, "Expected at least 4 markdown files under skills/ and commands/");

    const allViolations = [];
    for (const filePath of files) {
      const rel = relative(REPO_ROOT, filePath).replace(/\\/g, "/");
      const content = readFileSync(filePath, "utf8");
      allViolations.push(...lintAgentContractMarkdown(content, rel));
    }

    assert.deepEqual(
      allViolations,
      [],
      `Found banned persona/4-card/jargon terms in agent instructions: ${JSON.stringify(allViolations, null, 2)}`
    );
  });

  it("enforces positive rhythm-gating and plain-copy rules in skills/ and commands/", () => {
    const vdSkill = readFileSync(join(REPO_ROOT, "skills", "vibe-debrief", "SKILL.md"), "utf8");
    const eli5Skill = readFileSync(join(REPO_ROOT, "skills", "eli5", "SKILL.md"), "utf8");
    const vdCmd = readFileSync(join(REPO_ROOT, "commands", "vibe-debrief.md"), "utf8");
    const eli5Cmd = readFileSync(join(REPO_ROOT, "commands", "eli5.md"), "utf8");

    // skills/vibe-debrief/SKILL.md: all 3 named moments + quiet routine + plain copy
    assert.match(vdSkill, /moment.*milestone/i);
    assert.match(vdSkill, /cold-start/i);
    assert.match(vdSkill, /user-pull/i);
    assert.match(vdSkill, /quiet/i);
    assert.match(vdSkill, /routine/i);
    assert.match(vdSkill, /scopeSummary/);
    assert.match(vdSkill, /touchedFiles/);
    assert.match(vdSkill, /vibe_debrief_publish/);
    assert.match(vdSkill, /vibe_debrief_confirm_lesson/);
    assert.match(vdSkill, /vibe_debrief_export_html/);

    // skills/eli5/SKILL.md: explicit user-pull only + quiet routine
    assert.match(eli5Skill, /user-pull/i);
    assert.match(eli5Skill, /quiet/i);
    assert.match(eli5Skill, /vibe_debrief_publish/);

    // commands/vibe-debrief.md & commands/eli5.md
    assert.match(vdCmd, /milestone/i);
    assert.match(vdCmd, /cold-start/i);
    assert.match(vdCmd, /user-pull/i);
    assert.match(vdCmd, /vibe_debrief_publish/);

    assert.match(eli5Cmd, /user-pull/i);
    assert.match(eli5Cmd, /vibe_debrief_publish/);
  });

  it("rejects hostile synthetic markdown containing banned terms in active body while ignoring documented-history sections", () => {
    const hostileTerms = [
      "persona",
      "proofClaims",
      "uncertaintyAudit",
      "verificationChecklist",
      "4 cards",
      "STE-80",
      "Vibe Mentor",
      "bugReport",
      "implementationReport",
      "explainerScenes"
    ];

    for (const term of hostileTerms) {
      const activeDoc = `# Synthetic Skill\n\nCall vibe_debrief_publish with ${term}.\n`;
      const activeViolations = lintAgentContractMarkdown(activeDoc, `active-${term}`);
      assert.ok(
        activeViolations.length >= 1,
        `Expected active body containing "${term}" to fail static lint`
      );

      const historyOnlyDoc = [
        "# Synthetic Skill",
        "",
        "Stay quiet on routine turns and publish only on milestones.",
        "",
        "## Documented History",
        "",
        `Legacy v0.4.0 used ${term} on every turn.`,
        "",
        "### Historical Details",
        `Still inside history: ${term}.`
      ].join("\n");
      const historyViolations = lintAgentContractMarkdown(historyOnlyDoc, `history-${term}`);
      assert.deepEqual(
        historyViolations,
        [],
        `Expected "${term}" inside ## Documented History to be excluded from lint`
      );
    }

    // A non-history heading at equal or higher level resumes enforcement
    const resumedDoc = [
      "# Synthetic Skill",
      "",
      "## Documented History",
      "Old versions used persona and 4 cards.",
      "",
      "## Active Instructions",
      "Pass proofClaims on every turn."
    ].join("\n");
    const resumedViolations = lintAgentContractMarkdown(resumedDoc, "resumed-after-history");
    assert.equal(resumedViolations.length, 1);
    assert.equal(resumedViolations[0].rule, "proofClaims");
  });

  it("records the PO/Architecture v1 decision for vibe_debrief_set_persona and vibe_debrief_generate_explainer in epic-calm-hud-day1.md", () => {
    const epicPath = join(
      REPO_ROOT,
      "_bmad-output",
      "initiative-vibe-debrief",
      "tickets",
      "epic-calm-hud-day1",
      "epic-calm-hud-day1.md"
    );
    const epicDoc = readFileSync(epicPath, "utf8");

    assert.match(epicDoc, /Decision:\s*2026-12-01/i, "Epic file must carry a dated Story 13.5 decision");
    assert.match(epicDoc, /vibe_debrief_set_persona[\s\S]*REPURPOSE/i, "Decision must cover vibe_debrief_set_persona");
    assert.match(
      epicDoc,
      /vibe_debrief_generate_explainer[\s\S]*SOFT-DEPRECATE/i,
      "Decision must cover vibe_debrief_generate_explainer"
    );
    assert.doesNotMatch(
      epicDoc,
      /Unknown \(recorded on Story 5\)/,
      "Resolved Story 5 unknown must be replaced by the recorded PO/Architecture decision"
    );
  });
});
