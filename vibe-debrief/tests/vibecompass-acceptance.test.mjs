import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";

import {
  STUDY_GUIDE_EMPTY_STATE_COPY,
  buildCuratorStory,
  buildFullPanelState,
  deriveChangeInspector,
  deriveStudyGuide,
  generateStandaloneHtmlArtifact,
  loadPersistedState,
  savePersistedState
} from "../scripts/debrief-engine.mjs";
import {
  PANEL_HTML_PATH,
  REPO_ROOT,
  assertChangeInspectorAnchorsResolve,
  assertCuratorStoryAnchorsResolve,
  assertMainThreadStateByteIdentical,
  assertSideChannelAnchorsResolve,
  assertStudyGuideAnchorsResolve,
  callRealMcpTool,
  createCockpitE2eHarness,
  createTempGitWorkspace,
  createTempHome,
  extractInlineScript,
  extractStyleContent,
  lintAgentContractMarkdown,
  lintChangeInspectorCopy,
  lintCuratorStory,
  lintPanelShell,
  lintStudyGuideCopy,
  mcpEnv,
  runHookRunner,
  runMcpServer,
  runStandaloneExportOffline,
  snapshotMainThreadState,
  withEnv
} from "./helpers.mjs";

const PANEL_HTML = readFileSync(PANEL_HTML_PATH, "utf8");
const PANEL_SCRIPT = extractInlineScript(PANEL_HTML);
const PANEL_STYLE = extractStyleContent(PANEL_HTML);

const NO_AI_ENV = Object.freeze({
  VIBE_DEBRIEF_OPENAI_KEY: "",
  OPENAI_API_KEY: ""
});

