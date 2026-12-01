import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { CHANGE_INSPECTOR_LIMITS, buildFullPanelState, deriveChangeInspector } from "../scripts/debrief-engine.mjs";
import { getGitPatchHunks, parseNumstatZ, parseUnifiedDiff } from "../scripts/live-repo-engine.mjs";
import {
  ISOLATED_GIT_ENV,
  assertChangeInspectorAnchorsResolve,
  createTempGitWorkspace,
  createTempWorkspace,
  lintChangeInspectorCopy,
  withEnv
} from "./helpers.mjs";

// Re-exported for Epic 18's acceptance suite (see helpers.mjs notes).
export { assertChangeInspectorAnchorsResolve, lintChangeInspectorCopy };

const gitAvailable = (() => {
  try {
    return spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();
const needsGit = gitAvailable ? false : "git binary is not available";

// Fixture sources are string arrays so no physical test-file line starts with
// import/export (zero-dependency import guard); specifiers stay relative.
const BACKOFF_SRC = [
  "export function computeDelay(attempt) {",
  "  return Math.min(1000, attempt * 100);",
  "}",
  "",
  "export async function retryWithBackoff(task, attempts) {",
  "  for (let i = 0; i < attempts; i++) {",
  "    try {",
  "      return await task();",
  "    } catch (error) {",
  "      await sleep(computeDelay(i));",
  "    }",
  "  }",
  "  throw new Error('retryWithBackoff exhausted attempts');",
  "}",
  "",
  "function sleep(ms) {",
  "  return new Promise((resolve) => setTimeout(resolve, ms));",
  "}",
  ""
].join("\n");

const RETRY_QUEUE_SRC = [
  "import { retryWithBackoff } from \"./backoff.mjs\";",
  "",
  "export class RetryQueue {",
  "  constructor(maxAttempts) {",
  "    this.maxAttempts = maxAttempts;",
  "  }",
  "",
  "  enqueue(run) {",
  "    return retryWithBackoff(run, this.maxAttempts);",
  "  }",
  "}",
  ""
].join("\n");

const RETRY_QUEUE_TEST_SRC = [
  "import assert from \"node:assert/strict\";",
  "import { RetryQueue } from \"../src/retryQueue.mjs\";",
  "",
  "it(\"drains the queue\", () => {",
  "  const queue = new RetryQueue(2);",
  "  assert.ok(queue.enqueue(async () => 1));",
  "});",
  ""
].join("\n");

const CACHE_SRC = [
  "export const cache = new Map();",
  "",
  "export function cacheGet(key) {",
  "  return cache.get(key);",
  "}",
  ""
].join("\n");

const FIXTURE_COMMIT_SUBJECT = "Add retry queue with backoff and tests";

/** Build the linked 3-file change (source + importer + test) in a workspace. */
function writeLinkedFixture(ws) {
  ws.write("src/backoff.mjs", BACKOFF_SRC);
  ws.write("src/retryQueue.mjs", RETRY_QUEUE_SRC);
  ws.write("tests/retryQueue.test.mjs", RETRY_QUEUE_TEST_SRC);
}

/** Create a git repo whose clean tree sits on a rich multi-file HEAD commit. */
function createCommittedFixtureRepo(prefix) {
  const repo = createTempGitWorkspace({
    prefix,
    files: { "README.md": "# Retry Studio\n\nA demo repo for the inspector fixture.\n" }
  });
  writeLinkedFixture(repo);
  assert.equal(repo.git(["add", "-A"]).status, 0);
  assert.equal(repo.git(["commit", "-qm", FIXTURE_COMMIT_SUBJECT]).status, 0);
  return repo;
}

/** GIT_TRACE-based zero-spawn probe (same pattern as debrief-engine.test.mjs). */
function createTraceProbe() {
  const traceDir = mkdtempSync(join(tmpdir(), "vibe-debrief-ci-trace-"));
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

describe("parseNumstatZ", () => {
  it("parses plain, rename, and binary numstat records", () => {
    const raw = "3\t1\tsrc/app.mjs\x00-\t-\tassets/icon.bin\x002\t4\t\x00src/old.mjs\x00src/new.mjs\x00";
    const files = parseNumstatZ(raw);
    assert.deepEqual(files, [
      { added: 3, deleted: 1, path: "src/app.mjs" },
      { added: 0, deleted: 0, path: "assets/icon.bin" },
      { added: 2, deleted: 4, path: "src/new.mjs", origPath: "src/old.mjs" }
    ]);
  });

  it("returns an empty list for empty or non-string input", () => {
    assert.deepEqual(parseNumstatZ(""), []);
    assert.deepEqual(parseNumstatZ(null), []);
    assert.deepEqual(parseNumstatZ(undefined), []);
  });
});

describe("parseUnifiedDiff", () => {
  const MODIFIED_PATCH = [
    "diff --git a/src/app.mjs b/src/app.mjs",
    "index 1111111..2222222 100644",
    "--- a/src/app.mjs",
    "+++ b/src/app.mjs",
    "@@ -1,4 +1,6 @@ function boot() {",
    " boot line 1",
    " boot line 2",
    "-old line 3",
    "+new line 3a",
    "+new line 3b",
    " boot line 4",
    "+tail add",
    "@@ -20,3 +22,3 @@",
    " keep 1",
    "-drop me",
    "+drop me instead",
    " keep 2",
    "\\ No newline at end of file"
  ].join("\n");

  it("parses hunks with 1-based old/new line numbers and the first-add anchor", () => {
    const { files } = parseUnifiedDiff(MODIFIED_PATCH);
    assert.equal(files.length, 1);
    const file = files[0];
    assert.equal(file.filePath, "src/app.mjs");
    assert.equal(file.status, "modified");
    assert.equal(file.isBinary, false);
    assert.equal(file.hunksTotal, 2);
    assert.equal(file.hunks.length, 2);
    const [h1, h2] = file.hunks;
    assert.equal(h1.contextSymbol, "function boot() {");
    assert.deepEqual(h1.lines, [
      { type: "context", text: "boot line 1", oldLine: 1, newLine: 1 },
      { type: "context", text: "boot line 2", oldLine: 2, newLine: 2 },
      { type: "del", text: "old line 3", oldLine: 3, newLine: null },
      { type: "add", text: "new line 3a", oldLine: null, newLine: 3 },
      { type: "add", text: "new line 3b", oldLine: null, newLine: 4 },
      { type: "context", text: "boot line 4", oldLine: 4, newLine: 5 },
      { type: "add", text: "tail add", oldLine: null, newLine: 6 }
    ]);
    assert.equal(h1.anchor, 3);
    assert.equal(h2.anchor, 23, "second hunk anchors at its first added line");
  });

  it("never treats the no-newline marker as a diff line", () => {
    const { files } = parseUnifiedDiff(MODIFIED_PATCH);
    const flat = files[0].hunks.flatMap((h) => h.lines.map((l) => l.text));
    assert.equal(flat.includes("No newline at end of file"), false);
    assert.equal(flat.includes("\\ No newline at end of file"), false);
  });

  it("classifies added, deleted, renamed-with-spaces, and binary entries", () => {
    const patch = [
      "diff --git a/src/fresh.mjs b/src/fresh.mjs",
      "new file mode 100644",
      "index 0000000..3333333",
      "--- /dev/null",
      "+++ b/src/fresh.mjs",
      "@@ -0,0 +1,2 @@",
      "+first",
      "+second",
      "diff --git a/src/gone.mjs b/src/gone.mjs",
      "deleted file mode 100644",
      "index 4444444..0000000",
      "--- a/src/gone.mjs",
      "+++ /dev/null",
      "@@ -1,2 +0,0 @@",
      "-first",
      "-second",
      "diff --git a/src/old queue.mjs b/src/new queue.mjs",
      "similarity index 90%",
      "rename from src/old queue.mjs",
      "rename to src/new queue.mjs",
      "--- a/src/old queue.mjs",
      "+++ b/src/new queue.mjs",
      "@@ -1,3 +1,4 @@",
      " keep one",
      " keep two",
      "+added three",
      " keep three",
      "diff --git a/assets/icon.bin b/assets/icon.bin",
      "new file mode 100644",
      "index 0000000..5555555",
      "Binary files /dev/null and b/assets/icon.bin differ"
    ].join("\n");
    const { files } = parseUnifiedDiff(patch);
    assert.equal(files.length, 4);

    assert.equal(files[0].status, "added");
    assert.equal(files[0].filePath, "src/fresh.mjs");
    assert.equal(files[0].origPath, null);
    assert.equal(files[0].hunks[0].anchor, 1);

    assert.equal(files[1].status, "deleted");
    assert.equal(files[1].filePath, "src/gone.mjs");
    assert.equal(files[1].origPath, null);
    assert.equal(files[1].hunks[0].anchor, null, "del-only hunks on a deleted file carry no anchor");

    assert.equal(files[2].status, "renamed");
    assert.equal(files[2].filePath, "src/new queue.mjs");
    assert.equal(files[2].origPath, "src/old queue.mjs");
    assert.equal(files[2].hunks[0].anchor, 3);

    assert.equal(files[3].isBinary, true);
    assert.equal(files[3].filePath, "assets/icon.bin");
    assert.deepEqual(files[3].hunks, []);
  });

  it("detects GIT binary patch sections and keeps hunks empty", () => {
    const patch = [
      "diff --git a/assets/blob.bin b/assets/blob.bin",
      "index 1111111..2222222 100644",
      "GIT binary patch",
      "literal 10",
      "zcmb2=<"
    ].join("\n");
    const { files } = parseUnifiedDiff(patch);
    assert.equal(files.length, 1);
    assert.equal(files[0].isBinary, true);
    assert.deepEqual(files[0].hunks, []);
  });

  it("enforces the hunk and line caps with honest truncation flags", () => {
    const patch = [
      "diff --git a/src/app.mjs b/src/app.mjs",
      "--- a/src/app.mjs",
      "+++ b/src/app.mjs",
      "@@ -1,3 +1,3 @@",
      " one",
      "-two",
      "+TWO",
      " three",
      "@@ -10,3 +10,3 @@",
      " four",
      "-five",
      "+FIVE",
      " six",
      "@@ -20,3 +20,3 @@",
      " seven",
      "-eight",
      "+EIGHT",
      " nine"
    ].join("\n");
    const cappedHunks = parseUnifiedDiff(patch, { maxHunksPerFile: 2 }).files[0];
    assert.equal(cappedHunks.hunksTotal, 3);
    assert.equal(cappedHunks.hunks.length, 2);
    assert.equal(cappedHunks.hunksTruncated, true);

    const cappedLines = parseUnifiedDiff(patch, { maxLinesPerHunk: 2 }).files[0];
    assert.equal(cappedLines.hunks.length, 3);
    for (const hunk of cappedLines.hunks) {
      assert.equal(hunk.lines.length, 2, `hunk ${hunk.header} keeps only 2 lines`);
      assert.equal(hunk.truncated, true);
    }
  });

  it("returns an empty file list for empty or non-string patches", () => {
    assert.deepEqual(parseUnifiedDiff("").files, []);
    assert.deepEqual(parseUnifiedDiff(null).files, []);
    assert.deepEqual(parseUnifiedDiff(undefined).files, []);
  });
});

describe("getGitPatchHunks", () => {
  it("parses working-tree hunks with numstat counts", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/app.mjs": "one\n" } });
    try {
      repo.write("src/app.mjs", "one\ntwo\nthree\n");
      const result = getGitPatchHunks(repo.root, { mode: "working-tree" });
      assert.notEqual(result, null);
      assert.equal(result.mode, "working-tree");
      assert.equal(result.files.length, 1);
      const file = result.files[0];
      assert.equal(file.filePath, "src/app.mjs");
      assert.equal(file.added, 2);
      assert.equal(file.deleted, 0);
      assert.equal(file.hunks.length, 1);
      assert.equal(file.hunks[0].newStart, 1);
      assert.ok(file.hunks[0].lines.some((l) => l.type === "add" && l.text === "two"));
    } finally {
      repo.cleanup();
    }
  });

  it("diffs a commit by ref in commit mode on a clean tree", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/app.mjs": "one\n" } });
    try {
      repo.write("src/app.mjs", "one\ntwo\n");
      repo.write("src/extra.mjs", "export const extra = 1;\n");
      repo.git(["add", "-A"]);
      repo.git(["commit", "-qm", "extend app"]);
      const head = repo.git(["rev-parse", "HEAD"]).stdout.trim();
      const result = getGitPatchHunks(repo.root, { mode: "commit", commitRef: head });
      assert.notEqual(result, null);
      assert.equal(result.mode, "commit");
      assert.deepEqual(
        result.files.map((f) => f.filePath).sort(),
        ["src/app.mjs", "src/extra.mjs"]
      );
      const app = result.files.find((f) => f.filePath === "src/app.mjs");
      assert.equal(app.added, 1);
      assert.ok(app.hunks[0].lines.some((l) => l.type === "add" && l.text === "two"));
    } finally {
      repo.cleanup();
    }
  });

  it("handles the root commit via --root", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ commit: false, files: { "src/first.mjs": "export const a = 1;\n" } });
    try {
      repo.git(["add", "-A"]);
      repo.git(["commit", "-qm", "first"]);
      const head = repo.git(["rev-parse", "HEAD"]).stdout.trim();
      const result = getGitPatchHunks(repo.root, { mode: "commit", commitRef: head });
      assert.notEqual(result, null);
      assert.equal(result.files.length, 1);
      assert.equal(result.files[0].status, "added");
      assert.equal(result.files[0].hunks[0].newStart, 1);
    } finally {
      repo.cleanup();
    }
  });

  it("honors --unified=0 by dropping context lines", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/app.mjs": "one\n" } });
    try {
      repo.write("src/app.mjs", "one\ntwo\nthree\n");
      const result = getGitPatchHunks(repo.root, { mode: "working-tree", unified: 0 });
      const hunk = result.files[0].hunks[0];
      assert.deepEqual(hunk.lines.map((l) => l.type), ["add", "add"]);
      assert.deepEqual(hunk.lines.map((l) => l.text), ["two", "three"]);
      assert.equal(hunk.anchor, 2);
    } finally {
      repo.cleanup();
    }
  });

  it("rejects option-like refs before git runs and creates no file", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ files: { "src/app.mjs": "one\n" } });
    try {
      repo.write("src/app.mjs", "one\ntwo\n");
      const before = readdirSync(repo.root).sort();
      assert.equal(getGitPatchHunks(repo.root, { mode: "commit", commitRef: "--output=pwn" }), null);
      assert.equal(getGitPatchHunks(repo.root, { mode: "commit", commitRef: "" }), null);
      assert.equal(getGitPatchHunks(repo.root, { mode: "commit", commitRef: "a\0b" }), null);
      assert.equal(getGitPatchHunks(repo.root, { mode: "working-tree", baseRef: "--output=pwn" }), null);
      assert.equal(getGitPatchHunks(repo.root, { mode: "working-tree", baseRef: "-o" }), null);
      assert.equal(existsSync(join(repo.root, "pwn")), false, "no injected file may appear");
      assert.deepEqual(readdirSync(repo.root).sort(), before, "no file may be created");
    } finally {
      repo.cleanup();
    }
  });

  it("passes hunk caps through and returns null for a failed git call", { skip: needsGit }, () => {
    const repo = createCommittedFixtureRepo("vibe-debrief-ci-hunks-cap-");
    const missing = createTempGitWorkspace({ commit: false });
    try {
      const result = getGitPatchHunks(repo.root, { mode: "commit", commitRef: "HEAD", maxHunksPerFile: 1 });
      assert.notEqual(result, null);
      const backoff = result.files.find((f) => f.filePath === "src/backoff.mjs");
      assert.equal(backoff.hunks.length, 1);
      assert.equal(getGitPatchHunks(missing.root, { mode: "commit", commitRef: "HEAD" }), null, "unborn HEAD diff fails");
    } finally {
      repo.cleanup();
      missing.cleanup();
    }
  });
});

