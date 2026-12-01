import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { describe, it } from "node:test";
import { createContext, runInContext } from "node:vm";

import {
  acknowledgeRhythmSignal,
  applySte100Polish,
  assessWorkflowComplexity,
  buildDefaultDiagram,
  buildDefaultVerificationData,
  buildExplainerScenesIfComplex,
  buildFullPanelState,
  buildPlainTextScript,
  buildStage2FallbackColumns,
  buildXrayDualCodedMarkup,
  CALM_HUD_PUBLISH_CONTRACT,
  classifyFileRole,
  collectXrayTechTokens,
  computeSte100Metrics,
  confirmAndSaveLessonToZCodeMemory,
  createDefaultRhythmState,
  deriveRepoOverview,
  deriveResumeRecap,
  detectResponseType,
  discoverCheapestEnabledModels,
  discoverInstalledVisualPlugins,
  discoverLightweightGeminiModels,
  ensureDebriefEnriched,
  evaluateColdStartRhythm,
  evaluateMilestoneRhythm,
  evaluatePublishRhythm,
  evaluateStopRhythm,
  generateStandaloneHtmlArtifact,
  loadPersistedState,
  normalizeChoices,
  normalizeConcepts,
  normalizeDiagramSpec,
  normalizeHeuristicConfidence,
  normalizeMicroBlocks,
  normalizeVerdict,
  normalizeWaitingOnYou,
  normalizeXray,
  renderXrayTechHtml,
  resolveDiagramGrammar,
  RHYTHM_THRESHOLDS,
  savePersistedState,
  saveStandaloneHtmlArtifact,
  synthesizeHeuristicDebrief,
  synthesizeLaneSafeEdges,
  VALID_DIAGRAM_GRAMMARS,
  withFreshnessLock
} from "../scripts/debrief-engine.mjs";
import {
  ENGINE_PATH,
  REPO_ROOT,
  buildPanelStateFixture,
  contrastRatio,
  createTempFixture,
  createTempGitWorkspace,
  createTempHome,
  createTempWorkspace,
  extractInlineScript,
  extractStyleContent,
  memoryDirectoryFor,
  parseCssBlockVars,
  readJsonFile,
  resolveCssAliases,
  withEnv,
  withZCodeHomeDir,
  workspaceSlug
} from "./helpers.mjs";

// ============================================================================
// R1: STE-80 polish and metrics
// ============================================================================

describe("STE-80 readability engine", () => {
  it("replaces jargon with short plain verbs", () => {
    const polished = applySte100Polish(
      "  we utilize this to commence the migration in order to facilitate speed.  "
    );
    assert.equal(polished, "We use this to start the migration to help speed.");
  });

  it("collapses extra spaces and capitalizes the first letter", () => {
    assert.equal(applySte100Polish("  basically,   the   server   starts.  "), "The server starts.");
  });

  it("returns an empty string for empty and non-text input", () => {
    assert.equal(applySte100Polish(""), "");
    assert.equal(applySte100Polish("   "), "");
    assert.equal(applySte100Polish(null), "");
    assert.equal(applySte100Polish(undefined), "");
  });

  it("keeps file names and technical tokens intact", () => {
    assert.equal(
      applySte100Polish("the `auth-service.mjs` module failed."),
      "The `auth-service.mjs` module failed."
    );
  });

  it("returns safe defaults when no debrief is supplied", () => {
    assert.deepEqual(computeSte100Metrics(null), {
      score: 85,
      avgSentenceWords: 12,
      longSentenceCount: 0,
      totalWords: 20,
      estimatedReadSeconds: 15,
      grade: "STE-80"
    });
  });

  it("scores short active prose as STE-80", () => {
    const metrics = computeSte100Metrics({
      responseType: "implementation",
      tldrHeadline: "We add one panel view.",
      realWorldAnalogy: "Think of a clear dashboard.",
      implementationReport: {
        objective: "Add one panel view.",
        planAndWhy: "Keep it simple.",
        result: "The view works.",
        consequences: "No breaking change."
      }
    });

    assert.ok(metrics.score >= 80);
    assert.equal(metrics.grade, "STE-80");
    assert.equal(metrics.longSentenceCount, 0);
    assert.ok(metrics.avgSentenceWords <= 20);
    assert.ok(metrics.totalWords > 0);
    assert.ok(metrics.estimatedReadSeconds >= 15);
  });

  it("scores long jargon-heavy prose as Dense", () => {
    const denseSentence =
      "We utilize commence terminate facilitate leverage subsequently additionally furthermore moreover the migration configuration to orchestrate the end to end state machine pipeline with extra words that make this sentence very long indeed and keep going until it is definitely over the limit for readability and clarity in every possible way for all readers.";
    const metrics = computeSte100Metrics({
      responseType: "bug",
      tldrHeadline: denseSentence,
      realWorldAnalogy: denseSentence,
      bugReport: {
        cause: denseSentence,
        plan: denseSentence,
        successSummary: denseSentence,
        consequences: denseSentence
      }
    });

    assert.ok(metrics.score < 65);
    assert.equal(metrics.grade, "Dense");
    assert.ok(metrics.longSentenceCount >= 1);
    assert.ok(metrics.estimatedReadSeconds > 15);
  });

  it("reads bugReport text for bug turns and implementationReport text otherwise", () => {
    const jargon = "We utilize commence terminate facilitate leverage subsequently additionally furthermore moreover.";
    const base = { tldrHeadline: "Fix one bug.", realWorldAnalogy: "Picture a wire." };
    const bugMetrics = computeSte100Metrics({
      ...base,
      responseType: "bug",
      bugReport: { cause: jargon, plan: jargon, successSummary: jargon, consequences: jargon }
    });
    const implementationMetrics = computeSte100Metrics({
      ...base,
      responseType: "implementation",
      implementationReport: {
        objective: "We add one view.",
        planAndWhy: "We use one file.",
        result: "It works well.",
        consequences: "No impact here."
      }
    });

    assert.ok(bugMetrics.totalWords > 0);
    assert.ok(implementationMetrics.totalWords > 0);
    assert.ok(bugMetrics.score < implementationMetrics.score);
  });
});

// ============================================================================
// R1: File-role and risk classification
// ============================================================================

describe("classifyFileRole", () => {
  const cases = [
    ["src/panel.test.mjs", "Test / Verification", "low"],
    ["test/debrief-engine.test.mjs", "Test / Verification", "low"],
    ["assets/panel.html", "Visual UI / View", "medium"],
    ["src/view.tsx", "Visual UI / View", "medium"],
    ["src/widget.jsx", "Visual UI / View", "medium"],
    ["scripts/mcp-server.mjs", "Core Logic / Service", "high"],
    ["src/auth-service.mjs", "Core Logic / Service", "high"],
    ["src/state-store.mjs", "State / ViewModel", "medium"],
    ["src/engine.mjs", "Core Logic / Service", "medium"],
    ["config/settings.json", "Config / Docs", "low"],
    ["docs/README.md", "Config / Docs", "low"],
    ["assets/logo.svg", "Project File", "low"]
  ];

  for (const [filePath, expectedRole, expectedRisk] of cases) {
    it(`classifies ${filePath} as ${expectedRole}`, () => {
      const classified = classifyFileRole(filePath);
      assert.equal(classified.path, filePath);
      assert.equal(classified.role, expectedRole);
      assert.equal(classified.risk, expectedRisk);
      assert.ok(classified.shortName.length > 0);
      assert.ok(classified.icon.length > 0);
      assert.ok(classified.color.length > 0);
      assert.ok(classified.intent.length > 0);
    });
  }

  it("normalizes Windows separators before classifying", () => {
    const classified = classifyFileRole("C:\\repo\\src\\auth-service.mjs");
    assert.equal(classified.path, "C:/repo/src/auth-service.mjs");
    assert.equal(classified.shortName, "auth-service.mjs");
    assert.equal(classified.role, "Core Logic / Service");
    assert.equal(classified.risk, "high");
  });
});

// ============================================================================
// R1: Complexity gate
// ============================================================================

describe("assessWorkflowComplexity", () => {
  it("treats an empty turn as simple", () => {
    assert.deepEqual(assessWorkflowComplexity({}), {
      level: "simple",
      score: 0,
      reason: "Single-concept turn"
    });
  });

  it("keeps a focused change simple", () => {
    const complexity = assessWorkflowComplexity({
      touchedFiles: ["src/a.mjs", "src/b.mjs"]
    });
    assert.equal(complexity.level, "simple");
    assert.equal(complexity.score, 0);
    assert.equal(complexity.reason, "Focused 2-file change");
  });

  it("marks five files across five layers with a critical path as complex", () => {
    const complexity = assessWorkflowComplexity({
      touchedFiles: [
        "src/panel.html",
        "src/auth-server.mjs",
        "src/store.mjs",
        "test/panel.test.mjs",
        "config/app.json"
      ]
    });
    assert.equal(complexity.level, "complex");
    assert.equal(complexity.score, 7);
    assert.match(complexity.reason, /5 files changed/);
    assert.match(complexity.reason, /5 architectural layers/);
  });

  it("marks branching diagrams as complex", () => {
    const complexity = assessWorkflowComplexity({
      touchedFiles: ["src/a.html", "src/b.mjs"],
      diagram: {
        nodes: [{ id: "a" }, { id: "b" }, { id: "c" }],
        edges: [
          { from: "a", to: "b" },
          { from: "a", to: "c" },
          { from: "b", to: "c" }
        ]
      }
    });
    assert.equal(complexity.level, "complex");
    assert.equal(complexity.score, 4);
    assert.match(complexity.reason, /multi-branch data flow/);
  });

  it("keeps a single critical-path file simple but flags the risk", () => {
    const complexity = assessWorkflowComplexity({
      touchedFiles: ["src/auth-server.mjs"]
    });
    assert.equal(complexity.level, "simple");
    assert.equal(complexity.score, 1);
    assert.equal(complexity.reason, "critical-path file touched");
  });

  it("adds one point for architecture language without crossing the gate", () => {
    const complexity = assessWorkflowComplexity({
      touchedFiles: ["src/a.mjs", "src/b.mjs", "src/c.mjs"],
      userPrompt: "architecture"
    });
    assert.equal(complexity.level, "simple");
    assert.equal(complexity.score, 3);
    assert.equal(complexity.reason, "3 files changed");
  });

  it("adds one point for very long assistant context", () => {
    const complexity = assessWorkflowComplexity({
      assistantMessage: "x".repeat(2300)
    });
    assert.equal(complexity.level, "simple");
    assert.equal(complexity.score, 1);
    assert.equal(complexity.reason, "multi-step architecture");
  });

  it("honors an explicit complex or simple override", () => {
    assert.deepEqual(assessWorkflowComplexity({ complexityOverride: "complex" }), {
      level: "complex",
      score: 6,
      reason: "Marked complex for animated walkthrough"
    });
    assert.deepEqual(assessWorkflowComplexity({ complexityOverride: "simple" }), {
      level: "simple",
      score: 1,
      reason: "Marked simple"
    });
  });

  it("accepts already-classified file objects", () => {
    const complexity = assessWorkflowComplexity({
      touchedFiles: [classifyFileRole("src/auth-server.mjs")]
    });
    assert.equal(complexity.level, "simple");
    assert.equal(complexity.score, 1);
    assert.equal(complexity.reason, "critical-path file touched");
  });
});

// ============================================================================
// R1: Always-on diagram synthesis
// ============================================================================

describe("buildDefaultDiagram", () => {
  it("caps explicit diagrams at six nodes and sanitizes risk/status", () => {
    const explicitNodes = Array.from({ length: 8 }, (_, index) => ({
      id: `n${index + 1}`,
      label: `Node ${index + 1} ${"x".repeat(40)}`,
      risk: index === 0 ? "bogus" : "high",
      status: index === 0 ? "bogus" : "active"
    }));
    const diagram = buildDefaultDiagram(
      { responseType: "bug" },
      { nodes: explicitNodes, edges: [] }
    );

    assert.equal(diagram.nodes.length, 6);
    assert.equal(diagram.nodes[0].risk, "low");
    assert.equal(diagram.nodes[0].status, "done");
    assert.equal(diagram.nodes[1].risk, "high");
    assert.equal(diagram.nodes[1].status, "active");
    assert.equal(diagram.nodes[0].label.length, 32);
    assert.equal(diagram.diagramType, "cause-effect");

    assert.equal(diagram.edges.length, 5);
    assert.deepEqual(
      diagram.edges.map((edge) => edge.stepNumber),
      [1, 2, 3, 4, 5]
    );
    for (const edge of diagram.edges) {
      assert.ok(diagram.nodes.some((node) => node.id === edge.from));
      assert.ok(diagram.nodes.some((node) => node.id === edge.to));
    }
  });

  it("drops explicit edges that point at removed nodes", () => {
    const diagram = buildDefaultDiagram(
      { responseType: "implementation" },
      {
        nodes: [{ id: "a" }, { id: "b" }],
        edges: [
          { from: "a", to: "b" },
          { from: "a", to: "missing" },
          { from: "missing", to: "b" }
        ]
      }
    );

    assert.equal(diagram.edges.length, 1);
    assert.equal(diagram.edges[0].from, "a");
    assert.equal(diagram.edges[0].to, "b");
  });

  it("synthesizes nodes from touched files with sequential edges", () => {
    const touchedFiles = [
      "src/panel.test.mjs",
      "scripts/mcp-server.mjs",
      "src/store.mjs",
      "config/app.json",
      "src/engine.mjs"
    ].map(classifyFileRole);
    const diagram = buildDefaultDiagram({
      responseType: "implementation",
      touchedFiles
    });

    assert.equal(diagram.diagramType, "architecture");
    assert.equal(diagram.nodes.length, 5);
    assert.equal(diagram.nodes[0].id, "n-trigger");
    assert.equal(diagram.nodes[0].label, "User Goal");
    assert.deepEqual(
      diagram.nodes.slice(1).map((node) => node.label),
      ["panel.test.mjs", "mcp-server.mjs", "store.mjs", "app.json"]
    );
    assert.deepEqual(
      diagram.nodes.slice(1).map((node) => node.file),
      ["src/panel.test.mjs", "scripts/mcp-server.mjs", "src/store.mjs", "config/app.json"]
    );
    assert.equal(diagram.nodes.at(-1).status, "active");

    assert.equal(diagram.edges.length, 4);
    assert.deepEqual(
      diagram.edges.map((edge) => edge.stepNumber),
      [1, 2, 3, 4]
    );
    assert.equal(diagram.edges[0].label, "Updates");
    assert.equal(diagram.edges.at(-1).label, "Produces");
  });

  it("appends a blocked outcome node for bug turns without tests", () => {
    const touchedFiles = ["src/auth-server.mjs", "src/store.mjs"].map(classifyFileRole);
    const diagram = buildDefaultDiagram({
      responseType: "bug",
      bugReport: { succeeded: "no" },
      touchedFiles
    });

    assert.equal(diagram.diagramType, "cause-effect");
    assert.equal(diagram.nodes.length, 4);
    const outcome = diagram.nodes.at(-1);
    assert.equal(outcome.label, "Blocked");
    assert.equal(outcome.risk, "high");
    assert.equal(outcome.status, "warning");
  });

  it("caps visualFlow fallbacks at five nodes with sequential edges", () => {
    const visualFlow = Array.from({ length: 6 }, (_, index) => ({
      step: String(index + 1),
      title: `Step ${index + 1}`,
      subtitle: `Detail ${index + 1}`,
      status: index === 0 ? "warning" : "done"
    }));
    const diagram = buildDefaultDiagram({ responseType: "bug", visualFlow });

    assert.equal(diagram.nodes.length, 5);
    assert.equal(diagram.nodes[0].risk, "high");
    assert.equal(diagram.edges.length, 4);
    assert.equal(diagram.title, "Cause-to-Fix Flow Diagram");
  });

  it("always produces a diagram for a missing debrief", () => {
    const diagram = buildDefaultDiagram(null);

    assert.equal(diagram.diagramType, "state-flow");
    assert.equal(diagram.title, "Implementation Flow Diagram");
    assert.equal(diagram.nodes.length, 4);
    assert.equal(diagram.edges.length, 3);
  });

  it("uses the single touched file name in fallback diagrams", () => {
    const diagram = buildDefaultDiagram({
      responseType: "implementation",
      touchedFiles: [classifyFileRole("scripts/debrief-engine.mjs")]
    });

    assert.equal(diagram.nodes[1].label, "debrief-engine.mjs");
    assert.equal(diagram.nodes[1].file, "scripts/debrief-engine.mjs");
  });
});

// ============================================================================
// R1: Verification defaults, proof claims and uncertainty audit
// ============================================================================

describe("buildDefaultVerificationData", () => {
  it("marks a clean command as verified evidence", () => {
    const verification = buildDefaultVerificationData(
      { responseType: "implementation" },
      ["src/a.mjs"],
      true
    );

    assert.equal(verification.proofClaims[0].claim, "Latest shell command completed cleanly");
    assert.equal(verification.proofClaims[0].status, "verified");
    assert.equal(verification.proofClaims[1].claim, "Updated 1 workspace file(s)");
    assert.ok(verification.verificationChecklist.every((item) => item.id !== "chk-run-smoke"));
    assert.equal(verification.uncertaintyAudit[0].area, "Edge-case inputs");
  });

  it("keeps a failed bug turn unverified with high-risk audit entries", () => {
    const verification = buildDefaultVerificationData(
      { responseType: "bug" },
      ["src/auth-server.mjs"],
      false
    );

    assert.equal(verification.proofClaims[0].status, "unverified");
    assert.equal(verification.uncertaintyAudit[0].riskLevel, "high");
    assert.ok(
      verification.uncertaintyAudit.some((item) => item.area.includes("Critical-path file"))
    );
    assert.ok(
      verification.verificationChecklist.some(
        (item) => item.id === "chk-run-smoke" && item.risk === "high"
      )
    );
  });

  it("marks no-file turns as inferred and asks for a manual check", () => {
    const verification = buildDefaultVerificationData(
      { responseType: "implementation" },
      [],
      null
    );

    assert.equal(verification.proofClaims[0].status, "inferred");
    assert.equal(verification.uncertaintyAudit[0].riskLevel, "medium");
    assert.ok(verification.verificationChecklist.some((item) => item.id === "chk-confirm-claim"));
  });

  it("cites test coverage and drops the cross-file warning", () => {
    const verification = buildDefaultVerificationData(
      { responseType: "implementation" },
      ["src/panel.test.mjs", "src/store.mjs"],
      true
    );

    assert.ok(
      verification.proofClaims.some((claim) => claim.claim.includes("Test/spec coverage"))
    );
    assert.ok(
      !verification.uncertaintyAudit.some((item) => item.area === "Cross-file integration")
    );
  });

  it("caps every list at three entries", () => {
    const touchedFiles = Array.from(
      { length: 6 },
      (_, index) => `src/auth-server-${index}.mjs`
    );
    const verification = buildDefaultVerificationData(
      { responseType: "bug" },
      touchedFiles,
      false
    );

    assert.ok(verification.proofClaims.length <= 3);
    assert.ok(verification.uncertaintyAudit.length <= 3);
    assert.ok(verification.verificationChecklist.length <= 3);
  });
});

// ============================================================================
// R1: Complex-only explainer scenes and plain-text script
// ============================================================================

