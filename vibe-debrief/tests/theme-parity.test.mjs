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

function createPanelTestHarness({
  initTheme = "dark",
  omitInitTheme = false,
  debrief = buildDebriefFixture(),
  emptyComputedStyles = false,
  // STORY 9.3 — additive option: install a window.matchMedia stub that only
  // matches "(prefers-color-scheme: light)", so tests can prove the OS-level
  // light fallback. Default keeps today's no-matchMedia (dark) behavior.
  osLight = false
} = {}) {
  const styleText = extractStyleContent(PANEL_HTML);
  const darkVars = resolveCssAliases(parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/));
  const lightVars = resolveCssAliases({
    ...darkVars,
    ...parseCssBlockVars(styleText, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
  });

  const elements = new Map();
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

  function makeElement(id, tagName = "div") {
    const attrs = new Map();
    const el = {
      id,
      tagName,
      style: {},
      value: "",
      checked: false,
      textContent: "",
      _innerHTML: "",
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
      addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(fn);
      },
      dispatchEvent(evt) {
        const list = this.listeners.get(evt?.type) || [];
        for (const fn of list) fn(evt);
        return true;
      },
      querySelectorAll(selector) {
        if (selector === ".concept-pill" && Array.isArray(this._children)) {
          return this._children;
        }
        return [];
      },
      scrollIntoView() {}
    };
    Object.defineProperty(el, "innerHTML", {
      get() {
        return el._innerHTML;
      },
      set(val) {
        el._innerHTML = String(val ?? "");
        const matches = [];
        const re = /<button\s+([^>]*class="[^"]*concept-pill[^"]*"[^>]*)>/gi;
        for (const m of el._innerHTML.matchAll(re)) {
          const child = makeElement("", "button");
          for (const a of m[1].matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
            child.setAttribute(a[1], a[2]);
          }
          matches.push(child);
        }
        el._children = matches;
      }
    });
    if (id) elements.set(id, el);
    return el;
  }

  const documentElement = makeElement("__html__", "html");
  const body = makeElement("__body__", "body");

  const requiredIds = [
    "panelTitle",
    "panelSubtitle",
    "btnToggleSte100",
    "smartGeminiModelSelect",
    "personaStrip",
    "diagramTitleLabel",
    "touchedFilesCountLabel",
    "diagramSvg",
    "touchedFilesStrip",
    "nodeInspectorBar",
    "btnModeBug",
    "btnModeImpl",
    "activeModePill",
    "activePersonaPill",
    "steMetricsPill",
    "complexityPill",
    "debriefTimestamp",
    "tldrHeadline",
    "realWorldAnalogy",
    "bugStoryboardSection",
    "implStoryboardSection",
    "bugCauseText",
    "bugPlanText",
    "bugSuccessBanner",
    "bugSuccessIcon",
    "bugSuccessHeadline",
    "bugSuccessPill",
    "bugSuccessSummaryText",
    "bugProofStrip",
    "bugConsequencesText",
    "bugOversightBlock",
    "implObjectiveText",
    "implPlanWhyText",
    "implResultText",
    "implProofStrip",
    "implConsequencesText",
    "implOversightBlock",
    "microBlockConcepts",
    "lessonsListContainer",
    "customLessonForm",
    "customLessonTitle",
    "customLessonSummary",
    "customLessonWhy",
    "customLessonHow",
    "btnToggleCustomLesson",
    "btnCancelCustomLesson",
    "btnSaveCustomLesson",
    "tabBtnExplainer",
    "explainerCanvas",
    "btnExplainerPlay",
    "btnExplainerPrev",
    "btnExplainerNext",
    "explainerSpeedSelect",
    "btnExplainerVoice",
    "explainerScenePills",
    "explainerSceneTitle",
    "explainerSceneNarration",
    "plainTextScriptBox",
    "btnCopyScript",
    "memoryCountBadge",
    "confirmedTotalPill",
    "memoryDirPathLabel",
    "memoryIndexPreviewBox",
    "confirmedLessonsBankList",
    "historyListContainer",
    "btnRefresh",
    "btnExportHtml",
    "btnAskAiExplain",
    "toastBanner",
    "toastText",
    "tab-storyboard",
    "tab-explainer",
    "tab-memory",
    "tab-history"
  ];
  for (const id of requiredIds) {
    makeElement(id);
  }

  const explainerCanvas = elements.get("explainerCanvas");
  explainerCanvas.width = 600;
  explainerCanvas.height = 250;
  const canvasOps = [];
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
  explainerCanvas.getContext = () => recordingCtx;

  const windowListeners = new Map();
  const outboundMessages = [];
  let currentDebrief = debrief;

  const panelStatePayload = () => ({
    projectName: "demo-app",
    activePersona: "vibe-mentor",
    ste100Enabled: true,
    personas: [
      { id: "vibe-mentor", name: "Vibe Mentor", badge: "Vibe-Coder Buddy", tagline: "Plain clarity" }
    ],
    lightweightGeminiModels: [{ id: "new-provider/gemini-3.8-flash", modelId: "gemini-3.8-flash" }],
    recommendedGeminiModel: "new-provider/gemini-3.8-flash",
    confirmedLessons: [],
    zcodeMemory: { memoryDir: "~/.zcode/cli/memories", indexContent: "" },
    history: [],
    currentDebrief
  });

  const dispatchWindowMessage = (data) => {
    const listeners = windowListeners.get("message") || [];
    for (const fn of listeners) {
      fn({ data });
    }
  };

  const sandbox = {
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    navigator: { clipboard: { writeText: async () => {} } },
    document: {
      documentElement,
      body,
      getElementById(id) {
        return elements.get(id) || makeElement(id);
      },
      querySelectorAll() {
        return [];
      }
    },
    getComputedStyle(targetEl) {
      if (emptyComputedStyles) {
        return { getPropertyValue: () => "" };
      }
      const isLight =
        (targetEl === body && body.classList.contains("theme-light")) ||
        (targetEl === documentElement && documentElement.getAttribute("data-theme") === "light") ||
        body.classList.contains("theme-light") ||
        documentElement.getAttribute("data-theme") === "light";
      const table = isLight ? lightVars : darkVars;
      return {
        getPropertyValue(prop) {
          return table[prop] || "";
        }
      };
    },
    window: null
  };

  let colorSchemeQuery = null;
  const colorSchemeQueries = new Map();
  let osLightNow = Boolean(osLight);
  sandbox.window = {
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    ...(osLight
      ? {
          matchMedia: (q) => {
            // Same query string → same persistent object, so listeners
            // registered once survive later matchMedia reads (a real browser
            // keeps MediaQueryList state alive per query).
            if (colorSchemeQueries.has(q)) return colorSchemeQueries.get(q);
            const isLightQuery = String(q).includes("prefers-color-scheme: light");
            const query = {
              // Stateful: fireColorSchemeChange mutates osLightNow, so later
              // matchMedia reads (applyEffectiveTheme re-queries) agree with
              // the fired change event, like a real MediaQueryList.
              get matches() {
                return isLightQuery ? osLightNow : false;
              },
              _changeListeners: [],
              addEventListener(type, fn) {
                if (type === "change") query._changeListeners.push(fn);
              },
              removeEventListener() {}
            };
            if (isLightQuery) colorSchemeQuery = query;
            colorSchemeQueries.set(q, query);
            return query;
          }
        }
      : {}),
    parent: {
      postMessage(msg) {
        outboundMessages.push(msg);
        if (msg.method === "ui/initialize" && msg.id !== undefined) {
          const result = omitInitTheme
            ? { capabilities: {} }
            : { hostContext: { theme: initTheme } };
          queueMicrotask(() => dispatchWindowMessage({ jsonrpc: "2.0", id: msg.id, result }));
        } else if (msg.method === "tools/call" && msg.params?.name === "vibe_debrief_get_state") {
          const reqArgs = msg.params?.arguments || {};
          if (reqArgs.explainRequest) {
            const req = reqArgs.explainRequest;
            const anchor = { filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1", symbol: "computeDelay" };
            queueMicrotask(() =>
              dispatchWindowMessage({
                jsonrpc: "2.0",
                id: msg.id,
                result: {
                  structuredContent: {
                    schemaVersion: 1,
                    isolated: true,
                    explainResult: {
                      schemaVersion: 1,
                      ok: true,
                      isolated: true,
                      mode: req.mode || "ask",
                      question: req.question || "",
                      aiKeyConfigured: false,
                      aiUsed: false,
                      aiFallback: false,
                      timedOut: false,
                      retryable: false,
                      statusNotice: "No AI model key is configured — showing local facts from your files.",
                      answer: {
                        text: "computeDelay caps retry growth across calls.",
                        factsSummary: "Defined at src/backoff.mjs:1.",
                        anchors: [anchor]
                      },
                      anchors: [anchor]
                    }
                  }
                }
              })
            );
            return;
          }
          queueMicrotask(() =>
            dispatchWindowMessage({
              jsonrpc: "2.0",
              id: msg.id,
              result: { structuredContent: panelStatePayload() }
            })
          );
        }
      }
    },
    speechSynthesis: { cancel() {} }
  };

  const scriptSource = extractInlineScript(PANEL_HTML);
  vm.runInNewContext(scriptSource, sandbox, { filename: "panel-inline.js" });

  return {
    body,
    documentElement,
    elements,
    diagramSvg: elements.get("diagramSvg"),
    microBlockConcepts: elements.get("microBlockConcepts"),
    freshnessPulse: elements.get("freshnessPulse"),
    canvasOps,
    outboundMessages,
    notifyHostTheme(theme) {
      dispatchWindowMessage({
        jsonrpc: "2.0",
        method: "ui/notifications/host-context-changed",
        params: { theme }
      });
    },
    fireColorSchemeChange(matches) {
      if (!colorSchemeQuery) return;
      osLightNow = Boolean(matches);
      for (const fn of colorSchemeQuery._changeListeners) fn({ matches: osLightNow });
    },
    pushDebrief(nextDebrief) {
      currentDebrief = nextDebrief;
      dispatchWindowMessage({
        jsonrpc: "2.0",
        method: "ui/notifications/tool-result",
        params: { structuredContent: panelStatePayload() }
      });
    },
    pushState(extraState) {
      dispatchWindowMessage({
        jsonrpc: "2.0",
        method: "ui/notifications/tool-result",
        params: { structuredContent: { ...panelStatePayload(), ...extraState } }
      });
    },
    async flush() {
      await new Promise((r) => setTimeout(r, 15));
    }
  };
}

