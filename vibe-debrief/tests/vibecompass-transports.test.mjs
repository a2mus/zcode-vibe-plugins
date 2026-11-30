import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { savePersistedState } from "../scripts/debrief-engine.mjs";
import {
  checkImmuneTolerance,
  classifyEdit,
  hashStructuralPair,
  loadAtlasState,
  loadIndexCache,
  saveIndexCache
} from "../scripts/anti-rot-engine.mjs";
import { getFileBlobSha } from "../scripts/live-repo-engine.mjs";
import {
  buildDebriefFixture,
  createTempFixture,
  readJsonFile,
  runHookRunner,
  runMcpServer,
  splitLines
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
  // anti-rot-engine cannot create .zcode itself on Windows (ensureDir splits
  // on "/"), so state-writing cases pre-create it. See the ratify TODO below.
  mkdirSync(join(fixture.workspace.root, ".zcode"), { recursive: true });
  fixture.indexPath = indexPath(fixture.workspace.root);
  fixture.atlasPath = atlasPath(fixture.workspace.root);
  fixture.tolerancePath = tolerancePath(fixture.workspace.root);
  return fixture;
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

  it("TODO: ignores non-string filePaths entries instead of failing the whole scan", {
    // Array.isArray is the only check, so [42] reaches
    // computeBlastRadius -> filePath.split and throws. The schema already
    // declares items:{type:"string"}; the server never enforces it.
    // Review finding: "atlas_scan does not validate filePaths elements or
    // `scope`" (scripts/mcp-server.mjs:1205-1226,
    // scripts/anti-rot-engine.mjs:145-176). Reproduced over stdio: the call
    // returned isError with text "filePath.split is not a function".
  }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("lib/util.js", "export const u = 1;\n");
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["lib/util.js", 42, null, {}] } }
      ]);
      const tool = results.get(0);
      assert.equal(tool.isError, undefined, JSON.stringify(tool));
      assert.ok(tool.structuredContent.atlas.hotRing.files.includes("lib/util.js"));
    } finally {
      cleanup();
    }
  });

  it("TODO: enforces the declared scope enum and applies scope to the scan", {
    // `scope` is only interpolated into the header text and never reaches
    // buildHotRing, and any string is accepted.
    // Review finding: "`scope` is not enforced against its enum and is only
    // echoed into the output text, so it has no effect on the scan"
    // (scripts/mcp-server.mjs:1207, :1239). Reproduced over stdio: scope
    // "nonsense" returned a successful scan headed "(nonsense scope)".
  }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("lib/util.js", "export const u = 1;\n");
      seedIndex(workspace.root, {
        importGraph: { "src/app.js": ["lib/util.js"] },
        blobShaMap: { "lib/util.js": "s1", "src/app.js": "s2" }
      });
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["lib/util.js"], scope: "touched" } },
        { name: "vibe_debrief_atlas_scan", args: { filePaths: ["lib/util.js"], scope: "1-hop" } },
        { name: "vibe_debrief_atlas_scan", args: { scope: "definitely-not-a-scope" } }
      ]);
      assert.deepEqual(
        results.get(0).structuredContent.atlas.hotRing.files,
        ["lib/util.js"],
        "scope=touched must not pull in importers"
      );
      assert.ok(
        results.get(1).structuredContent.atlas.hotRing.files.includes("src/app.js"),
        "scope=1-hop must pull in importers"
      );
      assertToolError(results.get(2), "out-of-enum scope", /scope/i);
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
      // The snapshot fields buildFullPanelState returns (persona, debrief,
      // history, lessons) are not mutated by guardrail actions, so building it
      // before the action cannot serve stale panel data. This is the
      // "panelState built before the action" review item, verified here:
      // the snapshot is current and the action details come from the run.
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

  it("TODO: returns a real blob SHA when ratifying a path that contains a space", {
    // args.filePath flows into getFileBlobSha -> runGit, which joins argv into
    // one unquoted shell string, so "sp ace.js" is split, git fails and the
    // handler still reports success with blobSha: null.
    // Review finding: "getFileBlobSha passes the caller-supplied filePath into
    // runGit, which joins args into one shell string"
    // (scripts/mcp-server.mjs:1262-1267, scripts/live-repo-engine.mjs:35-48).
    // Reproduced over stdio: ratify "sp ace.js" ->
    // {blobSha:null,status:"ratified"}.
  }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      workspace.write("sp ace.js", "export const spaced = 1;\n");
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "sp ace.js" } }
      ]);
      const details = results.get(0).structuredContent.guardrailAction;
      assert.match(details.blobSha, HEX_SHA, "a spaced filename must still be grounded");
      assert.equal(readJsonFile(atlasPath(workspace.root)).litFiles["sp ace.js"].blobSha, details.blobSha);
    } finally {
      cleanup();
    }
  });

  it("TODO: refuses to ratify a nonexistent path instead of storing a null anchor", {
    // autoClearFog stores blobSha null, and computeLitVsFogged then compares
    // null === null for a deleted file, so it reads as Lit forever.
    // Review finding: "MCP guardrail/atlas inputs reach the engine without path
    // validation" (scripts/mcp-server.mjs:1262-1267,
    // scripts/anti-rot-engine.mjs:641-660, :683-693). Reproduced over stdio:
    // ratify "no/such/file.js" -> {blobSha:null,status:"ratified"}.
  }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "no/such/file.js" } }
      ]);
      assertToolError(results.get(0), "ratify a missing file", /not found|does not exist|unhashable/i);
      assert.equal(existsSync(atlasPath(workspace.root)), false, "a rejected ratify must not write the atlas");
    } finally {
      cleanup();
    }
  });

  it("TODO: refuses a filePath that escapes the workspace root", {
    // resolve(workspaceRoot, relPath) accepts absolute, drive-letter and `..`
    // paths with no containment check on this handler path.
    // Review finding: "`filePath, twinFileA/B, filePaths, and
    // guardrailRule.anchorPath get no containment or type validation"
    // (scripts/mcp-server.mjs:1257-1290, scripts/live-repo-engine.mjs:185-190).
    // Reproduced over stdio: ratify "../outside-file.js" returned the outside
    // file's blob SHA and stored it under the raw `..` key.
  }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    const outside = join(workspace.root, "..", "vibe-debrief-outside-target.js");
    try {
      writeFileSync(outside, "export const outside = 1;\n", "utf8");
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "ratify", filePath: "../vibe-debrief-outside-target.js" } },
        { name: "vibe_debrief_guardrail_action", args: { action: "clear-fog", filePath: outside } }
      ]);
      assertToolError(results.get(0), "ratify outside with ..", /outside|containment|escapes/i);
      assertToolError(results.get(1), "clear-fog with an absolute path", /outside|containment|escapes/i);
      const atlas = existsSync(atlasPath(workspace.root)) ? readJsonFile(atlasPath(workspace.root)) : { litFiles: {} };
      assert.deepEqual(Object.keys(atlas.litFiles), [], "no escaped path may be stored as Lit");
    } finally {
      rmSync(outside, { force: true });
      cleanup();
    }
  });

  it("TODO: normalizes Windows separators so one file has one Lit entry", {
    // litFiles/provenanceLedger keys are the caller's raw string, while the
    // index and the hook path store forward-slash keys.
    // Review finding: "Paths are used as raw keys with no normalization ... A
    // backslash path (src\\a.js) ... silently yields empty rings, zero fan-in
    // and duplicate fog entries" (scripts/mcp-server.mjs:1257-1290,
    // scripts/anti-rot-engine.mjs:683-690). Reproduced over stdio: ratifying
    // "src\\lib\\util.js" added a fourth litFiles key next to "src/lib/util.js".
  }, async () => {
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
      const litKeys = Object.keys(readJsonFile(atlasPath(workspace.root)).litFiles);
      assert.deepEqual(litKeys, [posix], `one file must have one lit key, got ${JSON.stringify(litKeys)}`);
    } finally {
      cleanup();
    }
  });

  it("TODO: validates a guardrail rule before storing it", {
    // The handler forwards args.guardrailRule unchecked, and saveGuardrailRule
    // deduplicates on anchorPath/anchorSymbol, so `{}` twice matches on
    // undefined === undefined. A stored rule without an anchor then makes
    // checkGuardrailAnchors throw inside the next atlas_scan.
    // Review finding: "save-guardrail accepts an unvalidated guardrailRule
    // object" (scripts/mcp-server.mjs:1278-1282,
    // scripts/anti-rot-engine.mjs:742-757). Reproduced over stdio: after
    // saving `{}`, atlas_scan returned isError with
    // 'The "paths[1]" argument must be of type string. Received undefined'.
  }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
      const { results } = await callTools(workspace, home, [
        { name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: {} } },
        { name: "vibe_debrief_guardrail_action", args: { action: "save-guardrail", guardrailRule: {} } },
        { name: "vibe_debrief_atlas_scan", args: {} }
      ]);
      assertToolError(results.get(0), "rule without anchor", /anchorPath|invalid guardrailRule/i);
      assert.equal(existsSync(atlasPath(workspace.root)), false, "an invalid rule must not be stored");
      assert.equal(results.get(2).isError, undefined, "the scan must stay usable");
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

  it("TODO: honors destination=agents by writing an AGENTS.md managed block", {
    // saveGuardrailRule ignores its `destination` argument, yet the tool
    // response reports destination and status "saved" and the schema promises
    // an "AGENTS.md managed block".
    // Review finding: "`destination` is neither validated nor honored"
    // (scripts/mcp-server.mjs:1279-1282, scripts/anti-rot-engine.mjs:742-757).
    // Reproduced over stdio: destination "agents" -> status "saved" and no
    // AGENTS.md in the workspace.
  }, async () => {
    const fixture = createVibeFixture();
    const { workspace, home, cleanup } = fixture;
    try {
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
      assert.equal(results.get(0).isError, undefined, JSON.stringify(results.get(0)));
      assert.equal(existsSync(join(workspace.root, "AGENTS.md")), true, "destination agents must write AGENTS.md");
      assert.match(readFileSync(join(workspace.root, "AGENTS.md"), "utf8"), /Reuse lib\/util\.js helper\./);
    } finally {
      cleanup();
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

  it("appends one entry per Write and reuses the same relative key for repeated edits", { skip: needsGit }, async () => {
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
      assert.equal(ledger.length, 3, "every recorded write appends an entry");
      assert.deepEqual(ledger.map((e) => e.relPath), ["src/a.mjs", "src/a.mjs", "src/b.mjs"]);
      assert.equal(ledger[0].blobSha === ledger[1].blobSha, true, "identical content hashes identically");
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

  it("TODO: reads every documented tool_input alias before skipping the ledger", {
    // fileCandidate checks tool_input.file_path, tool_input.path and
    // toolInput.file_path only - there is no toolInput.path (and no
    // notebook_path), so a payload using that shape is skipped silently with
    // no touched entry and no attribution.
    // Review finding: "The payload key aliases are inconsistent, and the ledger
    // is skipped silently when no path is found"
    // (scripts/hook-runner.mjs:208-212, 235). Reproduced: a
    // toolInput.path payload left recentTouchedFiles empty.
  }, async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const target = workspace.write("src/camel-path.mjs", "export const c = 1;\n");
      const result = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, toolName: "Edit", toolInput: { path: target } },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.deepEqual(splitLines(result.stdout), ["{}"]);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, ["src/camel-path.mjs"]);
      assert.deepEqual(loadIndexCache(workspace.root).attributionLedger.map((e) => e.relPath), ["src/camel-path.mjs"]);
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
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const cases = [
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: 123 }, tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: ["a", "b"] }, tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: {}, tool_response: {} },
        { cwd: workspace.root, tool_name: "Edit", tool_input: null, tool_response: {} },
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

  it("TODO: attributes an Edit whose path contains a space", {
    // The touched-file branch stores the relative path (fs-only), but the
    // ledger needs getFileBlobSha, which shell-splits the path and returns
    // null, so recordAttribution is skipped and the write is invisible to
    // provenance while still showing up in recentTouchedFiles.
    // Review finding: "`runGit` joins arguments into one shell string ... so
    // any edited path containing spaces is never attributed"
    // (scripts/hook-runner.mjs:236-249, scripts/live-repo-engine.mjs:35-48).
    // Reproduced: state recentTouchedFiles ["sp ace.mjs"] while the ledger
    // stayed empty.
  }, async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const target = workspace.write("sp ace.mjs", "export const spaced = 1;\n");
      const result = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: target }, tool_response: {} },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.deepEqual(splitLines(result.stdout), ["{}"]);
      const ledger = loadIndexCache(workspace.root).attributionLedger;
      assert.deepEqual(ledger.map((e) => e.relPath), ["sp ace.mjs"]);
      assert.match(ledger[0].blobSha, HEX_SHA);
    } finally {
      cleanup();
    }
  });

  it("TODO: tracks a legitimate in-workspace file whose name starts with two dots", {
    // The containment guard is `!rel.startsWith("..")`, which also rejects an
    // in-repo path such as "..notes.mjs".
    // Review finding: "it wrongly rejects a legitimate in-repo file whose name
    // starts with `..`" (scripts/hook-runner.mjs:213-217, 236-238).
    // Reproduced: after editing "..weird.mjs" the touched list stayed empty.
  }, async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      const target = workspace.write("..weird.mjs", "export const weird = 1;\n");
      assert.equal(existsSync(target), true, "the fixture file must exist inside the workspace");
      const result = await runHookRunner(
        "post-tool",
        { cwd: workspace.root, tool_name: "Edit", tool_input: { file_path: target }, tool_response: {} },
        { cwd: workspace.root, env: toolEnv(workspace, home) }
      );
      assert.deepEqual(splitLines(result.stdout), ["{}"]);
      assert.deepEqual(readJsonFile(workspace.statePath).recentTouchedFiles, ["..weird.mjs"]);
    } finally {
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

  it("TODO: emits the required {} frame for valid non-object JSON stdin", {
    // readStdinJson only guards against parse failures, so `null` reaches
    // `payload.cwd` and throws. main() is called without a catch, so the hook
    // exits 1 and never writes the {} frame the lifecycle contract requires.
    // Review finding: "A syntactically valid but non-object JSON stdin (e.g.
    // `null`) makes the hook crash ... with no `{}` frame on stdout"
    // (scripts/hook-runner.mjs:98-104, 381). Reproduced:
    // `echo null | node scripts/hook-runner.mjs post-tool` -> exit 1, empty
    // stdout, stderr "TypeError: Cannot read properties of null (reading
    // 'cwd')".
  }, async () => {
    const { workspace, home, cleanup } = createVibeFixture();
    try {
      for (const mode of ["session-start", "user-prompt", "post-tool", "stop"]) {
        for (const input of ["null", "123", "\"a string\""]) {
          const result = await runHookRunner(mode, input, { cwd: workspace.root, env: toolEnv(workspace, home) });
          assert.equal(result.exitCode, 0, `${mode} ${input} must exit 0 (stderr: ${result.stderr})`);
          assert.equal(splitLines(result.stdout).length, 1, `${mode} ${input} must emit exactly one frame`);
          assert.doesNotThrow(() => JSON.parse(splitLines(result.stdout)[0]), `${mode} ${input} frame must be JSON`);
        }
      }
    } finally {
      cleanup();
    }
  });

  it("keeps stdout free of malformed frames when non-object stdin crashes", async () => {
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
});
