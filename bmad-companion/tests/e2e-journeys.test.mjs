import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import vm from "node:vm";

import {
  containsBmadJargon,
  openWorkspaceArtifactExternally,
  prepareNewSession,
  scanBmadWorkspace
} from "../scripts/bmad-engine.mjs";
import {
  PANEL_HTML_PATH,
  REPO_ROOT,
  assertSingleJsonObjectStdout,
  assertStrictJsonRpcStdout,
  createTempWorkspaceTracker,
  extractInlineScript,
  readJsonFile,
  runHookRunner,
  runMcpServer
} from "./helpers.mjs";

const workspaces = createTempWorkspaceTracker(afterEach);

const PANEL_HTML = readFileSync(PANEL_HTML_PATH, "utf8");
const CONTEXTUAL_PROMPT_RE = /^\/bmad-[a-z0-9-]+\s+".+"$/;

const E2E_HOST_MODELS = [
  {
    id: "new-provider/claude-opus-5-5-high",
    modelId: "claude-opus-5-5-high",
    providerId: "new-provider",
    providerLabel: "New Provider",
    current: true
  },
  {
    id: "new-provider/claude-sonnet-5-5-high",
    modelId: "claude-sonnet-5-5-high",
    providerId: "new-provider",
    providerLabel: "New Provider"
  },
  {
    id: "new-provider/gemini-4-argon-high",
    modelId: "gemini-4-argon-high",
    providerId: "new-provider",
    providerLabel: "New Provider"
  },
  {
    id: "new-provider/gemini-4-hydrogen-xhigh",
    modelId: "gemini-4-hydrogen-xhigh",
    providerId: "new-provider",
    providerLabel: "New Provider"
  }
];

function toolCall(id, name, args = {}) {
  return {
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name, arguments: args }
  };
}

function assertContextualRecommendations(recommendations, availableModels) {
  assert.ok(Array.isArray(recommendations) && recommendations.length > 0, "expected non-empty recommendations");
  const knownIds = new Set(availableModels.map((m) => m.id));
  for (const rec of recommendations) {
    assert.match(rec.fullCommand, CONTEXTUAL_PROMPT_RE, `SM-1: invalid contextual command ${rec.fullCommand}`);
    assert.ok(rec.recommendedModel, `SM-1: missing recommendedModel on ${rec.id}`);
    assert.match(rec.recommendedModel.modelId, /^[^/]+\/.+$/, "SM-1: modelId must be providerId/modelId");
    assert.ok(knownIds.has(rec.recommendedModel.modelId), `SM-1: ${rec.recommendedModel.modelId} must be available`);
  }
}

function parseAttributes(rawAttrs = "") {
  const map = new Map();
  for (const m of rawAttrs.matchAll(/([a-zA-Z0-9-]+)="([^"]*)"/g)) {
    map.set(m[1], m[2]);
  }
  return map;
}

/**
 * Zero-eval DOM harness for assets/panel.html wired to real MCP stdio tool calls
 * (bmad_get_state, bmad_queue_manage, bmad_inspect_artifact, bmad_reconcile_trackers)
 * and an injectable prepareNewSession bridge for clean-session launch tests.
 */