describe("explainer scene gate", () => {
  const bugDebrief = {
    responseType: "bug",
    tldrHeadline: "We utilize a cache.",
    realWorldAnalogy: "Think of a fridge.",
    bugReport: {
      cause: "The token was undefined.",
      plan: "Patch the token.",
      successSummary: "The fix holds.",
      consequences: "No side effects."
    },
    uncertaintyAudit: [{ area: "Edge cases", reason: "Check empty input." }],
    visualFlow: [
      { step: "1", title: "Root Cause", status: "done" },
      { step: "2", title: "Fix", status: "done" },
      { step: "3", title: "Verify", status: "done" },
      { step: "4", title: "Save", status: "active" }
    ]
  };

  it("returns no scenes for simple turns", () => {
    assert.deepEqual(buildExplainerScenesIfComplex(bugDebrief, { level: "simple" }), []);
  });

  it("returns no scenes when complexity is missing", () => {
    assert.deepEqual(buildExplainerScenesIfComplex(bugDebrief, null), []);
  });

  it("returns four scenes for complex turns", () => {
    const scenes = buildExplainerScenesIfComplex(bugDebrief, { level: "complex" });

    assert.equal(scenes.length, 4);
    assert.deepEqual(
      scenes.map((scene) => scene.id),
      ["scene-1", "scene-2", "scene-3", "scene-4"]
    );
    assert.deepEqual(
      scenes.map((scene) => scene.durationSec),
      [7, 8, 7, 7]
    );
    assert.deepEqual(
      scenes.map((scene) => scene.visualType),
      ["highlight-start", "pulse-flow", "highlight-end", "audit-warning"]
    );
    assert.equal(scenes[0].callout, "We use a cache.");
    assert.equal(scenes[0].title, "1. The Trigger & Root Cause");
    assert.equal(scenes[2].callout, "Status: YES");
    assert.equal(scenes[3].callout, "Edge cases");
    assert.equal(scenes[0].highlightNodeIds.length, 1);
    assert.ok(scenes[3].highlightNodeIds.length > 1);
    assert.match(scenes[3].narration, /Check empty input/);
  });

  it("forces scenes when the caller explicitly asks", () => {
    const scenes = buildExplainerScenesIfComplex(bugDebrief, { level: "simple" }, true);
    assert.equal(scenes.length, 4);
  });

  it("builds a readable plain-text script", () => {
    const scenes = buildExplainerScenesIfComplex(bugDebrief, { level: "complex" });
    const script = buildPlainTextScript(scenes);

    assert.match(script, /\[Scene 1 · 7s\] 1\. The Trigger & Root Cause/);
    assert.match(script, /\[Scene 2 · 8s\] 2\. The Fix Strategy/);
    assert.match(script, /The token was undefined\./);
    assert.match(script, /No side effects\. Watch out for: Check empty input\./);
    assert.equal(buildPlainTextScript([]), "");
    assert.equal(buildPlainTextScript(null), "");
  });
});

// ============================================================================
// R1: Response-type detection
// ============================================================================

describe("detectResponseType", () => {
  it("detects bug turns from error language", () => {
    assert.equal(detectResponseType("Fix the TypeError crash in auth", ""), "bug");
    assert.equal(detectResponseType("why is it broken", ""), "bug");
    assert.equal(
      detectResponseType("", "This failed with a TypeError exception and a stack trace."),
      "bug"
    );
  });

  it("detects implementation turns from build language", () => {
    assert.equal(detectResponseType("Implement a new panel feature", ""), "implementation");
    assert.equal(detectResponseType("", ""), "implementation");
    assert.equal(
      detectResponseType("Create a bug tracker panel feature", "Done"),
      "implementation"
    );
  });
});

// ============================================================================
// R1: Heuristic debrief synthesis
// ============================================================================

describe("synthesizeHeuristicDebrief", () => {
  it("builds a complete simple bug debrief", () => {
    const debrief = synthesizeHeuristicDebrief({
      workspaceRoot: "D:/tmp/demo-app",
      userPrompt: "Fix the TypeError crash",
      assistantMessage:
        "Root cause: the token was undefined. We patched scripts/auth-service.mjs and verified the fix.",
      touchedFiles: ["scripts/auth-service.mjs"],
      lastCommandExitZero: true
    });

    assert.equal(debrief.responseType, "bug");
    assert.equal(debrief.touchedFiles.length, 1);
    assert.equal(debrief.touchedFiles[0].role, "Core Logic / Service");
    assert.equal(debrief.touchedFiles[0].risk, "high");
    assert.equal(debrief.bugReport.succeeded, "yes");
    assert.ok(debrief.bugReport.cause.length > 0);
    assert.equal(debrief.visualFlow.length, 4);
    assert.equal(debrief.diagram.nodes.length, 4);
    assert.equal(debrief.diagram.edges.length, debrief.diagram.nodes.length - 1);
    assert.equal(debrief.complexity.level, "simple");
    assert.deepEqual(debrief.explainerScenes, []);
    assert.equal(debrief.ste100Metrics.grade, "STE-80");
    assert.ok(debrief.proofClaims.some((claim) => claim.claim.includes("completed cleanly")));
    assert.equal(debrief.lessonsLearned.length, 1);
    assert.equal(debrief.lessonsLearned[0].memoryType, "feedback");
    assert.equal(debrief.lessonsLearned[0].confirmed, false);
  });

  it("builds a complex implementation debrief with explainer scenes", () => {
    const debrief = synthesizeHeuristicDebrief({
      workspaceRoot: "D:/tmp/demo-app",
      userPrompt: "Add a new panel feature",
      assistantMessage: "We implemented the panel feature and the build succeeded.",
      touchedFiles: [
        "assets/panel.html",
        "scripts/debrief-engine.mjs",
        "tests/debrief-engine.test.mjs"
      ],
      lastCommandExitZero: true
    });

    assert.equal(debrief.responseType, "implementation");
    assert.equal(debrief.complexity.level, "complex");
    assert.equal(debrief.explainerScenes.length, 4);
    assert.equal(debrief.lessonsLearned[0].memoryType, "project");
    assert.equal(debrief.visualFlow.length, 4);
    assert.equal(debrief.diagram.nodes.length, 4);
    assert.equal(debrief.diagram.edges.length, 3);
  });

  it("honors a forced response type", () => {
    const debrief = synthesizeHeuristicDebrief({
      workspaceRoot: "D:/tmp/demo-app",
      userPrompt: "Fix the crash",
      assistantMessage: "We fixed the crash.",
      forcedType: "implementation"
    });

    assert.equal(debrief.responseType, "implementation");
    assert.ok(debrief.implementationReport.objective.length > 0);
  });

  it("keeps jargon when STE-80 polish is disabled", () => {
    const raw = synthesizeHeuristicDebrief({
      workspaceRoot: "D:/tmp/demo-app",
      userPrompt: "Implement a feature",
      assistantMessage: "We utilize the cache layer for speed.",
      forcedType: "implementation",
      ste100Enabled: false
    });
    const polished = synthesizeHeuristicDebrief({
      workspaceRoot: "D:/tmp/demo-app",
      userPrompt: "Implement a feature",
      assistantMessage: "We utilize the cache layer for speed.",
      forcedType: "implementation",
      ste100Enabled: true
    });

    assert.match(raw.tldrHeadline, /utilize/);
    assert.match(polished.tldrHeadline, /use the cache/);
  });

  it("marks a failed turn as not succeeded", () => {
    const debrief = synthesizeHeuristicDebrief({
      workspaceRoot: "D:/tmp/demo-app",
      userPrompt: "Fix the crash",
      assistantMessage: "The build failed and we could not load the module.",
      forcedType: "bug"
    });

    assert.equal(debrief.bugReport.succeeded, "no");
  });
});

// ============================================================================
// R2: Workspace state persistence, seeding and collection bounds
// ============================================================================

describe("workspace state persistence", () => {
  it("seeds a welcome debrief when no state file exists", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-state-" });

    try {
      const state = loadPersistedState(workspace.root);

      assert.equal(state.projectName, basename(workspace.root));
      assert.equal(state.workspaceRoot, workspace.root);
      assert.equal(state.activePersona, "vibe-mentor");
      assert.equal(state.ste100Enabled, true);
      assert.equal(state.turnCount, 0);
      assert.deepEqual(state.history, []);
      assert.deepEqual(state.recentTouchedFiles, []);
      assert.deepEqual(state.confirmedLessons, []);
      assert.equal(state.currentDebrief.id, "welcome-debrief");
      assert.ok(state.currentDebrief.diagram.nodes.length > 0);
      assert.ok(state.currentDebrief.diagram.edges.length > 0);
      assert.equal(workspace.exists(".zcode/vibe-debrief-state.json"), false);
    } finally {
      workspace.cleanup();
    }
  });

  it("seeds a welcome debrief when the state file is corrupt", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-state-" });

    try {
      workspace.write(".zcode/vibe-debrief-state.json", "{ this is not json");
      const state = loadPersistedState(workspace.root);

      assert.equal(state.currentDebrief.id, "welcome-debrief");
      assert.equal(state.projectName, basename(workspace.root));
      assert.deepEqual(state.history, []);
    } finally {
      workspace.cleanup();
    }
  });

  it("merges partial state over defaults and enriches the debrief", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-state-" });

    try {
      workspace.write(
        ".zcode/vibe-debrief-state.json",
        JSON.stringify({
          activePersona: "indie-founder",
          turnCount: 4,
          currentDebrief: {
            responseType: "bug",
            tldrHeadline: "Fix the crash.",
            realWorldAnalogy: "Think of a loose wire."
          }
        })
      );

      const state = loadPersistedState(workspace.root);

      assert.equal(state.activePersona, "indie-founder");
      assert.equal(state.turnCount, 4);
      assert.equal(state.projectName, basename(workspace.root));
      assert.equal(state.currentDebrief.responseType, "bug");
      assert.ok(state.currentDebrief.diagram.nodes.length > 0);
      assert.ok(state.currentDebrief.proofClaims.length > 0);
      assert.ok(state.currentDebrief.verificationChecklist.length > 0);
      assert.ok(state.currentDebrief.ste100Metrics.score > 0);
    } finally {
      workspace.cleanup();
    }
  });

  it("saves a merged patch with a fresh updatedAt timestamp", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-state-" });

    try {
      const saved = savePersistedState(workspace.root, {
        turnCount: 2,
        lastUserPrompt: "Ship the panel"
      });

      assert.equal(saved.turnCount, 2);
      assert.equal(saved.lastUserPrompt, "Ship the panel");
      assert.equal(saved.currentDebrief.id, "welcome-debrief");
      assert.match(saved.updatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

      const onDisk = readJsonFile(workspace.statePath);
      assert.deepEqual(onDisk, saved);
      assert.equal(loadPersistedState(workspace.root).turnCount, 2);
    } finally {
      workspace.cleanup();
    }
  });

  it("bounds persisted history, recent files and lessons to 15/15/50", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-state-" });

    try {
      const history = Array.from({ length: 20 }, (_, index) => ({ id: `h-${index}` }));
      const recentTouchedFiles = Array.from(
        { length: 20 },
        (_, index) => `src/f-${index}.mjs`
      );
      const confirmedLessons = Array.from({ length: 60 }, (_, index) => ({
        slug: `lesson-${index}`
      }));

      savePersistedState(workspace.root, { history, recentTouchedFiles, confirmedLessons });
      const onDisk = readJsonFile(workspace.statePath);

      assert.equal(onDisk.history.length, 15);
      assert.deepEqual(
        onDisk.history.map((entry) => entry.id),
        history.slice(0, 15).map((entry) => entry.id)
      );
      assert.equal(onDisk.recentTouchedFiles.length, 15);
      assert.deepEqual(onDisk.recentTouchedFiles, recentTouchedFiles.slice(-15));
      assert.equal(onDisk.confirmedLessons.length, 50);
      assert.equal(onDisk.confirmedLessons[0].slug, "lesson-0");
      assert.equal(onDisk.confirmedLessons.at(-1).slug, "lesson-49");
    } finally {
      workspace.cleanup();
    }
  });

  it("clamps oversized and non-array collections when loading corrupt state", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-state-" });

    try {
      workspace.write(
        ".zcode/vibe-debrief-state.json",
        JSON.stringify({
          history: Array.from({ length: 30 }, (_, index) => ({ id: `h-${index}` })),
          recentTouchedFiles: Array.from({ length: 30 }, (_, index) => `f-${index}.mjs`),
          confirmedLessons: Array.from({ length: 80 }, (_, index) => ({
            slug: `lesson-${index}`
          }))
        })
      );

      let state = loadPersistedState(workspace.root);
      assert.equal(state.history.length, 15);
      assert.equal(state.recentTouchedFiles.length, 15);
      assert.equal(state.recentTouchedFiles[0], "f-15.mjs");
      assert.equal(state.confirmedLessons.length, 50);

      workspace.write(
        ".zcode/vibe-debrief-state.json",
        JSON.stringify({
          history: "not-an-array",
          recentTouchedFiles: { bogus: true },
          confirmedLessons: null
        })
      );

      state = loadPersistedState(workspace.root);
      assert.deepEqual(state.history, []);
      assert.deepEqual(state.recentTouchedFiles, []);
      assert.deepEqual(state.confirmedLessons, []);
    } finally {
      workspace.cleanup();
    }
  });
});

// ============================================================================
// R2: Standalone HTML export escaping and output routing
// ============================================================================

const HOSTILE_TAG = '<img src=x onerror="alert(1)">';
const HOSTILE_NODE_TAG = "<img src=x>";

function parseArtifactPalettes(artifactHtml) {
  const styleText = extractStyleContent(artifactHtml);
  // Merge RAW tables before resolving so var() aliases re-evaluate per palette.
  const darkRaw = parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/);
  const lightRaw = parseCssBlockVars(
    styleText,
    /@media \(prefers-color-scheme: light\)\s*\{\s*:root\s*\{([\s\S]*?)\}/
  );
  return {
    dark: resolveCssAliases(darkRaw),
    light: resolveCssAliases({ ...darkRaw, ...lightRaw })
  };
}

function renderArtifactScript(artifactHtml, { theme = "dark", emptyComputedStyles = false } = {}) {
  const scriptSource = extractInlineScript(artifactHtml);
  const { dark, light } = parseArtifactPalettes(artifactHtml);
  let currentTable = theme === "light" ? light : dark;

  const elements = new Map();
  const canvasOps = [];
  const recordingCtx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {
      canvasOps.push({ op: "stroke", style: this.strokeStyle });
    },
    fill() {
      canvasOps.push({ op: "fill", style: this.fillStyle });
    },
    arc() {},
    rect() {},
    roundRect() {},
    fillText(text) {
      canvasOps.push({ op: "fillText", style: this.fillStyle, text: String(text) });
    },
    fillRect() {
      canvasOps.push({ op: "fillRect", style: this.fillStyle });
    }
  };
  let activeEl = null;
  const makeClassList = () => {
    const set = new Set();
    return {
      add: (...cls) => cls.forEach((c) => set.add(c)),
      remove: (...cls) => cls.forEach((c) => set.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (set.has(c)) {
            set.delete(c);
            return false;
          }
          set.add(c);
          return true;
        }
        if (force) set.add(c);
        else set.delete(c);
        return Boolean(force);
      },
      contains: (c) => set.has(c)
    };
  };
  const parseDnodes = (html) => {
    const list = [];
    for (const m of String(html || "").matchAll(/<g\s+([^>]*class="[^"]*dnode[^"]*"[^>]*)>/gi)) {
      const node = createElement("");
      for (const a of m[1].matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
        node.setAttribute(a[1], a[2].replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&"));
      }
      list.push(node);
    }
    return list;
  };
  const createElement = (id) => {
    const attrs = new Map();
    const listeners = new Map();
    let _innerHTML = "";
    let _children = [];
    const appended = [];
    const el = {
      id,
      textContent: "",
      className: "",
      classList: makeClassList(),
      style: {},
      appended,
      listeners,
      appendChild(child) {
        appended.push(child);
      },
      setAttribute(name, val) {
        attrs.set(name, String(val));
      },
      getAttribute(name) {
        return attrs.has(name) ? attrs.get(name) : null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatchEvent(ev) {
        for (const fn of listeners.get(ev.type) || []) fn.call(el, ev);
      },
      focus() {
        activeEl = el;
      },
      querySelectorAll(sel) {
        if (sel === ".dnode") return _children;
        return [];
      },
      getContext() {
        return id === "sceneCanvas" ? recordingCtx : null;
      }
    };
    Object.defineProperty(el, "innerHTML", {
      get: () => _innerHTML,
      set: (val) => {
        _innerHTML = String(val ?? "");
        if (_innerHTML === "") appended.length = 0;
        _children = parseDnodes(_innerHTML);
      }
    });
    return el;
  };
  const documentElement = { getAttribute: () => null };
  const document = {
    documentElement,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, createElement(id));
      return elements.get(id);
    },
    createElement() {
      return createElement("");
    }
  };

  const mediaListeners = [];
  const sandbox = {
    document,
    getComputedStyle() {
      return {
        getPropertyValue(prop) {
          return emptyComputedStyles ? "" : currentTable[prop] || "";
        }
      };
    },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    window: {
      matchMedia(query) {
        return {
          matches: theme === "light" && query.includes("light"),
          addEventListener(_type, fn) {
            mediaListeners.push(fn);
          },
          addListener(fn) {
            mediaListeners.push(fn);
          }
        };
      }
    }
  };

  runInContext(scriptSource, createContext(sandbox));
  return {
    elements,
    canvasOps,
    getActiveElement: () => activeEl,
    setTheme(nextTheme) {
      currentTable = nextTheme === "light" ? light : dark;
    },
    fireMediaChange() {
      for (const fn of mediaListeners) fn({ matches: currentTable === light });
    }
  };
}

describe("standalone HTML export escaping", () => {
  function buildHostileArtifact() {
    return generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        projectName: `Demo ${HOSTILE_TAG}`,
        debrief: {
          responseType: "bug",
          tldrHeadline: `Headline ${HOSTILE_TAG}`,
          realWorldAnalogy: `Analogy ${HOSTILE_TAG}`,
          bugReport: {
            cause: `Cause ${HOSTILE_TAG}`,
            plan: `Plan ${HOSTILE_TAG}`,
            succeeded: "no",
            successSummary: `Summary ${HOSTILE_TAG}`,
            consequences: `Consequences ${HOSTILE_TAG}`
          },
          proofClaims: [
            { claim: `Claim ${HOSTILE_TAG}`, evidence: `Evidence ${HOSTILE_TAG}`, status: "verified" }
          ],
          uncertaintyAudit: [
            { area: `Area ${HOSTILE_TAG}`, reason: `Reason ${HOSTILE_TAG}`, riskLevel: "high" }
          ],
          verificationChecklist: [
            {
              id: "chk-hostile",
              text: `Check ${HOSTILE_TAG}`,
              source: `Source ${HOSTILE_TAG}`,
              risk: "low",
              checked: false
            }
          ],
          diagram: {
            diagramType: "cause-effect",
            title: `Diagram ${HOSTILE_TAG}`,
            nodes: [
              {
                id: `node-${HOSTILE_NODE_TAG}`,
                label: HOSTILE_NODE_TAG,
                sublabel: `Sub ${HOSTILE_NODE_TAG}`,
                role: `Role ${HOSTILE_NODE_TAG}`,
                file: "</script><script>alert(1)</script>",
                risk: "high",
                status: "active"
              },
              {
                id: "n2",
                label: "Second",
                sublabel: "Step",
                role: "Core Logic / Service",
                file: "",
                risk: "low",
                status: "done"
              }
            ],
            edges: []
          },
          touchedFiles: [classifyFileRole(`src/${HOSTILE_NODE_TAG}.mjs`)],
          complexity: { level: "simple", score: 1, reason: "Hostile fixture" },
          explainerScenes: []
        }
      })
    );
  }

  it("escapes hostile text in headings, cards, proof and checklist markup", () => {
    const html = buildHostileArtifact();

    assert.match(html, /^<!doctype html>/);
    assert.equal(/<img\b/i.test(html), false);
    assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.equal(html.includes("</script><script>alert(1)</script>"), false);
  });

  it("escapes ampersands before angle brackets", () => {
    const html = generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: { tldrHeadline: "Fish & <chips>" }
      })
    );

    assert.ok(html.includes("Fish &amp; &lt;chips&gt;"));
  });

  it("escapes diagram nodes before the client script writes SVG innerHTML", () => {
    const html = buildHostileArtifact();
    const { elements } = renderArtifactScript(html);
    const svg = elements.get("diagramSvg");

    assert.ok(svg, "SVG target must exist");
    assert.equal(/<img\b/i.test(svg.innerHTML), false);
    assert.ok(svg.innerHTML.includes("&lt;img src=x&gt;"));
    assert.ok(svg.innerHTML.includes('data-id="node-&lt;img src=x&gt;"'));
    assert.ok(svg.innerHTML.includes("Role &lt;img src=x&gt;"));
  });

  it("escapes '<' in the embedded JSON script payload", () => {
    const html = buildHostileArtifact();
    const dataLine = html.split("\n").find((line) => line.includes("var DATA ="));

    assert.ok(dataLine, "artifact must embed a DATA payload");
    assert.equal(dataLine.includes("<"), false);
    assert.ok(dataLine.includes("\\u003c/script"));
  });

  it("stays self-contained and free of dynamic evaluation", () => {
    const html = buildHostileArtifact();

    assert.equal(/<script[^>]+src=/i.test(html), false);
    assert.equal(/<link\b/i.test(html), false);
    assert.equal(/https?:\/\//.test(html), false);
    assert.equal(html.includes("new Function"), false);
    assert.equal(html.includes("eval("), false);
  });
});

