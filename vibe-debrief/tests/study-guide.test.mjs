import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  CURATOR_STORY_LIMITS,
  STATE_COLLECTION_LIMITS,
  STUDY_GUIDE_EMPTY_STATE_COPY,
  STUDY_GUIDE_LIMITS,
  buildCuratorStory,
  buildDeterministicCuratorStory,
  buildFullPanelState,
  deriveStudyGuide,
  loadPersistedState,
  toggleMutedStudyConcept
} from "../scripts/debrief-engine.mjs";
import {
  HOOK_RUNNER_PATH,
  REPO_ROOT,
  assertCuratorStoryAnchorsResolve,
  assertStudyGuideAnchorsResolve,
  createTempFixture,
  createTempGitWorkspace,
  createTempHome,
  createTempWorkspace,
  lintCuratorStory,
  lintStudyGuideCopy,
  onDiskLineCount,
  readJsonFile,
  runHookRunner,
  runMcpServer,
  splitLines,
  withEnv
} from "./helpers.mjs";

export { assertStudyGuideAnchorsResolve, lintStudyGuideCopy };

const gitAvailable = (() => {
  try {
    return spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();
const needsGit = gitAvailable ? false : "git binary is not available";

// Fixture sources are string arrays so no physical test-file line starts with
// import/export (zero-dependency import guard).
const BACKOFF_SRC = [
  "// Bounded retry helper with linear-exponential backoff.",
  "export function computeDelay(attempt) {",
  "  return Math.min(2000, 100 * Math.pow(2, attempt));",
  "}",
  "",
  "export async function retryWithBackoff(task, maxAttempts = 3) {",
  "  for (let attempt = 0; attempt < maxAttempts; attempt++) {",
  "    try {",
  "      return await task();",
  "    } catch (error) {",
  "      if (attempt === maxAttempts - 1) throw error;",
  "      await sleep(computeDelay(attempt));",
  "    }",
  "  }",
  "}",
  "",
  "function sleep(ms) {",
  "  return new Promise((resolve) => setTimeout(resolve, ms));",
  "}",
  ""
].join("\n");

const ATOMIC_STORE_SRC = [
  "import { renameSync, unlinkSync, writeFileSync } from \"node:fs\";",
  "",
  "// Write to a sibling temp file first, then rename atomically.",
  "export function writeAtomically(targetPath, payload) {",
  "  const tempPath = `${targetPath}.tmp`;",
  "  try {",
  "    writeFileSync(tempPath, JSON.stringify(payload), \"utf8\");",
  "    renameSync(tempPath, targetPath);",
  "  } catch (err) {",
  "    try { unlinkSync(tempPath); } catch {}",
  "    throw err;",
  "  }",
  "}",
  ""
].join("\n");

const RETRY_QUEUE_SRC = [
  "import { retryWithBackoff } from \"./backoff.mjs\";",
  "import { writeAtomically } from \"./atomicStore.mjs\";",
  "",
  "export class RetryQueue {",
  "  constructor(statePath) {",
  "    this.statePath = statePath;",
  "  }",
  "",
  "  async enqueue(task) {",
  "    const result = await retryWithBackoff(task, 3);",
  "    writeAtomically(this.statePath, { ok: true, result });",
  "    return result;",
  "  }",
  "}",
  ""
].join("\n");

const RETRY_QUEUE_TEST_SRC = [
  "import assert from \"node:assert/strict\";",
  "import { RetryQueue } from \"../src/retryQueue.mjs\";",
  "",
  "it(\"runs queued work with backoff\", async () => {",
  "  const queue = new RetryQueue(\"/tmp/q.json\");",
  "  assert.ok(queue);",
  "});",
  ""
].join("\n");

const ESCAPE_HTML_SRC = [
  "export function escapeHtml(value) {",
  "  return String(value ?? \"\")",
  "    .replace(/&/g, \"&amp;\")",
  "    .replace(/</g, \"&lt;\")",
  "    .replace(/>/g, \"&gt;\");",
  "}",
  ""
].join("\n");

function createRetryAtomicRepo(prefix = "vibe-debrief-sg-repo-") {
  const repo = createTempGitWorkspace({
    prefix,
    files: {
      "README.md": "# Worker Studio\n\nBackground queue with retry and atomic persistence.\n",
      "package.json": JSON.stringify({ name: "worker-studio", type: "module", version: "1.0.0" }, null, 2),
      "src/backoff.mjs": BACKOFF_SRC,
      "src/atomicStore.mjs": ATOMIC_STORE_SRC
    }
  });
  // Second commit adding importer + tests so git history hotspots & import graph populate
  repo.write("src/retryQueue.mjs", RETRY_QUEUE_SRC);
  repo.write("tests/retryQueue.test.mjs", RETRY_QUEUE_TEST_SRC);
  repo.write("src/backoff.mjs", BACKOFF_SRC + "\n// touched in second commit\n");
  assert.equal(repo.git(["add", "-A"]).status, 0);
  assert.equal(repo.git(["commit", "-qm", "Add retry queue wiring and tests"]).status, 0);
  return repo;
}

function createTraceProbe() {
  const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-sg-trace-"));
  const tracePath = join(traceDir, "trace.log");
  const reset = () => writeFileSync(tracePath, "");
  const gitCalls = () => {
    if (!existsSync(tracePath)) return [];
    return readFileSync(tracePath, "utf8")
      .split(/\r?\n/)
      .filter((line) => line.includes("git.c:") && line.includes("trace: built-in: git"));
  };
  return {
    tracePath,
    reset,
    gitCalls,
    cleanup() {
      rmSync(traceDir, { recursive: true, force: true });
    }
  };
}

describe("Story 15.1 — deriveStudyGuide: auto-derived concept cards (zero upkeep)", () => {
  it("synthesizes retry/backoff and atomic-rename concept cards from AD-8 sources with resolving anchors", { skip: needsGit }, () => {
    const repo = createRetryAtomicRepo();
    try {
      const guide = deriveStudyGuide(repo.root);
      assert.equal(guide.schemaVersion, 1);
      assert.equal(guide.aiUsed, false);
      assert.equal(guide.isEmpty, false);
      assert.equal(guide.emptyMessage, null);
      assert.equal(guide.cacheHit, false);
      assert.equal(guide.refreshed, true);

      // All 3 AD-8 sources populated
      assert.ok(guide.sources.staticSignals.fileCount >= 5);
      assert.ok(guide.sources.staticSignals.configFiles.includes("package.json"));
      assert.equal(guide.sources.staticSignals.projectType.language, "javascript");
      assert.equal(guide.sources.gitHistory.hasGit, true);
      assert.ok(guide.sources.gitHistory.commitCount >= 2);
      assert.ok(guide.sources.gitHistory.hotspots.some((h) => h.filePath === "src/backoff.mjs" && h.commitCount >= 2));
      assert.ok(guide.sources.liveCode.symbolCount >= 4);
      assert.ok(guide.sources.liveCode.importEdgeCount >= 2);
      assert.ok(guide.sources.liveCode.commentCount >= 2);

      // Expected technique cards
      const retryCard = guide.cards.find((c) => c.id === "concept-retry-backoff");
      const atomicCard = guide.cards.find((c) => c.id === "concept-atomic-file-rename");
      assert.ok(retryCard, "must derive Retry with Backoff card");
      assert.ok(atomicCard, "must derive Atomic File Rename card");
      assert.ok(retryCard.signalSources.includes("git-history"));
      assert.ok(retryCard.signalSources.includes("live-code"));
      assert.ok(retryCard.signalSources.includes("static"));

      // Verify every anchor resolves on disk and points to the real function/line
      const totalAnchors = assertStudyGuideAnchorsResolve(repo.root, guide);
      assert.ok(totalAnchors >= 2);
      const backoffAnchor = retryCard.anchors.find((a) => a.filePath === "src/backoff.mjs");
      assert.ok(backoffAnchor, "retry card must anchor in src/backoff.mjs");
      const backoffLine = repo.read("src/backoff.mjs").split(/\r?\n/)[backoffAnchor.line - 1];
      assert.match(backoffLine, /retryWithBackoff|computeDelay/);

      const atomicAnchor = atomicCard.anchors.find((a) => a.filePath === "src/atomicStore.mjs");
      assert.ok(atomicAnchor, "atomic card must anchor in src/atomicStore.mjs");
      const atomicLine = repo.read("src/atomicStore.mjs").split(/\r?\n/)[atomicAnchor.line - 1];
      assert.match(atomicLine, /writeAtomically|renameSync/);

      // C3 copy rules
      assert.deepEqual(lintStudyGuideCopy(guide), []);

      // Zero .zcode writes on default derivation
      assert.equal(existsSync(join(repo.root, ".zcode")), false);
    } finally {
      repo.cleanup();
    }
  });

  it("yields the exact EXPERIENCE.md empty-state contract on a single-README repo and empty/trivial workspaces", () => {
    const expected = "No multi-file patterns detected yet — cards appear automatically as your codebase grows.";
    assert.equal(STUDY_GUIDE_EMPTY_STATE_COPY, expected);

    // 1. Single-README git-less workspace (even if README prose mentions "retry" and "atomic rename")
    const readmeOnly = createTempWorkspace({
      prefix: "vibe-debrief-sg-readme-",
      files: {
        "README.md": "# Notes\n\nWe plan to use retry with backoff and atomic rename later.\n"
      }
    });
    try {
      const guide = deriveStudyGuide(readmeOnly.root);
      assert.equal(guide.isEmpty, true);
      assert.deepEqual(guide.cards, []);
      assert.deepEqual(guide.anchors, []);
      assert.equal(guide.emptyMessage, expected);
      assert.equal(guide.aiUsed, false);
    } finally {
      readmeOnly.cleanup();
    }

    // 2. Single-README git workspace
    if (gitAvailable) {
      const readmeGit = createTempGitWorkspace({
        prefix: "vibe-debrief-sg-readme-git-",
        files: { "README.md": "# Empty Starter\n\nJust a README.\n" }
      });
      try {
        const guide = deriveStudyGuide(readmeGit.root);
        assert.equal(guide.isEmpty, true);
        assert.deepEqual(guide.cards, []);
        assert.equal(guide.emptyMessage, expected);
      } finally {
        readmeGit.cleanup();
      }
    }

    // 3. Trivial 1-file workspace with no patterns
    const trivialWs = createTempWorkspace({
      prefix: "vibe-debrief-sg-trivial-",
      files: {
        "README.md": "# Hi\n",
        "index.js": "console.log('hello');\n"
      }
    });
    try {
      const guide = deriveStudyGuide(trivialWs.root);
      assert.equal(guide.isEmpty, true);
      assert.deepEqual(guide.cards, []);
      assert.equal(guide.emptyMessage, expected);
    } finally {
      trivialWs.cleanup();
    }

    // 4. Missing/invalid workspace root never throws
    const missingGuide = deriveStudyGuide(join(tmpdir(), "nonexistent-sg-root-xyz"));
    assert.equal(missingGuide.isEmpty, true);
    assert.equal(missingGuide.emptyMessage, expected);
    assert.equal(deriveStudyGuide("").isEmpty, true);
  });

  it("completes with model keys unset and zero network calls", { skip: needsGit }, async () => {
    const repo = createRetryAtomicRepo("vibe-debrief-sg-offline-");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error("network forbidden during Study Guide derivation");
    };
    try {
      await withEnv(
        {
          VIBE_DEBRIEF_OPENAI_KEY: undefined,
          OPENAI_API_KEY: undefined
        },
        () => {
          const guide = deriveStudyGuide(repo.root);
          assert.equal(guide.aiUsed, false);
          assert.equal(guide.isEmpty, false);
          assert.ok(guide.cards.length >= 2);
          assertStudyGuideAnchorsResolve(repo.root, guide);
        }
      );
    } finally {
      globalThis.fetch = originalFetch;
      repo.cleanup();
    }
  });

  it("spawns zero git processes on a git-less workspace and still derives patterns", async () => {
    const ws = createTempWorkspace({
      prefix: "vibe-debrief-sg-nogit-",
      files: {
        "src/backoff.mjs": BACKOFF_SRC,
        "src/atomicStore.mjs": ATOMIC_STORE_SRC,
        "src/retryQueue.mjs": RETRY_QUEUE_SRC
      }
    });
    const probe = createTraceProbe();
    try {
      await withEnv({ GIT_TRACE: probe.tracePath }, () => {
        probe.reset();
        const guide = deriveStudyGuide(ws.root);
        assert.deepEqual(probe.gitCalls(), [], "git-less deriveStudyGuide must spawn 0 git processes");
        assert.equal(guide.sources.gitHistory.hasGit, false);
        assert.equal(guide.isEmpty, false);
        assert.ok(guide.cards.some((c) => c.id === "concept-retry-backoff"));
        assert.ok(guide.cards.some((c) => c.id === "concept-atomic-file-rename"));
        assertStudyGuideAnchorsResolve(ws.root, guide);

        probe.reset();
        const panelState = buildFullPanelState(ws.root);
        assert.deepEqual(probe.gitCalls(), [], "git-less buildFullPanelState must spawn 0 git processes");
        assert.ok(panelState.studyGuide);
      });
    } finally {
      probe.cleanup();
      ws.cleanup();
    }
  });

  it("refreshes lazily via the Epic 9 freshness contract after a fixture edit without re-deriving on clean reads", { skip: needsGit }, () => {
    const repo = createRetryAtomicRepo("vibe-debrief-sg-lazy-");
    try {
      // 1. Initial open -> derives and stamps Epic 9 freshness lock
      const first = deriveStudyGuide(repo.root, { checkedAt: "2026-12-01T10:00:00.000Z" });
      assert.equal(first.cacheHit, false);
      assert.equal(first.refreshed, true);
      assert.equal(first.derivedAt, "2026-12-01T10:00:00.000Z");
      assert.equal(first.freshness.status, "live");
      assert.notEqual(first.freshness.lock, "empty");
      assert.ok(first.freshness.files["src/backoff.mjs"]);

      const retryBefore = first.cards.find((c) => c.id === "concept-retry-backoff");
      const anchorBefore = retryBefore.anchors.find((a) => a.filePath === "src/backoff.mjs");
      assert.ok(anchorBefore);

      // 2. Repeated call with no disk changes -> lazy cache hit (no re-derivation)
      const second = deriveStudyGuide(repo.root, {
        cachedGuide: first,
        checkedAt: "2026-12-01T10:01:00.000Z"
      });
      assert.equal(second.cacheHit, true);
      assert.equal(second.refreshed, false);
      assert.equal(second.derivedAt, "2026-12-01T10:00:00.000Z");

      // 3. Edit fixture on disk (shift lines in src/backoff.mjs + add a new pattern file)
      repo.write("src/backoff.mjs", "\n\n\n\n\n" + BACKOFF_SRC);
      repo.write("src/escapeHtml.mjs", ESCAPE_HTML_SRC);

      // 4. Re-running detects the change via Epic 9 freshness lock and updates anchors lazily
      const third = deriveStudyGuide(repo.root, {
        cachedGuide: second,
        checkedAt: "2026-12-01T10:02:00.000Z"
      });
      assert.equal(third.cacheHit, false);
      assert.equal(third.refreshed, true);
      assert.equal(third.derivedAt, "2026-12-01T10:02:00.000Z");
      assert.notEqual(third.freshness.lock, first.freshness.lock);

      const retryAfter = third.cards.find((c) => c.id === "concept-retry-backoff");
      const anchorAfter = retryAfter.anchors.find((a) => a.filePath === "src/backoff.mjs");
      assert.equal(anchorAfter.line, anchorBefore.line + 5, "shifted line number must update on lazy refresh");
      assert.ok(third.cards.some((c) => c.id === "concept-html-escaping"), "new pattern file must appear after lazy refresh");
      assertStudyGuideAnchorsResolve(repo.root, third);
    } finally {
      repo.cleanup();
    }
  });

  it("never invokes Study Guide derivation per turn in hook-runner or vibe_debrief_publish", { skip: needsGit }, async () => {
    const hookSrc = readFileSync(HOOK_RUNNER_PATH, "utf8");
    assert.equal(hookSrc.includes("deriveStudyGuide"), false, "hook-runner.mjs must never import/call deriveStudyGuide per turn");

    const repo = createRetryAtomicRepo("vibe-debrief-sg-noturn-");
    const home = createTempFixture().home;
    try {
      const env = {
        ...home.env,
        ZCODE_WORKSPACE_ROOT: repo.root,
        ZCODE_PROJECT_DIR: repo.root,
        CLAUDE_PROJECT_DIR: repo.root,
        VIBE_DEBRIEF_OPENAI_KEY: "",
        OPENAI_API_KEY: ""
      };

      // Run full per-turn hook lifecycle: user-prompt -> post-tool -> stop
      const up = await runHookRunner("user-prompt", { cwd: repo.root, prompt: "Check queue" }, { cwd: repo.root, env });
      assert.equal(up.exitCode, 0);
      const pt = await runHookRunner("post-tool", { cwd: repo.root, tool_name: "Edit", tool_input: { file_path: join(repo.root, "src/backoff.mjs") } }, { cwd: repo.root, env });
      assert.equal(pt.exitCode, 0);
      const st = await runHookRunner("stop", { cwd: repo.root, last_assistant_message: "Updated backoff." }, { cwd: repo.root, env });
      assert.equal(st.exitCode, 0);

      const persisted = readJsonFile(repo.statePath);
      assert.equal(persisted.studyGuide, null, "per-turn hooks must never populate or refresh studyGuide");

      // vibe_debrief_publish must not derive studyGuide on a turn; vibe_debrief_get_state derives lazily
      const mcpRes = await runMcpServer({
        cwd: repo.root,
        env,
        messages: [
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "vibe_debrief_publish",
              arguments: { responseType: "implementation", tldrHeadline: "Updated backoff." }
            }
          },
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: "vibe_debrief_get_state", arguments: {} }
          }
        ]
      });
      assert.equal(mcpRes.exitCode, 0, mcpRes.stderr);
      const frames = splitLines(mcpRes.stdout).map((l) => JSON.parse(l));
      assert.equal(frames.length, 2);
      assert.equal(frames[0].result.structuredContent.studyGuide, null, "vibe_debrief_publish must not derive studyGuide per turn");
      const openGuide = frames[1].result.structuredContent.studyGuide;
      assert.ok(openGuide && openGuide.isEmpty === false, "vibe_debrief_get_state lazily derives studyGuide");
      assertStudyGuideAnchorsResolve(repo.root, openGuide);
    } finally {
      home.cleanup();
      repo.cleanup();
    }
  });

  it("derives valid resolving concept cards on the real vibe-debrief repository without writing .zcode", () => {
    const guide = deriveStudyGuide(REPO_ROOT, { usePersistedCache: false });
    assert.equal(guide.isEmpty, false);
    assert.equal(guide.aiUsed, false);
    assert.ok(guide.cards.length >= 3);
    assertStudyGuideAnchorsResolve(REPO_ROOT, guide, "vibe-debrief");
    assert.deepEqual(lintStudyGuideCopy(guide), []);
  });

  it("assertStudyGuideAnchorsResolve rejects broken, escaping, or .zcode anchors", () => {
    const ws = createTempWorkspace({
      prefix: "vibe-debrief-sg-neg-",
      files: { "src/a.js": "export const a = 1;\n" }
    });
    try {
      assert.throws(() =>
        assertStudyGuideAnchorsResolve(ws.root, {
          cards: [{ id: "c1", anchors: [{ filePath: "src/a.js", line: 99, ref: "src/a.js:99" }] }]
        })
      );
      assert.throws(() =>
        assertStudyGuideAnchorsResolve(ws.root, {
          cards: [{ id: "c1", anchors: [{ filePath: "../escape.js", line: 1, ref: "../escape.js:1" }] }]
        })
      );
      assert.throws(() =>
        assertStudyGuideAnchorsResolve(ws.root, {
          cards: [{ id: "c1", anchors: [{ filePath: ".zcode/state.json", line: 1, ref: ".zcode/state.json:1" }] }]
        })
      );
    } finally {
      ws.cleanup();
    }
  });
});