function createLivePanelHarness({ workspaceRoot, onPrepareNewSession }) {
  const elements = new Map();
  const windowListeners = new Map();
  const documentListeners = new Map();
  const outboundMessages = [];
  const intervalCallbacks = [];
  const scheduledTimers = [];
  const pendingStateResolvers = [];

  let nextTimerId = 1;
  let activeElement = null;
  let isHidden = false;
  let visibilityState = "visible";
  let autoRespondGetState = true;
  let lastMcpState = null;

  const VOID_TAGS = new Set([
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"
  ]);

  function unescapeAttr(v) {
    return String(v || "").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }

  function decodeHtmlEntities(s) {
    return String(s || "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&");
  }

  function splitSelectorList(sel) {
    const parts = [];
    let cur = "";
    let bracketDepth = 0;
    let quoteChar = "";
    for (let i = 0; i < sel.length; i++) {
      const ch = sel[i];
      if (quoteChar) {
        cur += ch;
        if (ch === quoteChar && sel[i - 1] !== "\\") quoteChar = "";
        continue;
      }
      if (ch === '"' || ch === "'") {
        quoteChar = ch;
        cur += ch;
        continue;
      }
      if (ch === "[") bracketDepth++;
      else if (ch === "]" && bracketDepth > 0) bracketDepth--;
      else if (ch === "," && bracketDepth === 0) {
        if (cur.trim()) parts.push(cur.trim());
        cur = "";
        continue;
      }
      cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  }

  function matchesSingleSelector(node, rawSel) {
    if (!node || !rawSel) return false;
    let sel = rawSel.trim();
    if (!sel) return false;

    const notClauses = [];
    sel = sel.replace(/:not\(([^)]+)\)/g, (_, inner) => {
      notClauses.push(inner.trim());
      return "";
    });
    for (const nc of notClauses) {
      if (matchesSingleSelector(node, nc)) return false;
    }

    let rest = sel.trim();
    const tagMatch = rest.match(/^([a-z0-9-]+)/i);
    if (tagMatch) {
      if (node.tagName !== tagMatch[1].toUpperCase()) return false;
      rest = rest.slice(tagMatch[1].length);
    }

    while (rest.length > 0) {
      if (rest[0] === "#") {
        const m = rest.match(/^#([a-z0-9_-]+)/i);
        if (!m || node.id !== m[1]) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === ".") {
        const m = rest.match(/^\.([a-z0-9_-]+)/i);
        if (!m || !node.classList?.contains(m[1])) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === "[") {
        const eqMatch =
          rest.match(/^\[([a-z0-9_-]+)="((?:\\.|[^"\\])*)"\]/i) ||
          rest.match(/^\[([a-z0-9_-]+)='((?:\\.|[^'\\])*)'\]/i);
        if (eqMatch) {
          const expected = unescapeAttr(eqMatch[2]);
          if (node.getAttribute?.(eqMatch[1]) !== expected) return false;
          rest = rest.slice(eqMatch[0].length);
          continue;
        }
        const bareEqMatch = rest.match(/^\[([a-z0-9_-]+)=([^\]]+)\]/i);
        if (bareEqMatch) {
          if (node.getAttribute?.(bareEqMatch[1]) !== bareEqMatch[2].trim()) return false;
          rest = rest.slice(bareEqMatch[0].length);
          continue;
        }
        const presMatch = rest.match(/^\[([a-z0-9_-]+)\]/i);
        if (presMatch) {
          const attrName = presMatch[1];
          if (attrName === "disabled") {
            if (!node.disabled && !node.hasAttribute?.("disabled")) return false;
          } else if (!node.hasAttribute?.(attrName)) {
            return false;
          }
          rest = rest.slice(presMatch[0].length);
          continue;
        }
        return false;
      } else {
        return false;
      }
    }
    return true;
  }

  function matchesSelector(node, sel) {
    if (!node || !sel || typeof sel !== "string") return false;
    return splitSelectorList(sel).some((part) => matchesSingleSelector(node, part));
  }

  function classSetFor(target) {
    return (target.getAttribute("class") || "").split(/\s+/).filter(Boolean);
  }

  function classSetClear(target, attrStr) {
    if (/\bclass="/i.test(attrStr)) {
      for (const cls of [...classSetFor(target)]) {
        target.classList.remove(cls);
      }
    }
  }

  function makeElement(id, tagName = "div") {
    const existing = id ? elements.get(id) : null;
    if (existing) {
      if (tagName !== "div" && existing.tagName === "DIV") {
        existing.tagName = tagName.toUpperCase();
      }
      return existing;
    }

    const listeners = new Map();
    const classSet = new Set();
    const attributes = new Map();
    let innerHtmlVal = "";
    let textContentVal = "";
    let valVal = "";
    let innerHtmlSetCount = 0;

    const el = {
      id,
      tagName: tagName.toUpperCase(),
      isConnected: true,
      disabled: false,
      checked: false,
      parentElement: null,
      _children: [],
      style: { width: "", display: "" },
      listeners,
      attributes,
      classList: {
        add(...cls) {
          cls.forEach((c) => classSet.add(c));
        },
        remove(...cls) {
          cls.forEach((c) => classSet.delete(c));
        },
        contains(c) {
          return classSet.has(c);
        },
        toggle(c, force) {
          if (force !== undefined) {
            if (force) classSet.add(c);
            else classSet.delete(c);
            return force;
          }
          if (classSet.has(c)) {
            classSet.delete(c);
            return false;
          }
          classSet.add(c);
          return true;
        }
      },
      setAttribute(k, v) {
        attributes.set(k, String(v));
        if (k === "disabled") el.disabled = true;
      },
      getAttribute(k) {
        return attributes.has(k) ? attributes.get(k) : null;
      },
      hasAttribute(k) {
        return attributes.has(k);
      },
      removeAttribute(k) {
        attributes.delete(k);
        if (k === "disabled") el.disabled = false;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = listeners.get(type);
        if (arr) {
          const idx = arr.indexOf(fn);
          if (idx !== -1) arr.splice(idx, 1);
        }
      },
      dispatchEvent(evt) {
        evt.target = evt.target || el;
        let stopped = false;
        if (typeof evt.stopPropagation !== "function") {
          evt.stopPropagation = () => {
            stopped = true;
          };
        } else {
          const origStop = evt.stopPropagation;
          evt.stopPropagation = () => {
            stopped = true;
            origStop();
          };
        }
        let cur = el;
        while (cur) {
          evt.currentTarget = cur;
          for (const fn of [...(cur.listeners.get(evt.type) || [])]) fn(evt);
          if (!evt.bubbles || stopped) break;
          cur = cur.parentElement;
        }
        if (evt.type === "input" || evt.type === "change" || evt.type === "pointerdown" || evt.type === "keydown") {
          dispatchDocumentEvent(evt);
        }
        return !evt.defaultPrevented;
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (matchesSelector(cur, sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      focus() {
        activeElement = el;
        el.dispatchEvent({ type: "focus", target: el });
      },
      blur() {
        if (activeElement === el) {
          activeElement = null;
        }
        dispatchDocumentEvent({ type: "focusout", target: el });
      },
      appendChild(child) {
        if (child) {
          child.parentElement = el;
          el._children.push(child);
        }
        return child;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (node) => {
          for (const child of node._children || []) {
            if (matchesSelector(child, sel)) out.push(child);
            walk(child);
          }
        };
        walk(el);
        return out;
      },
      querySelector(sel) {
        const list = el.querySelectorAll(sel);
        return list.length ? list[0] : null;
      }
    };

    Object.defineProperty(el, "value", {
      get() {
        return valVal;
      },
      set(v) {
        valVal = String(v ?? "");
      }
    });

    Object.defineProperty(el, "innerHtmlSetCount", {
      get() {
        return innerHtmlSetCount;
      },
      set(v) {
        innerHtmlSetCount = v;
      }
    });

    Object.defineProperty(el, "innerHTML", {
      get() {
        return innerHtmlVal;
      },
      set(v) {
        innerHtmlVal = String(v ?? "");
        innerHtmlSetCount++;

        const detachTree = (node) => {
          for (const c of node._children || []) {
            c.isConnected = false;
            c.parentElement = null;
            if (c.id && elements.get(c.id) === c) {
              elements.delete(c.id);
            }
            detachTree(c);
          }
          node._children = [];
        };
        detachTree(el);

        if (el._renderedTriggerKeys) {
          for (const oldKey of el._renderedTriggerKeys) {
            const prevTrig = elements.get(oldKey);
            if (prevTrig && !prevTrig.id) prevTrig.isConnected = false;
            elements.delete(oldKey);
          }
        }
        el._renderedTriggerKeys = [];

        const stack = [el];
        const cleanMarkup = innerHtmlVal.replace(/<!--[\s\S]*?-->/g, "");
        for (const tagMatch of cleanMarkup.matchAll(/<(\/?)([a-z0-9-]+)([^>]*)>/gi)) {
          const isClosing = tagMatch[1] === "/";
          const tagNameRaw = tagMatch[2];
          const tagUpper = tagNameRaw.toUpperCase();
          const attrStr = tagMatch[3] || "";

          if (isClosing) {
            for (let i = stack.length - 1; i >= 1; i--) {
              if (stack[i].tagName === tagUpper) {
                stack.length = i;
                break;
              }
            }
            continue;
          }

          const idMatch = attrStr.match(/\bid="([^"]+)"/i);
          const nodeId = idMatch ? idMatch[1] : "";
          const childEl = makeElement(nodeId, tagNameRaw);
          childEl.tagName = tagUpper;
          childEl.isConnected = true;
          childEl._children = [];

          if (nodeId) {
            classSetClear(childEl, attrStr);
          }
          const bareAttrs = attrStr.replace(/([a-z0-9-]+)\s*=\s*(?:"[^"]*"|'[^']*')/gi, " ");
          childEl.disabled =
            /\bdisabled\b/i.test(bareAttrs) ||
            /\bdisabled\s*=\s*(?:"(?:disabled|true|)"|'(?:disabled|true|)')/i.test(attrStr);
          childEl.checked =
            /\bchecked\b/i.test(bareAttrs) ||
            /\bchecked\s*=\s*(?:"(?:checked|true|)"|'(?:checked|true|)')/i.test(attrStr);

          for (const attr of attrStr.matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) {
            const attrName = attr[1];
            const attrVal = decodeHtmlEntities(attr[2]);
            childEl.setAttribute(attrName, attrVal);
            if (attrName === "class") {
              attrVal.split(/\s+/).filter(Boolean).forEach((c) => childEl.classList.add(c));
            }
            if (attrName === "style") {
              const dispMatch = attrVal.match(/(?:^|;)\s*display\s*:\s*([^;]+)/i);
              if (dispMatch) childEl.style.display = dispMatch[1].trim();
            }
          }

          const parent = stack[stack.length - 1];
          childEl.parentElement = parent;
          parent._children.push(childEl);

          const trigVal = childEl.getAttribute("data-overlay-trigger");
          if (trigVal !== null) {
            const trigKey = `trigger:${trigVal}`;
            elements.set(trigKey, childEl);
            el._renderedTriggerKeys.push(trigKey);
          }
          const expVal = childEl.getAttribute("data-focus-expand");
          if (expVal !== null) {
            const expKey = `expand:${expVal}`;
            elements.set(expKey, childEl);
            el._renderedTriggerKeys.push(expKey);
          }

          const selfClosing = attrStr.trim().endsWith("/") || VOID_TAGS.has(tagNameRaw.toLowerCase());
          if (!selfClosing) {
            stack.push(childEl);
          }
        }

        for (const textMatch of innerHtmlVal.matchAll(/<([a-z0-9-]+)\s+[^>]*id="([^"]+)"[^>]*>([^<]*)<\/\1>/gi)) {
          const targetEl = elements.get(textMatch[2]);
          if (targetEl && targetEl.tagName !== "TEXTAREA") {
            targetEl.textContent = decodeHtmlEntities(textMatch[3]).trim();
          }
        }
        for (const taMatch of innerHtmlVal.matchAll(/<textarea\s+[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/gi)) {
          const taEl = elements.get(taMatch[1]) || makeElement(taMatch[1], "TEXTAREA");
          taEl.tagName = "TEXTAREA";
          taEl.value = decodeHtmlEntities(taMatch[2]);
        }
        for (const selMatch of innerHtmlVal.matchAll(/<select\s+[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gi)) {
          const selEl = elements.get(selMatch[1]) || makeElement(selMatch[1], "SELECT");
          selEl.tagName = "SELECT";
          const optMatch =
            selMatch[2].match(/<option\s+[^>]*value="([^"]*)"[^>]*selected/i) ||
            selMatch[2].match(/<option\s+[^>]*value="([^"]*)"/i);
          if (optMatch) {
            selEl.value = decodeHtmlEntities(optMatch[1]);
          }
        }
      }
    });

    Object.defineProperty(el, "textContent", {
      get() {
        return textContentVal;
      },
      set(v) {
        textContentVal = String(v ?? "");
      }
    });

    if (id) elements.set(id, el);
    return el;
  }

  const documentElement = makeElement("__html__", "html");
  const body = makeElement("__body__", "body");

  const panelMarkup = PANEL_HTML.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi, "");
  const bodyMatch = panelMarkup.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (bodyMatch) {
    body.innerHTML = bodyMatch[1];
  } else {
    for (const match of panelMarkup.matchAll(/<([a-z0-9-]+)\s+([^>]*id="([^"]+)"[^>]*)>/gi)) {
      const el = elements.get(match[3]) || makeElement(match[3], match[1]);
      for (const [k, val] of parseAttributes(match[2])) {
        el.setAttribute(k, val);
        if (k === "class") {
          val.split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
        }
      }
    }
  }

  function dispatchDocumentEvent(event) {
    for (const fn of documentListeners.get(event.type) || []) {
      fn(event);
    }
  }

  function dispatchWindowMessage(data) {
    for (const fn of windowListeners.get("message") || []) {
      fn({ data, source: sandbox.window.parent, origin: "https://zcode.local" });
    }
  }

  async function callRealMcpTool(toolName, args = {}) {
    const mcpRes = await runMcpServer({
      workspaceRoot,
      requests: [toolCall(1, toolName, args)]
    });
    assertStrictJsonRpcStdout(mcpRes);
    const result = mcpRes.responses[0].result;
    if (toolName === "bmad_get_state" && result?.structuredContent) {
      lastMcpState = result.structuredContent;
    } else if (toolName === "bmad_queue_manage" && result?.structuredContent) {
      lastMcpState = result.structuredContent;
    }
    return result;
  }

  async function fetchRealMcpState() {
    const result = await callRealMcpTool("bmad_get_state", { refresh: true });
    return result.structuredContent;
  }

  const sandbox = {
    console: { warn() {}, error() {}, log() {} },
    setTimeout: (fn, delay = 0) => {
      const id = nextTimerId++;
      scheduledTimers.push({ id, fn, delay });
      return id;
    },
    clearTimeout: (id) => {
      const idx = scheduledTimers.findIndex((t) => t.id === id);
      if (idx !== -1) scheduledTimers.splice(idx, 1);
    },
    setInterval: (fn, delay = 5000) => {
      intervalCallbacks.push({ fn, delay });
      return intervalCallbacks.length;
    },
    clearInterval: () => {},
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: () => {},
    navigator: {
      clipboard: {
        writeText: async () => {}
      }
    },
    document: {
      documentElement,
      body,
      getElementById: (id) => {
        const found = elements.get(id);
        return found && found.isConnected !== false ? found : null;
      },
      createElement: (tag) => makeElement(`elem_${Math.random().toString(36).slice(2)}`, tag),
      querySelectorAll: (sel) => body.querySelectorAll(sel),
      querySelector: (sel) => {
        if (!sel || typeof sel !== "string") return null;
        if (sel.startsWith("#")) {
          const byId = elements.get(sel.slice(1));
          return byId && byId.isConnected !== false ? byId : null;
        }
        const trigMatch = sel.match(/^\[data-overlay-trigger="((?:\\.|[^"\\])*)"\]$/);
        if (trigMatch) {
          const val = unescapeAttr(trigMatch[1]);
          const trig = elements.get(`trigger:${val}`);
          if (trig && trig.isConnected !== false) return trig;
          for (const candidate of elements.values()) {
            if (
              candidate &&
              candidate.isConnected !== false &&
              typeof candidate.getAttribute === "function" &&
              candidate.getAttribute("data-overlay-trigger") === val
            ) {
              return candidate;
            }
          }
        }
        const expMatch = sel.match(/^\[data-focus-expand="((?:\\.|[^"\\])*)"\]$/);
        if (expMatch) {
          const val = unescapeAttr(expMatch[1]);
          const exp = elements.get(`expand:${val}`);
          if (exp && exp.isConnected !== false) return exp;
        }
        return body.querySelector(sel);
      },
      addEventListener: (type, fn) => {
        if (!documentListeners.has(type)) documentListeners.set(type, []);
        documentListeners.get(type).push(fn);
      },
      removeEventListener: (type, fn) => {
        const arr = documentListeners.get(type);
        if (arr) {
          const idx = arr.indexOf(fn);
          if (idx !== -1) arr.splice(idx, 1);
        }
      },
      get activeElement() {
        return activeElement;
      },
      set activeElement(el) {
        activeElement = el;
      },
      get hidden() {
        return isHidden;
      },
      set hidden(val) {
        isHidden = Boolean(val);
      },
      get visibilityState() {
        return visibilityState;
      },
      set visibilityState(val) {
        visibilityState = String(val);
      }
    },
    window: {
      addEventListener: (type, fn) => {
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push(fn);
      },
      removeEventListener: (type, fn) => {
        const arr = windowListeners.get(type);
        if (arr) {
          const idx = arr.indexOf(fn);
          if (idx !== -1) arr.splice(idx, 1);
        }
      },
      dispatchEvent: (event) => {
        for (const fn of windowListeners.get(event.type) || []) fn(event);
        return !event.defaultPrevented;
      },
      parent: {
        postMessage(msg) {
          outboundMessages.push(msg);
          if (msg.method === "ui/initialize" && msg.id !== undefined) {
            queueMicrotask(() => {
              dispatchWindowMessage({
                jsonrpc: "2.0",
                id: msg.id,
                result: { hostContext: { theme: "dark" } }
              });
            });
          } else if (msg.method === "tools/call") {
            const toolName = msg.params?.name;
            if (toolName === "bmad_get_state") {
              if (autoRespondGetState) {
                fetchRealMcpState().then((state) => {
                  dispatchWindowMessage({
                    jsonrpc: "2.0",
                    id: msg.id,
                    result: { structuredContent: state }
                  });
                });
              } else {
                pendingStateResolvers.push(async (overrideState) => {
                  const state = overrideState || (await fetchRealMcpState());
                  dispatchWindowMessage({
                    jsonrpc: "2.0",
                    id: msg.id,
                    result: { structuredContent: state }
                  });
                });
              }
            } else if (toolName === "bmad_prepare_new_session") {
              Promise.resolve(onPrepareNewSession(msg.params?.arguments || {})).then((structuredContent) => {
                dispatchWindowMessage({
                  jsonrpc: "2.0",
                  id: msg.id,
                  result: { structuredContent }
                });
              });
            } else if (
              toolName === "bmad_queue_manage" ||
              toolName === "bmad_inspect_artifact" ||
              toolName === "bmad_reconcile_trackers"
            ) {
              callRealMcpTool(toolName, msg.params?.arguments || {}).then((result) => {
                if (result?.isError) {
                  dispatchWindowMessage({
                    jsonrpc: "2.0",
                    id: msg.id,
                    error: { message: result.content?.[0]?.text || "MCP tool error" }
                  });
                } else {
                  dispatchWindowMessage({
                    jsonrpc: "2.0",
                    id: msg.id,
                    result
                  });
                }
              });
            }
          }
        }
      }
    }
  };

  const scriptContent = extractInlineScript(PANEL_HTML);
  vm.runInContext(scriptContent, vm.createContext(sandbox));

  return {
    elements,
    outboundMessages,
    intervalCallbacks,
    scheduledTimers,
    pendingStateResolvers,
    getActiveElement: () => activeElement,
    getLastMcpState: () => lastMcpState,
    setAutoRespondGetState: (val) => {
      autoRespondGetState = Boolean(val);
    },
    async resolveNextGetState(overrideState) {
      const resolver = pendingStateResolvers.shift();
      assert.ok(resolver, "expected a pending bmad_get_state request");
      await resolver(overrideState);
    },
    dispatchDocumentEvent,
    dispatchWindowMessage,
    flushTimers() {
      const toRun = scheduledTimers.splice(0, scheduledTimers.length);
      toRun.sort((a, b) => a.delay - b.delay);
      for (const t of toRun) t.fn();
    },
    async waitForCondition(predicate, timeoutMs = 4000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (predicate()) return;
        await new Promise((r) => setTimeout(r, 15));
      }
      throw new Error("Timed out waiting for condition in panel harness");
    },
    getTestHooks: () => sandbox.window.__bmadTestHooks
  };
}