describe("standalone HTML export theme parity", () => {
  function buildThemedArtifact() {
    return generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: {
          complexity: { level: "complex", score: 5, reason: "Multi-file theme flow" },
          explainerScenes: [
            {
              title: "Trace the flow",
              narration: "Follow the accent pulse across the nodes.",
              durationSec: 7,
              highlightNodeIds: ["n2", "n4"],
              callout: "Watch the highlighted node."
            },
            { title: "Verify", narration: "Check the proof.", durationSec: 7, highlightNodeIds: [] }
          ],
          diagram: {
            diagramType: "architecture",
            title: "Themed Flow",
            nodes: [
              { id: "n1", label: "Safe", sublabel: "Verified", role: "Input", risk: "low", status: "done" },
              { id: "n2", label: "Active", sublabel: "In flight", role: "Logic", risk: "low", status: "active" },
              { id: "n3", label: "Warn", sublabel: "Medium risk", role: "State", risk: "medium", status: "done" },
              { id: "n4", label: "Danger", sublabel: "High risk", role: "Auth", risk: "high", status: "done" }
            ],
            edges: [
              { from: "n1", to: "n2", stepNumber: 1, label: "Step 1", risk: "low" },
              { from: "n2", to: "n3", stepNumber: 2, label: "Step 2", risk: "medium" },
              { from: "n3", to: "n4", stepNumber: 3, label: "Step 3", risk: "high" }
            ]
          }
        }
      })
    );
  }

  const DARK_ONLY = ["#0b0f17", "#131a26", "#182030", "#f0f6fc", "#9ba7b8", "#38bdf8", "#fb7185", "#fbbf24", "#34d399", "#2a354b"];
  const LIGHT_ONLY = ["#efeae0", "#ffffff", "#17202e", "#4c5a6d", "#0284c7", "#be123c", "#b45309", "#059669", "#f1ece1"];

  it("embeds Dark HUD :root and @media (prefers-color-scheme: light) Field Desk Light palettes", () => {
    const { dark, light } = parseArtifactPalettes(buildThemedArtifact());
    const expectedDark = {
      "--bg-app": "#090d13",
      "--bg-panel": "#121924",
      "--bg-card": "#182130",
      "--text-primary": "#e7edf6",
      "--text-secondary": "#9aa9be",
      "--accent": "#38bdf8",
      "--ok": "#34d399",
      "--warn": "#fbbf24",
      "--risk": "#fb7185",
      "--explainer-stage-bg": "#070b12",
      "--canvas-grid-line": "rgba(56,189,248,0.08)"
    };
    const expectedLight = {
      "--bg-app": "#efeae0",
      "--bg-panel": "#fbf9f4",
      "--bg-card": "#ffffff",
      "--text-primary": "#17202e",
      "--text-secondary": "#4c5a6d",
      "--accent": "#0284c7",
      "--ok": "#059669",
      "--warn": "#b45309",
      "--risk": "#be123c",
      "--explainer-stage-bg": "#f1ece1",
      "--canvas-grid-line": "rgba(2,132,199,0.08)"
    };
    for (const [token, expected] of Object.entries(expectedDark)) {
      assert.equal(dark[token], expected, `export Dark HUD token ${token} mismatch`);
    }
    for (const [token, expected] of Object.entries(expectedLight)) {
      assert.equal(light[token], expected, `export Field Desk Light token ${token} mismatch`);
    }
    // Legacy artifact aliases resolve against the active palette in both themes.
    assert.equal(dark["--bg"], "#090d13");
    assert.equal(dark["--card"], "#182130");
    assert.equal(dark["--bad"], "#fb7185");
    assert.equal(light["--bg"], "#efeae0");
    assert.equal(light["--card"], "#ffffff");
    assert.equal(light["--bad"], "#be123c");
  });

  it("meets WCAG 2.1 AA contrast floors in both export palettes", () => {
    const { dark, light } = parseArtifactPalettes(buildThemedArtifact());
    for (const [label, palette] of [["Dark HUD", dark], ["Field Desk Light", light]]) {
      for (const bgToken of ["--bg-app", "--bg-surface", "--bg-panel", "--bg-card", "--bg-elevated"]) {
        for (const textToken of ["--text-primary", "--text-secondary"]) {
          const ratio = contrastRatio(palette[textToken], palette[bgToken]);
          assert.ok(ratio >= 4.5, `${label} ${textToken} on ${bgToken} contrast ${ratio.toFixed(2)} < 4.5`);
        }
        for (const strokeToken of ["--accent", "--ok", "--warn", "--risk", "--purple", "--teal"]) {
          const ratio = contrastRatio(palette[strokeToken], palette[bgToken]);
          assert.ok(ratio >= 3.0, `${label} ${strokeToken} on ${bgToken} contrast ${ratio.toFixed(2)} < 3.0`);
        }
      }
    }
  });

  it("keeps the inline script free of hardcoded dark-only color literals", () => {
    const scriptSource = extractInlineScript(buildThemedArtifact());
    for (const literal of [...DARK_ONLY, "#070b12", "rgba(56,189,248"]) {
      assert.equal(scriptSource.includes(literal), false, `artifact script must not hardcode ${literal}`);
    }
    assert.ok(scriptSource.includes("getComputedStyle(document.documentElement)"), "artifact must resolve CSS tokens");
    assert.ok(scriptSource.includes("prefers-color-scheme: light"), "artifact must listen for OS light-mode changes");
  });

  it("renders the export SVG from resolved Dark HUD tokens under dark mode", () => {
    const { elements } = renderArtifactScript(buildThemedArtifact(), { theme: "dark" });
    const svg = elements.get("diagramSvg").innerHTML;
    // Story 6.6: the 5-grammar builder (panel parity) fills step badges and
    // station dots with --bg-app instead of the legacy single-row --bg-panel.
    for (const expected of ["#38bdf8", "#182130", "#090d13", "#e7edf6", "#9aa9be", "#fb7185", "#fbbf24", "#34d399"]) {
      assert.ok(svg.includes(expected), `dark export SVG must use token ${expected}`);
    }
    for (const literal of LIGHT_ONLY) {
      assert.equal(svg.includes(literal), false, `light-only token ${literal} leaked into dark export SVG`);
    }
  });

  it("renders the export SVG from resolved Field Desk Light tokens under light mode", () => {
    const { elements } = renderArtifactScript(buildThemedArtifact(), { theme: "light" });
    const svg = elements.get("diagramSvg").innerHTML;
    for (const expected of ["#0284c7", "#ffffff", "#efeae0", "#17202e", "#4c5a6d", "#be123c", "#b45309", "#059669"]) {
      assert.ok(svg.includes(expected), `light export SVG must use token ${expected}`);
    }
    for (const literal of DARK_ONLY) {
      assert.equal(svg.includes(literal), false, `dark-only literal ${literal} leaked into light export SVG`);
    }
  });

  it("draws the export Canvas explainer from resolved tokens in both themes", () => {
    const darkRun = renderArtifactScript(buildThemedArtifact(), { theme: "dark" });
    const darkStyles = darkRun.canvasOps.map((o) => o.style);
    assert.ok(darkRun.canvasOps.length > 0, "export canvas must draw when scenes exist");
    for (const expected of ["#070b12", "rgba(56,189,248,0.08)", "#182130", "#e7edf6", "#9aa9be", "#38bdf8", "#fbbf24"]) {
      assert.ok(darkStyles.includes(expected), `dark export canvas must use token ${expected}`);
    }

    const lightRun = renderArtifactScript(buildThemedArtifact(), { theme: "light" });
    const lightStyles = lightRun.canvasOps.map((o) => o.style);
    for (const expected of ["#f1ece1", "rgba(2,132,199,0.08)", "#ffffff", "#17202e", "#4c5a6d", "#0284c7", "#b45309"]) {
      assert.ok(lightStyles.includes(expected), `light export canvas must use token ${expected}`);
    }
    for (const literal of ["#070b12", "#131a26", "#182130", "#f0f6fc", "#9ba7b8", "#38bdf8", "#fbbf24"]) {
      assert.equal(lightStyles.includes(literal), false, `dark-only literal ${literal} leaked into light export canvas`);
    }
  });

  it("re-renders SVG and Canvas when prefers-color-scheme changes at runtime", () => {
    const run = renderArtifactScript(buildThemedArtifact(), { theme: "dark" });
    const svg = run.elements.get("diagramSvg");
    assert.ok(svg.innerHTML.includes("#38bdf8"));

    const mark = run.canvasOps.length;
    run.setTheme("light");
    run.fireMediaChange();
    assert.ok(svg.innerHTML.includes("#0284c7"), "SVG must re-render with light tokens");
    assert.ok(svg.innerHTML.includes("#ffffff"));
    assert.equal(svg.innerHTML.includes("#38bdf8"), false);

    const freshStyles = run.canvasOps.slice(mark).map((o) => o.style);
    assert.ok(freshStyles.length > 0, "media change must re-draw the canvas");
    assert.ok(freshStyles.includes("#f1ece1"), "canvas must re-draw with the light stage token");
    assert.ok(freshStyles.includes("#0284c7"));
  });

  it("includes keyboard-operable SVG nodes, focus-visible styles, and prefers-reduced-motion in standalone HTML", () => {
    const html = buildThemedArtifact();
    assert.match(html, /:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\)/i);
    assert.match(html, /@media\s*\(prefers-reduced-motion:\s*reduce\)/i);
    assert.match(html, /id="nodeInspector"[^>]*role="status"[^>]*aria-live="polite"/i);

    const run = renderArtifactScript(html, { theme: "dark" });
    const svgEl = run.elements.get("diagramSvg");
    const inspector = run.elements.get("nodeInspector");
    assert.match(svgEl.innerHTML, /class="dnode"[^>]*tabindex="0"[^>]*role="button"[^>]*aria-pressed="false"[^>]*aria-label="/i);

    // Keyboard Enter activates node, updates inspector & aria-pressed, and Space toggles off while keeping focus
    let nodes = svgEl.querySelectorAll(".dnode");
    nodes[0].dispatchEvent({ type: "keydown", key: "Enter", preventDefault() {} });
    assert.equal(inspector.classList.contains("has-selection"), true);
    assert.match(inspector.textContent, /Safe/);
    nodes = svgEl.querySelectorAll(".dnode");
    assert.equal(nodes[0].getAttribute("aria-pressed"), "true");
    assert.equal(run.getActiveElement()?.getAttribute("data-id"), "n1");

    nodes[0].dispatchEvent({ type: "keydown", key: " ", preventDefault() {} });
    assert.equal(inspector.classList.contains("has-selection"), false);
    nodes = svgEl.querySelectorAll(".dnode");
    assert.equal(nodes[0].getAttribute("aria-pressed"), "false");

    // Play/Pause toggle aria-pressed cleanly
    const playBtn = run.elements.get("btnPlayScene");
    const pauseBtn = run.elements.get("btnPauseScene");
    playBtn.dispatchEvent({ type: "click" });
    assert.equal(playBtn.getAttribute("aria-pressed"), "true");
    assert.equal(pauseBtn.getAttribute("aria-pressed"), "false");
    pauseBtn.dispatchEvent({ type: "click" });
    assert.equal(playBtn.getAttribute("aria-pressed"), "false");
    assert.equal(pauseBtn.getAttribute("aria-pressed"), "true");

    // Light-mode semantic wash overrides & dnode hover/focus stroke rules exist
    assert.match(html, /@media\s*\(prefers-color-scheme:\s*light\)[\s\S]*?\.pill\.impl[\s\S]*?color:\s*var\(--text-primary\)/i);
    assert.match(html, /\.dnode:hover rect,\s*\.dnode:focus-visible rect\s*\{\s*stroke-width:\s*2\.6;\s*\}/i);
  });

  it("toggles unmatched file chips cleanly and includes empty-diagram placeholder in standalone HTML", () => {
    const html = generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: {
          tldrHeadline: "Unmatched chip turn",
          diagram: {
            title: "Flow",
            nodes: [{ id: "n1", label: "Engine", role: "Logic", risk: "medium", file: "src/a.mjs" }],
            edges: []
          },
          touchedFiles: [
            { path: "src/a.mjs", shortName: "a.mjs", role: "Logic", risk: "medium", icon: "📄" },
            { path: "docs/extra.md", shortName: "extra.md", role: "Docs", risk: "low", icon: "📝" }
          ],
          explainerScenes: []
        }
      })
    );
    assert.match(html, /Diagram pending/);

    const run = renderArtifactScript(html, { theme: "light" });
    const chipsEl = run.elements.get("fileChips");
    const inspector = run.elements.get("nodeInspector");
    assert.equal(chipsEl.appended.length, 2);

    // Click matched chip first -> selects node n1
    chipsEl.appended[0].dispatchEvent({ type: "click" });
    assert.equal(chipsEl.appended[0].getAttribute("aria-pressed"), "true");
    assert.equal(chipsEl.appended[1].getAttribute("aria-pressed"), "false");

    // Click unmatched chip docs/extra.md -> deselects node n1, marks extra.md selected, updates inspector
    chipsEl.appended[1].dispatchEvent({ type: "click" });
    assert.equal(chipsEl.appended[0].getAttribute("aria-pressed"), "false");
    assert.equal(chipsEl.appended[1].getAttribute("aria-pressed"), "true");
    assert.match(chipsEl.appended[1].className, /\bselected\b/);
    assert.match(inspector.textContent, /docs\/extra\.md/);

    // Click unmatched chip again -> toggles off cleanly
    chipsEl.appended[1].dispatchEvent({ type: "click" });
    assert.equal(chipsEl.appended[1].getAttribute("aria-pressed"), "false");
    assert.equal(inspector.classList.contains("has-selection"), false);
  });
});

describe("saveStandaloneHtmlArtifact", () => {
  it("writes a timestamped file under the workspace artifact directory", async () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-export-" });

    try {
      const result = await withEnv({ ZCODE_VISUALIZATION_DIR: null }, () =>
        saveStandaloneHtmlArtifact(workspace.root, buildPanelStateFixture())
      );

      const expectedDir = join(workspace.root, ".zcode", "vibe-debrief-artifacts");
      assert.equal(dirname(result.filePath), expectedDir);
      assert.match(result.fileName, /^vibe-debrief-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.html$/);
      assert.ok(existsSync(result.filePath));

      const html = readFileSync(result.filePath, "utf8");
      assert.ok(html.startsWith("<!doctype html>"));
      assert.equal(result.bytes, Buffer.byteLength(html, "utf8"));
    } finally {
      workspace.cleanup();
    }
  });

  it("honors ZCODE_VISUALIZATION_DIR for the export target", async () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-export-" });
    const output = createTempWorkspace({ prefix: "vibe-debrief-output-" });

    try {
      const result = await withEnv({ ZCODE_VISUALIZATION_DIR: output.root }, () =>
        saveStandaloneHtmlArtifact(workspace.root, buildPanelStateFixture())
      );

      assert.equal(dirname(result.filePath), output.root);
      assert.ok(existsSync(result.filePath));
      assert.equal(workspace.exists(".zcode/vibe-debrief-artifacts"), false);
    } finally {
      workspace.cleanup();
      output.cleanup();
    }
  });
});

// ============================================================================
// R2: ZCode Memory lesson persistence and workspace fallback
// ============================================================================

