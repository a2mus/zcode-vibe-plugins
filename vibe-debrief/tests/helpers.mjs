import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { PERSONAS, STUDY_GUIDE_LIMITS } from "../scripts/debrief-engine.mjs";

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = resolve(TESTS_DIR, "..");
export const ENGINE_PATH = join(REPO_ROOT, "scripts", "debrief-engine.mjs");
export const MCP_SERVER_PATH = join(REPO_ROOT, "scripts", "mcp-server.mjs");
export const HOOK_RUNNER_PATH = join(REPO_ROOT, "scripts", "hook-runner.mjs");
export const PANEL_HTML_PATH = join(REPO_ROOT, "assets", "panel.html");

function createTempRoot(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function createFileTools(root) {
  return {
    path(...segments) {
      return join(root, ...segments);
    },
    write(relativePath, content = "") {
      const target = join(root, relativePath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content, "utf8");
      return target;
    },
    read(relativePath) {
      return readFileSync(join(root, relativePath), "utf8");
    },
    exists(relativePath) {
      return existsSync(join(root, relativePath));
    }
  };
}

/**
 * Create a disposable workspace with its own .zcode state directory.
 * Call cleanup() in afterEach/after so no temp files survive a test run.
 */
export function createTempWorkspace({ prefix = "vibe-debrief-ws-", files = {} } = {}) {
  const root = createTempRoot(prefix);
  const tools = createFileTools(root);
  const workspace = {
    root,
    ...tools,
    statePath: join(root, ".zcode", "vibe-debrief-state.json"),
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    }
  };
  for (const [relativePath, content] of Object.entries(files)) {
    workspace.write(relativePath, content);
  }
  return workspace;
}

export const ISOLATED_GIT_ENV = {
  // Ignore the developer's global/system config so identity and hooks cannot
  // leak into (or break) the temp repos these tests create.
  GIT_CONFIG_GLOBAL: join(tmpdir(), "vibe-debrief-missing-gitconfig"),
  GIT_CONFIG_SYSTEM: join(tmpdir(), "vibe-debrief-missing-gitconfig"),
  GIT_TERMINAL_PROMPT: "0"
};

function runGitInDir(cwd, args, env = {}) {
  return spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, ...ISOLATED_GIT_ENV, ...env }
  });
}

/**
 * Create a disposable git workspace with a fixed identity and deterministic
 * commit dates. Returns the same shape as createTempWorkspace plus `git()`.
 */
export function createTempGitWorkspace({ prefix = "vibe-debrief-repo-", branch = "main", files = {}, commit = true } = {}) {
  const root = createTempRoot(prefix);
  const tools = createFileTools(root);
  const workspace = {
    root,
    ...tools,
    statePath: join(root, ".zcode", "vibe-debrief-state.json"),
    git(args, env = {}) {
      return runGitInDir(root, args, env);
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    }
  };
  const init = workspace.git(["init", "-q", "-b", branch]);
  assert.equal(init.status, 0, `git init failed: ${init.stderr}`);
  assert.equal(workspace.git(["config", "user.email", "tests@vibe-debrief.local"]).status, 0);
  assert.equal(workspace.git(["config", "user.name", "Vibe Debrief Tests"]).status, 0);
  for (const [relativePath, content] of Object.entries(files)) {
    workspace.write(relativePath, content);
  }
  if (commit) {
    const stamp = "2026-01-05T10:00:00+00:00";
    assert.equal(workspace.git(["add", "-A"]).status, 0);
    const result = workspace.git(["commit", "-qm", "initial commit"], {
      GIT_AUTHOR_DATE: stamp,
      GIT_COMMITTER_DATE: stamp
    });
    assert.equal(result.status, 0, `git commit failed: ${result.stderr}`);
  }
  return workspace;
}

/**
 * Create a disposable home directory for ZCODE_HOME_DIR tests.
 * providerConfig / setting / credentials are written to <home>/.zcode/v2/.
 */
export function createTempHome({
  prefix = "vibe-debrief-home-",
  fixtures = {},
  providerConfig = null,
  setting = null,
  credentials = null
} = {}) {
  const root = createTempRoot(prefix);
  const tools = createFileTools(root);
  const zcodeV2Dir = join(root, ".zcode", "v2");
  const memoryProjectsRoot = join(root, ".zcode", "cli", "memories", "projects");
  mkdirSync(zcodeV2Dir, { recursive: true });
  mkdirSync(memoryProjectsRoot, { recursive: true });

  const home = {
    root,
    ...tools,
    env: { ZCODE_HOME_DIR: root },
    zcodeV2Dir,
    memoryProjectsRoot,
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    }
  };

  for (const [relativePath, content] of Object.entries(fixtures)) {
    home.write(relativePath, content);
  }
  if (providerConfig !== null) {
    home.write(".zcode/v2/provider_config.json", JSON.stringify(providerConfig, null, 2));
  }
  if (setting !== null) {
    home.write(".zcode/v2/setting.json", JSON.stringify(setting, null, 2));
  }
  if (credentials !== null) {
    home.write(".zcode/v2/credentials.json", JSON.stringify(credentials, null, 2));
  }
  return home;
}

/**
 * Create one disposable workspace and home pair. Tests that touch both the
 * workspace state file and ZCode home data (memory, model discovery) use this
 * so a single cleanup() removes both roots in a fixed order.
 */
export function createTempFixture({
  workspace: workspaceOptions = {},
  home: homeOptions = {}
} = {}) {
  const workspace = createTempWorkspace(workspaceOptions);
  const home = createTempHome(homeOptions);
  return {
    workspace,
    home,
    cleanup() {
      workspace.cleanup();
      home.cleanup();
    }
  };
}

/**
 * Normalize a workspace path the same way resolveZCodeMemoryDirectory() does,
 * so tests can predict the isolated memory directory without duplicating rules.
 */
export function workspaceSlug(workspaceRoot) {
  return basename(workspaceRoot).toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
}

/** Predict the home-backed memory directory for a temp workspace. */
export function memoryDirectoryFor(home, workspaceRoot) {
  return join(home.memoryProjectsRoot, workspaceSlug(workspaceRoot), "memory");
}

/**
 * Build a complete debrief fixture. Override only the fields the test exercises;
 * ensureDebriefEnriched() fills any remaining diagram/proof defaults.
 */
export function buildDebriefFixture(overrides = {}) {
  return {
    id: "fixture-debrief",
    createdAt: "2026-01-01T00:00:00.000Z",
    responseType: "implementation",
    persona: "vibe-mentor",
    tldrHeadline: "Add one safe panel view.",
    realWorldAnalogy: "Think of a clear dashboard.",
    implementationReport: {
      objective: "Add one panel view.",
      planAndWhy: "Keep the change small.",
      result: "The view renders.",
      consequences: "No breaking change."
    },
    bugReport: {
      cause: "The token was undefined.",
      plan: "Guard the token.",
      succeeded: "yes",
      successSummary: "The fix holds.",
      consequences: "No side effects."
    },
    proofClaims: [
      { claim: "Tests pass.", evidence: "node --test tests/", status: "verified" }
    ],
    uncertaintyAudit: [
      { area: "Edge cases", reason: "Check empty input.", riskLevel: "medium" }
    ],
    verificationChecklist: [
      { id: "chk-fixture-1", text: "Run the suite.", source: "CLI", risk: "low", checked: false }
    ],
    visualFlow: [
      { step: "1", title: "Objective", subtitle: "Goal", status: "done" },
      { step: "2", title: "Build", subtitle: "Change", status: "done" },
      { step: "3", title: "Verify", subtitle: "Check", status: "done" },
      { step: "4", title: "Ship", subtitle: "Result", status: "active" }
    ],
    diagram: {
      diagramType: "architecture",
      title: "Fixture Flow",
      nodes: [
        {
          id: "n1",
          label: "Input",
          sublabel: "Prompt",
          role: "Input",
          file: "",
          risk: "low",
          status: "done"
        },
        {
          id: "n2",
          label: "Engine",
          sublabel: "Transform",
          role: "Core Logic / Service",
          file: "scripts/debrief-engine.mjs",
          risk: "medium",
          status: "active"
        }
      ],
      edges: [{ from: "n1", to: "n2", stepNumber: 1, label: "Feeds", risk: "low" }]
    },
    touchedFiles: [],
    complexity: { level: "simple", score: 1, reason: "Fixture turn" },
    explainerScenes: [],
    ...overrides
  };
}

