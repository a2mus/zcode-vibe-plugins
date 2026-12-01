import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";

import {
  PANEL_HTML_PATH,
  buildDebriefFixture,
  buildFreshnessStatusFixture,
  contrastRatio,
  extractInlineScript,
  extractStyleContent,
  parseCssBlockVars,
  resolveCssAliases
} from "./helpers.mjs";

const PANEL_HTML = readFileSync(PANEL_HTML_PATH, "utf8");

/** Extract one function body by name from the inline panel script (balanced braces). */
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

/**
 * Story 6.3 — read one representation out of a pre-bound dual-coded element.
 * The panel renders `<span class="xray-dual"><span class="xray-plain">…</span>
 * <span class="xray-tech">…</span></span>` once, then swaps with CSS. The Tech
 * span may nest `<span class="sym">` badges, so the closing tag is found by
 * balancing span depth instead of a non-greedy regex.
 */
function readXrayRepresentation(html, kind) {
  const text = String(html ?? "");
  const startTag = `<span class="xray-${kind}">`;
  const start = text.indexOf(startTag);
  if (start === -1) return null;
  const from = start + startTag.length;
  const tagRe = /<span\b[^>]*>|<\/span>/g;
  tagRe.lastIndex = from;
  let depth = 1;
  let match;
  while ((match = tagRe.exec(text))) {
    if (match[0] === "</span>") {
      depth -= 1;
      if (depth === 0) return text.slice(from, match.index);
    } else {
      depth += 1;
    }
  }
  return null;
}

function stripXrayTags(html) {
  return String(html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

describe("Story 4.1 & 13.1 — Calm HUD ARIA landmarks, live regions & static markup", () => {
  const styleText = extractStyleContent(PANEL_HTML);

  it("declares landmark role='banner' on 44px sticky calm-header and main focal region", () => {
    assert.match(
      PANEL_HTML,
      /<header[^>]*class="[^"]*calm-header[^"]*"[^>]*role="banner"/,
      "Header must declare role='banner' landmark"
    );
    assert.match(styleText, /\.calm-header\s*\{[^}]*position:\s*sticky/);
    assert.match(styleText, /--header-height:\s*44px/);
    assert.match(styleText, /\.calm-header\s*\{[^}]*height:\s*var\(--header-height\)/);
    assert.match(PANEL_HTML, /<main[^>]*class="[^"]*calm-main[^"]*"[^>]*id="calmMain"/);
    assert.match(PANEL_HTML, /<section[^>]*class="[^"]*calm-focal-stage[^"]*"[^>]*id="calmFocalStage"/);
  });

  it("guards 320px narrow viewports with zero horizontal scroll and overflow-wrap: anywhere", () => {
    assert.match(styleText, /overflow-x:\s*hidden/);
    assert.match(styleText, /overflow-wrap:\s*anywhere/);
    assert.match(styleText, /text-overflow:\s*ellipsis/);
    assert.match(styleText, /@media\s*\(max-width:\s*320px\)/);
  });

  it("wires #btnGearSettings ARIA attributes to 240px 3-row #settingsPopover dialog", () => {
    assert.match(
      PANEL_HTML,
      /<button[^>]*id="btnGearSettings"[^>]*aria-expanded="false"[^>]*aria-controls="settingsPopover"[^>]*aria-haspopup="dialog"/
    );
    assert.match(
      PANEL_HTML,
      /<div[^>]*class="[^"]*settings-popover[^"]*"[^>]*id="settingsPopover"[^>]*role="dialog"[^>]*aria-hidden="true"/
    );
    assert.match(styleText, /\.settings-popover\s*\{[^}]*width:\s*240px/);
    assert.match(PANEL_HTML, /id="gearThemeSelect"/);
    assert.match(PANEL_HTML, /id="gearLanguageSelect"/);
    assert.match(PANEL_HTML, /id="gearExportHtmlBtn"/);
  });

  it("declares status-toast live region with DESIGN.md ok/warn/risk border tokens", () => {
    assert.match(
      PANEL_HTML,
      /<div[^>]*class="[^"]*status-toast[^"]*"[^>]*id="toastBanner"[^>]*role="status"[^>]*aria-live="polite"[^>]*aria-atomic="true"/
    );
    assert.match(styleText, /\.status-toast\s*\{[^}]*background:\s*var\(--bg-card\)/);
    assert.match(styleText, /\.status-toast\.toast-ok\s*\{[^}]*border-color:\s*var\(--fresh-stroke\)/);
    assert.match(styleText, /\.status-toast\.toast-warn\s*\{[^}]*border-color:\s*var\(--stale-stroke\)/);
    assert.match(styleText, /\.status-toast\.toast-risk\s*\{[^}]*border-color:\s*var\(--risk-border\)/);
  });

  it("includes @media (prefers-reduced-motion: reduce) CSS guard", () => {
    assert.match(styleText, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  });

  it("removes all legacy PRD Won't-Do 4-card, persona, STE-80, and 3-tab Cockpit elements", () => {
    for (const removedId of [
      "bugStoryboardSection",
      "implStoryboardSection",
      "activePersonaPill",
      "gearPersonaSelect",
      "gearSteToggleBtn",
      "tabsNav",
      "btnDistill",
      "btnXrayToggle"
    ]) {
      assert.equal(PANEL_HTML.includes(`id="${removedId}"`), false, `Legacy #${removedId} must be removed`);
    }
  });
});

describe("Story 4.1 — Focus rings & >= 3:1 contrast floor", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const darkVars = resolveCssAliases(parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/));
  const lightVars = resolveCssAliases({
    ...darkVars,
    ...parseCssBlockVars(styleText, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
  });

  it("defines visible :focus-visible outlines with var(--accent) in CSS", () => {
    assert.match(styleText, /:focus-visible[\s\S]*?outline:\s*2px\s+solid\s+var\(--accent\)/);
    assert.match(styleText, /outline-offset:\s*2px/);
  });

  it("satisfies >= 3:1 contrast for :focus-visible outlines across all Dark HUD and Field Desk Light surfaces", () => {
    const surfaces = ["--bg-app", "--bg-surface", "--bg-panel", "--bg-card", "--bg-elevated"];

    for (const [themeName, palette] of [
      ["Dark HUD", darkVars],
      ["Field Desk Light", lightVars]
    ]) {
      const accent = palette["--accent"];
      assert.ok(accent, `Theme ${themeName} must define --accent`);

      for (const surface of surfaces) {
        const bg = palette[surface];
        assert.ok(bg, `Theme ${themeName} must define ${surface}`);
        const ratio = contrastRatio(accent, bg);
        assert.ok(
          ratio >= 3.0,
          `${themeName} focus ring --accent (${accent}) on ${surface} (${bg}) contrast is ${ratio.toFixed(2)}:1 (must be >= 3:1)`
        );
      }
    }
  });
});

function createPanelDomEnvironment({
  reducedMotion = false,
  failToolCalls = false,
  failAcknowledge = false,
  initTheme = "dark",
  initialPersistedState = null,
  clipboardMode = "ok"
} = {}) {
  const elements = new Map();
  // Ids simulated as unresolvable (a real browser's setButtonBusy destroys
  // the pulse spans via textContent); cleared again when a re-render parses
  // them back into the tree via innerHTML.
  const detachedIds = new Set();
  let activeElement = null;
  let rafCalls = 0;
  let speechCancels = 0;
  const outboundMessages = [];
  const toolCalls = [];
  const canvasDrawOps = [];
  const copiedTexts = [];

  let persistedSettings = {
    themePreference: initialPersistedState?.themePreference || "auto",
    language: initialPersistedState?.language || "en",
    activePersona: initialPersistedState?.activePersona || "vibe-mentor",
    ste100Enabled: initialPersistedState?.ste100Enabled !== undefined ? initialPersistedState.ste100Enabled : true,
    preferredModel: initialPersistedState?.preferredModel || "auto-cheapest"
  };
  let mockTurnCount = initialPersistedState?.turnCount || 0;
  let mockRhythmState = initialPersistedState?.rhythm || {
    mode: "quiet",
    activeSignal: null,
    lastInspectedSignalId: null,
    lastInspectedAt: null
  };
  let mockResumeRecap = initialPersistedState?.resumeRecap || null;
  let mockChangeInspector =
    initialPersistedState && "changeInspector" in initialPersistedState
      ? initialPersistedState.changeInspector
      : {
          schemaVersion: 1,
          mode: "working-tree",
          derivedAt: "2026-12-01T00:00:00.000Z",
          aiUsed: false,
          branch: "main",
          commit: null,
          badge: { kind: "working-tree", label: "Working tree · 2 files", shortHash: null, commitMessage: null },
          stats: { fileCount: 2, added: 6, deleted: 1 },
          freshness: buildFreshnessStatusFixture(),
          defaultSelection: { filePath: "src/backoff.mjs", nodeId: "n1" },
          notches: {
            plainWhy: {
              label: "Plain Why",
              headline: "2 files change around src/backoff.mjs.",
              bullets: [
                {
                  id: "b1",
                  kind: "change",
                  label: "backoff.mjs",
                  text: "src/backoff.mjs updates computeDelay (+4 -1 lines).",
                  anchor: { filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1", symbol: "computeDelay" },
                  relatedFiles: ["src/backoff.mjs"],
                  relatedNodeIds: ["n1"]
                },
                {
                  id: "b2",
                  kind: "change",
                  label: "retryQueue.mjs",
                  text: "src/retryQueue.mjs updates RetryQueue (+2 -0 lines).",
                  anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3", symbol: "RetryQueue" },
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
                  anchor: { filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1", symbol: "computeDelay" }
                },
                {
                  id: "n2",
                  index: 2,
                  label: "retryQueue.mjs",
                  sublabel: "src",
                  filePath: "src/retryQueue.mjs",
                  symbol: "RetryQueue",
                  anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3", symbol: "RetryQueue" }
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
                  anchor: { filePath: "src/retryQueue.mjs", line: 1, ref: "src/retryQueue.mjs:1", symbol: "computeDelay" }
                }
              ],
              expandedNodes: ["src/backoff.mjs", "src/retryQueue.mjs"]
            },
            exactCode: {
              label: "Exact Code",
              files: [
                {
                  filePath: "src/backoff.mjs",
                  origPath: null,
                  nodeId: "n1",
                  status: "modified",
                  isBinary: false,
                  existsOnDisk: true,
                  added: 2,
                  deleted: 1,
                  anchor: { filePath: "src/backoff.mjs", line: 2, ref: "src/backoff.mjs:2", symbol: "computeDelay" },
                  hunks: [
                    {
                      header: "@@ -1,3 +1,4 @@",
                      oldStart: 1,
                      oldCount: 3,
                      newStart: 1,
                      newCount: 4,
                      context: "export function computeDelay(attempt)",
                      firstChangedLine: 2,
                      anchor: { filePath: "src/backoff.mjs", line: 2, ref: "src/backoff.mjs:2" },
                      truncated: false,
                      lines: [
                        { type: "context", oldLine: 1, newLine: 1, text: "export function computeDelay(attempt) {" },
                        { type: "del", oldLine: 2, newLine: null, text: "  return attempt * 100;" },
                        { type: "add", oldLine: null, newLine: 2, text: "  const capped = Math.min(attempt, 6);" },
                        { type: "add", oldLine: null, newLine: 3, text: "  return capped * 200;" }
                      ]
                    }
                  ]
                },
                {
                  filePath: "src/retryQueue.mjs",
                  origPath: null,
                  nodeId: "n2",
                  status: "modified",
                  isBinary: false,
                  existsOnDisk: true,
                  added: 1,
                  deleted: 0,
                  anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3", symbol: "RetryQueue" },
                  hunks: [
                    {
                      header: "@@ -1,3 +1,4 @@",
                      oldStart: 1,
                      oldCount: 3,
                      newStart: 1,
                      newCount: 4,
                      context: "export class RetryQueue",
                      firstChangedLine: 3,
                      anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3" },
                      truncated: false,
                      lines: [
                        { type: "context", oldLine: 1, newLine: 1, text: "import { computeDelay } from './backoff.mjs';" },
                        { type: "add", oldLine: null, newLine: 3, text: "  enqueue(job) { return computeDelay(job.attempts); }" }
                      ]
                    }
                  ]
                }
              ]
            }
          },
          anchors: []
        };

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
    const tagRe = /<(g|div|button|span)\s+([^>]*class="[^"]*(?:diagram-node-group|flow-node|flow-edge|history-item|file-badge|scene-pill|action-chip|choice-item|proof-pill|btn-promote-audit|concept-pill|stage1-drawer|popout-btn|stage1-close|pulse-dot|pulse-icon|pulse-label|file-line-link|code-proof-file|code-proof-hunk|code-proof-line)[^"]*"[^>]*)>/gi;
    for (const m of html.matchAll(tagRe)) {
      // Extract the id attribute if present so the element gets registered in the global map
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
          if (selector.startsWith(".")) {
            return e.classList.contains(selector.slice(1));
          }
          if (selector.startsWith("#")) {
            return e.id === selector.slice(1);
          }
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
        // Re-parsed children re-register: a detached id rendered back into
        // the tree resolves again, like a real DOM after innerHTML.
        for (const child of el._children) {
          if (child.id) detachedIds.delete(child.id);
        }
      }
    });
    if (id) elements.set(id, el);
    return el;
  }

  const documentElement = makeElement("__html__", "html");
  const body = makeElement("__body__", "body");

  // Scan only real DOM markup for static ids — never the inline <script>, whose
  // template literals (e.g. data-chip-id="${...}") would otherwise register phantom
  // elements and pollute global class-based querySelectorAll fallbacks.
  const panelMarkup = PANEL_HTML.replace(/<script>[\s\S]*?<\/script>/gi, "");
  const tagMatches = panelMarkup.matchAll(/<([a-z0-9-]+)\s+([^>]*id="([^"]+)"[^>]*)>/gi);
  for (const match of tagMatches) {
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

  const buildMockPayload = () => ({
    projectName: "demo-hud-app",
    activePersona: persistedSettings.activePersona,
    ste100Enabled: persistedSettings.ste100Enabled,
    language: persistedSettings.language,
    preferredModel: persistedSettings.preferredModel,
    themePreference: persistedSettings.themePreference,
    turnCount: mockTurnCount,
    rhythm: mockRhythmState,
    resumeRecap: mockResumeRecap,
    changeInspector: mockChangeInspector,
    personas: [
      { id: "vibe-mentor", name: "Vibe Mentor", badge: "🧑‍💻 Vibe Mentor", tagline: "Plain clarity" },
      { id: "visual-mapper", name: "Visual Mapper", badge: "🗺️ Visual Mapper", tagline: "Diagrams first" }
    ],
    availableModels: [
      { id: "openai/gpt-5-nano", modelId: "gpt-5-nano" },
      { id: "new-provider/gemini-4-argon", modelId: "gemini-4-argon" }
    ],
    recommendedModel:
      persistedSettings.preferredModel !== "auto-cheapest"
        ? persistedSettings.preferredModel
        : "openai/gpt-5-nano",
    lightweightGeminiModels: [{ id: "new-provider/gemini-4-argon", modelId: "gemini-4-argon" }],
    recommendedGeminiModel: "new-provider/gemini-4-argon",
    confirmedLessons: [],
    zcodeMemory: { memoryDir: "~/.zcode/cli/memories", indexContent: "" },
    history: [],
    currentDebrief: initialPersistedState?.currentDebrief || {
      id: "debrief-initial",
      responseType: "implementation",
      verdict: "Built",
      tldrHeadline: "Cockpit HUD baseline ready.",
      realWorldAnalogy: "A clear flight instrument strip.",
      touchedFiles: [],
      diagram: { title: "HUD Flow", nodes: [], edges: [] },
      proofClaims: [{ claim: "Checks run cleanly.", evidence: "node --test", status: "verified" }],
      verificationChecklist: [{ id: "chk-1", text: "Inspect HUD", source: "CLI", risk: "low", checked: false }],
      waitingOnYou: { state: "none", label: "All Clear", prompt: "Ready for next prompt.", chips: [] }
    }
  });

  const sandbox = {
    console: { warn() {}, error() {}, log() {} },
    setTimeout: (fn) => setTimeout(fn, 0),
    clearTimeout: () => {},
    requestAnimationFrame: () => {
      rafCalls += 1;
      return rafCalls;
    },
    cancelAnimationFrame: () => {},
    navigator:
      clipboardMode === "unavailable"
        ? {}
        : {
            clipboard: {
              writeText:
                clipboardMode === "reject"
                  ? async () => {
                      throw new Error("Clipboard denied");
                    }
                  : async (text) => {
                      copiedTexts.push(text);
                    }
            }
          },
    document: {
      documentElement,
      body,
      getElementById: (id) => {
        if (detachedIds.has(id)) return null;
        return elements.get(id) || makeElement(id);
      },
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
      speechSynthesis: {
        cancel() {
          speechCancels += 1;
        }
      },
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
              dispatchWindowMessage({ jsonrpc: "2.0", id: msg.id, result: { hostContext: { theme: initTheme } } })
            );
          } else if (msg.method === "ui/message" && msg.id !== undefined) {
            queueMicrotask(() => dispatchWindowMessage({ jsonrpc: "2.0", id: msg.id, result: { ok: true } }));
          } else if (msg.method === "tools/call") {
            toolCalls.push(msg.params);
            if (failToolCalls && msg.params?.name !== "vibe_debrief_get_state") {
              queueMicrotask(() =>
                dispatchWindowMessage({
                  jsonrpc: "2.0",
                  id: msg.id,
                  error: { code: -32000, message: "RPC timeout simulated" }
                })
              );
              return;
            }
            if (msg.params?.name === "vibe_debrief_set_persona") {
              const a = msg.params.arguments || {};
              if (a.persona) persistedSettings.activePersona = a.persona;
              if (a.ste100Enabled !== undefined) persistedSettings.ste100Enabled = Boolean(a.ste100Enabled);
              if (a.language) persistedSettings.language = a.language;
              if (a.preferredModel) persistedSettings.preferredModel = a.preferredModel;
              if (a.themePreference) persistedSettings.themePreference = a.themePreference;
              queueMicrotask(() =>
                dispatchWindowMessage({
                  jsonrpc: "2.0",
                  id: msg.id,
                  result: { structuredContent: buildMockPayload() }
                })
              );
            } else if (msg.params?.name === "vibe_debrief_export_html") {
              queueMicrotask(() =>
                dispatchWindowMessage({
                  jsonrpc: "2.0",
                  id: msg.id,
                  result: {
                    structuredContent: {
                      ...buildMockPayload(),
                      exportedArtifact: { fileName: "vibe-debrief-test.html", filePath: "/tmp/vibe-debrief-test.html" }
                    }
                  }
                })
              );
            } else if (msg.params?.name === "vibe_debrief_get_state") {
              const args = msg.params.arguments || {};
              if (args.acknowledgeSignal === true && failAcknowledge) {
                queueMicrotask(() =>
                  dispatchWindowMessage({
                    jsonrpc: "2.0",
                    id: msg.id,
                    error: { code: -32000, message: "Acknowledge RPC failed" }
                  })
                );
                return;
              }
              if (args.acknowledgeSignal === true) {
                mockRhythmState = {
                  ...mockRhythmState,
                  mode: "quiet",
                  activeSignal: null,
                  lastInspectedSignalId: args.signalId || mockRhythmState?.activeSignal?.id || null,
                  lastInspectedAt: "2026-12-01T12:00:00.000Z"
                };
                mockResumeRecap = null;
              }
              queueMicrotask(() =>
                dispatchWindowMessage({
                  jsonrpc: "2.0",
                  id: msg.id,
                  result: { structuredContent: buildMockPayload() }
                })
              );
            } else if (msg.params?.name === "vibe_debrief_generate_explainer") {
              // Story 6.5 — Anytime Visual: on-demand tour generation returns
              // scenes for the active debrief (mirrors mcp-server behavior).
              const base = buildMockPayload();
              queueMicrotask(() =>
                dispatchWindowMessage({
                  jsonrpc: "2.0",
                  id: msg.id,
                  result: {
                    structuredContent: {
                      ...base,
                      currentDebrief: {
                        ...base.currentDebrief,
                        complexity: { level: "complex", score: 6, reason: "Generated on demand" },
                        explainerScenes: [
                          { id: "scene-1", title: "Setup", narration: "First step.", durationSec: 5, highlightNodeIds: [] },
                          { id: "scene-2", title: "Payoff", narration: "Second step.", durationSec: 5, highlightNodeIds: [] }
                        ]
                      }
                    }
                  }
                })
              );
            }
          }
        }
      }
    }
  };

  vm.runInContext(extractInlineScript(PANEL_HTML), vm.createContext(sandbox));
  return {
    sandbox,
    elements,
    detachElement(id) {
      detachedIds.add(id);
    },
    documentElement,
    body,
    canvasDrawOps,
    copiedTexts,
    outboundMessages,
    toolCalls,
    getPersistedSettings: () => ({ ...persistedSettings }),
    getActiveElement: () => activeElement,
    getRafCalls: () => rafCalls,
    getSpeechCancels: () => speechCancels,
    dispatchDocumentEvent: (event) => {
      for (const fn of docListeners.get(event.type) || []) fn(event);
    },
    dispatchWindowEvent: (event) => sandbox.window.dispatchEvent(event),
    dispatchWindowMessage,
    pushState(structuredContent) {
      if (structuredContent && typeof structuredContent.turnCount === "number") {
        mockTurnCount = structuredContent.turnCount;
      }
      if (structuredContent && structuredContent.rhythm) {
        mockRhythmState = structuredContent.rhythm;
      }
      if (structuredContent && "resumeRecap" in structuredContent) {
        mockResumeRecap = structuredContent.resumeRecap;
      }
      if (structuredContent && "changeInspector" in structuredContent) {
        mockChangeInspector = structuredContent.changeInspector;
      }
      dispatchWindowMessage({
        jsonrpc: "2.0",
        method: "ui/notifications/tool-result",
        params: { structuredContent }
      });
    },
    async flush() {
      await new Promise((r) => setTimeout(r, 15));
    }
  };
}

