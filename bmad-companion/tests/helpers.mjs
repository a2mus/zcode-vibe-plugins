import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = resolve(TESTS_DIR, "..");
export const ENGINE_PATH = join(REPO_ROOT, "scripts", "bmad-engine.mjs");
export const MCP_SERVER_PATH = join(REPO_ROOT, "scripts", "mcp-server.mjs");
export const HOOK_RUNNER_PATH = join(REPO_ROOT, "scripts", "hook-runner.mjs");
export const PANEL_HTML_PATH = join(REPO_ROOT, "assets", "panel.html");
export const CHECK_VERSION_SYNC_PATH = join(REPO_ROOT, "scripts", "check-version-sync.mjs");

/**
 * Extract the first inline <script> block body from a self-contained HTML asset.
 */
export function extractInlineScript(html) {
  const match = html.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i);
  assert.ok(match, "HTML asset must contain an inline <script> block");
  return match[1];
}

/**
 * Extract the first inline <style> block body from a self-contained HTML asset.
 */
export function extractStyleContent(html) {
  const match = html.match(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/i);
  assert.ok(match, "HTML asset must contain an inline <style> block");
  return match[1];
}

/**
 * WCAG 2.1 relative luminance calculation for a 6-digit hex color.
 */
export function relativeLuminance(hex) {
  const clean = hex.replace("#", "").slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const c = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG 2.1 contrast ratio between two 6-digit hex colors.
 */
export function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Alpha-blend a foreground color over a background color and return the resulting 6-digit hex color.
 */
export function compositeColor(fgHex, alpha, bgHex) {
  const cleanFg = fgHex.replace("#", "").slice(0, 6);
  const cleanBg = bgHex.replace("#", "").slice(0, 6);
  const fg = [0, 2, 4].map((o) => parseInt(cleanFg.slice(o, o + 2), 16));
  const bg = [0, 2, 4].map((o) => parseInt(cleanBg.slice(o, o + 2), 16));
  const res = fg.map((c, i) => Math.round(alpha * c + (1 - alpha) * bg[i]));
  return "#" + res.map((x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * Create a disposable temp workspace with file helpers and rmSync cleanup.
 */
export function createTempWorkspace({ prefix = "bmad-companion-ws-", files = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const workspace = {
    root,
    statePath: join(root, ".zcode", "bmad-companion", "state.json"),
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
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    }
  };

  for (const [relativePath, content] of Object.entries(files)) {
    workspace.write(relativePath, content);
  }

  return workspace;
}

/**
 * Track disposable temp workspaces within a suite and remove them in LIFO
 * order during afterEach teardown, re-throwing the first error only after all
 * remaining cleanups run.
 */
export function createTempWorkspaceTracker(registerAfterEach) {
  const tracked = [];
  const tracker = {
    create(options) {
      const workspace = createTempWorkspace(options);
      tracked.push(workspace);
      return workspace;
    },
    seed(workspaceOptions, seedOptions) {
      return seedBmadWorkspace(tracker.create(workspaceOptions), seedOptions);
    },
    seedDualMetric(workspaceOptions, seedOptions) {
      return seedDualMetricWorkspace(tracker.create(workspaceOptions), seedOptions);
    },
    cleanup() {
      let firstError = null;
      while (tracked.length > 0) {
        const workspace = tracked.pop();
        try {
          workspace.cleanup();
        } catch (err) {
          if (!firstError) firstError = err;
        }
      }
      if (firstError) throw firstError;
    }
  };

  if (typeof registerAfterEach === "function") {
    registerAfterEach(() => tracker.cleanup());
  }

  return tracker;
}

/**
 * Seed a temp workspace with realistic _bmad-output/ artifacts:
 * planning docs, v6 sprint-status.yaml, v7 initiative + tickets.toml, and story plans.
 */
export function seedBmadWorkspace(
  workspace,
  {
    initiativeSlug = "initiative-demo",
    epicSlug = "epic-core",
    sprintStatus = true,
    includePlanningArtifacts = true,
    includeStoryPlans = true,
    includePassingTestReport = false,
    testReportName = "report-test-suite.md"
  } = {}
) {
  if (includePlanningArtifacts) {
    workspace.write(
      "_bmad-output/planning-artifacts/prd-demo/prd-demo.md",
      `---\ntitle: Demo PRD\nstatus: approved\n---\n\n# Product Requirements\n`
    );
    workspace.write(
      "_bmad-output/planning-artifacts/architecture-demo/architecture-demo.md",
      `---\ntitle: Demo Architecture\nstatus: approved\n---\n\n# Architecture\n`
    );
  }

  if (sprintStatus) {
    workspace.write(
      "_bmad-output/implementation-artifacts/sprint-status.yaml",
      [
        "development_status:",
        "  epic-1: in-progress",
        "  1-1-seed-fixture: backlog",
        "  1-2-verify-scan: in-progress"
      ].join("\n") + "\n"
    );
  }

  const initBase = `_bmad-output/${initiativeSlug}`;
  const epicBase = `${initBase}/tickets/${epicSlug}`;

  workspace.write(
    `${initBase}/${initiativeSlug}.md`,
    `---\ntitle: Demo Initiative\nstatus: in-progress\ncreated: 2026-11-20\n---\n\n# Demo Initiative\n`
  );

  workspace.write(
    `${initBase}/tickets/tickets.toml`,
    [
      "[[epic]]",
      "id = 1",
      `slug = "${epicSlug}"`,
      'title = "Core Verification Epic"',
      'covers = ["R1"]'
    ].join("\n") + "\n"
  );

  workspace.write(
    `${epicBase}/${epicSlug}.md`,
    `---\ntype: epic\ntitle: Core Verification Epic\nstatus: in-progress\n---\n\n# Core Verification Epic\n`
  );

  workspace.write(
    `${epicBase}/tickets/tickets.toml`,
    [
      "[[entry]]",
      "id = 1",
      'v6_key = "1-1-seed-fixture"',
      'title = "Seed Fixture Story"',
      'status = "backlog"',
      'description = "Seed a disposable workspace fixture."',
      'verify = "Run node --test tests/"',
      'covers = ["R1"]',
      "",
      "[[entry]]",
      "id = 2",
      'v6_key = "1-2-verify-scan"',
      'title = "Verify Scan Story"',
      'status = "in-progress"',
      'description = "Assert ScanResult keys."',
      'verify = "Check metrics/phases/epics/artifacts"',
      'covers = ["R1"]'
    ].join("\n") + "\n"
  );

  if (includeStoryPlans) {
    workspace.write(
      `${epicBase}/tickets/story-seed-fixture-plan.md`,
      [
        "---",
        'title: "Seed Fixture Story"',
        "ticket: 1",
        "status: done",
        "---",
        "",
        "## Intent",
        "Seeded story plan proving built status reconciliation."
      ].join("\n") + "\n"
    );
    workspace.write(
      `${epicBase}/tickets/story-verify-scan-plan.md`,
      [
        "---",
        'title: "Verify Scan Story"',
        "ticket: 2",
        "status: in-progress",
        "---",
        "",
        "## Intent",
        "In-progress story plan."
      ].join("\n") + "\n"
    );
  }

  if (includePassingTestReport) {
    workspace.write(
      `_bmad-output/implementation-artifacts/${testReportName}`,
      [
        "# Test Execution Report: Core Suite",
        "",
        "## Summary",
        "Total: 10, Passed: 10, Failed: 0",
        "",
        "All 10 tests passed successfully."
      ].join("\n") + "\n"
    );
  }

  return workspace;
}

/**
 * Seed a temp workspace with the dual-metric fixture (Story 3.1):
 * v6 sprint-status.yaml + v7 tickets.toml + story plans + a passing test report.
 * Hands off the dual-metric fixture to Stories 3.2 and 3.3.
 */
export function seedDualMetricWorkspace(workspace, options = {}) {
  return seedBmadWorkspace(workspace, {
    includePassingTestReport: true,
    ...options
  });
}

/**
 * Split text into lines, stripping at most one trailing newline without hiding
 * intermediate or extra trailing blank lines.
 */
export function splitLines(text = "") {
  if (!text) return [];
  const normalized = String(text).replace(/\r?\n$/, "");
  return normalized.split(/\r?\n/);
}

/**
 * Serialize an array (or single item) of JSON-RPC messages or raw lines into
 * LF-delimited JSON-lines input suitable for stdio transport.
 */
export function toJsonLines(messages = []) {
  const list = Array.isArray(messages) ? messages : [messages];
  if (list.length === 0) return "";
  return list.map((item) => (typeof item === "string" ? item : JSON.stringify(item))).join("\n") + "\n";
}

/**
 * Parse LF/CRLF-delimited JSON lines from stdout, throwing a diagnostic Error
 * if any line (including a blank line) is not valid JSON.
 */
export function parseJsonLines(text = "") {
  const lines = splitLines(text);
  return lines.map((line, index) => {
    try {
      return JSON.parse(line);
    } catch (err) {
      const preview = line.length > 160 ? `${line.slice(0, 160)}...` : line;
      throw new Error(`Invalid JSON on stdout line ${index + 1}: ${err.message} (line=${JSON.stringify(preview)})`);
    }
  });
}

/**
 * Read and parse a UTF-8 JSON file.
 */
export function readJsonFile(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

/**
 * Spawn a Node ESM process with bounded timeout, isolated stdio pipes, and
 * EPIPE-safe stdin writing.
 */
export function runNodeProcess(
  scriptPath,
  { nodeArgs = [], args = [], cwd = REPO_ROOT, env = {}, stdin = "", keepStdinOpen = false, timeoutMs = 5000 } = {}
) {
  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false;
    let timedOut = false;
    let stdout = "";
    let stderr = "";

    const mergedEnv = Object.fromEntries(
      Object.entries({ ...process.env, ...env }).filter(([, value]) => value !== undefined)
    );

    const child = spawn(process.execPath, [...nodeArgs, scriptPath, ...args], {
      cwd,
      env: mergedEnv,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"]
    });

    const cleanupStreams = () => {
      try {
        child.stdin?.destroy();
      } catch {}
      try {
        child.stdout?.destroy();
      } catch {}
      try {
        child.stderr?.destroy();
      } catch {}
    };

    const rejectTimeout = () => {
      if (settled) return;
      settled = true;
      cleanupStreams();
      const err = new Error(
        `Process timed out after ${timeoutMs}ms (${scriptPath})\nstdout: ${stdout || "<empty>"}\nstderr: ${stderr || "<empty>"}`
      );
      err.code = "ETIMEDOUT";
      err.stdout = stdout;
      err.stderr = stderr;
      rejectPromise(err);
    };

    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            if (settled || timedOut) return;
            timedOut = true;
            try {
              child.stdin?.destroy();
            } catch {}
            try {
              child.kill("SIGKILL");
            } catch {
              try {
                child.kill();
              } catch {}
            }
            // Wait for OS process termination so cwd/file locks are released before rejecting.
            const killTimer = setTimeout(rejectTimeout, 500);
            killTimer.unref?.();
            child.once("close", () => {
              clearTimeout(killTimer);
              rejectTimeout();
            });
          }, timeoutMs)
        : null;

    const clearTimer = () => {
      if (timer) clearTimeout(timer);
    };

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");

    child.stdout?.on("data", (chunk) => {
      stdout += chunk;
    });

    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
    });

    // Guard against EPIPE / ERR_STREAM_DESTROYED if child exits before stdin completes.
    child.stdin?.on("error", (err) => {
      if (err && (err.code === "EPIPE" || err.code === "ERR_STREAM_DESTROYED")) return;
    });

    child.on("error", (err) => {
      if (settled || timedOut) return;
      settled = true;
      clearTimer();
      cleanupStreams();
      rejectPromise(err);
    });

    child.on("close", (code, signal) => {
      if (settled || timedOut) return;
      settled = true;
      clearTimer();
      resolvePromise({
        ok: code === 0,
        code,
        signal,
        stdout,
        stderr
      });
    });

    if (child.stdin) {
      if (stdin !== undefined && stdin !== null) {
        const payload = Buffer.isBuffer(stdin) ? stdin : String(stdin);
        if (payload.length > 0 && !child.stdin.destroyed && child.stdin.writable) {
          try {
            child.stdin.write(payload, "utf8");
          } catch {}
        }
      }
      if (!keepStdinOpen && stdin !== null && !child.stdin.destroyed) {
        try {
          child.stdin.end();
        } catch {}
      }
    }
  });
}