describe("deriveChangeInspector — multi-file commit (head-commit mode)", () => {
  it("yields all three projections with every file:line anchor resolving on disk", { skip: needsGit }, () => {
    const repo = createCommittedFixtureRepo("vibe-debrief-ci-head-");
    try {
      const payload = deriveChangeInspector(repo.root, { checkedAt: "2026-12-01T00:00:00.000Z" });

      assert.equal(payload.schemaVersion, 1);
      assert.equal(payload.mode, "head-commit");
      assert.equal(payload.aiUsed, false);
      assert.equal(payload.derivedAt, "2026-12-01T00:00:00.000Z");

      const head = repo.git(["rev-parse", "HEAD"]).stdout.trim();
      assert.equal(payload.commit.hash, head);
      assert.equal(payload.commit.shortHash, head.slice(0, 7));
      assert.equal(payload.commit.subject, FIXTURE_COMMIT_SUBJECT);
      assert.ok(payload.commit.author.length > 0);
      assert.ok(typeof payload.commit.date === "string");

      assert.equal(payload.badge.kind, "head-commit");
      assert.equal(payload.badge.shortHash, head.slice(0, 7));
      assert.equal(payload.badge.commitMessage, FIXTURE_COMMIT_SUBJECT);
      assert.ok(payload.badge.label.includes(head.slice(0, 7)));

      assert.deepEqual(
        [payload.notches.plainWhy.label, payload.notches.concreteFlow.label, payload.notches.exactCode.label],
        ["Plain Why", "Concrete Flow", "Exact Code"]
      );
      assert.ok(payload.notches.plainWhy.headline.length > 0);
      assert.ok(payload.notches.plainWhy.bullets.length >= 2, "purpose + per-file bullets");
      assert.equal(payload.notches.plainWhy.bullets[0].kind, "purpose");
      assert.equal(payload.notches.plainWhy.bullets[0].text, FIXTURE_COMMIT_SUBJECT);

      const { nodes, edges } = payload.notches.concreteFlow;
      assert.equal(nodes.length, 3);
      assert.ok(nodes.length <= CHANGE_INSPECTOR_LIMITS.maxSidebarNodes);
      assert.deepEqual(nodes.map((n) => n.filePath), ["src/backoff.mjs", "src/retryQueue.mjs", "tests/retryQueue.test.mjs"]);
      assert.deepEqual(nodes.map((n) => n.index), [1, 2, 3]);
      assert.deepEqual(edges.map((e) => e.stepNumber), [1, 2], "edges are sequentially numbered 1..N");
      const nodeIds = new Set(nodes.map((n) => n.id));
      for (const edge of edges) {
        assert.ok(nodeIds.has(edge.from) && nodeIds.has(edge.to), "edges stay between primary nodes");
        assert.ok(edge.anchor, `edge ${edge.id} carries an anchor`);
      }

      // Import edge: src/retryQueue.mjs -> src/backoff.mjs anchored at line 1.
      const importEdge = edges.find((e) => e.from === "n2" && e.to === "n1");
      assert.notEqual(importEdge, undefined, "retryQueue imports backoff");
      assert.equal(importEdge.verb, "imports");
      assert.equal(importEdge.kind, "import");
      assert.equal(importEdge.anchor.filePath, "src/retryQueue.mjs");
      assert.equal(importEdge.anchor.line, 1, "import edge anchors on the actual import line");

      // Test-to-source edge anchored on the test's import of the queue.
      const testEdge = edges.find((e) => e.from === "n3" && e.to === "n2");
      assert.notEqual(testEdge, undefined);
      assert.equal(testEdge.anchor.filePath, "tests/retryQueue.test.mjs");
      assert.equal(testEdge.anchor.line, 2);

      assert.equal(payload.notches.exactCode.files.length, 3);
      for (const file of payload.notches.exactCode.files) {
        assert.equal(file.existsOnDisk, true);
        assert.ok(file.hunks.length >= 1, `focused hunks for ${file.filePath}`);
        assert.ok(file.hunks.length <= CHANGE_INSPECTOR_LIMITS.maxHunksPerFile);
      }
      const queueEntry = payload.notches.exactCode.files.find((f) => f.filePath === "src/retryQueue.mjs");
      assert.equal(queueEntry.nodeId, "n2");

      assert.equal(payload.freshness.status, "live");
      assert.equal(payload.freshness.stale, false);
      assert.match(payload.freshness.lock, /^[0-9a-f]{8}$/);
      assert.match(payload.freshness.headSha, /^[0-9a-f]{40}$/);

      assert.equal(payload.defaultSelection.filePath, "src/backoff.mjs");
      assert.equal(payload.defaultSelection.nodeId, "n1");

      assert.ok(payload.stats.fileCount >= 3);
      assert.ok(payload.stats.added > 0);

      assertChangeInspectorAnchorsResolve(repo.root, payload, "head-commit fixture");
      assert.deepEqual(lintChangeInspectorCopy(payload), [], "fluff lint must pass on all notch copy");
      assert.equal(existsSync(join(repo.root, ".zcode")), false, "zero .zcode writes");
    } finally {
      repo.cleanup();
    }
  });

  it("handles a single root commit as head-commit mode", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ commit: false });
    try {
      writeLinkedFixture(repo);
      repo.git(["add", "-A"]);
      repo.git(["commit", "-qm", FIXTURE_COMMIT_SUBJECT]);
      const payload = deriveChangeInspector(repo.root);
      assert.equal(payload.mode, "head-commit");
      assert.notEqual(payload.commit, null);
      assert.equal(payload.badge.kind, "head-commit");
      assertChangeInspectorAnchorsResolve(repo.root, payload, "root commit fixture");
    } finally {
      repo.cleanup();
    }
  });
});