/**
 * Build a panel-state fixture for HTML export tests. Pass `debrief` to replace
 * the debrief fields; all other keys override the top-level panel state.
 */
export function buildPanelStateFixture({ debrief = {}, ...overrides } = {}) {
  return {
    projectName: "demo-app",
    activePersona: "vibe-mentor",
    ste100Enabled: true,
    turnCount: 1,
    currentDebrief: buildDebriefFixture(debrief),
    ...overrides
  };
}

/**
 * Build one per-surface freshness status object with the full Story 9.2 shape
 * (scripts/live-repo-engine.mjs assessFreshnessSurfaces output): `lock`,
 * `headSha`, `files`, `lockedAt`, `status`, `stale`, `currentLock`,
 * `currentHeadSha`, `headChanged`, `changed`, `unchanged`, `checkedAt`.
 * Overrides replace any field, so tests build live/stale/degraded variants
 * without duplicating the payload contract.
 */
export function buildFreshnessStatusFixture(overrides = {}) {
  return {
    lock: "3fa1c2d9",
    headSha: "8f2c11d4e5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0",
    files: { "scripts/live-repo-engine.mjs": "aa51bb20" },
    lockedAt: "2026-01-01T00:00:00.000Z",
    status: "live",
    stale: false,
    currentLock: "3fa1c2d9",
    currentHeadSha: "8f2c11d4e5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0",
    headChanged: false,
    changed: [],
    unchanged: ["scripts/live-repo-engine.mjs"],
    checkedAt: "2026-01-01T00:05:00.000Z",
    ...overrides
  };
}

/**
 * Set env vars for the duration of fn(), then restore the previous values.
 * Always await fn() so restoration cannot race async work. Tests in one file
 * run serially by default; do not enable concurrency for env-mutating cases.
 */
export async function withEnv(overrides, fn) {
  const previous = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    previous.set(key, { present: key in process.env, value: process.env[key] });
    if (value === undefined || value === null) {
      delete process.env[key];
    } else {
      process.env[key] = String(value);
    }
  }
  try {
    return await fn();
  } finally {
    for (const [key, snapshot] of previous) {
      if (snapshot.present) {
        process.env[key] = snapshot.value;
      } else {
        delete process.env[key];
      }
    }
  }
}

/** Point ZCODE_HOME_DIR at a temp home for the duration of fn(). */
export function withZCodeHomeDir(homeOrPath, fn) {
  const root = typeof homeOrPath === "string" ? homeOrPath : homeOrPath.root;
  return withEnv({ ZCODE_HOME_DIR: root }, fn);
}

/** Extract the first <style> block body from a self-contained HTML asset. */
export function extractStyleContent(html) {
  const match = html.match(/<style>([\s\S]*?)<\/style>/);
  assert.ok(match, "HTML asset must contain a <style> block");
  return match[1];
}

/** Extract the first inline <script> block body from a self-contained HTML asset. */
export function extractInlineScript(html) {
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, "HTML asset must contain an inline <script> block");
  return match[1];
}

/**
 * Parse every `--token: value;` declaration inside the first CSS block matching
 * selectorPattern (capture group 1 must be the block body). Handles both
 * one-per-line and compact multi-declaration lines.
 */
export function parseCssBlockVars(css, selectorPattern) {
  const match = css.match(selectorPattern);
  assert.ok(match, `Expected CSS block matching ${selectorPattern}`);
  const vars = {};
  for (const decl of match[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[decl[1]] = decl[2].trim();
  }
  return vars;
}

/** Resolve single-hop `var(--token)` aliases against a parsed CSS variable table. */
export function resolveCssAliases(vars) {
  const resolved = { ...vars };
  for (let pass = 0; pass < 3; pass++) {
    for (const [k, v] of Object.entries(resolved)) {
      const m = v.match(/^var\((--[a-z0-9-]+)\)$/i);
      if (m && resolved[m[1]]) {
        resolved[k] = resolved[m[1]];
      }
    }
  }
  return resolved;
}

function relativeLuminance(hex) {
  const clean = hex.replace("#", "").slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const c = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio between two 6-digit hex colors. */
export function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function splitLines(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .filter((line) => line.length > 0);
}

/** Turn JSON-RPC message objects (or raw line strings) into stdin input. */
export function toJsonLines(messages = []) {
  const list = Array.isArray(messages) ? messages : [messages];
  if (list.length === 0) return "";
  return `${list.map((message) => (typeof message === "string" ? message : JSON.stringify(message))).join("\n")}\n`;
}

/** Parse newline-delimited JSON, failing with the offending line number. */
export function parseJsonLines(text, label = "stdout") {
  return splitLines(text).map((line, index) => {
    try {
      return JSON.parse(line);
    } catch {
      throw new Error(`${label} line ${index + 1} is not valid JSON: ${JSON.stringify(line)}`);
    }
  });
}

export function readJsonFile(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

/**
 * Spawn one Node process with optional stdin, capture both streams, and return
 * exit metadata. The runner never uses a shell, so args stay untouched on Windows.
 */
export function runNodeProcess({
  args = [],
  input = "",
  cwd = REPO_ROOT,
  env = {},
  timeoutMs = 20000
} = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    let timer = null;

    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      callback(value);
    };

    timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => finish(rejectPromise, error));
    child.on("close", (exitCode, signal) => {
      const result = {
        exitCode,
        signal,
        timedOut,
        stdout,
        stderr,
        stdoutLines: splitLines(stdout),
        stderrLines: splitLines(stderr)
      };
      if (timedOut) {
        finish(
          rejectPromise,
          new Error(
            `Process timed out after ${timeoutMs}ms: node ${args.join(" ")}\nstdout:\n${stdout}\nstderr:\n${stderr}`
          )
        );
        return;
      }
      finish(resolvePromise, result);
    });

    // The child can exit before reading stdin; ignore EPIPE for that race.
    child.stdin.on("error", () => {});
    child.stdin.end(input === undefined || input === null ? "" : String(input));
  });
}

/** Spawn the stdio MCP server and feed line-delimited JSON-RPC messages. */
export function runMcpServer({ messages = [], env = {}, cwd = REPO_ROOT, timeoutMs = 20000 } = {}) {
  return runNodeProcess({
    args: [MCP_SERVER_PATH],
    input: toJsonLines(messages),
    cwd,
    env,
    timeoutMs
  });
}

/** Spawn the hook runner for one lifecycle mode with a JSON payload on stdin. */
export function runHookRunner(
  mode = "session-start",
  payload = {},
  { env = {}, cwd = REPO_ROOT, timeoutMs = 20000 } = {}
) {
  const input = (typeof payload === "string" ? payload : JSON.stringify(payload ?? {})).replace(
    /\r?\n+$/,
    ""
  );
  return runNodeProcess({
    args: [HOOK_RUNNER_PATH, mode],
    input: `${input}\n`,
    cwd,
    env: {
      // Keep stop-mode tests hermetic: an ambient AI key would trigger a live
      // network call. Explicit per-test values still win over these defaults.
      VIBE_DEBRIEF_OPENAI_KEY: "",
      OPENAI_API_KEY: "",
      ...env
    },
    timeoutMs
  });
}

