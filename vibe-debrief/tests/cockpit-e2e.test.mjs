import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { loadPersistedState, savePersistedState } from "../scripts/debrief-engine.mjs";
import {
  MAIN_THREAD_STATE_KEYS,
  PANEL_HTML_PATH,
  callRealMcpTool,
  createCockpitE2eHarness,
  createTempFixture,
  createTempGitWorkspace,
  createTempHome,
  createTempWorkspace,
  mcpEnv,
  memoryDirectoryFor,
  readJsonFile,
  runHookRunner,
  runStandaloneExportOffline
} from "./helpers.mjs";

const PANEL_HTML = readFileSync(PANEL_HTML_PATH, "utf8");

describe("Story 13.1 — End-to-end Calm HUD shell <-> real MCP server suite", () => {
  it("completes ui/initialize handshake, renders repo pill & live freshness pulse, and re-derives on click", async () => {
    const workspace = createTempGitWorkspace({
      files: { "src/index.mjs": "export const ready = true;\n" }
    });
    const home = createTempHome();
    const cleanup = () => {
      workspace.cleanup();
      home.cleanup();
    };

    try {
      await runHookRunner(
        "post-tool",
        { tool_name: "Edit", tool_input: { file_path: "src/index.mjs" } },
        { cwd: workspace.root, env: mcpEnv(workspace, home) }
      );
      await callRealMcpTool(
        "vibe_debrief_publish",
        {
          responseType: "implementation",
          tldrHeadline: "Initialized Calm HUD workspace.",
          touchedFiles: [{ path: "src/index.mjs", shortName: "index.mjs", role: "Core", risk: "low" }],
          diagram: {
            diagramType: "architecture",
            title: "Workspace",
            nodes: [{ id: "n1", label: "index.mjs", role: "Core", risk: "low", status: "done" }],
            edges: []
          }
        },
        { workspace, home }
      );

      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel.settle();

      const repoPill = panel.elements.get("panelRepoPill");
      assert.equal(repoPill.style.display, "inline-block");
      assert.ok(repoPill.textContent.length > 0, "repo pill must show project name");
      assert.equal(repoPill.getAttribute("title"), repoPill.textContent);

      const pulse = panel.elements.get("freshnessPulse");
      assert.equal(pulse.style.display, "inline-flex");
      assert.equal(pulse.classList.contains("is-live"), true);

      // Edit file on disk and click pulse -> real MCP get_state({ refresh: true }) flips to stale
      workspace.write("src/index.mjs", "export const ready = false;\n");
      pulse.dispatchEvent({ type: "click" });
      await panel.settle();

      assert.equal(pulse.classList.contains("is-stale"), true);
      assert.equal(panel.elements.get("pulseLabel").textContent, "Edited on disk");
    } finally {
      cleanup();
    }
  });

  it("persists Language selection via real MCP savePersistedState and round-trips on reopen", async () => {
    const { workspace, home, cleanup } = createTempFixture();

    try {
      const panel1 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel1.settle();

      const langSel1 = panel1.elements.get("gearLanguageSelect");
      assert.equal(langSel1.value, "en");

      langSel1.value = "fr";
      langSel1.dispatchEvent({ type: "change" });
      await panel1.settle();

      assert.equal(panel1.elements.get("toastBanner").classList.contains("toast-ok"), true);
      const persisted = readJsonFile(workspace.statePath);
      assert.equal(persisted.language, "fr");

      // Reopen a fresh panel against the same workspace
      const panel2 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel2.settle();

      assert.equal(panel2.elements.get("gearLanguageSelect").value, "fr");
      // Static UI chrome stays English-only in v1 (Epic Decision 2026-11-29)
      assert.match(PANEL_HTML, /<span class="brand-title" id="panelTitle">VibeCompass<\/span>/);
      assert.match(PANEL_HTML, /id="btnExpandCanvas"[^>]*>\s*Expand Canvas ↗/);
    } finally {
      cleanup();
    }
  });

  it("persists Theme preference via real MCP savePersistedState and overrides host theme on reopen", async () => {
    const { workspace, home, cleanup } = createTempFixture();

    try {
      const panel1 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel1.settle();
      assert.equal(panel1.documentElement.getAttribute("data-theme"), "dark");

      const themeSel1 = panel1.elements.get("gearThemeSelect");
      themeSel1.value = "light";
      themeSel1.dispatchEvent({ type: "change" });
      await panel1.settle();

      assert.equal(panel1.documentElement.getAttribute("data-theme"), "light");
      assert.equal(panel1.body.classList.contains("theme-light"), true);
      assert.equal(readJsonFile(workspace.statePath).themePreference, "light");

      // Reopen with host sending "dark" -> persisted "light" wins
      const panel2 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel2.settle();
      assert.equal(panel2.documentElement.getAttribute("data-theme"), "light");
      assert.equal(panel2.body.classList.contains("theme-light"), true);
      assert.equal(panel2.elements.get("gearThemeSelect").value, "light");
    } finally {
      cleanup();
    }
  });

  it("wires #gearExportHtmlBtn end-to-end to vibe_debrief_export_html, writes artifact under ZCODE_VISUALIZATION_DIR, and shows Exported HTML toast", async () => {
    const { workspace, home, cleanup } = createTempFixture();
    const customVizDir = workspace.path("custom-offline-exports");

    try {
      const panel = createCockpitE2eHarness({
        workspace,
        home,
        initTheme: "dark",
        extraEnv: { ZCODE_VISUALIZATION_DIR: customVizDir }
      });
      await panel.settle();

      panel.elements.get("btnGearSettings").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("settingsPopover").classList.contains("open"), true);

      const callsBefore = panel.toolCalls.length;
      const exportBtn = panel.elements.get("gearExportHtmlBtn");
      assert.equal(exportBtn.getAttribute("aria-disabled"), null);
      assert.equal(exportBtn.getAttribute("data-inert"), null);

      exportBtn.dispatchEvent({ type: "click" });
      await panel.settle();

      const exportCalls = panel.toolCalls
        .slice(callsBefore)
        .filter((c) => c.name === "vibe_debrief_export_html");
      assert.equal(exportCalls.length, 1);
      assert.equal(panel.elements.get("settingsPopover").classList.contains("open"), false);
      assert.equal(panel.elements.get("toastBanner").classList.contains("toast-ok"), true);
      assert.match(panel.elements.get("toastText").textContent, /Exported HTML/);

      const exportedFiles = readdirSync(customVizDir).filter((f) => f.endsWith(".html"));
      assert.equal(exportedFiles.length, 1);
      const exportedHtml = readFileSync(join(customVizDir, exportedFiles[0]), "utf8");
      assert.match(exportedHtml, /id="vcWideBrief"/);
    } finally {
      cleanup();
    }
  });

  it("Backward-compatibility: loads authentic v0.2.0 and v0.3.0 state snapshots cleanly in Calm HUD", async () => {
    const { workspace, home, cleanup } = createTempFixture();

    try {
      savePersistedState(workspace.root, {
        projectName: "legacy-snapshot-app",
        activePersona: "indie-founder",
        language: "es",
        ste100Enabled: true,
        confirmedLessons: [],
        history: [],
        currentDebrief: {
          id: "v020-turn",
          createdAt: "2026-10-01T10:00:00.000Z",
          responseType: "bug",
          tldrHeadline: "Legacy v0.2.0 bug fix.",
          touchedFiles: ["src/legacy.js"]
        }
      });

      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel.settle();

      assert.equal(panel.elements.get("panelRepoPill").textContent, "legacy-snapshot-app");
      assert.equal(panel.elements.get("gearLanguageSelect").value, "es");
      assert.equal(panel.elements.get("bugStoryboardSection"), undefined);
      assert.equal(panel.elements.get("activePersonaPill"), undefined);
    } finally {
      cleanup();
    }
  });
});