describe("deriveChangeInspector — dirty working tree", () => {
  it("combines tracked hunks, a synthesized untracked hunk, and ignores .zcode", { skip: needsGit }, () => {
    const repo = createCommittedFixtureRepo("vibe-debrief-ci-dirty-");
    try {
      repo.write("src/backoff.mjs", BACKOFF_SRC.replace("attempt * 100", "attempt * 250"));
      repo.write("src/retryQueue.mjs", RETRY_QUEUE_SRC.replace("constructor(maxAttempts)", "constructor(maxAttempts, label)"));
      repo.git(["add", "src/retryQueue.mjs"]);
      repo.write("src/cache.mjs", CACHE_SRC);
      mkdirSync(join(repo.root, ".zcode"), { recursive: true });
      writeFileSync(join(repo.root, ".zcode", "state.json"), "{}", "utf8");

      const payload = deriveChangeInspector(repo.root);
      assert.equal(payload.mode, "working-tree");
      assert.equal(payload.aiUsed, false);
      assert.equal(payload.badge.kind, "working-tree");
      assert.ok(payload.badge.label.includes("Working tree"));
      assert.equal(payload.branch, "main");
      assert.equal(payload.commit, null);

      const paths = payload.notches.concreteFlow.expandedNodes;
      assert.deepEqual(
        paths.filter((p) => p.includes(".zcode")),
        [],
        ".zcode runtime state never enters the change set"
      );
      assert.equal(JSON.stringify(payload).includes("state.json"), false);

      const cacheEntry = payload.notches.exactCode.files.find((f) => f.filePath === "src/cache.mjs");
      assert.notEqual(cacheEntry, undefined, "untracked file participates");
      assert.equal(cacheEntry.status, "untracked");
      assert.equal(cacheEntry.hunks.length, 1, "untracked file gets a synthesized focused hunk");
      assert.equal(cacheEntry.hunks[0].newStart, 1);
      assert.ok(cacheEntry.hunks[0].lines.every((l) => l.type === "add"));

      const backoffEntry = payload.notches.exactCode.files.find((f) => f.filePath === "src/backoff.mjs");
      assert.equal(backoffEntry.status, "modified");
      assert.ok(backoffEntry.hunks[0].lines.some((l) => l.text.includes("attempt * 250")));

      assertChangeInspectorAnchorsResolve(repo.root, payload, "working-tree fixture");
      assert.deepEqual(lintChangeInspectorCopy(payload), [], "fluff lint must pass on working-tree copy");
      assert.equal(payload.freshness.status, "live");
    } finally {
      repo.cleanup();
    }
  });

  it("synthesizes hunks on an unborn HEAD with staged files", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ commit: false });
    try {
      writeLinkedFixture(repo);
      repo.git(["add", "-A"]);
      const payload = deriveChangeInspector(repo.root);
      assert.equal(payload.mode, "working-tree");
      assert.equal(payload.notches.exactCode.files.length, 3);
      for (const file of payload.notches.exactCode.files) {
        assert.equal(file.hunks.length, 1);
        assert.ok(file.hunks[0].header.startsWith("@@ -0,0 +1,"));
        assert.ok(file.anchor, `${file.filePath} carries a disk anchor`);
      }
      assertChangeInspectorAnchorsResolve(repo.root, payload, "unborn HEAD fixture");
    } finally {
      repo.cleanup();
    }
  });

  it("keeps deleted files out of anchors and binary files out of hunks", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({
      prefix: "vibe-debrief-ci-delbin-",
      files: {
        "src/app.mjs": "export const app = 1;\n",
        "src/legacy.mjs": "export const legacy = true;\nexport function oldPath() { return 1; }\n"
      }
    });
    try {
      repo.write("src/app.mjs", "export const app = 2;\n");
      repo.git(["rm", "-q", "src/legacy.mjs"]);
      mkdirSync(join(repo.root, "assets"), { recursive: true });
      writeFileSync(join(repo.root, "assets", "icon.bin"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x01]));
      repo.git(["add", "-A"]);
      repo.git(["commit", "-qm", "Replace legacy path and add icon"]);

      const payload = deriveChangeInspector(repo.root);
      assert.equal(payload.mode, "head-commit");
      const legacy = payload.notches.exactCode.files.find((f) => f.filePath === "src/legacy.mjs");
      assert.notEqual(legacy, undefined, "deleted file stays in exactCode counts");
      assert.equal(legacy.existsOnDisk, false);
      assert.equal(legacy.anchor, null);
      assert.deepEqual(legacy.hunks, [], "deleted file never carries unresolvable hunk anchors");
      assert.equal(
        payload.anchors.some((a) => a.filePath === "src/legacy.mjs"),
        false,
        "deleted file never enters the anchor registry"
      );
      assert.equal(
        payload.notches.concreteFlow.nodes.some((n) => n.filePath === "src/legacy.mjs"),
        false,
        "deleted file never becomes a flow node"
      );

      const icon = payload.notches.exactCode.files.find((f) => f.filePath === "assets/icon.bin");
      assert.notEqual(icon, undefined);
      assert.equal(icon.isBinary, true);
      assert.deepEqual(icon.hunks, [], "binary files are never decoded");

      assertChangeInspectorAnchorsResolve(repo.root, payload, "deleted+binary fixture");
    } finally {
      repo.cleanup();
    }
  });

  it("anchors a staged rename with spaces on the new path and carries origPath", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({
      prefix: "vibe-debrief-ci-rename-",
      files: { "src/old queue.mjs": "l1\nl2\nl3\nl4\n" }
    });
    try {
      assert.equal(repo.git(["mv", "src/old queue.mjs", "src/new queue.mjs"]).status, 0);
      repo.write("src/new queue.mjs", "l1\nl2\nl3\nl4\nl5\n");
      repo.git(["add", "-A"]);

      const payload = deriveChangeInspector(repo.root);
      assert.equal(payload.mode, "working-tree");
      const renamed = payload.notches.exactCode.files.find((f) => f.filePath === "src/new queue.mjs");
      assert.notEqual(renamed, undefined);
      assert.equal(renamed.origPath, "src/old queue.mjs");
      assert.equal(renamed.status, "renamed");
      assert.notEqual(renamed.anchor, null);
      assert.equal(renamed.anchor.filePath, "src/new queue.mjs");

      const serialized = JSON.stringify(payload);
      assert.equal(serialized.includes("\\345"), false, "no escaped octal paths");
      assert.equal(serialized.includes('"src/old queue.mjs"'), true);
      assertChangeInspectorAnchorsResolve(repo.root, payload, "rename fixture");
    } finally {
      repo.cleanup();
    }
  });
});

