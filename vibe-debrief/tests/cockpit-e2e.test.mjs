import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";

import { savePersistedState } from "../scripts/debrief-engine.mjs";
import {
  PANEL_HTML_PATH,
  createTempFixture,
  createTempGitWorkspace,
  createTempHome,
  createTempWorkspace,
  extractInlineScript,
  memoryDirectoryFor,
  readJsonFile,
  runHookRunner,
  runMcpServer
} from "./helpers.mjs";

const PANEL_HTML = readFileSync(PANEL_HTML_PATH, "utf8");

function mcpEnv(workspace, home, extra = {}) {
  return {
    ...home.env,
    ZCODE_WORKSPACE_ROOT: workspace.root,
    ZCODE_PROJECT_DIR: workspace.root,
    ...extra
  };
}

/**
 * Call a real MCP tool on the spawned scripts/mcp-server.mjs stdio server
 * against the isolated temp workspace & home.
 */
async function callRealMcpTool(name, args, { workspace, home, env = {} }) {
  const res = await runMcpServer({
    messages: [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args }
      }
    ],
    cwd: workspace.root,
    env: mcpEnv(workspace, home, env)
  });

  assert.equal(res.exitCode, 0, `MCP ${name} failed: ${res.stderr}`);
  assert.equal(res.stderr, "", `MCP ${name} wrote unexpected stderr: ${res.stderr}`);
  const lines = res.stdout.trim().split("\n");
  assert.equal(lines.length, 1, `MCP ${name} must emit 1 JSON-RPC frame`);
  const frame = JSON.parse(lines[0]);
  assert.equal(frame.jsonrpc, "2.0");
  assert.equal(frame.id, 1);
  assert.equal(frame.result?.isError, undefined, `MCP ${name} tool error: ${JSON.stringify(frame.result)}`);
  return frame.result;
}

/**
 * End-to-end Cockpit HUD harness: runs the real assets/panel.html inline script
 * in a lightweight DOM + postMessage bridge backed by real spawned scripts/mcp-server.mjs
 * processes reading and writing the isolated temp workspace & ZCODE_HOME_DIR.
 */