describe("ZCode Memory lesson persistence", () => {
  it("writes a slug memory file, MEMORY.md pointer and confirmed state", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: { prefix: "vibe-debrief-memory-ws-" },
      home: { prefix: "vibe-debrief-memory-home-" }
    });

    try {
      const record = await withZCodeHomeDir(home, () =>
        confirmAndSaveLessonToZCodeMemory(workspace.root, {
          title: "We utilize cached tokens",
          summary: "We utilize the cache before network calls.",
          why: "It avoids repeated failures.",
          howToApply: "Check the cache first.",
          memoryType: "project",
          slug: "Cache First Rule"
        })
      );

      const expectedDir = memoryDirectoryFor(home, workspace.root);
      assert.equal(record.slug, "cache-first-rule");
      assert.equal(record.memoryType, "project");
      assert.equal(dirname(record.savedMemoryPath), expectedDir);
      assert.equal(record.memoryIndexPath, join(expectedDir, "MEMORY.md"));

      const memoryFile = readFileSync(record.savedMemoryPath, "utf8");
      assert.match(memoryFile, /^---\nname: cache-first-rule\n/);
      assert.match(memoryFile, /metadata:\n {2}type: project/);
      assert.match(memoryFile, /\*\*Why:\*\* It avoids repeated failures\./);
      assert.match(memoryFile, /\*\*How to apply:\*\* Check the cache first\./);
      assert.match(memoryFile, /We use the cache before network calls\./);

      const index = readFileSync(record.memoryIndexPath, "utf8");
      assert.match(
        index,
        /- \[We use cached tokens\]\(cache-first-rule\.md\) — We use the cache before network calls\./
      );

      const state = loadPersistedState(workspace.root);
      assert.equal(state.confirmedLessons.length, 1);
      assert.equal(state.confirmedLessons[0].slug, "cache-first-rule");
      assert.equal(state.confirmedLessons[0].memoryType, "project");
      const lesson = state.currentDebrief.lessonsLearned.find(
        (entry) => entry.slug === "cache-first-rule"
      );
      assert.ok(lesson);
      assert.equal(lesson.confirmed, true);
      assert.equal(lesson.savedMemoryPath, record.savedMemoryPath);
    } finally {
      cleanup();
    }
  });

  it("keeps one MEMORY.md pointer and one state record when confirming twice", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: { prefix: "vibe-debrief-memory-ws-" },
      home: { prefix: "vibe-debrief-memory-home-" }
    });

    try {
      const lesson = {
        title: "Guard the token",
        summary: "Guard the token before use.",
        slug: "guard-the-token",
        memoryType: "feedback"
      };

      const first = await withZCodeHomeDir(home, () =>
        confirmAndSaveLessonToZCodeMemory(workspace.root, lesson)
      );
      const second = await withZCodeHomeDir(home, () =>
        confirmAndSaveLessonToZCodeMemory(workspace.root, {
          ...lesson,
          summary: "Guard the token before every use."
        })
      );

      assert.equal(second.savedMemoryPath, first.savedMemoryPath);
      const index = readFileSync(second.memoryIndexPath, "utf8");
      const pointers = index
        .split(/\r?\n/)
        .filter((line) => line.includes("(guard-the-token.md)"));
      assert.equal(pointers.length, 1);
      assert.match(pointers[0], /Guard the token before every use\./);

      const state = loadPersistedState(workspace.root);
      assert.equal(
        state.confirmedLessons.filter((entry) => entry.slug === "guard-the-token").length,
        1
      );
      assert.equal(
        state.currentDebrief.lessonsLearned.filter(
          (entry) => entry.slug === "guard-the-token"
        ).length,
        1
      );
    } finally {
      cleanup();
    }
  });

  it("normalizes unknown memory types to feedback", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: { prefix: "vibe-debrief-memory-ws-" },
      home: { prefix: "vibe-debrief-memory-home-" }
    });

    try {
      const record = await withZCodeHomeDir(home, () =>
        confirmAndSaveLessonToZCodeMemory(workspace.root, {
          title: "Unknown memory type",
          summary: "Keep the default memory type.",
          slug: "unknown-type",
          memoryType: "mystery"
        })
      );

      assert.equal(record.memoryType, "feedback");
      assert.match(readFileSync(record.savedMemoryPath, "utf8"), /metadata:\n {2}type: feedback/);
    } finally {
      cleanup();
    }
  });

  it("reuses an existing project memory directory matched by slug prefix", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: { prefix: "vibe-debrief-memory-ws-" },
      home: { prefix: "vibe-debrief-memory-home-" }
    });

    try {
      const existingMemoryDir = join(
        home.memoryProjectsRoot,
        `${workspaceSlug(workspace.root)}-legacy`,
        "memory"
      );
      mkdirSync(existingMemoryDir, { recursive: true });

      const record = await withZCodeHomeDir(home, () =>
        confirmAndSaveLessonToZCodeMemory(workspace.root, {
          title: "Reuse the matched project",
          summary: "Write into the matched memory folder.",
          slug: "matched-project"
        })
      );

      assert.equal(dirname(record.savedMemoryPath), existingMemoryDir);
      assert.ok(existsSync(join(existingMemoryDir, "matched-project.md")));
    } finally {
      cleanup();
    }
  });

  it("falls back to the workspace memory directory when the home root is unusable", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: { prefix: "vibe-debrief-memory-ws-" },
      home: { prefix: "vibe-debrief-memory-home-" }
    });

    try {
      rmSync(home.memoryProjectsRoot, { recursive: true, force: true });
      writeFileSync(home.memoryProjectsRoot, "blocked", "utf8");

      const record = await withZCodeHomeDir(home, () =>
        confirmAndSaveLessonToZCodeMemory(workspace.root, {
          title: "Workspace fallback lesson",
          summary: "Write into the workspace memory folder.",
          slug: "workspace-fallback"
        })
      );

      const fallbackDir = join(workspace.root, ".zcode", "memory");
      assert.equal(dirname(record.savedMemoryPath), fallbackDir);
      assert.equal(record.memoryIndexPath, join(fallbackDir, "MEMORY.md"));
      assert.ok(existsSync(join(fallbackDir, "workspace-fallback.md")));
      assert.match(readFileSync(join(fallbackDir, "MEMORY.md"), "utf8"), /workspace-fallback\.md/);
    } finally {
      cleanup();
    }
  });
});

// ============================================================================
// R2: Lightweight Gemini model discovery against fixture config directories
// ============================================================================

describe("discoverLightweightGeminiModels", () => {
  it("ranks lightweight Gemini models, filters others and dedupes ids", async () => {
    const home = createTempHome({
      prefix: "vibe-debrief-models-home-",
      providerConfig: {
        config: {
          providerConfigRules: {
            providerRules: [
              {
                providerId: "new-provider",
                providerName: "New Provider",
                enabled: true,
                config: {
                  modelOrder: [
                    "gemini-4-argon",
                    "gemini-4-argon-high",
                    "gemini-4-argon-lite",
                    "gemini-4-image",
                    "gpt-5",
                    "gemini-4-argon"
                  ],
                  personalModelIds: ["gemini-4-argon", "gemini-3.8-flash"]
                }
              }
            ]
          }
        }
      }
    });

    try {
      const models = await withZCodeHomeDir(home, () => discoverLightweightGeminiModels());

      assert.deepEqual(
        models.map((model) => model.id),
        [
          "new-provider/gemini-4-argon",
          "new-provider/gemini-3.8-flash",
          "new-provider/gemini-4-argon-high",
          "new-provider/gemini-4-argon-lite"
        ]
      );
      assert.deepEqual(
        models.map((model) => model.score),
        [10, 10, 5, 2]
      );
      assert.equal(models[0].providerName, "New Provider");
    } finally {
      home.cleanup();
    }
  });

  it("skips disabled, hidden and keyless API providers", async () => {
    const home = createTempHome({
      prefix: "vibe-debrief-models-home-",
      providerConfig: {
        config: {
          providerConfigRules: {
            providerRules: [
              {
                providerId: "disabled",
                providerName: "Disabled",
                enabled: false,
                config: { modelOrder: ["gemini-4-argon"] }
              },
              {
                providerId: "hidden",
                providerName: "Hidden",
                config: { visibility: "hidden", modelOrder: ["gemini-4-argon"] }
              },
              {
                providerId: "keyless",
                providerName: "Keyless",
                config: {
                  access: { type: "api-key", apiKey: "   " },
                  modelOrder: ["gemini-4-argon"]
                }
              },
              {
                providerId: "keyed",
                providerName: "Keyed",
                config: {
                  access: { type: "api-key", apiKey: "sk-test" },
                  modelOrder: ["gemini-4-argon"]
                }
              },
              {
                providerId: "visible",
                providerName: "Visible",
                config: { modelOrder: ["gemini-3.8-flash"] }
              }
            ]
          }
        }
      }
    });

    try {
      const models = await withZCodeHomeDir(home, () => discoverLightweightGeminiModels());

      assert.deepEqual(
        models.map((model) => model.id),
        ["keyed/gemini-4-argon", "visible/gemini-3.8-flash"]
      );
    } finally {
      home.cleanup();
    }
  });

  it("discovers enabled account subscription models from credentials", async () => {
    const home = createTempHome({
      prefix: "vibe-debrief-models-home-",
      setting: {
        subscriptions: [
          { id: "sub-1", name: "Plan A", enabled: true },
          { id: "sub-2", name: "Plan B", enabled: false }
        ]
      },
      credentials: {
        subscriptionInfo: {
          "sub-1": {
            models: ["gemini-4-argon", { id: "gemini-3.8-flash" }, "gpt-5", "gemini-image-1"]
          },
          "sub-2": { models: ["gemini-4-argon"] }
        }
      }
    });

    try {
      const models = await withZCodeHomeDir(home, () => discoverLightweightGeminiModels());

      assert.deepEqual(
        models.map((model) => model.id),
        ["account:sub-1/gemini-4-argon", "account:sub-1/gemini-3.8-flash"]
      );
      assert.equal(models[0].providerName, "Plan A");
    } finally {
      home.cleanup();
    }
  });

  it("returns an empty list for malformed config files", async () => {
    const home = createTempHome({
      prefix: "vibe-debrief-models-home-",
      fixtures: {
        ".zcode/v2/provider_config.json": "{ broken json",
        ".zcode/v2/setting.json": "[]",
        ".zcode/v2/credentials.json": "not json"
      }
    });

    try {
      const models = await withZCodeHomeDir(home, () => discoverLightweightGeminiModels());
      assert.deepEqual(models, []);
    } finally {
      home.cleanup();
    }
  });

  it("keeps the documented default recommended model when no model is discoverable", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: { prefix: "vibe-debrief-models-ws-" },
      home: { prefix: "vibe-debrief-models-home-" }
    });

    try {
      const panelState = await withZCodeHomeDir(home, () => buildFullPanelState(workspace.root));

      assert.deepEqual(panelState.lightweightGeminiModels, []);
      assert.equal(panelState.recommendedGeminiModel, "new-provider/gemini-3.8-flash");
      assert.ok(existsSync(join(panelState.zcodeMemory.memoryDir, "MEMORY.md")) === false);
    } finally {
      cleanup();
    }
  });
});

// ============================================================================
// Story 5.1: OQ-5 additive schema enrichment & normalizers (R1 / R13)
// ============================================================================

describe("Story 5.1 — OQ-5 schema enrichment & normalizers", () => {
  it("upgrades a legacy v0.2.0 snapshot without OQ-5 fields into a valid OQ-5 debrief", () => {
    const legacySnapshot = {
      id: "legacy-debrief-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      responseType: "bug",
      persona: "vibe-mentor",
      tldrHeadline: "Fixed retry guard in webhook handler.",
      realWorldAnalogy: "Like a fuse protecting circuit boards.",
      bugReport: {
        cause: "Webhook handler retried infinitely on HTTP 500.",
        plan: "Add MAX_RETRIES <= 3 guard.",
        succeeded: "yes",
        successSummary: "Guard added and verified.",
        consequences: "Prevents retry loops."
      },
      touchedFiles: ["src/webhook.mjs", "test/webhook.test.mjs"]
    };

    const enriched = ensureDebriefEnriched(legacySnapshot);

    // Legacy fields intact
    assert.equal(enriched.id, "legacy-debrief-1");
    assert.equal(enriched.responseType, "bug");
    assert.equal(enriched.tldrHeadline, "Fixed retry guard in webhook handler.");
    assert.equal(enriched.bugReport.succeeded, "yes");
    assert.equal(enriched.touchedFiles.length, 2);

    // OQ-5 Additive fields populated with deterministic defaults
    assert.equal(enriched.verdict, "Solved");
    assert.equal(typeof enriched.waitingOnYou, "object");
    assert.ok(["choice", "action", "reply", "blocked", "none"].includes(enriched.waitingOnYou.state));
    assert.equal(typeof enriched.waitingOnYou.label, "string");
    assert.equal(typeof enriched.waitingOnYou.prompt, "string");
    assert.equal(typeof enriched.waitingOnYou.allowInlineReply, "boolean");
    assert.ok(Array.isArray(enriched.waitingOnYou.chips));
    assert.ok(enriched.waitingOnYou.chips.length <= 4);

    assert.ok(Array.isArray(enriched.choices));
    assert.equal(enriched.choices.length, 0);

    assert.equal(typeof enriched.xray, "object");
    assert.equal(typeof enriched.xray.plain.headline, "string");
    assert.ok(Array.isArray(enriched.xray.plain.summaryBullets));
    assert.equal(typeof enriched.xray.tech.headline, "string");
    assert.ok(Array.isArray(enriched.xray.tech.summaryBullets));
    assert.ok(Array.isArray(enriched.xray.tech.symbols));
    assert.ok(Array.isArray(enriched.xray.tech.paths));
    assert.ok(Array.isArray(enriched.xray.tech.commands));
    assert.ok(Array.isArray(enriched.xray.tech.exitCodes));
    assert.ok(Array.isArray(enriched.xray.tech.proofLines));

    // diagram and diagramSpec sync-aliased
    assert.equal(typeof enriched.diagramSpec, "object");
    assert.equal(enriched.diagramSpec.grammar, enriched.diagram.grammar);
    assert.equal(enriched.diagramSpec.diagramType, enriched.diagram.diagramType);
    assert.equal(enriched.diagramSpec.viewBoxWidth, 460);
    assert.ok(enriched.diagramSpec.nodes.length <= 6);
    assert.equal(enriched.diagram.nodes.length, enriched.diagramSpec.nodes.length);

    assert.ok(Array.isArray(enriched.microBlocks));
    assert.ok(enriched.microBlocks.includes("diagram"));
    assert.ok(enriched.microBlocks.includes("proof-audit"));

    assert.ok(Array.isArray(enriched.concepts));
    assert.ok(enriched.concepts.length <= 6);

    assert.equal(typeof enriched.minimalMode, "boolean");
    assert.equal(enriched.minimalMode, false);

    assert.equal(typeof enriched.heuristicConfidence, "number");
    assert.ok(enriched.heuristicConfidence >= 0 && enriched.heuristicConfidence <= 1);

    assert.equal(typeof enriched.rawQuote, "string");
    assert.equal(enriched.rawQuote, "");
  });

  it("upgrades a v0.2.0 state fixture cleanly in buildFullPanelState", () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-v020-" });

    try {
      // Write legacy v0.2.0 / v0.3.0 state JSON that completely lacks all OQ-5 fields
      workspace.write(
        ".zcode/vibe-debrief-state.json",
        JSON.stringify({
          projectName: "v020-project",
          activePersona: "vibe-mentor",
          turnCount: 2,
          currentDebrief: {
            id: "debrief-v020",
            responseType: "implementation",
            tldrHeadline: "Delivered first feature.",
            realWorldAnalogy: "Like adding a new tool to your kit.",
            implementationReport: {
              objective: "Build first feature.",
              planAndWhy: "Direct modular build.",
              result: "Feature wired and ready.",
              consequences: "No regressions."
            },
            touchedFiles: ["src/feature.mjs"]
          },
          history: [
            {
              id: "debrief-v020-hist",
              responseType: "bug",
              tldrHeadline: "Fixed startup crash.",
              bugReport: {
                cause: "Missing env var.",
                plan: "Provide default fallback.",
                succeeded: "yes",
                successSummary: "Default applied.",
                consequences: "Starts reliably."
              }
            }
          ]
        })
      );

      const panelState = buildFullPanelState(workspace.root);

      assert.equal(panelState.projectName, "v020-project");
      const current = panelState.currentDebrief;
      assert.equal(current.id, "debrief-v020");
      assert.equal(current.verdict, "Built");
      assert.equal(typeof current.waitingOnYou, "object");
      assert.ok(Array.isArray(current.waitingOnYou.chips));
      assert.ok(Array.isArray(current.choices));
      assert.equal(typeof current.xray, "object");
      assert.equal(typeof current.diagramSpec, "object");
      assert.equal(current.diagramSpec.viewBoxWidth, 460);
      assert.ok(Array.isArray(current.microBlocks));
      assert.ok(Array.isArray(current.concepts));
      assert.equal(typeof current.minimalMode, "boolean");
      assert.equal(typeof current.heuristicConfidence, "number");
      assert.equal(typeof current.rawQuote, "string");

      // History debriefs also upgraded with OQ-5 fields
      assert.equal(panelState.history.length, 1);
      const hist = panelState.history[0];
      assert.equal(hist.id, "debrief-v020-hist");
      assert.equal(hist.verdict, "Solved");
      assert.equal(typeof hist.waitingOnYou, "object");
      assert.equal(typeof hist.diagramSpec, "object");

      // Story 9.2: Legacy debrief with touchedFiles but no lock reads unlocked / degraded
      assert.equal(panelState.freshness.status, "degraded");
      assert.equal(panelState.freshness.stale, true);
      assert.equal(panelState.freshness.surfaces.currentDebrief.reason, "unlocked");
      assert.equal(panelState.freshness.surfaces.currentDebrief.lock, null);
      assert.equal(panelState.freshness.surfaces.currentDebrief.currentLock, null);
      assert.equal(current.freshness.reason, "unlocked");
      assert.equal(panelState.freshness.surfaces.history[0].status, "live");
      assert.equal(hist.freshness.status, "live");
    } finally {
      workspace.cleanup();
    }
  });

  it("enforces bounded collections on OQ-5 fields", () => {
    const oversizedConcepts = Array.from({ length: 9 }, (_, idx) => ({
      slug: `concept-${idx + 1}`,
      label: `Concept ${idx + 1}`,
      techSymbol: `sym${idx + 1}()`,
      targetPlugin: "visualize",
      stage1: { definition: "Def", analogy: "Ana" },
      stage2: { howItWorks: "Works" },
      stage2Prompt: "Prompt"
    }));

    const oversizedChips = Array.from({ length: 8 }, (_, idx) => ({
      id: `chip-${idx + 1}`,
      key: `${idx + 1}`,
      label: `Action ${idx + 1}`,
      messagePrompt: `Run ${idx + 1}`
    }));

    const oversizedNodes = Array.from({ length: 10 }, (_, idx) => ({
      id: `n${idx + 1}`,
      label: `Node ${idx + 1}`
    }));

    const enriched = ensureDebriefEnriched({
      responseType: "implementation",
      tldrHeadline: "Bounded collections test.",
      concepts: oversizedConcepts,
      waitingOnYou: {
        state: "action",
        label: "Verify / Run",
        prompt: "Run checks",
        chips: oversizedChips
      },
      diagramSpec: {
        grammar: "sequence",
        title: "Large Sequence",
        nodes: oversizedNodes,
        edges: []
      },
      rawQuote: "Q".repeat(400)
    });

    assert.equal(enriched.concepts.length, 6, "concepts must be capped at <= 6");
    assert.equal(enriched.waitingOnYou.chips.length, 4, "waitingOnYou.chips must be capped at <= 4");
    assert.equal(enriched.diagramSpec.nodes.length, 6, "diagramSpec.nodes must be capped at <= 6");
    assert.equal(enriched.diagram.nodes.length, 6, "diagram.nodes must be capped at <= 6");
    assert.equal(enriched.rawQuote.length, 280, "rawQuote must be capped at <= 280 chars");
  });

  it("preserves and normalizes caller-supplied OQ-5 fields", () => {
    const debriefInput = {
      responseType: "implementation",
      tldrHeadline: "Configured rate limiter with token bucket algorithm.",
      verdict: "Planned",
      minimalMode: true,
      heuristicConfidence: 0.88,
      rawQuote: "Rate limiter configured with capacity=100.",
      xray: {
        plain: {
          headline: "Configured rate limiter with token bucket algorithm.",
          summaryBullets: ["Tokens refill at 10/sec.", "Burst capacity set to 100."]
        },
        tech: {
          headline: "Configured TokenBucket in src/limiter.mjs.",
          summaryBullets: ["Added refillTimer and atomic decrement."],
          symbols: ["TokenBucket", "refillTimer"],
          paths: ["src/limiter.mjs"],
          commands: ["node --test test/limiter.test.mjs"],
          exitCodes: [0],
          proofLines: ["PASS test/limiter.test.mjs"]
        }
      },
      waitingOnYou: {
        state: "reply",
        label: "Answer Question",
        prompt: "Choose token bucket storage adapter.",
        allowInlineReply: true,
        chips: [
          {
            id: "act-1",
            key: "1",
            label: "Use In-Memory",
            techLabel: "MemoryAdapter",
            messagePrompt: "Use in-memory adapter."
          }
        ]
      },
      choices: [
        {
          id: "choice-1",
          key: "A",
          title: "In-Memory Adapter",
          plainSubtext: "Fastest option with zero network overhead.",
          techSubtext: "new MemoryStore()",
          messagePrompt: "Option A: In-Memory Adapter",
          picked: true,
          tradeOffs: [
            { label: "Speed", score: 95 },
            { label: "Persistence", score: 20 }
          ]
        }
      ],
      diagramSpec: {
        grammar: "flow-diff",
        title: "Rate Limiter Flow",
        techTitle: "src/limiter.mjs::TokenBucket FlowDiff",
        viewBoxWidth: 460,
        groups: [{ id: "g1", label: "Core", lane: "engine" }],
        nodes: [
          {
            id: "n1",
            label: "Client Request",
            techLabel: "req: IncomingMessage",
            sublabel: "Incoming call",
            role: "Input",
            file: "src/limiter.mjs",
            risk: "low",
            status: "done",
            lane: "engine",
            branch: "main"
          }
        ],
        edges: [
          {
            from: "n1",
            to: "n1",
            stepNumber: 1,
            label: "Check token",
            techLabel: "tryConsume()",
            risk: "low",
            animated: true
          }
        ]
      },
      microBlocks: ["unclear", "choices", "diagram", "proof-audit", "concepts", "lessons"],
      concepts: [
        {
          slug: "token-bucket",
          label: "Token Bucket",
          techSymbol: "TokenBucket.tryConsume()",
          targetPlugin: "vectorcraft",
          stage1: {
            definition: "Rate limiting algorithm that accumulates tokens over time.",
            analogy: "Like a bucket collecting drops of water under a tap.",
            microVisualSpec: {
              type: "loop-3node",
              nodes: ["Refill", "Bucket", "Consume"]
            }
          },
          stage2: {
            howItWorks: "Replenishes tokens periodically up to max burst limit.",
            keyTradeOff: "Low memory overhead vs. state persistence across restarts.",
            inYourCodebase: "Implemented in src/limiter.mjs."
          },
          stage2Prompt: "Diagram the token refill loop and consumption check."
        }
      ],
      proofClaims: [
        {
          claim: "Token bucket test passes",
          evidence: "test/limiter.test.mjs",
          detail: "assert.equal(limiter.tryConsume(1), true)",
          status: "verified"
        }
      ]
    };

    const enriched = ensureDebriefEnriched(debriefInput);

    assert.equal(enriched.verdict, "Planned");
    assert.equal(enriched.minimalMode, true);
    assert.equal(enriched.heuristicConfidence, 0.88);
    assert.equal(enriched.rawQuote, "Rate limiter configured with capacity=100.");

    assert.equal(enriched.xray.plain.headline, debriefInput.xray.plain.headline);
    assert.deepEqual(enriched.xray.plain.summaryBullets, debriefInput.xray.plain.summaryBullets);
    assert.deepEqual(enriched.xray.tech.symbols, ["TokenBucket", "refillTimer"]);
    assert.deepEqual(enriched.xray.tech.paths, ["src/limiter.mjs"]);
    assert.deepEqual(enriched.xray.tech.commands, ["node --test test/limiter.test.mjs"]);
    assert.deepEqual(enriched.xray.tech.exitCodes, [0]);

    assert.equal(enriched.waitingOnYou.state, "reply");
    assert.equal(enriched.waitingOnYou.allowInlineReply, true);
    assert.equal(enriched.waitingOnYou.chips[0].techLabel, "MemoryAdapter");

    assert.equal(enriched.choices.length, 1);
    assert.equal(enriched.choices[0].tradeOffs[0].score, 95);

    assert.equal(enriched.diagramSpec.grammar, "flow-diff");
    assert.equal(enriched.diagramSpec.techTitle, "src/limiter.mjs::TokenBucket FlowDiff");
    assert.equal(enriched.diagramSpec.nodes[0].techLabel, "req: IncomingMessage");
    assert.equal(enriched.diagramSpec.nodes[0].lane, "engine");
    assert.equal(enriched.diagramSpec.edges[0].techLabel, "tryConsume()");
    assert.equal(enriched.diagramSpec.edges[0].animated, true);

    assert.deepEqual(enriched.microBlocks, ["unclear", "choices", "diagram", "proof-audit", "concepts", "lessons"]);

    assert.equal(enriched.concepts.length, 1);
    assert.equal(enriched.concepts[0].targetPlugin, "vectorcraft");
    assert.equal(enriched.concepts[0].stage1.microVisualSpec.type, "loop-3node");

    assert.equal(enriched.proofClaims[0].detail, "assert.equal(limiter.tryConsume(1), true)");
  });

  it("derives deterministic defaults for bug failures and choice waiting states", () => {
    // Failing bug turn
    const failedBug = ensureDebriefEnriched({
      responseType: "bug",
      tldrHeadline: "Crash in auth module.",
      bugReport: {
        cause: "Token was null.",
        plan: "Add null check.",
        succeeded: "no"
      }
    });
    assert.equal(failedBug.verdict, "Blocked");
    assert.equal(failedBug.waitingOnYou.state, "blocked");
    assert.equal(failedBug.heuristicConfidence, 0.45);
    assert.ok(failedBug.microBlocks.includes("unclear"));

    // Choices without explicit waitingOnYou
    const choiceTurn = ensureDebriefEnriched({
      responseType: "implementation",
      tldrHeadline: "Proposed architectural paths.",
      choices: [
        { key: "A", title: "Option A" },
        { key: "B", title: "Option B" }
      ]
    });
    assert.equal(choiceTurn.waitingOnYou.state, "choice");
    assert.equal(choiceTurn.waitingOnYou.chips.length, 2);
    assert.equal(choiceTurn.waitingOnYou.chips[0].key, "A");
    assert.equal(choiceTurn.waitingOnYou.chips[1].key, "B");
    assert.ok(choiceTurn.microBlocks.includes("choices"));
  });
});

