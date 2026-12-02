import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

import {
  BMAD_JARGON_PATTERN,
  buildSessionStartContext,
  discoverModuleCatalog,
  isUpstreamSkillInstallPath,
  parseTomlDocument,
  refreshKnowledgeDigest,
  resetKnowledgeCache,
  sanitizeV7Text,
  savePersistedState,
  scanBmadWorkspace,
  stripBmadJargon
} from "../scripts/bmad-engine.mjs";
import {
  PANEL_HTML_PATH,
  REPO_ROOT,
  RETIRED_V6_SKILLS,
  assertSingleJsonObjectStdout,
  createTempWorkspaceTracker,
  extractInlineScript,
  runHookRunner,
  runMcpServer,
  seedV7Workspace
} from "./helpers.mjs";

const workspaces = createTempWorkspaceTracker(afterEach);
const emptyHome = () => mkdtempSync(join(tmpdir(), "bmad-home-"));

function emitted(scan) {
  return JSON.stringify([
    scan.recommendations, scan.skillsCatalog, scan.agentsCatalog, scan.phases.map((p) => [p.summary, p.keySkills]),
    scan.turnAnalysis, buildSessionStartContext(scan)
  ]);
}
function assertNoRetired(text) {
  for (const name of RETIRED_V6_SKILLS) {
    assert.ok(!new RegExp(`/${name}(?![\w-])`).test(text), `retired command /${name} emitted`);
  }
}

describe("parseTomlDocument", () => {
  it("handles tables, arrays of tables, inline tables, multiline strings and comments", () => {
    const r = parseTomlDocument(
      `# c\n[bmod]\ncode = "m" # trailing\nskills = [\n  "a",\n  "b",\n]\nreq = [{ skill = "x", version = "1" }]\npost = '''\nline1\nline2\n'''\nd = 2024-01-02T03:04:05Z\nn = 1_000\n[bmod.sub]\n"quoted key" = true\n[[routes]]\nk = "e\\u0041\\n"\n[[routes]]\nk = 2\n`
    );
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(r.data.bmod.skills, ["a", "b"]);
    assert.equal(r.data.bmod.req[0].skill, "x");
    assert.equal(r.data.bmod.post, "line1\nline2\n");
    assert.equal(r.data.bmod.d, "2024-01-02T03:04:05Z");
    assert.equal(r.data.bmod.n, 1000);
    assert.equal(r.data.bmod.sub["quoted key"], true);
    assert.equal(r.data.routes.length, 2);
    assert.equal(r.data.routes[0].k, "eA\n");
  });
  it("never throws on malformed input", () => {
    for (const bad of ["[bmod", "a = ", "a = \"x", "a = [1,", "= 1", "a = 1\na = 2", "[__proto__]\npolluted = true", "constructor.x = 1", "prototype = 1"]) {
      const r = parseTomlDocument(bad);
      assert.equal(r.ok, false, bad);
      assert.equal(typeof r.error, "string");
    }
    assert.equal(({}).polluted, undefined);
  });
});