describe("DESIGN.md CSS custom properties & legacy aliases", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const darkVars = parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/);
  const lightVars = parseCssBlockVars(
    styleText,
    /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/
  );

  it("defines every DESIGN.md Dark HUD color, rounded, and spacing token in :root", () => {
    const expectedDark = {
      "--bg-app": "#090d13",
      "--bg-surface": "#101620",
      "--bg-panel": "#121924",
      "--bg-card": "#182130",
      "--bg-card-hover": "#1e293b",
      "--bg-elevated": "#0d131c",
      "--border": "rgba(148, 163, 184, 0.14)",
      "--border-strong": "rgba(148, 163, 184, 0.28)",
      "--border-subtle": "#1e2738",
      "--text-primary": "#e7edf6",
      "--text-secondary": "#9aa9be",
      "--text-muted": "#69788e",
      "--text-on-accent": "#06121e",
      "--text-on-warn": "#140d00",
      "--accent": "#38bdf8",
      "--accent-soft": "rgba(56, 189, 248, 0.14)",
      "--accent-border": "rgba(56, 189, 248, 0.36)",
      "--fresh": "#34d399",
      "--fresh-soft": "rgba(52, 211, 153, 0.12)",
      "--fresh-stroke": "rgba(52, 211, 153, 0.44)",
      "--stale": "#fbbf24",
      "--stale-soft": "rgba(251, 191, 36, 0.12)",
      "--stale-stroke": "rgba(251, 191, 36, 0.52)",
      "--risk": "#fb7185",
      "--risk-soft": "rgba(251, 113, 133, 0.14)",
      "--risk-border": "rgba(251, 113, 133, 0.38)",
      "--guide": "#a78bfa",
      "--guide-soft": "rgba(167, 139, 250, 0.14)",
      "--guide-border": "rgba(167, 139, 250, 0.35)",
      "--grid-dot": "rgba(148, 163, 184, 0.12)",
      "--rounded-xs": "5px",
      "--rounded-sm": "8px",
      "--rounded-md": "12px",
      "--rounded-lg": "16px",
      "--rounded-shell": "18px",
      "--rounded-full": "9999px",
      "--space-1": "4px",
      "--space-2": "8px",
      "--space-3": "12px",
      "--space-4": "16px",
      "--space-5": "20px",
      "--space-6": "24px",
      "--hud-padding": "16px",
      "--canvas-padding": "24px",
      "--card-padding": "16px",
      "--section-gap": "16px",
      "--header-height": "44px",
      "--sidebar-min-width": "320px",
      "--sidebar-max-width": "460px",
      "--wide-canvas-min-width": "740px",
      "--diagram-viewbox-width": "460px",
      "--wide-diagram-viewbox-width": "760px"
    };
    for (const [token, expected] of Object.entries(expectedDark)) {
      assert.equal(darkVars[token], expected, `Dark HUD token ${token} mismatch`);
    }
  });

  it("defines every DESIGN.md Field Desk Light token on body.theme-light and html[data-theme='light']", () => {
    const expectedLight = {
      "--bg-app": "#efeae0",
      "--bg-surface": "#f7f4ec",
      "--bg-panel": "#fbf9f4",
      "--bg-card": "#ffffff",
      "--bg-card-hover": "#f3efe6",
      "--bg-elevated": "#f1ece1",
      "--border": "rgba(30, 41, 59, 0.12)",
      "--border-strong": "rgba(30, 41, 59, 0.24)",
      "--border-subtle": "#e2dcd0",
      "--text-primary": "#17202e",
      "--text-secondary": "#4c5a6d",
      "--text-muted": "#768396",
      "--text-on-warn": "#ffffff",
      "--accent": "#0284c7",
      "--accent-soft": "rgba(2, 132, 199, 0.1)",
      "--accent-border": "rgba(2, 132, 199, 0.34)",
      "--fresh": "#059669",
      "--fresh-soft": "rgba(5, 150, 105, 0.1)",
      "--fresh-stroke": "rgba(5, 150, 105, 0.44)",
      "--stale": "#b45309",
      "--stale-soft": "rgba(217, 119, 6, 0.12)",
      "--stale-stroke": "rgba(217, 119, 6, 0.52)",
      "--risk": "#be123c",
      "--risk-soft": "rgba(225, 29, 72, 0.1)",
      "--risk-border": "rgba(225, 29, 72, 0.34)",
      "--guide": "#6d28d9",
      "--guide-soft": "rgba(109, 40, 217, 0.1)",
      "--guide-border": "rgba(109, 40, 217, 0.3)",
      "--grid-dot": "rgba(30, 41, 59, 0.12)"
    };
    for (const [token, expected] of Object.entries(expectedLight)) {
      assert.equal(lightVars[token], expected, `Field Desk Light token ${token} mismatch`);
    }
  });

  it("covers 100% of ux-vibecompass-v1/DESIGN.md frontmatter color, rounded, and spacing token names", () => {
    const designMd = readFileSync(
      new URL("../_bmad-output/initiative-vibe-debrief/ux-vibecompass-v1/DESIGN.md", import.meta.url),
      "utf8"
    );
    const fmMatch = designMd.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    assert.ok(fmMatch, "ux-vibecompass-v1/DESIGN.md must have YAML frontmatter");
    const fm = fmMatch[1];

    const colorsBlock = fm.match(/^colors:\r?\n([\s\S]*?)^typography:/m)?.[1] || "";
    const roundedBlock = fm.match(/^rounded:\r?\n([\s\S]*?)^spacing:/m)?.[1] || "";
    const spacingBlock = fm.match(/^spacing:\r?\n([\s\S]*?)^components:/m)?.[1] || "";

    for (const m of colorsBlock.matchAll(/^\s{2}([a-z0-9-]+):/gm)) {
      const key = m[1];
      if (key.endsWith("-light")) {
        const cssVar = `--${key.slice(0, -"-light".length)}`;
        assert.ok(lightVars[cssVar], `Field Desk Light CSS must define ${cssVar} from DESIGN.md ${key}`);
      } else {
        const cssVar = `--${key}`;
        assert.ok(darkVars[cssVar], `Night-Watch Dark CSS must define ${cssVar} from DESIGN.md ${key}`);
      }
    }
    for (const m of roundedBlock.matchAll(/^\s{2}([a-z0-9-]+):/gm)) {
      const cssVar = `--rounded-${m[1]}`;
      assert.ok(darkVars[cssVar], `CSS :root must define ${cssVar} from DESIGN.md rounded.${m[1]}`);
    }
    for (const m of spacingBlock.matchAll(/^\s{2}'?([a-z0-9-]+)'?:/gm)) {
      const key = m[1];
      const cssVar = /^\d+$/.test(key) ? `--space-${key}` : `--${key}`;
      assert.ok(darkVars[cssVar], `CSS :root must define ${cssVar} from DESIGN.md spacing.${key}`);
    }
  });

  it("preserves legacy CSS variable aliases mapped to DESIGN.md tokens in both themes", () => {
    const legacyTokens = [
      "--bg-primary",
      "--bg-secondary",
      "--bg-tertiary",
      "--success",
      "--success-soft",
      "--warning",
      "--warning-soft",
      "--danger",
      "--danger-soft"
    ];
    const resolvedDark = resolveCssAliases(darkVars);
    const resolvedLight = resolveCssAliases(lightVars);

    for (const alias of legacyTokens) {
      assert.ok(darkVars[alias], `:root must keep legacy alias ${alias}`);
      assert.ok(lightVars[alias], `light theme block must re-evaluate legacy alias ${alias}`);
    }
    assert.equal(resolvedDark["--bg-primary"], "#090d13");
    assert.equal(resolvedDark["--bg-secondary"], "#182130");
    assert.equal(resolvedDark["--bg-tertiary"], "#1e293b");
    assert.equal(resolvedDark["--success"], "#34d399");
    assert.equal(resolvedDark["--warning"], "#fbbf24");
    assert.equal(resolvedDark["--danger"], "#fb7185");

    assert.equal(resolvedLight["--bg-primary"], "#efeae0");
    assert.equal(resolvedLight["--bg-secondary"], "#ffffff");
    assert.equal(resolvedLight["--bg-tertiary"], "#f3efe6");
    assert.equal(resolvedLight["--success"], "#059669");
    assert.equal(resolvedLight["--warning"], "#b45309");
    assert.equal(resolvedLight["--danger"], "#be123c");
  });

  it("removes hardcoded #0b0f17 and #070b12 from CSS component rules", () => {
    const rulesAfterLightBlock = styleText.slice(styleText.indexOf("box-sizing: border-box"));
    assert.equal(rulesAfterLightBlock.includes("#0b0f17"), false, "CSS rules must use tokens instead of #0b0f17");
    assert.equal(rulesAfterLightBlock.includes("#070b12"), false, "CSS rules must use tokens instead of #070b12");
  });

  it("satisfies WCAG 2.1 AA contrast floors (>= 4.5:1 text, >= 3:1 strokes/accents) in both themes", () => {
    const resolvedDark = resolveCssAliases(darkVars);
    const resolvedLight = resolveCssAliases(lightVars);

    for (const [label, palette] of [
      ["Dark HUD", resolvedDark],
      ["Field Desk Light", resolvedLight]
    ]) {
      const surfaces = ["--bg-app", "--bg-surface", "--bg-panel", "--bg-card", "--bg-elevated"];
      for (const bgToken of surfaces) {
        for (const textToken of ["--text-primary", "--text-secondary"]) {
          const ratio = contrastRatio(palette[textToken], palette[bgToken]);
          assert.ok(
            ratio >= 4.5,
            `${label} ${textToken} (${palette[textToken]}) on ${bgToken} (${palette[bgToken]}) contrast ${ratio.toFixed(2)} < 4.5`
          );
        }
        for (const strokeToken of ["--accent", "--fresh", "--stale", "--risk", "--guide"]) {
          const ratio = contrastRatio(palette[strokeToken], palette[bgToken]);
          assert.ok(
            ratio >= 3.0,
            `${label} ${strokeToken} (${palette[strokeToken]}) on ${bgToken} (${palette[bgToken]}) contrast ${ratio.toFixed(2)} < 3.0`
          );
        }
      }
      const onAccentRatio = contrastRatio(palette["--text-on-accent"], palette["--accent"]);
      assert.ok(
        onAccentRatio >= 4.5,
        `${label} --text-on-accent (${palette["--text-on-accent"]}) on --accent (${palette["--accent"]}) contrast ${onAccentRatio.toFixed(2)} < 4.5`
      );
      const onWarnRatio = contrastRatio(palette["--text-on-warn"], palette["--stale"]);
      assert.ok(
        onWarnRatio >= 4.5,
        `${label} --text-on-warn (${palette["--text-on-warn"]}) on --stale (${palette["--stale"]}) contrast ${onWarnRatio.toFixed(2)} < 4.5`
      );
    }
  });
});

