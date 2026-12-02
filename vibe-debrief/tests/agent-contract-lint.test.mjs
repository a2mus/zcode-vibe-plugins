import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

import {
  REPO_ROOT,
  lintAgentContractMarkdown,
  stripDocumentedHistorySections
} from "./helpers.mjs";

export { lintAgentContractMarkdown, stripDocumentedHistorySections };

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
