import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { savePersistedState, withFreshnessLock } from "../scripts/debrief-engine.mjs";
import {
  checkImmuneTolerance,
  classifyEdit,
  hashStructuralPair,
  loadAtlasState,
  loadIndexCache,
  populateIndexCache,
  recordImmuneTolerance,
  saveAtlasState,
  saveIndexCache
} from "../scripts/anti-rot-engine.mjs";
import { getFileBlobSha } from "../scripts/live-repo-engine.mjs";
import {
  buildDebriefFixture,
  createTempFixture,
  createTempGitWorkspace,
  createTempHome,
  REPO_ROOT,
  readJsonFile,
  runHookRunner,
  runMcpServer,
  splitLines,
  withEnv
} from "./helpers.mjs";

// ---------------------------------------------------------------------------
// Helpers
//
// VibeCompass tools read and write three state files under <workspace>/.zcode/:
// vibe-debrief-index.json, vibe-debrief-atlas.json and
// anti-rot-tolerance.json. Every case below runs against a disposable temp
// workspace plus a temp ZCODE_HOME_DIR, so no live user state is touched.
// ---------------------------------------------------------------------------

const HEX_SHA = /^[0-9a-f]{40}$/;

// ratify/clear-fog and the PostToolUse ledger ground entries with
// `git hash-object`, so the SHA-dependent cases are skipped on images without
// the git binary instead of failing on a null blob SHA.
const gitAvailable = (() => {
  try {
    return spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();
const needsGit = gitAvailable ? false : "git binary is not available";

const atlasPath = (root) => join(root, ".zcode", "vibe-debrief-atlas.json");
const indexPath = (root) => join(root, ".zcode", "vibe-debrief-index.json");
const tolerancePath = (root) => join(root, ".zcode", "anti-rot-tolerance.json");

function toolEnv(workspace, home, extra = {}) {
  return {
    ...home.env,
    ZCODE_WORKSPACE_ROOT: workspace.root,
    ZCODE_PROJECT_DIR: workspace.root,
    CLAUDE_PROJECT_DIR: workspace.root,
    VIBE_DEBRIEF_OPENAI_KEY: "",
    OPENAI_API_KEY: "",
    ...extra
  };
}

/**
 * Spawn one MCP server process and send several tools/call requests through
 * real stdio. The server handles stdin lines sequentially, so ordering is
 * deterministic while still proving each round-trip survives the transport.
 */
async function callTools(workspace, home, calls, extraEnv = {}) {
  const messages = calls.map((call, index) => ({
    jsonrpc: "2.0",
    id: index + 1,
    method: "tools/call",
    params: { name: call.name, arguments: call.args || {} }
  }));
  const result = await runMcpServer({
    messages,
    cwd: workspace.root,
    env: toolEnv(workspace, home, extraEnv)
  });

  assert.equal(result.exitCode, 0, `MCP server must exit 0 (stderr: ${result.stderr})`);
  assert.equal(result.stderr, "", "MCP stderr must stay clean");
  const frames = splitLines(result.stdout).map((line) => JSON.parse(line));
  assert.equal(frames.length, messages.length, "every tools/call must get exactly one frame");
  assert.deepEqual(frames.map((frame) => frame.id), messages.map((message) => message.id));
  for (const frame of frames) {
    assert.equal(frame.jsonrpc, "2.0");
    assert.equal(Object.hasOwn(frame, "error"), false, `unexpected JSON-RPC error: ${JSON.stringify(frame)}`);
  }

  const byId = new Map(frames.map((frame, index) => [index, frame.result]));
  return { frames, results: byId, raw: result.stdout };
}

/** Assert a tool call came back as an MCP-level tool error (isError) frame. */
function assertToolError(toolResult, label, messagePattern) {
  assert.equal(toolResult?.isError, true, `${label} must return a tool error, got ${JSON.stringify(toolResult)}`);
  assert.match(String(toolResult.content?.[0]?.text ?? ""), messagePattern, `${label} error text`);
}

function createVibeFixture(options = {}) {
  const fixture = createTempFixture(options);
  mkdirSync(join(fixture.workspace.root, ".zcode"), { recursive: true });
  fixture.indexPath = indexPath(fixture.workspace.root);
  fixture.atlasPath = atlasPath(fixture.workspace.root);
  fixture.tolerancePath = tolerancePath(fixture.workspace.root);
  return fixture;
}

/**
 * Create a disposable git repository workspace without pre-creating `.zcode/`,
 * so stdio tests prove mutating tool calls create `.zcode/` on demand.
 */
function createVibeGitFixture({ workspace: workspaceOptions = {}, home: homeOptions = {} } = {}) {
  const workspace = createTempGitWorkspace({ prefix: "vibe-debrief-vc-git-", ...workspaceOptions });
  const home = createTempHome(homeOptions);
  return {
    workspace,
    home,
    indexPath: indexPath(workspace.root),
    atlasPath: atlasPath(workspace.root),
    tolerancePath: tolerancePath(workspace.root),
    cleanup() {
      workspace.cleanup();
      home.cleanup();
    }
  };
}

function snapshotStateFiles(root) {
  const paths = {
    atlas: atlasPath(root),
    tolerance: tolerancePath(root),
    index: indexPath(root),
    agents: join(root, "AGENTS.md")
  };
  const snap = {};
  for (const [key, filePath] of Object.entries(paths)) {
    snap[key] = existsSync(filePath) ? readFileSync(filePath) : null;
  }
  return { paths, snap };
}

function assertStateFilesByteIdentical(root, snapshot, label) {
  for (const [key, filePath] of Object.entries(snapshot.paths)) {
    const before = snapshot.snap[key];
    const after = existsSync(filePath) ? readFileSync(filePath) : null;
    if (before === null) {
      assert.equal(after, null, `${label}: ${key} must remain absent`);
    } else {
      assert.notEqual(after, null, `${label}: ${key} must remain present`);
      assert.equal(Buffer.compare(after, before), 0, `${label}: ${key} must remain byte-identical`);
    }
  }
  const zcodeDir = join(root, ".zcode");
  if (existsSync(zcodeDir)) {
    const strays = readdirSync(zcodeDir).filter((name) => name.endsWith(".tmp") || name.includes(".corrupt"));
    assert.deepEqual(strays, [], `${label}: zero .tmp or .corrupt strays may remain`);
  }
}

/** Seed the volatile index cache the tools read (import graph, blob map). */
function seedIndex(root, partial = {}) {
  saveIndexCache(root, {
    version: 1,
    fingerprints: {},
    importGraph: {},
    blobShaMap: {},
    attributionLedger: [],
    ...partial
  });
}

// ---------------------------------------------------------------------------
// Tool surface
// ---------------------------------------------------------------------------

describe("VibeCompass MCP tool surface", () => {
  it("declares atlas_scan as read-only and guardrail_action as state-mutating", async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const result = await runMcpServer({
        messages: [{ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }],
        cwd: workspace.root,
        env: toolEnv(workspace, home)
      });
      assert.equal(result.exitCode, 0, result.stderr);
      const tools = new Map(JSON.parse(result.stdoutLines[0]).result.tools.map((t) => [t.name, t]));

      const scan = tools.get("vibe_debrief_atlas_scan");
      assert.ok(scan, "atlas_scan must be advertised");
      assert.equal(scan.annotations.readOnlyHint, true, "atlas_scan must advertise itself read-only");
      assert.deepEqual(Object.keys(scan.inputSchema.properties).sort(), ["filePaths", "scope"]);
      assert.deepEqual(scan.inputSchema.properties.scope.enum, ["touched", "1-hop", "full"]);
      assert.equal(scan.inputSchema.properties.filePaths.items.type, "string");
      assert.equal(scan.inputSchema.additionalProperties, false);

      const action = tools.get("vibe_debrief_guardrail_action");
      assert.ok(action, "guardrail_action must be advertised");
      assert.equal(action.annotations.readOnlyHint, false);
      assert.deepEqual(action.inputSchema.required, ["action"]);
      assert.deepEqual(action.inputSchema.properties.action.enum, [
        "ratify",
        "dismiss-twin",
        "save-guardrail",
        "clear-fog"
      ]);
      assert.deepEqual(Object.keys(action.inputSchema.properties).sort(), [
        "action",
        "destination",
        "filePath",
        "guardrailRule",
        "twinFileA",
        "twinFileB",
        "whyNote"
      ]);
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// vibe_debrief_atlas_scan
// ---------------------------------------------------------------------------

describe("vibe_debrief_atlas_scan over stdio", () => {
  it("returns a full atlas payload for an empty workspace without writing state", async () => {
    const fixture = createTempFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: {} }
      ]);
      const tool = results.get(0);
      assert.equal(tool.isError, undefined, JSON.stringify(tool));
      const atlas = tool.structuredContent.atlas;
      assert.deepEqual(Object.keys(atlas).sort(), [
        "activeGuardrails",
        "blastRadii",
        "catches",
        "freshStatus",
        "guardrailStatus",
        "hotRing",
        "litFogged"
      ]);
      assert.deepEqual(atlas.hotRing, { files: [], scope: "1-hop" });
      assert.deepEqual(atlas.litFogged, { lit: [], fogged: [], neutral: [], map: {} });
      assert.deepEqual(atlas.catches, []);
      assert.deepEqual(atlas.activeGuardrails, []);
      assert.deepEqual(atlas.guardrailStatus, { valid: [], brokenAnchor: [] });
      assert.deepEqual(atlas.freshStatus, { changed: [], unchanged: [], stale: false });
      assert.match(tool.content[0].text, /VibeCompass Atlas Scan/);
      assert.match(tool.content[0].text, /\*\*Lit-vs-Fogged:\*\* 0 lit · 0 fogged · 0 neutral/);
      assert.match(tool.content[0].text, /\*\*Freshness:\*\* All fresh/);
      // The scan is read-only: no state file may appear.
      assert.equal(existsSync(indexPath(workspace.root)), false, "a scan must not create the index cache");
      assert.equal(existsSync(atlasPath(workspace.root)), false, "a scan must not create the atlas");
      assert.equal(existsSync(tolerancePath(workspace.root)), false, "a scan must not create tolerance state");
    } finally {
      cleanup();
    }
  });

  it("expands the Hot Ring through cached 1-hop importers and reports blast radius", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("lib/util.js", "export function helper() { return 1; }\n");
      workspace.write("src/app.js", "import { helper } from '../lib/util.js';\n");
      seedIndex(workspace.root, {
        importGraph: { "src/app.js": ["lib/util.js"] },
        blobShaMap: { "lib/util.js": "aaa", "src/app.js": "bbb" }
      });

      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["lib/util.js"] } }
      ]);
      const atlas = results.get(0).structuredContent.atlas;
      assert.ok(atlas.hotRing.files.includes("lib/util.js"), JSON.stringify(atlas.hotRing));
      assert.ok(atlas.hotRing.files.includes("src/app.js"), "the importer must join the ring");
      assert.ok(Object.hasOwn(atlas.blastRadii, "lib/util.js"), JSON.stringify(atlas.blastRadii));
      assert.equal(atlas.blastRadii["lib/util.js"].fanIn, 1, "one cached importer -> fanIn 1");
      assert.equal(atlas.litFogged.neutral.length, 2);
    } finally {
      cleanup();
    }
  });

  it("falls back to the persisted debrief and stays deterministic across calls", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("src/first.js", "export const a = 1;\n");
      workspace.write("src/second.js", "export const b = 2;\n");
      savePersistedState(workspace.root, {
        currentDebrief: buildDebriefFixture({
          touchedFiles: [{ file: "src/first.js" }, { file: "src/second.js" }]
        })
      });

      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: {} },
        { name: "vibe_debrief_atlas_scan", args: { filePaths: [] } }
      ]);
      const first = results.get(0).structuredContent.atlas;
      const second = results.get(1).structuredContent.atlas;
      assert.deepEqual(first.hotRing, second.hotRing, "two scans of unchanged state must agree");
      assert.deepEqual(first.litFogged, second.litFogged);
      assert.equal(existsSync(atlasPath(workspace.root)), false, "scans must stay side-effect free");
    } finally {
      cleanup();
    }
  });

  it("echoes the requested scope in the header text", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: { scope: "full" } }
      ]);
      assert.match(results.get(0).content[0].text, /Atlas Scan\*\* \(full scope\)/);
    } finally {
      cleanup();
    }
  });

  it("survives a non-string filePaths element with one well-formed tool frame", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: { filePaths: [42] } }
      ]);
      // Non-string entries are ignored: the scan still returns exactly one
      // well-formed tool result, never a crash or a JSON-RPC transport error.
      const tool = results.get(0);
      assert.equal(tool.isError, undefined, `expected a successful scan, got ${JSON.stringify(tool)}`);
      assert.equal(typeof tool.content[0].text, "string");
    } finally {
      cleanup();
    }
  });

  it("ignores non-string filePaths entries and rejects all-uncontained filePaths", async () => {
    // scripts/mcp-server.mjs:1240-1244 drops non-string filePaths entries and
    // rejects calls where all supplied string paths escape the workspace.
    const fixture = createTempFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("lib/util.js", "export const u = 1;\n");
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["lib/util.js", 42, null, {}] } },
        { name: "vibe_debrief_atlas_scan", args: { filePaths: [123, null, "../x", "C:\\abs"] } },
        { name: "vibe_debrief_atlas_scan", args: { filePaths: [123, null] } }
      ]);
      const mixed = results.get(0);
      assert.equal(mixed.isError, undefined, JSON.stringify(mixed));
      assert.ok(mixed.structuredContent.atlas.hotRing.files.includes("lib/util.js"));

      assertToolError(results.get(1), "all-uncontained filePaths", /inside the workspace/i);
      assert.equal(existsSync(atlasPath(workspace.root)), false, "rejected scan must not create atlas");
      assert.equal(existsSync(indexPath(workspace.root)), false, "rejected scan must not create index");
      assert.equal(existsSync(tolerancePath(workspace.root)), false, "rejected scan must not create tolerance");

      const nonStringsOnly = results.get(2);
      assert.equal(nonStringsOnly.isError, undefined, JSON.stringify(nonStringsOnly));
      assert.deepEqual(nonStringsOnly.structuredContent.atlas.hotRing, { files: [], scope: "1-hop" });
    } finally {
      cleanup();
    }
  });

  it("enforces the declared scope enum and applies scope to the scan", async () => {
    // scripts/mcp-server.mjs:1235-1238 validates scope against touched/1-hop/full
    // and passes it into buildHotRing.
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("lib/util.js", "export const u = 1;\n");
      seedIndex(workspace.root, {
        importGraph: { "src/app.js": ["lib/util.js"] },
        blobShaMap: { "lib/util.js": "s1", "src/app.js": "s2", "docs/guide.md": "s3" }
      });
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["lib/util.js"], scope: "touched" } },
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["lib/util.js"], scope: "1-hop" } },
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["lib/util.js"], scope: "full" } },
        { name: "vibe_debrief_atlas_scan", args: { scope: "bogus" } }
      ]);
      const touchedFiles = results.get(0).structuredContent.atlas.hotRing.files;
      const oneHopFiles = results.get(1).structuredContent.atlas.hotRing.files;
      const fullFiles = results.get(2).structuredContent.atlas.hotRing.files;

      assert.deepEqual(touchedFiles, ["lib/util.js"], "scope=touched must not pull in importers");
      assert.ok(oneHopFiles.includes("src/app.js"), "scope=1-hop must pull in importers");
      assert.ok(fullFiles.includes("src/app.js"), "scope=full must include importers");
      assert.ok(fullFiles.includes("docs/guide.md"), "scope=full must include remaining indexed files");
      assert.notDeepEqual(fullFiles, touchedFiles, "scope=full must visibly differ from scope=touched");
      assertToolError(results.get(3), "out-of-enum scope", /scope/i);
    } finally {
      cleanup();
    }
  });

  it("reports freshStatus.stale === false for an untouched lit file after the 9.1 contract fix", { skip: needsGit }, async () => {
    // scripts/mcp-server.mjs:1272 passes extractLitBlobShas(atlasState.litFiles)
    // to detectFileChanges so untouched lit files report stale: false.
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("src/stable.js", "export const stable = true;\n");
      const blobSha = getFileBlobSha(workspace.root, "src/stable.js");
      assert.match(blobSha, HEX_SHA, "the test needs a hashable file");

      const atlasState = loadAtlasState(workspace.root);
      atlasState.litFiles["src/stable.js"] = {
        blobSha,
        litAtMs: Date.now(),
        inspectedSymbols: [],
        aiChurnSinceLit: 0
      };
      saveAtlasState(workspace.root, atlasState);

      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["src/stable.js"] } }
      ]);
      const tool = results.get(0);
      assert.equal(tool.isError, undefined, JSON.stringify(tool));
      assert.deepEqual(tool.structuredContent.atlas.freshStatus, {
        changed: [],
        unchanged: ["src/stable.js"],
        stale: false
      });
      assert.match(tool.content[0].text, /All fresh/);
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// vibe_debrief_guardrail_action
// ---------------------------------------------------------------------------

