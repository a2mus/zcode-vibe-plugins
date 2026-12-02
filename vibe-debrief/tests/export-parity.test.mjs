import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";

import { generateStandaloneHtmlArtifact, saveStandaloneHtmlArtifact } from "../scripts/debrief-engine.mjs";
import {
  PANEL_HTML_PATH,
  buildPanelStateFixture,
  contrastRatio,
  createTempFixture,
  extractInlineScript,
  extractStyleContent,
  parseCssBlockVars,
  resolveCssAliases,
  runMcpServer,
  withEnv
} from "./helpers.mjs";

// ============================================================================
// Story 6.6 — Standalone HTML export parity for Cockpit HUD & 5 grammars (R7).
//
// "Opening" an exported file offline here means: write the artifact to a temp
// directory, read the bytes back from disk, parse the static body markup into
// a minimal DOM, and execute the inline <script> inside a node:vm sandbox that
// exposes NO network APIs (no fetch, no XHR, no sendBeacon). Every export
// interaction (X-Ray toggle, microBlocks, scene pills, diagram inspector) is
// therefore proven to run locally against file contents only.
// ============================================================================

const GRAMMARS = ["sequence", "flow-diff", "subway-map", "before-after", "decision-tree"];

const GRAMMAR_NODE_FIXTURES = {
  sequence: [
    { id: "s1", label: "User", techLabel: "cli prompt", sublabel: "Prompt", role: "Input", risk: "low" },
    { id: "s2", label: "Panel", techLabel: "panel.html", sublabel: "HUD", role: "Visual UI / View", risk: "low" },
    { id: "s3", label: "Engine", techLabel: "debrief-engine.mjs", sublabel: "Core", role: "Core Logic / Service", risk: "medium" },
    { id: "s4", label: "Export", techLabel: "artifact.html", sublabel: "Offline file", role: "Output", risk: "low" }
  ],
  "flow-diff": [
    { id: "f1", label: "Hook", techLabel: "hook-runner.mjs", sublabel: "In", role: "Input", risk: "low" },
    { id: "f2", label: "Classify", techLabel: "classifyFileRole()", sublabel: "Diff", role: "Core Logic / Service", risk: "low" },
    { id: "f3", label: "Synthesize", techLabel: "synthesizeHeuristicDebrief", sublabel: "Change", role: "Core Logic / Service", risk: "medium" },
    { id: "f4", label: "Polish", techLabel: "applySte100Polish", sublabel: "STE-80", role: "Core Logic / Service", risk: "low" },
    { id: "f5", label: "Persist", techLabel: "savePersistedState", sublabel: "Out", role: "State / ViewModel", risk: "medium" }
  ],
  "subway-map": [
    { id: "m1", label: "Radar", techLabel: "radar-card", sublabel: "10s summary", role: "Visual UI / View", risk: "low", lane: "hud" },
    { id: "m2", label: "XRay", techLabel: "xray-toggle", sublabel: "Plain Tech swap", role: "Visual UI / View", risk: "low", lane: "hud" },
    { id: "m3", label: "Chips", techLabel: "action-chip", sublabel: "Waiting states", role: "State / ViewModel", risk: "medium", lane: "blocks" },
    { id: "m4", label: "Proof", techLabel: "proof-pill", sublabel: "Pills", role: "Output", risk: "low", lane: "blocks" }
  ],
  "before-after": [
    { id: "b1", label: "Stacked header", sublabel: "v0.3 rows", role: "Visual UI / View", risk: "medium", lane: "before" },
    { id: "b2", label: "Scrolled pills", sublabel: "Legacy", role: "Visual UI / View", risk: "low", lane: "before" },
    { id: "b3", label: "1-strip HUD", techLabel: "hud-header", sublabel: "Epic 6", role: "Visual UI / View", risk: "low", lane: "after" },
    { id: "b4", label: "Radar card", techLabel: "radar-card", sublabel: "10s", role: "Visual UI / View", risk: "low", lane: "after" }
  ],
  "decision-tree": [
    { id: "d0", label: "Pick export mode", techLabel: "exportMode()", sublabel: "Decision", role: "Decision", risk: "low", branch: "root" },
    { id: "d1", label: "Panel only", sublabel: "Live view", role: "Choice", risk: "low", branch: "yes" },
    { id: "d2", label: "HTML export", sublabel: "Offline file", role: "Choice", risk: "low", branch: "no" },
    { id: "d3", label: "Both", sublabel: "Stage 1/2", role: "Choice", risk: "medium", branch: "no" }
  ]
};

function grammarDebrief(grammar) {
  return {
    responseType: "implementation",
    tldrHeadline: "Export parity turn for the grammar.",
    xray: {
      plain: { headline: "Export keeps the HUD look offline." },
      tech: {
        headline: "panel.html and debrief-engine.mjs share the export contract.",
        symbols: ["panel.html"],
        paths: ["scripts/debrief-engine.mjs"],
        commands: ["node --test tests/export-parity.test.mjs"],
        exitCodes: [0],
        proofLines: ["node --test tests/export-parity.test.mjs (exit 0)"]
      }
    },
    diagramSpec: {
      grammar,
      title: `${grammar} export flow`,
      nodes: GRAMMAR_NODE_FIXTURES[grammar],
      edges: [],
      ...(grammar === "subway-map"
        ? {
            groups: [
              { id: "hud", label: "Cockpit HUD", lane: "hud" },
              { id: "blocks", label: "Micro Blocks", lane: "blocks" }
            ]
          }
        : {})
    },
    choices:
      grammar === "decision-tree"
        ? [
            {
              id: "choice-a",
              key: "A",
              title: "Ship the offline export",
              plainSubtext: "Works without network.",
              techSubtext: "Zero fetch calls.",
              messagePrompt: "Ship the offline export.",
              tradeOffs: [{ label: "Clarity", score: 90 }]
            },
            {
              id: "choice-b",
              key: "B",
              title: "Panel-only view",
              plainSubtext: "Live updates.",
              techSubtext: "Needs the MCP bridge.",
              messagePrompt: "Keep panel only.",
              tradeOffs: [{ label: "Clarity", score: 45 }]
            }
          ]
        : [],
    waitingOnYou: {
      state: "choice",
      label: "Pick a Choice",
      prompt: "Pick one export mode to proceed.",
      chips: [
        { id: "wait-yes", key: "1", label: "Yes", messagePrompt: "Yes, ship it.", primary: true },
        { id: "wait-no", key: "2", label: "No", messagePrompt: "No, wait." }
      ]
    },
    proofClaims: [
      { claim: "Export tests pass.", evidence: "node --test", status: "verified" },
      { claim: "Old claim unproven.", evidence: "none", status: "unverified" }
    ],
    uncertaintyAudit: [{ area: "Grammar parity", reason: "Check each grammar offline.", riskLevel: "medium" }],
    complexity: { level: "complex", score: 5, reason: "Multi-block export turn" },
    explainerScenes: [
      { title: "Trace the export", narration: "Follow the flow from panel to file.", highlightNodeIds: ["s3"], durationSec: 7 },
      { title: "Verify offline", narration: "Open the file with the network off.", highlightNodeIds: [], durationSec: 7 }
    ],
    lessonsLearned: [{ title: "Escape before export", summary: "Escape raw text before any markup interpolation." }]
  };
}

function buildGrammarArtifact(grammar) {
  return generateStandaloneHtmlArtifact(buildPanelStateFixture({ debrief: grammarDebrief(grammar) }));
}

// ---------------------------------------------------------------------------
// Minimal offline DOM: parses the static artifact markup, then executes the
// inline script in a vm sandbox with no network globals.
// ---------------------------------------------------------------------------
function unescapeEntities(text) {
  return String(text)
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

const VOID_TAGS = new Set(["meta", "link", "input", "br", "hr", "img"]);

function parseMarkupInto(parent, markup) {
  const stack = [parent];
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*(\/?)>/g;
  let lastIndex = 0;
  let match;
  while ((match = tagRe.exec(markup)) !== null) {
    const text = markup.slice(lastIndex, match.index);
    if (text.trim()) stack[stack.length - 1].appendText(text);
    lastIndex = tagRe.lastIndex;
    const [full, tagName, attrText, selfClose] = match;
    if (full.startsWith("</")) {
      const closeIdx = stack.map((el) => el.tagName).lastIndexOf(tagName);
      if (closeIdx > 0) stack.length = closeIdx;
      continue;
    }
    const el = parent.ownerDocument.createElement(tagName);
    for (const attr of attrText.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
      el.setAttribute(attr[1], unescapeEntities(attr[2] ?? ""));
    }
    stack[stack.length - 1].appendChild(el);
    if (!selfClose && !VOID_TAGS.has(tagName)) stack.push(el);
  }
  const trailing = markup.slice(lastIndex);
  if (trailing.trim()) stack[stack.length - 1].appendText(trailing);
}

function makeClassList(el) {
  const set = new Set();
  const sync = () => {
    const arr = Array.from(set);
    el._className = arr.join(" ");
  };
  return {
    add: (...cls) => {
      cls.forEach((c) => set.add(c));
      sync();
    },
    remove: (...cls) => {
      cls.forEach((c) => set.delete(c));
      sync();
    },
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) set.delete(c);
        else set.add(c);
      } else if (force) set.add(c);
      else set.delete(c);
      sync();
      return set.has(c);
    },
    contains: (c) => set.has(c),
    toArray: () => Array.from(set)
  };
}