/**
 * Spawn scripts/mcp-server.mjs against an isolated workspace root and isolated
 * user-config env vars (HOME, USERPROFILE, APPDATA, LOCALAPPDATA), send
 * JSON-RPC requests over stdio, and return parsed stdout frames alongside raw streams.
 */
export async function runMcpServer({
  workspaceRoot,
  cwd,
  requests = [],
  stdin,
  env = {},
  keepStdinOpen = false,
  timeoutMs = 5000
} = {}) {
  const isolatedRoot = resolve(workspaceRoot || cwd || tmpdir());
  const resolvedCwd = resolve(cwd || isolatedRoot);
  const isolatedHome = join(isolatedRoot, ".test-home");
  const input = stdin !== undefined ? stdin : toJsonLines(requests);

  const result = await runNodeProcess(MCP_SERVER_PATH, {
    cwd: resolvedCwd,
    env: {
      HOME: isolatedHome,
      USERPROFILE: isolatedHome,
      APPDATA: join(isolatedHome, "AppData", "Roaming"),
      LOCALAPPDATA: join(isolatedHome, "AppData", "Local"),
      ZCODE_WORKSPACE_ROOT: isolatedRoot,
      ZCODE_PROJECT_DIR: isolatedRoot,
      CLAUDE_PROJECT_DIR: isolatedRoot,
      ...env
    },
    stdin: input,
    keepStdinOpen,
    timeoutMs
  });

  const lines = splitLines(result.stdout);
  let responses = [];
  let parseError = null;
  try {
    responses = parseJsonLines(result.stdout);
  } catch (err) {
    parseError = err;
  }

  return {
    ...result,
    lines,
    responses,
    parseError
  };
}