function createCockpitE2eHarness({
  workspace,
  home,
  initTheme = "dark",
  pushToolResultAfterExport = false,
  reducedMotion = false
}) {
  const elements = new Map();
  let activeElement = null;
  const outboundMessages = [];
  const toolCalls = [];
  const pendingRpcPromises = [];
  const canvasDrawOps = [];
  const copiedTexts = [];

  function makeClassList(initial = []) {
    const set = new Set(initial);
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
      contains: (c) => set.has(c),
      toArray: () => Array.from(set)
    };
  }

  function parseRenderedChildren(html) {
    const children = [];
    const tagRe = /<(g|div|button|input)\s+([^>]*class="[^"]*(?:diagram-node-group|flow-node|flow-edge|history-item|file-badge|scene-pill|action-chip|choice-item|proof-pill|btn-promote-audit|chk-verify-box|concept-pill|stage1-drawer|popout-btn|stage1-close|file-line-link|code-proof-file|code-proof-hunk|code-proof-line)[^"]*"[^>]*)>/gi;
    for (const m of html.matchAll(tagRe)) {
      const idMatch = m[2].match(/\bid="([^"]+)"/);
      const childId = idMatch ? idMatch[1] : "";
      const child = makeElement(childId, m[1]);
      const attrRe = /([a-z0-9-]+)="([^"]*)"/gi;
      for (const a of m[2].matchAll(attrRe)) {
        const val = a[2]
          .replace(/&quot;/g, '"')
          .replace(/&gt;/g, ">")
          .replace(/&lt;/g, "<")
          .replace(/&amp;/g, "&");
        child.setAttribute(a[1], val);
        if (a[1] === "class") {
          val.split(/\s+/).filter(Boolean).forEach((c) => child.classList.add(c));
        }
      }
      if (m[1].toLowerCase() === "input" && /\bchecked\b/i.test(m[2])) {
        child.checked = true;
      }
      children.push(child);
    }
    return children;
  }

  function makeElement(id, tagName = "div") {
    const attrs = new Map();
    const el = {
      id,
      tagName,
      style: {},
      value: "",
      checked: false,
      disabled: false,
      textContent: "",
      _innerHTML: "",
      _children: [],
      className: "",
      classList: makeClassList(),
      listeners: new Map(),
      setAttribute(name, val) {
        attrs.set(name, String(val));
      },
      getAttribute(name) {
        return attrs.has(name) ? attrs.get(name) : null;
      },
      hasAttribute(name) {
        return attrs.has(name);
      },
      removeAttribute(name) {
        attrs.delete(name);
      },
      contains(target) {
        return target === el;
      },
      addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(fn);
      },
      dispatchEvent(event) {
        const evt = { target: el, ...event };
        const fns = this.listeners.get(evt.type) || [];
        for (const fn of fns) {
          fn.call(this, evt);
        }
        return !evt.defaultPrevented;
      },
      focus() {
        activeElement = el;
      },
      querySelectorAll(selector) {
        if (selector.startsWith(".") && this._children.length > 0) {
          const cls = selector.slice(1);
          return this._children.filter((c) => c.classList.contains(cls));
        }
        return Array.from(elements.values()).filter((e) => {
          if (selector.startsWith(".")) return e.classList.contains(selector.slice(1));
          if (selector.startsWith("#")) return e.id === selector.slice(1);
          return false;
        });
      },
      scrollIntoView() {}
    };
    Object.defineProperty(el, "innerHTML", {
      get() {
        return el._innerHTML;
      },
      set(val) {
        el._innerHTML = String(val ?? "");
        el._children = parseRenderedChildren(el._innerHTML);
      }
    });
    if (id) elements.set(id, el);
    return el;
  }

  const documentElement = makeElement("__html__", "html");
  const body = makeElement("__body__", "body");

  const panelMarkup = PANEL_HTML.replace(/<script>[\s\S]*?<\/script>/gi, "");
  for (const match of panelMarkup.matchAll(/<([a-z0-9-]+)\s+([^>]*id="([^"]+)"[^>]*)>/gi)) {
    const el = elements.get(match[3]) || makeElement(match[3], match[1]);
    for (const attr of match[2].matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
      el.setAttribute(attr[1], attr[2]);
      if (attr[1] === "class") {
        attr[2].split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
      }
    }
  }

  const explainerCanvas = elements.get("explainerCanvas") || makeElement("explainerCanvas", "canvas");
  explainerCanvas.width = 600;
  explainerCanvas.height = 250;
  explainerCanvas.getContext = () => ({
    fillStyle: "",
    strokeStyle: "",
    clearRect() {},
    fillRect() {
      canvasDrawOps.push({ op: "fillRect", style: this.fillStyle });
    },
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    fillText(t) {
      canvasDrawOps.push({ op: "fillText", text: String(t) });
    },
    arc() {
      canvasDrawOps.push({ op: "arc", style: this.fillStyle });
    },
    roundRect() {}
  });

  const tabIds = ["tabBtnHud", "tabBtnVisual", "tabBtnMemory"];
  const docListeners = new Map();
  const windowListeners = new Map();
  const dispatchWindowMessage = (data) => {
    for (const fn of windowListeners.get("message") || []) fn({ data });
  };

  const sandbox = {
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    performance,
    navigator: {
      clipboard: {
        writeText: async (text) => {
          copiedTexts.push(text);
        }
      }
    },
    document: {
      documentElement,
      body,
      getElementById: (id) => elements.get(id) || makeElement(id),
      querySelectorAll(selector) {
        if (selector === ".view-tab") return tabIds.map((id) => elements.get(id));
        if (selector === ".scene-pill") {
          return Array.from(elements.values()).filter((e) => e.classList.contains("scene-pill"));
        }
        return [];
      },
      addEventListener(type, fn) {
        if (!docListeners.has(type)) docListeners.set(type, []);
        docListeners.get(type).push(fn);
      },
      get activeElement() {
        return activeElement;
      }
    },
    getComputedStyle: () => ({ display: "inline-flex", getPropertyValue: () => "" }),
    window: {
      speechSynthesis: { cancel() {} },
      matchMedia: (q) => ({
        matches: q.includes("prefers-reduced-motion") ? Boolean(reducedMotion) : false,
        addEventListener() {},
        removeEventListener() {}
      }),
      addEventListener(type, fn) {
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push(fn);
      },
      dispatchEvent(event) {
        for (const fn of windowListeners.get(event.type) || []) fn(event);
        return !event.defaultPrevented;
      },
      parent: {
        postMessage(msg) {
          outboundMessages.push(msg);
          if (msg.method === "ui/initialize" && msg.id !== undefined) {
            queueMicrotask(() =>
              dispatchWindowMessage({
                jsonrpc: "2.0",
                id: msg.id,
                result: { hostContext: { theme: initTheme } }
              })
            );
          } else if (msg.method === "ui/message" && msg.id !== undefined) {
            queueMicrotask(() =>
              dispatchWindowMessage({
                jsonrpc: "2.0",
                id: msg.id,
                result: { ok: true }
              })
            );
          } else if (msg.method === "tools/call" && msg.id !== undefined) {
            toolCalls.push(msg.params);
            const p = callRealMcpTool(msg.params.name, msg.params.arguments || {}, { workspace, home })
              .then((toolResult) => {
                dispatchWindowMessage({
                  jsonrpc: "2.0",
                  id: msg.id,
                  result: toolResult
                });
                if (
                  pushToolResultAfterExport &&
                  msg.params.name === "vibe_debrief_export_html" &&
                  toolResult?.structuredContent
                ) {
                  dispatchWindowMessage({
                    jsonrpc: "2.0",
                    method: "ui/notifications/tool-result",
                    params: { structuredContent: toolResult.structuredContent }
                  });
                }
              })
              .catch((err) => {
                dispatchWindowMessage({
                  jsonrpc: "2.0",
                  id: msg.id,
                  error: { code: -32000, message: err.message }
                });
              });
            pendingRpcPromises.push(p);
          }
        }
      }
    }
  };

  vm.runInContext(extractInlineScript(PANEL_HTML), vm.createContext(sandbox));

  return {
    sandbox,
    elements,
    documentElement,
    body,
    outboundMessages,
    toolCalls,
    canvasDrawOps,
    copiedTexts,
    getActiveElement: () => activeElement,
    dispatchWindowEvent: (event) => sandbox.window.dispatchEvent(event),
    pushToolResult(structuredContent) {
      dispatchWindowMessage({
        jsonrpc: "2.0",
        method: "ui/notifications/tool-result",
        params: { structuredContent }
      });
    },
    async settle() {
      for (let i = 0; i < 6; i++) {
        while (pendingRpcPromises.length > 0) {
          const batch = pendingRpcPromises.splice(0, pendingRpcPromises.length);
          await Promise.all(batch);
        }
        await new Promise((r) => setTimeout(r, 20));
      }
    }
  };
}