function createMiniDomDocument() {
  const elements = new Map();
  let activeEl = null;
  const canvasOps = [];
  const scrolledIds = [];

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

  const doc = {
    _elements: elements,
    canvasOps,
    getActiveElement: () => activeEl,
    getElementById(id) {
      if (elements.has(id)) return elements.get(id);
      const found = walk(documentElement, (el) => el.id === id ? el : null);
      if (found) {
        elements.set(id, found);
        return found;
      }
      const created = doc.createElement("div");
      created.id = id;
      elements.set(id, created);
      return created;
    },
    createElement(tagName = "div") {
      const el = {
        tagName: String(tagName).toLowerCase(),
        id: "",
        ownerDocument: null,
        _className: "",
        _text: "",
        _children: [],
        _rawInnerHtml: "",
        style: {},
        listeners: new Map(),
        classList: null
      };
      el.classList = makeClassList(el);
      Object.defineProperty(el, "className", {
        get: () => el._className,
        set: (val) => {
          el._className = String(val ?? "");
          const list = el._className.split(/\s+/).filter(Boolean);
          el.classList.remove(...el.classList.toArray().filter((c) => !list.includes(c)));
          el.classList.add(...list.filter((c) => !el.classList.contains(c)));
        }
      });
      Object.defineProperty(el, "innerHTML", {
        get: () => el._rawInnerHtml,
        set: (val) => {
          el._rawInnerHtml = String(val ?? "");
          el._children = [];
          el._text = "";
          if (el.ownerDocument) parseMarkupInto(el, el._rawInnerHtml);
        }
      });
      Object.defineProperty(el, "textContent", {
        get: () =>
          el._text +
          el._children
            .map((c) => c.textContent)
            .join(""),
        set: (val) => {
          el._text = String(val ?? "");
          el._children = [];
          el._rawInnerHtml = escapeMinimal(el._text);
        }
      });
      el.setAttribute = (name, val) => {
        el._attrs.set(name, String(val));
        if (name === "class") el.className = String(val);
        if (name === "id") el.id = String(val);
      };
      el.getAttribute = (name) => (el._attrs.has(name) ? el._attrs.get(name) : null);
      el.removeAttribute = (name) => {
        el._attrs.delete(name);
      };
      el.hasAttribute = (name) => el._attrs.has(name);
      el._attrs = new Map();
      el.appendChild = (child) => {
        el._children.push(child);
        return child;
      };
      el.appendText = (text) => {
        el._text += unescapeEntities(text);
      };
      el.addEventListener = (type, fn) => {
        if (!el.listeners.has(type)) el.listeners.set(type, []);
        el.listeners.get(type).push(fn);
      };
      el.dispatchEvent = (ev) => {
        const evt = { target: el, preventDefault() {}, ...ev };
        for (const fn of el.listeners.get(ev.type) || []) fn.call(el, evt);
      };
      el.focus = () => {
        activeEl = el;
      };
      el.scrollIntoView = () => {
        scrolledIds.push(el.id);
      };
      el.querySelectorAll = (selector) => walkAll(el, selector);
      el.getContext = () => (el.id === "sceneCanvas" ? recordingCtx : null);
      return el;
    }
  };
  el_ownerDocument_fixup();

  function el_ownerDocument_fixup() {
    const origCreate = doc.createElement.bind(doc);
    doc.createElement = (tagName) => {
      const el = origCreate(tagName);
      el.ownerDocument = doc;
      return el;
    };
  }

  const documentElement = doc.createElement("html");
  const body = doc.createElement("body");
  documentElement.appendChild(body);
  doc.documentElement = documentElement;
  doc.body = body;
  elements.set("__html__", documentElement);
  elements.set("__body__", body);

  function walk(root, visit) {
    for (const child of root._children) {
      const found = visit(child) || walk(child, visit);
      if (found) return found;
    }
    return null;
  }

  function walkAll(root, selector) {
    const out = [];
    const wantsClass = selector.startsWith(".");
    const wantsId = selector.startsWith("#");
    const plain = wantsClass ? selector.slice(1) : wantsId ? selector.slice(1) : selector.toLowerCase();
    (function descend(el) {
      for (const child of el._children) {
        if (wantsClass && child.classList.contains(plain)) out.push(child);
        else if (wantsId && child.id === plain) out.push(child);
        else if (!wantsClass && !wantsId && child.tagName === plain) out.push(child);
        descend(child);
      }
    })(root);
    return out;
  }

  return { doc, documentElement, body, canvasOps, scrolledIds, getActiveElement: () => activeEl };
}