describe("v7 skill catalog", () => {
  it("discovers installed skills, merges retired records, dedupes symlinks, skips record-only folders", () => {
    const ws = workspaces.create();
    seedV7Workspace(ws);
    const cat = discoverModuleCatalog(ws.root, { homeDir: emptyHome() });
    assert.equal(cat.isV7, true);
    assert.equal(cat.modules[0].code, "method");
    assert.equal(cat.modules[0].routing.routes.length, 1);
    assert.ok(cat.installedSkills.includes("bmad-build"));
    assert.ok(!cat.installedSkills.includes("bmod-method"));
    assert.equal(cat.installedSkills.filter((n) => n === "bmad-build").length, 1);
    assert.ok(cat.retired.removed.includes("bmad-ux"));
    assert.deepEqual(cat.problems, []);
  });
  it("records a malformed manifest as a problem and keeps scanning", () => {
    const ws = workspaces.create();
    seedV7Workspace(ws);
    ws.write(".zcode/skills/bmad-broken/bmod.toml", "[skill\n");
    ws.write(".zcode/skills/bmad-broken/SKILL.md", "x");
    const cat = discoverModuleCatalog(ws.root, { homeDir: emptyHome() });
    assert.equal(cat.problems.length, 1);
    assert.ok(cat.installedSkills.includes("bmad-build"));
  });
  it("emits only installed skills in a v7 workspace (no uv)", () => {
    process.env.BMAD_COMPANION_DISABLE_UV = "1";
    resetKnowledgeCache();
    try {
      const ws = workspaces.create();
      seedV7Workspace(ws);
      ws.write("_bmad-output/ux/DESIGN.md", "# d\n");
      const scan = scanBmadWorkspace(ws.root, { homeDir: emptyHome() });
      assert.equal(scan.moduleCatalog.knowledge.status, "disabled");
      assert.ok(scan.recommendations.length > 0);
      for (const r of scan.recommendations) {
        const name = /^\/(bmad[a-z0-9-]*)/.exec(r.fullCommand)[1];
        assert.ok(scan.moduleCatalog.installedSkills.includes(name), r.fullCommand);
      }
      for (const s of scan.skillsCatalog) assert.ok(scan.moduleCatalog.installedSkills.includes(/^\/(\S+)/.exec(s.contextualCommand)[1]));
      assertNoRetired(emitted(scan));
    } finally {
      delete process.env.BMAD_COMPANION_DISABLE_UV;
    }
  });
  it("remaps a retired advisor override and drops it when no successor is installed", () => {
    const ws = workspaces.create();
    seedV7Workspace(ws);
    const override = (skill) => ({
      agentAdvisorOverride: {
        updatedAt: new Date().toISOString(),
        recommendations: [{ skill, fullCommand: `${skill} "Polish the UX"`, title: `Run ${skill}`, rationale: `Use ${skill} now` }]
      }
    });
    savePersistedState(ws.root, override("/bmad-ux"));
    let scan = scanBmadWorkspace(ws.root, { homeDir: emptyHome() });
    const rec = scan.recommendations.find((r) => r.fullCommand.includes("Polish the UX"));
    assert.equal(rec.skill, "/bmad-agent-ux-designer");
    assertNoRetired(JSON.stringify(rec));
    const ws2 = workspaces.create();
    seedV7Workspace(ws2, { skills: ["bmad-build"], withSymlink: false });
    savePersistedState(ws2.root, override("/bmad-ux"));
    scan = scanBmadWorkspace(ws2.root, { homeDir: emptyHome() });
    assert.ok(!scan.recommendations.some((r) => r.fullCommand.includes("Polish the UX")));
  });
  it("returns no recommendations and an install hint when nothing is installed", () => {
    const ws = workspaces.create();
    ws.write("_bmad/config.toml", "[core]\n");
    const scan = scanBmadWorkspace(ws.root, { homeDir: emptyHome() });
    assert.equal(scan.moduleCatalog.isV7, true);
    assert.deepEqual(scan.recommendations, []);
    assert.ok(scan.smartInsights.some((i) => i.type === "install-hint"));
    assertNoRetired(emitted(scan));
  });
  it("keeps legacy recommendations in a non-v7 workspace", () => {
    const ws = workspaces.create();
    const scan = scanBmadWorkspace(ws.root, { homeDir: emptyHome() });
    assert.equal(scan.moduleCatalog.isV7, false);
    assert.ok(scan.recommendations.some((r) => r.skill === "/bmad-ux"));
    assert.ok(scan.skillsCatalog.some((s) => s.skill === "bmad-ux"));
  });
});

