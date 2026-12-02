import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import vm from "node:vm";

import {
  BMAD_SCRIPT_REGISTRY,
  probeUvAvailability,
  resetUvProbeCache,
  runBmadScriptAction,
  scanBmadWorkspace,
  setActiveInitiative
} from "../scripts/bmad-engine.mjs";
import {
  PANEL_HTML_PATH,
  assertStrictJsonRpcStdout,
  createTempWorkspaceTracker,
  extractInlineScript,
  runMcpServer,
  seedV7SkillRoots
} from "./helpers.mjs";

const workspaces = createTempWorkspaceTracker(afterEach);
const PANEL_HTML = readFileSync(PANEL_HTML_PATH, "utf8");

function seedV7BridgeWorkspace(ws, { withV6Leftover = false } = {}) {
  ws.write("_bmad/config.toml", '[core]\nproject_name = "BridgeDemo"\noutput_folder = "{project-root}/_bmad-output"\n');
  ws.write("_bmad/custom/config.user.toml", '[core]\nactive_initiative = "initiative-alpha"\n');
  seedV7SkillRoots(ws, {
    withSymlink: false,
    skills: ["bmad", "bmad-build", "bmad-agent-po", "bmad-code-review", "bmad-walkthrough", "bmad-retrospective"]
  });
  ws.write(
    "_bmad-output/initiative-alpha/initiative-alpha.md",
    "---\ntitle: Initiative Alpha\nstatus: in-progress\n---\n"
  );
  ws.write(
    "_bmad-output/initiative-alpha/tickets/tickets.toml",
    '[[epic]]\nid = 1\nslug = "epic-core"\ntitle = "Core Epic"\n'
  );
  ws.write(
    "_bmad-output/initiative-alpha/tickets/epic-core/epic-core.md",
    "---\ntype: epic\ntitle: Core Epic\nstatus: in-progress\n---\n"
  );
  ws.write(
    "_bmad-output/initiative-alpha/tickets/epic-core/tickets/tickets.toml",
    '[[entry]]\nid = 1\ntitle = "Story One"\ndescription = "Test"\n'
  );
  ws.write(
    "_bmad-output/initiative-alpha/tickets/epic-core/tickets/plan-1-story-one.md",
    '---\nticket: 1\ntitle: "Story One"\nstatus: built\n---\n'
  );
  if (withV6Leftover) {
    ws.write("_bmad/bmm/config.yaml", "project_name: Legacy\n");
  }
}

function createFakeUvBin(ws, { exitCode = 0, stdoutText = "fake-uv-ok", sleepSec = 0, markerFile = "uv-spawned.txt", repeatLines = 0 } = {}) {
  if (process.platform === "win32") return null;
  const binDir = ws.path("fake-bin");
  const uvPath = ws.path("fake-bin/uv");
  const marker = ws.path(markerFile);
  const body = [
    "#!/usr/bin/env node",
    'const fs = require("node:fs");',
    `fs.appendFileSync(${JSON.stringify(marker)}, JSON.stringify(process.argv.slice(2)) + "\\n");`,
    sleepSec > 0 ? `setTimeout(() => { console.log(${JSON.stringify(stdoutText)}); process.exit(${exitCode}); }, ${Math.round(sleepSec * 1000)});` : "",
    sleepSec <= 0 && repeatLines > 0
      ? `for (let i = 0; i < ${repeatLines}; i++) process.stdout.write(${JSON.stringify(stdoutText)} + "\\n"); process.exit(${exitCode});`
      : "",
    sleepSec <= 0 && repeatLines === 0
      ? `process.stdout.write(${JSON.stringify(stdoutText)} + "\\n"); process.exit(${exitCode});`
      : ""
  ]
    .filter(Boolean)
    .join("\n");
  ws.write("fake-bin/uv", body);
  chmodSync(uvPath, 0o755);
  return { binDir, marker };
}