/**
 * Run `node --check <scriptPath>` via runNodeProcess.
 */
export function runNodeSyntaxCheck(scriptPath, options = {}) {
  return runNodeProcess(scriptPath, {
    ...options,
    nodeArgs: ["--check", ...(options.nodeArgs || [])]
  });
}

/**
 * Spawn scripts/hook-runner.mjs for one hook mode against an isolated temp
 * workspace and isolated user-config env vars (HOME, USERPROFILE, APPDATA,
 * LOCALAPPDATA). Strips CLAUDE_SESSION_ID, ZCODE_SESSION_ID, OPENAI_API_KEY,
 * and BMAD_COMPANION_OPENAI_KEY unless explicitly overridden in env.
 */
export async function runHookRunner({
  workspaceRoot,
  cwd,
  mode,
  payload = {},
  stdin,
  env = {},
  timeoutMs = 5000
} = {}) {
  const isolatedRoot = resolve(workspaceRoot || cwd || tmpdir());
  const resolvedCwd = resolve(cwd || isolatedRoot);
  const isolatedHome = join(isolatedRoot, ".test-home");
  const input =
    stdin !== undefined ? stdin : JSON.stringify({ cwd: isolatedRoot, ...(payload ?? {}) });

  const result = await runNodeProcess(HOOK_RUNNER_PATH, {
    args: mode !== undefined ? [String(mode)] : [],
    cwd: resolvedCwd,
    env: {
      HOME: isolatedHome,
      USERPROFILE: isolatedHome,
      APPDATA: join(isolatedHome, "AppData", "Roaming"),
      LOCALAPPDATA: join(isolatedHome, "AppData", "Local"),
      ZCODE_WORKSPACE_ROOT: isolatedRoot,
      ZCODE_PROJECT_DIR: isolatedRoot,
      CLAUDE_PROJECT_DIR: isolatedRoot,
      ZCODE_SESSION_ID: undefined,
      CLAUDE_SESSION_ID: undefined,
      OPENAI_API_KEY: undefined,
      BMAD_COMPANION_OPENAI_KEY: undefined,
      ...env
    },
    stdin: input,
    timeoutMs
  });

  const lines = splitLines(result.stdout);
  let frames = [];
  let parseError = null;
  try {
    frames = parseJsonLines(result.stdout);
  } catch (err) {
    parseError = err;
  }

  return {
    ...result,
    lines,
    frames,
    parseError
  };
}