describe("Calm HUD CSP static safety & resolveThemeTokens parity", () => {
  const scriptText = extractInlineScript(PANEL_HTML);
  const resolveFnSource = extractFunctionSource(scriptText, "resolveThemeTokens");

  it("stays compliant with unsafeEval: false and zero inline event handlers", () => {
    assert.equal(/\son(?:click|change|input|submit)\s*=\s*["']/i.test(PANEL_HTML), false);
    assert.equal(/\beval\s*\(/.test(PANEL_HTML), false);
    assert.equal(/\bnew\s+Function\b/.test(PANEL_HTML), false);
    assert.ok(resolveFnSource.includes("getComputedStyle"), "resolveThemeTokens must read computed CSS variables");
  });

  it("initializes with hostContext.theme='light' and toggles cleanly on host-context-changed", async () => {
    const harness = createPanelTestHarness({ initTheme: "light" });
    await harness.flush();

    assert.equal(harness.body.classList.contains("theme-light"), true);
    assert.equal(harness.documentElement.getAttribute("data-theme"), "light");

    harness.notifyHostTheme("dark");
    assert.equal(harness.body.classList.contains("theme-light"), false);
    assert.equal(harness.documentElement.getAttribute("data-theme"), "dark");

    harness.notifyHostTheme("light");
    assert.equal(harness.body.classList.contains("theme-light"), true);
    assert.equal(harness.documentElement.getAttribute("data-theme"), "light");
  });

  it("defaults safely to dark when ui/initialize omits hostContext.theme and matchMedia is absent", async () => {
    const harness = createPanelTestHarness({ omitInitTheme: true });
    await harness.flush();

    assert.equal(harness.body.classList.contains("theme-light"), false);
    assert.equal(harness.documentElement.getAttribute("data-theme"), "dark");
  });

  it("uses OS prefers-color-scheme: light when host omits theme and preference is auto", async () => {
    const harness = createPanelTestHarness({ omitInitTheme: true, osLight: true });
    await harness.flush();

    assert.equal(harness.body.classList.contains("theme-light"), true);
    assert.equal(harness.documentElement.getAttribute("data-theme"), "light");
  });

  it("falls back to DESIGN.md theme tokens when getComputedStyle returns empty values", async () => {
    const harness = createPanelTestHarness({ initTheme: "light", emptyComputedStyles: true });
    await harness.flush();

    assert.equal(harness.body.classList.contains("theme-light"), true);
    assert.equal(harness.documentElement.getAttribute("data-theme"), "light");
  });
});

describe("Story 9.3 — freshness-pulse dual-theme parity", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const darkVars = parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/);
  const lightVars = parseCssBlockVars(
    styleText,
    /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/
  );
  const pulseRendererSource = extractFunctionSource(scriptText, "renderFreshnessPulseInto");

  const liveDebrief = () => buildDebriefFixture({ freshness: buildFreshnessStatusFixture() });
  const staleDebrief = () =>
    buildDebriefFixture({
      freshness: buildFreshnessStatusFixture({
        status: "stale",
        stale: true,
        changed: ["src/a.mjs", "src/b.mjs"],
        unchanged: []
      })
    });

  it("defines the freshness-pulse stroke & soft tokens with exact DESIGN.md values in both themes", () => {
    // ux-vibecompass-v1/DESIGN.md 8-digit hex tokens converted to rgba:
    // alpha = round(byte / 255, 2).
    const expectedDark = {
      "--fresh-stroke": "rgba(52, 211, 153, 0.44)", // fresh-stroke #34d39970
      "--stale-stroke": "rgba(251, 191, 36, 0.52)", // stale-stroke #fbbf2485
      "--fresh-soft": "rgba(52, 211, 153, 0.12)", // fresh-soft #34d3991f
      "--stale-soft": "rgba(251, 191, 36, 0.12)" // stale-soft #fbbf241f
    };
    const expectedLight = {
      "--fresh-stroke": "rgba(5, 150, 105, 0.44)", // fresh-stroke-light #05966970
      "--stale-stroke": "rgba(217, 119, 6, 0.52)", // stale-stroke-light #d9770685
      "--fresh-soft": "rgba(5, 150, 105, 0.1)", // fresh-soft-light #0596691a
      "--stale-soft": "rgba(217, 119, 6, 0.12)" // stale-soft-light #d977061f
    };
    for (const [token, expected] of Object.entries(expectedDark)) {
      assert.equal(darkVars[token], expected, `Dark HUD pulse token ${token} mismatch`);
    }
    for (const [token, expected] of Object.entries(expectedLight)) {
      assert.equal(lightVars[token], expected, `Field Desk Light pulse token ${token} mismatch`);
    }
  });

  it("encodes all three states via 1.5px stroke style + opacity from theme variables, never bare colors", () => {
    assert.match(
      styleText,
      /\.freshness-pulse\s*\{[^}]*border:\s*1\.5px\s+solid\s+transparent/,
      "pulse base must carry the 1.5px border width"
    );
    assert.match(
      styleText,
      /\.freshness-pulse\.is-live\s*\{[^}]*border-style:\s*solid[^}]*border-color:\s*var\(--fresh-stroke\)[^}]*background:\s*var\(--fresh-soft\)/,
      "live state must be 1.5px solid fresh-stroke over fresh-soft"
    );
    assert.match(
      styleText,
      /\.freshness-pulse\.is-stale\s*\{[^}]*border-style:\s*dashed[^}]*border-color:\s*var\(--stale-stroke\)[^}]*background:\s*var\(--stale-soft\)[^}]*opacity:\s*0\.78/,
      "stale state must be dashed stale-stroke at 0.78 opacity"
    );
    assert.match(
      styleText,
      /\.freshness-pulse\.is-degraded\s*\{[^}]*border-style:\s*dashed[^}]*border-color:\s*var\(--risk-border\)[^}]*background:\s*var\(--risk-soft\)/,
      "degraded state must be dashed rose over risk-soft"
    );
    // The stale/live dot encoding uses the shared status dot tokens.
    assert.match(
      styleText,
      /\.freshness-pulse \.pulse-dot\s*\{[^}]*background:\s*var\(--ok\)/,
      "live dot must use the --ok token"
    );
    assert.match(
      styleText,
      /\.freshness-pulse\.is-stale \.pulse-dot\s*\{[^}]*background:\s*var\(--warn\)/,
      "stale dot must use the --warn token"
    );
    // No transition may gate the state flip (latency contract: synchronous swap).
    assert.equal(
      /\.freshness-pulse[^{]*\{[^}]*transition/.test(styleText),
      false,
      "freshness-pulse must not declare CSS transitions"
    );
  });

  it("keeps the pulse builder free of hardcoded color literals in both themes", () => {
    assert.equal(
      /#[0-9a-fA-F]{3,8}\b/.test(pulseRendererSource),
      false,
      "renderFreshnessPulse must not hardcode hex colors"
    );
    assert.equal(
      /rgba?\(/.test(pulseRendererSource),
      false,
      "renderFreshnessPulse must not hardcode rgb/rgba colors"
    );
  });

  it("renders live and stale pulses under both themes and keeps the state class across host toggles", async () => {
    for (const theme of ["dark", "light"]) {
      const harness = createPanelTestHarness({ initTheme: theme, debrief: liveDebrief() });
      await harness.flush();
      const pill = harness.freshnessPulse;
      assert.ok(pill, `freshnessPulse must register in the ${theme} harness`);
      assert.equal(pill.classList.contains("is-live"), true, `${theme}: live pulse expected`);
      assert.equal(pill.style.display, "inline-flex", `${theme}: live pulse must be visible`);

      harness.pushDebrief(staleDebrief());
      assert.equal(pill.classList.contains("is-stale"), true, `${theme}: stale pulse expected after push`);
      assert.equal(pill.classList.contains("is-live"), false, `${theme}: stale must not keep is-live`);

      harness.notifyHostTheme(theme === "dark" ? "light" : "dark");
      assert.equal(
        pill.classList.contains("is-stale"),
        true,
        `${theme}: state class must survive a host theme toggle`
      );
      harness.notifyHostTheme(theme);
      assert.equal(pill.classList.contains("is-stale"), true, `${theme}: state class must survive the toggle back`);
    }
  });

  it("applies Field Desk Light from prefers-color-scheme when the host omits its theme and preference is auto", async () => {
    const harness = createPanelTestHarness({
      omitInitTheme: true,
      osLight: true,
      debrief: liveDebrief()
    });
    await harness.flush();
    assert.equal(harness.documentElement.getAttribute("data-theme"), "light");
    assert.equal(harness.body.classList.contains("theme-light"), true);
    assert.equal(harness.freshnessPulse.classList.contains("is-live"), true);
  });

  it("keeps an explicit host dark theme winning over an OS light preference", async () => {
    const harness = createPanelTestHarness({
      initTheme: "dark",
      osLight: true,
      debrief: liveDebrief()
    });
    await harness.flush();
    assert.equal(harness.documentElement.getAttribute("data-theme"), "dark");
    assert.equal(harness.body.classList.contains("theme-light"), false);
    assert.equal(harness.freshnessPulse.classList.contains("is-live"), true);
  });

  it("still defaults to dark when the host omits its theme and matchMedia is unavailable", async () => {
    const harness = createPanelTestHarness({ omitInitTheme: true, debrief: liveDebrief() });
    await harness.flush();
    assert.equal(harness.documentElement.getAttribute("data-theme"), "dark");
    assert.equal(harness.freshnessPulse.classList.contains("is-live"), true);
  });

  it("re-applies the OS theme when prefers-color-scheme flips mid-session while unresolved and auto", async () => {
    const harness = createPanelTestHarness({ omitInitTheme: true, osLight: true, debrief: liveDebrief() });
    await harness.flush();
    assert.equal(harness.documentElement.getAttribute("data-theme"), "light");

    harness.fireColorSchemeChange(false);
    assert.equal(
      harness.documentElement.getAttribute("data-theme"),
      "dark",
      "OS flip to dark must re-apply the theme"
    );

    harness.fireColorSchemeChange(true);
    assert.equal(
      harness.documentElement.getAttribute("data-theme"),
      "light",
      "OS flip back to light must re-apply"
    );
    assert.equal(harness.body.classList.contains("theme-light"), true);
  });

  it("keeps the resolved host theme when the OS preference flips mid-session", async () => {
    const harness = createPanelTestHarness({ omitInitTheme: true, osLight: true, debrief: liveDebrief() });
    await harness.flush();
    // OS starts light (osLight) and the panel follows it while unresolved.
    assert.equal(harness.documentElement.getAttribute("data-theme"), "light");

    harness.notifyHostTheme("dark");
    assert.equal(harness.documentElement.getAttribute("data-theme"), "dark");

    harness.fireColorSchemeChange(false);
    assert.equal(
      harness.documentElement.getAttribute("data-theme"),
      "dark",
      "explicit host theme must win over a mid-session OS flip"
    );
  });

  it("hides the pulse when the payload carries no freshness signal (never fabricates live)", async () => {
    const harness = createPanelTestHarness({ initTheme: "light", debrief: buildDebriefFixture() });
    await harness.flush();
    const pill = harness.freshnessPulse;
    assert.equal(pill.style.display, "none", "pulse must stay hidden without a freshness signal");
    assert.equal(pill.classList.contains("is-live"), false);
    assert.equal(pill.classList.contains("is-stale"), false);
    assert.equal(pill.classList.contains("is-degraded"), false);
  });
});

describe("Story 13.4 — calm-ambient-strip & milestone-banner dual-theme parity", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const stripRendererSource = extractFunctionSource(scriptText, "renderCalmAmbientStrip");
  const bannerRendererSource = extractFunctionSource(scriptText, "renderMilestoneBanner");

  it("maps .calm-ambient-strip to DESIGN.md tokens and Epic 9 pulse strokes with zero CSS transitions", () => {
    assert.match(
      styleText,
      /\.calm-ambient-strip\s*\{[^}]*background:\s*var\(--bg-card\)[^}]*color:\s*var\(--text-secondary\)/s
    );
    assert.match(
      styleText,
      /\.calm-ambient-strip\s*\{[^}]*border-radius:\s*var\(--rounded-full\)/s
    );
    assert.match(
      styleText,
      /\.calm-ambient-strip\.is-live\s*\{[^}]*border-style:\s*solid[^}]*border-color:\s*var\(--fresh-stroke\)/s
    );
    assert.match(
      styleText,
      /\.calm-ambient-strip\.is-stale\s*\{[^}]*border-style:\s*dashed[^}]*border-color:\s*var\(--stale-stroke\)[^}]*opacity:\s*0\.78/s
    );
    assert.match(
      styleText,
      /\.calm-ambient-strip\.is-degraded\s*\{[^}]*border-style:\s*dashed[^}]*border-color:\s*var\(--risk-border\)/s
    );
    assert.match(
      styleText,
      /\.calm-ambient-strip\.is-live \.ambient-badge\s*\{[^}]*background:\s*var\(--fresh-soft\)/s
    );
    assert.match(
      styleText,
      /\.calm-ambient-strip\.is-stale \.ambient-badge\s*\{[^}]*background:\s*var\(--stale-soft\)/s
    );
    assert.match(
      styleText,
      /\.calm-ambient-strip\.is-degraded \.ambient-badge\s*\{[^}]*background:\s*var\(--risk-soft\)/s
    );
    assert.match(
      styleText,
      /\.calm-ambient-strip \.ambient-badge\s*\{[^}]*color:\s*var\(--text-primary\)/s
    );
    assert.equal(
      /\.calm-ambient-strip[^{]*\{[^}]*transition/.test(styleText),
      false,
      "calm-ambient-strip must not declare CSS transitions so pulse swaps remain synchronous"
    );
  });

  it("maps .milestone-banner to DESIGN.md sky border and surface tokens", () => {
    assert.match(
      styleText,
      /\.milestone-banner\s*\{[^}]*background:\s*var\(--bg-card\)[^}]*border:\s*1px\s+solid\s+var\(--accent-border\)[^}]*border-radius:\s*var\(--rounded-md\)[^}]*padding:\s*var\(--space-3\)[^}]*color:\s*var\(--text-primary\)/s
    );
    assert.match(
      styleText,
      /\.milestone-scope\s*\{[^}]*color:\s*var\(--text-secondary\)/s
    );
    assert.match(
      styleText,
      /\.milestone-cta-btn\s*\{[^}]*border:\s*1px\s+solid\s+var\(--accent-border\)[^}]*background:\s*var\(--accent-soft\)[^}]*color:\s*var\(--text-primary\)/s
    );
  });

  it("keeps strip and banner renderers free of hardcoded color literals", () => {
    for (const [fnName, src] of [
      ["renderCalmAmbientStrip", stripRendererSource],
      ["renderMilestoneBanner", bannerRendererSource]
    ]) {
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(src), false, `${fnName} must not hardcode hex colors`);
      assert.equal(/rgba?\(/.test(src), false, `${fnName} must not hardcode rgb/rgba colors`);
    }
  });

  it("preserves ambient strip pulse classes and milestone banner across Dark HUD and Field Desk Light host toggles", async () => {
    for (const theme of ["dark", "light"]) {
      const harness = createPanelTestHarness({
        initTheme: theme,
        debrief: buildDebriefFixture({ freshness: buildFreshnessStatusFixture() })
      });
      await harness.flush();

      harness.pushState({
        turnCount: 1,
        rhythm: { mode: "quiet", activeSignal: null }
      });
      const strip = harness.elements.get("calmAmbientStrip");
      assert.equal(strip.style.display, "flex", `${theme}: calmAmbientStrip must display on routine turn`);
      assert.equal(strip.classList.contains("is-live"), true);

      harness.pushState({
        turnCount: 1,
        rhythm: { mode: "quiet", activeSignal: null },
        currentDebrief: buildDebriefFixture({
          freshness: buildFreshnessStatusFixture({ status: "stale", stale: true, changed: ["src/a.mjs"] })
        })
      });
      assert.equal(strip.classList.contains("is-stale"), true);
      assert.equal(strip.classList.contains("is-live"), false);

      harness.notifyHostTheme(theme === "dark" ? "light" : "dark");
      assert.equal(strip.classList.contains("is-stale"), true);
      assert.equal(
        harness.documentElement.getAttribute("data-theme"),
        theme === "dark" ? "light" : "dark"
      );

      harness.pushState({
        turnCount: 2,
        rhythm: {
          mode: "milestone",
          activeSignal: {
            id: "ms-theme-1",
            kind: "milestone",
            scopeSummary: "3 files updated in src"
          }
        }
      });
      const banner = harness.elements.get("milestoneBanner");
      assert.equal(banner.style.display, "flex");
      assert.equal(strip.style.display, "none");
      harness.notifyHostTheme(theme);
      assert.equal(banner.style.display, "flex");
      assert.equal(harness.documentElement.getAttribute("data-theme"), theme);
    }
  });
});