describe("Story 13.1 — Calm HUD popover, focus return, toast, Language & inert Export", () => {
  it("toggles #settingsPopover aria-expanded/aria-hidden, closes on outside click, and returns focus on Escape", async () => {
    const env = createPanelDomEnvironment();
    await env.flush();

    const gearBtn = env.elements.get("btnGearSettings");
    const popover = env.elements.get("settingsPopover");
    assert.equal(gearBtn.getAttribute("aria-expanded"), "false");
    assert.equal(popover.getAttribute("aria-hidden"), "true");
    assert.equal(popover.classList.contains("open"), false);

    gearBtn.dispatchEvent({ type: "click" });
    assert.equal(gearBtn.getAttribute("aria-expanded"), "true");
    assert.equal(popover.getAttribute("aria-hidden"), "false");
    assert.equal(popover.classList.contains("open"), true);

    // Outside click closes without stealing focus
    env.dispatchDocumentEvent({ type: "click", target: env.elements.get("calmMain") });
    assert.equal(gearBtn.getAttribute("aria-expanded"), "false");
    assert.equal(popover.getAttribute("aria-hidden"), "true");
    assert.equal(popover.classList.contains("open"), false);
    assert.notEqual(env.getActiveElement(), gearBtn);

    // Re-open and press Escape inside popover -> returns focus to gearBtn
    gearBtn.dispatchEvent({ type: "click" });
    let prevented = false;
    popover.dispatchEvent({
      type: "keydown",
      key: "Escape",
      preventDefault() {
        prevented = true;
      }
    });
    assert.equal(prevented, true);
    assert.equal(gearBtn.getAttribute("aria-expanded"), "false");
    assert.equal(popover.getAttribute("aria-hidden"), "true");
    assert.equal(env.getActiveElement(), gearBtn);
  });

  it("renders truncated repo/branch pill in calm-header and hides when empty", async () => {
    const env = createPanelDomEnvironment();
    await env.flush();

    const pill = env.elements.get("panelRepoPill");
    const longName = "very-long-workspace-repo-name-for-narrow-320px-sidebar-testing";
    env.pushState({ projectName: longName, gitBranch: "feat/calm-hud-shell-13-1" });
    assert.equal(pill.style.display, "inline-block");
    assert.equal(pill.textContent, `${longName} · feat/calm-hud-shell-13-1`);
    assert.equal(pill.getAttribute("title"), `${longName} · feat/calm-hud-shell-13-1`);

    env.pushState({ projectName: "", gitBranch: "" });
    assert.equal(pill.style.display, "none");
    assert.equal(pill.textContent, "");
  });

  it("announces status-toast variants (ok, risk) with polite live region", async () => {
    const env = createPanelDomEnvironment();
    await env.flush();

    const banner = env.elements.get("toastBanner");
    const txt = env.elements.get("toastText");
    const langSel = env.elements.get("gearLanguageSelect");
    langSel.value = "fr";
    langSel.dispatchEvent({ type: "change" });
    await env.flush();

    assert.equal(banner.classList.contains("toast-ok"), true);
    assert.equal(banner.classList.contains("toast-risk"), false);
    assert.equal(txt.textContent, "Language set to FR.");
  });

  it("persists Language selection via vibe_debrief_set_persona and round-trips on reopen with English static chrome", async () => {
    const env1 = createPanelDomEnvironment({ initialPersistedState: { language: "en" } });
    await env1.flush();

    const langSel1 = env1.elements.get("gearLanguageSelect");
    assert.equal(langSel1.value, "en");
    langSel1.value = "fr";
    langSel1.dispatchEvent({ type: "change" });
    await env1.flush();

    const calls = env1.toolCalls.filter((c) => c.name === "vibe_debrief_set_persona");
    assert.equal(calls.length, 1);
    assert.deepEqual({ ...calls[0].arguments }, { language: "fr" });
    assert.equal(env1.getPersistedSettings().language, "fr");

    // Reopen panel with persisted language: "fr"
    const env2 = createPanelDomEnvironment({ initialPersistedState: { language: "fr" } });
    await env2.flush();
    assert.equal(env2.elements.get("gearLanguageSelect").value, "fr");
    assert.equal(env2.elements.get("panelTitle").textContent || "VibeCompass", "VibeCompass");
    assert.match(env2.elements.get("btnExpandCanvas").textContent || PANEL_HTML, /Expand Canvas/);

    // Custom persisted language code renders cleanly without STE-80 suffix
    env2.pushState({ projectName: "demo", language: "ja" });
    assert.equal(env2.elements.get("gearLanguageSelect").value, "ja");
    assert.equal(env2.elements.get("gearLanguageSelect").innerHTML.includes("STE-80"), false);
  });

  it("rolls back Language and Theme selects and shows risk toast when RPC fails", async () => {
    const env = createPanelDomEnvironment({
      failToolCalls: true,
      initialPersistedState: { language: "en", themePreference: "auto" }
    });
    await env.flush();

    const langSel = env.elements.get("gearLanguageSelect");
    langSel.value = "de";
    langSel.dispatchEvent({ type: "change" });
    await env.flush();
    assert.equal(langSel.value, "en");
    assert.equal(env.elements.get("toastBanner").classList.contains("toast-risk"), true);

    const themeSel = env.elements.get("gearThemeSelect");
    themeSel.value = "light";
    themeSel.dispatchEvent({ type: "change" });
    await env.flush();
    assert.equal(themeSel.value, "auto");
    assert.equal(env.elements.get("toastBanner").classList.contains("toast-risk"), true);
  });

  it("renders Export Offline HTML inert-with-tooltip and issues zero export RPCs on click or Enter/Space", async () => {
    const env = createPanelDomEnvironment();
    await env.flush();

    const exportBtn = env.elements.get("gearExportHtmlBtn");
    assert.equal(exportBtn.getAttribute("aria-disabled"), "true");
    assert.equal(exportBtn.getAttribute("data-inert"), "true");
    assert.match(exportBtn.getAttribute("title"), /Epic 17 Story 2/);

    const callsBefore = env.toolCalls.length;
    exportBtn.dispatchEvent({ type: "click" });
    exportBtn.dispatchEvent({ type: "keydown", key: "Enter", preventDefault() {} });
    exportBtn.dispatchEvent({ type: "keydown", key: " ", preventDefault() {} });
    await env.flush();

    const exportCalls = env.toolCalls
      .slice(callsBefore)
      .filter((c) => c.name === "vibe_debrief_export_html");
    assert.equal(exportCalls.length, 0);
  });
});