describe("knowledge digest enrichment", () => {
  const setup = () => {
    const ws = workspaces.create();
    seedV7Workspace(ws);
    ws.write("_bmad/scripts/knowledge.py", "# stub\n");
    resetKnowledgeCache();
    return ws;
  };
  it("enriches without changing emitted commands", async () => {
    const ws = setup();
    const home = emptyHome();
    const before = scanBmadWorkspace(ws.root, { homeDir: home }).recommendations.map((r) => r.fullCommand);
    const names = discoverModuleCatalog(ws.root, { homeDir: home }).installedSkills.join("\n");
    const st = await refreshKnowledgeDigest(ws.root, { homeDir: home, deps: { run: async () => ({ status: "ok", stdout: names }) } });
    assert.equal(st.status, "enriched");
    assert.deepEqual(st.skillDiff, []);
    const scan = scanBmadWorkspace(ws.root, { homeDir: home });
    assert.equal(scan.moduleCatalog.knowledge.status, "enriched");
    assert.deepEqual(scan.recommendations.map((r) => r.fullCommand), before);
  });
  it("reports timeout and does not respawn within the retry window", async () => {
    const ws = setup();
    let calls = 0;
    const deps = { run: async () => (calls++, { status: "timeout", stdout: "" }), now: () => 1000 };
    assert.equal((await refreshKnowledgeDigest(ws.root, { deps, homeDir: emptyHome() })).status, "timeout");
    await refreshKnowledgeDigest(ws.root, { deps, homeDir: emptyHome() });
    assert.equal(calls, 1);
  });
  it("skips spawning when disabled", async () => {
    const ws = setup();
    process.env.BMAD_COMPANION_DISABLE_UV = "1";
    try {
      const st = await refreshKnowledgeDigest(ws.root, { deps: { run: async () => assert.fail("spawned") } });
      assert.equal(st.status, "disabled");
    } finally {
      delete process.env.BMAD_COMPANION_DISABLE_UV;
    }
  });
});

describe("skill-install noise and plain copy", () => {
  it("classifies upstream skill install paths", () => {
    assert.ok(isUpstreamSkillInstallPath(".agents/skills/x/SKILL.md"));
    assert.ok(isUpstreamSkillInstallPath("sub/.zcode/skills/x"));
    assert.ok(isUpstreamSkillInstallPath(".claude/skills/x/SKILL.md"));
    assert.ok(isUpstreamSkillInstallPath("sub/.claude/skills/x"));
    assert.ok(isUpstreamSkillInstallPath("skills-lock.json"));
    assert.ok(!isUpstreamSkillInstallPath("src/skills/a.mjs"));
    assert.ok(!isUpstreamSkillInstallPath("skills/bmad-companion/SKILL.md"));
  });
  it("does not trigger a code review for skill-install-only touches", () => {
    const ws = workspaces.create();
    seedV7Workspace(ws);
    ws.write("_bmad-output/planning-artifacts/prd.md", "# PRD\n");
    savePersistedState(ws.root, { recentTouchedFiles: [".agents/skills/x/SKILL.md", ".claude/skills/y/SKILL.md", "skills-lock.json"] });
    let scan = scanBmadWorkspace(ws.root, { homeDir: emptyHome() });
    assert.ok(!scan.recommendations.some((r) => r.skill === "/bmad-code-review"));
    savePersistedState(ws.root, { recentTouchedFiles: ["src/a.mjs"] });
    scan = scanBmadWorkspace(ws.root, { homeDir: emptyHome() });
    assert.ok(scan.recommendations.some((r) => r.skill === "/bmad-code-review"));
  });
  it("keeps hyphenated folder names verbatim and strips real commands", () => {
    const text = stripBmadJargon("Edit initiative-bmad-v7 and bmad-companion and scripts/bmad-engine.mjs before bmad-build after");
    assert.match(text, /initiative-bmad-v7/);
    assert.match(text, /bmad-companion/);
    assert.match(text, /scripts\/bmad-engine\.mjs/);
    assert.doesNotMatch(text, /before bmad-build/);
    assert.doesNotMatch(stripBmadJargon("run (bmad-sprint-planning) now"), /bmad-sprint/);
  });
  it("engine and panel jargon patterns stay identical", () => {
    const html = readFileSync(PANEL_HTML_PATH, "utf8");
    const m = /const PANEL_BMAD_JARGON_RE =\s*\/(.+)\/gi;/.exec(html);
    assert.ok(m, "panel pattern present");
    assert.equal(new RegExp(m[1], "gi").source, new RegExp(BMAD_JARGON_PATTERN, "gi").source);
  });
  it("lists git skill-install changes separately", () => {
    const ws = workspaces.create();
    execFileSync("git", ["init", "-q"], { cwd: ws.root });
    ws.write(".agents/skills/x/SKILL.md", "x");
    ws.write(".claude/skills/y/SKILL.md", "y");
    ws.write(".claude/settings.json", "{}");
    const scan = scanBmadWorkspace(ws.root, { homeDir: emptyHome() });
    assert.ok(scan.git.skillInstallChanges.some((c) => c.path.includes(".agents/skills")));
    assert.ok(scan.git.skillInstallChanges.some((c) => c.path.includes(".claude/skills")));
    assert.ok(!scan.git.untrackedFiles.some((f) => f.startsWith(".agents/") || f.startsWith(".claude/skills")));
    assert.ok(scan.git.untrackedFiles.includes(".claude/settings.json"));
  });
});