describe("deriveChangeInspector — sidebar cap and fallbacks", () => {
  it("caps primary nodes at 6 for a 9-file commit with honest overflow", { skip: needsGit }, () => {
    const repo = createTempGitWorkspace({ prefix: "vibe-debrief-ci-wide-", files: { "README.md": "# Wide\n" } });
    try {
      for (let i = 1; i <= 9; i++) {
        repo.write(`src/gen${String(i).padStart(2, "0")}.mjs`, `export function gen${i}() { return ${i}; }\n`);
      }
      repo.git(["add", "-A"]);
      repo.git(["commit", "-qm", "Add nine generated modules"]);
      const payload = deriveChangeInspector(repo.root);
      assert.equal(payload.mode, "head-commit");
      assert.equal(payload.notches.concreteFlow.totalFilesChanged, 9);
      assert.equal(payload.notches.concreteFlow.nodes.length, 6);
      assert.equal(payload.notches.concreteFlow.overflowCount, 3);
      assert.equal(payload.notches.concreteFlow.expandedNodes.length, 9);
      assert.equal(payload.notches.exactCode.files.length, 9);
      const nodeIds = new Set(payload.notches.concreteFlow.nodes.map((n) => n.id));
      for (const edge of payload.notches.concreteFlow.edges) {
        assert.ok(nodeIds.has(edge.from) && nodeIds.has(edge.to), "no dangling edge endpoints");
      }
      assert.deepEqual(
        payload.notches.concreteFlow.edges.map((e) => e.stepNumber),
        payload.notches.concreteFlow.edges.map((_, i) => i + 1)
      );
      assertChangeInspectorAnchorsResolve(repo.root, payload, "9-file fixture");
    } finally {
      repo.cleanup();
    }
  });

  it("falls back to mtime mode with zero git spawns on a git-less workspace", async () => {
    const ws = createTempWorkspace({
      prefix: "vibe-debrief-ci-nogit-",
      files: {
        "src/backoff.mjs": BACKOFF_SRC,
        "src/retryQueue.mjs": RETRY_QUEUE_SRC,
        "tests/retryQueue.test.mjs": RETRY_QUEUE_TEST_SRC
      }
    });
    const probe = createTraceProbe();
    try {
      await withEnv({ GIT_TRACE: probe.tracePath }, () => {
        probe.reset();
        const payload = deriveChangeInspector(ws.root);
        assert.deepEqual(probe.gitCalls(), [], "git-less workspace must spawn zero git processes");
        assert.equal(payload.mode, "mtime-fallback");
        assert.equal(payload.branch, null);
        assert.equal(payload.commit, null);
        assert.equal(payload.badge.kind, "local-files");
        assert.equal(payload.freshness.lock, "empty");
        assert.equal(payload.freshness.status, "live");
        assert.equal(payload.freshness.stale, false);
        assert.equal(payload.notches.concreteFlow.nodes.length, 3);
        for (const file of payload.notches.exactCode.files) {
          assert.equal(file.status, "local");
          assert.ok(file.hunks.length >= 1, "local files get synthesized hunks");
        }
        assertChangeInspectorAnchorsResolve(ws.root, payload, "mtime fixture");
        assert.deepEqual(lintChangeInspectorCopy(payload), []);

        probe.reset();
        const panelState = buildFullPanelState(ws.root);
        assert.deepEqual(probe.gitCalls(), [], "buildFullPanelState must also spawn zero git processes");
        assert.ok(panelState.changeInspector, "panel state carries changeInspector");
        assert.equal(panelState.changeInspector.mode, "mtime-fallback");
      });
    } finally {
      probe.cleanup();
      ws.cleanup();
    }
  });

  it("degrades honestly when git is unavailable on a .git workspace", { skip: needsGit }, async () => {
    const repo = createCommittedFixtureRepo("vibe-debrief-ci-degraded-");
    try {
      const payload = deriveChangeInspector(repo.root, {
        checkedAt: "2026-12-01T00:00:00.000Z"
      });
      assert.equal(payload.mode, "head-commit", "precondition: git works without GIT_PATH override");

      let degraded;
      await withEnv({ GIT_PATH: join(tmpdir(), "vibe-debrief-missing-git-binary") }, () => {
        degraded = deriveChangeInspector(repo.root);
      });
      assert.equal(degraded.mode, "mtime-fallback");
      assert.equal(degraded.badge.kind, "local-files");
      assert.equal(degraded.badge.label, "Local files · git unavailable");
      assert.equal(degraded.freshness.status, "degraded");
      assert.equal(degraded.freshness.stale, true);
      assert.equal(degraded.freshness.reason, "git-unavailable");
      assert.equal(degraded.freshness.lock, "empty");
      assertChangeInspectorAnchorsResolve(repo.root, degraded, "degraded fixture");
    } finally {
      repo.cleanup();
    }
  });

  it("returns the empty payload for a workspace with zero project files", () => {
    const ws = createTempWorkspace({ prefix: "vibe-debrief-ci-empty-" });
    try {
      const payload = deriveChangeInspector(ws.root);
      assert.equal(payload.mode, "empty");
      assert.equal(payload.aiUsed, false);
      assert.equal(payload.badge.kind, "empty");
      assert.deepEqual(payload.notches.plainWhy.bullets, []);
      assert.deepEqual(payload.notches.concreteFlow.nodes, []);
      assert.deepEqual(payload.notches.concreteFlow.edges, []);
      assert.deepEqual(payload.notches.exactCode.files, []);
      assert.deepEqual(payload.anchors, []);
      assert.deepEqual(payload.defaultSelection, { filePath: null, nodeId: null });
      assert.deepEqual(lintChangeInspectorCopy(payload), []);
    } finally {
      ws.cleanup();
    }
  });

  it("returns the empty payload for invalid roots", () => {
    assert.equal(deriveChangeInspector("").mode, "empty");
    assert.equal(deriveChangeInspector(null).mode, "empty");
    assert.equal(deriveChangeInspector(join(tmpdir(), "vibe-debrief-ci-nope")).mode, "empty");
  });
});