// ---------------------------------------------------------------------------
// Story 14.1 — changeInspector fluff lint (RULE-2) & anchor resolver (FR-7)
//
// Pure helpers, deliberately free of node:test registration so any suite
// (change-inspector, transports-and-sync, Epic 18 acceptance) can import and
// re-export them without double-running tests.
// ---------------------------------------------------------------------------

const CI_LINT_FILLER = [
  { name: "generic-filler", re: /\bvarious\s+(?:changes|updates|improvements|fixes)\b/i },
  { name: "generic-filler", re: /\bimproves?\s+overall\s+(?:code\s+)?quality\b/i },
  { name: "generic-filler", re: /\bupdates?\s+the\s+codebase\s+accordingly\b/i },
  { name: "generic-filler", re: /\bas\s+discussed\s+(?:in\s+chat|earlier|previously)\b/i },
  { name: "generic-filler", re: /\bwork\s+in\s+progress\b/i },
  { name: "generic-filler", re: /\bplaceholder\b/i },
  { name: "generic-filler", re: /\brefactored?\s+(?:the\s+)?logic\s+cleanly\b/i },
  { name: "generic-filler", re: /\bcleanly\s+refactored?\b/i },
  { name: "generic-filler", re: /\bmisc(?:ellaneous)?\s+(?:fixes|changes|updates)\b/i },
  { name: "generic-filler", re: /\bmade\s+(?:various|some)\s+updates\b/i }
];

const CI_LINT_JARGON = [
  { name: "c3-jargon", re: /\bste[-\s]?80\b/i },
  { name: "c3-jargon", re: /\b(?:asd-)?ste[-\s]?100\b/i },
  { name: "c3-jargon", re: /\brungs?\b/i },
  { name: "c3-jargon", re: /\bdecoder\b/i },
  { name: "c3-jargon", re: /\bdebrief\b/i },
  { name: "c3-jargon", re: /\bflowdiff\b/i },
  { name: "c3-jargon", re: /\beli5\b/i },
  { name: "persona", re: /\bvibe[-\s]?mentor\b/i },
  { name: "persona", re: /\bvisual[-\s]?mapper\b/i },
  { name: "persona", re: /\bindie[-\s]?founder\b/i },
  { name: "persona", re: /\bvisual\s+thinker\b/i },
  { name: "persona", re: /\bvibe-?coder\s+buddy\b/i },
  { name: "persona", re: /\bship\s*&\s*scale\b/i },
  { name: "persona", re: /\beveryday\s+analogy\b/i }
];

/** "Diff"-as-label is banned in label/verb copy, not in quoted repo content. */
const CI_LINT_LABEL_JARGON = [{ name: "diff-as-label", re: /\bdiffs?\b/i }];

/**
 * RULE-2 fluff lint for the changeInspector payload. Scans every non-code
 * copy field (badge label, notch labels, Plain Why headline and bullet
 * label/text, Concrete Flow node label/sublabel and edge verb) against:
 * (1) banned generic filler regexes, (2) C3 banned jargon and persona
 * names, (3) "Diff"-as-label in label/verb fields, and (4) a structural
 * repo-noun grounding check requiring every Plain Why bullet on a non-empty
 * payload to mention at least one concrete file path, basename, directory
 * segment, or changed symbol present in the change.
 *
 * Returns a list of violations ({ rule, field, excerpt }); an empty list
 * means all notch copy passed.
 *
 * @param {object} payload
 * @returns {Array<{ rule: string, field: string, excerpt: string }>}
 */
export function lintChangeInspectorCopy(payload) {
  const violations = [];
  const p = payload && typeof payload === "object" ? payload : {};
  const notches = p.notches && typeof p.notches === "object" ? p.notches : {};
  const plainWhy = notches.plainWhy && typeof notches.plainWhy === "object" ? notches.plainWhy : {};
  const concreteFlow =
    notches.concreteFlow && typeof notches.concreteFlow === "object" ? notches.concreteFlow : {};
  const exactCode = notches.exactCode && typeof notches.exactCode === "object" ? notches.exactCode : {};
  const badge = p.badge && typeof p.badge === "object" ? p.badge : {};

  const textFields = [];
  const labelFields = [];
  if (typeof badge.label === "string") labelFields.push(["badge.label", badge.label]);
  for (const [key, notch] of [
    ["plainWhy", plainWhy],
    ["concreteFlow", concreteFlow],
    ["exactCode", exactCode]
  ]) {
    if (typeof notch.label === "string") labelFields.push([`notches.${key}.label`, notch.label]);
  }
  if (typeof plainWhy.headline === "string") {
    textFields.push(["notches.plainWhy.headline", plainWhy.headline]);
  }
  (Array.isArray(plainWhy.bullets) ? plainWhy.bullets : []).forEach((b, i) => {
    if (b && typeof b.label === "string") labelFields.push([`notches.plainWhy.bullets[${i}].label`, b.label]);
    if (b && typeof b.text === "string") textFields.push([`notches.plainWhy.bullets[${i}].text`, b.text]);
  });
  (Array.isArray(concreteFlow.nodes) ? concreteFlow.nodes : []).forEach((n, i) => {
    if (n && typeof n.label === "string") labelFields.push([`notches.concreteFlow.nodes[${i}].label`, n.label]);
    if (n && typeof n.sublabel === "string") labelFields.push([`notches.concreteFlow.nodes[${i}].sublabel`, n.sublabel]);
  });
  (Array.isArray(concreteFlow.edges) ? concreteFlow.edges : []).forEach((e, i) => {
    if (e && typeof e.verb === "string") labelFields.push([`notches.concreteFlow.edges[${i}].verb`, e.verb]);
  });

  const patterns = [...CI_LINT_FILLER, ...CI_LINT_JARGON];
  const scan = (fields, extraPatterns) => {
    for (const [field, value] of fields) {
      for (const { name, re } of extraPatterns ? [...patterns, ...extraPatterns] : patterns) {
        const m = value.match(re);
        if (m) {
          const start = Math.max(0, (m.index || 0) - 20);
          violations.push({
            rule: name,
            field,
            excerpt: value.slice(start, (m.index || 0) + m[0].length + 20)
          });
        }
      }
    }
  };
  scan(textFields);
  scan(labelFields, CI_LINT_LABEL_JARGON);

  // Structural grounding: bullets must name a concrete repo noun from the
  // change set (file path, basename, basename-without-extension, directory
  // segment, or changed symbol). Empty payloads have nothing to ground.
  const nouns = new Set();
  const addNoun = (v) => {
    const s = String(v === undefined || v === null ? "" : v).trim().toLowerCase();
    if (s) nouns.add(s);
  };
  for (const f of Array.isArray(exactCode.files) ? exactCode.files : []) {
    if (!f || typeof f.filePath !== "string") continue;
    addNoun(f.filePath);
    const base = f.filePath.split("/").pop();
    addNoun(base);
    addNoun(base.replace(/\.[^.]+$/, ""));
    for (const seg of f.filePath.split("/")) addNoun(seg);
    if (typeof f.origPath === "string" && f.origPath) {
      addNoun(f.origPath);
      addNoun(f.origPath.split("/").pop());
    }
  }
  for (const n of Array.isArray(concreteFlow.nodes) ? concreteFlow.nodes : []) {
    if (n && typeof n.symbol === "string") addNoun(n.symbol);
  }
  const hasContent =
    (Array.isArray(plainWhy.bullets) && plainWhy.bullets.length > 0) ||
    (Array.isArray(exactCode.files) && exactCode.files.length > 0) ||
    (Array.isArray(concreteFlow.nodes) && concreteFlow.nodes.length > 0);
  if (hasContent && nouns.size > 0) {
    (Array.isArray(plainWhy.bullets) ? plainWhy.bullets : []).forEach((b, i) => {
      const text = String(b && b.text ? b.text : "").toLowerCase();
      const grounded = [...nouns].some((noun) => text.includes(noun));
      if (!grounded) {
        violations.push({
          rule: "ungrounded-bullet",
          field: `notches.plainWhy.bullets[${i}].text`,
          excerpt: String(b && b.text ? b.text : "")
        });
      }
    });
  }
  return violations;
}