describe("Story 14.2 — zoom-dial & change-inspector dual-theme parity", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const darkVars = resolveCssAliases(parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/));
  const lightVars = resolveCssAliases({
    ...darkVars,
    ...parseCssBlockVars(styleText, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
  });

  it("maps .change-inspector, .zoom-dial, and .inspector-bullet to canonical DESIGN.md tokens", () => {
    assert.match(
      styleText,
      /\.change-inspector\s*\{[^}]*background:\s*var\(--bg-panel\)[^}]*border:\s*1px\s+solid\s+var\(--border\)[^}]*border-radius:\s*var\(--rounded-md\)[^}]*padding:\s*var\(--card-padding\)[^}]*gap:\s*var\(--space-3\)/s
    );
    assert.match(
      styleText,
      /\.zoom-dial\s*\{[^}]*background:\s*var\(--bg-elevated\)[^}]*border:\s*1px\s+solid\s+var\(--border\)[^}]*border-radius:\s*var\(--rounded-full\)/s
    );
    assert.match(
      styleText,
      /\.zoom-dial-notch\s*\{[^}]*border-radius:\s*var\(--rounded-full\)[^}]*color:\s*var\(--text-secondary\)[^}]*font-family:\s*var\(--font-sans\)[^}]*font-size:\s*12px[^}]*font-weight:\s*600[^}]*line-height:\s*1\.3/s
    );
    assert.match(
      styleText,
      /\.zoom-dial-notch\[aria-checked="true"\]\s*\{[^}]*background:\s*var\(--bg-card\)[^}]*border-color:\s*var\(--accent-border\)[^}]*color:\s*var\(--text-primary\)/s
    );
    assert.match(
      styleText,
      /\.inspector-bullet\s*\{[^}]*border:\s*1px\s+solid\s+var\(--border\)[^}]*background:\s*var\(--bg-card\)[^}]*color:\s*var\(--text-primary\)/s
    );
    assert.match(
      styleText,
      /\.inspector-bullet\.is-selected\s*\{[^}]*background:\s*var\(--accent-soft\)[^}]*border-color:\s*var\(--accent-border\)/s
    );
  });

  it("keeps Story 14.2 CSS block and inspector script functions free of hardcoded color literals", () => {
    const marker = "/* STORY 14.2 — Live Change Inspector & 3-Notch Zoom Dial (DESIGN.md) */";
    const blockStart = styleText.indexOf(marker);
    assert.ok(blockStart !== -1, "Story 14.2 CSS block marker must exist");
    const inspectorCss = styleText.slice(blockStart);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(inspectorCss), false, "Story 14.2 CSS must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(inspectorCss), false, "Story 14.2 CSS must not hardcode rgb/rgba colors");

    for (const fnName of [
      "zoomDialNotchIds",
      "cycleZoomDialNotch",
      "inspectorSelectionExists",
      "resolveInspectorViewState",
      "applyZoomDialDom",
      "setActiveZoomNotch",
      "renderChangeInspector"
    ]) {
      const fnSrc = extractFunctionSource(scriptText, fnName);
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(fnSrc), false, `${fnName} must not hardcode hex colors`);
      assert.equal(/rgba?\(/.test(fnSrc), false, `${fnName} must not hardcode rgb/rgba colors`);
    }
  });

  it("satisfies WCAG AA contrast floors for zoom-dial and change-inspector in Night-Watch Dark and Field Desk Light", () => {
    for (const [label, palette] of [
      ["Dark HUD", darkVars],
      ["Field Desk Light", lightVars]
    ]) {
      const activeText = contrastRatio(palette["--text-primary"], palette["--bg-card"]);
      assert.ok(activeText >= 4.5, `${label} active notch text contrast ${activeText.toFixed(2)} < 4.5`);

      const inactiveText = contrastRatio(palette["--text-secondary"], palette["--bg-elevated"]);
      assert.ok(inactiveText >= 4.5, `${label} inactive notch text contrast ${inactiveText.toFixed(2)} < 4.5`);

      const panelText = contrastRatio(palette["--text-primary"], palette["--bg-panel"]);
      assert.ok(panelText >= 4.5, `${label} inspector panel text contrast ${panelText.toFixed(2)} < 4.5`);

      const activeRing = contrastRatio(palette["--accent"], palette["--bg-elevated"]);
      assert.ok(activeRing >= 3.0, `${label} active notch accent vs track contrast ${activeRing.toFixed(2)} < 3.0`);
    }
  });

  it("preserves zoom-dial checked state, pulse state, and selected bullet across Dark HUD and Field Desk Light host toggles", async () => {
    for (const theme of ["dark", "light"]) {
      const harness = createPanelTestHarness({ initTheme: theme });
      await harness.flush();

      harness.pushState({
        changeInspector: {
          schemaVersion: 1,
          mode: "working-tree",
          badge: { kind: "working-tree", label: "Working tree · 2 files" },
          freshness: buildFreshnessStatusFixture({ status: "stale", stale: true, changed: ["src/a.mjs"] }),
          defaultSelection: { filePath: "src/a.mjs", nodeId: "n1" },
          notches: {
            plainWhy: {
              label: "Plain Why",
              headline: "2 files change around src/a.mjs.",
              bullets: [
                {
                  id: "b1",
                  kind: "change",
                  label: "a.mjs",
                  text: "src/a.mjs updates boot (+2 lines).",
                  anchor: { filePath: "src/a.mjs", line: 1, ref: "src/a.mjs:1" },
                  relatedFiles: ["src/a.mjs"],
                  relatedNodeIds: ["n1"]
                }
              ]
            },
            concreteFlow: { label: "Concrete Flow", nodes: [{ id: "n1", filePath: "src/a.mjs" }], edges: [] },
            exactCode: { label: "Exact Code", files: [{ filePath: "src/a.mjs", nodeId: "n1", existsOnDisk: true }] }
          }
        }
      });

      harness.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      harness.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });

      assert.equal(harness.elements.get("changeInspectorView").style.display, "flex");
      assert.equal(harness.elements.get("zoomNotchConcreteFlow").getAttribute("aria-checked"), "true");
      assert.equal(harness.elements.get("inspectorFreshnessPulse").classList.contains("is-stale"), true);
      assert.equal(harness.elements.get("inspectorBullet0").classList.contains("is-selected"), true);

      const flipped = theme === "dark" ? "light" : "dark";
      harness.notifyHostTheme(flipped);
      assert.equal(harness.documentElement.getAttribute("data-theme"), flipped);
      assert.equal(harness.elements.get("zoomNotchConcreteFlow").getAttribute("aria-checked"), "true");
      assert.equal(harness.elements.get("inspectorFreshnessPulse").classList.contains("is-stale"), true);
      assert.equal(harness.elements.get("inspectorBullet0").classList.contains("is-selected"), true);

      harness.notifyHostTheme(theme);
      assert.equal(harness.documentElement.getAttribute("data-theme"), theme);
      assert.equal(harness.elements.get("zoomNotchConcreteFlow").getAttribute("aria-checked"), "true");
    }
  });
});

describe("Story 14.3 — flow-canvas dual-theme token parity & focus-ring contrast", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const darkVars = resolveCssAliases(parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/));
  const lightVars = resolveCssAliases({
    ...darkVars,
    ...parseCssBlockVars(styleText, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
  });

  it("maps .flow-canvas, frame states, focus rings, and tray controls to canonical DESIGN.md tokens", () => {
    assert.match(
      styleText,
      /\.flow-canvas\s*\{[^}]*background:\s*var\(--bg-elevated\)[^}]*border-radius:\s*var\(--rounded-md\)/s
    );
    assert.match(
      styleText,
      /\.flow-canvas\.is-live\s+\.flow-canvas-frame-ring\s*\{[^}]*stroke:\s*var\(--fresh-stroke\)/s
    );
    assert.match(
      styleText,
      /\.flow-canvas\.is-stale\s+\.flow-canvas-svg\s*\{[^}]*opacity:\s*0\.78/s
    );
    assert.match(
      styleText,
      /\.flow-canvas\.is-stale\s+\.flow-canvas-frame-ring\s*\{[^}]*stroke:\s*var\(--stale-stroke\)[^}]*stroke-dasharray:\s*6\s+4/s
    );
    assert.match(
      styleText,
      /\.flow-canvas\.is-degraded\s+\.flow-canvas-frame-ring\s*\{[^}]*stroke:\s*var\(--risk-border\)[^}]*stroke-dasharray:\s*6\s+4/s
    );
    assert.match(
      styleText,
      /\.flow-node:focus-visible,\s*\.flow-edge:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--accent\)/s
    );
    assert.match(
      styleText,
      /\.flow-selection-tray\s*\{[^}]*border:\s*1px\s+solid\s+var\(--border-strong\)[^}]*background:\s*var\(--bg-card\)/s
    );
  });

  it("keeps Story 14.3 CSS, JS builders, and rendered SVGs (normal & muteLabels) free of hardcoded color literals", () => {
    const marker = "/* STORY 14.3 — Visuals-First flow-canvas (DESIGN.md) */";
    const blockStart = styleText.indexOf(marker);
    assert.ok(blockStart !== -1, "Story 14.3 CSS block marker must exist");
    const canvasCss = styleText.slice(blockStart);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(canvasCss), false, "Story 14.3 CSS must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(canvasCss), false, "Story 14.3 CSS must not hardcode rgb/rgba colors");

    const extracted = [];
    for (const fnName of [
      "escapeHtml",
      "sanitizeFlowDomId",
      "truncateFlowText",
      "resolveFlowFreshnessState",
      "computeFlowCanvasLayout",
      "computeFlowHighlight",
      "buildFlowCanvasSvg"
    ]) {
      const fnSrc = extractFunctionSource(scriptText, fnName);
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(fnSrc), false, `${fnName} must not hardcode hex colors`);
      assert.equal(/rgba?\(/.test(fnSrc), false, `${fnName} must not hardcode rgb/rgba colors`);
      extracted.push(fnSrc);
    }

    const ctx = vm.createContext({});
    vm.runInContext(
      `const FLOW_CANVAS_SIDEBAR_WIDTH = 460;\nconst FLOW_CANVAS_MAX_SIDEBAR_NODES = 6;\n${extracted.join("\n")}\nthis.buildFlowCanvasSvg = buildFlowCanvasSvg;`,
      ctx
    );
    const sampleFlow = {
      nodes: [
        { id: "n1", index: 1, label: "a.mjs", sublabel: "src", filePath: "src/a.mjs", risk: "low" },
        { id: "n2", index: 2, label: "auth.mjs", sublabel: "src", filePath: "src/auth.mjs", risk: "high" }
      ],
      edges: [{ id: "e1", stepNumber: 1, from: "n2", to: "n1", verb: "imports" }]
    };
    for (const muteLabels of [false, true]) {
      for (const status of ["live", "stale", "degraded"]) {
        const svg = ctx.buildFlowCanvasSvg(sampleFlow, {
          freshness: { status, stale: status !== "live" },
          muteLabels
        });
        assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(svg), false, `SVG (${status}, muted=${muteLabels}) must not hardcode hex`);
        assert.equal(/rgba?\(/.test(svg), false, `SVG (${status}, muted=${muteLabels}) must not hardcode rgb/rgba`);
      }
    }
  });

  it("satisfies WCAG AA contrast floors for flow-canvas text, step badges, risk strokes, and focus rings in both themes", () => {
    for (const [label, palette] of [
      ["Dark HUD", darkVars],
      ["Field Desk Light", lightVars]
    ]) {
      const focusVsElevated = contrastRatio(palette["--accent"], palette["--bg-elevated"]);
      assert.ok(focusVsElevated >= 3.0, `${label} focus ring vs bg-elevated ${focusVsElevated.toFixed(2)} < 3.0`);

      const focusVsCard = contrastRatio(palette["--accent"], palette["--bg-card"]);
      assert.ok(focusVsCard >= 3.0, `${label} focus ring vs bg-card ${focusVsCard.toFixed(2)} < 3.0`);

      const riskVsElevated = contrastRatio(palette["--risk"], palette["--bg-elevated"]);
      assert.ok(riskVsElevated >= 3.0, `${label} risk stroke vs bg-elevated ${riskVsElevated.toFixed(2)} < 3.0`);

      const nodeTitle = contrastRatio(palette["--text-primary"], palette["--bg-card"]);
      assert.ok(nodeTitle >= 4.5, `${label} node label contrast ${nodeTitle.toFixed(2)} < 4.5`);

      const nodeSub = contrastRatio(palette["--text-secondary"], palette["--bg-card"]);
      assert.ok(nodeSub >= 4.5, `${label} node sublabel contrast ${nodeSub.toFixed(2)} < 4.5`);

      const activeBadgeText = contrastRatio(palette["--text-on-accent"], palette["--accent"]);
      assert.ok(activeBadgeText >= 4.5, `${label} highlighted step badge contrast ${activeBadgeText.toFixed(2)} < 4.5`);
    }
  });

  it("preserves flow-canvas freshness state and SVG structure across Dark HUD and Field Desk Light host toggles", async () => {
    for (const theme of ["dark", "light"]) {
      const harness = createPanelTestHarness({ initTheme: theme });
      await harness.flush();

      harness.pushState({
        changeInspector: {
          schemaVersion: 1,
          mode: "working-tree",
          badge: { kind: "working-tree", label: "Working tree · 2 files" },
          freshness: buildFreshnessStatusFixture({ status: "stale", stale: true, changed: ["src/a.mjs"] }),
          defaultSelection: { filePath: "src/a.mjs", nodeId: "n1" },
          notches: {
            plainWhy: { label: "Plain Why", headline: "2 files", bullets: [] },
            concreteFlow: {
              label: "Concrete Flow",
              nodes: [
                { id: "n1", index: 1, label: "a.mjs", sublabel: "src", filePath: "src/a.mjs", risk: "low" },
                { id: "n2", index: 2, label: "auth.mjs", sublabel: "src", filePath: "src/auth.mjs", risk: "high" }
              ],
              edges: [{ id: "e1", stepNumber: 1, from: "n2", to: "n1", verb: "imports" }]
            },
            exactCode: { label: "Exact Code", files: [{ filePath: "src/a.mjs", nodeId: "n1", existsOnDisk: true }] }
          }
        }
      });

      harness.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      harness.elements.get("zoomNotchConcreteFlow").dispatchEvent({ type: "click" });

      const stage = harness.elements.get("flowCanvasStage");
      assert.equal(stage.classList.contains("is-stale"), true);
      assert.match(stage.innerHTML, /stroke="var\(--stale-stroke\)"/);

      const flipped = theme === "dark" ? "light" : "dark";
      harness.notifyHostTheme(flipped);
      assert.equal(harness.documentElement.getAttribute("data-theme"), flipped);
      assert.equal(stage.classList.contains("is-stale"), true);
      assert.match(stage.innerHTML, /stroke="var\(--stale-stroke\)"/);
    }
  });
});