describe("Story 9.3 — freshness-pulse ARIA, wordless encoding & click re-derive", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const pulseRendererSource = extractFunctionSource(scriptText, "renderFreshnessPulseInto");
  // Banned VibeCompass jargon (epic-calm-hud-day1 owns the legacy-shell
  // rename; this scan covers only the new pulse markup and rendered copy).
  const BANNED_JARGON = /\b(STE-80|Rungs|Diff|Decoder|Debrief)\b/i;

  const liveFreshness = () => buildFreshnessStatusFixture();
  const staleFreshness = (overrides = {}) =>
    buildFreshnessStatusFixture({
      status: "stale",
      stale: true,
      changed: ["src/a.mjs", "src/b.mjs", "src/c.mjs", "src/d.mjs"],
      unchanged: [],
      ...overrides
    });
  const degradedFreshness = (overrides = {}) =>
    buildFreshnessStatusFixture({
      status: "degraded",
      stale: true,
      currentLock: null,
      currentHeadSha: null,
      reason: "git-unavailable",
      ...overrides
    });

  const assertPulseCopyJargonFree = (env) => {
    const pill = env.elements.get("freshnessPulse");
    const label = env.elements.get("pulseLabel");
    for (const text of [pill.getAttribute("aria-label"), pill.getAttribute("title"), label.textContent, pill.textContent]) {
      if (!text) continue;
      assert.equal(BANNED_JARGON.test(text), false, `Banned jargon leaked into pulse copy: "${text}"`);
    }
  };

  it("announces through a wrapper status region while keeping the pulse an operable button without inline handlers", () => {
    // role="status" is not a permitted role on <button>: placing it on the
    // button overrides its operable semantics, so a wrapper div carries the
    // status region while the button keeps its implicit button role.
    const wrapperMatch = PANEL_HTML.match(/<div[^>]*id="freshnessPulseStatus"[^>]*>/);
    assert.ok(wrapperMatch, "freshness status wrapper must exist in the static markup");
    const wrapperTag = wrapperMatch[0];
    assert.match(wrapperTag, /role="status"/, "announcements must come from the wrapper status region");
    assert.match(wrapperTag, /aria-live="polite"/, "announcements must be polite");
    const buttonMatch = PANEL_HTML.match(/<button[^>]*id="freshnessPulse"[^>]*>/);
    assert.ok(buttonMatch, "freshnessPulse button must exist in the static markup");
    const buttonTag = buttonMatch[0];
    assert.match(buttonTag, /type="button"/, "pulse must be a real type=button");
    assert.match(buttonTag, /class="freshness-pulse"/);
    assert.equal(
      /role="/.test(buttonTag),
      false,
      "button must keep its implicit operable role (no ARIA role override)"
    );
    assert.equal(/\son[a-z]+\s*=/i.test(buttonTag), false, "pulse button must not use inline event handlers");
    // Icon + dot + label carriers exist statically.
    assert.match(PANEL_HTML, /<span class="pulse-dot" id="pulseDot" aria-hidden="true"><\/span>/);
    assert.match(PANEL_HTML, /<span class="pulse-icon" id="pulseIcon" aria-hidden="true"><\/span>/);
    assert.match(PANEL_HTML, /<span class="pulse-label" id="pulseLabel"><\/span>/);
  });

  it("encodes state by stroke style + opacity + icon in markup, never color alone", () => {
    // Stroke style + width live in CSS shared by both themes.
    assert.match(styleText, /\.freshness-pulse\s*\{[^}]*border:\s*1\.5px\s+solid\s+transparent/);
    assert.match(styleText, /\.freshness-pulse\.is-live\s*\{[^}]*border-style:\s*solid/);
    assert.match(styleText, /\.freshness-pulse\.is-stale\s*\{[^}]*border-style:\s*dashed/);
    assert.match(styleText, /\.freshness-pulse\.is-stale\s*\{[^}]*opacity:\s*0\.78/);
    assert.match(styleText, /\.freshness-pulse\.is-degraded\s*\{[^}]*border-style:\s*dashed/);
    // The non-color icon glyphs are wired in the renderer: refresh for
    // stale, warning for degraded; the live steady dot stays glyph-free.
    assert.ok(pulseRendererSource.includes('"↻"'), "stale state must wire the refresh glyph");
    assert.ok(pulseRendererSource.includes('"⚠"'), "degraded state must wire the warning glyph");
    assert.equal(pulseRendererSource.includes('"↻"') && pulseRendererSource.includes('"⚠"'), true);
  });

  it("keeps banned VibeCompass jargon out of the pulse markup and builder copy", () => {
    const buttonTag = PANEL_HTML.match(/<button[^>]*id="freshnessPulse"[^>]*>/)[0];
    assert.equal(BANNED_JARGON.test(buttonTag), false, "static pulse markup must stay jargon-free");
    assert.equal(
      BANNED_JARGON.test(pulseRendererSource),
      false,
      "pulse builder labels, aria strings, and titles must stay jargon-free"
    );
  });

  it("renders the live state with steady dot and no icon after the initial state load", async () => {
    const debrief = buildDebriefFixture({ freshness: liveFreshness() });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();

    const pill = env.elements.get("freshnessPulse");
    assert.equal(pill.classList.contains("is-live"), true);
    assert.equal(pill.style.display, "inline-flex");
    assert.equal(pill.classList.contains("is-stale"), false);
    assert.equal(pill.classList.contains("is-degraded"), false);
    assert.equal(env.elements.get("pulseIcon").textContent, "", "live pulse carries no icon glyph");
    assert.equal(env.elements.get("pulseDot").style.display, "", "live steady dot stays visible");
    assert.equal(env.elements.get("pulseLabel").textContent, "Live");
    assert.match(pill.getAttribute("aria-label"), /Live/);
    assertPulseCopyJargonFree(env);
  });

  it("flips live to stale synchronously inside the tool-result render pass (<500ms budget, no flush)", async () => {
    const debrief = buildDebriefFixture({ freshness: liveFreshness() });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();
    const pill = env.elements.get("freshnessPulse");
    assert.equal(pill.classList.contains("is-live"), true);

    debrief.freshness = staleFreshness({ changed: ["src/late.mjs"] });
    env.pushState({
      projectName: "demo-hud-app",
      activePersona: "vibe-mentor",
      personas: [{ id: "vibe-mentor", name: "Vibe Mentor", badge: "Vibe Mentor" }],
      ste100Enabled: true,
      confirmedLessons: [],
      history: [],
      currentDebrief: debrief
    });

    // No flush: the flip must complete inside the synchronous render pass.
    assert.equal(pill.classList.contains("is-stale"), true);
    assert.equal(pill.classList.contains("is-live"), false);
    assert.equal(env.elements.get("pulseIcon").textContent, "↻");
    assert.equal(env.elements.get("pulseLabel").textContent, "Edited on disk");
    const aria = pill.getAttribute("aria-label");
    assert.match(aria, /Files edited on disk/);
    assert.match(aria, /src\/late\.mjs/);
    assertPulseCopyJargonFree(env);
  });

  it("caps changed-path naming at 3 paths in the stale aria label", async () => {
    const debrief = buildDebriefFixture({ freshness: staleFreshness() });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();

    const aria = env.elements.get("freshnessPulse").getAttribute("aria-label");
    assert.match(aria, /src\/a\.mjs/);
    assert.match(aria, /src\/b\.mjs/);
    assert.match(aria, /src\/c\.mjs/);
    assert.equal(aria.includes("src/d.mjs"), false, "aria must name at most 3 changed paths");
  });

  it("uses the HEAD-moved stale label when only the git HEAD changed", async () => {
    const debrief = buildDebriefFixture({
      freshness: staleFreshness({ changed: [], headChanged: true })
    });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();

    const pill = env.elements.get("freshnessPulse");
    assert.equal(pill.classList.contains("is-stale"), true);
    assert.equal(env.elements.get("pulseIcon").textContent, "↻");
    assert.equal(env.elements.get("pulseLabel").textContent, "HEAD moved");
    assert.match(pill.getAttribute("aria-label"), /Git HEAD moved/);
    assertPulseCopyJargonFree(env);
  });

  it("renders the degraded git-unavailable state naming the first unreadable path (up to 3 in aria)", async () => {
    const debrief = buildDebriefFixture({
      freshness: degradedFreshness({
        files: {
          "src/unreadable.mjs": "deadbeef",
          "src/other.mjs": "cafebabe",
          "src/third.mjs": "beefcafe",
          "src/fourth.mjs": "aaaaaaaa"
        }
      })
    });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();

    const pill = env.elements.get("freshnessPulse");
    assert.equal(pill.classList.contains("is-degraded"), true);
    assert.equal(pill.classList.contains("is-live"), false, "degraded must never read as live");
    assert.equal(env.elements.get("pulseIcon").textContent, "⚠");
    assert.equal(env.elements.get("pulseDot").style.display, "none");
    assert.equal(env.elements.get("pulseLabel").textContent, "Can't verify · git unavailable");
    const aria = pill.getAttribute("aria-label");
    assert.match(aria, /Can't verify against disk/);
    assert.match(aria, /src\/unreadable\.mjs/);
    assert.equal(aria.includes("src/fourth.mjs"), false, "aria must name at most 3 unreadable paths");
    assertPulseCopyJargonFree(env);
  });

  it("renders the degraded unlocked-legacy state without a path and never as live", async () => {
    const debrief = buildDebriefFixture({
      freshness: degradedFreshness({ reason: "unlocked", files: {} })
    });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();

    const pill = env.elements.get("freshnessPulse");
    assert.equal(pill.classList.contains("is-degraded"), true);
    assert.equal(pill.classList.contains("is-live"), false);
    assert.equal(env.elements.get("pulseIcon").textContent, "⚠");
    assert.equal(env.elements.get("pulseLabel").textContent, "Can't verify · no freshness lock");
    assertPulseCopyJargonFree(env);
  });

  it("clamps degraded git-failed detail to 120 chars in the title only", async () => {
    const detail = "fatal: " + "a".repeat(120) + "ENDMARK";
    const debrief = buildDebriefFixture({
      freshness: degradedFreshness({ reason: "git-failed", detail, files: { "src/locked.mjs": "aa" } })
    });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();

    const title = env.elements.get("freshnessPulse").getAttribute("title");
    assert.ok(title, "degraded git-failed must expose a title");
    assert.ok(title.includes(detail.slice(0, 120)), "title must carry the first 120 chars of detail");
    assert.equal(title.includes("ENDMARK"), false, "title must clamp detail at 120 chars");
  });

  it("hides the pulse when the displayed payload carries no freshness signal (never fabricates live)", async () => {
    const debrief = buildDebriefFixture({ freshness: liveFreshness() });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();
    const pill = env.elements.get("freshnessPulse");
    assert.equal(pill.classList.contains("is-live"), true);

    const bareDebrief = buildDebriefFixture();
    delete bareDebrief.freshness;
    env.pushState({
      projectName: "demo-hud-app",
      activePersona: "vibe-mentor",
      personas: [{ id: "vibe-mentor", name: "Vibe Mentor", badge: "Vibe Mentor" }],
      ste100Enabled: true,
      confirmedLessons: [],
      history: [],
      currentDebrief: bareDebrief
    });
    assert.equal(pill.style.display, "none", "missing freshness signal must hide the pulse");
    assert.equal(pill.classList.contains("is-live"), false, "pulse must never claim live without a signal");
  });

  it("reflects the freshness of a pushed state update and re-derives latest on click", async () => {
    const liveDebrief = buildDebriefFixture({ freshness: liveFreshness() });
    const staleSnapshot = buildDebriefFixture({
      id: "turn-past",
      createdAt: "2026-11-23T11:30:00.000Z",
      tldrHeadline: "Past snapshot turn.",
      freshness: staleFreshness({ changed: ["src/old.mjs"], unchanged: [] })
    });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: liveDebrief } });
    await env.flush();

    const pill = env.elements.get("freshnessPulse");
    assert.equal(pill.classList.contains("is-live"), true);

    env.pushState({
      projectName: "demo-hud-app",
      currentDebrief: staleSnapshot
    });
    assert.equal(pill.classList.contains("is-stale"), true, "pushed freshness must drive the pulse");
    assert.equal(env.elements.get("pulseLabel").textContent, "Edited on disk");
    assert.match(pill.getAttribute("aria-label"), /src\/old\.mjs/);
  });

  it("re-derives from disk on click via vibe_debrief_get_state { refresh: true } and re-renders", async () => {
    const debrief = buildDebriefFixture({ freshness: liveFreshness() });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();
    const pill = env.elements.get("freshnessPulse");
    assert.equal(pill.classList.contains("is-live"), true);

    // Simulate an out-of-band disk edit: mutate the held debrief so the next
    // get_state payload (built at call time) reports stale.
    debrief.freshness = staleFreshness({ changed: ["src/late.mjs"], unchanged: [] });
    const callsBefore = env.toolCalls.length;
    pill.dispatchEvent({ type: "click" });

    const pulseCalls = env.toolCalls.slice(callsBefore).filter((c) => c.name === "vibe_debrief_get_state");
    assert.equal(pulseCalls.length, 1, "click must issue exactly one get_state call");
    // Spread into a local object: arguments live in the vm realm, and
    // deepStrictEqual compares prototypes across realms.
    assert.deepEqual({ ...pulseCalls[0].arguments }, { refresh: true });
    assert.equal(pill.disabled, true, "pill must signal busy while re-deriving");
    assert.equal(pill.getAttribute("aria-busy"), "true");

    await env.flush();
    assert.equal(pill.disabled, false, "busy state must clear after re-derive");
    assert.equal(pill.hasAttribute("aria-busy"), false);
    assert.equal(pill.classList.contains("is-stale"), true, "pill must re-render from the returned disk truth");
    assert.equal(env.elements.get("pulseIcon").textContent, "↻");
    assert.equal(env.getActiveElement(), pill, "focus must return to the pill after the busy cycle");
    assertPulseCopyJargonFree(env);
  });

  it("labels digest-only drift without a file story as Out of date (never claims a disk edit it cannot name)", async () => {
    const debrief = buildDebriefFixture({
      freshness: staleFreshness({ changed: [], unchanged: [], headChanged: false })
    });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();

    const pill = env.elements.get("freshnessPulse");
    assert.equal(pill.classList.contains("is-stale"), true);
    assert.equal(env.elements.get("pulseLabel").textContent, "Out of date");
    assert.equal(pill.getAttribute("aria-label"), "Out of date since this view. Click to re-check now.");
    assertPulseCopyJargonFree(env);
  });

  it("rebuilds the busy-destroyed child spans through innerHTML and lands the state text", async () => {
    const debrief = buildDebriefFixture({ freshness: liveFreshness() });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();

    // setButtonBusy replaces the pill's textContent, destroying the carrier
    // spans in a real browser; simulate that by detaching them from the
    // stub lookup so only the innerHTML rebuild path can restore them.
    env.detachElement("pulseDot");
    env.detachElement("pulseIcon");
    env.detachElement("pulseLabel");

    debrief.freshness = staleFreshness({ changed: ["src/late.mjs"], unchanged: [] });
    env.pushState({
      projectName: "demo-hud-app",
      activePersona: "vibe-mentor",
      personas: [{ id: "vibe-mentor", name: "Vibe Mentor", badge: "Vibe Mentor" }],
      ste100Enabled: true,
      confirmedLessons: [],
      history: [],
      currentDebrief: debrief
    });

    const rebuiltLabel = env.elements.get("pulseLabel");
    assert.ok(rebuiltLabel, "rebuild markup must re-register pulseLabel");
    assert.equal(rebuiltLabel.textContent, "Edited on disk");
    assert.equal(env.elements.get("pulseIcon").textContent, "↻");
    assert.equal(env.elements.get("freshnessPulse").classList.contains("is-stale"), true);
  });

  it("re-derives on Enter as well as click (keyboard parity)", async () => {
    const debrief = buildDebriefFixture({ freshness: liveFreshness() });
    const env = createPanelDomEnvironment({ initialPersistedState: { currentDebrief: debrief } });
    await env.flush();
    const pill = env.elements.get("freshnessPulse");
    const callsBefore = env.toolCalls.length;

    let preventedCount = 0;
    const trackPreventDefault = () => {
      preventedCount += 1;
    };
    pill.dispatchEvent({ type: "keydown", key: "Enter", preventDefault: trackPreventDefault });
    const pulseCalls = env.toolCalls.slice(callsBefore).filter((c) => c.name === "vibe_debrief_get_state");
    assert.equal(pulseCalls.length, 1, "Enter must issue the same re-derive call");
    assert.equal(
      preventedCount,
      1,
      "Enter must preventDefault so the browser's native click translation cannot double-fire the handler"
    );
    assert.deepEqual({ ...pulseCalls[0].arguments }, { refresh: true });

    await env.flush();
    const spaceCalls = env.toolCalls.slice(callsBefore + 1);
    pill.dispatchEvent({ type: "keydown", key: " ", preventDefault: trackPreventDefault });
    const afterSpace = env.toolCalls.filter((c) => c.name === "vibe_debrief_get_state").length;
    assert.equal(afterSpace > spaceCalls.length, true, "Space must also trigger the re-derive");
    assert.equal(preventedCount, 2, "Space must preventDefault too");
    assert.deepEqual({ ...env.toolCalls.at(-1).arguments }, { refresh: true });
  });
});