/** On-disk 1-based line count, tolerating CRLF and a trailing newline. */
export function onDiskLineCount(content) {
  const raw = String(content).split(/\r?\n/);
  return String(content).endsWith("\n")
    ? Math.max(1, raw.length - 1)
    : Math.max(1, raw.length);
}

/**
 * FR-7 assertion used by the inspector suites: collect every anchor object in
 * a changeInspector payload (bullets, nodes, edges, exactCode files and hunks,
 * top-level registry) and fail unless each one names a workspace-contained
 * file whose on-disk line count covers the 1-based line.
 */
export function assertChangeInspectorAnchorsResolve(root, payload, label = "changeInspector") {
  const found = [];
  const requireAnchor = (a, where) => {
    assert.ok(
      a && typeof a === "object" && !Array.isArray(a),
      `${label}: ${where} must carry a non-null anchor object`
    );
    found.push({ anchor: a, where });
  };
  const notches = payload.notches || {};
  const plainWhy = notches.plainWhy || {};
  const concreteFlow = notches.concreteFlow || {};
  const exactCode = notches.exactCode || {};
  for (const b of plainWhy.bullets || []) requireAnchor(b.anchor, `bullet ${b.id}`);
  for (const n of concreteFlow.nodes || []) requireAnchor(n.anchor, `node ${n.id}`);
  for (const e of concreteFlow.edges || []) requireAnchor(e.anchor, `edge ${e.id}`);
  for (const f of exactCode.files || []) {
    if (f.existsOnDisk !== false && !f.isBinary) {
      requireAnchor(f.anchor, `file ${f.filePath}`);
      for (const h of f.hunks || []) requireAnchor(h.anchor, `hunk ${f.filePath} ${h.header}`);
    } else if (f.anchor && typeof f.anchor === "object") {
      found.push({ anchor: f.anchor, where: `file ${f.filePath}` });
    }
  }
  (payload.anchors || []).forEach((a, i) => requireAnchor(a, `anchors[${i}]`));

  assert.ok(found.length > 0, `${label}: payload must carry at least one anchor`);
  const resolvedRoot = resolve(root);
  for (const { anchor, where } of found) {
    assert.equal(typeof anchor.filePath, "string", `${label}: ${where} anchor.filePath must be a string`);
    assert.ok(anchor.filePath.length > 0, `${label}: ${where} anchor.filePath must be non-empty`);
    assert.ok(!anchor.filePath.includes("\0"), `${label}: ${where} anchor.filePath must not contain NUL`);
    assert.ok(!isAbsolute(anchor.filePath), `${label}: ${where} anchor.filePath must be relative`);
    const resolvedTarget = resolve(resolvedRoot, anchor.filePath);
    const rel = relative(resolvedRoot, resolvedTarget);
    assert.ok(
      rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel),
      `${label}: ${where} anchor.filePath ${anchor.filePath} must stay inside workspace`
    );
    const posixRel = rel.replace(/\\/g, "/");
    assert.ok(
      posixRel !== ".zcode" && !posixRel.startsWith(".zcode/"),
      `${label}: ${where} anchor.filePath ${anchor.filePath} must not target .zcode/`
    );
    assert.equal(typeof anchor.ref, "string", `${label}: ${where} anchor.ref must be a string`);
    assert.ok(Number.isSafeInteger(anchor.line) && anchor.line >= 1, `${label}: ${where} anchor.line must be >= 1`);
    assert.equal(
      anchor.ref,
      `${anchor.filePath}:${anchor.line}`,
      `${label}: ${where} anchor.ref must match filePath:line`
    );
    const content = readFileSync(resolvedTarget, "utf8");
    const lineCount = onDiskLineCount(content);
    assert.ok(
      anchor.line <= lineCount,
      `${label}: ${where} anchor ${anchor.ref} must be within the ${lineCount} on-disk lines`
    );
    const lineText = content.split(/\r?\n/)[anchor.line - 1];
    assert.notEqual(lineText, undefined, `${label}: ${where} anchor ${anchor.ref} must exist on disk`);
  }
  return found.length;
}

const CURATOR_C3_BANNED_COPY = [
  { name: "c3-jargon", re: /\bste[-\s]?80\b/i },
  { name: "c3-jargon", re: /\b(?:asd-)?ste[-\s]?100\b/i },
  { name: "c3-jargon", re: /\brungs?\b/i },
  { name: "c3-jargon", re: /\bdecoder\b/i },
  { name: "c3-jargon", re: /\bdebrief\b/i },
  { name: "c3-jargon", re: /\bflowdiff\b/i },
  { name: "c3-jargon", re: /\beli5\b/i },
  { name: "c3-jargon", re: /\bdiffs?\b/i },
  { name: "persona", re: /\bvibe[-\s]?mentor\b/i },
  { name: "persona", re: /\bvisual[-\s]?mapper\b/i },
  { name: "persona", re: /\bindie[-\s]?founder\b/i },
  { name: "generic-filler", re: /\bvarious\s+(?:changes|updates|improvements|fixes)\b/i },
  { name: "generic-filler", re: /\bplaceholder\b/i },
  { name: "generic-filler", re: /\bas\s+discussed\s+(?:in\s+chat|earlier)\b/i }
];

/**
 * SM-4 & C3 linter for buildCuratorStory payloads (Story 15.2 & Epic 18).
 * Enforces 1..2 sentences per beat, <= 22 words/sentence, <= 66 total words,
 * estimatedReadSeconds <= 22, zero C3 banned terms/filler outside real
 * identifier tokens, and real Study Guide cardId cross-links.
 */