describe("Story 14.4 — code-proof-pane & file-line-link dual-theme token parity", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const darkVars = resolveCssAliases(parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/));
  const lightVars = resolveCssAliases({
    ...darkVars,
    ...parseCssBlockVars(styleText, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
  });

  function parseRgbOrHex(color) {
    const c = String(color || "").trim();
    if (c.startsWith("#")) {
      const hex = c.slice(1);
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1
      ];
    }
    const m = c.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) throw new Error(`Unsupported color: ${c}`);
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }

  function compositeRgba(fgStr, bgStr) {
    const [fr, fg, fb, fa] = parseRgbOrHex(fgStr);
    const [br, bg, bb] = parseRgbOrHex(bgStr);
    const r = Math.round(fr * fa + br * (1 - fa));
    const g = Math.round(fg * fa + bg * (1 - fa));
    const b = Math.round(fb * fa + bb * (1 - fa));
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  }

  it("maps .code-proof-pane, .code-proof-line washes, and .file-line-link to canonical DESIGN.md tokens", () => {
    assert.match(
      styleText,
      /\.code-proof-pane\s*\{[^}]*background:\s*var\(--bg-elevated\)[^}]*border:\s*1px\s+solid\s+var\(--border\)[^}]*border-radius:\s*var\(--rounded-md\)[^}]*font-family:\s*var\(--font-mono\)[^}]*font-size:\s*11\.5px/s
    );
    assert.match(
      styleText,
      /\.code-proof-line\.is-added\s*\{[^}]*background:\s*var\(--fresh-soft\)[^}]*border-left-color:\s*var\(--fresh\)/s
    );
    assert.match(
      styleText,
      /\.code-proof-line\.is-removed\s*\{[^}]*background:\s*var\(--risk-soft\)[^}]*border-left-color:\s*var\(--risk\)/s
    );
    assert.match(
      styleText,
      /\.file-line-link\s*\{[^}]*background:\s*var\(--bg-card\)[^}]*border:\s*1px\s+solid\s+var\(--border-strong\)[^}]*border-radius:\s*var\(--rounded-xs\)[^}]*font-family:\s*var\(--font-mono\)[^}]*font-size:\s*11px[^}]*overflow-wrap:\s*anywhere/s
    );
    assert.match(
      styleText,
      /\.file-line-link:hover\s*\{[^}]*background:\s*var\(--accent-soft\)[^}]*border-color:\s*var\(--accent-border\)/s
    );
    assert.match(
      styleText,
      /\.file-line-link:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--accent\)/s
    );
  });

  it("keeps Story 14.4 CSS, JS helpers, and rendered code-proof HTML free of hardcoded color literals", () => {
    const marker = "/* STORY 14.4 — code-proof-pane & file-line-link (DESIGN.md) */";
    const blockStart = styleText.indexOf(marker);
    assert.ok(blockStart !== -1, "Story 14.4 CSS block marker must exist");
    const proofCss = styleText.slice(blockStart);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(proofCss), false, "Story 14.4 CSS must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(proofCss), false, "Story 14.4 CSS must not hardcode rgb/rgba colors");

    const extracted = [];
    for (const fnName of [
      "escapeHtml",
      "formatFileLineRef",
      "buildFileLineLinkHtml",
      "orderExactCodeFiles",
      "buildCodeProofPaneHtml",
      "activateFileLineLink"
    ]) {
      const fnSrc = extractFunctionSource(scriptText, fnName);
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(fnSrc), false, `${fnName} must not hardcode hex colors`);
      assert.equal(/rgba?\(/.test(fnSrc), false, `${fnName} must not hardcode rgb/rgba colors`);
      extracted.push(fnName === "activateFileLineLink" ? `async ${fnSrc}` : fnSrc);
    }

    const ctx = vm.createContext({});
    vm.runInContext(
      [
        "const CODE_PROOF_MAX_FILES = 24;",
        "const CODE_PROOF_MAX_HUNKS_PER_FILE = 6;",
        "const CODE_PROOF_MAX_LINES_PER_HUNK = 24;",
        ...extracted
      ].join("\n"),
      ctx
    );

    const rendered = ctx.buildCodeProofPaneHtml(
      {
        files: [
          {
            filePath: "src/auth.mjs",
            status: "modified",
            existsOnDisk: true,
            isBinary: false,
            added: 1,
            removed: 1,
            anchor: { filePath: "src/auth.mjs", line: 4, ref: "src/auth.mjs:4" },
            hunks: [
              {
                header: "@@ -3,2 +3,2 @@",
                newStart: 3,
                firstChangedLine: 4,
                anchor: { filePath: "src/auth.mjs", line: 4, ref: "src/auth.mjs:4" },
                lines: [
                  { type: "del", oldLine: 4, text: "return false;" },
                  { type: "add", newLine: 4, text: "return true;" }
                ]
              }
            ]
          }
        ]
      },
      { selectedFilePath: "src/auth.mjs" }
    );
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(rendered), false, "rendered HTML must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(rendered), false, "rendered HTML must not hardcode rgb/rgba colors");
  });

  it("satisfies WCAG AA contrast floors for washes, chips, line numbers, and focus rings in both themes", () => {
    for (const [label, palette] of [
      ["Dark HUD", darkVars],
      ["Field Desk Light", lightVars]
    ]) {
      const codeOnElevated = contrastRatio(palette["--text-primary"], palette["--bg-elevated"]);
      assert.ok(codeOnElevated >= 4.5, `${label} code on bg-elevated ${codeOnElevated.toFixed(2)} < 4.5`);

      const addedBg = compositeRgba(palette["--fresh-soft"], palette["--bg-elevated"]);
      const codeOnAdded = contrastRatio(palette["--text-primary"], addedBg);
      assert.ok(codeOnAdded >= 4.5, `${label} code on --fresh-soft ${codeOnAdded.toFixed(2)} < 4.5`);

      const removedBg = compositeRgba(palette["--risk-soft"], palette["--bg-elevated"]);
      const codeOnRemoved = contrastRatio(palette["--text-primary"], removedBg);
      assert.ok(codeOnRemoved >= 4.5, `${label} code on --risk-soft ${codeOnRemoved.toFixed(2)} < 4.5`);

      const lineNumOnElevated = contrastRatio(palette["--text-secondary"], palette["--bg-elevated"]);
      assert.ok(lineNumOnElevated >= 4.5, `${label} line num on bg-elevated ${lineNumOnElevated.toFixed(2)} < 4.5`);

      const chipOnCard = contrastRatio(palette["--text-primary"], palette["--bg-card"]);
      assert.ok(chipOnCard >= 4.5, `${label} chip on bg-card ${chipOnCard.toFixed(2)} < 4.5`);

      const chipHoverBg = compositeRgba(palette["--accent-soft"], palette["--bg-card"]);
      const chipOnHover = contrastRatio(palette["--text-primary"], chipHoverBg);
      assert.ok(chipOnHover >= 4.5, `${label} chip on hover ${chipOnHover.toFixed(2)} < 4.5`);

      const focusVsCard = contrastRatio(palette["--accent"], palette["--bg-card"]);
      assert.ok(focusVsCard >= 3.0, `${label} focus ring vs bg-card ${focusVsCard.toFixed(2)} < 3.0`);
    }
  });

  it("preserves open Exact Code pane and selection across Dark HUD and Field Desk Light host toggles", async () => {
    for (const theme of ["dark", "light"]) {
      const harness = createPanelTestHarness({ initTheme: theme });
      await harness.flush();

      harness.pushState({
        changeInspector: {
          schemaVersion: 1,
          mode: "working-tree",
          badge: { kind: "working-tree", label: "Working tree · 1 file" },
          freshness: buildFreshnessStatusFixture({ status: "live", stale: false }),
          defaultSelection: { filePath: "src/a.mjs", nodeId: "n1" },
          notches: {
            plainWhy: { label: "Plain Why", headline: "1 file", bullets: [] },
            concreteFlow: {
              label: "Concrete Flow",
              nodes: [{ id: "n1", index: 1, label: "a.mjs", sublabel: "src", filePath: "src/a.mjs", risk: "low", anchor: { filePath: "src/a.mjs", line: 2, ref: "src/a.mjs:2" } }],
              edges: []
            },
            exactCode: {
              label: "Exact Code",
              files: [
                {
                  filePath: "src/a.mjs",
                  nodeId: "n1",
                  status: "modified",
                  existsOnDisk: true,
                  isBinary: false,
                  added: 1,
                  removed: 0,
                  anchor: { filePath: "src/a.mjs", line: 2, ref: "src/a.mjs:2" },
                  hunks: [
                    {
                      header: "@@ -1,1 +1,2 @@",
                      newStart: 1,
                      firstChangedLine: 2,
                      anchor: { filePath: "src/a.mjs", line: 2, ref: "src/a.mjs:2" },
                      lines: [{ type: "add", newLine: 2, text: "export const ok = true;" }]
                    }
                  ]
                }
              ]
            }
          }
        }
      });

      harness.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      harness.elements.get("zoomNotchExactCode").dispatchEvent({ type: "click" });

      const pane = harness.elements.get("codeProofPane");
      assert.equal(pane.style.display, "flex");
      assert.match(pane.innerHTML, /class="code-proof-file is-selected"/);

      const flipped = theme === "dark" ? "light" : "dark";
      harness.notifyHostTheme(flipped);
      assert.equal(harness.documentElement.getAttribute("data-theme"), flipped);
      assert.equal(pane.style.display, "flex");
      assert.match(pane.innerHTML, /class="code-proof-file is-selected"/);
    }
  });
});