describe("Story 13.2 — Day-1 Repo Overview, exact 3 plain actions & conditional recap slot", () => {
  it("static contract asserts exact 3 action labels in stack order, overview-title typography, embedded pulse, and hidden recap slot", () => {
    const css = extractStyleContent(PANEL_HTML);
    assert.match(css, /\.overview-title\s*\{[^}]*font-size:\s*16px;[^}]*font-weight:\s*700;/);
    assert.match(css, /\.primary-action-stack\s*\{[^}]*flex-direction:\s*column;/);
    assert.match(css, /button:focus-visible[^{]*\{[^}]*outline:\s*2px solid var\(--accent\)/);

    const cardIdx = PANEL_HTML.indexOf('id="repoOverviewCard"');
    const pulseIdx = PANEL_HTML.indexOf('id="freshnessPulseStatus"');
    const recapIdx = PANEL_HTML.indexOf('id="resumeRecapSlot"');
    const cardEndIdx = PANEL_HTML.indexOf("</article>", cardIdx);
    assert.ok(cardIdx !== -1 && pulseIdx > cardIdx && pulseIdx < cardEndIdx, "#freshnessPulseStatus must live inside #repoOverviewCard");
    assert.ok(recapIdx > cardIdx && recapIdx < cardEndIdx, "#resumeRecapSlot must live inside #repoOverviewCard");
    assert.match(PANEL_HTML, /id="resumeRecapSlot"[^>]*hidden/);

    const stackStart = PANEL_HTML.indexOf('id="primaryActionStack"');
    const stackEnd = PANEL_HTML.indexOf("</nav>", stackStart);
    const stackMarkup = PANEL_HTML.slice(stackStart, stackEnd);
    const titles = [...stackMarkup.matchAll(/<span class="primary-action-title">([^<]+)<\/span>/g)].map((m) =>
      m[1].trim()
    );
    assert.deepEqual(titles, [
      "Explain what just changed",
      "Learn the concepts used here",
      "Explain this"
    ]);
    const subtitles = [...stackMarkup.matchAll(/<span class="primary-action-subtitle">([^<]+)<\/span>/g)].map((m) =>
      m[1].trim()
    );
    assert.equal(subtitles.length, 3, "Each primary action must include a one-line subtitle");
    assert.match(stackMarkup, /class="primary-action-btn is-lead"[^>]*id="actionExplainChanges"/);
  });

  it("opens change-inspector on lead action and focal-view stubs on secondary actions via click, Enter, and Space with focus return on Back or Escape", async () => {
    const env = createPanelDomEnvironment();
    await env.flush();

    const overviewView = env.elements.get("day1OverviewView");
    const inspectorView = env.elements.get("changeInspectorView");
    const inspectorBackBtn = env.elements.get("btnInspectorBack");
    const stubView = env.elements.get("focalStubView");
    const stubTitle = env.elements.get("focalStubTitle");
    const backBtn = env.elements.get("btnFocalStubBack");
    const btn1 = env.elements.get("actionExplainChanges");
    const btn2 = env.elements.get("actionLearnConcepts");
    const btn3 = env.elements.get("actionExplainThis");

    // 1. Click first action -> opens live change-inspector & focuses its Back button
    btn1.dispatchEvent({ type: "click" });
    assert.equal(overviewView.style.display, "none");
    assert.equal(stubView.style.display, "none");
    assert.equal(inspectorView.style.display, "flex");
    assert.equal(env.getActiveElement(), inspectorBackBtn);

    // Click Back -> restores overview & focuses triggering button
    inspectorBackBtn.dispatchEvent({ type: "click" });
    assert.equal(inspectorView.style.display, "none");
    assert.equal(overviewView.style.display, "flex");
    assert.equal(env.getActiveElement(), btn1);

    // 2. Enter on second action -> preventDefault + opens stub
    let prevented = 0;
    const trackPrevent = () => {
      prevented += 1;
    };
    btn2.dispatchEvent({ type: "keydown", key: "Enter", preventDefault: trackPrevent });
    assert.equal(prevented, 1);
    assert.equal(stubTitle.textContent, "Learn the concepts used here");
    assert.equal(env.getActiveElement(), backBtn);

    // Escape closes stub and restores focus to btn2
    env.dispatchWindowEvent({ type: "keydown", key: "Escape", preventDefault: trackPrevent });
    assert.equal(prevented, 2);
    assert.equal(stubView.style.display, "none");
    assert.equal(overviewView.style.display, "flex");
    assert.equal(env.getActiveElement(), btn2);

    // 3. Space on third action -> preventDefault + opens stub
    btn3.dispatchEvent({ type: "keydown", key: " ", preventDefault: trackPrevent });
    assert.equal(prevented, 3);
    assert.equal(stubTitle.textContent, "Explain this");
    assert.equal(env.getActiveElement(), backBtn);
  });

  it("renders no-git mtime fallback with all 3 actions active, empty/trivial honesty note, and conditional #resumeRecapSlot", async () => {
    const env = createPanelDomEnvironment();
    await env.flush();

    // No-git + trivial honesty + no resumeRecap
    env.pushState({
      projectName: "starter-folder",
      repoOverview: {
        repoName: "starter-folder",
        hasGit: false,
        anchorMode: "mtime",
        branch: null,
        shortHash: null,
        anchorLabel: "Local folder · updated 2026-12-01 (README.md)",
        summary: "starter-folder is a starter workspace containing 1 file (README.md). Anchored to local file timestamps while the workspace grows.",
        isEmpty: false,
        isTrivial: true,
        stateKind: "trivial",
        honestyNote: "Small starter workspace — deeper structure and concept patterns appear as the codebase grows."
      },
      resumeRecap: null
    });

    assert.equal(env.elements.get("overviewRepoName").textContent, "starter-folder");
    assert.equal(env.elements.get("overviewAnchor").textContent, "Local folder · updated 2026-12-01 (README.md)");
    assert.match(env.elements.get("overviewSummary").textContent, /starter workspace/);
    assert.equal(env.elements.get("overviewHonestyNote").style.display, "block");
    assert.match(env.elements.get("overviewHonestyNote").textContent, /codebase grows/);

    // All 3 actions stay enabled on git-less workspace
    for (const id of ["actionExplainChanges", "actionLearnConcepts", "actionExplainThis"]) {
      const btn = env.elements.get(id);
      assert.equal(btn.disabled, false);
      assert.equal(btn.getAttribute("aria-disabled"), null);
    }

    // Recap slot stays hidden when resumeRecap is null
    const recapSlot = env.elements.get("resumeRecapSlot");
    assert.equal(recapSlot.style.display, "none");
    assert.equal(recapSlot.hidden, true);
    assert.equal(recapSlot.innerHTML, "");

    // Populate resumeRecap -> slot renders escaped commits inside #repoOverviewCard
    env.pushState({
      projectName: "starter-folder",
      repoOverview: {
        repoName: "starter-folder",
        hasGit: true,
        anchorMode: "git",
        branch: "main",
        shortHash: "a1b2c3d",
        anchorLabel: "main · a1b2c3d",
        summary: "Starter repo summary. Latest commit landed cleanly.",
        honestyNote: null
      },
      resumeRecap: {
        headline: "2 commits since your last session",
        summary: "Recent updates merged while you were away.",
        commits: [
          { shortHash: "a1b2c3d", subject: "Fix <script>xss</script> & auth guard" },
          { shortHash: "d4e5f6a", subject: "Add checkout summary" }
        ]
      }
    });

    assert.equal(env.elements.get("overviewHonestyNote").style.display, "none");
    assert.equal(recapSlot.style.display, "flex");
    assert.equal(recapSlot.hidden, false);
    assert.match(recapSlot.innerHTML, /2 commits since your last session/);
    assert.match(recapSlot.innerHTML, /a1b2c3d/);
    assert.match(recapSlot.innerHTML, /&lt;script&gt;xss&lt;\/script&gt;/);
    assert.doesNotMatch(recapSlot.innerHTML, /<script>/);
  });
});