// ============================================================================
// Story 5.2: 5-grammar diagramSpec normalizer & lane-safe edge synthesis (R2 / AD-14)
// ============================================================================

describe("Story 5.2 — 5-grammar diagramSpec normalizer & lane-safe edges", () => {
  const laneNodes = [
    { id: "b1", label: "Old Guard", lane: "before", risk: "high", status: "warning" },
    { id: "b2", label: "Retry Loop", lane: "before", risk: "medium", status: "done" },
    { id: "a1", label: "New Guard", lane: "after", risk: "low", status: "done" },
    { id: "a2", label: "Verified Fix", lane: "after", risk: "low", status: "active" }
  ];

  it("normalizes all 5 grammars with <= 6 nodes, viewBoxWidth 460, and numbered edges", () => {
    assert.deepEqual(VALID_DIAGRAM_GRAMMARS, ["sequence", "flow-diff", "subway-map", "before-after", "decision-tree"]);

    for (const grammar of VALID_DIAGRAM_GRAMMARS) {
      const oversizedNodes = Array.from({ length: 9 }, (_, idx) => ({
        id: `n${idx + 1}`,
        label: `Node ${idx + 1}`,
        techLabel: `sym${idx + 1}()`,
        ...(grammar === "before-after" ? { lane: idx < 5 ? "before" : "after" } : {}),
        ...(grammar === "decision-tree" ? { branch: idx % 2 === 0 ? "yes" : "no" } : {})
      }));
      const enriched = ensureDebriefEnriched({
        responseType: "implementation",
        tldrHeadline: `Grammar ${grammar} normalization.`,
        diagramSpec: { grammar, title: `Spec ${grammar}`, nodes: oversizedNodes, edges: [] }
      });

      const spec = enriched.diagramSpec;
      assert.equal(spec.grammar, grammar, `grammar ${grammar} must be preserved`);
      assert.equal(spec.diagramType, grammar, `diagramType must mirror the normalized grammar`);
      assert.equal(spec.viewBoxWidth, 460, "viewBoxWidth must be fixed at 460");
      assert.equal(spec.nodes.length, 6, "nodes must be capped at <= 6");
      assert.ok(Array.isArray(spec.groups));
      assert.ok(spec.edges.length > 0, "omitted edges must be auto-synthesized");
      assert.deepEqual(
        spec.edges.map((e) => e.stepNumber),
        spec.edges.map((_, idx) => idx + 1),
        "edges must be numbered sequentially 1..N"
      );
      for (const edge of spec.edges) {
        assert.equal(typeof edge.animated, "boolean", "every edge must carry an animated boolean");
        assert.ok(spec.nodes.some((n) => n.id === edge.from));
        assert.ok(spec.nodes.some((n) => n.id === edge.to));
      }
      // Sync alias: legacy debrief.diagram mirrors every normalized field.
      assert.equal(enriched.diagram.grammar, spec.grammar);
      assert.equal(enriched.diagram.diagramType, spec.diagramType);
      assert.equal(enriched.diagram.viewBoxWidth, spec.viewBoxWidth);
      assert.equal(enriched.diagram.nodes.length, spec.nodes.length);
      assert.equal(enriched.diagram.edges.length, spec.edges.length);
    }
  });

  it("maps legacy diagramType deterministically to the 5-grammar set (4-to-5)", () => {
    const cases = [
      ["sequence", "sequence"],
      ["state-flow", "flow-diff"],
      ["cause-effect", "before-after"],
      ["architecture", "subway-map"],
      [undefined, "subway-map"]
    ];
    for (const [legacyType, expected] of cases) {
      const spec = normalizeDiagramSpec({
        ...(legacyType ? { diagramType: legacyType } : {}),
        nodes: [{ id: "a" }, { id: "b" }],
        edges: []
      });
      assert.equal(spec.grammar, expected, `legacy ${legacyType} must map to ${expected}`);
      assert.equal(spec.diagramType, expected);
      assert.equal(resolveDiagramGrammar({ diagramType: legacyType }), expected);
    }

    // End-to-end: a v0.2.0 legacy diagram without grammar upgrades in enrichment.
    const enriched = ensureDebriefEnriched({
      responseType: "bug",
      tldrHeadline: "Legacy cause-effect upgrade.",
      diagram: {
        diagramType: "cause-effect",
        title: "Legacy Bug Flow",
        nodes: [{ id: "n1", label: "Cause" }, { id: "n2", label: "Fix" }],
        edges: [{ from: "n1", to: "n2", stepNumber: 1, label: "Patched", risk: "low" }]
      }
    });
    assert.equal(enriched.diagramSpec.grammar, "before-after");
    assert.equal(enriched.diagram.grammar, "before-after");
    assert.equal(enriched.diagramSpec.title, "Legacy Bug Flow");
  });

  it("forces decision-tree when choices >= 2 or diagramType is decision-tree", () => {
    const twoChoices = [{ key: "A", title: "Option A" }, { key: "B", title: "Option B" }];
    const spec = normalizeDiagramSpec(
      { diagramType: "architecture", nodes: [{ id: "a" }, { id: "b" }], edges: [] },
      { choices: twoChoices }
    );
    assert.equal(spec.grammar, "decision-tree");

    const explicit = normalizeDiagramSpec({ diagramType: "decision-tree", nodes: [{ id: "a" }], edges: [] });
    assert.equal(explicit.grammar, "decision-tree");

    // One choice must NOT force decision-tree.
    const single = normalizeDiagramSpec(
      { diagramType: "architecture", nodes: [{ id: "a" }], edges: [] },
      { choices: [{ key: "A", title: "Only option" }] }
    );
    assert.equal(single.grammar, "subway-map");

    const enriched = ensureDebriefEnriched({
      responseType: "implementation",
      tldrHeadline: "Two architectural paths proposed.",
      choices: twoChoices,
      diagram: { diagramType: "architecture", nodes: [{ id: "n1", label: "Fork" }], edges: [] }
    });
    assert.equal(enriched.diagramSpec.grammar, "decision-tree");
    assert.equal(enriched.diagram.grammar, "decision-tree");
  });

  it("synthesizes lane-safe before-after edges without cross-lane bridges", () => {
    const spec = normalizeDiagramSpec({ grammar: "before-after", nodes: laneNodes, edges: [] });
    assert.equal(spec.grammar, "before-after");
    assert.deepEqual(
      spec.edges.map((e) => [e.from, e.to]),
      [["b1", "b2"], ["a1", "a2"]],
      "edges must chain within each lane and never bridge before -> after"
    );
    assert.deepEqual(spec.edges.map((e) => e.stepNumber), [1, 2]);

    // Direct helper: 3 before + 3 after nodes yield 2 + 2 intra-lane edges.
    const sixNodes = [
      { id: "b1", lane: "before" }, { id: "b2", lane: "before" }, { id: "b3", lane: "before" },
      { id: "a1", lane: "after" }, { id: "a2", lane: "after" }, { id: "a3", lane: "after" }
    ];
    const edges = synthesizeLaneSafeEdges(sixNodes, "before-after");
    assert.deepEqual(edges.map((e) => [e.from, e.to]), [["b1", "b2"], ["b2", "b3"], ["a1", "a2"], ["a2", "a3"]]);
    assert.deepEqual(synthesizeLaneSafeEdges([{ id: "solo", lane: "before" }], "before-after"), []);

    // End-to-end through enrichment with a legacy cause-effect spec carrying lanes.
    const enriched = ensureDebriefEnriched({
      responseType: "bug",
      tldrHeadline: "Before and after the guard fix.",
      diagramSpec: { diagramType: "cause-effect", nodes: laneNodes, edges: [] }
    });
    assert.equal(enriched.diagramSpec.grammar, "before-after");
    for (const edge of enriched.diagramSpec.edges) {
      const fromLane = enriched.diagramSpec.nodes.find((n) => n.id === edge.from)?.lane;
      const toLane = enriched.diagramSpec.nodes.find((n) => n.id === edge.to)?.lane;
      assert.equal(fromLane, toLane, "no synthesized edge may cross lanes");
    }
  });

  it("drops explicit cross-lane edges in before-after and renumbers the rest", () => {
    const spec = normalizeDiagramSpec({
      grammar: "before-after",
      nodes: laneNodes,
      edges: [
        { from: "b1", to: "b2", stepNumber: 7, label: "Within before", risk: "low" },
        { from: "b2", to: "a1", stepNumber: 8, label: "Cross-lane bridge", risk: "high" },
        { from: "a1", to: "a2", stepNumber: 9, label: "Within after", risk: "low" },
        { from: "a2", to: "b1", stepNumber: 10, label: "Reverse bridge", risk: "low" }
      ]
    });
    assert.deepEqual(spec.edges.map((e) => [e.from, e.to]), [["b1", "b2"], ["a1", "a2"]]);
    assert.deepEqual(spec.edges.map((e) => e.stepNumber), [1, 2]);
  });

  it("keeps full sequential chains for non-before-after grammars even with lanes", () => {
    const spec = normalizeDiagramSpec({ grammar: "subway-map", nodes: laneNodes, edges: [] });
    assert.deepEqual(
      spec.edges.map((e) => [e.from, e.to]),
      [["b1", "b2"], ["b2", "a1"], ["a1", "a2"]],
      "lane safety only constrains before-after synthesis"
    );
    assert.deepEqual(
      synthesizeLaneSafeEdges(laneNodes, "sequence").map((e) => [e.from, e.to]),
      [["b1", "b2"], ["b2", "a1"], ["a1", "a2"]]
    );
  });

  it("fixes viewBoxWidth at 460 and normalizes groups, techLabel, lane, branch, animated", () => {
    const spec = normalizeDiagramSpec({
      grammar: "subway-map",
      title: "Plain Title",
      techTitle: "src/engine.mjs::normalizeDiagramSpec",
      viewBoxWidth: 900,
      groups: [{ id: "g1", label: "Core", lane: "engine" }, { label: "No Id" }],
      nodes: [
        { id: "n1", label: "Entry", techLabel: "normalizeDiagramSpec()", lane: "engine", branch: "main", risk: "bogus", status: "bogus" }
      ],
      edges: []
    });
    assert.equal(spec.viewBoxWidth, 460, "caller viewBoxWidth must be pinned to 460");
    assert.deepEqual(spec.groups, [
      { id: "g1", label: "Core", lane: "engine" },
      { id: "g2", label: "No Id", lane: "" }
    ]);
    assert.equal(spec.nodes[0].techLabel, "normalizeDiagramSpec()");
    assert.equal(spec.nodes[0].lane, "engine");
    assert.equal(spec.nodes[0].branch, "main");
    assert.equal(spec.nodes[0].risk, "low");
    assert.equal(spec.nodes[0].status, "done");
    assert.equal(spec.techTitle, "src/engine.mjs::normalizeDiagramSpec");

    const withEdge = normalizeDiagramSpec({
      grammar: "flow-diff",
      nodes: [{ id: "a" }, { id: "b" }],
      edges: [{ from: "a", to: "b", label: "Diff", techLabel: "diff()", animated: true }]
    });
    assert.equal(withEdge.edges[0].animated, true);
    assert.equal(withEdge.edges[0].techLabel, "diff()");
    assert.equal(withEdge.edges[0].stepNumber, 1);
  });

  it("resolves prototype-chain diagramType/grammar keys to a valid 5-grammar string (review hardening)", () => {
    for (const hostile of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
      const spec = normalizeDiagramSpec({
        diagramType: hostile,
        nodes: [{ id: "a" }, { id: "b" }],
        edges: []
      });
      assert.equal(typeof spec.grammar, "string", `diagramType "${hostile}" must not leak a prototype member`);
      assert.ok(VALID_DIAGRAM_GRAMMARS.includes(spec.grammar), `grammar must stay in the 5-grammar set (got ${spec.grammar})`);
      assert.equal(spec.grammar, "subway-map");
      assert.equal(spec.diagramType, spec.grammar);
      assert.equal(resolveDiagramGrammar({ grammar: hostile }), "subway-map");
      // JSON round-trip (state persistence) must keep both keys.
      const parsed = JSON.parse(JSON.stringify(spec));
      assert.equal(parsed.grammar, "subway-map");
      assert.equal(parsed.diagramType, "subway-map");
    }
  });

  it("guarantees an animated boolean on auto-synthesized lane-safe edges (review hardening)", () => {
    const synthesized = synthesizeLaneSafeEdges([{ id: "a" }, { id: "b" }], "sequence");
    assert.equal(synthesized.length, 1);
    assert.equal(synthesized[0].animated, false);

    // Direct normalizer path with omitted edges: synthesized edges keep animated: false.
    const spec = normalizeDiagramSpec({ grammar: "before-after", nodes: laneNodes, edges: [] });
    for (const edge of spec.edges) {
      assert.equal(typeof edge.animated, "boolean");
      assert.equal(edge.animated, false);
    }

    // Alternating lanes force the full-drop -> resynthesize path end-to-end.
    const alternating = [
      { id: "x1", lane: "before" }, { id: "y1", lane: "after" },
      { id: "x2", lane: "before" }, { id: "y2", lane: "after" }
    ];
    const enriched = ensureDebriefEnriched({
      responseType: "bug",
      tldrHeadline: "Alternating lanes resynthesize safely.",
      diagramSpec: { diagramType: "cause-effect", nodes: alternating, edges: [] }
    });
    assert.equal(enriched.diagramSpec.grammar, "before-after");
    assert.deepEqual(
      enriched.diagramSpec.edges.map((e) => [e.from, e.to]),
      [["x1", "x2"], ["y1", "y2"]],
      "resynthesized edges must stay inside each lane"
    );
    for (const edge of enriched.diagramSpec.edges) {
      assert.equal(typeof edge.animated, "boolean");
    }
  });
});

// ============================================================================
// Story 5.3: Model-agnostic cheapest model & visual plugin discovery (R3 / R5)
// ============================================================================