describe("Story 15.3 — study-guide-grid & concept-card dual-theme token parity", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const darkVars = resolveCssAliases(parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/));
  const lightVars = resolveCssAliases({
    ...darkVars,
    ...parseCssBlockVars(styleText, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
  });

  function parseRgbOrHex(color) {
    const c = String(color || "").trim();
    if (c.startsWith("#")) {
      const hex = c.slice(1);
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1
      ];
    }
    const m = c.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) throw new Error(`Unsupported color: ${c}`);
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }

  function compositeRgba(fgStr, bgStr) {
    const [fr, fg, fb, fa] = parseRgbOrHex(fgStr);
    const [br, bg, bb] = parseRgbOrHex(bgStr);
    const r = Math.round(fr * fa + br * (1 - fa));
    const g = Math.round(fg * fa + bg * (1 - fa));
    const b = Math.round(fb * fa + bb * (1 - fa));
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  }

  it("maps .study-guide-grid, .concept-card, .concept-card-pill, and .concept-muted-pill to DESIGN.md tokens", () => {
    assert.match(
      styleText,
      /\.study-guide-grid\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)[^}]*gap:\s*var\(--space-3\)[^}]*border-radius:\s*var\(--rounded-md\)/s
    );
    assert.match(
      styleText,
      /@media\s*\(min-width:\s*740px\)\s*\{\s*\.study-guide-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s
    );
    assert.match(
      styleText,
      /\.concept-card\s*\{[^}]*background:\s*var\(--bg-card\)[^}]*border:\s*1px\s+solid\s+var\(--border\)[^}]*border-radius:\s*var\(--rounded-md\)[^}]*padding:\s*var\(--card-padding\)[^}]*overflow-wrap:\s*anywhere[^}]*font-size:\s*12\.5px[^}]*line-height:\s*1\.5/s
    );
    assert.match(
      styleText,
      /\.concept-card:hover\s*\{[^}]*background:\s*var\(--bg-card-hover\)[^}]*border-color:\s*var\(--guide-border\)/s
    );
    assert.match(
      styleText,
      /\.concept-card\.is-active\s*\{[^}]*border-color:\s*var\(--guide-border\)/s
    );
    assert.match(
      styleText,
      /\.concept-card:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--accent\)/s
    );
    assert.match(
      styleText,
      /\.concept-card-pill\s*\{[^}]*border-radius:\s*var\(--rounded-full\)[^}]*background:\s*var\(--guide-soft\)[^}]*border:\s*1px\s+solid\s+var\(--guide-border\)[^}]*color:\s*var\(--text-primary\)/s
    );
    assert.match(
      styleText,
      /\.concept-muted-pill:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--accent\)/s
    );
  });

  it("keeps Story 15.3 CSS, JS builders, and rendered study-guide HTML free of hardcoded color literals", () => {
    const marker = "/* STORY 15.3 — study-guide-grid & concept-card (DESIGN.md) */";
    const blockStart = styleText.indexOf(marker);
    assert.ok(blockStart !== -1, "Story 15.3 CSS block marker must exist");
    const sgCss = styleText.slice(blockStart);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(sgCss), false, "Story 15.3 CSS must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(sgCss), false, "Story 15.3 CSS must not hardcode rgb/rgba colors");

    const extracted = [];
    for (const fnName of [
      "escapeHtml",
      "formatFileLineRef",
      "buildFileLineLinkHtml",
      "normalizeMutedConceptList",
      "sanitizeConceptDomId",
      "buildConceptCardHtml",
      "buildStudyGuideGridHtml"
    ]) {
      const fnSrc = extractFunctionSource(scriptText, fnName);
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(fnSrc), false, `${fnName} must not hardcode hex colors`);
      assert.equal(/rgba?\(/.test(fnSrc), false, `${fnName} must not hardcode rgb/rgba colors`);
      extracted.push(fnSrc);
    }

    const ctx = vm.createContext({});
    vm.runInContext(
      [
        "const STUDY_GUIDE_MUTED_LIMIT = 50;",
        "const STUDY_GUIDE_MAX_ANCHORS_PER_CARD = 3;",
        ...extracted
      ].join("\n"),
      ctx
    );

    const rendered = ctx.buildStudyGuideGridHtml(
      {
        cards: [
          {
            id: "concept-atomic-file-rename",
            slug: "atomic-file-rename",
            title: "Atomic File Rename",
            category: "Reliability",
            summary: "Write to a temporary sibling file, then swap it into place.",
            inThisRepo: "Saves workspace state in scripts/debrief-engine.mjs.",
            anchors: [{ filePath: "scripts/debrief-engine.mjs", line: 317, ref: "scripts/debrief-engine.mjs:317" }]
          },
          {
            id: "concept-retry-backoff",
            slug: "retry-backoff",
            title: "Retry With Backoff",
            category: "Resilience",
            summary: "Pause briefly between retries so temporary locks clear.",
            anchors: [{ filePath: "scripts/debrief-engine.mjs", line: 335, ref: "scripts/debrief-engine.mjs:335" }]
          }
        ]
      },
      ["concept-retry-backoff"],
      { activeConceptId: "concept-atomic-file-rename" }
    );
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(rendered), false, "rendered HTML must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(rendered), false, "rendered HTML must not hardcode rgb/rgba colors");
  });

  it("satisfies WCAG AA contrast floors for cards, guide-soft pills, muted pills, and focus rings in both themes", () => {
    for (const [label, palette] of [
      ["Dark HUD", darkVars],
      ["Field Desk Light", lightVars]
    ]) {
      const titleOnCard = contrastRatio(palette["--text-primary"], palette["--bg-card"]);
      assert.ok(titleOnCard >= 4.5, `${label} title on bg-card ${titleOnCard.toFixed(2)} < 4.5`);

      const summaryOnCard = contrastRatio(palette["--text-secondary"], palette["--bg-card"]);
      assert.ok(summaryOnCard >= 4.5, `${label} summary on bg-card ${summaryOnCard.toFixed(2)} < 4.5`);

      const pillBg = compositeRgba(palette["--guide-soft"], palette["--bg-card"]);
      const pillTextOnGuideSoft = contrastRatio(palette["--text-primary"], pillBg);
      assert.ok(pillTextOnGuideSoft >= 4.5, `${label} pill text on --guide-soft ${pillTextOnGuideSoft.toFixed(2)} < 4.5`);

      const mutedLabelOnElevated = contrastRatio(palette["--text-primary"], palette["--bg-elevated"]);
      assert.ok(mutedLabelOnElevated >= 4.5, `${label} muted label on bg-elevated ${mutedLabelOnElevated.toFixed(2)} < 4.5`);

      const mutedActionOnElevated = contrastRatio(palette["--text-secondary"], palette["--bg-elevated"]);
      assert.ok(mutedActionOnElevated >= 4.5, `${label} muted action on bg-elevated ${mutedActionOnElevated.toFixed(2)} < 4.5`);

      const focusVsCard = contrastRatio(palette["--accent"], palette["--bg-card"]);
      assert.ok(focusVsCard >= 3.0, `${label} focus ring vs bg-card ${focusVsCard.toFixed(2)} < 3.0`);

      const focusVsElevated = contrastRatio(palette["--accent"], palette["--bg-elevated"]);
      assert.ok(focusVsElevated >= 3.0, `${label} focus ring vs bg-elevated ${focusVsElevated.toFixed(2)} < 3.0`);
    }
  });

  it("preserves open Study Guide grid and muted state across Dark HUD and Field Desk Light host toggles", async () => {
    for (const theme of ["dark", "light"]) {
      const harness = createPanelTestHarness({ initTheme: theme });
      await harness.flush();

      harness.pushState({
        mutedStudyConcepts: ["concept-retry-backoff"],
        studyGuide: {
          schemaVersion: 1,
          isEmpty: false,
          emptyMessage: null,
          mutedConceptIds: ["concept-retry-backoff"],
          cards: [
            {
              id: "concept-atomic-file-rename",
              slug: "atomic-file-rename",
              title: "Atomic File Rename",
              category: "Reliability",
              summary: "Write to a sibling temp file before renaming.",
              anchors: [{ filePath: "scripts/debrief-engine.mjs", line: 317, ref: "scripts/debrief-engine.mjs:317" }]
            },
            {
              id: "concept-retry-backoff",
              slug: "retry-backoff",
              title: "Retry With Backoff",
              category: "Resilience",
              summary: "Pause briefly between retries.",
              anchors: [{ filePath: "scripts/debrief-engine.mjs", line: 335, ref: "scripts/debrief-engine.mjs:335" }]
            }
          ]
        }
      });

      harness.elements.get("actionLearnConcepts").dispatchEvent({ type: "click" });
      const guideView = harness.elements.get("studyGuideView");
      const grid = harness.elements.get("studyGuideGrid");
      assert.equal(guideView.style.display, "flex");
      assert.equal(grid.style.display, "grid");
      assert.match(grid.innerHTML, /class="concept-card is-muted"/);

      const flipped = theme === "dark" ? "light" : "dark";
      harness.notifyHostTheme(flipped);
      assert.equal(harness.documentElement.getAttribute("data-theme"), flipped);
      assert.equal(guideView.style.display, "flex");
      assert.equal(grid.style.display, "grid");
      assert.match(grid.innerHTML, /class="concept-card is-muted"/);
    }
  });
});