describe("Story 13.2 — Day-1 Repo Overview E2E <-> real MCP server", () => {
  it("opens fresh-install Day-1 overview on a real temp git repo with zero config writes and working 3-action stubs", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-day1-git-",
      files: {
        "README.md": "# Orbit CLI\n\nA fast local task runner for Node scripts.\n",
        "package.json": JSON.stringify({ name: "orbit-cli", main: "src/index.mjs" }),
        "src/index.mjs": "export function main() { return 0; }\n"
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-day1-home-" });

    try {
      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel.settle();

      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "Day-1 open must write zero files under .zcode/");
      assert.ok(panel.elements.get("overviewRepoName").textContent.length > 0);
      assert.match(panel.elements.get("overviewAnchor").textContent, /^.+ · [0-9a-f]{7}$/);
      assert.match(panel.elements.get("overviewSummary").textContent, /task runner/i);
      assert.equal(panel.elements.get("freshnessPulse").classList.contains("is-live"), true);
      assert.equal(panel.elements.get("resumeRecapSlot").style.display, "none");

      // Activate first action -> live change-inspector opens with real HEAD commit payload; Back returns to overview
      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("changeInspectorView").style.display, "flex");
      assert.equal(panel.elements.get("focalStubView").style.display, "none");
      assert.match(panel.elements.get("inspectorBadgeLabel").textContent, /^HEAD commit [0-9a-f]{7}$/);
      assert.equal(panel.elements.get("inspectorFreshnessPulse").classList.contains("is-live"), true);
      assert.equal(panel.elements.get("zoomNotchPlainWhy").getAttribute("aria-checked"), "true");
      panel.elements.get("btnInspectorBack").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("changeInspectorView").style.display, "none");
      assert.equal(panel.elements.get("day1OverviewView").style.display, "flex");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });

  it("opens Day-1 overview on a git-less temp workspace with mtime fallback and all 3 actions active", async () => {
    const workspace = createTempWorkspace({
      prefix: "vibe-debrief-e2e-day1-nogit-",
      files: {
        "README.md": "# Local Scratchpad\n\nPlain local scripts without git.\n",
        "src/app.js": "export const ok = true;\n",
        "src/utils.js": "export const add = (a, b) => a + b;\n"
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-day1-nogit-home-" });

    try {
      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "light" });
      await panel.settle();

      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "git-less Day-1 open must write zero files under .zcode/");
      assert.match(panel.elements.get("overviewAnchor").textContent, /Local folder/i);
      assert.match(panel.elements.get("overviewSummary").textContent, /Plain local scripts/i);
      for (const id of ["actionExplainChanges", "actionLearnConcepts", "actionExplainThis"]) {
        assert.equal(panel.elements.get(id).disabled, false);
      }

      panel.elements.get("actionExplainThis").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("explainDrawer").getAttribute("data-drawer-open"), "true");
      assert.equal(panel.elements.get("explainDrawer").style.display, "flex");
      assert.equal(panel.elements.get("focalStubView").style.display, "none");
      assert.equal(panel.elements.get("explainPrivateBadge").textContent, "Private · Never touches main chat");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 13.3 — Cold-Start resumeRecap in #resumeRecapSlot E2E <-> real MCP server", () => {
  it("renders dated gap commits inside #resumeRecapSlot after session-start and hides on second read after inspect", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-rhythm-cold-",
      files: { "README.md": "# E2E Cold Start\n" }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-rhythm-cold-home-" });

    try {
      const commitAt = (rel, content, subject, isoDate) => {
        workspace.write(rel, content);
        assert.equal(workspace.git(["add", "-A"]).status, 0);
        assert.equal(
          workspace.git(["commit", "-qm", subject], {
            GIT_AUTHOR_DATE: isoDate,
            GIT_COMMITTER_DATE: isoDate
          }).status,
          0
        );
      };

      commitAt("c1.txt", "1\n", "Before session C1", "2026-11-10T10:00:00.000Z");
      savePersistedState(workspace.root, { lastSessionAt: "2026-11-12T12:00:00.000Z" });
      commitAt("c2.txt", "2\n", "During gap C2", "2026-11-13T12:00:00.000Z");
      commitAt("c3.txt", "3\n", "During gap C3", "2026-11-14T12:00:00.000Z");

      const ss = await runHookRunner("session-start", { cwd: workspace.root }, {
        cwd: workspace.root,
        env: mcpEnv(workspace, home)
      });
      assert.equal(ss.exitCode, 0);

      const panel1 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel1.settle();

      const slot1 = panel1.elements.get("resumeRecapSlot");
      assert.equal(slot1.style.display, "flex");
      assert.match(slot1.innerHTML, /During gap C3/);
      assert.match(slot1.innerHTML, /During gap C2/);
      assert.doesNotMatch(slot1.innerHTML, /Before session C1/);

      // Inspect & acknowledge via MCP tool -> second read hides slot
      await callRealMcpTool("vibe_debrief_get_state", { acknowledgeSignal: true }, { workspace, home });
      const panel2 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel2.settle();
      const slot2 = panel2.elements.get("resumeRecapSlot");
      assert.equal(slot2.style.display, "none");
      assert.equal(slot2.innerHTML, "");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 13.4 — milestone-banner & calm-ambient-strip E2E <-> real hooks & MCP server", () => {
  it("rests on #calmAmbientStrip on a 1-file routine turn with zero popups, flips live->stale on disk edit, and expands on click", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-routine-",
      files: {
        "README.md": "# Routine App\n",
        "src/a.mjs": "export const a = 1;\n",
        "src/b.mjs": "export const b = 2;\n"
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-routine-home-" });

    try {
      const env = mcpEnv(workspace, home);
      // Seed a prior locked debrief on src/a.mjs so the routine turn's bookkeeping-only
      // stop preserves it and out-of-band edits to src/a.mjs still flip live -> stale.
      await callRealMcpTool(
        "vibe_debrief_publish",
        {
          responseType: "implementation",
          tldrHeadline: "Baseline module ready.",
          touchedFiles: ["src/a.mjs"]
        },
        { workspace, home }
      );
      assert.equal(
        (await runHookRunner("user-prompt", { cwd: workspace.root, prompt: "Update b.mjs" }, { cwd: workspace.root, env })).exitCode,
        0
      );
      workspace.write("src/b.mjs", "export const b = 10;\n");
      assert.equal(
        (
          await runHookRunner(
            "post-tool",
            {
              cwd: workspace.root,
              tool_name: "Write",
              tool_input: { file_path: join(workspace.root, "src/b.mjs") }
            },
            { cwd: workspace.root, env }
          )
        ).exitCode,
        0
      );
      assert.equal(
        (
          await runHookRunner(
            "stop",
            { cwd: workspace.root, last_assistant_message: "Updated b.mjs." },
            { cwd: workspace.root, env }
          )
        ).exitCode,
        0
      );

      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel.settle();

      const strip = panel.elements.get("calmAmbientStrip");
      const banner = panel.elements.get("milestoneBanner");
      const overview = panel.elements.get("day1OverviewView");
      const toast = panel.elements.get("toastBanner");

      assert.equal(strip.style.display, "flex");
      assert.equal(strip.classList.contains("is-live"), true);
      assert.equal(panel.elements.get("ambientLabel").textContent, "Live on disk · Quiet");
      assert.equal(banner.style.display, "none");
      assert.equal(overview.style.display, "none");
      assert.equal(toast.classList.contains("visible"), false, "Routine turn must emit zero toasts/popups");

      // Out-of-band edit on disk -> refresh via real MCP -> strip flips to is-stale
      workspace.write("src/a.mjs", "export const a = 99;\n");
      const refreshed = await callRealMcpTool("vibe_debrief_get_state", { refresh: true }, { workspace, home });
      panel.pushToolResult(refreshed.structuredContent);

      assert.equal(strip.style.display, "flex");
      assert.equal(strip.classList.contains("is-stale"), true);
      assert.equal(strip.classList.contains("is-live"), false);
      assert.equal(panel.elements.get("ambientLabel").textContent, "Edited on disk · Quiet");
      assert.equal(banner.style.display, "none");
      assert.equal(toast.classList.contains("visible"), false);

      // Click strip -> expands Day-1 overview & focuses first action with zero popups
      strip.dispatchEvent({ type: "click" });
      assert.equal(strip.style.display, "none");
      assert.equal(overview.style.display, "flex");
      assert.equal(panel.getActiveElement(), panel.elements.get("actionExplainChanges"));
      assert.equal(toast.classList.contains("visible"), false);
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });

  it("surfaces exactly one #milestoneBanner on a 3-file milestone turn and clears on disk via CTA and Dismiss", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-milestone-",
      files: {
        "README.md": "# Auth Service\n",
        "src/auth/login.mjs": "export const login = () => true;\n",
        "src/auth/session.mjs": "export const session = () => true;\n",
        "src/auth/guard.mjs": "export const guard = () => true;\n"
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-milestone-home-" });

    try {
      const env = mcpEnv(workspace, home);
      const runMilestoneTurn = async (tag) => {
        assert.equal(
          (
            await runHookRunner(
              "user-prompt",
              { cwd: workspace.root, prompt: `Update auth flow ${tag}` },
              { cwd: workspace.root, env }
            )
          ).exitCode,
          0
        );
        for (const rel of ["src/auth/login.mjs", "src/auth/session.mjs", "src/auth/guard.mjs"]) {
          workspace.write(rel, `export const ${tag} = true;\n`);
          assert.equal(
            (
              await runHookRunner(
                "post-tool",
                {
                  cwd: workspace.root,
                  tool_name: "Edit",
                  tool_input: { file_path: join(workspace.root, rel) }
                },
                { cwd: workspace.root, env }
              )
            ).exitCode,
            0
          );
        }
        assert.equal(
          (
            await runHookRunner(
              "stop",
              { cwd: workspace.root, last_assistant_message: "Auth refactor complete." },
              { cwd: workspace.root, env }
            )
          ).exitCode,
          0
        );
      };

      // Turn 1: milestone surfaced -> inspected via Explain CTA -> auto-cleared on disk
      await runMilestoneTurn("v1");
      const panel1 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel1.settle();

      assert.equal(panel1.elements.get("milestoneBanner").style.display, "flex");
      assert.equal(panel1.elements.get("calmAmbientStrip").style.display, "none");
      assert.equal(panel1.elements.get("day1OverviewView").style.display, "none");
      assert.equal(panel1.elements.get("toastBanner").classList.contains("visible"), false);
      assert.match(panel1.elements.get("milestoneScope").textContent, /3 files updated in auth/);

      panel1.elements.get("btnMilestoneExplain").dispatchEvent({ type: "click" });
      assert.equal(panel1.elements.get("changeInspectorView").style.display, "flex");
      assert.equal(panel1.elements.get("focalStubView").style.display, "none");
      assert.match(panel1.elements.get("inspectorBadgeLabel").textContent, /^Working tree/);
      await panel1.settle();

      const afterCta = readJsonFile(workspace.statePath);
      assert.equal(afterCta.rhythm.mode, "quiet");
      assert.equal(afterCta.rhythm.activeSignal, null);

      panel1.elements.get("btnInspectorBack").dispatchEvent({ type: "click" });
      assert.equal(panel1.elements.get("changeInspectorView").style.display, "none");
      assert.equal(panel1.elements.get("calmAmbientStrip").style.display, "flex");
      assert.equal(panel1.getActiveElement(), panel1.elements.get("calmAmbientStrip"));

      // Reopen fresh panel -> stays quiet on #calmAmbientStrip
      const panel2 = createCockpitE2eHarness({ workspace, home, initTheme: "light" });
      await panel2.settle();
      assert.equal(panel2.elements.get("milestoneBanner").style.display, "none");
      assert.equal(panel2.elements.get("calmAmbientStrip").style.display, "flex");

      // Turn 2: second milestone surfaced -> Dismiss -> clears on disk with zero toasts
      await runMilestoneTurn("v2");
      const panel3 = createCockpitE2eHarness({ workspace, home, initTheme: "light" });
      await panel3.settle();
      assert.equal(panel3.elements.get("milestoneBanner").style.display, "flex");

      panel3.elements.get("btnMilestoneDismiss").dispatchEvent({ type: "click" });
      assert.equal(panel3.elements.get("milestoneBanner").style.display, "none");
      assert.equal(panel3.elements.get("calmAmbientStrip").style.display, "flex");
      assert.equal(panel3.getActiveElement(), panel3.elements.get("calmAmbientStrip"));
      assert.equal(panel3.elements.get("toastBanner").classList.contains("visible"), false);
      await panel3.settle();

      const afterDismiss = readJsonFile(workspace.statePath);
      assert.equal(afterDismiss.rhythm.mode, "quiet");
      assert.equal(afterDismiss.rhythm.activeSignal, null);
      assert.equal(panel3.elements.get("toastBanner").classList.contains("visible"), false);

      // Reopen fresh panel -> stays quiet
      const panel4 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel4.settle();
      assert.equal(panel4.elements.get("milestoneBanner").style.display, "none");
      assert.equal(panel4.elements.get("calmAmbientStrip").style.display, "flex");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 13.5 — publish->panel Calm HUD E2E contract", () => {
  it("keeps Calm HUD quiet on routine vibe_debrief_publish (even with legacy persona/4-card fields) and renders exactly one #milestoneBanner on milestone publish", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-publish-contract-",
      files: {
        "README.md": "# Publish Contract App\n",
        "src/auth/login.mjs": "export const login = () => true;\n",
        "src/auth/session.mjs": "export const session = () => true;\n",
        "src/auth/guard.mjs": "export const guard = () => true;\n"
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-publish-contract-home-" });

    try {
      // 1. Routine publish with legacy persona + 4-card fields -> zero proactive banner, zero toasts
      const routineRes = await callRealMcpTool(
        "vibe_debrief_publish",
        {
          responseType: "implementation",
          tldrHeadline: "Tidied a helper export.",
          persona: "indie-founder",
          proofClaims: [{ claim: "Checked", evidence: "ok", status: "verified" }],
          uncertaintyAudit: [{ area: "None", reason: "Low risk", riskLevel: "low" }],
          verificationChecklist: [{ id: "c1", text: "Check export", risk: "low", checked: false }]
        },
        { workspace, home }
      );
      assert.equal(routineRes.structuredContent.rhythm.mode, "quiet");

      const panel1 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel1.settle();
      assert.equal(panel1.elements.get("milestoneBanner").style.display, "none");
      assert.equal(panel1.elements.get("toastBanner").classList.contains("visible"), false);
      assert.equal(panel1.elements.has("activePersonaPill"), false);
      assert.equal(panel1.elements.has("bugStoryboardSection"), false);

      // 2. Milestone-flagged publish -> exactly one #milestoneBanner with scopeSummary, zero toasts
      const milestoneRes = await callRealMcpTool(
        "vibe_debrief_publish",
        {
          responseType: "implementation",
          tldrHeadline: "Completed auth middleware overhaul.",
          moment: "milestone",
          scopeSummary: "3 files updated in auth",
          touchedFiles: ["src/auth/login.mjs", "src/auth/session.mjs", "src/auth/guard.mjs"]
        },
        { workspace, home }
      );
      assert.equal(milestoneRes.structuredContent.rhythm.mode, "milestone");

      const panel2 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel2.settle();
      assert.equal(panel2.elements.get("milestoneBanner").style.display, "flex");
      assert.equal(panel2.elements.get("milestoneScope").textContent, "3 files updated in auth");
      assert.equal(panel2.elements.get("toastBanner").classList.contains("visible"), false);

      // 3. Clicking Dismiss clears signal on disk via real MCP
      panel2.elements.get("btnMilestoneDismiss").dispatchEvent({ type: "click" });
      assert.equal(panel2.elements.get("milestoneBanner").style.display, "none");
      await panel2.settle();

      const afterDismiss = readJsonFile(workspace.statePath);
      assert.equal(afterDismiss.rhythm.mode, "quiet");
      assert.equal(afterDismiss.rhythm.activeSignal, null);
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });

  it("Story 13.6: routine stop rests on calmAmbientStrip while cold-start stop renders resumeRecapSlot inside repoOverviewCard", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-13-6-",
      files: { "src/app.mjs": "export const app = 1;\n" }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-13-6-home-" });

    try {
      const env = mcpEnv(workspace, home);
      // 1. Routine stop (1 file) -> #calmAmbientStrip rests, zero #milestoneBanner, zero routine history
      await runHookRunner("user-prompt", { prompt: "Small edit." }, { cwd: workspace.root, env });
      await runHookRunner(
        "post-tool",
        { tool_name: "Edit", tool_input: { file_path: join(workspace.root, "src/app.mjs") } },
        { cwd: workspace.root, env }
      );
      await runHookRunner(
        "stop",
        { last_assistant_message: "Updated app." },
        { cwd: workspace.root, env }
      );

      const panel1 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel1.settle();
      assert.equal(panel1.elements.get("calmAmbientStrip").style.display, "flex");
      assert.match(panel1.elements.get("ambientLabel").textContent, /Quiet/);
      assert.equal(panel1.elements.get("milestoneBanner").style.display, "none");
      assert.equal(panel1.elements.get("resumeRecapSlot").style.display, "none");
      assert.equal(readJsonFile(workspace.statePath).history.length, 0);

      // 2. Cold-start stop (aged lastSessionAt on dated-commit git repo) -> #resumeRecapSlot inside #repoOverviewCard, zero duplicate #milestoneBanner
      const { spawnSync } = await import("node:child_process");
      const commitIso = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();
      const gitEnv = { ...process.env, GIT_AUTHOR_DATE: commitIso, GIT_COMMITTER_DATE: commitIso };
      workspace.write("src/new-mod.mjs", "export const m = 1;\n");
      spawnSync("git", ["add", "src/new-mod.mjs"], { cwd: workspace.root, env: gitEnv });
      spawnSync("git", ["commit", "-q", "-m", "Landed cold-start commit"], { cwd: workspace.root, env: gitEnv });

      savePersistedState(workspace.root, {
        lastSessionAt: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
        recentTouchedFiles: []
      });

      await runHookRunner(
        "stop",
        { last_assistant_message: "Resumed session." },
        { cwd: workspace.root, env }
      );

      const panel2 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel2.settle();
      assert.equal(panel2.elements.get("resumeRecapSlot").style.display, "flex");
      assert.match(panel2.elements.get("resumeRecapSlot").innerHTML, /Landed cold-start commit/);
      assert.equal(panel2.elements.get("milestoneBanner").style.display, "none");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 14.3 — Visuals-first flow-canvas E2E <-> real MCP server", () => {
  it("renders live flow-canvas SVG from real deriveChangeInspector payload with zero .zcode writes, highlights node path, and jumps to exact-code", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-14-3-",
      files: {
        "README.md": "# Flow Demo\n\nDemo repo for Concrete Flow.\n",
        "src/backoff.mjs": "export function computeDelay(n) { return n * 100; }\n",
        "src/auth.mjs": [
          "import { computeDelay } from \"./backoff.mjs\";",
          "export function verifyToken(t) {",
          "  return computeDelay(1) > 0 && Boolean(t);",
          "}",
          ""
        ].join("\n")
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-14-3-home-" });

    try {
      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel.settle();

      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "E2E open must write zero files under .zcode/");

      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      panel.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });

      const stage = panel.elements.get("flowCanvasStage");
      const tray = panel.elements.get("flowSelectionTray");
      assert.equal(stage.style.display, "block");
      assert.equal(stage.classList.contains("is-live"), true);
      assert.equal(tray.style.display, "none", "zero prose overlay before canvas click");
      assert.match(stage.innerHTML, /viewBox="0 0 460 \d+"/);
      assert.match(stage.innerHTML, /class="flow-node[^"]*is-risk/);

      const authNode = Array.from(panel.elements.values()).find(
        (el) => el.classList.contains("flow-node") && el.getAttribute("data-file-path") === "src/auth.mjs"
      );
      assert.ok(authNode, "src/auth.mjs node must render in Concrete Flow SVG");
      authNode.dispatchEvent({ type: "click" });

      assert.equal(tray.style.display, "flex");
      assert.equal(panel.elements.get("flowSelectionTitle").textContent, "auth.mjs");
      assert.equal(panel.elements.get("changeInspectorView").getAttribute("data-selected-file"), "src/auth.mjs");

      panel.elements.get("btnFlowOpenCodeProof").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("zoomNotchExactCode").getAttribute("aria-checked"), "true");
      assert.equal(panel.elements.get("changeInspectorView").getAttribute("data-selected-file"), "src/auth.mjs");
      await panel.settle();
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 14.4 — code-proof-pane & Branch (b) file-line-link E2E <-> real MCP server", () => {
  it("renders real-repo Exact Code hunks and copies on-disk file:line anchors with toast and zero extra RPCs across all proof surfaces", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-14-4-",
      files: {
        "README.md": "# Proof Demo\n\nDemo repo for code-proof-pane.\n",
        "src/backoff.mjs": "export function computeDelay(n) {\n  return n * 100;\n}\n",
        "src/auth.mjs": [
          "import { computeDelay } from \"./backoff.mjs\";",
          "export function verifyToken(t) {",
          "  return computeDelay(1) > 0 && Boolean(t);",
          "}",
          ""
        ].join("\n")
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-14-4-home-" });

    try {
      // Dirty working-tree modification so hunks carry real added & removed lines
      workspace.write("src/backoff.mjs", "export function computeDelay(n) {\n  return Math.min(n, 6) * 200;\n}\n");

      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel.settle();
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "E2E open must write zero files under .zcode/");

      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });

      // 1. Plain Why bullet proof chip copies real <file>:<line> with zero RPCs
      const callsBeforeBullet = panel.toolCalls.length;
      const msgsBeforeBullet = panel.outboundMessages.length;
      const bulletProof = panel.elements.get("inspectorBulletProof0");
      assert.equal(bulletProof.style.display, "inline-flex");
      const bulletRef = bulletProof.getAttribute("data-proof-ref");
      assert.match(bulletRef, /^[^:]+:\d+$/);
      bulletProof.dispatchEvent({ type: "click" });
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(panel.copiedTexts.at(-1), bulletRef);
      assert.equal(panel.elements.get("toastText").textContent, `Copied ${bulletRef}`);
      assert.equal(panel.toolCalls.length, callsBeforeBullet, "bullet proof chip must emit zero MCP tool calls");
      assert.equal(panel.outboundMessages.length, msgsBeforeBullet, "bullet proof chip must emit zero postMessage RPCs");

      // 2. Concrete Flow node -> tray proof chip copies real <file>:<line> with zero chip RPCs
      panel.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
      const backoffNode = Array.from(panel.elements.values()).find(
        (el) => el.classList.contains("flow-node") && el.getAttribute("data-file-path") === "src/backoff.mjs"
      );
      assert.ok(backoffNode, "src/backoff.mjs node must render in Concrete Flow");
      backoffNode.dispatchEvent({ type: "click" });
      const flowAnchorBtn = panel.elements.get("flowSelectionAnchor");
      assert.equal(flowAnchorBtn.style.display, "inline-flex");
      const flowRef = flowAnchorBtn.getAttribute("data-proof-ref");
      assert.match(flowRef, /^src\/backoff\.mjs:\d+$/);
      const callsBeforeTrayChip = panel.toolCalls.length;
      const msgsBeforeTrayChip = panel.outboundMessages.length;
      flowAnchorBtn.dispatchEvent({ type: "click" });
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(panel.copiedTexts.at(-1), flowRef);
      assert.equal(panel.elements.get("toastText").textContent, `Copied ${flowRef}`);
      assert.equal(panel.toolCalls.length, callsBeforeTrayChip, "tray proof chip must emit zero MCP tool calls");
      assert.equal(panel.outboundMessages.length, msgsBeforeTrayChip, "tray proof chip must emit zero postMessage RPCs");

      // 3. View exact code -> #codeProofPane renders focused added/removed lines and clickable file/hunk chips
      panel.elements.get("btnFlowOpenCodeProof").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("zoomNotchExactCode").getAttribute("aria-checked"), "true");
      const pane = panel.elements.get("codeProofPane");
      assert.equal(pane.style.display, "flex");
      assert.match(pane.innerHTML, /class="code-proof-line is-added"/);
      assert.match(pane.innerHTML, /class="code-proof-line is-removed"/);

      const paneChips = pane.querySelectorAll(".file-line-link");
      assert.ok(paneChips.length >= 2, "file and hunk file-line-link chips must render in #codeProofPane");
      const hunkChip = paneChips.find((c) => c.classList.contains("code-proof-hunk-link"));
      assert.ok(hunkChip, "hunk chip must render in #codeProofPane");
      const hunkRef = hunkChip.getAttribute("data-proof-ref");
      assert.match(hunkRef, /^src\/backoff\.mjs:\d+$/);
      const callsBeforeHunkChip = panel.toolCalls.length;
      const msgsBeforeHunkChip = panel.outboundMessages.length;
      hunkChip.dispatchEvent({ type: "click" });
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(panel.copiedTexts.at(-1), hunkRef);
      assert.equal(panel.elements.get("toastText").textContent, `Copied ${hunkRef}`);

      assert.equal(panel.toolCalls.length, callsBeforeHunkChip, "Branch (b) proof chips must emit zero MCP tool calls");
      assert.equal(panel.outboundMessages.length, msgsBeforeHunkChip, "Branch (b) proof chips must emit zero postMessage RPCs");
      await panel.settle();
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "E2E proof flow must write zero files under .zcode/");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 15.3 — Project Study Guide grid & Already-know mute E2E <-> real MCP server", () => {
  it("opens real derived Study Guide cards with zero .zcode writes, copies file-line-link, persists Already-know mute across panel reload, and reverses cleanly", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-15-3-",
      files: {
        "package.json": JSON.stringify({ name: "study-guide-e2e", type: "module" }),
        "src/backoff.mjs": [
          "export function computeDelay(attempt) {",
          "  return Math.min(2000, 100 * Math.pow(2, attempt));",
          "}",
          "export async function retryWithBackoff(task, maxAttempts = 3) {",
          "  for (let attempt = 0; attempt < maxAttempts; attempt++) {",
          "    try { return await task(); } catch (err) {",
          "      if (attempt === maxAttempts - 1) throw err;",
          "      await new Promise((r) => setTimeout(r, computeDelay(attempt)));",
          "    }",
          "  }",
          "}",
          ""
        ].join("\n"),
        "src/atomicStore.mjs": [
          "import { renameSync, unlinkSync, writeFileSync } from \"node:fs\";",
          "export function writeAtomically(targetPath, payload) {",
          "  const tempPath = targetPath + \".tmp\";",
          "  try {",
          "    writeFileSync(tempPath, JSON.stringify(payload), \"utf8\");",
          "    renameSync(tempPath, targetPath);",
          "  } catch (err) {",
          "    try { unlinkSync(tempPath); } catch {}",
          "    throw err;",
          "  }",
          "}",
          ""
        ].join("\n"),
        "src/retryQueue.mjs": [
          "import { retryWithBackoff } from \"./backoff.mjs\";",
          "import { writeAtomically } from \"./atomicStore.mjs\";",
          "export class RetryQueue {",
          "  constructor(statePath) { this.statePath = statePath; }",
          "  async enqueue(task) {",
          "    const res = await retryWithBackoff(task, 3);",
          "    writeAtomically(this.statePath, { ok: true, res });",
          "    return res;",
          "  }",
          "}",
          ""
        ].join("\n")
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-15-3-home-" });

    try {
      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
      const panel1 = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel1.settle();
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "initial load must write zero .zcode files");

      const callsBeforeOpen = panel1.toolCalls.length;
      panel1.elements.get("actionLearnConcepts").dispatchEvent({ type: "click" });
      assert.equal(panel1.elements.get("studyGuideView").style.display, "flex");
      const grid1 = panel1.elements.get("studyGuideGrid");
      assert.equal(grid1.style.display, "grid");
      assert.equal(panel1.toolCalls.length, callsBeforeOpen, "opening Study Guide must emit zero RPCs");
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "opening Study Guide must write zero .zcode files");

      const cards1 = grid1.querySelectorAll(".concept-card");
      assert.ok(cards1.length >= 2, "must render at least 2 derived concept cards");

      // Embedded file-line-link chip copies real disk <file>:<line> with zero RPCs
      const firstAnchor = grid1.querySelectorAll(".concept-card-anchor")[0];
      assert.ok(firstAnchor);
      const anchorRef = firstAnchor.getAttribute("data-proof-ref");
      assert.match(anchorRef, /^src\/[^:]+:\d+$/);
      firstAnchor.dispatchEvent({ type: "click", stopPropagation() {} });
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(panel1.copiedTexts.at(-1), anchorRef);
      assert.equal(panel1.elements.get("toastText").textContent, `Copied ${anchorRef}`);
      assert.equal(panel1.toolCalls.length, callsBeforeOpen);

      // Click Already know this on the first card -> collapses to muted pill & persists
      const firstMuteBtn = grid1.querySelectorAll(".concept-mute-btn")[0];
      const targetConceptId = firstMuteBtn.getAttribute("data-concept-id");
      assert.ok(targetConceptId);
      firstMuteBtn.dispatchEvent({ type: "click", stopPropagation() {} });
      await panel1.settle();

      const savedAfterMute = readJsonFile(workspace.statePath);
      assert.deepEqual(savedAfterMute.mutedStudyConcepts, [targetConceptId]);

      // Reload fresh panel against same workspace -> muted pill persists via vibe_debrief_get_state
      const panel2 = createCockpitE2eHarness({ workspace, home, initTheme: "light" });
      await panel2.settle();
      panel2.elements.get("actionLearnConcepts").dispatchEvent({ type: "click" });
      const grid2 = panel2.elements.get("studyGuideGrid");
      const mutedPills = grid2.querySelectorAll(".concept-muted-pill");
      assert.equal(mutedPills.length, 1);
      assert.equal(mutedPills[0].getAttribute("data-concept-id"), targetConceptId);

      // Reverse mute via muted pill -> expands back to full card & persists removal
      mutedPills[0].dispatchEvent({ type: "click", stopPropagation() {} });
      await panel2.settle();
      assert.equal(grid2.querySelectorAll(".concept-muted-pill").length, 0);
      assert.deepEqual(readJsonFile(workspace.statePath).mutedStudyConcepts, []);
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });

  it("renders exact Story 15.1 empty-state copy with hidden grid on a single-README workspace", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-15-3-empty-",
      files: {
        "README.md": "# Empty Starter\n\nJust a readme.\n"
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-15-3-empty-home-" });

    try {
      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel.settle();

      panel.elements.get("actionLearnConcepts").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("studyGuideView").style.display, "flex");
      assert.equal(panel.elements.get("studyGuideGrid").style.display, "none");
      assert.equal(panel.elements.get("studyGuideEmptyNote").style.display, "block");
      assert.equal(
        panel.elements.get("studyGuideEmptyNote").textContent,
        "No multi-file patterns detected yet — cards appear automatically as your codebase grows."
      );
      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 15.4 — curator-drawer E2E <-> real MCP server", () => {
  it("opens #curatorDrawer from a Concrete Flow canvas node click, loads real 3-beat story, supports opt-in Listen/Stop, closes on Escape with focus restore, jumps to Study Guide card, and hands off Epic 16 scope with zero .zcode writes", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-15-4-",
      files: {
        "package.json": JSON.stringify({ name: "curator-drawer-e2e", type: "module" }),
        "src/backoff.mjs": [
          "export function computeDelay(attempt) {",
          "  return Math.min(2000, 100 * Math.pow(2, attempt));",
          "}",
          "export async function retryWithBackoff(task, maxAttempts = 3) {",
          "  for (let attempt = 0; attempt < maxAttempts; attempt++) {",
          "    try { return await task(); } catch (err) {",
          "      if (attempt === maxAttempts - 1) throw err;",
          "      await new Promise((r) => setTimeout(r, computeDelay(attempt)));",
          "    }",
          "  }",
          "}",
          ""
        ].join("\n"),
        "src/atomicStore.mjs": [
          "import { renameSync, unlinkSync, writeFileSync } from \"node:fs\";",
          "export function writeAtomically(targetPath, payload) {",
          "  const tempPath = targetPath + \".tmp\";",
          "  try {",
          "    writeFileSync(tempPath, JSON.stringify(payload), \"utf8\");",
          "    renameSync(tempPath, targetPath);",
          "  } catch (err) {",
          "    try { unlinkSync(tempPath); } catch {}",
          "    throw err;",
          "  }",
          "}",
          ""
        ].join("\n"),
        "src/retryQueue.mjs": [
          "import { retryWithBackoff } from \"./backoff.mjs\";",
          "import { writeAtomically } from \"./atomicStore.mjs\";",
          "export class RetryQueue {",
          "  constructor(statePath) { this.statePath = statePath; }",
          "  async enqueue(task) {",
          "    const res = await retryWithBackoff(task, 3);",
          "    writeAtomically(this.statePath, { ok: true, res });",
          "    return res;",
          "  }",
          "}",
          ""
        ].join("\n")
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-15-4-home-" });

    try {
      // Dirty working-tree change on src/backoff.mjs so Concrete Flow renders real nodes/edges
      workspace.write(
        "src/backoff.mjs",
        [
          "export function computeDelay(attempt) {",
          "  return Math.min(4000, 100 * Math.pow(2, attempt));",
          "}",
          "export async function retryWithBackoff(task, maxAttempts = 3) {",
          "  for (let attempt = 0; attempt < maxAttempts; attempt++) {",
          "    try { return await task(); } catch (err) {",
          "      if (attempt === maxAttempts - 1) throw err;",
          "      await new Promise((r) => setTimeout(r, computeDelay(attempt)));",
          "    }",
          "  }",
          "}",
          ""
        ].join("\n")
      );

      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
      const panel = createCockpitE2eHarness({
        workspace,
        home,
        initTheme: "dark",
        extraEnv: { VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" }
      });
      await panel.settle();
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "initial load must write zero .zcode files");
      assert.equal(panel.spokenUtterances.length, 0, "init must never speak");

      // 1. Open Change Inspector -> Concrete Flow -> click src/backoff.mjs canvas node
      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      panel.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });

      const backoffNode = Array.from(panel.elements.values()).find(
        (el) => el.classList.contains("flow-node") && el.getAttribute("data-file-path") === "src/backoff.mjs"
      );
      assert.ok(backoffNode, "src/backoff.mjs node must render in Concrete Flow");
      const backoffNodeId = backoffNode.id;

      backoffNode.dispatchEvent({ type: "click" });
      await panel.settle();

      const drawer = panel.elements.get("curatorDrawer");
      const bodyEl = panel.elements.get("curatorDrawerBody");
      const listenBtn = panel.elements.get("btnCuratorListen");
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.equal(drawer.style.display, "flex");
      assert.equal(panel.spokenUtterances.length, 0, "opening drawer must never auto-play audio");
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "curator fetch must write zero .zcode files");

      // Verify 3 crisp beats & real disk anchors
      assert.match(bodyEl.innerHTML, /data-beat-id="whyItExists"/);
      assert.match(bodyEl.innerHTML, /data-beat-id="conceptTechnique"/);
      assert.match(bodyEl.innerHTML, /data-beat-id="connectsTo"/);
      const beatChips = bodyEl.querySelectorAll(".file-line-link");
      assert.ok(beatChips.length >= 1, "curator beats must carry real file-line-link anchors");

      // Verify a curator RPC ran with curatorTarget
      const curatorCall = panel.toolCalls.find(
        (c) => c.name === "vibe_debrief_get_state" && c.arguments && c.arguments.curatorTarget
      );
      assert.ok(curatorCall, "canvas node click must call vibe_debrief_get_state({ curatorTarget })");

      // 2. Opt-in Listen / Stop speaks visible beat text and cancels cleanly
      listenBtn.dispatchEvent({ type: "click" });
      assert.equal(panel.spokenUtterances.length, 1);
      assert.equal(listenBtn.textContent, "Stop");
      assert.equal(listenBtn.getAttribute("aria-pressed"), "true");
      const spokenText = panel.spokenUtterances[0].text;
      assert.ok(spokenText.length > 15, "spoken text must contain visible 3-beat prose");

      listenBtn.dispatchEvent({ type: "click" });
      assert.equal(listenBtn.textContent, "Listen");
      assert.equal(listenBtn.getAttribute("aria-pressed"), "false");
      assert.equal(panel.getSpeechCancelCount(), 1);

      // 3. Escape closes #curatorDrawer, keeps #changeInspectorView open, and restores focus to clicked node
      panel.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });
      assert.equal(drawer.getAttribute("data-drawer-open"), "false");
      assert.equal(drawer.style.display, "none");
      assert.equal(panel.elements.get("changeInspectorView").style.display, "flex");
      assert.equal(panel.getActiveElement(), panel.elements.get(backoffNodeId));

      // 4. Re-open via #flowSelectionSymbol (or #btnFlowOpenCurator), jump via Beat 2 Concept card into #studyGuideView
      const traySymbol = panel.elements.get("flowSelectionSymbol");
      if (traySymbol && traySymbol.style.display === "inline-flex") {
        traySymbol.dispatchEvent({ type: "click" });
      } else {
        panel.elements.get("btnFlowOpenCurator").dispatchEvent({ type: "click" });
      }
      await panel.settle();
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");

      const conceptJumpBtn = panel.elements.get("btnCuratorConceptJump");
      assert.ok(conceptJumpBtn, "real backoff story must cross-link Beat 2 to concept-retry-backoff");
      const linkedConceptId = conceptJumpBtn.getAttribute("data-concept-id");
      assert.equal(linkedConceptId, "concept-retry-backoff");

      conceptJumpBtn.dispatchEvent({ type: "click", stopPropagation() {} });
      assert.equal(drawer.getAttribute("data-drawer-open"), "false");
      assert.equal(panel.elements.get("studyGuideView").style.display, "flex");
      const targetCard = panel.elements.get(`conceptCard-${linkedConceptId}`);
      assert.ok(targetCard, "target concept card must be rendered");
      assert.equal(targetCard.classList.contains("is-active"), true);
      assert.equal(panel.getActiveElement(), targetCard);

      // 5. Re-open drawer from Study Guide .curator-file-chip and activate Ask about this -> Epic 16 handoff
      const studyFileChip = panel.elements.get("studyGuideGrid").querySelectorAll(".curator-file-chip")[0];
      assert.ok(studyFileChip, "Study Guide must emit .curator-file-chip triggers");
      studyFileChip.dispatchEvent({ type: "click", stopPropagation() {} });
      await panel.settle();
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");

      const uiMessagesBeforeAsk = panel.outboundMessages.filter((m) => m.method === "ui/message").length;
      const toolCallsBeforeAsk = panel.toolCalls.length;
      panel.elements.get("btnCuratorAskAbout").dispatchEvent({ type: "click" });

      const explainDrawer = panel.elements.get("explainDrawer");
      assert.equal(drawer.getAttribute("data-drawer-open"), "false");
      assert.equal(explainDrawer.getAttribute("data-drawer-open"), "true");
      assert.equal(explainDrawer.style.display, "flex");
      assert.equal(panel.elements.get("focalStubView").style.display, "none");
      assert.equal(
        panel.outboundMessages.filter((m) => m.method === "ui/message").length,
        uiMessagesBeforeAsk,
        "Ask about this must emit zero ui/message frames"
      );
      assert.equal(panel.toolCalls.length, toolCallsBeforeAsk, "Ask about this must emit zero MCP calls");

      const handoff = JSON.parse(explainDrawer.getAttribute("data-explain-handoff"));
      assert.equal(handoff.schemaVersion, 1);
      assert.equal(handoff.source, "curator-drawer");
      assert.ok(handoff.filePath);
      assert.ok(handoff.anchorRef);
      assert.ok(handoff.title);
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "entire E2E flow must write zero .zcode files");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 16.2 — explain-drawer E2E <-> real MCP server (no-key honesty, anchors & FR-12 isolation)", () => {
  it("opens #explainDrawer, answers from real MCP server with honest no-key notice, disk-verified .file-line-link anchors, zero .zcode/ writes, zero ui/message, and Escape focus restore", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-explain-",
      files: {
        "src/backoff.mjs": [
          "export function retryWithBackoff(attempt, baseMs = 50) {",
          "  const capped = Math.min(Math.max(0, attempt), 6);",
          "  return baseMs * Math.pow(2, capped);",
          "}",
          ""
        ].join("\n"),
        "src/retryQueue.mjs": [
          'import { retryWithBackoff } from "./backoff.mjs";',
          "",
          "export function nextDelay(attempt) {",
          "  return retryWithBackoff(attempt);",
          "}",
          ""
        ].join("\n")
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-explain-home-" });

    try {
      assert.equal(existsSync(join(workspace.root, ".zcode")), false);
      const panel = createCockpitE2eHarness({
        workspace,
        home,
        initTheme: "dark",
        extraEnv: {
          VIBE_DEBRIEF_OPENAI_KEY: "",
          OPENAI_API_KEY: ""
        }
      });
      await panel.settle();

      const actionBtn = panel.elements.get("actionExplainThis");
      const explainDrawer = panel.elements.get("explainDrawer");
      const input = panel.elements.get("explainQuestionInput");
      const notice = panel.elements.get("explainDrawerNotice");
      const noticeText = panel.elements.get("explainDrawerNoticeText");
      const retryBtn = panel.elements.get("btnExplainRetry");
      const answers = panel.elements.get("explainDrawerAnswers");

      actionBtn.dispatchEvent({ type: "click" });
      assert.equal(explainDrawer.getAttribute("data-drawer-open"), "true");
      assert.equal(explainDrawer.style.display, "flex");
      assert.equal(panel.elements.get("explainPrivateBadge").textContent, "Private · Never touches main chat");
      assert.equal(panel.getActiveElement(), input);
      assert.equal(
        existsSync(join(workspace.root, ".zcode")),
        false,
        "Opening explain-drawer must write zero files under .zcode/"
      );

      const chipWhy = panel.elements.get("explainStarterWhy");
      chipWhy.dispatchEvent({ type: "click" });
      await panel.settle();

      assert.equal(explainDrawer.getAttribute("data-phase"), "no-key");
      assert.equal(notice.style.display, "flex");
      assert.equal(
        noticeText.textContent,
        "No AI model key is configured — showing local facts from your files."
      );
      assert.equal(retryBtn.style.display, "none");

      const answerLinks = answers.querySelectorAll(".file-line-link");
      assert.ok(answerLinks.length >= 1, "must render clickable disk-verified .file-line-link proof anchor");
      const firstRef = answerLinks[0].getAttribute("data-proof-ref");
      assert.match(firstRef, /^src\/(?:backoff|retryQueue)\.mjs:\d+$/);
      assert.match(answers.innerHTML, /src\/(?:backoff|retryQueue)\.mjs/);

      const toolCallsBeforeCopy = panel.toolCalls.length;
      answerLinks[0].dispatchEvent({ type: "click", stopPropagation() {} });
      await panel.settle();
      assert.equal(panel.toolCalls.length, toolCallsBeforeCopy, "file-line-link copy must emit zero MCP calls");
      assert.equal(panel.copiedTexts.at(-1), firstRef);

      assert.equal(
        panel.outboundMessages.filter((m) => m.method === "ui/message").length,
        0,
        "FR-12 side-channel must emit zero ui/message frames"
      );
      const afterAskState = loadPersistedState(workspace.root);
      assert.equal(
        afterAskState.sideChannelHistory.length,
        1,
        "Story 16.3 side-channel ask must persist bounded sideChannelHistory atomically"
      );
      assert.equal(afterAskState.sideChannelHistory[0].question, "Why is this needed?");
      assert.equal(afterAskState.turnCount, 0);
      assert.equal(afterAskState.lastAssistantMessage, "");

      const routineRes = await callRealMcpTool("vibe_debrief_get_state", {}, {
        workspace,
        home,
        env: { VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" }
      });
      assert.equal("sideChannelHistory" in routineRes, false);
      assert.equal(JSON.stringify(routineRes).includes("Why is this needed?"), false);

      panel.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });
      assert.equal(explainDrawer.getAttribute("data-drawer-open"), "false");
      assert.equal(explainDrawer.style.display, "none");
      assert.equal(panel.getActiveElement(), actionBtn);
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});

describe("Story 16.3 — Zero-memorization entry points & persisted side-channel history E2E <-> real MCP server", () => {
  it("opens #explainDrawer with matching scope pill from all 5 artifact classes, persists history across restarts, and keeps routine get_state clean", async () => {
    const workspace = createTempGitWorkspace({
      prefix: "vibe-debrief-e2e-sc163-",
      files: {
        "src/backoff.mjs": [
          "export function computeDelay(attempt) {",
          "  const capped = Math.min(attempt, 5);",
          "  return 100 * Math.pow(2, capped);",
          "}",
          ""
        ].join("\n"),
        "src/retryQueue.mjs": [
          'import { computeDelay } from "./backoff.mjs";',
          "export async function runWithRetry(task, maxAttempts = 3) {",
          "  for (let attempt = 0; attempt < maxAttempts; attempt++) {",
          "    try { return await task(); } catch (err) {",
          "      if (attempt === maxAttempts - 1) throw err;",
          "      await new Promise((r) => setTimeout(r, computeDelay(attempt)));",
          "    }",
          "  }",
          "}",
          ""
        ].join("\n")
      }
    });
    const home = createTempHome({ prefix: "vibe-debrief-e2e-sc163-home-" });

    try {
      // Seed uncommitted changes for Change Inspector (flow-canvas + exact-code + plain-why)
      workspace.write(
        "src/backoff.mjs",
        [
          "export function computeDelay(attempt) {",
          "  const capped = Math.min(attempt, 6);",
          "  return 150 * Math.pow(2, capped);",
          "}",
          ""
        ].join("\n")
      );
      workspace.write(
        "src/retryQueue.mjs",
        [
          'import { computeDelay } from "./backoff.mjs";',
          "export async function runWithRetry(task, maxAttempts = 4) {",
          "  for (let attempt = 0; attempt < maxAttempts; attempt++) {",
          "    try { return await task(); } catch (err) {",
          "      if (attempt === maxAttempts - 1) throw err;",
          "      await new Promise((r) => setTimeout(r, computeDelay(attempt)));",
          "    }",
          "  }",
          "}",
          ""
        ].join("\n")
      );

      const env = mcpEnv(workspace, home, { VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" });
      const replyCanary = "Check computeDelay in src/backoff.mjs:2 for the retry cap. SECRET_REPLY_CANARY";
      const stopRes = await runHookRunner(
        "stop",
        { cwd: workspace.root, last_assistant_message: replyCanary },
        { cwd: workspace.root, env }
      );
      assert.equal(stopRes.exitCode, 0, stopRes.stderr);

      savePersistedState(workspace.root, {
        resumeRecap: {
          headline: "Since your last session",
          summary: "1 commit merged.",
          commitCount: 1,
          commits: [
            {
              hash: "abc1234567890",
              shortHash: "abc1234",
              subject: "Cap backoff retries",
              date: "2026-12-02T09:00:00.000Z",
              files: ["src/backoff.mjs"]
            }
          ]
        }
      });

      const beforeMainState = Object.fromEntries(
        MAIN_THREAD_STATE_KEYS.map((k) => [k, loadPersistedState(workspace.root)[k]])
      );

      // Session 1: boot panel and click every artifact class trigger
      const panel1 = createCockpitE2eHarness({
        workspace,
        home,
        initTheme: "dark",
        extraEnv: { VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" }
      });
      await panel1.settle();

      const drawer1 = panel1.elements.get("explainDrawer");
      const scopeBar1 = panel1.elements.get("explainScopeBar");

      // Initial routine get_state must NOT include lastAssistantMessage
      const initGetState = panel1.toolCalls.find((c) => c.name === "vibe_debrief_get_state");
      assert.ok(initGetState);
      assert.equal(
        panel1.elements.get("explainScopeBar").innerHTML.includes("SECRET_REPLY_CANARY"),
        false
      );

      // 1. ai-reply (#btnExplainAiReply) -> hydrates on click from lastAssistantMessage via real MCP resolve-scope
      panel1.elements.get("btnExplainAiReply").dispatchEvent({ type: "click" });
      await panel1.settle();
      assert.equal(drawer1.getAttribute("data-drawer-open"), "true");
      assert.match(scopeBar1.innerHTML, /Scoped to reply/);
      assert.match(scopeBar1.innerHTML, /explain-scope-quote/);
      assert.match(scopeBar1.innerHTML, /Check computeDelay in src\/backoff\.mjs:2/);

      // Ask a question on ai-reply scope -> persists atomically in sideChannelHistory
      const sideQuestion = "Why cap retry attempts here?";
      const input1 = panel1.elements.get("explainQuestionInput");
      input1.value = sideQuestion;
      input1.dispatchEvent({ type: "input" });
      panel1.elements.get("btnExplainSend").dispatchEvent({ type: "click" });
      await panel1.settle();
      assert.equal(loadPersistedState(workspace.root).sideChannelHistory.length, 1);

      panel1.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });
      assert.equal(drawer1.getAttribute("data-drawer-open"), "false");

      // 2. recent-change-row (#resumeRecapExplain_0)
      const recapExplain = panel1.elements.get("resumeRecapExplain_0");
      assert.ok(recapExplain);
      let callsBefore = panel1.toolCalls.length;
      recapExplain.dispatchEvent({ type: "click", stopPropagation() {} });
      assert.equal(panel1.toolCalls.length, callsBefore, "recent-change-row must open with zero RPCs");
      assert.match(scopeBar1.innerHTML, /Scoped to recent change/);
      panel1.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });

      // 3. flow-node (#btnFlowExplainNode) & symbol-chip (#codeProofSymbolExplain_0)
      panel1.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      panel1.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
      const backoffNode = Array.from(panel1.elements.values()).find(
        (el) => el.classList.contains("flow-node") && el.getAttribute("data-file-path") === "src/backoff.mjs"
      );
      assert.ok(backoffNode);
      backoffNode.dispatchEvent({ type: "click" });
      await panel1.settle();
      panel1.dispatchWindowKeydown({ key: "Escape", preventDefault() {} }); // close curator drawer

      callsBefore = panel1.toolCalls.length;
      panel1.elements.get("btnFlowExplainNode").dispatchEvent({ type: "click" });
      assert.equal(panel1.toolCalls.length, callsBefore, "flow-node must open with zero RPCs");
      assert.match(scopeBar1.innerHTML, /Scoped to flow item/);
      panel1.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });

      // 4. symbol-chip (#codeProofSymbolExplain_0) in Exact Code
      panel1.elements.get("zoomNotchExactCode").dispatchEvent({ type: "click" });
      const proofSymExplain = panel1.elements.get("codeProofSymbolExplain_0");
      assert.ok(proofSymExplain);
      callsBefore = panel1.toolCalls.length;
      proofSymExplain.dispatchEvent({ type: "click", stopPropagation() {} });
      assert.equal(panel1.toolCalls.length, callsBefore, "symbol-chip must open with zero RPCs");
      assert.match(scopeBar1.innerHTML, /Scoped to symbol/);
      panel1.dispatchWindowKeydown({ key: "Escape", preventDefault() {} });

      // 5. curator-handoff (#btnCuratorAskAbout)
      const proofSymCurator = panel1.elements.get("codeProofSymbol_0");
      proofSymCurator.dispatchEvent({ type: "click", stopPropagation() {} });
      await panel1.settle();
      callsBefore = panel1.toolCalls.length;
      panel1.elements.get("btnCuratorAskAbout").dispatchEvent({ type: "click" });
      assert.equal(panel1.toolCalls.length, callsBefore, "curator-handoff must open with zero RPCs");
      assert.equal(drawer1.getAttribute("data-drawer-open"), "true");
      assert.match(scopeBar1.innerHTML, /Scoped to symbol/);

      // Verify all 14 MAIN_THREAD_STATE_KEYS stayed 100% untouched
      const afterMainState = Object.fromEntries(
        MAIN_THREAD_STATE_KEYS.map((k) => [k, loadPersistedState(workspace.root)[k]])
      );
      assert.deepEqual(afterMainState, beforeMainState);

      // Routine get_state contains ZERO sideChannelHistory / Q&A / reply canary text
      const routineRes = await callRealMcpTool("vibe_debrief_get_state", {}, {
        workspace,
        home,
        env: { VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" }
      });
      const routineJson = JSON.stringify(routineRes);
      assert.equal("sideChannelHistory" in routineRes, false);
      assert.equal(routineJson.includes(sideQuestion), false);
      assert.equal(routineJson.includes("SECRET_REPLY_CANARY"), false);

      // Session 2: fresh panel boot -> initial load sees zero side-channel text, Past questions pulls saved history via mode:"history"
      const panel2 = createCockpitE2eHarness({
        workspace,
        home,
        initTheme: "light",
        extraEnv: { VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" }
      });
      await panel2.settle();
      assert.equal(
        panel2.elements.get("explainDrawerAnswers").innerHTML.includes(sideQuestion),
        false,
        "Session 2 must not echo side-channel history on routine boot"
      );

      panel2.elements.get("actionExplainThis").dispatchEvent({ type: "click" });
      const histBtn2 = panel2.elements.get("btnExplainHistory");
      const histRegion2 = panel2.elements.get("explainSavedHistory");
      histBtn2.dispatchEvent({ type: "click" });
      await panel2.settle();

      assert.equal(histBtn2.getAttribute("aria-expanded"), "true");
      assert.equal(histRegion2.style.display, "flex");
      assert.match(histRegion2.innerHTML, /explain-history-card/);
      assert.match(histRegion2.innerHTML, /Why cap retry attempts here\?/);
      assert.match(histRegion2.innerHTML, /explain-history-quote/);
      assert.match(histRegion2.innerHTML, /Check computeDelay in src\/backoff\.mjs:2/);
      const histLinks = histRegion2.querySelectorAll(".file-line-link");
      assert.ok(histLinks.length >= 1, "Saved history card must render clickable .file-line-link anchor");
      const callsBeforeHistCopy = panel2.toolCalls.length;
      histLinks[0].dispatchEvent({ type: "click", stopPropagation() {} });
      await panel2.settle();
      assert.equal(panel2.toolCalls.length, callsBeforeHistCopy, "History anchor copy must emit zero RPCs");
      assert.equal(
        panel2.outboundMessages.filter((m) => m.method === "ui/message").length,
        0,
        "Must emit zero ui/message frames"
      );
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});





