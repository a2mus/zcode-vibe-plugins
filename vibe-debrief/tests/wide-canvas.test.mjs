import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";

import { PERSONAS } from "../scripts/debrief-engine.mjs";
import {
  PANEL_HTML_PATH,
  buildFreshnessStatusFixture,
  contrastRatio,
  extractInlineScript,
  extractStyleContent,
  parseCssBlockVars,
  resolveCssAliases
} from "./helpers.mjs";

const PANEL_HTML = readFileSync(PANEL_HTML_PATH, "utf8");
const STYLE_TEXT = extractStyleContent(PANEL_HTML);
const SCRIPT_TEXT = extractInlineScript(PANEL_HTML);

function findC1AndC3Violations(html) {
  const violations = [];
  const c1Patterns = [
    /\beval\s*\(/,
    /\bnew\s+Function\b/,
    /<[a-z][^>]*\son[a-z]+\s*=/i,
    /<script[^>]+src\s*=/i,
    /<link[^>]+href\s*=/i,
    /@import\b/i,
    /url\(\s*['"]?https?:/i,
    /\bfetch\s*\(/,
    /\bXMLHttpRequest\b/,
    /\bWebSocket\b/,
    /\bwindow\.zcode\b/
  ];
  for (const rx of c1Patterns) {
    if (rx.test(html)) violations.push(`C1: ${rx}`);
  }
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
  const visible = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const attrValues = Array.from(body.matchAll(/\b(?:aria-label|title|placeholder|alt)\s*=\s*"([^"]*)"/gi), (m) => m[1]);
  const copyText = [visible, ...attrValues].join(" ");
  const banned = [
    /\bste-?80\b/i,
    /\brungs?\b/i,
    /\bdecoder\b/i,
    /\bdebrief\b/i,
    /\bflowdiff\b/i,
    /\bdiff\b/i,
    ...PERSONAS.map((p) => new RegExp(`\\b${p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"))
  ];
  for (const rx of banned) {
    if (rx.test(copyText)) violations.push(`C3: ${rx}`);
  }
  return violations;
}

function extractFunctionSource(source, fnName) {
  const marker = `function ${fnName}(`;
  const start = source.indexOf(marker);
  assert.ok(start !== -1, `Expected ${fnName}() in panel.html script`);
  let depth = 0;
  let inBody = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") {
      depth += 1;
      inBody = true;
    } else if (ch === "}") {
      depth -= 1;
      if (inBody && depth === 0) {
        return source.slice(start, i + 1);
      }
    }
  }
  assert.fail(`Could not find closing brace for ${fnName}()`);
}

function build8NodeConcreteFlow() {
  const nodes = [];
  const edges = [];
  for (let i = 1; i <= 8; i++) {
    const filePath = `src/step${i}.mjs`;
    nodes.push({
      id: `n${i}`,
      index: i,
      label: `step${i}.mjs`,
      sublabel: "src",
      filePath,
      symbol: `runStep${i}`,
      role: i === 7 ? "Retry Gate" : "Handler",
      status: "modified",
      risk: i === 7 ? "high" : "low",
      added: i + 1,
      deleted: 1,
      anchor: { filePath, line: i * 2, ref: `${filePath}:${i * 2}`, symbol: `runStep${i}` }
    });
    if (i > 1) {
      edges.push({
        id: `e${i - 1}`,
        stepNumber: i - 1,
        from: `n${i - 1}`,
        to: `n${i}`,
        verb: "calls",
        kind: "call",
        anchor: { filePath: `src/step${i - 1}.mjs`, line: 4, ref: `src/step${i - 1}.mjs:4`, symbol: `runStep${i}` }
      });
    }
  }
  return {
    label: "Concrete Flow",
    maxSidebarNodes: 6,
    totalFilesChanged: 8,
    overflowCount: 2,
    nodes,
    edges,
    expandedNodes: nodes.map((n) => n.filePath)
  };
}

function buildRichChangeInspector(concreteFlow = build8NodeConcreteFlow()) {
  const nodes = concreteFlow.nodes || [];
  return {
    schemaVersion: 1,
    mode: "working-tree",
    derivedAt: "2026-12-02T10:00:00.000Z",
    aiUsed: false,
    branch: "main",
    commit: null,
    badge: {
      kind: "working-tree",
      label: `Working tree · ${nodes.length} files`,
      shortHash: null,
      commitMessage: null
    },
    stats: { fileCount: nodes.length, added: 18, deleted: 4 },
    freshness: buildFreshnessStatusFixture(),
    defaultSelection: { filePath: "src/step1.mjs", nodeId: "n1" },
    notches: {
      plainWhy: {
        label: "Plain Why",
        headline: `${nodes.length} files update the pipeline.`,
        bullets: nodes.slice(0, 3).map((n, idx) => ({
          id: `b${idx + 1}`,
          kind: "change",
          label: n.label,
          text: `${n.filePath} updates ${n.symbol}.`,
          anchor: n.anchor,
          relatedFiles: [n.filePath],
          relatedNodeIds: [n.id]
        }))
      },
      concreteFlow,
      exactCode: {
        label: "Exact Code",
        files: nodes.map((n) => ({
          filePath: n.filePath,
          origPath: null,
          nodeId: n.id,
          status: "modified",
          isBinary: false,
          existsOnDisk: true,
          added: n.added,
          deleted: n.deleted,
          anchor: n.anchor,
          hunks: [
            {
              header: "@@ -1,2 +1,3 @@",
              oldStart: 1,
              oldCount: 2,
              newStart: 1,
              newCount: 3,
              context: `export function ${n.symbol}()`,
              firstChangedLine: n.anchor.line,
              anchor: n.anchor,
              truncated: false,
              lines: [
                { type: "context", oldLine: 1, newLine: 1, text: `export function ${n.symbol}() {` },
                { type: "add", oldLine: null, newLine: 2, text: `  return ${n.index};` }
              ]
            }
          ]
        }))
      }
    },
    anchors: []
  };
}

function createWideCanvasDomEnvironment({
  initialWidth = 380,
  reducedMotion = false,
  initTheme = "dark",
  changeInspector = buildRichChangeInspector()
} = {}) {
  const elements = new Map();
  let activeElement = null;
  const outboundMessages = [];
  const toolCalls = [];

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
    const tagRe = /<(g|div|button|span|article|section)\s+([^>]*class="[^"]*(?:flow-node|flow-edge|file-line-link|code-proof-file|code-proof-hunk|code-proof-line|curator-file-chip|symbol-chip|recent-change-row|curator-concept-jump|curator-neighbor-link|curator-beat|explain-answer-card|explain-scope-quote|explain-scope-anchor|explain-starter-chip|explain-retry-btn|explain-reply-trigger|explain-trigger-chip|explain-symbol-chip|explain-change-btn|explain-node-btn|explain-history-card)[^"]*"[^>]*)>/gi;
    for (const m of html.matchAll(tagRe)) {
      const idMatch = m[2].match(/\bid="([^"]+)"/);
      const childId = idMatch ? idMatch[1] : "";
      const child = makeElement(childId, m[1]);
      for (const a of m[2].matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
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
      hidden: false,
      textContent: "",
      _innerHTML: "",
      _children: [],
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
        const evt = {
          target: el,
          defaultPrevented: false,
          preventDefault() {
            this.defaultPrevented = true;
          },
          stopPropagation() {},
          ...event
        };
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
      }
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
    if (/\bhidden\b/i.test(match[2])) {
      el.hidden = true;
    }
    const styleMatch = match[2].match(/style="([^"]*)"/i);
    if (styleMatch && /display:\s*none/i.test(styleMatch[1])) {
      el.style.display = "none";
    }
  }

  const docListeners = new Map();
  const windowListeners = new Map();
  const dispatchWindowMessage = (data) => {
    for (const fn of windowListeners.get("message") || []) fn({ data });
  };

  const mockPayload = () => ({
    projectName: "wide-canvas-app",
    themePreference: "auto",
    language: "en",
    turnCount: 2,
    rhythm: { mode: "quiet", activeSignal: null },
    changeInspector,
    studyGuide: { schemaVersion: 1, derivedAt: "2026-12-02T10:00:00.000Z", cards: [], mutedConceptIds: [] },
    mutedStudyConcepts: [],
    currentDebrief: {
      id: "debrief-wide",
      responseType: "implementation",
      verdict: "Built",
      tldrHeadline: "Pipeline ready.",
      touchedFiles: [],
      diagram: { title: "Flow", nodes: [], edges: [] }
    }
  });

  const windowObj = {
    innerWidth: initialWidth,
    parent: {
      postMessage(msg) {
        outboundMessages.push(msg);
        if (!msg || typeof msg !== "object" || msg.id === undefined) return;
        queueMicrotask(() => {
          if (msg.method === "ui/initialize") {
            dispatchWindowMessage({
              jsonrpc: "2.0",
              id: msg.id,
              result: { hostContext: { theme: initTheme } }
            });
          } else if (msg.method === "tools/call") {
            const name = msg.params?.name;
            const args = msg.params?.arguments || {};
            toolCalls.push({ name, arguments: args });
            if (name === "vibe_debrief_get_state") {
              const payload = mockPayload();
              if (args.curatorTarget) {
                const target = args.curatorTarget;
                payload.curatorStory = {
                  schemaVersion: 1,
                  ok: true,
                  found: true,
                  target: {
                    kind: target.kind || "node",
                    filePath: target.filePath || "src/step1.mjs",
                    symbol: target.symbol || "runStep1",
                    line: 2,
                    anchor: { filePath: target.filePath || "src/step1.mjs", line: 2, ref: `${target.filePath || "src/step1.mjs"}:2` }
                  },
                  title: target.filePath || "Step",
                  beats: {
                    why: "Coordinates step execution.",
                    concept: { label: "Pipeline", summary: "Sequential stage handler.", cardId: null },
                    connectsTo: []
                  }
                };
              }
              dispatchWindowMessage({
                jsonrpc: "2.0",
                id: msg.id,
                result: { structuredContent: payload }
              });
            } else if (name === "vibe_debrief_export_html") {
              dispatchWindowMessage({
                jsonrpc: "2.0",
                id: msg.id,
                result: {
                  structuredContent: {
                    ...mockPayload(),
                    exportedArtifact: {
                      fileName: "vibe-debrief-wide.html",
                      filePath: "/tmp/vibe-debrief-wide.html",
                      viewState: args.viewState || null
                    }
                  }
                }
              });
            } else {
              dispatchWindowMessage({
                jsonrpc: "2.0",
                id: msg.id,
                result: { structuredContent: mockPayload() }
              });
            }
          }
        });
      }
    },
    matchMedia(query) {
      return {
        matches: String(query).includes("prefers-reduced-motion") ? reducedMotion : false,
        addEventListener() {}
      };
    },
    getComputedStyle() {
      return { getPropertyValue: () => "" };
    },
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    dispatchEvent(event) {
      const evt = {
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {},
        ...event
      };
      for (const fn of windowListeners.get(evt.type) || []) {
        fn(evt);
      }
    }
  };

  const documentObj = {
    documentElement,
    body,
    get activeElement() {
      return activeElement;
    },
    getElementById(id) {
      return elements.get(id) || null;
    },
    querySelectorAll(selector) {
      return Array.from(elements.values()).filter((e) => {
        if (selector.startsWith(".")) return e.classList.contains(selector.slice(1));
        if (selector.startsWith("#")) return e.id === selector.slice(1);
        return false;
      });
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatchEvent(event) {
      const evt = {
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {},
        ...event
      };
      for (const fn of docListeners.get(evt.type) || []) fn(evt);
    }
  };

  const ctx = vm.createContext({
    window: windowObj,
    document: documentObj,
    navigator: { clipboard: { writeText: async () => {} } },
    Map,
    Set,
    Array,
    Object,
    JSON,
    Math,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    Promise,
    Date,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    console: { log() {}, warn() {}, error() {} }
  });
  vm.runInContext(SCRIPT_TEXT, ctx);

  async function flush(ticks = 6) {
    for (let i = 0; i < ticks; i++) {
      await new Promise((r) => queueMicrotask(r));
    }
  }

  return {
    windowObj,
    documentObj,
    documentElement,
    body,
    elements,
    toolCalls,
    outboundMessages,
    getActiveElement: () => activeElement,
    setWidthAndResize(width) {
      windowObj.innerWidth = width;
      windowObj.dispatchEvent({ type: "resize" });
    },
    sendHostNotification(method, params) {
      dispatchWindowMessage({ jsonrpc: "2.0", method, params });
    },
    flush
  };
}

describe("Story 17.1 — Wide On-Demand Canvas unit contracts", () => {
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
      ...fnNames.map((name) => extractFunctionSource(SCRIPT_TEXT, name))
    ].join("\n"),
    ctx
  );

  it("preserves notch, selection, activeEdgeId, and open drawer across promote and demote and round-trips JSON", () => {
    for (const notchId of ["plain-why", "concrete-flow", "exact-code"]) {
      for (const openDrawer of ["curator", "explain", null]) {
        const snapshot = {
          activeFocalView: "explain-changes",
          inspectorView: {
            notchId,
            selection: { filePath: "src/step2.mjs", nodeId: "n2" }
          },
          flowCanvas: {
            activeEdgeId: "e1",
            trayOpen: true,
            activeTarget: { kind: "node", id: "n2", filePath: "src/step2.mjs" }
          },
          curatorDrawer: {
            open: openDrawer === "curator",
            target: openDrawer === "curator" ? { kind: "node", id: "n2", filePath: "src/step2.mjs" } : null
          },
          explainDrawer: {
            open: openDrawer === "explain",
            scope: openDrawer === "explain" ? { scopeKind: "file", filePath: "src/step2.mjs", title: "step2.mjs" } : null
          },
          explainHandoff: openDrawer === "explain" ? { scopeKind: "file", filePath: "src/step2.mjs", title: "step2.mjs" } : null
        };

        const captured = ctx.captureWideCanvasViewState(snapshot);
        assert.equal(captured.expanded, false);
        assert.equal(captured.focalView, "explain-changes");
        assert.equal(captured.notchId, notchId);
        assert.deepEqual({ ...captured.selection }, { filePath: "src/step2.mjs", nodeId: "n2" });
        assert.equal(captured.activeEdgeId, "e1");
        assert.equal(captured.openDrawer, openDrawer);

        const promoted = ctx.reduceWideCanvasViewState(captured, { type: "promote" });
        assert.equal(promoted.expanded, true);
        assert.equal(promoted.notchId, notchId);
        assert.deepEqual({ ...promoted.selection }, { filePath: "src/step2.mjs", nodeId: "n2" });
        assert.equal(promoted.activeEdgeId, "e1");
        assert.equal(promoted.openDrawer, openDrawer);

        const jsonRoundTrip = JSON.parse(JSON.stringify(promoted));
        assert.deepEqual(JSON.parse(JSON.stringify(promoted)), jsonRoundTrip);

        const demoted = ctx.reduceWideCanvasViewState(jsonRoundTrip, { type: "demote" });
        assert.equal(demoted.expanded, false);
        assert.equal(demoted.notchId, notchId);
        assert.deepEqual({ ...demoted.selection }, { filePath: "src/step2.mjs", nodeId: "n2" });
        assert.equal(demoted.activeEdgeId, "e1");
        assert.equal(demoted.openDrawer, openDrawer);

        const restoredUi = {
          curatorDrawer: { open: false, target: null },
          explainDrawer: { open: false, scope: null }
        };
        ctx.applyWideCanvasViewState(promoted, restoredUi);
        assert.equal(restoredUi.wideCanvas.expanded, true);
        assert.equal(restoredUi.activeFocalView, "explain-changes");
        assert.equal(restoredUi.inspectorView.notchId, notchId);
        assert.deepEqual({ ...restoredUi.inspectorView.selection }, { filePath: "src/step2.mjs", nodeId: "n2" });
        assert.equal(restoredUi.flowCanvas.activeEdgeId, "e1");
        assert.equal(restoredUi.curatorDrawer.open, openDrawer === "curator");
        assert.equal(restoredUi.explainDrawer.open, openDrawer === "explain");
      }
    }
  });

  it("normalizes invalid or unknown notchId and openDrawer safely without throwing", () => {
    const normalized = ctx.createWideCanvasViewState({
      expanded: "yes",
      focalView: "",
      notchId: "bogus-notch",
      openDrawer: "modal-hack",
      selection: { filePath: "", nodeId: 123 }
    });
    assert.equal(normalized.expanded, true);
    assert.equal(normalized.focalView, "overview");
    assert.equal(normalized.notchId, "plain-why");
    assert.equal(normalized.openDrawer, null);
    assert.deepEqual({ ...normalized.selection }, { filePath: null, nodeId: null });
  });

  it("resolves Branch (b) Option A breakpoints across 320, 460, 739, 740, 959, 960, 1280, and invalid widths", () => {
    assert.deepEqual(
      { ...ctx.resolveWideCanvasLayoutMode(false, 1200) },
      { expanded: false, viewportWidth: 1200, layoutTier: "docked", splitActive: false, viewBoxWidth: 460, maxNodes: 6 }
    );
    for (const w of [320, 460, 739]) {
      const m = ctx.resolveWideCanvasLayoutMode(true, w);
      assert.equal(m.layoutTier, "sidebar-stacked");
      assert.equal(m.viewBoxWidth, 460);
      assert.equal(m.maxNodes, 6);
      assert.equal(m.splitActive, false);
    }
    for (const w of [740, 800, 959]) {
      const m = ctx.resolveWideCanvasLayoutMode(true, w);
      assert.equal(m.layoutTier, "wide-stacked");
      assert.equal(m.viewBoxWidth, 760);
      assert.equal(m.maxNodes, 16);
      assert.equal(m.splitActive, false);
    }
    for (const w of [960, 1120, 1280]) {
      const m = ctx.resolveWideCanvasLayoutMode(true, w);
      assert.equal(m.layoutTier, "wide-split");
      assert.equal(m.viewBoxWidth, 760);
      assert.equal(m.maxNodes, 16);
      assert.equal(m.splitActive, true);
    }
    const fallback = ctx.resolveWideCanvasLayoutMode(true, Number.NaN);
    assert.equal(fallback.layoutTier, "sidebar-stacked");
    assert.equal(fallback.viewBoxWidth, 460);
    assert.equal(fallback.maxNodes, 6);
  });

  it("swaps flow-canvas from 460px (<= 6 nodes) to 760px (3-column, <= 16 nodes) with zero pre-click prose", () => {
    const flow8 = build8NodeConcreteFlow();
    const sidebarLayout = ctx.computeFlowCanvasLayout(flow8, { viewBoxWidth: 460, maxNodes: 6 });
    assert.equal(sidebarLayout.viewBoxWidth, 460);
    assert.equal(sidebarLayout.nodes.length, 6);
    assert.equal(sidebarLayout.overflowCount, 2);

    const wideLayout = ctx.computeFlowCanvasLayout(flow8, { viewBoxWidth: 760, maxNodes: 16 });
    assert.equal(wideLayout.viewBoxWidth, 760);
    assert.equal(wideLayout.nodes.length, 8);
    assert.equal(wideLayout.overflowCount, 0);
    const distinctColumns = new Set(wideLayout.nodes.map((n) => n.x));
    assert.equal(distinctColumns.size, 3, "760px viewBox must arrange nodes across 3 columns");

    const wideSvg = ctx.buildFlowCanvasSvg(flow8, {
      viewBoxWidth: 760,
      maxNodes: 16,
      freshness: { status: "live" }
    });
    assert.match(wideSvg, /viewBox="0 0 760 \d+"/);
    assert.ok(wideSvg.includes('id="flowNode_n7"'));
    assert.ok(wideSvg.includes('id="flowNode_n8"'));
    assert.equal(wideSvg.includes("Coordinates step execution"), false);
  });
});

describe("Story 17.1 — Static contracts, theme parity, C1/C3 lint & Branch (b) Option A guard", () => {
  it("declares wide-canvas-shell breakpoints, 18px shell radius, 24px canvas padding, title typography, and reduced-motion", () => {
    assert.match(
      PANEL_HTML,
      /<button[^>]*id="btnExpandCanvas"[^>]*aria-pressed="false"[^>]*aria-controls="wideCanvasShell"[^>]*>\s*Expand Canvas ↗/
    );
    assert.match(PANEL_HTML, /id="wideCanvasShell"[^>]*data-wide-mode="false"/);
    assert.match(PANEL_HTML, /id="wideCanvasShellHeader"/);
    assert.match(PANEL_HTML, /id="wideCanvasTitle"[^>]*>Workspace canvas</);
    assert.match(
      PANEL_HTML,
      /<button[^>]*class="wide-export-btn"[^>]*id="wideShellExportHtmlBtn"[^>]*title="Save a standalone offline HTML brief"[^>]*>Export Offline HTML<\/button>/
    );

    assert.match(STYLE_TEXT, /\.wide-canvas-shell\[data-wide-mode="true"\]\s*\{[^}]*border-radius:\s*var\(--rounded-shell\)/s);
    assert.match(STYLE_TEXT, /--rounded-shell:\s*18px/);
    assert.match(STYLE_TEXT, /--canvas-padding:\s*24px/);
    assert.match(STYLE_TEXT, /\.wide-canvas-title\s*\{[^}]*font-size:\s*15px[^}]*font-weight:\s*700[^}]*line-height:\s*1\.3/s);
    assert.match(
      STYLE_TEXT,
      /@media\s*\(min-width:\s*740px\)\s*\{[\s\S]*?\.wide-canvas-shell\[data-wide-mode="true"\]\s*\{[^}]*padding:\s*var\(--canvas-padding\)/
    );
    assert.match(
      STYLE_TEXT,
      /@media\s*\(min-width:\s*960px\)\s*\{[\s\S]*?\.wide-canvas-shell\[data-wide-mode="true"\]\.has-anchored-pane\s+\.wide-canvas-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*62fr\)\s+minmax\(0,\s*38fr\)/
    );
    assert.match(STYLE_TEXT, /\.expand-canvas-btn:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--accent\)/s);
    assert.match(STYLE_TEXT, /\.wide-export-btn:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--accent\)/s);

    const rmMatch = STYLE_TEXT.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\}\s*(?:<\/style>|$)/);
    assert.ok(rmMatch, "Reduced motion block must exist");
    for (const cls of [
      ".expand-canvas-btn",
      ".wide-canvas-shell",
      ".wide-canvas-shell-header",
      ".wide-canvas-grid",
      ".wide-canvas-aside",
      ".wide-export-btn"
    ]) {
      assert.ok(rmMatch[1].includes(cls), `Reduced motion block must include ${cls}`);
    }
  });

  it("keeps Story 17.1 CSS free of hardcoded color literals and meets WCAG AA in Dark & Light themes", () => {
    const marker = "/* STORY 17.1 — wide-canvas-shell (DESIGN.md, Branch (b) Option A) */";
    const start = STYLE_TEXT.indexOf(marker);
    assert.ok(start !== -1, "Story 17.1 CSS marker must exist");
    const storyCss = STYLE_TEXT.slice(start);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(storyCss), false, "Story 17.1 CSS must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(storyCss), false, "Story 17.1 CSS must not hardcode rgb/rgba colors");

    const darkVars = resolveCssAliases(parseCssBlockVars(STYLE_TEXT, /:root\s*\{([\s\S]*?)\}/));
    const lightVars = resolveCssAliases({
      ...darkVars,
      ...parseCssBlockVars(STYLE_TEXT, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
    });
    for (const [name, vars] of [
      ["Dark HUD", darkVars],
      ["Field Desk Light", lightVars]
    ]) {
      assert.ok(contrastRatio(vars["--text-primary"], vars["--bg-surface"]) >= 4.5, `${name} title contrast`);
      assert.ok(contrastRatio(vars["--text-secondary"], vars["--bg-elevated"]) >= 4.5, `${name} inert btn contrast`);
      assert.ok(contrastRatio(vars["--accent"], vars["--bg-app"]) >= 3.0, `${name} focus outline contrast`);
    }
  });

  it("contains zero fabricated ui/request-display-mode or ui/notifications/size-changed promotion claims and passes C1/C3 lint", () => {
    assert.equal(PANEL_HTML.includes("ui/request-display-mode"), false);
    assert.equal(PANEL_HTML.includes("ui/notifications/size-changed"), false);
    assert.deepEqual(findC1AndC3Violations(PANEL_HTML), []);
  });
});

describe("Story 17.1 — Interactive DOM continuity, adaptive resize, inert shortcut & Escape precedence", () => {
  it("toggles Expand Canvas <-> Dock to Sidebar via click/Enter/Space while preserving notch, selection, and open curator drawer with zero RPCs", async () => {
    const env = createWideCanvasDomEnvironment({ initialWidth: 1040 });
    await env.flush();

    env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
    env.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
    const node2 = env.elements.get("flowNode_n2");
    assert.ok(node2, "n2 must render");
    node2.dispatchEvent({ type: "click" });
    await env.flush();

    assert.equal(env.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");
    assert.equal(env.elements.get("changeInspectorView").getAttribute("data-active-notch"), "concrete-flow");
    assert.equal(env.elements.get("changeInspectorView").getAttribute("data-selected-node"), "n2");

    const callsBefore = env.toolCalls.length;
    const msgsBefore = env.outboundMessages.length;

    const expandBtn = env.elements.get("btnExpandCanvas");
    expandBtn.dispatchEvent({ type: "click" });
    assert.equal(expandBtn.textContent, "Dock to Sidebar");
    assert.equal(expandBtn.getAttribute("aria-pressed"), "true");
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "true");
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-layout-tier"), "wide-split");
    assert.equal(env.elements.get("wideCanvasShell").classList.contains("has-anchored-pane"), true);
    assert.equal(env.elements.get("wideCanvasAside").style.display, "flex");
    assert.equal(env.elements.get("wideCanvasShellHeader").style.display, "flex");
    assert.equal(env.elements.get("changeInspectorView").getAttribute("data-active-notch"), "concrete-flow");
    assert.equal(env.elements.get("changeInspectorView").getAttribute("data-selected-node"), "n2");
    assert.equal(env.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");
    assert.equal(env.toolCalls.length, callsBefore, "Promote must emit zero MCP tool calls");
    assert.equal(env.outboundMessages.length, msgsBefore, "Promote must emit zero postMessage RPCs");

    expandBtn.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.equal(expandBtn.textContent, "Expand Canvas ↗");
    assert.equal(expandBtn.getAttribute("aria-pressed"), "false");
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "false");
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-layout-tier"), "docked");
    assert.equal(env.elements.get("wideCanvasShellHeader").style.display, "none");
    assert.equal(env.elements.get("changeInspectorView").getAttribute("data-active-notch"), "concrete-flow");
    assert.equal(env.elements.get("changeInspectorView").getAttribute("data-selected-node"), "n2");
    assert.equal(env.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");

    expandBtn.dispatchEvent({ type: "keydown", key: " " });
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "true");
    assert.equal(env.toolCalls.length, callsBefore);
    assert.equal(env.outboundMessages.length, msgsBefore);
  });

  it("preserves open explainDrawer across promote/demote and collapses .wide-canvas-aside on close", async () => {
    const env = createWideCanvasDomEnvironment({ initialWidth: 980 });
    await env.flush();

    env.elements.get("actionExplainThis").dispatchEvent({ type: "click" });
    await env.flush();

    const explainDrawer = env.elements.get("explainDrawer");
    const shell = env.elements.get("wideCanvasShell");
    const aside = env.elements.get("wideCanvasAside");
    assert.equal(explainDrawer.getAttribute("data-drawer-open"), "true");
    assert.equal(shell.classList.contains("has-anchored-pane"), true);
    assert.equal(aside.style.display, "flex");

    env.elements.get("btnExpandCanvas").dispatchEvent({ type: "click" });
    assert.equal(shell.getAttribute("data-wide-mode"), "true");
    assert.equal(shell.getAttribute("data-layout-tier"), "wide-split");
    assert.equal(explainDrawer.getAttribute("data-drawer-open"), "true");
    assert.equal(shell.classList.contains("has-anchored-pane"), true);

    env.elements.get("btnExpandCanvas").dispatchEvent({ type: "click" });
    assert.equal(shell.getAttribute("data-wide-mode"), "false");
    assert.equal(explainDrawer.getAttribute("data-drawer-open"), "true");

    env.elements.get("btnExplainClose").dispatchEvent({ type: "click" });
    assert.equal(explainDrawer.getAttribute("data-drawer-open"), "false");
    assert.equal(shell.classList.contains("has-anchored-pane"), false);
    assert.equal(aside.style.display, "none");
  });

  it("adapts 380 -> 800 -> 1040 breakpoints, swaps 460 -> 760 viewBox, holds visuals-first, and activates node #7", async () => {
    const env = createWideCanvasDomEnvironment({ initialWidth: 380 });
    await env.flush();

    env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
    env.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
    env.elements.get("btnExpandCanvas").dispatchEvent({ type: "click" });

    const shell = env.elements.get("wideCanvasShell");
    const stage = env.elements.get("flowCanvasStage");
    const aside = env.elements.get("wideCanvasAside");

    assert.equal(shell.getAttribute("data-layout-tier"), "sidebar-stacked");
    assert.equal(stage.getAttribute("data-viewbox-width"), "460");
    assert.match(stage.innerHTML, /viewBox="0 0 460 \d+"/);
    assert.equal(Boolean(env.elements.get("flowNode_n7")), false);
    assert.equal(aside.style.display, "none");
    assert.equal(shell.classList.contains("has-anchored-pane"), false);

    env.setWidthAndResize(800);
    assert.equal(shell.getAttribute("data-layout-tier"), "wide-stacked");
    assert.equal(stage.getAttribute("data-viewbox-width"), "760");
    assert.match(stage.innerHTML, /viewBox="0 0 760 \d+"/);
    assert.ok(env.elements.get("flowNode_n7"), "Wide viewBox must unlock node #7");
    assert.equal(aside.style.display, "none", "Visuals-first: aside stays hidden until node click");

    env.setWidthAndResize(1040);
    assert.equal(shell.getAttribute("data-layout-tier"), "wide-split");
    assert.equal(stage.getAttribute("data-viewbox-width"), "760");
    assert.equal(aside.style.display, "none", "Visuals-first: aside stays hidden at >=960px until click");
    assert.equal(shell.classList.contains("has-anchored-pane"), false);

    env.elements.get("flowNode_n7").dispatchEvent({ type: "click" });
    await env.flush();
    assert.equal(env.elements.get("changeInspectorView").getAttribute("data-selected-node"), "n7");
    assert.equal(env.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");
    assert.equal(shell.classList.contains("has-anchored-pane"), true);
    assert.equal(aside.style.display, "flex");
  });

  it("wires #wideShellExportHtmlBtn to vibe_debrief_export_html on click/Enter/Space while preserving active selection", async () => {
    const env = createWideCanvasDomEnvironment({ initialWidth: 980 });
    await env.flush();

    env.elements.get("btnExpandCanvas").dispatchEvent({ type: "click" });
    env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
    env.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
    env.elements.get("flowNode_n2").dispatchEvent({ type: "click" });
    await env.flush();

    const exportBtn = env.elements.get("wideShellExportHtmlBtn");
    assert.equal(exportBtn.getAttribute("aria-disabled"), null);
    assert.equal(exportBtn.getAttribute("data-inert"), null);
    assert.equal(exportBtn.getAttribute("title"), "Save a standalone offline HTML brief");

    const callsBefore = env.toolCalls.length;
    const msgsBefore = env.outboundMessages.length;

    exportBtn.dispatchEvent({ type: "click" });
    await env.flush();
    exportBtn.dispatchEvent({ type: "keydown", key: "Enter" });
    await env.flush();
    exportBtn.dispatchEvent({ type: "keydown", key: " " });
    await env.flush();

    const exportCalls = env.toolCalls.slice(callsBefore).filter((c) => c.name === "vibe_debrief_export_html");
    assert.equal(exportCalls.length, 3);
    assert.equal(exportCalls[0].arguments.viewState.expanded, true);
    assert.equal(exportCalls[0].arguments.viewState.notchId, "concrete-flow");
    assert.equal(exportCalls[0].arguments.viewState.selection.nodeId, "n2");
    assert.equal(
      env.outboundMessages.slice(msgsBefore).filter((m) => m.method === "ui/message").length,
      0,
      "Export must emit zero ui/message frames"
    );
    assert.equal(env.elements.get("toastBanner").classList.contains("toast-ok"), true);
    assert.match(env.elements.get("toastText").textContent, /Exported HTML — vibe-debrief-wide\.html/);
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "true");
    assert.equal(env.elements.get("changeInspectorView").getAttribute("data-selected-node"), "n2");
  });

  it("enforces Escape priority (popover -> drawer -> focal view -> wide-shell dock) and restores focus to #btnExpandCanvas", async () => {
    const env = createWideCanvasDomEnvironment({ initialWidth: 1024 });
    await env.flush();

    env.elements.get("btnExpandCanvas").dispatchEvent({ type: "click" });
    env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
    env.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
    env.elements.get("flowNode_n1").dispatchEvent({ type: "click" });
    await env.flush();
    env.elements.get("btnGearSettings").dispatchEvent({ type: "click" });

    assert.equal(env.elements.get("settingsPopover").classList.contains("open"), true);
    assert.equal(env.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "true");

    env.windowObj.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(env.elements.get("settingsPopover").classList.contains("open"), false);
    assert.equal(env.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "true");
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "true");

    env.windowObj.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(env.elements.get("curatorDrawer").getAttribute("data-drawer-open"), "false");
    assert.equal(env.elements.get("changeInspectorView").style.display, "flex");
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "true");

    env.windowObj.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(env.elements.get("changeInspectorView").style.display, "none");
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "true");

    env.windowObj.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "false");
    assert.equal(env.elements.get("btnExpandCanvas").getAttribute("aria-pressed"), "false");
    assert.equal(env.getActiveElement(), env.elements.get("btnExpandCanvas"));
  });

  it("preserves wide-canvas-shell expansion and drawer state across host Dark <-> Light theme toggles", async () => {
    const env = createWideCanvasDomEnvironment({ initialWidth: 1040, initTheme: "dark" });
    await env.flush();

    env.elements.get("btnExpandCanvas").dispatchEvent({ type: "click" });
    env.elements.get("actionExplainThis").dispatchEvent({ type: "click" });
    await env.flush();

    assert.equal(env.documentElement.getAttribute("data-theme"), "dark");
    env.sendHostNotification("ui/notifications/host-context-changed", { theme: "light" });
    assert.equal(env.documentElement.getAttribute("data-theme"), "light");
    assert.equal(env.body.classList.contains("theme-light"), true);
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "true");
    assert.equal(env.elements.get("wideCanvasShell").getAttribute("data-layout-tier"), "wide-split");
    assert.equal(env.elements.get("explainDrawer").getAttribute("data-drawer-open"), "true");
  });
});