function escapeMinimal(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * "Open" an exported artifact offline: parse its static markup and run the
 * inline script in a vm sandbox that deliberately exposes no network APIs.
 */
function openArtifactOffline(artifactHtml, { theme = "dark", clipboardAvailable = true } = {}) {
  const scriptSource = extractInlineScript(artifactHtml);
  const styleText = extractStyleContent(artifactHtml);
  const darkRaw = parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/);
  const lightRaw = parseCssBlockVars(
    styleText,
    /@media \(prefers-color-scheme: light\)\s*\{\s*:root\s*\{([\s\S]*?)\}/
  );
  const dark = resolveCssAliases(darkRaw);
  const light = resolveCssAliases({ ...darkRaw, ...lightRaw });
  let currentTable = theme === "light" ? light : dark;

  const { doc, body, canvasOps, scrolledIds, getActiveElement } = createMiniDomDocument();

  // Parse the static body markup (script tag stripped) into the mini DOM and
  // carry the opening <body> attributes (data-xray-mode) onto the body node.
  const bodyMatch = artifactHtml.match(/<body([^>]*)>([\s\S]*)<\/body>/);
  assert.ok(bodyMatch, "artifact must have a <body>");
  for (const attr of bodyMatch[1].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
    body.setAttribute(attr[1], unescapeEntities(attr[2] ?? ""));
  }
  const staticBodyHtml = bodyMatch[2].replace(/<script>[\s\S]*?<\/script>/, "");
  parseMarkupInto(body, staticBodyHtml);

  const mediaListeners = [];
  const copiedTexts = [];
  const sandbox = {
    document: doc,
    setTimeout: () => 1,
    clearTimeout() {},
    navigator: clipboardAvailable
      ? {
          clipboard: {
            writeText(text) {
              copiedTexts.push(String(text));
              return Promise.resolve();
            }
          }
        }
      : {},
    getComputedStyle() {
      return {
        getPropertyValue(prop) {
          return currentTable[prop] || "";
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
  vm.runInContext(scriptSource, vm.createContext(sandbox));

  return {
    doc,
    body,
    canvasOps,
    scrolledIds,
    copiedTexts,
    getActiveElement,
    elements: doc._elements,
    getElementById: (id) => doc.getElementById(id),
    setTheme(nextTheme) {
      currentTable = nextTheme === "light" ? light : dark;
      theme = nextTheme;
    },
    fireMediaChange() {
      for (const fn of mediaListeners) fn({ matches: currentTable === light });
    }
  };
}

/** Write artifacts to disk, then read the bytes back — a real file open. */
function exportGrammarArtifactsToDisk() {
  const dir = mkdtempSync(join(tmpdir(), "vibe-debrief-6-6-"));
  const files = {};
  for (const grammar of GRAMMARS) {
    const html = buildGrammarArtifact(grammar);
    const filePath = join(dir, `export-${grammar}.html`);
    writeFileSync(filePath, html, "utf8");
    files[grammar] = { filePath, html: readFileSync(filePath, "utf8") };
  }
  return { dir, files };
}

describe("Story 6.6 — standalone HTML export parity (5 grammars, offline)", () => {
  it("writes the 5 grammar exports to disk, then opens each offline with a local X-Ray toggle and zero network", () => {
    const { dir, files } = exportGrammarArtifactsToDisk();
    try {
      for (const grammar of GRAMMARS) {
        const { filePath, html } = files[grammar];

        // Offline contract on the file bytes: no external URLs, no external
        // script/link, no dynamic evaluation, no network APIs in the script.
        assert.equal(/https?:\/\//.test(html), false, `${grammar} export must have zero external URLs`);
        assert.equal(/<script[^>]+src=/i.test(html), false, `${grammar} export must not load external scripts`);
        assert.equal(/<link\b/i.test(html), false, `${grammar} export must not load external stylesheets`);
        const scriptSource = extractInlineScript(html);
        assert.equal(scriptSource.includes("fetch("), false, `${grammar} script must not call fetch`);
        assert.equal(/XMLHttpRequest|sendBeacon/i.test(scriptSource), false, `${grammar} script must not use XHR/sendBeacon`);
        assert.equal(html.includes("eval("), false);
        assert.equal(html.includes("new Function"), false);

        // Open the file offline (vm sandbox has no network globals at all).
        const run = openArtifactOffline(html);
        const toggle = run.getElementById("btnXrayToggle");
        assert.ok(toggle, `${grammar} export must contain the X-Ray toggle button`);
        assert.equal(toggle.getAttribute("aria-pressed"), "false");
        assert.equal(run.body.getAttribute("data-xray-mode"), "plain");

        toggle.dispatchEvent({ type: "click" });
        assert.equal(run.body.getAttribute("data-xray-mode"), "tech", `${filePath}: toggle must switch body to tech mode`);
        assert.equal(toggle.getAttribute("data-mode"), "tech");
        assert.equal(toggle.getAttribute("aria-pressed"), "true");
        assert.match(toggle.textContent, /Tech/);

        toggle.dispatchEvent({ type: "click" });
        assert.equal(run.body.getAttribute("data-xray-mode"), "plain");
        assert.equal(toggle.getAttribute("aria-pressed"), "false");
        assert.match(toggle.textContent, /Plain/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("renders each grammar with a 460-wide viewBox, dash-flow kinetic edges, and grammar-specific structure", () => {
    const { dir, files } = exportGrammarArtifactsToDisk();
    try {
      for (const grammar of GRAMMARS) {
        const run = openArtifactOffline(files[grammar].html);
        const svg = run.getElementById("diagramSvg");
        const markup = svg.innerHTML;

        // 5-grammar diagramSpec contract: viewBoxWidth 460, <= 6 nodes, edges.
        assert.match(
          svg.getAttribute("viewBox") || "",
          new RegExp(`^0 0 460 \\d+$`),
          `${grammar} export SVG must keep the 460-wide viewBox`
        );
        const dnodeCount = svg.querySelectorAll(".dnode").length;
        assert.ok(dnodeCount >= 1 && dnodeCount <= 6, `${grammar} export must render 1..6 nodes`);
        assert.match(markup, /class="dash-flow"/, `${grammar} export edges must be kinetic dash-flow`);
        assert.match(markup, /url\(#vd-arrow/, `${grammar} export edges must use token arrow markers`);

        // Dual-coded SVG node titles (Plain <-> Tech tspan contract).
        assert.match(
          markup,
          /<text class="xray-dual"[^>]*><tspan class="xray-plain">[^<]+<\/tspan><tspan class="xray-tech">[^<]+<\/tspan><\/text>/,
          `${grammar} export node titles must be dual-coded`
        );

        // Grammar-specific structure (ported panel geometry).
        if (grammar === "sequence") {
          assert.match(markup, /stroke-dasharray="3 3"/, "sequence must draw dashed actor lifelines");
        } else if (grammar === "before-after") {
          assert.match(markup, />BEFORE</, "before-after must label the before lane");
          assert.match(markup, />AFTER</, "before-after must label the after lane");
          assert.doesNotMatch(
            markup,
            /<line [^>]*data-lane-bridge/,
            "before-after must never bridge the lanes (AD-14)"
          );
        } else if (grammar === "decision-tree") {
          assert.equal(dnodeCount, 4, "decision-tree must render root + 3 branch leaves");
          const rootBox = markup.match(/<g class="dnode"[^>]*data-id="d0"/);
          assert.ok(rootBox, "decision-tree must render the root node");
        } else if (grammar === "subway-map") {
          assert.match(markup, /r="3\.8"/, "subway-map must draw station dots");
          assert.match(
            markup,
            />COCKPIT HUD<|>MICRO BLOCKS</,
            "subway-map must label grouped layer tracks"
          );
        } else if (grammar === "flow-diff") {
          assert.match(markup, /width="3\.5"/, "flow-diff must draw left-accent bars");
        }

        // Keyboard node inspector still works in the grammar builder.
        // (renderDiagram() re-renders on selection, so re-query afterwards.)
        const firstNode = svg.querySelectorAll(".dnode")[0];
        firstNode.dispatchEvent({ type: "keydown", key: "Enter" });
        const inspector = run.getElementById("nodeInspector");
        assert.equal(inspector.classList.contains("has-selection"), true, `${grammar} Enter must select the node`);
        const nodesAfter = svg.querySelectorAll(".dnode");
        assert.equal(nodesAfter[0].getAttribute("aria-pressed"), "true");
        assert.equal(
          run.getActiveElement()?.getAttribute("data-id"),
          nodesAfter[0].getAttribute("data-id"),
          `${grammar} keyboard selection must focus the selected node`
        );
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("re-styles SVG and Canvas with Field Desk Light tokens when prefers-color-scheme flips at runtime", () => {
    const { dir, files } = exportGrammarArtifactsToDisk();
    try {
      for (const grammar of GRAMMARS) {
        const run = openArtifactOffline(files[grammar].html, { theme: "dark" });
        const svg = run.getElementById("diagramSvg");
        assert.ok(svg.innerHTML.includes("#38bdf8"), `${grammar} dark SVG must use the accent token`);

        const mark = run.canvasOps.length;
        run.setTheme("light");
        run.fireMediaChange();

        assert.ok(svg.innerHTML.includes("#0284c7"), `${grammar} light SVG must re-render with the light accent`);
        assert.ok(svg.innerHTML.includes("#ffffff"), `${grammar} light SVG must use the light card fill`);
        assert.equal(svg.innerHTML.includes("#38bdf8"), false, `${grammar} light SVG must not leak the dark accent`);
        assert.equal(svg.innerHTML.includes("#182130"), false, `${grammar} light SVG must not leak the dark card fill`);

        const freshOps = run.canvasOps.slice(mark).map((o) => o.style);
        assert.ok(freshOps.length > 0, `${grammar} media change must re-draw the Canvas tour`);
        assert.ok(freshOps.includes("#f1ece1"), `${grammar} canvas must re-draw with the light stage token`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the embedded DATA payload JSON-valid with \\u003c escaping on hostile input", () => {
    const hostileTag = '<img src=x onerror="alert(1)">';
    const html = generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: {
          tldrHeadline: `Headline ${hostileTag}`,
          diagramSpec: {
            grammar: "flow-diff",
            title: "Hostile export",
            nodes: [
              { id: `node-${hostileTag}`, label: hostileTag, techLabel: "tech", sublabel: "Sub", role: "Role", risk: "high" },
              { id: "safe", label: "Safe", role: "Logic", risk: "low" }
            ],
            edges: []
          },
          waitingOnYou: {
            state: "reply",
            prompt: `Reply ${hostileTag}`,
            chips: [{ id: `chip-${hostileTag}`, label: "Yes", messagePrompt: "Yes." }]
          }
        }
      })
    );

    const dataLine = html.split("\n").find((line) => line.includes("var DATA ="));
    assert.ok(dataLine, "artifact must embed a DATA payload");
    assert.equal(dataLine.includes("<"), false, "DATA payload must escape every < as \\u003c");
    const payload = JSON.parse(dataLine.trim().replace(/^var DATA = /, "").replace(/;$/, ""));
    assert.equal(payload.diagram.grammar, "flow-diff");
    assert.equal(payload.waiting.state, "reply");

    // The escaped payload still parses and renders offline without injection.
    assert.equal(/<img\b/i.test(html), false, "hostile markup must never appear unescaped in the artifact file");
    const run = openArtifactOffline(html);
    const svg = run.getElementById("diagramSvg");
    assert.equal(/<img\b/i.test(svg.innerHTML), false, "hostile node markup must stay escaped in the SVG");
    assert.ok(
      svg.innerHTML.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"),
      "hostile node label must render escaped inside the SVG markup"
    );
    // The offline waiting chip still binds and reports its prompt safely.
    const chips = run.getElementById("waitingChipsRow").querySelectorAll(".action-chip");
    assert.equal(chips.length, 1, "hostile chip id must still render one offline chip");
    chips[0].dispatchEvent({ type: "click" });
    assert.equal(chips[0].classList.contains("selected"), true);
    assert.match(run.getElementById("waitOfflineNote").textContent, /Yes\./);
  });

  it("microBlocks work locally offline: choice pick, proof pill expand, waiting chip note, scene pill jump", () => {
    const html = buildGrammarArtifact("decision-tree");
    const run = openArtifactOffline(html);

    // 10s Radar statics: verdict, verification counts, waiting badge.
    assert.equal(run.getElementById("radarVerdictPill").textContent, "Built");
    assert.match(run.getElementById("radarVerifyCount").textContent, /1 verified · 1 unverified/);
    assert.ok(run.getElementById("radarWaitingStrip"));
    assert.match(run.body.textContent, /Pick a Choice/);

    // Choice grid: local pick (no chat dispatch offline).
    const choices = run.getElementById("choiceGrid").querySelectorAll(".choice-item");
    assert.equal(choices.length, 2, "decision-tree fixture must render the 2 choices");
    assert.ok(
      run.getElementById("choiceGrid").querySelectorAll(".tbar-track").length >= 2,
      "choice grid must render 34x4px trade-off bars"
    );
    choices[0].dispatchEvent({ type: "click" });
    assert.equal(choices[0].classList.contains("picked"), true, "clicked choice must be picked locally");
    assert.equal(choices[0].getAttribute("aria-pressed"), "true");
    assert.equal(choices[1].getAttribute("aria-pressed"), "false");
    assert.match(run.getElementById("choicePickedPill").textContent, /Selected: A/);
    assert.equal(run.getElementById("choicePickedPill").hasAttribute("hidden"), false);

    // Proof pills: expand/collapse the proof-detail locally.
    const pill = run.getElementById("proofPillRow").querySelectorAll(".proof-pill")[0];
    const detail = run.getElementById("proofDetail-0");
    assert.equal(detail.classList.contains("open"), false);
    pill.dispatchEvent({ type: "click" });
    assert.equal(detail.classList.contains("open"), true);
    assert.equal(pill.getAttribute("aria-expanded"), "true");
    pill.dispatchEvent({ type: "click" });
    assert.equal(detail.classList.contains("open"), false);
    assert.equal(pill.getAttribute("aria-expanded"), "false");

    // Waiting chips: local selection + honest offline note with the prompt.
    const chips = run.getElementById("waitingChipsRow").querySelectorAll(".action-chip");
    assert.equal(chips.length, 2);
    chips[0].dispatchEvent({ type: "click" });
    assert.equal(chips[0].classList.contains("selected"), true);
    assert.equal(chips[0].getAttribute("aria-pressed"), "true");
    assert.equal(chips[1].getAttribute("aria-pressed"), "false");
    const note = run.getElementById("waitOfflineNote");
    assert.equal(note.hasAttribute("hidden"), false);
    assert.match(note.textContent, /Offline export — send this reply from the live panel: Yes, ship it\./);

    // Canvas tour scene pills: jump to scene 2 and sync the active pill.
    const pills = run.getElementById("explainerScenePills").querySelectorAll(".scene-pill");
    assert.equal(pills.length, 2);
    assert.equal(pills[0].classList.contains("active"), true);
    pills[1].dispatchEvent({ type: "click" });
    assert.equal(pills[1].classList.contains("active"), true, "clicked scene pill must become active");
    assert.equal(pills[0].classList.contains("active"), false);
    assert.equal(pills[1].getAttribute("aria-pressed"), "true");
    assert.match(run.getElementById("sceneCaption").textContent, /Open the file with the network off\./);

    // Play/Pause buttons keep aria-pressed parity.
    const play = run.getElementById("btnPlayScene");
    const pause = run.getElementById("btnPauseScene");
    play.dispatchEvent({ type: "click" });
    assert.equal(play.getAttribute("aria-pressed"), "true");
    assert.equal(pause.getAttribute("aria-pressed"), "false");
    pause.dispatchEvent({ type: "click" });
    assert.equal(play.getAttribute("aria-pressed"), "false");
    assert.equal(pause.getAttribute("aria-pressed"), "true");

    // Keyboard navigation (ArrowRight/ArrowLeft/Home/End) & roving tabindex on scene pills.
    const pillsRow = run.getElementById("explainerScenePills");
    pillsRow.dispatchEvent({ type: "keydown", key: "Home", preventDefault() {} });
    assert.equal(pillsRow.querySelectorAll(".scene-pill")[0].getAttribute("tabindex"), "0");
    assert.equal(pillsRow.querySelectorAll(".scene-pill")[1].getAttribute("tabindex"), "-1");
    pillsRow.dispatchEvent({ type: "keydown", key: "ArrowRight", preventDefault() {} });
    assert.equal(pillsRow.querySelectorAll(".scene-pill")[1].classList.contains("active"), true);
    assert.equal(pillsRow.querySelectorAll(".scene-pill")[1].getAttribute("tabindex"), "0");
    assert.equal(run.getActiveElement()?.getAttribute("data-scene-idx"), "1");
    pillsRow.dispatchEvent({ type: "keydown", key: "ArrowLeft", preventDefault() {} });
    assert.equal(pillsRow.querySelectorAll(".scene-pill")[0].classList.contains("active"), true);
    pillsRow.dispatchEvent({ type: "keydown", key: "End", preventDefault() {} });
    assert.equal(pillsRow.querySelectorAll(".scene-pill")[1].classList.contains("active"), true);
  });

  it("enforces Field Desk Light semantic wash overrides and renders unclear-box on low-confidence exports", () => {
    const html = generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: {
          tldrHeadline: "Low confidence export.",
          heuristicConfidence: 0.4,
          rawQuote: "Unstructured output <script>alert(1)</script>"
        }
      })
    );
    assert.match(html, /id="microBlockUnclear"/);
    assert.match(html, /Confidence 40%/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.equal(html.includes("<script>alert(1)</script>"), false);
    assert.match(html, /@media\s*\(prefers-color-scheme:\s*light\)[\s\S]*?\.wait-badge[\s\S]*?\.pill\.grammar[\s\S]*?\.missing-banner strong[\s\S]*?color:var\(--text-primary\)/);
    // Light-mode semantic wash overrides must appear after base component rules so CSS cascade applies cleanly.
    const styleBlock = extractStyleContent(html);
    const baseWaitIdx = styleBlock.lastIndexOf(".wait-badge.none {");
    const baseSymIdx = styleBlock.lastIndexOf(".sym {");
    const washLightIdx = styleBlock.lastIndexOf("@media (prefers-color-scheme: light)");
    assert.ok(washLightIdx > baseWaitIdx && washLightIdx > baseSymIdx, "light semantic wash block must follow base .wait-badge.none and .sym rules");
    const washSlice = styleBlock.slice(washLightIdx);
    for (const sel of [".sym", ".wait-badge.none", ".wait-badge.blocked", ".wait-badge.choice", ".wait-badge.action", ".wait-badge.reply"]) {
      assert.ok(washSlice.includes(sel), `light semantic wash block must include ${sel}`);
    }
  });

  it("shares the X-Ray CSS-only swap contract with the panel (body[data-xray-mode] rules + pre-bound spans)", () => {
    const html = buildGrammarArtifact("sequence");
    assert.match(html, /<body data-xray-mode="plain">/);
    assert.match(html, /\.xray-dual > \.xray-plain \{ display:inline; \}/);
    assert.match(html, /\.xray-dual > \.xray-tech \{ display:none; \}/);
    assert.match(html, /body\[data-xray-mode="tech"\] \.xray-dual > \.xray-plain \{ display:none; \}/);
    assert.match(html, /body\[data-xray-mode="tech"\] \.xray-dual > \.xray-tech \{ display:inline; \}/);
    // Every dual-coded pair is pre-bound before the toggle (no re-render).
    const plainSpans = (html.match(/class="xray-plain"/g) || []).length;
    const techSpans = (html.match(/class="xray-tech"/g) || []).length;
    assert.ok(plainSpans >= 5, "export must pre-bind multiple xray-plain representations");
    assert.equal(techSpans, plainSpans, "every xray-plain must have a matching xray-tech");
    // Kinetic dash-flow animation exists and reduced motion disables it.
    assert.match(html, /@keyframes flowDash/);
    assert.match(html, /\.dash-flow \{ stroke-dasharray:5 4; animation:flowDash 1\.4s linear infinite; \}/);
    assert.match(html, /@media \(prefers-reduced-motion: reduce\)[^}]*animation:none !important/);
  });
});

// ============================================================================
// Story 7.3 — Mandatory 3-column Stage 2 HTML fallback & missing-banner (AD-17).
// export_html({ conceptSlug, targetPlugin }) must render the stage2-popout grid
// (How It Works / Key Trade-off / In Your Codebase), floating telemetry pill,
// and amber missing-banner with an Install CTA — fully offline.
// ============================================================================

describe("Story 7.3 — Stage 2 missing-plugin HTML fallback export", () => {
  const stage2Concepts = [
    {
      slug: "sse-stream",
      label: "SSE Stream",
      techSymbol: "EventSource",
      targetPlugin: "visualize",
      stage1: {
        definition: "Server pushes live text chunks over one HTTP connection.",
        analogy: "Like a radio broadcast you tune into once.",
        microVisualSpec: { type: "loop-3node", nodes: ["Client", "Stream", "Chunk"] }
      },
      stage2: {
        howItWorks: "Client opens EventSource, server keeps connection open, writes SSE frames.",
        keyTradeOff: "Simplicity vs bidirectional. SSE is simpler than WebSockets but one-directional.",
        inYourCodebase: "Look for EventSource constructor calls in frontend code."
      },
      stage2Prompt: "Diagram the SSE request lifecycle."
    }
  ];

  function stage2Artifact(options, debriefOverrides = {}) {
    return generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: {
          concepts: stage2Concepts,
          touchedFiles: ["scripts/debrief-engine.mjs"],
          ...debriefOverrides
        }
      }),
      options
    );
  }

  it("renders the 3-column stage2-popout grid from the matched concept stage2 with missing-banner, Install CTA, and telemetry pill", () => {
    const html = stage2Artifact({ conceptSlug: "sse-stream", targetPlugin: "visualize" });

    assert.match(html, /id="stage2Popout"/);
    assert.match(html, /class="stage2-popout"/);
    assert.match(html, /<h3>How It Works<\/h3>/);
    assert.match(html, /<h3>Key Trade-off<\/h3>/);
    assert.match(html, /<h3>In Your Codebase<\/h3>/);
    assert.match(html, /Client opens EventSource, server keeps connection open, writes SSE frames\./);
    assert.match(html, /Simplicity vs bidirectional\./);
    assert.match(html, /Look for EventSource constructor calls in frontend code\./);
    assert.match(html, /SSE Stream/);
    assert.match(html, /Interactive Gen UI/);

    // missing-banner + Install CTA + floating telemetry pill
    assert.match(html, /id="missingBanner"/);
    assert.match(html, /class="missing-banner"/);
    assert.match(html, /is not installed/);
    assert.match(html, /id="btnInstallPluginExport"[^>]*>Install visualize<\/button>/);
    assert.match(html, /id="stage2TelemetryPill"/);
    assert.match(html, /class="telemetry-pill"/);
    assert.match(html, /--telemetry-pill-bg:#0c111ad6/);
  });

  it("synthesizes the 3 columns from the debrief plan/result/consequences when conceptSlug is null", () => {
    const html = stage2Artifact({ conceptSlug: null, targetPlugin: "excalidraw" });

    assert.match(html, /id="stage2Popout"/);
    // buildDebriefFixture implementationReport drives the synthesized columns.
    assert.match(html, /<div class="stage2-deep-card how"><h3>How It Works<\/h3><div>Keep the change small\.<\/div><\/div>/);
    assert.match(html, /<div class="stage2-deep-card trade"><h3>Key Trade-off<\/h3><div>No breaking change\.<\/div><\/div>/);
    assert.match(html, /scripts\/debrief-engine\.mjs/);
    assert.match(html, /The view renders\./);
    // Concept stage2 copy must NOT leak into the null-slug fallback.
    assert.equal(html.includes("Client opens EventSource"), false);
    assert.match(html, /Install excalidraw/);
  });

  it("falls back to debrief synthesis when conceptSlug does not match any concept", () => {
    const html = stage2Artifact({ conceptSlug: "no-such-concept", targetPlugin: "vectorcraft" });
    assert.match(html, /id="stage2Popout"/);
    assert.match(html, /Keep the change small\./);
    assert.equal(html.includes("Client opens EventSource"), false);
  });

  it("keeps the plain export unchanged when no targetPlugin is passed (backward compatibility)", () => {
    const html = stage2Artifact({});
    assert.equal(html.includes('id="stage2Popout"'), false);
    assert.equal(html.includes('id="missingBanner"'), false);
    assert.equal(html.includes('class="stage2-deep-card'), false);
  });

  it("escapes hostile concept stage2 strings before HTML interpolation", () => {
    const html = generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: {
          concepts: [
            {
              slug: "xss",
              label: "<img src=x onerror=alert(1)>",
              targetPlugin: "designcraft",
              stage2: {
                howItWorks: "<script>alert(1)</script>",
                keyTradeOff: "\"><svg onload=alert(2)>",
                inYourCodebase: "safe"
              }
            }
          ]
        }
      }),
      { conceptSlug: "xss", targetPlugin: "designcraft" }
    );
    assert.equal(html.includes("<script>alert(1)</script>"), false);
    assert.equal(html.includes("<img src=x"), false);
    assert.equal(html.includes("<svg onload=alert(2)>"), false);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  });

  it("opens offline: Install CTA reveals the local note with zero network and zero eval", () => {
    const html = stage2Artifact({ conceptSlug: "sse-stream", targetPlugin: "visualize" });

    assert.equal(/https?:\/\//.test(html), false, "fallback export must have zero external URLs");
    assert.equal(/<script[^>]+src=/i.test(html), false);
    assert.equal(/<link\b/i.test(html), false);
    assert.equal(html.includes("eval("), false);
    assert.equal(html.includes("new Function"), false);
    const scriptSource = extractInlineScript(html);
    assert.equal(scriptSource.includes("fetch("), false);
    assert.equal(/XMLHttpRequest|sendBeacon/i.test(scriptSource), false);

    const run = openArtifactOffline(html);
    const installBtn = run.getElementById("btnInstallPluginExport");
    assert.ok(installBtn, "offline artifact must contain the Install CTA");
    const note = run.getElementById("installOfflineNote");
    assert.ok(note, "offline artifact must contain the install note");
    assert.ok(note.hasAttribute("hidden"), "note starts hidden");

    installBtn.dispatchEvent({ type: "click" });
    assert.equal(note.hasAttribute("hidden"), false, "Install CTA must reveal the offline note locally");

    // The 3-column grid and telemetry pill survive the offline DOM parse.
    assert.ok(run.getElementById("stage2Popout"));
    assert.ok(run.getElementById("missingBanner"));
    assert.ok(run.getElementById("stage2TelemetryPill"));
    assert.equal(run.body.querySelectorAll(".stage2-deep-card").length, 3);
  });

  it("hides the analogy box when realWorldAnalogy is empty and enforces light-wash contrast & narrow-viewport wrapping", () => {
    const withoutAnalogy = generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: {
          realWorldAnalogy: ""
        }
      })
    );
    assert.equal(withoutAnalogy.includes('class="analogy"'), false, "empty realWorldAnalogy must not render an empty analogy box");

    const withAnalogy = generateStandaloneHtmlArtifact(
      buildPanelStateFixture({
        debrief: {
          realWorldAnalogy: "Like a circuit breaker guarding a branch line."
        }
      })
    );
    assert.match(withAnalogy, /<div class="analogy"><strong>💡 Picture It Like This:<\/strong> Like a circuit breaker guarding a branch line\.<\/div>/);
    assert.match(withAnalogy, /@media\s*\(prefers-color-scheme:\s*light\)[\s\S]*?\.pill\.bug\s*\{\s*color:var\(--text-primary\)/);
    assert.match(withAnalogy, /@media\s*\(prefers-color-scheme:\s*light\)[\s\S]*?\.action-chip:hover[\s\S]*?color:var\(--text-primary\)/);
    assert.match(withAnalogy, /\.inspector\s*\{[^}]*overflow-wrap:anywhere/);
    assert.match(withAnalogy, /\.chip\s*\{[^}]*max-width:100%;\s*overflow-wrap:anywhere;\s*text-align:left/);
  });
});

// ============================================================================
// Story 17.2 — Standalone offline HTML export parity & wired export triggers
// ============================================================================

describe("Story 17.2 — Standalone offline HTML export parity & wired triggers", () => {
  function buildWideBriefFixture(overrides = {}) {
    const base = buildPanelStateFixture({
      projectName: "vibe-atlas",
      debrief: {
        tldrHeadline: "Added retry backoff and queue guard.",
        touchedFiles: ["src/backoff.mjs", "src/retryQueue.mjs"],
        diagramSpec: {
          grammar: "flow-diff",
          title: "Retry Pipeline",
          nodes: [
            { id: "n1", label: "backoff.mjs", sublabel: "src", role: "Core Logic / Service", file: "src/backoff.mjs", risk: "medium" },
            { id: "n2", label: "retryQueue.mjs", sublabel: "src", role: "State / ViewModel", file: "src/retryQueue.mjs", risk: "low" }
          ],
          edges: [{ id: "e1", from: "n2", to: "n1", stepNumber: 1, label: "imports", risk: "low" }]
        }
      }
    });
    return {
      ...base,
      repoOverview: {
        repoName: "vibe-atlas",
        branch: "main",
        shortHash: "a1b2c3d",
        anchorLabel: "main · a1b2c3d",
        summary: "Background queue service with bounded exponential backoff.",
        freshness: { status: "live", stale: false }
      },
      changeInspector: {
        schemaVersion: 1,
        mode: "working-tree",
        badge: { kind: "working-tree", label: "Working tree · 2 files" },
        freshness: { status: "live", stale: false },
        defaultSelection: { filePath: "src/backoff.mjs", nodeId: "n1" },
        notches: {
          plainWhy: {
            label: "Plain Why",
            headline: "Caps retry delay before re-queuing jobs.",
            bullets: [
              {
                id: "b1",
                label: "backoff.mjs",
                text: "Bounds exponential delay at 6 attempts.",
                anchor: { filePath: "src/backoff.mjs", line: 2, ref: "src/backoff.mjs:2", symbol: "computeDelay" },
                relatedFiles: ["src/backoff.mjs"],
                relatedNodeIds: ["n1"]
              },
              {
                id: "b2",
                label: "retryQueue.mjs",
                text: "Passes attempt count to computeDelay.",
                anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3", symbol: "enqueue" },
                relatedFiles: ["src/retryQueue.mjs"],
                relatedNodeIds: ["n2"]
              }
            ]
          },
          concreteFlow: {
            label: "Concrete Flow",
            maxSidebarNodes: 6,
            totalFilesChanged: 2,
            overflowCount: 0,
            nodes: [
              {
                id: "n1",
                index: 1,
                label: "backoff.mjs",
                sublabel: "src",
                filePath: "src/backoff.mjs",
                symbol: "computeDelay",
                role: "Core Logic",
                status: "modified",
                risk: "high",
                anchor: { filePath: "src/backoff.mjs", line: 2, ref: "src/backoff.mjs:2", symbol: "computeDelay" }
              },
              {
                id: "n2",
                index: 2,
                label: "retryQueue.mjs",
                sublabel: "src",
                filePath: "src/retryQueue.mjs",
                symbol: "enqueue",
                role: "Queue Worker",
                status: "modified",
                risk: "low",
                anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3", symbol: "enqueue" }
              }
            ],
            edges: [
              {
                id: "e1",
                stepNumber: 1,
                from: "n2",
                to: "n1",
                verb: "imports",
                kind: "import",
                anchor: { filePath: "src/retryQueue.mjs", line: 1, ref: "src/retryQueue.mjs:1" }
              }
            ]
          },
          exactCode: {
            label: "Exact Code",
            files: [
              {
                filePath: "src/backoff.mjs",
                nodeId: "n1",
                status: "modified",
                existsOnDisk: true,
                isBinary: false,
                added: 2,
                removed: 1,
                anchor: { filePath: "src/backoff.mjs", line: 2, ref: "src/backoff.mjs:2" },
                hunks: [
                  {
                    newStart: 1,
                    firstChangedLine: 2,
                    context: "export function computeDelay(attempt)",
                    anchor: { filePath: "src/backoff.mjs", line: 2, ref: "src/backoff.mjs:2" },
                    lines: [
                      { type: "context", newLine: 1, text: "export function computeDelay(attempt) {" },
                      { type: "del", oldLine: 2, text: "  return attempt * 100;" },
                      { type: "add", newLine: 2, text: "  const capped = Math.min(attempt, 6);" },
                      { type: "add", newLine: 3, text: "  return capped * 200;" }
                    ]
                  }
                ]
              },
              {
                filePath: "src/retryQueue.mjs",
                nodeId: "n2",
                status: "modified",
                existsOnDisk: true,
                isBinary: false,
                added: 1,
                removed: 0,
                anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3" },
                hunks: [
                  {
                    newStart: 1,
                    firstChangedLine: 3,
                    context: "export class RetryQueue",
                    anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3" },
                    lines: [
                      { type: "context", newLine: 1, text: "import { computeDelay } from './backoff.mjs';" },
                      { type: "add", newLine: 3, text: "  enqueue(job) { return computeDelay(job.attempts); }" }
                    ]
                  }
                ]
              }
            ]
          }
        }
      },
      studyGuide: {
        isEmpty: false,
        cards: [
          {
            id: "concept-backoff",
            slug: "exponential-backoff",
            title: "Bounded Backoff",
            category: "Resilience",
            summary: "Caps retry delays so failing jobs do not stall workers forever.",
            inThisRepo: "Implemented in computeDelay inside src/backoff.mjs.",
            anchors: [{ filePath: "src/backoff.mjs", line: 2, ref: "src/backoff.mjs:2", symbol: "computeDelay" }]
          },
          {
            id: "concept-queue",
            slug: "queue-dispatch",
            title: "Queue Dispatch",
            category: "Architecture",
            summary: "Separates scheduling policy from backoff math.",
            inThisRepo: "Calls computeDelay from RetryQueue.enqueue.",
            anchors: [{ filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3", symbol: "enqueue" }]
          }
        ]
      },
      ...overrides
    };
  }

  function createPanelExportE2eHarness({ workspace, home, extraEnv = {}, initialWidth = 1040 }) {
    const panelHtml = readFileSync(PANEL_HTML_PATH, "utf8");
    const elements = new Map();
    let activeElement = null;
    const outboundMessages = [];
    const toolCalls = [];
    const pendingRpcPromises = [];
    const windowListeners = new Map();
    const docListeners = new Map();

    function makeClassList(initial = []) {
      const set = new Set(initial);
      return {
        add: (...cls) => cls.forEach((c) => set.add(c)),
        remove: (...cls) => cls.forEach((c) => set.delete(c)),
        toggle: (c, force) => {
          if (force === undefined) {
            if (set.has(c)) { set.delete(c); return false; }
            set.add(c); return true;
          }
          if (force) set.add(c); else set.delete(c);
          return Boolean(force);
        },
        contains: (c) => set.has(c),
        toArray: () => Array.from(set)
      };
    }

    function parseChildren(html) {
      const out = [];
      const tagRe = /<(g|div|button|input|span|article|section)\s+([^>]*class="[^"]*(?:flow-node|flow-edge|file-line-link|concept-card|concept-mute-btn|concept-muted-pill|code-proof-file)[^"]*"[^>]*)>/gi;
      for (const m of html.matchAll(tagRe)) {
        const idMatch = m[2].match(/\bid="([^"]+)"/);
        const child = makeEl(idMatch ? idMatch[1] : "", m[1]);
        for (const a of m[2].matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
          const val = unescapeEntities(a[2]);
          child.setAttribute(a[1], val);
          if (a[1] === "class") val.split(/\s+/).filter(Boolean).forEach((c) => child.classList.add(c));
        }
        out.push(child);
      }
      return out;
    }

    function makeEl(id, tagName = "div") {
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
        setAttribute(name, val) { attrs.set(name, String(val)); },
        getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
        hasAttribute(name) { return attrs.has(name); },
        removeAttribute(name) { attrs.delete(name); },
        contains(t) { return t === el; },
        addEventListener(type, fn) {
          if (!this.listeners.has(type)) this.listeners.set(type, []);
          this.listeners.get(type).push(fn);
        },
        dispatchEvent(ev) {
          const evt = {
            target: el,
            defaultPrevented: false,
            preventDefault() { this.defaultPrevented = true; },
            stopPropagation() {},
            ...ev
          };
          for (const fn of this.listeners.get(evt.type) || []) fn.call(this, evt);
          return !evt.defaultPrevented;
        },
        focus() { activeElement = el; },
        querySelectorAll(selector) {
          if (selector.startsWith(".") && this._children.length > 0) {
            const cls = selector.slice(1);
            return this._children.filter((c) => c.classList.contains(cls));
          }
          return Array.from(elements.values()).filter((e) =>
            selector.startsWith(".") ? e.classList.contains(selector.slice(1)) : selector.startsWith("#") ? e.id === selector.slice(1) : false
          );
        }
      };
      Object.defineProperty(el, "innerHTML", {
        get() { return el._innerHTML; },
        set(html) {
          el._innerHTML = String(html ?? "");
          el._children = parseChildren(el._innerHTML);
          for (const c of el._children) {
            if (c.id) elements.set(c.id, c);
          }
        }
      });
      if (id) elements.set(id, el);
      return el;
    }

    for (const m of panelHtml.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
      const tag = m[1].toLowerCase();
      const attrsText = m[2];
      const id = m[3];
      const el = makeEl(id, tag);
      for (const a of attrsText.matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
        const val = unescapeEntities(a[2]);
        el.setAttribute(a[1], val);
        if (a[1] === "class") val.split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
      }
      if (/\bhidden\b/i.test(attrsText)) el.hidden = true;
      const styleMatch = attrsText.match(/\bstyle="([^"]*)"/i);
      if (styleMatch && /display:\s*none/i.test(styleMatch[1])) el.style.display = "none";
    }

    const documentElement = makeEl("", "html");
    const body = makeEl("", "body");

    function dispatchWindowMessage(payload) {
      for (const fn of windowListeners.get("message") || []) fn({ data: payload });
    }

    async function invokeMcp(name, args) {
      const res = await runMcpServer({
        messages: [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }],
        cwd: workspace.root,
        env: { ...home.env, ZCODE_WORKSPACE_ROOT: workspace.root, ZCODE_PROJECT_DIR: workspace.root, ...extraEnv }
      });
      assert.equal(res.exitCode, 0, `MCP ${name} exited ${res.exitCode}: ${res.stderr}`);
      const frame = JSON.parse(res.stdout.trim().split("\n")[0]);
      return frame.result;
    }

    const sandbox = {
      console: { warn() {}, error() {}, log() {} },
      setTimeout,
      clearTimeout,
      requestAnimationFrame: () => 1,
      cancelAnimationFrame() {},
      performance,
      navigator: { clipboard: { writeText: async () => {} } },
      document: {
        documentElement,
        body,
        getElementById: (id) => elements.get(id) || makeEl(id),
        querySelectorAll: (sel) => Array.from(elements.values()).filter((e) => sel.startsWith(".") ? e.classList.contains(sel.slice(1)) : false),
        addEventListener(type, fn) {
          if (!docListeners.has(type)) docListeners.set(type, []);
          docListeners.get(type).push(fn);
        },
        get activeElement() { return activeElement; }
      },
      getComputedStyle: () => ({ display: "inline-flex", getPropertyValue: () => "" }),
      window: {
        innerWidth: initialWidth,
        speechSynthesis: { speak() {}, cancel() {} },
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
        addEventListener(type, fn) {
          if (!windowListeners.has(type)) windowListeners.set(type, []);
          windowListeners.get(type).push(fn);
        },
        dispatchEvent(ev) {
          for (const fn of windowListeners.get(ev.type) || []) fn(ev);
        },
        parent: {
          postMessage(msg) {
            outboundMessages.push(msg);
            if (!msg || msg.id === undefined) return;
            if (msg.method === "ui/initialize") {
              queueMicrotask(() => dispatchWindowMessage({ jsonrpc: "2.0", id: msg.id, result: { hostContext: { theme: "dark" } } }));
            } else if (msg.method === "tools/call") {
              toolCalls.push(msg.params);
              const p = invokeMcp(msg.params.name, msg.params.arguments || {}).then((toolResult) => {
                dispatchWindowMessage({ jsonrpc: "2.0", id: msg.id, result: toolResult });
              });
              pendingRpcPromises.push(p);
            }
          }
        }
      }
    };

    vm.runInContext(extractInlineScript(panelHtml), vm.createContext(sandbox));

    return {
      elements,
      toolCalls,
      outboundMessages,
      getActiveElement: () => activeElement,
      async settle() {
        for (let i = 0; i < 6; i++) {
          if (pendingRpcPromises.length > 0) {
            const batch = pendingRpcPromises.splice(0, pendingRpcPromises.length);
            await Promise.all(batch);
          }
          await new Promise((r) => setTimeout(r, 15));
        }
      }
    };
  }

  it("embeds wide-split layout (1080px, 62/38 split), both DESIGN.md palettes, zero external refs, and parseable inline script", () => {
    const html = generateStandaloneHtmlArtifact(buildWideBriefFixture(), {
      viewState: { expanded: true, notchId: "concrete-flow", selection: { filePath: "src/backoff.mjs", nodeId: "n1" } }
    });

    // C1 zero external requests / scripts / links / eval
    assert.equal(/https?:\/\//.test(html), false, "export must have zero http/https URLs");
    assert.equal(/<script[^>]+src=/i.test(html), false, "export must have zero external script src");
    assert.equal(/<link\b/i.test(html), false, "export must have zero external stylesheet links");
    assert.equal(html.includes("eval("), false);
    assert.equal(html.includes("new Function"), false);

    const scriptSource = extractInlineScript(html);
    assert.doesNotThrow(() => new vm.Script(scriptSource), "inline script must parse cleanly");
    assert.equal(scriptSource.includes("fetch("), false);
    assert.equal(/XMLHttpRequest|sendBeacon/i.test(scriptSource), false);

    const styleText = extractStyleContent(html);
    assert.match(styleText, /\.wrap\s*\{\s*max-width:1080px;/);
    assert.match(styleText, /@media\s*\(min-width:960px\)\s*\{\s*\.vc-wide-grid\s*\{\s*grid-template-columns:minmax\(0,62fr\)\s+minmax\(0,38fr\)/);

    const darkRaw = parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/);
    const lightRaw = parseCssBlockVars(styleText, /@media \(prefers-color-scheme: light\)\s*\{\s*:root\s*\{([\s\S]*?)\}/);
    const dark = resolveCssAliases(darkRaw);
    const light = resolveCssAliases({ ...darkRaw, ...lightRaw });
    for (const token of ["--bg-app", "--bg-surface", "--bg-panel", "--bg-card", "--bg-elevated", "--accent", "--fresh", "--stale", "--risk", "--guide", "--rounded-shell", "--canvas-padding"]) {
      assert.ok(dark[token], `Dark palette missing ${token}`);
    }
    for (const token of ["--bg-app", "--bg-surface", "--bg-panel", "--bg-card", "--bg-elevated", "--accent", "--fresh", "--stale", "--risk", "--guide"]) {
      assert.ok(light[token], `Light palette missing ${token}`);
      assert.ok(contrastRatio(light["--text-primary"], light["--bg-card"]) >= 4.5);
    }

    // Runtime theme flip updates wide flow canvas without dark-only leaks
    const run = openArtifactOffline(html, { theme: "dark" });
    const vcSvg = run.getElementById("vcFlowCanvasSvg");
    assert.ok(vcSvg.innerHTML.includes("#38bdf8"), "dark wide flow SVG uses dark accent");
    run.setTheme("light");
    run.fireMediaChange();
    assert.ok(vcSvg.innerHTML.includes("#0284c7"), "light wide flow SVG re-renders with light accent");
    assert.equal(vcSvg.innerHTML.includes("#182130"), false, "light wide flow SVG must not leak dark card fill");
  });

  it("escapes hostile payloads across changeInspector, studyGuide, repoOverview, and viewState", () => {
    const xss = '<script>alert("xss")</script>';
    const imgXss = '<img src=x onerror="alert(2)">';
    const fixture = buildWideBriefFixture({
      repoOverview: {
        repoName: `Repo ${xss}`,
        anchorLabel: `main ${imgXss}`,
        summary: `Summary ${xss}`
      }
    });
    fixture.changeInspector.notches.plainWhy.headline = `Headline ${xss}`;
    fixture.changeInspector.notches.plainWhy.bullets[0].text = `Bullet ${imgXss}`;
    fixture.changeInspector.notches.concreteFlow.nodes[0].label = `Node ${imgXss}`;
    fixture.studyGuide.cards[0].title = `Card ${xss}`;

    const html = generateStandaloneHtmlArtifact(fixture, {
      viewState: { notchId: "plain-why", selection: { filePath: `src/${imgXss}`, nodeId: "n1" } }
    });

    const dataLine = html.split("\n").find((l) => l.includes("var DATA ="));
    assert.ok(dataLine);
    assert.equal(dataLine.includes("<"), false, "DATA payload must escape every < as \\u003c");
    const parsed = JSON.parse(dataLine.trim().replace(/^var DATA = /, "").replace(/;$/, ""));
    assert.equal(parsed.changeInspector.notches.plainWhy.headline.includes("alert"), true);
    assert.equal(/<script>alert/i.test(html), false, "hostile <script> must never appear unescaped");
    assert.equal(/<img\b/i.test(html), false, "hostile <img> must never appear unescaped");
    assert.match(html, /&lt;script&gt;alert/);

    const run = openArtifactOffline(html);
    assert.equal(/<img\b/i.test(run.getElementById("vcFlowCanvasSvg").innerHTML), false);
  });

  it("supports local zoom-dial, interactive 760px flow-canvas, code-proof <file>:<line> copy/scroll, Study Guide Already know this, and local feedback prompt", async () => {
    const html = generateStandaloneHtmlArtifact(buildWideBriefFixture(), {
      viewState: { expanded: true, notchId: "plain-why", selection: { filePath: "src/backoff.mjs", nodeId: "n1" } }
    });
    const run = openArtifactOffline(html, { clipboardAvailable: true });

    // 1. 3-notch Zoom Dial (click + ArrowRight/ArrowLeft/Home/End)
    const dial = run.getElementById("vcZoomDial");
    const btnPlain = run.getElementById("vcZoomPlainWhy");
    const btnFlow = run.getElementById("vcZoomConcreteFlow");
    const btnCode = run.getElementById("vcZoomExactCode");
    assert.equal(btnPlain.getAttribute("aria-checked"), "true");

    dial.dispatchEvent({ type: "keydown", key: "ArrowRight", preventDefault() {} });
    assert.equal(btnFlow.getAttribute("aria-checked"), "true");
    assert.equal(run.getElementById("vcNotchPanelConcreteFlow").hasAttribute("hidden"), false);

    dial.dispatchEvent({ type: "keydown", key: "End", preventDefault() {} });
    assert.equal(btnCode.getAttribute("aria-checked"), "true");
    assert.equal(run.getElementById("vcNotchPanelExactCode").hasAttribute("hidden"), false);

    dial.dispatchEvent({ type: "keydown", key: "Home", preventDefault() {} });
    assert.equal(btnPlain.getAttribute("aria-checked"), "true");

    btnFlow.dispatchEvent({ type: "click" });
    assert.equal(btnFlow.getAttribute("aria-checked"), "true");

    // 2. Interactive 760px flow-canvas node inspection
    const vcSvg = run.getElementById("vcFlowCanvasSvg");
    assert.equal(vcSvg.getAttribute("viewBox").startsWith("0 0 760 "), true);
    const node2 = vcSvg.querySelectorAll(".vc-flow-node").find((g) => g.getAttribute("data-node-id") === "n2");
    assert.ok(node2, "node n2 must render inside wide flow canvas");
    node2.dispatchEvent({ type: "click" });
    assert.match(run.getElementById("vcNodeDetailBody").textContent, /retryQueue\.mjs/);
    assert.equal(run.getElementById("vcNodeDetailAnchors").querySelectorAll(".vc-file-link").length, 1);

    // 3. <file>:<line> anchor copies ref and scrolls to snippet in Exact Code
    const bulletAnchor = run.getElementById("vcPlainWhyBullets").querySelectorAll(".vc-file-link")[0];
    assert.ok(bulletAnchor);
    bulletAnchor.dispatchEvent({ type: "click" });
    await Promise.resolve();
    await Promise.resolve();
    assert.ok(run.copiedTexts.includes("src/backoff.mjs:2"));
    assert.equal(btnCode.getAttribute("aria-checked"), "true", "activating file anchor switches to Exact Code");
    assert.equal(run.scrolledIds.includes("vcSnippet_src_backoff_mjs"), true, "must scroll matching code snippet into view");
    assert.match(run.getElementById("vcOfflineToast").textContent, /src\/backoff\.mjs:2/);

    // 4. Study Guide card local 'Already know this' toggle
    const muteBtns = run.getElementById("vcStudyGuideGrid").querySelectorAll(".vc-mute-btn");
    assert.equal(muteBtns.length, 2);
    muteBtns[0].dispatchEvent({ type: "click" });
    assert.equal(muteBtns[0].getAttribute("aria-pressed"), "true");
    assert.equal(muteBtns[0].textContent, "Show again");
    assert.equal(run.getElementById("vcConceptCard_concept-backoff").classList.contains("is-muted"), true);
    muteBtns[0].dispatchEvent({ type: "click" });
    assert.equal(muteBtns[0].getAttribute("aria-pressed"), "false");
    assert.equal(muteBtns[0].textContent, "Already know this");

    // 5. Local feedback note + Copy prompt for ZCode + ZCode-only boundary note
    const noteInput = run.getElementById("vcLocalNoteInput");
    noteInput.value = "Why cap attempts at 6 instead of 8?";
    run.getElementById("vcCopyPromptBtn").dispatchEvent({ type: "click" });
    await Promise.resolve();
    await Promise.resolve();
    assert.match(run.getElementById("vcPromptPreview").textContent, /Why cap attempts at 6 instead of 8\?/);
    assert.ok(run.copiedTexts.some((t) => t.includes("Why cap attempts at 6 instead of 8?")));
    assert.match(run.getElementById("vcZcodeOnlyNote").textContent, /vibe_debrief_confirm_lesson/);
  });

  it("e2e: activates BOTH #gearExportHtmlBtn and #wideShellExportHtmlBtn to write artifacts under ZCODE_VISUALIZATION_DIR and show confirmation toast", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: {
        files: {
          "src/backoff.mjs": "export function computeDelay(attempt) {\n  return Math.min(attempt, 6) * 200;\n}\n",
          "src/retryQueue.mjs": "import { computeDelay } from './backoff.mjs';\nexport function enqueue(n) { return computeDelay(n); }\n"
        }
      }
    });
    const vizDir = workspace.path("viz-out");

    try {
      const panel = createPanelExportE2eHarness({
        workspace,
        home,
        extraEnv: { ZCODE_VISUALIZATION_DIR: vizDir },
        initialWidth: 1040
      });
      await panel.settle();

      // A. Activate settings-popover 'Export Offline HTML' (#gearExportHtmlBtn)
      panel.elements.get("btnGearSettings").dispatchEvent({ type: "click" });
      assert.equal(panel.elements.get("settingsPopover").classList.contains("open"), true);
      panel.elements.get("gearExportHtmlBtn").dispatchEvent({ type: "click" });
      await panel.settle();

      assert.equal(panel.elements.get("settingsPopover").classList.contains("open"), false);
      assert.equal(panel.elements.get("toastBanner").classList.contains("toast-ok"), true);
      assert.match(panel.elements.get("toastText").textContent, /Exported HTML/);
      const firstBatch = readdirSync(vizDir).filter((f) => f.endsWith(".html"));
      assert.equal(firstBatch.length, 1, "settings-popover trigger must write .html artifact inside ZCODE_VISUALIZATION_DIR");

      // B. Expand wide canvas, switch notch to concrete-flow, select node n1, activate #wideShellExportHtmlBtn
      panel.elements.get("btnExpandCanvas").dispatchEvent({ type: "click" });
      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      panel.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
      const node1 = panel.elements.get("flowNode_n1");
      assert.ok(node1, "flow node n1 must render");
      node1.dispatchEvent({ type: "click" });
      await panel.settle();

      await new Promise((r) => setTimeout(r, 1050)); // ensure distinct 1s filename timestamp
      panel.elements.get("wideShellExportHtmlBtn").dispatchEvent({ type: "click" });
      await panel.settle();

      assert.equal(panel.elements.get("toastBanner").classList.contains("toast-ok"), true);
      assert.match(panel.elements.get("toastText").textContent, /Exported HTML/);
      const secondBatch = readdirSync(vizDir).filter((f) => f.endsWith(".html")).sort();
      assert.equal(secondBatch.length, 2, "wide-canvas-shell shortcut must write .html artifact inside ZCODE_VISUALIZATION_DIR");

      const wideExportHtml = readFileSync(join(vizDir, secondBatch[1]), "utf8");
      const dataLine = wideExportHtml.split("\n").find((l) => l.includes("var DATA ="));
      const parsed = JSON.parse(dataLine.trim().replace(/^var DATA = /, "").replace(/;$/, ""));
      assert.equal(parsed.viewState.expanded, true);
      assert.equal(parsed.viewState.notchId, "concrete-flow");
      assert.equal(parsed.viewState.selection.nodeId, "n1");
    } finally {
      cleanup();
    }
  });

  it("e2e failure-path: surfaces exact unwritable path error in status-toast and preserves active canvas selection", async () => {
    const { workspace, home, cleanup } = createTempFixture({
      workspace: {
        files: {
          "src/backoff.mjs": "export function computeDelay(attempt) {\n  return Math.min(attempt, 6) * 200;\n}\n"
        }
      }
    });
    const blockedPath = workspace.write("not-a-directory", "regular file blocking mkdir");

    try {
      await withEnv({ ZCODE_VISUALIZATION_DIR: blockedPath }, () => {
        assert.throws(
          () => saveStandaloneHtmlArtifact(workspace.root, buildWideBriefFixture()),
          (err) => err instanceof Error && err.message.includes(blockedPath)
        );
      });

      const panel = createPanelExportE2eHarness({
        workspace,
        home,
        extraEnv: { ZCODE_VISUALIZATION_DIR: blockedPath },
        initialWidth: 1040
      });
      await panel.settle();

      panel.elements.get("btnExpandCanvas").dispatchEvent({ type: "click" });
      panel.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      panel.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
      const node1 = panel.elements.get("flowNode_n1");
      assert.ok(node1);
      node1.dispatchEvent({ type: "click" });
      await panel.settle();

      panel.elements.get("wideShellExportHtmlBtn").dispatchEvent({ type: "click" });
      await panel.settle();

      const toast = panel.elements.get("toastBanner");
      const toastText = panel.elements.get("toastText").textContent;
      assert.equal(toast.classList.contains("toast-risk"), true, "unwritable export must show toast-risk");
      assert.ok(toastText.includes(blockedPath), `error toast must include exact unwritable path (${blockedPath}), got: ${toastText}`);

      // Active canvas selection must remain intact after failure
      assert.equal(panel.elements.get("wideCanvasShell").getAttribute("data-wide-mode"), "true");
      assert.equal(panel.elements.get("changeInspectorView").getAttribute("data-active-notch"), "concrete-flow");
      assert.equal(panel.elements.get("changeInspectorView").getAttribute("data-selected-node"), "n1");
    } finally {
      cleanup();
    }
  });
});