export function lintCuratorStory(story, guide = null) {
  const violations = [];
  if (!story || typeof story !== "object" || !story.beats || typeof story.beats !== "object") {
    violations.push({ rule: "missing-beats", field: "beats", excerpt: "missing curator story beats" });
    return violations;
  }

  const beats = story.beats;
  const beatKeys = ["whyItExists", "conceptTechnique", "connectsTo"];

  const identifierTokens = new Set();
  const addToken = (v) => {
    if (typeof v === "string" && v.trim()) {
      identifierTokens.add(v.trim());
      identifierTokens.add(basename(v.trim()));
    }
  };
  addToken(story.target?.filePath);
  addToken(story.target?.symbol);
  for (const a of Array.isArray(story.anchors) ? story.anchors : []) {
    addToken(a?.filePath);
    addToken(a?.symbol);
  }
  for (const n of Array.isArray(beats.connectsTo?.neighbors) ? beats.connectsTo.neighbors : []) {
    addToken(n?.filePath);
    addToken(n?.label);
  }
  const matchedCard =
    guide && Array.isArray(guide.cards) && beats.conceptTechnique?.cardId
      ? guide.cards.find((c) => c && c.id === beats.conceptTechnique.cardId)
      : null;
  if (matchedCard) {
    for (const s of matchedCard.symbols || []) addToken(s);
    for (const f of matchedCard.relatedFiles || []) addToken(f);
  }
  const sortedTokens = [...identifierTokens].sort((a, b) => b.length - a.length);

  let totalWords = 0;
  for (const key of beatKeys) {
    const beat = beats[key];
    const text = String(beat?.text || "").trim();
    const sentences = text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length < 1 || sentences.length > 2) {
      violations.push({
        rule: "beat-sentence-count",
        field: `beats.${key}.text`,
        excerpt: `${sentences.length} sentences: ${text}`
      });
    }
    for (const s of sentences) {
      const words = s.split(/\s+/).filter(Boolean).length;
      if (words > 22) {
        violations.push({
          rule: "sentence-length",
          field: `beats.${key}.text`,
          excerpt: `${words} words: ${s}`
        });
      }
    }
    totalWords += text ? text.split(/\s+/).filter(Boolean).length : 0;

    let scrubbed = text;
    for (const tok of sortedTokens) {
      scrubbed = scrubbed.split(tok).join(" ");
    }
    for (const { name, re } of CURATOR_C3_BANNED_COPY) {
      if (re.test(scrubbed)) {
        violations.push({ rule: name, field: `beats.${key}.text`, excerpt: text });
      }
    }
  }

  if (totalWords > 66) {
    violations.push({
      rule: "total-word-budget",
      field: "metrics.totalWords",
      excerpt: `${totalWords} total words exceeds 66`
    });
  }
  if (!story.metrics || typeof story.metrics.estimatedReadSeconds !== "number" || story.metrics.estimatedReadSeconds > 22) {
    violations.push({
      rule: "read-seconds-budget",
      field: "metrics.estimatedReadSeconds",
      excerpt: `estimatedReadSeconds=${story.metrics?.estimatedReadSeconds}`
    });
  }
  if (story.metrics?.withinBound !== true) {
    violations.push({
      rule: "within-bound-flag",
      field: "metrics.withinBound",
      excerpt: `withinBound=${story.metrics?.withinBound}`
    });
  }

  const cardId = beats.conceptTechnique?.cardId ?? null;
  if (cardId !== null && guide && Array.isArray(guide.cards)) {
    const existsInGuide = guide.cards.some((c) => c && c.id === cardId);
    if (!existsInGuide) {
      violations.push({
        rule: "invalid-card-link",
        field: "beats.conceptTechnique.cardId",
        excerpt: `cardId=${cardId} not present in guide.cards`
      });
    }
  }

  return violations;
}

/**
 * FR-11 / RULE-1 anchor resolver assertion for buildCuratorStory payloads.
 * Verifies target.anchor, every beat's anchors[], every neighbor's anchor, and
 * flat anchors[] resolve to workspace-contained non-.zcode files with valid
 * 1-based line numbers on disk.
 */
export function assertCuratorStoryAnchorsResolve(root, story, label = "curatorStory") {
  const found = [];
  const collect = (a, where) => {
    assert.ok(
      a && typeof a === "object" && !Array.isArray(a),
      `${label}: ${where} must carry a non-null anchor object`
    );
    found.push({ anchor: a, where });
  };

  if (story?.ok !== false) {
    collect(story?.target?.anchor, "target.anchor");
    for (const key of ["whyItExists", "conceptTechnique", "connectsTo"]) {
      const list = story?.beats?.[key]?.anchors;
      assert.ok(Array.isArray(list) && list.length >= 1, `${label}: beats.${key}.anchors must be non-empty`);
      list.forEach((a, i) => collect(a, `beats.${key}.anchors[${i}]`));
    }
    for (const n of story?.beats?.connectsTo?.neighbors || []) {
      collect(n?.anchor, `neighbor ${n?.filePath}`);
    }
  }
  (story?.anchors || []).forEach((a, i) => collect(a, `anchors[${i}]`));

  if (story?.ok !== false) {
    assert.ok(found.length > 0, `${label}: story must carry at least one anchor`);
  }

  const resolvedRoot = resolve(root);
  for (const { anchor, where } of found) {
    assert.equal(typeof anchor.filePath, "string", `${label}: ${where} anchor.filePath must be string`);
    assert.ok(anchor.filePath.length > 0 && !anchor.filePath.includes("\0"), `${label}: ${where} anchor.filePath invalid`);
    assert.ok(!isAbsolute(anchor.filePath), `${label}: ${where} anchor.filePath must be relative`);
    const resolvedTarget = resolve(resolvedRoot, anchor.filePath);
    const rel = relative(resolvedRoot, resolvedTarget).replace(/\\/g, "/");
    assert.ok(
      rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel),
      `${label}: ${where} anchor ${anchor.filePath} must stay inside workspace`
    );
    assert.ok(
      rel !== ".zcode" && !rel.startsWith(".zcode/"),
      `${label}: ${where} anchor ${anchor.filePath} must not target .zcode/`
    );
    assert.ok(Number.isSafeInteger(anchor.line) && anchor.line >= 1, `${label}: ${where} anchor.line must be >= 1`);
    assert.equal(anchor.ref, `${anchor.filePath}:${anchor.line}`, `${label}: ${where} anchor.ref mismatch`);
    assert.ok(existsSync(resolvedTarget), `${label}: ${where} anchor file missing on disk: ${anchor.filePath}`);
    const content = readFileSync(resolvedTarget, "utf8");
    const lineCount = onDiskLineCount(content);
    assert.ok(
      anchor.line <= lineCount,
      `${label}: ${where} anchor ${anchor.ref} exceeds ${lineCount} on-disk lines`
    );
    const lineText = content.split(/\r?\n/)[anchor.line - 1];
    assert.notEqual(lineText, undefined, `${label}: ${where} anchor ${anchor.ref} line undefined`);
  }

  return found.length;
}

// ---------------------------------------------------------------------------
// Story 16.1 — FR-12 Main-Thread Byte-Identity & Side-Channel Anchor Helpers
// ---------------------------------------------------------------------------

export const MAIN_THREAD_STATE_KEYS = Object.freeze([
  "lastAssistantMessage",
  "lastUserPrompt",
  "lastUserPromptAt",
  "recentTouchedFiles",
  "lastCommandExitZero",
  "lastCommandSummary",
  "agentPublishedThisTurn",
  "turnCount",
  "rhythm",
  "resumeRecap",
  "currentDebrief",
  "history",
  "confirmedLessons",
  "lastSessionAt"
]);

function readRawZCodeFile(resolvedRoot, relPath) {
  const abs = join(resolvedRoot, relPath);
  if (!existsSync(abs)) {
    return { exists: false, buffer: null };
  }
  return { exists: true, buffer: readFileSync(abs) };
}

/**
 * Capture raw bytes of `.zcode/vibe-debrief-state.json`, index/atlas caches,
 * directory entries under `.zcode/`, and the canonical JSON slice of the 14
 * `MAIN_THREAD_STATE_KEYS` for FR-12 byte-identity assertions.
 */
export function snapshotMainThreadState(workspaceRoot) {
  const resolvedRoot = resolve(workspaceRoot);
  const zcodeDir = join(resolvedRoot, ".zcode");
  const zcodeEntries = existsSync(zcodeDir) ? readdirSync(zcodeDir).sort() : [];
  const stateFile = readRawZCodeFile(resolvedRoot, join(".zcode", "vibe-debrief-state.json"));
  const indexFile = readRawZCodeFile(resolvedRoot, join(".zcode", "vibe-debrief-index.json"));
  const atlasFile = readRawZCodeFile(resolvedRoot, join(".zcode", "vibe-debrief-atlas.json"));

  let parsedState = {};
  if (stateFile.exists && stateFile.buffer) {
    parsedState = JSON.parse(stateFile.buffer.toString("utf8"));
  }
  const mainThreadSlice = {};
  for (const key of MAIN_THREAD_STATE_KEYS) {
    mainThreadSlice[key] = Object.hasOwn(parsedState, key) ? { present: true, value: parsedState[key] } : { present: false };
  }

  return {
    workspaceRoot: resolvedRoot,
    zcodeEntries,
    stateFile,
    indexFile,
    atlasFile,
    mainThreadSlice,
    mainThreadJsonBytes: Buffer.from(JSON.stringify(mainThreadSlice), "utf8")
  };
}