function createPanelScriptBridgeHarness() {
  const elements = new Map();
  const windowListeners = new Map();
  const documentListeners = new Map();
  const toolCalls = [];
  const pendingCalls = [];
  let activeElement = null;

  function makeEl(id, tagName = "DIV") {
    if (elements.has(id)) return elements.get(id);
    const listeners = new Map();
    const classSet = new Set();
    const attrs = new Map();
    let html = "";
    let text = "";
    const el = {
      id,
      tagName: tagName.toUpperCase(),
      nodeType: 1,
      isConnected: true,
      disabled: false,
      value: "",
      checked: false,
      style: { display: "" },
      children: [],
      parentElement: null,
      classList: {
        add: (...c) => c.forEach((x) => classSet.add(x)),
        remove: (...c) => c.forEach((x) => classSet.delete(x)),
        toggle: (c, force) => (force === undefined ? (classSet.has(c) ? classSet.delete(c) : classSet.add(c)) : force ? classSet.add(c) : classSet.delete(c)),
        contains: (c) => classSet.has(c)
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === "disabled") el.disabled = true;
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      hasAttribute(k) {
        return attrs.has(k) || (k === "disabled" && el.disabled);
      },
      removeAttribute(k) {
        attrs.delete(k);
        if (k === "disabled") el.disabled = false;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatchEvent(ev = {}) {
        const event = { target: el, currentTarget: el, preventDefault() {}, stopPropagation() {}, ...ev };
        for (const fn of listeners.get(event.type) || []) fn(event);
      },
      focus() {
        activeElement = el;
      },
      blur() {
        if (activeElement === el) activeElement = null;
      },
      closest() {
        return null;
      },
      querySelector(sel) {
        return el.querySelectorAll(sel)[0] || null;
      },
      querySelectorAll(sel) {
        const res = [];
        for (const node of elements.values()) {
          if (sel === "[data-v7-script]" && node.hasAttribute("data-v7-script")) res.push(node);
          else if (sel.includes("button:not([disabled])") && node.tagName === "BUTTON" && !node.disabled && node.id?.startsWith("overlay")) {
            res.push(node);
          }
        }
        return res;
      },
      get innerHTML() {
        return html;
      },
      set innerHTML(val) {
        html = String(val || "");
        // Parse nested interactive elements with id="..." so tests can click & inspect them cleanly.
        for (const [eid, node] of [...elements.entries()]) {
          if (node.parentElement === el) {
            node.isConnected = false;
            elements.delete(eid);
          }
        }
        const tagRe = /<(button|input|select|textarea|div|span|pre)\b([^>]*)>/gi;
        for (const m of html.matchAll(tagRe)) {
          const tag = m[1].toUpperCase();
          const attrStr = m[2] || "";
          const idMatch = attrStr.match(/\bid="([^"]+)"/i);
          if (!idMatch) continue;
          const child = makeEl(idMatch[1], tag);
          child.isConnected = true;
          child.parentElement = el;
          child.disabled = /\bdisabled\b/i.test(attrStr);
          for (const am of attrStr.matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
            if (am[1] !== "id") child.setAttribute(am[1], am[2]);
          }
          const closeRe = new RegExp(`<${m[1]}\\b[^>]*id="${idMatch[1]}"[^>]*>([\\s\\S]*?)<\\/${m[1]}>`, "i");
          const innerM = html.match(closeRe);
          if (innerM) child.textContent = innerM[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        }
      },
      get textContent() {
        return text;
      },
      set textContent(val) {
        text = String(val ?? "");
      }
    };
    elements.set(id, el);
    return el;
  }

  for (const m of PANEL_HTML.matchAll(/<([a-z0-9-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/gi)) {
    const el = makeEl(m[3], m[1]);
    if (/\bstyle="[^"]*display:\s*none/i.test(m[2])) el.style.display = "none";
    for (const am of m[2].matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
      if (am[1] !== "id" && am[1] !== "style") el.setAttribute(am[1], am[2]);
    }
  }

  const documentObj = {
    hidden: false,
    visibilityState: "visible",
    get activeElement() {
      return activeElement;
    },
    getElementById: (id) => elements.get(id) || null,
    querySelector: (sel) => {
      const idM = sel.match(/^#([a-z0-9_-]+)$/i);
      if (idM) return elements.get(idM[1]) || null;
      return elements.get("tab-project")?.querySelector(sel) || null;
    },
    querySelectorAll: (sel) => {
      const out = [];
      for (const el of elements.values()) {
        if (sel === "[data-v7-script]" && el.hasAttribute("data-v7-script")) out.push(el);
        else if (sel === ".tab-btn" && el.hasAttribute("data-tab")) out.push(el);
      }
      return out;
    },
    addEventListener(type, fn) {
      if (!documentListeners.has(type)) documentListeners.set(type, []);
      documentListeners.get(type).push(fn);
    }
  };

  const sandbox = {
    window: null,
    document: documentObj,
    navigator: { clipboard: { writeText: async () => {} } },
    parent: {
      postMessage(msg) {
        if (msg?.method === "ui/initialize") {
          Promise.resolve().then(() => {
            for (const fn of windowListeners.get("message") || []) {
              fn({ source: sandbox.parent, origin: "null", data: { jsonrpc: "2.0", id: msg.id, result: { hostContext: {} } } });
            }
          });
          return;
        }
        if (msg?.method === "tools/call") {
          const name = msg.params?.name;
          if (name === "bmad_get_state") {
            Promise.resolve().then(() => {
              for (const fn of windowListeners.get("message") || []) {
                fn({ source: sandbox.parent, origin: "null", data: { jsonrpc: "2.0", id: msg.id, result: { structuredContent: null } } });
              }
            });
            return;
          }
          const rec = { id: msg.id, name, args: msg.params?.arguments || {} };
          toolCalls.push(rec);
          let resolveFn;
          const promise = new Promise((r) => {
            resolveFn = r;
          });
          pendingCalls.push({ ...rec, resolve: resolveFn });
          promise.then((result) => {
            for (const fn of windowListeners.get("message") || []) {
              fn({ source: sandbox.parent, origin: "null", data: { jsonrpc: "2.0", id: msg.id, result } });
            }
          });
        }
      }
    },
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Promise,
    Error,
    RegExp
  };
  sandbox.window = sandbox;
  vm.runInNewContext(extractInlineScript(PANEL_HTML), sandbox);

  function respondToNextToolCall(result) {
    const next = pendingCalls.shift();
    assert.ok(next, "Expected a pending tools/call RPC");
    next.resolve(result);
    return next;
  }

  function dispatchEscape() {
    for (const fn of documentListeners.get("keydown") || []) {
      fn({ key: "Escape", preventDefault() {}, stopPropagation() {} });
    }
  }

  return {
    hooks: sandbox.__bmadTestHooks,
    elements,
    toolCalls,
    pendingCalls,
    respondToNextToolCall,
    dispatchEscape,
    getActiveElement: () => activeElement
  };
}

describe("Story 4.1: Guarded BMAD script bridge, no-uv fallback, MCP tool & panel script-confirm", () => {
  it("aligns BMAD_SCRIPT_REGISTRY with real v7 CLI contracts and allows clearing activeInitiative", () => {
    assert.equal(BMAD_SCRIPT_REGISTRY["tickets-status"].tier, 1);
    assert.deepEqual(BMAD_SCRIPT_REGISTRY["tickets-status"].args, ["status"]);
    assert.equal(BMAD_SCRIPT_REGISTRY["setup-status"].tier, 1);
    assert.deepEqual(BMAD_SCRIPT_REGISTRY["setup-status"].args, ["--status"]);
    assert.equal(BMAD_SCRIPT_REGISTRY["migrate-check"].tier, 1);
    assert.equal(BMAD_SCRIPT_REGISTRY["setup-refresh"].tier, 2);
    assert.deepEqual(BMAD_SCRIPT_REGISTRY["setup-refresh"].args, []);
    assert.equal(BMAD_SCRIPT_REGISTRY["migrate-clean"].tier, 2);
    assert.deepEqual(BMAD_SCRIPT_REGISTRY["migrate-clean"].args, ["--clean"]);
    assert.equal(BMAD_SCRIPT_REGISTRY["tickets-mirror"].externalSync, true);
    assert.equal(BMAD_SCRIPT_REGISTRY["tickets-pull"].externalSync, true);

    const ws = workspaces.create();
    seedV7BridgeWorkspace(ws);
    const cleared = setActiveInitiative(ws.root, "");
    assert.equal(cleared.ok, true);
    assert.equal(cleared.activeInitiative, "");
    assert.ok(!ws.read("_bmad/custom/config.user.toml").includes("active_initiative"));
  });

  it("returns rich ScriptPreview with zero writes/spawns and enforces Tier-2 confirmationToken server-side", async () => {
    const ws = workspaces.create();
    seedV7BridgeWorkspace(ws, { withV6Leftover: true });
    ws.write(".zcode/skills/bmad/scripts/setup.py", "print('setup')\n");
    ws.write(".zcode/skills/bmad/scripts/migrate_v6.py", "print('migrate')\n");
    ws.write("_bmad/method/scripts/tickets.py", "print('tickets')\n");

    const previewSetup = await runBmadScriptAction(ws.root, { action: "setup-refresh", mode: "preview" });
    assert.equal(previewSetup.ok, true);
    assert.equal(previewSetup.status, "preview");
    assert.equal(previewSetup.tier, 2);
    assert.match(previewSetup.commandDisplay, /^uv run --no-cache /);
    assert.match(previewSetup.commandDisplay, /--skill/);
    assert.ok(!previewSetup.commandDisplay.includes("--refresh"), "setup.py has no --refresh flag");
    assert.ok(previewSetup.targetPaths.length > 0);
    assert.ok(previewSetup.sideEffects.length > 0);
    assert.equal(previewSetup.backupGuaranteed, true);
    assert.ok(previewSetup.confirmationToken);
    assert.equal(existsSync(ws.path("_bmad/config.toml.bak")), false, "preview must not create .bak files");

    for (const tier2Id of ["setup-refresh", "migrate-clean", "tickets-mark", "tickets-pull", "tickets-mirror", "tickets-move"]) {
      const noConfirm = await runBmadScriptAction(ws.root, { action: tier2Id, mode: "execute" });
      assert.equal(noConfirm.status, "confirmation-required", `${tier2Id} rejects unconfirmed execute`);
      const wrongToken = await runBmadScriptAction(ws.root, {
        action: tier2Id,
        confirmed: true,
        confirmationToken: "0000"
      });
      assert.equal(wrongToken.status, "confirmation-required", `${tier2Id} rejects wrong token`);
    }
  });

  it("never spawns any process when uv is missing (BMAD_COMPANION_DISABLE_UV=1 and empty PATH)", async () => {
    const ws = workspaces.create();
    seedV7BridgeWorkspace(ws);
    ws.write(".zcode/skills/bmad/scripts/setup.py", "print('setup')\n");
    ws.write("_bmad/method/scripts/tickets.py", "print('tickets')\n");

    const fake = createFakeUvBin(ws, { markerFile: "should-not-exist.txt" });
    const oldDisable = process.env.BMAD_COMPANION_DISABLE_UV;
    const oldPath = process.env.PATH;

    try {
      // 1. BMAD_COMPANION_DISABLE_UV=1 even with fake uv on PATH -> zero spawns
      if (fake) process.env.PATH = `${fake.binDir}${delimiter}${oldPath || ""}`;
      process.env.BMAD_COMPANION_DISABLE_UV = "1";
      resetUvProbeCache();

      const preview = await runBmadScriptAction(ws.root, { action: "setup-refresh", mode: "preview" });
      assert.equal(preview.uvAvailable, false);
      assert.match(preview.fallbackMessage, /uv is required/i);

      const tier1Res = await runBmadScriptAction(ws.root, { action: "tickets-status" });
      assert.equal(tier1Res.ok, false);
      assert.equal(tier1Res.status, "unavailable-uv");
      assert.match(tier1Res.fallbackMessage, /uv is required/i);

      const tier2Res = await runBmadScriptAction(ws.root, {
        action: "setup-refresh",
        confirmed: true,
        confirmationToken: preview.confirmationToken
      });
      assert.equal(tier2Res.ok, false);
      assert.equal(tier2Res.status, "unavailable-uv");
      if (fake) assert.equal(existsSync(fake.marker), false, "zero uv processes spawned when disabled");

      // 2. Empty PATH without BMAD_COMPANION_DISABLE_UV -> zero spawns
      delete process.env.BMAD_COMPANION_DISABLE_UV;
      process.env.PATH = "";
      resetUvProbeCache();
      assert.equal(await probeUvAvailability(), false);
      const tier1NoPath = await runBmadScriptAction(ws.root, { action: "tickets-status" });
      assert.equal(tier1NoPath.status, "unavailable-uv");
    } finally {
      if (oldDisable === undefined) delete process.env.BMAD_COMPANION_DISABLE_UV;
      else process.env.BMAD_COMPANION_DISABLE_UV = oldDisable;
      process.env.PATH = oldPath;
      resetUvProbeCache();
    }
  });

  it("executes Tier-1 under bounded timeout, truncates oversized output, and snapshots .bak on confirmed Tier-2", async (t) => {
    const ws = workspaces.create();
    seedV7BridgeWorkspace(ws);
    const oldPath = process.env.PATH;
    const hasRealUv = await probeUvAvailability({ force: true });
    if (process.platform === "win32" && !hasRealUv) {
      t.skip("No uv binary on win32 PATH for subprocess spawn verification");
      return;
    }

    // Write tiny stdlib-only Python scripts (zero network downloads when uv runs them)
    ws.write(
      "_bmad/method/scripts/tickets.py",
      [
        "#!/usr/bin/env python3",
        "# /// script",
        '# requires-python = ">=3.11"',
        "# ///",
        "import sys, time, json",
        'if "sleep" in sys.argv:',
        "    time.sleep(3)",
        'elif "big" in sys.argv:',
        '    print("X" * 80000)',
        "else:",
        '    print(json.dumps({"ok": True, "argv": sys.argv[1:]}))'
      ].join("\n") + "\n"
    );
    ws.write(
      ".zcode/skills/bmad/scripts/setup.py",
      [
        "#!/usr/bin/env python3",
        "# /// script",
        '# requires-python = ">=3.11"',
        "# ///",
        "import sys, json",
        'print(json.dumps({"setup": "ok", "argv": sys.argv[1:]}))'
      ].join("\n") + "\n"
    );

    const fake = !hasRealUv ? createFakeUvBin(ws, { stdoutText: '{"ok":true}' }) : null;
    if (fake) process.env.PATH = `${fake.binDir}${delimiter}${oldPath || ""}`;
    resetUvProbeCache();

    try {
      const okSetupStatus = await runBmadScriptAction(ws.root, { action: "setup-status" });
      assert.equal(okSetupStatus.ok, true);
      assert.equal(okSetupStatus.status, "ok");
      assert.match(okSetupStatus.stdout, /--status/);

      if (hasRealUv) {
        const timedOut = await runBmadScriptAction(ws.root, {
          action: "tickets-status",
          args: ["sleep"],
          timeoutMs: 120
        });
        assert.equal(timedOut.ok, false);
        assert.equal(timedOut.status, "timeout");
        assert.equal(timedOut.timedOut, true);
      }

      const setupPreview = await runBmadScriptAction(ws.root, { action: "setup-refresh", mode: "preview" });
      const setupExec = await runBmadScriptAction(ws.root, {
        action: "setup-refresh",
        confirmed: true,
        confirmationToken: setupPreview.confirmationToken,
        backup: true
      });
      assert.equal(setupExec.ok, true);
      assert.equal(existsSync(ws.path("_bmad/config.toml.bak")), true, "setup-refresh creates _bmad/config.toml.bak");

      const markPreview = await runBmadScriptAction(ws.root, {
        action: "tickets-mark",
        args: hasRealUv ? ["big"] : ["1", "done"],
        mode: "preview"
      });
      const markExec = await runBmadScriptAction(ws.root, {
        action: "tickets-mark",
        args: hasRealUv ? ["big"] : ["1", "done"],
        confirmed: true,
        confirmationToken: markPreview.confirmationToken,
        backup: true
      });
      assert.equal(markExec.ok, true);
      if (hasRealUv) {
        assert.match(markExec.stdout, /output truncated at 64KB/);
      }
      assert.equal(
        existsSync(ws.path("_bmad-output/initiative-alpha/tickets/epic-core/tickets/plan-1-story-one.md.bak")),
        true,
        "tickets-mark creates plan-*.md.bak"
      );
    } finally {
      process.env.PATH = oldPath;
      resetUvProbeCache();
    }
  });

  it("runs real repo tickets.py status when uv is on PATH", async (t) => {
    const hasRealUv = await probeUvAvailability({ force: true });
    if (!hasRealUv) {
      t.skip("uv not installed in environment");
      return;
    }
    const repoRoot = join(process.cwd());
    const ticketRes = await runBmadScriptAction(repoRoot, { action: "tickets-status" });
    assert.equal(ticketRes.ok, true, `tickets-status failed: ${ticketRes.error || ticketRes.stderr}`);
    const parsedTickets = JSON.parse(ticketRes.stdout);
    assert.equal(typeof parsedTickets, "object");
  });

  it("exposes additive bmad_v7_action MCP tool over stdio while keeping all 9 baseline tools unchanged", async () => {
    const ws = workspaces.create();
    seedV7BridgeWorkspace(ws);
    ws.write("_bmad-output/initiative-beta/initiative-beta.md", "---\ntitle: Beta\nstatus: in-progress\n---\n");
    ws.write(".zcode/skills/bmad/scripts/setup.py", "print('ok')\n");

    const res = await runMcpServer({
      workspaceRoot: ws.root,
      env: { BMAD_COMPANION_DISABLE_UV: "1" },
      requests: [
        { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "bmad_v7_action", arguments: { action: "switch-initiative", initiative: "initiative-beta" } }
        },
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "bmad_v7_action", arguments: { action: "preview-script", actionId: "setup-refresh" } }
        },
        {
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "bmad_v7_action", arguments: { action: "run-script", actionId: "setup-refresh" } }
        },
        {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: "bmad_v7_action", arguments: { action: "run-script", actionId: "tickets-status" } }
        }
      ]
    });
    assertStrictJsonRpcStdout(res);
    const tools = res.responses[0].result.tools;
    const names = tools.map((t) => t.name);
    for (const expected of [
      "bmad_open_companion",
      "bmad_get_state",
      "bmad_update_advisor",
      "bmad_prepare_new_session",
      "bmad_reconcile_trackers",
      "bmad_recommend_next",
      "bmad_inspect_artifact",
      "bmad_open_artifact_file",
      "bmad_queue_manage",
      "bmad_v7_action"
    ]) {
      assert.ok(names.includes(expected), `tools/list must include ${expected}`);
    }

    const switchContent = res.responses[1].result.structuredContent;
    assert.equal(switchContent.v7Context.activeInitiative, "initiative-beta");
    assert.equal(switchContent.v7ActionResult.status, "ok");

    const previewContent = res.responses[2].result.structuredContent;
    assert.equal(previewContent.v7ActionResult.status, "preview");
    assert.equal(previewContent.v7ActionResult.uvAvailable, false);
    assert.ok(previewContent.v7ActionResult.confirmationToken);

    const unconfirmedContent = res.responses[3].result.structuredContent;
    assert.equal(unconfirmedContent.v7ActionResult.status, "confirmation-required");

    const tier1NoUvContent = res.responses[4].result.structuredContent;
    assert.equal(tier1NoUvContent.v7ActionResult.status, "unavailable-uv");
  });

  it("panel hides #v7ContextCard in pure v6, runs Tier-1 safely with XSS escaping, and guards Tier-2 script-confirm overlay across Escape/Cancel/tab-switch/5s-poll/no-uv", async () => {
    const harness = createPanelScriptBridgeHarness();
    const { hooks, elements, toolCalls } = harness;

    // 1. Pure v6-legacy parity: #v7ContextCard stays hidden and Project script buttons stay neutral .btn
    const v6State = {
      projectName: "LegacyV6",
      techStack: "Node",
      metrics: { totalEpics: 1, totalStories: 1, smartDoneStories: 0, declaredDoneStories: 0, smartOverallPct: 0, declaredOverallPct: 0 },
      epics: [],
      phases: [],
      artifacts: [],
      recommendations: [],
      smartInsights: [],
      availableModels: [],
      taskQueue: { status: "idle", counts: { total: 0, running: 0, queued: 0, done: 0, failed: 0 }, items: [] },
      v7Context: { workspaceMode: "v6-legacy", migrationCandidate: false, uvAvailable: false, staleScripts: [], unansweredQuestions: [] }
    };
    hooks.renderWorkspaceState(v6State);
    assert.equal(elements.get("v7ContextCard").style.display, "none", "#v7ContextCard stays hidden in pure v6");
    for (const id of ["btnV7TicketStatus", "btnV7SetupStatus", "btnV7MigrateCheck", "btnV7SetupRefresh", "btnV7MigrateClean", "btnV7TicketsMirror"]) {
      const btn = elements.get(id);
      assert.ok(btn, `${id} exists`);
      assert.equal(btn.classList.contains("btn-primary"), false, `${id} must never use btn-primary`);
    }

    // 2. v7-stale workspace renders #v7ContextCard + Tier-1 auto-run with XSS escaping
    const v7State = {
      ...v6State,
      projectName: "V7App",
      v7Context: {
        workspaceMode: "v7-stale",
        activeInitiative: "initiative-alpha",
        staleScripts: ["setup_check.py"],
        unansweredQuestions: [],
        migrationCandidate: false,
        uvAvailable: true
      }
    };
    hooks.renderWorkspaceState(v7State);
    assert.equal(elements.get("v7ContextCard").style.display, "block");
    assert.match(elements.get("v7NoticeBox").textContent, /1 _bmad\/ script/);

    const btnTicketStatus = elements.get("btnV7TicketStatus");
    btnTicketStatus.focus();
    const tier1Promise = hooks.triggerV7ScriptAction("tickets-status", { tier: 1, triggerEl: btnTicketStatus });
    assert.equal(toolCalls.at(-1).name, "bmad_v7_action");
    assert.equal(JSON.stringify(toolCalls.at(-1).args), JSON.stringify({ action: "run-script", actionId: "tickets-status", args: [] }));
    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7ActionResult: {
          ok: true,
          status: "ok",
          actionId: "tickets-status",
          stdout: 'Ticket <img src=x onerror=alert(1)> OK'
        }
      }
    });
    await tier1Promise;
    const outState = hooks.getV7Tier1OutputState();
    assert.equal(outState.visible, true);
    assert.match(outState.text, /<img src=x onerror=alert\(1\)>/);

    // Dismiss restores focus
    elements.get("btnDismissV7Tier1Output").dispatchEvent({ type: "click" });
    assert.equal(hooks.getV7Tier1OutputState().visible, false);
    assert.equal(harness.getActiveElement(), btnTicketStatus);

    // 3. Tier-2 preview opens #overlayLayer (script-confirm), stashes 5s poll, and Escape mid-preview discards token with 0 run-script calls
    const btnRefresh = elements.get("btnV7SetupRefresh");
    btnRefresh.focus();
    const callsBeforePreview = toolCalls.length;
    const previewPromise = hooks.triggerV7ScriptAction("setup-refresh", { tier: 2, triggerEl: btnRefresh });
    assert.equal(hooks.isOverlayOpen(), true);
    assert.equal(hooks.isUserInteractingWithForm(), true);
    assert.equal(elements.get("overlayLayer").getAttribute("aria-hidden"), "false");
    assert.equal(toolCalls[callsBeforePreview].args.action, "preview-script");

    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7ActionResult: {
          ok: true,
          status: "preview",
          actionId: "setup-refresh",
          tier: 2,
          title: "Refresh BMAD Setup",
          summary: "Updates _bmad/ scripts.",
          commandDisplay: "uv run --no-cache .zcode/skills/bmad/scripts/setup.py --project-root . --skill .zcode/skills/bmad",
          cwd: "/repo",
          targetPaths: ["_bmad/config.toml", "_bmad/scripts/"],
          sideEffects: ["Writes updated scripts"],
          uvAvailable: true,
          confirmationToken: "tok-abc-123"
        }
      }
    });
    await previewPromise;

    assert.match(elements.get("overlayBody").innerHTML, /uv run --no-cache/);
    assert.ok(elements.get("overlay-btn-script-confirm"));

    // Background poll while script-confirm is open must stash and keep overlay open
    hooks.reconcileActiveOverlay({ ...v7State, projectName: "UpdatedDuringPoll" });
    assert.equal(hooks.isOverlayOpen(), true, "reconcileActiveOverlay keeps script-confirm open");

    // Dismiss via Escape -> 0 run-script calls, focus restored
    const callsAfterPreview = toolCalls.length;
    harness.dispatchEscape();
    assert.equal(hooks.isOverlayOpen(), false);
    assert.equal(toolCalls.length, callsAfterPreview, "Escape mid-preview must not call run-script");
    assert.equal(harness.getActiveElement(), btnRefresh, "Focus returns to trigger button on Escape");

    // 4. Switch tab mid-preview cancels cleanly
    const previewPromise2 = hooks.triggerV7ScriptAction("migrate-clean", { tier: 2, triggerEl: elements.get("btnV7MigrateClean") });
    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7ActionResult: {
          ok: true,
          status: "preview",
          actionId: "migrate-clean",
          tier: 2,
          title: "Clean & Migrate v6",
          commandDisplay: "uv run --no-cache .zcode/skills/bmad/scripts/migrate_v6.py --clean",
          uvAvailable: true,
          confirmationToken: "tok-mig-456"
        }
      }
    });
    await previewPromise2;
    hooks.switchTab("work");
    assert.equal(hooks.isOverlayOpen(), false, "switchTab closes script-confirm overlay without running");

    // 5. Confirm & Run executes with confirmationToken and ignores double-clicks while running
    const previewPromise3 = hooks.triggerV7ScriptAction("setup-refresh", { tier: 2, triggerEl: btnRefresh });
    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7ActionResult: {
          ok: true,
          status: "preview",
          actionId: "setup-refresh",
          tier: 2,
          title: "Refresh BMAD Setup",
          commandDisplay: "uv run --no-cache setup.py",
          uvAvailable: true,
          confirmationToken: "tok-confirm-789"
        }
      }
    });
    await previewPromise3;
    const confirmBtn = elements.get("overlay-btn-script-confirm");
    confirmBtn.dispatchEvent({ type: "click" });
    // Second click while running must be ignored
    elements.get("overlay-btn-script-confirm")?.dispatchEvent({ type: "click" });
    const runCalls = toolCalls.filter((c) => c.args.action === "run-script" && c.args.actionId === "setup-refresh");
    assert.equal(runCalls.length, 1, "double-click while running must dispatch only 1 run-script");
    assert.equal(runCalls[0].args.confirmed, true);
    assert.equal(runCalls[0].args.confirmationToken, "tok-confirm-789");

    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7Context: { ...v7State.v7Context, workspaceMode: "v7-configured", staleScripts: [] },
        v7ActionResult: { ok: true, status: "ok", actionId: "setup-refresh", stdout: "" }
      }
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(hooks.isOverlayOpen(), false, "overlay closes after silent success");
    assert.equal(elements.get("v7ModePill").textContent, "v7");

    // 6. Missing uv in Tier-2 preview shows fallback and omits Confirm button
    const noUvPreviewPromise = hooks.triggerV7ScriptAction("setup-refresh", { tier: 2, triggerEl: btnRefresh });
    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7ActionResult: {
          ok: true,
          status: "preview",
          actionId: "setup-refresh",
          tier: 2,
          title: "Refresh BMAD Setup",
          uvAvailable: false,
          fallbackMessage: "uv is required to run BMAD v7 Python scripts.",
          confirmationToken: "tok-ignored"
        }
      }
    });
    await noUvPreviewPromise;
    assert.ok(elements.get("overlay-uv-notice"), "unavailable-uv notice rendered");
    assert.equal(elements.get("overlay-btn-script-confirm"), undefined, "Confirm button omitted when uv is missing");
    assert.ok(elements.get("overlay-btn-copy-uv"), "Copy Install URL button rendered");
    hooks.closeOverlay();

    // 7. Cancel button & X close mid-preview discard token with 0 run-script calls and restore focus
    const btnMigrate = elements.get("btnV7MigrateClean");
    btnMigrate.focus();
    const cancelPreviewPromise = hooks.triggerV7ScriptAction("migrate-clean", { tier: 2, triggerEl: btnMigrate });
    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7ActionResult: {
          ok: true,
          status: "preview",
          actionId: "migrate-clean",
          tier: 2,
          title: "Clean & Migrate v6",
          commandDisplay: "uv run --no-cache migrate_v6.py --clean <img src=x onerror=alert(1)>",
          targetPaths: ["_bmad/<img src=x onerror=alert(1)>"],
          sideEffects: ["Backup <script>alert(1)</script>"],
          uvAvailable: true,
          confirmationToken: "tok-cancel-1"
        }
      }
    });
    await cancelPreviewPromise;
    assert.ok(!elements.get("overlayBody").innerHTML.includes("<img "), "XSS in preview metadata must be escaped");
    assert.ok(!elements.get("overlayBody").innerHTML.includes("<script>"), "XSS in sideEffects must be escaped");
    const callsBeforeCancelBtn = toolCalls.length;
    elements.get("overlay-btn-script-cancel").dispatchEvent({ type: "click" });
    assert.equal(hooks.isOverlayOpen(), false);
    assert.equal(toolCalls.length, callsBeforeCancelBtn, "Cancel button must not call run-script");
    assert.equal(harness.getActiveElement(), btnMigrate, "Cancel restores focus to trigger button");

    // 8. Tier-2 Confirm & Run with non-empty stdout -> done phase, stale pendingWorkspaceState cleared, XSS escaped
    const donePreviewPromise = hooks.triggerV7ScriptAction("setup-refresh", { tier: 2, triggerEl: btnRefresh });
    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7ActionResult: {
          ok: true,
          status: "preview",
          actionId: "setup-refresh",
          tier: 2,
          title: "Refresh BMAD Setup",
          commandDisplay: "uv run --no-cache setup.py",
          uvAvailable: true,
          confirmationToken: "tok-done-2"
        }
      }
    });
    await donePreviewPromise;
    // Simulate a stale background poll stashed while preview was open
    hooks.setPendingWorkspaceState({ ...v7State, projectName: "StalePreMutationPoll" });
    elements.get("overlay-btn-script-confirm").dispatchEvent({ type: "click" });
    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        projectName: "FreshPostMutation",
        v7Context: { ...v7State.v7Context, workspaceMode: "v7-configured", staleScripts: [] },
        v7ActionResult: { ok: true, status: "ok", actionId: "setup-refresh", stdout: 'Done <img src=x onerror=alert(2)>' }
      }
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(hooks.isOverlayOpen(), true, "non-empty stdout keeps overlay open in done phase");
    assert.ok(elements.get("overlay-btn-script-done"), "Done button rendered");
    assert.ok(!elements.get("overlayBody").innerHTML.includes("<img "), "Tier-2 stdout XSS must be escaped");
    elements.get("overlay-btn-script-done").dispatchEvent({ type: "click" });
    assert.equal(hooks.isOverlayOpen(), false);
    assert.equal(elements.get("projectTitle").textContent, "FreshPostMutation · BMAD Companion v0.6.0", "stale poll must not clobber fresh mutation scan");

    // 9. Tier-2 Confirm & Run failure keeps overlay open with role=alert error box
    const errPreviewPromise = hooks.triggerV7ScriptAction("setup-refresh", { tier: 2, triggerEl: btnRefresh });
    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7ActionResult: {
          ok: true,
          status: "preview",
          actionId: "setup-refresh",
          tier: 2,
          title: "Refresh BMAD Setup",
          commandDisplay: "uv run --no-cache setup.py",
          uvAvailable: true,
          confirmationToken: "tok-err-3"
        }
      }
    });
    await errPreviewPromise;
    elements.get("overlay-btn-script-confirm").dispatchEvent({ type: "click" });
    harness.respondToNextToolCall({
      structuredContent: {
        ...v7State,
        v7ActionResult: { ok: false, status: "failed", actionId: "setup-refresh", error: "Permission denied <script>", stderr: "boom" }
      }
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(hooks.isOverlayOpen(), true, "failed Tier-2 execution keeps overlay open");
    const errBox = elements.get("overlay-script-error");
    assert.ok(errBox, "role=alert error box rendered");
    assert.equal(errBox.getAttribute("role"), "alert");
    assert.ok(!elements.get("overlayBody").innerHTML.includes("<script>"), "error text must be escaped");
    elements.get("overlayCloseBtn").dispatchEvent({ type: "click" });
    assert.equal(hooks.isOverlayOpen(), false);
  });

  it("blocks flag-injection and pinned-root bypasses in runBmadScriptAction, recovers probeUvAvailability(force), and snapshots deep program/leaf targets", async () => {
    const ws = workspaces.create();
    seedV7BridgeWorkspace(ws);
    ws.write(".zcode/skills/bmad/scripts/setup.py", "print('setup')\n");
    ws.write(".zcode/skills/bmad/scripts/migrate_v6.py", "print('migrate')\n");
    ws.write("_bmad/method/scripts/tickets.py", "print('tickets')\n");
    // Deep program-* tree + leaf file for .bak snapshot coverage
    ws.write("_bmad-output/program-p/program-p.md", "---\ntitle: P\n---\n");
    ws.write("_bmad-output/program-p/tickets/tickets.toml", '[[initiative]]\nid = 1\nslug = "initiative-deep"\n');
    ws.write("_bmad-output/program-p/tickets/initiative-deep/initiative-deep.md", "---\ntitle: Deep\n---\n");
    ws.write("_bmad-output/program-p/tickets/initiative-deep/tickets/tickets.toml", '[[epic]]\nid = 1\nslug = "epic-deep"\n');
    ws.write("_bmad-output/program-p/tickets/initiative-deep/tickets/epic-deep/tickets/tickets.toml", '[[entry]]\nid = 1\ntype = "story"\ntitle = "Deep Leaf"\n');
    ws.write("_bmad-output/program-p/tickets/initiative-deep/tickets/epic-deep/tickets/story-deep-leaf.md", "---\nid: 1\ntype: story\n---\n");

    const fake = createFakeUvBin(ws, { markerFile: "flag-check-spawn.txt" });
    const oldPath = process.env.PATH;
    const oldDisable = process.env.BMAD_COMPANION_DISABLE_UV;
    try {
      delete process.env.BMAD_COMPANION_DISABLE_UV;
      // Verify probeUvAvailability({ force: true }) recovers after cached false
      process.env.PATH = "";
      resetUvProbeCache();
      assert.equal(await probeUvAvailability(), false);
      if (fake) {
        process.env.PATH = `${fake.binDir}${delimiter}${oldPath || ""}`;
        assert.equal(await probeUvAvailability({ force: true }), true, "force: true must re-probe after uvCache=false");
      }

      // 1. Tier-1 flag-injection attempts must be rejected before preview or spawn
      for (const badCall of [
        { action: "migrate-check", args: ["--clean"] },
        { action: "migrate-check", args: ["--fold-specs", "_bmad-output"] },
        { action: "setup-status", args: ["--remove-retired", "bmad-build"] },
        { action: "setup-status", args: ["--remove-copies", "x"] },
        { action: "setup-status", args: ["--module-answers", "x.toml"] },
        { action: "setup-refresh", mode: "preview", args: ["--remove-retired", "bmad-build"] },
        { action: "tickets-status", args: ["--project-root", "/etc"] },
        { action: "tickets-status", args: ["-p", "/etc"] },
        { action: "setup-status", args: ["--skill=/tmp/evil"] },
        { action: "setup-status", args: ["--root", "/tmp/evil"] },
        { action: "tickets-status", args: ["bad\0arg"] }
      ]) {
        const res = await runBmadScriptAction(ws.root, badCall);
        assert.equal(res.ok, false, `expected rejection for ${JSON.stringify(badCall)}`);
        assert.equal(res.status, "invalid-args", `expected invalid-args for ${JSON.stringify(badCall)}`);
      }
      if (fake) {
        assert.equal(existsSync(fake.marker), false, "zero uv processes spawned on invalid-args");
      }

      // 2. Deep program-* leaf file included in preview targetPaths and .bak snapshot on tickets-mirror
      setActiveInitiative(ws.root, "");
      const mirrorPreview = await runBmadScriptAction(ws.root, { action: "tickets-mirror", mode: "preview" });
      assert.equal(mirrorPreview.ok, true);
      assert.ok(
        mirrorPreview.targetPaths.some((p) => p.endsWith("story-deep-leaf.md")),
        `expected deep program leaf in targetPaths, got ${JSON.stringify(mirrorPreview.targetPaths)}`
      );
      if (fake) {
        const mirrorExec = await runBmadScriptAction(ws.root, {
          action: "tickets-mirror",
          confirmed: true,
          confirmationToken: mirrorPreview.confirmationToken,
          backup: true
        });
        assert.equal(mirrorExec.ok, true);
        assert.equal(
          existsSync(ws.path("_bmad-output/program-p/tickets/initiative-deep/tickets/epic-deep/tickets/story-deep-leaf.md.bak")),
          true,
          "tickets-mirror must create .bak on deep program leaf files"
        );
      }
    } finally {
      if (oldDisable === undefined) delete process.env.BMAD_COMPANION_DISABLE_UV;
      else process.env.BMAD_COMPANION_DISABLE_UV = oldDisable;
      process.env.PATH = oldPath;
      resetUvProbeCache();
    }

    // 3. MCP bmad_v7_action error & clear-initiative edge cases
    const mcpRes = await runMcpServer({
      workspaceRoot: ws.root,
      env: { BMAD_COMPANION_DISABLE_UV: "1" },
      requests: [
        { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "bmad_v7_action", arguments: { action: "switch-initiative", initiative: "initiative-missing" } } },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "bmad_v7_action", arguments: { action: "switch-initiative", initiative: "" } } },
        { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "bmad_v7_action", arguments: { action: "run-script", actionId: "migrate-check", args: ["--clean"] } } }
      ]
    });
    assertStrictJsonRpcStdout(mcpRes);
    assert.equal(mcpRes.responses[0].result.isError, true);
    assert.equal(mcpRes.responses[1].result.structuredContent.v7ActionResult.activeInitiative, "");
    assert.equal(mcpRes.responses[2].result.structuredContent.v7ActionResult.status, "invalid-args");
  });
});