/**
 * Assert clean exit 0, empty stderr, LF-only JSON-lines stdout (no CRLF or
 * blank lines), and return parsed JSON frames.
 */
export function assertCleanJsonLinesStdout(res) {
  assert.equal(res.code, 0, `expected exit code 0, got ${res.code} (stderr=${res.stderr})`);
  assert.equal(res.stderr, "", `expected empty stderr, got: ${res.stderr}`);
  assert.equal(res.stdout.includes("\r"), false, "stdout must use LF only (no CRLF)");

  if ("parseError" in res) {
    assert.equal(res.parseError, null, res.parseError?.message);
  }

  const lines = Array.isArray(res.lines) ? res.lines : splitLines(res.stdout);
  if (lines.length > 0) {
    assert.equal(res.stdout.endsWith("\n"), true, "non-empty stdout must end with LF");
    assert.ok(
      lines.every((line) => line.length > 0),
      "stdout must not contain blank lines"
    );
  }

  if (Array.isArray(res.frames)) return res.frames;
  if (Array.isArray(res.responses)) return res.responses;
  return parseJsonLines(res.stdout);
}

/**
 * Assert strict single JSON object stdout: clean exit, empty stderr, LF-only
 * single non-blank line parsing as a non-null, non-array object.
 */
export function assertSingleJsonObjectStdout(res) {
  const frames = assertCleanJsonLinesStdout(res);
  const lines = Array.isArray(res.lines) ? res.lines : splitLines(res.stdout);
  assert.equal(res.stdout.endsWith("\n"), true, "stdout must end with LF");
  assert.equal(
    lines.length,
    1,
    `expected exactly one stdout line, got ${lines.length}: ${JSON.stringify(res.stdout)}`
  );
  assert.ok(lines[0].length > 0, "stdout line must not be blank");
  assert.equal(frames.length, 1);

  const frame = frames[0];
  assert.equal(typeof frame, "object");
  assert.ok(frame !== null && !Array.isArray(frame), "stdout JSON must be a non-null, non-array object");
  return frame;
}