describe("Story 5.3 — Model-agnostic cheapest model & visual plugin discovery", () => {
  it("retains discoverLightweightGeminiModels as a backward-compatible alias of discoverCheapestEnabledModels", () => {
    assert.equal(typeof discoverCheapestEnabledModels, "function");
    assert.equal(discoverLightweightGeminiModels, discoverCheapestEnabledModels);
  });

  it("ranks fast/cheapest models across enabled multi-provider configs and filters flagship/media/disabled models", async () => {
    const home = createTempHome({
      prefix: "vibe-debrief-cheapest-home-",
      setting: {
        subscriptions: [
          { id: "sub-zcode", name: "ZCode Subscription", enabled: true },
          { id: "sub-off", name: "Disabled Plan", enabled: false }
        ]
      },
      credentials: {
        subscriptionInfo: {
          "sub-zcode": {
            models: [
              "claude-opus-4",
              "claude-3-5-haiku",
              { id: "gpt-4.1-nano" },
              { id: "gpt-4o-mini", enabled: false },
              "gemini-image-1"
            ]
          },
          "sub-off": {
            models: ["gemini-4-argon"]
          }
        }
      },
      providerConfig: {
        config: {
          providerConfigRules: {
            providerRules: [
              {
                providerId: "openai",
                providerName: "OpenAI",
                enabled: true,
                config: {
                  access: { type: "api-key", apiKey: "sk-openai-live" },
                  modelOrder: [
                    "gpt-5",
                    "o1-pro",
                    "gpt-4-turbo",
                    "gpt-4o-mini",
                    "text-embedding-3-small",
                    "whisper-1",
                    "tts-1-hd"
                  ]
                }
              },
              {
                providerId: "alibaba",
                providerName: "Alibaba Bailian",
                enabled: true,
                config: {
                  modelOrder: ["qwen-max", "qwen-turbo", "deepseek-reasoner", "deepseek-chat"]
                }
              },
              {
                providerId: "zai",
                providerName: "Z.AI",
                enabled: true,
                config: {
                  modelOrder: ["glm-5", "glm-4-flash", "glm-4-air"]
                }
              },
              {
                providerId: "disabled-prov",
                providerName: "Disabled",
                enabled: false,
                config: { modelOrder: ["gemini-4-argon"] }
              }
            ]
          },
          modelConfigRules: {
            providerModelRules: [
              {
                providerId: "zai",
                modelId: "glm-4-air",
                enabled: false
              }
            ]
          }
        }
      }
    });

    try {
      const models = await withZCodeHomeDir(home, () => discoverCheapestEnabledModels());

      assert.deepEqual(
        models.map((m) => m.id),
        [
          "account:sub-zcode/gpt-4.1-nano",
          "account:sub-zcode/claude-3-5-haiku",
          "openai/gpt-4o-mini",
          "zai/glm-4-flash",
          "alibaba/qwen-turbo",
          "alibaba/deepseek-chat"
        ]
      );
      assert.equal(models[0].score, 9);
      assert.equal(models[0].providerName, "ZCode Subscription");
      assert.ok(models.every((m) => m.score > 0));
    } finally {
      home.cleanup();
    }
  });

  it("degrades cleanly to active-session and [] when no provider or plugin configs exist", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: { prefix: "vibe-debrief-53-empty-ws-" },
      home: { prefix: "vibe-debrief-53-empty-home-" }
    });

    try {
      const models = await withZCodeHomeDir(home, () => discoverCheapestEnabledModels());
      const plugins = await withZCodeHomeDir(home, () => discoverInstalledVisualPlugins(workspace.root));
      const panelState = await withZCodeHomeDir(home, () => buildFullPanelState(workspace.root));

      assert.deepEqual(models, []);
      assert.deepEqual(plugins, []);
      assert.deepEqual(panelState.availableModels, []);
      assert.equal(panelState.recommendedModel, "active-session");
      assert.equal(panelState.recommendedGeminiModel, "new-provider/gemini-3.8-flash");
      assert.deepEqual(panelState.lightweightGeminiModels, []);
      assert.deepEqual(panelState.installedVisualPlugins, []);
      assert.equal(panelState.language, "en");
      assert.equal(panelState.preferredModel, "auto-cheapest");
      assert.equal(panelState.themePreference, "auto");
    } finally {
      cleanup();
    }
  });

  it("populates availableModels, recommendedModel, and preferredModel overrides in buildFullPanelState", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: { prefix: "vibe-debrief-53-panel-ws-" },
      home: {
        prefix: "vibe-debrief-53-panel-home-",
        providerConfig: {
          config: {
            providerConfigRules: {
              providerRules: [
                {
                  providerId: "anthropic",
                  providerName: "Anthropic",
                  enabled: true,
                  config: { modelOrder: ["claude-3-5-haiku", "claude-opus-4"] }
                },
                {
                  providerId: "openai",
                  providerName: "OpenAI",
                  enabled: true,
                  config: { modelOrder: ["gpt-4.1-nano"] }
                }
              ]
            }
          }
        }
      }
    });

    try {
      const autoState = await withZCodeHomeDir(home, () => buildFullPanelState(workspace.root));
      assert.equal(autoState.recommendedModel, "openai/gpt-4.1-nano");
      assert.deepEqual(
        autoState.availableModels.map((m) => m.id),
        ["openai/gpt-4.1-nano", "anthropic/claude-3-5-haiku"]
      );

      // Persist an explicit preferredModel override
      savePersistedState(workspace.root, {
        preferredModel: "anthropic/claude-3-5-haiku",
        language: "fr",
        themePreference: "light"
      });
      const overriddenState = await withZCodeHomeDir(home, () => buildFullPanelState(workspace.root));
      assert.equal(overriddenState.preferredModel, "anthropic/claude-3-5-haiku");
      assert.equal(overriddenState.recommendedModel, "anthropic/claude-3-5-haiku");
      assert.equal(overriddenState.language, "fr");
      assert.equal(overriddenState.themePreference, "light");
    } finally {
      cleanup();
    }
  });

  it("discovers installed visual plugins from ~/.zcode/cli/plugins/ cache, manifests, and design bundle mapping", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: { prefix: "vibe-debrief-53-plugins-ws-" },
      home: {
        prefix: "vibe-debrief-53-plugins-home-",
        fixtures: {
          ".zcode/cli/plugins/installed_plugins.json": JSON.stringify({
            version: 1,
            plugins: [
              {
                id: "excalidraw@zcode-plugins-official",
                name: "excalidraw",
                version: "0.3.4"
              },
              {
                id: "design@zcode-plugins-official",
                name: "design",
                version: "0.8.0"
              }
            ]
          }),
          ".zcode/cli/plugins/cache/zcode-plugins-official/visualize/0.1.2/skills/visualize/SKILL.md":
            "# Visualize Skill\n"
        }
      }
    });

    try {
      const plugins = await withZCodeHomeDir(home, () => discoverInstalledVisualPlugins(workspace.root));
      assert.deepEqual(plugins, ["excalidraw", "visualize", "vectorcraft", "designcraft"]);

      const panelState = await withZCodeHomeDir(home, () => buildFullPanelState(workspace.root));
      assert.deepEqual(panelState.installedVisualPlugins, [
        "excalidraw",
        "visualize",
        "vectorcraft",
        "designcraft"
      ]);
    } finally {
      cleanup();
    }
  });

  it("discovers visual plugins from workspace .mcp.json and project skills while ignoring disabled entries and non-visual skills", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: {
        prefix: "vibe-debrief-53-ws-sources-",
        files: {
          ".mcp.json": JSON.stringify({
            mcpServers: {
              "vibe-debrief": { command: "node", args: ["scripts/mcp-server.mjs"] },
              designcraft: { command: "node", args: ["designcraft.mjs"] },
              excalidraw: { command: "node", args: ["excalidraw.mjs"], disabled: true }
            }
          }),
          "skills/visualize/SKILL.md": "# Visualize\n",
          ".zcode/skills/bmad-agent-ux-designer/SKILL.md": "# UX Designer (not design bundle)\n"
        }
      },
      home: {
        prefix: "vibe-debrief-53-home-sources-",
        fixtures: {
          ".zcode/cli/plugins/installed_plugins.json": "{ malformed json",
          ".zcode/cli/plugins/cache/zcode-plugins-official/vectorcraft/0.1.0/.zcode-plugin/plugin.json":
            JSON.stringify({ name: "vectorcraft", version: "0.1.0" }),
          ".zcode/cli/plugins/cache/zcode-plugins-official/excalidraw/0.3.4/.zcode-plugin/plugin.json":
            JSON.stringify({ name: "excalidraw", version: "0.3.4", enabled: false })
        }
      }
    });

    try {
      const plugins = await withZCodeHomeDir(home, () => discoverInstalledVisualPlugins(workspace.root));
      assert.deepEqual(plugins, ["visualize", "vectorcraft", "designcraft"]);
    } finally {
      cleanup();
    }
  });
});

// ============================================================================
// AD-3 / AD-4: Dependency-free and stdout-isolated engine guarantees
// ============================================================================

// Story 8.1 guard helper: pull STATIC import specifiers out of a test source.
// Matching is line-anchored, so fixture strings (which embed fake `import`
// statements inside object literals on the same line, e.g. the anti-rot
// engine's `added: "import express from 'express';"` diff samples) are not
// mistaken for real imports, while genuine statements still match — including
// multi-line `import {\n x\n} from 'pkg'` (the `} from` continuation line)
// and side-effect `import 'pkg';` forms.
const GUARD_FROM_RE = /^[ \t]*(?:(?:import|export)\b[^;\n]*?|\}[ \t]*)\bfrom\s+["']([^"']+)["']/gm;
const GUARD_SIDE_EFFECT_RE = /^[ \t]*import\s+["']([^"']+)["']/gm;

function findTestImportSpecifiers(source) {
  const specifiers = [];
  for (const match of source.matchAll(GUARD_FROM_RE)) specifiers.push(match[1]);
  for (const match of source.matchAll(GUARD_SIDE_EFFECT_RE)) specifiers.push(match[1]);
  return specifiers;
}

describe("zero-dependency engine guarantees", () => {
  it("does not depend on package.json or node_modules", () => {
    assert.equal(existsSync(join(REPO_ROOT, "package.json")), false);
    assert.equal(existsSync(join(REPO_ROOT, "node_modules")), false);
  });

  it("imports only node: built-ins and relative modules from tests", () => {
    const testsDir = join(REPO_ROOT, "tests");
    const testFiles = readdirSync(testsDir).filter((file) => file.endsWith(".mjs"));

    for (const file of testFiles) {
      const source = readFileSync(join(testsDir, file), "utf8");
      const specifiers = findTestImportSpecifiers(source);
      for (const specifier of specifiers) {
        assert.ok(
          specifier.startsWith("node:") ||
            specifier.startsWith("./") ||
            specifier.startsWith("../"),
          `${file} must not import external module ${specifier}`
        );
      }
    }
  });

  it("ignores fixture strings while flagging genuine external imports", () => {
    // Positive controls: the fixture shapes used by the engine test suites.
    // The fake imports share a line with other code, so the line anchor
    // skips them. (These literals are written so they never start a line of
    // this file either — otherwise the guard above would flag this test.)
    assert.deepEqual(
      findTestImportSpecifiers('      { added: "import express from \'express\';\\nconst token = 1;" }'),
      [],
      "object-literal fixture strings must not match"
    );
    assert.deepEqual(
      findTestImportSpecifiers("    const short = detectBigFiveAiGuesses([{ added: \"import { z } from 'zod';\" }]);"),
      [],
      "inline array fixture must not match"
    );
    assert.deepEqual(
      findTestImportSpecifiers("  const scoped = detectBigFiveAiGuesses([{ added: \"import { thing } from '@acme/thing';\" }]);"),
      [],
      "scoped-package fixture must not match"
    );
    assert.deepEqual(
      findTestImportSpecifiers("import assert from \"node:assert/strict\";\nimport { x } from \"./helpers.mjs\";\n"),
      ["node:assert/strict", "./helpers.mjs"],
      "allowed specifiers must still be visible to the guard"
    );

    // Negative controls: genuine external imports the guard must catch.
    assert.deepEqual(
      findTestImportSpecifiers("import x from 'left-pad';"),
      ["left-pad"],
      "single-line external import must be flagged"
    );
    assert.deepEqual(
      findTestImportSpecifiers("import {\n  x\n} from 'left-pad';"),
      ["left-pad"],
      "multi-line external import must be flagged via the } from continuation"
    );
    assert.deepEqual(
      findTestImportSpecifiers("import { parse } from \"@babel/parser\";"),
      ["@babel/parser"],
      "scoped external import must be flagged"
    );
    assert.deepEqual(
      findTestImportSpecifiers("import 'left-pad';"),
      ["left-pad"],
      "side-effect external import must be flagged"
    );
  });

  it("never reads stdin or writes stdout from the Core Engine", () => {
    const engineSource = readFileSync(ENGINE_PATH, "utf8");
    assert.equal(/process\.stdout|process\.stdin|console\.log/.test(engineSource), false);
  });
});

describe("Story 6.3 — X-Ray dual-coding helpers (panel/export handoff)", () => {
  it("collects symbols, paths, commands, exit codes and touched files without duplicates", () => {
    const tokens = collectXrayTechTokens({
      xray: {
        tech: {
          symbols: ["retryWebhook", "MAX_RETRIES"],
          paths: ["src/webhook.mjs"],
          commands: ["node --test tests/webhook.test.mjs"],
          exitCodes: [0, 1]
        }
      },
      touchedFiles: [
        { path: "src/webhook.mjs", shortName: "webhook.mjs" },
        "src/limiter.mjs",
        { shortName: "webhook.mjs" }
      ]
    });

    assert.deepEqual(tokens, [
      "retryWebhook",
      "MAX_RETRIES",
      "src/webhook.mjs",
      "node --test tests/webhook.test.mjs",
      "exit 0",
      "exit 1",
      "src/limiter.mjs",
      "webhook.mjs"
    ]);
  });

  it("escapes raw X-Ray text before wrapping .sym badges (C8)", () => {
    const markup = buildXrayDualCodedMarkup({
      plain: "Fish & <chips>",
      tech: `retryWebhook in src/webhook.mjs </span><script>alert(1)</script>`,
      tokens: ["retryWebhook", "src/webhook.mjs", "</span><script>alert(1)</script>"]
    });

    assert.equal(/<script\b/i.test(markup), false);
    assert.equal(/<\/span><script>/i.test(markup), false);
    assert.match(markup, /<span class="xray-plain">Fish &amp; &lt;chips&gt;<\/span>/);
    assert.match(markup, /<span class="sym">retryWebhook<\/span>/);
    assert.match(markup, /<span class="sym">src\/webhook\.mjs<\/span>/);
    assert.match(
      markup,
      /<span class="sym">&lt;\/span&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/span>/
    );
  });

  it("falls back to the plain representation when Tech text is absent", () => {
    assert.equal(
      renderXrayTechHtml("Only plain text.", [], {}),
      "Only plain text.",
      "Tech falls back to escaped plain text when no tokens are supplied"
    );
    assert.equal(
      renderXrayTechHtml("Only plain <text>.", []),
      "Only plain &lt;text&gt;."
    );
  });

  it("pre-binds both representations in the standalone export headline", () => {
    const html = generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: {
          tldrHeadline: "Guard the retry path.",
          touchedFiles: [{ path: "src/webhook.mjs", shortName: "webhook.mjs" }],
          xray: {
            plain: { headline: "Guard the retry path." },
            tech: {
              headline: "Guard retryWebhook in src/webhook.mjs",
              symbols: ["retryWebhook"],
              paths: ["src/webhook.mjs"]
            }
          }
        }
      })
    );

    assert.match(html, /<body data-xray-mode="plain">/);
    assert.match(
      html,
      /<h1[^>]*><span class="xray-dual"><span class="xray-plain">Guard the retry path\.<\/span>/
    );
    assert.match(html, /<span class="sym">retryWebhook<\/span>/);
    assert.match(html, /<span class="sym">src\/webhook\.mjs<\/span>/);
    assert.match(html, /body\[data-xray-mode="tech"\] \.xray-dual > \.xray-tech \{ display:inline; \}/);
  });
});

// ============================================================================
// Story 7.3 — Stage 2 fallback column synthesis & export options pass-through
// ============================================================================

describe("Story 7.3 — buildStage2FallbackColumns", () => {
  it("prefers the matched concept stage2 over debrief synthesis", () => {
    const debrief = {
      responseType: "implementation",
      implementationReport: { planAndWhy: "Plan text.", result: "Result text.", consequences: "Impact text." }
    };
    const concept = {
      stage2: { howItWorks: "Concept how.", keyTradeOff: "Concept trade.", inYourCodebase: "Concept code." }
    };
    assert.deepEqual(buildStage2FallbackColumns(debrief, concept), {
      howItWorks: "Concept how.",
      keyTradeOff: "Concept trade.",
      inYourCodebase: "Concept code."
    });
  });

  it("synthesizes from plan/consequences/result + touched files when no concept matches", () => {
    const debrief = {
      responseType: "implementation",
      tldrHeadline: "Headline.",
      implementationReport: { planAndWhy: "Plan text.", result: "Result text.", consequences: "Impact text." },
      touchedFiles: [{ path: "scripts/debrief-engine.mjs" }, { path: "assets/panel.html" }]
    };
    const columns = buildStage2FallbackColumns(debrief, null);
    assert.equal(columns.howItWorks, "Plan text.");
    assert.equal(columns.keyTradeOff, "Impact text.");
    assert.match(columns.inYourCodebase, /scripts\/debrief-engine\.mjs, assets\/panel\.html/);
    assert.match(columns.inYourCodebase, /Result text\./);
  });

  it("maps bug debriefs to bugReport plan/consequences and never returns empty columns", () => {
    const columns = buildStage2FallbackColumns({
      responseType: "bug",
      bugReport: { plan: "Guard the token.", consequences: "No side effects." }
    });
    assert.equal(columns.howItWorks, "Guard the token.");
    assert.equal(columns.keyTradeOff, "No side effects.");
    assert.ok(columns.inYourCodebase.length > 0);

    const empty = buildStage2FallbackColumns({});
    assert.ok(empty.howItWorks.length > 0);
    assert.ok(empty.keyTradeOff.length > 0);
    assert.ok(empty.inYourCodebase.length > 0);
  });

  it("uses uncertainty audit reasons as the trade-off fallback when consequences are absent", () => {
    const columns = buildStage2FallbackColumns({
      responseType: "implementation",
      implementationReport: { planAndWhy: "Plan." },
      uncertaintyAudit: [{ area: "Edges", reason: "Check empty input.", riskLevel: "medium" }]
    });
    assert.equal(columns.keyTradeOff, "Check empty input.");
  });
});

describe("Story 7.3 — saveStandaloneHtmlArtifact Stage 2 options", () => {
  it("passes { conceptSlug, targetPlugin } through to the written artifact", async () => {
    const workspace = createTempWorkspace({ prefix: "vibe-debrief-7-3-" });
    try {
      const panelState = buildPanelStateFixture({
        debrief: {
          concepts: [
            {
              slug: "sse-stream",
              label: "SSE Stream",
              targetPlugin: "visualize",
              stage2: {
                howItWorks: "Server writes SSE frames.",
                keyTradeOff: "One-directional only.",
                inYourCodebase: "Find EventSource calls."
              }
            }
          ]
        }
      });
      const result = await withEnv({ ZCODE_VISUALIZATION_DIR: null }, () =>
        saveStandaloneHtmlArtifact(workspace.root, panelState, {
          conceptSlug: "sse-stream",
          targetPlugin: "visualize"
        })
      );
      const html = readFileSync(result.filePath, "utf8");
      assert.match(html, /id="stage2Popout"/);
      assert.match(html, /Server writes SSE frames\./);
      assert.match(html, /id="missingBanner"/);
      assert.match(html, /Install visualize/);
      assert.equal(result.bytes, Buffer.byteLength(html, "utf8"));

      // Without options the same workspace export stays a plain debrief artifact.
      const plain = await withEnv({ ZCODE_VISUALIZATION_DIR: null }, () =>
        saveStandaloneHtmlArtifact(workspace.root, panelState)
      );
      const plainHtml = readFileSync(plain.filePath, "utf8");
      assert.equal(plainHtml.includes('id="stage2Popout"'), false);
    } finally {
      workspace.cleanup();
    }
  });
});