describe("deriveChangeInspector — zero network / model calls", () => {
  it("derives with fetch disabled and model keys unset", { skip: needsGit }, async () => {
    const repo = createCommittedFixtureRepo("vibe-debrief-ci-zeroai-");
    repo.write("src/backoff.mjs", BACKOFF_SRC.replace("attempt * 100", "attempt * 300"));
    try {
      const originalFetch = globalThis.fetch;
      let fetchCalls = 0;
      globalThis.fetch = () => {
        fetchCalls += 1;
        throw new Error("network calls are banned during derivation");
      };
      try {
        await withEnv({ VIBE_DEBRIEF_OPENAI_KEY: undefined, OPENAI_API_KEY: undefined }, () => {
          const payload = deriveChangeInspector(repo.root);
          assert.equal(payload.aiUsed, false);
          assert.equal(payload.mode, "working-tree");
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
      assert.equal(fetchCalls, 0, "derivation must make zero network calls");

      await withEnv({ VIBE_DEBRIEF_OPENAI_KEY: "sk-test-dummy", OPENAI_API_KEY: "sk-test-dummy" }, () => {
        const payload = deriveChangeInspector(repo.root);
        assert.equal(payload.aiUsed, false, "aiUsed stays false even with keys present");
        assert.ok(payload.notches.plainWhy.bullets.length >= 1);
      });
    } finally {
      repo.cleanup();
    }
  });
});

describe("deriveChangeInspector — zero disk writes", () => {
  it("never creates .zcode or any state file", { skip: needsGit }, () => {
    const repo = createCommittedFixtureRepo("vibe-debrief-ci-nowrite-");
    try {
      const before = readdirSync(repo.root).sort();
      deriveChangeInspector(repo.root);
      repo.write("src/scratch.mjs", "export const scratch = 1;\n");
      deriveChangeInspector(repo.root);
      assert.deepEqual(readdirSync(repo.root).sort(), before, "working tree listing unchanged");
      assert.equal(existsSync(join(repo.root, ".zcode")), false, "no .zcode directory appears");
    } finally {
      repo.cleanup();
    }
  });
});

describe("buildFullPanelState — changeInspector wiring", () => {
  it("carries the inspector on a clean git repo without breaking zero-write guarantees", { skip: needsGit }, () => {
    const repo = createCommittedFixtureRepo("vibe-debrief-ci-panel-git-");
    try {
      const panelState = buildFullPanelState(repo.root);
      assert.ok(panelState.changeInspector, "panel state carries changeInspector");
      assert.equal(panelState.changeInspector.mode, "head-commit");
      assert.equal(panelState.changeInspector.badge.kind, "head-commit");
      assert.equal(panelState.changeInspector.aiUsed, false);
      assert.equal(existsSync(join(repo.root, ".zcode")), false);
      assert.deepEqual(lintChangeInspectorCopy(panelState.changeInspector), []);
    } finally {
      repo.cleanup();
    }
  });
});

describe("lintChangeInspectorCopy — fluff controls", () => {
  const basePayload = {
    schemaVersion: 1,
    mode: "head-commit",
    badge: { kind: "head-commit", label: "HEAD commit abc1234", shortHash: "abc1234", commitMessage: "Add retry queue" },
    notches: {
      plainWhy: {
        label: "Plain Why",
        headline: "Add retry queue with backoff and tests",
        bullets: [
          {
            id: "b1",
            kind: "change",
            label: "retryQueue.mjs",
            text: "src/retryQueue.mjs updates retryWithBackoff (+12 -2 lines).",
            anchor: { filePath: "src/retryQueue.mjs", line: 1, ref: "src/retryQueue.mjs:1", symbol: "retryWithBackoff" },
            relatedFiles: ["src/retryQueue.mjs"],
            relatedNodeIds: ["n1"]
          }
        ]
      },
      concreteFlow: {
        label: "Concrete Flow",
        nodes: [
          { id: "n1", label: "retryQueue.mjs", sublabel: "src", verb: undefined }
        ],
        edges: [{ id: "e1", stepNumber: 1, from: "n1", to: "n2", verb: "imports", kind: "import", anchor: null }]
      },
      exactCode: {
        label: "Exact Code",
        files: [{ filePath: "src/retryQueue.mjs", hunks: [] }]
      }
    },
    anchors: []
  };

  it("passes concrete, grounded copy with zero violations", () => {
    assert.deepEqual(lintChangeInspectorCopy(basePayload), []);
  });

  it("flags generic filler sentences with the offending rule and excerpt", () => {
    const filler = structuredClone(basePayload);
    filler.notches.plainWhy.bullets[0].text = "Made various updates to improve overall code quality.";
    const violations = lintChangeInspectorCopy(filler);
    assert.ok(violations.length >= 1);
    const fillerViolations = violations.filter((v) => v.rule === "generic-filler");
    assert.ok(fillerViolations.length >= 1, "generic filler must be flagged");
    assert.ok(fillerViolations[0].field.includes("bullets[0].text"));
    assert.ok(fillerViolations[0].excerpt.length > 0);

    const chat = structuredClone(basePayload);
    chat.notches.plainWhy.bullets[0].text = "As discussed in chat, we touched things.";
    assert.ok(lintChangeInspectorCopy(chat).some((v) => v.rule === "generic-filler"));

    const wip = structuredClone(basePayload);
    wip.badge.label = "Working tree · work in progress";
    assert.ok(lintChangeInspectorCopy(wip).some((v) => v.rule === "generic-filler"));
  });

  it("flags ungrounded nounless bullets", () => {
    const ungrounded = structuredClone(basePayload);
    ungrounded.notches.plainWhy.bullets[0].text = "Everything works better now.";
    const violations = lintChangeInspectorCopy(ungrounded);
    assert.ok(violations.some((v) => v.rule === "ungrounded-bullet"));
  });

  it("flags C3 banned jargon and Diff-as-label copy", () => {
    const jargon = structuredClone(basePayload);
    jargon.notches.plainWhy.headline = "The STE-80 rungs decoder explains this debrief.";
    const violations = lintChangeInspectorCopy(jargon);
    assert.ok(violations.some((v) => v.rule === "c3-jargon" && v.field.includes("headline")));

    const diffLabel = structuredClone(basePayload);
    diffLabel.notches.concreteFlow.nodes[0].label = "Diff view";
    assert.ok(lintChangeInspectorCopy(diffLabel).some((v) => v.rule === "diff-as-label"));

    const persona = structuredClone(basePayload);
    persona.notches.plainWhy.headline = "The Vibe Mentor approves this change.";
    assert.ok(lintChangeInspectorCopy(persona).some((v) => v.rule === "persona"));
  });

  it("skips grounding for empty payloads and ignores quoted repo content", () => {
    assert.deepEqual(lintChangeInspectorCopy(deriveChangeInspector(join(tmpdir(), "vibe-debrief-ci-nope"))), []);
    const quoted = structuredClone(basePayload);
    // Commit subjects are quoted repo content, not panel copy: the lint does
    // not scan badge.commitMessage, so a subject mentioning a banned term
    // cannot fail the payload's own copy.
    quoted.badge.commitMessage = "fix diff parsing";
    assert.deepEqual(lintChangeInspectorCopy(quoted), []);
  });
});

describe("Story 14.4 — FR-7 anchor-resolution enforcement & negative controls", () => {
  it("passes on real multi-file working-tree and head-commit payloads", { skip: needsGit }, () => {
    const repo = createCommittedFixtureRepo("vibe-debrief-ci-144-ok-");
    try {
      const headPayload = deriveChangeInspector(repo.root);
      const headCount = assertChangeInspectorAnchorsResolve(repo.root, headPayload, "head-commit");
      assert.ok(headCount >= 3);

      repo.write("src/backoff.mjs", BACKOFF_SRC.replace("attempt * 100", "attempt * 250"));
      const wtPayload = deriveChangeInspector(repo.root);
      const wtCount = assertChangeInspectorAnchorsResolve(repo.root, wtPayload, "working-tree");
      assert.ok(wtCount >= 3);
    } finally {
      repo.cleanup();
    }
  });

  it("throws when a node or edge lacks an anchor, misses disk, exceeds EOF, escapes workspace, or mismatches ref", { skip: needsGit }, () => {
    const repo = createCommittedFixtureRepo("vibe-debrief-ci-144-neg-");
    try {
      const valid = deriveChangeInspector(repo.root);

      const missingNode = structuredClone(valid);
      missingNode.notches.concreteFlow.nodes[0].anchor = null;
      assert.throws(() => assertChangeInspectorAnchorsResolve(repo.root, missingNode, "missing-node"), /node .*anchor/i);

      const missingEdge = structuredClone(valid);
      missingEdge.notches.concreteFlow.edges[0].anchor = undefined;
      assert.throws(() => assertChangeInspectorAnchorsResolve(repo.root, missingEdge, "missing-edge"), /edge .*anchor/i);

      const missingFile = structuredClone(valid);
      missingFile.notches.concreteFlow.nodes[0].anchor = {
        filePath: "src/missing.mjs",
        line: 1,
        ref: "src/missing.mjs:1"
      };
      assert.throws(() => assertChangeInspectorAnchorsResolve(repo.root, missingFile, "missing-file"), /ENOENT|no such file/i);

      const pastEof = structuredClone(valid);
      pastEof.notches.concreteFlow.nodes[0].anchor = {
        filePath: "src/backoff.mjs",
        line: 9999,
        ref: "src/backoff.mjs:9999"
      };
      assert.throws(() => assertChangeInspectorAnchorsResolve(repo.root, pastEof, "past-eof"), /within the \d+ on-disk lines/i);

      const escapePath = structuredClone(valid);
      escapePath.notches.concreteFlow.nodes[0].anchor = {
        filePath: "../outside.txt",
        line: 1,
        ref: "../outside.txt:1"
      };
      assert.throws(() => assertChangeInspectorAnchorsResolve(repo.root, escapePath, "escape-path"), /stay inside workspace/i);

      const badRef = structuredClone(valid);
      badRef.notches.concreteFlow.nodes[0].anchor.ref = "src/backoff.mjs:999";
      assert.throws(() => assertChangeInspectorAnchorsResolve(repo.root, badRef, "bad-ref"), /anchor\.ref must match filePath:line/i);
    } finally {
      repo.cleanup();
    }
  });
});
