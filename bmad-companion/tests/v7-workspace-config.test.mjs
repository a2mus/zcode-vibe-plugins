import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";

import {
  discoverModuleCatalog,
  resolveBmadRoots,
  resolveBmadConfig,
  runBmadScriptAction,
  scanBmadWorkspace,
  setActiveInitiative,
  resetUvProbeCache,
  resolveWorkspaceArtifactPath
} from "../scripts/bmad-engine.mjs";
import { createTempWorkspaceTracker, runMcpServer, seedV7SkillRoots } from "./helpers.mjs";

const workspaces = createTempWorkspaceTracker(afterEach);

function initiative(ws, name, status = "in-progress", extra = "") {
  ws.write(`_bmad-output/${name}/${name}.md`, `---\ntitle: ${name}\nstatus: ${status}\n---\n${extra}`);
  ws.write(
    `_bmad-output/${name}/tickets/epic-${name}-e/epic-${name}-e.md`,
    "---\ntitle: E\nstatus: in-progress\n---\n"
  );
  ws.write(
    `_bmad-output/${name}/tickets/tickets.toml`,
    `[[epic]]\nid = 1\nslug = "epic-${name}-e"\ntitle = "E ${name}"\n`
  );
  ws.write(
    `_bmad-output/${name}/tickets/epic-${name}-e/tickets/story-${name}-a.md`,
    "---\ntitle: S\nstatus: done\n---\n"
  );
}

function seedTwoInitiatives(ws, active = "initiative-a") {
  ws.write("_bmad/config.toml", '[core]\nproject_name = "Demo"\noutput_folder = "{project-root}/_bmad-output"\n');
  ws.write("_bmad/custom/config.user.toml", `# keep me\n[core]\nactive_initiative = "${active}"\n\n[modules.x]\nk = "v"\n`);
  seedV7SkillRoots(ws, { withSymlink: false, skills: ["bmad", "bmad-build", "bmad-facilitate", "bmad-agent-dev", "bmad-code-review", "bmad-walkthrough", "bmad-retrospective", "bmad-project-context"] });
  initiative(ws, "initiative-a");
  initiative(ws, "initiative-b");
}