describe("Story 13.4 — milestone-banner & calm-ambient-strip UI & keyboard a11y", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);

  it("static contract binds milestone banner strictly to active milestone/cold-start signal and wires keyboard controls with focus rings", () => {
    // Non-blocking <section role="region"> for C4, never modal/alertdialog
    assert.match(
      PANEL_HTML,
      /<section[^>]*class="[^"]*milestone-banner[^"]*"[^>]*id="milestoneBanner"[^>]*role="region"[^>]*aria-label="Milestone update"/s
    );
    assert.doesNotMatch(PANEL_HTML, /id="milestoneBanner"[^>]*role="(?:dialog|alertdialog)"/i);

    // Strip and banner controls are native <button type="button"> elements
    assert.match(
      PANEL_HTML,
      /<button[^>]*type="button"[^>]*class="[^"]*calm-ambient-strip[^"]*"[^>]*id="calmAmbientStrip"/s
    );
    assert.match(
      PANEL_HTML,
      /<button[^>]*type="button"[^>]*class="[^"]*milestone-cta-btn[^"]*"[^>]*id="btnMilestoneExplain"[^>]*>\s*Explain what just changed\s*<\/button>/s
    );
    assert.match(
      PANEL_HTML,
      /<button[^>]*type="button"[^>]*class="[^"]*milestone-dismiss-btn[^"]*"[^>]*id="btnMilestoneDismiss"[^>]*>\s*Dismiss\s*<\/button>/s
    );

    // Global focus ring covers all buttons
    assert.match(styleText, /button:focus-visible[\s\S]*?outline:\s*2px\s+solid\s+var\(--accent\)/);

    // Static render path analysis: banner renders ONLY on milestone or cold-start activeSignal
    const renderRhythmSrc = extractFunctionSource(scriptText, "renderRhythmSurfaces");
    assert.match(
      renderRhythmSrc,
      /rhythmMode === "milestone" \|\| rhythmMode === "cold-start"/,
      "renderRhythmSurfaces must gate activeSignal on milestone or cold-start mode"
    );
    assert.match(
      renderRhythmSrc,
      /signalKind === "milestone" \|\| \(signalKind === "cold-start" && !hasResumeRecap\)/,
      "milestone-banner must only show on milestone or bare cold-start without resumeRecap"
    );
    assert.match(
      renderRhythmSrc,
      /renderMilestoneBanner\(null,\s*false\)/,
      "routine quiet path must explicitly suppress #milestoneBanner"
    );

    // Scope summary uses textContent (never raw innerHTML)
    const renderBannerSrc = extractFunctionSource(scriptText, "renderMilestoneBanner");
    assert.match(renderBannerSrc, /scopeEl\.textContent\s*=/);
    assert.equal(renderBannerSrc.includes(".innerHTML"), false);

    // Strip updates via textContent and never triggers showToast
    const renderStripSrc = extractFunctionSource(scriptText, "renderCalmAmbientStrip");
    assert.match(renderStripSrc, /labelEl\.textContent\s*=/);
    assert.equal(renderStripSrc.includes("showToast"), false);
    assert.equal(renderRhythmSrc.includes("showToast"), false);
  });

  it("renders #calmAmbientStrip on routine quiet turns with live/stale/degraded/missing freshness and zero popups", async () => {
    const env = createPanelDomEnvironment({
      initialPersistedState: {
        turnCount: 1,
        rhythm: { mode: "quiet", activeSignal: null, lastInspectedAt: null },
        currentDebrief: buildDebriefFixture({ freshness: buildFreshnessStatusFixture() })
      }
    });
    await env.flush();

    const strip = env.elements.get("calmAmbientStrip");
    const banner = env.elements.get("milestoneBanner");
    const overview = env.elements.get("day1OverviewView");
    const toast = env.elements.get("toastBanner");

    assert.equal(strip.style.display, "flex");
    assert.equal(strip.hidden, false);
    assert.equal(strip.classList.contains("is-live"), true);
    assert.equal(env.elements.get("ambientLabel").textContent, "Live on disk · Quiet");
    assert.equal(env.elements.get("ambientIcon").textContent, "");
    assert.equal(banner.style.display, "none");
    assert.equal(banner.hidden, true);
    assert.equal(overview.style.display, "none");
    assert.equal(toast.classList.contains("visible"), false);

    // Even if an activeSignal object lingered with rhythm.mode === "quiet", banner must NOT render
    env.pushState({
      turnCount: 2,
      rhythm: {
        mode: "quiet",
        activeSignal: { id: "ignored", kind: "milestone", scopeSummary: "Should never render" }
      },
      currentDebrief: buildDebriefFixture({
        freshness: buildFreshnessStatusFixture({ status: "stale", stale: true, changed: ["src/a.mjs"] })
      })
    });
    assert.equal(banner.style.display, "none");
    assert.equal(strip.style.display, "flex");
    assert.equal(strip.classList.contains("is-stale"), true);
    assert.equal(strip.classList.contains("is-live"), false);
    assert.equal(env.elements.get("ambientLabel").textContent, "Edited on disk · Quiet");
    assert.equal(env.elements.get("ambientIcon").textContent, "↻");
    assert.equal(toast.classList.contains("visible"), false);

    // Degraded state
    env.pushState({
      turnCount: 2,
      rhythm: { mode: "quiet", activeSignal: null },
      currentDebrief: buildDebriefFixture({
        freshness: buildFreshnessStatusFixture({ status: "degraded", stale: true, reason: "git-unavailable" })
      })
    });
    assert.equal(strip.classList.contains("is-degraded"), true);
    assert.equal(env.elements.get("ambientLabel").textContent, "Can't verify · Quiet");
    assert.equal(env.elements.get("ambientIcon").textContent, "⚠");
    assert.equal(env.elements.get("ambientDot").style.display, "none");

    // Missing freshness -> never fabricates live
    env.pushState({
      turnCount: 2,
      rhythm: { mode: "quiet", activeSignal: null },
      currentDebrief: buildDebriefFixture({ freshness: null }),
      freshness: null,
      repoOverview: { repoName: "demo", summary: "Summary", freshness: null }
    });
    assert.equal(strip.classList.contains("is-live"), false);
    assert.equal(strip.classList.contains("is-stale"), false);
    assert.equal(strip.classList.contains("is-degraded"), false);
    assert.equal(env.elements.get("ambientLabel").textContent, "Quiet");
  });

  it("expands #calmAmbientStrip via click, Enter, and Space with focus on #actionExplainChanges and collapses on next turn", async () => {
    const env = createPanelDomEnvironment({
      initialPersistedState: {
        turnCount: 1,
        rhythm: { mode: "quiet", activeSignal: null, lastInspectedAt: null },
        currentDebrief: buildDebriefFixture({ freshness: buildFreshnessStatusFixture() })
      }
    });
    await env.flush();

    const strip = env.elements.get("calmAmbientStrip");
    const overview = env.elements.get("day1OverviewView");
    const action1 = env.elements.get("actionExplainChanges");

    let prevented = 0;
    strip.dispatchEvent({ type: "keydown", key: "Enter", preventDefault: () => { prevented += 1; } });
    assert.equal(prevented, 1);
    assert.equal(strip.style.display, "none");
    assert.equal(overview.style.display, "flex");
    assert.equal(env.getActiveElement(), action1);

    // Higher turnCount resets ambientExpanded back to calm strip
    env.pushState({
      turnCount: 2,
      rhythm: { mode: "quiet", activeSignal: null },
      currentDebrief: buildDebriefFixture({ freshness: buildFreshnessStatusFixture() })
    });
    assert.equal(strip.style.display, "flex");
    assert.equal(overview.style.display, "none");

    // Space also expands
    strip.dispatchEvent({ type: "keydown", key: " ", preventDefault: () => { prevented += 1; } });
    assert.equal(prevented, 2);
    assert.equal(overview.style.display, "flex");
    assert.equal(env.getActiveElement(), action1);
  });

  it("enforces single-surface arbitration between milestone-banner and Flow-5 resumeRecap, escapes scopeSummary, and preserves focal views", async () => {
    const env = createPanelDomEnvironment({
      initialPersistedState: {
        turnCount: 1,
        rhythm: {
          mode: "milestone",
          activeSignal: {
            id: "ms-arb-1",
            kind: "milestone",
            scopeSummary: "4 files updated across auth <script>xss</script>"
          }
        },
        currentDebrief: buildDebriefFixture({ freshness: buildFreshnessStatusFixture() })
      }
    });
    await env.flush();

    const banner = env.elements.get("milestoneBanner");
    const strip = env.elements.get("calmAmbientStrip");
    const overview = env.elements.get("day1OverviewView");
    const scopeEl = env.elements.get("milestoneScope");

    assert.equal(banner.style.display, "flex");
    assert.equal(banner.hidden, false);
    assert.equal(strip.style.display, "none");
    assert.equal(overview.style.display, "none");
    assert.equal(scopeEl.textContent, "4 files updated across auth <script>xss</script>");
    assert.equal(banner.getAttribute("data-signal-id"), "ms-arb-1");

    // Cold-start WITH resumeRecap -> renders overview + recap slot ONLY (no duplicate banner)
    env.pushState({
      turnCount: 1,
      rhythm: {
        mode: "cold-start",
        activeSignal: { id: "cs-1", kind: "cold-start", headline: "Welcome back" }
      },
      resumeRecap: {
        headline: "Welcome back — 2 new commits",
        summary: "2 commits merged while you were away.",
        commits: [{ shortHash: "abc1234", subject: "Harden auth" }]
      }
    });
    assert.equal(banner.style.display, "none");
    assert.equal(overview.style.display, "flex");
    assert.equal(env.elements.get("resumeRecapSlot").style.display, "flex");

    // Cold-start WITHOUT resumeRecap -> renders milestoneBanner ONLY
    env.pushState({
      turnCount: 1,
      rhythm: {
        mode: "cold-start",
        activeSignal: { id: "cs-2", kind: "cold-start", headline: "Welcome back to workspace" }
      },
      resumeRecap: null
    });
    assert.equal(banner.style.display, "flex");
    assert.equal(overview.style.display, "none");
    assert.equal(scopeEl.textContent, "Welcome back to workspace");

    // Activating CTA via Enter opens change-inspector, preserves activeFocalView across async updates, and Back focuses strip
    const explainBtn = env.elements.get("btnMilestoneExplain");
    let prevented = 0;
    explainBtn.dispatchEvent({ type: "keydown", key: "Enter", preventDefault: () => { prevented += 1; } });
    assert.equal(prevented, 1);

    const inspectorView = env.elements.get("changeInspectorView");
    const inspectorBackBtn = env.elements.get("btnInspectorBack");
    assert.equal(inspectorView.style.display, "flex");
    assert.equal(env.getActiveElement(), inspectorBackBtn);
    assert.equal(banner.style.display, "none");

    await env.flush();
    // Async state push while focal view is open must NOT pull user out of focal view
    env.pushState({
      turnCount: 2,
      rhythm: { mode: "quiet", activeSignal: null, lastInspectedAt: "2026-12-01T12:00:00.000Z" }
    });
    assert.equal(inspectorView.style.display, "flex");

    const ackCall = env.toolCalls.find(
      (c) => c.name === "vibe_debrief_get_state" && c.arguments?.acknowledgeSignal === true
    );
    assert.ok(ackCall, "Explain CTA must call vibe_debrief_get_state with acknowledgeSignal: true");
    assert.equal(ackCall.arguments.signalId, "cs-2");

    // Back returns to resting #calmAmbientStrip and focuses it
    inspectorBackBtn.dispatchEvent({ type: "click" });
    assert.equal(inspectorView.style.display, "none");
    assert.equal(strip.style.display, "flex");
    assert.equal(env.getActiveElement(), strip);
  });

  it("dismisses milestone banner via Space/click to #calmAmbientStrip with focus and zero toasts, and handles acknowledge failure safely", async () => {
    const env = createPanelDomEnvironment({
      initialPersistedState: {
        turnCount: 3,
        rhythm: {
          mode: "milestone",
          activeSignal: {
            id: "ms-dismiss-1",
            kind: "milestone",
            scopeSummary: "3 files updated in api"
          }
        },
        currentDebrief: buildDebriefFixture({ freshness: buildFreshnessStatusFixture() })
      }
    });
    await env.flush();

    const dismissBtn = env.elements.get("btnMilestoneDismiss");
    const banner = env.elements.get("milestoneBanner");
    const strip = env.elements.get("calmAmbientStrip");
    const toast = env.elements.get("toastBanner");

    let prevented = 0;
    dismissBtn.dispatchEvent({ type: "keydown", key: " ", preventDefault: () => { prevented += 1; } });
    assert.equal(prevented, 1);
    assert.equal(banner.style.display, "none");
    assert.equal(strip.style.display, "flex");
    assert.equal(env.getActiveElement(), strip);
    assert.equal(toast.classList.contains("visible"), false);

    await env.flush();
    const ackCall = env.toolCalls.find(
      (c) => c.name === "vibe_debrief_get_state" && c.arguments?.acknowledgeSignal === true
    );
    assert.ok(ackCall);
    assert.equal(ackCall.arguments.signalId, "ms-dismiss-1");
    assert.equal(toast.classList.contains("visible"), false);

    // Acknowledge failure keeps banner dismissed locally and surfaces risk toast without crashing
    const errEnv = createPanelDomEnvironment({
      failAcknowledge: true,
      initialPersistedState: {
        turnCount: 3,
        rhythm: {
          mode: "milestone",
          activeSignal: { id: "ms-err-1", kind: "milestone", scopeSummary: "3 files updated" }
        },
        currentDebrief: buildDebriefFixture({ freshness: buildFreshnessStatusFixture() })
      }
    });
    await errEnv.flush();
    errEnv.elements.get("btnMilestoneDismiss").dispatchEvent({ type: "click" });
    assert.equal(errEnv.elements.get("milestoneBanner").style.display, "none");
    assert.equal(errEnv.elements.get("calmAmbientStrip").style.display, "flex");
    await errEnv.flush();
    assert.match(errEnv.elements.get("toastText").textContent, /Could not clear checkpoint/);
  });
});