async function startMockChatServer(handler) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString("utf8");
    await handler(req, res, bodyText);
  });
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const addr = server.address();
  return {
    baseUrl: `http://127.0.0.1:${addr.port}/v1`,
    port: addr.port,
    close: () => new Promise((resolveClose) => server.close(resolveClose))
  };
}

async function getUnreachableLocalBaseUrl() {
  const server = createServer();
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const { port } = server.address();
  await new Promise((resolveClose) => server.close(resolveClose));
  return `http://127.0.0.1:${port}/v1`;
}

describe("Story 15.2 — buildCuratorStory: bounded ~20s curator stories with offline fallback", () => {
  it("builds a bounded 3-beat story for an arbitrary file with keys unset, zero network calls, and real card cross-links", { skip: needsGit }, async () => {
    const repo = createRetryAtomicRepo("vibe-debrief-cs-file-");
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error("network forbidden when keys are unset");
    };
    try {
      await withEnv(
        { VIBE_DEBRIEF_OPENAI_KEY: undefined, OPENAI_API_KEY: undefined },
        async () => {
          const guide = deriveStudyGuide(repo.root);
          const story = await buildCuratorStory(repo.root, { kind: "file", filePath: "src/backoff.mjs" });

          assert.equal(fetchCalls, 0);
          assert.equal(story.schemaVersion, 1);
          assert.equal(story.ok, true);
          assert.equal(story.found, true);
          assert.equal(story.reason, null);
          assert.equal(story.aiUsed, false);
          assert.equal(story.aiFallback, false);
          assert.equal(story.aiFallbackReason, null);
          assert.equal(story.target.kind, "file");
          assert.equal(story.target.filePath, "src/backoff.mjs");
          assert.equal(story.beats.conceptTechnique.cardId, "concept-retry-backoff");
          assert.ok(guide.cards.some((c) => c.id === story.beats.conceptTechnique.cardId));
          assert.ok(
            story.beats.connectsTo.neighbors.some(
              (n) => n.filePath === "src/retryQueue.mjs" && n.direction === "imported-by"
            ),
            "neighbors must link src/retryQueue.mjs"
          );
          assert.ok(story.metrics.withinBound === true);
          assert.ok(story.metrics.totalWords <= CURATOR_STORY_LIMITS.maxTotalWords);
          assert.ok(story.metrics.estimatedReadSeconds <= CURATOR_STORY_LIMITS.maxReadSeconds);
          assert.ok(story.spokenText.length > 20);
          assert.equal(story.explainHandoff.cardId, "concept-retry-backoff");
          assert.equal(story.explainHandoff.filePath, "src/backoff.mjs");

          assert.deepEqual(lintCuratorStory(story, guide), []);
          assertCuratorStoryAnchorsResolve(repo.root, story, "file-target");

          // String shorthand also resolves identically
          const strStory = await buildCuratorStory(repo.root, "src/atomicStore.mjs");
          assert.equal(strStory.ok, true);
          assert.equal(strStory.beats.conceptTechnique.cardId, "concept-atomic-file-rename");
          assert.deepEqual(lintCuratorStory(strStory, guide), []);
          assertCuratorStoryAnchorsResolve(repo.root, strStory, "string-target");

          // Zero .zcode writes
          assert.equal(existsSync(join(repo.root, ".zcode")), false);
        }
      );
    } finally {
      globalThis.fetch = originalFetch;
      repo.cleanup();
    }
  });

  it("resolves symbol targets (with and without filePath) to exact declaration lines and degrades missing symbols cleanly", { skip: needsGit }, async () => {
    const repo = createRetryAtomicRepo("vibe-debrief-cs-symbol-");
    try {
      await withEnv(
        { VIBE_DEBRIEF_OPENAI_KEY: undefined, OPENAI_API_KEY: undefined },
        async () => {
          const guide = deriveStudyGuide(repo.root);

          const symOnly = await buildCuratorStory(repo.root, { kind: "symbol", symbol: "writeAtomically" });
          assert.equal(symOnly.ok, true);
          assert.equal(symOnly.target.filePath, "src/atomicStore.mjs");
          assert.equal(symOnly.target.symbol, "writeAtomically");
          assert.equal(symOnly.beats.conceptTechnique.cardId, "concept-atomic-file-rename");
          const declLine = repo.read("src/atomicStore.mjs").split(/\r?\n/)[symOnly.target.line - 1];
          assert.match(declLine, /function writeAtomically/);
          assert.deepEqual(lintCuratorStory(symOnly, guide), []);
          assertCuratorStoryAnchorsResolve(repo.root, symOnly, "symbol-only");

          const symWithFile = await buildCuratorStory(repo.root, {
            kind: "symbol",
            filePath: "src/backoff.mjs",
            symbol: "retryWithBackoff"
          });
          assert.equal(symWithFile.ok, true);
          assert.equal(symWithFile.target.symbol, "retryWithBackoff");
          assert.equal(symWithFile.beats.conceptTechnique.cardId, "concept-retry-backoff");
          const retryLine = repo.read("src/backoff.mjs").split(/\r?\n/)[symWithFile.target.line - 1];
          assert.match(retryLine, /function retryWithBackoff/);
          assert.deepEqual(lintCuratorStory(symWithFile, guide), []);
          assertCuratorStoryAnchorsResolve(repo.root, symWithFile, "symbol-with-file");

          const missingSym = await buildCuratorStory(repo.root, { kind: "symbol", symbol: "nonExistentSymbolXyz" });
          assert.equal(missingSym.ok, false);
          assert.equal(missingSym.found, false);
          assert.equal(missingSym.reason, "target-not-found");
          assert.deepEqual(missingSym.anchors, []);
          assert.deepEqual(lintCuratorStory(missingSym), []);

          const missingInFile = await buildCuratorStory(repo.root, {
            kind: "symbol",
            filePath: "src/backoff.mjs",
            symbol: "nonExistentInBackoff"
          });
          assert.equal(missingInFile.ok, false);
          assert.equal(missingInFile.reason, "target-not-found");
        }
      );
    } finally {
      repo.cleanup();
    }
  });

  it("handles recent-change and Story 14.3 node targets with commit fallback and explainHandoff", { skip: needsGit }, async () => {
    const repo = createRetryAtomicRepo("vibe-debrief-cs-change-");
    try {
      const headRes = repo.git(["rev-parse", "HEAD"]);
      assert.equal(headRes.status, 0);
      const headHash = headRes.stdout.trim();
      const guide = deriveStudyGuide(repo.root);

      const changeStory = await buildCuratorStory(repo.root, {
        kind: "recent-change",
        commitHash: headHash
      });
      assert.equal(changeStory.ok, true);
      assert.equal(changeStory.target.commitHash, headHash);
      assert.match(changeStory.beats.whyItExists.text, /Add retry queue wiring/i);
      assert.deepEqual(lintCuratorStory(changeStory, guide), []);
      assertCuratorStoryAnchorsResolve(repo.root, changeStory, "recent-change");

      const nodeStory = await buildCuratorStory(repo.root, {
        kind: "node",
        id: "n-retryQueue",
        filePath: "src/retryQueue.mjs",
        anchorRef: "src/retryQueue.mjs:4"
      });
      assert.equal(nodeStory.ok, true);
      assert.equal(nodeStory.target.kind, "node");
      assert.equal(nodeStory.target.filePath, "src/retryQueue.mjs");
      assert.equal(nodeStory.target.line, 4);
      assert.ok(nodeStory.beats.connectsTo.neighbors.some((n) => n.filePath === "src/backoff.mjs"));
      assert.equal(nodeStory.explainHandoff.scopeKind, "node");
      assert.equal(nodeStory.explainHandoff.anchorRef, "src/retryQueue.mjs:4");
      assert.ok(nodeStory.explainHandoff.cardId && guide.cards.some((c) => c.id === nodeStory.explainHandoff.cardId));
      assert.deepEqual(lintCuratorStory(nodeStory, guide), []);
      assertCuratorStoryAnchorsResolve(repo.root, nodeStory, "node-target");

      // Unresolvable commit hash falls back to filePath when provided, else ok: false
      const fallbackCommit = await buildCuratorStory(repo.root, {
        kind: "recent-change",
        commitHash: "deadbeef1234",
        filePath: "src/backoff.mjs"
      });
      assert.equal(fallbackCommit.ok, true);
      assert.equal(fallbackCommit.target.filePath, "src/backoff.mjs");
      assertCuratorStoryAnchorsResolve(repo.root, fallbackCommit, "unresolvable-commit-with-file");

      const badCommitOnly = await buildCuratorStory(repo.root, {
        kind: "recent-change",
        commitHash: "deadbeef1234"
      });
      assert.equal(badCommitOnly.ok, false);
      assert.equal(badCommitOnly.reason, "target-not-found");
    } finally {
      repo.cleanup();
    }
  });

  it("handles unmatched-card files (cardId === null) and standalone leaf files (neighbors === []) within SM-4 bounds", async () => {
    const ws = createTempWorkspace({
      prefix: "vibe-debrief-cs-leaf-",
      files: {
        "src/backoff.mjs": BACKOFF_SRC,
        "src/atomicStore.mjs": ATOMIC_STORE_SRC,
        "src/math.mjs": "export function addNumbers(a, b) {\n  return a + b;\n}\n",
        "src/solo.mjs": "const banner = 'standalone helper';\nexport function getBanner() {\n  return banner;\n}\n"
      }
    });
    try {
      const guide = deriveStudyGuide(ws.root);

      const mathStory = await buildCuratorStory(ws.root, { kind: "file", filePath: "src/math.mjs" });
      assert.equal(mathStory.ok, true);
      assert.equal(mathStory.beats.conceptTechnique.cardId, null);
      assert.equal(mathStory.beats.conceptTechnique.cardSlug, null);
      assert.equal(mathStory.beats.conceptTechnique.cardTitle, null);
      assert.deepEqual(lintCuratorStory(mathStory, guide), []);
      assertCuratorStoryAnchorsResolve(ws.root, mathStory, "unmatched-card");

      const soloStory = await buildCuratorStory(ws.root, { kind: "file", filePath: "src/solo.mjs" });
      assert.equal(soloStory.ok, true);
      assert.deepEqual(soloStory.beats.connectsTo.neighbors, []);
      assert.match(soloStory.beats.connectsTo.text, /stands alone/i);
      assert.ok(soloStory.beats.connectsTo.anchors.some((a) => a.filePath === "src/solo.mjs"));
      assert.deepEqual(lintCuratorStory(soloStory, guide), []);
      assertCuratorStoryAnchorsResolve(ws.root, soloStory, "standalone-leaf");
    } finally {
      ws.cleanup();
    }
  });

  it("spawns zero git processes on a git-less workspace", async () => {
    const ws = createTempWorkspace({
      prefix: "vibe-debrief-cs-nogit-",
      files: {
        "src/backoff.mjs": BACKOFF_SRC,
        "src/retryQueue.mjs": RETRY_QUEUE_SRC,
        "src/atomicStore.mjs": ATOMIC_STORE_SRC
      }
    });
    const probe = createTraceProbe();
    try {
      await withEnv({ GIT_TRACE: probe.tracePath }, async () => {
        probe.reset();
        const story = await buildCuratorStory(ws.root, { kind: "file", filePath: "src/backoff.mjs" });
        assert.deepEqual(probe.gitCalls(), [], "git-less buildCuratorStory must spawn 0 git processes");
        assert.equal(story.ok, true);
        assert.deepEqual(lintCuratorStory(story), []);
        assertCuratorStoryAnchorsResolve(ws.root, story, "gitless-story");
      });
    } finally {
      probe.cleanup();
      ws.cleanup();
    }
  });

  it("never throws or calls fetch on invalid, missing, .zcode/, or escaping targets", async () => {
    const ws = createTempWorkspace({
      prefix: "vibe-debrief-cs-invalid-",
      files: {
        "src/a.mjs": "export const a = 1;\n",
        ".zcode/vibe-debrief-state.json": "{}"
      }
    });
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not run for invalid/missing targets");
    };
    try {
      await withEnv({ VIBE_DEBRIEF_OPENAI_KEY: "test-key" }, async () => {
        const cases = [
          { input: "", expectedReason: "invalid-target" },
          { input: null, expectedReason: "invalid-target" },
          { input: "../outside.mjs", expectedReason: "out-of-workspace" },
          { input: ".zcode/vibe-debrief-state.json", expectedReason: "out-of-workspace" },
          { input: "src/missing.mjs", expectedReason: "target-not-found" }
        ];
        for (const { input, expectedReason } of cases) {
          const story = await buildCuratorStory(ws.root, input);
          assert.equal(story.ok, false);
          assert.equal(story.found, false);
          assert.equal(story.reason, expectedReason);
          assert.deepEqual(story.anchors, []);
          assert.equal(story.aiUsed, false);
          assert.deepEqual(lintCuratorStory(story), []);
        }
        assert.equal(fetchCalls, 0);
      });
    } finally {
      globalThis.fetch = originalFetch;
      ws.cleanup();
    }
  });

  it("falls back cleanly to deterministic story when keyed stub points at an unreachable base URL", { skip: needsGit }, async () => {
    const repo = createRetryAtomicRepo("vibe-debrief-cs-unreachable-");
    const unreachableUrl = await getUnreachableLocalBaseUrl();
    try {
      await withEnv(
        {
          VIBE_DEBRIEF_OPENAI_KEY: "test-key",
          OPENAI_API_KEY: undefined,
          VIBE_DEBRIEF_OPENAI_BASE_URL: unreachableUrl
        },
        async () => {
          const guide = deriveStudyGuide(repo.root);
          const deterministic = buildDeterministicCuratorStory(repo.root, {
            kind: "file",
            filePath: "src/backoff.mjs"
          });
          const story = await buildCuratorStory(
            repo.root,
            { kind: "file", filePath: "src/backoff.mjs" },
            { timeoutMs: 800 }
          );

          assert.equal(story.ok, true);
          assert.equal(story.aiUsed, false);
          assert.equal(story.aiFallback, true);
          assert.equal(story.aiFallbackReason, "network-error");
          assert.deepEqual(story.beats, deterministic.beats);
          assert.deepEqual(story.anchors, deterministic.anchors);
          assert.equal(story.beats.conceptTechnique.cardId, "concept-retry-backoff");
          assert.deepEqual(lintCuratorStory(story, guide), []);
          assertCuratorStoryAnchorsResolve(repo.root, story, "unreachable-fallback");
        }
      );
    } finally {
      repo.cleanup();
    }
  });

  it("falls back gracefully on timeout, HTTP 500, malformed JSON, and C3/length policy violations, and accepts valid AI polish without mutating anchors", { skip: needsGit }, async () => {
    const repo = createRetryAtomicRepo("vibe-debrief-cs-stub-");
    let stubMode = "valid";
    const stub = await startMockChatServer(async (_req, res) => {
      if (stubMode === "timeout") {
        await new Promise((r) => setTimeout(r, 450));
        if (!res.writableEnded) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end("{}");
        }
        return;
      }
      if (stubMode === "http-500") {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "server error" }));
        return;
      }
      if (stubMode === "bad-json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("{bad json");
        return;
      }
      if (stubMode === "c3-jargon") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    whyItExists: "This uses STE-80 Rungs for retry logic.",
                    conceptTechnique: "Retries transient errors cleanly.",
                    connectsTo: "Called by src/retryQueue.mjs."
                  })
                }
              }
            ]
          })
        );
        return;
      }
      if (stubMode === "over-cap") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    whyItExists: "Sentence one. Sentence two. Sentence three. Sentence four. Sentence five.",
                    conceptTechnique: "Retries transient errors cleanly.",
                    connectsTo: "Called by src/retryQueue.mjs."
                  })
                }
              }
            ]
          })
        );
        return;
      }
      // Valid C3-compliant polish that also attempts to inject bogus anchors/cardId (must be ignored)
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  whyItExists: "src/backoff.mjs spaces out failing retries so temporary glitches recover cleanly.",
                  conceptTechnique: "Uses Retry with Backoff to wait longer after each failed try.",
                  connectsTo: "Supplies delay and retry helpers to src/retryQueue.mjs.",
                  cardId: "fabricated-card-id",
                  anchors: [{ filePath: "../evil.mjs", line: 1, ref: "../evil.mjs:1" }]
                })
              }
            }
          ]
        })
      );
    });

    try {
      await withEnv(
        {
          VIBE_DEBRIEF_OPENAI_KEY: "test-key",
          OPENAI_API_KEY: undefined,
          VIBE_DEBRIEF_OPENAI_BASE_URL: stub.baseUrl
        },
        async () => {
          const guide = deriveStudyGuide(repo.root);
          const deterministic = buildDeterministicCuratorStory(repo.root, {
            kind: "file",
            filePath: "src/backoff.mjs"
          });

          for (const [mode, expectedReason] of [
            ["timeout", "timeout"],
            ["http-500", "http-error"],
            ["bad-json", "invalid-response"],
            ["c3-jargon", "policy-rejected"],
            ["over-cap", "policy-rejected"]
          ]) {
            stubMode = mode;
            const story = await buildCuratorStory(
              repo.root,
              { kind: "file", filePath: "src/backoff.mjs" },
              { timeoutMs: mode === "timeout" ? 120 : 1500 }
            );
            assert.equal(story.ok, true, `${mode}: must resolve ok`);
            assert.equal(story.aiUsed, false, `${mode}: aiUsed must be false`);
            assert.equal(story.aiFallback, true, `${mode}: aiFallback must be true`);
            assert.equal(story.aiFallbackReason, expectedReason, `${mode}: expected reason ${expectedReason}`);
            assert.deepEqual(story.beats, deterministic.beats, `${mode}: must preserve deterministic beats`);
            assert.deepEqual(story.anchors, deterministic.anchors, `${mode}: must preserve anchors`);
            assert.deepEqual(lintCuratorStory(story, guide), []);
          }

          // Valid AI polish succeeds while keeping grounded anchors, cardId, and neighbors immutable
          stubMode = "valid";
          const polished = await buildCuratorStory(
            repo.root,
            { kind: "file", filePath: "src/backoff.mjs" },
            { timeoutMs: 1500 }
          );
          assert.equal(polished.ok, true);
          assert.equal(polished.aiUsed, true);
          assert.equal(polished.aiFallback, false);
          assert.equal(polished.aiFallbackReason, null);
          assert.match(polished.beats.whyItExists.text, /temporary glitches recover cleanly/i);
          assert.equal(polished.beats.conceptTechnique.cardId, "concept-retry-backoff");
          assert.deepEqual(polished.anchors, deterministic.anchors);
          assert.deepEqual(polished.beats.connectsTo.neighbors, deterministic.beats.connectsTo.neighbors);
          assert.deepEqual(polished.explainHandoff, deterministic.explainHandoff);
          assert.equal(polished.metrics.withinBound, true);
          assert.deepEqual(lintCuratorStory(polished, guide), []);
          assertCuratorStoryAnchorsResolve(repo.root, polished, "valid-ai-polish");
        }
      );
    } finally {
      await stub.close();
      repo.cleanup();
    }
  });

  it("lintCuratorStory catches over-cap beats, C3 banned jargon, and fabricated card IDs", () => {
    const guide = { cards: [{ id: "concept-retry-backoff" }] };
    const longSentence = Array.from({ length: 25 }, (_, i) => `word${i + 1}`).join(" ") + ".";
    const fillerSentence = Array.from({ length: 20 }, (_, i) => `extra${i + 1}`).join(" ") + ".";
    const badStory = {
      ok: true,
      target: { filePath: "src/a.mjs", symbol: "fn" },
      beats: {
        whyItExists: {
          text: `${longSentence} Two. Three.`,
          anchors: [{ filePath: "src/a.mjs", line: 1, ref: "src/a.mjs:1" }]
        },
        conceptTechnique: {
          text: `Uses STE-80 Rungs with a placeholder. ${fillerSentence}`,
          cardId: "invented-card-999",
          anchors: [{ filePath: "src/a.mjs", line: 1, ref: "src/a.mjs:1" }]
        },
        connectsTo: {
          text: `Stands alone. ${fillerSentence}`,
          neighbors: [],
          anchors: [{ filePath: "src/a.mjs", line: 1, ref: "src/a.mjs:1" }]
        }
      },
      anchors: [{ filePath: "src/a.mjs", line: 1, ref: "src/a.mjs:1" }],
      metrics: { totalWords: 70, estimatedReadSeconds: 24, withinBound: false }
    };
    const rules = lintCuratorStory(badStory, guide).map((v) => v.rule);
    assert.ok(rules.includes("beat-sentence-count"));
    assert.ok(rules.includes("sentence-length"));
    assert.ok(rules.includes("c3-jargon"));
    assert.ok(rules.includes("generic-filler"));
    assert.ok(rules.includes("total-word-budget"));
    assert.ok(rules.includes("read-seconds-budget"));
    assert.ok(rules.includes("within-bound-flag"));
    assert.ok(rules.includes("invalid-card-link"));
  });

  it("delivers curatorStory over MCP stdio vibe_debrief_get_state while keeping 10 tools and zero .zcode writes", { skip: needsGit }, async () => {
    const hookSrc = readFileSync(HOOK_RUNNER_PATH, "utf8");
    assert.equal(hookSrc.includes("buildCuratorStory"), false, "hook-runner.mjs must never invoke buildCuratorStory");

    const repo = createRetryAtomicRepo("vibe-debrief-cs-mcp-");
    const home = createTempHome();
    try {
      const env = {
        ...home.env,
        ZCODE_WORKSPACE_ROOT: repo.root,
        ZCODE_PROJECT_DIR: repo.root,
        CLAUDE_PROJECT_DIR: repo.root,
        VIBE_DEBRIEF_OPENAI_KEY: "",
        OPENAI_API_KEY: ""
      };
      const mcpRes = await runMcpServer({
        cwd: repo.root,
        env,
        messages: [
          { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
              name: "vibe_debrief_get_state",
              arguments: { curatorTarget: { kind: "file", filePath: "src/backoff.mjs" } }
            }
          },
          {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: {
              name: "vibe_debrief_get_state",
              arguments: { curatorTarget: "../outside.mjs" }
            }
          }
        ]
      });
      assert.equal(mcpRes.exitCode, 0, mcpRes.stderr);
      const frames = splitLines(mcpRes.stdout).map((l) => JSON.parse(l));
      assert.equal(frames.length, 3);
      const listFrame = frames.find((f) => f.id === 1);
      const okFrame = frames.find((f) => f.id === 2);
      const badFrame = frames.find((f) => f.id === 3);
      assert.equal(listFrame.result.tools.length, 10, "must preserve 10-tool contract");

      const okPayload = okFrame.result.structuredContent;
      assert.ok(okPayload.studyGuide && okPayload.curatorStory);
      assert.equal(okPayload.curatorStory.ok, true, `unexpected failure: ${JSON.stringify(okPayload.curatorStory)}`);
      assert.equal(okPayload.curatorStory.aiUsed, false);
      assert.equal(okPayload.curatorStory.beats.conceptTechnique.cardId, "concept-retry-backoff");
      assert.ok(
        okPayload.studyGuide.cards.some((c) => c.id === okPayload.curatorStory.beats.conceptTechnique.cardId)
      );
      assert.deepEqual(lintCuratorStory(okPayload.curatorStory, okPayload.studyGuide), []);
      assertCuratorStoryAnchorsResolve(repo.root, okPayload.curatorStory, "mcp-curator-story");

      const badPayload = badFrame.result.structuredContent;
      assert.equal(badFrame.error, undefined, "invalid curatorTarget must not return JSON-RPC error");
      assert.equal(badPayload.curatorStory.ok, false);
      assert.equal(badPayload.curatorStory.reason, "out-of-workspace");

      assert.equal(existsSync(join(repo.root, ".zcode")), false, "must write zero .zcode files");
    } finally {
      home.cleanup();
      repo.cleanup();
    }
  });
});