function seedAuthEpicWorkspace({ includeExtraBacklogStories = 3 } = {}) {
  const ws = workspaces.seed({
    epicSlug: "epic-auth",
    includeStoryPlans: false,
    includePassingTestReport: false,
    sprintStatus: false
  });

  const entries = [
    [
      "[[entry]]",
      "id = 1",
      'v6_key = "1-1-seed-auth"',
      'title = "Auth Schema Baseline"',
      'status = "done"',
      'description = "Initial auth schema."',
      'verify = "Run node --test tests/"',
      'covers = ["R1"]'
    ].join("\n")
  ];

  const storiesMeta = [
    { id: 2, key: "1-2-session-config", title: "Session Config Setup" },
    { id: 3, key: "1-3-middleware-guard", title: "Middleware Auth Guard" },
    { id: 4, key: "1-4-token-rotation", title: "Critical Token Rotation" }
  ];

  for (let i = 0; i < includeExtraBacklogStories; i++) {
    const s = storiesMeta[i];
    entries.push(
      [
        "[[entry]]",
        `id = ${s.id}`,
        `v6_key = "${s.key}"`,
        `title = "${s.title}"`,
        'status = "backlog"',
        `description = "Implement ${s.title} for epic-auth."`,
        'verify = "Run node --test tests/"',
        'covers = ["R1"]'
      ].join("\n")
    );
  }

  ws.write("_bmad-output/initiative-demo/tickets/epic-auth/tickets/tickets.toml", entries.join("\n\n") + "\n");
  ws.write(
    "_bmad-output/initiative-demo/tickets/tickets.toml",
    [
      "[[epic]]",
      "id = 1",
      'slug = "epic-auth"',
      'title = "Authentication & Security"',
      'covers = ["R1"]'
    ].join("\n") + "\n"
  );
  ws.write(
    "_bmad-output/initiative-demo/tickets/epic-auth/epic-auth.md",
    "---\ntype: epic\ntitle: Authentication & Security\nstatus: in-progress\n---\n\n# Authentication & Security\n"
  );

  return ws;
}