describe("Story 9.2 — Freshness payload plumbing in debrief-engine", () => {
  it("withFreshnessLock stamps from touchedFiles, excludes .zcode/ and escaping paths, and never mutates its input", () => {
    const ws = createTempGitWorkspace({
      files: {
        "src/component.mjs": "export const c = 1;\n",
        "README.md": "# Readme\n",
        ".zcode/vibe-debrief-state.json": "{}\n"
      }
    });
    try {
      const original = {
        id: "d1",
        tldrHeadline: "Headline",
        touchedFiles: [
          "src/component.mjs",
          { path: "README.md" },
          ".zcode/vibe-debrief-state.json",
          "../escaping.txt",
          "missing.mjs"
        ]
      };
      const stamped = withFreshnessLock(ws.root, original);
      assert.notEqual(stamped, original, "must return a new debrief object, never mutate");
      assert.equal(original.freshness, undefined, "input debrief must not be mutated");
      assert.notEqual(stamped.freshness, null);
      assert.match(stamped.freshness.lock, /^[0-9a-f]{8}$/);
      assert.ok(stamped.freshness.files["src/component.mjs"]);
      assert.ok(stamped.freshness.files["README.md"]);
      assert.equal(stamped.freshness.files[".zcode/vibe-debrief-state.json"], undefined, "must exclude .zcode/");
      assert.equal(stamped.freshness.files["../escaping.txt"], undefined, "must exclude escaping paths");
      assert.equal(stamped.freshness.files["missing.mjs"], undefined, "must exclude missing paths");
    } finally {
      ws.cleanup();
    }
  });

  it("buildFullPanelState attaches freshness to currentDebrief, history, and top level", () => {
    const ws = createTempGitWorkspace({
      files: {
        "src/a.mjs": "export const a = 1;\n",
        "src/b.mjs": "export const b = 2;\n"
      }
    });
    try {
      const current = withFreshnessLock(ws.root, {
        id: "cur",
        responseType: "implementation",
        tldrHeadline: "Current",
        touchedFiles: ["src/a.mjs"]
      });
      const hist = withFreshnessLock(ws.root, {
        id: "hist",
        responseType: "bug",
        tldrHeadline: "History",
        touchedFiles: ["src/b.mjs"]
      });

      savePersistedState(ws.root, {
        currentDebrief: current,
        history: [hist]
      });

      const panelState = buildFullPanelState(ws.root);
      assert.ok(panelState.freshness, "top-level freshness must exist");
      assert.equal(panelState.freshness.status, "live");
      assert.equal(panelState.freshness.stale, false);
      assert.match(panelState.freshness.headSha, /^[0-9a-f]{40}$/);

      assert.equal(panelState.currentDebrief.freshness.status, "live");
      assert.equal(panelState.currentDebrief.freshness, panelState.freshness.surfaces.currentDebrief);
      assert.equal(panelState.history.length, 1);
      assert.equal(panelState.history[0].freshness.status, "live");
      assert.equal(panelState.history[0].freshness, panelState.freshness.surfaces.history[0]);
    } finally {
      ws.cleanup();
    }
  });

  it("welcome debrief reads live with zero git spawns", async () => {
    const ws = createTempWorkspace({ prefix: "vibe-debrief-welcome-" });
    const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-trace-welcome-"));
    const tracePath = join(traceDir, "trace.log");
    const resetTrace = () => writeFileSync(tracePath, "");
    const traceLines = () => {
      if (!existsSync(tracePath)) return [];
      return readFileSync(tracePath, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.includes("git.c:") && line.includes("trace: built-in: git"));
    };
    const gitCalls = () => traceLines().map((line) => line.slice(line.indexOf("trace: built-in: git ") + 21).trim());

    try {
      await withEnv({ GIT_TRACE: tracePath }, () => {
        resetTrace();
        const panelState = buildFullPanelState(ws.root);
        assert.equal(panelState.freshness.status, "live");
        assert.equal(panelState.freshness.stale, false);
        assert.equal(panelState.freshness.headSha, null);
        assert.equal(panelState.currentDebrief.freshness.lock, "empty");
        assert.equal(panelState.currentDebrief.freshness.currentLock, "empty");
        assert.deepEqual(gitCalls(), [], "welcome debrief must spawn zero git processes");
      });
    } finally {
      rmSync(traceDir, { recursive: true, force: true });
      ws.cleanup();
    }
  });

  it("loadPersistedState and ensureDebriefEnriched preserve a persisted freshness without spawning git", async () => {
    const ws = createTempWorkspace({ prefix: "vibe-debrief-load-enrich-" });
    const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-trace-load-"));
    const tracePath = join(traceDir, "trace.log");
    const resetTrace = () => writeFileSync(tracePath, "");
    const traceLines = () => {
      if (!existsSync(tracePath)) return [];
      return readFileSync(tracePath, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.includes("git.c:") && line.includes("trace: built-in: git"));
    };
    const gitCalls = () => traceLines().map((line) => line.slice(line.indexOf("trace: built-in: git ") + 21).trim());

    try {
      const lockObj = {
        lock: "deadbeef",
        headSha: "0".repeat(40),
        files: { "src/a.mjs": "1".repeat(40) },
        lockedAt: new Date().toISOString()
      };
      savePersistedState(ws.root, {
        currentDebrief: {
          id: "deb-1",
          responseType: "implementation",
          tldrHeadline: "Persisted",
          freshness: lockObj
        }
      });

      await withEnv({ GIT_TRACE: tracePath }, () => {
        resetTrace();
        const loaded = loadPersistedState(ws.root);
        assert.deepEqual(loaded.currentDebrief.freshness, lockObj);

        const enriched = ensureDebriefEnriched(loaded.currentDebrief, loaded);
        assert.deepEqual(enriched.freshness, lockObj);
        assert.deepEqual(gitCalls(), [], "loadPersistedState and ensureDebriefEnriched must spawn zero git processes");
      });
    } finally {
      rmSync(traceDir, { recursive: true, force: true });
      ws.cleanup();
    }
  });
});

describe("Story 13.2 — Day-1 Repo Overview (deriveRepoOverview & buildFullPanelState)", () => {
  it("derives branch · short-hash, 2-sentence summary, and live freshness on a brand-new git repo with zero config writes", () => {
    const ws = createTempGitWorkspace({
      prefix: "vibe-debrief-day1-git-",
      files: {
        "README.md": "# Demo Studio\n\nA fast local tool for checking audio pipelines.\n",
        "package.json": JSON.stringify({ name: "demo-studio", main: "src/index.mjs", dependencies: { react: "^19.0.0" } }),
        "src/index.mjs": "export function start() { return true; }\n"
      }
    });

    try {
      assert.equal(existsSync(join(ws.root, ".zcode")), false, "precondition: no .zcode dir");
      const panelState = buildFullPanelState(ws.root);
      assert.equal(existsSync(join(ws.root, ".zcode")), false, "buildFullPanelState must write zero config/state files");

      const ov = panelState.repoOverview;
      assert.ok(ov, "panelState must carry repoOverview");
      assert.equal(ov.repoName, basename(ws.root));
      assert.equal(ov.hasGit, true);
      assert.equal(ov.gitUnavailable, false);
      assert.equal(ov.anchorMode, "git");
      assert.ok(typeof ov.branch === "string" && ov.branch.length > 0);
      assert.match(ov.shortHash, /^[0-9a-f]{7}$/);
      assert.equal(ov.anchorLabel, `${ov.branch} · ${ov.shortHash}`);
      assert.equal(ov.stateKind, "ready");
      assert.equal(ov.isEmpty, false);
      assert.equal(ov.isTrivial, false);
      assert.equal(ov.honestyNote, null);
      assert.equal(ov.freshness.status, "live");
      assert.equal(panelState.freshness.status, "live");
      assert.equal(panelState.resumeRecap, null);

      const sentences = ov.summary.split(/(?<=[.!?])\s+/).filter(Boolean);
      assert.equal(sentences.length, 2, `Expected 2-sentence summary, got: ${ov.summary}`);
      assert.match(ov.summary, /audio pipelines/i);
      assert.match(ov.summary, /src\/index\.mjs/);
    } finally {
      ws.cleanup();
    }
  });

  it("uses file-mtime fallback with zero git spawns on a git-less workspace", async () => {
    const ws = createTempWorkspace({ prefix: "vibe-debrief-day1-nogit-" });
    const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-trace-day1-"));
    const tracePath = join(traceDir, "trace.log");
    const resetTrace = () => writeFileSync(tracePath, "");
    const gitCalls = () => {
      if (!existsSync(tracePath)) return [];
      return readFileSync(tracePath, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.includes("git.c:") && line.includes("trace: built-in: git"));
    };

    try {
      mkdirSync(join(ws.root, "src"), { recursive: true });
      writeFileSync(join(ws.root, "README.md"), "# Plain Folder\n\nSimple utilities for local scripts.\n");
      writeFileSync(join(ws.root, "src/app.js"), "export const ok = 1;\n");
      writeFileSync(join(ws.root, "src/helper.js"), "export const two = 2;\n");

      await withEnv({ GIT_TRACE: tracePath }, () => {
        resetTrace();
        const panelState = buildFullPanelState(ws.root);
        const ov = panelState.repoOverview;

        assert.deepEqual(gitCalls(), [], "git-less workspace must spawn zero git processes");
        assert.equal(ov.hasGit, false);
        assert.equal(ov.gitUnavailable, false);
        assert.equal(ov.anchorMode, "mtime");
        assert.equal(ov.branch, null);
        assert.equal(ov.shortHash, null);
        assert.equal(ov.fileCount, 3);
        assert.ok(typeof ov.latestModifiedAt === "string" && !Number.isNaN(Date.parse(ov.latestModifiedAt)));
        assert.ok(typeof ov.latestFile === "string" && ov.latestFile.length > 0);
        assert.match(ov.anchorLabel, /Local folder/i);
        assert.equal(ov.freshness.status, "live");
      });
    } finally {
      rmSync(traceDir, { recursive: true, force: true });
      ws.cleanup();
    }
  });

  it("handles an unborn-HEAD git repository without throwing and anchors to disk files", () => {
    const ws = createTempWorkspace({ prefix: "vibe-debrief-day1-unborn-" });
    try {
      mkdirSync(join(ws.root, "src"), { recursive: true });
      writeFileSync(join(ws.root, "src/index.mjs"), "export const x = 1;\n");
      writeFileSync(join(ws.root, "src/a.mjs"), "export const a = 1;\n");
      writeFileSync(join(ws.root, "src/b.mjs"), "export const b = 2;\n");

      // Initialize git with zero commits (unborn HEAD)
      const initRes = spawnSync("git", ["init"], { cwd: ws.root, encoding: "utf8" });
      assert.equal(initRes.status, 0);

      const ov = deriveRepoOverview(ws.root);
      assert.equal(ov.hasGit, true);
      assert.equal(ov.gitUnavailable, false);
      assert.equal(ov.shortHash, null);
      assert.equal(ov.anchorMode, "mtime");
      assert.ok(typeof ov.branch === "string" && ov.branch.length > 0);
      assert.match(ov.anchorLabel, /no commits yet/i);
      assert.match(ov.summary, /no commits yet/i);
    } finally {
      ws.cleanup();
    }
  });

  it("marks overview freshness degraded when git binary is unavailable on a .git workspace", async () => {
    const ws = createTempGitWorkspace({
      prefix: "vibe-debrief-day1-nogitbin-",
      files: {
        "src/index.mjs": "export const ok = true;\n",
        "src/a.mjs": "export const a = 1;\n",
        "src/b.mjs": "export const b = 2;\n"
      }
    });

    try {
      await withEnv({ GIT_PATH: join(ws.root, "nonexistent-git-binary") }, () => {
        const ov = deriveRepoOverview(ws.root);
        assert.equal(ov.hasGit, true);
        assert.equal(ov.gitUnavailable, true);
        assert.equal(ov.anchorMode, "mtime");
        assert.equal(ov.freshness.status, "degraded");
        assert.equal(ov.freshness.reason, "git-unavailable");
      });
    } finally {
      ws.cleanup();
    }
  });

  it("provides honest empty and trivial-repo classification and passes through resumeRecap", () => {
    const emptyWs = createTempWorkspace({ prefix: "vibe-debrief-day1-empty-" });
    const trivialWs = createTempWorkspace({ prefix: "vibe-debrief-day1-trivial-" });

    try {
      const emptyOv = deriveRepoOverview(emptyWs.root);
      assert.equal(emptyOv.isEmpty, true);
      assert.equal(emptyOv.isTrivial, false);
      assert.equal(emptyOv.stateKind, "empty");
      assert.ok(emptyOv.honestyNote && emptyOv.honestyNote.length > 0);
      assert.match(emptyOv.summary, /no project files yet/i);

      writeFileSync(join(trivialWs.root, "README.md"), "# Tiny Starter\n\nJust getting started.\n");
      const trivialOv = deriveRepoOverview(trivialWs.root);
      assert.equal(trivialOv.isEmpty, false);
      assert.equal(trivialOv.isTrivial, true);
      assert.equal(trivialOv.stateKind, "trivial");
      assert.ok(trivialOv.honestyNote && /codebase grows/i.test(trivialOv.honestyNote));

      const recapPayload = {
        headline: "3 commits while you were away",
        commits: [{ shortHash: "abc1234", subject: "Add login guard" }]
      };
      savePersistedState(trivialWs.root, { resumeRecap: recapPayload });
      const panelState = buildFullPanelState(trivialWs.root);
      assert.deepEqual(panelState.resumeRecap, recapPayload);
    } finally {
      emptyWs.cleanup();
      trivialWs.cleanup();
    }
  });
});

describe("Story 13.3 — Quiet-by-default rhythm engine (milestone, cold-start, SM-5)", () => {
  it("keeps routine 0/1/2-file turns, repeated single-file edits, and .zcode/ writes quiet", () => {
    assert.equal(RHYTHM_THRESHOLDS.milestoneMinFiles, 3);
    assert.equal(RHYTHM_THRESHOLDS.coldStartGapMs, 24 * 60 * 60 * 1000);

    const zero = evaluateMilestoneRhythm({ touchedFiles: [], turnCount: 1 });
    assert.equal(zero.triggered, false);
    assert.equal(zero.rhythm.mode, "quiet");
    assert.equal(zero.rhythm.activeSignal, null);

    const one = evaluateMilestoneRhythm({ touchedFiles: ["src/a.mjs"], turnCount: 2 });
    assert.equal(one.triggered, false);
    assert.equal(one.rhythm.mode, "quiet");

    const repeated = evaluateMilestoneRhythm({
      touchedFiles: ["src/a.mjs", "src/a.mjs", "src/a.mjs", "src/a.mjs"],
      turnCount: 3
    });
    assert.equal(repeated.triggered, false);
    assert.equal(repeated.rhythm.mode, "quiet");

    const withZcode = evaluateMilestoneRhythm({
      touchedFiles: ["src/a.mjs", "src/b.mjs", ".zcode/vibe-debrief-state.json"],
      turnCount: 4
    });
    assert.equal(withZcode.triggered, false);
    assert.equal(withZcode.rhythm.mode, "quiet");
    assert.equal(withZcode.rhythm.activeSignal, null);
  });

  it("fires exactly one milestone signal when N >= 3 distinct workspace files change and guards duplicate turn", () => {
    const res = evaluateMilestoneRhythm({
      touchedFiles: [
        "src/auth/login.mjs",
        "src/auth/verify.mjs",
        "src/routes/session.mjs",
        "src/auth/login.mjs"
      ],
      turnCount: 5,
      nowMs: Date.parse("2026-12-01T10:00:00.000Z")
    });
    assert.equal(res.triggered, true);
    assert.equal(res.clearResumeRecap, true);
    assert.equal(res.rhythm.mode, "milestone");
    assert.equal(res.rhythm.lastMilestoneTurn, 5);
    assert.equal(res.rhythm.activeSignal.kind, "milestone");
    assert.equal(res.rhythm.activeSignal.fileCount, 3);
    assert.deepEqual(res.rhythm.activeSignal.touchedFiles, [
      "src/auth/login.mjs",
      "src/auth/verify.mjs",
      "src/routes/session.mjs"
    ]);
    assert.match(res.rhythm.activeSignal.scopeSummary, /3 files updated/);
    // Jargon lint on generated copy
    assert.doesNotMatch(
      res.rhythm.activeSignal.scopeSummary,
      /\b(STE-80|Rungs|Decoder|Debrief|Diff)\b/i
    );

    const dup = evaluateMilestoneRhythm({
      touchedFiles: ["src/x.mjs", "src/y.mjs", "src/z.mjs"],
      turnCount: 5,
      rhythm: res.rhythm
    });
    assert.equal(dup.triggered, false);
    assert.equal(dup.rhythm.activeSignal.id, res.rhythm.activeSignal.id);
  });

  it("filters dated commits strictly to (lastSessionAt, nowMs] and caps resumeRecap at 5 commits", () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-rhythm-cold-",
      files: { "README.md": "# Cold Start Test\n" }
    });
    try {
      const t0 = Date.parse("2026-11-20T12:00:00.000Z");
      const commitAt = (filename, content, subject, isoDate) => {
        workspace.write(filename, content);
        assert.equal(workspace.git(["add", "-A"]).status, 0);
        const env = { GIT_AUTHOR_DATE: isoDate, GIT_COMMITTER_DATE: isoDate };
        assert.equal(workspace.git(["commit", "-qm", subject], env).status, 0);
      };

      commitAt("pre.txt", "1\n", "Pre-session commit C1", "2026-11-21T10:00:00.000Z");
      const lastSessionAt = "2026-11-22T12:00:00.000Z";
      commitAt("g1.txt", "1\n", "Gap commit C2", "2026-11-23T08:00:00.000Z");
      commitAt("g2.txt", "2\n", "Gap commit C3", "2026-11-24T09:00:00.000Z");

      const nowMs = Date.parse("2026-11-25T12:00:00.000Z");
      const cold = evaluateColdStartRhythm(
        workspace.root,
        { lastSessionAt, rhythm: createDefaultRhythmState() },
        { nowMs }
      );
      assert.equal(cold.triggered, true);
      assert.equal(cold.rhythm.mode, "cold-start");
      assert.equal(cold.rhythm.activeSignal.kind, "cold-start");
      assert.equal(cold.resumeRecap.commitCount, 2);
      assert.deepEqual(
        cold.resumeRecap.commits.map((c) => c.subject),
        ["Gap commit C3", "Gap commit C2"]
      );
      for (const c of cold.resumeRecap.commits) {
        assert.match(c.shortHash, /^[0-9a-f]{7}$/);
        assert.match(c.hash, /^[0-9a-f]{40}$/);
      }

      // Add 6 more commits inside gap -> total 8, capped at 5
      for (let i = 4; i <= 9; i++) {
        commitAt(`g${i}.txt`, `${i}\n`, `Gap commit C${i}`, `2026-11-25T0${i}:00:00.000Z`);
      }
      const cappedRecap = deriveResumeRecap(workspace.root, lastSessionAt, { nowMs });
      assert.equal(cappedRecap.commitCount, 8);
      assert.equal(cappedRecap.commits.length, 5);
      assert.match(cappedRecap.summary, /Showing the 5 newest of 8 commits/);

      // Fresh, absent, corrupt, and future lastSessionAt do not trigger cold-start
      const fresh = evaluateColdStartRhythm(workspace.root, { lastSessionAt: new Date(nowMs - 60_000).toISOString() }, { nowMs });
      assert.equal(fresh.triggered, false);
      const absent = evaluateColdStartRhythm(workspace.root, { lastSessionAt: null }, { nowMs });
      assert.equal(absent.triggered, false);
      const corrupt = evaluateColdStartRhythm(workspace.root, { lastSessionAt: "not-a-date" }, { nowMs });
      assert.equal(corrupt.triggered, false);
      const future = evaluateColdStartRhythm(workspace.root, { lastSessionAt: new Date(nowMs + 3600_000).toISOString() }, { nowMs });
      assert.equal(future.triggered, false);
      assert.ok(t0 > 0);
    } finally {
      workspace.cleanup();
    }
  });

  it("spawns zero git processes on a git-less workspace and degrades cleanly when GIT_PATH is invalid", () => {
    const nogit = createTempWorkspace({
      prefix: "vibe-debrief-rhythm-nogit-",
      files: { "a.txt": "hello\n" }
    });
    const traceFile = join(nogit.root, "git-trace.log");
    try {
      let cold;
      withEnv({ GIT_TRACE: traceFile }, () => {
        cold = evaluateColdStartRhythm(
          nogit.root,
          { lastSessionAt: "2026-11-20T00:00:00.000Z" },
          { nowMs: Date.parse("2026-11-25T00:00:00.000Z") }
        );
      });
      assert.equal(cold.triggered, true);
      assert.equal(cold.resumeRecap.commitCount, 0);
      assert.deepEqual(cold.resumeRecap.commits, []);
      assert.equal(existsSync(traceFile), false, "git-less workspace must spawn zero git processes");
    } finally {
      nogit.cleanup();
    }

    {
      const gitWs = createTempGitWorkspace({
        prefix: "vibe-debrief-rhythm-badgit-",
        files: { "a.txt": "hello\n" }
      });
      try {
        let coldMissingGit;
        withEnv({ GIT_PATH: join(gitWs.root, "nonexistent-git-xyz") }, () => {
          coldMissingGit = evaluateColdStartRhythm(
            gitWs.root,
            { lastSessionAt: "2026-11-20T00:00:00.000Z" },
            { nowMs: Date.parse("2026-11-25T00:00:00.000Z") }
          );
        });
        assert.equal(coldMissingGit.triggered, true);
        assert.equal(coldMissingGit.resumeRecap.commitCount, 0);
        assert.deepEqual(coldMissingGit.resumeRecap.commits, []);
      } finally {
        gitWs.cleanup();
      }
    }
  });

  it("acknowledgeRhythmSignal clears once, honors signalId guard, and is a zero-write no-op when quiet", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-rhythm-ack-",
      files: { "src/a.mjs": "export const a = 1;\n" }
    });
    try {
      // Quiet workspace: acknowledgeRhythmSignal must be a zero-write no-op
      const noop = acknowledgeRhythmSignal(workspace.root);
      assert.equal(noop.acknowledged, false);
      assert.equal(noop.reason, "already-quiet");
      assert.equal(existsSync(join(workspace.root, ".zcode")), false);

      const milestone = evaluateMilestoneRhythm({
        touchedFiles: ["src/a.mjs", "src/b.mjs", "src/c.mjs"],
        turnCount: 2,
        nowMs: Date.parse("2026-12-01T10:00:00.000Z")
      });
      savePersistedState(workspace.root, {
        rhythm: milestone.rhythm,
        resumeRecap: { headline: "Welcome back", commits: [] }
      });

      const mismatch = acknowledgeRhythmSignal(workspace.root, { signalId: "wrong-id" });
      assert.equal(mismatch.acknowledged, false);
      assert.equal(mismatch.reason, "signal-id-mismatch");

      const acked = acknowledgeRhythmSignal(workspace.root, {
        signalId: milestone.signal.id,
        nowMs: Date.parse("2026-12-01T10:05:00.000Z")
      });
      assert.equal(acked.acknowledged, true);
      assert.equal(acked.inspectedSignalId, milestone.signal.id);
      assert.equal(acked.state.rhythm.mode, "quiet");
      assert.equal(acked.state.rhythm.activeSignal, null);
      assert.equal(acked.state.rhythm.lastInspectedSignalId, milestone.signal.id);
      assert.equal(acked.state.resumeRecap, null);

      const second = acknowledgeRhythmSignal(workspace.root);
      assert.equal(second.acknowledged, false);
      assert.equal(second.reason, "already-quiet");
    } finally {
      workspace.cleanup();
    }
  });

  it("enforces SM-5 structurally in buildFullPanelState by omitting lastAssistantMessage and lastUserPrompt", () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-rhythm-sm5-",
      files: { "src/a.mjs": "export const a = 1;\n" }
    });
    try {
      savePersistedState(workspace.root, {
        lastUserPrompt: "SECRET_USER_PROMPT_TEXT",
        lastAssistantMessage: "SECRET_ASSISTANT_REPLY_TEXT"
      });

      const onDisk = loadPersistedState(workspace.root);
      assert.equal(onDisk.lastAssistantMessage, "SECRET_ASSISTANT_REPLY_TEXT");

      const panelState = buildFullPanelState(workspace.root);
      assert.equal("lastAssistantMessage" in panelState, false);
      assert.equal("lastUserPrompt" in panelState, false);
      assert.equal(panelState.rhythm.mode, "quiet");
      assert.equal(panelState.rhythm.activeSignal, null);
      assert.equal(panelState.resumeRecap, null);
      assert.doesNotMatch(JSON.stringify(panelState.rhythm), /SECRET_ASSISTANT_REPLY_TEXT|SECRET_USER_PROMPT_TEXT/);
    } finally {
      workspace.cleanup();
    }
  });
});