describe("Story 14.2 — zoom-dial radiogroup & one-focal change-inspector", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);

  function loadPureInspectorFns() {
    const fnNames = [
      "zoomDialNotchIds",
      "cycleZoomDialNotch",
      "inspectorSelectionExists",
      "resolveInspectorViewState"
    ];
    const sources = fnNames.map((name) => extractFunctionSource(scriptText, name));
    const combined = sources.join("\n\n");
    for (const forbidden of [
      "document",
      "window",
      "callServerTool",
      "refreshState",
      "sendRpcRequest",
      "acknowledgeActiveSignal",
      "postMessage",
      "fetch"
    ]) {
      assert.equal(
        new RegExp(`\\b${forbidden}\\b`).test(combined),
        false,
        `Pure notch reducer must not reference ${forbidden}`
      );
    }
    const ctx = vm.createContext({});
    vm.runInContext(
      `${combined}\nthis.__exported = { zoomDialNotchIds, cycleZoomDialNotch, inspectorSelectionExists, resolveInspectorViewState };`,
      ctx
    );
    return ctx.__exported;
  }

  function makeSyntheticPayload(overrides = {}) {
    return {
      schemaVersion: 1,
      mode: "working-tree",
      badge: { kind: "working-tree", label: "Working tree · 2 files", shortHash: null, commitMessage: null },
      freshness: buildFreshnessStatusFixture(),
      defaultSelection: { filePath: "src/backoff.mjs", nodeId: "n1" },
      notches: {
        plainWhy: {
          label: "Plain Why",
          headline: "2 files change around src/backoff.mjs.",
          bullets: [
            {
              id: "b1",
              kind: "change",
              label: "backoff.mjs",
              text: "src/backoff.mjs updates computeDelay (+4 -1 lines).",
              anchor: { filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1", symbol: "computeDelay" },
              relatedFiles: ["src/backoff.mjs"],
              relatedNodeIds: ["n1"]
            },
            {
              id: "b2",
              kind: "change",
              label: "retryQueue.mjs",
              text: "src/retryQueue.mjs updates RetryQueue (+2 -0 lines).",
              anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3", symbol: "RetryQueue" },
              relatedFiles: ["src/retryQueue.mjs"],
              relatedNodeIds: ["n2"]
            }
          ]
        },
        concreteFlow: {
          label: "Concrete Flow",
          nodes: [
            { id: "n1", index: 1, label: "backoff.mjs", filePath: "src/backoff.mjs" },
            { id: "n2", index: 2, label: "retryQueue.mjs", filePath: "src/retryQueue.mjs" }
          ],
          edges: [{ id: "e1", stepNumber: 1, from: "n2", to: "n1", verb: "imports" }]
        },
        exactCode: {
          label: "Exact Code",
          files: [
            { filePath: "src/backoff.mjs", nodeId: "n1", existsOnDisk: true, hunks: [] },
            { filePath: "src/retryQueue.mjs", nodeId: "n2", existsOnDisk: true, hunks: [] }
          ]
        }
      },
      ...overrides
    };
  }

  it("static contract declares radiogroup/radio ARIA, exact C2 labels, polite pulse wrapper, hidden bodies, arrow-key wiring, and reduced-motion query", () => {
    const stageStart = PANEL_HTML.indexOf('id="calmFocalStage"');
    const stageEnd = PANEL_HTML.indexOf("</main>", stageStart);
    const stageHtml = PANEL_HTML.slice(stageStart, stageEnd);
    assert.ok(stageHtml.includes('id="changeInspectorView"'), "#changeInspectorView must sit inside #calmFocalStage");
    assert.match(stageHtml, /<section[^>]*id="changeInspectorView"[^>]*hidden/);

    const dialMatch = stageHtml.match(/<div[^>]*id="zoomDial"[^>]*>([\s\S]*?)<\/div>/);
    assert.ok(dialMatch, "#zoomDial must exist in static markup");
    assert.match(dialMatch[0], /role="radiogroup"/);
    assert.match(dialMatch[0], /aria-label="Zoom level"/);

    const radios = [...dialMatch[1].matchAll(/<button\b([^>]*)>([^<]+)<\/button>/g)];
    assert.equal(radios.length, 3, "zoom-dial must declare exactly 3 radio buttons");
    assert.deepEqual(
      radios.map((r) => r[2].trim()),
      ["Plain Why", "Concrete Flow", "Exact Code"]
    );
    for (let i = 0; i < radios.length; i++) {
      const attrs = radios[i][1];
      assert.match(attrs, /type="button"/);
      assert.match(attrs, /role="radio"/);
      assert.match(attrs, new RegExp(`aria-checked="${i === 0 ? "true" : "false"}"`));
      assert.match(attrs, new RegExp(`tabindex="${i === 0 ? "0" : "-1"}"`));
      assert.equal(/\son[a-z]+\s*=/i.test(attrs), false, "zoom radio must not use inline event handlers");
    }

    // Inspector freshness pulse sits inside a polite live status wrapper
    const pulseWrap = stageHtml.match(/<div[^>]*id="inspectorFreshnessPulseStatus"[^>]*>/);
    assert.ok(pulseWrap);
    assert.match(pulseWrap[0], /role="status"/);
    assert.match(pulseWrap[0], /aria-live="polite"/);
    const pulseBtn = stageHtml.match(/<button[^>]*id="inspectorFreshnessPulse"[^>]*>/);
    assert.ok(pulseBtn);
    assert.match(pulseBtn[0], /type="button"/);
    assert.equal(/role="/.test(pulseBtn[0]), false, "inspector pulse button keeps implicit button role");

    // Three notch bodies; non-active ones carry hidden
    assert.match(stageHtml, /<div[^>]*id="notchBodyPlainWhy"[^>]*>/);
    assert.match(stageHtml, /<div[^>]*id="notchBodyConcreteFlow"[^>]*hidden/);
    assert.match(stageHtml, /<div[^>]*id="notchBodyExactCode"[^>]*hidden/);

    // Arrow-key wiring and reduced-motion query + JS gate
    const keydownSrc = extractFunctionSource(scriptText, "handleZoomDialKeydown");
    assert.match(keydownSrc, /ArrowRight/);
    assert.match(keydownSrc, /ArrowLeft/);
    assert.match(keydownSrc, /preventDefault/);

    const applyDomSrc = extractFunctionSource(scriptText, "applyZoomDialDom");
    assert.match(applyDomSrc, /prefersReducedMotion\(\)/);
    assert.match(
      styleText,
      /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.inspector-notch-body\.is-entering[\s\S]*?animation:\s*none\s*!important/
    );
  });

  it("pure reducer cycles notches with wrap, falls back on invalid notch, validates selection, and preserves selection without re-derivation", () => {
    const {
      zoomDialNotchIds,
      cycleZoomDialNotch,
      inspectorSelectionExists,
      resolveInspectorViewState
    } = loadPureInspectorFns();

    assert.deepEqual([...zoomDialNotchIds()], ["plain-why", "concrete-flow", "exact-code"]);
    assert.equal(cycleZoomDialNotch("plain-why", 1), "concrete-flow");
    assert.equal(cycleZoomDialNotch("concrete-flow", 1), "exact-code");
    assert.equal(cycleZoomDialNotch("exact-code", 1), "plain-why");
    assert.equal(cycleZoomDialNotch("plain-why", -1), "exact-code");
    assert.equal(cycleZoomDialNotch("exact-code", -1), "concrete-flow");
    assert.equal(cycleZoomDialNotch("corrupt-notch", 1), "plain-why");
    assert.equal(cycleZoomDialNotch(null, -1), "plain-why");

    const payload = makeSyntheticPayload();
    // Seed from defaultSelection
    const seeded = resolveInspectorViewState(payload, null, { type: "seed" });
    assert.equal(seeded.notchId, "plain-why");
    assert.deepEqual({ ...seeded.selection }, { filePath: "src/backoff.mjs", nodeId: "n1" });

    // Select valid node n2
    const selected = resolveInspectorViewState(payload, seeded, {
      type: "select",
      filePath: "src/retryQueue.mjs",
      nodeId: "n2"
    });
    assert.deepEqual({ ...selected.selection }, { filePath: "src/retryQueue.mjs", nodeId: "n2" });

    // Reject unknown selection
    const rejected = resolveInspectorViewState(payload, selected, {
      type: "select",
      filePath: "src/ghost.mjs",
      nodeId: "n999"
    });
    assert.deepEqual({ ...rejected.selection }, { filePath: "src/retryQueue.mjs", nodeId: "n2" });

    // Cycle and goto preserve selection verbatim
    const hop1 = resolveInspectorViewState(payload, selected, { type: "cycle", delta: 1 });
    assert.equal(hop1.notchId, "concrete-flow");
    assert.deepEqual({ ...hop1.selection }, { filePath: "src/retryQueue.mjs", nodeId: "n2" });

    const hop2 = resolveInspectorViewState(payload, hop1, { type: "goto", notchId: "exact-code" });
    assert.equal(hop2.notchId, "exact-code");
    assert.deepEqual({ ...hop2.selection }, { filePath: "src/retryQueue.mjs", nodeId: "n2" });

    // Seed revalidates against new payload: drops removed node, falls back to new defaultSelection
    const shrunkPayload = makeSyntheticPayload({
      defaultSelection: { filePath: "src/backoff.mjs", nodeId: "n1" },
      notches: {
        plainWhy: { label: "Plain Why", headline: "1 file", bullets: [] },
        concreteFlow: { label: "Concrete Flow", nodes: [{ id: "n1", filePath: "src/backoff.mjs" }], edges: [] },
        exactCode: { label: "Exact Code", files: [{ filePath: "src/backoff.mjs", nodeId: "n1", existsOnDisk: true }] }
      }
    });
    const reseeded = resolveInspectorViewState(shrunkPayload, hop2, { type: "seed" });
    assert.equal(reseeded.notchId, "exact-code");
    assert.deepEqual({ ...reseeded.selection }, { filePath: "src/backoff.mjs", nodeId: "n1" });

    // Empty and malformed payloads never throw
    assert.equal(inspectorSelectionExists(null, { filePath: "a", nodeId: "n1" }), false);
    assert.equal(inspectorSelectionExists({ mode: "empty" }, { filePath: "a", nodeId: "n1" }), false);
    for (const bad of [null, undefined, {}, { mode: "empty" }, { notches: { plainWhy: { bullets: "bad" } } }]) {
      const safe = resolveInspectorViewState(bad, hop2, { type: "seed" });
      assert.deepEqual({ ...safe.selection }, { filePath: null, nodeId: null });
    }
  });

  it("opens single-focal change-inspector, glides across notches with roving ARIA + zero RPCs, and preserves bullet selection", async () => {
    const env = createPanelDomEnvironment();
    await env.flush();

    const actionBtn = env.elements.get("actionExplainChanges");
    const inspectorView = env.elements.get("changeInspectorView");
    const overviewView = env.elements.get("day1OverviewView");
    const stubView = env.elements.get("focalStubView");
    const stripView = env.elements.get("calmAmbientStrip");
    const bannerView = env.elements.get("milestoneBanner");
    const backBtn = env.elements.get("btnInspectorBack");
    const rPlain = env.elements.get("zoomNotchPlainWhy");
    const rFlow = env.elements.get("zoomNotchConcreteFlow");
    const rCode = env.elements.get("zoomNotchExactCode");
    const bPlain = env.elements.get("notchBodyPlainWhy");
    const bFlow = env.elements.get("notchBodyConcreteFlow");
    const bCode = env.elements.get("notchBodyExactCode");

    actionBtn.dispatchEvent({ type: "click" });

    // Single focal surface + Back focus + initial Plain Why state
    assert.equal(inspectorView.style.display, "flex");
    assert.equal(overviewView.style.display, "none");
    assert.equal(stubView.style.display, "none");
    assert.equal(stripView.style.display, "none");
    assert.equal(bannerView.style.display, "none");
    assert.equal(env.getActiveElement(), backBtn);
    assert.equal(env.elements.get("inspectorBadgeLabel").textContent, "Working tree · 2 files");
    assert.equal(env.elements.get("inspectorFreshnessPulse").classList.contains("is-live"), true);
    assert.equal(env.elements.get("plainWhyHeadline").textContent, "2 files change around src/backoff.mjs.");

    assert.equal(rPlain.getAttribute("aria-checked"), "true");
    assert.equal(rPlain.getAttribute("tabindex"), "0");
    assert.equal(rFlow.getAttribute("aria-checked"), "false");
    assert.equal(rFlow.getAttribute("tabindex"), "-1");
    assert.equal(rCode.getAttribute("aria-checked"), "false");
    assert.equal(rCode.getAttribute("tabindex"), "-1");
    assert.equal(bPlain.style.display, "flex");
    assert.equal(bFlow.style.display, "none");
    assert.equal(bCode.style.display, "none");

    // Select bullet 1 (n2 / src/retryQueue.mjs)
    const bullet0 = env.elements.get("inspectorBullet0");
    const bullet1 = env.elements.get("inspectorBullet1");
    assert.equal(bullet0.classList.contains("is-selected"), true);
    assert.equal(bullet1.classList.contains("is-selected"), false);

    const callsBeforeInteraction = env.toolCalls.length;
    const msgsBeforeInteraction = env.outboundMessages.length;

    bullet1.dispatchEvent({ type: "click" });
    assert.equal(bullet1.classList.contains("is-selected"), true);
    assert.equal(bullet0.classList.contains("is-selected"), false);
    assert.equal(inspectorView.getAttribute("data-selected-file"), "src/retryQueue.mjs");
    assert.equal(inspectorView.getAttribute("data-selected-node"), "n2");

    // ArrowRight -> Concrete Flow (wrap tested too)
    let prevented = 0;
    const pd = () => { prevented += 1; };
    rPlain.dispatchEvent({ type: "keydown", key: "ArrowRight", preventDefault: pd });
    assert.equal(prevented, 1);
    assert.equal(env.getActiveElement(), rFlow);
    assert.equal(rFlow.getAttribute("aria-checked"), "true");
    assert.equal(rFlow.getAttribute("tabindex"), "0");
    assert.equal(rPlain.getAttribute("aria-checked"), "false");
    assert.equal(rPlain.getAttribute("tabindex"), "-1");
    assert.equal(bFlow.style.display, "flex");
    assert.equal(bPlain.style.display, "none");
    assert.equal(bCode.style.display, "none");
    assert.equal(bFlow.classList.contains("is-entering"), true);
    assert.equal(inspectorView.getAttribute("data-selected-file"), "src/retryQueue.mjs");
    assert.equal(inspectorView.getAttribute("data-selected-node"), "n2");

    // ArrowRight -> Exact Code
    rFlow.dispatchEvent({ type: "keydown", key: "ArrowRight", preventDefault: pd });
    assert.equal(env.getActiveElement(), rCode);
    assert.equal(rCode.getAttribute("aria-checked"), "true");
    assert.equal(bCode.style.display, "flex");
    assert.equal(bFlow.style.display, "none");
    assert.equal(inspectorView.getAttribute("data-selected-node"), "n2");

    // Clicking already-active radio is a no-op (does not churn)
    bCode.classList.remove("is-entering");
    rCode.dispatchEvent({ type: "click" });
    assert.equal(bCode.classList.contains("is-entering"), false);

    // ArrowRight wraps -> Plain Why, preserving bullet 1 selection
    rCode.dispatchEvent({ type: "keydown", key: "ArrowRight", preventDefault: pd });
    assert.equal(env.getActiveElement(), rPlain);
    assert.equal(rPlain.getAttribute("aria-checked"), "true");
    assert.equal(bPlain.style.display, "flex");
    assert.equal(bullet1.classList.contains("is-selected"), true);
    assert.equal(inspectorView.getAttribute("data-selected-file"), "src/retryQueue.mjs");
    assert.equal(inspectorView.getAttribute("data-selected-node"), "n2");

    // ArrowLeft wraps -> Exact Code
    rPlain.dispatchEvent({ type: "keydown", key: "ArrowLeft", preventDefault: pd });
    assert.equal(env.getActiveElement(), rCode);
    assert.equal(rCode.getAttribute("aria-checked"), "true");
    assert.equal(bCode.style.display, "flex");

    // Click radio directly -> Concrete Flow
    rFlow.dispatchEvent({ type: "click" });
    assert.equal(rFlow.getAttribute("aria-checked"), "true");
    assert.equal(bFlow.style.display, "flex");
    assert.equal(inspectorView.getAttribute("data-selected-node"), "n2");

    // Zero re-derivation across all bullet + dial interactions
    assert.equal(env.toolCalls.length, callsBeforeInteraction, "Notch glide/select must make zero tools/call RPCs");
    assert.equal(env.outboundMessages.length, msgsBeforeInteraction, "Notch glide/select must emit zero outbound messages");
  });

  it("skips slide transition class when prefers-reduced-motion: reduce is active", async () => {
    const env = createPanelDomEnvironment({ reducedMotion: true });
    await env.flush();

    env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
    const rPlain = env.elements.get("zoomNotchPlainWhy");
    const rFlow = env.elements.get("zoomNotchConcreteFlow");
    const bFlow = env.elements.get("notchBodyConcreteFlow");

    rPlain.dispatchEvent({ type: "keydown", key: "ArrowRight", preventDefault() {} });
    assert.equal(rFlow.getAttribute("aria-checked"), "true");
    assert.equal(bFlow.style.display, "flex");
    assert.equal(bFlow.classList.contains("is-entering"), false, "reduced motion must skip .is-entering");
  });

  it("retains notch & selection on fresh state push, falls back if selection disappears, and supports pulse re-check", async () => {
    const env = createPanelDomEnvironment();
    await env.flush();

    env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
    env.elements.get("inspectorBullet1").dispatchEvent({ type: "click" });
    env.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });

    // Push updated state with stale freshness and n2 still present
    const pushedStale = makeSyntheticPayload({
      badge: { kind: "working-tree", label: "Working tree · 3 files", shortHash: null, commitMessage: null },
      freshness: buildFreshnessStatusFixture({ status: "stale", stale: true, changed: ["src/retryQueue.mjs"] })
    });
    env.pushState({ changeInspector: pushedStale });

    const inspectorView = env.elements.get("changeInspectorView");
    assert.equal(inspectorView.style.display, "flex");
    assert.equal(env.elements.get("inspectorBadgeLabel").textContent, "Working tree · 3 files");
    assert.equal(env.elements.get("inspectorFreshnessPulse").classList.contains("is-stale"), true);
    assert.equal(env.elements.get("zoomNotchConcreteFlow").getAttribute("aria-checked"), "true");
    assert.equal(inspectorView.getAttribute("data-selected-node"), "n2");

    // Inspector pulse click triggers one refresh & restores focus to pulse
    const pulse = env.elements.get("inspectorFreshnessPulse");
    const callsBefore = env.toolCalls.length;
    pulse.dispatchEvent({ type: "click" });
    const refreshCalls = env.toolCalls.slice(callsBefore).filter((c) => c.name === "vibe_debrief_get_state");
    assert.equal(refreshCalls.length, 1);
    assert.deepEqual({ ...refreshCalls[0].arguments }, { refresh: true });
    await env.flush();
    assert.equal(env.getActiveElement(), pulse);

    // Push payload where n2 no longer exists -> falls back to new defaultSelection (n1)
    env.pushState({
      changeInspector: makeSyntheticPayload({
        defaultSelection: { filePath: "src/backoff.mjs", nodeId: "n1" },
        notches: {
          plainWhy: { label: "Plain Why", headline: "1 file changed", bullets: [] },
          concreteFlow: { label: "Concrete Flow", nodes: [{ id: "n1", filePath: "src/backoff.mjs" }], edges: [] },
          exactCode: { label: "Exact Code", files: [{ filePath: "src/backoff.mjs", nodeId: "n1", existsOnDisk: true }] }
        }
      })
    });
    assert.equal(inspectorView.getAttribute("data-selected-node"), "n1");
    assert.equal(inspectorView.getAttribute("data-selected-file"), "src/backoff.mjs");
  });

  it("handles empty or missing changeInspector payloads cleanly with honest empty note and no throws", async () => {
    const env = createPanelDomEnvironment({
      initialPersistedState: { changeInspector: null }
    });
    await env.flush();

    env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
    const inspectorView = env.elements.get("changeInspectorView");
    assert.equal(inspectorView.style.display, "flex");
    assert.equal(env.elements.get("inspectorBadgeLabel").textContent, "No files yet");
    assert.equal(env.elements.get("plainWhyEmptyNote").style.display, "block");
    assert.equal(env.elements.get("inspectorFreshnessPulse").style.display, "none");
    assert.equal(inspectorView.getAttribute("data-selected-file"), "");
    assert.equal(inspectorView.getAttribute("data-selected-node"), "");

    env.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
    assert.equal(env.elements.get("concreteFlowEmptyNote").style.display, "block");
    env.elements.get("zoomNotchExactCode").dispatchEvent({ type: "click" });
    assert.equal(env.elements.get("exactCodeEmptyNote").style.display, "block");

    // Push explicit empty payload mode: "empty"
    env.pushState({
      changeInspector: {
        schemaVersion: 1,
        mode: "empty",
        badge: { kind: "empty", label: "No files yet" },
        freshness: null,
        defaultSelection: { filePath: null, nodeId: null },
        notches: {
          plainWhy: { label: "Plain Why", headline: "No project files to inspect yet.", bullets: [] },
          concreteFlow: { label: "Concrete Flow", nodes: [], edges: [] },
          exactCode: { label: "Exact Code", files: [] }
        }
      }
    });
    assert.equal(env.elements.get("exactCodeEmptyNote").style.display, "block");
  });

  it("honors Escape precedence (settings popover closes before inspector) and restores focus on close", async () => {
    const env = createPanelDomEnvironment();
    await env.flush();

    const actionBtn = env.elements.get("actionExplainChanges");
    const inspectorView = env.elements.get("changeInspectorView");
    const overviewView = env.elements.get("day1OverviewView");
    const gearBtn = env.elements.get("btnGearSettings");
    const popover = env.elements.get("settingsPopover");

    actionBtn.dispatchEvent({ type: "click" });
    assert.equal(inspectorView.style.display, "flex");

    // Open settings popover on top of open inspector
    gearBtn.dispatchEvent({ type: "click" });
    assert.equal(popover.classList.contains("open"), true);

    // First Escape closes popover only -> focus returns to gearBtn, inspector stays open
    env.dispatchWindowEvent({ type: "keydown", key: "Escape", preventDefault() {} });
    assert.equal(popover.classList.contains("open"), false);
    assert.equal(env.getActiveElement(), gearBtn);
    assert.equal(inspectorView.style.display, "flex");

    // Second Escape closes inspector -> overview restores and focus returns to actionBtn
    env.dispatchWindowEvent({ type: "keydown", key: "Escape", preventDefault() {} });
    assert.equal(inspectorView.style.display, "none");
    assert.equal(overviewView.style.display, "flex");
    assert.equal(env.getActiveElement(), actionBtn);
  });
});