function startStubSynthesisServer(handler) {
  const requests = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      requests.push({ method: req.method, url: req.url, body: raw ? JSON.parse(raw) : null });
      handler(req, res);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}/v1`,
        requests,
        close: () => new Promise((done) => server.close(() => done()))
      });
    });
  });
}

function extractBmadCommands(text) {
  const matches = String(text || "").match(/\/bmad(?:-[a-z0-9-]+)?(?![\w/-]|\.\w)/gi) || [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))];
}

describe("MCP, hooks, panel, SKILL.md, and live repo v7 parity", () => {
  it("MCP tools/list and bmad_recommend_next emit only installed v7 skills and zero retired commands", async () => {
    const ws = workspaces.create();
    seedV7Workspace(ws);
    ws.write("_bmad-output/ux/DESIGN.md", "# d\n");
    const envWithNoUv = { BMAD_COMPANION_DISABLE_UV: "1" };

    const res = await runMcpServer({
      workspaceRoot: ws.root,
      env: envWithNoUv,
      requests: [
        { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "bmad_recommend_next", arguments: { topic: "ux" } } }
      ]
    });
    assert.equal(res.parseError, null);
    assert.equal(res.responses.length, 2);

    const toolsList = res.responses[0].result.tools;
    assertNoRetired(JSON.stringify(toolsList));

    const recPayload = res.responses[1].result;
    assertNoRetired(JSON.stringify(recPayload));
    const installed = new Set(discoverModuleCatalog(ws.root, { homeDir: emptyHome() }).installedSkills);
    for (const r of recPayload.structuredContent.recommendations) {
      const cmd = /^\/(bmad(?:-[a-z0-9-]+)?)/.exec(r.fullCommand)?.[1];
      assert.ok(cmd && installed.has(cmd), `recommendation must name installed skill: ${r.fullCommand}`);
      assert.ok(existsSync(join(ws.root, ".zcode", "skills", cmd, "SKILL.md")), `SKILL.md missing for ${cmd}`);
    }
    for (const s of recPayload.structuredContent.matchingSkills) {
      const cmd = /^\/(bmad(?:-[a-z0-9-]+)?)/.exec(s.contextualCommand)?.[1];
      assert.ok(cmd && installed.has(cmd), `matchingSkill must name installed skill: ${s.contextualCommand}`);
    }
  });

  it("SessionStart hook and Stop-hook synthesis prompt emit only installed v7 skills (including partial installs)", async () => {
    const ws = workspaces.create();
    seedV7Workspace(ws, { skills: ["bmad-build"], withSymlink: false });
    const ssRes = await runHookRunner({
      workspaceRoot: ws.root,
      mode: "session-start",
      payload: {},
      env: { BMAD_COMPANION_DISABLE_UV: "1" }
    });
    assert.equal(ssRes.code, 0);
    const ssFrame = assertSingleJsonObjectStdout(ssRes);
    assertNoRetired(ssFrame.additionalContext);
    for (const cmd of extractBmadCommands(ssFrame.additionalContext)) {
      assert.equal(cmd, "bmad-build", `partial v7 SessionStart must not emit uninstalled command /${cmd}`);
    }

    const stub = await startStubSynthesisServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  headline: "Ready",
                  turnSummary: "Done.",
                  recommendations: []
                })
              }
            }
          ]
        })
      );
    });
    try {
      const stopRes = await runHookRunner({
        workspaceRoot: ws.root,
        mode: "stop",
        payload: { prompt: "Update logic", last_assistant_message: "Updated." },
        env: {
          BMAD_COMPANION_OPENAI_KEY: "test-key",
          BMAD_COMPANION_OPENAI_BASE_URL: stub.baseUrl,
          BMAD_COMPANION_DISABLE_UV: "1"
        }
      });
      assert.equal(stopRes.code, 0);
      assert.equal(stub.requests.length, 1);
      const sysPrompt = stub.requests[0].body.messages[0].content;
      assertNoRetired(sysPrompt);
      assert.match(sysPrompt, /Only recommend these installed skills \(no others exist\): \/bmad-build\./);
      for (const cmd of extractBmadCommands(sysPrompt)) {
        assert.equal(cmd, "bmad-build", `partial v7 Stop synthesis prompt must not emit uninstalled command /${cmd}`);
      }
    } finally {
      await stub.close();
    }
  });

  it("assets/panel.html and SKILL.md contain zero retired v6 commands and guard partial v7 story/review commands", () => {
    const panelHtml = readFileSync(PANEL_HTML_PATH, "utf8");
    const skillMd = readFileSync(join(REPO_ROOT, "skills", "bmad-companion", "SKILL.md"), "utf8");
    assertNoRetired(panelHtml);
    assertNoRetired(skillMd);

    const script = extractInlineScript(panelHtml);
    assert.match(script, /function resolvePanelV7Command\(/);
    assert.match(script, /function getStoryCommandSkill\(/);
  });

  it("live repository scan resolves every emitted command to an installed SKILL.md with zero retired commands", () => {
    const scan = scanBmadWorkspace(REPO_ROOT);
    assert.equal(scan.moduleCatalog.isV7, true);
    assert.equal(scan.moduleCatalog.installedSkills.length, 40);
    const installed = new Set(scan.moduleCatalog.installedSkills);

    const surfaces = [
      ...scan.recommendations.map((r) => r.fullCommand),
      ...scan.skillsCatalog.map((s) => s.contextualCommand),
      buildSessionStartContext(scan)
    ];
    for (const text of surfaces) {
      assertNoRetired(text);
      for (const cmd of extractBmadCommands(text)) {
        assert.ok(installed.has(cmd), `live repo command /${cmd} must be in installedSkills`);
        const hasSkillMd =
          existsSync(join(REPO_ROOT, ".zcode", "skills", cmd, "SKILL.md")) ||
          existsSync(join(REPO_ROOT, ".agents", "skills", cmd, "SKILL.md"));
        assert.ok(hasSkillMd, `live repo SKILL.md missing for /${cmd}`);
      }
    }
    assertNoRetired(
      JSON.stringify([
        scan.recommendations,
        scan.skillsCatalog,
        scan.agentsCatalog,
        scan.phases.map((p) => [p.summary, p.keySkills]),
        scan.turnAnalysis.aiSummaryHeadline,
        buildSessionStartContext(scan)
      ])
    );

    const plain = stripBmadJargon("Work on initiative-bmad-v7 inside bmad-companion with bmad-build");
    assert.match(plain, /initiative-bmad-v7/);
    assert.match(plain, /bmad-companion/);
  });

  it("sanitizeV7Text preserves file paths while remapping /bmad-* commands and refreshKnowledgeDigest normalizes relative roots", async () => {
    const ws = workspaces.create();
    seedV7Workspace(ws);
    ws.write("_bmad/scripts/knowledge.py", "# stub\n");
    const home = emptyHome();
    const cat = discoverModuleCatalog(ws.root, { homeDir: home });
    const sanitized = sanitizeV7Text(
      cat,
      "Review scripts/bmad-engine.mjs and _bmad-output/initiative-a/bmad-draft.md then run /bmad-ux"
    );
    assert.match(sanitized, /scripts\/bmad-engine\.mjs/);
    assert.match(sanitized, /_bmad-output\/initiative-a\/bmad-draft\.md/);
    assert.match(sanitized, /\/bmad-agent-ux-designer/);
    assert.doesNotMatch(sanitized, /\/bmad-ux(?![\w-])/) ;

    resetKnowledgeCache();
    const relRoot = relative(process.cwd(), ws.root) || ".";
    const names = cat.installedSkills.join("\n");
    const st = await refreshKnowledgeDigest(relRoot, {
      homeDir: home,
      deps: { run: async () => ({ status: "ok", stdout: names }) }
    });
    assert.equal(st.status, "enriched");
    const scan = scanBmadWorkspace(ws.root, { homeDir: home });
    assert.equal(scan.moduleCatalog.knowledge.status, "enriched");
  });
});