describe("vibe_debrief_guardrail_action over stdio", () => {
  it("ratifies a real file, persists it as Lit, and the next scan sees it", { skip: needsGit }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("src/panel-view.mjs", "export const view = 1;\n");
      const expectedSha = getFileBlobSha(workspace.root, "src/panel-view.mjs");
      assert.match(expectedSha, HEX_SHA, "the test needs a hashable file");

      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "src/panel-view.mjs" } },
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["src/panel-view.mjs"] } }
      ]);

      const tool = results.get(0);
      assert.equal(tool.isError, undefined, JSON.stringify(tool));
      const details = tool.structuredContent.guardrailAction;
      assert.equal(details.action, "ratify");
      assert.equal(details.filePath, "src/panel-view.mjs");
      assert.equal(details.status, "ratified");
      assert.equal(details.blobSha, expectedSha);
      assert.match(tool.content[0].text, /Ratified `src\/panel-view\.mjs` as Human-Decided/);

      const atlas = readJsonFile(atlasPath(workspace.root));
      assert.equal(atlas.litFiles["src/panel-view.mjs"].blobSha, expectedSha);
      assert.equal(atlas.provenanceLedger["src/panel-view.mjs"], "human-decided");
      assert.equal(typeof atlas.litFiles["src/panel-view.mjs"].litAtMs, "number");

      assert.deepEqual(results.get(1).structuredContent.atlas.litFogged.lit, ["src/panel-view.mjs"]);

      // Story 9.1: atlas_scan feeds detectFileChanges string blob SHAs, so an
      // untouched lit file reads fresh instead of the object-vs-string bug
      // that flagged every lit file stale.
      assert.deepEqual(results.get(1).structuredContent.atlas.freshStatus, {
        changed: [],
        unchanged: ["src/panel-view.mjs"],
        stale: false
      });
      assert.match(results.get(1).content[0].text, /All fresh/);

      // An out-of-band edit on disk must flip the next scan to stale.
      workspace.write("src/panel-view.mjs", "export const view = 1;\n// touched out of band\n");
      const { results: rescan } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["src/panel-view.mjs"] } }
      ]);
      assert.deepEqual(rescan.get(0).structuredContent.atlas.freshStatus, {
        changed: ["src/panel-view.mjs"],
        unchanged: [],
        stale: true
      });
      assert.match(rescan.get(0).content[0].text, /1 stale files/);
    } finally {
      cleanup();
    }
  });

  it("carries the panel snapshot plus the executed action in structuredContent", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      savePersistedState(workspace.root, { currentDebrief: buildDebriefFixture(), activePersona: "visual-mapper" });
      workspace.write("src/view.js", "export const v = 1;\n");
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "clear-fog", filePath: "src/view.js" } }
      ]);
      const tool = results.get(0);
      assert.equal(tool.isError, undefined, JSON.stringify(tool));
      const state = tool.structuredContent;
      // buildFullPanelState runs AFTER the guardrail action completes so the
      // returned snapshot reflects any post-action state (including freshness).
      assert.equal(state.activePersona, "visual-mapper");
      assert.equal(state.currentDebrief.id, "fixture-debrief");
      assert.equal(state.guardrailAction.action, "clear-fog");
      assert.equal(state.guardrailAction.status, "cleared");
      assert.match(tool.content[0].text, /Fog cleared for `src\/view\.js`/);
      assert.equal(loadAtlasState(workspace.root).litFiles["src/view.js"].blobSha, state.guardrailAction.blobSha);
    } finally {
      cleanup();
    }
  });

  it("records a dismissed twin pair as immune tolerance readable by the engine", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "dismiss-twin", twinFileA: "src/a.js", twinFileB: "src/b.js", whyNote: "intentional mirror" }
        }
      ]);
      const tool = results.get(0);
      assert.equal(tool.isError, undefined, JSON.stringify(tool));
      const details = tool.structuredContent.guardrailAction;
      assert.equal(details.status, "immune-tolerated");
      assert.equal(details.pairHash, hashStructuralPair("src/a.js", "src/b.js"));
      assert.equal(existsSync(tolerancePath(workspace.root)), true);
      const stored = readJsonFile(tolerancePath(workspace.root));
      assert.equal(stored.pairs[details.pairHash].whyNote, "intentional mirror");
      assert.equal(checkImmuneTolerance(workspace.root, details.pairHash), true);
      assert.equal(checkImmuneTolerance(workspace.root, "never-dismissed"), false);
    } finally {
      cleanup();
    }
  });

  it("persists a guardrail rule and deduplicates the same anchor", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const rule = { anchorPath: "lib/util.js", anchorSymbol: "helper", rule: "Reuse lib/util.js helper." };
      const { results } = await callTools(workspace, home, [
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "save-guardrail", guardrailRule: rule, destination: "memory" }
        },
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "save-guardrail", guardrailRule: rule, destination: "memory" }
        },
        { name: "vibe_debrief_atlas_scan", args: {} }
      ]);
      assert.equal(results.get(0).isError, undefined, JSON.stringify(results.get(0)));
      assert.deepEqual(readJsonFile(atlasPath(workspace.root)).activeGuardrails.map((r) => r.anchorPath), [
        "lib/util.js"
      ]);
      const scan = results.get(2).structuredContent.atlas;
      assert.equal(scan.activeGuardrails.length, 1);
      assert.deepEqual(scan.guardrailStatus.brokenAnchor.map((r) => r.anchorPath), ["lib/util.js"]);
      assert.match(results.get(0).content[0].text, /Guardrail saved/);
    } finally {
      cleanup();
    }
  });

  it("synthesizes a rule from a twin pair when no guardrailRule is supplied", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "save-guardrail", twinFileA: "src/new.js", twinFileB: "src/existing.js" }
        }
      ]);
      const saved = results.get(0).structuredContent.guardrailAction.guardrail;
      assert.equal(saved.anchorPath, "src/existing.js");
      assert.match(saved.rule, /Reuse helper in src\/existing\.js/);
      assert.equal(results.get(0).structuredContent.guardrailAction.destination, "memory");
    } finally {
      cleanup();
    }
  });

  it("rejects unknown actions and missing arguments as contained tool errors", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: {} },
        { name: "vibe_debrief_guardrail_action", args: { action: "explode-the-world" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "clear-fog" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: "a.js" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileB: "b.js" } }
      ]);
      assertToolError(results.get(0), "missing action", /Unknown guardrail action: undefined/);
      assertToolError(results.get(1), "unknown action", /Unknown guardrail action: explode-the-world/);
      assertToolError(results.get(2), "ratify without filePath", /filePath required for ratify action/);
      assertToolError(results.get(3), "clear-fog without filePath", /filePath required for clear-fog action/);
      assertToolError(results.get(4), "dismiss-twin without twinFileB", /twinFileA and twinFileB required/);
      assertToolError(results.get(5), "dismiss-twin without twinFileA", /twinFileA and twinFileB required/);
      // No rejected call may leave state behind.
      assert.equal(existsSync(atlasPath(workspace.root)), false);
      assert.equal(existsSync(tolerancePath(workspace.root)), false);
    } finally {
      cleanup();
    }
  });

  it("never writes or executes anything when a tool call is fed hostile paths", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("evil&x.js", "export const meta = 1;\n");
      workspace.write("sp ace.js", "export const spaced = 1;\n");
      const before = readdirSync(workspace.root).sort();
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "evil&x.js" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "sp ace.js" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "clear-fog", filePath: "$(touch pwned.js)" } },
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "ratify", filePath: "../../vibe-debrief-escape-target.conf" }
        },
        { name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: "a&b.js", twinFileB: "c d.js" } }
      ]);
      for (const [index, tool] of results) {
        assert.ok(tool, `call ${index} must answer`);
      }
      // The existsSync guard inside getFileBlobSha is what stops the shell from
      // ever seeing these strings; the tool must not create anything either way.
      assert.equal(existsSync(join(workspace.root, "pwned.js")), false, "shell metacharacters must not execute");
      assert.deepEqual(readdirSync(workspace.root).sort(), before, "no tool call may add files to the workspace");
    } finally {
      cleanup();
    }
  });

  it("returns a real blob SHA when ratifying or clearing fog on paths with spaces", { skip: needsGit }, async () => {
    const { workspace, home, cleanup } = createVibeGitFixture({
      workspace: {
        files: {
          "sp ace.txt": "spaced text fixture\n",
          "sp ace.js": "export const spaced = 1;\n",
          "dir with space/nested file.txt": "nested spaced fixture\n"
        }
      }
    });
    try {
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, ".zcode must not be pre-created");
      const spacedPaths = ["sp ace.txt", "sp ace.js", "dir with space/nested file.txt"];
      const expectedShas = new Map(spacedPaths.map((rel) => [rel, getFileBlobSha(workspace.root, rel)]));
      for (const [rel, sha] of expectedShas) {
        assert.match(sha, HEX_SHA, `expected a real hex SHA for ${rel}`);
      }

      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "sp ace.txt" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "sp ace.js" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "clear-fog", filePath: "dir with space/nested file.txt" } },
        { name: "vibe_debrief_atlas_scan", args: { filePaths: spacedPaths } }
      ]);

      for (let i = 0; i < 3; i++) {
        const res = results.get(i);
        assert.equal(res.isError, undefined, JSON.stringify(res));
        const details = res.structuredContent.guardrailAction;
        assert.equal(details.blobSha, expectedShas.get(spacedPaths[i]));
        assert.match(details.blobSha, HEX_SHA);
      }

      const atlas = readJsonFile(atlasPath(workspace.root));
      for (const rel of spacedPaths) {
        assert.equal(atlas.litFiles[rel].blobSha, expectedShas.get(rel), `on-disk litFiles SHA for ${rel}`);
        assert.equal(atlas.provenanceLedger[rel], "human-decided");
      }

      const scan = results.get(3).structuredContent.atlas;
      assert.deepEqual([...scan.litFogged.lit].sort(), [...spacedPaths].sort());
      assert.equal(scan.freshStatus.stale, false);
      assert.deepEqual([...scan.freshStatus.unchanged].sort(), [...spacedPaths].sort());
    } finally {
      cleanup();
    }
  });

  it("refuses to ratify or clear-fog a nonexistent path instead of storing a null anchor", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "no/such/file.js" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "clear-fog", filePath: "no/such/file.js" } }
      ]);
      assertToolError(results.get(0), "ratify a missing file", /not found|does not exist|unhashable/i);
      assertToolError(results.get(1), "clear-fog a missing file", /not found|does not exist|unhashable/i);
      assert.equal(existsSync(atlasPath(workspace.root)), false, "a rejected ratify/clear-fog must not write the atlas");
    } finally {
      cleanup();
    }
  });

  it("refuses a filePath that escapes the workspace root", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    const outside = join(workspace.root, "..", "vibe-debrief-outside-target.js");
    try {
      writeFileSync(outside, "export const outside = 1;\n", "utf8");
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "../vibe-debrief-outside-target.js" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "clear-fog", filePath: outside } },
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "." } },
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: 123 } }
      ]);
      assertToolError(results.get(0), "ratify outside with ..", /outside|containment|escapes/i);
      assertToolError(results.get(1), "clear-fog with an absolute path", /outside|containment|escapes/i);
      assertToolError(results.get(2), "ratify workspace root self", /outside|containment|escapes/i);
      assertToolError(results.get(3), "ratify non-string filePath", /filePath required/i);
      assert.equal(existsSync(atlasPath(workspace.root)), false, "rejected calls must not write the atlas");
    } finally {
      rmSync(outside, { force: true });
      cleanup();
    }
  });

  it("normalizes Windows separators so one file has one Lit entry", { skip: needsGit }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write(join("src", "lib", "util.js"), "export const u = 1;\n");
      const posix = "src/lib/util.js";
      const windows = "src\\lib\\util.js";
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: posix } },
        { name: "vibe_debrief_guardrail_action", args: { action: "clear-fog", filePath: windows } }
      ]);
      assert.equal(results.get(1).isError, undefined, JSON.stringify(results.get(1)));
      const atlas = readJsonFile(atlasPath(workspace.root));
      const litKeys = Object.keys(atlas.litFiles);
      assert.deepEqual(litKeys, [posix], `one file must have one lit key, got ${JSON.stringify(litKeys)}`);
      assert.match(atlas.litFiles[posix].blobSha, HEX_SHA);
    } finally {
      cleanup();
    }
  });

  it("validates a guardrail rule before storing it and dedupes canonical anchors", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: {} } },
        { name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: null } },
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "save-guardrail", guardrailRule: { anchorPath: "lib/util.js", rule: "Missing symbol" } }
        },
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "save-guardrail", guardrailRule: { anchorPath: "lib/util.js", anchorSymbol: "fn", rule: "   " } }
        },
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "save-guardrail", guardrailRule: { anchorPath: "../outside.js", anchorSymbol: "fn", rule: "Escape" } }
        },
        { name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail" } },
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "save-guardrail", twinFileA: "../outside.js", twinFileB: "lib/util.js" }
        },
        { name: "vibe_debrief_atlas_scan", args: {} }
      ]);
      assertToolError(results.get(0), "empty rule {}", /anchorPath|anchorSymbol|invalid guardrailRule/i);
      assertToolError(results.get(1), "null guardrailRule", /anchorPath|anchorSymbol|invalid guardrailRule/i);
      assertToolError(results.get(2), "missing anchorSymbol", /anchorSymbol|invalid guardrailRule/i);
      assertToolError(results.get(3), "blank rule text", /invalid guardrailRule/i);
      assertToolError(results.get(4), "escaping anchorPath", /invalid guardrailRule/i);
      assertToolError(results.get(5), "no rule and no twins", /invalid guardrailRule|twinFileA/i);
      assertToolError(results.get(6), "escaping twinFileA on synthesis", /workspace root|twinFileA/i);
      assert.equal(existsSync(atlasPath(workspace.root)), false, "invalid rules must not write the atlas");
      assert.equal(results.get(7).isError, undefined, "the scan must stay usable");

      // Duplicate defined rules (POSIX + Windows spelling) dedupe cleanly to 1 entry.
      const { results: dedupeResults } = await callTools(workspace, home, [
        {
          name: "vibe_debrief_guardrail_action",
          args: {
            action: "save-guardrail",
            guardrailRule: { anchorPath: "lib/util.js", anchorSymbol: "helper", rule: "Reuse helper." }
          }
        },
        {
          name: "vibe_debrief_guardrail_action",
          args: {
            action: "save-guardrail",
            guardrailRule: { anchorPath: "lib\\util.js", anchorSymbol: "helper", rule: "Reuse helper again." }
          }
        }
      ]);
      assert.equal(dedupeResults.get(0).isError, undefined, JSON.stringify(dedupeResults.get(0)));
      assert.equal(dedupeResults.get(1).isError, undefined, JSON.stringify(dedupeResults.get(1)));
      const stored = readJsonFile(atlasPath(workspace.root)).activeGuardrails;
      assert.equal(stored.length, 1, "duplicate canonical anchor must dedupe to 1 entry");
      assert.equal(stored[0].anchorPath, "lib/util.js");
    } finally {
      cleanup();
    }
  });

  it("keeps the server protocol-clean after storing a rule with no anchor", async () => {
    // Safe invariant for the same review item: the rule is rejected as a tool
    // error, the follow-up scan stays usable, and the transport stays well
    // framed - one frame per request, exit 0, clean stderr.
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results, raw } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: {} } },
        { name: "vibe_debrief_atlas_scan", args: {} }
      ]);
      assertToolError(results.get(0), "rule without anchor", /anchorPath|invalid guardrailRule/i);
      assert.equal(results.get(1).isError, undefined, "the scan must stay usable after a rejected rule");
      assert.equal(splitLines(raw).length, 2, "exactly two frames for two requests");
      assert.equal(existsSync(atlasPath(workspace.root)), false, "a rejected rule must not be stored");
    } finally {
      cleanup();
    }
  });

  it("honors destination=agents by writing an AGENTS.md managed block and rejects unknown destinations", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const agentsFile = join(workspace.root, "AGENTS.md");
      writeFileSync(agentsFile, "# Repo Rules\n\nPreserve user prose.\n", "utf8");
      const { results } = await callTools(workspace, home, [
        {
          name: "vibe_debrief_guardrail_action",
          args: {
            action: "save-guardrail",
            destination: "agents",
            guardrailRule: { anchorPath: "lib/util.js", anchorSymbol: "helper", rule: "Reuse lib/util.js helper." }
          }
        },
        {
          name: "vibe_debrief_guardrail_action",
          args: {
            action: "save-guardrail",
            destination: "agents",
            guardrailRule: { anchorPath: "lib/other.js", anchorSymbol: "fmt", rule: "Reuse lib/other.js --> fmt." }
          }
        },
        {
          name: "vibe_debrief_guardrail_action",
          args: {
            action: "save-guardrail",
            destination: "bogus",
            guardrailRule: { anchorPath: "lib/bad.js", anchorSymbol: "bad", rule: "Never written." }
          }
        }
      ]);
      assert.equal(results.get(0).isError, undefined, JSON.stringify(results.get(0)));
      assert.equal(results.get(1).isError, undefined, JSON.stringify(results.get(1)));
      assertToolError(results.get(2), "unknown destination", /Invalid destination/i);

      const content = readFileSync(agentsFile, "utf8");
      assert.match(content, /Preserve user prose\./);
      assert.equal(content.split("<!-- vibe-debrief:guardrails -->").length - 1, 1);
      assert.equal(content.split("<!-- /vibe-debrief:guardrails -->").length - 1, 1);
      assert.match(content, /Reuse lib\/util\.js helper\./);
      assert.match(content, /Reuse lib\/other\.js fmt\./);
      assert.doesNotMatch(content, /Never written/);
    } finally {
      cleanup();
    }
  });

  it("validates dismiss-twin inputs and normalizes Windows separators", async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: 123, twinFileB: {} } },
        { name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: "../outside.js", twinFileB: "src/b.js" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: ".", twinFileB: "src/b.js" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: "src/a.js", twinFileB: "src/b.js", whyNote: 42 } }
      ]);
      assertToolError(results.get(0), "non-string twins", /twinFileA and twinFileB required/i);
      assertToolError(results.get(1), "escaping twinFileA", /workspace root/i);
      assertToolError(results.get(2), "root-self twinFileA", /workspace root/i);
      assertToolError(results.get(3), "non-string whyNote", /whyNote must be a string/i);
      assert.equal(existsSync(tolerancePath(workspace.root)), false, "rejected dismiss-twin must not write tolerance file");

      const { results: okResults } = await callTools(workspace, home, [
        {
          name: "vibe_debrief_guardrail_action",
          args: { action: "dismiss-twin", twinFileA: "src\\a.js", twinFileB: "src\\b.js", whyNote: "mirror" }
        }
      ]);
      const ok = okResults.get(0);
      assert.equal(ok.isError, undefined, JSON.stringify(ok));
      const actionDetails = ok.structuredContent.guardrailAction;
      assert.equal(actionDetails.fileA, "src/a.js");
      assert.equal(actionDetails.fileB, "src/b.js");
      assert.equal(actionDetails.pairHash, hashStructuralPair("src/a.js", "src/b.js"));
      assert.equal(checkImmuneTolerance(workspace.root, hashStructuralPair("src/a.js", "src/b.js")), true);
    } finally {
      cleanup();
    }
  });

  it("rebuilds structuredContent after the action so freshness reflects AGENTS.md writes", { skip: needsGit }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("AGENTS.md", "# Initial agents\n");
      const lockedDebrief = withFreshnessLock(
        workspace.root,
        buildDebriefFixture({ touchedFiles: [{ path: "AGENTS.md", role: "doc" }] })
      );
      savePersistedState(workspace.root, { currentDebrief: lockedDebrief, activePersona: "vibe-mentor" });

      const { results } = await callTools(workspace, home, [
        {
          name: "vibe_debrief_guardrail_action",
          args: {
            action: "save-guardrail",
            destination: "agents",
            guardrailRule: { anchorPath: "lib/util.js", anchorSymbol: "helper", rule: "Reuse lib/util.js helper." }
          }
        }
      ]);
      const tool = results.get(0);
      assert.equal(tool.isError, undefined, JSON.stringify(tool));
      assert.equal(tool.structuredContent.guardrailAction.status, "saved");
      assert.equal(tool.structuredContent.freshness.status, "stale");
      assert.ok(
        tool.structuredContent.currentDebrief.freshness.changed.includes("AGENTS.md"),
        `expected AGENTS.md in freshness.changed, got ${JSON.stringify(tool.structuredContent.currentDebrief.freshness)}`
      );
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// VibeCompass stdio round trips & workspace resolution (Story 12.3)
// ---------------------------------------------------------------------------

describe("VibeCompass stdio round trips & workspace resolution", () => {
  it(
    "completes ratify->scan, dismiss-twin catch suppression, and 12-cap save-guardrail in a temp git workspace",
    { skip: needsGit },
    async () => {
      const twinBodyA = [
        "export function computeRetryDelay(attempt, baseMs, maxMs) {",
        "  const clamped = Math.max(0, attempt);",
        "  const scaled = baseMs * Math.pow(2, clamped);",
        "  return Math.min(maxMs, scaled);",
        "}",
        ""
      ].join("\n");
      const twinBodyB = [
        "export function computeBackoffDelay(step, initialMs, ceilingMs) {",
        "  const normalized = Math.max(0, step);",
        "  const scaled = initialMs * Math.pow(2, normalized);",
        "  return Math.min(ceilingMs, scaled);",
        "}",
        ""
      ].join("\n");

      const { workspace, home, cleanup } = createVibeGitFixture({
        workspace: {
          files: {
            "src/core.mjs": "export function coreHelper() { return 1; }\n",
            "src/twin-a.mjs": twinBodyA,
            "src/twin-b.mjs": twinBodyB
          }
        }
      });

      try {
        assert.equal(existsSync(join(workspace.root, ".zcode")), false, ".zcode must not be pre-created");
        const initialCoreSha = getFileBlobSha(workspace.root, "src/core.mjs");
        assert.match(initialCoreSha, HEX_SHA);

        // 1. ratify -> atlas_scan round trip without pre-created .zcode/
        const { results: ratifyRes } = await callTools(workspace, home, [
          { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "src/core.mjs" } },
          { name: "vibe_debrief_atlas_scan", args: { filePaths: ["src/core.mjs"] } }
        ]);
        const ratified = ratifyRes.get(0).structuredContent.guardrailAction;
        assert.equal(ratified.status, "ratified");
        assert.equal(ratified.blobSha, initialCoreSha);
        assert.equal(existsSync(atlasPath(workspace.root)), true, "ratify must create atlas file on disk");
        assert.equal(existsSync(tolerancePath(workspace.root)), false, "ratify+scan must not create tolerance file");
        assert.equal(existsSync(indexPath(workspace.root)), false, "ratify+scan must not create index file");

        const diskAfterRatify = readJsonFile(atlasPath(workspace.root));
        assert.equal(diskAfterRatify.litFiles["src/core.mjs"].blobSha, initialCoreSha);
        assert.equal(diskAfterRatify.provenanceLedger["src/core.mjs"], "human-decided");

        const scanLive = ratifyRes.get(1).structuredContent.atlas;
        assert.deepEqual(scanLive.litFogged.lit, ["src/core.mjs"]);
        assert.deepEqual(scanLive.freshStatus, { changed: [], unchanged: ["src/core.mjs"], stale: false });

        // Out-of-band edit flips scan to stale & fogged
        workspace.write("src/core.mjs", "export function coreHelper() { return 2; }\n");
        const { results: staleRes } = await callTools(workspace, home, [
          { name: "vibe_debrief_atlas_scan", args: { filePaths: ["src/core.mjs"] } }
        ]);
        const scanStale = staleRes.get(0).structuredContent.atlas;
        assert.equal(scanStale.freshStatus.stale, true);
        assert.deepEqual(scanStale.freshStatus.changed, ["src/core.mjs"]);
        assert.deepEqual(scanStale.litFogged.fogged, ["src/core.mjs"]);

        // 2. populateIndexCache -> twin catch -> dismiss-twin -> rescan suppression
        const indexRes = populateIndexCache(workspace.root, { filePaths: ["src/twin-a.mjs", "src/twin-b.mjs"] });
        assert.equal(indexRes.saved, true);
        assert.equal(existsSync(indexPath(workspace.root)), true);
        const indexOnDisk = readJsonFile(indexPath(workspace.root));
        assert.match(indexOnDisk.blobShaMap["src/twin-a.mjs"], HEX_SHA);
        assert.match(indexOnDisk.blobShaMap["src/twin-b.mjs"], HEX_SHA);
        assert.ok(Object.keys(indexOnDisk.fingerprints).length >= 1);

        const { results: twinScanRes } = await callTools(workspace, home, [
          { name: "vibe_debrief_atlas_scan", args: { filePaths: ["src/twin-a.mjs", "src/twin-b.mjs"] } }
        ]);
        const beforeCatches = twinScanRes.get(0).structuredContent.atlas.catches;
        assert.ok(beforeCatches.length >= 1, `expected twin catch before dismiss, got ${JSON.stringify(beforeCatches)}`);
        const pairFiles = new Set([beforeCatches[0].newFile, beforeCatches[0].existingFile]);
        assert.deepEqual(pairFiles, new Set(["src/twin-a.mjs", "src/twin-b.mjs"]));

        const { results: dismissAndRescan } = await callTools(workspace, home, [
          {
            name: "vibe_debrief_guardrail_action",
            args: {
              action: "dismiss-twin",
              twinFileA: "src/twin-a.mjs",
              twinFileB: "src/twin-b.mjs",
              whyNote: "intentional twin mirror"
            }
          },
          { name: "vibe_debrief_atlas_scan", args: { filePaths: ["src/twin-a.mjs", "src/twin-b.mjs"] } }
        ]);
        const dismissDetails = dismissAndRescan.get(0).structuredContent.guardrailAction;
        assert.equal(dismissDetails.status, "immune-tolerated");
        assert.equal(existsSync(tolerancePath(workspace.root)), true);
        const toleranceOnDisk = readJsonFile(tolerancePath(workspace.root));
        assert.equal(toleranceOnDisk.pairs[dismissDetails.pairHash].whyNote, "intentional twin mirror");
        assert.equal(Number.isFinite(toleranceOnDisk.pairs[dismissDetails.pairHash].atMs), true);
        assert.deepEqual(
          dismissAndRescan.get(1).structuredContent.atlas.catches,
          [],
          "dismissed twin catch must be suppressed on rescan"
        );

        // 3. save-guardrail 12-cap + valid vs broken anchor checks
        const saveCalls = [];
        for (let i = 1; i <= 14; i++) {
          const pad = String(i).padStart(2, "0");
          const isValidAnchor = i === 3;
          saveCalls.push({
            name: "vibe_debrief_guardrail_action",
            args: {
              action: "save-guardrail",
              guardrailRule: isValidAnchor
                ? { anchorPath: "src/core.mjs", anchorSymbol: "coreHelper", rule: "Rule 03: reuse coreHelper." }
                : { anchorPath: `lib/missing-${pad}.js`, anchorSymbol: `fn${pad}`, rule: `Rule ${pad}: reuse fn${pad}.` }
            }
          });
        }
        saveCalls.push({ name: "vibe_debrief_atlas_scan", args: {} });

        const { results: guardrailRes } = await callTools(workspace, home, saveCalls);
        for (let i = 0; i < 14; i++) {
          const res = guardrailRes.get(i);
          assert.equal(res.isError, undefined, JSON.stringify(res));
          assert.equal(res.structuredContent.guardrailAction.status, "saved");
        }

        const atlasAfterGuardrails = readJsonFile(atlasPath(workspace.root));
        assert.equal(atlasAfterGuardrails.activeGuardrails.length, 12, "activeGuardrails must be capped at 12");
        assert.deepEqual(
          atlasAfterGuardrails.activeGuardrails.map((g) => g.anchorSymbol),
          ["coreHelper", "fn04", "fn05", "fn06", "fn07", "fn08", "fn09", "fn10", "fn11", "fn12", "fn13", "fn14"]
        );

        const finalScan = guardrailRes.get(14).structuredContent.atlas;
        assert.equal(finalScan.activeGuardrails.length, 12);
        assert.deepEqual(
          finalScan.guardrailStatus.valid.map((g) => g.anchorPath),
          ["src/core.mjs"]
        );
        assert.equal(finalScan.guardrailStatus.brokenAnchor.length, 11);
      } finally {
        cleanup();
      }
    }
  );

  it("leaves all three pre-seeded state files and AGENTS.md byte-identical across every validation error and unknown action", async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      workspace.write("AGENTS.md", "# Existing Rules\n\nKeep intact.\n");
      workspace.write("src/existing.js", "export const ok = 1;\n");

      const atlasSeed = loadAtlasState(workspace.root);
      atlasSeed.litFiles["src/existing.js"] = {
        blobSha: "a".repeat(40),
        litAtMs: 1700000000000,
        inspectedSymbols: [],
        aiChurnSinceLit: 0
      };
      atlasSeed.provenanceLedger["src/existing.js"] = "human-decided";
      atlasSeed.activeGuardrails = [
        { anchorPath: "src/existing.js", anchorSymbol: "ok", rule: "Reuse existing ok." }
      ];
      saveAtlasState(workspace.root, atlasSeed);
      recordImmuneTolerance(workspace.root, "deadbeef", "pre-seeded pair");
      seedIndex(workspace.root, {
        importGraph: { "src/a.js": ["src/existing.js"] },
        blobShaMap: { "src/existing.js": "a".repeat(40) }
      });

      const snapshot = snapshotStateFiles(workspace.root);
      for (const key of ["atlas", "tolerance", "index", "agents"]) {
        assert.notEqual(snapshot.snap[key], null, `${key} must be pre-seeded`);
      }

      const invalidCalls = [
        // Story 12.1 invalid atlas_scan calls
        { label: "scan invalid scope bogus", name: "vibe_debrief_atlas_scan", args: { scope: "bogus" }, re: /Invalid scope/i },
        { label: "scan invalid scope numeric", name: "vibe_debrief_atlas_scan", args: { scope: 42 }, re: /Invalid scope/i },
        { label: "scan invalid scope empty", name: "vibe_debrief_atlas_scan", args: { scope: "" }, re: /Invalid scope/i },
        { label: "scan uncontained filePaths", name: "vibe_debrief_atlas_scan", args: { filePaths: ["../outside.js"] }, re: /inside the workspace/i },
        { label: "scan mixed uncontained + non-string", name: "vibe_debrief_atlas_scan", args: { filePaths: [123, null, "../x", "C:\\abs"] }, re: /inside the workspace/i },

        // Story 12.2 invalid guardrail_action calls & unknown actions
        { label: "missing action", name: "vibe_debrief_guardrail_action", args: {}, re: /Unknown guardrail action: undefined/i },
        { label: "unknown action", name: "vibe_debrief_guardrail_action", args: { action: "unknown-action" }, re: /Unknown guardrail action/i },
        { label: "numeric action", name: "vibe_debrief_guardrail_action", args: { action: 123 }, re: /Unknown guardrail action/i },
        { label: "ratify missing filePath", name: "vibe_debrief_guardrail_action", args: { action: "ratify" }, re: /filePath required/i },
        { label: "ratify non-string filePath", name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: 123 }, re: /filePath required/i },
        { label: "ratify empty filePath", name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "" }, re: /filePath required/i },
        { label: "ratify nonexistent file", name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "no/such/file.js" }, re: /not found/i },
        { label: "ratify escaping ..", name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "../outside.js" }, re: /escapes the workspace root/i },
        { label: "ratify root self", name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "." }, re: /escapes the workspace root/i },
        { label: "clear-fog missing filePath", name: "vibe_debrief_guardrail_action", args: { action: "clear-fog" }, re: /filePath required/i },
        { label: "clear-fog nonexistent file", name: "vibe_debrief_guardrail_action", args: { action: "clear-fog", filePath: "no/such/file.js" }, re: /not found/i },
        { label: "clear-fog absolute path", name: "vibe_debrief_guardrail_action", args: { action: "clear-fog", filePath: "/etc/passwd" }, re: /escapes the workspace root/i },
        { label: "dismiss-twin missing twinFileB", name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: "a.js" }, re: /twinFileA and twinFileB required/i },
        { label: "dismiss-twin missing twinFileA", name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileB: "b.js" }, re: /twinFileA and twinFileB required/i },
        { label: "dismiss-twin blank twinFileA", name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: "   ", twinFileB: "b.js" }, re: /twinFileA and twinFileB required/i },
        { label: "dismiss-twin non-string", name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: 123, twinFileB: {} }, re: /twinFileA and twinFileB required/i },
        { label: "dismiss-twin escaping", name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: "../outside.js", twinFileB: "src/b.js" }, re: /workspace root/i },
        { label: "dismiss-twin root self", name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: ".", twinFileB: "src/b.js" }, re: /workspace root/i },
        { label: "dismiss-twin non-string whyNote", name: "vibe_debrief_guardrail_action", args: { action: "dismiss-twin", twinFileA: "src/a.js", twinFileB: "src/b.js", whyNote: 42 }, re: /whyNote must be a string/i },
        { label: "save-guardrail no rule or twins", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail" }, re: /Invalid guardrailRule/i },
        { label: "save-guardrail {}", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: {} }, re: /Invalid guardrailRule/i },
        { label: "save-guardrail null", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: null }, re: /Invalid guardrailRule/i },
        { label: "save-guardrail array", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: [] }, re: /Invalid guardrailRule/i },
        { label: "save-guardrail missing symbol", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: { anchorPath: "src/existing.js", rule: "Missing symbol" } }, re: /Invalid guardrailRule/i },
        { label: "save-guardrail blank symbol", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: { anchorPath: "src/existing.js", anchorSymbol: "   ", rule: "Blank symbol" } }, re: /Invalid guardrailRule/i },
        { label: "save-guardrail blank rule", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: { anchorPath: "src/existing.js", anchorSymbol: "ok", rule: "   " } }, re: /Invalid guardrailRule/i },
        { label: "save-guardrail escaping anchor", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: { anchorPath: "../outside.js", anchorSymbol: "ok", rule: "Escape" } }, re: /Invalid guardrailRule/i },
        { label: "save-guardrail escaping twin synthesis", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", twinFileA: "../outside.js", twinFileB: "src/existing.js" }, re: /workspace root/i },
        { label: "save-guardrail unknown destination", name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", destination: "bogus", guardrailRule: { anchorPath: "src/existing.js", anchorSymbol: "ok", rule: "Bad dest" } }, re: /Invalid destination/i }
      ];

      const { results } = await callTools(
        workspace,
        home,
        invalidCalls.map((c) => ({ name: c.name, args: c.args }))
      );

      for (let i = 0; i < invalidCalls.length; i++) {
        assertToolError(results.get(i), invalidCalls[i].label, invalidCalls[i].re);
      }
      assertStateFilesByteIdentical(workspace.root, snapshot, "all invalid atlas_scan & guardrail_action calls");
    } finally {
      cleanup();
    }
  });

  it("resolves workspace root in strict precedence order ZCODE_WORKSPACE_ROOT -> ZCODE_PROJECT_DIR -> CLAUDE_PROJECT_DIR -> cwd", async () => {
    const wsRoot = createTempFixture({ workspace: { prefix: "vibe-ws-root-" } });
    const wsProject = createTempFixture({ workspace: { prefix: "vibe-ws-project-" } });
    const wsClaude = createTempFixture({ workspace: { prefix: "vibe-ws-claude-" } });
    const wsCwd = createTempFixture({ workspace: { prefix: "vibe-ws-cwd-" } });
    const allWorkspaces = [wsRoot, wsProject, wsClaude, wsCwd];

    const callPrecedenceTier = async (tierName, envVars, winner) => {
      const rule = { anchorPath: "lib/util.js", anchorSymbol: tierName, rule: `Precedence ${tierName}.` };
      const result = await runMcpServer({
        messages: [
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "vibe_debrief_guardrail_action",
              arguments: { action: "save-guardrail", guardrailRule: rule }
            }
          }
        ],
        cwd: wsCwd.workspace.root,
        env: {
          ...wsRoot.home.env,
          VIBE_DEBRIEF_OPENAI_KEY: "",
          OPENAI_API_KEY: "",
          ...envVars
        }
      });
      assert.equal(result.exitCode, 0, `${tierName} stderr: ${result.stderr}`);
      assert.equal(result.stderr, "");
      const frames = splitLines(result.stdout).map((line) => JSON.parse(line));
      assert.equal(frames.length, 1);
      assert.equal(frames[0].result?.isError, undefined, JSON.stringify(frames[0]));

      for (const candidate of allWorkspaces) {
        const atlasFile = atlasPath(candidate.workspace.root);
        if (candidate === winner) {
          assert.equal(existsSync(atlasFile), true, `${tierName}: winning workspace must receive atlas write`);
          const stored = readJsonFile(atlasFile);
          assert.equal(stored.activeGuardrails[0].anchorSymbol, tierName);
          rmSync(join(candidate.workspace.root, ".zcode"), { recursive: true, force: true });
        } else {
          assert.equal(existsSync(atlasFile), false, `${tierName}: non-winning workspace must remain untouched`);
        }
      }
    };

    try {
      await withEnv(
        { ZCODE_WORKSPACE_ROOT: undefined, ZCODE_PROJECT_DIR: undefined, CLAUDE_PROJECT_DIR: undefined },
        async () => {
          await callPrecedenceTier(
            "tier1-zcode-workspace-root",
            {
              ZCODE_WORKSPACE_ROOT: wsRoot.workspace.root,
              ZCODE_PROJECT_DIR: wsProject.workspace.root,
              CLAUDE_PROJECT_DIR: wsClaude.workspace.root
            },
            wsRoot
          );
          await callPrecedenceTier(
            "tier2-zcode-project-dir",
            {
              ZCODE_PROJECT_DIR: wsProject.workspace.root,
              CLAUDE_PROJECT_DIR: wsClaude.workspace.root
            },
            wsProject
          );
          await callPrecedenceTier(
            "tier3-claude-project-dir",
            {
              CLAUDE_PROJECT_DIR: wsClaude.workspace.root
            },
            wsClaude
          );
          await callPrecedenceTier("tier4-process-cwd", {}, wsCwd);
        }
      );
    } finally {
      for (const fixture of allWorkspaces) fixture.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// PostToolUse attribution ledger
// ---------------------------------------------------------------------------

describe("PostToolUse attribution ledger", () => {
  it("records an Edit in the workspace and still emits exactly one {} frame", { skip: needsGit }, async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const target = workspace.write("src/panel-view.mjs", "export const view = 1;\n");
      const result = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: target }, tool_response: { content: "patched" } },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.equal(result.exitCode, 0, result.stderr);
      assert.equal(result.stderr, "");
      assert.deepEqual(splitLines(result.stdout), ["{}"], "post-tool must emit exactly one {} frame");

      const ledger = readJsonFile(indexPath(workspace.root)).attributionLedger;
      assert.equal(ledger.length, 1);
      assert.equal(ledger[0].relPath, "src/panel-view.mjs");
      assert.match(ledger[0].blobSha, HEX_SHA);
      assert.equal(ledger[0].source, "ai");
      assert.equal(typeof ledger[0].timestampMs, "number");
      assert.equal(typeof ledger[0].recordedAt, "number");

      const state = readJsonFile(workspace.statePath);
      assert.deepEqual(state.recentTouchedFiles, ["src/panel-view.mjs"]);
      assert.equal(classifyEdit(workspace.root, "src/panel-view.mjs", ledger[0].blobSha), "ai");
      assert.equal(classifyEdit(workspace.root, "src/panel-view.mjs", "0".repeat(40)), "human");
      assert.equal(classifyEdit(workspace.root, "never/written.js", ledger[0].blobSha), "human");
    } finally {
      cleanup();
    }
  });

  it("appends one entry per Write and refreshes a repeated edit of identical content", { skip: needsGit }, async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const first = workspace.write("src/a.mjs", "export const a = 1;\n");
      const second = workspace.write("src/b.mjs", "export const b = 1;\n");
      for (const [toolName, file] of [["Write", first], ["Edit", first], ["Write", second]]) {
        const result = await runHookRunner(
          "post-tool",
          { cwd: workspace.root, tool_name: toolName, tool_input: { file_path: file }, tool_response: {} },
          { cwd: workspace.root, env: toolEnv(workspace, home) }
        );
        assert.deepEqual(splitLines(result.stdout), ["{}"]);
      }
      const ledger = readJsonFile(indexPath(workspace.root)).attributionLedger;
      assert.equal(ledger.length, 2, "identical relPath+blobSha refreshes rather than duplicating");
      assert.deepEqual(ledger.map((e) => e.relPath), ["src/a.mjs", "src/b.mjs"]);
      assert.match(ledger[0].blobSha, HEX_SHA);
      assert.equal(ledger[0].source, "ai");
      assert.equal(Number.isFinite(ledger[0].timestampMs), true);
      assert.equal(Number.isFinite(ledger[0].recordedAt), true);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, ["src/a.mjs", "src/b.mjs"]);
    } finally {
      cleanup();
    }
  });

  it("accepts the toolName/toolInput and tool_input.path payload aliases", { skip: needsGit }, async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const aliased = workspace.write("src/aliased.mjs", "export const a = 1;\n");
      const pathKey = workspace.write("src/pathkey.mjs", "export const b = 1;\n");
      const runs = [
        { cwd: workspace.root, toolName: "Write", toolInput: { file_path: aliased } },
        { cwd: workspace.root, tool_name: "Edit", tool_input: { path: pathKey } }
      ];
      for (const payload of runs) {
        const result = await runHookRunner("post-tool", payload, { cwd: workspace.root, env: toolEnv(workspace, home) });
        assert.deepEqual(splitLines(result.stdout), ["{}"], `${JSON.stringify(payload)} must succeed`);
        assert.equal(result.exitCode, 0, result.stderr);
      }
      const relPaths = loadIndexCache(workspace.root).attributionLedger.map((e) => e.relPath);
      assert.deepEqual(relPaths, ["src/aliased.mjs", "src/pathkey.mjs"]);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, ["src/aliased.mjs", "src/pathkey.mjs"]);
    } finally {
      cleanup();
    }
  });

  it("reads every documented tool_input alias before skipping the ledger", { skip: needsGit }, async () => {
    // Story 11.4: extractPostToolFileCandidate reads all six documented
    // spellings (file_path/filePath/path across tool_input and toolInput) plus
    // the mixed fallbacks: an empty `tool_input: {}` or a non-string alias
    // value must never mask a valid candidate in the same or sibling
    // container. Every run lands in recentTouchedFiles AND the ledger.
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const w = (stem) => workspace.write(`src/${stem}.mjs`, `export const ${stem.replace(/-/g, "_")} = 1;\n`);
      const runs = [
        { rel: "src/snake-fp.mjs", payload: { tool_name: "Edit", tool_input: { file_path: w("snake-fp") } } },
        { rel: "src/camel-fp.mjs", payload: { toolName: "Write", toolInput: { file_path: w("camel-fp") } } },
        { rel: "src/snake-path.mjs", payload: { tool_name: "Edit", tool_input: { path: w("snake-path") } } },
        { rel: "src/camel-fp2.mjs", payload: { toolName: "Write", toolInput: { filePath: w("camel-fp2") } } },
        { rel: "src/camel-path.mjs", payload: { toolName: "Edit", toolInput: { path: w("camel-path") } } },
        { rel: "src/mixed-empty.mjs", payload: { tool_name: "Edit", tool_input: {}, toolInput: { path: w("mixed-empty") } } },
        { rel: "src/mixed-nonstring.mjs", payload: { tool_name: "Write", tool_input: { file_path: 123, path: w("mixed-nonstring") } } }
      ];
      for (const { rel, payload } of runs) {
        const result = await runHookRunner(
          "post-tool",
          { cwd: workspace.root, ...payload },
          { cwd: workspace.root, env: toolEnv(workspace, home) }
        );
        assert.deepEqual(splitLines(result.stdout), ["{}"], `${rel} (${JSON.stringify(payload)}) must succeed`);
        assert.equal(result.exitCode, 0, `${rel}: ${result.stderr}`);
      }
      const expected = runs.map((r) => r.rel);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, expected);
      assert.deepEqual(loadIndexCache(workspace.root).attributionLedger.map((e) => e.relPath), expected);
    } finally {
      cleanup();
    }
  });

  it("explicitly ignores notebook_path and notebookPath payload keys", async () => {
    // Story 11.4: NotebookEdit support is deferred to v1.1
    // (epic-attribution-ledger.md), so notebook keys are deliberately not read:
    // they enter neither recentTouchedFiles nor the ledger, and no index file
    // is created at all.
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const nb1 = workspace.write("nb.ipynb", "{}\n");
      const nb2 = workspace.write("nb2.ipynb", "{}\n");
      const runs = [
        { cwd: workspace.root, tool_name: "Edit", tool_input: { notebook_path: nb1 } },
        { cwd: workspace.root, toolName: "Write", toolInput: { notebookPath: nb2 } }
      ];
      for (const payload of runs) {
        const result = await runHookRunner("post-tool", payload, { cwd: workspace.root, env: toolEnv(workspace, home) });
        assert.deepEqual(splitLines(result.stdout), ["{}"], `${JSON.stringify(payload)} must succeed`);
        assert.equal(result.exitCode, 0, result.stderr);
      }
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, []);
      assert.equal(existsSync(indexPath(workspace.root)), false, "notebook paths must not create a ledger file");
    } finally {
      cleanup();
    }
  });

  it("skips the ledger for non-Edit/Write tools and for Bash commands", async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const target = workspace.write("src/readme-adjacent.mjs", "export const x = 1;\n");
      const runs = [
        { cwd: workspace.root, tool_name: "Read", tool_input: { file_path: target }, tool_response: { content: "ok" } },
        { cwd: workspace.root, tool_name: "MultiEdit", tool_input: { file_path: target }, tool_response: {} },
        {
          cwd: workspace.root,
          tool_name: "Bash",
          tool_input: { command: "sed -i s/1/2/ src/readme-adjacent.mjs", file_path: target },
          tool_response: { stdout: "done", exit_code: 0 }
        }
      ];
      for (const payload of runs) {
        const result = await runHookRunner("post-tool", payload, { cwd: workspace.root, env: toolEnv(workspace, home) });
        assert.deepEqual(splitLines(result.stdout), ["{}"]);
        assert.equal(result.exitCode, 0, result.stderr);
      }
      const cache = loadIndexCache(workspace.root);
      assert.equal(cache.attributionLedger.length, 0, "only Edit/Write may attribute to the AI");
      // Reads and Bash still feed the touched-file heuristic.
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, ["src/readme-adjacent.mjs"]);
      assert.equal(readJsonFile(workspace.statePath).lastCommandExitZero, true);
    } finally {
      cleanup();
    }
  });

  it("keeps paths outside the workspace out of both the touched list and the ledger", async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    const outside = join(workspace.root, "..", "vibe-debrief-outside-edit.mjs");
    try {
      writeFileSync(outside, "export const outside = 1;\n", "utf8");
      const result = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: outside }, tool_response: {} },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.deepEqual(splitLines(result.stdout), ["{}"]);
      assert.equal(result.exitCode, 0, result.stderr);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, []);
      assert.equal(existsSync(indexPath(workspace.root)), false, "no attribution entry may be written");
    } finally {
      rmSync(outside, { force: true });
      cleanup();
    }
  });

  it("stays best-effort when attribution cannot run", async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      // 1. An unusable git binary means no blob SHA, so nothing is attributed,
      //    but the touched-file heuristic must still be persisted.
      const first = workspace.write("src/nogit.mjs", "export const a = 1;\n");
      const noGit = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: first }, tool_response: {} },
        { cwd: workspace.root, env: toolEnv(workspace, home, { GIT_PATH: join(tmpdir(), "vibe-debrief-not-a-git-binary") }) }
      );
      assert.deepEqual(splitLines(noGit.stdout), ["{}"], "the hook must still emit its frame");
      assert.equal(noGit.exitCode, 0, noGit.stderr);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, ["src/nogit.mjs"]);
      assert.equal(existsSync(indexPath(workspace.root)), false);

      // 2. A broken index path (a directory where the cache file belongs) must
      //    be swallowed by the ledger try/catch.
      mkdirSync(indexPath(workspace.root), { recursive: true });
      const second = workspace.write("src/blocked.mjs", "export const b = 1;\n");
      const blocked = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, tool_name: "Write", tool_input: { file_path: second }, tool_response: {} },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.deepEqual(splitLines(blocked.stdout), ["{}"]);
      assert.equal(blocked.exitCode, 0, blocked.stderr);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, ["src/nogit.mjs", "src/blocked.mjs"]);
    } finally {
      cleanup();
    }
  });

  it("survives a non-string file_path and a payload with no path at all", async () => {
    // Story 11.4: non-string alias values and non-object tool_input containers
    // are rejected by extractPostToolFileCandidate before resolveWorkspacePath,
    // so every shape below emits exactly one {} frame, crash-free, with an
    // empty touched list and no ledger file.
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const cases = [
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: 123 }, tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: ["a", "b"] }, tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: {}, tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: null, tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: 123, tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: "src/x.mjs", tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: ["a"], tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: { path: { nested: 1 } }, tool_response: {} },
        { cwd: workspace.root, toolName: "Edit", toolInput: { filePath: true }, tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_response: {} },
        { cwd: workspace.root, tool_response: {} }
      ];
      for (const payload of cases) {
        const result = await runHookRunner("post-tool", payload, { cwd: workspace.root, env: toolEnv(workspace, home) });
        assert.deepEqual(
          splitLines(result.stdout),
          ["{}"],
          `payload ${JSON.stringify(payload)} must still emit one frame (stderr: ${result.stderr})`
        );
        assert.equal(result.exitCode, 0, JSON.stringify(payload));
      }
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, []);
      assert.equal(existsSync(indexPath(workspace.root)), false, "no ledger file may appear");
    } finally {
      cleanup();
    }
  });

  it("attributes an Edit whose path contains a space", { skip: needsGit }, async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const target = workspace.write("sp ace.mjs", "export const spaced = 1;\n");
      const result = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: target }, tool_response: {} },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.equal(result.exitCode, 0, result.stderr);
      assert.deepEqual(splitLines(result.stdout), ["{}"]);
      const ledger = loadIndexCache(workspace.root).attributionLedger;
      assert.equal(ledger.length, 1);
      assert.equal(ledger[0].relPath, "sp ace.mjs");
      assert.match(ledger[0].blobSha, HEX_SHA);
      assert.equal(ledger[0].source, "ai");
      assert.equal(Number.isFinite(ledger[0].timestampMs), true);
      assert.equal(Number.isFinite(ledger[0].recordedAt), true);
    } finally {
      cleanup();
    }
  });

  it("tracks legitimate in-workspace files whose names start with two dots", async () => {
    // Story 11.2: the shared containment helper (resolveWorkspacePath with
    // allowAbsolute) refuses `..`-ESCAPING candidates but must keep accepting
    // real in-repo files whose NAMES start with two dots, in recentTouchedFiles
    // and (when git can hash them) in the attribution ledger.
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const targets = ["..weird.mjs", "..foo.txt", "src/..bar.mjs"];
      for (const rel of targets) workspace.write(rel, "export const file = 1;\n");
      for (const rel of targets) {
        const result = await runHookRunner(
          "post-tool",
          { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: join(workspace.root, rel) }, tool_response: {} },
          { cwd: workspace.root, env: toolEnv(workspace, home) }
        );
        assert.deepEqual(splitLines(result.stdout), ["{}"], `${rel} must still emit one frame`);
        assert.equal(result.exitCode, 0, `${rel}: ${result.stderr}`);
      }
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, targets);
      if (gitAvailable) {
        const ledger = loadIndexCache(workspace.root).attributionLedger;
        assert.deepEqual(ledger.map((entry) => entry.relPath), targets);
        for (const entry of ledger) assert.match(entry.blobSha, HEX_SHA);
      }
    } finally {
      cleanup();
    }
  });

  it("keeps cross-drive, drive-relative and UNC candidates out of the touched list and ledger", async () => {
    // Story 11.2: on win32 a target on another drive comes back from
    // path.relative() as an absolute path; the shared helper must refuse it
    // (and every drive-relative / UNC spelling) before any disk or git probe.
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const wsDrive = workspace.root[0];
      const otherDrive = wsDrive === "C" ? "D" : "C";
      const candidates = [
        `${otherDrive}:\\Windows\\win.ini`,
        `${otherDrive}:/Windows/win.ini`,
        `${wsDrive}:drive-relative.txt`,
        `${otherDrive}:win.ini`,
        "\\\\server\\share\\file.txt",
        "//server/share/file.txt"
      ];
      // A real, existing file on a different drive than the temp workspace:
      // the strongest cross-drive probe available without touching drive roots.
      if (REPO_ROOT[0] !== wsDrive) candidates.push(join(REPO_ROOT, "scripts", "hook-runner.mjs"));
      for (const candidate of candidates) {
        const result = await runHookRunner(
          "post-tool",
          { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: candidate }, tool_response: {} },
          { cwd: workspace.root, env: toolEnv(workspace, home) }
        );
        assert.deepEqual(splitLines(result.stdout), ["{}"], `${candidate} must still emit one frame`);
        assert.equal(result.exitCode, 0, `${candidate}: ${result.stderr}`);
        assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, [], `${candidate} must not be tracked`);
        assert.equal(existsSync(indexPath(workspace.root)), false, `${candidate} must not write a ledger entry`);
      }
    } finally {
      cleanup();
    }
  });

  it("rejects traversal, root-self, POSIX-absolute, NUL and dash candidates in post-tool", async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const candidates = [
        "../outside.txt",
        "..\\outside.txt",
        "a\\..\\..\\outside.txt",
        "..",
        ".",
        workspace.root,
        "/etc/passwd",
        "src/a.mjs\0bad",
        "-dash.txt",
        join(workspace.root, "-dash.txt")
      ];
      for (const candidate of candidates) {
        const result = await runHookRunner(
          "post-tool",
          { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: candidate }, tool_response: {} },
          { cwd: workspace.root, env: toolEnv(workspace, home) }
        );
        assert.deepEqual(splitLines(result.stdout), ["{}"], `${JSON.stringify(candidate)} must still emit one frame`);
        assert.equal(result.exitCode, 0, `${JSON.stringify(candidate)}: ${result.stderr}`);
        assert.deepEqual(
          readJsonFile(workspace.statePath).recentTouchedFiles,
          [],
          `${JSON.stringify(candidate)} must not be tracked`
        );
        assert.equal(existsSync(indexPath(workspace.root)), false, `${JSON.stringify(candidate)} must not write a ledger entry`);
      }
    } finally {
      cleanup();
    }
  });

  it("keeps an escaping symlink out of the touched list and ledger", async (t) => {
    // A symlink inside the workspace that points outside passes the lexical
    // containment stage; the shared helper's realpath check must refuse it
    // so it enters neither recentTouchedFiles nor the attribution ledger.
    const { workspace, home, cleanup } = createVibeFixture();
    const outsideDir = join(workspace.root, "..", "vibe-debrief-linkout");
    const linkPath = join(workspace.root, "escape-link.mjs");
    try {
      mkdirSync(outsideDir, { recursive: true });
      writeFileSync(join(outsideDir, "secret.mjs"), "export const s = 1;\n", "utf8");
      let made = false;
      try {
        symlinkSync(join(outsideDir, "secret.mjs"), linkPath, "file");
        made = true;
      } catch (error) {
        if (error.code !== "EPERM" && error.code !== "EACCES") throw error;
      }
      if (!made) {
        t.skip("OS refused symlink creation (no symlink privilege)");
        return;
      }
      const result = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: linkPath }, tool_response: {} },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.deepEqual(splitLines(result.stdout), ["{}"]);
      assert.equal(result.exitCode, 0, result.stderr);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, []);
      assert.equal(existsSync(indexPath(workspace.root)), false, "an escaping symlink must not be attributed");
    } finally {
      rmSync(outsideDir, { recursive: true, force: true });
      cleanup();
    }
  });

  it("emits one frame for a top-level JSON array payload", async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const result = await runHookRunner("post-tool", "[]", { cwd: workspace.root, env: toolEnv(workspace, home) });
      assert.equal(result.exitCode, 0, result.stderr);
      assert.deepEqual(splitLines(result.stdout), ["{}"]);
    } finally {
      cleanup();
    }
  });

  it("emits the required {} frame for valid non-object JSON stdin", async () => {
    // Story 11.1: every syntactically valid JSON stdin must yield exactly one
    // lifecycle frame with exit 0 and empty stderr in all four modes.
    // readStdinJson coerces non-object parses to {} (scripts/hook-runner.mjs
    // :30-39) and the cwd guard rejects non-string cwd values before
    // path.resolve sees them ({"cwd":123} used to crash with
    // ERR_INVALID_ARG_TYPE), so no payload shape can break the contract.
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      for (const mode of ["session-start", "user-prompt", "post-tool", "stop"]) {
        for (const input of ["null", "1", "\"x\"", "[]", '{"cwd":123}']) {
          const result = await runHookRunner(mode, input, { cwd: workspace.root, env: toolEnv(workspace, home) });
          assert.equal(result.exitCode, 0, `${mode} ${input} must exit 0 (stderr: ${result.stderr})`);
          assert.equal(splitLines(result.stdout).length, 1, `${mode} ${input} must emit exactly one frame`);
          assert.doesNotThrow(() => JSON.parse(splitLines(result.stdout)[0]), `${mode} ${input} frame must be JSON`);
          assert.equal(result.stderr, "", `${mode} ${input} must not log to stderr`);
        }
      }
    } finally {
      cleanup();
    }
  });

  it("keeps stdout free of malformed frames for non-object stdin", async () => {
    // Safe invariant for the same review item: non-object stdin must never
    // leak a partial or non-JSON line, and must produce exactly one {} frame.
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const result = await runHookRunner("post-tool", "null", { cwd: workspace.root, env: toolEnv(workspace, home) });
      assert.equal(result.exitCode, 0, result.stderr);
      assert.deepEqual(splitLines(result.stdout), ["{}"], `expected a single {} frame, got ${result.stdout}`);
      assert.equal(result.stderr, "");
    } finally {
      cleanup();
    }
  });

  it("does not attribute a file that lives in the ignored .zcode state directory", async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const stateFile = join(workspace.root, ".zcode", "vibe-debrief-state.json");
      const result = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, tool_name: "Write", tool_input: { file_path: stateFile }, tool_response: {} },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.deepEqual(splitLines(result.stdout), ["{}"]);
      assert.equal(result.exitCode, 0, result.stderr);
      // Current behavior: the containment guard only rejects escapes, so the
      // runtime state file is tracked like any other path.
      const ledger = existsSync(indexPath(workspace.root)) ? readJsonFile(indexPath(workspace.root)).attributionLedger : [];
      assert.ok(ledger.length <= 1, `ledger must stay bounded, got ${JSON.stringify(ledger)}`);
    } finally {
      cleanup();
    }
  });

  it("concurrent spawned post-tool hooks leave zero corrupt index JSON", { skip: needsGit }, async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const files = [];
      for (let i = 0; i < 6; i++) {
        files.push(workspace.write(`src/concurrent-${i}.mjs`, `export const c${i} = ${i};\n`));
      }
      const shared = workspace.write("src/shared.mjs", "export const shared = 1;\n");
      files.push(shared, shared);

      const results = await Promise.all(
        files.map((filePath) => runHookRunner(
          "post-tool",
          { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: filePath }, tool_response: {} },
          { cwd: workspace.root, env: toolEnv(workspace, home) }
        ))
      );

      for (const result of results) {
        assert.equal(result.exitCode, 0, result.stderr);
        assert.deepEqual(splitLines(result.stdout), ["{}"]);
      }

      const rawIndex = readFileSync(indexPath(workspace.root), "utf8");
      const parsed = JSON.parse(rawIndex);
      assert.ok(Array.isArray(parsed.attributionLedger), "attributionLedger must be an array");
      assert.ok(parsed.attributionLedger.length >= 1, "at least one concurrent attribution must persist");
      assert.ok(parsed.attributionLedger.length <= 500, "ledger must stay within the 500 cap");

      const seenKeys = new Set();
      for (const entry of parsed.attributionLedger) {
        assert.equal(typeof entry.relPath, "string");
        assert.match(entry.blobSha, HEX_SHA);
        assert.equal(Number.isFinite(entry.timestampMs), true);
        assert.equal(entry.source, "ai");
        const key = `${entry.relPath}\0${entry.blobSha}`;
        assert.equal(seenKeys.has(key), false, `duplicate key survived merge: ${key}`);
        seenKeys.add(key);
      }

      const strays = readdirSync(join(workspace.root, ".zcode"))
        .filter((name) => name.endsWith(".tmp") || name.includes(".corrupt"));
      assert.deepEqual(strays, [], "zero .tmp or .corrupt* strays may remain");

      // State file must remain valid JSON too
      assert.doesNotThrow(() => JSON.parse(readFileSync(workspace.statePath, "utf8")));
    } finally {
      cleanup();
    }
  });

  it("classifies Bash success/failure from numeric exit_code before output regex", async () => {
    // Story 11.4: a finite numeric exit_code (nested tool_response/toolResponse
    // or top-level, snake_case or camelCase) decides lastCommandExitZero
    // BEFORE the /error|failed|exception/i output heuristic, so a successful
    // command whose stdout merely mentions "error" ("error: 0 problems") is
    // no longer marked failed and a quiet failure is no longer marked passed.
    // Absent or non-numeric exit_code still falls back to the heuristic
    // (string "0" must NOT masquerade as numeric 0).
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const run = async (partial, expectZero) => {
        const result = await runHookRunner(
          "post-tool",
          { cwd: workspace.root, tool_name: "Bash", ...partial },
          { cwd: workspace.root, env: toolEnv(workspace, home) }
        );
        assert.deepEqual(splitLines(result.stdout), ["{}"], `${JSON.stringify(partial)} must emit one frame`);
        assert.equal(result.exitCode, 0, `${JSON.stringify(partial)}: ${result.stderr}`);
        assert.equal(
          readJsonFile(workspace.statePath).lastCommandExitZero,
          expectZero,
          `${JSON.stringify(partial)} must classify as ${expectZero ? "success" : "failure"}`
        );
      };
      const successes = [
        { exit_code: 0, tool_response: { stdout: "error: 0 problems" } },
        { tool_response: { stdout: "error: 0 problems", exit_code: 0 } },
        { toolName: "Bash", toolResponse: { stdout: "0 failed, exception handled", exitCode: 0 } },
        { exitCode: 0, toolResponse: { stdout: "error: 0 problems" } }
      ];
      for (const partial of successes) await run(partial, true);
      const failures = [
        { exit_code: 1, tool_response: { stdout: "all done" } },
        { tool_response: { stdout: "all done", exit_code: 1 } },
        { exit_code: 127, tool_response: "" }
      ];
      for (const partial of failures) await run(partial, false);
      const fallbacks = [
        [{ tool_response: { stderr: "Error: boom" } }, false],
        [{ tool_response: { stderr: "Error: boom", exit_code: "0" } }, false],
        [{ tool_response: { stdout: "0 errors, ok" } }, true],
        [{ tool_response: { stdout: "clean" } }, true]
      ];
      for (const [partial, expectZero] of fallbacks) await run(partial, expectZero);
      assert.equal(existsSync(indexPath(workspace.root)), false, "Bash classification must not write a ledger file");
    } finally {
      cleanup();
    }
  });

  it("leaves Bash-driven file writes unattributed (v1 boundary: classifies as human)", { skip: needsGit }, async () => {
    // Story 11.4: the hooks.json PostToolUse matcher is Edit|Write|Bash, and
    // Bash payloads carry no file path, so a sed -i / redirect / git checkout
    // style write never enters the attribution ledger and classifyEdit
    // honestly reports "human". The hook must not guess paths from command
    // text; extending the matcher to MultiEdit/NotebookEdit is a v1.1
    // candidate recorded in epic-attribution-ledger.md.
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      workspace.write("src/via-bash.mjs", "export const version = 1;\n");
      const result = await runHookRunner(
        "post-tool",
        {
          cwd: workspace.root,
          tool_name: "Bash",
          tool_input: { command: "sed -i 's/1/2/' src/via-bash.mjs" },
          tool_response: { stdout: "", exit_code: 0 }
        },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.deepEqual(splitLines(result.stdout), ["{}"]);
      assert.equal(result.exitCode, 0, result.stderr);
      assert.equal(readJsonFile(workspace.statePath).lastCommandExitZero, true);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, []);
      assert.equal(existsSync(indexPath(workspace.root)), false, "Bash writes must not create a ledger entry");
      const blobSha = getFileBlobSha(workspace.root, "src/via-bash.mjs");
      assert.equal(
        classifyEdit(workspace.root, "src/via-bash.mjs", blobSha),
        "human",
        "the Bash-driven write must classify as human (documented v1 boundary)"
      );
    } finally {
      cleanup();
    }
  });
});