/**
 * Assert that main-thread state remained 100% byte-identical between two
 * `snapshotMainThreadState()` captures. With `strictStateFileBytes: true`
 * (default for Story 16.1), also asserts `.zcode/vibe-debrief-state.json`
 * and `.zcode/` directory entries are byte-identical.
 */
export function assertMainThreadStateByteIdentical(
  before,
  after,
  label = "main-thread-state",
  options = {}
) {
  const strictStateFileBytes = options?.strictStateFileBytes !== false;

  assert.equal(
    Buffer.compare(before.mainThreadJsonBytes, after.mainThreadJsonBytes),
    0,
    `${label}: canonical MAIN_THREAD_STATE_KEYS slice changed`
  );

  for (const [field, name] of [
    ["indexFile", ".zcode/vibe-debrief-index.json"],
    ["atlasFile", ".zcode/vibe-debrief-atlas.json"]
  ]) {
    assert.equal(
      before[field].exists,
      after[field].exists,
      `${label}: ${name} existence changed`
    );
    if (before[field].exists) {
      assert.equal(
        Buffer.compare(before[field].buffer, after[field].buffer),
        0,
        `${label}: ${name} raw bytes changed`
      );
    }
  }

  if (strictStateFileBytes) {
    assert.deepEqual(
      before.zcodeEntries,
      after.zcodeEntries,
      `${label}: .zcode/ directory entries changed`
    );
    assert.equal(
      before.stateFile.exists,
      after.stateFile.exists,
      `${label}: .zcode/vibe-debrief-state.json existence changed`
    );
    if (before.stateFile.exists) {
      assert.equal(
        Buffer.compare(before.stateFile.buffer, after.stateFile.buffer),
        0,
        `${label}: .zcode/vibe-debrief-state.json raw bytes changed`
      );
    }
  }
}

/**
 * FR-12 / RULE-1 anchor resolver assertion for side-channel payloads.
 * Verifies every emitted anchor across `result.anchors`, `result.answer.anchors`,
 * `result.scopedContext.artifact.anchor`, `result.scopedContext.facts.anchors`,
 * and `result.scopedContext.facts.neighbors[].anchor` stays inside `root`,
 * excludes `.zcode/`, and resolves to a real 1-based line on disk.
 */
export function assertSideChannelAnchorsResolve(root, result, label = "side-channel") {
  const found = [];
  const collect = (a, where) => {
    assert.ok(
      a && typeof a === "object" && !Array.isArray(a),
      `${label}: ${where} must carry a non-null anchor object`
    );
    found.push({ anchor: a, where });
  };

  const hasResolvableTarget =
    result?.ok !== false &&
    result?.scopeFound !== false &&
    result?.reason !== "empty-question" &&
    (result?.scopedContext?.scopeKind !== "ai-reply" || Boolean(result?.scopedContext?.artifact?.filePath));

  if (hasResolvableTarget) {
    collect(result?.scopedContext?.artifact?.anchor, "scopedContext.artifact.anchor");
    assert.ok(
      Array.isArray(result?.anchors) && result.anchors.length >= 1,
      `${label}: result.anchors must be non-empty`
    );
  }

  (result?.anchors || []).forEach((a, i) => collect(a, `anchors[${i}]`));
  (result?.answer?.anchors || []).forEach((a, i) => collect(a, `answer.anchors[${i}]`));
  (result?.scopedContext?.facts?.anchors || []).forEach((a, i) => collect(a, `scopedContext.facts.anchors[${i}]`));
  for (const n of result?.scopedContext?.facts?.neighbors || []) {
    collect(n?.anchor, `neighbor ${n?.filePath}`);
  }

  const resolvedRoot = resolve(root);
  for (const { anchor, where } of found) {
    assert.equal(typeof anchor.filePath, "string", `${label}: ${where} anchor.filePath must be string`);
    assert.ok(anchor.filePath.length > 0 && !anchor.filePath.includes("\0"), `${label}: ${where} anchor.filePath invalid`);
    assert.ok(!isAbsolute(anchor.filePath), `${label}: ${where} anchor.filePath must be relative`);
    const resolvedTarget = resolve(resolvedRoot, anchor.filePath);
    const rel = relative(resolvedRoot, resolvedTarget).replace(/\\/g, "/");
    assert.ok(
      rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel),
      `${label}: ${where} anchor ${anchor.filePath} must stay inside workspace`
    );
    assert.ok(
      rel !== ".zcode" && !rel.startsWith(".zcode/"),
      `${label}: ${where} anchor ${anchor.filePath} must not target .zcode/`
    );
    assert.ok(Number.isSafeInteger(anchor.line) && anchor.line >= 1, `${label}: ${where} anchor.line must be >= 1`);
    assert.equal(anchor.ref, `${anchor.filePath}:${anchor.line}`, `${label}: ${where} anchor.ref mismatch`);
    assert.ok(existsSync(resolvedTarget), `${label}: ${where} anchor file missing on disk: ${anchor.filePath}`);
    const content = readFileSync(resolvedTarget, "utf8");
    const lineCount = onDiskLineCount(content);
    assert.ok(
      anchor.line <= lineCount,
      `${label}: ${where} anchor ${anchor.ref} exceeds ${lineCount} on-disk lines`
    );
    const lineText = content.split(/\r?\n/)[anchor.line - 1];
    assert.notEqual(lineText, undefined, `${label}: ${where} anchor ${anchor.ref} line undefined`);
  }

  return found.length;
}

// ---------------------------------------------------------------------------
// Story 13.1 — Panel shell C1 & C3 static lint (shared with Epic 18 acceptance)
// ---------------------------------------------------------------------------