describe("Story 15.4 — curator-drawer dual-theme token parity", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const darkVars = resolveCssAliases(parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/));
  const lightVars = resolveCssAliases({
    ...darkVars,
    ...parseCssBlockVars(styleText, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
  });

  function parseRgbOrHex(color) {
    const c = String(color || "").trim();
    if (c.startsWith("#")) {
      const hex = c.slice(1);
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1
      ];
    }
    const m = c.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) throw new Error(`Unsupported color: ${c}`);
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }

  function compositeRgba(fgStr, bgStr) {
    const [fr, fg, fb, fa] = parseRgbOrHex(fgStr);
    const [br, bg, bb] = parseRgbOrHex(bgStr);
    const r = Math.round(fr * fa + br * (1 - fa));
    const g = Math.round(fg * fa + bg * (1 - fa));
    const b = Math.round(fb * fa + bb * (1 - fa));
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  }

  it("maps .curator-drawer, .curator-beat, .curator-concept-jump, triggers, and focus rings to DESIGN.md tokens", () => {
    assert.match(
      styleText,
      /\.curator-drawer\s*\{[^}]*background:\s*var\(--bg-card\)[^}]*border:\s*1px\s+solid\s+var\(--accent-border\)[^}]*border-radius:\s*var\(--rounded-md\)[^}]*padding:\s*var\(--card-padding\)[^}]*color:\s*var\(--text-primary\)[^}]*font-size:\s*12\.5px[^}]*line-height:\s*1\.5[^}]*overflow-wrap:\s*anywhere/s
    );
    assert.match(
      styleText,
      /\.curator-beat\s*\{[^}]*border-top:\s*1px\s+solid\s+var\(--border-subtle\)/s
    );
    assert.match(
      styleText,
      /\.curator-concept-jump\s*\{[^}]*background:\s*var\(--guide-soft\)[^}]*border:\s*1px\s+solid\s+var\(--guide-border\)[^}]*color:\s*var\(--text-primary\)/s
    );
    assert.match(
      styleText,
      /\.curator-listen-btn\.is-speaking\s*\{[^}]*background:\s*var\(--accent-soft\)[^}]*border-color:\s*var\(--accent-border\)[^}]*color:\s*var\(--text-primary\)/s
    );
    assert.match(
      styleText,
      /\.curator-ask-btn\s*\{[^}]*border:\s*1px\s+solid\s+var\(--accent-border\)[^}]*background:\s*var\(--accent-soft\)[^}]*color:\s*var\(--text-primary\)/s
    );
    for (const cls of [
      "curator-listen-btn",
      "curator-drawer-close",
      "curator-concept-jump",
      "curator-neighbor-link",
      "curator-ask-btn",
      "curator-file-chip",
      "symbol-chip",
      "recent-change-row"
    ]) {
      assert.match(
        styleText,
        new RegExp(`\\.${cls}:focus-visible\\s*\\{[^}]*outline:\\s*2px\\s+solid\\s+var\\(--accent\\)`, "s"),
        `.${cls}:focus-visible must use var(--accent)`
      );
    }
  });

  it("keeps Story 15.4 CSS, pure JS builders, and rendered drawer HTML free of hardcoded color literals", () => {
    const marker = "/* STORY 15.4 — curator-drawer (DESIGN.md) */";
    const blockStart = styleText.indexOf(marker);
    assert.ok(blockStart !== -1, "Story 15.4 CSS block marker must exist");
    const curatorCss = styleText.slice(blockStart);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(curatorCss), false, "Story 15.4 CSS must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(curatorCss), false, "Story 15.4 CSS must not hardcode rgb/rgba colors");

    const extracted = [];
    for (const fnName of [
      "escapeHtml",
      "formatFileLineRef",
      "buildFileLineLinkHtml",
      "normalizeCuratorTriggerTarget",
      "buildCuratorSpokenText",
      "buildExplainHandoffPayload",
      "buildCuratorLocalFallbackStory",
      "buildCuratorDrawerBodyHtml"
    ]) {
      const fnSrc = extractFunctionSource(scriptText, fnName);
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(fnSrc), false, `${fnName} must not hardcode hex colors`);
      assert.equal(/rgba?\(/.test(fnSrc), false, `${fnName} must not hardcode rgb/rgba colors`);
      extracted.push(fnSrc);
    }

    const ctx = vm.createContext({});
    vm.runInContext(
      [
        "const EXPLAIN_HANDOFF_SCHEMA_VERSION = 1;",
        ...extracted
      ].join("\n"),
      ctx
    );

    const sampleStory = ctx.buildCuratorLocalFallbackStory(
      { kind: "file", filePath: "src/backoff.mjs", symbol: "computeDelay", anchorRef: "src/backoff.mjs:1" },
      {
        studyGuide: {
          cards: [
            {
              id: "concept-retry-backoff",
              title: "Retry With Backoff",
              category: "Resilience",
              anchors: [{ filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1" }]
            }
          ]
        },
        changeInspector: {
          notches: {
            concreteFlow: {
              nodes: [
                { id: "n1", label: "backoff.mjs", filePath: "src/backoff.mjs" },
                { id: "n2", label: "retryQueue.mjs", filePath: "src/retryQueue.mjs" }
              ],
              edges: [{ id: "e1", from: "n2", to: "n1" }]
            }
          }
        }
      }
    );
    const rendered = ctx.buildCuratorDrawerBodyHtml(sampleStory);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(rendered), false, "rendered drawer HTML must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(rendered), false, "rendered drawer HTML must not hardcode rgb/rgba colors");
  });

  it("satisfies WCAG AA contrast floors for curator-drawer beats, concept jump pills, triggers, and focus rings in both themes", () => {
    for (const [label, palette] of [
      ["Dark HUD", darkVars],
      ["Field Desk Light", lightVars]
    ]) {
      const beatProse = contrastRatio(palette["--text-primary"], palette["--bg-card"]);
      assert.ok(beatProse >= 4.5, `${label} beat prose on bg-card ${beatProse.toFixed(2)} < 4.5`);

      const statusText = contrastRatio(palette["--text-secondary"], palette["--bg-card"]);
      assert.ok(statusText >= 4.5, `${label} status text on bg-card ${statusText.toFixed(2)} < 4.5`);

      const jumpBg = compositeRgba(palette["--guide-soft"], palette["--bg-card"]);
      const jumpText = contrastRatio(palette["--text-primary"], jumpBg);
      assert.ok(jumpText >= 4.5, `${label} concept jump on --guide-soft ${jumpText.toFixed(2)} < 4.5`);

      const askBg = compositeRgba(palette["--accent-soft"], palette["--bg-card"]);
      const askText = contrastRatio(palette["--text-primary"], askBg);
      assert.ok(askText >= 4.5, `${label} ask/listen text on --accent-soft ${askText.toFixed(2)} < 4.5`);

      const chipText = contrastRatio(palette["--text-primary"], palette["--bg-elevated"]);
      assert.ok(chipText >= 4.5, `${label} chip text on bg-elevated ${chipText.toFixed(2)} < 4.5`);

      const focusVsCard = contrastRatio(palette["--accent"], palette["--bg-card"]);
      assert.ok(focusVsCard >= 3.0, `${label} focus ring vs bg-card ${focusVsCard.toFixed(2)} < 3.0`);

      const focusVsElevated = contrastRatio(palette["--accent"], palette["--bg-elevated"]);
      assert.ok(focusVsElevated >= 3.0, `${label} focus ring vs bg-elevated ${focusVsElevated.toFixed(2)} < 3.0`);
    }
  });

  it("preserves open #curatorDrawer and rendered beats across Dark HUD and Field Desk Light host toggles", async () => {
    for (const theme of ["dark", "light"]) {
      const harness = createPanelTestHarness({ initTheme: theme });
      await harness.flush();

      harness.pushState({
        changeInspector: {
          schemaVersion: 1,
          mode: "working-tree",
          badge: { kind: "working-tree", label: "Working tree · 1 file" },
          freshness: buildFreshnessStatusFixture({ status: "live", stale: false }),
          defaultSelection: { filePath: "src/backoff.mjs", nodeId: "n1" },
          notches: {
            plainWhy: {
              label: "Plain Why",
              headline: "1 file changed",
              bullets: [
                {
                  id: "b1",
                  kind: "change",
                  label: "backoff.mjs",
                  text: "src/backoff.mjs updates computeDelay (+2 lines).",
                  anchor: { filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1", symbol: "computeDelay" },
                  relatedFiles: ["src/backoff.mjs"],
                  relatedNodeIds: ["n1"]
                }
              ]
            },
            concreteFlow: {
              label: "Concrete Flow",
              nodes: [
                {
                  id: "n1",
                  index: 1,
                  label: "backoff.mjs",
                  sublabel: "src",
                  filePath: "src/backoff.mjs",
                  symbol: "computeDelay",
                  anchor: { filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1" }
                }
              ],
              edges: []
            },
            exactCode: { label: "Exact Code", files: [] }
          }
        }
      });

      harness.elements.get("actionExplainChanges").dispatchEvent({ type: "click" });
      harness.elements.get("inspectorBulletGuide0").dispatchEvent({ type: "click" });

      const drawer = harness.elements.get("curatorDrawer");
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.equal(drawer.style.display, "flex");
      assert.match(harness.elements.get("curatorDrawerBody").innerHTML, /data-beat-id="whyItExists"/);

      const flipped = theme === "dark" ? "light" : "dark";
      harness.notifyHostTheme(flipped);
      assert.equal(harness.documentElement.getAttribute("data-theme"), flipped);
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.equal(drawer.style.display, "flex");
      assert.match(harness.elements.get("curatorDrawerBody").innerHTML, /data-beat-id="connectsTo"/);
    }
  });
});

describe("Story 16.2 — explain-drawer dual-theme token parity", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const darkVars = resolveCssAliases(parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/));
  const lightVars = resolveCssAliases({
    ...darkVars,
    ...parseCssBlockVars(styleText, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
  });

  function parseRgbOrHex(color) {
    const c = String(color || "").trim();
    if (c.startsWith("#")) {
      const hex = c.slice(1);
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1
      ];
    }
    const m = c.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) throw new Error(`Unsupported color: ${c}`);
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }

  function compositeRgba(fgStr, bgStr) {
    const [fr, fg, fb, fa] = parseRgbOrHex(fgStr);
    const [br, bg, bb] = parseRgbOrHex(bgStr);
    const r = Math.round(fr * fa + br * (1 - fa));
    const g = Math.round(fg * fa + bg * (1 - fa));
    const b = Math.round(fb * fa + bb * (1 - fa));
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  }

  it("maps .explain-drawer, badge, scope bar, notices, chips, answer cards, input/send & focus rings to DESIGN.md tokens", () => {
    const assertRuleContains = (selectorRegex, propRegexes, label) => {
      const m = styleText.match(new RegExp(`${selectorRegex}\\s*\\{([^}]*)\\}`, "s"));
      assert.ok(m, `Missing CSS rule for ${label}`);
      for (const re of propRegexes) {
        assert.match(m[1], re, `${label} missing ${re}`);
      }
    };

    assertRuleContains(
      "\\.explain-drawer",
      [
        /background:\s*var\(--bg-surface\)/,
        /border:\s*1px\s+solid\s+var\(--border-strong\)/,
        /border-radius:\s*var\(--rounded-md\)/,
        /padding:\s*var\(--card-padding\)/,
        /box-shadow:\s*var\(--shadow-pop\)/,
        /color:\s*var\(--text-primary\)/,
        /font-size:\s*12\.5px/,
        /line-height:\s*1\.5/,
        /overflow-wrap:\s*anywhere/
      ],
      ".explain-drawer"
    );
    assertRuleContains(
      "\\.explain-private-badge",
      [
        /background:\s*var\(--fresh-soft\)/,
        /border:\s*1px\s+solid\s+var\(--fresh-stroke\)/,
        /color:\s*var\(--text-primary\)/,
        /border-radius:\s*var\(--rounded-full\)/
      ],
      ".explain-private-badge"
    );
    assertRuleContains(
      "\\.explain-scope-bar",
      [
        /background:\s*var\(--bg-elevated\)/,
        /border:\s*1px\s+solid\s+var\(--border\)/,
        /border-radius:\s*var\(--rounded-sm\)/
      ],
      ".explain-scope-bar"
    );
    assertRuleContains(
      "\\.explain-notice\\.is-no-key,\\s*\\.explain-notice\\.is-timeout",
      [
        /background:\s*var\(--stale-soft\)/,
        /border:\s*1px\s+solid\s+var\(--stale-stroke\)/,
        /color:\s*var\(--text-primary\)/
      ],
      ".explain-notice.is-no-key/.is-timeout"
    );
    assertRuleContains(
      "\\.explain-notice\\.is-error",
      [
        /background:\s*var\(--risk-soft\)/,
        /border:\s*1px\s+solid\s+var\(--risk-border\)/,
        /color:\s*var\(--text-primary\)/
      ],
      ".explain-notice.is-error"
    );
    assertRuleContains(
      "\\.explain-retry-btn",
      [
        /border-radius:\s*var\(--rounded-sm\)/,
        /background:\s*var\(--accent-soft\)/,
        /border:\s*1px\s+solid\s+var\(--accent-border\)/,
        /color:\s*var\(--text-primary\)/
      ],
      ".explain-retry-btn"
    );
    assertRuleContains(
      "\\.explain-starter-chip",
      [
        /border-radius:\s*var\(--rounded-full\)/,
        /background:\s*var\(--bg-elevated\)/,
        /border:\s*1px\s+solid\s+var\(--border-strong\)/,
        /color:\s*var\(--text-primary\)/
      ],
      ".explain-starter-chip"
    );
    assertRuleContains(
      "\\.explain-answer-card",
      [
        /background:\s*var\(--bg-card\)/,
        /border:\s*1px\s+solid\s+var\(--border\)/,
        /border-radius:\s*var\(--rounded-md\)/,
        /color:\s*var\(--text-primary\)/
      ],
      ".explain-answer-card"
    );
    assertRuleContains(
      "\\.explain-input",
      [
        /border-radius:\s*var\(--rounded-sm\)/,
        /background:\s*var\(--bg-elevated\)/,
        /border:\s*1px\s+solid\s+var\(--border-strong\)/,
        /color:\s*var\(--text-primary\)/
      ],
      ".explain-input"
    );
    assertRuleContains(
      "\\.explain-send-btn",
      [
        /border-radius:\s*var\(--rounded-sm\)/,
        /background:\s*var\(--accent\)/,
        /border:\s*1px\s+solid\s+var\(--accent\)/,
        /color:\s*var\(--text-on-accent\)/
      ],
      ".explain-send-btn"
    );
    for (const cls of [
      "explain-drawer-close",
      "explain-retry-btn",
      "explain-starter-chip",
      "explain-input",
      "explain-send-btn"
    ]) {
      assert.match(
        styleText,
        new RegExp(`\\.${cls}:focus-visible\\s*\\{[^}]*outline:\\s*2px\\s+solid\\s+var\\(--accent\\)`, "s"),
        `.${cls}:focus-visible must use var(--accent)`
      );
    }
  });

  it("keeps Story 16.2 CSS, pure JS builders, and rendered scope/answer HTML free of hardcoded color literals", () => {
    const marker = "/* STORY 16.2 — explain-drawer (DESIGN.md) */";
    const blockStart = styleText.indexOf(marker);
    assert.ok(blockStart !== -1, "Story 16.2 CSS block marker must exist");
    const explainCss = styleText.slice(blockStart);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(explainCss), false, "Story 16.2 CSS must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(explainCss), false, "Story 16.2 CSS must not hardcode rgb/rgba colors");

    const fnNames = [
      "escapeHtml",
      "formatFileLineRef",
      "buildFileLineLinkHtml",
      "createExplainDrawerState",
      "normalizeExplainDrawerScope",
      "buildExplainScopeRpcPayload",
      "mergeExplainResultScope",
      "buildExplainLocalFacts",
      "reduceExplainDrawerState",
      "buildExplainScopePillHtml",
      "buildExplainDrawerAnswersHtml"
    ];
    const extracted = [];
    for (const fnName of fnNames) {
      const fnSrc = extractFunctionSource(scriptText, fnName);
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(fnSrc), false, `${fnName} must not hardcode hex colors`);
      assert.equal(/rgba?\(/.test(fnSrc), false, `${fnName} must not hardcode rgb/rgba colors`);
      extracted.push(fnSrc);
    }

    const ctx = vm.createContext({});
    vm.runInContext(
      [
        'const EXPLAIN_DRAWER_NO_KEY_NOTICE = "No AI model key is configured — showing local facts from your files.";',
        'const EXPLAIN_DRAWER_TIMEOUT_NOTICE = "Answer timed out after 15 seconds — showing local facts from your files. Your question is kept below so you can retry.";',
        'const EXPLAIN_DRAWER_ERROR_NOTICE = "Could not reach a model answer right now — showing local facts from your files. Your question is kept below so you can retry.";',
        'const EXPLAIN_DRAWER_EMPTY_QUESTION_HINT = "Type a question or pick a starter prompt.";',
        "const EXPLAIN_DRAWER_MAX_TURNS = 15;",
        "const EXPLAIN_DRAWER_MAX_QUOTE_DISPLAY_CHARS = 180;",
        ...extracted
      ].join("\n"),
      ctx
    );

    const scope = ctx.normalizeExplainDrawerScope({
      scopeKind: "ai-reply",
      title: "Recent AI reply",
      quote: "Use timingSafeEqual in src/auth.mjs:29.",
      anchorRef: "src/auth.mjs:29",
      filePath: "src/auth.mjs"
    });
    const scopeHtml = ctx.buildExplainScopePillHtml(scope);
    const answersHtml = ctx.buildExplainDrawerAnswersHtml(
      ctx.createExplainDrawerState({
        open: true,
        phase: "answer",
        scope,
        turns: [
          {
            id: "t1",
            question: "Why is this needed?",
            text: "Avoids timing leaks.",
            factsSummary: "Anchored at src/auth.mjs:29.",
            anchors: [{ filePath: "src/auth.mjs", line: 29, ref: "src/auth.mjs:29" }],
            sourceKind: "ai"
          }
        ]
      })
    );
    for (const htmlChunk of [scopeHtml, answersHtml]) {
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(htmlChunk), false, "rendered explain HTML must not hardcode hex colors");
      assert.equal(/rgba?\(/.test(htmlChunk), false, "rendered explain HTML must not hardcode rgb/rgba colors");
    }
  });

  it("satisfies WCAG AA contrast floors across explain-drawer surfaces, badges, notices, send button & focus rings in both themes", () => {
    for (const [label, palette] of [
      ["Dark HUD", darkVars],
      ["Field Desk Light", lightVars]
    ]) {
      const cardText = contrastRatio(palette["--text-primary"], palette["--bg-card"]);
      assert.ok(cardText >= 4.5, `${label} answer card text on bg-card ${cardText.toFixed(2)} < 4.5`);

      const secondaryText = contrastRatio(palette["--text-secondary"], palette["--bg-card"]);
      assert.ok(secondaryText >= 4.5, `${label} question text on bg-card ${secondaryText.toFixed(2)} < 4.5`);

      const inputText = contrastRatio(palette["--text-primary"], palette["--bg-elevated"]);
      assert.ok(inputText >= 4.5, `${label} input/chip text on bg-elevated ${inputText.toFixed(2)} < 4.5`);

      const sendRatio = contrastRatio(palette["--text-on-accent"], palette["--accent"]);
      assert.ok(sendRatio >= 4.5, `${label} Send button text-on-accent on accent ${sendRatio.toFixed(2)} < 4.5`);

      const badgeBg = compositeRgba(palette["--fresh-soft"], palette["--bg-surface"]);
      const badgeRatio = contrastRatio(palette["--text-primary"], badgeBg);
      assert.ok(badgeRatio >= 4.5, `${label} private badge on fresh-soft ${badgeRatio.toFixed(2)} < 4.5`);

      const staleBg = compositeRgba(palette["--stale-soft"], palette["--bg-surface"]);
      const staleRatio = contrastRatio(palette["--text-primary"], staleBg);
      assert.ok(staleRatio >= 4.5, `${label} no-key/timeout notice on stale-soft ${staleRatio.toFixed(2)} < 4.5`);

      const riskBg = compositeRgba(palette["--risk-soft"], palette["--bg-surface"]);
      const riskRatio = contrastRatio(palette["--text-primary"], riskBg);
      assert.ok(riskRatio >= 4.5, `${label} error notice on risk-soft ${riskRatio.toFixed(2)} < 4.5`);

      const retryBg = compositeRgba(palette["--accent-soft"], palette["--bg-surface"]);
      const retryRatio = contrastRatio(palette["--text-primary"], retryBg);
      assert.ok(retryRatio >= 4.5, `${label} retry button on accent-soft ${retryRatio.toFixed(2)} < 4.5`);

      for (const [bgName, bgVal] of [
        ["bg-surface", palette["--bg-surface"]],
        ["bg-card", palette["--bg-card"]],
        ["bg-elevated", palette["--bg-elevated"]]
      ]) {
        const ringRatio = contrastRatio(palette["--accent"], bgVal);
        assert.ok(ringRatio >= 3.0, `${label} focus ring vs ${bgName} ${ringRatio.toFixed(2)} < 3.0`);
      }
    }
  });

  it("preserves open #explainDrawer, rendered answers, notice & draft question across live Dark <-> Light host toggles", async () => {
    for (const startTheme of ["dark", "light"]) {
      const harness = createPanelTestHarness({ initTheme: startTheme });
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 15));

      harness.pushState({
        changeInspector: {
          schemaVersion: 1,
          mode: "working-tree",
          badge: { kind: "working-tree", label: "Working tree · 1 file" },
          freshness: buildFreshnessStatusFixture({ status: "live", stale: false }),
          defaultSelection: { filePath: "src/backoff.mjs", nodeId: "n1" },
          notches: {
            plainWhy: {
              label: "Plain Why",
              headline: "1 file changed",
              bullets: [
                {
                  id: "b1",
                  kind: "change",
                  label: "backoff.mjs",
                  text: "src/backoff.mjs updates computeDelay.",
                  anchor: { filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1", symbol: "computeDelay" },
                  relatedFiles: ["src/backoff.mjs"]
                }
              ]
            },
            concreteFlow: { label: "Concrete Flow", nodes: [], edges: [] },
            exactCode: { label: "Exact Code", files: [] }
          }
        }
      });

      harness.elements.get("actionExplainThis").dispatchEvent({ type: "click" });
      harness.elements.get("explainStarterWhy").dispatchEvent({ type: "click" });
      await new Promise((r) => setTimeout(r, 15));

      const input = harness.elements.get("explainQuestionInput");
      input.value = "Keep my question across themes";
      input.dispatchEvent({ type: "input" });

      const drawer = harness.elements.get("explainDrawer");
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.equal(drawer.style.display, "flex");
      assert.match(harness.elements.get("explainDrawerAnswers").innerHTML, /computeDelay caps retry growth across calls\./);

      const flipped = startTheme === "dark" ? "light" : "dark";
      harness.notifyHostTheme(flipped);
      assert.equal(harness.documentElement.getAttribute("data-theme"), flipped);
      assert.equal(drawer.getAttribute("data-drawer-open"), "true");
      assert.equal(drawer.style.display, "flex");
      assert.match(harness.elements.get("explainDrawerAnswers").innerHTML, /computeDelay caps retry growth across calls\./);
      assert.equal(
        harness.elements.get("explainDrawerNoticeText").textContent,
        "No AI model key is configured — showing local facts from your files."
      );
      assert.equal(input.value, "Keep my question across themes");
    }
  });
});