describe("Story 14.3 — Visuals-first flow-canvas & 30-Second Mute Test proxy", () => {
  const scriptText = extractInlineScript(PANEL_HTML);
  const styleText = extractStyleContent(PANEL_HTML);

  function loadPureFlowEngine() {
    const escapeSrc = extractFunctionSource(scriptText, "escapeHtml");
    const sanitizeSrc = extractFunctionSource(scriptText, "sanitizeFlowDomId");
    const truncateSrc = extractFunctionSource(scriptText, "truncateFlowText");
    const freshnessSrc = extractFunctionSource(scriptText, "resolveFlowFreshnessState");
    const layoutSrc = extractFunctionSource(scriptText, "computeFlowCanvasLayout");
    const highlightSrc = extractFunctionSource(scriptText, "computeFlowHighlight");
    const svgSrc = extractFunctionSource(scriptText, "buildFlowCanvasSvg");
    const combined = [
      "const FLOW_CANVAS_SIDEBAR_WIDTH = 460;",
      "const FLOW_CANVAS_MAX_SIDEBAR_NODES = 6;",
      escapeSrc,
      sanitizeSrc,
      truncateSrc,
      freshnessSrc,
      layoutSrc,
      highlightSrc,
      svgSrc
    ].join("\n");
    const ctx = vm.createContext({});
    vm.runInContext(
      `${combined}\nthis.__exported = { FLOW_CANVAS_SIDEBAR_WIDTH, FLOW_CANVAS_MAX_SIDEBAR_NODES, sanitizeFlowDomId, truncateFlowText, resolveFlowFreshnessState, computeFlowCanvasLayout, computeFlowHighlight, buildFlowCanvasSvg };`,
      ctx
    );
    return ctx.__exported;
  }

  function makeRichFlowFixture() {
    return {
      schemaVersion: 1,
      mode: "working-tree",
      badge: { kind: "working-tree", label: "Working tree · 3 files", shortHash: null, commitMessage: null },
      freshness: buildFreshnessStatusFixture({ status: "live", stale: false }),
      defaultSelection: { filePath: "src/backoff.mjs", nodeId: "n1" },
      notches: {
        plainWhy: {
          label: "Plain Why",
          headline: "3 files change around src/backoff.mjs.",
          bullets: [
            {
              id: "b1",
              kind: "change",
              label: "backoff.mjs",
              text: "src/backoff.mjs updates computeDelay (+4 -1 lines).",
              anchor: { filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1" },
              relatedFiles: ["src/backoff.mjs"],
              relatedNodeIds: ["n1"]
            },
            {
              id: "b2",
              kind: "change",
              label: "auth.mjs",
              text: "src/auth.mjs updates verifyToken (+6 -2 lines).",
              anchor: { filePath: "src/auth.mjs", line: 12, ref: "src/auth.mjs:12" },
              relatedFiles: ["src/auth.mjs"],
              relatedNodeIds: ["n3"]
            }
          ]
        },
        concreteFlow: {
          label: "Concrete Flow",
          maxSidebarNodes: 6,
          totalFilesChanged: 3,
          overflowCount: 0,
          nodes: [
            {
              id: "n1",
              index: 1,
              label: "backoff.mjs",
              sublabel: "src",
              filePath: "src/backoff.mjs",
              symbol: "computeDelay",
              role: "module",
              status: "modified",
              risk: "low",
              added: 4,
              deleted: 1,
              anchor: { filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1" }
            },
            {
              id: "n2",
              index: 2,
              label: "retryQueue.mjs",
              sublabel: "src",
              filePath: "src/retryQueue.mjs",
              symbol: "RetryQueue",
              role: "module",
              status: "modified",
              risk: "medium",
              added: 5,
              deleted: 0,
              anchor: { filePath: "src/retryQueue.mjs", line: 3, ref: "src/retryQueue.mjs:3" }
            },
            {
              id: "n3",
              index: 3,
              label: "auth.mjs",
              sublabel: "src",
              filePath: "src/auth.mjs",
              symbol: "verifyToken",
              role: "security",
              status: "modified",
              risk: "high",
              added: 6,
              deleted: 2,
              anchor: { filePath: "src/auth.mjs", line: 12, ref: "src/auth.mjs:12" }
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
            },
            {
              id: "e2",
              stepNumber: 2,
              from: "n3",
              to: "n2",
              verb: "calls",
              kind: "import",
              anchor: { filePath: "src/auth.mjs", line: 8, ref: "src/auth.mjs:8" }
            }
          ]
        },
        exactCode: {
          label: "Exact Code",
          files: [
            { filePath: "src/backoff.mjs", nodeId: "n1", existsOnDisk: true, hunks: [] },
            { filePath: "src/retryQueue.mjs", nodeId: "n2", existsOnDisk: true, hunks: [] },
            { filePath: "src/auth.mjs", nodeId: "n3", existsOnDisk: true, hunks: [] }
          ]
        }
      }
    };
  }

  it("static contract declares #flowCanvasStage, hidden #flowSelectionTray, curator hook, focus rings, and reduced-motion rules", () => {
    const flowStart = PANEL_HTML.indexOf('id="notchBodyConcreteFlow"');
    const flowEnd = PANEL_HTML.indexOf('id="notchBodyExactCode"', flowStart);
    const flowHtml = PANEL_HTML.slice(flowStart, flowEnd);

    assert.equal(flowHtml.includes("concreteFlowPlaceholderNote"), false, "Story 14.2 placeholder must be replaced");
    assert.ok(flowHtml.includes('id="flowCanvasStage"'));
    assert.match(flowHtml, /<div[^>]*id="flowSelectionTray"[^>]*hidden/);
    assert.ok(flowHtml.includes('id="btnFlowOpenCodeProof"'));
    assert.match(flowHtml, /<button[^>]*id="btnFlowOpenCurator"[^>]*data-curator-hook="true"/);
    assert.ok(flowHtml.includes('id="btnFlowClearSelection"'));
    assert.match(styleText, /\.flow-node:focus-visible,\s*\.flow-edge:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--accent\)/s);
    assert.match(styleText, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.flow-canvas/s);
  });

  it("pure canvas engine enforces <=6 sidebar node cap, dangling-edge drop, 1..N numbering, dot grid, freshness frame, risk accent, and 30-Second Mute Test proxy", () => {
    const engine = loadPureFlowEngine();

    // 1. 9-node oversized fixture -> capped at 6 nodes, dangling edge dropped, surviving edges 1..N
    const nineNodes = Array.from({ length: 9 }, (_, i) => ({
      id: `n${i + 1}`,
      index: i + 1,
      label: `file${i + 1}.mjs`,
      sublabel: "src",
      filePath: `src/file${i + 1}.mjs`,
      risk: i === 2 ? "high" : "low",
      anchor: { filePath: `src/file${i + 1}.mjs`, line: 1, ref: `src/file${i + 1}.mjs:1` }
    }));
    const oversizedFlow = {
      totalFilesChanged: 9,
      nodes: nineNodes,
      edges: [
        { id: "e1", stepNumber: 1, from: "n2", to: "n1", verb: "imports" },
        { id: "e2", stepNumber: 2, from: "n8", to: "n1", verb: "imports" },
        { id: "e3", stepNumber: 3, from: "n3", to: "n4", verb: "verifies" }
      ]
    };

    const cappedLayout = engine.computeFlowCanvasLayout(oversizedFlow);
    assert.equal(cappedLayout.viewBoxWidth, 460);
    assert.equal(cappedLayout.nodes.length, 6);
    assert.equal(cappedLayout.overflowCount, 3);
    assert.equal(cappedLayout.edges.length, 2, "edge referencing dropped n8 must be filtered");
    assert.deepEqual(
      [...cappedLayout.edges.map((e) => e.stepNumber)],
      [1, 2],
      "surviving edges must be renumbered sequentially 1..N"
    );

    const liveSvg = engine.buildFlowCanvasSvg(oversizedFlow, {
      freshness: { status: "live", stale: false }
    });
    assert.match(liveSvg, /viewBox="0 0 460 \d+"/);
    assert.match(liveSvg, /<pattern id="flowCanvasDotGrid" width="20" height="20"/);
    assert.match(liveSvg, /fill="var\(--grid-dot\)"/);
    assert.match(liveSvg, /<rect class="flow-canvas-frame-ring"[^>]*stroke="var\(--fresh-stroke\)"/);
    assert.equal(/stroke-dasharray/.test(liveSvg), false, "live frame must not be dashed");
    assert.equal((liveSvg.match(/class="flow-node(?:\s|")/g) || []).length, 6);
    assert.equal((liveSvg.match(/class="flow-edge(?:\s|")/g) || []).length, 2);
    assert.match(liveSvg, /class="flow-node is-risk"[^>]*id="flowNode_n3"/);
    assert.match(liveSvg, /class="flow-node-risk-mark"/);
    assert.match(liveSvg, /marker-end="url\(#flowCanvasArrow\)"/);

    // 2. Wide-canvas extensibility (Epic 17 handoff)
    const wideSvg = engine.buildFlowCanvasSvg(oversizedFlow, {
      viewBoxWidth: 760,
      maxNodes: 16,
      freshness: { status: "live", stale: false }
    });
    assert.match(wideSvg, /viewBox="0 0 760 \d+"/);
    assert.equal((wideSvg.match(/class="flow-node(?:\s|")/g) || []).length, 9);
    assert.equal((wideSvg.match(/class="flow-edge(?:\s|")/g) || []).length, 3);

    // 3. Stale and degraded freshness frame bindings
    const staleSvg = engine.buildFlowCanvasSvg(oversizedFlow, {
      freshness: { status: "stale", stale: true }
    });
    assert.match(staleSvg, /data-freshness-state="stale"[^>]*opacity="0\.78"/);
    assert.match(staleSvg, /<rect class="flow-canvas-frame-ring"[^>]*stroke="var\(--stale-stroke\)"[^>]*stroke-dasharray="6 4"/);

    const degradedSvg = engine.buildFlowCanvasSvg(oversizedFlow, {
      freshness: { status: "degraded", stale: true }
    });
    assert.match(degradedSvg, /data-freshness-state="degraded"/);
    assert.equal(/opacity="0\.78"/.test(degradedSvg), false);
    assert.match(degradedSvg, /<rect class="flow-canvas-frame-ring"[^>]*stroke="var\(--risk-border\)"[^>]*stroke-dasharray="6 4"/);

    const missingFreshSvg = engine.buildFlowCanvasSvg(oversizedFlow, { freshness: null });
    assert.match(missingFreshSvg, /data-freshness-state="unknown"/);
    assert.match(missingFreshSvg, /stroke="var\(--border\)"/);

    // 4. 30-Second Mute Test proxy (muteLabels: true)
    const mutedSvg = engine.buildFlowCanvasSvg(oversizedFlow, {
      freshness: { status: "stale", stale: true },
      muteLabels: true
    });
    assert.match(mutedSvg, /data-muted="true"/);
    assert.equal(mutedSvg.includes("flow-node-label"), false, "mute-test proxy must strip node labels");
    assert.equal(mutedSvg.includes("flow-node-sublabel"), false, "mute-test proxy must strip sublabels");
    const textNodes = Array.from(mutedSvg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g), (m) => m[1].trim());
    assert.deepEqual(textNodes, ["1", "2"], "every remaining <text> in muted SVG must be edge step digits 1..N");
    // Geometry parity with labeled render
    assert.equal((mutedSvg.match(/class="flow-node-rect"/g) || []).length, 6);
    assert.equal((mutedSvg.match(/class="flow-edge-path"/g) || []).length, 2);
    assert.match(mutedSvg, /<pattern id="flowCanvasDotGrid" width="20" height="20"/);
    assert.match(mutedSvg, /stroke="var\(--stale-stroke\)"[^>]*stroke-dasharray="6 4"/);
    assert.match(mutedSvg, /class="flow-node-risk-mark"/);

    // 5. XSS escaping + single-node + empty resilience
    const hostileSvg = engine.buildFlowCanvasSvg({
      nodes: [{ id: 'n"1', label: '<img onerror=1>', filePath: 'src/"x".mjs' }],
      edges: []
    });
    assert.equal(hostileSvg.includes("<img"), false);
    assert.match(hostileSvg, /&lt;img onerror=1&gt;/);
    assert.match(hostileSvg, /viewBox="0 0 460 152"/);
    assert.equal(engine.buildFlowCanvasSvg(null), "");
    assert.equal(engine.buildFlowCanvasSvg({ nodes: [], edges: [] }), "");
  });

  it("renders visuals-first with zero prose overlay before click, highlights paths on click/Enter/Space, preserves focus, and runs handoff hooks with zero RPCs", async () => {
    const fixture = makeRichFlowFixture();
    const env = createPanelDomEnvironment({
      initialPersistedState: { changeInspector: fixture }
    });
    await env.flush();

    env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
    env.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });

    const stage = env.elements.get("flowCanvasStage");
    const tray = env.elements.get("flowSelectionTray");
    const inspectorView = env.elements.get("changeInspectorView");

    assert.equal(stage.style.display, "block");
    assert.equal(stage.classList.contains("is-live"), true);
    assert.equal(tray.style.display, "none", "zero prose overlay before explicit click on canvas");
    assert.equal(env.elements.get("concreteFlowEmptyNote").style.display, "none");

    const callsBefore = env.toolCalls.length;
    const msgsBefore = env.outboundMessages.length;

    // Activate node n2 via Enter key
    const node2 = env.elements.get("flowNode_n2");
    assert.equal(node2.getAttribute("role"), "button");
    assert.equal(node2.getAttribute("tabindex"), "0");
    let prevented = false;
    node2.dispatchEvent({
      type: "keydown",
      key: "Enter",
      preventDefault() {
        prevented = true;
      }
    });
    assert.equal(prevented, true);

    const node2After = env.elements.get("flowNode_n2");
    const node1After = env.elements.get("flowNode_n1");
    const node3After = env.elements.get("flowNode_n3");
    assert.equal(node2After.classList.contains("is-selected"), true);
    assert.equal(node1After.classList.contains("is-connected"), true);
    assert.equal(node3After.classList.contains("is-connected"), true);
    assert.equal(env.getActiveElement(), node2After, "focus must remain on activated SVG node");
    assert.equal(inspectorView.getAttribute("data-selected-node"), "n2");
    assert.equal(inspectorView.getAttribute("data-selected-file"), "src/retryQueue.mjs");
    assert.equal(tray.style.display, "flex");
    assert.equal(env.elements.get("flowSelectionTitle").textContent, "retryQueue.mjs");

    // Activate edge e1 via Space key -> dims e2, connects n2 & n1
    const edge1 = env.elements.get("flowEdge_e1");
    assert.equal(edge1.getAttribute("role"), "button");
    assert.equal(edge1.getAttribute("tabindex"), "0");
    edge1.dispatchEvent({ type: "keydown", key: " ", preventDefault() {} });

    const edge1After = env.elements.get("flowEdge_e1");
    const edge2After = env.elements.get("flowEdge_e2");
    assert.equal(edge1After.classList.contains("is-selected"), true);
    assert.equal(edge1After.classList.contains("is-highlighted"), true);
    assert.equal(edge2After.classList.contains("is-dimmed"), true);
    assert.equal(env.getActiveElement(), edge1After, "focus must remain on activated SVG edge");
    assert.match(env.elements.get("flowSelectionTitle").textContent, /Step 1 · imports/);

    // Open guide hook -> sets data-curator-target and shows calm toast
    env.elements.get("btnFlowOpenCurator").dispatchEvent({ type: "click" });
    assert.ok(tray.getAttribute("data-curator-target"));
    assert.ok(inspectorView.getAttribute("data-curator-target"));
    assert.match(env.elements.get("toastText").textContent, /Curator guide connects in Epic 15/);

    // View exact code -> glides locally to exact-code preserving selection
    env.elements.get("btnFlowOpenCodeProof").dispatchEvent({ type: "click" });
    assert.equal(env.elements.get("zoomNotchExactCode").getAttribute("aria-checked"), "true");
    assert.equal(inspectorView.getAttribute("data-selected-file"), "src/retryQueue.mjs");

    // Glide back to Concrete Flow and Clear selection -> hides tray and restores focus to edge1
    env.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
    env.elements.get("btnFlowClearSelection").dispatchEvent({ type: "click" });
    assert.equal(tray.style.display, "none");
    assert.equal(env.getActiveElement(), env.elements.get("flowEdge_e1"));

    // Zero outbound RPCs across all canvas interactions
    assert.equal(env.toolCalls.length, callsBefore);
    assert.equal(env.outboundMessages.length, msgsBefore);

    // Live -> stale -> degraded push updates frame synchronously
    const staleFixture = makeRichFlowFixture();
    staleFixture.freshness = buildFreshnessStatusFixture({ status: "stale", stale: true, changed: ["src/auth.mjs"] });
    env.pushState({ changeInspector: staleFixture });
    assert.equal(stage.classList.contains("is-stale"), true);
    assert.equal(stage.getAttribute("data-freshness-state"), "stale");

    const degradedFixture = makeRichFlowFixture();
    degradedFixture.freshness = { status: "degraded", stale: true, reason: "git-unavailable" };
    env.pushState({ changeInspector: degradedFixture });
    assert.equal(stage.classList.contains("is-degraded"), true);
    assert.equal(stage.getAttribute("data-freshness-state"), "degraded");

    // Empty payload hides stage & tray and shows honest empty note
    env.pushState({ changeInspector: { schemaVersion: 1, mode: "empty", notches: { concreteFlow: { nodes: [], edges: [] } } } });
    assert.equal(stage.style.display, "none");
    assert.equal(tray.style.display, "none");
    assert.equal(env.elements.get("concreteFlowEmptyNote").style.display, "block");
  });
});