describe("Story 13.5 — CALM_HUD_PUBLISH_CONTRACT & evaluatePublishRhythm", () => {
  it("exports frozen CALM_HUD_PUBLISH_CONTRACT separating active, focal, and ignored legacy fields", () => {
    assert.equal(Object.isFrozen(CALM_HUD_PUBLISH_CONTRACT), true);
    assert.equal(Object.isFrozen(CALM_HUD_PUBLISH_CONTRACT.activeFields), true);
    assert.equal(Object.isFrozen(CALM_HUD_PUBLISH_CONTRACT.focalDeferredFields), true);
    assert.equal(Object.isFrozen(CALM_HUD_PUBLISH_CONTRACT.ignoredLegacyFields), true);

    for (const f of ["moment", "milestone", "scopeSummary", "touchedFiles", "tldrHeadline", "responseType"]) {
      assert.ok(CALM_HUD_PUBLISH_CONTRACT.activeFields.includes(f), `Expected active field ${f}`);
    }
    for (const f of ["diagram", "concepts", "lessonsLearned"]) {
      assert.ok(CALM_HUD_PUBLISH_CONTRACT.focalDeferredFields.includes(f), `Expected focal field ${f}`);
    }
    for (const f of ["persona", "bugReport", "implementationReport", "proofClaims", "uncertaintyAudit", "verificationChecklist", "explainerScenes"]) {
      assert.ok(CALM_HUD_PUBLISH_CONTRACT.ignoredLegacyFields.includes(f), `Expected ignored legacy field ${f}`);
    }
  });

  it("keeps routine and user-pull publishes quiet with zero proactive banner", () => {
    const routineDefault = evaluatePublishRhythm({
      tldrHeadline: "Fixed a typo.",
      turnCount: 2,
      nowMs: Date.parse("2026-12-01T12:00:00.000Z")
    });
    assert.equal(routineDefault.moment, "routine");
    assert.equal(routineDefault.surfacesProactiveBanner, false);
    assert.equal(routineDefault.signal, null);
    assert.equal(routineDefault.rhythm.mode, "quiet");
    assert.equal(routineDefault.rhythm.activeSignal, null);
    assert.equal(routineDefault.clearResumeRecap, true);

    const routineExplicit = evaluatePublishRhythm({
      moment: "routine",
      milestone: false,
      tldrHeadline: "Small tweak.",
      turnCount: 2
    });
    assert.equal(routineExplicit.moment, "routine");
    assert.equal(routineExplicit.surfacesProactiveBanner, false);
    assert.equal(routineExplicit.rhythm.mode, "quiet");
    assert.equal(routineExplicit.rhythm.activeSignal, null);

    const userPull = evaluatePublishRhythm({
      moment: "user-pull",
      tldrHeadline: "Explained cache lock.",
      turnCount: 2
    });
    assert.equal(userPull.moment, "user-pull");
    assert.equal(userPull.surfacesProactiveBanner, false);
    assert.equal(userPull.signal, null);
    assert.equal(userPull.rhythm.mode, "quiet");
    assert.equal(userPull.rhythm.activeSignal, null);
    assert.equal(userPull.clearResumeRecap, false);
  });

  it("produces at most one milestone signal with scopeSummary fallback chain, .zcode/ filtering, and lastMilestoneTurn stamp", () => {
    const t1 = Date.parse("2026-12-01T12:10:00.000Z");
    const explicit = evaluatePublishRhythm({
      moment: "milestone",
      scopeSummary: "3 files updated in auth",
      touchedFiles: [
        "src/auth/login.mjs",
        "src/auth/session.mjs",
        "src/auth/guard.mjs",
        ".zcode/vibe-debrief-state.json",
        "src/auth/login.mjs"
      ],
      turnCount: 4,
      nowMs: t1
    });
    assert.equal(explicit.moment, "milestone");
    assert.equal(explicit.surfacesProactiveBanner, true);
    assert.equal(explicit.rhythm.mode, "milestone");
    assert.equal(explicit.rhythm.lastMilestoneTurn, 5);
    assert.equal(explicit.signal.kind, "milestone");
    assert.equal(explicit.signal.fileCount, 3);
    assert.deepEqual(explicit.signal.touchedFiles, [
      "src/auth/login.mjs",
      "src/auth/session.mjs",
      "src/auth/guard.mjs"
    ]);
    assert.equal(explicit.signal.scopeSummary, "3 files updated in auth");
    assert.equal(explicit.clearResumeRecap, true);

    // Shorthand milestone: true derives scopeSummary from touchedFiles when scopeSummary omitted
    const fromFiles = evaluatePublishRhythm({
      milestone: true,
      touchedFiles: ["src/api/a.mjs", "src/api/b.mjs", "src/api/c.mjs"],
      turnCount: 4,
      rhythm: explicit.rhythm,
      nowMs: t1 + 1000
    });
    assert.equal(fromFiles.moment, "milestone");
    assert.equal(fromFiles.rhythm.mode, "milestone");
    assert.equal(fromFiles.rhythm.activeSignal.scopeSummary, "3 files updated in api");
    assert.equal(fromFiles.rhythm.lastMilestoneTurn, 5);

    // Fallback to tldrHeadline when neither scopeSummary nor touchedFiles are provided
    const fromHeadline = evaluatePublishRhythm({
      moment: "milestone",
      tldrHeadline: "Wired payment webhooks cleanly.",
      turnCount: 4,
      nowMs: t1 + 2000
    });
    assert.equal(fromHeadline.signal.scopeSummary, "Wired payment webhooks cleanly.");

    // Same-turn stop hook respects lastMilestoneTurn and does not duplicate or erase the signal
    const stopCheck = evaluateMilestoneRhythm({
      touchedFiles: ["src/api/a.mjs"],
      turnCount: 5,
      rhythm: fromFiles.rhythm,
      nowMs: t1 + 3000
    });
    assert.equal(stopCheck.triggered, false);
    assert.equal(stopCheck.rhythm.mode, "milestone");
    assert.equal(stopCheck.rhythm.activeSignal.id, fromFiles.signal.id);
  });

  it("produces a single cold-start signal preserving existing resumeRecap", () => {
    const existingRecap = {
      headline: "Welcome back — 2 new commits",
      summary: "2 commits merged while you were away.",
      since: "2026-11-28T10:00:00.000Z",
      generatedAt: "2026-12-01T10:00:00.000Z",
      commitCount: 2,
      commits: [{ hash: "abc1234", shortHash: "abc1234", subject: "Add auth", date: "2026-11-29T10:00:00.000Z" }]
    };
    const res = evaluatePublishRhythm({
      moment: "cold-start",
      tldrHeadline: "Welcome back.",
      resumeRecap: existingRecap,
      nowMs: Date.parse("2026-12-01T12:30:00.000Z")
    });
    assert.equal(res.moment, "cold-start");
    assert.equal(res.surfacesProactiveBanner, true);
    assert.equal(res.rhythm.mode, "cold-start");
    assert.equal(res.signal.kind, "cold-start");
    assert.equal(res.signal.commitCount, 2);
    assert.equal(res.signal.headline, "Welcome back — 2 new commits");
    assert.equal(res.clearResumeRecap, false);
  });
});

describe("Story 13.6 — evaluateStopRhythm (stop-hook gating)", () => {
  it("returns shouldSynthesize: false and reason: routine for 0, 1, or 2 non-.zcode/ files", () => {
    const tmpRoot = mkdtempSync(join(tmpdir(), "vibe-debrief-stop-rhythm-routine-"));
    try {
      const nowMs = Date.parse("2026-12-01T12:00:00.000Z");
      const recentSession = "2026-12-01T11:30:00.000Z";

      for (const touched of [[], ["src/a.mjs"], ["src/a.mjs", "src/b.mjs", ".zcode/vibe-debrief-state.json"]]) {
        const res = evaluateStopRhythm(
          tmpRoot,
          {
            turnCount: 0,
            lastSessionAt: recentSession,
            recentTouchedFiles: touched,
            agentPublishedThisTurn: false
          },
          { nextTurnCount: 1, nowMs }
        );
        assert.equal(res.shouldSynthesize, false);
        assert.equal(res.reason, "routine");
        assert.equal(res.agentPublished, false);
        assert.equal(res.rhythm.mode, "quiet");
        assert.equal(res.rhythm.activeSignal, null);
        assert.deepEqual(res.resumeRecapPatch, { resumeRecap: null });
      }
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("returns shouldSynthesize: false and reason: agent-published even on 3+ files or aged session", () => {
    const tmpRoot = mkdtempSync(join(tmpdir(), "vibe-debrief-stop-rhythm-agent-"));
    try {
      const nowMs = Date.parse("2026-12-01T12:00:00.000Z");
      const res = evaluateStopRhythm(
        tmpRoot,
        {
          turnCount: 2,
          lastSessionAt: "2026-11-28T10:00:00.000Z",
          recentTouchedFiles: ["src/a.mjs", "src/b.mjs", "src/c.mjs"],
          agentPublishedThisTurn: true,
          currentDebrief: { id: "published-1", tldrHeadline: "Published." }
        },
        { nextTurnCount: 3, nowMs }
      );
      assert.equal(res.shouldSynthesize, false);
      assert.equal(res.reason, "agent-published");
      assert.equal(res.agentPublished, true);
      assert.equal(res.rhythm.mode, "milestone");
      assert.deepEqual(res.resumeRecapPatch, { resumeRecap: null });

      // Preserves same-turn cold-start-publish- signal when no milestone fired
      const coldPublishRes = evaluateStopRhythm(
        tmpRoot,
        {
          turnCount: 2,
          lastSessionAt: "2026-12-01T11:55:00.000Z",
          recentTouchedFiles: [],
          agentPublishedThisTurn: true,
          currentDebrief: { id: "published-2", tldrHeadline: "Welcome back." },
          rhythm: {
            mode: "cold-start",
            activeSignal: {
              id: "cold-start-publish-12345",
              kind: "cold-start",
              createdAt: "2026-12-01T11:55:00.000Z",
              headline: "Welcome back",
              summary: "Recap"
            }
          }
        },
        { nextTurnCount: 3, nowMs }
      );
      assert.equal(coldPublishRes.shouldSynthesize, false);
      assert.equal(coldPublishRes.reason, "agent-published");
      assert.equal(coldPublishRes.rhythm.mode, "cold-start");
      assert.equal(coldPublishRes.rhythm.activeSignal.id, "cold-start-publish-12345");
      assert.deepEqual(coldPublishRes.resumeRecapPatch, {});
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("triggers milestone synthesis on >= 3 distinct files and guards duplicate turn", () => {
    const tmpRoot = mkdtempSync(join(tmpdir(), "vibe-debrief-stop-rhythm-milestone-"));
    try {
      const nowMs = Date.parse("2026-12-01T12:00:00.000Z");
      const first = evaluateStopRhythm(
        tmpRoot,
        {
          turnCount: 4,
          lastSessionAt: "2026-12-01T11:30:00.000Z",
          recentTouchedFiles: ["src/a.mjs", "src/b.mjs", "src/c.mjs"],
          agentPublishedThisTurn: false
        },
        { nextTurnCount: 5, nowMs }
      );
      assert.equal(first.shouldSynthesize, true);
      assert.equal(first.reason, "milestone");
      assert.equal(first.rhythm.mode, "milestone");
      assert.equal(first.rhythm.lastMilestoneTurn, 5);
      assert.deepEqual(first.resumeRecapPatch, { resumeRecap: null });

      const duplicate = evaluateStopRhythm(
        tmpRoot,
        {
          turnCount: 4,
          lastSessionAt: "2026-12-01T11:30:00.000Z",
          recentTouchedFiles: ["src/a.mjs", "src/b.mjs", "src/c.mjs"],
          agentPublishedThisTurn: false,
          rhythm: first.rhythm
        },
        { nextTurnCount: 5, nowMs }
      );
      assert.equal(duplicate.shouldSynthesize, false);
      assert.equal(duplicate.reason, "routine");
      assert.equal(duplicate.rhythm.mode, "milestone");
      assert.equal(duplicate.rhythm.activeSignal.id, first.rhythm.activeSignal.id);
      assert.deepEqual(duplicate.resumeRecapPatch, {});
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("triggers cold-start synthesis with gap commits when aged >= 24h and < 3 files, and milestone supersedes cold-start", () => {
    const tmpRoot = mkdtempSync(join(tmpdir(), "vibe-debrief-stop-rhythm-cold-"));
    try {
      const runGit = (args, extraEnv = {}) => {
        const res = spawnSync("git", args, {
          cwd: tmpRoot,
          encoding: "utf8",
          env: { ...process.env, ...extraEnv }
        });
        assert.equal(res.status, 0, res.stderr || `git ${args.join(" ")} failed`);
      };
      runGit(["init", "-q"]);
      runGit(["config", "user.email", "test@example.com"]);
      runGit(["config", "user.name", "Test"]);
      writeFileSync(join(tmpRoot, "a.mjs"), "export const a = 1;\n");
      runGit(["add", "a.mjs"]);
      runGit(["commit", "-q", "-m", "Initial commit"], {
        GIT_AUTHOR_DATE: "2026-11-28T10:00:00.000Z",
        GIT_COMMITTER_DATE: "2026-11-28T10:00:00.000Z"
      });
      writeFileSync(join(tmpRoot, "b.mjs"), "export const b = 2;\n");
      runGit(["add", "b.mjs"]);
      runGit(["commit", "-q", "-m", "Gap commit"], {
        GIT_AUTHOR_DATE: "2026-11-30T10:00:00.000Z",
        GIT_COMMITTER_DATE: "2026-11-30T10:00:00.000Z"
      });

      const nowMs = Date.parse("2026-12-01T12:00:00.000Z");
      const coldRes = evaluateStopRhythm(
        tmpRoot,
        {
          turnCount: 1,
          lastSessionAt: "2026-11-29T10:00:00.000Z",
          recentTouchedFiles: ["a.mjs"],
          agentPublishedThisTurn: false
        },
        { nextTurnCount: 2, nowMs }
      );
      assert.equal(coldRes.shouldSynthesize, true);
      assert.equal(coldRes.reason, "cold-start");
      assert.equal(coldRes.rhythm.mode, "cold-start");
      assert.equal(coldRes.rhythm.activeSignal.kind, "cold-start");
      assert.equal(coldRes.resumeRecapPatch.resumeRecap.commitCount, 1);
      assert.equal(coldRes.resumeRecapPatch.resumeRecap.commits[0].subject, "Gap commit");

      // Milestone supersedes cold-start when both conditions hold simultaneously
      const bothRes = evaluateStopRhythm(
        tmpRoot,
        {
          turnCount: 1,
          lastSessionAt: "2026-11-29T10:00:00.000Z",
          recentTouchedFiles: ["a.mjs", "b.mjs", "c.mjs"],
          agentPublishedThisTurn: false
        },
        { nextTurnCount: 2, nowMs }
      );
      assert.equal(bothRes.shouldSynthesize, true);
      assert.equal(bothRes.reason, "milestone");
      assert.equal(bothRes.rhythm.mode, "milestone");
      assert.deepEqual(bothRes.resumeRecapPatch, { resumeRecap: null });
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});