const PANEL_SHELL_BANNED_JARGON = [
  { name: "STE-80", pattern: /\bste-?80\b/i },
  { name: "Rungs", pattern: /\brungs?\b/i },
  { name: "Decoder", pattern: /\bdecoder\b/i },
  { name: "Debrief", pattern: /\bdebrief\b/i },
  { name: "FlowDiff", pattern: /\bflowdiff\b/i },
  { name: "Diff-as-label", pattern: /\bdiff\b/i },
  ...PERSONAS.flatMap((persona) => {
    const cleanBadge = String(persona.badge || "")
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .trim();
    const entries = [
      {
        name: `Persona name (${persona.name})`,
        pattern: new RegExp(`\\b${persona.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i")
      }
    ];
    if (cleanBadge) {
      entries.push({
        name: `Persona badge (${cleanBadge})`,
        pattern: new RegExp(`\\b${cleanBadge.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i")
      });
    }
    return entries;
  })
];

const PANEL_SHELL_C1_VIOLATIONS = [
  { name: "eval()", pattern: /\beval\s*\(/ },
  { name: "new Function", pattern: /\bnew\s+Function\b/ },
  { name: "inline on*= handler", pattern: /<[a-z][^>]*\son[a-z]+\s*=/i },
  { name: "external <script src>", pattern: /<script[^>]+src\s*=/i },
  { name: "external <link href>", pattern: /<link[^>]+href\s*=/i },
  { name: "CSS @import", pattern: /@import\b/i },
  { name: "external url(http...)", pattern: /url\(\s*['"]?https?:/i },
  { name: "fetch()", pattern: /\bfetch\s*\(/ },
  { name: "XMLHttpRequest", pattern: /\bXMLHttpRequest\b/ },
  { name: "WebSocket", pattern: /\bWebSocket\b/ },
  { name: "window.zcode", pattern: /\bwindow\.zcode\b/ }
];

const PANEL_SHELL_REMOVED_LEGACY_IDS = [
  "bugStoryboardSection",
  "implStoryboardSection",
  "activePersonaPill",
  "gearPersonaSelect",
  "gearSteToggleBtn",
  "tabsNav",
  "btnDistill",
  "btnXrayToggle"
];

export function extractUserFacingCopy(html) {
  const chunks = [];
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    chunks.push({ source: "<title>", text: titleMatch[1].trim() });
  }

  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyHtml = bodyMatch ? bodyMatch[1] : html;
  const htmlWithoutBlocks = bodyHtml
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");

  for (const attrMatch of htmlWithoutBlocks.matchAll(
    /\b(?:aria-label|title|placeholder|alt)\s*=\s*"([^"]*)"/gi
  )) {
    if (attrMatch[1].trim()) {
      chunks.push({ source: "html-attr", text: attrMatch[1].trim() });
    }
  }

  const visibleText = htmlWithoutBlocks
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (visibleText) {
    chunks.push({ source: "visible-dom-text", text: visibleText });
  }

  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/i);
  if (scriptMatch) {
    const scriptText = scriptMatch[1];
    const uiSinkPatterns = [
      /showToast\(\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /setButtonBusy\([^,]+,\s*true\s*,\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /\.textContent\s*=\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /\.innerHTML\s*=\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /setAttribute\(\s*['"](?:aria-label|title|placeholder)['"]\s*,\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g,
      /(?:visibleLabel|ariaLabel)\s*=\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/g
    ];
    for (const re of uiSinkPatterns) {
      for (const m of scriptText.matchAll(re)) {
        if (m[2].trim()) {
          chunks.push({ source: "script-ui-sink", text: m[2].trim() });
        }
      }
    }
  }

  return chunks;
}

export function lintPanelShell(html, { checkLegacyIds = true } = {}) {
  const violations = [];

  for (const { name, pattern } of PANEL_SHELL_C1_VIOLATIONS) {
    const match = html.match(pattern);
    if (match) {
      violations.push(`C1 violation (${name}): matched ${JSON.stringify(match[0])}`);
    }
  }

  const copyChunks = extractUserFacingCopy(html);
  for (const chunk of copyChunks) {
    for (const { name, pattern } of PANEL_SHELL_BANNED_JARGON) {
      const match = chunk.text.match(pattern);
      if (match) {
        violations.push(
          `C3 jargon violation (${name}) in ${chunk.source}: matched ${JSON.stringify(match[0])}`
        );
      }
    }
  }

  if (checkLegacyIds) {
    for (const legacyId of PANEL_SHELL_REMOVED_LEGACY_IDS) {
      if (new RegExp(`id\\s*=\\s*"${legacyId}"`, "i").test(html)) {
        violations.push(`Legacy Won't-Do element still present: #${legacyId}`);
      }
    }
  }

  return violations;
}

// ---------------------------------------------------------------------------
// Story 13.5 — Agent-contract markdown static lint (shared with Epic 18)
// ---------------------------------------------------------------------------

const AGENT_CONTRACT_HISTORY_HEADING_RE =
  /^(#{1,6})\s+(?:documented\s+)?(?:history|changelog|legacy\s+history|migration\s+history)\b/i;

const BANNED_AGENT_CONTRACT_PATTERNS = [
  { name: "persona", pattern: /\bpersonas?\b/i },
  { name: "proofClaims", pattern: /\bproofClaims\b/i },
  { name: "uncertaintyAudit", pattern: /\buncertaintyAudit\b/i },
  { name: "verificationChecklist", pattern: /\bverificationChecklist\b/i },
  { name: "4 cards / 4-card", pattern: /\b(?:4|four)[\s-]+cards?\b/i },
  { name: "STE-80 / STE-100 / ASD-STE100", pattern: /\b(?:asd-)?ste-?(?:80|100)\b/i },
  { name: "Rungs / 4-Rung", pattern: /\b(?:4-)?rungs?\b/i },
  { name: "Decoder", pattern: /\bdecoder\b/i },
  { name: "bugReport", pattern: /\bbugReport\b/ },
  { name: "implementationReport", pattern: /\bimplementationReport\b/ },
  { name: "explainerScenes", pattern: /\bexplainerScenes\b/ },
  {
    name: "per-turn auto-publish directive",
    pattern: /\b(?:every\s+single\s+`?vibe_debrief_publish`?|after\s+answering\s+a\s+bug\/error\s+or\s+completing\s+an\s+implementation)\b/i
  },
  ...PERSONAS.flatMap((persona) => {
    const escapedId = persona.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedName = persona.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const cleanBadge = String(persona.badge || "")
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .trim();
    const list = [
      { name: `persona id (${persona.id})`, pattern: new RegExp(`\\b${escapedId}\\b`, "i") },
      { name: `persona name (${persona.name})`, pattern: new RegExp(`\\b${escapedName}\\b`, "i") }
    ];
    if (cleanBadge) {
      const escapedBadge = cleanBadge.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      list.push({ name: `persona badge (${cleanBadge})`, pattern: new RegExp(`\\b${escapedBadge}\\b`, "i") });
    }
    return list;
  })
];

export function stripDocumentedHistorySections(markdown) {
  const lines = String(markdown || "").split(/\r?\n/);
  const kept = [];
  let skipLevel = null;

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,6})\s+/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      if (skipLevel !== null && level <= skipLevel) {
        skipLevel = null;
      }
      if (skipLevel === null && AGENT_CONTRACT_HISTORY_HEADING_RE.test(line)) {
        skipLevel = level;
        continue;
      }
    }
    if (skipLevel === null) {
      kept.push(line);
    }
  }

  return kept.join("\n");
}

export function lintAgentContractMarkdown(markdown, label = "<inline>") {
  const activeBody = stripDocumentedHistorySections(markdown);
  const violations = [];
  for (const rule of BANNED_AGENT_CONTRACT_PATTERNS) {
    const match = activeBody.match(rule.pattern);
    if (match) {
      violations.push({
        label,
        rule: rule.name,
        matched: match[0]
      });
    }
  }
  return violations;
}

// ---------------------------------------------------------------------------
// Story 15.1 — Study Guide C3 copy lint & anchor resolver (shared with Epic 18)
// ---------------------------------------------------------------------------

const STUDY_GUIDE_BANNED_COPY = [
  { name: "c3-jargon", re: /\bste[-\s]?80\b/i },
  { name: "c3-jargon", re: /\b(?:asd-)?ste[-\s]?100\b/i },
  { name: "c3-jargon", re: /\brungs?\b/i },
  { name: "c3-jargon", re: /\bdecoder\b/i },
  { name: "c3-jargon", re: /\bdebrief\b/i },
  { name: "c3-jargon", re: /\bflowdiff\b/i },
  { name: "c3-jargon", re: /\beli5\b/i },
  { name: "c3-jargon", re: /\bdiffs?\b/i },
  { name: "persona", re: /\bvibe[-\s]?mentor\b/i },
  { name: "persona", re: /\bvisual[-\s]?mapper\b/i },
  { name: "persona", re: /\bindie[-\s]?founder\b/i },
  { name: "generic-filler", re: /\bvarious\s+(?:changes|updates|improvements|fixes)\b/i },
  { name: "generic-filler", re: /\bplaceholder\b/i },
  { name: "generic-filler", re: /\bas\s+discussed\s+(?:in\s+chat|earlier)\b/i }
];

export function lintStudyGuideCopy(guide) {
  const violations = [];
  const cards = Array.isArray(guide?.cards) ? guide.cards : [];
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const identifierTokens = [
      ...(Array.isArray(c?.relatedFiles) ? c.relatedFiles : []),
      ...(Array.isArray(c?.symbols) ? c.symbols : []),
      ...(Array.isArray(c?.anchors) ? c.anchors.map((a) => a?.filePath).filter(Boolean) : [])
    ]
      .map((t) => String(t || "").trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);

    for (const field of ["title", "category", "summary", "inThisRepo"]) {
      let text = String(c?.[field] || "");
      // Real file paths and symbol anchors are preserved untouched per EXPERIENCE.md
      if (field === "inThisRepo") {
        for (const tok of identifierTokens) {
          text = text.split(tok).join(" ");
        }
      }
      for (const { name, re } of STUDY_GUIDE_BANNED_COPY) {
        if (re.test(text)) {
          violations.push({ rule: name, field: `cards[${i}].${field}`, excerpt: String(c?.[field] || "") });
        }
      }
    }
    const sentences = String(c?.summary || "")
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of sentences) {
      const words = s.split(/\s+/).filter(Boolean).length;
      if (words > 22) {
        violations.push({ rule: "sentence-length", field: `cards[${i}].summary`, excerpt: `${words} words: ${s}` });
      }
    }
  }
  return violations;
}

export function assertStudyGuideAnchorsResolve(root, guide, label = "studyGuide") {
  const resolvedRoot = resolve(root);
  const cards = Array.isArray(guide?.cards) ? guide.cards : [];
  let total = 0;
  for (const card of cards) {
    assert.ok(
      Array.isArray(card.anchors) && card.anchors.length >= 1 && card.anchors.length <= STUDY_GUIDE_LIMITS.maxAnchorsPerCard,
      `${label}: card ${card.id} must carry 1..${STUDY_GUIDE_LIMITS.maxAnchorsPerCard} anchors, got ${card.anchors?.length}`
    );
    for (const anchor of card.anchors) {
      total += 1;
      assert.equal(typeof anchor.filePath, "string", `${label}: anchor.filePath must be string`);
      assert.ok(anchor.filePath.length > 0 && !isAbsolute(anchor.filePath), `${label}: anchor.filePath must be relative`);
      const target = resolve(resolvedRoot, anchor.filePath);
      const rel = relative(resolvedRoot, target).replace(/\\/g, "/");
      assert.ok(rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel), `${label}: anchor escapes root: ${anchor.filePath}`);
      assert.ok(rel !== ".zcode" && !rel.startsWith(".zcode/"), `${label}: anchor must not target .zcode/`);
      assert.ok(Number.isSafeInteger(anchor.line) && anchor.line >= 1, `${label}: anchor.line must be >= 1`);
      assert.equal(anchor.ref, `${anchor.filePath}:${anchor.line}`, `${label}: anchor.ref mismatch`);
      assert.ok(existsSync(target), `${label}: anchor file missing on disk: ${anchor.filePath}`);
      const content = readFileSync(target, "utf8");
      const lineCount = onDiskLineCount(content);
      assert.ok(anchor.line <= lineCount, `${label}: anchor ${anchor.ref} exceeds ${lineCount} on-disk lines`);
      const lineText = content.split(/\r?\n/)[anchor.line - 1];
      assert.notEqual(lineText, undefined, `${label}: anchor ${anchor.ref} line undefined`);
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// Story 13.1 / Epic 18 — Real MCP Server & Cockpit E2E Panel Harness
// ---------------------------------------------------------------------------

export function mcpEnv(workspace, home, extra = {}) {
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
export async function callRealMcpTool(name, args, { workspace, home, env = {} }) {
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
export function createCockpitE2eHarness({
  workspace,
  home,
  initTheme = "dark",
  pushToolResultAfterExport = false,
  reducedMotion = false,
  initialWidth = 460,
  clipboardAvailable = true,
  onToolCall = null,
  extraEnv = {}
}) {
  const panelHtml = readFileSync(PANEL_HTML_PATH, "utf8");
  const elements = new Map();
  let activeElement = null;
  const outboundMessages = [];
  const toolCalls = [];
  const pendingRpcPromises = [];
  const canvasDrawOps = [];
  const copiedTexts = [];
  const spokenUtterances = [];
  let speechCancelCount = 0;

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
    const tagRe = /<(g|div|button|input|span|article|section)\s+([^>]*class="[^"]*(?:diagram-node-group|flow-node|flow-edge|history-item|file-badge|scene-pill|action-chip|choice-item|proof-pill|btn-promote-audit|chk-verify-box|concept-pill|stage1-drawer|popout-btn|stage1-close|file-line-link|code-proof-file|code-proof-hunk|code-proof-line|concept-card|concept-card-pill|concept-mute-btn|concept-muted-pill|concept-card-anchor|curator-file-chip|symbol-chip|recent-change-row|curator-concept-jump|curator-neighbor-link|curator-beat|explain-answer-card|explain-scope-quote|explain-scope-anchor|explain-starter-chip|explain-retry-btn|explain-reply-trigger|explain-trigger-chip|explain-symbol-chip|explain-change-btn|explain-node-btn|explain-history-card)[^"]*"[^>]*)>/gi;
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
      hidden: false,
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

  const panelMarkup = panelHtml.replace(/<script>[\s\S]*?<\/script>/gi, "");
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

  class MockSpeechSynthesisUtterance {
    constructor(text) {
      this.text = String(text ?? "");
      this.onend = null;
      this.onerror = null;
    }
  }

  const sandbox = {
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    performance,
    SpeechSynthesisUtterance: MockSpeechSynthesisUtterance,
    navigator: clipboardAvailable
      ? {
          clipboard: {
            writeText: async (text) => {
              copiedTexts.push(text);
            }
          }
        }
      : {},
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
      innerWidth: initialWidth,
      SpeechSynthesisUtterance: MockSpeechSynthesisUtterance,
      speechSynthesis: {
        speak(utterance) {
          spokenUtterances.push({ text: utterance?.text ?? "", utterance });
        },
        cancel() {
          speechCancelCount += 1;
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
            const invokeTool = async () => {
              if (typeof onToolCall === "function") {
                const intercepted = await onToolCall(msg.params.name, msg.params.arguments || {});
                if (intercepted !== undefined) return intercepted;
              }
              return callRealMcpTool(msg.params.name, msg.params.arguments || {}, { workspace, home, env: extraEnv });
            };
            const p = invokeTool()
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

  vm.runInContext(extractInlineScript(panelHtml), vm.createContext(sandbox));

  return {
    sandbox,
    elements,
    documentElement,
    body,
    outboundMessages,
    toolCalls,
    canvasDrawOps,
    copiedTexts,
    spokenUtterances,
    getSpeechCancelCount: () => speechCancelCount,
    getActiveElement: () => activeElement,
    setViewportWidth(width) {
      sandbox.window.innerWidth = width;
      sandbox.window.dispatchEvent({ type: "resize" });
    },
    dispatchWindowEvent: (event) => sandbox.window.dispatchEvent(event),
    dispatchWindowKeydown: (event) => sandbox.window.dispatchEvent({ type: "keydown", ...event }),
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
 * network/eval issues and inspect Stage 2 / X-Ray / SVG / Canvas / Wide Brief behavior.
 */
export function runStandaloneExportOffline(html) {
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