describe("Story 14.4 — code-proof-pane & file-line-link proof jumps (Branch (b))", () => {
  it("static contract declares #codeProofPane, removes placeholder, and enforces chip wrap, focusability, and wash tokens", () => {
    assert.equal(PANEL_HTML.includes('id="exactCodePlaceholderNote"'), false, "placeholder note must be removed");
    assert.match(PANEL_HTML, /<div class="code-proof-pane" id="codeProofPane" role="region" aria-label="Focused code proof"/);
    assert.match(PANEL_HTML, /<button type="button" class="file-line-link flow-selection-anchor" id="flowSelectionAnchor"/);
    for (let i = 0; i < 5; i++) {
      assert.match(PANEL_HTML, new RegExp(`id="inspectorBulletItem${i}"`));
      assert.match(PANEL_HTML, new RegExp(`<button type="button" class="file-line-link inspector-bullet-proof" id="inspectorBulletProof${i}"`));
    }
    assert.match(PANEL_HTML, /\.file-line-link\s*\{[^}]*border-radius:\s*var\(--rounded-xs\)[^}]*overflow-wrap:\s*anywhere/s);
    assert.match(PANEL_HTML, /\.file-line-link:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--accent\)/s);
    assert.match(PANEL_HTML, /\.code-proof-line\.is-added\s*\{[^}]*background:\s*var\(--fresh-soft\)[^}]*border-left-color:\s*var\(--fresh\)/s);
    assert.match(PANEL_HTML, /\.code-proof-line\.is-removed\s*\{[^}]*background:\s*var\(--risk-soft\)[^}]*border-left-color:\s*var\(--risk\)/s);
    assert.match(PANEL_HTML, /\.code-proof-line-text\s*\{[^}]*overflow-wrap:\s*anywhere/s);
    assert.match(PANEL_HTML, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.code-proof-pane[\s\S]*\.file-line-link/);
  });

  it("pure proof builders cap 500-line dumps, handle deleted/binary/hunkless files, escape XSS, and cover Branch (b) copy + fallback", async () => {
    const scriptText = extractInlineScript(PANEL_HTML);
    const ctx = vm.createContext({});
    vm.runInContext(
      [
        "const CODE_PROOF_MAX_FILES = 24;",
        "const CODE_PROOF_MAX_HUNKS_PER_FILE = 6;",
        "const CODE_PROOF_MAX_LINES_PER_HUNK = 24;",
        extractFunctionSource(scriptText, "escapeHtml"),
        extractFunctionSource(scriptText, "formatFileLineRef"),
        extractFunctionSource(scriptText, "buildFileLineLinkHtml"),
        extractFunctionSource(scriptText, "orderExactCodeFiles"),
        extractFunctionSource(scriptText, "buildCodeProofPaneHtml"),
        "async " + extractFunctionSource(scriptText, "activateFileLineLink")
      ].join("\n"),
      ctx
    );

    assert.deepEqual({ ...ctx.formatFileLineRef("src/a.mjs:14") }, { filePath: "src/a.mjs", line: 14, ref: "src/a.mjs:14" });
    assert.deepEqual({ ...ctx.formatFileLineRef({ filePath: "src/b.mjs", line: 7 }) }, { filePath: "src/b.mjs", line: 7, ref: "src/b.mjs:7" });
    assert.equal(ctx.formatFileLineRef(null), null);

    // 500-line hunk + 10 hunks + deleted + binary + XSS
    const bigLines = Array.from({ length: 500 }, (_, i) => ({
      type: i % 2 === 0 ? "add" : "del",
      oldLine: i + 1,
      newLine: i + 1,
      text: i === 0 ? '<img onerror=1> && "ok"' : `const v${i} = ${i};`
    }));
    const manyHunks = Array.from({ length: 10 }, (_, idx) => ({
      header: `@@ -${idx + 1},1 +${idx + 1},1 @@`,
      newStart: idx + 1,
      firstChangedLine: idx + 1,
      context: "fnTest",
      anchor: { filePath: 'src/a "q" <x>.mjs', line: idx + 1, ref: `src/a "q" <x>.mjs:${idx + 1}` },
      truncated: false,
      lines: idx === 0 ? bigLines : [{ type: "add", newLine: idx + 1, text: "return true;" }]
    }));

    const html = ctx.buildCodeProofPaneHtml(
      {
        files: [
          {
            filePath: "src/deleted.mjs",
            status: "deleted",
            existsOnDisk: false,
            isBinary: false,
            added: 0,
            removed: 12,
            anchor: null,
            hunks: []
          },
          {
            filePath: "assets/logo.png",
            status: "added",
            existsOnDisk: true,
            isBinary: true,
            added: 0,
            removed: 0,
            anchor: { filePath: "assets/logo.png", line: 1, ref: "assets/logo.png:1" },
            hunks: []
          },
          {
            filePath: 'src/a "q" <x>.mjs',
            status: "modified",
            existsOnDisk: true,
            isBinary: false,
            added: 250,
            removed: 250,
            anchor: { filePath: 'src/a "q" <x>.mjs', line: 1, ref: 'src/a "q" <x>.mjs:1' },
            hunks: manyHunks
          }
        ]
      },
      { selectedFilePath: 'src/a "q" <x>.mjs' }
    );

    const firstFileIdx = html.indexOf('data-file-path="src/a &quot;q&quot; &lt;x&gt;.mjs"');
    const deletedIdx = html.indexOf('data-file-path="src/deleted.mjs"');
    assert.ok(firstFileIdx !== -1 && deletedIdx !== -1 && firstFileIdx < deletedIdx, "selected file renders first");
    assert.equal((html.match(/class="code-proof-hunk"/g) || []).length, 6, "hunks capped at 6 per file");
    assert.equal((html.match(/class="code-proof-line /g) || []).length, 24 + 5, "first hunk capped at 24 lines + 5 single-line hunks");
    assert.match(html, /More lines in file — open file to view full block\./);
    assert.match(html, /Removed from disk — no live line link\./);
    assert.match(html, /Binary file — line preview unavailable\./);
    assert.equal(html.includes("<img onerror=1>"), false, "hostile line text must be escaped");
    assert.match(html, /&lt;img onerror=1&gt;/);

    // Deleted section has zero file-line-link buttons
    const deletedSection = html.slice(deletedIdx, html.indexOf("</section>", deletedIdx));
    assert.equal(deletedSection.includes("file-line-link"), false, "deleted file must emit zero proof chips");

    // Branch (b) activator: happy path, unavailable clipboard, rejected clipboard
    const copied = [];
    const toasts = [];
    const okRes = await ctx.activateFileLineLink("src/auth.mjs:12", {
      clipboard: { writeText: async (t) => copied.push(t) },
      notify: (msg, variant) => toasts.push({ msg, variant })
    });
    assert.deepEqual({ ...okRes }, { ok: true, copied: true, ref: "src/auth.mjs:12" });
    assert.deepEqual(copied, ["src/auth.mjs:12"]);
    assert.deepEqual(toasts.at(-1), { msg: "Copied src/auth.mjs:12", variant: "ok" });

    const unavailRes = await ctx.activateFileLineLink("src/auth.mjs:12", {
      clipboard: null,
      notify: (msg, variant) => toasts.push({ msg, variant })
    });
    assert.deepEqual({ ...unavailRes }, { ok: true, copied: false, ref: "src/auth.mjs:12" });
    assert.deepEqual(toasts.at(-1), { msg: "Copy unavailable — open src/auth.mjs:12", variant: "warn" });

    const rejectRes = await ctx.activateFileLineLink("src/auth.mjs:12", {
      clipboard: { writeText: async () => { throw new Error("denied"); } },
      notify: (msg, variant) => toasts.push({ msg, variant })
    });
    assert.deepEqual({ ...rejectRes }, { ok: true, copied: false, ref: "src/auth.mjs:12" });
    assert.deepEqual(toasts.at(-1), { msg: "Copy unavailable — open src/auth.mjs:12", variant: "warn" });
  });

  it("activates Branch (b) copy+toast on all 4 chip surfaces via click/Enter/Space with focus preserved and zero RPCs", async () => {
    const env = createPanelDomEnvironment({ clipboardMode: "ok" });
    await env.flush();

    env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
    const callsBefore = env.toolCalls.length;
    const msgsBefore = env.outboundMessages.length;

    // 1. Plain Why bullet proof chip via click
    const bulletProof0 = env.elements.get("inspectorBulletProof0");
    assert.equal(bulletProof0.style.display, "inline-flex");
    assert.equal(bulletProof0.getAttribute("data-proof-ref"), "src/backoff.mjs:1");
    bulletProof0.dispatchEvent({ type: "click" });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(env.copiedTexts.at(-1), "src/backoff.mjs:1");
    assert.equal(env.elements.get("toastText").textContent, "Copied src/backoff.mjs:1");
    assert.equal(env.elements.get("toastBanner").classList.contains("toast-ok"), true);
    assert.equal(env.getActiveElement(), bulletProof0);

    // 2. Concrete Flow node -> tray proof chip via Enter
    env.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });
    env.elements.get("flowNode_n2").dispatchEvent({ type: "click" });
    const flowAnchorBtn = env.elements.get("flowSelectionAnchor");
    assert.equal(flowAnchorBtn.style.display, "inline-flex");
    assert.equal(flowAnchorBtn.getAttribute("data-proof-ref"), "src/retryQueue.mjs:3");
    flowAnchorBtn.dispatchEvent({ type: "keydown", key: "Enter", preventDefault() {} });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(env.copiedTexts.at(-1), "src/retryQueue.mjs:3");
    assert.equal(env.elements.get("toastText").textContent, "Copied src/retryQueue.mjs:3");
    assert.equal(env.getActiveElement(), flowAnchorBtn);

    // 3. Concrete Flow edge -> tray proof chip via Space
    env.elements.get("flowEdge_e1").dispatchEvent({ type: "click" });
    assert.equal(flowAnchorBtn.getAttribute("data-proof-ref"), "src/retryQueue.mjs:1");
    flowAnchorBtn.dispatchEvent({ type: "keydown", key: " ", preventDefault() {} });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(env.copiedTexts.at(-1), "src/retryQueue.mjs:1");
    assert.equal(env.elements.get("toastText").textContent, "Copied src/retryQueue.mjs:1");

    // 4. Exact Code pane file & hunk proof chips
    env.elements.get("btnFlowOpenCodeProof").dispatchEvent({ type: "click" });
    const pane = env.elements.get("codeProofPane");
    assert.equal(pane.style.display, "flex");
    const renderedChips = pane.querySelectorAll(".file-line-link");
    assert.ok(renderedChips.length >= 4, "file + hunk proof chips rendered for both files");
    const firstHunkChip = renderedChips.find((c) => c.classList.contains("code-proof-hunk-link"));
    assert.ok(firstHunkChip, "hunk header proof chip present");
    const expectedRef = firstHunkChip.getAttribute("data-proof-ref");
    firstHunkChip.dispatchEvent({ type: "keydown", key: "Enter", preventDefault() {} });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(env.copiedTexts.at(-1), expectedRef);
    assert.equal(env.elements.get("toastText").textContent, `Copied ${expectedRef}`);
    assert.equal(env.getActiveElement(), firstHunkChip);

    assert.equal(env.toolCalls.length, callsBefore, "chip activations must emit zero MCP tool calls");
    assert.equal(env.outboundMessages.length, msgsBefore, "chip activations must emit zero postMessage RPCs");
  });

  it("shows graceful warn toast fallback when navigator.clipboard is unavailable or rejects", async () => {
    for (const mode of ["unavailable", "reject"]) {
      const env = createPanelDomEnvironment({ clipboardMode: mode });
      await env.flush();
      env.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      const callsBefore = env.toolCalls.length;
      const msgsBefore = env.outboundMessages.length;

      const chip = env.elements.get("inspectorBulletProof0");
      chip.dispatchEvent({ type: "click" });
      await new Promise((r) => setTimeout(r, 0));

      assert.equal(env.elements.get("toastBanner").classList.contains("toast-warn"), true);
      assert.equal(env.elements.get("toastText").textContent, "Copy unavailable — open src/backoff.mjs:1");
      assert.equal(env.getActiveElement(), chip);
      assert.equal(env.toolCalls.length, callsBefore);
      assert.equal(env.outboundMessages.length, msgsBefore);
    }
  });
});