/**
 * Evaluate a generated standalone HTML artifact offline in vm to verify zero
 * network/eval issues and inspect Stage 2 / X-Ray / SVG / Canvas behavior.
 */
function runStandaloneExportOffline(html) {
  const elements = new Map();
  const windowListeners = new Map();
  let activeElement = null;

  function makeClassList() {
    const set = new Set();
    return {
      add: (...cls) => cls.forEach((c) => set.add(c)),
      remove: (...cls) => cls.forEach((c) => set.delete(c)),
      toggle: (c, force) => (force ? set.add(c) : set.delete(c)),
      contains: (c) => set.has(c)
    };
  }

  function makeEl(id, tag = "div") {
    const attrs = new Map();
    const el = {
      id,
      tagName: tag,
      style: {},
      textContent: "",
      _innerHTML: "",
      classList: makeClassList(),
      listeners: new Map(),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      addEventListener(t, fn) {
        if (!this.listeners.has(t)) this.listeners.set(t, []);
        this.listeners.get(t).push(fn);
      },
      dispatchEvent(evt) {
        for (const fn of this.listeners.get(evt.type) || []) fn.call(this, { target: el, ...evt });
      },
      focus() {
        activeElement = el;
      },
      appendChild(child) {
        return child;
      },
      querySelectorAll: () => []
    };
    Object.defineProperty(el, "innerHTML", {
      get: () => el._innerHTML,
      set: (v) => {
        el._innerHTML = String(v ?? "");
      }
    });
    if (id) elements.set(id, el);
    return el;
  }

  const body = makeEl("__body__", "body");
  const documentElement = makeEl("__html__", "html");
  const markup = html.replace(/<script>[\s\S]*?<\/script>/gi, "");
  for (const m of markup.matchAll(/<([a-z0-9-]+)\s+([^>]*id="([^"]+)"[^>]*)>/gi)) {
    const el = elements.get(m[3]) || makeEl(m[3], m[1]);
    for (const a of m[2].matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
      el.setAttribute(a[1], a[2]);
    }
  }

  const canvas = elements.get("expCanvas") || makeEl("expCanvas", "canvas");
  canvas.width = 600;
  canvas.height = 220;
  canvas.getContext = () => ({
    fillStyle: "",
    strokeStyle: "",
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    fillText() {},
    arc() {},
    roundRect() {}
  });

  const sandbox = {
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    document: {
      body,
      documentElement,
      createElement: (tag) => makeEl("", tag),
      getElementById: (id) => elements.get(id) || makeEl(id),
      querySelectorAll: () => [],
      get activeElement() {
        return activeElement;
      }
    },
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    window: {
      matchMedia: () => ({ matches: false, addEventListener() {} }),
      addEventListener: (t, fn) => {
        if (!windowListeners.has(t)) windowListeners.set(t, []);
        windowListeners.get(t).push(fn);
      }
    }
  };

  vm.runInContext(extractInlineScript(html), vm.createContext(sandbox));
  return { elements, body };
}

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

  it("keeps Export Offline HTML inert with zero MCP export calls", async () => {
    const { workspace, home, cleanup } = createTempFixture();

    try {
      const panel = createCockpitE2eHarness({ workspace, home, initTheme: "dark" });
      await panel.settle();

      const callsBefore = panel.toolCalls.length;
      const exportBtn = panel.elements.get("gearExportHtmlBtn");
      exportBtn.dispatchEvent({ type: "click" });
      await panel.settle();

      const exportCalls = panel.toolCalls
        .slice(callsBefore)
        .filter((c) => c.name === "vibe_debrief_export_html");
      assert.equal(exportCalls.length, 0);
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
      assert.equal(panel.elements.get("focalStubView").style.display, "flex");
      assert.equal(panel.elements.get("focalStubTitle").textContent, "Explain this");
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
      const callsBefore = panel.toolCalls.length;
      const msgsBefore = panel.outboundMessages.length;

      // 1. Plain Why bullet proof chip copies real <file>:<line>
      const bulletProof = panel.elements.get("inspectorBulletProof0");
      assert.equal(bulletProof.style.display, "inline-flex");
      const bulletRef = bulletProof.getAttribute("data-proof-ref");
      assert.match(bulletRef, /^[^:]+:\d+$/);
      bulletProof.dispatchEvent({ type: "click" });
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(panel.copiedTexts.at(-1), bulletRef);
      assert.equal(panel.elements.get("toastText").textContent, `Copied ${bulletRef}`);

      // 2. Concrete Flow node -> tray proof chip copies real <file>:<line>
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
      flowAnchorBtn.dispatchEvent({ type: "click" });
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(panel.copiedTexts.at(-1), flowRef);
      assert.equal(panel.elements.get("toastText").textContent, `Copied ${flowRef}`);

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
      hunkChip.dispatchEvent({ type: "click" });
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(panel.copiedTexts.at(-1), hunkRef);
      assert.equal(panel.elements.get("toastText").textContent, `Copied ${hunkRef}`);

      assert.equal(panel.toolCalls.length, callsBefore, "Branch (b) proof chips must emit zero MCP tool calls");
      assert.equal(panel.outboundMessages.length, msgsBefore, "Branch (b) proof chips must emit zero postMessage RPCs");
      assert.equal(existsSync(join(workspace.root, ".zcode")), false, "E2E proof flow must write zero files under .zcode/");
    } finally {
      workspace.cleanup();
      home.cleanup();
    }
  });
});