const gitAvailable = (() => {
  try {
    return spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();
const needsGit = gitAvailable ? false : "git binary is not available";

// Fixture source templates stay in string arrays so no physical line starts
// with `import` or `export` (zero-dependency import guard).
const BACKOFF_SRC = [
  "// Bounded retry helper with linear-exponential backoff.",
  "export function computeDelay(attempt) {",
  "  return Math.min(2000, 100 * Math.pow(2, attempt));",
  "}",
  "",
  "export async function retryWithBackoff(task, maxAttempts = 3) {",
  "  for (let attempt = 0; attempt < maxAttempts; attempt++) {",
  "    try {",
  "      return await task();",
  "    } catch (error) {",
  "      if (attempt === maxAttempts - 1) throw error;",
  "      await sleep(computeDelay(attempt));",
  "    }",
  "  }",
  "}",
  "",
  "function sleep(ms) {",
  "  return new Promise((resolve) => setTimeout(resolve, ms));",
  "}",
  ""
].join("\n");

const ATOMIC_STORE_SRC = [
  "import { renameSync, unlinkSync, writeFileSync } from \"node:fs\";",
  "",
  "// Write to a sibling temp file first, then rename atomically.",
  "export function writeAtomically(targetPath, payload) {",
  "  const tempPath = `${targetPath}.tmp`;",
  "  try {",
  "    writeFileSync(tempPath, JSON.stringify(payload), \"utf8\");",
  "    renameSync(tempPath, targetPath);",
  "  } catch (err) {",
  "    try { unlinkSync(tempPath); } catch {}",
  "    throw err;",
  "  }",
  "}",
  ""
].join("\n");

const RETRY_QUEUE_SRC = [
  "import { retryWithBackoff } from \"./backoff.mjs\";",
  "import { writeAtomically } from \"./atomicStore.mjs\";",
  "",
  "export class RetryQueue {",
  "  constructor(statePath) {",
  "    this.statePath = statePath;",
  "  }",
  "",
  "  async enqueue(task) {",
  "    const result = await retryWithBackoff(task, 3);",
  "    writeAtomically(this.statePath, { ok: true, result });",
  "    return result;",
  "  }",
  "}",
  ""
].join("\n");

function collectMarkdownFiles(dirPath) {
  const results = [];
  for (const entry of readdirSync(dirPath)) {
    const full = join(dirPath, entry);
    if (statSync(full).isDirectory()) {
      results.push(...collectMarkdownFiles(full));
    } else if (entry.toLowerCase().endsWith(".md")) {
      results.push(full);
    }
  }
  return results.sort();
}

function extractPanelFunctionSource(source, fnName) {
  const marker = `function ${fnName}(`;
  const start = source.indexOf(marker);
  assert.ok(start !== -1, `Expected ${fnName}() in assets/panel.html`);
  let depth = 0;
  let inBody = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") {
      depth += 1;
      inBody = true;
    } else if (ch === "}") {
      depth -= 1;
      if (inBody && depth === 0) return source.slice(start, i + 1);
    }
  }
  assert.fail(`Missing closing brace for ${fnName}()`);
}

function createFlowRendererSandbox() {
  const ctx = vm.createContext({});
  const fnNames = [
    "escapeHtml",
    "sanitizeFlowDomId",
    "truncateFlowText",
    "resolveFlowFreshnessState",
    "resolveWideCanvasLayoutMode",
    "createWideCanvasViewState",
    "captureWideCanvasViewState",
    "reduceWideCanvasViewState",
    "applyWideCanvasViewState",
    "computeFlowCanvasLayout",
    "computeFlowHighlight",
    "buildFlowCanvasSvg"
  ];
  vm.runInContext(
    [
      "const FLOW_CANVAS_SIDEBAR_WIDTH = 460;",
      "const FLOW_CANVAS_MAX_SIDEBAR_NODES = 6;",
      ...fnNames.map((name) => extractPanelFunctionSource(PANEL_SCRIPT, name))
    ].join("\n"),
    ctx
  );
  return ctx;
}

describe("VibeCompass v1 PRD Done-when acceptance suite (checks 1-6)", { skip: needsGit }, () => {
  it("Check 1 (FR-1, FR-2, SM-1, C3) — fresh install opens to zero-setup overview with 3 exact plain actions and zero jargon", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vc-acc-check1-repo-",
      files: {
        "README.md": "# Orbit Runner\n\nA local task runner that executes Node workflows safely.\n",
        "package.json": JSON.stringify({ name: "orbit-runner", type: "module", main: "src/index.mjs" }),
        "src/index.mjs": "export function startRunner() { return 'ready'; }\n",
        "src/worker.mjs": "export function runJob(job) { return Boolean(job); }\n"
      }
    });
    const home = createTempHome({ prefix: "vc-acc-check1-home-" });

    try {
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "Precondition: fresh repo has no .zcode dir");

      const panel = createCockpitE2eHarness({
        workspace,
        home,
        initTheme: "dark",
        extraEnv: NO_AI_ENV
      });
      await panel.settle();

      // FR-1 & SM-1: zero setup wizard, opens straight to overview, writes zero .zcode config
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "Day-1 overview must not write .zcode/");
      assert.equal(panel.elements.get("day1OverviewView").style.display, "flex");
      assert.equal(panel.elements.get("milestoneBanner").style.display, "none");
      assert.equal(panel.elements.get("calmAmbientStrip").style.display, "none");
      assert.equal(panel.elements.get("activePersonaPill"), undefined);

      assert.ok(panel.elements.get("overviewRepoName").textContent.length > 0);
      assert.match(panel.elements.get("overviewAnchor").textContent, /^main · [0-9a-f]{7}$/);
      assert.equal(panel.elements.get("freshnessPulse").classList.contains("is-live"), true);
      assert.match(panel.elements.get("overviewSummary").textContent, /task runner/i);

      // FR-2: exact 3 plain-language actions in exact order
      const actionOrder = Array.from(
        PANEL_HTML.matchAll(/id="(actionExplainChanges|actionLearnConcepts|actionExplainThis)"[\s\S]*?<span class="primary-action-title">([^<]+)<\/span>/g),
        (m) => ({ id: m[1], label: m[2].trim() })
      );
      assert.deepEqual(actionOrder, [
        { id: "actionExplainChanges", label: "Explain what just changed" },
        { id: "actionLearnConcepts", label: "Learn the concepts used here" },
        { id: "actionExplainThis", label: "Explain this" }
      ]);

      // Each action opens its named surface
      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("changeInspectorView").style.display, "flex");
      panel.elements.get("btnInspectorBack").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("day1OverviewView").style.display, "flex");

      panel.elements.get("actionLearnConcepts").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("studyGuideView").style.display, "flex");
      panel.elements.get("btnStudyGuideBack").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("day1OverviewView").style.display, "flex");

      panel.elements.get("actionExplainThis").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("explainDrawer").getAttribute("data-drawer-open"), "true");
      panel.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });
      assert.equal(panel.elements.get("explainDrawer").getAttribute("data-drawer-open"), "false");

      // C3 & C1 static lint across panel & agent instructions
      assert.deepEqual(lintPanelShell(PANEL_HTML), []);
      const mdFiles = [
        ...collectMarkdownFiles(join(REPO_ROOT, "skills")),
        ...collectMarkdownFiles(join(REPO_ROOT, "commands"))
      ];
      assert.ok(mdFiles.length >= 4);
      const mdViolations = [];
      for (const filePath of mdFiles) {
        mdViolations.push(
          ...lintAgentContractMarkdown(readFileSync(filePath, "utf8"), relative(REPO_ROOT, filePath))
        );
      }
      assert.deepEqual(mdViolations, []);
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "Action navigation alone must write zero .zcode files");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });

  it("Check 2 (FR-3, FR-4, SM-2, SM-6) — routine HUD stays quiet, single-pull wide expansion (Spike 17.3 Branch (b) Option A) preserves continuity, offline HTML export works end-to-end, and 30-Second Mute Test proxy holds", async () => {
    const files = {
      "README.md": "# Pipeline Studio\n\nEight-stage deterministic runner.\n",
      "package.json": JSON.stringify({ name: "pipeline-studio", type: "module" })
    };
    for (let i = 1; i <= 8; i++) {
      files[`src/step${i}.mjs`] = `export function runStep${i}(val) { return val + ${i}; }\n`;
    }
    const workspace = createTempGitWorkspace({ prefix: "vc-acc-check2-repo-", files });
    const home = createTempHome({ prefix: "vc-acc-check2-home-" });
    const customVizDir = workspace.path("exports-out");

    try {
      // Routine 1-file edit via real hooks
      workspace.write("src/step1.mjs", "export function runStep1(val) { return val + 10; }\n");
      const postRes = await runHookRunner(
        "post-tool",
        { tool_name: "Edit", tool_input: { file_path: "src/step1.mjs" } },
        { cwd: workspace.root, env: mcpEnv(workspace, home, NO_AI_ENV) }
      );
      assert.equal(postRes.exitCode, 0);
      const stopRes = await runHookRunner(
        "stop",
        { last_assistant_message: "Updated runStep1 increment." },
        { cwd: workspace.root, env: mcpEnv(workspace, home, NO_AI_ENV) }
      );
      assert.equal(stopRes.exitCode, 0);

      // Edit 7 more files so concreteFlow expands beyond sidebar 6-node cap (8 nodes total)
      for (let i = 2; i <= 8; i++) {
        workspace.write(`src/step${i}.mjs`, `export function runStep${i}(val) { return val + ${i * 10}; }\n`);
      }

      const panel = createCockpitE2eHarness({
        workspace,
        home,
        initTheme: "dark",
        initialWidth: 460,
        extraEnv: { ...NO_AI_ENV, ZCODE_VISUALIZATION_DIR: customVizDir }
      });
      await panel.settle();

      // Routine turn rests quietly in #calmAmbientStrip with zero popups
      assert.equal(panel.elements.get("calmAmbientStrip").style.display, "flex");
      assert.equal(panel.elements.get("calmAmbientStrip").hidden, false);
      assert.equal(panel.elements.get("milestoneBanner").style.display, "none");
      assert.equal(panel.elements.get("toastBanner").classList.contains("toast-ok"), false);

      // SM-2: 30-Second Mute Test structural proxy on live Concrete Flow SVG
      const mcpState = await callRealMcpTool("vibe_debrief_get_state", {}, { workspace, home, env: NO_AI_ENV });
      const concreteFlow = mcpState.structuredContent.changeInspector.notches.concreteFlow;
      assert.ok(concreteFlow.nodes.length >= 6);

      const flowSandbox = createFlowRendererSandbox();
      const unmutedSvg = flowSandbox.buildFlowCanvasSvg(concreteFlow, {
        viewBoxWidth: 460,
        maxNodes: 6,
        muteLabels: false,
        freshness: { status: "live", stale: false }
      });
      const mutedLiveSvg = flowSandbox.buildFlowCanvasSvg(concreteFlow, {
        viewBoxWidth: 460,
        maxNodes: 6,
        muteLabels: true,
        freshness: { status: "live", stale: false }
      });
      const mutedStaleSvg = flowSandbox.buildFlowCanvasSvg(concreteFlow, {
        viewBoxWidth: 460,
        maxNodes: 6,
        muteLabels: true,
        freshness: { status: "stale", stale: true }
      });
      assert.match(unmutedSvg, /flow-node-label/);
      assert.equal(mutedLiveSvg.includes("flow-node-label"), false, "SM-2 muted SVG strips node labels");
      assert.equal(mutedLiveSvg.includes("flow-node-sublabel"), false, "SM-2 muted SVG strips node sublabels");
      assert.match(mutedLiveSvg, /data-muted="true"/);
      assert.match(mutedLiveSvg, /flowCanvasDotGrid/);
      const rectMatches = mutedLiveSvg.match(/class="flow-node-rect"/g) || [];
      assert.ok(rectMatches.length >= 1 && rectMatches.length <= 6);
      assert.match(mutedLiveSvg, /class="flow-edge-path"/);
      assert.match(mutedLiveSvg, /class="flow-edge-step"[^>]*>1</);
      assert.match(mutedLiveSvg, /stroke="var\(--fresh-stroke\)"/);
      assert.match(mutedStaleSvg, /stroke="var\(--stale-stroke\)"/);
      assert.match(mutedStaleSvg, /stroke-dasharray="6 4"/);
      assert.match(mutedStaleSvg, /opacity="0\.78"/);

      // Navigate into Change Inspector -> Concrete Flow, select a node, and open Curator drawer
      panel.elements.get("calmAmbientStrip").dispatchEvent({ type: "click" });
      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      panel.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
      const nodeEl = Array.from(panel.elements.values()).find(
        (el) => el.classList.contains("flow-node") && el.getAttribute("data-file-path") === "src/step2.mjs"
      );
      assert.ok(nodeEl, "step2.mjs node must render in Concrete Flow");
      nodeEl.dispatchEvent({ type: "click" });
      await panel.settle();
      assert.equal(panel.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");

      // FR-3 / Spike 17.3 Branch (b) Option A: single-pull wide expansion preserves continuity with zero fabricated host promotion RPCs
      const outboundBeforeExpand = panel.outboundMessages.length;
      const expandBtn = panel.elements.get("btnExpandCanvas");
      expandBtn.dispatchEvent({ type: "click" });

      const shell = panel.elements.get("wideCanvasShell");
      assert.equal(shell.getAttribute("data-wide-mode"), "true");
      assert.equal(expandBtn.textContent, "Dock to Sidebar");
      assert.equal(expandBtn.getAttribute("aria-pressed"), "true");
      assert.equal(panel.elements.get("wideCanvasShellHeader").style.display, "flex");
      assert.equal(panel.elements.get("zoomNotchConcreteFlow").getAttribute("aria-checked"), "true");
      assert.equal(panel.elements.get("changeInspectorView").getAttribute("data-selected-file"), "src/step2.mjs");
      assert.equal(panel.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");

      const newOutbound = panel.outboundMessages.slice(outboundBeforeExpand);
      assert.equal(
        newOutbound.some(
          (m) => m.method === "ui/request-display-mode" || m.method === "ui/notifications/size-changed"
        ),
        false,
        "Spike 17.3 Branch (b) Option A forbids fabricated host promotion RPCs"
      );

      // Adaptive viewport tiers: 800px (wide-stacked, 760px viewBox) -> 1040px (wide-split, 760px viewBox, all 8 nodes)
      panel.setViewportWidth(800);
      assert.equal(shell.getAttribute("data-layout-tier"), "wide-stacked");
      assert.match(panel.elements.get("flowCanvasStage").innerHTML, /viewBox="0 0 760 /);

      panel.setViewportWidth(1040);
      assert.equal(shell.getAttribute("data-layout-tier"), "wide-split");
      assert.match(panel.elements.get("flowCanvasStage").innerHTML, /viewBox="0 0 760 /);
      assert.match(panel.elements.get("flowCanvasStage").innerHTML, /data-node-count="6"/);
      // Wide 760px layout also expands >6 nodes (up to 16) when supplied a larger flow
      const wide8Nodes = Array.from({ length: 8 }, (_, idx) => ({
        id: `wn${idx + 1}`,
        index: idx + 1,
        label: `step${idx + 1}.mjs`,
        sublabel: "src",
        filePath: `src/step${idx + 1}.mjs`,
        status: "modified",
        risk: "low"
      }));
      const wide8Svg = flowSandbox.buildFlowCanvasSvg(
        { nodes: wide8Nodes, edges: [] },
        { viewBoxWidth: 760, maxNodes: 16, freshness: { status: "live", stale: false } }
      );
      assert.match(wide8Svg, /data-node-count="8"/);

      // Export Offline HTML from #wideShellExportHtmlBtn
      panel.elements.get("wideShellExportHtmlBtn").dispatchEvent({ type: "click" });
      await panel.settle();
      assert.equal(panel.elements.get("toastBanner").classList.contains("toast-ok"), true);
      assert.match(panel.elements.get("toastText").textContent, /Exported HTML/);

      // Dock back to sidebar -> state & drawer preserved
      expandBtn.dispatchEvent({ type: "click" });
      assert.equal(shell.getAttribute("data-wide-mode"), "false");
      assert.equal(expandBtn.textContent, "Expand Canvas ↗");
      assert.equal(panel.elements.get("zoomNotchConcreteFlow").getAttribute("aria-checked"), "true");
      assert.equal(panel.elements.get("changeInspectorView").getAttribute("data-selected-file"), "src/step2.mjs");
      assert.equal(panel.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");

      // Export Offline HTML from #gearExportHtmlBtn
      panel.elements.get("btnGearSettings").dispatchEvent({ type: "click" });
      panel.elements.get("gearExportHtmlBtn").dispatchEvent({ type: "click" });
      await panel.settle();
      assert.equal(panel.elements.get("settingsPopover").classList.contains("open"), false);
      assert.equal(panel.elements.get("toastBanner").classList.contains("toast-ok"), true);

      const exportCalls = panel.toolCalls.filter((c) => c.name === "vibe_debrief_export_html");
      assert.equal(exportCalls.length, 2, "Both export buttons must invoke vibe_debrief_export_html");
      const exportedFiles = readdirSync(customVizDir).filter((f) => f.endsWith(".html")).sort();
      assert.ok(exportedFiles.length >= 1, "Standalone HTML artifact must exist under ZCODE_VISUALIZATION_DIR");
      const exportedHtml = readFileSync(join(customVizDir, exportedFiles[0]), "utf8");
      assert.match(exportedHtml, /max-width:\s*1080px/);
      assert.match(exportedHtml, /prefers-color-scheme:\s*light/);
      assert.equal(/<script[^>]+src=/i.test(exportedHtml), false);
      assert.equal(/<link[^>]+href=/i.test(exportedHtml), false);
      assert.equal(/\bfetch\s*\(/.test(exportedHtml), false);
      assert.equal(/\bXMLHttpRequest\b/.test(exportedHtml), false);
      const dataLine = exportedHtml.split("\n").find((l) => l.includes("var DATA ="));
      assert.ok(dataLine && !dataLine.includes("<"), "DATA payload must escape < as \\u003c");
      runStandaloneExportOffline(exportedHtml);

      // Export error preserves selection & shows risk toast
      const failPanel = createCockpitE2eHarness({
        workspace,
        home,
        extraEnv: NO_AI_ENV,
        onToolCall: async (name) => {
          if (name === "vibe_debrief_export_html") {
            throw new Error("Disk full during export");
          }
          return undefined;
        }
      });
      await failPanel.settle();
      failPanel.elements.get("calmAmbientStrip").dispatchEvent({ type: "click" });
      failPanel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      const selectedBeforeFail = failPanel.elements.get("changeInspectorView").getAttribute("data-selected-file");
      failPanel.elements.get("btnGearSettings").dispatchEvent({ type: "click" });
      failPanel.elements.get("gearExportHtmlBtn").dispatchEvent({ type: "click" });
      await failPanel.settle();
      assert.equal(failPanel.elements.get("toastBanner").classList.contains("toast-risk"), true);
      assert.match(failPanel.elements.get("toastText").textContent, /Disk full during export/);
      assert.equal(
        failPanel.elements.get("changeInspectorView").getAttribute("data-selected-file"),
        selectedBeforeFail
      );
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });

  it("Check 3 (FR-6, FR-7, FR-8, RULE-1, RULE-2) — Change Inspector works with AI thread disabled, 100% anchors resolve, 3 notches are fluff-free, and Spike 14.5 Branch (b) copy+toast holds", async () => {
    const dirtyRepo = createTempGitWorkspace({
      prefix: "vc-acc-check3-dirty-",
      files: {
        "src/auth.mjs": "export function verifyToken(tok) {\n  return Boolean(tok && tok.startsWith('v1_'));\n}\n",
        "src/session.mjs": [
          "import { verifyToken } from \"./auth.mjs\";",
          "export function openSession(tok) {",
          "  if (!verifyToken(tok)) return null;",
          "  return { active: true };",
          "}",
          ""
        ].join("\n"),
        "src/route.mjs": [
          "import { openSession } from \"./session.mjs\";",
          "export function handleAuth(req) {",
          "  return openSession(req.token);",
          "}",
          ""
        ].join("\n")
      }
    });
    const cleanRepo = createTempGitWorkspace({
      prefix: "vc-acc-check3-clean-",
      commit: false,
      files: {
        "src/core.mjs": "export function computeHash(s) {\n  return String(s).length;\n}\n"
      }
    });
    assert.equal(cleanRepo.git(["add", "-A"]).status, 0);
    assert.equal(
      cleanRepo.git(["commit", "-qm", "Add computeHash helper in src/core.mjs"], {
        GIT_AUTHOR_DATE: "2026-01-05T10:00:00+00:00",
        GIT_COMMITTER_DATE: "2026-01-05T10:00:00+00:00"
      }).status,
      0
    );
    const home = createTempHome({ prefix: "vc-acc-check3-home-" });

    try {
      // Introduce uncommitted multi-file changes with ZERO AI chat history (turnCount: 0, keys unset)
      dirtyRepo.write(
        "src/auth.mjs",
        "export function verifyToken(tok) {\n  if (!tok) return false;\n  return tok.startsWith('v2_');\n}\n"
      );
      dirtyRepo.write(
        "src/session.mjs",
        [
          "import { verifyToken } from \"./auth.mjs\";",
          "export function openSession(tok) {",
          "  if (!verifyToken(tok)) return { active: false };",
          "  return { active: true, version: 2 };",
          "}",
          ""
        ].join("\n")
      );

      await withEnv(NO_AI_ENV, async () => {
        const directPayload = deriveChangeInspector(dirtyRepo.root);
        assert.equal(directPayload.aiUsed, false);
        assert.equal(directPayload.notches.plainWhy.label, "Plain Why");
        assert.equal(directPayload.notches.concreteFlow.label, "Concrete Flow");
        assert.equal(directPayload.notches.exactCode.label, "Exact Code");
        assert.ok(assertChangeInspectorAnchorsResolve(dirtyRepo.root, directPayload) > 0);
        assert.deepEqual(lintChangeInspectorCopy(directPayload), []);

        const cleanPayload = deriveChangeInspector(cleanRepo.root);
        assert.equal(cleanPayload.aiUsed, false);
        assert.equal(cleanPayload.mode, "head-commit");
        assert.match(cleanPayload.badge.label, /^HEAD commit [0-9a-f]{7}$/);
        assert.ok(assertChangeInspectorAnchorsResolve(cleanRepo.root, cleanPayload) > 0);
        assert.deepEqual(lintChangeInspectorCopy(cleanPayload), []);
      });

      // E2E panel interaction: 3-notch dial glide + Spike 14.5 Branch (b) copy+toast with zero RPCs
      const panel = createCockpitE2eHarness({
        workspace: dirtyRepo,
        home,
        initTheme: "dark",
        clipboardAvailable: true,
        extraEnv: NO_AI_ENV
      });
      await panel.settle();

      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      const inspectorEl = panel.elements.get("changeInspectorView");
      assert.equal(inspectorEl.style.display, "flex");
      assert.equal(panel.elements.get("zoomNotchPlainWhy").getAttribute("aria-checked"), "true");

      // Glide via keyboard ArrowRight / ArrowLeft across all 3 notches keeping selection
      const selectedFile = inspectorEl.getAttribute("data-selected-file");
      assert.ok(selectedFile);
      const dial = panel.elements.get("zoomDial");
      dial.dispatchEvent({ type: "keydown", key: "ArrowRight", preventDefault() {} });
      assert.equal(panel.elements.get("zoomNotchConcreteFlow").getAttribute("aria-checked"), "true");
      assert.equal(inspectorEl.getAttribute("data-selected-file"), selectedFile);

      dial.dispatchEvent({ type: "keydown", key: "ArrowRight", preventDefault() {} });
      assert.equal(panel.elements.get("zoomNotchExactCode").getAttribute("aria-checked"), "true");
      assert.equal(inspectorEl.getAttribute("data-selected-file"), selectedFile);

      dial.dispatchEvent({ type: "keydown", key: "ArrowLeft", preventDefault() {} });
      assert.equal(panel.elements.get("zoomNotchConcreteFlow").getAttribute("aria-checked"), "true");

      // Activate .file-line-link -> copies <file>:<line>, shows polite Copied toast, zero outbound RPCs
      panel.elements.get("zoomNotchPlainWhy").dispatchEvent({ type: "click" });
      const links = panel.elements.get("plainWhyBullets").querySelectorAll(".file-line-link");
      assert.ok(links.length >= 1, "Plain Why must render clickable .file-line-link anchors");
      const expectedRef = links[0].getAttribute("data-proof-ref");
      assert.match(expectedRef, /^[^:]+:\d+$/);

      const callsBeforeCopy = panel.toolCalls.length;
      const outboundBeforeCopy = panel.outboundMessages.length;
      links[0].dispatchEvent({ type: "click", stopPropagation() {} });
      await panel.settle();
      assert.equal(panel.toolCalls.length, callsBeforeCopy, "Branch (b) proof copy emits zero MCP calls");
      assert.equal(panel.outboundMessages.length, outboundBeforeCopy, "Branch (b) proof copy emits zero outbound RPCs");
      assert.ok(panel.copiedTexts.includes(expectedRef));
      assert.equal(panel.elements.get("toastBanner").classList.contains("toast-ok"), true);
      assert.equal(panel.elements.get("toastText").textContent, `Copied ${expectedRef}`);

      // Clipboard unavailable fallback toast
      const noClipPanel = createCockpitE2eHarness({
        workspace: dirtyRepo,
        home,
        clipboardAvailable: false,
        extraEnv: NO_AI_ENV
      });
      await noClipPanel.settle();
      noClipPanel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      const noClipLinks = noClipPanel.elements.get("plainWhyBullets").querySelectorAll(".file-line-link");
      const noClipCallsBefore = noClipPanel.toolCalls.length;
      noClipLinks[0].dispatchEvent({ type: "click", stopPropagation() {} });
      await noClipPanel.settle();
      assert.equal(noClipPanel.toolCalls.length, noClipCallsBefore);
      assert.equal(noClipPanel.elements.get("toastBanner").classList.contains("toast-warn"), true);
      assert.match(noClipPanel.elements.get("toastText").textContent, /^Copy unavailable — open /);

      // Clean-tree HEAD fallback renders in panel cleanly
      const cleanPanel = createCockpitE2eHarness({ workspace: cleanRepo, home, extraEnv: NO_AI_ENV });
      await cleanPanel.settle();
      cleanPanel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      assert.match(cleanPanel.elements.get("inspectorBadgeLabel").textContent, /^HEAD commit [0-9a-f]{7}$/);
    } finally {
      dirtyRepo.cleanup();
      cleanRepo.cleanup();
      home.cleanup();
    }
  });

  it("Check 4 (FR-5, FR-9, SM-3) — out-of-band edit flips freshness pulse stale and git-hash lock flags divergence alongside validated atlas/guardrail tools", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vc-acc-check4-repo-",
      files: {
        "src/service.mjs": "export function serve() {\n  return 'live-v1';\n}\n",
        "src/helper.mjs": "export function assist() {\n  return 1;\n}\n"
      }
    });
    const home = createTempHome({ prefix: "vc-acc-check4-home-" });

    try {
      // Non-color stale cues in CSS (SM-3)
      assert.match(PANEL_STYLE, /\.freshness-pulse\.is-stale[\s\S]*border-style:\s*dashed/);
      assert.match(PANEL_STYLE, /\.freshness-pulse\.is-stale[\s\S]*opacity:\s*0\.78/);

      // Lock the watched file via a published state so git-hash lock checks divergence
      await callRealMcpTool(
        "vibe_debrief_publish",
        {
          responseType: "implementation",
          tldrHeadline: "Locked service.mjs baseline.",
          touchedFiles: [{ path: "src/service.mjs", shortName: "service.mjs", role: "Core", risk: "low" }]
        },
        { workspace, home, env: NO_AI_ENV }
      );

      const panel = createCockpitE2eHarness({
        workspace,
        home,
        initTheme: "dark",
        extraEnv: NO_AI_ENV
      });
      await panel.settle();

      const pulse = panel.elements.get("freshnessPulse");
      assert.equal(pulse.classList.contains("is-live"), true);
      assert.equal(pulse.classList.contains("is-stale"), false);

      // Initial git-hash lock snapshot is live
      const liveStateRes = await callRealMcpTool("vibe_debrief_get_state", {}, { workspace, home, env: NO_AI_ENV });
      const liveFreshness = liveStateRes.structuredContent.freshness.surfaces.currentDebrief;
      assert.equal(liveFreshness.stale, false);
      assert.equal(liveFreshness.status, "live");
      assert.ok(liveFreshness.lock && liveFreshness.headSha);

      // Out-of-band edit on disk
      workspace.write("src/service.mjs", "export function serve() {\n  return 'edited-out-of-band';\n}\n");

      // Git-hash lock divergence flagged via MCP refresh
      const staleStateRes = await callRealMcpTool(
        "vibe_debrief_get_state",
        { refresh: true },
        { workspace, home, env: NO_AI_ENV }
      );
      const staleFreshness = staleStateRes.structuredContent.freshness.surfaces.currentDebrief;
      assert.equal(staleFreshness.stale, true);
      assert.equal(staleFreshness.status, "stale");
      assert.notEqual(staleFreshness.currentLock, staleFreshness.lock);
      assert.ok(staleFreshness.changed.includes("src/service.mjs"));

      // Panel freshness pulse flips to .is-stale on refresh click
      pulse.dispatchEvent({ type: "click" });
      await panel.settle();
      assert.equal(pulse.classList.contains("is-stale"), true);
      assert.equal(panel.elements.get("pulseLabel").textContent, "Edited on disk");

      // Epic 12.3 Atlas & Guardrail stdio round trip + invalid input rejection
      const scan1 = await callRealMcpTool(
        "vibe_debrief_atlas_scan",
        { scope: "full" },
        { workspace, home, env: NO_AI_ENV }
      );
      assert.ok(scan1.structuredContent.atlas?.litFogged);
      assert.ok(scan1.structuredContent.atlas?.freshStatus);

      const ratifyRes = await callRealMcpTool(
        "vibe_debrief_guardrail_action",
        { action: "ratify", filePath: "src/service.mjs" },
        { workspace, home, env: NO_AI_ENV }
      );
      assert.equal(ratifyRes.structuredContent.guardrailAction?.status, "ratified");

      // Out-of-band edit after ratification flags only src/service.mjs stale
      workspace.write("src/service.mjs", "export function serve() {\n  return 'edited-after-ratify';\n}\n");
      const scan2 = await callRealMcpTool(
        "vibe_debrief_atlas_scan",
        { scope: "full" },
        { workspace, home, env: NO_AI_ENV }
      );
      const atlasFresh = scan2.structuredContent.atlas?.freshStatus;
      assert.equal(atlasFresh?.stale, true, "Edited ratified file must flip stale in atlas");
      assert.ok(atlasFresh?.changed.includes("src/service.mjs"));
      assert.equal(atlasFresh?.changed.includes("src/helper.mjs"), false, "Unchanged file must not flip stale");

      // Invalid atlas scope returns tool error without corrupting atlas
      const invalidRes = await runMcpServer({
        messages: [
          { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "vibe_debrief_atlas_scan", arguments: { scope: "bogus" } } }
        ],
        cwd: workspace.root,
        env: mcpEnv(workspace, home, NO_AI_ENV)
      });
      assert.equal(invalidRes.exitCode, 0);
      const invalidFrame = JSON.parse(invalidRes.stdout.trim().split("\n")[0]);
      assert.equal(invalidFrame.result?.isError, true);
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });

  it("Check 5 (FR-10, FR-11, SM-4, RULE-3, C5) — auto-derived Study Guide links to live code with zero upkeep and Curator Story stays bounded ~20s", async () => {
    const repo = createTempGitWorkspace({
      prefix: "vc-acc-check5-multi-",
      files: {
        "README.md": "# Queue Studio\n\nResilient retry queue with atomic state persistence.\n",
        "package.json": JSON.stringify({ name: "queue-studio", type: "module", version: "1.0.0" }, null, 2),
        "src/backoff.mjs": BACKOFF_SRC,
        "src/atomicStore.mjs": ATOMIC_STORE_SRC,
        "src/retryQueue.mjs": RETRY_QUEUE_SRC
      }
    });
    const trivialRepo = createTempGitWorkspace({
      prefix: "vc-acc-check5-trivial-",
      files: {
        "README.md": "# Notes\n\nJust a single readme.\n"
      }
    });
    const home = createTempHome({ prefix: "vc-acc-check5-home-" });

    try {
      await withEnv(NO_AI_ENV, async () => {
        const guide = deriveStudyGuide(repo.root);
        assert.ok(guide.cards.length >= 2, "Must auto-derive >= 2 repo concept cards with keys unset");
        assert.deepEqual(lintStudyGuideCopy(guide), []);
        assert.ok(assertStudyGuideAnchorsResolve(repo.root, guide) >= guide.cards.length);

        const emptyGuide = deriveStudyGuide(trivialRepo.root);
        assert.equal(emptyGuide.cards.length, 0);
        assert.equal(emptyGuide.emptyMessage, STUDY_GUIDE_EMPTY_STATE_COPY);

        // Curator story (FR-11, SM-4): 3 beats, bounded <= 22 words/sentence, <= 66 total words, <= 22s, disk anchors
        const story = await buildCuratorStory(
          repo.root,
          { kind: "file", filePath: "src/backoff.mjs" },
          { studyGuide: guide }
        );
        assert.equal(story.ok, true);
        assert.ok(story.beats.whyItExists && story.beats.conceptTechnique && story.beats.connectsTo);
        assert.ok(story.beats.conceptTechnique.cardId, "Backoff story must cross-link to a Study Guide card");
        assert.deepEqual(lintCuratorStory(story, guide), []);
        assert.ok(assertCuratorStoryAnchorsResolve(repo.root, story) >= 4);
      });

      // E2E panel Study Guide + zero manual upkeep + reversible mute + Curator drawer opt-in Listen
      const panel1 = createCockpitE2eHarness({ workspace: repo, home, extraEnv: NO_AI_ENV });
      await panel1.settle();
      assert.equal(existsSync(join(repo.root, ".zcode")), false);

      panel1.elements.get("actionLearnConcepts").dispatchEvent({ type: "click" });
      assert.equal(panel1.elements.get("studyGuideView").style.display, "flex");
      assert.equal(panel1.elements.get("studyGuideEmptyNote").style.display, "none");

      const studyGrid = panel1.elements.get("studyGuideGrid");
      const muteBtns = studyGrid.querySelectorAll(".concept-mute-btn");
      assert.ok(muteBtns.length >= 2, "Study Guide must render auto-derived cards");
      // C5 zero manual upkeep: no add/create/edit concept form controls in Study Guide view
      assert.equal(/add concept|new card|create card|edit card/i.test(PANEL_HTML), false);

      // Mute first concept ("Already know this") -> persists across reload -> reverse cleanly
      const mutedId = muteBtns[0].getAttribute("data-concept-id");
      muteBtns[0].dispatchEvent({ type: "click", stopPropagation() {} });
      await panel1.settle();
      assert.ok(loadPersistedState(repo.root).mutedStudyConcepts.includes(mutedId));

      const panel2 = createCockpitE2eHarness({ workspace: repo, home, extraEnv: NO_AI_ENV });
      await panel2.settle();
      panel2.elements.get("actionLearnConcepts").dispatchEvent({ type: "click" });
      assert.ok(loadPersistedState(repo.root).mutedStudyConcepts.includes(mutedId));
      const mutedPills = panel2.elements.get("studyGuideGrid").querySelectorAll(".concept-muted-pill");
      const restoreBtn = mutedPills.find((el) => el.getAttribute("data-concept-id") === mutedId);
      assert.ok(restoreBtn, "Muted concept pill must allow reversing mute");
      restoreBtn.dispatchEvent({ type: "click", stopPropagation() {} });
      await panel2.settle();
      assert.equal(loadPersistedState(repo.root).mutedStudyConcepts.includes(mutedId), false);

      // Tap a .curator-file-chip -> opens #curatorDrawer, speech stays strictly opt-in until Listen clicked
      const fileChip = panel2.elements.get("studyGuideGrid").querySelectorAll(".curator-file-chip")[0];
      assert.ok(fileChip);
      fileChip.dispatchEvent({ type: "click", stopPropagation() {} });
      await panel2.settle();
      assert.equal(panel2.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");
      assert.equal(panel2.spokenUtterances.length, 0, "Curator drawer must never auto-play audio");

      panel2.elements.get("btnCuratorListen").dispatchEvent({ type: "click" });
      assert.equal(panel2.spokenUtterances.length, 1);
      panel2.elements.get("btnCuratorListen").dispatchEvent({ type: "click" });
      assert.equal(panel2.getSpeechCancelCount(), 1);

      // Trivial repo renders exact empty state copy with grid hidden
      const trivialPanel = createCockpitE2eHarness({ workspace: trivialRepo, home, extraEnv: NO_AI_ENV });
      await trivialPanel.settle();
      trivialPanel.elements.get("actionLearnConcepts").dispatchEvent({ type: "click" });
      assert.equal(trivialPanel.elements.get("studyGuideGrid").style.display, "none");
      assert.equal(trivialPanel.elements.get("studyGuideEmptyNote").style.display, "block");
      assert.equal(trivialPanel.elements.get("studyGuideEmptyNote").textContent, STUDY_GUIDE_EMPTY_STATE_COPY);
    } finally {
      repo.cleanup();
      trivialRepo.cleanup();
      home.cleanup();
    }
  });

  it("Check 6 (FR-12, FR-13, FR-14, SM-5, SM-6) — side-channel isolates main thread, all entry points are click-only, quiet rhythm & Epic 13 agent-contract hold", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vc-acc-check6-repo-",
      files: {
        "src/backoff.mjs": BACKOFF_SRC,
        "src/atomicStore.mjs": ATOMIC_STORE_SRC,
        "src/retryQueue.mjs": RETRY_QUEUE_SRC
      }
    });
    const home = createTempHome({ prefix: "vc-acc-check6-home-" });

    // Local stub server for FR-12 keyed side-channel test
    let stubServer = null;
    try {
      stubServer = createServer((req, res) => {
        let raw = "";
        req.on("data", (c) => {
          raw += c;
        });
        req.on("end", () => {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      summary: "computeDelay in src/backoff.mjs:2 caps retry wait at 2000ms.",
                      detail: "It keeps repeated failures from stalling callers forever."
                    })
                  }
                }
              ]
            })
          );
        });
      });
      await new Promise((resolveListen) => stubServer.listen(0, "127.0.0.1", resolveListen));
      const { port } = stubServer.address();
      const stubBaseUrl = `http://127.0.0.1:${port}/v1`;

      // 1. Epic 13 agent contract: skills/ & commands/ have zero banned persona / 4-card / per-turn instructions
      const mdFiles = [
        ...collectMarkdownFiles(join(REPO_ROOT, "skills")),
        ...collectMarkdownFiles(join(REPO_ROOT, "commands"))
      ];
      for (const filePath of mdFiles) {
        assert.deepEqual(
          lintAgentContractMarkdown(readFileSync(filePath, "utf8"), relative(REPO_ROOT, filePath)),
          []
        );
      }

      // 2. Routine 1-file hook turn writes NO currentDebrief (Story 13.6) and stays quiet
      workspace.write(
        "src/backoff.mjs",
        BACKOFF_SRC.replace("return Math.min(2000", "return Math.min(4000")
      );
      await runHookRunner(
        "user-prompt",
        { prompt: "SECRET_PROMPT_CANARY Explain backoff cap" },
        { cwd: workspace.root, env: mcpEnv(workspace, home, NO_AI_ENV) }
      );
      await runHookRunner(
        "post-tool",
        { tool_name: "Edit", tool_input: { file_path: "src/backoff.mjs" } },
        { cwd: workspace.root, env: mcpEnv(workspace, home, NO_AI_ENV) }
      );
      await runHookRunner(
        "stop",
        { last_assistant_message: "SECRET_REPLY_CANARY Check computeDelay in src/backoff.mjs:2" },
        { cwd: workspace.root, env: mcpEnv(workspace, home, NO_AI_ENV) }
      );

      let stateAfterRoutineStop = loadPersistedState(workspace.root);
      assert.equal(stateAfterRoutineStop.currentDebrief?.id, "welcome-debrief", "Routine stop hook must write no currentDebrief");
      assert.equal(stateAfterRoutineStop.history.length, 0, "Routine stop hook must append no history");
      assert.equal(stateAfterRoutineStop.rhythm?.mode, "quiet");
      assert.equal(stateAfterRoutineStop.rhythm?.activeSignal ?? null, null);

      // 3. Routine vibe_debrief_publish produces NO proactive milestone surface & stop preserves agentPublishedThisTurn
      await callRealMcpTool(
        "vibe_debrief_publish",
        {
          responseType: "implementation",
          tldrHeadline: "Routine single-file tweak.",
          touchedFiles: [{ path: "src/backoff.mjs", shortName: "backoff.mjs", role: "Core", risk: "low" }]
        },
        { workspace, home, env: NO_AI_ENV }
      );
      const stateAfterRoutinePublish = loadPersistedState(workspace.root);
      assert.equal(stateAfterRoutinePublish.agentPublishedThisTurn, true);
      assert.equal(stateAfterRoutinePublish.rhythm?.activeSignal ?? null, null, "Routine publish stays quiet");

      // Stop hook preserves agentPublishedThisTurn's currentDebrief without overwriting it
      const savedHeadline = stateAfterRoutinePublish.currentDebrief?.tldrHeadline;
      await runHookRunner(
        "stop",
        { last_assistant_message: "SECRET_REPLY_CANARY Check computeDelay in src/backoff.mjs:2" },
        { cwd: workspace.root, env: mcpEnv(workspace, home, NO_AI_ENV) }
      );
      assert.equal(
        loadPersistedState(workspace.root).currentDebrief?.tldrHeadline,
        savedHeadline,
        "Stop hook must not overwrite agent-published currentDebrief"
      );

      // Seed a cold-start recap commit snapshot so all 5 FR-13 click entry points are testable
      savePersistedState(workspace.root, {
        resumeRecap: {
          headline: "Since your last session",
          summary: "1 recent commit in backoff logic.",
          commitCount: 1,
          commits: [
            {
              hash: "abc1234567890",
              shortHash: "abc1234",
              subject: "Cap backoff retries",
              date: "2026-12-01T10:00:00.000Z",
              files: ["src/backoff.mjs"]
            }
          ]
        }
      });

      // 4. FR-12 Side-channel isolation: byte-identical main-thread state (both no-key non-persisted & stubbed persisted)
      const beforeSnap = snapshotMainThreadState(workspace.root);

      const noKeyAsk = await callRealMcpTool(
        "vibe_debrief_get_state",
        {
          explainRequest: {
            mode: "ask",
            scope: { scopeKind: "file", filePath: "src/backoff.mjs" },
            question: "Why cap retries here?",
            persistHistory: false
          }
        },
        { workspace, home, env: NO_AI_ENV }
      );
      assert.ok(assertSideChannelAnchorsResolve(workspace.root, noKeyAsk.structuredContent.explainResult) >= 1);
      assertMainThreadStateByteIdentical(
        beforeSnap,
        snapshotMainThreadState(workspace.root),
        "FR-12 non-persisted",
        { strictStateFileBytes: true }
      );

      const stubKeyAsk = await callRealMcpTool(
        "vibe_debrief_get_state",
        {
          explainRequest: {
            mode: "ask",
            scope: { scopeKind: "file", filePath: "src/backoff.mjs" },
            question: "What does computeDelay cap?",
            persistHistory: true
          }
        },
        {
          workspace,
          home,
          env: {
            VIBE_DEBRIEF_OPENAI_KEY: "test-stub-key",
            VIBE_DEBRIEF_OPENAI_BASE_URL: stubBaseUrl
          }
        }
      );
      assert.ok(assertSideChannelAnchorsResolve(workspace.root, stubKeyAsk.structuredContent.explainResult) >= 1);
      assertMainThreadStateByteIdentical(
        beforeSnap,
        snapshotMainThreadState(workspace.root),
        "FR-12 persisted history",
        { strictStateFileBytes: false }
      );

      // SM-5: Routine vibe_debrief_get_state({}) never leaks side-channel Q&A or reply canary
      const routinePanelState = await callRealMcpTool("vibe_debrief_get_state", {}, { workspace, home, env: NO_AI_ENV });
      const routineJson = JSON.stringify(routinePanelState);
      assert.equal("sideChannelHistory" in routinePanelState.structuredContent, false);
      assert.equal(routineJson.includes("What does computeDelay cap?"), false);
      assert.equal(routineJson.includes("SECRET_REPLY_CANARY"), false);

      // 5. FR-13: All 5 click-only entry points open #explainDrawer with zero ui/message emissions
      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "dark", extraEnv: NO_AI_ENV });
      await panel.settle();
      const drawer = panel.elements.get("explainDrawer");
      const scopeBar = panel.elements.get("explainScopeBar");

      // (a) ai-reply
      panel.elements.get("btnExplainAiReply").dispatchEvent({ type: "click" });
      await panel.settle();
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.match(scopeBar.innerHTML, /Scoped to reply/);
      panel.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });

      // (b) recent-change-row
      panel.elements.get("resumeRecapExplain_0").dispatchEvent({ type: "click", stopPropagation() {} });
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.match(scopeBar.innerHTML, /Scoped to recent change/);
      panel.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });

      // (c) flow-node
      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      panel.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
      const flowNode = Array.from(panel.elements.values()).find(
        (el) => el.classList.contains("flow-node") && el.getAttribute("data-file-path") === "src/backoff.mjs"
      );
      assert.ok(flowNode);
      flowNode.dispatchEvent({ type: "click" });
      await panel.settle();
      panel.dispatchWindowKeydown({ key: "Escape", preventDefault() {} }); // close curatorDrawer
      panel.elements.get("btnFlowExplainNode").dispatchEvent({ type: "click" });
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.match(scopeBar.innerHTML, /Scoped to flow item/);
      panel.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });

      // (d) symbol-chip
      panel.elements.get("zoomNotchExactCode").dispatchEvent({ type: "click" });
      const symExplain = panel.elements.get("codeProofSymbolExplain_0");
      assert.ok(symExplain);
      symExplain.dispatchEvent({ type: "click", stopPropagation() {} });
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.match(scopeBar.innerHTML, /Scoped to symbol/);
      panel.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });

      // (e) curator-handoff
      panel.elements.get("codeProofSymbol_0").dispatchEvent({ type: "click", stopPropagation() {} });
      await panel.settle();
      panel.elements.get("btnCuratorAskAbout").dispatchEvent({ type: "click" });
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.match(scopeBar.innerHTML, /Scoped to symbol/);
      assert.equal(panel.outboundMessages.filter((m) => m.method === "ui/message").length, 0);

      // 6. FR-14 & SM-6: Milestone (>= 3 files) and Cold-Start (>= 24h) each surface at most one calm signal
      const milestoneRes = await callRealMcpTool(
        "vibe_debrief_publish",
        {
          moment: "milestone",
          scopeSummary: "Retry queue wiring landed across three modules.",
          touchedFiles: ["src/backoff.mjs", "src/atomicStore.mjs", "src/retryQueue.mjs"]
        },
        { workspace, home, env: NO_AI_ENV }
      );
      assert.equal(milestoneRes.structuredContent.rhythm?.activeSignal?.kind, "milestone");

      // Cold-start (>= 24h gap) -> at most 1 calm resume signal
      savePersistedState(workspace.root, {
        lastSessionAt: new Date(Date.now() - 36 * 3600 * 1000).toISOString(),
        rhythm: { mode: "quiet", activeSignal: null }
      });
      workspace.write("src/backoff.mjs", BACKOFF_SRC + "\n// second commit for cold-start gap\n");
      assert.equal(workspace.git(["add", "-A"]).status, 0);
      assert.equal(workspace.git(["commit", "-qm", "Cold-start gap commit"]).status, 0);
      await runHookRunner("session-start", {}, { cwd: workspace.root, env: mcpEnv(workspace, home, NO_AI_ENV) });
      const coldState = loadPersistedState(workspace.root);
      assert.ok(
        coldState.resumeRecap && coldState.resumeRecap.commits.length >= 1,
        "Cold-start session-start must surface one calm resume recap"
      );
    } finally {
      if (stubServer) {
        await new Promise((resolveClose) => stubServer.close(resolveClose));
      }
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 18.2 — VibeCompass brand sweep, C3 export/manifest parity & AD-1 governance", () => {
  const MANIFEST_BANNED_TERMS = [
    /\b(?:asd-)?ste-?(?:80|100)\b/i,
    /\brungs?\b/i,
    /\bdecoder\b/i,
    /\bdebrief\b/i,
    /\bflowdiff\b/i,
    /\bdiff\b/i,
    /\b3b1b\b/i,
    /\beli5\b/i,
    /\bvibe[-\s]?mentor\b/i,
    /\bvibe[-\s]?coder\s+buddy\b/i,
    /\bvisual[-\s]?mapper\b/i,
    /\bindie[-\s]?founder\b/i,
    /\bpure\s+eli5\b/i
  ];

  it("produces C1/C3-clean standalone HTML exports for both default and Stage 2 fallback views", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vc-18-2-export-",
      files: {
        "README.md": "# Retry Service\n\nBounded backoff and atomic state writes.\n",
        "src/backoff.mjs": BACKOFF_SRC,
        "src/atomicStore.mjs": ATOMIC_STORE_SRC
      }
    });
    const home = createTempHome({ prefix: "vc-18-2-export-home-" });

    try {
      await withEnv({ ...home.env, ...NO_AI_ENV }, async () => {
        const state = buildFullPanelState(workspace.root, { turnCount: 0 });
        const defaultExport = generateStandaloneHtmlArtifact(state);
        assert.match(defaultExport, /<title>VibeCompass Snapshot · /);
        assert.deepEqual(lintPanelShell(defaultExport, { checkLegacyIds: false }), []);

        const stage2Export = generateStandaloneHtmlArtifact(state, {
          conceptSlug: "bounded-backoff",
          targetPlugin: "visualize"
        });
        assert.match(stage2Export, /<title>VibeCompass Snapshot · /);
        assert.deepEqual(lintPanelShell(stage2Export, { checkLegacyIds: false }), []);
      });
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });

  it("ships VibeCompass branding at 0.5.0 with zero C3 jargon in plugin.json, marketplace.json, README.md, and MCP/hook metadata", async () => {
    const pluginJson = JSON.parse(readFileSync(join(REPO_ROOT, ".zcode-plugin", "plugin.json"), "utf8"));
    const marketplaceJson = JSON.parse(readFileSync(join(REPO_ROOT, "..", "marketplace.json"), "utf8"));
    const marketplaceEntry = marketplaceJson.plugins.find((p) => p.name === "vibe-debrief");
    assert.ok(marketplaceEntry, "marketplace.json must retain AD-1 slug 'vibe-debrief'");

    // AD-1 compatibility anchors stay fixed
    assert.equal(pluginJson.name, "vibe-debrief");
    assert.equal(pluginJson.version, "0.5.0");
    assert.equal(pluginJson.ui?.surfaces?.[0]?.id, "vibe-debrief");
    assert.equal(pluginJson.ui?.surfaces?.[0]?.server, "vibe-debrief");
    assert.equal(pluginJson.ui?.surfaces?.[0]?.resourceUri, "ui://vibe-debrief/panel.html");
    assert.equal(marketplaceEntry.source, "./vibe-debrief");
    assert.equal(marketplaceEntry.version, "0.5.0");

    // User-facing strings brand as VibeCompass and contain zero C3 banned terms
    assert.equal(pluginJson.author?.name, "VibeCompass");
    assert.equal(marketplaceEntry.displayName, "VibeCompass");
    assert.equal(marketplaceEntry.displayName_i18n?.["zh-CN"], "VibeCompass");
    const surfaceTitles = Object.values(pluginJson.ui?.surfaces?.[0]?.title || {});
    assert.ok(surfaceTitles.length >= 3);
    for (const title of surfaceTitles) {
      assert.equal(title, "VibeCompass");
    }

    const userFacingFields = [
      pluginJson.description,
      ...Object.values(pluginJson.description_i18n || {}),
      pluginJson.author?.name,
      ...surfaceTitles,
      marketplaceEntry.description,
      marketplaceEntry.displayName,
      ...Object.values(marketplaceEntry.displayName_i18n || {}),
      ...Object.values(marketplaceEntry.description_i18n || {})
    ];
    for (const text of userFacingFields) {
      for (const re of MANIFEST_BANNED_TERMS) {
        assert.doesNotMatch(String(text || ""), re, `Banned C3 term matched in manifest copy: ${text}`);
      }
    }

    const readmeText = readFileSync(join(REPO_ROOT, "README.md"), "utf8");
    assert.match(readmeText, /^# VibeCompass \(`v0\.5\.0`\)/);
    const readmeWithoutIdentifiers = readmeText
      .replace(/ui:\/\/vibe-debrief\/panel\.html/g, "")
      .replace(/\.zcode\/vibe-debrief-[a-z0-9./*-]+/gi, "")
      .replace(/\bvibe-debrief\b/g, "")
      .replace(/\bvibe_debrief_[a-z0-9_*]+/g, "");
    for (const re of MANIFEST_BANNED_TERMS) {
      assert.doesNotMatch(readmeWithoutIdentifiers, re, `Banned C3 term matched in README.md: ${re}`);
    }

    // Real MCP resources/list title & initialize serverInfo
    const workspace = createTempGitWorkspace({
      prefix: "vc-18-2-mcp-",
      files: { "README.md": "# MCP Brand Check\n" }
    });
    const home = createTempHome({ prefix: "vc-18-2-mcp-home-" });
    try {
      const mcp = await runMcpServer({
        messages: [
          { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
          { jsonrpc: "2.0", id: 2, method: "resources/list", params: {} }
        ],
        cwd: workspace.root,
        env: mcpEnv(workspace, home, NO_AI_ENV)
      });
      assert.equal(mcp.exitCode, 0);
      const frames = mcp.stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line));
      assert.equal(frames[0].result.serverInfo.name, "vibe-debrief");
      assert.equal(frames[0].result.serverInfo.version, "0.5.0");
      assert.equal(frames[1].result.resources[0].title, "VibeCompass");
      assert.equal(frames[1].result.resources[0].uri, "ui://vibe-debrief/panel.html");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });

  it("records the dated AD-1 identifier/URI rename decision in epic-vibecompass-release.md with no unresolved Unknown", () => {
    const epicPath = join(
      REPO_ROOT,
      "_bmad-output",
      "initiative-vibe-debrief",
      "tickets",
      "epic-vibecompass-release",
      "epic-vibecompass-release.md"
    );
    const epicText = readFileSync(epicPath, "utf8");
    assert.equal(epicText.includes("Unknown (recorded on Story 2)"), false);
    assert.match(epicText, /Decision\s*\(PO\s*\/\s*Architecture\):\s*2026-12-02/);
    assert.match(epicText, /DEFER.*identifier.*resource-URI rename/i);
    assert.match(epicText, /ui:\/\/vibe-debrief\/panel\.html/);
  });
});
