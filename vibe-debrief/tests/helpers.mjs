import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