describe("E02 v7 workspace resolution", () => {
  it("single repo resolves active initiative with uv/python absent from PATH", () => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    const oldPath = process.env.PATH;
    process.env.PATH = "";
    resetUvProbeCache();
    try {
      const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
      const ctx = scan.v7Context;
      assert.equal(ctx.workspaceMode, "v7-configured");
      assert.equal(ctx.activeInitiative, "initiative-a");
      assert.equal(ctx.uvAvailable, false);
      assert.equal(ctx.bmadRoots.length, 1);
      assert.deepEqual(scan.initiatives.map((i) => i.id), ["initiative-a"]);
      assert.equal(scan.metrics.totalStories, 1);
    } finally {
      process.env.PATH = oldPath;
    }
  });

  it("setActiveInitiative re-scopes the scan and preserves comments and keys", () => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    const home = ws.path("home");
    assert.equal(scanBmadWorkspace(ws.root, { homeDir: home }).initiatives[0].id, "initiative-a");
    assert.equal(setActiveInitiative(ws.root, "initiative-b").ok, true);
    const scan = scanBmadWorkspace(ws.root, { homeDir: home });
    assert.deepEqual(scan.initiatives.map((i) => i.id), ["initiative-b"]);
    const text = ws.read("_bmad/custom/config.user.toml");
    assert.match(text, /# keep me/);
    assert.match(text, /\[modules\.x\]\nk = "v"/);
    assert.match(text, /active_initiative = "initiative-b"/);
    assert.equal(setActiveInitiative(ws.root, "initiative-zzz").ok, false);
    assert.equal(setActiveInitiative(ws.root, "../evil").ok, false);
  });

  it("setActiveInitiative refuses a symlinked config.user.toml", (t) => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    ws.write("outside.toml", "[core]\n");
    const link = ws.path("_bmad/custom/config.user.toml");
    try {
      ws.write("_bmad/custom/config.user.toml", "");
      rmSync(link);
      symlinkSync(ws.path("outside.toml"), link);
    } catch {
      t.skip("symlinks unavailable");
      return;
    }
    assert.equal(setActiveInitiative(ws.root, "initiative-b").ok, false);
  });

  it("linked worktree resolves the main checkout read-only; submodule .git is skipped", () => {
    const main = workspaces.create();
    seedTwoInitiatives(main, "initiative-b");
    mkdirSync(main.path(".git/worktrees/wt"), { recursive: true });
    main.write(".git/worktrees/wt/commondir", "../..\n");
    const wt = workspaces.create();
    wt.write(".git", `gitdir: ${main.path(".git/worktrees/wt").replace(/\\/g, "/")}\n`);
    const info = resolveBmadRoots(wt.root);
    assert.equal(info.configUserReadOnly, true);
    assert.equal(info.bmadRoots.length, 1);
    assert.equal(resolveBmadConfig(info).activeInitiative, "initiative-b");
    assert.equal(setActiveInitiative(wt.root, "initiative-a").ok, false);

    const sub = workspaces.create();
    mkdirSync(sub.path("gitmod"), { recursive: true });
    sub.write(".git", "gitdir: gitmod\n");
    assert.equal(resolveBmadRoots(sub.root).bmadRoots.length, 0);
  });

  it("polyrepo links outer and inner roots; standalone drops outer; broken links reported", () => {
    const outer = workspaces.create();
    seedTwoInitiatives(outer);
    const child = workspaces.create();
    child.write("_bmad/config.toml", '[core]\nproject_name = "Child"\n');
    child.write(".git/config", `[core]\n\tbare = false\n[bmad]\n\tworkspace = ${outer.root.replace(/\\/g, "/")}\n`);
    let info = resolveBmadRoots(child.root);
    assert.equal(info.bmadRoots.length, 2);
    assert.equal(info.workspaceLink.status, "ok");
    child.write("_bmad/config.toml", '[core]\nproject_name = "Child"\nstandalone = true\n');
    info = resolveBmadRoots(child.root);
    assert.equal(info.bmadRoots.length, 1);

    const broken = workspaces.create();
    broken.write("_bmad/config.toml", "[core]\n");
    broken.write(".git/config", "[bmad]\n\tworkspace = ../does-not-exist-xyz\n");
    const b = resolveBmadRoots(broken.root);
    assert.equal(b.workspaceLink.status, "missing");
    assert.equal(b.bmadRoots.length, 1);
    assert.doesNotThrow(() => scanBmadWorkspace(broken.root, { homeDir: broken.path("home") }));
  });

  it("detects facilitated draft docs with open sections and recommends continuation", () => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    ws.write("_bmad-output/initiative-a/prd.md", "---\ntitle: PRD\nstatus: draft\n---\n## A\n<!-- open -->\n## B\nOpen question: who?\n");
    ws.write("_bmad-output/initiative-a/done.md", "---\ntitle: Done\nstatus: final\n---\n<!-- open -->\n");
    ws.write("_bmad-output/initiative-b/other.md", "---\ntitle: Other\nstatus: draft\n---\n<!-- open -->\n");
    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    assert.equal(scan.v7Context.draftDocs.length, 1);
    assert.equal(scan.v7Context.draftDocs[0].openSectionCount, 2);
    assert.ok(scan.recommendations.some((r) => /Continue Draft/.test(r.title) && r.fullCommand.startsWith("/bmad-")));
  });

  it("flags stale scripts / unanswered questions and v6 leftovers", () => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    ws.write(".zcode/skills/bmad/scripts/setup_check.py", "print('new')\n");
    ws.write("_bmad/scripts/setup_check.py", "print('old')\n");
    ws.write(
      ".zcode/skills/bmod-method/bmod.toml",
      '[bmod]\ncode = "method"\nversion = "7.1.0"\nskills = ["bmad-build"]\n[[bmod.config_questions]]\nkey = "repo_topology"\nprompt = "p"\n'
    );
    ws.write("_bmad/bmm/config.yaml", "project_name: x\n");
    const ctx = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    assert.equal(ctx.v7Context.workspaceMode, "v7-stale");
    assert.deepEqual(ctx.v7Context.staleScripts, ["setup_check.py"]);
    assert.equal(ctx.v7Context.unansweredQuestions[0].key, "repo_topology");
    assert.equal(ctx.v7Context.migrationCandidate, true);
    assert.ok(ctx.smartInsights.some((i) => i.type === "setup-notice"));
    assert.ok(ctx.smartInsights.some((i) => i.type === "migration-notice"));
  });

  it("pure v6 workspaces keep v6-legacy mode", () => {
    const ws = workspaces.create();
    ws.write("_bmad/bmm/config.yaml", "project_name: Legacy\n");
    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    assert.equal(scan.v7Context.workspaceMode, "v6-legacy");
    assert.equal(scan.v7Context.migrationCandidate, false);
  });

  it("malformed TOML is recorded, not thrown", () => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    ws.write("_bmad/custom/config.toml", "[core\nbad");
    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    assert.ok(scan.v7Context.configProblems.length > 0);
  });

  it("Tier-2 script actions need a preview token and never spawn without uv", async () => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    ws.write(".zcode/skills/bmad/scripts/setup.py", "print(1)\n");
    const noToken = await runBmadScriptAction(ws.root, { action: "setup-refresh", mode: "execute" });
    assert.equal(noToken.status, "confirmation-required");
    const preview = await runBmadScriptAction(ws.root, { action: "setup-refresh", mode: "preview" });
    assert.ok(preview.confirmationToken);
    const wrong = await runBmadScriptAction(ws.root, { action: "setup-refresh", confirmed: true, confirmationToken: "bad" });
    assert.equal(wrong.status, "confirmation-required");
    const oldPath = process.env.PATH;
    process.env.PATH = "";
    resetUvProbeCache();
    try {
      const r = await runBmadScriptAction(ws.root, { action: "setup-refresh", confirmed: true, confirmationToken: preview.confirmationToken });
      assert.equal(r.status, "unavailable-uv");
    } finally {
      process.env.PATH = oldPath;
      resetUvProbeCache();
    }
    assert.equal((await runBmadScriptAction(ws.root, { action: "nope" })).status, "unknown-action");
  });

  it("artifact paths stay confined; polyrepo outer artifacts open", () => {
    const outer = workspaces.create();
    seedTwoInitiatives(outer);
    const child = workspaces.create();
    child.write("_bmad/config.toml", "[core]\n");
    child.write(".git/config", `[bmad]\n\tworkspace = ${outer.root.replace(/\\/g, "/")}\n`);
    const target = join(outer.root, "_bmad-output", "initiative-a", "initiative-a.md");
    assert.doesNotThrow(() => resolveWorkspaceArtifactPath(child.root, target));
    assert.throws(() => resolveWorkspaceArtifactPath(child.root, join(dirname(outer.root), "elsewhere-nope.md")));
    assert.throws(() => resolveWorkspaceArtifactPath(child.root, "../../etc/passwd"));
  });

  it("scan stays fast on a fixture workspace", () => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    const times = [];
    for (let i = 0; i < 12; i += 1) {
      const t = performance.now();
      const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
      assert.equal(typeof scan.v7Context.scanDurationMs, "number");
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    assert.ok(times[Math.floor(times.length * 0.95) - 1] < 250, `p95 ${times}`);
  });

  it("polyrepo discovers skills across inner -> outer roots and opens outer relPath", () => {
    const outer = workspaces.create();
    seedTwoInitiatives(outer);
    const child = workspaces.create();
    child.write("_bmad/config.toml", '[core]\nproject_name = "ChildApp"\n');
    child.write(".git/config", `[bmad]\n\tworkspace = ${outer.root.replace(/\\/g, "/")}\n`);
    const scan = scanBmadWorkspace(child.root, { homeDir: child.path("home") });
    assert.equal(scan.projectName, "ChildApp");
    assert.equal(scan.v7Context.bmadRoots.length, 2);
    assert.ok(scan.moduleCatalog.installedSkills.includes("bmad-build"));
    assert.ok(scan.recommendations.every((r) => scan.moduleCatalog.installedSkills.includes(r.skill.replace(/^\//, ""))));
    assert.doesNotThrow(() => resolveWorkspaceArtifactPath(child.root, "_bmad-output/initiative-a/initiative-a.md"));
    const storyPlan = scan.epics[0]?.stories[0]?.planPath;
    const epicRel = scan.epics[0]?.relPath;
    assert.ok(storyPlan && !storyPlan.startsWith(".."), `expected non-escaping story planPath, got ${storyPlan}`);
    assert.ok(epicRel && !epicRel.startsWith(".."), `expected non-escaping epic relPath, got ${epicRel}`);
    assert.doesNotThrow(() => resolveWorkspaceArtifactPath(child.root, storyPlan));
    assert.doesNotThrow(() => resolveWorkspaceArtifactPath(child.root, epicRel));
  });

  it("detects missing shared scripts, stale module scripts, and v6 config keys", () => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    ws.write("_bmad/config.toml", '[core]\nproject_name = "Demo"\nuser_name = "LegacyUser"\noutput_folder = "{project-root}/_bmad-output"\n');
    ws.write(".zcode/skills/bmad/scripts/resolve_config.py", "print('ok')\n");
    ws.write(
      ".zcode/skills/bmod-method/bmod.toml",
      '[bmod]\ncode = "method"\nversion = "7.1.0"\nskills = ["bmad-build"]\nscripts = ["scripts/tickets.py"]\n'
    );
    ws.write(".zcode/skills/bmod-method/scripts/tickets.py", "print('v2')\n");
    ws.write("_bmad/method/scripts/tickets.py", "print('v1')\n");
    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    assert.equal(scan.v7Context.workspaceMode, "v7-stale");
    assert.ok(scan.v7Context.staleScripts.includes("resolve_config.py"));
    assert.ok(scan.v7Context.staleScripts.includes("method/tickets.py"));
    assert.equal(scan.v7Context.migrationCandidate, true);
    assert.ok(scan.v7Context.v6Leftovers.includes("config:core.user_name"));
  });

  it("worktree with local _bmad/config.toml reads main config.user.toml as fallback", () => {
    const main = workspaces.create();
    seedTwoInitiatives(main, "initiative-b");
    mkdirSync(main.path(".git/worktrees/wt"), { recursive: true });
    main.write(".git/worktrees/wt/commondir", "../..\n");
    const wt = workspaces.create();
    wt.write(".git", `gitdir: ${main.path(".git/worktrees/wt").replace(/\\/g, "/")}\n`);
    wt.write("_bmad/config.toml", '[core]\nproject_name = "WtProj"\n');
    wt.write("_bmad-output/initiative-b/initiative-b.md", "---\ntitle: B\nstatus: in-progress\n---\n");
    const info = resolveBmadRoots(wt.root);
    const cfg = resolveBmadConfig(info);
    assert.equal(cfg.userConfigFallback, true);
    assert.equal(cfg.activeInitiative, "initiative-b");
  });

  it("bmad_get_state MCP call re-scopes metrics and recommendations after setActiveInitiative", async () => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws, "initiative-a");
    ws.write("_bmad-output/initiative-a/draft-a.md", "---\ntitle: Draft A\nstatus: draft\n---\n<!-- open -->\n");
    ws.write(
      "_bmad-output/initiative-b/tickets/epic-initiative-b-e/tickets/story-initiative-b-todo.md",
      "---\ntitle: Todo B\nstatus: ready-for-dev\n---\n"
    );

    const callState = async () => {
      const res = await runMcpServer({
        workspaceRoot: ws.root,
        requests: [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "bmad_get_state", arguments: {} } }]
      });
      return res.responses[0].result.structuredContent;
    };

    const before = await callState();
    assert.equal(before.v7Context.activeInitiative, "initiative-a");
    assert.equal(before.metrics.totalStories, 1);
    assert.ok(before.recommendations.some((r) => r.title.includes("Draft A")));

    assert.equal(setActiveInitiative(ws.root, "initiative-b").ok, true);
    const after = await callState();
    assert.equal(after.v7Context.activeInitiative, "initiative-b");
    assert.equal(after.metrics.totalStories, 2);
    assert.ok(!after.recommendations.some((r) => r.title.includes("Draft A")));
    assert.ok(after.recommendations.some((r) => /Todo B|initiative-b/i.test(r.fullCommand)));
  });

  it("detects stale scripts in symlinked custom-named module folders", (t) => {
    const ws = workspaces.create();
    seedTwoInitiatives(ws);
    ws.write(
      ".agents/skills/custom-mod-dir/bmod.toml",
      '[bmod]\ncode = "custommod"\nversion = "1.0.0"\nskills = ["bmad-build"]\nscripts = ["scripts/helper.py"]\n'
    );
    ws.write(".agents/skills/custom-mod-dir/scripts/helper.py", "print('v2')\n");
    ws.write("_bmad/custommod/scripts/helper.py", "print('v1')\n");
    try {
      mkdirSync(ws.path(".zcode/skills"), { recursive: true });
      symlinkSync(ws.path(".agents/skills/custom-mod-dir"), ws.path(".zcode/skills/custom-mod-dir"), "junction");
    } catch {
      t.skip("symlinks unavailable");
      return;
    }
    const scan = scanBmadWorkspace(ws.root, { homeDir: ws.path("home") });
    assert.ok(scan.v7Context.staleScripts.includes("custommod/helper.py"));
  });
});