describe("Story 16.3 — Zero-memorization triggers & saved history dual-theme parity", () => {
  const styleText = extractStyleContent(PANEL_HTML);
  const scriptText = extractInlineScript(PANEL_HTML);
  const darkVars = resolveCssAliases(parseCssBlockVars(styleText, /:root\s*\{([\s\S]*?)\}/));
  const lightVars = resolveCssAliases({
    ...darkVars,
    ...parseCssBlockVars(styleText, /body\.theme-light,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\}/)
  });

  function parseRgbOrHex(color) {
    const c = String(color || "").trim();
    if (c.startsWith("#")) {
      const hex = c.slice(1);
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1
      ];
    }
    const m = c.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) throw new Error(`Unsupported color: ${c}`);
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }

  function compositeRgba(fgStr, bgStr) {
    const [fr, fg, fb, fa] = parseRgbOrHex(fgStr);
    const [br, bg, bb] = parseRgbOrHex(bgStr);
    const r = Math.round(fr * fa + br * (1 - fa));
    const g = Math.round(fg * fa + bg * (1 - fa));
    const b = Math.round(fb * fa + bb * (1 - fa));
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  }

  it("keeps Story 16.3 CSS selectors, focus rings, reduced-motion, and buildExplainSavedHistoryHtml free of hardcoded colors and WCAG AA compliant", () => {
    const marker = "/* STORY 16.3 — Zero-memorization entry points & bounded history */";
    const blockStart = styleText.indexOf(marker);
    assert.ok(blockStart !== -1, "Story 16.3 CSS block marker must exist");
    const blockCss = styleText.slice(blockStart);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(blockCss), false, "Story 16.3 CSS must not hardcode hex colors");
    assert.equal(/rgba?\(/.test(blockCss), false, "Story 16.3 CSS must not hardcode rgb/rgba colors");

    for (const cls of [
      "explain-reply-trigger",
      "explain-trigger-chip",
      "explain-node-btn",
      "explain-history-toggle"
    ]) {
      assert.match(
        blockCss,
        new RegExp(`\\.${cls}:focus-visible\\s*\\{[^}]*outline:\\s*2px\\s+solid\\s+var\\(--accent\\)`, "s"),
        `.${cls}:focus-visible must use var(--accent)`
      );
    }

    const reducedText = [
      ...styleText.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\s*\}/g)
    ]
      .map((m) => m[1])
      .join("\n");
    for (const cls of [
      ".explain-reply-trigger",
      ".explain-trigger-chip",
      ".explain-history-toggle",
      ".explain-history-card"
    ]) {
      assert.ok(reducedText.includes(cls), `${cls} must be included in prefers-reduced-motion`);
    }

    const fnSrc = extractFunctionSource(scriptText, "buildExplainSavedHistoryHtml");
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(fnSrc), false);
    assert.equal(/rgba?\(/.test(fnSrc), false);

    const ctx = vm.createContext({});
    vm.runInContext(
      [
        "const EXPLAIN_DRAWER_MAX_TURNS = 15;",
        "const EXPLAIN_DRAWER_MAX_QUOTE_DISPLAY_CHARS = 180;",
        extractFunctionSource(scriptText, "escapeHtml"),
        extractFunctionSource(scriptText, "formatFileLineRef"),
        extractFunctionSource(scriptText, "buildFileLineLinkHtml"),
        extractFunctionSource(scriptText, "createExplainDrawerState"),
        fnSrc
      ].join("\n"),
      ctx
    );
    const html = ctx.buildExplainSavedHistoryHtml(
      ctx.createExplainDrawerState({
        open: true,
        historyOpen: true,
        savedHistory: [
          {
            id: "sc-1",
            question: "Why?",
            answer: "Because.",
            anchors: [{ filePath: "src/backoff.mjs", line: 1, ref: "src/backoff.mjs:1" }],
            scope: { scopeKind: "ai-reply", quote: "Look at src/backoff.mjs:1." }
          }
        ]
      })
    );
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(html), false);
    assert.equal(/rgba?\(/.test(html), false);

    for (const [label, palette] of [
      ["Dark HUD", darkVars],
      ["Field Desk Light", lightVars]
    ]) {
      const chipBg = compositeRgba(palette["--accent-soft"], palette["--bg-surface"]);
      const chipRatio = contrastRatio(palette["--text-primary"], chipBg);
      assert.ok(chipRatio >= 4.5, `${label} explain-trigger-chip text ${chipRatio.toFixed(2)} < 4.5`);
      const histText = contrastRatio(palette["--text-primary"], palette["--bg-card"]);
      assert.ok(histText >= 4.5, `${label} explain-history-card text ${histText.toFixed(2)} < 4.5`);
    }
  });
});