describe("Closing end-to-end suite (Flows 1-4, 6, 7, 8 & 0.6.0 release sync)", () => {
  it("parses assets/panel.html inline script cleanly under zero-eval strict JS (C7)", () => {
    const inlineScript = extractInlineScript(PANEL_HTML);
    assert.doesNotThrow(() => new Function(inlineScript), "panel inline script must parse cleanly without eval");
  });

  it("0.6.0 release sync across plugin.json, marketplace.json, mcp-server.mjs, and panel.html", async () => {
    const pluginJson = readJsonFile(join(REPO_ROOT, ".zcode-plugin", "plugin.json"));
    const marketplaceJson = readJsonFile(resolve(REPO_ROOT, "..", "marketplace.json"));
    const marketplaceEntry = (marketplaceJson.plugins || []).find((p) => p?.name === "bmad-companion");

    assert.equal(pluginJson.version, "0.6.0");
    assert.ok(marketplaceEntry, "bmad-companion entry must exist in ../marketplace.json");
    assert.equal(marketplaceEntry.version, "0.6.0");

    const ws = workspaces.create();
    const mcpInit = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [{ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } }]
    });
    assertStrictJsonRpcStdout(mcpInit);
    assert.equal(mcpInit.responses[0].result.serverInfo.version, "0.6.0");

    const panel = createLivePanelHarness({ workspaceRoot: ws.root, onPrepareNewSession: async () => ({}) });
    await panel.waitForCondition(() => panel.getLastMcpState() !== null);

    const initMsg = panel.outboundMessages.find((m) => m.method === "ui/initialize");
    assert.equal(initMsg?.params?.appInfo?.version, "0.6.0");
    assert.match(panel.elements.get("projectTitle")?.textContent || "", /BMAD Companion v0\.6\.0$/);
  });

  it("UJ-1 (SM-1, SM-2, SM-4): edit mid-poll + clean-session launch across hooks, MCP stdio, and panel", async () => {
    const ws = workspaces.create();
    ws.write(
      "_bmad-output/planning-artifacts/product-brief-e2e.md",
      "---\ntitle: E2E Product Brief\nstatus: complete\n---\n\n# Product Brief\n\nComplete product brief ready for PRD.\n"
    );

    // 1. Push live hostModels via bmad_update_advisor over real MCP stdio and check bmad_recommend_next (SM-1).
    const setupRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_update_advisor", {
          hostModels: E2E_HOST_MODELS
        }),
        toolCall(2, "bmad_recommend_next", { topic: "prd" })
      ]
    });
    assertStrictJsonRpcStdout(setupRes);
    const advisorState = setupRes.responses[0].result.structuredContent;
    const recNext = setupRes.responses[1].result.structuredContent;
    assertContextualRecommendations(advisorState.recommendations, advisorState.availableModels);
    assertContextualRecommendations(recNext.recommendations, advisorState.availableModels);

    // 2. Run SessionStart + Stop hooks with strict single-JSON-line stdout isolation.
    const sessionStartRes = await runHookRunner({
      workspaceRoot: ws.root,
      mode: "session-start",
      payload: {}
    });
    const sessionStartFrame = assertSingleJsonObjectStdout(sessionStartRes);
    assert.match(sessionStartFrame.additionalContext, /Smart Progress:/);
    assert.match(sessionStartFrame.additionalContext, /\/bmad-[a-z0-9-]+\s+".+"/);

    const stopRes = await runHookRunner({
      workspaceRoot: ws.root,
      mode: "stop",
      payload: { last_assistant_message: "Finished the product brief." }
    });
    assertSingleJsonObjectStdout(stopRes);

    // 3. Spin up the live panel wired to real MCP stdio (bmad_get_state) + mocked OS SendKeys (bmad_prepare_new_session).
    const sendKeysCalls = [];
    const prepareCalls = [];
    const panel = createLivePanelHarness({
      workspaceRoot: ws.root,
      onPrepareNewSession: async (args) => {
        const startedAt = Date.now();
        const res = await prepareNewSession(ws.root, args, {
          platform: "win32",
          runCommand: async (command, cmdArgs, opts) => {
            sendKeysCalls.push({ command, cmdArgs, opts });
            return {
              ok: true,
              code: 0,
              timedOut: false,
              stdout: "BMAD_CLIPBOARD_OK\r\nBMAD_SENDKEYS_OK\r\n",
              stderr: ""
            };
          }
        });
        prepareCalls.push({ res, elapsedMs: Date.now() - startedAt });
        return res;
      }
    });

    await panel.waitForCondition(() => panel.getLastMcpState() !== null && panel.elements.get("rec-card-0"));
    const hooks = panel.getTestHooks();
    const initialScan = panel.getLastMcpState();
    assertContextualRecommendations(initialScan.recommendations, initialScan.availableModels);

    // 4. Open Action Window (#overlay-rec-cmd / #overlay-rec-model), edit prompt/model, and verify mid-flight 5s background poll + focusout guards (SM-2).
    const recListEl = panel.elements.get("recommendationsList");
    const recKey0 = hooks.getRecOverrideKey(initialScan.recommendations[0]);
    hooks.openOverlay({
      kind: "action",
      targetType: "recommendation",
      targetKey: recKey0,
      triggerEl: panel.elements.get("rec-card-0")
    });
    const cmdTa = panel.elements.get("overlay-rec-cmd");
    const modelSel = panel.elements.get("overlay-rec-model");
    assert.ok(cmdTa && modelSel, "Action Window must render #overlay-rec-cmd and #overlay-rec-model");

    const editedPrompt = `${cmdTa.value.replace(/"$/, "")} --constraint "Keep zero npm deps"`;
    const finalizedPrompt = `${editedPrompt}"`;
    cmdTa.focus();
    cmdTa.value = finalizedPrompt;
    cmdTa.dispatchEvent({ type: "input", target: cmdTa });

    const chosenModel = "new-provider/claude-sonnet-5-5-high";
    modelSel.dispatchEvent({ type: "pointerdown", target: modelSel });
    assert.equal(hooks.isUserInteractingWithForm(), true, "SM-2: select pointerdown activates 15000ms guard");
    modelSel.value = chosenModel;
    modelSel.dispatchEvent({ type: "change", target: modelSel });
    assert.equal(hooks.isUserInteractingWithForm(), true, "SM-2: open Action Window keeps form guard active");

    // Inbound tool-result notification while Action Window is open stashes without clobbering edits.
    const rendersBeforePoll = recListEl.innerHtmlSetCount;
    panel.dispatchWindowMessage({
      jsonrpc: "2.0",
      method: "ui/notifications/tool-result",
      params: { structuredContent: initialScan }
    });
    assert.ok(hooks.getPendingWorkspaceState(), "SM-2: tool-result must stash while Action Window is open");
    assert.equal(recListEl.innerHtmlSetCount, rendersBeforePoll, "SM-2: background DOM must not re-render while overlay is open");

    // Closing Action Window flushes stashed state and preserves drafts.
    hooks.closeOverlay();
    assert.equal(hooks.getPendingWorkspaceState(), null, "SM-2: pendingWorkspaceState must flush on closeOverlay");

    // Also verify mid-flight 5s background poll stashes during #storySearch input focus and flushes <= 100ms on blur.
    panel.setAutoRespondGetState(false);
    const pollInterval = panel.intervalCallbacks.find((c) => c.delay === 5000);
    assert.ok(pollInterval, "5000ms background poll interval must be registered");

    pollInterval.fn();
    assert.equal(hooks.getIsRefreshing(), true, "background poll must enter isRefreshing lock");

    const searchInput = panel.elements.get("storySearch");
    const rendersBeforeSearchFocus = recListEl.innerHtmlSetCount;
    searchInput.focus();
    assert.equal(hooks.isUserInteractingWithForm(), true, "SM-2: form guard must activate while input is focused");

    await panel.resolveNextGetState();
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(hooks.getPendingWorkspaceState(), "SM-2: background poll payload must stash in pendingWorkspaceState");
    assert.equal(recListEl.innerHtmlSetCount, rendersBeforeSearchFocus, "SM-2: DOM must not re-render while input has focus");

    searchInput.blur();
    assert.equal(hooks.isUserInteractingWithForm(), false, "SM-2: form guard must clear after blur");
    const flushTimer = panel.scheduledTimers.find((t) => t.delay <= 100);
    assert.ok(flushTimer, "SM-2: deferred flush timer must schedule within <= 100ms");
    panel.flushTimers();
    assert.equal(hooks.getPendingWorkspaceState(), null, "SM-2: pendingWorkspaceState must flush after focusout");
    assert.equal(hooks.resolveUserPrompt(recKey0, initialScan.recommendations[0].fullCommand), finalizedPrompt, "SM-2: userEditedPrompts preserved after flush");
    assert.equal(hooks.resolveUserModel(recKey0, hooks.getRecommendationBaseModelId(initialScan.recommendations[0])), chosenModel, "SM-2: userSelectedModels preserved");

    // 5. Click the rendered Launch in New Session button (SM-4).
    const launchBtn = recListEl
      .querySelectorAll("button[data-action]")
      .find((b) => b.getAttribute("data-action") === "launch-new-rec" && b.getAttribute("data-idx") === "0");
    assert.ok(launchBtn, "Launch in New Session button must be rendered");

    const launchStartMs = Date.now();
    await launchBtn.dispatchEvent({ type: "click", target: launchBtn });
    await panel.waitForCondition(() => prepareCalls.length === 1);
    const launchElapsedMs = Date.now() - launchStartMs;

    assert.ok(launchElapsedMs < 5000, `SM-4: clean-session launch took ${launchElapsedMs}ms, must be < 5000ms`);
    assert.equal(sendKeysCalls.length, 1);
    assert.equal(sendKeysCalls[0].opts.env.BMAD_OPEN_DIRECTLY, "1");
    assert.equal(sendKeysCalls[0].opts.env.BMAD_PROMPT_B64, Buffer.from(finalizedPrompt, "utf8").toString("base64"));
    const psScript = sendKeysCalls[0].cmdArgs.join(" ");
    assert.equal(/\{enter\}|return/i.test(psScript), false, "SM-4: single-launch must never auto-submit");

    const launchOutcome = prepareCalls[0].res;
    assert.equal(launchOutcome.copied, true);
    assert.equal(launchOutcome.openedDirectly, true);
    assert.equal(launchOutcome.pasted, true);
    await panel.waitForCondition(() =>
      /New conversation opened & prompt pasted/.test(panel.elements.get("toastText")?.textContent || "")
    );
    assert.match(panel.elements.get("toastText").textContent, /New conversation opened & prompt pasted/);

    const persistedAfterPanelLaunch = readJsonFile(ws.statePath);
    assert.equal(persistedAfterPanelLaunch.lastLaunchedSession.prompt, finalizedPrompt);
    assert.equal(persistedAfterPanelLaunch.lastLaunchedSession.model, chosenModel);

    // 6. Also prove bmad_prepare_new_session works over real spawned MCP stdio (openDirectly: false avoids OS focus hijack).
    const stdioLaunchStart = Date.now();
    const stdioLaunchRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_prepare_new_session", {
          prompt: finalizedPrompt,
          model: chosenModel,
          skill: "/bmad-prd",
          title: "Create PRD",
          openDirectly: false
        })
      ]
    });
    const stdioElapsed = Date.now() - stdioLaunchStart;
    assertStrictJsonRpcStdout(stdioLaunchRes);
    assert.ok(stdioElapsed < 5000, `SM-4: MCP stdio prepare_new_session took ${stdioElapsed}ms`);
    assert.equal(stdioLaunchRes.responses[0].result.structuredContent.prompt, finalizedPrompt);
    assert.equal(stdioLaunchRes.responses[0].result.structuredContent.model, chosenModel);
  });

  it("UJ-2 (SM-3): dual progress detection + dryRun + safe reconcile with .bak and audit ledger", async () => {
    const ws = workspaces.seedDualMetric();

    // Enrich v6 sprint-status.yaml with summary headers, comments, indentation, and an unrelated key.
    const originalYaml = [
      "# Sprint Status Header",
      "# Completed Stories: 0 of 2",
      "# Remaining Backlog: 2 stories",
      "# Progress: 0% (0/2 stories)",
      "",
      "development_status:",
      "  epic-1: in-progress  # Core epic",
      "  1-1-seed-fixture: backlog  # Has done story plan",
      "  1-2-verify-scan: in-progress  # Active",
      "  unrelated-config-key: keep-me"
    ].join("\n") + "\n";
    ws.write("_bmad-output/implementation-artifacts/sprint-status.yaml", originalYaml);
    const originalToml = ws.read("_bmad-output/initiative-demo/tickets/epic-core/tickets/tickets.toml");

    // 1. Initial scan over MCP stdio shows lag between static and smart progress.
    const preRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_get_state", { refresh: true }),
        toolCall(2, "bmad_reconcile_trackers", { dryRun: true })
      ]
    });
    assertStrictJsonRpcStdout(preRes);

    const preScan = preRes.responses[0].result.structuredContent;
    const dryRunResult = preRes.responses[1].result.structuredContent;

    assert.ok(
      preScan.metrics.smartDoneStories > preScan.metrics.declaredDoneStories,
      "UJ-2: smartDoneStories must exceed declaredDoneStories before reconcile"
    );
    assert.ok(
      preScan.metrics.smartOverallPct > preScan.metrics.declaredOverallPct,
      "UJ-2: smartOverallPct must exceed declaredOverallPct before reconcile"
    );
    assert.ok(preScan.metrics.reconciledStoriesCount > 0, "UJ-2: reconciledStoriesCount > 0");
    const upgraded = preScan.epics[0].stories.find((s) => s.id === "1.1");
    assert.equal(upgraded.smartStatus, "done");
    assert.ok(upgraded.smartReason && upgraded.smartReason.length > 0, "UJ-2: upgraded story must carry smartReason");

    assert.equal(dryRunResult.dryRun, true);
    assert.ok(dryRunResult.changesCount > 0, "dryRun must preview pending tracker changes");
    assert.equal(ws.exists("_bmad-output/implementation-artifacts/sprint-status.yaml.bak"), false);
    assert.equal(ws.read("_bmad-output/implementation-artifacts/sprint-status.yaml"), originalYaml);

    // 2. Live reconcile over MCP stdio (backup: true).
    const liveRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_reconcile_trackers", { dryRun: false, target: "all", backup: true }),
        toolCall(2, "bmad_get_state", { refresh: true })
      ]
    });
    assertStrictJsonRpcStdout(liveRes);

    const recResult = liveRes.responses[0].result.structuredContent;
    const postScan = liveRes.responses[1].result.structuredContent;

    assert.equal(recResult.dryRun, false);
    assert.ok(recResult.changesCount > 0);
    assert.equal(recResult.after.declaredDoneStories, recResult.after.smartDoneStories);
    assert.equal(recResult.after.declaredOverallPct, recResult.after.smartOverallPct);

    // SM-3: 100% .bak creation preserving pre-reconcile content byte-for-byte.
    assert.equal(ws.exists("_bmad-output/implementation-artifacts/sprint-status.yaml.bak"), true, "SM-3: v6 .bak must exist");
    assert.equal(
      ws.read("_bmad-output/implementation-artifacts/sprint-status.yaml.bak"),
      originalYaml,
      "SM-3: v6 .bak must preserve original YAML byte-for-byte"
    );
    assert.equal(
      ws.exists("_bmad-output/initiative-demo/tickets/epic-core/tickets/tickets.toml.bak"),
      true,
      "SM-3: v7 .bak must exist"
    );
    assert.equal(
      ws.read("_bmad-output/initiative-demo/tickets/epic-core/tickets/tickets.toml.bak"),
      originalToml,
      "SM-3: v7 .bak must preserve original TOML byte-for-byte"
    );

    // SM-3: comments, indentation, unrelated keys preserved; header counters updated; syntactically valid on re-scan.
    const reconciledYaml = ws.read("_bmad-output/implementation-artifacts/sprint-status.yaml");
    assert.match(reconciledYaml, /# Sprint Status Header/);
    assert.match(reconciledYaml, /# Completed Stories: \d+ of \d+ \(Reconciled by BMAD Companion\)/);
    assert.match(reconciledYaml, /  1-1-seed-fixture: done/);
    assert.match(reconciledYaml, /  unrelated-config-key: keep-me/);

    const log = readJsonFile(ws.path(".zcode/bmad-companion/reconciliation-log.json"));
    assert.ok(Array.isArray(log) && log.length >= 1, "UJ-2: reconciliation-log.json must record audit entry");
    assert.equal(log[log.length - 1].changesCount, recResult.changesCount);

    // Post-reconcile scan aligns static and smart progress (reconciled story now declared done).
    assert.equal(postScan.metrics.declaredOverallPct, postScan.metrics.smartOverallPct);
    assert.equal(postScan.metrics.declaredDoneStories, postScan.metrics.smartDoneStories);
    assert.ok(postScan.metrics.reconciledStoriesCount < preScan.metrics.reconciledStoriesCount);
    const postUpgraded = postScan.epics[0].stories.find((s) => s.id === "1.1");
    assert.equal(postUpgraded.declaredStatus, "done");
    assert.equal(postUpgraded.aiReconciled, false);
    assert.doesNotThrow(() => scanBmadWorkspace(ws.root), "SM-3: reconciled trackers must remain valid on re-scan");
  });

  it("UJ-3 (SM-5): queue epic + review gates (none/quick/thorough) + workflow + hook auto-advance", async () => {
    const ws = seedAuthEpicWorkspace({ includeExtraBacklogStories: 3 });
    // Push live hostModels via MCP advisor first so models resolve cleanly.
    const initRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_update_advisor", { hostModels: E2E_HOST_MODELS }),
        toolCall(2, "bmad_queue_manage", {
          action: "add-epic",
          epicSlug: "epic-auth",
          includeDone: false,
          splitPlanBuild: false
        })
      ]
    });
    assertStrictJsonRpcStdout(initRes);

    const addedQueue = initRes.responses[1].result.structuredContent.queueActionResult.taskQueue;
    assert.equal(addedQueue.items.length, 3, "add-epic with includeDone:false must queue only the 3 pending stories");
    const [tNone, tQuick, tThorough] = addedQueue.items;

    // Assign per-task models and all 3 reviewModes (none, quick, thorough), compile dynamic-workflow.
    const wfRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_queue_manage", {
          action: "update-item",
          taskId: tNone.id,
          model: "new-provider/gemini-4-argon-high",
          reviewMode: "none"
        }),
        toolCall(2, "bmad_queue_manage", {
          action: "update-item",
          taskId: tQuick.id,
          model: "new-provider/claude-sonnet-5-5-high",
          reviewMode: "quick"
        }),
        toolCall(3, "bmad_queue_manage", {
          action: "update-item",
          taskId: tThorough.id,
          model: "new-provider/claude-opus-5-5-high",
          reviewMode: "thorough"
        }),
        toolCall(4, "bmad_queue_manage", {
          action: "start-queue",
          executionMode: "dynamic-workflow"
        })
      ]
    });
    assertStrictJsonRpcStdout(wfRes);

    const startWfPayload = wfRes.responses[3].result.structuredContent.queueActionResult;
    const wfQueue = startWfPayload.taskQueue;
    const generated = startWfPayload.generatedWorkflow;

    // SM-5: 100% adherence to reviewMode (none, quick, thorough) in effectivePrompts.
    const qNone = wfQueue.items.find((i) => i.id === tNone.id);
    const qQuick = wfQueue.items.find((i) => i.id === tQuick.id);
    const qThorough = wfQueue.items.find((i) => i.id === tThorough.id);

    assert.match(qNone.effectivePrompt, /review:\s*none/i);
    assert.equal(/multi-lens|bmad-code-review|self-review/i.test(qNone.effectivePrompt), false, "SM-5: none must not leak review gate");
    assert.match(qQuick.effectivePrompt, /review:\s*quick|self-review/i);
    assert.match(qThorough.effectivePrompt, /review:\s*thorough|multi-lens/i);

    assert.equal(ws.exists(".zcode/workflows/bmad-task-queue.dwf.ts"), true, "UJ-3: .dwf.ts must be generated");
    assert.equal(ws.exists(".zcode/bmad-companion/queue-step-updater.mjs"), true, "UJ-3: step updater must be generated");
    assert.equal(generated.tasksCount, 3);

    const dwfText = ws.read(".zcode/workflows/bmad-task-queue.dwf.ts");
    assert.match(dwfText, /new-provider\/gemini-4-argon-high/);
    assert.match(dwfText, /new-provider\/claude-sonnet-5-5-high/);
    assert.match(dwfText, /new-provider\/claude-opus-5-5-high/);

    // Switch to separate-sessions mode and drive UserPromptSubmit -> PostToolUse -> Stop hooks.
    const sepRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_queue_manage", {
          action: "start-queue",
          executionMode: "separate-sessions"
        })
      ]
    });
    assertStrictJsonRpcStdout(sepRes);
    const sepWf = sepRes.responses[0].result.structuredContent.queueActionResult.generatedWorkflow;
    assert.match(sepWf.separateSessionsPrompt, /CreateSession/);
    assert.match(sepWf.separateSessionsPrompt, /start-task/);

    const sessionId = "sess_uj3_task1";
    const upRes = await runHookRunner({
      workspaceRoot: ws.root,
      mode: "user-prompt",
      env: { ZCODE_SESSION_ID: sessionId },
      payload: { prompt: qNone.effectivePrompt }
    });
    assertSingleJsonObjectStdout(upRes);

    const postRes = await runHookRunner({
      workspaceRoot: ws.root,
      mode: "post-tool",
      env: { ZCODE_SESSION_ID: sessionId },
      payload: { tool_name: "Write", tool_input: { file_path: ws.path("src/auth/session-config.mjs") } }
    });
    assertSingleJsonObjectStdout(postRes);

    const stopRes = await runHookRunner({
      workspaceRoot: ws.root,
      mode: "stop",
      env: { ZCODE_SESSION_ID: sessionId },
      payload: { last_assistant_message: "Completed Session Config Setup with passing tests." }
    });
    const stopFrame = assertSingleJsonObjectStdout(stopRes);
    assert.equal(stopFrame.decision, "block", "Stop hook must hand off separate-sessions queue to task 2");
    assert.match(stopFrame.reason, new RegExp(qQuick.id));

    // SM-5 counter-metric: 100% state sync between taskQueue and storyOverrides.
    const postHookState = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [toolCall(1, "bmad_get_state", { refresh: true })]
    });
    assertStrictJsonRpcStdout(postHookState);
    const scanAfter = postHookState.responses[0].result.structuredContent;
    const persistedAfter = readJsonFile(ws.statePath);

    const doneItem = scanAfter.taskQueue.items.find((i) => i.id === qNone.id);
    assert.equal(doneItem.status, "done");
    assert.equal(persistedAfter.storyOverrides[qNone.overrideKey]?.status, "done", "SM-5: storyOverrides must sync with completed task");
    assert.deepEqual(persistedAfter.recentTouchedFiles, ["src/auth/session-config.mjs"]);
    assert.equal(scanAfter.taskQueue.counts.done, 1);
    assert.equal(scanAfter.taskQueue.counts.queued, 2);
  });

  it("UJ-4 (R7, R8, R17, C3): artifact inspect/open diff with workspace confinement", async () => {
    const ws = workspaces.seed();
    const prdRel = "_bmad-output/planning-artifacts/prd-demo/prd-demo.md";
    const gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: "E2E Tester",
      GIT_AUTHOR_EMAIL: "e2e@example.com",
      GIT_COMMITTER_NAME: "E2E Tester",
      GIT_COMMITTER_EMAIL: "e2e@example.com"
    };
    const runGit = (args) => execFileSync("git", ["-C", ws.root, ...args], { env: gitEnv, stdio: "pipe" });

    runGit(["init"]);
    runGit(["add", "."]);
    runGit(["commit", "-m", "Initial seeded workspace"]);

    // Modify PRD artifact in working tree to produce a real git diff vs HEAD.
    ws.write(
      prdRel,
      "---\ntitle: Demo PRD\nstatus: review\n---\n\n# Product Requirements\n\n- Added E2E UJ-4 requirement.\n"
    );

    const mcpRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_get_state", { refresh: true }),
        toolCall(2, "bmad_inspect_artifact", { relPath: prdRel }),
        toolCall(3, "bmad_inspect_artifact", { relPath: "../outside-secret.md" }),
        toolCall(4, "bmad_open_artifact_file", { relPath: "../outside-secret.md" })
      ]
    });
    assertStrictJsonRpcStdout(mcpRes);

    const scan = mcpRes.responses[0].result.structuredContent;
    const prdArtifact = scan.artifacts.find((a) => a.relPath === prdRel);
    assert.ok(prdArtifact, "UJ-4: scanner must discover modified PRD artifact with normalized / path");
    assert.ok(scan.artifacts.every((a) => !a.relPath.includes("\\")), "C3: all artifact relPaths use /");

    const inspected = mcpRes.responses[1].result.structuredContent;
    assert.equal(inspected.relPath, prdRel);
    assert.equal(inspected.diffSource, "Working tree diff vs HEAD");
    assert.match(inspected.diff, /\+- Added E2E UJ-4 requirement\./);
    assert.deepEqual(inspected.meta, { title: "Demo PRD", status: "review" });
    assert.match(inspected.preview, /Added E2E UJ-4 requirement/);

    // C3: path traversal escapes rejected on both inspect and open.
    assert.equal(mcpRes.responses[2].result.isError, true);
    assert.equal(mcpRes.responses[2].result.content[0].text, "Artifact path must stay within the workspace root.");
    assert.equal(mcpRes.responses[3].result.isError, true);
    assert.equal(mcpRes.responses[3].result.content[0].text, "Artifact path must stay within the workspace root.");

    // Open in editor via injectable launcher (avoids spawning desktop editor windows during tests).
    const execCalls = [];
    const opened = openWorkspaceArtifactExternally(ws.root, prdRel, {
      platform: "linux",
      execFileSync: (cmd, args, opts) => {
        execCalls.push({ cmd, args, opts });
      }
    });
    assert.equal(opened.opened, true);
    assert.equal(opened.relPath, prdRel);
    assert.equal(execCalls.length, 1);
    assert.equal(execCalls[0].cmd, "xdg-open");
    assert.equal(execCalls[0].args[0], ws.path(prdRel));
  });

  it("Flow 6 (RD-7, AD-10, AD-17): Focus View on long queued task across 5s poll, in-place model edit, Escape restore & missing-item failure", async () => {
    const ws = seedAuthEpicWorkspace({ includeExtraBacklogStories: 2 });
    const longPrompt =
      '/bmad-build-auto "Implement end-to-end session token rotation with strict workspace confinement, zero external npm dependencies, deterministic rollback checks, complete audit logging, and full unit plus integration regression coverage across all edge cases."';

    const seedRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_update_advisor", { hostModels: E2E_HOST_MODELS }),
        toolCall(2, "bmad_queue_manage", {
          action: "add",
          splitPlanBuild: false,
          items: [
            {
              title: "Long Prompt Auth Security Task",
              skill: "/bmad-build-auto",
              prompt: longPrompt,
              model: "new-provider/gemini-4-argon-high"
            }
          ]
        })
      ]
    });
    assertStrictJsonRpcStdout(seedRes);

    const seededQueue = seedRes.responses[1].result.structuredContent.queueActionResult.taskQueue;
    assert.equal(seededQueue.items.length, 1);
    const longTask = seededQueue.items[0];

    const panel = createLivePanelHarness({
      workspaceRoot: ws.root,
      onPrepareNewSession: async () => ({})
    });
    await panel.waitForCondition(
      () => panel.getLastMcpState() !== null && panel.elements.get("queueItemsList")?.innerHtmlSetCount > 0
    );

    const hooks = panel.getTestHooks();
    const tabBtnQueue = panel.elements.get("tabBtnQueue");
    tabBtnQueue.dispatchEvent({ type: "click", target: tabBtnQueue, bubbles: true });
    assert.equal(hooks.getActiveTabId(), "queue");
    assert.equal(panel.elements.get("tab-queue").style.display, "block");
    assert.equal(panel.elements.get("tab-work").style.display, "none");

    const queueListEl = panel.elements.get("queueItemsList");
    const queueCard = queueListEl.querySelector(`[data-overlay-trigger="queue-item:${longTask.id}"]`);
    const expandBtn = queueListEl.querySelector(`[data-focus-expand="queue-item:${longTask.id}"]`);
    assert.ok(queueCard, "Flow 6: Queue card must render with data-overlay-trigger");
    assert.ok(expandBtn, "Flow 6: Queue card must render ⤢ Focus View button");

    // Interactive descendant guard: clicking a <select> inside the Queue card keeps normal behavior without opening Focus View.
    const qReviewSel = panel.elements.get("q-review-0");
    assert.ok(qReviewSel, "Flow 6: #q-review-0 must exist inside Queue card");
    qReviewSel.dispatchEvent({ type: "click", target: qReviewSel, bubbles: true });
    assert.equal(hooks.isOverlayOpen(), false, "Flow 6: clicking interactive child must not open Focus View");

    // Clicking the Queue card opens Focus View inside the unified overlay at reading sizes.
    queueCard.dispatchEvent({ type: "click", target: queueCard, bubbles: true });
    assert.equal(hooks.isOverlayOpen(), true, "Flow 6: Focus View must open on Queue card click");
    const activeOv = hooks.getActiveOverlay();
    assert.equal(activeOv.kind, "focus");
    assert.equal(activeOv.targetType, "queue-item");
    assert.equal(activeOv.targetKey, longTask.id);
    assert.equal(panel.elements.get("overlayLayer").getAttribute("aria-hidden"), "false");
    assert.equal(panel.elements.get("overlayTitle").textContent, longTask.title);
    assert.equal(panel.elements.get("overlay-q-prompt").value, longPrompt);
    assert.match(PANEL_HTML, /--overlay-title-size:\s*19px/);
    assert.match(PANEL_HTML, /--overlay-body-size:\s*16\.5px/);
    assert.match(PANEL_HTML, /--overlay-command-size:\s*15\.5px/);
    assert.match(PANEL_HTML, /--overlay-meta-size:\s*14\.5px/);
    assert.match(PANEL_HTML, /--overlay-control-size:\s*13\.5px/);
    assert.ok(
      panel.getActiveElement() && String(panel.getActiveElement().id || "").startsWith("overlay"),
      "Flow 6: focus must land inside the open Focus View overlay"
    );

    // 5s background poll while Focus View is open:
    // (a) starting a new poll skips RPC while overlay is open;
    // (b) an inbound tool-result notification stashes in pendingWorkspaceState without jumping Focus View DOM;
    // (c) a mid-flight 5s poll that resolves after Focus View opens also stashes without re-rendering.
    const overlayBodyEl = panel.elements.get("overlayBody");
    const queueRendersBeforePoll = queueListEl.innerHtmlSetCount;
    const overlayRendersBeforePoll = overlayBodyEl.innerHtmlSetCount;
    panel.setAutoRespondGetState(false);
    const pollInterval = panel.intervalCallbacks.find((c) => c.delay === 5000);
    assert.ok(pollInterval, "5000ms poll interval must exist");

    pollInterval.fn();
    assert.equal(panel.pendingStateResolvers.length, 0, "Flow 6: background poll skips new RPC while Focus View is open");

    panel.dispatchWindowMessage({
      jsonrpc: "2.0",
      method: "ui/notifications/tool-result",
      params: { structuredContent: panel.getLastMcpState() }
    });
    assert.equal(hooks.isUserInteractingWithForm(), true, "Flow 6: isOverlayOpen() must hold AD-10 form guard");
    assert.ok(hooks.getPendingWorkspaceState(), "Flow 6: tool-result must stash in pendingWorkspaceState while Focus View is open");
    assert.equal(overlayBodyEl.innerHtmlSetCount, overlayRendersBeforePoll, "Flow 6: Focus View text must not jump during poll");
    assert.equal(queueListEl.innerHtmlSetCount, queueRendersBeforePoll, "Flow 6: Queue DOM must not re-render during poll");

    // Also prove mid-flight 5s poll started right before opening Focus View stashes cleanly on resolve.
    hooks.closeOverlay({ skipFocusRestore: true });
    pollInterval.fn();
    assert.equal(hooks.getIsRefreshing(), true, "Flow 6: mid-flight 5s poll enters isRefreshing");
    const cardBeforeMidFlight = queueListEl.querySelector(`[data-overlay-trigger="queue-item:${longTask.id}"]`);
    cardBeforeMidFlight.dispatchEvent({ type: "click", target: cardBeforeMidFlight, bubbles: true });
    const midFlightOvRenders = overlayBodyEl.innerHtmlSetCount;
    const midFlightQueueRenders = queueListEl.innerHtmlSetCount;
    await panel.resolveNextGetState();
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(hooks.getPendingWorkspaceState(), "Flow 6: mid-flight 5s poll stashes once Focus View is open");
    assert.equal(overlayBodyEl.innerHtmlSetCount, midFlightOvRenders, "Flow 6: mid-flight poll does not re-render Focus View");
    assert.equal(queueListEl.innerHtmlSetCount, midFlightQueueRenders, "Flow 6: mid-flight poll does not re-render Queue");

    // Adjust task model inside Focus View -> explicit action clears pending state, updates Queue card, and reconciles overlay in place.
    panel.setAutoRespondGetState(true);
    const updatedModel = "new-provider/claude-opus-5-5-high";
    const ovModelSel = panel.elements.get("overlay-q-model");
    ovModelSel.value = updatedModel;
    ovModelSel.dispatchEvent({ type: "change", target: ovModelSel });

    await panel.waitForCondition(() =>
      (panel.elements.get("overlay-q-meta")?.textContent || "").includes(updatedModel)
    );
    assert.equal(hooks.getPendingWorkspaceState(), null, "Flow 6: explicit model change clears pendingWorkspaceState");
    assert.equal(hooks.isOverlayOpen(), true, "Flow 6: Focus View remains open and reconciled in place");
    assert.equal(panel.elements.get("overlay-q-model").value, updatedModel);
    assert.equal(panel.elements.get("q-model-0").value, updatedModel, "Flow 6: underlying Queue card reflects updated model");

    // Queue another background poll stash before closing so we also prove flush on close.
    panel.dispatchWindowMessage({
      jsonrpc: "2.0",
      method: "ui/notifications/tool-result",
      params: { structuredContent: panel.getLastMcpState() }
    });
    assert.ok(hooks.getPendingWorkspaceState(), "Flow 6: stashed poll queued before Escape");

    // Capture-phase Escape closes Focus View, flushes pending poll, and restores focus to the updated Queue card.
    panel.dispatchDocumentEvent({
      type: "keydown",
      key: "Escape",
      preventDefault() {},
      stopPropagation() {}
    });
    assert.equal(hooks.isOverlayOpen(), false, "Flow 6: Escape closes Focus View");
    assert.equal(panel.elements.get("overlayLayer").getAttribute("aria-hidden"), "true");
    assert.equal(hooks.getPendingWorkspaceState(), null, "Flow 6: stashed poll flushes cleanly on overlay close");
    assert.equal(
      panel.getActiveElement()?.getAttribute?.("data-overlay-trigger"),
      `queue-item:${longTask.id}`,
      "Flow 6: focus restores cleanly to live Queue card trigger"
    );
    assert.equal(panel.elements.get("q-model-0").value, updatedModel);

    // Failure mode: task disappears from fresh scan while Focus View is open -> closes with toast and focuses tab heading.
    const liveCard = queueListEl.querySelector(`[data-overlay-trigger="queue-item:${longTask.id}"]`);
    liveCard.dispatchEvent({ type: "click", target: liveCard, bubbles: true });
    assert.equal(hooks.isOverlayOpen(), true);

    const rmRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [toolCall(1, "bmad_queue_manage", { action: "remove", taskId: longTask.id })]
    });
    assertStrictJsonRpcStdout(rmRes);

    await hooks.refreshState();
    assert.equal(hooks.isOverlayOpen(), false, "Flow 6 failure: missing task closes Focus View");
    assert.equal(panel.elements.get("toastText").textContent, "That item is no longer available");
    assert.equal(panel.getActiveElement()?.id, "queueTabHeading", "Flow 6 failure: focus returns to Queue tab heading");
  });

  it("Flow 7 (RD-3, RD-4, RD-8, RD-9, AD-8, AD-18): new-user Work hero -> Action Window -> Queue -> Project", async () => {
    const ws = workspaces.create();
    const briefRel = "_bmad-output/planning-artifacts/product-brief-portal.md";
    ws.write(
      briefRel,
      "---\ntitle: Customer Portal Brief\nstatus: complete\n---\n\n# Customer Portal Brief\n\nInitial outline for the customer portal.\n"
    );
    ws.write(
      "_bmad-output/initiative-portal/tickets/tickets.toml",
      ['[[epic]]', "id = 1", 'slug = "epic-portal"', 'title = "Portal Onboarding"', 'covers = ["R1"]'].join("\n") + "\n"
    );
    ws.write(
      "_bmad-output/initiative-portal/tickets/epic-portal/tickets/tickets.toml",
      [
        "[[entry]]",
        "id = 1",
        'v6_key = "1-1-portal-setup"',
        'title = "Portal Workspace Setup"',
        'status = "in-progress"',
        'description = "Set up initial customer portal landing experience."',
        'verify = "Run node --test tests/"',
        'covers = ["R1"]'
      ].join("\n") + "\n"
    );

    const gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: "E2E Tester",
      GIT_AUTHOR_EMAIL: "e2e@example.com",
      GIT_COMMITTER_NAME: "E2E Tester",
      GIT_COMMITTER_EMAIL: "e2e@example.com"
    };
    const runGit = (args) => execFileSync("git", ["-C", ws.root, ...args], { env: gitEnv, stdio: "pipe" });
    runGit(["init"]);
    runGit(["add", "."]);
    runGit(["commit", "-m", "Initial portal workspace"]);

    // Modify brief in working tree so Project -> Recently changed files shows a live git diff inline.
    ws.write(
      briefRel,
      "---\ntitle: Customer Portal Brief\nstatus: complete\n---\n\n# Customer Portal Brief\n\nInitial outline for the customer portal.\n\n- Added onboarding checklist goal.\n"
    );

    const plainFocus = "You started outlining the customer portal and are ready to shape its requirements.";
    const advisorRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_update_advisor", {
          hostModels: E2E_HOST_MODELS,
          focusSummary: plainFocus
        })
      ]
    });
    assertStrictJsonRpcStdout(advisorRes);

    const launchCalls = [];
    const panel = createLivePanelHarness({
      workspaceRoot: ws.root,
      onPrepareNewSession: async (args) => {
        launchCalls.push(args);
        return {
          copied: true,
          openedDirectly: true,
          pasted: true,
          prompt: args.prompt,
          model: args.model
        };
      }
    });
    await panel.waitForCondition(() => panel.getLastMcpState() !== null && panel.elements.get("rec-card-0"));

    const hooks = panel.getTestHooks();
    // 1. Work tab is active by default, accessible descriptions exist on all 3 tabs, and Focus Hero + Action cards are jargon-free.
    assert.equal(hooks.getActiveTabId(), "work");
    assert.equal(panel.elements.get("tabBtnWork").getAttribute("aria-selected"), "true");
    assert.equal(panel.elements.get("tabBtnWork").getAttribute("aria-describedby"), "tabDescWork");
    assert.equal(panel.elements.get("tabBtnQueue").getAttribute("aria-describedby"), "tabDescQueue");
    assert.equal(panel.elements.get("tabBtnProject").getAttribute("aria-describedby"), "tabDescProject");
    assert.match(panel.elements.get("tabDescWork").textContent, /what to do next/i);

    const focusBasisText = panel.elements.get("currentFocusBasis").textContent;
    const focusBodyText = panel.elements.get("currentFocusText").textContent;
    assert.equal(focusBasisText, "Current focus");
    assert.equal(focusBodyText, plainFocus);
    assert.equal(containsBmadJargon(focusBodyText), false, "Flow 7: Focus Hero must avoid BMAD jargon");

    const recTitle0 = panel.elements.get("rec-title-0").textContent;
    const recSummary0 = panel.elements.get("rec-summary-0").textContent;
    assert.ok(recTitle0.length > 0 && recSummary0.length > 0);
    assert.equal(containsBmadJargon(recTitle0), false, "Flow 7: Work action title must be plain language");
    assert.equal(containsBmadJargon(recSummary0), false, "Flow 7: Work action summary must be plain language");
    assert.equal(panel.elements.get("btnDisclosureAiNotes").getAttribute("aria-expanded"), "false");
    assert.equal(panel.elements.get("btnDisclosureModelsProviders").getAttribute("aria-expanded"), "false");

    // 2. Click first action card -> Action Window opens inside unified overlay; adjust prompt and launch.
    const recCard0 = panel.elements.get("rec-card-0");
    recCard0.dispatchEvent({ type: "click", target: recCard0, bubbles: true });
    assert.equal(hooks.isOverlayOpen(), true, "Flow 7: clicking action card opens Action Window");
    assert.equal(hooks.getActiveOverlay().kind, "action");
    assert.equal(hooks.getActiveOverlay().targetType, "recommendation");
    assert.ok(panel.elements.get("overlay-rec-summary").textContent.length > 0);

    const cmdTa = panel.elements.get("overlay-rec-cmd");
    const adjustedPrompt = `${cmdTa.value.replace(/"$/, "")} --focus "Onboarding checklist"`;
    const finalizedPrompt = `${adjustedPrompt}"`;
    cmdTa.value = finalizedPrompt;
    cmdTa.dispatchEvent({ type: "input", target: cmdTa });

    const launchBtn = panel.elements.get("overlay-btn-launch");
    launchBtn.dispatchEvent({ type: "click", target: launchBtn, bubbles: true });
    await panel.waitForCondition(() => launchCalls.length === 1);
    assert.equal(launchCalls[0].prompt, finalizedPrompt);
    await panel.waitForCondition(() =>
      /New conversation opened & prompt pasted/.test(panel.elements.get("toastText")?.textContent || "")
    );
    assert.match(panel.elements.get("toastText").textContent, /New conversation opened & prompt pasted/);

    // 3. Queue from Action Window -> switches to Queue tab and shows queued task with controls & options.
    const queueFromOverlayBtn = panel.elements.get("overlay-btn-queue");
    queueFromOverlayBtn.dispatchEvent({ type: "click", target: queueFromOverlayBtn, bubbles: true });
    await panel.waitForCondition(
      () => hooks.getActiveTabId() === "queue" && (hooks.getCurrentState()?.taskQueue?.items?.length || 0) >= 1
    );
    assert.equal(hooks.isOverlayOpen(), false, "Flow 7: queuing from Action Window closes overlay via switchTab('queue')");
    assert.equal(panel.getActiveElement()?.id, "queueTabHeading");
    assert.equal(panel.elements.get("tab-queue").style.display, "block");
    assert.ok(panel.elements.get("q-model-0") && panel.elements.get("q-review-0"), "Flow 7: Queue renders task controls");
    assert.ok(
      panel.elements.get("queueItemsList").innerHTML.includes("Onboarding checklist"),
      "Flow 7: Queue card preserves adjusted prompt from Action Window"
    );

    // 4. Switch to Project tab -> flat phases, epics/tickets, and inline Recently changed files + git diff.
    const tabBtnProject = panel.elements.get("tabBtnProject");
    tabBtnProject.dispatchEvent({ type: "click", target: tabBtnProject, bubbles: true });
    assert.equal(hooks.getActiveTabId(), "project");
    assert.equal(panel.elements.get("tab-project").style.display, "block");
    assert.ok(panel.elements.get("phasesList").innerHTML.includes("Planning"), "Flow 7: Project renders flat phases");
    assert.ok(panel.elements.get("epicsList").innerHTML.includes("Portal Onboarding"), "Flow 7: Project renders epics");
    assert.ok(
      panel.elements.get("artifactsDirectoryList").innerHTML.includes(briefRel),
      "Flow 7: Project renders recently changed files inline"
    );

    const diffBtn = panel.elements
      .get("artifactsDirectoryList")
      .querySelector(`[data-open-art="${briefRel}"]`);
    assert.ok(diffBtn, "Flow 7: Diff button must exist in Recently changed files");
    diffBtn.dispatchEvent({ type: "click", target: diffBtn, bubbles: true });
    await panel.waitForCondition(() =>
      (panel.elements.get("artifactPreviewContent")?.innerHTML || "").includes("Added onboarding checklist goal")
    );
    assert.equal(panel.elements.get("artifactPreviewCard").style.display, "block");
    assert.equal(hooks.getActiveTabId(), "project", "Flow 7: inspecting diff stays inline on Project tab");
  });

  it("Flow 8 (RD-8, RD-9, AD-18): multi-turn conversation accumulation, scrollable Current Focus without arrows & per-tab Collapse All / Expand All across Work, Queue, and Project", async () => {
    const ws = seedAuthEpicWorkspace({ includeExtraBacklogStories: 2 });
    const archRel = "_bmad-output/planning-artifacts/auth-architecture.md";
    ws.write(
      archRel,
      "---\ntitle: Auth Architecture\nstatus: complete\n---\n\n# Auth Architecture\n\nBaseline session token design.\n"
    );

    const gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: "E2E Tester",
      GIT_AUTHOR_EMAIL: "e2e@example.com",
      GIT_COMMITTER_NAME: "E2E Tester",
      GIT_COMMITTER_EMAIL: "e2e@example.com"
    };
    const runGit = (args) => execFileSync("git", ["-C", ws.root, ...args], { env: gitEnv, stdio: "pipe" });
    runGit(["init"]);
    runGit(["add", "."]);
    runGit(["commit", "-m", "Initial auth workspace"]);

    // Modify architecture doc so Project -> Recently changed files + Artifact Preview can inspect a live diff.
    ws.write(
      archRel,
      "---\ntitle: Auth Architecture\nstatus: complete\n---\n\n# Auth Architecture\n\nBaseline session token design.\n\n- Added multi-turn audit requirement.\n"
    );

    // 1. Seed hostModels and queue epic tasks (1 active spotlight + 1 queued) over real MCP stdio.
    const setupRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_update_advisor", { hostModels: E2E_HOST_MODELS }),
        toolCall(2, "bmad_queue_manage", {
          action: "add-epic",
          epicSlug: "epic-auth",
          includeDone: false,
          splitPlanBuild: false
        })
      ]
    });
    assertStrictJsonRpcStdout(setupRes);
    const queuedItems = setupRes.responses[1].result.structuredContent.queueActionResult.taskQueue.items;
    assert.equal(queuedItems.length, 2, "Flow 8: expected 2 backlog stories queued");

    const startRes = await runMcpServer({
      workspaceRoot: ws.root,
      requests: [
        toolCall(1, "bmad_queue_manage", {
          action: "start-task",
          taskId: queuedItems[0].id
        })
      ]
    });
    assertStrictJsonRpcStdout(startRes);

    // 2. Accumulate 3 turns within one ZCode session via real UserPromptSubmit + Stop hooks.
    const sessionId = "sess_flow8_multiturn";
    const initialTurns = [
      {
        prompt: "Inspect the authentication schema baseline",
        assistant: "Reviewed the **auth** schema and `tickets.toml` baseline."
      },
      {
        prompt: "Configure session timeout limits",
        assistant: "Updated `/bmad-build` session timeout defaults to 30 minutes."
      },
      {
        prompt: "Verify middleware auth guard behavior",
        assistant: "Added middleware guard tests and confirmed passing checks."
      }
    ];

    for (const turn of initialTurns) {
      const upRes = await runHookRunner({
        workspaceRoot: ws.root,
        mode: "user-prompt",
        env: { ZCODE_SESSION_ID: sessionId },
        payload: { prompt: turn.prompt }
      });
      assertSingleJsonObjectStdout(upRes);

      const stopRes = await runHookRunner({
        workspaceRoot: ws.root,
        mode: "stop",
        env: { ZCODE_SESSION_ID: sessionId },
        payload: { last_assistant_message: turn.assistant }
      });
      assertSingleJsonObjectStdout(stopRes);
    }

    const persistedAfter3 = readJsonFile(ws.statePath);
    assert.equal(persistedAfter3.recentConversations.length, 1);
    assert.equal(persistedAfter3.recentConversations[0].sessionId, sessionId);
    assert.equal(persistedAfter3.recentConversations[0].turns.length, 3);

    // 3. Spin up live panel and verify scrollable Current Focus without arrow navigation.
    const panel = createLivePanelHarness({
      workspaceRoot: ws.root,
      onPrepareNewSession: async () => ({})
    });
    await panel.waitForCondition(
      () => panel.getLastMcpState() !== null && panel.elements.get("rec-card-0") && panel.elements.get("q-collapse-0")
    );

    const hooks = panel.getTestHooks();
    assert.equal(panel.elements.get("currentFocusNav"), undefined, "Flow 8: arrow nav container must not exist");
    assert.equal(panel.elements.get("btnFocusPrev"), undefined, "Flow 8: prev arrow button must not exist");
    assert.equal(panel.elements.get("btnFocusNext"), undefined, "Flow 8: next arrow button must not exist");
    assert.equal(panel.elements.get("currentFocusCounter"), undefined, "Flow 8: focus counter must not exist");
    assert.equal(PANEL_HTML.includes("btnFocusPrev"), false);
    assert.equal(PANEL_HTML.includes("btnFocusNext"), false);
    assert.match(PANEL_HTML, /\.focus-hero-text\s*\{[^}]*white-space:\s*pre-line;/s);
    assert.match(PANEL_HTML, /\.focus-hero-text\s*\{[^}]*max-height:\s*190px;/s);
    assert.match(PANEL_HTML, /\.focus-hero-text\s*\{[^}]*overflow-y:\s*auto;/s);

    assert.equal(panel.elements.get("currentFocusBasis").textContent, "Current focus");
    assert.equal(panel.elements.get("currentFocusHero").getAttribute("data-conversation-count"), "1");
    assert.equal(panel.elements.get("currentFocusHero").getAttribute("data-focus-source"), "deterministic");

    const focusText3 = panel.elements.get("currentFocusText").textContent;
    const paras3 = focusText3.split("\n\n");
    assert.equal(paras3.length, 3, "Flow 8: all 3 turns must render as paragraph-separated lines");
    assert.ok(paras3[0].startsWith("Latest: ") && paras3[0].includes("Added middleware guard tests"));
    assert.ok(paras3[1].startsWith("Turn 2: ") && paras3[1].includes("session timeout defaults"));
    assert.ok(paras3[2].startsWith("Turn 1: ") && paras3[2].includes("Reviewed the auth schema"));
    assert.equal(containsBmadJargon(focusText3), false, "Flow 8: Current Focus must strip BMAD jargon across turns");
    assert.equal(/\*\*|`|\/bmad-/.test(focusText3), false, "Flow 8: Current Focus must strip markdown & slash commands");

    // 4. Accumulate a 4th turn via hooks and trigger a real 5s poll to verify live latest-first update.
    const pollInterval = panel.intervalCallbacks.find((c) => c.delay === 5000);
    assert.ok(pollInterval, "Flow 8: 5000ms background poll interval must be registered");

    const runBackgroundPoll = async () => {
      const before = panel.outboundMessages.filter((m) => m.params?.name === "bmad_get_state").length;
      pollInterval.fn();
      await panel.waitForCondition(
        () =>
          panel.outboundMessages.filter((m) => m.params?.name === "bmad_get_state").length > before &&
          hooks.getIsRefreshing() === false
      );
    };

    const up4 = await runHookRunner({
      workspaceRoot: ws.root,
      mode: "user-prompt",
      env: { ZCODE_SESSION_ID: sessionId },
      payload: { prompt: "Summarize token rotation readiness" }
    });
    assertSingleJsonObjectStdout(up4);
    const stop4 = await runHookRunner({
      workspaceRoot: ws.root,
      mode: "stop",
      env: { ZCODE_SESSION_ID: sessionId },
      payload: { last_assistant_message: "Confirmed token rotation readiness across all modules." }
    });
    assertSingleJsonObjectStdout(stop4);

    await runBackgroundPoll();

    const focusText4 = panel.elements.get("currentFocusText").textContent;
    const paras4 = focusText4.split("\n\n");
    assert.equal(paras4.length, 4, "Flow 8: 4th turn must append to whole-conversation focus on 5s poll");
    assert.ok(paras4[0].startsWith("Latest: ") && paras4[0].includes("Confirmed token rotation readiness"));
    assert.ok(paras4[1].startsWith("Turn 3: ") && paras4[1].includes("Added middleware guard tests"));
    assert.ok(paras4[2].startsWith("Turn 2: ") && paras4[2].includes("session timeout defaults"));
    assert.ok(paras4[3].startsWith("Turn 1: ") && paras4[3].includes("Reviewed the auth schema"));

    // 5. Work tab: individual collapses + Collapse All / Expand All + 5s poll persistence without opening overlays.
    const btnWorkAll = panel.elements.get("btnCollapseAllWork");
    assert.equal(btnWorkAll.textContent, "▸ Collapse All");
    assert.equal(btnWorkAll.getAttribute("aria-pressed"), "false");

    const btnFocusToggle = panel.elements.get("btnToggleFocusHero");
    btnFocusToggle.dispatchEvent({ type: "click", target: btnFocusToggle, bubbles: true });
    assert.equal(panel.elements.get("currentFocusBody").style.display, "none");
    assert.equal(btnFocusToggle.getAttribute("aria-expanded"), "false");
    assert.equal(hooks.isOverlayOpen(), false, "Flow 8: collapsing Current Focus must not open overlay");

    const rec0Collapse = panel.elements.get("rec-collapse-0");
    rec0Collapse.focus();
    rec0Collapse.dispatchEvent({ type: "click", target: rec0Collapse, bubbles: true });
    assert.equal(panel.elements.get("rec-body-0").style.display, "none");
    assert.equal(panel.elements.get("rec-collapse-0").getAttribute("aria-expanded"), "false");
    assert.equal(hooks.isOverlayOpen(), false, "Flow 8: collapsing recommendation card must not open Action Window");
    assert.equal(panel.getActiveElement()?.id, "rec-collapse-0", "Flow 8: focus stays on rec collapse button");

    btnWorkAll.dispatchEvent({ type: "click", target: btnWorkAll, bubbles: true });
    assert.equal(panel.elements.get("currentFocusBody").style.display, "none");
    assert.equal(panel.elements.get("rec-body-0").style.display, "none");
    assert.equal(panel.elements.get("btnDisclosureAiNotes").getAttribute("aria-expanded"), "false");
    assert.equal(panel.elements.get("btnDisclosureModelsProviders").getAttribute("aria-expanded"), "false");
    assert.equal(btnWorkAll.textContent, "▾ Expand All");
    assert.equal(btnWorkAll.getAttribute("aria-pressed"), "true");

    await runBackgroundPoll();
    assert.equal(panel.elements.get("currentFocusBody").style.display, "none", "Flow 8: collapsed Work hero survives 5s poll");
    assert.equal(panel.elements.get("rec-body-0").style.display, "none", "Flow 8: collapsed rec card survives 5s poll");
    assert.equal(btnWorkAll.textContent, "▾ Expand All");

    btnWorkAll.dispatchEvent({ type: "click", target: btnWorkAll, bubbles: true });
    assert.equal(panel.elements.get("currentFocusBody").style.display, "block");
    assert.equal(panel.elements.get("rec-body-0").style.display, "block");
    assert.equal(panel.elements.get("btnDisclosureAiNotes").getAttribute("aria-expanded"), "true");
    assert.equal(panel.elements.get("btnDisclosureModelsProviders").getAttribute("aria-expanded"), "true");
    assert.equal(btnWorkAll.textContent, "▸ Collapse All");
    assert.equal(btnWorkAll.getAttribute("aria-pressed"), "false");

    // 6. Queue tab: individual spotlight & item collapses + Collapse All / Expand All + 5s poll persistence.
    const tabBtnQueue = panel.elements.get("tabBtnQueue");
    tabBtnQueue.dispatchEvent({ type: "click", target: tabBtnQueue, bubbles: true });
    assert.equal(hooks.getActiveTabId(), "queue");

    const btnQueueAll = panel.elements.get("btnCollapseAllQueue");
    assert.equal(btnQueueAll.textContent, "▸ Collapse All");

    const btnSpotlightToggle = panel.elements.get("btnToggleQueueSpotlight");
    assert.ok(btnSpotlightToggle, "Flow 8: active task spotlight collapse toggle must exist");
    btnSpotlightToggle.dispatchEvent({ type: "click", target: btnSpotlightToggle, bubbles: true });
    assert.equal(panel.elements.get("queueSpotlightBody").style.display, "none");
    assert.equal(hooks.isOverlayOpen(), false, "Flow 8: collapsing Queue spotlight must not open Focus View");

    const qCollapse0 = panel.elements.get("q-collapse-0");
    qCollapse0.focus();
    qCollapse0.dispatchEvent({ type: "click", target: qCollapse0, bubbles: true });
    assert.equal(panel.elements.get("q-body-0").style.display, "none");
    assert.equal(hooks.isOverlayOpen(), false, "Flow 8: collapsing Queue item must not open Focus View");
    assert.equal(panel.getActiveElement()?.id, "q-collapse-0", "Flow 8: focus stays on Queue item collapse button");

    btnQueueAll.dispatchEvent({ type: "click", target: btnQueueAll, bubbles: true });
    assert.equal(panel.elements.get("queueControlsBody").style.display, "none");
    assert.equal(panel.elements.get("queueSpotlightBody").style.display, "none");
    assert.equal(panel.elements.get("q-body-0").style.display, "none");
    assert.equal(panel.elements.get("q-body-1").style.display, "none");
    assert.equal(btnQueueAll.textContent, "▾ Expand All");
    assert.equal(btnQueueAll.getAttribute("aria-pressed"), "true");
    assert.equal(hooks.isOverlayOpen(), false);

    await runBackgroundPoll();
    assert.equal(panel.elements.get("queueControlsBody").style.display, "none", "Flow 8: collapsed Queue controls survive 5s poll");
    assert.equal(panel.elements.get("queueSpotlightBody").style.display, "none", "Flow 8: collapsed Queue spotlight survives 5s poll");
    assert.equal(panel.elements.get("q-body-0").style.display, "none", "Flow 8: collapsed Queue item survives 5s poll");
    assert.equal(btnQueueAll.textContent, "▾ Expand All");

    btnQueueAll.dispatchEvent({ type: "click", target: btnQueueAll, bubbles: true });
    assert.equal(panel.elements.get("queueControlsBody").style.display, "block");
    assert.equal(panel.elements.get("queueSpotlightBody").style.display, "block");
    assert.equal(panel.elements.get("q-body-0").style.display, "block");
    assert.equal(panel.elements.get("q-body-1").style.display, "block");
    assert.equal(btnQueueAll.textContent, "▸ Collapse All");

    // 7. Project tab: open artifact diff + individual collapses + Collapse All / Expand All + 5s poll persistence.
    const tabBtnProject = panel.elements.get("tabBtnProject");
    tabBtnProject.dispatchEvent({ type: "click", target: tabBtnProject, bubbles: true });
    assert.equal(hooks.getActiveTabId(), "project");

    const diffBtn = panel.elements.get("artifactsDirectoryList").querySelector(`[data-open-art="${archRel}"]`);
    assert.ok(diffBtn, "Flow 8: Diff button must exist for modified auth architecture doc");
    diffBtn.dispatchEvent({ type: "click", target: diffBtn, bubbles: true });
    await panel.waitForCondition(() =>
      (panel.elements.get("artifactPreviewContent")?.innerHTML || "").includes("Added multi-turn audit requirement")
    );
    assert.equal(panel.elements.get("artifactPreviewCard").style.display, "block");

    const btnProjectAll = panel.elements.get("btnCollapseAllProject");
    assert.equal(btnProjectAll.textContent, "▸ Collapse All");

    const btnToggleFiles = panel.elements.get("btnToggleProjectFiles");
    btnToggleFiles.dispatchEvent({ type: "click", target: btnToggleFiles, bubbles: true });
    assert.equal(panel.elements.get("projectFilesBody").style.display, "none");
    assert.equal(hooks.isOverlayOpen(), false);

    btnProjectAll.dispatchEvent({ type: "click", target: btnProjectAll, bubbles: true });
    assert.equal(panel.elements.get("projectReconcileBody").style.display, "none");
    assert.equal(panel.elements.get("artifactPreviewBody").style.display, "none");
    assert.equal(panel.elements.get("projectFilesBody").style.display, "none");
    assert.equal(hooks.getExpandedPhases().size, 0);
    const collapsedEpicToggles = panel.elements.get("epicsList").querySelectorAll("[data-epic-toggle]");
    assert.ok(collapsedEpicToggles.length > 0);
    assert.ok(collapsedEpicToggles.every((b) => b.getAttribute("aria-expanded") === "false"));
    assert.equal(btnProjectAll.textContent, "▾ Expand All");
    assert.equal(btnProjectAll.getAttribute("aria-pressed"), "true");
    assert.equal(hooks.isOverlayOpen(), false);

    await runBackgroundPoll();
    assert.equal(panel.elements.get("projectReconcileBody").style.display, "none", "Flow 8: collapsed Project reconcile survives 5s poll");
    assert.equal(panel.elements.get("artifactPreviewBody").style.display, "none", "Flow 8: collapsed Artifact preview survives 5s poll");
    assert.equal(panel.elements.get("projectFilesBody").style.display, "none", "Flow 8: collapsed Project files survives 5s poll");
    assert.equal(hooks.getExpandedPhases().size, 0, "Flow 8: collapsed phases survive 5s poll");
    assert.ok(
      panel.elements
        .get("epicsList")
        .querySelectorAll("[data-epic-toggle]")
        .every((b) => b.getAttribute("aria-expanded") === "false"),
      "Flow 8: collapsed epics survive 5s poll"
    );
    assert.equal(btnProjectAll.textContent, "▾ Expand All");

    btnProjectAll.dispatchEvent({ type: "click", target: btnProjectAll, bubbles: true });
    assert.equal(panel.elements.get("projectReconcileBody").style.display, "block");
    assert.equal(panel.elements.get("artifactPreviewBody").style.display, "block");
    assert.equal(panel.elements.get("projectFilesBody").style.display, "block");
    assert.ok(hooks.getExpandedPhases().size > 0);
    assert.ok(
      panel.elements
        .get("epicsList")
        .querySelectorAll("[data-epic-toggle]")
        .every((b) => b.getAttribute("aria-expanded") === "true")
    );
    assert.equal(btnProjectAll.textContent, "▸ Collapse All");
  });
});