describe("Story 15.3 — mutedStudyConcepts persistence, cap & MCP get_state round-trip", () => {
  it("exposes mutedStudyConcepts & studyGuide.mutedConceptIds in buildFullPanelState without mutating studyGuideMemoryCache", { skip: needsGit }, async () => {
    const repo = createRetryAtomicRepo("vibe-debrief-sg-cache-immutable-");
    const home = createTempHome();
    try {
      const derived = deriveStudyGuide(repo.root);
      assert.equal(derived.mutedConceptIds, undefined, "deriveStudyGuide cache entry must not carry per-user mutedConceptIds");
      const firstCardId = derived.cards[0]?.id;
      assert.ok(firstCardId);

      toggleMutedStudyConcept(repo.root, firstCardId, true);
      const panelState = await withEnv({ ...home.env, VIBE_DEBRIEF_OPENAI_KEY: "", OPENAI_API_KEY: "" }, () =>
        buildFullPanelState(repo.root)
      );
      assert.deepEqual(panelState.mutedStudyConcepts, [firstCardId]);
      assert.deepEqual(panelState.studyGuide.mutedConceptIds, [firstCardId]);
      assert.equal(derived.mutedConceptIds, undefined, "buildFullPanelState must shallow-copy rather than mutate cached studyGuide");
    } finally {
      home.cleanup();
      repo.cleanup();
    }
  });

  it("persists and reverses Already-know mute across MCP get_state cycles while enforcing cap 50 and 10 tools", { skip: needsGit }, async () => {
    assert.equal(STATE_COLLECTION_LIMITS.mutedStudyConcepts, 50);
    const repo = createRetryAtomicRepo("vibe-debrief-sg-mute-mcp-");
    const home = createTempHome();
    try {
      const env = {
        ...home.env,
        ZCODE_WORKSPACE_ROOT: repo.root,
        ZCODE_PROJECT_DIR: repo.root,
        CLAUDE_PROJECT_DIR: repo.root,
        VIBE_DEBRIEF_OPENAI_KEY: "",
        OPENAI_API_KEY: ""
      };
      const initialGuide = deriveStudyGuide(repo.root);
      const targetCardId = initialGuide.cards[0]?.id;
      assert.ok(targetCardId, "fixture repo must produce at least one concept card");

      // 1. tools/list keeps 10 tools + muteConceptId/muted schema; initial get_state is empty
      const res1 = await runMcpServer({
        cwd: repo.root,
        env,
        messages: [
          { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
          { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "vibe_debrief_get_state", arguments: {} } },
          {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: { name: "vibe_debrief_set_persona", arguments: { muteConceptId: "   " } }
          },
          {
            jsonrpc: "2.0",
            id: 4,
            method: "tools/call",
            params: { name: "vibe_debrief_set_persona", arguments: { muteConceptId: targetCardId, muted: true } }
          }
        ]
      });
      assert.equal(res1.exitCode, 0, res1.stderr);
      const frames1 = splitLines(res1.stdout).map((l) => JSON.parse(l));
      const listTool = frames1[0].result.tools;
      assert.equal(listTool.length, 10);
      const setPersonaTool = listTool.find((t) => t.name === "vibe_debrief_set_persona");
      assert.ok(setPersonaTool.inputSchema.properties.muteConceptId);
      assert.ok(setPersonaTool.inputSchema.properties.muted);

      assert.deepEqual(frames1[1].result.structuredContent.mutedStudyConcepts, []);
      assert.deepEqual(frames1[2].result.structuredContent.mutedStudyConcepts, []);
      assert.deepEqual(frames1[3].result.structuredContent.mutedStudyConcepts, [targetCardId]);
      assert.deepEqual(frames1[3].result.structuredContent.studyGuide.mutedConceptIds, [targetCardId]);

      // 2. Fresh MCP process get_state confirms mute persisted, then reverses cleanly
      const res2 = await runMcpServer({
        cwd: repo.root,
        env,
        messages: [
          { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "vibe_debrief_get_state", arguments: {} } },
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: "vibe_debrief_set_persona", arguments: { muteConceptId: targetCardId, muted: false } }
          },
          { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "vibe_debrief_get_state", arguments: {} } }
        ]
      });
      assert.equal(res2.exitCode, 0, res2.stderr);
      const frames2 = splitLines(res2.stdout).map((l) => JSON.parse(l));
      assert.deepEqual(frames2[0].result.structuredContent.mutedStudyConcepts, [targetCardId]);
      assert.deepEqual(frames2[1].result.structuredContent.mutedStudyConcepts, []);
      assert.deepEqual(frames2[2].result.structuredContent.mutedStudyConcepts, []);
      assert.deepEqual(loadPersistedState(repo.root).mutedStudyConcepts, []);
    } finally {
      home.cleanup();
      repo.cleanup();
    }
  });
});