/**
 * Assert strict JSON-RPC 2.0 stdout isolation and return parsed response frames.
 */
export function assertStrictJsonRpcStdout(res) {
  const frames = assertCleanJsonLinesStdout(res);
  for (const frame of frames) {
    assert.equal(typeof frame, "object");
    assert.ok(frame !== null);
    assert.equal(frame.jsonrpc, "2.0");
    assert.ok(frame.id !== undefined && frame.id !== null, "response frame must include id");
    assert.notEqual(
      "result" in frame,
      "error" in frame,
      "JSON-RPC 2.0 response must contain result xor error"
    );
  }
  return frames;
}

export const RETIRED_V6_SKILLS = [
  "bmad-ux", "bmad-sprint-planning", "bmad-prd", "bmad-spec", "bmad-architecture", "bmad-create-epics-and-stories",
  "bmad-correct-course", "bmad-pm", "bmad-product-brief", "bmad-prfaq", "bmad-help", "bmad-testarch-test-design"
];

const V7_FIXTURE_SKILLS = [
  "bmad", "bmad-agent-analyst", "bmad-agent-architect", "bmad-agent-dev", "bmad-agent-pm", "bmad-agent-po",
  "bmad-agent-ux-designer", "bmad-build", "bmad-code-review", "bmad-project-context", "bmad-retrospective",
  "bmad-walkthrough", "bmad-tea"
];

/**
 * Seed a BMAD v7 module record (`bmod-method`) plus installed skill folders under
 * `.zcode/skills`, a retired.toml, a routing.toml, and one `.agents/skills` symlink.
 * Pass `{ home }` to point user-level roots at a disposable directory.
 */
export function seedV7SkillRoots(ws, { skills = V7_FIXTURE_SKILLS, withSymlink = true } = {}) {
  const list = skills.map((s) => `  "${s}",`).join("\n");
  ws.write(
    ".zcode/skills/bmod-method/bmod.toml",
    `[bmod]\ncode = "method"\nversion = "7.1.0"\nskills = [\n${list}\n]\n`
  );
  ws.write(".zcode/skills/bmod-method/SKILL.md", "Never invoke this skill\n");
  ws.write(
    ".zcode/skills/bmod-method/retired.toml",
    'renamed = [\n  { from = "bmad-ticket", to = "bmad-agent-po" },\n]\nremoved = ["bmad-ux", "bmad-architecture"]\n'
  );
  ws.write(
    ".zcode/skills/bmod-method/help/routing.toml",
    '[module]\nrole = "x"\n\n[[routes]]\nkind = "entry"\nwhen = "w"\nrecommend = "bmad-build"\n'
  );
  for (const name of skills) {
    ws.write(
      `.zcode/skills/${name}/bmod.toml`,
      `[skill]\nbmod = "bmod-method"\n\n[skill.help]\nphase = "implement"\nwhen = "Use ${name} when needed"\nafter = ["bmad-code-review"]\n`
    );
    ws.write(`.zcode/skills/${name}/SKILL.md`, `# ${name}\n`);
  }
  if (withSymlink) {
    try {
      symlinkSync(ws.path(".zcode/skills/bmad-build"), (mkdirSync(ws.path(".agents/skills"), { recursive: true }), ws.path(".agents/skills/bmad-build")), "junction");
    } catch {}
  }
}

export function seedV7Workspace(ws, options = {}) {
  ws.write("_bmad/config.toml", '[core]\nproject_name = "Demo"\n');
  seedV7SkillRoots(ws, options);
}
